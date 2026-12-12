// Cloudflare Access 로그인 확인 (서버 쪽 잠금)
// Access가 앞에서 막아 주더라도, 설정이 빠지거나 잘못돼도 데이터가 새지 않도록
// 서버가 직접 로그인 표(JWT)를 다시 확인한다. 확인이 안 되면 데이터를 주지 않는다.
//
// 필요한 환경 변수 (Cloudflare Pages > 설정 > 변수):
//   ACCESS_TEAM_DOMAIN  예) https://<팀이름>.cloudflareaccess.com
//   ACCESS_AUD          Access 애플리케이션의 'Application Audience (AUD) Tag'

const CERT_TTL_MS = 10 * 60 * 1000;
let certCache = { url: '', at: 0, keys: [] };

function b64urlToBytes(s) {
  s = s.replace(/-/g, '+').replace(/_/g, '/');
  while (s.length % 4) s += '=';
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
function b64urlJson(s) {
  return JSON.parse(new TextDecoder().decode(b64urlToBytes(s)));
}

function tokenFrom(request) {
  const h = request.headers.get('Cf-Access-Jwt-Assertion');
  if (h) return h;
  const cookie = request.headers.get('Cookie') || '';
  const m = cookie.match(/(?:^|;\s*)CF_Authorization=([^;]+)/);
  return m ? m[1] : '';
}

async function getKeys(team, fetchImpl) {
  const url = team.replace(/\/+$/, '') + '/cdn-cgi/access/certs';
  if (certCache.url === url && Date.now() - certCache.at < CERT_TTL_MS && certCache.keys.length) return certCache.keys;
  const res = await fetchImpl(url);
  if (!res.ok) throw new Error('certs ' + res.status);
  const body = await res.json();
  certCache = { url, at: Date.now(), keys: body.keys || [] };
  return certCache.keys;
}

// 성공하면 { email } , 실패하면 { error }
export async function verifyAccess(request, env, fetchImpl = fetch) {
  const team = String(env.ACCESS_TEAM_DOMAIN || '').trim();
  const aud = String(env.ACCESS_AUD || '').trim();
  if (!/^https:\/\/[a-z0-9-]+\.cloudflareaccess\.com\/?$/i.test(team) || !aud) return { error: 'not_configured' };

  const token = tokenFrom(request);
  const parts = token.split('.');
  if (parts.length !== 3) return { error: 'no_login' };

  let header, payload;
  try { header = b64urlJson(parts[0]); payload = b64urlJson(parts[1]); } catch (e) { return { error: 'bad_token' }; }
  if (header.alg !== 'RS256') return { error: 'bad_token' };

  let keys;
  try { keys = await getKeys(team, fetchImpl); } catch (e) { return { error: 'certs' }; }
  const jwk = keys.find(k => k.kid === header.kid);
  if (!jwk) return { error: 'bad_token' };

  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64urlToBytes(parts[2]),
    new TextEncoder().encode(parts[0] + '.' + parts[1]));
  if (!ok) return { error: 'bad_token' };

  const now = Math.floor(Date.now() / 1000);
  const auds = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  if (!auds.includes(aud)) return { error: 'bad_token' };
  if (typeof payload.exp !== 'number' || payload.exp < now - 30) return { error: 'expired' };
  if (typeof payload.nbf === 'number' && payload.nbf > now + 30) return { error: 'bad_token' };
  if (payload.iss && String(payload.iss).replace(/\/+$/, '') !== team.replace(/\/+$/, '')) return { error: 'bad_token' };
  return { email: payload.email || '' };
}

export function jsonResponse(obj, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

// 테스트용
export function _resetCertCache() { certCache = { url: '', at: 0, keys: [] }; }
