# -*- coding: utf-8 -*-
"""
가정산 갱신 (Playwright) v1  -  계양 B/P
my DMS 'RO 리포트'(계양지점, 최근 3개월, 사고수리)의 정산 완료 여부를 읽어
[계양]26년 사고 입고리스트 '인보이스조회' 시트 형식(CSV)으로 만든다.

- 전용 브라우저 창 하나를 계속 띄워 두고(평소엔 최소화), 주기적으로 새로고침해 로그인을 유지한다.
- 로그인이 풀리면 창을 다시 띄우고 기다린다. 아이디/비밀번호는 저장하지도 입력하지도 않는다.
- config.json 의 web_app_url 이 비어 있으면 '시험 모드': 시트에는 쓰지 않고 data\\last_result.csv 만 만든다.

사용: python dms_refresh.py [--run | --start | --status | --stop | --autostart-on | --autostart-off]
"""
import csv
import datetime as dt
import io
import json
import os
import re
import subprocess
import sys
import time
import traceback
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(HERE, "data")
CONFIG_FILE = os.path.join(HERE, "config.json")
LOG_FILE = os.path.join(DATA, "dms_log.txt")
BEAT_FILE = os.path.join(DATA, "heartbeat_dms.txt")
STATE_FILE = os.path.join(DATA, "state.json")
CSV_FILE = os.path.join(DATA, "last_result.csv")
LOCK_FILE = os.path.join(DATA, "run.lock")
STARTUP_NAME = "가정산갱신_시작.vbs"

HEADER = ["RO번호", "담당SA(DMS)", "상태(Y가정산완료이상/N미완료/C취소)", "갱신시각", "가정산일시", "인보이스일시"]

DEFAULTS = {
    "home_url": "https://bmwdms.co.kr/selectHome.do",
    "menu_text": "RO 리포트",
    "dealer_code": "001633",
    "branch_codes": ["73"],
    "service_types": ["07"],
    "months_back": 3,
    "run_minute": 44,
    "run_hour_from": 5,
    "run_hour_to": 19,
    "run_weekdays": [0, 1, 2, 3, 4, 5],   # 0=월 ... 5=토
    "keepalive_min": 10,
    "browser": "chromium",                # chromium(전용) 또는 chrome
    "browser_path": "",
    "profile_dir": "",
    "min_ratio": 0.5,                      # 지난번보다 이 비율 밑으로 줄면 이상으로 보고 시트에 안 씀
    "web_app_url": "",
    "token": "",
    # 일일보고 (매일 19시 이후 한 번: 강기목님 카톡방에 보내고, 나와의 채팅용 내용은 파일로 남김)
    "daily_enabled": True,
    "daily_start_date": "2026-11-17",     # 이 날짜부터 보냄 (그 전날까지는 Claude 예약 작업이 보냄)
    "daily_hour": 19,
    "daily_until_hour": 22,               # 이 시각을 넘기면 그날은 포기
    "daily_weekdays": [0, 1, 2, 3, 4, 5],
    "daily_room": "강기목",
    "daily_send_room": True,              # False 면 강기목님 방에는 보내지 않고 보고 자료(daily_report.json)만 저장
    "daily_sas": ["장성환", "장용천", "이승윤", "양영준"],
    # 작업진행현황 (my DMS RO작업진행현황 -> 시트 'DMS작업'), 읽기만 함
    "work_enabled": True,
    # (12/03) 사고수리 RO 품목명 -> 시트 (기본 꺼짐. 웹 앱 'items' 배포 후 config.json 에 "items_enabled": true)
    "items_enabled": False,
    "items_interval_min": 10,
    "items_days_back": 2,
    "items_menu_text": "RO상세현황",
    "work_menu_text": "RO작업진행현황",
    "work_interval_min": 15,
    "work_hour_from": 7,
    "work_hour_to": 20,
    "work_weekdays": [0, 1, 2, 3, 4, 5],
    "work_days_back": 60,                 # (11/26) 14 -> 60: 입고 2주 넘은 차도 작업명이 나오게
    "work_svc": "07",                      # 사고수리
    "ir_names": ["김명환", "장유남", "장민재"],   # 이 명단이 한 작업은 IR 로 분류 (나머지는 Body=판, Paint=도)
    "wash_data_dir": r"C:\Users\KY-PAINT-C1\Documents\클로드프로젝트\01_세차방감시\data",
    # (11/26) SA 통합 입고리스트: 가정산 조회 때 받은 RO 리포트를 그 시트 'DMS_RO' 탭에도 올림 (읽기만, 휴대폰 제외)
    "sa_enabled": True,
    "sa_web_app_url": "",
    "sa_token": "",
    "sa_chunk": 300,
    "sa_interval_min": 15,                 # 가정산(매시 44분)과 별도로 이 간격마다 SA통합만 올림
    "sa_hour_from": 7,
    "sa_hour_to": 20,
    "sa_weekdays": [0, 1, 2, 3, 4, 5],
    # (11/30) 턴오버 통합 리포트 (계양지점 보험 총계) -> SA 통합 시트 '타겟' 탭. 매일 19시. 읽기만 함
    "turnover_enabled": True,
    "turnover_menu_text": "턴오버 통합 리포트",
    "turnover_hour": 19,
    "turnover_biz_area": "032",           # 사업장 인천
}

# RO 리포트 화면 표의 머리글 이름 (엑셀로 내려받을 때 2행 머리글과 같음). 고객 휴대폰은 넣지 않음.
SA_TITLES = ["RO번호", "차량번호", "담당SA", "테크니션", "최초입고목적", "서비스타입", "RO상태", "차량접수일시",
             "출고예정일시", "정산상태", "정산유형", "가정산일자", "정산완료일시", "시리즈", "모델", "고객형태", "고객명",
             "고객의견", "작업지시서의견", "노트의견", "내부의견", "RO갱신일시",
             "RO발행일시"]   # (12/09) 금일입고 판정용 (my DMS RO일자와 같은 값)
RO_STAT = {"05": "가정산완료", "06": "정산완료", "07": "취소"}

