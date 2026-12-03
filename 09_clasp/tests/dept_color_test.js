// 부서색(부서색.js, 작업현황·SA) 시험. 실행: node dept_color_test.js  — 실제 구글 시트에는 접속하지 않음
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const root = path.join(__dirname, '..', '..');
const read = p => fs.readFileSync(path.join(root, p), 'utf8');

/* ---- 가짜 시트: 값·바탕·글자색·글자 토막·조건부 서식만 ---- */
const A1 = c => { let s = ''; while (c > 0) { const m = (c - 1) % 26; s = String.fromCharCode(65 + m) + s; c = Math.floor((c - 1) / 26); } return s; };
class Rule {
  constructor(crit, ranges, fmt = {}) { this.crit = crit; this.ranges = ranges; this.fmt = fmt; }
  getRanges() { return this.ranges; }
  getBooleanCondition() { return { getCriteriaValues: () => [this.crit] }; }
  copy() { return builder(new Rule(this.crit, this.ranges.slice(), Object.assign({}, this.fmt))); }
}
function builder(r) {
  const b = {
    whenFormulaSatisfied: f => (r.crit = f, b), setBackground: c => (r.fmt.bg = c, b), setFontColor: c => (r.fmt.fg = c, b),
    setBold: v => (r.fmt.bold = v, b), setRanges: x => (r.ranges = x, b), build: () => r
  };
  return b;
}
class Sheet {
  constructor(name, rows, cols) { Object.assign(this, { name, rows, cols, v: {}, bg: {}, fg: {}, rich: {}, rules: [], richCalls: [] }); }
  getName() { return this.name; } getMaxRows() { return this.rows; } getMaxColumns() { return this.cols; }
  getLastColumn() { return this.cols; }
  getLastRow() { return Math.max(0, ...Object.keys(this.v).map(k => +k.split(',')[0])); }
  put(r, values) { values.forEach((x, i) => { if (x !== '') this.v[r + ',' + (i + 1)] = x; }); }
  setTabColor(c) { this.tab = c; }
  getConditionalFormatRules() { return this.rules.slice(); } setConditionalFormatRules(r) { this.rules = r; }
  getRange(r, c, n = 1, m = 1) {
    assert(r >= 1 && c >= 1 && n >= 1 && m >= 1 && r + n - 1 <= this.rows && c + m - 1 <= this.cols, `range ${this.name} ${r},${c},${n},${m}`);
    const sh = this, each = f => { for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) f((r + i) + ',' + (c + j), i, j); };
    const grid = f => Array.from({ length: n }, (_, i) => Array.from({ length: m }, (_, j) => f((r + i) + ',' + (c + j))));
    const o = {
      getRow: () => r, getColumn: () => c, getNumRows: () => n, getNumColumns: () => m, getMergedRanges: () => [],
      getA1Notation: () => A1(c) + r,
      getDisplayValues: () => grid(k => String(sh.v[k] === undefined ? '' : sh.v[k])),
      getDisplayValue: () => String(sh.v[r + ',' + c] === undefined ? '' : sh.v[r + ',' + c]), setValue: x => (sh.v[r + ',' + c] = x, o),
      getBackgrounds: () => grid(k => sh.bg[k] || '#ffffff'), setBorder: () => o,
      setBackground: x => (each(k => sh.bg[k] = x), o), setFontColor: x => (each(k => sh.fg[k] = x), o),
      getFontColors: () => grid(k => sh.fg[k] || '#000000'), setFontColors: v => (each((k, i, j) => sh.fg[k] = v[i][j]), o),
      getNote: () => sh.v['note' + r + ',' + c] || '', setNote: x => (sh.v['note' + r + ',' + c] = x, o),
      setRichTextValues: vals => { assert.strictEqual(vals.length, n); sh.richCalls.push([r, c, n]); each((k, i, j) => { const t = vals[i][j]; sh.rich[k] = t; sh.v[k] = t.text; }); return o; }
    };
    return o;
  }
}
const SpreadsheetApp = {
  flush() {}, BorderStyle: { SOLID: 's' },
  newRichTextValue: () => { const x = { text: '', styles: [] }; const b = { setText: t => (x.text = t, b), setTextStyle: (s, e, st) => { assert(s >= 0 && e <= x.text.length && s < e, 'span ' + s + ',' + e + ' ' + x.text); x.styles.push([s, e, st]); return b; }, build: () => x }; return b; },
  newTextStyle: () => { const x = {}; const s = { setForegroundColor: c => (x.color = c, s), setBold: v => (x.bold = v, s), build: () => x }; return s; },
  newConditionalFormatRule: () => builder(new Rule('', []))
};
const props = {};
const ctx = () => ({ console, Logger: { log: m => { throw new Error('log: ' + m); } }, SpreadsheetApp,
  PropertiesService: { getScriptProperties: () => ({ getProperty: k => props[k] || null, setProperty: (k, v) => props[k] = v, deleteProperty: k => delete props[k] }) } });
