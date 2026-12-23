// Этап 4 «Машины и гараж»: видимый урон, грязь на кузове и занос со счётом — для машины, за рулём которой герой.
// Дым из-под капота у битой машины, следы шин, дым и брызги из-под колёс рисует drivefx.js (они были и раньше);
// здесь — то, чего не было: от удара бьются фары и отлетает бампер, кузов пачкается, занос считается очками.
import { surface } from './map.js';
import { loc } from './lang.js';

// удар (м/с по car.impact): с какого бьётся фара на том углу, с какого отлетает бампер
export const BREAK = { lamp: 7, bumper: 10 };
// грязь: за метр пути (совсем грязная — за 9 км по сухому асфальту); на мокрой дороге и не на асфальте — быстрее
export const DIRT = { perM: 1 / 9000, wet: 3, off: 8 };
// занос: скорость не ниже v (м/с), угол между носом и ходом больше ang (рад); очки = k × скорость × лишний угол в секунду;
// пауза gap секунд — серия кончилась; серия меньше min очков не показывается; бонус в деле «Ночной дрифт» — очки / per,
// не больше max
export const DRIFT = { v: 7, ang: 0.28, k: 10, gap: 0.9, min: 150, per: 4, max: 1500 };

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
// разбить огонь k (0, 1 — задние, 2, 3 — передние) у машины потока: тот же свет-квадрат, что у машины с физикой (car.breakLamp)
export function lampOff(c, k) {
  const g = c.lampG; if (!g || ((c.broken || 0) & (1 << k))) return false; c.broken = (c.broken || 0) | (1 << k);
  const P = g.geometry.attributes.position; for (let v = k * 4; v < k * 4 + 4; v++) P.setXYZ(v, 0, -50, 0); P.needsUpdate = true;
  if ((c.broken & 12) === 12 && c.beam) c.beam.visible = false; return true;
}

