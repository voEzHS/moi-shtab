// Канал до Garmin. Браузеру Garmin напрямую не отвечает, поэтому запрос идёт через наш сервер, но уже зашифрованным:
// TLS начинается здесь, на телефоне, и заканчивается в Garmin. Сервер видит только поток шифра, ключ и данные прочитать не может.
const HOST = 'personal.connectapi.garmin.com', DEV = document.documentElement.dataset.dev === '1';
let ready;
const fail = code => Object.assign(new Error(code), { code });
async function start() {
  let r; try { r = await fetch('/healthz', { cache: 'no-store', signal: AbortSignal.timeout(90000) }); } catch { throw fail('net'); } if (!r.ok) throw fail('net'); // бесплатный сервер мог уснуть, сначала будим
  const { libcurl } = await import('./vendor/libcurl.mjs'); libcurl.logger = () => {}; libcurl.stderr = () => {};
  await libcurl.load_wasm('/vendor/libcurl.wasm'); libcurl.transport = 'wsproxy'; libcurl.set_websocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/tunnel/`); return libcurl;
}
export async function garminFetch(path, init = {}) {
  if (DEV) return fetch('/dev-garmin' + path, init);
  let c; try { c = await (ready ??= start()); } catch (e) { ready = undefined; throw e?.code ? e : fail('net'); }
  const go = () => Promise.race([c.fetch(`https://${HOST}${path}`, init), new Promise((_, no) => setTimeout(() => no(fail('net')), 40000))]);
  try { return await go(); } catch { try { return await go(); } catch { throw fail('net'); } } // телефон засыпал, соединение могло оборваться: пробуем второй раз
}
