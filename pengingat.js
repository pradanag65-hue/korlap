// Mengirim notifikasi pengingat harian (Web Push tanpa isi pesan) ke korlap yang belum lapor.
const VAPID_PUBLIC = "BPRPuo5RLxjjfC0RCJ5slhjV7tt4gkFH3gXK2r9WPYqYbFk8K42bjIshNS8WGLkTrn_MMn1oLhvCiCUOLW70D3A";
const SUBJECT = "https://korlap.pradanag65.workers.dev";
const enc = new TextEncoder();
const b64u = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

export async function headerVapid(endpoint, jwkJson) {
  const head = b64u(enc.encode(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const claim = b64u(enc.encode(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: SUBJECT })));
  const key = await crypto.subtle.importKey("jwk", JSON.parse(jwkJson), { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, enc.encode(head + "." + claim));
  return "vapid t=" + head + "." + claim + "." + b64u(sig) + ", k=" + VAPID_PUBLIC;
}

async function skrip(env, body) {
  const r = await fetch(env.SCRIPT_URL, { method: "POST", body: JSON.stringify({ ...body, token: env.SHEET_TOKEN }) });
  return r.json();
}

// Satu tanda tangan dipakai untuk semua endpoint di layanan yang sama (hemat CPU)
async function pembuatHeader(jwkJson) {
  const key = await crypto.subtle.importKey("jwk", JSON.parse(jwkJson), { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const simpan = new Map();
  return async endpoint => {
    const aud = new URL(endpoint).origin;
    if (!simpan.has(aud)) {
      const head = b64u(enc.encode(JSON.stringify({ typ: "JWT", alg: "ES256" })));
      const claim = b64u(enc.encode(JSON.stringify({ aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: SUBJECT })));
      const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, enc.encode(head + "." + claim));
      simpan.set(aud, "vapid t=" + head + "." + claim + "." + b64u(sig) + ", k=" + VAPID_PUBLIC);
    }
    return simpan.get(aud);
  };
}

const JML_KELOMPOK = 15, MAKS_PER_JALAN = 40;
const kelompok = s => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0; return h % JML_KELOMPOK; };

// Dijalankan tiap menit pada 15 menit pertama jadwal; tiap menit mengurus satu kelompok
// (batas paket gratis: 50 pemanggilan keluar per jalan).
export async function kirimPengingat(env, event) {
  if (!env.SCRIPT_URL || !env.SHEET_TOKEN || !env.VAPID_PRIVATE_JWK) return { dilewati: "env belum lengkap" };
  const menit = event && event.scheduledTime ? new Date(event.scheduledTime).getUTCMinutes() : 0;
  const j = await skrip(env, { action: "push_daftar" });
  if (!j.ok) return { dilewati: j.error };
  const giliran = j.daftar.filter(x => kelompok(x.endpoint) === menit % JML_KELOMPOK);
  const target = giliran.filter(x => !x.sudah).slice(0, MAKS_PER_JALAN), mati = [];
  const header = await pembuatHeader(env.VAPID_PRIVATE_JWK);
  let terkirim = 0;
  await Promise.all(target.map(async x => {
    try {
      const r = await fetch(x.endpoint, { method: "POST", headers: { Authorization: await header(x.endpoint), TTL: "43200", Urgency: "normal" } });
      if (r.status === 404 || r.status === 410) mati.push(x.endpoint);
      else if (r.ok) terkirim++;
    } catch (e) {}
  }));
  if (mati.length) await skrip(env, { action: "push_buang", endpoints: mati });
  return { kelompok: menit % JML_KELOMPOK, kelompokIni: giliran.length, dikirim: terkirim, sudahLapor: giliran.length - target.length, dibuang: mati.length, totalLangganan: j.daftar.length };
}

const HOST_PUSH = /(^|\.)(fcm\.googleapis\.com|push\.services\.mozilla\.com|push\.apple\.com|notify\.windows\.com)$/;

// Kirim satu notifikasi tes ke HP milik pengguna yang sedang login
export async function kirimTes(env, endpoint) {
  let u;
  try { u = new URL(String(endpoint || "")); } catch (e) { return { ok: false, error: "Alamat notifikasi tidak valid" }; }
  if (u.protocol !== "https:" || !HOST_PUSH.test(u.hostname)) return { ok: false, error: "Alamat notifikasi tidak dikenal" };
  if (!env.VAPID_PRIVATE_JWK) return { ok: false, error: "Kunci VAPID belum dipasang di Cloudflare (VAPID_PRIVATE_JWK)" };
  try {
    const r = await fetch(endpoint, { method: "POST", headers: { Authorization: await headerVapid(endpoint, env.VAPID_PRIVATE_JWK), TTL: "600", Urgency: "high" } });
    if (r.ok) return { ok: true };
    if (r.status === 404 || r.status === 410) return { ok: false, error: "Langganan sudah tidak berlaku. Matikan lalu aktifkan notifikasi lagi." };
    if (r.status === 401 || r.status === 403) return { ok: false, error: "Kunci ditolak layanan notifikasi. Cek isi VAPID_PRIVATE_JWK." };
    return { ok: false, error: "Layanan notifikasi menolak (kode " + r.status + ")" };
  } catch (e) {
    return { ok: false, error: "Layanan notifikasi tidak terjangkau" };
  }
}
