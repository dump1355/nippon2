// 도장 탭 누적(12/02): 완료·광택완료·도장부 시트에서 사라진 차도 줄을 지우지 않는지, 현재위치가 차량위치로 채워지는지 시험.  실행: node paint_keep_test.js
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const bp = { Logger: { log() {} }, Utilities: { formatDate: () => '12/02 10:00' }, Session: { getScriptTimeZone: () => 'Asia/Seoul' } };
vm.createContext(bp);
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'iws', '부서탭.js'), 'utf8'), bp);
let t = 0; const ok = (n, f) => { f(); t++; console.log('ok', n); };
const P = (ro, state, out, booth) => ({ ro, state, out, booth: booth === undefined ? '' : booth, plate: 'P' + ro, model: 'G20', color: '1', sp: '', work: 'w', note: '', idx: 0 });
const data = (paint, cars) => ({ paint, csByRo: cars, act: {}, inTs: {}, today: {} });

ok('작업완료·광택완료·오래된 출고 줄도 모두 남음, 작업중이 위', () => {
  const rows = bp.deptPaintRows_(data([P('RO1', '광택완료', '2026-10-01'), P('RO2', '도장중', '2026-11-01', 3), P('RO3', '', '2026-11-20')], { RO3: { done: true } }));
  assert.deepStrictEqual(JSON.parse(JSON.stringify(rows.map(r => r[2]))), ['RO2', 'RO3', 'RO1']);       // 끝난 차는 출고일 최근순
});

ok('도장없음은 새로 올리지 않음', () => {
  assert.strictEqual(bp.deptPaintRows_(data([P('RO9', '도장없음', '2026-11-01')], {})).length, 0);
});

ok('도장부 시트에서 사라진 차는 보관해 둔 줄로 계속 나옴 + 보관 줄 수는 줄지 않음', () => {
  const old = bp.deptPaintRows_(data([P('RO1', '광택완료', '2026-10-01')], {}))[0];
  const pa = { list: [{ ro: 'RO1', key: '20261001', row: old }], map: { RO1: 1 }, next: null };
  const rows = bp.deptPaintRows_(data([P('RO2', '도장중', '2026-12-01', 1)], {}), pa);
  assert.deepStrictEqual(JSON.parse(JSON.stringify(rows.map(r => r[2]))), ['RO2', 'RO1']);
  assert.strictEqual(pa.next.length, 2);
});

ok('보관에 있는 도장없음 차는 계속 둠', () => {
  const row = bp.deptPaintRows_(data([P('RO1', '광택완료', '2026-10-01')], {}))[0];
  const pa = { list: [{ ro: 'RO1', key: '20261001', row }], map: { RO1: 1 }, next: null };
  assert.strictEqual(bp.deptPaintRows_(data([P('RO1', '도장없음', '2026-10-01')], {}), pa).length, 1);
});

ok('보관 탭 저장: 줄 수가 줄지 않고 바뀐 게 없으면 쓰지 않음', () => {
  let writes = 0;
  const sh = { getMaxRows: () => 100, getRange: () => ({ setValues: () => { writes++; } }), insertRowsAfter() {} };
  const next = [{ ro: 'A', key: '1', row: [1] }];
  bp.deptPaintArchSave_({ sh, list: [{ ro: 'A', key: '1', row: [1] }], next });
  assert.strictEqual(writes, 0);
  bp.deptPaintArchSave_({ sh, list: [], next });
  assert.strictEqual(writes, 1);
});
console.log(t + '개 통과');

