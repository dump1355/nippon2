/**
 * (11/30 사용자 요청) IWS '작업내용' 칸에 지금 공정의 DMS 작업명을 넣음 (최대 50자)
 *
 * 공정 판정은 작업자와 같음: DMS 작업중이 판금만 → 판금 작업명, 도장만 → 도장 작업명. 동시·IR·작업 중 아님 → 안 넣음.
 * 쓰는 조건: IWS 칸이 비어 있거나, 지금 값이 여기서 자동으로 넣은 글일 때만. 사람이 적거나 고친 글은 건드리지 않음.
 * 사람이 자동으로 넣은 글을 지우면, 공정이나 작업명이 바뀌기 전까지 다시 넣지 않음.
 * 기록: 'IWS작업내용' 탭.  끄기: '설정' 탭 'IWS 작업내용 자동' = 끔
 */
var IWSC = {
  TAB: 'IWS작업내용',
  COLS: ['시각', 'RO번호', '차량번호', '공정', '변경 전', '변경 후', '상태', '시도', '메시지'],
  SET_KEY: 'IWS 작업내용 자동',
  MAX_LEN: 50,           // IWS 작업내용 칸 최대 글자 수
  MAX_TASKS: 20,
  MAX_TRY: 3,
  KEEP: 3000
};

function iwscSheet_() {
  var ss = SpreadsheetApp.getActive();
  var sh = ss.getSheetByName(IWSC.TAB);
  if (!sh) sh = ss.insertSheet(IWSC.TAB, ss.getSheets().length);
  if (sh.getRange(1, 1).getValue() !== IWSC.COLS[0]) {
    sh.getRange(1, 1, 1, IWSC.COLS.length).setValues([IWSC.COLS]).setFontWeight('bold').setBackground('#D9D9D9');
    sh.setFrozenRows(1);
  }
  return sh;
}

function iwscOn_() {
  var sh = SpreadsheetApp.getActive().getSheetByName(CFG.SET), n = sh.getLastRow();
  var v = n ? sh.getRange(1, 1, n, 2).getDisplayValues() : [];
  for (var i = 0; i < v.length; i++) if (String(v[i][0]).trim() === IWSC.SET_KEY) return String(v[i][1]).trim() === '켬';
  sh.getRange(n + 1, 1, 1, 3).setValues([[IWSC.SET_KEY, '켬', "지금 공정의 DMS 작업명을 IWS 작업내용 빈칸에 넣음. '끔'으로 바꾸면 멈춤"]]);
  return true;
}

// 항목을 ' / ' 로 이어 50자까지. 첫 항목부터 넘치면 쉼표·빈칸에서 자름
function iwscText_(items) {
  var s = '';
  for (var i = 0; i < items.length; i++) {
    var x = noPersonal_(items[i]).replace(/\s+/g, ' ').replace(/^[\s=+]+/, '').trim();
    if (!x) continue;
    var next = s ? s + ' / ' + x : x;
    if (next.length <= IWSC.MAX_LEN) { s = next; continue; }
    if (!s) {
      var cut = x.substring(0, IWSC.MAX_LEN + 1), at = Math.max(cut.lastIndexOf(','), cut.lastIndexOf(' '));
      s = (at >= 20 ? x.substring(0, at) : x.substring(0, IWSC.MAX_LEN)).replace(/[\s,\/]+$/, '');
    }
    break;
  }
  return s;
}

/* rows: ro, plate, jobs, contents(지금 IWS 값). 부르는 쪽이 잠금을 잡고 있어야 함 */
function iwscPlan_(rows, dms) {
  if (!iwscOn_()) return { tasks: [], note: '끔' };
  if (dms === undefined) dms = iwswDms_();
  if (!dms) return { tasks: [], note: 'DMS 작업현황이 오래됨' };
  var list = iwswList_();
  var sh = iwscSheet_(), n = sh.getLastRow() - 1;
  var log = n > 0 ? sh.getRange(2, 1, n, IWSC.COLS.length).getDisplayValues() : [];
  var last = {}; log.forEach(function (r, i) { last[r[1]] = i; });
  var now = Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd HH:mm');
  var tasks = [], add = [];
  function mark(i, state, tries, msg) { sh.getRange(i + 2, 7, 1, 3).setNumberFormat('@').setValues([[state, tries, msg]]); }
  rows.forEach(function (r) {
    var ro = String(r.ro || '').trim(), car = list[ro], w = dms[ro];
    if (!ro || !car || Number(r.jobs) !== 1 || car.plate !== iwsPlate_(r.plate)) return;
    var cur = String(r.contents == null ? '' : r.contents);
    var i = last[ro], p = i === undefined ? null : log[i];
    if (p && p[2] !== car.plate) p = null;                                  // 같은 RO번호라도 다른 차의 기록은 안 씀
    if (p && p[6] === '보냄' && cur === p[5]) { mark(i, '완료', p[7], 'IWS에서 확인'); p[6] = '완료'; }
    if (!w || !!w['판'] === !!w['도']) return;                              // 동시 작업 또는 판금·도장 작업중 아님
    var stage = w['판'] ? '판금' : '도장';
    var to = iwscText_(w.jobs[w['판'] ? '판' : '도']); if (!to || cur === to) return;
    var samePlan = p && p[3] === stage && p[5] === to;
    if (samePlan) {
      if (p[6] !== '보냄') return;                                           // 이미 한 번 넣은 것 → 사람이 지우거나 고치면 그대로 둠
      if (cur !== p[4]) { mark(i, '건너뜀', p[7], 'IWS 글이 그 사이 바뀜'); return; }
      var tries = Number(p[7]) || 0;
      if (tries >= IWSC.MAX_TRY) { mark(i, '실패', p[7], 'IWS 값이 바뀌지 않음 (수정 불가 RO 등)'); return; }
    } else {
      var ours = p && p[6] === '완료' && cur === p[5];                       // 우리가 넣은 글 그대로
      if (cur.trim() && !ours) return;                                       // 사람이 적은 글
    }
    if (tasks.length >= IWSC.MAX_TASKS) return;
    tasks.push({ ro: ro, plate: car.plate, from: cur, to: to });
    if (samePlan) sh.getRange(i + 2, 1, 1, 9).setNumberFormat('@').setValues([[now, ro, car.plate, stage, cur, to, '보냄', String((Number(p[7]) || 0) + 1), '']]);
    else add.push([now, ro, car.plate, stage, cur, to, '보냄', '1', '']);
  });
  if (add.length) {
    var at = sh.getLastRow() + 1;
    if (sh.getMaxRows() < at + add.length) sh.insertRowsAfter(sh.getMaxRows(), at + add.length - sh.getMaxRows());
    sh.getRange(at, 1, add.length, IWSC.COLS.length).setNumberFormat('@').setValues(add);
    var extra = sh.getLastRow() - 1 - IWSC.KEEP;
    if (extra > 0) sh.deleteRows(2, extra);
  }
  return { tasks: tasks, note: '' };
}
