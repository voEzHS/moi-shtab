// Расчёты без экрана: даты, темпы, план, готовность, прогноз. Проверяются тестами в test/.
export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export const median = a => { const s = a.filter(Number.isFinite).sort((x, y) => x - y), n = s.length; return n ? (n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2) : null; };
const half = x => Math.round(x * 2) / 2;

// День хранится целым числом: сколько суток прошло с 1970-01-01. Часовой пояс сюда не попадает.
export const toDay = iso => { const [y, m, d] = iso.slice(0, 10).split('-').map(Number); return Date.UTC(y, m - 1, d) / 864e5; };
export const toIso = i => new Date(i * 864e5).toISOString().slice(0, 10);
export const localDay = (d = new Date()) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5;
export const dow = i => (((i + 3) % 7) + 7) % 7; // понедельник = 0
export const monday = i => i - dow(i);

// Формулы Дэниелса: связь скорости, времени и аэробной мощности.
const cost = v => -4.6 + .182258 * v + .000104 * v * v;
const share = min => .8 + .1894393 * Math.exp(-.012778 * min) + .2989558 * Math.exp(-.1932605 * min);
export const vdotOf = (km, sec) => cost(km * 1000 / (sec / 60)) / share(sec / 60);
export const paceAt = (vd, part) => { const c = -4.6 - vd * part, v = (-.182258 + Math.sqrt(.182258 ** 2 - 4 * .000104 * c)) / (2 * .000104); return 60000 / v; };
export const raceTime = (vd, km) => { let a = km * 120, b = km * 900; for (let j = 0; j < 50; j++) { const m = (a + b) / 2; if (vdotOf(km, m) > vd) a = m; else b = m; } return (a + b) / 2; };
export const paces = vd => { const p = { E: paceAt(vd, .67), T: paceAt(vd, .88), I: paceAt(vd, .975), R: paceAt(vd, .6) }; return { p, band: { E: [paceAt(vd, .72), paceAt(vd, .62)], T: [p.T - 4, p.T + 5], I: [p.I - 4, p.I + 4], R: [p.R - 10, p.R + 20] } }; };

// Форма по пробежкам: сколько сил уходит на темп, видно по пульсу.
export const isRun = r => /(^|_)(running|run)$/.test(r.type || '') && !(r.km < .3); // и virtual_run, и trail_running
export const runVdot = (r, hrMax, hrRest) => {
  if (!isRun(r) || !r.km || r.km < 3 || !r.t || r.t < 900 || !r.h || !hrMax || !hrRest || hrMax - hrRest < 60) return null;
  const x = (r.h - hrRest) / (hrMax - hrRest); if (x < .55 || x > .87) return null;
  const vd = cost(r.km * 1000 / (r.t / 60)) / (x * .97 + .03); return vd > 20 && vd < 85 ? vd : null;
};
export const fitness = (runs, day, hrMax, hrRest) => {
  const near = runs.filter(r => isRun(r) && r.day <= day);
  const mid = median(near.filter(r => r.day > day - 28).map(r => runVdot(r, hrMax, hrRest)));
  const best = near.filter(r => r.day > day - 56 && r.km >= 3 && r.t > 600).map(r => vdotOf(r.km, r.t)).filter(v => v > 15 && v < 85);
  // Забег в полную силу поднимает оценку, но не больше чем на 12%: иначе одна запись из машины сломает прогноз.
  const sane = mid ? best.filter(v => v < mid * 1.12) : best, low = sane.length ? Math.max(...sane) : null;
  return mid && low ? Math.max(mid, low) : mid || low;
};

