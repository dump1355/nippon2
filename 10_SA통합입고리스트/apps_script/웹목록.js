/**
 * (12/11) 웹사이트(keyang-bp.pages.dev)용 읽기 전용 목록.
 * doGet action=web_list → 통합목록 탭을 머리글 이름 그대로, 화면에 보이는 글자(getDisplayValues)로 돌려줌.
 * 토큰은 PC 프로그램용 TOKEN 과 따로: 스크립트 속성 WEB_TOKEN (읽기만 하는 웹 전용).
 * WEB_TOKEN 이 비어 있으면 항상 거절 → 이 기능은 꺼진 것과 같음.
 * 시트에는 아무것도 쓰지 않음.
 */
var WEB_MAX_ROWS = 2000;

function webTokenOk_(t) {
  var tok = PropertiesService.getScriptProperties().getProperty('WEB_TOKEN');
  t = String(t || '');
  return !!tok && tok.length >= 24 && t === tok;
}

function webList_(token) {
  if (!webTokenOk_(token)) return { ok: false, error: 'token' };
  var sh = SpreadsheetApp.getActive().getSheetByName(CFG.MAIN);
  if (!sh) return { ok: false, error: 'no_sheet' };
  var H = MAIN_HEAD, last = sh.getLastRow(), W = sh.getLastColumn();
  if (last < H || W < 1) return { ok: true, updated: '', cols: [], rows: [] };
  var cols = sh.getRange(H, 1, 1, W).getDisplayValues()[0].map(function (x) { return String(x).trim(); });
  var n = Math.min(last - H, WEB_MAX_ROWS);
  var rows = n > 0 ? sh.getRange(H + 1, 1, n, W).getDisplayValues() : [];
  // 빈 머리글 칸(오른쪽 여백 등)은 뺌, 차량번호가 빈 줄은 뺌
  var keep = []; cols.forEach(function (c, i) { if (c) keep.push(i); });
  var iPlate = cols.indexOf('차량번호');
  rows = rows.filter(function (r) { return iPlate < 0 || String(r[iPlate]).trim(); })
             .map(function (r) { return keep.map(function (i) { return r[i]; }); });
  return { ok: true, updated: String(getSettingSafe_('마지막 갱신') || ''), cols: keep.map(function (i) { return cols[i]; }), rows: rows };
}

function getSettingSafe_(name) {
  try {
    var sh = SpreadsheetApp.getActive().getSheetByName(CFG.SET);
    if (!sh) return '';
    var v = sh.getRange(1, 1, sh.getLastRow(), 2).getDisplayValues();
    for (var i = 0; i < v.length; i++) if (String(v[i][0]).trim() === name) return v[i][1];
  } catch (e) { /* 무시 */ }
  return '';
}

/** 처음 한 번: 편집기에서 이 함수를 실행하면 WEB_TOKEN 을 새로 만들고 로그에 보여 줌 (이미 있으면 그대로 둠). */
function makeWebToken() {
  var p = PropertiesService.getScriptProperties();
  if (!p.getProperty('WEB_TOKEN')) p.setProperty('WEB_TOKEN', Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, ''));
  Logger.log('WEB_TOKEN 이 스크립트 속성에 있습니다. Cloudflare 의 SA_WEB_TOKEN 에 같은 값을 넣으세요 (채팅·문서에 옮기지 말 것).');
}
