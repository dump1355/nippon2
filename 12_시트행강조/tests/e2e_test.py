# 실제 크롬(Playwright Chromium)에 확장을 올리고, 로그인 없이 보기 전용으로 열리는 시트에서 확인한다.
# 시트는 읽기만 한다(셀 선택·스크롤·탭 전환).  실행: python e2e_test.py <시트주소> [화면캡처 폴더]
import hashlib, sys, tempfile, pathlib
from playwright.sync_api import sync_playwright

url = sys.argv[1]
shots = pathlib.Path(sys.argv[2] if len(sys.argv) > 2 else tempfile.mkdtemp())
shots.mkdir(parents=True, exist_ok=True)
ext = str(pathlib.Path(__file__).resolve().parent.parent / 'extension')
ext_id = ''.join('abcdefghijklmnop'[int(c, 16)] for c in hashlib.sha256(ext.encode('utf-16-le')).hexdigest()[:32])

STATE = """() => {
  const b = document.getElementById('gy-row-focus');
  const vis = [...document.querySelectorAll('.active-cell-border')].map(e => e.getBoundingClientRect()).filter(r => r.width || r.height);
  const r = b && b.getBoundingClientRect();
  return { cell: document.querySelector('#t-name-box')?.value,
    band: b && b.style.display !== 'none' ? [Math.round(r.top), Math.round(r.bottom), Math.round(r.width)] : null,
    border: vis.length ? [Math.round(Math.min(...vis.map(v => v.top))), Math.round(Math.max(...vis.map(v => v.bottom)))] : null,
    bg: b?.style.background, count: document.querySelectorAll('#gy-row-focus').length,
    hit: b && r.height ? document.elementFromPoint(700, (r.top + r.bottom) / 2)?.id !== 'gy-row-focus' : null };
}"""
fails = []
def check(name, ok, info):
    print(('통과 ' if ok else '실패 ') + name, info)
    if not ok: fails.append(name)

with sync_playwright() as p:
    ctx = p.chromium.launch_persistent_context(tempfile.mkdtemp(), channel='chromium', headless=True,
        viewport={'width': 1600, 'height': 900}, locale='ko-KR',
        args=[f'--disable-extensions-except={ext}', f'--load-extension={ext}'])
    page = ctx.new_page()
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.goto(url); page.wait_for_selector('.grid-container canvas', timeout=60000); page.wait_for_timeout(4000)
    def st(wait=700):
        page.wait_for_timeout(wait); return page.evaluate(STATE)
    def goto_cell(a):
        box = page.locator('#t-name-box'); box.click(); box.fill(a); box.press('Enter'); return st()
    def scroll(axis, v):
        page.evaluate(f"document.querySelector('.native-scrollbar-{axis}').scroll{'Top' if axis == 'y' else 'Left'} = {v}"); return st(1200)
    def same(s): return bool(s['band'] and s['border'] and abs(s['band'][0] - s['border'][0]) <= 1 and abs(s['band'][1] - s['border'][1]) <= 1)

    page.mouse.click(500, 700); s = st(); check('칸 클릭하면 그 행에 띠', same(s) and s['band'][2] > 1500, s)
    page.screenshot(path=str(shots / '1_선택.png'))
    first = s['band']
    page.mouse.click(900, 760); s = st(); check('다른 칸 클릭하면 따라감', same(s) and s['band'] != first, s)
    check('띠가 클릭을 가로채지 않음', s['hit'] is True, s['hit'])
    page.keyboard.press('ArrowDown'); n = st(); check('방향키로 이동', same(n) and n['band'][0] > s['band'][0], n)
    s = scroll('x', 1500); check('좌우로 밀어도 행 유지', s['band'] == n['band'], s)
    page.screenshot(path=str(shots / '2_가로스크롤.png'))
    scroll('x', 0)
    s = scroll('y', 3000); check('행이 화면 밖이면 띠 숨김', s['band'] is None, s)
    s = scroll('y', 0); check('되돌아오면 다시 표시', same(s), s)
    # 합친 칸·숨긴 행이 있으면 이름 상자 값이 다를 수 있어 테두리와 띠의 위치만 비교한다.
    s = goto_cell('E3'); check('위쪽 틀 고정 행', same(s), s)
    s = goto_cell('A14'); check('왼쪽 틀 고정 열', same(s), s)
    s = goto_cell('B200'); check('먼 행으로 이동', same(s), s)

    tabs = page.locator('.docs-sheet-tab-name')
    if tabs.count() > 1:
        tabs.nth(1).click(); page.wait_for_timeout(3000)
        page.mouse.click(500, 700); s = st(); check('다른 탭에서도 표시(띠 1개)', same(s) and s['count'] == 1, s)
        page.screenshot(path=str(shots / '2b_다른탭.png'))
        tabs.nth(0).click(); s = st(3000); check('첫 탭으로 돌아와도 표시(띠 1개)', same(s) and s['count'] == 1, s)

    pop = ctx.new_page(); pop.goto(f'chrome-extension://{ext_id}/popup.html')
    pop.select_option('#color', 'yellow'); page.bring_to_front(); s = st(); check('색 바꾸기 바로 반영', s['bg'] == 'rgb(255, 242, 168)', s['bg'])
    page.screenshot(path=str(shots / '3_노랑.png'))
    pop.bring_to_front(); pop.uncheck('#on'); page.bring_to_front(); s = st(); check('끄기', s['band'] is None, s)
    pop.bring_to_front(); pop.check('#on'); pop.select_option('#color', 'sky'); page.bring_to_front(); s = st(); check('다시 켜기', same(s), s)
    page.reload(); page.wait_for_selector('.grid-container canvas', timeout=60000); page.wait_for_timeout(4000)
    page.mouse.click(500, 700); s = st(); check('새로고침 뒤에도 동작', same(s), s)
    page.screenshot(path=str(shots / '4_새로고침후.png'))
    mine = [e for e in errors if 'gy-row' in e or 'content.js' in e]
    check('확장 오류 없음', not mine, mine)
    ctx.close()

print('결과:', '모두 통과' if not fails else f'실패 {len(fails)}건 {fails}', '/ 캡처:', shots)
sys.exit(1 if fails else 0)
