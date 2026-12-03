// capture.js 를 가짜 IWS 응답으로 돌려 보는 시험.  실행: node capture_test.js
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const code = fs.readFileSync(path.join(__dirname, '..', 'extension', 'capture.js'), 'utf8');
const store = {}, calls = [], timers = [], listeners = [];
let sent = null, failTc = false, reply = null; const puts = []; let putStatus = 200;
const wb = [{ id: 'W1', workbayCode: '4F-W1-B07', floorType: '4F' }, { id: 'W2', workbayCode: '3F-W3-M44', floorType: '3F' }];
const cars = [
  { id: 101, roId: 'RO1', mainWorker: '신수민', carNumber: '11가 1111', bodyCode: 'G30', modelCode: '5A', colorCode: '300', parkingId: '73-6F-P1' },
  { roId: 'RO2', carNumber: '22나2222', bodyCode: 'F60', colorCode: 'B47', parkingId: '73-3F-W3', workbayId: 'W2' }
];
const tc = { '4F': [{ roId: 'RO1', carNumber: '11가1111', workbayId: 'W1', memberName: '홍길동', floorType: '4F', startDatetime: '2026-11-30 09:00' },
  { roId: 'RO1', carNumber: '11가1111', workbayId: null, memberName: '김철수', floorType: '4F', startDatetime: '2026-11-30 10:00' }], '3F': [] };
function fakeFetch(url, opt) {
  calls.push({ url, method: opt.method });
  if (opt.method === 'PUT') { puts.push({ url, body: JSON.parse(opt.body) }); return Promise.resolve({ ok: putStatus < 300, status: putStatus }); }
  const u = new URL(url); let data;
  if (u.pathname === '/api/jobs/carstocks') data = cars;
  else if (u.pathname === '/api/workbays') data = wb;
  else if (u.pathname === '/api/workbays/timeclockings') { if (failTc) return Promise.resolve({ ok: false, status: 500 }); data = tc[u.searchParams.get('floorType')]; }
  else throw new Error('예상 밖 요청 ' + u.pathname);
  return Promise.resolve({ ok: true, json: () => Promise.resolve({ data }) });
}
function XHR() {} XHR.prototype.open = function () {}; XHR.prototype.setRequestHeader = function () {};
const win = { fetch: fakeFetch, addEventListener: (t, f) => t === 'message' && listeners.push(f), postMessage: m => { if (m.type === 'iwslink-upload') { sent = m; setImmediate(() => listeners.forEach(f => f({ source: win, origin: 'o', data: { type: 'iwslink-result', id: m.id, res: Object.assign({ ok: true, n: m.rows.length }, reply) } }))); } } };
const ctx = { window: win, XMLHttpRequest: XHR, location: { origin: 'o' }, document: { body: null }, localStorage: { getItem: k => store[k] || null, setItem: (k, v) => { store[k] = v; }, removeItem: k => delete store[k] },
  AbortController, setTimeout: (f, ms) => { timers.push({ f, ms }); return timers.length; }, clearTimeout() {}, setInterval: () => 0, URL, console };
