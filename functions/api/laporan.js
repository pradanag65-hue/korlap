import { kirimTes } from '../../pengingat.js';
const enc = new TextEncoder();
const b64 = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64 = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const out = (data, status) => Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });

export async function onRequest({ request, env }) {
  const kurang = ['SCRIPT_URL', 'SHEET_TOKEN', 'SESSION_SECRET'].filter(k => !env[k]);
  if (kurang.length) return out({ error: 'Env belum ada: ' + kurang.join(', ') }, 500);
  const key = await crypto.subtle.importKey('raw', enc.encode(env.SESSION_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
  try {
    const body = request.method === 'POST' ? await request.json() : { action: 'list' };
    delete body.auth;
    if (body.action !== 'login') {
      const [p, s] = (request.headers.get('authorization') || '').split('.');
      let sesi;
      try {
        if (await crypto.subtle.verify('HMAC', key, unb64(s), enc.encode(p))) sesi = JSON.parse(new TextDecoder().decode(unb64(p)));
      } catch (e) {}
      if (!sesi || sesi.exp < Date.now()) return out({ error: 'Sesi habis, masuk lagi' }, 401);
      body.auth = sesi.u;
    }
    if (body.action === 'push_tes') { const h = await kirimTes(env, body.endpoint); return out(h, h.ok ? 200 : 400); }
    const r = await fetch(env.SCRIPT_URL, { method: 'POST', body: JSON.stringify({ ...body, token: env.SHEET_TOKEN }) });
    const j = await r.json();
    if (j.ok && (body.action === 'login' || body.action === 'ganti_username')) {
      const p = b64(enc.encode(JSON.stringify({ u: j.me.user, exp: Date.now() + 12 * 3600e3 })));
      j.session = p + '.' + b64(await crypto.subtle.sign('HMAC', key, enc.encode(p)));
    }
    return out(j, j.ok ? 200 : j.logout ? 401 : 400);
  } catch (e) {
    return out({ error: 'Apps Script tidak merespons dengan benar' }, 502);
  }
}
