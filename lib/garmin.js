// Чтение данных из Garmin Connect Personal API. Только чтение: менять что-либо этот ключ не может.
// https://developer.garmin.com/gc-developer-program/personal/personal-api/
import { createHash } from 'node:crypto';
import { Decoder, Stream } from '@garmin/fitsdk';
import { unzipSync } from 'fflate';

const BASE = (process.env.GARMIN_BASE_URL || 'https://personal.connectapi.garmin.com').replace(/\/$/, '');
const TOKEN = '/personalapitoken-service/personal-api/personal-api-key/token';
export class GarminError extends Error { constructor(code, status) { super(code); this.code = code; this.status = status; } }

const tokens = new Map(); // токен живёт 24 часа, держим только в памяти
const hash = k => createHash('sha256').update(k).digest('hex');
const expOf = jwt => { try { return JSON.parse(Buffer.from(jwt.split('.')[1], 'base64url')).exp || 0; } catch { return 0; } };

async function call(url, init) {
  try { return await fetch(url, { ...init, signal: AbortSignal.timeout(20000) }); }
  catch { throw new GarminError('garmin_down', 502); }
}
export async function getToken(key, fresh = false) {
  const h = hash(key), now = Date.now() / 1000, old = tokens.get(h);
  if (!fresh && old && old.exp - 600 > now) return old.t;
  const r = await call(BASE + TOKEN, { method: 'POST', headers: { Authorization: 'ApiKey ' + key, Accept: '*/*' } });
  if (r.status === 401 || r.status === 403) throw new GarminError('bad_key', 401);
  if (r.status === 429) throw new GarminError('garmin_busy', 503);
  if (!r.ok) throw new GarminError('garmin_down', 502);
  let t = (await r.text()).trim(); if (t.startsWith('{')) { const j = JSON.parse(t); t = j.access_token || j.accessToken || j.token || ''; }
  t = t.replace(/^"|"$/g, ''); if (!t) throw new GarminError('garmin_down', 502);
  if (tokens.size > 200) tokens.clear();
  tokens.set(h, { t, exp: expOf(t) || now + 3600 }); return t;
}
async function get(key, path, q = {}, bytes = false) {
  const u = new URL(BASE + path); for (const [k, v] of Object.entries(q)) u.searchParams.set(k, v);
  const go = async f => call(u, { headers: { Authorization: 'Bearer ' + await getToken(key, f), Accept: bytes ? '*/*' : 'application/json' } });
  let r = await go(false); if (r.status === 401) r = await go(true);
  if (r.status === 429) { await new Promise(s => setTimeout(s, 1500)); r = await go(false); }
  if (r.status === 204 || r.status === 404) return null;
  if (r.status === 401 || r.status === 403) throw new GarminError('bad_key', 401);
  if (!r.ok) throw new GarminError(r.status === 429 ? 'garmin_busy' : 'garmin_down', 502);
  if (bytes) return new Uint8Array(await r.arrayBuffer());
  const t = await r.text(); return t ? JSON.parse(t) : null;
}

