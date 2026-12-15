// Statut — page publique d'état des services, avec maintenances programmées. Aucune dépendance.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { DARK, LIGHT, themeCss } from './themes.js';
import { renderPage } from './page.js';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const DATA = process.env.DATA_DIR || '/data';
const PORT = Number(process.env.PORT) || 3000;
const UPLOADS = path.join(DATA, 'icones');

// Démarre en root uniquement pour préparer /data, puis abandonne ces droits.
fs.mkdirSync(UPLOADS, { recursive: true });
if (process.getuid?.() === 0 && process.env.PUID !== '0') {
  const uid = Number(process.env.PUID) || 99, gid = Number(process.env.PGID) || 100;
  const own = p => { fs.lchownSync(p, uid, gid); if (fs.lstatSync(p).isDirectory()) for (const f of fs.readdirSync(p)) own(path.join(p, f)); };
  own(DATA);
  process.setgroups([]); process.setgid(gid); process.setuid(uid);
}

/* ---------- Stockage ---------- */
const readJson = f => {
  for (const p of [f, f + '.bak']) {
    try { return JSON.parse(fs.readFileSync(p, 'utf8')); }
    catch (e) { if (e.code !== 'ENOENT') console.error(`Lecture impossible de ${p} : ${e.message}`); }
  }
  return null;
};
const writeJson = (f, v) => {
  fs.writeFileSync(f + '.tmp', JSON.stringify(v, null, 2), { mode: 0o600 });
  if (fs.existsSync(f)) fs.copyFileSync(f, f + '.bak');
  fs.renameSync(f + '.tmp', f);
};
const DB = path.join(DATA, 'statut.json'), AUTH = path.join(DATA, 'acces.json');
const id = () => crypto.randomBytes(6).toString('hex');

const DEFAULTS = {
  settings: { title: 'Statut', intro: '', logo: '', mode: 'auto', dark: 'Ardoise', light: 'Clair', interval: 60, umamiScript: '', umamiId: '' },
  services: [
    ['Jellyfin', 'Films et séries', 'jellyfin'], ['Plex', 'Films et séries', 'plex'], ['Karakeep', 'Liens et favoris', 'karakeep'],
    ['Kavita', 'Livres et BD', 'kavita'], ['FreshRSS', 'Fil d’actualités', 'freshrss'], ['Mealie', 'Recettes', 'mealie']
  ].map(([name, desc, icon]) => ({ id: id(), name, desc, icon, url: '', checkUrl: '', visible: true })),
  maintenances: [], incidents: []
};

if (process.argv[2] === 'reinitialiser-mot-de-passe') {
  for (const f of [AUTH, AUTH + '.bak']) fs.rmSync(f, { force: true });
  console.log('Mot de passe effacé. Redémarre le container : un nouveau code apparaîtra dans ses logs.');
  process.exit(0);
}

let db = readJson(DB);
if (!db && (fs.existsSync(DB) || fs.existsSync(DB + '.bak'))) { console.error('statut.json est illisible : arrêt pour ne pas l’écraser.'); process.exit(1); }
db = { ...structuredClone(DEFAULTS), ...db, settings: { ...DEFAULTS.settings, ...db?.settings } };
const save = () => writeJson(DB, db);
save();

/* ---------- Surveillance ---------- */
const live = new Map(); // id -> { up: true|false|null, fails, reason, since }
let lastCheck = null;

