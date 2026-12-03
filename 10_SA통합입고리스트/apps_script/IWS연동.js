/**
 * (11/30) IWS 연동 — 차종코드·컬러코드·차량위치·작업위치
 *
 * 회사 PC 크롬의 확장 프로그램(11_IWS위치연동)이 IWS 화면에서 '읽기만' 해서 웹 앱(action 'iws_upload')으로 올립니다.
 * IWS에는 아무것도 저장하지 않습니다.
 *  - 'IWS' 탭: RO번호별로 마지막으로 본 값. IWS 재고에서 빠진 차는 위치만 비우고 차종·컬러코드는 남깁니다.
 *  - 목록 탭: 차종코드·차량위치·작업위치는 IWS 값으로 다시 씁니다. 컬러코드는 빈칸만 채웁니다(SA가 적은 값은 그대로).
 */
var IWS = {
  TAB: 'IWS',
  COLS: ['RO번호', '차량번호', '차종코드', '모델코드', '컬러코드', '차량위치', '작업위치', 'IWS재고', '확인시각'],
  MIN_ROWS: 10,          // 이보다 적게 오면 IWS 읽기 이상으로 보고 아무것도 안 바꿈
  CLEAR_RATIO: 0.6,      // 지난번 재고의 60% 보다 적게 오면 '빠진 차' 위치를 지우지 않음
  STALE_HOURS: 24,       // 마지막 수신이 이보다 오래되면 위치 칸은 비움 (옛 위치를 지금 위치로 보지 않게)
  KEEP_DAYS: 120,        // 재고에서 빠진 지 이보다 오래된 줄은 정리
  SET_KEY: '마지막 IWS 수신'
};

function iwsSheet_() {
  var ss = SpreadsheetApp.getActive();
  var sh = ss.getSheetByName(IWS.TAB);
  if (!sh) sh = ss.insertSheet(IWS.TAB, ss.getSheets().length);
  if (sh.getRange(1, 1).getValue() !== IWS.COLS[0]) {
    sh.getRange(1, 1, 1, IWS.COLS.length).setValues([IWS.COLS]).setFontWeight('bold').setBackground('#D9D9D9');
    sh.setFrozenRows(1);
  }
  return sh;
}

function iwsPlate_(s) { return String(s || '').replace(/\s+/g, ''); }

// IWS 탭 줄 → { ro, plate, body, model, color, park, work, stock, seen }
function iwsRows_() {
  var sh = iwsSheet_(), n = sh.getLastRow() - 1;
  if (n < 1) return [];
  return sh.getRange(2, 1, n, IWS.COLS.length).getDisplayValues().map(function (r) {
    return { ro: String(r[0]).trim(), plate: iwsPlate_(r[1]), body: r[2], model: r[3], color: iwsColor_(r[4]), park: r[5], work: r[6], stock: r[7] === 'Y', seen: r[8] };
  }).filter(function (o) { return o.ro || o.plate; });
}

// 위치를 믿을 수 있는지 (마지막 수신이 STALE_HOURS 안)
function iwsFresh_() {
  var v = setting_(IWS.SET_KEY);
  var d = v instanceof Date ? v : (function (m) { return m ? new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]) : null; })(String(v || '').match(/(\d{4})\D+(\d{1,2})\D+(\d{1,2})\D+(\d{1,2}):(\d{2})/));
  return !!d && Date.now() - d.getTime() < IWS.STALE_HOURS * 3600000;
}

function iwsIndex_(list, fresh) {
  var byRo = {}, byPlate = {};
  list.forEach(function (o) {
    if (o.ro) byRo[o.ro] = o;
    var p = byPlate[o.plate];
    if (o.plate && (!p || (o.stock && !p.stock) || (o.stock === p.stock && o.seen > p.seen))) byPlate[o.plate] = o;
  });
  return { byRo: byRo, byPlate: byPlate, fresh: fresh };
}
function readIws_() { return iwsIndex_(iwsRows_(), iwsFresh_()); }

