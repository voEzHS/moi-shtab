// Сервер «Моего штаба»: отдаёт приложение и ходит в Garmin по ключу владельца.
// Базы данных нет. Ключ лежит только на телефоне, в зашифрованной cookie, которую может открыть лишь этот сервер.
import http from 'node:http';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, extname } from 'node:path';
import { createHash, createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { getToken, loadAll, loadLaps, GarminError } from './lib/garmin.js';
import { ask } from './lib/ask.js';
import qrcode from 'qrcode-generator';

const PROD = process.env.NODE_ENV === 'production' || !!process.env.RENDER;
const SECRET = process.env.COOKIE_SECRET || '';
if (SECRET.length < 32) { if (PROD) { console.error('COOKIE_SECRET не задан или короче 32 символов'); process.exit(1); } console.warn('Локальный запуск: ключ шифрования временный'); }
const KEY = createHash('sha256').update(SECRET || randomBytes(32)).digest();
const seal = s => { const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', KEY, iv), b = Buffer.concat([c.update(s, 'utf8'), c.final()]); return Buffer.concat([iv, c.getAuthTag(), b]).toString('base64url'); };
const unseal = s => { try { const b = Buffer.from(s, 'base64url'), d = createDecipheriv('aes-256-gcm', KEY, b.subarray(0, 12)); d.setAuthTag(b.subarray(12, 28)); return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8'); } catch { return null; } };

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.txt': 'text/plain' };
const ROOT = new URL('./public/', import.meta.url).pathname, files = new Map();
const walk = (dir, base = '/') => { for (const f of readdirSync(dir)) { const p = join(dir, f); if (statSync(p).isDirectory()) walk(p, base + f + '/'); else files.set(base + f, readFileSync(p)); } };
walk(ROOT);
const BUILD = createHash('sha256').update(Buffer.concat([...files.values()])).digest('hex').slice(0, 12);
files.set('/sw.js', Buffer.from(files.get('/sw.js').toString().replace('__BUILD__', BUILD)));
files.set('/', files.get('/index.html'));

const SAFE = { 'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; manifest-src 'self'; worker-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'", 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'X-Robots-Tag': 'noindex, nofollow', 'Permissions-Policy': 'camera=(), microphone=(), geolocation=()', ...(PROD && { 'Strict-Transport-Security': 'max-age=31536000' }) };
const send = (res, code, body, head = {}) => { res.writeHead(code, { ...SAFE, ...head }); res.end(body); };
const json = (res, code, o, head = {}) => send(res, code, JSON.stringify(o), { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...head });

// Cookie ограничена 4 КБ, поэтому длинный ключ делим на части.
const PART = 3000, MAXP = 4, attr = `Path=/api; HttpOnly; SameSite=Strict${PROD ? '; Secure' : ''}`;
const setKey = k => { const s = seal(k), out = []; for (let j = 0; j < MAXP; j++) { const p = s.slice(j * PART, (j + 1) * PART); out.push(`g${j}=${p}; ${attr}; Max-Age=${p ? 34560000 : 0}`); } return out; };
const clearKey = () => Array.from({ length: MAXP }, (_, j) => `g${j}=; ${attr}; Max-Age=0`);
const readKey = req => { const c = Object.fromEntries((req.headers.cookie || '').split(/; */).map(x => { const j = x.indexOf('='); return [x.slice(0, j), x.slice(j + 1)]; })); const s = Array.from({ length: MAXP }, (_, j) => c['g' + j] || '').join(''); return s ? unseal(s) : null; };
const body = req => new Promise((ok, no) => { let s = ''; req.on('data', d => { s += d; if (s.length > 40000) { no(new GarminError('too_big', 413)); req.destroy(); } }); req.on('end', () => { try { ok(JSON.parse(s || '{}')); } catch { no(new GarminError('bad_request', 400)); } }); req.on('error', no); });

const tries = new Map(); // подключение: 10 попыток за 10 минут, вопросы тренеру: 40 в сутки с одного адреса
const limited = (req, what = 'c', max = 10, ms = 6e5) => { const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress).split(',')[0].trim() + what, now = Date.now(); if (tries.size > 5000) tries.clear(); const a = (tries.get(ip) || []).filter(t => now - t < ms); a.push(now); tries.set(ip, a); return a.length > max; };

// Перенос на телефон: компьютер показывает код, телефон открывает ссылку и ставит иконку уже с подключёнными часами.
// Память иконки на айфоне отдельная от Safari, поэтому доступ едет в адресе запуска, зашифрованный этим сервером.
const pairs = new Map(), LIFE = 30 * 6e4;
const pairOf = id => { for (const [k, x] of pairs) if (Date.now() > x.until) pairs.delete(k); return pairs.get(id); };
const qr = t => { const q = qrcode(0, 'M'); q.addData(t); q.make(); const n = q.getModuleCount(); let d = ''; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) d += `M${x} ${y}h1v1h-1z`; return { n, d }; };
const ticket = (id, x) => seal(JSON.stringify({ id, k: x.k, p: x.p }));

async function api(req, res, url) {
  if (req.headers['x-shtab'] !== '1') return json(res, 403, { error: 'forbidden' });
  const p = url.pathname;
  if (p === '/api/connect' && req.method === 'POST') {
    if (limited(req)) return json(res, 429, { error: 'too_many' });
    const k = String((await body(req)).key || '').trim(); if (k.length < 10 || k.length > 8000 || /[^\x21-\x7e]/.test(k)) return json(res, 400, { error: 'bad_key' });
    await getToken(k, true); return json(res, 200, { ok: true }, { 'Set-Cookie': setKey(k) });
  }
  if (p === '/api/enter' && req.method === 'POST') { // вход с телефона по коду или из иконки
    if (limited(req, 'e', 30)) return json(res, 429, { error: 'too_many' });
    const b = await body(req), x = pairOf(String(b.p || '')); let o = null; if (x) o = { id: b.p, k: x.k, p: x.p }; else if (b.t) try { o = JSON.parse(unseal(String(b.t))); } catch { /* чужая или испорченная ссылка */ }
    if (!o?.k) return json(res, 410, { error: 'old_code' });
    const y = pairOf(o.id); if (y) y.done = true; return json(res, 200, { p: o.p || {} }, { 'Set-Cookie': setKey(o.k) });
  }
  if (p === '/api/disconnect' && req.method === 'POST') return json(res, 200, { ok: true }, { 'Set-Cookie': clearKey() });
  const key = readKey(req); if (!key) return json(res, 401, { error: 'no_key' }); // дальше только владелец часов
  if (p === '/api/ask' && req.method === 'POST') { if (limited(req, 'a', 40, 864e5)) return json(res, 429, { error: 'ask_limit' }); return json(res, 200, await ask(await body(req))); }
  if (p === '/api/pair' && req.method === 'POST') {
    if (limited(req, 'p', 30)) return json(res, 429, { error: 'too_many' });
    const q = (await body(req)).p; if (JSON.stringify(q ?? {}).length > 1000) return json(res, 400, { error: 'bad_request' });
    if (pairs.size > 200) pairs.clear(); const id = randomBytes(15).toString('base64url'); pairs.set(id, { k: key, p: q ?? {}, until: Date.now() + LIFE, done: false });
    return json(res, 200, { id, ...qr(`${PROD ? 'https' : 'http'}://${req.headers.host}/?p=${id}`) });
  }
  const pm = p.match(/^\/api\/pair\/([\w-]{20})$/); if (pm && req.method === 'GET') { const x = pairOf(pm[1]); return json(res, 200, { done: !!x?.done, old: !x }); }
  if (req.method !== 'GET') return json(res, 405, { error: 'method' });
  if (p === '/api/data') { const t = url.searchParams.get('today') || ''; if (!/^\d{4}-\d\d-\d\d$/.test(t) || Math.abs(Date.parse(t) - Date.now()) > 2 * 864e5) return json(res, 400, { error: 'bad_request' }); return json(res, 200, await loadAll(key, t)); }
  const m = p.match(/^\/api\/run\/(\d{1,20})$/); if (m) return json(res, 200, { laps: await loadLaps(key, m[1]) });
  return json(res, 404, { error: 'not_found' });
}

export const server = http.createServer({ maxHeaderSize: 32768 }, async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x');
    if (url.pathname === '/healthz') return send(res, 200, 'ok', { 'Content-Type': 'text/plain' });
    if (url.pathname.startsWith('/api/')) return await api(req, res, url);
    const pid = url.searchParams.get('p');
    if (pid && url.pathname === '/') { const x = pairOf(pid), h = files.get('/').toString().replace('<html', `<html data-code="${x ? 'ok' : 'old'}"`); return send(res, 200, x ? h.replace('./manifest.webmanifest', './manifest.webmanifest?p=' + pid) : h, { 'Content-Type': MIME['.html'], 'Cache-Control': 'no-store' }); }
    if (pid && url.pathname === '/manifest.webmanifest') { const x = pairOf(pid), m = JSON.parse(files.get(url.pathname)); if (x) m.start_url = '/?t=' + ticket(pid, x); return send(res, 200, JSON.stringify(m), { 'Content-Type': MIME['.webmanifest'], 'Cache-Control': 'no-store' }); }
    const f = files.get(url.pathname); if (!f || !['GET', 'HEAD'].includes(req.method)) return send(res, 404, 'Not found', { 'Content-Type': 'text/plain' });
    const ext = url.pathname === '/' ? '.html' : extname(url.pathname);
    send(res, 200, req.method === 'HEAD' ? undefined : f, { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': ext === '.woff2' ? 'public, max-age=31536000, immutable' : 'no-cache' });
  } catch (e) {
    if (!(e instanceof GarminError)) console.error('Ошибка:', e?.name, e?.message); // ключи и данные в журнал не пишем
    if (!res.headersSent) json(res, e instanceof GarminError ? e.status : 500, { error: e instanceof GarminError ? e.code : 'server' });
  }
});
if (process.argv[1] === new URL(import.meta.url).pathname) server.listen(process.env.PORT || 3000, '0.0.0.0', () => console.log('Мой штаб, сборка', BUILD));
