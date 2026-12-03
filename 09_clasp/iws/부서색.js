/**
 * (12/01 사용자 요청) 판금 · 도장 · IR 부서 색 — 판금 파랑, 도장 주황, IR 보라
 * 색약에서도 갈리도록 색뿐 아니라 밝기도 다르게 골랐고, 칸에는 늘 부서 글자가 같이 보입니다.
 * - 작업내용의 [판금] [도장] [IR] 토막 글자색: 표를 새로 쓸 때마다 다시 입힘 (deptPaintWork_)
 * - 머리글·카드·탭 색·조건부 서식: deptColorOnce_ 가 한 번만 입힘 (속성 'dept_color').
 *   다시 입히려면 함수 목록에서 deptColorAgain 실행.
 * 색을 바꿀 때는 부서탭.js 의 DEPT.DEPT_COLOR(글자색), 아래 DEPT_LOOK, SA 시트의 부서색.js 를 같이 고칩니다.
 */
var DEPT_COLOR_VER = 'v7';
// 흰 글씨가 잘 안 읽히던 예전 색을 같은 계열의 진한 색으로 (12/01 사용자 요청: 가독성)
var DEPT_READ = { gold: '#8A6500', green: '#1E7B3A', gray: '#5F6B73' };
var DEPT_TAB_TEXT = '#263338';   // 부서 탭 차 줄의 원래 글자색
// (12/01 사용자 요청) IR 탭은 칸까지 어두운 계열, 글자는 밝게 → '너무 어두운데' → 한 단계 밝은 중간 톤 보라 (흰 글씨 대비 4.5:1 이상)
//   banner=탭·1행, card=2행 숫자 칸, was=먼저 입혔던 색(다시 입힐 때 알아보기용), head=4행 머리글, body/text=차 줄·설명, input/inputText=입력 칸(어두운 황갈색), dim=흐린 글자, line=줄 선, ink=함께 작업·작업내용의 부서 글자색
var DEPT_DARK_TAB = { 'IR': { banner: '#43307A', card: '#6A4FB0', head: '#4E3C86', body: '#5A4D8A', text: '#FFFFFF', input: '#6E5A30', inputText: '#FFF6DE',
  dim: '#E6DFF7', line: '#7C6FAE', was: ['#38105e', '#211a31'], ink: { '판금': '#D6E8FF', '도장': '#FFDCA8', 'IR': '#F1E6FF' } } };
// 어두운 탭에서 '차 줄·설명 바탕'으로 보는 색 (흰색, 지금 바탕, 먼저 입혔던 색)
function deptPlain_(d) { return ['#ffffff', d.body.toLowerCase()].concat(d.was); }
// 부서 탭 차 줄의 바탕 글자색과 부서 글자색 (어두운 탭은 밝은 색)
function deptTabInk_(name) {
  var d = DEPT_DARK_TAB[name];
  return d ? { base: d.text, colors: d.ink } : { base: DEPT_TAB_TEXT, colors: DEPT.DEPT_COLOR };
}
var DEPT_LOOK = {
  //        main=진한 바탕  on=그 위 글자  tint=차 줄 바탕  ink=그 위 글자  soft=요약 줄 바탕
  '판금': { main: '#0F5AB0', on: '#FFFFFF', tint: '#CFE4FC', ink: '#0A2F66', soft: '#E3F2FD' },
  '도장': { main: '#FB8C00', on: '#000000', tint: '#FFDFB0', ink: '#4A1F00', soft: '#FFF3E0' },
  'IR':   { main: '#4A148C', on: '#FFFFFF', tint: '#C7B5E8', ink: '#1B0645', soft: '#EDE7F6' }
};

