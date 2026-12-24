// Показательная улица «Оушен-драйв» (этап 23): два квартала у отеля «Солана», сделанные для взгляда с тротуара.
// Дома — из кода по деталям: окна утоплены в стену, рамы, подоконники, козырьки, балконы с перилами, карнизы с профилем, ребристые
// пилоны, неоновые вывески поперёк фасада; за стёклами — комнаты (rooms.js). Терраса с живой изгородью, пальмы и кусты с листьями,
// люки, решётки. Крупное лежит в слое main, мелкое — в fine (вдали прячется), пальмы вдали — в far.
import * as THREE from 'three';
import { Batch, shade, mixc, rng, wetLight } from './geom.js';
import { C } from './config.js';
import { CURB, addRect, addCircle, VX, HZ, RT, VT } from './map.js';
import { U } from './gfx.js';
import { GN, PROTO, halo, pool } from './props.js';
import { frameS, frameE, frameN, frameW, flatRoof, roofStuff, SIGN_SPOTS } from './buildings.js';
import { recordShopWin } from './shopglass.js';
import { neonOn } from './deco.js';
import { ROOM } from './rooms.js';
import { tr } from './lang.js';

// квартал показа: x0, z0, x1, z1 (тротуары, лунки пальм, рисунок плитки)
export const OCEAN = { x0: VX[8] - 12.5, z0: HZ[1] + 2, x1: VX[8] + 10.2, z1: HZ[3] - 2 };
// пальмы с листочками стоят и на бульваре у «Соланы», до середины квартала
export const oceanPalm = (x, z) => x > VX[8] - 44 && x < OCEAN.x1 && z > OCEAN.z0 && z < OCEAN.z1;
export const inOcean = (x, z) => x > OCEAN.x0 && x < OCEAN.x1 && z > OCEAN.z0 && z < OCEAN.z1;
// места моделей Tripo на улице: вид → [{ x, y, z, ry, sc, v }] (рисует StreetProps, третий набор)
export const OCEAN_SPOTS = { trolley: [], menu: [], cafe: [], meter: [], agave: [], cart: [], valet: [], sofa: [], monstera: [] };
export const OCEAN_SET = Object.fromEntries(Object.keys(OCEAN_SPOTS).map(k => [k, { model: 'oc-' + k, list: () => OCEAN_SPOTS[k] }]));
export const OCEAN_IDS = Object.values(OCEAN_SET).map(t => t.model);
export const OCEAN_STAT = { houses: 0, rooms: 0, palms: 0, leaves: 0, holes: 0 }; // для проверок
const put = (k, x, z, ry, o = {}) => { OCEAN_SPOTS[k].push({ x, y: o.y === undefined ? CURB : o.y, z, ry, sc: o.sc || 1, v: 0 }); if (o.r) addCircle(x, z, o.r, o.tag || 'table', 0, o.h || 1.1); };

const BRASS = 0xe8b95a, FF5 = 31, PI = Math.PI;

