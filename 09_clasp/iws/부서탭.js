/**
 * 계양 B/P 부서별 탭 (판금 · 도장 · IR)  — IWS_CarStock 시트용
 *
 * 하는 일
 *  1) 5분마다(그리고 시트를 열 때, 탭 2행 '새로고침' 체크 때) Car Stock · 도장부 시트를 읽어
 *     '판금', '도장', 'IR' 탭의 5행 아래를 새로 씁니다.
 *  2) 부서 탭의 노란 칸(입력 칸)을 바꾸면 바로 원래 자리에 저장합니다.
 *     - 판금 · IR 탭: 작업자 / 진행현황 / 상세 / 추가작업  →  Car Stock
 *     - 도장 탭: 순서(부스타임) / 작업상태 / SP / 특이사항  →  [계양]26년 사고 입고리스트 '도장부 시트'
 *               도장작업자  →  Car Stock
 *     - 도장 탭에서 작업상태를 '광택완료'로 바꾸면 '카톡발송대기'에 도장완료 알림을 1건 넣습니다
 *       (같은 RO가 최근 3일 안에 이미 있으면 넣지 않음 → 중복 알림 방지).
 *
 * 설치: 붙여넣고 저장 → 위쪽 함수 목록에서 deptInstall 선택 → 실행 → 권한 허용.
 * 되돌리기: 함수 목록에서 deptUninstall 실행 (탭과 데이터는 그대로 남고 자동 동작만 멈춤).
 * 다른 파일의 함수 이름과 겹치지 않게 모든 이름 앞에 dept 를 붙였습니다.
 */
var DEPT = {
  CARSTOCK_ID: '16tkFmF9-MmOLRwawMLEJEcbITL_co0caOrXf8kXTCWQ',
  INTAKE_ID: '12UIaTNXPjkiKCE0jbfbsORvaYGHjsjQsKoOvei3jM2g',
  PAINT_SHEET: '도장부 시트',
  QUEUE_SHEET: '카톡발송대기',
  ROOM: '계양 B/P 작업진행방',
  HEAD_ROW: 13,           // Car Stock 머리글 행
  FIRST: 5,               // 부서 탭 데이터 시작 행
  PAINT_FIRST: 4,         // 도장부 시트 데이터 시작 행
  PAINT_ROWS: 600,        // 도장부 시트에서 위에서부터 읽을 행 수
  IR_NAMES: ['김명환', '장유남', '장민재'],
  QUIET_MS: 60 * 1000,    // 마지막 입력 뒤 이 시간 동안은 자동 새로고침을 미룸
  TABS: {
    // 칸 번호: A=1. RO번호는 C(3)칸, 함께 작업은 D(4)칸
    // (11/26) 작업내용 옆에 'SA 전달사항' 칸 추가
    // (11/30 사용자 요청) 출고일 왼쪽에 '입고일시' 칸 추가 → 판금·IR 19칸(새로고침 체크 R2), 도장 17칸(새로고침 체크 K2, 특이사항 P)
    // (12/01 사용자 요청) 'SA 전달사항' 오른쪽에 부서 전달사항 수기 입력 칸 → 판금·IR 20칸(새로고침 S2), 도장 18칸(특이사항 Q)
    //   note: col = 그 칸 번호, next = 오른쪽에 와야 하는 머리글, like = 모양을 본뜰 입력 칸
    '판금': { cols: 20, key: 3, stamp: 3, refresh: 19, kind: 'body', with: 4, work: 16, saAfter: 16, inAt: 9, outHead: '출고일',
              note: { dept: '판금', col: 18, next: '도장상태', like: 15 },
              inputs: { 12: ['cs', '판금작업자'], 15: ['cs', '추가작업/BODY'], 18: ['note'] } },   // 진행현황·상세는 DMS 자동 (11/26)
    'IR':   { cols: 20, key: 3, stamp: 3, refresh: 19, kind: 'ir', with: 4, work: 16, saAfter: 16, inAt: 9, outHead: '출고일',
              note: { dept: 'IR', col: 18, next: '도장상태', like: 15 },
              inputs: { 12: ['cs', '판금작업자'], 15: ['cs', '추가작업/BODY'], 18: ['note'] } },   // 진행현황·상세는 DMS 자동 (11/26)
    '도장': { cols: 18, key: 3, stamp: 3, refresh: 11, kind: 'paint', with: 4, work: 14, saAfter: 14, inAt: 10, outHead: '출고',
              note: { dept: '도장', col: 16, next: '특이사항 (입력)', like: 17 },
              inputs: { 1: ['paint', 7], 7: ['paint', 5], 8: ['paint', 6], 16: ['note'], 17: ['paint', 11], 9: ['cs', '도장작업자'] } }
  },
  // 부서 전달사항 보관 탭(숨김). 부서 탭은 5분마다 다시 써지므로 원본은 여기에 RO번호로 둠. SA 시트가 머리글 이름으로 읽음
  NOTE_SHEET: '부서전달',
  NOTE_LOG: '부서전달기록',
  NOTE_DEPTS: ['판금', '도장', 'IR'],       // 보관 탭 칸 순서 (C·D·E)
  DEPTS: ['판금', 'IR', '도장'],
  DEPT_COLOR: { '판금': '#0B57B8', 'IR': '#3D0F73', '도장': '#8A3B00' },   // 부서 글자색 (바탕색은 부서색.js)
  PAINT_GO: ['도장중', '하지작업중', '광택중', '광택대기', '조립후광택'],
  CARD: 'N7'              // Car Stock통합 위 '동시작업' 카드 칸
};

/* ---------------- 설치 / 해제 ---------------- */
function deptInstall() {
  deptUninstall();
  var ss = SpreadsheetApp.openById(DEPT.CARSTOCK_ID);
  ScriptApp.newTrigger('deptRefresh').timeBased().everyMinutes(5).create();
  ScriptApp.newTrigger('deptOnEdit').forSpreadsheet(ss).onEdit().create();
  ScriptApp.newTrigger('deptOnOpen').forSpreadsheet(ss).onOpen().create();
  deptRefreshNow();
  SpreadsheetApp.openById(DEPT.INTAKE_ID).getSheetByName(DEPT.PAINT_SHEET).getRange(1, 1).getValue(); // 권한 확인
  Logger.log('설치 완료: 5분마다 새로고침 + 입력 저장');
}
function deptUninstall() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (['deptRefresh', 'deptOnEdit', 'deptOnOpen'].indexOf(t.getHandlerFunction()) >= 0) ScriptApp.deleteTrigger(t);
  });
}
function deptOnOpen() { deptRefreshNow(); }

/* ---------------- 새로고침 ---------------- */
function deptRefresh() {
  var now = new Date(), h = now.getHours(), d = now.getDay();
  if (d === 0 || h < 7 || h >= 21) return;                          // 일요일·근무시간 밖은 쉼
  var last = Number(CacheService.getScriptCache().get('dept_edit') || 0);
  if (Date.now() - last < DEPT.QUIET_MS) return;                    // 누가 방금 입력 중이면 다음 회차로
  deptRefreshNow();
}

function deptRefreshNow() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return;
  try {
    var ss = SpreadsheetApp.openById(DEPT.CARSTOCK_ID);
    try { csFromIntake_(ss); } catch (err) {   // 입고연동.gs
      Logger.log('입고리스트 연동 실패: ' + err);
      try { ss.getSheetByName(CSI.SHEET).getRange(CSI.HEAD_ROW, 1).setNote('Car Stock 갱신 실패 ' + Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'MM/dd HH:mm') + '\n' + err + (err && err.stack ? '\n' + String(err.stack).slice(0, 400) : '')); } catch (e3) {}
    }
    var data = deptLoad_(ss);
    data.act = deptActive_(data);
    var ready = {};                                    // 칸 구성이 맞는 탭만 씀 (안 맞는데 쓰면 값이 옆 칸으로 밀림)
    DEPT.DEPTS.forEach(function (k) {
      try {
        var sh = ss.getSheetByName(k);
        ready[k] = deptEnsureInCol_(sh, DEPT.TABS[k]);
        if (ready[k]) deptEnsureSaCol_(sh, DEPT.TABS[k]);
        if (ready[k]) ready[k] = deptEnsureNoteCol_(sh, DEPT.TABS[k]);
      } catch (errC) { ready[k] = false; Logger.log(k + ' 탭 칸 정리 실패: ' + errC); }
    });
    try { deptFixLayout_(ss); } catch (errL) { Logger.log('글자 잘림 정리 실패: ' + errL); }
    var notes = deptNoteStore_(ss);                    // 못 읽으면 여기서 멈춤 (전달사항 칸을 빈칸으로 덮지 않게)
    if (ready['판금']) deptWrite_(ss.getSheetByName('판금'), DEPT.TABS['판금'], deptBodyRows_(data, 'body'), notes);
    if (ready['IR'] && data.irWork) deptWrite_(ss.getSheetByName('IR'), DEPT.TABS['IR'], deptBodyRows_(data, 'ir'), notes);
    if (ready['도장']) {                                 // (12/02) 도장 탭은 끝난 차도 계속 쌓음 — 보관 탭을 못 읽으면 이번엔 도장 탭을 쓰지 않음
      var pa = null;
      try { pa = deptPaintArchLoad_(ss); } catch (errA) { Logger.log('도장누적 읽기 실패: ' + errA); }
      if (pa) { deptWrite_(ss.getSheetByName('도장'), DEPT.TABS['도장'], deptPaintRows_(data, pa), notes); deptPaintArchSave_(pa); }
    }
    deptCard_(ss, data.act);
    try { deptColorOnce_(ss, ready); } catch (errP) { Logger.log('부서 색 입히기 실패: ' + errP); }   // 부서색.js
  } finally {
    try { SpreadsheetApp.flush(); } catch (errFl) { Logger.log('쓰기 마무리 실패: ' + errFl); }   // 잠금을 풀기 전에 다 써지게
    lock.releaseLock();
  }
}

