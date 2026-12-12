// GET /api/tab?book=sa|bp            → 보이는 탭 목록
// GET /api/tab?book=sa|bp&tab=탭이름 → 그 탭을 시트 모양 그대로 (글자·색·병합·너비)
// 로그인(Access) 확인 → SA 시트 웹 앱(action=web_tab, 읽기 전용 WEB_TOKEN)에서 받음.
// 받아 둔 것(최대 15분)을 바로 보여 주고, 1분이 지났으면 뒤에서 새로 받아 둠.
// bp(계양B/P작업현황)도 SA 웹 앱이 대신 읽어 줌. 환경 변수는 sa-list.js 와 같음 (SA_URL, SA_WEB_TOKEN).
import { verifyAccess, jsonResponse } from '../_lib/access.js';

const FRESH_MS = 60 * 1000;   // 이보다 오래되면 뒤에서 새로 받음
const KEEP_SECONDS = 15 * 60; // 이만큼은 받아 둔 것을 먼저 보여 줌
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
  if (hit) {
    // 받아 둔 것을 바로 주고, 1분이 지났으면 뒤에서 새로 받아 둠 (시트 응답이 몇 초씩 걸려서)
    const old = await hit.json();
    if (Date.now() - Date.parse(old.fetchedAt || 0) > FRESH_MS) context.waitUntil(refresh(env, book, tab, cache, key).catch(() => {}));
    return jsonResponse(Object.assign(old, { cached: true }));
  }
  const data = await refresh(env, book, tab, cache, key);
  return jsonResponse(data, data.ok ? 200 : 502);
}

async function refresh(env, book, tab, cache, key) {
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
    return { ok: false, error: 'sheet_unreachable' };
  }
  if (!data || data.ok !== true) return { ok: false, error: 'sheet_' + String((data && data.error) || 'bad') };
  data.fetchedAt = new Date().toISOString();
  await cache.put(key, new Response(JSON.stringify(data), {
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'max-age=' + KEEP_SECONDS },
  }));
  return data;
}
