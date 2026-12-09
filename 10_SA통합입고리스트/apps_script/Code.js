/**
 * [계양] SA 통합 입고리스트
 *
 * 하는 일
 *  - [계양]26년 사고 입고리스트(기존 구글 시트)와 DMS RO 리포트(DMS_RO 탭)를 RO번호로 묶어
 *    '통합목록' 탭을 10분마다 다시 씁니다. 기존 입고리스트는 읽기만 합니다.
 *  - DMS 노트의견("DB자차 26-xxxx / 면책금 20~50 / 렌트")을 지불구분·보험사·접수번호·면책금으로 나눕니다.
 *    입고리스트에 사람이 적은 값이 있으면 그 값을 쓰고, 빈칸만 DMS 값으로 채웁니다.
 *  - (12/02 사용자 요청) 옛 '렌트' 칸은 '일반/리콜 관련 작업내용' 칸으로 바뀜: SA가 직접 적는 칸이며 DMS 값으로 채우지 않고 RO번호 기준으로 보존됩니다.
 *  - 구역: 금일입고 / 작업중 / 선마감 / 세차·출고대기. 작업완료 + 정산완료 차는 목록에서 뺍니다.
 *  - 컬러코드·F/L·XEV·Recall 칸(노란색)은 SA가 직접 적는 칸이며 RO번호 기준으로 보존됩니다.
 *    (11/30 사용자 요청) 진행상황·초기견적(10만)·SA메모 칸은 없앴습니다.
 *  - 카톡 전달(카톡.js): 보험·합의·작업내용이 새로 생기거나 바뀐 차를 '카톡방' 탭에서 켠 방마다 '카톡전달' 탭에 쌓습니다.
 *    '설정' 탭의 카톡 사용이 '켬'일 때만 '대기'로 쌓이고, PC 프로그램이 그걸 보냅니다.
 *    '끔'일 때는 '안보냄(꺼짐)'으로 기록만 하므로, 나중에 켜도 밀린 메시지가 한꺼번에 나가지 않습니다.
 *
 * 처음 한 번: 편집기에서 setup 실행(권한 허용) → 트리거·토큰이 만들어집니다.
 */

var CFG = {
  INTAKE_ID: '12UIaTNXPjkiKCE0jbfbsORvaYGHjsjQsKoOvei3jM2g',
  INTAKE_SHEET: '사고 입고리스트',
  INTAKE_FIRST_ROW: 4,
  MAIN: '통합목록',
  DONE: '완료차량',          // 작업완료 + 정산완료 차 (지우지 않고 여기로 옮겨 쌓음)
  DMS: 'DMS_RO',
  KAKAO: '카톡전달',
  SET: '설정',
  LOG: '기록',
  KEEP_LOG_DAYS: 120
};

// 통합목록 칸 (순서 = 시트 칸 순서)
// 차·일정·작업 / 보험 / BP 진행 / DMS·참고 (열 글자는 바뀔 수 있으므로 읽을 때는 머리글 이름으로)
// (11/26) '작업완료' 칸 추가: 입고리스트 O열(세차방 체크 포함)을 그대로 보여 줌. 여기서 눌러도 입고리스트에는 안 들어감.
// (11/26) 모델 옆 '컬러코드'(SA가 적음), 숙박일과 작업완료 사이 'F/L'·'XEV'·'Recall' 체크칸(SA가 체크)
// (11/30) '차종코드'·'차량위치'·'작업위치' = IWS에서 읽은 값 (IWS연동.js). 컬러코드는 빈칸만 IWS로 채움.
// (12/01 사용자 요청) 'RO번호'·'RO상태(DMS)'를 차량번호 바로 옆으로 옮기고 '정산상태'·'입고유형'·'승인일' 칸은 없앰
// (12/02 사용자 요청) 옛 '렌트' 칸 자리(보험 묶음 맨 끝)를 SA가 직접 적는 '일반/리콜 관련 작업내용' 칸으로 씀. 자리·서식은 그대로.
// 기록 탭에는 옛 '렌트' 칸과 지난 값이 그대로 남고, 새 칸은 맨 뒤에 붙음 (RENAMED_COLS 에 넣지 않은 이유).
var GEN_COL = '일반/리콜 관련 작업내용';
var COLS = ['구역', '차량번호', 'RO번호', 'RO상태(DMS)', '담당SA', '모델/컬러', '차종코드', '컬러코드', '차량위치', '작업위치', '입고일시', '출고예정', '숙박일', 'F/L', 'XEV', 'Recall', '작업완료', '작업내용',
  '고객합의·전달사항', '판금 전달사항', '도장 전달사항', 'IR 전달사항', '지불구분', '보험사1', '보험사2', '접수번호', '면책금', GEN_COL,
  '판금작업자', '도장작업자', 'BP 진행', '지금 작업(DMS)', '도장 상태',
  '테크니션', '갱신', '가정산·인보이스'];   // (11/26) 맨 끝: DMS 가정산일자 / 정산완료일시. 고객명·노트의견 원문·입고리스트 행 칸은 뺌
var PERSONAL_SEG = /번호생략|메일생략|주소생략|고객님|연락처|전화번호|☎|휴대폰|핸드폰|사업자|지출증빙|현금\s*영수증|차량등록증|고객정보|방문자_|픽업\s*:|아파트|빌라|\d{2,4}-\d{3,4}-\d{2,4}|@/;
var REMOVED_COLS = ['진행상황', '초기견적(10만)', 'SA메모', '정산상태', '입고유형', '승인일'];   // (11/30·12/01) 없앤 칸. 시트에 남아 있으면 dropRemovedCols_ 가 칸째 지움
var LOG_KEEP_COLS = ['정산상태', '입고유형', '승인일'];   // (12/01) 하루 기록 탭의 지난 값은 지우지 않음 (새 기록부터는 빈칸)
var RENAMED_COLS = { '입고일': '입고일시' };   // (11/30) 이름을 바꾼 칸 (옛 이름 → 새 이름). 숨김·기록 탭이 새 이름을 따라가게
var SA_INPUT = ['컬러코드', 'F/L', 'XEV', 'Recall'];   // 노란색으로 보이는 SA 입력 칸 (서식용)
var SA_KEEP = SA_INPUT.concat([GEN_COL]);              // 10분 갱신에 덮이지 않게 RO번호 기준으로 보존하고, 담당SA 탭에서 적으면 통합목록에 옮기는 칸 (일반/리콜 칸은 노란색 없이 보험 묶음 색 그대로)
var CHECK_COLS = ['F/L', 'XEV', 'Recall', '작업완료'];   // 체크박스 칸 (구역·담당SA 탭에서는 ✔ 글자로)
var SA_CHECK = ['F/L', 'XEV', 'Recall'];
// (12/01 사용자 요청) 부서 전달사항: 계양B/P작업현황 부서 탭에서 적은 글(그 시트 '부서전달' 탭)을 RO번호로 가져와 보여 주기만 함
var NOTE_DEPTS = ['판금', '도장', 'IR'];
var NOTE_COLS = NOTE_DEPTS.map(function (d) { return d + ' 전달사항'; });
var NOTE_TAB = '부서전달';
var NOTE_COLOR = { '판금 전달사항': '#0F5AB0', '도장 전달사항': '#FB8C00', 'IR 전달사항': '#4A148C' };   // 부서색.js 의 main 색과 같게
// (11/26) 나중에 확인용: F/L·XEV 체크된 차만 모아 두는 탭 (진행 중 + 완료차량 모두, 최근 입고가 위)
var MARK_TABS = [{ name: 'F/L 차량', col: 'F/L' }, { name: 'XEV 차량', col: 'XEV' }];

var DMS_COLS = ['RO번호', '차량번호', '담당SA', '테크니션', '최초입고목적', '서비스타입', 'RO상태', '차량접수일시',
  '출고예정일시', '정산상태', '정산유형', '가정산일자', '정산완료일시', '시리즈', '모델', '고객형태', '고객명',
  '고객의견', '작업지시서의견', '노트의견', '내부의견', 'RO갱신일시', '올린시각',
  'RO발행일시'];   // (12/09) my DMS RO상세현황의 RO일자와 같은 값. 금일입고 판정에 씀. 옛 칸이 밀리지 않게 맨 끝에 붙임

var KAKAO_COLS = ['등록시각', 'RO번호', '차량번호', '담당SA', '메시지', '내용키', '상태', '발송시각', '보낼 방'];   // (12/01) 방마다 한 줄 (카톡.js)

var SECTION_ORDER = { '금일입고': 1, '작업중': 2, '선마감': 3, '세차·출고대기': 4, '완료': 5 };
var SECTIONS = ['금일입고', '작업중', '선마감', '세차·출고대기'];
// (11/26) 담당SA별 탭: 통합목록을 담당SA로 걸러 보여 줌 (통합목록 바로 옆)
var SA_NAMES = ['장성환', '장용천', '이승윤', '양영준'];
var SA_TAB_COLOR = '#BF8F00';
// 구역 탭: 통합목록을 구역으로 걸러 보여 줌 (칸 수가 바뀌어도 마지막 칸까지)
function setSectionFormulas_(sh, name) { setFilterFormulas_(sh, '구역', name); }
function setFilterFormulas_(sh, colName, value) {
  var lastL = colLetter_(COLS.length - 1), k = colLetter_(COLS.indexOf(colName)), H = MAIN_HEAD, D = MAIN_HEAD + 1, T = hr_(sh);
  sh.getRange(T, 1).setFormula("={'" + CFG.MAIN + "'!A" + H + ":" + lastL + H + "}");
  // 작업완료 칸은 체크박스 대신 ✔ 글자로 (FILTER 결과 칸에 체크박스 규칙을 두면 시트가 FALSE를 채워 넣어 표가 깨짐)
  var M = "'" + CFG.MAIN + "'!", parts = [], s0 = 0;
  COLS.forEach(function (c, i) {                         // 체크박스 칸은 IF(…=TRUE,"✔","") 로, 나머지는 붙어 있는 칸끼리 범위로
    if (CHECK_COLS.indexOf(c) < 0) return;
    if (i > s0) parts.push(M + colLetter_(s0) + D + ':' + colLetter_(i - 1));
    parts.push('IF(' + M + colLetter_(i) + D + ':' + colLetter_(i) + '=TRUE,"✔","")');
    s0 = i + 1;
  });
  if (s0 <= COLS.length - 1) parts.push(M + colLetter_(s0) + D + ':' + lastL);
  var src = '{' + parts.join(',') + '}';
  sh.getRange(T + 1, 1).setFormula('=IFERROR(FILTER(' + src + ',' + M + k + D + ':' + k + '="' + value + '"),"해당 차 없음")');
}
// 통합목록 맨 위는 고정: 1~7행 현황판, 8~9행 이번 달 타겟·달성(턴오버.js), 10행 머리글, 11행부터 차.
// 담당SA 탭도 같은 모양. 완료차량·구역 탭 등은 머리글 1행.
var TOP_ROWS = 7, TARGET_ROWS = 2;
var MAIN_HEAD = TOP_ROWS + TARGET_ROWS + 1;   // 10. BP 시트·readSaInput_ 가 위 12줄 안에서 머리글을 찾으므로 12를 넘기지 말 것
var SA_HEAD = MAIN_HEAD;
function hr_(sh) { var nm = sh.getName(); return nm === CFG.MAIN ? MAIN_HEAD : (SA_NAMES.indexOf(nm) >= 0 ? SA_HEAD : 1); }

/* ---------------- 설정 ---------------- */

var SET_ROWS = [
  ['입고리스트 시작일', '2026-10-01', '이 날짜 이후 입고한 차만 봅니다'],
  ['카톡 사용', '끔', "'켬'으로 바꾸면 그 뒤에 바뀐 내용부터 '대기'로 쌓여 PC가 보냅니다. 방은 '카톡방' 탭에서"],
  ['보낼 방', '', "안 씁니다. 방은 '카톡방' 탭에 한 줄에 하나씩 적습니다"],
  ['웹앱 토큰', '(시트에 적지 않음)', '보안상 시트에 적지 않습니다. 스크립트 속성 TOKEN에만 있고, PC 설정 파일에 들어 있습니다'],
  ['마지막 갱신', '', ''],
  ['마지막 RO리포트 올림', '', ''],
  ['DMS_RO 행 수', '', ''],
  ['마지막 IWS 수신', '', 'PC 크롬의 IWS 연동 확장이 마지막으로 올린 시각. 24시간 넘게 멈추면 차량위치·작업위치를 비웁니다']
];

