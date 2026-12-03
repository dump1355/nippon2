// ==UserScript==
// @name         IWS 도장완료 자동반영 (계양 B/P)
// @namespace    gyeyang-bp
// @version      1.3
// @description  도장부 시트가 '광택완료'가 되면 IWS Car Stock의 작업진행현황=도장, 작업상세진행현황=완료, CarStock사유=판금 작업 중으로 바꿉니다.
// @match        https://iws.bmw.co.kr/*
// @grant        none
// @run-at       document-idle
// ==/UserScript==

(function () {
  'use strict';

  const WEBAPP = 'https://script.google.com/macros/s/<웹앱ID_비공개>/exec';
  const TOKEN = '<토큰_비공개>';
  const WORK_PROCESS = '06';         // 작업진행현황: 06 = 도장
  const WORK_DETAIL = '05';          // 작업상세진행현황: 05 = 완료
  const CARSTOCK_CODE = '12';        // CarStock사유: 12 = 판금 작업 중
  const CARSTOCK_TEXT = '판금 작업 중';
  const CHECK_MS = 60 * 1000;        // 1분마다 확인
  const RELOAD_AFTER_MS = 3 * 60 * 1000;   // 못 찾은 차가 있으면 3분 지나서 목록 새로 불러오기
  const GIVE_UP_TRIES = 30;          // 30번(약 30분) 못 찾으면 'IWS에 없음'으로 표시

  const startedAt = Date.now();
  const KEY = 'iwsPaintDoneTries';
  let busy = false;
  let busySince = 0;

  // ---- v1.2: 여러 IWS 탭(현장맵·예약 점검 창 포함)이 동시에 같은 차를 처리하지 않게 하는 탭 간 잠금 ----
  const TAB_ID = Math.random().toString(36).slice(2);
  const LOCK_KEY = 'iwsPaintDoneLock';
  const LOCK_MS = 90 * 1000;                 // 잠금을 잡은 탭이 90초 넘게 소식 없으면 다른 탭이 이어받음
  const SENT_KEY = 'iwsPaintDoneSent';       // IWS 반영은 됐는데 시트 표시가 실패한 RO (다시 IWS에 쓰지 않음)
  // ---- v1.3: 단계별 진행 기록 (중간에 오류·시간 초과로 끊겨도 끝난 단계는 다시 하지 않음) ----
  //   wp = 작업진행현황 저장됨, wdp = 상세현황까지 저장됨, cs? = CarStock사유 변경 요청을 보냈는데 결과를 모름
  const STEP_KEY = 'iwsPaintDoneSteps';
  const MAX_ERRORS = 5;                      // 같은 차에서 예외가 이만큼 나면 시트에 '오류'로 표시하고 멈춤
  const FETCH_MS = 20 * 1000;                // 시트 웹 앱 응답 제한 시간
  const IDLE_MS = 2 * 60 * 1000;             // 사용자가 이 시간 동안 아무것도 안 했을 때만 새로고침
  let lastInput = Date.now();
  ['mousedown', 'keydown', 'wheel', 'touchstart'].forEach(ev =>
    window.addEventListener(ev, () => { lastInput = Date.now(); }, true));

  const sleep = ms => new Promise(r => setTimeout(r, ms));
  function readLock() { try { return JSON.parse(localStorage.getItem(LOCK_KEY) || 'null'); } catch (e) { return null; } }
  async function takeLock() {
    const cur = readLock();
    if (cur && cur.id !== TAB_ID && Date.now() - cur.t < LOCK_MS) return false;
    try { localStorage.setItem(LOCK_KEY, JSON.stringify({ id: TAB_ID, t: Date.now() })); } catch (e) { return true; }
    await sleep(300 + Math.random() * 300);  // 두 탭이 동시에 잡으려 할 때 나중에 쓴 탭만 남게 잠시 기다렸다 다시 확인
    const again = readLock();
    return !!again && again.id === TAB_ID;
  }
  function touchLock() { try { localStorage.setItem(LOCK_KEY, JSON.stringify({ id: TAB_ID, t: Date.now() })); } catch (e) {} }
  function freeLock() { const cur = readLock(); if (cur && cur.id === TAB_ID) { try { localStorage.removeItem(LOCK_KEY); } catch (e) {} } }
  window.addEventListener('pagehide', freeLock);

  function getSent() {
    try {
      const o = JSON.parse(localStorage.getItem(SENT_KEY) || '{}');
      const lim = Date.now() - 24 * 3600 * 1000;
      Object.keys(o).forEach(k => { if (o[k] < lim) delete o[k]; });
      return o;
    } catch (e) { return {}; }
  }
  function setSent(o) { try { localStorage.setItem(SENT_KEY, JSON.stringify(o)); } catch (e) {} }

  function getSteps() {
    try {
      const o = JSON.parse(localStorage.getItem(STEP_KEY) || '{}');
      const lim = Date.now() - 3 * 24 * 3600 * 1000;
      Object.keys(o).forEach(k => { if (!o[k] || o[k].t < lim) delete o[k]; });
      return o;
    } catch (e) { return {}; }
  }
  function setStep(ro, s) {
    const o = getSteps();
    if (s) o[ro] = { s, t: Date.now() }; else delete o[ro];
    try { localStorage.setItem(STEP_KEY, JSON.stringify(o)); } catch (e) {}
  }

  // ---- 화면 왼쪽 아래 작은 상태 표시 ----
  function badge(text, color) {
    let el = document.getElementById('iws-paint-done-badge');
    if (!el) {
      el = document.createElement('div');
      el.id = 'iws-paint-done-badge';
      el.style.cssText = 'position:fixed;left:8px;bottom:8px;z-index:99999;padding:4px 10px;border-radius:6px;' +
        'font:12px sans-serif;color:#fff;background:#2e7d32;opacity:.85;pointer-events:none;';
      document.body.appendChild(el);
    }
    el.style.background = color || '#2e7d32';
    el.textContent = '도장완료 자동반영 · ' + text;
  }

  function getTries() { try { return JSON.parse(sessionStorage.getItem(KEY) || '{}'); } catch (e) { return {}; } }
  function setTries(t) { try { sessionStorage.setItem(KEY, JSON.stringify(t)); } catch (e) {} }

  async function api(params) {
    const q = new URLSearchParams(Object.assign({ token: TOKEN }, params)).toString();
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), FETCH_MS);   // v1.2: 응답이 없으면 20초 뒤 포기 (예전엔 여기서 영원히 멈출 수 있었음)
    try {
      const r = await fetch(WEBAPP + '?' + q, { signal: ac.signal });
      return await r.json();
    } finally {
      clearTimeout(timer);
    }
  }

  function findVms(ro) {
    const tr = [...document.querySelectorAll('table tbody tr')]
      .find(t => [...t.children].some(td => td.innerText.trim() === ro));
    if (!tr) return null;
    const vms = [...tr.querySelectorAll('select')]
      .map(s => s.closest('span') && s.closest('span').__vue__)
      .filter(Boolean);
    return {
      tr,
      wp: vms.find(v => 'workProcessLocal' in v),
      wdp: vms.find(v => 'workDetailProcessLocal' in v),
    };
  }

  async function setPaintDone(ro) {
    const f = findVms(ro);
    if (!f) return 'NOT_FOUND';
    const { tr, wp, wdp } = f;
    const p = tr.children[6] && tr.children[6].querySelector('p');
    const step = (getSteps()[ro] || {}).s || '';

    // v1.3: 지난번에 CarStock사유 변경 요청을 보냈는데 결과를 못 받은 차 → 다시 보내면 사유가 두 번 생길 수 있음
    if (step === 'cs?') {
      if (p && p.textContent.trim() === CARSTOCK_TEXT) return 'OK';
      return '확인 필요: CarStock사유 변경 결과 불확실(도장/완료는 반영됨, 다시 보내지 않음)';
    }

    if (!wp || !wdp) return '칸 없음';
    if (step !== 'wp' && step !== 'wdp') {
      if (wp.agencyDisabled || wp.statusCodeFlag) return '수정불가 RO상태';
      const r1 = await wp.$_axiosPut(wp.$API.RO + '/update', { workProcess: WORK_PROCESS, id: wp.roId, jobId: wp.id }, false);
      if (!r1 || r1.success != 1) return '작업진행현황 저장 실패';
      wp.workProcessLocal = WORK_PROCESS;
      wp.$emit('update:workProcess', WORK_PROCESS);
      setStep(ro, 'wp');
    }
    if (step !== 'wdp') {
      const r2 = await wdp.$_axiosPut(wdp.$API.RO + '/update', { workDetailProcess: WORK_DETAIL, id: wdp.roId, jobId: wdp.id }, false);
      if (!r2 || r2.success != 1) return '상세현황 저장 실패';
      wdp.workDetailProcessLocal = WORK_DETAIL;
      wdp.$emit('update:workDetailProcess', WORK_DETAIL);
      setStep(ro, 'wdp');
    }

    // CarStock사유 = 판금 작업 중 (화면 위쪽 '일괄 변경'과 같은 저장 방식)
    if (p && p.textContent.trim() === CARSTOCK_TEXT) return 'OK';   // 이미 판금 작업 중이면 다시 만들지 않음
    const cb = tr.querySelector('input[type=checkbox]');
    const up = el => { while (el && !el.__vue__) el = el.parentElement; return el && el.__vue__; };
    const topBtn = [...document.querySelectorAll('button')].find(b => b.innerText.trim() === '변경');
    const cv = up(topBtn);
    if (!cb || !cb.value || !cv || !cv.loginInfo) return '사유 변경 칸 못 찾음(도장/완료는 반영됨)';
    setStep(ro, 'cs?');   // 보내기 전에 먼저 기록 → 응답 없이 끊겨도 다음에 다시 보내지 않음
    const r3 = await cv.$_axiosPost(cv.$API.JOB + '/carstocks/creates', {
      inId: cb.value, memberId: cv.loginInfo.id, carstockStatusCode: CARSTOCK_CODE,
    });
    if (!r3 || !r3.data || (r3.data.success != null && r3.data.success != 1)) return '사유 변경 실패(도장/완료는 반영됨)';
    if (p) p.textContent = CARSTOCK_TEXT;
    return 'OK';
  }

  async function tick() {
    if (busy && Date.now() - busySince < 3 * 60 * 1000) return;   // v1.2: 3분 넘게 붙잡혀 있으면 풀고 다시 시작
    busy = true;
    busySince = Date.now();
    let locked = false;
    try {
      if (!location.pathname.startsWith('/car-stock')) {
        badge('Car Stock 화면에서 작동합니다', '#757575');
        return;
      }
      if (!document.querySelector('table tbody tr')) {
        badge('목록 불러오는 중…', '#757575');
        return;
      }
      locked = await takeLock();
      if (!locked) { badge('다른 IWS 탭에서 처리 중', '#757575'); return; }

      const data = await api({ action: 'iwslist' });
      if (!data.ok) { badge('시트 연결 오류', '#c62828'); return; }

      const tries = getTries();
      const sent = getSent();
      let notFound = 0, done = 0;
      for (const it of data.items || []) {
        if (!it.ro) continue;
        touchLock();
        if (sent[it.ro]) {
          // IWS에는 이미 반영했고 시트 '반영완료' 표시만 실패했던 차 → IWS는 건드리지 않고 표시만 다시 시도
          const m = await api({ action: 'iwsdone', row: it.row, ro: it.ro, result: '반영완료' }).catch(() => null);
          if (m && m.ok !== false) { delete sent[it.ro]; setSent(sent); }
          continue;
        }
        let res;
        try {
          res = await setPaintDone(it.ro);
        } catch (e) {
          // v1.3: 한 차에서 오류가 나도 다른 차는 계속 처리. 끝난 단계는 기록돼 있어 다음에 이어서 함
          const ek = 'err:' + it.ro;
          tries[ek] = (tries[ek] || 0) + 1;
          setTries(tries);
          if (tries[ek] < MAX_ERRORS) { console.warn('[IWS 도장완료] ' + it.ro + ' 오류(다음에 이어서): ' + (e && e.message)); continue; }
          res = '오류 ' + MAX_ERRORS + '번: ' + ((e && e.message) || e);
          delete tries[ek];
        }
        if (res !== 'NOT_FOUND') delete tries['err:' + it.ro];
        if (res === 'OK') {
          sent[it.ro] = Date.now(); setSent(sent);   // 시트 표시 전에 먼저 기록 → 표시가 실패해도 IWS에 두 번 쓰지 않음
          setStep(it.ro, null);
          const m = await api({ action: 'iwsdone', row: it.row, ro: it.ro, result: '반영완료' }).catch(() => null);
          if (m && m.ok !== false) { delete sent[it.ro]; setSent(sent); }
          delete tries[it.ro];
          done++;
          console.log('[IWS 도장완료] ' + it.car + ' (' + it.ro + ') → 도장/완료 + 판금 작업 중');
        } else if (res === 'NOT_FOUND') {
          tries[it.ro] = (tries[it.ro] || 0) + 1;
          if (tries[it.ro] >= GIVE_UP_TRIES) {
            await api({ action: 'iwsdone', row: it.row, ro: it.ro, result: 'IWS 목록에 없음' });
            delete tries[it.ro];
          } else {
            notFound++;
          }
        } else {
          await api({ action: 'iwsdone', row: it.row, ro: it.ro, result: '오류: ' + res });
          setStep(it.ro, null);   // 시트에 결과를 적은 뒤에만 단계 기록을 지움 (적기 전에 끊기면 다음에 다시 보내지 않게)
          delete tries[it.ro];
        }
      }
      setTries(tries);

      const time = new Date().toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' });
      badge(time + ' 확인' + (done ? ' · ' + done + '대 반영' : '') + (notFound ? ' · 찾는 중 ' + notFound + '대' : ''));

      // 목록에 아직 없는 차가 있으면 잠시 뒤 페이지를 새로 불러와서 다시 찾기
      // v1.2: 사용자가 이 화면에서 작업 중이면(2분 안에 클릭·입력, 또는 입력칸에 커서) 새로고침하지 않음
      const typing = document.activeElement && /^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement.tagName);
      const idle = document.hidden || Date.now() - lastInput > IDLE_MS;
      if (notFound && Date.now() - startedAt > RELOAD_AFTER_MS && idle && !typing) { freeLock(); location.reload(); }
    } catch (e) {
      badge('오류: ' + (e.name === 'AbortError' ? '시트 응답 없음' : e.message), '#c62828');
    } finally {
      if (locked) freeLock();
      busy = false;
    }
  }

  setTimeout(tick, 5000);
  setInterval(tick, CHECK_MS);
})();