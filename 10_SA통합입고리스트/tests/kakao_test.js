// 가짜 시트로 카톡 여러 방(카톡.js)을 시험. 실행: node kakao_test.js [apps_script 폴더]
// 실제 구글 시트·카카오톡에는 접속하지 않습니다.
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert'), crypto = require('crypto');
const dir = process.argv[2] || path.join(__dirname, '..', 'apps_script');
const code = ['Code.js', 'IWS연동.js', 'IWS작업자.js', 'IWS작업내용.js', '턴오버.js', '카톡.js', '부서색.js'].map(f => fs.readFileSync(path.join(dir, f), 'utf8')).join('\n;\n');

function chain(base) { const p = new Proxy(base, { get: (t, k) => (k in t ? t[k] : (typeof k === 'string' ? () => p : undefined)) }); return p; }
class Sheet {
  constructor(name) { this.name = name; this.v = []; this.maxR = 1000; this.maxC = 60; return chain(this); }
  getName() { return this.name; }
  getLastRow() { for (let r = this.v.length; r > 0; r--) if ((this.v[r - 1] || []).some(x => x !== '' && x !== undefined)) return r; return 0; }
  getLastColumn() { let m = 0; this.v.forEach(r => (r || []).forEach((x, i) => { if (x !== '' && x !== undefined) m = Math.max(m, i + 1); })); return m; }
  getMaxRows() { return this.maxR; } getMaxColumns() { return this.maxC; }
  insertRowsAfter(a, n) { this.maxR += n; } insertColumnsAfter(a, n) { this.maxC += n; } deleteColumns(a, n) { this.maxC -= n; this.v.forEach(r => r && r.splice(a - 1, n)); }
  deleteColumn(a) { this.deleteColumns(a, 1); }
  getConditionalFormatRules() { return []; } getBandings() { return []; }
  getRange(r, c, n, m) {
    if (typeof r === 'string') return chain({});
    n = n === undefined ? 1 : n; m = m === undefined ? 1 : m;
    assert(r >= 1 && c >= 1 && n >= 1 && m >= 1 && r + n - 1 <= this.maxR && c + m - 1 <= this.maxC, `out of grid ${this.name} ${r},${c},${n},${m}`);
    const sh = this;
    const get = () => Array.from({ length: n }, (_, i) => Array.from({ length: m }, (_, j) => { const x = (sh.v[r - 1 + i] || [])[c - 1 + j]; return x === undefined ? '' : x; }));
    const put = (i, j, x) => { (sh.v[r - 1 + i] = sh.v[r - 1 + i] || [])[c - 1 + j] = x; };
    const o = chain({
      getValues: get, getDisplayValues: () => get().map(a => a.map(x => x === true ? 'TRUE' : x === false ? 'FALSE' : String(x))),
      getValue: () => get()[0][0], getDisplayValue: () => String(get()[0][0]), getFormulas: () => get().map(a => a.map(() => '')), getFormula: () => '',
      setValues: vals => { assert.strictEqual(vals.length, n); vals.forEach((a, i) => { assert.strictEqual(a.length, m); a.forEach((x, j) => put(i, j, x)); }); return o; },
      setValue: x => { for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) put(i, j, x); return o; },
      getMergedRanges: () => [], getRow: () => r, getColumn: () => c
    });
    return o;
  }
}
let sheets, props, ctx;
const pad = n => String(n).padStart(2, '0');
let clock = 0;   // 시험용 시간 이동(ms)
function reset() {
  sheets = {}; props = {}; clock = 0;
  const ss = chain({ getSheetByName: n => sheets[n] || null, insertSheet: n => (sheets[n] = new Sheet(n)), getSheets: () => Object.values(sheets) });
  const rule = chain({}); rule.build = () => ({});
  class FakeDate extends Date { static now() { return Date.now() + clock; } }
  ctx = {
    Date: FakeDate, console, Logger: { log() {} },
    SpreadsheetApp: chain({ getActive: () => ss, flush() {}, newDataValidation: () => rule, WrapStrategy: {}, BorderStyle: {} }),
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => props[k] || null, setProperty: (k, v) => { props[k] = v; } }) },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
    Utilities: { formatDate: (d, z, f) => f.replace('yyyy', d.getFullYear()).replace('MM', pad(d.getMonth() + 1)).replace('dd', pad(d.getDate())).replace('HH', pad(d.getHours())).replace('mm', pad(d.getMinutes())), computeDigest: (a, s) => [...crypto.createHash('sha1').update(s).digest()], DigestAlgorithm: {}, Charset: {} }
  };
  vm.createContext(ctx); vm.runInContext(code, ctx);
  sheets['설정'] = new Sheet('설정'); sheets['설정'].v = ctx.SET_ROWS.map(r => r.slice());
  ctx.ensureKakaoSheets_();
}
const on = v => { sheets['설정'].v.find(r => r[0] === '카톡 사용')[1] = v ? '켬' : '끔'; };
const rooms = (...list) => { sheets['카톡방'].v.length = 1; list.forEach(r => sheets['카톡방'].v.push([r.on === false ? '끔' : '켬', r.name, r.sa || '', r.dept || '', r.parts || '', ''])); };
const car = (n, x = {}) => Object.assign({ 'RO번호': 'RO' + n, '차량번호': `11가${1000 + n}`, '구역': '작업중', '담당SA': '장성환', '모델/컬러': '5 / 520i',
  '보험사1': '현대', '지불구분': '자차', '접수번호': 'A' + n, '보험사2': '', '면책금': '20', '작업내용': '[판금] 범퍼 교환  [도장] 범퍼 도장', '고객합의·전달사항': '합의' + n,
  _work: { '판금': ['범퍼 교환'], '도장': ['범퍼 도장'] } }, x);
