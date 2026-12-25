// Общие помощники проверок: запуск Chrome без видеокарты (программная отрисовка) и снимки.
import { createRequire } from 'node:module';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
let pw;
try { pw = require('playwright'); } catch { pw = require('/opt/npm-tools/node_modules/playwright'); }
export const root = join(dirname(fileURLToPath(import.meta.url)), '..');
// страница раздаётся по http: с диска (file://) браузер не даёт скачать модели машин
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, normalize } from 'node:path';
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.webp': 'image/webp', '.png': 'image/png', '.json': 'application/json', '.mp3': 'audio/mpeg' };
const pub = join(root, 'public');
const srv = createServer(async (req, res) => {
  try {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname); if (p.endsWith('/')) p += 'index.html';
    const f = normalize(join(pub, p)); if (!f.startsWith(pub)) { res.writeHead(403); res.end(); return; }
    const d = await readFile(f), head = { 'content-type': TYPES[extname(f)] || 'application/octet-stream', 'cache-control': 'no-store', 'accept-ranges': 'bytes' };
    // отдача по частям, как у настоящих хостингов: без неё плеер браузера не умеет перематывать музыку
    const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
    if (m && (m[1] || m[2])) {
      const a = m[1] ? +m[1] : Math.max(0, d.length - +m[2]), b = m[1] && m[2] ? Math.min(+m[2], d.length - 1) : d.length - 1;
      if (a > b || a >= d.length) { res.writeHead(416, { 'content-range': `bytes */${d.length}` }); res.end(); return; }
      res.writeHead(206, { ...head, 'content-range': `bytes ${a}-${b}/${d.length}` }); res.end(d.subarray(a, b + 1)); return;
    }
    res.writeHead(200, head); res.end(d);
  } catch { res.writeHead(404); res.end(); }
});
await new Promise(r => srv.listen(0, '127.0.0.1', r));
srv.unref();
export const URL0 = `http://127.0.0.1:${srv.address().port}/index.html`;
export const FILE0 = 'file://' + join(root, 'public/index.html');
export async function launch() {
  const exe = ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find(existsSync);
  return pw.chromium.launch({ executablePath: exe, headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl', '--no-sandbox', '--disable-dev-shm-usage', '--autoplay-policy=no-user-gesture-required', '--disable-background-networking', '--disable-component-update', '--no-first-run'] });
}
export async function open(browser, { w = 1672, h = 941, dpr = 1, url = URL0, touch = false, query = '' } = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dpr, hasTouch: touch, isMobile: touch });
  const page = await ctx.newPage();
  const logs = [];
  page.on('console', m => { const t = m.text(); if (m.type() === 'error' || m.type() === 'warning') logs.push(`[${m.type()}] ${t}` + (/Failed to load/.test(t) ? ' ' + (m.location().url || '') : '')); });
  page.on('pageerror', e => logs.push('[pageerror] ' + e.message + '\n' + (e.stack || '').split('\n').slice(0, 4).join('\n')));
  if (!/[?&]lang=/.test(query)) query += (query.includes('?') ? '&' : '?') + 'lang=' + (process.env.PR_LANG || 'ru'); // язык (этап 11.3): проверки — по-русски, PR_LANG=en — по-английски
  await page.goto(url + query);
  page.logs = logs;
  return page;
}
export async function frames(page, n = 3, timeout = 60000) {
  const f0 = await page.evaluate(() => window.__frames || 0);
  await page.waitForFunction(([a, k]) => (window.__frames || 0) >= a + k, [f0, n], { timeout });
}