export const mk = (t, name, seg, note) => ({ t, name, seg: seg || [], km: Math.round((seg || []).reduce((a, s) => a + s.km, 0) * 10) / 10, note: note || '' });
export const easy = (km, name) => mk('easy', name || 'Лёгкая пробежка', [{ k: 'E', km }], 'Темп, при котором можно спокойно говорить.');
export const rest = name => mk('rest', name || 'Отдых', [], 'Форма растёт, когда вы восстанавливаетесь.');
const strength = () => mk('str', 'Силовая, 30 минут', [], 'Ноги, корпус, стопы. Без тяжёлых весов.');
const intervals = n => { const s = [{ k: 'E', km: 2 }]; for (let j = 0; j < n; j++) s.push({ k: 'I', km: 1 }, { k: 'R', km: .4 }); s.push({ k: 'E', km: 1.2 }); return mk('q', `Быстро: ${n} раз${n > 4 ? '' : 'а'} по 1\u00a0км`, s, 'Такая тренировка поднимает скорость.'); };
const tempo = km => mk('q', `Быстро: ${String(km).replace('.', ',')}\u00a0км подряд`, [{ k: 'E', km: 2 }, { k: 'T', km }, { k: 'E', km: 1.5 }], 'Такая тренировка учит держать темп старта.');

export const distName = km => ({ 5: '5 км', 10: '10 км', 21.1: 'Полумарафон', 42.2: 'Марафон' })[km] || String(km).replace('.', ',') + ' км';
export const exact = km => km === 21.1 ? 21.0975 : km === 42.2 ? 42.195 : km;

// Из дней бега: длинная пробежка там, где попросили, быстрая как можно дальше от неё, силовая не накануне тяжёлых дней.
export function layout(days = [1, 3, 5, 6], longDay = 6) {
  const run = [...new Set(days)].sort(), long = run.includes(longDay) ? longDay : run[run.length - 1], far = d => Math.min((d - long + 7) % 7, (long - d + 7) % 7);
  const q = run.filter(d => d !== long).sort((a, b) => far(b) - far(a))[0], off = [0, 1, 2, 3, 4, 5, 6].filter(d => !run.includes(d));
  const gym = off.length > 1 ? off.find(d => ![q, long].includes((d + 1) % 7) && (d + 6) % 7 !== long) ?? off.find(d => ![q, long].includes((d + 1) % 7)) : undefined;
  return { run, long, q, gym };
}

// Что нужно уметь к старту: самая длинная пробежка и километры в неделю.
// Марафон: по обзору 92 планов (Knopp и др., 2024) у планов с малым объёмом в среднем 43 км в неделю и самая длинная около 31 км.
// Остальные дистанции: обычная тренерская практика для любителей.
const ANCHOR = [5, 10, 21.1, 42.2], NEED = { 5: { long: 9, week: 22 }, 10: { long: 12, week: 28 }, 21.1: { long: 18, week: 36 }, 42.2: { long: 30, week: 45 } };
// Своя дистанция, например 15 или 30 км: всё берём между двумя соседними обычными.
export const okDist = d => typeof d === 'number' && d >= 3 && d <= 42.2;
const near = d => ANCHOR.reduce((a, b) => Math.abs(b - d) < Math.abs(a - d) ? b : a), between = (d, f) => { if (d <= 5) return f(5); const j = Math.max(1, ANCHOR.findIndex(a => a >= d)), a = ANCHOR[j - 1], b = ANCHOR[j]; return f(a) + (f(b) - f(a)) * (d - a) / (b - a); };
export const need = d => NEED[d] || { long: Math.round(between(d, a => NEED[a].long)), week: Math.round(between(d, a => NEED[a].week)) };
const far = d => clamp((d - 21.1) / 21.1, 0, 1); // насколько это уже марафон: от 0 до 1
const QUAL = { 5: 'IIT', 10: 'ITI', 21.1: 'TI', 42.2: 'TTI' }, QSPEED = { 5: 'I', 10: 'I', 21.1: 'ITI', 42.2: 'TI' };

