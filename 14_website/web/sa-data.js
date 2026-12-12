// SA 통합 입고리스트 '통합목록' 실제 데이터 → 화면 모양으로 바꾸기
// 입력: /api/sa-list 응답 { updated, cols:[머리글…], rows:[[값…]…] }  (시트에 보이는 글자 그대로)
// 칸은 머리글 이름으로 찾는다. 시트 칸 순서가 바뀌어도 이름만 같으면 그대로 동작.
(function (root) {
  'use strict';

  const CHECK_COLS = ['F/L', 'XEV', 'Recall', '작업완료'];
  const ZONES = ['금일입고', '작업중', '선마감', '세차·출고대기'];
  const ZONE_PAGE = { 'sa-today': '금일입고', 'sa-work': '작업중', 'sa-seon': '선마감', 'sa-out': '세차·출고대기' };
  const ZONE_COLOR = { '금일입고': '#1D4ED8', '작업중': '#C2410C', '선마감': '#7C3AED', '세차·출고대기': '#166534' };
  // 목록에서 보이는 칸 (나머지는 차량 상세와 엑셀 내려받기에 다 들어감)
  const LIST_COLS = ['구역', '차량번호', 'RO번호', '담당SA', '모델/컬러', '입고일시', '출고예정', '숙박일', '작업완료', 'BP 진행', '지금 작업(DMS)', '보험사1'];
  const TITLES = {
    'sa-home': ['현황판', '구역별 대수와 오래 머문 차'],
    'sa-list': ['통합목록', '입고 중인 전체 차량'],
    'sa-today': ['금일입고', '오늘 들어온 차'],
    'sa-work': ['작업중', '판금·도장·IR 작업 중인 차'],
    'sa-seon': ['선마감', '선마감 처리한 차'],
    'sa-out': ['세차·출고대기', '작업이 끝나 세차·출고를 기다리는 차'],
    'sa-person': ['담당SA별', '담당 SA마다 구역별 대수'],
  };
  const CAR_GROUPS = [
    ['차·일정', ['구역', 'RO번호', 'RO상태(DMS)', '담당SA', '모델/컬러', '차종코드', '컬러코드', '차량위치', '작업위치', '입고일시', '출고예정', '숙박일', 'F/L', 'XEV', 'Recall', '작업완료']],
    ['보험', ['지불구분', '보험사1', '보험사2', '접수번호', '면책금']],
    ['전달사항', ['고객합의·전달사항', '판금 전달사항', '도장 전달사항', 'IR 전달사항', '작업내용', '일반/리콜 관련 작업내용']],
    ['B/P 진행', ['판금작업자', '도장작업자', 'BP 진행', '지금 작업(DMS)', '도장 상태', '테크니션', '갱신', '가정산·인보이스']],
  ];

  const norm = s => String(s == null ? '' : s).replace(/\s+/g, '');
  const num = v => { const n = parseFloat(String(v).replace(/[^\d.\-]/g, '')); return isNaN(n) ? 0 : n; };

  // 체크박스 TRUE/FALSE → ✔ / 빈칸
  function clean(data) {
    const cols = data.cols.map(String);
    const checks = CHECK_COLS.map(c => cols.indexOf(c)).filter(i => i >= 0);
    const rows = data.rows.map(r => {
      const x = cols.map((_, i) => String(r[i] == null ? '' : r[i]));
      checks.forEach(i => { const v = x[i].toUpperCase(); if (v === 'TRUE') x[i] = '✔'; else if (v === 'FALSE') x[i] = ''; });
      return x;
    });
    return { cols, rows, updated: data.updated || '' };
  }

  function pick(d, rows, names) {
    const idx = names.map(n => d.cols.indexOf(n)).filter(i => i >= 0);
    return { cols: idx.map(i => d.cols[i]), rows: rows.map(r => idx.map(i => r[i])) };
  }

  function listPage(id, d, rows, extra) {
    const v = pick(d, rows, LIST_COLS);
    return Object.assign({
      id, title: TITLES[id][0], desc: TITLES[id][1], tableTitle: TITLES[id][0] + ' 차량',
      cols: v.cols, rows: v.rows, full: { cols: d.cols, rows }, plateCol: v.cols.indexOf('차량번호'),
      cards: [],
    }, extra || {});
  }

  function zoneCounts(d, rows) {
    const z = d.cols.indexOf('구역');
    const c = {};
    ZONES.forEach(n => { c[n] = 0; });
    rows.forEach(r => { const k = z < 0 ? '' : r[z]; c[k] = (c[k] || 0) + 1; });
    return c;
  }

  function staySorted(d, rows) {
    const s = d.cols.indexOf('숙박일');
    return s < 0 ? rows.slice() : rows.slice().sort((a, b) => num(b[s]) - num(a[s]));
  }

  function build(id, data) {
    if (!TITLES[id]) return null;
    const d = clean(data);
    const all = d.rows;
    const zc = zoneCounts(d, all);
    const z = d.cols.indexOf('구역');
    const done = d.cols.indexOf('작업완료');
    const stay = d.cols.indexOf('숙박일');

    if (id === 'sa-home') {
      const top = staySorted(d, all).slice(0, 20);
      return listPage(id, d, top, {
        tableTitle: '오래 머문 차 (숙박일 많은 순 20대)',
        cards: [['전체', all.length + '대'], ['금일입고', zc['금일입고'] + '대'], ['작업중', zc['작업중'] + '대'], ['세차·출고대기', zc['세차·출고대기'] + '대']],
        bars: { title: '구역별 대수', items: ZONES.map(n => [n, zc[n] || 0, null, ZONE_COLOR[n]]) },
      });
    }
    if (id === 'sa-list') {
      const long = stay < 0 ? 0 : all.filter(r => num(r[stay]) >= 14).length;
      const fin = done < 0 ? 0 : all.filter(r => r[done] === '✔').length;
      return listPage(id, d, all, { cards: [['전체', all.length + '대'], ['작업완료 체크', fin + '대'], ['14일 이상', long + '대'], ['작업중', zc['작업중'] + '대']] });
    }
    if (ZONE_PAGE[id]) {
      const zone = ZONE_PAGE[id];
      const rows = z < 0 ? [] : staySorted(d, all.filter(r => r[z] === zone));
      const long = stay < 0 ? 0 : rows.filter(r => num(r[stay]) >= 7).length;
      return listPage(id, d, rows, { cards: [[zone, rows.length + '대'], ['7일 이상', long + '대'], ['전체 중', all.length ? Math.round(rows.length / all.length * 100) + '%' : '-']] });
    }
    if (id === 'sa-person') {
      const sa = d.cols.indexOf('담당SA');
      const m = new Map();
      all.forEach(r => {
        const k = (sa < 0 ? '' : r[sa]) || '(미지정)';
        if (!m.has(k)) m.set(k, { all: 0 });
        const o = m.get(k); o.all++; const zz = z < 0 ? '' : r[z]; o[zz] = (o[zz] || 0) + 1;
      });
      const rows = [...m.entries()].sort((a, b) => b[1].all - a[1].all)
        .map(([k, o]) => [k, String(o.all)].concat(ZONES.map(n => String(o[n] || 0))));
      return {
        id, title: TITLES[id][0], desc: TITLES[id][1], tableTitle: '담당SA별 대수',
        cols: ['담당SA', '전체'].concat(ZONES), rows, plateCol: -1,
        cards: [['담당SA', m.size + '명'], ['전체', all.length + '대']],
      };
    }
    return null;
  }

  function counts(data) {
    const d = clean(data);
    const zc = zoneCounts(d, d.rows);
    const out = { 'sa-list': d.rows.length };
    Object.keys(ZONE_PAGE).forEach(id => { out[id] = zc[ZONE_PAGE[id]] || 0; });
    return out;
  }

  // 차량 상세: 차량번호(띄어쓰기 무시)로 찾아 묶음별 [칸, 값]
  function car(plate, data) {
    const d = clean(data);
    const p = d.cols.indexOf('차량번호');
    if (p < 0) return null;
    const r = d.rows.find(x => norm(x[p]) === norm(plate));
    if (!r) return null;
    const used = new Set(['차량번호']);
    const val = n => r[d.cols.indexOf(n)];
    const groups = CAR_GROUPS.map(([name, names]) => {
      const pairs = names.filter(n => d.cols.includes(n)).map(n => { used.add(n); return [n, val(n)]; });
      return [name, pairs];
    }).filter(g => g[1].length);
    const rest = d.cols.filter(n => !used.has(n)).map(n => [n, val(n)]);
    if (rest.length) groups.push(['그 밖', rest]);
    return { plate: r[p], real: true, zone: val('구역') || '', stay: val('숙박일') || '', groups };
  }

  const api = { build, counts, car, TITLES, LIST_COLS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.SaData = api;
})(typeof window !== 'undefined' ? window : globalThis);
