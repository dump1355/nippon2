var SS_ID = '12UIaTNXPjkiKCE0jbfbsORvaYGHjsjQsKoOvei3jM2g';
// 토큰은 코드에 적지 않고 스크립트 속성에 둔다: TOKEN(PC 프로그램용), MAP_TOKEN(현장맵 전용: 보기·위치 지정만 가능)
// 토큰을 바꿀 때: Apps Script 편집기 > 프로젝트 설정 > 스크립트 속성에서 값을 바꾸고, PC 06_가정산갱신\config.json 도 같이 바꾼다

// 토큰 확인: 지금 토큰, 또는 교체 직후 3일 동안은 이전 토큰도 받는다
var TOKEN_PREV_DAYS = 3;
function tokOk_(name, t) {
  t = String(t || '');
  if (!t) return false;
  var p = props_(), cur = p.getProperty(name);
  if (cur && t === cur) return true;
  var prev = p.getProperty(name + '_PREV'), until = Number(p.getProperty(name + '_PREV_UNTIL') || 0);
  return !!prev && t === prev && Date.now() < until;
}

function doPost(e) {
  try {
    var d = JSON.parse(e.postData.contents);
    if (!tokOk_('TOKEN', d.token)) return out_({ok:false, error:'token'});
    if (d.action === 'invoice') return out_(invoice_(d.rows));
    if (d.action === 'work') return out_(work_(d.rows));
    if (d.action === 'items') return out_(items_(d.rows));
    return out_({ok:false, error:'action'});
  } catch (err) {
    return out_({ok:false, error:String(err)});
  }
}

function doGet(e) {
  var p = (e && e.parameter) || {};
  if (!p.action) return out_({ok:true, hello:'invoice'});
  try {
    if (!tokOk_('MAP_TOKEN', p.token)) return out_({ok:false, error:'token'});
    if (p.action === 'map') return out_(map_());
    if (p.action === 'assign') return out_(assign_(p.plate, p.code));
    if (p.action === 'merge') return out_(merge_(p.pair, p.on === '1'));
    return out_({ok:false, error:'action'});
  } catch (err) {
    return out_({ok:false, error:String(err)});
  }
}

// ---- 현장맵(DMS 기준): 'DMS작업' 탭의 작업중 줄을 현장맵 구역에 놓음 ----
// DMS 베이 값 -> 현장맵 구역 코드. 값이 확인되면 여기에 적는다 (예: '1': 'B01'). 적지 않은 값은 아래 규칙으로 처리.
var BAY_MAP = {};

// 현장맵에 있는 구역 코드 (B01~B07 판금, B10~B12, B49~B51 IR, P01~P11 도장, L1~L7 라인)
var MAP_ZONES = /^(B0[1-7]|B1[0-2]|B49|B50|B51|P0[1-9]|P1[01]|L[1-7])$/;

// DMS 베이 값은 '4F-W1-B06' 형식 → 마지막 부분(B06)이 현장맵 구역 코드. 칸 번호가 없는 '4F-W1'이나 3층 정비 'M47'은 구역 없음.
function bayToZone_(bay) {
  var b = String(bay == null ? '' : bay).replace(/\s+/g, '').toUpperCase();
  if (!b) return '';
  if (BAY_MAP[b]) return BAY_MAP[b];
  var last = b.split('-').pop();
  var m = /^([BPL])0*(\d{1,2})$/.exec(last);
  if (!m) return '';
  var code = m[1] === 'L' ? 'L' + m[2] : m[1] + ('0' + m[2]).slice(-2);
  return MAP_ZONES.test(code) ? code : '';
}

// 구역이 없는 게 정상인 베이(칸 번호 없음, 3층 정비 M##): '구역 미지정' 경고에 넣지 않음
function bayIgnored_(bay) {
  var b = String(bay == null ? '' : bay).replace(/\s+/g, '').toUpperCase();
  var parts = b.split('-');
  return parts.length < 3 || /^M\d+$/.test(parts[parts.length - 1]);
}

// '11/25 16:58' -> 밀리초. 연도가 없어 올해로 보고, 미래(하루 넘게)면 작년으로 본다. 못 읽으면 0.
function startMs_(s) {
  var m = /^(\d{1,2})\/(\d{1,2})\s+(\d{1,2}):(\d{2})/.exec(String(s || ''));
  if (!m) return 0;
  var now = new Date(), y = now.getFullYear();
  var d = new Date(y, +m[1] - 1, +m[2], +m[3], +m[4]);
  if (d.getTime() > now.getTime() + 864e5) d = new Date(y - 1, +m[1] - 1, +m[2], +m[3], +m[4]);
  return d.getTime();
}

function props_() { return PropertiesService.getScriptProperties(); }
function getJson_(k) { try { return JSON.parse(props_().getProperty(k) || '{}'); } catch (e) { return {}; } }

