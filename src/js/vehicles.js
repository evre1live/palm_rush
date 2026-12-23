// Машины: параметрические кузова 80-х (седан, универсал, минивэн, кабриолет), детали такси.
import * as THREE from 'three';
import { Batch, shade, mixc } from './geom.js';
import { C } from './config.js';
import { GL, GN } from './props.js';

// Машины Неон-Бэй. model — модель из Tripo (взяты из «Такси»); kind — параметрический кузов из кода, пока модель в пути;
// vmax — м/с, acc и brake — м/с², grip — сцепление; hp — прочность; mass — вес, т, drive — ведущие колёса (r — задние, f — передние, a — все; не указано — задние),
// wf — доля веса спереди, iz — как неохотно поворачивает всем телом (этап 26, tire.js); price — сколько дают за целую машину на экспорте в порту;
// paints — в какие цвета красят такие машины в потоке (null — заводская краска модели)
export const CARS = {
  sedan: { id: 'sedan', name: 'Корал', model: 'traffic-sedan', kind: 'sedan', vmax: 19.5, acc: 6.8, brake: 13, grip: 7.2, mass: 1.4, wf: 0.55, iz: 1.1, hp: 100, price: 320, paints: [C.carPurple, null, C.carCream, 0xf5a8c8, 0x6f9fd0] },
  hatch: { id: 'hatch', name: 'Лайм', model: 'traffic-hatch', kind: 'sedan', vmax: 18.5, acc: 7.4, brake: 13.5, grip: 7.6, mass: 1.0, drive: 'f', wf: 0.61, iz: 0.95, hp: 85, price: 260, paints: [C.carMint, null, C.carBlue, 0xffb86a] },
  van: { id: 'van', name: 'Фургон «Экспресс»', model: 'traffic-van', kind: 'van', vmax: 18.5, acc: 5.8, brake: 12, grip: 6.6, mass: 2.1, wf: 0.5, iz: 1.25, hp: 140, price: 380, paints: [null, 0x7fb5d0, 0xfff0d6] },
  conv: { id: 'conv', name: 'Кабриолет «Бриз»', model: 'traffic-conv', kind: 'conv', vmax: 21.5, acc: 8.0, brake: 14, grip: 7.8, mass: 1.25, wf: 0.53, hp: 90, price: 620, paints: [null, C.carPink, 0xffd98a] },
  // этап 4: свои модели из Tripo по концептам — розовое купе Рико и спортивное купе 80-х
  rush: { id: 'rush', name: 'Купе «Розовая молния»', model: 'pr-rush', kind: 'sedan', vmax: 28, acc: 11.5, brake: 16, grip: 8.9, mass: 1.25, wf: 0.49, iz: 0.9, hp: 110, price: 2400, paints: [null] },
  sport: { id: 'sport', name: 'Купе «Сансет GT»', model: 'pr-sport', kind: 'sedan', vmax: 25.5, acc: 10.2, brake: 14.5, grip: 8.0, mass: 1.45, wf: 0.5, iz: 0.95, hp: 125, price: 1300, paints: [null, 0xff8a3c, 0x322c38, 0xf4efe6] },
  coupe: { id: 'coupe', name: 'Купе «Вайпер»', model: 'traffic-coupe', kind: 'sedan', vmax: 26, acc: 10.5, brake: 15.5, grip: 8.6, mass: 1.15, drive: 'a', wf: 0.52, iz: 0.9, hp: 95, price: 1500, paints: [null, 0xfff0d6, 0xff4f9a, 0x322c38] },
  bus: { id: 'bus', name: 'Автобус', model: 'traffic-bus', kind: 'van', vmax: 14, acc: 4.0, brake: 10, grip: 5.6, mass: 9, wf: 0.44, iz: 1.35, hp: 320, price: 500, paints: [null] },
  amb: { id: 'amb', name: 'Скорая', model: 'traffic-ambulance', kind: 'van', vmax: 20, acc: 6.6, brake: 13, grip: 6.8, mass: 3.2, wf: 0.48, iz: 1.3, hp: 160, price: 450, paints: [null] },
  police: { id: 'police', name: 'Патрульная', model: 'pr-police', kind: 'sedan', vmax: 24, acc: 9.4, brake: 15, grip: 8.2, mass: 1.75, wf: 0.54, hp: 170, price: 0, paints: [null], cop: true },
  taxi: { id: 'taxi', name: 'Такси «Пальма»', model: 'taxi-palma', kind: 'sedan', vmax: 19, acc: 6.8, brake: 13, grip: 7.2, mass: 1.5, wf: 0.55, iz: 1.1, hp: 110, price: 300, paints: [null], taxi: true },
  wagon: { id: 'wagon', name: 'Универсал «Марина»', model: 'taxi-marina', kind: 'wagon', vmax: 19.5, acc: 7.0, brake: 13.5, grip: 7.4, mass: 1.5, drive: 'f', wf: 0.58, iz: 1.1, hp: 115, price: 340, paints: [null], taxi: true },
  suv: { id: 'suv', name: 'Внедорожник «Канела»', model: 'taxi-canela', kind: 'van', vmax: 21, acc: 8.2, brake: 14, grip: 7.8, mass: 2.4, drive: 'a', wf: 0.53, iz: 1.2, hp: 150, price: 800, paints: [0x322c38, 0xfff0d6, 0x7a2a3a] },
  noche: { id: 'noche', name: 'Седан «Ноче»', model: 'taxi-noche', kind: 'sedan', vmax: 24.5, acc: 9.8, brake: 14.6, grip: 8.2, mass: 1.7, wf: 0.53, iz: 1.05, hp: 130, price: 1100, paints: [null, 0x7a2a3a] },
};
export const CAR_ORDER = Object.keys(CARS);
// машина героя из концептов — розовое купе
export const HERO_CAR = { id: 'rush', paint: null };
// размеры кузова машины для физики: параметрический кузов её вида, у своих моделей — с поправкой dims
export const specOf = (c) => (c.dims ? { ...SPEC[c.kind], ...c.dims } : SPEC[c.kind]);
// Краски кузова и диски для гаража: col — цвет 0xRRGGBB; null — заводской вид этой машины
export const PAINTS = [
  { id: 'stock', name: 'Заводской', col: null }, { id: 'mint', name: 'Мята', col: 0x5fe0b0 }, { id: 'sky', name: 'Небо', col: 0x5fb8ff }, { id: 'pink', name: 'Фламинго', col: 0xff7fb0 },
  { id: 'lilac', name: 'Сирень', col: 0xb48cff }, { id: 'orange', name: 'Закат', col: 0xff8a3c }, { id: 'red', name: 'Томат', col: 0xe8452f }, { id: 'lime', name: 'Лайм', col: 0xb8e04a },
  { id: 'white', name: 'Жемчуг', col: 0xf4efe6 }, { id: 'black', name: 'Ночь', col: 0x322c38 },
];
export const RIMS = [
  { id: 'stock', name: 'Заводские', col: null }, { id: 'gold', name: 'Золото', col: 0xf2c14e }, { id: 'white', name: 'Белые', col: 0xf6f1e8 }, { id: 'black', name: 'Графит', col: 0x2a2630 },
  { id: 'mint', name: 'Мятные', col: 0x62eeae },
];