// ---------- набор деталей: координаты фасада — u вдоль стены, v вверх, n наружу ----------
export class Kit {
  constructor(world, cx, cz, seed) { const ch = this.ch = world.at(cx, cz); this.world = world; this.b = ch.main; this.f = ch.fine; this.r = ch.room; this.R = rng(seed); this.M = null; }
  on(M) { this.M = M; this.b.push(M); this.f.push(M); this.r.push(M); return this; }
  off() { this.b.pop(); this.f.pop(); this.r.pop(); this.M = null; return this; }
  w(u, v, n) { const e = this.M.elements; return [e[0] * u + e[4] * v + e[8] * n + e[12], e[1] * u + e[5] * v + e[9] * n + e[13], e[2] * u + e[6] * v + e[10] * n + e[14]]; }
  // стена с проёмами. H: [{ u, v, w, h, d — глубина, arch — высота свода, round — круглое }]
  wall(u0, v0, u1, v1, H, col, n = 0) {
    const b = this.b, vs = [v0, v1]; for (const h of H) vs.push(h.v, h.v + h.h);
    const s0 = b.s; b.s = this.pat || s0; // узор стены: кирпич, доски, камень (этап 28)
    const V = [...new Set(vs.map(x => +x.toFixed(4)))].filter(x => x >= v0 - 1e-4 && x <= v1 + 1e-4).sort((a, c) => a - c);
    for (let i = 0; i < V.length - 1; i++) {
      const a = V[i], c = V[i + 1], m = (a + c) / 2, cut = H.filter(h => h.v < m && h.v + h.h > m).map(h => [h.u - h.w / 2, h.u + h.w / 2]).sort((p, q) => p[0] - q[0]); let x = u0;
      for (const [p, q] of cut) { if (p > x + 1e-3) b.quad([x, a, n], [p, a, n], [p, c, n], [x, c, n], col); x = Math.max(x, q); }
      if (x < u1 - 1e-3) b.quad([x, a, n], [u1, a, n], [u1, c, n], [x, c, n], col);
    }
    b.s = s0; for (const h of H) this.reveal(h, col, n);
    OCEAN_STAT.holes += H.length;
  }
  // откосы проёма: к стеклу темнее; свод и круг — по дуге, углы до прямоугольника заполнены
  reveal(h, col, n = 0) {
    const b = this.b, d = h.d || 0.22, p = h.u - h.w / 2, q = h.u + h.w / 2, y0 = h.v, y1 = h.v + h.h, A = shade(col, 0.94), B = shade(col, 0.6), z = n - d;
    if (h.round) {
      const r = h.w / 2, cy = h.v + r, N = 20;
      for (let i = 0; i < N; i++) { const a = i / N * 2 * PI, e = (i + 1) / N * 2 * PI, ca = Math.cos(a), sa = Math.sin(a), ce = Math.cos(e), se = Math.sin(e), ka = r / Math.max(Math.abs(ca), Math.abs(sa)), ke = r / Math.max(Math.abs(ce), Math.abs(se));
        b.quad([h.u + ca * r, cy + sa * r, n], [h.u + ca * ka, cy + sa * ka, n], [h.u + ce * ke, cy + se * ke, n], [h.u + ce * r, cy + se * r, n], col, undefined, this.pat || undefined);
        b.quadG([h.u + ca * r, cy + sa * r, z], [h.u + ca * r, cy + sa * r, n], [h.u + ce * r, cy + se * r, n], [h.u + ce * r, cy + se * r, z], B, A, A, B); }
      return;
    }
    const rise = h.arch || 0, ys = y1 - rise;
    b.quadG([p, y0, n], [p, y0, z], [p, ys, z], [p, ys, n], A, B, B, A); b.quadG([q, y0, z], [q, y0, n], [q, ys, n], [q, ys, z], B, A, A, B);
    if (!h.open) b.quadG([p, y0, n], [q, y0, n], [q, y0, z], [p, y0, z], A, A, B, B);
    if (!rise) { b.quadG([p, y1, z], [q, y1, z], [q, y1, n], [p, y1, n], B, B, A, A); return; }
    const N = 14; let u = p, v = ys;
    for (let i = 1; i <= N; i++) { const a = PI - i / N * PI, u2 = h.u + Math.cos(a) * h.w / 2, v2 = ys + Math.sin(a) * rise; b.quad([u, v, n], [u2, v2, n], [u2, y1, n], [u, y1, n], col, undefined, this.pat || undefined); b.quadG([u, v, z], [u2, v2, z], [u2, v2, n], [u, v, n], B, B, A, A); u = u2; v = v2; }
  }
  bar(b, u0, v0, u1, v1, n0, n1, col, f = FF5) { b.box((u0 + u1) / 2, v0, (n0 + n1) / 2, u1 - u0, v1 - v0, n1 - n0, col, { f }); }
  // рама и стекло в проёме h; o: st — рисунок переплёта, col, room — вид комнаты, lit
  frame(h, o = {}) {
    const f = this.f, z = -(h.d || 0.22), c = o.col || 0xffffff, t = o.t || 0.065, R = this.R, st = o.st || 'cas', y0 = h.v + (h.open ? 0 : 0), y1 = h.v + h.h, p = h.u - h.w / 2, q = h.u + h.w / 2;
    const rm = { type: o.room === undefined ? 5 + (R() * 3 | 0) : o.room, w: Math.max(3.1, h.w + 1), h: 2.75, d: 3.4, kind: o.kind === undefined ? 1 : o.kind, seed: R(), lit: o.lit === undefined ? 1 : o.lit, y: o.y === undefined ? 0.85 : o.y, ...(o.box || {}) };
    OCEAN_STAT.rooms++;
    if (h.round) {
      const r = h.w / 2, cy = h.v + r, N = 20, P = []; for (let i = 0; i < N; i++) { const a = i / N * 2 * PI; P.push([h.u + Math.cos(a) * (r - 0.02), cy + Math.sin(a) * (r - 0.02)]); }
      this.r.poly(P, z + 0.015, { ...rm, w: 3.1, x: 3.1 / 2 - r, u0: p, v0: h.v });
      this.ring(h.u, cy, r - 0.075, r, z, z + 0.07, c); this.ring(h.u, cy, r, r + 0.13, -0.02, 0.06, o.trim || c);
      this.bar(f, h.u - 0.025, cy - r + 0.05, h.u + 0.025, cy + r - 0.05, z, z + 0.05, c); this.bar(f, h.u - r + 0.05, cy - 0.025, h.u + r - 0.05, cy + 0.025, z, z + 0.05, c); return;
    }
    const rise = h.arch || 0, P = [[p, y0], [q, y0]]; rm.x = (rm.w - h.w) / 2;
    if (rise) { const N = 14; for (let i = 0; i <= N; i++) { const a = i / N * PI; P.push([h.u + Math.cos(a) * h.w / 2, y1 - rise + Math.sin(a) * rise]); } } else P.push([q, y1], [p, y1]);
    this.r.poly(P, z + 0.015, { ...rm, u0: p, v0: y0 });
    const B = (a, d, e, g, n = 0.07) => this.bar(f, a, d, e, g, z, z + n, c), ys = y1 - rise;
    B(p, y0, p + t, ys); B(q - t, y0, q, ys); B(p + t, y0, q - t, y0 + t); if (!rise) B(p + t, y1 - t, q - t, y1);
    else { const N = 14; for (let i = 0; i < N; i++) { const a = i / N * PI, e = (i + 1) / N * PI, k = 1 - t / (h.w / 2), k2 = 1 - t / rise, pt = (x, kk, k3) => [h.u + Math.cos(x) * h.w / 2 * kk, ys + Math.sin(x) * rise * k3, z + 0.07]; f.quad(pt(a, k, k2), pt(a, 1, 1), pt(e, 1, 1), pt(e, k, k2), c); } B(p + t, ys - 0.03, q - t, ys + 0.03, 0.06); }
    const s = t * 0.42, mid = (y) => B(p + t, y - s, q - t, y + s, 0.055), stile = (x, a = y0 + t, e = ys - (rise ? 0 : t)) => B(x - s, a, x + s, e, 0.055);
    if (st === 'cas') { stile(h.u); mid(y0 + h.h * 0.7); }
    else if (st === 'bar3') { for (const k of [0.25, 0.5, 0.75]) mid(y0 + (ys - y0) * k); stile(h.u - h.w / 6); stile(h.u + h.w / 6); }
    else if (st === 'tri') { stile(h.u - h.w / 4); stile(h.u + h.w / 4); mid(y0 + h.h * 0.74); }
    else if (st === 'fr') { stile(h.u); B(h.u - 0.09, y0 + t, h.u - s, y1 - t, 0.06); B(h.u + s, y0 + t, h.u + 0.09, y1 - t, 0.06); for (const k of [0.32, 0.66]) mid(y0 + h.h * k); this.bar(f, p + t, y0 + t, q - t, y0 + 0.42, z + 0.01, z + 0.05, c); for (const d of [-1, 1]) this.bar(f, h.u + d * 0.07 - 0.012, y0 + 0.98, h.u + d * 0.07 + 0.012, y0 + 1.16, z + 0.06, z + 0.11, BRASS); }
    else if (st === 'grid') { stile(h.u - h.w / 6); stile(h.u + h.w / 6); mid(y0 + (ys - y0) * 0.5); }
  }
  // плоское кольцо с толщиной
  ring(u, v, r0, r1, n0, n1, col, a0 = 0, a1 = 2 * PI, N = 20) {
    const f = this.f; for (let i = 0; i < N; i++) { const a = a0 + (a1 - a0) * i / N, e = a0 + (a1 - a0) * (i + 1) / N, ca = Math.cos(a), sa = Math.sin(a), ce = Math.cos(e), se = Math.sin(e), pt = (c, s, r, n) => [u + c * r, v + s * r, n];
      f.quad(pt(ca, sa, r0, n1), pt(ca, sa, r1, n1), pt(ce, se, r1, n1), pt(ce, se, r0, n1), col); f.quad(pt(ca, sa, r1, n1), pt(ca, sa, r1, n0), pt(ce, se, r1, n0), pt(ce, se, r1, n1), shade(col, 0.9)); f.quad(pt(ca, sa, r0, n0), pt(ca, sa, r0, n1), pt(ce, se, r0, n1), pt(ce, se, r0, n0), shade(col, 0.75)); }
  }
  sill(u, v, w, col, dep = 0.16) { const f = this.f; this.bar(f, u - w / 2 - 0.12, v - 0.07, u + w / 2 + 0.12, v, -0.2, dep, col); this.bar(f, u - w / 2 - 0.07, v - 0.13, u + w / 2 + 0.07, v - 0.07, 0, dep * 0.55, shade(col, 0.93), 27); }
  // наличник вокруг проёма
  casing(h, col, k = 0.12, dep = 0.05) { const f = this.f, p = h.u - h.w / 2, q = h.u + h.w / 2, y1 = h.v + h.h; this.bar(f, p - k, h.v, p, y1, 0, dep, col); this.bar(f, q, h.v, q + k, y1, 0, dep, col); this.bar(f, p - k - 0.04, y1, q + k + 0.04, y1 + k * 1.2, 0, dep + 0.02, col); }
  // плита по контуру P [[u, n], …] от стены влево-наружу-вправо к стене: гладкие бока, фаска снизу, верх и низ
  slab(b, P, v0, v1, col, o = {}) {
    const N = P.length, bev = o.bevel || 0, nr = P.map((p, i) => { const e = (i0, i1) => { const du = P[i1][0] - P[i0][0], dn = P[i1][1] - P[i0][1], l = Math.hypot(du, dn) || 1; return [-dn / l, du / l]; }; const a = i ? e(i - 1, i) : null, c = i < N - 1 ? e(i, i + 1) : null; if (!a) return [c, c]; if (!c) return [a, a]; if (a[0] * c[0] + a[1] * c[1] > 0.6) { const m = [a[0] + c[0], a[1] + c[1]], l = Math.hypot(m[0], m[1]); return [[m[0] / l, m[1] / l], [m[0] / l, m[1] / l]]; } return [a, c]; });
    const side = (ya, yb, oa, ob, c, ny) => { for (let i = 0; i < N - 1; i++) { const p = P[i], q = P[i + 1], a = nr[i][1], e = nr[i + 1][0], V = (pt, n, y, of) => b.v(pt[0] - n[0] * of, y, pt[1] - n[1] * of, n[0], ny, n[1], c); V(p, a, ya, oa); V(q, e, ya, oa); V(q, e, yb, ob); V(p, a, ya, oa); V(q, e, yb, ob); V(p, a, yb, ob); } };
    if (bev) { side(v0, v0 + bev, bev, 0, shade(col, 0.88), -0.7); side(v0 + bev, v1, 0, 0, col, 0); } else side(v0, v1, 0, 0, o.side || col, 0);
    if (o.top !== false) for (let i = 1; i < N - 1; i++) { b.v(P[0][0], v1, P[0][1], 0, 1, 0, o.topCol || col); b.v(P[i][0], v1, P[i][1], 0, 1, 0, o.topCol || col); b.v(P[i + 1][0], v1, P[i + 1][1], 0, 1, 0, o.topCol || col); }
    if (o.bot !== false) { const c = o.botCol || shade(col, 0.72), I = (i) => [P[i][0] - nr[i][0][0] * bev, P[i][1] - nr[i][0][1] * bev]; for (let i = 1; i < N - 1; i++) for (const k of [0, i + 1, i]) { const q = I(k); b.v(q[0], v0, q[1], 0, -1, 0, c); } }
  }
  // контур козырька или балкона: u0…u1, вылет dep, радиус углов r
  lip(u0, u1, dep, r = 0.5, seg = 6) { r = Math.min(r, dep, (u1 - u0) / 2); const P = [[u0, 0]]; for (let i = 0; i <= seg; i++) { const a = PI - i / seg * PI / 2; P.push([u0 + r + Math.cos(a) * r, dep - r + Math.sin(a) * r]); } for (let i = 0; i <= seg; i++) { const a = PI / 2 - i / seg * PI / 2; P.push([u1 - r + Math.cos(a) * r, dep - r + Math.sin(a) * r]); } P.push([u1, 0]); return P; }
  brow(u0, u1, v, dep, col, th = 0.13, neon = 0) { this.slab(this.b, this.lip(u0, u1, dep, dep), v, v + th, col, { bevel: 0.04 }); this.bar(this.f, u0 + 0.05, v + th, u1 - 0.05, v + th + 0.05, 0, 0.06, shade(col, 0.95)); if (neon) this.neonPath(this.lip(u0, u1, dep + 0.03, dep), v + th * 0.55, neon); }
  // неоновая трубка вдоль контура
  neonPath(P, v, col, r = 0.022) { const f = this.f, pts = P.map(p => [p[0], v, p[1]]); f.tube(pts, r, 5, col, { g: GN(0.95) }); for (let i = 2; i < P.length - 2; i += 5) { const w = this.w(P[i][0], v, P[i][1] + 0.05); wetLight(w[0], w[1], w[2], 1.4, shade(col, 0.45)); } }
  tubeN(u0, v0, u1, v1, n, col, r = 0.024) { this.f.tube([[u0, v0, n], [u1, v1, n]], r, 5, col, { g: GN(0.95) }); const w = this.w((u0 + u1) / 2, (v0 + v1) / 2, n + 0.05); wetLight(w[0], w[1], w[2], 1.6, shade(col, 0.45)); }
  balcony(u, v, w, dep, o = {}) {
    const f = this.f, tr = o.trim || 0xfff6ea, P = this.lip(u - w / 2, u + w / 2, dep, o.r === undefined ? 0.45 : o.r), rc = o.rail || 0xffffff;
    this.slab(this.b, P, v - 0.17, v, tr, { bevel: 0.05, topCol: 0xd9a58c }); const Q = this.lip(u - w / 2 + 0.06, u + w / 2 - 0.06, dep - 0.06, o.r === undefined ? 0.4 : Math.max(0.01, o.r - 0.05));
    if (o.kind === 'solid') { this.slab(f, Q, v, v + 0.86, o.col || tr, { top: false, bot: false }); const I = Q.map(p => p).reverse(); for (let i = 0; i < I.length - 1; i++) f.quad([I[i][0], v, I[i][1] - 0.09], [I[i + 1][0], v, I[i + 1][1] - 0.09], [I[i + 1][0], v + 0.86, I[i + 1][1] - 0.09], [I[i][0], v + 0.86, I[i][1] - 0.09], shade(o.col || tr, 0.85)); this.slab(f, this.lip(u - w / 2, u + w / 2, dep, 0.45), v + 0.84, v + 0.93, tr, { bot: false }); for (const k of [0.24, 0.38, 0.52]) this.slab(f, Q.map(p => [p[0], p[1] + 0.012]), v + k, v + k + 0.07, o.acc || BRASS, { top: false, bot: false }); return; }
    const pts = (y) => Q.map(p => [p[0], v + y, p[1]]); f.tube(pts(0.97), 0.032, 7, rc); f.tube(pts(0.09), 0.018, 5, rc);
    let L = 0; const S = [0]; for (let i = 1; i < Q.length; i++) { L += Math.hypot(Q[i][0] - Q[i - 1][0], Q[i][1] - Q[i - 1][1]); S.push(L); }
    const at = (s) => { let i = 1; while (i < S.length - 1 && S[i] < s) i++; const t = (s - S[i - 1]) / (S[i] - S[i - 1] || 1); return [Q[i - 1][0] + (Q[i][0] - Q[i - 1][0]) * t, Q[i - 1][1] + (Q[i][1] - Q[i - 1][1]) * t]; };
    if (o.kind === 'tube') { for (const y of [0.32, 0.54, 0.76]) f.tube(pts(y), 0.018, 5, rc); const n = Math.max(3, Math.round(L / 0.95)); for (let i = 0; i <= n; i++) { const q = at(L * i / n); f.cyl(q[0], v, q[1], 0.026, 0.026, 0.96, 6, rc, { cap: false }); } }
    else { const n = Math.round(L / 0.125); for (let i = 0; i <= n; i++) { const q = at(L * i / n); f.box(q[0], v + 0.09, q[1], 0.022, 0.86, 0.022, rc, { f: 51 }); }
      const k = Math.max(1, Math.round((w - 0.8) / 0.62)); for (let i = 0; i < k; i++) this.ringN(u + (i - (k - 1) / 2) * 0.62, v + 0.52, 0.15, 0.185, dep - 0.075, dep - 0.045, o.acc || BRASS); }
  }
  ringN(u, v, r0, r1, n0, n1, col) { const f = this.f, N = 14; for (let i = 0; i < N; i++) { const a = i / N * 2 * PI, e = (i + 1) / N * 2 * PI, p = (x, r, n) => [u + Math.cos(x) * r, v + Math.sin(x) * r, n]; f.quad(p(a, r0, n1), p(a, r1, n1), p(e, r1, n1), p(e, r0, n1), col); f.quad(p(e, r0, n0), p(e, r1, n0), p(a, r1, n0), p(a, r0, n0), shade(col, 0.8)); f.quad(p(a, r1, n1), p(a, r1, n0), p(e, r1, n0), p(e, r1, n1), shade(col, 0.9)); } }
  shutter(u, v, w, h, col) { const f = this.f, d = shade(col, 0.72); this.bar(f, u - w / 2, v, u + w / 2, v + h, 0, 0.035, d); for (const [a, c] of [[u - w / 2, u - w / 2 + 0.06], [u + w / 2 - 0.06, u + w / 2]]) this.bar(f, a, v, c, v + h, 0.03, 0.07, col); for (const y of [v, v + h * 0.5 - 0.03, v + h - 0.07]) this.bar(f, u - w / 2 + 0.06, y, u + w / 2 - 0.06, y + 0.07, 0.03, 0.07, col);
    const n = Math.round((h - 0.2) / 0.1); for (let i = 0; i < n; i++) { const y = v + 0.08 + i * (h - 0.18) / n; f.quad([u - w / 2 + 0.06, y, 0.066], [u + w / 2 - 0.06, y, 0.066], [u + w / 2 - 0.06, y + 0.07, 0.036], [u - w / 2 + 0.06, y + 0.07, 0.036], col); } }
  flowerBox(u, v, w, col) { const f = this.f; this.bar(f, u - w / 2, v - 0.3, u + w / 2, v - 0.04, 0.04, 0.3, col); this.bar(f, u - w / 2 - 0.03, v - 0.09, u + w / 2 + 0.03, v - 0.03, 0.02, 0.33, shade(col, 1.08)); leafBall(f, u, v + 0.06, 0.18, w / 2, 0.2, 0.2, Math.round(w * 110), this.R, { flow: this.R.pick([0xff4f8a, 0xffc23f, 0xff7a4a, 0xf4f0ff]), fk: 0.35, hang: 0.3 }); }
  // маркиза: выгнутое полотно в полоску, снизу изнанка, волан полукругами, кронштейны
  awning(u, v, w, dep, drop, cA, cB, sw0 = 0.36) {
    const f = this.f, n = Math.max(3, Math.round(w / sw0) | 1), sw = w / n, K = 5, P = []; for (let k = 0; k <= K; k++) { const s = k / K; P.push([0.03 + (dep - 0.03) * s, v - drop * Math.pow(s, 1.55)]); }
    for (let i = 0; i < n; i++) { const a = u - w / 2 + i * sw, c = a + sw, col = i % 2 ? cA : cB, und = shade(col, 0.62);
      for (let k = 0; k < K; k++) { const [n0, y0] = P[k], [n1, y1] = P[k + 1]; f.quad([a, y1, n1], [c, y1, n1], [c, y0, n0], [a, y0, n0], shade(col, 1 - 0.05 * k)); f.quad([c, y1 - 0.012, n1], [a, y1 - 0.012, n1], [a, y0 - 0.012, n0], [c, y0 - 0.012, n0], und); }
      const yb = v - drop, y2 = yb - 0.17, m = (a + c) / 2, r = sw / 2; f.quad([a, y2, dep], [c, y2, dep], [c, yb, dep], [a, yb, dep], shade(col, 0.93)); f.quad([c, y2, dep - 0.012], [a, y2, dep - 0.012], [a, yb, dep - 0.012], [c, yb, dep - 0.012], und);
      for (let k = 0; k < 6; k++) { const x = PI + k / 6 * PI, z = PI + (k + 1) / 6 * PI; f.tri([m, y2, dep], [m + Math.cos(x) * r, y2 + Math.sin(x) * r * 0.8, dep], [m + Math.cos(z) * r, y2 + Math.sin(z) * r * 0.8, dep], shade(col, 0.93)); f.tri([m, y2, dep - 0.012], [m + Math.cos(z) * r, y2 + Math.sin(z) * r * 0.8, dep - 0.012], [m + Math.cos(x) * r, y2 + Math.sin(x) * r * 0.8, dep - 0.012], und); } }
    for (const s of [-1, 1]) { const x = u + s * w / 2, c = shade(cB, 0.86); for (let k = 0; k < K; k++) { const A = [x, P[k][1], P[k][0]], B = [x, P[k + 1][1], P[k + 1][0]], D = [x, v - drop, P[k][0]], E = [x, v - drop, P[k + 1][0]]; if (s > 0) f.quad(D, E, B, A, c); else f.quad(E, D, A, B, c); if (s > 0) f.quad(E, D, A, B, shade(c, 0.7)); else f.quad(D, E, B, A, shade(c, 0.7)); } f.tube([[x - s * 0.06, v - drop - 0.55, 0.02], [x - s * 0.06, v - drop + 0.02, dep - 0.03]], 0.016, 5, 0xe8e4dc); }
    f.tube([[u - w / 2, v - drop, dep - 0.02], [u + w / 2, v - drop, dep - 0.02]], 0.018, 5, 0xe8e4dc);
  }
  // витрина: цоколь с плиткой, тонкая рама, зал за стеклом
  shop(u, w, vTop, o = {}) {
    const h = { u, v: 0.46, w, h: vTop - 0.46, d: 0.2 }, f = this.f, fc = o.frame || BRASS, z = -0.2, p = u - w / 2, q = u + w / 2, y0 = 0.46;
    this.holes.push(h); this.later(() => {
      this.r.pane(p, y0, q, vTop, z + 0.015, { type: o.room || 0, w: w + 1.2, h: Math.max(3, vTop + 0.25), d: 4.6, y: y0, kind: 0, seed: this.R(), lit: 1 }); OCEAN_STAT.rooms++;
      recordShopWin(this.M, u, w - 0.1, y0, vTop);
      const t = 0.05; for (const [a, b2, c, d] of [[p, y0, p + t, vTop], [q - t, y0, q, vTop], [p, y0, q, y0 + t], [p, vTop - t, q, vTop], [p, vTop - 0.52, q, vTop - 0.48]]) this.bar(f, a, b2, c, d, z, z + 0.07, fc);
      const k = Math.max(1, Math.round(w / 1.7)); for (let i = 1; i < k; i++) this.bar(f, p + w * i / k - 0.022, y0, p + w * i / k + 0.022, vTop, z, z + 0.06, fc);
      this.bar(f, p - 0.08, 0.40, q + 0.08, 0.46, -0.18, 0.09, o.trim || 0xfff6ea); const tw = 0.3, tn = Math.round(w / tw); for (let i = 0; i < tn; i++) this.bar(f, p + (i + 0.06) * w / tn, 0.06, p + (i + 0.94) * w / tn, 0.37, 0, 0.025, i % 2 ? (o.tileA || 0x3fa8a8) : (o.tileB || 0xfff2da));
    });
  }
  door(u, w, h, o = {}) {
    const H = { u, v: 0, w, h, d: o.d || 0.55, arch: o.arch || 0, open: true }, f = this.f, z = -H.d + 0.05, c = o.col || 0x2a8f8a, dh = o.arch ? h - o.arch : h - 0.55;
    this.holes.push(H); this.later(() => {
      const t = 0.1; for (const s of w > 1.3 ? [-1, 1] : [0]) { const lw = w > 1.3 ? w / 2 : w, a = s < 0 ? u - w / 2 : s > 0 ? u : u - w / 2, e = a + lw;
        this.bar(f, a, 0.02, a + t, dh, z, z + 0.06, c); this.bar(f, e - t, 0.02, e, dh, z, z + 0.06, c); this.bar(f, a + t, 0.02, e - t, 0.36, z, z + 0.055, c); this.bar(f, a + t + 0.05, 0.09, e - t - 0.05, 0.3, z + 0.05, z + 0.07, shade(c, 1.12)); this.bar(f, a + t, dh - t, e - t, dh, z, z + 0.06, c);
        this.r.pane(a + t, 0.36, e - t, dh - t, z + 0.02, { type: o.room || 0, w: 3.6, h: 3, d: 4.6, y: 0.36, x: 1.8 + (a + t - u), kind: 0, seed: 0.3, lit: 1 });
        const hx = s < 0 ? e - t / 2 : s > 0 ? a + t / 2 : e - t / 2; f.tube([[hx, 0.85, z + 0.06], [hx, 0.88, z + 0.12], [hx, 1.32, z + 0.12], [hx, 1.35, z + 0.06]], 0.018, 6, BRASS); }
      this.bar(f, u - w / 2, dh, u + w / 2, dh + 0.07, z, z + 0.08, c);
      if (o.arch) { const N = 14, P = [[u + w / 2, dh + 0.07]]; for (let i = 1; i < N; i++) { const a = i / N * PI; P.push([u + Math.cos(a) * w / 2, dh + 0.07 + Math.sin(a) * (o.arch - 0.07)]); } P.push([u - w / 2, dh + 0.07]); P.unshift([u, dh + 0.07]); this.r.poly(P, z + 0.02, { type: o.room || 0, w: 3.6, h: 3.4, d: 4.6, x: 1.8 - w / 2, y: dh + 0.07, u0: u - w / 2, v0: dh + 0.07, kind: 0, seed: 0.3 }); for (let i = 1; i < 6; i++) { const a = i / 6 * PI; f.tube([[u, dh + 0.07, z + 0.04], [u + Math.cos(a) * w * 0.49, dh + 0.07 + Math.sin(a) * o.arch * 0.96, z + 0.04]], 0.016, 4, BRASS); } }
      else this.r.pane(u - w / 2, dh + 0.07, u + w / 2, h, z + 0.02, { type: o.room || 0, w: 3.6, h: 3.4, d: 4.6, x: 1.8 - w / 2, y: dh + 0.07, kind: 0, seed: 0.3 });
      this.bar(f, u - w / 2 - 0.05, 0, u + w / 2 + 0.05, 0.03, -H.d, 0.35, 0xe9d3c4, 21);
    });
  }
  // ребристый пилон: полукруглые рёбра от v0 до v1, наверху — уступы и шпиль
  fluted(u, v0, v1, w, dep, col, rib, o = {}) {
    const b = this.b, f = this.f; this.bar(b, u - w / 2, v0, u + w / 2, v1, 0, dep, col); const n = o.n || 5, r = w / n / 2 * 0.92; for (let i = 0; i < n; i++) f.cyl(u - w / 2 + (i + 0.5) * w / n, v0 + 0.15, dep, r, r, v1 - v0 - 0.3, 8, i % 2 ? rib : shade(col, 1.03), { a0: 0, a1: PI, cap: true });
    let y = v1; const S = o.steps || [[0.76, 0.55], [0.5, 0.5], [0.24, 0.6]]; for (const [k, hh] of S) { this.bar(b, u - w * k / 2, y, u + w * k / 2, y + hh, -0.25, dep * 0.9, k < 0.4 ? rib : col); this.bar(f, u - w * k / 2 - 0.04, y + hh - 0.07, u + w * k / 2 + 0.04, y + hh, -0.27, dep * 0.9 + 0.04, 0xfff6ea); y += hh; } return y;
  }
  // вывеска поперёк фасада: щит, неоновый кант, буквы столбиком с двух сторон — читается вдоль улицы
  blade(u, v0, text, o = {}) {
    text = tr(text);
    const f = this.f, b = this.b, bh = o.lh || 0.62, H = text.length * bh + 0.5, w = o.w || 0.86, n0 = 0.3, n1 = n0 + w, nc = (n0 + n1) / 2, c = o.col || 0x2a8f8a, nc2 = o.neon || 0xff5fa2, th = 0.13;
    this.bar(b, u - th, v0, u + th, v0 + H, n0, n1, c, 63); for (let i = 0; i < 8; i++) { const a = i / 8 * PI, e = (i + 1) / 8 * PI, r = w / 2, p = (x, d) => [u + d, v0 + H + Math.sin(x) * r * 0.8, nc + Math.cos(x) * r]; b.tri([u + th, v0 + H, nc], p(a, th), p(e, th), c); b.tri([u - th, v0 + H, nc], p(e, -th), p(a, -th), c); b.quad(p(a, th), p(a, -th), p(e, -th), p(e, th), shade(c, 1.1)); }
    for (const y of [v0 + 0.4, v0 + H - 0.4]) this.bar(f, u - 0.04, y, u + 0.04, y + 0.08, 0, n0, 0xe8e4dc); this.bar(f, u - th - 0.03, v0 - 0.1, u + th + 0.03, v0, n0 - 0.03, n1 + 0.03, 0xfff6ea);
    for (const s of [-1, 1]) { const x = u + s * (th + 0.03); f.tube([[x, v0 + 0.08, n0 + 0.07], [x, v0 + H, n0 + 0.07]], 0.02, 5, nc2, { g: GN(0.95) }); f.tube([[x, v0 + 0.08, n1 - 0.07], [x, v0 + H, n1 - 0.07]], 0.02, 5, nc2, { g: GN(0.95) }); const A = []; for (let i = 0; i <= 8; i++) { const a = i / 8 * PI; A.push([x, v0 + H + Math.sin(a) * (w / 2 - 0.07) * 0.8, nc + Math.cos(a) * (w / 2 - 0.07)]); } f.tube(A, 0.02, 5, nc2, { g: GN(0.95) });
      const m = this.M.clone().multiply(new THREE.Matrix4().makeTranslation(u + s * (th + 0.05), 0, nc)).multiply(new THREE.Matrix4().makeRotationY(s * PI / 2)); [...text].forEach((ch, i) => { if (ch !== ' ') neonOn(this.ch, m, glyph(this.world.atlas, ch, o.ink || '#fff2b0'), 0, v0 + H - 0.22 - (i + 1) * bh - 0.10, bh * 1.32, 0.0); }); }
    const q = this.w(u, v0 + H * 0.5, n1 + 0.1); wetLight(q[0], q[1], q[2], 3, shade(nc2, 0.5)); pool(this.ch.halo, q[0], q[2], 8, shade(nc2, 0.28));
  }
  neonText(def, u, v, h, n = 0.12, col = 0) { neonOn(this.ch, this.M, def, u, v, h, n); if (col) { const q = this.w(u, v, n + 1.4); pool(this.ch.halo, q[0], q[2], 7, col); } }
  sconce(u, v, col = 0xfff2da) { const f = this.f; f.cyl(u, v, 0, 0.11, 0.15, 0.3, 8, col, { a0: 0, a1: PI, g: GN(0.55) }); this.bar(f, u - 0.13, v - 0.05, u + 0.13, v, 0, 0.14, BRASS); const q = this.w(u, v + 0.2, 0.25); halo(this.ch.halo, q[0], q[1], q[2], 1.5, 0xffc878); const g = this.w(u, 0, 1.1); pool(this.ch.halo, g[0], g[2], 4.2, 0x6a4a22); }
  // пояс рельефа: веера или зигзаг
  frieze(u0, u1, v, h, kind, cA, cB) {
    const f = this.f, n = Math.max(1, Math.round((u1 - u0) / (h * 1.9))), w = (u1 - u0) / n; this.bar(f, u0, v - 0.05, u1, v, 0, 0.07, cB); this.bar(f, u0, v + h, u1, v + h + 0.05, 0, 0.07, cB);
    for (let i = 0; i < n; i++) { const m = u0 + (i + 0.5) * w; if (kind === 'fan') for (let k = 0; k < 7; k++) { const a = PI * k / 7 + 0.03, e = PI * (k + 1) / 7 - 0.03, r = w * 0.48, p = (x, q, z) => [m + Math.cos(x) * q, v + 0.02 + Math.sin(x) * q * (h * 0.94 / r), z]; f.quad(p(a, r * 0.24, 0.03), p(a, r, 0.05), p(e, r, 0.05), p(e, r * 0.24, 0.03), k % 2 ? cA : cB); }
      else for (const s of [0, 0.26]) { f.quad([m - w / 2, v + h * s, 0.03], [m, v + h * (0.55 + s), 0.05], [m, v + h * (0.74 + s), 0.05], [m - w / 2, v + h * (0.19 + s), 0.03], s ? cA : cB); f.quad([m, v + h * (0.55 + s), 0.05], [m + w / 2, v + h * s, 0.03], [m + w / 2, v + h * (0.19 + s), 0.03], [m, v + h * (0.74 + s), 0.05], s ? cA : cB); } }
  }
  band(u0, u1, v, h, dep, col) { this.bar(this.b, u0, v, u1, v + h, 0, dep, col); }
  // ступенчатый щипец: S — [[от, до — доли ширины, высота], …]
  parapet(u0, u1, v, S, col, trim) { const W = u1 - u0; for (const [a, c, h] of S) { const p = u0 + W * a, q = u0 + W * c; this.bar(this.b, p, v, q, v + h, -0.34, 0.03, col, 63); this.bar(this.f, p - 0.05, v + h, q + 0.05, v + h + 0.1, -0.4, 0.09, trim, 63); } }
  // фасад: проёмы копятся, потом — стена и всё, что в проёмах
  face(M, u0, u1, H, col, fn) { this.on(M); this.holes = []; this._l = []; if (fn) fn(this, u0, u1); this.wall(u0, -0.3, u1, H, this.holes, col); for (const g of this._l) g(); this.off(); }
  later(g) { this._l.push(g); }
  hole(h, o) { this.holes.push(h); if (o) this.later(() => this.frame(h, o)); return h; }
}
const GL2 = new Map();
function glyph(atlas, ch, ink) { const k = ch + ink; if (!GL2.has(k)) GL2.set(k, atlas.neon(ch, { px: 62, font: 'Oswald', weight: 700, color: ink, fill: '#ffffff', tube: 9 })); return GL2.get(k); }
const NT = new Map();
export function neonWord(atlas, text, o) { const k = text + JSON.stringify(o); if (!NT.has(k)) NT.set(k, atlas.neon(text, o)); return NT.get(k); }

