// Северный берег (этап 27): всё, что видно. Земля нарезана той же сеткой треугольников, что и высота в north.js, поэтому дорога, тротуар
// и трава лежат ровно на рельефе. Дальше — обрывы и набережная, два моста, путепровод, туннель, разметка, фонари и пальмы,
// дома по улицам под любым углом, лес и скалы, буквы на холме и обсерватория.
import * as THREE from 'three';
import { NORTH, NBR, RT, nodes, edges, armOffsets, edgePoint, CURB, WATER_Y, SW, BW, addSeg, addCircle, addRect, XF, groundY, surface, terrainY, levelY, tunnelAt, overAt, projectOnEdge } from './map.js';
import { GRID, FLAT, gridY, natural, OVER, TUNNEL, norm, cumOf, atS, inPoly, area } from './north.js';
import { C } from './config.js';
import { Batch, rng, shade, mixc, WXF } from './geom.js';
import { PROTO, bougainvillea, halo, pool } from './props.js';
import { lampAt } from './street.js';
import { building, STYLES, SHOPS } from './buildings.js';
import { MODELS } from './models.js';
import { leafBall } from './ocean.js';
import { SPOTS, RICH, spotFree } from './parking.js';
import { PLACES } from './plan.js';
import { Grove, palmLow, crownLow } from './grove.js';

const RS = 1 / 12, TS = 1 / 8, PS = 1 / 8, GS = 1 / 5, H = NORTH.H;
export const NSTAT = { houses: 0, models: 0, trees: 0, rocks: 0, lamps: 0, palms: 0, tris: 0, ms: 0 };
const cen = P => P.reduce((a, p) => [a[0] + p[0] / P.length, a[1] + p[1] / P.length], [0, 0]);
const ROCK = 0xc98a66, ROCK2 = 0xb4735a, DRY = 0xc2b36a;

// ---------- земля ----------
// нормали рельефа в узлах сетки
const { x0: GX, z0: GZ, step: ST, nx: NX, nz: NZG } = GRID, NRM = new Float32Array(NX * NZG * 3);
for (let j = 0; j < NZG; j++) for (let i = 0; i < NX; i++) { const at = (a, b) => H[Math.max(0, Math.min(NZG - 1, b)) * NX + Math.max(0, Math.min(NX - 1, a))], dx = (at(i + 1, j) - at(i - 1, j)) / (2 * ST), dz = (at(i, j + 1) - at(i, j - 1)) / (2 * ST), l = Math.hypot(dx, 1, dz), q = (j * NX + i) * 3; NRM[q] = -dx / l; NRM[q + 1] = 1 / l; NRM[q + 2] = -dz / l; }
const _n = [0, 1, 0];
function nrm(x, z) { const u = Math.max(0, Math.min(NX - 1.001, (x - GX) / ST)), v = Math.max(0, Math.min(NZG - 1.001, (z - GZ) / ST)), i = u | 0, j = v | 0, a = u - i, b = v - j, q = (j * NX + i) * 3, r = q + 3, s = q + NX * 3, t = s + 3; for (let k = 0; k < 3; k++) _n[k] = (NRM[q + k] * (1 - a) + NRM[r + k] * a) * (1 - b) + (NRM[s + k] * (1 - a) + NRM[t + k] * a) * b; return _n; }
const steep = (x, z) => { const n = nrm(x, z); return Math.hypot(n[0], n[2]) / Math.max(0.05, n[1]); };
// отрезать выпуклым треугольником (обход любой)
function clipTri(P, T) {
  let A = P; const s = (T[1][0] - T[0][0]) * (T[2][1] - T[0][1]) - (T[1][1] - T[0][1]) * (T[2][0] - T[0][0]) > 0 ? 1 : -1;
  for (let k = 0; k < 3 && A.length; k++) { const a = T[k], b = T[(k + 1) % 3], ex = b[0] - a[0], ez = b[1] - a[1], f = (p) => ((p[1] - a[1]) * ex - (p[0] - a[0]) * ez) * s, O = [];
    for (let i = 0; i < A.length; i++) { const p = A[i], q = A[(i + 1) % A.length], fp = f(p), fq = f(q); if (fp >= 0) O.push(p); if ((fp >= 0) !== (fq >= 0)) { const t = fp / (fp - fq); O.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); } } A = O; }
  return A;
}
// у туннеля земля режется ровно по наружным стенам: внутри полосы остаётся только то, что выше его плиты (иначе углы треугольников торчали в стенах)
const TW = TUNNEL.half + 1.06, TUNTOP = TUNNEL.h + 0.88;
function cutTun(tri) {
  const T = NORTH.tun, c = cen(tri); if (!T || c[0] < TUNNEL.x0 - 16 || c[0] > TUNNEL.x1 + 16 || c[1] < -586 || c[1] > -534) return [tri];
  const q = projectOnEdge(T.e, c[0], c[1]), sc = q.t * T.e.len, v = (p) => (p[0] - q.px) * q.tz - (p[1] - q.pz) * q.tx, s = (p) => sc + (p[0] - c[0]) * q.tx + (p[1] - c[1]) * q.tz, a0 = T.s0 - 6, a1 = T.s1 + 6, out = [];
  const add = (P) => { for (let i = 1; i + 1 < P.length; i++) { const t = [P[0], P[i], P[i + 1]]; if (Math.abs(area(t)) > 1e-3) out.push(t); } };
  add(clip(tri, p => v(p) - TW)); add(clip(tri, p => -TW - v(p))); const mid = clip(clip(tri, p => TW - v(p)), p => v(p) + TW); if (mid.length < 3) return out;
  add(clip(mid, p => a0 - s(p))); add(clip(mid, p => s(p) - a1)); const top = levelY(q.px, q.pz) + TUNTOP; add(clip(clip(clip(mid, p => s(p) - a0), p => a1 - s(p)), p => gridY(H, p[0], p[1]) - top)); return out;
}
const V2 = (p) => new THREE.Vector2(p[0], p[1]);
// Уложить многоугольник на рельеф: layer(cx, cz, круто) → [слой, шаг узора, цвет] или null (не рисовать)
export function drape(world, P, off, layer, keep = null) {
  const xs = P.map(p => p[0]), zs = P.map(p => p[1]), i0 = Math.max(0, Math.floor((Math.min(...xs) - GX) / ST)), i1 = Math.min(NX - 2, Math.floor((Math.max(...xs) - GX) / ST)), j0 = Math.max(0, Math.floor((Math.min(...zs) - GZ) / ST)), j1 = Math.min(NZG - 2, Math.floor((Math.max(...zs) - GZ) / ST)), W = i1 - i0 + 1;
  const edge = new Set(); for (let k = 0; k < P.length; k++) { const a = P[k], b = P[(k + 1) % P.length], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.8)); for (let t = 0; t <= n; t++) { const x = a[0] + (b[0] - a[0]) * t / n, z = a[1] + (b[1] - a[1]) * t / n; for (const ex of [-0.02, 0.02]) for (const ez of [-0.02, 0.02]) edge.add((Math.floor((z + ez - GZ) / ST) - j0) * 4096 + Math.floor((x + ex - GX) / ST) - i0); } }
  void W;
  const put = (tri0) => { for (const tri of cutTun(tri0)) put1(tri); }, put1 = (tri) => { const c = cen(tri), L = layer(c[0], c[1], steep(c[0], c[1])); if (!L) return; let [a, b, d] = tri; if ((b[1] - a[1]) * (d[0] - a[0]) - (b[0] - a[0]) * (d[1] - a[1]) < 0) [b, d] = [d, b];
    const B = world.at(c[0], c[1])[L[0]], sc = L[1], fn = typeof L[2] === 'function'; for (const p of [a, b, d]) { const n = nrm(p[0], p[1]), y = gridY(H, p[0], p[1]) + off; B.v(p[0], y, p[1], n[0], n[1], n[2], p[0] * sc, p[1] * sc + (fn ? y * sc * 0.6 : 0), fn ? L[2](p[0], p[1], Math.hypot(n[0], n[2]) / Math.max(0.05, n[1])) : L[2]); } NSTAT.tris++; };
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const x = GX + i * ST, z = GZ + j * ST, on = edge.has((j - j0) * 4096 + i - i0); if (!on && !inPoly(P, x + ST / 2, z + ST / 2)) continue; if (keep && !keep(x + ST / 2, z + ST / 2)) continue;
    const a = [x, z], b = [x + ST, z], c = [x + ST, z + ST], d = [x, z + ST];
    for (const T of [[a, b, c], [a, c, d]]) { if (!on) { put(T); continue; }
      const Q = clipTri(P, T); if (Q.length < 3 || Math.abs(area(Q)) < 0.002) continue; if (Q.length === 3) { put(Q); continue; }
      for (const t of THREE.ShapeUtils.triangulateShape(Q.map(V2), [])) { const tr = [Q[t[0]], Q[t[1]], Q[t[2]]]; if (Math.abs(area(tr)) > 1e-4) put(tr); } }
  }
}
// вертикальная грань вдоль a→c от высоты ya…yc (низ) до верха, лицом к n
function wall(b, a, c, y0a, y0c, y1a, y1c, n, col) {
  const A = [a[0], y0a, a[1]], B = [c[0], y0c, c[1]], Cc = [c[0], y1c, c[1]], D = [a[0], y1a, a[1]], ux = c[0] - a[0], uz = c[1] - a[1];
  if (-uz * n[0] + ux * n[1] > 0) b.qn(A, B, Cc, D, n[0], 0, n[1], col, 0, 0); else b.qn(B, A, D, Cc, n[0], 0, n[1], col, 0, 0);
}
// наклонная полоса сверху: четыре точки [x, z] со своими высотами
function strip(b, p0, p1, p2, p3, y, col, hy = null) {
  const Y = (p) => (hy ? hy(p) : gridY(H, p[0], p[1])) + y, cr = (p1[1] - p0[1]) * (p2[0] - p0[0]) - (p1[0] - p0[0]) * (p2[1] - p0[1]), Q = cr >= 0 ? [p0, p1, p2, p3] : [p3, p2, p1, p0], n = nrm(p0[0], p0[1]);
  b.qn([Q[0][0], Y(Q[0]), Q[0][1]], [Q[1][0], Y(Q[1]), Q[1][1]], [Q[2][0], Y(Q[2]), Q[2][1]], [Q[3][0], Y(Q[3]), Q[3][1]], n[0], n[1], n[2], col, 0, 0);
}
// бордюр по ломаной, N — нормали к дороге; кусками не длиннее двух метров — по рельефу
function curbLine(world, P, N, closed, skip = null) {
  const n = P.length, m = closed ? n : n - 1;
  for (let i = 0; i < m; i++) { const a0 = P[i], c0 = P[(i + 1) % n], o = norm(N[i][0] + N[(i + 1) % n][0], N[i][1] + N[(i + 1) % n][1]), L = Math.hypot(c0[0] - a0[0], c0[1] - a0[1]); if (L < 0.02) continue; const k = Math.max(1, Math.ceil(L / 2));
    for (let j = 0; j < k; j++) { const a = [a0[0] + (c0[0] - a0[0]) * j / k, a0[1] + (c0[1] - a0[1]) * j / k], c = [a0[0] + (c0[0] - a0[0]) * (j + 1) / k, a0[1] + (c0[1] - a0[1]) * (j + 1) / k]; if (skip && skip((a[0] + c[0]) / 2, (a[1] + c[1]) / 2)) continue;
      const b = world.at((a[0] + c[0]) / 2, (a[1] + c[1]) / 2).main, ya = gridY(H, a[0], a[1]), yc = gridY(H, c[0], c[1]), w = 0.28; wall(b, a, c, ya - 0.05, yc - 0.05, ya + CURB, yc + CURB, o, C.curbSide);
      strip(b, a, c, [c[0] - o[0] * w, c[1] - o[1] * w], [a[0] - o[0] * w, a[1] - o[1] * w], CURB + 0.012, C.curb); } }
}
const rightN = (P, closed) => { const n = P.length; return P.map((p, i) => { const a = P[closed ? (i - 1 + n) % n : Math.max(0, i - 1)], b = P[closed ? (i + 1) % n : Math.min(n - 1, i + 1)], d = norm(b[0] - a[0], b[1] - a[1]); return [d[1], -d[0]]; }); };
export function clip(P, f) { const out = []; for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length], fa = f(a), fb = f(b); if (fa >= 0) out.push(a); if ((fa >= 0) !== (fb >= 0)) { const t = fa / (fa - fb); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); } } return out; }