async function probe(url) {
  try {
    const r = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(10_000), headers: { 'user-agent': 'Statut/0.1' } });
    r.body?.cancel().catch(() => {});
    // 401/403 : le service répond, il demande juste une connexion
    return r.status < 400 || r.status === 401 || r.status === 403 ? { up: true } : { up: false, reason: `Réponse HTTP ${r.status}` };
  } catch (e) {
    const c = e.cause?.code || e.name;
    const t = { TimeoutError: 'Pas de réponse en 10 s', ENOTFOUND: 'Adresse introuvable (DNS)', EAI_AGAIN: 'DNS indisponible', ECONNREFUSED: 'Connexion refusée', CERT_HAS_EXPIRED: 'Certificat expiré', EHOSTUNREACH: 'Machine injoignable' };
    return { up: false, reason: t[c] || `Erreur : ${c}` };
  }
}
async function checkOne(s, confirm = true) {
  const url = s.checkUrl || s.url;
  if (!url) { live.delete(s.id); return; }
  let r = await probe(url);
  // un échec isolé est revérifié avant d'afficher « Hors ligne »
  if (!r.up && confirm && live.get(s.id)?.up !== false) { await new Promise(ok => setTimeout(ok, 5000)); r = await probe(url); }
  const cur = db.services.find(x => x.id === s.id);
  if (!cur || (cur.checkUrl || cur.url) !== url) return;
  const prev = live.get(s.id);
  live.set(s.id, { ...r, since: prev?.up === r.up ? prev.since : Date.now() });
}
let running = null;
const checkAll = () => running ??= Promise.all(db.services.map(s => checkOne(s))).finally(() => { lastCheck = Date.now(); running = null; });
let timer;
const loop = () => { clearTimeout(timer); checkAll().finally(() => { clearTimeout(timer); timer = setTimeout(loop, db.settings.interval * 1000); }); };

/* ---------- Accès admin ---------- */
const sha = t => crypto.createHash('sha256').update(t).digest('hex');
const same = (a, b) => crypto.timingSafeEqual(Buffer.from(sha(a)), Buffer.from(sha(b)));
// un seul calcul à la fois : une rafale de connexions ne peut pas saturer la mémoire
let queue = Promise.resolve();
const scrypt = (p, salt) => queue = queue.catch(() => {}).then(() => derive(p, salt));
const derive = (p, salt) => new Promise((ok, ko) => crypto.scrypt(p, salt, 64, { N: 16384, r: 8, p: 5, maxmem: 64 * 1024 * 1024 }, (e, k) => e ? ko(e) : ok(k.toString('hex'))));
const getAuth = () => readJson(AUTH);
const setupCode = crypto.randomBytes(4).toString('hex').toUpperCase();
const DAY = 86_400_000;

const tries = new Map();
const ipOf = req => String(req.headers['x-real-ip'] || req.socket.remoteAddress);
function throttled(req) {
  const now = Date.now();
  for (const [k, v] of tries) if (v.until < now) tries.delete(k);
  return (tries.get(ipOf(req))?.n || 0) >= 8 || (tries.get('*')?.n || 0) >= 100;
}
const failed = req => { for (const k of [ipOf(req), '*']) { const t = tries.get(k) || { n: 0, until: Date.now() + 15 * 60_000 }; t.n++; tries.set(k, t); } };

const token = req => /(?:^|;\s*)statut=([\w-]+)/.exec(req.headers.cookie || '')?.[1];
function isAdmin(req) {
  const t = token(req), a = t && getAuth();
  return !!a?.sessions?.some(s => s.h === sha(t) && s.exp > Date.now());
}
const cookie = (req, v, age) => `statut=${v}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${age}${req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : ''}`;
function openSession(req, res, a) {
  const t = crypto.randomBytes(32).toString('base64url');
  a.sessions = [...(a.sessions || []).filter(s => s.exp > Date.now()), { h: sha(t), exp: Date.now() + 30 * DAY }].slice(-20);
  writeJson(AUTH, a);
  res.setHeader('Set-Cookie', cookie(req, t, 30 * 86400));
}

