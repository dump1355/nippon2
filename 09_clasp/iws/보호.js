/**
 * 시트 보호 (12/02, 사용자 요청) — 자동으로 써지는 칸은 잠그고, 사람이 적는 칸만 열어 둡니다.
 *
 * 방식: 탭 전체를 '보호'로 잠근 뒤 사람이 적는 칸만 예외(setUnprotectedRanges)로 풉니다.
 *  - 10분 갱신·웹 앱·시간 트리거는 스크립트 소유자 계정으로 돌아서 보호와 상관없이 씁니다 (소유자는 보호 칸도 편집 가능).
 *  - 설치형 트리거(deptOnEdit 등)도 만든 사람(소유자) 권한으로 돌아갑니다. 단순 onEdit(SA 탭 → 통합목록 옮기기)는
 *    '입력한 사람' 권한이라, 입력 칸은 통합목록·SA 탭 양쪽 모두 열어 둡니다.
 *  - 무엇을 잠그고 풀지는 보호설정.js(탭마다 사람 입력 칸 표)에만 있습니다. 이 파일은 공통 엔진입니다.
 *
 * 안전
 *  - 처음 쓰기 전에 현재 보호 상태를 '보호백업' 탭(숨김)에 JSON 으로 남기고 실행 기록에도 찍습니다.
 *  - 이 스크립트가 만든 보호는 설명에 '[자동보호]'가 붙습니다. protRemoveAll 은 그것만 지웁니다 (원래 있던 보호는 안 건드림).
 *  - 머리글을 못 찾는 등 이상이 있으면 그 탭은 잠그지 않고 건너뜁니다 (사람이 못 적게 되는 것보다 안전).
 *
 * 순서 (사용자가 편집기에서 하나씩 실행)
 *  1) protDryRun   — 아무것도 바꾸지 않고 '무엇을 잠그고 무엇을 열지' 표를 실행 기록에 찍음
 *  2) protTestCopy — 시트를 통째로 복사한 사본에만 보호를 걸어 봄 (진짜 시트는 그대로). 다른 계정으로 입력해 확인
 *  3) protApply    — 진짜 시트에 적용 (protDryRun 을 24시간 안에 했어야 함. 백업 자동)
 *  4) protInstallSync — (선택) 1시간마다 입력 칸 범위를 맞춤. 행이 늘거나 칸이 옮겨져도 입력 칸이 계속 열려 있게
 * 해제: protRemoveAll (또는 시트 메뉴 데이터 > 보호된 시트 및 범위 에서 '[자동보호]' 항목 삭제)
 */
var PROT = {
  TAG: '[자동보호]',
  BACKUP_TAB: '보호백업',
  P_DRY: 'prot_dry',            // 마지막 점검 시각(ms)
  P_ON: 'prot_on',              // '1' = 적용 중 (protSync 가 계속 맞춤)
  P_EDITORS: 'PROT_EDITORS',    // 스크립트 속성: 소유자 말고 추가로 편집을 허용할 계정 (쉼표로 구분)
  DRY_VALID_MS: 24 * 3600 * 1000,
  CHUNK: 40000                  // 한 칸에 넣는 백업 JSON 최대 글자 (칸 한도 50000)
};

