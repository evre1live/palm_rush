// Пристройки к островам: пляж Бич-Айленда с пирсом, порт с контейнерами и кранами, причалы марины.
// Помощники порта (плитка кусками, стенки у воды, контейнеры, кран, мачта) перенесены из «Такси» (portair.js).
import * as THREE from 'three';
import { BEACH, PORT, DOCK, EAST, MAIN, HZ, CURB, WATER_Y, sandY, addLand, addRect, addSeg, addCircle } from './map.js';
import { C } from './config.js';
import { rng, shade, NOBOT, SIDES } from './geom.js';
import { flat } from './ground.js';
import { PROTO, halo, glowQuad, pool, GL, GN, GW, umbrella } from './props.js';
import { MODELS, propMat } from './models.js';
import { placeModel } from './sites.js';
import { buildRamp } from './ramps.js';
import { BEACH_UMB } from './streetprops.js';

const PS = 1 / 8;
const CONC = 0xeadbd0;
const CCOL = [0xe8604f, 0x3f86c8, 0xf2b13a, 0x4fae80, 0xf4ede2, 0x8a62c0, 0xf0844a, 0x2f8f96, 0xd9567e, 0x7fa8c8];
const SHIP_Y = -5.2;
const lerp2 = (a, c, t) => [a[0] + (c[0] - a[0]) * t, a[1] + (c[1] - a[1]) * t];
// модели без стен (лодки, птицы): встают на место, когда придут; пока их нет — пусто
export const PROPS3D = [];
export function placeProp(id, x, y, z, ry = 0, sc = 1, o = {}) { const p = { id, x, y, z, ry, sc, ...o }; PROPS3D.push(p); return p; }
export function attachProp(world, p, m) {
  if (p.mesh || !m) return false;
  const mesh = new THREE.Mesh(m.geo, m.mat); mesh.position.set(p.x, p.y, p.z); mesh.rotation.y = p.ry; mesh.scale.setScalar(p.sc); mesh.updateMatrix(); mesh.matrixAutoUpdate = !!p.bob;
  mesh.castShadow = true; mesh.receiveShadow = true; mesh.name = 'prop:' + p.id; world.group.add(mesh); p.mesh = mesh;
  return true;
}

// ---------- мелкие помощники ----------
function tiles(world, layer, x0, z0, x1, z1, y, sc, col, step = 36) {
  for (let x = x0; x < x1 - 0.01; x += step) for (let z = z0; z < z1 - 0.01; z += step) {
    const xa = Math.min(x1, x + step), za = Math.min(z1, z + step);
    world.at((x + xa) / 2, (z + za) / 2)[layer].rect(x, z, xa, za, y, sc, col);
  }
}
function mark(world, x0, z0, x1, z1, col, y = 0.045, step = 30) {
  for (let x = x0; x < x1 - 0.01; x += step) for (let z = z0; z < z1 - 0.01; z += step) {
    const xa = Math.min(x1, x + step), za = Math.min(z1, z + step);
    flat(world.at((x + xa) / 2, (z + za) / 2).main, [x, z], [xa, z], [xa, za], [x, za], y, col);
  }
}
// вертикальная грань от p до q (на земле), высотой от y0 до y1, лицом по нормали n
function face(b, p, q, y0, y1, n, col) {
  const A = [p[0], y0, p[1]], B = [q[0], y0, q[1]], Cc = [q[0], y1, q[1]], D = [p[0], y1, p[1]];
  const ux = q[0] - p[0], uz = q[1] - p[1];
  if (-uz * n[0] + ux * n[1] > 0) b.qn(A, B, Cc, D, n[0], 0, n[1], col, 0, 0); else b.qn(B, A, D, Cc, n[0], 0, n[1], col, 0, 0);
}
// стенка у воды по прямой a→c лицом к воде (n); top — высота края суши
function quay(world, a, c, n, top) {
  const L = Math.hypot(c[0] - a[0], c[1] - a[1]), k = Math.max(1, Math.ceil(L / 30));
  for (let i = 0; i < k; i++) {
    const p = lerp2(a, c, i / k), q = lerp2(a, c, (i + 1) / k), b = world.at((p[0] + q[0]) / 2, (p[1] + q[1]) / 2).main;
    face(b, p, q, WATER_Y - 1.2, top - 0.3, n, C.quay); face(b, p, q, top - 0.3, top, n, C.curb);
    face(b, [p[0] + n[0] * 0.01, p[1] + n[1] * 0.01], [q[0] + n[0] * 0.01, q[1] + n[1] * 0.01], WATER_Y - 1.2, WATER_Y + 0.45, n, C.quayDark);
    flat(b, p, q, [q[0] - n[0] * 0.55, q[1] - n[1] * 0.55], [p[0] - n[0] * 0.55, p[1] - n[1] * 0.55], top + 0.006, C.curb);
  }
}
// жёлтый колесоотбойник вдоль кромки причала (от a до c), с препятствием: в воду не съехать
function wheelStop(world, a, c) {
  const L = Math.hypot(c[0] - a[0], c[1] - a[1]), k = Math.max(1, Math.ceil(L / 24)), hz = Math.abs(c[0] - a[0]) > Math.abs(c[1] - a[1]);
  for (let i = 0; i < k; i++) {
    const p = lerp2(a, c, i / k), q = lerp2(a, c, (i + 1) / k), b = world.at((p[0] + q[0]) / 2, (p[1] + q[1]) / 2).main;
    if (hz) b.box2(p[0], 0, p[1] - 0.25, q[0], 0.32, p[1] + 0.25, 0xf2c94a, { top: 0xffd860 }); else b.box2(p[0] - 0.25, 0, p[1], p[0] + 0.25, 0.32, q[1], 0xf2c94a, { top: 0xffd860 });
  }
  addSeg(a[0], a[1], c[0], c[1], 0.3, 'rail');
}
// мачта с прожекторами: ночью — ореол и пятно света
function mast(world, x, z, y0 = 0, h = 19) {
  const ch = world.at(x, z), b = ch.main;
  b.cyl(x, y0, z, 0.34, 0.2, h, 8, 0xc9d0d6, { cap: false });
  b.box(x, y0 + h, z, 3.2, 0.5, 0.9, 0x3a3f48);
  for (const dx of [-1.05, 0, 1.05]) b.box(x + dx, y0 + h + 0.5, z, 0.85, 0.5, 0.75, 0xfff2d0, { g: GL(1), top: 0xfff8e6 });
  halo(ch.halo, x, y0 + h + 0.6, z, 6, 0xfff0d0); pool(ch.halo, x, z, 28, 0x8a7a50, y0 + 0.03);
  addCircle(x, z, 0.45, 'post');
}

