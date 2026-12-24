// Экраны. Правило: сначала ответ, что делать, потом объяснение, и только по нажатию подробности.
import * as K from './core.js';
import { SC, demoSet, demoData, demoRun } from './demo.js';
import { prompt, tidy } from './coach.js';
import { io, loadAll, loadLaps, getToken } from './garmin.js';
import { garminFetch } from './net.js';
import { newCode, clean, show, lock, unlock } from './pass.js';
import { reply, risk } from './answers.js';
import { snapshot, restore } from './backup.js';
import { metrics, GROUPS, absent } from './metrics.js';
io.fetch = garminFetch;
const { clamp, dow, monday, toIso, toDay, localDay, isRun } = K;
const $ = s => document.querySelector(s), esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const IMG = document.documentElement.dataset.preview === '1' ? './img/' : '/img/';
const DN = ['пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'вс'], DF = ['понедельник', 'вторник', 'среда', 'четверг', 'пятница', 'суббота', 'воскресенье'], MN = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'], MG = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'], MI = ['январь', 'февраль', 'март', 'апрель', 'май', 'июнь', 'июль', 'август', 'сентябрь', 'октябрь', 'ноябрь', 'декабрь'];
const D = i => new Date(i * 864e5), dd = i => D(i).getUTCDate(), mo = i => D(i).getUTCMonth(), dm = i => dd(i) + ' ' + MG[mo(i)], ds = i => dd(i) + ' ' + MN[mo(i)], cap = s => s[0].toUpperCase() + s.slice(1);
const n1 = x => String(Math.round(x * 10) / 10).replace('.', ','), two = x => String(x).padStart(2, '0');
const pc = s => { s = Math.round(s); return Math.floor(s / 60) + ':' + two(s % 60); }, tm = s => { s = Math.round(s); return s < 3600 ? pc(s) : Math.floor(s / 3600) + ':' + two(Math.floor(s % 3600 / 60)) + ':' + two(s % 60); }, hm = m => Math.floor(m / 60) + ' ч ' + two(Math.round(m % 60)) + ' мин', dur = s => { const m = Math.round(s / 60); return m < 60 ? m + ' мин' : hm(m); };
const pl = (n, a, b, c) => n % 10 === 1 && n % 100 !== 11 ? a : n % 10 > 1 && n % 10 < 5 && (n % 100 < 10 || n % 100 > 20) ? b : c;
const KINDS = [[/running$/, 'Бег'], [/(cycling|biking|ride)/, 'Велосипед'], [/swimming/, 'Плавание'], [/strength/, 'Силовая'], [/(walking)$/, 'Ходьба'], [/hiking/, 'Поход'], [/ski/, 'Лыжи'], [/yoga|pilates/, 'Йога'], [/soccer|football/, 'Футбол'], [/tennis|padel/, 'Теннис']];
const kind = t => (KINDS.find(k => k[0].test(t)) || [0, 'Тренировка'])[1];

/* Память телефона */
const FRESH = () => ({ v: 2, seen: false, mode: 'demo', name: '', set: null, over: {}, hist: [], check: {}, rpe: {}, sc: 'ok', ran: 0, ck: {}, days: [1, 3, 5, 6], longDay: 6, quiet: {}, past: {}, talk: [], asked: false, remind: '', hi: 0, wish: null, toured: false, shoes: null, careful: true, easy: true, trip: [], zone: '', pain: 0 });
const load = k => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch { return null; } }, store = (k, v) => { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch { /* память недоступна, работаем без неё */ } };
let st = { ...FRESH(), ...(load('shtab3') || {}) }, live = (x => x?.v === 2 ? x : null)(load('shtab-data')), tab = 'today', wk = null, pick = null, asking = false, sheet = null, pend = null, busy = false, fail = '', C = null, tt, last;
const lapsOf = new Map();
const save = () => store('shtab3', st);
// Ключ Garmin живёт только здесь, на телефоне. Нашему серверу он не передаётся.
let key = load('shtab-key');

/* Всё, что нужно экранам, считается здесь один раз за отрисовку */
function calc() {
  const today = localDay(), demo = st.mode === 'demo';
  let runs = [], days = [], hrMax, miss = [], vo2 = [], age = null;
  const wd = { days: st.days, longDay: st.longDay }, dset = demo ? { ...demoSet(today), ...(st.set || {}), ...wd } : null;
  if (demo) { const p = K.makePlan(dset), a = demoData(today, dset, i => st.over[i] && i < today ? st.over[i] : i === today && st.over[i] ? st.over[i] : p.day(i), st.sc, false); ({ runs, days, hrMax, miss, vo2, age } = a); const m0 = monday(today); if (st.sc === 'miss') runs = runs.filter(r => r.day < m0 - 6 || r.day >= m0); }
  else if (live) { days = live.days.map(d => ({ ...d, day: toDay(d.date) })); runs = live.runs.map(r => ({ ...r, day: toDay(r.date) })).sort((a, b) => b.day - a.day); hrMax = live.hrMax; miss = live.miss || []; vo2 = (live.vo2 || []).map(x => ({ v: x.v, day: toDay(x.date) })); age = live.age; }
  const b = K.baselines(days, today); b.rest = b.rhr || K.median(days.map(d => d.rhr ?? NaN)) || 60; const recent = runs.filter(r => isRun(r) && r.day > today - 28 && r.day <= today).reduce((a, r) => a + r.km, 0) / 4;
  let set = dset || (st.set && { ...st.set, ...wd }); const own = !!set; if (!set) set = { name: 'Мой старт', race: monday(today) + 16 * 7 + 6, dist: 21.1, goal: 0, start: monday(today), made: today, base: Math.max(12, recent), ...wd };
  const mon = Math.max(monday(today), set.start), W = Math.floor((today - set.start) / 7), rr = runs.filter(r => isRun(r) && r.day <= today), sumKm = (a, z) => rr.filter(r => r.day >= a && r.day < z).reduce((x, r) => x + r.km, 0), maxKm = (a, z) => rr.filter(r => r.day >= a && r.day < z).reduce((x, r) => Math.max(x, r.km), 0);
  if (!set.longest) set = { ...set, longest: clamp(maxKm(mon - 42, mon) || set.base * .36, 5, 40) };
  // Черновик плана нужен, чтобы понять, сколько из него сделано. Потом план пересчитывается от того, что вышло на деле.
  const p0 = K.makePlan(set), was = i => st.over[i] || st.past[i] || p0.day(i), on = new Map(); for (const r of runs) (on.get(r.day) || on.set(r.day, []).get(r.day)).push(r);
  const seen = [], from = Math.max(set.made || 0, set.start, today - 21); for (let i = from; i < today; i++) if (was(i).km) seen.push((on.get(i) || []).some(isRun)); const ratio = seen.length >= 4 ? seen.filter(Boolean).length / seen.length : null;
  const full = Math.min(3, W), lastKm = full ? sumKm(mon - 7, mon) : 0, lastPlan = full ? [0, 1, 2, 3, 4, 5, 6].reduce((a, d) => a + (mon - 7 + d >= (set.made || 0) ? was(mon - 7 + d).km : 0), 0) : 0;
  const now = W > 0 && full ? { w: W, km: sumKm(mon - 7 * full, mon) / full, long: maxKm(mon - 28, mon), ratio: lastPlan ? lastKm / lastPlan : 1, over: 1 } : undefined;
  const weekKm = Math.max(recent, now?.km || 0), long = Math.max(maxKm(today - 42, today + 1), 0), energies = [0, 1, 2, 3, 4, 5, 6].map(j => K.readiness(days.find(d => d.day === today - j), b)?.score).filter(Number.isFinite), energy = energies.length >= 4 ? energies.reduce((a, x) => a + x, 0) / energies.length : null;
  const vd = K.fitness(runs, today, hrMax, b.rest) || null, V = vd || 35, { p: P, band: B } = K.paces(V), left = set.race - today, form = K.forecast(V, set.dist, weekKm, long);
  const at = K.fitness(runs, mon - 1, hrMax, b.rest) || V, goal0 = set.goal || form * .97, wks = Math.max(0, left / 7), aim = K.diagnose({ dist: set.dist, goal: goal0, vd: at, week: now?.km || weekKm, long: now?.long || long, ratio: null, energy: null, left }).key; // слабое звено меняет тренировки раз в неделю, а не каждый день
  if (now && (energy === null || energy >= 60)) { const p3 = [...Array(7 * full).keys()].reduce((a, j) => a + (mon - 1 - j >= (set.made || 0) ? was(mon - 1 - j).km : 0), 0); now.over = p3 ? now.km * full / p3 : 1; }
  const pln = K.makePlan({ ...set, focus: aim, now }), proj = Math.min(form, K.projected(V, set.dist, pln, wks, form));
  if (!set.goal) set = { ...set, goal: Math.ceil(proj / 30) * 30 };
  P.G = proj / K.exact(set.dist); B.G = [P.G - 4, P.G + 4];
  const bare = i => st.over[i] || (i < today && st.past[i]) || (i < mon ? p0 : pln).day(i); let auto = { o: {} };
  const plan = i => st.over[i] || auto.o[i] || bare(i);
  if (demo) for (let i = mon; i < today + (st.ran === today ? 1 : 0); i++) { const w = plan(i); runs = runs.filter(r => r.day !== i); if (w.km) runs.push(demoRun(i, w, today, i === today ? SC[st.sc].sl : undefined)); else if (w.t === 'str') runs.push({ id: 's' + i, day: i, name: 'Силовая', type: 'strength_training', km: 0, t: 1860, h: 104 }); on.set(i, runs.filter(r => r.day === i)); runs.sort((a, c) => c.day - a.day); }
  if (demo && st.sc === 'more') { const i = today - 1; runs = runs.filter(r => r.day !== i); runs.push(demoRun(i, K.easy(bare(i).km + 9), today)); on.set(i, runs.filter(r => r.day === i)); runs.sort((a, c) => c.day - a.day); }
  const ran = i => (on.get(i) || []).filter(isRun).reduce((a, r) => a + r.km, 0); if (st.quiet.auto !== today) auto = K.react({ today, plan: bare, ran, race: set.race });
  const run = i => (on.get(i) || []).filter(isRun).sort((a, c) => c.km - a.km)[0], ck = st.check.day === today ? st.check : {};
  const day = days.find(d => d.day === today), R = K.readiness(day, b, ck.feel || 0), M = metrics({ days, runs, today, vo2, age, part: R?.part });
  const week = f => w => [0, 1, 2, 3, 4, 5, 6].reduce((a, d) => a + f(set.start + w * 7 + d), 0), diag = K.diagnose({ dist: set.dist, goal: set.goal, vd: V, week: weekKm, long, ratio, energy, left });
  if (!demo) { for (let i = today; i < monday(today) + 7; i++) st.past[i] = (i === today && auto.o[i]) || pln.day(i); for (const i in st.past) if (+i < today - 120) delete st.past[i]; } // сегодняшний план запоминаем: прошлое потом не переписывается
  C = { M, auto, ran, bareKm: bare(today).km, today, demo, runs, days, hrMax, miss, b, recent, set, own, pln, vd, P, B, form, proj, plan, on, run, ck, day, R, W, diag, ratio, seen, energy, weekKm, long, can: K.feasible({ ...set, now: undefined }, pln), planKm: week(i => plan(i).km), factKm: week(i => (on.get(i) || []).filter(isRun).reduce((a, r) => a + r.km, 0)), left };
  if (wk === null || wk >= pln.N) wk = clamp(W, 0, pln.N - 1);
}
const secs = w => w.t === 'str' ? 1800 : w.seg.reduce((a, s) => a + s.km * C.P[s.k], 0);