// set: {race, dist, start, base, longest, days, longDay, focus, now}. race и start — номера дней, start всегда понедельник.
// now: {w, km, long, ratio} — что вышло на деле к началу текущей недели. От этого план считается дальше.
export function makePlan(set) {
  const N = Math.max(1, (monday(set.race) - set.start) / 7 + 1), M = set.dist > 32, taper = Math.min(N, M ? 3 : set.dist > 20 ? 2 : 1), W = N - taper, req = need(set.dist);
  const peakW = Math.round(W * .22), devW = Math.round(W * .33), baseW = W - peakW - devW;
  const phases = [['Привыкаем', baseW, 'Больше лёгкого бега, тело привыкает к нагрузке.'], ['Ускоряемся', devW, 'Растут и длинные пробежки, и скорость.'], ['Репетируем', peakW, 'Самые длинные пробежки, кусочки в темпе старта.'], ['Отдыхаем', taper, 'Бега меньше, чтобы выйти на старт свежим.']].filter(p => p[1] > 0);
  const phaseAt = w => { let c = 0; for (const p of phases) { if (w < c + p[1]) return p; c += p[1]; } return phases[phases.length - 1]; };
  const base = clamp(set.base || 20, 12, 90), cap = M ? 62 : set.dist > 20 ? 56 : 46, top = Math.max(base, Math.min(cap, base * Math.min(3, 1 + .075 * W))), long0 = clamp(set.longest || base * .36, 5, req.long), step = M ? 2 : 1.5, part = M ? .55 : .45;
  const light = w => w % 4 === 3 && w < W - 1; // каждая четвёртая неделя легче
  const curve = (w0, v0, l0, hold) => { const out = []; let v = v0, l = l0; for (let w = w0; w < W; w++) { if (w > w0 || !hold) { const left = Math.max(1, W - w); if (w > w0) v = Math.min(top, Math.max(v, Math.min(v * 1.09, v + (top - v) / left))); if (w > w0 && !light(w)) l = Math.min(req.long, l + step); } const V = light(w) ? v * .85 : v; out[w] = { v: V, l: Math.min(light(w) ? l * .75 : l, V * part) }; } return out; };
  const wk = curve(0, base, long0), n = set.now; let eased = false, raised = false;
  if (n && n.w > 0 && n.w < W && n.km > 0) { const v0 = clamp(n.km * (n.ratio < .7 ? 1 : 1.1), 10, wk[n.w].v / (light(n.w) ? .85 : 1) * (n.over > 1.1 ? 1.12 : 1)), l0 = clamp(n.long + (n.ratio < .7 ? 0 : step), 5, req.long), c = curve(n.w, v0, Math.min(l0, Math.max(long0, wk[n.w].l / (light(n.w) ? .75 : 1))), true); eased = c[n.w].v < wk[n.w].v * .92; raised = c[n.w].v > wk[n.w].v * 1.03; for (let w = n.w; w < W; w++) wk[w] = c[w]; }
  const best = wk.length ? wk[wk.length - 1] : { v: base, l: long0 }, reach = wk.length ? Math.max(...wk.map(x => x.l)) : long0;
  for (let j = 0; j < taper; j++) wk.push({ v: best.v * [.72, .55, .4][j], l: M ? [reach * .62, reach * .4, 0][j] : reach * .6 });
  const L = layout(set.days, set.longDay), easies = Math.max(1, L.run.length - 2), seqAt = w => (set.focus === 'speed' && w >= (n?.w ?? 0) ? QSPEED : QUAL)[near(set.dist)];
  const day = i => {
    const left = set.race - i; if (left < 0) return rest('Отдых после старта');
    if (left === 0) return mk('race', distName(set.dist), [{ k: 'G', km: set.dist }], 'День старта.');
    if (left < 7) return left === 5 ? easy(5) : left === 3 ? easy(4, 'Легко, с ускорениями') : rest();
    const w = Math.floor((i - set.start) / 7), d = dow(i), x = wk[w]; if (w < 0 || !x) return rest();
    if (d === L.gym) return strength(); if (!L.run.includes(d)) return rest();
    const lk = Math.max(5, half(x.l)), more = Math.max(6, x.v - lk), ph = phaseAt(w)[0];
    if (d === L.long) {
      const fast = ph === 'Репетируем' && set.dist > 20 && !light(w) && (W - w) % 2 === 1 ? half(clamp(lk * (M ? .35 : .28), 3, 10)) : 0;
      return fast ? mk('long', `Длинная, последние ${String(fast).replace('.', ',')} км быстрее`, [{ k: 'E', km: half(lk - fast) }, { k: 'G', km: fast }], 'Конец пробежки в темпе старта: репетиция финиша.') : mk('long', 'Длинная пробежка', [{ k: 'E', km: lk }], 'Не спешите: здесь важно время на ногах.');
    }
    if (d !== L.q) return easy(clamp(half(more * .6 / easies), 3, 12));
    const q = more * .42; if (x.v < 18) return easy(Math.max(3, half(q)), 'Легко, с ускорениями');
    const seq = seqAt(w); return seq[w % seq.length] === 'I' ? intervals(clamp(Math.round((q - 3.2) / 1.4), 3, 6)) : tempo(clamp(half(q - 3.5), 3, M ? 12 : 8));
  };
  return { N, W, phases, day, phaseOf: phaseAt, reach: Math.max(5, half(reach)), top: best.v, eased, raised, need: req };
}
// Факт против плана за один день: more — заметно больше, less — заметно меньше, miss — пропуск.
export const mark = (planned, ran, past) => ran ? !planned ? 'extra' : ran >= planned * 1.25 && ran - planned >= 1.5 ? 'more' : ran <= planned * .75 && planned - ran >= 1 ? 'less' : 'done' : planned && past ? 'miss' : null;
// Быстрая реакция на вчера и сегодня. Недели пересчитывает makePlan, здесь только ближайшие дни.
export function react({ today, plan, ran, race }) {
  const o = {}, hard = i => ['q', 'long', 'race'].includes(plan(i).t), src = ran(today) ? today : today - 1, to = src + 1; if (race - today <= 9) return { o };
  const p = plan(src).km, r = ran(src), m = mark(p, r, true), t = plan(to);
  if (r >= 5 && (m === 'more' || (m === 'extra' && (r >= 8 || hard(to)))) && t.km) { o[to] = t.t === 'long' ? { ...t, seg: [{ k: 'E', km: half(t.km * .7) }], km: half(t.km * .7), name: 'Длинная пробежка, короче' } : easy(Math.max(3, half(Math.min(5, t.km * .7)))); return { o, k: 'more', day: src, to, extra: r - p }; }
  // Длинную переносим, только если в остальном человек бегал. После перерыва сначала мягкий возврат.
  let had = 0, want = 0; for (let i = today - 7; i < today; i++) { had += ran(i); if (plan(i).t !== 'long') want += plan(i).km; } if (had < want * .5 || !had) return { o };
  for (const j of [1, 2]) { const d = today - j, w = plan(d); if (w.t !== 'long' || ran(d) >= w.km * .6 || ran(today) || (j === 2 && ran(today - 1) >= 5)) continue; for (const x of [today, today + 1]) if (x - d <= 2 && !hard(x) && !hard(x + 1) && !(x === today + 1 && hard(today))) { const k = half(w.km * .85); o[x] = { ...easy(k), t: 'long', name: 'Длинная пробежка', note: 'Перенесли с пропущенного дня и чуть сократили.' }; return { o, k: 'long', day: d, to: x }; } }
  return { o };
}
// Успеваем ли подготовиться безопасно. Если нет, ищем ближайшую дату, к которой успеем.
export function feasible(set, plan = makePlan(set)) {
  const r = plan.reach / plan.need.long, state = r >= .88 ? 'ok' : r >= .72 ? 'tight' : 'no'; if (state === 'ok') return { state };
  for (let n = plan.N + 1; n <= 45; n++) { const race = set.start + n * 7 - 1; if (makePlan({ ...set, race, now: undefined }).reach / plan.need.long >= .88) return { state, race }; }
  return { state };
}