let t = 0; const ok = (name, fn) => { fn(); t++; console.log('ok', name); };
const plain = x => JSON.parse(JSON.stringify(x));

/* ---------------- 작업현황 ---------------- */
const bp = ctx(); vm.createContext(bp);
vm.runInContext(read('09_clasp/iws/부서탭.js'), bp); vm.runInContext(read('09_clasp/iws/부서색.js'), bp);
const L = bp.DEPT_LOOK;

ok('글자색 정의가 두 스크립트에서 같음', () => {
  const sa = ctx(); vm.createContext(sa); vm.runInContext(read('10_SA통합입고리스트/apps_script/부서색.js'), sa);
  ['판금', '도장', 'IR'].forEach(d => {
    assert.strictEqual(sa.DEPT_LOOK[d].text, bp.DEPT.DEPT_COLOR[d]);
    ['main', 'on', 'tint', 'ink'].forEach(k => assert.strictEqual(sa.DEPT_LOOK[d][k], L[d][k]));
  });
});
ok('작업내용 토막: 부서별 시작·끝, 사고정비는 IR, 꼬리표 없으면 없음', () => {
  const s = '[판금] 후범퍼 교환  [도장] 후범퍼 도장  [IR] 진단';
  const sp = plain(bp.deptSpans_(s));
  assert.deepStrictEqual(sp.map(p => [s.slice(p[0], p[1]), p[2], s.slice(p[0], p[3])]),
    [['[판금] 후범퍼 교환', '판금', '[판금]'], ['[도장] 후범퍼 도장', '도장', '[도장]'], ['[IR] 진단', 'IR', '[IR]']]);
  assert.strictEqual(bp.deptSpans_('[사고정비] x')[0][2], 'IR');
  assert.deepStrictEqual(plain(bp.deptSpans_('(DMS 작업 배정 전)')), []);
});
ok('작업내용 칠하기: 꼬리표 있는 줄만, 붙은 줄은 한 번에, 글은 안 바뀜', () => {
  const sh = new Sheet('x', 20, 3), texts = ['[판금] a', '[도장] b', '글만', '', '[IR] c', "'=[판금]", '=[도장]'];
  sh.fg['7,2'] = '#8A3B00';                                     // 앞에 있던 차의 칸 글자색
  bp.deptPaintWork_(sh, 5, 2, texts, '#263338');
  assert.strictEqual(sh.fg['7,2'], '#263338', '글만 있는 줄에 앞 차의 부서색이 남지 않음'); assert.strictEqual(sh.fg['11,2'], '#263338');
  assert.deepStrictEqual(sh.richCalls, [[5, 2, 2], [9, 2, 1]]);
  assert.strictEqual(sh.rich['5,2'].text, '[판금] a'); assert.strictEqual(sh.rich['6,2'].styles[0][2].color, bp.DEPT.DEPT_COLOR['도장']);
});

