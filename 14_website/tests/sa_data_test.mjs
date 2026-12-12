// node tests/sa_data_test.mjs — 통합목록 → 화면 변환 시험 (가짜 줄 사용)
import { createRequire } from 'module';
import assert from 'assert/strict';
const require = createRequire(import.meta.url);
const S = require('../web/sa-data.js');

const cols = ['구역', '차량번호', 'RO번호', '담당SA', '숙박일', '작업완료', '보험사1', '판금 전달사항', '새칸'];
const rows = [
  ['작업중', '12가 3456', 'R1', '김', '15', 'FALSE', 'A화재', '범퍼', 'x'],
  ['금일입고', '34나7890', 'R2', '이', '0', 'FALSE', '', '', ''],
  ['세차·출고대기', '56다 1111', 'R3', '김', '9', 'TRUE', '', '', ''],
  ['작업중', '78라 2222', 'R4', '', '3', 'FALSE', '', '', ''],
];
const data = { updated: '12/11 10:00', cols, rows };

const home = S.build('sa-home', data);
assert.equal(home.cards[0][1], '4대');
assert.equal(home.rows[0][home.cols.indexOf('차량번호')], '12가 3456'); // 숙박일 많은 순
assert.deepEqual(home.bars.items.find(b => b[0] === '작업중').slice(0, 2), ['작업중', 2]);
assert.ok(!home.cols.includes('새칸'));            // 목록엔 정해진 칸만
assert.ok(home.full.cols.includes('새칸'));        // 내려받기엔 전부

const work = S.build('sa-work', data);
assert.equal(work.rows.length, 2);
assert.equal(work.rows[0][work.cols.indexOf('숙박일')], '15');

const list = S.build('sa-list', data);
assert.equal(list.rows[2][list.cols.indexOf('작업완료')], '✔');
assert.equal(list.rows[0][list.cols.indexOf('작업완료')], '');
assert.equal(list.cards[1][1], '1대');

const person = S.build('sa-person', data);
assert.deepEqual(person.rows[0].slice(0, 2), ['김', '2']);
assert.ok(person.rows.some(r => r[0] === '(미지정)'));

assert.deepEqual(S.counts(data), { 'sa-list': 4, 'sa-today': 1, 'sa-work': 2, 'sa-seon': 0, 'sa-out': 1 });

const car = S.car('34나 7890', data);                 // 띄어쓰기 달라도 찾음
assert.equal(car.plate, '34나7890');
const c1 = S.car('12가3456', data);
assert.deepEqual(c1.groups.map(g => g[0]), ['차·일정', '보험', '전달사항', '그 밖']);
assert.equal(S.car('없는차', data), null);
assert.equal(S.build('bp-cs', data), null);
console.log('sa_data_test: 모두 통과');