// Прогноз. Формулы по скорости обещают слишком хорошее время тем, кто мало бегает, особенно на марафоне
// (Vickers и Vertosick, 2016: у половины любителей ошибка от 10 минут). Поэтому добавляем нехватку объёма и длинных пробежек. Коэффициенты: наша оценка.
export function forecast(vd, dist, week, long) {
  const n = need(dist), lack = 1 - .5 * clamp(week / n.week, 0, 1) - .5 * clamp(long / n.long, 0, 1);
  return raceTime(vd, exact(dist)) * (1 + .03 * far(dist) + between(dist, a => ({ 5: .01, 10: .02, 21.1: .05, 42.2: .14 })[a]) * lack);
}
// Куда придём к старту, если держаться плана: чуть выше форма и столько бега, сколько в плане.
// Обещаем только 70% расчётного улучшения: жизнь вмешивается в любой план.
export const projected = (vd, dist, plan, weeks, now) => { const best = forecast(vd * (1 + clamp(weeks * .002, 0, .03)), dist, plan.top, plan.reach); return now ? now - Math.max(0, now - best) * .7 : best; };

// Слабое звено: чего сильнее всего не хватает до цели. От этого зависят и слова, и сами тренировки.
export function diagnose({ runs, today, dist, goal, vd, week, long, ratio, energy, left }) {
  const n = need(dist), want = vdotOf(exact(dist), goal / (1 + .03 * far(dist)));
  const speed = vd ? clamp(1 - (want - vd) / want / .12, .04, 1) : null, stamina = clamp(.6 * long / n.long + .4 * week / n.week, .04, 1), rhythm = ratio === null ? null : clamp(ratio, .04, 1);
  let key = speed !== null && 1 - speed > 1 - stamina ? 'speed' : 'stamina';
  if ((speed === null || speed > .92) && stamina > .92) key = 'keep';
  if (rhythm !== null && rhythm < .6) key = 'rhythm'; if (energy !== null && energy < 52) key = 'recover'; if (left <= (dist > 32 ? 20 : 13)) key = 'fresh';
  return { key, speed, stamina, rhythm };
}

