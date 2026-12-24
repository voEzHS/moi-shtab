// Сервер «Моего штаба»: отдаёт приложение и пропускает зашифрованный поток до Garmin.
// Ключа, данных о здоровье и базы здесь нет: всё это живёт только на телефоне владельца.
import http from 'node:http';
import net from 'node:net';
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, extname } from 'node:path';
import { createHash } from 'node:crypto';
import { gzipSync, brotliCompressSync, constants as Z } from 'node:zlib';
import { WebSocketServer } from 'ws';
import { ask, Err } from './lib/ask.js';

const PROD = process.env.NODE_ENV === 'production' || !!process.env.RENDER, DEV = !PROD && process.env.GARMIN_BASE_URL;
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.txt': 'text/plain', '.wasm': 'application/wasm' };
const ROOT = new URL('./public/', import.meta.url).pathname, files = new Map();
if (!existsSync(ROOT + 'vendor/libcurl.wasm')) { console.error('Нет public/vendor: выполните npm ci'); process.exit(1); }
const walk = (dir, base = '/') => { for (const f of readdirSync(dir).sort()) { const p = join(dir, f); if (statSync(p).isDirectory()) walk(p, base + f + '/'); else files.set(base + f, readFileSync(p)); } };
walk(ROOT);
const BUILD = createHash('sha256').update(Buffer.concat([...files.values()])).digest('hex').slice(0, 12);
files.set('/sw.js', Buffer.from(files.get('/sw.js').toString().replace('__BUILD__', BUILD)));
if (DEV) files.set('/index.html', Buffer.from(files.get('/index.html').toString().replace('<html', '<html data-dev="1"')));
// Приложение живёт в /app/: всё остальное, например файл календаря, айфон открывает отдельным окном с кнопкой «Готово».
files.set('/app/', Buffer.from(files.get('/index.html').toString().replaceAll('"./', '"/')));
const pack = new Map(); // сжатые копии готовим по одному разу
const packed = (path, f, how) => { const k = how + path; if (!pack.has(k)) pack.set(k, how === 'br' ? brotliCompressSync(f, { params: { [Z.BROTLI_PARAM_QUALITY]: f.length > 5e5 ? 6 : 9 } }) : gzipSync(f)); return pack.get(k); };