# my DMS 화면 안에서 실행하는 코드 (기존 Claude 예약 작업이 쓰던 조회 방식과 같음)
FETCH_JS = r"""
async (cfg) => {
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const link = [...document.querySelectorAll('a')].find(a => a.textContent.trim() === cfg.menu);
  if (!link) return {err: 'NO_MENU'};
  const find = () => [...document.querySelectorAll('iframe')].find(f => /selectRawRptByRoRptMain/.test(f.src));
  let f = find();
  if (!f) link.click();
  let w = null;
  for (let i = 0; i < 80 && !w; i++) {
    await sleep(500);
    f = find();
    try {
      if (f && f.contentWindow.jQuery && f.contentWindow.document.getElementById('btnSearch')
          && f.contentWindow.jQuery('#grid').data('kendoExtGrid')) w = f.contentWindow;
    } catch (e) {}
  }
  if (!w) return {err: 'NO_IFRAME'};
  await sleep(1000);
  const X = w.XMLHttpRequest.prototype;
  const oo = X.open, oh = X.setRequestHeader;
  let H = null;
  X.open = function (m, u) { this._u = u; this._h = {}; return oo.apply(this, arguments); };
  X.setRequestHeader = function (k, v) {
    if (this._h) { this._h[k] = v; if (/selectRawRoRptList/.test(this._u)) H = this._h; }
    return oh.apply(this, arguments);
  };
  try {
    w.jQuery('#grid').data('kendoExtGrid').dataSource.read();
    for (let i = 0; i < 80 && !H; i++) await sleep(250);
  } finally { X.open = oo; X.setRequestHeader = oh; }
  if (!H) return {err: 'NO_HEADERS'};
  const end = new Date(), st = new Date(end);
  st.setMonth(st.getMonth() - cfg.months); st.setHours(0, 0, 0, 0);
  const body = {"recordCountPerPage":5000,"pageIndex":1,"firstIndex":0,"lastIndex":5000,"sSelectDt":"csltEndDt",
    "sSearchStartDt":st.toISOString(),"sSearchEndDt":end.toISOString(),"sBrands":[],"sVinNo":"","sCarNo":"",
    "sSeriesList":[],"sCustTp":"","sCustNo":"","sCustNm":"","sDlrCd":cfg.dealer,"sBrchCdList":cfg.branches,
    "sSaList":[],"sTechNms":[],"sRoNo":"","sRoStat":"","sSvcTypes":cfg.svc,"sCustCarYn":"","sDqRcrNoti":"",
    "sCalcTpCd":"","sCalcTpCds":[],"sRclTcApply":"","sCampnApply":"","sCupnApply":"","sSvcTp":"",
    "sExcludeCaseTargetYn":"N","sLeadTimeUnit":"HOURS"};
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), 120000);
  let t;
  try {
    const r = await w.fetch('/rpt/raw/selectRawRoRptList.do',
      {method: 'POST', headers: H, body: JSON.stringify(body), credentials: 'include', signal: ac.signal});
    t = await r.text();
  } catch (e) { return {err: 'FETCH_FAIL', detail: String(e).slice(0, 120)}; }
  finally { clearTimeout(timer); }
  let j;
  try { j = JSON.parse(t); } catch (e) { return {err: 'BAD_RESPONSE', detail: (/권한/.test(t) ? '권한/헤더 거부' : 'JSON 아님')}; }
  if (!j || !Array.isArray(j.data)) return {err: 'BAD_RESPONSE', detail: 'data 없음'};
  const g = {};
  j.data.forEach(r => { (g[r.roNm] = g[r.roNm] || {sa: r.chrgSaNm || '', c: []}).c.push(r.roStatCd); });
  const rows = Object.entries(g).map(([k, v]) => {
    const l = v.c.filter(c => c !== '07');
    return [k, v.sa, (l.length == 0 ? 'C' : (l.every(c => c === '05' || c === '06') ? 'Y' : 'N'))];
  });
  const items = j.data.filter(r => r.roStatCd !== '07').map(r => ({
    n: r.roNm, sa: r.chrgSaNm || '미지정', pub: r.publishDt || '', pre: r.preCalcDt || '',
    inv: r.calcEndDt || '',   // 11/20: 정산완료일시만 사용 (firInvDt 대체 제거)
    car: (Object.values(r).find(v => typeof v === 'string' && /^\s*\d{2,3}[가-힣]\d{4}\s*$/.test(v)) || '').trim()}));
  // (11/26) SA 통합 입고리스트용: 화면 표의 머리글 이름으로 칸을 찾아 필요한 칸만 돌려줌 (휴대폰 칸은 안 가져옴)
  let sa = null;
  try {
    if (cfg.saTitles && cfg.saTitles.length) {
      const cols = [];
      const walk = cs => (cs || []).forEach(c => c.columns ? walk(c.columns) : cols.push(c));
      walk(w.jQuery('#grid').data('kendoExtGrid').columns);
      const tf = {};
      cols.forEach(c => { const t = String(c.title || '').replace(/<[^>]*>/g, '').trim(); if (t && c.field && !(t in tf)) tf[t] = c; });
      const val = (c, r) => {
        let v = r[c.field];
        if (Array.isArray(c.values)) { const m = c.values.find(x => String(x.value) === String(v)); if (m) v = m.text; }
        return v == null ? '' : String(v);
      };
      sa = {missing: cfg.saTitles.filter(t => !tf[t]), data: j.data.map(r => {
        const o = {_st: r.roStatCd || ''};
        cfg.saTitles.forEach(t => { o[t] = tf[t] ? val(tf[t], r) : ''; });
        return o;
      })};
    }
  } catch (e) { sa = {err: String(e).slice(0, 120)}; }
  // (12/03) 목록 화면이 긴 글을 "...(중략)"으로 줄여 줌 -> 줄어든 RO만 RO 상세 조회로 전체 글을 받아 바꿔 넣음
  //   고객의견=고객요청 목록, 작업지시서의견=딜러의견 P, 내부의견=딜러의견 I. 전화·메일은 여기서 바로 가림. 실패하면 줄어든 글 그대로 둠
  try {
    if (sa && sa.data && cfg.fullText) {
      const cache = (window.__roFullCache = window.__roFullCache || {});
      const mask = s => String(s || '').replace(/0\d{1,2}[-\s]?\d{3,4}[-\s]?\d{4}/g, '(번호생략)').replace(/[\w.+-]+@[\w.-]+/g, '(메일생략)');
      const FLDS = [['고객의견', 'req'], ['작업지시서의견', 'P'], ['내부의견', 'I']];
      const cut = /\(중략\)/;
      const base = {sDlrCd: cfg.dealer, sBizAreaCd: '032', sBrchCd: (cfg.branches || [])[0] || '73'};
      const post = async (u, b) => {
        const rr = await w.fetch(u, {method: 'POST', headers: H, body: JSON.stringify(b), credentials: 'include'});
        const jj = JSON.parse(await rr.text());
        return (jj && jj.data) || [];
      };
      const want = sa.data.filter(r => (r['서비스타입'] || '') === '사고수리' && FLDS.some(x => cut.test(r[x[0]] || '')))
        .sort((a, b) => String(b['차량접수일시']).localeCompare(String(a['차량접수일시'])));
      const st = {cut: want.length, fetched: 0, cached: 0, fail: 0, left: 0};
      const todo = [];
      want.forEach(r => {
        const k = r['RO번호'] + '|' + r['RO갱신일시'];
        if (cache[k]) { st.cached++; FLDS.forEach(x => { if (cache[k][x[0]]) r[x[0]] = cache[k][x[0]]; }); } else todo.push(r);
      });
      st.left = Math.max(0, todo.length - 150);
      const run = todo.slice(0, 150);
      for (let i = 0; i < run.length; i += 5) {
        await Promise.all(run.slice(i, i + 5).map(async r => {
          const ro = r['RO번호'], k = ro + '|' + r['RO갱신일시'], got = {};
          try {
            for (const x of FLDS) {
              if (!cut.test(r[x[0]] || '')) continue;
              let lines;
              if (x[1] === 'req') {
                lines = (await post('/ser/ro/roMng/selectRoCustReqList.do', Object.assign({sRoNo: ro}, base))).map(o => o.custReqMtr);
              } else {
                lines = (await post('/ser/ro/roMng/selectRoDlrOpinionList.do', Object.assign({recordCountPerPage: 100, pageIndex: 1,
                  firstIndex: 0, lastIndex: 100, sRoNo: ro, sDlrOpinionTp: x[1]}, base))).map(o => o.dlrOpinionMtr);
              }
              lines = lines.map(s => mask(s).trim()).filter(s => s);
              if (lines.length) got[x[0]] = lines.join('^');
            }
            cache[k] = got; st.fetched++;
            FLDS.forEach(x => { if (got[x[0]]) r[x[0]] = got[x[0]]; });
          } catch (e) { st.fail++; }
        }));
      }
      sa.full = st;
    }
  } catch (e) { if (sa) sa.fullErr = String(e).slice(0, 100); }
  return {rows: rows, total: j.total, lines: j.data.length, items: items, sa: sa};
}
"""

WORK_JS = r"""
async (cfg) => {
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const link = [...document.querySelectorAll('a')].find(a => a.textContent.trim() === cfg.menu);
  if (!link) return {err: 'NO_MENU'};
  const find = () => [...document.querySelectorAll('iframe')].find(f => /timeClkg/.test(f.src));
  let f = find();
  if (!f) link.click();
  let w = null;
  for (let i = 0; i < 80 && !w; i++) {
    await sleep(500);
    f = find();
    try { if (f && f.contentWindow.jQuery && f.contentWindow.jQuery('#grid').length) w = f.contentWindow; } catch (e) {}
  }
  if (!w) return {err: 'NO_IFRAME'};
  await sleep(800);
  const $ = w.jQuery;
  const post = (u, b) => new Promise((res, rej) => $.ajax({url: u, type: 'POST', contentType: 'application/json; charset=utf-8',
    dataType: 'json', data: JSON.stringify(b), timeout: 60000, success: res, error: (x, s, e) => rej(s + ' ' + e)}));
  const base = {sDlrCd: cfg.dealer, sBizAreaCd: '032', sBrchCd: cfg.branch};
  const s = new Date(Date.now() - cfg.days * 864e5).toISOString(), e = new Date().toISOString();
  let L;
  try {
    L = await post('/ser/ro/roMng/selectRoMngStatus.do', Object.assign({recordCountPerPage: 3000, pageIndex: 1, firstIndex: 0, lastIndex: 3000,
      sRoStartDt: s, sRoEndDt: e, sRoNo: '', sRoStat: '', sCarRegNo: '', sVinNo: '', sCustNm: '', sChrgSaId: ''}, base));
  } catch (err) { return {err: 'LIST_FAIL', detail: String(err).slice(0, 100)}; }
  const ros = (L.data || []).filter(r => r.svcType === cfg.svc);
  if (!ros.length) return {err: 'NO_RO'};
  const out = []; let fail = 0;
  for (let i = 0; i < ros.length; i += 5) {
    await Promise.all(ros.slice(i, i + 5).map(async r => {
      try {
        const d = await post('/ser/ro/timeClkg/selectTimeClkgDetailList.do', Object.assign({recordCountPerPage: 100, pageIndex: 1, firstIndex: 0, lastIndex: 100, sRoNo: r.roNo}, base));
        (d.data || []).forEach(x => out.push({ro: r.roNo, car: (r.carNo || '').trim(), nm: x.wrkNm || '', st: x.wrkStatNm || '', u: x.wrkUsrNm || '',
          s: x.wrkStartDtime || '', e: x.wrkEndDtime || '', bay: x.bayNo || ''}));
      } catch (err) { fail++; }
    }));
  }
  if (fail > ros.length * 0.2) return {err: 'TOO_MANY_FAIL', detail: fail + '/' + ros.length};
  return {rows: out, ros: ros.length, fail: fail};
}
"""