function protLetter_(n) { var s = ''; while (n > 0) { var m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; }
function protA1_(r, c, nr, nc) {
  var a = protLetter_(c) + r;
  return (nr === 1 && nc === 1) ? a : a + ':' + protLetter_(c + nc - 1) + (r + nr - 1);
}
function protEmail_(u) { try { return String(u.getEmail() || '').toLowerCase(); } catch (e) { return ''; } }

/* ---------------- 계획 풀이: 탭마다 '열 입력 칸'을 지금 시트에서 찾음 ---------------- */
// item: { tab, mode:'all'|'open', optional, open:[{heads,headRow,from} | {cols,from,label} | {cell:[r,c,nr,nc],label}], check:fn(ss,sh)→문제글 }
// 돌려줌: { tab, exists, mode, open:[{a1,label,r,c,nr,nc}], problems:[], skip }
function protResolve_(ss, items) {
  return items.map(function (it) {
    var res = { tab: it.tab, exists: false, mode: it.mode, open: [], problems: [], skip: false, optional: !!it.optional, ask: it.ask || '' };
    var sh = ss.getSheetByName(it.tab);
    if (!sh) { res.skip = true; if (!it.optional) res.problems.push('탭이 없음'); return res; }
    res.exists = true;
    if (it.mode === 'all') return res;
    var maxR = sh.getMaxRows(), maxC = sh.getMaxColumns();
    (it.open || []).forEach(function (o) {
      if (o.cell) { res.open.push({ r: o.cell[0], c: o.cell[1], nr: o.cell[2], nc: o.cell[3], label: o.label || '고정 칸' }); return; }
      var from = o.from || (o.headRow ? o.headRow + 1 : 2), cols = [];
      if (o.heads) {
        var head = sh.getRange(o.headRow, 1, 1, maxC).getDisplayValues()[0].map(function (x) { return String(x).trim(); });
        o.heads.forEach(function (h) {
          var j = head.indexOf(h);
          if (j < 0) res.problems.push("머리글 '" + h + "' 없음 (" + o.headRow + '행)');
          else cols.push({ c: j + 1, label: h });
        });
      } else {
        var h2 = o.headRow && o.cols && o.cols.length ? sh.getRange(o.headRow, 1, 1, maxC).getDisplayValues()[0] : [];
        (o.cols || []).forEach(function (c) { cols.push({ c: c, label: (String(h2[c - 1] || '').trim() || (o.label || '')) + ' (' + protLetter_(c) + '열)' }); });
      }
      if (from > maxR) { res.problems.push(from + '행이 시트 끝(' + maxR + '행)을 넘음'); return; }
      cols.forEach(function (x) {
        if (x.c > maxC) { res.problems.push(protLetter_(x.c) + '열이 시트 끝을 넘음'); return; }
        res.open.push({ r: from, c: x.c, nr: maxR - from + 1, nc: 1, label: x.label });
      });
    });
    if (it.check) { var bad = it.check(ss, sh); if (bad) res.problems.push(bad); }
    if (res.problems.length) res.skip = true;       // 이상이 있으면 잠그지 않음
    else res.open.forEach(function (o) { o.a1 = protA1_(o.r, o.c, o.nr, o.nc); });
    return res;
  });
}

/* ---------------- 지금 보호 상태 (백업·점검용) ---------------- */
function protCurrent_(ss) {
  var out = [];
  ss.getSheets().forEach(function (sh) {
    [SpreadsheetApp.ProtectionType.SHEET, SpreadsheetApp.ProtectionType.RANGE].forEach(function (t) {
      sh.getProtections(t).forEach(function (p) {
        var o = { tab: sh.getName(), type: String(t), description: p.getDescription(), warningOnly: !!p.isWarningOnly(), editors: [], unprotected: [] };
        try { o.editors = p.getEditors().map(protEmail_); } catch (e) {}
        try { o.unprotected = p.getUnprotectedRanges().map(function (r) { return r.getA1Notation(); }); } catch (e) {}
        if (String(t) === String(SpreadsheetApp.ProtectionType.RANGE)) { try { o.range = p.getRange().getA1Notation(); } catch (e) {} }
        try { o.domainEdit = !!p.canDomainEdit(); } catch (e) {}
        out.push(o);
      });
    });
  });
  return out;
}

function protBackup_(ss) {
  var json = JSON.stringify({ at: new Date().toISOString(), spreadsheet: ss.getId(), protections: protCurrent_(ss) }, null, 1);
  var sh = ss.getSheetByName(PROT.BACKUP_TAB) || ss.insertSheet(PROT.BACKUP_TAB, ss.getSheets().length);
  var parts = [], i;
  for (i = 0; i < json.length; i += PROT.CHUNK) parts.push(json.substring(i, i + PROT.CHUNK));
  var stamp = Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd HH:mm:ss');
  var r = Math.max(sh.getLastRow(), 0) + 1;
  if (sh.getMaxRows() < r + parts.length) sh.insertRowsAfter(sh.getMaxRows(), r + parts.length - sh.getMaxRows());
  if (sh.getMaxColumns() < 4) sh.insertColumnsAfter(sh.getMaxColumns(), 4 - sh.getMaxColumns());
  sh.getRange(r, 1, parts.length, 4).setNumberFormat('@').setValues(parts.map(function (p, k) { return [stamp, k + 1, parts.length, p]; }));
  try { sh.hideSheet(); } catch (e) {}
  Logger.log('보호 백업 저장: ' + PROT.BACKUP_TAB + ' 탭 ' + r + '행부터 ' + parts.length + '칸');
  return { rows: parts.length, json: json };
}

/* ---------------- 편집을 허용할 계정 ---------------- */
function protEditors_(ss) {
  var list = [];
  try { list.push(protEmail_(Session.getEffectiveUser())); } catch (e) {}
  try { list.push(protEmail_(ss.getOwner())); } catch (e) {}
  String(PropertiesService.getScriptProperties().getProperty(PROT.P_EDITORS) || '').split(/[,;\s]+/).forEach(function (x) { list.push(x.toLowerCase()); });
  return list.filter(function (x, i) { return x && x.indexOf('@') > 0 && list.indexOf(x) === i; });
}

/* ---------------- 한 탭 적용 ---------------- */
function protTagged_(sh) {
  return sh.getProtections(SpreadsheetApp.ProtectionType.SHEET).filter(function (p) { return String(p.getDescription()).indexOf(PROT.TAG) === 0; });
}
function protSameList_(a, b) { return JSON.stringify(a.slice().sort()) === JSON.stringify(b.slice().sort()); }
// 범위 묶음을 '칸 열 → 이어진 행 구간'으로 풀어 비교 (시트가 붙어 있는 범위를 합치거나 쪼개 돌려줘도 같은 칸이면 같다고 봄)
function protCanon_(rs) {   // rs: [{r,c,nr,nc}]
  var by = {};
  rs.forEach(function (x) { for (var j = 0; j < x.nc; j++) (by[x.c + j] = by[x.c + j] || []).push([x.r, x.r + x.nr - 1]); });
  return Object.keys(by).map(Number).sort(function (a, b) { return a - b; }).map(function (c) {
    var iv = by[c].sort(function (a, b) { return a[0] - b[0]; }), m = [];
    iv.forEach(function (v) { var l = m[m.length - 1]; if (l && v[0] <= l[1] + 1) l[1] = Math.max(l[1], v[1]); else m.push([v[0], v[1]]); });
    return c + ':' + m.map(function (v) { return v[0] + '-' + v[1]; }).join(',');
  }).join('|');
}
function protBox_(r) { return { r: r.getRow(), c: r.getColumn(), nr: r.getNumRows(), nc: r.getNumColumns() }; }

// dry=true 면 바꾸지 않고 상태만. 돌려줌: 'new' | 'changed' | 'same'
function protApplyOne_(ss, res, editors, dry) {
  var sh = ss.getSheetByName(res.tab);
  var tagged = protTagged_(sh), p = tagged[0] || null;
  var wantA1 = res.mode === 'all' ? [] : res.open.map(function (o) { return o.a1; });
  var state = 'new';
  if (p) {
    var haveBox = p.getUnprotectedRanges().map(protBox_);
    var haveEd = p.getEditors().map(protEmail_).filter(String);
    var sameEd = editors.length === 0 || protSameList_(haveEd, editors);
    state = (protCanon_(haveBox) === protCanon_(res.mode === 'all' ? [] : res.open) && sameEd && !p.isWarningOnly() && tagged.length === 1) ? 'same' : 'changed';
  }
  if (dry || state === 'same') return state;
  tagged.slice(1).forEach(function (x) { x.remove(); });   // 같은 탭에 우리 보호가 둘이면 하나만 남김
  if (!p) { p = sh.protect(); p.setDescription(PROT.TAG + ' ' + res.tab); }
  p.setWarningOnly(false);
  p.setUnprotectedRanges(wantA1.map(function (a) { return sh.getRange(a); }));
  if (editors.length) {                                     // 편집자 목록이 비면(계정 확인 실패) 건드리지 않음 — 소유자는 어차피 편집 가능
    p.addEditors(editors);
    var rm = p.getEditors().filter(function (u) { return editors.indexOf(protEmail_(u)) < 0; });
    if (rm.length) p.removeEditors(rm);
  }
  try { if (p.canDomainEdit()) p.setDomainEdit(false); } catch (e) {}
  return state;
}

/* ---------------- 보고서 ---------------- */
function protReport_(ss, results, editors, states) {
  var L = [];
  L.push('== 시트 보호 계획: ' + ss.getName() + ' ==');
  L.push('편집 허용(소유자 포함): ' + (editors.join(', ') || '(확인 못 함 — 적용이 중단됨. 스크립트 속성 ' + PROT.P_EDITORS + ' 에 이메일을 적어야 함)'));
  L.push('※ 자동 갱신(refresh·deptRefresh 등 트리거)을 설치한 계정이 위 목록에 없으면 갱신이 막힙니다. 트리거를 만든 계정 = 이 함수를 실행한 계정(소유자)인지 확인하세요. 다른 계정이면 스크립트 속성 ' + PROT.P_EDITORS + ' 에 그 이메일을 쉼표로 적기.');
  var known = {};
  results.forEach(function (r) {
    known[r.tab] = true;
    var st = states && states[r.tab] ? ' [' + ({ 'new': '새로 잠금', changed: '고쳐 잠금', same: '이미 같음' }[states[r.tab]] || states[r.tab]) + ']' : '';
    if (!r.exists) { L.push('· ' + r.tab + ': ' + (r.optional ? '탭 없음 — 건너뜀' : '탭 없음(!)')); return; }
    if (r.skip) { L.push('· ' + r.tab + ': 잠그지 않음 — ' + r.problems.join(' / ')); return; }
    if (r.mode === 'all') { L.push('· ' + r.tab + ': 전체 잠금' + st); }
    else {
      L.push('· ' + r.tab + ': 잠금 + 입력 칸만 열기' + st);
      r.open.forEach(function (o) { L.push('    열림 ' + o.a1 + '  ' + o.label); });
    }
    if (r.ask) L.push('    ※ 확인 필요: ' + r.ask);
  });
  var others = ss.getSheets().map(function (s) { return s.getName(); }).filter(function (n) { return !known[n] && n !== PROT.BACKUP_TAB; });
  if (others.length) L.push('· 계획에 없는 탭(손대지 않음): ' + others.join(', '));
  return L.join('\n');
}

/* ---------------- 사용자가 실행하는 함수 ---------------- */
function protRun_(ss, apply) {
  var res = protResolve_(ss, protPlan_(ss)), editors = protEditors_(ss), states = {};
  // 편집 허용 계정을 못 알아내면 적용하지 않음 (새 보호가 시트 편집자 전체에게 열린 채로 남는 것 방지)
  if (apply && !editors.length) throw new Error('편집을 허용할 계정을 알 수 없어 중단했습니다. 스크립트 속성 ' + PROT.P_EDITORS + ' 에 소유자 이메일을 적고 다시 실행하세요.');
  res.forEach(function (r) {
    if (!r.exists || r.skip) return;
    states[r.tab] = protApplyOne_(ss, r, editors, !apply);
  });
  return { res: res, editors: editors, states: states, text: protReport_(ss, res, editors, states) };
}

function protDryRun() {
  var ss = protSpreadsheet_();
  var cur = protCurrent_(ss);
  var o = protRun_(ss, false);
  var text = o.text + '\n\n현재 보호 ' + cur.length + '개: ' + (cur.length ? cur.map(function (c) { return c.tab + (c.description ? '(' + c.description + ')' : ''); }).join(', ') : '없음');
  PropertiesService.getScriptProperties().setProperty(PROT.P_DRY, String(Date.now()));
  Logger.log(text);
  return text;
}

function protApply() {
  var ss = protSpreadsheet_();
  var dry = Number(PropertiesService.getScriptProperties().getProperty(PROT.P_DRY) || 0);
  if (!dry || Date.now() - dry > PROT.DRY_VALID_MS) throw new Error('먼저 protDryRun 을 실행해 표를 확인하세요 (24시간 안).');
  protBackup_(ss);
  var o = protRun_(ss, true);
  PropertiesService.getScriptProperties().setProperty(PROT.P_ON, '1');
  Logger.log(o.text);
  return o.text;
}

// 1시간마다: 행이 늘거나 칸이 옮겨져도 입력 칸 예외가 따라가게 맞춤. protApply 를 한 뒤에만 일함
function protSync() {
  if (PropertiesService.getScriptProperties().getProperty(PROT.P_ON) !== '1') return;
  var ss = protSpreadsheet_(), o = protRun_(ss, true);
  var changed = Object.keys(o.states).filter(function (k) { return o.states[k] !== 'same'; });
  if (changed.length) Logger.log('보호 맞춤: ' + changed.join(', '));
}
function protInstallSync() {
  protUninstallSync();
  ScriptApp.newTrigger('protSync').timeBased().everyHours(1).create();
}
function protUninstallSync() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'protSync') ScriptApp.deleteTrigger(t); });
}