/* Кусочки экранов */
const COL = { easy: 'var(--sky)', q: 'var(--hot)', long: 'var(--long)', str: 'var(--slate)', rest: 'var(--line)', race: 'var(--hot)' };
const I = { me: '<svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="4"/><path d="M4 21c1-5 4-7 8-7s7 2 8 7"/></svg>', x: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>', l: '<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>', r: '<svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg>', ok: '<svg viewBox="0 0 24 24"><path d="M5 13l4 4L19 7"/></svg>' };
const TABS = [['today', 'Сегодня', '<rect x="2" y="6" width="20" height="12" rx="6"/><rect x="6.500" y="10" width="11" height="4" rx="2"/>'], ['plan', 'План', '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>'], ['body', 'Тело', '<path d="M12 20S4 15 4 9a4 4 0 0 1 8-1.500A4 4 0 0 1 20 9c0 6-8 11-8 11z"/>'], ['goal', 'Цель', '<path d="M2 20L9 8l4 6 3-4 6 10zM9 8V3l4 1.500L9 6"/>'], ['coach', 'Тренер', '<path d="M4 5h16v11H11l-5 4v-4H4z"/><path d="M8.500 10.500h.01M12 10.500h.01M15.500 10.500h.01"/>']];
const btn = (a, t, c = '', d = '') => `<button class="btn ${c}" data-a="${a}" ${d}>${t}</button>`, kv = (a, b) => `<div class="key"><span>${a}</span><b>${b}</b></div>`;
const chip = (a, v, t, on) => `<button data-a="${a}" data-v="${v}" aria-pressed="${!!on}">${t}</button>`;
const link = (k, t, sub, v = '') => `<button class="go" data-a="sheet" data-k="${k}" data-v="${v}"><span><b>${t}</b>${sub ? `<small>${sub}</small>` : ''}</span>${I.r}</button>`;
const about = k => 'около ' + pc(Math.round((C.B[k][0] + C.B[k][1]) / 10) * 5);
const has = (w, k) => w.seg.some(s => s.k === k);
const km = x => n1(x) + '\u00a0км', short = s => tm(s).replace(/^(\d+:\d\d):00$/, '$1'), rough = s => s >= 3600 ? tm(Math.round(s / 60) * 60).slice(0, -3) : pc(Math.round(s / 5) * 5); // прогноз без лишней точности

const mood = () => C.R?.score ? ['night', 'dusk', 'day'][C.R.level] : 'day';
const word3 = l => ['Сил мало', 'Сил средне', 'Сил много'][l];
const sun = () => { const v = C.R?.score; return `<button class="scene" data-a="sheet" data-k="why" aria-label="${v ? `Силы: ${v} из 100. Почему так` : 'Данных за ночь пока нет'}"><span class="score">${v ?? '–'}</span><span class="word">${v ? word3(C.R.level) : 'Ждём данные с часов'}</span>${v ? `<span class="thin"><i style="width:${v}%"></i></span>` : ''}</button>`; };
const low = t => t[0].toLowerCase() + t.slice(1);
const hard = w => ['q', 'long', 'race'].includes(w.t), distGen = () => ({ 5: 'пяти километрам', 10: 'десятке', 21.1: 'полумарафону', 42.2: 'марафону' })[C.set.dist];
// Зачем именно эта тренировка: связь сегодняшнего дня с целью.
function reason(i, w = C.plan(i)) {
  const n = C.plan(i + 1);
  if (w.t === 'race') return ''; if (has(w, 'I')) return 'Чтобы темп цели стал легче'; if (has(w, 'T')) return 'Чтобы держать темп до финиша';
  if (w.t === 'long') return has(w, 'G') ? 'Репетиция финиша' : w.km > C.long + .4 && i >= C.today ? 'Ваш новый рекорд длины' : 'Чтобы хватило сил на всю дистанцию';
  if (w.t === 'str') return 'Крепкие ноги держат темп дольше'; if (w.t === 'easy') return 'Копим выносливость'; return hard(n) ? 'Копим силы на завтра' : 'Тело становится сильнее';
}
// Что сейчас главное, почему, и какой день на это работает.
function focus() {
  const { diag: g, set, long, today: T } = C, nd = K.need(set.dist), find = f => { for (let i = C.run(T) ? T + 1 : T; i < Math.min(T + 15, set.race + 1); i++) if (f(C.plan(i))) return i; return null; }, gp = pc(set.goal / K.exact(set.dist)), fp = pc(C.form / K.exact(set.dist));
  return {
    speed: ['Скорость', `${fp} → ${gp} на км`, find(w => w.t === 'q')],
    stamina: ['Выносливость', long < nd.long - .5 ? `Длинная пробежка: ${n1(long)} → ${nd.long} км` : `За неделю: ${Math.round(C.weekKm)} → ${nd.week} км`, find(w => w.t === 'long')],
    rhythm: ['Регулярность', `Сделано ${C.seen.filter(Boolean).length} из ${C.seen.length} пробежек`, find(w => w.km)],
    recover: ['Восстановление', 'Сил мало уже неделю', find(w => w.t === 'rest')],
    fresh: ['Отдых', 'Форма набрана. Берегите силы', find(w => w.t === 'rest')],
    keep: ['Держать форму', 'Вы готовы к этой цели', find(w => w.km)]
  }[g.key];
}
const when = i => i === C.today ? 'сегодня' : i === C.today + 1 ? 'завтра' : i - C.today < 7 ? DF[dow(i)] : `${DN[dow(i)]}, ${dm(i)}`;

// Главный ответ дня: что делать, как, и что предложить вместо плана.
function answer() {
  const T = C.today, R = C.R, w = C.plan(T), run = C.run(T), l = R?.level ?? null, kept = st.quiet.keep === T, free = !st.over[T] && !kept, A = C.auto;
  const facts = x => x.t === 'race' ? [[short(C.set.goal), 'цель']] : x.km ? [[dur(secs(x)), 'время'], [has(x, 'I') ? pc(C.P.I) : has(x, 'T') ? pc(Math.round(C.P.T / 5) * 5) : pc(Math.round(C.P.E / 5) * 5), has(x, 'I') ? 'быстрый км' : 'темп на км']] : [];
  const name = x => x.t === 'q' ? x.name.replace(/(?<=: .*) /g, '\u00a0') : x.t === 'race' ? 'Сегодня старт' : x.t === 'str' ? 'Силовая, 30 минут' : x.km ? `${km(x.km)} ${x.t === 'long' ? has(x, 'G') ? 'с быстрым концом' : 'не спеша' : 'легко'}` : 'Отдых';
  if (run) { const m = K.mark(C.bareKm, C.ran(T), true), d = C.ran(T) - C.bareKm; return { t: C.set.made === T && m !== 'done' ? 'Сегодня уже бегали' : m === 'more' ? `+${km(d)} к плану` : m === 'less' ? `${n1(C.ran(T))} из ${km(C.bareKm)}` : 'Сделано', s: A.k === 'more' && A.day === T ? 'Завтра поэтому легче' : m === 'less' ? 'Ничего страшного, догонять не нужно' : verdict(run, run.laps || (Array.isArray(lapsOf.get(run.id)) ? lapsOf.get(run.id) : null))[0], b: [['act', 'Разбор', run.id]], f: [[km(run.km), 'пробежали'], [pc(run.t / run.km), 'темп на км']] }; }
  if (C.left < 0) return { t: 'Старт позади', s: 'Отдохните и выберите новую цель', b: [['race', 'Новая цель']] };
  if (R?.sick && free) return { t: 'Не бегайте', s: 'Пульс высокий. Похоже на болезнь', p: 'ill', y: 'Отдохну 3 дня' };
  if (l === 0 && w.km && free && w.t !== 'race') return { t: 'Отдых', s: 'Организм не восстановился', p: 'skip', y: 'Отдыхаю' };
  if (l === 1 && ['q', 'long'].includes(w.t) && free) { const n = K.rebuild('light', { today: T, plan: C.plan, race: C.set.race }).o[T]; if (n) return { t: name(n), s: 'Вместо тяжёлой: сил меньше обычного', p: 'light', y: 'Хорошо', f: facts(n) }; }
  const s = A.o[T] && !st.over[T] ? A.k === 'more' ? (T - 1 < (C.set.made || 0) ? `Вчера пробежали ${km(C.ran(T - 1))}, сегодня легче` : `Вчера +${km(A.extra)} к плану, сегодня легче`) : 'Перенесли пропущенную длинную' : reason(T);
  return { t: name(w), s, f: facts(w), auto: !!A.o[T] && !st.over[T], b: w.t === 'race' ? [['split', 'Раскладка']] : w.km ? [['steps', 'Как бежать'], ['change', 'Не могу']] : w.t === 'str' ? [['change', 'Не могу']] : [] };
}
const ALARM = {
  gap: a => [`${a.n} ${pl(a.n, 'день', 'дня', 'дней')} без бега`, ['pre', 'back', 'Вернуться мягко']],
  pulse: () => ['Пульс высокий третий день', ['pre', 'ill', 'Отдохнуть']],
  sleep: () => ['Третью ночь мало сна', null],
  jump: a => [`Нагрузка выросла на ${a.n}%`, ['sheet', 'change', 'Сбавить']]
};
// Находки по данным владельца, для вкладки «Цель».
function finds() {
  const o = [], e = K.sleepEffect(C.runs, C.days, C.hrMax, C.b.rest), t = trend(), f = effic();
  if (e) o.push(['После хорошего сна бежите быстрее', `Когда спите от 7 часов, километр выходит на ${e.sec} ${pl(e.sec, 'секунду', 'секунды', 'секунд')} быстрее при том же пульсе. Сравнили ${e.good + e.bad} ${pl(e.good + e.bad, 'пробежку', 'пробежки', 'пробежек')}.`]);
  if (K.rushing(C.runs, C.plan, C.today, C.B.E[0])) o.push(['Лёгкие пробежки слишком быстрые', `Держите ${about('E')} на километр. Тогда хватит сил на быстрые дни.`]);
  if (f) { const d = Math.round(f.a[0][1] - f.a[f.a.length - 1][1]); if (d > 4) o.push(['Сердцу стало легче', `С ${MF[f.a[0][0]]} вы прибавили ${d} ${pl(d, 'секунду', 'секунды', 'секунд')} на километре при том же пульсе.`]); }
  if (!o.length && t.length > 4 && t[0][1] - t[t.length - 1][1] > 30) o.push(['Вы становитесь быстрее', `За два месяца прогноз улучшился на ${pc(t[0][1] - t[t.length - 1][1])}.`]);
  return o;
}
const MF = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
const hello = () => { const h = new Date().getHours(); return h < 5 ? 'Доброй ночи' : h < 12 ? 'Доброе утро' : h < 18 ? 'Добрый день' : 'Добрый вечер'; };
const title = r => { const w = C.plan(r.day); return isRun(r) ? r.day >= C.set.start && w.km && C.run(r.day) === r ? w.name : esc(r.name || 'Пробежка') : kind(r.type); };

// Пока человек не нажал кнопку, завтрашний день показываем уже с учётом совета: иначе сверху «не бегайте», а ниже «завтра силовая».
const soon = p => { if (C.left < 1) return ''; const w = (p && prep(p).o[C.today + 1]) || C.plan(C.today + 1); return `<p class="soon">Завтра: <b>${low(w.t === 'str' ? 'Силовая' : w.km ? `${w.t === 'race' ? 'старт' : w.name}${/км/.test(w.name) || w.t === 'race' ? '' : ', ' + km(w.km)}` : 'Отдых')}</b></p>`; };

// Цифры с часов на главном экране: то же, что в Garmin, и сразу вывод.
const vit = () => { const L = GROUPS[0][1].map(k => C.M.find(m => m.k === k)).filter(Boolean); return L.length ? `<div class="vit">${L.map(m => `<button data-a="sheet" data-k="met" data-v="${m.k}"><span><small>${m.name}</small><em class="${m.say[1]}">${m.say[0]}</em></span><b>${m.short || m.show}</b></button>`).join('')}</div>` : ''; };
const metRow = m => `<button class="mr" data-a="sheet" data-k="met" data-v="${m.k}"><span><b>${m.name}</b><small>${m.usual || m.garmin}</small></span><span><b>${m.show}</b><em class="${m.say[1]}">${m.say[0]}</em></span></button>`;

const V = {
  body() {
    const no = absent(C.M);
    return `<div class="sec bodyv"><h2 class="tt">Показатели</h2><p class="mutd">Числа те же, что в Garmin. Цветом показано, что они значат для вас.</p>${GROUPS.map(([t, ks]) => { const L = ks.map(k => C.M.find(m => m.k === k)).filter(Boolean); return L.length ? `<h3>${t}${t.startsWith('Из') && C.R?.score ? `: ${C.R.score}` : ''}</h3>${L.map(metRow).join('')}` : ''; }).join('')}${no.length ? `<p class="note">${C.M.length ? `Часы пока не прислали: ${no.join(', ')}.` : 'Часы ещё не прислали данные.'} Откройте Garmin Connect на телефоне и подождите минуту.</p>` : ''}</div>`;
  },
  today() {
    const T = C.today, a = answer(), al = !C.run(T) && !a.p && C.left >= 0 ? K.alarm({ runs: C.runs, days: C.days, today: T, b: C.b, since: C.demo ? T - 60 : C.set.made || C.set.start }) : null, m = al && st.quiet[al.k] !== T && !(C.auto.k === 'more' && al.k === 'jump') ? ALARM[al.k](al) : null, f = C.ck.feel;
    return `<div class="stagebox" style="--img:url(${IMG}${mood()}.jpg)"><div class="top over"><h3>${st.name ? `${hello()}, ${esc(cap(st.name))}` : `${cap(DF[dow(T)])}, ${dm(T)}`}</h3><button class="ico" data-a="sheet" data-k="me" aria-label="Профиль и настройки">${I.me}</button></div>${sun()}</div>
    <div class="card do"><h1>${a.t}</h1>${a.s ? `<p>${a.s}</p>` : ''}${a.f?.length ? `<div class="facts">${a.f.map(x => `<div><b>${x[0]}</b><small>${x[1]}</small></div>`).join('')}</div>` : ''}${a.p ? `<div class="row">${btn('yes', a.y, '', `data-v="${a.p}"`)}${btn('keep', 'По плану', 'q')}</div>` : a.b?.length ? `<div class="row">${a.b.map((x, j) => btn('sheet', x[1], j || x[0] === 'change' ? 'q' : '', `data-k="${x[0]}" data-v="${x[2] || ''}"`)).join('')}</div>` : ''}${a.auto ? '<button class="tiny" data-a="noauto">Вернуть как было в плане</button>' : ''}
    ${!C.demo && !C.own ? `<button class="note" data-a="sheet" data-k="race"><b>К чему готовимся?</b>${I.r}</button>` : ''}
    ${m ? `<div class="note warn"><b>${m[0]}</b>${m[1] ? `<button data-a="${m[1][0]}" data-${m[1][0] === 'sheet' ? 'k' : 'v'}="${m[1][1]}">${m[1][2]}</button>` : `<button data-a="hush" data-v="${al.k}">Понятно</button>`}</div>` : ''}
    ${st.easy ? vit() + soon(a.p) : vit() + (C.run(T) || C.left < 0 ? '' : `<small class="cap">Как самочувствие?</small><div class="feel" role="group" aria-label="Самочувствие">${['Плохо', 'Обычно', 'Отлично'].map((t, j) => chip('feel', [1, 3, 4][j], t, f === [1, 3, 4][j])).join('')}</div>`)}${C.demo && !C.run(T) && C.plan(T).km && !a.p ? `<button class="tiny" data-a="ran">Пример: я пробежал</button>` : ''}</div>`;
  },
  plan() {
    const a = C.set.start + wk * 7, p = C.planKm(wk), f = C.factKm(wk), days = [0, 1, 2, 3, 4, 5, 6].map(d => a + d); if (!days.includes(pick)) pick = days.includes(C.today) ? C.today : days.find(i => hard(C.plan(i))) ?? a;
    const mx = Math.max(12, ...days.map(i => Math.max(C.plan(i).km, C.ran(i)))), i = pick, w = C.plan(i), r = C.run(i), old = i < (C.set.made || 0), k = K.mark(w.km, C.ran(i), i < C.today && !old), h = x => Math.max(14, x / mx * 100);
    const line = { done: `${km(C.ran(i))}, как в плане`, more: `${n1(C.ran(i))} вместо ${km(w.km)}`, less: `${n1(C.ran(i))} из ${km(w.km)}`, extra: `${km(C.ran(i))}, вне плана`, miss: 'Пропущено' }[k] || (w.km ? `${km(w.km)}, ${dur(secs(w))}` : reason(i)), note = wk !== C.W ? '' : C.pln.eased ? 'Бегали меньше, начинаем без рывка' : C.pln.raised ? 'Бегали больше, немного прибавили' : wk % 4 === 3 && wk < C.pln.W - 1 ? 'Неделя полегче' : '';
    return `<div class="sec"><div class="wk"><button class="ico" data-a="wk" data-v="-1" aria-label="Прошлая неделя" ${wk ? '' : 'disabled'}>${I.l}</button><div style="text-align:center"><h2>${wk === C.W ? 'Эта неделя' : wk === C.W + 1 ? 'Следующая' : `${ds(a)} – ${ds(a + 6)}`}</h2><small>${wk > C.W ? km(p) : `${n1(f)} из ${km(p)}`}</small></div><button class="ico" data-a="wk" data-v="1" aria-label="Следующая неделя" ${wk < C.pln.N - 1 ? '' : 'disabled'}>${I.r}</button></div>${note ? `<p class="pill">${note}</p>` : ''}
    <div class="caps">${days.map((i, d) => { const x = C.plan(i), q = C.ran(i), was = i < (C.set.made || 0), m = K.mark(x.km, q, i < C.today && !was), gym = x.t === 'str', gd = gym && (C.on.get(i) || []).some(q => /strength/.test(q.type)); return `<button data-a="pick" data-v="${i}" aria-pressed="${i === pick}" class="${i === C.today ? 'now' : ''}" aria-label="${DF[d]}, ${dd(i)}: ${x.name}${m ? ', ' + { done: 'сделано', more: 'больше плана', less: 'меньше плана', miss: 'пропущено', extra: 'вне плана' }[m] : ''}"><span class="bar1">${x.km || q ? `<b>${n1(q || x.km)}</b><span class="tube" style="height:${h(Math.max(x.km, q))}%">${m === 'miss' ? '<i class="ms"></i>' : q ? `${m === 'less' ? '<i class="ms"></i>' : ''}<i class="dn ${m}" style="height:${q / Math.max(x.km, q) * 100}%">${m === 'done' ? I.ok : ''}</i>${m === 'more' ? `<u style="bottom:${x.km / q * 100}%"></u>` : ''}` : `<i style="height:100%;--k:${COL[x.t]}"></i>`}</span>` : gym ? `<i class="gym ${gd ? 'dn' : ''}">${gd ? I.ok : ''}</i>` : '<i class="zz"></i>'}</span><small>${DN[d]}</small><em>${dd(i)}</em></button>`; }).join('')}</div>
    <div class="dayc"><div><h2>${r && !w.km ? 'Пробежка' : w.name.replace(/(?<=: .*) /g, '\u00a0')}</h2><p class="${k || ''}">${line}</p></div>${r ? btn('sheet', 'Разбор', 'q', `data-k="act" data-v="${r.id}"`) : w.km && i >= C.today ? btn('sheet', 'Как бежать', 'q', `data-k="steps" data-v="${i}"`) : ''}</div></div>
    ${link('change', 'Изменить план')}${st.hist.length ? '<button class="go" data-a="undo"><span><b>Вернуть как было</b></span></button>' : ''}${link('days', 'Дни для бега', st.days.map(d => DN[d]).join(', '))}`;
  },
  goal() {
    const L = C.left, F = focus(), set = C.set, S3 = K.stairs(C.plan, { start: C.today, race: set.race }, C.long), marks = [[km(C.long), 1], ...S3.map(x => [n1(x.km), 0])], v = goalWords(), ok = C.can.state, X = j => 7 + j * (100 - 14) / marks.length, Y = j => 74 - j * 56 / marks.length;
    return `<div class="stagebox goal" style="--img:url(${IMG}peak.jpg)"><div class="top over"><div><h3>${esc(set.name)}</h3></div><button class="ico" data-a="sheet" data-k="race" aria-label="Изменить старт"><svg viewBox="0 0 24 24"><path d="M4 20l4-1L19 8l-3-3L5 16z"/></svg></button></div><div class="scene"><span class="score">${L > 0 ? L : L === 0 ? 'Сегодня' : 'Позади'}</span><span class="word">${L > 0 ? pl(L, 'день', 'дня', 'дней') + ' до старта' : ''}</span></div>
    ${L >= 0 && ok !== 'no' ? `<button class="climb" data-a="sheet" data-k="road" aria-label="Самая длинная пробежка: ${marks.map(m => m[0]).join(', ')}, старт"><svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path d="M${X(0)} ${Y(0)}${marks.map((_, j) => `L${X(j + 1)} ${Y(j + 1)}`).join('')}"/></svg>${marks.map((m, j) => `<i class="${m[1] ? 'on' : j === 1 ? 'nx' : ''}" style="left:${X(j)}%;top:${Y(j)}%"><b>${m[0]}</b></i>`).join('')}<i class="fin" style="left:${X(marks.length)}%;top:${Y(marks.length)}%"><b>старт</b></i></button>` : ''}</div>
    <div class="card do">${L < 0 ? `<h1>Новая цель?</h1>${btn('sheet', 'Выбрать', 'wide', 'data-k="race"')}` : ok === 'no' ? `<h1>Времени мало</h1><p>${canText()}</p>${btn('sheet', 'Изменить старт', 'wide', 'data-k="race"')}` : `<small>Сейчас главное</small><h1>${F[0]}</h1><p>${F[1]}</p>${F[2] !== null ? `<button class="step" data-a="goday" data-v="${F[2]}" style="--k:${COL[C.plan(F[2]).t]}"><u></u><span><b>${C.plan(F[2]).name}</b><small>${cap(when(F[2]))}</small></span>${I.r}</button>` : ''}
    <button class="verd ${v[2]}" data-a="sheet" data-k="aim"><span><small>Прогноз</small><b>${rough(C.proj)}</b></span><span><small>Цель</small><b>${short(set.goal)}</b></span><em>${v[0]}</em></button>`}</div>
    ${link('split', 'День старта')}${link('more', 'Ещё')}`;
  },
  coach() {
    const m = st.talk, w = C.plan(C.today), hi = 'Знаю ваш сон, пульс, план и цель. Спросите или выберите вопрос внизу.', q = [w.km ? 'Почему сегодня это?' : 'Почему отдых?', `Успею за ${short(C.set.goal)}?`, 'Я устал', 'Уезжаю на три дня', 'Болит колено', 'Что есть перед стартом?', 'Какой темп держать?', 'Как размяться?', 'На улице мороз'];
    if (!PREVIEW && ai === null) aiOn().then(on => { if (on && tab === 'coach' && !asking) draw(); });
    return `<div class="chat"><div class="log"><h2 class="tt">Тренер</h2>${[{ t: hi, ai: ai ? (st.ai === 1 ? ['Отвечает ИИ. Ваш вопрос и сводка показателей без имени уходят в сервис Groq, США.', ['0', 'Отвечать без ИИ']] : [st.ai === 0 ? 'Сейчас отвечаю без ИИ, по готовым правилам.' : 'Могу отвечать умнее, с помощью ИИ. Тогда ваш вопрос и сводка показателей без имени будут уходить в сервис Groq, США.', ['1', 'Включить ИИ'], ...(st.ai === 0 ? [] : [['0', 'Не нужно']])]) : 0 }, ...m].map(x => `<div class="msg ${x.me ? 'me' : ''}">${esc(x.t)}${x.ai ? `<p class="aiq">${x.ai[0]}</p>${x.ai.slice(1).map(b => btn('useai', b[1], b[0] === '1' ? '' : 'q', `data-v="${b[0]}"`)).join('')}` : ''}${x.act ? `<br>${btn('act', esc(x.act.label), '', `data-v='${esc(JSON.stringify(x.act))}'`)}` : ''}${x.rule ? '<small class="rule">Без ИИ, по данным</small>' : ''}</div>`).join('')}${asking ? '<div class="msg dots" aria-label="Тренер думает"><i></i><i></i><i></i></div>' : ''}</div><div class="ask">${m.length < 2 || m[m.length - 1].no ? `<div class="chips">${q.map(t => `<button data-a="say" data-v="${esc(t)}">${t}</button>`).join('')}</div>` : ''}<form id="qf"><input type="text" id="qi" maxlength="500" aria-label="Вопрос тренеру" placeholder="Ваш вопрос" autocomplete="off" enterkeyhint="send"><button class="btn send" aria-label="Отправить" ${asking ? 'disabled' : ''}><svg viewBox="0 0 24 24"><path d="M12 20V5M5 12l7-7 7 7"/></svg></button></form></div></div>`;
  }
};
const trend = () => { const o = []; for (let j = 9; j >= 0; j--) { const v = K.fitness(C.runs, C.today - 7 * j, C.hrMax, C.b.rest); if (v) o.push([C.today - 7 * j, K.raceTime(v, K.exact(C.set.dist))]); } return o; };
const effic = () => { if (!C.hrMax) return null; const h = Math.round((C.b.rest + .67 * (C.hrMax - C.b.rest)) / 5) * 5, m = new Map(); for (const r of C.runs) if (isRun(r) && r.km >= 3 && r.t && r.h && Math.abs(r.h - h) <= 7 && r.day > C.today - 185) { const k = toIso(r.day).slice(0, 7); (m.get(k) || m.set(k, []).get(k)).push(r.t / r.km); } const a = [...m].sort((x, y) => x[0] < y[0] ? -1 : 1).filter(x => x[1].length > 1).map(x => [+x[0].slice(5) - 1, K.median(x[1])]); return a.length > 2 ? { h, a } : null; };
const gapT = d => d < 45 ? `${Math.max(5, Math.round(d / 5) * 5)} секунд` : d < 90 ? 'около минуты' : `${Math.round(d / 60)} мин`;
function goalWords() { const d = C.proj - C.set.goal, tol = C.set.goal * .006; return !C.vd ? ['Мало данных', '', 'm'] : C.can.state === 'no' ? ['Времени на подготовку мало', '', 'b'] : d <= -C.set.goal * .03 ? ['Можно смелее', '', 'g'] : d <= tol ? ['Успеваете', '', 'g'] : d <= C.set.goal * .025 ? ['Почти', '', 'm'] : ['Слишком смело', '', 'b']; }
const canText = (c = C.can, set = C.set, reach = C.pln.reach) => c.state === 'ok' ? '' : c.state === 'tight' ? `Успеете дойти до ${n1(reach)} км в самой длинной пробежке, лучше бы ${K.need(set.dist).long}. Пробежите, но финиш будет тяжёлым.` : `К этой дате безопасно дойти можно только до ${n1(reach)} км в самой длинной пробежке, а нужно около ${K.need(set.dist).long}. ${c.race ? `Спокойно успеете к ${dm(c.race)} ${D(c.race).getUTCFullYear()}.` : 'Возьмите сначала дистанцию короче.'}`;
const splits = () => K.splits(C.set.dist, C.set.goal, st.careful).map(x => `<div class="key"><span>${x.end ? 'Финиш' : x.km + ' км'}<br><small>темп ${pc(x.pace)}</small></span><b class="num" style="font-size:25px">${tm(x.time)}</b></div>`).join('');
const shoes = () => (st.shoes || (C.demo ? [{ id: 1, name: 'Для лёгкого бега', from: 540, lim: 700, use: 'easy', since: C.set.start }, { id: 2, name: 'Для скорости', from: 150, lim: 500, use: 'fast', since: C.set.start }] : [])).map(s => ({ ...s, km: s.from + C.runs.filter(r => isRun(r) && r.day >= s.since).filter(r => { const q = r.day >= C.set.start && ['q', 'race'].includes(C.plan(r.day).t); return s.use === 'all' || (s.use === 'fast') === q; }).reduce((a, r) => a + r.km, 0) }));



/* ИИ-тренер. Если ИИ недоступен, отвечаем по правилам приложения и честно об этом говорим */
function facts() {
  const T = C.today, F = focus(), R = C.R, d = C.day || {}, w = i => { const x = C.plan(i); return `${toIso(i)} ${DN[dow(i)]}: ${x.name}${x.km ? `, ${n1(x.km)} км` : ''}`; };
  return { сегодня: `${toIso(T)}, ${DF[dow(T)]}`, цель: { старт: C.set.name, дистанция: K.distName(C.set.dist), дата: toIso(C.set.race), дней_осталось: C.left, время_цель: tm(C.set.goal), темп_цели_на_км: pc(C.set.goal / K.exact(C.set.dist)) }, прогноз: C.vd ? { если_бы_сегодня_примерно: rough(C.form), к_старту_по_плану_примерно: rough(C.proj), вывод: goalWords()[0] } : 'пока неизвестен, мало пробежек с пульсом', хватает_ли_времени: C.can.state === 'ok' ? 'да' : canText(), 'главное сейчас': { что: F[0], почему: F[1] }, силы_сегодня: R?.score ? { балл_из_100: R.score, сон: d.sl && hm(d.sl), пульс_утром: d.rhr, обычный_пульс: C.b.rhr && Math.round(C.b.rhr), HRV: d.hrv, обычный_HRV: C.b.hrv && Math.round(C.b.hrv), Body_Battery: d.bb, похоже_на_болезнь: !!R.sick } : 'часы ещё не передали', показатели_часов: C.M.map(m => `${m.name}: ${m.show}${m.unit ? ' ' + m.unit : ''}${m.usual ? `, ${m.usual}` : ''}. ${m.say[0]}`), самочувствие_со_слов: ['', 'плохо', '', 'обычно', 'отлично'][C.ck.feel || 0] || undefined, совет_приложения_на_сегодня: answer().t, сегодня_уже_бегал: !!C.run(T), план_и_факт_за_неделю: Array.from({ length: 7 }, (_, j) => T - 7 + j).filter(i => C.plan(i).km || C.ran(i)).map(i => `${DN[dow(i)]} ${dd(i)}: план ${n1(C.plan(i).km)}, факт ${n1(C.ran(i))} км`), что_подстроили: C.auto.k === 'more' ? 'пробежал больше плана, следующий день сделали легче' : C.auto.k === 'long' ? 'перенесли пропущенную длинную' : C.pln.eased ? 'бегал меньше плана, недели пересчитаны от реального объёма' : C.pln.raised ? 'бегал больше плана, немного прибавили' : undefined, план: Array.from({ length: 10 }, (_, j) => w(T + j)), самая_длинная_пробежка_в_плане: n1(C.pln.reach) + ' км', последние_пробежки: C.runs.filter(isRun).filter(r => r.day <= T).slice(0, 7).map(r => `${toIso(r.day)}: ${n1(r.km)} км, темп ${pc(r.t / r.km)}${r.h ? ', пульс ' + r.h : ''}`), км_в_неделю_в_среднем: n1(C.weekKm), самая_длинная_за_6_недель: n1(C.long) + ' км', темпы: { легко: about('E'), долго_быстро: about('T'), быстрый_километр: pc(C.P.I) }, находки: finds().map(x => x.join(': ')) };
}
let ai = null; const aiOn = async () => ai ??= (await api('/api/ai', {}).catch(() => ({}))).on ?? null;
let brain; // просмотр макета: Claude смотрящего. Установленное приложение: наш сервер.
async function askAI(talk, tip) {
  const F = { ...facts(), 'проверенная подсказка': tip };
  if (!PREVIEW) { if (st.ai !== 1 || !await aiOn()) throw new Error('off'); return tidy2(await api('/api/ask', { facts: F, talk })); } // без ИИ ничего никуда не отправляем
  brain ??= window.claude?.use ? await Promise.race([window.claude.use('sample'), new Promise(r => setTimeout(r, 20000, null))]) : null; if (!brain) { brain = undefined; throw new Error('off'); }
  return tidy(await brain.json(prompt(F, talk), { cache: false }));
}
const tidy2 = o => ({ t: String(o.t || ''), act: o.act });
async function say(q) {
  if (asking || !q) return; st.talk.push({ me: 1, t: q }); st.talk = st.talk.slice(-24); asking = true; go('coach'); let a;
  if (risk(q)) a = { ...byRules(q), rule: 1 }; // про боль и болезнь отвечаем проверенным текстом
  else try { a = await askAI(st.talk.slice(-10).map(m => ({ me: m.me, t: m.t })), byRules(q).t); a.act ||= byRules(q).act; } catch (e) { a = { ...byRules(q), rule: 1 }; if (e?.code === 'ask_limit') a.t = 'На сегодня бесплатные ответы ИИ закончились, завтра будут снова. ' + a.t; else if (/rate|limit|busy/.test(e?.code || '')) a.t = 'ИИ просит подождать минуту. Пока отвечу по данным. ' + a.t; }
  asking = false; st.talk.push(a); save(); if (tab === 'coach') draw();
}
function byRules(q) {
  const T = C.today, w = C.plan(T), r = C.run(T), a = answer(), tx = w => w.t === 'str' ? 'силовая' : w.km ? `${low(w.name)}${/км/.test(w.name) ? '' : `, ${km(w.km)}`}` : 'отдых', past = C.runs.filter(r => isRun(r) && r.day <= T), last = past[0], tr = trend(), up = tr.length > 4 ? tr[0][1] - tr[tr.length - 1][1] : 0, mon = C.set.start + clamp(C.W, 0, C.pln.N - 1) * 7;
  return reply(q, { M: C.M, why: whyText(), score: C.R?.score, today: { km: w.km, done: !!r, text: r ? `уже пробежали ${km(C.ran(T))}, дальше отдых` : low(a.t), reason: r || a.p ? a.s || '' : reason(T) }, gap: last ? T - last.day : 0, goal: C.set.goal, goalText: short(C.set.goal), goalPace: pc(C.set.goal / K.exact(C.set.dist)), distName: { 5: '5 км', 10: '10 км', 21.1: 'полумарафон', 42.2: 'марафон' }[C.set.dist], form: rough(C.form), proj: rough(C.proj), verdict: goalWords()[0], focus: `${low(focus()[0])}: ${low(focus()[1])}.`, trend: up > 30 ? `За последние недели стали быстрее на ${gapT(up)}.` : up < -30 ? 'За последние недели форма немного просела, это поправимо.' : 'За последние недели форма держится.', pace: { E: pc(Math.round(C.P.E / 5) * 5), T: pc(C.P.T), I: pc(C.P.I) }, hrE: C.hrMax ? Math.round(C.b.rest + .73 * (C.hrMax - C.b.rest)) : 0, shoes: shoes(), sleepTip: '', tomorrow: tx(C.plan(T + 1)), week: [0, 1, 2, 3, 4, 5, 6].filter(d => C.plan(mon + d).km).map(d => `${DN[d]} ${n1(C.plan(mon + d).km)}`).join(', ') + ' км', weekDone: `${n1(C.factKm(clamp(C.W, 0, C.pln.N - 1)))} из ${km(C.planKm(clamp(C.W, 0, C.pln.N - 1)))}`, last: last && `${dm(last.day)}: ${km(last.km)} за ${tm(last.t)}, темп ${pc(last.t / last.km)}. ${last.day >= C.set.start ? verdict(last, Array.isArray(last.laps) ? last.laps : null)[0] + '.' : ''}`, left: C.left, leftText: `${C.left} ${pl(C.left, 'день', 'дня', 'дней')}, ${dm(C.set.race)}`, long: km(C.long), need: K.need(C.set.dist).long });
}
const whyText = () => { const R = C.R, d = C.day || {}, b = C.b, o = []; if (!R?.score) return 'Часы ещё не передали данные за ночь.'; if (d.sl) o.push(d.sl < 360 ? `вы спали всего ${hm(d.sl)}` : d.sl < 420 ? `вы спали ${hm(d.sl)}, это маловато` : `вы хорошо спали, ${hm(d.sl)}`); if (d.rhr && b.rhr) o.push(d.rhr >= b.rhr + 4 ? 'пульс утром выше обычного' : 'пульс утром обычный'); if (C.ck.feel === 1) o.push('вы сказали, что чувствуете себя плохо'); return cap(o.join(', ')) + '.'; };

/* Картинка с итогом недели */
async function weekCard() {
  await Promise.all([300, 500].map(w => document.fonts?.load(`${w} 60px Geologica`, 'Аа1'))).catch(() => {}); const c = document.createElement('canvas'), x = c.getContext('2d'), w0 = clamp(C.W, 0, C.pln.N - 1), w = w0 && !C.factKm(w0) ? w0 - 1 : w0, a = C.set.start + w * 7, f = C.factKm(w), p = C.planKm(w), R = C.runs.filter(r => isRun(r) && r.day >= a && r.day <= a + 6), F = (s, y, z, X = 90, al = 'left', col = '#fff', w = 500) => { x.font = `${w} ${z}px Geologica,sans-serif`; x.textAlign = al; x.fillStyle = col; x.fillText(s, X, y); };
  c.width = 1080; c.height = 1350; const im = new Image(); im.src = IMG + 'peak.jpg'; try { await im.decode(); const k = 1350 / im.height; x.drawImage(im, (1080 - im.width * k) / 2, 0, im.width * k, 1350); } catch { x.fillStyle = '#1a4a8f'; x.fillRect(0, 0, 1080, 1350); }
  const gr = x.createLinearGradient(0, 0, 0, 1350); gr.addColorStop(0, 'rgba(6,18,48,.35)'); gr.addColorStop(.5, 'rgba(6,18,48,.05)'); gr.addColorStop(1, 'rgba(6,14,34,.82)'); x.fillStyle = gr; x.fillRect(0, 0, 1080, 1350);
  F(`${ds(a)} – ${ds(a + 6)}`, 140, 42); F(n1(f), 480, 300, 540, 'center', '#fff', 300); F(`км за неделю`, 560, 46, 540, 'center');
  const t = R.reduce((s, q) => s + q.t, 0); [[cap(pl(R.length, 'пробежка', 'пробежки', 'пробежек')), String(R.length)], ['Время', t ? dur(t) : '0 мин'], ['Средний темп', f && t ? pc(t / f) : '–']].forEach((q, j) => { const X = [90, 540, 990][j], al = ['left', 'center', 'right'][j]; F(q[1], 1060, 62, X, al); F(q[0], 1110, 32, X, al, '#d5e2f7'); });
  F(C.left > 0 ? `До старта ${C.left} ${pl(C.left, 'день', 'дня', 'дней')}` : 'Мой штаб', 1230, 40); F(`${K.distName(C.set.dist)}, цель ${tm(C.set.goal)}`, 1282, 32, 90, 'left', '#d5e2f7');
  return new Promise(ok => c.toBlob(ok, 'image/png'));
}
let card = null, cardUrl = '';
async function makeCard() { card = await weekCard(); if (cardUrl) URL.revokeObjectURL(cardUrl); cardUrl = URL.createObjectURL(card); const i = $('#cardimg'); if (i) { i.src = cardUrl; i.hidden = false; } }

/* Разбор пробежки */
function verdict(r, laps) {
  const w = r.day >= C.set.start ? C.plan(r.day) : K.rest(), p = r.t / r.km, B = C.B;
  if (w.t === 'race') return ['Старт позади', `Результат ${tm(r.t)} при цели ${tm(C.set.goal)}.`];
  if (w.t === 'q') { const I = w.seg.some(s => s.k === 'I'), b = I ? B.I : B.T, f = (laps || []).filter(l => l.km >= .3 && l.p <= B.T[1] + 8); if (!laps) return ['Тренировка сделана', 'Загружаю отрезки, чтобы оценить темп.']; if (!f.length) return ['Быстрой части не видно', 'Если она была, нажимайте на часах кнопку круга в начале и конце отрезка.']; const a = f.reduce((x, l) => x + l.p * l.km, 0) / f.reduce((x, l) => x + l.km, 0), s = Math.max(...f.map(l => l.p)) - Math.min(...f.map(l => l.p)), t = `Быстрая часть: в среднем ${pc(a)} на километр, хотели ${pc((b[0] + b[1]) / 2)}.${s >= 15 ? ' В следующий раз начните чуть спокойнее, чтобы хватило до конца.' : ''}`; return [a > b[1] + 6 ? 'Чуть медленнее плана' : a < b[0] - 6 ? 'Быстрее плана' : s < 15 ? 'Отлично, ровно и по делу' : 'Хорошо, но неровно', t]; }
  if (w.km && p < B.E[0] - 4) return ['Быстрее, чем нужно', 'Лёгкий бег должен быть лёгким. Иначе не хватит сил на быстрые дни.'];
  if (w.km) return ['Так и надо', 'Спокойный темп, как и хотели. Такие пробежки строят выносливость.'];
  return ['Пробежка засчитана', 'В плане её не было, но в прогнозе она учтена.'];
}
const report = () => { const w = clamp(C.W, 0, C.pln.N - 1), a = C.set.start + w * 7, d = C.day || {}, L = C.runs.filter(r => r.day >= a && r.day <= a + 6).sort((x, y) => x.day - y.day); return [`Неделя ${ds(a)} – ${ds(a + 6)}`, `Пробежал ${n1(C.factKm(w))} из ${n1(C.planKm(w))} км`, ...L.map(r => `${DN[dow(r.day)]}: ${isRun(r) ? (C.plan(r.day).km ? C.plan(r.day).name : 'Бег') + `, ${n1(r.km)} км, темп ${pc(r.t / r.km)}` : kind(r.type) + ', ' + dur(r.t)}${r.h ? ', пульс ' + r.h : ''}`), [d.sl && 'Сон ' + hm(d.sl), d.rhr && 'пульс покоя ' + d.rhr, d.hrv && 'HRV ' + d.hrv].filter(Boolean).join(', '), C.R?.score && `Готовность ${C.R.score} из 100`, C.ck.feel && 'Самочувствие: ' + ['', 'плохо', '', 'обычно', 'отлично'][C.ck.feel], C.vd && `Прогноз (${K.distName(C.set.dist).toLowerCase()}) ${tm(C.form)}, цель ${tm(C.set.goal)}`].filter(Boolean).join('\n'); };


/* Окна снизу */
const PREVIEW = document.documentElement.dataset.preview === '1';
const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1), installed = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches, needIcon = ios && !installed && !PREVIEW;
const hd = t => `<div class="sh"><h2>${t}</h2><button class="x" data-a="close" aria-label="Закрыть">${I.x}</button></div>`, back = (k, t = 'Назад') => btn('sheet', t, 'q wide', `data-k="${k}"`);
const desk = !PREVIEW && matchMedia('(min-width:700px) and (pointer:fine)').matches;
const how = '<ol class="steps bigs"><li><span>Нажмите «Поделиться», квадрат со стрелкой вверх. Если его не видно, сначала «•••» внизу</span></li><li><span>Листайте вниз и нажмите «На экран „Домой“», потом «Добавить»</span></li><li><span>Закройте Safari и нажмите новую иконку</span></li></ol>';
const nameField = () => `<label class="f">Как к вам обращаться<input type="text" id="nm" maxlength="24" value="${esc(st.name)}" placeholder="Имя" autocomplete="off"></label>`;
let pair = null; // код для телефона: { code } или { err }
const GURL = 'https://connect.garmin.com/app/settings/personalApiToken';
const DIST = [5, 10, 21.1, 42.2], kmOf = s => { const v = Math.round(parseFloat(String(s ?? '').replace(',', '.')) * 10) / 10; return Math.abs(v - 42.2) < .3 ? 42.2 : Math.abs(v - 21.1) <= .1 ? 21.1 : v; }, badKm = 'Напишите от 3 до 42 км.';
const distBox = (id, v) => `<label class="f">Сколько километров<input type="text" id="${id}" inputmode="decimal" maxlength="5" value="${v ? String(v).replace('.', ',') : ''}" placeholder="Например, 15" autocomplete="off"></label>`;
const raceKm = () => $('#rk').value === 'own' ? kmOf($('#rkm').value) : +$('#rk').value;
const S = {
  hi() {
    const w = st.wish || { dist: 21.1, race: monday(C.today) + 16 * 7 + 6 }, k = st.hi, page = (t, sub, body, ok, more) => `<div class="intro"><div class="intop">${k ? `<button data-a="hi" data-v="${k - 1}" aria-label="Назад">${I.l}</button>` : '<span></span>'}<span class="pips" aria-label="Шаг ${k + 1} из 4">${[0, 1, 2, 3].map(j => `<i class="${j <= k ? 'on' : ''}"></i>`).join('')}</span><span></span></div><div class="inbox"><h1>${t}</h1>${sub ? `<p>${sub}</p>` : ''}${body}${ok}${more || ''}</div></div>`, next = (v, t = 'Дальше') => btn('hi', t, 'wide', `data-v="${v}"`), tiny = (v, t) => `<button class="tiny" data-a="hi" data-v="${v}">${t}</button>`;
    if (k === 0 && needIcon) return page('Поставьте иконку', 'Дальше всё делаем в самом приложении.', how, '', tiny(1, 'Просто посмотреть'));
    if (k === 0) return page('Мой штаб', 'Каждое утро: сколько у вас сил и что делать.', `<label class="f">Как вас зовут?<input type="text" id="nm" maxlength="24" value="${esc(st.name)}" placeholder="Имя" autocomplete="off"></label>`, next(1, 'Начать'), PREVIEW ? '' : '<button class="tiny" data-a="sheet" data-k="copy">У меня есть копия</button>');
    if (k === 1) return page('К чему готовитесь?', '', `<div class="chips four">${DIST.map(d => chip('hid', d, ({ 21.1: '21 км', 42.2: '42 км' })[d] || d + ' км', w.dist === d && !w.own)).join('')}${chip('hid', 'own', 'Другая дистанция', !!w.own)}</div>${w.own ? distBox('hk', w.dist) : ''}<label class="f">Дата старта<input type="date" id="hd" value="${toIso(w.race)}" min="${toIso(C.today + 14)}" max="${toIso(C.today + 300)}"></label><p class="err" id="herr" hidden>Нужно от двух недель до десяти месяцев.</p>`, next(2), tiny('skip', 'Пока не знаю'));
    if (k === 2) return page('Когда удобно бегать?', 'От трёх до шести дней.', `<div class="chips seven">${DN.map((n, d) => chip('wday', d, n, st.days.includes(d))).join('')}</div><p class="err" id="derr" hidden></p>`, next(3));
    return page(PREVIEW ? 'Всё готово' : 'Подключим часы?', PREVIEW ? 'Покажу на примере, как всё устроено.' : 'Нужны Garmin. Это один раз, минуты на три.', '', PREVIEW ? next('tour', 'Показать') : btn('sheet', 'Подключить Garmin', 'wide', 'data-k="garmin"'), PREVIEW ? '' : tiny('tour', 'Сначала посмотрю на примере'));
  },
  phone: () => pair?.done ? hd('Телефон подключён') + `<p class="lead">${desk ? 'Дальше всё на телефоне. Ключ и данные с этого компьютера удалены.' : 'Всё перешло на новый телефон. Здесь тоже продолжит работать, пока не отключите часы.'}</p>${btn('close', 'Готово', 'wide')}` : hd('Теперь телефон') + `<p class="lead">Откройте приложение с иконки на телефоне. Нажмите «Подключить Garmin», потом «Есть код» и введите:</p>${pair?.err ? `<p class="err">${pair.err}</p>${btn('pair', 'Показать новый код', 'wide')}` : pair ? `<p class="code">${show(pair.code)}</p>` : '<div class="msg dots"><i></i><i></i><i></i></div>'}<p class="s">Код живёт 15 минут. Не закрывайте это окно, пока телефон не подключится, и никому код не пересылайте.</p>`,
  code: () => hd('Код с другого устройства') + `<label class="f">12 знаков с экрана компьютера или старого телефона<input type="text" id="cd" class="codein" maxlength="16" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="XXXX XXXX XXXX"></label><p class="err" id="gerr" hidden></p>${btn('bycode', 'Подключить', 'wide')}${back('garmin')}`,
  install: () => hd('Иконка на айфоне') + how + '<p class="s" style="margin-top:12px">Часы подключайте уже из приложения с иконки: у него своя память, отдельная от Safari.</p>',
  me: () => hd('Профиль') + nameField() + `<h3 style="margin-top:24px">Часы Garmin</h3>${C.demo ? `<p class="s">Не подключены, поэтому данные пока для примера.</p>${btn('sheet', 'Подключить часы', 'wide', 'data-k="garmin"')}` : `<p class="s">${live ? `Подключены, обновлено ${ago(live.at)}.` : 'Данные ещё не загружены.'}${C.miss.length ? ' Часть данных Garmin сейчас не отдал.' : ''}</p>${fail ? `<p class="err">${fail}</p>` : ''}<div class="row">${fail === ERR.bad_key || fail === ERR.no_key ? btn('sheet', 'Вставить новый ключ', '', 'data-k="garmin"') : btn('refresh', busy ? 'Обновляю' : 'Обновить', '', busy ? 'disabled' : '')}${btn('sheet', 'Отключить', 'q', 'data-k="off"')}</div>`}
    ${C.demo ? `<h3 style="margin-top:24px">Посмотреть другое утро</h3><div class="chips">${Object.entries(SC).map(([k, s]) => chip('sc', k, s.n, st.sc === k)).join('')}</div>` : ''}${needIcon ? btn('sheet', 'Поставить иконку на айфон', 'q wide', 'data-k="install"') : ''}
    <h3 style="margin-top:24px">Вид</h3><div class="chips">${chip('easy', 1, 'Крупный', st.easy)}${chip('easy', 0, 'Полный', !st.easy)}</div>${desk && !C.demo ? btn('pair', 'Перенести на телефон', 'q wide') : ''}
    ${PREVIEW ? '' : `<h3 style="margin-top:24px">Помощь</h3>${link('remind', 'Напоминать по утрам').replace('class="go"', 'class="go in"')}${link('copy', 'Копия и другой телефон').replace('class="go"', 'class="go in"')}${C.demo ? '' : link('diag', 'Проверить связь с часами').replace('class="go"', 'class="go in"')}`}
    ${btn('tour', 'Как пользоваться', 'q wide')}
    <p class="s" style="margin-top:22px">План и настройки хранятся только на этом телефоне. Приложение не ставит диагнозов.</p>`,
  garmin: () => hd('Подключить часы') + (PREVIEW ? '<p>В просмотре часы не подключаются. В самом приложении это три нажатия: открыть Garmin, скопировать ключ, вставить.</p>' : `<ol class="steps bigs"><li><span>Откройте Garmin и войдите<a class="btn wide" href="${GURL}" target="_blank" rel="noopener">Открыть Garmin</a></span></li><li><span>Там нажмите <b>Create Key</b>, выберите <b>1 year</b>, нажмите <b>Create</b> и скопируйте ключ</span></li><li><span>Вернитесь сюда${btn('paste', 'Вставить ключ', 'wide')}</span></li></ol><div id="gbox" hidden><label class="f">Нажмите на поле и выберите «Вставить»<input type="password" id="gk" autocomplete="off" autocapitalize="off" spellcheck="false"></label>${btn('connect', 'Подключить', 'wide')}</div><p class="err" id="gerr" hidden></p>${desk ? '' : '<button class="tiny" data-a="sheet" data-k="code">Есть код</button>'}<p class="s" style="margin-top:14px">Ключ даёт только чтение. Он хранится на этом устройстве и уходит только в Garmin, наш сервер его не видит. Отозвать ключ можно на сайте Garmin.</p>`),
  remind: () => hd('Напоминать по утрам?') + `<p class="lead">Айфон сам напомнит каждое утро заглянуть в «Мой штаб».</p><label class="f">Во сколько<input type="time" id="rt" value="${st.remind || '07:30'}"></label><a class="btn wide" id="rl" data-a="ics" href="${ics(st.remind || '07:30')}" target="_blank" rel="noopener">Добавить в Календарь</a><p class="s" style="margin-top:12px">Откроется Календарь, нажмите «Добавить». Интернет для напоминания не нужен. Убрать его можно там же: откройте событие, «Удалить», «Все будущие».</p>${st.asked ? '' : btn('noremind', 'Не нужно', 'q wide')}`,
  copy: () => hd('Копия и другой телефон') + `<h3>На случай, если пропадёт иконка</h3><p class="s">Сохраните файл в «Файлы». В нём старт, план и кроссовки. Ключа Garmin там нет, часы подключите заново.</p><div class="row">${btn('save', 'Сохранить копию')}${btn('load', 'Вернуть из копии', 'q')}</div><input type="file" id="bf" hidden><p class="err" id="berr" hidden></p>${C.demo ? '' : `<h3 style="margin-top:26px">Новый телефон</h3><p class="s">Поставьте на нём иконку и введите код с этого экрана. Перейдёт всё, вместе с часами.</p>${btn('pair', 'Показать код', 'q wide')}`}`,
  diag: () => { const D = diag(); return hd('Связь с часами') + `<p class="lead">${D.ok ? 'Всё нужное приходит.' : live ? 'Часть данных не пришла.' : 'Данных пока нет.'}</p>${D.rows.map(r => `<div class="key"><span>${r[0]}<br><small>${r[2]}</small></span><b class="${r[1] ? 'yes' : 'no'}">${r[1] ? 'Есть' : 'Нет'}</b></div>`).join('')}${D.ok ? '' : '<p class="s" style="margin-top:12px">Откройте Garmin Connect, дождитесь синхронизации и обновите. Старые модели часов не считают HRV и Body Battery, это нормально.</p>'}<div class="row">${btn('refresh', busy ? 'Обновляю' : 'Обновить', '', busy ? 'disabled' : '')}${btn('diagcopy', 'Скопировать отчёт', 'q')}</div><p class="s" style="margin-top:12px">В отчёте только то, какие данные пришли. Самих цифр и ключа в нём нет, его можно отправить тому, кто помогает.</p><pre id="dt" hidden></pre>`; },
  off: () => hd('Отключить часы?') + `<p>Ключ и загруженные данные удалятся с этого устройства.</p><div class="row">${btn('off', 'Отключить', 'h')}${btn('sheet', 'Назад', 'q', 'data-k="me"')}</div>`,
  why() { const L = GROUPS[0][1].map(k => C.M.find(m => m.k === k)).filter(Boolean); return hd(C.R?.score ? `Почему ${C.R.score}` : 'Ждём данные') + `<p>${whyText()}${C.R?.score ? '' : ' Откройте Garmin Connect на телефоне, и они придут.'}</p><div style="margin-top:12px">${L.map(metRow).join('')}</div>${btn('tab', 'Все показатели', 'q wide', 'data-v="body"')}`; },
  met(k) {
    const m = C.M.find(x => x.k === k); if (!m) return hd('Показатель') + '<p>Часы не прислали эти данные.</p>'; const t = m.phases?.reduce((a, x) => a + x, 0);
    return hd(m.name) + `<div class="mval"><b>${m.show}</b>${m.unit ? `<span>${m.unit}</span>` : ''}<em class="${m.say[1]}">${m.say[0]}</em></div>${m.usual ? `<p class="s">${cap(m.usual)}</p>` : ''}<p class="lead">${m.todo}</p>${m.pull ? `<p class="s">${m.pull}</p>` : ''}
    ${m.phases ? `<div class="phs" aria-hidden="true">${m.phases.map((x, j) => `<i class="p${j}" style="width:${x / t * 100}%"></i>`).join('')}</div>` : ''}${m.extra?.length ? `<div class="mx">${m.extra.map((x, j) => `<div class="key"><span>${m.phases && j > 0 ? `<i class="dot p${j - 1}"></i>` : ''}${x[0]}</span><b>${x[1]}</b></div>`).join('')}</div>` : ''}
    ${m.data?.length > 2 ? `<svg class="ch" id="c-met" data-v="${m.k}" role="img" aria-label="${m.name}, как менялось"></svg>` : ''}<h3 style="margin-top:18px">Что это</h3><p>${m.what}</p><p class="s" style="margin-top:10px">В Garmin Connect: ${m.garmin}</p>`;
  },
  steps(v) { const w = C.plan(v ? +v : C.today), I_ = w.seg.filter(s => s.k === 'I').length, q = has(w, 'I') || has(w, 'T'), T_ = w.seg.find(s => s.k === 'T'), G_ = w.seg.find(s => s.k === 'G'); const L = G_ ? [`${km(w.seg[0].km)} спокойно, ${about('E')} на километр`, `Последние ${km(G_.km)} в темпе старта, ${about('G')} на километр`, 'Остановитесь раньше, если сбивается дыхание'] : !q ? [`Бегите ${km(w.km)} спокойно, ${about('E')} на километр`, 'Проверка: можете говорить целыми фразами', ...(C.hrMax ? [`Если смотрите на пульс, держите его до ${Math.round(C.b.rest + .73 * (C.hrMax - C.b.rest))}`] : [])] : [`Разминка: ${km(w.seg[0].km)} легко`, ...(I_ ? [`Километр быстро, за ${pc(C.P.I)}`, '400 метров трусцой', `Повторите ещё ${I_ - 1} ${pl(I_ - 1, 'раз', 'раза', 'раз')}`] : [`${km(T_.km)} быстро и ровно, ${about('T')} на километр`]), `Заминка: ${km(w.seg[w.seg.length - 1].km)} легко`]; return hd(w.name) + `<ol class="steps bigs">${L.map(x => `<li><span>${x}</span></li>`).join('')}</ol><p class="s" style="margin-top:12px">Всего ${km(w.km)}, около ${dur(secs(w))}. ${q ? 'Если темп не держится, закончите лёгким бегом. Это нормально.' : w.note}</p>`; },
  change: () => hd('Что случилось?') + [['pre', 'light', 'Хочу полегче'], ['pre', 'short', 'Есть только полчаса'], ['pre', 'move', 'Лучше завтра'], ['pre', 'skip', 'Сегодня не побегу'], ['sheet', 'trip', 'Уезжаю или занят несколько дней'], ['pre', 'ill', 'Заболел'], ['sheet', 'pain', 'Что-то болит']].slice(C.run(C.today) || !C.plan(C.today).km ? 4 : 0).map(x => `<button class="go in" data-a="${x[0]}" data-${x[0] === 'sheet' ? 'k' : 'v'}="${x[1]}"><span><b>${x[2]}</b></span>${I.r}</button>`).join(''),
  trip: () => hd('Какие дни заняты?') + `<div class="chips">${Array.from({ length: 10 }, (_, j) => C.today + j).map(i => chip('tripd', i, DN[dow(i)] + ' ' + dd(i), st.trip.includes(i))).join('')}</div>${btn('pre', 'Показать новый план', 'wide', `data-v="trip" ${st.trip.some(i => i >= C.today) ? '' : 'disabled'}`)}`,
  pain: () => hd('Где болит?') + `<div class="chips">${['Колено', 'Голень', 'Ахилл', 'Стопа', 'Бедро', 'Спина'].map(z => chip('zone', z, z, st.zone === z)).join('')}</div><h3 style="margin-top:20px">Насколько сильно?</h3><div class="chips">${['Терпимо, ходить не мешает', 'Больно ходить или есть отёк'].map((z, j) => chip('painl', j + 1, z, st.pain === j + 1)).join('')}</div>${btn('pre', 'Показать новый план', 'wide', `data-v="pain" ${st.zone && st.pain ? '' : 'disabled'}`)}<p class="s" style="margin-top:12px">Приложение не ставит диагноз. Боль в груди, обморок или сильная одышка: сразу вызывайте скорую, 103 или 112.</p>`,
  pre(k) { pend = prep(k); const e = Object.keys(pend.o).map(Number).sort((a, b) => a - b), f = w => w.name + (w.km && !/км/.test(w.name) ? ', ' + km(w.km) : ''); return hd(pend.title) + `<p>${pend.why}</p><div style="margin-top:14px">${e.map(i => `<div class="diff"><span>${DN[dow(i)]} ${dd(i)}</span><div><s>${f(C.plan(i))}</s><br><b>${f(pend.o[i])}</b></div></div>`).join('') || '<p class="s">Менять нечего: эти дни и так подходят.</p>'}</div>${e.length ? `<div class="row">${btn('apply', 'Изменить план')}${btn('close', 'Не менять', 'q')}</div>` : ''}`; },
  days: () => hd('Мои дни для бега') + `<p class="s">От трёх до шести дней. План сразу перестроится.</p><div class="chips">${DN.map((n, d) => chip('wday', d, n, st.days.includes(d))).join('')}</div><h3 style="margin-top:20px">Когда удобна длинная пробежка?</h3><div class="chips">${st.days.map(d => chip('lday', d, DF[d], K.layout(st.days, st.longDay).long === d)).join('')}</div>${btn('close', 'Готово', 'wide')}`,
  road() { const N = C.pln.N, vs = Array.from({ length: N }, (_, w) => C.planKm(w)), mx = Math.max(...vs, 1); return hd('Весь путь до старта') + `<p class="s">Столбик это неделя: чем выше, тем больше бега. Нажмите, чтобы открыть.</p><div class="ridge in">${vs.map((x, w) => `<button data-a="gowk" data-v="${w}" class="${w < C.W ? 'past' : w === C.W ? 'cur' : w === N - 1 ? 'race' : ''}" aria-label="Неделя ${w + 1}, ${km(x)}"><i style="height:${x / mx * 100}%"></i></button>`).join('')}</div>${C.pln.phases.map((p, j) => { const f = C.pln.phases.slice(0, j).reduce((a, x) => a + x[1], 0); return kv(p[0] + (C.W >= f && C.W < f + p[1] ? ', сейчас здесь' : ''), `${p[1]} ${pl(p[1], 'неделя', 'недели', 'недель')}`) + `<p class="s" style="margin-top:-6px">${p[2]}</p>`; }).join('')}`; },
  more() { const F = finds(); return hd('Ещё') + F.map(x => `<div class="find"><h3>${x[0]}</h3><p>${x[1]}</p></div>`).join('') + [['card', 'Итог недели картинкой'], ['runs', 'Все тренировки'], ['stats', 'Рекорды и километры'], ['shoes', 'Кроссовки', shoes().some(s => s.km / s.lim > .85) ? 'Одной паре скоро на замену' : '']].map(x => link(x[0], x[1], x[2]).replace('class="go"', 'class="go in"')).join(''); },
  wo(i) { i = +i; const w = C.plan(i), q = has(w, 'I') || has(w, 'T'); return hd(w.name) + `<p class="s">${cap(DF[dow(i)])}, ${dm(i)}</p><p class="lead">${i < C.today && w.km ? 'Эту тренировку пропустили. Догонять не нужно.' : w.note}</p>${w.km && w.t !== 'race' ? kv('Всего', km(w.km) + ', около ' + dur(secs(w))) + (has(w, 'I') ? kv('Быстрый километр', pc(C.P.I)) : has(w, 'T') ? kv('Быстрая часть', about('T') + ' на км') : '') + kv(q ? 'Разминка и заминка' : 'Темп', about('E') + ' на км') : ''}${i === C.today && !C.run(i) ? btn('sheet', 'Изменить план', 'wide', 'data-k="change"') : ''}`; },
  race: () => { const s = C.set, tr = C.today + 14; return hd('К чему готовимся?') + `<label class="f">Дистанция<select id="rk">${DIST.map(k => `<option value="${k}" ${k === s.dist ? 'selected' : ''}>${K.distName(k)}</option>`).join('')}<option value="own" ${DIST.includes(s.dist) ? '' : 'selected'}>Другая</option></select></label><div id="rkbox" ${DIST.includes(s.dist) ? 'hidden' : ''}>${distBox('rkm', DIST.includes(s.dist) ? '' : s.dist)}</div><label class="f">Дата старта<input type="date" id="rd" value="${toIso(Math.max(s.race, tr))}" min="${toIso(tr)}" max="${toIso(C.today + 300)}"></label><label class="f">Название<input type="text" id="rn" maxlength="40" value="${esc(s.name)}"></label><div id="rcan"></div><p class="err" id="rerr" hidden></p>${btn('setrace', 'Построить план', 'wide')}<p class="s" style="margin-top:12px">Начнём с вашего обычного объёма, ${n1(baseKm())} км в неделю, и будем прибавлять плавно.</p>`; },
  aim: () => hd('Ваша цель') + `<div id="aimbox">${aimBox()}</div><input type="range" id="goal" aria-label="Цель на старт" min="${Math.round(C.proj * .88 / 30) * 30}" max="${Math.round(C.form * 1.12 / 30) * 30}" step="30" value="${C.set.goal}">${btn('close', 'Готово', 'wide')}<p class="s" style="margin-top:12px">Прогноз примерный, если держаться плана.</p>`,
  split: () => hd('План на старт') + `<div class="chips">${chip('careful', 1, 'Беречь силы в начале', st.careful)}${chip('careful', 0, 'Ровно', !st.careful)}</div><p class="s" style="margin-top:12px">Время на часах в каждой точке</p>${splits()}<h3 style="margin-top:22px">Не забыть</h3>${['За две недели пробежать 5 км в стартовых кроссовках', 'За неделю не пробовать новую еду и обувь', 'За день забрать номер и подготовить форму', 'В день старта поесть привычное за 2,5–3 часа'].map((x, j) => `<label class="key" style="justify-content:flex-start;cursor:pointer"><input type="checkbox" id="ck${j}" data-ck="${j}" ${st.ck[j] ? 'checked' : ''} style="width:22px;height:22px;flex:none;accent-color:var(--hot)"><span>${x}</span></label>`).join('')}`,
  runs: () => hd('Тренировки') + (C.runs.filter(r => r.day <= C.today).slice(0, 20).map(r => `<button class="day" data-a="sheet" data-k="act" data-v="${esc(r.id)}"><span class="d"><b>${dd(r.day)}</b>${MN[mo(r.day)]}</span><span class="c" style="background:${isRun(r) ? COL[C.plan(r.day).km && r.day >= C.set.start ? C.plan(r.day).t : 'easy'] : 'var(--slate)'}"></span><span class="n"><b>${title(r)}</b></span><span class="v">${r.km ? km(r.km) : dur(r.t)}</span></button>`).join('') || '<p>Здесь появятся пробежки, как только часы передадут их.</p>'),
  stats() { const M = []; for (let j = 5; j >= 0; j--) { const q = new Date(Date.UTC(D(C.today).getUTCFullYear(), mo(C.today) - j, 1)), k = q.toISOString().slice(0, 7); M.push([MN[q.getUTCMonth()].replace('мая', 'май'), C.runs.filter(r => isRun(r) && toIso(r.day).startsWith(k)).reduce((a, r) => a + r.km, 0)]); } const mx = Math.max(...M.map(x => x[1]), 1), best = [[5, '5 км'], [10, '10 км'], [21.1, 'Полумарафон'], [42.2, 'Марафон']].map(([k, n]) => { const r = C.runs.filter(r => isRun(r) && r.km >= k * .985 && r.km <= k * 1.06).map(r => [r.t / r.km * K.exact(k), r.day]).sort((a, b) => a[0] - b[0])[0]; return r && [n, tm(r[0]), MI[mo(r[1])] + ' ' + D(r[1]).getUTCFullYear()]; }).filter(Boolean), t = trend(); return hd('Рекорды и километры') + (best.length ? '<h3>Лучшее за год</h3>' + best.map(x => `<div class="key"><span>${x[0]}<br><small>${x[2]}</small></span><b class="num" style="font-size:27px">${x[1]}</b></div>`).join('') : '') + `<h3 style="margin-top:22px">Километры по месяцам</h3><div class="cols">${M.map(x => `<div><b style="color:var(--ink);font-weight:600">${Math.round(x[1])}</b><i style="height:${x[1] / mx * 78}%"></i>${x[0]}</div>`).join('')}</div>${t.length > 2 ? `<h3 style="margin-top:22px">Как менялся прогноз</h3><svg class="ch" id="c-fc" role="img" aria-label="Прогноз был ${tm(t[0][1])}, стал ${tm(t[t.length - 1][1])}"></svg>` : ''}`; },
  card: () => { makeCard(); return hd('Итог недели') + `<img id="cardimg" alt="Картинка с итогом недели" hidden style="width:100%;border-radius:14px;display:block;aspect-ratio:4/5"><div class="row">${btn('share', 'Отправить')}${btn('copy', 'Скопировать текстом', 'q')}</div><pre id="rept" hidden></pre>`; },
  shoes: () => hd('Кроссовки') + (shoes().map(x => { const k = x.km / x.lim; return `<div class="find"><div style="display:flex;justify-content:space-between;gap:10px;align-items:center"><h3>${esc(x.name)}</h3><button class="s" data-a="sheet" data-k="shoe" data-v="${x.id}" style="text-decoration:underline">Изменить</button></div><div class="meter"><i style="width:${clamp(k * 100, 0, 100)}%;${k > .85 ? 'background:var(--hot)' : ''}"></i></div><p class="s">${k > .85 ? 'Скоро менять. ' : ''}${Math.round(x.km)} из ${x.lim} км</p></div>`; }).join('') || '<p>Добавьте пару, и приложение само посчитает её километры.</p>') + btn('sheet', 'Добавить пару', 'q wide', 'data-k="shoe"'),
  shoe: v => { const x = (shoes().find(q => q.id === +v)) || { name: '', km: 0, lim: 700, use: 'all' }; return hd(x.id ? 'Кроссовки' : 'Новая пара') + `<label class="f">Название<input type="text" id="sn" maxlength="40" value="${esc(x.name)}" placeholder="Например, синие"></label><label class="f">Уже пробежали, км<input type="number" id="sk" inputmode="numeric" min="0" max="3000" value="${Math.round(x.km)}"></label><label class="f">Менять после, км<input type="number" id="sl" inputmode="numeric" min="100" max="3000" value="${x.lim}"></label><label class="f">Для чего<select id="su">${[['all', 'Для всех пробежек'], ['easy', 'Для лёгких и длинных'], ['fast', 'Для быстрых']].map(o => `<option value="${o[0]}" ${o[0] === x.use ? 'selected' : ''}>${o[1]}</option>`).join('')}</select></label><div class="row">${btn('shoe', 'Сохранить', '', `data-v="${x.id || ''}"`)}${x.id ? btn('noshoe', 'Удалить', 'q', `data-v="${x.id}"`) : ''}</div>`; },
  act(id) {
    const r = C.runs.find(x => x.id === String(id)); if (!r) return hd('Тренировка') + '<p>Её больше нет в загруженных данных.</p>';
    const laps = r.laps || lapsOf.get(r.id), err = laps === 'err', L = Array.isArray(laps) ? laps : null, run = isRun(r) && r.km, v = run ? verdict(r, err ? [] : L) : ['Тренировка засчитана', 'В план бега не входит, но организму это тоже работа.'], z = (n, t) => `<div><div class="num">${n}</div><small>${t}</small></div>`;
    if (run && !laps && !C.demo) getLaps(r.id); const lo = L?.length ? Math.min(...L.map(l => l.p)) - 60 : 0, hi = L?.length ? Math.max(...L.map(l => l.p)) : 1;
    return hd(v[0]) + `<p class="lead">${v[1]}</p><div class="trio">${run ? z(n1(r.km), 'км') : ''}${z(tm(r.t), 'время')}${run ? z(pc(r.t / r.km), 'на км') : ''}${!run && r.h ? z(r.h, 'пульс') : ''}</div><p class="s">${title(r)}, ${DF[dow(r.day)]}, ${dm(r.day)}</p>
    ${r.day === C.today && run ? `<h3 style="margin-top:20px">Как далось?</h3><div class="feel">${['Легко', 'Нормально', 'Тяжело'].map((t, j) => chip('rpe', j + 1, t, st.rpe[C.today] === j + 1)).join('')}</div>${st.rpe[C.today] ? `<p class="s" style="margin-top:8px">${st.rpe[C.today] < 3 ? 'Отлично, план оставляем как есть.' : 'Понял. Завтра посмотрите на силы: если их мало, приложение предложит сбавить.'}</p>` : ''}` : ''}
    ${run ? `<details><summary>По километрам</summary>${err ? '<p class="s">Не загрузилось. Закройте и откройте ещё раз.</p>' : !L ? '<p class="s">Загружаю.</p>' : !L.length ? '<p class="s">Garmin не передал отрезки.</p>' : `<div class="hb s"><span>км</span><span>длиннее, значит быстрее</span><span>темп</span><span>пульс</span></div>${L.map(l => `<div class="hb"><span>${n1(l.km)}</span><span class="b" style="width:${clamp((hi - l.p + 25) / (hi - lo) * 100, 8, 100)}%;background:${l.p <= C.B.T[1] + 8 ? 'var(--hot)' : 'var(--sky)'}"></span><span>${pc(l.p)}</span><span>${l.h || ''}</span></div>`).join('')}`}</details>` : ''}`;
  }
};
const ics = t => `/reminder.ics?t=${t.replace(':', '')}`;
// Что реально пришло с часов. Нужно при первом подключении: видно, чего не хватает и по чьей вине.
function diag() {
  const L = live?.days || [], T = toIso(C.today), f = (k, n) => { const h = L.filter(d => Number.isFinite(d[k])), z = h[h.length - 1]?.date; return [n, h.length > 0, h.length ? `${h.length} ${pl(h.length, 'день', 'дня', 'дней')}, последний ${z === T ? 'сегодня' : dm(toDay(z))}` : 'ничего не пришло', k, h.length, z]; }, R = live?.runs || [], runs = R.filter(isRun), rl = runs.map(r => r.date).sort().pop();
  const rows = [f('sl', 'Сон'), f('rhr', 'Пульс в покое'), f('hrv', 'Восстановление (HRV)'), f('bb', 'Заряд (Body Battery)'), ['Пробежки', runs.length > 0, runs.length ? `${runs.length} за год, последняя ${dm(toDay(rl))}` : 'ничего не пришло', 'runs', runs.length, rl], ['Пульс на пробежках', runs.some(r => r.h), runs.length ? `у ${runs.filter(r => r.h).length} из ${runs.length}` : 'нет пробежек', 'runs_hr', runs.filter(r => r.h).length], f('stress', 'Стресс'), f('steps', 'Шаги'), f('mod', 'Активные минуты'), ['VO2 max', !!live?.vo2?.length, live?.vo2?.length ? `${live.vo2.length} ${pl(live.vo2.length, 'запись', 'записи', 'записей')}` : 'ничего не пришло', 'vo2', live?.vo2?.length || 0], ['Фитнес-возраст', !!live?.age, live?.age ? 'посчитан' : 'Garmin не посчитал', 'age', live?.age ? 1 : 0]];
  const text = ['Мой штаб, проверка связи', `Сегодня ${T}, обновлено ${live ? new Date(live.at).toISOString().slice(0, 16) : 'не было'}`, `Не ответили разделы: ${live?.miss?.join(', ') || 'нет'}`, `Последняя ошибка связи: ${lastErr || 'нет'}`, ...rows.map(r => `${r[3]}: ${r[4]}${r[5] ? ', последний ' + r[5] : ''}`), `Типы тренировок: ${[...new Set(R.map(r => r.type))].slice(0, 12).join(', ') || 'нет'}`, `Пульс макс.: ${live?.hrMax ? 'есть' : 'нет'}, силы: ${C.R?.score ? 'посчитаны' : 'нет'}, старт: ${C.own ? 'выбран' : 'нет'}`, `Сбой приложения: ${load('shtab-crash') || 'нет'}`, `${installed ? 'С иконки' : 'В браузере'}, ${navigator.userAgent}`].join('\n');
  return { rows, text, ok: rows.slice(0, 6).every(r => r[1]) };
}
const aimBox = () => { const g = goalWords(), d = C.proj - C.set.goal, G = C.diag; return `<div class="num big">${short(C.set.goal)}</div><div class="verd ${g[2]}"><span><small>Сегодня</small><b>${rough(C.form)}</b></span><span><small>К старту</small><b>${rough(C.proj)}</b></span><em>${g[0]}</em></div>${d > 20 && C.vd ? `<p class="s" style="margin-top:10px">До цели не хватает: ${gapT(d)}</p>` : ''}<div class="bars">${[['Скорость', G.speed, 'speed'], ['Выносливость', G.stamina, 'stamina'], ['Регулярность', G.rhythm, 'rhythm']].filter(x => x[1] !== null).map(x => `<div class="${x[2] === G.key ? 'main' : ''}"><span>${x[0]}</span><i><u style="width:${Math.round(x[1] * 100)}%"></u></i></div>`).join('')}</div>`; };
// Старт ещё не сохранён, но уже видно, хватит ли времени.
function checkRace() { const b = $('#rcan'), v = $('#rd')?.value; if (!b || !v) return; const race = toDay(v), dist = raceKm(); if (!K.okDist(dist) || race < C.today + 14 || race > C.today + 300) { b.innerHTML = ''; return; } const set = { race, dist, start: monday(C.today), base: baseKm(), longest: clamp(C.long || 5, 5, 40), days: st.days, longDay: st.longDay }, p = K.makePlan(set), c = K.feasible(set, p); b.innerHTML = `<div class="verd ${{ ok: 'g', tight: 'm', no: 'b' }[c.state]}"><span><b>${{ ok: 'Успеваете подготовиться', tight: 'Успеваете впритык', no: 'Времени мало' }[c.state]}</b><small>${c.state === 'ok' ? `Самая длинная пробежка дойдёт до ${n1(p.reach)} км` : canText(c, set, p.reach)}</small></span></div>`; }
function makeRace({ name, race, dist }) { st.set = { name: name || K.distName(dist), race, dist, start: monday(C.today), made: C.today, base: baseKm(), longest: clamp(C.long || 5, 5, 40), goal: 0 }; st.over = {}; st.past = {}; wk = null; pick = null; calc(); st.set.goal = C.set.goal; save(); }
const baseKm = () => clamp(C.demo ? 28 : C.recent || 15, 12, 90);
const prep = k => K.rebuild(k, { today: C.today, plan: C.plan, race: C.set.race, trip: st.trip.filter(i => i >= C.today), zone: st.zone, pain: st.pain, doneToday: !!C.run(C.today) });
const ago = t => { const m = Math.round((Date.now() - t) / 6e4); return m < 1 ? 'только что' : m < 60 ? m + ' мин назад' : m < 1440 ? Math.round(m / 60) + ' ч назад' : Math.round(m / 1440) + ' дн назад'; };