// ---------- зелень ----------
const LEAF = [0x3f8a48, 0x4f9f4f, 0x2f7040, 0x63b257, 0x3a7d52];
// лист: сложенный вдоль ромб; (x, y, z) — черешок, d — куда смотрит, up — изгиб
function leafAt(b, x, y, z, dx, dy, dz, len, wid, c0, c1, s = 0.06) {
  const l = Math.hypot(dx, dy, dz) || 1; dx /= l; dy /= l; dz /= l; let sx = dz, sz = -dx; const q = Math.hypot(sx, sz) || 1; sx /= q; sz /= q; const m = 0.45 * len, w = wid / 2, lift = wid * 0.22;
  const A = [x, y, z], T = [x + dx * len, y + dy * len - len * 0.16, z + dz * len], L = [x + dx * m + sx * w, y + dy * m + lift, z + dz * m + sz * w], R = [x + dx * m - sx * w, y + dy * m + lift, z + dz * m - sz * w];
  b.leaf(A, L, T, c0, c1, c1, 0.02, s, s); b.leaf(A, T, R, c0, c1, shade(c1, 0.88), 0.02, s, s); OCEAN_STAT.leaves++;
}
function flower(b, x, y, z, nx, ny, nz, r, col) { let tx = nz, tz = -nx; const q = Math.hypot(tx, tz); if (q < 0.05) { tx = 1; tz = 0; } else { tx /= q; tz /= q; } const bx = ny * tz, by = nz * tx - nx * tz, bz = -ny * tx; for (let k = 0; k < 5; k++) { const p = (a, d, o) => [x + (tx * Math.cos(a) + bx * Math.sin(a)) * d + nx * o, y + by * Math.sin(a) * d + ny * o, z + (tz * Math.cos(a) + bz * Math.sin(a)) * d + nz * o], a = k / 5 * 2 * PI; b.leaf([x, y, z], p(a - 0.42, r, r * 0.35), p(a + 0.42, r, r * 0.35), shade(col, 0.75), col, col, 0.05, 0.06, 0.06); } b.ball(x + nx * r * 0.25, y + ny * r * 0.25, z + nz * r * 0.25, r * 0.17, r * 0.17, r * 0.17, 0xffd24a, { ws: 4, hs: 3, s: 0.05 }); }
// куст: тёмная середина и n листьев по оболочке; flow — цвет цветов, fk — их доля, hang — свисает
export function leafBall(b, x, y, z, rx, ry, rz, n, R, o = {}) {
  const ck = o.ck || 0.66; b.ball(x, y, z, rx * ck, ry * ck * 0.94, rz * ck, o.core || 0x2c6540, { ws: 8, hs: 5, s: 0.02 }); const len = o.len || 0.17, pal = o.pal || LEAF;
  for (let i = 0; i < n; i++) { const t = R() * 2 * PI, c = (o.hang ? -0.5 : -0.25) + R() * (o.hang ? 1.5 : 1.25), s = Math.sqrt(Math.max(0, 1 - c * c)), nx = Math.cos(t) * s, nz = Math.sin(t) * s, k = o.ck ? o.ck + R() * (1.02 - o.ck) : 0.72 + R() * 0.3, px = x + nx * rx * k, py = y + c * ry * k - (o.hang && c < 0 ? R() * o.hang * 0.6 : 0), pz = z + nz * rz * k, c0 = R.pick(pal);
    if (o.flow && R() < o.fk) flower(b, x + nx * rx * 1.02, y + c * ry * 1.02, z + nz * rz * 1.02, nx, Math.max(0.15, c), nz, 0.055 + R() * 0.03, R() < 0.8 ? o.flow : mixc(o.flow, 0xffffff, 0.35)); else leafAt(b, px, py, pz, nx + (R() - 0.5) * 0.9, c * 0.8 + 0.25 + (R() - 0.5) * 0.5, nz + (R() - 0.5) * 0.9, len * (0.75 + R() * 0.5), len * 0.55, shade(c0, 0.82), shade(c0, 1.12)); }
}
// живая изгородь в каменном ящике: x0…x1 × z0…z1
function hedgeBox(K, x0, z0, x1, z1, o = {}) {
  const f = K.f, b = K.b, h = o.h || 0.42, c = o.col || 0xfff2e2, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, w = x1 - x0, d = z1 - z0; b.box(cx, CURB, cz, w, h, d, c); f.box(cx, CURB + h - 0.06, cz, w + 0.08, 0.08, d + 0.08, o.trim || 0xffffff); f.box(cx, CURB + 0.12, cz, w + 0.025, 0.05, d + 0.025, o.acc || 0xff8fa0); f.box(cx, CURB + 0.21, cz, w + 0.025, 0.05, d + 0.025, o.acc || 0xff8fa0); f.box(cx, CURB + h + 0.021, cz, w - 0.08, 0.01, d - 0.08, 0x4a3428, { f: 4 });
  const L = Math.max(w, d), n = Math.max(1, Math.round(L / 0.62)); for (let i = 0; i < n; i++) { const t = (i + 0.5) / n - 0.5; leafBall(f, cx + (w >= d ? t * w : 0), CURB + h + 0.2, cz + (w >= d ? 0 : t * d), w >= d ? L / n * 0.6 : w * 0.5, 0.27, w >= d ? d * 0.5 : L / n * 0.6, 125, K.R, { flow: o.flow, fk: o.flow ? 0.12 : 0 }); }
  const q = addRect(x0, z0, x1, z1, 'planter'); q.y0 = 0; q.y1 = 0.95;
}
// пальма вблизи: изогнутый ствол с кольцами, 20 листьев по 2×20 листочков, сухая «юбка», орехи
export function palmHi(seed, o = {}) {
  const R = rng(seed), b = new Batch(), h = o.h || 8.2, n = o.small ? 6 : 26, lx = o.lx === undefined ? 1.2 * (R() - 0.4) : o.lx, lz = o.lz === undefined ? 1.0 * (R() - 0.5) : o.lz, P = []; for (let i = 0; i <= n; i++) { const t = i / n; P.push([lx * t * t, h * t, lz * t * t]); }
  const r0 = o.r || 0.23; b.tube(P, t => { const i = Math.round(t * n); return r0 * (1 - 0.42 * t) * (i % 2 ? 1.0 : 0.88) + (t < 0.1 ? (0.1 - t) * 1.3 * r0 / 0.23 * 0.9 : 0); }, 10, (i) => (i % 2 ? 0xb58d6a : 0x9a7352), { s: t => 0.012 + t * t * 0.1 });
  const T = P[n], tx = T[0], ty = T[1], tz = T[2]; if (!o.small) b.tube([[tx, ty - 0.15, tz], [tx, ty + 0.35, tz], [tx, ty + 0.85, tz]], t => 0.19 * (1 - 0.6 * t), 9, 0x8fae4f, { s: 0.11 });
  if (!o.small) for (let k = 0; k < 14; k++) { const a = k / 14 * 6.283 + R() * 0.3, l = 0.7 + R() * 0.6; leafAt(b, tx + Math.cos(a) * 0.15, ty + 0.05, tz + Math.sin(a) * 0.15, Math.cos(a) * 0.35, -1, Math.sin(a) * 0.35, l, 0.2, 0x8a6238, 0xb98a50, 0.13); } // сухие листья под кроной
  if (!o.small) for (let k = 0; k < 6; k++) { const a = k / 6 * 6.283 + R(); b.ball(tx + Math.cos(a) * 0.27, ty + 0.02 - R() * 0.15, tz + Math.sin(a) * 0.27, 0.12, 0.14, 0.12, R() < 0.5 ? 0x6f8f3a : 0x9a6a3a, { ws: 7, hs: 5, s: 0.11 }); }
  const nf = o.fronds || 20; for (let k = 0; k < nf; k++) {
    const tier = k / nf, az = k * 2.39996 + R() * 0.25, el = 1.15 - tier * 1.55 + (R() - 0.5) * 0.18, len = (o.len || 3.5) * (0.82 + 0.22 * Math.sin(tier * PI) + R() * 0.1), droop = 1.25 + tier * 0.35, N = 9, Q = [[tx, ty + (o.small ? 0.02 : 0.55 - tier * 0.4), tz]], hx = Math.cos(az), hz = Math.sin(az); let px = 0, py = Q[0][1];
    for (let i = 1; i <= N; i++) { const a = el - droop * Math.pow(i / N, 1.45); px += Math.cos(a) * len / N; py += Math.sin(a) * len / N; Q.push([tx + hx * px, py, tz + hz * px]); }
    const cA = tier < 0.35 ? 0x5fae4a : tier < 0.75 ? 0x3f9048 : 0x4a8a44, cT = tier < 0.35 ? 0x9fd25f : 0x6fb850, sw = (t) => 0.11 + 0.62 * t * t; b.tube(Q.filter((q, i) => i % 2 === 0 || i === N), t => 0.032 * (1 - 0.85 * t), 3, shade(cT, 1.05), { s: sw });
    const M = o.pairs || 21; for (let i = 1; i <= M; i++) { const t = 0.1 + 0.9 * (i / M), j = Math.min(N - 1, Math.floor(t * N)), ft = t * N - j, A = Q[j], B = Q[j + 1], x = A[0] + (B[0] - A[0]) * ft, y = A[1] + (B[1] - A[1]) * ft, z = A[2] + (B[2] - A[2]) * ft; let dx = B[0] - A[0], dy = B[1] - A[1], dz = B[2] - A[2]; const l = Math.hypot(dx, dy, dz); dx /= l; dy /= l; dz /= l;
      const ll = len * 0.27 * Math.pow(Math.sin(PI * (0.12 + 0.8 * t)), 0.7), w = 0.055 + 0.02 * R(), f = 0.55 + 0.5 * t; for (const d of [-1, 1]) { const sx = -hz * d, sz = hx * d, ex = sx * 0.8 + dx * f, ey = dy * f - 0.10 - 0.55 * t - R() * 0.12, ez = sz * 0.8 + dz * f, q = Math.hypot(ex, ey, ez), T2 = [x + ex / q * ll, y + ey / q * ll - ll * 0.18, z + ez / q * ll], m = 0.4, X = [x + ex / q * ll * m, y + ey / q * ll * m + 0.02, z + ez / q * ll * m], s0 = sw(t), s1 = s0 * 1.1 + 0.03, c0 = shade(cA, 0.86 + R() * 0.2);
        b.leaf([x, y, z], [X[0] + dx * w, X[1] + dy * w, X[2] + dz * w], [X[0] - dx * w, X[1] - dy * w, X[2] - dz * w], c0, cA, cA, s0, s1, s1); b.leaf([X[0] + dx * w, X[1] + dy * w, X[2] + dz * w], T2, [X[0] - dx * w, X[1] - dy * w, X[2] - dz * w], cA, cT, cA, s1, s1, s1); } } }
  return b;
}
// лунка: клумба с бордюром, трава, цветы, пальма (вблизи — подробная, вдали — прежняя)
export function oceanPit(world, x, z, R, across = false) { // across — улица идёт с запада на восток: клумба вдоль неё
  const ch = world.at(x, z), b = ch.main, f = ch.fine, wx = across ? 2.7 : 1.35, wz = across ? 1.35 : 2.7; b.box(x, CURB, z, wx, 0.1, wz, 0xffe9d6, { f: 51 }); for (const [px, pz, sx, sz] of [[x - wx / 2 + 0.07, z, 0.14, wz], [x + wx / 2 - 0.07, z, 0.14, wz], [x, z - wz / 2 + 0.07, wx, 0.14], [x, z + wz / 2 - 0.07, wx, 0.14]]) b.box(px, CURB + 0.1, pz, sx, 0.05, sz, 0xfff3e6); b.box(x, CURB + 0.085, z, wx - 0.2, 0.02, wz - 0.2, 0x5a4230, { f: 4 });
  for (let i = 0; i < 230; i++) { const gx = x + (R() - 0.5) * (wx - 0.34), gz = z + (R() - 0.5) * (wz - 0.34), a = R() * 6.283, h = 0.1 + R() * 0.13, w = 0.012 + R() * 0.008, l = (R() - 0.5) * 0.1, c = R.pick([0x4f9a42, 0x3f8238, 0x6cb04c]); f.leaf([gx + Math.cos(a) * w, CURB + 0.1, gz + Math.sin(a) * w], [gx - Math.cos(a) * w, CURB + 0.1, gz - Math.sin(a) * w], [gx + l, CURB + 0.1 + h, gz + l * 0.7], shade(c, 0.7), shade(c, 0.7), shade(c, 1.15), 0.01, 0.01, 0.07); }
  const fl = R.pick([0xff4f8a, 0xffb03f, 0xff6a4a, 0xf6f0ff, 0xb06ae0]); for (const s of [-1, 1]) leafBall(f, x + (across ? s * (wx / 2 - 0.5) : (R() - 0.5) * 0.3), CURB + 0.27, z + (across ? (R() - 0.5) * 0.3 : s * (wz / 2 - 0.5)), across ? 0.36 : 0.3, 0.24, across ? 0.3 : 0.36, 110, R, { flow: fl, fk: 0.2, len: 0.14 });
  const i = R.int(0, 2), ry = R() * 6.283, sc = R.range(0.92, 1.08); b.stamp(PROTO.palms[i], x, CURB + 0.08, z, ry, sc); OCEAN_STAT.palms++;
  addCircle(x, z, 0.4, 'palm');
}

