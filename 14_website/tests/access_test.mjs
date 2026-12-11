// node tests/access_test.mjs — 서버 로그인 확인(access.js) 시험
import assert from 'node:assert/strict';
import { verifyAccess, _resetCertCache } from '../functions/_lib/access.js';

const team = 'https://demo-team.cloudflareaccess.com';
const aud = 'aud-tag-123';
const env = { ACCESS_TEAM_DOMAIN: team, ACCESS_AUD: aud };

const kp = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
const jwk = Object.assign(await crypto.subtle.exportKey('jwk', kp.publicKey), { kid: 'k1' });
const other = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);

const b64 = o => Buffer.from(typeof o === 'string' ? o : JSON.stringify(o)).toString('base64url');
async function sign(payload, key = kp.privateKey, header = { alg: 'RS256', kid: 'k1' }) {
  const data = b64(header) + '.' + b64(payload);
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(data));
  return data + '.' + Buffer.from(sig).toString('base64url');
}
let certCalls = 0;
const fetchImpl = async url => { certCalls++; assert.equal(url, team + '/cdn-cgi/access/certs'); return { ok: true, json: async () => ({ keys: [jwk] }) }; };
const req = (tok, cookie) => ({ headers: new Map(Object.entries(Object.assign({}, tok ? { 'Cf-Access-Jwt-Assertion': tok } : {}, cookie ? { Cookie: cookie } : {}))) });
const now = Math.floor(Date.now() / 1000);
const good = { aud: [aud], email: 'a@b.c', exp: now + 600, iat: now, iss: team };

let r;
r = await verifyAccess(req(await sign(good)), env, fetchImpl); assert.deepEqual(r, { email: 'a@b.c' });
r = await verifyAccess(req(null, 'x=1; CF_Authorization=' + await sign(good)), env, fetchImpl); assert.equal(r.email, 'a@b.c');
assert.equal(certCalls, 1, '인증서는 캐시해서 한 번만 받음');
r = await verifyAccess(req(await sign(good)), {}, fetchImpl); assert.equal(r.error, 'not_configured');
r = await verifyAccess(req(await sign(good)), { ACCESS_TEAM_DOMAIN: 'https://evil.example.com', ACCESS_AUD: aud }, fetchImpl); assert.equal(r.error, 'not_configured');
r = await verifyAccess(req(null), env, fetchImpl); assert.equal(r.error, 'no_login');
r = await verifyAccess(req(await sign(Object.assign({}, good, { aud: ['other'] }))), env, fetchImpl); assert.equal(r.error, 'bad_token');
r = await verifyAccess(req(await sign(Object.assign({}, good, { exp: now - 120 }))), env, fetchImpl); assert.equal(r.error, 'expired');
r = await verifyAccess(req(await sign(Object.assign({}, good, { iss: 'https://x.cloudflareaccess.com' }))), env, fetchImpl); assert.equal(r.error, 'bad_token');
r = await verifyAccess(req(await sign(good, other.privateKey)), env, fetchImpl); assert.equal(r.error, 'bad_token', '다른 키로 서명');
r = await verifyAccess(req(await sign(good, kp.privateKey, { alg: 'none', kid: 'k1' })), env, fetchImpl); assert.equal(r.error, 'bad_token');
r = await verifyAccess(req(await sign(good, kp.privateKey, { alg: 'RS256', kid: 'zz' })), env, fetchImpl); assert.equal(r.error, 'bad_token');
const t = await sign(good); r = await verifyAccess(req(t.slice(0, -4) + 'AAAA'), env, fetchImpl); assert.equal(r.error, 'bad_token', '서명 변조');
_resetCertCache();
r = await verifyAccess(req(await sign(good)), env, async () => ({ ok: false, status: 500 })); assert.equal(r.error, 'certs');
console.log('access_test: 모두 통과');