const queue = (rows, ok = true) => ctx.queueKakao_(rows, ok);
const log = () => sheets['카톡전달'].v.slice(1).filter(r => r && r[0] !== undefined && r[0] !== '').map(r => ({ ro: r[1], car: r[2], msg: r[4], key: r[5], state: r[6], room: r[8] }));
const list = () => JSON.parse(JSON.stringify(ctx.kakaoList_().items));
const status = i => sheets['카톡방'].v[i + 1][5];
// 방을 켜고 전체 켬 상태에서 첫 갱신(기준 잡기)까지
function start(rows, ...list_) { reset(); sheets['카톡전달'].v.push(['2020-01-01 00:00', 'OLD', 'OLD', '', '', 'x', '안보냄(꺼짐)', '']); rooms(...list_); on(true); queue(rows); }
let t = 0; const ok = (name, fn) => { fn(); t++; console.log('ok', name); };

ok("(12/02) 옛 '렌트' 칸이 일반/리콜 칸이 됨: 보험 글·내용키는 렌트가 없던 차는 그대로(다시 안 보냄), 일반/리콜 글은 보험 글에 안 섞임", () => {
  reset();
  const room = { sa: [], dept: [], parts: ['보험'] };
  const legacyKey = o => ctx.hash_(JSON.stringify([['보험사1', '지불구분', '접수번호', '보험사2', '면책금', '렌트'].map(c => String({ ...o, '렌트': '' }[c] || ''))]));
  const a = car(1), m1 = ctx.kakaoMessage_(a, room);
  assert.strictEqual(m1.key, legacyKey(a), '렌트가 없던 차의 내용키는 옛 키와 같음');
  assert.strictEqual(m1.message, '[SA전달] 11가1001 5 / 520i · 담당 장성환\n보험: 현대 자차 A1 · 면책 20');
  const b = ctx.kakaoMessage_(car(1, { [ctx.GEN_COL]: '리콜 2건 + 오일교환', '렌트': '렌트(11/26~)' }), room);
  assert.strictEqual(b.key, m1.key, '일반/리콜 글·옛 렌트 값이 있어도 보험 내용키·글은 안 바뀜');
  assert.strictEqual(b.message, m1.message);
});
ok('탭 만들기: 카톡전달 9칸 머리글, 카톡방 탭, 두 번 해도 방 줄이 남음', () => {
  reset();
  assert.strictEqual(sheets['카톡전달'].v[0].join('|'), ctx.KAKAO_COLS.join('|'));
  assert.strictEqual(sheets['카톡방'].v[0].join('|'), ctx.ROOM_COLS.join('|'));
  rooms({ name: '판금방' }); ctx.ensureKakaoSheets_(); assert.strictEqual(sheets['카톡방'].v[1][1], '판금방');
});
ok('옛 8칸 카톡전달에 9번째 머리글이 붙고 옛 줄은 그대로', () => {
  reset(); sheets['카톡전달'].v = [ctx.KAKAO_COLS.slice(0, 8), ['t', 'RO1', 'c', 's', 'm', 'k', '안보냄(꺼짐)', '']];
  ctx.ensureKakaoSheets_(); assert.strictEqual(sheets['카톡전달'].v[0][8], '보낼 방'); assert.strictEqual(sheets['카톡전달'].v[1][1], 'RO1');
});
ok('방이 없거나 모두 끔이면 아무것도 안 쌓이고 보낼 것도 없음', () => {
  reset(); on(true); queue([car(1)]); assert.strictEqual(log().length, 0);
  rooms({ name: '판금방', on: false }); queue([car(1)]); assert.strictEqual(log().length, 0); assert.deepStrictEqual(list(), []); assert.strictEqual(status(0), '끔');
});
ok('처음 켠 방은 지금 내용을 안 보내고, 그 뒤 바뀐 차와 새 차만 대기. 같은 내용은 다시 안 쌓임', () => {
  start([car(1), car(2)], { name: '전체방' });
  assert.deepStrictEqual(log().slice(1).map(x => x.state), ['안보냄(방 새로 켬)', '안보냄(방 새로 켬)']); assert.deepStrictEqual(list(), []);
  const next = [car(1, { '고객합의·전달사항': '바뀜' }), car(2), car(3)];
  queue(next); queue(next);
  assert.deepStrictEqual(list().map(x => [x.car, x.room]), [['11가1001', '전체방'], ['11가1003', '전체방']]);
  assert.strictEqual(log().length, 5);
  assert(list()[0].message.startsWith('[SA전달] 11가1001') && list()[0].message.includes('합의: 바뀜') && list()[0].message.includes('보험: 현대 자차 A1 · 면책 20'));
});
ok('여러 방: 방마다 한 줄씩, 담당SA·부서·보낼 내용이 방마다 다름', () => {
  const kim = { '담당SA': '이승윤', _work: { 'IR': ['정비'] }, '작업내용': '[IR] 정비' };
  start([], { name: '전체방' }, { name: '판금방', dept: '판금', parts: '작업' }, { name: '이승윤방', sa: '이승윤', parts: '보험, 합의·전달사항' }, { name: '도장 IR', dept: '도장,ir' });
  queue([car(1), car(2, kim)]);
  const by = n => list().filter(x => x.room === n);
  assert.deepStrictEqual(by('전체방').map(x => x.car), ['11가1001', '11가1002']);
  assert.deepStrictEqual(by('판금방').map(x => x.car), ['11가1001']);
  assert.strictEqual(by('판금방')[0].message, '[SA전달] 11가1001 5 / 520i · 담당 장성환\n작업: [판금] 범퍼 교환');
  assert.deepStrictEqual(by('이승윤방').map(x => x.car), ['11가1002']);
  assert(!by('이승윤방')[0].message.includes('작업:') && by('이승윤방')[0].message.includes('보험:'));
  assert.deepStrictEqual(by('도장 IR').map(x => x.car), ['11가1001', '11가1002']);
  assert(by('도장 IR')[0].message.includes('작업: [도장] 범퍼 도장') && !by('도장 IR')[0].message.includes('[판금]'));
});
ok('고른 내용이 바뀐 방에만 다시 쌓임, 항목 순서만 바뀐 것은 무시', () => {
  const a = car(1, { _work: { '판금': ['가', '나'] } });
  start([a], { name: '판금방', dept: '판', parts: '작업' }, { name: '보험방', parts: '보험' });
  queue([car(1, { _work: { '판금': ['나', '가'] }, '고객합의·전달사항': '다름' })]); assert.deepStrictEqual(list(), []);
  queue([car(1, { _work: { '판금': ['가', '나'], '도장': ['새'] } })]); assert.deepStrictEqual(list(), []);
  queue([car(1, { _work: { '판금': ['가', '다'] } })]); assert.deepStrictEqual(list().map(x => x.room), ['판금방']);
  queue([car(1, { _work: { '판금': ['가', '다'] }, '면책금': '50' })]); assert.deepStrictEqual(list().map(x => x.room), ['판금방', '보험방']);
});
ok('DMS 작업명이 사라진 것은 다시 보내지 않고, 돌아와도 안 보냄', () => {
  start([car(1)], { name: '전체방' });
  queue([car(1, { _work: {}, '작업내용': '지시서 글' })]); queue([car(1)]); assert.deepStrictEqual(list(), []);
});
ok('DMS작업을 못 읽은 갱신은 쌓지 않고, 방 기준도 안 바뀜', () => {
  start([car(1)], { name: '전체방' });
  queue([car(1, { '면책금': '99' }), car(2)], false); assert.strictEqual(log().length, 2); assert(status(0).includes('DMS'));
  rooms({ name: '전체방' }, { name: '새방' }); queue([car(1)], false); queue([car(1)]); assert.deepStrictEqual(list(), []);
});
ok('전체 끔이면 기록만, 켠 뒤에는 바뀐 것부터', () => {
  reset(); rooms({ name: '전체방' }); queue([car(1)]); queue([car(1), car(2)]);
  assert(log().every(x => x.state === '안보냄(꺼짐)')); assert(status(0).includes('전체 꺼짐'));
  on(true); queue([car(1), car(2)]); assert.deepStrictEqual(list(), []);
  queue([car(1), car(2), car(3)]); assert.deepStrictEqual(list().map(x => x.car), ['11가1003']);
});
ok('전체를 끄면 대기 줄이 풀려, 다시 켜도 밀린 글이 안 나감', () => {
  start([], { name: '전체방' }); queue([car(1)]); assert.strictEqual(list().length, 1);
  on(false); assert.deepStrictEqual(list(), []); queue([car(1)]); on(true); queue([car(1)]); assert.deepStrictEqual(list(), []);
});
ok('방을 끄면 대기에서 빠지고, 다시 켜면 처음처럼', () => {
  start([], { name: '가방' }, { name: '나방' }); queue([car(1)]);
  rooms({ name: '가방', on: false }, { name: '나방' }); assert.deepStrictEqual(list().map(x => x.room), ['나방']); queue([car(1), car(2)]);
  assert.strictEqual(log().find(x => x.room === '가방').state, '안보냄(방 끔)');
  rooms({ name: '가방' }, { name: '나방' }); queue([car(1), car(2)]);
  assert.deepStrictEqual(list().filter(x => x.room === '가방'), []);
});
ok('조건을 바꾸면 그때까지 내용은 안 보냄', () => {
  start([car(1), car(2, { '담당SA': '이승윤' })], { name: '가방', sa: '장성환' });
  rooms({ name: '가방' }); queue([car(1), car(2, { '담당SA': '이승윤' })]); assert.deepStrictEqual(list(), []);
});
ok('세차방·같은 이름 두 줄·모르는 값은 보내지 않고 이유 표시', () => {
  start([], { name: '세 차 방' }, { name: '가방' }, { name: '가 방' }, { name: '나방', dept: '광택' }, { name: '다방', parts: '전부다' }, { name: '' });
  queue([car(1)]);
  assert.deepStrictEqual(list().map(x => x.room), ['가방']);
  [0, 2, 3, 4, 5].forEach(i => assert(status(i).startsWith('확인 필요'), i + ' ' + status(i)));
  assert(status(1).startsWith('정상 · 지금 대상 1대'));
});
ok('세차·출고대기 차는 보내지 않음', () => {
  start([], { name: '가방' }); queue([car(1, { '구역': '세차·출고대기' })]); assert.deepStrictEqual(list(), []); assert(status(0).includes('0대'));
});
ok('새 내용이 생기면 못 보낸 옛 줄은 대기에서 빠짐', () => {
  start([], { name: '가방' }); queue([car(1)]); queue([car(1, { '면책금': '50' })]);
  assert.strictEqual(list().length, 1); assert(list()[0].message.includes('면책 50'));
  assert.strictEqual(log()[1].state, '안보냄(새 내용 있음)');
});
ok('하루 넘게 못 보낸 줄은 목록에서 빠지고 확인 필요', () => {
  start([], { name: '가방' }); queue([car(1)]); clock = 25 * 3600000;
  assert.deepStrictEqual(list(), []); queue([car(1)]); assert(log()[1].state.startsWith('확인 필요'));
});
ok('한 번에 40건까지, 넘으면 확인 필요로 두고 다시 안 보냄. 시트 줄이 모자라면 늘림', () => {
  start([], { name: '가방' }); sheets['카톡전달'].maxR = 10;
  const many = Array.from({ length: 45 }, (_, i) => car(i + 1)); queue(many); queue(many);
  assert.strictEqual(list().length, 40); assert.strictEqual(log().filter(x => x.state === '확인 필요(한꺼번에 많음)').length, 5);
});
ok('카톡전달 탭을 비워도 전부 다시 보내지 않음', () => {
  start([car(1)], { name: '가방' }); sheets['카톡전달'].v.length = 1; queue([car(1), car(2)]); assert.deepStrictEqual(list(), []);
});
ok('보냄 표시: 차·방·내용키가 맞는 줄만, 줄이 밀려도 찾음', () => {
  start([], { name: '가방' }, { name: '나방' }); queue([car(1)]);
  const [a, b] = list(); assert(a.room === '가방' && b.room === '나방');
  assert.strictEqual(ctx.kakaoDone_(a.row, a.car, '다방', a.key, a.at).ok, false);
  assert.strictEqual(ctx.kakaoDone_(b.row, a.car, a.room, a.key, a.at).ok, true);    // 틀린 줄 번호 → 방이 맞는 줄을 찾음
  assert.deepStrictEqual(list().map(x => x.room), ['나방']);
  sheets['카톡전달'].v.splice(1, 1);                                                   // 위 줄 삭제로 밀림
  assert.strictEqual(ctx.kakaoDone_(b.row, b.car, b.room, b.key, b.at).ok, true); assert.deepStrictEqual(list(), []);
});
ok('같은 차·방·내용이 두 번 쌓여도 보낸 그 줄(등록시각)만 보냄', () => {
  start([], { name: '가방' }); queue([car(1)]); const first = list()[0];
  clock = 60 * 60000; queue([car(1, { '면책금': '50' })]); clock = 120 * 60000; queue([car(1)]);
  const last = list()[0]; assert(last.key === first.key && last.at !== first.at);
  assert.strictEqual(ctx.kakaoDone_(last.row, first.car, first.room, first.key, first.at).ok, true);
  assert.strictEqual(list().length, 1, '새 줄은 대기 그대로'); assert.strictEqual(log()[1].state, '보냄');
});
ok('점검용 방 목록', () => {
  reset(); rooms({ name: '가방' }, { name: '세차방' }, { name: '다방', on: false });
  const r = JSON.parse(JSON.stringify(ctx.kakaoRooms_())); assert(r.off); assert.deepStrictEqual(r.rooms.map(x => [x.name, x.on, !!x.error]), [['가방', true, false], ['세차방', true, true], ['다방', false, false]]);
});
ok('탭 꾸미기가 실패해도 머리글은 들어가고 오류가 기록됨', () => {
  reset(); delete sheets['카톡방'];
  ctx.SpreadsheetApp.newDataValidation = undefined;
  const real = ctx.SpreadsheetApp;
  ctx.SpreadsheetApp = chain({ getActive: () => real.getActive(), flush() {}, newDataValidation: () => { throw new Error('시험 오류'); } });
  ctx.kakaoTry_('탭 만들기', ctx.ensureKakaoSheets_); ctx.SpreadsheetApp = real;
  assert.strictEqual(sheets['카톡방'].v[0].join('|'), ctx.ROOM_COLS.join('|'));
  assert(ctx.kakaoRooms_().lastError.includes('시험 오류'));
});
// ---- 입고 알림 ('입고' 방, 12/02) ----
const ipgo = (n, x = {}) => car(n, Object.assign({ '구역': '금일입고', 'RO상태(DMS)': '상담완료', '차종코드': 'G30', '작업내용': '(DMS 작업 배정 전)', _work: {}, _intake: { work: '전범퍼교환', code: 'G30 / A90' } }, x));
ok('입고 방: 옛 입고알림과 같은 4줄 글, 방을 켠 시점에 이미 해당되던 차는 안 보내고 새로 해당되는 차만', () => {
  start([ipgo(1), ipgo(2, { 'RO상태(DMS)': '상담시작' })], { name: '계양 B/P 작업진행방', parts: '입고' });
  assert.deepStrictEqual(list(), []);
  assert.strictEqual(log().find(x => x.ro === 'RO1').state, '안보냄(방 새로 켬)');
  const r1 = [ipgo(1), ipgo(2, { 'RO상태(DMS)': '상담완료' }), ipgo(3)];
  queue(r1); assert.deepStrictEqual(list(), [], '처음 보인 갱신에서는 안 쌓음(입력 안정 확인)');
  queue(r1);
  assert.deepStrictEqual(list().map(x => x.car), ['11가1002', '11가1003']);
  assert.strictEqual(list()[0].message, '차량이 입고되었습니다\n차량번호: 11가1002\n차종: G30\n작업내용: 전범퍼교환');
  assert.strictEqual(list()[0].room, '계양 B/P 작업진행방');
  queue([ipgo(1), ipgo(2, { 'RO상태(DMS)': '상담완료' }), ipgo(3, { _intake: { work: '바뀐 글', code: 'G30' } })]); assert.strictEqual(list().length, 2, '작업내용을 고쳐도 다시 안 쌓임');
});
ok('입고 방: 글이 바뀌는 중이면 보내지 않고, 두 번 연속 같을 때만 쌓음', () => {
  start([], { name: '입고방', parts: '입고' });
  const w = t => ipgo(1, { _intake: { work: t, code: 'G30' } });
  queue([w('전범')]); queue([w('전범퍼 교환')]); assert.deepStrictEqual(list(), []);
  queue([w('전범퍼 교환')]); assert.strictEqual(list().length, 1); assert(list()[0].message.endsWith('작업내용: 전범퍼 교환'));
  queue([w('전범퍼 교환')]); queue([w('전범퍼 교환 + 도장')]); assert.strictEqual(list().length, 1, '보낸 뒤 고쳐도 다시 안 보냄');
});
ok('입고 방: 오늘 접수가 아닌 차·작업중 구역·취소는 대상 아님, 기존 방(보낼 내용 비움)은 입고 글을 안 받음', () => {
  start([], { name: '입고방', parts: '입고' }, { name: '전체방' });
  const r2 = [ipgo(1, { '구역': '작업중' }), ipgo(2, { 'RO상태(DMS)': 'RO취소' }), ipgo(3)]; queue(r2); queue(r2);
  assert.deepStrictEqual(list().filter(x => x.room === '입고방').map(x => x.car), ['11가1003']);
  assert(list().filter(x => x.room === '전체방').every(x => !x.message.startsWith('차량이 입고되었습니다')));
});
ok('입고 방: 작업내용 없으면 입고리스트 → DMS 순, 둘 다 없으면 보내지 않고 확인 필요, 나중에 생기면 한 번 보냄', () => {
  start([], { name: '입고방', parts: '입고' });
  const r3 = [ipgo(1, { _intake: { work: '', code: '' }, '작업내용': '[판금] 후범퍼 보수', '차종코드': 'G20' }), ipgo(2, { _intake: {} })]; queue(r3); queue(r3);
  assert.deepStrictEqual(list().map(x => x.car), ['11가1001']);
  assert.strictEqual(list()[0].message, '차량이 입고되었습니다\n차량번호: 11가1001\n차종: G20\n작업내용: [판금] 후범퍼 보수');
  assert.strictEqual(log().find(x => x.ro === 'RO2').state, '확인 필요(작업내용 없음)');
  queue([ipgo(1, { _intake: { work: '', code: '' }, '작업내용': '[판금] 후범퍼 보수' }), ipgo(2, { _intake: {} })]); assert.strictEqual(log().filter(x => x.ro === 'RO2').length, 1, '같은 상태는 다시 안 쌓임');
  const r4 = [ipgo(2, { _intake: { work: '후범퍼 교환', code: 'G30' } })]; queue(r4); queue(r4); assert(list().some(x => x.car === '11가1002'));
});
ok('입고 방: 부서·다른 내용과 섞으면 확인 필요, 전체 꺼짐이면 보내지 않음', () => {
  start([], { name: '가방', parts: '입고, 보험' }, { name: '나방', parts: '입고', dept: '판금' }, { name: '다방', parts: '입고' });
  queue([ipgo(1)]); assert(status(0).startsWith('확인 필요') && status(1).startsWith('확인 필요'));
  on(false); queue([ipgo(2)]); assert.deepStrictEqual(list(), []);
});

