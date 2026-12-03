// 가짜 시트로 SA 스크립트(Code.js + IWS연동.js)를 돌려 보는 시험.  실행: node sheet_test.js
// 실제 구글 시트에는 접속하지 않습니다.
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const root = path.join(__dirname, '..', '..');
const code = ['Code.js', 'IWS연동.js', 'IWS작업자.js', 'IWS작업내용.js', '턴오버.js', '카톡.js', '부서색.js'].map(f => fs.readFileSync(path.join(process.env.SA_DIR || path.join(root, '10_SA통합입고리스트', 'apps_script'), f), 'utf8')).join('\n;\n');

function chain(base) {
  const p = new Proxy(base, { get: (t, k) => (k in t ? t[k] : (typeof k === 'string' ? () => p : undefined)) });
  return p;
}
class Sheet {
  constructor(name) { this.name = name; this.v = []; this.maxR = 1000; this.maxC = 60; return chain(this); }   // 서식 함수는 아무것도 안 함
  getName() { return this.name; }
  getLastRow() { for (let r = this.v.length; r > 0; r--) if ((this.v[r - 1] || []).some(x => x !== '' && x !== undefined)) return r; return 0; }
  getLastColumn() { let m = 0; this.v.forEach(r => (r || []).forEach((x, i) => { if (x !== '' && x !== undefined) m = Math.max(m, i + 1); })); return m; }
  getMaxRows() { return this.maxR; } getMaxColumns() { return this.maxC; }
  insertRowsAfter(a, n) { this.maxR += n; if (this.v.length > a) this.v.splice(a, 0, ...Array.from({ length: n }, () => [])); } insertColumnsAfter(a, n) { this.maxC += n; } deleteColumns(a, n) { this.maxC -= n; this.v.forEach(r => r && r.splice(a - 1, n)); }
  deleteColumn(a) { this.deleteColumns(a, 1); }
  getConditionalFormatRules() { return []; } getBandings() { return []; }
  getRange(r, c, n, m) {
    if (typeof r === 'string') return chain({});
    n = n === undefined ? 1 : n; m = m === undefined ? 1 : m;
    assert(r >= 1 && c >= 1 && n >= 1 && m >= 1, `bad range ${this.name} ${r},${c},${n},${m}`);
    assert(r + n - 1 <= this.maxR && c + m - 1 <= this.maxC, `out of grid ${this.name} ${r},${c},${n},${m}`);
    const sh = this;
    const get = () => Array.from({ length: n }, (_, i) => Array.from({ length: m }, (_, j) => { const x = (sh.v[r - 1 + i] || [])[c - 1 + j]; return x === undefined ? '' : x; }));
    const put = (i, j, x) => { (sh.v[r - 1 + i] = sh.v[r - 1 + i] || [])[c - 1 + j] = x; };
    const o = chain({
      getValues: get, getDisplayValues: () => get().map(a => a.map(x => x === true ? 'TRUE' : x === false ? 'FALSE' : String(x))),
      getValue: () => get()[0][0], getDisplayValue: () => String(get()[0][0]),
      getBackgrounds: () => get().map(a => a.map(() => '#ffffff')), getFontColors: () => get().map(a => a.map(() => '#000000')),
      getFormulas: () => get().map(a => a.map(x => String(x).startsWith('=') ? String(x) : '')), getFormula: () => { const x = String(get()[0][0]); return x.startsWith('=') ? x : ''; },
      setValues: vals => { assert.strictEqual(vals.length, n, 'rows ' + sh.name); vals.forEach((a, i) => { assert.strictEqual(a.length, m, 'cols ' + sh.name); a.forEach((x, j) => put(i, j, x)); }); return o; },
      setValue: x => { for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) put(i, j, x); return o; },
      setFormula: f => { put(0, 0, f); return o; },
      clearContent: () => { for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) if (sh.v[r - 1 + i]) sh.v[r - 1 + i][c - 1 + j] = ''; return o; },
      getMergedRanges: () => [], getRow: () => r, getColumn: () => c,
      merge: () => { assert(!(c <= 2 && c + m - 1 > 2 && /통합목록|장성환|장용천|이승윤|양영준/.test(sh.name)), `고정 칸(A·B)에 걸친 합치기 ${sh.name} ${r},${c},${n},${m}`); return o; }
    });
    return o;
  }
}
const sheets = {};
const ss = chain({ getSheetByName: n => sheets[n] || null, insertSheet: n => (sheets[n] = new Sheet(n)), getSheets: () => Object.values(sheets), deleteSheet: s => delete sheets[s.name], setSpreadsheetTimeZone() {} });
const props = {};
const other = { cs: new Sheet('Car Stock통합'), intake: new Sheet('사고 입고리스트'), dms: new Sheet('DMS작업'), note: new Sheet('부서전달') };
other.cs.v[12] = ['차량번호', 'RO번호', '판금작업자', '도장작업자', '작업진행현황', '작업상세진행현황', '추가작업/BODY'];
const rule = chain({}); rule.build = () => ({});
const pad = n => String(n).padStart(2, '0');
const ctx = {
  console, Logger: { log: m => console.log('  [log]', m) },
  SpreadsheetApp: chain({ getActive: () => ss, flush() {}, openById: () => ({ getSheetByName: n => n === 'Car Stock통합' ? other.cs : n === '사고 입고리스트' ? other.intake : n === 'DMS작업' ? other.dms : n === '부서전달' ? other.note : null }), newDataValidation: () => rule, newConditionalFormatRule: () => rule, WrapStrategy: {}, BorderStyle: {}, BandingTheme: {} }),
  PropertiesService: { getScriptProperties: () => ({ getProperty: k => props[k] || null, setProperty: (k, v) => { props[k] = v; } }) },
  LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
  Utilities: { formatDate: (d, z, f) => f.replace('yyyy', d.getFullYear()).replace('MM', pad(d.getMonth() + 1)).replace('dd', pad(d.getDate())).replace('HH', pad(d.getHours())).replace('mm', pad(d.getMinutes())), computeDigest: () => [1, 2, 3, 4, 5, 6], DigestAlgorithm: {}, Charset: {} }
};
vm.createContext(ctx); vm.runInContext(code, ctx);

