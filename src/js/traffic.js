// Встречные машины: едут по полосам, уступают на перекрёстках, тормозят перед игроком и пешеходами.
import * as THREE from 'three';
import { nodes, edges, armOffsets, SW, turnPath, edgeBack, edgePoint, dirAt } from './map.js';
import { TEX, U, addKeepA } from './gfx.js';
import { rng, Batch } from './geom.js';
import { carSolid, TRAFFIC_LOOKS, CARS } from './vehicles.js';
import { carMaterials, blobGeo, DYN, NIGHT_LIGHT } from './car.js';
import { model, carMat, repaint, sigUniforms, lampGlow, glassMat, GLASS_TINT, carSeats, lodOf } from './models.js';
import { C } from './config.js';

// модели из Tripo и цвета, в которые их красим (null — заводской цвет модели: розовый фургон «Flamingo Express», бирюзовый кабриолет…);
// порядок — как машины выходят на улицы
const LOOKS = [
  ['sedan', C.carPurple], ['hatch', C.carMint], ['van', null], ['conv', null], ['coupe', null], ['sedan', null], ['taxi', null],
  ['hatch', null], ['sedan', C.carCream], ['suv', 0x322c38], ['coupe', 0xfff0d6], ['conv', C.carPink], ['hatch', C.carBlue], ['sedan', 0xf5a8c8],
  ['wagon', null], ['noche', null], ['van', 0x7fb5d0], ['taxi', null], ['suv', 0xfff0d6], ['coupe', 0xff4f9a], ['sport', null], ['sport', 0xff8a3c],
  ['bus', null], ['amb', null], // городской автобус и скорая: редкие, но угнать можно и их
];

const other = (e, n) => e.a === n ? e.b : e.a;
// патрульные машины: какие по счёту в потоке. В спокойном режиме едут как все; «горячая» (c.hot) едет к игроку:
// по осевой, быстрее потока, не глядя на светофоры, — остальные машины прижимаются к обочине и не выезжают на перекрёсток
export const COPS = [3, 9, 14];
const BAR = [0x2a6cff, 0xff2a1a];
// объезд стоящего такси: сколько секунд оно должно простоять; как круто уходим вбок (метров вбок на метр хода, но не быстрее lat м/с);
// зазор между бортами; с какого расстояния начинаем манёвр; скорость рядом с такси
export const PASS = { wait: 3, k: 0.7, lat: 2.4, gap: 0.45, far: 30, vmax: 6.5 };
// мигалка: два огня над крышей и два пятна света на дороге (синий слева по ходу, красный справа — как на модели)
export function lightBar(H, cols = BAR) {
  const g = new THREE.Group(), mats = [];
  for (const big of [false, true]) cols.forEach((col, i) => {
    const sz = big ? 13 : 2.5, geo = new THREE.PlaneGeometry(sz, sz); geo.rotateX(-Math.PI / 2);
    const m = new THREE.Mesh(geo, addKeepA(new THREE.MeshBasicMaterial({ map: TEX.glow, color: col, transparent: true, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending, opacity: 0 })));
    m.position.set((i ? -1 : 1) * (big ? 0.9 : 0.36), big ? 0.07 : H + 0.08, big ? 0 : 0.1); m.renderOrder = big ? 6 : 9; m.userData.col = col; m.userData.big = big; g.add(m); mats.push(m.material);
  });
  g.visible = false; g.userData.mats = mats; g.userData.cols = cols;
  return g;
}

// вспышки мигалки (как у патруля в потоке): синий и красный по очереди, каждый — двумя короткими вспышками; t — время, с
export function flashBar(bar, t) {
  const p = (t * 1.9) % 1, k = 1 + (U.uHdr.value - 1) * 0.85, cols = bar.userData.cols || BAR;
  bar.userData.mats.forEach((m, i) => { const q = i % 2 ? (p + 0.5) % 1 : p, on = q < 0.11 || (q > 0.19 && q < 0.3); m.opacity = on ? (i < 2 ? 1 : 0.24 + 0.4 * U.uNight.value) : (i < 2 ? 0.14 : 0); m.color.setHex(cols[i % 2]).multiplyScalar(i < 2 ? k : 1); });
}

