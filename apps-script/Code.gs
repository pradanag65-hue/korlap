const TAB = 'LaporanApp';
const KOL = ['id', 'nama', 'shift', 'tgl', 'jam', 'gps', 'lokasi', 'kerja', 'foto', 'user'];

// Jalankan sekali dari editor
function setup() {
  const ss = SpreadsheetApp.getActive();
  const sh = ss.getSheetByName(TAB) || ss.insertSheet(TAB);
  sh.getRange('A:J').setNumberFormat('@');
  sh.getRange(1, 1, 1, KOL.length).setValues([KOL]);
  if (!ss.getSheetByName('Users')) {
    const u = ss.insertSheet('Users');
    u.getRange('A:D').setNumberFormat('@');
    u.appendRow(['username', 'password', 'nama', 'role']);
  }
  DriveApp.getRootFolder();
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  try {
    const b = JSON.parse(e.postData.contents);
    const token = PropertiesService.getScriptProperties().getProperty('TOKEN');
    if (!token || b.token !== token) return out({ ok: false, error: 'Token salah' });
    lock.waitLock(20000);
    if (b.action === 'login') return out(login(b.user, b.pass));
    const me = cariUser(b.auth);
    if (!me) return out({ ok: false, logout: true, error: 'Akun tidak aktif' });
    const admin = me.role === 'admin';
    const sh = SpreadsheetApp.getActive().getSheetByName(TAB);
    const rows = sh.getDataRange().getDisplayValues().slice(1);

    if (b.action === 'list') {
      const data = rows.filter(r => r[0] && (admin || r[9] === me.user)).map(r => Object.fromEntries(KOL.map((k, i) => [k, r[i]])));
      return out({ ok: true, data: data, me: { user: me.user, nama: me.nama, role: me.role } });
    }
    if (b.action === 'delete') {
      if (!admin) return out({ ok: false, error: 'Khusus admin' });
      const i = rows.findIndex(r => r[0] === b.id);
      if (i >= 0) sh.deleteRow(i + 2);
      return out({ ok: true });
    }
    if (b.action === 'add') {
      const d = b.data;
      d.user = me.user;
      d.nama = me.nama;
      if (rows.some(r => r[0] === d.id)) return out({ ok: true });
      const m = String(d.foto).match(/^data:image\/jpeg;base64,(.+)$/);
      if (!m) return out({ ok: false, error: 'Foto tidak valid' });
      const blob = Utilities.newBlob(Utilities.base64Decode(m[1]), 'image/jpeg', d.id + '.jpg');
      d.foto = folder().createFile(blob).getUrl();
      const range = sh.getRange(sh.getLastRow() + 1, 1, 1, KOL.length);
      range.setNumberFormat('@').setValues([KOL.map(k => String(d[k] || ''))]);
      return out({ ok: true });
    }
    return out({ ok: false, error: 'Aksi tidak dikenal' });
  } catch (err) {
    return out({ ok: false, error: String(err) });
  } finally {
    lock.releaseLock();
  }
}

// Password diketik biasa di sheet, diubah jadi hash saat login pertama
function login(user, pass) {
  const cache = CacheService.getScriptCache();
  const key = 'gagal_' + String(user).toLowerCase();
  const gagal = Number(cache.get(key) || 0);
  if (gagal >= 5) return { ok: false, error: 'Terlalu banyak percobaan, tunggu 15 menit' };
  const u = cariUser(user);
  pass = String(pass || '');
  let cocok = false;
  if (u && u.role === 'korlap' && u.pass === '') {
    cocok = true;
  } else if (u && pass) {
    if (u.pass.indexOf('h:') === 0) {
      const p = u.pass.split(':');
      cocok = hash(p[1], pass) === p[2];
    } else if (u.pass === pass) {
      const salt = Utilities.getUuid();
      u.sheet.getRange(u.baris, 2).setValue('h:' + salt + ':' + hash(salt, pass));
      cocok = true;
    }
  }
  if (!cocok) {
    cache.put(key, String(gagal + 1), 900);
    return { ok: false, error: 'Username atau password salah' };
  }
  cache.remove(key);
  return { ok: true, me: { user: u.user, nama: u.nama, role: u.role } };
}

function cariUser(user) {
  const sheet = SpreadsheetApp.getActive().getSheetByName('Users');
  const v = sheet.getDataRange().getDisplayValues();
  const nama = String(user || '').trim().toLowerCase();
  for (let i = 1; i < v.length; i++) {
    const role = v[i][3].trim().toLowerCase();
    if (nama && v[i][0].trim().toLowerCase() === nama && (role === 'admin' || role === 'korlap'))
      return { user: nama, pass: v[i][1], nama: v[i][2], role: role, sheet: sheet, baris: i + 1 };
  }
  return null;
}

function hash(salt, pass) {
  return Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, salt + pass, Utilities.Charset.UTF_8));
}

function folder() {
  const it = DriveApp.getFoldersByName('Foto Laporan Lapangan');
  return it.hasNext() ? it.next() : DriveApp.createFolder('Foto Laporan Lapangan');
}

function out(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
