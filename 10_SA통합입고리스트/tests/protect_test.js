// 시트 보호(보호.js) 시험 — 실제 시트 없이 가짜 SpreadsheetApp 으로. 실행: node tests\protect_test.js
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const root = path.join(__dirname, '..', '..');
const read = (d, f) => fs.readFileSync(path.join(root, d, f), 'utf8');
let pass = 0, fail = 0;
function t(name, fn) { try { fn(); pass++; console.log('  ok  ' + name); } catch (e) { fail++; console.log('FAIL  ' + name + '\n      ' + (e && e.stack || e).split('\n').slice(0, 3).join('\n      ')); } }

/* ---------- 가짜 시트 ---------- */
const L = n => { let s = ''; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; };
const A1 = (r, c, nr, nc) => (nr === 1 && nc === 1) ? L(c) + r : L(c) + r + ':' + L(c + nc - 1) + (r + nr - 1);
const PT = { SHEET: 'SHEET', RANGE: 'RANGE' };

function makeSS(owner, tabs) {
  const ss = { sheets: [], log: [], owner };
  ss.getId = () => 'ID-' + (ss.name || 'x');
  ss.getName = () => ss.name || '시트';
  ss.getOwner = () => ({ getEmail: () => owner });
  ss.getSheets = () => ss.sheets.slice();
  ss.getSheetByName = n => ss.sheets.find(s => s.name === n) || null;
  ss.insertSheet = n => addSheet(ss, n, {});
  ss.copy = n => { const c = makeSS(owner, {}); c.name = n; ss.sheets.forEach(s => { const x = addSheet(c, s.name, { rows: s.maxR, cols: s.maxC, cells: JSON.parse(JSON.stringify(s.cells)) }); }); c.getUrl = () => 'https://copy'; c.copied = true; return c; };
  ss.getUrl = () => 'https://x';
  Object.keys(tabs).forEach(n => addSheet(ss, n, tabs[n]));
  return ss;
}
function addSheet(ss, name, o) {
  const sh = { name, maxR: o.rows || 1000, maxC: o.cols || 40, cells: o.cells || {}, prots: [], hidden: false, writes: 0 };
  sh.getName = () => name;
  sh.getMaxRows = () => sh.maxR; sh.getMaxColumns = () => sh.maxC;
  sh.getLastRow = () => Math.max(0, ...Object.keys(sh.cells).map(k => +k.split(',')[0]));
  sh.insertRowsAfter = (a, n) => { sh.maxR += n; }; sh.insertColumnsAfter = (a, n) => { sh.maxC += n; };
  sh.hideSheet = () => { sh.hidden = true; };
  sh.getRange = (r, c, nr, nc) => {
    nr = nr || 1; nc = nc || 1;
    if (typeof r === 'string') { const m = r.match(/^([A-Z]+)(\d+)(?::([A-Z]+)(\d+))?$/); const col = s => s.split('').reduce((a, ch) => a * 26 + ch.charCodeAt(0) - 64, 0); c = col(m[1]); nr = m[4] ? +m[4] - +m[2] + 1 : 1; nc = m[3] ? col(m[3]) - c + 1 : 1; r = +m[2]; }
    const rg = { r, c, nr, nc };
    rg.getA1Notation = () => A1(r, c, nr, nc); rg.getRow = () => r; rg.getColumn = () => c; rg.getNumRows = () => nr; rg.getNumColumns = () => nc;
    rg.getDisplayValues = () => { const out = []; for (let i = 0; i < nr; i++) { const row = []; for (let j = 0; j < nc; j++) row.push(String(sh.cells[(r + i) + ',' + (c + j)] ?? '')); out.push(row); } return out; };
    rg.getDisplayValue = () => rg.getDisplayValues()[0][0];
    rg.setNumberFormat = () => rg; rg.setValues = v => { v.forEach((row, i) => row.forEach((x, j) => { sh.cells[(r + i) + ',' + (c + j)] = x; })); sh.writes++; return rg; };
    return rg;
  };
  sh.getProtections = type => sh.prots.filter(p => p.type === type);
  sh.protect = () => {
    const p = { type: PT.SHEET, desc: '', warn: false, unprot: [], editors: [owner(ss), 'other@x.com', 'sa1@x.com'], dom: true, removed: false };
    p.setDescription = d => { p.desc = d; return p; }; p.getDescription = () => p.desc;
    p.setWarningOnly = w => { p.warn = !!w; return p; }; p.isWarningOnly = () => p.warn;
    p.setUnprotectedRanges = rs => { p.unprot = rs.map(r => r.getA1Notation()); return p; };
    p.getUnprotectedRanges = () => p.unprot.map(a => sh.getRange(a));
    p.getEditors = () => p.editors.map(e => ({ getEmail: () => e }));
    p.addEditors = es => { es.forEach(e => { if (!p.editors.includes(e)) p.editors.push(e); }); return p; };
    p.removeEditors = us => { us.forEach(u => { const e = u.getEmail(); if (e !== owner(ss)) p.editors = p.editors.filter(x => x !== e); }); return p; };   // 소유자는 못 지움 (실제 동작)
    p.canDomainEdit = () => p.dom; p.setDomainEdit = v => { p.dom = !!v; return p; };
    p.remove = () => { sh.prots = sh.prots.filter(x => x !== p); };
    p.getRange = () => sh.getRange(1, 1, sh.maxR, sh.maxC);
    sh.prots.push(p); return p;
  };
  ss.sheets.push(sh); return sh;
}
const owner = ss => ss.owner;
function setRow(ss, tab, row, heads) { const sh = ss.getSheetByName(tab); heads.forEach((h, i) => { sh.cells[row + ',' + (i + 1)] = h; }); }

