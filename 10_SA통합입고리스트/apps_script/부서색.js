/**
 * (12/01 사용자 요청) 판금 · 도장 · IR 부서 색 — 판금 파랑, 도장 주황, IR 보라 (계양B/P작업현황과 같은 색)
 * - 머리글(부서 전달사항·판금/도장작업자)과 'BP 진행' 칸 바탕색: deptStyleSheet_ — 처음 한 번(deptStyleOnce_)과 서식을 다시 입힐 때(styleList_)
 * - '작업내용'의 [판금] [도장] [IR] 토막, '지금 작업(DMS)'의 판 / 도 / IR 토막 글자색: refresh 가 목록을 쓴 뒤 매번 입힘
 *   (구역 탭은 수식으로 보여 주는 탭이라 글자색은 따라오지 않고 바탕색만 보임)
 * 색을 바꿀 때는 작업현황 스크립트의 부서색.js·부서탭.js(DEPT_COLOR)도 같이 고칩니다.
 */
var DEPT_LOOK = {
  //        main=머리글 바탕  on=그 위 글자  tint=차 줄 바탕  ink=그 위 글자  text=흰 바탕의 부서 글자색
  '판금': { main: '#0F5AB0', on: '#FFFFFF', tint: '#CFE4FC', ink: '#0A2F66', text: '#0B57B8' },
  '도장': { main: '#FB8C00', on: '#000000', tint: '#FFDFB0', ink: '#4A1F00', text: '#8A3B00' },
  'IR':   { main: '#4A148C', on: '#FFFFFF', tint: '#C7B5E8', ink: '#1B0645', text: '#3D0F73' }
};
// 'BP 진행' 칸 앞글자 → 부서
var DEPT_PROG = { '판금': ['판금'], '도장': ['도장', '하도', '상도', '광택'], 'IR': ['사고정비'] };

var DEPT_COLOR_VER = 'v3';
// 흰 글씨가 잘 안 읽히던 예전 색을 같은 계열의 진한 색으로 (12/01 사용자 요청: 가독성)
var DEPT_READ = { gold: '#8A6500', gray: '#5F5F5F' };
var DEPT_BP_NOTE = '판금작업자부터 5칸은 계양B/P작업현황(Car Stock통합)·DMS 작업현황·도장부 시트에서 RO번호로 가져옵니다. 여기서 고쳐도 다음 갱신 때 다시 써집니다.';
var DEPT_HEADS = { '판금 전달사항': '판금', '도장 전달사항': '도장', 'IR 전달사항': 'IR', '판금작업자': '판금', '도장작업자': '도장' };

// 한 탭의 부서색 머리글과 'BP 진행' 조건부 서식. 머리글 이름으로 칸을 찾고, 여러 번 돌려도 같은 결과
function deptStyleSheet_(sh) {
  var H = hr_(sh), D = H + 1, W = sh.getLastColumn();
  if (W < 1 || sh.getLastRow() < H) return;
  var head = sh.getRange(H, 1, 1, W).getDisplayValues()[0].map(function (x) { return String(x).trim(); });
  Object.keys(DEPT_HEADS).forEach(function (c) {
    var j = head.indexOf(c), L = DEPT_LOOK[DEPT_HEADS[c]];
    if (j >= 0) sh.getRange(H, j + 1).setBackground(L.main).setFontColor(L.on);
  });
  sh.getRange(H, 1, 1, W).getBackgrounds()[0].forEach(function (x, j) {      // SA 입력 칸 금색 머리글
    if (String(x).toLowerCase() === '#bf8f00') sh.getRange(H, j + 1).setBackground(DEPT_READ.gold).setFontColor('#FFFFFF');
  });
  if (H > 1) {                                                                // 머리글 위 현황판의 흐린 회색 글씨
    var top = sh.getRange(1, 1, H - 1, W), fc = top.getFontColors(), changed = false;
    fc = fc.map(function (row) { return row.map(function (x) { if (String(x).toLowerCase() !== '#7f7f7f') return x; changed = true; return DEPT_READ.gray; }); });
    if (changed) top.setFontColors(fc);
  }
  var b = head.indexOf('판금작업자');
  if (b >= 0 && /^초록 5칸은/.test(sh.getRange(H, b + 1).getNote())) sh.getRange(H, b + 1).setNote(DEPT_BP_NOTE);   // 예전 자동 안내문만 바꿈 (사람이 적은 메모는 그대로)
  var p = head.indexOf('BP 진행');
  if (p < 0) return;
  var cell = '$' + colLetter_(p) + D, range = sh.getRange(D, p + 1, Math.max(sh.getMaxRows() - H, 1), 1);
  var mine = Object.keys(DEPT_PROG).map(function (d) {
    return { dept: d, formula: '=OR(' + DEPT_PROG[d].map(function (w) { return 'LEFT(' + cell + ',' + w.length + ')="' + w + '"'; }).join(',') + ')' };
  });
  var formulas = mine.map(function (m) { return m.formula; });
  var rules = sh.getConditionalFormatRules().filter(function (r) {
    var c = r.getBooleanCondition(), v = c ? c.getCriteriaValues() : [];
    return !(v.length && formulas.indexOf(String(v[0])) >= 0);
  });
  sh.setConditionalFormatRules(rules.concat(mine.map(function (m) {
    return SpreadsheetApp.newConditionalFormatRule().whenFormulaSatisfied(m.formula)
      .setBackground(DEPT_LOOK[m.dept].tint).setFontColor(DEPT_LOOK[m.dept].ink).setBold(true).setRanges([range]).build();
  })));
}
// 서식 다시 입히기(formatAll)를 돌리지 않고 부서색만 한 번 (칸 너비·숨김 등은 건드리지 않음)
function deptStyleOnce_() {
  var props = PropertiesService.getScriptProperties();
  if (props.getProperty('dept_color') === DEPT_COLOR_VER) return;
  var ss = SpreadsheetApp.getActive();
  [CFG.MAIN, CFG.DONE].concat(SA_NAMES, MARK_TABS.map(function (m) { return m.name; }), SECTIONS).forEach(function (name) {
    var sh = ss.getSheetByName(name);
    if (sh) deptStyleSheet_(sh);
  });
  SpreadsheetApp.flush();
  props.setProperty('dept_color', DEPT_COLOR_VER);
}