vm.createContext(ctx); vm.runInContext(code, ctx);
const flush = () => new Promise(r => setTimeout(r, 50));
(async () => {
  const x = new XHR(); x.open('GET', 'https://iws-api.bmw.co.kr/api/workbays?agencyId=73'); x.setRequestHeader('Authorization', 'test');
  const first = timers.find(t => t.ms === 20000).f;
  first(); await flush();
  assert(sent, '보낸 것이 없음');
  const by = Object.fromEntries(sent.rows.map(r => [r.ro, r]));
  assert.deepStrictEqual(JSON.parse(JSON.stringify(by.RO1)), { ro: 'RO1', plate: '11가1111', body: 'G30', model: '5A', color: '300', park: '6F-P1', work: '4F B07 홍길동, 4F 김철수', worker: '신수민', contents: '', jobs: 1 });
  assert.strictEqual(by.RO2.park, '3F-W3-M44'); assert.strictEqual(by.RO2.work, '');
  assert(calls.every(c => c.method === 'GET'), 'GET 이 아닌 요청');
  console.log('ok 줄 만들기 · 모든 IWS 요청이 GET');
  sent = null; first(); await flush(); assert.strictEqual(sent, null); console.log('ok 3분 안에는 다시 읽지 않음');
  const st = JSON.parse(store['iwslink.state']); st.readAt = 0; store['iwslink.state'] = JSON.stringify(st);
  first(); await flush(); assert.strictEqual(sent, null); console.log('ok 바뀐 것이 없으면 보내지 않음');
  st.readAt = 0; st.hash = ''; store['iwslink.state'] = JSON.stringify(st); failTc = true;
  first(); await flush(); assert.strictEqual(sent, null); console.log('ok 작업 기록을 못 읽으면 보내지 않음');
  failTc = false; store['iwslink.lock'] = JSON.stringify({ id: 'other', t: Date.now() }); st.readAt = 0; store['iwslink.state'] = JSON.stringify(st);
  first(); await flush(); assert.strictEqual(sent, null); console.log('ok 다른 탭이 맡고 있으면 쉼');
  delete store['iwslink.lock'];
  const again = async tasks => { reply = { tasks }; st.readAt = 0; st.hash = ''; store['iwslink.state'] = JSON.stringify(st); puts.length = 0; first(); await flush(); await flush(); };
  await again([{ ro: 'RO1', plate: '11가1111', from: '신수민', to: '홍길동' }]);
  assert.deepStrictEqual(puts, [{ url: 'https://iws-api.bmw.co.kr/api/ros/update', body: { mainWorker: '홍길동', id: 'RO1', jobId: 101 } }]);
  console.log('ok 작업 목록대로 주작업자 한 칸만 저장');
  await again([{ ro: 'RO1', plate: '11가1111', from: '다른값', to: '홍길동' }, { ro: 'RO9', plate: '11가1111', from: '', to: '홍길동' }, { ro: 'RO2', plate: '22나2222', from: '', to: 'abc' }]);
  assert.strictEqual(puts.length, 0);
  await again([{ ro: 'RO1', plate: '99하9999', from: '신수민', to: '홍길동' }, { ro: 'RO2', from: '', to: '홍길동' }]);
  assert.strictEqual(puts.length, 0); console.log('ok 그 사이 값이 바뀌었거나 없는 RO·이상한 값은 저장 안 함');
  putStatus = 401; cars[1].mainWorker = '';
  await again([{ ro: 'RO1', plate: '11가1111', from: '신수민', to: '홍길동' }, { ro: 'RO2', plate: '22나2222', from: '', to: '김철수' }]);
  assert.strictEqual(puts.length, 1); console.log('ok 로그인 만료면 이번 회차 중단');
  putStatus = 200;
  const again2 = async res => { reply = res; st.readAt = 0; st.hash = ''; store['iwslink.state'] = JSON.stringify(st); puts.length = 0; first(); await flush(); await flush(); await flush(); };
  await again2({ tasks: [{ ro: 'RO1', plate: '11가1111', from: '신수민', to: '홍길동' }], contentTasks: [{ ro: 'RO1', plate: '11가1111', from: '', to: '전범퍼 교환 / 번호판 교환' }] });
  assert.deepStrictEqual(puts.map(p => p.body), [{ mainWorker: '홍길동', id: 'RO1', jobId: 101 }, { workContents: '전범퍼 교환 / 번호판 교환', id: 'RO1', jobId: 101 }]);
  console.log('ok 작업자·작업내용을 한 칸씩 저장');
  await again2({ contentTasks: [{ ro: 'RO1', plate: '11가1111', from: '사람글', to: '새 글' }, { ro: 'RO2', plate: '22나2222', from: '', to: '가'.repeat(51) }] });
  assert.strictEqual(puts.length, 0);
  await again2({ contentTasks: [{ ro: 'RO2', plate: '22나2222', from: '', to: '줄\n바꿈' }, { ro: 'RO1', plate: '99하9999', from: '', to: '새 글' }] });
  assert.strictEqual(puts.length, 0); console.log('ok 값이 바뀐 차·긴 글·줄바꿈·다른 차량번호는 저장 안 함');
  assert(calls.every(c => c.method === 'GET' || (c.method === 'PUT' && c.url === 'https://iws-api.bmw.co.kr/api/ros/update')));
  console.log('\n통과');
})().catch(e => { console.error(e); process.exit(1); });
