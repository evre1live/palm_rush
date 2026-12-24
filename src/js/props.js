// Мелкие объекты города: пальмы, фонари, горшки, зонты, скамейки и прочее.
import * as THREE from 'three';
import { Batch, mixc, shade, rng, wetLight } from './geom.js';
import { greenProtos, bougCopy, hedgeCopy } from './green.js';
import { C, CAM, CR } from './config.js';
import { CURB } from './map.js';

export const GW = [0.05, 0.10, 0.15, 0.20, 0.25];       // окна (5 оттенков вечернего света)
export const GL = k => 0.25 + 0.25 * k;                   // лампы — светятся вечером
export const GN = k => 0.5 + 0.5 * k;                     // неон — светится всегда

// базис «лицом к камере»
const sy = Math.sin(CAM.yaw), cy = Math.cos(CAM.yaw), sp = Math.sin(CAM.pitch), cp = Math.cos(CAM.pitch);
export const BR = [CR.x, 0, CR.z], BU = [-sy * sp, cp, -cy * sp];
// ореол (смотрит в камеру)
export function halo(tb, x, y, z, size, col) {
  wetLight(x, y, z, Math.max(0.9, Math.min(3, size * 0.4)), col);
  glowQuad(tb, x, y, z, size, col);
}
// только ореол, без отражения в асфальте (у моделей зданий отражения берутся из их огней)
// (в классическом виде квадрат повёрнут к камере заранее; в других видах его разворачивает шейдер слоя — TBatch.glow)
export function glowQuad(tb, x, y, z, size, col) { tb.glow(x, y, z, size / 2, BR, BU, col); }
// пятно света на земле: записывается в список, ночью оно освещает землю и стены рядом (карта света, lightmap.js)
export const POOLS = [];
export function pool(tb, x, z, size, col, y = CURB + 0.03) { void tb; POOLS.push({ x, z, y, size, col }); }
// щит из атласа лицом к камере, низ по центру
export function billboard(tb, rect, x, y, z, h, col = 0xffffff) {
  const w = h * rect.asp / 2, r = BR, u = BU;
  tb.sprite([x - r[0] * w, y, z - r[2] * w], [x + r[0] * w, y, z + r[2] * w], [x + r[0] * w + u[0] * h, y + u[1] * h, z + r[2] * w + u[2] * h], [x - r[0] * w + u[0] * h, y + u[1] * h, z - r[2] * w + u[2] * h], rect, col);
}