// ---------- люки, решётки, счётчики ----------
export function oceanStreet(world) {
  U.uOc.value.set(OCEAN.x0, OCEAN.z0, OCEAN.x1, OCEAN.z1); U.uOcK.value.set(VX[8] - RT[VT[8]].hw, VX[8] + RT[VT[8]].hw, 0, 0);
  const xr = VX[8], ch = (x, z) => world.at(x, z), R = rng(2323), IR = 0x4a4550, IR2 = 0x6a6470;
  for (const [x, z] of [[xr - 1.7, -128], [xr + 1.9, -101], [xr - 1.9, -52], [xr + 1.6, -24]]) { const f = ch(x, z).fine, y = 0.014; f.disc(x, y, z, 0.42, 20, 0x5a4a50); f.disc(x, y + 0.004, z, 0.38, 20, IR); for (let i = 0; i < 20; i++) { const a = i / 20 * 6.283, e = (i + 1) / 20 * 6.283; for (const [r0, r1] of [[0.33, 0.37], [0.14, 0.17]]) f.quad([x + Math.cos(e) * r0, y + 0.012, z + Math.sin(e) * r0], [x + Math.cos(a) * r0, y + 0.012, z + Math.sin(a) * r0], [x + Math.cos(a) * r1, y + 0.012, z + Math.sin(a) * r1], [x + Math.cos(e) * r1, y + 0.012, z + Math.sin(e) * r1], IR2); if (i % 2) f.box(x + Math.cos(a) * 0.25, y + 0.004, z + Math.sin(a) * 0.25, 0.05, 0.008, 0.05, IR2); } } // люки
  for (const z of [-138, -112, -92, -60, -36, -14]) for (const s of [-1, 1]) { const x = xr + s * 3.45, f = ch(x, z).fine; f.box(x, 0.004, z, 0.42, 0.006, 0.92, 0x2a2430, { f: 4 }); for (let i = 0; i < 8; i++) f.box(x, 0.006, z - 0.4 + i * 0.114, 0.4, 0.016, 0.045, IR2); for (const d of [-1, 1]) f.box(x, 0.006, z + d * 0.46, 0.46, 0.02, 0.05, IR2); } // ливневые решётки у бордюра
  for (let i = 0; i < 9; i++) { const z = -139 + i * 15.6 + R() * 2, x = xr - 4.15; if (z > HZ[2] - 9 && z < HZ[2] + 9) continue; put('meter', x, z, -PI / 2, { r: 0.18, tag: 'post', h: 1.4 }); }
}

