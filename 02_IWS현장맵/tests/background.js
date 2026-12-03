// 맵을 닫아도 IWS·시트 반영이 되는지, IWS 탭이 둘이면 한 탭만 반영하는지 시험 (node tests/background.js)
const fs = require('fs'), path = require('path'), vm = require('vm');
const dir = path.join(__dirname, '..', 'iws-3d-map');
const src = fs.readFileSync(path.join(dir, 'config.js'), 'utf8') + '\n' + fs.readFileSync(path.join(dir, 'inject.js'), 'utf8');
const store = {};   // 같은 크롬 = 탭끼리 localStorage 공유
const localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } };
const log = [];
let now = 1e12;
function makeTab(name) {
  const timers = [];
  const els = [];
  function el(tag) { return { tag, style: {}, children: [], appendChild(c) { this.children.push(c); }, addEventListener() {}, set textContent(v) { this._t = v; }, get textContent() { return this._t || ''; } }; }
  function json(o) { return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(o), text: () => Promise.resolve(JSON.stringify(o)) }); }
  const fetch = (u, o) => {
    u = String(u);
    if (u.includes('/timeclockings')) return json({ data: [{ carNumber: '12가3456', memberName: '홍길동', roId: 'RO1', workbayId: 1, startDatetime: '2026-11-13 09:00:00' }] });
    if (u.includes('/enters')) return json({ data: [] });
    if (u.includes('/workbays?')) return json({ data: [{ id: 1, floorType: '4F', workbayCode: '4F-W1-B03' }] });
    if (u.includes('/jobs/carstocks')) return json({ data: [{ carNumber: '12가3456', roId: 'RO1', id: 'J1', workProcess: '01', workDetailProcess: '01', mainWorker: '' }] });
    if (u.includes('/ros/update')) { log.push(name + ' IWS ' + o.body); return json({ success: 1 }); }
    if (u.includes('script.google.com')) {
      const a = /action=(\w+)/.exec(u); if (a && a[1] === 'work') log.push(name + ' 시트 work');
      return json({ ok: true, manual: {}, merged: {} });
    }
    return json({});
  };
  const win = {
    localStorage, fetch, AbortController: class { constructor() { this.signal = {}; } abort() {} },
    setTimeout: (fn, ms) => { timers.push({ fn, at: now + ms, rep: 0 }); return timers.length; },
    setInterval: (fn, ms) => { timers.push({ fn, at: now + ms, rep: ms }); return timers.length; },
    clearTimeout() {}, clearInterval() {}, addEventListener() {}, console, Promise, JSON, Math, Date: class extends Date { constructor(...a) { a.length ? super(...a) : super(now); } static now() { return now; } },
    XMLHttpRequest: Object.assign(function () {}, { prototype: { open() {}, setRequestHeader() {} } }),
    MutationObserver: class { observe() {} },
    document: null,
  };
  win.window = win;
  win.document = { body: el('body'), createElement: (t) => { const e = el(t); els.push(e); return e; }, getElementById: () => null, addEventListener() {}, createTreeWalker() { return { nextNode: () => null }; } };
  vm.createContext(win);
  vm.runInContext(src, win);
  // IWS 화면이 스스로 요청을 보내면 agencyId·헤더를 배움
  win.fetch('https://iws-api.bmw.co.kr/api/jobs/carstocks?agencyId=73', { headers: { Authorization: 'x' } });
  return { name, win, timers, btn: els.find((e) => e.tag === 'button') };
}
async function runUntil(tabs, t) {
  while (true) {
    let next = null, tab = null;
    tabs.forEach((tb) => tb.timers.forEach((x) => { if (x.at <= t && (!next || x.at < next.at)) { next = x; tab = tb; } }));
    if (!next) break;
    now = next.at;
    if (next.rep) next.at += next.rep; else tab.timers.splice(tab.timers.indexOf(next), 1);
    next.fn();
    for (let i = 0; i < 20; i++) await Promise.resolve();
    await new Promise((r) => setImmediate(r));
  }
  now = t;
}
(async () => {
  const A = makeTab('A'), B = makeTab('B');
  await runUntil([A, B], now + 70000);
  const iwsA = log.filter((l) => l.startsWith('A IWS')).length, iwsB = log.filter((l) => l.startsWith('B IWS')).length;
  const shA = log.filter((l) => l === 'A 시트 work').length, shB = log.filter((l) => l === 'B 시트 work').length;
  console.log(log.join('\n'));
  if (iwsA + iwsB === 0) { console.error('FAIL: 맵을 닫았는데 IWS 반영이 없음'); process.exit(1); }
  if (shA + shB !== 1) { console.error('FAIL: 시트 작업자 반영이 ' + (shA + shB) + '번 (1번이어야 함)'); process.exit(1); }
  if (iwsA && iwsB) { console.error('FAIL: 두 탭이 모두 IWS에 씀'); process.exit(1); }
  const who = iwsA ? A : B;
  if (!/IWS·시트 반영 중/.test(who.btn.title || '')) { console.error('FAIL: 버튼 상태 표시 없음: ' + who.btn.title); process.exit(1); }
  console.log('PASS 맵 닫힌 상태 반영 ' + (iwsA + iwsB) + '건, 한 탭(' + who.name + ')만 반영 · 버튼: ' + who.btn.title);
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
