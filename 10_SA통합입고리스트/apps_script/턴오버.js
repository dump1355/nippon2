/**
 * (11/30) 이번 달 타겟 · 달성 — 위 현황판 아래 두 줄(8~9행)
 *  - 타겟: 통합목록의 노란 칸(C9)에 사람이 원 단위 숫자로 적습니다. '타겟' 탭에 달마다 보관합니다.
 *    다음 달 타겟은 '타겟' 탭의 그 달 줄에 미리 적어 두면 달이 바뀔 때 노란 칸으로 옮겨 적습니다.
 *  - 달성: 회사 PC(06_가정산갱신)가 매일 19시에 my DMS 턴오버 통합 리포트(계양지점, Insurance 열 / Total 행 Sub Total = 보험 총계)를 읽어
 *    웹 앱 action 'turnover_upload' 로 '타겟' 탭에 씁니다.
 *  - 위 칸은 '타겟' 탭의 이번 달 줄을 수식으로 보여 줍니다. 담당SA 탭에도 같은 값(지점 전체)이 보입니다.
 */
var TG = {
  TAB: '타겟',
  COLS: ['월', '타겟', '보험 총계', '조회시각'],
  PROP: 'target_sync'     // 마지막으로 맞춘 달과 타겟 값 { m: 'yyyy-MM', v: 숫자 또는 '' }
};

function monthKey_(d) { return Utilities.formatDate(d, 'Asia/Seoul', 'yyyy-MM'); }
function nextMonthKey_(key) {
  var y = +key.substring(0, 4), m = +key.substring(5, 7) + 1;
  if (m > 12) { m = 1; y++; }
  return y + '-' + (m < 10 ? '0' : '') + m;
}

function targetSheet_() {
  var ss = SpreadsheetApp.getActive();
  var sh = ss.getSheetByName(TG.TAB) || ss.insertSheet(TG.TAB, ss.getSheets().length);
  if (sh.getRange(1, 1).getValue() !== TG.COLS[0]) {
    sh.getRange(1, 1, sh.getMaxRows(), 1).setNumberFormat('@');   // '2026-12' 이 날짜로 바뀌지 않게
    sh.getRange(2, 2, sh.getMaxRows() - 1, 2).setNumberFormat('#,##0');
    sh.getRange(1, 1, 1, TG.COLS.length).setValues([TG.COLS]).setFontWeight('bold').setBackground('#D9D9D9');
    sh.getRange(1, 1).setNote('이번 달 타겟은 통합목록 위 노란 칸에 적으면 여기에 남습니다. 다음 달 타겟은 그 달 줄(B)에 미리 적어 두세요. 보험 총계는 DMS에서 자동(매일 19시).');
    sh.setFrozenRows(1);
    sh.setColumnWidths(1, TG.COLS.length, 140);
  }
  return sh;
}

// 달 → 줄 번호. 없으면 맨 아래에 만듦
function targetRow_(sh, key) {
  var n = sh.getLastRow();
  if (n > 1) {
    var v = sh.getRange(2, 1, n - 1, 1).getDisplayValues();
    for (var i = 0; i < v.length; i++) if (String(v[i][0]).trim() === key) return i + 2;
  }
  var r = Math.max(n, 1) + 1;
  if (sh.getMaxRows() < r) sh.insertRowsAfter(sh.getMaxRows(), r - sh.getMaxRows());
  sh.getRange(r, 1).setNumberFormat('@').setValue(key);
  return r;
}

// 위 칸·'타겟' 탭·지난번 값 셋을 비교: 위 칸이 바뀌었으면 위 칸, 아니고 탭이 바뀌었으면 탭, 둘 다 그대로면 그대로
function pickTarget_(top, tab, last) {
  if (last === undefined) return top !== '' ? top : tab;
  if (String(top) !== String(last)) return top;
  if (String(tab) !== String(last)) return tab;
  return top;
}

// 타겟으로 쓸 수 있는 값은 0 이상의 숫자만 (노란 칸은 숫자만 받으므로 탭에 글자가 적혀 있으면 빈칸으로 봄)
function targetNum_(x) { return typeof x === 'number' && x >= 0 ? x : ''; }