// ---------- контейнеры: одна сетка с рисованной фактурой, копии разных цветов ----------
const CONT = { L: 12.2, H: 2.56, W: 2.44, list: [] };
function containerTex() {
  const S = 512, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d'), R = rng(77);
  g.fillStyle = '#e6e6e6'; g.fillRect(0, 0, S, S);
  const ribs = (x0, y0, w, h, n, vert, base) => {
    g.fillStyle = base; g.fillRect(x0, y0, w, h);
    for (let i = 0; i < n; i++) {
      const a = (vert ? x0 + w * i / n : y0 + h * i / n), st = (vert ? w : h) / n;
      g.fillStyle = 'rgba(255,255,255,0.6)'; if (vert) g.fillRect(a + st * 0.1, y0, st * 0.34, h); else g.fillRect(x0, a + st * 0.1, w, st * 0.34);
      g.fillStyle = 'rgba(60,60,72,0.24)'; if (vert) g.fillRect(a + st * 0.56, y0, st * 0.32, h); else g.fillRect(x0, a + st * 0.56, w, st * 0.32);
    }
  };
  const wear = (x0, y0, w, h, n) => { for (let i = 0; i < n; i++) { g.fillStyle = `rgba(${150 + R() * 40 | 0},${105 + R() * 30 | 0},${80 + R() * 20 | 0},${(0.1 + R() * 0.18).toFixed(2)})`; g.fillRect(x0 + R() * w, y0 + R() * h, 1 + R() * 3, 2 + R() * 9); } };
  const fit = (x, y) => { g.fillStyle = '#8c7c6c'; g.fillRect(x, y, 10, 10); g.fillStyle = '#3a3440'; g.fillRect(x + 3, y + 3, 4, 4); };
  ribs(0, 0, S, 128, 46, true, '#ebebeb'); g.fillStyle = '#c2c2c6'; g.fillRect(0, 0, S, 7); g.fillStyle = '#a6a6ac'; g.fillRect(0, 118, S, 10); g.fillRect(0, 0, 9, 128); g.fillRect(S - 9, 0, 9, 128);
  wear(0, 0, S, 128, 70); fit(0, 0); fit(S - 10, 0); fit(0, 118); fit(S - 10, 118);
  ribs(0, 128, S, 128, 32, true, '#f2f2f2'); g.fillStyle = '#c6c6ca'; g.fillRect(0, 128, S, 6); g.fillRect(0, 250, S, 6); wear(0, 128, S, 128, 40);
  g.fillStyle = '#e4e4e4'; g.fillRect(0, 256, 128, 128); ribs(5, 262, 57, 112, 9, false, '#e8e8e8'); ribs(66, 262, 57, 112, 9, false, '#e8e8e8');
  g.fillStyle = '#9a9aa0'; g.fillRect(0, 256, 128, 6); g.fillRect(0, 376, 128, 8); g.fillRect(0, 256, 5, 128); g.fillRect(123, 256, 5, 128); g.fillRect(62, 262, 4, 114);
  for (const x of [18, 44, 84, 110]) { g.fillStyle = '#76767e'; g.fillRect(x - 2, 262, 4, 114); g.fillStyle = '#55555d'; g.fillRect(x - 4, 314, 8, 10); g.fillRect(x - 3, 268, 6, 5); g.fillRect(x - 3, 364, 6, 5); }
  fit(0, 256); fit(118, 256); fit(0, 374); fit(118, 374);
  ribs(128, 256, 128, 128, 10, true, '#e6e6e6'); g.fillStyle = '#a6a6ac'; g.fillRect(128, 256, 128, 6); g.fillRect(128, 376, 128, 8); fit(128, 256); fit(246, 256); fit(128, 374); fit(246, 374); wear(0, 256, 256, 128, 30);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
function containerGeo() {
  const { L, H, W } = CONT, x0 = -L / 2, x1 = L / 2, z0 = -W / 2, z1 = W / 2, P = [], N = [], U = [], I = [];
  const quad = (a, b, c, d, n, r) => { const k = P.length / 3; P.push(...a, ...b, ...c, ...d); for (let i = 0; i < 4; i++) N.push(...n); U.push(r[0], r[1], r[2], r[1], r[2], r[3], r[0], r[3]); I.push(k, k + 1, k + 2, k, k + 2, k + 3); };
  const v = row => 1 - row / 512;
  quad([x0, 0, z1], [x1, 0, z1], [x1, H, z1], [x0, H, z1], [0, 0, 1], [0, v(128), 1, v(0)]);
  quad([x1, 0, z0], [x0, 0, z0], [x0, H, z0], [x1, H, z0], [0, 0, -1], [0, v(128), 1, v(0)]);
  quad([x0, H, z1], [x1, H, z1], [x1, H, z0], [x0, H, z0], [0, 1, 0], [0, v(256), 1, v(128)]);
  quad([x1, 0, z1], [x1, 0, z0], [x1, H, z0], [x1, H, z1], [1, 0, 0], [0, v(384), 0.25, v(256)]);
  quad([x0, 0, z0], [x0, 0, z1], [x0, H, z1], [x0, H, z0], [-1, 0, 0], [0.25, v(384), 0.5, v(256)]);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); geo.setIndex(I);
  return geo;
}
// копии контейнеров по участкам 40 м: то, что вне кадра, не рисуется. Зовётся после world.finalize()
export function containerMeshes(world) {
  if (!CONT.list.length) return 0;
  const geo = containerGeo(), mat = propMat(containerTex()), cells = new Map(), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3(), col = new THREE.Color();
  for (const c of CONT.list) { const k = Math.floor(c.x / 40) + ',' + Math.floor(c.z / 40); if (!cells.has(k)) cells.set(k, []); cells.get(k).push(c); }
  for (const [k, L] of cells) {
    const mesh = new THREE.InstancedMesh(geo, mat, L.length);
    L.forEach((c, i) => { q.setFromAxisAngle(up, c.a); m4.compose(p.set(c.x, c.y, c.z), q, one); mesh.setMatrixAt(i, m4); mesh.setColorAt(i, col.setHex(c.col)); });
    mesh.castShadow = true; mesh.receiveShadow = true; mesh.name = 'cont:' + k; mesh.computeBoundingSphere();
    world.group.add(mesh); world.stats.tris += L.length * 10; world.stats.meshes++;
  }
  return cells.size;
}
// штабель контейнеров длиной вдоль x (или вдоль z, если rot): h штук один на другом
function stackAt(x, z, h, R, rot = false) {
  const a = (rot ? Math.PI / 2 : 0) + (R() < 0.5 ? 0 : Math.PI);
  for (let k = 0; k < h; k++) CONT.list.push({ x, y: 0.02 + k * 2.6, z, a, col: CCOL[R.int(0, CCOL.length - 1)] });
  (rot ? addRect(x - 1.22, z - 6.1, x + 1.22, z + 6.1, 'cont') : addRect(x - 6.1, z - 1.22, x + 6.1, z + 1.22, 'cont')).h = h * 2.6;
}
// портальный кран: ноги на рельсах zA и zB, стрела до zTip над водой
function crane(world, cx, zA, zB, zTip, R) {
  const b = world.at(cx, (zA + zB) / 2).main, H = 26, red = 0xff5a8a, cream = 0xfff0dc, dark = 0x3a3f48, hx = 7;
  for (const zz of [zA, zB]) for (const dx of [-hx, hx]) {
    b.box(cx + dx, 0, zz, 1.2, H, 1.2, red);
    b.box(cx + dx, 0, zz, 1.9, 0.95, 3.2, dark, { top: 0x55606c });
    addRect(cx + dx - 0.95, zz - 1.6, cx + dx + 0.95, zz + 1.6, 'crane');
  }
  for (const zz of [zA, zB]) { b.box2(cx - hx - 0.7, H - 1.6, zz - 0.7, cx + hx + 0.7, H, zz + 0.7, red, {}); b.box2(cx - hx, 10, zz - 0.45, cx + hx, 10.9, zz + 0.45, red, {}); }
  for (const dx of [-hx, hx]) { b.box2(cx + dx - 0.6, H - 1.6, zA, cx + dx + 0.6, H, zB, red, {}); b.tube([[cx + dx, 1.2, zA], [cx + dx, H - 2, zB]], 0.17, 4, red); b.tube([[cx + dx, 1.2, zB], [cx + dx, H - 2, zA]], 0.17, 4, red); }
  const bt = H + 0.2, zBack = zA - 15; // стрела: от задней консоли над площадкой до кончика над водой (вода — к югу, +z)
  for (const dx of [-2.1, 2.1]) b.box2(cx + dx - 0.45, bt, zBack, cx + dx + 0.45, bt + 2.2, zTip, cream, { top: shade(cream, 1.04) });
  for (let z = zBack + 1; z < zTip - 3; z += 6) b.box2(cx - 2.1, bt + 1.7, z - 0.2, cx + 2.1, bt + 2.05, z + 0.2, cream, {});
  b.box2(cx - 3.4, bt, zA - 7, cx + 3.4, bt + 4.6, zA + 1, cream, { top: 0xffe6cc });
  b.box2(cx - 3.45, bt + 3.4, zA - 7.05, cx + 3.45, bt + 3.95, zA + 1.05, red, { f: SIDES });
  const ap = [cx, bt + 13.5, zB - 1];
  for (const dx of [-2.1, 2.1]) {
    b.tube([[cx + dx, bt + 2.2, zB + 3], ap], 0.24, 4, red); b.tube([[cx + dx, bt + 2.2, zB - 5], ap], 0.24, 4, red);
    b.tube([ap, [cx + dx, bt + 2.2, zTip - 4]], 0.08, 3, dark); b.tube([ap, [cx + dx, bt + 2.2, zBack + 1]], 0.08, 3, dark);
  }
  const tz = zTip - 8 - R() * 14, hy = 16.5 + R() * 4;
  b.box2(cx - 1.7, bt - 1.0, tz - 1.9, cx + 1.7, bt + 2.6, tz + 1.9, dark, { top: 0x4a505a });
  b.box2(cx - 1.4, bt - 3.6, tz - 4.8, cx + 1.4, bt - 0.4, tz - 2.2, cream, {}); b.box2(cx - 1.42, bt - 2.8, tz - 4.82, cx + 1.42, bt - 1.0, tz - 2.18, 0x2f6f7c, { f: SIDES, g: GW[2] });
  for (const dx of [-0.9, 0.9]) b.tube([[cx + dx, bt - 1.0, tz], [cx + dx, hy + 3.4, tz]], 0.05, 3, dark);
  b.box2(cx - 6.25, hy + 2.6, tz - 1.35, cx + 6.25, hy + 3.4, tz + 1.35, 0xf2c94a, {});
  CONT.list.push({ x: cx, y: hy, z: tz, a: R() < 0.5 ? 0 : Math.PI, col: CCOL[R.int(0, CCOL.length - 1)] });
  const ch = world.at(cx, zB);
  b.box(ap[0], ap[1] - 0.2, ap[2], 0.55, 0.55, 0.55, 0xff4a3a, { g: GN(0.6) }); halo(ch.halo, ap[0], ap[1] + 0.2, ap[2], 3.4, 0xff4a3a);
  for (const zz of [zTip - 7, zB + 2]) { glowQuad(ch.halo, cx, bt - 0.5, zz, 3.6, 0xfff0d0); pool(ch.halo, cx, zz, 20, 0x8a7a50, 0.03); }
}

