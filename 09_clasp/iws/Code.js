/**
 * 계양 B/P 연동 현황판  (IWS_CarStock › '연동현황' 탭)
 *
 * - 회사 PC 전송 프로그램(05_연동현황판)이 1분마다 doPost 로 신호를 보냅니다.
 * - Claude 예약작업은 실행이 끝나면 이 탭의 E·K·L 칸에 직접 기록합니다.
 * - 5분마다 refresh() 가 돌아 '지난 시간'과 '상태'를 다시 계산합니다.
 *
 * 처음 한 번: 위 메뉴에서 setup 을 실행 → 권한 허용 → 배포 > 새 배포(웹 앱).
 */

const SHEET_NAME = '연동현황';
const FIRST_ROW = 7;
const LAST_ROW = 18;
// 열 번호 (A=1)
const C_NAME = 2, C_STATE = 4, C_LAST = 5, C_AGO = 6, C_NOW = 7, C_CODE = 10, C_REP = 11, C_MSG = 12;
const WIDTH = 12;

// 회사 PC 프로그램: 신호가 3분 넘게 없으면 주의, 10분 넘게 없으면 이상
const PC_CODES = ['wash', 'ipgo', 'guard01', 'paint', 'guard03', 'excel', 'sender'];
const PC_WARN_MIN = 3;
const PC_BAD_MIN = 10;
// 회사 PC 감시 시간 (이 밖에서는 신호가 끊겨도 '쉬는 시간'으로 표시) — 월~토 07:00~19:30
const WORK_DAYS = [1, 2, 3, 4, 5, 6];
const WORK_START = 7 * 60;
const WORK_END = 19 * 60 + 30;

// Claude 예약작업(평일 기준 — 토요일 실행은 있어도 되고 없어도 경고 안 함): 정해진 회차 + 여유 시간(분)이 지나도 기록이 없으면 주의(1회 빠짐) / 이상(2회 이상)
const SCHEDULES = {
  gajeongsan:     { days: [1, 2, 3, 4, 5], times: hourly_(5, 19, 44), grace: 25 },
  fieldmap_check: { days: [1, 2, 3, 4, 5],    times: ['09:50', '12:50', '15:50', '17:50'], grace: 30 },
  daily:          { days: [1, 2, 3, 4, 5], times: ['19:00'], grace: 240 }
};

const KST = 9 * 3600 * 1000;
const EXT_GAJEONGSAN = 'C25';  // =TO_TEXT(IMPORTRANGE(입고리스트, '인보이스조회'!D2))

/* ---------------- 받기 ---------------- */

function doPost(e) {
  let body = {};
  try { body = JSON.parse(e.postData.contents); } catch (err) { return out_({ ok: false, error: 'JSON' }); }
  return out_(receive_(body));
}

function doGet(e) {
  const p = (e && e.parameter) || {};
  if (p.code) return out_(receive_({ token: p.token, items: [{ code: p.code, level: p.level, msg: p.msg }] }));
  return out_({ ok: true, sheet: SHEET_NAME, time: fmt_(new Date()) });
}

function receive_(body) {
  const token = PropertiesService.getScriptProperties().getProperty('TOKEN');
  if (!token || body.token !== token) return { ok: false, error: 'TOKEN' };
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return { ok: false, error: 'BUSY' };
  try {
    const sh = sheet_();
    const now = new Date();
    const rng = sh.getRange(FIRST_ROW, 1, LAST_ROW - FIRST_ROW + 1, WIDTH);
    const v = rng.getValues();
    let n = 0;
    (body.items || []).forEach(function (it) {
      const code = String(it.code || '').trim();
      const i = v.findIndex(function (r) { return String(r[C_CODE - 1]).trim() === code; });
      if (i < 0 || !code) return;
      v[i][C_LAST - 1] = now;
      v[i][C_REP - 1] = level_(it.level) || '정상';
      v[i][C_MSG - 1] = String(it.msg || '').replace(/\s+/g, ' ').slice(0, 200);
      n++;
    });
    calc_(sh, v, now);
    rng.setValues(v);
    header_(sh, v, now);
    return { ok: true, updated: n, time: fmt_(now) };
  } finally {
    lock.releaseLock();
  }
}