function setting_(name) {
  var sh = SpreadsheetApp.getActive().getSheetByName(CFG.SET);
  var v = sh.getRange(1, 1, sh.getLastRow(), 2).getValues();
  for (var i = 0; i < v.length; i++) if (String(v[i][0]).trim() === name) return v[i][1];
  return '';
}
function setSetting_(name, value) {
  var sh = SpreadsheetApp.getActive().getSheetByName(CFG.SET);
  var v = sh.getRange(1, 1, sh.getLastRow(), 1).getValues();
  for (var i = 0; i < v.length; i++) if (String(v[i][0]).trim() === name) { sh.getRange(i + 1, 2).setValue(value); return; }
  var def = SET_ROWS.filter(function (r) { return r[0] === name; })[0];     // 나중에 추가한 설정 줄은 없으면 맨 아래에 만듦
  if (def) sh.getRange(v.length + 1, 1, 1, 3).setValues([[name, value, def[2]]]);
}

/* ---------------- 처음 설치 ---------------- */

function setup() {
  var ss = SpreadsheetApp.getActive();
  ss.setSpreadsheetTimeZone('Asia/Seoul');
  ensureSheets_();
  var props = PropertiesService.getScriptProperties();
  var token = props.getProperty('TOKEN');
  if (!token) {
    token = 'sa' + Utilities.getUuid().replace(/-/g, '').substring(0, 18);
    props.setProperty('TOKEN', token);
  }
  setSetting_('웹앱 토큰', '(시트에 적지 않음)');   // 토큰을 시트에 적으면 시트를 보는 누구나 웹앱을 쓸 수 있으므로 적지 않는다
  ScriptApp.getProjectTriggers().forEach(function (t) { ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('refresh').timeBased().everyMinutes(10).create();
  ScriptApp.newTrigger('dailySnapshot').timeBased().atHour(21).everyDays(1).create();
  refresh();
}

function ensureSheets_() {
  var ss = SpreadsheetApp.getActive();
  function get(name) { return ss.getSheetByName(name) || ss.insertSheet(name); }

  targetSheet_();                                // 위 타겟 수식이 가리키는 탭은 수식보다 먼저 있어야 함
  var main = get(CFG.MAIN);
  ensureCols_(main, COLS.length);
  if (main.getLastRow() === 0) {                 // 새 시트일 때만 (머리글은 writeList_ 가 머리글 줄에 씀)
    main.getRange(MAIN_HEAD, 1, 1, COLS.length).setValues([COLS]).setFontWeight('bold').setBackground('#1F3864').setFontColor('#FFFFFF');
    main.setFrozenRows(MAIN_HEAD); main.setFrozenColumns(2);
  }
  MARK_TABS.forEach(function (m) { var s = get(m.name); ensureCols_(s, COLS.length); });
  var done = get(CFG.DONE);
  ensureCols_(done, COLS.length);
  if (done.getRange(1, 1).getValue() !== COLS[0]) {
    done.getRange(1, 1, 1, COLS.length).setValues([COLS]).setFontWeight('bold').setBackground('#1F3864').setFontColor('#FFFFFF');
    done.setFrozenRows(1); done.setFrozenColumns(2);
  }
  var dms = get(CFG.DMS);
  ensureCols_(dms, DMS_COLS.length);
  if (dms.getRange(1, DMS_COLS.length).getValue() !== DMS_COLS[DMS_COLS.length - 1])   // (12/09) 새로 붙인 칸의 머리글
    dms.getRange(1, DMS_COLS.length).setValue(DMS_COLS[DMS_COLS.length - 1]).setFontWeight('bold').setBackground('#D9D9D9');
  if (dms.getRange(1, 1).getValue() !== DMS_COLS[0]) {
    dms.getRange(1, 1, 1, DMS_COLS.length).setValues([DMS_COLS]).setFontWeight('bold').setBackground('#D9D9D9');
    dms.setFrozenRows(1);
  }
  SpreadsheetApp.flush();
  kakaoTry_('탭 만들기', ensureKakaoSheets_);   // 카톡전달·카톡방 탭 (카톡.js). 실패해도 갱신은 계속
  var set = get(CFG.SET);
  if (set.getRange(1, 1).getValue() !== SET_ROWS[0][0]) {
    set.getRange(1, 1, SET_ROWS.length, 3).setValues(SET_ROWS);
    set.getRange(1, 1, SET_ROWS.length, 1).setFontWeight('bold');
    set.getRange(2, 2).setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(['끔', '켬'], true).build());
    set.getRange(1, 2, 3, 1).setBackground('#FFF2CC');
  }
  var log = get(CFG.LOG);
  if (log.getRange(1, 1).getValue() !== '기록일') {
    log.getRange(1, 1, 1, COLS.length + 1).setValues([['기록일'].concat(COLS)]).setFontWeight('bold').setBackground('#D9D9D9');
    log.setFrozenRows(1);
  }
  SA_NAMES.forEach(function (name) {
    var sh = get(name);
    ensureCols_(sh, COLS.length);
    // (11/26) 담당SA 탭은 FILTER 대신 refresh 가 값으로 직접 씀 (SA가 탭에서 바로 체크·입력할 수 있게)
  });
  SECTIONS.forEach(function (name) {
    var sh = get(name);
    if (sh.getRange(1, 1).getFormula() === '') {
      setSectionFormulas_(sh, name);
      sh.getRange(1, 1, 1, COLS.length).setFontWeight('bold').setBackground('#1F3864').setFontColor('#FFFFFF');
      sh.setFrozenRows(1); sh.setFrozenColumns(3);
    }
  });
  var s1 = ss.getSheetByName('시트1') || ss.getSheetByName('Sheet1');
  if (s1 && ss.getSheets().length > 1 && s1.getLastRow() === 0) ss.deleteSheet(s1);
}

/* ---------------- 날짜·글자 도우미 ---------------- */

function today_() {
  var t = new Date(); return new Date(t.getFullYear(), t.getMonth(), t.getDate());
}
// "11/23", "1. 8", "2026-11-23 10:02" → Date (연도가 없으면 올해, 미래 달이면 작년)
function parseDay_(v) {
  if (v instanceof Date) return new Date(v.getFullYear(), v.getMonth(), v.getDate());
  var s = String(v || '').trim(); if (!s) return null;
  var m = s.match(/^(\d{4})[-.\/]\s*(\d{1,2})[-.\/]\s*(\d{1,2})/);
  if (m) return new Date(+m[1], +m[2] - 1, +m[3]);
  m = s.match(/^(\d{1,2})\s*[\/.]\s*(\d{1,2})/);
  if (!m) return null;
  var t = today_(), y = t.getFullYear(), mo = +m[1], d = +m[2];
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  if (mo > t.getMonth() + 2) y -= 1;
  return new Date(y, mo - 1, d);
}
function md_(d) { return d ? (d.getMonth() + 1) + '/' + d.getDate() : ''; }
// 전화번호·이메일은 시트·카톡에 옮기지 않음
function noPersonal_(s) {
  return String(s || '')
    .replace(/(\+82[\s-]?0?|(?<![\d-])0)1[016789][\s-]?\d{3,4}[\s-]?\d{4}(?!\d)/g, '(번호생략)')
    .replace(/(?<![\d-])0\d{1,2}[\s-]\d{3,4}[\s-]\d{4}(?!\d)/g, '(번호생략)')
    .replace(/[\w.+-]+@[\w-]+(\.[\w.-]+)?(\.\.\.)?/g, '(메일생략)')
    // (11/26) 끝이 잘린 번호(010-1234-56...), +82 국제번호, 주소, 'OOO 고객님' 이름도 가림
    .replace(/(?<![\d-])01[016789][\s-]?\d{3,4}[\s-]?\d{0,4}(\.\.\.)?/g, '(번호생략)')
    .replace(/\+82[\s-]?\d{1,2}[\s-]?\d{3,4}[\s-]?\d{3,4}/g, '(번호생략)')
    .replace(/(서울|부산|대구|인천|광주|대전|울산|세종|경기|강원|충북|충남|충청|전북|전남|전라|경북|경남|경상|제주)[가-힣]*\s+[가-힣]+(시|군|구)[^\/]*/g, '(주소생략)')
    .replace(/[가-힣]+(시|군)\s+[가-힣]+(읍|면|동|구)[^\/]*/g, '(주소생략)')
    .replace(/[가-힣]+\d*(로|길)\d+(번길)?(\s*\d+)?(-\d+)?[^\/]*(아파트|빌라|동|호)[^\/]*/g, '(주소생략)')
    .replace(/[가-힣]{2,4}\s*고객님/g, '고객님')
    .replace(/[A-Za-z][\w.+-]{3,}\.\.\./g, '(메일생략)');
}
function clean_(s) {
  return noPersonal_(s).replace(/\^/g, ' / ').replace(/\(중략\)/g, '').replace(/[ \t]+/g, ' ').replace(/\s*\n\s*/g, ' ').trim();
}
function isTrue_(v) { return v === true || String(v).toUpperCase() === 'TRUE'; }
function hash_(s) {
  var b = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_1, s, Utilities.Charset.UTF_8);
  return b.slice(0, 6).map(function (x) { return ((x + 256) % 256).toString(16); }).join('');
}

/* ---------------- 노트의견 나누기 ---------------- */

var PAY_RE = /(배상자차|배상대물|대리자차|영업배상|자차|대물|과실|배상|WPP|일반)/i;
var ARRIVE_RE = /^(탁송|방문|견인|픽업|배달|고객)/;
var NOT_INSURER = /^(렌트|탁송|방문|견인|픽업|고객|면책금?|상담|방문상담)$/;

function parseNote_(note) {
  var out = { pay: [], ins: [], no: [], deduct: '', rent: '', arrive: '' };
  var s = String(note || '');
  if (!s) return out;
  // '/'로 나누되 괄호 안의 '/'(예: 렌트(11/26~))는 나누지 않음
  var raw = s.split(/[\/\n]/), segs = [];
  raw.forEach(function (p) {
    var last = segs.length ? segs[segs.length - 1] : null;
    if (last !== null && (last.split('(').length > last.split(')').length)) segs[segs.length - 1] = last + '/' + p;
    else segs.push(p);
  });
  segs.forEach(function (seg) {
    seg = seg.trim(); if (!seg) return;
    var a = seg.match(ARRIVE_RE);
    if (a && !out.arrive && !PAY_RE.test(seg)) out.arrive = a[1];
    if (/렌트/.test(seg) && !out.rent) out.rent = seg.replace(/\s+/g, ' ');
    var dm = seg.match(/면책금?\s*[:：]?\s*([0-9][0-9~\-.,\s만원]*)/);
    if (dm && !out.deduct) out.deduct = dm[1].trim();
    var p = seg.match(PAY_RE);
    if (p) {
      var before = seg.substring(0, p.index).replace(/[\s:：]+$/, '').trim();
      var word = before.split(/\s+/).pop() || '';
      if (word && !NOT_INSURER.test(word) && out.ins.length < 2) out.ins.push(word);
      if (out.pay.indexOf(p[1]) < 0) out.pay.push(p[1]);
      var n = seg.substring(p.index + p[1].length).match(/([0-9][0-9\-]{5,})/);
      if (n && out.no.length < 2) out.no.push(n[1]);
    }
  });
  return out;
}

/* ---------------- 갱신 (10분마다) ---------------- */