/* ---------- 실행 환경 ---------- */
function ctxFor(ss, files) {
  const props = {}, triggers = [];
  const ctx = {
    console, JSON, Math, Date, Object, Array, String, Number, RegExp, Error, Logger: { log: m => { ctx._log.push(String(m)); } }, _log: [],
    SpreadsheetApp: { ProtectionType: PT, getActive: () => ss, getActiveSpreadsheet: () => ss, openById: () => ss },
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => props[k] ?? null, setProperty: (k, v) => { props[k] = v; } }) },
    Utilities: { formatDate: () => '2026-12-02 10:00:00' },
    Session: { getEffectiveUser: () => ({ getEmail: () => ss.owner }) },
    ScriptApp: { getProjectTriggers: () => triggers, newTrigger: fn => ({ timeBased: () => ({ everyHours: () => ({ create: () => { triggers.push({ getHandlerFunction: () => fn }); } }) }) }), deleteTrigger: t => { triggers.splice(triggers.indexOf(t), 1); } },
    _props: props, _triggers: triggers
  };
  vm.createContext(ctx);
  files.forEach(([d, f]) => vm.runInContext(read(d, f), ctx));
  return ctx;
}
const SA_DIR = '10_SA통합입고리스트/apps_script', BP_DIR = '09_clasp/iws';
const SA_FILES = ['Code.js', 'IWS연동.js', 'IWS작업자.js', 'IWS작업내용.js', '턴오버.js', '카톡.js', '부서색.js', '보호.js', '보호설정.js'].map(f => [SA_DIR, f]);
const BP_FILES = [[BP_DIR, 'Code.js'], [BP_DIR, '부서탭.js'], [BP_DIR, '부서색.js'], [BP_DIR, '보호.js'], [BP_DIR, '보호설정.js']];