// какой это квартал: лес на холмах, городок с переулками, крутые улицы, долина с виллами
export function blockKind(b) {
  const [x, z] = b.c, A = Math.abs(area(b.curb)); if (b.kind) return b.kind;
  const north = z < -548; if (x < 56 && north) return b.kind = 'wild'; if (x < 40 && x > -168) return b.kind = 'wild'; if (x < -150) return b.kind = 'villa';
  if (!north && Math.hypot(x - 185, z + 512) < 26) return b.kind = 'green'; if (north && Math.hypot(x - 246, z + 565) < 30) return b.kind = 'green'; void A;
  return b.kind = north ? 'hill' : 'town';
}
// трава холмов: где круче — проступает терракотовая скала; переход плавный, по вершинам
const sm01 = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const wildCol = (dry) => (x, z, s) => { const q = Math.sin(x * 0.041) + Math.cos(z * 0.037 + x * 0.013), w = Math.sin(x * 0.31 + z * 0.17) * 0.09 + Math.sin(z * 0.43 - x * 0.12) * 0.07, g = mixc(dry ? 0xb9c06a : C.grass2, dry ? DRY : 0xa9c866, sm01(-1.2, 1.4, q)); return mixc(g, mixc(ROCK, ROCK2, sm01(-0.8, 0.9, Math.sin(x * 0.11 + z * 0.19))), sm01(0.42, 0.72, s + w)); };
const inTun = (x, z, pad = 0) => { const t = tunnelAt(x, z, pad); return t && t.v < TUNNEL.half + 0.9 ? t : null; };

export function buildNorth(world) {
  const t0 = performance.now(); GR = world.grove; const R = rng(2710), land = NORTH.land, rc = NORTH.ringCurb, ring = NORTH.ring, nr = ring.length;
  const road = (x, z) => { for (const [dx, dz] of [[0, 0], [1.9, 1.9], [-1.9, 1.9], [1.9, -1.9], [-1.9, -1.9]]) if (surface(x + dx, z + dz) === 'road') return true; return false; };
  // асфальт: под шоссе темнее; в туннеле — свой настил (ниже), там рельеф — холм над ним
  const tun = (x, z) => { const t = inTun(x, z, 5.6); return !!t && t.v < TUNNEL.half + 0.5; }; // в туннеле — свой настил: рельеф там — холм сверху
  const cnt = () => { let n = 0; for (const c of world.chunks.values()) n += c.main.pos.length / 3; return Math.round(n / 1000); }, ph = NSTAT.ph = [cnt()];
  drape(world, rc, 0, (x, z) => tun(x, z) ? null : ['road', RS, C.asphalt], road);
  for (const b of NORTH.blocks) {
    const k = blockKind(b), wild = k === 'wild' || k === 'green';
    const lid = (x, z) => inTun(x, z, 6); // склон над порталом: над проездом его держит плита туннеля
    drape(world, b.curb, CURB, (x, z, s) => { const t = lid(x, z); if (t && gridY(H, x, z) < t.y + TUNTOP) return null; return s > 0.42 || (wild && s > 0.3) ? [s > 0.66 ? 'grain' : 'grass', s > 0.66 ? PS : GS, wildCol(b.c[0] > -168 && b.c[1] > -548)] : ['tile', TS, C.walk]; });
    if (b.lot) drape(world, b.lot, CURB + 0.03, (x, z, s) => { const t = lid(x, z); if (t && gridY(H, x, z) < t.y + TUNTOP) return null; if (wild || s > 0.45) return [s > 0.66 ? 'grain' : 'grass', s > 0.66 ? PS : GS, wildCol(b.c[0] > -168 && b.c[1] > -548)]; if (k === 'town') return ['pave', PS, C.plaza]; if (k === 'hill' && s < 0.12) return ['pave', PS, 0xf2cdb0]; const q = Math.sin(x * 0.041) + Math.cos(z * 0.037 + x * 0.013); return ['grass', GS, q > 0 ? C.grass : C.grass2]; });
    curbLine(world, b.curb, rightN(b.curb, true), true, tun);
  }
  { // склон над самой проезжей частью туннеля: кварталы кончаются у её краёв, без этой полосы над порталом зиял провал
    const T = NORTH.tun, pp = {}, L = [], Q = [], a0 = T.s0 - 6, a1 = T.s1 + 6, n = 14; for (let i = 0; i <= n; i++) { const p = edgePoint(T.e, T.e.a, a0 + (a1 - a0) * i / n, pp), w = T.e.hw + 0.02; L.push([p.x - p.dz * w, p.z + p.dx * w]); Q.push([p.x + p.dz * w, p.z - p.dx * w]); }
    drape(world, L.concat(Q.reverse()), CURB + 0.03, (x, z, s) => { const t = tunnelAt(x, z); if (!t || gridY(H, x, z) < t.y + TUNTOP) return null; return [s > 0.66 ? 'grain' : 'grass', s > 0.66 ? PS : GS, wildCol(true)]; }); }
  ph.push(cnt()); promenade(world, land, rc, ring, nr); ph.push(cnt());
  cityBridges(world); overpass(world); tunnel(world); ph.push(cnt());
  for (const e of edges) if (e.gen) marks(world, e);
  const taken = []; NORTH.foot = []; placesNorth(world, taken); ph.push(cnt()); lots(world, taken, rng(2711)); ph.push(cnt()); wild(world, taken, rng(2712)); ph.push(cnt()); furniture(world, R); ph.push(cnt());
  // машины у вилл: место свободно — ставим (cars.js сам держит их рядом с героем)
  for (const D of DRIVES) { const f = D.f, c = Math.cos(f.ang), s = Math.sin(f.ang), x = f.B1[0] + D.x * c + D.z * s, z = f.B1[1] - D.x * s + D.z * c; if (R() < 0.8 && spotFree(x, z, f.ang)) { SPOTS.push({ x, z, a: f.ang, kinds: RICH, lot: true }); NSTAT.drives = (NSTAT.drives || 0) + 1; } }
  for (const [x, z, a] of [[-204, -702.5, 0.1], [-199.5, -702.2, 0.1], [-242, -704.5, -0.05]]) if (spotFree(x, z, a)) SPOTS.push({ x, z, a, kinds: RICH, lot: true });
  NSTAT.ms = Math.round(performance.now() - t0);
}