function deptLoad_(ss) {
  var cs = ss.getSheetByName(CSI.SHEET);
  var lastCol = cs.getLastColumn(), n = cs.getLastRow() - DEPT.HEAD_ROW;
  var heads = cs.getRange(DEPT.HEAD_ROW, 1, 1, lastCol).getValues()[0].map(String);
  var rows = n > 0 ? cs.getRange(DEPT.HEAD_ROW + 1, 1, n, lastCol).getDisplayValues() : [];
  function ci(name) { return heads.indexOf(name); }
  var C = {
    ro: ci('RO번호'), plate: ci('차량번호'), extra: ci('추가작업/BODY'), color: ci('컬러코드'), model: ci('모델명'), bcode: ci('바디코드'),
    sa: ci('담당SA'), stay: ci('체류일수'), inAt: ci('입고(차량접수)일시'), out: (ci('출고일') >= 0 ? ci('출고일') : ci('출고예정일시')), loc: ci('현재위치'), loc2: ci('차량위치'),
    body: ci('판금작업자'), paint: ci('도장작업자'), work: ci('작업내용'), prog: ci('작업진행현황'), det: ci('작업상세진행현황'),
    irow: ci('입고리스트 행'), done: ci('작업완료'),
    saAgree: ci('SA 전달사항'), fl: ci('F/L')
  };
  function saLine(r) {                                   // 부서 탭 작업내용 아래에 붙일 SA 전달 한 줄
    var p = [C.saAgree].map(function (j) { return j >= 0 ? String(r[j] || '').replace(/\s+/g, ' ').trim() : ''; }).filter(String);
    var s = p.join(' · ');
    return s.length > CSI.SA_TEXT_MAX ? s.substring(0, CSI.SA_TEXT_MAX) + '…' : s;
  }
  var cars = [];
  rows.forEach(function (r) {
    var ro = String(r[C.ro] || '').trim();
    if (ro.indexOf('RO') !== 0) return;
    cars.push({
      ro: ro, plate: r[C.plate], extra: r[C.extra], color: r[C.color], model: r[C.model] || r[C.bcode] || '', sa: r[C.sa],
      stay: r[C.stay] === '' ? '' : Number(r[C.stay]), inAt: r[C.inAt], out: r[C.out], loc: String(r[C.loc] || r[C.loc2] || '').trim(),
      body: r[C.body], paint: r[C.paint], work: r[C.work], prog: r[C.prog], det: r[C.det],
      irow: Number(r[C.irow]) || 0, done: String(r[C.done]).toUpperCase() === 'TRUE', saLine: saLine(r),
      flSa: C.fl >= 0 && String(r[C.fl]).trim() === 'F/L'
    });
  });
  // 입고리스트 탭의 F/L(K열) · IR작업(AA열)
  var il = ss.getSheetByName('입고리스트'), iln = il.getLastRow();
  var fl = il.getRange(1, 11, iln, 1).getValues(), irf = il.getRange(1, 27, iln, 1).getValues();
  cars.forEach(function (c) {
    // (11/30) Car Stock통합에 F/L 칸(SA 시트 기준)이 있으면 그것을 씀, 없으면 예전처럼 입고리스트 K열
    c.fl = C.fl >= 0 ? c.flSa : (c.irow > 0 && fl[c.irow - 1] && fl[c.irow - 1][0] === true);
    c.irFlag = c.irow > 0 && irf[c.irow - 1] && irf[c.irow - 1][0] === true;
  });
  // 도장부 시트 (B~K)
  var ps = SpreadsheetApp.openById(DEPT.INTAKE_ID).getSheetByName(DEPT.PAINT_SHEET);
  var pn = Math.min(DEPT.PAINT_ROWS, ps.getLastRow() - DEPT.PAINT_FIRST + 1);
  var pd = pn > 0 ? ps.getRange(DEPT.PAINT_FIRST, 2, pn, 10).getDisplayValues() : [];
  var pv = pn > 0 ? ps.getRange(DEPT.PAINT_FIRST, 7, pn, 1).getValues() : [];
  var paint = [], paintByRo = {};
  pd.forEach(function (r, i) {
    var ro = String(r[0] || '').trim();
    if (!ro) return;
    var p = { ro: ro, out: r[1], model: String(r[2]).trim(), state: String(r[3]).trim(), sp: r[4], booth: pv[i][0], boothText: r[5],
              plate: r[6], color: r[7], work: r[8], note: r[9], idx: i };
    paint.push(p);
    if (!paintByRo[ro]) paintByRo[ro] = p;
  });
  // 오늘 광택완료 (카톡발송대기)
  var qs = SpreadsheetApp.openById(DEPT.INTAKE_ID).getSheetByName(DEPT.QUEUE_SHEET), qn = qs.getLastRow();
  var today = {}, tz = Session.getScriptTimeZone(), td = Utilities.formatDate(new Date(), tz, 'yyyyMMdd');
  if (qn > 1) {
    var from = Math.max(2, qn - 300);
    qs.getRange(from, 1, qn - from + 1, 3).getValues().forEach(function (r) {
      if (r[0] instanceof Date && r[1] === '도장완료' && Utilities.formatDate(r[0], tz, 'yyyyMMdd') === td) today[String(r[2])] = true;
    });
  }
  var inTs = deptInTimes_();
  var csByRo = {};
  cars.forEach(function (c) { c.inTs = inTs[c.ro] || c.inAt; csByRo[c.ro] = c; });   // 시각을 못 읽으면 날짜만
  return { cars: cars, csByRo: csByRo, paint: paint, paintByRo: paintByRo, today: today, inTs: inTs, irWork: deptIrWork_() };
}

/* (12/01 사용자 요청) IR 탭 작업내용 = DMS 사고정비 작업명에서 '진단점검' 항목만 뺀 것.
 * '진단', '진단점검', '진단 점검'이 / 나 , 로 나뉜 한 항목일 때만 뺌 ('진단 (레이저라이트 프로그램)' 같은 글은 남김) */
function deptIrText_(nm) {
  var s = String(nm || '').replace(/\s+/g, ' ').trim().replace(/^사고 ?정비 ?-? ?/, '');
  var t = s.replace(/(^|[\/,]) ?진단 ?(점검)? ?(?=[\/,]|$)/g, '$1');
  if (t === s) return s;
  return t.replace(/([\/,])(?: ?[\/,])+/g, '$1').replace(/^[ \/,\-]+|[ \/,\-]+$/g, '').replace(/ {2,}/g, ' ');
}
/* DMS작업 탭(입고리스트 시트)의 IR 줄: RO번호 → 보여 줄 작업명 목록 ([] = 진단점검뿐). 못 읽으면 null → IR 탭은 지난 화면 그대로 */
function deptIrWork_() {
  try {
    var sh = SpreadsheetApp.openById(DEPT.INTAKE_ID).getSheetByName('DMS작업'), n = sh.getLastRow();
    if (n < 2) { Logger.log('DMS작업 탭이 비어 있음'); return null; }
    var T = sh.getRange(1, 1, n, sh.getLastColumn()).getDisplayValues();
    var h = T[0].map(function (x) { return String(x).trim(); });
    var iRo = h.indexOf('RO번호'), iD = h.indexOf('부서'), iN = h.indexOf('작업명');
    if (iRo < 0 || iD < 0 || iN < 0) { Logger.log('DMS작업 탭에 RO번호·부서·작업명 칸이 없음'); return null; }
    var m = {};
    T.slice(1).forEach(function (r) {
      var ro = String(r[iRo]).trim();
      if (!ro || String(r[iD]).trim() !== 'IR') return;
      var list = m[ro] || (m[ro] = []), t = deptIrText_(r[iN]);
      if (t && list.indexOf(t) < 0) list.push(t);
    });
    return m;
  } catch (err) { Logger.log('DMS 사고정비 읽기 실패: ' + err); return null; }
}

/* (11/30) 입고일시: SA 시트 DMS_RO 탭의 '차량접수일시' (RO번호 → '2026-11-23 10:02:18'). 못 읽으면 빈 목록 */
function deptInTimes_() {
  var m = {};
  try {
    var sh = SpreadsheetApp.openById(CSI.SA_ID).getSheetByName('DMS_RO'), n = sh.getLastRow() - 1;
    if (n < 1) return m;
    var h = sh.getRange(1, 1, 1, sh.getLastColumn()).getDisplayValues()[0].map(function (x) { return String(x).trim(); });
    var iRo = h.indexOf('RO번호'), iAt = h.indexOf('차량접수일시');
    if (iRo < 0 || iAt < 0) { Logger.log('DMS_RO 에 RO번호·차량접수일시 칸이 없음'); return m; }
    var ro = sh.getRange(2, iRo + 1, n, 1).getDisplayValues(), at = sh.getRange(2, iAt + 1, n, 1).getDisplayValues();
    for (var i = 0; i < n; i++) {
      var k = String(ro[i][0]).trim(), v = String(at[i][0]).trim();
      if (k && v && !m[k]) m[k] = v;
    }
  } catch (err) { Logger.log('입고일시 읽기 실패: ' + err); }
  return m;
}

function deptNames_(s) { return String(s || '').split(/[,\n\/]+/).map(function (x) { return x.trim(); }).filter(String); }
function deptMd_(s) {                                   // '2026-11-30 23:30:00' → '11-30 23:30', '2026. 11. 30' → '11-30'
  var m = String(s || '').match(/(\d{4})\D+(\d{1,2})\D+(\d{1,2})(?:\D+(\d{1,2}):(\d{2}))?/);
  if (!m) return String(s || '');
  var md = ('0' + m[2]).slice(-2) + '-' + ('0' + m[3]).slice(-2);
  return m[4] ? md + ' ' + ('0' + m[4]).slice(-2) + ':' + m[5] : md;
}

function deptBodyRows_(data, kind) {
  var list = data.cars.filter(function (c) {
    if (c.done) return false;
    var names = deptNames_(c.body);
    var hasIr = c.irFlag || names.some(function (n) { return DEPT.IR_NAMES.indexOf(n) >= 0; });
    var nonIr = names.filter(function (n) { return DEPT.IR_NAMES.indexOf(n) < 0; });
    if (kind === 'ir') return hasIr || ((data.irWork || {})[c.ro] || []).length > 0;   // DMS에 사고정비(진단점검 말고)가 있으면 IR 탭에
    return !(hasIr && nonIr.length === 0);
  });
  list.sort(function (a, b) { var x = a.inTs || '9999', y = b.inTs || '9999'; return x < y ? -1 : x > y ? 1 : (a.ro < b.ro ? -1 : 1); });   // 입고일 없는 줄은 맨 아래
  return list.map(function (c, i) {
    var p = data.paintByRo[c.ro];
    var ps = p ? (p.state || '대기') : '';
    return [i + 1, c.plate, c.ro, deptWith_(data.act, c.ro, kind === 'ir' ? 'IR' : '판금'), c.model, c.color, c.sa, c.stay, deptMd_(c.inTs), deptMd_(c.out), c.loc, c.body, c.prog, c.det, c.extra,
            kind === 'ir' ? deptIrCell_((data.irWork || {})[c.ro]) : deptWorkText_(c.work, ''),
      c.saLine || '', '', ps, c.fl ? 'F/L' : ''];   // SA 다음 '' = 부서 전달사항 (deptWrite_ 가 채움)
  });
}
function deptIrCell_(list) {
  if (!list) return '(DMS 사고정비 입력 전)';
  return list.length ? deptWorkText_(list.join(' / '), '') : '(진단점검 외 사고정비 작업 없음)';
}

/* (12/02 사용자 요청) 도장 탭은 작업완료·광택완료·인보이스가 끝나도, 도장부 시트에서 줄이 없어져도 지우지 않고 계속 쌓음.
 *  - 도장부 시트에 아직 있는 차: 지금 값으로 (작업중이 위, 끝난 차는 아래 · 출고일 최근순)
 *  - 도장부 시트에서 사라진 차: 숨김 탭 '도장누적'에 저장해 둔 마지막 줄을 그대로 아래에 둠
 *  pa 가 없으면(시험용) 보관 탭 없이 지금 도장부 시트 줄만 돌려줌 */