export const SPEC = {
  sedan: { L0: -2.25, L1: 2.3, W: 1.78, ax0: -1.32, ax1: 1.36, wr: 0.33, belt: 0.9, roof: 1.39, cab: [-1.5, -0.98, 0.32, 0.98], hoodF: 0.8, trunkY: 0.9, wc: 1.56 },
  wagon: { L0: -2.38, L1: 2.37, W: 1.8, ax0: -1.38, ax1: 1.42, wr: 0.33, belt: 0.9, roof: 1.42, cab: [-2.33, -2.12, 0.36, 1.03], hoodF: 0.8, trunkY: 0.9, wc: 1.58 },
  van: { L0: -2.45, L1: 2.45, W: 1.9, ax0: -1.42, ax1: 1.5, wr: 0.34, belt: 1.02, roof: 1.92, cab: [-2.42, -2.3, 1.02, 1.82], hoodF: 0.92, trunkY: 1.02, wc: 1.72 },
  conv: { L0: -2.3, L1: 2.32, W: 1.82, ax0: -1.34, ax1: 1.38, wr: 0.33, belt: 0.86, roof: 1.3, cab: null, hoodF: 0.76, trunkY: 0.86, wc: 1.56 },
};
const P = (f, y, lat) => [lat, y, f]; // вперёд → +Z, поперёк → X