export class Traffic {
  // люди в машинах потока: водитель в каждой, у каждой третьей — ещё и пассажир; в кабриолете двое всегда.
  // Пока люди — модели, фигурки из коробок в кабриолете не рисуются
  addRiders(people) {
    this.people = people;
    this.cars.forEach((c, i) => { if (!c.seats) return; c.riders = [people.addRider(c, 0, { seed: 7001 + i * 13, cop: c.cop })]; if (c.conv || i % 3 === 1) c.riders.push(people.addRider(c, 1, { seed: 9001 + i * 17 })); });
  }
  constructor(scene, count = 16) {
    this.scene = scene; this.cars = []; this.dyn = []; this.R = rng(555); this.events = []; this.signals = null; this.aim = null; this.aimD = null; this.aimT = 0; this.time = 0;
    this.obst = []; this.aimP = null; this.ram = false; this.want = count; // помехи на дороге (герой, брошенные машины); цель погони; таранить ли; сколько машин держать в городе
    this.pStill = 0; this.passes = 0; this.passOn = 0; // объезд стоящего такси: сколько оно стоит, сколько раз его объехали, сколько машин сейчас на встречной
    this.ghost = false; // для проверок: обычные машины не видят такси и не сталкиваются с ним (патрульные — как всегда)
    const M = carMaterials();
    const GM = glassMat(); // стёкла у всего потока одни
    this.M = M; this.GM = GM; this.buildProtos(); // прото: модели из Tripo, а не пришли — машины из кода
    // в кабриолете из Tripo пусто — сажаем двоих, как в прежней машине из кода (когда людей-моделей нет); место — по передним сиденьям модели
    const pb = new Batch(), cvS = (model('traffic-conv') || { meta: {} }).meta.seats3d, pz = cvS ? cvS[0][0] - 0.39 : -0.15, py = cvS ? cvS[0][1] - 0.64 : 0;
    for (const [sx, hair, shirt, skin] of [[0.38, 0x4a3024, 0xfff6ea, 0xc98a6a], [-0.38, 0x2a1c1c, 0xff5a8a, 0xe0a888]]) {
      pb.box(sx, 0.84 + py, pz, 0.42, 0.32, 0.22, shirt, { f: 63 });
      pb.ball(sx, 1.28 + py, pz + 0.02, 0.125, 0.135, 0.125, skin, { ws: 7, hs: 5 });
      pb.ball(sx, 1.335 + py, pz - 0.015, 0.135, 0.115, 0.145, hair, { ws: 7, hs: 4 });
    }
    const peopleGeo = pb.build();
    this.M = M; this.GM = GM; this.peopleGeo = peopleGeo; this.scene = scene; // для машин, которые появятся позже (автопарк, этап 11.7)
    for (const n of nodes) n.lock = null;
    const R = this.R; let tries = 0;
    while (this.cars.length < count && tries++ < 400) {
      const e = edges[R.int(0, edges.length - 1)]; if (e.bridge) continue;
      const fwd = R() < 0.5, from = fwd ? e.a : e.b, to = fwd ? e.b : e.a;
      const sIn = edgeBack(nodes[from], e) + SW * 0.5 + 6, sOut = e.len - edgeBack(nodes[to], e) - SW * 0.5 - 14;
      const s = R.range(sIn, Math.max(sIn + 1, sOut));
      const lane = e.lanes === 2 ? (R() < 0.5 ? 0 : 1) : 0;
      if (this.cars.some(c => c.e === e && c.from === from && c.lane === lane && Math.abs(c.s - s) < 9)) continue;
      const cop = COPS.includes(this.cars.length), pi = this.cars.length % this.protos.length, P = cop ? this.copProto : this.protos[pi];
      this.spawnCar(P, cop, e, from, s, lane); // порядок случайных чисел — как прежде: поток тот же
    }
  }
  // машина потока: сетка, материал со своими огнями, тень, свет фар; встаёт на ребро e (едет от узла from, s метров от него)
  // прото потока: модели из Tripo (кузов перекрашивается), а если их меньше шести — прежние машины из кода; code — только из кода
  // (для проверок). Зовётся при старте и ещё раз, когда модели пришли позже старта (useModels)
  buildProtos(code = false) {
    const M = this.M; this.protos = [];
    if (!code) for (const [kind, col] of LOOKS) { const id = CARS[kind].model, m = model(id); if (m) this.protos.push({ kind, paint: col, model: id, geo: m.geo, ...lodOf(m), glass: m.glassGeo, tex: repaint(m.tex, m.meta.paint, col), meta: m.meta, len: m.meta.L1 - m.meta.L0, wid: m.meta.W, L1: m.meta.L1, L0: m.meta.L0 }); }
    if (this.protos.length < 6) this.protos = TRAFFIC_LOOKS.map(([k, col]) => { const c = carSolid(k, col); return { kind: k === 'conv' ? 'conv' : k === 'van' ? 'van' : 'sedan', paint: col.body, geo: c.b.build(), mat: M.sharedMat, len: c.S.L1 - c.S.L0, wid: c.S.W, L1: c.S.L1, L0: c.S.L0 }; });
    // патрульная машина: та же чёрно-белая модель, что и у угнанной (CARS.police); ещё не пришла — седан потока, перекрашенный в белый, или машина из кода
    { const pid = CARS.police.model, pm = code ? null : model(pid), sd = code ? null : model('traffic-sedan');
      if (pm) this.copProto = { kind: 'police', paint: null, model: pid, tint: GLASS_TINT[pid] || 0, geo: pm.geo, ...lodOf(pm), glass: pm.glassGeo, tex: pm.tex, meta: pm.meta, len: pm.meta.L1 - pm.meta.L0, wid: pm.meta.W, L1: pm.meta.L1, L0: pm.meta.L0, H: pm.meta.H };
      else if (sd && this.protos[0] && this.protos[0].tex) this.copProto = { kind: 'police', paint: 0xf7f2ea, model: 'traffic-sedan', geo: sd.geo, ...lodOf(sd), glass: sd.glassGeo, tex: repaint(sd.tex, sd.meta.paint, 0xf7f2ea), meta: sd.meta, len: sd.meta.L1 - sd.meta.L0, wid: sd.meta.W, L1: sd.meta.L1, L0: sd.meta.L0, H: sd.meta.H };
      else { const c = carSolid(TRAFFIC_LOOKS[0][0], 0xf7f2ea); this.copProto = { kind: 'police', paint: 0xf7f2ea, geo: c.b.build(), mat: M.sharedMat, len: c.S.L1 - c.S.L0, wid: c.S.W, L1: c.S.L1, L0: c.S.L0, H: 1.5 }; } }
  }
  // тёмные стёкла (патрульная): один материал на всех
  tintGlass(t) { const L = this.GMT || (this.GMT = {}); if (!L[t]) { L[t] = glassMat(null, t); L[t].userData.shared = true; } return L[t]; }
  // кузов машины потока по прото P (модель или машина из кода) и всё, что от него зависит: огни, колёса, места, свет фар, мигалка
  skin(P, cop) {
    const M = this.M, GM = P.tint ? this.tintGlass(P.tint) : this.GM, peopleGeo = this.peopleGeo, scene = this.scene;
      const sig = P.tex ? sigUniforms(P.meta) : null;
      // колёса-детали модели крутятся и поворачивают прямо в шейдере (сетка у машины одна): центры — у модели, углы — свои у машины
      const spin = P.tex && P.meta && P.meta.wheelTris && P.geo.attributes.aWheel ? { uWheelC: { value: P.wc || (P.wc = P.meta.wheels.map((w, i) => new THREE.Vector4(w[0], w[1], w[2], i < 2 ? 1 : 0))) }, uSpin: { value: new THREE.Vector2() } } : null;
      const mesh = new THREE.Mesh(P.geo, P.tex ? carMat(P.tex, {}, null, -1, sig, null, null, spin) : P.mat); mesh.castShadow = true; mesh.receiveShadow = true; mesh.renderOrder = DYN; scene.add(mesh);
      if (P.geoLo) mesh.userData.lod = { hi: P.geo, lo: P.geoLo, E: P.lodE }; // вдали — облегчённая сетка (этап 12.1)
      let lampG = null; { const sg = blobGeo(P.wid, P.len, (P.L0 + P.L1) / 2, 0.035); const blob = new THREE.Mesh(sg, M.blobMat); blob.renderOrder = 1; mesh.add(blob); if (sig) mesh.add(lampG = lampGlow(P.L0, P.L1, P.wid, sig, 0.85, P.meta && P.meta.lampH)); }
      let boxPeople = null;
      if (P.model === 'traffic-conv') { const pp = boxPeople = new THREE.Mesh(peopleGeo, M.sharedMat); pp.renderOrder = DYN; mesh.add(pp); }
      if (P.glass) { const gl = new THREE.Mesh(P.glass, GM); gl.renderOrder = DYN; mesh.add(gl); }
      const bg = new THREE.PlaneGeometry(6.4, NIGHT_LIGHT.beamLen - 1.3); bg.rotateX(-Math.PI / 2); bg.translate(0, 0.05, P.L1 + (NIGHT_LIGHT.beamLen - 1.3) / 2 - 0.25);
      const beam = new THREE.Mesh(bg, M.beamMat); beam.renderOrder = 8; mesh.add(beam);
      let bar = null; if (cop) { bar = lightBar(P.H || 1.6); mesh.add(bar); }
    return { kind: P.kind || 'sedan', paint: P.paint == null ? null : P.paint, hp: (CARS[P.kind] || CARS.sedan).hp, mass: (CARS[P.kind] || CARS.sedan).mass || 1.4, bar, mesh, sig: sig ? sig.uSig.value : null, spinU: spin ? spin.uSpin.value : null, wr: P.meta ? P.meta.wr : 0.33, wb: P.meta && P.meta.wheels ? P.meta.wheels[0][2] - P.meta.wheels[2][2] : 2.6, len: P.len, wid: P.wid, boxPeople, seats: P.meta ? carSeats(P.meta) : null, conv: P.model === 'traffic-conv',
      beam, L1: P.L1, L0: P.L0, lampG, sigU: sig }; // огни и бампер бьются и у машин потока (этап 19, carfx.trafficHit) // свет фар на стенах (этап 12, wallbeam.js) обрезает пятно на земле у стены
  }
  spawnCar(P, cop, e, from, s, lane, k = null) {
    const R = this.R, to = other(e, from), sk = this.skin(P, cop);
    const c = { ...sk, panic: 0, cop, hot: false, vHot: 15.5, shift: 0, spinA: 0, steerV: 0, e, from, to, s, lane, v: 0, st: 'edge', turn: null, next: null, hold: null, wait: 0, bumped: 0, x: 0, z: 0, a: 0, k: k != null ? k : R.range(0.86, 1.1), honk: 0, seat(i) { return this.seats ? this.seats[i] || null : null; }, seatObj() { return this.mesh; } };
    this.cars.push(c); this.place(c);
    c.a = Math.atan2(c.fx, c.fz); c.mesh.rotation.order = 'YXZ'; c.mesh.rotation.y = c.a; c.sl = c.slT || 0;
    return c;
  }
  // модели машин пришли позже старта (медленная сеть, 0.22.5): поток был из машин из кода — прото собираются заново, и каждая обычная
  // машина потока получает кузов-модель на ходу: тот же объект (на него ссылаются погоня и дела), тот же путь и скорость; водитель —
  // человек, как у машин, пришедших моделями сразу. Особые машины (дела, скорая, спецназ, гонка, автопарк) — как были.
  // Поток уже из моделей — машины не трогаем; пришли ещё модели — прото заново (больше видов у новых машин). code — наоборот, всё из кода (проверки)
  useModels(code = false) {
    const pm = CARS.police.model;
    if (!code && this.protos.some(p => p.tex)) {
      const late = this.copProto.model !== pm && !!model(pm); // модель патрульной пришла последней: белые машины — в чёрно-белые (0.33.2)
      if (late || LOOKS.filter(([kind]) => model(CARS[kind].model)).length > this.protos.length) this.buildProtos(); if (!late) return 0;
      let n = 0; this.cars.forEach((c, i) => { if (!c.cop || c.extra || c.job) return; this.reskin(c, this.copProto, i); n++; }); return n;
    }
    this.buildProtos(code); if (!code && !this.protos.some(p => p.tex)) return 0;
    let n = 0;
    this.cars.forEach((c, i) => {
      if (c.extra || c.job || c.fleet || c.racer) return;
      const P = c.cop ? this.copProto : this.protos[i % this.protos.length];
      if (!!c.sigU === !!P.tex) return; // кузов уже такой
      this.reskin(c, P, i); n++;
    });
    return n;
  }
  // другой кузов той же машине на ходу: путь, скорость и мигалка — прежние, водитель садится заново
  reskin(c, P, i = 0) {
    const barOn = !!(c.bar && c.bar.visible);
    if (c.riders && this.people) { for (const p of c.riders) this.people.removeRider ? this.people.removeRider(p) : this.people.remove(p); c.riders = null; }
    this.dropMesh(c); Object.assign(c, this.skin(P, c.cop));
    if (c.bar) c.bar.visible = barOn;
    c.mesh.position.set(c.x, c.y || 0, c.z); c.mesh.rotation.y = c.a;
    if (this.people && c.seats) { c.riders = [this.people.addRider(c, 0, { seed: 7001 + i * 13, cop: c.cop })]; if (c.conv || i % 3 === 1) c.riders.push(this.people.addRider(c, 1, { seed: 9001 + i * 17 })); }
  }
  // машина автопарка водителя (этап 11.7): такси его фирмы среди потока — модель машины из гаража; встаёт подальше от водителя
  addFleet(id, m, player) {
    if (!m || this.cars.some(c => c.fleet === id)) return null;
    const P = { model: m.id, geo: m.geo, ...lodOf(m), glass: m.glassGeo, tex: m.tex, meta: m.meta, len: m.meta.L1 - m.meta.L0, wid: m.meta.W, L1: m.meta.L1, L0: m.meta.L0, H: m.meta.H };
    let e = null; for (let i = 0; i < 80 && !e; i++) { const q = edges[Math.floor(Math.random() * edges.length)]; const mid = edgePoint(q, q.a, q.len / 2, {}); if (!q.bridge && !q.hwy && !q.via && q.len > 40 && !(player && Math.hypot(mid.x - player.x, mid.z - player.z) < 150) && !this.cars.some(c => c.e === q)) e = q; }
    if (!e) return null;
    const c = this.spawnCar(P, false, e, Math.random() < 0.5 ? e.a : e.b, e.len / 2, 0, 1);
    c.fleet = id; if (this.people && c.seats) c.riders = [this.people.addRider(c, 0, { seed: 4001 + this.cars.length * 7 })];
    return c;
  }
  removeFleet(id) { const c = this.cars.find(q => q.fleet === id); return c ? this.removeCar(c) : false; }
  // кузов машины потока — со сцены (материалы у машины свои; общие — поток, тень, свет фар, стёкла — не трогаем)
  dropMesh(c) { this.scene.remove(c.mesh); c.mesh.traverse(o => { if (o.material && o.material !== this.M.sharedMat && o.material !== this.M.blobMat && o.material !== this.M.beamMat && o.material !== this.GM && !o.material.userData.shared && o.material.dispose) o.material.dispose(); }); }
  // убрать машину из потока (автопарк, автобусы и скорая — этап 11.9)
  removeCar(c) {
    const i = this.cars.indexOf(c); if (i < 0) return false;
    for (const n of nodes) if (n.lock === c) n.lock = null; c.hold = null;
    if (c.riders && this.people) for (const p of c.riders) this.people.removeRider ? this.people.removeRider(p) : this.people.remove(p);
    this.dropMesh(c); this.cars.splice(i, 1); c.gone = true;
    return true;
  }
  // ближайшая помеха впереди машины: герой (пешком или в машине) или брошенная на дороге машина
  pickObst(c) {
    let best = null, bd = 46 * 46;
    for (const o of this.obst) { const dx = o.x - c.x, dz = o.z - c.z, d2 = dx * dx + dz * dz; if (d2 < bd && dx * c.fx + dz * c.fz > -3) { bd = d2; best = o; } }
    return best;
  }
  // новая машина в поток — подальше от точки (px, pz), чтобы не появлялась на глазах; cop — патрульная
  // своя окраска модели потока (фургон спецназа — этап 9): прото как у патруля
  protoOf(id, paint, kind) {
    const m = model(id); if (!m) return null;
    return { kind, paint, model: id, geo: m.geo, ...lodOf(m), glass: m.glassGeo, tex: paint == null ? m.tex : repaint(m.tex, m.meta.paint, paint), meta: m.meta, len: m.meta.L1 - m.meta.L0, wid: m.meta.W, L1: m.meta.L1, L0: m.meta.L0, H: m.meta.H };
  }
  swatProto() { return this.swatP || (this.swatP = this.protoOf('traffic-van', 0x23262e, 'van') || this.copProto); }
  ambProto() { return this.ambP || (this.ambP = this.protoOf('traffic-ambulance', null, 'amb')); }
  // место для машины потока в кольце minD…maxD от точки: { e, from, s, lane } или null; ok(x, z) — годится ли место (не видно ли его);
  // toward — чаще в сторону точки: поток едет к герою, а не от него (этап 26)
  spot(px, pz, minD, maxD, ok = null, toward = 0, tries = 40) {
    const L = []; for (const e of edges) { if (e.bridge || e.len < 20) continue; const A = nodes[e.a], B = nodes[e.b], ux = B.x - A.x, uz = B.z - A.z, t = Math.max(0, Math.min(1, ((px - A.x) * ux + (pz - A.z) * uz) / (ux * ux + uz * uz || 1))); if (Math.hypot(A.x + ux * t - px, A.z + uz * t - pz) < maxD) L.push(e); }
    if (!L.length) return null;
    for (let i = 0; i < tries; i++) {
      const e = L[this.R.int(0, L.length - 1)]; let fwd = this.R() < 0.5; const A = nodes[e.a], B = nodes[e.b]; if (toward && this.R() < toward) fwd = Math.hypot(B.x - px, B.z - pz) < Math.hypot(A.x - px, A.z - pz);
      const from = fwd ? e.a : e.b, to = fwd ? e.b : e.a, sIn = edgeBack(nodes[from], e) + SW * 0.5 + 6, sOut = e.len - edgeBack(nodes[to], e) - SW * 0.5 - 14; if (sOut < sIn + 2) continue;
      const s = this.R.range(sIn, sOut), p = edgePoint(e, from, s, {}), d = Math.hypot(p.x - px, p.z - pz); if (d < minD || d > maxD) continue;
      if (this.cars.some(c => c.e === e && Math.abs(c.s - (c.from === from ? s : e.len - s)) < 13) || this.obst.some(o => Math.hypot(o.x - p.x, o.z - p.z) < 14) || (ok && !ok(p.x, p.z))) continue;
      return { e, from, s, lane: e.lanes === 2 ? this.R.int(0, 1) : 0 };
    }
    return null;
  }
  // обычная машина города: её можно переставить поближе к герою
  plain(c) { return !(c.hot || c.job || c.racer || c.fleet || c.em || c.goal || c.extra || c.halt || c.out > 0 || c.flash || c.park != null || c.riderJob || c.pass); }
  // переставить машину c в кольцо у точки — едет уже с хода
  move(c, px, pz, minD, maxD, ok, toward) { const q = this.spot(px, pz, minD, maxD, ok, toward); if (!q) return false; for (const n of nodes) if (n.lock === c) n.lock = null; c.rel = null; c.lane = q.lane; c.panic = 0; c.idle = 0; c.bumped = 0; this.put(c, q.e, q.from, q.s); c.v = 7; c.mesh.position.set(c.x, c.y || 0, c.z); return true; }
  refill(px, pz, minD = 110, cop = false, maxD = 1e9, P0 = null, ok = null) {
    for (let i = 0; i < 60; i++) {
      const e = edges[this.R.int(0, edges.length - 1)]; if (e.bridge && !cop) continue;
      const fwd = this.R() < 0.5, from = fwd ? e.a : e.b, to = fwd ? e.b : e.a;
      const sIn = edgeBack(nodes[from], e) + SW * 0.5 + 6, sOut = e.len - edgeBack(nodes[to], e) - SW * 0.5 - 14; if (sOut < sIn + 2) continue;
      const s = this.R.range(sIn, sOut), p = edgePoint(e, from, s, {}), d = Math.hypot(p.x - px, p.z - pz);
      if (d < minD || d > maxD || (ok && i < 34 && !ok(p.x, p.z))) continue;
      if (this.cars.some(c => c.e === e && Math.abs(c.s - (c.from === from ? s : e.len - s)) < 12)) continue;
      const P = P0 || (cop ? this.copProto : this.protos[this.R.int(0, this.protos.length - 1)]);
      const c = this.spawnCar(P, cop, e, from, s, e.lanes === 2 ? this.R.int(0, 1) : 0);
      if (this.people && c.seats) c.riders = [this.people.addRider(c, 0, { seed: this.R.int(1, 1e9), cop })];
      return c;
    }
    return null;
  }
  // расстояние полосы от оси дороги; c — машина: у неё может быть сдвиг (патруль по осевой, остальные к обочине)
  off(e, lane, c) { return e.med + (e.lanes === 2 ? (lane ? e.lw * 1.5 : e.lw * 0.5) : e.hw * 0.5) + (c ? c.shift : 0); }
  // патрульная машина начинает или бросает преследование
  setHot(c, on) {
    if (!c || c.hot === !!on) return;
    c.hot = !!on; c.flip = false; c.hitBy = 0;
    if (!on) { const T = nodes[c.to]; if (c.st === 'edge') { if (c.hold === T && T.lock !== c) c.hold = null; c.next = null; } if (c.bar) c.bar.visible = false; } // на повороте следующее ребро не сбрасываем — иначе поворот не закончить
  }
  // Цель машины потока (соперник-таксист, этап 11.6): ехать к точке ребра e (доля t от узла a) по кратчайшему пути, по светофорам.
  // D — расстояния по дорогам от каждого узла до цели
  // from — узел, с которого въезжать на ребро цели (автобус: остановка — справа по ходу, этап 11.9); brake — плавно встать в точке цели
  setGoal(c, ei, t, from = null, brake = false) { const e = typeof ei === 'number' ? edges[ei] : ei; c.goal = { e, t, from, brake, D: this.goalDist(e, t, from) }; if (c.st === 'edge') c.next = null; }
  clearGoal(c) { c.goal = null; }
  goalDist(e, t, from = null) {
    const D = new Float64Array(nodes.length).fill(Infinity), done = new Uint8Array(nodes.length);
    if (from == null) { D[e.a] = t * e.len; D[e.b] = (1 - t) * e.len; } else D[from] = (from === e.a ? t : 1 - t) * e.len; // с направлением — только с нужного конца
    for (let k = 0; k < nodes.length; k++) {
      let u = -1, bd = Infinity; for (let i = 0; i < nodes.length; i++) if (!done[i] && D[i] < bd) { bd = D[i]; u = i; }
      if (u < 0) break; done[u] = 1;
      for (const ei of nodes[u].out) { const ed = edges[ei]; if (from != null && ed === e) continue; const v = other(ed, u), nd = D[u] + ed.len; if (nd < D[v]) D[v] = nd; } // по самому ребру цели навстречу не едем
    }
    return D;
  }
  // куда свернуть на узле T к цели (назад — только из тупика)
  goalNext(c, T, e) {
    const g = c.goal; let best = null, bc = Infinity;
    for (const ei of T.out) { const e2 = edges[ei]; if (e2 === e && T.out.length > 1) continue; const cost = e2 === g.e ? (g.from != null && T.id !== g.from ? Infinity : (T.id === e2.a ? g.t : 1 - g.t) * e2.len) : e2.len + g.D[other(e2, T.id)]; if (cost < bc) { bc = cost; best = e2; } }
    return best || e;
  }
  // сколько метров по дорогам машине осталось до цели (для строки состояния)
  goalLeft(c) {
    const g = c.goal; if (!g) return Infinity;
    if (c.st === 'edge' && c.e === g.e && (g.from == null || c.from === g.from)) { const sG = (c.from === g.e.a ? g.t : 1 - g.t) * g.e.len; if (sG >= c.s - 1) return Math.max(0, sG - c.s); }
    const rest = c.st === 'edge' ? c.e.len - c.s : c.turn ? Math.max(0, c.turn.L[c.turn.L.length - 1] - c.turn.d) : 0, T = nodes[c.to];
    const nx = c.next && c.next !== c.e ? c.next : null;
    return rest + (nx ? (nx === g.e ? (T.id === nx.a ? g.t : 1 - g.t) * nx.len : nx.len + g.D[other(nx, T.id)]) : g.D[c.to]);
  }
  // поставить машину на ребро (для проверок и перестановок): from — узел, откуда едет; s — метров от него
  put(c, e, from, s) { if (c.hold) { if (c.hold.lock === c) c.hold.lock = null; c.hold = null; } c.e = e; c.from = from; c.to = other(e, from); c.s = s; c.st = 'edge'; c.turn = null; c.next = null; c.v = 0; c.pass = null; c.shift = 0; this.place(c); c.a = Math.atan2(c.fx, c.fz); c.mesh.rotation.y = c.a; }
  // кратчайшие расстояния по дорогам от каждого узла до игрока
  aimDist() {
    const A = this.aim, D = this.aimD || (this.aimD = new Float64Array(nodes.length)), done = new Uint8Array(nodes.length); D.fill(Infinity);
    D[A.e.a] = A.t * A.e.len; D[A.e.b] = (1 - A.t) * A.e.len;
    for (let k = 0; k < nodes.length; k++) {
      let u = -1, bd = Infinity; for (let i = 0; i < nodes.length; i++) if (!done[i] && D[i] < bd) { bd = D[i]; u = i; }
      if (u < 0) break; done[u] = 1;
      for (const ei of nodes[u].out) { const ed = edges[ei], v = other(ed, u), nd = D[u] + ed.len; if (nd < D[v]) D[v] = nd; }
    }
  }
  // куда свернуть на узле T, чтобы скорее добраться до игрока: [ребро, сколько метров от узла]
  pickChase(c) {
    const T = nodes[c.to], A = this.aim, D = this.aimD; let best = c.e, bc = Infinity;
    for (const ei of T.out) {
      const e2 = edges[ei];
      let cost = e2 === A.e ? (T.id === e2.a ? A.t : 1 - A.t) * e2.len : e2.len + D[other(e2, T.id)];
      if (e2 === c.e) cost += 14; // разворот стоит времени
      if (cost < bc) { bc = cost; best = e2; }
    }
    return [best, bc];
  }
  // сколько метров по дорогам от патрульной машины до игрока (для погони: оторвался или нет)
  routeDist(c) {
    if (!this.aim) return Infinity; if (!this.aimD) this.aimDist();
    const A = this.aim, e = c.e;
    if (c.st !== 'edge') return this.pickChaseFrom(c);
    const sP = A.e === e ? (c.from === e.a ? A.t : 1 - A.t) * e.len : -1;
    if (sP >= c.s) return sP - c.s;
    return Math.min(e.len - c.s + this.pickChase(c)[1], c.s + (sP >= 0 ? -sP : this.aimD[c.from]));
  }
  pickChaseFrom(c) { const ne = c.next || c.e, far = other(ne, c.to), A = this.aim; return ne === A.e ? (c.to === ne.a ? A.t : 1 - A.t) * ne.len : ne.len + this.aimD[far]; }
  place(c) {
    const p = edgePoint(c.e, c.from, c.s, this._pp || (this._pp = {})), o = this.off(c.e, c.lane, c);
    c.x = p.x - p.dz * o; c.z = p.z + p.dx * o; c.y = p.y; c.slT = p.sl || 0; c.fx = p.dx; c.fz = p.dz; // y — высота дороги, slT — её подъём по ходу (холмы, этап 27)
  }
  // Объезд стоящего такси. Машина, которой такси загородило полосу, объезжает его слева (а если такси стоит у осевой — справа):
  // по соседней полосе своего направления или по встречной, если она пуста до самого перекрёстка. Упёрлась вплотную — сперва сдаёт назад.
  // Не объезжает: у стоп-линии (такси ждёт светофора), если перед такси стоит другая машина (оно в очереди), если рядом уже кто-то объезжает.
  // Возвращает план { ph: 'back' | 'out', y: сдвиг от своей полосы, onc: выезд на встречную, back: сколько сдать назад } или null
  passPlan(c, player, sStop) {
    if (c.e.pts.length > 2 || player.foot) return null; // пешехода на дороге не объезжаем — ждём и сигналим // на изгибах шоссе не объезжаем: прямые расчёты ниже — только для прямых улиц
    const e = c.e, A = nodes[c.from], T = nodes[c.to], dx = c.fx, dz = c.fz;
    const sOf = (x, z) => (x - A.x) * dx + (z - A.z) * dz, yOf = (x, z) => -(x - A.x) * dz + (z - A.z) * dx;
    const sP = sOf(player.x, player.z), yP = yOf(player.x, player.z), yb = this.off(e, c.lane), y0 = yb + c.shift, ah = sP - c.s;
    const ca = Math.abs(Math.cos(player.a - Math.atan2(dx, dz))), sa = Math.sqrt(Math.max(0, 1 - ca * ca)), hl = ca * player.len / 2 + sa * player.wid / 2, hw = ca * player.wid / 2 + sa * player.len / 2;
    if (ah < c.len / 2 + hl + 0.3 || ah > PASS.far) return null;      // такси не впереди или далеко
    if (Math.abs(yP - yb) > c.wid / 2 + hw + 0.3) return null;        // стоит не на нашей полосе
    // очередь между нами и такси; заодно — не в очереди ли само такси и не объезжает ли его уже кто-то
    const Q = this.passQ || (this.passQ = []); Q.length = 0; let wq = 0, gap0 = ah - c.len / 2 - hl;
    for (const o of this.cars) if (o !== c) {
      const so = sOf(o.x, o.z), yo = yOf(o.x, o.z);
      if (o.pass && so > c.s - 14 && so < sP + 14) return null;
      if (so > sP && so - sP < hl + o.len / 2 + 8 && Math.abs(yo - yP) < 1.9) return null;
      if (so > c.s + 0.5 && so < sP && Math.abs(yo - yb) < 1.2) { if (o.v > 0.6) return null; Q.push(o); wq = Math.max(wq, o.wid); gap0 = Math.min(gap0, so - c.s - (c.len + o.len) / 2); }
    }
    // куда уходить: слева от такси (и очереди) или справа, лишь бы остаться на проезжей части
    let yL = yP - hw - c.wid / 2 - PASS.gap, yR = yP + hw + c.wid / 2 + PASS.gap;
    if (Q.length) { yL = Math.min(yL, yb - (c.wid + wq) / 2 - PASS.gap); yR = Math.max(yR, yb + (c.wid + wq) / 2 + PASS.gap); }
    yL = Math.min(yL, y0); yR = Math.max(yR, y0);
    const okL = yL - c.wid / 2 >= -e.hw + 0.3, okR = yR + c.wid / 2 <= e.hw - 0.3, oncL = yL - c.wid / 2 < 0.2;
    let yt, onc = false;
    if (okR && (!okL || oncL || yR - y0 < y0 - yL)) yt = yR; else if (okL) { yt = yL; onc = oncL; } else return null;
    const dy = Math.abs(yt - y0), back0 = dy / PASS.k;                 // столько метров хода нужно, чтобы вернуться в полосу
    const sEnd = sP + hl + c.len / 2 + 1.2;                             // здесь такси уже позади
    if (sEnd + back0 + 0.3 > sStop) return null;                        // перед такси до стоп-линии не втиснуться: оно, похоже, ждёт светофора
    // свободна ли дорога для манёвра
    for (const o of this.cars) if (o !== c && !Q.includes(o)) {
      const so = sOf(o.x, o.z), yo = yOf(o.x, o.z), same = o.fx * dx + o.fz * dz > 0.5;
      if (same) { if (Math.abs(yo - yt) < (c.wid + o.wid) / 2 + 0.4 && so > c.s - 12 && so < sEnd + 10) return null; }
      else if (onc && o.e === e && o.st === 'edge' && o.from === c.to && e.len - o.s > c.s - 4) return null;   // встречная на этом перегоне
      if (onc && o.next === e && o.to === c.to && (o.st === 'turn' || o.hold === T)) return null;              // вот-вот выедет навстречу с перекрёстка
    }
    // хватит ли места вырулить; если нет и мы стоим — сдаём назад
    const need = dy * Math.max(1 / PASS.k, c.v / PASS.lat) + 0.9; let back = 0;
    if (gap0 < need) {
      if (c.v > 0.4) return null;                                       // едем и уже не успеваем — остановимся и объедем с места
      back = need - gap0 + 0.2;
      if (back > 5 || c.s - back < edgeBack(A, e) + SW * 0.5 + 5) return null;
      for (const o of this.cars) if (o !== c) { const so = sOf(o.x, o.z), yo = yOf(o.x, o.z); if (so < c.s && so > c.s - (c.len + o.len) / 2 - back - 1.3 && Math.abs(yo - y0) < 1.9) return null; }
    }
    return { ph: back ? 'back' : 'out', y: yt - yb, onc, back, t: 0, hold: false, done: false, stuck: 0 };
  }
  update(dt, player, peds) {
    if (this.people) { const folk = this.people.folk && this.people.folkOk; for (const c of this.cars) if (c.boxPeople) c.boxPeople.visible = !(folk && c.riders); }
    const R = this.R; this.time += dt;
    this.dyn.length = 0;
    { let n = 0; for (const c of this.cars) if (c.pass && c.pass.onc) n++; this.passOn = n; }
    // преследование: расстояния до игрока пересчитываются раз в 0,4 с
    const hots = this.hots || (this.hots = []); hots.length = 0; for (const c of this.cars) if (c.hot) hots.push(c);
    if (hots.length && this.aim) { this.aimT -= dt; if (this.aimT <= 0 || !this.aimD) { this.aimT = 0.4; this.aimDist(); } }
    const sirens = this.sirens || (this.sirens = []); sirens.length = 0; for (const c of this.cars) if (c.hot || (c.em && c.goal)) sirens.push(c); // патруль в погоне и скорая на вызове (этап 11.9)
    const sirenAt = (x, z, r) => { for (const h of sirens) { const dx = h.x - x, dz = h.z - z; if (dx * dx + dz * dz < r * r) return true; } return false; };
    for (const c of this.cars) {
      if (c.panic > 0) c.panic -= dt;
      const e = c.e, T = nodes[c.to], hot = c.hot && this.aim && this.aimD, em = !!c.em && !!c.goal && !hot, panic = c.panic > 0 && !hot && !c.halt, fast = hot || em || panic; // em — скорая с сиреной едет к вызову: как патруль, но по своей цели
      const rc = !fast && c.racer > 0 && !c.halt ? c.racer : 0, quick = fast || rc > 0; // соперник в гонке (этап 10): свой предел скорости, разгон и повороты как у патруля, перекрёстки — без светофора
      if (c.bumped > 0) { c.bumped -= dt; c.v = 0; }
      // сдвиг от своей полосы: патруль в погоне идёт по осевой, остальные рядом с сиреной прижимаются вправо
      if (!c.pass) { const base = this.off(e, c.lane), want = c.park != null ? c.park : fast ? 0.2 - base : (sirens.length && !c.cop && !c.em && sirenAt(c.x, c.z, 42) ? 0.5 : 0); c.shift += (want - c.shift) * Math.min(1, dt * 2.6); } // park — встала у тротуара (заказ «За той машиной!»)
      const fwy = e.type === 'fwy';
      let vT = fast ? (fwy ? Math.max(c.vHot, 22) : Math.min(c.vHot, e.type === 'ave' ? 16 : 15)) : rc ? (fwy ? 30 : e.type === 'ave' ? 24 : 20) * rc : (fwy ? 18.5 : e.type === 'ave' ? 10.5 : 8.6) * c.k, turnSide = 0; // turnSide: 1 — готовится повернуть влево, −1 — вправо
      const sStop = e.len - armOffsets(T, e).stop - c.len / 2 - 0.5, sOut = e.len - edgeBack(T, e) - SW * 0.5;
      if (c.st === 'edge') {
        if (hot) {
          // к игроку: на каждом узле — в ту сторону, откуда до него ближе; если он остался сзади — разворот на месте
          const A = this.aim, sP = A.e === e ? (c.from === e.a ? A.t : 1 - A.t) * e.len : -1, ahead = sP >= c.s - 2;
          if (!ahead && c.s < sOut - 3) {
            const pk = this.pickChase(c), fwd = e.len - c.s + pk[1], back = sP >= 0 ? c.s - sP : c.s + this.aimD[c.from] + 8;
            c.flip = back + 22 < fwd; c.next = pk[0]; c.nextLane = 0;
          } else if (ahead) { c.flip = false; if (!c.next) { c.next = this.pickChase(c)[0]; c.nextLane = 0; } }
          else if (!c.next) { c.next = this.pickChase(c)[0]; c.nextLane = 0; }
          if (c.flip) { vT = Math.min(vT, 2.2); if (c.v < 3.2) { if (T.lock === c) T.lock = null; c.hold = null; const f = c.from; c.from = c.to; c.to = f; c.s = e.len - c.s; c.next = null; c.flip = false; c.shift = -c.shift - 2 * this.off(e, c.lane); this.place(c); continue; } }
          else c.hold = T; // перекрёсток берёт без очереди и без оглядки на светофор
          // цель близко: пешего героя не давим — встаём рядом (с этапа 12 — и у ближней к нему точки дороги, если он ушёл с дороги: рынок, двор, пляж); машину на малом розыске ведём, на большом — тараним
          { const tg = this.aimP; if (tg) { const d = Math.hypot(tg.x - c.x, tg.z - c.z); if (tg.foot) { const ds = sP >= 0 ? sP - c.s : -99; if (d < 13 || (ds < 6 && ds > -10)) vT = 0; /* проскочила точку на скорости — встаёт и чуть дальше, а не уходит на круг вокруг квартала */ else if (d < 30) vT = Math.min(vT, 7); else if (ds > 0 && ds < 30) vT = Math.min(vT, 3 + ds * 0.45); } else if (!this.ram) { if (d < 9) vT = Math.min(vT, Math.max(0, tg.speed - 0.5)); else if (d < 22) vT = Math.min(vT, tg.speed + 5); } else if (d < 16) vT = Math.min(vT, tg.speed + 7); } }
        } else if (em || panic || rc) c.hold = T; // скорая, водитель в панике и гонщик перекрёсток берут без очереди и без оглядки на светофор
        // выбрать следующее ребро заранее
        if (!c.next && c.goal && !hot) { c.next = this.goalNext(c, T, e); c.nextLane = c.next.lanes === 2 ? 1 : 0; } // к цели (соперник-таксист) — по правой полосе
        if (!c.next) { const opts = T.out.filter(i => i !== e.id); c.next = opts.length ? edges[opts[R.int(0, opts.length - 1)]] : e; const nl = c.next.lanes === 2 ? (R() < 0.5 ? 0 : 1) : 0; c.nextLane = nl; }
        // куда уходит следующее ребро от узла и откуда въезжаем (у узла рёбра идут вдоль осей)
        const nx = dirAt(c.next, c.to), ni = dirAt(e, c.to), ix = -ni[0], iz = -ni[1];
        const straight = T.gen ? nx[0] * ix + nx[1] * iz > 0.985 : nx[0] === ix && nx[1] === iz; // у перекрёстков под любым углом — «почти прямо»
        // жёлтый: едем, только если пересечём стоп-линию до красного и при этом либо уже у самой линии, либо спокойно затормозить перед ней не выйдет
        const yGo = () => { const dS = sStop - c.s; return dS / Math.max(c.v, 0.1) < this.signals.redIn(T, e.kind) - 0.15 && (dS < 3 || c.v * c.v / 11 > dS); };
        // манёвр на этом перекрёстке: прямо, направо или налево (разворот в тупике считается левым поворотом)
        c.mv = straight ? 'S' : Math.sign(nx[0] * iz - nx[1] * ix) < 0 ? 'R' : 'L';
        // занять перекрёсток
        if (!hot && T.gen && T.out.length < 3) c.hold = T; // излом улицы без перекрёстка: ехать без очереди
        if (!hot && !c.pass && !c.halt && c.hold !== T && c.s > sStop - (fwy ? Math.max(12, c.v * c.v / 7.2 + 6) : 12)) { // на шоссе — заранее: иначе машина тормозила бы перед каждым съездом
          // перекрёсток занимает только первый в очереди, иначе задний запрёт переднего
          let first = true; for (const o of this.cars) if (o !== c && o.e === e && o.to === c.to && o.st === 'edge' && o.lane === c.lane && o.s > c.s) { first = false; break; }
          // светофор: на зелёный — можно; на жёлтый — только если успеваем (см. yGo); на красный — стоим.
          // Рядом сирена — на перекрёсток не выезжаем вовсе
          const sg = this.signals ? this.signals.state(T, e.kind) : 'g', go = (sg === 'g' || (sg === 'y' && yGo())) && !(sirens.length && sirenAt(T.x, T.z, 44))
            && !(this.passOn && c.next !== e && this.cars.some(p => p.pass && p.pass.onc && p.e === c.next && p.to === c.to)); // на перегоне впереди кто-то объезжает такси по встречной — не выезжаем ему в лоб
          // развязка на эстакаде (узел на высоте): не въезжать, пока на выезде у самого узла стоит машина — иначе две соседние развязки запирают друг друга
          const exitBlocked = !!T.y && !!c.next && this.cars.some(o => o !== c && o.e === c.next && o.from === T.id && o.lane === c.nextLane && o.st === 'edge' && o.s < edgeBack(T, c.next) + SW * 0.5 + c.len + 3 && o.v < 1.5);
          if (go && first && !exitBlocked) {
            // кто уже занял перекрёсток (до пяти метров после выезда машина его ещё держит)
            const H = this.holdBuf || (this.holdBuf = []); H.length = 0; for (const o of this.cars) if (o !== c && o.hold === T) H.push(o);
            // левый поворот ждёт пустого перекрёстка; прождал больше трёх с половиной секунд — остальные его пропускают
            const leftFirst = T.sig && c.mv !== 'L' && T.leftSeen != null && this.time - T.leftSeen < 0.5 && this.time - T.leftT0 > 3.5;
            if (leftFirst) { /* уступаем тому, кто ждёт левого поворота */ }
            else if (!H.length) { T.lock = c; c.hold = T; }
            // у светофора на зелёный едут вместе: встречные прямо и направо, а следом за передним — машина из его же полосы.
            // Тот, кто уже выехал на своё ребро, никому не мешает. Левый поворот в общий поток не входит
            else if (T.sig && c.mv !== 'L' && H.every(o => o.rel === T || (o.mv !== 'L' && !o.hot && !o.em && o.e.kind === e.kind && (o.e !== e || (o.st === 'turn' && o.lane === c.lane))))) { T.lock = c; c.hold = T; }
            // хозяева застряли на подъезде — забираем
            else if ((c.idle || 0) > 12 && H.every(o => o.st === 'edge' && o.rel !== T && (o.idle || 0) > 8)) { for (const o of H) { o.hold = null; if (T.lock === o) T.lock = null; } T.lock = c; c.hold = T; }
            if (c.hold !== T && c.mv === 'L' && T.sig) { if (!(this.time - (T.leftSeen == null ? -9 : T.leftSeen) < 0.5)) T.leftT0 = this.time; T.leftSeen = this.time; }
          }
        }
        // занял перекрёсток, а сигнал сменился раньше, чем доехал до стоп-линии, — отпускаем и встаём
        if (!fast && !rc && c.hold === T && this.signals && T.sig) { const sg = this.signals.state(T, e.kind); if (sg === 'r' ? c.s < sStop - 0.4 : sg === 'y' && !yGo()) { c.hold = null; if (T.lock === c) T.lock = null; } }
        if (c.hold !== T) { const d = sStop - c.s; vT = Math.min(vT, d > 0 ? Math.sqrt(2 * 3.6 * d) : 0); }
        if (!straight) { const d = sOut - c.s, vt = rc ? 9 : fast ? 7 : 4.6; vT = Math.min(vT, Math.sqrt(vt * vt + 2 * (quick ? 5 : 3) * Math.max(0, d))); if (d < 26) turnSide = Math.sign(nx[0] * iz - nx[1] * ix) || 0; c.turnSide = turnSide; }
      } else { vT = Math.min(vT, c.turn.straight ? (rc ? 20 * rc : fast ? 13 : 8) : (rc ? 9 : fast ? 7 : 4.6)); if (!c.turn.straight) turnSide = c.turnSide || 0; }
      // цель с остановкой (автобус у остановки): плавно встать в точке цели
      { const g = c.goal; if (g && g.brake && c.st === 'edge' && c.e === g.e && (g.from == null || c.from === g.from)) { const left = (c.from === g.e.a ? g.t : 1 - g.t) * g.e.len - c.s; if (left > -2) vT = Math.min(vT, left > 0.25 ? Math.sqrt(2 * 2.2 * left) : 0); } }
      // объезд стоящего такси (passPlan): сдать назад, уйти вбок, проехать мимо, вернуться в полосу
      let P = c.pass, pk = null; const pl = P && c.passO ? c.passO : this.pickObst(c), sees = !!pl && !(this.ghost && !c.cop); // такси на другом уровне (эстакада над нами или под нами) — не помеха
      if (P && (c.st !== 'edge' || fast || !sees)) P = c.pass = null;
      if (!P && sees && !fast && c.st === 'edge' && (c.hold !== T || rc) && (pl.still || 0) > (rc ? 1 : PASS.wait) && (c.passCd = (c.passCd || 0) - dt) <= 0) { c.passCd = 0.4; P = c.pass = this.passPlan(c, pl, sStop); c.passO = P ? pl : null; }
      if (P) {
        const A0 = nodes[c.from], sP = (pl.x - A0.x) * c.fx + (pl.z - A0.z) * c.fz, yP = -(pl.x - A0.x) * c.fz + (pl.z - A0.z) * c.fx, yb = this.off(e, c.lane);
        const ca = Math.abs(Math.cos(pl.a - Math.atan2(c.fx, c.fz))), sa = Math.sqrt(Math.max(0, 1 - ca * ca)), hl = ca * pl.len / 2 + sa * pl.wid / 2, hw = ca * pl.wid / 2 + sa * pl.len / 2;
        const ah = sP - c.s, along = c.len / 2 + hl + 1.2;
        pk = { hl, hw }; P.t += dt; P.stuck = c.v < 0.05 ? P.stuck + dt : 0;
        if (P.ph === 'back' && pl.speed > 1.5) P.ph = 'in';
        if (P.ph === 'out') {
          if (ah < -along) { P.ph = 'in'; P.done = true; }               // такси позади
          else if (ah > along && pl.speed > 1.5) P.ph = 'in';        // такси тронулось раньше, чем мы поравнялись, — возвращаемся за него
          else if (P.stuck > 2 && Math.abs(c.shift - P.y) > 0.25) { const p2 = (pl.still || 0) > PASS.wait ? this.passPlan(c, pl, sStop) : null; if (p2) P = c.pass = p2; else P.ph = 'in'; } // не вырулили — пробуем заново
        }
        if (P.ph === 'in') {
          // в свою полосу — только когда рядом в ней никого: ни такси, ни машин
          const side = (so, yo, ol, ow) => Math.abs(yo - yb) < c.wid / 2 + ow + 0.3 && Math.abs(so - c.s) < c.len / 2 + ol + 1;
          let free = !side(sP, yP, hl, hw);
          if (free) for (const o of this.cars) if (o !== c && side((o.x - A0.x) * c.fx + (o.z - A0.z) * c.fz, -(o.x - A0.x) * c.fz + (o.z - A0.z) * c.fx, o.len / 2, o.wid / 2)) { free = false; break; }
          P.hold = !free;
          if (P.hold && P.stuck > 2.5 && (pl.still || 0) > PASS.wait && Math.abs(c.shift) > 0.3) { const p2 = this.passPlan(c, pl, sStop); if (p2) P = c.pass = p2; } // застряли сбоку от такси — объезжаем заново
        }
        vT = Math.min(vT, PASS.vmax);
        // пока не в своей полосе, к перекрёстку ближе, чем нужно для возврата, не подъезжаем
        if (Math.abs(c.shift) > 0.3 && (P.ph !== 'in' || P.hold)) { const d = sStop - Math.abs(c.shift) / PASS.k - 0.2 - c.s; vT = Math.min(vT, d > 0 ? Math.sqrt(2 * 3.4 * d) : 0); }
        if (P.ph === 'back') vT = 0;
      }
      // препятствия впереди: другие машины, игрок, пешеходы. Патруль в погоне идёт по осевой — ему мешает только то, что прямо перед носом.
      // В объезде счёт точнее: мешает всё, с чем не разойтись бортами, зато подъезжаем ближе
      let gap = 99; const lane = fast ? 1.15 : 1.75, PM = !!P && P.ph !== 'back', mg = PM ? 0.6 : 1.6;
      const chk = (ox, oz, ol, ow, oy = 0) => { if (Math.abs(oy - (c.y || 0)) > 3) return; const rx = ox - c.x, rz = oz - c.z, ah = rx * c.fx + rz * c.fz, sd = Math.abs(rx * c.fz - rz * c.fx); if (ah > 0.5 && ah < (fwy ? 40 : 18) && sd < (PM ? (c.wid + ow) / 2 + 0.3 : lane)) gap = Math.min(gap, ah - (c.len + ol) / 2); };
      // на изгибе шоссе впереди идущий по своей полосе виден не прямо по курсу — считаем по длине ребра
      const bend = e.pts.length > 2 && c.st === 'edge';
      for (const o of this.cars) if (o !== c) { if (bend && o.e === e && o.from === c.from && o.st === 'edge') { const ah = o.s - c.s; if (ah > 0.5 && ah < 40 && Math.abs(this.off(e, o.lane, o) - this.off(e, c.lane, c)) < lane) gap = Math.min(gap, ah - (c.len + o.len) / 2); } else chk(o.x, o.z, o.len, o.wid, o.y || 0); }
      let blockedByPlayer = false;
      if (sees) { const g0 = gap; if (pk) chk(pl.x, pl.z, pk.hl * 2, pk.hw * 2, 0); else chk(pl.x, pl.z, pl.len, pl.wid, 0); if (gap < g0 && gap < 6) blockedByPlayer = true; }
      if (!(this.ghost && !c.cop)) for (const o of this.obst) if (o !== pl) chk(o.x, o.z, o.len, o.wid, 0); // остальные помехи — просто тормозим
      if (peds && c.v > 0.2 && peds.crossingNear(c.x + c.fx * (c.len / 2 + 3), c.z + c.fz * (c.len / 2 + 3), 3.4)) gap = Math.min(gap, 0.5);
      if (gap < (fwy ? 45 : 30)) vT = Math.min(vT, gap > mg ? Math.sqrt(2 * (quick ? 6 : 3.4) * (gap - mg)) : 0);
      if (c.bumped > 0 || c.halt) vT = 0; // halt — тормозит и стоит (патруль высаживает полицейских; водитель под прицелом)
      if (panic) vT = Math.max(vT, gap > 3 ? 13 : vT);
      const v0 = c.v;
      c.v += Math.max((quick ? -10 : -7) * dt, Math.min((quick ? 5.5 : 2.6) * dt, vT - c.v)); if (c.v < 0) c.v = 0;
      if (em) c.blockT = blockedByPlayer && c.v < 3 ? (c.blockT || 0) + dt : Math.max(0, (c.blockT || 0) - dt * 0.5); // скорая уткнулась в такси — сколько стоит
      if (c.sig) { const br = c.v < v0 - 0.35 * dt || c.v < 0.25 ? 1 : 0; c.sig.x += (br - c.sig.x) * Math.min(1, dt * 14); c.sig.y = turnSide > 0 ? 1 : 0; c.sig.z = turnSide < 0 ? 1 : 0; }
      // сигналит, если игрок долго мешает
      if (blockedByPlayer && c.v < 0.3 && !hot) { c.wait += dt; if (c.wait > 3.5 && c.honk <= 0) { this.events.push({ t: 'honk', x: c.x, z: c.z }); c.honk = 5 + R() * 4; } } else c.wait = Math.max(0, c.wait - dt * 2);
      c.honk -= dt; c.idle = c.v < 0.05 ? (c.idle || 0) + dt : 0;
      // объезд: сдвиг вбок идёт только вместе с ходом вперёд — машина рулит, а не скользит боком
      c.latV = 0;
      if (P) {
        if (P.ph === 'back') {
          // сдаём назад, пока сзади свободно; кто-то подъехал — ждём, не дождались — отменяем
          let clear = true; for (const o of this.cars) if (o !== c) { const rx = o.x - c.x, rz = o.z - c.z, bh = -(rx * c.fx + rz * c.fz), sd = Math.abs(rx * c.fz - rz * c.fx); if (bh > 0 && bh < (c.len + o.len) / 2 + 1.1 && sd < 1.9) { clear = false; break; } }
          c.v = 0;
          if (clear) { const d = Math.min(P.back, 1.5 * dt); c.s -= d; P.back -= d; if (P.back <= 1e-3) P.ph = 'out'; } else if (P.t > 4) P.ph = 'in';
        } else {
          const want = P.ph === 'in' ? (P.hold ? c.shift : 0) : P.y, df = want - c.shift, st = Math.sign(df) * Math.min(Math.abs(df), Math.min(PASS.k * c.v, PASS.lat) * dt, Math.abs(df) * 6 * dt + 0.004);
          c.shift += st; c.latV = dt > 0 ? st / dt : 0;
          if (P.ph === 'in' && !P.hold && Math.abs(c.shift) < 0.06) { if (P.done) this.passes++; c.pass = null; c.passCd = 1; }
        }
      }
      const ds = c.v * dt;
      if (c.st === 'edge') {
        c.s += ds;
        if (c.s >= sOut && c.hold === T) {
          const pts = []; turnPath(c.to, e, c.next, this.off(e, c.lane, c), this.off(c.next, c.nextLane, c), pts, 8);
          const L = [0]; for (let i = 1; i < pts.length; i++) L.push(L[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
          c.turn = { pts, L, d: 0, straight: pts.length === 2 }; c.st = 'turn';
        } else if (c.s >= sOut) c.s = sOut; else this.place(c);
      }
      if (c.st === 'turn') {
        const t = c.turn; t.d += ds;
        const tot = t.L[t.L.length - 1];
        if (t.d >= tot) {
          const ne = c.next, from = c.to, to = other(ne, from);
          c.e = ne; c.from = from; c.to = to; c.lane = c.nextLane; c.next = null; c.st = 'edge'; c.turn = null;
          c.s = edgeBack(nodes[from], ne) + SW * 0.5 + (t.d - tot);
          c.rel = nodes[from]; this.place(c);
        } else {
          let i = 1; while (i < t.L.length - 1 && t.L[i] < t.d) i++;
          const k = (t.d - t.L[i - 1]) / Math.max(1e-6, t.L[i] - t.L[i - 1]), a = t.pts[i - 1], b = t.pts[i];
          c.x = a[0] + (b[0] - a[0]) * k; c.z = a[1] + (b[1] - a[1]) * k; c.y = nodes[c.to].y || 0; c.slT = 0;
          const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; c.fx = (b[0] - a[0]) / l; c.fz = (b[1] - a[1]) / l;
        }
      }
      // отпустить перекрёсток, когда уехали
      // (у перекрёстков под углом — как только задний бампер покинул перекрёсток: перегоны там бывают короткими, и машина, ждущая следующий узел, не должна держать прошлый)
      if (c.rel && c.st === 'edge' && c.s > (c.rel.gen ? edgeBack(c.rel, c.e) + c.len / 2 + 0.6 : edgeBack(c.rel, c.e) + SW * 0.5 + 5)) { if (c.rel.lock === c) c.rel.lock = null; if (c.hold === c.rel) c.hold = null; c.rel = null; }
      const ta = Math.atan2(c.fx, c.fz) - (c.latV ? Math.atan2(c.latV, Math.max(c.v, 0.8)) : 0); let d = ta - c.a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; c.a += d * Math.min(1, dt * 9);
      // колёса: катятся по своему радиусу, передние повёрнуты на угол, который даёт такой поворот машины на такой скорости
      if (c.spinU && dt > 0) {
        const yr = d * Math.min(1, dt * 9) / dt, st = Math.max(-0.55, Math.min(0.55, Math.atan2(c.wb * yr, Math.max(c.v, 1.5))));
        c.steerV += (st - c.steerV) * Math.min(1, dt * 8); c.spinA = (c.spinA + c.v * dt / c.wr) % (Math.PI * 2); c.spinU.set(c.spinA, c.steerV);
      }
      c.sl = (c.sl || 0) + ((c.slT || 0) - (c.sl || 0)) * Math.min(1, dt * 7); c.mesh.position.set(c.x, c.y || 0, c.z); c.mesh.rotation.y = c.a; c.mesh.rotation.x = c.sl ? -Math.atan(c.sl) : 0;
      // мигалка: синий и красный огни вспыхивают по очереди, каждый — двумя короткими вспышками
      if (c.bar) {
        const lit = c.hot || !!c.em || !!c.flash; if (c.bar.visible !== lit) c.bar.visible = lit; // flash — скорая стоит на вызове с мигалкой
        if (lit) flashBar(c.bar, this.time);
      }
      if (player && !(this.ghost && !c.cop)) { const dx = c.x - player.x, dz = c.z - player.z; if (dx * dx + dz * dz < (this.wide ? 4200 : 900)) { const r = c.wid * 0.5, o = c.len * 0.5 - r, sx = Math.sin(c.a), sz = Math.cos(c.a), n = c.len > 6 ? Math.ceil(c.len / (c.wid * 0.9)) : 3; for (let i = 0; i < n; i++) { const k = i / (n - 1) * 2 - 1; this.dyn.push({ x: c.x + sx * o * k, z: c.z + sz * o * k, y: c.y || 0, r, owner: c, vx: c.fx * c.v, vz: c.fz * c.v }); } } } // автобус длинный — кругов больше
    }
  }
  // едет ли кто-то рядом с точкой (для пешеходов у перехода)
  near(x, z, r = 10) { for (const c of this.cars) if (c.v > 1) { const dx = c.x - x, dz = c.z - z; if (dx * dx + dz * dz < r * r) return true; } return false; }
}