function deptPaintRows_(data, pa) {
  function ymd(s) { var m = String(s || '').match(/(\d{4})\D+(\d{1,2})\D+(\d{1,2})/); return m ? m[1] + ('0' + m[2]).slice(-2) + ('0' + m[3]).slice(-2) : ''; }
  var seen = {}, act = [], rest = [];
  data.paint.forEach(function (p) {
    if (seen[p.ro]) return;
    if (p.state === '도장없음' && !(pa && pa.map[p.ro])) return;   // 도장 안 하는 차는 새로 올리지 않음 (이미 올라온 차는 계속 둠)
    seen[p.ro] = 1;
    var c = data.csByRo[p.ro];
    if (p.state === '광택완료' || (c && c.done)) rest.push(p); else act.push(p);
  });
  function bn(p) { var v = Number(p.booth); return p.booth === '' || isNaN(v) ? 1e12 : v; }
  act.sort(function (a, b) { return bn(a) - bn(b) || a.idx - b.idx; });
  rest.sort(function (a, b) { var x = ymd(a.out), y = ymd(b.out); return x < y ? 1 : x > y ? -1 : (a.ro < b.ro ? -1 : 1); });
  function toRow(p) {
    var c = data.csByRo[p.ro] || {};
    var bp = [c.prog, c.det].filter(String).join(' · ');
    return [p.booth === '' ? '' : p.booth, p.plate || c.plate || '', p.ro, deptWith_(data.act, p.ro, '도장'), p.model || '', p.color || c.color || '', p.state, p.sp, c.paint || '',
            deptMd_((data.inTs || {})[p.ro] || c.inAt), deptMd_(p.out), c.loc || '', bp, deptWorkText_(p.work, ''), c.saLine || '', '', p.note, c.sa || ''];
  }
  var out = act.map(function (p) { return { ro: p.ro, key: '', row: toRow(p) }; });
  var tail = rest.map(function (p) { return { ro: p.ro, key: ymd(p.out), row: toRow(p) }; });
  if (pa) {                                                   // 도장부 시트에서 사라진 차: 저장해 둔 마지막 줄
    pa.list.forEach(function (o) { if (!seen[o.ro]) { tail.push({ ro: o.ro, key: o.key, row: o.row }); seen[o.ro] = 1; } });
    tail.sort(function (a, b) { return a.key < b.key ? 1 : a.key > b.key ? -1 : (a.ro < b.ro ? -1 : 1); });
  }
  var all = out.concat(tail);
  if (pa) pa.next = all;
  return all.map(function (o) { return o.row; });
}
var DEPT_ARCH_HEAD = ['RO번호', '출고일', '행(JSON)', '저장시각'];
function deptPaintArchLoad_(ss) {
  var sh = deptNoteTab_(ss, '도장누적', DEPT_ARCH_HEAD);
  var got = sh.getRange(1, 1, 1, 4).getDisplayValues()[0].map(function (x) { return String(x).trim(); });
  if (got.join('|') !== DEPT_ARCH_HEAD.join('|')) throw new Error('도장누적 탭의 칸 순서가 달라 손대지 않음');
  var n = sh.getLastRow() - 1, list = [], map = Object.create(null);
  if (n > 0) sh.getRange(2, 1, n, 4).getDisplayValues().forEach(function (r) {
    var ro = String(r[0]).trim(); if (!ro || map[ro]) return;
    var row = JSON.parse(r[2]);                                    // 못 읽으면 예외 → 도장 탭을 쓰지 않고 멈춤 (줄을 잃지 않게)
    if (!Array.isArray(row) || row.length !== DEPT.TABS['도장'].cols) throw new Error('도장누적 줄 형식 이상: ' + ro);
    map[ro] = 1; list.push({ ro: ro, key: String(r[1]).trim(), row: row });
  });
  return { sh: sh, list: list, map: map, next: null, n: n };
}
function deptPaintArchSave_(pa) {                                  // 도장 탭에 쓴 뒤 부름. 바뀐 게 없으면 쓰지 않음
  if (!pa || !pa.next || !pa.next.length) return;
  var data = pa.next.map(function (o) { var j = JSON.stringify(o.row); return [o.ro, o.key, j.length > 45000 ? j.slice(0, 0) + JSON.stringify(o.row.map(function (x) { return String(x).slice(0, 2000); })) : j, '']; });   // 셀 5만자 한도 보호
  if (data.length < pa.list.length) return;                        // 줄이 줄어드는 저장은 하지 않음 (누적 보호)
  var same = data.length === pa.list.length && data.every(function (r, i) { return r[0] === pa.list[i].ro && r[1] === pa.list[i].key && r[2] === JSON.stringify(pa.list[i].row); });
  if (same) return;
  var stamp = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'MM/dd HH:mm');
  data.forEach(function (r) { r[3] = stamp; });
  if (pa.sh.getMaxRows() < data.length + 1) pa.sh.insertRowsAfter(pa.sh.getMaxRows(), data.length + 50);
  pa.sh.getRange(2, 1, data.length, 4).setValues(data);          // 줄 수는 줄지 않으므로 지울 칸 없음
}// 작업내용 + (SA가 적은 내용이 있으면) 다음 줄에 '▶SA ...'
function deptWorkText_(work, sa) {
  var w = String(work || '').replace(/\s+/g, ' ').trim();
  if (/^[=+]/.test(w)) w = "'" + w;
  return sa ? (w ? w + '\n' : '') + '▶SA ' + sa : w;
}