function wheelBatch(r, w = 0.23) {
  const b = new Batch();
  b.push(new THREE.Matrix4().makeRotationZ(Math.PI / 2));
  // после поворота ось цилиндра (Y) смотрит вдоль −X
  b.cyl(0, -w / 2, 0, r, r, w, 14, C.tire, { cap: false });
  for (const s of [-1, 1]) {
    const y = s * w / 2;
    b.push(s > 0 ? new THREE.Matrix4() : new THREE.Matrix4().makeRotationX(Math.PI));
    b.disc(0, w / 2, 0, r, 14, C.rubber);
    b.disc(0, w / 2 + 0.004, 0, r * 0.66, 12, C.chrome);
    b.disc(0, w / 2 + 0.008, 0, r * 0.3, 8, 0x8c949a);
    for (let i = 0; i < 6; i++) { const a = i / 6 * 6.283; b.disc(Math.cos(a) * r * 0.48, w / 2 + 0.008, Math.sin(a) * r * 0.48, r * 0.07, 5, 0x5a6268); }
    b.pop();
    void y;
  }
  b.pop();
  return b;
}

// пиксельные буквы для таблички TAXI
const PIX = { T: ['111', '010', '010', '010', '010'], A: ['010', '101', '111', '101', '101'], X: ['101', '101', '010', '101', '101'], I: ['111', '010', '010', '010', '111'] };
function pixText(b, text, cx, cy, z, px, col, dir = 1, g = 0) {
  const n = text.length, w = n * 4 - 1;
  let x0 = cx - dir * w * px / 2;
  for (let k = 0; k < n; k++) {
    const G = PIX[text[k]];
    for (let r = 0; r < 5; r++) for (let c = 0; c < 3; c++) if (G[r][c] === '1') {
      const x = x0 + dir * (k * 4 + c) * px, y = cy + (2 - r) * px;
      const a = [x, y - px / 2, z], bq = [x + dir * px, y - px / 2, z], cc = [x + dir * px, y + px / 2, z], d = [x, y + px / 2, z];
      b.qn(a, bq, cc, d, 0, 0, dir, col, g, 0);
    }
  }
}

function bodyShape(S, kind) {
  const s = new THREE.Shape(), ar = S.wr + 0.085, ay = S.wr - 0.02, sill = 0.25;
  s.moveTo(S.L0 + 0.04, 0.42);
  s.lineTo(S.L0 + 0.12, 0.3);
  s.lineTo(S.ax0 - ar, sill);
  s.absarc(S.ax0, ay, ar, Math.PI, 0, true);
  s.lineTo(S.ax1 - ar, sill);
  s.absarc(S.ax1, ay, ar, Math.PI, 0, true);
  s.lineTo(S.L1 - 0.1, 0.3);
  s.lineTo(S.L1, 0.44);
  s.lineTo(S.L1, S.hoodF - 0.06);
  s.lineTo(S.L1 - 0.08, S.hoodF);
  if (kind === 'van') { s.lineTo(1.9, S.belt); s.lineTo(S.L0 + 0.02, S.belt); }
  else { s.lineTo(1.0, S.belt); s.lineTo(S.L0 + 0.1, S.trunkY); s.lineTo(S.L0, S.trunkY - 0.1); }
  s.lineTo(S.L0, 0.5);
  s.closePath();
  return s;
}
function extrudeTo(b, shape, width, bevel, col, colFn) {
  const g = new THREE.ExtrudeGeometry(shape, { depth: width - bevel * 2, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, bevelOffset: -bevel, curveSegments: 8, steps: 1 });
  const m = new THREE.Matrix4().makeRotationY(-Math.PI / 2);
  m.setPosition(width / 2 - bevel, 0, 0);
  g.applyMatrix4(m);
  b.geo(g, colFn || col);
  g.dispose();
}

