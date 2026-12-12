// Свет и жизнь в кадре (этап 11.10): ветер в листве, молнии в грозу, утренний туман, лучи на закате.
// Числа отсюда читают шейдеры (U.uWind), обработка кадра (post.js: вспышка, туман, лучи), небо (sky.js: вспышка и молния)
// и свет сцены (engine.setFlash). Время суток — доля дня x = t mod DAY: до 165 день, 165–215 закат, 215–380 ночь, 380–430 рассвет.
import { U } from './gfx.js';
import { rng } from './geom.js';

const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// утренний туман: густеет на рассвете, держится первые минуты дня и тает к середине утра; в дождь его нет (там своя дымка)
export const MIST = { from: 385, full: 420, hold: 10, gone: 50, max: 1 }; // игра начинается в 60 — тумана уже нет
// лучи на закате и на рассвете: самые сильные, когда солнце низко
export const RAYS = { dusk: [138, 168, 196, 214], dawn: [382, 398, 415, 428] };
// молния: вспышка (до трёх мигов), гром — через расстояние / 340 м/с
export const BOLT = { near: 320, far: 2600, decay: 7 };

export function mistAt(t, day) {
  const x = ((t % day) + day) % day;
  if (x >= MIST.from) return sm(MIST.from, MIST.full, x) * MIST.max;
  if (x < MIST.hold) return MIST.max;
  return (1 - sm(MIST.hold, MIST.gone, x)) * MIST.max;
}
export function raysAt(t, day) {
  const x = ((t % day) + day) % day, ramp = (r) => (x < r[0] || x > r[3]) ? 0 : x < r[1] ? sm(r[0], r[1], x) : x < r[2] ? 1 : 1 - sm(r[2], r[3], x);
  return Math.max(ramp(RAYS.dusk), ramp(RAYS.dawn));
}

export class Atmos {
  constructor(seed = 20261210) {
    this.R = rng(seed);
    this.flash = 0; this.pulses = []; this.bolt = null; this.events = []; this.thunders = [];
    this.mist = 0; this.rays = 0; this.wind = 1; this.gust = 0;
    this.off = false; // для проверок: всё по нулям
    this.strikes = 0; this.peak = 0; this.nextDist = null; // для проверок: сколько было молний, самая яркая вспышка последней, расстояние следующей
  }
  // гроза: weather прислал 'thunder' — сначала вспышка, гром придёт позже (по расстоянию до молнии)
  strike(force) {
    const R = this.R, dist = force && force.dist != null ? force.dist : BOLT.near + R() * (BOLT.far - BOLT.near); this.strikes++; this.peak = 0;
    const k = Math.max(0.25, 1 - (dist - BOLT.near) / (BOLT.far - BOLT.near) * 0.75); // далёкая — слабее
    const n = 1 + Math.floor(R() * 3), t0 = this.time || 0;
    for (let i = 0; i < n; i++) this.pulses.push({ at: t0 + i * (0.09 + R() * 0.12), k: k * (i ? 0.55 + R() * 0.4 : 1) });
    this.bolt = { az: R() * Math.PI * 2, dist, seed: Math.floor(R() * 1e6), until: t0 + 0.22 + n * 0.16, k };
    this.thunders.push({ at: t0 + dist / 340, k });
    this.events.push({ t: 'flash', dist, k });
    return this.bolt;
  }
  update(dt, time, day, rain, forced) { // forced — время суток задано вручную (проверки, снимки): туман и лучи не рисуются
    this.time = time;
    if (this.off) { this.flash = 0; this.mist = 0; this.rays = 0; this.wind = 1; U.uWind.value = 1; this.pulses.length = 0; this.thunders.length = 0; this.bolt = null; return; }
    // ветер: лёгкий бриз с порывами; в дождь пальмы гнутся сильнее
    const g = 0.5 + 0.5 * Math.sin(time * 1.3 + Math.sin(time * 0.41) * 2.0);
    this.gust = g;
    this.wind = 1 + 0.22 * Math.sin(time * 0.37) * Math.sin(time * 0.11) + rain * (1.2 + 0.9 * g);
    U.uWind.value = this.wind;
    // вспышка: короткие миги, каждый гаснет за ~0,14 с
    let f = 0;
    for (let i = this.pulses.length - 1; i >= 0; i--) { const p = this.pulses[i], a = time - p.at; if (a < 0) continue; if (a > 0.6) { this.pulses.splice(i, 1); continue; } f = Math.max(f, p.k * Math.exp(-a * BOLT.decay)); }
    if (this.hold != null) f = this.hold; // для снимков: вспышка и молния замирают
    this.flash = f; this.peak = Math.max(this.peak, f);
    if (this.bolt && time > this.bolt.until && this.hold == null) this.bolt = null;
    for (let i = this.thunders.length - 1; i >= 0; i--) if (time >= this.thunders[i].at) { this.events.push({ t: 'thunder', k: this.thunders[i].k }); this.thunders.splice(i, 1); }
    // туман и лучи: от времени суток; туман уходит в дождь, лучи — под тучами
    this.mist = forced ? 0 : mistAt(time, day) * (1 - Math.min(1, rain * 2.5));
    this.rays = forced ? 0 : raysAt(time, day) * (1 - Math.min(1, rain * 2));
  }
}
