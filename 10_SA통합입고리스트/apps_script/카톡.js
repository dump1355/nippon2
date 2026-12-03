/**
 * SA 전달사항 카톡 — 여러 채팅방 (12/01)
 *
 *  - '카톡방' 탭 한 줄 = 방 하나. '사용'이 켬인 방만 받습니다. 담당SA·부서·보낼 내용으로 방마다 다르게 고릅니다.
 *  - 보낼 글은 '카톡전달' 탭에 방마다 한 줄씩 쌓이고, PC 프로그램(sa_kakao_send.ps1)이 '대기' 줄만 보냅니다.
 *  - '설정' 탭 '카톡 사용'이 끔이면 아무것도 보내지 않습니다('안보냄(꺼짐)'으로 기록만).
 *
 * 중복·한꺼번에 쏟아지는 것 막기
 *  - 방을 처음 켜거나 조건(담당SA·부서·보낼 내용·방 이름)을 바꾸면, 그때까지의 내용은 보내지 않고 그 뒤에 생기거나 바뀐 것부터.
 *  - 같은 차·같은 방에는 고른 내용이 바뀐 때만 다시 쌓음 (고르지 않은 내용이 바뀐 것은 안 보냄).
 *  - DMS작업 탭을 못 읽은 갱신에서는 새로 쌓지 않음 (작업내용이 바뀐 것처럼 보여 다시 보내지 않게).
 *  - 한 번에 한 방 40건이 넘으면 나머지는 보내지 않고 '확인 필요'.
 *  - 하루 넘게 못 보낸 줄, 끈 방의 줄, 새 내용이 생긴 옛 줄은 '대기'에서 뺌.
 */

var ROOM_TAB = '카톡방';
var ROOM_COLS = ['사용', '방 이름', '담당SA', '부서', '보낼 내용', '확인(자동)'];
var KAKAO_DEPTS = ['판금', '도장', 'IR'];
var KAKAO_PARTS = ['보험', '작업', '합의'];      // 보낼 내용을 비우면 이 세 가지 전부
// (12/02) '입고' = 옛 입고알림(01 ipgo_alert.ps1)과 같은 글. 방의 보낼 내용에 '입고'만 적은 방에서만 씀 (다른 내용과 섞지 않음)
//   오늘 접수(구역 금일입고) + RO상태가 상담시작이 아닌 차(상담완료 이후). 방을 켠 시점에 이미 해당되던 차는 안 보내고 그 뒤에 새로 해당되는 차부터.
//   작업내용 = 입고리스트 작업내용(P열) 우선, 없으면 DMS 작업내용, 둘 다 없으면 보내지 않고 '확인 필요(작업내용 없음)'
var INTAKE_PART = '입고';
var INTAKE_STATES = /^(상담완료|정비시작)$/;           // DMS RO상태 중 보낼 것. 상담시작·취소·End Control 요청 등은 안 보냄 (통합목록 RO상태 실제 값: 상담시작/상담완료/정비시작/End Control 요청/가정산 완료/인보이스 완료)
var INTAKE_FIRST_LINE = '차량이 입고되었습니다';        // 01_세차방감시\config.ps1 IpgoFirstLine 과 같은 글
var KAKAO_MAX_PER_ROOM = 40;
var KAKAO_STALE_HOURS = 24;
var NO_WORK = '(DMS 작업 배정 전)';
var PROTECTED_ROOMS = ['세차방'];

function roomKey_(s) { return String(s || '').replace(/\s+/g, ''); }
function kakaoTime_(ms) { return Utilities.formatDate(new Date(ms), 'Asia/Seoul', 'yyyy-MM-dd HH:mm'); }
function kakaoOn_() { return String(setting_('카톡 사용')).trim() === '켬'; }

