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
    '판금': { cols: 17, key: 3, stamp: 3, refresh: 16, kind: 'body', with: 4,
              inputs: { 11: ['cs', '판금작업자'], 12: ['cs', '작업진행현황'], 13: ['cs', '작업상세진행현황'], 14: ['cs', '추가작업/BODY'] } },
    'IR':   { cols: 17, key: 3, stamp: 3, refresh: 16, kind: 'ir', with: 4,
              inputs: { 11: ['cs', '판금작업자'], 12: ['cs', '작업진행현황'], 13: ['cs', '작업상세진행현황'], 14: ['cs', '추가작업/BODY'] } },
    '도장': { cols: 15, key: 3, stamp: 3, refresh: 10, kind: 'paint', with: 4,
              inputs: { 1: ['paint', 7], 7: ['paint', 5], 8: ['paint', 6], 14: ['paint', 11], 9: ['cs', '도장작업자'] } }
  },
  DEPTS: ['판금', 'IR', '도장'],
  DEPT_COLOR: { '판금': '#5f6368', 'IR': '#7b1fa2', '도장': '#c2185b' },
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
    try { csFromIntake_(ss); } catch (err) { Logger.log('입고리스트 연동 실패: ' + err); }   // 입고연동.gs
    var data = deptLoad_(ss);
    data.act = deptActive_(data);
    deptWrite_(ss.getSheetByName('판금'), DEPT.TABS['판금'], deptBodyRows_(data, 'body'));
    deptWrite_(ss.getSheetByName('IR'), DEPT.TABS['IR'], deptBodyRows_(data, 'ir'));
    deptWrite_(ss.getSheetByName('도장'), DEPT.TABS['도장'], deptPaintRows_(data));
    deptCard_(ss, data.act);
  } finally {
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
    sa: ci('담당SA'), stay: ci('체류일수'), inAt: ci('입고(차량접수)일시'), out: (ci('출고일') >= 0 ? ci('출고일') : ci('출고예정일시')), loc: ci('현재위치'),
    body: ci('판금작업자'), paint: ci('도장작업자'), work: ci('작업내용'), prog: ci('작업진행현황'), det: ci('작업상세진행현황'),
    irow: ci('입고리스트 행'), done: ci('작업완료')
  };
  var cars = [];
  rows.forEach(function (r) {
    var ro = String(r[C.ro] || '').trim();
    if (ro.indexOf('RO') !== 0) return;
    cars.push({
      ro: ro, plate: r[C.plate], extra: r[C.extra], color: r[C.color], model: r[C.model] || r[C.bcode] || '', sa: r[C.sa],
      stay: r[C.stay] === '' ? '' : Number(r[C.stay]), inAt: r[C.inAt], out: r[C.out], loc: r[C.loc],
      body: r[C.body], paint: r[C.paint], work: r[C.work], prog: r[C.prog], det: r[C.det],
      irow: Number(r[C.irow]) || 0, done: String(r[C.done]).toUpperCase() === 'TRUE'
    });
  });
  // 입고리스트 탭의 F/L(K열) · IR작업(AA열)
  var il = ss.getSheetByName('입고리스트'), iln = il.getLastRow();
  var fl = il.getRange(1, 11, iln, 1).getValues(), irf = il.getRange(1, 27, iln, 1).getValues();
  cars.forEach(function (c) {
    c.fl = c.irow > 0 && fl[c.irow - 1] && fl[c.irow - 1][0] === true;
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
  var csByRo = {};
  cars.forEach(function (c) { csByRo[c.ro] = c; });
  return { cars: cars, csByRo: csByRo, paint: paint, paintByRo: paintByRo, today: today };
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
    if (kind === 'ir') return hasIr;
    return !(hasIr && nonIr.length === 0);
  });
  list.sort(function (a, b) { var x = a.inAt || '9999', y = b.inAt || '9999'; return x < y ? -1 : x > y ? 1 : (a.ro < b.ro ? -1 : 1); });   // 입고일 없는 줄은 맨 아래
  return list.map(function (c, i) {
    var p = data.paintByRo[c.ro];
    var ps = p ? (p.state || '대기') : '';
    return [i + 1, c.plate, c.ro, deptWith_(data.act, c.ro, kind === 'ir' ? 'IR' : '판금'), c.model, c.color, c.sa, c.stay, deptMd_(c.out), c.loc, c.body, c.prog, c.det, c.extra,
            String(c.work).replace(/\s+/g, ' ').trim(), ps, c.fl ? 'F/L' : ''];
  });
}