// ---------- набережная, обрывы ----------
const onBr = (p, pad = 0) => NBR.some(B => Math.abs(p[0] - B.x) < B.hw + pad && p[1] > B.zr);
function promenade(world, land, rc, ring, n) {
  for (let i = 0; i < n; i++) { const j = (i + 1) % n, Q = [rc[i], rc[j], land[j], land[i]]; let parts = [Q];
    for (const B of NBR) if (Q.some(p => p[1] > B.zr) && Q.some(p => p[0] > B.x - B.hw) && Q.some(p => p[0] < B.x + B.hw)) parts = parts.flatMap(P => [clip(P, p => B.x - B.hw - p[0]), clip(P, p => p[0] - B.x - B.hw)]).filter(P => P.length > 2);
    for (const P of parts) drape(world, P, CURB, () => ['tile', TS, C.prom]);
    if (parts.length !== 1 || parts[0] !== Q) for (const B of NBR) { const P = clip(clip(Q, p => p[0] - B.x + B.hw), p => B.x + B.hw - p[0]); if (P.length > 2 && P.some(p => p[1] > B.zr)) drape(world, P, 0, () => ['road', RS, C.asphalt]); } }
  const ax = rc.map((p, i) => norm(ring[i][0] - p[0], ring[i][1] - p[1])); curbLine(world, rc, ax, true, (x, z) => onBr([x, z]));
  for (const B of NBR) for (const s of [-1, 1]) { const x = B.x + s * B.hw, z0 = B.zr + 6.4; for (let z = z0; z < zEdge(x) - 0.01; z += 2) { const z1 = Math.min(zEdge(x), z + 2), b = world.at(x, z).main; wall(b, [x, z], [x, z1], -0.05, -0.05, CURB, CURB, [-s, 0], C.curbSide); strip(b, [x, z], [x, z1], [x + s * 0.28, z1], [x + s * 0.28, z], CURB + 0.012, C.curb, () => 0); } }
  // стенка у воды: низкая — каменная набережная, высокая — скала уступами
  const out = land.map((p, i) => norm(p[0] - rc[i][0], p[1] - rc[i][1])), jag = (i, k) => { const s = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453; return s - Math.floor(s); }; let run = [];
  const flush = () => { if (run.length > 1) rail(world, run); run = []; };
  for (let i = 0; i < n; i++) { const j = (i + 1) % n, a = land[i], c = land[j], o = norm(out[i][0] + out[j][0], out[i][1] + out[j][1]), ya = gridY(H, a[0], a[1]) + CURB, yc = gridY(H, c[0], c[1]) + CURB, b = world.at((a[0] + c[0]) / 2, (a[1] + c[1]) / 2).main, bot = WATER_Y - 1.2;
    const br = NBR.find(B => Math.abs((a[0] + c[0]) / 2 - B.x) < B.half + 2.2 && a[1] > B.zr);
    if (Math.max(ya, yc) < 2.6) { wall(b, a, c, bot, bot, ya - 0.3, yc - 0.3, o, C.quay); wall(b, a, c, ya - 0.3, yc - 0.3, ya, yc, o, C.curb); wall(b, [a[0] + o[0] * 0.01, a[1] + o[1] * 0.01], [c[0] + o[0] * 0.01, c[1] + o[1] * 0.01], bot, bot, WATER_Y + 0.45, WATER_Y + 0.45, o, C.quayDark); }
    else { wall(b, a, c, ya - 0.5, yc - 0.5, ya, yc, o, C.curb); const N = 5, pt = (ii, p, oo, y, k) => { const t = k / N, d = Math.pow(t, 0.8) * (1.2 + (y - WATER_Y) * 0.34) + (k ? (jag(ii, k) - 0.5) * 1.5 : 0) * Math.min(1, t * 3); return [p[0] + oo[0] * d, (y - 0.5) + (bot - y + 0.5) * t + (k && k < N ? (jag(ii + 7, k) - 0.5) * 0.9 : 0), p[1] + oo[1] * d]; };
      for (let k = 0; k < N; k++) { const A = pt(i, a, out[i], ya, k), B = pt(j, c, out[j], yc, k), D = pt(j, c, out[j], yc, k + 1), E = pt(i, a, out[i], ya, k + 1), col = shade(k % 2 ? ROCK : ROCK2, 0.86 + jag(i, k + 20) * 0.24 - (k === N - 1 ? 0.18 : 0)); const f = (p, q, r) => { const ux = q[0] - p[0], uy = q[1] - p[1], uz = q[2] - p[2], vx = r[0] - p[0], vy = r[1] - p[1], vz = r[2] - p[2]; if ((uy * vz - uz * vy) * o[0] + (ux * vy - uy * vx) * o[1] < 0) b.tri(p, r, q, col, 0, 0); else b.tri(p, q, r, col, 0, 0); }; f(A, B, D); f(A, D, E); } }
    if (br) { flush(); for (const s of [-1, 1]) { const xb = br.x + s * (br.half + 0.3); if ((a[0] - xb) * (c[0] - xb) < 0) { const t = (xb - a[0]) / (c[0] - a[0]), p = [xb - o[0] * 0.32, a[1] + (c[1] - a[1]) * t - o[1] * 0.32], left = Math.abs(a[0] - br.x) > br.half; if (left) { rail(world, [[a[0] - o[0] * 0.32, a[1] - o[1] * 0.32], p]); } else run.push(p); } } if (run.length) run.push([c[0] - o[0] * 0.32, c[1] - o[1] * 0.32]); if (Math.abs(c[0] - br.x) < br.half + 0.3) run = []; continue; }
    if (!run.length) run.push([a[0] - o[0] * 0.32, a[1] - o[1] * 0.32]); run.push([c[0] - o[0] * 0.32, c[1] - o[1] * 0.32]);
  }
  flush();
}
// южный край суши на долготе x (у мостов)
const zEdge = (x) => { const L = NORTH.land; let z = -1e9; for (let i = 0; i < L.length; i++) { const a = L[i], b = L[(i + 1) % L.length]; if ((a[0] - x) * (b[0] - x) <= 0 && a[0] !== b[0]) z = Math.max(z, a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0])); } return z; };
// балюстрада по ломаной с высотой рельефа; препятствие — отрезками
function rail(world, P, o = {}) {
  const col = o.col || 0xfffaf0, h = 1.0, Cu = cumOf(P), L = Cu[Cu.length - 1]; if (L < 1) return; const np = Math.max(1, Math.round(L / 2.6)), st = L / np;
  for (let i = 0; i < np; i++) { const p0 = atS(P, Cu, i * st), p1 = atS(P, Cu, (i + 1) * st), y0 = gridY(H, p0[0], p0[1]) + CURB, y1 = gridY(H, p1[0], p1[1]) + CURB, l = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) || st, b = world.at((p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2).main, k = (y1 - y0) / l;
    b.at((p0[0] + p1[0]) / 2, (y0 + y1) / 2, (p0[1] + p1[1]) / 2, Math.atan2(-(p1[1] - p0[1]), p1[0] - p0[0]));
    const bar = (y, s, w) => { const X = l / 2 + 0.01, q = (x, yy, z) => [x, yy + x * k, z]; b.qn(q(-X, y, w), q(X, y, w), q(X, y + s, w), q(-X, y + s, w), 0, 0, 1, col, 0, 0); b.qn(q(X, y, -w), q(-X, y, -w), q(-X, y + s, -w), q(X, y + s, -w), 0, 0, -1, col, 0, 0); b.qn(q(-X, y + s, w), q(X, y + s, w), q(X, y + s, -w), q(-X, y + s, -w), 0, 1, 0, col, 0, 0); };
    bar(h - 0.1, 0.12, 0.1); bar(0.06, 0.1, 0.08); b.box(-l / 2, -l / 2 * k - 0.1, 0, 0.24, h + 0.18, 0.24, col); if (i === np - 1) b.box(l / 2, l / 2 * k - 0.1, 0, 0.24, h + 0.18, 0.24, col);
    const nb = Math.max(2, Math.round(l / 0.52)); for (let m = 1; m < nb; m++) { const x = -l / 2 + m * l / nb; b.box(x, 0.16 + x * k, 0, 0.09, h - 0.26, 0.09, shade(col, 0.96), { f: 51 }); }
    b.pop(); addSeg(p0[0], p0[1], p1[0], p1[1], 0.18, 'rail'); }
}

// ---------- мосты из города ----------
function cityBridges(world) {
  const stone = 0xf3c4a8, stoneD = 0xd59c88, trim = 0xfff0e2;
  for (const B of NBR) {
    const zb = B.z1, xW = B.x - B.half, xE = B.x + B.half, z0 = Math.min(zEdge(xW), zEdge(xE), zEdge(B.x)) - 1.2, zl = (x) => zEdge(x), zTop = Math.max(zl(xW), zl(xE));
    for (let z = zTop; z < zb - 0.01; z += 12) { const z1 = Math.min(zb, z + 12), ch = world.at(B.x, (z + z1) / 2); ch.road.rect(B.x - B.hw, z, B.x + B.hw, z1, 0, RS, C.asphaltDark); for (const [a, c] of [[xW, B.x - B.hw], [B.x + B.hw, xE]]) ch.tile.rect(a, z, c, z1, CURB, TS, C.prom); }
    { const ch = world.at(B.x, zTop), chain = (a, c) => { const P = []; for (let k = 0; k <= 6; k++) { const x = a + (c - a) * k / 6; P.push([x, zl(x)]); } return P; }, fill = (b, a, c, y, sc, col) => { const T = chain(a, c); for (let k = 0; k < 6; k++) { const p = T[k], q = T[k + 1]; b.quad([p[0], y, zTop], [q[0], y, zTop], [q[0], y, q[1]], [p[0], y, p[1]], [p[0] * sc, zTop * sc], [q[0] * sc, zTop * sc], [q[0] * sc, q[1] * sc], [p[0] * sc, p[1] * sc], col); } }; // у берега настил — по краю суши
      fill(ch.road, B.x - B.hw, B.x + B.hw, 0, RS, C.asphaltDark); fill(ch.tile, xW, B.x - B.hw, CURB, TS, C.prom); fill(ch.tile, B.x + B.hw, xE, CURB, TS, C.prom); }
    for (const s of [-1, 1]) { const x = B.x + s * B.hw; for (let z = zl(x); z < zb - 0.01; z += 12) { const z1 = Math.min(zb, z + 12), b = world.at(x, (z + z1) / 2).main; wall(b, [x, z], [x, z1], 0, 0, CURB, CURB, [-s, 0], C.curbSide); strip(b, [x, z], [x, z1], [x + s * 0.28, z1], [x + s * 0.28, z], CURB + 0.004, C.curb, () => 0); } }
    for (let z = z0; z < zb - 0.01; z += 12) { const z1 = Math.min(zb, z + 12), b = world.at(B.x, (z + z1) / 2).main; b.box2(xW, -1.25, z, xE, -0.03, z1, stone, { f: 59 }); for (const [a, c] of [[xW - 0.02, xW + 0.3], [xE - 0.3, xE + 0.02]]) b.box2(a, CURB - 0.5, Math.max(z, zTop - 0.4), c, CURB - 0.01, z1, shade(stone, 1.05), { f: 51 }); }
    for (const pz of B.piers || (B.piers = [1, 2].map(k => B.z1 + (B.zr + 19 - B.z1) * k / 3))) { const b = world.at(B.x, pz).main; b.box2(xW - 1.2, WATER_Y - 1, pz - 1.8, xE + 1.2, -1.2, pz + 1.8, stone, {}); b.box2(xW - 1.5, WATER_Y - 1, pz - 2.1, xE + 1.5, WATER_Y + 0.5, pz + 2.1, stoneD, {}); }
    for (const s of [-1, 1]) { const x = B.x + s * (B.half - 0.25), za = zl(x) + 0.2;
      for (let z = za; z < zb - 0.01; z += 12) { const z1 = Math.min(zb, z + 12), b = world.at(x, (z + z1) / 2).main; b.box2(x - 0.25, CURB, z, x + 0.25, CURB + 0.95, z1, stone, { top: shade(stone, 1.1) }); b.box2(x - 0.32, CURB + 0.95, z, x + 0.32, CURB + 1.07, z1, trim, {}); }
      addSeg(x, za, x, zb, 0.3, 'rail');
      const cols = [za + 0.6, ...[1, 2, 3].map(k => za + (zb - za) * k / 4), zb - 0.8]; cols.forEach((z, i) => { const b = world.at(x, z).main; b.box(x, CURB, z, 1.0, 1.5, 1.3, shade(stone, 0.96), { top: trim }); b.box(x, CURB + 1.5, z, 1.2, 0.14, 1.5, trim); addCircle(x, z, 0.75, 'pier'); if (i === 0 || i === cols.length - 1) { b.box(x, CURB + 1.64, z, 0.8, 0.36, 1.0, 0xd9694a, { top: 0x5a3a2c }); bougainvillea(b, x, CURB + 2, z, 0.9, 0.6, 1.1, 5950 + i + Math.round(B.x) + s, { dens: 1.6, hang: 2 }); } else { lampAt(world, x, z, -s, 0, { collide: false, y: CURB + 1.64 }); NSTAT.lamps++; } }); }
  }
}

