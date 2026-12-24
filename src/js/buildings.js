// Дома в стиле ар-деко: фасады с витринами, маркизами, балконами, крыши с черепицей и техникой.
import * as THREE from 'three';
import { recordShopWin } from './shopglass.js';
import { faces, crownLine } from './facade.js';
import { unit } from './units.js';
import { mixc, shade, rng, roundRect, WXF } from './geom.js';
import { C } from './config.js';
import { CURB, addRect } from './map.js';
import { GW, GN, GL, PROTO, bougainvillea, umbrella } from './props.js';

export const FF = 23; // грани: ±X, верх, перед (без низа и задней)
const TS = 1 / 2.4;

export const STYLES = [
  { wall: C.coral, trim: C.trimCream, acc: C.mint, awn: [0x8fd9bb, 0xfff0d6], frame: C.trimTeal },
  { wall: C.peach, trim: C.white, acc: C.rose, awn: [0xff8fa8, 0xfff6ea], frame: 0xffffff },
  { wall: C.mint, trim: C.white, acc: C.coral, awn: [0xff8a6e, 0xfff0d6], frame: 0xffffff },
  { wall: C.cream, trim: C.trimTeal, acc: C.teal, awn: [0xffc94a, 0xfff6ea], frame: C.trimTeal },
  { wall: C.pink, trim: C.white, acc: C.teal, awn: [0x5fb3a1, 0xfff6ea], frame: 0xffffff },
  { wall: C.lav, trim: C.trimCream, acc: C.rose, awn: [0xff9fc0, 0xfff0d6], frame: 0xfff0d6 },
  { wall: C.butter, trim: C.white, acc: C.teal, awn: [0x4fa8b8, 0xfff6ea], frame: C.trimTeal },
  { wall: C.aqua, trim: C.white, acc: C.coral, awn: [0xff7f66, 0xfff6ea], frame: 0xffffff },
  { wall: C.white, trim: C.coral, acc: C.coral, awn: [0xff7f66, 0xfff0d6], frame: C.coral },
  { wall: C.salmon, trim: C.trimCream, acc: C.mint, awn: [0x9fe0c0, 0xfff6ea], frame: C.trimCream },
  { wall: C.rose, trim: C.trimCream, acc: C.butter, awn: [0xffd98a, 0xfff6ea], frame: 0xfff0d6 },
  { wall: C.sky, trim: C.white, acc: C.rose, awn: [0xff8fa8, 0xfff6ea], frame: 0xffffff },
];
// вывески лавок и место перед входом (этап 19: по вывеске «МОДА» находится бутик одежды Рико)
export const SIGN_SPOTS = [];
export const SHOPS = ['КАФЕ', 'ПЕКАРНЯ', 'ФРУКТЫ', 'ЦВЕТЫ', 'КНИГИ', 'ПЛАСТИНКИ', 'АПТЕКА', 'МОРОЖЕНОЕ', 'ФОТО', 'ВИДЕОПРОКАТ', 'СЁРФ', 'ПИЦЦА', 'ОЧКИ', 'ОТКРЫТКИ', 'ТАКО', 'ЧАСЫ', 'МОДА', 'ИГРУШКИ', 'АРКАДА', 'КАССЕТЫ', 'РОЛИКИ', 'СОКИ', 'ТАБАК', 'СУВЕНИРЫ', 'КУПАЛЬНИКИ', 'БАГЕТ', 'КОКТЕЙЛИ', 'ГРИЛЬ'];

// ---------- матрицы фасадов ----------
export function frameS(x0, z1, y = CURB) { return new THREE.Matrix4().makeTranslation(x0, y, z1); }
export function frameE(x1, z1, y = CURB) { const m = new THREE.Matrix4().makeRotationY(Math.PI / 2); m.setPosition(x1, y, z1); return m; }
// северная и западная стены (этап 13.3): вдоль стены X — с востока на запад и с севера на юг, Z — наружу
export function frameN(x1, z0, y = CURB) { const m = new THREE.Matrix4().makeRotationY(Math.PI); m.setPosition(x1, y, z0); return m; }
export function frameW(x0, z0, y = CURB) { const m = new THREE.Matrix4().makeRotationY(-Math.PI / 2); m.setPosition(x0, y, z0); return m; }
export function frameDiag(x, z, ang, y = CURB) { const m = new THREE.Matrix4().makeRotationY(ang); m.setPosition(x, y, z); return m; }