// ---------- дома ----------
// S: { floors, gh, fh, wall, trim, acc, frame, up: [виды окон по этажам], ground, …, front(K, D, S), side } — передний фасад смотрит на восток
export function deco(world, x0, z0, x1, z1, S) {
  const K = new Kit(world, x1 - 4, (z0 + z1) / 2, S.seed), R = K.R, W = x1 - x0, D = z1 - z0, Hw = S.gh + (S.floors - 1) * S.fh, H = CURB + Hw, y0 = CURB, b = K.b; OCEAN_STAT.houses++;
  addRect(x0, z0, x1, z1, 'b').h = H;
  K.face(frameE(x1, z1, y0), 0, D, Hw, S.wall, (k) => S.front(k, D, Hw));
  // боковые и задний: окна попроще — рама, подоконник, комната; party — глухая стена вплотную к соседу
  const plain = (len, party, main) => (k) => { if (party) return; const nb = Math.max(1, Math.round(len / 4.2)), bw = len / nb; for (let f = 0; f < S.floors; f++) for (let i = 0; i < nb; i++) { if (f === 0 && !main && R() < 0.4) continue; const v = (f ? S.gh + (f - 1) * S.fh : 0.25) + 0.95, u = (i + 0.5) * bw, h = k.hole({ u, v, w: 1.35, h: 1.5, d: 0.2 }, { st: 'cas', col: S.frame, kind: 1 }); k.sill(u, v, 1.35, S.trim, 0.12); if (S.shut && R() < 0.5) for (const s of [-1, 1]) k.shutter(u + s * 0.95, v, 0.5, 1.5, S.shut); else if (f && R() < 0.16) { k.bar(k.f, u - 0.4, v - 0.05, u + 0.4, v + 0.45, -0.1, 0.42, 0xdcd8ce); k.bar(k.f, u - 0.32, v + 0.02, u + 0.32, v + 0.38, 0.42, 0.432, 0x67626e, 16); } void h; }
    for (let f = 1; f < S.floors; f++) k.band(0, len, S.gh + (f - 1) * S.fh - 0.1, 0.16, 0.05, S.trim); };
  K.face(frameS(x0, z1, y0), 0, W, Hw, S.wall, S.south ? (k) => S.south(k, W, Hw) : plain(W, S.partyS, true)); K.face(frameN(x1, z0, y0), 0, W, Hw, S.wall, plain(W, S.partyN, true)); K.face(frameW(x0, z0, y0), 0, D, Hw, S.wall, plain(D, false, false));
  // карниз по всему контуру, плоская крыша, оборудование
  const pts = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]]; cornice(b, [[x0, z1], [x1, z1], [x1, z0], [x0, z0]], H - 0.42, S.cor || [[0, 0], [0.07, 0.02], [0.07, 0.1], [0.13, 0.16], [0.2, 0.26], [0.2, 0.36], [0.1, 0.42]], S.trim);
  flatRoof(b, pts, H, { cap: S.trim, roof: S.roofCol || 0xe6c9b8, ph: 0.6, tb: K.ch.grain }); b.poly(pts, H - 0.01, H + 0.6, S.wall, { cap: false }); roofStuff(K.ch, x0 + 0.9, z0 + 0.9, x1 - 1.4, z1 - 0.9, H, rng(S.seed + 5), { terrace: S.floors < 4 });
  if (S.top) { K.on(frameE(x1, z1, y0)); S.top(K, D, Hw); K.off(); }
  return { H, Hw, rect: [x0, z0, x1, z1], q: 1, y: 0, meta: { roofY: H - CURB }, K };
}
// тяга по замкнутому контуру (юг → восток → север → запад): профиль [[вылет, высота], …]
export function cornice(b, P, y, prof, col) {
  const n = P.length, nr = P.map((p, i) => { const a = P[(i + n - 1) % n], c = P[(i + 1) % n], e = (q, r) => { const dx = r[0] - q[0], dz = r[1] - q[1], l = Math.hypot(dx, dz) || 1; return [-dz / l, dx / l]; }, A = e(a, p), B = e(p, c), m = [A[0] + B[0], A[1] + B[1]], l2 = (m[0] * m[0] + m[1] * m[1]) / 2 || 1; return [m[0] / l2, m[1] / l2]; });
  for (let i = 0; i < n; i++) { const p = P[i], q = P[(i + 1) % n], a = nr[i], c = nr[(i + 1) % n]; for (let j = 0; j < prof.length - 1; j++) { const [n0, h0] = prof[j], [n1, h1] = prof[j + 1], V = (pt, m, o, h) => [pt[0] + m[0] * o, y + h, pt[1] + m[1] * o]; b.quad(V(p, a, n0, h0), V(q, c, n0, h0), V(q, c, n1, h1), V(p, a, n1, h1), h1 - h0 < 0.03 && n1 > n0 ? shade(col, 0.7) : col); } }
}
// терраса перед домом: плитка в шашку, ящики с изгородью по краю, проход к двери шириной 2,8 м; x1 — фасад, xs — край тротуара
function terrace(K, x1, xs, z0, z1, zd, o = {}) {
  const b = K.f, s = 0.6, nx = Math.max(1, Math.round((xs - x1) / s)), nz = Math.round((z1 - z0) / s), dx = (xs - x1) / nx, dz = (z1 - z0) / nz, cA = o.cA || 0xffd9c4, cB = o.cB || 0xe8856f, y = CURB + 0.022;
  K.b.box2(x1, CURB, z0, xs, y - 0.004, z1, 0xc9a08c, { f: 4 }); for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) b.quad([x1 + i * dx + 0.01, y, z0 + (j + 1) * dz - 0.01], [x1 + (i + 1) * dx - 0.01, y, z0 + (j + 1) * dz - 0.01], [x1 + (i + 1) * dx - 0.01, y, z0 + j * dz + 0.01], [x1 + i * dx + 0.01, y, z0 + j * dz + 0.01], (i + j) % 2 ? cA : cB);
  const gaps = (o.gaps || [zd]).slice().sort((a, c) => a - c); let z = z0 + 0.15; for (const g of [...gaps, null]) { const e = g === null ? z1 - 0.15 : g - 1.4; if (e - z > 0.9) hedgeBox(K, xs - 0.5, z, xs - 0.06, e, o.hedge || {}); if (g !== null) z = g + 1.4; }
}
// зонт: купол из 8 полотнищ с изнанкой и бахромой
function parasol(K, x, z, r, h, cA, cB) { const f = K.f, y = CURB + h, N = 16; f.cyl(x, CURB, z, 0.025, 0.025, h, 7, 0xfff6ea, { cap: false }); f.cyl(x, CURB, z, 0.24, 0.2, 0.09, 12, 0xe9d3c4); for (let i = 0; i < N; i++) { const a = i / N * 6.283, e = (i + 1) / N * 6.283, c = (i >> 1) % 2 ? cA : cB, p = (t, q, d) => [x + Math.cos(t) * r * q, y + d, z + Math.sin(t) * r * q], u = shade(c, 0.62); f.tri(p(a, 0, 0.34), p(e, 0.55, 0.2), p(a, 0.55, 0.2), c); f.quad(p(a, 0.55, 0.2), p(e, 0.55, 0.2), p(e, 1, -0.06), p(a, 1, -0.06), c); f.tri(p(a, 0, 0.32), p(a, 0.55, 0.18), p(e, 0.55, 0.18), u); f.quad(p(e, 0.55, 0.18), p(a, 0.55, 0.18), p(a, 1, -0.07), p(e, 1, -0.07), u); f.quad(p(a, 1, -0.2), p(a, 1, -0.06), p(e, 1, -0.06), p(e, 1, -0.2), shade(c, 0.94)); f.quad(p(e, 1, -0.2), p(e, 1, -0.06), p(a, 1, -0.06), p(a, 1, -0.2), u); } f.ball(x, y + 0.38, z, 0.05, 0.06, 0.05, BRASS, { ws: 6, hs: 4 }); }
function cafeSet(K, x, z, ry, cA, cB) { // столик на двоих; за частью столиков сидят гости
  put('cafe', x, z, ry, { r: 0.72, tag: 'table', sc: 1.12 }); const R = K.R; for (const q of [1, -1]) if (R() < 0.62) K.world.person(x + q * Math.sin(ry) * 0.56, z + q * Math.cos(ry) * 0.56, ry + (q > 0 ? PI : 0), { y: CURB + 0.02, pose: 'sit' }); if (cA) parasol(K, x, z, 1.35, 2.35, cA, cB); }

