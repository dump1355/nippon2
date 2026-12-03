/* IWS 차종·위치·작업자 연동
 * 읽기: IWS 화면이 스스로 보내는 요청에서 로그인 머리글을 알아낸 뒤, 약 3분마다 카스탁(재고) · 워크베이 목록 · 작업자 출근(작업) 기록을 읽습니다.
 * 보내기: 읽은 값은 relay.js → background.js 가 SA 통합 입고리스트 웹 앱으로 보냅니다. (웹 앱 주소·토큰은 이 화면에 두지 않음)
 * 쓰기: 웹 앱이 돌려준 '작업자 변경 목록'과 '작업내용 목록'만 IWS에 저장합니다. 바꾸는 것은 카스탁의 '주작업자'·'작업내용' 두 칸뿐이고,
 *       한 번에 한 칸씩, 저장 직전에 다시 읽어 그 사이 값이 바뀐 차는 건너뜁니다.
 *       (11/30 사용자 승인 · 끄기: SA 시트 설정 'IWS 작업자 자동' / 'IWS 작업내용 자동' = 끔) */
(function () {
  'use strict';
  var HOST = 'https://iws-api.bmw.co.kr';
  var AGENCY = '73';           // 계양 지점 고정 (화면에서 다른 지점을 봐도 계양만 읽음)
  var TICK = 60000;            // 1분마다 확인 (뒤에 있는 탭은 크롬이 타이머를 1분 단위로 늦춤)
  var CYCLE = 170000;          // 약 3분마다 읽기
  var HEARTBEAT = 300000;      // 바뀐 게 없어도 5분마다 한 번은 보냄 (DMS 공정이 바뀐 것을 시트가 알려 줄 수 있게)
  var MAX_WRITES = 20;         // 한 번에 바꾸는 최대 대수 (칸마다)
  /* IWS에 쓸 수 있는 칸과 값의 모양. 여기 없는 칸은 저장하지 않음 */
  var FIELDS = {
    mainWorker: function (v) { return /^[가-힣]{2,10}$/.test(v); },
    workContents: function (v) { return v.length > 0 && v.length <= 50 && v.trim() === v && !/[\u0000-\u001f]/.test(v); }
  };
  var FIRST = 20000;
  var LOCK = 'iwslink.lock', LOCK_MS = 150000, STATE = 'iwslink.state';
  var TAB = Math.random().toString(36).slice(2);

  /* ---- IWS 화면의 요청에서 로그인 머리글 알아내기 (요청은 그대로 통과) ---- */
  var hdr = null;
  var oOpen = XMLHttpRequest.prototype.open, oSet = XMLHttpRequest.prototype.setRequestHeader;
  XMLHttpRequest.prototype.open = function (m, u) {
    this.__linkU = String(u || ''); this.__linkH = {};
    return oOpen.apply(this, arguments);
  };
  XMLHttpRequest.prototype.setRequestHeader = function (k, v) {
    if ((this.__linkU || '').indexOf(HOST) === 0) { this.__linkH[k] = v; hdr = this.__linkH; }   // 가장 최근 요청의 머리글 (로그인 갱신을 따라감)
    return oSet.apply(this, arguments);
  };
  var oFetch = window.fetch;
  window.fetch = function (input, init) {
    try {
      var u = String((input && input.url) || input);
      if (u.indexOf(HOST) === 0 && !(init && init.__link)) {
        var h = (init && init.headers) || (input && input.headers);
        if (h) hdr = (typeof Headers !== 'undefined' && h instanceof Headers) ? Object.fromEntries(h.entries()) : h;
      }
    } catch (e) {}
    return oFetch.apply(this, arguments);
  };

  /* ---- IWS 요청: 읽기는 GET. 저장은 아래 writeField 한 곳뿐 ---- */
  function readHeaders() {                    // 요청 방식을 바꾸는 머리글은 빼고 씀
    var h = {}; Object.keys(hdr || {}).forEach(function (k) { if (!/method-override/i.test(k)) h[k] = hdr[k]; });
    return h;
  }
  function get(path, query) {
    var ac = new AbortController(), t = setTimeout(function () { ac.abort(); }, 30000);
    return oFetch.call(window, HOST + path + '?' + query, { method: 'GET', headers: readHeaders(), credentials: 'include', signal: ac.signal, __link: true })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(function (j) { clearTimeout(t); return j; }, function (e) { clearTimeout(t); throw e; });
  }
  function list(j) {
    var d = j && j.data;
    if (Array.isArray(d)) return d;
    var a = d && (d.content || d.list);
    if (Array.isArray(a)) return a;
    throw new Error('목록 형식이 다름');
  }
  function norm(p) { return String(p || '').replace(/\s+/g, ''); }

  var wbMap = null, wbAt = 0;
  function workbays() {
    if (wbMap && Date.now() - wbAt < 600000) return Promise.resolve(wbMap);
    return get('/api/workbays', 'nullDeleteDatetime=true&agencyId=' + AGENCY).then(function (j) {
      var m = {}; list(j).forEach(function (w) { m[w.id] = w; });
      if (!Object.keys(m).length) throw new Error('워크베이 목록이 비어 있음');
      wbMap = m; wbAt = Date.now(); return m;
    });
  }
  function bayName(wm, id) {
    var w = id && wm[id]; if (!w) return '';
    var last = String(w.workbayCode || '').split('-').pop();
    return last ? (w.floorType ? w.floorType + ' ' : '') + last : '';
  }

  /* 카스탁(재고) 목록 */
  function carstocks() {
    var out = AGENCY + '-E-E,' + AGENCY + '-E-DMS,' + AGENCY + '-E-MH,' + AGENCY + '-E-B1';
    return get('/api/jobs/carstocks', 'notnullReceiveDatetime=true&nullExitServiceDatetime=true&includeOrCondition=true' +
      '&notinParkingId=' + out + '&notnullParkingId=true&statusCode=08&agencyId=' + AGENCY).then(function (j) {
        var a = list(j), d = j.data;
        var total = d && !Array.isArray(d) ? (d.totalElements || d.totalCount || d.total || 0) : 0;
        a.partial = !!(total && total > a.length);
        return a;
      });
  }

  /* 세 가지를 읽어 RO별 한 줄로 */
  function collect() {
    return Promise.all([carstocks(), workbays()]).then(function (r) {
      var cars = r[0], partial = cars.partial, wm = r[1], floors = {};
      Object.keys(wm).forEach(function (id) { if (wm[id].floorType) floors[wm[id].floorType] = 1; });
      var F = Object.keys(floors).sort();
      // 작업 기록은 한 층이라도 못 읽으면 이번 회차 전체를 건너뜀 (작업위치가 잘못 비지 않게)
      var tcP = Promise.all(F.map(function (f) {
        return get('/api/workbays/timeclockings', 'floorType=' + f + '&agencyId=' + AGENCY + '&nullEndDatetime=true').then(list);
      }));
      return tcP.then(function (x) {
        return { rows: build(cars, wm, [].concat.apply([], x)), partial: partial };
      });
    });
  }

  /* 차량위치 = IWS 카스탁 화면의 '현재위치'와 같게: 베이가 지정돼 있으면 베이 코드(3F-W3-M44), 아니면 주차 위치(6F-P1)
   * 작업위치 = 지금 출근(작업) 중인 기록의 베이·작업자. 베이 없이 찍은 기록은 층만 표시 */
  function build(cars, wm, tcs) {
    var byRo = {}, byPlate = {};
    tcs.slice().sort(function (a, b) { return String(a.startDatetime).localeCompare(String(b.startDatetime)); }).forEach(function (t) {
      if (t.endDatetime) return;
      if (t.roId) (byRo[t.roId] = byRo[t.roId] || []).push(t);
      var p = norm(t.carNumber); if (p) (byPlate[p] = byPlate[p] || []).push(t);
    });
    var pick = {}, jobs = {};
    cars.forEach(function (c) { var k = String(c.roId || '').trim(); if (k) jobs[k] = (jobs[k] || 0) + 1; });
    cars.forEach(function (c) {
      var ro = String(c.roId || '').trim(), plate = norm(c.carNumber);
      if (!ro && !plate) return;
      var key = ro || ('차:' + plate);
      if (!pick[key] || (!pick[key].parkingId && c.parkingId)) pick[key] = c;
    });
    return Object.keys(pick).sort().map(function (key) {
      var c = pick[key], ro = String(c.roId || '').trim(), plate = norm(c.carNumber);
      var t = (ro && byRo[ro]) || (byPlate[plate] || []).filter(function (x) { return !x.roId || !ro; });
      var bays = [], who = {};
      (t || []).forEach(function (x) {
        var b = bayName(wm, x.workbayId) || String(x.floorType || '').trim() || '작업중';
        if (!who[b]) { who[b] = []; bays.push(b); }
        var n = String(x.memberName || '').trim();
        if (n && who[b].indexOf(n) < 0) who[b].push(n);
      });
      var work = bays.map(function (b) { return b + (who[b].length ? ' ' + who[b].join('·') : ''); }).join(', ');
      var set = c.workbayId && wm[c.workbayId] ? String(wm[c.workbayId].workbayCode || '') : '';
      return { ro: ro, plate: plate, body: c.bodyCode || '', model: c.modelCode || '', color: c.colorCode || '',
        park: set || String(c.parkingId || '').replace(/^\d+-/, ''), work: work,
        worker: String(c.mainWorker || ''), contents: String(c.workContents || ''), jobs: jobs[ro] || 0 };
    });
  }

  /* ---- 보내기 ---- */
  var waiting = {};
  window.addEventListener('message', function (ev) {
    if (ev.source !== window || ev.origin !== location.origin) return;
    var d = ev.data;
    if (!d || d.type !== 'iwslink-result' || !waiting[d.id]) return;
    waiting[d.id](d.res); delete waiting[d.id];
  });
  function send(data) {
    return new Promise(function (resolve) {
      var id = TAB + '-' + Date.now();
      var t = setTimeout(function () { delete waiting[id]; resolve({ ok: false, error: '시트 응답 없음' }); }, 70000);
      waiting[id] = function (res) { clearTimeout(t); resolve(res || { ok: false, error: '응답 없음' }); };
      window.postMessage({ type: 'iwslink-upload', id: id, rows: data.rows, partial: data.partial }, location.origin);
    });
  }

  /* ---- 저장: IWS에 쓰는 유일한 곳. 한 번에 FIELDS 의 한 칸만 ---- */
  function writeField(car, field, value) {
    var h = readHeaders(); h['Content-Type'] = 'application/json';
    var body = {}; body[field] = value; body.id = car.roId; body.jobId = car.id;
    var ac = new AbortController(), t = setTimeout(function () { ac.abort(); }, 30000);
    return oFetch.call(window, HOST + '/api/ros/update', { method: 'PUT', headers: h, credentials: 'include', signal: ac.signal, __link: true,
      body: JSON.stringify(body) })
      .then(function (r) { clearTimeout(t); return r.status; }, function (e) { clearTimeout(t); throw e; });
  }
  /* tasks: [{ ro, plate, from, to }] → 저장한 대수. 저장 직전에 다시 읽어, RO가 한 줄이고 차량번호가 같고 지금 값이 from 인 차만 씀 */
  function applyTasks(tasks, field, ctl) {
    if (ctl.stop || !Array.isArray(tasks) || !tasks.length) return Promise.resolve(0);
    return carstocks().then(function (cars) {
      var done = 0, chain = Promise.resolve(), used = {};
      tasks.slice(0, MAX_WRITES).forEach(function (task) {
        chain = chain.then(function () {
          var ro = String(task && task.ro || ''), to = String(task && task.to || ''), from = String(task && task.from || '');
          if (ctl.stop || !ro || used[ro] || !FIELDS[field](to)) return;
          used[ro] = 1;
          var m = cars.filter(function (c) { return c.roId === ro; });
          if (m.length !== 1 || !m[0].id || norm(m[0].carNumber) !== norm(task.plate) || !norm(task.plate)
            || String(m[0][field] || '') !== from || from === to) return;
          return writeField(m[0], field, to).then(function (status) {
            if (status >= 200 && status < 300) done++;
            else if (status === 401 || status === 403 || status >= 500) ctl.stop = true;   // 로그인 만료·서버 오류면 이번 회차 중단
          }, function () { ctl.stop = true; });
        });
      });
      return chain.then(function () { return done; });
    });
  }
  /* 작업자 → 작업내용 순서로 저장하고 상태 글에 덧붙일 말을 돌려줌 */
  function applyAll(res) {
    var ctl = { stop: false }, parts = [], bad = false;
    function step(tasks, field, label) {
      return applyTasks(tasks, field, ctl).then(function (k) {
        if (tasks && tasks.length) { parts.push(label + ' ' + k + '/' + tasks.length + '대'); if (k < tasks.length) bad = true; }
      });
    }
    return step(res.tasks, 'mainWorker', '작업자').then(function () { return step(res.contentTasks, 'workContents', '작업내용'); })
      .then(function () { return { text: parts.join(' · '), bad: bad }; });
  }
  function load(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } }
  function save(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function hash(s) { var h = 0; for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return s.length + ':' + h; }
  function takeLock() {
    var c = load(LOCK);
    if (c && c.id !== TAB && Date.now() - c.t < LOCK_MS) return false;
    save(LOCK, { id: TAB, t: Date.now() });
    c = load(LOCK); return !!c && c.id === TAB;
  }
  window.addEventListener('pagehide', function () { var c = load(LOCK); if (c && c.id === TAB) { try { localStorage.removeItem(LOCK); } catch (e) {} } });

  /* ---- 상태 표시 (왼쪽 아래 작은 글씨, 누르면 바로 다시 읽음) ---- */
  var chip = null;
  function status(msg, bad) {
    if (!document.body) return;
    if (!chip) {
      chip = document.createElement('button');
      chip.type = 'button';
      chip.style.cssText = 'position:fixed;left:12px;bottom:12px;z-index:2147482999;border:0;border-radius:6px;padding:6px 10px;color:#fff;' +
        'font:600 12px/1.3 "Malgun Gothic",sans-serif;cursor:pointer;opacity:.85';
      chip.title = 'IWS 차종·위치·작업자 연동. 누르면 지금 다시 읽습니다.';
      chip.addEventListener('click', function () { run(true); });
      document.body.appendChild(chip);
    }
    chip.style.background = bad ? '#c62828' : '#1f6f8b';
    chip.textContent = msg;
  }
  function hm() { var d = new Date(); return ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2); }

  var busy = false, busyAt = 0;
  function run(force) {
    if (force) save(LOCK, { id: TAB, t: Date.now() });
    else if (!takeLock()) return;
    var st = load(STATE) || {};
    if (!force && st.readAt && Date.now() - st.readAt < CYCLE) return;
    if (!hdr) { status('IWS 연동 대기 중', false); return; }
    if (busy && Date.now() - busyAt < 300000) return;
    busy = true; busyAt = Date.now();
    collect().then(function (data) {
      st.readAt = Date.now(); save(STATE, st);
      var h = hash(JSON.stringify(data));
      if (!force && h === st.hash && Date.now() - (st.sentAt || 0) < HEARTBEAT) { status('IWS 연동 ' + hm() + ' · 변동 없음'); return; }
      return send(data).then(function (res) {
        if (!res.ok) throw new Error('시트: ' + (res.error || '오류'));
        st.hash = h; st.sentAt = Date.now(); save(STATE, st);
        var msg = 'IWS 연동 ' + hm() + ' · ' + res.n + '대 보냄';
        status(msg);
        return applyAll(res).then(function (w) { if (w.text) status(msg + ' · ' + w.text + ' 저장', w.bad); });
      });
    }).catch(function (e) {
      var m = String(e && e.message || e);
      status(/HTTP 40[13]/.test(m) ? 'IWS 로그인이 만료됨 · 새로고침(F5) 또는 다시 로그인' : 'IWS 연동 실패 ' + hm() + ' · ' + m, true);
    }).then(function () { busy = false; });
  }

  setTimeout(function () { run(false); }, FIRST);
  setInterval(function () { run(false); }, TICK);
})();