function refresh() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) return;
  try {
    ensureSheets_();
    var b = buildRows_();
    var rows = b.main;
    if (b.main.length + b.done.length === 0) throw new Error('입고리스트에서 차를 한 대도 못 읽음 — 목록을 지우지 않고 멈춤');
    // SA 탭에서 방금 적은 값이 덮이지 않게, 먼저 SA 탭 입력을 통합목록 기준(keep)에 반영한 뒤 씀 → buildRows_ 의 readSaInput_ 가 SA 탭도 읽음
    migrateTop_();                                   // 옛 구성(머리글 8행)이면 먼저 타겟 세 줄 자리를 끼움
    dropRemovedCols_();
    clearOldValidations_();
    writeMain_(rows);
    writeList_(CFG.DONE, b.done);
    SA_NAMES.forEach(function (nm) { writeList_(nm, rows.filter(function (o) { return o['담당SA'] === nm; })); });
    MARK_TABS.forEach(function (m) {
      writeList_(m.name, rows.concat(b.done).filter(function (o) { return o[m.col] === true; }).sort(function (x, y) { return y._in - x._in; }));
    });
    SpreadsheetApp.flush();                          // 목록 쓰기 오류가 아래 try 에 묻히지 않게 먼저
    try { queueKakao_(rows, b.workOk); SpreadsheetApp.flush(); }
    catch (err) { kakaoError_('쌓기: ' + err); }
    // 타겟 줄은 목록을 다 쓴 뒤에. 여기서 오류가 나도 목록 갱신은 끝남 (시트 오류는 flush 때 올라옴)
    try { renderTargets_(SpreadsheetApp.getActive().getSheetByName(CFG.MAIN)); syncTargets_(); SpreadsheetApp.flush(); }
    catch (err) { Logger.log('타겟 칸 갱신 실패: ' + err); }
    // 칸 구성이 바뀐 뒤 첫 갱신 때 한 번 서식·구역 탭 수식을 새 칸에 맞춰 다시 입힘
    var props = PropertiesService.getScriptProperties(), sig = COLS.join('|') + '#' + SA_NAMES.join('|') + '#H' + MAIN_HEAD + '#S' + SA_HEAD + '#settle3#chk1#satab8#wrap3#mark1#box1#tg1';
    if (props.getProperty('fmt_cols') !== sig) { formatAll(); props.setProperty('fmt_cols', sig); }
    // (12/01) 부서색. 서식 다시 입히기가 글자색을 지우므로 그 뒤에. 실패해도 갱신은 끝남
    try { deptStyleOnce_(); SpreadsheetApp.flush(); } catch (err) { Logger.log('부서색 서식 실패: ' + err); }
    try {
      deptPaintLists_([[CFG.MAIN, rows], [CFG.DONE, b.done]]
        .concat(SA_NAMES.map(function (nm) { return [nm, rows.filter(function (o) { return o['담당SA'] === nm; })]; }))
        .concat(MARK_TABS.map(function (m) { return [m.name, rows.concat(b.done).filter(function (o) { return o[m.col] === true; }).sort(function (x, y) { return y._in - x._in; })]; })));
      SpreadsheetApp.flush();
    } catch (err) { Logger.log('부서 글자색 실패: ' + err); }
    setSetting_('마지막 갱신', Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd HH:mm'));
  } finally { lock.releaseLock(); }
}

// (11/30 사용자 요청) 없앤 칸(REMOVED_COLS)이 시트에 남아 있으면 머리글 이름으로 찾아 칸째 지움 (오른쪽부터). 없으면 아무것도 안 함.
// 칸째 지워야 오른쪽 칸의 숨김·서식이 제 칸을 따라감. 구역 탭은 머리글이 통합목록을 비춰 보여 주므로 통합목록보다 먼저 지움.
function dropRemovedCols_() {
  var ss = SpreadsheetApp.getActive(), dropped = 0;
  SECTIONS.concat([CFG.MAIN, CFG.DONE], SA_NAMES, MARK_TABS.map(function (m) { return m.name; }), [CFG.LOG]).forEach(function (name) {
    var sh = ss.getSheetByName(name); if (!sh) return;
    var H = hr_(sh), W = Math.min(sh.getLastColumn(), sh.getMaxColumns());
    if (W < 1 || sh.getLastRow() < H) return;
    var head = sh.getRange(H, 1, 1, W).getDisplayValues()[0].map(function (x) { return String(x).trim(); });
    for (var i = W - 1; i >= 0; i--) {
      if (REMOVED_COLS.indexOf(head[i]) < 0 || (name === CFG.LOG && LOG_KEEP_COLS.indexOf(head[i]) >= 0)) continue;
      sh.deleteColumn(i + 1); dropped++;
    }
  });
  if (dropped) SpreadsheetApp.flush();
}

// 칸이 끼워지면 예전 자리의 체크박스·목록 규칙이 남아 글자 쓰기가 막히므로, 칸 구성이 바뀐 첫 갱신 때 목록 탭의 입력 규칙을 모두 지움
// (체크박스는 writeList_ 가 새 자리에 다시 만듦. SA가 적은 값은 buildRows_ 가 이미 읽은 뒤)
function clearOldValidations_() {
  var props = PropertiesService.getScriptProperties(), sig = COLS.join('|');
  if (props.getProperty('layout_cols') === sig) return;
  var ss = SpreadsheetApp.getActive();
  var lists = [CFG.MAIN, CFG.DONE].concat(SA_NAMES, MARK_TABS.map(function (m) { return m.name; }));
  // 머리글을 다시 쓰기 전(옛 머리글이 남아 있을 때) 숨긴 칸을 새 자리로 옮김. 구역 탭 머리글은 통합목록을 비춰 보여 주므로 지금이어야 함
  lists.concat(SECTIONS).forEach(function (name) {
    var sh = ss.getSheetByName(name); if (!sh) return;
    ensureCols_(sh, COLS.length);
    moveHidden_(sh);
  });
  lists.forEach(function (name) {
    var sh = ss.getSheetByName(name); if (!sh) return;
    sh.getRange(1, 1, sh.getMaxRows(), sh.getMaxColumns()).clearDataValidations();
  });
  SpreadsheetApp.flush();
  props.setProperty('layout_cols', sig);
}

// (11/30) 숨긴 칸은 '자리(열 글자)'에 남아서, 칸이 끼워지면 엉뚱한 칸이 숨겨짐 → 숨겨 둔 칸을 머리글 이름으로 따라 옮김
function moveHidden_(sh) {
  var H = hr_(sh), W = Math.min(sh.getLastColumn(), sh.getMaxColumns());
  if (W < 1 || sh.getLastRow() < H) return;
  var head = sh.getRange(H, 1, 1, W).getDisplayValues()[0].map(function (x) { return String(x).trim(); });
  if (head.indexOf('RO번호') < 0) return;                 // 머리글을 못 찾으면 손대지 않음
  var names = [];
  for (var i = 0; i < W; i++) if (sh.isColumnHiddenByUser(i + 1)) names.push(head[i]);
  if (!names.length) return;
  sh.showColumns(1, sh.getMaxColumns());
  names.forEach(function (c) { var j = COLS.indexOf(RENAMED_COLS[c] || c); if (j >= 0) sh.hideColumns(j + 1); });
}

function readDms_() {
  var sh = SpreadsheetApp.getActive().getSheetByName(CFG.DMS);
  var n = sh.getLastRow(); var map = {};
  if (n < 2) return map;
  var v = sh.getRange(2, 1, n - 1, DMS_COLS.length).getValues();
  v.forEach(function (r) {
    var o = {}; DMS_COLS.forEach(function (c, i) { o[c] = r[i]; });
    var ro = String(o['RO번호']).trim(); if (ro) map[ro] = o;
  });
  return map;
}

// SA가 적은 칸: 통합목록과 완료차량 둘 다에서 읽음 (차가 완료차량으로 옮겨가도, 다시 돌아와도 안 사라지게)
function readSaInput_() {
  var map = {};
  SA_NAMES.forEach(function (nm) { readSaInputFrom_(nm, map); });   // 통합목록 쓰기가 중간에 멈춘 때를 대비 (아래 두 탭 값이 우선)
  readSaInputFrom_(CFG.DONE, map);
  readSaInputFrom_(CFG.MAIN, map);      // 통합목록 값이 우선 (SA 탭에서 적은 값은 onEdit 로 바로 통합목록에 옮겨짐)
  return map;
}
function readSaInputFrom_(name, map) {
  var sh = SpreadsheetApp.getActive().getSheetByName(name);
  if (!sh) return map;
  var n = sh.getLastRow();
  if (n < 2) return map;
  // 칸 순서가 바뀌어도 SA 입력이 사라지지 않게, 지금 시트의 머리글 이름으로 칸을 찾음
  var w = Math.min(Math.max(sh.getLastColumn(), COLS.length), sh.getMaxColumns());
  // 머리글 줄은 위 5줄 안에서 'RO번호'가 있는 줄 (통합목록은 요약 2줄 아래 3행, 옛 구성은 1행)
  var top = sh.getRange(1, 1, Math.min(12, n), w).getValues(), hi = 0;
  for (var k = 0; k < top.length; k++) if (top[k].map(String).indexOf('RO번호') >= 0) { hi = k; break; }
  var head = top[hi].map(function (h) { return String(h).trim(); });
  if (n < hi + 2) return map;
  var v = sh.getRange(hi + 2, 1, n - hi - 1, w).getValues();
  var iRo = head.indexOf('RO번호'), iCar = head.indexOf('차량번호');
  v.forEach(function (r) {
    var key = (iRo >= 0 ? String(r[iRo]).trim() : '') || ('차:' + (iCar >= 0 ? String(r[iCar]).trim() : ''));
    var o = {}; SA_KEEP.concat(NOTE_COLS).forEach(function (c) { var j = head.indexOf(c); o[c] = j >= 0 ? r[j] : ''; });   // 부서 전달사항은 작업현황을 못 읽을 때 지난 값으로 씀
    map[key] = o;
  });
  return map;
}

