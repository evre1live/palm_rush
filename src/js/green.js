// Зелень всего города с настоящими листьями (этап 28): пальмы, пальмочки, юкки, бананы, цветущие кусты, изгороди и плети бугенвиллии.
// Каждое растение — образец из props.js; здесь к нему делается подробная версия. Рисуются копиями (grove.js): вблизи — подробная, дальше —
// простая, поэтому на весь город нужно несколько мегабайт, а не сотни.
import { Batch, shade, rng } from './geom.js';
import { C } from './config.js';
import { palmHi, leafBall } from './ocean.js';
import { palmLow } from './grove.js';

export const GREEN = { near: 48, small: 34 }; // до скольких метров — подробные пальмы и мелкая зелень (при дальности вида 300 м)
const PI2 = Math.PI * 2, LEAFY = [0x3f8a48, 0x4f9f4f, 0x2f7040, 0x63b257, 0x3a7d52];
// длинный лист с жилкой: сложен вдоль, изгибается под своим весом
function blade(b, x, y, z, az, el, len, w, c0, c1, droop, o = {}) {
  const N = o.n || 6, hx = Math.cos(az), hz = Math.sin(az), P = [[0, 0]], s1 = o.s || 0.16; let px = 0, py = 0; for (let i = 1; i <= N; i++) { const a = el - droop * Math.pow(i / N, 1.4); px += Math.cos(a) * len / N; py += Math.sin(a) * len / N; P.push([px, py]); }
  const W = (t) => w * Math.pow(Math.sin(Math.PI * Math.min(1, t * (o.wide ? 0.94 : 0.86) + (o.wide ? 0.03 : 0.14))), o.wide ? 0.6 : 0.85) * (t > 0.999 ? 0 : 1), lift = o.fold === undefined ? 0.35 : o.fold;
  for (let i = 0; i < N; i++) { const t0 = i / N, t1 = (i + 1) / N, A = [x + hx * P[i][0], y + P[i][1], z + hz * P[i][0]], B = [x + hx * P[i + 1][0], y + P[i + 1][1], z + hz * P[i + 1][0]], w0 = W(t0), w1 = W(t1), a = s1 * t0 * t0, e = s1 * t1 * t1, k = (t) => shade(c0, 1), ca = k(t0), cb = i > N / 2 ? c1 : c0;
    for (const s of [-1, 1]) { const L0 = [A[0] - hz * w0 * s, A[1] + w0 * lift, A[2] + hx * w0 * s], L1 = [B[0] - hz * w1 * s, B[1] + w1 * lift, B[2] + hx * w1 * s], d = s > 0 ? 1 : 0.88; b.leaf(A, B, L0, shade(ca, 0.8 * d), shade(cb, 0.86 * d), shade(ca, d), a, e, a); if (w1 > 0) b.leaf(B, L1, L0, shade(cb, 0.86 * d), shade(cb, 1.06 * d), shade(ca, d), e, e, a); } }
}
// горшок точёный: профиль с пояском и венчиком, земля внутри
function potHi(b, r, h, col) {
  const P = [[0.70, 0], [0.78, 0.04], [0.90, 0.45], [0.98, 0.80], [1.0, 0.86], [1.10, 0.88], [1.13, 0.95], [1.10, 1.05], [0.98, 1.06], [0.93, 0.98]], N = 18;
  for (let i = 0; i < P.length - 1; i++) { const [r0, y0] = P[i], [r1, y1] = P[i + 1]; for (let k = 0; k < N; k++) { const a = k / N * PI2, e = (k + 1) / N * PI2, v = (q, rr, y) => [Math.cos(q) * rr * r, y * h, Math.sin(q) * rr * r], ny = -(r1 - r0) * r, nr = (y1 - y0) * h, l = Math.hypot(ny, nr) || 1, c = i < 2 ? shade(col, 0.86) : i > 3 ? shade(col, 1.08) : col, V = (q, rr, y) => { const p = v(q, rr, y); b.v(p[0], p[1], p[2], Math.cos(q) * nr / l, ny / l, Math.sin(q) * nr / l, c); }; V(a, r0, y0); V(e, r1, y1); V(e, r0, y0); V(a, r0, y0); V(a, r1, y1); V(e, r1, y1); } }
  b.disc(0, h * 0.99, 0, r * 0.95, 14, 0x4a3024); for (let k = 0; k < 9; k++) { const a = k * 2.4, q = r * 0.8 * Math.sqrt((k + 0.5) / 9); b.ball(Math.cos(a) * q, h * 0.99, Math.sin(a) * q, 0.045, 0.03, 0.045, k % 3 ? 0x5a3a2a : 0x8a6a52, { ws: 5, hs: 3 }); }
}
function hiPlant(seed, kind, o) {
  const R = rng(seed * 7 + 3), b = new Batch(), pr = o.pr || 0.42, ph = o.ph || 0.55, y = o.pot === false ? 0 : ph; if (o.pot !== false) potHi(b, pr, ph, o.col);
  if (kind === 0) { for (let i = 0; i < 34; i++) { const t = i / 34; blade(b, 0, y + 0.02, 0, i * 2.39996, 1.45 - t * 1.05 + (R() - 0.5) * 0.12, 0.85 + 0.55 * Math.sin(t * 2.6) + R() * 0.15, 0.05 + 0.015 * R(), R.pick([0x3f7f52, 0x4f9560, 0x356e48]), 0xb8d078, 0.25 + t * 0.7, { n: 5, fold: 0.5, s: 0.10 }); } }
  else if (kind === 1) { for (let i = 0; i < 11; i++) { const t = i / 11, az = i * 2.39996 + R() * 0.3, el = 1.38 - t * 0.75, l = 1.25 + 0.55 * (1 - t) + R() * 0.2; blade(b, Math.cos(az) * 0.05, y, Math.sin(az) * 0.05, az, el, l, 0.2 + 0.05 * R(), R.pick([0x3f9048, 0x4fa04f, 0x348044]), 0x86c25c, 1.0 + t * 0.8, { n: 7, wide: true, fold: 0.28, s: 0.16 }); }
    for (let k = 0; k < 3; k++) { const a = k * 2.2 + 0.6, h = 1.2 + 0.18 * k, x = Math.cos(a) * 0.2, z = Math.sin(a) * 0.2; b.tube([[0, y, 0], [x * 0.7, y + h * 0.6, z * 0.7], [x, y + h, z]], 0.018, 5, 0x6f9f4a, { s: 0.06 }); blade(b, x, y + h, z, a, 0.15, 0.3, 0.035, 0x5f8f4a, 0xd0586a, 0.1, { n: 3, s: 0.05 }); for (let i = 0; i < 4; i++) blade(b, x, y + h, z, a + (i - 1.5) * 0.12, 0.7 + i * 0.22, 0.24, 0.03, 0xff9a2e, 0xffc23f, -0.1, { n: 3, s: 0.05 }); blade(b, x, y + h, z, a, 0.95, 0.2, 0.018, 0x3a4fc0, 0x5a7fe0, 0, { n: 3, s: 0.05 }); } }
  else if (kind === 2) { const p = palmHi(seed + 700, { h: 0.95, r: 0.085, lx: 0.05, lz: 0.03, len: 1.35, fronds: 13, pairs: 15, small: true }); b.stamp(p, 0, y, 0); }
  else { const f = o.flow || [0xff4f8a, 0xff7ab0, 0xffb0cc]; for (const [x, h, z, r, i] of [[0, 0.42, 0, 0.44, 0], [0.24, 0.3, 0.16, 0.34, 1], [-0.24, 0.3, 0.12, 0.34, 2], [0.02, 0.28, -0.26, 0.34, 0]]) leafBall(b, x, y + h, z, r, r * 0.86, r, 92, R, { flow: f[i], fk: 0.34, len: 0.15 }); }
  return b;
}
// пучок бугенвиллии радиусом 0,42: розовые прицветники вперемешку с листьями; plet — висячая плеть
const BG = [0xff4f9a, 0xff6fb0, 0xe83f8a, 0xff8fc4];
const bougHi = (seed) => { const b = new Batch(), R = rng(seed); leafBall(b, 0, 0, 0, 0.38, 0.32, 0.38, 78, R, { pal: [...BG, ...BG, 0x4f9f4f], len: 0.17, core: 0x4a7a44, hang: 0.3 }); leafBall(b, 0, 0.01, 0, 0.27, 0.24, 0.27, 46, R, { pal: [0xe83f8a, 0xff6fb0, 0x3f8a48], len: 0.17, core: 0xc23f7a }); return b; };
const bougLo = (g) => { const b = new Batch(); for (const [x, y, z, r, c] of [[0.1, 0.06, 0.08, 0.27, 0xff6fb0], [-0.16, -0.02, 0.1, 0.24, g ? 0xf0559f : 0xff8fc4], [0.02, 0.02, -0.16, 0.25, 0x5a9a50]]) b.ball(x, y, z, r, r * 0.8, r, c, { ws: 5, hs: 3, s: 0.05 }); return b; };
const hedgeHi = (seed) => { const b = new Batch(), R = rng(seed); leafBall(b, 0, 0, 0, 0.62, 0.6, 0.62, 170, R, { len: 0.16 }); return b; };
const hedgeLo = () => { const b = new Batch(); b.ball(0, 0, 0, 0.62, 0.6, 0.62, C.leaf, { ws: 6, hs: 4, s: 0.03, col2: C.leafDark }); return b; };

