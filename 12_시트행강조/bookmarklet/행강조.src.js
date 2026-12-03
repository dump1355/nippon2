/* 즐겨찾기 버튼(북마클릿) 원본. extension\content.js 의 행 찾기와 같고, 누를 때마다 켜기/끄기만 한다.
   고친 뒤 `node build.js` 를 돌리면 설치 안내 페이지가 다시 만들어진다.
   한 줄로 합치므로: 줄 주석(//) 금지, 문장 끝에 세미콜론 필수, 샵·퍼센트 문자 금지(색은 rgb). */
(() => {
  if (window.gyRowOff) { window.gyRowOff(); return; }
  if (!document.querySelector('.grid-container')) { alert('구글 시트 화면에서 눌러 주세요.'); return; }
  const band = document.createElement('div');
  band.id = 'gy-row-focus-bm';
  band.style.cssText = 'position:absolute;left:0;right:12px;display:none;box-sizing:border-box;pointer-events:none;mix-blend-mode:multiply;z-index:5;background:rgb(207,230,255);border-top:2px solid rgb(26,115,232);border-bottom:2px solid rgb(26,115,232);';
  const clips = new WeakMap();
  const isClip = el => {
    let v = clips.get(el);
    if (v === undefined) { v = getComputedStyle(el).overflowY !== 'visible'; clips.set(el, v); }
    return v;
  };
  const findRow = () => {
    let grid = null, top = Infinity, bottom = -Infinity;
    for (const el of document.querySelectorAll('.active-cell-border')) {
      const r = el.getBoundingClientRect();
      if (!r.width && !r.height) continue;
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
      if (b <= t) continue;
      grid = g;
      top = Math.min(top, t);
      bottom = Math.max(bottom, b);
    }
    return grid && { grid, top, bottom };
  };
  let frame = 0;
  const draw = () => {
    frame = requestAnimationFrame(draw);
    const row = findRow();
    if (!row) { band.style.display = 'none'; return; }
    if (band.parentElement !== row.grid) row.grid.appendChild(band);
    band.style.top = (row.top - row.grid.getBoundingClientRect().top) + 'px';
    band.style.height = (row.bottom - row.top) + 'px';
    band.style.display = 'block';
  };
  window.gyRowOff = () => { cancelAnimationFrame(frame); band.remove(); delete window.gyRowOff; };
  draw();
})();