// 카톡 쪽 오류가 목록 갱신을 멈추지 않게 함. 마지막 오류는 '2_카톡전송_점검'(kakao_rooms)에서 보임
function kakaoError_(msg) {
  Logger.log('카톡 오류: ' + msg);
  try { PropertiesService.getScriptProperties().setProperty('kakao_error', kakaoTime_(Date.now()) + ' ' + String(msg).slice(0, 400)); } catch (e) {}
}
function kakaoTry_(label, fn) {
  try { fn(); SpreadsheetApp.flush(); }
  catch (err) { kakaoError_(label + ': ' + err); }
}

function ensureKakaoSheets_() {
  var ss = SpreadsheetApp.getActive();
  var kk = ss.getSheetByName(CFG.KAKAO) || ss.insertSheet(CFG.KAKAO);
  var W = KAKAO_COLS.length;
  ensureCols_(kk, W);
  var head = kk.getRange(1, 1, 1, W).getValues()[0];
  if (head[0] !== KAKAO_COLS[0] || head[W - 1] !== KAKAO_COLS[W - 1]) {
    kk.getRange(1, 1, 1, W).setValues([KAKAO_COLS]).setFontWeight('bold').setBackground('#1F3864').setFontColor('#FFFFFF');
    kk.setFrozenRows(1);
  }
  var sh = ss.getSheetByName(ROOM_TAB);
  if (sh && sh.getRange(1, 1).getValue() === ROOM_COLS[0]) return;
  if (!sh) sh = ss.insertSheet(ROOM_TAB, ss.getSheets().map(function (s) { return s.getName(); }).indexOf(CFG.KAKAO) + 1);
  // 꾸미기는 하나씩 따로 (하나가 실패해도 머리글과 나머지는 들어가게). 머리글 A1 은 마지막에 확인하지 않아도 되게 먼저 씀
  kakaoTry_('카톡방 머리글', function () {
    sh.getRange(1, 1, 1, ROOM_COLS.length).setValues([ROOM_COLS]);
  });
  kakaoTry_('카톡방 머리글 색', function () {
    sh.getRange(1, 1, 1, ROOM_COLS.length).setFontWeight('bold').setBackground('#1F3864').setFontColor('#FFFFFF');
  });
  kakaoTry_('카톡방 켬끔 목록', function () {
    sh.getRange(2, 1, 20, 1).setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(['켬', '끔'], true).build());
  });
  kakaoTry_('카톡방 입력칸 색', function () { sh.getRange(2, 1, 20, 5).setBackground('#FFF2CC'); });
  kakaoTry_('카톡방 설명', function () {
    ["'켬'인 방만 받습니다. 처음 켜거나 조건을 바꾸면 그때까지의 내용은 보내지 않고, 그 뒤에 새로 생기거나 바뀐 것부터 보냅니다. 전체 켜기는 '설정' 탭 '카톡 사용'.",
      '카톡 방 이름. PC 카톡의 방 창 제목과 똑같이 적습니다. 한 줄에 방 하나. 그 방은 PC에서 별도 창으로 열어 둡니다.',
      '비우면 전체. 여러 명은 쉼표로. 예: 장성환, 이승윤',
      "비우면 전체. 판금, 도장, IR (여러 개는 쉼표). DMS에 그 부서 작업이 배정된 차만 받고, 작업 줄에도 그 부서 것만 적힙니다.",
      '비우면 전부. 보험, 작업, 합의 중에서 (여러 개는 쉼표).',
      '10분 갱신 때 자동으로 씁니다.'].forEach(function (note, i) { sh.getRange(1, i + 1).setNote(note); });
  });
  kakaoTry_('카톡방 칸 너비', function () {
    [60, 220, 160, 110, 130, 360].forEach(function (w, i) { sh.setColumnWidth(i + 1, w); });
  });
  kakaoTry_('카톡방 고정·탭 색', function () { sh.setFrozenRows(1); sh.setTabColor('#FFC000'); });
  // 예전 '설정' 탭 '보낼 방' 줄은 이제 안 씀 — 설명만 바꿔 둠
  kakaoTry_('설정 설명', function () {
    var set = ss.getSheetByName(CFG.SET);
    if (set && set.getLastRow() > 0) set.getRange(1, 1, set.getLastRow(), 1).getValues().forEach(function (r, i) {
      var def = SET_ROWS.filter(function (d) { return d[0] === String(r[0]).trim() && /^(카톡 사용|보낼 방)$/.test(d[0]); })[0];
      if (def) set.getRange(i + 1, 3).setValue(def[2]);
    });
  });
}