// ---------- путепровод ----------
function overpass(world) {
  { const p = edgePoint(NORTH.over.e, NORTH.over.e.a, NORTH.over.s, {}), l = OVER.low - 0.4, w = NORTH.over.e.hw + 1, X = Math.abs(p.dx) * l + Math.abs(p.dz) * w, Z = Math.abs(p.dz) * l + Math.abs(p.dx) * w; TUN.over = { x0: p.x - X, x1: p.x + X, z0: p.z - Z, z1: p.z + Z, y: 5 }; } // над героем под путепроводом полотно не рисуется
  const O = NORTH.over, e = O.e, hw = e.hw, conc = 0xe9d2c2, dark = 0xb99a8e, pp = {}, at = (s, l) => { const p = edgePoint(e, e.a, s, pp); return [p.x - p.dz * l, p.y, p.z + p.dx * l]; }, s0 = O.s - OVER.half - 1, s1 = O.s + OVER.half + 1, N = 10;
  for (let k = 0; k < N; k++) { const a = s0 + (s1 - s0) * k / N, c = s0 + (s1 - s0) * (k + 1) / N, m = at((a + c) / 2, 0), ch = world.at(m[0], m[2]), b = ch.main, W = hw + 0.9;
    const P = [at(a, -hw), at(c, -hw), at(c, hw), at(a, hw)]; ch.road.quad(P[3], P[2], P[1], P[0], ...[P[3], P[2], P[1], P[0]].map(p => [p[0] * RS, p[2] * RS]), C.asphaltDark);
    const q = (s, l, y) => { const p = at(s, l); return [p[0], p[1] + y, p[2]]; }; b.quad(q(a, W, -0.95), q(a, -W, -0.95), q(c, -W, -0.95), q(c, W, -0.95), dark, 0, 0); // низ
    for (const s of [-1, 1]) { const f = (p, r, u, v, col) => { if (s > 0) b.quad(p, r, u, v, col, 0, 0); else b.quad(r, p, v, u, col, 0, 0); }; f(q(a, s * W, -0.95), q(c, s * W, -0.95), q(c, s * W, 0.95), q(a, s * W, 0.95), conc); f(q(a, s * W, 0.95), q(c, s * W, 0.95), q(c, s * hw, 0.95), q(a, s * hw, 0.95), 0xfff0e2); f(q(a, s * hw, 0.95), q(c, s * hw, 0.95), q(c, s * hw, 0), q(a, s * hw, 0), shade(conc, 0.94)); } }
  // перила на подъёмах — вдоль насыпи, до земли
  for (const s of [-1, 1]) for (const [u0, u1] of [[26, s0], [s1, e.len - 26]]) { const n = Math.ceil((u1 - u0) / 5); for (let k = 0; k < n; k++) { const a = u0 + (u1 - u0) * k / n, c = u0 + (u1 - u0) * (k + 1) / n, l = s * (hw + 0.45), p = at(a, l), q = at(c, l), b = world.at(p[0], p[2]).main, no = norm((p[2] - q[2]), (q[0] - p[0])); for (const w of [-0.18, 0.18]) wall(b, [p[0] + no[0] * w, p[2] + no[1] * w], [q[0] + no[0] * w, q[2] + no[1] * w], p[1] - 0.6, q[1] - 0.6, p[1] + 0.85, q[1] + 0.85, [no[0] * Math.sign(w), no[1] * Math.sign(w)], conc); strip(b, [p[0] - no[0] * 0.22, p[2] - no[1] * 0.22], [q[0] - no[0] * 0.22, q[2] - no[1] * 0.22], [q[0] + no[0] * 0.22, q[2] + no[1] * 0.22], [p[0] + no[0] * 0.22, p[2] + no[1] * 0.22], 0.86, 0xfff0e2, (v) => p[1] + (q[1] - p[1]) * (Math.hypot(v[0] - p[0], v[1] - p[2]) / (Math.hypot(q[0] - p[0], q[2] - p[2]) || 1) > 0.5 ? 1 : 0)); addSeg(p[0], p[2], q[0], q[2], 0.22, 'rail'); } }
  // перила над пролётом: только для тех, кто наверху; откосы под мостом — только для тех, кто внизу
  for (const s of [-1, 1]) { const p = at(s0, s * (hw + 0.45)), m = at(O.s, s * (hw + 0.45)), q = at(s1, s * (hw + 0.45)); addSeg(p[0], p[2], m[0], m[2], 0.4, 'rail', p[1] - 0.8, m[1] + 2.2); addSeg(m[0], m[2], q[0], q[2], 0.4, 'rail', p[1] - 0.8, m[1] + 2.2); const a = at(O.s + s * (OVER.low + 0.6), -hw - 2.6), c = at(O.s + s * (OVER.low + 0.6), hw + 2.6); addSeg(a[0], a[2], c[0], c[2], 0.3, 'wall', -1, 3.2); }
  for (const u of [-1, 1]) for (const l of [-5.6, 0, 5.6]) { const p = at(O.s + u * (OVER.low - 1.4), l), b = world.at(p[0], p[2]).main, y = terrainY(p[0], p[2]); b.cyl(p[0], y, p[2], 0.55, 0.55, p[1] - y - 0.9, 14, conc); b.cyl(p[0], y, p[2], 0.8, 0.8, 0.35, 14, dark); addCircle(p[0], p[2], 0.6, 'post', -1, 4); }
  for (const u of [-1, 1]) { const p = at(O.s + u * (OVER.low - 1.4), -hw), q = at(O.s + u * (OVER.low - 1.4), hw), b = world.at(p[0], p[2]).main; b.at((p[0] + q[0]) / 2, 0, (p[2] + q[2]) / 2, Math.atan2(-(q[2] - p[2]), q[0] - p[0])); b.box(0, p[1] - 1.75, 0, hw * 2 + 0.6, 0.85, 1.5, conc); b.pop(); }
}

// ---------- туннель ----------
export const TUN = { lights: 0, cut: null, over: null }; // cut — срез холма над туннелем для видов сверху (game.js): прямоугольник и высота, выше которой ничего не рисуется
function tunnel(world) {
  const T = NORTH.tun; if (!T) return; const e = T.e, conc = 0xe6d3c4, tile = 0xf6ead9, pp = {}, h = TUNNEL.h, W = TUNNEL.half, a0 = T.s0 - 6, a1 = T.s1 + 6, N = Math.ceil((a1 - a0) / 5), at = (s, l, y = 0) => { const p = edgePoint(e, e.a, s, pp); return [p.x - p.dz * l, p.y + y, p.z + p.dx * l]; };
  for (let k = 0; k < N; k++) {
    const a = a0 + (a1 - a0) * k / N, c = a0 + (a1 - a0) * (k + 1) / N, m = at((a + c) / 2, 0), ch = world.at(m[0], m[2]), b = ch.main, cb = b;
    const P = [at(a, -e.hw), at(c, -e.hw), at(c, e.hw), at(a, e.hw)]; ch.road.quad(P[3], P[2], P[1], P[0], ...[P[3], P[2], P[1], P[0]].map(p => [p[0] * RS, p[2] * RS]), C.asphaltDark);
    for (const s of [-1, 1]) { const f = (B, p, r, u, v, col, g = 0) => { if (s > 0) B.quad(p, r, u, v, col, g, 0); else B.quad(r, p, v, u, col, g, 0); };
      f(b, at(c, s * e.hw, CURB), at(a, s * e.hw, CURB), at(a, s * W, CURB), at(c, s * W, CURB), C.curb); f(b, at(a, s * e.hw, -0.02), at(a, s * e.hw, CURB), at(c, s * e.hw, CURB), at(c, s * e.hw, -0.02), C.curbSide);
      f(b, at(a, s * W, CURB), at(a, s * W, 2.4), at(c, s * W, 2.4), at(c, s * W, CURB), tile); f(b, at(a, s * W, 2.4), at(a, s * W, 2.62), at(c, s * W, 2.62), at(c, s * W, 2.4), 0xff8fb0); f(b, at(a, s * W, 2.62), at(a, s * W, h - 1.2), at(c, s * W, h - 1.2), at(c, s * W, 2.62), shade(conc, 0.92));
      f(cb, at(a, s * W, h - 1.2), at(a, s * (W - 2.2), h), at(c, s * (W - 2.2), h), at(c, s * W, h - 1.2), shade(conc, 0.86)); f(cb, at(a, s * (W - 2.2), h), at(a, 0, h), at(c, 0, h), at(c, s * (W - 2.2), h), shade(conc, 0.8));
      f(cb, at(a, s * (W + 1.1), h + 0.9), at(a, s * (W + 1.1), -0.5), at(c, s * (W + 1.1), -0.5), at(c, s * (W + 1.1), h + 0.9), conc); f(cb, at(a, 0, h + 0.9), at(a, s * (W + 1.1), h + 0.9), at(c, s * (W + 1.1), h + 0.9), at(c, 0, h + 0.9), shade(conc, 1.05));
      const p = at(a, s * (W - 0.12)), q = at(c, s * (W - 0.12)); addSeg(p[0], p[2], q[0], q[2], 0.3, 'wall').h = 3.2;
      if (k % 2 === 0) { const L0 = at((a + c) / 2, s * (W - 2.6), h - 0.08), d = at((a + c) / 2 + 1, s * (W - 2.6), h - 0.08); cb.at(L0[0], L0[1] - 0.12, L0[2], Math.atan2(-(d[2] - L0[2]), d[0] - L0[0])); cb.box(0, 0, 0, 3.4, 0.12, 0.42, 0xffe2a8, { g: 0.99, f: 63 }); cb.pop(); pool(null, L0[0], L0[2], 12.5, 0xffd9a0, CURB); TUN.lights++; } }
  }
  // порталы: рама с карнизом и крыльями
  for (const [s, dir] of [[a0, -1], [a1, 1]]) { const p = at(s, 0), q = at(s + dir, 0), b = world.at(p[0], p[2]).main; b.at(p[0], p[1], p[2], Math.atan2(q[0] - p[0], q[2] - p[2])); // +z — наружу
    for (const u of [-1, 1]) { b.box(u * (W + 1.3), -0.6, 0.2, 2.8, h + 2.6, 1.8, 0xf6dcc6); b.box(u * (W + 5.6), -0.6, -1.2, 6.2, h - 0.4, 1.6, 0xe9c8b0); b.box(u * (W + 1.3), h + 2.0, 0.2, 3.3, 0.5, 2.2, 0xfff0e2); }
    b.box(0, h + 0.05, 0.2, W * 2 + 0.2, 1.95, 1.8, 0xf6dcc6, { f: 63 }); b.box(0, h + 2.0, 0.2, W * 2 + 5.4, 0.42, 2.1, 0xfff0e2, { f: 63 }); b.box(0, h + 0.3, 1.14, W * 2, 0.09, 0.09, 0xff4f9a, { g: 0.99, f: 63 }); b.pop(); }
  // срез: в классике и сверху холм над туннелем не рисуется, пока герой внутри; под травой лежит плита «среза» и стенки по краям —
  // иначе было бы видно пустоту внутри холма. Обычно их закрывает сам холм
  { const p0 = at(a0, 0), p1 = at(a1, 0), box = TUN.cut = { x0: Math.min(p0[0], p1[0]) - 1, x1: Math.max(p0[0], p1[0]) + 1, z0: Math.min(p0[2], p1[2]) - W - 8, z1: Math.max(p0[2], p1[2]) + W + 24, y: at((a0 + a1) / 2, 0)[1] + 3 };
    const ys = box.y - 0.05, low = (x, z) => Math.min(ys, gridY(H, x, z) - 0.06), top = shade(ROCK2, 0.62), side = shade(ROCK2, 0.8), cl = (x, z) => [Math.max(box.x0, Math.min(box.x1, x)), Math.max(box.z0, Math.min(box.z1, z))];
    for (let k = 0; k < N; k++) { const a = a0 + (a1 - a0) * k / N, c = a0 + (a1 - a0) * (k + 1) / N; for (const s of [-1, 1]) for (let l = W + 1.1; l < 46; l += 3) { const Q = [[a, l], [c, l], [c, l + 3], [a, l + 3]].map(([u, w]) => { const p = at(u, s * w); return cl(p[0], p[2]); }); if (Math.abs(area(Q)) < 0.05 || Q.every(p => gridY(H, p[0], p[1]) < ys)) continue;
      const P = area(Q) < 0 ? Q : Q.slice().reverse(), b = world.at(P[0][0], P[0][1]).main, V = P.map(p => [p[0], low(p[0], p[1]), p[1]]); b.quad(V[0], V[1], V[2], V[3], top, 0, 0); } }
    const edge = (p, q, n) => { const g0 = gridY(H, p[0], p[1]) - 0.06, g1 = gridY(H, q[0], q[1]) - 0.06; if (Math.max(g0, g1) < ys) return; wall(world.at(p[0], p[1]).main, p, q, Math.min(ys, g0), Math.min(ys, g1), g0, g1, n, side); };
    for (let x = box.x0; x < box.x1; x += 3) edge([x, box.z0 - 0.04], [Math.min(box.x1, x + 3), box.z0 - 0.04], [0, 1]);
    for (let z = box.z0; z < box.z1; z += 3) { edge([box.x0 - 0.04, z], [box.x0 - 0.04, Math.min(box.z1, z + 3)], [1, 0]); edge([box.x1 + 0.04, z], [box.x1 + 0.04, Math.min(box.z1, z + 3)], [-1, 0]); } }
}

