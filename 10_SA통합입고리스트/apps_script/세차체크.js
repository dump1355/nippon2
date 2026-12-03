/**
 * (12/03 사용자 결정) 세차방 작업완료 체크를 [계양]26년 사고 입고리스트 대신 이 시트의 '세차완료' 탭에 기록.
 * PC 세차방 감시(01_세차방감시\wash_watch.ps1)가 웹 앱 action 으로 부름:
 *   wash_check&plate=번호  → 그 차의 가장 최근 사고수리 RO 를 '세차완료' 탭에 한 줄 추가하고, 업무현황 엑셀에 넣을 정보(info)를 돌려줌
 *   wash_plates            → 최근 사고수리 차량번호 목록 (뒤 4자리 찾기·번호 보정용)
 * 작업완료 칸은 buildRows_ 가 이 탭을 읽어 채움 (readWashDone_). 입고리스트는 처음 한 번 옛 체크를 옮겨 올 때만 읽고 그 뒤로는 안 씀.
 * 부위 판정은 세차부위.js (순수 함수, node 시험).
 */
var WASH_TAB = '세차완료';
var WASH_HEAD = ['체크시각', 'RO번호', '차량번호', '입고일', '메시지', '출처'];

function washSheet_() {
  var ss = SpreadsheetApp.getActive();
  var sh = ss.getSheetByName(WASH_TAB);
  if (!sh) {
    sh = ss.insertSheet(WASH_TAB);
    sh.getRange(1, 1, 1, WASH_HEAD.length).setValues([WASH_HEAD]).setFontWeight('bold').setBackground('#D9D9D9');
    sh.setFrozenRows(1);
    sh.getRange('A:F').setNumberFormat('@');
  }
  return sh;
}

// 처음 한 번: 입고리스트 작업완료(O열)에 체크돼 있던 차를 '세차완료' 탭으로 옮겨 옴 (이미 체크된 줄이 사라져 구역이 뒤바뀌지 않게)
function washSeed_(sh) {
  var props = PropertiesService.getScriptProperties();
  if (props.getProperty('wash_seed_1203')) return;
  var ish = SpreadsheetApp.openById(CFG.INTAKE_ID).getSheetByName(CFG.INTAKE_SHEET);
  var F = CFG.INTAKE_FIRST_ROW, last = ish.getLastRow();
  var out = [], now = Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd HH:mm'), carry = '';
  if (last >= F) {
    var v = ish.getRange(F, 1, last - F + 1, 18).getValues();
    for (var i = 0; i < v.length; i++) {
      var a = v[i][0];
      if (a instanceof Date || /^\s*\d{1,2}\s*[\/.]\s*\d{1,2}\s*$/.test(String(a))) carry = a;
      if (!isTrue_(v[i][14])) continue;
      var ro = String(v[i][2]).trim(), car = String(v[i][3]).replace(/\s+/g, '');
      if (!ro && !car) continue;
      var d = parseDay_(v[i][17]) || parseDay_(carry);
      out.push([now, ro, car, d ? Utilities.formatDate(d, 'Asia/Seoul', 'yyyy-MM-dd') : '', '', '입고리스트 이전(12/03)']);
    }
  }
  if (out.length) sh.getRange(sh.getLastRow() + 1, 1, out.length, WASH_HEAD.length).setNumberFormat('@').setValues(out);
  props.setProperty('wash_seed_1203', now + ' ' + out.length + '건');
}

function washRead_() {   // → [{ro, car, day(ms)}]
  var sh = washSheet_();
  try { washSeed_(sh); } catch (err) { Logger.log('세차완료 옮겨오기 실패(다음에 다시): ' + err); }   // 옮기기는 마지막에 한 번에 쓰므로 실패하면 아무것도 안 쓰여 다시 해도 중복 없음
  var n = sh.getLastRow();
  if (n < 2) return [];
  return sh.getRange(2, 1, n - 1, WASH_HEAD.length).getValues().map(function (r) {
    var d = parseDay_(r[3]);
    return { ro: String(r[1]).trim(), car: String(r[2]).replace(/\s+/g, ''), day: d ? d.getTime() : 0, seed: /입고리스트 이전/.test(String(r[5])) };
  });
}

// 사고수리 RO 목록 (DMS_RO 탭): 접수일시 순서대로 [{ro, plate, in(Date), d(전체 줄 객체)}]
function washDmsRows_() {
  var sh = SpreadsheetApp.getActive().getSheetByName(CFG.DMS);
  if (!sh || sh.getLastRow() < 2) return [];
  var start = parseDay_(setting_('입고리스트 시작일')) || new Date(2026, 9, 1);
  var v = sh.getRange(2, 1, sh.getLastRow() - 1, DMS_COLS.length).getValues(), out = [];
  v.forEach(function (r) {
    var d = {}; DMS_COLS.forEach(function (c, i) { d[c] = r[i]; });
    var ro = String(d['RO번호']).trim();
    if (!/^RO/.test(ro) || String(d['서비스타입'] || '').trim() !== '사고수리' || /취소/.test(String(d['RO상태'] || ''))) return;
    var m = String(d['차량접수일시']).match(/(\d{4})\D+(\d{1,2})\D+(\d{1,2})(?:\D+(\d{1,2}):(\d{2}))?/);
    if (!m) return;
    var inT = new Date(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0));
    if (new Date(inT.getFullYear(), inT.getMonth(), inT.getDate()) < start) return;
    out.push({ ro: ro, plate: String(d['차량번호'] || '').replace(/\s+/g, ''), inT: inT, d: d });
  });
  out.sort(function (a, b) { return a.inT - b.inT; });
  return out;
}

