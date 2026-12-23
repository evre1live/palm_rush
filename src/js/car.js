// Машина игрока: аркадная физика, столкновения, подвеска «на глаз», двери и багажник.
import * as THREE from 'three';
import { Batch, shade } from './geom.js';
import { C } from './config.js';
import { CARS, buildCar, specOf } from './vehicles.js';
import { model, carMat, innerMat, cutUniforms, sigUniforms, dentUniforms, lampGlow, glassMat, GLASS_TINT, carSeats, paintUniforms, setPaint, rangeGeo } from './models.js';
import { buildTune } from './tune.js';
import { queryColliders, surfaceR, nodes, CURB, hardSurf, landAt, sandY, NZ, levelY, overAt } from './map.js';
import { makeMain, TEX, addKeepA } from './gfx.js';
const DMG = { speed: 0.1 }; // битая машина едет медленнее
import { rampAt } from './ramps.js';
import { tireSteer, tireStep } from './tire.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const DYN = 2; // порядок отрисовки подвижных объектов
// свет ночью (этап 6): beam — сила пятна фар на дороге в полной ночи, beamLen — его длина, м (у машин потока — на 1,3 м короче)
// hdr — во сколько раз светлеет дорога под фарами, когда у кадра есть запас по яркости (этап 22): свет умножает то, на что падает —
// зерно асфальта и разметка видны и под фарами, а не закрашены ровным пятном; без запаса — прежнее пятно, прибавляется к цвету
export const NIGHT_LIGHT = { beam: 0.92, beamLen: 12.5, hdr: 34, tint: [1.15, 1.6, 0.95] };
let beamHdr = false, beamN = 0;
export function beamMode(on) { // on — кадр рисуется с запасом по яркости (U.uHdr > 1)
  if (!beamMat || on === beamHdr) return; beamHdr = on;
  beamMat.blendSrc = on ? THREE.DstColorFactor : THREE.SrcAlphaFactor; beamMat.premultipliedAlpha = on; beamMat.needsUpdate = true; beamTint();
}
function beamTint() { if (!beamMat) return; const k = Math.max(0, beamN * NIGHT_LIGHT.beam - 0.12), T = NIGHT_LIGHT.tint; if (beamHdr) beamMat.color.setRGB(k * NIGHT_LIGHT.hdr * T[0], k * NIGHT_LIGHT.hdr * T[1], k * NIGHT_LIGHT.hdr * T[2]); else beamMat.color.setScalar(k); } // tint — ночной асфальт сиреневый, а свет фар тёплый
let sharedMat = null, xrayMat = null, beamMat = null, blobMat = null;
export function carMaterials() {
  if (!sharedMat) {
    sharedMat = makeMain();
    xrayMat = new THREE.MeshBasicMaterial({ color: 0x62eeae, opacity: 0.4, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, depthFunc: THREE.GreaterDepth, depthWrite: false, toneMapped: false,
      stencilWrite: true, stencilRef: 1, stencilFunc: THREE.NotEqualStencilFunc, stencilZPass: THREE.ReplaceStencilOp });
    beamMat = addKeepA(new THREE.MeshBasicMaterial({ map: TEX.beam, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, color: 0x000000 }));
    // тень под днищем: машина «стоит» на дороге и вечером, когда тень от солнца слабая. С этапа 13 тень повторяет очертания кузова:
    // под ним плотная, к краям сходит на нет за полметра (раньше было круглое мягкое пятно, едва заметное у колёс).
    // aBox вершины: её место в метрах от середины кузова и полуразмеры кузова (blobGeo); в дымке тень тает вместе с машиной
    blobMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, toneMapped: false, fog: true,
      uniforms: { ...THREE.UniformsLib.fog, uK: { value: 0.62 } },
      vertexShader: `attribute vec4 aBox; varying vec4 vBox; varying float vDep;
void main() { vBox = aBox; vec4 mv = modelViewMatrix * vec4(position, 1.0); vDep = -mv.z; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform float uK; uniform float fogNear; uniform float fogFar; varying vec4 vBox; varying float vDep;
void main() {
  vec2 q = abs(vBox.xy) - (vBox.zw - 0.3); float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - 0.3; // расстояние до скруглённого очертания кузова
  float a = 1.0 - smoothstep(-0.3, 0.6, d); a *= a * (1.0 - smoothstep(fogNear, fogFar, vDep));
  gl_FragColor = vec4(0.0, 0.0, 0.0, a * uK);
}` });
  }
  return { sharedMat, xrayMat, beamMat, blobMat };
}
// прямоугольник тени под машиной: шириной W и длиной len (плюс поля, где тень сходит на нет), середина по длине — zc, высота над дорогой — y
export function blobGeo(W, len, zc, y) {
  const g = new THREE.PlaneGeometry(W + 1.5, len + 1.7); g.rotateX(-Math.PI / 2);
  const p = g.attributes.position, a = new Float32Array(p.count * 4);
  for (let i = 0; i < p.count; i++) { a[i * 4] = p.getX(i); a[i * 4 + 1] = p.getZ(i); a[i * 4 + 2] = W / 2; a[i * 4 + 3] = len / 2; }
  g.setAttribute('aBox', new THREE.BufferAttribute(a, 4)); g.translate(0, y, zc);
  return g;
}
// треугольники модели рядом с частью (дверью, колесом): часть рисуется ими, а точную границу режет шейдер
function subGeo(geo, inside) {
  const p = geo.attributes.position.array, ix = geo.index.array, out = [];
  for (let i = 0; i < ix.length; i += 3) { const a = ix[i] * 3, b = ix[i + 1] * 3, c = ix[i + 2] * 3; if (inside(p[a], p[a + 1], p[a + 2]) || inside(p[b], p[b + 1], p[b + 2]) || inside(p[c], p[c + 1], p[c + 2])) out.push(ix[i], ix[i + 1], ix[i + 2]); }
  const g = new THREE.BufferGeometry();
  for (const k of ['position', 'normal', 'uv']) g.setAttribute(k, geo.attributes[k]);
  g.setIndex(new THREE.BufferAttribute(new (ix.constructor)(out), 1)); g.boundingSphere = geo.boundingSphere; g.boundingBox = geo.boundingBox;
  return g;
}
// части кузова, которые открываются
function doorBatch(S, col, side) {
  const b = new Batch(), hw = S.W / 2, z0 = -1.0, z1 = -0.04, x = 0.035 * side;
  // панель двери (ось вращения — передняя кромка, локальный ноль)
  b.box2(Math.min(0, x), 0.34, z0 - z1, Math.max(0, x), S.belt, 0, col, { f: 63 });
  b.box2(Math.min(0, x * 0.7), S.belt, z0 - z1 + 0.05, Math.max(0, x * 0.7), S.roof - 0.1, -0.05, 0xfff0d2, { f: 63 });
  b.box2(Math.min(0, x * 0.9), S.belt + 0.06, z0 - z1 + 0.12, Math.max(0, x * 0.9), S.roof - 0.17, -0.12, C.glass, { f: 63 });
  b.box2(Math.min(0, x * 1.3), S.belt - 0.22, z0 - z1 + 0.12, Math.max(0, x * 1.3), S.belt - 0.18, z0 - z1 + 0.3, C.chrome, { f: 63 });
  return { b, pivot: [side * (hw + 0.012), 0, z1] };
}
function lidBatch(S, col, kind) {
  const b = new Batch(), hw = S.W / 2;
  if (kind === 'sedan') { b.box2(-hw + 0.12, 0, -0.82, hw - 0.12, 0.04, 0, col, { f: 63 }); return { b, pivot: [0, S.trunkY + 0.005, S.L0 + 0.92], axis: 'x', open: 1.15 }; }
  // задняя дверь универсала и минивэна
  b.box2(-hw + 0.1, -0.95, -0.05, hw - 0.1, 0, 0, col, { f: 63 }); b.box2(-hw + 0.22, -0.5, -0.07, hw - 0.22, -0.08, -0.05, C.glass, { f: 63 });
  return { b, pivot: [0, S.roof - 0.05, S.L0 - 0.01], axis: 'x', open: 1.25 };
}

