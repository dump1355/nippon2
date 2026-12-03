/* DMS 기준 현장맵 만들기: node build.js  →  현장맵_DMS.html 생성
   - 3D 화면(MAP_HTML)은 iws-3d-map\inject.js 에서 그대로 꺼내 쓴다 (extract.js → map_base.html)
   - 데이터는 인보이스 웹앱(action=map)에서 30초마다 읽는다. 주소·토큰은 06 config.json 에서 가져와 파일에 넣는다.
   - 결과 파일에는 주소·토큰이 들어 있으므로 회사 밖으로 보내지 말 것. */
const fs = require('fs'), path = require('path');
require('child_process').execFileSync(process.execPath, [path.join(__dirname, 'extract.js')]);
const base = fs.readFileSync(path.join(__dirname, 'map_base.html'), 'utf8');
const cfg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', '06_가정산갱신', 'config.json'), 'utf8'));
/* 현장맵 전용 토큰(map_token.txt)을 쓴다. 06 config.json 의 token(시트 쓰기 권한)은 이 파일에 넣지 않는다. */
const mapToken = fs.readFileSync(path.join(__dirname, 'map_token.txt'), 'utf8').trim();
if (!cfg.web_app_url || !mapToken) throw new Error('06 config.json 에 web_app_url 이 없거나 map_token.txt 가 비었습니다');

function BOOT(U, T) {
  function call(p) {
    var qs = 'token=' + encodeURIComponent(T);
    Object.keys(p).forEach(function (k) { qs += '&' + k + '=' + encodeURIComponent(p[k]); });
    var ac = (typeof AbortController !== 'undefined') ? new AbortController() : null;
    var t = ac ? setTimeout(function () { ac.abort(); }, 30000) : null;
    return fetch(U + '?' + qs, ac ? { signal: ac.signal } : {})
      .then(function (r) { return r.json(); })
      .then(function (j) { clearTimeout(t); return j; }, function (e) { clearTimeout(t); throw e; });
  }
  function st(j) { if (!j || !j.ok) throw new Error('sheet'); return { manual: j.manual || {}, merged: j.merged || {} }; }
  window.__iws3dStore = {
    assign: function (plate, code) { return call({ action: 'assign', plate: plate, code: code || '' }).then(st); },
    merge: function (pair, on) { return call({ action: 'merge', pair: pair, on: on ? '1' : '0' }).then(st); }
  };
  function hm(t) { var d = new Date(t); return isNaN(d) ? '' : [d.getHours(), d.getMinutes()].map(function (n) { return String(n).padStart(2, '0'); }).join(':'); }
  var busy = false;
  function tick() {
    var fm = window.FieldMap;
    if (!fm || !fm.ready) { setTimeout(tick, 700); return; }
    if (busy) return; busy = true;
    call({ action: 'map' }).then(function (j) {
      if (!j || !j.ok) throw new Error((j && j.error) || 'map');
      fm.setWaiting(j.waiting || [], true);   /* 작업내용 글(작업자·부품 움직임 연출에 필요) + 작업대기목록 */
      fm.update(j.list || [], st(j));
      var un = Object.keys(j.unmapped || {});
      /* j.at 은 시트를 읽은 시각일 뿐이라, 프로그램이 멈춰도 항상 최신으로 보인다 → 시트에 기록된 DMS 갱신시각(stamp)으로 표시 */
      var sd = j.stamp ? new Date(String(j.stamp).replace(' ', 'T')) : null, ok = sd && !isNaN(sd);
      var age = ok ? (Date.now() - sd.getTime()) / 60000 : null;
      var now = new Date(), work = now.getDay() !== 0 && now.getHours() >= 7 && now.getHours() <= 20;
      var stale = work && (age == null || age > 45);
      var msg = 'DMS 기준 · ' + (ok ? hm(sd) : '갱신시각 없음') + ' 갱신 · 작업중 ' + (j.list || []).length + '대';
      if (stale) msg += ' · 데이터가 오래됨(연동프로그램 확인)';
      if (un.length) msg += ' · 구역 미지정 베이: ' + un.join(', ');
      fm.setStatus(msg, un.length > 0 || stale);
    }).catch(function (e) { fm.setStatus('시트 연결 오류 (' + e.message + ') · 30초 뒤 다시 시도', true); })
      .then(function () { busy = false; });
  }
  tick(); setInterval(tick, 30000);
}

const boot = '(' + BOOT.toString() + ')(' + JSON.stringify(cfg.web_app_url) + ',' + JSON.stringify(mapToken) + ');';
const cut = base.lastIndexOf('</body>');
const html = base.slice(0, cut) + '<script>' + boot + '</scr' + 'ipt>' + base.slice(cut);
fs.writeFileSync(path.join(__dirname, '현장맵_DMS.html'), html);
console.log('만들었습니다: 현장맵_DMS.html (' + html.length + '자)');