function deptWrite_(sh, spec, rows, notes) {
  if (!sh) return;
  var max = Math.max(sh.getMaxRows() - DEPT.FIRST + 1, 1);
  if (rows.length > max) { sh.insertRowsAfter(sh.getMaxRows(), rows.length - max + 20); max = sh.getMaxRows() - DEPT.FIRST + 1; }
  var lastOld = Math.max(sh.getLastRow() - DEPT.FIRST + 1, 0);
  var cur = lastOld > 0 ? sh.getRange(DEPT.FIRST, 1, lastOld, spec.cols).getDisplayValues() : [];
  if (spec.note) deptNoteFill_(notes, spec, cur, rows);    // 덮어쓰기 바로 전에: 아직 저장 안 된 입력을 챙기고 칸을 채움
  var same = cur.length === rows.length && rows.every(function (r, i) {
    return r.every(function (v, j) { return String(v) === String(cur[i][j]); });
  });
  if (!same) {
    if (lastOld > rows.length) sh.getRange(DEPT.FIRST + rows.length, 1, lastOld - rows.length, spec.cols).clearContent();
    // 차 순서가 그대로면 전달사항 칸은 달라진 줄만 씀 (지금 적고 있는 글을 새로고침이 덮지 않게)
    var keep = spec.note && cur.length === rows.length && rows.every(function (r, i) { return String(r[spec.key - 1]) === String(cur[i][spec.key - 1]); });
    if (keep) {
      var c = spec.note.col;
      [[1, c - 1], [c + 1, spec.cols - c]].forEach(function (b) {
        if (b[1] > 0) sh.getRange(DEPT.FIRST, b[0], rows.length, b[1]).setValues(rows.map(function (r) { return r.slice(b[0] - 1, b[0] - 1 + b[1]); }));
      });
      rows.forEach(function (r, i) {
        if (String(r[c - 1]).replace(/^'/, '').trim() !== String(cur[i][c - 1]).trim()) sh.getRange(DEPT.FIRST + i, c).setNumberFormat('@').setValue(r[c - 1]);
      });
    } else if (rows.length) {
      if (spec.note) sh.getRange(DEPT.FIRST, spec.note.col, rows.length, 1).setNumberFormat('@');   // 붙여넣기로 서식이 바뀌어도 글 그대로
      sh.getRange(DEPT.FIRST, 1, rows.length, spec.cols).setValues(rows);
    }
    if (rows.length && spec.with) {                              // 함께 작업 칸: 부서마다 글자색
      sh.getRange(DEPT.FIRST, spec.with, rows.length, 1).setRichTextValues(rows.map(function (r) { return [deptRich_(r[spec.with - 1], deptTabInk_(sh.getName()).colors)]; }));
    }
    if (rows.length && spec.work) {                              // 작업내용의 [판금]·[도장]·[IR] 토막을 부서색으로
      try { var ink = deptTabInk_(sh.getName()); deptPaintWork_(sh, DEPT.FIRST, spec.work, rows.map(function (r) { return r[spec.work - 1]; }), ink.base, ink.colors); }
      catch (errW) { Logger.log(sh.getName() + ' 작업내용 색 실패: ' + errW); }
    }
  }
  sh.getRange(2, spec.stamp).setValue('갱신 ' + Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'MM/dd HH:mm'));
}

/* (11/30) 부서 탭 '출고일'(도장 탭은 '출고') 왼쪽에 '입고일시' 칸을 한 번 끼워 넣음. 칸이 제자리에 있으면 true */
function deptEnsureInCol_(sh, spec) {
  if (!sh) return false;
  var HR = DEPT.FIRST - 1, a = spec.inAt;
  var h = sh.getRange(HR, a, 1, 2).getDisplayValues()[0].map(function (x) { return String(x).trim(); });
  if (h[0] === '입고일시' && h[1] === spec.outHead) return true;
  if (h[0] === '입고일' && h[1] === spec.outHead) {      // 날짜만 넣던 칸 → 이름을 바꾸고 시각이 보이게 넓힘
    sh.getRange(HR, a).setValue('입고일시');
    sh.setColumnWidth(a, 84);
    SpreadsheetApp.flush();
    return true;
  }
  if (!(h[0] === '' && h[1] === spec.outHead)) {         // 빈 머리글 + 오른쪽이 출고일 = 지난번에 넣다 만 칸 → 마저 꾸밈
    if (h[0] !== spec.outHead) { Logger.log(sh.getName() + ': ' + spec.outHead + ' 칸 위치가 달라 입고일시 칸을 안 넣음'); return false; }
    sh.insertColumnBefore(a);                            // 수식·색 규칙·입력 목록은 시트가 알아서 한 칸 밀어 줌
  }
  var n = sh.getMaxRows() - HR + 1;
  sh.getRange(HR, a + 1, n, 1).copyTo(sh.getRange(HR, a, n, 1), SpreadsheetApp.CopyPasteType.PASTE_FORMAT, false);
  sh.getRange(HR + 1, a, n - 1, 1).clearDataValidations().setNumberFormat('@');   // '11-27' 이 날짜로 바뀌지 않게
  sh.getRange(HR, a).setValue('입고일시');
  sh.setColumnWidth(a, 84);
  var top = sh.getRange(2, a), dv = top.getDataValidation();   // 새 칸 2행에 따라 들어온 '새로고침' 체크박스만 지움 (도장 탭)
  if (dv && dv.getCriteriaType() === SpreadsheetApp.DataValidationCriteria.CHECKBOX) top.clearContent().clearDataValidations();
  // '오늘 출고' 색 규칙이 새 칸까지 넓어지면 출고일 칸만 남김
  var today = '$' + sh.getRange(1, a + 1).getA1Notation().replace(/\d+/g, '') + (HR + 1);
  sh.setConditionalFormatRules(sh.getConditionalFormatRules().map(function (r) {
    var g = r.getRanges(), c = r.getBooleanCondition(), f = c ? String(c.getCriteriaValues()[0]) : '';
    if (f.indexOf(today) < 0 || f.indexOf('TODAY()') < 0 || g.length !== 1 || g[0].getColumn() !== a || g[0].getNumColumns() !== 2) return r;
    return r.copy().setRanges([sh.getRange(g[0].getRow(), a + 1, g[0].getNumRows(), 1)]).build();
  }));
  SpreadsheetApp.flush();
  return true;
}

/* (11/26) 부서 탭 '작업내용' 오른쪽에 'SA 전달사항' 칸을 한 번 끼워 넣음 (이미 있으면 그대로) */
function deptEnsureSaCol_(sh, spec) {
  if (!sh || !spec.saAfter) return;
  var HR = DEPT.FIRST - 1, a = spec.saAfter;
  var h = sh.getRange(HR, 1, 1, Math.max(sh.getLastColumn(), a + 1)).getValues()[0].map(function (x) { return String(x).trim(); });
  // (11/26) 진행현황·상세는 DMS 자동이므로 머리글에서 '(입력)'을 '(DMS)'로
  h.forEach(function (x, j) { if (x === '진행현황 (입력)' || x === '상세 (입력)') sh.getRange(HR, j + 1).setValue(x.replace('(입력)', '(DMS)')); });
  if (h[a] === 'SA 전달사항') return;                       // a 는 1부터 센 칸 → h[a] 가 그 오른쪽 칸
  if (h[a - 1] !== '작업내용') { Logger.log(sh.getName() + ': 작업내용 칸 위치가 달라 SA 칸을 안 넣음'); return; }
  sh.insertColumnAfter(a);
  var n = sh.getMaxRows() - HR + 1;
  sh.getRange(HR, a, n, 1).copyTo(sh.getRange(HR, a + 1, n, 1), SpreadsheetApp.CopyPasteType.PASTE_FORMAT, false);
  sh.getRange(HR, a + 1).setValue('SA 전달사항').setBackground('#8A6500').setFontColor('#FFFFFF');
  sh.getRange(HR + 1, a + 1, n - 1, 1).clearDataValidations().setWrapStrategy(SpreadsheetApp.WrapStrategy.WRAP);
  sh.setColumnWidth(a + 1, 190);
  SpreadsheetApp.flush();
}
/* (12/01) 'SA 전달사항' 오른쪽에 부서 전달사항 입력 칸을 한 번 끼워 넣음. 칸이 제자리에 있으면 true
 *  머리글은 맨 마지막에 적음 → 중간에 끊기면 다음 새로고침이 이어서 마저 꾸밈 */
function deptNoteHead_(spec) { return spec.note.dept + ' 전달사항 (입력)'; }
function deptEnsureNoteCol_(sh, spec) {
  if (!sh || !spec.note) return !!sh;
  var HR = DEPT.FIRST - 1, c = spec.note.col, name = deptNoteHead_(spec);
  var w = Math.min(sh.getMaxColumns() - c + 2, 3);
  var h = sh.getRange(HR, c - 1, 1, w).getDisplayValues()[0].map(function (x) { return String(x).trim(); });   // [왼쪽, 그 칸, 오른쪽]
  if (h[1] === name) return true;
  var half = h[1] === '' && h[2] === spec.note.next;                      // 지난번에 넣다 만 칸
  if (h[0] !== 'SA 전달사항' || !(half || h[1] === spec.note.next)) { Logger.log(sh.getName() + ': SA 전달사항 칸 위치가 달라 전달사항 칸을 안 넣음'); return false; }
  if (!half) sh.insertColumnAfter(c - 1);                                 // 수식·색 규칙은 시트가 알아서 한 칸 밀어 줌
  var n = sh.getMaxRows() - HR + 1;
  sh.getRange(HR, spec.note.like, n, 1).copyTo(sh.getRange(HR, c, n, 1), SpreadsheetApp.CopyPasteType.PASTE_FORMAT, false);   // 다른 노란 입력 칸과 같은 모양
  sh.getRange(HR + 1, c, n - 1, 1).clearDataValidations().setNumberFormat('@').setWrapStrategy(SpreadsheetApp.WrapStrategy.WRAP);   // '12-3' 이 날짜로 바뀌지 않게
  sh.setColumnWidth(c, 180);
  if (spec.refresh > c) {                                                  // 판금·IR: '새로고침 … 오른쪽 칸 체크' 글이 체크칸에서 멀어지지 않게 옆으로 옮김
    var t = sh.getRange(2, c - 2), to = sh.getRange(2, c);
    if (/새로고침/.test(t.getDisplayValue()) && to.getDisplayValue() === '') { t.copyTo(to); t.clearContent(); to.setHorizontalAlignment('right'); }
  }
  var help = sh.getRange(3, 3), txt = String(help.getValue());             // 3행 설명 (C열부터 합친 칸)
  if (txt && txt.indexOf(spec.note.dept + ' 전달사항') < 0) {
    help.setValue(txt + '\n' + spec.note.dept + ' 전달사항(노란 칸)에 적은 내용은 SA 시트에 보입니다(최대 10분). 지우면 SA 시트에서도 지워집니다.');
    if (sh.getRowHeight(3) < 66) sh.setRowHeight(3, 66);
  }
  sh.getRange(HR, c).setValue(name);
  SpreadsheetApp.flush();
  return true;
}

/* ---------------- 부서 전달사항 보관 (12/01) ---------------- */
// '부서전달' 탭(숨김): RO번호 | 차량번호 | 판금 | 도장 | IR | 수정시각. 한 번 생긴 줄은 지우지 않음 (출고·완료 뒤에도 SA 시트에서 보임)
// 읽고 쓰는 곳은 모두 스크립트 잠금 안에서만 부름
function deptNoteTab_(ss, name, head) {
  var sh = ss.getSheetByName(name);
  if (sh && String(sh.getRange(1, 1).getDisplayValue()).trim() === head[0]) return sh;
  if (!sh) sh = ss.insertSheet(name, ss.getSheets().length);
  if (sh.getLastRow() > 0 && String(sh.getRange(1, 1).getDisplayValue()).trim() !== '') throw new Error(name + ' 탭의 머리글이 달라 손대지 않음');
  sh.getRange(1, 1, sh.getMaxRows(), head.length).setNumberFormat('@');
  sh.getRange(1, 1, 1, head.length).setValues([head]).setFontWeight('bold').setBackground('#D9D9D9');
  sh.setFrozenRows(1);
  sh.hideSheet();
  return sh;
}
function deptNoteStore_(ss) {
  var head = ['RO번호', '차량번호'].concat(DEPT.NOTE_DEPTS.map(function (d) { return d + ' 전달사항'; }), ['수정시각']);
  var sh = deptNoteTab_(ss, DEPT.NOTE_SHEET, head);
  var got = sh.getRange(1, 1, 1, head.length).getDisplayValues()[0].map(function (x) { return String(x).trim(); });
  if (got.join('|') !== head.join('|')) throw new Error(DEPT.NOTE_SHEET + ' 탭의 칸 순서가 달라 손대지 않음');
  var n = sh.getLastRow() - 1, map = Object.create(null);
  if (n > 0) sh.getRange(2, 1, n, head.length).getDisplayValues().forEach(function (r, i) {
    var ro = String(r[0]).trim();
    if (ro && !map[ro]) map[ro] = { row: i + 2, v: r };
  });
  return { ss: ss, sh: sh, map: map, last: Math.max(sh.getLastRow(), 1) };
}
function deptNoteGet_(st, ro, dept) {
  var o = st.map[ro];
  return o ? String(o.v[2 + DEPT.NOTE_DEPTS.indexOf(dept)] || '').trim() : '';
}
function deptNoteText_(s) { s = String(s == null ? '' : s); return /^[=+]/.test(s) ? "'" + s : s; }   // 글이 수식으로 읽히지 않게
function deptNoteRow_(sh, row, values) {
  if (sh.getMaxRows() < row) sh.insertRowsAfter(sh.getMaxRows(), row - sh.getMaxRows() + 200);
  sh.getRange(row, 1, 1, values.length).setNumberFormat('@').setValues([values.map(deptNoteText_)]);
}
// 바뀐 때만 저장하고 '부서전달기록' 탭에 이전·새 내용을 남김 (실수로 지워도 되찾을 수 있게)
function deptNoteSave_(st, ro, plate, dept, value, how) {
  var v = String(value == null ? '' : value).trim(), old = deptNoteGet_(st, ro, dept);
  if (v === old) return false;
  var o = st.map[ro];
  if (!o) o = st.map[ro] = { row: ++st.last, v: [ro, '', '', '', '', ''] };
  var now = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd HH:mm:ss');
  o.v[1] = plate || o.v[1];
  o.v[2 + DEPT.NOTE_DEPTS.indexOf(dept)] = v;
  o.v[o.v.length - 1] = now;
  deptNoteRow_(st.sh, o.row, o.v);
  try {
    var log = deptNoteTab_(st.ss, DEPT.NOTE_LOG, ['시각', 'RO번호', '차량번호', '부서', '이전 내용', '새 내용', '저장 경로']);
    deptNoteRow_(log, log.getLastRow() + 1, [now, ro, plate || '', dept, old, v, how]);
  } catch (err) { Logger.log('전달사항 기록 실패: ' + err); }
  return true;
}
/* 부서 탭을 덮어쓰기 직전: 탭에 적혀 있는데 보관 탭과 다른 글(저장이 아직 안 됐거나 실패한 입력)을 먼저 저장한 뒤, 새 표의 전달사항 칸을 채움.
 * 빈칸은 여기서 저장하지 않음(지우기는 입력 저장이 처리) → 칸이 비어 보여도 보관된 글이 사라지지 않음 */
function deptNoteFill_(st, spec, cur, rows) {
  var k = spec.note.col - 1, key = spec.key - 1, dept = spec.note.dept, taken = Object.create(null);
  cur.forEach(function (r) {
    var ro = String(r[key] || '').trim(), v = String(r[k] || '').trim();
    if (!ro || !v || taken[ro] || v === deptNoteGet_(st, ro, dept)) return;
    taken[ro] = true;
    deptNoteSave_(st, ro, r[1], dept, v, '새로고침 때');
  });
  rows.forEach(function (r) { r[k] = deptNoteText_(deptNoteGet_(st, String(r[key] || '').trim(), dept)); });
}
/* 입력 저장: 잠금을 얻은 지금, 그 RO가 있는 줄의 글을 읽어 저장 (그사이 새로고침으로 줄이 옮겨져도 다른 차에 저장되지 않게)
 * 돌려줌: plate = 저장한 차, same = 지금 칸의 글이 사람이 적은 글(typed)과 같은지 */
function deptSetNote_(ctx, sh, spec, row, ro, typed, plate) {
  if (!ctx.note) ctx.note = deptNoteStore_(sh.getParent());
  var n = sh.getLastRow() - DEPT.FIRST + 1;
  var ros = n > 0 ? sh.getRange(DEPT.FIRST, spec.key, n, 1).getDisplayValues().map(function (r) { return String(r[0]).trim(); }) : [];
  var i = ros[row - DEPT.FIRST] === ro ? row - DEPT.FIRST : ros.indexOf(ro);
  var v = typed, p = plate;
  if (i >= 0) {
    var cells = sh.getRange(DEPT.FIRST + i, 1, 1, spec.cols).getDisplayValues()[0];
    v = cells[spec.note.col - 1]; p = String(cells[1]).trim();
  }
  deptNoteSave_(ctx.note, ro, p, spec.note.dept, v, '입력');
  return { plate: p, same: String(v == null ? '' : v).trim() === String(typed == null ? '' : typed).replace(/^'/, '').trim() };
}

/* (11/26) 글자 잘림 점검 결과 한 번 정리: 현황판 머리글 줄 높이, 부서 탭 2행(숫자 줄) 줄바꿈, 부서 탭 차 줄 높이 */
function deptFixLayout_(ss) {
  var props = PropertiesService.getScriptProperties();
  if (props.getProperty('layout_1126') === 'v3') return;
  var cs = ss.getSheetByName(CSI.SHEET);
  [[3, 40], [6, 40], [7, 80], [10, 58], [11, 64]].forEach(function (x) { if (cs.getRowHeight(x[0]) < x[1]) cs.setRowHeight(x[0], x[1]); });
  DEPT.DEPTS.forEach(function (k) {
    var sh = ss.getSheetByName(k); if (!sh) return;
    var w = sh.getLastColumn();
    sh.getRange(2, 1, 1, w).setWrapStrategy(SpreadsheetApp.WrapStrategy.WRAP);
    if (sh.getRowHeight(2) < 52) sh.setRowHeight(2, 52);
    if (sh.getRowHeight(DEPT.FIRST - 1) < 40) sh.setRowHeight(DEPT.FIRST - 1, 40);
    var n = sh.getMaxRows() - DEPT.FIRST + 1;
    if (n > 0) sh.setRowHeights(DEPT.FIRST, n, 104);                 // 작업내용(DMS 작업명 전체)이 6줄까지 보이게
  });
  props.setProperty('layout_1126', 'v3');
}
/* ---------------- 동시작업 ---------------- */
// 지금 작업 중인 부서만 셉니다: 판금 = 판금 작업자(IR 3명 말고) 있고 상세가 완료 아님
//   IR = IR 작업자(김명환·장유남·장민재) 있고 상세가 완료 아님
//   도장 = 작업상태가 도장중·하지작업중·광택중·광택대기·조립후광택 이거나 SP 배정 (광택완료·도장없음 제외)
function deptActive_(data) {
  var m = {};
  function add(ro, k) { (m[ro] = m[ro] || {})[k] = true; }
  data.cars.forEach(function (c) {
    if (c.done || String(c.det).trim() === '완료') return;
    var names = deptNames_(c.body);
    if (names.some(function (n) { return DEPT.IR_NAMES.indexOf(n) < 0; })) add(c.ro, '판금');
    if (names.some(function (n) { return DEPT.IR_NAMES.indexOf(n) >= 0; })) add(c.ro, 'IR');
  });
  var seen = {};
  data.paint.forEach(function (p) {
    if (seen[p.ro]) return;
    seen[p.ro] = 1;
    var c = data.csByRo[p.ro], st = p.state;
    if (!c || c.done || st === '광택완료' || st === '도장없음') return;
    if (DEPT.PAINT_GO.indexOf(st) >= 0 || String(p.sp).trim()) add(p.ro, '도장');
  });
  return m;
}
function deptWith_(act, ro, self) {
  var a = act[ro] || {};
  return DEPT.DEPTS.filter(function (k) { return k !== self && a[k]; }).join(' · ');
}
function deptRich_(v, colors) {
  var t = String(v || ''), b = SpreadsheetApp.newRichTextValue().setText(t);
  DEPT.DEPTS.forEach(function (k) {
    var i = t.indexOf(k);
    if (i >= 0) b.setTextStyle(i, i + k.length, SpreadsheetApp.newTextStyle().setBold(true).setForegroundColor((colors || DEPT.DEPT_COLOR)[k]).build());
  });
  return b.build();
}
function deptCard_(ss, act) {
  var cnt = {}, total = 0;
  Object.keys(act).forEach(function (ro) {
    var ks = DEPT.DEPTS.filter(function (k) { return act[ro][k]; });
    if (ks.length < 2) return;
    total++;
    var label = ks.length === 3 ? '세 부서' : ks.join('+');
    cnt[label] = (cnt[label] || 0) + 1;
  });
  var order = ['판금+IR', '판금+도장', 'IR+도장', '세 부서'];
  var txt = total + '대' + (total ? '\n' + order.filter(function (k) { return cnt[k]; }).map(function (k) { return k + ' ' + cnt[k]; }).join(' · ') : '');
  var cell = ss.getSheetByName(CSI.SHEET).getRange(DEPT.CARD);
  if (cell.getDisplayValue() !== txt) cell.setValue(txt);
}

/* ---------------- 입력 저장 ---------------- */
function deptOnEdit(e) {
  if (!e || !e.range) return;
  var sh = e.range.getSheet(), spec = DEPT.TABS[sh.getName()];
  if (!spec) return;
  var r0 = e.range.getRow(), c0 = e.range.getColumn();
  if (r0 === 2 && c0 === spec.refresh) {                         // '새로고침' 체크
    if (e.range.getValue() === true) { deptRefreshNow(); e.range.setValue(false); }
    return;
  }
  if (r0 < DEPT.FIRST) return;
  // 칸 구성이 아직 안 바뀐 탭이면 칸 번호가 어긋나므로 저장하지 않음
  if (!/^입고일(시)?$/.test(String(sh.getRange(DEPT.FIRST - 1, spec.inAt).getDisplayValue()).trim()) ||
      (spec.note && String(sh.getRange(DEPT.FIRST - 1, spec.note.col).getDisplayValue()).trim() !== deptNoteHead_(spec))) {
    (e.source || SpreadsheetApp.getActive()).toast('표 칸을 정리하기 전입니다. 새로고침한 뒤 다시 입력해 주세요.', '저장 안 됨', 8);
    return;
  }
  CacheService.getScriptCache().put('dept_edit', String(Date.now()), 600);
  var nr = e.range.getNumRows(), nc = e.range.getNumColumns();
  var vals = e.range.getValues(), keys = sh.getRange(r0, spec.key, nr, 1).getValues();
  var plates = sh.getRange(r0, 2, nr, 1).getDisplayValues();
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  var ctx = {}, bad = [], ok = 0, noteCar = '';
  try {
    SpreadsheetApp.flush();                                       // 기다리는 동안 다른 실행이 쓴 값을 새로 읽게
    for (var i = 0; i < nr; i++) {
      var ro = String(keys[i][0] || '').trim();
      for (var j = 0; j < nc; j++) {
        var t = spec.inputs[c0 + j];
        if (!t) continue;
        if (!ro) { bad.push((r0 + i) + '행: RO번호 없음'); continue; }
        var v = vals[i][j], plate = String(plates[i][0] || '').trim();
        if (t[0] === 'note') {                                    // 한 칸 입력이면 e.value 가 사람이 적은 그대로의 글
          var n1 = deptSetNote_(ctx, sh, spec, r0 + i, ro, nr === 1 && nc === 1 && e.value !== undefined ? e.value : v, plate);
          if (n1.same) { noteCar = n1.plate; ok++; }
          else bad.push(n1.plate + ': 그사이 표가 새로 써졌습니다. 전달사항 칸을 확인해 다시 적어 주세요');
          continue;
        }
        var done = t[0] === 'cs' ? deptSetCs_(ctx, ro, t[1], v) : deptSetPaint_(ctx, ro, t[1], v, plate);
        if (done) ok++; else bad.push(plates[i][0] + ' (' + ro + '): 원래 시트에서 차를 못 찾음');
      }
    }
  } finally {
    try { SpreadsheetApp.flush(); } finally { lock.releaseLock(); }
  }
  var ui = e.source || SpreadsheetApp.getActive();
  if (bad.length) ui.toast(bad.slice(0, 3).join('\n'), '저장 안 됨', 8);
  else if (ok === 1 && noteCar) ui.toast(noteCar + ' ' + spec.note.dept + ' 전달사항 저장했습니다', '부서 탭', 5);   // 어느 차에 저장됐는지 확인용
  else if (ok) ui.toast(ok + '칸 저장했습니다', '부서 탭', 3);
}

function deptSetCs_(ctx, ro, head, v) {
  if (!ctx.cs) {
    var sh = SpreadsheetApp.openById(DEPT.CARSTOCK_ID).getSheetByName(CSI.SHEET);
    var heads = sh.getRange(DEPT.HEAD_ROW, 1, 1, sh.getLastColumn()).getValues()[0].map(String);
    var n = sh.getLastRow() - DEPT.HEAD_ROW;
    var ros = n > 0 ? sh.getRange(DEPT.HEAD_ROW + 1, heads.indexOf('RO번호') + 1, n, 1).getValues() : [];
    ctx.cs = { sh: sh, heads: heads, ros: ros.map(function (r) { return String(r[0]).trim(); }) };
  }
  var col = ctx.cs.heads.indexOf(head) + 1, i = ctx.cs.ros.indexOf(ro);
  if (!col || i < 0) return false;
  ctx.cs.sh.getRange(DEPT.HEAD_ROW + 1 + i, col).setValue(v);
  return true;
}

function deptSetPaint_(ctx, ro, col, v, plate) {
  if (!ctx.ps) {
    var sh = SpreadsheetApp.openById(DEPT.INTAKE_ID).getSheetByName(DEPT.PAINT_SHEET);
    var n = Math.min(DEPT.PAINT_ROWS, sh.getLastRow() - DEPT.PAINT_FIRST + 1);
    ctx.ps = { sh: sh, ros: n > 0 ? sh.getRange(DEPT.PAINT_FIRST, 2, n, 1).getValues().map(function (r) { return String(r[0]).trim(); }) : [] };
  }
  var i = ctx.ps.ros.indexOf(ro);
  if (i < 0) return false;
  var cell = ctx.ps.sh.getRange(DEPT.PAINT_FIRST + i, col);
  var before = String(cell.getValue()).trim();
  cell.setValue(v);
  if (col === 5 && String(v).trim() === '광택완료' && before !== '광택완료') deptQueuePolish_(ro, plate);
  return true;
}

/* 광택완료 → 카톡발송대기에 1건 (같은 RO가 최근 3일 안에 있으면 넣지 않음) */
function deptQueuePolish_(ro, plate) {
  var qs = SpreadsheetApp.openById(DEPT.INTAKE_ID).getSheetByName(DEPT.QUEUE_SHEET);
  SpreadsheetApp.flush();
  Utilities.sleep(3000);                                         // 다른 스크립트가 먼저 넣었는지 잠깐 기다렸다 확인
  var n = qs.getLastRow(), lim = Date.now() - 3 * 24 * 3600 * 1000;
  if (n > 1) {
    var from = Math.max(2, n - 300);
    var dup = qs.getRange(from, 1, n - from + 1, 3).getValues().some(function (r) {
      return String(r[2]).trim() === ro && r[1] === '도장완료' && (!(r[0] instanceof Date) || r[0].getTime() > lim);
    });
    if (dup) return;
  }
  qs.appendRow([new Date(), '도장완료', ro, plate, DEPT.ROOM, plate + ' 도장완료']);
}


/**
 * Car Stock통합 ← [계양]26년 사고 입고리스트  (IWS 대신 입고리스트 기준)
 *
 * 대상: 2026-10-01 이후 입고 + 작업완료(O열) 체크 안 된 차 (RO번호 있는 줄)
 * 입고리스트에서 채우는 칸: 차량번호, RO번호, 컬러코드·바디코드(Code/color), 담당SA,
 *   입고일시, 출고예정(출고일), 체류일수(입고일부터 오늘까지)
 * 사람이 적는 칸은 RO번호 기준으로 그대로 둡니다: 선택, 추가작업/BODY, 공정 마감일,
 *   판금작업자, 도장작업자, 작업진행현황, 작업상세진행현황
 * 수식 칸(작업내용 S, 입고리스트 행~선출발주 AD:AH, 가정산 AI)은 건드리지 않고 수식으로 다시 씁니다.
 * IWS 전용 칸(VIN·모델명·RO상태·CarStock사유·현재위치·부품·IWS작업내용)은 비워 두고 숨김.
 *
 * 부서탭.gs 의 deptRefreshNow() 가 5분마다 먼저 이 함수를 부릅니다. 따로 돌릴 때는 csIntakeNow 실행.
 */
/*
 * (11/26) 원본을 [계양] SA 통합 입고리스트로 바꿈.
 *   SA 시트 '통합목록' + '완료차량' 탭에서 필요한 칸만 머리글 이름으로 읽습니다:
 *   차량번호, RO번호, 모델/컬러(→바디코드·컬러코드), 담당SA, 입고일시, 출고예정(→출고일), 작업내용, 작업완료,
 *   구역(선마감·완료 = 정산 끝), SA가 적는 진행상황·SA메모, 고객합의·전달사항.
 *   보험사·접수번호·면책금·렌트는 가져오지 않습니다.
 *   SA 시트를 못 읽거나 마지막 갱신이 SA_STALE_MIN 분보다 오래되면 예전처럼 입고리스트를 직접 읽습니다.
 */
var CSI = {
  SHEET: 'Car Stock통합',
  SA_ID: '1eZcmoCzoABxpep9Ev6wsJ1X4Ifh4k4VGb8_oNJdRMDY',
  SA_TABS: ['통합목록', '완료차량'],
  SA_SET: '설정',
  SA_STALE_MIN: 40,
  SA_NAMES: ['장성환', '장용천', '이승윤', '양영준'],         // SA 시트는 10분마다 갱신. 이보다 오래 멈춰 있으면 입고리스트로 대신 읽음
  SA_COLS: ['SA 전달사항', 'SA 구역', 'F/L', '차량위치', '작업위치'],   // Car Stock통합 맨 뒤에 붙는 칸. 'SA 구역'은 숨김 (현황판 숫자를 SA 시트와 맞추는 데 씀)
  // (11/30 사용자 요청) 바디코드(차종코드)·컬러코드·차량위치·작업위치는 SA 시트의 IWS 값
  // (11/30 사용자 요청) 'F/L' = SA 시트 F/L 체크. 칸에 'F/L' 글자 + 차량번호 칸을 빨간색으로 (조건부 서식)
  FL_COLOR: '#C00000',
  SA_COLS_DROP: ['SA 진행상황', 'SA메모'],   // (11/26 사용자 요청) 작업현황 시트에서는 빼는 칸
  SA_TEXT_MAX: 400,         // 부서 탭 작업내용 칸에 덧붙일 SA 내용 최대 글자 수
  INTAKE_ID: '12UIaTNXPjkiKCE0jbfbsORvaYGHjsjQsKoOvei3jM2g',
  INTAKE_SHEET: '사고 입고리스트',
  INTAKE_FIRST: 4,
  READ_ROWS: 1200,          // 입고리스트 맨 아래에서 위로 읽을 줄 수
  FROM: '2026-10-01',       // 이 날 이후 입고만
  MAX_CARS: 1000,           // 누적 상한 (서식이 1015행까지)
  MIN_CARS: 10,             // 이보다 적게 잡히면 읽기 이상으로 보고 아무것도 안 바꿈
  HEAD_ROW: 13,
  KEEP: ['선택', '추가작업/BODY', '공정 마감일', '판금작업자', '도장작업자', '작업진행현황', '작업상세진행현황'],
  FORMULA: {                // {머리글} → 같은 행의 그 칸 (칸 위치가 바뀌어도 머리글 이름으로 찾음)
    '작업내용': '=IF({입고리스트 작업내용}<>"",{입고리스트 작업내용},{IWS작업내용})',
    '입고리스트 행': "=IFERROR(MATCH({RO번호},'입고리스트'!C3,0),IF({차량번호}=\"\",\"\",IFERROR(MAX(FILTER(ROW('입고리스트'!C4),'입고리스트'!C4={차량번호},'입고리스트'!C15=FALSE)),\"\")))",
    '입고리스트 작업내용': "=IF({입고리스트 행}=\"\",\"\",INDEX('입고리스트'!C16,{입고리스트 행}))",
    '작업완료': "=IF({입고리스트 행}=\"\",\"\",INDEX('입고리스트'!C15,{입고리스트 행}))",
    '출고일(입고리스트)': "=IF({입고리스트 행}=\"\",\"\",INDEX('입고리스트'!C20,{입고리스트 행}))",
    '선출발주': "=IF({입고리스트 행}=\"\",\"\",INDEX('입고리스트'!C14,{입고리스트 행}))"
  },
  SKIP: ['가정산', '가정산상태']          // 머리글 칸의 배열수식이 채우는 칸
};

function csIntakeNow() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return;
  try { var n = csFromIntake_(SpreadsheetApp.openById(DEPT.CARSTOCK_ID)); Logger.log('입고리스트 기준 ' + n + '대'); }
  finally { lock.releaseLock(); }
}

function csDate_(s, base) {                     // '11/24', '1. 8', Date → Date (연도 추정)
  if (s instanceof Date) return new Date(s.getFullYear(), s.getMonth(), s.getDate());
  var m = String(s || '').match(/(\d{1,2})\D+(\d{1,2})/);
  if (!m) return null;
  var mo = +m[1], d = +m[2];
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  var y = base.getFullYear();
  if (mo - (base.getMonth() + 1) > 6) y--;       // 1월에 본 '12/28' → 작년
  if ((base.getMonth() + 1) - mo > 6) y++;       // 12월 입고인데 출고 '1/5' → 내년
  return new Date(y, mo - 1, d);
}

/* (11/26 사용자 요청) 작업완료 체크 + 가정산·인보이스 둘 다 끝난 차는 Car Stock통합에서 줄 숨김 (지우지는 않음)
 *  가정산 칸 글이 '가정산 11/24 18:00 / 인보이스 11/25 07:53' 처럼 둘 다 시각이 있으면 끝난 것으로 봄 */
function csHideDone_(ss) {
  var sh = ss.getSheetByName(CSI.SHEET), HR = CSI.HEAD_ROW;
  var n = sh.getLastRow() - HR; if (n < 1) return;
  SpreadsheetApp.flush();
  var h = sh.getRange(HR, 1, 1, sh.getLastColumn()).getValues()[0].map(function (x) { return String(x).trim(); });
  var iD = h.indexOf('작업완료'), iB = h.indexOf('가정산'), iR = h.indexOf('RO번호');
  if (iD < 0 || iB < 0) return;
  var dv = sh.getRange(HR + 1, iD + 1, n, 1).getDisplayValues(), bv = sh.getRange(HR + 1, iB + 1, n, 1).getDisplayValues();
  var rv = sh.getRange(HR + 1, iR + 1, n, 1).getDisplayValues();
  var hide = [];
  for (var i = 0; i < n; i++) {
    var b = String(bv[i][0]);
    if (String(rv[i][0]).trim() && String(dv[i][0]).toUpperCase() === 'TRUE' && /가정산\s*\d/.test(b) && /인보이스\s*\d/.test(b)) hide.push(i);
  }
  var sig = n + ':' + hide.join(',');
  var props = PropertiesService.getScriptProperties();
  if (props.getProperty('csi_hide') === sig) return;
  sh.showRows(HR + 1, sh.getMaxRows() - HR);
  for (var k = 0; k < hide.length; ) {                 // 붙어 있는 줄은 한 번에
    var s = hide[k], e = s;
    while (k + 1 < hide.length && hide[k + 1] === e + 1) { k++; e++; }
    sh.hideRows(HR + 1 + s, e - s + 1);
    k++;
  }
  props.setProperty('csi_hide', sig);
}
/* (11/26) DMS 작업 상태 (숨김 탭 'DMS작업조회' = DMS작업 IMPORTRANGE): RO → 지금 작업 중인 부서들 / 마지막으로 끝난 부서 */
function csDmsProg_(ss) {
  var sh = ss.getSheetByName('DMS작업조회'); if (!sh) return {};
  var n = sh.getLastRow(); if (n < 2) return {};
  var v = sh.getRange(2, 1, n - 1, 8).getDisplayValues(), m = {};
  v.forEach(function (r) {
    var ro = String(r[0]).trim(); if (!ro) return;
    var d = String(r[2]).trim(), dep = d === '판' ? '판금' : d === '도' ? '도장' : d;
    var o = m[ro] || (m[ro] = { work: [], last: '', lastT: '' });
    if (String(r[4]).trim() === '작업중') { if (o.work.indexOf(dep) < 0) o.work.push(dep); }
    else { var t = String(r[7] || r[6] || ''); if (t >= o.lastT) { o.lastT = t; o.last = dep; } }
  });
  return m;
}
/* SA 시트 읽기: 못 읽거나 오래 멈춰 있으면 null (→ 입고리스트 직접 읽기) */
function csReadSa_(today, from) {
  var sa;
  try { sa = SpreadsheetApp.openById(CSI.SA_ID); } catch (err) { CSI._why = 'SA 시트 열기 실패: ' + err; return null; }
  var set = sa.getSheetByName(CSI.SA_SET);
  if (!set) { CSI._why = 'SA 설정 탭 없음'; return null; }
  var last = null;
  set.getRange(1, 1, Math.max(set.getLastRow(), 1), 2).getValues().forEach(function (r) {
    if (String(r[0]).trim() === '마지막 갱신') last = r[1];
  });
  var lastD = last instanceof Date ? last : (function (m) { return m ? new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]) : null; })(String(last || '').match(/(\d{4})\D+(\d{1,2})\D+(\d{1,2})\D+(\d{1,2}):(\d{2})/));
  if (!lastD || Date.now() - lastD.getTime() > CSI.SA_STALE_MIN * 60000) { CSI._why = 'SA 시트 마지막 갱신이 오래됨: ' + last; return null; }

  // 탭이 하나라도 없거나 '작업완료' 칸이 없으면(옛 구성) 완료 차가 빠져 사람이 적은 칸이 지워질 수 있으므로 SA를 쓰지 않음
  // 머리글 줄 찾기: 위 12줄 안에서 'RO번호'와 '작업완료'가 함께 있는 줄 (통합목록은 위에 현황판이 있어 8행)
  var data = {}, ok = true;
  CSI.SA_TABS.forEach(function (name) {
    var sh = sa.getSheetByName(name);
    if (!sh || sh.getLastColumn() < 1 || sh.getLastRow() < 1) { ok = false; return; }
    var T = sh.getRange(1, 1, sh.getLastRow(), sh.getLastColumn()).getDisplayValues();
    var hi = -1;
    for (var k = 0; k < Math.min(12, T.length); k++) {
      var hk = T[k].map(function (x) { return String(x).trim(); });
      if (hk.indexOf('RO번호') >= 0 && hk.indexOf('작업완료') >= 0) { hi = k; break; }
    }
    if (hi < 0) { ok = false; return; }
    data[name] = { T: T, hi: hi };
  });
  if (!ok) { CSI._why = 'SA 시트에 완료차량 탭이나 작업완료 칸이 없음'; return null; }
  var byRo = {};
  CSI.SA_TABS.forEach(function (name) {
    var T = data[name].T, hi = data[name].hi;
    var h = T[hi].map(function (x) { return String(x).trim(); });
    function g(r, name) { var j = h.indexOf(name); return j >= 0 ? String(r[j] == null ? '' : r[j]).trim() : ''; }
    for (var i = hi + 1; i < T.length; i++) {
      var r = T[i], ro = g(r, 'RO번호');
      if (ro.indexOf('RO') !== 0) continue;
      var rost = g(r, 'RO상태(DMS)');                                // (11/26) 상담완료 이후(정비시작·End Control·가정산·인보이스)만 작업현황으로
      if (!rost || /상담시작|취소/.test(rost)) continue;
      if (CSI.SA_NAMES.indexOf(g(r, '담당SA')) < 0) continue;            // (11/26) 계양 B/P SA 4명 담당 차만
      var inS = g(r, '입고일시') || g(r, '입고일'), inD = csDate_(inS, today);   // (11/30) SA 칸 이름이 '입고일시'로 바뀜
      var inT = (inS.match(/\s(\d{1,2}:\d{2})/) || [])[1] || '';                 // '11-27 10:02' 의 시각
      if (!inD || inD < from) continue;
      var idx = Number(g(r, '입고리스트 행')) || 0;
      if (byRo[ro] && byRo[ro].idx > idx) continue;               // 같은 RO는 입고리스트 아래 줄이 우선
      var sec = g(r, '구역');
      byRo[ro] = {
        ro: ro, plate: g(r, '차량번호').replace(/\s+/g, ''), sa: g(r, '담당SA'), code: g(r, '모델/컬러'),
        done: g(r, '작업완료').toUpperCase() === 'TRUE', bill: sec === '선마감' || sec === '완료',
        inD: inD, inT: inT, outD: csDate_(g(r, '출고예정'), inD), idx: idx,
        body: g(r, '차종코드'), park: g(r, '차량위치'), bay: g(r, '작업위치'),
        work: g(r, '작업내용'), prog: g(r, '진행상황'), memo: g(r, 'SA메모'), agree: g(r, '고객합의·전달사항'), sec: sec, color: g(r, '컬러코드'),
        fl: g(r, 'F/L').toUpperCase() === 'TRUE'
      };
    }
  });
  return Object.keys(byRo).map(function (k) { return byRo[k]; });
}