function saSheet() {
  const ss = makeSS('owner@x.com', {});
  const probe = ctxFor(ss, SA_FILES);
  const C = n => vm.runInContext(n, probe);
  const COLS = C('COLS'), main = C('CFG.MAIN'), HEAD = C('MAIN_HEAD'), names = C('SA_NAMES');
  const mk = (tab, row, rows) => { addSheet(ss, tab, { rows: rows || 1100 }); setRow(ss, tab, row, COLS); };
  mk(main, HEAD); names.forEach(n => mk(n, HEAD, 700)); mk(C('CFG.DONE'), 1);
  ['금일입고', '작업중', '선마감', '세차·출고대기', 'F/L 차량', 'XEV 차량', '기록', 'DMS_RO', 'IWS'].forEach(n => { addSheet(ss, n, {}); });
  ['카톡전달', '카톡방', '설정', '엉뚱한탭'].forEach(n => addSheet(ss, n, {}));
  addSheet(ss, '타겟', {}); setRow(ss, '타겟', 1, C('TG.COLS'));
  return { ss, C, COLS, main, HEAD, names };
}
const run = (ctx, code) => vm.runInContext(code, ctx);
const tagged = sh => sh.prots.filter(p => p.desc.indexOf('[자동보호]') === 0);

console.log('SA 통합 입고리스트');
t('점검(dry-run)은 아무것도 바꾸지 않고, 입력 칸만 열 계획을 보여 줌', () => {
  const { ss, COLS, HEAD } = saSheet();
  const ctx = ctxFor(ss, SA_FILES);
  const before = ss.getSheets().map(s => s.prots.length + ':' + s.writes + ':' + s.maxR).join();
  const text = run(ctx, 'protDryRun()');
  assert.strictEqual(ss.getSheets().map(s => s.prots.length + ':' + s.writes + ':' + s.maxR).join(), before);
  assert.ok(!ss.getSheetByName('보호백업'), '점검이 백업 탭을 만들면 안 됨');
  ['컬러코드', 'F/L', 'XEV', 'Recall', '일반/리콜 관련 작업내용'].forEach(h => assert.ok(text.indexOf('열림') >= 0 && text.indexOf(h) >= 0, h));
  const lt = n => L(COLS.indexOf(n) + 1);
  assert.ok(text.includes(lt('컬러코드') + (HEAD + 1) + ':' + lt('컬러코드') + '1100'), '컬러코드 범위');
  assert.ok(text.includes('C9:D9'), '타겟 칸');
  assert.ok(text.includes('엉뚱한탭'), '계획에 없는 탭 보고');
  assert.ok(/완료차량: 전체 잠금/.test(text), '완료차량 전체 잠금');
});
t('카톡 전송 설정 탭(카톡전달·카톡방·설정)은 계획에 없고 보호도 안 걸림', () => {
  const { ss } = saSheet(); const ctx = ctxFor(ss, SA_FILES);
  run(ctx, 'protDryRun()'); run(ctx, 'protApply()');
  ['카톡전달', '카톡방', '설정', '엉뚱한탭'].forEach(n => assert.strictEqual(ss.getSheetByName(n).prots.length, 0, n));
  const plan = run(ctx, 'protPlan_(SpreadsheetApp.getActive())').map(p => p.tab);
  ['카톡전달', '카톡방', '설정'].forEach(n => assert.ok(!plan.includes(n)));
});
t('protApply 는 점검 전에는 거절', () => {
  const { ss } = saSheet(); const ctx = ctxFor(ss, SA_FILES);
  assert.throws(() => run(ctx, 'protApply()'), /protDryRun/);
  assert.strictEqual(ss.getSheets().reduce((a, s) => a + s.prots.length, 0), 0);
});
t('적용: 통합목록은 입력 칸만 예외, 편집자는 소유자만, 백업 탭 JSON 이 읽힘', () => {
  const { ss, COLS, HEAD } = saSheet(); const ctx = ctxFor(ss, SA_FILES);
  ss.getSheetByName('통합목록').protect().setDescription('원래 있던 보호').setUnprotectedRanges([]);   // 남이 만든 보호
  run(ctx, 'protDryRun()'); run(ctx, 'protApply()');
  const main = ss.getSheetByName('통합목록'), p = tagged(main);
  assert.strictEqual(p.length, 1);
  assert.strictEqual(main.prots.length, 2, '원래 보호는 그대로');
  assert.strictEqual(p[0].unprot.length, 6);
  assert.ok(p[0].unprot.includes('C9:D9'));
  assert.strictEqual(JSON.stringify(p[0].editors), JSON.stringify(['owner@x.com']));
  assert.strictEqual(p[0].dom, false); assert.strictEqual(p[0].warn, false);
  const unprotCols = p[0].unprot.filter(a => a !== 'C9:D9').map(a => a.match(/^[A-Z]+/)[0]).sort();
  assert.strictEqual(JSON.stringify(unprotCols), JSON.stringify(['컬러코드', 'F/L', 'XEV', 'Recall', '일반/리콜 관련 작업내용'].map(h => L(COLS.indexOf(h) + 1)).sort()));
  const bk = ss.getSheetByName('보호백업'); assert.ok(bk && bk.hidden);
  const json = JSON.parse(Object.keys(bk.cells).filter(k => k.endsWith(',4')).sort((a, b) => parseInt(a) - parseInt(b)).map(k => bk.cells[k]).join(''));
  assert.ok(json.protections.some(x => x.description === '원래 있던 보호'), '백업에 적용 전 보호가 들어 있음');
  assert.ok(!json.protections.some(x => x.description.indexOf('[자동보호]') === 0), '백업은 적용 전 상태');
  assert.strictEqual(tagged(ss.getSheetByName('작업중')).length, 1);
  assert.strictEqual(tagged(ss.getSheetByName('작업중'))[0].unprot.length, 0, '구역 탭은 전체 잠금');
  assert.strictEqual(tagged(ss.getSheetByName('타겟'))[0].unprot.length, 1);
});
t('다시 적용해도 같음(중복 보호 없음), 행이 늘면 protSync 가 입력 칸을 늘림', () => {
  const { ss, COLS } = saSheet(); const ctx = ctxFor(ss, SA_FILES);
  run(ctx, 'protDryRun()'); run(ctx, 'protApply()');
  const out = run(ctx, 'protRun_(SpreadsheetApp.getActive(), true)');
  assert.ok(Object.values(out.states).every(s => s === 'same'), JSON.stringify(out.states));
  const main = ss.getSheetByName('통합목록'); assert.strictEqual(main.prots.length, 1);
  main.insertRowsAfter(1100, 500);                       // 갱신이 행을 늘림
  run(ctx, 'protSync()');
  const ccol = L(COLS.indexOf('컬러코드') + 1);
  assert.ok(tagged(main)[0].unprot.some(a => a.endsWith(ccol + '1600')), '1600행까지 열림');
  assert.strictEqual(main.prots.length, 1);
});
t('시트가 이어진 입력 칸을 합쳐 돌려줘도 같은 칸이면 \'같음\'', () => {
  const { ss, COLS } = saSheet(); const ctx = ctxFor(ss, SA_FILES);
  run(ctx, 'protDryRun()'); run(ctx, 'protApply()');
  const p = tagged(ss.getSheetByName('통합목록'))[0], sh = ss.getSheetByName('통합목록');
  const a = L(COLS.indexOf('F/L') + 1), b = L(COLS.indexOf('Recall') + 1);
  p.unprot = p.unprot.filter(x => !new RegExp('^[' + a + '-' + b + ']\\d+:').test(x)).concat([a + '11:' + b + '1100']);   // F/L~Recall 을 한 덩어리로
  const out = run(ctx, 'protRun_(SpreadsheetApp.getActive(), true)');
  assert.strictEqual(out.states['통합목록'], 'same');
});
t('머리글을 못 찾으면 그 탭은 잠그지 않음 (사람이 못 적게 되는 것 방지)', () => {
  const { ss } = saSheet(); const ctx = ctxFor(ss, SA_FILES);
  const sh = ss.getSheetByName('장성환'); Object.keys(sh.cells).forEach(k => { if (sh.cells[k] === 'XEV') sh.cells[k] = '엑스이브이'; });
  const text = run(ctx, 'protDryRun()'); run(ctx, 'protApply()');
  assert.strictEqual(sh.prots.length, 0);
  assert.ok(text.includes("장성환: 잠그지 않음") && text.includes("'XEV'"));
  assert.strictEqual(tagged(ss.getSheetByName('양영준')).length, 1);
});
t('protRemoveAll 은 [자동보호]만 지우고 원래 보호·동기화를 끔', () => {
  const { ss } = saSheet(); const ctx = ctxFor(ss, SA_FILES);
  const fp = ss.getSheetByName('기록').protect().setDescription('남의 보호');
  run(ctx, 'protDryRun()'); run(ctx, 'protApply()');
  const n = run(ctx, 'protRemoveAll()');
  assert.ok(n >= 10);
  assert.strictEqual(ss.getSheets().reduce((a, s) => a + tagged(s).length, 0), 0);
  assert.ok(ss.getSheetByName('기록').prots.includes(fp));
  run(ctx, 'protSync()');
  assert.strictEqual(ss.getSheets().reduce((a, s) => a + tagged(s).length, 0), 0, '해제 뒤 protSync 가 다시 걸면 안 됨');
});
t('시험 복사본에만 보호가 걸리고 원본은 그대로', () => {
  const { ss } = saSheet(); const ctx = ctxFor(ss, SA_FILES);
  let copy = null; const orig = ss.copy; ss.copy = n => (copy = orig(n));
  const url = run(ctx, 'protTestCopy()');
  assert.strictEqual(url, 'https://copy'); assert.ok(copy);
  assert.strictEqual(ss.getSheets().reduce((a, s) => a + s.prots.length, 0), 0);
  assert.ok(copy.getSheets().reduce((a, s) => a + tagged(s).length, 0) > 10);
});
t('편집 허용 계정을 못 알아내면 적용을 중단 (보호가 열린 채 남지 않게)', () => {
  const { ss } = saSheet(); const ctx = ctxFor(ss, SA_FILES);
  ctx.Session = { getEffectiveUser: () => { throw new Error('no scope'); } }; ss.getOwner = () => { throw new Error('no'); };
  run(ctx, 'protDryRun()');
  assert.throws(() => run(ctx, 'protApply()'), /PROT_EDITORS/);
  assert.strictEqual(ss.getSheets().reduce((a, s) => a + s.prots.length, 0), 0);
  ctx._props.PROT_EDITORS = 'boss@x.com';                 // 속성으로 알려 주면 진행
  run(ctx, 'protApply()');
  const p = tagged(ss.getSheetByName('작업중'))[0];
  assert.strictEqual(JSON.stringify(p.editors.filter(e => e !== 'owner@x.com')), JSON.stringify(['boss@x.com']));
});
t('점검 보고서에 트리거 설치 계정 확인 안내가 있음', () => {
  const { ss } = saSheet(); const ctx = ctxFor(ss, SA_FILES);
  assert.ok(run(ctx, 'protDryRun()').includes('트리거를 만든 계정'));
});
t('protInstallSync 는 트리거 하나만 (여러 번 해도)', () => {
  const { ss } = saSheet(); const ctx = ctxFor(ss, SA_FILES);
  run(ctx, 'protInstallSync()'); run(ctx, 'protInstallSync()');
  assert.strictEqual(ctx._triggers.length, 1); run(ctx, 'protUninstallSync()'); assert.strictEqual(ctx._triggers.length, 0);
});
t('보호 코드는 허용된 API 만 씀(Drive·UrlFetch·카톡 설정 없음)', () => {
  ['보호.js', '보호설정.js'].forEach(f => { const s = read(SA_DIR, f); assert.ok(!/DriveApp|UrlFetchApp|KakaoEnabled|setSetting_|kakao_error|doPost|clearContent|setValue\(/.test(s.replace(/\/\*[\s\S]*?\*\//g, '')), f); });
});
t('두 프로젝트의 보호.js 는 같은 내용', () => { assert.strictEqual(read(SA_DIR, '보호.js'), read(BP_DIR, '보호.js')); });

console.log('계양B/P 작업현황 (IWS_CarStock)');
function bpSheet(mut) {
  const ss = makeSS('owner@x.com', {}), probe = ctxFor(ss, BP_FILES), C = n => vm.runInContext(n, probe);
  const FIRST = C('DEPT.FIRST');
  const cs = addSheet(ss, 'Car Stock통합', { rows: 1100 });
  setRow(ss, 'Car Stock통합', C('DEPT.HEAD_ROW'), ['차량번호', 'RO번호', '컬러코드', '바디코드', '담당SA', '체류일수', '입고일시', '출고일', '판금작업자', '도장작업자', '작업내용', '추가작업/BODY', '작업진행현황', '작업상세진행현황', '작업완료']);
  C('DEPT.DEPTS').forEach(k => {
    const spec = C('DEPT.TABS')[k]; addSheet(ss, k, { rows: 900, cols: spec.cols });
    const heads = new Array(spec.cols).fill('열');
    heads[spec.inAt - 1] = '입고일시'; heads[spec.note.col - 1] = k + ' 전달사항 (입력)';
    setRow(ss, k, FIRST - 1, heads);
  });
  ['연동현황', 'DMS작업현황', 'DMS작업조회', '부서전달', '부서전달기록', '엉뚱한탭'].forEach(n => addSheet(ss, n, {}));
  if (mut) mut(ss);
  return { ss, C };
}
t('Car Stock통합·부서 탭은 입력 칸만, 나머지는 전체 잠금', () => {
  const { ss, C } = bpSheet(); const ctx = ctxFor(ss, BP_FILES);
  const text = run(ctx, 'protDryRun()'); run(ctx, 'protApply()');
  const cs = tagged(ss.getSheetByName('Car Stock통합'))[0];
  assert.strictEqual(cs.unprot.length, 0, 'Car Stock통합은 전체 잠금');
  const sp = C('DEPT.TABS');
  const bg = tagged(ss.getSheetByName('판금'))[0];
  assert.strictEqual(bg.unprot.length, Object.keys(sp['판금'].inputs).length + 1);
  assert.ok(bg.unprot.includes(L(sp['판금'].refresh) + '2'), '새로고침 체크 칸');
  assert.ok(bg.unprot.includes(L(sp['판금'].note.col) + '5:' + L(sp['판금'].note.col) + '900'), '전달사항(입력) 칸');
  const dj = tagged(ss.getSheetByName('도장'))[0];
  assert.ok(dj.unprot.includes('A5:A900') && dj.unprot.includes(L(sp['도장'].refresh) + '2'));
  ['연동현황', 'DMS작업현황', 'DMS작업조회', '부서전달', '부서전달기록'].forEach(n => assert.strictEqual(tagged(ss.getSheetByName(n))[0].unprot.length, 0, n));
  assert.strictEqual(ss.getSheetByName('엉뚱한탭').prots.length, 0);
  assert.ok(text.includes('엉뚱한탭'));
});
t('부서 탭 칸 구성이 아직 안 바뀐 상태면 잠그지 않음', () => {
  const { ss } = bpSheet(sh => { const k = '4,9'; sh.getSheetByName('IR').cells[k] = '출고일'; });
  const ctx = ctxFor(ss, BP_FILES); const text = run(ctx, 'protDryRun()'); run(ctx, 'protApply()');
  assert.strictEqual(ss.getSheetByName('IR').prots.length, 0);
  assert.ok(text.includes('IR: 잠그지 않음'));
  assert.strictEqual(tagged(ss.getSheetByName('판금')).length, 1);
});
t('작업현황 부서 탭 입력 열은 deptOnEdit 이 저장하는 열과 같음', () => {
  const { C } = bpSheet(); const sp = C('DEPT.TABS');
  assert.strictEqual(Object.keys(sp['판금'].inputs).map(Number).sort((a, b) => a - b).join(), '12,15,18');
  assert.strictEqual(Object.keys(sp['도장'].inputs).map(Number).sort((a, b) => a - b).join(), '1,7,8,9,16,17');
});

console.log('\n' + pass + ' 통과 / ' + fail + ' 실패');
process.exit(fail ? 1 : 0);