const hostOf = req => /^[\w.-]+(:\d+)?$/.test(req.headers.host || '') ? req.headers.host : '';
const safe = req => ({ 'Content-Security-Policy': `default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self' ${PROD ? 'wss' : 'ws'}://${hostOf(req)}; manifest-src 'self'; worker-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`, 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'X-Robots-Tag': 'noindex, nofollow', 'Permissions-Policy': 'camera=(), microphone=(), geolocation=()', 'Cross-Origin-Opener-Policy': 'same-origin', ...(PROD && { 'Strict-Transport-Security': 'max-age=31536000' }) });
const send = (req, res, code, body, head = {}) => { res.writeHead(code, { ...safe(req), ...head }); res.end(body); };
const json = (req, res, code, o) => send(req, res, code, JSON.stringify(o), { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
const body = req => new Promise((ok, no) => { let s = ''; req.on('data', d => { s += d; if (s.length > 80000) { no(new Err('too_big', 413)); req.destroy(); } }); req.on('end', () => { try { const o = JSON.parse(s || '{}'); ok(o && typeof o === 'object' ? o : {}); } catch { no(new Err('bad_request', 400)); } }); req.on('error', no); });

const tries = new Map(), ipOf = req => String(req.headers['x-forwarded-for'] || req.socket.remoteAddress).split(',')[0].trim();
const limited = (who, what, max, ms) => { const k = who + what, now = Date.now(); if (tries.size > 5000) tries.clear(); const a = (tries.get(k) || []).filter(t => now - t < ms); a.push(now); tries.set(k, a); return a.length > max; };

// Закрытые коробки для переноса ключа с компьютера на телефон: 15 минут, забрать можно один раз.
const boxes = new Map(), LIFE = 15 * 6e4, sweep = () => { for (const [k, x] of boxes) if (Date.now() > x.until) boxes.delete(k); };

async function api(req, res, p) {
  if (req.headers['x-shtab'] !== '1') return json(req, res, 403, { error: 'forbidden' });
  if (req.method !== 'POST') return json(req, res, 405, { error: 'method' });
  const ip = ipOf(req), b = await body(req); sweep();
  if (p === '/api/drop') {
    if (limited(ip, 'd', 20, 6e5)) return json(req, res, 429, { error: 'too_many' });
    if (!/^[0-9A-Z]{4}$/.test(b.id) || !/^[\w+/=.]{20,60000}$/.test(b.box)) return json(req, res, 400, { error: 'bad_request' });
    if (boxes.has(b.id) || boxes.size > 500) return json(req, res, 409, { error: 'again' }); boxes.set(b.id, { box: b.box, until: Date.now() + LIFE, done: false }); return json(req, res, 200, { ok: true });
  }
  if (p === '/api/state') { const x = boxes.get(String(b.id)); return json(req, res, 200, { done: !!x?.done, old: !x }); }
  if (p === '/api/pick') {
    if (limited(ip, 'k', 10, 6e5)) return json(req, res, 429, { error: 'too_many' });
    const x = boxes.get(String(b.id)); if (!x?.box) return json(req, res, 410, { error: 'old_code' }); return json(req, res, 200, { box: x.box });
  }
  if (p === '/api/done') { const x = boxes.get(String(b.id)); if (x && x.box === b.box) { x.box = ''; x.done = true; } return json(req, res, 200, { ok: true }); }
  if (p === '/api/ai') return json(req, res, 200, { on: !!process.env.ANTHROPIC_API_KEY });
  if (p === '/api/ask') { if (limited(ip, 'a', 40, 864e5) || limited('all', 'a', 200, 864e5)) return json(req, res, 429, { error: 'ask_limit' }); return json(req, res, 200, await ask(b)); }
  return json(req, res, 404, { error: 'not_found' });
}

// Ежедневное напоминание: время «плавающее», то есть по часам телефона, где бы он ни был. UID один, чтобы новое время заменяло старое.
const fold = s => { let o = '', n = 0; for (const c of s) { const b = Buffer.byteLength(c); if (n + b > 73) { o += '\r\n '; n = 1; } o += c; n += b; } return o; }; // длинные строки календарь требует переносить
export const calendar = (t, now = new Date()) => { const z = now.toISOString().replace(/[-:]|\.\d+/g, ''), day = z.slice(0, 8), end = String((+t.slice(0, 2) * 60 + +t.slice(2) + 5) % 1440), e = String(Math.floor(end / 60)).padStart(2, '0') + String(end % 60).padStart(2, '0'); return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Moi shtab//RU', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'BEGIN:VEVENT', 'UID:utro@moi-shtab', `DTSTAMP:${z}`, `SEQUENCE:${Math.floor(now / 6e4)}`, `DTSTART:${day}T${t}00`, `DTEND:${e < t ? new Date(+now + 864e5).toISOString().slice(0, 10).replace(/-/g, '') : day}T${e}00`, 'RRULE:FREQ=DAILY', 'SUMMARY:Мой штаб: сколько сегодня сил', 'DESCRIPTION:Откройте иконку «Мой штаб» на экране телефона.', 'TRANSP:TRANSPARENT', 'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:Мой штаб: сколько сегодня сил', 'TRIGGER:PT0S', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR', ''].map(fold).join('\r\n'); };

export const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x'), p = url.pathname;
    if (p === '/healthz') return send(req, res, 200, 'ok', { 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' });
    if (DEV && p.startsWith('/dev-garmin/')) { const r = await fetch(DEV + p.slice(11) + url.search, { method: req.method, headers: { authorization: req.headers.authorization || '', accept: req.headers.accept || '' } }); return send(req, res, r.status, Buffer.from(await r.arrayBuffer())); }
    if (p.startsWith('/api/')) return await api(req, res, p);
    if (p === '/' || p === '/app') return send(req, res, 302, '', { Location: '/app/', 'Cache-Control': 'no-store' });
    if (p === '/reminder.ics') { const t = url.searchParams.get('t') || ''; return /^([01]\d|2[0-3])[0-5]\d$/.test(t) ? send(req, res, 200, calendar(t), { 'Content-Type': 'text/calendar; charset=utf-8', 'Cache-Control': 'no-store' }) : send(req, res, 400, 'Bad time', { 'Content-Type': 'text/plain' }); }
    const f = files.get(p); if (!f || !['GET', 'HEAD'].includes(req.method)) return send(req, res, 404, 'Not found', { 'Content-Type': 'text/plain' });
    const ext = p === '/app/' ? '.html' : extname(p), head = { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': ext === '.woff2' ? 'public, max-age=31536000, immutable' : 'no-cache' }; let out = f;
    if (['.js', '.mjs', '.css', '.html', '.wasm', '.webmanifest'].includes(ext)) { const a = req.headers['accept-encoding'] || '', how = /\bbr\b/.test(a) ? 'br' : /\bgzip\b/.test(a) ? 'gzip' : ''; head.Vary = 'Accept-Encoding'; if (how) { head['Content-Encoding'] = how; out = packed(p, f, how); } }
    send(req, res, 200, req.method === 'HEAD' ? undefined : out, head);
  } catch (e) {
    if (!(e instanceof Err)) console.error('Ошибка:', e?.name, e?.message);
    if (!res.headersSent) json(req, res, e instanceof Err ? e.status : 500, { error: e instanceof Err ? e.code : 'server' });
  }
});

// Труба до Garmin. Адрес один и записан здесь, поэтому использовать её для чего-то другого нельзя.
export const target = { host: 'personal.connectapi.garmin.com', port: 443 };
const wss = new WebSocketServer({ noServer: true, maxPayload: 1 << 20, perMessageDeflate: false }), live = new Map();
server.on('upgrade', (req, sock, head) => {
  sock.on('error', () => {}); const no = c => sock.end(`HTTP/1.1 ${c}\r\nConnection: close\r\n\r\n`), ip = ipOf(req), n = live.get(ip) || 0;
  let from = ''; try { from = new URL(req.headers.origin).host; } catch { /* не браузер */ }
  if (req.url !== '/tunnel/personal.connectapi.garmin.com:443') return no('404 Not Found'); if (!from || from !== req.headers.host) return no('403 Forbidden');
  if (n >= 12 || wss.clients.size >= 200 || limited(ip, 't', 200, 6e5)) return no('429 Too Many Requests');
  wss.handleUpgrade(req, sock, head, ws => {
    live.set(ip, (live.get(ip) || 0) + 1); const t = net.connect(target.port, target.host); t.setTimeout(75000, () => t.destroy()); let up = 0;
    ws.on('message', d => { up += d.length; if (up > 5e6) return ws.terminate(); t.write(d); }); t.on('data', d => { ws.send(d); if (ws.bufferedAmount > 4e6) { t.pause(); const w = setInterval(() => { if (ws.bufferedAmount < 1e6 || ws.readyState !== 1) { clearInterval(w); t.resume(); } }, 50); } });
    t.on('close', () => ws.close()); t.on('error', () => ws.close()); ws.on('error', () => t.destroy()); ws.on('close', () => { t.destroy(); const k = (live.get(ip) || 1) - 1; k ? live.set(ip, k) : live.delete(ip); });
  });
});
if (process.argv[1] === new URL(import.meta.url).pathname) server.listen(process.env.PORT || 3000, '0.0.0.0', () => console.log('Мой штаб, сборка', BUILD));
