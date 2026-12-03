/**
 * (11/30 사용자 승인) IWS 주작업자를 지금 공정의 작업자로 자동 변경
 *
 * 판정: DMS작업에서 '작업중'인 부서가 판금만 → 판금 작업자, 도장만 → 도장 작업자. 판금·도장 동시, IR만, 작업 중 아님 → 안 바꿈.
 * 작업자: 통합목록의 그 공정 작업자 칸(판금작업자/도장작업자)에 적힌 값이 먼저, 비어 있으면 DMS 작업중 작업자.
 * IWS에 쓰는 것은 크롬 확장(11_IWS위치연동)이고, 여기서는 무엇을 바꿀지 정하고 기록합니다.
 * 결과 확인: 다음에 올라온 IWS 값이 바꾼 값과 같으면 '완료'. 3번 보내도 안 바뀌면 '실패'. 그 사이 다른 값이 되면 '건너뜀'.
 * 같은 판정은 한 번만 보냅니다. 그 뒤에 사람이 IWS에서 고친 값은 공정·작업자가 바뀌기 전까지 덮어쓰지 않습니다.
 * 끄기: '설정' 탭 'IWS 작업자 자동' = 끔
 */
var IWSW = {
  TAB: 'IWS작업자',
  COLS: ['시각', 'RO번호', '차량번호', '공정', '작업자', '변경 전', '변경 후', '상태', '시도', '메시지'],
  SET_KEY: 'IWS 작업자 자동',
  DMS_STALE_MIN: 40,     // DMS 작업현황이 이보다 오래됐으면 안 바꿈
  MAX_TASKS: 20,         // 한 번에 바꾸는 최대 대수
  MAX_TRY: 3,            // 같은 값을 다시 시도하는 최대 횟수
  MAX_LEN: 10,           // IWS 주작업자 칸 최대 글자 수
  KEEP: 3000             // 기록 줄 수
};

function iwswSheet_() {
  var ss = SpreadsheetApp.getActive();
  var sh = ss.getSheetByName(IWSW.TAB);
  if (!sh) sh = ss.insertSheet(IWSW.TAB, ss.getSheets().length);
  if (sh.getRange(1, 1).getValue() !== IWSW.COLS[0]) {
    sh.getRange(1, 1, 1, IWSW.COLS.length).setValues([IWSW.COLS]).setFontWeight('bold').setBackground('#D9D9D9');
    sh.setFrozenRows(1);
  }
  return sh;
}

// 설정 줄이 없으면 '켬'으로 만듦 (줄은 있는데 값이 '켬'이 아니면 끔)
function iwswOn_() {
  var sh = SpreadsheetApp.getActive().getSheetByName(CFG.SET), n = sh.getLastRow();
  var v = n ? sh.getRange(1, 1, n, 2).getDisplayValues() : [];
  for (var i = 0; i < v.length; i++) if (String(v[i][0]).trim() === IWSW.SET_KEY) return String(v[i][1]).trim() === '켬';
  sh.getRange(n + 1, 1, 1, 3).setValues([[IWSW.SET_KEY, '켬', "지금 공정 작업자를 IWS 주작업자 칸에 자동 반영. '끔'으로 바꾸면 멈춤"]]);
  return true;
}
// '김지훈B, 신수민' → ['김지훈', '신수민'] (이름 뒤 영문은 빼고, 한글 이름만)
function iwswNames_(s) {
  var out = [];
  String(s || '').split(/[,·\/\s+&]+/).forEach(function (x) {
    var n = x.replace(/[A-Za-z]+$/, '');
    if (/^[가-힣]{2,4}$/.test(n) && out.indexOf(n) < 0) out.push(n);      // 사람 이름 모양만
  });
  return out;
}
// 칸 길이 안에 들어가는 이름만 고름 (붙여 쓴 것이 IWS에 들어갈 값)
function iwswFit_(names) {
  var s = '', used = [];
  names.forEach(function (n) { if ((s + n).length <= IWSW.MAX_LEN) { s += n; used.push(n); } });
  return used;
}
// 지금 IWS 값이 이미 같은 사람들이면 true (순서·영문 꼬리는 무시)
function iwswSame_(cur, names) {
  var c = String(cur || '').replace(/[A-Za-z\s,]/g, ''), used = names.filter(function (n) { return c.indexOf(n) >= 0; });
  return used.length === names.length && c.length === names.join('').length;
}

