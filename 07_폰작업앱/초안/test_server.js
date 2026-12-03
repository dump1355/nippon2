// 실행: node test_server.js  (시트에 연결하지 않음, 가짜 데이터)
const assert = require('assert'), vm = require('vm'), fs = require('fs'), path = require('path');
const S = require('./server_초안.js');
const row = o => { const r = Array(28).fill(''); r[14] = false; Object.keys(o).forEach(k => r[k] = o[k]); return r; };
const rows = [
  row({ 0: '11/9', 2: 'RO1', 3: '11가 1111', 5: '고객비밀', 15: '전범퍼\n교환', 24: '접수비밀' }),
  row({ 2: 'RO2', 3: '22나2222' }),                       // 날짜는 위 행을 이어받음
  row({ 2: 'RO3', 3: '33다3333', 14: true }),             // 작업완료 체크 → 제외
  row({ 2: 'RO4', 3: '44라4444', 27: '완료' }),           // 가정산 완료여도 작업이 남았으면 포함
  row({ 0: new Date(2027, 0, 4), 3: '55마5555' }),        // 1월, RO 없음 → 포함
  row({ 3: '차량번호' }),                                 // 중간 머리글 → 제외
  row({})
];
let n = 0; const t = (name, f) => { f(); n++; console.log('OK  ' + name); };
const cars = S.parseIntake(rows), N = ['홍길동'], T = '2027-01-04 09:00:00';
const go = (req, st = [], cs = cars) => S.applyChange({ who: '홍길동', key: 'RO1', ...req }, cs, st, N, T);

t('미완료 차량만, 날짜 이어받기, 1월 차량 포함', () => assert.deepStrictEqual(cars.map(c => c.key + '|' + c.date), ['RO1|11/9', 'RO2|11/9', 'RO4|11/9', '55마5555@1/4|1/4']));
t('고객명·접수번호는 보내지 않음', () => assert(!/비밀/.test(JSON.stringify(cars))));
t('빈 입고리스트', () => assert.deepStrictEqual(S.parseIntake([]), []));
t('완료 3종 값', () => {
  const p = go({ type: 'done', value: 'paint' }); assert.deepStrictEqual([p.state.prog, p.state.detail, p.alert], ['도장', '완료', '도장완료']);
  const r = go({ type: 'done', value: 'remove' }); assert.deepStrictEqual([r.state.prog, r.state.detail], ['입고대기', '탈거']);
  const w = go({ type: 'done', value: 'work' }); assert.deepStrictEqual([w.state.prog, w.state.detail], ['입고대기', '완료']);
});
t('같은 완료를 또 눌러도 알림 없음', () => { const a = go({ type: 'done', value: 'paint' }), b = go({ type: 'done', value: 'paint' }, [a.state]); assert(b.same && !b.alert); });
t('모르는 이름·차량·값·버튼 거절', () => {
  assert(!go({ who: '없음', type: 'done', value: 'work' }).ok); assert(!go({ key: 'RO3', type: 'done', value: 'work' }).ok);
  assert(!go({ type: 'set', field: 'prog', value: '=1+1' }).ok); assert(!go({ type: 'set', field: 'who', value: '없음' }).ok);
  assert(!go({ type: 'done', value: 'constructor' }).ok); assert(!go({ type: 'x' }).ok);
});
t('구역별 자동 진행현황', () => assert.deepStrictEqual(['B01', 'B51', 'B52', 'P08', 'P09', 'P11', 'P12', 'B00', 'x'].map(S.slotProg), ['판금', '판금', null, '하도', '상도', '상도', null, null, null]));
t('찬 자리로 이동 거절, 빠진 차의 자리는 사용 가능', () => {
  const a = go({ key: 'RO2', type: 'move', value: 'B01' }); assert(!go({ type: 'move', value: 'B01' }, [a.state]).ok);
  assert(go({ type: 'move', value: 'B01' }, [{ ...a.state, key: 'RO3' }]).ok);
});
t('RO 가 나중에 채워져도 기록이 이어짐', () => {
  const a = go({ key: '55마5555@1/4', type: 'done', value: 'work' });
  const c2 = [{ ...cars[3], key: 'RO9', ro: 'RO9' }], b = go({ key: 'RO9', type: 'done', value: 'work' }, [a.state], c2); assert(b.same);
});

