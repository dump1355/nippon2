// GET /api/map → 현장맵 데이터 (보기 전용)
// 로그인(Access) 확인 → 인보이스 웹 앱(action=map, 현장맵 전용 토큰)에서 받아 그대로 돌려줌.
// 환경 변수 (사용자가 Cloudflare에 직접 넣음): MAP_URL = 인보이스 웹 앱 주소, MAP_TOKEN = 현장맵 전용 토큰.
// 위치 지정(assign)·묶기(merge) 같은 쓰기는 여기서 하지 않는다.
import { verifyAccess, jsonResponse } from '../_lib/access.js';

const KEEP_SECONDS = 20; // 여러 사람이 동시에 열어도 시트에는 20초에 한 번만

export async function onRequestGet(context) {
  const { request, env } = context;
  const who = await verifyAccess(request, env);
  if (who.error) return jsonResponse({ ok: false, error: who.error }, who.error === 'not_configured' ? 503 : 401);
  if (!env.MAP_URL || !env.MAP_TOKEN) return jsonResponse({ ok: false, error: 'map_not_configured' }, 503);

  const cache = caches.default;
  const key = new Request('https://cache.keyang-bp.internal/map');
  const hit = await cache.match(key);
  if (hit) return jsonResponse(Object.assign(await hit.json(), { cached: true }));

  const url = new URL(env.MAP_URL);
  url.searchParams.set('action', 'map');
  url.searchParams.set('token', env.MAP_TOKEN);
  let data;
  try {
    const res = await fetch(url.toString(), { redirect: 'follow' });
    data = await res.json();
  } catch (e) {
    return jsonResponse({ ok: false, error: 'sheet_unreachable' }, 502);
  }
  if (!data || data.ok !== true) return jsonResponse({ ok: false, error: 'sheet_' + String((data && data.error) || 'bad') }, 502);
  await cache.put(key, new Response(JSON.stringify(data), {
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'max-age=' + KEEP_SECONDS },
  }));
  return jsonResponse(data);
}