/* ---------- Validation ---------- */
class Bad extends Error { constructor(m, code = 400) { super(m); this.code = code; } }
const str = (v, max, label, need) => {
  const s = typeof v === 'string' ? v.trim() : '';
  if (need && !s) throw new Bad(`${label} : champ obligatoire.`);
  if (s.length > max) throw new Bad(`${label} : ${max} caractères maximum.`);
  return s;
};
const link = (v, label) => {
  const s = str(v, 500, label);
  if (!s) return '';
  let u; try { u = new URL(s); } catch { throw new Bad(`${label} : adresse invalide. Elle doit commencer par https:// ou http://.`); }
  if (!/^https?:$/.test(u.protocol)) throw new Bad(`${label} : seules les adresses http et https sont acceptées.`);
  if (u.username || u.password) throw new Bad(`${label} : retire l’identifiant et le mot de passe de l’adresse.`);
  return u.href;
};
const BUILTIN = ['jellyfin', 'plex', 'karakeep', 'kavita', 'freshrss', 'mealie'];
const icon = v => BUILTIN.includes(v) || (/^[a-f0-9]{12}\.(png|webp|jpg|svg)$/.test(v || '') && fs.existsSync(path.join(UPLOADS, v))) ? v : '';
const targets = v => {
  if (v === 'all') return 'all';
  const l = Array.isArray(v) ? db.services.map(s => s.id).filter(x => v.includes(x)) : [];
  if (!l.length) throw new Bad('Choisis au moins un service.');
  return l;
};
// « 2026-12-19T14:00 » est lu dans le fuseau du container (TZ)
const when = (v, label) => {
  const d = /^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(v || '') ? new Date(v) : NaN;
  if (isNaN(d)) throw new Bad(`${label} : date invalide.`);
  return d.getTime();
};
const cleanMaint = b => {
  const m = { title: str(b.title, 80, 'Titre'), start: when(b.start, 'Début'), end: when(b.end, 'Fin'), services: targets(b.services), message: str(b.message, 500, 'Message') };
  if (m.end <= m.start) throw new Bad('La fin doit être après le début.');
  if (m.end <= Date.now()) throw new Bad('Cette maintenance est déjà terminée : choisis une fin à venir.');
  return m;
};

