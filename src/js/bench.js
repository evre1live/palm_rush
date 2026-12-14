// Проверка скорости (этап 1): по 10 секунд каждый вид камеры — кадры в секунду, долгие кадры (95-й процентиль),
// вызовы отрисовки и треугольники за кадр. Игра идёт как обычно, герой стоит, полиция не мешает; камера от третьего лица
// и «следом» медленно обходит героя, чтобы в замер попали все стороны. Итог — одна строка: игрок присылает её в чат.
export const BENCH = { views: ['iso', 'follow', 'chase', 'top'], warm: 1.5, sec: 10, spin: 0.22 };
export const BENCH_NAMES = { iso: 'Классика', follow: 'Следом', chase: 'От третьего лица', top: 'Сверху' };

const nf = (v, d = 1) => (Math.round(v * 10 ** d) / 10 ** d).toString().replace('.', ',');
// название видеокарты коротко: из «ANGLE (Apple, ANGLE Metal Renderer: Apple M2, Unspecified Version)» — «Apple M2 (Metal)»
export function gpuName(raw) {
  let s = String(raw || '').trim(); if (!s) return 'видеокарта не названа';
  const m = /^ANGLE \((.*)\)$/.exec(s);
  if (m) { const parts = m[1].split(', '); const api = /Metal/.test(s) ? 'Metal' : /Direct3D11|D3D11/.test(s) ? 'D3D11' : /Vulkan/.test(s) ? 'Vulkan' : /OpenGL/.test(s) ? 'OpenGL' : '';
    let r = parts.find(p => /Renderer:/.test(p)) || parts[1] || parts[0]; r = r.replace(/^.*Renderer:\s*/, '').replace(/\s*Direct3D.*$/, '').replace(/\s*\(0x[0-9A-Fa-f]+\)/g, '').replace(/\s+vs_\d.*$/, '').trim();
    s = r + (api ? ` (${api})` : ''); }
  return s.length > 52 ? s.slice(0, 51) + '…' : s;
}

export class Bench {
  constructor() { this.on = false; this.res = []; this.line = ''; }
  // ctx: { S, game, engine, input } — что меняем на время проверки, то и вернём
  start(ctx) {
    const { S, game, input } = ctx; this.ctx = ctx; this.on = true; this.i = -1; this.res = []; this.line = '';
    this.keep = { cam: S.set.cam, god: game.god, police: game.police.off, enabled: input.enabled, yaw: game.camv.yaw };
    game.god = true; game.police.off = true; input.enabled = false;
    this.next();
  }
  next() {
    const { S, game, engine } = this.ctx; this.i++;
    if (this.i >= BENCH.views.length) return this.finish();
    S.set.cam = BENCH.views[this.i]; game.camv.snap = true;
    this.t = 0; this.dts = []; this.last = 0; this.meas = false; this.info = engine.renderer.info;
  }
  get view() { return this.on ? BENCH.views[this.i] : null; }
  get left() { return this.on ? Math.max(0, Math.ceil(BENCH.warm + BENCH.sec - this.t)) : 0; }
  // каждый кадр после отрисовки: now — время кадра (мс), как у requestAnimationFrame
  frame(now) {
    if (!this.on) return false;
    const d = this.last ? (now - this.last) / 1000 : 0; this.last = now;
    if (d <= 0) return true; // первый кадр вида — не в счёт; долгие кадры слабого устройства — в счёт (скрытая вкладка ставит паузу и отменяет проверку)
    const { game } = this.ctx, v = BENCH.views[this.i];
    this.t += d;
    if (v === 'chase' || v === 'follow') { game.camv.yaw += d * BENCH.spin; game.camv.manT = 0; } // камера обходит героя
    if (!this.meas) { if (this.t >= BENCH.warm) { this.meas = true; this.info.autoReset = false; this.info.reset(); this.dts.length = 0; } return true; }
    this.dts.push(d);
    if (this.t >= BENCH.warm + BENCH.sec) {
      const n = Math.max(1, this.dts.length), sum = this.dts.reduce((a, b) => a + b, 0), srt = [...this.dts].sort((a, b) => a - b);
      this.res.push({ v, fps: n / Math.max(1e-6, sum), p95: srt[Math.min(n - 1, Math.floor(n * 0.95))] * 1000, worst: srt[n - 1] * 1000, calls: this.info.render.calls / n, tris: this.info.render.triangles / n, n });
      this.info.autoReset = true; this.info.reset();
      this.next();
    }
    return this.on;
  }
  cancel() { if (!this.on) return; this.restore(); this.on = false; this.res = []; this.line = ''; }
  restore() {
    const { S, game, input, engine } = this.ctx, k = this.keep;
    S.set.cam = k.cam; game.camv.snap = true; game.god = k.god; game.police.off = k.police; input.enabled = k.enabled; engine.renderer.info.autoReset = true;
  }
  finish() {
    this.restore(); this.on = false;
    this.line = this.format();
    if (this.onDone) this.onDone(this.line, this.res);
  }
  // одна строка для чата: версия, видеокарта, экран, графика, загрузка, каждый вид — кадры в секунду и долгие кадры, память
  format(extra = {}) {
    const { engine, S, G } = this.ctx, e = extra;
    let gpu = '';
    try { const gl = engine.renderer.getContext(), x = gl.getExtension('WEBGL_debug_renderer_info'); gpu = x ? gl.getParameter(x.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER); } catch (er) { /* нет */ }
    const w = e.w || (typeof innerWidth !== 'undefined' ? innerWidth : 0), h = e.h || (typeof innerHeight !== 'undefined' ? innerHeight : 0), dpr = e.dpr || (typeof devicePixelRatio !== 'undefined' ? devicePixelRatio : 1);
    const mem = typeof performance !== 'undefined' && performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) + ' МБ' : '—';
    const q = engine.quality + (S.set.quality === 'auto' ? ' (авто)' : '') + (engine.scale && engine.scale < 0.999 ? `, кадр ×${nf(engine.scale, 2)}` : '');
    const views = this.res.map(r => `${BENCH_NAMES[r.v]} ${Math.round(r.fps)} к/с, ${Math.round(r.p95)} мс, ${Math.round(r.calls)} выз., ${nf(r.tris / 1e6)} млн тр.`).join(' · ');
    const load = G && G.loadT ? `старт ${nf(G.loadT / 1000)} с` + (G.modelsT ? `, модели ${nf(G.modelsT / 1000)} с` : '') : 'старт —';
    return `PALM RUSH ${typeof __VERSION__ !== 'undefined' ? __VERSION__ : ''} · ${gpuName(gpu)} · ${w}×${h} ×${nf(dpr, 2)} · ${q} · ${load} · ${views} · память ${mem}`;
  }
}
