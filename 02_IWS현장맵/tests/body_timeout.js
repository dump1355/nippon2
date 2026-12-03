// 응답 머리글은 왔는데 본문(json)이 끝나지 않는 서버에서도 시간 제한으로 끝나는지 시험 (node tests/body_timeout.js)
const fs = require('fs'), path = require('path');
const dir = path.join(__dirname, '..', 'iws-3d-map');
const els = [];
function el(tag) { return { tag, style: {}, children: [], appendChild(c) { this.children.push(c); }, addEventListener() {}, set textContent(v) { this._t = v; }, get textContent() { return this._t || ''; } }; }
global.window = global;
global.document = { body: Object.assign(el('body'), { textContent: '' }), createElement: (t) => { const e = el(t); els.push(e); return e; }, getElementById: () => null, addEventListener() {}, createTreeWalker() { return { nextNode: () => null }; } };
global.MutationObserver = class { observe() {} };
global.XMLHttpRequest = function () {}; XMLHttpRequest.prototype.open = function () {}; XMLHttpRequest.prototype.setRequestHeader = function () {};
const store = {}; global.localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } };
global.AbortController = class { constructor() { this.signal = { aborted: false }; } abort() { this.signal.aborted = true; } };
// 머리글(200)은 바로 오지만 본문은 영원히 안 끝남
global.fetch = () => Promise.resolve({ ok: true, status: 200, type: 'cors', json: () => new Promise(() => {}), text: () => new Promise(() => {}) });
eval(fs.readFileSync(path.join(dir, 'config.js'), 'utf8'));
eval(fs.readFileSync(path.join(dir, 'inject.js'), 'utf8'));
const realST = setTimeout;
global.setTimeout = (fn, ms) => realST(fn, Math.min(ms, 10));
const guard = realST(() => { console.error('FAIL: 본문에서 멈춤 (시간 제한 안 걸림)'); process.exit(1); }, 2000);
window.__iws3dStore.assign('12가3456', 'B01').then(() => { console.error('FAIL: 본문이 없는데 성공함'); process.exit(1); },
  (e) => { clearTimeout(guard); if (!/시간 초과/.test(e.message)) { console.error('FAIL: 오류 문구 ' + e.message); process.exit(1); } console.log('PASS 본문 시간 제한 (' + e.message + ')'); process.exit(0); });
