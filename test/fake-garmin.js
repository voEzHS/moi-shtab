// Поддельный Garmin для проверок: те же адреса и формат, что у Personal API.
import http from 'node:http';
import { zipSync } from 'fflate';
import { Encoder, Profile } from '@garmin/fitsdk';
export const KEY = 'test-key-0123456789';
const jwt = 'a.' + Buffer.from(JSON.stringify({ exp: Date.now() / 1000 + 86400 })).toString('base64url') + '.c';
export function fitFile(laps) {
  const e = new Encoder(), t0 = new Date('2026-12-20T03:00:00Z'); e.onMesg(Profile.MesgNum.FILE_ID, { type: 'activity', manufacturer: 'garmin', product: 1, timeCreated: t0, serialNumber: 1 });
  let t = 0, d = 0; for (const l of laps) { for (let s = 0; s < l.t; s += 5) e.onMesg(Profile.MesgNum.RECORD, { timestamp: new Date(+t0 + (t + s) * 1000), distance: d + l.m * s / l.t, heartRate: l.h }); t += l.t; d += l.m; }
  e.onMesg(Profile.MesgNum.RECORD, { timestamp: new Date(+t0 + t * 1000), distance: d, heartRate: 140 });
  for (const l of laps) e.onMesg(Profile.MesgNum.LAP, { timestamp: t0, startTime: t0, totalDistance: l.m, totalTimerTime: l.t, totalElapsedTime: l.t, avgHeartRate: l.h });
  return e.close();
}
export function fake(today, opt = {}) {
  const log = [], day = n => new Date(Date.parse(today) + n * 864e5).toISOString().slice(0, 10), range = (a, b) => { const o = []; for (let x = a; x <= b; x = new Date(Date.parse(x) + 864e5).toISOString().slice(0, 10)) o.push(x); return o; };
  const srv = http.createServer((q, r) => {
    const u = new URL(q.url, 'http://x'), p = u.pathname, s = u.searchParams, J = o => { r.writeHead(200, { 'Content-Type': 'application/json' }); r.end(JSON.stringify(o)); }; log.push(p);
    if (p.endsWith('/personal-api-key/token')) { if (q.method !== 'POST' || q.headers.authorization !== 'ApiKey ' + KEY) { r.writeHead(401); return r.end('{}'); } if (q.headers.accept === 'application/json') { r.writeHead(406); return r.end(); } return r.end(jwt); }
    if (q.headers.authorization !== 'Bearer ' + jwt) { r.writeHead(401); return r.end(); }
    if (p === opt.down) { r.writeHead(500); return r.end(); }
    if (p.includes('dailySleepSummariesByDate')) { const L = range(s.get('startDate'), s.get('endDate')); if (L.length > 31) { r.writeHead(400); return r.end(); } return J(L.filter(d => !(opt.noToday && d === today)).map((d, i) => ({ calendarDate: d, sleepTimeSeconds: 27000 - i % 5 * 600, sleepScores: { overall: { value: 80 } }, deepSleepSeconds: 4800, lightSleepSeconds: 15000, remSleepSeconds: 6000, awakeSleepSeconds: 900 }))); }
    if (p.includes('v2/dailysummaries')) return J({ data: range(s.get('startDate'), s.get('endDate')).filter(d => !(opt.noToday && d === today)).map((d, i) => ({ calendarDate: d, heartRate: { restingValue: 50 + i % 3 }, bodyBattery: { maxValue: 82, minValue: 20, latestValue: 64 }, movement: { steps: { value: 9000, goal: 8000 } }, stress: { avgLevel: 31 }, intensityMinutes: { goal: 150, moderate: 12, vigorous: 20 } })) });
    if (p.startsWith('/hrv-service/hrv/daily/')) { const [a, b] = p.split('/').slice(-2); return J({ hrvSummaries: range(a, b).filter(d => !(opt.noToday && d === today)).map((d, i) => ({ calendarDate: d, lastNightAvg: 60 + i % 4, weeklyAvg: 61, status: 'BALANCED', baseline: { lowUpper: 48, balancedLow: 54, balancedUpper: 72 } })) }); }
    if (p.includes('search/activities')) { if (+s.get('limit') > 100) { r.writeHead(400); return r.end(); } const from = +s.get('start') || 0; /* отдаём меньше, чем просят */ return J(Array.from({ length: 60 }, (_, i) => ({ activityId: 1000 + i, activityName: i === 3 ? '<img src=x onerror=alert(1)>' : 'Алматы Бег', activityType: { typeKey: i % 7 === 5 ? 'road_biking' : i % 7 === 6 ? 'strength_training' : 'street_running' }, startTimeLocal: day(-1 - i * 2) + ' 07:10:00', distance: 8000 + i % 4 * 1500, duration: (8000 + i % 4 * 1500) * .345, movingDuration: (8000 + i % 4 * 1500) * .34, averageHR: 146, maxHR: 176, elevationGain: 60, activityTrainingLoad: 110 })).slice(from, from + 20)); }
    if (p.includes('/maxmet/daily/')) { const [a, b] = p.split('/').slice(-2); return J(range(a, b).filter((_, i) => i % 9 === 0).map((d, i) => ({ generic: { calendarDate: d, vo2MaxPreciseValue: 46 + i * .1, vo2MaxValue: 46 }, cycling: null }))); }
    if (p.includes('/fitnessage/v2/')) return J({ chronologicalAge: 52, fitnessAge: 44.6, achievableFitnessAge: 41.2 });
    if (p.includes('heartRateZones')) return J([{ sport: 'DEFAULT', maxHeartRateUsed: 188 }]);
    if (p.startsWith('/download-service')) { r.writeHead(200); return r.end(Buffer.from(zipSync({ '1.fit': fitFile([{ m: 2000, t: 720, h: 138 }, { m: 1000, t: 276, h: 168 }, { m: 400, t: 160, h: 145 }, { m: 1000, t: 279, h: 170 }]) }))); }
    r.writeHead(404); r.end();
  }); srv.log = log; return srv;
}
