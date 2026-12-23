// Сборка игры: src/ → public/ (index.html, app.js, fonts.css, models/, audio/)
import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync, existsSync, copyFileSync, readdirSync, rmSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'public');
mkdirSync(out, { recursive: true });
const dev = process.argv.includes('--dev');

// --- шрифты: woff2 из @fontsource → data: URI (страница не зависит от внешних серверов)
const FONTS = [
  ['Fira Sans', 'fira-sans', [[500, 'normal'], [600, 'normal'], [700, 'normal'], [800, 'normal'], [700, 'italic'], [800, 'italic'], [900, 'italic']]],
  ['Oswald', 'oswald', [[600, 'normal'], [700, 'normal']]],
  ['Pacifico', 'pacifico', [[400, 'normal']]],
];
const RANGES = {
  cyrillic: 'U+0301,U+0400-045F,U+0490-0491,U+04B0-04B1,U+2116',
  latin: 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD',
};
let css = '';
for (const [family, pkg, faces] of FONTS) {
  for (const [w, st] of faces) {
    for (const sub of ['cyrillic', 'latin']) {
      const f = join(root, 'node_modules/@fontsource', pkg, 'files', `${pkg}-${sub}-${w}-${st}.woff2`);
      if (!existsSync(f)) { console.warn('нет шрифта', f); continue; }
      const b64 = readFileSync(f).toString('base64');
      css += `@font-face{font-family:'${family}';font-style:${st};font-weight:${w};font-display:block;src:url(data:font/woff2;base64,${b64}) format('woff2');unicode-range:${RANGES[sub]}}\n`;
    }
  }
}
writeFileSync(join(out, 'fonts.css'), css);

const stamp = new Date().toISOString().slice(0, 16).replace('T', ' ');
await build({
  entryPoints: [join(root, 'src/js/main.js')],
  bundle: true,
  format: 'iife',
  target: 'es2020',
  minify: !dev,
  sourcemap: dev ? 'inline' : false,
  outfile: join(out, 'app.js'),
  define: { __BUILD__: JSON.stringify(stamp), __VERSION__: JSON.stringify(JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version) },
  logLevel: 'info',
});

let html = readFileSync(join(root, 'src/index.html'), 'utf8');
const style = readFileSync(join(root, 'src/style.css'), 'utf8');
// номер сборки для ссылок app.js?v=… и fonts.css?v=…: по содержимому — браузер не отдаст старую версию
const hash = (b) => createHash('sha1').update(b).digest('hex').slice(0, 10);
const introJs = join(root, 'src/static/intro.js'); // заставка по ссылке ?intro (0.23.0): её правка тоже меняет номер сборки
const buildId = hash(Buffer.concat([readFileSync(join(out, 'app.js')), Buffer.from(css), Buffer.from(style), Buffer.from(html), existsSync(introJs) ? readFileSync(introJs) : Buffer.alloc(0)]));
html = html.replace('/*STYLE*/', style).replace(/__BUILD__/g, stamp).replace(/__BUILD_ID__/g, buildId);
writeFileSync(join(out, 'index.html'), html);

// модели из Tripo: сетки и текстуры (взяты из игры «Такси»)
const md = join(root, 'assets/models');
// у кого игра всегда берёт полную текстуру (FOLK_HI в folk.js), уменьшенные копии не выкладываем; убранное из assets убирается и здесь.
// Меньше файлов — не роскошь: в одной версии артефакта их не больше 512
const HI = new Set([...readFileSync(join(root, 'src/js/folk.js'), 'utf8').match(/FOLK_HI = \{([^}]*)\}/)[1].matchAll(/'([\w-]+)'/g)].map((m) => m[1]));
if (existsSync(md)) {
  mkdirSync(join(out, 'models'), { recursive: true });
  const take = readdirSync(md).filter((f) => (/\.(mesh\.json|webp)$/.test(f) || f === 'mocap.json') && !(/\.m?s\.webp$/.test(f) && HI.has(f.replace(/\.m?s\.webp$/, ''))));
  for (const f of readdirSync(join(out, 'models'))) if (!take.includes(f)) rmSync(join(out, 'models', f));
  for (const f of take) copyFileSync(join(md, f), join(out, 'models', f));
}
// звук: дорожка коротких звуков, петли и музыка
const ad = join(root, 'assets/audio');
if (existsSync(ad)) { mkdirSync(join(out, 'audio'), { recursive: true }); for (const f of readdirSync(ad)) if (/\.mp3$/.test(f)) copyFileSync(join(ad, f), join(out, 'audio', f)); }
// сценки-комиксы сюжета (этап 10): кадры WebP 960×720 (tools/comics.py)
const cd = join(root, 'assets/comics');
if (existsSync(cd)) { mkdirSync(join(out, 'comics'), { recursive: true }); for (const f of readdirSync(cd)) if (/\.webp$/.test(f)) copyFileSync(join(cd, f), join(out, 'comics', f)); }
// заставка по ссылке ?intro (0.23.0): виды города (WebP 1920×1080 из движка игры) и заранее размытые фоны кадров (240 px)
const id2 = join(root, 'assets/intro');
if (existsSync(id2)) { mkdirSync(join(out, 'intro'), { recursive: true }); for (const f of readdirSync(id2)) if (/\.webp$/.test(f)) copyFileSync(join(id2, f), join(out, 'intro', f)); }
// статические файлы (значки)
const st = join(root, 'src/static');
if (existsSync(st)) for (const f of readdirSync(st)) copyFileSync(join(st, f), join(out, f));
console.log('Готово:', out);