// ---------- порт ----------
// Бетонная площадка южнее Портового шоссе: склад и контора у въездов, штабеля контейнеров, причал с кранами и контейнеровозом,
// трамплин через канал на соседний причал («Прыжок в порту»).
export const PORT_SPOTS = {};
export function buildPort(world) {
  const R = rng(4711), P = PORT, D = DOCK;
  for (const A of [P, D]) tiles(world, 'pave', A.x0, A.z0, A.x1, A.z1, 0, PS, CONC);
  // края: набережная острова — на севере (стенку острова рисует земля), вода — с запада, юга и востока; между причалами — канал
  quay(world, [P.x0, P.z0], [P.x0, P.z1], [-1, 0], 0); quay(world, [P.x0, P.z1], [P.x1, P.z1], [0, 1], 0); quay(world, [P.x1, P.z1], [P.x1, P.z0], [1, 0], 0);
  quay(world, [D.x0, D.z0], [D.x0, D.z1], [-1, 0], 0); quay(world, [D.x0, D.z1], [D.x1, D.z1], [0, 1], 0); quay(world, [D.x1, D.z1], [D.x1, D.z0], [1, 0], 0);
  // бордюрная ступенька от набережной острова вниз к бетону (там, где нет въезда)
  for (const A of [P, D]) for (let x = A.x0; x < A.x1 - 0.01; x += 24) { const xa = Math.min(A.x1, x + 24), b = world.at((x + xa) / 2, A.z0).main; face(b, [x, A.z0], [xa, A.z0], 0, CURB, [0, 1], C.curbSide); }
  // кромки: жёлтый колесоотбойник (в воду не съехать), кроме места трамплина
  const zA = P.z1 - 18.5, zB = P.z1 - 4.5, rz = (zA + zB) / 2; // рельсы кранов; между ними — проезд и разгон к трамплину
  wheelStop(world, [P.x0 + 0.6, P.z0 + 1], [P.x0 + 0.6, P.z1 - 0.6]); wheelStop(world, [P.x0 + 0.6, P.z1 - 0.6], [P.x1 - 0.6, P.z1 - 0.6]);
  wheelStop(world, [P.x1 - 0.6, P.z1 - 0.6], [P.x1 - 0.6, rz + 3.2]); wheelStop(world, [P.x1 - 0.6, rz - 3.2], [P.x1 - 0.6, P.z0 + 1]);
  wheelStop(world, [D.x0 + 0.6, P.z0 + 1], [D.x0 + 0.6, rz - 5]); wheelStop(world, [D.x0 + 0.6, rz + 5], [D.x0 + 0.6, D.z1 - 0.6]);
  wheelStop(world, [D.x0 + 0.6, D.z1 - 0.6], [D.x1 - 0.6, D.z1 - 0.6]); wheelStop(world, [D.x1 - 0.6, D.z1 - 0.6], [D.x1 - 0.6, D.z0 + 1]);
  for (const zz of [zA, zB]) mark(world, P.x0 + 1, zz - 0.18, P.x1 - 1, zz + 0.18, 0x6a6470, 0.012);
  // полоса разгона: жёлтые шевроны к трамплину
  for (let x = P.x0 + 30; x < P.x1 - 14; x += 9) { const b = world.at(x, rz).main; flat(b, [x, rz - 1.6], [x + 1.2, rz - 1.6], [x + 2.6, rz], [x + 1.4, rz], 0.014, 0xffc93a); flat(b, [x + 1.4, rz], [x + 2.6, rz], [x + 1.2, rz + 1.6], [x, rz + 1.6], 0.014, 0xffc93a); }
  // трамплин через канал: с западного причала на восточный
  buildRamp(world, { x: P.x1 - 8.2, z: rz, a: Math.PI / 2, y: 0, id: 'port', l: 7.2, h: 1.55, w: 5.2 });
  PORT_SPOTS.ramp = { x: P.x1 - 40, z: rz }; PORT_SPOTS.land = { x: D.x0 + 22, z: rz };
  // краны над причалом и контейнеровоз за ним (корма у западного края)
  const SHM = MODELS['pt-ship'], shipZ = P.z1 + 14;
  if (SHM) placeModel(world, 'pt-ship', 1, P.x0 + 86 + 6.32, shipZ, { y: SHIP_Y, collide: false });
  addRect(P.x0 + 4, P.z1 + 2.5, P.x0 + 94, P.z1 + 25, 'ship');
  for (const cx of [P.x0 + 30, P.x0 + 74]) crane(world, cx, zA, zB, shipZ + 6, R);
  // склад и контора порта — у северного края, лицом к площадке (на юг)
  const WHM = MODELS['pt-warehouse'], OFM = MODELS['pt-office'];
  let whX1 = P.x0 + 4;
  if (WHM) { const cx = P.x0 + 6 - WHM.wall[0], S = placeModel(world, 'pt-warehouse', 0, cx, P.z0 + 3 + (WHM.wall[3] - WHM.wall[1])); whX1 = S.rect[2]; PORT_SPOTS.export = { x: cx, z: S.rect[3] + 5 }; }
  if (OFM) { const cx = P.x1 - 12 + OFM.wall[0], S = placeModel(world, 'pt-office', 0, cx, P.z0 + 3 + (OFM.wall[3] - OFM.wall[1])); PORT_SPOTS.office = { x: cx, z: S.rect[3] + 3 }; }
  // штабеля контейнеров: ряды вдоль x между складом и причалом, с проездами (напротив въездов и поперёк)
  const rows = []; for (let k = 0; k < 4; k++) rows.push(P.z0 + 34 + k * 2.74); for (let k = 0; k < 4; k++) rows.push(P.z0 + 34 + 4 * 2.74 + 7 + k * 2.74);
  const drives = (MAIN.drives || []).filter(d => !d.north).map(d => (d.x0 + d.x1) / 2);
  for (let x = P.x0 + 9; x + 12.2 < P.x1 - 10; x += 13.4) {
    if (drives.some(dx => Math.abs(x + 6.1 - dx) < 10.5)) continue; // проезд от въезда к причалу
    for (const z of rows) { if (R() < 0.14) continue; stackAt(x + 6.1, z + 1.22, R.int(1, 4), R); }
  }
  // тягачи (модель из «Такси»)
  if (MODELS['pt-truck']) for (const [x, z, q] of [[P.x0 + 70, P.z0 + 26, 1], [P.x0 + 118, rz - 12.5, 3], [D.x0 + 14, D.z0 + 18, 0]]) { const m = MODELS['pt-truck']; placeModel(world, 'pt-truck', q, x + (q === 1 ? m.wall[3] : q === 3 ? -m.wall[3] : 0), z + (q === 0 ? m.wall[3] : 0), { tag: 'cont' }); }
  // восточный причал: штабеля у северного края, место приземления свободно
  for (let k = 0; k < 3; k++) { stackAt(D.x0 + 12 + k * 13.4, D.z0 + 34, R.int(1, 3), R); if (k < 2) stackAt(D.x0 + 12 + k * 13.4, D.z0 + 37, R.int(1, 2), R); }
  stackAt(D.x1 - 6, rz - 16, 2, R, true); stackAt(D.x1 - 6, rz + 5, 3, R, true);
  // прожекторы
  for (const x of [P.x0 + 52, P.x0 + 104, P.x1 - 22]) mast(world, x, zA - 4.2);
  mast(world, D.x0 + 30, D.z0 + 24); mast(world, P.x0 + 50, P.z0 + 28);
  // люди порта
  for (let k = 0; k < 5; k++) world.person(P.x0 + 40 + k * 21 + R.range(-2, 2), P.z0 + 27 + R.range(-1.5, 1.5), R() * 6, k % 2 ? { top: 0x3f86c8, hat: 'cap', hatCol: 0xf2b13a, y: 0 } : { top: 0xf2b13a, y: 0 });
}