// (11/26 사용자 결정) 입고리스트는 완전히 빼고 DMS RO 리포트(DMS_RO 탭)만으로 만듦.
// 대상: 사고수리 RO, 차량접수일시가 시작일 이후, RO취소 제외.
// 구역: 인보이스 완료·정산완료 → 완료차량 / 가정산 완료 → 선마감 / End Control 요청 → 세차·출고대기 /
//       그 밖(상담시작·상담완료·정비시작 등) → 오늘 RO가 나온 차면 금일입고(todayIn_), 아니면 작업중.
// 작업완료: End Control 요청 이후(End Control 요청·인보이스 완료·정산완료)면 체크.
// 작업내용: DMS 작업지시서의견, 고객합의·전달사항: DMS 고객의견 (고객 정보 토막은 뺌).
var RO_DONE = /인보이스 완료|정산완료/;
// (12/09 사용자 요청) 금일입고 = RO발행일시(my DMS RO상세현황의 RO일자)가 오늘인 차. my DMS 오늘 입고 대수와 맞추기 위함.
//   예약을 미리 잡아 차량접수일시가 전날 이전으로 찍힌 차도 오늘 RO가 나오면 금일입고로 봄.
//   RO발행일시가 아직 안 올라온 RO, 또는 설정 '금일입고 기준' = 차량접수일 이면 예전처럼 차량접수일시로 봄.
function todayIn_(d, inDay, t, byPub) {
  var pub = byPub ? parseDay_(d['RO발행일시']) : null;
  return (pub || inDay).getTime() === t.getTime();
}
function buildRows_() {
  var start = parseDay_(setting_('입고리스트 시작일')) || new Date(2026, 9, 1);
  var t = today_();
  var byPub = String(setting_('금일입고 기준') || 'RO발행일').trim() !== '차량접수일';   // (12/09) 금일입고를 RO발행일로 판정. 설정 탭에 '금일입고 기준' = 차량접수일 줄을 넣으면 예전 방식
  var dms = readDms_();
  var bp = readBp_();                 // 계양B/P작업현황 · DMS작업 · 도장부 시트 (RO번호 기준, 읽기만)
  var keep = readSaInput_();
  var iws = readIws_();               // (11/30) IWS 차종코드·컬러코드·위치 (IWS연동.js)
  var wash = readWashDone_();          // (11/26) 작업완료 = 세차방에 올라온 차만 (입고리스트 O열 — 세차방 프로그램이 체크하는 칸, 이 칸만 읽음)
  var items = readItems_();            // (12/03) 사고수리 RO 품목명 (DMS품목 탭, 06 dms_refresh.py가 올림)
  var now = Utilities.formatDate(new Date(), 'Asia/Seoul', 'MM/dd HH:mm');
  var out = [], doneOut = [];
  function noPers(s) { return String(s || '').split(' / ').filter(function (p) { return p && !PERSONAL_SEG.test(p); }).join(' / '); }
  Object.keys(dms).forEach(function (ro) {
    var d = dms[ro];
    if (!/^RO/.test(ro)) return;
    if (String(d['서비스타입'] || '').trim() !== '사고수리') return;     // (11/26) 서비스타입이 '사고수리'인 RO만
    var st = String(d['RO상태'] || '').trim(), settle = String(d['정산상태'] || '').trim();
    if (/취소/.test(st)) return;
    var inDay = parseDay_(d['차량접수일시']);
    if (!inDay || inDay < start) return;
    var inTs = (function (m) { return m ? new Date(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0)).getTime() : inDay.getTime(); })
      (String(d['차량접수일시']).match(/(\d{4})\D+(\d{1,2})\D+(\d{1,2})(?:\D+(\d{1,2}):(\d{2}))?/));
    var invoiced = RO_DONE.test(st) || settle === '정산완료';
    var workDone = isWashed_(wash, ro, d['차량번호'], inDay);      // 세차방에 올라와야 작업완료 (RO가 달라도 같은 차·같은 시기면 인정)
    var section;
    if (invoiced && workDone) section = '완료';                    // 세차방 + 인보이스 둘 다 끝난 차
    else if (invoiced || /가정산/.test(st) || /가정산/.test(settle)) section = '선마감';
    else if (workDone) section = '세차·출고대기';
    else if (todayIn_(d, inDay, t, byPub)) section = '금일입고';
    else section = '작업중';
    var note = parseNote_(d['노트의견']);
    var k = keep[ro] || {};
    var iw = iwsFind_(iws, ro, d['차량번호']);
    var nc = noteCodes_(d['노트의견']);   // (12/03) IWS에 코드가 없을 때만 DMS 노트의견 끝의 차종/컬러 코드로 채움
    var c = bp.cs[ro] || {};
    var wk = bp.work[ro], workText = wk ? wk.order.slice().sort(function (a, b) { var O = ['판금', '도장', 'IR']; return (O.indexOf(a) + 9) % 9 - (O.indexOf(b) + 9) % 9; }).map(function (lab) { return '[' + lab + '] ' + wk.by[lab].join(' / '); }).join('  ') : '';
    var row = {
      '구역': section, '차량번호': String(d['차량번호'] || '').trim(), 'RO번호': ro, '담당SA': String(d['담당SA'] || '').trim(),
      '모델/컬러': [String(d['시리즈'] || '').trim(), String(d['모델'] || '').trim()].filter(String).join(' / '),
      '작업내용': workText || noPers(clean_(d['작업지시서의견'])) || '(DMS 작업 배정 전)',   // DMS 작업명이 없으면 작업지시서의견, 그것도 없으면 배정 전 표시
      '고객합의·전달사항': noPers(clean_(d['고객의견'])),
      '판금 전달사항': noteText_(bp.notes, k, ro, '판금 전달사항'), '도장 전달사항': noteText_(bp.notes, k, ro, '도장 전달사항'), 'IR 전달사항': noteText_(bp.notes, k, ro, 'IR 전달사항'),
      '지불구분': note.pay.join('+'), '보험사1': note.ins[0] || '', '보험사2': note.ins[1] || '',
      '접수번호': note.no.join(' / '), '면책금': note.deduct, [GEN_COL]: keepText_(k[GEN_COL]),   // 일반/리콜 칸은 SA가 적은 값만 (DMS 값으로 채우지 않음)
      '입고일시': String(d['차량접수일시'] || '').substring(5, 16), '출고예정': String(d['출고예정일시'] || '').substring(5, 16),
      '숙박일': Math.max(0, Math.round((t - inDay) / 86400000)), '작업완료': workDone,
      '차종코드': iw.body || nc.body, '컬러코드': iwsColor_(k['컬러코드']) || iw.color || nc.color, '차량위치': iw.park, '작업위치': iw.work, 'F/L': k['F/L'] === true, 'XEV': k['XEV'] === true, 'Recall': k['Recall'] === true,
      '판금작업자': c.body || '', '도장작업자': c.paint || '', 'BP 진행': c.prog || '',
      '지금 작업(DMS)': bp.dms[ro] || '', '도장 상태': bp.paint[ro] || '',
      'RO상태(DMS)': st,
      '테크니션': String(d['테크니션'] || '').split('^').map(function (x) { return x.trim(); }).filter(String).join(', '),
      '갱신': now, _in: inTs, _work: wk ? wk.by : {}, _intake: wash.info[ro] || {}, _items: items[ro] || '',   // _intake: 입고리스트 작업내용·차종 (입고 카톡용) // _work: 부서별 DMS 작업명 (카톡 방별 부서 구분)
      // 작업현황(Car Stock통합) 가정산 칸과 같은 모양: '가정산 11/24 18:00' 줄바꿈 '인보이스 11/25 07:53' (없으면 -)
      '가정산·인보이스': '가정산 ' + (String(d['가정산일자'] || '').substring(5, 16).replace('-', '/') || '-') + '\n인보이스 ' + (String(d['정산완료일시'] || '').substring(5, 16).replace('-', '/') || '-')
    };
    if (section === '완료') doneOut.push(row); else out.push(row);
  });
  out.sort(function (a, b) { return (SECTION_ORDER[a['구역']] - SECTION_ORDER[b['구역']]) || (b._in - a._in); });   // 구역 안 최근 접수가 위
  doneOut.sort(function (a, b) { return b._in - a._in; });
  return { main: out, done: doneOut, workOk: bp.workOk };
}

/* ---------------- 계양B/P작업현황 읽기 (11/26) ---------------- */
// cs: Car Stock통합의 판금·도장 작업자, 진행현황 / dms: DMS작업 탭 '작업중' 줄 (부서·작업자·베이) / paint: 도장부 시트 작업상태
// notes: '부서전달' 탭의 부서 전달사항 (RO → {칸 이름: 글}). 못 읽으면 null → 지난 값을 그대로 둠
var BP_ID = '16tkFmF9-MmOLRwawMLEJEcbITL_co0caOrXf8kXTCWQ';
// 직원이 적은 글이라 개인정보 가리기 없이 그대로 보여 줌
// SA가 적은 글을 그대로 보존 (숫자·날짜로 읽혀도 글자로). 목록 칸은 쓰기 전에 글자 서식('@')이라 = 로 시작해도 수식이 되지 않음
function keepText_(v) {
  if (v === undefined || v === null) return '';
  if (v instanceof Date) return Utilities.formatDate(v, 'Asia/Seoul', 'M/d');
  return String(v).trim();
}
function noteText_(notes, keep, ro, col) {
  var s = String((notes ? (notes[ro] || {})[col] : keep[col]) || '').trim();
  return /^[=+]/.test(s) ? "'" + s : s;
}
function readBpNotes_() {
  var sh = SpreadsheetApp.openById(BP_ID).getSheetByName(NOTE_TAB), map = {};
  if (!sh || sh.getLastRow() < 2) return map;                       // 아직 아무도 안 적음
  var T = sh.getRange(1, 1, sh.getLastRow(), sh.getLastColumn()).getDisplayValues();
  var h = T[0].map(function (x) { return String(x).trim(); }), iRo = h.indexOf('RO번호');
  if (iRo < 0 || NOTE_COLS.some(function (c) { return h.indexOf(c) < 0; })) throw new Error(NOTE_TAB + ' 탭의 머리글이 다름');
  T.slice(1).forEach(function (r) {
    var ro = String(r[iRo]).trim(); if (!ro || map[ro]) return;
    var o = map[ro] = {};
    NOTE_COLS.forEach(function (c) { o[c] = r[h.indexOf(c)]; });
  });
  return map;
}
// (12/03) DMS품목 탭: RO번호 → 품목명 (06 dms_refresh.py 가 사고수리 상담완료·정비시작 RO만 올림). 못 읽으면 {} (카톡은 이 칸 없이 판단)
function readItems_() {
  var out = {};
  try {
    var sh = SpreadsheetApp.openById(CFG.INTAKE_ID).getSheetByName('DMS품목');
    if (!sh || sh.getLastRow() < 2) return out;
    var vals = sh.getRange(2, 1, sh.getLastRow() - 1, 5).getValues();
    vals.forEach(function (r) {
      var ro = String(r[0] || '').trim(), nm = String(r[4] || '').trim();
      if (/^RO/.test(ro) && nm) out[ro] = nm;
    });
  } catch (err) { Logger.log('DMS품목 읽기 실패: ' + err); }
  return out;
}

function readBp_() {
  var out = { cs: {}, dms: {}, paint: {}, work: {}, notes: null };
  try { out.notes = readBpNotes_(); } catch (err) { Logger.log('부서 전달사항 읽기 실패(지난 값 유지): ' + err); }
  try {
    var cs = SpreadsheetApp.openById(BP_ID).getSheetByName('Car Stock통합'), HR = 13;
    var n = cs.getLastRow() - HR;
    if (n > 0) {
      var W = cs.getLastColumn(), h = cs.getRange(HR, 1, 1, W).getValues()[0].map(function (x) { return String(x).trim(); });
      var T = cs.getRange(HR + 1, 1, n, W).getDisplayValues();
      var c = function (nm) { return h.indexOf(nm); };
      var iRo = c('RO번호'), iB = c('판금작업자'), iP = c('도장작업자'), iG = c('작업진행현황'), iD = c('작업상세진행현황'), iX = c('추가작업/BODY');
      T.forEach(function (r) {
        var ro = String(r[iRo] || '').trim(); if (!ro) return;
        var g = function (j) { return j >= 0 ? String(r[j] || '').replace(/\s+/g, ' ').trim() : ''; };
        out.cs[ro] = { body: g(iB), paint: g(iP), prog: [g(iG), g(iD), g(iX) ? '추가 ' + g(iX) : ''].filter(String).join(' · ') };
      });
    }
  } catch (err) { Logger.log('BP 시트 읽기 실패: ' + err); }
  try {
    var ss = SpreadsheetApp.openById(CFG.INTAKE_ID);
    var dw = ss.getSheetByName('DMS작업');
    if (dw && dw.getLastRow() > 1) {
      dw.getRange(2, 1, dw.getLastRow() - 1, 10).getDisplayValues().forEach(function (r) {
        var ro = String(r[0]).trim(); if (!ro) return;
        // (11/26) 작업내용: DMS 작업명을 부서별로 모음 ('Body - 후범퍼 보수' → 판금: 후범퍼 보수)
        var nm = String(r[5] || '').replace(/^\s*(Body|Paint|IR)\s*-\s*/i, '').replace(/\s+/g, ' ').trim();
        if (nm) {
          var dep = String(r[2]).trim(), lab = dep === '판' ? '판금' : dep === '도' ? '도장' : dep;
          var w = out.work[ro] || (out.work[ro] = { order: [], by: {} });
          if (!w.by[lab]) { w.by[lab] = []; w.order.push(lab); }
          nm.split(/\s*\/\s*/).forEach(function (x) { if (x && w.by[lab].indexOf(x) < 0) w.by[lab].push(x); });
        }
        if (String(r[4]).trim() !== '작업중') return;
        var bay = String(r[9] || '').split('-').pop();
        var s = String(r[2]).trim() + ' ' + String(r[3]).trim() + (bay && /\d/.test(bay) ? '(' + bay + ')' : '');
        out.dms[ro] = out.dms[ro] ? (out.dms[ro].indexOf(s) < 0 ? out.dms[ro] + ', ' + s : out.dms[ro]) : s;
      });
      out.workOk = Object.keys(out.work).length > 0;     // DMS작업 탭을 제대로 읽음 (카톡)
    }
    var ps = ss.getSheetByName('도장부 시트');
    if (ps && ps.getLastRow() >= 4) {
      ps.getRange(4, 2, Math.min(600, ps.getLastRow() - 3), 4).getDisplayValues().forEach(function (r) {
        var ro = String(r[0]).trim(), st = String(r[3]).trim();
        if (ro && st && !(ro in out.paint)) out.paint[ro] = st;      // 위쪽(최근) 줄이 우선
      });
    }
  } catch (err) { Logger.log('DMS작업·도장부 읽기 실패: ' + err); }
  return out;
}
/* (11/26 사용자 결정) 작업완료는 세차방에 올라온 차만. 세차방 감시 프로그램이 [계양]26년 사고 입고리스트 O열(작업완료)에 체크하므로
 * 그 칸만 RO번호로 읽음 (입고리스트의 다른 칸은 쓰지 않음). 같은 RO가 여러 줄이면 하나라도 체크면 완료. */
function readWashDone_() {
  // (12/03) 입고리스트 대신 이 시트 '세차완료' 탭을 읽음 (세차체크.js). ro: RO번호로 체크된 것 / car: RO 없이 옮겨 온 옛 체크 → 차량번호: 입고일(ms) 목록
  var out = { ro: {}, car: {}, info: {} };   // info: 예전엔 입고리스트 작업내용·차종 (입고 카톡용) — 입고리스트를 안 쓰므로 비움 → 카톡은 DMS 값으로
  washRead_().forEach(function (w) {
    if (w.ro) out.ro[w.ro] = true;
    if ((!w.ro || w.seed) && w.car && w.day) (out.car[w.car] = out.car[w.car] || []).push(w.day);
  });
  return out;
}
// 세차방 완료인지: RO번호가 같거나, 차량번호가 같고 입고리스트 입고일이 DMS 접수일 앞뒤 14일 안
function isWashed_(wash, ro, car, inDay) {
  if (wash.ro[ro]) return true;
  var ds = wash.car[String(car || '').replace(/\s+/g, '')];
  if (!ds || !inDay) return false;
  return ds.some(function (t) { return Math.abs(t - inDay.getTime()) <= 14 * 864e5; });
}