// ---------- элементы фасада (локально: X — вдоль стены, Y — вверх, Z — наружу) ----------
export function glass(b, u0, v0, u1, v1, n = 0.02, g = 0) {
  b.tri([u0, v0, n], [u1, v0, n], [u1, v1, n], C.glass, g); b.tri([u0, v0, n], [u1, v1, n], [u0, v1, n], C.glassHi, g);
}
export function win(b, u, v, w, h, o = {}) {
  const tr = o.frame || C.trimCream;
  glass(b, u - w / 2, v, u + w / 2, v + h, 0.02, o.g || 0);
  b.box(u, v + h, 0.045, w + 0.22, 0.1, 0.09, tr, { f: FF });
  b.box(u, v - 0.11, 0.075, w + 0.32, 0.11, 0.15, tr, { f: FF });
  b.box(u - w / 2 - 0.05, v, 0.04, 0.1, h, 0.08, tr, { f: FF }); b.box(u + w / 2 + 0.05, v, 0.04, 0.1, h, 0.08, tr, { f: FF });
  if (o.mull !== false) { b.box(u, v, 0.035, 0.055, h, 0.03, tr, { f: 19 }); if (o.cross) b.box(u, v + h * 0.62, 0.035, w, 0.055, 0.03, tr, { f: 20 }); }
  if (o.brow) b.box(u, v + h + 0.14, 0.13, w + 0.5, 0.07, 0.26, o.brow === true ? tr : o.brow, { f: FF });
  if (o.shut) { const sc = o.shut; for (const s of [-1, 1]) { const su = u + s * (w / 2 + 0.34); b.box(su, v - 0.02, 0.03, 0.44, h + 0.04, 0.05, sc, { f: FF }); for (let i = 1; i < 5; i++) b.box(su, v + h * i / 5, 0.058, 0.36, 0.03, 0.01, shade(sc, 0.8), { f: 16 }); } }
  if (o.box) {
    b.box(u, v - 0.42, 0.2, w + 0.16, 0.24, 0.28, o.boxCol || 0xd9694a, { f: FF, top: 0x5a3a2c });
    const R = o.R; const n = Math.max(3, Math.round(w / 0.3));
    for (let i = 0; i < n; i++) b.ball(u - w / 2 + (i + 0.5) * w / n, v - 0.12 + (R ? R() * 0.08 : 0), 0.22, 0.16, 0.15, 0.16, R && R() < 0.4 ? C.leaf : (o.flow || [C.boug1, C.boug3, C.hib, 0xffe070])[i % 4], { ws: 5, hs: 3, s: 0.03 });
  }
}
// круглое окно-иллюминатор
export function porthole(b, u, v, r, frame = C.trimCream, g = 0, z = 0.03, o = {}) {
  const n = o.n || 10, ro = r + (o.rim || 0.1);
  for (let i = 0; i < n; i++) {
    const a0 = i / n * 6.2832, a1 = (i + 1) / n * 6.2832;
    b.tri([u, v, z], [u + Math.cos(a0) * r, v + Math.sin(a0) * r, z], [u + Math.cos(a1) * r, v + Math.sin(a1) * r, z], i < n / 2 ? (o.c1 || C.glassHi) : (o.c0 || C.glass), g);
    b.quad([u + Math.cos(a0) * r, v + Math.sin(a0) * r, z + 0.03], [u + Math.cos(a0) * ro, v + Math.sin(a0) * ro, z + 0.03], [u + Math.cos(a1) * ro, v + Math.sin(a1) * ro, z + 0.03], [u + Math.cos(a1) * r, v + Math.sin(a1) * r, z + 0.03], frame);
  }
}
// витрина: тёплый свет внутри, намёк на интерьер
export function shopWin(b, u, w, vTop, o = {}) {
  const tr = o.frame || C.trimCream, R = o.R, v0 = 0.55;
  b.box(u, 0, 0.06, w + 0.24, v0, 0.12, o.base || shade(o.wall || C.cream, 0.82), { f: FF });
  const warm = o.warm || C.glassWarm, gl = GN(0.34);
  b.qn([u - w / 2, v0, 0.02], [u + w / 2, v0, 0.02], [u + w / 2, vTop, 0.02], [u - w / 2, vTop, 0.02], 0, 0, 1, warm, gl);
  if (!b.dry) recordShopWin(b.m, u, w, v0, vTop); // стекло можно разбить (этап 12, shopglass.js)
  // интерьер: прилавок, полки, лампы
  if (R) {
    const kind = R.int(0, 2);
    if (kind === 0) { // полки с товаром
      for (const sv of [1.25, 1.95]) { b.box(u, sv, 0.03, w * 0.86, 0.05, 0.01, 0x8a5a40, { f: 16, g: 0 }); const n = Math.round(w / 0.32); for (let i = 0; i < n; i++) if (R() < 0.8) { const hh = R.range(0.2, 0.42); b.box(u - w * 0.4 + i * (w * 0.8 / Math.max(1, n - 1)), sv + 0.05, 0.03, 0.14, hh, 0.01, R.pick([0xe35d4f, 0x4fa8b8, 0xf2c230, 0x8fd9bb, 0xff8fa8, 0xfff3dc, 0x9a6aa8]), { f: 16, g: GN(0.15) }); } }
    } else if (kind === 1) { // столики кафе
      b.box(u, v0, 0.03, w * 0.9, 0.45, 0.01, 0x9a5a48, { f: 16 });
      for (let i = 0; i < 2; i++) { const xx = u + (i - 0.5) * w * 0.45; b.box(xx, v0 + 0.45, 0.03, 0.26, 0.42, 0.01, R.pick([0x4a3a5a, 0x7a3a4a, 0x2f6f7c]), { f: 16 }); b.box(xx, v0 + 0.87, 0.03, 0.2, 0.2, 0.01, R.pick([0xc98a6a, 0xe0a888, 0x9a6a50]), { f: 16 }); }
    } else { // манекены / растения
      b.box(u, v0, 0.03, w * 0.9, 0.18, 0.01, 0xfff0d6, { f: 16 });
      for (let i = 0; i < 2; i++) { const xx = u + (i - 0.5) * w * 0.5; b.box(xx, v0 + 0.18, 0.03, 0.3, 1.0, 0.01, R.pick([0xff5a8a, 0x4fa8b8, 0xf2c230, 0xfff6ea, 0x9a6aa8]), { f: 16, g: GN(0.1) }); b.box(xx, v0 + 1.2, 0.03, 0.16, 0.2, 0.01, 0xe0a888, { f: 16 }); }
    }
    for (let i = 0; i < 2; i++) b.box(u + (i - 0.5) * w * 0.5, vTop - 0.42, 0.03, 0.22, 0.16, 0.01, 0xfff6c8, { f: 16, g: GN(0.9) });
  }
  b.box(u - w / 2 - 0.06, v0, 0.05, 0.12, vTop - v0, 0.1, tr, { f: FF }); b.box(u + w / 2 + 0.06, v0, 0.05, 0.12, vTop - v0, 0.1, tr, { f: FF });
  b.box(u, vTop, 0.05, w + 0.24, 0.12, 0.1, tr, { f: FF });
  if (w > 2.6) b.box(u, v0, 0.045, 0.07, vTop - v0, 0.05, tr, { f: 19 });
}
export function door(b, u, w, h, o = {}) {
  const tr = o.frame || C.trimCream, dc = o.col || 0x3f8f86;
  b.box(u, 0, 0.035, w, h, 0.07, dc, { f: FF });
  const pw = o.double ? w / 2 - 0.14 : w - 0.3;
  for (const s of (o.double ? [-1, 1] : [0])) {
    const cx = u + s * w / 4;
    b.qn([cx - pw / 2, h * 0.42, 0.075], [cx + pw / 2, h * 0.42, 0.075], [cx + pw / 2, h - 0.2, 0.075], [cx - pw / 2, h - 0.2, 0.075], 0, 0, 1, o.glass === false ? shade(dc, 0.85) : C.glassWarm, o.glass === false ? 0 : GN(0.3));
    b.box(cx + (o.double ? -s * (pw / 2 - 0.02) : pw / 2 - 0.02), h * 0.44, 0.09, 0.05, 0.3, 0.04, 0xf2d27a, { f: FF });
  }
  b.box(u - w / 2 - 0.07, 0, 0.05, 0.14, h + 0.14, 0.1, tr, { f: FF }); b.box(u + w / 2 + 0.07, 0, 0.05, 0.14, h + 0.14, 0.1, tr, { f: FF });
  b.box(u, h, 0.05, w, 0.14, 0.1, tr, { f: FF });
  b.box(u, -0.02, 0.3, w + 0.5, 0.06, 0.6, 0xe9d3c4, { f: FF });
}
// маркиза в полоску
export function awning(b, u, v, w, dep, drop, cA, cB, o = {}) {
  const n = Math.max(3, Math.round(w / (o.stripe || 0.56))), sw = w / n, val = o.val !== undefined ? o.val : 0.26;
  for (let i = 0; i < n; i++) {
    const u0 = u - w / 2 + i * sw, u1 = u0 + sw, col = i % 2 ? cA : cB;
    b.quad([u0, v - drop, dep], [u1, v - drop, dep], [u1, v, 0.02], [u0, v, 0.02], col);
    if (val > 0) {
      b.quad([u0, v - drop - val, dep], [u1, v - drop - val, dep], [u1, v - drop, dep], [u0, v - drop, dep], shade(col, 0.9));
      if (o.scallop !== false) b.tri([u0, v - drop - val, dep], [(u0 + u1) / 2, v - drop - val - 0.12, dep], [u1, v - drop - val, dep], shade(col, 0.9));
    }
  }
  const uL = u - w / 2, uR = u + w / 2, ce = shade(cB, 0.86);
  b.tri([uR, v, 0.02], [uR, v - drop, dep], [uR, v - drop, 0.02], ce); b.tri([uL, v, 0.02], [uL, v - drop, 0.02], [uL, v - drop, dep], ce);
  if (val > 0) { b.quad([uR, v - drop - val, 0.02], [uR, v - drop, 0.02], [uR, v - drop, dep], [uR, v - drop - val, dep], ce); }
}
export function balcony(b, u, v, w, dep, o = {}) {
  const tr = o.trim || C.trimCream;
  b.box(u, v - 0.16, dep / 2, w, 0.16, dep, tr, { f: 31 });
  if (o.solid) {
    const c = o.col || tr;
    b.box(u, v, dep - 0.06, w, 0.86, 0.12, c, { f: 31, top: tr }); b.box(u - w / 2 + 0.06, v, dep / 2, 0.12, 0.86, dep, c, { f: 31, top: tr }); b.box(u + w / 2 - 0.06, v, dep / 2, 0.12, 0.86, dep, c, { f: 31, top: tr });
    for (const s of [0.28, 0.56]) b.box(u, v + s, dep + 0.005, w * 0.82, 0.07, 0.01, o.stripe || shade(c, 0.86), { f: 16 });
  } else {
    const rc = o.rail || 0xfffaf0;
    b.box(u, v + 0.88, dep - 0.04, w, 0.07, 0.08, rc, { f: 31 }); b.box(u, v + 0.06, dep - 0.04, w, 0.05, 0.06, rc, { f: 31 });
    b.box(u - w / 2 + 0.04, v + 0.88, dep / 2, 0.07, 0.07, dep, rc, { f: 31 }); b.box(u + w / 2 - 0.04, v + 0.88, dep / 2, 0.07, 0.07, dep, rc, { f: 31 });
    const n = Math.max(3, Math.round(w / 0.3));
    for (let i = 0; i <= n; i++) b.box(u - w / 2 + 0.04 + i * (w - 0.08) / n, v, dep - 0.04, 0.05, 0.88, 0.05, rc, { f: 19 });
    for (const s of [-1, 1]) for (let i = 1; i < 3; i++) b.box(u + s * (w / 2 - 0.04), v, i * dep / 3, 0.05, 0.88, 0.05, rc, { f: 19 });
  }
}
// вывеска из атласа: центр u, низ v, высота h
export function signQuad(tb, rect, u, v, h, n = 0.13, col = 0xffffff) {
  const w = h * rect.asp;
  tb.sprite([u - w / 2, v, n], [u + w / 2, v, n], [u + w / 2, v + h, n], [u - w / 2, v + h, n], rect, col);
  return w;
}
const signCache = new Map();
export function shopSign(atlas, text, style = 0) {
  const k = text + '|' + style;
  if (signCache.has(k)) return signCache.get(k);
  const S = [
    { bg: '#fff0d6', fg: '#4a2238', border: '#f0714f', radius: 14 },
    { bg: '#3f8f86', fg: '#fff6ea', border: '#fff0d6', radius: 14 },
    { bg: '#4a2238', fg: '#ffd98a', border: '#ff8fa8', radius: 14 },
    { bg: '#ff7f66', fg: '#fff6ea', border: '#fff0d6', radius: 14 },
    { bg: '#fff6ea', fg: '#2f6f7c', border: '#8fd9bb', radius: 14 },
    { bg: '#ffd98a', fg: '#4a2238', border: '#fff6ea', radius: 14 },
  ][style % 6];
  const r = atlas.board(text, { px: 46, ls: 3, bw: 4, ...S });
  signCache.set(k, r); return r;
}