/* DMS작업 → { ro: { '판': [작업중 작업자], '도': [...], jobs: { '판': [작업명], '도': [...] } } } (작업중인 줄만). 자료가 오래됐으면 null */
function iwswDms_() {
  var sh = SpreadsheetApp.openById(CFG.INTAKE_ID).getSheetByName('DMS작업');
  if (!sh || sh.getLastRow() < 2) return null;
  var v = sh.getRange(2, 1, sh.getLastRow() - 1, 10).getDisplayValues(), latest = 0, map = {}, jobs = {};
  v.forEach(function (r) {
    var m = String(r[8]).match(/(\d{4})\D+(\d{1,2})\D+(\d{1,2})\D+(\d{1,2}):(\d{2})/);
    if (m) latest = Math.max(latest, new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]).getTime());
    var ro = String(r[0]).trim(), dep = String(r[2]).trim();
    if (!ro || (dep !== '판' && dep !== '도')) return;
    if (String(r[4]).trim() !== '작업중') return;
    // 작업명: 'Body - 후범퍼 보수 / 번호판 교환' → 항목별로 모음 (작업내용 자동 입력에 씀, 지금 작업중인 줄만)
    var list = jobs[ro + '|' + dep] || (jobs[ro + '|' + dep] = []);
    String(r[5] || '').replace(/^\s*(Body|Paint|IR)\s*-\s*/i, '').replace(/\s+/g, ' ').trim().split(/\s*\/\s*/)
      .forEach(function (x) { if (x && list.indexOf(x) < 0) list.push(x); });
    var o = map[ro] || (map[ro] = { jobs: {} });
    (o[dep] = o[dep] || []).push(String(r[3]));
  });
  if (!latest || Date.now() - latest > IWSW.DMS_STALE_MIN * 60000) return null;
  Object.keys(map).forEach(function (ro) { ['판', '도'].forEach(function (d) { map[ro].jobs[d] = jobs[ro + '|' + d] || []; }); });
  return map;
}

/* 통합목록의 차 → { ro: { plate, body, paint } } */
function iwswList_() {
  var sh = SpreadsheetApp.getActive().getSheetByName(CFG.MAIN), H = MAIN_HEAD, out = {};
  var n = sh.getLastRow() - H; if (n < 1) return out;
  var head = sh.getRange(H, 1, 1, sh.getLastColumn()).getValues()[0].map(function (x) { return String(x).trim(); });
  var iRo = head.indexOf('RO번호'), iCar = head.indexOf('차량번호'), iB = head.indexOf('판금작업자'), iP = head.indexOf('도장작업자');
  if (iRo < 0 || iCar < 0) return out;                  // 작업자 칸이 없으면 DMS 작업자를 씀
  sh.getRange(H + 1, 1, n, head.length).getDisplayValues().forEach(function (r) {
    var ro = String(r[iRo]).trim(); if (ro) out[ro] = { plate: iwsPlate_(r[iCar]), body: r[iB], paint: r[iP] };
  });
  return out;
}

