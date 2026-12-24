// Вопрос ИИ-тренеру. Модели бесплатные, работают на Groq. Нужна переменная GROQ_API_KEY, без неё приложение отвечает по своим правилам.
export class Err extends Error { constructor(code, status) { super(code); this.code = code; this.status = status; } }
import { prompt, tidy } from '../public/coach.js';
const base = () => process.env.GROQ_BASE_URL || 'https://api.groq.com/openai/v1', keyOf = () => String(process.env.GROQ_API_KEY || '').replace(/["'\s]/g, '');
// У каждой модели свой дневной лимит, поэтому вторая выручает, когда у первой он кончился.
const MODELS = [{ id: 'qwen/qwen3.8-27b', more: { reasoning_effort: 'none', max_completion_tokens: 600 } }, { id: 'openai/gpt-oss-120b', more: { reasoning_effort: 'low', include_reasoning: false, max_completion_tokens: 1200 } }];
const call = (path, ms, body) => fetch(base() + path, { method: body ? 'POST' : 'GET', headers: { authorization: 'Bearer ' + keyOf(), ...(body && { 'content-type': 'application/json' }) }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(ms) });

// Ключ проверяем у самого Groq, чтобы приложение предлагало ИИ только тогда, когда он правда ответит.
let seen = { key: '', until: 0, on: false, list: [] };
export async function ready() {
  const key = keyOf(); if (!key) return false; if (seen.key === key && Date.now() < seen.until) return seen.on;
  try {
    const r = await call('/models', 8000), bad = r.status === 401 || r.status === 403; if (bad) console.error('Groq не принял ключ, код', r.status);
    const list = r.ok ? ((await r.json()).data || []).filter(m => m?.id && m.active !== false).sort((a, b) => (b.created || 0) - (a.created || 0)).map(m => m.id) : seen.list;
    seen = { key, on: !bad, list, until: Date.now() + (r.ok ? 36e5 : 6e4) };
  } catch { seen = { ...seen, key, on: true, until: Date.now() + 3e4 }; }
  return seen.on;
}
// Модели со временем закрывают. Если обеих наших уже нет, берём самую новую разговорную из списка Groq.
const chain = () => { const have = MODELS.filter(m => !seen.list.length || seen.list.includes(m.id)); if (have.length) return have; const id = seen.list.find(x => !/whisper|guard|tts|orpheus|embed|compound|vision/i.test(x)); return id ? [{ id, more: { max_completion_tokens: 1200 } }] : MODELS; };
// Небольшие модели изредка сбиваются на другой язык. Такой ответ не показываем.
const russian = t => !/[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af\u0600-\u06ff]/.test(t) && (t.match(/[а-яё]/gi) || []).length > (t.match(/[a-z]/gi) || []).length;

export async function ask({ facts, talk }) {
  if (!await ready()) throw new Err('no_ai', 503);
  if (!facts || typeof facts !== 'object' || !Array.isArray(talk) || !talk.length) throw new Err('bad_request', 400);
  const t = talk.slice(-6).map(m => ({ me: !!m?.me, t: String(m?.t ?? '').slice(0, 500) })), text = prompt(facts, t); if (text.length > 20000) throw new Err('too_big', 413);
  let why = 'ai_down'; const end = Date.now() + 28000;
  for (const m of chain()) {
    const left = end - Date.now(); if (left < 3000) break;
    try {
      const r = await call('/chat/completions', Math.min(left, 18000), { model: m.id, temperature: .4, response_format: { type: 'json_object' }, messages: [{ role: 'user', content: text }], ...m.more });
      if (!r.ok) { console.error('ИИ', m.id, 'ответил кодом', r.status); if (r.status === 429) why = +r.headers.get('retry-after') > 300 ? 'ask_limit' : 'ai_busy'; if (r.status === 404) seen.until = 0; if (r.status === 401) { seen.on = false; break; } continue; }
      const s = String((await r.json()).choices?.[0]?.message?.content || '').replace(/<think>[\s\S]*?<\/think>/g, ''), a = tidy(JSON.parse(s.slice(s.indexOf('{'), s.lastIndexOf('}') + 1)));
      if (russian(a.t)) return a; console.error('ИИ', m.id, 'ответил не по-русски');
    } catch (e) { console.error('ИИ', m.id, 'не ответил:', e?.name); }
  }
  throw new Err(why, 502);
}