/* Car Stock통합에 SA 칸이 없으면 맨 뒤에 붙임 (가정산 뒤 칸이 모두 숨김이라 화면에서는 가정산 바로 옆에 보임) */
function csEnsureSaCols_(sh) {
  // 빼기로 한 칸이 남아 있으면 지움 (오른쪽부터)
  var hd = sh.getRange(CSI.HEAD_ROW, 1, 1, sh.getLastColumn()).getValues()[0].map(function (x) { return String(x).trim(); });
  for (var q = hd.length - 1; q >= 0; q--) if (CSI.SA_COLS_DROP.indexOf(hd[q]) >= 0) sh.deleteColumn(q + 1);
  var W = sh.getLastColumn();
  var heads = sh.getRange(CSI.HEAD_ROW, 1, 1, W).getValues()[0].map(function (x) { return String(x).trim(); });
  var miss = CSI.SA_COLS.filter(function (c) { return heads.indexOf(c) < 0; });
  if (!miss.length) { csPlaceSaColSafe_(sh); return; }
  var at = W + 1;
  if (sh.getMaxColumns() < W + miss.length) sh.insertColumnsAfter(sh.getMaxColumns(), W + miss.length - sh.getMaxColumns());
  var rows = sh.getMaxRows() - CSI.HEAD_ROW;
  var pc = heads.indexOf('작업진행현황') + 1;                       // 머리글·칸 모양은 작업진행현황 칸을 본뜸
  if (pc > 0) sh.getRange(CSI.HEAD_ROW, pc, rows + 1, 1).copyTo(sh.getRange(CSI.HEAD_ROW, at, rows + 1, miss.length), SpreadsheetApp.CopyPasteType.PASTE_FORMAT, false);
  sh.getRange(CSI.HEAD_ROW, at, 1, miss.length).setValues([miss]).setBackground('#8A6500').setFontColor('#FFFFFF');
  sh.getRange(CSI.HEAD_ROW + 1, at, rows, miss.length).setWrapStrategy(SpreadsheetApp.WrapStrategy.WRAP).setHorizontalAlignment('left');
  sh.getRange(CSI.HEAD_ROW + 1, at, rows, miss.length).clearDataValidations();
  var wid = { 'SA 진행상황': 110, 'SA메모': 220, 'SA 전달사항': 160, 'F/L': 40, '차량위치': 66, '작업위치': 110 };
  miss.forEach(function (c, k) {
    sh.showColumns(at + k); sh.setColumnWidth(at + k, wid[c] || 160);
    if (c === 'SA 구역') sh.hideColumns(at + k);
    if (c === 'F/L') sh.getRange(CSI.HEAD_ROW + 1, at + k, rows, 1).setHorizontalAlignment('center').setFontWeight('bold').setFontColor(CSI.FL_COLOR);
  });
  csPlaceSaColSafe_(sh);
}
/* (11/30) F/L 차는 차량번호 칸을 빨간 바탕·흰 글씨로 (조건부 서식, 맨 앞 규칙으로 한 번만 넣음. F/L 칸이 옮겨지면 다시 넣음) */
function csEnsureFlFmt_(sh) {
  var hd = sh.getRange(CSI.HEAD_ROW, 1, 1, sh.getLastColumn()).getValues()[0].map(function (x) { return String(x).trim(); });
  var f = hd.indexOf('F/L'), p = hd.indexOf('차량번호');
  if (f < 0 || p < 0) return;
  var letter = sh.getRange(1, f + 1).getA1Notation().replace(/\d+/g, '');
  var R0 = CSI.HEAD_ROW + 1, formula = '=$' + letter + R0 + '="F/L"';
  var rules = sh.getConditionalFormatRules(), keep = [], found = false;
  rules.forEach(function (r) {
    var c = r.getBooleanCondition(), v = c ? c.getCriteriaValues() : [];
    var isFl = v.length && /="F\/L"$/.test(String(v[0]));
    if (!isFl) { keep.push(r); return; }
    var g = r.getRanges();                                // F/L 규칙은 모두 빼고, 정확히 맞는 것 하나만 있으면 그대로 둠
    if (String(v[0]) === formula && g.length === 1 && g[0].getColumn() === p + 1 && g[0].getNumColumns() === 1 && g[0].getRow() === R0) found = true;
  });
  if (found && keep.length === rules.length - 1) return;
  var n = Math.max(sh.getMaxRows() - CSI.HEAD_ROW, 1);
  var rule = SpreadsheetApp.newConditionalFormatRule().whenFormulaSatisfied(formula)
    .setBackground(CSI.FL_COLOR).setFontColor('#FFFFFF').setBold(true)
    .setRanges([sh.getRange(R0, p + 1, n, 1)]).build();
  sh.setConditionalFormatRules([rule].concat(keep));    // 맨 앞 → 작업완료 초록 줄보다 먼저 적용
}
function csPlaceSaColSafe_(sh) {
  // 시트 작업은 모아서 나중에 실행되므로 flush 까지 try 안에서 해야 실패를 여기서 잡음
  try { csPlaceSaCol_(sh); SpreadsheetApp.flush(); CSI._place = ''; } catch (err) { CSI._place = 'SA 전달사항 칸 옮기기 실패: ' + err; }
}
// (11/26 사용자 요청) 'SA 전달사항' 칸을 '작업내용' 바로 오른쪽으로 옮김 (이미 거기 있으면 그대로)
// 위 현황판(1~12행) 카드는 병합 칸이라 칸 이동을 막으므로: 병합 기록 → 풀기 → 칸 이동 → 위쪽만 제자리로 → 같은 자리에 다시 병합
function csPlaceSaCol_(sh) {
  var hd = sh.getRange(CSI.HEAD_ROW, 1, 1, sh.getLastColumn()).getValues()[0].map(function (x) { return String(x).trim(); });
  var w = hd.indexOf('작업내용'), s = hd.indexOf('SA 전달사항');
  if (w < 0 || s < 0 || s === w + 1) return;
  var lastC = sh.getLastColumn(), top = CSI.HEAD_ROW - 1;
  var merges = sh.getRange(1, 1, sh.getMaxRows(), lastC).getMergedRanges().map(function (m) {
    return [m.getRow(), m.getColumn(), m.getNumRows(), m.getNumColumns()];
  });
  if (merges.some(function (m) { return m[0] > top; })) throw new Error('목록 줄(13행 아래)에 병합 칸이 있어 옮기지 않음');
  merges.forEach(function (m) { sh.getRange(m[0], m[1], m[2], m[3]).breakApart(); });
  SpreadsheetApp.flush();
  sh.moveColumns(sh.getRange(1, s + 1, 1, 1), w + 2);            // w+2 = 작업내용(1부터 w+1) 다음 칸
  var from = w + 3, cnt = lastC - (w + 2);
  if (cnt > 0) sh.getRange(1, from, top, cnt).moveTo(sh.getRange(1, w + 2));   // 위 현황판은 제자리로
  SpreadsheetApp.flush();
  merges.forEach(function (m) { sh.getRange(m[0], m[1], m[2], m[3]).merge(); });
}
function csFromIntake_(ss) {
  var tz = Session.getScriptTimeZone(), today = new Date(); today = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  var fmt = function (d) { return d ? Utilities.formatDate(d, tz, 'yyyy-MM-dd') : ''; };
  var from = new Date(CSI.FROM + 'T00:00:00');

  /* 1) SA 시트 읽기 (안 되면 입고리스트 직접) */
  var list = null, src = 'SA', why = '';
  try { list = csReadSa_(today, from); } catch (err) { why = 'SA 읽기 오류: ' + err; }
  if (!list && !why) why = CSI._why || 'SA 시트를 쓸 수 없음';
  if (list && list.length < CSI.MIN_CARS) why = 'SA에서 ' + list.length + '대만 읽힘';
  // (11/26 사용자 결정) 입고리스트는 안 씀 → SA 시트를 못 쓰면 표를 바꾸지 않고 그대로 둠
  var n = 0;
  if (!why) { n = csWrite_(ss, list, src, today, fmt); if (n === -1) why = CSI._why; }
  if (why) src = '바꾸지 않음';
  try { csHideDone_(ss); } catch (errH) { Logger.log('완료 차 숨기기 실패: ' + errH); }
  var msg = '원본: ' + (src === 'SA' ? 'SA 통합 입고리스트(DMS 기준)' : '바꾸지 않음(SA 시트 이상)') + ' · ' + Utilities.formatDate(new Date(), tz, 'MM/dd HH:mm') + ' · ' + n + '대' + (why ? '\n사유: ' + why : '') + (CSI._place ? '\n' + CSI._place : '') + (CSI._dbg && / 중복 [1-9]/.test(CSI._dbg) ? '\n' + CSI._dbg : '');
  PropertiesService.getScriptProperties().setProperty('csi_src', msg);
  try { var hc = ss.getSheetByName(CSI.SHEET).getRange(CSI.HEAD_ROW, 1); if (hc.getNote() !== msg) hc.setNote(msg); } catch (e2) {}
  return n;
}