// 작업내용: '[판금] 가  [도장] 나' → [[시작, 끝, 부서, 꼬리표 끝], ...]
function deptTagSpans_(text) {
  var s = String(text == null ? '' : text), re = /\[(판금|도장|IR|사고정비)\]/g, m, hits = [];
  while ((m = re.exec(s))) hits.push([m.index, m[1] === '사고정비' ? 'IR' : m[1], m.index + m[0].length]);
  return hits.map(function (h, k) {
    var end = k + 1 < hits.length ? hits[k + 1][0] : s.length;
    while (end > h[2] && /\s/.test(s.charAt(end - 1))) end--;
    return [h[0], end, h[1], h[2]];
  });
}
// 지금 작업(DMS): '판 김주성(B01), 도 서재동(W1)' → 같은 모양의 목록
function deptNowSpans_(text) {
  var out = [], pos = 0, D = { '판': '판금', '도': '도장', 'IR': 'IR' };
  String(text == null ? '' : text).split(', ').forEach(function (part) {
    var m = part.match(/^(판|도|IR) /);
    if (m) out.push([pos, pos + part.length, D[m[1]], pos + m[1].length]);
    pos += part.length + 2;
  });
  return out;
}
function deptSpanRich_(text, spans) {
  var b = SpreadsheetApp.newRichTextValue().setText(text);
  spans.forEach(function (p) {
    var color = DEPT_LOOK[p[2]].text;
    b.setTextStyle(p[0], p[1], SpreadsheetApp.newTextStyle().setForegroundColor(color).build());
    b.setTextStyle(p[0], p[3], SpreadsheetApp.newTextStyle().setForegroundColor(color).setBold(true).build());   // 부서 글자는 굵게
  });
  return b.build();
}
// row 행부터 col 칸에 texts(그 칸에 방금 쓴 글)를 부서색으로. 부서 토막이 있는 칸만 다시 씀 (붙어 있는 줄은 한 번에)
// 한 부서만 있는 글은 시트가 색을 '칸 글자색'으로 저장해, 줄이 바뀌어도 남음 → 먼저 칸 글자색을 기본으로 되돌림
function deptPaintCells_(sh, row, col, texts, spansOf) {
  if (!texts.length) return;
  sh.getRange(row, col, texts.length, 1).setFontColor(null);
  var i = 0;
  while (i < texts.length) {
    var run = [], start = i;
    for (; i < texts.length; i++) {
      var t = String(texts[i] == null ? '' : texts[i]), sp = spansOf(t);
      if (!sp.length || /^[=+']/.test(t)) break;              // 수식처럼 보이는 글은 건드리지 않음
      run.push([deptSpanRich_(t, sp)]);
    }
    if (run.length) sh.getRange(row + start, col, run.length, 1).setRichTextValues(run);
    else i++;
  }
}
// lists = [[탭 이름, 방금 그 탭에 쓴 차 목록], ...]
function deptPaintLists_(lists) {
  var ss = SpreadsheetApp.getActive();
  lists.forEach(function (x) {
    var sh = ss.getSheetByName(x[0]), rows = x[1];
    if (!sh || !rows.length) return;
    var D = hr_(sh) + 1;
    [['작업내용', deptTagSpans_], ['지금 작업(DMS)', deptNowSpans_]].forEach(function (c) {
      deptPaintCells_(sh, D, COLS.indexOf(c[0]) + 1, rows.map(function (o) { return o[c[0]]; }), c[1]);
    });
  });
}
