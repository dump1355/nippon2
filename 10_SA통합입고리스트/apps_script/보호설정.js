/**
 * SA 통합 입고리스트 — 시트 보호 계획 (12/02). 엔진은 보호.js.
 *
 * 탭마다: 전부 잠금(mode 'all') 또는 잠금 + 사람이 적는 칸만 열기(mode 'open').
 * 사람이 적는 칸 = 코드(Code.js SA_KEEP·onEdit)가 'SA가 직접 적는다'고 정해 둔 칸:
 *   컬러코드 / F/L / XEV / Recall / 일반·리콜 관련 작업내용, 통합목록 노란 타겟 칸(C9), 타겟 탭 '타겟' 칸(다음 달 미리 적기).
 * 나머지는 10분 갱신·웹 앱(소유자 계정)이 쓰는 칸 → 잠금.
 *
 * 아직 정하지 않은 것(확인 뒤 여기 한 줄만 고치면 됨): 카톡전달·카톡방·설정 탭은 '카톡 전송 설정'이라 이번엔 손대지 않음(계획에 넣지 않음).
 */
function protSpreadsheet_() { return SpreadsheetApp.getActive(); }

function protPlan_(ss) {
  function all(tab, optional) { return { tab: tab, mode: 'all', optional: !!optional }; }
  // 목록 탭: 머리글 이름으로 SA 입력 칸을 찾아 그 아래 줄만 열기
  function list(tab, headRow, extra) {
    var it = { tab: tab, mode: 'open', open: [{ heads: SA_KEEP, headRow: headRow }] };
    if (extra) it.open = it.open.concat(extra);
    return it;
  }
  var plan = [];
  // 통합목록: SA 입력 5칸 + 위쪽 노란 타겟 칸(C9:D9 합친 칸)
  plan.push(list(CFG.MAIN, MAIN_HEAD, [{ cell: [TOP_ROWS + 2, 3, 1, 2], label: '이번 달 타겟 (노란 칸)' }]));
  // 담당SA 탭 4개: SA가 여기서 적으면 onEdit 이 통합목록으로 옮김 (옮기는 쪽도 열려 있어야 함)
  SA_NAMES.forEach(function (nm) { plan.push(list(nm, SA_HEAD)); });
  // 완료차량: 자동으로만 써짐 (사용자 확인 12/02) → 전체 잠금
  plan.push(all(CFG.DONE));
  // 구역 탭(FILTER 수식)·체크 모음·기록·DMS·IWS 탭은 자동으로만 써짐
  SECTIONS.forEach(function (n) { plan.push(all(n)); });
  MARK_TABS.forEach(function (m) { plan.push(all(m.name)); });
  [CFG.LOG, CFG.DMS, IWS.TAB, IWSW.TAB, IWSC.TAB, '세차방반영기록', '현황판', PROT.BACKUP_TAB].forEach(function (n) { plan.push(all(n, true)); });
  // 타겟 탭: '타겟' 칸은 사람이 다음 달 것을 미리 적음. 월·보험 총계·조회시각은 자동
  plan.push({ tab: TG.TAB, mode: 'open', open: [{ heads: ['타겟'], headRow: 1 }] });
  return plan;
}
