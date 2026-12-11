/**
 * (12/11) 웹사이트(keyang-bp.pages.dev)용: 시트 탭을 보이는 모양 그대로(글자·배경색·글자색·굵기·병합·칸 너비) 읽기만.
 * doGet action=web_tab&book=sa|bp           → 보이는 탭 목록
 * doGet action=web_tab&book=sa|bp&tab=탭이름 → 그 탭 내용
 * 토큰은 웹목록.js 의 WEB_TOKEN(webTokenOk_) 을 같이 씀. 시트에는 아무것도 쓰지 않음.
 * - 숨긴 탭·숨긴 칸은 보내지 않음. 'IWS'가 들어간 탭·칸, 고객·전화·연락처 칸도 보내지 않음.
 * - bp(계양B/P작업현황)는 이 스크립트가 이미 쓰는 openById 로 읽음(새 권한 없음).
 */
var WEB_BOOKS = { bp: '16tkFmF9-MmOLRwawMLEJEcbITL_co0caOrXf8kXTCWQ' };
var WEB_TAB_MAX_ROWS = 1500;
var WEB_TAB_SKIP = /IWS/i;
var WEB_COL_SKIP = /IWS|고객명|전화|연락처|휴대/i;

function webBook_(book) {
  if (!book || book === 'sa') return SpreadsheetApp.getActive();
  if (WEB_BOOKS[book]) return SpreadsheetApp.openById(WEB_BOOKS[book]);
  return null;
}

function webTab_(token, book, tab) {
  if (!webTokenOk_(token)) return { ok: false, error: 'token' };
  var ss = webBook_(book);
  if (!ss) return { ok: false, error: 'no_book' };
  var sheets = ss.getSheets().filter(function (s) { return !s.isSheetHidden() && !WEB_TAB_SKIP.test(s.getName()); });
  if (!tab) {
    return { ok: true, book: book || 'sa', title: ss.getName(),
      tabs: sheets.map(function (s) { return { name: s.getName(), color: s.getTabColor() || '' }; }) };
  }
  var sh = null;
  sheets.forEach(function (s) { if (s.getName() === tab) sh = s; });
  if (!sh) return { ok: false, error: 'no_tab' };

  var R = Math.min(sh.getLastRow(), WEB_TAB_MAX_ROWS), C = sh.getLastColumn();
  if (R < 1 || C < 1) return { ok: true, book: book || 'sa', tab: tab, frozen: 0, cols: [], widths: [], rows: [], styles: [], merges: [] };
  var rg = sh.getRange(1, 1, R, C);
  var v = rg.getDisplayValues(), bg = rg.getBackgrounds(), fc = rg.getFontColors(),
      fw = rg.getFontWeights(), fz = rg.getFontSizes(), ha = rg.getHorizontalAlignments();
  var frozen = Math.min(sh.getFrozenRows(), R);
  var headRows = Math.max(frozen, 1);

  // 보낼 칸: 숨기지 않았고, 머리글(고정 행)에 IWS·고객 정보가 없는 칸
  var keep = [];
  for (var c = 0; c < C; c++) {
    if (sh.isColumnHiddenByUser(c + 1)) continue;
    var bad = false;
    for (var r = 0; r < headRows; r++) if (WEB_COL_SKIP.test(v[r][c])) { bad = true; break; }
    if (!bad) keep.push(c);
  }
  // 끝쪽 빈 줄은 뺌
  var last = R;
  while (last > frozen && v[last - 1].every(function (x) { return x === ''; })) last--;

  var styles = [], sIdx = {};
  function style(r, c) {
    var k = [bg[r][c], fc[r][c], fw[r][c] === 'bold' ? 1 : 0, fz[r][c], ha[r][c] || ''].join('|');
    if (!(k in sIdx)) { sIdx[k] = styles.length; styles.push(k.split('|')); }
    return sIdx[k];
  }
  var rows = [], st = [];
  for (var r2 = 0; r2 < last; r2++) {
    rows.push(keep.map(function (c2) { return v[r2][c2]; }));
    st.push(keep.map(function (c2) { return style(r2, c2); }));
  }
  var pos = {}; keep.forEach(function (c3, i) { pos[c3] = i; });
  var merges = rg.getMergedRanges().map(function (m) {
    var r0 = m.getRow() - 1, c0 = m.getColumn() - 1, n = 0, first = -1;
    for (var k = c0; k < c0 + m.getNumColumns(); k++) if (k in pos) { n++; if (first < 0) first = pos[k]; }
    return [r0, first, m.getNumRows(), n];
  }).filter(function (m) { return m[1] >= 0 && m[0] < last && (m[2] > 1 || m[3] > 1); });

  return {
    ok: true, book: book || 'sa', tab: tab, frozen: frozen,
    widths: keep.map(function (c4) { return sh.getColumnWidth(c4 + 1); }),
    rows: rows, st: st, styles: styles, merges: merges,
  };
}
