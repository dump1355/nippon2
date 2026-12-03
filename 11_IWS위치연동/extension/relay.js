/* capture.js(IWS 화면 안) ↔ background.js(시트로 보내기) 사이를 잇기만 합니다. */
window.addEventListener('message', function (ev) {
  if (ev.source !== window || ev.origin !== location.origin) return;
  var d = ev.data;
  if (!d || d.type !== 'iwslink-upload' || !Array.isArray(d.rows)) return;
  function back(res) { window.postMessage({ type: 'iwslink-result', id: d.id, res: res }, location.origin); }
  try {
    chrome.runtime.sendMessage({ type: 'iwslink-upload', rows: d.rows, partial: d.partial === true }, function (res) {
      var err = chrome.runtime.lastError;
      back(err ? { ok: false, error: err.message } : res);
    });
  } catch (e) {
    back({ ok: false, error: '확장 프로그램이 새로 설치됨 · F5를 눌러 주세요' });
  }
});