/* 통합목록 노란 칸 ↔ '타겟' 탭 맞추기 (10분마다 refresh 가 부름). 바뀐 칸만 씁니다 */
function syncTargets_() {
  var main = SpreadsheetApp.getActive().getSheetByName(CFG.MAIN);
  var tab = targetSheet_(), props = PropertiesService.getScriptProperties();
  var cur = monthKey_(new Date()), last = null;
  try { last = JSON.parse(props.getProperty(TG.PROP) || 'null'); } catch (e) {}
  var row = targetRow_(tab, cur);
  targetRow_(tab, nextMonthKey_(cur));                       // 다음 달 줄을 미리 만들어 둠
  var box = main.getRange(TOP_ROWS + 2, 3);
  var top = box.getValue();
  var now = targetNum_(tab.getRange(row, 2).getValue());
  var next;
  if (last && last.m !== cur) {                              // 달이 바뀜: 지난달 값은 탭에 남기고 새 달 타겟(없으면 빈칸)을 위 칸에
    var pr = targetRow_(tab, last.m), old = targetNum_(tab.getRange(pr, 2).getValue());
    var v = pickTarget_(top, old, last.v);
    if (String(v) !== String(old)) tab.getRange(pr, 2).setValue(v);
    next = now;
  } else {
    next = pickTarget_(top, now, last ? last.v : undefined);
  }
  if (String(next) !== String(now)) tab.getRange(row, 2).setValue(next);
  if (String(next) !== String(top)) {
    // 그 사이 사람이 노란 칸을 고쳤으면 덮지 않음 (다음 갱신 때 고친 값이 탭으로 감)
    SpreadsheetApp.flush();
    if (String(box.getValue()) === String(top)) box.setValue(next);
  }
  props.setProperty(TG.PROP, JSON.stringify({ m: cur, v: next }));
}

/* ---------------- 위 현황판 아래 타겟·달성 두 줄 ---------------- */
// 칸 나눔: A~B 이름 / C~D 타겟 / E~G 보험 총계 / H 달성률 / I~K 남은 금액 / L~O 조회 시각
// 목록 탭은 A·B 칸이 고정 칸이라, 고정 칸(B)과 그 오른쪽(C)을 걸쳐 합치면 시트가 오류를 냄
var TG_SPANS = [[1, 2], [3, 2], [5, 3], [8, 1], [9, 3], [12, 4]];   // [시작 칸(1부터), 칸 수]

function targetCells_(isMain) {
  var T = "'" + TG.TAB + "'!", r = TOP_ROWS + 2;
  function pick(col) { return 'IFERROR(INDEX(' + T + '$' + col + ':$' + col + ',MATCH(TEXT(TODAY(),"yyyy-mm"),' + T + '$A:$A,0)),"")'; }
  var v = [blankRow_(BOX_END), blankRow_(BOX_END)];
  v[0][0] = '=TEXT(TODAY(),"m")&"월 타겟·달성"';
  v[0][2] = isMain ? '타겟 (노란 칸에 원 단위 입력)' : '타겟 (통합목록에서 입력)';
  v[0][4] = '보험 총계 (DMS 턴오버)';
  v[0][7] = '달성률';
  v[0][8] = '남은 금액';
  v[0][11] = 'DMS 조회 시각 (매일 19시)';
  var row = v[1], C = 'C' + r, E = 'E' + r;
  row[0] = '보험';
  if (!isMain) row[2] = "=IF('" + CFG.MAIN + "'!" + C + '="","",\'' + CFG.MAIN + "'!" + C + ')';
  row[4] = '=LET(x,' + pick('C') + ',IF(ISNUMBER(x),x,"19시 갱신 전"))';
  row[7] = '=IF(AND(ISNUMBER(' + E + '),N(' + C + ')>0),' + E + '/' + C + ',"-")';
  row[8] = '=IF(AND(ISNUMBER(' + E + '),N(' + C + ')>0),IF(' + E + '<' + C + ',' + C + '-' + E + ',"달성 +"&TEXT(' + E + '-' + C + ',"#,##0")&"원"),"-")';
  row[11] = '=LET(x,' + pick('D') + ',IF(x="","DMS 조회 전",MID(x,6,11)&" 조회"))';
  return v;
}

// 칸을 [줄(0~1), 시작 칸(0~), 줄 수, 칸 수] 로 나눠 씀. 통합목록의 노란 입력 칸(C~D 아래 줄)은 건드리지 않음
function renderTargets_(sh) {
  var isMain = sh.getName() === CFG.MAIN, v = targetCells_(isMain), r = TOP_ROWS + 1;
  var parts = isMain ? [[0, 0, 1, BOX_END], [1, 0, 1, 2], [1, 4, 1, BOX_END - 4]] : [[0, 0, TARGET_ROWS, BOX_END]];
  var todo = parts.map(function (p) {
    return { rg: sh.getRange(r + p[0], 1 + p[1], p[2], p[3]), want: v.slice(p[0], p[0] + p[2]).map(function (row) { return row.slice(p[1], p[1] + p[3]); }) };
  }).filter(function (x) { return !sameCells_(x.rg, x.want); });
  if (!todo.length) return;
  sh.getRange(r, 1, TARGET_ROWS, BOX_END).breakApart();   // 두 줄을 통째로 풀고 씀 (합친 칸이 일부만 걸치면 오류)
  todo.forEach(function (x) { x.rg.setValues(x.want); });
  if (isMain) sh.getRange(r + 1, 4).clearContent();       // 타겟 칸(C~D)의 가려지는 쪽
  mergeTargets_(sh);
}