// 실제 시트(12/01)의 칸·조건부 서식 모양
const book = {};
const cs = book['Car Stock통합'] = new Sheet('Car Stock통합', 40, 39);
cs.put(6, ['판금  ▶ 탭 열기', '', 'IR  ▶ 탭 열기', '도장  ▶ 탭 열기', '', '오늘 광택완료', '', 'F/L 입고', '', 'F/L 작업중', '', 'F/L 완료 (세차방)', 'F/L 이번 달 완료율', '동시작업 (2개 부서 이상)']);
cs.put(13, '차량번호,RO번호,컬러코드,바디코드,담당SA,체류일수,입고(차량접수)일시,출고일,판금작업자,도장작업자,작업내용,SA 전달사항,추가작업/BODY,작업진행현황,작업상세진행현황,작업완료'.split(','));
const rg = (sh, col, w = 1, row = 14, n = 20) => [sh.getRange(row, col, n, w)];
const flF = '=$AK14="F/L"', kF = '=AND($K14<>"",$T14<>"",ISERROR(SEARCH($K14,$T14)))';
cs.rules = [new Rule(flF, rg(cs, 1)), new Rule(kF, rg(cs, 11), { bg: '#FFCC99' }), new Rule('=$P14=TRUE', rg(cs, 1, 39), { bg: '#CCEACC' })];
const HEAD = {
  '판금': ['No', '차량번호', 'RO번호', '함께 작업', '모델명', '컬러', '담당SA', '체류일', '입고일시', '출고일', '현재위치', '작업자 (입력)', '진행현황 (DMS)', '상세 (DMS)', '추가작업 (입력)', '작업내용', 'SA 전달사항', '판금 전달사항 (입력)', '도장상태', 'F/L'],
  '도장': ['순서 (입력)', '차량번호', 'RO번호', '함께 작업', '차종', '컬러', '작업상태 (입력)', 'SP (입력)', '도장작업자 (입력)', '입고일시', '출고', '현재위치', '판금 진행', '작업내용', 'SA 전달사항', '도장 전달사항 (입력)', '특이사항 (입력)', '담당SA']
};
HEAD.IR = HEAD['판금'];
['판금', 'IR', '도장'].forEach(k => {
  const sh = book[k] = new Sheet(k, 30, HEAD[k].length);
  sh.put(4, HEAD[k]); sh.bg['2,1'] = '#edefef'; sh.bg['4,1'] = '#263338'; if (k !== '도장') sh.bg['4,12'] = '#F9A823'; sh.v['3,3'] = '설명\n주황 차량번호 = 다른 부서 (판금 회색 · IR 보라 · 도장 분홍)';
  sh.put(5, k === '도장' ? ['1', '11가1111', 'RO1', 'IR', '', '', '도장중', '', '', '', '', '', '판금 · 완료', '[도장] z'] : ['1', '11가1111', 'RO1', '도장 · IR', '', '', '', '', '', '', '', '', '판금', '', '', '[판금] a  [도장] b']);
  const r = (col, crit) => new Rule(crit, rg(sh, col, 1, 5, 20), { bg: '#000000' });
  sh.rules = k === '도장'
    ? [r(2, '=$D5<>""'), r(7, '=OR($G5="광택중",$G5="광택대기",$G5="조립후광택")'), r(7, '하지작업중'), r(7, '도장중'), r(7, '광택완료'), new Rule('=$G5="광택완료"', rg(sh, 1, 18, 5, 20))]
    : [r(2, '=$D5<>""'), r(20, 'F/L'), r(19, '=OR($S5="도장중",$S5="하지작업중")'), r(13, '부품'), r(13, '=OR($M5="도장",$M5="하도")'), r(13, '사고정비'), r(13, '판금'), r(14, '완료')];
});
const dms = book['DMS작업현황'] = new Sheet('DMS작업현황', 120, 13);
dms.put(4, ['부서', '작업자', '작업중(대)', '오늘 작업완료(대)', '작업중 차량', '', 'RO번호', '차량번호', '판금', '도장', 'IR', '동시작업', '세차방']);
const dr = (col, crit, w = 1) => new Rule(crit, rg(dms, col, w, 5, 100), {});
dms.rules = [dr(9, '-', 5), dr(12, '=$L5<>""'), dr(1, '판금'), dr(1, '도장'), dr(1, 'IR'), dr(3, '=AND(ISNUMBER($C5),$C5>0)'), dr(4, '=AND(ISNUMBER($D5),$D5>0)'), dr(9, '작업중', 3), dr(9, '작업완료', 3)];
const link = book['연동현황'] = new Sheet('연동현황', 40, 12);
link.rules = [new Rule('정상', rg(link, 4, 1, 7, 10), { bg: '#2D9E51' }), new Rule('주의', rg(link, 4, 1, 7, 10), { bg: '#FFD133' })];
cs.bg['13,12'] = '#bf8f00'; cs.put(3, ['전체', '', '', '', '11~30일']);
const ss = { getSheetByName: n => book[n] || null };
const run = () => bp.deptColorOnce_(ss, { '판금': true, 'IR': true, '도장': true });
const find = (sh, crit) => sh.rules.filter(r => r.crit === crit);