/* 글 길이로 줄 높이 계산: 줄바꿈 칸마다 (글 폭 ÷ 칸 폭) 줄 수 → 가장 많은 줄 수 × 17px. 같은 높이끼리 묶어서 한 번에 */
function textPx_(s) {
  var w = 0; s = String(s || '');
  for (var i = 0; i < s.length; i++) { var c = s.charCodeAt(i); w += (c >= 0xAC00 && c <= 0xD7A3) || c > 0x2E80 ? 13.4 : (' .,:;|!il'.indexOf(s[i]) >= 0 ? 4 : 7.8); }
  return w;
}
function fitRowHeights_(sh, D, v) {
  var idx = WRAP.map(function (c) { return COLS.indexOf(c); }).filter(function (i) { return i >= 0; });
  var widths = idx.map(function (i) { return (WIDTHS[COLS[i]] || 80) - 8; });
  var hs = v.map(function (row) {
    var lines = 1;
    idx.forEach(function (i, k) {
      var n = String(row[i] == null ? '' : row[i]).split('\n').reduce(function (a, part) { return a + Math.max(1, Math.ceil(textPx_(part) / widths[k])); }, 0);
      if (n > lines) lines = n;
    });
    return Math.min(240, Math.max(24, lines * 17 + 7));
  });
  for (var s = 0; s < hs.length; ) {
    var e = s; while (e + 1 < hs.length && hs[e + 1] === hs[s]) e++;
    sh.setRowHeights(D + s, e - s + 1, hs[s]);
    s = e + 1;
  }
}
/* (11/26) 담당SA 탭에서 노란 칸을 바꾸면 통합목록의 같은 RO 줄 같은 칸에 바로 옮겨 적음 (단순 트리거 onEdit) */
function onEdit(e) {
  try {
    if (!e || !e.range) return;
    var sh = e.range.getSheet(), name = sh.getName();
    if (SA_NAMES.indexOf(name) < 0) return;
    var r0 = e.range.getRow(), c0 = e.range.getColumn(), nr = e.range.getNumRows(), nc = e.range.getNumColumns();
    if (r0 + nr - 1 <= SA_HEAD) return;
    var head = sh.getRange(SA_HEAD, 1, 1, sh.getLastColumn()).getValues()[0].map(function (x) { return String(x).trim(); });
    var iRo = head.indexOf('RO번호'); if (iRo < 0) return;
    var main = e.source.getSheetByName(CFG.MAIN), H = MAIN_HEAD;
    var mh = main.getRange(H, 1, 1, main.getLastColumn()).getValues()[0].map(function (x) { return String(x).trim(); });
    var mRo = mh.indexOf('RO번호'), mn = main.getLastRow() - H;
    if (mRo < 0 || mn < 1) return;
    var ros = main.getRange(H + 1, mRo + 1, mn, 1).getValues().map(function (x) { return String(x[0]).trim(); });
    var vals = e.range.getValues(), keys = sh.getRange(r0, iRo + 1, nr, 1).getValues();
    for (var i = 0; i < nr; i++) {
      if (r0 + i <= SA_HEAD) continue;
      var ro = String(keys[i][0]).trim(); if (!ro) continue;
      var mi = ros.indexOf(ro); if (mi < 0) continue;
      for (var j = 0; j < nc; j++) {
        var hname = head[c0 - 1 + j];
        if (SA_KEEP.indexOf(hname) < 0) continue;         // SA 입력 칸만 (노란 칸 + 일반/리콜 칸)
        var mc = mh.indexOf(hname); if (mc < 0) continue;
        main.getRange(H + 1 + mi, mc + 1).setValue(vals[i][j]);
      }
    }
  } catch (err) { Logger.log('SA 탭 입력 옮기기 실패: ' + err); }
}
function writeMain_(rows) { writeList_(CFG.MAIN, rows); }

// 칸이 모자라면 오른쪽에 붙임 (COLS가 늘었을 때)
function ensureCols_(sh, n) {
  if (sh.getMaxColumns() < n) sh.insertColumnsAfter(sh.getMaxColumns(), n - sh.getMaxColumns());
}

function writeList_(name, rows) {
  var sh = SpreadsheetApp.getActive().getSheetByName(name);
  ensureCols_(sh, COLS.length);
  var H = hr_(sh), D = H + 1;
  var n = sh.getLastRow(), W = Math.max(sh.getLastColumn(), COLS.length);
  // 통합목록: 요약 줄(1~H-1)은 남기고 머리글부터 지움. 옛 구성(머리글 1행)에서 넘어올 때는 1행부터 지운 뒤 요약을 새로 씀
  var isMain = name === CFG.MAIN, fresh = isMain && String(sh.getRange(1, 1).getValue()) !== TOP_TITLE;
  var clr = fresh ? 1 : D;
  if (n >= clr) sh.getRange(clr, 1, n - clr + 1, W).clearContent();
  if (fresh) { sh.getRange(1, 1, H, W).clearDataValidations(); PropertiesService.getScriptProperties().setProperty(TG.PROP, ''); }   // 타겟 칸도 지워졌으니 '타겟' 탭 값으로 되살림
  sh.getRange(H, 1, 1, COLS.length).setValues([COLS]);
  if (isMain) writeTopSummary_(sh);
  if (H > 1) sh.showColumns(1, BOX_END);   // (11/30) 위 현황판이 걸쳐 있는 칸은 숨겨져 있으면 다시 보이게 (숨기면 현황판이 잘림)
  var ccs = CHECK_COLS.map(function (c) { return COLS.indexOf(c) + 1; }), used = H + rows.length;   // 체크박스는 차가 있는 줄에만
  ccs.forEach(function (cc) {
    if (sh.getMaxRows() > used) sh.getRange(used + 1, cc, sh.getMaxRows() - used, 1).removeCheckboxes();
    sh.getRange(H, cc).removeCheckboxes();   // 머리글 줄만. 위 현황판 줄은 합친 칸이 있어 건드리지 않음 (styleTop_ 이 지움)
  });
  if (!rows.length) return;
  if (sh.getMaxRows() < used) sh.insertRowsAfter(sh.getMaxRows(), used - sh.getMaxRows());
  var v = rows.map(function (o) { return COLS.map(function (c) { return o[c] === undefined ? '' : o[c]; }); });
  sh.getRange(D, 1, v.length, COLS.length).setNumberFormat('@');
  ccs.forEach(function (cc) { sh.getRange(D, cc, v.length, 1).setNumberFormat('General'); });   // 체크박스 칸은 참/거짓 그대로
  sh.getRange(D, 1, v.length, COLS.length).setValues(v);
  ccs.forEach(function (cc) { sh.getRange(D, cc, v.length, 1).insertCheckboxes(); });
  fitRowHeights_(sh, D, v);   // 줄바꿈 칸 글이 잘리지 않게 줄 높이를 글 길이로 계산해 맞춤 (시트 자동 맞춤이 안 먹어서)
}

/* (11/26) 정산 현황 대수: 가정산 안 함 / 가정산만(인보이스 전) / 오늘·이번 달 인보이스 완료 */
function settleCounts_(D, saName) {
  var P = '$' + L_('가정산·인보이스') + '$' + D + ':$' + L_('가정산·인보이스'), B = '$' + L_('차량번호') + '$' + D + ':$' + L_('차량번호');
  var DP = "'" + CFG.DONE + "'!$" + L_('가정산·인보이스') + '$2:$' + L_('가정산·인보이스'), DC = "'" + CFG.DONE + "'!$" + L_('담당SA') + '$2:$' + L_('담당SA');
  var who = saName ? ',' + DC + ',"' + saName + '"' : '';
  return [
    ['가정산 안 함', '=COUNTIFS(' + B + ',"<>",' + P + ',"가정산 -*")'],
    ['인보이스 완료 (세차방 전)', '=COUNTIFS(' + B + ',"<>",' + P + ',"*인보이스 *",' + P + ',"<>*인보이스 -*")'],
    ['가정산만 (인보이스 전)', '=COUNTIFS(' + B + ',"<>",' + P + ',"<>가정산 -*",' + P + ',"*인보이스 -*")'],
    // 인보이스 완료는 완료차량 탭 + 이 표(인보이스는 됐지만 세차방 전이라 아직 목록에 있는 차) 둘 다 셈
    ['오늘 인보이스 완료', '=COUNTIFS(' + DP + ',"*인보이스 "&TEXT(TODAY(),"mm/dd")&"*"' + who + ')+COUNTIFS(' + B + ',"<>",' + P + ',"*인보이스 "&TEXT(TODAY(),"mm/dd")&"*")'],
    ['이번 달 인보이스 완료', '=COUNTIFS(' + DP + ',"*인보이스 "&TEXT(TODAY(),"mm")&"/*"' + who + ')+COUNTIFS(' + B + ',"<>",' + P + ',"*인보이스 "&TEXT(TODAY(),"mm")&"/*")']
  ];
}

/* ---------------- 담당SA 탭 맨 위 현황 (1~3행, 고정) ---------------- */
// (11/30) 정산 현황은 구역별 표(A~G) 바로 옆 정해진 자리(I~O)에 칸을 합쳐서 둠.
// 예전에는 '작업내용' 칸 위(오른쪽 멀리)에 둬서, 앞에 칸이 늘면 화면 밖으로 밀리고 숨긴 칸에 걸려 대수가 안 보였음
var BOX = { c: 9, w: 4, n: 13, nw: 3 };    // 이름 I~L, 대수 M~O (1부터 센 칸 번호)
var BOX_END = BOX.n + BOX.nw - 1;
function blankRow_(w) { var a = []; for (var i = 0; i < w; i++) a.push(''); return a; }

function writeSaTop_(sh, name) {
  var D = SA_HEAD + 1, S = BOX.c - 1, N = BOX.n - 1, W = BOX_END;
  function rg(c) { return '$' + L_(c) + '$' + D + ':$' + L_(c); }
  var A = rg('구역'), G = rg('숙박일');
  var v = []; for (var r = 0; r < TOP_ROWS; r++) v.push(blankRow_(W));
  v[0][0] = name + ' 담당 현황';
  v[0][S] = '="갱신 "&IFERROR(TEXT(\'' + CFG.SET + '\'!B5,"m/d hh:mm"),\'' + CFG.SET + '\'!B5)&"  ·  통합목록과 같이 갱신"';
  ['구역', '금일입고', '작업중', '선마감', '세차·출고대기', '합계', '7일 이상'].forEach(function (x, i) { v[1][i] = x; });
  v[2][0] = '대수';
  ['B', 'C', 'D', 'E'].forEach(function (col, i) { v[2][1 + i] = '=COUNTIF(' + A + ',' + col + '$2)'; });
  v[2][5] = '=SUM(B3:E3)';
  v[2][6] = '=SUMPRODUCT(IFERROR(VALUE(' + G + '),0)>=7)';
  v[1][S] = '정산 현황'; v[1][N] = '대수';
  settleCounts_(D, name).forEach(function (c, k) { v[2 + k][S] = c[0]; v[2 + k][N] = c[1]; });
  var rg = sh.getRange(1, 1, v.length, W);
  rg.breakApart();           // 합친 칸을 풀고 씀 (다시 합치는 것은 뒤이어 부르는 styleTop_)
  rg.setValues(v);
  renderTargets_(sh);
}
// 정산 현황 줄마다 이름 칸(I~L)·대수 칸(M~O) 합치기
function mergeBox_(sh) {
  for (var i = 2; i <= TOP_ROWS; i++) {
    sh.getRange(i, BOX.c, 1, BOX.w).merge();
    sh.getRange(i, BOX.n, 1, BOX.nw).merge();
  }
}
function styleSaTop_(sh) { styleTop_(sh, SA_HEAD, 1, SA_TAB_COLOR); }