// ---------- пальмы ----------
function frond(b, ox, oy, oz, az, elev, len, o) {
  const N = o.n || 6, seg = len / N;
  const hx = Math.cos(az), hz = Math.sin(az);
  let px = 0, py = 0, a = elev;
  const Rr = [[0, 0, a]];
  for (let i = 1; i <= N; i++) { const t = i / N; a = elev - o.droop * Math.pow(t, 1.35); px += Math.cos(a) * seg; py += Math.sin(a) * seg; Rr.push([px, py, a]); }
  for (let i = 0; i < N; i++) {
    const t0 = i / N, t1 = (i + 1) / N, tm = (i + 0.5) / N;
    const A = Rr[i], B = Rr[i + 1];
    const pa = [ox + hx * A[0], oy + A[1], oz + hz * A[0]], pb = [ox + hx * B[0], oy + B[1], oz + hz * B[0]];
    const wl = o.width * Math.pow(Math.sin(Math.PI * Math.min(1, tm * 0.9 + 0.1)), 0.5);
    const mx = (A[0] + B[0]) / 2 + Math.cos(B[2]) * wl * 0.45, my = (A[1] + B[1]) / 2 + Math.sin(B[2]) * wl * 0.45 - wl * o.sag;
    const sw = (t) => o.s0 + (o.s1 - o.s0) * t;
    for (const sd of [-1, 1]) {
      const tp = [ox + hx * mx - hz * sd * wl * 0.85, oy + my, oz + hz * mx + hx * sd * wl * 0.85];
      b.leaf(pa, pb, tp, sd > 0 ? o.c0 : o.c0b, sd > 0 ? o.c1 : o.c1b, o.c2, sw(t0), sw(t1), sw(tm) * 1.15);
    }
  }
}
export function palmProto(seed, o = {}) {
  const R = rng(seed), b = new Batch();
  const h = o.h || 8, n = 8;
  const lean = o.lean !== undefined ? o.lean : 1.1;
  const lx = lean * (R() - 0.4), lz = lean * (R() - 0.5) * 0.8;
  const pts = [];
  for (let i = 0; i <= n; i++) { const t = i / n; pts.push([lx * t * t, h * t, lz * t * t]); }
  const r0 = o.r || 0.27;
  b.tube(pts, t => r0 * (1.0 - 0.42 * t) + (t < 0.14 ? (0.14 - t) * 0.9 * r0 : 0), 6, (i) => (i % 2 ? C.trunk : C.trunk2), { s: t => 0.012 + t * t * 0.1 }); // 0,012 — весь ствол «листва»: у самой камеры тает (этап 15)
  const top = pts[n];
  b.ball(top[0], top[1] + 0.1, top[2], 0.42, 0.55, 0.42, C.palm3, { ws: 6, hs: 4, s: 0.1 });
  const nf = o.fronds || 12;
  for (let k = 0; k < nf; k++) {
    const tier = k % 3; // 0 верх, 1 середина, 2 низ
    const az = (k / nf) * Math.PI * 2 + R() * 0.45;
    const elev = tier === 0 ? R.range(0.55, 0.95) : tier === 1 ? R.range(0.15, 0.45) : R.range(-0.25, 0.05);
    const len = (o.len || 3.6) * R.range(0.85, 1.12) * (tier === 0 ? 0.86 : 1);
    const dry = tier === 2 && R() < 0.3;
    const cA = dry ? C.palmDry : tier === 0 ? C.palm1 : C.palm3, cT = dry ? shade(C.palmDry, 0.85) : tier === 0 ? C.palm2 : C.palm1;
    frond(b, top[0], top[1] + 0.3, top[2], az, elev, len, {
      droop: tier === 0 ? R.range(1.3, 1.7) : tier === 1 ? R.range(1.5, 1.9) : R.range(1.2, 1.5), width: (o.leaf || 1.05) * R.range(0.9, 1.1), sag: 0.38,
      c0: cA, c1: mixc(cA, cT, 0.4), c0b: shade(cA, 0.9), c1b: shade(mixc(cA, cT, 0.4), 0.9), c2: cT, s0: 0.12, s1: 0.75,
    });
  }
  if (o.nuts !== false) for (let k = 0; k < 3; k++) { const a = R() * 6.28; b.ball(top[0] + Math.cos(a) * 0.3, top[1] - 0.18, top[2] + Math.sin(a) * 0.3, 0.17, 0.2, 0.17, 0x8a5a3a, { ws: 5, hs: 3, s: 0.1 }); }
  b.trunk = { lx, lz, h, r0 }; // ствол: точка на высоте t — (lx·t², h·t, lz·t²), толщина r0·(1 − 0.42·t)
  return b;
}

