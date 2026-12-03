// IR 탭: DMS 사고정비에서 '진단점검'을 빼고 보여 주는지 가짜 자료로 시험.  실행: node ir_work_test.js
// 실제 구글 시트에는 접속하지 않습니다.
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
let dms = null;                                            // 가짜 'DMS작업' 탭 (2차원 배열)
const sheet = { getLastRow: () => dms.length, getLastColumn: () => dms[0].length, getRange: () => ({ getDisplayValues: () => dms }) };
const bp = {
  Logger: { log() {} },
  SpreadsheetApp: { openById: () => ({ getSheetByName: () => (dms ? sheet : null) }) }
};
vm.createContext(bp);
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'iws', '부서탭.js'), 'utf8'), bp);
const plain = x => JSON.parse(JSON.stringify(x));
let t = 0; const ok = (name, fn) => { fn(); t++; console.log('ok', name); };

ok('진단점검 항목만 빼고 나머지는 그대로', () => {
  [
    ['사고정비 - 진단', ''],
    ['사고정비 - 진단점검', ''],
    ['사고정비 -진단 점검', ''],
    ['사고정비 -휠 얼라이먼트 조정 /진단 점검', '휠 얼라이먼트 조정'],
    ['사고정비 -진단 점검 / 전 좌측휠 교환 / 휠얼라이먼트', '전 좌측휠 교환 / 휠얼라이먼트'],
    ['사고정비 - 전(좌)휠교환, 얼라이먼트, 시운전, 진단', '전(좌)휠교환, 얼라이먼트, 시운전'],
    ['사고정비 -냉각수 보충및, 진단 점검', '냉각수 보충및'],
    ['사고정비 -휠 얼라이먼트 조정 / 진단 점검 / 전 좌측휠 교환', '휠 얼라이먼트 조정 / 전 좌측휠 교환'],
    ['사고정비 - 진단 / 진단점검', ''],
    ['사고정비 -진단 점검   /  전체 프로그램', '전체 프로그램'],
    ['사고정비 - 진단 (레이저라이트 프로그램)', '진단 (레이저라이트 프로그램)'],
    ['사고정비 - (좌/우)안전밸트 텐션 점검 / 하체점검', '(좌/우)안전밸트 텐션 점검 / 하체점검'],
    ['사고정비 - 휠 교환 // 휠 보험사 회수요청', '휠 교환 // 휠 보험사 회수요청'],
    ['사고정비 후 좌측 휠 교환 / 휠얼라이먼즈 조정', '후 좌측 휠 교환 / 휠얼라이먼즈 조정'],
    ['사고정비 견적 - 머플러교환', '견적 - 머플러교환'],
    ['Body - 선루프 2열 유리 교환', 'Body - 선루프 2열 유리 교환']
  ].forEach(([a, b]) => assert.strictEqual(bp.deptIrText_(a), b, a));
});

ok('DMS작업 탭: IR 줄만, 머리글 이름으로, 같은 작업명은 한 번', () => {
  dms = [['RO번호', '차량번호', '부서', '작업자', '상태', '작업명'],
    ['RO1', '', 'IR', '', '', '사고정비 - 휠 교환, 진단'], ['RO1', '', 'IR', '', '', '사고정비 - 휠 교환'],
    ['RO1', '', '판', '', '', 'Body - 후범퍼'], ['RO2', '', 'IR', '', '', '사고정비 - 진단점검'], ['RO3', '', '도', '', '', 'Paint - x']];
  assert.deepStrictEqual(plain(bp.deptIrWork_()), { RO1: ['휠 교환'], RO2: [] });
});

ok('못 읽으면 null (IR 탭을 덮지 않음)', () => {
  dms = null; assert.strictEqual(bp.deptIrWork_(), null);
  dms = [['#REF!']]; assert.strictEqual(bp.deptIrWork_(), null);
  dms = [['a', 'b'], ['1', '2']]; assert.strictEqual(bp.deptIrWork_(), null);
});

const car = (ro, o) => Object.assign({ ro, inTs: ro, body: '', irFlag: false, done: false, work: '[판금] 후범퍼 [IR] x' }, o);
const cars = [car('RO1'), car('RO2'), car('RO3', { irFlag: true }), car('RO4', { body: '장유남' }), car('RO5', { done: true }), car('RO6', { irFlag: true }), car('RO7')];
const data = { cars, act: {}, paintByRo: {}, irWork: { RO1: ['휠 교환', '=머플러'], RO2: [], RO5: ['휠'], RO6: [] } };
const rows = k => bp.deptBodyRows_(data, k);

ok('IR 탭 차량: 예전 조건 + 사고정비 입력 차 (진단점검뿐인 차는 새로 넣지 않음, 완료 차 제외)', () => {
  assert.deepStrictEqual(plain(rows('ir').map(r => r[2])), ['RO1', 'RO3', 'RO4', 'RO6']);
});
ok('IR 탭 작업내용은 사고정비만', () => {
  assert.deepStrictEqual(plain(rows('ir').map(r => r[15])),
    ['휠 교환 / =머플러', '(DMS 사고정비 입력 전)', '(DMS 사고정비 입력 전)', '(진단점검 외 사고정비 작업 없음)']);
  assert.strictEqual(bp.deptIrCell_(['=머플러']), "'=머플러");
});
ok('판금 탭은 그대로', () => {
  assert.deepStrictEqual(plain(rows('body').map(r => [r[2], r[15]])), ['RO1', 'RO2', 'RO7'].map(r => [r, '[판금] 후범퍼 [IR] x']));
});
console.log('\n' + t + '개 통과');