/* Графики */
function line(el, pts, lab, fmt, goal) {
  if (!el || pts.length < 2) return; const W = el.clientWidth || 340, H = 150, all = goal ? [...pts, goal] : pts, a = Math.min(...all), b = Math.max(...all), n = pts.length - 1, x = j => 8 + j * (W - 16) / n, Y = v => 24 + (b - v) / (b - a || 1) * (H - 66);
  el.setAttribute('viewBox', `0 0 ${W} ${H}`); el.innerHTML = `${goal ? `<line x1="8" x2="${W - 8}" y1="${Y(goal)}" y2="${Y(goal)}" stroke="var(--hot)" stroke-width="2" stroke-dasharray="5 5"/><text x="8" y="${Y(goal) - 7}">цель ${fmt(goal)}</text>` : ''}<polyline points="${pts.map((v, j) => x(j) + ',' + Y(v)).join(' ')}" fill="none" stroke="var(--link)" stroke-width="3" stroke-linejoin="round"/><circle cx="${x(n)}" cy="${Y(pts[n])}" r="6" fill="var(--link)"/><text x="8" y="${Y(pts[0]) - 10}">${fmt(pts[0])}</text><text x="${W - 8}" y="${Y(pts[n]) - 12}" text-anchor="end" style="font-weight:600;fill:var(--ink)">${fmt(pts[n])}</text><text x="8" y="${H - 4}">${lab[0]}</text><text x="${W - 8}" y="${H - 4}" text-anchor="end">${lab[1]}</text>`;
}
// График показателя: серая полоса или пунктир это обычное для человека.
function metChart(el, m) {
  if (!m) return; const W = el.clientWidth || 340, H = 150, P = m.data, v = P.map(p => p[1]), lim = [...v, ...(m.band || []), ...(m.norm ? [m.norm] : [])], a = Math.min(...lim), b = Math.max(...lim), d0 = P[0][0], d1 = P[P.length - 1][0], X = d => 8 + (d - d0) / (d1 - d0 || 1) * (W - 16), Y = x => 22 + (b - x) / (b - a || 1) * (H - 62), e = P[P.length - 1];
  el.setAttribute('viewBox', `0 0 ${W} ${H}`); el.innerHTML = `${m.band ? `<rect x="0" width="${W}" y="${Y(m.band[1])}" height="${Math.max(2, Y(m.band[0]) - Y(m.band[1]))}" fill="var(--pan)"/>` : m.norm ? `<line x1="0" x2="${W}" y1="${Y(m.norm)}" y2="${Y(m.norm)}" stroke="var(--mut)" stroke-dasharray="4 5"/>` : ''}<polyline points="${P.map(p => X(p[0]) + ',' + Y(p[1])).join(' ')}" fill="none" stroke="var(--link)" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/><circle cx="${X(e[0])}" cy="${Y(e[1])}" r="6" fill="var(--link)"/><text x="8" y="${H - 6}">${dm(d0)}</text><text x="${W - 8}" y="${H - 6}" text-anchor="end">${e[0] === C.today ? 'сегодня' : dm(e[0])}</text>`;
}
function charts() {
  if ($('#c-fc')) { const t = trend(), v = t.map(x => x[1]); line($('#c-fc'), v, [dm(t[0][0]), 'сегодня'], tm, C.set.goal < Math.min(...v) ? C.set.goal : 0); }
  const l = $('#c-met'); if (l) metChart(l, C.M.find(m => m.k === l.dataset.v)); 
}