// ---------- крыши ----------
export function insetPoly(pts, d) {
  let A = 0; const n = pts.length;
  for (let i = 0; i < n; i++) { const a = pts[i], b = pts[(i + 1) % n]; A += a[0] * b[1] - b[0] * a[1]; }
  const sg = A > 0 ? 1 : -1, out = [];
  for (let i = 0; i < n; i++) {
    const p = pts[(i + n - 1) % n], c = pts[i], q = pts[(i + 1) % n];
    let n1x = (c[1] - p[1]), n1z = -(c[0] - p[0]); let l = Math.hypot(n1x, n1z) || 1; n1x /= l; n1z /= l;
    let n2x = (q[1] - c[1]), n2z = -(q[0] - c[0]); l = Math.hypot(n2x, n2z) || 1; n2x /= l; n2z /= l;
    let mx = n1x + n2x, mz = n1z + n2z; l = Math.hypot(mx, mz) || 1; mx /= l; mz /= l;
    const k = d / Math.max(0.35, mx * n1x + mz * n1z);
    out.push([c[0] - sg * mx * k, c[1] - sg * mz * k]);
  }
  return out;
}
// плоская крыша с парапетом: pts — контур, H — уровень крыши
export const ROOF_TINTS = [0xe6c9b8, 0xd9bcc2, 0xd2d6c6, 0xead6ba, 0xcfc0cc];
export function flatRoof(b, pts, H, o = {}) {
  const ph = o.ph !== undefined ? o.ph : 0.55, pw = o.pw || 0.32, cap = o.cap || C.trimCream, rc = o.roof || C.roofFlat;
  const inn = insetPoly(pts, pw), n = pts.length, top = H + ph;
  let A = 0;
  for (let i = 0; i < n; i++) { const a = pts[i], q = pts[(i + 1) % n]; A += a[0] * q[1] - q[0] * a[1]; }
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const a = pts[i], c = pts[j], ai = inn[i], ci = inn[j];
    // верх парапета
    const P = A > 0 ? [[a[0], top, a[1]], [ai[0], top, ai[1]], [ci[0], top, ci[1]], [c[0], top, c[1]]] : [[a[0], top, a[1]], [c[0], top, c[1]], [ci[0], top, ci[1]], [ai[0], top, ai[1]]];
    b.qn(P[0], P[1], P[2], P[3], 0, 1, 0, cap);
    // внутренняя стенка парапета
    const ex = ci[0] - ai[0], ez = ci[1] - ai[1], l = Math.hypot(ex, ez) || 1;
    const nx = (A > 0 ? -ez : ez) / l, nz = (A > 0 ? ex : -ex) / l;
    const Q = [[ai[0], H, ai[1]], [ci[0], H, ci[1]], [ci[0], top, ci[1]], [ai[0], top, ai[1]]];
    if (A > 0) b.qn(Q[0], Q[1], Q[2], Q[3], nx, 0, nz, shade(cap, 0.9)); else b.qn(Q[1], Q[0], Q[3], Q[2], nx, 0, nz, shade(cap, 0.9));
  }
  if (o.tb) o.tb.fan(inn, H, 1 / 6, rc); else b.poly(inn, H, H, rc, { sides: false });
  return inn;
}
// четырёхскатная черепичная крыша
export function hipRoof(ch, x0, z0, x1, z1, y, o = {}) {
  const ov = o.ov !== undefined ? o.ov : 0.55, tint = o.tint || C.terracotta;
  const X0 = x0 - ov, X1 = x1 + ov, Z0 = z0 - ov, Z1 = z1 + ov, w = X1 - X0, d = Z1 - Z0;
  const m = Math.min(w, d), hh = o.h || m * 0.5 * (o.pitch || 0.42), zc = (Z0 + Z1) / 2, xc = (X0 + X1) / 2;
  const tb = ch.roof, L = Math.hypot(m / 2, hh), t2 = shade(tint, 0.9);
  const q = (a, b, c, e, ua, ub, uc, ue, col) => tb.quad(a, b, c, e, ua, ub, uc, ue, col);
  if (w >= d) {
    const r0 = X0 + d / 2, r1 = X1 - d / 2;
    q([X0, y, Z1], [X1, y, Z1], [r1, y + hh, zc], [r0, y + hh, zc], [X0 * TS, 0], [X1 * TS, 0], [r1 * TS, L * TS], [r0 * TS, L * TS], tint);
    q([X1, y, Z0], [X0, y, Z0], [r0, y + hh, zc], [r1, y + hh, zc], [X1 * TS, 0], [X0 * TS, 0], [r0 * TS, L * TS], [r1 * TS, L * TS], t2);
    q([X1, y, Z1], [X1, y, Z0], [r1, y + hh, zc], [r1, y + hh, zc], [Z1 * TS, 0], [Z0 * TS, 0], [zc * TS, L * TS], [zc * TS, L * TS], t2);
    q([X0, y, Z0], [X0, y, Z1], [r0, y + hh, zc], [r0, y + hh, zc], [Z0 * TS, 0], [Z1 * TS, 0], [zc * TS, L * TS], [zc * TS, L * TS], tint);
    ch.main.box((r0 + r1) / 2, y + hh - 0.06, zc, r1 - r0 + 0.3, 0.16, 0.34, shade(tint, 0.82));
  } else {
    const r0 = Z0 + w / 2, r1 = Z1 - w / 2;
    q([X1, y, Z1], [X1, y, Z0], [xc, y + hh, r0], [xc, y + hh, r1], [Z1 * TS, 0], [Z0 * TS, 0], [r0 * TS, L * TS], [r1 * TS, L * TS], t2);
    q([X0, y, Z0], [X0, y, Z1], [xc, y + hh, r1], [xc, y + hh, r0], [Z0 * TS, 0], [Z1 * TS, 0], [r1 * TS, L * TS], [r0 * TS, L * TS], tint);
    q([X0, y, Z1], [X1, y, Z1], [xc, y + hh, r1], [xc, y + hh, r1], [X0 * TS, 0], [X1 * TS, 0], [xc * TS, L * TS], [xc * TS, L * TS], tint);
    q([X1, y, Z0], [X0, y, Z0], [xc, y + hh, r0], [xc, y + hh, r0], [X1 * TS, 0], [X0 * TS, 0], [xc * TS, L * TS], [xc * TS, L * TS], t2);
    ch.main.box(xc, y + hh - 0.06, (r0 + r1) / 2, 0.34, 0.16, r1 - r0 + 0.3, shade(tint, 0.82));
  }
  // карниз
  ch.main.box2(X0 + 0.05, y - 0.16, Z0 + 0.05, X1 - 0.05, y, Z1 - 0.05, o.eave || C.trimCream, { f: 51 });
  return hh;
}
// двускатная крыша, конёк вдоль X (axis='x') или Z
export function gableRoof(ch, x0, z0, x1, z1, y, o = {}) {
  const ov = o.ov !== undefined ? o.ov : 0.5, tint = o.tint || C.terracotta, t2 = shade(tint, 0.9);
  const X0 = x0 - ov, X1 = x1 + ov, Z0 = z0 - ov, Z1 = z1 + ov, tb = ch.roof, b = ch.main, wall = o.wall || C.cream;
  if (o.axis === 'z') {
    const xc = (X0 + X1) / 2, hh = o.h || (X1 - X0) * 0.5 * (o.pitch || 0.45), L = Math.hypot((X1 - X0) / 2, hh);
    tb.quad([X1, y, Z1], [X1, y, Z0], [xc, y + hh, Z0], [xc, y + hh, Z1], [Z1 * TS, 0], [Z0 * TS, 0], [Z0 * TS, L * TS], [Z1 * TS, L * TS], t2);
    tb.quad([X0, y, Z0], [X0, y, Z1], [xc, y + hh, Z1], [xc, y + hh, Z0], [Z0 * TS, 0], [Z1 * TS, 0], [Z1 * TS, L * TS], [Z0 * TS, L * TS], tint);
    b.tri([x0, y, z1], [x1, y, z1], [xc, y + hh * (x1 - x0) / (X1 - X0), z1], wall); b.tri([x1, y, z0], [x0, y, z0], [xc, y + hh * (x1 - x0) / (X1 - X0), z0], wall);
    b.box(xc, y + hh - 0.06, (Z0 + Z1) / 2, 0.34, 0.16, Z1 - Z0, shade(tint, 0.82));
    return hh;
  }
  const zc = (Z0 + Z1) / 2, hh = o.h || (Z1 - Z0) * 0.5 * (o.pitch || 0.45), L = Math.hypot((Z1 - Z0) / 2, hh);
  tb.quad([X0, y, Z1], [X1, y, Z1], [X1, y + hh, zc], [X0, y + hh, zc], [X0 * TS, 0], [X1 * TS, 0], [X1 * TS, L * TS], [X0 * TS, L * TS], tint);
  tb.quad([X1, y, Z0], [X0, y, Z0], [X0, y + hh, zc], [X1, y + hh, zc], [X1 * TS, 0], [X0 * TS, 0], [X0 * TS, L * TS], [X1 * TS, L * TS], t2);
  b.tri([x1, y, z1], [x1, y, z0], [x1, y + hh * (z1 - z0) / (Z1 - Z0), zc], wall); b.tri([x0, y, z0], [x0, y, z1], [x0, y + hh * (z1 - z0) / (Z1 - Z0), zc], wall);
  b.box((X0 + X1) / 2, y + hh - 0.06, zc, X1 - X0, 0.16, 0.34, shade(tint, 0.82));
  return hh;
}
// техника на плоской крыше
export function roofStuff(ch, x0, z0, x1, z1, y, R, o = {}) {
  const b = ch.main, w = x1 - x0, d = z1 - z0;
  if (w < 3 || d < 3) return;
  const used = [];
  if (o.avoid) { const a = o.avoid; used.push([(a[0] + a[2]) / 2, (a[1] + a[3]) / 2, a[2] - a[0] + 1.2, a[3] - a[1] + 1.2]); }
  const place = (rw, rd) => {
    for (let k = 0; k < 12; k++) {
      const px = R.range(x0 + rw / 2, x1 - rw / 2), pz = R.range(z0 + rd / 2, z1 - rd / 2);
      if (used.every(u => Math.abs(u[0] - px) > (u[2] + rw) / 2 + 0.4 || Math.abs(u[1] - pz) > (u[3] + rd) / 2 + 0.4)) { used.push([px, pz, rw, rd]); return [px, pz]; }
    }
    return null;
  };
  const area = w * d;
  // выход на крышу
  if (o.hut !== false && area > 120 && R() < 0.75) {
    const p = place(2.8, 2.8);
    if (p) { const hc = o.hutCol || 0xf0d9c4; b.box(p[0], y, p[1], 2.6, 2.3, 2.6, hc, { top: shade(hc, 0.86) }); b.box(p[0], y + 2.3, p[1], 2.9, 0.14, 2.9, C.trimCream); b.box(p[0], y, p[1] + 1.31, 0.95, 1.95, 0.04, 0x3f8f86, { f: 16 }); }
  }
  const nac = Math.min(4, Math.max(1, Math.round(area / 150))) + (R() < 0.4 ? 1 : 0);
  for (let i = 0; i < nac; i++) { const p = place(1.6, 1.2); if (p) b.stamp(PROTO.ac, p[0], y, p[1], R.pick([0, Math.PI / 2, Math.PI, -Math.PI / 2])); }
  for (let i = 0; i < R.int(1, 3); i++) { const p = place(0.7, 0.7); if (p) b.stamp(PROTO.vent, p[0], y, p[1], 0, R.range(0.8, 1.2)); }
  if (area > 220 && R() < 0.3) { const p = place(2.2, 2.2); if (p) b.stamp(PROTO.tank, p[0], y, p[1]); }
  if (R() < 0.3) { const p = place(1.2, 1.2); if (p) b.stamp(PROTO.dish, p[0], y, p[1], R() * 6.28); }
  // световой фонарь
  if (area > 160 && R() < 0.5) { const p = place(3.2, 2.2); if (p) { b.box(p[0], y, p[1], 3.0, 0.3, 2.0, 0xe6dccf); b.box(p[0], y + 0.3, p[1], 2.7, 0.05, 1.7, C.glassHi, { g: GW[R.int(0, 4)] }); b.box(p[0], y + 0.3, p[1], 0.08, 0.09, 1.7, 0xe6dccf); } }
  // трубы
  if (used.length >= 2 && R() < 0.8) {
    const a = used[used.length - 1], c = used[0];
    b.tube([[a[0], y + 0.14, a[1]], [a[0], y + 0.14, c[1]], [c[0], y + 0.14, c[1]]], 0.07, 5, 0xb8a8a8);
  }
  // пергола с зеленью
  if (area > 150 && R() < 0.35) {
    const p = place(4.4, 3.4);
    if (p) {
      const wc = 0xf6ead8;
      for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) b.box(p[0] + sx * 1.9, y, p[1] + sz * 1.4, 0.14, 2.4, 0.14, wc);
      for (let i = 0; i < 7; i++) b.box(p[0] - 1.95 + i * 0.65, y + 2.4, p[1], 0.1, 0.12, 3.3, wc);
      b.box(p[0], y + 2.3, p[1] - 1.4, 4.1, 0.12, 0.1, wc); b.box(p[0], y + 2.3, p[1] + 1.4, 4.1, 0.12, 0.1, wc);
      bougainvillea(b, p[0] + R.range(-1, 1), y + 2.3, p[1] - 0.9, 2.6, 0.7, 1.4, R.int(1, 9999), { dens: 0.7, hang: 2 });
      b.stamp(PROTO.plants[R.int(0, 6)], p[0] - 1.3, y, p[1] + 0.8, R() * 6); b.stamp(PROTO.lounger[R.int(0, 2)], p[0] + 0.6, y, p[1] + 0.3, R.range(2.6, 3.6));
    }
  }
  // горшки вдоль парапета
  for (let i = 0; i < R.int(0, 4); i++) { const p = place(0.9, 0.9); if (p) b.stamp(PROTO.plants[R.int(0, 6)], p[0], y, p[1], R() * 6, R.range(0.9, 1.3)); }
  // терраса с зонтом
  if (o.terrace || (area > 170 && R() < 0.4)) {
    const p = place(4.5, 4.5);
    if (p) {
      umbrella(b, p[0], y, p[1], 1.5, 2.3, R.pick([0xff8fa8, 0x8fd9bb, 0xffc94a, 0xff7f66]), 0xfff6ea, R() * 3);
      b.stamp(PROTO.lounger[R.int(0, 2)], p[0] - 1.2, y, p[1] + 0.9, R.range(-0.4, 0.4)); b.stamp(PROTO.lounger[R.int(0, 2)], p[0] + 1.2, y, p[1] + 0.9, R.range(-0.4, 0.4));
      b.stamp(PROTO.plants[R.int(0, 3)], p[0] + 1.9, y, p[1] - 1.5, R() * 6);
    }
  }
}