/* 작업내용에서 부서 토막 찾기: '[판금] 가  [도장] 나' → [[시작, 끝, 부서, 꼬리표 끝], ...] */
function deptSpans_(text) {
  var s = String(text == null ? '' : text), re = /\[(판금|도장|IR|사고정비)\]/g, m, hits = [];
  while ((m = re.exec(s))) hits.push([m.index, m[1] === '사고정비' ? 'IR' : m[1], m.index + m[0].length]);
  return hits.map(function (h, k) {
    var end = k + 1 < hits.length ? hits[k + 1][0] : s.length;
    while (end > h[2] && /\s/.test(s.charAt(end - 1))) end--;
    return [h[0], end, h[1], h[2]];
  });
}
function deptSpanRich_(text, spans, colors) {
  var b = SpreadsheetApp.newRichTextValue().setText(text);
  spans.forEach(function (p) {
    var color = (colors || DEPT.DEPT_COLOR)[p[2]];
    b.setTextStyle(p[0], p[1], SpreadsheetApp.newTextStyle().setForegroundColor(color).build());
    b.setTextStyle(p[0], p[3], SpreadsheetApp.newTextStyle().setForegroundColor(color).setBold(true).build());   // 꼬리표는 굵게
  });
  return b.build();
}
/* row 행부터 col 칸에 texts(그 칸에 방금 쓴 글)를 부서색으로. 꼬리표가 있는 칸만 다시 씀 (붙어 있는 줄은 한 번에)
 * 한 부서만 있는 글은 시트가 색을 '칸 글자색'으로 저장해, 줄이 바뀌어도 남음 → 먼저 칸 글자색을 바탕값(base, 없으면 기본)으로 되돌림 */