/* 한 차의 IWS 값. RO번호가 먼저, 없으면 차량번호.
 * 차종·컬러코드는 같은 차면 같으므로 서로 메워 주고, 위치는 지금 재고에 있는 줄에서만 가져옵니다. */
function iwsFind_(idx, ro, plate) {
  var a = idx.byRo[String(ro || '').trim()], b = idx.byPlate[iwsPlate_(plate)];
  if (a && b && a.plate && iwsPlate_(plate) && a.plate !== iwsPlate_(plate)) b = null;
  var here = a && a.stock ? a : (b && b.stock ? b : null);
  return {
    body: (a && a.body) || (b && b.body) || '',
    color: (a && a.color) || (b && b.color) || '',
    park: idx.fresh && here ? here.park : '',
    work: idx.fresh && here ? here.work : ''
  };
}

function iwsText_(v) { return String(v == null ? '' : v).replace(/^[\s=+]+/, '').replace(/\s+/g, ' ').trim().substring(0, 120); }

// IWS의 'NA'는 컬러코드가 없다는 뜻이라 빈칸으로 봄
function iwsColor_(v) { var s = String(v == null ? '' : v).trim(); return /^N\/?A$/i.test(s) ? '' : s; }

/* 웹 앱: IWS 재고 목록을 받아 'IWS' 탭에 합치고 목록 탭의 네 칸을 바로 고칩니다 */
function iwsUpload_(rows, partial) {
  if (!rows || !rows.length || rows.length < IWS.MIN_ROWS) return { ok: false, error: 'too_few', n: rows ? rows.length : 0 };
  if (rows.length > 2000) return { ok: false, error: 'too_many' };
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return { ok: false, error: 'busy' };
  try {
    var now = Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd HH:mm');
    var cur = iwsRows_(), idx = {}, prevStock = 0;
    cur.forEach(function (o, i) { idx[o.ro || ('차:' + o.plate)] = i; if (o.stock) prevStock++; });
    var seen = {}, added = 0;
    rows.forEach(function (r) {
      var ro = iwsText_(r.ro), plate = iwsPlate_(iwsText_(r.plate));
      if (!ro && !plate) return;
      var key = ro || ('차:' + plate), i = idx[key];
      if (i === undefined) { i = idx[key] = cur.length; cur.push({ ro: ro, plate: plate, body: '', model: '', color: '' }); added++; }
      var o = cur[i];
      o.plate = plate || o.plate;
      o.body = iwsText_(r.body) || o.body;
      o.model = iwsText_(r.model) || o.model;
      o.color = iwsColor_(iwsText_(r.color)) || o.color;
      o.park = iwsText_(r.park);
      o.work = iwsText_(r.work);
      o.stock = true; o.seen = now;
      seen[key] = true;
    });
    var clearMissing = !partial && !(prevStock && Object.keys(seen).length < prevStock * IWS.CLEAR_RATIO);
    var limit = Utilities.formatDate(new Date(Date.now() - IWS.KEEP_DAYS * 86400000), 'Asia/Seoul', 'yyyy-MM-dd');
    if (clearMissing) cur.forEach(function (o) {
      if (!seen[o.ro || ('차:' + o.plate)]) { o.stock = false; o.park = ''; o.work = ''; }
    });
    cur = cur.filter(function (o) { return o.stock || String(o.seen) >= limit; });
    var v = cur.map(function (o) { return [o.ro, o.plate, o.body, o.model, o.color, o.park || '', o.work || '', o.stock ? 'Y' : '', o.seen || '']; });
    var sh = iwsSheet_(), old = sh.getLastRow() - 1;
    if (sh.getMaxRows() < v.length + 1) sh.insertRowsAfter(sh.getMaxRows(), v.length + 1 - sh.getMaxRows());
    sh.getRange(2, 1, v.length, IWS.COLS.length).setNumberFormat('@').setValues(v);
    if (old > v.length) sh.getRange(2 + v.length, 1, old - v.length, IWS.COLS.length).clearContent();
    setSetting_(IWS.SET_KEY, now);
    var changed = applyIws_(iwsIndex_(cur, true));
    var res = { ok: true, n: Object.keys(seen).length, added: added, cleared: clearMissing, changed: changed };
    // 작업자 자동 변경 (IWS작업자.js). 새 확장(줄에 jobs·worker 가 있음)이 온전한 목록을 보냈을 때만
    if (!partial && rows[0] && rows[0].jobs !== undefined) {
      var dms;                                    // DMS 작업현황은 한 번만 읽어 둘 다 씀
      try { dms = iwswDms_(); var plan = iwswPlan_(rows, dms); res.tasks = plan.tasks; res.workerNote = plan.note; }
      catch (err) { res.workerNote = '작업자 판정 실패: ' + String(err).substring(0, 120); }
      if (rows[0].contents !== undefined) {      // 작업내용 (IWS작업내용.js): 작업내용을 보내는 새 확장만
        try { var cp = iwscPlan_(rows, dms); res.contentTasks = cp.tasks; res.contentNote = cp.note; }
        catch (err2) { res.contentNote = '작업내용 판정 실패: ' + String(err2).substring(0, 120); }
      }
    }
    return res;
  } finally { lock.releaseLock(); }
}

