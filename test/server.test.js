import test from 'node:test'; import assert from 'node:assert/strict'; import { once } from 'node:events';
import { fake, KEY, fitFile } from './fake-garmin.js';
const today = new Date().toISOString().slice(0, 10), g = fake(today); g.listen(0); await once(g, 'listening');
process.env.GARMIN_BASE_URL = 'http://127.0.0.1:' + g.address().port; process.env.COOKIE_SECRET = 'x'.repeat(40);
const ai = (await import('node:http')).createServer((q, r) => { let s = ''; q.on('data', d => { s += d; }); q.on('end', () => { ai.last = { body: JSON.parse(s), key: q.headers['x-api-key'] }; r.end(JSON.stringify({ content: [{ type: 'text', text: 'Вот: {"answer":"Отдохните сегодня.","action":{"type":"skip","label":"Отдохнуть"}}' }] })); }); }); ai.listen(0); await once(ai, 'listening'); process.env.ANTHROPIC_BASE_URL = 'http://127.0.0.1:' + ai.address().port;
const { server } = await import('../server.js'), { lapsOf } = await import('../lib/garmin.js'); server.listen(0); await once(server, 'listening');
const B = 'http://127.0.0.1:' + server.address().port, H = { 'x-shtab': '1', 'Content-Type': 'application/json' };
test.after(() => { ai.close(); g.close(); server.close(); });
test('без ключа данных нет', async () => { const r = await fetch(B + '/api/data?today=' + today, { headers: H }); assert.equal(r.status, 401); assert.equal((await r.json()).error, 'no_key'); });
test('чужой сайт запрос не сделает', async () => { assert.equal((await fetch(B + '/api/connect', { method: 'POST', body: '{}' })).status, 403); });
test('плохой ключ', async () => { const r = await fetch(B + '/api/connect', { method: 'POST', headers: H, body: JSON.stringify({ key: 'wrong-key-000000' }) }); assert.equal(r.status, 401); assert.equal(r.headers.get('set-cookie'), null); });
test('подключение, данные, круги', async () => {
  const r = await fetch(B + '/api/connect', { method: 'POST', headers: H, body: JSON.stringify({ key: KEY }) }); assert.equal(r.status, 200);
  const sc = r.headers.getSetCookie(); assert.ok(sc.every(c => c.includes('HttpOnly') && c.includes('SameSite=Strict'))); assert.ok(!sc.join().includes(KEY)); const cookie = sc.map(c => c.split(';')[0]).join('; ');
  const d = await (await fetch(B + '/api/data?today=' + today, { headers: { ...H, cookie } })).json(); assert.equal(d.days.length, 56); const t = d.days.at(-1); assert.equal(t.date, today); assert.ok(t.sl && t.hrv && t.rhr && t.bb); assert.equal(d.hrMax, 188); assert.equal(d.runs.length, 60); assert.deepEqual(d.miss, []);
  const l = await (await fetch(B + '/api/run/1000', { headers: { ...H, cookie } })).json(); assert.equal(l.laps.length, 4); assert.equal(l.laps[1].p, 276); assert.equal(l.laps[1].h, 168);
  const bad = cookie.replace(/g0=./, 'g0=A'); assert.equal((await fetch(B + '/api/data?today=' + today, { headers: { ...H, cookie: bad.replace(/g0=.{30}/, 'g0=' + 'A'.repeat(30)) } })).status, 401);
});
test('один круг режется на километры', () => { const l = lapsOf(fitFile([{ m: 3000, t: 1000, h: 150 }])); assert.equal(l.length, 3); assert.ok(l.every(x => Math.abs(x.km - 1) < .03 && Math.abs(x.p - 333) < 8)); });
test('файлы вне public не отдаются', async () => { for (const p of ['/server.js', '/../server.js', '/%2e%2e/server.js', '/package.json']) assert.equal((await fetch(B + p)).status, 404); assert.match(await (await fetch(B + '/sw.js')).text(), /shtab-[0-9a-f]{12}/); });

test('ИИ-тренер: только владельцу часов, ответ проверяется', async () => {
  const q = { facts: { цель: 'марафон' }, talk: [{ me: true, t: 'Устал' }] }, post = (h, b = q) => fetch(B + '/api/ask', { method: 'POST', headers: { ...H, ...h }, body: JSON.stringify(b) }); assert.equal((await post({})).status, 401);
  const c = (await fetch(B + '/api/connect', { method: 'POST', headers: H, body: JSON.stringify({ key: KEY }) })).headers.getSetCookie().map(x => x.split(';')[0]).join('; '); assert.equal((await post({ cookie: c })).status, 503);
  process.env.ANTHROPIC_API_KEY = 'k-test'; const r = await post({ cookie: c }), j = await r.json(); assert.equal(r.status, 200); assert.equal(j.t, 'Отдохните сегодня.'); assert.equal(j.act.type, 'skip'); assert.equal(ai.last.key, 'k-test'); assert.match(ai.last.body.messages[0].content, /марафон/); assert.equal((await post({ cookie: c }, { facts: {}, talk: [] })).status, 400);
});
test('неизвестные действия ИИ отбрасываются', async () => { const { tidy } = await import('../public/coach.js'); assert.equal(tidy({ answer: 'x', action: { type: 'delete_all' } }).act, undefined); assert.throws(() => tidy({})); assert.deepEqual(tidy({ answer: 'x', action: { type: 'trip', days: ['2026-12-25', 'завтра'], zone: '<b>' } }).act.days, ['2026-12-25']); });
test('код для телефона: ссылка, иконка, вход, отметка на компьютере', async () => {
  const post = (p, b, cookie) => fetch(B + p, { method: 'POST', headers: { ...H, ...(cookie && { cookie }) }, body: JSON.stringify(b) });
  assert.equal((await post('/api/pair', { p: {} })).status, 401);
  const cookie = (await post('/api/connect', { key: KEY })).headers.getSetCookie().map(c => c.split(';')[0]).join('; ');
  const q = await (await post('/api/pair', { p: { name: 'Имя' } }, cookie)).json(); assert.match(q.id, /^[\w-]{20}$/); assert.ok(q.n > 20 && q.d.startsWith('M'));
  const page = await (await fetch(B + '/?p=' + q.id)).text(); assert.match(page, /data-code="ok"/); assert.ok(page.includes('manifest.webmanifest?p=' + q.id));
  const m = await (await fetch(B + '/manifest.webmanifest?p=' + q.id)).json(), t = new URL(m.start_url, B).searchParams.get('t'); assert.ok(t && !JSON.stringify(m).includes(KEY));
  assert.equal((await (await fetch(B + '/api/pair/' + q.id, { headers: { ...H, cookie } })).json()).done, false);
  const r = await post('/api/enter', { t }); assert.equal(r.status, 200); assert.deepEqual(await r.json(), { p: { name: 'Имя' } });
  const c2 = r.headers.getSetCookie().map(c => c.split(';')[0]).join('; '); assert.equal((await fetch(B + '/api/data?today=' + today, { headers: { ...H, cookie: c2 } })).status, 200);
  assert.equal((await (await fetch(B + '/api/pair/' + q.id, { headers: { ...H, cookie } })).json()).done, true);
  for (const b of [{ t: t.slice(0, -4) + 'AAAA' }, { p: 'нет' }, { t: 'x' }, {}]) assert.equal((await post('/api/enter', b)).status, 410);
  assert.match(await (await fetch(B + '/?p=zzz"><b>')).text(), /data-code="old"/); assert.equal(new URL((await (await fetch(B + '/manifest.webmanifest?p=no')).json()).start_url, B).search, '');
});