const add = (iso, n) => new Date(Date.parse(iso + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const num = x => typeof x === 'number' && Number.isFinite(x) ? x : undefined;
const pos = x => num(x) > 0 ? x : undefined;
// Garmin отдаёт дни порциями, поэтому 56 дней просим двумя кусками по 28.
const chunks = (from, to) => { const o = []; for (let a = from; a <= to; a = add(a, 28)) { const b = add(a, 27); o.push([a, b < to ? b : to]); } return o; };

export function toRun(a) {
  const km = pos(a.distance) ? a.distance / 1000 : 0, t = pos(a.movingDuration) && a.movingDuration > .5 * (a.duration || 0) ? a.movingDuration : pos(a.duration) || 0;
  return { id: String(a.activityId), date: String(a.startTimeLocal || '').slice(0, 10), name: String(a.activityName || '').slice(0, 80), type: String(a.activityType?.typeKey || a.activityType || 'other'), km: Math.round(km * 100) / 100, t: Math.round(t), h: pos(a.averageHR) && Math.round(a.averageHR), hm: pos(a.maxHR) && Math.round(a.maxHR), load: pos(a.activityTrainingLoad) && Math.round(a.activityTrainingLoad), up: pos(a.elevationGain) && Math.round(a.elevationGain) };
}

export async function loadAll(key, today) {
  await getToken(key);
  const from = add(today, -55), days = {}, miss = [], D = d => days[d] ||= { date: d };
  const safe = (name, p) => p.catch(e => { if (e.code === 'bad_key') throw e; miss.push(name); return null; });
  const ranged = (name, f) => safe(name, Promise.all(chunks(from, today).map(([a, b]) => f(a, b))));
  // Сколько пробежек Garmin отдаёт за раз, в документации не сказано: идём от того, что реально пришло.
  const acts = async () => { const out = new Map(); for (let s = 0, j = 0; j < 15; j++) { const p = await get(key, '/activitylist-service/activities/search/activities', { start: s, limit: 50, startDate: add(today, -365), endDate: today }) || [], n = out.size; for (const a of p) out.set(a.activityId, a); if (!p.length || out.size === n) break; s += p.length; } return [...out.values()]; };
  const [sleep, sum, hrv, act, zones] = await Promise.all([
    ranged('sleep', (a, b) => get(key, '/sleep-service/sleep/dailySleepSummariesByDate', { startDate: a, endDate: b })),
    ranged('days', (a, b) => get(key, '/usersummary-service/v2/dailysummaries', { startDate: a, endDate: b })),
    ranged('hrv', (a, b) => get(key, `/hrv-service/hrv/daily/${a}/${b}`)),
    safe('activities', acts()),
    safe('zones', get(key, '/biometric-service/heartRateZones/v2'))]);
  if (miss.length >= 4) throw new GarminError('garmin_down', 502);
  for (const n of (sleep || []).flat()) if (n?.calendarDate && pos(n.sleepTimeSeconds)) { const d = D(n.calendarDate.slice(0, 10)); d.sl = Math.round(n.sleepTimeSeconds / 60); d.score = pos(n.sleepScores?.overall?.value); }
  for (const p of sum || []) for (const s of (Array.isArray(p) ? p : p?.data) || []) if (s?.calendarDate) { const d = D(s.calendarDate.slice(0, 10)); d.rhr = pos(s.heartRate?.restingValue); d.bb = pos(s.bodyBattery?.maxValue); d.steps = pos(s.movement?.steps?.value); }
  for (const p of hrv || []) for (const s of p?.hrvSummaries || []) if (s?.calendarDate) D(s.calendarDate.slice(0, 10)).hrv = pos(s.lastNightAvg);
  const z = (Array.isArray(zones) ? zones : []), run = z.find(x => x.sport === 'RUNNING') || z.find(x => x.sport === 'DEFAULT') || z[0];
  const runs = (act || []).map(toRun).filter(r => /^\d{4}-\d\d-\d\d$/.test(r.date));
  return { today, days: Object.values(days).sort((a, b) => a.date < b.date ? -1 : 1), runs, hrMax: pos(run?.maxHeartRateUsed) || Math.max(0, ...runs.map(r => r.hm || 0)) || undefined, miss };
}

export function lapsOf(bytes) {
  const files = bytes[0] === 0x50 && bytes[1] === 0x4b ? Object.values(unzipSync(bytes, { filter: f => f.originalSize < 30e6 })) : [bytes];
  for (const f of files) {
    const s = Stream.fromByteArray(f); if (!Decoder.isFIT(s)) continue;
    const { messages: m } = new Decoder(s).read({ includeUnknownData: false });
    const laps = (m.lapMesgs || []).filter(l => l.totalDistance > 50 && l.totalTimerTime > 5).map(l => ({ km: l.totalDistance / 1000, p: l.totalTimerTime / (l.totalDistance / 1000), h: pos(l.avgHeartRate) }));
    return (laps.length > 1 ? laps : byKm(m.recordMesgs || [])).slice(0, 80).map(l => ({ km: Math.round(l.km * 100) / 100, p: Math.round(l.p), h: l.h && Math.round(l.h) }));
  }
  return [];
}
function byKm(rec) { // если круг один, режем пробежку на километры сами
  const pts = rec.filter(r => r.timestamp && num(r.distance) !== undefined).map(r => ({ t: +r.timestamp / 1000, d: r.distance, h: pos(r.heartRate) })), out = [];
  let t = 0, hs = 0, ht = 0, mark = 0;
  const close = d => { if (d - mark > 50 && t > 0) out.push({ km: (d - mark) / 1000, p: t / ((d - mark) / 1000), h: ht ? hs / ht : undefined }); t = hs = ht = 0; mark = d; };
  for (let j = 1; j < pts.length; j++) { const a = pts[j - 1], b = pts[j], dt = b.t - a.t; if (dt > 0 && dt <= 30) { t += dt; if (b.h) { hs += b.h * dt; ht += dt; } } if (b.d - mark >= 1000) close(b.d); }
  if (pts.length) close(pts[pts.length - 1].d); return out;
}
export async function loadLaps(key, id) { const b = await get(key, '/download-service/files/activity/' + id, {}, true); return b ? lapsOf(b) : []; }