/* ---------------- 계산 ---------------- */

function refresh() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return;
  try {
    const sh = sheet_();
    const now = new Date();
    const rng = sh.getRange(FIRST_ROW, 1, LAST_ROW - FIRST_ROW + 1, WIDTH);
    const v = rng.getValues();
    calc_(sh, v, now);
    rng.setValues(v);
    header_(sh, v, now);
  } finally {
    lock.releaseLock();
  }
}

function calc_(sh, v, now) {
  v.forEach(function (r) {
    const code = String(r[C_CODE - 1]).trim();
    if (!code) return;
    let last = toDate_(r[C_LAST - 1]);
    let rep = level_(r[C_REP - 1]);
    let msg = String(r[C_MSG - 1] || '');

    // 가정산 갱신: 입고리스트 '인보이스조회' 갱신시각(이 탭 C25, IMPORTRANGE)을 신호로 씀
    if (code === 'gajeongsan') {
      const ext = toDate_(sh.getRange(EXT_GAJEONGSAN).getDisplayValue());
      if (ext && (!last || ext > last)) {
        last = ext; rep = '정상'; msg = '인보이스조회 갱신됨 (' + short_(ext) + ')';
        r[C_REP - 1] = rep; r[C_MSG - 1] = msg;
      }
    }
    let state, show = msg;

    if (last) r[C_LAST - 1] = last;
    r[C_AGO - 1] = last ? ago_(now - last) : '';

    if (PC_CODES.indexOf(code) >= 0) {
      if (!last) { state = '설정 전'; show = ''; }
      else {
        const m = (now - last) / 60000;
        if (m > PC_BAD_MIN) {
          state = inWork_(now) ? '이상' : '쉬는 시간';
          show = state === '이상'
            ? '회사 PC 신호가 ' + ago_(now - last).replace(' 전', '') + '째 없습니다'
            : '근무시간 외 — 회사 PC 신호 없음 (마지막: ' + short_(last) + ')';
        } else if (m > PC_WARN_MIN) {
          state = '주의'; show = '신호가 늦습니다 (' + Math.floor(m) + '분)';
        } else {
          state = rep || '정상';
        }
      }
    } else if (SCHEDULES[code]) {
      if (!last) { state = '설정 전'; show = '다음 실행부터 표시됩니다'; }
      else {
        const due = dueSlots_(SCHEDULES[code], now);
        if (!due[0] || last >= due[0]) {
          state = rep || '정상';
        } else if (due[1] && last >= due[1]) {
          state = '주의'; show = short_(due[0]) + ' 회차 기록 없음 (1회 빠짐)';
        } else {
          state = '이상'; show = short_(due[0]) + ' 회차까지 2회 넘게 기록 없음';
        }
      }
    } else {
      state = last ? (rep || '정상') : '직접 확인';
    }
    r[C_STATE - 1] = state;
    if (show || state !== '직접 확인') r[C_NOW - 1] = show;
  });
}

function header_(sh, v, now) {
  const bad = [], warn = [], ok = [], rest = [], unset = [];
  let sender = null;
  v.forEach(function (r) {
    const code = String(r[C_CODE - 1]).trim();
    if (!code) return;
    const s = r[C_STATE - 1], name = r[C_NAME - 1];
    if (code === 'sender') sender = toDate_(r[C_LAST - 1]);
    if (s === '이상') bad.push(name);
    else if (s === '주의') warn.push(name);
    else if (s === '정상') ok.push(name);
    else if (s === '쉬는 시간') rest.push(name);
    else if (s === '설정 전') unset.push(name);
  });
  let head;
  if (bad.length) head = '이상 ' + bad.length + '건: ' + bad.join(', ') + '  →  빨간 줄을 확인하세요';
  else if (warn.length) head = '주의 ' + warn.length + '건: ' + warn.join(', ');
  else if (rest.length) head = '쉬는 시간: 근무시간 외라 회사 PC 신호를 쉬고 있습니다';
  else if (ok.length && !unset.length) head = '모두 정상  (' + ok.length + '개 작업)';
  else if (ok.length) head = '정상 ' + ok.length + '개 · 아직 연결 안 됨 ' + unset.length + '개  (이상 없음)';
  else head = '설정 전: 회사 PC 전송 프로그램을 켜면 표시됩니다';
  sh.getRange('C3').setValue(head);
  sh.getRange('C4').setValue(sender ? fmt_(sender) + '  (' + ago_(now - sender) + ')' : '아직 없음');
  sh.getRange('H4').setValue(fmt_(now));
}

