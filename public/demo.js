// Пробные данные в том же виде, в каком их отдаёт сервер. Весь остальной код не знает, пробные они или настоящие.
import { paceAt, paces, monday, dow, easy, median } from './core.js';
const rnd = n => { const x = Math.sin(n * 127.1 + 31.7) * 43758.5453; return x - Math.floor(x); };
export const SC = { ok: { n: 'Обычное утро', sl: 425, hrv: 56, rhr: 48, bb: 78 }, bad: { n: 'Плохо спал', sl: 305, hrv: 44, rhr: 54, bb: 41 }, ill: { n: 'Похоже, заболевает', sl: 410, hrv: 33, rhr: 61, bb: 28 }, more: { n: 'Вчера пробежал лишнее', sl: 425, hrv: 54, rhr: 49, bb: 70 }, miss: { n: 'Пропустил неделю', sl: 440, hrv: 57, rhr: 47, bb: 82 } };
export const demoSet = today => { const start = monday(today) - 21; return { name: 'Весенний полумарафон', race: start + 139, dist: 21.1, goal: 6360, start, base: 28, longest: 10 }; };
const MAX = 186, REST = 48, vdAt = ago => 41.3 - Math.max(0, ago) * .0135;
const sleepAt = i => Math.round(436 + (rnd(i) - .5) * 110);
export function demoRun(i, w, today, sl) {
  const vd = vdAt(today - i) * ((sl ?? sleepAt(i)) < 420 ? .982 : 1.004), { p: P } = paces(vd), laps = []; let k = 0;
  for (const s of w.seg) for (let left = s.km; left > .05;) { const km = Math.min(1, Math.round(left * 100) / 100), h = Math.round({ E: 137, T: 160, I: 168, R: 142, G: 157 }[s.k] + k * .4 + rnd(i + k * 13) * 4), f = (rnd(i * 31 + k) - .5) * (s.k === 'I' ? 7 : 12); k++; laps.push({ km, p: Math.round(s.k === 'E' ? paceAt(vd, (h - REST) / (MAX - REST) * .97 + .03) + f : P[s.k === 'G' ? 'T' : s.k] + f), h }); left -= km; }
  const km = laps.reduce((a, l) => a + l.km, 0), t = laps.reduce((a, l) => a + l.km * l.p, 0);
  return { id: 'd' + i, day: i, name: w.name, type: 'running', km: Math.round(km * 100) / 100, t: Math.round(t), h: Math.round(laps.reduce((a, l) => a + l.h * l.km, 0) / km), laps };
}
export function demoData(today, set, day, sc, ran) {
  const days = [], runs = []; for (let i = today - 55; i < today; i++) days.push({ day: i, sl: sleepAt(i), hrv: Math.round(55 + (rnd(i + 9) - .5) * 9), rhr: Math.round(48 + (rnd(i + 5) - .5) * 3), bb: Math.round(77 + (rnd(i + 3) - .5) * 22) });
  days.push({ day: today, ...SC[sc] });
  for (let i = today - 170; i < today + (ran ? 1 : 0); i++) { const d = dow(i); if (i === today - 9 - dow(today)) continue; let w = i >= set.start ? day(i) : [1, 3, 5, 6].includes(d) ? easy(Math.round((d === 6 ? 7 : 4) + (170 - today + i) / 45), d === 6 ? 'Длинная пробежка' : 'Лёгкая пробежка') : null; if (w?.km) runs.push(demoRun(i, w, today, i === today ? SC[sc].sl : undefined)); else if (i >= set.start && w?.t === 'str') runs.push({ id: 's' + i, day: i, name: 'Силовая', type: 'strength_training', km: 0, t: 1860, h: 104 }); }
  const race = (ago, name, km, t, h) => runs.push({ id: 'r' + ago, day: today - ago, name, type: 'running', km, t, h, laps: Array.from({ length: Math.round(km) }, (_, j) => ({ km: 1, p: Math.round(t / km + (rnd(j + ago) - .5) * 8), h: h - 4 + Math.min(8, j) })) });
  race(128, 'Забег на 5 км', 5, 1421, 172); race(142, 'Забег на 10 км', 10, 2976, 169); race(250, 'Полумарафон', 21.1, 6738, 163);
  return { days, runs: runs.sort((a, b) => b.day - a.day), hrMax: MAX, miss: [] };
}