// кустики в лунках пальм: с цветами (0) и без (1, 2)
const tuft = (i) => { const b = new Batch(), R = rng(560 + i); leafBall(b, 0, 0.12, 0, 0.25, 0.2, 0.25, 52, R, { len: 0.14, ...(i ? {} : { flow: 0xff4f8a, fk: 0.3 }) }); return b; };
const tuftLo = (i) => { const b = new Batch(); b.ball(0, 0.12, 0, 0.24, 0.2, 0.24, [C.boug3, C.leaf2, C.leaf][i], { ws: 5, hs: 3, s: 0.03 }); return b; };
let TU = null; export const tuftCopy = (i) => { if (!TU) TU = [0, 1, 2].map(k => ({ key: 'tuft' + k, hi: tuft(k), lo: tuftLo(k), o: { near: 38, cast: false, far: 90 } })); return TU[i]; };
let BO = null, HE = null;
export const bougCopy = (i) => { if (!BO) BO = [1, 2, 3].map(k => ({ key: 'boug' + k, hi: bougHi(500 + k), lo: bougLo(k & 1), o: { near: 56, cast: false, far: 150 } })); return BO[i % 3]; };
export const hedgeCopy = (i) => { if (!HE) HE = [1, 2].map(k => ({ key: 'hedge' + k, hi: hedgeHi(520 + k), lo: hedgeLo(), o: { near: GREEN.small, far: 170 } })); return HE[i % 2]; };
// к образцам props.js — подробные версии: Batch.stamp (geom.js) кладёт в город копию, а не запекает образец
export function greenProtos(P) {
  P.palms.forEach((p, i) => { const t = p.trunk; p.copy = { key: 'palm' + i, hi: palmHi(901 + i, { h: t.h, lx: t.lx, lz: t.lz, r: t.r0, len: [3.4, 3.5, 3.8, 3.2, 3.5][i], fronds: [20, 21, 20, 19, 22][i] }), lo: palmLow(p, 40 + i), o: { near: GREEN.near } }; });
  P.palmSmall.forEach((p, i) => { const t = p.trunk; p.copy = { key: 'palmS' + i, hi: palmHi(931 + i, { h: t.h, lx: t.lx, lz: t.lz, r: t.r0 * 0.8, len: 2.5, fronds: 16, pairs: 17 }), lo: p, o: { near: GREEN.small, far: 190 } }; });
  const pots = [[1, 0], [2, 1], [3, 2], [4, 3], [5, 1, 0.55, 0.7], [6, 2, 0.5, 0.65], [7, 0, 0.5, 0.6]], cols = [0xd9694a, 0x4fa8a0, 0xf0dcc0, 0xc85a42, 0x3f8f9a, 0xe8c9a6, 0xd9694a];
  P.plants.forEach((p, i) => { const [s, k, pr, ph] = pots[i]; p.copy = { key: 'pot' + i, hi: hiPlant(s, k, { pr, ph, col: cols[i] }), lo: p, o: { near: GREEN.small, far: 120 } }; });
  [[21, 3], [22, 1], [23, 0], [24, 3]].forEach(([s, k], i) => { P.bush[i].copy = { key: 'bush' + i, hi: hiPlant(s, k, { pot: false, flow: i === 3 ? [0xffd24a, 0xffb040, 0xffe89a] : undefined }), lo: P.bush[i], o: { near: GREEN.small, far: 130 } }; });
}
void LEAFY;
