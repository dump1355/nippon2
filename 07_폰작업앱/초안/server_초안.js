/* 계양 B/P 폰 작업앱 - 서버(Apps Script) 초안. 아직 배포하지 않음.
 * 사고 입고리스트는 읽기만 한다. 폰 입력은 새 '폰작업' 스프레드시트(STATE_ID)에만 쓴다.
 * 시트 ID 는 코드에 적지 않고 스크립트 속성에 넣는다: INTAKE_ID, ROSTER_ID, STATE_ID
 * 고객명·접수번호 등 개인정보 칸은 폰으로 보내지 않는다. */
var PROG = ['없음', '입고대기', '견적', '부품', '판금', '사고정비', '도장', '하도', '상도', '광택', '조립'];
var DETAIL = ['없음', '탈거', '조립', '작업 중', '대기 중', '완료', '취소'];
var DONE = {
  work: { name: '작업완료', prog: null, detail: '완료' },
  remove: { name: '탈착완료', prog: null, detail: '탈거' },
  paint: { name: '도장완료', prog: '도장', detail: '완료' }
};
var RECENT_ROWS = 700;   // 입고리스트 맨 아래에서 몇 행까지 볼지 (현장맵 작업대기목록과 같음)
var ST_HEAD = ['키', '차량번호', '작업진행현황', '작업상세', '위치', '작업완료', '탈착완료', '도장완료', '마지막 수정자', '마지막 수정시각'];
var LOG_HEAD = ['시각', '요청번호', '키', '차량번호', '이름', '내용'];
var AL_HEAD = ['시각', '키', '차량번호', '구분', '이름', '상태'];

/* ---------- 순수 계산 (시험 대상) ---------- */
function slotProg(slot) {   // B01~B51 판금, P01~P08 하도, P09~P11 상도
  var m = /^([BP])(\d\d)$/.exec(slot), n = m ? +m[2] : 0;
  if (m && m[1] === 'B' && n >= 1 && n <= 51) return '판금';
  if (m && m[1] === 'P' && n >= 1 && n <= 11) return n >= 9 ? '상도' : '하도';
  return null;
}
/* rows = 입고리스트 4행부터 A~AB. 작업완료(O) 체크된 차량만 뺀다. (가정산 완료 여부는 보지 않음) */
function parseIntake(rows) {
  var end = rows.length - 1, date = '', out = [];
  while (end >= 0 && !String(rows[end][3]).trim()) end--;
  for (var i = 0; i <= end; i++) {
    var r = rows[i], a = r[0];
    if (a instanceof Date) date = (a.getMonth() + 1) + '/' + a.getDate();
    else if (String(a).trim()) date = String(a).trim();
    if (i < end - RECENT_ROWS) continue;
    var plate = String(r[3]).replace(/\s+/g, '');
    if (!/\d{4}$/.test(plate) || r[14] === true) continue;
    var ro = String(r[2]).trim(), alt = plate + '@' + date;
    out.push({ key: ro || alt, alt: alt, ro: ro, plate: plate, date: date, sa: String(r[6]), code: String(r[9]),
      work: String(r[15]).replace(/\s+/g, ' ').trim(), out: r[19] instanceof Date ? (r[19].getMonth() + 1) + '/' + r[19].getDate() : String(r[19]) });
  }
  return out;
}
function blankState(car) {
  return { key: car.key, plate: car.plate, prog: '입고대기', detail: '없음', loc: '', work: '', remove: '', paint: '', who: '', at: '' };
}
/* RO 가 나중에 채워진 차량은 예전 키(차량번호@입고일)의 기록을 이어 쓴다 */
function stateOf(states, car) {
  return states.filter(function (s) { return s.key === car.key; })[0] ||
    states.filter(function (s) { return s.key === car.alt; })[0] || null;
}
/* 현재 상태. 위치는 차 한 대에 하나이므로 같은 차량번호의 다른 RO(목록에 있는 것)와 같이 쓴다 */
function curState(states, car, cars) {
  var s = stateOf(states, car);
  if (s) return s;
  s = blankState(car);
  cars.forEach(function (c) { var t = c.plate === car.plate && stateOf(states, c); if (t && t.loc) s.loc = t.loc; });
  return s;
}
/* 바꿀 내용을 계산한다. 시트에는 쓰지 않는다. → {ok, state, log, alert} 또는 {ok:false, error} */
function applyChange(req, cars, states, names, now) {
  function fail(m) { return { ok: false, error: m }; }
  if (names.indexOf(req.who) < 0) return fail('명단에 없는 이름입니다');
  var car = cars.filter(function (c) { return c.key === req.key; })[0];
  if (!car) return fail('입고리스트에 없거나 이미 완료된 차량입니다');
  var old = curState(states, car, cars), s = {}, k, log, alert = '';
  for (k in old) s[k] = old[k];
  s.key = car.key;
  if (req.type === 'set') {
    var list = { prog: PROG, detail: DETAIL }[req.field];
    if (!list || list.indexOf(req.value) < 0) return fail('고를 수 없는 값입니다');
    if (s[req.field] === req.value) return { ok: true, same: true, state: old };
    log = req.field + ': ' + s[req.field] + ' → ' + req.value; s[req.field] = req.value;
  } else if (req.type === 'done' || req.type === 'undo') {
    var d = Object.prototype.hasOwnProperty.call(DONE, req.value) ? DONE[req.value] : null;
    if (!d) return fail('없는 버튼입니다');
    if (req.type === 'undo') {
      if (!s[req.value]) return { ok: true, same: true, state: old };
      s[req.value] = ''; log = d.name + ' 취소';
    } else {
      if (s[req.value]) return { ok: true, same: true, state: old };   // 이미 완료 → 알림을 또 보내지 않음
      s[req.value] = req.who + ' ' + now;
      if (d.prog) s.prog = d.prog;
      if (d.detail) s.detail = d.detail;
      log = alert = d.name;
    }
  } else if (req.type === 'move') {
    var slot = String(req.value || '');
    if (slot === s.loc) return { ok: true, same: true, state: old };
    if (slot) {
      var p = slotProg(slot);
      if (!p) return fail('없는 자리입니다');
      var taken = cars.some(function (c) { if (c.plate === car.plate) return false; var t = stateOf(states, c); return t && t.loc === slot; });
      if (taken) return fail('다른 차량이 있는 자리입니다');
      if (s.prog !== p) { s.prog = p; s.detail = '작업 중'; }
    }
    log = '위치: ' + (s.loc || '미지정') + ' → ' + (slot || '미지정'); s.loc = slot;
  } else return fail('없는 동작입니다');
  s.who = req.who; s.at = now;
  var sibs = req.type !== 'move' ? [] : cars.filter(function (c) { return c.plate === car.plate && c.key !== car.key; })
    .map(function (c) { return stateOf(states, c); }).filter(function (t) { return t && t.loc !== s.loc; }).map(function (t) { return t.key; });
  return { ok: true, state: s, oldKey: old.key, sibs: sibs, log: log, alert: alert };
}

