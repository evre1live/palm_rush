// Сборщик геометрии: всё статичное в городе сливается в несколько сеток с цветом по вершинам.
import * as THREE from 'three';

export const F = { PX: 1, NX: 2, PY: 4, NY: 8, PZ: 16, NZ: 32 };
export const ALL = 63, NOBOT = 55, SIDES = 51;

export function mixc(a, b, t) {
  const ar = a >> 16 & 255, ag = a >> 8 & 255, ab = a & 255;
  const br = b >> 16 & 255, bg = b >> 8 & 255, bb = b & 255;
  return (Math.round(ar + (br - ar) * t) << 16) | (Math.round(ag + (bg - ag) * t) << 8) | Math.round(ab + (bb - ab) * t);
}
export function shade(c, k) {
  const r = Math.min(255, Math.round((c >> 16 & 255) * k)), g = Math.min(255, Math.round((c >> 8 & 255) * k)), b = Math.min(255, Math.round((c & 255) * k));
  return (r << 16) | (g << 8) | b;
}

// Детерминированный генератор случайных чисел
export function rng(seed) {
  let s = seed >>> 0 || 1;
  const f = () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  f.range = (a, b) => a + (b - a) * f();
  f.int = (a, b) => Math.floor(a + (b - a + 1) * f());
  f.pick = (arr) => arr[Math.floor(f() * arr.length)];
  f.chance = (p) => f() < p;
  return f;
}

const _m = new THREE.Matrix4();

// вид стены (этап 28) едет во втором числе aFx: до 0,9 — качка листвы, выше — рисунок (lit.js, WALLS)
const pat = (i) => (232 + i * 4) / 255;
export const PAT = { brick: pat(1), board: pat(2), stone: pat(3), metal: pat(4), tile: pat(5) };

// огни, которые вечером отражаются в асфальте и в воде (полосы строит street.js); on — запись включена (город, а не заготовки)
export const WET = []; WET.on = false;
// WXF.m — поворот и сдвиг, под которыми сейчас строится дом (Западный берег): огни для отражений — в мировых координатах
export const WXF = { m: null };
export function wetLight(x, y, z, w, col) { if (!WET.on) return; const M = WXF.m; if (M) { const e = M.elements, X = e[0] * x + e[8] * z + e[12], Z = e[2] * x + e[10] * z + e[14]; x = X; z = Z; } WET.push({ x, y, z, w, col }); }