function csReadIntakeList_(today, from) {
  var ish = SpreadsheetApp.openById(CSI.INTAKE_ID).getSheetByName(CSI.INTAKE_SHEET);
  var cc = ish.getRange(1, 3, ish.getLastRow(), 1).getValues(), last = cc.length;   // 체크박스가 맨 아래까지 있어서 RO가 적힌 마지막 줄을 찾음
  while (last > CSI.INTAKE_FIRST && !String(cc[last - 1][0]).trim()) last--;
  var start = Math.max(CSI.INTAKE_FIRST, last - CSI.READ_ROWS + 1);
  var V = ish.getRange(start, 1, last - start + 1, 28).getValues();
  var T = ish.getRange(start, 1, last - start + 1, 28).getDisplayValues();
  var byRo = {}, order = [], carry = '';
  for (var i = 0; i < V.length; i++) {
    var a = V[i][0];
    if (a instanceof Date || /^\s*\d{1,2}\s*[\/.]\s*\d{1,2}\s*$/.test(String(a))) carry = a;   // A열 날짜 머리줄
    var ro = String(T[i][2]).trim(), plate = String(T[i][3]).replace(/\s+/g, '');
    if (ro.indexOf('RO') !== 0) continue;
    var inD = csDate_(V[i][17], today) || csDate_(carry, today);
    if (!inD || inD < from) continue;
    if (byRo[ro]) order.splice(order.indexOf(ro), 1);              // 같은 RO는 아래 줄이 우선
    byRo[ro] = { ro: ro, plate: plate, sa: String(T[i][6]).trim(), code: String(T[i][9]),
                 done: V[i][14] === true, bill: /완료/.test(String(T[i][27])) && !/미완료/.test(String(T[i][27])), inD: inD, outD: csDate_(V[i][19], inD), idx: i };
    order.push(ro);
  }
  return order.map(function (r) { return byRo[r]; });             // 계속 누적 (완료된 차도 지우지 않음)
}

