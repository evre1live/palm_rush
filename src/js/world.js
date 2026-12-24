// Контейнер города: геометрия копится по кускам (чанкам) и в конце превращается в сетки.
import * as THREE from 'three';
import { Batch, TBatch } from './geom.js';
import { makeMain, makeDepth, makeTex, TEX, U, addKeepA, billPatch, seeWrap } from './gfx.js';
import { placeholder } from './sites.js';
import { RoomBatch, roomMat } from './rooms.js';
import { Grove } from './grove.js';

const CX = 37.5, CZ = 38;

export class World {
  constructor(atlas) {
    this.atlas = atlas;
    this.chunks = new Map();
    this.group = new THREE.Group();
    this.mats = null;
    this.nightMats = [];
    this.stats = { tris: 0, meshes: 0 };
    this.statics = [];   // неподвижные люди (сидят, стоят, лежат)
    this.wetK = 0.5;      // сила отражений огней в асфальте (вечером; в дождь будет больше) — этап 6: было 0,42
    this.lmK = 1;         // сила ночного света фонарей и неона на земле и стенах
    this.boats = [];
    this.sites = [];      // знаковые места моделями (см. sites.js)
    this.caps = [];       // запасные версии из кода для моделей Tripo (см. capture)
    this.grove = new Grove(); // деревья, пальмы, кусты и горшки — копиями (этапы 27 и 28)
    this.units = new Grove(); // детали фасадов — копиями (этап 28, units.js)
    this.lod = [];        // куски слоёв города с серединой и радиусом: в видах с перспективой дальние мелочи прячутся (lodPass)
  }
  // Запасная версия из кода, пока модель Tripo в пути или если она не пришла: всё, что строится через возвращённый «мир»,
  // копится в своём наборе слоёв, а в finalize становится отдельной группой сеток (cap.group) — её можно убрать целиком.
  capture() {
    const c = this.mkChunk('cap' + this.caps.length); this.caps.push(c);
    const w = Object.create(this); w.at = () => c; w.cap = c;
    return w;
  }
  mkChunk(k) {
    return { k, main: new Batch(), fine: new Batch(), far: new Batch(), room: new RoomBatch(), road: new TBatch(), hwy: new TBatch(), tile: new TBatch(), pave: new TBatch(), grain: new TBatch(), grass: new TBatch(), roof: new TBatch(), wood: new TBatch(), sign: new TBatch(), decal: new TBatch(), neon: new TBatch(), nglow: new TBatch(), halo: new TBatch(), wet: new TBatch() };
  }
  person(x, z, a, o = {}) { this.statics.push({ x, z, a, y: o.y, pose: o.pose || 'stand', ...o }); }
  key(x, z) { return Math.floor((x + 150) / CX) + ',' + Math.floor((z + 114) / CZ); }
  at(x, z) {
    const k = this.key(x, z);
    let c = this.chunks.get(k);
    if (!c) { c = this.mkChunk(k); c.prop = new Batch(); c.main.prop = c.prop; c.main.grove = c.fine.grove = this.grove; this.chunks.set(k, c); } // prop — мелочи улиц из кода (этап 11.9, streetprops.js)
    return c;
  }
  makeMaterials() {
    const a = this.atlas.tex;
    this.mats = {
      main: makeMain(), depth: makeDepth(),
      road: makeTex(TEX.asphalt, { wet: 1 }), hwy: makeTex(TEX.asphalt, { wet: 1 }), tile: makeTex(TEX.tile, { wet: 2, walk: true }), pave: makeTex(TEX.pave, { wet: 2 }), grain: makeTex(TEX.grain, { wet: 3 }), grass: makeTex(TEX.grass), roof: makeTex(TEX.roof), wood: makeTex(TEX.wood, { wet: 3 }),
      room: roomMat(),
      sign: makeTex(a, { alphaTest: 0.4 }),
      decal: makeTex(a, { transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
      // вывески и ореолы на домах тоже расступаются перед героем (seeWrap)
      neon: seeWrap(new THREE.MeshBasicMaterial({ map: a, transparent: true, depthWrite: false, toneMapped: false, vertexColors: true }), 'neon'),
      nglow: seeWrap(addKeepA(new THREE.MeshBasicMaterial({ map: a, transparent: true, fog: false, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending, vertexColors: true })), 'nglow'),
      halo: seeWrap(billPatch(addKeepA(new THREE.MeshBasicMaterial({ map: TEX.glow, transparent: true, fog: false, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending, vertexColors: true }))), 'halo'),
      // отражения огней в вечернем асфальте и в воде
      wet: addKeepA(new THREE.MeshBasicMaterial({ map: TEX.streak, transparent: true, fog: false, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending, vertexColors: true, color: 0x000000 })),
    };
    return this.mats;
  }
  // превратить накопленное в сетки
  finalize() {
    const M = this.mats || this.makeMaterials();
    const cfg = {
      // fine — мелкие детали показательной улицы (этап 23): вдали их заменяет слой far; room — окна с комнатами
      main: { cast: true, recv: true, depth: true }, fine: { cast: true, recv: true, depth: true }, far: { cast: true, recv: true, depth: true }, room: {}, prop: { cast: true, recv: true, depth: true }, road: { recv: true }, hwy: { recv: true }, tile: { recv: true }, pave: { recv: true }, grain: { recv: true }, grass: { recv: true }, wood: { recv: true, cast: true },
      roof: { cast: true, recv: true, depth: true }, sign: { recv: true }, decal: { recv: true, order: 2 }, wet: { order: 3 }, neon: { order: 5 }, nglow: { order: 6 }, halo: { order: 7 },
    };
    for (const c of [...this.chunks.values(), ...this.caps]) {
      const into = c.k.startsWith('cap') ? (c.group = new THREE.Group()) : this.group;
      if (into !== this.group) { c.group.name = c.k; this.group.add(c.group); }
      for (const name of Object.keys(cfg)) {
        const b = c[name]; if (!b || !b.pos.length) continue;
        const mesh = new THREE.Mesh(b.build(), M[name] || M.main);
        const f = cfg[name];
        mesh.castShadow = !!f.cast; mesh.receiveShadow = !!f.recv;
        if (f.depth) mesh.customDepthMaterial = M.depth;
        if (f.order) mesh.renderOrder = f.order;
        mesh.matrixAutoUpdate = false; mesh.name = name + ':' + c.k;
        into.add(mesh); { const bs = mesh.geometry.boundingSphere; this.lod.push({ m: mesh, x: bs.center.x, z: bs.center.z, r: bs.radius, k: name }); } if (name === 'far') mesh.visible = false; // в классике деталь видна всегда, замена не нужна
        if (name === 'halo') (this.haloMesh || (this.haloMesh = {}))[c.k] = mesh; // ореолы фонарей гаснут поштучно (этап 12, lampLight)
        this.stats.tris += b.tris; this.stats.meshes++;
        c[name] = null;
      }
    }
    { const by = {}; for (const L of this.lod) if (L.k === 'fine') by[L.m.name.slice(5)] = L; for (const L of this.lod) if (L.k === 'far') { const q = by[L.m.name.slice(4)]; if (q) { L.x = q.x; L.z = q.z; L.r = q.r; } } } // замена вдали меряется той же серединой, что и деталь
    this.chunks.clear(); this.grove.build(this.group, M.main, M.depth); this.units.build(this.group, M.main, M.depth); // копии (grove.js, units.js)
    for (const S of this.sites) if (!S.mesh && !S.ph) { if (S.cap && S.cap.group) { S.ph = S.cap.group; continue; } S.ph = placeholder(S, M.main, M.depth); this.group.add(S.ph); this.stats.meshes++; }
  }
  // сбитый фонарь гаснет (этап 12): его ореол — вершины rec.i0…rec.i1 слоя halo своего куска; цвет в ноль (слой складывает свет), потом — обратно
  lampLight(rec, on) {
    const m = this.haloMesh && this.haloMesh[rec.k]; if (!m || rec.i1 <= rec.i0) return false;
    const A = m.geometry.attributes.color, a = A.array, i0 = rec.i0 * 3, i1 = rec.i1 * 3;
    if (!on) { if (!rec.col) rec.col = a.slice(i0, i1); a.fill(0, i0, i1); } else if (rec.col) a.set(rec.col, i0);
    A.needsUpdate = true; return true;
  }
  // Виды с перспективой (этап 11.1) видят город далеко: куски слоёв прячутся по расстоянию от камеры — мелочи (вывески, наклейки, неон)
  // раньше, земля и дома — у дымки. Ореолы днём не видны — их и не рисуем. cam = null — классический вид: всё как было.
  lodPass(cam, far, night) {
    if (!cam) { if (this.lodOn) { for (const L of this.lod) L.m.visible = !(this.propsOff && L.k === 'prop') && L.k !== 'far'; this.lodOn = false; } return; }
    this.lodOn = true;
    const cx = cam.position.x, cz = cam.position.z, D = this._lodD || (this._lodD = {});
    D.main = far * 0.9; D.fine = far * 0.21; D.room = far * 0.9; D.roof = far * 0.85; D.road = far * 0.72; D.hwy = far * 0.85; D.tile = far * 0.6; D.pave = far * 0.6; D.grass = far * 0.7; D.grain = far * 0.6; D.wood = far * 0.55;
    D.prop = this.propsOff ? -1 : far * 0.45; D.sign = far * 0.42; D.decal = far * 0.3; D.neon = far * 0.5; D.nglow = far * 0.5; D.halo = night > 0.12 ? far * 0.75 : -1; D.wet = -1;
    for (const L of this.lod) { if (L.k === 'far') { const q = Math.hypot(L.x - cx, L.z - cz) - L.r; L.m.visible = q >= D.fine && q < D.main; continue; } const d = D[L.k]; if (d === undefined) continue; L.m.visible = d > 0 && Math.hypot(L.x - cx, L.z - cz) - L.r < d; }
  }
  // мелочи улиц пришли моделями (streetprops.js): их версии из кода больше не рисуем
  hideProps() { this.propsOff = true; for (const L of this.lod) if (L.k === 'prop') L.m.visible = false; }
  // яркость неона и ореолов по времени суток
  setNight(n) {
    if (!this.mats) return;
    const M = this.mats;
    const hdr = U.uHdr.value, hk = 1 + (hdr - 1) * n, real = hdr > 1; // с обработкой кадра неон ярче белого и светится сам, рисованные ореолы приглушаются
    M.neon.color.setScalar((0.82 + 0.18 * n) * hk);
    M.nglow.color.setScalar((0.12 + 0.5 * n) * (real ? 0.5 : 1));
    M.halo.color.setScalar(Math.max(0, n * 1.1 - 0.1) * (real ? 0.8 : 1));
    const wetNow = U.uWet.value; // в дождь асфальт отражает огни вдвое-втрое сильнее, а зажигаются отражения раньше
    M.wet.color.setScalar(Math.max(0, n - 0.3 + 0.25 * wetNow) / 0.7 * this.wetK * (1 + 2.0 * wetNow) * (real ? 1 : 0.38) * (1 - 0.7 * Math.max(0, n - 0.5) * 2 * (1 - wetNow))); // без обработки кадра сложение цветов грубее — отражения слабее; ночью сухой асфальт блестит меньше, чем в дождь
    U.uNight.value = n;
    // свет фонарей и вывесок на земле и стенах зажигается к ночи (карта света, lightmap.js)
    const lk = Math.min(1, Math.max(0, (n - 0.4) / 0.5)); U.uLmK.value = lk * lk * (3 - 2 * lk) * this.lmK;
  }
}