/* ---------- HTTP ---------- */
const SEC = { 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'DENY' };
function send(req, res, code, type, body, head = {}) {
  let b = Buffer.from(body);
  const h = { ...SEC, 'Content-Type': type, Vary: 'Accept-Encoding', ...head };
  const etag = h.ETag ?? (h['Cache-Control'] === 'no-store' ? '' : `"${sha(b).slice(0, 20)}"`);
  if (etag) { h.ETag = etag; if (code === 200 && req.headers['if-none-match']?.replace(/^W\//, '') === etag) { res.writeHead(304, h); return res.end(); } }
  if (b.length > 800 && /text|json|javascript|svg/.test(type) && /\bgzip\b/.test(req.headers['accept-encoding'] || '')) { b = zlib.gzipSync(b); h['Content-Encoding'] = 'gzip'; }
  h['Content-Length'] = b.length;
  res.writeHead(code, h);
  res.end(req.method === 'HEAD' ? undefined : b);
}
const json = (req, res, v, code = 200) => send(req, res, code, 'application/json; charset=utf-8', JSON.stringify(v), { 'Cache-Control': 'no-store' });
async function body(req, max) {
  const parts = []; let n = 0;
  for await (const c of req) { n += c.length; if (n > max) throw new Bad('Fichier ou message trop volumineux.', 413); parts.push(c); }
  return Buffer.concat(parts);
}
async function jsonBody(req) {
  if (!/^application\/json/.test(req.headers['content-type'] || '')) throw new Bad('Format attendu : JSON.', 415);
  try { const v = JSON.parse(await body(req, 200_000)); if (v && typeof v === 'object') return v; } catch (e) { if (e instanceof Bad) throw e; }
  throw new Bad('Données illisibles.');
}

const pad = n => String(n).padStart(2, '0');
const local = t => { const d = new Date(t); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const state = () => ({
  settings: db.settings, themes: { dark: DARK, light: LIGHT }, builtin: BUILTIN, now: local(Date.now()), lastCheck,
  services: db.services.map(s => ({ ...s, live: live.get(s.id) || null })),
  maintenances: [...db.maintenances].sort((a, b) => a.start - b.start).map(m => ({ ...m, startLocal: local(m.start), endLocal: local(m.end), phase: m.end <= Date.now() ? 'finie' : m.start <= Date.now() ? 'encours' : 'avenir' })),
  incidents: db.incidents
});

async function api(req, res, p) {
  const M = req.method;
  if (M !== 'GET' && req.headers['sec-fetch-site'] && req.headers['sec-fetch-site'] !== 'same-origin') throw new Bad('Requête refusée.', 403);
  const a = getAuth();
  if (p === '/api/session' && M === 'GET') return json(req, res, { configured: !!a, admin: isAdmin(req) });
  if (p === '/api/setup' && M === 'POST') {
    if (a) throw new Bad('Le mot de passe est déjà créé.', 409);
    if (throttled(req)) throw new Bad('Trop d’essais. Réessaie dans 15 minutes.', 429);
    const b = await jsonBody(req);
    if (!same(String(b.code || '').trim().toUpperCase(), setupCode)) { failed(req); throw new Bad('Code incorrect. Il est affiché dans les logs du container.', 401); }
    const pw = newPassword(b.password), salt = crypto.randomBytes(16).toString('hex'), hash = await scrypt(pw, salt);
    if (getAuth()) throw new Bad('Le mot de passe est déjà créé.', 409);
    openSession(req, res, { salt, hash, sessions: [] });
    return json(req, res, { ok: true });
  }
  if (p === '/api/login' && M === 'POST') {
    if (throttled(req)) throw new Bad('Trop d’essais. Réessaie dans 15 minutes.', 429);
    const b = await jsonBody(req);
    failed(req); // compté avant le calcul, puis effacé en cas de succès
    if (!a || !same(await scrypt(String(b.password || '').slice(0, 200), a.salt), a.hash)) throw new Bad('Mot de passe incorrect.', 401);
    tries.delete(ipOf(req));
    openSession(req, res, getAuth());
    return json(req, res, { ok: true });
  }
  if (!isAdmin(req)) throw new Bad('Connexion requise.', 401);

  if (p === '/api/state' && M === 'GET') return json(req, res, state());
  if (p === '/api/logout' && M === 'POST') {
    const h = sha(token(req)); a.sessions = a.sessions.filter(s => s.h !== h); writeJson(AUTH, a);
    res.setHeader('Set-Cookie', cookie(req, '', 0)); return json(req, res, { ok: true });
  }
  if (p === '/api/password' && M === 'POST') {
    const b = await jsonBody(req);
    if (throttled(req)) throw new Bad('Trop d’essais. Réessaie dans 15 minutes.', 429);
    if (!same(await scrypt(String(b.current || '').slice(0, 200), a.salt), a.hash)) { failed(req); throw new Bad('Mot de passe actuel incorrect.', 403); }
    const salt = crypto.randomBytes(16).toString('hex');
    openSession(req, res, { salt, hash: await scrypt(newPassword(b.password), salt), sessions: [] });
    return json(req, res, { ok: true });
  }
  if (p === '/api/check' && M === 'POST') { await checkAll(); return json(req, res, state()); }
  if (p === '/api/icon' && M === 'POST') {
    const b = await body(req, 1_000_000), head = b.subarray(0, 600).toString('utf8');
    const ext = b.subarray(0, 4).toString('hex') === '89504e47' ? 'png' : b.subarray(0, 3).toString('hex') === 'ffd8ff' ? 'jpg'
      : b.subarray(8, 12).toString() === 'WEBP' ? 'webp' : /^\s*(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*)?(<!DOCTYPE svg[^>]*>\s*)?<svg[\s>]/i.test(head) ? 'svg' : '';
    if (!ext) throw new Bad('Image non reconnue. Formats acceptés : PNG, JPG, WebP et SVG.');
    const n = `${id()}.${ext}`; fs.writeFileSync(path.join(UPLOADS, n), b); return json(req, res, { icon: n });
  }
  if (p === '/api/services' && M === 'PUT') {
    const b = await jsonBody(req);
    if (!Array.isArray(b.services) || b.services.length > 60) throw new Bad('Liste de services invalide.');
    const known = new Set(db.services.map(s => s.id)), used = new Set();
    const list = b.services.map(s => {
      const sid = known.has(s?.id) && !used.has(s.id) ? s.id : id(); used.add(sid);
      return { id: sid, name: str(s?.name, 40, 'Nom', true), desc: str(s?.desc, 80, 'Description'), icon: icon(s?.icon), url: link(s?.url, 'Adresse publique'), checkUrl: link(s?.checkUrl, 'Adresse à vérifier'), visible: s?.visible !== false };
    });
    const changed = list.filter(s => { const o = db.services.find(x => x.id === s.id); return !o || (o.checkUrl || o.url) !== (s.checkUrl || s.url); });
    const oldIcons = db.services.map(s => s.icon);
    db.services = list;
    for (const k of ['maintenances', 'incidents']) db[k] = db[k].map(x => x.services === 'all' ? x : { ...x, services: x.services.filter(i => used.has(i)) }).filter(x => x.services.length);
    for (const k of [...live.keys()]) if (!used.has(k)) live.delete(k);
    save();
    for (const f of oldIcons) if (f.includes('.') && !list.some(s => s.icon === f)) fs.rmSync(path.join(UPLOADS, f), { force: true });
    changed.forEach(s => live.delete(s.id));
    await Promise.all(changed.map(s => checkOne(s, false))); // réponse immédiate dans l'admin
    if (changed.some(s => s.url || s.checkUrl)) lastCheck = Date.now();
    return json(req, res, state());
  }
  if (p === '/api/settings' && M === 'PUT') {
    const b = await jsonBody(req), n = Number(b.interval);
    if (!['auto', 'sombre', 'clair'].includes(b.mode) || !Object.hasOwn(DARK, b.dark) || !Object.hasOwn(LIGHT, b.light)) throw new Bad('Thème inconnu.');
    if (!Number.isInteger(n) || n < 30 || n > 3600) throw new Bad('Fréquence : entre 30 et 3600 secondes.');
    const old = db.settings.logo, logo = /\./.test(b.logo || '') ? icon(b.logo) : '';
    const umamiScript = link(b.umamiScript, 'Adresse du script Umami'), umamiId = str(b.umamiId, 36, 'Identifiant du site Umami').toLowerCase();
    if (umamiId && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(umamiId)) throw new Bad('Identifiant du site Umami : il ressemble à 1a2b3c4d-1a2b-1a2b-1a2b-1a2b3c4d5e6f.');
    if (!umamiScript !== !umamiId) throw new Bad('Umami : renseigne l’adresse du script et l’identifiant du site, ou laisse les deux vides.');
    db.settings = { title: str(b.title, 60, 'Titre', true), intro: str(b.intro, 300, 'Texte'), logo, mode: b.mode, dark: b.dark, light: b.light, interval: n, umamiScript, umamiId };
    save(); loop();
    if (old && old !== logo && !db.services.some(s => s.icon === old)) fs.rmSync(path.join(UPLOADS, old), { force: true });
    return json(req, res, state());
  }
  const m = /^\/api\/(maintenances|incidents)(?:\/([a-f0-9]{12}))?$/.exec(p);
  if (m) {
    const [, k, iid] = m, i = iid ? db[k].findIndex(x => x.id === iid) : -1;
    if (iid && i < 0) throw new Bad('Élément introuvable. Recharge la page.', 404);
    if (M === 'DELETE' && iid) db[k].splice(i, 1);
    else if ((M === 'POST' && !iid) || (M === 'PUT' && iid)) {
      const b = await jsonBody(req);
      const v = k === 'maintenances' ? cleanMaint(b) : { services: targets(b.services), message: str(b.message, 500, 'Message'), since: iid ? db[k][i].since : Date.now() };
      if (iid) db[k][i] = { id: iid, ...v }; else db[k].push({ id: id(), ...v });
      const done = db.maintenances.filter(x => x.end <= Date.now()).sort((x, y) => y.end - x.end).slice(20).map(x => x.id);
      db.maintenances = db.maintenances.filter(x => !done.includes(x.id));
    } else throw new Bad('Action inconnue.', 405);
    save(); return json(req, res, state());
  }
  throw new Bad('Page introuvable.', 404);
}
function newPassword(v) {
  if (typeof v !== 'string' || v.length < 10) throw new Bad('Le mot de passe doit faire au moins 10 caractères.');
  if (v.length > 200) throw new Bad('Le mot de passe est trop long.');
  return v;
}

const MIME = { '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8' };
const asset = (req, res, f, cache) => send(req, res, 200, MIME[path.extname(f)], fs.readFileSync(f), { 'Cache-Control': cache, 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox" });
const ADMIN_CSP = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'";

const server = http.createServer(async (req, res) => {
  const p = (req.url || '/').split('?')[0];
  try {
    if (p.startsWith('/api/')) return await api(req, res, p);
    if (!['GET', 'HEAD'].includes(req.method)) throw new Bad('Action inconnue.', 405);
    if (p === '/') {
      const nonce = crypto.randomBytes(12).toString('base64');
      const key = JSON.stringify([db, [...live], lastCheck, Math.floor(Date.now() / 60000)]);
      // Umami envoie ses visites au site qui sert son script : seule cette origine est ajoutée
      const umami = db.settings.umamiScript && db.settings.umamiId ? ' ' + new URL(db.settings.umamiScript).origin : '';
      return send(req, res, 200, 'text/html; charset=utf-8', renderPage({ db, live, lastCheck, nonce }), {
        'Cache-Control': 'no-store', 'X-Statut': sha(key).slice(0, 12),
        'Content-Security-Policy': `default-src 'none'; img-src 'self'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}'; connect-src 'self'${umami}; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`
      });
    }
    if (p === '/sante') return send(req, res, 200, 'text/plain', 'ok', { 'Cache-Control': 'no-store' });
    if (p === '/robots.txt') return send(req, res, 200, 'text/plain', 'User-agent: *\nDisallow: /\n');
    if (p === '/favicon.svg' || p === '/favicon.ico') return asset(req, res, path.join(ROOT, 'public/favicon.svg'), 'public, max-age=86400');
    if (p === '/admin' || p === '/admin/') return send(req, res, 200, 'text/html; charset=utf-8', fs.readFileSync(path.join(ROOT, 'public/admin.html')), { 'Cache-Control': 'no-cache', 'Content-Security-Policy': ADMIN_CSP });
    if (p === '/admin.js' || p === '/admin.css') return send(req, res, 200, MIME[path.extname(p)], fs.readFileSync(path.join(ROOT, 'public', p)), { 'Cache-Control': 'no-cache' });
    if (p === '/theme.css') return send(req, res, 200, MIME['.css'], themeCss(db.settings), { 'Cache-Control': 'no-cache' });
    const i = /^\/icones\/([a-z0-9-]+\.(?:svg|png|jpg|webp))$/.exec(p);
    if (i) for (const d of [path.join(ROOT, 'icons'), UPLOADS]) { const f = path.join(d, i[1]); if (fs.existsSync(f)) return asset(req, res, f, 'public, max-age=604800'); }
    send(req, res, 404, 'text/plain; charset=utf-8', 'Page introuvable.');
  } catch (e) {
    if (!(e instanceof Bad)) console.error(e);
    if (!res.headersSent) json(req, res, { error: e instanceof Bad ? e.message : 'Erreur interne. Consulte les logs du container.' }, e.code >= 400 && e.code < 600 ? e.code : 500);
    else res.end();
  }
});
server.requestTimeout = 30_000;
server.listen(PORT, () => {
  console.log(`Statut écoute sur le port ${PORT} (fuseau ${Intl.DateTimeFormat().resolvedOptions().timeZone})`);
  if (!getAuth()) console.log(`\n  Première installation : ouvre /admin et saisis ce code : ${setupCode}\n`);
  loop();
});
for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => process.exit(0));