export function buildCar(kind, col, o = {}) {
  const S = SPEC[kind], b = new Batch();
  const body = col.body, roofC = col.roof !== undefined ? col.roof : body, W = S.W, hw = W / 2;
  const dark = 0x2a2230, chrome = C.chrome;
  extrudeTo(b, bodyShape(S, kind), W, 0.06, body);
  // днище и арки изнутри — тёмные
  b.box(0, 0.2, (S.L0 + S.L1) / 2, W - 0.3, 0.1, S.L1 - S.L0 - 0.3, dark, { f: 59 });
  for (const ax of [S.ax0, S.ax1]) b.box(0, 0.2, ax, W - 0.12, 0.62, S.wr * 2 + 0.2, dark, { f: 3 });
  const belt = S.belt, roofY = S.roof;
  let cab = S.cab;
  const wc = S.wc, hc = wc / 2;
  if (cab) {
    const [r0, r1, f1, f0] = cab;
    const cs = new THREE.Shape();
    cs.moveTo(r0, belt - 0.03); cs.lineTo(r1, roofY); cs.lineTo(f1, roofY + 0.01); cs.lineTo(f0, belt - 0.03); cs.closePath();
    extrudeTo(b, cs, wc, 0.05, roofC);
    const go = 0.012, gx = hc + go, y0 = belt + 0.07, y1 = roofY - 0.11;
    const xA = y => f0 + (f1 - f0) * (y - belt) / (roofY - belt), xC = y => r0 + (r1 - r0) * (y - belt) / (roofY - belt);
    // боковые стёкла
    const pill = kind === 'van' ? [-1.25, -0.2, 0.75] : kind === 'wagon' ? [-1.3, -0.3, 0.42] : [(r1 + f1) / 2 - 0.08];
    const cuts = [null, ...pill, null];
    for (const sd of [-1, 1]) {
      for (let i = 0; i < cuts.length - 1; i++) {
        const a0 = cuts[i] === null ? null : cuts[i] + 0.05, a1 = cuts[i + 1] === null ? null : cuts[i + 1] - 0.05;
        const bl = a0 === null ? xC(y0) + 0.13 : a0, tl = a0 === null ? xC(y1) + 0.13 : a0, br = a1 === null ? xA(y0) - 0.13 : a1, tr = a1 === null ? xA(y1) - 0.13 : a1;
        const q = [P(bl, y0, sd * gx), P(br, y0, sd * gx), P(tr, y1, sd * gx), P(tl, y1, sd * gx)];
        if (sd > 0) { b.tri(q[1], q[0], q[3], C.glass); b.tri(q[1], q[3], q[2], C.glassHi); } else { b.tri(q[0], q[1], q[2], C.glass); b.tri(q[0], q[2], q[3], C.glassHi); }
      }
    }
    // лобовое и заднее
    const slope = (A, Bp, t0, t1, flip) => {
      const dx = Bp[0] - A[0], dy = Bp[1] - A[1], l = Math.hypot(dx, dy);
      let nx = dy / l, ny = -dx / l; if (ny < 0) { nx = -nx; ny = -ny; }
      const o2 = 0.05 + go, wHalf = hc - 0.1;
      const pb = [A[0] + dx * t0 + nx * o2, A[1] + dy * t0 + ny * o2], pt = [A[0] + dx * t1 + nx * o2, A[1] + dy * t1 + ny * o2];
      const q = [P(pb[0], pb[1], -wHalf), P(pb[0], pb[1], wHalf), P(pt[0], pt[1], wHalf), P(pt[0], pt[1], -wHalf)];
      if (flip) { b.tri(q[1], q[0], q[3], C.glass); b.tri(q[1], q[3], q[2], C.glassHi); } else { b.tri(q[0], q[1], q[2], C.glassHi); b.tri(q[0], q[2], q[3], C.glass); }
    };
    slope([f0, belt], [f1, roofY], 0.12, 0.9, false);
    slope([r0, belt], [r1, roofY], 0.14, 0.88, true);
    // дворники
    b.box(0.3, belt + 0.02, f0 + 0.03, 0.5, 0.02, 0.03, dark, { f: 63 }); b.box(-0.35, belt + 0.02, f0 + 0.03, 0.5, 0.02, 0.03, dark, { f: 63 });
    if (kind === 'wagon') { for (const sd of [-1, 1]) { b.box(sd * (hc - 0.14), roofY + 0.05, (r1 + f1) / 2 - 0.2, 0.05, 0.05, f1 - r1 - 0.5, chrome); for (const zz of [r1 + 0.4, 0, f1 - 0.5]) b.box(sd * (hc - 0.14), roofY, zz, 0.05, 0.06, 0.06, chrome); } }
  } else {
    // кабриолет: салон, сиденья, рамка стекла, пассажиры
    b.box(0, belt - 0.02, -0.2, W - 0.34, 0.05, 2.1, 0x5a3a44, { f: 4 });
    const seat = 0xfff0d6;
    for (const sx of [-0.4, 0.4]) { b.box(sx, belt - 0.02, 0.1, 0.56, 0.14, 0.56, seat); b.box(sx, belt + 0.1, -0.2, 0.56, 0.5, 0.14, seat, { f: 63 }); }
    b.box(0, belt - 0.02, -0.95, 1.36, 0.14, 0.5, seat); b.box(0, belt + 0.1, -1.24, 1.36, 0.42, 0.14, seat, { f: 63 });
    // рамка лобового стекла
    const wz = 0.92, wt = 0.56;
    b.tri(P(wz, belt, -0.72), P(wz, belt, 0.72), P(wz - 0.26, belt + wt, 0.72), C.glassHi); b.tri(P(wz, belt, -0.72), P(wz - 0.26, belt + wt, 0.72), P(wz - 0.26, belt + wt, -0.72), C.glass);
    b.tri(P(wz, belt, 0.72), P(wz, belt, -0.72), P(wz - 0.26, belt + wt, -0.72), C.glass); b.tri(P(wz, belt, 0.72), P(wz - 0.26, belt + wt, -0.72), P(wz - 0.26, belt + wt, 0.72), C.glass);
    b.tube([P(wz + 0.01, belt, -0.76), P(wz - 0.26, belt + wt + 0.02, -0.76), P(wz - 0.26, belt + wt + 0.02, 0.76), P(wz + 0.01, belt, 0.76)], 0.03, 4, chrome);
    b.box(0.4, belt + 0.28, 0.5, 0.34, 0.34, 0.06, dark, { f: 63 }); // руль (условно)
    // двое в машине
    const ppl = o.people || [[0.4, 0x4a3024, 0xfff6ea, 0xc98a6a], [-0.4, 0x2a1c1c, 0xff5a8a, 0xe0a888]];
    for (const [sx, hair, shirt, skin] of ppl) {
      b.box(sx, belt + 0.1, 0.02, 0.44, 0.36, 0.24, shirt, { f: 63 });
      b.ball(sx, belt + 0.62, 0.04, 0.14, 0.15, 0.14, skin, { ws: 7, hs: 5 });
      b.ball(sx, belt + 0.68, 0.0, 0.15, 0.13, 0.16, hair, { ws: 7, hs: 4 });
      b.box(sx, belt + 0.62, 0.17, 0.22, 0.045, 0.02, dark, { f: 63 });
    }
  }
  // бамперы
  b.box(0, 0.36, S.L1 + 0.03, W + 0.04, 0.15, 0.14, chrome, { f: 63 }); b.box(0, 0.36, S.L0 - 0.03, W + 0.04, 0.15, 0.14, chrome, { f: 63 });
  b.box(0, 0.33, S.L1 + 0.105, W * 0.5, 0.06, 0.02, dark, { f: 63 });
  // решётка и фары
  const gy = S.hoodF - 0.3;
  b.box(0, gy, S.L1 + 0.012, W * 0.5, 0.19, 0.03, dark, { f: 63 });
  for (let i = 0; i < 3; i++) b.box(0, gy + 0.03 + i * 0.055, S.L1 + 0.03, W * 0.48, 0.016, 0.012, chrome, { f: 63 });
  b.box(0, gy - 0.012, S.L1 + 0.014, W * 0.52, 0.02, 0.03, chrome, { f: 63 }); b.box(0, gy + 0.19, S.L1 + 0.014, W * 0.52, 0.02, 0.03, chrome, { f: 63 });
  for (const sd of [-1, 1]) {
    b.box(sd * (hw - 0.3), gy, S.L1 + 0.016, 0.34, 0.18, 0.035, 0xfff3c4, { f: 63, g: GL(1) });
    b.box(sd * (hw - 0.3), gy - 0.012, S.L1 + 0.012, 0.38, 0.205, 0.03, chrome, { f: 63 });
    b.box(sd * (hw - 0.09), gy + 0.01, S.L1 + 0.012, 0.09, 0.15, 0.03, 0xffa040, { f: 63, g: GL(0.5) });
    // задние фонари
    b.box(sd * (hw - 0.3), S.trunkY - 0.36, S.L0 - 0.012, 0.42, 0.15, 0.03, 0xe8352f, { f: 63, g: GL(0.9) });
    b.box(sd * (hw - 0.58), S.trunkY - 0.36, S.L0 - 0.012, 0.12, 0.15, 0.03, 0xfff3dc, { f: 63 });
    // молдинг, ручки, зеркала
    b.box(sd * (hw + 0.004), 0.56, (S.L0 + S.L1) / 2, 0.012, 0.045, S.L1 - S.L0 - 0.5, shade(body, 0.72), { f: 63 });
    b.box(sd * (hw + 0.006), belt - 0.2, 0.42, 0.014, 0.035, 0.16, chrome, { f: 63 });
    if (kind !== 'conv') b.box(sd * (hw + 0.006), belt - 0.2, -0.62, 0.014, 0.035, 0.16, chrome, { f: 63 });
    const mz = cab ? cab[3] - 0.06 : 0.86;
    b.box(sd * (hw + 0.1), belt + 0.02, mz, 0.16, 0.1, 0.07, kind === 'conv' ? chrome : body, { f: 63 });
    // швы дверей
    const seams = kind === 'van' ? [1.3, 0.35, -1.0] : kind === 'conv' ? [0.9, -0.25] : [0.98, -0.02, -1.0];
    for (const sz of seams) b.box(sd * (hw + 0.004), 0.32, sz, 0.01, belt - 0.36, 0.022, shade(body, 0.62), { f: 63 });
  }
  // номер
  b.box(0, 0.5, S.L0 - 0.014, 0.42, 0.13, 0.02, 0xfff6ea, { f: 63 }); b.box(0, 0.37, S.L1 + 0.11, 0.36, 0.1, 0.012, 0xfff6ea, { f: 63 });
  // выхлоп
  b.box(-hw + 0.4, 0.22, S.L0 - 0.02, 0.07, 0.06, 0.14, 0x8c949a, { f: 63 });

  if (o.taxi) {
    // табличка TAXI
    const sy = roofY + 0.04, sz = cab ? (cab[1] + cab[2]) / 2 + 0.15 : 0;
    b.box(0, sy - 0.02, sz, 0.3, 0.05, 0.2, dark);
    b.box(0, sy + 0.03, sz, 0.62, 0.21, 0.24, 0xffc93a, { g: o.signGlow === false ? 0 : GL(0.85), top: 0xffd75e });
    pixText(b, 'TAXI', 0, sy + 0.135, sz + 0.122, 0.03, 0x2a2230, -1 * -1);
    pixText(b, 'TAXI', 0, sy + 0.135, sz - 0.122, 0.03, 0x2a2230, -1);
    // шашечки по бортам
    const n = 12, sq = 0.085, z0 = -0.75;
    for (const sd of [-1, 1]) for (let i = 0; i < n; i++) for (let r = 0; r < 2; r++) {
      const cz = z0 + i * sq, cy = 0.62 + r * sq, colq = (i + r) % 2 ? 0x2a2230 : 0xfff6ea;
      const x = sd * (hw + 0.012);
      if (sd > 0) b.qn([x, cy, cz + sq], [x, cy, cz], [x, cy + sq, cz], [x, cy + sq, cz + sq], 1, 0, 0, colq, 0, 0);
      else b.qn([x, cy, cz], [x, cy, cz + sq], [x, cy + sq, cz + sq], [x, cy + sq, cz], -1, 0, 0, colq, 0, 0);
    }
  }
  const wheels = [[hw - 0.13, S.wr, S.ax1], [-(hw - 0.13), S.wr, S.ax1], [hw - 0.13, S.wr, S.ax0], [-(hw - 0.13), S.wr, S.ax0]];
  return { b, S, wheels, wheel: wheelBatch(S.wr), kind };
}
// машина целиком в одном Batch (для трафика и витрин)
export function carSolid(kind, col, o = {}) {
  const c = buildCar(kind, col, o);
  for (const w of c.wheels) c.b.stamp(c.wheel, w[0], w[1], w[2]);
  return c;
}
export const TRAFFIC_LOOKS = [
  ['sedan', { body: C.carPurple }], ['sedan', { body: C.carTeal }], ['sedan', { body: C.carCream }], ['sedan', { body: C.carRed }], ['sedan', { body: C.carBlue }],
  ['wagon', { body: C.carMint }], ['wagon', { body: 0xd9a070 }], ['van', { body: C.carWhite }], ['van', { body: 0x7fb5d0 }], ['conv', { body: C.carPink }], ['conv', { body: 0xffd98a }], ['sedan', { body: 0xf5a8c8 }],
];
void mixc; void GN;