// ---------- разметка ----------
function marks(world, e) {
  const Y = 0.02, a = nodes[e.a], bn = nodes[e.b], oa = armOffsets(a, e), ob = armOffsets(bn, e), L = e.len, pp = {}, O = NORTH.over, T = NORTH.tun, own = e === O.e || (T && e === T.e);
  const P = (s, l) => { const p = edgePoint(e, e.a, s, pp); return [p.x - p.dz * l, p.z + p.dx * l]; };
  const strp = (s0, s1, l0, l1, col) => { const k = Math.max(1, Math.ceil((s1 - s0) / 2)); for (let i = 0; i < k; i++) { const u0 = s0 + (s1 - s0) * i / k, u1 = s0 + (s1 - s0) * (i + 1) / k, m = P((u0 + u1) / 2, (l0 + l1) / 2), hy = own ? (p) => { const q = levelY(p[0], p[1], 99); return q; } : null; strip(world.at(m[0], m[1]).main, P(u0, l0), P(u1, l0), P(u1, l1), P(u0, l1), Y, col, hy); } };
  const room = oa.room !== undefined ? oa.room : L - oa.cross - ob.cross >= 6, sA = (room ? oa.stop : oa.box + 1.5) + 0.5, sB = L - (room ? ob.stop : ob.box + 1.5) - 0.5; if (sB - sA < 3) return;
  if (e.type !== 'lane') { strp(sA, sB, 0.1, 0.24, C.lineY); strp(sA, sB, -0.24, -0.1, C.lineY); }
  if (e.lanes === 2) for (let s = sA + 1.2; s < sB - 2.6; s += 6.4) for (const d of [1, -1]) { const l = d * ((e.med || 0) + e.lw); strp(s, s + 2.6, l - 0.07, l + 0.07, C.lineW); }
  if (e.type === 'fwy') for (const d of [1, -1]) strp(sA, sB, d * (e.hw - 0.35) - 0.08, d * (e.hw - 0.35) + 0.08, C.lineW);
  if (e.type !== 'fwy') { strp(sA - 0.55, sA - 0.1, -e.hw + 0.3, -0.35, C.lineW); strp(sB + 0.1, sB + 0.55, 0.35, e.hw - 0.3, C.lineW); }
  if (room && e.type !== 'fwy') for (const s of [oa.cross, L - ob.cross]) for (let l = -e.hw + 0.45; l < e.hw - 0.9; l += 1.15) strp(s - 1.55, s + 1.55, l, l + 0.6, C.lineW);
}

