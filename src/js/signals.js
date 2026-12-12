// Светофоры: фазы на перекрёстках, мачты с лампами и цветные стоп-линии.
// Светофор стоит на каждом перекрёстке с четырьмя плечами. Цикл один на всех: зелёный одной улице, жёлтый, зелёный
// поперечной, жёлтый. Сдвиг цикла растёт вдоль улиц — на бульваре и проспекте получается «зелёная волна».
import * as THREE from 'three';
import { nodes, edges, armOffsets, SW, CURB, addCircle } from './map.js';
import { C, CAM, CF, CR } from './config.js';
import { TEX, U, addKeepA } from './gfx.js';
import { holoBars } from './fx.js';

export const SIG = { T: 20, G: 8, Y: 2 };                 // цикл, зелёный и жёлтый, секунды
const LIT = { r: 0xff3a30, y: 0xffb300, g: 0x2bff7e }, DIM = { r: 0x34141a, y: 0x33260f, g: 0x103322 };
const ROW = ['r', 'y', 'g'];
const other = (e, n) => (e.a === n ? e.b : e.a);

export class Signals {
  constructor() {
    this.time = 0; this.list = []; this.heads = []; this.arms = [];
    for (const n of nodes) {
      n.sig = null;
      if (n.out.length !== 4 || n.gen || n.sea) continue; // перекрёстки Западного берега и развязки над водой — без светофоров
      n.sig = { off: (n.i * 7.5 + n.j * 7.6) % SIG.T, h: 'r', v: 'r', hRed: 0, vRed: 0, arms: [] };
      this.list.push(n);
    }
    this.phase();
  }
  // состояние каждого перекрёстка на этот момент; true — что-то сменилось
  phase() {
    const { T, G, Y } = SIG, half = T / 2; let ch = false;
    for (const n of this.list) {
      const s = n.sig, p = (((this.time - s.off) % T) + T) % T;
      const h = p < G ? 'g' : p < half ? 'y' : 'r', v = p < half ? 'r' : p < half + G ? 'g' : 'y';
      if (h !== s.h || v !== s.v) { s.h = h; s.v = v; s.dirty = true; ch = true; }
      s.hRed = h === 'r' ? p - half : 0; s.vRed = v === 'r' ? p : 0; // сколько секунд уже горит красный
    }
    return ch;
  }
  // сигнал для подъезда к узлу по улице kind ('h' — горизонтальная, 'v' — вертикальная); без светофора — зелёный
  state(n, kind) { return n.sig ? n.sig[kind] : 'g'; }
  redFor(n, kind) { return n.sig ? (kind === 'h' ? n.sig.hRed : n.sig.vRed) : 0; }
  // через сколько секунд этой улице загорится красный (0 — уже горит; без светофора — «никогда»)
  redIn(n, kind) {
    if (!n.sig) return 1e9; const T = SIG.T, half = T / 2, p = (((this.time - n.sig.off) % T) + T) % T;
    return kind === 'h' ? (p < half ? half - p : 0) : (p >= half ? T - p : 0);
  }
  // ближайший светофор впереди по ходу: { n, kind, state, d } — d метров от точки до стоп-линии (меньше нуля — уже за ней)
  ahead(x, z, fx, fz, maxD = 60) {
    const ax = Math.abs(fx), az = Math.abs(fz); if (Math.max(ax, az) < 0.8) return null;
    const kind = ax > az ? 'h' : 'v'; let best = null;
    for (const n of this.list) {
      const rx = n.x - x, rz = n.z - z, f = kind === 'h' ? rx * Math.sign(fx) : rz * Math.sign(fz), side = kind === 'h' ? Math.abs(rz) : Math.abs(rx);
      if (f <= 0 || f > maxD + 20 || side > (kind === 'h' ? n.bz : n.bx) + 1.2) continue;
      const d = f - (kind === 'h' ? n.bx : n.bz) - SW - 4.1;
      if (d < -3.2 || d > maxD) continue;
      if (!best || d < best.d) best = { n, kind, state: n.sig[kind], d };
    }
    return best;
  }
  // можно ли пешеходу переходить: он идёт поперёк улицы kind у узла n — значит, этой улице должен гореть красный
  walkOK(n, kind) { return !n.sig || n.sig[kind] === 'r'; }