/* Отрисовка */
function draw(top) {
  calc(); const v = $('#view'), y = v.scrollTop; const typed = $('#qi')?.value; v.innerHTML = V[tab](); v.scrollTop = top ? 0 : y; if (tab === 'coach') { if (typed) $('#qi').value = typed; v.scrollTop = 1e6; }
  $('.phone').classList.toggle('easy', !!st.easy);
  $('#nav').innerHTML = TABS.map(t => `<button data-a="tab" data-v="${t[0]}" ${tab === t[0] ? 'aria-current="page"' : ''}><svg viewBox="0 0 24 24" aria-hidden="true">${t[2]}</svg>${t[1]}</button>`).join('');
  $('.phone').dataset.l = tab === 'today' ? C.R?.level ?? 'n' : tab === 'goal' ? 'g' : 'w';
  const s = $('#strip'); const old = !C.demo && key?.at && Date.now() - key.at > 350 * 864e5; s.dataset.k = C.demo || old ? 'garmin' : 'me'; s.hidden = !(C.demo || fail || busy || old); s.textContent = C.demo ? 'Это пример. Подключить часы' : busy ? 'Обновляю данные с часов' : fail || 'Ключ Garmin скоро закончится. Создать новый'; charts(); save();
}
function open(k, v) { calc(); $('#toast').innerHTML = ''; if (!sheet) last = document.activeElement; const same = sheet && sheet.k === k && String(sheet.v ?? '') === String(v ?? ''), s = $('#sheet'), y = s.scrollTop, det = same && s.querySelector('details')?.open; sheet = { k, v }; s.innerHTML = S[k](v); s.classList.toggle('full', k === 'hi'); if (det) s.querySelector('details').open = true; s.hidden = $('#shade').hidden = false; s.scrollTop = same ? y : 0; if (!same) s.focus({ preventScroll: true }); if (k === 'race') checkRace(); charts(); }
function close() { const was = sheet?.k; sheet = null; $('#sheet').classList.remove('full'); $('#sheet').hidden = $('#shade').hidden = true; if (last?.isConnected) last.focus({ preventScroll: true }); if (was === 'copy' && !st.seen) open('hi'); if (was === 'garmin' && !st.toured && !busy) { if (st.seen) tour(0); else open('hi'); } }
function toast(t, u) { clearTimeout(tt); $('#toast').innerHTML = `<div><span style="padding:6px 0">${t}</span>${u ? '<button data-a="undo">Отменить</button>' : ''}</div>`; tt = setTimeout(() => { $('#toast').innerHTML = ''; }, 5000); }
const go = (t, top = true) => { tab = t; try { history.replaceState(null, '', '#' + t); } catch { /* не важно */ } draw(top); };
const apply = p => { st.hist.push(JSON.stringify(st.over)); st.hist = st.hist.slice(-10); Object.assign(st.over, p.o); draw(); };

