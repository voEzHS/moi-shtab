// Готовит то, что нужно телефону: шифрованный канал до Garmin и чтение файлов тренировок. Запускается сам после npm ci.
import { build } from 'esbuild';
import { mkdirSync, copyFileSync } from 'node:fs';
const out = new URL('./public/vendor/', import.meta.url).pathname; mkdirSync(out, { recursive: true });
for (const f of ['libcurl.mjs', 'libcurl.wasm']) copyFileSync(new URL('./node_modules/libcurl.js/' + f, import.meta.url).pathname, out + f);
await build({ stdin: { contents: "export { Decoder, Stream } from '@garmin/fitsdk'; export { unzipSync } from 'fflate';", resolveDir: new URL('.', import.meta.url).pathname }, bundle: true, minify: true, format: 'esm', target: 'es2021', outfile: out + 'fit.js', legalComments: 'none' });