function washPlates_() {
  var rows = washDmsRows_();
  if (!rows.length) return { ok: false, error: '사고수리 RO 를 못 읽음' };
  return { ok: true, rows: rows.map(function (r, i) { return { row: i + 1, plate: r.plate }; }) };
}

// 통합목록에서 RO번호로 차종코드·컬러코드·F/L·작업내용을 찾음 (머리글 이름으로)
function washMainInfo_(ro) {
  var sh = SpreadsheetApp.getActive().getSheetByName(CFG.MAIN), o = {};
  if (!sh || sh.getLastRow() < MAIN_HEAD + 1) return o;
  var W = sh.getLastColumn(), head = sh.getRange(MAIN_HEAD, 1, 1, W).getValues()[0].map(function (x) { return String(x).trim(); });
  var iRo = head.indexOf('RO번호');
  if (iRo < 0) return o;
  var v = sh.getRange(MAIN_HEAD + 1, 1, sh.getLastRow() - MAIN_HEAD, W).getValues();
  for (var i = 0; i < v.length; i++) {
    if (String(v[i][iRo]).trim() !== ro) continue;
    ['차종코드', '컬러코드', 'F/L', '작업내용'].forEach(function (c) { var j = head.indexOf(c); o[c] = j >= 0 ? v[i][j] : ''; });
    return o;
  }
  return o;
}

function washInfo_(r) {
  var d = r.d, m = washMainInfo_(r.ro);
  var note = String(d['노트의견'] || '');
  var mm = note.match(/([A-Z]\d{2})\s*\/?\s*([A-Z0-9]{3})(?![A-Z0-9])/);     // 노트의견 '… /G60 /A96' 형식 (SA 가 적은 차종/컬러)
  var model = String(m['차종코드'] || '').trim() || (mm ? mm[1] : '');
  var color = String(m['컬러코드'] || '').trim() || (mm ? mm[2] : '');
  var work = String(m['작업내용'] || '').trim(), opinion = clean_(d['작업지시서의견']);
  var hasDms = work && !/DMS 작업 배정 전/.test(work);
  // 부위(X/R)는 DMS 작업명([판금] …)이 있으면 그걸로, 없으면 작업지시서의견으로. IR·휠은 둘 다 훑음 (IR 작업명은 [판금]에 안 들어 있음)
  var parsed = washParseText_(hasDms ? work : opinion), extra = hasDms ? washParseText_(opinion) : { ir: false, wheel: false };
  parsed.ir = parsed.ir || extra.ir; parsed.wheel = parsed.wheel || extra.wheel;
  if (!hasDms) work = opinion;  var unsure = parsed.unsure.slice();
  if (!model) unsure.push('차종 직접 확인');
  if (!color) unsure.push('컬러코드 직접 확인');
  if (!Object.keys(parsed.marks).length && !parsed.ir && !parsed.wheel && unsure.length === 0) unsure.push('부위 직접 확인');
  return {
    plate: r.plate, inDate: (r.inT.getMonth() + 1) + '/' + r.inT.getDate(), model: model, color: color,
    fl: isTrue_(m['F/L']), marks: parsed.marks, ir: parsed.ir, wheel: parsed.wheel, unsure: unsure, work: work
  };
}

function washCheck_(plate, msg) {
  plate = String(plate || '').replace(/\s+/g, '');
  if (!/^\d{2,3}[가-힣]\d{4}$/.test(plate)) return { ok: false, error: '번호 형식 아님' };
  var lock = LockService.getDocumentLock();
  if (!lock.tryLock(25000)) return { ok: false, error: 'busy' };
  try {
    var all = washDmsRows_().filter(function (r) { return r.plate === plate; });
    if (!all.length) return { ok: false, reason: '시트에 없음 (사고수리 RO 없음)' };
    var latest = all[all.length - 1];                                // 가장 최근 접수한 RO
    var sh = washSheet_(), done = washRead_();
    var already = done.some(function (w) { return w.ro === latest.ro || ((!w.ro || w.seed) && w.car === plate && w.day > 0 && Math.abs(w.day - new Date(latest.inT.getFullYear(), latest.inT.getMonth(), latest.inT.getDate()).getTime()) <= 14 * 864e5); });
    var info = washInfo_(latest);
    if (already) return { ok: false, reason: '이미 체크됨', ro: latest.ro, info: info };
    var now = Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd HH:mm');
    var rowNo = sh.getLastRow() + 1;
    sh.getRange(rowNo, 1, 1, WASH_HEAD.length).setNumberFormat('@').setValues([[now, latest.ro, plate,
      Utilities.formatDate(latest.inT, 'Asia/Seoul', 'yyyy-MM-dd'), String(msg || '').substring(0, 100), '세차방 카톡']]);
    return { ok: true, row: rowNo, ro: latest.ro, info: info };
  } finally { lock.releaseLock(); }
}