  // мачты и коробки светофоров — в общую геометрию города; места ламп запоминаются для живых сеток
  build(world) {
    const post = C.lampPost, box = 0x2a2230;
    for (const n of this.list) for (const ei of n.out) {
      const e = edges[ei], far = nodes[other(e, n.id)], dx = Math.sign(n.x - far.x), dz = Math.sign(n.z - far.z);
      const stop = armOffsets(n, e).stop, sx = n.x - dx * stop, sz = n.z - dz * stop;
      const W = (lx, lz) => [sx + lx * dz + lz * dx, sz - lx * dx + lz * dz]; // из своих координат плеча (x — влево, z — к перекрёстку) в городские
      const b = world.at(sx, sz).main, px = -(e.hw + 0.8), lanes = e.lanes === 2 ? [e.lw * 0.5, e.lw * 1.5] : [e.hw * 0.5];
      const arm = { n, e, kind: e.kind, dx, dz, sx, sz, hw: e.hw, heads: [] };
      b.at(sx, 0, sz, Math.atan2(dx, dz));
      b.cyl(px, CURB, -0.3, 0.2, 0.2, 0.34, 8, post); b.cyl(px, CURB + 0.3, -0.3, 0.13, 0.1, 5.5, 8, post);
      const x1 = -lanes[0] + 0.35; b.box((px + x1) / 2, 5.52, -0.3, x1 - px, 0.16, 0.16, post, { f: 63 });
      for (const l of lanes) {
        b.box(-l, 5.36, -0.3, 0.1, 0.2, 0.1, post, { f: 63 });
        b.box(-l, 3.72, -0.3, 0.62, 1.66, 0.46, box, { f: 63 });                  // коробка
        b.box(-l, 5.36, -0.56, 0.78, 0.07, 0.34, box, { f: 63 });                 // козырёк
        const head = { arm, lamps: ROW.map((_, k) => { const w = W(-l, -0.56); return [w[0], 4.98 - k * 0.5, w[1]]; }) };
        arm.heads.push(head); this.heads.push(head);
      }
      b.pop();
      const pw = W(px, -0.3); addCircle(pw[0], pw[1], 0.24, 'post');
      // стоп-линия: середина, поворот и размеры полосы, которая красится цветом сигнала
      const w = e.hw - 0.65, c = W(-(0.35 + w / 2), -0.2); arm.strip = { x: c[0], z: c[1], w, d: 0.72, ry: Math.atan2(dx, dz) };
      n.sig.arms.push(arm); this.arms.push(arm);
    }
  }
  // живые сетки: лампы, ореолы вокруг горящей лампы и цветные стоп-линии. Всё — по одной сетке на весь город
  meshes() {
    const g = this.group = new THREE.Group(); g.name = 'signals';
    const H = this.heads.length, A = this.arms.length, M = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    const lamp = this.lamp = new THREE.InstancedMesh(new THREE.SphereGeometry(0.2, 10, 7), new THREE.MeshBasicMaterial({ toneMapped: false }), H * 3);
    for (let i = 0; i < H; i++) for (let k = 0; k < 3; k++) { const L = this.heads[i].lamps[k]; M.makeTranslation(L[0], L[1], L[2]); lamp.setMatrixAt(i * 3 + k, M); lamp.setColorAt(i * 3 + k, new THREE.Color(DIM[ROW[k]])); }
    // ореол всегда повёрнут к камере: камера смотрит под одним углом, поэтому поворот считается один раз
    const cp = Math.cos(CAM.pitch), sp = Math.sin(CAM.pitch), R = new THREE.Vector3(CR.x, 0, CR.z), Uv = new THREE.Vector3(CF.x * sp, cp, CF.z * sp), Tc = new THREE.Vector3(-CF.x * cp, sp, -CF.z * cp);
    const gg = new THREE.PlaneGeometry(1, 1); { const a = gg.attributes.position; for (let i = 0; i < a.count; i++) { const x = a.getX(i), y = a.getY(i); a.setXYZ(i, R.x * x + Uv.x * y, R.y * x + Uv.y * y, R.z * x + Uv.z * y); } }
    this.toCam = Tc; this.glowXY = []; { const a = gg.attributes.position, p0 = new THREE.PlaneGeometry(1, 1).attributes.position; for (let i = 0; i < a.count; i++) this.glowXY.push(p0.getX(i), p0.getY(i)); } this.glowIso = { R, Uv };
    const glow = this.glow = new THREE.InstancedMesh(gg, addKeepA(new THREE.MeshBasicMaterial({ map: TEX.glow, transparent: true, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending })), H);
    glow.renderOrder = 7;
    // цветные полосы у стоп-линий — объёмным светящимся стеклом, как стрелки маршрута (fx.js)
    const strip = this.strip = holoBars(this.arms.map(a => a.strip));
    for (let i = 0; i < A; i++) strip.setColorAt(i, new THREE.Color(LIT.r));
    for (const m of [lamp, glow, strip]) { m.frustumCulled = false; m.matrixAutoUpdate = false; g.add(m); }
    for (const n of this.list) n.sig.dirty = true;
    this.paint(); this.setNight(0);
    return g;
  }
  // перекрасить лампы, ореолы и стоп-линии узлов, где сменился сигнал
  paint() {
    if (!this.lamp) return;
    const col = _c, M = _m; let any = false;
    this.heads.forEach((h, i) => {
      const s = h.arm.n.sig; if (!s.dirty) return; any = true;
      const st = s[h.arm.kind], k = ROW.indexOf(st), L = h.lamps[k], T = this.toCam;
      for (let j = 0; j < 3; j++) this.lamp.setColorAt(i * 3 + j, col.setHex(j === k ? LIT[ROW[j]] : DIM[ROW[j]]));
      M.makeScale(2.5, 2.5, 2.5).setPosition(L[0] + T.x * 0.3, L[1] + T.y * 0.3, L[2] + T.z * 0.3); this.glow.setMatrixAt(i, M); this.glow.setColorAt(i, col.setHex(LIT[st]));
    });
    this.arms.forEach((a, i) => { if (a.n.sig.dirty) this.strip.setColorAt(i, col.setHex(LIT[a.n.sig[a.kind]])); });
    if (!any) return;
    for (const n of this.list) n.sig.dirty = false;
    for (const m of [this.lamp, this.glow, this.strip]) { if (m.instanceColor) m.instanceColor.needsUpdate = true; }
    this.glow.instanceMatrix.needsUpdate = true;
  }
  update(dt) { this.time += dt; if (this.phase()) this.paint(); }
  // ореолы ламп — лицом к камере: в классическом виде — как построены, в других видах — по осям экрана (этап 11.1)
  faceCam(cam) {
    if (!this.glow) return;
    const a = this.glow.geometry.attributes.position, XY = this.glowXY;
    let R = this.glowIso.R, Uv = this.glowIso.Uv;
    if (cam) { const e = cam.matrixWorld.elements; R = _r.set(e[0], e[1], e[2]); Uv = _u.set(e[4], e[5], e[6]); }
    else if (!this._bill) return;
    this._bill = !!cam;
    for (let i = 0; i < a.count; i++) { const x = XY[i * 2], y = XY[i * 2 + 1]; a.setXYZ(i, R.x * x + Uv.x * y, R.y * x + Uv.y * y, R.z * x + Uv.z * y); }
    a.needsUpdate = true;
  }
  // яркость: с обработкой кадра горящая лампа ярче белого и светится сама, ночью — сильнее
  setNight(n) {
    if (!this.lamp) return;
    const hdr = U.uHdr.value, real = hdr > 1;
    this.lamp.material.color.setScalar(real ? 1.25 + (hdr - 1) * (0.3 + 0.7 * n) : 1);
    this.glow.material.color.setScalar((0.2 + 0.5 * n) * (real ? 0.6 : 1));
  }
}
const _c = new THREE.Color(), _m = new THREE.Matrix4();
const _r = new THREE.Vector3(), _u = new THREE.Vector3();
