// Земля: асфальт, тротуары со скруглёнными углами, бордюры, стенки набережных, разметка.
import { groundCells, surface, CURB, WATER_Y, nodes, edges, armOffsets, onBridge, islandAt, MAIN, EAST, VX, HZ, RT, VT, HT, pois, SW, stopAlong } from './map.js';
import { C } from './config.js';
import { shade } from './geom.js';

const RS = 1 / 12, TS = 1 / 8;

// набережная: тротуар за крайними улицами острова
function isProm(x, z) {
  const I = islandAt(x, z); if (!I) return true;
  return x < VX[I.i0] - 3.7 || x > VX[I.i1] + 3.7 || z < HZ[I.j0] - RT[HT[I.j0]].hw || z > HZ[I.j1] + RT[HT[I.j1]].hw;
}

function flat(b, p0, p1, p2, p3, y, col, g = 0) {
  const cr = (p1[1] - p0[1]) * (p2[0] - p0[0]) - (p1[0] - p0[0]) * (p2[1] - p0[1]);
  const P = cr >= 0 ? [p0, p1, p2, p3] : [p3, p2, p1, p0];
  b.qn([P[0][0], y, P[0][1]], [P[1][0], y, P[1][1]], [P[2][0], y, P[2][1]], [P[3][0], y, P[3][1]], 0, 1, 0, col, g, 0);
}
export { flat };

export function buildGround(world) {
  const cells = groundCells();
  for (const c of cells) {
    const ch = world.at(c.cx, c.cz);
    const bridge = onBridge(c.cx, c.cz);
    if (c.t === 'road') ch.road.rect(c.x0, c.z0, c.x1, c.z1, 0, RS, bridge ? C.asphaltDark : C.asphalt);
    else if (c.t === 'walk') {
      const tint = bridge ? C.prom : isProm(c.cx, c.cz) ? C.prom : C.walk;
      if (c.corner) corner(ch, c, tint);
      else { ch.tile.rect(c.x0, c.z0, c.x1, c.z1, CURB, TS, tint); curbs(ch, c); }
    }
    if (c.t !== 'block' && !bridge) quay(ch, c);
  }
  markings(world);
}

function curbs(ch, c) {
  const b = ch.main;
  const sides = [
    [c.x0 - 0.05, c.cz, c.x0, c.z0, c.x0, c.z1, -1, 0],
    [c.x1 + 0.05, c.cz, c.x1, c.z1, c.x1, c.z0, 1, 0],
    [c.cx, c.z0 - 0.05, c.x1, c.z0, c.x0, c.z0, 0, -1],
    [c.cx, c.z1 + 0.05, c.x0, c.z1, c.x1, c.z1, 0, 1],
  ];
  for (const [sx, sz, ax, az, bx, bz, nx, nz] of sides) {
    { const s = surface(sx, sz); if (s !== 'road' && s !== 'yard') continue; }
    // вертикальная грань бордюра
    b.qn([ax, 0, az], [bx, 0, bz], [bx, CURB, bz], [ax, CURB, az], nx, 0, nz, C.curbSide, 0, 0);
    // светлая полоса бордюрного камня сверху
    const w = 0.28;
    flat(b, [ax, az], [bx, bz], [bx - nx * w, bz - nz * w], [ax - nx * w, az - nz * w], CURB + 0.004, C.curb);
  }
}

function corner(ch, c, tint) {
  const k = c.corner, n = 7, r = k.r;
  const arc = [];
  for (let i = 0; i <= n; i++) { const t = Math.PI / 2 * i / n; arc.push([k.cx + k.sx * r * Math.cos(t), k.cz + k.sz * r * Math.sin(t)]); }
  ch.tile.fan([[k.cx, k.cz], ...arc], CURB, TS, tint);
  const Q = [k.cx + k.sx * r, k.cz + k.sz * r];
  ch.road.fan([Q, ...arc], 0, RS, C.asphalt);
  const b = ch.main;
  for (let i = 0; i < n; i++) {
    const p = arc[i], q = arc[i + 1];
    const mx = (p[0] + q[0]) / 2 - k.cx, mz = (p[1] + q[1]) / 2 - k.cz, l = Math.hypot(mx, mz);
    const nx = mx / l, nz = mz / l;
    // грань бордюра: обход выбираем так, чтобы лицевая сторона смотрела на дорогу
    const A = [p[0], 0, p[1]], B = [q[0], 0, q[1]], Cc = [q[0], CURB, q[1]], D = [p[0], CURB, p[1]];
    const ux = B[0] - A[0], uz = B[2] - A[2];
    if (-uz * nx + ux * nz > 0) b.qn(A, B, Cc, D, nx, 0, nz, C.curbSide, 0, 0); else b.qn(B, A, D, Cc, nx, 0, nz, C.curbSide, 0, 0);
    const w = 0.28;
    const pi = [p[0] - (p[0] - k.cx) / r * w, p[1] - (p[1] - k.cz) / r * w], qi = [q[0] - (q[0] - k.cx) / r * w, q[1] - (q[1] - k.cz) / r * w];
    flat(b, p, q, qi, pi, CURB + 0.004, C.curb);
  }
}