// 진짜 시트는 그대로 두고, 시트를 통째로 복사한 사본에만 보호를 걸어 봄 (사본은 내 드라이브 맨 위에 생김)
function protTestCopy() {
  var ss = protSpreadsheet_();
  var copy = ss.copy('[보호 시험 복사본 ' + Utilities.formatDate(new Date(), 'Asia/Seoul', 'MM-dd HH:mm') + '] ' + ss.getName());
  protBackup_(copy);
  var o = protRun_(copy, true);
  Logger.log('시험 복사본: ' + copy.getUrl() + '\n' + o.text);
  return copy.getUrl();
}

// 이 스크립트가 만든 보호('[자동보호]')만 모두 지움. 원래 있던 보호는 그대로
function protRemoveAll() {
  var ss = protSpreadsheet_(), n = 0;
  ss.getSheets().forEach(function (sh) {
    [SpreadsheetApp.ProtectionType.SHEET, SpreadsheetApp.ProtectionType.RANGE].forEach(function (t) {
      sh.getProtections(t).forEach(function (p) { if (String(p.getDescription()).indexOf(PROT.TAG) === 0) { p.remove(); n++; } });
    });
  });
  PropertiesService.getScriptProperties().setProperty(PROT.P_ON, '');
  Logger.log('[자동보호] ' + n + '개 해제');
  return n;
}