/* ---------------- 통합목록 맨 위 현황판 (1~7행, 고정) ---------------- */
// 담당SA별 표(A~G) + 정산 현황(I~O 합친 칸, 세로 목록). 머리글은 8행, 차는 9행부터. 담당SA 탭도 같은 모양.
var TOP_TITLE = '계양 B/P SA 통합 현황';
function topCells_() {
  var D = MAIN_HEAD + 1, S = BOX.c - 1, N = BOX.n - 1, W = BOX_END;
  function rg(c) { return '$' + L_(c) + '$' + D + ':$' + L_(c); }
  var A = rg('구역'), C = rg('담당SA'), G = rg('숙박일');
  var v = [];
  for (var r = 0; r < TOP_ROWS; r++) v.push(blankRow_(W));
  v[0][0] = TOP_TITLE;
  v[0][S] = '="갱신 "&IFERROR(TEXT(\'' + CFG.SET + '\'!B5,"m/d hh:mm"),\'' + CFG.SET + '\'!B5)&"  ·  10분마다 자동"';
  ['담당SA', '금일입고', '작업중', '선마감', '세차·출고대기', '합계', '7일 이상'].forEach(function (x, i) { v[1][i] = x; });
  v[1][S] = '정산 현황'; v[1][N] = '대수';
  SA_NAMES.forEach(function (s, k) {
    var row = 3 + k;
    v[2 + k][0] = s;
    ['B', 'C', 'D', 'E'].forEach(function (col, j) { v[2 + k][1 + j] = '=COUNTIFS(' + C + ',$A' + row + ',' + A + ',' + col + '$2)'; });
    v[2 + k][5] = '=SUM(B' + row + ':E' + row + ')';
    v[2 + k][6] = '=SUMPRODUCT((' + C + '=$A' + row + ')*(IFERROR(VALUE(' + G + '),0)>=7))';
  });
  var tr = 3 + SA_NAMES.length;
  v[tr - 1][0] = '전체';
  ['B', 'C', 'D', 'E'].forEach(function (col, j) { v[tr - 1][1 + j] = '=COUNTIF(' + A + ',' + col + '$2)'; });
  v[tr - 1][5] = '=SUM(B' + tr + ':E' + tr + ')';
  v[tr - 1][6] = '=SUMPRODUCT(IFERROR(VALUE(' + G + '),0)>=7)';
  settleCounts_(D, '').forEach(function (c, k) { v[2 + k][S] = c[0]; v[2 + k][N] = c[1]; });
  return v;
}
// 칸에 이미 같은 글·수식이 있는지
function sameCells_(rg, v) {
  var cur = rg.getFormulas(), vals = rg.getValues();
  return v.every(function (row, r) {
    return row.every(function (x, c) { var want = String(x); return want === (want.charAt(0) === '=' ? cur[r][c] : String(vals[r][c])); });
  });
}
function writeTopSummary_(sh) {
  var v = topCells_(), rg = sh.getRange(1, 1, v.length, v[0].length);
  if (!sameCells_(rg, v)) {
    rg.breakApart();                              // 합친 칸을 풀고 쓴 뒤 다시 합침
    rg.setValues(v);                              // 이미 같으면 다시 안 씀
    mergeBox_(sh);
    var W = v[0].length, mc = sh.getMaxColumns();   // 예전 현황판(확인 필요·정산 현황)이 오른쪽에 남아 있으면 지움
    if (mc > W) sh.getRange(1, W + 1, v.length, mc - W).clearContent();
  }
}
function styleTopSummary_(sh) { styleTop_(sh, MAIN_HEAD, SA_NAMES.length + 1, NAVY); }

// 위 현황판 서식 (통합목록·담당SA 탭 공통). nr = 왼쪽 표의 값 줄 수 (통합목록 5줄: SA 4명+전체, SA 탭 1줄)
function styleTop_(sh, HEAD, nr, titleColor) {
  var n = COLS.length, h = HEAD - 1;
  var top = sh.getRange(1, 1, h, n);
  top.breakApart();
  top.setBackground('#FFFFFF').setFontColor('#000000').setFontWeight('normal').setFontSize(11).setFontFamily('Arial')
    .setVerticalAlignment('middle').setHorizontalAlignment('center').setWrapStrategy(SpreadsheetApp.WrapStrategy.CLIP)
    .setBorder(false, false, false, false, false, false).clearDataValidations();
  try { top.removeCheckboxes(); } catch (e) {}
  sh.getRange(1, 1).setFontSize(16).setFontColor(titleColor).setFontWeight('bold').setHorizontalAlignment('left').setWrapStrategy(SpreadsheetApp.WrapStrategy.OVERFLOW);
  sh.getRange(1, BOX.c).setFontSize(10).setFontColor(DEPT_READ.gray).setHorizontalAlignment('left').setWrapStrategy(SpreadsheetApp.WrapStrategy.OVERFLOW);
  // 구역별 표 (A~G)
  sh.getRange(2, 1, 1, 7).setBackground(NAVY).setFontColor('#FFFFFF').setFontWeight('bold').setFontSize(10).setWrapStrategy(SpreadsheetApp.WrapStrategy.WRAP);
  sh.getRange(2, 2).setBackground('#2E75B6'); sh.getRange(2, 4).setBackground('#7030A0'); sh.getRange(2, 5).setBackground('#548235');
  sh.getRange(3, 1, nr, 1).setFontWeight('bold');
  sh.getRange(3, 2, nr, 6).setFontSize(13).setFontWeight('bold');
  if (nr > 1) sh.getRange(2 + nr, 1, 1, 7).setBackground('#D9E1F2');
  sh.getRange(2, 1, nr + 1, 7).setBorder(true, true, true, true, true, true, '#BFBFBF', SpreadsheetApp.BorderStyle.SOLID);
  // 정산 현황 (I~L 이름, M~O 대수를 줄마다 합침)
  mergeBox_(sh);
  var bw = BOX.w + BOX.nw;
  sh.getRange(2, BOX.c, 1, bw).setBackground('#375623').setFontColor('#FFFFFF').setFontWeight('bold');
  sh.getRange(3, BOX.c, TOP_ROWS - 2, BOX.w).setHorizontalAlignment('left').setFontWeight('bold');
  sh.getRange(3, BOX.n, TOP_ROWS - 2, BOX.nw).setFontSize(13).setFontWeight('bold');
  sh.getRange(2, BOX.c, TOP_ROWS - 1, bw).setBorder(true, true, true, true, true, true, '#BFBFBF', SpreadsheetApp.BorderStyle.SOLID);
  var rules = sh.getConditionalFormatRules().filter(function (x) {
    return !x.getRanges().some(function (r) { return r.getRow() < HEAD; });
  });
  rules.push(SpreadsheetApp.newConditionalFormatRule().whenNumberGreaterThan(0).setFontColor('#C00000')
    .setRanges([sh.getRange(3, 7, nr, 1)]).build());
  sh.setConditionalFormatRules(rules);
  sh.setRowHeight(1, 34);
  sh.setRowHeight(2, 42);
  for (var r = 3; r <= TOP_ROWS; r++) sh.setRowHeight(r, 26);
  styleTargets_(sh);
}
/* ---------------- 보기 좋게 (formatAll) ---------------- */

// (12/02 사용자 요청) 14·16인치 화면에서 가로 스크롤이 줄도록 전체 폭을 줄임 (가독성 위해 글자 크기는 그대로, 줄바꿈으로 흡수).
// 맨 위 현황판이 걸친 A~O 칸은 합친 칸 글자가 잘리지 않을 만큼만 줄임 (담당SA 66·세차 칸 등). 되돌리기: 09_clasp\백업\sa_Code.js.bak_1202width
var WIDTHS = { '구역': 84, '차량번호': 84, '담당SA': 80, '모델/컬러': 110, '차종코드': 56, '차량위치': 66, '작업위치': 100, '입고일시': 80, '출고예정': 80, '숙박일': 46, '작업완료': 52, '컬러코드': 70, 'F/L': 36, 'XEV': 36, 'Recall': 44,
  '작업내용': 260, '고객합의·전달사항': 200, '판금 전달사항': 130, '도장 전달사항': 130, 'IR 전달사항': 130, '지불구분': 60, '보험사1': 64, '보험사2': 64, '접수번호': 100, '면책금': 56,
  'RO상태(DMS)': 84, 'RO번호': 100,   // 일반/리콜 칸 폭은 아래 WIDTHS[GEN_COL] (옛 렌트 64 → 글을 적는 칸이라 130)
  '고객명': 70, '노트의견(DMS 원문)': 220, '테크니션': 80, '입고리스트 행': 60, '갱신': 64, '가정산·인보이스': 110,
  '판금작업자': 70, '도장작업자': 70, 'BP 진행': 100, '지금 작업(DMS)': 110, '도장 상태': 64 };
WIDTHS[GEN_COL] = 130;
var WRAP = ['작업위치', '작업내용', '고객합의·전달사항', '판금 전달사항', '도장 전달사항', 'IR 전달사항', 'BP 진행', '지금 작업(DMS)',
  '모델/컬러', '접수번호', GEN_COL, '보험사1', '보험사2', '판금작업자', '도장작업자', 'RO상태(DMS)', '테크니션', '가정산·인보이스'];   // (11/26) 글자 잘림 점검 후 줄바꿈 추가
var NAVY = '#1F3864';

