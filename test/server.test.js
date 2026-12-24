import test from 'node:test'; import assert from 'node:assert/strict'; import { once } from 'node:events'; import net from 'node:net';
import WebSocket from 'ws';
import { fake, KEY, fitFile } from './fake-garmin.js';
import { io, loadAll, loadLaps, lapsOf, getToken } from '../public/garmin.js';
import { newCode, clean, show, lock, unlock } from '../public/pass.js';
const today = new Date().toISOString().slice(0, 10), g = fake(today); g.listen(0); await once(g, 'listening'); const G = 'http://127.0.0.1:' + g.address().port;
io.fetch = (p, i) => fetch(G + p, i);
const ai = (await import('node:http')).createServer((q, r) => { let s = ''; q.on('data', d => { s += d; }); q.on('end', () => {
  const key = q.headers.authorization, out = (c, o, h = {}) => { r.writeHead(c, { 'content-type': 'application/json', ...h }); r.end(JSON.stringify(o)); };
  if (key === 'Bearer bad') return out(401, {}); if (q.url === '/models') return out(200, { data: ai.models.map((id, j) => ({ id, active: true, created: j })) });
  const b = JSON.parse(s); ai.asked.push(b); const x = ai.say[b.model] ?? 'ok'; if (typeof x === 'number') return out(x, {}, x === 429 ? { 'retry-after': String(ai.wait) } : {});
  out(200, { choices: [{ message: { content: x === 'ok' ? 'Вот: {"answer":"Отдохните сегодня.","action":{"type":"skip","label":"Отдохнуть"}}' : x } }] });
}); }); Object.assign(ai, { asked: [], say: {}, wait: 5, models: ['whisper-large-v3', 'qwen/qwen3.8-27b', 'openai/gpt-oss-120b'] }); ai.listen(0); await once(ai, 'listening'); process.env.GROQ_BASE_URL = 'http://127.0.0.1:' + ai.address().port;
const { server, target } = await import('../server.js'); server.listen(0); await once(server, 'listening');
const P = server.address().port, B = 'http://127.0.0.1:' + P, H = { 'x-shtab': '1', 'Content-Type': 'application/json' }, post = (p, b, ip) => fetch(B + p, { method: 'POST', headers: { ...H, ...(ip && { 'x-forwarded-for': ip }) }, body: JSON.stringify(b) });
test.after(() => { ai.close(); g.close(); server.close(); server.closeAllConnections(); });

test('плохой ключ', () => assert.rejects(getToken('wrong-key-000000', true), { code: 'bad_key' }));
test('нет связи', async () => { const f = io.fetch; io.fetch = async () => { throw new Error('x'); }; await assert.rejects(getToken(KEY, true), { code: 'net' }); io.fetch = f; });
test('все данные с часов', async () => {
  const d = await loadAll(KEY, today); assert.equal(d.days.length, 56); const t = d.days.at(-1); assert.equal(t.date, today); assert.deepEqual(d.miss, []); assert.equal(d.runs.length, 60); assert.equal(d.hrMax, 188);
  assert.deepEqual([t.score, t.deep, t.bbNow, t.stress, t.vig, t.minGoal, t.hrvSt, t.hrvLo, t.hrvHi, t.stepGoal], [80, 80, 64, 31, 20, 150, 'BALANCED', 54, 72, 8000]); assert.ok(t.sl && t.hrv && t.rhr && t.bb);
  assert.ok(d.vo2.length > 10 && d.vo2.at(-1).v > 46); assert.deepEqual(d.age, { fit: 44.6, real: 52, best: 41.2 });
});
test('один раздел не отдался, остальные есть', async () => { const x = fake(today, { down: '/fitnessage-service/fitnessage/v2/' + today }); x.listen(0); await once(x, 'listening'); const f = io.fetch; io.fetch = (p, i) => fetch('http://127.0.0.1:' + x.address().port + p, i); const d = await loadAll(KEY, today); assert.deepEqual(d.miss, ['age']); assert.equal(d.age, null); assert.equal(d.days.length, 56); io.fetch = f; x.close(); });
test('круги пробежки', async () => { const l = await loadLaps(KEY, '1000'); assert.equal(l.length, 4); assert.equal(l[1].p, 276); assert.equal(l[1].h, 168); });
test('один круг режется на километры', async () => { const l = await lapsOf(fitFile([{ m: 3000, t: 1000, h: 150 }])); assert.equal(l.length, 3); assert.ok(l.every(x => Math.abs(x.km - 1) < .03 && Math.abs(x.p - 333) < 8)); });