// ---------- растения в горшках и кусты ----------
function blade(b, ox, oy, oz, az, elev, len, w, c0, c1, droop = 1.2, s0 = 0.02, s1 = 0.2) {
  const N = 4, seg = len / N, hx = Math.cos(az), hz = Math.sin(az);
  let px = 0, py = 0, a = elev; const P = [[0, 0]];
  for (let i = 1; i <= N; i++) { a = elev - droop * Math.pow(i / N, 1.3); px += Math.cos(a) * seg; py += Math.sin(a) * seg; P.push([px, py]); }
  for (let i = 0; i < N; i++) {
    const t0 = i / N, t1 = (i + 1) / N;
    const w0 = w * Math.sin(Math.PI * (t0 * 0.85 + 0.15)) , w1 = i === N - 1 ? 0 : w * Math.sin(Math.PI * (t1 * 0.85 + 0.15));
    const a0 = [ox + hx * P[i][0], oy + P[i][1], oz + hz * P[i][0]], a1 = [ox + hx * P[i + 1][0], oy + P[i + 1][1], oz + hz * P[i + 1][0]];
    const L0 = [a0[0] - hz * w0, a0[1], a0[2] + hx * w0], R0 = [a0[0] + hz * w0, a0[1], a0[2] - hx * w0];
    const L1 = [a1[0] - hz * w1, a1[1], a1[2] + hx * w1], R1 = [a1[0] + hz * w1, a1[1], a1[2] - hx * w1];
    const ca = mixc(c0, c1, t0), cb = mixc(c0, c1, t1), sa = s0 + (s1 - s0) * t0, sb = s0 + (s1 - s0) * t1;
    b.leaf(L0, R0, R1, ca, ca, cb, sa, sa, sb);
    if (w1 > 0) b.leaf(L0, R1, L1, ca, cb, cb, sa, sb, sb);
  }
}
export function pot(b, x, y, z, r, h, col = C.pot) {
  b.cyl(x, y, z, r * 0.72, r, h, 8, col, { cap: false });
  b.cyl(x, y + h, z, r * 1.08, r * 1.08, 0.07, 8, shade(col, 1.12), { top: 0x5a3a2c });
}
export function plantProto(seed, kind = 0, o = {}) {
  const R = rng(seed), b = new Batch();
  const pr = o.pr || 0.42, ph = o.ph || 0.55;
  if (o.pot !== false) pot(b, 0, 0, 0, pr, ph, o.potCol || R.pick([C.pot, C.pot2, 0xe9d0b4, 0x6fb7a8]));
  const y = o.pot !== false ? ph + 0.05 : 0;
  if (kind === 0) { // веер острых листьев (юкка)
    const n = 12;
    for (let i = 0; i < n; i++) blade(b, 0, y, 0, i / n * 6.28 + R() * 0.3, R.range(0.5, 1.25), R.range(0.9, 1.4), 0.1, C.leafDark, C.leaf2, R.range(0.3, 0.9));
  } else if (kind === 1) { // широкие листья (банан)
    const n = 7;
    for (let i = 0; i < n; i++) blade(b, 0, y, 0, i / n * 6.28 + R() * 0.4, R.range(0.7, 1.3), R.range(1.2, 1.9), 0.3, C.leaf, C.palm2, R.range(1.2, 1.9), 0.03, 0.35);
  } else if (kind === 2) { // пальмочка
    b.cyl(0, y, 0, 0.09, 0.07, 0.8, 5, C.trunk2, { cap: false });
    const n = 8;
    for (let i = 0; i < n; i++) frond(b, 0, y + 0.8, 0, i / n * 6.28 + R() * 0.3, R.range(0.2, 0.9), R.range(1.1, 1.5), { n: 4, droop: 1.6, width: 0.42, sag: 0.3, c0: C.palm3, c1: C.palm1, c0b: C.palm3, c1b: C.palm1, c2: C.palm2, s0: 0.04, s1: 0.3 });
  } else { // цветущий куст
    const cols = o.flowers || [C.boug1, C.boug3, C.hib];
    for (let i = 0; i < 7; i++) { const a = R() * 6.28, rr = R() * 0.3; b.ball(Math.cos(a) * rr, y + 0.25 + R() * 0.35, Math.sin(a) * rr, 0.3, 0.26, 0.3, R() < 0.55 ? C.leaf : R.pick(cols), { ws: 6, hs: 4, s: 0.06 }); }
  }
  return b;
}
// облако бугенвиллии: ширина, высота, глубина
export function bougainvillea(b, x, y, z, w, h, d, seed, o = {}) {
  const R = rng(seed);
  if (b.grove && !o.cols) { // листья и прицветники — копиями (этап 28, green.js)
    const n = Math.max(4, Math.round(w * h * 2.1 * (o.dens || 1))), put = (px, py, pz, r) => b.stamp({ copy: bougCopy(R.int(0, 2)) }, px, py, pz, R() * 6.28, r);
    for (let i = 0; i < n; i++) put(x + (R() * 2 - 1) * w / 2, y + R() * h, z + (R() * 2 - 1) * d / 2, R.range(0.75, 1.25));
    for (let i = 0; i < (o.hang || 0); i++) { const px = x + (R() * 2 - 1) * w / 2, pz = z + (R() * 2 - 1) * d / 2, L = R.int(2, 4); for (let j = 0; j < L; j++) put(px + (R() - 0.5) * 0.2, y - j * 0.42, pz + (R() - 0.5) * 0.15, 0.66 - j * 0.07); }
    return;
  }
  const n = Math.max(5, Math.round(w * h * 2.4 * (o.dens || 1)));
  const cols = o.cols || [C.boug1, C.boug1, C.boug2, C.boug3];
  for (let i = 0; i < n; i++) {
    const u = R() * 2 - 1, v = R() * 2 - 1, q = R() * 2 - 1;
    const px = x + u * w / 2, py = y + (v * 0.5 + 0.5) * h, pz = z + q * d / 2;
    const r = R.range(0.28, 0.52);
    const green = R() < 0.3;
    b.ball(px, py, pz, r, r * 0.85, r, green ? (R() < 0.5 ? C.leaf : C.leafDark) : R.pick(cols), { ws: 6, hs: 4, s: 0.05, col2: green ? C.leafDark : C.boug2 });
  }
  // свисающие плети
  const k = o.hang || 0;
  for (let i = 0; i < k; i++) { const px = x + (R() * 2 - 1) * w / 2, pz = z + (R() * 2 - 1) * d / 2; const L = R.int(2, 4); for (let j = 0; j < L; j++) b.ball(px + (R() - 0.5) * 0.2, y - j * 0.42, pz + (R() - 0.5) * 0.15, 0.24 - j * 0.03, 0.24, 0.22 - j * 0.03, R.pick(cols), { ws: 5, hs: 3, s: 0.08 + j * 0.05 }); }
}
export function hedge(b, x0, z0, x1, z1, h, seed, col = C.leaf) {
  const R = rng(seed);
  const len = Math.hypot(x1 - x0, z1 - z0), n = Math.max(2, Math.round(len / 0.9));
  if (b.grove) { for (let i = 0; i <= n; i++) { const t = i / n, q = hedgeCopy(i), S = new THREE.Matrix4().makeRotationY(R() * 6.28).scale(new THREE.Vector3(1, h, 1)).setPosition(x0 + (x1 - x0) * t + (R() - 0.5) * 0.12, h * 0.45, z0 + (z1 - z0) * t + (R() - 0.5) * 0.12); if (b.m) S.premultiply(b.m); b.grove.putM(q.key, q.hi, q.lo, S, undefined, q.o); } return; }
  for (let i = 0; i <= n; i++) { const t = i / n; b.ball(x0 + (x1 - x0) * t + (R() - 0.5) * 0.15, h * 0.45, z0 + (z1 - z0) * t + (R() - 0.5) * 0.15, 0.62, h * 0.6, 0.62, R() < 0.5 ? col : shade(col, 0.88), { ws: 6, hs: 4, s: 0.03, col2: C.leafDark }); }
}

