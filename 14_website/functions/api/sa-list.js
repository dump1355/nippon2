// GET /api/sa-list — SA 통합 입고리스트 '통합목록' 탭 (읽기만)
// 로그인(Access) 확인 → 시트 웹 앱(action=web_list, 읽기 전용 토큰)에서 받아 1분 동안 재사용.
//
// 필요한 환경 변수 (비밀값은 '암호화'로 저장, 코드·문서에 적지 않음):
//   SA_URL        SA 통합 입고리스트 웹 앱 주소 (…/exec)
//   SA_WEB_TOKEN  web_list 전용 토큰 (시트 스크립트 속성 WEB_TOKEN 과 같은 값)
//   ACCESS_TEAM_DOMAIN, ACCESS_AUD (../_lib/access.js 참고)
import { verifyAccess, jsonResponse } from '../_lib/access.js';

const CACHE_SECONDS = 60;
const CACHE_KEY = 'https://cache.keyang-bp.internal/sa-list';

export async function onRequestGet(context) {
  const { request, env } = context;
  const who = await verifyAccess(request, env);
  if (who.error) {
    return jsonResponse({ ok: false, error: who.error }, who.error === 'not_configured' ? 503 : 401);
  }
  if (!env.SA_URL || !env.SA_WEB_TOKEN) return jsonResponse({ ok: false, error: 'sa_not_configured' }, 503);

  const cache = caches.default;
  const key = new Request(CACHE_KEY);
  const hit = await cache.match(key);
  if (hit) return jsonResponse(Object.assign(await hit.json(), { cached: true }));

  const url = new URL(env.SA_URL);
  url.searchParams.set('action', 'web_list');
  url.searchParams.set('token', env.SA_WEB_TOKEN);
  let data;
  try {
    const res = await fetch(url.toString(), { redirect: 'follow' });
    data = await res.json();
  } catch (e) {
    return jsonResponse({ ok: false, error: 'sheet_unreachable' }, 502);
  }
  if (!data || data.ok !== true || !Array.isArray(data.cols) || !Array.isArray(data.rows)) {
    return jsonResponse({ ok: false, error: 'sheet_' + String((data && data.error) || 'bad') }, 502);
  }
  const out = { ok: true, updated: data.updated || '', cols: data.cols, rows: data.rows, fetchedAt: new Date().toISOString() };
  context.waitUntil(cache.put(key, new Response(JSON.stringify(out), {
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'max-age=' + CACHE_SECONDS },
  })));
  return jsonResponse(out);
}
