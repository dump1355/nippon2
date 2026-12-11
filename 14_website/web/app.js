// 계양 B/P 현황 — 한 페이지 트리 메뉴 뼈대
// 메뉴(MENU)는 시트 탭 구성과 같게 둔다. 화면 데이터는 loadPage()/loadCar()가 가져온다.
// 주소: #sa-list 처럼 화면 id, 차량 상세는 #car/12가%203456
(function () {
  'use strict';

  const MENU = [
    { id: 'sa', name: 'SA 통합 입고리스트', color: '#3B82F6', arrow: '#93C5FD',
      items: ['sa-home', 'sa-list', 'sa-today', 'sa-work', 'sa-seon', 'sa-out', 'sa-person', 'sa-kakao', 'sa-log'] },
    { id: 'bp', name: '계양B/P 작업현황', color: '#EA580C', arrow: '#FDBA74',
      items: ['bp-cs', 'bp-pan', 'bp-do', 'bp-ir', 'bp-dms', 'bp-dual', 'bp-link'] },
  ];
  const DEFAULT_PAGE = 'sa-home';
  const CARD_COLORS = ['#0F172A', '#1D4ED8', '#C2410C', '#166534'];
  const DEPT_TAG = { '판금': 'tag-pan', '도장': 'tag-do', 'IR': 'tag-ir' };
  const PLATE = /^\d{2,3}[가-힣]\s?\d{4}$/; // 차량번호 모양이면 상세로 가는 링크로 그림

  const state = { sel: DEFAULT_PAGE, open: loadOpen(), page: null, query: '' };

  // ---- 데이터 ----
  // SA 화면(현황판·통합목록·구역별·담당SA별)은 실제 시트(/api/sa-list)를 먼저 읽고,
  // 못 읽으면 예시 데이터로 보여 주면서 위 띠에 이유를 적는다. 나머지 화면은 아직 예시.
  const SA = window.SaData;
  const live = { data: null, at: 0, reason: '' };
  const REASONS = {
    not_configured: '서버 로그인 설정이 아직 없음',
    no_login: '로그인이 필요함 — 새로고침 해 주세요', bad_token: '로그인 확인 실패 — 새로고침 해 주세요',
    expired: '로그인 시간이 지남 — 새로고침 해 주세요', certs: '로그인 확인 서버에 연결하지 못함',
    sa_not_configured: '시트 연결 설정 전', sheet_unreachable: '시트에 연결하지 못함',
    sheet_token: '시트 연결 토큰이 맞지 않음 (시트에 WEB_TOKEN 만들기 전일 수 있음)', sheet_no_sheet: '시트에서 통합목록 탭을 찾지 못함',
  };
  async function getSa() {
    if (Date.now() - live.at < 60000) return live.data; // 1분 안에는 다시 묻지 않음
    live.at = Date.now();
    try {
      const r = await fetch('/api/sa-list', { credentials: 'same-origin', headers: { Accept: 'application/json' } });
      const j = await r.json().catch(() => null);
      if (r.ok && j && j.ok) { live.data = j; live.reason = ''; return j; }
      live.reason = (j && REASONS[j.error]) || ('서버 응답 ' + r.status + (j && j.error ? ' ' + j.error : ''));
    } catch (e) {
      live.reason = '서버에 연결하지 못함 (로그인이 끝났으면 새로고침)';
    }
    return live.data; // 전에 받은 값이 있으면 그대로 씀
  }
  async function loadPage(id) {
    if (SA.TITLES[id]) {
      const data = await getSa();
      if (data) { const p = SA.build(id, data); if (p) return Object.assign(p, { live: true }); }
    }
    const p = window.SAMPLE.pages[id];
    return p ? Object.assign({ id, live: false }, p) : null;
  }
  async function loadCar(plate) {
    if (live.data) {
      const r = SA.car(plate, live.data);
      if (r) return r;
    }
    const c = window.SAMPLE.cars[plate];
    if (c) return Object.assign({ plate }, c);
    // 상세 자료가 없는 예시 차: 목록 줄에서 찾은 값만 보여 줌
    for (const id in window.SAMPLE.pages) {
      const p = window.SAMPLE.pages[id];
      const i = p.cols.indexOf('차량번호');
      const r = i < 0 ? null : p.rows.find(x => x[i] === plate);
      if (r) return { plate, basic: p.cols.map((h, k) => [h, r[k]]) };
    }
    return null;
  }
  function groupOf(id) { return MENU.find(g => g.items.includes(id)); }
  function titleOf(id) { if (SA.TITLES[id]) return SA.TITLES[id][0]; const p = window.SAMPLE.pages[id]; return p ? p.title : id; }

  // ---- 접힘 상태는 이 기기에만 기억 ----
  function loadOpen() {
    try {
      const v = JSON.parse(localStorage.getItem('bp.menuOpen') || 'null');
      if (v && typeof v === 'object') return v;
    } catch (e) { /* 무시 */ }
    return { sa: true, bp: true };
  }
  function saveOpen() {
    try { localStorage.setItem('bp.menuOpen', JSON.stringify(state.open)); } catch (e) { /* 무시 */ }
  }

  // ---- 그리기 도우미 ----
  function el(tag, attrs, children) {
    const n = document.createElement(tag);
    if (attrs) {
      for (const k in attrs) {
        const v = attrs[k];
        if (v == null || v === false) continue;
        if (k === 'class') n.className = v;
        else if (k === 'text') n.textContent = v;
        else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
        else n.setAttribute(k, v === true ? '' : v);
      }
    }
    (children || []).forEach(c => { if (c != null) n.append(c); });
    return n;
  }
  const carHref = plate => '#car/' + encodeURIComponent(plate);
  function cell(v, isPlate) {
    const s = String(v == null ? '' : v);
    return (isPlate === undefined ? PLATE.test(s) : isPlate && s) ? el('td', null, [el('a', { class: 'plate', href: carHref(s), text: s })]) : el('td', { text: s });
  }

  // ---- 왼쪽 메뉴 ----
  function renderMenu() {
    const box = document.getElementById('tree');
    box.replaceChildren();
    const counts = live.data ? SA.counts(live.data) : (window.SAMPLE.counts || {});
    MENU.forEach(g => {
      const open = state.open[g.id] !== false;
      const listId = 'tree-' + g.id;
      box.append(el('button', {
        class: 'branch', type: 'button', 'aria-expanded': String(open), 'aria-controls': listId,
        onclick: () => { state.open[g.id] = !open; saveOpen(); renderMenu(); },
      }, [
        el('span', { class: 'arrow', style: 'color:' + g.arrow, text: open ? '▾' : '▸', 'aria-hidden': 'true' }),
        el('span', { class: 'dot', style: 'background:' + g.color, 'aria-hidden': 'true' }),
        el('span', { class: 'grow', text: g.name }),
      ]));
      if (!open) return;
      const list = el('div', { class: 'leaves', id: listId });
      g.items.forEach(id => {
        const on = id === state.sel;
        const n = counts[id] || '';
        list.append(el('a', { class: 'leaf' + (on ? ' on' : ''), href: '#' + id, 'aria-current': on ? 'page' : null }, [
          el('span', { class: 'grow', text: titleOf(id) }),
          n ? el('span', { class: 'badge', text: n, 'aria-label': n + '대' }) : null,
        ]));
      });
      box.append(list);
    });
  }

  // ---- 목록 화면 ----
  // 검색에 맞는 줄 번호들
  function filteredIdx() {
    const p = state.page;
    if (!p) return [];
    const q = state.query.trim().toLowerCase().replace(/\s+/g, '');
    const all = p.rows.map((_, i) => i);
    if (!q) return all;
    return all.filter(i => p.rows[i].some(v => String(v).toLowerCase().replace(/\s+/g, '').includes(q)));
  }
  function filteredRows() { return filteredIdx().map(i => state.page.rows[i]); }

  function renderPage(view) {
    const p = state.page;
    const g = groupOf(state.sel);
    document.title = (p ? p.title + ' · ' : '') + '계양 B/P 현황';
    view.append(el('div', { class: 'top' }, [
      el('div', { class: 'top-text' }, [
        el('div', { class: 'crumb', text: (g ? g.name : '') + ' › ' + (p ? p.title : '') }),
        el('h1', { text: p ? p.title : '화면을 찾을 수 없습니다' }),
        el('div', { class: 'desc', text: p ? p.desc : '' }),
      ]),
      el('label', { class: 'search' }, [
        svgSearch(),
        el('input', { id: 'search', type: 'search', placeholder: '차량번호 · RO번호', 'aria-label': '이 표에서 검색',
          oninput: e => { state.query = e.target.value; renderTable(); } }),
      ]),
      el('button', { class: 'btn', type: 'button', text: '엑셀 내려받기', onclick: downloadCsv }),
    ]));
    if (!p) return;

    view.append(el('section', { class: 'cards', 'aria-label': '요약' }, p.cards.map((c, i) => el('div', { class: 'card' }, [
      el('div', { class: 'card-label', text: c[0] }),
      el('div', { class: 'card-value', style: 'color:' + CARD_COLORS[i % 4], text: c[1] }),
    ]))));

    const table = el('section', { class: 'panel grow-panel' }, [
      el('div', { class: 'panel-head' }, [el('span', { text: p.tableTitle }), el('span', { id: 'rowCount', class: 'row-count' })]),
      el('div', { class: 'table-wrap' }, [el('table', { class: 't' }, [el('thead', { id: 'thead' }), el('tbody', { id: 'tbody' })])]),
    ]);
    if (p.bars) {
      view.append(el('div', { class: 'split' }, [table, renderBars(p.bars)]));
    } else {
      view.append(table);
    }
    renderTable();
  }

  function renderBars(bars) {
    const max = Math.max(1, ...bars.items.map(b => b[1]));
    return el('section', { class: 'panel side-panel' }, [
      el('div', { class: 'panel-head' }, [el('span', { text: bars.title })]),
      el('div', { class: 'bars' }, bars.items.map(([name, now, done, color]) => el('div', null, [
        el('div', { class: 'bar-label' }, [
          el('span', null, [el('span', { class: 'dot', style: 'background:' + color, 'aria-hidden': 'true' }), ' ' + name]),
          el('span', { text: done == null ? now + '대' : now + ' / 오늘 완료 ' + done }),
        ]),
        el('div', { class: 'bar-track' }, [el('div', { class: 'bar-fill', style: 'width:' + Math.round(now / max * 100) + '%;background:' + color })]),
      ]))),
    ]);
  }

  function renderTable() {
    const p = state.page;
    const head = document.getElementById('thead');
    const body = document.getElementById('tbody');
    if (!p || !head) return;
    head.replaceChildren(el('tr', null, p.cols.map(h => el('th', { scope: 'col', text: h }))));
    body.replaceChildren();
    const rows = filteredRows();
    const pc = p.plateCol;
    rows.forEach(r => body.append(el('tr', null, r.map((v, k) => cell(v, pc === undefined ? undefined : k === pc)))));
    if (!rows.length) {
      body.append(el('tr', null, [el('td', { class: 'empty', colspan: String(p.cols.length),
        text: state.query ? '검색 결과가 없습니다' : '차가 없습니다' })]));
    }
    document.getElementById('rowCount').textContent =
      state.query ? p.rows.length + '줄 중 ' + rows.length + '줄' : rows.length + '줄';
  }

  // ---- 차량 상세 (보기만) ----
  function renderCar(view, plate, c) {
    document.title = plate + ' · 계양 B/P 현황';
    const back = state.page ? '#' + state.sel : '#' + DEFAULT_PAGE;
    view.append(el('div', { class: 'crumb' }, [
      el('a', { href: back, text: '‹ ' + (state.page ? state.page.title : '현황판') + '(으)로 돌아가기' }),
    ]));
    if (!c) {
      view.append(el('section', { class: 'panel pad' }, [el('h1', { text: plate }), el('p', { class: 'desc', text: '이 차량의 자료를 찾지 못했습니다.' })]));
      return;
    }
    if (c.real) { renderRealCar(view, c); return; }
    if (c.basic) {
      view.append(el('section', { class: 'panel pad' }, [
        el('h1', { text: plate }),
        defList(c.basic.filter(x => x[0] !== '차량번호')),
        el('p', { class: 'muted', text: '예시 데이터에는 이 차의 보험·합의·DMS 이력이 없습니다. 실제 데이터를 붙이면 모든 차가 같은 모양으로 나옵니다.' }),
      ]));
      return;
    }
    const stayCls = c.stay >= 14 ? 'tag-red' : c.stay >= 7 ? 'tag-orange' : 'tag-gray';
    view.append(el('section', { class: 'panel pad car-head' }, [
      el('div', { class: 'car-title' }, [
        el('div', { class: 'row-wrap' }, [
          el('h1', { text: plate }),
          el('span', { class: 'tag ' + stayCls, text: '체류 ' + c.stay + '일' }),
          el('span', { class: 'tag tag-orange', text: c.status }),
        ]),
        el('div', { class: 'desc', text: [c.model, '컬러 ' + c.color, 'RO ' + c.ro, '담당 ' + c.sa, '입고 ' + c.inAt, '출고예정 ' + c.outPlan].join(' · ') }),
      ]),
      el('ol', { class: 'stages', 'aria-label': '진행 단계' }, c.stages.map(([name, st]) =>
        el('li', { class: 'stage ' + st, 'aria-current': st === 'now' ? 'step' : null, text: name + (st === 'done' ? ' ✓' : '') }))),
    ]));

    view.append(el('div', { class: 'grid3' }, [
      el('section', { class: 'panel pad' }, [el('h2', { class: 'h-ins', text: '보험' }), defList(c.insurance)]),
      noteBox('고객과 합의한 내용', 'h-agree', c.agreement, ''),
      noteBox('SA 전달사항', 'h-sa', c.saNote, 'note-yellow'),
    ]));

    view.append(el('div', { class: 'split' }, [
      el('section', { class: 'panel grow-panel' }, [
        el('div', { class: 'panel-head' }, [el('span', { text: 'DMS 작업 이력' })]),
        el('div', { class: 'table-wrap' }, [el('table', { class: 't' }, [
          el('thead', null, [el('tr', null, ['부서', '작업자', '작업명', '시작', '종료', '상태'].map(h => el('th', { scope: 'col', text: h })))]),
          el('tbody', null, c.dms.map(r => el('tr', null, [
            el('td', { class: DEPT_TAG[r[0]] ? 'dept ' + DEPT_TAG[r[0]] : '', text: r[0] }),
            el('td', { text: r[1] }), el('td', { text: r[2] }), el('td', { text: r[3] }), el('td', { text: r[4] }),
            el('td', null, [el('span', { class: 'tag ' + (r[5] === '완료' ? 'tag-green' : 'tag-orange'), text: r[5] })]),
          ]))),
        ])]),
        el('div', { class: 'muted foot', text: 'DMS작업 탭에서 15분마다 갱신' }),
      ]),
      el('section', { class: 'panel pad side-panel' }, [
        el('h2', { text: '부서 전달사항' }),
        el('div', { class: 'dept-notes' }, c.deptNotes.map(([d, text, by]) => el('div', { class: 'dept-note' }, [
          el('span', { class: 'tag ' + DEPT_TAG[d], text: d }),
          text ? el('div', null, [document.createTextNode(text), el('div', { class: 'muted small', text: by })])
               : el('div', { class: 'muted', text: '없음' }),
        ]))),
        el('p', { class: 'muted small', text: '전달사항 쓰기는 로그인을 붙인 뒤 추가합니다.' }),
      ]),
    ]));
  }

  // 실제 통합목록 한 줄을 묶음별로 보여 줌 (보기만)
  function renderRealCar(view, c) {
    const d = parseFloat(c.stay);
    const stayCls = d >= 14 ? 'tag-red' : d >= 7 ? 'tag-orange' : 'tag-gray';
    view.append(el('section', { class: 'panel pad car-head' }, [
      el('div', { class: 'row-wrap' }, [
        el('h1', { text: c.plate }),
        c.stay !== '' ? el('span', { class: 'tag ' + stayCls, text: '숙박 ' + c.stay + '일' }) : null,
        c.zone ? el('span', { class: 'tag tag-orange', text: c.zone }) : null,
      ]),
    ]));
    view.append(el('div', { class: 'grid2' }, c.groups.map(([name, pairs]) =>
      el('section', { class: 'panel pad' + (name === '전달사항' ? ' note-yellow' : '') }, [el('h2', { text: name }), defList(pairs)]))));
    view.append(el('p', { class: 'muted small', text: '통합목록 탭 그대로입니다. 고치기는 아직 시트에서 합니다.' }));
  }

  function defList(pairs) {
    const dl = el('dl', { class: 'dl' });
    pairs.forEach(([k, v]) => { dl.append(el('dt', { text: k }), el('dd', { text: String(v == null || v === '' ? '-' : v) })); });
    return dl;
  }
  function noteBox(title, hCls, note, boxCls) {
    return el('section', { class: 'panel pad ' + boxCls }, [
      el('h2', { class: hCls, text: title }),
      note && note.text ? el('p', { class: 'note-text', text: note.text }) : el('p', { class: 'muted', text: '없음' }),
      note && note.by ? el('div', { class: 'muted small', text: note.by }) : null,
    ]);
  }
  function svgSearch() {
    const ns = 'http://www.w3.org/2000/svg';
    const s = document.createElementNS(ns, 'svg');
    s.setAttribute('width', '16'); s.setAttribute('height', '16'); s.setAttribute('viewBox', '0 0 24 24');
    s.setAttribute('fill', 'none'); s.setAttribute('stroke', '#64748B'); s.setAttribute('stroke-width', '2'); s.setAttribute('aria-hidden', 'true');
    const c = document.createElementNS(ns, 'circle'); c.setAttribute('cx', '11'); c.setAttribute('cy', '11'); c.setAttribute('r', '7');
    const p = document.createElementNS(ns, 'path'); p.setAttribute('d', 'M20 20l-3.5-3.5');
    s.append(c, p);
    return s;
  }

  // ---- 엑셀 내려받기 (엑셀에서 한글이 깨지지 않게 BOM 붙인 CSV) ----
  function csvCell(v) {
    let s = String(v == null ? '' : v);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // 엑셀 수식으로 읽히지 않게
    return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  function downloadCsv() {
    const p = state.page;
    if (!p) return;
    // 실제 데이터는 목록에 안 보이는 칸까지 전부 내려받음
    const src = p.full || { cols: p.cols, rows: p.rows };
    const lines = [src.cols].concat(filteredIdx().map(i => src.rows[i])).map(r => r.map(csvCell).join(','));
    const blob = new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const d = new Date();
    const ymd = d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0');
    const a = el('a', { href: URL.createObjectURL(blob), download: p.title + '_' + ymd + '.csv' });
    document.body.append(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }

  // ---- 위 띠: 실제 데이터인지 예시인지 ----
  function setNote() {
    const n = document.getElementById('dataNote');
    const p = state.page;
    const isLive = location.hash.startsWith('#car/') ? !!live.data : !!(p && p.live);
    n.className = 'data-note ' + (isLive ? 'live' : 'sample');
    if (isLive) {
      n.textContent = '실제 시트 데이터 · 시트 갱신 ' + (live.data.updated || '-') + (live.reason ? ' (최신 읽기 실패: ' + live.reason + ')' : '');
    } else {
      n.textContent = '이 화면은 예시(가짜) 데이터입니다.' + (p && SA.TITLES[state.sel] && live.reason ? ' 실제 시트를 못 읽은 이유: ' + live.reason : ' 실제 시트 연결은 차례로 붙입니다.');
    }
    document.getElementById('updated').textContent = live.data ? '시트 갱신 ' + (live.data.updated || '-') : window.SAMPLE.updated;
  }

  // ---- 화면 이동 ----
  async function go() {
    const hash = decodeURIComponent(location.hash.slice(1));
    const view = document.getElementById('view');
    if (hash.startsWith('car/')) {
      const plate = hash.slice(4);
      if (!state.page) state.page = await loadPage(state.sel); // 상세로 바로 들어온 경우 메뉴 표시용
      const c = await loadCar(plate);
      view.replaceChildren();
      renderCar(view, plate, c);
    } else {
      const id = hash || DEFAULT_PAGE;
      state.sel = groupOf(id) ? id : DEFAULT_PAGE;
      const g = groupOf(state.sel);
      if (g && state.open[g.id] === false) { state.open[g.id] = true; saveOpen(); }
      state.query = '';
      state.page = await loadPage(state.sel);
      view.replaceChildren();
      renderPage(view);
    }
    setNote();
    renderMenu();
    window.scrollTo(0, 0);
    document.body.classList.remove('menu-open');
    document.getElementById('menuBtn').setAttribute('aria-expanded', 'false');
  }

  document.addEventListener('DOMContentLoaded', () => {
    document.getElementById('menuBtn').addEventListener('click', e => {
      const open = document.body.classList.toggle('menu-open');
      e.currentTarget.setAttribute('aria-expanded', String(open));
    });
    window.addEventListener('hashchange', go);
    go();
  });
})();