function quay(ch, c) {
  const b = ch.main;
  const top = c.t === 'road' ? 0 : CURB;
  const sides = [
    [c.x0 - 0.05, c.cz, c.x0, c.z0, c.x0, c.z1, -1, 0],
    [c.x1 + 0.05, c.cz, c.x1, c.z1, c.x1, c.z0, 1, 0],
    [c.cx, c.z0 - 0.05, c.x1, c.z0, c.x0, c.z0, 0, -1],
    [c.cx, c.z1 + 0.05, c.x0, c.z1, c.x1, c.z1, 0, 1],
  ];
  for (const [sx, sz, ax, az, bx, bz, nx, nz] of sides) {
    if (surface(sx, sz) !== 'water') continue;
    const y0 = WATER_Y - 1.2;
    b.qn([ax, y0, az], [bx, y0, bz], [bx, top - 0.3, bz], [ax, top - 0.3, az], nx, 0, nz, C.quay, 0, 0);
    b.qn([ax, top - 0.3, az], [bx, top - 0.3, bz], [bx, top, bz], [ax, top, az], nx, 0, nz, C.curb, 0, 0);
    // тёмная полоса у воды (мокрый камень)
    b.qn([ax + nx * 0.01, y0, az + nz * 0.01], [bx + nx * 0.01, y0, bz + nz * 0.01], [bx + nx * 0.01, WATER_Y + 0.45, bz + nz * 0.01], [ax + nx * 0.01, WATER_Y + 0.45, az + nz * 0.01], nx, 0, nz, C.quayDark, 0, 0);
    const w = 0.55;
    flat(b, [ax, az], [bx, bz], [bx - nx * w, bz - nz * w], [ax - nx * w, az - nz * w], top + 0.005, C.curb);
  }
}

function markings(world) {
  const Y = 0.012;
  for (const e of edges) {
    if (e.hwy || e.gen) continue; // шоссе и съезды размечает highway.js, улицы Западного берега — westside.js
    const a = nodes[e.a], bn = nodes[e.b];
    const dx = e.dx, dz = e.dz;
    const P = (s, l) => [a.x + dx * s - dz * l, a.z + dz * s + dx * l];
    const strip = (s0, s1, l0, l1, col) => { const m = P((s0 + s1) / 2, (l0 + l1) / 2); flat(world.at(m[0], m[1]).main, P(s0, l0), P(s1, l0), P(s1, l1), P(s0, l1), Y, col); };
    const oa = armOffsets(a, e), ob = armOffsets(bn, e);
    const sA = oa.stop + 0.5, sB = e.len - ob.stop - 0.5;
    // двойная жёлтая
    for (let s = sA; s < sB - 0.01; s += 18) { const s1 = Math.min(s + 18, sB); strip(s, s1, 0.1, 0.24, C.lineY); strip(s, s1, -0.24, -0.1, C.lineY); }
    // пунктир между полосами на проспектах
    if (e.lanes === 2) for (let s = sA + 1.2; s < sB - 2.6; s += 6.4) { strip(s, s + 2.6, e.lw - 0.07, e.lw + 0.07, C.lineW); strip(s, s + 2.6, -e.lw - 0.07, -e.lw + 0.07, C.lineW); }
    // стоп-линии
    strip(oa.stop - 0.05, oa.stop + 0.4, -e.hw + 0.3, -0.35, C.lineW);
    strip(e.len - ob.stop - 0.4, e.len - ob.stop + 0.05, 0.35, e.hw - 0.3, C.lineW);
    // «зебры»
    for (const [s, n] of [[oa.cross, a], [e.len - ob.cross, bn]]) {
      if (n.sea) continue; // развязка над водой (у моста — съезды эстакады): тротуаров нет, «зебры» не нужны
      for (let l = -e.hw + 0.45; l < e.hw - 0.9; l += 1.15) strip(s - 1.55, s + 1.55, l, l + 0.6, C.lineW);
    }
  }
  // стоянки у точек посадки: жёлтый пунктирный карман
  for (const p of pois) {
    const st = p.stop, L = 7.4, Wd = 2.5;
    const [ax, az] = stopAlong(st);
    const b = world.at(st.x, st.z).main;
    const seg = (s0, s1, l0, l1) => {
      const q = (s, l) => [st.x + ax * s + st.nx * l, st.z + az * s + st.nz * l];
      flat(b, q(s0, l0), q(s1, l0), q(s1, l1), q(s0, l1), Y, C.lineY);
    };
    const inner = -Wd / 2 - 0.15;
    for (let s = -L / 2; s < L / 2 - 0.2; s += 1.3) seg(s, Math.min(s + 0.8, L / 2), inner - 0.06, inner + 0.06);
    seg(-L / 2 - 0.06, -L / 2 + 0.06, inner, Wd / 2 + 0.1); seg(L / 2 - 0.06, L / 2 + 0.06, inner, Wd / 2 + 0.1);
  }
}

// опоры и «тело» мостов рисуются в landmarks.js
export const ROAD_SCALE = RS, TILE_SCALE = TS;
export function roadHalf(kind, idx) { return kind === 'v' ? RT[VT[idx]].hw : RT[HT[idx]].hw; }
void shade; void HZ; void EAST; void SW;