function colLetter_(i) { var s = ''; i++; while (i > 0) { var m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; }
function L_(name) { return colLetter_(COLS.indexOf(name)); }

function styleList_(sh, isMain) {
  var rows = 1000, n = COLS.length, H = hr_(sh), D = H + 1, R = rows - H;
  ensureCols_(sh, n);
  if (sh.getMaxRows() < rows) sh.insertRowsAfter(sh.getMaxRows(), rows - sh.getMaxRows());
  if (sh.getMaxColumns() > n) sh.deleteColumns(n + 1, sh.getMaxColumns() - n);
  var all = sh.getRange(H, 1, rows - H + 1, n);
  all.setBackground(null).setFontColor(null).setFontWeight('normal').setHorizontalAlignment(null);   // 칸이 옮겨져도 예전 자리 서식이 남지 않게
  sh.getRange(H, 1, 1, n).clearNote();                  // 머리글 메모도 예전 자리 것은 지우고 아래에서 다시 붙임
  all.setFontFamily('Arial').setFontSize(10).setVerticalAlignment('middle').setWrapStrategy(SpreadsheetApp.WrapStrategy.CLIP);
  // 머리글: 묶음별 색
  var head = sh.getRange(H, 1, 1, n);
  head.setFontWeight('bold').setFontColor('#FFFFFF').setBackground(NAVY).setHorizontalAlignment('center')
    .setWrapStrategy(SpreadsheetApp.WrapStrategy.WRAP);
  sh.getRange(H, COLS.indexOf('지불구분') + 1, 1, 6).setBackground('#833C0B');          // 보험
  SA_INPUT.forEach(function (c) { sh.getRange(H, COLS.indexOf(c) + 1).setBackground(DEPT_READ.gold); });   // SA 입력
  NOTE_COLS.forEach(function (c) {                                                       // 부서 전달사항 (작업현황 부서 탭에서 적은 글)
    sh.getRange(H, COLS.indexOf(c) + 1).setBackground(NOTE_COLOR[c]).setNote('계양B/P작업현황의 부서 탭에서 적은 글을 보여 줌 (10분마다). 여기서 고쳐도 다시 써집니다.');
  });
  ['차종코드', '차량위치', '작업위치'].forEach(function (c) { sh.getRange(H, COLS.indexOf(c) + 1).setBackground('#1F6F8B'); });   // IWS
  sh.getRange(H, COLS.indexOf('차종코드') + 1).setNote('IWS에서 자동 (여기서 고쳐도 다시 써짐)');
  sh.getRange(H, COLS.indexOf('컬러코드') + 1).setNote('SA가 적은 값이 먼저, 빈칸은 IWS 컬러코드로 채움');
  sh.getRange(H, COLS.indexOf(GEN_COL) + 1).setNote('일반/리콜 관련 작업내용을 SA가 직접 적는 칸. 10분 갱신에 지워지지 않고 RO번호 기준으로 보존됩니다 (담당SA 탭에서 적어도 통합목록에 옮겨짐).');
  sh.getRange(H, COLS.indexOf('차량위치') + 1).setNote('IWS 카스탁의 현재위치 (베이 지정이면 베이 코드, 아니면 주차 위치). IWS 재고에서 빠졌거나 24시간 넘게 수신이 없으면 빈칸');
  sh.getRange(H, COLS.indexOf('작업위치') + 1).setNote('지금 IWS 출근(작업) 중인 베이·작업자. 베이 없이 찍은 기록은 층만 표시. 작업 중이 아니면 빈칸');
  sh.getRange(H, COLS.indexOf('판금작업자') + 1, 1, 5).setBackground('#375623');        // BP 진행 (계양B/P작업현황에서)
  sh.getRange(H, COLS.indexOf('판금작업자') + 1).setNote(DEPT_BP_NOTE);
  sh.getRange(H, COLS.indexOf('테크니션') + 1, 1, n - COLS.indexOf('테크니션')).setBackground('#595959'); // 참고
  sh.setRowHeight(H, 42);
  sh.setFrozenRows(H); sh.setFrozenColumns(2);
  COLS.forEach(function (c, i) { sh.setColumnWidth(i + 1, WIDTHS[c] || 80); });
  WRAP.forEach(function (c) { sh.getRange(D, COLS.indexOf(c) + 1, R, 1).setWrapStrategy(SpreadsheetApp.WrapStrategy.WRAP); });
  ['구역', '담당SA', '차종코드', '컬러코드', '차량위치', '입고일시', '출고예정', '숙박일', 'F/L', 'XEV', 'Recall', '작업완료', '지불구분', '면책금']
    .forEach(function (c) { sh.getRange(D, COLS.indexOf(c) + 1, R, 1).setHorizontalAlignment('center'); });
  sh.getRange(D, COLS.indexOf('차량번호') + 1, R, 1).setFontWeight('bold');
  // (11/26) 구역·담당SA 탭(FILTER로 보여 주는 탭)도 작업완료 칸을 체크박스로 보이게 (보기용 — 여기서 누르지 말 것)
  if (!isMain && sh.getName() !== CFG.DONE && SA_NAMES.indexOf(sh.getName()) < 0 && !MARK_TABS.some(function (m) { return m.name === sh.getName(); })) {
    // 체크박스 규칙은 두지 않음 (✔ 글자로 보임 — setFilterFormulas_ 참고). 예전에 넣은 규칙·FALSE 값은 지움
    CHECK_COLS.forEach(function (c) {
      var ckr = sh.getRange(D, COLS.indexOf(c) + 1, R, 1);
      ckr.clearDataValidations(); ckr.clearContent(); ckr.setFontColor('#375623').setFontWeight('bold');
    });
    sh.getRange(H, COLS.indexOf('작업완료') + 1).setNote('✔ = 작업완료 (DMS End Control 요청 이후 자동). 체크는 통합목록에 체크박스로 보입니다.');
  }
  // 줄 무늬
  sh.getBandings().forEach(function (b) { b.remove(); });
  sh.getRange(D, 1, R, n).applyRowBanding(SpreadsheetApp.BandingTheme.LIGHT_GREY, false, false);
  sh.getRange(H, COLS.indexOf('지불구분') + 1).setNote('입고리스트에 적힌 값이 먼저, 빈칸만 DMS 노트의견에서 나눠 채움. 주황색 = 보험 정보 없음(확인 필요).');
  sh.getRange(H, COLS.indexOf('숙박일') + 1).setNote('입고 후 지난 날수. 7일 이상 연주황, 14일 이상 빨강.');
  sh.getRange(H, COLS.indexOf('출고예정') + 1).setNote('파랑 = 오늘 출고 예정.');
  // 조건부 서식
  var A = 'A' + D + ':A' + rows, r2 = function (c) { return sh.getRange(L_(c) + D + ':' + L_(c) + rows); };
  var a = '$' + L_('구역') + D, g = '$' + L_('숙박일') + D, f = '$' + L_('출고예정') + D, j = '$' + L_('지불구분') + D;
  var rules = [
    ['금일입고', '#DDEBF7', '#1F4E79'], ['작업중', '#FFFFFF', '#000000'], ['선마감', '#E4DFEC', '#5B2C83'], ['세차·출고대기', '#E2EFDA', '#375623'],
    ['완료', '#EDEDED', '#595959']
  ].map(function (x) {
    return SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo(x[0]).setBackground(x[1]).setFontColor(x[2]).setBold(true)
      .setRanges([sh.getRange(A)]).build();
  });
  rules.push(SpreadsheetApp.newConditionalFormatRule().whenFormulaSatisfied('=IFERROR(VALUE(' + g + ')>=14,FALSE)')
    .setBackground('#F8CBAD').setFontColor('#C00000').setBold(true).setRanges([r2('숙박일')]).build());
  rules.push(SpreadsheetApp.newConditionalFormatRule().whenFormulaSatisfied('=IFERROR(VALUE(' + g + ')>=7,FALSE)')
    .setBackground('#FCE4D6').setRanges([r2('숙박일')]).build());
  rules.push(SpreadsheetApp.newConditionalFormatRule().whenFormulaSatisfied('=AND(' + f + '<>"",' + f + '=TEXT(TODAY(),"m/d"))')
    .setBackground('#BDD7EE').setFontColor('#1F4E79').setBold(true).setRanges([r2('출고예정')]).build());
  rules.push(SpreadsheetApp.newConditionalFormatRule().whenFormulaSatisfied('=AND(' + a + '<>"",' + a + '<>"세차·출고대기",' + a + '<>"완료",' + j + '="")')
    .setBackground('#FFD966').setRanges([sh.getRange(L_('지불구분') + D + ':' + L_('접수번호') + rows)]).build());
  if (isMain) rules.push(SpreadsheetApp.newConditionalFormatRule().whenFormulaSatisfied('=$' + L_('차량번호') + D + '<>""')
    .setBackground('#FFF2CC').setRanges(SA_INPUT.map(function (c) { return sh.getRange(D, COLS.indexOf(c) + 1, R, 1); })).build());   // SA 입력 칸 (노란색)
  sh.setConditionalFormatRules(rules);
  deptStyleSheet_(sh);                                   // (12/01) 부서색 머리글·'BP 진행' 칸 (부서색.js)
  if (sh.getName() === CFG.MAIN) styleTopSummary_(sh);       // 통합목록 위 현황판 (조건부 서식을 덧붙이므로 맨 뒤에)
  else if (H > 1) styleSaTop_(sh);
}

function buildBoard_() {
  var ss = SpreadsheetApp.getActive();
  var sh = ss.getSheetByName('현황판') || ss.insertSheet('현황판', 0);
  sh.clear(); sh.clearConditionalFormatRules();
  var M = "'" + CFG.MAIN + "'!";
  var A = M + '$' + L_('구역') + '$' + (MAIN_HEAD + 1) + ':$' + L_('구역');
  var C = M + '$' + L_('담당SA') + '$' + (MAIN_HEAD + 1) + ':$' + L_('담당SA');
  var G = M + '$' + L_('숙박일') + '$' + (MAIN_HEAD + 1) + ':$' + L_('숙박일');
  var F = M + '$' + L_('출고예정') + '$' + (MAIN_HEAD + 1) + ':$' + L_('출고예정');
  var J = M + '$' + L_('지불구분') + '$' + (MAIN_HEAD + 1) + ':$' + L_('지불구분');
  var I = M + '$' + L_('고객합의·전달사항') + '$' + (MAIN_HEAD + 1) + ':$' + L_('고객합의·전달사항');
  var B = M + '$' + L_('차량번호') + '$' + (MAIN_HEAD + 1) + ':$' + L_('차량번호');
  var v = [
    ['계양 B/P SA 통합 현황', null, null, null, null, null, null],
    ['="갱신 "&IFERROR(TEXT(\'' + CFG.SET + '\'!B5,"m/d hh:mm"),\'' + CFG.SET + '\'!B5)&"  ·  DMS 15분마다 자동 반영"', null, null, null, null, null, null],
    [null, null, null, null, null, null, null],
    ['구역별 대수', '금일입고', '작업중', '선마감', '세차·출고대기', '합계 (Car Stock)', null],
    ['전체', '=COUNTIF(' + A + ',B$4)', '=COUNTIF(' + A + ',C$4)', '=COUNTIF(' + A + ',D$4)', '=COUNTIF(' + A + ',E$4)', '=SUM(B5:E5)', null],
    [null, null, null, null, null, null, null],
    ['담당SA별', '금일입고', '작업중', '선마감', '세차·출고대기', '합계', '7일 이상'],
  ];
  var sas = ['장성환', '장용천', '이승윤', '양영준'];
  sas.forEach(function (s, k) {
    var r = 8 + k;
    v.push([s, '=COUNTIFS(' + C + ',$A' + r + ',' + A + ',B$7)', '=COUNTIFS(' + C + ',$A' + r + ',' + A + ',C$7)',
      '=COUNTIFS(' + C + ',$A' + r + ',' + A + ',D$7)', '=COUNTIFS(' + C + ',$A' + r + ',' + A + ',E$7)', '=SUM(B' + r + ':E' + r + ')',
      '=SUMPRODUCT((' + C + '=$A' + r + ')*(IFERROR(VALUE(' + G + '),0)>=7))']);
  });
  var tr = 8 + sas.length;
  v.push(['합계', '=SUM(B8:B' + (tr - 1) + ')', '=SUM(C8:C' + (tr - 1) + ')', '=SUM(D8:D' + (tr - 1) + ')', '=SUM(E8:E' + (tr - 1) + ')', '=SUM(F8:F' + (tr - 1) + ')', '=SUM(G8:G' + (tr - 1) + ')']);
  v.push([null, null, null, null, null, null, null]);
  var cr = tr + 2;
  v.push(['확인 필요', '대수', '설명', null, null, null, null]);
  v.push(['오늘 출고 예정', '=COUNTIF(' + F + ',TEXT(TODAY(),"m/d"))', '출고예정이 오늘인 차', null, null, null, null]);
  v.push(['14일 이상 체류', '=SUMPRODUCT(IFERROR(VALUE(' + G + '),0)>=14)', '입고 후 14일 넘은 차 (빨강)', null, null, null, null]);
  v.push(['보험 정보 없음', '=COUNTIFS(' + B + ',"<>",' + J + ',"",' + A + ',"<>세차·출고대기")', 'DMS 노트의견·입고리스트 둘 다 비어 있음 (주황)', null, null, null, null]);
  v.push(['고객 합의 내용 있음', '=COUNTIFS(' + B + ',"<>",' + I + ',"<>")', '작업자에게 전달할 내용이 있는 차', null, null, null, null]);
  sh.getRange(1, 1, v.length, 7).setValues(v.map(function (r) { return r.map(function (x) { return x === null ? '' : x; }); }));
  sh.getRange(1, 1, v.length, 7).setFontFamily('Arial').setFontSize(11).setVerticalAlignment('middle');
  sh.getRange('A1').setFontSize(18).setFontWeight('bold').setFontColor(NAVY);
  sh.getRange('A2').setFontColor('#7F7F7F').setFontSize(10);
  [4, 7, cr].forEach(function (r) {
    sh.getRange(r, 1, 1, r === cr ? 3 : 7).setBackground(NAVY).setFontColor('#FFFFFF').setFontWeight('bold').setHorizontalAlignment('center');
  });
  sh.getRange(4, 7).setBackground('#FFFFFF');
  sh.getRange('B4').setBackground('#2E75B6'); sh.getRange('D4').setBackground('#7030A0'); sh.getRange('E4').setBackground('#548235');
  sh.getRange('B7').setBackground('#2E75B6'); sh.getRange('D7').setBackground('#7030A0'); sh.getRange('E7').setBackground('#548235');
  sh.getRange(5, 1, 1, 6).setFontSize(16).setFontWeight('bold').setHorizontalAlignment('center');
  sh.getRange(8, 2, sas.length + 1, 6).setHorizontalAlignment('center');
  sh.getRange(tr, 1, 1, 7).setFontWeight('bold').setBackground('#D9E1F2');
  sh.getRange(8, 1, sas.length, 1).setFontWeight('bold');
  sh.getRange(cr + 1, 1, 4, 1).setFontWeight('bold');
  sh.getRange(cr + 1, 2, 4, 1).setFontSize(14).setFontWeight('bold').setHorizontalAlignment('center');
  sh.getRange(cr + 1, 3, 4, 1).setFontColor('#595959');
  sh.getRange(4, 1, 2, 6).setBorder(true, true, true, true, true, true, '#BFBFBF', SpreadsheetApp.BorderStyle.SOLID);
  sh.getRange(7, 1, sas.length + 2, 7).setBorder(true, true, true, true, true, true, '#BFBFBF', SpreadsheetApp.BorderStyle.SOLID);
  sh.getRange(cr, 1, 5, 3).setBorder(true, true, true, true, true, true, '#BFBFBF', SpreadsheetApp.BorderStyle.SOLID);
  sh.setColumnWidth(1, 150); for (var c = 2; c <= 7; c++) sh.setColumnWidth(c, 110); sh.setColumnWidth(3, 110);
  sh.getRange(cr + 1, 3, 4, 1).setWrapStrategy(SpreadsheetApp.WrapStrategy.OVERFLOW);
  sh.setRowHeight(5, 40);
  var rules = [SpreadsheetApp.newConditionalFormatRule().whenNumberGreaterThan(0).setFontColor('#C00000')
    .setRanges([sh.getRange(cr + 2, 2, 2, 1), sh.getRange(8, 7, sas.length + 1, 1)]).build()];
  sh.setConditionalFormatRules(rules);
  sh.setHiddenGridlines(true);
  sh.setTabColor(NAVY);
}

function formatAll() {
  var ss = SpreadsheetApp.getActive();
  ensureSheets_();
  migrateTop_();      // 편집기에서 이것만 먼저 돌려도 옛 머리글·차 줄을 타겟 칸으로 덮지 않게
  styleList_(ss.getSheetByName(CFG.MAIN), true);
  styleList_(ss.getSheetByName(CFG.DONE), false);
  MARK_TABS.forEach(function (m) { var s = ss.getSheetByName(m.name); styleList_(s, false); s.getRange(1, 1).setNote(m.col + ' 체크된 차 모음 (진행 중·완료 모두, 최근 입고가 위). 체크는 통합목록이나 담당SA 탭에서.'); });
  ss.getSheetByName(CFG.DONE).getRange(1, 1).setNote('작업완료와 정산(가정산·인보이스)이 둘 다 끝난 차. 지우지 않고 쌓아 둡니다 (최근 입고가 위). BP 시트가 함께 읽습니다.');
  SECTIONS.forEach(function (name) {
    var sh = ss.getSheetByName(name);
    styleList_(sh, false);
    setSectionFormulas_(sh, name);      // 머리글·FILTER 둘 다 마지막 칸까지 다시 씀
  });
  SA_NAMES.forEach(function (name) {
    var sh = ss.getSheetByName(name);
    // 위 현황판 자리(머리글 위)는 지우고 새로 씀 (예전 머리글·차 줄이 남지 않게)
    sh.getRange(1, 1, SA_HEAD - 1, sh.getMaxColumns()).clearContent();
    try { sh.getRange(1, 1, SA_HEAD - 1, sh.getMaxColumns()).removeCheckboxes(); } catch (e) {}
    // 옛 FILTER 수식이 남아 있으면 지움 (이제 refresh 가 값으로 씀)
    if (sh.getRange(SA_HEAD + 1, 1).getFormula()) sh.getRange(SA_HEAD, 1, sh.getMaxRows() - SA_HEAD + 1, sh.getMaxColumns()).clearContent();
    writeSaTop_(sh, name);
    styleList_(sh, true);     // 위 현황판 칸 합치기·서식은 값을 쓴 뒤에
    sh.getRange(SA_HEAD, 1).setNote(name + ' 담당 차만 모은 탭. 노란 칸(컬러코드·F/L·XEV·Recall)과 \'일반/리콜 관련 작업내용\' 칸은 여기서 적어도 통합목록에 바로 옮겨 적힙니다.');
  });
  // (11/26) 현황판 탭은 없앰 — 같은 내용이 통합목록 맨 위(1~7행)에 고정됨
  var oldBoard = ss.getSheetByName('현황판');
  if (oldBoard && ss.getSheets().length > 1) ss.deleteSheet(oldBoard);
  // 카톡전달
  var kk = ss.getSheetByName(CFG.KAKAO);
  kk.getRange(1, 1, 1, KAKAO_COLS.length).setBackground(NAVY).setFontColor('#FFFFFF').setFontWeight('bold').setHorizontalAlignment('center');
  [120, 105, 90, 70, 520, 100, 160, 120, 180].forEach(function (w, i) { kk.setColumnWidth(i + 1, w); });
  kk.getRange('E2:E').setWrapStrategy(SpreadsheetApp.WrapStrategy.WRAP);
  kk.getRange('A2:I').setVerticalAlignment('top').setFontFamily('Arial').setFontSize(10);
  kk.setConditionalFormatRules([
    SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo('대기').setBackground('#FFD966').setBold(true).setRanges([kk.getRange('G2:G')]).build(),
    SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo('보냄').setBackground('#E2EFDA').setFontColor('#375623').setRanges([kk.getRange('G2:G')]).build(),
    SpreadsheetApp.newConditionalFormatRule().whenTextStartsWith('안보냄').setFontColor('#A6A6A6').setRanges([kk.getRange('G2:G')]).build()]);
  // 탭 순서·색
  var order = [CFG.MAIN].concat(SA_NAMES).concat(['금일입고', '작업중', '선마감', '세차·출고대기', CFG.DONE].concat(MARK_TABS.map(function (m) { return m.name; })).concat([TG.TAB, CFG.KAKAO, ROOM_TAB, CFG.LOG, CFG.DMS, IWS.TAB, CFG.SET]));
  var colors = { '현황판': NAVY, '통합목록': '#2F5597', '금일입고': '#2E75B6', '작업중': '#A6A6A6', '선마감': '#7030A0',
    '세차·출고대기': '#548235', '완료차량': '#7F7F7F', 'F/L 차량': '#C00000', 'XEV 차량': '#00B0F0', '타겟': '#833C0B', '카톡전달': '#FFC000', '카톡방': '#FFC000', '기록': '#D9D9D9', 'DMS_RO': '#D9D9D9', 'IWS': '#D9D9D9', '설정': '#D9D9D9' };
  SA_NAMES.forEach(function (n) { colors[n] = SA_TAB_COLOR; });
  order.forEach(function (name, i) {
    var sh = ss.getSheetByName(name); if (!sh) return;
    ss.setActiveSheet(sh); ss.moveActiveSheet(i + 1); sh.setTabColor(colors[name]);
  });
  ss.setActiveSheet(ss.getSheetByName(CFG.MAIN));
}

/* ---------------- 하루 기록 (21시) ---------------- */

function dailySnapshot() {
  var ss = SpreadsheetApp.getActive();
  var main = ss.getSheetByName(CFG.MAIN), log = ss.getSheetByName(CFG.LOG);
  var n = main.getLastRow(); if (n < 2) return;
  var day = Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd');
  // 기록 탭 머리글 이름에 맞춰 씀 (칸이 늘어도 옛 기록과 어긋나지 않게, 새 칸은 맨 뒤에 붙임)
  var lw = Math.max(log.getLastColumn(), 1);
  var lh = log.getRange(1, 1, 1, lw).getValues()[0].map(function (h) { return String(h).trim(); });
  var w0 = lh.length;
  Object.keys(RENAMED_COLS).forEach(function (old) {      // 이름만 바뀐 칸은 새 칸을 붙이지 않고 머리글만 바꿈
    var j = lh.indexOf(old);
    if (j >= 0 && lh.indexOf(RENAMED_COLS[old]) < 0) { lh[j] = RENAMED_COLS[old]; log.getRange(1, j + 1).setValue(lh[j]); }
  });
  COLS.forEach(function (c) { if (lh.indexOf(c) < 0) lh.push(c); });
  if (log.getMaxColumns() < lh.length) log.insertColumnsAfter(log.getMaxColumns(), lh.length - log.getMaxColumns());
  if (lh.length > w0) log.getRange(1, w0 + 1, 1, lh.length - w0).setValues([lh.slice(w0)]).setFontWeight('bold').setBackground('#D9D9D9');
  var D0 = MAIN_HEAD + 1; if (n < D0) return;
  var mv = main.getRange(D0, 1, n - D0 + 1, COLS.length).getValues();
  var v = mv.map(function (r) {
    var o = lh.map(function () { return ''; }); o[0] = day;
    COLS.forEach(function (c, i) { o[lh.indexOf(c)] = r[i]; });
    return o;
  });
  log.getRange(log.getLastRow() + 1, 1, v.length, lh.length).setNumberFormat('@').setValues(v);
  // 오래된 기록 정리
  var limit = Utilities.formatDate(new Date(Date.now() - CFG.KEEP_LOG_DAYS * 86400000), 'Asia/Seoul', 'yyyy-MM-dd');
  var ln = log.getLastRow(); if (ln < 2) return;
  var days = log.getRange(2, 1, ln - 1, 1).getValues();
  var cut = 0; while (cut < days.length && String(days[cut][0]) < limit) cut++;
  if (cut > 0) log.deleteRows(2, cut);
}

/* ---------------- 웹 앱 (PC 프로그램용) ---------------- */

function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
// 토큰 확인: 지금 토큰(스크립트 속성 TOKEN), 또는 교체 직후 3일 동안은 이전 토큰도 받는다
var TOKEN_PREV_DAYS = 3;
function okToken_(t) {
  t = String(t || '');
  if (!t) return false;
  var p = PropertiesService.getScriptProperties(), tok = p.getProperty('TOKEN');
  if (tok && t === tok) return true;
  var prev = p.getProperty('TOKEN_PREV'), until = Number(p.getProperty('TOKEN_PREV_UNTIL') || 0);
  return !!prev && t === prev && Date.now() < until;
}

// 토큰을 바꿀 때: Apps Script 편집기 > 프로젝트 설정 > 스크립트 속성 TOKEN 값을 바꾸고,
// PC 06_가정산갱신\config.json(sa_token)·10_SA통합입고리스트\config.ps1 을 같이 바꾼 뒤 11_IWS위치연동\설정만들기.ps1 실행

function doGet(e) {
  var p = e.parameter || {};
  if (!okToken_(p.token)) return json_({ ok: false, error: 'token' });
  var a = p.action;
  if (a === 'ping') return json_({ ok: true });
  if (a === 'refresh' || a === 'format') {
    try { refresh(); if (a === 'format') formatAll(); } catch (err) { return json_({ ok: false, error: String((err && err.message) || err) }); }
    return json_({ ok: true });
  }
  if (a === 'wash_check') return json_(washCheck_(p.plate, p.msg));   // (12/03) 세차방 → 세차완료 탭 (세차체크.js)
  if (a === 'wash_plates') return json_(washPlates_());
  if (a === 'kakao_list') return json_(kakaoList_());
  if (a === 'kakao_done') return json_(kakaoDone_(+p.row, p.car, p.room, p.key, p.at));
  if (a === 'kakao_rooms') return json_(kakaoRooms_());
  return json_({ ok: false, error: 'action' });
}

function doPost(e) {
  var body = {};
  try { body = JSON.parse(e.postData.contents); } catch (err) { return json_({ ok: false, error: 'json' }); }
  if (!okToken_(body.token)) return json_({ ok: false, error: 'token' });
  if (body.action === 'ro_upload') return json_(roUpload_(body.rows || [], body.last === true));
  if (body.action === 'iws_upload') return json_(iwsUpload_(body.rows || [], body.partial === true));
  if (body.action === 'turnover_upload') return json_(turnoverUpload_(body.months || []));
  return json_({ ok: false, error: 'action' });
}

// RO 리포트 줄을 RO번호 기준으로 합칩니다 (같은 RO는 새 값으로 바꿈, 없던 RO는 추가)
function roUpload_(rows, isLast) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) return { ok: false, error: 'busy' };
  try {
    ensureSheets_();
    var sh = SpreadsheetApp.getActive().getSheetByName(CFG.DMS);
    var n = sh.getLastRow();
    var cur = n > 1 ? sh.getRange(2, 1, n - 1, DMS_COLS.length).getValues() : [];
    var idx = {}; cur.forEach(function (r, i) { idx[String(r[0]).trim()] = i; });
    var now = Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd HH:mm');
    var added = 0, changed = 0;
    rows.forEach(function (o) {
      var ro = String(o['RO번호'] || '').trim(); if (!ro) return;
      var r = DMS_COLS.map(function (c) { return c === '올린시각' ? now : (o[c] === undefined || o[c] === null ? '' : String(o[c])); });
      if (idx[ro] !== undefined) { cur[idx[ro]] = r; changed++; } else { idx[ro] = cur.length; cur.push(r); added++; }
    });
    if (cur.length) sh.getRange(2, 1, cur.length, DMS_COLS.length).setNumberFormat('@').setValues(cur);
    setSetting_('마지막 RO리포트 올림', now);
    setSetting_('DMS_RO 행 수', cur.length);
  } finally { lock.releaseLock(); }
  if (isLast) refresh();
  return { ok: true, added: added, changed: changed };
}