// ----- отделка по домам -----
const upWin = (k, S, f, u, kind, o = {}) => { // окно этажа f (с 1) в пролёте u
  const v = S.gh + (f - 1) * S.fh, fr = S.frame;
  if (kind === 'b' || kind === 'B' || kind === 'T') { const w = o.w || 1.5; k.hole({ u, v: v + 0.12, w, h: 2.35, d: 0.24 }, { st: 'fr', col: fr, y: 0.02 }); k.casing({ u, v: v + 0.12, w, h: 2.35 }, S.trim, 0.1); k.balcony(u, v + 0.12, o.bw || 2.7, o.dep || 1.15, { trim: S.trim, rail: S.rail || 0xffffff, kind: kind === 'B' ? 'solid' : kind === 'T' ? 'tube' : 'bars', col: S.wall, acc: S.acc }); return; }
  if (kind === 'p') { k.hole({ u, v: v + 1.15, w: 1.05, h: 1.05, d: 0.22, round: true }, { col: fr, trim: S.trim, y: 1.2 }); return; }
  const w = kind === 'W' ? 2.3 : o.w || 1.5, h = kind === 'a' ? 2.1 : 1.62, vv = v + (kind === 'a' ? 0.62 : 0.92), H = { u, v: vv, w, h, d: 0.24, arch: kind === 'a' ? w / 2 : 0 }; k.hole(H, { st: kind === 'W' ? 'bar3' : o.st || 'cas', col: fr }); k.sill(u, vv, w, S.trim); if (kind === 's') for (const s of [-1, 1]) k.shutter(u + s * (w / 2 + 0.3), vv - 0.02, 0.52, h + 0.04, S.shut || S.acc); if (kind === 'x') k.flowerBox(u, vv - 0.1, w + 0.1, S.trim); if (kind === 'c') k.casing(H, S.trim);
};
const P3 = [0xff6a8a, 0x3fb8b0, 0xffc23f];

export function oceanNE11(world, x0, z0, x1, z1) { // северный участок: «Коралина» и «Азур»
  const xf = x1 - 2.6, zm = z0 + (z1 - z0) * 0.49, a = world.atlas;
  { const S = { seed: 6101, floors: 3, gh: 4.3, fh: 3.35, wall: 0xffd3c6, trim: 0xfffaf2, acc: 0x3fb8b0, frame: 0x2f8f8f, roofCol: 0xe9d0c0, partyS: true,
    front: (k, D, Hw) => { const c = D / 2, B = [D * 0.17, c, D * 0.83]; k.door(c, 1.9, 3.1, { col: 0x2a8f8a, room: ROOM.lobby }); k.shop(B[0], D * 0.25, 3.05, { room: ROOM.cafe, frame: BRASS }); k.shop(B[2], D * 0.25, 3.05, { room: ROOM.cafe, frame: BRASS });
      for (let f = 1; f < 3; f++) { for (const u of [B[0], B[2]]) upWin(k, S, f, u, 'W'); if (f === 1) upWin(k, S, f, c, 'B', { bw: 2.9, dep: 1.2 }); else upWin(k, S, f, c, 'b', { bw: 2.5 }); const v = S.gh + (f - 1) * S.fh + 2.72; k.brow(0.35, c - 1.75, v, 0.62, S.trim, 0.13, 0x62f0e0); k.brow(c + 1.75, D - 0.35, v, 0.62, S.trim, 0.13, 0x62f0e0); }
      for (const u of [B[0], B[2]]) k.awning(u, 3.55, D * 0.25 + 0.3, 1.25, 0.5, 0x3fb8b0, 0xfff6ea); k.slab(k.b, k.lip(c - 1.7, c + 1.7, 1.7, 0.8, 8), 3.42, 3.66, S.trim, { bevel: 0.06, topCol: 0xe9d0c0 }); k.neonPath(k.lip(c - 1.72, c + 1.72, 1.72, 0.82, 8), 3.54, 0xff5fa2); k.neonText(neonWord(a, 'Коралина', { px: 74, color: '#ff5fa2' }), c, 3.72, 0.95, 1.55, 0x5a2038);
      k.frieze(0.3, D - 0.3, Hw - 1.12, 0.42, 'fan', S.acc, S.trim); for (const s of [-1, 1]) { k.sconce(c + s * 1.45, 2.15); for (const e of [0.12, 0.24]) k.bar(k.f, s < 0 ? 0.1 + e : D - 0.2 - e, 0.5, s < 0 ? 0.17 + e : D - 0.13 - e, Hw - 1.4, 0, 0.05, S.acc); } },
    top: (k, D, Hw) => { k.parapet(0, D, Hw, [[0, 1, 0.62], [0.2, 0.8, 1.05], [0.34, 0.66, 1.55]], S.wall, S.trim); k.ring(D / 2, Hw + 0.95, 0.24, 0.42, 0.03, 0.08, S.acc, 0, PI, 12); } };
    const I = deco(world, x0 + 5, z0, xf, zm - 0.01, S); void I; const K = new Kit(world, xf + 1, (z0 + zm) / 2, 6111), zd = (z0 + zm) / 2; terrace(K, xf, x1, z0, zm, zd, { cA: 0xfff0e0, cB: 0x66bdb4, hedge: { flow: 0xff5f8f, acc: 0x3fb8b0 } }); cafeSet(K, xf + 1.05, zd - 3.5, 0.3, 0x3fb8b0, 0xfff6ea); cafeSet(K, xf + 1.05, zd + 3.4, 1.9, 0x3fb8b0, 0xfff6ea); put('menu', x1 - 0.45, zd - 1.75, PI / 2 + 0.25, { r: 0.35 }); }
  { const S = { seed: 6102, floors: 3, gh: 4.5, fh: 3.45, wall: 0xf7f2ec, trim: 0xffffff, acc: 0x4f9fe0, frame: 0x3f6fae, rail: 0xffffff, partyN: true, roofCol: 0xd9dfe6, shut: 0x5fa8e0,
    front: (k, D, Hw) => { const c = D / 2; k.shop(D * 0.2, D * 0.27, 3.15, { room: ROOM.diner, frame: 0xc8d4e0, tileA: 0x4f9fe0 }); k.door(c, 1.8, 3.1, { col: 0x3f6fae, room: ROOM.lobby }); k.shop(D * 0.8, D * 0.27, 3.15, { room: ROOM.diner, frame: 0xc8d4e0, tileA: 0x4f9fe0 });
      for (let f = 1; f < 3; f++) { upWin(k, S, f, D * 0.17, 'T', { bw: 2.8 }); upWin(k, S, f, D * 0.83, 'T', { bw: 2.8 }); upWin(k, S, f, D * 0.36, 'p'); upWin(k, S, f, D * 0.64, 'p'); }
      k.later(() => { const y = k.fluted(c, 3.75, Hw + 0.9, 1.5, 0.42, S.wall, S.acc, { n: 5 }); k.tubeN(c - 0.8, 4.0, c - 0.8, Hw + 0.8, 0.46, 0x7fc8ff); k.tubeN(c + 0.8, 4.0, c + 0.8, Hw + 0.8, 0.46, 0x7fc8ff); k.f.ball(c, y + 0.22, 0.1, 0.2, 0.24, 0.2, 0xbfe8ff, { ws: 10, hs: 7, g: GN(0.8) }); });
      k.brow(0.25, D - 0.25, 3.5, 1.05, S.trim, 0.2, 0x7fc8ff); k.neonText(neonWord(a, 'АЗУР', { px: 84, font: 'Oswald', weight: 700, color: '#5fb8ff', ls: 14 }), c, 3.72, 1.05, 1.06, 0x203a5a); k.blade(D * 0.985 - 0.3, 5.0, 'ОТЕЛЬ', { col: 0x4f86d0, neon: 0x9fe0ff, ink: '#f4fbff', lh: 0.72, w: 1.0 });
      for (let i = 0; i < 3; i++) k.bar(k.b, 0, Hw - 0.72 - i * 0.2, D, Hw - 0.63 - i * 0.2, 0, 0.05, S.acc); for (const s of [-1, 1]) k.sconce(c + s * 1.35, 2.15, 0xe8f4ff); },
    top: (k, D, Hw) => { k.parapet(0, D, Hw, [[0, 1, 0.62], [0.3, 0.7, 1.0]], S.wall, S.trim); } };
    deco(world, x0 + 5, zm + 0.01, xf, z1, S); const K = new Kit(world, xf + 1, (zm + z1) / 2, 6112), zd = (zm + z1) / 2; terrace(K, xf, x1, zm, z1, zd, { cA: 0xffffff, cB: 0x8fb8dc, hedge: { flow: 0xffffff, acc: 0x4f9fe0 } }); cafeSet(K, xf + 1.05, zd - 3.4, 0.7, 0x4f9fe0, 0xffffff); cafeSet(K, xf + 1.05, zd + 3.3, 2.4, 0x4f9fe0, 0xffffff); put('monstera', xf + 0.42, zd - 1.75, PI / 2, { r: 0.45, tag: 'pot', sc: 0.8 }); }
}