/* Связь: Garmin напрямую с телефона, наш сервер только для кода переноса и ИИ-тренера */
const ERR = { bad_key: 'Garmin не принял ключ. Проверьте, что скопировали его целиком, или создайте новый.', no_key: 'Нужно подключить часы заново.', old_code: 'Код устарел или введён с ошибкой.', garmin_down: 'Garmin сейчас не отвечает. Попробуем позже.', garmin_busy: 'Garmin просит подождать. Попробуйте через несколько минут.', too_many: 'Слишком много попыток. Подождите 10 минут.', ask_limit: 'limit', ai_busy: 'limit', ai_down: 'off', no_ai: 'off', net: 'Нет связи. Показываю последние данные.' };
const say_ = e => ERR[e?.code] || 'Что-то пошло не так. Попробуйте ещё раз.', first = e => e?.code === 'net' ? 'Нет связи. Проверьте интернет и попробуйте ещё раз.' : say_(e);
async function api(path, body) {
  let r, j; try { r = await fetch(path, { method: 'POST', headers: { 'x-shtab': '1', 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(90000) }); j = await r.json(); } catch { throw Object.assign(new Error('net'), { code: 'net' }); }
  if (!r.ok) throw Object.assign(new Error(j.error), { code: j.error }); return j;
}
async function refresh(loud) {
  if (busy || st.mode !== 'garmin') return; busy = true; fail = ''; draw(); if (sheet?.k === 'me') open('me');
  try { if (!key?.k) throw { code: 'no_key' }; live = { ...await loadAll(key.k, toIso(localDay())), at: Date.now() }; store('shtab-data', live); if (loud) toast('Данные обновлены'); } catch (e) { if (!e?.code) console.error(e); lastErr = `${e?.code || e?.message || e} ${new Date().toISOString().slice(0, 16)}`; fail = say_(e); }
  busy = false; draw(); if (['me', 'diag'].includes(sheet?.k)) open(sheet.k);
}
// Подключение часов: ключ вставлен руками, из буфера или пришёл кодом с компьютера.
async function link_(k, prefs) {
  key = { k, at: Date.now() }; store('shtab-key', key); lapsOf.clear(); fail = ''; sheet = { k: 'ok' }; close();
  if (st.mode === 'garmin' && !prefs) { go('today'); await refresh(); if (!live) open('me'); return; } // новый ключ вместо старого план не трогает
  if (!prefs && st.kept) prefs = restore(snapshot(st, C.today)); // план вернули из копии, подключение не должно его стереть
  const { name, days, longDay, wish, toured, easy } = st; st = { ...FRESH(), name, days, longDay, wish, toured, easy, ...prefs, seen: true, mode: 'garmin' }; live = null; wk = null; go('today'); await refresh();
  navigator.storage?.persist?.().catch(() => {}); if (!live) return open('diag'); if (st.wish) { calc(); makeRace(st.wish); draw(true); } if (desk) return makePair(); if (!st.toured) tour(0); else if (!st.set) open('race'); else askRemind();
}
const askRemind = () => { if (!PREVIEW && !desk && !C.demo && !st.asked) { open('remind'); } };
const okKey = k => { if (!/^[\x21-\x7e]{10,8000}$/.test(k) || /^https?:/.test(k)) throw { code: 'bad_key' }; return k; };
async function byCode(t) { const c = clean(t); if (c.length !== 12) throw { code: 'old_code' }; const { box } = await api('/api/pick', { id: c.slice(0, 4) }); let o; try { o = await unlock(c, box); } catch { throw { code: 'old_code' }; } await getToken(okKey(String(o.k)), true); return async () => { let old; try { old = o.s && restore(o.s); } catch { /* копия не прочиталась, хватит и настроек */ } await link_(o.k, old || clearPrefs(o.p)); api('/api/done', { id: c.slice(0, 4), box }).catch(() => {}); }; }
async function tryLink(b, f) { // общая обёртка для кнопок: крутим, показываем ошибку, ничего не теряем
  if (busy) return; busy = true; const t = b?.textContent, g = $('#gerr'); if (b) { b.disabled = true; b.textContent = 'Проверяю'; } if (g) g.hidden = true;
  try { const go_ = await f(); busy = false; if (go_) await go_(); } catch (e) { if (!e?.code) console.error(e); busy = false; if (b?.isConnected) { b.disabled = false; b.textContent = t; } const x = $('#gerr'); if (x) { x.textContent = first(e); x.hidden = false; } }
}
const clearPrefs = p => { const days = Array.isArray(p?.days) ? [...new Set(p.days.map(Number))].filter(d => d >= 0 && d < 7).sort() : [], w = p?.wish; return { name: String(p?.name || '').slice(0, 24), ...(days.length > 2 && days.length < 7 && { days, longDay: days.includes(p.longDay) ? p.longDay : days.at(-1) }), wish: w && K.okDist(w.dist) && w.race > localDay() ? { dist: w.dist, race: Math.round(w.race), name: String(w.name || '').slice(0, 40) } : null }; };
// Код на компьютере. Как только телефон подключился, стираем ключ и данные отсюда: компьютер может быть чужим.
let poll, lastErr = '';
addEventListener('error', e => store('shtab-crash', `${new Date().toISOString().slice(0, 16)} ${e.message} ${String(e.filename).split('/').pop()}:${e.lineno}`.slice(0, 300)));
addEventListener('unhandledrejection', e => store('shtab-crash', `${new Date().toISOString().slice(0, 16)} ${e.reason?.message || e.reason?.code || e.reason}`.slice(0, 300)));
async function makePair() {
  clearInterval(poll); pair = null; open('phone'); let code, box;
  try { for (let j = 0; ; j++) { code = newCode(); box = await lock(code, { k: key.k, p: { name: st.name, days: st.days, longDay: st.longDay, wish: st.set && { dist: st.set.dist, race: st.set.race, name: st.set.name } }, ...(!desk && st.set && { s: snapshot(st, C.today) }) }); try { await api('/api/drop', { id: code.slice(0, 4), box }); break; } catch (e) { if (e.code !== 'again' || j > 3) throw e; } } pair = { code }; } catch (e) { pair = { err: first(e) }; }
  if (sheet?.k === 'phone') open('phone'); if (pair.err) return;
  poll = setInterval(async () => {
    if (sheet?.k !== 'phone' || pair?.code !== code) return clearInterval(poll); let r; try { r = await api('/api/state', { id: code.slice(0, 4) }); } catch { return; } if (pair?.code !== code) return;
    if (r.done) { clearInterval(poll); if (desk) wipe(); pair = { done: true }; go('today'); open('phone'); } else if (r.old) { clearInterval(poll); pair = { err: 'Код устарел.' }; open('phone'); }
  }, 3000);
}
function wipe() { store('shtab-data', null); store('shtab-key', null); key = null; live = null; lapsOf.clear(); fail = ''; const { name, toured, days, longDay, easy } = st; st = { ...FRESH(), name, toured, days, longDay, easy, seen: true }; wk = null; }
async function getLaps(id) { if (lapsOf.has(id)) return; lapsOf.set(id, undefined); try { lapsOf.set(id, await loadLaps(key.k, id)); } catch { lapsOf.set(id, 'err'); } if (sheet?.k === 'act' && sheet.v === id) open('act', id); if (lapsOf.get(id) === 'err') lapsOf.delete(id); }


/* Проводник: подсвечивает живые экраны по одному месту за раз */
let step = -1;
const TOUR = [
  ['today', ['.scene'], 'Ваши силы', 'От 0 до 100. Чем больше, тем смелее тренировка.'],
  ['today', ['.vit'], 'Цифры с часов', 'Те же, что в Garmin. Зелёный значит хорошо. Нажмите на любую, расскажу подробнее.'],
  ['today', ['.do h1', '.do .facts', '.do .row'], 'Что делать сегодня', () => $('.do .row [data-k=change]') ? 'Не получается? Нажмите «Не могу», и план подстроится.' : 'Каждый день одно решение.'],
  ['today', ['.feel'], 'Отметьте самочувствие', 'Нажмите любой вариант. Совет учтёт ответ.', 1],
  ['today', ['nav [data-v=plan]'], 'Откройте план', 'Нажмите подсвеченную кнопку внизу.', 1],
  ['plan', ['.caps'], 'Ваша неделя', '<span class="leg"><i class="g"></i>сделано</span><span class="leg"><i class="y"></i>больше плана</span><span class="leg"><i class="d"></i>пропущено</span>'],
  ['plan', ['nav [data-v=goal]'], 'Откройте цель', 'Нажмите подсвеченную кнопку внизу.', 1],
  ['goal', ['.climb'], 'Путь к старту', 'Каждая точка: новая самая длинная пробежка.'],
  ['goal', ['nav [data-v=coach]'], 'Откройте тренера', 'Нажмите подсвеченную кнопку внизу.', 1],
  ['coach', ['.ask form'], 'Спросите что угодно', 'Например: «Я устал, что делать?»']
];
const EASY = [
  ['today', ['.scene'], 'Ваши силы', 'От 0 до 100. Чем больше, тем лучше отдохнули.'],
  ['today', ['.do h1', '.do .facts', '.do .row'], 'Что делать сегодня', 'Открывайте утром. Одно решение на день.'],
  ['today', ['.vit'], 'Цифры с часов', 'Те же, что в Garmin. Зелёный значит хорошо. Нажмите на любую, расскажу подробнее.'],
  ['today', ['nav'], 'Остальное здесь', 'План на неделю, показатели тела, цель и тренер. Одно касание.']
], way = () => st.easy ? EASY : TOUR;
const hole = () => { const b = $('.phone').getBoundingClientRect(), k = $('.phone').clientLeft, q = way()[step][1].map(x => $(x)).filter(Boolean).map(e => e.getBoundingClientRect()).filter(x => x.height); if (!q.length) return null; const l = Math.min(...q.map(x => x.left)), t = Math.min(...q.map(x => x.top)), R = Math.max(...q.map(x => x.right)), B = Math.max(...q.map(x => x.bottom)); return { l: l - b.left - k, t: t - b.top - k, w: R - l, h: B - t, H: b.height - 2 * k, W: b.width - 2 * k }; };
function tour(n, dir = 1) {
  if (n >= way().length) return endTour(true); step = Math.max(0, n); const [t] = way()[step]; if (sheet) { sheet = { k: 'ok' }; close(); } if (tab !== t) { if (t === 'plan') { wk = null; pick = null; } go(t); }
  const e = $(way()[step][1][0]); if (!e) return tour(step + dir, dir); // чего сегодня нет на экране, то пропускаем
  const v = $('#view'); if (v.contains(e)) { v.scrollTop = 0; const last = $(way()[step][1].filter(x => $(x)).pop()).getBoundingClientRect(), lim = v.getBoundingClientRect(); if (last.bottom > lim.bottom - 8) v.scrollTop = last.bottom - lim.bottom + 16; }
  paint(true);
}
function paint(focus) {
  if (step < 0) return; const o = hole(), [, , t, s, tap] = way()[step], b = $('#tour'); if (!o) return; const pad = step === 0 ? 0 : 8, top = Math.max(4, o.t - pad), left = Math.max(4, o.l - pad), w = Math.min(o.W - left - 4, o.w + 2 * pad), h = Math.min(o.H - top - 4, o.h + 2 * pad - (step ? 0 : 34)), low = top + h / 2 < o.H / 2;
  b.hidden = false; b.innerHTML = `<div class="hole ${tap ? 'tap' : ''}" style="left:${left}px;top:${top}px;width:${w}px;height:${h}px"></div><div class="tip" role="dialog" aria-label="${t}" style="${low ? `top:${top + h + 14}px` : `bottom:${o.H - top + 14}px`}"><h2>${t}</h2><p>${typeof s === 'function' ? s() : s}</p><div class="tipf">${step === way().length - 1 ? '<span></span>' : '<button data-t="end">Пропустить</button>'}<span class="pips">${way().map((_, j) => `<i class="${j <= step ? 'on' : ''}"></i>`).join('')}</span><button class="btn ${tap ? 'q' : ''}" data-t="next">${step === way().length - 1 ? 'Готово' : 'Дальше'}</button></div></div>`;
  const e = $('.tip'); if (e.offsetTop < 6) { e.style.top = '6px'; e.style.bottom = 'auto'; } else if (e.offsetTop + e.offsetHeight > o.H - 6) { e.style.top = 'auto'; e.style.bottom = '6px'; }
  if (focus) $('#tour .btn').focus({ preventScroll: true });
}
function endTour(done) { step = -1; st.toured = true; $('#tour').hidden = true; go('today'); if (!C.demo && !C.own) open('race'); else if (!C.demo && !st.asked && !PREVIEW && !desk) askRemind(); else if (done) toast('Готово! Повторить можно в профиле'); }
$('#tour').addEventListener('click', e => {
  e.stopPropagation(); const a = e.target.closest('[data-t]')?.dataset.t, x = way()[step]; if (a === 'end') return endTour(); if (a === 'next') return tour(step + 1);
  if (!x[4] || !e.target.closest('.hole')) return; const o = $('#tour'); o.hidden = true; const real = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-a]'); o.hidden = false; if (real) { A[real.dataset.a](real.dataset.v, real.dataset.k); tour(step + 1); } // нажали на подсвеченное: выполняем и идём дальше
});