t('한 차에 RO 가 여러 개: 위치는 같이 움직이고 완료는 따로', () => {
  const cs = [cars[0], { ...cars[0], key: 'RO1b', alt: 'x', ro: 'RO1b' }], a = go({ type: 'move', value: 'B01' }, [], cs).state;
  assert.strictEqual(S.curState([a], cs[1], cs).loc, 'B01');
  const b = go({ key: 'RO1b', type: 'done', value: 'work' }, [a], cs).state; assert.strictEqual(b.loc, 'B01'); assert(!a.work);
  const m = go({ key: 'RO1b', type: 'move', value: 'B02' }, [a, b], cs); assert.deepStrictEqual(m.sibs, ['RO1']);
  const same = go({ key: 'RO1b', type: 'move', value: 'B02' }, [{ ...a, loc: 'B02' }, b], cs); assert(same.ok);
});

// saveChange 전체 흐름 (가짜 시트)
const mk = () => { const d = []; return { d, getLastRow: () => d.length, setFrozenRows() {}, appendRow: r => d.push(r.map(String)),
  getRange: (r, c, h, w) => typeof r === 'string' ? { setNumberFormat() {}, getDisplayValues: () => [['홍길동']] } : {
    getDisplayValues: () => d.slice(r - 1, r - 1 + h).map(x => x.slice(0, w)), getValues: () => rows, setValues: v => { d[r - 1] = v[0].map(String); } } }; };
const tabs = {}, intake = { ...mk(), getLastRow: () => rows.length + 3 };
intake.setValues = () => { throw new Error('입고리스트에 쓰면 안 됨'); };
const ctx = { PropertiesService: { getScriptProperties: () => ({ getProperty: k => k }) }, LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
  Utilities: { formatDate: () => T }, SpreadsheetApp: { flush() {}, openById: id => ({ getSheetByName: x => id === 'INTAKE_ID' ? intake : id === 'ROSTER_ID' ? mk() : tabs[x], insertSheet: x => tabs[x] = mk() }) } };
vm.createContext(ctx); vm.runInContext(fs.readFileSync(path.join(__dirname, 'server_초안.js'), 'utf8'), ctx);
ctx.Date = Date;
t('저장 → 같은 요청 재전송·중복 누름에도 알림 1건, 상태 1행', () => {
  const q = { id: 'req-00000001', who: '홍길동', key: 'RO1', type: 'done', value: 'paint' };
  assert(ctx.saveChange(q).ok); assert(ctx.saveChange(q).same); assert(ctx.saveChange({ ...q, id: 'req-00000002' }).same);
  ctx.saveChange({ ...q, id: 'req-00000003', type: 'set', field: 'prog', value: '조립' });
  assert.strictEqual(tabs['폰알림대기'].d.length - 1, 1); assert.strictEqual(tabs['폰작업상태'].d.length - 1, 1); assert.strictEqual(tabs['폰작업상태'].d[1][2], '조립');
  assert(!ctx.saveChange({ ...q, id: '' }).ok);
});
t('saveChange: 위치를 옮기면 같은 차의 다른 RO 행도 바뀜', () => {
  rows.push(row({ 0: '1/5', 2: 'RO1b', 3: '11가1111' }));
  const q = { who: '홍길동', type: 'set', field: 'prog', value: '견적' };
  ctx.saveChange({ ...q, id: 'req-00000011', key: 'RO1b' });
  assert(ctx.saveChange({ id: 'req-00000012', who: '홍길동', key: 'RO1', type: 'move', value: 'B07' }).ok);
  assert.deepStrictEqual(tabs['폰작업상태'].d.slice(1).map(r => r[0] + r[4]), ['RO1B07', 'RO1bB07']);
  assert.strictEqual(tabs['폰작업상태'].d[2][2], '견적'); rows.pop();
  ctx.saveChange({ ...q, id: 'req-00000013', key: 'RO1', value: '조립' });
});
t('getAll 은 저장된 상태를 돌려줌', () => { const a = ctx.getAll(); assert.strictEqual(a.cars.length, 4); assert.strictEqual(a.cars[0].state.prog, '조립'); });
console.log(n + '개 통과');
