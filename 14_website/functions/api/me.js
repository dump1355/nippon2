// GET /api/me — 로그인 확인용. 로그인한 이메일만 돌려줌 (데이터 없음)
import { verifyAccess, jsonResponse } from '../_lib/access.js';

export async function onRequestGet({ request, env }) {
  const who = await verifyAccess(request, env);
  if (who.error) return jsonResponse({ ok: false, error: who.error }, who.error === 'not_configured' ? 503 : 401);
  return jsonResponse({ ok: true, email: who.email });
}
