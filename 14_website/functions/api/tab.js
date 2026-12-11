// GET /api/tab?book=sa|bp            → 보이는 탭 목록
// GET /api/tab?book=sa|bp&tab=탭이름 → 그 탭을 시트 모양 그대로 (글자·색·병합·너비)
// 로그인(Access) 확인 → SA 시트 웹 앱(action=web_tab, 읽기 전용 WEB_TOKEN)에서 받아 1분 동안 재사용.
// bp(계양B/P작업현황)도 SA 웹 앱이 대신 읽어 줌. 환경 변수는 sa-list.js 와 같음 (SA_URL, SA_WEB_TOKEN).
import { verifyAccess, jsonResponse } from '../_lib/access.js';

const CACHE_SECONDS = 60;
const BOOKS = ['sa', 'bp'];

export async function onRequestGet(context) {
  const { request, env } = context;
  const who = await verifyAccess(request, env);
  if (who.error) return jsonResponse({ ok: false, error: who.error }, who.error === 'not_configured' ? 503 : 401);
  if (!env.SA_URL || !env.SA_WEB_TOKEN) return jsonResponse({ ok: false, error: 'sa_not_configured' }, 503);

  const q = new URL(request.url).searchParams;
  const book = q.get('book') || 'sa';
  const tab = (q.get('tab') || '').slice(0, 100);
  if (!BOOKS.includes(book)) return jsonResponse({ ok: false, error: 'bad_book' }, 400);

  const cache = caches.default;
  const key = new Request('https://cache.keyang-bp.internal/tab?b=' + book + '&t=' + encodeURIComponent(tab));
  const hit = await cache.match(key);
  if (hit) return jsonResponse(Object.assign(await hit.json(), { cached: true }));

  const url = new URL(env.SA_URL);
  url.searchParams.set('action', 'web_tab');
  url.searchParams.set('token', env.SA_WEB_TOKEN);
  url.searchParams.set('book', book);
  if (tab) url.searchParams.set('tab', tab);
  let data;
  try {
    const res = await fetch(url.toString(), { redirect: 'follow' });
    data = await res.json();
  } catch (e) {
    return jsonResponse({ ok: false, error: 'sheet_unreachable' }, 502);
  }
  if (!data || data.ok !== true) return jsonResponse({ ok: false, error: 'sheet_' + String((data && data.error) || 'bad') }, 502);
  data.fetchedAt = new Date().toISOString();
  context.waitUntil(cache.put(key, new Response(JSON.stringify(data), {
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'max-age=' + CACHE_SECONDS },
  })));
  return jsonResponse(data);
}