const COLS = ctx.COLS, DMS = ctx.DMS_COLS;
const now = new Date(), day = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
ss.insertSheet('DMS_RO').v = [DMS.slice()];
ss.insertSheet('설정').v = ctx.SET_ROWS.slice(0, 7).map(r => r.slice()); // 옛 설정 탭: 'IWS 수신' 줄 없음
function dms(ro, plate) { const o = { 'RO번호': ro, '차량번호': plate, '담당SA': '장성환', '서비스타입': '사고수리', 'RO상태': '정비시작', '차량접수일시': day + ' 09:00', '모델': '520i', '시리즈': '5' }; sheets.DMS_RO.v.push(DMS.map(c => o[c] || '')); }
dms('RO001', '11가1111'); dms('RO002', '22나2222'); dms('RO003', '33다3333');
// 옛 칸 구성(차종·위치 칸 없음)의 통합목록에 SA가 적어 둔 값
// (11/30) 없앤 칸(진행상황·초기견적·SA메모)이 '렌트' 뒤에 남아 있는 상태에서 시작
const GONE = ['진행상황', '초기견적(10만)', 'SA메모'];
// (12/02) 옛 시트에는 '렌트' 칸이 있었음 (지금은 '일반/리콜 관련 작업내용' 칸 — 같은 자리)
const OLD = COLS.filter(c => !['차종코드', '차량위치', '작업위치'].includes(c)).map(c => c === ctx.GEN_COL ? '렌트' : c);
OLD.splice(OLD.indexOf('렌트') + 1, 0, ...GONE);
const main = ss.insertSheet('통합목록'); main.v[0] = [ctx.TOP_TITLE];
main.v[7] = OLD.slice();
const oldRow = (o) => OLD.map(c => o[c] === undefined ? '' : o[c]);
main.v[8] = oldRow({ 'RO번호': 'RO001', '차량번호': '11가1111', '컬러코드': 'SA색', 'F/L': true, '렌트': '렌트(11/26~)' });
// 다른 목록 탭·구역 탭·기록 탭에도 옛 칸이 있음
ss.insertSheet('작업중').v = [OLD.slice()];
ss.insertSheet('완료차량').v = [OLD.slice()];
ss.insertSheet('기록').v = [['기록일'].concat(OLD), ['2026-11-29'].concat(oldRow({ 'RO번호': 'RO001', '가정산·인보이스': '가정산 -' }))];
main.v[9] = oldRow({ 'RO번호': 'RO002', '차량번호': '22나2222' });

const rows = [
  { ro: 'RO001', plate: '11가1111', body: 'G30', model: '5A1', color: '300', park: '6F-P1', work: '4F B07 홍길동' },
  { ro: 'RO999', plate: '22나2222', body: 'F60', model: '3A1', color: '=A96', park: '3F-W3-M44', work: '' }   // RO 다르고 차량번호만 같음
];
for (let i = 0; i < 10; i++) rows.push({ ro: 'ROX' + i, plate: '99하000' + i, body: 'G01', color: '416', park: '1F-P1', work: '' });

let t = 0; const ok = (name, fn) => { fn(); t++; console.log('ok', name); };
const col = (sh, H, name) => sheets[sh].v[H - 1].indexOf(name);
const cell = (sh, H, ro, name) => { const iRo = col(sh, H, 'RO번호'); const r = sheets[sh].v.slice(H).find(x => x && x[iRo] === ro); return r ? r[col(sh, H, name)] : undefined; };

