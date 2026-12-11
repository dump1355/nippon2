// node tests/bp_merge_test.mjs — 완료 기준(작업완료 TRUE + 인보이스 일시)과 부서 탭 합치기 확인
import assert from 'node:assert/strict';
await import('../web/bp-merge.js');
const M = globalThis.BpMerge;
const S = [['#ffffff', '#000000', '0', 10, 'left']];
const mk = (rows, frozen) => ({ ok: true, frozen, widths: rows[0].map(() => 80), rows, st: rows.map(r => r.map(() => 0)), styles: S, merges: [] });
const cs = mk([
  ['요약', '', '', '', '', ''],
  ['차량번호', 'RO번호', '담당SA', '판금작업자', '작업내용', '작업완료', '가정산'].slice(0, 6).concat([]),
], 2);
cs.rows[1] = ['차량번호', 'RO번호', '담당SA', '판금작업자', '작업내용', '작업완료', '가정산'];
cs.rows.push(
  ['11가1111', 'RO1', '장성환', '', '[판금] 범퍼 [도장] 범퍼', 'FALSE', '가정산 -\n인보이스 -'],
  ['22나2222', 'RO2', '이승윤', '김', '[판금] 휀더', 'TRUE', '가정산 12/10 10:00\n인보이스 12/10 11:00'],
  ['33다3333', 'RO3', '양영준', '', '[IR] 점검', 'TRUE', '가정산 12/11 10:00\n인보이스 -'],
  ['44라4444', 'RO4', '장용천', '', '[판금] 문', 'TRUE', '가정산 12/11 09:00\n인보이스 12/11 09:30'],
);
cs.widths = new Array(7).fill(80); cs.st = cs.rows.map(r => r.map(() => 0));
cs.rows[0] = ['요약', '', '', '', '', '', ''];

const act = M.activeOnly(cs);
assert.deepEqual(act.rows.slice(2).map(r => r[0]), ['11가1111', '33다3333']);

const tab = mk([['판금', '', '', ''], ['차량번호', 'RO번호', '담당SA', '작업내용'], ['22나2222', 'RO2', '이승윤', '휀더']], 2);
const pan = M.augmentDept(tab, cs, '판금');
assert.deepEqual(pan.rows.slice(2).map(r => r[0]), ['11가1111']); // RO2는 완료라 빠지고 RO1이 덧붙음
assert.equal(pan.rows[2][2], '장성환');
assert.equal(pan.st.length, pan.rows.length);

const done = M.doneTab(cs);
assert.deepEqual(done.rows.slice(1).map(r => r[0]), ['44라4444', '22나2222']); // 인보이스 최근 순
console.log('bp_merge ok');

// 위 숫자 다시 세기
const t2 = { ok: true, frozen: 3, widths: [1, 1, 1, 1, 1], styles: S, merges: [],
  rows: [['판금', '', '', '', ''], ['전체 1대', '30일 넘음 0대', '오늘 출고 0대', '작업자 미입력 0대', 'F/L 0대'],
    ['차량번호', '체류일', '출고일', '작업자 (입력)', 'F/L'],
    ['11가1111', '31', '2026-12-11', '', 'F/L'], ['22나2222', '3', '12-11', '김', '']] };
t2.st = t2.rows.map(r => r.map(() => 0));
const hd = { H: 2, head: t2.rows[2].map(x => x.replace(/\s+/g, '')) };
M.recount(t2, hd, new Date(2026, 11, 11));
assert.deepEqual(t2.rows[1], ['전체 2대', '30일 넘음 1대', '오늘 출고 2대', '작업자 미입력 1대', 'F/L 1대']);
console.log('recount ok');