// пальмы, поставленные при стройке города (on — записывать): по ним Новый год вешает гирлянды (ny.js)
export const STAMPS = { on: false, list: [] };
export class Batch {
  constructor() {
    this.pos = []; this.nor = []; this.col = []; this.fx = [];
    this.m = null; this._stack = [];
    this.g = 0; this.s = 0;
  }
  get tris() { return this.pos.length / 9; }
  push(mat) { this._stack.push(this.m); this.m = this.m ? this.m.clone().multiply(mat) : mat.clone(); return this; }
  pop() { this.m = this._stack.pop(); return this; }
  at(x, y, z, ry = 0, sc = 1) {
    const m = new THREE.Matrix4().makeRotationY(ry);
    if (sc !== 1) m.scale(new THREE.Vector3(sc, sc, sc));
    m.setPosition(x, y, z);
    return this.push(m);
  }
  v(x, y, z, nx, ny, nz, c, g = this.g, s = this.s) {
    const M = this.m;
    if (M) {
      const e = M.elements;
      const X = e[0] * x + e[4] * y + e[8] * z + e[12], Y = e[1] * x + e[5] * y + e[9] * z + e[13], Z = e[2] * x + e[6] * y + e[10] * z + e[14];
      const NX = e[0] * nx + e[4] * ny + e[8] * nz, NY = e[1] * nx + e[5] * ny + e[9] * nz, NZ = e[2] * nx + e[6] * ny + e[10] * nz;
      const l = Math.hypot(NX, NY, NZ) || 1;
      x = X; y = Y; z = Z; nx = NX / l; ny = NY / l; nz = NZ / l;
    }
    this.pos.push(x, y, z); this.nor.push(nx, ny, nz);
    this.col.push(c >> 16 & 255, c >> 8 & 255, c & 255);
    this.fx.push(g, s);
  }
  // треугольник с плоской нормалью
  tri(a, b, c, col, g, s) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    this.v(a[0], a[1], a[2], nx, ny, nz, col, g, s);
    this.v(b[0], b[1], b[2], nx, ny, nz, col, g, s);
    this.v(c[0], c[1], c[2], nx, ny, nz, col, g, s);
  }
  quad(a, b, c, d, col, g, s) { this.tri(a, b, c, col, g, s); this.tri(a, c, d, col, g, s); }
  // четырёхугольник с разными цветами по вершинам (градиент)
  quadG(a, b, c, d, ca, cb, cc, cd, g, s) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    const P = [a, b, c, a, c, d], C = [ca, cb, cc, ca, cc, cd];
    for (let i = 0; i < 6; i++) this.v(P[i][0], P[i][1], P[i][2], nx, ny, nz, C[i], g, s);
  }
  qn(a, b, c, d, nx, ny, nz, col, g, s) {
    this.v(a[0], a[1], a[2], nx, ny, nz, col, g, s); this.v(b[0], b[1], b[2], nx, ny, nz, col, g, s); this.v(c[0], c[1], c[2], nx, ny, nz, col, g, s);
    this.v(a[0], a[1], a[2], nx, ny, nz, col, g, s); this.v(c[0], c[1], c[2], nx, ny, nz, col, g, s); this.v(d[0], d[1], d[2], nx, ny, nz, col, g, s);
  }
  // лист: двусторонний треугольник, нормаль подтянута вверх (ровный свет на зелени)
  leaf(a, b, c, ca, cb, cc, sa = 0, sb = 0, sc = 0, g = 0) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    let l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    if (ny < 0) { nx = -nx; ny = -ny; nz = -nz; }
    ny += 0.9; l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
    this.v(a[0], a[1], a[2], nx, ny, nz, ca, g, sa); this.v(b[0], b[1], b[2], nx, ny, nz, cb, g, sb); this.v(c[0], c[1], c[2], nx, ny, nz, cc, g, sc);
    this.v(a[0], a[1], a[2], nx, ny, nz, ca, g, sa); this.v(c[0], c[1], c[2], nx, ny, nz, cc, g, sc); this.v(b[0], b[1], b[2], nx, ny, nz, cb, g, sb);
  }
  // коробка: центр по x,z; y0 — низ
  box(cx, y0, cz, sx, sy, sz, col, o) {
    const f = o && o.f !== undefined ? o.f : NOBOT, g = o && o.g !== undefined ? o.g : this.g, s = o && o.s !== undefined ? o.s : this.s;
    const top = o && o.top !== undefined ? o.top : col;
    const x0 = cx - sx / 2, x1 = cx + sx / 2, y1 = y0 + sy, z0 = cz - sz / 2, z1 = cz + sz / 2;
    if (f & 1) this.qn([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], 1, 0, 0, col, g, s);
    if (f & 2) this.qn([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], -1, 0, 0, col, g, s);
    if (f & 4) this.qn([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], 0, 1, 0, top, g, s);
    if (f & 8) this.qn([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], 0, -1, 0, col, g, s);
    if (f & 16) this.qn([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], 0, 0, 1, col, g, s);
    if (f & 32) this.qn([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], 0, 0, -1, col, g, s);
    // неоновая трубка: вдоль неё через каждые два с половиной метра — огонь для отражения на земле
    if (WET.on && g >= 0.9 && sy < 0.6 && Math.max(sx, sz) >= 1.5) {
      const L = Math.max(sx, sz), n = Math.max(1, Math.round(L / 2.5)), e = this.m ? this.m.elements : null, dc = ((col >> 16 & 255) * 0.5 << 16) | ((col >> 8 & 255) * 0.5 << 8) | ((col & 255) * 0.5 | 0);
      for (let i = 0; i < n; i++) {
        const t = (i + 0.5) / n - 0.5, lx = cx + (sx >= sz ? t * sx : 0), ly = y0 + sy / 2, lz = cz + (sx >= sz ? 0 : t * sz);
        if (e) wetLight(e[0] * lx + e[4] * ly + e[8] * lz + e[12], e[1] * lx + e[5] * ly + e[9] * lz + e[13], e[2] * lx + e[6] * ly + e[10] * lz + e[14], 1.7, dc); else wetLight(lx, ly, lz, 1.7, dc);
      }
    }
    return this;
  }
  // коробка по двум углам
  box2(x0, y0, z0, x1, y1, z1, col, o) { return this.box((x0 + x1) / 2, y0, (z0 + z1) / 2, Math.abs(x1 - x0), y1 - y0, Math.abs(z1 - z0), col, o); }
  // цилиндр / усечённый конус / дуга
  cyl(cx, y0, cz, r0, r1, h, seg, col, o = {}) {
    const g = o.g !== undefined ? o.g : this.g, s = o.s !== undefined ? o.s : this.s;
    const a0 = o.a0 || 0, a1 = o.a1 !== undefined ? o.a1 : Math.PI * 2;
    const sl = (r0 - r1) / h, y1 = y0 + h;
    const top = o.top !== undefined ? o.top : col;
    for (let i = 0; i < seg; i++) {
      const A = a0 + (a1 - a0) * i / seg, B = a0 + (a1 - a0) * (i + 1) / seg;
      const ca = Math.cos(A), sa = Math.sin(A), cb = Math.cos(B), sb = Math.sin(B);
      const la = Math.hypot(1, sl), cm = Math.cos((A + B) / 2), sm = Math.sin((A + B) / 2);
      const flat = o.flat;
      const na = flat ? [cm / la, sl / la, sm / la] : [ca / la, sl / la, sa / la], nb = flat ? na : [cb / la, sl / la, sb / la];
      // стенка (обход так, чтобы нормаль смотрела наружу)
      const p0 = [cx + cb * r0, y0, cz + sb * r0], p1 = [cx + ca * r0, y0, cz + sa * r0], p2 = [cx + ca * r1, y1, cz + sa * r1], p3 = [cx + cb * r1, y1, cz + sb * r1];
      this.v(p0[0], p0[1], p0[2], nb[0], nb[1], nb[2], col, g, s); this.v(p1[0], p1[1], p1[2], na[0], na[1], na[2], col, g, s); this.v(p2[0], p2[1], p2[2], na[0], na[1], na[2], col, g, s);
      this.v(p0[0], p0[1], p0[2], nb[0], nb[1], nb[2], col, g, s); this.v(p2[0], p2[1], p2[2], na[0], na[1], na[2], col, g, s); this.v(p3[0], p3[1], p3[2], nb[0], nb[1], nb[2], col, g, s);
      if (o.cap !== false && r1 > 0.001) {
        this.v(cx, y1, cz, 0, 1, 0, top, g, s); this.v(cx + cb * r1, y1, cz + sb * r1, 0, 1, 0, top, g, s); this.v(cx + ca * r1, y1, cz + sa * r1, 0, 1, 0, top, g, s);
      }
      if (o.bot) {
        this.v(cx, y0, cz, 0, -1, 0, col, g, s); this.v(cx + ca * r0, y0, cz + sa * r0, 0, -1, 0, col, g, s); this.v(cx + cb * r0, y0, cz + sb * r0, 0, -1, 0, col, g, s);
      }
    }
    return this;
  }
  // горизонтальный диск (нормаль вверх)
  disc(cx, y, cz, r, seg, col, o = {}) {
    const g = o.g !== undefined ? o.g : this.g, s = o.s !== undefined ? o.s : this.s;
    for (let i = 0; i < seg; i++) {
      const A = Math.PI * 2 * i / seg, B = Math.PI * 2 * (i + 1) / seg;
      this.v(cx, y, cz, 0, 1, 0, col, g, s); this.v(cx + Math.cos(B) * r, y, cz + Math.sin(B) * r, 0, 1, 0, col, g, s); this.v(cx + Math.cos(A) * r, y, cz + Math.sin(A) * r, 0, 1, 0, col, g, s);
    }
    return this;
  }
  // вытянутый по высоте многоугольник: pts = [[x,z],...]
  poly(pts, y0, y1, col, o = {}) {
    const g = o.g !== undefined ? o.g : this.g, s = o.s !== undefined ? o.s : this.s;
    let P = pts;
    let A = 0;
    for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length]; A += a[0] * b[1] - b[0] * a[1]; }
    if (A < 0) P = P.slice().reverse();
    const n = P.length;
    const top = o.top !== undefined ? o.top : col;
    if (o.cap !== false) {
      const tri = THREE.ShapeUtils.triangulateShape(P.map(p => new THREE.Vector2(p[0], p[1])), []);
      for (const t of tri) {
        const a = P[t[0]], b = P[t[1]], c = P[t[2]];
        const cr = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
        const q = cr > 0 ? [a, c, b] : [a, b, c];
        for (const p of q) this.v(p[0], y1, p[1], 0, 1, 0, top, g, s);
      }
    }
    if (o.sides !== false && y1 > y0) {
      const en = [];
      for (let i = 0; i < n; i++) { const a = P[i], b = P[(i + 1) % n]; const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1; en.push([dz / l, -dx / l]); }
      for (let i = 0; i < n; i++) {
        const a = P[i], b = P[(i + 1) % n]; const ne = en[i];
        if (o.skip && o.skip(ne[0], ne[1], a, b)) continue;
        let na = ne, nb = ne;
        if (o.smooth) {
          const pe = en[(i + n - 1) % n], xe = en[(i + 1) % n];
          if (pe[0] * ne[0] + pe[1] * ne[1] > 0.55) { const l = Math.hypot(pe[0] + ne[0], pe[1] + ne[1]); na = [(pe[0] + ne[0]) / l, (pe[1] + ne[1]) / l]; }
          if (xe[0] * ne[0] + xe[1] * ne[1] > 0.55) { const l = Math.hypot(xe[0] + ne[0], xe[1] + ne[1]); nb = [(xe[0] + ne[0]) / l, (xe[1] + ne[1]) / l]; }
        }
        const c0 = o.sideCol !== undefined ? o.sideCol : col;
        this.v(b[0], y0, b[1], nb[0], 0, nb[1], c0, g, s); this.v(a[0], y0, a[1], na[0], 0, na[1], c0, g, s); this.v(a[0], y1, a[1], na[0], 0, na[1], c0, g, s);
        this.v(b[0], y0, b[1], nb[0], 0, nb[1], c0, g, s); this.v(a[0], y1, a[1], na[0], 0, na[1], c0, g, s); this.v(b[0], y1, b[1], nb[0], 0, nb[1], c0, g, s);
      }
    }
    return this;
  }
  // шар / эллипсоид (низкополигональный, гладкие нормали)
  ball(cx, cy, cz, rx, ry, rz, col, o = {}) {
    const ws = o.ws || 8, hs = o.hs || 5, g = o.g !== undefined ? o.g : this.g, s = o.s !== undefined ? o.s : this.s;
    const col2 = o.col2 !== undefined ? o.col2 : col; // цвет низа
    const P = (i, j) => {
      const th = Math.PI * j / hs, ph = Math.PI * 2 * i / ws;
      const nx = Math.sin(th) * Math.cos(ph), ny = Math.cos(th), nz = Math.sin(th) * Math.sin(ph);
      return [cx + nx * rx, cy + ny * ry, cz + nz * rz, nx, ny, nz, ny > -0.1 ? col : col2];
    };
    for (let j = 0; j < hs; j++) for (let i = 0; i < ws; i++) {
      const a = P(i, j), b = P(i + 1, j), c = P(i + 1, j + 1), d = P(i, j + 1);
      if (j > 0) { for (const p of [a, b, c]) this.v(p[0], p[1], p[2], p[3], p[4], p[5], p[6], g, s); }
      if (j < hs - 1) { for (const p of [a, c, d]) this.v(p[0], p[1], p[2], p[3], p[4], p[5], p[6], g, s); }
    }
    return this;
  }
  // труба по ломаной (для стволов, труб, дуг фонарей)
  tube(pts, r, seg, col, o = {}) {
    const g = o.g !== undefined ? o.g : this.g, s = o.s !== undefined ? o.s : this.s;
    const rings = [];
    const up = new THREE.Vector3(0, 1, 0), t = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3();
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i], q = pts[Math.min(i + 1, pts.length - 1)], pr = pts[Math.max(i - 1, 0)];
      t.set(q[0] - pr[0], q[1] - pr[1], q[2] - pr[2]).normalize();
      a.crossVectors(t, Math.abs(t.y) > 0.95 ? new THREE.Vector3(1, 0, 0) : up).normalize();
      b.crossVectors(t, a).normalize();
      const rr = typeof r === 'function' ? r(i / (pts.length - 1)) : r;
      const ring = [];
      for (let k = 0; k <= seg; k++) { const an = Math.PI * 2 * k / seg, c = Math.cos(an), sn = Math.sin(an); const nx = a.x * c + b.x * sn, ny = a.y * c + b.y * sn, nz = a.z * c + b.z * sn; ring.push([p[0] + nx * rr, p[1] + ny * rr, p[2] + nz * rr, nx, ny, nz]); }
      rings.push(ring);
    }
    for (let i = 0; i < rings.length - 1; i++) {
      const cc = typeof col === 'function' ? col(i, rings.length - 1) : col;
      const ss = typeof s === 'function' ? s(i / (rings.length - 1)) : s, ss2 = typeof s === 'function' ? s((i + 1) / (rings.length - 1)) : s;
      for (let k = 0; k < seg; k++) {
        const p0 = rings[i][k], p1 = rings[i][k + 1], p2 = rings[i + 1][k + 1], p3 = rings[i + 1][k];
        this.v(p0[0], p0[1], p0[2], p0[3], p0[4], p0[5], cc, g, ss); this.v(p1[0], p1[1], p1[2], p1[3], p1[4], p1[5], cc, g, ss); this.v(p2[0], p2[1], p2[2], p2[3], p2[4], p2[5], cc, g, ss2);
        this.v(p0[0], p0[1], p0[2], p0[3], p0[4], p0[5], cc, g, ss); this.v(p2[0], p2[1], p2[2], p2[3], p2[4], p2[5], cc, g, ss2); this.v(p3[0], p3[1], p3[2], p3[3], p3[4], p3[5], cc, g, ss2);
      }
    }
    return this;
  }
  // готовая геометрия three.js
  geo(geom, col, o = {}) {
    const g = o.g !== undefined ? o.g : this.g, s = o.s !== undefined ? o.s : this.s;
    const ge = geom.index ? geom.toNonIndexed() : geom;
    const p = ge.attributes.position, n = ge.attributes.normal;
    const mat = o.m;
    if (mat) this.push(mat);
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const c = typeof col === 'function' ? col(x, y, z) : col;
      this.v(x, y, z, n ? n.getX(i) : 0, n ? n.getY(i) : 1, n ? n.getZ(i) : 0, c, g, s);
    }
    if (mat) this.pop();
    return this;
  }
  // вставить другой Batch с преобразованием (для повторяющихся объектов)
  stamp(src, x = 0, y = 0, z = 0, ry = 0, sc = 1, tint) {
    if (src.trunk && STAMPS.on) STAMPS.list.push({ t: src.trunk, x, y, z, ry, sc, m: this.m ? this.m.clone() : null }); // пальма: её ствол нужен гирляндам (ny.js)
    if (src.copy && this.grove) { const q = src.copy, S = new THREE.Matrix4().makeRotationY(ry); if (sc !== 1) S.scale(new THREE.Vector3(sc, sc, sc)); S.setPosition(x, y, z); if (this.m) S.premultiply(this.m); this.grove.putM(q.key, q.hi, q.lo, S, undefined, q.o); return this; } // зелень — копиями (этап 28, green.js)
    if (src.rec) { // место записывается (этап 11.9): чайку ставит schedule.js; мелочи улиц — streetprops.js, а образец из кода ложится в слой «prop» квартала
      if (src.skip) { src.rec.push({ x, y, z, ry, sc, m: this.m ? this.m.clone() : null }); return this; }
      if (this.prop) { src.rec.push({ x, y, z, ry, sc, m: this.m ? this.m.clone() : null }); const P = this.prop, pm = P.m; P.m = this.m; P.stamp(src, x, y, z, ry, sc, tint); P.m = pm; return this; }
    }
    const c = Math.cos(ry) * sc, sn = Math.sin(ry) * sc, cn = Math.cos(ry), snn = Math.sin(ry);
    const P = src.pos, N = src.nor, C = src.col, FX = src.fx, n = P.length / 3;
    const M = this.m;
    for (let i = 0; i < n; i++) {
      const px = P[i * 3], py = P[i * 3 + 1], pz = P[i * 3 + 2];
      const nx = N[i * 3], ny = N[i * 3 + 1], nz = N[i * 3 + 2];
      const X = px * c + pz * sn + x, Y = py * sc + y, Z = -px * sn + pz * c + z;
      const NX = nx * cn + nz * snn, NZ = -nx * snn + nz * cn;
      if (M) {
        const col = (C[i * 3] << 16) | (C[i * 3 + 1] << 8) | C[i * 3 + 2];
        this.v(X, Y, Z, NX, ny, NZ, col, FX[i * 2], FX[i * 2 + 1]);
      } else {
        this.pos.push(X, Y, Z); this.nor.push(NX, ny, NZ);
        if (tint) this.col.push(Math.min(255, C[i * 3] * tint[0]), Math.min(255, C[i * 3 + 1] * tint[1]), Math.min(255, C[i * 3 + 2] * tint[2]));
        else this.col.push(C[i * 3], C[i * 3 + 1], C[i * 3 + 2]);
        this.fx.push(FX[i * 2], FX[i * 2 + 1]);
      }
    }
    return this;
  }
  build() {
    const n = this.pos.length / 3;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.pos), 3));
    const nn = new Int8Array(n * 3);
    for (let i = 0; i < n * 3; i++) nn[i] = Math.round(Math.max(-1, Math.min(1, this.nor[i])) * 127);
    g.setAttribute('normal', new THREE.BufferAttribute(nn, 3, true));
    g.setAttribute('color', new THREE.BufferAttribute(new Uint8Array(this.col), 3, true));
    const fx = new Uint8Array(n * 2);
    for (let i = 0; i < n * 2; i++) fx[i] = Math.round(Math.max(0, Math.min(1, this.fx[i])) * 255);
    g.setAttribute('aFx', new THREE.BufferAttribute(fx, 2, true));
    g.computeBoundingSphere(); g.computeBoundingBox();
    return g;
  }
  clear() { this.pos.length = 0; this.nor.length = 0; this.col.length = 0; this.fx.length = 0; }
}

