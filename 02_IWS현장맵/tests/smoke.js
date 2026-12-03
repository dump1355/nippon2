// 크롬 없이 inject.js 를 불러와 보는 간단한 시험 (node tests/smoke.js)
const fs = require('fs'), path = require('path');
const dir = path.join(__dirname, '..', 'iws-3d-map');
const els = [];
function el(tag) { return { tag, style: {}, children: [], appendChild(c) { this.children.push(c); }, addEventListener() {}, set textContent(v) { this._t = v; }, get textContent() { return this._t || ''; } }; }
global.window = global;
global.document = { body: Object.assign(el('body'), { textContent: '' }), createElement: (t) => { const e = el(t); els.push(e); return e; }, getElementById: () => null, addEventListener() {}, createTreeWalker() { return { nextNode: () => null }; } };
global.MutationObserver = class { observe() {} };
global.XMLHttpRequest = function () {}; XMLHttpRequest.prototype.open = function () {}; XMLHttpRequest.prototype.setRequestHeader = function () {};
const store = {}; global.localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } };
// 절대 응답하지 않는 서버 (브라우저처럼 signal 로 취소하면 AbortError)
let calls = 0;
global.AbortController = class { constructor() { this.signal = { aborted: false }; } abort() { this.signal.aborted = true; } };
global.fetch = (u, o) => { calls++; return new Promise((res, rej) => { if (o && o.signal) { const s = o.signal; const t = setInterval(() => { if (s.aborted) { clearInterval(t); const e = new Error('aborted'); e.name = 'AbortError'; rej(e); } }, 1); } }); };
eval(fs.readFileSync(path.join(dir, 'config.js'), 'utf8'));
eval(fs.readFileSync(path.join(dir, 'inject.js'), 'utf8'));
const btn = els.find((e) => e.tag === 'button');
if (!btn || btn._t !== '3D 현장맵 (4F)') { console.error('FAIL: 버튼이 안 만들어짐'); process.exit(1); }
if (typeof window.__iws3dErrors !== 'function') { console.error('FAIL: __iws3dErrors 없음'); process.exit(1); }
if (!window.__iws3dStore) { console.error('FAIL: 시트 저장소 없음'); process.exit(1); }
// 응답 없는 서버에서 assign 이 시간 제한(30초) 후 실패로 끝나는지: 시계를 빠르게 돌려 확인
const realST = setTimeout;
global.setTimeout = (fn, ms) => realST(fn, Math.min(ms, 10));
window.__iws3dStore.assign('12가3456', 'B01').then(() => { console.error('FAIL: 응답 없는데 성공함'); process.exit(1); },
  (e) => { if (!/시간 초과/.test(e.message)) { console.error('FAIL: 오류 문구 ' + e.message); process.exit(1); } console.log('PASS 불러오기·버튼·시간 제한 (' + e.message + ')'); process.exit(0); });
