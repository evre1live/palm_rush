// Деревья Северного берега (этап 27): тысяча шестьсот деревьев и пальм рисуются копиями (InstancedMesh), а не запекаются в кварталы — иначе
// они занимали бы 80 МБ памяти. Ближе near метров к камере — подробные, дальше — простые (в десять-двадцать раз легче).
import * as THREE from 'three';
import { Batch, shade, mixc, rng } from './geom.js';
import { C } from './config.js';

export const GROVE = { near: 0.3, nearMin: 70, far: 0.92, step: 3 }; // доли дальности вида; пересчёт — когда камера сдвинулась на step метров
// простая пальма: тот же ствол, что у подробной (proto.trunk), восемь листьев из двух граней
export function palmLow(proto, seed) {
  const T = proto.trunk, R = rng(seed + 900), b = new Batch(), P = [0, 0.5, 1].map(t => [T.lx * t * t, T.h * t, T.lz * t * t]);
  b.tube(P, t => T.r0 * (1 - 0.42 * t), 4, () => C.trunk, { s: t => 0.012 + t * t * 0.1 }); const [x, y, z] = P[2];
  for (let k = 0; k < 9; k++) { const a = k / 9 * 6.283 + R() * 0.4, e = [0.8, 0.3, -0.1][k % 3], l = k % 3 ? 3.5 : 3, w = 0.62, cx = Math.cos(a), cz = Math.sin(a), c0 = k % 3 ? C.palm3 : C.palm1, c1 = k % 3 ? C.palm1 : C.palm2;
    const m = [x + cx * l * 0.5, y + 0.3 + Math.sin(e) * l * 0.55, z + cz * l * 0.5], q = [x + cx * l * 0.96, m[1] - l * (0.34 + 0.1 * (k % 3)), z + cz * l * 0.96], o = [x, y + 0.3, z];
    for (const s of [-1, 1]) { const u = [m[0] - cz * s * w, m[1] - 0.34, m[2] + cx * s * w]; b.leaf(o, m, u, c0, c0, c1, 0.12, 0.4, 0.45); b.leaf(m, q, u, c0, c1, c1, 0.4, 0.75, 0.45); } }
  return b;
}
// простая крона: несколько шаров цвета листвы; low — [[x, y, z, rx, ry], …], trunk — высота ствола
export function crownLow(L, pal, trunk, x1 = 0, o = {}) { const b = new Batch(); b.tube([[0, 0, 0], [x1, trunk, 0]], o.r || 0.2, 4, 0x8a5f48); L.forEach(([x, y, z, rx, ry], i) => b.ball(x, y, z, rx, ry, rx, i % 2 ? pal[0] : mixc(pal[0], pal[1], 0.6), { ws: 6, hs: 4, s: 0.04 })); void shade; return b; }

// обзор камеры без видов от третьего лица (сцены и фоторежим): всё перед камерой
const _d = new THREE.Vector3(), CN = { x: 0, z: 0, fx: 0, fz: 1, cos2: 0.02 };
export function coneOf(cam) { cam.getWorldDirection(_d); const l = Math.hypot(_d.x, _d.z) || 1; CN.x = cam.position.x; CN.z = cam.position.z; CN.fx = _d.x / l; CN.fz = _d.z / l; return CN; }

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
export class Grove {
  constructor() { this.kinds = new Map(); this.sets = []; this.last = null; this.drawn = [0, 0]; this.n = 0; }
  // hi — подробное дерево, lo — простое (Batch); место, поворот, размер
  put(key, hi, lo, x, y, z, ry, sc) { let K = this.kinds.get(key); if (!K) this.kinds.set(key, K = { hi, lo, L: [] }); K.L.push([x, y, z, ry, sc]); this.n++; }
  build(group, mat, depth) {
    for (const [key, K] of this.kinds) {
      const n = K.L.length, M = new Float32Array(n * 16), X = new Float32Array(n), Z = new Float32Array(n);
      K.L.forEach(([x, y, z, ry, sc], i) => { _m.compose(_p.set(x, y, z), _q.setFromAxisAngle(UP, ry), _s.setScalar(sc)).toArray(M, i * 16); X[i] = x; Z[i] = z; });
      const mk = (b, name, cast) => { const m = new THREE.InstancedMesh(b.build(), mat, n); m.count = 0; m.frustumCulled = false; m.castShadow = cast; m.receiveShadow = true; m.customDepthMaterial = depth; m.name = name + key; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.matrixAutoUpdate = false; group.add(m); return m; };
      this.sets.push({ key, n, M, X, Z, hi: mk(K.hi, 'grove:', true), lo: mk(K.lo, 'groveFar:', false) });
    }
    this.kinds.clear();
  }
  // (cx, cz) и r — что видно в классике; cone и far — виды с перспективой (как у мелочей улиц, streetprops.js)
  update(cx, cz, r, cone, far) {
    const ck = cone ? Math.round(Math.atan2(cone.fx, cone.fz) * 24) : 1e9, x = cone ? cone.x : cx, z = cone ? cone.z : cz, L = this.last;
    if (L && Math.hypot(x - L[0], z - L[1]) < GROVE.step && Math.abs(r - L[2]) < 2 && ck === L[3] && far === L[4]) return; this.last = [x, z, r, ck, far];
    const rn = cone ? Math.max(GROVE.nearMin, far * GROVE.near) : r + 12, n2 = rn * rn, f2 = cone ? (far * GROVE.far) ** 2 : 0, c2 = cone ? cone.cos2 : 0; let a = 0, b = 0;
    for (const S of this.sets) { const H = S.hi.instanceMatrix.array, F = S.lo.instanceMatrix.array; let h = 0, l = 0;
      for (let i = 0; i < S.n; i++) { const dx = S.X[i] - x, dz = S.Z[i] - z, d2 = dx * dx + dz * dz;
        if (d2 < n2) { if (cone && d2 > 1200) { const t = dx * cone.fx + dz * cone.fz; if (t < -30) continue; } for (let k = 0; k < 16; k++) H[h * 16 + k] = S.M[i * 16 + k]; h++; continue; }
        if (d2 >= f2) continue; const t = dx * cone.fx + dz * cone.fz; if (t <= 0 || t * t < c2 * d2) continue; for (let k = 0; k < 16; k++) F[l * 16 + k] = S.M[i * 16 + k]; l++; }
      if (h || S.hi.count) S.hi.instanceMatrix.needsUpdate = true; if (l || S.lo.count) S.lo.instanceMatrix.needsUpdate = true; S.hi.count = h; S.lo.count = l; S.hi.visible = h > 0; S.lo.visible = l > 0; a += h; b += l; }
    this.drawn[0] = a; this.drawn[1] = b;
  }
}