// ---------- пляж ----------
// Песок с уклоном к воде вдоль всего восточного берега Бич-Айленда; зонты, шезлонги, вышки спасателей, волейбол, бар и пирс.
export function buildBeach(world) {
  const R = rng(321), B = BEACH, x0 = B.x0, x1 = B.x1, z0 = B.z0, z1 = B.z1, xm = x0 + B.dry;
  const n = Math.ceil((z1 - z0) / 36), st = (z1 - z0) / n, s = 1 / 5, yE = WATER_Y - 0.35, ym = sandY(B, xm);
  for (let i = 0; i < n; i++) {
    const za = z0 + i * st, zb = za + st, tb = world.at((x0 + x1) / 2, (za + zb) / 2).grain;
    tb.quad([x0, CURB - 0.02, zb], [xm, ym, zb], [xm, ym, za], [x0, CURB - 0.02, za], [x0 * s, zb * s], [xm * s, zb * s], [xm * s, za * s], [x0 * s, za * s], C.sand);
    tb.quad([xm, ym, zb], [x1, yE, zb], [x1, yE, za], [xm, ym, za], [xm * s, zb * s], [x1 * s, zb * s], [x1 * s, za * s], [xm * s, za * s], C.sandWet);
  }
  { const b = world.at(x0 + 6, z0).main; b.box2(x0, WATER_Y - 1, z0 - 0.4, xm + 2, CURB - 0.1, z0, C.quay, { f: 51 }); const b2 = world.at(x0 + 6, z1).main; b2.box2(x0, WATER_Y - 1, z1, xm + 2, CURB - 0.1, z1 + 0.4, C.quay, { f: 51 }); }
  addRect(x0, z0 - 0.5, xm + 4, z0, 'wall'); addRect(x0, z1, xm + 4, z1 + 0.5, 'wall');
  // выходы на пляж — напротив улиц: там в ограждении набережной разрыв (широкий: на песок можно выехать)
  const exits = [1, 2, 3, 4, 5].map(j => HZ[j]), gaps = exits.map(z => [z - 5.5, z + 5.5]);
  const yAt = x => sandY(B, x);
  // пирс в океан напротив бульвара Заката: настил на сваях, в конце — беседка с фонарём
  const pz = HZ[2], PIER = addLand({ id: 'pier', surf: 'wood', x0: xm - 6, x1: x1 + 34, z0: pz - 3.2, z1: pz + 3.2 });
  {
    for (let x = PIER.x0; x < PIER.x1 - 0.01; x += 20) { const xa = Math.min(PIER.x1, x + 20), ch = world.at((x + xa) / 2, pz); ch.wood.rect(x, PIER.z0, xa, PIER.z1, CURB, 1 / 4, 0xffffff); ch.main.box2(x, CURB - 0.3, PIER.z0, xa, CURB - 0.01, PIER.z1, C.woodDark, { f: 59 }); }
    for (let x = PIER.x0 + 3; x < PIER.x1; x += 6.5) for (const dz of [-2.6, 2.6]) world.at(x, pz).main.cyl(x, WATER_Y - 1.5, pz + dz, 0.22, 0.22, CURB - 0.3 - WATER_Y + 1.5, 6, C.woodDark, { cap: false });
    for (const dz of [-3.0, 3.0]) { for (let x = xm + 6; x < PIER.x1 - 0.5; x += 3.2) { const b = world.at(x, pz).main; b.box(x, CURB, pz + dz, 0.14, 1.0, 0.14, 0xfff6ea); } for (let x = xm + 6; x < PIER.x1 - 3; x += 20) { const xa = Math.min(PIER.x1 - 0.5, x + 20), b = world.at((x + xa) / 2, pz).main; b.box2(x, CURB + 0.92, pz + dz - 0.06, xa, CURB + 1.02, pz + dz + 0.06, 0xfff6ea, {}); b.box2(x, CURB + 0.45, pz + dz - 0.04, xa, CURB + 0.52, pz + dz + 0.04, 0xfff6ea, {}); } addRect(xm + 6, pz + dz - 0.12, PIER.x1, pz + dz + 0.12, 'rail'); }
    addRect(PIER.x1 - 0.2, PIER.z0, PIER.x1 + 0.1, PIER.z1, 'rail');
    const ex = PIER.x1 - 4.5, ch = world.at(ex, pz), b = ch.main; // беседка в конце
    for (const [dx, dz] of [[-2.4, -2.4], [2.4, -2.4], [2.4, 2.4], [-2.4, 2.4]]) b.box(ex + dx, CURB, pz + dz, 0.2, 2.9, 0.2, 0xfff6ea);
    b.box(ex, CURB + 2.9, pz, 6.0, 0.16, 6.0, 0xfff6ea); b.cyl(ex, CURB + 3.06, pz, 3.9, 0.3, 1.5, 4, 0xff7fa0, {}); b.ball(ex, CURB + 4.7, pz, 0.26, 0.3, 0.26, C.lamp, { ws: 8, hs: 5, g: GL(1) });
    halo(ch.halo, ex, CURB + 4.7, pz, 3, 0xffd9a0); pool(ch.halo, ex, pz, 12, 0x8a6030, CURB + 0.03);
    for (let x = xm + 12; x < PIER.x1 - 10; x += 18) { const c2 = world.at(x, pz); c2.main.cyl(x, CURB, pz - 2.9, 0.06, 0.05, 3.2, 5, C.lampPost, { cap: false }); c2.main.ball(x, CURB + 3.3, pz - 2.9, 0.2, 0.22, 0.2, C.lamp, { ws: 6, hs: 4, g: GL(1) }); halo(c2.halo, x, CURB + 3.3, pz - 2.9, 1.8, 0xffd9a0); pool(c2.halo, x, pz, 8, 0x805a2c, CURB + 0.03); }
    world.person(ex + 1.2, pz + 1.0, -1.4, { y: CURB, top: 0xfff6ea, hat: 'straw' }); world.person(ex - 1.5, pz - 0.8, 1.9, { y: CURB, legs: 'dress', top: 0xff8fa8 });
  }
  // зонты, шезлонги, полотенца, люди
  const uc = [[0xff8fa8, 0xfff6ea], [0x8fd9bb, 0xfff6ea], [0xffc94a, 0xfff6ea], [0xff7f66, 0xfff0d6], [0x6fb8e0, 0xfff6ea]];
  const free = (x, z, r) => !exits.some(e => Math.abs(z - e) < 5.5 + r) && Math.abs(z - pz) > 6 + r;
  // бар под соломенной крышей и вышки спасателей
  const bars = [HZ[2] + 24, HZ[4] + 30];
  for (const bz of bars) {
    const bx = x0 + 9.2, by = yAt(bx) - CURB;
    const BS = MODELS['lm-beach'] ? placeModel(world, 'lm-beach', 0, bx, bz + MODELS['lm-beach'].wall[3], { y: by }) : null;
    if (BS) { pool(world.at(bx, bz).halo, bx, bz, 11, 0x7a5a28, CURB + by + 0.03); world.person(bx + 0.2, bz - 0.2, 0.6, { y: CURB + by, top: 0xfff6ea, bottom: 0x2a2230, hat: 'straw', apron: 0xfff6ea }); world.person(bx + 3.5, bz + 2.4, -2.2, { beach: true, y: CURB + by, legs: 'shorts', top: 0xff5a8a }); }
  }
  const towers = [HZ[1] + 26, HZ[3] + 30, HZ[5] - 28];
  for (const tz of towers) {
    const lx = x0 + 15, ch = world.at(lx, tz), b = ch.main, y = yAt(lx) - 0.02;
    for (const [sx, sz] of [[-1.3, -1.3], [1.3, -1.3], [1.3, 1.3], [-1.3, 1.3]]) b.box(lx + sx, y, tz + sz, 0.16, 2.2, 0.16, 0xfff6ea);
    b.box(lx, y + 2.2, tz, 3.6, 0.16, 3.6, 0xfff6ea); b.box(lx - 0.2, y + 2.36, tz - 0.2, 2.5, 2.0, 2.5, 0xff9fb0, { top: 0xffd84a });
    b.box(lx - 0.2, y + 4.36, tz - 0.2, 3.1, 0.14, 3.1, 0xffd84a); b.box(lx - 0.2, y + 2.36, tz - 0.2, 2.56, 0.5, 2.56, 0x8fd9bb, { f: 51 });
    b.qn([lx + 1.06, y + 3.1, tz + 0.7], [lx + 1.06, y + 3.1, tz - 1.0], [lx + 1.06, y + 3.9, tz - 1.0], [lx + 1.06, y + 3.9, tz + 0.7], 1, 0, 0, C.glass, GW[4]);
    b.quad([lx + 1.8, y + 2.2, tz + 2.6], [lx + 1.8, y + 2.2, tz + 1.8], [lx + 4.6, y, tz + 1.8], [lx + 4.6, y, tz + 2.6], 0xfff6ea);
    b.cyl(lx - 1.4, y + 4.5, tz - 1.4, 0.03, 0.03, 1.6, 4, 0xe9e2d8); b.leaf([lx - 1.4, y + 6.1, tz - 1.4], [lx - 1.4, y + 5.5, tz - 1.4], [lx - 0.4, y + 5.8, tz - 1.3], 0xe8352f, 0xe8352f, 0xe8352f, 0, 0, 0.5);
    addRect(lx - 1.5, tz - 1.5, lx + 1.5, tz + 1.5, 'tower');
    world.person(lx + 0.5, tz + 1.3, 1.2, { beach: true, y: y + 2.36, top: 0xe8352f, legs: 'shorts', bottom: 0xe8352f, glasses: true });
  }
  const taken = (x, z) => bars.some(bz => Math.hypot(x - (x0 + 9.2), z - bz) < 8) || towers.some(tz => Math.hypot(x - (x0 + 15), z - tz) < 5);
  const N = Math.round((z1 - z0) / 8.2);
  for (let i = 0; i < N; i++) {
    const ux = x0 + R.range(4, 19), uz = z0 + 5 + i * ((z1 - z0 - 10) / (N - 1)) + R.range(-1.5, 1.5);
    if (!free(ux, uz, 2.5) || taken(ux, uz)) continue;
    const ch = world.at(ux, uz), b = ch.main, y = yAt(ux) - 0.02, c = uc[i % 5];
    umbrella(b.prop || b, ux, y, uz, 1.55, 2.3, c[0], c[1], i); if (b.prop) BEACH_UMB.push([ux, y, uz, i * 0.7, i % 5]);
    b.stamp(PROTO.lounger[i % 3], ux + 1.2, y, uz + 0.8, Math.PI / 2 + R.range(-0.3, 0.3));
    if (i % 2) b.stamp(PROTO.lounger[(i + 1) % 3], ux + 1.3, y, uz - 0.9, Math.PI / 2 + R.range(-0.3, 0.3));
    else { const tc = R.pick([0xff5a8a, 0x4fa8b8, 0xffc94a, 0xfff6ea]); flat(b, [ux + 0.6, uz - 1.5], [ux + 2.5, uz - 1.4], [ux + 2.5, uz - 0.5], [ux + 0.6, uz - 0.6], y + 0.03, tc); }
    if (i % 3 !== 2) world.person(ux + 1.2, uz + 0.8, Math.PI / 2, { beach: true, pose: 'lie', y: y + 0.32, legs: 'shorts', top: R.pick([0xff5a8a, 0x4fa8b8, 0xfff6ea, 0xffc94a]) });
    if (i % 2 === 1) world.person(ux + R.range(3, 6), uz + R.range(-2, 2), R() * 6.28, { beach: true, y: yAt(ux + 4) - 0.05, legs: 'shorts', hat: R() < 0.4 ? 'straw' : null }); // этап 6: людей на пляже вдвое больше
    if (i % 4 === 3) world.person(ux - 1.2, uz + R.range(-1, 1), R() * 6.28, { beach: true, pose: 'sit', y: y + 0.02, legs: 'shorts', top: R.pick([0xff5a8a, 0x4fa8b8, 0xfff6ea, 0xffc94a, 0x62f0b4]) });
    if (i % 5 === 2) b.ball(ux + 3.2, y + 0.3, uz + 1.6, 0.3, 0.3, 0.3, 0xfff6ea, { ws: 8, hs: 5, col2: 0xff5a8a });
  }
  // волейбол
  for (const vz of [HZ[3] - 26, HZ[5] + 24]) { const vx = x0 + 13, b = world.at(vx, vz).main, y = yAt(vx) - 0.1; b.cyl(vx, y, vz - 4.5, 0.06, 0.06, 2.5, 5, 0xfff6ea); b.cyl(vx, y, vz + 4.5, 0.06, 0.06, 2.5, 5, 0xfff6ea); b.quad([vx, y + 1.5, vz + 4.5], [vx, y + 1.5, vz - 4.5], [vx, y + 2.45, vz - 4.5], [vx, y + 2.45, vz + 4.5], 0xfff6ea); b.quad([vx, y + 1.5, vz - 4.5], [vx, y + 1.5, vz + 4.5], [vx, y + 2.45, vz + 4.5], [vx, y + 2.45, vz - 4.5], 0xfff6ea);
    world.person(vx - 3, vz - 1, 1.5, { beach: true, y, legs: 'shorts', top: 0xff5a8a }); world.person(vx + 3.2, vz + 1.5, -1.6, { beach: true, y, legs: 'shorts', top: 0x62f0b4 }); world.person(vx + 2.5, vz - 2.5, -1.2, { beach: true, y, legs: 'shorts', top: 0xffc94a }); }
  // пальмы вдоль набережной и доски для сёрфа
  for (let pzz = z0 + 10, k = 0; pzz < z1 - 8; pzz += 21, k++) { if (!free(x0 + 1.6, pzz, 1.5)) continue; world.at(x0 + 1.6, pzz).main.stamp(PROTO.palms[k % 5], x0 + 1.6, CURB - 0.05, pzz, k, 1.1); addCircle(x0 + 1.6, pzz, 0.35, 'palm'); }
  { const bx = x0 + 2.4, bz = HZ[2] + 12, b = world.at(bx, bz).main; [0xff5a8a, 0x62f0b4, 0xffd84a, 0x6fb8e0].forEach((c, i) => { b.at(bx, CURB - 0.05, bz + i * 0.7, 0.1 * i); b.push(new THREE.Matrix4().makeRotationZ(0.16)); b.ball(0, 1.05, 0, 0.07, 1.1, 0.28, c, { ws: 6, hs: 6 }); b.pop(); b.pop(); }); b.box(bx - 0.25, CURB - 0.05, bz + 1.05, 0.1, 1.0, 2.6, 0x9a6a48, {}); }
  return { gaps };
}

