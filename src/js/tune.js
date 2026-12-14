// Тюнинг (этап 19): спойлеры и обвес — детали поверх модели машины из Tripo (у машин из кода мест для них нет).
// Места на кузове считаются по сетке модели один раз: высота задней палубы — лучом сверху, низ кузова — по колёсам.
// Утиный хвост, пороги и губа — краска кузова; антикрыло — модель Tripo pt-wing (стойки у неё «как у стола» — сжимаются).
import * as THREE from 'three';
import { model } from './models.js';

export const TUNE = {
  wing: [{ id: 'none', name: 'Без спойлера', price: 0 }, { id: 'duck', name: 'Утиный хвост', price: 400 }, { id: 'gt', name: 'Антикрыло GT', price: 900 }],
  kit: [{ id: 'none', name: 'Без обвеса', price: 0 }, { id: 'kit', name: 'Пороги, губа и диффузор', price: 600 }],
  wingModel: 'pt-wing', strut: 0.14, wingW: 0.86, wingZ: 0.42, duckW: 0.8, duckL: 0.34, duckH: 0.1,
};
// машины, у которых спойлер уже в модели: антикрыло и утиный хвост им не ставятся
export const OWN_WING = { rush: 1 };

const ray = new THREE.Raycaster(), _o = new THREE.Vector3(), _d = new THREE.Vector3();
// первый треугольник модели на луче из (x, y, z) по направлению (dx, dy, dz): точка попадания или null
function hit(tm, x, y, z, dx, dy, dz) {
  const m = tm.rayMesh || (tm.rayMesh = new THREE.Mesh(tm.geo)); m.updateMatrixWorld(true);
  ray.set(_o.set(x, y, z), _d.set(dx, dy, dz)); ray.far = 10; const h = ray.intersectObject(m, false)[0]; return h ? h.point : null;
}
const deckY = (tm, x, z) => { const p = hit(tm, x, 6, z, 0, -1, 0); return p ? p.y : null; }; // кузов сверху
const floorY = (tm, x, z) => { const p = hit(tm, x, -1, z, 0, 1, 0); return p ? p.y : null; }; // низ кузова снизу
// места деталей у модели: палуба (z и высота), край багажника, низ кузова у порогов и под бамперами, борт, колёса
export function anchors(tm) {
  if (tm.tuneA) return tm.tuneA;
  const me = tm.meta, W = me.W, L0 = me.L0, L1 = me.L1, w = me.wheels || [[W / 2 - 0.2, me.wr || 0.33, L1 - 0.9], [-(W / 2 - 0.2), me.wr || 0.33, L1 - 0.9], [W / 2 - 0.2, me.wr || 0.33, L0 + 0.9], [-(W / 2 - 0.2), me.wr || 0.33, L0 + 0.9]];
  const wr = me.wr || 0.33, zf = Math.max(w[0][2], w[1][2]), zr = Math.min(w[2][2], w[3][2]), zm = (zf + zr) / 2, top = (a, b) => a == null ? b : b == null ? a : Math.max(a, b);
  let dz = L0 + TUNE.wingZ, dy = null; for (const x of [-W * 0.3, 0, W * 0.3]) dy = top(dy, deckY(tm, x, dz)); // палуба: самая высокая из трёх точек поперёк
  // крышка багажника под утиным хвостом: высота у переднего и заднего края хвоста (хвост ложится по её наклону)
  const zt = L0 + 0.2, zh = zt + TUNE.duckL; let yt = null, yh = null; for (const x of [-W * 0.22, 0, W * 0.22]) { yt = top(yt, deckY(tm, x, zt)); yh = top(yh, deckY(tm, x, zh)); }
  // порог: низ кузова у борта между колёсами (самый низкий из трёх лучей снизу) и сам борт на этой высоте
  let sill = null; for (const z of [zm - 0.35, zm, zm + 0.35]) { const y = floorY(tm, W / 2 - 0.16, z); if (y != null) sill = sill == null ? y : Math.min(sill, y); }
  if (sill == null || sill > 0.8) sill = w[0][1] - wr + 0.22;
  const side = hit(tm, W, sill + 0.08, zm, -1, 0, 0), sx = side ? side.x : W / 2 - 0.05;
  const fb = floorY(tm, 0, L1 - 0.16), rb = floorY(tm, 0, L0 + 0.16); // низ переднего и заднего бампера
  return (tm.tuneA = { W, L0, L1, wr, zf, zr, wy: w[0][1], deck: dy, deckZ: dz, lid: yt != null && yh != null ? { zt, zh, yt, yh } : null, sill, sx, fb: fb != null && fb < 0.8 ? fb : sill, rb: rb != null && rb < 0.8 ? rb : sill });
}
// антикрыло: стойки сжаты (лопасть и концевые пластины целы), низ стоек — на нуле, ширина — 1 (масштаб — у детали, пропорции модели)
function wingGeo(tm) {
  if (tm.wingG) return tm.wingG;
  const g = tm.geo.clone(), P = g.attributes.position, bb = new THREE.Box3().setFromBufferAttribute(P), y0 = bb.min.y, H = bb.max.y - y0;
  // где начинается лопасть: ниже 78 % высоты — стойки и ножки
  const yb = y0 + H * 0.74, k = TUNE.strut, W = bb.max.x - bb.min.x, cx = (bb.max.x + bb.min.x) / 2, cz = (bb.max.z + bb.min.z) / 2;
  for (let i = 0; i < P.count; i++) { let y = P.getY(i) - y0; y = y < yb - y0 ? y * k : (yb - y0) * k + (y - (yb - y0)); P.setXYZ(i, (P.getX(i) - cx) / W, y / W, (P.getZ(i) - cz) / W); }
  g.computeBoundingBox(); g.computeBoundingSphere(); return (tm.wingG = g);
}
// утиный хвост: клин, поднятый назад; профиль в плоскости (z, y), вытянут по x
function duckGeo() {
  const s = new THREE.Shape(), L = TUNE.duckL, H = TUNE.duckH;
  s.moveTo(0, 0); s.lineTo(-L, 0); s.lineTo(-L - 0.03, H); s.lineTo(-L + 0.05, H + 0.012); s.lineTo(-0.02, 0.022); s.lineTo(0, 0);
  const g = new THREE.ExtrudeGeometry(s, { depth: 1, bevelEnabled: false, steps: 1 }); // форма в (x, y), толщина по z → повернуть: x формы → z машины, z → x
  g.rotateY(-Math.PI / 2); g.translate(0.5, 0, 0); g.computeVertexNormals(); return g;
}
let DUCK = null;
const mats = new Map(); // материалы по цвету краски
function paintMat(col) { const k = col >>> 0; if (!mats.has(k)) mats.set(k, new THREE.MeshLambertMaterial({ color: k })); return mats.get(k); }
const BLACK = new THREE.MeshLambertMaterial({ color: 0x1a1a1f });

