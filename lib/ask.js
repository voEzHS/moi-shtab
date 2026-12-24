// Вопрос ИИ-тренеру. Нужна переменная ANTHROPIC_API_KEY. Без неё приложение отвечает по своим правилам.
export class Err extends Error { constructor(code, status) { super(code); this.code = code; this.status = status; } }
import { prompt, tidy } from '../public/coach.js';
export async function ask({ facts, talk }) {
  const key = process.env.ANTHROPIC_API_KEY; if (!key) throw new Err('no_ai', 503);
  if (!facts || typeof facts !== 'object' || !Array.isArray(talk) || !talk.length) throw new Err('bad_request', 400);
  const t = talk.slice(-10).map(m => ({ me: !!m?.me, t: String(m?.t ?? '').slice(0, 800) })), text = prompt(facts, t); if (text.length > 30000) throw new Err('too_big', 413);
  let r; try { r = await fetch((process.env.ANTHROPIC_BASE_URL || 'https://api.anthropic.com') + '/v1/messages', { method: 'POST', headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' }, body: JSON.stringify({ model: process.env.ASK_MODEL || 'claude-sonnet-5-6', max_tokens: 1500, messages: [{ role: 'user', content: text }] }), signal: AbortSignal.timeout(45000) }); } catch { throw new Err('ai_down', 502); }
  if (!r.ok) { console.error('ИИ ответил кодом', r.status); throw new Err(r.status === 429 ? 'ai_busy' : 'ai_down', 502); }
  try { const s = ((await r.json()).content || []).map(b => b.text || '').join(''); return tidy(JSON.parse(s.slice(s.indexOf('{'), s.lastIndexOf('}') + 1))); } catch { throw new Err('ai_down', 502); }
}