// '카톡방' 탭 읽기. 잘못 적은 줄은 error 를 채우고 보내지 않음
function readRooms_() {
  var sh = SpreadsheetApp.getActive().getSheetByName(ROOM_TAB);
  var n = sh ? sh.getLastRow() : 0;
  if (n < 2) return [];
  var used = {};
  function list(v) {
    return String(v || '').split(/[,\/·+\s]+/).filter(function (x) { return x && x !== '전체'; });
  }
  function uniq(a) { return a.filter(function (x, i) { return a.indexOf(x) === i; }).sort(); }
  return sh.getRange(2, 1, n - 1, 5).getDisplayValues().map(function (r, i) {
    var o = { row: i + 2, on: String(r[0]).trim() === '켬', name: String(r[1]).trim(), sa: uniq(list(r[2])), dept: [], parts: [], error: '' };
    var bad = [];
    list(r[3]).forEach(function (x) {
      var d = /^판(금)?$/.test(x) ? '판금' : /^도(장)?$/.test(x) ? '도장' : /^ir$/i.test(x) ? 'IR' : '';
      if (d) o.dept.push(d); else bad.push("부서 '" + x + "'");
    });
    list(r[4]).forEach(function (x) {
      var p = /^보험/.test(x) ? '보험' : /^작업/.test(x) ? '작업' : /합의|전달/.test(x) ? '합의' : /^입고/.test(x) ? INTAKE_PART : '';
      if (p) o.parts.push(p); else bad.push("보낼 내용 '" + x + "'");
    });
    o.dept = uniq(o.dept);
    o.parts = o.parts.length ? uniq(o.parts) : KAKAO_PARTS.slice().sort();
    var key = roomKey_(o.name);
    if (!key) { if (o.on) o.error = '방 이름이 비어 있음'; }
    else if (PROTECTED_ROOMS.indexOf(key) >= 0) o.error = "'" + o.name + "'에는 보내지 않음";
    else if (bad.length) o.error = '알 수 없는 값 ' + bad.join(', ');
    else if (o.parts.indexOf(INTAKE_PART) >= 0 && (o.parts.length > 1 || o.dept.length)) o.error = "'입고'는 보낼 내용에 단독으로, 부서 비우고 적기";
    else if (o.on && used[key]) o.error = '같은 방 이름이 위에 있음 (한 줄에 모아 적기)';
    if (o.on && !o.error) used[key] = true;
    o.sig = JSON.stringify([key, o.sa, o.dept, o.parts]);
    return o;
  });
}

// 입고 알림 글 (옛 ipgo_alert 의 New-IpgoMessage 와 같은 모양). 대상 아님 null / 작업내용이 없으면 {nowork:true}
function intakeMessage_(o) {
  var st = String(o['RO상태(DMS)'] || '').trim();
  if (o['구역'] !== '금일입고' || !INTAKE_STATES.test(st)) return null;   // 허용한 상태만 (모르는 새 상태가 생겨도 보내지 않음)
  var it = o._intake || {};
  var work = String(it.work || '').replace(/\s+/g, ' ').trim();
  if (!work) { work = String(o['작업내용'] || '').trim(); if (work === NO_WORK) work = ''; }
  if (!work) work = String(o._items || '').replace(/\s+/g, ' ').trim();   // (12/03) 작업내용이 없으면 DMS 상세현황 품목명 (DMS품목 탭)
  if (!work) return { message: '', key: 'nowork', nowork: true };
  var code = String(it.code || '').split('/')[0].trim() || String(o['차종코드'] || '').trim();
  // 키는 차마다 하나 — 작업내용을 나중에 고쳐 적어도 같은 차를 다시 보내지 않음 (옛 알림도 RO당 한 번)
  return { message: [INTAKE_FIRST_LINE, '차량번호: ' + o['차량번호'], '차종: ' + code, '작업내용: ' + work].join('\n'), key: 'intake', stable: true };
}