// ---------- уличная мебель ----------
export function lampProto() {
  const b = new Batch(), c = C.lampPost, d = shade(c, 0.8);
  b.cyl(0, 0, 0, 0.24, 0.17, 0.55, 8, d);
  b.cyl(0, 0.55, 0, 0.12, 0.1, 0.12, 8, shade(c, 1.15));
  b.cyl(0, 0.6, 0, 0.085, 0.07, 4.9, 6, c, { cap: false });
  b.ball(0, 5.5, 0, 0.13, 0.13, 0.13, shade(c, 1.15), { ws: 6, hs: 4 });
  const arm = [];
  for (let i = 0; i <= 7; i++) { const t = i / 7, a = Math.PI * (1 - t) * 0.95; arm.push([0.82 + Math.cos(a) * 0.82, 5.5 + Math.sin(a) * 0.62, 0]); }
  b.tube(arm, 0.05, 5, c);
  const lx = arm[7][0], ly = arm[7][1];
  b.cyl(lx, ly - 0.2, 0, 0.3, 0.1, 0.22, 8, c);
  b.ball(lx, ly - 0.42, 0, 0.3, 0.3, 0.3, C.lamp, { ws: 8, hs: 5, g: GL(1) });
  b.cyl(lx, ly - 0.74, 0, 0.05, 0.11, 0.06, 6, c);
  return { b, lx, ly: ly - 0.42 };
}
export function benchProto(col = 0x6fb7a8) {
  const b = new Batch(), d = shade(col, 0.75);
  for (let i = 0; i < 4; i++) b.box(0, 0.42, -0.2 + i * 0.14, 1.7, 0.05, 0.11, i % 2 ? col : shade(col, 1.08));
  for (let i = 0; i < 3; i++) b.box(0, 0.6 + i * 0.16, -0.31 - i * 0.03, 1.7, 0.12, 0.05, i % 2 ? col : shade(col, 1.08), { f: 63 });
  for (const x of [-0.72, 0.72]) { b.box(x, 0, 0, 0.07, 0.42, 0.5, d); b.box(x, 0.42, -0.31, 0.07, 0.62, 0.07, d); b.box(x, 0.5, 0.05, 0.07, 0.05, 0.5, d); }
  return b;
}
export function binProto(col = 0x4f9a8a) {
  const b = new Batch();
  b.cyl(0, 0, 0, 0.26, 0.31, 0.78, 8, col);
  b.cyl(0, 0.78, 0, 0.34, 0.34, 0.07, 8, shade(col, 0.75), { top: 0x2c2430 });
  for (let i = 0; i < 8; i++) { const a = i / 8 * 6.28; b.box(Math.cos(a) * 0.3, 0.2, Math.sin(a) * 0.3, 0.035, 0.45, 0.035, shade(col, 1.2)); }
  return b;
}
export function hydrantProto() {
  const b = new Batch(), c = 0xf2c230;
  b.cyl(0, 0, 0, 0.17, 0.17, 0.08, 8, shade(c, 0.8)); b.cyl(0, 0.08, 0, 0.12, 0.11, 0.48, 8, c, { cap: false });
  b.ball(0, 0.58, 0, 0.13, 0.12, 0.13, c, { ws: 8, hs: 4 }); b.cyl(0, 0.68, 0, 0.04, 0.04, 0.06, 6, shade(c, 0.8));
  b.box(0.15, 0.3, 0, 0.1, 0.1, 0.1, shade(c, 0.85)); b.box(-0.15, 0.3, 0, 0.1, 0.1, 0.1, shade(c, 0.85));
  return b;
}
export function boothProto() { // телефонная будка
  const b = new Batch(), c = 0x3f9aa6;
  b.box(0, 0, 0, 1.0, 0.12, 1.0, shade(c, 0.7));
  for (const [x, z] of [[-0.45, -0.45], [0.45, -0.45], [0.45, 0.45], [-0.45, 0.45]]) b.box(x, 0.12, z, 0.09, 2.2, 0.09, c);
  b.box(0, 0.12, -0.45, 0.9, 2.2, 0.04, 0x9fd8dc); b.box(0.45, 0.12, 0, 0.04, 2.2, 0.82, 0x86cbd2); b.box(-0.45, 0.12, 0, 0.04, 2.2, 0.82, 0x86cbd2);
  b.box(0, 2.32, 0, 1.08, 0.28, 1.08, c, { top: shade(c, 1.15) });
  b.box(0, 2.36, 0.55, 0.8, 0.18, 0.02, 0xfff0d2, { g: GL(0.6) });
  b.box(0, 1.0, -0.36, 0.35, 0.5, 0.14, 0x2c2430);
  return b;
}
export function newsboxProto(col = 0xe35d4f) {
  const b = new Batch();
  b.box(0, 0, 0, 0.1, 0.35, 0.1, 0x3a2a36); b.box(0, 0.35, 0, 0.5, 0.62, 0.42, col, { top: shade(col, 1.15) });
  b.box(0, 0.5, 0.215, 0.38, 0.36, 0.02, 0xfff3dc);
  return b;
}
export function bollardProto(col = 0xe9d3c4) {
  const b = new Batch();
  b.cyl(0, 0, 0, 0.16, 0.13, 0.7, 8, col); b.ball(0, 0.72, 0, 0.15, 0.12, 0.15, shade(col, 1.05), { ws: 8, hs: 4 });
  return b;
}
export function mooringProto() { // причальная тумба
  const b = new Batch(), c = 0x9a6a48;
  b.cyl(0, 0, 0, 0.2, 0.18, 0.95, 8, c, { top: shade(c, 1.2) }); b.cyl(0, 0.7, 0, 0.23, 0.23, 0.09, 8, 0x3a2a36);
  return b;
}
// зонт: r — радиус, y — высота купола
export function umbrella(b, x, y0, z, r, h, colA, colB, seed = 1) {
  const n = 8, top = y0 + h, rim = top - r * 0.42;
  b.cyl(x, y0, z, 0.035, 0.035, h + 0.12, 5, 0xe9e2d8);
  for (let i = 0; i < n; i++) {
    const a0 = i / n * 6.2832 + seed, a1 = (i + 1) / n * 6.2832 + seed, col = i % 2 ? colA : colB;
    const p0 = [x + Math.cos(a0) * r, rim, z + Math.sin(a0) * r], p1 = [x + Math.cos(a1) * r, rim, z + Math.sin(a1) * r];
    b.tri([x, top, z], p1, p0, col);
    b.tri([x, top, z], p0, p1, shade(col, 0.72)); // изнанка
    b.quad(p0, p1, [p1[0], rim - 0.16, p1[2]], [p0[0], rim - 0.16, p0[2]], shade(col, 0.92));
  }
  b.ball(x, top + 0.07, z, 0.06, 0.06, 0.06, 0xe9e2d8, { ws: 5, hs: 3 });
}
export function tableSet(b, x, y, z, seed, o = {}) {
  const R = rng(seed), tc = o.table || 0xfff3dc, cc = o.chair || 0x6fb7a8;
  b.cyl(x, y, z, 0.2, 0.05, 0.7, 6, 0x5a4a52, { cap: false });
  b.cyl(x, y + 0.7, z, 0.48, 0.48, 0.05, 10, tc, { bot: true });
  const n = o.chairs || 2, a0 = R() * 6.28;
  const seats = [];
  for (let i = 0; i < n; i++) {
    const a = a0 + i / n * 6.28, cx = x + Math.cos(a) * 0.82, cz = z + Math.sin(a) * 0.82;
    b.at(cx, y, cz, -a + Math.PI / 2);
    b.box(0, 0.42, 0, 0.4, 0.05, 0.4, cc); b.box(0, 0.47, 0.18, 0.4, 0.42, 0.05, cc, { f: 63 });
    for (const [lx, lz] of [[-0.17, -0.17], [0.17, -0.17], [0.17, 0.17], [-0.17, 0.17]]) b.box(lx, 0, lz, 0.04, 0.42, 0.04, shade(cc, 0.7));
    b.pop();
    seats.push({ x: cx, z: cz, a: Math.atan2(x - cx, z - cz) });
  }
  if (o.candle !== false) { b.cyl(x, y + 0.75, z, 0.05, 0.04, 0.1, 5, 0xfff0c0, { g: GL(1) }); }
  return seats;
}
export function crate(b, x, y, z, w, h, d, col = C.wood, ry = 0) {
  b.at(x, y, z, ry);
  b.box(0, 0, 0, w, h, d, col, { top: shade(col, 0.7) });
  const k = shade(col, 0.82);
  b.box(0, h * 0.28, d / 2 + 0.01, w, 0.04, 0.01, k, { f: 16 }); b.box(0, h * 0.62, d / 2 + 0.01, w, 0.04, 0.01, k, { f: 16 });
  b.box(w / 2 + 0.01, h * 0.28, 0, 0.01, 0.04, d, k, { f: 1 }); b.box(w / 2 + 0.01, h * 0.62, 0, 0.01, 0.04, d, k, { f: 1 });
  b.pop();
}
// ящик с фруктами (наклонённый лоток)
export function fruitTray(b, x, y, z, w, d, col, ry = 0, seed = 1) {
  const R = rng(seed);
  b.at(x, y, z, ry);
  b.box(0, 0, 0, w, 0.16, d, C.wood, { top: shade(C.wood, 0.75) });
  const nx = Math.max(2, Math.round(w / 0.19)), nz = Math.max(2, Math.round(d / 0.19));
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) b.ball(-w / 2 + (i + 0.5) * w / nx, 0.2 + R() * 0.03, -d / 2 + (j + 0.5) * d / nz, 0.085, 0.085, 0.085, R() < 0.85 ? col : shade(col, 0.85), { ws: 5, hs: 3 });
  b.pop();
}
export function acProto() {
  const b = new Batch(), c = 0xe6dccf;
  b.box(0, 0, 0, 1.5, 0.12, 1.1, 0x8c7c84);
  b.box(0, 0.12, 0, 1.4, 0.72, 1.0, c, { top: shade(c, 1.04) });
  b.disc(0, 0.845, 0, 0.4, 12, 0x4a4250);
  b.disc(0, 0.85, 0, 0.13, 8, 0xb8b0b0);
  for (let i = 0; i < 6; i++) { const a = i / 6 * 6.28; b.at(0, 0.848, 0, a); b.box(0.25, 0, 0, 0.3, 0.004, 0.06, 0x8c8490, { f: 4 }); b.pop(); }
  for (let i = 0; i < 5; i++) b.box(0, 0.22 + i * 0.11, 0.505, 1.2, 0.035, 0.01, shade(c, 0.78), { f: 16 });
  for (let i = 0; i < 5; i++) b.box(0.705, 0.22 + i * 0.11, 0, 0.01, 0.035, 0.8, shade(c, 0.78), { f: 1 });
  return b;
}
export function ventProto() {
  const b = new Batch(), c = 0xcfc6c0;
  b.cyl(0, 0, 0, 0.2, 0.2, 0.5, 8, c, { cap: false }); b.cyl(0, 0.5, 0, 0.32, 0.12, 0.2, 8, shade(c, 0.9));
  return b;
}
export function tankProto() { // бак на крыше
  const b = new Batch(), c = 0xd9c8b6;
  for (const [x, z] of [[-0.6, -0.6], [0.6, -0.6], [0.6, 0.6], [-0.6, 0.6]]) b.box(x, 0, z, 0.1, 0.9, 0.1, 0x6d5a60);
  b.cyl(0, 0.9, 0, 0.95, 0.95, 1.5, 12, c, { cap: false }); b.cyl(0, 2.4, 0, 1.0, 0.1, 0.5, 12, shade(c, 0.86));
  for (const y of [1.2, 2.0]) b.cyl(0, y, 0, 0.97, 0.97, 0.08, 12, 0x8c7468, { cap: false });
  return b;
}
export function dishProto() {
  const b = new Batch();
  b.cyl(0, 0, 0, 0.05, 0.05, 0.7, 5, 0x8c8490);
  b.at(0, 0.8, 0, 0.6);
  b.cyl(0, 0, 0, 0.1, 0.55, 0.22, 10, 0xf0e8e0, { top: 0xdcd2cc });
  b.pop();
  return b;
}
// шезлонг
export function loungerProto(col = 0xfff3dc) {
  const b = new Batch();
  b.box(0, 0.22, 0.25, 0.62, 0.08, 1.3, col); b.at(0, 0.26, -0.55, 0); b.box(0, 0, 0, 0.62, 0.08, 0.6, col); b.pop();
  b.box(0, 0.3, -0.62, 0.62, 0.38, 0.08, col, { f: 63 });
  for (const [x, z] of [[-0.26, -0.5], [0.26, -0.5], [0.26, 0.8], [-0.26, 0.8]]) b.box(x, 0, z, 0.05, 0.22, 0.05, shade(col, 0.7));
  return b;
}
// спасательный круг на стене/ограждении: плоскость XY, смотрит в +Z
export function lifebuoy(b, x, y, z, r = 0.38) {
  const n = 12;
  for (let i = 0; i < n; i++) {
    const a0 = i / n * 6.2832, a1 = (i + 1) / n * 6.2832, col = (Math.floor(i / 3) % 2) ? 0xfff6ea : 0xe8452f;
    const ri = r * 0.55;
    const p = (a, rr, dz) => [x + Math.cos(a) * rr, y + Math.sin(a) * rr, z + dz];
    b.quad(p(a0, ri, 0.09), p(a0, r, 0.09), p(a1, r, 0.09), p(a1, ri, 0.09), col);
    b.quad(p(a0, r, 0.09), p(a0, r, 0), p(a1, r, 0), p(a1, r, 0.09), shade(col, 0.85));
  }
}
// чайка (сидит)
export function gullProto() {
  const b = new Batch();
  b.ball(0, 0.2, 0, 0.11, 0.1, 0.2, 0xfffaf2, { ws: 6, hs: 4, col2: 0xe6e0da });
  b.ball(0, 0.33, 0.16, 0.075, 0.075, 0.075, 0xfffaf2, { ws: 5, hs: 3 });
  b.box(0, 0.31, 0.25, 0.03, 0.03, 0.08, 0xf2a030, { f: 63 });
  b.box(0, 0.2, -0.16, 0.14, 0.05, 0.16, 0x8c8a94, { f: 63 });
  b.box(-0.04, 0, 0.02, 0.015, 0.12, 0.015, 0xf2a030); b.box(0.04, 0, 0.02, 0.015, 0.12, 0.015, 0xf2a030);
  return b;
}

