// Чтение данных из Garmin Connect Personal API. Работает прямо на телефоне: ключ и данные никуда, кроме Garmin, не уходят.
// https://developer.garmin.com/gc-developer-program/personal/personal-api/ Только чтение: изменить что-либо этот ключ не может.
export const io = { fetch: null, fit: () => import('./vendor/fit.js') }; // проверки подставляют сюда свой Garmin
const TOKEN = '/personalapitoken-service/personal-api/personal-api-key/token';
export class GarminError extends Error { constructor(code) { super(code); this.code = code; } }

let tok = null; // токен живёт 24 часа, держим только в памяти
const expOf = jwt => { try { return JSON.parse(atob(jwt.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).exp || 0; } catch { return 0; } };
const call = async (path, init) => { try { return await io.fetch(path, init); } catch (e) { throw new GarminError(e?.code || 'net'); } };
export async function getToken(key, fresh = false) {
  const now = Date.now() / 1000; if (!fresh && tok?.key === key && tok.exp - 600 > now) return tok.t;
  const r = await call(TOKEN, { method: 'POST', headers: { Authorization: 'ApiKey ' + key, Accept: '*/*' } });
  if (r.status === 401 || r.status === 403) throw new GarminError('bad_key');
  if (r.status === 429) throw new GarminError('garmin_busy');
  if (!r.ok) throw new GarminError('garmin_down');
  let t = (await r.text()).trim(); if (t.startsWith('{')) try { const j = JSON.parse(t); t = j.access_token || j.accessToken || j.token || ''; } catch { t = ''; }
  t = t.replace(/^"|"$/g, ''); if (!t) throw new GarminError('garmin_down');
  tok = { key, t, exp: expOf(t) || now + 3600 }; return t;
}
async function get(key, path, q = {}, bytes = false) {
  const u = path + (Object.keys(q).length ? '?' + new URLSearchParams(q) : ''), go = async f => call(u, { headers: { Authorization: 'Bearer ' + await getToken(key, f), Accept: bytes ? '*/*' : 'application/json' } });
  let r = await go(false); if (r.status === 401) r = await go(true);
  if (r.status === 429) { await new Promise(s => setTimeout(s, 1500)); r = await go(false); }
  if (r.status === 204 || r.status === 404) return null;
  if (r.status === 401 || r.status === 403) throw new GarminError('bad_key');
  if (!r.ok) throw new GarminError(r.status === 429 ? 'garmin_busy' : 'garmin_down');
  if (bytes) return new Uint8Array(await r.arrayBuffer());
  const t = await r.text(); try { return t ? JSON.parse(t) : null; } catch { throw new GarminError('garmin_down'); }
}

const add = (iso, n) => new Date(Date.parse(iso + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const num = x => typeof x === 'number' && Number.isFinite(x) ? x : undefined;
const pos = x => num(x) > 0 ? x : undefined;
const rng = (x, a, b) => num(x) >= a && x <= b ? x : undefined; // число вне разумного это сбой датчика, а не показатель
// Сон Garmin отдаёт не больше чем за 31 день, поэтому 56 дней просим двумя кусками.
const chunks = (from, to) => { const o = []; for (let a = from; a <= to; a = add(a, 28)) { const b = add(a, 27); o.push([a, b < to ? b : to]); } return o; };

export function toRun(a) {
  const km = pos(a.distance) ? a.distance / 1000 : 0, t = pos(a.movingDuration) && a.movingDuration > .5 * (a.duration || 0) ? a.movingDuration : pos(a.duration) || 0;
  return { id: String(a.activityId), date: String(a.startTimeLocal || '').slice(0, 10), name: String(a.activityName || '').slice(0, 80), type: String(a.activityType?.typeKey || a.activityType || 'other'), km: Math.round(km * 100) / 100, t: Math.round(t), h: rng(a.averageHR, 40, 230) && Math.round(a.averageHR), hm: rng(a.maxHR, 60, 230) && Math.round(a.maxHR), load: rng(a.activityTrainingLoad, 1, 3000) && Math.round(a.activityTrainingLoad), up: pos(a.elevationGain) && Math.round(a.elevationGain) };
}

// Каждый раздел грузится отдельно: если Garmin не отдал один, остальные всё равно покажем и честно скажем, чего нет.
export async function loadAll(key, today) {
  await getToken(key);
  const from = add(today, -55), days = {}, miss = [], D = d => days[d] ||= { date: d };
  const safe = (name, p) => p.catch(e => { if (e.code === 'bad_key') throw e; miss.push(name); return null; });
  // Сколько пробежек Garmin отдаёт за раз, в документации не сказано: идём от того, что реально пришло.
  const acts = async () => { const out = new Map(); for (let s = 0, j = 0; j < 15; j++) { const p = await get(key, '/activitylist-service/activities/search/activities', { start: s, limit: 100, startDate: add(today, -365), endDate: today }) || [], n = out.size; for (const a of p) if (a?.activityId != null) out.set(a.activityId, a); if (!p.length || out.size === n) break; s += p.length; } return [...out.values()]; };
  const [sleep, sum, hrv, act, zones, vo, age] = await Promise.all([
    safe('sleep', Promise.all(chunks(from, today).map(([a, b]) => get(key, '/sleep-service/sleep/dailySleepSummariesByDate', { startDate: a, endDate: b })))),
    safe('days', get(key, '/usersummary-service/v2/dailysummaries', { startDate: from, endDate: today })),
    safe('hrv', get(key, `/hrv-service/hrv/daily/${from}/${today}`)),
    safe('activities', acts()),
    safe('zones', get(key, '/biometric-service/heartRateZones/v2')),
    safe('vo2', get(key, `/metrics-service/metrics/maxmet/daily/${add(today, -120)}/${today}`)),
    safe('age', get(key, `/fitnessage-service/fitnessage/v2/${today}`))]);
  if (['sleep', 'days', 'hrv', 'activities'].every(x => miss.includes(x))) throw new GarminError('garmin_down');
  const min = s => pos(s) && s < 72000 ? Math.round(s / 60) : undefined;
  for (const n of (sleep || []).flat()) if (n?.calendarDate && min(n.sleepTimeSeconds)) Object.assign(D(n.calendarDate.slice(0, 10)), { sl: min(n.sleepTimeSeconds), score: rng(n.sleepScores?.overall?.value, 1, 100), deep: min(n.deepSleepSeconds), light: min(n.lightSleepSeconds), rem: min(n.remSleepSeconds), awake: min(n.awakeSleepSeconds) });
  for (const s of (Array.isArray(sum) ? sum : sum?.data) || []) if (s?.calendarDate) Object.assign(D(s.calendarDate.slice(0, 10)), { rhr: rng(s.heartRate?.restingValue, 25, 130), bb: rng(s.bodyBattery?.maxValue, 1, 100), bbNow: rng(s.bodyBattery?.latestValue, 1, 100), stress: rng(s.stress?.avgLevel, 1, 100), steps: rng(s.movement?.steps?.value, 0, 150000), stepGoal: pos(s.movement?.steps?.goal), mod: rng(s.intensityMinutes?.moderate, 0, 1440), vig: rng(s.intensityMinutes?.vigorous, 0, 1440), minGoal: pos(s.intensityMinutes?.goal) });
  for (const s of hrv?.hrvSummaries || []) if (s?.calendarDate) Object.assign(D(s.calendarDate.slice(0, 10)), { hrv: rng(s.lastNightAvg, 5, 250), hrvWeek: rng(s.weeklyAvg, 5, 250), hrvSt: ['BALANCED', 'UNBALANCED', 'LOW', 'POOR'].includes(s.status) ? s.status : undefined, hrvLo: pos(s.baseline?.balancedLow), hrvHi: pos(s.baseline?.balancedUpper) });
  const z = (Array.isArray(zones) ? zones : []).filter(Boolean), run = z.find(x => x.sport === 'RUNNING') || z.find(x => x.sport === 'DEFAULT') || z[0];
  const runs = (act || []).map(toRun).filter(r => /^\d{4}-\d\d-\d\d$/.test(r.date));
  let vo2 = (Array.isArray(vo) ? vo : []).map(x => x?.generic).filter(x => x?.calendarDate && (rng(x.vo2MaxPreciseValue, 15, 95) || rng(x.vo2MaxValue, 15, 95))).map(x => ({ date: x.calendarDate.slice(0, 10), v: rng(x.vo2MaxPreciseValue, 15, 95) || x.vo2MaxValue }));
  if (!vo2.length) vo2 = (act || []).filter(a => rng(a.vO2MaxValue, 15, 95) && /run/.test(a.activityType?.typeKey || '')).slice(0, 60).map(a => ({ date: String(a.startTimeLocal).slice(0, 10), v: a.vO2MaxValue }));
  vo2.sort((a, b) => a.date < b.date ? -1 : 1); const f = Array.isArray(age) ? age[0] : age;
  return { v: 2, today, days: Object.values(days).sort((a, b) => a.date < b.date ? -1 : 1), runs, vo2, age: rng(f?.fitnessAge, 10, 110) ? { fit: f.fitnessAge, real: pos(f.chronologicalAge), best: pos(f.achievableFitnessAge) } : null, hrMax: rng(run?.maxHeartRateUsed, 120, 230) || Math.max(0, ...runs.map(r => r.hm || 0)) || undefined, miss };
}

export async function lapsOf(bytes) {
  const { Decoder, Stream, unzipSync } = await io.fit();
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
export async function loadLaps(key, id) { const b = await get(key, '/download-service/files/activity/' + id, {}, true); return b ? await lapsOf(b) : []; }