// 이 방에 이 차를 보낼 내용. 대상이 아니거나 보낼 내용이 없으면 null
function kakaoMessage_(o, room) {
  if (room.sa.length && room.sa.indexOf(String(o['담당SA'])) < 0) return null;
  if (room.parts.indexOf(INTAKE_PART) >= 0) return intakeMessage_(o);
  var W = o._work || {};
  if (room.dept.length && !room.dept.some(function (d) { return (W[d] || []).length; })) return null;
  var lines = [], key = [], mark = '';
  function has(p) { return room.parts.indexOf(p) >= 0; }
  if (has('보험')) {
    var ins = [o['보험사1'], o['지불구분'], o['접수번호']].filter(String).join(' ');
    if (o['보험사2']) ins += ' / ' + o['보험사2'];
    if (o['면책금']) ins += ' · 면책 ' + o['면책금'];
    // (12/02) 옛 '렌트' 칸은 '일반/리콜 관련 작업내용' 칸이 되어 보험 글에서 뺌. 내용키 끝의 빈 값은 옛 렌트 자리 — 모양을 그대로 둬서 렌트가 없던 차는 다시 보내지 않음
    if (ins.trim()) lines.push('보험: ' + ins.trim());
    key.push(['보험사1', '지불구분', '접수번호', '보험사2', '면책금'].map(function (c) { return String(o[c] || ''); }).concat(['']));
  }
  if (has('작업')) {
    var all = KAKAO_DEPTS.concat(Object.keys(W).filter(function (d) { return KAKAO_DEPTS.indexOf(d) < 0; }).sort());
    var depts = all.filter(function (d) { return (W[d] || []).length && (!room.dept.length || room.dept.indexOf(d) >= 0); });
    var text = depts.map(function (d) { return '[' + d + '] ' + W[d].join(' / '); }).join('  ');
    var wkey = depts.map(function (d) { return [d, W[d].slice().sort()]; });     // 항목 순서만 바뀐 것은 같은 내용
    if (depts.length) mark = 'w';                                                // 내용키 끝의 w = DMS 작업명이 있었음
    else { text = String(o['작업내용'] || ''); if (text === NO_WORK) text = ''; wkey = text; }
    if (text) lines.push('작업: ' + text);
    key.push(wkey);
  }
  if (has('합의')) {
    var agree = String(o['고객합의·전달사항'] || '');
    if (agree) lines.push('합의: ' + agree);
    key.push(agree);
  }
  if (!lines.length) return null;
  var head = '[SA전달] ' + o['차량번호'] + ' ' + o['모델/컬러'] + ' · 담당 ' + o['담당SA'];
  return { message: [head].concat(lines).join('\n'), key: hash_(JSON.stringify(key)) + mark };
}

