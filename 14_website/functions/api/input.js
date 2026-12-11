// '(입력)' 칸 수기 입력 — 사이트에만 저장 (사용자 결정 12/11: 시트에는 쓰지 않음)
// GET  /api/input?book=bp&tab=판금           → { ok, values: { 차키: { 칸이름: { v, by, at } } } }
// POST /api/input  { book, tab, key, col, value }  value=null 이면 지움(시트 값이 다시 보임)
// 저장소: Cloudflare KV 바인딩 INPUTS (탭마다 JSON 한 덩어리). 로그인(Access) 확인 뒤에만.
import { verifyAccess, jsonResponse } from '../_lib/access.js';

const BOOKS = ['sa', 'bp'];
const norm = s => String(s == null ? '' : s).replace(/\s+/g, '');
const kvKey = (book, tab) => 'v1:' + book + ':' + tab;

async function gate(request, env) {
  const who = await verifyAccess(request, env);
  if (who.error) return { res: jsonResponse({ ok: false, error: who.error }, who.error === 'not_configured' ? 503 : 401) };
  if (!env.INPUTS) return { res: jsonResponse({ ok: false, error: 'input_not_configured' }, 503) };
  return { who };
}
function where(book, tab) {
  if (!BOOKS.includes(book)) return 'bad_book';
  if (!tab || tab.length > 100) return 'bad_tab';
  return '';
}
async function load(env, book, tab) {
  return (await env.INPUTS.get(kvKey(book, tab), { type: 'json' })) || {};
}

export async function onRequestGet({ request, env }) {
  const g = await gate(request, env);
  if (g.res) return g.res;
  const q = new URL(request.url).searchParams;
  const book = q.get('book') || '', tab = q.get('tab') || '';
  const bad = where(book, tab);
  if (bad) return jsonResponse({ ok: false, error: bad }, 400);
  return jsonResponse({ ok: true, values: await load(env, book, tab) });
}

export async function onRequestPost({ request, env }) {
  const g = await gate(request, env);
  if (g.res) return g.res;
  // 다른 사이트에서 몰래 보내는 저장 막기: 같은 주소에서 온 JSON 만
  const origin = request.headers.get('Origin');
  if (origin && origin !== new URL(request.url).origin) return jsonResponse({ ok: false, error: 'bad_origin' }, 403);
  if (!/^application\/json/i.test(request.headers.get('Content-Type') || '')) return jsonResponse({ ok: false, error: 'bad_type' }, 415);
  let b;
  try { b = await request.json(); } catch (e) { return jsonResponse({ ok: false, error: 'bad_json' }, 400); }
  const book = String(b.book || ''), tab = String(b.tab || ''), key = String(b.key || '').trim(), col = String(b.col || '').trim();
  const bad = where(book, tab);
  if (bad) return jsonResponse({ ok: false, error: bad }, 400);
  if (!key || key.length > 60) return jsonResponse({ ok: false, error: 'bad_key' }, 400);
  if (!norm(col).includes('(입력)') || col.length > 60) return jsonResponse({ ok: false, error: 'not_input_col' }, 400);
  if (b.value !== null && (typeof b.value !== 'string' || b.value.length > 2000)) return jsonResponse({ ok: false, error: 'bad_value' }, 400);

  const values = await load(env, book, tab);
  const car = values[key] || {};
  if (b.value === null) delete car[col];
  else car[col] = { v: b.value, by: g.who.email || '', at: new Date().toISOString() };
  if (Object.keys(car).length) values[key] = car; else delete values[key];
  if (Object.keys(values).length > 3000) return jsonResponse({ ok: false, error: 'too_many' }, 413);
  await env.INPUTS.put(kvKey(book, tab), JSON.stringify(values));
  return jsonResponse({ ok: true, values });
}