function mergeTargets_(sh) {
  sh.getRange(TOP_ROWS + 1, 1, TARGET_ROWS, BOX_END).breakApart();
  for (var r = TOP_ROWS + 1; r <= TOP_ROWS + TARGET_ROWS; r++) {
    TG_SPANS.forEach(function (s) { if (s[1] > 1) sh.getRange(r, s[0], 1, s[1]).merge(); });
  }
}

function styleTargets_(sh) {
  var h = TOP_ROWS + 1, a = h + 1, isMain = sh.getName() === CFG.MAIN;
  mergeTargets_(sh);
  sh.getRange(h, 1, 1, BOX_END).setBackground('#833C0B').setFontColor('#FFFFFF').setFontWeight('bold').setFontSize(10);
  sh.getRange(a, 1, 1, 2).setFontWeight('bold').setFontSize(13);
  sh.getRange(a, 3, 1, 2).setNumberFormat('#,##0"원"').setFontSize(14).setFontWeight('bold');
  sh.getRange(a, 5, 1, 3).setNumberFormat('#,##0"원"').setFontSize(15).setFontWeight('bold').setFontColor('#1F4E79');
  sh.getRange(a, 8).setNumberFormat('0.0%').setFontSize(15).setFontWeight('bold').setFontColor('#C00000');
  sh.getRange(a, 9, 1, 3).setNumberFormat('#,##0"원"').setFontSize(13).setFontWeight('bold');
  sh.getRange(a, 12, 1, BOX_END - 11).setFontSize(10).setFontColor('#5F5F5F');
  if (isMain) {
    sh.getRange(a, 3, 1, 2).setBackground('#FFF2CC');
    sh.getRange(a, 3).setDataValidation(SpreadsheetApp.newDataValidation().requireNumberGreaterThanOrEqualTo(0)
      .setAllowInvalid(false).setHelpText('원 단위 숫자만 적어 주세요. 예: 1375124790').build());
  }
  sh.getRange(h, 1, TARGET_ROWS, BOX_END).setBorder(true, true, true, true, true, true, '#BFBFBF', SpreadsheetApp.BorderStyle.SOLID);
  var rules = sh.getConditionalFormatRules();
  rules.push(SpreadsheetApp.newConditionalFormatRule().whenNumberGreaterThanOrEqualTo(1).setBackground('#E2EFDA').setFontColor('#375623')
    .setRanges([sh.getRange(a, 8)]).build());
  sh.setConditionalFormatRules(rules);
  sh.setRowHeight(h, 24);
  sh.setRowHeight(a, 36);
}

// (11/30) 위 현황판에 타겟 두 줄이 생겨 머리글이 8행 → 10행. 옛 구성이면 현황판(1~7행) 아래에 빈 줄을 끼워 머리글·차 줄을 통째로 내림
function migrateTop_() {
  var ss = SpreadsheetApp.getActive();
  [CFG.MAIN].concat(SA_NAMES).forEach(function (name) {
    var sh = ss.getSheetByName(name); if (!sh) return;
    var H = hr_(sh), n = Math.min(H, sh.getLastRow()), W = Math.min(sh.getLastColumn(), sh.getMaxColumns());
    if (n <= TOP_ROWS || W < 1) return;
    var top = sh.getRange(1, 1, n, W).getDisplayValues();
    for (var k = TOP_ROWS; k < n; k++) {                       // k = 옛 머리글 줄 - 1
      if (top[k].map(function (x) { return String(x).trim(); }).indexOf('RO번호') < 0) continue;
      if (k + 1 < H) { sh.insertRowsAfter(TOP_ROWS, H - (k + 1)); SpreadsheetApp.flush(); }
      break;
    }
  });
}

/* 웹 앱: 회사 PC가 올리는 턴오버 보험 총계. months = [{ month: 'yyyy-MM', ins: 숫자, at: 'yyyy-MM-dd HH:mm' }] */
function turnoverUpload_(months) {
  if (!months || !months.length || months.length > 24) return { ok: false, error: 'months' };
  var bad = months.some(function (m) {
    return !m || !/^\d{4}-(0[1-9]|1[0-2])$/.test(String(m.month)) || !/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(String(m.at)) ||
      typeof m.ins !== 'number' || !isFinite(m.ins);
  });
  if (bad) return { ok: false, error: 'bad_value' };
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) return { ok: false, error: 'busy' };
  try {
    var sh = targetSheet_(), updated = 0, skipped = [];
    months.forEach(function (m) {
      var r = targetRow_(sh, m.month);
      var old = sh.getRange(r, 3).getValue();
      if (m.ins === 0 && Number(old) > 0) { skipped.push(m.month); return; }   // 값이 있던 달이 0 으로 오면 조회 이상으로 보고 그대로 둠
      sh.getRange(r, 3).setNumberFormat('#,##0').setValue(m.ins);
      sh.getRange(r, 4).setNumberFormat('@').setValue(m.at);
      updated++;
    });
    return { ok: true, updated: updated, skipped: skipped };
  } finally { lock.releaseLock(); }
}