# (12/03) 사고수리 RO의 작업항목(품목명) 읽기. RO상세현황 화면의 목록 요청 + selectRoOperItemList (읽기만)
ITEM_JS = r"""
async (cfg) => {
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const find = () => [...document.querySelectorAll('iframe')].find(f => /selectRoMngStatusMain/.test(f.src));
  let f = find();
  if (!f) {
    const link = [...document.querySelectorAll('a')].filter(a => a.textContent.trim() === cfg.menu).pop();
    if (!link) return {err: 'NO_MENU'};
    link.click();
  }
  let w = null;
  for (let i = 0; i < 80 && !w; i++) {
    await sleep(500);
    f = find();
    try { if (f && f.contentWindow.jQuery) w = f.contentWindow; } catch (e) {}
  }
  if (!w) return {err: 'NO_IFRAME'};
  await sleep(800);
  const $ = w.jQuery;
  const post = (u, b) => new Promise((res, rej) => $.ajax({url: u, type: 'POST', contentType: 'application/json; charset=utf-8',
    dataType: 'json', data: JSON.stringify(b), timeout: 60000, success: res, error: (x, s, e) => rej(s + ' ' + e)}));
  const base = {sDlrCd: cfg.dealer, sBizAreaCd: '032', sBrchCd: cfg.branch};
  const s = new Date(Date.now() - cfg.days * 864e5).toISOString(), e = new Date().toISOString();
  let L;
  try {
    L = await post('/ser/ro/roMng/selectRoMngStatus.do', Object.assign({recordCountPerPage: 3000, pageIndex: 1, firstIndex: 0, lastIndex: 3000,
      sRoStartDt: s, sRoEndDt: e, sRoNo: '', sRoStat: '', sCarRegNo: '', sVinNo: '', sCustNm: '', sChrgSaId: ''}, base));
  } catch (err) { return {err: 'LIST_FAIL', detail: String(err).slice(0, 100)}; }
  const ros = (L.data || []).filter(r => r.svcType === cfg.svc && /^(상담완료|정비시작)$/.test(String(r.roStatNm || '').trim()));
  const out = []; let fail = 0;
  for (let i = 0; i < ros.length; i += 5) {
    await Promise.all(ros.slice(i, i + 5).map(async r => {
      try {
        const d = await post('/ser/ro/roMng/selectRoOperItemList.do', Object.assign({recordCountPerPage: 100, pageIndex: 1, firstIndex: 0, lastIndex: 100, sRoNo: r.roNo}, base));
        // 공임 줄만 (부품명·도장재료비 같은 작업이 아닌 줄은 뺌)
        const names = (d.data || []).filter(x => String(x.itemTpNm || '').trim() === '공임')
          .map(x => String(x.itemNm || '').replace(/\s+/g, ' ').trim()).filter(x => x && !/재료비/.test(x));
        if (names.length) out.push({ro: r.roNo, car: (r.carNo || '').trim(), sa: (r.chrgSaNm || '').trim(), stat: String(r.roStatNm || '').trim(), items: names});
      } catch (err) { fail++; }
    }));
  }
  if (fail) return {err: 'ITEM_FAIL', detail: fail + '/' + ros.length};   // 일부라도 실패하면 이번에는 안 올림 (옛 품목명을 지우지 않게)
  return {rows: out, ros: ros.length, fail: fail};
}
"""

TURNOVER_JS = r"""
async (cfg) => {
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const link = [...document.querySelectorAll('a')].find(a => a.textContent.trim() === cfg.menu);
  if (!link) return {err: 'NO_MENU'};
  const find = () => [...document.querySelectorAll('iframe')].find(f => /selectTurnoverIntegration/.test(f.src));
  let f = find();
  if (!f) link.click();
  let w = null;
  for (let i = 0; i < 80 && !w; i++) {
    await sleep(500);
    f = find();
    try { if (f && f.contentWindow.jQuery && f.contentWindow.document.getElementById('btnSearch')) w = f.contentWindow; } catch (e) {}
  }
  if (!w) return {err: 'NO_IFRAME'};
  await sleep(800);
  const $ = w.jQuery;
  const post = (u, b) => new Promise((res, rej) => $.ajax({url: u, type: 'POST', contentType: 'application/json; charset=utf-8',
    dataType: 'json', data: JSON.stringify(b), timeout: 60000, success: res, error: (x, s, e) => rej(s + ' ' + e)}));
  const out = [];
  for (const m of cfg.months) {
    const body = {recordCountPerPage: 30, pageIndex: 1, firstIndex: 0, lastIndex: 30, sSearchDtType: 'M',
      sSearchStartDt: m.start, sSearchEndDt: m.end, sSaleType: '', sBrandList: [], sSeriesList: [],
      sDlrCd: cfg.dealer, sBizAreaCd: cfg.bizArea, sBrchCdList: cfg.branches, excelBrchCd: ''};
    let j;
    try { j = await post('/rpt/dealerTurnover/selectInvoiceTypeSalesTrendByMonthly.do', body); }
    catch (err) { return {err: 'FETCH_FAIL', detail: String(err).slice(0, 100)}; }
    if (!j || !Array.isArray(j.data)) return {err: 'BAD_RESPONSE'};
    // sechType 30 = Total 행. Insurance 열 = tuovInc* (부품 + 공임 = Sub Total)
    out.push({month: m.month, rows: j.data.filter(r => r.invDt && r.sechType === '30')
      .map(r => ({d: r.invDt, p: r.tuovIncParts || 0, l: r.tuovIncLbr || 0}))});
  }
  return {months: out};
}
"""

MENU_JS = "(t) => [...document.querySelectorAll('a')].some(a => a.textContent.trim() === t)"


# ---------- 공통 ----------
def load_config():
    cfg = dict(DEFAULTS)
    try:
        with open(CONFIG_FILE, "r", encoding="utf-8-sig") as f:
            cfg.update(json.load(f))
    except FileNotFoundError:
        pass
    if not cfg["profile_dir"]:
        base = os.environ.get("LOCALAPPDATA") or os.path.expanduser("~")
        cfg["profile_dir"] = os.path.join(base, "GyeyangBP", "dms_profile")
    return cfg


def log(msg):
    line = "[{}] {}".format(dt.datetime.now().strftime("%m-%d %H:%M:%S"), msg)
    try:
        print(line)
    except Exception:
        pass
    try:
        os.makedirs(DATA, exist_ok=True)
        if os.path.exists(LOG_FILE) and os.path.getsize(LOG_FILE) > 1024 * 1024:
            os.replace(LOG_FILE, os.path.join(DATA, "dms_log_{}.txt".format(dt.datetime.now().strftime("%Y%m%d-%H%M"))))
        with open(LOG_FILE, "a", encoding="utf-8") as f:
            f.write(line + "\n")
    except Exception:
        pass


def beat(stage):
    try:
        os.makedirs(DATA, exist_ok=True)
        tmp = BEAT_FILE + ".tmp"
        with open(tmp, "w", encoding="utf-8") as f:
            f.write("{}|{}|{}".format(dt.datetime.now().strftime("%Y-%m-%d %H:%M:%S"), stage, os.getpid()))
        os.replace(tmp, BEAT_FILE)
    except Exception:
        pass


def read_beat():
    try:
        with open(BEAT_FILE, "r", encoding="utf-8") as f:
            p = f.read().strip().split("|")
        return dt.datetime.strptime(p[0], "%Y-%m-%d %H:%M:%S"), p[1], int(p[2])
    except Exception:
        return None