// ---------- дом ----------
// окна задних стен: по этажам и пролётам, как на фасаде; внизу (ground) — реже и ниже: там дворы и заборы
export const BACKWIN = { n: 0 }; // сколько окон на задних стенах (для проверок)
function backWins(b, M, u0, u1, floors, gh, fh, frame, Rb, ground) {
  const Wd = u1 - u0; if (Wd < 2.4) return 0;
  b.push(M); let n = 0;
  const nb = Math.max(1, Math.round(Wd / 4.3)), bw = Wd / nb, ww = Math.min(bw - 1.5, 1.5);
  if (ww < 0.7) { b.pop(); return 0; }
  for (let f = 0; f < floors; f++) {
    const low = f === 0 && ground, v = f === 0 ? (ground ? 1.2 : 0.95) : gh + (f - 1) * fh + 0.95, h = low ? Math.min(1.4, gh - 2.1) : Math.min(1.6, (f === 0 ? gh : fh) - 1.3);
    if (h < 0.8) continue;
    for (let k = 0; k < nb; k++) {
      if (low && Rb() < 0.25) continue;
      const u = u0 + (k + 0.5) * bw, lit = Rb() < 0.5 ? GW[(Rb() * 4) | 0] : 0;
      b.box(u, v - 0.09, 0.015, ww + 0.26, h + 0.18, 0.03, frame, { f: 16 }); // рамка — одна плита за стеклом
      b.box(u, v - 0.13, 0.07, ww + 0.36, 0.1, 0.14, frame, { f: 20 }); // подоконник
      glass(b, u - ww / 2, v, u + ww / 2, v + h, 0.05, lit); b.box(u, v, 0.065, 0.06, h, 0.02, frame, { f: 16 }); n++; // стекло и средник
    }
  }
  b.pop(); BACKWIN.n += n; return n;
}
// задние стены вблизи (этап 15): кондиционеры под окнами верхних этажей, на высоких домах — пожарная лестница в одном пролёте:
// железные площадки на каждом этаже с перилами и лестница между ними. Те же пролёты, что у окон (backWins)
export const BACKKIT = { ac: 0, fire: 0, spots: [] }; // сколько всего; spots — где пожарные лестницы (x, z, нормаль; для проверок и снимков)
const IRON = 0x2f2a36, ACC = 0xdcd8ce, GRILL = 0x67626e, ALL5 = 31;
function backKit(b, M, u0, u1, floors, gh, fh, R, world) {
  const Wd = u1 - u0; if (Wd < 3 || floors < 2) return;
  const nb = Math.max(1, Math.round(Wd / 4.3)), bw = Wd / nb, fk = floors >= 3 && R() < 0.55 ? (R() * nb) | 0 : -1;
  b.push(M);
  for (let f = 1; f < floors; f++) {
    const fl = gh + (f - 1) * fh, wv = fl + 0.95; // пол этажа и низ окна
    for (let k = 0; k < nb; k++) {
      const u = u0 + (k + 0.5) * bw;
      if (k === fk) {
        const w = Math.min(bw - 0.3, 3.0), L = u - w / 2, Rr = u + w / 2, y = fl - 0.02;
        b.box(u, y - 0.07, 0.6, w, 0.07, 1.1, IRON, { f: ALL5 }); // площадка
        for (const hy of [0.5, 0.98]) { b.box(u, y + hy, 1.13, w, 0.045, 0.045, IRON, { f: ALL5 }); for (const ex of [L, Rr]) b.box(ex, y + hy, 0.6, 0.045, 0.045, 1.1, IRON, { f: ALL5 }); } // перила
        for (const px of [L, u, Rr]) b.box(px, y, 1.13, 0.05, 1.0, 0.05, IRON, { f: ALL5 }); for (const ex of [L, Rr]) b.box(ex, y, 0.08, 0.05, 1.0, 0.05, IRON, { f: ALL5 }); // стойки
        if (f >= 2) { const lx = L + 0.45, y0 = fl - fh; for (const sx of [-0.22, 0.22]) b.box(lx + sx, y0, 0.75, 0.05, fh, 0.05, IRON, { f: ALL5 }); for (let r = 0.3; r < fh - 0.1; r += 0.32) b.box(lx, y0 + r, 0.75, 0.44, 0.035, 0.05, IRON, { f: ALL5 }); } // лестница вниз
        if (f === 1) { BACKKIT.fire++; const e = M.elements; if (BACKKIT.spots.length < 40) BACKKIT.spots.push({ x: e[0] * u + e[8] * 1.2 + e[12], z: e[2] * u + e[10] * 1.2 + e[14], nx: e[8], nz: e[10], floors }); }
      } else if (R() < 0.2) {
        const ox = (R() - 0.5) * 0.7, y = wv - 0.66;
        if (world && !world.cap) unit(world, M, 'ac', u + ox, y + 0.06, 0); // копией (этап 28)
        else { b.box(u + ox, y, 0.26, 0.8, 0.52, 0.48, ACC, { f: ALL5 }); b.box(u + ox, y + 0.07, 0.505, 0.64, 0.38, 0.012, GRILL, { f: 16 }); } // корпус и решётка
        if (!world || world.cap) for (const s of [-0.3, 0.3]) b.box(u + ox + s, y - 0.07, 0.26, 0.05, 0.07, 0.48, IRON, { f: ALL5 }); // кронштейны
        BACKKIT.ac++;
      }
    }
  }
  b.pop();
}
// «сухой» набор: прежний фасад проходит те же случайные числа (вход, вывеска, маркиза, крыша — как были), но ничего не рисует
const DRY = new Proxy({ dry: true, m: null }, { get: (t, k) => k in t ? t[k] : () => DRY });
export function building(world, x0, z0, x1, z1, o = {}) {
  const R = rng(o.seed || 1);
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  const ch = world.at(cx, cz), dry = !world.cap, rec = {}; let b = ch.main, tb = ch.sign; // под моделью Tripo (cap) — прежний простой фасад, иначе — подробный (facade.js)
  const st = o.style || STYLES[R.int(0, STYLES.length - 1)];
  const wall = o.wall || st.wall, trim = o.trim || st.trim, acc = o.acc || st.acc, frame = o.frame || st.frame, awn = o.awn === undefined ? st.awn : o.awn;
  const shopS = o.shopS !== undefined ? o.shopS : true, shopE = o.shopE !== undefined ? o.shopE : true;
  const floors = o.floors || 2, gh = o.gh || ((shopS && o.facS !== false) || (shopE && o.facE !== false) ? 4.5 : 3.6), fh = o.fh || 3.25;
  const Hw = gh + (floors - 1) * fh;            // высота стен от основания
  const y0 = o.baseY !== undefined ? o.baseY : CURB;
  const H = y0 + Hw;
  const rnd = o.round || 0;
  const roof = o.roof || 'flat';
  const pts = rnd ? roundRect(x0, z0, x1, z1, rnd, 6, 4) : [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
  if (!dry) b.poly(pts, y0 - (o.baseY !== undefined ? 0 : 0.3), H, wall, { smooth: true, cap: false });
  if (o.collide !== false) addRect(x0, z0, x1, z1, 'b').h = H; // высота — чтобы знать, кого дом закрывает от камеры
  const W = x1 - x0 - rnd, D = z1 - z0 - rnd;
  const info = { H, Hw, wall, trim, acc, st, signs: [] };

  // --- фасады
  const fac = (M, u0, u1, shop, side) => {
    b.push(M); tb.setM(M);
    const Wd = u1 - u0; let q = null;
    if (Wd < 1.6) { b.pop(); tb.setM(null); return; }
    const nb = Math.max(1, Math.round(Wd / (o.bay || 4.3))), bw = Wd / nb, uc = (u0 + u1) / 2; q = rec[side] = { side, u0, u1, nb, bw, shop, awn, doorBay: -1, entry: o.entry !== false };
    b.box(uc, 0, 0.045, Wd, 0.42, 0.09, shade(wall, 0.78), { f: FF });
    const vTop = Math.min(3.05, gh - 0.9);
    const aDep = side === 'S' ? 1.05 : 1.35, aDrop = side === 'S' ? 0.4 : 0.55;
    if (shop) {
      const doorBay = q.doorBay = nb > 1 ? R.int(0, nb - 1) : -1;
      for (let k = 0; k < nb; k++) {
        const u = u0 + (k + 0.5) * bw;
        if (k === doorBay) { door(b, u, 1.9, 2.5, { frame, double: true, col: R.pick([0x3f8f86, 0x4a2238, 0xfff0d6, acc]) }); glass(b, u - 0.95, 2.66, u + 0.95, vTop + 0.1, 0.02, 0); }
        else shopWin(b, u, bw - 0.9, vTop, { frame, wall, R });
      }
      const kind = o.awnKind !== undefined ? o.awnKind : (side === 'E' ? R.int(0, 1) : R.int(0, 2)); q.kind = kind;
      if (awn && kind < 2) {
        if (kind === 0 || nb === 1) awning(b, uc, vTop + 0.3, Wd - 0.5, aDep, aDrop, awn[0], awn[1]);
        else for (let k = 0; k < nb; k++) awning(b, u0 + (k + 0.5) * bw, vTop + 0.3, bw - 0.6, aDep - 0.1, aDrop, awn[0], awn[1]);
      } else {
        // козырёк ар-деко со скруглёнными торцами
        b.box(uc, vTop + 0.14, 0.3, Wd - 0.3, 0.14, 0.6, trim, { f: 31 });
        b.box(uc, vTop + 0.18, 0.605, Wd - 0.3, 0.06, 0.01, acc, { f: 16 });
      }
      // вывеска
      const name = side === 'S' ? o.sign : (o.signE !== undefined ? o.signE : o.sign2);
      if (name) {
        const r = shopSign(world.atlas, name, o.signStyle !== undefined ? o.signStyle : R.int(0, 5));
        const sv = vTop + 0.44;
        const hgt = Math.min(gh - 0.24 - sv, (Wd - 0.6) / r.asp);
        b.box(uc, sv - 0.05, 0.06, hgt * r.asp + 0.16, hgt + 0.1, 0.12, shade(trim, 0.9), { f: FF });
        signQuad(tb, r, uc, sv, hgt, 0.125); q.name = name; q.sv = sv; q.sh = hgt; q.sw = hgt * r.asp;
        info.signs.push({ side, u: uc, v: sv, w: hgt * r.asp, h: hgt });
        { const v = new THREE.Vector3(uc, 0, 2.6), n = new THREE.Vector3(0, 0, 1); const Q = b.dry ? (WXF.m ? WXF.m.clone().multiply(M) : M) : b.m; if (Q) { v.applyMatrix4(Q); n.transformDirection(Q); } const l = Math.hypot(n.x, n.z) || 1; SIGN_SPOTS.push({ name, x: v.x, z: v.z, nx: n.x / l, nz: n.z / l }); }
      }
    } else {
      const doorBay = q.doorBay = R.int(0, nb - 1);
      for (let k = 0; k < nb; k++) {
        const u = u0 + (k + 0.5) * bw;
        if (k === doorBay && o.entry !== false) { door(b, u, 1.2, 2.35, { frame, col: R.pick([0x3f8f86, 0xe35d4f, 0x4a2238, 0xffd98a]), glass: R() < 0.5 }); b.box(u, 2.6, 0.5, 2.1, 0.12, 1.0, trim, { f: 31 }); }
        else win(b, u, 1.25, Math.min(1.5, bw - 1.2), 1.55, { frame, g: GW[R.int(0, 4)] * (R() < 0.6 ? 1 : 0), shut: R() < 0.4 ? acc : null, R });
      }
    }
    // пояс между этажами
    b.box(uc, gh - 0.12, 0.07, Wd, 0.2, 0.14, trim, { f: FF });
    // верхние этажи
    const wkind = o.wkind !== undefined ? o.wkind : R.int(0, 3);
    for (let f = 1; f < floors; f++) {
      const vb = gh + (f - 1) * fh;
      for (let k = 0; k < nb; k++) {
        const u = u0 + (k + 0.5) * bw;
        const lit = R() < 0.55 ? GW[R.int(0, 3)] : 0;
        const ww = Math.min(bw - 1.5, wkind === 2 ? 2.4 : 1.55);
        const hasBal = o.balcony !== false && (wkind === 1 ? (k % 2 === 0) : wkind === 3 ? R() < 0.3 : false);
        if (hasBal) {
          win(b, u, vb + 0.25, Math.min(ww, 1.5), 2.3, { frame, g: lit, cross: true });
          balcony(b, u, vb + 0.2, Math.min(bw - 0.7, 3.2), 1.05, { trim, solid: R() < 0.45, col: wall, stripe: acc });
          if (R() < 0.5) b.stamp(PROTO.plants[R.int(0, 3)], u + R.range(-0.8, 0.8), vb + 0.2, 0.55, R() * 6, 0.75);
        } else {
          win(b, u, vb + 0.95, ww, 1.6, { frame, g: lit, brow: wkind === 2 ? trim : (R() < 0.25 ? trim : null), shut: wkind === 0 && R() < 0.5 ? acc : null, box: R() < 0.28, R, cross: wkind === 2 });
        }
      }
      if (f < floors - 1) b.box(uc, vb + fh - 0.1, 0.05, Wd, 0.12, 0.1, trim, { f: FF });
    }
    // «гоночные» полосы под карнизом
    if (o.stripes !== false && (o.stripes || R() < 0.6)) { q.stripes = true; const sy = Hw - (roof === 'flat' ? 0.15 : 0.75); for (let i = 0; i < 3; i++) b.box(uc, sy - i * 0.2, 0.03, Wd - 0.5, 0.085, 0.06, i === 1 ? trim : acc, { f: FF }); }
    // плети бугенвиллии
    if (o.boug !== false && R() < (o.boug || 0.3)) {
      const bu = R.range(u0 + 1.2, u1 - 1.2), bwid = R.range(2.2, 4.2);
      const bv = Hw - R.range(1.2, 2.2), bh = R.range(1.6, 2.6), bs = R.int(1, 9999), hang = R.int(2, 5); if (dry) q.boug = [bu, bv, bwid, bh, bs, hang]; else bougainvillea(b, bu, bv, 0.35, bwid, bh, 0.7, bs, { hang });
    }
    b.pop(); tb.setM(null);
  };
  const b0 = b; if (dry) b = DRY; // прежний фасад — «всухую»
  if (o.facS !== false) fac(frameS(x0, z1, y0), 0.3, W - (rnd ? 0 : 0.3), shopS, 'S');
  if (o.facE !== false) fac(frameE(x1, z1, y0), rnd ? rnd : 0.3, z1 - z0 - 0.3, shopE, 'E');
  b = b0; let nf = null; if (dry) nf = faces(world, x0, z0, x1, z1, y0, o, { wall, trim, acc, frame }, { ...rec, gh, fh, floors, Hw }, BACKWIN);
  // скруглённый угол: ленточное окно и полосы
  if (rnd && !dry) {
    const n = 6, ccx = x1 - rnd, ccz = z1 - rnd;
    for (let f = 0; f < floors; f++) {
      const v0 = y0 + (f === 0 ? 0.6 : gh + (f - 1) * fh + 0.95), v1 = y0 + (f === 0 ? Math.min(3.05, gh - 0.9) : gh + (f - 1) * fh + 2.55);
      for (let i = 0; i < n; i++) {
        const a0 = Math.PI / 2 * i / n, a1 = Math.PI / 2 * (i + 1) / n, rr = rnd + 0.03;
        const p0 = [ccx + Math.cos(a0) * rr, ccz + Math.sin(a0) * rr], p1 = [ccx + Math.cos(a1) * rr, ccz + Math.sin(a1) * rr];
        b.quad([p1[0], v0, p1[1]], [p0[0], v0, p0[1]], [p0[0], v1, p0[1]], [p1[0], v1, p1[1]], f === 0 ? C.glassWarm : (i % 2 ? C.glass : C.glassHi), f === 0 ? GN(0.34) : GW[(i + f) % 4]);
      }
      b.cyl(ccx, v1, ccz, rnd + 0.12, rnd + 0.12, 0.12, n, trim, { a0: 0, a1: Math.PI / 2, cap: true, flat: false });
      b.cyl(ccx, v0 - 0.12, ccz, rnd + 0.1, rnd + 0.1, 0.12, n, trim, { a0: 0, a1: Math.PI / 2, cap: true });
    }
    for (let i = 0; i < 3; i++) b.cyl(ccx, H - 0.25 - i * 0.2, ccz, rnd + 0.045, rnd + 0.045, 0.085, n, i === 1 ? trim : acc, { a0: 0, a1: Math.PI / 2, cap: false });
  }

  // окна северной и западной стен (этап 13.3): камера классики смотрит с юго-востока и их не видит, а в видах с перспективой эти стены
  // были гладкими. Окна простые — рамка, подоконник и стекло (ночью часть светится); свой счётчик случайностей: остальной город тот же
  if (o.backWin !== false) { const Rb = rng((o.seed || 1) * 7 + 13), Hf = floors;
    if (!dry) { backWins(b, frameN(x1, z0, y0), 0.3, x1 - x0 - 0.3, Hf, gh, fh, frame, Rb, o.baseY === undefined); backWins(b, frameW(x0, z0, y0), 0.3, z1 - z0 - 0.3, Hf, gh, fh, frame, Rb, o.baseY === undefined); }
    const Rk = rng((o.seed || 1) * 11 + 29); // этап 15: кондиционеры и пожарные лестницы — свой счётчик случайностей
    backKit(b, frameN(x1, z0, y0), 0.3, x1 - x0 - 0.3, Hf, gh, fh, Rk, world); backKit(b, frameW(x0, z0, y0), 0.3, z1 - z0 - 0.3, Hf, gh, fh, Rk, world); }

  // --- крыша
  if (roof === 'flat') {
    flatRoof(b, pts, H, { cap: trim, roof: o.roofCol || R.pick(ROOF_TINTS), ph: o.parapet, tb: ch.grain }); if (nf) crownLine(b, nf.B, x0, z0, x1, z1, rnd, H, o.parapet !== undefined ? o.parapet : 0.55);
    // надстройка на большой крыше
    const area = (x1 - x0) * (z1 - z0);
    info.pent = null;
    if (o.pent !== false && o.baseY === undefined && area > 230 && (o.pent || R() < 0.62)) {
      const w = x1 - x0, d = z1 - z0;
      const pw = Math.max(6, w * R.range(0.34, 0.55)), pd = Math.max(6, d * R.range(0.34, 0.55));
      const px = x0 + R.pick([1.1, w - pw - 1.1 - rnd * 0.4, (w - pw) / 2]), pz = z0 + R.pick([1.1, 1.1, d - pd - 1.1 - rnd * 0.4]);
      building(world, px, pz, px + pw, pz + pd, { baseY: H, floors: 1, gh: 3.2, shopS: false, shopE: false, entry: false, collide: false, style: st, wall: R() < 0.5 ? mixc(wall, 0xffffff, 0.35) : trim === wall ? shade(wall, 0.9) : wall, roof: R() < 0.55 ? 'hip' : 'flat', boug: 0.35, stripes: R() < 0.5, seed: R.int(1, 1e6), pent: false, hut: false, wkind: R.int(0, 2), balcony: false });
      info.pent = [px, pz, px + pw, pz + pd];
    }
    if (o.fin) { // центральный пилон ар-деко
      const fu = (x0 + x1 - rnd) / 2, fw = 2.4;
      b.box(fu, y0 + gh, z1 + 0.14, fw, Hw - gh + 1.3, 0.3, trim, { f: FF | 32 });
      b.box(fu, y0 + Hw + 1.3, z1 + 0.14, fw * 0.6, 0.8, 0.3, trim, { f: FF | 32 });
      b.box(fu, y0 + Hw + 2.1, z1 + 0.14, fw * 0.28, 0.6, 0.3, acc, { f: FF | 32 });
      for (const s of [-0.5, 0, 0.5]) b.box(fu + s * fw * 0.5, y0 + gh + 0.3, z1 + 0.3, 0.14, Hw - gh + 0.7, 0.04, acc, { f: FF });
    }
    if (o.roofStuff !== false) roofStuff(ch, x0 + 0.9, z0 + 0.9, x1 - 0.9 - rnd * 0.3, z1 - 0.9 - rnd * 0.3, H, R, { ...o, avoid: info.pent });
  } else if (roof === 'hip') {
    b.poly(pts, H, H, C.dark, { sides: false });
    hipRoof(ch, x0, z0, x1, z1, H, { tint: o.roofTint || R.pick([C.terracotta, C.terracotta, C.terracotta2, 0xe8805a]), eave: trim, pitch: o.pitch });
  } else if (roof === 'gable') {
    b.poly(pts, H, H, C.dark, { sides: false });
    gableRoof(ch, x0, z0, x1, z1, H, { tint: o.roofTint || C.terracotta, wall, axis: o.axis || ((x1 - x0) >= (z1 - z0) ? 'x' : 'z'), pitch: o.pitch });
  }
  return info;
}
