// Катера и вода (этап 8, концепт 06): розовый катер и гидроцикл ждут у причалов марины, пирса и порта. Герой садится
// с причала или из воды, гонит по заливу: лодка разгоняется, задирает нос, кренится в повороте, за кормой — пена,
// у носа — брызги, по воде — кольца. В берег, сваи и чужие лодки она упирается. Пока у героя розыск на воде, за ним
// идут полицейские катера: таранят, с трёх звёзд стреляют.
import * as THREE from 'three';
import { WATER_Y, islandAt, LANDS, queryColliders, rayHit, DOCK, PORT, BOUNDS, inPillar, underDeck, northLand, terrainY } from './map.js';
import { swellAt } from './water.js';
import { model, propMat } from './models.js';
import { Batch } from './geom.js';
import { makeMain } from './gfx.js';
import { wakeMaterial } from './fx.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), lerp = (a, b, t) => a + (b - a) * t;
const wrap = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };

// виды лодок: len, wid — корпус, м; vmax — м/с; acc — разгон; rev — назад; turn — поворот, рад/с на ходу; drag — сопротивление;
// lat — как гасится занос; draft — осадка; seats — места (в осях лодки: x — вправо, z — к носу); hp — прочность
export const BOAT = {
  speed: { model: 'bt-speed', name: 'Катер', len: 7.2, wid: 2.4, vmax: 26, acc: 7.5, rev: 3.2, brake: 9, turn: 1.15, drag: 0.003, lin: 0.06, lat: 2.2, draft: 0.42, hp: 130, bank: 0.009, seats: [{ x: 0.5, cy: 0.36, z: -0.85, k: 1, lean: 0.12, grip: [[0.25, 1.1, -0.42], [0.51, 1.1, -0.42]] }, { x: -0.5, cy: 0.36, z: -0.85, k: 1 }] },
  jetski: { model: 'bt-jetski', name: 'Гидроцикл', len: 3.1, wid: 1.3, vmax: 24, acc: 10, rev: 2.6, brake: 10, turn: 1.85, drag: 0.004, lin: 0.07, lat: 3.4, draft: 0.28, hp: 70, bank: 0.017, coast: 0.4, seats: [{ x: -0.05, cy: 0.55, z: -0.4, k: 1, lean: 0.55, grip: [[-0.45, 0.86, 0.15], [0.38, 0.86, 0.15]], feet: [[-0.42, 0.2, -0.2], [0.32, 0.2, -0.2]] }] },
  police: { model: 'bt-police', name: 'Полицейский катер', len: 7.4, wid: 2.2, vmax: 24, acc: 7.2, rev: 3, brake: 9, turn: 1.05, drag: 0.003, lin: 0.06, lat: 2.4, draft: 0.42, hp: 110, seats: [{ x: 0.5, cy: 0.36, z: -0.85, k: 1 }, { x: -0.5, cy: 0.36, z: -0.85, k: 1 }] }, // своя модель (этап 9); пока не пришла — корпус розового катера, перекрашенный в синий
};
export const BOAT_MODELS = ['bt-speed', 'bt-jetski', 'bt-police'];
// полиция на воде: сколько катеров при n звёздах; с какого расстояния и как часто стреляют
export const WATER_COPS = { want: [0, 0, 1, 2, 2, 3], vmax: [24, 24, 24, 25, 27, 28], spawnR: [70, 95], fireR: 34, fireT: [1.2, 2.0], seeR: 58, ramDmg: 0.9 };
// след и брызги
const TRAIL = { n: 40, dt: 0.08, w0: 0.5, spread: 0.42 };

// ---------- где лодке можно ----------
// вода, не остров и не причал; у пляжа мелко — до кромки не подойти. Мосты сверху не мешают — мешают их сваи (препятствия)
export function wet(x, z) {
  if (islandAt(x, z)) return false; if (z < -290) { if (northLand(x, z)) return false; for (const [a, b] of [[5, 0], [-5, 0], [0, 5], [0, -5]]) if (northLand(x + a, z + b) && terrainY(x + a, z + b) > 2.6) return false; } // Северный берег: у высоких обрывов скалы уходят в воду уступом
  for (const L of LANDS) if (x > L.x0 && x < L.x1 && z > L.z0 && z < L.z1) return false; // у пляжа мелко до самого края песка
  return true;
}
// что стоит в воде: опоры мостов, яхты у марины, корабли и всё твёрдое у берега; за краем карты — тоже «берег».
// Под пролётами мостов катер проходит: перила и фермы — наверху, над водой
const BLOCK = { pier: 1, boat: 1, ship: 1, b: 1, cont: 1, crane: 1, wall: 1, tower: 1 };
const EDGE = 12, _q = [];
export function blockedAt(x, z, cols) {
  if (x < BOUNDS.x0 + EDGE || x > BOUNDS.x1 - EDGE || z < BOUNDS.z0 + EDGE || z > BOUNDS.z1 - EDGE) return true;
  for (const o of cols) if (o.t === 0 && BLOCK[o.tag] && x > o.x0 && x < o.x1 && z > o.z0 && z < o.z1) return true;
  return !wet(x, z) || inPillar(x, z);
}