// refresh 안(잠금 잡은 상태)에서만 부름
function queueKakao_(rows, workOk) {
  var ss = SpreadsheetApp.getActive();
  var sh = ss.getSheetByName(CFG.KAKAO), W = KAKAO_COLS.length;
  var on = kakaoOn_(), rooms = readRooms_();
  var live = rooms.filter(function (r) { return r.on && !r.error; }), liveNames = {};
  live.forEach(function (r) { liveNames[roomKey_(r.name)] = true; });
  var n = sh.getLastRow();
  var old = n > 1 ? sh.getRange(2, 1, n - 1, W).getValues() : [];
  var now = kakaoTime_(Date.now()), limit = kakaoTime_(Date.now() - KAKAO_STALE_HOURS * 3600000);
  function setState(row, s) { sh.getRange(row, 7).setValue(s); }
  var lastKey = {}, pending = {}, intakeCar = {}, day = now.substring(0, 10);
  old.forEach(function (r, i) {
    var rk = roomKey_(r[8]), id = r[1] + '|' + r[2] + '|' + rk;
    lastKey[id] = String(r[5]);
    // 입고 알림은 한 차량번호에 하루 한 번 (RO가 둘이어도, 옛 알림도 차량당 한 건) — 오늘 이미 입고 글이 쌓인 차량번호
    if (String(r[5]) === 'intake' && String(r[0]).substring(0, 10) === day && !/^안보냄\(새 내용/.test(String(r[6]))) intakeCar[rk + '|' + r[2]] = true;
    if (String(r[6]) !== '대기') return;
    var why = !on ? '안보냄(꺼짐)' : !liveNames[rk] ? '안보냄(방 끔)' : String(r[0]) < limit ? '확인 필요(하루 넘게 대기)' : '';
    if (why) setState(i + 2, why); else (pending[id] = pending[id] || []).push(i + 2);
  });

  var stat = {};
  if (workOk) {
    var props = PropertiesService.getScriptProperties(), seen = {};
    try { seen = JSON.parse(props.getProperty('kakao_rooms') || '{}') || {}; } catch (e) {}
    var add = [], pendSeen = {}, pendNext = {};
    try { pendSeen = JSON.parse(props.getProperty('kakao_pend') || '{}') || {}; } catch (e) {}
    live.forEach(function (room) {
      var rk = roomKey_(room.name), isNew = !old.length || !seen[room.sig];   // 기록 탭을 통째로 비운 때도 처음 켠 것처럼
      var s = stat[room.row] = { target: 0, queued: 0 };
      rows.forEach(function (o) {
        var m = kakaoMessage_(o, room); if (!m) return;
        var finished = o['구역'] === '세차·출고대기';
        if (!finished) s.target++;
        var id = o['RO번호'] + '|' + o['차량번호'] + '|' + rk;
        if (lastKey[id] === m.key) return;
        if (m.key === 'intake' && intakeCar[rk + '|' + o['차량번호']]) return;   // 같은 차량번호로 오늘 이미 입고 글이 쌓임 (다른 RO)
        // 전에 있던 DMS 작업명이 통째로 안 보이는 것(DMS 조회 기간·읽기 문제)은 바뀐 내용으로 보지 않음 — 다시 보내지 않게
        if (!isNew && /w$/.test(lastKey[id] || '') && !/w$/.test(m.key) && room.parts.indexOf('작업') >= 0) return;
        if (finished && !isNew) return;                      // 작업 끝난 차는 보내지 않음 (처음 켤 때는 '본 것'으로만 기록)
        // (12/02) 입력 안정 확인: 입고 글은 SA가 입고리스트에 적는 중일 수 있어, 같은 글이 두 번 연속 갱신(약 10분 간격)에서 보여야 쌓음
        if (m.stable && on && !isNew) {
          var mh = hash_(m.message);
          pendNext[id] = mh;
          if (pendSeen[id] !== mh) return;                   // 처음 보거나 글이 바뀜 → 다음 갱신에 그대로면 보냄
          delete pendNext[id];
        }
        var state = !on ? '안보냄(꺼짐)' : isNew ? '안보냄(방 새로 켬)' : m.nowork ? '확인 필요(작업내용 없음)' : (++s.queued > KAKAO_MAX_PER_ROOM ? '확인 필요(한꺼번에 많음)' : '대기');
        (pending[id] || []).forEach(function (row) { setState(row, '안보냄(새 내용 있음)'); });
        delete pending[id];
        add.push([now, o['RO번호'], o['차량번호'], o['담당SA'], m.message, m.key, state, '', room.name]);
        lastKey[id] = m.key;
        if (m.key === 'intake') intakeCar[rk + '|' + o['차량번호']] = true;
      });
    });
    if (add.length) {
      var start = sh.getLastRow() + 1, over = start + add.length - 1 - sh.getMaxRows();
      if (over > 0) sh.insertRowsAfter(sh.getMaxRows(), over);
      sh.getRange(start, 1, add.length, W).setNumberFormat('@').setValues(add);
      SpreadsheetApp.flush();                                 // 줄이 실제로 써진 뒤에만 '본 방'으로 기억
    }
    var pk = Object.keys(pendNext); if (pk.length > 80) pk.slice(0, pk.length - 80).forEach(function (x) { delete pendNext[x]; });   // 속성 크기 한도(9KB) 대비
    props.setProperty('kakao_pend', JSON.stringify(pendNext));
    var next = {}; live.forEach(function (r) { next[r.sig] = true; });
    props.setProperty('kakao_rooms', JSON.stringify(next));
  }

  var tab = ss.getSheetByName(ROOM_TAB);
  rooms.forEach(function (r) {
    var s = stat[r.row], text;
    if (r.error) text = '확인 필요: ' + r.error;
    else if (!r.name) text = '';
    else if (!r.on) text = '끔';
    else if (!s) text = 'DMS작업 탭을 못 읽어 이번 갱신에서는 쌓지 않음';
    else text = '정상 · 지금 대상 ' + s.target + '대' + (on ? '' : ' · 전체 꺼짐(설정 탭 카톡 사용)') +
      (s.queued > KAKAO_MAX_PER_ROOM ? ' · 한꺼번에 많아 ' + (s.queued - KAKAO_MAX_PER_ROOM) + '건은 안 보냄' : '');
    tab.getRange(r.row, 6).setValue(text);
  });
}

/* ---------------- 웹 앱 (PC 프로그램용) ---------------- */

function kakaoList_() {
  if (!kakaoOn_()) return { ok: true, off: true, items: [] };
  var names = {};
  readRooms_().forEach(function (r) { if (r.on && !r.error) names[roomKey_(r.name)] = r.name; });
  var sh = SpreadsheetApp.getActive().getSheetByName(CFG.KAKAO);
  var n = sh.getLastRow(), items = [], limit = kakaoTime_(Date.now() - KAKAO_STALE_HOURS * 3600000);
  if (n > 1) sh.getRange(2, 1, n - 1, KAKAO_COLS.length).getValues().forEach(function (r, i) {
    var room = names[roomKey_(r[8])];
    if (String(r[6]) === '대기' && room && String(r[0]) >= limit)
      items.push({ row: i + 2, car: String(r[2]), message: String(r[4]), room: room, key: String(r[5]), at: String(r[0]) });
  });
  return { ok: true, items: items };
}

// 같은 차라도 방·등록시각마다 줄이 따로라, 차량번호·방·내용키·등록시각이 모두 맞는 줄만 '보냄'. 줄이 밀렸으면 같은 값의 줄을 다시 찾음
function kakaoDone_(row, car, room, key, at) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) return { ok: false, error: 'busy' };
  try {
    var sh = SpreadsheetApp.getActive().getSheetByName(CFG.KAKAO);
    var n = sh.getLastRow();
    var v = n > 1 ? sh.getRange(2, 1, n - 1, KAKAO_COLS.length).getValues() : [];
    var same = function (r) { return String(r[2]) === String(car) && roomKey_(r[8]) === roomKey_(room) && String(r[5]) === String(key) && String(r[0]) === String(at); };
    var hit = row >= 2 && row <= n && same(v[row - 2]) ? row : 0;
    for (var i = v.length - 1; !hit && i >= 0; i--) if (same(v[i])) hit = i + 2;
    if (!hit) return { ok: false, error: 'nomatch' };
    sh.getRange(hit, 7, 1, 2).setValues([['보냄', kakaoTime_(Date.now())]]);
    SpreadsheetApp.flush();
    return { ok: true };
  } finally { lock.releaseLock(); }
}

// PC '2_카톡전송_점검' 용: 방 목록과 켜짐 상태
function kakaoRooms_() {
  return { ok: true, off: !kakaoOn_(), lastError: PropertiesService.getScriptProperties().getProperty('kakao_error') || '',
    rooms: readRooms_().filter(function (r) { return r.name || r.error; })
    .map(function (r) { return { name: r.name, on: r.on, error: r.error }; }) };
}
