// 계양 B/P 현황 — 한 페이지 트리 메뉴 뼈대
// 메뉴(MENU)는 시트 탭 구성과 같게 둔다. 화면 데이터는 loadPage()가 가져온다.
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

  const state = {
    sel: DEFAULT_PAGE,
    open: loadOpen(),
    page: null,
    query: '',
  };

  // ---- 데이터 ----
  // 지금은 예시 데이터. 3일차(DB)부터는 fetch('/api/page/' + id) 로 바꾼다.
  async function loadPage(id) {
    const p = window.SAMPLE.pages[id];
    return p ? Object.assign({ id }, p) : null;
  }
  function groupOf(id) {
    return MENU.find(g => g.items.includes(id));
  }
  function titleOf(id) {
    const p = window.SAMPLE.pages[id];
    return p ? p.title : id;
  }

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

  function renderMenu() {
    const box = document.getElementById('tree');
    box.replaceChildren();
    const counts = window.SAMPLE.counts || {};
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
        list.append(el('a', {
          class: 'leaf' + (on ? ' on' : ''), href: '#' + id, 'aria-current': on ? 'page' : null,
        }, [
          el('span', { class: 'grow', text: titleOf(id) }),
          n ? el('span', { class: 'badge', text: n, 'aria-label': n + '대' }) : null,
        ]));
      });
      box.append(list);
    });
  }

  function filteredRows() {
    const p = state.page;
    if (!p) return [];
    const q = state.query.trim().toLowerCase().replace(/\s+/g, '');
    if (!q) return p.rows;
    return p.rows.filter(r => r.some(v => String(v).toLowerCase().replace(/\s+/g, '').includes(q)));
  }

  function renderPage() {
    const p = state.page;
    const g = groupOf(state.sel);
    document.getElementById('crumb').textContent = (g ? g.name : '') + ' › ' + (p ? p.title : '');
    document.getElementById('title').textContent = p ? p.title : '화면을 찾을 수 없습니다';
    document.getElementById('desc').textContent = p ? p.desc : '';
    document.title = (p ? p.title + ' · ' : '') + '계양 B/P 현황';

    const cards = document.getElementById('cards');
    cards.replaceChildren();
    (p ? p.cards : []).forEach((c, i) => {
      cards.append(el('div', { class: 'card' }, [
        el('div', { class: 'card-label', text: c[0] }),
        el('div', { class: 'card-value', style: 'color:' + CARD_COLORS[i % 4], text: c[1] }),
      ]));
    });

    document.getElementById('tableTitle').textContent = p ? p.tableTitle : '';
    renderTable();
  }

  function renderTable() {
    const p = state.page;
    const head = document.getElementById('thead');
    const body = document.getElementById('tbody');
    head.replaceChildren();
    body.replaceChildren();
    if (!p) return;
    head.append(el('tr', null, p.cols.map(h => el('th', { scope: 'col', text: h }))));
    const rows = filteredRows();
    rows.forEach(r => body.append(el('tr', null, r.map(v => el('td', { text: String(v) })))));
    if (!rows.length) {
      body.append(el('tr', null, [el('td', { class: 'empty', colspan: String(p.cols.length),
        text: state.query ? '검색 결과가 없습니다' : '차가 없습니다' })]));
    }
    document.getElementById('rowCount').textContent =
      state.query ? p.rows.length + '줄 중 ' + rows.length + '줄' : rows.length + '줄';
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
    const lines = [p.cols].concat(filteredRows()).map(r => r.map(csvCell).join(','));
    const blob = new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const d = new Date();
    const ymd = d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0');
    const a = el('a', { href: URL.createObjectURL(blob), download: p.title + '_' + ymd + '.csv' });
    document.body.append(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }

  // ---- 화면 이동 (#sa-list 처럼 주소 끝으로 기억 → 새로고침·즐겨찾기 가능) ----
  async function go() {
    const id = decodeURIComponent(location.hash.slice(1)) || DEFAULT_PAGE;
    state.sel = groupOf(id) ? id : DEFAULT_PAGE;
    const g = groupOf(state.sel);
    if (g && state.open[g.id] === false) { state.open[g.id] = true; saveOpen(); }
    state.query = '';
    document.getElementById('search').value = '';
    state.page = await loadPage(state.sel);
    renderMenu();
    renderPage();
    document.body.classList.remove('menu-open');
    document.getElementById('menuBtn').setAttribute('aria-expanded', 'false');
  }

  document.addEventListener('DOMContentLoaded', () => {
    document.getElementById('search').addEventListener('input', e => { state.query = e.target.value; renderTable(); });
    document.getElementById('download').addEventListener('click', downloadCsv);
    document.getElementById('menuBtn').addEventListener('click', e => {
      const open = document.body.classList.toggle('menu-open');
      e.currentTarget.setAttribute('aria-expanded', String(open));
    });
    document.getElementById('updated').textContent = window.SAMPLE.updated;
    window.addEventListener('hashchange', go);
    go();
  });
})();