// ---------- дома под любым углом ----------
const TB = ['road', 'hwy', 'tile', 'pave', 'grain', 'grass', 'roof', 'wood', 'sign', 'decal', 'neon', 'nglow', 'halo', 'wet'];
export function rotated(world, o, ang, y, fn) { // своя система: начало — o на высоте y, +z — к улице
  const M = new THREE.Matrix4().makeRotationY(ang).setPosition(o[0], y, o[1]), e = M.elements, armed = [], proxy = Object.create(world);
  proxy.at = (x, z) => { const ch = world.at(e[0] * x + e[8] * z + e[12], e[2] * x + e[10] * z + e[14]); if (!ch._xf) { ch._xf = true; ch.main.push(M); ch.fine.push(M); ch.room.push(M); for (const k of TB) if (ch[k]) { ch[k].base = M; ch[k].m = M; } armed.push(ch); } return ch; };
  XF.m = M; WXF.m = M; try { fn(proxy, M); } finally { for (const ch of armed) { ch.main.pop(); ch.fine.pop(); ch.room.pop(); for (const k of TB) if (ch[k]) { ch[k].base = null; ch[k].m = null; } ch._xf = false; } XF.m = null; WXF.m = null; }
}
export function overlap(P, Q) { for (const S of [P, Q]) for (let i = 0; i < S.length; i++) { const a = S[i], b = S[(i + 1) % S.length], ax = -(b[1] - a[1]), az = b[0] - a[0]; let p0 = Infinity, p1 = -Infinity, q0 = Infinity, q1 = -Infinity; for (const p of P) { const v = p[0] * ax + p[1] * az; p0 = Math.min(p0, v); p1 = Math.max(p1, v); } for (const q of Q) { const v = q[0] * ax + q[1] * az; q0 = Math.min(q0, v); q1 = Math.max(q1, v); } if (p1 <= q0 + 1e-3 || q1 <= p0 + 1e-3) return false; } return true; }
// прямоугольник у линии A→B (участок слева, обход против часовой), отступ ins, глубина до d
function fit(lot, taken, A, B, d, dMin = 6, ins = 0.35) {
  const t = norm(B[0] - A[0], B[1] - A[1]), out = [t[1], -t[0]], A1 = [A[0] - out[0] * ins, A[1] - out[1] * ins], B1 = [B[0] - out[0] * ins, B[1] - out[1] * ins];
  for (let dd = d; dd >= dMin; dd -= 1.5) { const Q = [A1, B1, [B1[0] - out[0] * dd, B1[1] - out[1] * dd], [A1[0] - out[0] * dd, A1[1] - out[1] * dd]], mids = Q.map((p, i) => { const q = Q[(i + 1) % 4]; return [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]; }); if (![...Q, ...mids].every(p => inPoly(lot, p[0], p[1])) || taken.some(T => overlap(T, Q))) continue; return { Q, A1, B1, t, out, d: dd, w: Math.hypot(B[0] - A[0], B[1] - A[1]), ang: Math.atan2(t[1], -t[0]) }; }
  return null;
}
// земля под домом: у фасада и самая низкая; фундамент закрывает перепад
function stand(f) { const Y = [...f.Q, cen(f.Q)].map(p => terrainY(p[0], p[1])), fr = Math.max(terrainY(f.A1[0], f.A1[1]), terrainY(f.B1[0], f.B1[1]), terrainY((f.A1[0] + f.B1[0]) / 2, (f.A1[1] + f.B1[1]) / 2)), lo = Math.min(...Y), hi = Math.max(...Y); return { y: Math.max(fr, hi - 2.6), lo, d: hi - lo, buried: hi - fr }; }
function plinth(W, f, S, col = 0xe7cdbb) { if (S.y - S.lo > 0.12) W.at(f.w / 2, -f.d / 2).main.box2(-0.15, S.lo - S.y - 0.5, -f.d - 0.15, f.w + 0.15, CURB + 0.02, 0.12, col, { f: 55 }); }
function house(world, f, o) { const S = stand(f); if (S.d > 5.2) return false; rotated(world, f.B1, f.ang, S.y, W => { plinth(W, f, S); building(W, 0, -f.d, f.w, 0, o); }); NSTAT.houses++; return true; }
// дом-модель (Tripo) под углом: фасадом к улице, середина по ширине места
function modelHouse(world, id, f) {
  const m = MODELS[id]; if (!m) return false; const S = stand(f); if (S.d > 4.6) return false;
  rotated(world, f.B1, f.ang, S.y, (W, M) => { plinth(W, f, S); const lx = f.w / 2 - (m.wall[0] + m.wall[2]) / 2, lz = -0.4 - m.wall[3] - (f.set || 0), p = new THREE.Vector3(lx, 0, lz).applyMatrix4(M), to = (a, b) => [lx + a, lz + b];
    { const a = to(m.wall[0], m.wall[1]), b = to(m.wall[2], m.wall[3]); addRect(a[0], a[1], b[0], b[1], 'b'); } for (const r of m.rects || []) { const a = to(r[0], r[1]), b = to(r[2], r[3]); addRect(a[0], a[1], b[0], b[1], 'b'); } for (const q of m.posts || []) { const a = to(q[0], q[1]); addCircle(a[0], a[1], q[2] || 0.2, 'post'); }
    world.sites.push({ id, meta: m, x: p.x, z: p.z, y: S.y, q: 0, ry: f.ang, spin: 0, to: (a, b) => { const v = new THREE.Vector3(...[to(a, b)[0], 0, to(a, b)[1]]).applyMatrix4(M); return [v.x, v.z]; }, rect: [m.wall[0], m.wall[1], m.wall[2], m.wall[3]], light: () => null, mesh: null, ph: null }); });
  NSTAT.models++; NSTAT.houses++; return true;
}
const pick = (R, A) => A[R.int(0, A.length - 1)];
// заведения Северного берега: роль получает ближайший к точке at дом
export const ROLES = [
  { id: 'riff', kind: 'rob', tier: 2, name: 'Гитары «Риф»', sign: 'ГИТАРЫ', at: [96, -446] },
  { id: 'luna', kind: 'rob', tier: 1, name: 'Кафе «Луна»', sign: 'КАФЕ', at: [316, -456] },
  { id: 'obscura', kind: 'rob', tier: 3, name: 'Галерея «Обскура»', sign: 'ГАЛЕРЕЯ', at: [214, -412] },
  { id: 'spray3', kind: 'spray', name: 'Покраска «Мираж»', sign: 'ПОКРАСКА', at: [270, -450] },
  { id: 'guns2', kind: 'gun', name: 'Оружейная «Гребень»', sign: 'ОРУЖИЕ', at: [204, -690] },
  { id: 'cloth2', kind: 'cloth', name: 'Бутик «Закат»', sign: 'БУТИК', at: [140, -412] },
];
const VILLAS = ['hs-coral', 'hs-white', 'hs-blue', 'hs-yellow', 'hs-mint', 'hs-pink', 'lm-villa'];
function lots(world, taken, R) {
  let vi = 0; const jobs = [];
  for (const b of NORTH.blocks) {
    const k = blockKind(b); if (!b.lot || k === 'wild' || k === 'green') continue; const P = b.lot.concat(b.lot, [b.lot[0]]), Cu = cumOf(P), L = Cu[b.lot.length]; let s = R.range(0, 4), n = 0;
    while (s < L - 6) {
      const w = k === 'town' ? R.range(11, 18) : k === 'hill' ? R.range(9, 14) : R.range(21, 27), A = atS(P, Cu, s), B = atS(P, Cu, s + w); if (s + w > L + 2) break;
      let dev = 0; const t = norm(B[0] - A[0], B[1] - A[1]); for (let q = 1; q < 4; q++) { const p = atS(P, Cu, s + w * q / 4); dev = Math.max(dev, Math.abs((p[0] - A[0]) * -t[1] + (p[1] - A[1]) * t[0])); } if (dev > (k === 'villa' ? 1.8 : 1)) { s += 2.5; continue; }
      if (k === 'villa') { const f = fit(b.lot, taken, A, B, 24, 17, 1.2); if (!f) { s += 4; continue; } f.set = 3.4; const id = VILLAS[vi++ % VILLAS.length], m = MODELS[id]; if (m && m.wall[2] - m.wall[0] < f.w - 1 && m.wall[3] - m.wall[1] + 4 < f.d ? modelHouse(world, id, f) : house(world, { ...f }, { seed: R.int(1, 1e6), style: pick(R, STYLES), floors: 2, shopS: false, shopE: false, facE: false, roof: 'hip' })) { taken.push(f.Q); NORTH.foot.push(f.Q); villaYard(world, f, R); n++; } s += w + R.range(2, 6); continue; }
      const f = fit(b.lot, taken, A, B, k === 'town' ? R.range(10, 15) : R.range(11, 14), 6.5); if (!f) { s += 2.5; continue; }
      const shop = k === 'town' ? R() < 0.72 : R() < 0.18;
      const o = { seed: R.int(1, 1e6), style: pick(R, STYLES), floors: k === 'town' ? R.pick([2, 2, 3, 3, 2, 4]) : R.pick([2, 2, 3]), shopS: shop, shopE: false, facE: false, roof: k === 'hill' ? (R() < 0.7 ? 'hip' : 'flat') : R() < 0.25 ? 'hip' : 'flat', fin: k === 'town' && R() < 0.35, sign: shop ? pick(R, SHOPS) : undefined, round: k === 'town' && R() < 0.2 ? 2.4 : 0 };
      if (stand(f).d <= 5.2) { jobs.push({ f, o }); taken.push(f.Q); NORTH.foot.push(f.Q); n++; }
      s += w + (R() < 0.5 ? 0.06 : R.range(1.2, k === 'hill' ? 2.4 : 3.6));
    }
    b.houses = n;
  }
  for (const r of ROLES) {
    let best = null, bd = 60; for (const j of jobs) { const f = j.f, d = Math.hypot((f.A1[0] + f.B1[0]) / 2 - r.at[0], (f.A1[1] + f.B1[1]) / 2 - r.at[1]); if (!j.role && f.w >= 10 && stand(f).d < 2 && d < bd) { bd = d; best = j; } } if (!best) continue;
    const f = best.f; best.role = r.id; Object.assign(best.o, { shopS: true, sign: r.sign, round: 0, floors: 2 }); // вход — посередине фасада
    PLACES.push({ id: r.id, kind: r.kind, tier: r.tier, name: r.name, x: (f.A1[0] + f.B1[0]) / 2 + f.out[0] * 2.4, z: (f.A1[1] + f.B1[1]) / 2 + f.out[1] * 2.4, nx: f.out[0], nz: f.out[1], north: true });
  }
  for (const j of jobs) house(world, j.f, j.o);
  PLACES.push({ id: 'dome', kind: 'spot', name: 'Обсерватория', x: DOME.x, z: DOME.z + 9.4, nx: 0, nz: 1, north: true });
  garlands(world, R);
}
const DRIVES = []; // места для машин у вилл
// участок виллы: газон уже есть; дорожка, живая изгородь, иногда бассейн
function villaYard(world, f, R) {
  const S = stand(f); rotated(world, f.B1, f.ang, S.y, W => { const b = W.at(f.w / 2, -2).main, y = CURB + 0.05; b.box2(f.w / 2 - 0.9, y - 0.05, -3.4, f.w / 2 + 0.9, y, 0.9, C.plaza, { f: 55 });
    b.box2(0.5, y - 0.05, -7.4, 3.9, y, 0.9, 0xe9d2c0, { f: 55 }); DRIVES.push({ f, x: 2.2, z: -3.4 }); // въезд сбоку от дома
    for (let x = 4.6; x < f.w - 0.5; x += 1.5) { if (Math.abs(x - f.w / 2) < 1.6) continue; const wx = f.B1[0], wz = f.B1[1]; void wx; void wz; b.stamp(PROTO.bush[R.int(0, 3)], x, CURB, -0.7, R() * 6, R.range(0.7, 1)); }
    for (const x of [f.w - 2]) if (R() < 0.8) { b.stamp(pick(R, R() < 0.5 ? PROTO.palms : PROTO.palmSmall), x, CURB - 0.1, -2.2, R() * 6, R.range(0.85, 1.05)); addCircle(x, -2.2, 0.35, 'palm'); } });
}
// гирлянды ламп поперёк переулков
export const BULBS = { n: 0 };
function garlands(world, R) {
  for (const e of edges) if (e.type === 'lane') for (let s = 9; s < e.len - 8; s += 9) { const p = edgePoint(e, e.a, s, {}), w = e.hw + SW - 0.3, y = p.y + 5.2, a = [p.x - p.dz * w, p.z + p.dx * w], c = [p.x + p.dz * w, p.z - p.dx * w], b = world.at(p.x, p.z).main, pts = [], col = [0xffd27a, 0xff7ab0, 0x7adfd0, 0xffa860];
    for (let k = 0; k <= 10; k++) { const t = k / 10; pts.push([a[0] + (c[0] - a[0]) * t, y - Math.sin(Math.PI * t) * 0.8, a[1] + (c[1] - a[1]) * t]); } b.tube(pts, 0.02, 3, 0x3a2a36); for (let k = 1; k < 10; k++) { b.ball(pts[k][0], pts[k][1] - 0.12, pts[k][2], 0.1, 0.12, 0.1, col[(k + Math.round(s)) % 4], { ws: 6, hs: 4, g: 0.99 }); BULBS.n++; } pool(null, p.x, p.z, 7, 0xffc080, CURB); void R; }
}

