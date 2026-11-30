/* GET /api/eeum-subs?uid=<이음B 회원 번호> — 이음B 구독 상태 조회
   CONNECT.md "구독 → 회원 상태" 1번: 이음B가 서명 입장권으로 물어보고,
   이 서비스의 구독 상태를 돌려 준다. */
import { verifyEeumCall } from './sso-verify.js';

const AUD = 'unsong.bid';
const json = (o, s = 200) => new Response(JSON.stringify(o), {
  status: s, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }
});

async function rpc(env, fn, args) {
  const H = {
    apikey: env.SUPABASE_SERVICE_ROLE_KEY,
    authorization: 'Bearer ' + env.SUPABASE_SERVICE_ROLE_KEY,
    'content-type': 'application/json'
  };
  const r = await fetch(env.SUPABASE_URL + '/rest/v1/rpc/' + fn, {
    method: 'POST', headers: H, body: JSON.stringify(args || {})
  });
  const t = await r.text();
  if (!r.ok) {
    let m = t;
    try { m = JSON.parse(t).message || t; } catch {}
    throw new Error(m);
  }
  return t ? JSON.parse(t) : null;
}

async function logJti(env, authHeader, label) {
  const t = (authHeader || '').startsWith('Eeum ') ? authHeader.slice(5) : '';
  if (!t) return;
  const dot = t.indexOf('.');
  if (dot <= 0) return;
  try {
    const b64 = t.slice(0, dot).replace(/-/g, '+').replace(/_/g, '/');
    const pad = '='.repeat((4 - b64.length % 4) % 4);
    const pay = JSON.parse(atob(b64 + pad));
    const H = {
      apikey: env.SUPABASE_SERVICE_ROLE_KEY,
      authorization: 'Bearer ' + env.SUPABASE_SERVICE_ROLE_KEY,
      'content-type': 'application/json',
      prefer: 'return=minimal'
    };
    await fetch(env.SUPABASE_URL + '/rest/v1/eeum_sso_log', {
      method: 'POST', headers: H,
      body: JSON.stringify({ jti: pay.jti, admin_email: label, created_at: new Date().toISOString() })
    });
  } catch {}
}

export async function handleSubs(request, env) {
  if (request.method !== 'GET') return json({ error: 'GET만 됩니다' }, 405);

  const X = env.EEUM_SSO_JWK_X;
  if (!X) return json({ error: '준비 중' }, 503);

  const SR = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!SR) return json({ error: '준비 중' }, 503);

  try {
    const used = {
      async check(jti) {
        const H = { apikey: SR, authorization: 'Bearer ' + SR, accept: 'application/vnd.pgrst.object+json' };
        const r = await fetch(env.SUPABASE_URL + '/rest/v1/eeum_sso_log?jti=eq.' + jti, { headers: H });
        return r.ok && r.status !== 406;
      }
    };
    const payload = await verifyEeumCall(request.headers.get('authorization'), {
      aud: AUD, jwkX: X, used,
      method: 'GET', rawBody: '',
      sub: 'eeum-subs',
      act: 'subs-read'
    });

    // uid 일치 확인
    const url = new URL(request.url);
    const uid = url.searchParams.get('uid');
    if (!uid) return json({ error: 'uid가 없습니다' }, 400);
    if (payload.uid !== uid) return json({ error: '입장권 uid와 쿼리 uid가 다릅니다' }, 401);

    await logJti(env, request.headers.get('authorization'), 'eeum-subs:read');

    let result;
    try {
      result = await rpc(env, 'us_subs_get', { p_eeum_uid: uid });
    } catch (dbErr) {
      return json({ error: 'DB 오류' }, 502);
    }
    return json(result || { status: 'none' });

  } catch (e) {
    const m = e.message || '';
    const known = m.includes('인증') || m.includes('서명') || m.includes('만료') || m.includes('입장권')
      || m.includes('uid');
    return json({ error: known ? m : '입장권이 올바르지 않습니다' }, 401);
  }
}

/** 이음B에 구독 변경을 알리는 도우미 — 결제·해지·환불·입금 확인 뒤에 부른다 */
export async function notifySubsChanged(env, eeumUid) {
  if (!eeumUid) return;
  try {
    await fetch('https://eeum.bid/api/auth/subs-changed', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ svc: 'us', uid: eeumUid })
    });
  } catch {}
}
