// 계양 B/P 현황 — 두 시트(SA 통합 입고리스트, 계양B/P작업현황)의 보이는 탭을 읽어서 카드·목록으로 보여 줌 (보기만)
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

  const state = { key: DEFAULT, open: loadOpen(), tab: null, query: '', tabs: {}, lists: [], filters: {}, sort: null };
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
        el('span', { class: 'grow', text: b.name }),
      ]));
      if (!open) return;
      const list = el('div', { class: 'leaves', id: listId });
      (state.tabs[b.id] || []).forEach(t => {
        const key = b.id + '/' + t.name;
        const on = key === state.key;
        list.append(el('a', { class: 'leaf' + (on ? ' on' : ''), href: keyHref(key), 'aria-current': on ? 'page' : null }, [
          el('span', { class: 'tabdot', style: t.color ? 'background:' + t.color : null, 'aria-hidden': 'true' }),
          el('span', { class: 'grow', text: t.name }),
        ]));
      });
      box.append(list);
    });
  }

  // ---- 탭 화면: 위 현황은 카드·작은 표로, 아래 목록은 읽기 쉬운 표로 ----
  // 시트 칸 모양을 그대로 따라 하지 않고, 받은 글자·색을 다시 정리해서 보여 줌.
  const txt = v => String(v == null ? '' : v).trim();
  const isCheck = v => v === 'TRUE' || v === 'FALSE';
  function lum(hex) {
    const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
    if (!m) return 1;
    const n = parseInt(m[1], 16);
    return (0.2126 * (n >> 16 & 255) + 0.7152 * (n >> 8 & 255) + 0.0722 * (n & 255)) / 255;
  }
  function plainBg(hex) { // 흰색·아주 옅은 회색 줄무늬는 '색 없음'
    const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
    if (!m) return true;
    const n = parseInt(m[1], 16), r = n >> 16 & 255, g = n >> 8 & 255, b = n & 255;
    return Math.max(r, g, b) - Math.min(r, g, b) < 14 && lum(hex) > 0.9;
  }
  const sty = (d, r, c) => d.styles[d.st[r] && d.st[r][c]] || [];

  // 병합 정보: 칸 (r,c) 가 몇 칸 넓이인지
  function spanMap(d) {
    const m = new Map();
    d.merges.forEach(([r, c, , nc]) => m.set(r + ',' + c, nc));
    return m;
  }

  // 위 현황(고정 줄 중 머리글 위) 해석
  // 진한 배경의 짧은 글자 = 이름표. 바로 아래 줄들이 값. 값 줄이 1개면 카드, 여러 개면 작은 표.
  function parseSummary(d, H) {
    const out = { title: '', chips: [], notes: [], blocks: [] };
    if (H <= 0) return out;
    const spans = spanMap(d);
    const isLabel = (r, c) => {
      const v = txt(d.rows[r][c]);
      return v && v.length <= 30 && !/^[\d.,%\-]+(대|건|원|명)?$/.test(v) && lum(sty(d, r, c)[0]) < 0.62;
    };
    const filled = r => d.rows[r].some(v => txt(v) !== '');
    const labelRow = r => r > 0 && d.rows[r].some((_, c) => isLabel(r, c));

    // 0번 줄: 제목 + 곁들인 글
    const r0 = d.rows[0].map((v, c) => [c, txt(v)]).filter(x => x[1]);
    if (r0.length) { out.title = r0[0][1]; r0.slice(1).forEach(([c, v]) => addChip(out, v, sty(d, 0, c))); }

    let r = 1;
    while (r < H) {
      if (!filled(r)) { r++; continue; }
      if (!labelRow(r)) {
        d.rows[r].forEach((v, c) => { if (txt(v)) addChip(out, txt(v), sty(d, r, c)); });
        r++;
        continue;
      }
      // 이름표 줄 → 이어지는 값 줄
      const L = r;
      const vals = [];
      r++;
      while (r < H && filled(r) && !labelRow(r)) vals.push(r++);
      // 이름표들을 붙어 있는 묶음으로 나눔
      const labels = [];
      d.rows[L].forEach((v, c) => { if (txt(v)) labels.push({ c, w: spans.get(L + ',' + c) || 1, text: txt(v), bg: sty(d, L, c)[0] }); });
      const groups = [];
      labels.forEach(l => {
        const g = groups[groups.length - 1];
        const prev = g && g[g.length - 1];
        if (prev && l.c <= prev.c + prev.w) g.push(l); else groups.push([l]);
      });
      groups.forEach(g => {
        const valueAt = (row, l) => { for (let c = l.c; c < l.c + l.w; c++) { const v = txt(d.rows[row][c]); if (v) return { v, st: sty(d, row, c) }; } return null; };
        const rows = vals.filter(row => g.some(l => valueAt(row, l)));
        if (rows.length <= 1) {
          const items = g.map(l => ({ label: l.text, acc: l.bg, value: rows.length ? valueAt(rows[0], l) : null }));
          // 첫 칸이 '줄 이름'(숫자 없는 값)이고 나머지가 숫자면 → 카드가 아니라 묶음 제목으로
          let title = '';
          const hasNum = it => it.value && /\d/.test(it.value.v);
          if (items.length >= 3 && !hasNum(items[0]) && items.slice(1).filter(hasNum).length >= items.length / 2) {
            const f = items.shift();
            title = f.label + (f.value ? ' · ' + f.value.v : '');
          }
          out.blocks.push({ type: 'cards', title, items });
        } else {
          out.blocks.push({ type: 'mini', head: g.map(l => l.text), acc: g[0].bg,
            rows: rows.map(row => ({ total: /^(전체|합계)$/.test(txt(d.rows[row][g[0].c])), cells: g.map(l => { const x = valueAt(row, l); return x ? x.v : ''; }) })) });
        }
      });
    }
    // 연달아 나온 카드 묶음은 한 줄로 합침
    const merged = [];
    out.blocks.forEach(b => {
      const last = merged[merged.length - 1];
      if (b.type === 'cards' && last && last.type === 'cards' && !b.title && !last.title) last.items.push(...b.items); else merged.push(b);
    });
    out.blocks = merged;
    return out;
  }
  function addChip(out, v, st) {
    if (isCheck(v) || v.startsWith('←')) return;
    if (/^갱신|\d{1,2}[-/]\d{1,2}\s+\d{1,2}:\d{2}/.test(v) && v.length <= 40) { out.chips.push({ meta: true, text: v }); return; }
    if (v.length > 40) { out.notes.push(v); return; }
    const m = /^(.*?[^\d\s])\s*(\d[\d,.]*\s*(?:대|건|%|명|원)?)(.*)$/.exec(v);
    out.chips.push({ label: m ? m[1] : v, num: m ? m[2] : '', rest: m ? m[3] : '', bg: plainBg(st[0]) ? '' : st[0], fg: plainBg(st[0]) ? '' : st[1] });
  }

  // 아래 목록 해석: 빈 머리글 칸으로 나뉜 표 묶음마다 칸 종류를 정함
  function parseLists(d, H) {
    const head = d.rows[H] || [];
    const body = [];
    for (let r = H + 1; r < d.rows.length; r++) body.push(r);
    const ncol = d.widths.length;
    const colVals = c => body.map(r => txt(d.rows[r][c])).filter(v => v !== '');
    const groups = [];
    let cur = null;
    for (let c = 0; c < ncol; c++) {
      const name = txt(head[c]).replace(/\s*\n\s*/g, ' ');
      const vals = colVals(c);
      if (!name && !vals.length) { cur = null; continue; } // 빈 칸 = 표 사이 구분
      if (!cur) { cur = { cols: [] }; groups.push(cur); }
      if (!vals.length) continue; // 값이 하나도 없는 칸은 숨김
      cur.cols.push({ c, name: name || '(이름 없음)', vals, acc: sty(d, H, c)[0] });
    }
    return groups.filter(g => g.cols.length).map(g => {
      const rows = body.filter(r => g.cols.some(col => txt(d.rows[r][col.c]) !== ''));
      const many = g.cols.length > 6;
      g.cols.forEach(col => {
        const v = col.vals;
        const len = v.reduce((a, s) => a + s.length, 0) / v.length;
        const max = Math.max(...v.map(s => s.length));
        col.check = v.every(isCheck);
        col.plate = v.filter(s => PLATE.test(s)).length >= v.length * 0.6;
        col.num = !col.check && v.every(s => /^-?[\d,.]+\s*(%|대|일|원|건)?$/.test(s));
        col.long = many && !col.plate && (len > 18 || max > 40);
        col.wrap = max > 16 || v.some(s => s.includes('\n'));
        // 화면에 필요한 대략의 칸 너비(px): 머리글과 값 90% 길이 중 큰 쪽
        const ws = v.map(s => textW(s.split('\n')[0])).sort((a, b) => a - b);
        col.w = Math.min(col.wrap ? 200 : 320, Math.max(textW(name) * 0.93 + (col.acc ? 12 : 0), ws[Math.floor(ws.length * 0.9)] || 0)) + 26;
        // 같은 배경색이 이 칸 대부분이면 '입력 칸 표시'일 뿐 → 무시. 드문 색만 강조로 씀
        const cnt = {};
        rows.forEach(r => { if (txt(d.rows[r][col.c])) { const bg = sty(d, r, col.c)[0]; cnt[bg] = (cnt[bg] || 0) + 1; } });
        col.commonBg = new Set(Object.keys(cnt).filter(k => cnt[k] > v.length * 0.5));
        const distinct = new Set(v);
        col.facet = !col.check && !col.num && distinct.size >= 2 && distinct.size <= 10 && distinct.size <= v.length * 0.6 && max <= 12 && v.length >= 4;
      });
      const checks = g.cols.filter(c => c.check);
      g.mergeChecks = checks.length >= 2;
      g.rows = rows;
      g.lead = g.cols.find(c => c.plate) || g.cols[0];
      const fc = g.cols.filter(c => c.facet && c !== g.lead).sort((a, b) => FACET_ORDER(a.name) - FACET_ORDER(b.name));
      g.facets = fc.filter(c => FACET_ORDER(c.name) < 99).slice(0, 2);
      if (!g.facets.length) g.facets = fc.slice(0, 1);
      return g;
    });
  }
  const FACET_PREF = ['구역', '담당SA', '부서', '작업진행현황', '작업상태', 'RO상태'];
  const FACET_ORDER = n => { const i = FACET_PREF.findIndex(p => n.startsWith(p)); return i < 0 ? 99 : i; };

  function renderTabPage(view, book, name, d) {
    const b = BOOKS.find(x => x.id === book);
    document.title = name + ' · 계양 B/P 현황';
    const H = d.ok ? Math.max(0, (d.frozen || 1) - 1) : 0;
    const sum = d.ok ? parseSummary(d, H) : null;
    view.append(el('div', { class: 'top' }, [
      el('div', { class: 'top-text' }, [
        el('div', { class: 'crumb', text: b ? b.name : '' }),
        el('h1', { text: name }),
        sum && sum.title && sum.title !== name ? el('div', { class: 'subtitle', text: sum.title }) : null,
      ]),
      d.ok ? el('label', { class: 'search' }, [
        svgSearch(),
        el('input', { id: 'search', type: 'search', placeholder: '차량번호 · RO번호 · 이름', 'aria-label': '이 탭에서 검색',
          oninput: e => { state.query = e.target.value; drawLists(); } }),
      ]) : null,
      d.ok ? el('button', { class: 'btn', type: 'button', text: '엑셀 내려받기', onclick: downloadCsv }) : null,
    ]));
    if (!d.ok) {
      view.append(el('section', { class: 'panel pad' }, [el('p', { class: 'muted', text: '이 탭을 불러오지 못했습니다: ' + why(d.error) })]));
      return;
    }
    // 이름-값 두 칸짜리 탭(설정 등)
    if (d.frozen === 0 && d.widths.length <= 3) {
      const dl = el('dl', { class: 'kv' });
      d.rows.forEach(r => { const k = txt(r[0]); if (!k && !txt(r[1])) return; dl.append(el('dt', { text: k || ' ' }), el('dd', { text: r.slice(1).map(txt).filter(Boolean).join('  ·  ') || '-' })); });
      view.append(el('section', { class: 'panel' }, [dl]));
      return;
    }
    renderSummary(view, book, sum);
    state.lists = parseLists(d, H);
    state.filters = {};
    view.append(el('div', { id: 'lists', class: 'lists' }));
    drawLists();
  }

  function renderSummary(view, book, s) {
    if (s.chips.length) {
      view.append(el('div', { class: 'chips' }, s.chips.map(c => c.meta
        ? el('span', { class: 'chip meta', text: c.text })
        : el('span', { class: 'chip', style: c.bg ? 'background:' + c.bg + ';border-color:transparent;color:' + c.fg : null },
          [c.label ? document.createTextNode(c.label) : null, c.num ? el('b', { text: c.num, style: c.fg ? 'color:' + c.fg : null }) : null, c.rest ? document.createTextNode(c.rest) : null]))));
    }
    s.notes.forEach(n => view.append(el('p', { class: 'notes-line', text: n })));
    const minis = [];
    const flushMinis = () => { if (minis.length) { view.append(el('div', { class: 'minis' }, minis.splice(0))); } };
    s.blocks.forEach(bk => {
      if (bk.type === 'mini') { minis.push(miniTable(bk)); return; }
      flushMinis();
      if (bk.title) view.append(el('h3', { class: 'group-title', text: bk.title }));
      view.append(el('div', { class: 'cards' }, bk.items.map(it => card(book, it))));
    });
    flushMinis();
  }
  function card(book, it) {
    const open = /▶\s*탭\s*열기/.test(it.label);
    const label = it.label.replace(/\s*▶.*$/, '');
    const lines = it.value ? it.value.v.split('\n') : ['-'];
    const big = lines[0];
    const textish = big.length > 9 && !/^[\d,.]+/.test(big);
    const tabOk = open && (state.tabs[book] || []).some(t => t.name === label);
    const kids = [
      el('div', { class: 'card-label', text: label }),
      el('div', { class: 'card-value' + (textish ? ' text' : big.length > 9 ? ' long' : ''), text: big }),
      lines.length > 1 ? el('div', { class: 'card-more', text: lines.slice(1).join('\n') }) : null,
    ];
    const css = '--acc:' + (it.acc || '#9AA5B1');
    return tabOk ? el('a', { class: 'card', href: keyHref(book + '/' + label), style: css, title: label + ' 탭 열기' }, kids)
      : el('div', { class: 'card', style: css }, kids);
  }
  function miniTable(bk) {
    const t = el('table');
    t.append(el('thead', null, [el('tr', null, bk.head.map(h => el('th', { text: h })))]));
    t.append(el('tbody', null, bk.rows.map(r => el('tr', { class: r.total ? 'total' : null }, r.cells.map(v => el('td', { text: v }))))));
    return el('div', { class: 'mini', style: 'border-top:3px solid ' + (bk.acc || 'var(--line)') }, [t]);
  }

  // 검색·필터·정렬을 적용해 목록 다시 그리기
  function drawLists() {
    const d = state.tab, box = document.getElementById('lists');
    if (!d || !box) return;
    const q = state.query.trim().toLowerCase().replace(/\s+/g, '');
    const single = state.lists.length === 1;
    box.replaceChildren(...state.lists.map((g, gi) => {
      let rows = g.rows.filter(r => !q || g.cols.some(col => txt(d.rows[r][col.c]).toLowerCase().replace(/\s+/g, '').includes(q)));
      const f = state.filters[gi] || {};
      const pre = rows;
      rows = rows.filter(r => g.facets.every(col => !f[col.c] || txt(d.rows[r][col.c]) === f[col.c]));
      const s = state.sort && state.sort.gi === gi ? state.sort : null;
      if (s) rows = rows.slice().sort((a, b) => cmp(txt(d.rows[a][s.c]), txt(d.rows[b][s.c])) * s.dir);
      const headKids = [
        el('h2', { text: single ? '목록' : g.cols.map(c => c.name).slice(0, 2).join(' · ') }),
        el('span', { class: 'count', text: rows.length === g.rows.length ? g.rows.length + '줄' : g.rows.length + '줄 중 ' + rows.length + '줄' }),
      ];
      if (g.facets.length) headKids.push(el('div', { class: 'filters' }, facetChips(d, g, gi, pre)));
      return el('section', { class: 'panel' }, [el('div', { class: 'list-head' }, headKids), listTable(d, g, gi, rows)]);
    }));
    fitSubs();
    // 그래도 옆으로 넘치면 위 줄 칸을 하나씩 아래 줄로 내림 (실제 너비로 확인)
    let again = false;
    box.querySelectorAll('.tbl-wrap').forEach(w => {
      const g = state.lists[+w.dataset.gi];
      if (!g || w.scrollWidth <= w.clientWidth + 2 || g.shownN <= 2) return;
      const ths = [...w.querySelectorAll('thead th')];
      const extra = ths.length - g.shownN; // '표시' 칸
      const lastW = extra ? ths[ths.length - 1].offsetWidth : 0;
      let fit = ths.slice(0, g.shownN).filter(th => th.offsetLeft + th.offsetWidth + lastW <= w.clientWidth).length;
      g.limit = Math.max(2, Math.min(fit, g.shownN - 1));
      again = true;
    });
    if (again) drawLists();
  }
  function cmp(a, b) {
    const na = parseFloat(a.replace(/,/g, '')), nb = parseFloat(b.replace(/,/g, ''));
    if (!isNaN(na) && !isNaN(nb) && /^-?[\d,.]/.test(a) && /^-?[\d,.]/.test(b)) return na - nb;
    if (!a) return 1; if (!b) return -1;
    return a.localeCompare(b, 'ko');
  }
  function facetChips(d, g, gi, rows) {
    const out = [];
    const f = state.filters[gi] || (state.filters[gi] = {});
    g.facets.forEach((col, k) => {
      if (k) out.push(el('span', { class: 'fsep', 'aria-hidden': 'true' }));
      const cnt = new Map();
      rows.forEach(r => { const v = txt(d.rows[r][col.c]); if (v) cnt.set(v, (cnt.get(v) || 0) + 1); });
      const pick = v => { f[col.c] = f[col.c] === v ? '' : v; drawLists(); };
      out.push(el('button', { class: 'fchip' + (f[col.c] ? '' : ' on'), type: 'button', onclick: () => pick(''), text: col.name + ' 전체' }));
      [...cnt.entries()].forEach(([v, n]) => out.push(el('button', { class: 'fchip' + (f[col.c] === v ? ' on' : ''), type: 'button', 'aria-pressed': String(f[col.c] === v), onclick: () => pick(v) },
        [document.createTextNode(v), el('span', { text: String(n) })])));
    });
    return out;
  }
  function listTable(d, g, gi, rows) {
    if (!rows.length) return el('div', { class: 'empty', text: state.query ? '찾는 줄이 없습니다' : '비어 있습니다' });
    // 화면 폭에 들어가는 칸만 위 줄에, 나머지는 아래 줄에 '이름 값'으로 (옆으로 밀려 잘리지 않게)
    const phone = window.matchMedia('(max-width: 820px)').matches;
    let room = phone ? Infinity : Math.max(600, (document.getElementById('lists') || document.body).clientWidth - 2);
    const checks = g.mergeChecks ? g.cols.filter(c => c.check) : [];
    if (checks.length) room -= 140;
    const shown = [], longs = [];
    g.cols.forEach(col => {
      if (g.mergeChecks && col.check) return;
      if (col.long) { longs.push(col); return; }
      if (col === g.lead || (col.w <= room && !(g.limit != null && shown.length >= g.limit))) { shown.push(col); room -= col.w; } else { longs.push(col); room = -1; }
    });
    g.shownN = shown.length;
    const s = state.sort && state.sort.gi === gi ? state.sort : null;
    const ths = shown.map(col => el('th', { scope: 'col', class: col.num ? 'num' : null, onclick: () => { state.sort = { gi, c: col.c, dir: s && s.c === col.c ? -s.dir : 1 }; drawLists(); } }, [
      col.acc && !plainBg(col.acc) ? el('span', { class: 'acc', style: 'background:' + col.acc, 'aria-hidden': 'true' }) : null,
      document.createTextNode(col.name),
      s && s.c === col.c ? el('span', { class: 'sort', text: s.dir > 0 ? '▲' : '▼' }) : null,
    ]));
    if (checks.length) ths.push(el('th', { scope: 'col', text: '표시' }));
    const table = el('table', { class: 'tbl' }, [el('thead', null, [el('tr', null, ths)])]);
    const ncols = ths.length;
    rows.forEach(r => {
      const tds = shown.map(col => listCell(d, r, col, col === g.lead));
      if (checks.length) {
        const on = checks.filter(c => txt(d.rows[r][c.c]) === 'TRUE');
        tds.push(el('td', { 'data-label': '표시', class: on.length ? null : 'blank' }, on.map(c => el('span', { class: 'tag ' + tagTone(c.name), text: c.name }))));
      }
      const subs = longs.map(col => [col.name, txt(d.rows[r][col.c])]).filter(x => x[1] && x[1] !== 'FALSE').map(([k, v]) => [k, v === 'TRUE' ? '✔' : v]);
      const tb = el('tbody', { class: subs.length ? 'has-sub' : null }, [el('tr', { class: 'rec' }, tds)]);
      if (subs.length) {
        tb.append(el('tr', { class: 'sub' }, [el('td', { colspan: String(ncols) }, [el('div', { class: 'longs' },
          subs.map(([k, v]) => el('div', null, [el('b', { text: k }), document.createTextNode(v)])))])]));
      }
      table.append(tb);
    });
    return el('div', { class: 'tbl-wrap', 'data-gi': String(gi) }, [table]);
  }
  // 아래 줄(긴 글) 너비를 보이는 화면 폭에 맞춤 — 표가 옆으로 넓어도 글이 잘리지 않게
  function fitSubs() {
    document.querySelectorAll('.tbl-wrap').forEach(w => w.style.setProperty('--vw', Math.max(240, w.clientWidth - 24) + 'px'));
  }
  let rz = 0;
  window.addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => { (state.lists || []).forEach(g => { g.limit = null; }); drawLists(); }, 150); });
  const textW = s => { let w = 0; for (const ch of s) w += /[가-힣]/.test(ch) ? 13.6 : /[A-Z0-9]/.test(ch) ? 8.4 : 7; return w; };
  const tagTone = n => /F\/L|취소/.test(n) ? 't0' : /XEV/.test(n) ? 't1' : /완료/.test(n) ? 't2' : /Recall|리콜/.test(n) ? 't3' : '';
  function listCell(d, r, col, lead) {
    const raw = txt(d.rows[r][col.c]);
    const [bg, fg, bold] = sty(d, r, col.c);
    const cls = [lead ? 'lead' : '', col.num ? 'num' : '', !col.wrap && !col.num ? 'nowrap' : '', raw.includes('\n') ? 'multi' : '', raw ? '' : 'blank'].filter(Boolean).join(' ');
    const td = el('td', { 'data-label': col.name, class: cls || null });
    if (!raw) return td;
    if (col.check) { if (raw === 'TRUE') td.append(el('span', { class: 'chk', text: '✔', 'aria-label': '체크됨' })); else td.classList.add('blank'); return td; }
    if (PLATE.test(raw)) { td.append(el('a', { class: 'plate', href: '#car/' + encodeURIComponent(raw.replace(/\s+/g, '')), text: raw })); return td; }
    const colored = !plainBg(bg) && !col.commonBg.has(bg);
    if (colored) { td.append(el('span', { class: 'pill', style: 'background:' + bg + ';color:' + (fg || '#262626'), text: raw })); return td; }
    td.textContent = raw;
    if (fg && lum(fg) > 0.12 && lum(fg) < 0.75 && !/^#(000000|212838|263338|262626)$/i.test(fg) && Math.abs(parseInt(fg.slice(1, 3), 16) - parseInt(fg.slice(5, 7), 16)) > 60) td.style.color = fg;
    if (String(bold) === '1' && !lead) td.style.fontWeight = '500';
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
    const q = state.query.trim().toLowerCase().replace(/\s+/g, '');
    const rows = d.rows.filter((r, i) => !q || i < d.frozen || r.some(v => String(v).toLowerCase().replace(/\s+/g, '').includes(q)));
    const lines = rows.map(r => r.map(csvCell).join(','));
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
    if (state.key !== key) { state.query = ''; state.sort = null; }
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
    if (state.query) { const s = document.getElementById('search'); if (s) { s.value = state.query; drawLists(); } }
    const at = d.fetchedAt ? new Date(d.fetchedAt) : new Date();
    setNote(d.ok ? 'live' : 'sample', d.ok
      ? '실제 시트 데이터 · 받은 시각 ' + String(at.getHours()).padStart(2, '0') + ':' + String(at.getMinutes()).padStart(2, '0') + ' (1분마다 새로 받음, 보기만)'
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
