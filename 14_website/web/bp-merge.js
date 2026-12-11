// 계양B/P 작업현황: '작업완료 + 인보이스'가 끝날 때까지는 판금·도장·IR·Car Stock에 보이고,
// 둘 다 끝난 차는 사이트의 '완료' 메뉴로 모음 (사용자 요청 12/11). 시트는 바꾸지 않고 화면에서만 합침.
// 입력: /api/tab 응답 { frozen, widths, rows, st, styles, merges }. Car Stock통합 탭이 기준(10/1 이후 전체 차).
(function (root) {
  'use strict';

  const norm = s => String(s == null ? '' : s).replace(/\s+/g, '');
  const INV = /인보이스\s*\d/;
  // 부서 탭 칸 이름 → Car Stock통합 칸 이름
  const ALIAS = {
    '체류일': '체류일수', '입고일시': '입고(차량접수)일시', '출고': '출고일', '현재위치': '차량위치',
    '진행현황(입력)': '작업진행현황', '상세(입력)': '작업상세진행현황', '차종': '바디코드', '컬러': '컬러코드',
  };
  const WORKER = { '판금': '판금작업자', '도장': '도장작업자' };

  function table(d) {
    const H = Math.max(0, (d.frozen || 1) - 1);
    const head = (d.rows[H] || []).map(norm);
    return { H, head, col: name => head.indexOf(norm(name)) };
  }
  function clone(d) {
    return Object.assign({}, d, { rows: d.rows.slice(), st: d.st.slice(), styles: d.styles.slice(), merges: d.merges.slice() });
  }
  function csInfo(cs) {
    const t = table(cs);
    const c = { ro: t.col('RO번호'), plate: t.col('차량번호'), done: t.col('작업완료'), inv: t.col('가정산'), work: t.col('작업내용') };
    const body = [];
    for (let r = t.H + 1; r < cs.rows.length; r++) if (String(cs.rows[r][c.plate] || '').trim()) body.push(r);
    const isDone = r => String(cs.rows[r][c.done]).toUpperCase() === 'TRUE' && INV.test(String(cs.rows[r][c.inv] || ''));
    return { t, c, body, isDone };
  }
  const keyOf = (ro, plate) => String(ro || '').trim() || 'P:' + norm(plate);

  // Car Stock통합: 둘 다 끝난 차는 뺌
  function activeOnly(cs) {
    const x = csInfo(cs);
    const d = clone(cs);
    const drop = new Set(x.body.filter(x.isDone));
    const keep = d.rows.map((_, i) => !drop.has(i));
    d.rows = d.rows.filter((_, i) => keep[i]);
    d.st = d.st.filter((_, i) => keep[i]);
    d.merges = d.merges.filter(m => m[0] < d.frozen);
    markToday(d, table(d));
    d.siteNote = '작업완료와 인보이스가 모두 끝난 ' + drop.size + '대는 \'완료\' 메뉴로 옮겨 보여 줍니다.';
    return d;
  }

  // 부서 탭(판금·도장·IR): 시트 탭 줄 + Car Stock에서 그 부서 작업이 있는데 아직 안 끝난 차를 덧붙임
  function augmentDept(tab, cs, dept) {
    const x = csInfo(cs);
    const t = table(tab);
    const d = clone(tab);
    const tRo = t.col('RO번호'), tPlate = t.col('차량번호');
    const csByKey = new Map(x.body.map(r => [keyOf(cs.rows[r][x.c.ro], cs.rows[r][x.c.plate]), r]));
    // 시트 탭에 있지만 Car Stock에서 이미 둘 다 끝난 차는 뺌
    const keep = d.rows.map((row, i) => {
      if (i <= t.H) return true;
      const r = csByKey.get(keyOf(tRo >= 0 ? row[tRo] : '', tPlate >= 0 ? row[tPlate] : ''));
      return !(r != null && x.isDone(r));
    });
    const removed = keep.filter(k => !k).length;
    d.rows = d.rows.filter((_, i) => keep[i]);
    d.st = d.st.filter((_, i) => keep[i]);
    d.merges = d.merges.filter(m => m[0] <= t.H);
    const have = new Set(d.rows.slice(t.H + 1).map(row => keyOf(tRo >= 0 ? row[tRo] : '', tPlate >= 0 ? row[tPlate] : '')));
    const tag = new RegExp('\\[' + dept + '\\]');
    const wk = WORKER[dept] ? x.t.col(WORKER[dept]) : -1;
    const add = x.body.filter(r => {
      if (x.isDone(r)) return false;
      const row = cs.rows[r];
      if (have.has(keyOf(row[x.c.ro], row[x.c.plate]))) return false;
      return tag.test(String(row[x.c.work] || '')) || (wk >= 0 && String(row[wk] || '').trim() !== '');
    });
    // 덧붙일 줄: 부서 탭 칸 이름대로 Car Stock 값을 옮김
    const map = t.head.map(h => {
      if (h === norm('작업자 (입력)') && WORKER[dept]) return x.t.col(WORKER[dept]);
      const i = x.t.col(h);
      if (i >= 0) return i;
      return ALIAS[h] ? x.t.col(ALIAS[h]) : -1;
    });
    const plain = d.styles.length;
    d.styles.push(['#ffffff', '#000000', '0', 10, 'left']);
    add.forEach(r => {
      d.rows.push(map.map(i => (i >= 0 ? cs.rows[r][i] : '')));
      d.st.push(map.map(() => plain));
    });
    recount(d, t);
    markToday(d, t);
    const bits = [];
    if (add.length) bits.push(dept + ' 탭에 없지만 인보이스까지 안 끝난 ' + dept + ' 작업 차 ' + add.length + '대를 Car Stock통합에서 덧붙였습니다(맨 아래).');
    if (removed) bits.push('작업완료·인보이스가 끝난 ' + removed + '대는 \'완료\' 메뉴로 옮겼습니다.');
    d.siteNote = bits.join(' ');
    d.added = add.length;
    return d;
  }

  // 위 숫자(전체·30일 넘음·오늘 출고·작업자 미입력·F/L)를 합친 목록 기준으로 다시 셈 (사용자 요청 12/11)
  // 시트와 같은 규칙: 체류일 > 30, 출고(일)에 오늘 MM-DD, 작업자 (입력) 빈칸, F/L 칸에 글자. 작업중·대기·SP 배정 등은 시트 값 그대로.
  function recount(d, t, today) {
    const now = today || new Date();
    const mmdd = String(now.getMonth() + 1).padStart(2, '0') + '-' + String(now.getDate()).padStart(2, '0');
    const c = n => t.head.indexOf(norm(n));
    const plate = c('차량번호');
    const body = d.rows.slice(t.H + 1).filter(r => String(r[plate] || '').trim());
    const outCol = c('출고일') >= 0 ? c('출고일') : c('출고');
    const count = (i, f) => (i < 0 ? null : body.filter(r => f(String(r[i] == null ? '' : r[i]).trim())).length);
    const nums = [
      [/^전체\s*\d+대/, '전체 ' + body.length + '대'],
      [/^30일 넘음\s*\d+대/, count(c('체류일'), v => +v > 30)],
      [/^오늘 출고\s*\d+대/, count(outCol, v => v.includes(mmdd))],
      [/^작업자 미입력\s*\d+대/, count(c('작업자 (입력)'), v => !v)],
      [/^F\/L\s*\d+대/, count(c('F/L'), v => !!v)],
    ];
    for (let r = 0; r < t.H; r++) {
      d.rows[r] = d.rows[r].map(v => {
        const s = String(v == null ? '' : v);
        for (const [re, val] of nums) {
          if (val == null || !re.test(s)) continue;
          if (typeof val === 'string') return s.replace(re, val);
          return s.replace(re, m => m.replace(/\d+대$/, val + '대'));
        }
        return v;
      });
    }
  }

  // 금일입고 (사용자 요청 12/11: 부서 탭에도 SA처럼 '금일입고'): 입고일시가 오늘인 줄 번호를 d.today에 두고
  // 위 숫자 줄('전체 N대'가 있는 줄)의 '오늘 출고' 뒤 빈칸에 '금일입고 N대'를 넣음
  function isToday(v, now) {
    const mm = String(now.getMonth() + 1).padStart(2, '0'), dd = String(now.getDate()).padStart(2, '0');
    const m = /^(?:(\d{4})-)?(\d{1,2})[-/.](\d{1,2})(?!\d)/.exec(String(v == null ? '' : v).trim());
    return !!m && (!m[1] || +m[1] === now.getFullYear()) && String(m[2]).padStart(2, '0') === mm && String(m[3]).padStart(2, '0') === dd;
  }
  function markToday(d, t, today) {
    const now = today || new Date();
    const c = n => t.head.indexOf(norm(n));
    const inCol = c('입고일시') >= 0 ? c('입고일시') : c('입고(차량접수)일시');
    const plate = c('차량번호');
    d.today = new Set();
    if (inCol < 0) return d.today;
    for (let r = t.H + 1; r < d.rows.length; r++) {
      if (String(d.rows[r][plate] || '').trim() && isToday(d.rows[r][inCol], now)) d.today.add(r);
    }
    const label = '금일입고 ' + d.today.size + '대';
    for (let r = 0; r < t.H; r++) {
      const row = d.rows[r];
      if (!row.some(v => /^전체\s*\d+대/.test(String(v)))) continue;
      const have = row.findIndex(v => /^금일입고\s*\d+대/.test(String(v)));
      if (have >= 0) { d.rows[r] = row.slice(); d.rows[r][have] = label; break; }
      const covered = i => d.merges.some(m => r >= m[0] && r < m[0] + m[2] && i >= m[1] && i < m[1] + m[3]);
      let last = -1;
      row.forEach((v, i) => { if (/\d+대$/.test(String(v))) last = i; });
      for (let i = last + 1; i < row.length; i++) {
        if (String(row[i] == null ? '' : row[i]).trim() === '' && !covered(i)) { d.rows[r] = row.slice(); d.rows[r][i] = label; break; }
      }
      break;
    }
    return d.today;
  }

  // '완료' 메뉴: Car Stock통합에서 작업완료 + 인보이스 둘 다 끝난 차, 인보이스 최근 순
  function invoiceKey(s) {
    const m = /인보이스\s*(\d{1,2})\/(\d{1,2})\s*(\d{1,2}):(\d{2})/.exec(String(s || ''));
    if (!m) return 0;
    const now = new Date();
    let mon = +m[1];
    const yearShift = mon > now.getMonth() + 2 ? -1 : 0; // 1월에 보는 12월 인보이스
    return (now.getFullYear() + yearShift) * 1e8 + mon * 1e6 + (+m[2]) * 1e4 + (+m[3]) * 100 + (+m[4]);
  }
  function doneTab(cs) {
    const x = csInfo(cs);
    const done = x.body.filter(x.isDone).sort((a, b) => invoiceKey(cs.rows[b][x.c.inv]) - invoiceKey(cs.rows[a][x.c.inv]));
    const ncol = cs.widths.length;
    const plain = ['#ffffff', '#000000', '0', 10, 'left'];
    const headSt = cs.st[x.t.H].map(i => cs.styles[i]);
    const styles = headSt.concat([plain]);
    const p = styles.length - 1;
    return {
      ok: true, book: 'bp', tab: '완료', fetchedAt: cs.fetchedAt, frozen: 1, widths: cs.widths, merges: [],
      rows: [cs.rows[x.t.H].slice()].concat(done.map(r => cs.rows[r].slice())),
      st: [headSt.map((_, i) => i)].concat(done.map(() => new Array(ncol).fill(p))),
      styles,
      siteNote: '작업완료와 인보이스가 모두 끝난 차 ' + done.length + '대 (Car Stock통합 기준, 인보이스 최근 순).',
    };
  }

  root.BpMerge = { activeOnly, augmentDept, doneTab, invoiceKey, recount, markToday, isToday };
})(typeof window !== 'undefined' ? window : globalThis);