function map_() {
  var sh = SpreadsheetApp.openById(SS_ID).getSheetByName('DMS작업');
  var list = [], unmapped = {}, active = 0, stamp = '';
  var cur = {};   // 차량별 가장 최근 시작 시각(밀리초)
  if (sh && sh.getLastRow() > 1) {
    var rows = sh.getRange(2, 1, sh.getLastRow() - 1, 10).getValues();
    var cars = {};
    rows.forEach(function (r) {
      if (r[8]) stamp = String(r[8]);   // 갱신시각은 첫 줄에만 있으므로 상태와 상관없이 먼저 읽는다
      var ro = String(r[0]), plate = String(r[1]).replace(/\s+/g, ''), name = String(r[3]), st = String(r[4]);
      if (!plate || st !== '작업중') return;
      active++;
      var c = cars[plate] || (cars[plate] = {plate: plate, workers: [], roId: ro, zone: null, source: null, since: null, inAt: null});
      if (name && c.workers.indexOf(name) < 0) c.workers.push(name);
      var ms = startMs_(r[6]);
      var bay = String(r[9] || '');
      var z = bayToZone_(bay);
      if (bay && !z && !bayIgnored_(bay)) unmapped[bay] = (unmapped[bay] || 0) + 1;
      if (z && ms >= (cur[plate] || 0)) {
        cur[plate] = ms; c.zone = z; c.source = 'iws';
        c.since = ms ? new Date(ms).toISOString() : null;   // 현장맵이 바로 읽을 수 있는 ISO 형식
      }
    });
    Object.keys(cars).forEach(function (k) {
      var c = cars[k];
      c.worker = c.workers.length ? c.workers[0] + (c.workers.length > 1 ? ' 외' + (c.workers.length - 1) : '') : '';
      list.push(c);
    });
  }
  var waiting = [];
  try {
    // 입고리스트 읽기가 8초쯤 걸려서 90초 동안 결과를 저장해 둔다 (현장맵에 올라온 차 구성이 바뀌면 새로 읽음)
    var act = cars0_(list), key = Object.keys(act).sort().map(function (k) { return k + '=' + act[k]; }).join('|');
    var ck = 'MAPW_' + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, key));
    var cache = CacheService.getScriptCache(), hit = cache.get(ck);
    if (hit) waiting = JSON.parse(hit);
    else { waiting = waiting_(act); var js = JSON.stringify(waiting); if (js.length < 90000) cache.put(ck, js, 90); }
  } catch (err) { waiting = []; }   // 입고리스트 읽기 실패해도 지도는 계속 나오게
  return {ok:true, at: new Date().toISOString(), stamp: stamp, active: active, list: list, unmapped: unmapped,
          waiting: waiting, manual: getJson_('MAP_MANUAL'), merged: getJson_('MAP_MERGED')};
}

function cars0_(list) { var o = {}; list.forEach(function (c) { o[c.plate] = c.roId; }); return o; }

// '11/24', '1. 8', Date -> 날짜 (연도는 오늘 기준으로 추정)
function intakeDate_(s, base) {
  if (s instanceof Date) return new Date(s.getFullYear(), s.getMonth(), s.getDate());
  var m = String(s || '').match(/(\d{1,2})\D+(\d{1,2})/);
  if (!m) return null;
  var mo = +m[1], d = +m[2];
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  var y = base.getFullYear();
  if (mo - (base.getMonth() + 1) > 6) y--;
  if ((base.getMonth() + 1) - mo > 6) y++;
  return new Date(y, mo - 1, d);
}

// 사고 입고리스트(10/1 이후 입고)에서: 현장맵에 올라온 차(활성) + 작업완료 전 차 → {plate, ro, date, work}
// 현장맵의 작업자·부품 움직임 연출은 'work'(작업내용 글)를 읽어서 만든다.
var MAP_INTAKE_FROM = '2026-10-01';
function waiting_(activeRo) {
  var ish = SpreadsheetApp.openById(SS_ID).getSheetByName('사고 입고리스트');
  if (!ish) return [];
  var tz = Session.getScriptTimeZone(), now = new Date(), today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  var from = new Date(MAP_INTAKE_FROM + 'T00:00:00');
  var cc = ish.getRange(1, 3, ish.getLastRow(), 1).getValues(), last = cc.length;
  while (last > 4 && !String(cc[last - 1][0]).trim()) last--;
  var start = Math.max(4, last - 1200 + 1);
  var V = ish.getRange(start, 1, last - start + 1, 20).getDisplayValues();
  var R = ish.getRange(start, 1, last - start + 1, 20).getValues();
  var byRo = {}, order = [], carry = '';
  for (var i = 0; i < R.length; i++) {
    var a = R[i][0];
    if (a instanceof Date || /^\s*\d{1,2}\s*[\/.]\s*\d{1,2}\s*$/.test(String(a))) carry = a;
    var ro = String(V[i][2]).trim(), plate = String(V[i][3]).replace(/\s+/g, '');
    if (ro.indexOf('RO') !== 0 || !plate) continue;
    var inD = intakeDate_(R[i][17], today) || intakeDate_(carry, today);
    if (!inD || inD < from) continue;
    if (byRo[ro]) order.splice(order.indexOf(ro), 1);
    byRo[ro] = {plate: plate, ro: ro, date: Utilities.formatDate(inD, tz, 'MM/dd'), work: String(V[i][15] || '').trim(), done: R[i][14] === true, t: inD.getTime()};
    order.push(ro);
  }
  var out = [], seen = {};
  order.forEach(function (ro) {            // 현장맵에 올라온 차의 RO를 먼저 (같은 차 번호의 옛 RO와 섞이지 않게)
    var c = byRo[ro];
    if (activeRo[c.plate] === ro) { out.push({plate: c.plate, ro: c.ro, date: c.date, work: c.work}); seen[c.plate] = true; }
  });
  order.map(function (ro) { return byRo[ro]; })
    .filter(function (c) { return !c.done && !seen[c.plate]; })
    .sort(function (x, y) { return x.t - y.t; })          // 입고 오래된 순
    .slice(0, 300)
    .forEach(function (c) { out.push({plate: c.plate, ro: c.ro, date: c.date, work: c.work}); seen[c.plate] = true; });
  return out;
}