ok('입고 방: 같은 차량번호에 RO가 둘이어도(같은 갱신·다음 갱신) 하루 한 번, 허용한 상태(상담완료·정비시작)만', () => {
  start([], { name: '입고방', parts: '입고' });
  const two = [ipgo(1, { '차량번호': '11가7777' }), ipgo(2, { '차량번호': '11가7777' }), ipgo(3, { 'RO상태(DMS)': 'End Control 요청' }), ipgo(4, { 'RO상태(DMS)': '정비시작' }), ipgo(5, { 'RO상태(DMS)': '알수없음' })];
  queue(two); queue(two); queue(two);
  assert.deepStrictEqual(list().map(x => x.car), ['11가7777', '11가1004']);
});
ok('입고 방: 기존 카톡 기록이 있어도 처음 켠 입고 방은 그때 해당 차를 보내지 않음', () => {
  start([], { name: '다른방' });
  queue([car(9)]);                                     // 다른 방 기록이 이미 쌓여 있음
  rooms({ name: '다른방' }, { name: '입고방', parts: '입고' });
  const rs = [ipgo(1), ipgo(2)]; queue(rs); queue(rs); queue(rs);
  assert.deepStrictEqual(list().filter(x => x.room === '입고방'), []);
  const rs2 = rs.concat([ipgo(3)]); queue(rs2); queue(rs2);
  assert.deepStrictEqual(list().filter(x => x.room === '입고방').map(x => x.car), ['11가1003']);
});
console.log(`\n${t}개 통과`);