function csWrite_(ss, list, src, today, fmt) {
  var fromSa = src === 'SA';
  if (list.length < CSI.MIN_CARS) { Logger.log(src + '에서 ' + list.length + '대만 잡혀 바꾸지 않음'); return list.length; }
  list.sort(function (x, y) {                                       // 작업완료·가정산/인보이스 완료 건은 맨 위 (최근 입고순), 나머지는 입고 오래된 순
    var tx = (x.done || x.bill) ? 0 : 1, ty = (y.done || y.bill) ? 0 : 1;
    if (tx !== ty) return tx - ty;
    return tx === 0 ? (y.inD - x.inD || y.idx - x.idx) : (x.inD - y.inD || x.idx - y.idx);
  });
  if (list.length > CSI.MAX_CARS) list = list.slice(0, CSI.MAX_CARS);

  /* 2) Car Stock통합 현재 값 (사람이 적은 칸 보존용) */
  var sh = ss.getSheetByName(CSI.SHEET);
  csEnsureSaCols_(sh);
  try { csEnsureFlFmt_(sh); } catch (errF) { Logger.log('F/L 서식 실패: ' + errF); }
  var W = sh.getLastColumn();
  var heads = sh.getRange(CSI.HEAD_ROW, 1, 1, W).getValues()[0].map(function (x) { return String(x).trim(); });
  var col = {}; heads.forEach(function (h, j) { if (h && !(h in col)) col[h] = j; });
  var nAll = Math.max(sh.getLastRow() - CSI.HEAD_ROW, 0);
  var cur = nAll ? sh.getRange(CSI.HEAD_ROW + 1, 1, nAll, W).getValues() : [];
  var n0 = 0;                                       // 실제 차가 적힌 마지막 줄 (배열수식 빈칸은 세지 않음)
  cur.forEach(function (r, i) { if (String(r[col['RO번호']]).trim() || String(r[col['차량번호']]).trim()) n0 = i + 1; });
  cur = cur.slice(0, n0);
  // SA는 10/1 이후 차를 완료차량까지 계속 쌓으므로 줄어들 일이 거의 없음.
  // 지금 표보다 5대 넘게 적으면(SA가 쓰는 도중에 읽었거나 읽기 이상) → 입고리스트로 다시 (사람이 적은 칸 보호)
  var prevN = Number(PropertiesService.getScriptProperties().getProperty('csi_sa_n2') || 0);   // 지난번 SA에서 읽은 대수와 비교 (기준을 DMS로 바꾼 첫 회는 통과)
  if (fromSa && prevN && list.length < prevN - 10) { CSI._why = 'SA ' + list.length + '대 < 지난번 ' + prevN + '대'; Logger.log('SA 기준 ' + list.length + '대 < 지금 ' + n0 + '대 — 입고리스트로 대신 읽음'); return -1; }
  var OUTH = ('출고일' in col) ? '출고일' : '출고예정일시';
  var old = {};
  cur.forEach(function (r) { var ro = String(r[col['RO번호']]).trim(); if (ro && !old[ro]) old[ro] = r; });

  /* 3) 새 표 만들기 */
  var dmsProg = fromSa ? csDmsProg_(ss) : {};
  var fcols = {}; Object.keys(CSI.FORMULA).forEach(function (h) {
    if (fromSa && (h === '작업내용' || h === '작업완료')) return;   // SA 시트 기준일 때는 값으로 씀
    if (h in col) fcols[col[h]] = CSI.FORMULA[h].replace(/\{([^}]+)\}/g, function (_, n) { return 'RC' + (col[n] + 1); });
  });
  var skip = {}; CSI.SKIP.forEach(function (h) { if (h in col) skip[col[h]] = 1; });
  var rows = list.map(function (c) {
    var o = old[c.ro], r = [];
    for (var j = 0; j < W; j++) r.push('');
    CSI.KEEP.forEach(function (h) { if (h in col) r[col[h]] = o ? o[col[h]] : (h === '선택' ? false : ''); });
    var parts = c.code.split('/').map(function (x) { return x.trim(); }).filter(String);
    function put(h, v) { if (h in col) r[col[h]] = v; }
    put('차량번호', c.plate); put('RO번호', c.ro); put('담당SA', c.sa);
    // (11/30) 바디코드 = IWS 차종코드 (없는 차는 예전처럼 '시리즈 / 모델'의 모델명). 컬러코드 = SA 시트 값 (SA가 적은 값, 빈칸은 IWS)
    if (fromSa) { put('바디코드', c.body || (parts.length ? parts[parts.length - 1] : '')); put('컬러코드', c.color || ''); put('차량위치', c.park || ''); put('작업위치', c.bay || ''); }
    else { put('바디코드', parts[0] || ''); put('컬러코드', parts.length > 1 ? parts[parts.length - 1] : ''); }
    put('입고(차량접수)일시', fmt(c.inD) + (c.inT ? ' ' + c.inT : '')); put(OUTH, fmt(c.outD));   // (11/30 사용자 요청) 시각까지
    put('체류일수', Math.round((today - c.inD) / 864e5));
    if (fromSa) {
      var tx = function (s) { s = String(s || ''); return /^[=+]/.test(s) ? "'" + s : s; };   // 글이 수식으로 읽히지 않게
      put('작업내용', tx(c.work)); put('작업완료', c.done);
      put('SA 전달사항', tx(c.agree)); put('SA 구역', c.sec || ''); put('F/L', c.fl ? 'F/L' : '');
      // (11/26) 작업진행현황·상세는 DMS 작업 상태로 매번 다시 씀 (예전 값이 남지 않게)
      var dp = dmsProg[c.ro];
      // 작업진행현황 칸은 드롭다운 목록(없음·입고대기·견적·부품·판금·사고정비·도장·하도·상도·광택·조립) 안의 값만 들어감
      var pick = function (a) { var m = a.map(function (x) { return x === 'IR' ? '사고정비' : x; }); return m.indexOf('판금') >= 0 ? '판금' : m.indexOf('도장') >= 0 ? '도장' : (m[0] || ''); };
      put('작업진행현황', dp ? (dp.work.length ? pick(dp.work) : pick([dp.last])) : '');
      put('작업상세진행현황', c.done ? '완료' : dp ? (dp.work.length ? '작업 중' : '완료') : '');   // 세차방에 올라온 차(작업완료)는 상세도 완료
    } else if (o) {                                    // 입고리스트로 대신 읽을 때는 SA 칸을 지난 값 그대로 둠
      CSI.SA_COLS.forEach(function (h) { if (h in col) r[col[h]] = o[col[h]]; });
    }
    return r;
  });

  // 진단: 같은 RO가 두 번 들어갔는지
  var seenR = {}, dupR = [];
  rows.forEach(function (r) { var k = String(r[col['RO번호']]); if (seenR[k]) dupR.push(k); seenR[k] = 1; });
  CSI._dbg = 'list ' + list.length + ' / rows ' + rows.length + ' / 중복 ' + dupR.length + (dupR.length ? ' ' + dupR.slice(0, 5).join(',') : '') + ' / 기존 ' + n0;
  /* 4) 바뀐 게 없으면 쓰지 않음 */
  var key = Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, JSON.stringify(rows) + '|부서색' + DEPT_COLOR_VER, Utilities.Charset.UTF_8));   // 색 구성이 바뀌면 한 번 다시 씀
  var props = PropertiesService.getScriptProperties();
  // 시트의 차 순서(RO)가 우리가 쓸 표와 다르면(누가 정렬·편집했거나 중간에 끊긴 경우) 같은 내용이어도 다시 씀
  var sameOrder = cur.map(function (r) { return String(r[col['RO번호']]).trim(); }).join('|') === rows.map(function (r) { return String(r[col['RO번호']]); }).join('|');
  if (props.getProperty('csi_key') === key && n0 === rows.length && sameOrder) return rows.length;

  /* 5) 쓰기: 값 칸은 덩어리로, 수식 칸은 수식으로, 배열수식 칸은 건너뜀 */
  var N = rows.length, R0 = CSI.HEAD_ROW + 1;
  if (sh.getMaxRows() < R0 + N + 5) sh.insertRowsAfter(sh.getMaxRows(), R0 + N + 5 - sh.getMaxRows());
  var j = 0;
  while (j < W) {
    if (skip[j]) { j++; continue; }
    if (fcols[j] !== undefined) {
      var f = fcols[j], fs = []; for (var k = 0; k < N; k++) fs.push([f]);
      sh.getRange(R0, j + 1, N, 1).setFormulasR1C1(fs); j++; continue;
    }
    var j2 = j; while (j2 + 1 < W && !skip[j2 + 1] && fcols[j2 + 1] === undefined) j2++;
    var rg = sh.getRange(R0, j + 1, N, j2 - j + 1);
    // 글자 그대로 넣을 칸 (날짜·코드가 숫자·날짜로 바뀌지 않게)
    ['입고(차량접수)일시', OUTH, '컬러코드', '바디코드', '차량위치', '작업위치'].forEach(function (h) { if (col[h] >= j && col[h] <= j2) sh.getRange(R0, col[h] + 1, N, 1).setNumberFormat('@'); });
    rg.setValues(rows.map(function (r) { return r.slice(j, j2 + 1); }));
    j = j2 + 1;
  }
  if (n0 > N) {                                     // 남는 아래 줄 비우기 (서식·체크박스는 그대로)
    for (var c2 = 0; c2 < W; c2++) if (!skip[c2]) sh.getRange(R0 + N, c2 + 1, n0 - N, 1).clearContent();
    if ('선택' in col) sh.getRange(R0 + N, col['선택'] + 1, n0 - N, 1).uncheck();
  }
  if (fromSa && '작업내용' in col) {                 // 작업내용의 부서 토막 글자색 (값으로 쓰는 SA 기준일 때만)
    try { deptPaintWork_(sh, R0, col['작업내용'] + 1, rows.map(function (r) { return r[col['작업내용']]; })); SpreadsheetApp.flush(); }
    catch (errW) { Logger.log('Car Stock 작업내용 색 실패: ' + errW); }
  }
  props.setProperty('csi_key', key);
  if (fromSa) props.setProperty('csi_sa_n2', String(list.length));
  return N;
}
