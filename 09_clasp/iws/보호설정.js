/**
 * 계양B/P 작업현황(IWS_CarStock) — 시트 보호 계획 (12/02). 엔진은 보호.js (SA 시트와 같은 파일).
 *
 * 사람이 적는 칸 = deptOnEdit 이 저장하는 칸(DEPT.TABS[...].inputs) + 부서 탭 2행 '새로고침' 체크.
 *   판금·IR 탭: 판금작업자 / 추가작업/BODY / 전달사항(입력)   도장 탭: 순서 / 작업상태 / SP / 도장작업자 / 전달사항 / 특이사항
 * 부서 탭은 5분마다 소유자 계정(트리거)이 다시 쓰고, deptOnEdit 도 설치형 트리거라 소유자 권한으로 돌아서 잠겨 있어도 저장됨.
 * 나머지(Car Stock통합, 현황판, DMS 탭, 부서전달 보관 탭 등)는 자동으로만 써짐 → 잠금.
 *
 * 확인 필요: Car Stock통합에서 사람이 직접 적는 칸이 있는지 (지금은 판금작업자·도장작업자·추가작업/BODY 세 칸을 열어 둠).
 */
function protSpreadsheet_() { return SpreadsheetApp.getActiveSpreadsheet() || SpreadsheetApp.openById(DEPT.CARSTOCK_ID); }

function protPlan_(ss) {
  function all(tab, optional) { return { tab: tab, mode: 'all', optional: !!optional }; }
  var plan = [];
  // Car Stock통합: 자동으로만 써짐 (사용자 확인 12/02) → 전체 잠금. 사람 입력은 판금·도장·IR 탭에서
  plan.push(all(CSI.SHEET));
  DEPT.DEPTS.forEach(function (k) {
    var spec = DEPT.TABS[k];
    plan.push({
      tab: k, mode: 'open',
      open: [{ cols: Object.keys(spec.inputs).map(Number), headRow: DEPT.FIRST - 1, from: DEPT.FIRST, label: k + ' 입력 ' },
             { cell: [2, spec.refresh, 1, 1], label: '새로고침 체크' }],
      check: function (ss2, sh) {                     // deptOnEdit 과 같은 점검: 칸 구성이 아직 안 바뀐 탭이면 칸 번호가 어긋나므로 잠그지 않음
        var inH = String(sh.getRange(DEPT.FIRST - 1, spec.inAt).getDisplayValue()).trim();
        if (!/^입고일(시)?$/.test(inH)) return '입고일시 칸 위치가 달라 입력 칸 번호를 믿을 수 없음';
        if (spec.note && String(sh.getRange(DEPT.FIRST - 1, spec.note.col).getDisplayValue()).trim() !== deptNoteHead_(spec)) return '전달사항(입력) 칸 위치가 달라 입력 칸 번호를 믿을 수 없음';
        return '';
      }
    });
  });
  [SHEET_NAME, 'DMS작업현황', 'DMS작업조회', DEPT.NOTE_SHEET, DEPT.NOTE_LOG, '백업_CarStock_1125', PROT.BACKUP_TAB].forEach(function (n) { plan.push(all(n, true)); });
  return plan;
}
