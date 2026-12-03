// 가짜 시트로 부서 전달사항(부서탭.js → SA Code.js)을 돌려 보는 시험.  실행: node dept_note_test.js
// 실제 구글 시트에는 접속하지 않습니다.
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const root = path.join(__dirname, '..', '..');
const read = p => fs.readFileSync(path.join(root, p), 'utf8');

class Sheet {
  constructor(name, cols = 26, rows = 300) { this.name = name; this.v = []; this.maxR = rows; this.maxC = cols; this.heights = {}; this.hidden = false; }
  getName() { return this.name; }
  getParent() { return book; }
  hideSheet() { this.hidden = true; } setFrozenRows() {}
  getLastRow() { for (let r = this.v.length; r > 0; r--) if ((this.v[r - 1] || []).some(x => x !== '' && x !== undefined)) return r; return 0; }
  getMaxRows() { return this.maxR; } getMaxColumns() { return this.maxC; }
  getLastColumn() { let m = 0; this.v.forEach(r => (r || []).forEach((x, i) => { if (x !== '' && x !== undefined) m = Math.max(m, i + 1); })); return m; }
  insertRowsAfter(a, n) { this.maxR += n; }
  insertColumnAfter(a) { this.maxC++; this.v.forEach(r => { if (r && r.length > a) r.splice(a, 0, ''); }); }
  setColumnWidth() {} getRowHeight(r) { return this.heights[r] || 21; } setRowHeight(r, h) { this.heights[r] = h; }
  getRange(r, c, n = 1, m = 1) {
    assert(r >= 1 && c >= 1 && n >= 1 && m >= 1 && r + n - 1 <= this.maxR && c + m - 1 <= this.maxC, `range ${this.name} ${r},${c},${n},${m}`);
    const sh = this;
    const get = () => Array.from({ length: n }, (_, i) => Array.from({ length: m }, (_, j) => { const x = (sh.v[r - 1 + i] || [])[c - 1 + j]; return x === undefined ? '' : x; }));
    const put = (i, j, x) => { (sh.v[r - 1 + i] = sh.v[r - 1 + i] || [])[c - 1 + j] = typeof x === 'string' ? x.replace(/^'/, '') : x; };
    const o = new Proxy({
      getValues: get, getDisplayValues: () => get().map(a => a.map(x => x === true ? 'TRUE' : x === false ? 'FALSE' : String(x))),
      getValue: () => get()[0][0], getDisplayValue: () => String(get()[0][0]),
      setValues: vals => { assert.strictEqual(vals.length, n); vals.forEach((a, i) => { assert.strictEqual(a.length, m, 'cols ' + sh.name); a.forEach((x, j) => put(i, j, x)); }); return o; },
      setValue: x => { put(0, 0, x); return o; },
      clearContent: () => { for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) if (sh.v[r - 1 + i]) sh.v[r - 1 + i][c - 1 + j] = ''; return o; },
      copyTo: (to, type) => { if (!type) to.setValues(get()); },
      getDataValidation: () => null, getRow: () => r, getColumn: () => c, getNumRows: () => n, getNumColumns: () => m, getSheet: () => sh
    }, { get: (t, k) => (k in t ? t[k] : () => o) });
    return o;
  }
}
const sheets = {};
const book = { getSheetByName: n => sheets[n] || null, insertSheet: n => (sheets[n] = new Sheet(n, 26, 1000)), getSheets: () => Object.values(sheets), toast: (m, t) => toasts.push(t + ':' + m) };
const toasts = [];
const pad = n => String(n).padStart(2, '0');
const bp = {
  console, Logger: { log: m => console.log('  [log]', m) },
  SpreadsheetApp: { flush() {}, openById: () => book, getActive: () => book, CopyPasteType: { PASTE_FORMAT: 'f' }, WrapStrategy: {},
    newRichTextValue: () => { const b = { setText: () => b, setTextStyle: () => b, build: () => null }; return b; },
    newTextStyle: () => { const s = { setForegroundColor: () => s, setBold: () => s, build: () => null }; return s; } },
  LockService: { getScriptLock: () => ({ tryLock: () => true, waitLock() {}, releaseLock() {} }) },
  CacheService: { getScriptCache: () => ({ get: () => null, put() {} }) },
  PropertiesService: { getScriptProperties: () => ({ getProperty: () => null, setProperty() {} }) },
  Session: { getScriptTimeZone: () => 'Asia/Seoul' },
  Utilities: { formatDate: (d, z, f) => f.replace('yyyy', d.getFullYear()).replace('MM', pad(d.getMonth() + 1)).replace('dd', pad(d.getDate())).replace('HH', pad(d.getHours())).replace('mm', pad(d.getMinutes())).replace('ss', pad(d.getSeconds())) }
};
vm.createContext(bp); vm.runInContext(read('09_clasp/iws/부서탭.js'), bp); vm.runInContext(read('09_clasp/iws/부서색.js'), bp);
bp.deptRich_ = () => null;                                // '함께 작업' 글자색은 시험하지 않음
const D = bp.DEPT;

const HEAD = {
  '판금': ['No', '차량번호', 'RO번호', '함께 작업', '모델명', '컬러', '담당SA', '체류일', '입고일시', '출고일', '현재위치', '작업자 (입력)', '진행현황 (DMS)', '상세 (DMS)', '추가작업 (입력)', '작업내용', 'SA 전달사항', '도장상태', 'F/L'],
  '도장': ['순서 (입력)', '차량번호', 'RO번호', '함께 작업', '차종', '컬러', '작업상태 (입력)', 'SP (입력)', '도장작업자 (입력)', '입고일시', '출고', '현재위치', '판금 진행', '작업내용', 'SA 전달사항', '특이사항 (입력)', '담당SA']
};
HEAD.IR = HEAD['판금'];
function oldTab(k) {
  const sh = sheets[k] = new Sheet(k, HEAD[k].length);
  sh.v[0] = [k]; sh.v[1] = []; sh.v[2] = ['', '', '노란 칸을 적으면 저장됩니다.']; sh.v[3] = HEAD[k].slice();
  if (k !== '도장') { sh.v[1][15] = '바로 새로고침하려면 오른쪽 칸 체크 →'; sh.v[1][17] = false; } else sh.v[1][10] = false;
  return sh;
}
const head = k => sheets[k].v[3];
const car = (ro, plate, inTs) => ({ ro, plate, inTs, inAt: inTs, body: '', irFlag: false, done: false, work: '', saLine: 'SA글', extra: '', model: '', color: '', sa: '', stay: 1, out: '', loc: '', prog: '', det: '', fl: false });
const dataOf = cars => ({ cars, act: {}, paintByRo: {}, csByRo: Object.fromEntries(cars.map(c => [c.ro, c])), inTs: {}, today: {}, paint: [] });
const A = car('RO001', '11가1111', '2026-11-01'), B = car('RO002', '22나2222', '2026-11-02');
const write = (cars, k = '판금') => bp.deptWrite_(sheets[k], D.TABS[k], bp.deptBodyRows_(dataOf(cars), k === 'IR' ? 'ir' : 'body'), bp.deptNoteStore_(book));
const noteCol = k => D.TABS[k].note.col - 1;
const tabNote = (k, ro) => { const r = sheets[k].v.slice(4).find(x => x && x[2] === ro); return r ? r[noteCol(k)] : undefined; };
const rowOf = (k, ro) => sheets[k].v.findIndex((x, i) => i >= 4 && x && x[2] === ro) + 1;
const stored = (ro, dept) => bp.deptNoteGet_(bp.deptNoteStore_(book), ro, dept);
// 사람이 칸에 적는 것 (late: 입력 저장이 실행되기 전에 벌어지는 일)
function type(k, ro, value, col = D.TABS[k].note.col, late) {
  const sh = sheets[k], r = rowOf(k, ro);
  sh.v[r - 1][col - 1] = value;
  let vals = [[value]];
  const range = { getSheet: () => sh, getRow: () => r, getColumn: () => col, getNumRows: () => 1, getNumColumns: () => 1, getValues: () => vals, getValue: () => value };
  const lock = bp.LockService.getScriptLock;
  if (late) bp.LockService.getScriptLock = () => ({ waitLock: () => { bp.LockService.getScriptLock = lock; late(); }, tryLock: () => true, releaseLock() {} });
  bp.deptOnEdit({ range, source: book });
}

let t = 0; const ok = (name, fn) => { fn(); t++; console.log('ok', name); };
ok('칸 구성: 입력 칸·새로고침 칸 번호', () => {
  assert.deepStrictEqual([D.TABS['판금'].cols, D.TABS['판금'].refresh, D.TABS.IR.refresh, D.TABS['도장'].cols, D.TABS['도장'].refresh], [20, 19, 19, 18, 11]);
  assert.strictEqual(bp.deptBodyRows_(dataOf([A]), 'body')[0].length, 20);
  const p = dataOf([A]); p.paint = [{ ro: 'RO001', state: '도장중', booth: 1, out: '2099-01-01', note: '특이', sp: '', plate: '', color: '', work: '', model: '' }];
  const row = bp.deptPaintRows_(p)[0];
  assert.deepStrictEqual([row.length, row[15], row[16]], [18, '', '특이']);
});
ok('옛 탭에 SA 전달사항 오른쪽으로 칸을 한 번 넣음', () => {
  ['판금', 'IR', '도장'].forEach(k => { oldTab(k); assert.strictEqual(bp.deptEnsureNoteCol_(sheets[k], D.TABS[k]), true); });
  assert.deepStrictEqual(head('판금').slice(16), ['SA 전달사항', '판금 전달사항 (입력)', '도장상태', 'F/L']);
  assert.deepStrictEqual(head('IR').slice(16), ['SA 전달사항', 'IR 전달사항 (입력)', '도장상태', 'F/L']);
  assert.deepStrictEqual(head('도장').slice(14), ['SA 전달사항', '도장 전달사항 (입력)', '특이사항 (입력)', '담당SA']);
  assert.deepStrictEqual([sheets['판금'].v[1][17], sheets['판금'].v[1][15], sheets['판금'].v[1][18]], ['바로 새로고침하려면 오른쪽 칸 체크 →', '', false]);
  assert.strictEqual(sheets['도장'].v[1][10], false);
  const snap = JSON.stringify(sheets['판금'].v);
  assert.strictEqual(bp.deptEnsureNoteCol_(sheets['판금'], D.TABS['판금']), true);
  assert.strictEqual(JSON.stringify(sheets['판금'].v), snap); assert.strictEqual(sheets['판금'].maxC, 20);
});
ok('넣다 만 칸은 마저 꾸미고, 구성이 다르면 손대지 않음', () => {
  sheets['판금'].v[3][17] = ''; assert.strictEqual(bp.deptEnsureNoteCol_(sheets['판금'], D.TABS['판금']), true);
  assert.strictEqual(sheets['판금'].maxC, 20); assert.strictEqual(head('판금')[17], '판금 전달사항 (입력)');
  const x = new Sheet('X', 19); x.v[3] = HEAD['판금'].slice(); x.v[3][16] = '다른칸';
  assert.strictEqual(bp.deptEnsureNoteCol_(x, D.TABS['판금']), false); assert.strictEqual(x.maxC, 19);
});
ok('입력하면 보관 탭(숨김)에 저장하고 어느 차인지 알려 줌', () => {
  write([A, B]); type('판금', 'RO002', '휀더 부품 대기');
  assert.strictEqual(stored('RO002', '판금'), '휀더 부품 대기'); assert.strictEqual(stored('RO001', '판금'), '');
  assert(sheets['부서전달'].hidden && sheets['부서전달기록'].hidden);
  assert(toasts.pop().includes('22나2222 판금 전달사항'));
});
ok('새로고침으로 줄이 바뀌어도 글은 같은 차를 따라감, 차가 빠졌다 돌아와도 유지', () => {
  const C = car('RO000', '00다0000', '2026-10-01'); write([C, A, B]);
  assert.strictEqual(tabNote('판금', 'RO002'), '휀더 부품 대기'); assert.strictEqual(tabNote('판금', 'RO000'), '');
  write([A]); assert.strictEqual(sheets['판금'].v[5][noteCol('판금')], '');
  write([A, B]); assert.strictEqual(tabNote('판금', 'RO002'), '휀더 부품 대기');
});
ok('저장 전에 새로고침이 먼저 돌아도 적은 글을 챙김', () => {
  sheets['판금'].v[rowOf('판금', 'RO001') - 1][noteCol('판금')] = '=저장 전 글';
  write([B]);                                             // A 가 목록에서 빠지는 새로고침
  assert.strictEqual(stored('RO001', '판금'), '=저장 전 글');
  write([A, B]); assert.strictEqual(tabNote('판금', 'RO001'), '=저장 전 글');
});
ok('저장이 늦게 실행돼 그사이 줄이 옮겨져도 다른 차에 저장하지 않음', () => {
  const C = car('RO000', '00다0000', '2026-10-01');
  type('판금', 'RO001', '새 글', D.TABS['판금'].note.col, () => write([C, A, B]));
  assert.strictEqual(stored('RO001', '판금'), '새 글'); assert.strictEqual(stored('RO000', '판금'), '');
  assert.strictEqual(stored('RO002', '판금'), '휀더 부품 대기'); assert.strictEqual(tabNote('판금', 'RO001'), '새 글');
});
ok('지우면 보관 글도 지워지고 기록에 이전 내용이 남음', () => {
  type('판금', 'RO002', ''); assert.strictEqual(stored('RO002', '판금'), '');
  const last = sheets['부서전달기록'].v.filter(Boolean).pop();
  assert.deepStrictEqual(last.slice(1, 7), ['RO002', '22나2222', '판금', '휀더 부품 대기', '', '입력']);
  write([A, B]); assert.strictEqual(tabNote('판금', 'RO002'), '');
});
ok('빈칸은 새로고침이 저장하지 않음 (칸이 비어도 보관 글 유지)', () => {
  sheets['판금'].v.slice(4).forEach(r => r && (r[noteCol('판금')] = ''));
  write([A, B]); assert.strictEqual(tabNote('판금', 'RO001'), '새 글');
});
ok('차 순서가 같은 새로고침은 방금 적은 칸을 다시 쓰지 않음', () => {
  const sh = sheets['판금'], r = rowOf('판금', 'RO002'), k = noteCol('판금'), real = bp.deptNoteFill_;
  bp.deptNoteFill_ = (...a) => { real(...a); sh.v[r - 1][k] = '읽은 뒤에 적은 글'; };   // 읽기와 쓰기 사이에 입력
  write([Object.assign({}, A, { prog: '판금' }), B]);
  bp.deptNoteFill_ = real;
  assert.strictEqual(tabNote('판금', 'RO002'), '읽은 뒤에 적은 글');
  assert.strictEqual(sh.v.slice(4).find(x => x[2] === 'RO001')[12], '판금', '다른 칸은 갱신됨');
  type('판금', 'RO002', '');
});
ok('그사이 표가 새로 써져 칸의 글이 다르면 저장했다고 하지 않고 알려 줌', () => {
  const k = noteCol('판금');
  type('판금', 'RO001', '덮일 글', k + 1, () => { sheets['판금'].v[rowOf('판금', 'RO001') - 1][k] = '새 글'; });
  assert(toasts.pop().startsWith('저장 안 됨')); assert.strictEqual(stored('RO001', '판금'), '새 글');
});
ok('부서마다 따로: IR 입력은 판금 글에 영향 없음, 같은 RO 는 보관 탭 한 줄', () => {
  write([A, B].map(c => Object.assign({}, c, { irFlag: true })), 'IR'); type('IR', 'RO001', 'IR 글');
  assert.deepStrictEqual([stored('RO001', 'IR'), stored('RO001', '판금')], ['IR 글', '새 글']);
  assert.strictEqual(sheets['부서전달'].v.filter(r => r && r[0] === 'RO001').length, 1);
});
ok('도장 탭: 전달사항은 보관 탭, 특이사항은 예전처럼 도장부 시트 K', () => {
  const p = sheets['도장부 시트'] = new Sheet('도장부 시트'); p.v[3] = ['', 'RO001'];
  sheets['도장'].v[4] = []; sheets['도장'].v[4][1] = '11가1111'; sheets['도장'].v[4][2] = 'RO001';
  type('도장', 'RO001', '도장 글', 16); type('도장', 'RO001', '특이 글', 17);
  assert.deepStrictEqual([stored('RO001', '도장'), p.v[3][10]], ['도장 글', '특이 글']);
});
ok('칸 구성이 옛것이면 저장하지 않음', () => {
  const sh = oldTab('도장'); sh.v[4] = []; sh.v[4][2] = 'RO001';
  const before = sheets['도장부 시트'].v[3][10]; type('도장', 'RO001', '옛 칸 글', 16);
  assert(toasts.pop().startsWith('저장 안 됨')); assert.strictEqual(sheets['도장부 시트'].v[3][10], before);
  assert.strictEqual(stored('RO001', '도장'), '도장 글');
});
ok('SA 스크립트가 보관 탭을 읽어 RO 별로 보여 줌, 못 읽으면 지난 값', () => {
  const sa = { console, Logger: bp.Logger, SpreadsheetApp: { openById: () => book } };
  vm.createContext(sa); vm.runInContext(read('10_SA통합입고리스트/apps_script/Code.js'), sa);
  const notes = sa.readBpNotes_();
  assert.strictEqual(sa.noteText_(notes, {}, 'RO001', '판금 전달사항'), '새 글');
  assert.strictEqual(sa.noteText_(notes, {}, 'RO001', 'IR 전달사항'), 'IR 글');
  assert.strictEqual(sa.noteText_(notes, { '도장 전달사항': '옛값' }, 'RO999', '도장 전달사항'), '', '보관 글이 없으면 빈칸');
  assert.strictEqual(sa.noteText_(null, { '도장 전달사항': '=옛값' }, 'RO001', '도장 전달사항'), "'=옛값");
  const i = sa.COLS.indexOf('고객합의·전달사항');
  assert.deepStrictEqual(Array.from(sa.COLS.slice(i + 1, i + 4)), ['판금 전달사항', '도장 전달사항', 'IR 전달사항']);
  sheets['부서전달'].v[0][2] = '바뀐 머리글'; assert.throws(() => sa.readBpNotes_()); assert.strictEqual(sa.readBp_().notes, null);
  assert.throws(() => bp.deptNoteStore_(book));
});
console.log(`\n${t}개 통과`);
