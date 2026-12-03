// node tests\wash_check_test.js — 세차체크.js 의 wash_check / wash_plates 를 가짜 시트로 시험 (실제 시트·카톡 안 건드림)
var fs = require('fs'), vm = require('vm'), path = require('path'), assert = require('assert');
var dir = path.join(__dirname, '..', 'apps_script');

function mkSheet(name, rows) {
  var s = { name: name, rows: rows, frozen: 0 };
  s.getName = function () { return name; };
  s.getLastRow = function () { return s.rows.length; };
  s.getLastColumn = function () { return s.rows.reduce(function (m, r) { return Math.max(m, r.length); }, 0); };
  s.getRange = function (r, c, nr, nc) {
    nr = nr || 1; nc = nc || 1;
    var rg = {
      getValues: function () { var o = []; for (var i = 0; i < nr; i++) { var row = s.rows[r - 1 + i] || [], x = []; for (var j = 0; j < nc; j++) x.push(row[c - 1 + j] === undefined ? '' : row[c - 1 + j]); o.push(x); } return o; },
      setValues: function (v) { for (var i = 0; i < v.length; i++) { s.rows[r - 1 + i] = s.rows[r - 1 + i] || []; for (var j = 0; j < v[i].length; j++) s.rows[r - 1 + i][c - 1 + j] = v[i][j]; } return rg; },
      setNumberFormat: function () { return rg; }, setFontWeight: function () { return rg; }, setBackground: function () { return rg; }
    };
    return rg;
  };
  s.setFrozenRows = function () {};
  return s;
}
var sheets = {};
var head = ['RO번호', '차량번호', '담당SA', '테크니션', '최초입고목적', '서비스타입', 'RO상태', '차량접수일시', '출고예정일시', '정산상태', '정산유형', '가정산일자', '정산완료일시', '시리즈', '모델', '고객형태', '고객명', '고객의견', '작업지시서의견', '노트의견', '내부의견', 'RO갱신일시', '올린시각'];
function dms(ro, plate, inAt, note, work) { var r = head.map(function () { return ''; }); r[0] = ro; r[1] = plate; r[5] = '사고수리'; r[6] = '정비시작'; r[7] = inAt; r[18] = work || ''; r[19] = note || ''; return r; }
sheets['DMS_RO'] = mkSheet('DMS_RO', [head,
  dms('RO2611002466', '131로5311', '2026-11-27 10:00:00', '', ''),
  dms('RO2611002620', '131로5311', '2026-11-30 09:00:00', '', ''),
  dms('RO2611002624', '198도4080', '2026-11-30 11:00:00', '현대 자차 26-1 /G32 /A90', '후범퍼교환, 내부점검 / 헤드레스트카트리지(좌,우)교환'),
  dms('RO2611000001', '10가1111', '2026-09-20 11:00:00', '', '전범퍼교환')]);   // 시작일(10/1) 이전
var MH = ['구역', '차량번호', 'RO번호', 'RO상태(DMS)', '담당SA', '모델/컬러', '차종코드', '컬러코드', '차량위치', '작업위치', '입고일시', '출고예정', '숙박일', 'F/L', 'XEV', 'Recall', '작업완료', '작업내용'];
var main = [[], [], [], [], [], [], [], [], [], MH, ['작업중', '198도4080', 'RO2611002624', '정비시작', '', '', 'G32', 'A90', '', '', '', '', '', true, false, false, false, '[판금] 후범퍼교환']];
sheets['통합목록'] = mkSheet('통합목록', main);
sheets['설정'] = mkSheet('설정', [['입고리스트 시작일', '2026-10-01']]);
var props = { wash_seed_1203: 'done' };
var ctx = {
  console: console, Logger: { log: console.log },
  SpreadsheetApp: { getActive: function () { return { getSheetByName: function (n) { return sheets[n] || null; }, insertSheet: function (n) { sheets[n] = mkSheet(n, []); return sheets[n]; } }; } },
  LockService: { getDocumentLock: function () { return { tryLock: function () { return true; }, releaseLock: function () {} }; } },
  PropertiesService: { getScriptProperties: function () { return { getProperty: function (k) { return props[k] || null; }, setProperty: function (k, v) { props[k] = v; } }; } },
  Utilities: { formatDate: function (d, tz, f) { var p = function (n) { return ('0' + n).slice(-2); }; return f === 'yyyy-MM-dd' ? d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) : d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes()); } },
  CFG: { MAIN: '통합목록', DMS: 'DMS_RO', SET: '설정' }, MAIN_HEAD: 10
};
vm.createContext(ctx);
['세차부위.js', '세차체크.js'].forEach(function (f) { vm.runInContext(fs.readFileSync(path.join(dir, f), 'utf8'), ctx, { filename: f }); });
// Code.js 의 도우미 일부만 필요 (DMS_COLS·parseDay_·setting_·isTrue_·clean_·today_)
vm.runInContext(
  "var DMS_COLS=" + JSON.stringify(head) + ";function today_(){var t=new Date();return new Date(t.getFullYear(),t.getMonth(),t.getDate());}" +
  "function parseDay_(v){if(v instanceof Date)return new Date(v.getFullYear(),v.getMonth(),v.getDate());var s=String(v||'').trim();if(!s)return null;var m=s.match(/^(\\d{4})[-.\\/]\\s*(\\d{1,2})[-.\\/]\\s*(\\d{1,2})/);return m?new Date(+m[1],+m[2]-1,+m[3]):null;}" +
  "function setting_(n){var v=SpreadsheetApp.getActive().getSheetByName('설정').getRange(1,1,1,2).getValues()[0];return v[0]===n?v[1]:'';}" +
  "function isTrue_(v){return v===true||String(v).toUpperCase()==='TRUE';}function clean_(s){return String(s||'').trim();}", ctx);
