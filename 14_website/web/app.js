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
    input_not_configured: '저장 공간 설정이 아직 없음', bad_origin: '다른 곳에서 온 저장 요청', not_input_col: '(입력) 칸만 저장할 수 있음', bad_value: '글이 너무 김 (1000자까지)',
    not_configured: '서버 로그인 설정이 아직 없음',
    no_login: '로그인이 필요함 — 새로고침 해 주세요', bad_token: '로그인 확인 실패 — 새로고침 해 주세요',
    expired: '로그인 시간이 지남 — 새로고침 해 주세요', certs: '로그인 확인 서버에 연결하지 못함',
    sa_not_configured: '시트 연결 설정 전', sheet_unreachable: '시트에 연결하지 못함',
    sheet_token: '시트 연결 토큰이 맞지 않음', sheet_no_tab: '시트에 그 탭이 없음(숨겼거나 이름이 바뀜)',
    sheet_bad: '시트 응답이 이상함 (시트 쪽 web_tab 기능을 아직 안 올렸을 수 있음)',
  };

  const state = { key: DEFAULT, open: loadOpen(), tab: null, query: '', tabs: {}, lists: [], filters: {}, sort: null, expandAll: false, opened: new Set(), chooserOpen: null };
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
  function addVirtual() {
    const t = state.tabs.bp || [];
    if (!t.some(x => x.name === '출고·정산 대기')) t.push({ name: '출고·정산 대기', color: '#A3195B', virtual: true });
    if (!t.some(x => x.name === '완료')) t.push({ name: '완료', color: '#17663A', virtual: true });
    state.tabs.bp = t;
  }
  async function loadTabs() {
    await Promise.all(BOOKS.map(async b => {
      const d = await api('/api/tab?book=' + b.id);
      if (d.ok && d.tabs && d.tabs.length) state.tabs[b.id] = d.tabs;
    }));
    addVirtual();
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
  // 화면에 보일 글자: '세차방 완료' 같은 말은 '작업완료'로 (사용자 요청 12/11). 데이터·검색은 그대로.
  const disp = v => String(v).replace(/세차방\s*완료/g, '작업완료').replace(/세차방\s*전/g, '작업완료 전').replace(/\s*\(세차방\)/g, '').replace(/^세차방$/, '작업완료');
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
      return v && v.length <= 30 && !/^[\d.,%\-]+(대|건|원|명)?$/.test(v) && !/\d\s*(대|건|%)$/.test(v) && !/^(갱신|←)|→$/.test(v) && !isCheck(v) && lum(sty(d, r, c)[0]) < 0.62;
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
          const items = g.map(l => ({ label: disp(l.text), acc: l.bg, value: rows.length ? valueAt(rows[0], l) : null }));
          // 첫 칸이 '줄 이름'(숫자 없는 값)이고 나머지가 숫자면 → 카드가 아니라 묶음 제목으로
          let title = '';
          const hasNum = it => it.value && /\d/.test(it.value.v);
          if (items.length >= 3 && !hasNum(items[0]) && items.slice(1).filter(hasNum).length >= items.length / 2) {
            const f = items.shift();
            title = f.label + (f.value ? ' · ' + f.value.v : '');
          }
          out.blocks.push({ type: 'cards', title, items });
        } else {
          out.blocks.push({ type: 'mini', head: g.map(l => disp(l.text)), acc: g[0].bg,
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
    v = disp(v);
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
      const name = disp(txt(head[c]).replace(/\s*\n\s*/g, ' '));
      const vals = colVals(c);
      if (!name && !vals.length) { cur = null; continue; } // 빈 칸 = 표 사이 구분
      if (!cur) { cur = { cols: [] }; groups.push(cur); }
      const input = !!d.inputOk && isInputName(name);
      if (!vals.length && !input) continue; // 값이 하나도 없는 칸은 숨김 (사이트 입력 칸은 빈칸이어도 보임)
      cur.cols.push({ c, name: name || '(이름 없음)', vals, acc: sty(d, H, c)[0], input });
    }
    return groups.filter(g => g.cols.length).map(g => {
      const rows = body.filter(r => g.cols.some(col => txt(d.rows[r][col.c]) !== ''));
      const many = g.cols.length > 6;
      g.cols.forEach(col => {
        const v = col.vals;
        const len = v.length ? v.reduce((a, s) => a + s.length, 0) / v.length : 0;
        const max = v.length ? Math.max(...v.map(s => s.length)) : 0;
        col.check = !col.input && v.length > 0 && v.every(isCheck);
        col.plate = v.filter(s => PLATE.test(s)).length >= v.length * 0.6;
        col.num = !col.check && !col.input && v.length > 0 && v.every(s => /^-?[\d,.]+\s*(%|대|일|원|건)?$/.test(s));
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
        col.facet = col.name === '공정' && v.length > 0 || !col.check && !col.num && distinct.size >= 2 && distinct.size <= 10 && distinct.size <= v.length * 0.6 && max <= 12 && v.length >= 4;
      });
      const checks = g.cols.filter(c => c.check);
      g.mergeChecks = checks.length >= 2;
      g.rows = rows;
      g.lead = g.cols.find(c => c.plate) || g.cols[0];
      if (g.lead.plate) g.rows = g.rows.filter(r => txt(d.rows[r][g.lead.c]).trim()); // 차량번호 없는 빈 줄(체크칸만 있는 줄)은 뺌
      const fc = g.cols.filter(c => c.facet && c !== g.lead).sort((a, b) => FACET_ORDER(a.name) - FACET_ORDER(b.name));
      g.facets = fc.filter(c => FACET_ORDER(c.name) < 99).slice(0, 2);
      if (!g.facets.length) g.facets = fc.slice(0, 1);
      return g;
    });
  }
  const FACET_PREF = ['공정', '구역', '담당SA', '부서', '작업진행현황', '작업상태', 'RO상태'];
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
    const hasSum = sum.chips.length || sum.notes.length || sum.blocks.length;
    if (hasSum) {
      // 위 현황은 접을 수 있음 (노트북 화면에서 목록을 더 크게 보려고). 이 기기에 기억.
      const hidden = localStorage.getItem('bp.sumHidden') === '1';
      const box = el('section', { class: 'summary' + (hidden ? ' hide' : '') });
      renderSummary(box, book, sum);
      const btn = el('button', { class: 'btn sum-btn', type: 'button', text: hidden ? '위 현황 펴기 ▾' : '위 현황 접기 ▴', onclick: () => {
        const h = box.classList.toggle('hide');
        try { localStorage.setItem('bp.sumHidden', h ? '1' : '0'); } catch (e) { /* 무시 */ }
        btn.textContent = h ? '위 현황 펴기 ▾' : '위 현황 접기 ▴';
      } });
      view.querySelector('.top').insertBefore(btn, view.querySelector('.top .search'));
      view.append(box);
    }
    if (d.siteNote) view.append(el('p', { class: 'site-note', text: d.siteNote }));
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
    if (s.notes.length) view.append(el('details', { class: 'notes' }, [el('summary', { text: '시트 설명 보기' }), ...s.notes.map(n => el('p', { class: 'notes-line', text: n }))]));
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
    const lines = it.value ? disp(it.value.v).split('\n') : ['-'];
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
      : el('div', { class: 'card' + (big.length > 9 || label.length > 14 ? ' wide' : ''), style: css }, kids);
  }
  function miniTable(bk) {
    const t = el('table');
    t.append(el('thead', null, [el('tr', null, bk.head.map(h => el('th', { text: h })))]));
    t.append(el('tbody', null, bk.rows.map(r => el('tr', { class: r.total ? 'total' : null }, r.cells.map(v => el('td', { text: disp(v) }))))));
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
      rows = rows.filter(r => g.facets.every(col => !f[col.c] || (f[col.c][0] === '~' ? txt(d.rows[r][col.c]).includes(f[col.c].slice(1)) : f[col.c][0] === '^' ? txt(d.rows[r][col.c]).startsWith(f[col.c].slice(1)) : txt(d.rows[r][col.c]) === f[col.c])));
      const s = state.sort && state.sort.gi === gi ? state.sort : null;
      if (s) rows = rows.slice().sort((a, b) => cmp(txt(d.rows[a][s.c]), txt(d.rows[b][s.c])) * s.dir);
      const headKids = [
        el('h2', { text: single ? '목록' : g.cols.map(c => c.name).slice(0, 2).join(' · ') }),
        el('span', { class: 'count', text: rows.length === g.rows.length ? g.rows.length + '줄' : g.rows.length + '줄 중 ' + rows.length + '줄' }),
      ];
      if (g.facets.length) headKids.push(el('div', { class: 'filters' }, facetChips(d, g, gi, pre)));
      headKids.push(el('div', { class: 'tools' }, [
        el('button', { class: 'fchip', type: 'button', text: state.expandAll ? '모두 접기' : '모두 펼치기', onclick: () => { state.expandAll = !state.expandAll; state.opened.clear(); drawLists(); } }),
        colChooser(g, gi),
      ]));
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
      const nl = Math.max(2, Math.min(fit, g.shownN - 1));
      if (g.limit != null && nl >= g.limit) return; // 더 줄일 수 없으면 멈춤 (무한 반복 방지)
      g.limit = nl;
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
      // 도장 탭 '공정': 하도·상도·광택은 '공정 전체' 바로 옆에 늘 보이게 (0대여도, 사용자 요청 12/11)
      if (col.name === '공정' && tabDeptName() === '도장') {
        ['하도', '상도', '광택'].forEach(name => {
          const key = '~' + name; // '하도 1 · 상도 1'처럼 섞인 차도 각 칩에 들어가게
          const n = [...cnt.entries()].filter(([v]) => v.includes(name)).reduce((a, [, c]) => a + c, 0);
          out.push(el('button', { class: 'fchip paint' + (f[col.c] === key ? ' on' : ''), type: 'button', 'aria-pressed': String(f[col.c] === key), onclick: () => pick(key) },
            [el('i', { class: 'fdot', style: 'background:#B54708', 'aria-hidden': 'true' }), document.createTextNode(name), el('span', { text: String(n) })]));
        });
        [...cnt.keys()].filter(v => /하도|상도|광택/.test(v)).forEach(v => cnt.delete(v));
      }
      // 판금·IR 탭: 도장 쪽 단계(하도·상도·광택·도장 대기) 칩은 빼기 (사용자 요청 12/12)
      if (col.name === '공정' && /^(판금|IR)$/.test(tabDeptName())) [...cnt.keys()].filter(v => /하도|상도|광택|도장\s*대기/.test(v)).forEach(v => cnt.delete(v));
      // 도장 탭: 사고정비 대기·세차 대기 칩은 빼기 (사용자 요청 12/12)
      if (col.name === '공정' && tabDeptName() === '도장') [...cnt.keys()].filter(v => /사고정비\s*대기|세차\s*대기/.test(v)).forEach(v => cnt.delete(v));
      // SA 통합목록·Car Stock통합: 하도·광택 대기 칩은 빼기 (사용자 요청 12/12)
      if (/^(sa\/통합목록|bp\/Car Stock통합)$/.test(state.key)) [...cnt.keys()].filter(v => /하도|광택\s*대기/.test(v)).forEach(v => cnt.delete(v));
      [...cnt.entries()].forEach(([v, n]) => out.push(el('button', { class: 'fchip' + (f[col.c] === v ? ' on' : ''), type: 'button', 'aria-pressed': String(f[col.c] === v), onclick: () => pick(v) },
        [toneOf(v) ? el('i', { class: 'fdot', style: 'background:' + toneOf(v)[1], 'aria-hidden': 'true' }) : null, document.createTextNode(disp(v)), el('span', { text: String(n) })])));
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
    const pick = pickedCols(g, gi);
    const shown = [], longs = [];
    // 판금·도장·IR: '작업내용2 (입력)'(도장)·'추가작업 (입력)'(판금·IR)은 작업내용 아래 '추가' 줄로 (사용자 요청 12/11)
    const work2Col = tabDeptName() && d.inputOk ? g.cols.find(c => c.input && /^(작업내용2|추가작업)/.test(c.name)) : null;
    g.cols.forEach(col => {
      if (g.mergeChecks && col.check) return;
      if (col === work2Col) return;
      if (/^작업내용$/.test(col.name)) { longs.push(col); return; } // 넓은 화면에서도 작업내용은 칸이 아니라 아래 한 줄로 (좁은 칸에 길게 접히지 않게)
      if (col !== g.lead && col.name !== '공정' && !pick.has(col.name)) { longs.push(col); return; }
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
    ths.push(el('th', { class: 'more', 'aria-label': '자세히' }));
    const table = el('table', { class: 'tbl' }, [el('thead', null, [el('tr', null, ths)])]);
    const ncols = ths.length;
    rows.forEach(r => {
      const tds = shown.map(col => listCell(d, r, col, col === g.lead));
      if (checks.length) {
        if (d.saStore && /^sa\//.test(state.key)) tds.push(saCheckCell(d, r, checks));
        else {
          const on = checks.filter(c => txt(d.rows[r][c.c]) === 'TRUE');
          tds.push(el('td', { 'data-label': '표시', class: on.length ? null : 'blank' }, on.map(c => el('span', { class: 'tag ' + tagTone(c.name), text: c.name }))));
        }
      }
      // 작업내용은 접지 않고 늘 보이게, 판금·도장·IR 색으로 (사용자 요청 12/11)
      const workCol = longs.find(c => /^작업내용$/.test(c.name));
      const work = workCol ? txt(d.rows[r][workCol.c]) : '';
      const subs = longs.filter(c => c !== workCol).map(col => [col.name, txt(d.rows[r][col.c]), col]).filter(x => x[2].input || (x[1] && x[1] !== 'FALSE')).map(([k, v, col]) => [k, v === 'TRUE' ? '✔' : v, col]);
      const key = r + '';
      const open = state.expandAll || state.opened.has(key);
      tds.push(el('td', { class: 'more' }, subs.length ? [el('span', { class: 'chev', text: open ? '접기 ▴' : '자세히 ▾' })] : []));
      const tb = el('tbody', { class: (subs.length ? 'has-sub' : '') + (open && subs.length ? ' open' : '') || null }, [el('tr', { class: 'rec', onclick: subs.length ? e => {
        if (e.target.closest('a')) return;
        if (state.opened.has(key)) state.opened.delete(key); else state.opened.add(key);
        const now = tb.classList.toggle('open');
        tb.querySelector('.chev').textContent = now ? '접기 ▴' : '자세히 ▾';
      } : null }, tds)]);
      const work2 = work2Col ? txt(d.rows[r][work2Col.c]) : '';
      if (work || work2Col) {
        const line = el('div', { class: 'work-line' }, [el('b', { text: '작업내용' }),
          el('span', null, [work ? workItems(d, r, disp(onlyDept(work))) : document.createTextNode('-')])]);
        if (work2Col) {
          // 직접 적은 추가 작업도 눌러서 작업중·완료 표시. 글 고치기는 ✎
          line.append(el('span', { class: 'w2' }, [
            el('b', { text: '추가' }),
            work2 ? el('span', null, [workItems(d, r, disp(work2))]) : null,
            el('button', { type: 'button', class: 'w2-edit', text: work2 ? '✎' : '+ 추가 작업 적기', 'aria-label': work2Col.name + ' 고치기',
              onclick: e => { e.stopPropagation(); openEditor(d, r, work2Col); } }),
            ...Object.entries(extrasOf(d, rowKey(d, headOf(d), r))).map(([dp, v]) => { const sp = el('span', { class: 'xtra other', text: dp + ' 추가: ' + v.replace(/\n+/g, ' / ') }); sp.style.setProperty('--dc', DEPT[dp]); return sp; }),
          ]));
        }
        tb.append(el('tr', { class: 'work' }, [el('td', { colspan: String(ncols) }, [line])]));
      }
      if (subs.length) {
        tb.append(el('tr', { class: 'sub' }, [el('td', { colspan: String(ncols) }, [el('div', { class: 'longs' },
          subs.map(([k, v, col]) => el('div', null, [el('b', { text: k, style: deptOfName(k) ? 'color:' + deptOfName(k) : null }), col.input ? inputCell(el('span'), d, r, col, v) : el('span', null, [deptText(disp(v), deptOfName(k))])])))])]));
      }
      table.append(tb);
    });
    return el('div', { class: 'tbl-wrap', 'data-gi': String(gi) }, [table]);
  }
  // 아래 줄(긴 글) 너비를 보이는 화면 폭에 맞춤 — 표가 옆으로 넓어도 글이 잘리지 않게
  function fitSubs() {
    document.querySelectorAll('.tbl-wrap').forEach(w => w.style.setProperty('--vw', Math.max(240, w.clientWidth - 40) + 'px'));
  }
  let rz = 0;
  window.addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => { (state.lists || []).forEach(g => { g.limit = null; }); drawLists(); }, 150); });
  const textW = s => { let w = 0; for (const ch of s) w += /[가-힣]/.test(ch) ? 13.6 : /[A-Z0-9]/.test(ch) ? 8.4 : 7; return w; };
  // 목록 첫 줄에 보일 칸: 사용자가 고른 칸(이 기기에 기억) 또는 기본 핵심 칸
  const KEY_COLS = /^(공정$|구역|RO번호|담당SA|RO상태|모델\/컬러|작업진행현황|작업상세진행현황|BP 진행|체류일수|숙박일|입고|출고|작업상태|SP |부서|작업자|작업중|오늘 작업완료|판금$|도장$|IR$|동시작업|작업완료$|F\/L 남은시간|함께 작업|현재위치|가정산|다시 보이기|처음 취소)/;
  const colKey = gi => 'bp.cols:' + state.key + ':' + gi;
  function pickedCols(g, gi) {
    try { const v = JSON.parse(localStorage.getItem(colKey(gi)) || 'null'); if (Array.isArray(v)) return new Set(v); } catch (e) { /* 무시 */ }
    const cand = g.cols.filter(c => !c.long && !(g.mergeChecks && c.check));
    if (cand.length <= 8) return new Set(cand.map(c => c.name));
    return new Set(cand.filter(c => KEY_COLS.test(c.name)).slice(0, 10).map(c => c.name));
  }
  function colChooser(g, gi) {
    const pick = pickedCols(g, gi);
    const save = () => { try { localStorage.setItem(colKey(gi), JSON.stringify([...pick])); } catch (e) { /* 무시 */ } g.limit = null; drawLists(); };
    const box = el('details', { class: 'chooser' }, [el('summary', { class: 'fchip', text: '보이는 칸 고르기' })]);
    const list = el('div', { class: 'chooser-list' });
    g.cols.filter(c => c !== g.lead && !(g.mergeChecks && c.check)).forEach(c => {
      list.append(el('label', null, [el('input', { type: 'checkbox', checked: pick.has(c.name), onchange: e => { if (e.target.checked) pick.add(c.name); else pick.delete(c.name); save(); } }), document.createTextNode(' ' + c.name)]));
    });
    list.append(el('button', { class: 'fchip', type: 'button', text: '기본으로', onclick: () => { try { localStorage.removeItem(colKey(gi)); } catch (e) { /* 무시 */ } g.limit = null; drawLists(); } }));
    box.append(list);
    if (state.chooserOpen === gi) box.open = true;
    box.addEventListener('toggle', () => { state.chooserOpen = box.open ? gi : null; });
    return box;
  }
  // 작업 단계마다 고정 색 (사용자 요청 12/11: 각 작업마다 색 다르게)
  const TONES = [
    [/^(작업완료|완료|광택완료|출고완료)|·\s*완료$/, '#E3F5E9', '#17663A'],
    [/^(취소|RO취소)/, '#FDECEC', '#B42318'],
    [/^부품/, '#FDECEC', '#B42318'],
    [/^금일입고/, '#E0EEFF', '#0B4F9C'],
    [/^판금/, '#DCEBFF', '#0F5AB0'],
    [/^도장/, '#FFEBD6', '#B54708'],
    [/^IR/, '#EFE7FB', '#5B2A9E'],
    [/^선마감/, '#FBE7F3', '#A3195B'],
    [/^세차/, '#DDF4F1', '#0F766E'],
    [/^(작업\s?중|정비시작|진행)/, '#FFF4D6', '#8A5A00'],
    [/^하지/, '#FFF1E0', '#9A4A00'],
    [/^(작업대기|대기)/, '#EEF2F6', '#4A5563'],
    [/^사고정비/, '#E8EDF3', '#334155'],
    [/^상담/, '#E6F0F8', '#004C86'],
  ];
  const toneOf = v => { const t = TONES.find(([re]) => re.test(v)); return t ? [t[1], t[2]] : null; };
  // 판금·도장·IR 글자색 (사용자 요청 12/11)
  const DEPT = { '판금': '#0F5AB0', '도장': '#C2560C', 'IR': '#6B2FB3' };
  // 판금·도장·IR 탭에서는 작업내용 중 그 부서 부분만 (사용자 요청 12/11)
  const tabDeptName = () => { const m = /^bp\/(판금|도장|IR)$/.exec(state.key); return m ? m[1] : ''; };
  function onlyDept(v) {
    const dn = tabDeptName();
    if (!dn || !/\[(판금|도장|IR)\]/.test(v)) return v;
    const out = [];
    let cur = '';
    v.split(/(\[(?:판금|도장|IR)\])/).forEach(part => {
      const m = /^\[(판금|도장|IR)\]$/.exec(part);
      if (m) cur = m[1]; else if (cur === dn && part.trim()) out.push(part.trim());
    });
    return out.length ? out.join(' / ') : '-';
  }
  const tabDept = () => { const m = /^bp\/(판금|도장|IR)$/.exec(state.key); return m ? DEPT[m[1]] : ''; };
  const deptOfName = n => { const m = /^(판금|도장|IR)/.exec(n || ''); return m ? DEPT[m[1]] : ''; };
  // '[판금] … [도장] … [IR] …' 처럼 섞인 글은 부서마다 다른 색으로
  function deptText(v, base) {
    const f = document.createDocumentFragment();
    let color = base || '';
    String(v).split(/(\[(?:판금|도장|IR)\])/).forEach(part => {
      if (!part) return;
      const m = /^\[(판금|도장|IR)\]$/.exec(part);
      if (m) color = DEPT[m[1]];
      const sp = el('span', { text: part, class: m ? 'dept' : null });
      if (color) sp.style.color = color;
      f.append(color ? sp : document.createTextNode(part));
    });
    return f;
  }
  const tagTone = n => /F\/L|취소/.test(n) ? 't0' : /XEV/.test(n) ? 't1' : /완료/.test(n) ? 't2' : /Recall|리콜/.test(n) ? 't3' : '';
  function listCell(d, r, col, lead) {
    const raw = txt(d.rows[r][col.c]);
    const [bg, fg, bold] = sty(d, r, col.c);
    const cls = [lead ? 'lead' : '', col.num ? 'num' : '', !col.wrap && !col.num ? 'nowrap' : '', raw.includes('\n') ? 'multi' : '', raw ? '' : 'blank'].filter(Boolean).join(' ');
    const td = el('td', { 'data-label': col.name, class: cls || null });
    if (col.input) return inputCell(td, d, r, col, raw);
    if (col.name === '공정' && d.flow && d.flow.has(r)) return flowCell(td, d.flow.get(r), d, r);
    if (col.name === '공정' && !raw) { const bt = bodyTag(d, r); if (bt) td.append(bt); return td; }
    if (!raw) return td;
    // 도장: 'DMS (입력)'에 이름이 들어가면 RO번호 빨간색 (사용자 요청 12/11)
    if (col.name === 'RO번호' && tabDeptName() === '도장') {
      const dc = headOf(d).head.findIndex(h => /^DMS\s*\(입력\)/.test(h));
      if (dc >= 0 && txt(d.rows[r][dc]).trim()) { td.classList.add('ro-red'); td.title = 'DMS 입력: ' + txt(d.rows[r][dc]).trim(); }
    }
    if (col.check) { if (raw === 'TRUE') td.append(el('span', { class: 'chk', text: '✔', 'aria-label': '체크됨' })); else td.classList.add('blank'); return td; }
    if (PLATE.test(raw)) {
      td.append(el('a', { class: 'plate', href: '#car/' + encodeURIComponent(raw.replace(/\s+/g, '')), text: raw }));
      if (d.today && d.today.has(r)) td.append(el('span', { class: 'pill today', style: 'background:#E0EEFF;color:#0B4F9C', text: '금일입고' }));
      const pl = partsLight(d, r); if (pl) td.append(pl);
      if (/^bp\//.test(state.key)) { const fm = flMark(d, r); if (fm) td.append(fm); }
      return td;
    }
    const tone = raw.length <= 16 && !raw.includes('\n') ? toneOf(disp(raw)) : null;
    if (tone) { td.append(el('span', { class: 'pill', style: 'background:' + tone[0] + ';color:' + tone[1], text: disp(raw) })); return td; }
    const colored = !plainBg(bg) && !col.commonBg.has(bg);
    if (colored) { td.append(el('span', { class: 'pill', style: 'background:' + bg + ';color:' + (fg || '#262626'), text: disp(raw) })); return td; }
    const dc = deptOfName(col.name);
    td.append(deptText(disp(/^작업내용$/.test(col.name) ? onlyDept(raw) : raw), dc || (/^작업내용$/.test(col.name) ? tabDept() : '')));
    if (!dc && !/\[(판금|도장|IR)\]/.test(raw) && fg && lum(fg) > 0.12 && lum(fg) < 0.75 && !/^#(000000|212838|263338|262626)$/i.test(fg) && Math.abs(parseInt(fg.slice(1, 3), 16) - parseInt(fg.slice(5, 7), 16)) > 60) td.style.color = fg;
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
    pairs.forEach(([k, v]) => { const dc = deptOfName(k); dl.append(el('dt', { text: k, style: dc ? 'color:' + dc : null }), el('dd', null, [deptText(disp(String(v == null || v === '' ? '-' : v)), dc)])); });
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

  // 공정 흐름: 지금 단계 글자 + 6칸 점(끝남·지금·남음·해당 없음)
  const FLOW_TONE = { 0: ['#DCEBFF', '#0F5AB0'], 1: ['#FFEBD6', '#B54708'], 2: ['#DCEBFF', '#0F5AB0'], 3: ['#EFE7FB', '#5B2A9E'], 4: ['#DDF4F1', '#0F766E'], 5: ['#FBE7F3', '#A3195B'], 6: ['#E3F5E9', '#17663A'] };
  function flowCell(box, f, d, r) {
    const tone = /대기$/.test(f.label) ? ['#EEF2F6', '#4A5563'] : FLOW_TONE[f.idx] || FLOW_TONE[0];
    box.classList.add('flowcell');
    box.append(el('span', { class: 'pill', style: 'background:' + tone[0] + ';color:' + tone[1], text: f.label }));
    const bt = d && bodyTag(d, r);
    if (bt) box.append(bt);
    box.append(el('span', { class: 'flow', 'aria-label': f.steps.map(s => s.name + ' ' + ({ done: '끝남', now: '지금', wait: '남음', skip: '없음' })[s.st]).join(', ') },
      f.steps.flatMap((s, i) => {
        const dot = el('i', { class: 'fs ' + s.st, title: s.name + ' · ' + ({ done: '끝남', now: '지금', wait: '남음', skip: '해당 없음' })[s.st] });
        // 도장 탭: 도장 점 자리에 하도·상도·광택 작은 점 3개
        if (i === 1 && f.paintSteps && tabDeptName() === '도장') return [el('span', { class: 'fsub' }, f.paintSteps.map(p => el('i', { class: 'fs sm ' + p.st, title: '도장 ' + p.name + ' · ' + ({ done: '끝남', now: '지금', wait: '남음' })[p.st] })))];
        return [dot];
      })));
    return box;
  }

  // 판금 항목 단계 요약 (탈착 n · 조립 n · 완료 n) → 판금·도장 탭 공정 칸 옆에 작게 (사용자 요청 12/12)
  function bodyTag(d, r) {
    const dn = tabDeptName();
    if (dn !== '판금' && dn !== '도장') return null;
    const st = storeOf(d, '판금');
    const key = st && rowKey(d, headOf(d), r);
    if (!key) return null;
    const n = [0, 0, 0, 0];
    Object.values(workMarks(st, key)).forEach(v => { if (v >= 1 && v <= 3) n[v]++; });
    if (!n[1] && !n[2] && !n[3]) return null;
    const text = (dn === '도장' ? '판금 ' : '') + [1, 2, 3].filter(i => n[i]).map(i => BODY_LABEL[i] + ' ' + n[i]).join(' · ');
    return el('span', { class: 'btag' + (n[1] || n[2] ? '' : ' done'), text });
  }
  // ---- '(입력)' 칸: 사이트에서 수기 입력, 사이트에만 저장 (사용자 결정 12/11, 시트에는 안 들어감) ----
  const isInputName = n => /\(입력\)/.test(String(n || '').replace(/\s+/g, ''));
  const nrm = s => String(s == null ? '' : s).replace(/\s+/g, '');
  function headOf(d) { const H = Math.max(0, (d.frozen || 1) - 1); return { H, head: (d.rows[H] || []).map(nrm) }; }
  function rowKey(d, t, r) {
    const ro = t.head.indexOf('RO번호'), pl = t.head.indexOf('차량번호');
    const v = ro >= 0 ? txt(d.rows[r][ro]).trim() : '';
    return v || (pl >= 0 && txt(d.rows[r][pl]).trim() ? 'P:' + nrm(d.rows[r][pl]) : '');
  }
  async function withInputs(bk, name, d) {
    if (!headOf(d).head.some(isInputName)) return d;
    let res;
    try {
      const r = await fetch('/api/input?book=' + bk + '&tab=' + encodeURIComponent(name), { credentials: 'same-origin', headers: { Accept: 'application/json' } });
      res = await r.json();
    } catch (e) { res = null; }
    if (!res || !res.ok) return d; // 저장 공간이 아직 없으면 보기만
    return applyInputs(d, res.values || {}, bk, name);
  }
  // 시트 값 위에 사이트에 저장한 값을 덮어 보여 줌 (받아 둔 시트 데이터는 그대로 두고 복사본에)
  function applyInputs(base, values, bk, name) {
    const t = headOf(base);
    const d = Object.assign({}, base, { rows: base.rows.slice(), inputOk: true, inputBase: base, inputVals: values, inputWhere: { book: bk, tab: name }, edited: new Map() });
    const cols = t.head.map((h, c) => (isInputName(h) ? c : -1)).filter(c => c >= 0);
    for (let r = t.H + 1; r < d.rows.length; r++) {
      const k = rowKey(d, t, r), car = k && values[k];
      if (!car) continue;
      cols.forEach(c => {
        const name2 = txt(base.rows[t.H][c]).trim();
        const hit = car[name2];
        if (!hit) return;
        if (d.rows[r] === base.rows[r]) d.rows[r] = base.rows[r].slice();
        d.rows[r][c] = hit.v;
        d.edited.set(r + ':' + c, hit);
      });
    }
    if (window.BpMerge && d.edited.size) { try { window.BpMerge.recount(d, t); } catch (e) { /* 위 숫자는 시트 값 그대로 */ } }
    return d;
  }
  function inputCell(box, d, r, col, raw) {
    const hit = d.edited && d.edited.get(r + ':' + col.c);
    box.classList.add('inp');
    if (hit) box.classList.add('saved');
    box.title = hit ? '사이트에서 입력 · ' + fmtAt(hit.at) + ' (눌러서 고치기)' : '눌러서 입력 (사이트에만 저장)';
    const tone = raw && raw.length <= 16 && !raw.includes('\n') ? toneOf(disp(raw)) : null;
    box.append(!raw ? el('span', { class: 'inp-empty', text: '입력' })
      : tone ? el('span', { class: 'pill inp-v', style: 'background:' + tone[0] + ';color:' + tone[1], text: disp(raw) })
      : el('span', { class: 'inp-v', text: disp(raw) }));
    box.append(el('span', { class: 'pen', 'aria-hidden': 'true', text: '✎' }));
    box.tabIndex = 0;
    box.setAttribute('role', 'button');
    const open = e => { e.stopPropagation(); e.preventDefault(); openEditor(d, r, col); };
    box.addEventListener('click', open);
    box.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') open(e); });
    return box;
  }
  const fmtAt = iso => { const t = new Date(iso); return isNaN(t) ? '' : (t.getMonth() + 1) + '/' + t.getDate() + ' ' + String(t.getHours()).padStart(2, '0') + ':' + String(t.getMinutes()).padStart(2, '0'); };
  // SA 통합: F/L·XEV·Recall 은 SA가 사이트에서 직접 체크 (사용자 요청 12/12). 사이트에만 저장, 누가·언제 같이 남음
  const SA_CHECK = /^(F\/L|XEV|Recall)$/;
  function saCheckVal(d, r, c) {
    const car = d.saStore.vals[rowKey(d, headOf(d), r)];
    const hit = car && car[c.name + ' (입력)'];
    return !!hit && hit.v === 'TRUE'; // 시트 값은 안 씀, 사이트에서 체크한 것만 (사용자 요청 12/12)
  }
  function saCheckCell(d, r, checks) {
    const td = el('td', { 'data-label': '표시', class: 'sachk' });
    const key = rowKey(d, headOf(d), r);
    let timer = null;
    checks.forEach(c => {
      if (!SA_CHECK.test(c.name) || !key) { if (txt(d.rows[r][c.c]) === 'TRUE') td.append(el('span', { class: 'tag ' + tagTone(c.name), text: c.name })); return; }
      const on = saCheckVal(d, r, c);
      const car = d.saStore.vals[key], hit = car && car[c.name + ' (입력)'];
      const b = el('button', { type: 'button', class: 'tag chk-tag ' + tagTone(c.name) + (on ? ' on' : ''), 'aria-pressed': String(on), text: (on ? '✔ ' : '') + c.name,
        title: c.name + (on ? ' 체크됨' : ' 안 됨') + (hit ? ' · ' + fmtAt(hit.at) + ' 사이트에서 바꿈' : ' · 시트 값') + ' (누르면 바뀜)' });
      b.addEventListener('click', async e => {
        e.stopPropagation();
        const next = !saCheckVal(d, r, c);
        b.disabled = true;
        let res;
        try {
          const rq = await fetch('/api/input', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
            body: JSON.stringify({ book: 'sa', tab: '통합목록', key, col: c.name + ' (입력)', value: next ? 'TRUE' : 'FALSE' }) });
          res = await rq.json().catch(() => null);
        } catch (err) { res = null; }
        b.disabled = false;
        if (!res || !res.ok) { toast('저장 못 했습니다: ' + why((res && res.error) || 'offline')); return; }
        d.saStore.vals = res.values || {};
        td.replaceWith(saCheckCell(d, r, checks));
        toast(c.name + (next ? ' 체크' : ' 해제') + ' 저장했습니다');
      });
      td.append(b);
      if (on && c.name === 'F/L' && hit) timer = rowDone(d, r) ? el('span', { class: 'fl-timer done', text: 'F/L 완료' }) : flTimer(roStart(d, r) || hit.at);
    });
    if (timer) td.append(timer); // 타이머는 버튼 옆이 아니라 아래 줄 (사용자 요청 12/12)
    return td;
  }
  function siteCheckTab(d, name) {
    const t = headOf(d);
    const vals = d.saStore.vals;
    const body = [];
    for (let r = t.H + 1; r < d.rows.length; r++) { const k = rowKey(d, t, r), hit = k && vals[k] && vals[k][name + ' (입력)']; if (hit && hit.v === 'TRUE') body.push(r); }
    const keep = [t.H].concat(body);
    return Object.assign({}, d, { rows: keep.map(i => d.rows[i]), st: d.st ? keep.map(i => d.st[i]) : d.st,
      frozen: 1, merges: [], siteNote: name + ' 체크는 SA 통합에서 사이트로 한 것만 셉니다 (' + body.length + '대).' });
  }
  // F/L = 체크한 때부터 72시간 거꾸로 가는 타이머 (사용자 요청 12/12). 24시간 안 남으면 주황, 6시간 빨강, 넘으면 '초과'
  const FL_MS = 72 * 3600e3;
  function flLeft(iso) {
    const left = new Date(iso).getTime() + FL_MS - Date.now();
    if (isNaN(left)) return { text: '', cls: '' };
    const m = Math.floor(Math.abs(left) / 60000), dd = Math.floor(m / 1440), hh = Math.floor(m % 1440 / 60), mm = String(m % 60).padStart(2, '0');
    const t = (dd ? dd + '일 ' : '') + hh + ':' + mm;
    return left < 0 ? { text: '⏱ ' + t + ' 초과', cls: 'over' } : { text: '⏱ ' + t + ' 남음', cls: left < 6 * 3600e3 ? 'red' : left < 24 * 3600e3 ? 'warn' : '' };
  }
  function flTimer(iso) { const f = flLeft(iso); return el('span', { class: 'fl-timer ' + f.cls, 'data-since': iso, text: f.text }); }
  setInterval(() => document.querySelectorAll('.fl-timer').forEach(x => { const f = flLeft(x.dataset.since); x.textContent = f.text; x.className = 'fl-timer ' + f.cls; }), 30000);
  // 작업현황: SA가 F/L 체크한 차 표시 + 타이머 (사용자 요청 12/12)
  function flMark(d, r) {
    if (!d.saStore) return null;
    const key = rowKey(d, headOf(d), r), car = key && d.saStore.vals[key], hit = car && car['F/L (입력)'];
    if (!hit || hit.v !== 'TRUE') return null;
    return el('span', { class: 'flwrap' }, [el('span', { class: 'pill flmark', text: 'F/L' }), rowDone(d, r) ? el('span', { class: 'fl-timer done', text: '완료' }) : flTimer(roStart(d, r) || hit.at)]);
  }
  // F/L 72시간은 RO 발행일시(= DMS 차량접수일시, 시트 '입고일시') 기준 (사용자 요청 12/12)
  function roStart(d, r) {
    const head = headOf(d).head;
    const c = head.findIndex(h => /^입고.*일시/.test(h));
    if (c < 0) return '';
    const m = /(?:(\d{4})-)?(\d{1,2})[-./](\d{1,2})\s+(\d{1,2}):(\d{2})/.exec(txt(d.rows[r][c]));
    if (!m) return '';
    const now = new Date();
    let t = new Date(+(m[1] || now.getFullYear()), +m[2] - 1, +m[3], +m[4], +m[5]);
    if (!m[1] && t - now > 86400e3) t = new Date(t.getFullYear() - 1, t.getMonth(), t.getDate(), t.getHours(), t.getMinutes()); // 해 넘어간 날짜
    return isNaN(t) ? '' : t.toISOString();
  }
  // 완료 = 작업완료 체크 + 가정산 + 인보이스 모두 (사용자 규칙 12/12). 완료면 F/L 타이머 멈춤
  function rowDone(d, r) {
    const head = headOf(d).head;
    const cd = head.indexOf('작업완료'), ci = head.findIndex(h => /가정산/.test(h));
    if (cd < 0 || ci < 0) return false;
    const inv = txt(d.rows[r][ci]);
    return txt(d.rows[r][cd]).toUpperCase() === 'TRUE' && /가정산\s*\d/.test(inv) && /인보이스\s*\d/.test(inv);
  }
  // 부품 입고 불: 미입고 있으면 빨강, 다 들어왔으면 초록 (작업현황, 사용자 요청 12/12)
  function partsLight(d, r) {
    const head = headOf(d).head;
    const ci = head.indexOf('부품입고'), cm = head.indexOf('부품미입고');
    if (ci < 0 && cm < 0) return null;
    const got = ci >= 0 ? txt(d.rows[r][ci]).trim() : '', miss = cm >= 0 ? txt(d.rows[r][cm]).trim() : '';
    if (miss) {
      const n = [...miss.matchAll(/(주문전|요청)\s*(\d+)/g)].reduce((a, m) => a + +m[2], 0);
      // 마우스를 올리지 않아도 무슨 부품인지 보이게 (사용자 요청 12/12)
      const names = miss.replace(/(주문전|요청)\s*\d+\s*:\s*/g, '').trim();
      return el('span', { class: 'plight miss', title: '부품 미입고: ' + miss + (got ? '\n입고: ' + got : ''), text: '미입고' + (n ? ' ' + n : '') + (names ? ' · ' + (names.length > 26 ? names.slice(0, 26) + '…' : names) : '') });
    }
    const m = /(\d+)\s*\/\s*(\d+)/.exec(got);
    if (/전체\s*입고/.test(got) || (m && m[1] === m[2])) return el('span', { class: 'plight ok', title: '부품: ' + got, text: '부품 입고' });
    return null;
  }
  // 계양 직원 명단 (사용자 제공 12/11): 판금 = Body, IR = Body(IR), 도장 = Paint
  const STAFF = {
    판금: ['이준재', '김주성', '유종우', '한강희', '신광섭', '김민수', '임형진', '최진일', '임헌규', '신수민', '김현빈', '함형준', '오성환'],
    IR: ['김명환', '장유남', '장민재'],
    도장: ['강범서', '이인제', '송현준', '서재동', '김성현', '김지훈', '서대웅', '박도연', '김태윤'],
  };
  function openEditor(d, r, col) {
    document.querySelector('.editor-back')?.remove();
    const t = headOf(d);
    const key = rowKey(d, t, r);
    const plate = txt(d.rows[r][t.head.indexOf('차량번호')] || '') || key;
    const hit = d.edited.get(r + ':' + col.c);
    const sheetVal = txt(d.inputBase.rows[r][col.c]);
    const cur = txt(d.rows[r][col.c]);
    const msg = el('p', { class: 'ed-msg' });
    const area = el('textarea', { rows: '3', maxlength: '1000', 'aria-label': col.name });
    area.value = cur;
    // 이 칸에 이미 쓰인 짧은 값들을 골라 넣기 쉽게
    const seen = new Map();
    for (let i = t.H + 1; i < d.rows.length; i++) { const v = txt(d.rows[i][col.c]).trim(); if (v && v.length <= 12 && !v.includes('\n')) seen.set(v, (seen.get(v) || 0) + 1); }
    if (/^작업상태/.test(col.name) && tabDeptName() === '도장') ['하도', '상도', '광택', '광택완료', '도장대기', '부품대기'].forEach((v, i) => seen.set(v, 1000 - i));
    // 작업자·DMS 칸: 부서 직원 명단에서 눌러 넣기 (여러 명이면 쉼표로, 다시 누르면 빠짐) — 사용자 제공 명단 12/11
    const staff = /^(작업자|DMS)/.test(col.name) && STAFF[tabDeptName()];
    const names = () => area.value.split(/[,，/]/).map(x => x.trim()).filter(Boolean);
    const paintStaff = () => staffBtns.forEach(b => { const on = names().includes(b.textContent); b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
    const staffBtns = staff ? staff.map(n => el('button', { type: 'button', class: 'fchip', text: n, onclick: () => {
      const cur2 = names(); const i = cur2.indexOf(n);
      if (i >= 0) cur2.splice(i, 1); else cur2.push(n);
      area.value = cur2.join(', '); paintStaff(); area.focus();
    } })) : [];
    if (staff) { area.addEventListener('input', paintStaff); paintStaff(); }
    const picks = staff ? staffBtns : [...seen.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([v]) => el('button', { type: 'button', class: 'fchip', text: v, onclick: () => { area.value = v; area.focus(); } }));
    const close = () => { back.remove(); document.removeEventListener('keydown', esc); };
    const esc = e => { if (e.key === 'Escape') close(); };
    const send = async value => {
      if (!key) { msg.textContent = 'RO번호·차량번호가 없어 저장할 수 없습니다.'; return; }
      btns.forEach(b => { b.disabled = true; });
      msg.textContent = '저장하는 중…';
      let res;
      try {
        const rq = await fetch('/api/input', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({ book: d.inputWhere.book, tab: d.inputWhere.tab, key, col: txt(d.inputBase.rows[t.H][col.c]).trim(), value }) });
        res = await rq.json().catch(() => null);
      } catch (e) { res = null; }
      btns.forEach(b => { b.disabled = false; });
      if (!res || !res.ok) { msg.textContent = '저장 못 했습니다: ' + why((res && res.error) || 'offline'); return; }
      close();
      state.tab = Object.assign(applyInputs(d.inputBase, res.values || {}, d.inputWhere.book, d.inputWhere.tab), d.deptStores ? { deptStores: d.deptStores } : {});
      drawLists();
      toast(plate + ' ' + col.name + (value === null ? ' → 시트 값으로 되돌림' : ' 저장했습니다'));
      if (/^작업상태/.test(col.name) && tabDeptName() === '도장') refreshFlow(); // 하도·상도·광택 → 공정 칸도 바로
    };
    const save = el('button', { type: 'button', class: 'btn primary', text: '저장', onclick: () => send(area.value.trim()) });
    const cancel = el('button', { type: 'button', class: 'btn', text: '취소', onclick: close });
    const revert = hit ? el('button', { type: 'button', class: 'btn', text: '시트 값으로 되돌리기', onclick: () => send(null) }) : null;
    const btns = [save, cancel, revert].filter(Boolean);
    area.addEventListener('keydown', e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) save.click(); });
    const box = el('div', { class: 'editor', role: 'dialog', 'aria-modal': 'true', 'aria-label': col.name + ' 입력' }, [
      el('div', { class: 'ed-head' }, [el('b', { text: plate }), el('span', { text: col.name })]),
      area,
      picks.length ? el('div', { class: 'ed-picks' }, picks) : null,
      el('p', { class: 'ed-note', text: '사이트에만 저장됩니다(시트에는 안 들어감). 시트 값: ' + (sheetVal || '빈칸') + (hit ? ' · 마지막 저장 ' + fmtAt(hit.at) : '') }),
      msg,
      el('div', { class: 'ed-btns' }, btns),
    ]);
    const back = el('div', { class: 'editor-back', onclick: e => { if (e.target === back) close(); } }, [box]);
    document.body.append(back);
    document.addEventListener('keydown', esc);
    area.focus();
    area.select();
  }
  // 판금·도장·IR 작업내용: 항목을 누르면 한 번 = 색 바뀜(작업중), 두 번 = 빗금(완료), 세 번 = 처음대로 (사용자 요청 12/11, 사이트에만 저장)
  const MARK = '작업내용 표시 (입력)';
  function splitItems(text) { // 괄호 안 쉼표는 나누지 않음
    const out = [];
    let cur = '', depth = 0;
    for (const ch of text) {
      if ('([{'.includes(ch)) depth++;
      else if (')]}'.includes(ch)) depth = Math.max(0, depth - 1);
      if (depth === 0 && (ch === ',' || ch === '/' || ch === '\n')) { out.push([cur, ch]); cur = ''; continue; }
      cur += ch;
    }
    out.push([cur, '']);
    return out;
  }
  const PAINT_LABEL = ['', '하도', '상도', '광택', '완료'];
  const BODY_LABEL = ['', '탈착', '조립', '완료'];
  const PROG = '진행 표시 (입력)'; // 판금: 마지막으로 누른 항목·단계 → 진행현황·상세 칸에 보여 줌 (사용자 요청 12/12)
  const STAGES = {
    도장: { N: 5, c: 'p', label: PAINT_LABEL, tip: '누르면: 하도 → 상도 → 광택 → 완료(빗금) → 처음' },
    판금: { N: 4, c: 'b', label: BODY_LABEL, tip: '누르면: 탈착 → 조립 → 완료(빗금) → 처음' },
    IR: { N: 3, c: 's', label: ['', '작업중', '완료'], tip: '누르면: 작업중 → 완료(빗금) → 처음' },
  };
  // 항목 표시 저장처: 판금·도장·IR 탭 각자의 저장 공간 (SA 통합·Car Stock에서 눌러도 같은 곳에 저장 → 어디서 봐도 같음)
  function storeOf(d, dept) {
    if (tabDeptName() === dept && d.inputOk) return { where: d.inputWhere, get vals() { return d.inputVals; }, set vals(v) { d.inputVals = v; } };
    return d.deptStores && d.deptStores[dept] || null;
  }
  function workMarks(st, key) {
    const car = key && st.vals && st.vals[key];
    try { return JSON.parse((car && car[MARK] && car[MARK].v) || '{}') || {}; } catch (e) { return {}; }
  }
  // 누르기: 도장 = 하도 → 상도 → 광택 → 완료(빗금) → 처음 / 판금 = 탈착 → 조립 → 완료(빗금) → 처음 / IR = 작업중 → 완료(빗금) → 처음
  function itemSpans(f, text, dept, st, key, ro) {
    const S = STAGES[dept] || STAGES.IR;
    const paint = dept === '도장';
    const N = S.N;
    const LABEL = S.label.map(x => x ? ' (' + x + ')' : '');
    const cls = v => 'witem ' + S.c + v;
    const marks = workMarks(st, key);
    splitItems(text).forEach(([item, sep]) => {
      const name = item.trim();
      if (name && name !== '-') {
        const lead = item.slice(0, item.indexOf(name));
        if (lead) f.append(document.createTextNode(lead));
        const v0 = Math.min(N - 1, +marks[name] || 0);
        if (ro) { // SA 통합: 보기만 (누르기 없음, 사용자 요청 12/11) — 부서 탭에서 누른 표시만 보여 줌
          const sp = el('span', { class: cls(v0) + ' ro', text: name });
          sp.style.setProperty('--dc', DEPT[dept]);
          f.append(sp);
          const tail = item.slice(item.indexOf(name) + name.length);
          if (tail) f.append(document.createTextNode(tail));
          if (sep) f.append(document.createTextNode(sep === '\n' ? ' / ' : sep));
          return;
        }
        const sp = el('span', { class: cls(v0), role: 'button', tabindex: '0', text: name,
          title: S.tip });
        sp.style.setProperty('--dc', DEPT[dept]);
        sp.setAttribute('aria-label', dept + ' ' + name + LABEL[v0]);
        const hit = e => {
          e.stopPropagation(); e.preventDefault();
          const m = workMarks(st, key);
          const next = ((+m[name] || 0) + 1) % N;
          if (next) m[name] = next; else delete m[name];
          sp.className = cls(next);
          sp.setAttribute('aria-label', dept + ' ' + name + LABEL[next]);
          const extra = dept === '판금' ? { col: PROG, value: next ? JSON.stringify({ item: name, v: next }) : null } : null;
          saveMarks(st, key, m, () => { sp.className = cls(Math.min(N - 1, +workMarks(st, key)[name] || 0)); }, (paint || dept === '판금') && /^bp\//.test(state.key), extra);
        };
        sp.addEventListener('click', hit);
        sp.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') hit(e); });
        f.append(sp);
        const tail = item.slice(item.indexOf(name) + name.length);
        if (tail) f.append(document.createTextNode(tail));
      } else if (item) f.append(document.createTextNode(item));
      if (sep) f.append(document.createTextNode(sep === '\n' ? ' / ' : sep));
    });
  }
  function workItems(d, r, text) {
    const f = document.createDocumentFragment();
    const key = rowKey(d, headOf(d), r);
    const dn = tabDeptName();
    if (dn) { const st = storeOf(d, dn); if (st && key) itemSpans(f, text, dn, st, key); else f.append(deptText(text, DEPT[dn])); return f; }
    // SA 통합: 부서 구분만, 판금·도장·IR 한 줄씩 3줄 (누르기·단계 색 없음, 사용자 요청 12/11)
    if (/^sa\//.test(state.key)) {
      const parts = String(text).split(/(?=\[(?:판금|도장|IR)\])/).map(x => x.trim()).filter(Boolean);
      const ex = extrasOf(d, key);
      const seen = new Set();
      const lines = parts.map(p => { const m = /^\[(판금|도장|IR)\]/.exec(p); if (m) seen.add(m[1]); return [p, m && m[1]]; });
      Object.keys(ex).forEach(dp => { if (!seen.has(dp)) lines.push(['[' + dp + ']', dp]); });
      if (lines.length < 2 && !(lines[0] && lines[0][1] && ex[lines[0][1]])) { f.append(deptText(text, '')); return f; }
      lines.forEach(([p, dp]) => f.append(el('span', { class: 'wl' }, [deptText(p, ''), dp ? extraTag(dp, ex[dp]) : null])));
      return f;
    }
    // Car Stock: '[판금] … [도장] … [IR] …' 부서마다 그 부서 저장처로
    const ex = extrasOf(d, key);
    let dept = '';
    String(text).split(/(\[(?:판금|도장|IR)\])/).forEach(part => {
      if (!part) return;
      const m = /^\[(판금|도장|IR)\]$/.exec(part);
      if (m) { dept = m[1]; const sp = el('span', { class: 'dept', text: part }); sp.style.color = DEPT[dept]; f.append(sp); return; }
      const st = dept && storeOf(d, dept);
      if (st && key && part.trim()) itemSpans(f, part, dept, st, key);
      else f.append(deptText(part, dept ? DEPT[dept] : ''));
      if (dept && ex[dept]) { f.append(extraTag(dept, ex[dept])); delete ex[dept]; }
    });
    Object.keys(ex).forEach(dp => { const sp = el('span', { class: 'dept', text: ' [' + dp + ']' }); sp.style.color = DEPT[dp]; f.append(sp, extraTag(dp, ex[dp])); });
    return f;
  }
  // 판금·도장·IR 탭 '추가'(추가작업·작업내용2)에 사이트에서 적은 글 → 다른 화면에도 '추가: …' (사용자 요청 12/11)
  function extrasOf(d, key) {
    const out = {};
    if (!key || !d.deptStores) return out;
    Object.entries(d.deptStores).forEach(([dp, st]) => {
      const car = st && st.vals && st.vals[key];
      if (!car) return;
      const v = Object.keys(car).filter(c => /^(작업내용2|추가작업)/.test(c)).map(c => String(car[c].v || '').trim()).filter(Boolean).join(' / ');
      if (v) out[dp] = v;
    });
    return out;
  }
  function extraTag(dp, v) {
    if (!v) return null;
    const sp = el('span', { class: 'xtra', text: '추가: ' + v.replace(/\n+/g, ' / ') });
    sp.style.setProperty('--dc', DEPT[dp]);
    return sp;
  }
  let markChain = Promise.resolve();
  let flowTimer = 0;
  function saveMarks(st, key, m, undo, reflow, extra) {
    const value = Object.keys(m).length ? JSON.stringify(m) : null;
    const where = st.where;
    const post = async (col, v) => {
      try {
        const rq = await fetch('/api/input', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({ book: where.book, tab: where.tab, key, col, value: v }) });
        return await rq.json().catch(() => null);
      } catch (e) { return null; }
    };
    // 빠르게 여러 번 눌러도 순서대로 저장
    markChain = markChain.then(async () => {
      let res = await post(MARK, value);
      if (res && res.ok && extra) res = (await post(extra.col, extra.value)) || res;
      if (res && res.ok) {
        st.vals = res.values || {};
        // 도장: 항목 단계가 바뀌면 공정 칸(하도 1 · 상도 1 …)도 다시 (연달아 누르면 마지막 한 번만)
        if (reflow) { clearTimeout(flowTimer); flowTimer = setTimeout(refreshFlow, 1200); }
        return;
      }
      undo();
      toast('저장 못 했습니다: ' + why((res && res.error) || 'offline'));
    });
    // 저장 응답 전에도 화면은 바로 바뀐 대로 (다시 그릴 때를 위해 미리 반영)
    const car = Object.assign({}, st.vals && st.vals[key]);
    if (value) car[MARK] = { v: value, at: new Date().toISOString() }; else delete car[MARK];
    if (extra) { if (extra.value) car[extra.col] = { v: extra.value, at: new Date().toISOString() }; else delete car[extra.col]; }
    st.vals = Object.assign({}, st.vals, { [key]: car });
  }
  // 공정 칸 다시 계산해서 다시 그림 (화면 위치는 그대로)
  async function refreshFlow() {
    const key = state.key, [bk, ...rest] = key.split('/');
    const nd = await loadTab(bk, rest.join('/'));
    if (!nd.ok || state.key !== key) return;
    state.tab = nd;
    state.lists = parseLists(nd, Math.max(0, (nd.frozen || 1) - 1));
    drawLists();
  }
  function toast(text) {
    const t = el('div', { class: 'toast', role: 'status', text });
    document.body.append(t);
    setTimeout(() => t.remove(), 2600);
  }

  // 계양B/P: 작업완료+가정산+인보이스 끝난 차는 '완료' 메뉴로, 그 전까지는 판금·도장·IR·Car Stock에 보이게 (bp-merge.js)
  const CS_PATH = '/api/tab?book=bp&tab=' + encodeURIComponent('Car Stock통합');
  async function loadTab(bk, name) {
    const flTab = bk === 'sa' && /^(F\/L|XEV) 차량$/.exec(name);
    const d = await loadBase(bk, flTab ? '통합목록' : name);
    if (!d.ok) return d;
    let out = await withInputs(bk, name, d);
    if (bk === 'sa' || bk === 'bp') {
      try {
        const j = await fetch('/api/input?book=sa&tab=' + encodeURIComponent('통합목록'), { credentials: 'same-origin', headers: { Accept: 'application/json' } }).then(x => x.json());
        if (j && j.ok) out = Object.assign({}, out, { saStore: { where: { book: 'sa', tab: '통합목록' }, vals: j.values || {} } });
      } catch (e) { /* 보기만 */ }
    }
    // SA 'F/L 차량'·'XEV 차량': 시트 탭 대신 통합목록에서 사이트 체크한 차만 (사용자 요청 12/12)
    if (flTab && out.saStore) out = siteCheckTab(out, flTab[1]);
    // SA 통합·Car Stock 등: 작업내용 항목 표시는 판금·도장·IR 탭 저장처를 같이 씀 (사용자 요청 12/11)
    if (headOf(out).head.some(h => /^작업내용/.test(h))) {
      const ds = {};
      const me = bk === 'bp' && /^(판금|도장|IR)$/.test(name) ? name : '';
      await Promise.all(['판금', '도장', 'IR'].filter(x => x !== me).map(async dept => {
        try {
          const r = await fetch('/api/input?book=bp&tab=' + encodeURIComponent(dept), { credentials: 'same-origin', headers: { Accept: 'application/json' } });
          const j = await r.json();
          if (j && j.ok) ds[dept] = { where: { book: 'bp', tab: dept }, vals: j.values || {} };
        } catch (e) { /* 보기만 */ }
      }));
      return withProg(Object.assign({}, out, { deptStores: ds }), bk, name);
    }
    return out;
  }
  // 판금 진행현황·상세 = 마지막으로 누른 항목 단계 (사이트 값, 사용자 요청 12/12)
  // 판금 탭: 진행현황·상세 칸 / Car Stock: 작업진행현황·작업상세진행현황 (탈착·조립 중일 때만, 완료 뒤에는 DMS 값)
  function withProg(d, bk, name) {
    if (bk !== 'bp' || !/^(판금|Car Stock통합)$/.test(name)) return d;
    const body = name === '판금';
    const st = body ? (d.inputOk ? { vals: d.inputVals } : null) : d.deptStores && d.deptStores['판금'];
    if (!st || !st.vals) return d;
    const t = headOf(d);
    const cP = t.head.findIndex(h => (body ? /^진행현황/ : /^작업진행현황/).test(h));
    const cD = t.head.findIndex(h => (body ? /^상세/ : /^작업상세진행현황/).test(h));
    if (cP < 0 && cD < 0) return d;
    const rows = d.rows.slice();
    let hit = 0;
    for (let r = t.H + 1; r < rows.length; r++) {
      const k = rowKey(d, t, r), car = k && st.vals[k], pv = car && car[PROG];
      if (!pv) continue;
      let p; try { p = JSON.parse(pv.v); } catch (e) { continue; }
      if (!p || !BODY_LABEL[p.v] || (!body && p.v >= 3)) continue;
      // 진행현황·상세 칸을 사이트에서 직접 고친 게 더 나중이면 그 값을 그대로 (마지막에 바꾼 값)
      const newer = c => { const e = d.edited && d.edited.get(r + ':' + c); return e && Date.parse(e.at) > Date.parse(pv.at || 0); };
      rows[r] = rows[r].slice();
      if (cP >= 0 && !newer(cP)) rows[r][cP] = BODY_LABEL[p.v];
      if (cD >= 0 && !newer(cD)) rows[r][cD] = p.item + ' ' + BODY_LABEL[p.v];
      hit++;
    }
    return hit ? Object.assign({}, d, { rows }) : d;
  }
  async function loadBase(bk, name) {
    if (bk === 'bp' && name === '출고·정산 대기') { const cs = await api(CS_PATH); return cs.ok ? window.BpMerge.washedTab(await withFlow(window.BpMerge.activeOnly(cs), cs, null, true)) : cs; }
    if (bk === 'bp' && name === '완료') { const cs = await api(CS_PATH); return cs.ok ? window.BpMerge.doneTab(cs) : cs; }
    const d = await api('/api/tab?book=' + bk + '&tab=' + encodeURIComponent(name));
    if (bk !== 'bp' || !d.ok) return d;
    try {
      if (name === 'Car Stock통합') return withFlow(window.BpMerge.activeOnly(d), d);
      if (/^(판금|도장|IR)$/.test(name)) { const cs = await api(CS_PATH); return cs.ok ? withFlow(window.BpMerge.augmentDept(d, cs, name), cs, name === '도장' ? d : null) : d; }
    } catch (e) { console.warn('합치기 실패', e); }
    return d;
  }
  // 공정 흐름 칸 (bp-merge.js flowMap): DMS작업현황 + 도장 작업상태(사이트 입력 포함)
  async function withFlow(d, cs, paintTab, keepWashed) {
    try {
      const [dms, paint0] = await Promise.all([
        api('/api/tab?book=bp&tab=' + encodeURIComponent('DMS작업현황')),
        paintTab ? Promise.resolve(paintTab) : api('/api/tab?book=bp&tab=' + encodeURIComponent('도장')),
      ]);
      const paint = paint0.ok ? await withInputs('bp', '도장', paint0) : null;
      const out = window.BpMerge.addFlowCol(d, window.BpMerge.flowMap(cs, dms.ok ? dms : null, paint));
      return keepWashed ? out : window.BpMerge.hideWashed(out);
    } catch (e) { console.warn('공정 흐름 실패', e); return d; }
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
    if (state.key !== key) { state.query = ''; state.sort = null; state.opened.clear(); state.expandAll = false; state.chooserOpen = null; }
    state.key = key;
    const [bk, ...rest] = key.split('/');
    const name = rest.join('/');
    if (state.open[bk] === false) { state.open[bk] = true; saveOpen(); }
    renderMenu();
    view.replaceChildren(el('p', { class: 'muted', text: '시트에서 불러오는 중… (처음엔 몇 초 걸립니다)' }));
    setNote('wait', '불러오는 중…');
    const d = await loadTab(bk, name);
    if (my !== seq) return;
    state.tab = d.ok ? d : null;
    view.replaceChildren();
    renderTabPage(view, bk, name, d);
    if (state.query) { const s = document.getElementById('search'); if (s) { s.value = state.query; drawLists(); } }
    const at = d.fetchedAt ? new Date(d.fetchedAt) : new Date();
    setNote(d.ok ? 'live' : 'sample', d.ok
      ? '실제 시트 데이터 · 받은 시각 ' + String(at.getHours()).padStart(2, '0') + ':' + String(at.getMinutes()).padStart(2, '0') + (d.inputOk ? ' (1분마다 새로 받음 · ✎ (입력) 칸은 눌러서 적기, 사이트에만 저장)' : ' (1분마다 새로 받음, 보기만)')
      : '불러오지 못함: ' + why(d.error));
  }

  document.addEventListener('DOMContentLoaded', async () => {
    document.getElementById('menuBtn').addEventListener('click', e => {
      const open = document.body.classList.toggle('menu-open');
      e.currentTarget.setAttribute('aria-expanded', String(open));
    });
    window.addEventListener('hashchange', go);
    BOOKS.forEach(b => { state.tabs[b.id] = b.fallback.map(name => ({ name, color: '' })); });
    addVirtual();
    renderMenu();
    go();
    await loadTabs();
    renderMenu();
    warmUp();
    startTicker();
  });

  // 다른 탭도 뒤에서 미리 받아 둠 (메뉴를 누르면 바로 보이게). 한 번에 2개씩만.
  async function warmUp() {
    const list = [];
    BOOKS.forEach(b => (state.tabs[b.id] || []).filter(t => !t.virtual).forEach(t => list.push('/api/tab?book=' + b.id + '&tab=' + encodeURIComponent(t.name))));
    let i = 0;
    const worker = async () => { while (i < list.length) { const p = list[i++]; if (!memo.has(p)) await api(p); } };
    await Promise.all([worker(), worker()]);
  }

  // ---- 전광판 (사용자 요청 12/12): 위쪽 한 줄에서 글자가 계속 흘러감. 메뉴를 가리지 않음 ----
  // 입고 = SA 통합목록에서 오늘 입고일시인 차, 도장완료 = 도장 탭 작업상태(시트 또는 사이트 입력)가 '광택완료'인 차.
  // 이 기기에서 처음 본 뒤 10분 동안은 'NEW'로 강조. 시트·카톡에는 아무것도 안 보냄.
  const TK_KEY = 'bp.ticker.seen';
  const NEW_MS = 10 * 60 * 1000;
  function tkSeen() {
    const today = new Date().toDateString();
    try { const v = JSON.parse(localStorage.getItem(TK_KEY) || 'null'); if (v && v.day === today) return v; } catch (e) { /* 새로 */ }
    return { day: today, init: false, at: {} };
  }
  function tableOf(d) {
    const t = headOf(d);
    const col = n => t.head.findIndex(h => (typeof n === 'string' ? h === n : n.test(h)));
    return { t, col };
  }
  async function tickerScan() {
    const items = [];
    const sa = await api('/api/tab?book=sa&tab=' + encodeURIComponent('통합목록'));
    if (sa.ok) {
      const { t, col } = tableOf(sa);
      const cr = col('RO번호'), cp = col('차량번호'), ci = col('입고일시'), cm = col('모델/컬러'), cs = col('담당SA');
      for (let r = t.H + 1; r < sa.rows.length; r++) {
        const ro = txt(sa.rows[r][cr]).trim(), when = txt(sa.rows[r][ci]);
        if (!ro || !window.BpMerge.isToday(when, new Date())) continue;
        const sa_ = cs >= 0 ? txt(sa.rows[r][cs]).trim() : '';
        items.push({ id: 'i:' + ro, kind: 'ipgo', plate: txt(sa.rows[r][cp]).trim(), time: (when.split(' ')[1] || '').slice(0, 5),
          text: [cm >= 0 ? txt(sa.rows[r][cm]).trim() : '', sa_ && '담당 ' + sa_].filter(Boolean).join(' · ') });
      }
    }
    const pt = await api('/api/tab?book=bp&tab=' + encodeURIComponent('도장'));
    if (pt.ok) {
      let vals = {};
      try { const j = await fetch('/api/input?book=bp&tab=' + encodeURIComponent('도장'), { credentials: 'same-origin', headers: { Accept: 'application/json' } }).then(x => x.json()); if (j && j.ok) vals = j.values || {}; } catch (e) { /* 시트 값만 */ }
      const { t, col } = tableOf(pt);
      const cr = col('RO번호'), cp = col('차량번호'), cst = col(/^작업상태/), cc = col('차종');
      for (let r = t.H + 1; r < pt.rows.length; r++) {
        const ro = txt(pt.rows[r][cr]).trim();
        if (!ro) continue;
        const site = vals[ro] && vals[ro]['작업상태 (입력)'];
        const st = site ? site.v : (cst >= 0 ? txt(pt.rows[r][cst]) : '');
        if (!/광택\s*완료/.test(st)) continue;
        items.push({ id: 'p:' + ro, kind: 'paint', plate: txt(pt.rows[r][cp]).trim(), time: '',
          text: [cc >= 0 ? txt(pt.rows[r][cc]).trim() : '', ro].filter(Boolean).join(' · ') });
      }
    }
    const seen = tkSeen(), now = Date.now();
    // 작업완료: DMS작업현황의 RO별 판금·도장·IR 상태가 오늘 이 기기에서 작업완료로 바뀐 것 (작업중 표시는 뺌, 사용자 요청)
    const dm = await api('/api/tab?book=bp&tab=' + encodeURIComponent('DMS작업현황'));
    if (dm.ok) {
      const rows = dm.rows.map(r => r.map(c => nrm(c)));
      const H = rows.findIndex(r => r.includes('RO번호') && r.includes('판금'));
      if (H >= 0) {
        const h = rows[H], c = n => h.indexOf(n);
        const cR = c('RO번호'), cP = c('차량번호'), cD = c('부서'), cW = c('작업자'), cC = c('작업중차량');
        const who = {}; // 차량번호|부서 → 작업자들
        if (cD >= 0 && cW >= 0 && cC >= 0) rows.slice(H + 1).forEach(r => String(r[cC] || '').split(/[,\s]+/).filter(Boolean).forEach(pl => { const k = pl + '|' + r[cD]; (who[k] = who[k] || []).push(String(r[cW]).replace(/[A-Z]$/, '')); }));
        const hm = new Date().toTimeString().slice(0, 5);
        seen.st = seen.st || {}; seen.ev = seen.ev || [];
        rows.slice(H + 1).forEach(r => {
          const ro = String(r[cR] || '').trim(), pl = String(r[cP] || '').trim();
          if (!/^RO/i.test(ro)) return;
          ['판금', '도장', 'IR'].forEach(dep => {
            const ci = c(dep); if (ci < 0) return;
            const st = String(r[ci] || '').trim(), k = ro + '|' + dep, prev = seen.st[k];
            const w = (who[pl + '|' + dep] || []).join(', ');
            if (seen.init && prev !== undefined && prev !== st && /작업중|작업완료/.test(st)) {
              seen.ev.push({ id: 'e:' + k + ':' + st, kind: st === '작업완료' ? 'done' : 'start', plate: pl, time: hm, text: [dep + (st === '작업완료' ? ' 완료' : ' 시작'), w].filter(Boolean).join(' · ') });
            }
            seen.st[k] = st;
          });
        });
        // 시작 이벤트는 '작업중' 항목과 겹치니 완료만 남김
        seen.ev.filter(e => e.kind === 'done').forEach(e => items.push(Object.assign({}, e)));
      }
    }
    items.forEach(it => { if (!(it.id in seen.at)) seen.at[it.id] = seen.init ? now : 0; it.isNew = seen.at[it.id] && now - seen.at[it.id] < NEW_MS; });
    seen.init = true;
    try { localStorage.setItem(TK_KEY, JSON.stringify(seen)); } catch (e) { /* 저장 못 해도 표시는 */ }
    // 새 소식 먼저, 그다음 입고(시간순) → 도장완료
    items.sort((x, y) => (y.isNew ? 1 : 0) - (x.isNew ? 1 : 0) || TK_ORDER[x.kind] - TK_ORDER[y.kind] || String(x.time).localeCompare(String(y.time)));
    renderTicker(items);
  }
  const TK_LABEL = { ipgo: '입고', done: '작업완료', paint: '도장완료', work: '작업중' };
  const TK_ORDER = { ipgo: 0, done: 1, paint: 2, work: 3 };
  function tkItem(it) {
    return el('a', { class: 'tk-item ' + it.kind + (it.isNew ? ' new' : ''), href: it.plate ? '#car/' + encodeURIComponent(it.plate.replace(/\s+/g, '')) : '#' }, [
      it.isNew ? el('span', { class: 'tk-new', text: 'NEW' }) : null,
      el('span', { class: 'tk-kind', text: TK_LABEL[it.kind] || '알림' }),
      el('b', { text: it.plate || '-' }),
      it.text ? el('span', { text: it.text }) : null,
      it.time ? el('span', { class: 'tk-time', text: it.time }) : null,
    ]);
  }
  let tkSig = '';
  function renderTicker(items) {
    const view = document.querySelector('#ticker .tk-view');
    if (!view) return;
    const n = k => items.filter(i => i.kind === k).length;
    document.querySelector('#ticker .tk-count').textContent = '오늘 입고 ' + n('ipgo') + ' · 도장완료 ' + n('paint') + ' · 작업완료 ' + n('done');
    const sig = JSON.stringify(items.map(i => [i.id, i.isNew, i.text, i.time]));
    if (sig === tkSig) return;
    tkSig = sig;
    view.textContent = '';
    if (!items.length) { view.append(el('span', { class: 'tk-empty', text: '오늘 입고·작업 소식이 아직 없습니다' })); return; }
    const track = el('div', { class: 'tk-track' });
    const half = () => el('div', { class: 'tk-half' }, items.map(tkItem));
    track.append(half(), half());
    track.lastChild.setAttribute('aria-hidden', 'true');
    view.append(track);
    // 글이 길어도 같은 빠르기(초당 약 70px)로 흐르게
    requestAnimationFrame(() => { const w = track.firstChild.scrollWidth; track.style.animationDuration = Math.max(20, w / 70) + 's'; });
  }
  function buildTopbar() {
    const main = document.querySelector('main.main');
    if (!main || document.getElementById('ticker')) return;
    const bar = el('div', { id: 'ticker', class: 'ticker', role: 'status', 'aria-label': '전광판: 오늘 입고·작업' }, [
      el('div', { class: 'tk-view' }, [el('span', { class: 'tk-empty', text: '불러오는 중…' })]),
      el('span', { class: 'tk-count', text: '' }),
      el('button', { type: 'button', class: 'map-btn', text: '현장맵', onclick: openMap }),
    ]);
    main.prepend(bar);
  }
  function startTicker() {
    buildTopbar();
    if (!window.BpMerge) return;
    tickerScan();
    setInterval(tickerScan, 60000);
  }

  // ---- 현장맵 팝업 (사용자 요청 12/12): 버튼을 누르면 화면 위에 크게 뜨고, 닫으면 없어짐(보기 전용) ----
  function openMap() {
    let box = document.getElementById('mapModal');
    if (box) return;
    const close = () => { box.remove(); document.removeEventListener('keydown', onKey); document.body.classList.remove('modal-open'); };
    const onKey = e => { if (e.key === 'Escape') close(); };
    box = el('div', { id: 'mapModal', class: 'map-modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': '현장맵' }, [
      el('div', { class: 'map-panel' }, [
        el('div', { class: 'map-head' }, [
          el('b', { text: '4층 현장맵' }),
          el('span', { class: 'map-sub', text: 'DMS 기준 · 30초마다 새로고침 · 보기 전용' }),
          el('button', { type: 'button', class: 'map-close', text: '닫기 ✕', onclick: close }),
        ]),
        el('iframe', { class: 'map-frame', src: 'map.html?v=' + MAP_V, title: '현장맵' }),
      ]),
    ]);
    box.addEventListener('click', e => { if (e.target === box) close(); });
    document.addEventListener('keydown', onKey);
    document.body.classList.add('modal-open');
    document.body.append(box);
    box.querySelector('.map-close').focus();
  }
  const MAP_V = '1212h';
})();