// поставить детали на машину car (у неё car.bodyG и модель Tripo); t — { wing, kit }; col — цвет краски кузова
export function buildTune(car, tm, t, col) {
  const G = new THREE.Group(); G.name = 'tune';
  if (!tm || !t) return G;
  const A = anchors(tm), pm = paintMat(col), add = (m) => { m.castShadow = true; m.receiveShadow = true; m.renderOrder = car.bodyG.children[0] ? car.bodyG.children[0].renderOrder : 0; G.add(m); return m; };
  if (t.wing === 'gt' && A.deck != null) {
    const wm = model(TUNE.wingModel);
    if (wm) { const m = add(new THREE.Mesh(wingGeo(wm), wm.mat)); const k = A.W * TUNE.wingW; m.scale.set(k, k * 0.8, k * 0.85); m.position.set(0, A.deck - 0.03, A.deckZ); }
  }
  if (t.wing === 'duck' && A.lid) { // хвост лежит на крышке багажника и повторяет её наклон; задний край — в 20 см от кормы
    const L = A.lid, m = add(new THREE.Mesh(DUCK || (DUCK = duckGeo()), pm)); m.scale.set(A.W * TUNE.duckW, 1, 1); m.position.set(0, L.yh - 0.012, L.zh); m.rotation.x = -Math.atan2(L.yh - L.yt, L.zh - L.zt); } // поворот вокруг X: задний край (−z) опускается вместе с крышкой
  if (t.kit === 'kit') { // пороги — краска кузова, губа и диффузор с рёбрами — чёрные; всё вплотную к низу кузова
    const zs0 = A.zr + A.wr + 0.1, zs1 = A.zf - A.wr - 0.1;
    if (zs1 - zs0 > 0.4) for (const k of [1, -1]) { const m = add(new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.12, zs1 - zs0), pm)); m.position.set(k * (A.sx - 0.025), A.sill - 0.02, (zs0 + zs1) / 2); m.userData.own = true; }
    { const m = add(new THREE.Mesh(new THREE.BoxGeometry(A.W * 0.8, 0.04, 0.24), BLACK)); m.position.set(0, A.fb - 0.01, A.L1 - 0.2); m.userData.own = true; }
    { const m = add(new THREE.Mesh(new THREE.BoxGeometry(A.W * 0.7, 0.04, 0.26), BLACK)); m.position.set(0, A.rb - 0.01, A.L0 + 0.2); m.userData.own = true;
      for (const i of [-1.5, -0.5, 0.5, 1.5]) { const f = add(new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.045, 0.22), BLACK)); f.position.set(i * A.W * 0.14, A.rb - 0.045, A.L0 + 0.21); f.userData.own = true; } }
  }
  return G;
}