function deptPaintWork_(sh, row, col, texts, base, colors) {
  if (!texts.length) return;
  sh.getRange(row, col, texts.length, 1).setFontColor(base || null);
  var i = 0;
  while (i < texts.length) {
    var run = [], start = i;
    for (; i < texts.length; i++) {
      var t = String(texts[i] == null ? '' : texts[i]), sp = deptSpans_(t);
      if (!sp.length || /^[=+']/.test(t)) break;              // 수식처럼 보이는 글은 건드리지 않음
      run.push([deptSpanRich_(t, sp, colors)]);
    }
    if (run.length) sh.getRange(row + start, col, run.length, 1).setRichTextValues(run);
    else i++;
  }
}

/* ---------------- 머리글·카드·탭·조건부 서식 (한 번) ---------------- */
function deptColorAgain() {
  PropertiesService.getScriptProperties().deleteProperty('dept_color');
  deptRefreshNow();
}
function deptColorOnce_(ss, ready) {
  var props = PropertiesService.getScriptProperties();
  if (props.getProperty('dept_color') === DEPT_COLOR_VER) return;
  var ok = true;
  function step(name, fn) {
    try { fn(); SpreadsheetApp.flush(); } catch (err) { ok = false; Logger.log('부서 색 입히기 실패(' + name + '): ' + err); }
  }
  step('Car Stock통합', function () { deptColorCs_(ss.getSheetByName(CSI.SHEET)); });
  DEPT.DEPTS.forEach(function (k) {
    if (!ready[k]) { ok = false; return; }                     // 칸 구성이 안 맞는 탭은 다음에
    step(k + ' 탭', function () { deptColorTab_(ss.getSheetByName(k), k, DEPT.TABS[k]); });
  });
  step('DMS작업현황', function () { deptColorDms_(ss.getSheetByName('DMS작업현황')); });
  step('연동 상태', function () { deptColorLink_(ss.getSheetByName('연동현황')); deptColorLink_(ss.getSheetByName(CSI.SHEET)); });
  if (ok) props.setProperty('dept_color', DEPT_COLOR_VER);     // 하나라도 실패하면 다음 새로고침에 다시
}

function deptTrim_(row) { return row.map(function (x) { return String(x).replace(/\s+/g, ' ').trim(); }); }
function deptFill_(range, bg, fg) { range.setBackground(bg).setFontColor(fg); }
function deptWhole_(cell) { return cell.getMergedRanges()[0] || cell; }
// 조건부 서식 규칙의 첫 조건 글자 (없으면 '')
function deptCrit_(rule) {
  var c = rule.getBooleanCondition(); if (!c) return '';
  var v = c.getCriteriaValues(); return v.length ? String(v[0]) : '';
}
function deptRecolor_(rule, bg, fg) { return rule.copy().setBackground(bg).setFontColor(fg).setBold(true).build(); }
function deptNewRule_(formula, look, range) {
  return SpreadsheetApp.newConditionalFormatRule().whenFormulaSatisfied(formula)
    .setBackground(look.tint).setFontColor(look.ink).setBold(true).setRanges([range]).build();
}
function deptA1Col_(sh, col) { return sh.getRange(1, col).getA1Notation().replace(/\d+/g, ''); }
// row 줄의 금색(흰 글씨) 머리글을 더 진한 금색으로
function deptGold_(sh, row, width) {
  sh.getRange(row, 1, 1, width).getBackgrounds()[0].forEach(function (b, j) {
    if (String(b).toLowerCase() === '#bf8f00') deptFill_(sh.getRange(row, j + 1), DEPT_READ.gold, '#FFFFFF');
  });
}
// '정상' 초록 바탕(흰 글씨)을 더 진한 초록으로
function deptColorLink_(sh) {
  if (!sh) return;
  sh.setConditionalFormatRules(sh.getConditionalFormatRules().map(function (r) {
    var v = deptCrit_(r).trim();
    return v === '정상' || v === '모두 정상' ? r.copy().setBackground(DEPT_READ.green).setFontColor('#FFFFFF').build() : r;
  }));
}

function deptColorCs_(sh) {
  var HR = CSI.HEAD_ROW, W = sh.getLastColumn();
  var head = deptTrim_(sh.getRange(HR, 1, 1, W).getDisplayValues()[0]);
  // 위 현황판 카드: 6행 제목(진한 색), 7행 숫자(연한 색)
  var top = deptTrim_(sh.getRange(6, 1, 1, W).getDisplayValues()[0]);
  deptTrim_(sh.getRange(3, 1, 1, W).getDisplayValues()[0]).forEach(function (t, j) {    // 3·4행 '11~30일' 카드: 흰 글씨가 잘 읽히게
    if (t === '11~30일') { deptFill_(deptWhole_(sh.getRange(3, j + 1)), '#B45000', '#FFFFFF'); deptFill_(deptWhole_(sh.getRange(4, j + 1)), '#FFF2E0', '#8F3300'); }
  });
  top.forEach(function (t, j) {
    var title = deptWhole_(sh.getRange(6, j + 1)), num = deptWhole_(sh.getRange(7, j + 1));
    var m = t.match(/^(판금|도장|IR) .*탭 열기/);
    if (m) { var L = DEPT_LOOK[m[1]]; deptFill_(title, L.main, L.on); deptFill_(num, L.tint, L.ink); }
    else if (/^F\/L /.test(t)) { deptFill_(title, CSI.FL_COLOR, '#FFFFFF'); deptFill_(num, '#FFEBEE', '#8E0000'); }   // 파랑이면 판금으로 보여서 F/L은 빨강
    else if (/^동시작업/.test(t)) { deptFill_(title, '#455A64', '#FFFFFF'); deptFill_(num, '#ECEFF1', '#263238'); }     // 보라면 IR로 보여서 회색
  });
  head.forEach(function (h, j) {
    if (h === '판금작업자') deptFill_(sh.getRange(HR, j + 1), DEPT_LOOK['판금'].main, DEPT_LOOK['판금'].on);
    if (h === '도장작업자') deptFill_(sh.getRange(HR, j + 1), DEPT_LOOK['도장'].main, DEPT_LOOK['도장'].on);
    if (h === '작업진행현황' || h === '작업상세진행현황') deptFill_(sh.getRange(HR, j + 1), '#37474F', '#FFFFFF');
  });
  deptGold_(sh, HR, W);
  // 작업진행현황 칸: 아직 작업완료가 아닌 줄만 부서색 (완료 줄은 지금처럼 초록)
  var p = head.indexOf('작업진행현황') + 1, d = head.indexOf('작업완료') + 1, w = head.indexOf('작업내용') + 1;
  if (!p || !d) throw new Error('작업진행현황·작업완료 칸을 못 찾음');
  var R0 = HR + 1, n = sh.getMaxRows() - HR, P = '$' + deptA1Col_(sh, p) + R0, D = '$' + deptA1Col_(sh, d) + R0;
  var range = sh.getRange(R0, p, n, 1);
  var mine = [
    ['=AND(' + D + '<>TRUE,' + P + '="판금")', '판금'],
    ['=AND(' + D + '<>TRUE,OR(' + P + '="도장",' + P + '="하도",' + P + '="상도",' + P + '="광택"))', '도장'],
    ['=AND(' + D + '<>TRUE,' + P + '="사고정비")', 'IR']
  ];
  var formulas = mine.map(function (x) { return x[0]; });
  var rest = sh.getConditionalFormatRules().filter(function (r) { return formulas.indexOf(deptCrit_(r)) < 0; }).map(function (r) {
    // 작업내용 칸의 주황 표시(입고리스트 글과 다름)는 도장 주황과 헷갈려 연노랑으로
    var g = r.getRanges()[0];
    if (w && g.getColumn() === w && g.getNumColumns() === 1 && deptCrit_(r).indexOf('ISERROR(SEARCH(') >= 0) return r.copy().setBackground('#FFF9C4').build();
    return r;
  });
  var fl = rest.filter(function (r) { return /="F\/L"$/.test(deptCrit_(r)); });            // F/L 빨강은 계속 맨 앞
  var other = rest.filter(function (r) { return !/="F\/L"$/.test(deptCrit_(r)); });
  sh.setConditionalFormatRules(fl.concat(mine.map(function (x) { return deptNewRule_(x[0], DEPT_LOOK[x[1]], range); }), other));
}

function deptColorTab_(sh, k, spec) {
  var L = DEPT_LOOK[k], HR = DEPT.FIRST - 1, dark = DEPT_DARK_TAB[k];
  var banner = dark ? dark.banner : L.main;
  sh.setTabColor(banner);
  [1, 3].forEach(function (c) { deptFill_(deptWhole_(sh.getRange(1, c)), banner, L.on); });
  var bg2 = sh.getRange(2, 1, 1, spec.cols).getBackgrounds()[0];                 // 2행 숫자 줄: 색칠돼 있던 칸만
  bg2.forEach(function (b, j) {
    var skip = dark ? deptPlain_(dark) : ['#ffffff'];
    if (skip.indexOf(String(b).toLowerCase()) < 0) deptFill_(sh.getRange(2, j + 1), dark ? dark.card : L.soft, dark ? '#FFFFFF' : L.ink);
  });
  var head = deptTrim_(sh.getRange(HR, 1, 1, spec.cols).getDisplayValues()[0]);
  if (dark) {                                                  // 4행 머리글: 짙은 회색 칸만 부서의 어두운 색으로 (노란 입력 칸·SA 칸은 그대로)
    var bg4 = sh.getRange(HR, 1, 1, spec.cols).getBackgrounds()[0];
    bg4.forEach(function (b, j) {
      if (['#263238', '#263338', dark.head.toLowerCase()].concat(dark.was).indexOf(String(b).toLowerCase()) >= 0) deptFill_(sh.getRange(HR, j + 1), dark.head, '#FFFFFF');
    });
  }
  var rules = sh.getConditionalFormatRules().map(function (r) {
    var col = r.getRanges()[0].getColumn(), h = String(head[col - 1] || ''), v = deptCrit_(r);
    if (dark) return deptDarkRule_(r, h, v);
    if (h === '체류일' && v.indexOf('>=10') >= 0 && v.indexOf('>=30') < 0) return r.copy().setFontColor('#B93815').build();
    if (h === '작업상태 (입력)' && v === '부품대기') return deptRecolor_(r, '#FFCDD2', '#7F0000');      // 주황이면 도장 색으로 보이고 흐림
    var look = function (d) { return deptRecolor_(r, DEPT_LOOK[d].tint, DEPT_LOOK[d].ink); };
    if (h.indexOf('진행현황') === 0) {
      if (v === '판금') return look('판금');
      if (v === '사고정비') return look('IR');
      if (v.indexOf('="도장"') >= 0) return look('도장');
      if (v === '부품') return deptRecolor_(r, '#FFCDD2', '#7F0000');            // 주황이면 도장으로 보여서 연빨강
    }
    if (h === '도장상태' && v.indexOf('="도장중"') >= 0) return look('도장');
    if (h === 'F/L' && v === 'F/L') return deptRecolor_(r, CSI.FL_COLOR, '#FFFFFF');
    if (h === '작업상태 (입력)') {                                              // 도장 탭 작업상태: 파랑·보라는 다른 부서 색이라 바꿈
      if (v.indexOf('="광택중"') >= 0) return deptRecolor_(r, '#B2DFDB', '#004D40');
      if (v === '하지작업중') return deptRecolor_(r, '#D7CCC8', '#3E2723');
    }
    if (h === '차량번호' && v === '=$D' + DEPT.FIRST + '<>""') return r.copy().setBackground('#FFF176').build();   // 함께 작업 차: 주황 → 노랑
    return r;
  });
  var m = head.indexOf('판금 진행') + 1;                                         // 도장 탭: 판금 진행 칸도 부서색
  if (k === '도장' && m) {
    var st = head.indexOf('작업상태 (입력)') + 1, M = '$' + deptA1Col_(sh, m) + DEPT.FIRST;
    var notDone = st ? '$' + deptA1Col_(sh, st) + DEPT.FIRST + '<>"광택완료",' : '';
    var mine = [['판금', '판금'], ['도장', '도장'], ['사고정비', 'IR']].map(function (x) {
      return ['=AND(' + notDone + 'LEFT(' + M + ',' + x[0].length + ')="' + x[0] + '")', x[1]];
    });
    var formulas = mine.map(function (x) { return x[0]; });
    var range = sh.getRange(DEPT.FIRST, m, sh.getMaxRows() - HR, 1);
    rules = mine.map(function (x) { return deptNewRule_(x[0], DEPT_LOOK[x[1]], range); })
      .concat(rules.filter(function (r) { return formulas.indexOf(deptCrit_(r)) < 0; }));
  }
  sh.setConditionalFormatRules(rules);
  // 3행 설명에 적힌 예전 색 이름
  var help = sh.getRange(3, 3), txt = String(help.getDisplayValue());
  var now = txt.replace('주황 차량번호', '노랑 차량번호').replace('(판금 회색 · IR 보라 · 도장 분홍)', '(판금 파랑 · IR 보라 · 도장 주황)');
  if (now !== txt) help.setValue(now);
  deptGold_(sh, HR, spec.cols);
  var ro = head.indexOf('RO번호') + 1;
  if (!dark && ro) sh.getRange(DEPT.FIRST, ro, sh.getMaxRows() - HR, 1).setFontColor(DEPT_READ.gray);   // 흐린 회색 RO번호를 읽히게
  if (dark) deptDarkBody_(sh, spec, head, dark);                // 글자색을 먼저 바꾼 뒤에 아래에서 부서 글자색
  // 지금 표의 '함께 작업'·'작업내용' 글자색 (다음부터는 표를 새로 쓸 때 입혀짐)
  var n = sh.getLastRow() - HR, ink = deptTabInk_(k);
  if (n < 1) return;
  if (spec.with) {
    sh.getRange(DEPT.FIRST, spec.with, n, 1).setRichTextValues(sh.getRange(DEPT.FIRST, spec.with, n, 1).getDisplayValues().map(function (r) { return [deptRich_(r[0], ink.colors)]; }));
  }
  deptPaintWork_(sh, DEPT.FIRST, spec.work, sh.getRange(DEPT.FIRST, spec.work, n, 1).getDisplayValues().map(function (r) { return r[0]; }), ink.base, ink.colors);
}

/* 어두운 탭의 차 줄(5행 아래 전부)과 2·3행 설명 칸. 색칠된 숫자 카드·머리글은 위에서 입힌 그대로 */
function deptDarkBody_(sh, spec, head, d) {
  var HR = DEPT.FIRST - 1, n = sh.getMaxRows() - HR, W = spec.cols;
  var body = sh.getRange(DEPT.FIRST, 1, n, W);
  body.setBackground(d.body).setFontColor(d.text);
  body.setBorder(null, null, true, null, null, true, d.line, SpreadsheetApp.BorderStyle.SOLID);   // 가로 줄만 (입력 칸 노란 세로선은 그대로)
  head.forEach(function (h, j) {
    var col = sh.getRange(DEPT.FIRST, j + 1, n, 1);
    if (/\((입력|DMS)\)$/.test(h)) col.setBackground(d.input).setFontColor(d.inputText);
    else if (h === 'RO번호') col.setFontColor(d.dim);
    else if (h === '차량번호') col.setFontColor('#FFFFFF');
  });
  var top = sh.getRange(2, 1, 1, W).getBackgrounds()[0];
  top.forEach(function (b, j) {
    if (deptPlain_(d).indexOf(String(b).toLowerCase()) >= 0) deptFill_(sh.getRange(2, j + 1), d.body, d.dim);
  });
  deptFill_(sh.getRange(3, 1, 1, W), d.body, d.dim);
}
/* 어두운(중간 톤) 탭의 조건부 서식: 상태 칸은 연한 바탕·진한 글씨 딱지로 눈에 띄게, 글자만 칠하는 칸은 밝은 글자색 */
function deptDarkRule_(r, h, v) {
  function fill(bg, fg) { return deptRecolor_(r, bg, fg); }
  function ink(fg) { return r.copy().setFontColor(fg).build(); }
  if (h === '차량번호') return fill('#FFF176', '#000000');                         // 함께 작업 차: 노랑 위는 검은 글씨
  if (h.indexOf('진행현황') === 0) {
    if (v === '판금') return fill(DEPT_LOOK['판금'].tint, DEPT_LOOK['판금'].ink);
    if (v === '사고정비') return fill(DEPT_LOOK.IR.tint, DEPT_LOOK.IR.ink);
    if (v.indexOf('="도장"') >= 0) return fill(DEPT_LOOK['도장'].tint, DEPT_LOOK['도장'].ink);
    if (v === '부품') return fill('#FFCDD2', '#7F0000');
    if (v === '조립') return fill('#CCEACC', '#14501A');
    if (v.indexOf('="견적"') >= 0) return fill('#E0E0E0', '#262626');
  }
  if (h.indexOf('상세') === 0) {
    if (v === '작업 중') return ink('#CFE3FF');
    if (v === '대기 중') return ink('#FFD79A');
    if (v === '완료') return ink('#C9F5C9');
  }
  if (h === '도장상태') {
    if (v.indexOf('="도장중"') >= 0) return fill(DEPT_LOOK['도장'].tint, DEPT_LOOK['도장'].ink);
    if (v === '광택완료') return fill('#CCEACC', '#14501A');
  }
  if (h === 'F/L' && v === 'F/L') return fill(CSI.FL_COLOR, '#FFFFFF');
  if (h === '체류일') return v.indexOf('>=30') >= 0 ? fill('#FFD6DC', '#8E0F22') : ink('#FFD79A');
  if (h === '출고일') return fill('#FFD6DC', '#8E0F22');                           // 오늘 출고
  if (h === '작업자 (입력)') return r.copy().setBackground('#8A4058').build();      // 작업자 미입력
  return r;
}

function deptColorDms_(sh) {
  if (!sh) return;
  var HR = 4, W = sh.getLastColumn(), head = deptTrim_(sh.getRange(HR, 1, 1, W).getDisplayValues()[0]);
  var byCol = {};
  ['판금', '도장', 'IR'].forEach(function (k) {
    var j = head.indexOf(k) + 1; if (!j) throw new Error('DMS작업현황에 ' + k + ' 머리글이 없음');
    byCol[j] = k; deptFill_(sh.getRange(HR, j), DEPT_LOOK[k].main, DEPT_LOOK[k].on);
  });
  var dup = head.indexOf('동시작업') + 1, out = [];
  sh.getConditionalFormatRules().forEach(function (r) {
    var g = r.getRanges()[0], col = g.getColumn(), v = deptCrit_(r);
    if (col === 1 && DEPT_LOOK[v]) { out.push(deptRecolor_(r, DEPT_LOOK[v].main, DEPT_LOOK[v].on)); return; }   // 왼쪽 부서 칸
    if (v === '작업중' && byCol[col]) {                                        // '작업중' 칸은 부서마다 다른 색 (규칙을 칸별로 나눔)
      for (var c = col; c < col + g.getNumColumns(); c++) {
        var L = DEPT_LOOK[byCol[c]]; if (!L) continue;
        out.push(r.copy().setBackground(L.tint).setFontColor(L.ink).setBold(true).setRanges([sh.getRange(g.getRow(), c, g.getNumRows(), 1)]).build());
      }
      return;
    }
    if (v === '-') { out.push(r.copy().setFontColor(DEPT_READ.gray).build()); return; }
    if (v === '작업완료' && col === head.indexOf('세차방') + 1) { out.push(r.copy().setFontColor('#1B5E20').build()); return; }
    if (col === 3 && v.indexOf('$C5>0') >= 0) { out.push(deptRecolor_(r, '#FFF9C4', '#000000')); return; }       // 파랑이면 판금으로 보임
    if (dup && col === dup && v.indexOf('<>""') >= 0) { out.push(deptRecolor_(r, '#CFD8DC', '#263238')); return; }  // 보라면 IR로 보임
    out.push(r);
  });
  sh.setConditionalFormatRules(out);
}