function assign_(plate, code) {
  plate = String(plate || '').replace(/\s+/g, '');
  if (!plate) return {ok:false, error:'plate'};
  var lock = LockService.getScriptLock(); lock.waitLock(10000);
  try {
    var m = getJson_('MAP_MANUAL');
    if (code) { delete m[plate]; m[plate] = String(code).slice(0, 8); } else delete m[plate];
    var ks = Object.keys(m);   // 속성 저장 한도(약 9KB) 보호: 오래된 지정부터 150개까지만 유지
    while (ks.length > 150) delete m[ks.shift()];
    props_().setProperty('MAP_MANUAL', JSON.stringify(m));
    return {ok:true, manual: m, merged: getJson_('MAP_MERGED')};
  } finally { lock.releaseLock(); }
}

function merge_(pair, on) {
  pair = String(pair || '');
  if (!pair) return {ok:false, error:'pair'};
  var lock = LockService.getScriptLock(); lock.waitLock(10000);
  try {
    var g = getJson_('MAP_MERGED');
    if (on) g[pair] = true; else delete g[pair];
    props_().setProperty('MAP_MERGED', JSON.stringify(g));
    return {ok:true, manual: getJson_('MAP_MANUAL'), merged: g};
  } finally { lock.releaseLock(); }
}

function invoice_(rows) {
  if (!rows || rows.length < 2) return {ok:false, error:'rows empty'};
  var sh = SpreadsheetApp.openById(SS_ID).getSheetByName('인보이스조회');
  if (!sh) return {ok:false, error:'no sheet'};
  var w = 6;
  var vals = rows.map(function(r){ var a = r.slice(0, w); while (a.length < w) a.push(''); return a; });
  sh.getRange(1, 1, Math.max(sh.getMaxRows(), 3000), w).clearContent();
  sh.getRange(1, 1, vals.length, w).setValues(vals);
  SpreadsheetApp.flush();
  return {ok:true, rows:vals.length};
}

function work_(rows) {
  if (!rows || rows.length < 2) return {ok:false, error:'rows empty'};
  var ss = SpreadsheetApp.openById(SS_ID);
  var sh = ss.getSheetByName('DMS작업');
  if (!sh) sh = ss.insertSheet('DMS작업');
  var w = 10;   // ... 갱신시각, 베이
  var vals = rows.map(function(r){ var a = r.slice(0, w); while (a.length < w) a.push(''); return a; });
  sh.getRange(1, 1, Math.max(sh.getMaxRows(), 3000), w).clearContent();
  sh.getRange(1, 1, vals.length, w).setNumberFormat('@').setValues(vals);
  SpreadsheetApp.flush();
  return {ok:true, rows:vals.length};
}

// (12/03) 사고수리 RO 품목명 (06 dms_refresh.py do_items). 탭 'DMS품목', 6칸: RO번호,차량번호,담당SA,상태(DMS),품목명,갱신시각
function items_(rows) {
  if (!rows || rows.length < 1 || String(rows[0][0]) !== 'RO번호') return {ok:false, error:'rows empty'};   // 머리글만 = 오늘 해당 RO 없음 → 옛 줄 지움
  var ss = SpreadsheetApp.openById(SS_ID);
  var sh = ss.getSheetByName('DMS품목');
  if (!sh) sh = ss.insertSheet('DMS품목');
  var w = 6;
  var vals = rows.map(function(r){ var a = r.slice(0, w); while (a.length < w) a.push(''); return a; });
  sh.getRange(1, 1, Math.max(sh.getMaxRows(), 500), w).clearContent();
  sh.getRange(1, 1, vals.length, w).setNumberFormat('@').setValues(vals);
  SpreadsheetApp.flush();
  return {ok:true, rows:vals.length - 1};
}

function out_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
