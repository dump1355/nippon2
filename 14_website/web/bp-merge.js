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
    const isDone = r => String(cs.rows[r][c.done]).toUpperCase() === 'TRUE' && /가정산\s*\d/.test(String(cs.rows[r][c.inv] || '')) && INV.test(String(cs.rows[r][c.inv] || '')); // 완료 = 작업완료 + 가정산 + 인보이스 (사용자 규칙)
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
    d.siteNote = '작업완료·가정산·인보이스가 모두 끝난 ' + drop.size + '대는 \'완료\' 메뉴로 옮겨 보여 줍니다.';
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


  // 작업내용 글을 항목으로 나눔 (괄호 안 쉼표는 안 나눔). 화면의 항목 누르기와 같은 규칙
  function splitItems(text) {
    const out = [];
    let cur = '', depth = 0;
    for (const ch of String(text || '')) {
      if ('([{'.includes(ch)) depth++;
      else if (')]}'.includes(ch)) depth = Math.max(0, depth - 1);
      if (depth === 0 && (ch === ',' || ch === '/' || ch === '\n')) { out.push([cur, ch]); cur = ''; continue; }
      cur += ch;
    }
    out.push([cur, '']);
    return out;
  }
  const itemNames = text => splitItems(text).map(([x]) => x.trim()).filter(x => x && x !== '-');
  // '[판금] … [도장] … [IR] …' 중 한 부서 부분만
  function deptPart(v, dept) {
    if (!/\[(판금|도장|IR)\]/.test(v)) return v;
    const out = [];
    let cur = '';
    String(v).split(/(\[(?:판금|도장|IR)\])/).forEach(part => {
      const m = /^\[(판금|도장|IR)\]$/.exec(part);
      if (m) cur = m[1]; else if (cur === dept && part.trim()) out.push(part.trim());
    });
    return out.join(' / ');
  }
  // 도장 탭 작업내용 항목별 단계(1 하도, 2 상도, 3 광택, 4 완료) → 차 하나의 요약 (사용자 요청 12/11)
  const MARK = '작업내용 표시 (입력)';
  function paintMarkSummary(marks, names) {
    const n = [0, 0, 0, 0];
    names.forEach(nm => { const v = +marks[nm] || 0; if (v >= 1 && v <= 4) n[v - 1]++; });
    return { n, total: names.length, marked: n.reduce((a, b) => a + b, 0) };
  }

  // ---- 공정 흐름 (사용자 설명 12/11) ----
  // 입고·RO → 상담완료 → 판금·IR 견적·탈착 → 도장(하도·상도·광택) → 판금 조립·진단 → (사고정비 있으면) IR 사고정비 → 세차 → SA 출고·가정산·인보이스
  // 예외: 단순 교환은 판금 견적·탈착 없이 도장부터, 도장 중에 IR 사고정비가 같이 돌 수 있음.
  // 재료: Car Stock통합(작업내용 [판금][도장][IR], 작업진행현황·상세 = DMS 마지막 작업, 작업완료 = 세차방, 가정산·인보이스),
  //       DMS작업현황(RO별 판금·도장·IR 작업중/작업완료), 도장 탭 작업상태(하지작업중·광택대기 등).
  const STEPS = ['견적·탈착', '도장', '조립·진단', '사고정비', '세차', '출고·정산'];
  function flowOne(x) {
    const P = x.dms.판금 || '', A = x.dms.도장 || '', I = x.dms.IR || '';
    const lastD = x.last.dept, lastOn = /작업\s*중/.test(x.last.state), lastDone = /완료/.test(x.last.state);
    const needPanel = x.need.판금, needPaint = x.need.도장, needIR = x.need.IR;
    const ps = x.paintState || '';
    const both = x.gajung && x.invoice;
    let idx, label, also = [];
    const paintOn = (x.pm && x.pm.n && (x.pm.n[0] + x.pm.n[1] + x.pm.n[2]) > 0) || A === '작업중' || /하지|하도|도장중|상도|광택/.test(ps) && !/광택완료/.test(ps) || (lastD === '도장' && lastOn);
    // 도장 안 순서: 하도(하지) → 상도(도장중) → 광택 (도장 탭 작업상태 기준, 사용자 요청 12/11)
    const sub = /하지|하도/.test(ps) ? 0 : /도장중|상도/.test(ps) ? 1 : /광택/.test(ps) && !/광택완료/.test(ps) ? 2 : -1;
    const SUB = ['하도', '상도', '광택'];
    const pm = x.pm && x.pm.marked ? x.pm : null; // 항목별 단계가 하나라도 눌려 있으면 그걸 우선
    const pmActive = pm && (pm.n[0] + pm.n[1] + pm.n[2]) > 0;
    const pmAllDone = pm && pm.total > 0 && pm.n[3] === pm.total;
    // 도장 탭에 하도·상도·광택이 적혀 있으면 그 값을 믿음(사람이 적은 값). 없으면 DMS 기준
    const paintDone = !needPaint || pmAllDone || /광택완료/.test(ps) || !pmActive && sub < 0 && (A === '작업완료' || (lastD === '도장' && lastDone)
      || (!paintOn && (lastD === '판금' || lastD === '사고정비') && A === '작업완료'));
    if (x.washed) { idx = 5; label = both ? '완료' : !x.gajung ? '출고·가정산 대기' : '인보이스 대기'; if (both) idx = 6; }
    else if (!paintDone) {
      if (paintOn) {
        idx = 1; label = sub >= 0 ? SUB[sub] + (/대기/.test(ps) ? ' 대기' : '') : '도장';
        if (pmActive) label = SUB.concat('완료').map((nm, i) => (pm.n[i] ? nm + ' ' + pm.n[i] : '')).filter(Boolean).join(' · ');
        if (I === '작업중') also.push(3);
        if (P === '작업중') also.push(0);
      } else if (P === '작업중' || I === '작업중' || (lastOn && (lastD === '판금' || lastD === '사고정비'))) {
        idx = 0; label = '견적·탈착';
      } else if (P === '작업완료' || I === '작업완료' || !needPanel) {
        idx = 1; label = ps && /대기/.test(ps) ? ps : '도장 대기';
      } else { idx = 0; label = '작업 대기'; }
    } else if (needPaint) {
      // 도장이 끝난 뒤: 판금 조립·진단 → IR 사고정비 → 세차
      if (lastD === '판금' && lastOn) { idx = 2; label = '조립·진단'; }
      else if ((lastD === '사고정비' || lastD === 'IR') && lastOn) { idx = 3; label = '사고정비'; }
      else if (lastD === '판금' && lastDone) { idx = needIR ? 3 : 4; label = needIR ? '사고정비 대기' : '세차 대기'; }
      else if (lastD === '사고정비' || lastD === 'IR') { idx = 4; label = '세차 대기'; }
      else if (needPanel) { idx = 2; label = '조립 대기'; }
      else if (needIR) { idx = 3; label = '사고정비 대기'; }
      else { idx = 4; label = '세차 대기'; }
    } else {
      // 도장 없는 차(판금만·IR만)
      if (lastOn) { idx = lastD === '판금' ? 2 : 3; label = lastD === '판금' ? '판금 작업' : '사고정비'; }
      else if (lastDone || P === '작업완료' || I === '작업완료') { idx = 4; label = '세차 대기'; }
      else { idx = 0; label = '작업 대기'; }
    }
    const need = [needPanel || needIR, needPaint, needPanel, needIR, true, true];
    const steps = STEPS.map((name, i) => ({ name, st: !need[i] ? 'skip' : i < idx ? 'done' : i === idx || also.includes(i) ? 'now' : 'wait' }));
    if (label === '완료') steps.forEach(st => { if (st.st !== 'skip') st.st = 'done'; });
    // 도장 안 하도·상도·광택 점: 도장이 끝났으면 모두 끝남, 도장 중이면 지금 단계까지
    const paintSteps = !needPaint ? null : pmActive ? SUB.map((name, i) => ({ name, st: pm.n[i] ? 'now' : pm.n.slice(i + 1).some(Boolean) && !pm.n.slice(0, i + 1).some(Boolean) ? 'done' : 'wait' })) : SUB.map((name, i) => ({ name, st: steps[1].st === 'done' ? 'done' : steps[1].st !== 'now' || !paintOn ? 'wait' : sub < 0 ? 'wait' : i < sub ? 'done' : i === sub ? (/대기/.test(ps) ? 'wait' : 'now') : 'wait' }));
    return { label, idx, steps, paintSteps };
  }
  function flowMap(cs, dms, paint) {
    const x = csInfo(cs);
    const col = n => x.t.col(n);
    const cWork = x.c.work, cDept = col('작업진행현황'), cState = col('작업상세진행현황');
    const byRo = new Map();
    if (dms && dms.rows) {
      const t = table(dms), ro = t.col('RO번호'), cols = { 판금: t.col('판금'), 도장: t.col('도장'), IR: t.col('IR') };
      if (ro >= 0) for (let r = t.H + 1; r < dms.rows.length; r++) {
        const k = String(dms.rows[r][ro] || '').trim();
        if (k) byRo.set(k, { 판금: cols.판금 >= 0 ? String(dms.rows[r][cols.판금]).trim() : '', 도장: cols.도장 >= 0 ? String(dms.rows[r][cols.도장]).trim() : '', IR: cols.IR >= 0 ? String(dms.rows[r][cols.IR]).trim() : '' });
      }
    }
    const paintBy = new Map(), paintText = new Map();
    if (paint && paint.rows) {
      const t = table(paint), ro = t.col('RO번호'), st = t.col('작업상태 (입력)'), w1 = t.col('작업내용'), w2 = t.col('작업내용2 (입력)');
      if (ro >= 0) for (let r = t.H + 1; r < paint.rows.length; r++) {
        const k = String(paint.rows[r][ro] || '').trim();
        if (st >= 0) paintBy.set(k, String(paint.rows[r][st] || '').trim());
        paintText.set(k, [w1 >= 0 ? deptPart(paint.rows[r][w1] || '', '도장') : '', w2 >= 0 ? paint.rows[r][w2] || '' : '']);
      }
    }
    const pvals = (paint && paint.inputVals) || {};
    const out = new Map();
    x.body.forEach(r => {
      const row = cs.rows[r];
      const ro = String(row[x.c.ro] || '').trim();
      const work = String(row[cWork] || '');
      const tags = { 판금: /\[판금\]/.test(work), 도장: /\[도장\]/.test(work), IR: /\[IR\]/.test(work) };
      const dm = byRo.get(ro) || {};
      if (!tags.판금 && !tags.도장 && !tags.IR) { tags.판금 = !!dm.판금 && dm.판금 !== '-'; tags.도장 = !!dm.도장 && dm.도장 !== '-'; tags.IR = !!dm.IR && dm.IR !== '-'; if (!tags.판금 && !tags.도장 && !tags.IR) tags.도장 = true; }
      const inv = String(row[x.c.inv] || '');
      const k2 = keyOf(ro, row[x.c.plate]);
      let pm = null;
      const mv = pvals[k2] && pvals[k2][MARK];
      if (mv) {
        let marks = {};
        try { marks = JSON.parse(mv.v) || {}; } catch (e) { /* 무시 */ }
        const txts = paintText.get(ro) || [deptPart(work, '도장'), (pvals[k2]['작업내용2 (입력)'] || {}).v || ''];
        if (!paintText.has(ro) && pvals[k2]['작업내용2 (입력)']) txts[1] = pvals[k2]['작업내용2 (입력)'].v;
        pm = paintMarkSummary(marks, itemNames(txts[0]).concat(itemNames(txts[1])));
      }
      out.set(k2, flowOne({
        need: tags, dms: dm, paintState: paintBy.get(ro) || '', pm,
        last: { dept: cDept >= 0 ? String(row[cDept] || '').trim() : '', state: cState >= 0 ? String(row[cState] || '').trim() : '' },
        washed: String(row[x.c.done]).toUpperCase() === 'TRUE', gajung: /가정산\s*\d/.test(inv), invoice: INV.test(inv),
      }));
    });
    return out;
  }
  // 목록에 '공정' 칸을 차량번호 바로 오른쪽에 끼워 넣음 (d.flow: 줄 번호 → 흐름)
  function addFlowCol(d, fm) {
    const t = table(d);
    const ro = t.col('RO번호'), pl = t.col('차량번호');
    if (pl < 0) return d;
    const at = pl <= 1 ? pl + 1 : 0; // 차량번호가 앞쪽이면 그 옆, 아니면 맨 앞 (좁은 화면에서도 보이게)
    const out = Object.assign({}, d, { rows: d.rows.map(r => { const a = r.slice(); a.splice(at, 0, ''); return a; }),
      st: d.st.map(r => { const a = r.slice(); a.splice(at, 0, r[pl]); return a; }),
      widths: d.widths.slice(), merges: d.merges.map(m => (m[1] >= at ? [m[0], m[1] + 1, m[2], m[3]] : m[1] + m[3] > at ? [m[0], m[1], m[2], m[3] + 1] : m)), flow: new Map() });
    out.widths.splice(at, 0, 130);
    out.rows[t.H][at] = '공정';
    for (let r = t.H + 1; r < out.rows.length; r++) {
      const f = fm.get(keyOf(ro >= 0 ? out.rows[r][ro >= at ? ro + 1 : ro] : '', out.rows[r][pl]));
      if (!f) continue;
      out.rows[r][at] = f.label;
      out.flow.set(r, f);
    }
    if (d.today) out.today = d.today;
    return out;
  }

  // 판금·도장·IR·Car Stock통합: 세차까지 끝난 차(출고·가정산·인보이스 대기)는 안 보임 (사용자 요청 12/11) → '출고·정산 대기' 메뉴로
  function hideWashed(d) {
    if (!d.flow) return d;
    const t = table(d);
    const keep = d.rows.map((_, i) => i <= t.H || !(d.flow.get(i) && d.flow.get(i).idx >= 5));
    const gone = keep.filter(k => !k).length;
    if (!gone) return d;
    const map = new Map();
    let n = 0;
    keep.forEach((k, i) => { if (k) map.set(i, n++); });
    const out = Object.assign({}, d, { rows: d.rows.filter((_, i) => keep[i]), st: d.st.filter((_, i) => keep[i]), flow: new Map() });
    d.flow.forEach((f, i) => { if (map.has(i)) out.flow.set(map.get(i), f); });
    recount(out, t);
    markToday(out, t);
    // Car Stock통합 위 '전체' 카드(이름 칸 아래 줄이 숫자)도 목록 대수로
    const pc = t.col('차량번호');
    const body = out.rows.slice(t.H + 1).filter(r => String(r[pc] || '').trim()).length;
    for (let r = 0; r + 1 < t.H; r++) {
      const c = out.rows[r].findIndex(v => /^전체\s*\(/.test(String(v || '')));
      if (c >= 0 && /^\d+대$/.test(String(out.rows[r + 1][c] || '').trim())) { out.rows[r + 1] = out.rows[r + 1].slice(); out.rows[r + 1][c] = body + '대'; }
    }
    out.siteNote = (d.siteNote ? d.siteNote + ' ' : '') + '세차까지 끝난 ' + gone + '대(출고·가정산·인보이스 대기)는 \'출고·정산 대기\' 메뉴로 옮겼습니다.';
    return out;
  }

  // '출고·정산 대기' 메뉴: 세차(작업완료)는 끝났고 가정산·인보이스가 남은 차. 입력: 공정 칸을 넣은 Car Stock통합
  function washedTab(d) {
    const t = table(d);
    const rows = [], st = [], flow = new Map();
    rows.push(d.rows[t.H].slice()); st.push(d.st[t.H].slice());
    for (let r = t.H + 1; r < d.rows.length; r++) {
      const f = d.flow && d.flow.get(r);
      if (!f || f.idx < 5) continue;
      flow.set(rows.length, f); rows.push(d.rows[r]); st.push(d.st[r]);
    }
    return { ok: true, book: 'bp', tab: '출고·정산 대기', fetchedAt: d.fetchedAt, frozen: 1, widths: d.widths, merges: [], rows, st, styles: d.styles, flow,
      siteNote: '세차(작업완료)는 끝났고 SA 출고·가정산·인보이스가 남은 차 ' + (rows.length - 1) + '대 (Car Stock통합 기준). 가정산·인보이스까지 끝나면 \'완료\' 메뉴로 갑니다.' };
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
      siteNote: '작업완료·가정산·인보이스가 모두 끝난 차 ' + done.length + '대 (Car Stock통합 기준, 인보이스 최근 순).',
    };
  }

  root.BpMerge = { activeOnly, augmentDept, doneTab, invoiceKey, recount, markToday, isToday, splitItems, deptPart, paintMarkSummary, flowOne, flowMap, addFlowCol, hideWashed, washedTab, STEPS };
})(typeof window !== 'undefined' ? window : globalThis);