/* Действия */
const A = {
  hi(v) {
    if (st.hi === 1 && v === '2') { const x = $('#hd').value, race = x ? toDay(x) : 0; if (!race || race < C.today + 14 || race > C.today + 300) { $('#herr').textContent = 'Нужно от двух недель до десяти месяцев.'; $('#herr').hidden = false; return; } st.wish = { dist: 21.1, ...st.wish, race }; if ($('#hk')) { const d = kmOf($('#hk').value); if (!K.okDist(d)) { $('#herr').textContent = badKm; $('#herr').hidden = false; $('#hk').focus(); return; } st.wish.dist = d; } }
    if (v === 'skip') { st.wish = null; v = 2; }
    if (v === 'tour') { st.seen = true; if (st.wish) makeRace(st.wish); close(); draw(true); return tour(0); }
    st.hi = +v; save(); sheet = null; open('hi');
  },
  hid(v) { const x = $('#hd').value, own = v === 'own'; st.wish = { race: x ? toDay(x) : C.today + 115, dist: own ? 15 : +v, ...(own && { own: 1 }) }; save(); open('hi'); if (own) { const i = $('#hk'); i.focus(); i.select(); } }, tour() { close(); if (PREVIEW) { st.hi = 0; return open('hi'); } tour(0); }, // в просмотре показываем знакомство целиком
 
  tab: v => { close(); if (v === 'plan') { wk = null; pick = null; } go(v); }, pick(v) { pick = +v; draw(); }, goday(v) { pick = +v; wk = Math.floor((pick - C.set.start) / 7); go('plan'); }, say: v => say(v), useai(v) { st.ai = +v; save(); draw(); },
  act(v) { const a = JSON.parse(v); if (a.type === 'trip') { st.trip = a.days.map(toDay).filter(i => i >= C.today && i < C.today + 10); save(); open(st.trip.length ? 'pre' : 'trip', st.trip.length ? 'trip' : undefined); } else if (a.type === 'pain') { st.zone = a.zone; st.pain = a.zone ? a.level : 0; save(); open('pain'); } else open('pre', a.type); }, sheet: (v, k) => open(k, v), close: () => { close(); draw(); },
  feel(v) { st.check = { day: C.today, feel: C.ck.feel === +v ? 0 : +v }; draw(); if (v === '1') toast('Учёл. Совет на сегодня обновлён.'); }, hush(v) { st.quiet[v] = C.today; draw(); }, noauto() { st.quiet.auto = C.today; draw(); toast('Вернули план'); },
  sc(v) { st.sc = v; st.talk = []; st.check = {}; st.ran = 0; st.over = {}; st.hist = []; st.quiet = {}; close(); go('today'); },
  wk(v) { wk = clamp(wk + +v, 0, C.pln.N - 1); pick = null; draw(true); }, gowk(v) { wk = +v; pick = null; close(); go('plan'); }, careful(v) { st.careful = v === '1'; save(); open('split'); },
  pre: v => open('pre', v), yes(v) { apply(prep(v)); toast('План изменён', true); }, keep() { st.quiet.keep = C.today; draw(); toast('Оставили по плану. Станет тяжело, заканчивайте.'); },
  apply() { const p = pend; close(); apply(p); toast('План изменён', true); }, undo() { if (st.hist.length) { st.over = JSON.parse(st.hist.pop()); draw(); toast('Вернули как было'); } },
  tripd(v) { v = +v; st.trip = st.trip.includes(v) ? st.trip.filter(x => x !== v) : [...st.trip, v].sort((a, b) => a - b); save(); open('trip'); }, zone(v) { st.zone = v; save(); open('pain'); }, painl(v) { st.pain = +v; save(); open('pain'); },
  wday(v) { v = +v; const n = st.days.includes(v) ? st.days.filter(x => x !== v) : [...st.days, v].sort(); if (n.length < 3 || n.length > 6) { const m = n.length < 3 ? 'Нужно хотя бы три дня' : 'Один день оставьте для отдыха', e = $('#derr'); if (e) { e.textContent = m; e.hidden = false; } else toast(m); return; } const inHi = sheet?.k === 'hi'; st.days = n; if (!n.includes(st.longDay)) st.longDay = K.layout(n, st.longDay).long; st.over = {}; st.hist = []; draw(); open(inHi ? 'hi' : 'days'); }, lday(v) { st.longDay = +v; st.over = {}; st.hist = []; draw(); open('days'); },
  ran() { st.ran = C.today; go('today'); open('act', C.run(C.today).id); }, rpe(v) { st.rpe = { [C.today]: +v }; save(); open('act', sheet.v); },
  async share() { if (!card) return; if (PREVIEW && window.claude?.use) { const d = await window.claude.use('downloads').catch(() => null); if (d) { try { await d.save({ filename: 'moya-nedelya.png', data: card }); } catch { toast('Картинка не сохранилась'); } return; } } const f = new File([card], 'moya-nedelya.png', { type: 'image/png' }); try { if (!navigator.canShare?.({ files: [f] })) throw 0; await navigator.share({ files: [f] }); } catch (e) { if (e?.name !== 'AbortError') toast('Нажмите и подержите картинку, чтобы сохранить'); } },
  async copy() { const t = report(), p = $('#rept'); try { await navigator.clipboard.writeText(t); toast('Скопировано'); } catch { p.textContent = t; p.hidden = false; const r = document.createRange(); r.selectNodeContents(p); getSelection().removeAllRanges(); getSelection().addRange(r); toast('Текст выделен, скопируйте его'); } },
  ics() { st.asked = true; st.remind = $('#rt').value || '07:30'; save(); }, noremind() { st.asked = true; save(); close(); },
  async diagcopy() { const t = diag().text, p = $('#dt'); try { await navigator.clipboard.writeText(t); toast('Отчёт скопирован'); } catch { p.textContent = t; p.hidden = false; } },
  async save() {
    const f = new File([JSON.stringify(snapshot(st, C.today))], 'moi-shtab-kopiya.txt', { type: 'text/plain' });
    try { if (navigator.canShare?.({ files: [f] }) && !desk) return void await navigator.share({ files: [f] }); } catch (e) { if (e?.name === 'AbortError') return; }
    const a = document.createElement('a'), u = URL.createObjectURL(f); a.href = u; a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(u), 9e3);
  },
  load() { $('#bf').click(); },
  refresh: () => refresh(true), pair: () => makePair(), easy(v) { st.easy = v === '1'; draw(); open('me'); },
  async paste(v, k, b) { // в буфере может лежать и ключ, и код с компьютера
    let t = ''; try { t = (await navigator.clipboard.readText()).trim(); } catch { /* телефон не разрешил, вставят руками */ }
    if (!t) { $('#gbox').hidden = false; $('#gk').focus(); return; } if (clean(t).length === 12 && t.length < 16) return tryLink(b, () => byCode(t)); return tryLink(b, async () => { await getToken(okKey(t), true); return () => link_(t); });
  },
  connect(v, k, b) { const t = $('#gk').value.trim(); if (!t) return $('#gk').focus(); return tryLink(b, async () => { await getToken(okKey(t), true); return () => link_(t); }); },
  bycode(v, k, b) { return tryLink(b, () => byCode($('#cd').value)); },
  off() { wipe(); close(); go('today'); toast('Часы отключены'); },
  setrace() {
    const v = $('#rd').value, e = $('#rerr'), race = v ? toDay(v) : 0; if (!race || race < C.today + 14 || race > C.today + 300) { e.textContent = 'Выберите дату от двух недель до десяти месяцев вперёд.'; e.hidden = false; return; }
    const dist = raceKm(); if (!K.okDist(dist)) { e.textContent = badKm; e.hidden = false; $('#rkm').focus(); return; }
    makeRace({ name: $('#rn').value.trim(), race, dist }); st.hist = []; go('goal'); open('days');
  },
  shoe(v) { const base = st.shoes || shoes().map(({ km, ...s }) => s), n = clamp(+$('#sk').value || 0, 0, 3000), x = { id: +v || Date.now(), name: $('#sn').value.trim() || 'Кроссовки', from: n, lim: clamp(+$('#sl').value || 700, 100, 3000), use: $('#su').value, since: C.today + (C.run(C.today) ? 1 : 0) }; st.shoes = v ? base.map(s => s.id === +v ? x : s) : [...base, x]; draw(); open('shoes'); }, noshoe(v) { st.shoes = (st.shoes || shoes().map(({ km, ...s }) => s)).filter(s => s.id !== +v); draw(); open('shoes'); }
};
document.addEventListener('click', e => { if (e.target.id === 'shade') return sheet?.k !== 'hi' && A.close(); if (e.target.closest('#strip')) return open($('#strip').dataset.k); const b = e.target.closest('[data-a]'); if (b && !b.disabled) A[b.dataset.a](b.dataset.v, b.dataset.k, b); });
document.addEventListener('keydown', e => { if (step >= 0 && e.key === 'Escape') return endTour(); if (!sheet) return; if (e.key === 'Escape' && sheet.k !== 'hi') A.close(); if (e.key === 'Tab') { const f = [...$('#sheet').querySelectorAll('button:not(:disabled),input,select,a,summary')], a = f[0], z = f[f.length - 1]; if (e.shiftKey && (document.activeElement === a || document.activeElement === $('#sheet'))) { e.preventDefault(); z.focus(); } else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); } } });
document.addEventListener('input', e => { const t = e.target; if (t.id === 'goal') { st.set = { ...(st.set || C.set), goal: +t.value }; calc(); $('#aimbox').innerHTML = aimBox(); save(); } if (t.id === 'nm') { st.name = t.value.trim(); save(); if (tab === 'today') draw(); } if (t.dataset.ck) { st.ck[t.dataset.ck] = t.checked ? 1 : 0; save(); } });
document.addEventListener('submit', e => { e.preventDefault(); const i = $('#qi'), q = i?.value.trim(); if (q && !asking) { i.value = ''; say(q); } });
async function loadCopy(f) { const e = $('#berr'); try { if (!f || f.size > 5e5) throw 0; const r = restore(JSON.parse(await f.text())); st = { ...st, ...r, seen: true, kept: true, hist: [] }; wk = null; pick = null; calc(); save(); close(); go('today'); toast('План и настройки вернулись'); if (C.demo) open('garmin'); } catch { e.textContent = 'Это не копия «Моего штаба» или файл испорчен.'; e.hidden = false; } }
document.addEventListener('change', e => { if (e.target.id === 'bf') { loadCopy(e.target.files[0]); e.target.value = ''; return; } if (e.target.id === 'rt') { $('#rl').href = ics(e.target.value || '07:30'); return; } if (e.target.id === 'rk') { const own = e.target.value === 'own'; $('#rkbox').hidden = !own; if (own) $('#rkm').focus(); } if (['rk', 'rkm'].includes(e.target.id)) nameRace(); if (['rd', 'rk', 'rkm'].includes(e.target.id)) checkRace(); });
document.addEventListener('input', e => { if (e.target.id === 'rkm') { nameRace(); checkRace(); } });
const nameRace = () => { const d = raceKm(), n = $('#rn'); if (K.okDist(d) && (n.value === C.set.name || /^(\d+(,\d)? км|Полумарафон|Марафон)$/.test(n.value))) n.value = K.distName(d); };
addEventListener('hashchange', () => { const h = location.hash.slice(1); if (V[h] && h !== tab) { tab = h; draw(true); } });
let seenDay = localDay(); document.addEventListener('visibilitychange', () => { if (document.hidden) return; if (seenDay !== localDay()) { seenDay = localDay(); wk = null; pick = null; if (sheet) close(); draw(true); } if (st.mode === 'garmin' && (!live || Date.now() - live.at > 6e5)) refresh(); });
new ResizeObserver(() => { if (C) { charts(); paint(); } }).observe($('.phone'));
{ const h = location.hash.slice(1); if (V[h]) tab = h; draw(true); if (!st.seen) open('hi'); else if (!st.toured && st.mode === 'demo') tour(0); if (st.mode === 'garmin' && (!live || Date.now() - live.at > 6e5)) refresh(); }
if ('serviceWorker' in navigator && !PREVIEW) navigator.serviceWorker.register('/sw.js').catch(() => {});