ok('한 번 입히면 끝 표시, 머리글·카드·탭 색', () => {
  run(); assert.strictEqual(props.dept_color, bp.DEPT_COLOR_VER);
  assert.strictEqual(book['판금'].v['3,3'], '설명\n노랑 차량번호 = 다른 부서 (판금 파랑 · IR 보라 · 도장 주황)');
  assert.deepStrictEqual([cs.bg['6,1'], cs.bg['6,3'], cs.bg['6,4'], cs.bg['7,4'], cs.bg['6,8'], cs.bg['6,14']], [L['판금'].main, L.IR.main, L['도장'].main, L['도장'].tint, '#C00000', '#455A64']);
  assert.strictEqual(cs.bg['6,6'], undefined, '오늘 광택완료 카드는 그대로');
  assert.deepStrictEqual([cs.bg['13,9'], cs.bg['13,10'], cs.fg['13,10'], cs.bg['13,11']], [L['판금'].main, L['도장'].main, '#000000', undefined]);
  ['판금', '도장'].forEach(k => { assert.strictEqual(book[k].tab, L[k].main); assert.strictEqual(book[k].bg['1,1'], L[k].main); assert.strictEqual(book[k].bg['2,1'], L[k].soft); assert.strictEqual(book[k].bg['2,2'], undefined); });
  const ir = book.IR, dk = bp.DEPT_DARK_TAB.IR;                 // IR 탭만 어두운 계열
  assert.deepStrictEqual([ir.tab, ir.bg['1,1'], ir.bg['2,1'], ir.fg['2,1'], ir.bg['2,2'], ir.bg['4,1'], ir.fg['4,1'], ir.bg['4,12']], [dk.banner, dk.banner, dk.card, '#FFFFFF', dk.body, dk.head, '#FFFFFF', '#F9A823']);
  assert.deepStrictEqual([find(ir, '사고정비')[0].fmt.bg, find(ir, '판금')[0].fmt.bg, find(ir, 'F/L')[0].fmt.bg], [L.IR.tint, L['판금'].tint, '#C00000']);
  assert.strictEqual(book['판금'].bg['4,1'], '#263338', '판금 머리글은 그대로');
});
ok('가독성: 금색 머리글·초록 정상·주황 카드를 진하게, 흐린 회색 RO번호는 진하게', () => {
  assert.deepStrictEqual([cs.bg['13,12'], cs.bg['3,5'], cs.fg['3,5'], cs.fg['4,5']], ['#8A6500', '#B45000', '#FFFFFF', '#8F3300']);
  assert.deepStrictEqual(plain(link.rules.map(r => r.fmt.bg)), ['#1E7B3A', '#FFD133']);
  assert.strictEqual(book['판금'].fg['5,3'], '#5F6B73'); assert.strictEqual(find(dms, '-')[0].fmt.fg, '#5F6B73');
});
ok('Car Stock: 진행현황 칸은 완료 전 줄만 부서색, F/L 맨 앞, 완료 초록은 그대로, 주황 표시는 연노랑', () => {
  assert.strictEqual(cs.rules[0].crit, flF);
  const mine = cs.rules.slice(1, 4);
  assert.deepStrictEqual(mine.map(r => r.fmt.bg), [L['판금'].tint, L['도장'].tint, L.IR.tint]);
  assert(mine.every(r => r.crit.startsWith('=AND($P14<>TRUE,') && r.ranges[0].getColumn() === 14));
  assert.strictEqual(find(cs, kF)[0].fmt.bg, '#FFF9C4'); assert.strictEqual(find(cs, '=$P14=TRUE')[0].fmt.bg, '#CCEACC');
  assert.strictEqual(cs.rules.length, 6);
});
ok('부서 탭: 상태 색을 부서색으로, 겹치는 색은 바꾸고, 다른 규칙은 그대로', () => {
  const p = book['판금'];
  assert.deepStrictEqual([find(p, '판금')[0].fmt.bg, find(p, '사고정비')[0].fmt.bg, find(p, '=OR($M5="도장",$M5="하도")')[0].fmt.bg, find(p, '=OR($S5="도장중",$S5="하지작업중")')[0].fmt.bg], [L['판금'].tint, L.IR.tint, L['도장'].tint, L['도장'].tint]);
  assert.deepStrictEqual([find(p, '부품')[0].fmt.bg, find(p, 'F/L')[0].fmt.bg, find(p, '=$D5<>""')[0].fmt.bg, find(p, '완료')[0].fmt.bg], ['#FFCDD2', '#C00000', '#FFF176', '#000000']);
  const d = book['도장'];
  assert.strictEqual(d.rules.length, 9);
  assert(d.rules.slice(0, 3).every(r => r.ranges[0].getColumn() === 13 && r.crit.indexOf('$G5<>"광택완료"') > 0));
  assert.deepStrictEqual([find(d, '하지작업중')[0].fmt.bg, find(d, '도장중')[0].fmt.bg], ['#D7CCC8', '#000000']);
});
ok('IR 탭은 칸까지 어두운 바탕·밝은 글자, 입력 칸은 따로, 판금 탭은 밝은 그대로', () => {
  const ir = book.IR, d = bp.DEPT_DARK_TAB.IR;
  assert.deepStrictEqual([ir.bg['5,2'], ir.fg['5,2'], ir.bg['30,5'], ir.bg['5,12'], ir.fg['5,12'], ir.fg['5,3'], ir.bg['3,3'], ir.fg['3,3'], ir.bg['2,2']],
    [d.body, '#FFFFFF', d.body, d.input, d.inputText, d.dim, d.body, d.dim, d.body]);
  assert.strictEqual(ir.rich['5,4'].styles.length, 2);
  assert(ir.rich['5,4'].styles.every(s => Object.values(d.ink).includes(s[2].color)), '어두운 탭의 부서 글자는 밝은 색');
  assert.strictEqual(ir.rich['5,16'].styles[0][2].color, d.ink['판금']);
  assert.strictEqual(book['판금'].bg['5,2'], undefined);
});
ok('먼저 입힌 짙은 색에서 다시 입혀도 숫자 칸·바탕·머리글이 제 색으로', () => {
  const ir = book.IR, d = bp.DEPT_DARK_TAB.IR;
  ir.bg['2,1'] = '#4a148c'; ir.bg['2,2'] = '#211a31'; ir.bg['2,3'] = '#ffffff'; ir.bg['4,1'] = '#38105e';
  bp.deptColorTab_(ir, 'IR', bp.DEPT.TABS.IR);
  assert.deepStrictEqual([ir.bg['2,1'], ir.bg['2,2'], ir.bg['2,3'], ir.bg['4,1'], ir.bg['5,2']], [d.card, d.body, d.body, d.head, d.body]);
});
ok('부서 탭의 지금 표에 함께 작업·작업내용 글자색', () => {
  assert.strictEqual(book['판금'].rich['5,16'].text, '[판금] a  [도장] b');
  assert.deepStrictEqual(plain(book['판금'].rich['5,4'].styles.map(s => s[2].color)), [bp.DEPT.DEPT_COLOR.IR, bp.DEPT.DEPT_COLOR['도장']]);   // DEPTS 순서(판금·IR·도장)로 칠함
  assert.strictEqual(book['도장'].rich['5,14'].text, '[도장] z');
});
ok('DMS작업현황: 왼쪽 부서 칸·머리글·작업중 칸이 부서색, 동시작업은 회색', () => {
  assert.deepStrictEqual(plain(find(dms, '작업중').map(r => [r.ranges[0].getColumn(), r.ranges[0].getNumColumns(), r.fmt.bg])), [[9, 1, L['판금'].tint], [10, 1, L['도장'].tint], [11, 1, L.IR.tint]]);
  assert.deepStrictEqual(plain(['판금', '도장', 'IR'].map(k => find(dms, k)[0].fmt.bg)), [L['판금'].main, L['도장'].main, L.IR.main]);
  assert.strictEqual(find(dms, '=$L5<>""')[0].fmt.bg, '#CFD8DC'); assert.deepStrictEqual([dms.bg['4,9'], dms.bg['4,11']], [L['판금'].main, L.IR.main]);
});
ok('다시 입혀도 규칙이 늘지 않음 (deptColorAgain)', () => {
  const count = () => Object.values(book).map(s => s.rules.length);
  const before = count(); delete props.dept_color; run(); assert.deepStrictEqual(count(), before);
});
ok('칸 구성이 안 맞는 탭이 있으면 끝 표시를 남기지 않아 다음에 다시', () => {
  delete props.dept_color; bp.deptColorOnce_(ss, { '판금': true, 'IR': false, '도장': true }); assert.strictEqual(props.dept_color, undefined);
});