export class CarFx {
  constructor(g) { this.g = g; this.run = 0; this.runT = 0; this.total = 0; this.best = 0; this.on = false; this.ang = 0; }
  // после шага физики: car.impact — сила удара, car.hit — точка и нормаль удара
  impact(car) {
    if (!car.hit || car.impact < BREAK.lamp || !car.breakLamp) return;
    const fx = Math.sin(car.a), fz = Math.cos(car.a), lx = car.hit.x - car.x, lz = car.hit.z - car.z;
    const along = lx * fx + lz * fz, side = lx * fz - lz * fx, L = car.len || 4.5;
    const front = along > L * 0.22, back = along < -L * 0.22; if (!front && !back) return; // удар в бок фар не бьёт
    const k = (front ? 2 : 0) + (side >= 0 ? 0 : 1); // огни модели: 0, 1 — задние (+X, −X), 2, 3 — передние
    if (car.breakLamp(k)) { this.g.fx.glass(car.hit.x, 0.6, car.hit.z, car.hit.nx, car.hit.nz, 6); this.g.sound.play('glass', 0.5); }
    if (car.impact > BREAK.bumper + (car.impact > 14 ? -2 : 0) && car.breakLamp(k ^ 1)) this.g.fx.glass(car.hit.x, 0.6, car.hit.z, car.hit.nx, car.hit.nz, 5);
    const b = front ? 0 : 1; if (!car.bumperOff) car.bumperOff = [false, false];
    if (car.impact > BREAK.bumper && !car.bumperOff[b]) { car.bumperOff[b] = true; this.bumper(car, front ? 1 : -1); }
  }
  // машина потока (этап 19): удар чужой машиной бьёт фары и сминает бампер, как у машины героя; c.hitFrom — откуда пришёл удар
  trafficHit(c, v) {
    const f = c.hitFrom; c.hitFrom = null; if (v < BREAK.lamp || !f || c.L0 == null) return false;
    const fx = Math.sin(c.a), fz = Math.cos(c.a), lx = f.x - c.x, lz = f.z - c.z, along = lx * fx + lz * fz, side = lx * fz - lz * fx, L = c.L1 - c.L0;
    const front = along > L * 0.18, back = along < -L * 0.18; if (!front && !back) return false; // удар в бок фар не бьёт
    const k = (front ? 2 : 0) + (side >= 0 ? 0 : 1), d = front ? c.L1 : c.L0, hx = c.x + fx * d, hz = c.z + fz * d, l = Math.hypot(lx, lz) || 1;
    if (lampOff(c, k)) { this.g.fx.glass(hx, 0.6, hz, lx / l, lz / l, 5); this.g.sound.play('glass', 0.4 * this.g.vol(hx, hz, 50)); }
    if (v > BREAK.bumper + (v > 14 ? -2 : 0)) lampOff(c, k ^ 1);
    const b = front ? 0 : 1; if (!c.bumperOff) c.bumperOff = [false, false];
    if (v > BREAK.bumper && !c.bumperOff[b]) { c.bumperOff[b] = true; this.bumper(c, front ? 1 : -1); }
    return true;
  }
  // бампер отлетает: длинная полоса цвета кузова и мелочь — пластик, хром, осколки; на модели нос или зад сминается и темнеет (этап 19)
  bumper(car, dir) {
    const L1 = car.S ? car.S.L1 : car.L1, L0 = car.S ? car.S.L0 : car.L0, u = car.sigU && car.sigU.uBump; if (u) { if (dir > 0) u.value.z = 1; else u.value.w = 1; }
    const fx = Math.sin(car.a), fz = Math.cos(car.a), d = dir > 0 ? L1 - 0.1 : L0 + 0.1, x = car.x + fx * d, z = car.z + fz * d;
    const col = car.look && car.look.body != null ? car.look.body : (car.paintCol || 0x8d8a99), v = car.vx != null ? Math.hypot(car.vx, car.vz) : Math.abs(car.v || 0);
    const C = this.g.fx.chunks; if (!C) return;
    C.add(0, { x, y: 0.45 + (car.el || 0), z, vx: fx * dir * (2 + v * 0.25) + (Math.random() - 0.5) * 2, vy: 3.2, vz: fz * dir * (2 + v * 0.25) + (Math.random() - 0.5) * 2, sx: (car.wid || 1.8) * 0.9, sy: 0.16, sz: 0.18, col, life: 9, spin: 6, bounce: 0.3 });
    for (let i = 0; i < 6; i++) C.add(0, { x: x + (Math.random() - 0.5) * 1.2, y: 0.5 + (car.el || 0), z: z + (Math.random() - 0.5) * 1.2, vx: fx * dir * 3 + (Math.random() - 0.5) * 4, vy: 2 + Math.random() * 3, vz: fz * dir * 3 + (Math.random() - 0.5) * 4, sx: 0.08 + Math.random() * 0.12, sy: 0.04, sz: 0.08, col: i % 3 ? 0x2a2830 : 0xd8dde6, life: 6, spin: 12, bounce: 0.35 });
    this.g.sound.play('clang', 0.6);
  }
  // каждый шаг за рулём: грязь, занос
  update(dt, car, wet) {
    if (!car || dt <= 0) return;
    const sp = Math.hypot(car.vx, car.vz), s = surface(car.x, car.z);
    if (car.setDirt && sp > 0.5 && !car.fly) {
      const off = s === 'sand' || s === 'grass' || s === 'park' || s === 'dirt'; // песок, газон, грунт
      const k = off ? DIRT.off : 1 + (DIRT.wet - 1) * clamp(wet || 0, 0, 1), d = Math.min(1, (car.dirt || 0) + sp * dt * DIRT.perM * k);
      if (d - (car.dirtShown || 0) > 0.004) { car.dirtShown = d; car.setDirt(d); } else car.dirt = d;
    }
    // занос: нос смотрит мимо хода машины
    const fx = Math.sin(car.a), fz = Math.cos(car.a), fwd = sp > 0.1 ? (car.vx * fx + car.vz * fz) / sp : 1;
    const ang = sp > 0.1 ? Math.acos(clamp(fwd, -1, 1)) : 0; this.ang = ang;
    const sliding = !car.fly && sp > DRIFT.v && fwd > 0.05 && ang > DRIFT.ang && ang < 1.45 && s !== 'water';
    if (sliding) { this.run += dt * DRIFT.k * sp * (ang - DRIFT.ang) * 10; this.runT = 0; this.on = true; }
    else if (this.on) { this.runT += dt; if (this.runT > DRIFT.gap || car.impact > 4) this.bank(car.impact > 4); }
  }
  // серия кончилась: очки в общий счёт (удар в стену серию обнуляет)
  bank(crash = false) {
    const n = Math.round(this.run); this.on = false; this.run = 0; this.runT = 0;
    if (crash) { if (n >= DRIFT.min) this.g.ui.toast(`Занос сорван ударом`, 1.4, 'bad'); return 0; }
    if (n < DRIFT.min) return 0;
    this.total += n; this.best = Math.max(this.best, n);
    this.g.ui.toast(`Занос: ${n.toLocaleString(loc())}`, 1.6, n > 1500 ? 'good' : '');
    return n;
  }
  reset() { this.run = 0; this.runT = 0; this.on = false; }
}
