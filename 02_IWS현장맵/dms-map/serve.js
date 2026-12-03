/* 현장맵 주소 서버: node serve.js
   회사 PC 크롬에서 http://이_PC주소:8765 로 열면 현장맵_DMS.html 이 나온다.
   - 파일은 열 때마다 새로 읽으므로, build.js 로 다시 만들면 바로 반영된다.
   - 현장맵 파일에는 '현장맵 전용 토큰'만 들어 있다(보기·위치 지정만 가능). */
const fs = require('fs'), path = require('path');
const FILE = path.join(__dirname, '현장맵_DMS.html');
require('http').createServer((q, s) => {
  if (q.url !== '/' && !q.url.startsWith('/?') && q.url !== '/index.html') { s.statusCode = 404; s.end('not found'); return; }
  try {
    s.setHeader('content-type', 'text/html;charset=utf-8');
    s.setHeader('cache-control', 'no-store');
    s.end(fs.readFileSync(FILE));
  } catch (e) { s.statusCode = 500; s.end('현장맵 파일이 없습니다. build.js 를 먼저 실행하세요.'); }
}).listen(8765, '0.0.0.0', () => console.log('현장맵 서버 시작: 포트 8765'));