/* ---------------- SA 시트 ---------------- */
const saBook = {};
const sa = ctx(); sa.SpreadsheetApp = Object.assign({ getActive: () => ({ getSheetByName: n => saBook[n] || null }) }, SpreadsheetApp);
vm.createContext(sa);
['Code.js', '부서색.js'].forEach(f => vm.runInContext(read('10_SA통합입고리스트/apps_script/' + f), sa));
const COLS = Array.from(sa.COLS);
['통합목록', '작업중'].forEach(n => {
  const sh = saBook[n] = new Sheet(n, 60, COLS.length), H = n === '통합목록' ? 10 : 1;
  sh.put(H, COLS); sh.rules = [new Rule('작업중', [sh.getRange(H + 1, 1, 20, 1)])];
});
ok('SA: 부서 머리글·BP 진행 규칙, 두 번 돌려도 같음, 구역 탭은 2행부터', () => {
  delete props.dept_color; sa.deptStyleOnce_(); delete props.dept_color; sa.deptStyleOnce_();
  const m = saBook['통합목록'], col = n => COLS.indexOf(n) + 1;
  assert.deepStrictEqual(['판금 전달사항', '도장 전달사항', 'IR 전달사항', '판금작업자', '도장작업자'].map(c => m.bg['10,' + col(c)]),
    [L['판금'].main, L['도장'].main, L.IR.main, L['판금'].main, L['도장'].main]);
  assert.strictEqual(m.fg['10,' + col('도장작업자')], '#000000');
  assert.strictEqual(m.rules.length, 4);
  const p = sa.colLetter_(col('BP 진행') - 1);
  assert.strictEqual(m.rules[1].crit, `=OR(LEFT($${p}11,2)="판금")`);
  assert(m.rules[2].crit.includes('"광택"') && m.rules[3].crit.includes('LEFT($' + p + '11,4)="사고정비"'));
  assert.strictEqual(saBook['작업중'].rules[1].ranges[0].getRow(), 2);
});
ok('SA: 지금 작업(DMS) 토막과 목록 칠하기', () => {
  const s = '판 김주성(B01), 도 서재동(W1), IR 김명환';
  assert.deepStrictEqual(plain(sa.deptNowSpans_(s)).map(x => [s.slice(x[0], x[1]), x[2]]), [['판 김주성(B01)', '판금'], ['도 서재동(W1)', '도장'], ['IR 김명환', 'IR']]);
  assert.deepStrictEqual(plain(sa.deptNowSpans_('')), []);
  const m = saBook['통합목록'];
  sa.deptPaintLists_([['통합목록', [{ '작업내용': '[판금] a', '지금 작업(DMS)': s }, { '작업내용': '배정 전', '지금 작업(DMS)': '' }]], ['없는 탭', [{}]]]);
  assert.strictEqual(m.rich['11,' + (COLS.indexOf('지금 작업(DMS)') + 1)].text, s);
  assert.strictEqual(m.rich['11,' + (COLS.indexOf('작업내용') + 1)].text, '[판금] a');
  assert.strictEqual(m.rich['12,' + (COLS.indexOf('작업내용') + 1)], undefined);
});
console.log(`\n${t}개 통과`);