// «Солана»: четыре этажа, башня с неоном, широкий подъезд; возвращает, что нужно плану: дверь, крыша
export function oceanSolana(world, x0, z0, x1, z1, addPlace) {
  const xf = x1 - 2.6, a = world.atlas, zc = (z0 + z1) / 2, S = { seed: 6201, floors: 4, gh: 4.8, fh: 3.4, wall: 0xffbda8, trim: 0xfff6e8, acc: 0xffb35a, frame: 0xfff8ee, rail: 0xfff8ee, roofCol: 0xe8c4b0, shut: 0x3fb0a8,
    front: (k, D, Hw) => { const c = D / 2, B = [0.09, 0.225, 0.36, 0.64, 0.775, 0.91].map(q => q * D);
      k.door(c, 2.5, 3.6, { col: 0x8a3a3a, room: ROOM.lobby, arch: 1.05, d: 0.7 }); for (const u of [D * 0.13, D * 0.31, D * 0.69, D * 0.87]) { const h = { u, v: 0.5, w: D * 0.125, h: 3.1, d: 0.32, arch: D * 0.0625 }; k.hole(h, { st: 'grid', col: 0xfff8ee, room: u < c ? ROOM.lobby : ROOM.cafe, kind: 0, y: 0.5, box: { w: 5, h: 3.9, d: 4.6 } }); k.sill(u, 0.5, h.w, S.trim, 0.2); k.ring(u, 0.5 + 3.1 - h.arch, h.w / 2, h.w / 2 + 0.17, 0, 0.07, S.trim, 0, PI, 16); for (const s of [-1, 1]) k.bar(k.f, u + s * (h.w / 2 + 0.085) - 0.085, 0.5, u + s * (h.w / 2 + 0.085) + 0.085, 3.6 - h.arch, 0, 0.07, S.trim); }
      for (let f = 1; f < 4; f++) B.forEach((u, i) => { const e = i === 0 || i === 5; upWin(k, S, f, u, f === 3 ? (e ? 'c' : 'a') : e ? (f === 1 ? 'x' : 's') : i === 1 || i === 4 ? 'b' : 'c', { bw: 2.6, w: f === 3 && !e ? 1.4 : 1.45 }); });
      for (let i = 0; i < 9; i++) for (const [p, q] of [[0, D * 0.045], [D * 0.955, D], [D * 0.205, D * 0.235], [D * 0.765, D * 0.795], [D * 0.385, D * 0.42], [D * 0.58, D * 0.615]]) k.bar(k.f, p + 0.02, 0.06 + i * 0.48, q - 0.02, 0.06 + i * 0.48 + 0.42, 0, 0.055, i % 2 ? 0xffc9b6 : 0xffd3c2);
      for (const v of [S.gh - 0.24, S.gh + S.fh * 2 - 0.14]) { k.band(0, D, v, 0.24, 0.12, S.trim); k.band(0, D, v + 0.24, 0.08, 0.2, S.trim); } k.frieze(0.2, D * 0.42, S.gh + S.fh * 3 - 0.72, 0.36, 'fan', S.acc, S.trim); k.frieze(D * 0.58, D - 0.2, S.gh + S.fh * 3 - 0.72, 0.36, 'fan', S.acc, S.trim);
      // башня: выступает, выше крыши — уступы
      k.later(() => { const tw = D * 0.15, y0 = 4.45, y1 = Hw + 1.7; k.bar(k.b, c - tw / 2, y0, c + tw / 2, y1, 0, 0.6, 0xffd0bf); for (const s of [-1, 1]) { for (let i = 0; i < 3; i++) k.f.cyl(c + s * (tw / 2 - 0.16 - i * 0.26), y0 + 0.1, 0.6, 0.11, 0.11, y1 - y0 - 0.5, 8, i % 2 ? S.acc : S.trim, { a0: 0, a1: PI }); k.tubeN(c + s * (tw / 2 + 0.05), y0 + 0.3, c + s * (tw / 2 + 0.05), y1 - 0.2, 0.5, 0xffa04a); }
        for (let f = 1; f < 4; f++) { const v = S.gh + (f - 1) * S.fh + 1.0; k.bar(k.f, c - 0.62, v - 0.08, c + 0.62, v, 0.6, 0.78, S.trim); k.r.pane(c - 0.5, v, c + 0.5, v + 1.7, 0.615, { type: 5 + f % 3, w: 3, h: 2.75, y: 0.9, kind: 1, seed: 0.2 + f * 0.23 }); for (const [p, q, r, t] of [[-0.57, 0, -0.5, 1.77], [0.5, 0, 0.57, 1.77], [-0.5, 1.7, 0.5, 1.77], [-0.025, 0, 0.025, 1.7], [-0.5, 1.15, 0.5, 1.2]]) k.bar(k.f, c + p, v + q, c + r, v + t, 0.6, 0.68, 0xfff8ee); }
        let y = y1; for (const [q, hh] of [[0.82, 0.6], [0.6, 0.6], [0.36, 0.7]]) { k.bar(k.b, c - tw * q / 2, y, c + tw * q / 2, y + hh, -0.9, 0.5, 0xffd0bf, 63); k.bar(k.f, c - tw * q / 2 - 0.06, y + hh - 0.1, c + tw * q / 2 + 0.06, y + hh, -0.96, 0.56, S.trim, 63); y += hh; } k.f.cyl(c, y, -0.2, 0.1, 0.02, 1.7, 8, BRASS); k.f.ball(c, y + 0.15, -0.2, 0.2, 0.2, 0.2, BRASS, { ws: 10, hs: 7 }); });
      // козырёк подъезда на двух круглых столбах, лампочки снизу
      k.slab(k.b, k.lip(c - 3.1, c + 3.1, 2.5, 1.2, 10), 3.95, 4.28, S.trim, { bevel: 0.08, topCol: 0xe8c4b0 }); k.neonPath(k.lip(c - 3.13, c + 3.13, 2.53, 1.22, 10), 4.12, 0xff5fa2, 0.03); for (const s of [-1, 1]) { k.b.cyl(c + s * 2.45, 0, 1.95, 0.17, 0.15, 3.95, 14, 0xfff8ee, { cap: false }); k.f.cyl(c + s * 2.45, 0, 1.95, 0.26, 0.2, 0.22, 14, S.trim); k.f.cyl(c + s * 2.45, 3.72, 1.95, 0.17, 0.27, 0.23, 14, S.trim, { bot: true }); for (let i = 0; i < 3; i++) k.f.ball(c + s * (0.5 + i * 0.75), 3.93, 1.2, 0.09, 0.05, 0.09, 0xfff0c0, { ws: 8, hs: 4, g: GN(0.9) }); }
      { const q = k.w(c, 0, 1.3); halo(k.ch.halo, q[0], 3.7, q[2], 2.6, 0xffc878); pool(k.ch.halo, q[0], q[2], 9, 0x6a4620); } k.neonText(neonWord(a, 'Solana', { px: 96, color: '#ff5fa2' }), c, 4.3, 1.75, 2.35, 0x4a1a2c); for (const u of [D * 0.215, D * 0.4, D * 0.6, D * 0.785]) k.sconce(u, 2.3);
      k.blade(D * 0.965, 6.1, 'СОЛАНА', { col: 0xe85f5a, neon: 0xffc86a, ink: '#fff0b0', lh: 0.78, w: 1.1 }); },
    south: (k, L, Hw) => { const n = 5, bw = L / n; for (let i = 0; i < n; i++) { const u = (i + 0.5) * bw;
        if (i === 1) { k.door(u, 1.5, 3.1, { col: 0x8a3a3a, room: ROOM.cafe }); k.awning(u, 3.7, 2.3, 1.2, 0.5, 0xff7a66, 0xfff6ea); } else { const h = { u, v: 0.5, w: 2.4, h: 3.0, d: 0.32, arch: 1.2 }; k.hole(h, { st: 'grid', col: 0xfff8ee, room: i % 2 ? ROOM.diner : ROOM.cafe, kind: 0, y: 0.5, box: { w: 4.6, h: 3.9, d: 4.6 } }); k.sill(u, 0.5, h.w, S.trim, 0.2); k.ring(u, 2.3, 1.2, 1.37, 0, 0.07, S.trim, 0, PI, 16); for (const s of [-1, 1]) k.bar(k.f, u + s * 1.285 - 0.085, 0.5, u + s * 1.285 + 0.085, 2.3, 0, 0.07, S.trim); }
        for (let f = 1; f < 4; f++) upWin(k, S, f, u, f === 3 ? 'a' : i % 2 ? 'b' : f === 1 ? 's' : 'x', { bw: 2.5, w: 1.4 }); if (i) for (const e of [0, 1]) for (let j = 0; j < 9; j++) if (e) k.bar(k.f, i * bw - 0.3 - (j % 2) * 0.08, 0.06 + j * 0.48, i * bw + 0.3 + (j % 2) * 0.08, 0.48 + j * 0.48, 0, 0.055, j % 2 ? 0xffc9b6 : 0xffd3c2); }
      for (const v of [S.gh - 0.24, S.gh + S.fh * 2 - 0.14]) { k.band(0, L, v, 0.24, 0.12, S.trim); k.band(0, L, v + 0.24, 0.08, 0.2, S.trim); } k.frieze(0.2, L - 0.2, S.gh + S.fh * 3 - 0.72, 0.36, 'fan', S.acc, S.trim); for (let i = 1; i < n; i++) k.sconce(i * bw, 2.6); k.blade(L - 0.5, 6.1, 'ОТЕЛЬ', { col: 0xe85f5a, neon: 0xffc86a, ink: '#fff0b0', lh: 0.78, w: 1.1 }); },
    top: (k, D, Hw) => { k.parapet(0, D, Hw, [[0, 1, 0.62], [0.28, 0.72, 1.05]], S.wall, S.trim); k.ch.fine.g = 0; const c = D / 2; k.neonText(neonWord(a, 'HOTEL', { px: 60, font: 'Oswald', weight: 700, color: '#ffd84a', ls: 8 }), c, Hw + 0.35, 1.05, 0.66); } };
  const I = deco(world, x0 + 3, z0, xf, z1, S), K = new Kit(world, xf + 1, zc, 6211); terrace(K, xf, x1, z0, z1, zc, { gaps: [zc], cA: 0xffe6d2, cB: 0xe07a66, hedge: { flow: 0xff5f8f, acc: 0xffc86a } });
  put('valet', x1 - 0.55, zc - 2.0, PI / 2, { r: 0.45 }); put('trolley', xf + 0.75, zc + 2.0, 0.15, { r: 0.55 }); for (const s of [-1, 1]) put('agave', xf + 0.62, zc + s * 3.55, s, { r: 0.45, tag: 'pot' }); put('sofa', xf + 0.85, zc - 6.7, PI / 2, { r: 0.8 }); put('sofa', xf + 0.85, zc + 6.4, PI / 2, { r: 0.8 }); cafeSet(K, xf + 1.05, zc - 10.2, 0.4, 0xff7a66, 0xfff6ea); cafeSet(K, xf + 1.05, zc + 9.9, 2.1, 0xff7a66, 0xfff6ea);
  // ковровая дорожка от двери к тротуару
  { const f = K.f, y = CURB + 0.032; f.quad([xf - 0.4, y, zc + 0.95], [x1 + 0.1, y, zc + 0.95], [x1 + 0.1, y, zc - 0.95], [xf - 0.4, y, zc - 0.95], 0xb02a3a); for (const s of [-1, 1]) f.quad([xf - 0.4, y + 0.002, zc + s * 0.9 + 0.05], [x1 + 0.1, y + 0.002, zc + s * 0.9 + 0.05], [x1 + 0.1, y + 0.002, zc + s * 0.9 - 0.05], [xf - 0.4, y + 0.002, zc + s * 0.9 - 0.05], BRASS); }
  addPlace({ id: 'home', kind: 'home', name: 'Отель «Солана»', x: x1 + 2.2, z: zc, nx: 1, nz: 0 }); return I;
}