// готовые образцы для «штамповки»
export const PROTO = {};
export function makeProtos() {
  PROTO.palms = [palmProto(11, { h: 7.2 }), palmProto(23, { h: 8.6, lean: 1.6 }), palmProto(37, { h: 9.8, lean: 0.8, len: 3.9 }), palmProto(51, { h: 6.2, lean: 2.0, len: 3.3 }), palmProto(64, { h: 8.0, lean: 0.4 })];
  PROTO.palmSmall = [palmProto(71, { h: 3.4, lean: 0.5, len: 2.5, r: 0.22, fronds: 10, leaf: 0.8, nuts: false }), palmProto(83, { h: 4.4, lean: 1.0, len: 2.8, r: 0.24, fronds: 10, leaf: 0.85, nuts: false })];
  PROTO.plants = [plantProto(1, 0), plantProto(2, 1), plantProto(3, 2), plantProto(4, 3), plantProto(5, 1, { pr: 0.55, ph: 0.7 }), plantProto(6, 2, { pr: 0.5, ph: 0.65 }), plantProto(7, 0, { pr: 0.5, ph: 0.6 })];
  PROTO.bush = [plantProto(21, 3, { pot: false }), plantProto(22, 1, { pot: false }), plantProto(23, 0, { pot: false }), plantProto(24, 3, { pot: false, flowers: [0xffe070, 0xffb040] })];
  PROTO.lamp = lampProto();
  PROTO.bench = benchProto(); PROTO.benchW = benchProto(0xd9a070);
  PROTO.bin = binProto(); PROTO.hydrant = hydrantProto(); PROTO.booth = boothProto();
  PROTO.news = [newsboxProto(0xe35d4f), newsboxProto(0x4f8fd0), newsboxProto(0xf2c230)];
  // места скамеек, урн, гидрантов, будок, газетных автоматов, фонарей и шезлонгов записываются (geom.js, stamp): их рисует streetprops.js (этап 11.9)
  for (const p of [PROTO.bench, PROTO.benchW, PROTO.bin, PROTO.hydrant, PROTO.booth, ...PROTO.news, PROTO.lamp.b]) p.rec = [];
  PROTO.bollard = bollardProto(); PROTO.mooring = mooringProto();
  PROTO.ac = acProto(); PROTO.vent = ventProto(); PROTO.tank = tankProto(); PROTO.dish = dishProto();
  PROTO.lounger = [loungerProto(0xfff3dc), loungerProto(0xffb0b8), loungerProto(0x9fe0c0)]; for (const p of PROTO.lounger) p.rec = [];
  PROTO.gull = gullProto(); PROTO.gull.rec = []; PROTO.gull.skip = true; // чайки не впекаются в квартал: их места забирает schedule.js (этап 11.9)
  greenProtos(PROTO); // подробные версии зелени (этап 28)
  return PROTO;
}
