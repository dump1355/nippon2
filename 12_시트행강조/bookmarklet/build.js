// 행강조.src.js → 즐겨찾기용 한 줄 코드(행강조_코드.txt)와 설치 안내 페이지(행강조_설치안내.html)를 만든다.
const fs = require('fs');
const path = require('path');
const dir = __dirname;
const body = fs.readFileSync(path.join(dir, '행강조.src.js'), 'utf8')
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .split(/\r?\n/).map(s => s.trim()).filter(Boolean).join(' ');
if (/[#%]/.test(body)) throw new Error('샵/퍼센트 문자가 있으면 즐겨찾기 주소가 깨질 수 있음');
new Function(body);                       // 한 줄로 합친 뒤에도 문법이 맞는지 확인
const code = 'javascript:' + body;
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
fs.writeFileSync(path.join(dir, '행강조_코드.txt'), code, 'utf8');
fs.writeFileSync(path.join(dir, '행강조_설치안내.html'), `<!doctype html>
<html lang="ko"><head><meta charset="utf-8"><title>시트 행 강조 버튼 만들기</title>
<style>
  body { max-width: 640px; margin: 32px auto; padding: 0 16px; font: 16px/1.7 "Malgun Gothic", sans-serif; color: #202124; }
  h1 { font-size: 22px; } h2 { font-size: 17px; margin-top: 28px; }
  .drag { display: inline-block; padding: 12px 26px; border-radius: 8px; background: #1a73e8; color: #fff; font-weight: bold; text-decoration: none; cursor: grab; }
  button { font: inherit; padding: 8px 18px; cursor: pointer; }
  textarea { width: 100%; height: 60px; font: 11px monospace; color: #666; }
  kbd { border: 1px solid #aaa; border-radius: 4px; padding: 0 6px; }
</style></head><body>
<h1>시트 행 강조 버튼 만들기 (설치 프로그램 없음, PC마다 한 번)</h1>
<h2>방법 1. 끌어다 놓기</h2>
<ol>
  <li><kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>B</kbd> 를 눌러 즐겨찾기(북마크) 막대를 보이게 합니다.</li>
  <li>아래 파란 버튼을 마우스로 잡아 그 막대에 놓습니다.</li>
</ol>
<p><a class="drag" href="${esc(code)}">행 강조</a></p>
<h2>방법 2. 끌어다 놓기가 안 될 때</h2>
<ol>
  <li><button id="copy">코드 복사</button> <span id="done"></span></li>
  <li>즐겨찾기 막대의 빈 곳을 오른쪽 클릭 → <b>페이지 추가</b></li>
  <li>이름: <b>행 강조</b> / URL: 칸을 비우고 <kbd>Ctrl</kbd>+<kbd>V</kbd> → 저장</li>
</ol>
<textarea id="code" readonly>${esc(code)}</textarea>
<h2>쓰기</h2>
<ul>
  <li>구글 시트를 연 뒤 <b>행 강조</b> 버튼을 누르면 켜지고, 다시 누르면 꺼집니다.</li>
  <li>시트를 새로고침하거나 새로 열면 다시 한 번 누릅니다. 시트 안에서 탭을 바꿀 때는 안 눌러도 됩니다.</li>
  <li>내 화면에만 보이며 시트 내용은 바뀌지 않습니다. 휴대폰에서는 쓸 수 없습니다.</li>
</ul>
<script>
  document.getElementById('copy').onclick = () => {
    const t = document.getElementById('code');
    t.select();
    document.getElementById('done').textContent = document.execCommand('copy') ? '복사했습니다' : '아래 글을 Ctrl+C 로 복사하세요';
  };
</script>
</body></html>
`, 'utf8');
console.log('만들었음, 코드 길이', code.length);