function deptPaintRows_(data) {
  var tz = Session.getScriptTimeZone(), lim = new Date(); lim.setDate(lim.getDate() - 7);
  var limMd = Utilities.formatDate(lim, tz, 'yyyyMMdd');
  function ymd(s) { var m = String(s || '').match(/(\d{4})\D+(\d{1,2})\D+(\d{1,2})/); return m ? m[1] + ('0' + m[2]).slice(-2) + ('0' + m[3]).slice(-2) : ''; }
  var seen = {}, act = [], done = [];
  data.paint.forEach(function (p) {
    if (seen[p.ro]) return;
    var st = p.state, c = data.csByRo[p.ro];
    if (st === '광택완료') { if (data.today[p.ro]) { seen[p.ro] = 1; done.push(p); } return; }
    if (st === '도장없음') return;
    if (c ? c.done : ymd(p.out) < limMd) return;        // 작업완료됐거나 출고일이 일주일 넘게 지난 줄은 뺌
    seen[p.ro] = 1; act.push(p);
  });
  function bn(p) { var v = Number(p.booth); return p.booth === '' || isNaN(v) ? 1e12 : v; }
  act.sort(function (a, b) { return bn(a) - bn(b) || a.idx - b.idx; });
  return act.concat(done).map(function (p) {
    var c = data.csByRo[p.ro] || {};
    var bp = [c.prog, c.det].filter(String).join(' · ');
    return [p.booth === '' ? '' : p.booth, p.plate || c.plate || '', p.ro, deptWith_(data.act, p.ro, '도장'), p.model || '', p.color || c.color || '', p.state, p.sp, c.paint || '',
            deptMd_(p.out), c.loc || '', bp, String(p.work).replace(/\s+/g, ' ').trim(), p.note, c.sa || ''];
  });
}