ok('IWS 탭이 없어도 refresh 가 돈다 + SA가 적은 값 보존', () => {
  ctx.refresh();
  assert.strictEqual(sheets['통합목록'].v[9].join('|'), COLS.join('|'));
  assert.strictEqual(cell('통합목록', 10, 'RO001', '컬러코드'), 'SA색');
  assert.strictEqual(cell('통합목록', 10, 'RO001', 'F/L'), true);
  assert.strictEqual(cell('통합목록', 10, 'RO001', '차량위치'), '');
});
ok("(12/02) 옛 '렌트' 칸 → '일반/리콜 관련 작업내용' 칸: 같은 자리, 옛 DMS 렌트 값은 새 칸으로 넘어가지 않고 비워짐", () => {
  const G = ctx.GEN_COL; assert.strictEqual(G, '일반/리콜 관련 작업내용');
  assert(!COLS.includes('렌트'));
  assert.strictEqual(COLS.indexOf(G), COLS.indexOf('면책금') + 1, '보험 묶음 맨 끝, 판금작업자 바로 앞');
  assert.strictEqual(COLS[COLS.indexOf(G) + 1], '판금작업자');
  assert.strictEqual(cell('통합목록', 10, 'RO001', G), '');
  assert(!sheets['통합목록'].v[9].includes('렌트'));
});
ok('(12/02) 일반/리콜 칸: DMS 노트의견에 렌트가 있어도 안 채우고, SA가 적은 글은 10분 갱신에 안 덮이고 완료차량으로 가도 따라감', () => {
  const G = ctx.GEN_COL, iN = DMS.indexOf('노트의견');
  sheets.DMS_RO.v.find(r => r[0] === 'RO003')[iN] = 'DB자차 26-1234567 / 면책금 20 / 렌트(11/26~)';
  const m = sheets['통합목록'].v;
  m.find(r => r && r[COLS.indexOf('RO번호')] === 'RO001')[COLS.indexOf(G)] = '리콜 2건 + 일반정비 오일교환';
  ctx.refresh(); ctx.refresh();
  assert.strictEqual(cell('통합목록', 10, 'RO001', G), '리콜 2건 + 일반정비 오일교환');
  assert.strictEqual(cell('통합목록', 10, 'RO003', G), '', 'DMS 렌트 값으로 채우지 않음');
  assert.strictEqual(cell('통합목록', 10, 'RO003', '면책금'), '20', '보험 칸은 그대로 DMS로 채움');
  assert.strictEqual(cell('장성환', 10, 'RO001', G), '리콜 2건 + 일반정비 오일교환', '담당SA 탭에도 보임');
  // 담당SA 탭에서 적으면 통합목록으로 옮겨짐 (노란 칸 + 일반/리콜 칸만)
  const sa = sheets['장성환'], gi = COLS.indexOf(G), ri = sa.v.slice(10).findIndex(r => r && r[COLS.indexOf('RO번호')] === 'RO002');
  assert(ri >= 0, '담당SA 탭에 RO002 줄이 있어야 함');
  {
    sa.v[10 + ri][gi] = 'SA탭에서 적음';
    ctx.onEdit({ source: ss, range: { getSheet: () => sa, getRow: () => 11 + ri, getColumn: () => gi + 1, getNumRows: () => 1, getNumColumns: () => 1, getValues: () => [['SA탭에서 적음']] } });
    assert.strictEqual(cell('통합목록', 10, 'RO002', G), 'SA탭에서 적음');
    sa.v[10 + ri][COLS.indexOf('작업완료')] = true;
    ctx.onEdit({ source: ss, range: { getSheet: () => sa, getRow: () => 11 + ri, getColumn: () => COLS.indexOf('작업완료') + 1, getNumRows: () => 1, getNumColumns: () => 1, getValues: () => [[true]] } });
    assert.strictEqual(cell('통합목록', 10, 'RO002', '작업완료'), false, '다른 칸은 옮기지 않음');
  }
  // 숫자·날짜로 읽혀도 글자로 보존, 앞뒤 공백 제거
  assert.strictEqual(ctx.keepText_(12), '12'); assert.strictEqual(ctx.keepText_(null), ''); assert.strictEqual(ctx.keepText_('  가 나 '), '가 나');
  m.find(r => r && r[COLS.indexOf('RO번호')] === 'RO001')[COLS.indexOf(G)] = '';
  ctx.refresh();
  assert.strictEqual(cell('통합목록', 10, 'RO001', G), '', 'SA가 지우면 지워짐');
  m.find(r => r && r[COLS.indexOf('RO번호')] === 'RO001')[COLS.indexOf(G)] = '리콜 2건 + 일반정비 오일교환';
  ctx.refresh();
});
ok("기록 탭: 옛 '렌트' 칸과 지난 값은 그대로 남고, 새 칸은 맨 뒤에 붙음", () => {
  const keep = sheets['기록'];
  const log = ss.insertSheet('기록'); log.v = [['기록일'].concat(COLS.map(c => c === ctx.GEN_COL ? '렌트' : c)), ['2026-11-29'].concat(COLS.map(c => c === ctx.GEN_COL ? '렌트(11/26~)' : c === 'RO번호' ? 'ROold' : ''))];
  ctx.dailySnapshot();
  const h = log.v[0], iOld = h.indexOf('렌트'), iNew = h.indexOf(ctx.GEN_COL);
  assert(iOld > 0 && iNew === h.length - 1, h.join(','));
  assert.strictEqual(log.v[1][iOld], '렌트(11/26~)');
  assert.strictEqual(cell('기록', 1, 'RO001', ctx.GEN_COL), '리콜 2건 + 일반정비 오일교환');
  sheets['기록'] = keep;
});
ok("입고일시 = DMS 차량접수일시(월-일 시:분), 옛 '입고일' 칸은 이름만 바뀜", () => {
  const md = `${pad(now.getMonth() + 1)}-${pad(now.getDate())} 09:00`;
  assert.strictEqual(cell('통합목록', 10, 'RO001', '입고일시'), md);
  assert(!COLS.includes('입고일'));
  const keep = sheets['기록'];
  const log = ss.insertSheet('기록'); log.v = [['기록일'].concat(COLS.map(c => c === '입고일시' ? '입고일' : c))];
  ctx.dailySnapshot();
  assert.strictEqual(log.v[0].join('|'), ['기록일'].concat(COLS).join('|'), '새 칸이 뒤에 또 붙지 않음');
  assert.strictEqual(cell('기록', 1, 'RO001', '입고일시'), md);
  sheets['기록'] = keep;
  const hidden = [], head = COLS.map(c => c === '입고일시' ? '입고일' : c);
  ctx.moveHidden_({ getName: () => '완료차량', getLastColumn: () => head.length, getMaxColumns: () => head.length, getLastRow: () => 1,
    getRange: () => ({ getDisplayValues: () => [head] }), isColumnHiddenByUser: i => head[i - 1] === '입고일', showColumns() {}, hideColumns: i => hidden.push(i) });
  assert.deepStrictEqual(hidden, [COLS.indexOf('입고일시') + 1]);
});
ok('없앤 칸은 모든 탭에서 칸째 지워지고, 기록 탭의 옛 값은 제 칸을 따라감', () => {
  assert(GONE.every(c => !COLS.includes(c)));
  for (const [name, H] of [['통합목록', 10], ['완료차량', 1], ['장성환', 10], ['F/L 차량', 1], ['작업중', 1], ['기록', 1]]) {
    const head = sheets[name].v[H - 1] || [];
    assert(GONE.every(c => !head.includes(c)), name + ' ' + head.join(','));
  }
  assert.strictEqual(cell('기록', 1, 'RO001', '가정산·인보이스'), '가정산 -');
  const before = sheets['기록'].v[0].join('|');
  ctx.dropRemovedCols_();
  assert.strictEqual(sheets['기록'].v[0].join('|'), before, '두 번 돌려도 더 지우지 않음');
});
ok('너무 적게 오면 거부', () => assert.strictEqual(ctx.iwsUpload_(rows.slice(0, 3), false).error, 'too_few'));
ok('업로드: 네 칸 반영, SA 컬러 유지, 빈 컬러만 채움', () => {
  const r = ctx.iwsUpload_(rows, false); assert(r.ok, JSON.stringify(r));
  assert.strictEqual(cell('통합목록', 10, 'RO001', '차종코드'), 'G30');
  assert.strictEqual(cell('통합목록', 10, 'RO001', '차량위치'), '6F-P1');
  assert.strictEqual(cell('통합목록', 10, 'RO001', '작업위치'), '4F B07 홍길동');
  assert.strictEqual(cell('통합목록', 10, 'RO001', '컬러코드'), 'SA색');
  assert.strictEqual(cell('통합목록', 10, 'RO002', '컬러코드'), 'A96', '수식 기호 제거');
  assert.strictEqual(cell('통합목록', 10, 'RO002', '차량위치'), '3F-W3-M44', '차량번호로 짝');
  assert.strictEqual(cell('통합목록', 10, 'RO003', '차종코드'), '');
  assert.strictEqual(cell('장성환', 10, 'RO001', '차량위치'), '6F-P1', '담당SA 탭');
  assert(sheets['설정'].v.some(x => x[0] === '마지막 IWS 수신' && x[1]), '설정 줄 추가');
  assert.strictEqual(sheets['설정'].v[4][0], '마지막 갱신', 'B5 위치 유지');
});
ok('refresh 후에도 값 유지', () => {
  ctx.refresh();
  assert.strictEqual(cell('통합목록', 10, 'RO001', '차량위치'), '6F-P1');
  assert.strictEqual(cell('통합목록', 10, 'RO002', '컬러코드'), 'A96');
  assert.strictEqual(cell('통합목록', 10, 'RO001', '컬러코드'), 'SA색');
});
ok('재고에서 빠지면 위치만 비우고 차종·컬러는 남김', () => {
  ctx.iwsUpload_(rows, false);
  const r = ctx.iwsUpload_(rows.slice(1), false); assert(r.ok && r.cleared);
  assert.strictEqual(cell('통합목록', 10, 'RO001', '차량위치'), '');
  assert.strictEqual(cell('통합목록', 10, 'RO001', '작업위치'), '');
  assert.strictEqual(cell('통합목록', 10, 'RO001', '차종코드'), 'G30');
});
ok('partial 목록이면 지우지 않음', () => {
  ctx.iwsUpload_(rows, false);
  const r = ctx.iwsUpload_(rows.slice(1), true); assert(r.ok && !r.cleared);
  assert.strictEqual(cell('통합목록', 10, 'RO001', '차량위치'), '6F-P1');
});
ok('크게 줄면 지우지 않음', () => {
  ctx.iwsUpload_(rows, false);
  for (let i = 0; i < 20; i++) rows.push({ ro: 'ROY' + i, plate: '88하00' + (10 + i), park: '1F-P1' });
  ctx.iwsUpload_(rows, false);
  const r = ctx.iwsUpload_(rows.slice(1, 13), false); assert(r.ok && !r.cleared);
  assert.strictEqual(cell('통합목록', 10, 'RO001', '차량위치'), '6F-P1');
});
ok('24시간 넘게 수신이 없으면 refresh 가 위치를 비움', () => {
  sheets['설정'].v.find(x => x[0] === '마지막 IWS 수신')[1] = '2020-01-01 00:00';
  ctx.refresh();
  assert.strictEqual(cell('통합목록', 10, 'RO001', '차량위치'), '');
  assert.strictEqual(cell('통합목록', 10, 'RO001', '차종코드'), 'G30');
});
ok("IWS의 'NA' 컬러는 빈칸, 시트에 들어간 'NA'도 지움", () => {
  const main2 = sheets['통합목록'], iC = col('통합목록', 10, '컬러코드'), iR = col('통합목록', 10, 'RO번호');
  main2.v.slice(10).find(x => x && x[iR] === 'RO003')[iC] = 'NA';
  ctx.iwsUpload_(rows.concat([{ ro: 'RO003', plate: '33다3333', color: 'NA', park: '1F-P1' }]), false);
  ctx.refresh();
  assert.strictEqual(cell('통합목록', 10, 'RO003', '컬러코드'), '');
});
ok('토큰 없는 요청 거부', () => {
  ctx.ContentService = { createTextOutput: s => ({ setMimeType: () => s }), MimeType: {} };
  props.TOKEN = 'x';
  assert(ctx.doPost({ postData: { contents: JSON.stringify({ token: 'y', action: 'iws_upload', rows }) } }).includes('token'));
});
/* ---- 작업자 자동 변경 (IWS작업자.js) ---- */
const stamp = m => { const d = new Date(Date.now() - m * 60000); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`; };
function setDms(list, age = 1) { other.dms.v.length = 0; other.dms.v.push(['RO번호', '차량번호', '부서', '작업자', '상태', '작업명', '시작', '종료', '갱신시각', '베이']); list.forEach((x, i) => other.dms.v.push([x[0], '', x[1], x[2], x[3] || '작업중', '', '', '', i === 0 ? stamp(age) : '', ''])); }
const plates = { RO001: '11가1111', RO002: '22나2222', RO003: '33다3333' };
const stockRows = (w = {}, extra = {}) => Object.keys(plates).map(ro => Object.assign({ ro, plate: plates[ro], park: '1F-P1', worker: w[ro] || '', jobs: 1 }, extra[ro] || {})).concat(rows.slice(2, 14).map(r => Object.assign({ worker: '', jobs: 1 }, r)));
const plan = (w, extra) => { const r = ctx.iwsUpload_(stockRows(w, extra), false); assert(r.ok, JSON.stringify(r)); return r; };
const tasksOf = r => JSON.parse(JSON.stringify(r.tasks || []));
const logRows = () => sheets['IWS작업자'].v.slice(1).filter(x => x && x[1]);
const setCell = (ro, name, val) => { const iR = col('통합목록', 10, 'RO번호'); sheets['통합목록'].v.slice(10).find(x => x && x[iR] === ro)[col('통합목록', 10, name)] = val; };
sheets['설정'].v.find(x => x[0] === '마지막 IWS 수신')[1] = stamp(0);

ok('판금만 작업중 → 판금 작업자(영문 꼬리 뺌), 설정 줄 생성', () => {
  setDms([['RO001', '판', '신광섭B'], ['RO002', '도', '서재동'], ['RO002', '판', '홍길동', '작업완료']]);
  const r = plan({ RO001: '신수민박도연', RO002: '유종우' });
  assert.deepStrictEqual(tasksOf(r), [{ ro: 'RO001', plate: '11가1111', from: '신수민박도연', to: '신광섭' }, { ro: 'RO002', plate: '22나2222', from: '유종우', to: '서재동' }]);
  assert(sheets['설정'].v.some(x => x && x[0] === 'IWS 작업자 자동' && x[1] === '켬'));
  assert.strictEqual(logRows().length, 2);
});
ok('IWS에 반영된 것이 확인되면 완료, 다시 안 보냄', () => {
  const r = plan({ RO001: '신광섭', RO002: '서재동' }); assert.deepStrictEqual(tasksOf(r), []);
  assert.deepStrictEqual(logRows().map(x => x[7]), ['완료', '완료']);
});
ok('완료 뒤 사람이 IWS에서 고친 값은 그대로 둠', () => assert.deepStrictEqual(tasksOf(plan({ RO001: '김철수', RO002: '서재동' })), []));
ok('공정이 바뀌면 새 작업자를 보냄', () => {
  setDms([['RO001', '도', '박도연']]);
  assert.deepStrictEqual(tasksOf(plan({ RO001: '김철수' })), [{ ro: 'RO001', plate: '11가1111', from: '김철수', to: '박도연' }]);
});
ok('3번 보내도 안 바뀌면 실패로 두고 멈춤', () => {
  plan({ RO001: '김철수' }); plan({ RO001: '김철수' });
  assert.deepStrictEqual(tasksOf(plan({ RO001: '김철수' })), []);
  assert.strictEqual(logRows().filter(x => x[1] === 'RO001').pop()[7], '실패');
});
ok('보낸 뒤 사람이 다른 값으로 고치면 다시 쓰지 않음', () => {
  setDms([['RO002', '판', '최진일']]);
  assert.strictEqual(tasksOf(plan({ RO002: '가나' })).length, 1);
  assert.deepStrictEqual(tasksOf(plan({ RO002: '박영희' })), []);
  assert.strictEqual(logRows().filter(x => x[1] === 'RO002').pop()[7], '건너뜀');
  assert.deepStrictEqual(tasksOf(plan({ RO002: '박영희' })), []);
});
ok('판금·도장 동시, IR만 → 안 보냄', () => {
  setDms([['RO001', '판', '신수민'], ['RO001', '도', '박도연'], ['RO002', 'IR', '장유남']]);
  assert.deepStrictEqual(tasksOf(plan({ RO001: '가', RO002: '나' })), []);
});
ok('시트의 공정 작업자 칸이 먼저, 여러 명은 붙이고 10자까지', () => {
  setCell('RO003', '판금작업자', '이준재, 유종우, 김지훈B, 박오영');
  setDms([['RO003', '판', '최진일']]);
  assert.deepStrictEqual(tasksOf(plan({ RO003: '' })), [{ ro: 'RO003', plate: '33다3333', from: '', to: '이준재유종우김지훈' }]);
});
ok('순서만 다른 같은 사람들은 안 바꿈', () => {
  setCell('RO003', '판금작업자', '임형진, 유종우');
  assert.deepStrictEqual(tasksOf(plan({ RO003: '유종우임형진' })), []);
});
ok('DMS 자료가 오래되면 안 보냄', () => { setDms([['RO002', '판', '최진일']], 90); assert.deepStrictEqual(tasksOf(plan({ RO002: '가' })), []); });
ok('IWS에 같은 RO가 두 줄이거나 차량번호가 다르면 안 보냄', () => {
  setDms([['RO001', '판', '최진일'], ['RO002', '판', '최진일']]);
  assert.deepStrictEqual(tasksOf(plan({}, { RO001: { jobs: 2 }, RO002: { plate: '00하0000' } })), []);
});
ok('옛 확장(jobs 없음)·부분 목록에는 작업 목록을 안 줌', () => {
  setDms([['RO002', '판', '최진일']]);
  assert.strictEqual(ctx.iwsUpload_(rows, false).tasks, undefined);
  assert.strictEqual(ctx.iwsUpload_(stockRows(), true).tasks, undefined);
});
ok("설정 '끔'이면 안 보냄", () => {
  sheets['설정'].v.find(x => x && x[0] === 'IWS 작업자 자동')[1] = '끔';
  assert.deepStrictEqual(tasksOf(plan({ RO002: '가' })), []);
});
/* ---- 이번 달 타겟 · 달성 (턴오버.js) ---- */
const month = `${now.getFullYear()}-${pad(now.getMonth() + 1)}`;
const prevD = new Date(now.getFullYear(), now.getMonth() - 1, 1), prevM = `${prevD.getFullYear()}-${pad(prevD.getMonth() + 1)}`;
const M = () => sheets['통합목록'].v;
const tab = (key, i) => { const r = sheets['타겟'].v.find(x => x && x[0] === key); return r ? (r[i] === undefined ? '' : r[i]) : undefined; };
const setTop = x => { (M()[8] = M()[8] || [])[2] = x; };
const getTop = () => { const x = (M()[8] || [])[2]; return x === undefined ? '' : x; };
ok('옛 구성(머리글 8행)에서 10행으로 내려가도 SA 입력·차 줄이 남고, 두 번 돌려도 그대로', () => {
  assert.strictEqual(ctx.MAIN_HEAD, 10); assert.strictEqual(ctx.SA_HEAD, 10);
  const s = new Sheet('통합목록'); s.v = [[ctx.TOP_TITLE], ['담당SA'], ['장성환'], [], [], [], [], COLS.slice(), COLS.map(c => c === 'RO번호' ? 'RO777' : c === '컬러코드' ? '지킴' : '')];
  const keep = sheets['통합목록']; sheets['통합목록'] = s;
  ctx.migrateTop_(); ctx.migrateTop_();
  assert.strictEqual(s.v[9].join('|'), COLS.join('|'));
  assert.strictEqual(s.v[10][COLS.indexOf('컬러코드')], '지킴');
  assert.strictEqual(s.v.length, 11);
  assert.strictEqual(s.v[2][0], '장성환', '위 현황판은 그대로');
  const map = {}; ctx.readSaInputFrom_('통합목록', map); assert.strictEqual(map.RO777['컬러코드'], '지킴', '머리글을 위 12줄 안에서 찾음');
  sheets['통합목록'] = keep;
});
ok('타겟 줄: 제목·수식이 8~9행에 있고 노란 입력 칸은 건드리지 않음', () => {
  setTop(1000);
  ctx.refresh();
  assert(String(M()[7][0]).includes('타겟'));
  assert.strictEqual(M()[8][0], '보험'); assert(String(M()[8][4]).includes("'타겟'!$C:$C"));
  assert.strictEqual(getTop(), 1000);
  assert.strictEqual(M()[9].join('|'), COLS.join('|'), '머리글은 10행');
  assert(String(sheets['장성환'].v[8][2]).includes("'통합목록'!C9"), '담당SA 탭은 통합목록 타겟을 비춤');
});
ok('위 칸에 적은 타겟이 타겟 탭 이번 달 줄에 남고, 지우면 같이 지워짐', () => {
  assert.strictEqual(tab(month, 1), 1000);
  setTop(1200); ctx.syncTargets_(); assert.strictEqual(tab(month, 1), 1200); assert.strictEqual(getTop(), 1200);
  setTop(''); ctx.syncTargets_(); assert.strictEqual(tab(month, 1), ''); assert.strictEqual(getTop(), '');
});
ok('타겟 탭에서 고치면 위 칸으로, 글자를 적으면 위 칸은 비고 탭 글자는 남음', () => {
  const r = sheets['타겟'].v.find(x => x && x[0] === month);
  r[1] = 1500; ctx.syncTargets_(); assert.strictEqual(getTop(), 1500);
  r[1] = '15억'; ctx.syncTargets_(); assert.strictEqual(getTop(), ''); assert.strictEqual(r[1], '15억');
  r[1] = 1500; ctx.syncTargets_(); assert.strictEqual(getTop(), 1500);
});
ok('맞추는 사이에 사람이 노란 칸을 고치면 덮지 않고, 다음 갱신 때 고친 값이 탭으로', () => {
  const r = sheets['타겟'].v.find(x => x && x[0] === month);
  r[1] = 1600;
  const real = ctx.SpreadsheetApp;
  ctx.SpreadsheetApp = chain({ getActive: () => ss, flush: () => setTop(1700) });
  ctx.syncTargets_();
  ctx.SpreadsheetApp = real;
  assert.strictEqual(getTop(), 1700);
  ctx.syncTargets_(); assert.strictEqual(getTop(), 1700); assert.strictEqual(r[1], 1700);
});
ok('달이 바뀌면 지난달 타겟은 탭에 남고, 새 달에 미리 적은 값이 위 칸으로', () => {
  const t = sheets['타겟'].v;
  t.find(x => x && x[0] === month)[1] = 2222;                  // 새 달(지금 달)에 미리 적어 둔 값
  t.push([prevM, 900]);
  props.target_sync = JSON.stringify({ m: prevM, v: 900 });
  setTop(950);                                                 // 지난달 마지막에 위 칸에서 고친 값
  ctx.syncTargets_();
  assert.strictEqual(tab(prevM, 1), 950);
  assert.strictEqual(getTop(), 2222); assert.strictEqual(tab(month, 1), 2222);
  ctx.syncTargets_(); assert.strictEqual(getTop(), 2222); assert.strictEqual(t.filter(x => x && x[0] === month).length, 1, '달 줄은 하나');
});
ok('제목이 지워져 위를 새로 쓰면 타겟은 타겟 탭에서 되살림', () => {
  M()[0][0] = ''; ctx.refresh();
  assert.strictEqual(getTop(), 2222); assert.strictEqual(tab(month, 1), 2222);
});
const up = (m, ins) => ({ month: m, ins, at: `${m}-28 19:00` });
ok('턴오버 올림: 총계·시각만 쓰고 타겟은 그대로, 다시 올리면 덮어씀', () => {
  let r = ctx.turnoverUpload_([up(prevM, 500), up(month, 800)]); assert(r.ok && r.updated === 2, JSON.stringify(r));
  assert.strictEqual(tab(month, 2), 800); assert.strictEqual(tab(month, 3), `${month}-28 19:00`);
  assert.strictEqual(tab(month, 1), 2222); assert.strictEqual(tab(prevM, 1), 950);
  ctx.turnoverUpload_([up(month, 900)]); assert.strictEqual(tab(month, 2), 900);
  assert.strictEqual(sheets['타겟'].v.filter(x => x && x[0] === month).length, 1);
});
ok('턴오버 올림: 이상한 값은 거부, 값 있던 달이 0 이면 그대로', () => {
  assert.strictEqual(ctx.turnoverUpload_([]).error, 'months');
  assert.strictEqual(ctx.turnoverUpload_([up('2026-13', 1)]).error, 'bad_value');
  assert.strictEqual(ctx.turnoverUpload_([Object.assign(up(month, 1), { ins: '1' })]).error, 'bad_value');
  const r = ctx.turnoverUpload_([up(month, 0)]); assert(r.ok && r.updated === 0); assert.strictEqual(tab(month, 2), 900);
});
ok('웹 앱 turnover_upload 는 토큰이 맞아야 함', () => {
  props.TOKEN = 'x';
  const send = token => ctx.doPost({ postData: { contents: JSON.stringify({ token, action: 'turnover_upload', months: [up(month, 950)] }) } });
  assert(send('y').includes('token')); assert.strictEqual(tab(month, 2), 900);
  assert(send('x').includes('"ok":true')); assert.strictEqual(tab(month, 2), 950);
});
ok('타겟 줄 합치기는 고정 칸(A·B)을 넘지 않음 (통합목록·담당SA 탭 서식)', () => {
  ['통합목록', '장성환'].forEach(n => { ctx.styleTargets_(sheets[n]); ctx.mergeBox_(sheets[n]); });
});
ok('통합목록이 비어 있어도 담당SA 탭에 남은 SA 입력은 살아남', () => {
  const iF = col('장성환', 10, 'F/L'), iR = col('장성환', 10, 'RO번호');
  ctx.refresh();
  sheets['장성환'].v.slice(10).find(x => x && x[iR] === 'RO001')[iF] = true;
  sheets['통합목록'].v.length = 10;
  ctx.refresh();
  assert.strictEqual(cell('통합목록', 10, 'RO001', 'F/L'), true);
});
/* ---- 작업내용 자동 입력 (IWS작업내용.js) ---- */
function setJobs(list, age = 1) { other.dms.v.length = 0; other.dms.v.push(['RO번호', '차량번호', '부서', '작업자', '상태', '작업명', '시작', '종료', '갱신시각', '베이']); list.forEach((x, i) => other.dms.v.push([x[0], '', x[1], '최진일', x[3] || '작업중', x[2], '', '', i === 0 ? stamp(age) : '', ''])); }
const cplan = (contents, extra = {}) => { const rs = stockRows().map(x => Object.assign(x, { contents: contents[x.ro] || '' }, extra[x.ro] || {})); const r = ctx.iwsUpload_(rs, false); assert(r.ok, JSON.stringify(r)); return JSON.parse(JSON.stringify(r.contentTasks || [])); };
const clog = ro => (sheets['IWS작업내용'].v.slice(1).filter(x => x && x[1] === ro).pop() || [])[6];
const cset = v => { const r = sheets['설정'].v.find(x => x && x[0] === 'IWS 작업내용 자동'); if (r) r[1] = v; };
ok('빈칸에 지금 공정의 작업명, 설정 줄 생성', () => {
  setJobs([['RO001', '판', 'Body - 전범퍼 교환 / 번호판 교환'], ['RO001', '도', 'Paint - 전범퍼 도장', '작업완료'], ['RO002', '도', 'Paint - 후범퍼 교환도장']]);
  assert.deepStrictEqual(cplan({}), [{ ro: 'RO001', plate: '11가1111', from: '', to: '전범퍼 교환 / 번호판 교환' }, { ro: 'RO002', plate: '22나2222', from: '', to: '후범퍼 교환도장' }]);
  assert(sheets['설정'].v.some(x => x && x[0] === 'IWS 작업내용 자동' && x[1] === '켬'));
});
ok('반영 확인 → 완료, 다시 안 보냄', () => {
  assert.deepStrictEqual(cplan({ RO001: '전범퍼 교환 / 번호판 교환', RO002: '후범퍼 교환도장' }), []);
  assert.strictEqual(clog('RO001'), '완료');
});
ok('자동으로 넣은 글은 공정이 바뀌면 새 내용으로', () => {
  setJobs([['RO001', '도', 'Paint - 전범퍼 도장'], ['RO001', '판', 'Body - 전범퍼 교환 / 번호판 교환', '작업완료']]);
  assert.deepStrictEqual(cplan({ RO001: '전범퍼 교환 / 번호판 교환' }), [{ ro: 'RO001', plate: '11가1111', from: '전범퍼 교환 / 번호판 교환', to: '전범퍼 도장' }]);
});
ok('사람이 적은 글은 안 건드림', () => { setJobs([['RO003', '판', 'Body - 후범퍼 교환']]); assert.deepStrictEqual(cplan({ RO003: '후방사고' }), []); });
ok('자동 글을 사람이 지우면 같은 내용은 다시 안 넣음', () => {
  setJobs([['RO002', '도', 'Paint - 후범퍼 교환도장']]);
  assert.deepStrictEqual(cplan({}), []);
});
ok('보낸 뒤 사람이 다른 글을 적으면 건너뜀, 계속 빈칸이면 3번 뒤 실패', () => {
  setJobs([['RO003', '판', 'Body - 후범퍼 교환']]);
  assert.strictEqual(cplan({}).length, 1);
  assert.deepStrictEqual(cplan({ RO003: '직접 적음' }), []); assert.strictEqual(clog('RO003'), '건너뜀');
  assert.deepStrictEqual(cplan({}), []);
  setJobs([['RO003', '판', 'Body - 트렁크 교환']]);
  assert.strictEqual(cplan({}).length, 1); assert.strictEqual(cplan({}).length, 1); assert.strictEqual(cplan({}).length, 1);
  assert.deepStrictEqual(cplan({}), []); assert.strictEqual(clog('RO003'), '실패');
});
ok('동시 작업·IR·오래된 DMS·줄 두 개는 안 보냄', () => {
  setJobs([['RO003', '판', 'Body - 가'], ['RO003', '도', 'Paint - 나']]); assert.deepStrictEqual(cplan({}), []);
  setJobs([['RO003', 'IR', '사고정비']]); assert.deepStrictEqual(cplan({}), []);
  setJobs([['RO003', '판', 'Body - 새작업']], 90); assert.deepStrictEqual(cplan({}), []);
  setJobs([['RO003', '판', 'Body - 새작업']]); assert.deepStrictEqual(cplan({}, { RO003: { jobs: 2 } }), []);
});
ok('작업명은 작업중인 줄에서만', () => {
  setJobs([['RO003', '판', 'Body - 끝난 작업', '작업완료'], ['RO003', '판', 'Body - 지금 작업']]);
  assert.deepStrictEqual(cplan({}).map(x => x.to), ['지금 작업']);
});
ok('50자까지: 항목 단위, 첫 항목이 길면 쉼표에서 자름, 번호 가림', () => {
  assert.strictEqual(ctx.iwscText_(['가'.repeat(30), '나'.repeat(30)]), '가'.repeat(30));
  const long = '전범퍼교환, 측면트림(좌)교환, PMA(좌)교환, 사이드브라켓(좌)교환, 헤드램프(좌)교환, 전휀더(좌)교환';
  const s = ctx.iwscText_([long]); assert(s.length <= 50 && long.startsWith(s) && long[s.length] === ',', s);
  assert(!/010-?1234/.test(ctx.iwscText_(['연락 010-1234-5678 후 작업'])));
});
ok("작업내용을 안 보내는 옛 확장에는 목록 없음, 설정 '끔'이면 안 보냄", () => {
  setJobs([['RO003', '판', 'Body - 또다른작업']]);
  assert.strictEqual(ctx.iwsUpload_(stockRows(), false).contentTasks, undefined);
  cset('끔'); assert.deepStrictEqual(cplan({}), []); cset('켬');
});
ok('부서 전달사항: 작업현황 보관 탭의 글이 통합목록·담당SA 탭의 고객합의 옆에 보이고, 지우면 따라 지워짐', () => {
  const i = COLS.indexOf('고객합의·전달사항');
  assert.deepStrictEqual(Array.from(COLS.slice(i + 1, i + 4)), ['판금 전달사항', '도장 전달사항', 'IR 전달사항']);
  other.note.v = [['RO번호', '차량번호', '판금 전달사항', '도장 전달사항', 'IR 전달사항', '수정시각'], ['RO001', '11가1111', '부품 대기', '', '=휠 확인', '']];
  ctx.refresh();
  ['통합목록', '장성환'].forEach(n => {
    assert.strictEqual(cell(n, 10, 'RO001', '판금 전달사항'), '부품 대기', n);
    assert.strictEqual(cell(n, 10, 'RO001', '도장 전달사항'), '', n);
    assert.strictEqual(cell(n, 10, 'RO001', 'IR 전달사항'), "'=휠 확인", n);
    assert.strictEqual(cell(n, 10, 'RO002', '판금 전달사항'), '', n);
  });
  const head = other.note.v[0][2]; other.note.v[0][2] = '머리글 바뀜'; ctx.refresh();
  assert.strictEqual(cell('통합목록', 10, 'RO001', '판금 전달사항'), '부품 대기', '못 읽으면 지난 값');
  other.note.v[0][2] = head; other.note.v[1][2] = ''; ctx.refresh();
  assert.strictEqual(cell('통합목록', 10, 'RO001', '판금 전달사항'), '');
});
ok('(12/01) RO번호·RO상태는 차량번호 옆, 정산상태·입고유형·승인일은 없앰: 옛 시트에서 값이 따라 옮겨지고 기록 탭 지난 값은 남음', () => {
  assert.deepStrictEqual(Array.from(COLS.slice(0, 5)), ['구역', '차량번호', 'RO번호', 'RO상태(DMS)', '담당SA']);
  const DROP = ['정산상태', '입고유형', '승인일'];
  assert(DROP.every(c => !COLS.includes(c)));
  // 반영 전(@51) 칸 순서
  const OLD51 = Array.from(COLS.filter(c => c !== 'RO번호' && c !== 'RO상태(DMS)'));
  OLD51.splice(OLD51.indexOf('테크니션'), 0, 'RO상태(DMS)', '정산상태', 'RO번호', '입고유형', '승인일');
  const make = o => OLD51.map(c => o[c] === undefined ? '' : o[c]);
  const car = { 'RO번호': 'RO001', '차량번호': '11가1111', '컬러코드': '옮김색', 'F/L': true, 'XEV': true, 'Recall': true, 'RO상태(DMS)': '정비시작', '정산상태': '지난정산' };
  const main3 = sheets['통합목록']; main3.v = main3.v.slice(0, 9).concat([OLD51.slice(), make(car)]);
  sheets['장성환'].v = sheets['장성환'].v.slice(0, 9).concat([OLD51.slice(), make(car)]);
  sheets['완료차량'].v = [OLD51.slice()];
  sheets['기록'].v = [['기록일'].concat(OLD51), ['2026-11-30'].concat(make(car))];
  delete props.layout_cols; delete props.fmt_cols;
  ctx.refresh(); ctx.formatAll();
  for (const [name, H] of [['통합목록', 10], ['장성환', 10], ['완료차량', 1], ['F/L 차량', 1]]) {
    assert.strictEqual(Array.from(sheets[name].v[H - 1].slice(0, COLS.length)).join('|'), COLS.join('|'), name);
    assert(DROP.every(c => !sheets[name].v[H - 1].includes(c)), name);
  }
  for (const name of ['통합목록', '장성환']) {
    assert.strictEqual(cell(name, 10, 'RO001', '컬러코드'), '옮김색', name);
    ['F/L', 'XEV', 'Recall'].forEach(c => assert.strictEqual(cell(name, 10, 'RO001', c), true, name + c));
    assert.strictEqual(cell(name, 10, 'RO001', 'RO상태(DMS)'), '정비시작', name);
    assert.strictEqual(cell(name, 10, 'RO001', '차량번호'), '11가1111', name);
  }
  assert.strictEqual(cell('기록', 1, 'RO001', '정산상태'), '지난정산', '기록 탭의 지난 값은 남음');
  ctx.dailySnapshot();
  const log = sheets['기록'].v, last = log.filter(x => x && x[log[0].indexOf('RO번호')] === 'RO001').pop();
  assert.strictEqual(last[log[0].indexOf('컬러코드')], '옮김색');
  assert.strictEqual(last[log[0].indexOf('정산상태')], '', '새 기록은 빈칸');
  ctx.refresh();
  assert.strictEqual(cell('통합목록', 10, 'RO001', '컬러코드'), '옮김색', '두 번째 갱신 뒤에도');
});
console.log(`\n${t}개 통과`);
