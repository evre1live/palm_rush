// Стенд повадок машин (этап 26): разгон, торможение, поворот на пределе, занос ручником — в числах, без игры.
import { tireStep, tireSteer } from '../src/js/tire.js';
import { readFileSync } from 'node:fs';
const src = readFileSync(new URL('../src/js/vehicles.js', import.meta.url), 'utf8'), CARS = [];
for (const m of src.matchAll(/^\s+(\w+): \{ id: '\1'.*?vmax: ([\d.]+), acc: ([\d.]+), brake: ([\d.]+), grip: ([\d.]+)(.*?)\}/gm)) { const o = { id: m[1], vmax: +m[2], acc: +m[3], brake: +m[4], grip: +m[5], wb: 2.6, wf: 0.53, drive: 'r', iz: 1 }; for (const q of m[6].matchAll(/(\w+): '?([\w.]+)'?/g)) if (['mass', 'wf', 'drive', 'iz'].includes(q[1])) o[q[1]] = isNaN(+q[2]) ? q[2] : +q[2]; if (o.id === 'bus') o.wb = 5.2; CARS.push(o); }
const mk = (v = 0) => ({ x: 0, z: 0, a: 0, vx: 0, vz: v, vf: v, vl: 0, yr: 0, steer: 0, axS: 0, slideK: 0 });
function step(c, P, thr, st, hand, h = 1 / 120) {
  const fx = Math.sin(c.a), fz = Math.cos(c.a), lx = fz, lz = -fx; c.vf = c.vx * fx + c.vz * fz; c.vl = c.vx * lx + c.vz * lz; const v0 = c.vf;
  let a = thr > 0 ? P.acc * thr * (1 - Math.pow(Math.max(0, c.vf) / P.vmax, 2.2)) : c.vf > 0.5 ? P.brake * thr : 0; a -= c.vf * 0.006 * Math.abs(c.vf) * (17 / P.vmax) + Math.sign(c.vf) * Math.min(Math.abs(c.vf) * 3, thr === 0 ? 1.5 : 0.35);
  if (hand) a -= Math.sign(c.vf) * Math.min(Math.abs(c.vf) / h, 7); c.vf += a * h; c.axS += (a - c.axS) * Math.min(1, h * 9);
  if (hand && Math.abs(c.vf) > 7) c.slideK = 1; else if (c.slideK > 0) c.slideK = Math.max(0, c.slideK - h * (Math.abs(st) > 0.3 && thr > 0.2 && Math.abs(c.vl) > 1.2 ? 0.5 : 3));
  tireSteer(c, P, st, 1, h); tireStep(c, P, thr, hand, 1, h); c.vx = fx * c.vf + lx * c.vl; c.vz = fz * c.vf + lz * c.vl; c.a += c.yr * h; c.x += c.vx * h; c.z += c.vz * h; return a - 0 * v0;
}
const f = (x, n = 1) => x.toFixed(n).padStart(6);
console.log('машина  0-60км/ч  0-90  тормоз с 60 | радиус и перегрузка на 10, 15, 20 м/с (газ держит ход) | поворот 90° с 14 м/с: выход, снос | ручник: угол, за сколько выровнялась');
for (const P of CARS) {
  let c = mk(), t = 0, t60 = 0, t90 = 0; while (t < 20) { step(c, P, 1, 0, false); t += 1 / 120; if (!t60 && c.vf > 16.7) t60 = t; if (!t90 && c.vf > Math.min(25, P.vmax * 0.93)) t90 = t; }
  c = mk(Math.min(16.7, P.vmax)); while (c.vf > 0.6) step(c, P, -1, 0, false); const br = c.z;
  const turn = (v) => { const q = mk(v); let mb = 0; for (let i = 0; i < 480; i++) { const sp = Math.hypot(q.vx, q.vz); step(q, P, Math.max(0, Math.min(1, (v - sp) * 0.8 + 0.25)), -1, false); if (i > 240) mb = Math.max(mb, Math.abs(Math.atan2(q.vl, Math.abs(q.vf)))); } const sp = Math.hypot(q.vx, q.vz), w = Math.abs(q.yr); return `${f(sp / w)}м ${f(sp * w / 9.8)}g ${f(mb * 57.3, 0)}°`; };
  const Q = mk(14); let i = 0; while (Q.a < 1.5 && i++ < 600) step(Q, P, 0.2, -1, false); const ex = `${f(i / 120, 2)}с x=${f(Q.x)} z=${f(Q.z)} ${f(Math.hypot(Q.vx, Q.vz))}м/с`;
  const H = mk(16); let mb = 0, tb = 0; for (let j = 0; j < 480; j++) { step(H, P, 1, j < 50 ? -1 : 0, j < 50); const b = Math.abs(Math.atan2(H.vl, Math.abs(H.vf))); if (b > mb) mb = b; if (!tb && j > 60 && b < 0.06) tb = j / 120; }
  console.log(P.id.padEnd(8), f(t60), f(t90), f(br), '|', turn(10), '|', turn(15), '|', turn(20), '|', ex, '|', f(mb * 57.3, 0) + '°', f(tb));
}
