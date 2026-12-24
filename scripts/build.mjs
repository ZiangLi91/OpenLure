// 打包成一个可以直接双击打开的 HTML 文件：dist/OpenLure.html
import { build } from 'esbuild';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
const root = new URL('../', import.meta.url), at = p => new URL(p, root), text = p => readFile(at(p), 'utf8');
const safe = s => s.replaceAll('</script', '<\\/script').replaceAll('<!--', '<\\!--');
const bundle = async entry => safe((await build({ entryPoints: [at(entry).pathname], bundle: true, minify: true, write: false, format: 'iife', target: 'es2022', legalComments: 'none', define: { 'import.meta.url': '"file:///"' }, external: ['module', 'node:*', 'fs', 'path', 'url', 'crypto', 'worker_threads'], logOverride: { 'empty-import-meta': 'silent' } })).outputFiles[0].text);
const notices = safe((await text('THIRD_PARTY_NOTICES.md')).replaceAll('*/', '* /'));
const [main, worker, wasm] = await Promise.all([bundle('src/view/main.js'), bundle('src/view/worker.js'), readFile(at('node_modules/manifold-3d/manifold.wasm'))]);
const parts = { CSS: await text('src/style.css'), BASIS: await text('src/basis.html'), WORKER: worker, WASM: gzipSync(wasm, { level: 9 }).toString('base64'), JS: `/*! OpenLure，MIT 许可证\n${await text('LICENSE')}\n${notices}*/\n${main}` };
let html = await text('src/index.html');
for (const k in parts) html = html.replace(`/*${k}*/`, () => parts[k]);
await mkdir(at('dist/'), { recursive: true });
await writeFile(at('dist/OpenLure.html'), html);
console.log('dist/OpenLure.html', (html.length / 1e6).toFixed(2), 'MB');