/* 확장이 보낸 IWS 재고(rows: ro, plate, worker, jobs)를 보고 바꿀 목록을 만듦. 부르는 쪽이 잠금을 잡고 있어야 함 */
function iwswPlan_(rows, dms) {
  if (!iwswOn_()) return { tasks: [], note: '끔' };
  if (dms === undefined) dms = iwswDms_();
  if (!dms) return { tasks: [], note: 'DMS 작업현황이 오래됨' };
  var list = iwswList_();
  var sh = iwswSheet_(), n = sh.getLastRow() - 1;
  var log = n > 0 ? sh.getRange(2, 1, n, IWSW.COLS.length).getDisplayValues() : [];
  var last = {}; log.forEach(function (r, i) { last[r[1]] = i; });
  var now = Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd HH:mm');
  var tasks = [], add = [];
  rows.forEach(function (r) {
    var ro = String(r.ro || '').trim(), car = list[ro], w = dms[ro];
    if (!ro || !car || !w || Number(r.jobs) !== 1) return;                  // 통합목록에 있고, IWS에 한 줄뿐인 RO만
    if (car.plate !== iwsPlate_(r.plate)) return;
    var isBody = !!w['판'], isPaint = !!w['도'];
    if (isBody === isPaint) return;                                         // 동시 작업 또는 판금·도장 아님
    var stage = isBody ? '판금' : '도장';
    var names = iwswNames_(isBody ? car.body : car.paint);
    if (!names.length) names = iwswNames_((isBody ? w['판'] : w['도']).join(','));
    var used = iwswFit_(names), to = used.join(''); if (!to) return;
    var cur = String(r.worker || '');
    var i = last[ro], p = i === undefined ? null : log[i];
    var samePlan = p && p[3] === stage && p[6] === to;
    if (iwswSame_(cur, used)) {
      if (samePlan && (p[7] === '완료' || p[7] === '같음')) return;
      if (samePlan && p[7] === '보냄') { sh.getRange(i + 2, 8, 1, 3).setValues([['완료', p[8], 'IWS에서 확인']]); return; }
      add.push([now, ro, car.plate, stage, used.join(', '), cur, to, '같음', '0', '']);
      return;
    }
    if (samePlan && (p[7] === '완료' || p[7] === '같음' || p[7] === '건너뜀')) return;   // 이미 한 번 맞춘 것 → 사람이 고친 값은 그대로 둠
    if (samePlan && cur !== p[5]) {                                         // 보낸 뒤 IWS 값이 다른 값으로 바뀜 → 누가 고친 것이므로 다시 쓰지 않음
      sh.getRange(i + 2, 8, 1, 3).setNumberFormat('@').setValues([['건너뜀', p[8], 'IWS 값이 그 사이 바뀜: ' + iwsText_(cur)]]);
      return;
    }
    var tries = samePlan ? Number(p[8]) || 0 : 0;
    if (tries >= IWSW.MAX_TRY) {                                            // 여러 번 써도 안 바뀜 → 그만두고 표시
      if (p[7] !== '실패') sh.getRange(i + 2, 8, 1, 3).setNumberFormat('@').setValues([['실패', p[8], 'IWS 값이 바뀌지 않음 (수정 불가 RO 등)']]);
      return;
    }
    if (tasks.length >= IWSW.MAX_TASKS) return;
    tasks.push({ ro: ro, plate: car.plate, from: cur, to: to });
    if (samePlan) sh.getRange(i + 2, 1, 1, 10).setNumberFormat('@').setValues([[now, ro, car.plate, stage, used.join(', '), cur, to, '보냄', String(tries + 1), '']]);
    else add.push([now, ro, car.plate, stage, used.join(', '), cur, to, '보냄', '1', '']);
  });
  if (add.length) {
    var at = sh.getLastRow() + 1;
    if (sh.getMaxRows() < at + add.length) sh.insertRowsAfter(sh.getMaxRows(), at + add.length - sh.getMaxRows());
    sh.getRange(at, 1, add.length, IWSW.COLS.length).setNumberFormat('@').setValues(add);
    var extra = sh.getLastRow() - 1 - IWSW.KEEP;
    if (extra > 0) sh.deleteRows(2, extra);
  }
  return { tasks: tasks, note: '' };
}