// Ступени к старту: каждая новая самая длинная пробежка. Показываем самое большее четыре.
export function stairs(plan, set, longest) {
  const all = []; let m = Math.max(0, longest || 0); for (let i = set.start; i < set.race; i++) { const w = plan(i); if (w.t === 'long' && w.km > m + .4) { m = w.km; all.push({ day: i, km: w.km }); } }
  if (all.length <= 3) return all; const pick = [0, .5, 1].map(f => Math.round(f * (all.length - 1))); return [...new Set(pick)].map(k => all[k]);
}

// Готовность. Чего часы не прислали, то в расчёт не входит.
// Обычное для человека: середина за 28 дней. Меньше пяти ночей это ещё не «обычное», тогда не сравниваем.
export const baselines = (days, today) => { const f = k => { const p = days.filter(d => d.day < today && d.day >= today - 28 && Number.isFinite(d[k])).map(d => d[k]); return p.length >= 5 ? median(p) : NaN; }; return { hrv: f('hrv'), rhr: f('rhr') }; };
// Одна ночь HRV прыгает сама по себе, поэтому, если Garmin уже дал статус за неделю, он держит оценку в своих границах.
const hrvPart = (d, b) => { if (!Number.isFinite(d.hrv)) return null; const x = b.hrv ? clamp(80 + (d.hrv / b.hrv - 1) * 200, 3, 100) : null, lim = { BALANCED: [70, 100], UNBALANCED: [35, 75], LOW: [10, 50], POOR: [3, 30] }[d.hrvSt]; return lim ? clamp(x ?? (lim[0] + lim[1]) / 2, ...lim) : x; };
// Красные флаги. Если хоть один поднят, «сил много» не бывает: иначе показатель говорит «сбавьте», а главный экран зовёт на быструю тренировку.
export const flags = (d, b) => ({ sleep: d.sl < 360 || d.score < 50, rhr: !!b.rhr && d.rhr >= b.rhr + 7, hrv: d.hrvSt ? ['LOW', 'POOR'].includes(d.hrvSt) : !!b.hrv && d.hrv < b.hrv * .8, bb: d.bb < 40 });
export function readiness(d, b, feel = 0, legs = 0) {
  if (!d) return null;
  const has = Number.isFinite, part = [
    has(d.sl) ? clamp(has(d.score) ? d.sl / 450 * 60 + d.score * .4 : d.sl / 450 * 100, 0, 100) : null, // длина сна и оценка Garmin
    hrvPart(d, b),
    has(d.rhr) && b.rhr ? clamp(85 - (d.rhr - b.rhr) * 7, 3, 100) : null,
    has(d.bb) ? clamp(d.bb, 0, 100) : null];
  const wt = [.35, .25, .2, .2]; let s = 0, w = 0; part.forEach((p, j) => { if (p !== null) { s += p * wt[j]; w += wt[j]; } });
  if (w < .35) return { score: null, part, level: null };
  let x = s / w + [0, -12, -5, 0, 3][feel] + [0, 0, -8][legs]; const sick = has(d.rhr) && b.rhr && d.rhr >= b.rhr + 10; if (Object.values(flags(d, b)).some(Boolean)) x = Math.min(x, 74); if (sick) x = Math.min(x, 38);
  const score = Math.round(clamp(x, 1, 100)); return { score, part, sick: !!sick, level: score >= 75 ? 2 : score >= 40 ? 1 : 0 };
}