def read_state():
    try:
        with open(STATE_FILE, "r", encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return {}


def write_state(st):
    try:
        tmp = STATE_FILE + ".tmp"
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump(st, f, ensure_ascii=False)
        os.replace(tmp, STATE_FILE)
        return True
    except Exception as e:
        log("state.json 저장 실패: {}".format(str(e)[:100]))
        return False


def pid_is_ours(pid):
    """그 PID 가 정말 이 프로그램인지 (PID 는 재사용될 수 있음)"""
    if os.name != "nt":
        try:
            with open("/proc/{}/cmdline".format(pid), "rb") as f:
                return b"dms_refresh" in f.read()
        except Exception:
            return False
    try:
        out = subprocess.run(
            ["powershell", "-NoProfile", "-Command",
             "(Get-CimInstance Win32_Process -Filter \"ProcessId={}\").CommandLine".format(int(pid))],
            capture_output=True, text=True, timeout=30, creationflags=0x08000000).stdout
        return "dms_refresh" in out
    except Exception:
        return False


def acquire_lock():
    """같은 프로그램은 하나만. 잠금 파일을 열어 둔 채로 유지."""
    os.makedirs(DATA, exist_ok=True)
    fh = open(LOCK_FILE, "a+")
    try:
        if os.name == "nt":
            import msvcrt
            fh.seek(0)
            msvcrt.locking(fh.fileno(), msvcrt.LK_NBLCK, 1)
        else:
            import fcntl
            fcntl.flock(fh.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
        return fh
    except OSError:
        fh.close()
        return None


LAST = {"items": []}


# ---------- 결과 만들기 / 보내기 ----------
def short_dt(s):
    """'2026-11-25 16:58:00' -> '11/25 16:58' (날짜가 없으면 빈칸)"""
    s = str(s or "").strip()
    if len(s) >= 16 and s[4] == "-" and s[7] == "-":
        return "{}/{} {}".format(s[5:7], s[8:10], s[11:16])
    return ""


def build_table(rows, now, items=None):
    ts = now.strftime("%Y-%m-%d %H:%M")
    dates = {}
    for x in (items or []):          # 한 RO 에 줄이 여러 개면 첫 줄 (일일보고와 같은 기준)
        if x["n"] not in dates:
            dates[x["n"]] = (short_dt(x.get("pre")), short_dt(x.get("inv")))
    table = [HEADER]
    for i, r in enumerate(rows):
        d = dates.get(str(r[0]), ("", ""))
        table.append([str(r[0]), str(r[1]), str(r[2]), ts if i == 0 else "", d[0], d[1]])
    return table


def save_csv(table):
    buf = io.StringIO()
    csv.writer(buf, lineterminator="\r\n").writerows(table)
    tmp = CSV_FILE + ".tmp"
    with open(tmp, "w", encoding="utf-8-sig", newline="") as f:
        f.write(buf.getvalue())
    os.replace(tmp, CSV_FILE)


def post_sheet(cfg, table):
    body = json.dumps({"token": cfg["token"], "action": "invoice", "rows": table}, ensure_ascii=False).encode("utf-8")
    last = None
    for i in range(3):
        try:
            req = urllib.request.Request(cfg["web_app_url"], data=body,
                                         headers={"Content-Type": "application/json; charset=utf-8"})
            with urllib.request.urlopen(req, timeout=90) as r:
                txt = r.read().decode("utf-8", "replace")
            try:
                res = json.loads(txt)
            except Exception:
                raise RuntimeError("웹 앱 응답이 JSON 이 아님: " + txt[:80])
            if not res.get("ok"):
                raise RuntimeError("웹 앱이 거부: " + str(res.get("error", txt[:80])))
            return res
        except Exception as e:
            last = e
            time.sleep(5 * (i + 1))
    raise last


def do_refresh(page, cfg):
    """한 번 갱신. 반환: (성공 여부, 한 줄 설명)"""
    sa_on = bool(cfg.get("sa_enabled") and cfg.get("sa_web_app_url") and cfg.get("sa_token"))
    res = page.evaluate(FETCH_JS, {"menu": cfg["menu_text"], "months": cfg["months_back"],
                                   "dealer": cfg["dealer_code"], "branches": cfg["branch_codes"],
                                   "svc": cfg["service_types"], "saTitles": SA_TITLES if sa_on else [],
                                   "fullText": bool(cfg.get("sa_fulltext", True))})
    if not isinstance(res, dict) or res.get("err"):
        err = (res or {}).get("err", "UNKNOWN") if isinstance(res, dict) else "UNKNOWN"
        det = (res or {}).get("detail", "") if isinstance(res, dict) else ""
        return False, "my DMS 조회 실패({}{})".format(err, " " + det if det else "")
    rows = res["rows"]
    LAST["items"] = res.get("items") or []
    n = len(rows)
    if n == 0:
        return False, "조회 결과 이상(0건) - 시트에 쓰지 않음"
    st = read_state()
    prev = int(st.get("last_rows") or 0)
    if prev and n < prev * float(cfg["min_ratio"]):
        return False, "조회 결과 이상({}건, 지난번 {}건보다 크게 줄어듦) - 시트에 쓰지 않음".format(n, prev)
    now = dt.datetime.now()
    table = build_table(rows, now, LAST["items"])
    save_csv(table)
    n_open = sum(1 for r in rows if r[2] == "N")
    if cfg["web_app_url"]:
        post_sheet(cfg, table)
        msg = "갱신 완료 - 총 {}건, 미완료 {}건".format(n, n_open)
    else:
        msg = "조회 완료(시험 모드, 시트에는 안 씀) - 총 {}건, 미완료 {}건".format(n, n_open)
    st.update({"last_rows": n, "last_ok": now.strftime("%Y-%m-%d %H:%M:%S"), "last_msg": msg})
    write_state(st)
    if sa_on:
        try:
            msg += " / " + do_sa_upload(cfg, res.get("sa"))
        except Exception as e:
            msg += " / SA통합 올림 실패: {}".format(str(e)[:120])
    return True, msg


def sa_rows(sa):
    """RO 리포트 줄 → RO번호별 한 줄 (취소 줄은 뺌, 같은 RO 여러 줄이면 첫 줄)"""
    out, seen = [], set()
    for o in sa.get("data") or []:
        if o.get("_st") == "07":
            continue
        ro = str(o.get("RO번호") or "").strip()
        if not ro or ro in seen:
            continue
        seen.add(ro)
        r = {t: str(o.get(t) or "").strip() for t in SA_TITLES}
        if re.fullmatch(r"\d{2}", r["RO상태"]):
            r["RO상태"] = RO_STAT.get(r["RO상태"], r["RO상태"])
        out.append(r)
    return out


def sa_on_cfg(cfg):
    return bool(cfg.get("sa_enabled") and cfg.get("sa_web_app_url") and cfg.get("sa_token"))


def sa_due(cfg, now, last):
    if not sa_on_cfg(cfg) or now.weekday() not in cfg["sa_weekdays"]:
        return False
    if not (cfg["sa_hour_from"] <= now.hour <= cfg["sa_hour_to"]):
        return False
    return time.time() - last >= cfg["sa_interval_min"] * 60


def do_sa_only(page, cfg):
    """RO 리포트만 다시 읽어 SA통합 시트에 올림 (가정산 시트에는 쓰지 않음)"""
    res = page.evaluate(FETCH_JS, {"menu": cfg["menu_text"], "months": cfg["months_back"],
                                   "dealer": cfg["dealer_code"], "branches": cfg["branch_codes"],
                                   "svc": cfg["service_types"], "saTitles": SA_TITLES,
                                   "fullText": bool(cfg.get("sa_fulltext", True))})
    if not isinstance(res, dict) or res.get("err"):
        err = (res or {}).get("err", "UNKNOWN") if isinstance(res, dict) else "UNKNOWN"
        return False, "SA통합 조회 실패({})".format(err)
    return True, do_sa_upload(cfg, res.get("sa"))


def do_sa_upload(cfg, sa):
    if not isinstance(sa, dict) or sa.get("err"):
        return "SA통합 자료 없음({})".format((sa or {}).get("err", "") if isinstance(sa, dict) else "")
    rows = sa_rows(sa)
    if not rows:
        return "SA통합 0건 - 안 올림"
    if not any(r["노트의견"] or r["고객의견"] for r in rows):
        return "SA통합 의견 칸이 모두 비어 있어 안 올림 (화면 머리글 확인 필요: 못 찾은 칸 {})".format(",".join(sa.get("missing") or []))
    added = changed = 0
    step = int(cfg.get("sa_chunk") or 300)
    for i in range(0, len(rows), step):
        part = rows[i:i + step]
        body = json.dumps({"token": cfg["sa_token"], "action": "ro_upload", "last": i + step >= len(rows), "rows": part},
                          ensure_ascii=False).encode("utf-8")
        last = None
        for k in range(3):
            try:
                req = urllib.request.Request(cfg["sa_web_app_url"], data=body,
                                             headers={"Content-Type": "application/json; charset=utf-8"})
                with urllib.request.urlopen(req, timeout=180) as r:
                    res = json.loads(r.read().decode("utf-8", "replace"))
                if not res.get("ok"):
                    raise RuntimeError("웹 앱이 거부: " + str(res.get("error")))
                added += int(res.get("added") or 0)
                changed += int(res.get("changed") or 0)
                last = None
                break
            except Exception as e:
                last = e
                time.sleep(5 * (k + 1))
        if last:
            raise last
    miss = sa.get("missing") or []
    fu = sa.get("full") or {}
    ftxt = " / 전체글 줄임 {}건 중 새로 {}·재사용 {}·실패 {}·남음 {}".format(fu.get("cut", 0), fu.get("fetched", 0), fu.get("cached", 0), fu.get("fail", 0), fu.get("left", 0)) if fu else (" / 전체글 오류 " + str(sa.get("fullErr"))) if sa.get("fullErr") else ""
    return "SA통합 올림 RO {}건(새 {}, 갱신 {}){}{}".format(len(rows), added, changed,
                                                       " / 못 찾은 칸: " + ",".join(miss) if miss else "", ftxt)



# ---------- 작업진행현황 (my DMS -> 시트 'DMS작업') ----------
WORK_HEADER = ["RO번호", "차량번호", "부서", "작업자", "상태", "작업명", "시작", "종료", "갱신시각", "베이"]


def classify_work(x, ir_names):
    """한 작업 줄을 판/도/IR 로 나눔. 해당 없으면 ''. (IR 명단이 한 작업=IR, 작업명 Body=판, Paint=도)"""
    u = str(x.get("u") or "").strip()
    nm = str(x.get("nm") or "").strip()
    if u in ir_names:
        return "IR"
    if nm.startswith("Body"):
        return "판"
    if nm.startswith("Paint"):
        return "도"
    return ""


def build_work_table(items, now, ir_names):
    ts = now.strftime("%Y-%m-%d %H:%M")
    table = [WORK_HEADER]
    for x in sorted(items, key=lambda a: (a["ro"], a.get("s") or "")):
        d = classify_work(x, ir_names)
        if not d:
            continue
        done = str(x.get("st") or "") == "작업완료"
        table.append([x["ro"], x.get("car", ""), d, x.get("u", ""), "작업완료" if done else "작업중",
                      str(x.get("nm", ""))[:300], short_dt(x.get("s")), short_dt(x.get("e")), ts if len(table) == 1 else "", str(x.get("bay") or "")])
    return table


def post_work(cfg, table):
    body = json.dumps({"token": cfg["token"], "action": "work", "rows": table}, ensure_ascii=False).encode("utf-8")
    last = None
    for i in range(3):
        try:
            req = urllib.request.Request(cfg["web_app_url"], data=body,
                                         headers={"Content-Type": "application/json; charset=utf-8"})
            with urllib.request.urlopen(req, timeout=90) as r:
                txt = r.read().decode("utf-8", "replace")
            res = json.loads(txt)
            if not res.get("ok"):
                raise RuntimeError("웹 앱이 거부: " + str(res.get("error", txt[:80])))
            return res
        except Exception as e:
            last = e
            time.sleep(5 * (i + 1))
    raise last


def do_work(page, cfg):
    """작업진행현황을 읽어 시트에 올림. 반환: (성공 여부, 한 줄 설명)"""
    res = page.evaluate(WORK_JS, {"menu": cfg["work_menu_text"], "days": cfg["work_days_back"], "svc": cfg["work_svc"],
                                  "dealer": cfg["dealer_code"], "branch": cfg["branch_codes"][0]})
    if not isinstance(res, dict) or res.get("err"):
        err = (res or {}).get("err", "UNKNOWN") if isinstance(res, dict) else "UNKNOWN"
        det = (res or {}).get("detail", "") if isinstance(res, dict) else ""
        return False, "작업진행현황 조회 실패({}{})".format(err, " " + det if det else "")
    now = dt.datetime.now()
    table = build_work_table(res["rows"], now, set(cfg["ir_names"]))
    n = len(table) - 1
    if n == 0:
        return False, "작업진행현황 이상(0건) - 시트에 쓰지 않음"
    n_go = sum(1 for r in table[1:] if r[4] == "작업중")
    if cfg["web_app_url"]:
        post_work(cfg, table)
        return True, "작업현황 갱신 - RO {}건, 작업 {}줄(작업중 {})".format(res.get("ros"), n, n_go)
    return True, "작업현황 조회 완료(시험 모드, 시트에는 안 씀) - 작업 {}줄(작업중 {})".format(n, n_go)


def post_json(url, payload, timeout=120):
    """웹 앱에 JSON 을 보내고 ok 가 아니면 예외. 3번까지 다시 시도 (같은 값을 덮어쓰는 요청에만 쓸 것)"""
    body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
    last = None
    for i in range(3):
        try:
            req = urllib.request.Request(url, data=body, headers={"Content-Type": "application/json; charset=utf-8"})
            with urllib.request.urlopen(req, timeout=timeout) as r:
                res = json.loads(r.read().decode("utf-8", "replace"))
            if not res.get("ok"):
                raise RuntimeError("웹 앱이 거부: " + str(res.get("error")))
            return res
        except Exception as e:
            last = e
            time.sleep(5 * (i + 1))
    raise last


# ---------- 턴오버 통합 리포트 (my DMS -> SA 통합 시트 '타겟' 탭) ----------
MONTH_EN = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]


def turnover_months(now):
    """지난달과 이번 달. start/end 는 화면이 보내는 것과 같은 모양 (한국시간 1일·말일 0시를 UTC 로)"""
    first = dt.datetime(now.year, now.month, 1)
    prev = (first - dt.timedelta(days=1)).replace(day=1)
    out = []
    for s in (prev, first):
        last = (s + dt.timedelta(days=32)).replace(day=1) - dt.timedelta(days=1)
        out.append({"month": s.strftime("%Y-%m"),
                    "start": (s - dt.timedelta(hours=9)).strftime("%Y-%m-%dT%H:%M:%S.000Z"),
                    "end": (last - dt.timedelta(hours=9)).strftime("%Y-%m-%dT%H:%M:%S.000Z")})
    return out


def build_turnover(months, now):
    """화면 조회 결과 -> 올릴 값. 이상하면 ValueError. 보험 총계 = Insurance 열 Total 행의 부품+공임"""
    ts = now.strftime("%Y-%m-%d %H:%M")
    out = []
    for m in months:
        name = MONTH_EN[int(m["month"][5:7]) - 1]
        rows = m.get("rows") or []
        if len(rows) != 1:
            raise ValueError("{} 합계 줄이 하나가 아님({}줄)".format(m["month"], len(rows)))
        r = rows[0]
        if r.get("d") != name:
            raise ValueError("{} 조회에 다른 달({}) 값이 섞임".format(m["month"], r.get("d")))
        out.append({"month": m["month"], "ins": int(round(r["p"])) + int(round(r["l"])), "at": ts})
    if not out:
        raise ValueError("조회 결과 없음")
    prev = out[0]
    if prev["ins"] <= 0:
        raise ValueError("지난달({}) 보험매출이 0 - 조회 이상".format(prev["month"]))
    return out


def do_turnover(page, cfg):
    """턴오버 통합 리포트를 읽어 SA 통합 시트에 올림. 반환: (성공 여부, 한 줄 설명)"""
    now = dt.datetime.now()
    res = page.evaluate(TURNOVER_JS, {"menu": cfg["turnover_menu_text"], "months": turnover_months(now),
                                      "dealer": cfg["dealer_code"], "bizArea": cfg["turnover_biz_area"],
                                      "branches": cfg["branch_codes"]})
    if not isinstance(res, dict) or res.get("err"):
        err = (res or {}).get("err", "UNKNOWN") if isinstance(res, dict) else "UNKNOWN"
        det = (res or {}).get("detail", "") if isinstance(res, dict) else ""
        return False, "턴오버 조회 실패({}{})".format(err, " " + det if det else "")
    months = build_turnover(res["months"], now)
    post_json(cfg["sa_web_app_url"], {"token": cfg["sa_token"], "action": "turnover_upload", "months": months})
    cur = months[-1]
    return True, "턴오버 올림 {} 보험 총계 {:,}원".format(cur["month"], cur["ins"])


def turnover_expected(cfg, now):
    """지금까지 올라갔어야 하는 날: 19시가 지났으면 오늘, 아니면 어제 (어제 못 올렸으면 켜지는 대로 따라 올림)"""
    day = now if now.hour >= cfg["turnover_hour"] else now - dt.timedelta(days=1)
    return day.strftime("%Y-%m-%d")


def turnover_due(cfg, now, st):
    if not (cfg.get("turnover_enabled") and cfg.get("sa_web_app_url") and cfg.get("sa_token")):
        return False
    return str(st.get("turnover_done") or "") < turnover_expected(cfg, now)


ITEMS_HEADER = ["RO번호", "차량번호", "담당SA", "상태(DMS)", "품목명", "갱신시각"]


def post_items(cfg, table):
    body = json.dumps({"token": cfg["token"], "action": "items", "rows": table}, ensure_ascii=False).encode("utf-8")
    req = urllib.request.Request(cfg["web_app_url"], data=body,
                                 headers={"Content-Type": "application/json; charset=utf-8"})
    with urllib.request.urlopen(req, timeout=90) as r:
        txt = r.read().decode("utf-8", "replace")
    res = json.loads(txt)
    if not res.get("ok"):
        raise RuntimeError("웹 앱이 거부: " + str(res.get("error", txt[:80])))
    return res


def do_items(page, cfg):
    """사고수리 상담완료·정비시작 RO의 품목명을 읽어 시트 'DMS품목'에 올림. 반환: (성공 여부, 한 줄 설명)"""
    res = page.evaluate(ITEM_JS, {"menu": cfg["items_menu_text"], "days": cfg["items_days_back"], "svc": cfg["work_svc"],
                                  "dealer": cfg["dealer_code"], "branch": cfg["branch_codes"][0]})
    if not isinstance(res, dict) or res.get("err"):
        err = (res or {}).get("err", "UNKNOWN") if isinstance(res, dict) else "UNKNOWN"
        return False, "품목명 조회 실패({})".format(err)
    now = dt.datetime.now().strftime("%Y-%m-%d %H:%M")
    table = [ITEMS_HEADER]
    for x in sorted(res["rows"], key=lambda a: a["ro"]):
        table.append([x["ro"], x["car"], x["sa"], x["stat"], " / ".join(x["items"])[:1500], now])
    if cfg["web_app_url"]:
        post_items(cfg, table)
        return True, "품목명 갱신 - 사고수리 RO {}건".format(len(table) - 1)
    return True, "품목명 조회 완료(시험 모드) - {}건".format(len(table) - 1)


def items_due(cfg, now, last):
    if not cfg.get("items_enabled"):
        return False
    if now.weekday() not in cfg["work_weekdays"]:
        return False
    if not (cfg["work_hour_from"] <= now.hour <= cfg["work_hour_to"]):
        return False
    return time.time() - last >= cfg["items_interval_min"] * 60


def work_due(cfg, now, last):
    if not cfg.get("work_enabled"):
        return False
    if now.weekday() not in cfg["work_weekdays"]:
        return False
    if not (cfg["work_hour_from"] <= now.hour <= cfg["work_hour_to"]):
        return False
    return time.time() - last >= cfg["work_interval_min"] * 60


# ---------- 일일보고 ----------
WEEK = "월화수목금토일"
PLATE_RE = re.compile(r"\d{2,3}[가-힣]\d{4}")


def wash_plates_today(cfg, now):
    """세차방 감시 기록(log.txt)에서 오늘 처리된 차량번호 (중복 제거, 올라온 순서)"""
    path = os.path.join(cfg["wash_data_dir"], "log.txt")
    pre = now.strftime("[%m-%d ")
    out = []
    pats = ("체크 완료:", "체크 안 함:", "시트에 없음", "업무현황 입력:")
    try:
        with open(path, "r", encoding="utf-8-sig", errors="replace") as f:
            for ln in f:
                if not ln.startswith(pre):
                    continue
                for p in pats:
                    i = ln.find(p)
                    if i >= 0:
                        rest = ln[i + len(p):].strip()
                        m = PLATE_RE.search(rest)
                        if m and m.group(0) not in out:
                            out.append(m.group(0))
                        break
    except Exception:
        return None
    return out


def by_sa(sas, counts):
    parts = ["{} {}".format(n, counts.get(n, 0)) for n in sas]
    for n in counts:
        if n not in sas:
            parts.append("{} {}".format(n, counts[n]))
    return " · ".join(parts)


def pack_memo(lines, limit=200):
    """줄들을 200자 이내 메시지들로 묶음 (긴 줄은 쉼표 기준으로 나눔)"""
    parts, cur = [], ""
    for ln in lines:
        pieces = [ln]
        if len(ln) > limit:
            pieces, c = [], ""
            for tok in ln.split(", "):
                if c and len(c) + len(tok) + 2 > limit:
                    pieces.append(c)
                    c = ""
                c += (", " if c else "") + tok
            if c:
                pieces.append(c)
        for pc in pieces:
            if cur and len(cur) + 1 + len(pc) > limit:
                parts.append(cur)
                cur = ""
            cur += ("\n" if cur else "") + pc
    if cur:
        parts.append(cur)
    return parts


def build_daily(cfg, items, plates, now):
    today = now.strftime("%Y-%m-%d")
    # 한 RO 에 줄이 여러 개여도 한 건으로 셈 (11/16 감사: 줄마다 세면 건수가 부풀 수 있음)
    seen_ro, uniq = set(), []
    for x in items:
        if x["n"] in seen_ro:
            continue
        seen_ro.add(x["n"])
        uniq.append(x)
    items = uniq
    ipgo = sum(1 for x in items if str(x["pub"]).startswith(today))
    ga, inv = {}, {}
    ga_cars, inv_cars = [], []   # 가정산·인보이스 처리 차량 (RO, 차량번호, SA, 시각)
    both, ga_only, inv_only = [], [], []   # 11/18 요청: 가정산만 / 가정산→인보이스 / 인보이스만 구분
    for x in items:
        is_ga = str(x["pre"]).startswith(today)
        is_inv = str(x["inv"]).startswith(today)
        rec = {"ro": x["n"], "car": x.get("car", "") or x["n"], "sa": x["sa"]}
        if is_ga:
            ga[x["sa"]] = ga.get(x["sa"], 0) + 1
            ga_cars.append(dict(rec, t=str(x["pre"])))
        if is_inv:
            inv[x["sa"]] = inv.get(x["sa"], 0) + 1
            inv_cars.append(dict(rec, t=str(x["inv"])))
        if is_ga and is_inv:
            both.append(rec)
        elif is_ga:
            ga_only.append(rec)
        elif is_inv:
            inv_only.append(rec)
    nga, ninv = sum(ga.values()), sum(inv.values())
    sas = cfg["daily_sas"]
    # 11/18 요청: 작업완료(세차방) 차량 중 가정산·인보이스 미완료 대수
    by_car = {}
    for x in items:
        c = str(x.get("car", "")).replace(" ", "")
        if c and (c not in by_car or x["n"] > by_car[c]["n"]):   # 같은 차 RO 여러 개면 최근 RO
            by_car[c] = x
    done_no_ga, done_no_inv, done_nodms = [], [], []
    for pl in plates:
        x = by_car.get(pl.replace(" ", ""))
        if not x:
            done_nodms.append(pl)
        elif not str(x["pre"]).strip():
            done_no_ga.append({"car": pl, "ro": x["n"], "sa": x["sa"]})
        elif not str(x["inv"]).strip():
            done_no_inv.append({"car": pl, "ro": x["n"], "sa": x["sa"]})

    def cnt(lst):
        c = {}
        for r in lst:
            c[r["sa"]] = c.get(r["sa"], 0) + 1
        return c

    head = "{}월 {}일 ({}) · {}시 기준".format(now.month, now.day, WEEK[now.weekday()], cfg["daily_hour"])
    done = "없음" if not plates else ", ".join(plates)
    line = "━━━━━━━━━━━━"
    sec = ["💰 정산 (당일 처리, SA별)",
           " · 가정산→인보이스 {}대 ({})".format(len(both), by_sa(sas, cnt(both))),
           " · 가정산만 {}대 ({})".format(len(ga_only), by_sa(sas, cnt(ga_only))),
           " · 인보이스만 {}대 ({})".format(len(inv_only), by_sa(sas, cnt(inv_only)))]
    def sa_cnt(lst):
        c = {}
        for r in lst:
            c[r["sa"]] = c.get(r["sa"], 0) + 1
        return " · ".join("{} {}".format(k, v) for k, v in c.items())
    done_line = " · 가정산 미완료 {}대{} / 인보이스 미완료 {}대{}".format(
        len(done_no_ga), " ({})".format(sa_cnt(done_no_ga)) if done_no_ga else "",
        len(done_no_inv), " ({})".format(sa_cnt(done_no_inv)) if done_no_inv else "")
    if done_nodms:
        done_line += " / DMS 확인 안 됨 {}대".format(len(done_nodms))
    full = "\n".join([
        line, "📋 계양 B/P 일일 현황", "📅 " + head, line,
        "🚗 입고  {}건 (사고수리 RO 기준, 취소 제외)".format(ipgo)] + sec + [
        "✅ 완료  {}대 (세차방 기준)".format(len(plates)), done_line,
        line, "완료 차량: " + done])
    plain = full
    for e in ("📋 ", "📅 ", "🚗 ", "💰 ", "✅ "):
        plain = plain.replace(e, "")
    # 나와의 채팅용 (한 번에 200자 이내)
    memo_lines = ["📋 계양 B/P 일일 현황 {}/{}({}) {}시".format(now.month, now.day, WEEK[now.weekday()], cfg["daily_hour"]),
                  "🚗 입고 {}건 · ✅ 완료 {}대(세차방)".format(ipgo, len(plates)), "완료 중" + done_line.replace(" · ", " ", 1)] + \
                 [l.replace(" · ", "", 1) if l.startswith(" · ") else l for l in sec]
    memo = pack_memo(memo_lines)
    if plates:
        memo += pack_memo(["완료 차량: " + done])
    return {"date": today, "built": now.strftime("%Y-%m-%d %H:%M:%S"), "ipgo": ipgo, "ga": nga, "inv": ninv,
            "both": len(both), "ga_only": len(ga_only), "inv_only": len(inv_only),
            "ga_sa": ga, "inv_sa": inv, "ga_cars": ga_cars, "inv_cars": inv_cars,
            "done_no_ga": len(done_no_ga), "done_no_inv": len(done_no_inv), "done_no_ga_cars": done_no_ga,
            "done_no_inv_cars": done_no_inv, "done_nodms": done_nodms, "both_cars": both, "ga_only_cars": ga_only, "inv_only_cars": inv_only,
            "plates": plates, "text": full, "text_plain": plain, "memo_parts": memo}


def daily_due(cfg, now, st):
    if not cfg.get("daily_enabled"):
        return False
    if now.strftime("%Y-%m-%d") < cfg["daily_start_date"]:
        return False
    if now.weekday() not in cfg["daily_weekdays"]:
        return False
    if not (cfg["daily_hour"] <= now.hour < cfg["daily_until_hour"]):
        return False
    return st.get("daily_sent") != now.strftime("%Y-%m-%d")


def send_daily(cfg, rep):
    """PowerShell(STA)로 강기목님 방에 창 안 꺼내고 보냄. 반환 (성공 여부, 설명)"""
    path = os.path.join(DATA, "daily_report.json")
    with open(path, "w", encoding="utf-8") as f:
        json.dump(rep, f, ensure_ascii=False, indent=1)
    try:   # 날짜별 사본 (지난 날짜 가정산·인보이스 차량을 나중에 찾을 수 있게)
        hist = os.path.join(DATA, "daily_history")
        os.makedirs(hist, exist_ok=True)
        with open(os.path.join(hist, "daily_{}.json".format(rep["date"])), "w", encoding="utf-8") as f:
            json.dump(rep, f, ensure_ascii=False, indent=1)
    except Exception:
        pass
    if not cfg.get("daily_send_room", True):   # 강기목님 방 전송 끔 - 자료만 저장 (나와의 채팅용 memo_parts 는 Claude 예약이 읽음)
        return True, "SKIP 강기목님 방에는 보내지 않음(daily_send_room=false)"
    ps1 = os.path.join(HERE, "daily_send.ps1")
    r = subprocess.run(["powershell", "-STA", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", ps1,
                        "-ReportFile", path, "-Room", cfg["daily_room"]],
                       capture_output=True, timeout=600, creationflags=0x08000000 if os.name == "nt" else 0)
    try:
        with open(os.path.join(DATA, "daily_send_result.txt"), "r", encoding="utf-8-sig") as f:
            code, _, note = f.read().partition("|")
    except Exception:
        code, note = "FAIL", "전송 결과 파일을 못 읽음 (종료코드 {})".format(r.returncode)
    return code in ("OK", "UNSURE"), (code + " " + note).strip()


def do_daily(page, cfg):
    now = dt.datetime.now()
    ok, msg = do_refresh(page, cfg)       # 가정산 갱신도 겸함 (최신 값으로 조회)
    if not ok:
        return False, "일일보고 자료 조회 실패: " + msg
    plates = wash_plates_today(cfg, now)
    if plates is None:
        return False, "세차방 기록(log.txt)을 못 읽음 - 일일보고 보류"
    rep = build_daily(cfg, LAST["items"], plates, now)
    if rep["ipgo"] == 0 and not LAST["items"]:
        return False, "조회 자료가 비어 일일보고 보류"
    try:
        os.remove(os.path.join(DATA, "daily_send_result.txt"))
    except OSError:
        pass
    sent, note = send_daily(cfg, rep)
    if sent:
        st = read_state()
        st["daily_sent"] = now.strftime("%Y-%m-%d")
        st["daily_msg"] = "입고 {} · 가정산 {}(인보이스까지 {} · 가정산만 {}) · 인보이스만 {} · 완료 {}대".format(rep["ipgo"], rep["ga"], rep["both"], rep["ga_only"], rep["inv_only"], len(plates))
        write_state(st)
        if note.startswith("SKIP"):
            return True, "일일보고 자료 저장 완료(강기목님 방 전송 안 함) - " + st["daily_msg"]
        return True, "일일보고 전송 완료({}) - ".format(note) + st["daily_msg"]
    return False, "일일보고 전송 못함: " + note


# ---------- 브라우저 ----------
class Win:
    """전용 창 최소화/다시 띄우기"""
    def __init__(self, context, page):
        self.cdp = None
        self.wid = None
        try:
            self.cdp = context.new_cdp_session(page)
            self.wid = self.cdp.send("Browser.getWindowForTarget")["windowId"]
        except Exception:
            pass

    def _set(self, state):
        try:
            if self.cdp and self.wid is not None:
                self.cdp.send("Browser.setWindowBounds", {"windowId": self.wid, "bounds": {"windowState": state}})
        except Exception:
            pass

    def hide(self):
        self._set("minimized")

    def show(self):
        self._set("normal")


def open_home(page, cfg):
    """홈 화면 열기. 반환: 'ok' | 'login' | 'net'"""
    try:
        page.goto(cfg["home_url"], wait_until="domcontentloaded", timeout=60000)
    except Exception:
        return "net"
    for _ in range(20):
        try:
            if page.evaluate(MENU_JS, cfg["menu_text"]):
                return "ok"
        except Exception:
            pass
        time.sleep(0.5)
    return "login"


def due_slot(cfg, now):
    if now.weekday() not in cfg["run_weekdays"]:
        return None
    if not (cfg["run_hour_from"] <= now.hour <= cfg["run_hour_to"]):
        return None
    if now.minute < cfg["run_minute"]:
        return None
    return now.strftime("%Y-%m-%d %H")


def run_loop():
    lock = acquire_lock()
    if not lock:
        print("이미 실행 중입니다.")
        return 2
    cfg = load_config()
    from playwright.sync_api import sync_playwright
    log("가정산 갱신 시작 (v1, {})".format("시험 모드" if not cfg["web_app_url"] else "시트 전송"))
    beat("시작")
    os.makedirs(cfg["profile_dir"], exist_ok=True)
    with sync_playwright() as p:
        kw = dict(user_data_dir=cfg["profile_dir"], headless=False, no_viewport=True,
                  args=["--disable-background-timer-throttling", "--disable-backgrounding-occluded-windows",
                        "--disable-renderer-backgrounding", "--window-size=1200,800", "--no-first-run",
                        "--no-default-browser-check"])
        if cfg["browser_path"]:
            kw["executable_path"] = cfg["browser_path"]
        elif cfg["browser"] == "chrome":
            kw["channel"] = "chrome"
        if os.environ.get("DMS_TEST_HEADLESS"):
            kw["headless"] = True
            kw["args"].append("--no-sandbox")
        context = p.chromium.launch_persistent_context(**kw)
        page = context.pages[0] if context.pages else context.new_page()
        win = Win(context, page)
        win.hide()

        state = ""            # ok / login / net
        done_slot = ""
        tries = {}
        first_done = False
        last_keep = time.time()
        once = bool(os.environ.get("DMS_TEST_ONCE"))
        dtries = {}
        last_daily_try = 0.0
        last_work = 0.0
        last_items = 0.0
        last_sa = time.time()   # 시작 직후 가정산 조회가 SA통합도 같이 올리므로 15분 뒤부터
        daily_done_day = ""   # 오늘 보냈음 (파일 저장이 실패해도 메모리에서 다시 보내지 않게)
        ttries = {}
        last_turnover_try = 0.0
        turnover_done = ""    # 올린 날 (state.json 저장이 실패해도 되풀이하지 않게)

        def go_home():
            nonlocal state
            s = open_home(page, cfg)
            if s != state:
                if s == "ok":
                    log("my DMS 로그인 확인")
                    win.hide()
                elif s == "login":
                    log("my DMS 로그인 필요 - 전용 창에서 로그인해 주세요")
                    win.show()
                else:
                    log("my DMS 접속 실패(네트워크) - 잠시 뒤 다시 시도")
                state = s
            return s

        go_home()
        while True:
            try:
                if page.is_closed():
                    log("전용 창이 닫혀 프로그램을 끝냅니다 (다시 켜려면 1_시작.bat)")
                    break
                now = dt.datetime.now()
                if state != "ok":
                    beat("로그인 필요" if state == "login" else "접속 실패")
                    time.sleep(10 if state == "login" else 60)
                    # 로그인 화면에서는 사용자가 입력 중일 수 있으니 새로고침하지 않고 메뉴가 보이는지만 확인
                    ok = False
                    try:
                        ok = bool(page.evaluate(MENU_JS, cfg["menu_text"]))
                    except Exception:
                        pass
                    if ok:
                        log("my DMS 로그인 확인")
                        win.hide()
                        state = "ok"
                        last_keep = time.time()
                    elif state == "net":
                        go_home()
                    if once and state != "ok":
                        break
                    continue

                if daily_done_day != now.strftime("%Y-%m-%d") and daily_due(cfg, now, read_state()) and dtries.get(now.strftime("%Y-%m-%d"), 0) < 6 \
                        and time.time() - last_daily_try > 300:
                    beat("일일보고")
                    dk = now.strftime("%Y-%m-%d")
                    dtries[dk] = dtries.get(dk, 0) + 1
                    last_daily_try = time.time()
                    try:
                        ok, msg = do_daily(page, cfg)
                    except Exception as e:
                        ok, msg = False, "일일보고 오류: {}".format(str(e)[:150])
                    if ok:
                        daily_done_day = dk
                    log(msg if ok else msg + " (5분 뒤 다시 시도, {}/6)".format(dtries[dk]))
                    last_keep = time.time()
                    continue

                tk = turnover_expected(cfg, now)
                if turnover_done != tk and turnover_due(cfg, now, read_state()) and ttries.get(tk, 0) < 6 \
                        and time.time() - last_turnover_try > 300:
                    beat("턴오버")
                    ttries[tk] = ttries.get(tk, 0) + 1
                    last_turnover_try = time.time()
                    try:
                        ok, msg = do_turnover(page, cfg)
                    except Exception as e:
                        ok, msg = False, "턴오버 오류: {}".format(str(e)[:150])
                    if ok:
                        turnover_done = tk
                        st = read_state()
                        st["turnover_done"] = tk
                        write_state(st)
                    log(msg if ok else msg + " (5분 뒤 다시 시도, {}/6)".format(ttries[tk]))
                    if not ok:
                        go_home()
                    last_keep = time.time()
                    continue

                if items_due(cfg, now, last_items):
                    beat("품목명")
                    last_items = time.time()
                    try:
                        ok, msg = do_items(page, cfg)
                    except Exception as e:
                        ok, msg = False, "품목명 오류: {}".format(str(e)[:150])
                    log(msg)
                    if not ok:
                        go_home()
                    last_keep = time.time()

                if work_due(cfg, now, last_work):
                    beat("작업현황")
                    last_work = time.time()
                    try:
                        ok, msg = do_work(page, cfg)
                    except Exception as e:
                        ok, msg = False, "작업현황 오류: {}".format(str(e)[:150])
                    log(msg)
                    if not ok:
                        go_home()
                    last_keep = time.time()
                    if once:
                        break
                    continue

                if first_done and sa_due(cfg, now, last_sa):
                    beat("SA통합")
                    last_sa = time.time()
                    try:
                        ok, msg = do_sa_only(page, cfg)
                    except Exception as e:
                        ok, msg = False, "SA통합 오류: {}".format(str(e)[:150])
                    log(msg)
                    if not ok:
                        go_home()
                    last_keep = time.time()
                    continue

                slot = due_slot(cfg, now)
                key = None
                if not first_done:
                    key = "startup"
                elif slot and slot != done_slot:
                    key = slot
                if key:
                    beat("조회 중")
                    tries[key] = tries.get(key, 0) + 1
                    try:
                        ok, msg = do_refresh(page, cfg)
                    except Exception as e:
                        ok, msg = False, "오류: {}".format(str(e)[:150])
                    log(msg if ok else msg + (" (다시 시도 예정)" if tries[key] < 2 else ""))
                    if ok or tries[key] >= 2:
                        first_done = True
                        if slot:
                            done_slot = slot
                        if key == "startup" and not slot:
                            pass
                    if not ok:
                        go_home()          # 로그인이 풀린 것인지 확인
                        if tries[key] < 2 and state == "ok":
                            time.sleep(60)
                    last_keep = time.time()
                    if once:
                        break
                    continue

                if time.time() - last_keep > cfg["keepalive_min"] * 60:
                    beat("새로고침")
                    go_home()
                    last_keep = time.time()
                beat("대기")
                time.sleep(20)
            except KeyboardInterrupt:
                break
            except Exception as e:
                log("오류: {}".format(str(e)[:200]))
                try:
                    with open(os.path.join(DATA, "last_error.txt"), "w", encoding="utf-8") as f:
                        f.write(traceback.format_exc())
                except Exception:
                    pass
                time.sleep(30)
        try:
            context.close()
        except Exception:
            pass
    beat("종료")
    log("가정산 갱신 종료")
    return 0


# ---------- 관리 명령 ----------
def running_pid():
    b = read_beat()
    if not b:
        return None
    if pid_is_ours(b[2]):
        return b[2]
    return None


def cmd_status():
    b = read_beat()
    pid = running_pid()
    cfg = load_config()
    print("=" * 50)
    print(" 가정산 갱신 (Playwright) 상태")
    print("=" * 50)
    print(" 프로그램 : {}".format("실행 중 (PID {})".format(pid) if pid else "꺼져 있음"))
    if b:
        age = (dt.datetime.now() - b[0]).total_seconds() / 60
        print(" 마지막 신호 : {} ({:.0f}분 전, 단계: {})".format(b[0].strftime("%m-%d %H:%M:%S"), age, b[1]))
    st = read_state()
    if st.get("last_ok"):
        print(" 마지막 성공 : {}  {}".format(st["last_ok"], st.get("last_msg", "")))
    print(" 방식 : {}".format("시트 전송" if cfg["web_app_url"] else "시험 모드 (시트에는 안 씀, data\\last_result.csv 만 만듦)"))
    print(" 자동시작 : {}".format("등록됨" if os.path.exists(startup_path()) else "등록 안 됨"))
    print("-" * 50)
    try:
        with open(LOG_FILE, "r", encoding="utf-8") as f:
            for ln in f.readlines()[-12:]:
                print(" " + ln.rstrip())
    except Exception:
        print(" (기록 없음)")
    print("=" * 50)


def pythonw():
    exe = sys.executable
    w = os.path.join(os.path.dirname(exe), "pythonw.exe")
    return w if os.path.exists(w) else exe


def cmd_start():
    if running_pid():
        print("이미 실행 중입니다.")
        cmd_status()
        return
    flags = 0x00000008 | 0x00000200 if os.name == "nt" else 0   # DETACHED_PROCESS | CREATE_NEW_PROCESS_GROUP
    subprocess.Popen([pythonw(), os.path.abspath(__file__), "--run"], cwd=HERE, creationflags=flags, close_fds=True)
    print("시작했습니다. 잠시 뒤 'Chromium' 창이 뜹니다.")
    print(" - 로그인 화면이 보이면 그 창에서 my DMS 에 로그인해 주세요.")
    print(" - 로그인되면 창은 저절로 최소화됩니다. 그 창은 닫지 말고 그대로 두세요.")
    time.sleep(12)
    cmd_status()


def cmd_stop():
    pid = running_pid()
    if not pid:
        print("실행 중이 아닙니다.")
        return
    if os.name == "nt":
        subprocess.run(["taskkill", "/PID", str(pid), "/T", "/F"], capture_output=True)
    else:
        os.kill(pid, 15)
    log("사용자가 중지함")
    print("껐습니다. 다른 연동프로그램에는 영향이 없습니다.")


def startup_path():
    base = os.path.join(os.environ.get("APPDATA", ""), r"Microsoft\Windows\Start Menu\Programs\Startup")
    return os.path.join(base, STARTUP_NAME)


def cmd_autostart(on):
    path = startup_path()
    if on:
        body = 'CreateObject("WScript.Shell").Run """{}"" ""{}"" --run", 0, False'.format(pythonw(), os.path.abspath(__file__))
        with open(path, "w", encoding="utf-16") as f:
            f.write(body)
        print("자동시작 등록 완료. PC를 켜면 저절로 시작됩니다 (로그인이 풀려 있으면 창이 떠서 기다립니다).")
    else:
        if os.path.exists(path):
            os.remove(path)
        print("자동시작을 해제했습니다.")


def main():
    arg = sys.argv[1] if len(sys.argv) > 1 else "--status"
    if arg == "--run":
        return run_loop()
    if arg == "--start":
        return cmd_start()
    if arg == "--stop":
        return cmd_stop()
    if arg == "--autostart-on":
        return cmd_autostart(True)
    if arg == "--autostart-off":
        return cmd_autostart(False)
    return cmd_status()


if __name__ == "__main__":
    try:
        sys.exit(main() or 0)
    except Exception:
        try:
            os.makedirs(DATA, exist_ok=True)
            with open(os.path.join(DATA, "last_error.txt"), "w", encoding="utf-8") as f:
                f.write(traceback.format_exc())
        except Exception:
            pass
        raise