// ---------- марина ----------
// Причалы яхт-клуба на Бич-Айленде со стороны залива: настил на сваях, яхты и катера у пальцев причала.
export const MARINA = { boats: [] };
export function buildMarina(world) {
  const R = rng(808), zc = HZ[0] + 46, xw = EAST.x0;
  const main = addLand({ id: 'marina', surf: 'wood', x0: xw - 58, x1: xw, z0: zc - 2.6, z1: zc + 2.6 });
  const fingers = [];
  for (let k = 0; k < 3; k++) { const fx = xw - 14 - k * 17; fingers.push(addLand({ id: 'marina', surf: 'wood', x0: fx - 1.5, x1: fx + 1.5, z0: zc + 2.6, z1: zc + 22 })); fingers.push(addLand({ id: 'marina', surf: 'wood', x0: fx - 1.5, x1: fx + 1.5, z0: zc - 22, z1: zc - 2.6 })); }
  for (const A of [main, ...fingers]) {
    const ch = world.at((A.x0 + A.x1) / 2, (A.z0 + A.z1) / 2);
    ch.wood.rect(A.x0, A.z0, A.x1, A.z1, CURB, 1 / 4, 0xffffff); ch.main.box2(A.x0, CURB - 0.28, A.z0, A.x1, CURB - 0.01, A.z1, C.woodDark, { f: 59 });
    const hz = A.x1 - A.x0 > A.z1 - A.z0, L = hz ? A.x1 - A.x0 : A.z1 - A.z0;
    for (let s = 2; s < L; s += 6) for (const d of [-1, 1]) { const x = hz ? A.x0 + s : (A.x0 + A.x1) / 2 + d * (A.x1 - A.x0) / 2 * 0.86, z = hz ? (A.z0 + A.z1) / 2 + d * (A.z1 - A.z0) / 2 * 0.86 : A.z0 + s; ch.main.cyl(x, WATER_Y - 1.5, z, 0.18, 0.18, CURB + 0.5 - WATER_Y + 1.5, 6, C.woodDark, {}); }
  }
  // яхты и катера у пальцев: нос — к главному причалу
  const ids = ['bt-yacht', 'bt-sail', 'bt-motor', 'bt-motor', 'bt-sail', 'bt-yacht'];
  fingers.forEach((F, i) => {
    const south = F.z0 > zc, fx = (F.x0 + F.x1) / 2;
    for (const side of [-1, 1]) { if (R() < 0.2) continue; const id = ids[(i * 2 + (side > 0 ? 1 : 0)) % ids.length], m = MODELS[id]; if (!m) continue;
      const bz = south ? zc + 12 + R.range(-1, 1) : zc - 12 + R.range(-1, 1), bx = fx + side * (1.5 + m.W / 2 + 0.5);
      MARINA.boats.push(placeProp(id, bx, WATER_Y, bz, south ? Math.PI : 0, 1, { bob: true, ph: R() * 6, side })); addRect(bx - m.W / 2, bz - 3, bx + m.W / 2, bz + 3, 'boat'); }
  });
  // фонари и люди на причале
  for (let x = xw - 8; x > xw - 56; x -= 16) { const ch = world.at(x, zc); ch.main.cyl(x, CURB, zc - 2.3, 0.06, 0.05, 3.2, 5, C.lampPost, { cap: false }); ch.main.ball(x, CURB + 3.3, zc - 2.3, 0.2, 0.22, 0.2, C.lamp, { ws: 6, hs: 4, g: GL(1) }); halo(ch.halo, x, CURB + 3.3, zc - 2.3, 1.8, 0xffd9a0); pool(ch.halo, x, zc, 8, 0x805a2c, CURB + 0.03); }
  world.person(xw - 20, zc + 0.8, 1.2, { y: CURB, top: 0xfff6ea, hat: 'cap', hatCol: 0x3f8f86 }); world.person(xw - 44, zc - 0.6, -0.8, { y: CURB, legs: 'shorts', top: 0x62f0b4 });
  return { gaps: [[zc - 3.4, zc + 3.4]] };
}