export function oceanNE12(world, x0, z0, x1, z1, SURF) { // «Волна» (сёрф) и отель «Палома»
  const xf = x1 - 2.6, zm = z0 + (z1 - z0) * 0.44, a = world.atlas;
  { const S = { seed: 6301, floors: 2, gh: 4.4, fh: 3.4, wall: 0xffe69c, trim: 0xfffaf0, acc: 0xff7a5a, frame: 0xffffff, partyS: true, roofCol: 0xead6ba, shut: 0xff7a5a,
    front: (k, D, Hw) => { const c = D * 0.5; k.shop(D * 0.26, D * 0.4, 3.15, { room: ROOM.surf, frame: 0xffffff, tileA: 0xff7a5a }); k.door(D * 0.6, 1.5, 3.0, { col: 0x2a9aa8, room: ROOM.surf }); k.shop(D * 0.835, D * 0.25, 3.15, { room: ROOM.surf, frame: 0xffffff, tileA: 0xff7a5a }); for (const u of [D * 0.2, D * 0.5, D * 0.8]) upWin(k, S, 1, u, u === D * 0.5 ? 'b' : 's', { bw: 2.5 });
      k.awning(c, 3.62, D - 0.7, 1.35, 0.55, 0x2ab0b8, 0xfff6ea, 0.42); k.neonText(neonWord(a, 'Волна', { px: 80, color: '#62f0e0' }), D * 0.5, 3.66, 0.95, 0.2, 0x1a5a5a); k.frieze(0.2, D - 0.2, Hw - 0.98, 0.38, 'zig', 0x2ab0b8, S.trim); },
    top: (k, D, Hw) => { k.parapet(0, D, Hw, [[0, 1, 0.62], [0.12, 0.88, 1.0], [0.28, 0.72, 1.6]], S.wall, S.trim); const c = D / 2, y = Hw + 0.3; for (let i = 0; i < 9; i++) { const q = PI * i / 9 + 0.03, e = PI * (i + 1) / 9 - 0.03; k.f.quad([c + Math.cos(q) * 0.42, y + 0.1 + Math.sin(q) * 0.42, 0.06], [c + Math.cos(q) * 1.05, y + 0.1 + Math.sin(q) * 1.05, 0.08], [c + Math.cos(e) * 1.05, y + 0.1 + Math.sin(e) * 1.05, 0.08], [c + Math.cos(e) * 0.42, y + 0.1 + Math.sin(e) * 0.42, 0.06], i % 2 ? 0xfffaf0 : 0xff7a5a); } k.ring(c, y + 0.1, 0, 0.38, 0.03, 0.1, 0xffb03f, 0, PI, 12); } };
    deco(world, x0 + 7, z0, xf, zm - 0.01, S); const K = new Kit(world, xf + 1, (z0 + zm) / 2, 6311), D = zm - z0, zd = zm - D * 0.6; terrace(K, xf, x1, z0, zm, zd, { cA: 0xfff6e6, cB: 0xffc24a, hedge: { flow: 0xffa03f, acc: 0xff7a5a } }); for (const o of [-2.2, 3.1]) SURF.push({ x: xf + 0.75, z: zd + o, ry: PI }); put('menu', x1 - 0.4, zd + 1.8, PI / 2 - 0.2, { r: 0.35 }); put('cart', x1 + 1.35, z0 + 1.6, PI / 2, { r: 0.95, tag: 'stall' }); }
  { const S = { seed: 6302, floors: 3, gh: 4.4, fh: 3.35, wall: 0xdccff6, trim: 0xfff8ff, acc: 0xff7ab0, frame: 0xffffff, rail: 0xfff8ff, partyN: true, roofCol: 0xcfc0cc, shut: 0xff8fb8,
    front: (k, D, Hw) => { const c = D / 2, B = [0.1, 0.3, 0.7, 0.9].map(q => q * D); k.door(c, 1.9, 3.15, { col: 0x6a4aa0, room: ROOM.lobby, arch: 0.8 }); for (const u of [D * 0.2, D * 0.8]) k.shop(u, D * 0.28, 3.1, { room: u < c ? ROOM.salon : ROOM.cafe, frame: 0xffffff, tileA: 0xff7ab0 });
      for (let f = 1; f < 3; f++) { B.forEach((u, i) => upWin(k, S, f, u, f === 1 ? (i % 3 ? 'B' : 'c') : (i % 3 ? 'a' : 'x'), { bw: 2.5, w: 1.4 })); upWin(k, S, f, c, f === 1 ? 'p' : 'p'); } k.brow(D * 0.02, D * 0.39, S.gh + 2.74, 0.55, S.trim, 0.12, 0xff7ab0); k.brow(D * 0.61, D * 0.98, S.gh + 2.74, 0.55, S.trim, 0.12, 0xff7ab0);
      for (const u of [D * 0.2, D * 0.8]) k.awning(u, 3.55, D * 0.28 + 0.4, 1.2, 0.5, 0xff8fb8, 0xfff8ff); for (const s of [-1, 1]) { k.fluted(c + s * 1.45, 0.35, Hw + 0.35, 0.5, 0.26, S.wall, S.acc, { n: 3, steps: [[0.7, 0.3], [0.35, 0.3]] }); k.sconce(c + s * 2.05, 2.2); }
      k.neonText(neonWord(a, 'Палома', { px: 84, color: '#ff8fe0' }), c, 3.35, 0.9, 0.5, 0x5a2a5a); k.blade(0.35, 5.0, 'ПАЛОМА', { col: 0xa06ad0, neon: 0xffa0e8, ink: '#fff0fb', lh: 0.68, w: 0.95 }); k.frieze(0.2, D - 0.2, Hw - 1.0, 0.38, 'fan', S.acc, S.trim); },
    top: (k, D, Hw) => { k.parapet(0, D, Hw, [[0, 1, 0.62], [0.36, 0.64, 1.7]], S.wall, S.trim); k.ring(D / 2, Hw + 1.05, 0.2, 0.36, 0.03, 0.09, S.acc); } };
    deco(world, x0 + 7, zm + 0.01, xf, z1, S); const K = new Kit(world, xf + 1, (zm + z1) / 2, 6312), zd = (zm + z1) / 2; terrace(K, xf, x1, zm, z1, zd, { cA: 0xfff8ff, cB: 0xb898e0, hedge: { flow: 0xff7ab0, acc: 0xff7ab0 } }); cafeSet(K, xf + 1.05, zd - 4.6, 0.2, 0xff8fb8, 0xffffff); cafeSet(K, xf + 1.05, zd + 4.4, 1.4, 0xff8fb8, 0xffffff); put('monstera', xf + 0.42, zd + 2.1, PI / 2, { r: 0.45, tag: 'pot', sc: 0.8 }); put('agave', xf + 0.55, zd - 2.1, 0.6, { r: 0.4, tag: 'pot', sc: 0.85 }); }
}

// ювелирный дом: прежние размеры, вход и имя вывесок; фасады — заново
export function oceanJewel(world, x0, z0, x1, z1) {
  const S = { seed: 6401, floors: 2, gh: 5.2, fh: 3.5, wall: 0x46b0a6, trim: 0xf2cf86, acc: 0xf2c66a, frame: 0xf2c66a, rail: 0xf2c66a, roofCol: 0xd2d6c6 };
  const both = (sgn, main) => (k, D, Hw) => { const n = main ? 4 : Math.max(2, Math.round(D / 5)), bw = D / n, dk = main ? 1 : -1; for (let i = 0; i < n; i++) { const u = (i + 0.5) * bw; if (i === dk) k.door(u, 2.2, 3.7, { col: 0x5a2f4a, room: ROOM.salon, arch: 1.0 }); else k.shop(u, bw - 1.3, 3.75, { room: ROOM.salon, frame: 0xf2c66a, trim: S.trim, tileA: 0x1f6a68, tileB: 0xf2c66a }); upWin(k, S, 1, u, i === dk ? 'b' : 'W', { bw: 3 }); if (i !== dk) k.awning(u, 4.25, bw - 0.9, 1.25, 0.5, 0xff8fa8, 0xfff6ea); for (const s of [0, 1]) if (i || s) k.bar(k.b, u + (s - 0.5) * bw - 0.13, 0, u + (s - 0.5) * bw + 0.13, Hw - 0.5, 0, 0.16, S.trim); }
    k.band(0, D, S.gh - 0.32, 0.2, 0.14, S.trim); k.band(0, D, S.gh - 0.12, 0.1, 0.24, S.trim); k.frieze(0.2, D - 0.2, Hw - 1.0, 0.4, 'fan', S.trim, 0x1f6a68); k.brow(0.3, D - 0.3, S.gh + 2.74, 0.5, S.trim, 0.12, main ? 0x7fe8ff : 0);
    const u = main ? D * 0.72 : D / 2, t = neonWord(world.atlas, sgn, { px: 60, font: 'Oswald', weight: 700, color: '#ffe9a0', ls: 6 }); k.neonText(t, main ? D * 0.62 : u, Hw - 0.55, Math.min(1.5, (D - 1) / t.asp), 0.2, 0x4a3a1a); const q = k.w(u, 0, 2.6), e = k.M.elements; SIGN_SPOTS.push({ name: sgn, x: q[0], z: q[2], nx: e[8], nz: e[10] }); if (main) { k.sconce((dk + 0.5) * bw - 1.6, 2.6); k.sconce((dk + 0.5) * bw + 1.6, 2.6); } };
  S.front = both('БРИЛЛИАНТ', true); S.south = both('ЮВЕЛИРНЫЙ ДОМ', false); S.top = (k, D, Hw) => { k.parapet(0, D, Hw, [[0, 1, 0.62], [0.18, 0.82, 1.1], [0.32, 0.68, 1.8]], S.wall, S.trim); for (let i = 0; i < 11; i++) { const c = D / 2, y = Hw + 0.25, q = PI * i / 11 + 0.03, e = PI * (i + 1) / 11 - 0.03; k.f.quad([c + Math.cos(q) * 0.3, y + Math.sin(q) * 0.3, 0.05], [c + Math.cos(q) * 1.25, y + Math.sin(q) * 1.25, 0.08], [c + Math.cos(e) * 1.25, y + Math.sin(e) * 1.25, 0.08], [c + Math.cos(e) * 0.3, y + Math.sin(e) * 0.3, 0.05], i % 2 ? S.trim : 0x7fd8cc); } };
  return deco(world, x0, z0, x1, z1, S);
}
void Batch; void mixc; void C; void P3;