var run = function (code) { return vm.runInContext(code, ctx); };

var ok = 0;
function t(name, fn) { try { fn(); ok++; console.log('ok  ', name); } catch (e) { console.log('FAIL', name, e.message); process.exitCode = 1; } }

t('번호 목록은 시작일 이후만, 접수 순', function () {
  var r = run("washPlates_()");
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.rows.map(function (x) { return x.plate; }).join(','), '131로5311,131로5311,198도4080');
});
t('없는 차는 시트에 없음', function () { var r = run("washCheck_('999가9999','x')"); assert.strictEqual(r.ok, false); assert.ok(/시트에 없음/.test(r.reason)); });
t('번호 형식이 아니면 거절', function () { assert.strictEqual(run("washCheck_('8210','x')").ok, false); });
t('체크하면 세차완료 탭에 한 줄 + 엑셀 정보', function () {
  var r = run("washCheck_('198도4080','198도4080 세차장이동')");
  assert.strictEqual(r.ok, true, JSON.stringify(r));
  assert.strictEqual(r.ro, 'RO2611002624');
  assert.strictEqual(r.info.model, 'G32'); assert.strictEqual(r.info.color, 'A90'); assert.strictEqual(r.info.fl, true);
  assert.strictEqual(r.info.inDate, '11/30');
  assert.deepStrictEqual(JSON.parse(JSON.stringify(r.info.marks)), { L: 'X' }); assert.strictEqual(r.info.ir, true);
  var tab = sheets['세차완료'].rows; assert.strictEqual(tab.length, 2); assert.strictEqual(tab[1][1], 'RO2611002624');
});
t('같은 차 두 번째는 이미 체크됨 (줄 안 늘어남)', function () {
  var r = run("washCheck_('198도4080','다시')");
  assert.strictEqual(r.ok, false); assert.ok(/이미 체크/.test(r.reason)); assert.strictEqual(sheets['세차완료'].rows.length, 2);
});
t('재입고 차는 가장 최근 RO 로 (옛 RO 체크는 영향 없음)', function () {
  sheets['세차완료'].rows.push(['', 'RO2611002466', '131로5311', '2026-11-27', '', '']);   // 11/27 입고분은 이미 체크
  var r = run("washCheck_('131로5311','x')");
  assert.strictEqual(r.ok, true); assert.strictEqual(r.ro, 'RO2611002620');
});
t('RO 없는 옛 이전분은 같은 차 14일 안이면 이미 체크', function () {
  sheets['세차완료'].rows.push(['', '', '10가2222', '2026-11-30', '', '']);
  sheets['DMS_RO'].rows.push(dms('RO2611009999', '10가2222', '2026-11-29 09:00:00', '', '전범퍼교환'));
  var r = run("washCheck_('10가2222','x')"); assert.strictEqual(r.ok, false); assert.ok(/이미 체크/.test(r.reason));
});
t('이전된 옛 체크는 RO가 달라도 같은 차·14일 안이면 이미 체크', function () {
  sheets['세차완료'].rows.push(['', 'RO2611000001', '30다4444', '2026-11-24', '', '입고리스트 이전(12/03)']);
  sheets['DMS_RO'].rows.push(dms('RO2611002646', '30다4444', '2026-11-24 15:00:00', '', '전범퍼교환'));
  var r = run("washCheck_('30다4444','x')"); assert.strictEqual(r.ok, false); assert.ok(/이미 체크/.test(r.reason));
});
t('작업내용·차종이 없으면 확인필요로 남김', function () {
  sheets['DMS_RO'].rows.push(dms('RO2612000500', '20나3333', '2026-12-02 09:00:00', '', ''));
  var r = run("washCheck_('20나3333','x')");
  assert.strictEqual(r.ok, true); assert.ok(r.info.unsure.indexOf('작업내용 없음') >= 0); assert.ok(r.info.unsure.indexOf('차종 직접 확인') >= 0);
});
console.log(ok + '개 통과');