// ---------- знаковые места ----------
export const LETTERS = { text: 'NEON BAY', x: -214, z: -671 };
const FONT = { N: ['1...1', '11..1', '1.1.1', '1..11', '1...1'], E: ['11111', '1....', '1111.', '1....', '11111'], O: ['.111.', '1...1', '1...1', '1...1', '.111.'], B: ['1111.', '1...1', '1111.', '1...1', '1111.'], A: ['.111.', '1...1', '11111', '1...1', '1...1'], Y: ['1...1', '.1.1.', '..1..', '..1..', '..1..'] };
export const DOME = { x: FLAT.x, z: FLAT.z, r: 6.4 };
export const MAST = { x: -40, z: -606, h: 34 };
function placesNorth(world, taken) {
  // буквы на холме
  let x = LETTERS.x - 39; for (const ch of LETTERS.text) { if (ch === ' ') { x += 6; continue; } const y = Math.min(terrainY(x + 1, LETTERS.z), terrainY(x + 7, LETTERS.z)) + 1.3, b = world.at(x + 4, LETTERS.z).main, F = FONT[ch], c = 1.62;
    F.forEach((row, r) => [...row].forEach((q, k) => { if (q !== '1') return; const px = x + k * c + c / 2, py = y + (4 - r) * c; b.box(px, py, LETTERS.z, c + 0.02, c + 0.02, 0.5, 0xfffaf2, { f: 63 }); b.box(px, py + c / 2 - 0.1, LETTERS.z + 0.32, 0.2, 0.2, 0.14, 0xff5fa8, { g: 0.99, f: 63 }); }));
    for (const px of [x + 0.8, x + 7.3]) { const g = terrainY(px, LETTERS.z - 1.4); b.tube([[px, g - 0.4, LETTERS.z - 1.6], [px, y + 5.5, LETTERS.z - 0.2]], 0.12, 5, 0x8d7f86); b.box(px, terrainY(px, LETTERS.z) - 0.4, LETTERS.z, 0.22, y - terrainY(px, LETTERS.z) + 0.5, 0.3, 0x8d7f86); } x += 10.2; }
  addSeg(LETTERS.x - 40, LETTERS.z, LETTERS.x + 40, LETTERS.z, 0.6, 'wall'); taken.push([[LETTERS.x - 42, LETTERS.z - 5], [LETTERS.x + 42, LETTERS.z - 5], [LETTERS.x + 42, LETTERS.z + 6], [LETTERS.x - 42, LETTERS.z + 6]]);
  { // обсерватория
    const { x: cx, z: cz, r } = DOME, y = terrainY(cx, cz) + CURB - 0.22, b = world.at(cx, cz).main, wht = 0xfff6ea; b.cyl(cx, y - 2.5, cz, 13.5, 13, 2.75, 40, 0xe9d2c2); b.disc(cx, y + 0.26, cz, 13, 40, C.plaza); b.cyl(cx, y + 0.2, cz, r, r, 5.4, 36, wht); b.cyl(cx, y + 5.6, cz, r + 0.6, r + 0.6, 0.5, 36, 0xffc7a2); b.ball(cx, y + 6.1, cz, r, r * 0.95, r, 0x9fd9d2, { ws: 28, hs: 12, hemi: true }); b.at(cx, y + 6.1, cz, 0.4); b.box(0, r * 0.42, r * 0.66, 1.6, r * 0.62, 1.2, 0x3a2a36, { f: 63 }); b.at(0, r * 0.62, r * 0.6, 0); b.pop(); b.pop();
    for (let k = 0; k < 12; k++) { const a = k / 12 * Math.PI * 2, px = cx + Math.cos(a) * (r + 0.05), pz = cz + Math.sin(a) * (r + 0.05); b.at(px, y + 0.2, pz, Math.PI / 2 - a); if (k === 3) { b.box(0, 0, 0.05, 2.2, 3, 0.14, 0x3f8f86); b.box(0, 3.1, 0.08, 2.6, 0.2, 0.3, 0xff5fa8, { g: 0.99 }); } else b.box(0, 1.2, 0.02, 0.9, 2.8, 0.1, k % 2 ? 0xffd58a : 0x2f6f7c, { g: k % 2 ? 0.15 : 0 }); b.pop(); }
    for (const [dx, dz, s] of [[-r - 3.2, 1, 1], [r + 3, -1.5, 0.8]]) { b.cyl(cx + dx, y + 0.2, cz + dz, 2.1 * s, 2.1 * s, 2.6 * s, 20, wht); b.ball(cx + dx, y + 0.2 + 2.6 * s, cz + dz, 2.1 * s, 1.9 * s, 2.1 * s, 0x9fd9d2, { ws: 16, hs: 7, hemi: true }); addCircle(cx + dx, cz + dz, 2.3 * s, 'b'); }
    addCircle(cx, cz, r + 0.3, 'b'); const Q = []; for (let k = 0; k <= 26; k++) { const a = -2.6 + k / 26 * 5.2 + Math.PI / 2 + Math.PI; Q.push([cx + Math.cos(a) * 12.6, cz + Math.sin(a) * 12.6]); } terrRail(world, Q, y + 0.26); taken.push([[cx - 15, cz - 15], [cx + 15, cz - 15], [cx + 15, cz + 15], [cx - 15, cz + 15]]); for (let k = 0; k < 4; k++) { const a = k / 4 * Math.PI * 2 + 0.6, px = cx + Math.cos(a) * 11, pz = cz + Math.sin(a) * 11; lampAt(world, px, pz, -Math.cos(a), -Math.sin(a), { y: y + 0.26 }); }
  }
  { // радиомачта на хребте
    const { x: mx, z: mz, h } = MAST, y = terrainY(mx, mz), b = world.at(mx, mz).main; b.box(mx, y - 1, mz, 4.4, 1.6, 4.4, 0xe9d2c2); for (let k = 0; k < 8; k++) { const t0 = k / 8, t1 = (k + 1) / 8, w0 = 1.5 * (1 - t0 * 0.8), w1 = 1.5 * (1 - t1 * 0.8), col = k % 2 ? 0xfff6ea : 0xe8483f; for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) b.tube([[mx + sx * w0, y + 0.6 + h * t0, mz + sz * w0], [mx + sx * w1, y + 0.6 + h * t1, mz + sz * w1]], 0.11, 5, col); for (const [ax, az, bx, bz] of [[1, 1, 1, -1], [1, -1, -1, -1], [-1, -1, -1, 1], [-1, 1, 1, 1]]) b.tube([[mx + ax * w0, y + 0.6 + h * t0, mz + az * w0], [mx + bx * w1, y + 0.6 + h * t1, mz + bz * w1]], 0.06, 4, col); }
    b.ball(mx, y + h + 1, mz, 0.35, 0.4, 0.35, 0xff3a3a, { g: 0.99 }); for (const k of [0.6, 0.78]) b.ball(mx + 1, y + h * k, mz, 0.75, 0.75, 0.3, 0xfff6ea); addRect(mx - 2.2, mz - 2.2, mx + 2.2, mz + 2.2, 'tower'); taken.push([[mx - 6, mz - 6], [mx + 6, mz - 6], [mx + 6, mz + 6], [mx - 6, mz + 6]]);
  }
  taken.push(...tunnelTaken());
}
function tunnelTaken() { const T = NORTH.tun, out = []; for (let s = T.s0 - 14; s < T.s1 + 14; s += 8) { const p = edgePoint(T.e, T.e.a, s, {}); if (s < T.s0 + 6 || s > T.s1 - 6) out.push([[p.x - 5, p.z - 15], [p.x + 5, p.z - 15], [p.x + 5, p.z + 15], [p.x - 5, p.z + 15]]); } return out; }
function terrRail(world, P, y) { const col = 0xfffaf0; for (let i = 0; i < P.length - 1; i++) { const a = P[i], c = P[i + 1], l = Math.hypot(c[0] - a[0], c[1] - a[1]), b = world.at(a[0], a[1]).main; b.at((a[0] + c[0]) / 2, y, (a[1] + c[1]) / 2, Math.atan2(-(c[1] - a[1]), c[0] - a[0])); b.box(0, 0.9, 0, l + 0.05, 0.12, 0.2, col); b.box(-l / 2, 0, 0, 0.18, 1.05, 0.18, col); for (let k = 1; k < 4; k++) b.box(-l / 2 + k * l / 4, 0, 0, 0.08, 0.9, 0.08, col, { f: 51 }); b.pop(); addSeg(a[0], a[1], c[0], c[1], 0.18, 'rail'); } }