// Сетка с текстурой (тротуар, асфальт, черепица, вывески из атласа)
export class TBatch {
  constructor() { this.pos = []; this.nor = []; this.uv = []; this.col = []; this.m = null; }
  get tris() { return this.pos.length / 9; }
  // base — постоянный поворот слоя (дома под углом на Западном береге): setM кладёт свою матрицу поверх него
  setM(m) { this.m = m ? (this.base ? this.base.clone().multiply(m) : m) : (this.base || null); return this; }
  v(x, y, z, nx, ny, nz, u, v, c = 0xffffff) {
    const M = this.m;
    if (M) {
      const e = M.elements;
      const X = e[0] * x + e[4] * y + e[8] * z + e[12], Y = e[1] * x + e[5] * y + e[9] * z + e[13], Z = e[2] * x + e[6] * y + e[10] * z + e[14];
      const NX = e[0] * nx + e[4] * ny + e[8] * nz, NY = e[1] * nx + e[5] * ny + e[9] * nz, NZ = e[2] * nx + e[6] * ny + e[10] * nz;
      const l = Math.hypot(NX, NY, NZ) || 1;
      x = X; y = Y; z = Z; nx = NX / l; ny = NY / l; nz = NZ / l;
    }
    this.pos.push(x, y, z); this.nor.push(nx, ny, nz); this.uv.push(u, v); this.col.push(c >> 16 & 255, c >> 8 & 255, c & 255);
    if (this.bbC) { this.bbC.push(x, y, z); this.bbO.push(0, 0); }
  }
  // ореол: квадрат 2s × 2s с серединой (cx, cy, cz) в плоскости r–u (в классическом виде — лицом к камере). Для других видов у вершин
  // записаны середина (aC) и смещение угла (aO): шейдер слоя разворачивает квадрат к камере (gfx.js, U.uBill)
  glow(cx, cy, cz, s, r, u, col = 0xffffff) {
    if (!this.bbC) { this.bbC = this.pos.slice(); this.bbO = new Array(this.pos.length / 3 * 2).fill(0); }
    const C = this.tf(cx, cy, cz), K = [[-1, -1, 0, 0], [1, -1, 1, 0], [1, 1, 1, 1], [-1, 1, 0, 1]], P = K.map(([a, b]) => [cx + r[0] * a * s + u[0] * b * s, cy + r[1] * a * s + u[1] * b * s, cz + r[2] * a * s + u[2] * b * s]);
    const ux = P[1][0] - P[0][0], uy = P[1][1] - P[0][1], uz = P[1][2] - P[0][2], vx = P[3][0] - P[0][0], vy = P[3][1] - P[0][1], vz = P[3][2] - P[0][2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    for (const i of [0, 1, 2, 0, 2, 3]) {
      this.v(P[i][0], P[i][1], P[i][2], nx, ny, nz, K[i][2], K[i][3], col);
      const n = this.bbC.length; this.bbC[n - 3] = C[0]; this.bbC[n - 2] = C[1]; this.bbC[n - 1] = C[2]; this.bbO[this.bbO.length - 2] = K[i][0] * s; this.bbO[this.bbO.length - 1] = K[i][1] * s;
    }
  }
  // точка в координатах слоя (с его поворотом, если он есть)
  tf(x, y, z) { const M = this.m; if (!M) return [x, y, z]; const e = M.elements; return [e[0] * x + e[4] * y + e[8] * z + e[12], e[1] * x + e[5] * y + e[9] * z + e[13], e[2] * x + e[6] * y + e[10] * z + e[14]]; }
  // четырёхугольник a,b,c,d (против часовой), uv по вершинам
  quad(a, b, c, d, ua, ub, uc, ud, col = 0xffffff) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    const P = [a, b, c, a, c, d], U = [ua, ub, uc, ua, uc, ud];
    for (let i = 0; i < 6; i++) this.v(P[i][0], P[i][1], P[i][2], nx, ny, nz, U[i][0], U[i][1], col);
  }
  // горизонтальный прямоугольник с uv из мировых координат
  rect(x0, z0, x1, z1, y, sc, col = 0xffffff) {
    this.quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], [x0 * sc, z1 * sc], [x1 * sc, z1 * sc], [x1 * sc, z0 * sc], [x0 * sc, z0 * sc], col);
  }
  // горизонтальный многоугольник (веер из первой точки), uv из мировых координат
  fan(pts, y, sc, col = 0xffffff) {
    let A = 0;
    for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; A += a[0] * b[1] - b[0] * a[1]; }
    const P = A > 0 ? pts.slice().reverse() : pts; // нужен обход, дающий нормаль вверх
    for (let i = 1; i < P.length - 1; i++) {
      for (const p of [P[0], P[i], P[i + 1]]) this.v(p[0], y, p[1], 0, 1, 0, p[0] * sc, p[1] * sc, col);
    }
  }
  // прямоугольник в области атласа: r = {u0,v0,u1,v1}; a — левый нижний, b — правый нижний, c — правый верхний, d — левый верхний
  sprite(a, b, c, d, r, col = 0xffffff) { this.quad(a, b, c, d, [r.u0, r.v0], [r.u1, r.v0], [r.u1, r.v1], [r.u0, r.v1], col); }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.pos), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(this.nor), 3));
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(this.uv), 2));
    g.setAttribute('color', new THREE.BufferAttribute(new Uint8Array(this.col), 3, true));
    if (this.bbC) { g.setAttribute('aC', new THREE.BufferAttribute(new Float32Array(this.bbC), 3)); g.setAttribute('aO', new THREE.BufferAttribute(new Float32Array(this.bbO), 2)); }
    g.computeBoundingSphere(); g.computeBoundingBox();
    if (this.bbC) g.boundingSphere.radius += 2.5; // развёрнутый к камере ореол выходит за прежние углы
    return g;
  }
}

export function roundRect(x0, z0, x1, z1, r, seg = 5, corners = 15) {
  // corners: биты 1=(x0,z0) 2=(x1,z0) 4=(x1,z1) 8=(x0,z1)
  const pts = [];
  const arc = (cx, cz, a0) => { for (let i = 0; i <= seg; i++) { const a = a0 + Math.PI / 2 * i / seg; pts.push([cx + Math.cos(a) * r, cz + Math.sin(a) * r]); } };
  if (corners & 4) arc(x1 - r, z1 - r, 0); else pts.push([x1, z1]);
  if (corners & 8) arc(x0 + r, z1 - r, Math.PI / 2); else pts.push([x0, z1]);
  if (corners & 1) arc(x0 + r, z0 + r, Math.PI); else pts.push([x0, z0]);
  if (corners & 2) arc(x1 - r, z0 + r, Math.PI * 1.5); else pts.push([x1, z0]);
  return pts;
}
