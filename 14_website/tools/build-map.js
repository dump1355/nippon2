/* 사이트용 현장맵 만들기: node tools/build-map.js → web/map.html
   - 3D 화면은 02_IWS현장맵/dms-map/map_base.html 을 그대로 쓴다 (주소·토큰 없음).
   - 데이터는 같은 사이트의 /api/map 에서 30초마다 읽는다 (로그인 필요, 서버가 대신 시트를 읽음).
   - 사이트 현장맵은 보기 전용: 위치 지정·묶기는 막아 둔다 (회사 PC 현장맵에서 함). */
const fs = require('fs'), path = require('path');
const base = fs.readFileSync(path.join(__dirname, '..', '..', '02_IWS현장맵', 'dms-map', 'map_base.html'), 'utf8');

function BOOT() {
  var RO = '사이트 현장맵은 보기만 됩니다 · 위치 지정은 회사 PC 현장맵에서 해 주세요';
  function copy() { return JSON.parse(JSON.stringify(last || { manual: {}, merged: {} })); }
  // 묶기를 눌러도 시트에 쓰지 않고, 시트 상태로 되돌린 뒤 안내
  window.__iws3dStore = {
    assign: function () { return Promise.resolve(copy()); },
    merge: function () { setTimeout(function () { window.FieldMap.setStatus(RO, false); }, 50); return Promise.resolve(copy()); }
  };
  function hm(t) { var d = new Date(t); return isNaN(d) ? '' : [d.getHours(), d.getMinutes()].map(function (n) { return String(n).padStart(2, '0'); }).join(':'); }
  var busy = false, last = null;
  function tick() {
    var fm = window.FieldMap;
    if (!fm || !fm.ready) { setTimeout(tick, 700); return; }
    if (busy) return; busy = true;
    fetch('/api/map', { credentials: 'same-origin', headers: { Accept: 'application/json' } })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        if (!j || !j.ok) throw new Error((j && j.error) || 'map');
        last = { manual: j.manual || {}, merged: j.merged || {} };
        fm.setWaiting(j.waiting || [], true);
        fm.update(j.list || [], copy());
        var un = Object.keys(j.unmapped || {});
        var sd = j.stamp ? new Date(String(j.stamp).replace(' ', 'T')) : null, ok = sd && !isNaN(sd);
        var age = ok ? (Date.now() - sd.getTime()) / 60000 : null;
        var now = new Date(), work = now.getDay() !== 0 && now.getHours() >= 7 && now.getHours() <= 20;
        var stale = work && (age == null || age > 45);
        var msg = 'DMS 기준 · ' + (ok ? hm(sd) : '갱신시각 없음') + ' 갱신 · 작업중 ' + (j.list || []).length + '대 · 보기 전용';
        if (stale) msg += ' · 데이터가 오래됨(연동프로그램 확인)';
        if (un.length) msg += ' · 구역 미지정 베이: ' + un.join(', ');
        fm.setStatus(msg, un.length > 0 || stale);
      })
      .catch(function (e) {
        var m = e.message === 'map_not_configured' ? '현장맵 연결 설정이 아직 안 됐습니다 (Cloudflare에 MAP_URL·MAP_TOKEN 필요)' : '현장맵 데이터 연결 오류 (' + e.message + ') · 30초 뒤 다시 시도';
        fm.setStatus(m, true);
      })
      .then(function () { busy = false; });
  }
  // 위치 지정·묶기를 누르면 원래 상태로 되돌리고 안내
  var wrap = function () {
    var fm = window.FieldMap;
    if (!fm || !fm.ready) { setTimeout(wrap, 700); return; }
    fm.assign = function () { fm.setStatus(RO, false); };
  };
  wrap();
  tick(); setInterval(tick, 30000);
}

const cut = base.lastIndexOf('</body>');
const html = base.slice(0, cut) + '<script>(' + BOOT.toString() + ')();</scr' + 'ipt>' + base.slice(cut);
if (/token=|script\.google\.com/.test(html)) throw new Error('주소·토큰이 들어간 것 같습니다');
fs.writeFileSync(path.join(__dirname, '..', 'web', 'map.html'), html);
console.log('만들었습니다: web/map.html (' + html.length + '자)');