test('чужой сайт запрос не сделает', async () => assert.equal((await fetch(B + '/api/drop', { method: 'POST', body: '{}' })).status, 403));
test('файлы вне public не отдаются', async () => { for (const p of ['/server.js', '/../server.js', '/%2e%2e/server.js', '/package.json', '/dev-garmin/x']) assert.equal((await fetch(B + p)).status, 404); assert.match(await (await fetch(B + '/sw.js')).text(), /shtab-[0-9a-f]{12}/); });
test('всё, что нужно без сети, на месте', async () => { const s = await (await fetch(B + '/sw.js')).text(); for (const u of s.match(/SHELL = \[(.*?), \.\.\./s)[1].match(/'([^']+)'/g).map(x => x.slice(1, -1))) assert.equal((await fetch(B + u)).status, 200, u); });
test('сжатие', async () => { const r = await fetch(B + '/vendor/libcurl.wasm', { headers: { 'accept-encoding': 'br' } }); assert.equal(r.headers.get('content-encoding'), 'br'); assert.equal((await r.arrayBuffer()).byteLength > 1e6, true); });

test('код переноса: сервер видит только закрытую коробку', async () => {
  const code = newCode(); assert.match(code, /^[2-9A-Z]{12}$/); assert.equal(clean(show(code).toLowerCase()), code);
  const id = code.slice(0, 4), box = await lock(code, { k: KEY, p: { name: 'Имя' } }); assert.ok(!box.includes(KEY) && !Buffer.from(box.split('.')[1], 'base64').toString('latin1').includes(KEY));
  assert.equal((await post('/api/drop', { id, box })).status, 200); assert.equal((await post('/api/drop', { id, box })).status, 409); assert.deepEqual(await (await post('/api/state', { id })).json(), { done: false, old: false });
  const r = await (await post('/api/pick', { id })).json(); assert.deepEqual(await unlock(code, r.box), { k: KEY, p: { name: 'Имя' } }); await assert.rejects(unlock(id + (code[4] === 'A' ? 'B' : 'A') + code.slice(5), r.box));
  await post('/api/done', { id, box: 'чужая' }); assert.equal((await (await post('/api/state', { id })).json()).done, false); await post('/api/done', { id, box }); assert.equal((await (await post('/api/state', { id })).json()).done, true); assert.equal((await post('/api/pick', { id })).status, 410);
  assert.equal((await post('/api/drop', { id: '../x', box })).status, 400); let n = 0; for (let j = 0; j < 12; j++) if ((await post('/api/pick', { id: 'AAAA' }, '9.9.9.9')).status === 429) n++; assert.equal(n, 2);
});
test('труба: только свой сайт, только один адрес', async () => {
  const echo = net.createServer(s => s.on('error', () => {}).pipe(s)); echo.listen(0); await once(echo, 'listening'); Object.assign(target, { host: '127.0.0.1', port: echo.address().port });
  const open = (path, origin) => new Promise(ok => { const w = new WebSocket(`ws://127.0.0.1:${P}${path}`, { origin }); w.on('open', () => ok(w)); w.on('error', e => ok(e.message)); });
  const T = '/tunnel/personal.connectapi.garmin.com:443'; assert.match(await open(T, 'https://evil.example'), /403/); assert.match(await open(T), /403/); assert.match(await open('/tunnel/127.0.0.1:22', B), /404/);
  const w = await open(T, B); w.send(Buffer.from('привет')); const [m] = await once(w, 'message'); assert.equal(m.toString(), 'привет'); w.close(); await once(w, 'close'); echo.close();
});
const Q = { facts: { цель: 1 }, talk: [{ me: 1, t: 'Я устал' }] }, askNew = async (key, say = {}, more = {}) => { process.env.GROQ_API_KEY = key; Object.assign(ai, { asked: [], say, ...more }); const r = await post('/api/ask', Q, key); return { s: r.status, ...(await r.json()) }; };
test('ИИ-тренер: без ключа и с неверным ключом выключен', async () => { delete process.env.GROQ_API_KEY; assert.deepEqual(await (await post('/api/ai', {})).json(), { on: false }); assert.equal((await post('/api/ask', Q)).status, 503); process.env.GROQ_API_KEY = 'bad'; assert.deepEqual(await (await post('/api/ai', {})).json(), { on: false }); assert.equal(ai.asked.length, 0); });
test('ИИ-тренер отвечает', async () => { const r = await askNew(' "k1" \n'); assert.equal(r.t, 'Отдохните сегодня.'); assert.equal(r.act.type, 'skip'); assert.deepEqual(ai.asked.map(b => b.model), ['qwen/qwen3.8-27b']); assert.equal(ai.asked[0].reasoning_effort, 'none'); assert.deepEqual(await (await post('/api/ai', {})).json(), { on: true }); assert.equal((await post('/api/ask', {})).status, 400); });
test('ИИ-тренер: вторая модель выручает первую', async () => { for (const [k, x] of [['k2', 429], ['k3', 500], ['k4', '{"answer":"今天休息"}'], ['k5', 'не json'], ['k6', '{"answer":"Take a rest today"}']]) { const r = await askNew(k, { 'qwen/qwen3.8-27b': x }); assert.equal(r.t, 'Отдохните сегодня.', k); assert.equal(ai.asked.length, 2); assert.equal(ai.asked[1].reasoning_effort, 'low'); } });
test('ИИ-тренер: лимит на минуту и на день', async () => { const all = { 'qwen/qwen3.8-27b': 429, 'openai/gpt-oss-120b': 429 }; assert.equal((await askNew('k7', all)).error, 'ai_busy'); assert.equal((await askNew('k8', all, { wait: 40000 })).error, 'ask_limit'); });
test('ИИ-тренер: модели закрыли, берём новую', async () => { const r = await askNew('k9', {}, { models: ['old/chat', 'openai/whisper-9', 'new/chat-2', 'x/guard'] }); assert.equal(r.t, 'Отдохните сегодня.'); assert.equal(ai.asked[0].model, 'new/chat-2'); delete process.env.GROQ_API_KEY; });
test('неизвестные действия ИИ отбрасываются', async () => { const { tidy } = await import('../public/coach.js'); assert.equal(tidy({ answer: 'x', action: { type: 'delete_all' } }).act, undefined); assert.throws(() => tidy({})); assert.deepEqual(tidy({ answer: 'x', action: { type: 'trip', days: ['2026-12-25', 'завтра'], zone: '<b>' } }).act.days, ['2026-12-25']); });
test('напоминание в календарь', async () => {
  const r = await fetch(B + '/reminder.ics?t=0730'), t = await r.text(); assert.match(r.headers.get('content-type'), /text\/calendar/); assert.match(t, /DTSTART:\d{8}T073000\r\nDTEND:\d{8}T073500\r\nRRULE:FREQ=DAILY/); assert.match(t, /BEGIN:VALARM/); assert.ok(t.split('\r\n').every(l => Buffer.byteLength(l) <= 75)); assert.match(t.replace(/\r\n /g, ''), /SUMMARY:Мой штаб: сколько сегодня сил/);
  assert.match(await (await fetch(B + '/reminder.ics?t=2358')).text(), /T000300/); for (const x of ['', '2500', '0760', '07:30', '0730%0D%0AX:1']) assert.equal((await fetch(B + '/reminder.ics?t=' + x)).status, 400);
});
test('адрес приложения', async () => { const r = await fetch(B + '/', { redirect: 'manual' }); assert.equal(r.status, 302); assert.equal(r.headers.get('location'), '/app/'); const h = await (await fetch(B + '/app/')).text(); assert.ok(h.includes('"/app.js"') && !h.includes('"./')); const m = await (await fetch(B + '/manifest.webmanifest')).json(); assert.equal(m.start_url, '/app/'); assert.equal(m.scope, '/app/'); });
