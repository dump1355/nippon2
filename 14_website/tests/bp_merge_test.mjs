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

// 금일입고 표시
{
  const now = new Date(2026, 11, 11, 17, 0);
  if (!BpMerge.isToday('12-11 10:40', now) || !BpMerge.isToday('2026-12-11 14:21', now)) throw new Error('isToday');
  if (BpMerge.isToday('12-10 10:40', now) || BpMerge.isToday('2025-12-11 09:00', now) || BpMerge.isToday('', now)) throw new Error('isToday false');
  const d = { frozen: 3, merges: [[1, 0, 1, 2]], rows: [
    ['도장', '', '', ''],
    ['전체 2대', '', '오늘 출고 1대', ''],
    ['RO번호', '입고일시', '차량번호', '출고'],
    ['RO1', '12-11 09:00', '12가3456', '12-12'],
    ['RO2', '12-01 09:00', '34나5678', '12-11'],
  ] };
  const s = BpMerge.markToday(d, { H: 2, head: d.rows[2].map(v => v.replace(/\s+/g, '')) }, now);
  if (s.size !== 1 || !s.has(3)) throw new Error('markToday rows');
  if (d.rows[1][3] !== '금일입고 1대') throw new Error('chip ' + JSON.stringify(d.rows[1]));
  console.log('today ok');
}

// 공정 흐름
{
  const F = o => BpMerge.flowOne(Object.assign({ need: { 판금: true, 도장: true, IR: true }, dms: {}, paintState: '', last: { dept: '', state: '' }, washed: false, gajung: false, invoice: false }, o));
  const L = o => F(o).label;
  const eq = (a, b, m) => { if (a !== b) throw new Error(m + ': ' + a + ' != ' + b); };
  eq(L({}), '작업 대기', '시작 전');
  eq(L({ dms: { 판금: '작업중' }, last: { dept: '판금', state: '작업 중' } }), '견적·탈착', '탈착');
  eq(L({ dms: { 판금: '작업완료' }, last: { dept: '판금', state: '완료' } }), '도장 대기', '탈착 끝');
  eq(L({ need: { 판금: false, 도장: true, IR: false } }), '도장 대기', '단순교환은 도장부터');
  const p = F({ dms: { 판금: '작업완료', 도장: '작업중', IR: '작업중' }, paintState: '하지작업중', last: { dept: '도장', state: '작업 중' } });
  eq(p.label, '하도', '도장 중'); eq(p.paintSteps.map(x => x.st).join(), 'now,wait,wait', '하도 점'); eq(p.steps[3].st, 'now', '사고정비 병행'); eq(p.steps[0].st, 'done', '탈착 끝남');
  eq(L({ dms: { 도장: '작업완료' }, last: { dept: '도장', state: '완료' } }), '조립 대기', '도장 끝');
  eq(L({ dms: { 도장: '작업완료', 판금: '작업중' }, last: { dept: '판금', state: '작업 중' } }), '조립·진단', '조립');
  eq(L({ dms: { 도장: '작업완료', 판금: '작업완료' }, last: { dept: '판금', state: '완료' } }), '사고정비 대기', '조립 끝');
  eq(L({ need: { 판금: true, 도장: true, IR: false }, dms: { 도장: '작업완료', 판금: '작업완료' }, last: { dept: '판금', state: '완료' } }), '세차 대기', 'IR 없음');
  eq(L({ dms: { 도장: '작업완료', IR: '작업중' }, last: { dept: '사고정비', state: '작업 중' } }), '사고정비', 'IR');
  eq(L({ washed: true }), '출고·가정산 대기', '세차 끝');
  eq(L({ washed: true, gajung: true }), '인보이스 대기', '가정산 끝');
  const done = F({ washed: true, gajung: true, invoice: true });
  eq(done.label, '완료', '끝'); eq(done.steps[5].st, 'done', '모두 끝');
  const q = F({ dms: { 판금: '작업완료', 도장: '작업중' }, paintState: '광택대기' });
  eq(q.label, '광택 대기', '광택 대기'); eq(q.paintSteps.map(x => x.st).join(), 'done,done,wait', '광택 대기 점');
  eq(L({ dms: { 판금: '작업완료', 도장: '작업중' }, paintState: '도장중' }), '상도', '상도');
  // 부서 탭에서 세차 끝난 차 빼기
  const d = { frozen: 2, merges: [], widths: [80, 80], tab: '도장', rows: [['전체 2대', ''], ['차량번호', '공정'], ['12가3456', '하도'], ['34나5678', '인보이스 대기']], st: [[0, 0], [0, 0], [0, 0], [0, 0]] };
  d.flow = new Map([[2, { idx: 1 }], [3, { idx: 5 }]]);
  const h = BpMerge.hideWashed(d);
  eq(h.rows.length, 3, '세차 끝난 차 뺌'); eq(h.rows[0][0], '전체 1대', '다시 셈'); eq(h.flow.get(2).idx, 1, '줄 번호 다시');
  const w = BpMerge.washedTab(Object.assign({}, d, { frozen: 2, styles: [] }));
  eq(w.rows.length, 2, '출고 대기만'); eq(w.rows[1][0], '34나5678', '출고 대기 차'); eq(w.flow.get(1).idx, 5, '흐름 유지');
  eq(L({ dms: { 판금: '작업완료', 도장: '작업완료' }, paintState: '상도', last: { dept: '도장', state: '완료' } }), '상도', '도장 탭 상도가 DMS 완료보다 먼저');
  // 도장 항목별 단계 (1 하도, 2 상도, 3 광택, 4 완료)
  const items = ['범퍼', '휀다', '도어'];
  const pm = BpMerge.paintMarkSummary({ 범퍼: 1, 휀다: 2, 도어: 3 }, items);
  eq(pm.n.join(), '1,1,1,0', '항목 셈');
  const mix = F({ dms: { 판금: '작업완료', 도장: '작업완료' }, pm });
  eq(mix.label, '하도 1 · 상도 1 · 광택 1', '섞인 단계'); eq(mix.idx, 1, '아직 도장');
  eq(mix.paintSteps.map(x => x.st).join(), 'now,now,now', '섞인 점');
  eq(F({ pm: BpMerge.paintMarkSummary({ 범퍼: 4, 휀다: 3 }, items) }).label, '광택 1 · 완료 1', '일부 완료');
  const all = F({ dms: { 판금: '작업완료' }, pm: BpMerge.paintMarkSummary({ 범퍼: 4, 휀다: 4, 도어: 4 }, items) });
  eq(all.steps[1].st, 'done', '모두 완료 = 도장 끝'); eq(all.label, '조립 대기', '다음 공정');
  console.log('flow ok');
}
