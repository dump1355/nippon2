# 즐겨찾기 버튼 코드를 실제 시트(로그인 없이 열리는 것)에서 확인한다. 시트는 읽기만 한다.
# 실행: python bookmarklet_test.py <시트주소> [화면캡처 폴더]
import sys, tempfile, pathlib
from playwright.sync_api import sync_playwright

url = sys.argv[1]
shots = pathlib.Path(sys.argv[2] if len(sys.argv) > 2 else tempfile.mkdtemp()); shots.mkdir(parents=True, exist_ok=True)
base = pathlib.Path(__file__).resolve().parent.parent / 'bookmarklet'
code = (base / '행강조_코드.txt').read_text(encoding='utf-8')
body = code[len('javascript:'):]
STATE = """() => { const all=document.querySelectorAll('#gy-row-focus-bm'); const b=all[0];
 const r = b && b.style.display !== 'none' ? b.getBoundingClientRect() : null;
 const v=[...document.querySelectorAll('.active-cell-border')].map(e=>e.getBoundingClientRect()).filter(a=>a.width||a.height);
 return { count: all.length, on: typeof window.gyRowOff === 'function', band: r && [Math.round(r.top), Math.round(r.bottom), Math.round(r.width)],
   border: v.length ? [Math.round(Math.min(...v.map(a=>a.top))), Math.round(Math.max(...v.map(a=>a.bottom)))] : null }; }"""
fails = []
def check(name, ok, info=''):
    print(('통과 ' if ok else '실패 ') + name, info)
    if not ok: fails.append(name)

with sync_playwright() as p:
    ctx = p.chromium.launch_persistent_context(tempfile.mkdtemp(), channel='chromium', headless=True,
        viewport={'width': 1600, 'height': 900}, locale='ko-KR', args=['--disable-extensions'])
    page = ctx.new_page(); errors = []; dialogs = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    def on_dialog(d): dialogs.append(d.message); d.accept()
    page.on('dialog', on_dialog)
    resp = page.goto(url); page.wait_for_selector('.grid-container canvas', timeout=60000); page.wait_for_timeout(5000)
    csp = ' / '.join(v for k, v in resp.all_headers().items() if k.startswith('content-security-policy'))
    print('참고: 시트 보안정책', 'trusted-types' in csp and 'Trusted Types 있음' or 'Trusted Types 없음')
    def st(w=800): page.wait_for_timeout(w); return page.evaluate(STATE)
    def same(s): return bool(s['band'] and s['border'] and abs(s['band'][0]-s['border'][0]) <= 1 and abs(s['band'][1]-s['border'][1]) <= 1)
    def press(): page.evaluate(body)          # 즐겨찾기 버튼을 누른 것과 같은 코드 실행
    page.mouse.click(500, 700); page.wait_for_timeout(500)
    press(); s = st(); check('누르면 켜짐', same(s) and s['count'] == 1 and s['band'][2] > 1500, s)
    page.screenshot(path=str(shots / 'bm_1_켜짐.png'))
    page.mouse.click(900, 760); s = st(); check('다른 칸을 따라감', same(s), s)
    page.keyboard.press('ArrowDown'); s = st(); check('방향키', same(s), s)
    page.evaluate("document.querySelector('.native-scrollbar-y').scrollTop = 3000"); s = st(1200); check('화면 밖이면 숨김', s['band'] is None and s['on'], s)
    page.evaluate("document.querySelector('.native-scrollbar-y').scrollTop = 0"); s = st(1200); check('돌아오면 표시', same(s), s)
    tabs = page.locator('.docs-sheet-tab-name')
    if tabs.count() > 1:
        tabs.nth(1).click(); page.wait_for_timeout(6000); page.mouse.click(500, 700); s = st(1500); check('다른 탭(다시 안 눌러도)', same(s) and s['count'] == 1, s)
        tabs.nth(0).click(); s = st(3000); check('첫 탭 복귀', same(s) and s['count'] == 1, s)
    press(); s = st(); check('다시 누르면 꺼짐', s['count'] == 0 and not s['on'], s)
    page.mouse.click(500, 700); s = st(); check('꺼진 뒤 클릭해도 안 생김', s['count'] == 0, s)
    for _ in range(5): press()
    s = st(); check('여러 번 눌러도 띠 1개', same(s) and s['count'] == 1, s)
    press()
    check('시트 오류 없음', not [e for e in errors if 'gyRow' in e or 'band' in e], errors[:3])

    # 즐겨찾기에서 여는 것처럼 javascript: 주소로 이동(브라우저가 시작한 이동)
    page.mouse.click(500, 700); page.wait_for_timeout(500)
    try:
        ctx.new_cdp_session(page).send('Page.navigate', {'url': code, 'transitionType': 'auto_bookmark'})
        s = st(1500); check('javascript: 주소로 실행(즐겨찾기 경로 흉내)', same(s), s)
    except Exception as e:
        print('참고: javascript: 주소 흉내는 이 시험 브라우저에서 못 함', str(e).splitlines()[0][:150])

    page.reload(); page.wait_for_selector('.grid-container canvas', timeout=60000); s = st(3000); check('새로고침하면 꺼짐(다시 눌러야 함)', s['count'] == 0, s)

    guide = ctx.new_page(); guide.on('dialog', on_dialog)
    guide.goto((base / '행강조_설치안내.html').as_uri())
    check('안내 페이지 버튼 주소가 코드와 같음', guide.get_attribute('a.drag', 'href') == code)
    check('안내 페이지 복사 글이 코드와 같음', guide.input_value('#code') == code)
    guide.click('#copy'); guide.wait_for_timeout(300); check('코드 복사 버튼', guide.inner_text('#done') == '복사했습니다', guide.inner_text('#done'))
    guide.screenshot(path=str(shots / 'bm_2_안내.png'), full_page=True)
    dialogs.clear(); guide.click('a.drag'); guide.wait_for_timeout(800); check('시트가 아닌 곳에서는 안내만', dialogs == ['구글 시트 화면에서 눌러 주세요.'], dialogs)
    ctx.close()

print('결과:', '모두 통과' if not fails else f'실패 {len(fails)}건 {fails}', '/ 캡처:', shots)
sys.exit(1 if fails else 0)