// Перестройка плана. Возвращает только изменённые дни. День старта не трогаем никогда.
export function rebuild(kind, { today, plan, race, trip = [], zone = '', pain = 0, doneToday = false }) {
  const o = {}, soft = ['easy', 'long', 'q'];
  let title = '', why = '';
  if (kind === 'light') { o[today] = easy(Math.min(5, Math.max(3, plan(today).km))); title = 'Сегодня полегче'; why = 'Догонять потом не нужно. Остальная неделя прежняя.'; }
  if (kind === 'short') { o[today] = mk('easy', 'Короткий бег с ускорениями', [{ k: 'E', km: Math.min(4.5, plan(today).km || 4.5) }], 'В конце 6 ускорений по 20 секунд.'); title = 'Есть только полчаса'; why = 'Скорость поддержим ускорениями, этого достаточно.'; }
  if (kind === 'move') { const w = plan(today), n = plan(today + 1); o[today] = rest(); o[today + 1] = w; if (w.t === 'q' && plan(today + 2).km > 4 && plan(today + 2).t === 'easy') o[today + 2] = easy(4); if (w.t === 'q' && plan(today + 2).t !== 'easy' && plan(today + 2).km) o[today + 2] = easy(Math.min(6, plan(today + 2).km)); title = 'Перенести на завтра'; why = n.km ? `Завтрашний «${n.name.toLowerCase()}» пропускаем: две тренировки подряд не нужны.` : 'Следующие дни подстроили, чтобы ноги успели отдохнуть.'; }
  if (kind === 'skip') { o[today] = rest('Пропуск'); title = 'Пропустить сегодня'; why = 'Догонять не нужно. План идёт дальше как шёл.'; }
  if (kind === 'ill') { for (let j = 0; j < 3; j++) o[today + j] = rest('Отдых, болезнь'); o[today + 3] = rest('Прогулка, если лучше'); for (let i = today + 4; i < today + 11; i++) { const w = plan(i); if (soft.includes(w.t)) o[i] = easy(half(clamp(w.km * .6, 3, 7))); } title = 'Болезнь'; why = 'После отдыха неделя мягкая, быстрый бег вернём позже. Если есть температура, сначала к врачу.'; }
  if (kind === 'back') { for (let i = today; i < today + 8; i++) { const w = plan(i); if (soft.includes(w.t)) o[i] = easy(half(clamp(w.km * .6, 3, 7))); } title = 'Мягкий возврат'; why = 'Неделю бегаем легко и понемногу, потом возвращаемся к плану.'; }
  if (kind === 'trip') {
    const T = trip, longs = [];
    for (const i of T) { const w = plan(i); if (w.t === 'race') continue; if (w.t === 'long') longs.push(w); o[i] = w.km ? easy(Math.min(3, w.km), 'Короткий бег в поездке') : w.t === 'str' ? rest() : w; }
    const at = i => o[i] || plan(i); let ok = true;
    for (const w of longs) { let put = false; for (let i = today + 1; i < today + 11 && !put; i++) if (!T.includes(i) && race - i > 7 && ['rest', 'str', 'easy'].includes(at(i).t) && !['q', 'long'].includes(at(i - 1).t) && !['q', 'long'].includes(at(i + 1).t)) { o[i] = w; put = true; } ok = ok && put; }
    title = 'Занятые дни'; why = 'В поездке хватит 20 минут легко.' + (longs.length ? ok ? ' Длинную пробежку поставили на ближайший свободный день.' : ' Длинную пробежку пропускаем: подходящего дня рядом нет.' : '');
  }
  if (kind === 'pain') { const n = pain === 2 ? 5 : 2; for (let j = 0; j < n; j++) if (plan(today + j).t !== 'rest') o[today + j] = rest(pain === 2 ? 'Отдых до осмотра' : 'Без бега: велосипед или бассейн'); title = 'Боль: ' + zone.toLowerCase(); why = pain === 2 ? 'При такой боли бегать нельзя. Покажитесь врачу, план подождёт.' : 'Два дня без ударной нагрузки. Если не пройдёт, нужен врач.'; }
  if (doneToday) delete o[today];
  for (const i in o) if (+i >= race || JSON.stringify(o[i]) === JSON.stringify(plan(+i))) delete o[i];
  if (race - today <= 14 && ['ill', 'pain'].includes(kind)) why += ' До старта меньше двух недель: бежать ли его, лучше решить с врачом.';
  return { o, title, why };
}

