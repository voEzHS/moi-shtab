// Копия плана и настроек. Ключа Garmin и данных о здоровье в файле нет: их телефон снова возьмёт из Garmin.
const KEEP = ['name', 'set', 'over', 'past', 'days', 'longDay', 'shoes', 'careful', 'ck', 'easy', 'toured'];
export const snapshot = (st, today) => { const o = {}; for (const k of KEEP) if (st[k] !== undefined) o[k] = st[k]; const cut = (x, n) => Object.fromEntries(Object.entries(x || {}).filter(([i]) => +i > today - n)); o.over = cut(o.over, 60); o.past = cut(o.past, 60); return { app: 'moi-shtab', v: 1, day: today, st: o }; };
const num = (x, a, b) => typeof x === 'number' && Number.isFinite(x) && x >= a && x <= b, T = ['easy', 'q', 'long', 'str', 'rest', 'race'];
const okDay = w => w && T.includes(w.t) && typeof w.name === 'string' && num(w.km, 0, 100) && Array.isArray(w.seg) && w.seg.length < 60 && w.seg.every(s => ['E', 'T', 'I', 'R', 'G'].includes(s?.k) && num(s.km, 0, 100));
const txt = (s, n) => String(s ?? '').replace(/[<>"'&`]/g, '').slice(0, n), plan = x => Object.fromEntries(Object.entries(x && typeof x === 'object' ? x : {}).filter(([i, w]) => /^\d{5}$/.test(i) && okDay(w)).slice(0, 200).map(([i, w]) => [i, { t: w.t, name: txt(w.name, 60), km: w.km, note: txt(w.note, 200), seg: w.seg.map(s => ({ k: s.k, km: s.km })) }]));
// Файл мог испортиться или быть чужим, поэтому берём только то, что понимаем.
export function restore(o) {
  if (o?.app !== 'moi-shtab' || !o.st) throw new Error('bad_file'); const s = o.st, r = { name: txt(s.name, 24), over: plan(s.over), past: plan(s.past), careful: s.careful !== false, easy: s.easy !== false, toured: true, ck: {} };
  const d = Array.isArray(s.days) ? [...new Set(s.days)].filter(x => Number.isInteger(x) && x >= 0 && x < 7).sort() : []; if (d.length > 2 && d.length < 7) { r.days = d; r.longDay = d.includes(s.longDay) ? s.longDay : d.at(-1); }
  const g = s.set; if (g && [5, 10, 21.1, 42.2].includes(g.dist) && num(g.race, 15000, 40000) && num(g.start, 15000, 40000)) r.set = { name: txt(g.name, 40) || 'Мой старт', dist: g.dist, race: g.race, start: g.start, made: num(g.made, 15000, 40000) ? g.made : g.start, base: num(g.base, 5, 200) ? g.base : 20, longest: num(g.longest, 3, 60) ? g.longest : 8, goal: num(g.goal, 600, 40000) ? g.goal : 0 };
  if (Array.isArray(s.shoes)) r.shoes = s.shoes.slice(0, 20).filter(x => num(x?.from, 0, 5000) && num(x.lim, 50, 5000) && num(x.since, 15000, 40000)).map((x, j) => ({ id: num(x.id, 1, 9e15) ? x.id : j + 1, name: txt(x.name, 40), from: x.from, lim: x.lim, use: ['all', 'easy', 'fast'].includes(x.use) ? x.use : 'all', since: x.since }));
  return r;
}