/* ---------- 시트 읽기·쓰기 ---------- */
function prop_(n) { return PropertiesService.getScriptProperties().getProperty(n); }
function tab_(name, head) {
  var ss = SpreadsheetApp.openById(prop_('STATE_ID')), sh = ss.getSheetByName(name);
  if (!sh) { sh = ss.insertSheet(name); sh.getRange('A:Z').setNumberFormat('@'); sh.appendRow(head); sh.setFrozenRows(1); }
  return sh;
}
function body_(sh, w) { var n = sh.getLastRow() - 1; return n < 1 ? [] : sh.getRange(2, 1, n, w).getDisplayValues(); }
function cars_() {
  var sh = SpreadsheetApp.openById(prop_('INTAKE_ID')).getSheetByName('사고 입고리스트');
  return parseIntake(sh.getRange(4, 1, sh.getLastRow() - 3, 28).getValues());
}
function names_() {
  var out = [];
  SpreadsheetApp.openById(prop_('ROSTER_ID')).getSheetByName('명단').getRange('B2:B200').getDisplayValues()
    .forEach(function (r) { var n = r[0].trim(); if (n && out.indexOf(n) < 0) out.push(n); });
  return out;
}
var ST_KEYS = ['key', 'plate', 'prog', 'detail', 'loc', 'work', 'remove', 'paint', 'who', 'at'];
function states_(sh) { return body_(sh, ST_KEYS.length).map(function (r) { var o = {}; ST_KEYS.forEach(function (k, i) { o[k] = r[i]; }); return o; }); }

function getAll() {
  var states = states_(tab_('폰작업상태', ST_HEAD)), cars = cars_();
  return { ok: true, names: names_(), cars: cars.map(function (c) { return { car: c, state: curState(states, c, cars) }; }) };
}
function saveChange(req) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) return { ok: false, error: '다른 사람이 저장 중입니다. 잠시 뒤 다시 눌러 주세요' };
  try {
    var st = tab_('폰작업상태', ST_HEAD), lg = tab_('폰작업기록', LOG_HEAD), id = String(req.id || '');
    if (!/^[\w-]{8,40}$/.test(id)) return { ok: false, error: '요청번호 오류' };
    if (body_(lg, 2).some(function (r) { return r[1] === id; })) return { ok: true, same: true };   // 같은 요청이 또 온 것
    var now = Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd HH:mm:ss');
    var states = states_(st), r = applyChange(req, cars_(), states, names_(), now);
    if (!r.ok || r.same) return r;
    /* 기록 → 상태 → 알림 순서. 중간에 끊기면 알림이 안 나갈 수는 있어도 두 번 나가지는 않는다 */
    lg.appendRow([now, id, r.state.key, r.state.plate, req.who, r.log]);
    var row = states.map(function (s) { return s.key; }).indexOf(r.oldKey);
    var vals = [ST_KEYS.map(function (k) { return r.state[k]; })];
    st.getRange(row < 0 ? st.getLastRow() + 1 : row + 2, 1, 1, ST_KEYS.length).setValues(vals);
    r.sibs.forEach(function (k) {   // 같은 차의 다른 RO 도 위치를 맞춘다
      var i = states.map(function (s) { return s.key; }).indexOf(k), v = ST_KEYS.map(function (n) { return n === 'loc' ? r.state.loc : states[i][n]; });
      st.getRange(i + 2, 1, 1, ST_KEYS.length).setValues([v]);
    });
    if (r.alert) tab_('폰알림대기', AL_HEAD).appendRow([now, r.state.key, r.state.plate, r.alert, req.who, '대기']);
    SpreadsheetApp.flush();
    return { ok: true, state: r.state };
  } finally { lock.releaseLock(); }
}
if (typeof module !== 'undefined') module.exports = { slotProg: slotProg, parseIntake: parseIntake, stateOf: stateOf, curState: curState, applyChange: applyChange };