// Раскладка на старт. careful — первые километры чуть медленнее, вторая половина чуть быстрее.
export function splits(dist, goal, careful) {
  const D = exact(dist), step = dist <= 5 ? 1 : dist <= 10 ? 2 : 5, seg = []; for (let k = 0; k < D - .01; k += step) seg.push(Math.min(step, D - k));
  const p = goal / D, first = seg[0], back = seg.slice(Math.ceil(seg.length / 2)).reduce((a, b) => a + b, 0), from = Math.ceil(seg.length / 2);
  let t = 0, k = 0; return seg.map((s, j) => { const q = p + (careful ? j === 0 ? 5 : j >= from ? -5 * first / back : 0 : 0); t += q * s; k += s; return { km: k, end: j === seg.length - 1, pace: q, time: t }; });
}

// Что приложение замечает само. Каждая находка считается только из данных владельца.
const med = a => median(a.map(x => x ?? NaN));
// После хорошего сна бежится легче? Сравниваем форму в пробежках после 7+ часов сна и после короткого.
export function sleepEffect(runs, days, hrMax, hrRest) {
  const sl = new Map(days.map(d => [d.day, d.sl])), a = [], b = [];
  for (const r of runs) { const v = runVdot(r, hrMax, hrRest), s = sl.get(r.day); if (v && s) (s >= 420 ? a : b).push(v); }
  if (a.length < 5 || b.length < 5) return null; const sec = Math.round(paceAt(median(b), .67) - paceAt(median(a), .67));
  return sec >= 4 ? { sec, good: a.length, bad: b.length } : null;
}
// Одно самое важное предупреждение на сегодня или null.
export function alarm({ runs, days, today, b, since }) {
  const R = runs.filter(isRun).filter(r => r.day <= today), last = R.length ? Math.max(...R.map(r => r.day)) : null, day = i => days.find(d => d.day === i) || {}, three = [0, 1, 2].map(j => day(today - j)), sum = (a, z) => R.filter(r => r.day > a && r.day <= z).reduce((x, r) => x + r.km, 0);
  const gap = Math.min(today - (last ?? -1e9), today - since); if (gap >= 8) return { k: 'gap', n: gap };
  if (b.rhr && three.every(d => d.rhr >= b.rhr + 4)) return { k: 'pulse', n: Math.round(med(three.map(d => d.rhr)) - b.rhr) };
  if (three.every(d => d.sl && d.sl < 390)) return { k: 'sleep' };
  const wk = sum(today - 7, today), was = sum(today - 35, today - 7) / 4; if (was >= 10 && wk > was * 1.5 && wk > 20) return { k: 'jump', n: Math.round((wk / was - 1) * 100) };
  return null;
}
// Лёгкие пробежки бегают слишком быстро: самая частая ошибка любителей.
export const rushing = (runs, plan, today, fast) => { const e = runs.filter(r => isRun(r) && r.day > today - 28 && r.day <= today && plan(r.day).t === 'easy' && r.km >= 2); return e.length >= 4 && e.filter(r => r.t / r.km < fast - 4).length > e.length / 2; };