// ---------- лес, скалы, кактусы ----------
export const TREES = {};
function treeProtos() {
  const mk = (f) => { const b = new Batch(); f(b); return b; }, tr = 0x8a5f48;
  TREES.cyp = [1, 2, 3].map(k => mk(b => { const R = rng(610 + k), h = 6 + k * 1.3; b.cyl(0, 0, 0, 0.2, 0.16, 0.9, 6, tr); for (let i = 0; i < 6; i++) { const t = i / 5, r = 0.95 * Math.sin(Math.PI * (0.18 + 0.78 * (1 - t))) + 0.12; b.ball(R.range(-0.05, 0.05), 0.8 + h * t * 0.86, R.range(-0.05, 0.05), r, h * 0.15, r, i % 2 ? 0x3f8a48 : 0x357a3d, { ws: 8, hs: 5, s: 0.02 + t * 0.05 }); } }));
  TREES.pine = [1, 2, 3].map(k => mk(b => { const R = rng(710 + k), h = 5 + k * 0.9, lx = R.range(-0.6, 0.6); b.tube([[0, 0, 0], [lx * 0.5, h * 0.5, 0], [lx, h, 0.1]], 0.2, 6, tr); for (let i = 0; i < 6; i++) { const a = i / 6 * 6.28 + R(), d = i ? R.range(1.1, 1.9) : 0; b.tube([[lx * 0.8, h * 0.78, 0], [lx + Math.cos(a) * d * 0.8, h * 0.96, Math.sin(a) * d * 0.8]], 0.07, 4, tr); leafBall(b, lx + Math.cos(a) * d, h + R.range(-0.1, 0.5), Math.sin(a) * d, 1.3, 0.58, 1.3, 240, R, { len: 0.42, hang: 0.5, ck: 0.48, core: 0x3a7a40, pal: [0x4f9a4a, 0x68b050, 0x5fa84c, 0x8cc458, 0x3f8a44] }); } }));
  TREES.oak = [1, 2].map(k => mk(b => { const R = rng(810 + k), h = 2.6 + k * 0.5; b.tube([[0, 0, 0], [0.15, h * 0.6, 0.1], [0, h, 0]], 0.26, 7, tr); for (let i = 0; i < 5; i++) { const a = i / 5 * 6.28, d = i ? 1.2 : 0; leafBall(b, Math.cos(a) * d, h + 0.7 + (i ? R.range(-0.4, 0.3) : 0.7), Math.sin(a) * d, 1.3, 1.05, 1.3, 360, R, { len: 0.42, hang: 0.5, ck: 0.48, core: k === 1 ? 0x3f8242 : 0xc84a86, pal: k === 1 ? [0x72c257, 0x4fa64a, 0x8fcf5f, 0x5fb450] : [0xff7ac0, 0xff5fae, 0xff9ad0, 0xe8408c, 0x6fae58] }); if (i) b.tube([[0.05, h * 0.75, 0.03], [Math.cos(a) * d * 0.6, h + 0.15, Math.sin(a) * d * 0.6], [Math.cos(a) * d * 0.95, h + 0.5, Math.sin(a) * d * 0.95]], t => 0.13 * (1 - 0.5 * t), 5, tr); } }));
  TREES.cactus = [1, 2].map(k => mk(b => { const h = 2.6 + k * 0.6, c1 = 0x5fa86a; b.cyl(0, 0, 0, 0.3, 0.28, h, 10, c1); b.ball(0, h, 0, 0.28, 0.26, 0.28, c1, { ws: 9, hs: 5, hemi: true }); for (const s of k === 1 ? [1] : [1, -1]) { b.tube([[s * 0.2, h * 0.42, 0], [s * 0.85, h * 0.45, 0], [s * 0.95, h * 0.62, 0], [s * 0.95, h * 0.82, 0]], 0.17, 7, c1); b.ball(s * 0.95, h * 0.84, 0, 0.17, 0.17, 0.17, 0xff7ac0, { ws: 6, hs: 4 }); } }));
  TREES.rock = [1, 2, 3, 4].map(k => mk(b => { const R = rng(910 + k), n = 7, P = []; for (let r = 0; r < 3; r++) for (let i = 0; i < n; i++) { const a = i / n * 6.28, d = [1, 0.86, 0.4][r] * R.range(0.8, 1.2); P.push([Math.cos(a) * d, [0, 0.5, 0.95][r] * R.range(0.8, 1.2) - (r ? 0 : 0.3), Math.sin(a) * d]); } const top = [0, 1.05, 0]; for (let r = 0; r < 2; r++) for (let i = 0; i < n; i++) { const j = (i + 1) % n, a = P[r * n + i], c = P[r * n + j], d = P[(r + 1) * n + j], e = P[(r + 1) * n + i], col = shade(k % 2 ? ROCK : ROCK2, R.range(0.9, 1.14)); b.tri(a, e, d, col, 0, 0); b.tri(a, d, c, col, 0, 0); } for (let i = 0; i < n; i++) b.tri(P[2 * n + i], top, P[2 * n + (i + 1) % n], shade(ROCK, 1.12), 0, 0); }));
}
// простые деревья для дали: те же размеры и цвета
function treeLow() {
  TREES.low = {
    cyp: [1, 2, 3].map(k => { const h = 6 + k * 1.3; return crownLow([[0, h * 0.3, 0, 0.95, h * 0.26], [0, h * 0.62, 0, 0.72, h * 0.3]], [0x3a8042, 0x357a3d], 0.9); }),
    pine: [1, 2, 3].map(k => { const R = rng(710 + k), h = 5 + k * 0.9, lx = R.range(-0.6, 0.6); return crownLow([[lx, h + 0.2, 0, 1.6, 0.8], [lx + 1.3, h + 0.1, 0.8, 1.3, 0.6], [lx - 1.2, h + 0.15, 0.7, 1.3, 0.6], [lx, h, -1.4, 1.35, 0.6]], [0x58a24c, 0x74b454], h, lx); }),
    oak: [1, 2].map(k => { const h = 2.6 + k * 0.5; return crownLow([[0, h + 1.3, 0, 1.5, 1.2], [1.1, h + 0.6, 0.5, 1.3, 1], [-1, h + 0.6, 0.7, 1.3, 1], [0.1, h + 0.5, -1.2, 1.3, 1]], k === 1 ? [0x62b04f, 0x86c65a] : [0xf0559f, 0xff86bf], h, 0, { r: 0.26 }); }),
  };
}
let GR = null; const PLOW = [], TREE_O = { near: 60 }; // подробные кроны (этап 28) — до 60 м
// дерево или пальма — копией (grove.js); кактусы, кусты и скалы лёгкие — их запекаем в квартал
function plant(world, kind, i, x, y, z, ry, sc) { if (kind === 'palm') { if (!PLOW[i]) PLOW[i] = palmLow(PROTO.palms[i], 40 + i); GR.put('palm' + i, PROTO.palms[i], PLOW[i], x, y, z, ry, sc); } else GR.put(kind + i, TREES[kind][i], TREES.low[kind][i], x, y, z, ry, sc, kind === 'cyp' ? undefined : TREE_O); }
const okSpot = (x, z, r) => { for (const [dx, dz] of [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]]) if (surface(x + dx, z + dz) !== 'block') return false; return true; };
function wild(world, taken, R) {
  treeProtos(); treeLow(); const KN = new Map([[TREES.cyp, 'cyp'], [TREES.pine, 'pine'], [TREES.oak, 'oak'], [PROTO.palms, 'palm']]);
  const put = (A, x, z, sc, y = terrainY(x, z)) => { const i = R.int(0, A.length - 1), k = KN.get(A), ry = R() * 6.28; if (k) plant(world, k, i, x, y + CURB - 0.1, z, ry, sc); else world.at(x, z).main.stamp(A[i], x, y + CURB - 0.1, z, ry, sc); }, pts = [], free = (x, z, d) => { for (const p of pts) if (Math.abs(p[0] - x) < d && Math.abs(p[1] - z) < d && Math.hypot(p[0] - x, p[1] - z) < d) return false; const q = [[x - 1, z - 1], [x + 1, z - 1], [x + 1, z + 1], [x - 1, z + 1]]; return !taken.some(T => Math.abs(T[0][0] - x) < 60 && Math.abs(T[0][1] - z) < 60 && overlap(T, q)); };
  for (const b of NORTH.blocks) {
    const k = blockKind(b); if (!b.lot) continue; const [x0, z0, x1, z1] = b.bb, A = Math.abs(area(b.lot)), n = Math.round(A * (k === 'wild' ? 0.0088 : k === 'green' ? 0.008 : k === 'villa' ? 0.0045 : 0.0035));
    for (let t = 0, c = 0; t < n * 7 && c < n; t++) {
      const x = R.range(x0, x1), z = R.range(z0, z1); if (!inPoly(b.lot, x, z) || !okSpot(x, z, 1.4)) continue; const s = steep(x, z), u = R(), tn = inTun(x, z, 8); if (tn && terrainY(x, z) < tn.y + TUNNEL.h + 3) continue;
      const rock = k === 'wild' && (s > 0.75 ? u < 0.85 : s > 0.4 ? u < 0.4 : u < 0.1); if (!free(x, z, rock ? 3.4 : k === 'wild' ? 4.2 : 4.6)) continue; pts.push([x, z]); c++;
      if (rock) { const sc = R.range(0.8, s > 0.6 ? 3 : 1.9); put(TREES.rock, x, z, sc, terrainY(x, z) - sc * 0.22); addCircle(x, z, sc * 0.85, 'rock'); NSTAT.rocks++; continue; }
      if (k === 'wild' || k === 'green') { const dry = x > -160 && z > -548; const P = dry ? (u < 0.34 ? TREES.cactus : u < 0.6 ? TREES.pine : u < 0.75 ? PROTO.bush : TREES.oak) : u < 0.34 ? TREES.cyp : u < 0.66 ? TREES.pine : u < 0.8 ? TREES.oak : PROTO.bush; put(P, x, z, R.range(0.85, 1.3)); if (P !== PROTO.bush) addCircle(x, z, 0.32, 'tree'); NSTAT.trees++; continue; }
      const P = k === 'villa' ? (u < 0.4 ? TREES.cactus : u < 0.7 ? PROTO.palms : TREES.oak) : k === 'hill' ? (u < 0.5 ? TREES.cyp : TREES.oak) : u < 0.7 ? PROTO.palms : TREES.oak; put(P, x, z, R.range(0.85, 1.15)); addCircle(x, z, 0.35, P === PROTO.palms ? 'palm' : 'tree'); NSTAT.trees++;
    }
  }
}

// ---------- фонари, пальмы, скамейки ----------
function furniture(world, R) {
  const pp = {}, gapy = (x, z) => onBr([x, z], BW + 2.5);
  for (const e of edges) {
    if (!e.gen) continue; const a = nodes[e.a], bn = nodes[e.b], oa = armOffsets(a, e), ob = armOffsets(bn, e), s0 = oa.stop + 2.2, s1 = e.len - ob.stop - 2.2; if (s1 - s0 < 4) continue;
    const wild = e.name.includes('ерпантин') || e.name.includes('Ридж') || e.name.includes('съезд'), fwy = e.type === 'fwy', lane = e.type === 'lane';
    for (const side of [-1, 1]) { const every = fwy ? 15 : wild ? 14 : 8, n = Math.max(1, Math.round((s1 - s0) / every)), step = (s1 - s0) / n; let k = side > 0 ? 0 : 2;
      for (let i = 0; i <= n; i++, k++) { const s = s0 + i * step, p = edgePoint(e, e.a, s, pp), off = side * (e.hw + 1.0), x = p.x - p.dz * off, z = p.z + p.dx * off, vx = side * p.dz, vz = -side * p.dx; if (tunnelAt(x, z, 8) || overAt(x, z, 6) || surface(x, z) !== 'walk' || gapy(x, z)) continue; if (e === NORTH.under.e && Math.abs(s - NORTH.under.s) < 16) continue;
        const y = terrainY(x, z) + CURB, m = k % 4, b = world.at(x, z).main;
        if (fwy || wild || lane ? (k + (side > 0 ? 0 : 1)) % 2 === 0 : m === 1) { lampAt(world, x, z, vx, vz, { y }); NSTAT.lamps++; continue; }
        if (fwy || wild || lane) continue;
        if (m === 0 || m === 2) { b.box(x, y - 0.25, z, 1.5, 0.35, 1.5, C.curb, { f: 55 }); b.box(x, y + 0.1, z, 1.2, 0.02, 1.2, 0x6f8f4a, { f: 4 }); plant(world, 'palm', R.int(0, PROTO.palms.length - 1), x, y + 0.05, z, R() * 6.28, R.range(0.9, 1.12)); addCircle(x, z, 0.4, 'palm'); NSTAT.palms++; continue; }
        const t = R(), ang = Math.atan2(-vx, -vz); if (t < 0.28) { b.stamp(PROTO.bench, x, y, z, ang); addCircle(x, z, 0.7, 'bench'); } else if (t < 0.46) { b.stamp(PROTO.bin, x, y, z, 0); addCircle(x, z, 0.32, 'bin'); } else if (t < 0.6) { b.stamp(PROTO.hydrant, x, y, z, R() * 6); addCircle(x, z, 0.22, 'hyd'); } else if (t < 0.8) { b.stamp(PROTO.plants[R.int(4, 6)], x, y, z, R() * 6, R.range(0.95, 1.25)); addCircle(x, z, 0.5, 'pot'); } } }
  }
  // набережная: скамейки лицом к воде, между ними — пальмы
  const land = NORTH.land, rc = NORTH.ringCurb, Cu = cumOf(land.concat([land[0]])), L = Cu[Cu.length - 1];
  for (let s = 6, q = 0; s < L - 6; s += 15, q++) { const i = Math.max(0, Cu.findIndex(c => c > s) - 1), mix = (t) => [land[i][0] * t + rc[i][0] * (1 - t), land[i][1] * t + rc[i][1] * (1 - t)], o = norm(land[i][0] - rc[i][0], land[i][1] - rc[i][1]);
    if (q % 2) { const m = mix(0.62); if (gapy(...m)) continue; const y = terrainY(...m) + CURB; world.at(...m).main.stamp(PROTO.benchW, m[0], y, m[1], Math.atan2(o[0], o[1])); addCircle(m[0], m[1], 0.7, 'bench'); }
    else { const m = mix(0.34); if (gapy(...m)) continue; const y = terrainY(...m) + CURB, b = world.at(...m).main; b.box(m[0], y - 0.3, m[1], 1.5, 0.4, 1.5, C.curb, { f: 55 }); plant(world, 'palm', R.int(0, 4), m[0], y + 0.05, m[1], R() * 6.28, R.range(0.95, 1.2)); addCircle(m[0], m[1], 0.4, 'palm'); NSTAT.palms++; } }
}
void halo; void natural; void groundY; void RT;
