// Мелочи улиц и пляжа — модели из Tripo (этап 11.9): скамейки, урны, гидранты, телефонные будки, газетные автоматы, фонари,
// шезлонги и пляжные зонты.
// Места записывает штамповка (geom.js): у образца из кода (props.js) есть список rec — туда пишется каждое место, а сам образец
// ложится не в общую геометрию квартала, а в его слой «prop» (world.js), который можно спрятать целиком. Зонты на пляже
// записываются так же (landmarks2.js, BEACH_UMB). Когда придут все модели — слой прячется, а предметы рисуются копиями моделей
// (InstancedMesh): только ближние к камере — их в городе сотни, на телефоне все сразу тяжело. Не придут — остаются из кода.
import * as THREE from 'three';
import { PROTO } from './props.js';
import { repaint } from './models.js';
import { CURB } from './map.js';

// пляжные зонты: [x, y, z, поворот, цвет] — пишет landmarks2.js (buildBeach)
export const BEACH_UMB = [];
// вид → модель, образцы из кода (каждому — своя перекраска модели: null — как есть), масштаб [x, y, z], поворот к образцу
export const STREET = {
  bench: { model: 'st-bench', protos: () => [PROTO.bench, PROTO.benchW], k: [1, 0.72, 0.62] },
  bin: { model: 'st-bin', protos: () => [PROTO.bin] },
  hydrant: { model: 'st-hydrant', protos: () => [PROTO.hydrant] },
  booth: { model: 'st-booth', protos: () => [PROTO.booth] },
  news: { model: 'st-newsbox', protos: () => PROTO.news, paint: [null, 0x4f8fd0, 0xf2c230] },
  lamp: { model: 'st-lamp', protos: () => [PROTO.lamp.b], turn: Math.PI / 2, dy: -0.13 }, // у образца рука фонаря — к +X, у модели — к +Z
  lounger: { model: 'bc-lounger', protos: () => PROTO.lounger, paint: [0xfff3dc, 0xffb0b8, null] },
  umbrella: { model: 'bc-umbrella', beach: true, paint: [0xff8fa8, 0x8fd9bb, 0xffc94a, null, 0x6fb8e0] }, // цвета зонтов пляжа по порядку
};
export const STREET_IDS = Object.values(STREET).map(t => t.model);
// сколько копий рисовать (на вид и перекраску) и на каком расстоянии от середины кадра
export const SPR = { max: 220, iso: 34, isoPad: 14, persp: 0.42 };
// вид «от третьего лица» (этап 13): мелочь вдали не видна — радиус по видам меньше; и рисуется только то, что перед камерой
export const SPR_FAR = { planter: 0.5, fruit: 0.45, scooter: 0.6, surf: 0.6, bin: 0.65, bench: 0.75 };

// основной цвет текстуры модели [тон, насыщенность, яркость]: самый частый тон среди насыщенных точек — его и перекрашиваем
function paintOf(tex) {
  const img = tex.image, n = 64, cv = document.createElement('canvas'); cv.width = cv.height = n;
  const g = cv.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0, n, n);
  const d = g.getImageData(0, 0, n, n).data, H = new Float32Array(36), S = [];
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i] / 255, gg = d[i + 1] / 255, b = d[i + 2] / 255, mx = Math.max(r, gg, b), mn = Math.min(r, gg, b), c = mx - mn;
    if (mx < 0.2 || c / mx < 0.35) continue;
    let h = mx === r ? ((gg - b) / c) % 6 : mx === gg ? (b - r) / c + 2 : (r - gg) / c + 4; h = (h * 60 + 360) % 360;
    H[Math.floor(h / 10)]++; S.push([h, c / mx, mx]);
  }
  let k = 0; for (let i = 1; i < 36; i++) if (H[i] > H[k]) k = i;
  const near = S.filter(q => Math.abs(((q[0] - (k * 10 + 5) + 540) % 360) - 180) < 20); if (!near.length) return null;
  const med = (a) => a.sort((x, y) => x - y)[a.length >> 1];
  return [k * 10 + 5, med(near.map(q => q[1])), med(near.map(q => q[2]))];
}

