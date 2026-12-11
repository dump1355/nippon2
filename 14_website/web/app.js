// 계양 B/P 현황 — 두 시트(SA 통합 입고리스트, 계양B/P작업현황)의 보이는 탭을 시트 모양 그대로 보여 줌 (보기만)
// 주소: #sa/통합목록, #bp/Car Stock통합, 차량 상세는 #car/12가3456
// 데이터: /api/tab?book=sa|bp(&tab=이름) — 글자·배경색·글자색·굵기·병합·칸 너비. 차량 상세는 /api/sa-list.
(function () {
  'use strict';

  const BOOKS = [
    { id: 'sa', name: 'SA 통합 입고리스트', color: '#3B82F6', arrow: '#93C5FD',
      fallback: ['통합목록', '장성환', '장용천', '이승윤', '양영준', '금일입고', '작업중', '세차·출고대기', '완료차량', '취소', 'F/L 차량', 'XEV 차량', '카톡방', '설정'] },
    { id: 'bp', name: '계양B/P 작업현황', color: '#EA580C', arrow: '#FDBA74',
      fallback: ['Car Stock통합', '판금', '도장', 'IR', '연동현황', 'DMS작업현황'] },
  ];
  const DEFAULT = 'sa/통합목록';
  const PLATE = /^\d{2,3}[가-힣]\s?\d{4}$/;
  const REASONS = {
    not_configured: '서버 로그인 설정이 아직 없음',
    no_login: '로그인이 필요함 — 새로고침 해 주세요', bad_token: '로그인 확인 실패 — 새로고침 해 주세요',
    expired: '로그인 시간이 지남 — 새로고침 해 주세요', certs: '로그인 확인 서버에 연결하지 못함',
    sa_not_configured: '시트 연결 설정 전', sheet_unreachable: '시트에 연결하지 못함',
    sheet_token: '시트 연결 토큰이 맞지 않음', sheet_no_tab: '시트에 그 탭이 없음(숨겼거나 이름이 바뀜)',
    sheet_bad: '시트 응답이 이상함 (시트 쪽 web_tab 기능을 아직 안 올렸을 수 있음)',
  };

  const state = { key: DEFAULT, open: loadOpen(), tab: null, query: '', tabs: {} };
  const memo = new Map(); // 1분 동안 같은 탭은 다시 묻지 않음

  // ---- 데이터 ----
  async function api(path) {
    const hit = memo.get(path);
    if (hit && Date.now() - hit.at < 60000) return hit.data;
    let data;
    try {
      const r = await fetch(path, { credentials: 'same-origin', headers: { Accept: 'application/json' } });
      data = await r.json().catch(() => null);
      if (!data) data = { ok: false, error: '서버 응답 ' + r.status };
    } catch (e) {
      data = { ok: false, error: 'offline' };
    }
    if (data.ok) memo.set(path, { at: Date.now(), data });
    return data;
  }
  const why = e => REASONS[e] || (e === 'offline' ? '서버에 연결하지 못함 (로그인이 끝났으면 새로고침)' : String(e || '알 수 없음'));
  async function loadTabs() {
    await Promise.all(BOOKS.map(async b => {
      const d = await api('/api/tab?book=' + b.id);
      if (d.ok && d.tabs && d.tabs.length) state.tabs[b.id] = d.tabs;
    }));
  }

  // ---- 접힘 상태는 이 기기에만 기억 ----
  function loadOpen() {
    try { const v = JSON.parse(localStorage.getItem('bp.menuOpen') || 'null'); if (v && typeof v === 'object') return v; } catch (e) { /* 무시 */ }
    return { sa: true, bp: true };
  }
  function saveOpen() { try { localStorage.setItem('bp.menuOpen', JSON.stringify(state.open)); } catch (e) { /* 무시 */ } }

  // ---- 그리기 도우미 ----
  function el(tag, attrs, children) {
    const n = document.createElement(tag);
    if (attrs) {
      for (const k in attrs) {
        const v = attrs[k];
        if (v == null || v === false) continue;
        if (k === 'class') n.className = v;
        else if (k === 'text') n.textContent = v;
        else if (k === 'style') n.style.cssText = v;
        else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
        else n.setAttribute(k, v === true ? '' : v);
      }
    }
    (children || []).forEach(c => { if (c != null) n.append(c); });
    return n;
  }
  const keyHref = key => '#' + key.split('/').map(encodeURIComponent).join('/');
  function setNote(kind, text) {
    const n = document.getElementById('dataNote');
    n.className = 'data-note ' + kind;
    n.textContent = text;
  }

  // ---- 왼쪽 메뉴 ----
  function renderMenu() {
    const box = document.getElementById('tree');
    box.replaceChildren();
    BOOKS.forEach(b => {
      const open = state.open[b.id] !== false;
      const listId = 'tree-' + b.id;
      box.append(el('button', {
        class: 'branch', type: 'button', 'aria-expanded': String(open), 'aria-controls': listId,
        onclick: () => { state.open[b.id] = !open; saveOpen(); renderMenu(); },
      }, [
        el('span', { class: 'arrow', style: 'color:' + b.arrow, text: open ? '▾' : '▸', 'aria-hidden': 'true' }),
        el('span', { class: 'dot', style: 'background:' + b.color, 'aria-hidden': 'true' }),
        el('span', { class: 'grow', text: b.name }),
      ]));
      if (!open) return;
      const list = el('div', { class: 'leaves', id: listId });
      (state.tabs[b.id] || []).forEach(t => {
        const key = b.id + '/' + t.name;
        const on = key === state.key;
        list.append(el('a', { class: 'leaf' + (on ? ' on' : ''), href: keyHref(key), 'aria-current': on ? 'page' : null }, [
          el('span', { class: 'tabdot', style: 'background:' + (t.color || 'transparent'), 'aria-hidden': 'true' }),
          el('span', { class: 'grow', text: t.name }),
        ]));
      });
      box.append(list);
    });
  }

  // ---- 탭 화면 (시트 모양 그대로) ----
  function renderTabPage(view, book, name, d) {
    const b = BOOKS.find(x => x.id === book);
    document.title = name + ' · 계양 B/P 현황';
    view.append(el('div', { class: 'top' }, [
      el('div', { class: 'top-text' }, [
        el('div', { class: 'crumb', text: (b ? b.name : '') + ' › ' + name }),
        el('h1', { text: name }),
      ]),
      el('label', { class: 'search' }, [
        svgSearch(),
        el('input', { id: 'search', type: 'search', placeholder: '차량번호 · RO번호 · 이름', 'aria-label': '이 탭에서 검색',
          oninput: e => { state.query = e.target.value; drawGrid(); } }),
      ]),
      el('button', { class: 'btn', type: 'button', text: '엑셀 내려받기', onclick: downloadCsv }),
    ]));
    if (!d.ok) {
      view.append(el('section', { class: 'panel pad' }, [el('p', { class: 'muted', text: '이 탭을 불러오지 못했습니다: ' + why(d.error) })]));
      return;
    }
    view.append(el('div', { class: 'row-count', id: 'rowCount' }));
    view.append(el('div', { class: 'sheet-wrap', id: 'sheetWrap' }));
    drawGrid();
  }

  // 검색어가 있으면 고정 행(위 현황판·머리글) 아래 줄 중 맞는 줄만
  function visibleRows() {
    const d = state.tab;
    const q = state.query.trim().toLowerCase().replace(/\s+/g, '');
    const all = d.rows.map((_, i) => i);
    if (!q) return all;
    return all.filter(i => i < d.frozen || d.rows[i].some(v => String(v).toLowerCase().replace(/\s+/g, '').includes(q)));
  }

  function drawGrid() {
    const d = state.tab;
    const wrap = document.getElementById('sheetWrap');
    if (!d || !d.ok || !wrap) return;
    const rows = visibleRows();
    const filtering = rows.length !== d.rows.length;
    const cols = d.widths.length;

    // 병합: 검색 중에는 고정 행 안의 병합만 씀
    const span = new Map(), covered = new Set();
    d.merges.forEach(([r, c, nr, nc]) => {
      if (filtering && r + nr > d.frozen) return;
      span.set(r + ',' + c, [nr, nc]);
      for (let i = r; i < r + nr; i++) for (let j = c; j < c + nc; j++) if (i !== r || j !== c) covered.add(i + ',' + j);
    });

    const table = el('table', { class: 'sheet' });
    const cg = el('colgroup');
    d.widths.forEach(w => cg.append(el('col', { style: 'width:' + Math.max(24, w) + 'px' })));
    table.append(cg);
    table.style.width = d.widths.reduce((a, w) => a + Math.max(24, w), 0) + 'px';

    const head = el('thead'), body = el('tbody');
    rows.forEach(ri => {
      const tr = el('tr');
      for (let ci = 0; ci < cols; ci++) {
        if (covered.has(ri + ',' + ci)) continue;
        tr.append(gridCell(d, ri, ci, span.get(ri + ',' + ci)));
      }
      (ri < d.frozen ? head : body).append(tr);
    });
    if (d.frozen > 0 && head.lastChild) head.lastChild.classList.add('stick'); // 칸 이름 줄은 내려도 보이게
    table.append(head, body);
    wrap.replaceChildren(table);
    const n = d.rows.length - d.frozen, m = rows.length - d.frozen;
    document.getElementById('rowCount').textContent = filtering ? n + '줄 중 ' + m + '줄' : n + '줄';
  }

  function gridCell(d, ri, ci, sp) {
    const raw = String(d.rows[ri][ci] == null ? '' : d.rows[ri][ci]);
    const [bg, fg, bold, size, align] = d.styles[d.st[ri][ci]] || [];
    let css = '';
    if (bg && bg.toLowerCase() !== '#ffffff') css += 'background:' + bg + ';';
    if (fg && fg.toLowerCase() !== '#000000') css += 'color:' + fg + ';';
    if (String(bold) === '1') css += 'font-weight:700;';
    const pt = parseFloat(size);
    if (pt && pt !== 10) css += 'font-size:' + Math.round(pt * 1.25) + 'px;';
    if (align === 'center' || align === 'right') css += 'text-align:' + align + ';';
    const td = el('td', { style: css || null, colspan: sp && sp[1] > 1 ? String(sp[1]) : null, rowspan: sp && sp[0] > 1 ? String(sp[0]) : null });
    if (raw === 'TRUE') { td.append(el('span', { class: 'chk on', text: '✔', 'aria-label': '체크됨' })); return td; }
    if (raw === 'FALSE') { td.append(el('span', { class: 'chk', 'aria-label': '체크 안 됨' })); return td; }
    if (ri >= d.frozen && PLATE.test(raw)) {
      td.append(el('a', { class: 'plate', href: '#car/' + encodeURIComponent(raw.replace(/\s+/g, '')), text: raw }));
    } else {
      td.textContent = raw;
    }
    if (raw.includes('\n')) td.classList.add('multi');
    // 시트처럼: 오른쪽 칸이 비어 있으면 긴 글자가 옆 칸으로 넘쳐 보이게
    else if (raw && !sp && align !== 'center' && align !== 'right') {
      // 시트처럼: 오른쪽 칸이 비어 있으면 긴 글자가 그 빈 칸들까지만 넘쳐 보이게
      let w = Math.max(24, d.widths[ci]) - 10, k = ci + 1;
      while (k < d.widths.length && d.rows[ri][k] === '') { w += Math.max(24, d.widths[k]); k++; }
      if (k > ci + 1) {
        td.classList.add('spill');
        const box = el('span', { class: 'spillbox', style: 'width:' + w + 'px' });
        box.append(...td.childNodes);
        td.append(box);
      }
    }
    if (raw.length > 12) td.title = raw;
    return td;
  }

  // ---- 차량 상세 (통합목록 한 줄, 보기만) ----
  function renderCar(view, plate, c, err) {
    document.title = plate + ' · 계양 B/P 현황';
    view.append(el('div', { class: 'crumb' }, [el('a', { href: keyHref(state.key), text: '‹ ' + state.key.split('/').slice(1).join('/') + '(으)로 돌아가기' })]));
    if (!c) {
      view.append(el('section', { class: 'panel pad' }, [el('h1', { text: plate }),
        el('p', { class: 'desc', text: err ? '불러오지 못했습니다: ' + why(err) : '통합목록에 이 차가 없습니다 (완료·취소된 차일 수 있음).' })]));
      return;
    }
    const n = parseFloat(c.stay);
    const stayCls = n >= 14 ? 'tag-red' : n >= 7 ? 'tag-orange' : 'tag-gray';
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

  // ---- 엑셀 내려받기 (BOM 붙인 CSV, 지금 보이는 줄) ----
  function csvCell(v) {
    let s = String(v == null ? '' : v);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  function downloadCsv() {
    const d = state.tab;
    if (!d || !d.ok) return;
    const lines = visibleRows().map(i => d.rows[i].map(csvCell).join(','));
    const blob = new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const t = new Date();
    const ymd = t.getFullYear() + String(t.getMonth() + 1).padStart(2, '0') + String(t.getDate()).padStart(2, '0');
    const a = el('a', { href: URL.createObjectURL(blob), download: d.tab + '_' + ymd + '.csv' });
    document.body.append(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }

  // ---- 화면 이동 ----
  let seq = 0;
  async function go() {
    const my = ++seq;
    const hash = location.hash.slice(1).split('/').map(x => { try { return decodeURIComponent(x); } catch (e) { return x; } });
    const view = document.getElementById('view');
    document.body.classList.remove('menu-open');
    document.getElementById('menuBtn').setAttribute('aria-expanded', 'false');
    window.scrollTo(0, 0);

    if (hash[0] === 'car' && hash[1]) {
      const plate = hash.slice(1).join('/');
      view.replaceChildren(el('p', { class: 'muted', text: '불러오는 중…' }));
      const d = await api('/api/sa-list');
      if (my !== seq) return;
      view.replaceChildren();
      renderCar(view, plate, d.ok ? window.SaData.car(plate, d) : null, d.ok ? null : d.error);
      setNote(d.ok ? 'live' : 'sample', d.ok ? '실제 시트 데이터 · 통합목록 갱신 ' + (d.updated || '-') : '불러오지 못함: ' + why(d.error));
      renderMenu();
      return;
    }
    const book = BOOKS.some(b => b.id === hash[0]) ? hash[0] : null;
    const key = book && hash[1] ? book + '/' + hash.slice(1).join('/') : DEFAULT;
    if (state.key !== key) state.query = '';
    state.key = key;
    const [bk, ...rest] = key.split('/');
    const name = rest.join('/');
    if (state.open[bk] === false) { state.open[bk] = true; saveOpen(); }
    renderMenu();
    view.replaceChildren(el('p', { class: 'muted', text: '시트에서 불러오는 중… (처음엔 몇 초 걸립니다)' }));
    setNote('wait', '불러오는 중…');
    const d = await api('/api/tab?book=' + bk + '&tab=' + encodeURIComponent(name));
    if (my !== seq) return;
    state.tab = d.ok ? d : null;
    view.replaceChildren();
    renderTabPage(view, bk, name, d);
    if (state.query) { const s = document.getElementById('search'); if (s) { s.value = state.query; drawGrid(); } }
    const at = d.fetchedAt ? new Date(d.fetchedAt) : new Date();
    setNote(d.ok ? 'live' : 'sample', d.ok
      ? '실제 시트 그대로 · 받은 시각 ' + String(at.getHours()).padStart(2, '0') + ':' + String(at.getMinutes()).padStart(2, '0') + ' (1분마다 새로 받음, 보기만)'
      : '불러오지 못함: ' + why(d.error));
  }

  document.addEventListener('DOMContentLoaded', async () => {
    document.getElementById('menuBtn').addEventListener('click', e => {
      const open = document.body.classList.toggle('menu-open');
      e.currentTarget.setAttribute('aria-expanded', String(open));
    });
    window.addEventListener('hashchange', go);
    BOOKS.forEach(b => { state.tabs[b.id] = b.fallback.map(name => ({ name, color: '' })); });
    renderMenu();
    go();
    await loadTabs();
    renderMenu();
    warmUp();
  });

  // 다른 탭도 뒤에서 미리 받아 둠 (메뉴를 누르면 바로 보이게). 한 번에 2개씩만.
  async function warmUp() {
    const list = [];
    BOOKS.forEach(b => (state.tabs[b.id] || []).forEach(t => list.push('/api/tab?book=' + b.id + '&tab=' + encodeURIComponent(t.name))));
    let i = 0;
    const worker = async () => { while (i < list.length) { const p = list[i++]; if (!memo.has(p)) await api(p); } };
    await Promise.all([worker(), worker()]);
  }
})();