/* ---------------- 처음 설정 ---------------- */

function setup() {
  const props = PropertiesService.getScriptProperties();
  let token = props.getProperty('TOKEN');
  if (!token) {
    token = Utilities.getUuid().replace(/-/g, '').slice(0, 20);
    props.setProperty('TOKEN', token);
  }
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'refresh') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('refresh').timeBased().everyMinutes(5).create();
  refresh();
  Logger.log('TOKEN = ' + token);
}

function showToken() {
  Logger.log('TOKEN = ' + PropertiesService.getScriptProperties().getProperty('TOKEN'));
}

/* ---------------- 도구 ---------------- */

function sheet_() {
  const sh = SpreadsheetApp.getActive().getSheetByName(SHEET_NAME);
  if (!sh) throw new Error('탭 없음: ' + SHEET_NAME);
  return sh;
}

function out_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

function level_(x) {
  const s = String(x || '').trim().toLowerCase();
  if (!s) return '';
  if (/^(정상|ok|good|green)$/.test(s)) return '정상';
  if (/^(주의|warn|warning|yellow)$/.test(s)) return '주의';
  if (/^(이상|bad|error|fail|red)$/.test(s)) return '이상';
  return '';
}

function hourly_(from, to, minute) {
  const a = [];
  for (let h = from; h <= to; h++) a.push(('0' + h).slice(-2) + ':' + ('0' + minute).slice(-2));
  return a;
}

// 한국시간 기준: 이미 지났어야 할 최근 회차 2개 [가장 최근, 그 전]
function dueSlots_(s, now) {
  const out = [];
  const k = new Date(now.getTime() + KST);
  for (let d = 0; d < 10 && out.length < 2; d++) {
    const day = new Date(Date.UTC(k.getUTCFullYear(), k.getUTCMonth(), k.getUTCDate() - d));
    if (s.days.indexOf(day.getUTCDay()) < 0) continue;
    for (let i = s.times.length - 1; i >= 0 && out.length < 2; i--) {
      const hm = s.times[i].split(':');
      const slot = new Date(day.getTime() + (Number(hm[0]) * 60 + Number(hm[1])) * 60000 - KST);
      if (slot.getTime() + s.grace * 60000 <= now.getTime()) out.push(slot);
    }
  }
  return out;
}

function inWork_(now) {
  const k = new Date(now.getTime() + KST);
  const m = k.getUTCHours() * 60 + k.getUTCMinutes();
  return WORK_DAYS.indexOf(k.getUTCDay()) >= 0 && m >= WORK_START && m <= WORK_END;
}

function toDate_(x) {
  if (x instanceof Date && !isNaN(x)) return x;
  const m = String(x || '').match(/(\d{4})-(\d{1,2})-(\d{1,2})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?/);
  if (!m) return null;
  return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0)) - KST);
}

function ago_(ms) {
  const m = Math.max(0, Math.floor(ms / 60000));
  if (m < 1) return '방금';
  if (m < 60) return m + '분 전';
  const h = Math.floor(m / 60);
  if (h < 24) return h + '시간 ' + (m % 60) + '분 전';
  return Math.floor(h / 24) + '일 ' + (h % 24) + '시간 전';
}

function fmt_(d) { return Utilities.formatDate(d, 'Asia/Seoul', 'yyyy-MM-dd HH:mm:ss'); }
function short_(d) { return Utilities.formatDate(d, 'Asia/Seoul', 'MM/dd HH:mm'); }
