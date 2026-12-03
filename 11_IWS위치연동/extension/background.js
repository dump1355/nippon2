/* SA 통합 입고리스트 웹 앱으로 보냅니다. 주소·토큰은 config.js (설정만들기.ps1 이 만듦). */
try { importScripts('config.js'); } catch (e) {}

chrome.runtime.onMessage.addListener(function (msg, sender, reply) {
  if (!msg || msg.type !== 'iwslink-upload') return;
  if (!sender.tab || String(sender.url || '').indexOf('https://iws.bmw.co.kr/') !== 0) return;
  upload(msg).then(reply, function (e) { reply({ ok: false, error: String(e && e.message || e) }); });
  return true;
});

async function upload(msg) {
  const C = self.IWSLINK_CONFIG;
  if (!C || !C.url || !C.token) return { ok: false, error: '설정 파일 없음 (설정만들기.ps1 실행)' };
  const r = await fetch(C.url, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ token: C.token, action: 'iws_upload', rows: msg.rows, partial: msg.partial === true })
  });
  if (!r.ok) return { ok: false, error: 'HTTP ' + r.status };
  return await r.json();
}

/* 3.1.0 (12/03): IWS 탭 1시간마다 새로고침(최소화된 전용 창에서도 로그인 유지) + 탭 자동 폐기 방지 */
function iwsKeep() {
  chrome.tabs.query({ url: 'https://iws.bmw.co.kr/*' }, function (tabs) {
    (tabs || []).forEach(function (t) { try { chrome.tabs.update(t.id, { autoDiscardable: false }); } catch (e) {} });
  });
}
chrome.runtime.onInstalled.addListener(function () { chrome.alarms.create('iws-reload', { periodInMinutes: 60 }); iwsKeep(); });
chrome.runtime.onStartup.addListener(function () { chrome.alarms.create('iws-reload', { periodInMinutes: 60 }); iwsKeep(); });
chrome.alarms.onAlarm.addListener(function (a) {
  if (a.name !== 'iws-reload') return;
  chrome.tabs.query({ url: 'https://iws.bmw.co.kr/*' }, function (tabs) {
    (tabs || []).forEach(function (t) { try { chrome.tabs.update(t.id, { autoDiscardable: false }); chrome.tabs.reload(t.id); } catch (e) {} });
  });
});