/* 목록 탭(통합목록·완료차량·담당SA·F/L·XEV)의 IWS 칸만 바로 고침. 구역 탭은 FILTER 라서 따라옵니다. */
function applyIws_(idx) {
  var ss = SpreadsheetApp.getActive(), changed = 0;
  var names = [CFG.MAIN, CFG.DONE].concat(SA_NAMES, MARK_TABS.map(function (m) { return m.name; }));
  names.forEach(function (name) {
    var sh = ss.getSheetByName(name); if (!sh) return;
    var H = hr_(sh), n = sh.getLastRow() - H, W = sh.getLastColumn();
    if (n < 1 || W < 1) return;
    var head = sh.getRange(H, 1, 1, W).getValues()[0].map(function (x) { return String(x).trim(); });
    var iRo = head.indexOf('RO번호'), iCar = head.indexOf('차량번호'), iColor = head.indexOf('컬러코드');
    var iw = ['차종코드', '차량위치', '작업위치'].map(function (c) { return head.indexOf(c); });
    if (iRo < 0 || iCar < 0 || iColor < 0 || iw.some(function (i) { return i < 0; })) return;   // 새 칸이 아직 없으면 다음 refresh 가 만듦
    var T = sh.getRange(H + 1, 1, n, W).getDisplayValues();
    var next = T.map(function (r) {
      if (!String(r[iRo]).trim()) return [r[iw[0]], r[iw[1]], r[iw[2]], ''];
      var f = iwsFind_(idx, r[iRo], r[iCar]);
      return [f.body || r[iw[0]], f.park, f.work, String(r[iColor]).trim() ? '' : f.color];
    });
    [0, 1, 2].forEach(function (k) {
      var diff = next.some(function (x, i) { return String(x[k]) !== String(T[i][iw[k]]); });
      if (!diff) return;
      sh.getRange(H + 1, iw[k] + 1, n, 1).setNumberFormat('@').setValues(next.map(function (x) { return [x[k]]; }));
      changed++;
    });
    // 컬러코드는 빈칸인 줄만 씀: 쓰기 직전에 다시 읽고(SA가 방금 적은 값 보호), 붙어 있는 줄끼리 묶어서
    var now = sh.getRange(H + 1, iColor + 1, n, 1).getDisplayValues();
    var fill = next.map(function (x, i) { return x[3] && !String(now[i][0]).trim() ? x[3] : ''; });
    for (var s = 0; s < n; ) {
      if (!fill[s]) { s++; continue; }
      var e = s; while (e + 1 < n && fill[e + 1]) e++;
      sh.getRange(H + 1 + s, iColor + 1, e - s + 1, 1).setNumberFormat('@').setValues(fill.slice(s, e + 1).map(function (c) { return [c]; }));
      changed++;
      s = e + 1;
    }
  });
  return changed;
}