export class PlayerCar {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group(); this.bodyG = new THREE.Group(); this.group.add(this.bodyG);
    scene.add(this.group);
    this.x = 0; this.z = 0; this.a = 0; this.vx = 0; this.vz = 0; this.speed = 0; this.vf = 0; this.vl = 0;
    this.steer = 0; this.roll = 0; this.pitch = 0; this.rollV = 0; this.pitchV = 0; this.bump = 0; this.bumpV = 0;
    this.locked = false; this.impact = 0; this.skid = 0; this.onWalk = false;
    this.wheelSpin = 0; this.wheelSpinR = 0;
    this.air = 0; this.fly = false; this.vy = 0; this.ramp = null; this.airPitch = 0; this.slideK = 0; // трамплины (этап 11.3): высота над землёй, полёт, вертикальная скорость; slideK — занос после ручника
    this.doorOpen = [0, 0]; this.doorTarget = [0, 0]; this.lidOpen = 0; this.lidTarget = 0;
    this.id = null; this.spec = null; this.up = { tires: 0, brakes: 0, engine: 0, susp: 0 };
    this.events = [];
    this._col = [];
    this.dents = []; this.damage = 0; this.sigU = null; this.dentU = null; this.blinkL = 0; this.blinkR = 0; this.steerT = 0; this.inThr = 0; this.inHand = false; this.hit = null;
  }
  // краска кузова и диски: цвета 0xRRGGBB или null (как в модели)
  // грязь 0…1 (этап 11.11, grime.js): налёт в шейдере краски; у машины из кода не видна
  setDirt(d) { this.dirt = d; if (this.paintU) this.paintU.uDirt.value.x = d; }
  setLook(body, rim) { this.look = { body: body == null ? null : body, rim: rim == null ? null : rim }; setPaint(this.paintU, this.look.body, this.look.rim); if (this.tuneG) this.setTune(this.tune); }
  // тюнинг (этап 19): t — { wing: 'none' | 'duck' | 'gt', kit: 'none' | 'kit' }; детали — в tune.js; у машины из кода мест для них нет
  setTune(t) {
    this.tune = t ? { wing: t.wing || 'none', kit: t.kit || 'none' } : null;
    if (this.tuneG) { this.bodyG.remove(this.tuneG); for (const m of this.tuneG.children) if (m.userData.own) m.geometry.dispose(); this.tuneG = null; }
    const tm = this.model ? model(this.model) : null; if (!this.tune || !tm) return false;
    const col = this.look && this.look.body != null ? this.look.body : (this.paintCol != null ? this.paintCol : 0x8d8a99);
    this.tuneG = buildTune(this, tm, this.tune, col); this.bodyG.add(this.tuneG); return this.tuneG.children.length > 0;
  }
  // dents — сохранённые вмятины этой машины (после перезагрузки страницы кузов остаётся битым, пока не починят)
  setModel(id, up, dents) {
    if (up) this.up = up;
    const M = carMaterials();
    this.id = id; const spec = this.spec = CARS[id]; this.cutU = null; this.paintU = null; if (!this.look) this.look = { body: null, rim: null }; this.doorZ = -0.55; this.sigU = null; this.dentU = null; this.dents = []; this.damage = 0;
    for (const c of [...this.bodyG.children]) { this.bodyG.remove(c); if (c.geometry && !c.userData.shared) c.geometry.dispose(); if (c.userData.own && c.material) c.material.dispose(); }
    for (const c of [...this.group.children]) if (c !== this.bodyG) { this.group.remove(c); if (c.geometry && c.userData.own) c.geometry.dispose(); }
    const tm = spec.model ? model(spec.model) : null;
    this.model = tm ? tm.id : null;
    this.seats = tm ? carSeats(tm.meta) : null; // места в салоне: водитель и пассажиры (люди-модели сидят внутри)
    let S;
    if (tm) {
      // модель из Tripo: кузов одним куском, размеры для физики — прежние
      S = this.S = { ...specOf(spec), L0: tm.meta.L0, L1: tm.meta.L1, W: tm.meta.W, ...(tm.meta.wheels ? { ax1: tm.meta.wheels[0][2], ax0: tm.meta.wheels[2][2], wr: tm.meta.wr || 0.33 } : {}) };
      const me = tm.meta, pr = me.parts, hw = me.W / 2;
      const cut = this.cutU = pr ? cutUniforms() : null;
      const sig = this.sigU = sigUniforms(me), dent = this.dentU = dentUniforms(); // огни и вмятины — свои у этой машины
      const paint = this.paintU = paintUniforms(me); setPaint(paint, this.look.body, this.look.rim); paint.uDirt.value.x = this.dirt || 0; // краска и диски; грязь
      // части делятся между всеми показами модели: геометрия считается один раз
      const PG = tm.partGeo || (tm.partGeo = {});
      const part = (keep, inside) => { const g = inside ? (PG[keep] || (PG[keep] = subGeo(tm.geo, inside))) : tm.geo; const m = new THREE.Mesh(g, carMat(tm.tex, {}, cut, keep, sig, dent, paint)); m.renderOrder = DYN; m.userData.shared = true; return m; }; // тень даёт кузов целиком
      // кузов без колёс-деталей (их треугольники в конце сетки): колёса рисуются сами и крутятся
      const bodyGeo = tm.bodyTris != null ? (PG.body || (PG.body = rangeGeo(tm.geo, 0, tm.bodyTris))) : tm.geo;
      const spin = this.spinU = !pr && me.wheelTris && tm.geo.attributes.aWheel ? { uWheelC: { value: tm.wc || (tm.wc = me.wheels.map((w, i) => new THREE.Vector4(w[0], w[1], w[2], i < 2 ? 1 : 0))) }, uSpin: { value: new THREE.Vector2() } } : null;
      const body = pr ? part(-1) : new THREE.Mesh(spin ? tm.geo : bodyGeo, carMat(tm.tex, {}, null, -1, sig, dent, paint, spin)); if (pr) body.geometry = bodyGeo; body.castShadow = true; body.receiveShadow = true; body.renderOrder = DYN; body.userData.shared = true;
      const xr = this.xr = new THREE.Mesh(tm.geo, M.xrayMat); xr.renderOrder = DYN - 1; xr.userData.shared = true; xr.visible = !!this.xrOn;
      const lg = this.lampG = lampGlow(me.L0, me.L1, me.W, sig, 0.95, me.lampH); lg.visible = this.lights !== false;
      this.lampP0 = lg.geometry.attributes.position.array.slice(); this.broken = 0; this.bumperOff = [false, false]; // разбитые огни и бампер (этап 4)
      if (me.paint) { const [h, s, v] = me.paint, f = (n) => { const k = (n + h / 60) % 6; return v - v * s * Math.max(0, Math.min(k, 4 - k, 1)); }; this.paintCol = (Math.round(f(5) * 255) << 16) | (Math.round(f(3) * 255) << 8) | Math.round(f(1) * 255); } // заводская краска модели — цвет обломков
      this.bodyG.add(body, xr, lg);
      // пустой кузов (без салона): его изнанка — тёмная; то же у дверей и багажника
      const inner = (geo, keep) => { const mi = new THREE.Mesh(geo, innerMat(cut, keep, dent)); mi.renderOrder = DYN; mi.userData.shared = true; mi.userData.own = true; return mi; };
      if (me.hollow) this.bodyG.add(inner(bodyGeo, -1));
      // стёкла — оболочка кабины; стекло открытой двери не рисуется
      if (tm.glassGeo) { const gl = new THREE.Mesh(tm.glassGeo, glassMat(cut, GLASS_TINT[me.id] || 0)); gl.renderOrder = DYN; gl.userData.shared = true; gl.userData.own = true; this.bodyG.add(gl); }
      this.doors = []; this.lid = null; this.wheels = [];
      if (!pr && me.wheels) this.wheels = me.wheels.map((w, i) => { const piv = new THREE.Group(); piv.add(new THREE.Group()); piv.userData = { front: i < 2, x: w[0], y: w[1], z: w[2], r: w[3] || me.wr, h: 0 }; return piv; });
      if (pr) {
        // двери: 0 — левая по ходу (+X), 1 — правая; петля у передней кромки, у минивэна дверь сдвижная
        const d = pr.door;
        for (const side of [1, -1]) {
          const k = side > 0 ? 0 : 1, x0 = side > 0 ? hw - d.in : -hw - 0.3, x1 = side > 0 ? hw + 0.3 : -hw + d.in;
          cut.uBoxMin.value[k].set(x0, d.y[0], d.z[0]); cut.uBoxMax.value[k].set(x1, d.y[1], d.z[1]);
          const g = new THREE.Group(), m = part(k, (x, y, z) => x > x0 - 0.06 && x < x1 + 0.06 && y > d.y[0] - 0.06 && y < d.y[1] + 0.06 && z > d.z[0] - 0.06 && z < d.z[1] + 0.06); g.position.set(side * (hw - 0.03), 0, d.z[1]); m.position.copy(g.position).negate(); g.add(m);
          if (me.hollow) { const mi = inner(m.geometry, k); mi.position.copy(m.position); g.add(mi); }
          g.userData = { side, slide: d.slide || 0, bx: g.position.x, bz: g.position.z }; g.visible = false; this.bodyG.add(g); this.doors.push(g);
        }
        // багажник или задняя дверь
        const l = pr.lid; cut.uBoxMin.value[2].set(-l.ax, l.y[0], l.z[0]); cut.uBoxMax.value[2].set(l.ax, l.y[1], l.z[1]);
        const lg = this.lid = new THREE.Group(), lm = part(2, (x, y, z) => Math.abs(x) < l.ax + 0.06 && y > l.y[0] - 0.06 && y < l.y[1] + 0.06 && z > l.z[0] - 0.06 && z < l.z[1] + 0.06); lg.position.set(0, l.hinge[0], l.hinge[1]); lm.position.copy(lg.position).negate(); lg.add(lm); lg.userData.open = l.open; lg.visible = false; this.bodyG.add(lg);
        if (me.hollow) { const li = inner(lm.geometry, 2); li.position.copy(lm.position); lg.add(li); }
        // колёса: крутятся и поворачивают; за ними — тёмные ниши, чтобы не просвечивало насквозь.
        // Колёса висят не на кузове: кузов кренится и приседает, а колёса стоят на земле.
        // Колесо-деталь модели — свои треугольники целиком (без кусочков крыла). Колесо, слитое с кузовом, вырезается цилиндром
        // по меркам протектора: рисуется его нижняя половина и её отражение наверх (верх колеса в модели прикрыт крылом,
        // его кусочки крутились бы вместе с колесом; у отражения шов совпадает сам собой).
        const nb = new Batch(), WT = me.wheelTris || [];
        this.wheels = me.wheels.map((w, i) => {
          const r = w[3] || me.wr, hwW = w[4] || 0.12, piece = WT[i] && tm.bodyTris != null;
          if (piece) cut.uWheel.value[i].set(0, -9, 0, 0);
          else { cut.uWheel.value[i].set(w[0], w[1], w[2], r + 0.012); cut.uWheelW.value.setComponent(i, hwW + 0.015); }
          const piv = new THREE.Group(), spin = new THREE.Group(); piv.position.set(w[0], w[1], w[2]); piv.add(spin);
          piv.userData = { front: i < 2, x: w[0], y: w[1], z: w[2], r, h: 0 };
          const add = (geo, keep, flip) => { const m = new THREE.Mesh(geo, carMat(tm.tex, {}, cut, keep, sig, null, paint)); m.renderOrder = DYN; m.castShadow = true; m.userData.shared = true; m.position.set(-w[0], -w[1], -w[2]); const h = new THREE.Group(); if (flip) h.scale.y = -1; h.add(m); spin.add(h); };
          if (piece) add(PG['w' + i] || (PG['w' + i] = rangeGeo(tm.geo, WT[i][0], WT[i][1])), 20, false);
          else { const g = PG['c' + i] || (PG['c' + i] = subGeo(tm.geo, (x, y, z) => Math.abs(x - w[0]) < hwW + 0.05 && Math.hypot(y - w[1], z - w[2]) < r + 0.06)); add(g, 30 + i, false); add(g, 30 + i, true); }
          this.group.add(piv);
          const sx = Math.sign(w[0]), xi = Math.abs(w[0]) - hwW - 0.06;
          nb.box2(Math.min(sx * xi, sx * (xi + 0.03)), 0.06, w[2] - r - 0.05, Math.max(sx * xi, sx * (xi + 0.03)), r * 2 + 0.03, w[2] + r + 0.05, 0x1c161e, { f: 63 });
          return piv;
        });
        const niche = new THREE.Mesh(nb.build(), M.sharedMat); niche.renderOrder = DYN; this.bodyG.add(niche);
        this.doorZ = (d.z[0] + d.z[1]) / 2;
      } else { const L1 = tm.meta.L1, L = L1 - tm.meta.L0, k = tm.meta.kind; this.doorZ = this.seats ? this.seats[0].z + 0.1 : k === 'bus' ? L1 - 1.3 : k === 'van' || k === 'amb' ? L1 - 1.5 : L1 - L * 0.42; } // дверь без разметки — у водительского места, а не за серединой кузова (0.24.0)
    } else {
      const paintCol = this.look.body == null ? (spec.body || 0xff7fb0) : this.look.body; // машина из кода: краска — цветом самого кузова
      const car = buildCar(spec.kind, { body: paintCol, roof: spec.roof }, { taxi: !!spec.taxi });
      S = this.S = spec.dims ? { ...car.S, ...spec.dims } : car.S;
      // тёмные проёмы под дверями и багажником
      const hw = S.W / 2;
      for (const s of [-1, 1]) car.b.box2(s * (hw + 0.004) - 0.002, 0.36, -1.0, s * (hw + 0.004) + 0.002, S.roof - 0.12, -0.06, 0x2a1c26, { f: s > 0 ? 1 : 2 });
      const geo = car.b.build();
      const body = new THREE.Mesh(geo, M.sharedMat); body.castShadow = true; body.receiveShadow = true; body.renderOrder = DYN;
      // силуэт рисуется после города, но до машин и людей: просвечивает только сквозь дома и деревья
      const xr = this.xr = new THREE.Mesh(geo, M.xrayMat); xr.renderOrder = DYN - 1; xr.visible = !!this.xrOn; this.lampG = null;
      this.bodyG.add(body, xr);
      // двери (0 — левая по ходу, 1 — правая)
      this.doors = [];
      for (const side of [1, -1]) { const d = doorBatch(S, paintCol, side); const m = new THREE.Mesh(d.b.build(), M.sharedMat); m.castShadow = true; m.renderOrder = DYN; m.position.set(d.pivot[0], d.pivot[1], d.pivot[2]); m.userData.side = side; this.bodyG.add(m); this.doors.push(m); }
      const L = lidBatch(S, paintCol, spec.kind); this.lid = new THREE.Mesh(L.b.build(), M.sharedMat); this.lid.position.set(L.pivot[0], L.pivot[1], L.pivot[2]); this.lid.userData.open = L.open; this.lid.castShadow = true; this.lid.renderOrder = DYN; this.bodyG.add(this.lid);
      // колёса
      const wg = car.wheel.build();
      this.wheels = car.wheels.map((w, i) => { const piv = new THREE.Group(); piv.position.set(w[0], w[1], w[2]); const m = new THREE.Mesh(wg, M.sharedMat); m.castShadow = true; m.renderOrder = DYN; piv.add(m); this.group.add(piv); piv.userData = { front: i < 2, x: w[0], y: w[1], z: w[2], r: S.wr, h: 0 }; return piv; });
    }
    // свет фар
    const bg = new THREE.PlaneGeometry(7.4, NIGHT_LIGHT.beamLen); bg.rotateX(-Math.PI / 2); bg.translate(0, 0.05, S.L1 + NIGHT_LIGHT.beamLen / 2 - 0.3);
    this.beam = new THREE.Mesh(bg, M.beamMat); this.beam.renderOrder = 8; this.beam.visible = this.lights !== false; this.group.add(this.beam); this.beamL1 = S.L1; // бампер — для света фар на стенах (этап 12)
    this.len = S.L1 - S.L0; this.wid = S.W;
    this.wheelR = this.wheels.length ? this.wheels.reduce((a, w) => a + w.userData.r, 0) / this.wheels.length : S.wr; // колесо катится по своему радиусу
    this.groundWheels(0, true);
    const sg = blobGeo(S.W, this.len, (S.L0 + S.L1) / 2, 0);
    this.blob = new THREE.Mesh(sg, M.blobMat); this.blob.renderOrder = 1; this.blob.userData.own = true; this.group.add(this.blob);
    this.recalc();
    if (dents && dents.length) { this.dents = dents.slice(0, 4).map(d => ({ ...d })); this.applyDents(); }
    this.tuneG = null; if (this.tune) this.setTune(this.tune); // спойлер и обвес — заново на новую модель
  }
  recalc() {
    const s = this.spec, u = this.up;
    const fl = this.flat || 0; // пробитые шины (этап 9): каждая — медленнее и хуже держит дорогу
    this.P = { vmax: s.vmax * (1 + 0.06 * u.engine) * (1 - DMG.speed * (this.damage || 0)) * (1 - 0.11 * fl), acc: s.acc * (1 + 0.13 * u.engine) * (1 - 0.08 * fl), brake: s.brake * (1 + 0.2 * u.brakes), grip: s.grip * (1 + 0.16 * u.tires) * (1 - 0.12 * fl), wb: this.S.ax1 - this.S.ax0, rollK: 1 - 0.2 * u.susp, mass: s.mass || 1.4, drive: s.drive || 'r', wf: s.wf || 0.53, iz: s.iz || 1 };
    { const P = this.P; P.k2 = Math.max(0.8, P.wb * P.wb * P.wf * (1 - P.wf) * P.iz); } // квадрат радиуса инерции: насколько легко раскрутить ударом (этап 26)
  }
  place(x, z, a, y) { this.x = x; this.z = z; this.a = a; this.vx = this.vz = 0; this.yr = 0; this.vl = 0; this.axS = 0; this.slideK = 0; this.speed = 0; this.deck = null; this.el = 0; this.air = 0; this.fly = false; this.vy = 0; this.ramp = null; this.airPitch = 0; this.hv = this.gvy = 0; this.onDeck = false; this.trackDeck(y || 0); this.slope(); this.groundWheels(0, true); this.sync(0); }
  // Рельеф (этап 27): el — высота земли под машиной (на путепроводе — полотна, onDeck), slp — подъём земли по миру (на метр по x и z).
  // Земля уходит вниз быстрее, чем машина падает, — машина отрывается: air растёт, а дальше летит (airStep).
  trackDeck(want, h = 0) {
    if (this.z >= NZ) { if (this.el || this.onDeck) { this.el = 0; this.onDeck = false; this.gvy = this.hv = 0; } return; }
    const old = this.el || 0, at = want !== undefined ? want : old + (this.air || 0), y = levelY(this.x, this.z, at + 0.3); this.onDeck = at > 3 && !!overAt(this.x, this.z); this.el = y;
    if (!(h > 0) || Math.abs(y - old) > 3.4) { this.gvy = this.hv = 0; if (want !== undefined || Math.abs(y - old) > 3.4) this.air = this.fly ? this.air : 0; return; }
    const g = (y - old) / h; this.gvy = (this.gvy || 0) + (g - (this.gvy || 0)) * Math.min(1, h * 16);
    if (this.ramp) return; if (this.fly) { this.air -= y - old; return; }
    this.hv = (this.hv || 0) - 12 * h; let a = (this.air || 0) + this.hv * h - (y - old);
    if (a <= 0.015) { a = 0; this.hv = this.gvy; } else if (a > 0.2 && this.vx * this.vx + this.vz * this.vz > 64) { this.fly = true; this.hill = true; this.vy = this.hv; this.flyT = 0; this.flyX = this.x; this.flyZ = this.z; this.flyTop = a; this.events.push({ t: 'takeoff', v: Math.hypot(this.vx, this.vz), ramp: '', hill: true }); }
    this.air = a;
  }
  // подъём земли под машиной: по ходу и поперёк (для тяги вниз, тени и пятна фар)
  slope() {
    if (this.z >= NZ) { this.slF = this.slS = 0; return; } const fx = Math.sin(this.a), fz = Math.cos(this.a), y = (this.el || 0) + 0.3, d = 1.4, L = (x, z) => levelY(x, z, y);
    this.slF = clamp((L(this.x + fx * d, this.z + fz * d) - L(this.x - fx * d, this.z - fz * d)) / (2 * d), -1.6, 1.6); this.slS = clamp((L(this.x + fz * d, this.z - fx * d) - L(this.x - fz * d, this.z + fx * d)) / (2 * d), -1.6, 1.6);
  }
  // что под колесом: на путепроводе — всегда полотно
  surfAt(x, z) { return this.onDeck && overAt(x, z, 1.2) ? 'road' : surfaceR(x, z); }
  // колёса стоят на земле: на дороге — на асфальте, на тротуаре — на высоте бордюра; каждое колесо само по себе
  // (въехал одним колесом — кузов наклонится). snap — сразу, без плавного подъёма
  groundWheels(dt, snap) {
    const sa = Math.sin(this.a), ca = Math.cos(this.a), k = snap ? 1 : 1 - Math.exp(-dt * 30);
    for (const w of this.wheels) { const u = w.userData, wx = this.x + ca * u.x + sa * u.z, wz = this.z - sa * u.x + ca * u.z, t = this.surfAt(wx, wz); let y = 0; if (t === 'walk' || t === 'block' || t === 'wood') y = CURB; else if (t === 'sand') { const L = landAt(wx, wz); y = L ? sandY(L, wx) : 0; } if (wz < NZ) y = this.air > 0.05 ? 0 : clamp(y + levelY(wx, wz, (this.el || 0) + 0.4) - (this.el || 0), -0.9, 0.9); u.h += (y - u.h) * k; }
  }
  groundY() { const W = this.wheels; return W.length ? W.reduce((a, w) => a + w.userData.h, 0) / W.length : (this.onWalk ? CURB : 0); }
  // in: { thr:-1..1, steer:-1..1 (вправо +), hand:bool, abs:{x,z,mag}|null }
  update(dt, inp, dyn) {
    const P = this.P;
    let thr = inp.thr, st = inp.steer;
    let fx = Math.sin(this.a), fz = Math.cos(this.a);
    if (this.locked) { thr = 0; st = 0; }
    else if (inp.abs && inp.abs.mag > 0.12) {
      // «куда тянешь — туда едет»
      const want = Math.atan2(inp.abs.x, inp.abs.z);
      let d = want - this.a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
      const vf0 = this.vx * fx + this.vz * fz;
      if (Math.abs(d) > 2.25 && vf0 < 3.5) { // назад
        let d2 = d > 0 ? d - Math.PI : d + Math.PI;
        thr = -inp.abs.mag; st = clamp(d2 * 2.2, -1, 1);
      } else { st = clamp(-d * 2.0, -1, 1); thr = inp.abs.mag * clamp(1.25 - Math.abs(d) * 0.5, 0.4, 1); if (Math.abs(d) > 2.25) thr = -1; }
    }
    // пробитые шины: машину водит из стороны в сторону и тянет к той, где спущено
    if (this.flat > 0 && !this.locked) { this.flatT = (this.flatT || 0) + dt; const f = this.flats || [], pull = ((f[1] ? 1 : 0) + (f[3] ? 1 : 0) - (f[0] ? 1 : 0) - (f[2] ? 1 : 0)) * 0.07, k = Math.min(1, Math.abs(this.vf || 0) / 8); st = clamp(st + (Math.sin(this.flatT * 11) * 0.09 * this.flat + pull) * k, -1, 1); }
    // бак пуст: мотор молчит — можно только катиться и тормозить
    if (this.noFuel) { const v0 = this.vx * fx + this.vz * fz; thr = (thr < 0 && v0 > 0.5) || (thr > 0 && v0 < -0.5) ? thr : 0; }
    const sub = Math.max(1, Math.ceil(dt / 0.009)), h = dt / sub;
    this.slope(); this.impact = 0; this.hit = null; this.inThr = thr; this.inHand = !!inp.hand && !this.locked;
    for (let k = 0; k < sub; k++) {
      fx = Math.sin(this.a); fz = Math.cos(this.a);
      const lx = fz, lz = -fx; // влево
      let vf = this.vx * fx + this.vz * fz, vl = this.vx * lx + this.vz * lz;
      const surf = this.surfAt(this.x, this.z);
      const off = !hardSurf(surf), sand = surf === 'sand';
      let a = 0;
      if (thr > 0) a = vf > -0.4 ? P.acc * thr * (1 - Math.pow(Math.max(0, vf) / P.vmax, 2.2)) : P.brake * thr;
      else if (thr < 0) a = vf > 0.5 ? P.brake * thr : P.acc * 0.7 * thr * (1 - Math.pow(Math.min(1, -vf / 6.5), 2));
      if (off && Math.abs(vf) > P.vmax * (sand ? 0.5 : 0.7)) a -= Math.sign(vf) * (sand ? 7 : 4);
      a -= vf * 0.006 * Math.abs(vf) * (17 / P.vmax) + Math.sign(vf) * Math.min(Math.abs(vf) * 3, thr === 0 ? 1.5 : 0.35);
      if (inp.hand && !this.locked) a -= Math.sign(vf) * Math.min(Math.abs(vf) / h, Math.abs(vf) < 5 ? 9 : 7);
      if (this.locked) a = -Math.sign(vf) * Math.min(Math.abs(vf) / h, 14);
      if (this.slF && !this.locked && (Math.abs(vf) > 0.4 || thr !== 0 || Math.abs(this.slF) > 0.3)) { const sl = this.slF; a -= 6.5 * sl + (Math.abs(sl) > 0.34 ? 14 * (sl - 0.34 * Math.sign(sl)) : 0); } // в гору — тяжелее, под гору — быстрее; на откос не въехать
      if (this.fly) a = -vf * 0.02; // в полёте колёса в воздухе: ни газа, ни тормоза
      vf += a * h;
      // занос после ручника (этап 11.3): дёрнул ручник на скорости — задние колёса держат хуже ещё секунду-полторы,
      // пока руль повёрнут, газ нажат и машину несёт боком; так дрифт можно тянуть газом
      if (inp.hand && !this.locked && Math.abs(vf) > 7) this.slideK = 1;
      else if (this.slideK > 0) this.slideK = Math.max(0, this.slideK - h * (Math.abs(st) > 0.3 && thr > 0.2 && Math.abs(vl) > 1.2 ? 0.5 : 3));
      // шины (этап 26, tire.js): у носа и зада свой предел, вес перетекает при разгоне и торможении; положительный угол колёс — влево
      const grip = (sand ? 0.72 : off ? 0.85 : 1) * (1 - 0.16 * (this.wet || 0)); // на мокрой дороге сцепление хуже
      this.axS = (this.axS || 0) + (a - (this.axS || 0)) * Math.min(1, h * 9); this.vf = vf; this.vl = vl; if (!(Math.abs(this.yr) < 12)) this.yr = 0;
      tireSteer(this, P, st, grip, h); if (!this.fly) tireStep(this, P, this.locked ? 0 : thr, !!inp.hand && !this.locked || (this.dead && Math.abs(vf) < 3), grip, h); else this.yr *= Math.exp(-h * 0.6);
      vf = this.vf; vl = this.vl; const yaw = this.yr; this.a += yaw * h;
      this.skid = this.fly ? 0 : Math.max(Math.abs(vl) * 0.75, (Math.max(0, (this.slipF || 0) - 0.17) + Math.max(0, (this.slipR || 0) - 0.17)) * Math.abs(vf) * 1.3); // визг и дым шин — когда шина скользит
      // обратно в мировые координаты (с новым курсом скорость «заносит»)
      this.vx = fx * vf + lx * vl; this.vz = fz * vf + lz * vl;
      this.x += this.vx * h; this.z += this.vz * h;
      if (this.slS && !this.fly && Math.abs(this.slS) > 0.3) { const k = 9 * (this.slS - 0.3 * Math.sign(this.slS)) * h; this.vx -= lx * k; this.vz -= lz * k; } // боком на крутом склоне — сползает
      this.trackDeck(undefined, h);
      this.airStep(h);
      this.collide(dyn);
      // бордюр
      if (off !== this.onWalk && !this.fly && !this.ramp) { this.onWalk = off; if (Math.abs(vf) > 1.5) { this.bumpV += 1.6 + Math.abs(vf) * 0.12; this.events.push({ t: 'curb', v: Math.abs(vf) }); } }
      vf = this.vx * fx + this.vz * fz; vl = this.vx * lx + this.vz * lz; this.vf = vf; this.vl = vl; // после ударов скорость уже другая
      // крен и клевки кузова (пружины считаем мелким шагом — устойчиво при любом dt)
      const latA = this.fly ? 0 : this.latA || 0;
      const tr = clamp(latA * 0.012, -0.11, 0.11) * P.rollK, tp = clamp(-(thr > 0 ? 1 : thr < 0 ? -1.4 : 0) * 0.022 * (Math.abs(vf) > 0.5 || thr > 0 ? 1 : 0), -0.05, 0.05) * P.rollK;
      this.rollV += ((tr - this.roll) * 90 - this.rollV * 11) * h; this.roll += this.rollV * h;
      this.pitchV += ((tp - this.pitch) * 90 - this.pitchV * 11) * h; this.pitch += this.pitchV * h;
      this.bumpV += (-this.bump * 260 - this.bumpV * 16) * h; this.bump += this.bumpV * h;
    }
    if (!(Math.abs(this.roll) < 1)) { this.roll = this.rollV = 0; } if (!(Math.abs(this.pitch) < 1)) { this.pitch = this.pitchV = 0; } if (!(Math.abs(this.bump) < 5)) { this.bump = this.bumpV = 0; }
    this.speed = Math.hypot(this.vx, this.vz);
    // вода: возвращаем на ближайшую дорогу
    if (!this.fly && !(this.air > 0.3) && surfaceR(this.x, this.z) === 'water') { if (this.onWater) this.onWater(this); else this.rescue(); }
    for (let i = 0; i < 2; i++) this.doorOpen[i] += (this.doorTarget[i] - this.doorOpen[i]) * Math.min(1, dt * 9);
    this.lidOpen += (this.lidTarget - this.lidOpen) * Math.min(1, dt * 8);
    // колёса катятся без проскальзывания, по радиусу самой модели; ручник на ходу держит задние — они стоят, машину тащит юзом
    const wr = this.wheelR || this.S.wr;
    this.wheelSpin += this.vf * dt / wr;
    if (!(this.inHand && Math.abs(this.vf) > 0.3)) this.wheelSpinR += this.vf * dt / wr;
    this.groundWheels(dt);
    if (this.hit && this.impact > 3.3) this.dent(this.hit, this.impact);
    // стоп-сигналы: тормоз на ходу, ручник или стоим; поворотники: руль держат в сторону дольше трети секунды; посадка и высадка — аварийка
    if (this.sigU) {
      const vf = this.vf, st = this.steer; // steer > 0 — влево
      this.steerT = Math.abs(st) > 0.14 && Math.abs(vf) > 1.2 ? this.steerT + dt * Math.sign(st) * (Math.sign(st) === Math.sign(this.steerT) || this.steerT === 0 ? 1 : 4) : this.steerT * Math.exp(-dt * 3.5);
      this.steerT = clamp(this.steerT, -1.2, 1.2);
      const haz = this.locked || (this.haz && !this.dead) ? 1 : 0;
      this.blinkL = haz || this.steerT > 0.33 ? 1 : 0; this.blinkR = haz || this.steerT < -0.33 ? 1 : 0;
      const brake = (thr < -0.1 && vf > 0.4) || (thr > 0.1 && vf < -0.4) || this.inHand || (Math.abs(vf) < 0.35 && Math.abs(thr) < 0.05) ? 1 : 0;
      const s = this.sigU.uSig.value; s.x += (brake - s.x) * Math.min(1, dt * 18); s.y = this.blinkL; s.z = this.blinkR;
    }
    this.blob.position.y = this.groundY() + 0.035 - (this.air || 0); { const tx = -Math.atan(this.slF || 0), tz = Math.atan(this.slS || 0); this.blob.rotation.x = tx; this.blob.rotation.z = tz; if (this.beam) this.beam.rotation.x = (this.beam.userData.rx0 || (this.beam.userData.rx0 = this.beam.rotation.x || 1e-9)) + tx; }
    this.sync(dt);
  }
  // Трамплин и полёт. На подъёме машина едет по наклону (air — высота над землёй); слетела с верхнего края вперёд — летит:
  // вертикальная скорость — от скорости вдоль подъёма и его крутизны; приземлилась — толчок и событие land (время в воздухе, дальность)
  airStep(h) {
    if (this.fly) {
      this.vy -= 11 * h; this.air += this.vy * h; this.flyT += h;
      const R = rampAt(this.x, this.z), g = R ? R.y - R.r.y : 0, va = Math.hypot(this.vx, this.vz);
      this.airPitch = -Math.atan2(this.vy, Math.max(4, va)) * 0.55;
      if (this.air <= g) {
        const v = Math.max(0, (this.gvy || 0) - this.vy); this.fly = false; this.hill = false; this.hv = this.gvy || 0; this.air = g; this.vy = 0; this.airPitch = 0; this.bumpV += 1.2 + v * 0.35;
        this.events.push({ t: 'land', v, air: this.flyT, dist: Math.hypot(this.x - this.flyX, this.z - this.flyZ), top: this.flyTop });
      } else this.flyTop = Math.max(this.flyTop, this.air);
      return;
    }
    const R = rampAt(this.x, this.z);
    if (R) { const r = R.r, along = this.vx * r.fx + this.vz * r.fz; this.ramp = R; this.air = R.y - r.y; this.airPitch = -Math.atan(r.h / r.l) * Math.sign(along || 1) * (along >= 0 ? 1 : -1) * 0.95; return; }
    if (this.ramp) {
      const r = this.ramp.r, along = this.vx * r.fx + this.vz * r.fz, top = this.ramp.u > r.l - 0.9;
      this.ramp = null; this.airPitch = 0;
      if (top && along > 2.5) { // слетела с верхнего края вперёд
        this.fly = true; this.vy = along * (r.h / r.l) * 1.15 + 1.0; this.air = r.h; this.flyT = 0; this.flyX = this.x; this.flyZ = this.z; this.flyTop = r.h;
        this.events.push({ t: 'takeoff', v: along, ramp: r.id || '' });
      } else this.air = 0;
    } else if (this.z >= NZ) this.air = 0;
  }
  collide(dyn) {
    const R = this.wid * 0.5, L = this.len;
    const fx = Math.sin(this.a), fz = Math.cos(this.a);
    const cols = queryColliders(this.x, this.z, L, this._col);
    for (let ci = 0; ci < 3; ci++) {
      const o = (ci - 1) * (L * 0.5 - R);
      let cx = this.x + fx * o, cz = this.z + fz * o;
      // удар (этап 26): импульс по законам — вес обеих машин и плечо: угодил в угол — развернёт, тяжёлая отбрасывает лёгкую.
      // o2 — чужая машина (своя физика — толкнём и её; машина потока — запомнит удар в hitV и pushX), иначе — стена
      const hit = (nx, nz, pen, tag, o2 = null) => {
        const m1 = this.P.mass, k1 = this.P.k2, real = o2 && o2.P && o2.vx !== undefined && !o2.gone, m2 = o2 ? (real ? o2.P.mass * (o2.dead ? 0.8 : 1) : o2.mass || 1.5) : 1e9, sh = real ? m2 / (m1 + m2) : 1;
        this.x += nx * pen * sh; this.z += nz * pen * sh; cx += nx * pen * sh; cz += nz * pen * sh; if (real && sh < 1) { o2.x -= nx * pen * (1 - sh); o2.z -= nz * pen * (1 - sh); o2.awake = Math.max(o2.awake || 0, 0.6); }
        const px = cx - nx * R, pz = cz - nz * R, rx = px - this.x, rz = pz - this.z; let v1x = this.vx + this.yr * rz, v1z = this.vz - this.yr * rx, r2x = 0, r2z = 0;
        if (o2) { if (real) { r2x = px - o2.x; r2z = pz - o2.z; v1x -= o2.vx + (o2.yr || 0) * r2z; v1z -= o2.vz - (o2.yr || 0) * r2x; } else { v1x -= Math.sin(o2.a) * (o2.v || 0); v1z -= Math.cos(o2.a) * (o2.v || 0); } }
        const vn = v1x * nx + v1z * nz; if (vn >= 0) return 0;
        const t1 = nx * rz - nz * rx, t2 = real ? nx * r2z - nz * r2x : 0, k2 = real ? o2.P.k2 : 1e9, e = vn < -2 ? 0.22 : 0;
        const J = -(1 + e) * vn / (1 / m1 + 1 / m2 + t1 * t1 / (m1 * k1) + t2 * t2 / (m2 * k2));
        this.vx += J / m1 * nx; this.vz += J / m1 * nz; this.yr = clamp(this.yr + t1 * J / (m1 * k1), -7, 7);
        const tx = -nz, tz = nx, vt = this.vx * tx + this.vz * tz, fr = o2 ? 0.03 : 0.06; this.vx -= tx * vt * fr; this.vz -= tz * vt * fr;
        const im = -vn * (o2 ? clamp(1.6 * m2 / (m1 + m2), 0.12, 1) : 1); if (im > this.impact) { this.impact = im; this.impactTag = tag; this.hit = { x: px, z: pz, nx, nz }; }
        if (real) { o2.vx -= J / m2 * nx; o2.vz -= J / m2 * nz; o2.yr = clamp((o2.yr || 0) - t2 * J / (m2 * k2), -7, 7); o2.awake = Math.max(o2.awake || 0, 2.5); o2.moved = true; const im2 = -vn * clamp(1.6 * m1 / (m1 + m2), 0.12, 1); if (im2 > (o2.bash || 0)) { o2.bash = im2; o2.bashAt = { x: px, z: pz, nx: -nx, nz: -nz }; o2.bashBy = this; } }
        else if (o2) { const h2 = o2.push || (o2.push = { x: 0, z: 0, r: 0 }); h2.x -= J / m2 * nx; h2.z -= J / m2 * nz; h2.r -= (nx * (pz - o2.z) - nz * (px - o2.x)) * J / (m2 * 1.7); }
        return -vn;
      };
      const el = (this.el || 0) + (this.air || 0), hop = (this.air || 0) > 0.9; // над трамплином и в полёте — выше скамеек и столбиков
      for (const c of cols) {
        if (c.dead) continue; // только что сбитое
        if (c.y1 !== undefined ? (el + 1.4 < c.y0 || el - 0.3 > c.y1) : this.onDeck) continue; // отбойник эстакады — только наверху, дома и фонари — только внизу
        if (hop && c.tag !== 'b' && c.tag !== 'palm' && c.tag !== 'tree' && c.tag !== 'tower') continue;
        if (c.t === 0) {
          const px = clamp(cx, c.x0, c.x1), pz = clamp(cz, c.z0, c.z1);
          let dx = cx - px, dz = cz - pz, d2 = dx * dx + dz * dz;
          if (d2 >= R * R) continue;
          if (d2 > 1e-8) { const d = Math.sqrt(d2); hit(dx / d, dz / d, R - d, c.tag); }
          else { // центр внутри прямоугольника — выталкиваем по ближайшей стороне
            const l = cx - c.x0, r = c.x1 - cx, t = cz - c.z0, bt = c.z1 - cz, m = Math.min(l, r, t, bt);
            if (m === l) hit(-1, 0, l + R, c.tag); else if (m === r) hit(1, 0, r + R, c.tag); else if (m === t) hit(0, -1, t + R, c.tag); else hit(0, 1, bt + R, c.tag);
          }
        } else if (c.t === 2) { // отрезок: отбойник шоссе
          const ux = c.x1 - c.x0, uz = c.z1 - c.z0, L2 = ux * ux + uz * uz || 1, t = clamp(((cx - c.x0) * ux + (cz - c.z0) * uz) / L2, 0, 1);
          const dx = cx - c.x0 - ux * t, dz = cz - c.z0 - uz * t, rr = R + c.r, d2 = dx * dx + dz * dz;
          if (d2 < rr * rr && d2 > 1e-8) { const d = Math.sqrt(d2); hit(dx / d, dz / d, rr - d, c.tag); }
        } else {
          const dx = cx - c.x, dz = cz - c.z, rr = R + c.r, d2 = dx * dx + dz * dz;
          if (d2 < rr * rr && d2 > 1e-8) {
            // сбиваемое (гидрант, урна, скамейка, ящик — wreck.js): на скорости летит прочь, машина только чуть теряет ход
            if (c.kn && this.onKnock && this.onKnock(c, this)) { const k = this.knockK || 0.94; this.knockK = 0; this.vx *= k; this.vz *= k; continue; } // столб фонаря тормозит сильнее (этап 12: knockK)
            const d = Math.sqrt(d2); hit(dx / d, dz / d, rr - d, c.tag);
          }
        }
      }
      if (dyn) for (const c of dyn) {
        if (Math.abs((c.el !== undefined ? c.el : c.y || 0) - el) > 2.5 || (this.air || 0) > 1.4) continue; // машина на другом уровне (над нами на эстакаде или под ней) или под нами в прыжке
        const dx = cx - c.x, dz = cz - c.z, rr = R + c.r, d2 = dx * dx + dz * dz;
        if (d2 < rr * rr && d2 > 1e-8) { const d = Math.sqrt(d2), nx = dx / d, nz = dz / d, ow = c.owner && c.owner !== this ? c.owner : null, v = hit(nx, nz, rr - d, c.tag || 'car', ow);
          if (ow) { ow.bumped = 1.2; ow.hitBy = 1; if (v > (ow.hitV || 0)) { ow.hitV = v; ow.hitFrom = { x: cx, z: cz }; ow.hitCar = this; } } }
      }
    }
  }
  // вмятина от удара: место на кузове и глубина — по силе; рядом со старой — старая углубляется
  dent(hit, v) {
    const fx = Math.sin(this.a), fz = Math.cos(this.a), dx = hit.x - this.x, dz = hit.z - this.z, S = this.S, hw = S.W / 2;
    const lx = clamp(dx * fz - dz * fx, -hw, hw), lz = clamp(dx * fx + dz * fz, S.L0, S.L1), nxl = hit.nx * fz - hit.nz * fx, nzl = hit.nx * fx + hit.nz * fz;
    const depth = clamp((v - 2.6) * 0.055, 0.07, 0.3);
    let d = null; for (const o of this.dents) if (Math.hypot(o.x - lx, o.z - lz) < 0.7) { d = o; break; }
    if (d) { d.depth = Math.min(0.38, d.depth + depth * 0.6); d.nx = (d.nx + nxl) / 2; d.nz = (d.nz + nzl) / 2; }
    else { d = { x: lx, z: lz, nx: nxl, nz: nzl, depth }; if (this.dents.length < 4) this.dents.push(d); else { let m = 0; for (let i = 1; i < 4; i++) if (this.dents[i].depth < this.dents[m].depth) m = i; this.dents[m] = d; } }
    this.applyDents(); this.events.push({ t: 'dent' });
  }
  applyDents() {
    let sum = 0;
    for (let i = 0; i < 4; i++) {
      const d = this.dents[i]; if (d) sum += d.depth;
      if (!this.dentU) continue; // машина из кода: вмятин не видно, но счёт им идёт
      const P = this.dentU.uDentP.value[i], D = this.dentU.uDentD.value[i];
      if (!d) { P.set(0, 0, 0, 0); D.set(0, 0, 0); continue; }
      const l = Math.hypot(d.nx, d.nz) || 1; P.set(d.x, 0.62, d.z, 0.55 + d.depth * 2.4); D.set(d.nx / l * d.depth, -d.depth * 0.12, d.nz / l * d.depth);
    }
    this.damage = Math.min(1, sum / 0.85);
    if (this.spec) this.recalc(); // повреждения режут скорость
  }
  repair() { const had = this.dents.length > 0; this.dents = []; this.applyDents(); return had; }
  rescue() {
    let best = null, bd = 1e9;
    for (const n of nodes) { const d = Math.hypot(n.x - this.x, n.z - this.z); if (d < bd) { bd = d; best = n; } }
    this.place(best.x, best.z, this.a); this.events.push({ t: 'rescue' });
  }
  sync() {
    const g = this.group; g.position.set(this.x, (this.el || 0) + (this.air || 0), this.z); g.rotation.y = this.a;
    const b = this.bodyG, W = this.wheels;
    if (W.length === 4) {
      // кузов на колёсах: подъём и наклон по высоте колёс (бордюр), сверху — крен и клевки подвески
      const h = (i) => W[i].userData.h, U0 = W[0].userData, U1 = W[1].userData, U2 = W[2].userData;
      const wb = Math.max(1, U0.z - U2.z), tr = Math.max(0.8, U0.x - U1.x), st = this.steer, ta = Math.tan(Math.abs(st));
      b.position.y = this.bump * 0.06 + (h(0) + h(1) + h(2) + h(3)) / 4;
      b.rotation.x = this.pitch + (this.airPitch || 0) - Math.atan2((h(0) + h(1) - h(2) - h(3)) / 2, wb);
      b.rotation.z = this.roll + Math.atan2((h(0) + h(2) - h(1) - h(3)) / 2, tr);
      // руль по Аккерману: внутреннее к повороту колесо повёрнуто сильнее (оба катятся вокруг одной точки)
      let dl = st, dr = st;
      if (ta > 1e-4) { const R = wb / ta, i = Math.atan(wb / Math.max(0.3, R - tr / 2)), o = Math.atan(wb / (R + tr / 2)); if (st > 0) { dl = i; dr = o; } else { dl = -o; dr = -i; } }
      W.forEach((w, k) => { const u = w.userData; w.position.y = u.y + u.h; w.rotation.y = k === 0 ? dl : k === 1 ? dr : 0; w.children[0].rotation.x = k < 2 ? this.wheelSpin : this.wheelSpinR; });
      if (this.spinU) this.spinU.uSpin.value.set(this.wheelSpin % (Math.PI * 2), st);
    } else { b.position.y = this.bump * 0.06; b.rotation.z = this.roll; b.rotation.x = this.pitch + (this.airPitch || 0); }
    if (this.beam) this.beam.position.y = this.groundY() - (this.air || 0);
    for (const d of this.doors) {
      const o = this.doorOpen[d.userData.side > 0 ? 0 : 1];
      if (d.userData.slide) { d.position.x = d.userData.bx + d.userData.side * Math.min(1, o * 4) * 0.09; d.position.z = d.userData.bz - o * d.userData.slide; }
      else d.rotation.y = -o * 1.1 * d.userData.side;
    }
    if (this.lid) this.lid.rotation.x = this.lidOpen * this.lid.userData.open;
    if (this.cutU) { // часть кузова вырезается, только пока дверь или багажник открыты
      const a = this.doorOpen[0] > 0.004, c = this.doorOpen[1] > 0.004, l = Math.abs(this.lidOpen) > 0.004;
      this.cutU.uBoxOn.value.set(a ? 1 : 0, c ? 1 : 0, l ? 1 : 0); this.doors[0].visible = a; this.doors[1].visible = c; this.lid.visible = l;
    }
  }
  setNight(n) { beamN = n; beamTint(); } // этап 6: фары светят ярче
  // on — в машине кто-то есть: горят фары и огни; xray — силуэт сквозь дома (у машины героя)
  // разбитая фара или фонарь (этап 4): k — 0, 1 задние (+X, −X), 2, 3 передние; свечение гаснет, у двух разбитых передних — и свет на дороге
  breakLamp(k) { const g = this.lampG; if (!g || (this.broken & (1 << k))) return false; this.broken |= 1 << k; const P = g.geometry.attributes.position; for (let v = k * 4; v < k * 4 + 4; v++) P.setXYZ(v, 0, -50, 0); P.needsUpdate = true; if ((this.broken & 12) === 12 && this.beam) this.beam.visible = false; return true; }
  fixLamps() { const g = this.lampG; this.broken = 0; this.bumperOff = [false, false]; if (this.sigU && this.sigU.uBump) { this.sigU.uBump.value.z = 0; this.sigU.uBump.value.w = 0; } if (g && this.lampP0) { g.geometry.attributes.position.array.set(this.lampP0); g.geometry.attributes.position.needsUpdate = true; } if (this.beam) this.beam.visible = this.lights !== false; }
  setLive(on, xray = false) { this.lights = on; this.xrOn = xray; if (this.beam) this.beam.visible = on && (this.broken & 12) !== 12; if (this.lampG) this.lampG.visible = on; if (this.xr) this.xr.visible = xray; }
  // точка у двери со стороны side (1 — левая по ходу, −1 — правая)
  seat(i) { return this.seats ? this.seats[i] || null : null; }
  seatObj() { return this.bodyG; }
  doorPoint(side, out = {}) { const hw = this.wid / 2 + 0.75, fx = Math.sin(this.a), fz = Math.cos(this.a); const dz = this.doorZ; out.x = this.x + fz * side * hw + fx * dz; out.z = this.z - fx * side * hw + fz * dz; return out; }
  trunkPoint(out = {}) { const fx = Math.sin(this.a), fz = Math.cos(this.a), d = this.S.L0 - 0.7; out.x = this.x + fx * d; out.z = this.z + fz * d; return out; }
}
void shade; void CURB;