export class StreetProps {
  // table — виды и их места (по умолчанию мелочи улиц STREET; этап 6 — второй набор DRESS из dress.js: вазоны, мотороллеры, фрукты)
  constructor(scene, table = STREET, name = 'streetProps') {
    this.scene = scene; this.table = table; this.group = new THREE.Group(); this.group.name = name; scene.add(this.group);
    this.on = false; this.sets = []; this.last = null; this.drawn = 0;
  }
  // места всех видов: из списков штамповки (у каждого образца свой) и зонтов пляжа
  spots(T) {
    if (T.list) return T.list(); // места готовым списком: { x, y, z, ry, sc, v }
    if (T.beach) return BEACH_UMB.map(u => ({ x: u[0], y: u[1], z: u[2], ry: u[3], sc: 1, v: u[4] }));
    const out = [];
    T.protos().forEach((p, v) => { for (const r of (p && p.rec) || []) { const q = new THREE.Vector3(r.x, r.y, r.z); let ry = r.ry; if (r.m) { q.applyMatrix4(r.m); ry += Math.atan2(r.m.elements[8], r.m.elements[0]); } out.push({ x: q.x, y: q.y, z: q.z, ry, sc: r.sc || 1, v: T.paint ? v : 0 }); } }); // без перекрасок все образцы — одна модель (скамейка и деревянная скамейка)
    return out;
  }
  // модели пришли (get — models.js model): все или ничего — без одной вида из кода прятать нельзя
  useModels(get) {
    if (this.on) return false;
    const ms = {}; for (const [k, T] of Object.entries(this.table)) { const m = get(T.model); if (!m) return false; ms[k] = m; }
    const M4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3();
    for (const [k, T] of Object.entries(this.table)) {
      const m = ms[k], all = this.spots(T), nv = Math.max(1, (T.paint || [null]).length), base = paintOf(m.tex), y0 = CURB - 0.02; // модель стоит низом на тротуаре
      for (let v = 0; v < nv; v++) {
        const list = all.filter(o => o.v === v); if (!list.length) continue;
        const col = T.paint ? T.paint[v] : null, tex = col != null && base ? repaint(m.tex, base, col) : m.tex;
        const mat = tex === m.tex ? m.mat : (() => { const mm = m.mat.clone(); mm.map = tex; mm.onBeforeCompile = m.mat.onBeforeCompile; mm.customProgramCacheKey = m.mat.customProgramCacheKey; return mm; })();
        const mats = new Float32Array(list.length * 16), xs = new Float32Array(list.length), zs = new Float32Array(list.length), k3 = T.k || [1, 1, 1];
        list.forEach((o, i) => { e.set(0, o.ry + (T.turn || 0), 0); q.setFromEuler(e); M4.compose(p.set(o.x, o.y - y0 + (T.dy || 0), o.z), q, s.set(k3[0] * o.sc, k3[1] * o.sc, k3[2] * o.sc)); M4.toArray(mats, i * 16); xs[i] = o.x; zs[i] = o.z; });
        const n = Math.min(SPR.max, list.length), mesh = new THREE.InstancedMesh(m.geo, mat, n);
        mesh.castShadow = true; mesh.receiveShadow = true; mesh.frustumCulled = false; mesh.count = 0; mesh.name = 'sprop:' + k;
        this.group.add(mesh); this.sets.push({ k, v, col, mesh, mats, xs, zs, n: list.length }); // v, col — номер и цвет перекраски (этап 12: цветы разбитого вазона)
      }
    }
    this.on = true; this.last = null;
    return true;
  }
  // какие копии рисовать: ближе r к точке (cx, cz); пересчёт — когда точка сдвинулась на 3 м или изменился радиус
  // cone (вид «от третьего лица», этап 13): { x, z — камера, fx, fz — куда смотрит, cos2 — квадрат косинуса половины угла обзора с запасом,
  // near2 — квадрат радиуса вокруг камеры, где рисуется всё (тени сзади) }: что за камерой и сбоку от обзора — не рисуется
  update(cx, cz, r, cone = null) {
    if (!this.on) return;
    const ck = cone ? Math.round(Math.atan2(cone.fx, cone.fz) * 18) : 1e9; // поворот камеры шагами по 3°
    if (this.last && Math.hypot(cx - this.last[0], cz - this.last[1]) < 3 && Math.abs(r - this.last[2]) < 2 && ck === this.last[3]) return;
    this.last = [cx, cz, r, ck]; let drawn = 0;
    for (const S of this.sets) { // S.gone — что сбито машиной и сейчас на месте не стоит (wreck.js)
      const A = S.mesh.instanceMatrix.array, cap = A.length / 16, rr = cone ? r * (SPR_FAR[S.k] || 1) : r, r2 = rr * rr; let c = 0;
      for (let i = 0; i < S.n && c < cap; i++) {
        if (S.gone && S.gone[i]) continue; const dx = S.xs[i] - cx, dz = S.zs[i] - cz; if (dx * dx + dz * dz >= r2) continue;
        if (cone) { const qx = S.xs[i] - cone.x, qz = S.zs[i] - cone.z, q2 = qx * qx + qz * qz; if (q2 > cone.near2) { const dot = qx * cone.fx + qz * cone.fz; if (dot <= 0 || dot * dot < cone.cos2 * q2) continue; } }
        A.set(S.mats.subarray(i * 16, i * 16 + 16), c * 16); c++; }
      S.mesh.count = c; S.mesh.instanceMatrix.needsUpdate = true; drawn += c;
    }
    this.drawn = drawn;
  }
  // сколько мест у каждого вида (для проверок)
  counts() { const o = {}; for (const [k, T] of Object.entries(this.table)) o[k] = this.spots(T).length; return o; }
}