// расстояние от точки до корпуса (прямоугольник длины × ширины)
export function hullDist(b, x, z) { const fx = Math.sin(b.a), fz = Math.cos(b.a), dx = x - b.x, dz = z - b.z, f = dx * fx + dz * fz, l = dx * fz - dz * fx; return Math.hypot(Math.max(0, Math.abs(f) - b.len / 2), Math.max(0, Math.abs(l) - b.wid / 2)); }

// полицейский катер: корпус розового катера, розовое перекрашено в синий береговой охраны (белое и хром — как есть)
function policeMat(tex) {
  const m = propMat(tex), base = m.onBeforeCompile;
  m.onBeforeCompile = (sh, r) => { base(sh, r); sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
    { vec3 c = diffuseColor.rgb; float mx = max(c.r, max(c.g, c.b)), mn = min(c.r, min(c.g, c.b)), s = mx > 0.001 ? (mx - mn) / mx : 0.0;
      if (c.r > c.g * 1.12 && c.r > c.b * 0.75) diffuseColor.rgb = mix(c, vec3(0.1, 0.24, 0.62) * (0.4 + mx * 0.8), smoothstep(0.15, 0.38, s)); }`); };
  m.customProgramCacheKey = () => 'propTexPolice';
  return m;
}
// низ пролёта моста (тело моста — от −1,25 м до полотна, см. bridges.js): всё, что у катера выше, под мостом прячется в пролёт
const DECK_LOW = -1.27, NOCLIP = 1e6;
function clipSet() { return [new THREE.Plane(new THREE.Vector3(0, -1, 0), DECK_LOW), new THREE.Plane(new THREE.Vector3(0, 0, -1), NOCLIP), new THREE.Plane(new THREE.Vector3(0, 0, 1), NOCLIP)]; }

// ---------- лодка ----------
export class Boat {
  constructor(scene, kind, x, z, a, o = {}) {
    this.scene = scene; this.kind = kind; this.S = BOAT[kind]; this.x = x; this.z = z; this.a = a;
    this.vx = 0; this.vz = 0; this.w = 0; this.vf = 0; this.speed = 0; this.y = WATER_Y; this.pitch = 0; this.roll = 0; this.ph = Math.random() * 6;
    this.hp = this.S.hp; this.dead = false; this.driver = null; this.home = o.home || { x, z, a }; this.cop = !!o.cop; this.len = this.S.len; this.wid = this.S.wid;
    this.impact = 0; this.events = []; this.seats = this.S.seats; this.t = 0;
    this.group = new THREE.Group(); this.group.rotation.order = 'YXZ'; scene.add(this.group);
    this.clip = clipSet(); // отсечка «под мостом»: три плоскости, режут только вместе (низ пролёта и полоса моста по z)
    this.code(); this.trail = new Trail(scene, kind === 'jetski' ? 0.75 : 1); this.navLights();
  }
  // пока модель не пришла — корпус из кода (нос к +Z)
  code() {
    const S = this.S, b = new Batch(), L = S.len / 2, W = S.wid / 2, col = this.cop ? 0xf4f6fa : this.kind === 'jetski' ? 0xf2f8f8 : 0xfff6f0, str = this.cop ? 0x2a5aa8 : 0xff4f9a;
    const hull = [[0, L], [W * 0.75, L * 0.45], [W, -L * 0.3], [W * 0.92, -L], [-W * 0.92, -L], [-W, -L * 0.3], [-W * 0.75, L * 0.45]];
    b.poly(hull, -S.draft, 0.42, col, { smooth: true }); b.poly(hull.map(([x, z]) => [x * 1.01, z * 1.01]), 0.16, 0.26, str, { cap: false, smooth: true });
    b.box(0, 0.42, -L * 0.2, S.wid * 0.62, 0.06, S.len * 0.45, 0xc98a6a, { f: 4 });
    if (this.kind !== 'jetski') b.box(0, 0.42, L * 0.12, S.wid * 0.75, 0.42, 0.06, 0x9fd8dc);
    const mat = makeMain(); mat.clippingPlanes = this.clip; mat.clipIntersection = true;
    const m = new THREE.Mesh(b.build(), mat); m.castShadow = true; this.group.add(m); this.body = m;
    if (this.cop) this.lights();
  }
  // ходовые огни (горят вечером и ночью): слева у носа красный, справа зелёный, на корме белый
  navLights() {
    const g = this.nav = new THREE.Group(), L = this.len / 2, W = this.wid / 2, geo = new THREE.SphereGeometry(0.09, 6, 4), top = this.kind === 'jetski' ? 0.55 : 0.62;
    for (const [x, y, z, c] of [[-W * 0.62, top, L * 0.42, 0xff3040], [W * 0.62, top, L * 0.42, 0x30ff70], [0, this.kind === 'jetski' ? 0.34 : top + 0.35, -L * (this.kind === 'jetski' ? 0.99 : 0.82), 0xfff4e0]]) { const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: c, toneMapped: false })); m.position.set(x, y, z); m.scale.setScalar(this.kind === 'jetski' ? 0.5 : 0.8); m.material.clippingPlanes = this.clip; m.material.clipIntersection = true; g.add(m); }
    g.visible = false; this.group.add(g);
  }
  // мигалка: на дуге над ветровым стеклом; у своей модели полицейского катера — на крыше рубки, где её огни (этап 9)
  placeBar() {
    const [r, bl, frame] = this.barParts, own = !!this.model && this.model.userData.id === 'bt-police', y = own ? 2.02 : 1.2, z = own ? -0.7 : 0.05;
    r.position.set(-0.24, y, z); bl.position.set(0.24, y, z); frame.position.set(0, y - 0.09, z); frame.visible = !own;
  }
  // мигалки полиции (на любой модели)
  lights() {
    const g = new THREE.Group(), red = new THREE.MeshBasicMaterial({ color: 0xff2a3a, toneMapped: false }), blue = new THREE.MeshBasicMaterial({ color: 0x2a6aff, toneMapped: false });
    const r = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.14, 0.2), red), bl = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.14, 0.2), blue), frame = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.05, 0.08), new THREE.MeshLambertMaterial({ color: 0x2a2e38 }));
    this.barParts = [r, bl, frame]; this.placeBar();
    for (const m of [r, bl, frame]) { m.material.clippingPlanes = this.clip; m.material.clipIntersection = true; }
    g.add(r, bl, frame); this.group.add(g); this.bar = { red, blue };
  }
  // модель: нос к +Z; у моделей Tripo (props.py) низ — на высоте CURB − 2 см, у лодок «Рыбака» — на нуле. Низ корпуса уходит под воду на осадку
  setModel(m) {
    if (!m || this.model) return false;
    const mat = this.cop && m.id !== 'bt-police' ? policeMat(m.tex) : propMat(m.tex); mat.clippingPlanes = this.clip; mat.clipIntersection = true; // свой материал: отсечка под мостом у каждой лодки своя
    const mesh = new THREE.Mesh(m.geo, mat); mesh.castShadow = true; mesh.receiveShadow = true; mesh.userData.id = m.id;
    if (m.geoLo) mesh.userData.lod = { hi: m.geo, lo: m.geoLo, E: m.lodE };
    mesh.position.y = -this.S.draft - (m.meta && m.meta.group === 'boat' ? 0 : 0.12);
    if (this.body) { this.group.remove(this.body); this.body = null; }
    this.group.add(mesh); this.model = mesh; if (this.barParts) this.placeBar(); return true;
  }
  seat(i) { return this.seats[i] || null; }
  seatObj() { return this.group; }
  get still() { return this.speed < 0.3 ? 1 : 0; }
  hurt(d) { if (this.dead) return; this.hp -= d; if (this.hp <= 0) { this.hp = 0; this.dead = true; this.events.push({ t: 'dead' }); } }
  // точки корпуса для столкновений
  hull(x, z, a) {
    const fx = Math.sin(a), fz = Math.cos(a), lx = fz, lz = -fx, L = this.len / 2 * 0.95, W = this.wid / 2 * 0.9; _q.length = 0;
    for (const [f, l] of [[L, 0], [L * 0.5, W], [L * 0.5, -W], [-L * 0.2, W], [-L * 0.2, -W], [-L, W * 0.8], [-L, -W * 0.8]]) _q.push([x + fx * f + lx * l, z + fz * f + lz * l]);
    return _q;
  }
  free(x, z, a, cols) { for (const [px, pz] of this.hull(x, z, a)) if (blockedAt(px, pz, cols)) return false; return true; }
  // inp — как у машины: thr, steer, hand, abs (куда тянешь — туда плывёт); others — лодки, в которые можно упереться
  update(dt, inp, others = []) {
    const S = this.S; this.t += dt; this.impact = 0; this.events.length = 0; this.hitBoat = null;
    if (!inp && !this.dead && this.speed < 0.05) { this.bob(dt, 0); this.sync(); this.trail.update(dt, this); return; } // стоит у причала: только качается
    let thr = inp ? inp.thr || 0 : 0, st = inp ? inp.steer || 0 : 0;
    const fx0 = Math.sin(this.a), fz0 = Math.cos(this.a);
    if (inp && inp.abs && inp.abs.mag > 0.12) {
      const d = wrap(Math.atan2(inp.abs.x, inp.abs.z) - this.a), vf0 = this.vx * fx0 + this.vz * fz0;
      // цель сзади: лодка не пятится, а разворачивается на газу (винт толкает корму вбок)
      if (Math.abs(d) > 2.4 && vf0 < 3) { thr = 0.7 * inp.abs.mag; st = d > 0 ? -1 : 1; }
      else { st = clamp(-d * 2.2, -1, 1); thr = inp.abs.mag * clamp(1.3 - Math.abs(d) * 0.45, 0.35, 1); }
    }
    // упёрся носом в берег или опору, а стик тянет вперёд — сдаёт назад с обратным рулём, потом снова вперёд
    if (inp && inp.abs && inp.abs.mag > 0.12) {
      this.blockT = Math.abs(thr) > 0.3 && this.speed < 0.6 && !(this.backT > 0) ? (this.blockT || 0) + dt : Math.max(0, (this.blockT || 0) - dt);
      if (this.blockT > 0.6) { this.blockT = 0; this.backT = 1.0; }
      if (this.backT > 0) { this.backT -= dt; thr = -0.85; st = -st || 1; }
    }
    if (this.dead) { thr = 0; st = 0; }
    const sub = Math.max(1, Math.ceil(dt / 0.02)), h = dt / sub, cols = queryColliders(this.x, this.z, this.len + 4, []);
    const stuck = !this.free(this.x, this.z, this.a, cols); // уже влез в берег или опору (его затолкали) — выпускаем любым ходом
    for (let k = 0; k < sub; k++) {
      const fx = Math.sin(this.a), fz = Math.cos(this.a), lx = fz, lz = -fx;
      let vf = this.vx * fx + this.vz * fz, vl = this.vx * lx + this.vz * lz;
      let acc = 0;
      if (thr > 0) acc = vf > -0.5 ? S.acc * thr * (1 - Math.pow(Math.max(0, vf) / S.vmax, 2)) : S.brake * thr;
      else if (thr < 0) acc = vf > 0.5 ? S.brake * thr : S.rev * thr * (1 - Math.min(1, -vf / 6));
      vf += acc * h; vf -= (vf * Math.abs(vf) * S.drag + vf * S.lin) * h;
      if (!thr) vf -= vf * (S.coast || 0.25) * h; // без газа корпус садится в воду и быстро теряет ход, а не катится по ней, как по льду (0.24.0)
      vl *= Math.exp(-S.lat * (inp && inp.hand ? 0.3 : 1) * h);
      // руль работает на ходу; задом — наоборот; ручник — резче и с заносом
      const grip = clamp(Math.abs(vf) / 5, 0.45, 1) * (vf < -0.3 ? -1 : 1), want = -st * S.turn * grip * (inp && inp.hand ? 1.5 : 1);
      this.w += (want - this.w) * Math.min(1, h * 4.5);
      if (inp && inp.hand && Math.abs(vf) > 6) vl += this.w * vf * 0.12 * h; // занос с веером брызг
      let na = this.a + this.w * h;
      let vx = fx * vf + lx * vl, vz = fz * vf + lz * vl, nx = this.x + vx * h, nz = this.z + vz * h;
      if (!stuck && !this.free(nx, nz, na, cols)) {
        if (this.free(nx, nz, this.a, cols)) { na = this.a; this.w *= 0.5; } // повернуть здесь нельзя (корма заденет берег) — идёт прямо
        else {
          const v0 = Math.hypot(vx, vz); na = this.free(this.x, this.z, na, cols) ? na : this.a; // вперёд нельзя — хоть поворачивается на месте
          if (this.free(nx, this.z, na, cols)) { nz = this.z; vz *= -0.25; }
          else if (this.free(this.x, nz, na, cols)) { nx = this.x; vx *= -0.25; }
          else { nx = this.x; nz = this.z; vx *= -0.3; vz *= -0.3; this.w = 0; }
          const v1 = Math.hypot(vx, vz), dv = v0 - v1; if (dv > this.impact) this.impact = dv;
        }
      }
      this.a = na; this.x = nx; this.z = nz; this.vx = vx; this.vz = vz;
      // другие лодки: толкаем друг друга
      for (const o of others) {
        if (o === this || o.gone) continue; const dx = this.x - o.x, dz = this.z - o.z, d = Math.hypot(dx, dz), r = (this.len + o.len) * 0.32 + 0.4;
        if (d < r && d > 0.01) { const push = (r - d) * 0.5, nxp = dx / d, nzp = dz / d; if (stuck || this.free(this.x + nxp * push, this.z + nzp * push, this.a, cols)) { this.x += nxp * push; this.z += nzp * push; } const rv = (this.vx - (o.vx || 0)) * nxp + (this.vz - (o.vz || 0)) * nzp; if (rv < 0) { this.vx -= rv * 1.3 * nxp; this.vz -= rv * 1.3 * nzp; if (-rv > this.impact) { this.impact = -rv; this.hitBoat = o; } } }
      }
    }
    const fx = Math.sin(this.a), fz = Math.cos(this.a);
    this.vf = this.vx * fx + this.vz * fz; this.speed = Math.hypot(this.vx, this.vz);
    if (this.impact > 2) { this.events.push({ t: 'hit', v: this.impact }); if (this.impact > 4) this.hurt((this.impact - 4) * 2.5); }
    this.bob(dt, clamp(this.vf / this.S.vmax, -0.3, 1));
    this.sync();
    this.trail.update(dt, this);
  }
  // качка, нос на ходу вверх, крен в повороте; потопленная — уходит под воду
  // с этапа 12 — ещё и на волнах глади (water.js, swellAt): поднимается на гребне, нос и борт следуют за склоном (на ходу — меньше)
  bob(dt, sf) {
    const W = swellAt(this.x, this.z), fx = Math.sin(this.a), fz = Math.cos(this.a), k = 1.6 * (1 - Math.abs(sf) * 0.5);
    const gF = W.gx * fx + W.gz * fz, gX = W.gx * fz - W.gz * fx; // склон вдоль корпуса и поперёк (к правому борту, ось +x модели)
    this.pitch += ((-0.11 * sf - Math.atan(gF * k) + Math.sin(this.t * 1.6 + this.ph) * 0.02 * (1 - sf * 0.5)) - this.pitch) * Math.min(1, dt * 3);
    // в повороте лодка ложится внутрь поворота, как гидроцикл и глиссирующий катер (0.24.0; раньше кренилась наружу, как машина на рессорах):
    // поворот влево (w > 0) — к борту +x, и он опускается (крен < 0)
    const bank = clamp(-this.w * this.vf * (this.S.bank || 0.01), -0.34, 0.34);
    this.roll += ((bank + Math.atan(gX * k) + Math.sin(this.t * 1.3 + this.ph * 2) * 0.025) - this.roll) * Math.min(1, dt * 4);
    this.y = WATER_Y + W.h + Math.sin(this.t * 1.9 + this.ph) * 0.05 + sf * 0.12 - (this.dead ? Math.min(2.4, (this.sinkT = (this.sinkT || 0) + dt) * 0.45) : 0);
  }
  sync() {
    const g = this.group; g.position.set(this.x, this.y, this.z); g.rotation.set(this.pitch, this.a, this.roll); g.updateMatrixWorld(true);
    // под мостом? полоса пролёта по z — в отсечку; иначе полоса пустая и ничего не режется
    let zn = NOCLIP, zs = -NOCLIP; const D = underDeck(this.x, this.z, this.len), ns = !!D && D.ns, u = ns ? this.x : this.z;
    if (D) { const m = ns ? D.B.x : D.B.z; zn = m - D.B.half; zs = m + D.B.half; }
    this.clip[1].normal.set(ns ? -1 : 0, 0, ns ? 0 : -1); this.clip[2].normal.set(ns ? 1 : 0, 0, ns ? 0 : 1); // мосты на Северный берег тянутся по z — полоса по x (этап 27)
    this.clip[1].constant = zn; this.clip[2].constant = -zs; this.under = !!D && Math.abs(u - (zn + zs) / 2) < (zs - zn) / 2;
  }
  remove() { this.scene.remove(this.group); this.trail.remove(); this.gone = true; if (this.crew && this.people) this.people.removeRider(this.crew); }
}

// ---------- пена за кормой: лента по пройденному пути ----------
class Trail {
  constructor(scene, k = 1) {
    const N = TRAIL.n, pos = new Float32Array((N + 1) * 2 * 3), uv = new Float32Array((N + 1) * 2 * 2), idx = [];
    for (let k = 0; k <= N; k++) { uv.set([k / N, 0, k / N, 1], k * 4); if (k < N) { const o = k * 2; idx.push(o, o + 2, o + 1, o + 1, o + 2, o + 3); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(idx);
    this.mesh = new THREE.Mesh(g, wakeMaterial(1.7 * k, 1.05)); this.mesh.frustumCulled = false; this.mesh.renderOrder = 3; scene.add(this.mesh); this.scene = scene;
    this.pts = []; this.acc = 0;
  }
  update(dt, b) {
    const fx = Math.sin(b.a), fz = Math.cos(b.a), sx = b.x - fx * b.len * 0.45, sz = b.z - fz * b.len * 0.45;
    this.acc += dt;
    if (this.acc > TRAIL.dt) { this.acc = 0; this.pts.unshift({ x: sx, z: sz, dx: fx, dz: fz, v: b.speed }); if (this.pts.length > TRAIL.n + 1) this.pts.pop(); }
    const A = this.mesh.geometry.attributes.position, P = A.array, N = TRAIL.n;
    for (let k = 0; k <= N; k++) {
      const p = k === 0 ? { x: sx, z: sz, dx: fx, dz: fz, v: b.speed } : this.pts[Math.min(k - 1, this.pts.length - 1)] || { x: sx, z: sz, dx: fx, dz: fz, v: 0 };
      const live = clamp(p.v / 6, 0, 1), w = (TRAIL.w0 + k * TRAIL.spread * 0.12 * (1 + p.v / 10)) * live * (b.wid / 2.2), o = k * 6;
      P[o] = p.x - p.dz * w; P[o + 1] = WATER_Y + 0.05; P[o + 2] = p.z + p.dx * w; P[o + 3] = p.x + p.dz * w; P[o + 4] = WATER_Y + 0.05; P[o + 5] = p.z - p.dx * w;
    }
    A.needsUpdate = true;
  }
  remove() { this.scene.remove(this.mesh); this.mesh.geometry.dispose(); }
}

// ---------- лодки города: у причалов, у героя, полиция ----------
export class Fleet {
  constructor(game) {
    this.g = game; this.list = []; this.cops = []; this.t = 0; this.spawnT = 0; this.ringT = 0;
    this.moors = mooring();
    for (const m of this.moors) this.list.push(new Boat(game.engine.scene, m.kind, m.x, m.z, m.a, { home: m }));
    this.stats = { boarded: 0, copBoats: 0, shots: 0, rams: 0 };
  }
  // модели пришли — поставить
  useModels(get) {
    let n = 0;
    for (const b of [...this.list, ...this.cops]) { const m = get(b.S.model); if (m && b.setModel(m)) n++; }
    this.get = get; return n;
  }
  // лодка рядом с героем, в которую можно сесть
  near(x, z, r = 2.0) { let best = null, bd = 1e9; for (const b of this.list) { if (b.dead || b.driver) continue; const d = hullDist(b, x, z); if (d < r && d < bd) { bd = d; best = b; } } return best; }
  all() { return [...this.list, ...this.cops]; }
  // ---------- кадр ----------
  update(dt, hero, stars) {
    const g = this.g; this.t += dt;
    const mine = hero.mode === 'boat' ? hero.boat : null, others = this.all();
    for (const b of this.list) if (b !== mine) b.update(dt, null, others); // стоят у причала и качаются; потопленные уходят под воду
    for (const b of this.list) if (b.dead && (b.sinkT || 0) > 6 && b !== mine) this.respawn(b);
    // брошенную далеко лодку возвращаем к причалу, когда героя рядом нет
    for (const b of this.list) if (!b.driver && b !== mine && Math.hypot(b.x - b.home.x, b.z - b.home.z) > 6 && Math.hypot(hero.x - b.x, hero.z - b.z) > 140 && Math.hypot(hero.x - b.home.x, hero.z - b.home.z) > 140) this.respawn(b);
    // брызги и кольца у лодки героя
    if (mine) {
      if (mine.speed > 6 && !mine.under) { this.spray(mine, dt); } // под мостом брызг не видно
      if (mine.impact > 3) g.boats.ring(mine.x, mine.z); // удар — круг по воде
    }
    this.police(dt, hero, stars);
    { const on = g.night > 0.35; if (on !== this.navOn) { this.navOn = on; for (const b of this.list) b.nav.visible = on; } for (const c of this.cops) c.nav.visible = on; } // ходовые огни
  }
  // брызги: по бокам носа корпус разваливает воду на две стороны — капли летят дугой и падают, у самого борта — мелкая
  // пена; за кормой гидроцикла бьёт струя водомёта, в заносе корма бросает веер наружу. Считается по секундам хода, а не по кадрам, и
  // место размазано вдоль пройденного за кадр пути — при любой частоте кадров это полоса, а не цепочка шаров
  spray(b, dt) {
    const X = this.g.dfx, D = X.drops, t = X.t, R = Math.random, fx = Math.sin(b.a), fz = Math.cos(b.a), lx = fz, lz = -fx, k = clamp(b.speed / b.S.vmax, 0, 1), W = b.wid, L = b.len, y = WATER_Y + 0.06, big = b.kind === 'jetski' ? 1 : 1.35;
    const at = (f, s) => { const q = R() * dt; return [b.x + fx * f + lx * s - b.vx * q, b.z + fz * f + lz * s - b.vz * q]; };
    const n = (key, rate) => { const a = (this.acc || (this.acc = {})), v = (a[key] || 0) + rate * dt, m = Math.min(60, Math.floor(v)); a[key] = v - Math.floor(v); return m; };
    X.dropT = t + 1.2;
    for (const s of [-1, 1]) {
      for (let i = n('b' + s, (120 + 300 * k) * k); i > 0; i--) { const u = R(), [x, z] = at(L * (0.30 - 0.42 * u), s * W * (0.34 + 0.16 * u)), o = (1.4 + 3.4 * k) * (0.45 + 0.75 * R()), up = (1.0 + 2.5 * k) * (0.35 + 0.8 * R()) * big, c = 0.82 + 0.16 * R();
        D.add(t, x, y, z, lx * s * o + b.vx * 0.30, up, lz * s * o + b.vz * 0.30, 0.36 + up * 0.13, 0.022 * big, (0.035 + 0.06 * R() * R()) * big, c * 0.95, c, c, 0.35 + 0.4 * R()); }
      for (let i = n('m' + s, 300 * k); i > 0; i--) { const u = R(), [x, z] = at(L * (0.26 - 0.7 * u), s * W * (0.42 + 0.12 * R())), o = 0.7 + 1.7 * R(); D.add(t, x, y, z, lx * s * o + b.vx * 0.12, 0.25 + 0.7 * R(), lz * s * o + b.vz * 0.12, 0.25 + 0.25 * R(), 0.03, (0.05 + 0.05 * R()) * big, 0.88, 0.96, 0.98, 0.22 + 0.25 * R()); } // мелкая пена у борта
    }
    if (b.kind === 'jetski') for (let i = n('j', 240 * k); i > 0; i--) { const [x, z] = at(-L * 0.5, (R() - 0.5) * W * 0.3), up = (1.6 + 2.6 * k) * (0.5 + 0.6 * R()); D.add(t, x, y + 0.05, z, -fx * (1 + 2 * R()) + b.vx * 0.42 + lx * (R() - 0.5) * 1.1, up, -fz * (1 + 2 * R()) + b.vz * 0.42 + lz * (R() - 0.5) * 1.1, 0.35 + up * 0.13, 0.025, 0.04 + 0.05 * R(), 0.9, 0.96, 0.98, 0.35 + 0.35 * R()); }
    if (Math.abs(b.w) > 0.6 && b.speed > 9) { const s = Math.sign(b.w); for (let i = n('t', 420 * Math.min(1.4, Math.abs(b.w))); i > 0; i--) { const [x, z] = at(-L * (0.22 + 0.26 * R()), -s * W * 0.45), o = 3.2 + 4.2 * R(), up = 1.6 + 2.8 * R(); D.add(t, x, y, z, -lx * s * o + b.vx * 0.3, up, -lz * s * o + b.vz * 0.3, 0.4 + up * 0.13, 0.025 * big, (0.045 + 0.07 * R() * R()) * big, 0.9, 0.96, 0.98, 0.35 + 0.4 * R()); } } // веер в заносе (концепт 06)
  }
  // новая игра: лодки — к причалам, полиция на воде — прочь
  reset() { this.clearCops(); for (const b of this.list) { b.driver = null; this.respawn(b); } this.grab = 0; }
  respawn(b) { const m = b.home; b.x = m.x; b.z = m.z; b.a = m.a; b.vx = b.vz = b.w = 0; b.hp = b.S.hp; b.dead = false; b.sinkT = 0; b.trail.pts.length = 0; b.sync(); }
  // ---------- полиция на воде ----------
  police(dt, hero, stars) {
    const g = this.g, onWater = hero.mode === 'boat' || hero.swim, want = onWater && !hero.down ? WATER_COPS.want[stars] || 0 : 0;
    this.spawnT -= dt;
    if (this.cops.length < want && this.spawnT <= 0) { this.spawnT = 4; this.spawnCop(hero, stars); }
    const tgt = hero.mode === 'boat' ? hero.boat : hero, others = this.all();
    if (!hero.swim || !this.cops.some(c => !c.dead && Math.hypot(c.x - hero.x, c.z - hero.z) < 4.5)) this.grab = Math.max(0, (this.grab || 0) - dt);
    for (const c of [...this.cops]) {
      const d = Math.hypot(tgt.x - c.x, tgt.z - c.z), drop = () => { c.people = g.people; c.remove(); this.cops.splice(this.cops.indexOf(c), 1); };
      if (!want || c.dead) { // розыска нет — уходят и пропадают, как только скрылись из виду; потопленный тонет
        c.away = (c.away || 0) + dt;
        c.update(dt, c.dead ? null : { thr: 0.6, steer: 0, abs: { x: c.x - tgt.x, z: c.z - tgt.z, mag: 0.7 } }, others);
        if (d > 70 || (c.away > 12 && d > 45) || c.away > 30 || (c.sinkT || 0) > 8) drop(); // розыска нет — смотреть на героя им незачем
        continue;
      }
      c.away = 0;
      if (d > 160) { drop(); continue; } // отстал безнадёжно — вызовут другого
      // погоня: курс на героя с упреждением; с трёх звёзд — таран и отход; пловца на малом розыске подбирают — подходят тихо.
      // Упёрся (берег, опора, другая лодка) — сдаёт назад с поворотом
      c.stT = (c.stT || 0) - dt; c.slowT = c.speed < 1.2 ? (c.slowT || 0) + dt : 0; if (!c.st) c.st = 'chase';
      if (c.st !== 'back' && c.slowT > 1.3) { c.st = 'back'; c.stT = 1.3; c.side = Math.random() < 0.5 ? -1 : 1; c.slowT = 0; }
      else if (c.st === 'ram' && c.stT <= 0) { c.st = 'back'; c.stT = 0.9; c.side = Math.random() < 0.5 ? -1 : 1; }
      else if (c.st === 'back' && c.stT <= 0) { c.st = 'round'; c.stT = 2.2; } // сдал назад — обходит препятствие стороной
      else if (c.st === 'round' && c.stT <= 0) c.st = 'chase';
      else if (c.st === 'chase' && d < 11 && stars >= 3 && hero.mode === 'boat') { c.st = 'ram'; c.stT = 1.7; }
      const soft = hero.swim && stars <= 2;
      if (c.st === 'back') c.update(dt, { thr: -1, steer: c.side, hand: false, abs: null }, others);
      else {
        const lead = clamp(d / 25, 0, 1.2) * (c.st === 'ram' ? 0.5 : 1), px = tgt.x + (tgt.vx || 0) * lead, pz = tgt.z + (tgt.vz || 0) * lead; let ax = px - c.x, az = pz - c.z; const l = Math.hypot(ax, az) || 1;
        if (c.st === 'round') { const k = Math.cos(1.2), q = Math.sin(1.2) * c.side, rx = ax * k - az * q, rz = ax * q + az * k; ax = rx; az = rz; }
        const mag = c.st === 'ram' ? 1 : d > 14 ? 1 : soft ? (d > 3.5 ? 0.3 : 0) : stars >= 3 ? 0.75 : clamp((d - 7) / 8, 0, 0.75);
        c.update(dt, { thr: 0, steer: 0, abs: { x: ax / l, z: az / l, mag } }, others);
      }
      if (c.hitBoat && c.hitBoat === hero.boat && c.impact > 1.5) { hero.boat.hurt(c.impact * WATER_COPS.ramDmg); this.stats.rams++; c.hitBoat = null; if (c.st === 'ram') { c.st = 'back'; c.stT = 0.9; c.side = Math.random() < 0.5 ? -1 : 1; } }
      if (hero.swim) {
        if (d < c.len * 0.42 && c.speed > 3 && this.t > (this.runT || 0)) { this.runT = this.t + 1.2; g.hurtHero(8 + c.speed * 1.4, c.x, c.z); g.sound.play('thud', 0.8); this.stats.rams++; } // катер наехал на пловца
        if (soft && d < 4.5) { this.grab = (this.grab || 0) + dt; if (this.grab > 1.6) { this.grab = 0; g.busted(); return; } } // вытащили из воды
      }
      // стрельба с трёх звёзд
      c.fireT = (c.fireT || 0) - dt;
      if (stars >= 3 && d < WATER_COPS.fireR && c.fireT <= 0 && this.seenBy(c, hero)) {
        c.fireT = lerp(WATER_COPS.fireT[0], WATER_COPS.fireT[1], Math.random()); this.stats.shots++;
        const a = Math.atan2(tgt.x - c.x, tgt.z - c.z); g.copFire({ p: { x: c.x, z: c.z, a, y: WATER_Y + 0.6 } }, stars >= 4 ? 'smg' : 'pistol');
      }
      if (c.bar) { const on = Math.sin(this.t * 12) > 0; c.bar.red.color.setHex(on ? 0xff2a3a : 0x3a0a10); c.bar.blue.color.setHex(on ? 0x0a1440 : 0x2a6aff); }
    }
  }
  // полицейский катер появляется за кадром: первый — сзади, следующий на трёх звёздах — наперерез, сбоку по курсу.
  // На четырёх звёздах катера быстрее катера героя: уйти можно только поворотами
  spawnCop(hero, stars = 3) {
    const head = hero.mode === 'boat' ? hero.boat.a : hero.a, cut = stars >= 3 && this.stats.copBoats % 2 === 1;
    for (let k = 0; k < 30; k++) {
      const side = Math.random() < 0.5 ? -1 : 1, a = k < 20 ? (cut ? head + side * lerp(0.7, 1.4, Math.random()) : head + Math.PI + (Math.random() - 0.5) * 2.4) : Math.random() * Math.PI * 2;
      const r = lerp(WATER_COPS.spawnR[0], WATER_COPS.spawnR[1], Math.random()), x = hero.x + Math.sin(a) * r, z = hero.z + Math.cos(a) * r;
      const c = new Boat(this.g.engine.scene, 'police', x, z, a + Math.PI, { cop: true }); c.S = { ...c.S, vmax: WATER_COPS.vmax[Math.min(5, stars)] };
      if (!c.free(x, z, c.a, queryColliders(x, z, 8, []))) { c.remove(); continue; }
      if (this.get) c.setModel(this.get(c.S.model));
      c.crew = this.g.people.addRider(c, 0, { cop: true, seed: 900 + this.stats.copBoats * 7 }); // за штурвалом — полицейский
      this.cops.push(c); this.stats.copBoats++; return c;
    }
    return null;
  }
  // видят ли полицейские с катера героя (для розыска: police.hooks.seen)
  seenBy(c, hero) { return !c.dead && Math.hypot(hero.x - c.x, hero.z - c.z) < WATER_COPS.seeR && rayHit(c.x, c.z, hero.x, hero.z, true) >= 1; }
  seen(hero) { return this.cops.some(c => this.seenBy(c, hero)); }
  clearCops() { for (const c of this.cops) { c.people = this.g.people; c.remove(); } this.cops.length = 0; }
}

// ---------- причалы: где ждут лодки ----------
// марина (у пальцев причала, носом к выходу), пирс у пляжа (гидроцикл у южного борта), порт (катер у стенки доков, в канале)
function mooring() {
  const out = [], put = (kind, x, z, a) => { const S = BOAT[kind], L = S.len / 2, W = S.wid / 2, fx = Math.sin(a), fz = Math.cos(a);
    for (const [f, l] of [[L, 0], [-L, W], [-L, -W], [0, W], [0, -W], [L * 0.5, W * 0.8], [L * 0.5, -W * 0.8]]) { const px = x + fx * f + fz * l, pz = z + fz * f - fx * l; if (blockedAt(px, pz, queryColliders(px, pz, 1, []))) return false; }
    out.push({ kind, x, z, a, place: where }); return true; };
  let where = 'marina';
  const marina = LANDS.filter(L => L.id === 'marina'), main = marina.find(L => L.x1 - L.x0 > 20), fingers = marina.filter(L => L !== main);
  const want = ['speed', 'jetski', 'speed'];
  for (const F of fingers) {
    if (!want.length) break;
    const south = main && F.z0 >= main.z1 - 0.1, fx = (F.x0 + F.x1) / 2;
    for (const side of [-1, 1]) {
      if (!want.length) break; const kind = want[0], S = BOAT[kind], bx = fx + side * (1.5 + S.wid / 2 + 0.45);
      for (const off of [S.len / 2 + 8.5, S.len / 2 + 13, S.len / 2 + 1]) { const bz = south ? F.z0 + off : F.z1 - off; if (put(kind, bx, bz, south ? 0 : Math.PI)) { want.shift(); break; } }
    }
  }
  // места у пальцев заняты яхтами — вдоль главного причала, между пальцами
  if (main) for (const side of [1, -1]) for (let x = main.x0 + 4; x < main.x1 - 4 && want.length; x += 2) { const kind = want[0], S = BOAT[kind], z = side > 0 ? main.z1 + S.wid / 2 + 0.45 : main.z0 - S.wid / 2 - 0.45; if (put(kind, x, z, -Math.PI / 2)) { want.shift(); x += S.len + 3; } }
  where = 'pier'; const P = LANDS.find(L => L.id === 'pier'), J = BOAT.jetski;
  if (P) for (const x of [P.x1 - 9, P.x1 - 15, P.x1 - 21]) if (put('jetski', x, P.z1 + J.wid / 2 + 0.45, Math.PI / 2)) break;
  where = 'port'; { const S = BOAT.speed, x = DOCK.x0 - S.wid / 2 - 0.45; for (const z of [PORT.z0 + 34, PORT.z0 + 48, PORT.z0 + 62]) if (put('speed', x, z, 0)) break; }
  return out;
}
