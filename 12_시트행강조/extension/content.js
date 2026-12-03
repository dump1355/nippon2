// 구글 시트에서 선택한 셀의 '행'만 강조한다.
// 화면 위에 비치는 띠를 덧씌울 뿐이라 시트 내용·서식·수정 기록은 바뀌지 않고, 내 화면에만 보인다.
// 구글이 시트 화면 구조(.active-cell-border / .grid-container)를 바꾸면 띠가 안 보일 수 있다.
(() => {
  'use strict';
  const COLORS = {            // [바탕, 위아래 선]
    sky: ['#cfe6ff', '#1a73e8'],
    yellow: ['#fff2a8', '#f29900'],
    green: ['#d7f4c8', '#1e8e3e'],
    pink: ['#ffd9e8', '#d81b60'],
  };
  let on = true;

  const band = document.createElement('div');
  band.id = 'gy-row-focus';
  // multiply: 원래 칸 색(노란 칸, F/L 빨간 칸 등)과 글자가 비쳐 보인다. 클릭은 그대로 아래 시트로 간다.
  band.style.cssText = 'position:absolute;left:0;right:12px;display:none;box-sizing:border-box;'
    + 'pointer-events:none;mix-blend-mode:multiply;z-index:5;';

  const clips = new WeakMap();   // 안쪽을 잘라 보여 주는 칸(틀 고정 영역 등)인지 기억
  function isClip(el) {
    let v = clips.get(el);
    if (v === undefined) { v = getComputedStyle(el).overflowY !== 'visible'; clips.set(el, v); }
    return v;
  }

  // 선택 셀 테두리(4조각)에서 지금 화면에 보이는 위·아래 위치를 구한다. 좌우로 밀려 안 보여도 행은 유지.
  function findRow() {
    let grid = null, top = Infinity, bottom = -Infinity;
    for (const el of document.querySelectorAll('.active-cell-border')) {
      const r = el.getBoundingClientRect();
      if (!r.width && !r.height) continue;                 // 숨은 탭의 테두리
      const g = el.closest('.grid-container');
      if (!g || (grid && g !== grid)) continue;
      if (getComputedStyle(el).visibility === 'hidden') continue;
      let t = r.top, b = r.bottom;
      for (let p = el.parentElement; p && p !== g; p = p.parentElement) {
        if (!isClip(p)) continue;
        const c = p.getBoundingClientRect();
        t = Math.max(t, c.top);
        b = Math.min(b, c.bottom);
      }
      if (b <= t) continue;                                // 위아래로 화면 밖
      grid = g;
      top = Math.min(top, t);
      bottom = Math.max(bottom, b);
    }
    return grid && { grid, top, bottom };
  }

  function draw() {
    requestAnimationFrame(draw);   // 먼저 예약: 한 번 오류가 나도 멈추지 않는다. 안 보이는 탭에서는 브라우저가 알아서 쉰다.
    const row = on ? findRow() : null;
    if (row) {
      if (band.parentElement !== row.grid) row.grid.appendChild(band);   // 시트 탭을 바꾸면 따라감
      band.style.top = (row.top - row.grid.getBoundingClientRect().top) + 'px';
      band.style.height = (row.bottom - row.top) + 'px';
      band.style.display = 'block';
    } else {
      band.style.display = 'none';
    }
  }

  function load() {
    chrome.storage.local.get(['on', 'color'], v => {
      on = v.on !== false;
      const [bg, line] = COLORS[v.color] || COLORS.sky;
      band.style.background = bg;
      band.style.borderTop = band.style.borderBottom = '2px solid ' + line;
    });
  }
  chrome.storage.onChanged.addListener(load);
  load();
  draw();
})();