function deptWrite_(sh, spec, rows) {
  if (!sh) return;
  var max = Math.max(sh.getMaxRows() - DEPT.FIRST + 1, 1);
  if (rows.length > max) { sh.insertRowsAfter(sh.getMaxRows(), rows.length - max + 20); max = sh.getMaxRows() - DEPT.FIRST + 1; }
  var lastOld = Math.max(sh.getLastRow() - DEPT.FIRST + 1, 0);
  var cur = lastOld > 0 ? sh.getRange(DEPT.FIRST, 1, lastOld, spec.cols).getDisplayValues() : [];
  var same = cur.length === rows.length && rows.every(function (r, i) {
    return r.every(function (v, j) { return String(v) === String(cur[i][j]); });
  });
  if (!same) {
    if (lastOld > rows.length) sh.getRange(DEPT.FIRST + rows.length, 1, lastOld - rows.length, spec.cols).clearContent();
    if (rows.length) sh.getRange(DEPT.FIRST, 1, rows.length, spec.cols).setValues(rows);
    if (rows.length && spec.with) {                              // 함께 작업 칸: 부서마다 글자색
      sh.getRange(DEPT.FIRST, spec.with, rows.length, 1).setRichTextValues(rows.map(function (r) { return [deptRich_(r[spec.with - 1])]; }));
    }
  }
  sh.getRange(2, spec.stamp).setValue('갱신 ' + Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'MM/dd HH:mm'));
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
function deptRich_(v) {
  var t = String(v || ''), b = SpreadsheetApp.newRichTextValue().setText(t);
  DEPT.DEPTS.forEach(function (k) {
    var i = t.indexOf(k);
    if (i >= 0) b.setTextStyle(i, i + k.length, SpreadsheetApp.newTextStyle().setBold(true).setForegroundColor(DEPT.DEPT_COLOR[k]).build());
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
  CacheService.getScriptCache().put('dept_edit', String(Date.now()), 600);
  var nr = e.range.getNumRows(), nc = e.range.getNumColumns();
  var vals = e.range.getValues(), keys = sh.getRange(r0, spec.key, nr, 1).getValues();
  var plates = sh.getRange(r0, 2, nr, 1).getDisplayValues();
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  var ctx = {}, bad = [], ok = 0;
  try {
    for (var i = 0; i < nr; i++) {
      var ro = String(keys[i][0] || '').trim();
      for (var j = 0; j < nc; j++) {
        var t = spec.inputs[c0 + j];
        if (!t) continue;
        if (!ro) { bad.push((r0 + i) + '행: RO번호 없음'); continue; }
        var v = vals[i][j];
        var done = t[0] === 'cs' ? deptSetCs_(ctx, ro, t[1], v) : deptSetPaint_(ctx, ro, t[1], v, String(plates[i][0] || '').trim());
        if (done) ok++; else bad.push(plates[i][0] + ' (' + ro + '): 원래 시트에서 차를 못 찾음');
      }
    }
  } finally {
    lock.releaseLock();
  }
  var ui = e.source || SpreadsheetApp.getActive();
  if (bad.length) ui.toast(bad.slice(0, 3).join('\n'), '저장 안 됨', 8);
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
var CSI = {
  SHEET: 'Car Stock통합',
  INTAKE_ID: '12UIaTNXPjkiKCE0jbfbsORvaYGHjsjQsKoOvei3jM2g',
  INTAKE_SHEET: '사고 입고리스트',
  INTAKE_FIRST: 4,
  READ_ROWS: 1200,          // 입고리스트 맨 아래에서 위로 읽을 줄 수
  FROM: '2026-10-01',       // 이 날 이후 입고만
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

function csFromIntake_(ss) {
  var tz = Session.getScriptTimeZone(), today = new Date(); today = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  var fmt = function (d) { return d ? Utilities.formatDate(d, tz, 'yyyy-MM-dd') : ''; };
  var from = new Date(CSI.FROM + 'T00:00:00');

  /* 1) 입고리스트 읽기 */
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
                 done: V[i][14] === true, inD: inD, outD: csDate_(V[i][19], inD), idx: i };
    order.push(ro);
  }
  var list = order.map(function (r) { return byRo[r]; }).filter(function (c) { return !c.done; });
  if (list.length < CSI.MIN_CARS) { Logger.log('입고리스트에서 ' + list.length + '대만 잡혀 바꾸지 않음'); return list.length; }
  list.sort(function (x, y) { return x.inD - y.inD || x.idx - y.idx; });

  /* 2) Car Stock통합 현재 값 (사람이 적은 칸 보존용) */
  var sh = ss.getSheetByName(CSI.SHEET);
  var W = sh.getLastColumn();
  var heads = sh.getRange(CSI.HEAD_ROW, 1, 1, W).getValues()[0].map(String);
  var col = {}; heads.forEach(function (h, j) { if (h && !(h in col)) col[h] = j; });
  var nAll = Math.max(sh.getLastRow() - CSI.HEAD_ROW, 0);
  var cur = nAll ? sh.getRange(CSI.HEAD_ROW + 1, 1, nAll, W).getValues() : [];
  var n0 = 0;                                       // 실제 차가 적힌 마지막 줄 (배열수식 빈칸은 세지 않음)
  cur.forEach(function (r, i) { if (String(r[col['RO번호']]).trim() || String(r[col['차량번호']]).trim()) n0 = i + 1; });
  cur = cur.slice(0, n0);
  var OUTH = ('출고일' in col) ? '출고일' : '출고예정일시';
  var old = {};
  cur.forEach(function (r) { var ro = String(r[col['RO번호']]).trim(); if (ro && !old[ro]) old[ro] = r; });

  /* 3) 새 표 만들기 */
  var fcols = {}; Object.keys(CSI.FORMULA).forEach(function (h) {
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
    put('바디코드', parts[0] || ''); put('컬러코드', parts.length > 1 ? parts[parts.length - 1] : '');
    put('입고(차량접수)일시', fmt(c.inD)); put(OUTH, fmt(c.outD));
    put('체류일수', Math.round((today - c.inD) / 864e5));
    return r;
  });

  /* 4) 바뀐 게 없으면 쓰지 않음 */
  var key = Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, JSON.stringify(rows), Utilities.Charset.UTF_8));
  var props = PropertiesService.getScriptProperties();
  if (props.getProperty('csi_key') === key && n0 === rows.length) return rows.length;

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
    var txt = ['입고(차량접수)일시', OUTH].some(function (h) { return col[h] >= j && col[h] <= j2; });
    var rg = sh.getRange(R0, j + 1, N, j2 - j + 1);
    if (txt) ['입고(차량접수)일시', OUTH].forEach(function (h) { if (col[h] >= j && col[h] <= j2) sh.getRange(R0, col[h] + 1, N, 1).setNumberFormat('@'); });
    rg.setValues(rows.map(function (r) { return r.slice(j, j2 + 1); }));
    j = j2 + 1;
  }
  if (n0 > N) {                                     // 남는 아래 줄 비우기 (서식·체크박스는 그대로)
    for (var c2 = 0; c2 < W; c2++) if (!skip[c2]) sh.getRange(R0 + N, c2 + 1, n0 - N, 1).clearContent();
    if ('선택' in col) sh.getRange(R0 + N, col['선택'] + 1, n0 - N, 1).uncheck();
  }
  props.setProperty('csi_key', key);
  return N;
}
