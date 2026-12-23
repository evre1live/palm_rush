// Машины, на которых можно ездить: стоянки по городу, машина героя, угнанные из потока, брошенные и горящие.
// Поток (traffic.js) едет «по рельсам» и дешёв; машина становится настоящей (с физикой), когда в неё садится герой
// или когда она стоит на стоянке рядом с ним.
import { PlayerCar } from './car.js';
import { CARS } from './vehicles.js';
import { rng } from './geom.js';
import { surfaceR } from './map.js';

const IDLE = { thr: 0, steer: 0, hand: true, abs: null }, COAST = { thr: 0, steer: 0, hand: false, abs: null };
let SEQ = 1;

export class Car extends PlayerCar {
  constructor(scene, kind, paint = null, o = {}) {
    super(scene);
    this.uid = SEQ++; this.kind = kind; this.paint = paint; this.lights = false; this.xrOn = false;
    this.setLook(paint, null); this.setModel(kind);
    const spec = CARS[kind];
    this.maxHp = spec.hp; this.hp = spec.hp; this.burn = 0; this.dead = false; this.wreckT = 0;
    this.driver = null;        // 'player' — за рулём герой
    this.still = 0;            // сколько секунд стоит на месте (для потока: объезжать)
    this.awake = 0;            // сколько секунд ещё считать физику (толкнули)
    this.spot = o.spot || null; this.keep = 0; this.alarm = 0; this.cop = !!spec.cop; this.hot = !!o.hot; this.tag = o.tag || null;
    this.onWater = () => { this.sunk = true; };
  }
  // толчок от другой машины: nx, nz — куда, v — с какой скоростью сближались
  shove(nx, nz, v) { if (this.dead && this.wreckT > 1) v *= 0.4; this.vx += nx * v * 0.6; this.vz += nz * v * 0.6; this.awake = Math.max(this.awake, 2.5); this.moved = true; if (v > 5) this.hurt((v - 5) * 3.2); }
  hurt(d) {
    if (this.dead || d <= 0) return;
    this.hp -= d; this.damage = Math.max(this.damage || 0, Math.min(1, 1 - this.hp / this.maxHp));
    if (this.hp <= 0 && this.burn <= 0) { this.hp = 0; this.burn = 3.4; this.events.push({ t: 'burn' }); }
  }
  fix() { this.hp = this.maxHp; this.burn = 0; this.repair(); this.damage = 0; this.flat = 0; this.flats = null; this.recalc(); if (this.sigU) this.sigU.uSig.value.w = 0; if (this.fixLamps) this.fixLamps(); } // и стёкла, фары и бамперы целые
  get onFire() { return this.burn > 0 && !this.dead; }
}

export class Vehicles {
  constructor(scene, spots = []) {
    this.scene = scene; this.list = []; this.R = rng(90210); this.time = 0; this.max = 15; this.fx = null; // fx — дым, огонь, взрывы (combat.js)
    // стоянки: { x, z, a, kinds, paint?, car, cool, fixed } — fixed: машина там стоит всегда одна и та же (розовое купе у отеля)
    this.spots = spots.map(s => ({ ...s, car: null, cool: 0 }));
    this.onExplode = null; this.onSunk = null;
  }
  spawn(kind, paint, x, z, a, o = {}) {
    const car = new Car(this.scene, kind, paint, o);
    car.place(x, z, a, o.y); car.setLive(false, false);
    this.list.push(car);
    return car;
  }
  remove(car) {
    const i = this.list.indexOf(car); if (i < 0) return;
    this.list.splice(i, 1); this.scene.remove(car.group);
    car.group.traverse(o => { if (o.material && o.userData.own && o.material.dispose) o.material.dispose(); });
    if (car.spot && car.spot.car === car) { car.spot.car = null; car.spot.cool = this.time + (car.moved ? 150 : 5); }
    car.gone = true;
  }
  // машина из потока становится настоящей: та же модель и краска, то же место и скорость
  adopt(c, traffic) {
    const car = this.spawn(CARS[c.kind] ? c.kind : 'sedan', c.paint, c.x, c.z, c.a, { y: c.y || 0 });
    car.vx = Math.sin(c.a) * c.v; car.vz = Math.cos(c.a) * c.v; car.speed = c.v; car.hp = Math.min(car.maxHp, c.hp || car.maxHp); car.moved = true; car.wasCop = !!c.cop; if (c.sig && car.sigU) car.sigU.uSig.value.w = c.sig.w; // разбитые стёкла — тоже
    traffic.removeCar(c);
    return car;
  }
  // круги-препятствия вокруг точки: для машины self — все прочие настоящие машины
  dynFor(self, out) {
    for (const o of this.list) {
      if (o === self || o.gone) continue; const dx = o.x - self.x, dz = o.z - self.z; if (dx * dx + dz * dz > 900) continue;
      const r = o.wid * 0.5, k = o.len * 0.5 - r, sx = Math.sin(o.a), sz = Math.cos(o.a), n = o.len > 6 ? Math.ceil(o.len / (o.wid * 0.9)) : 3;
      for (let i = 0; i < n; i++) { const t = i / (n - 1) * 2 - 1; out.push({ x: o.x + sx * k * t, z: o.z + sz * k * t, y: 0, r, owner: o, vx: o.vx, vz: o.vz }); }
    }
    return out;
  }
  // px, pz — где герой; drive — машина, которую он ведёт (её считает игра); trafficDyn — круги машин потока рядом с героем
  update(dt, px, pz, drive, trafficDyn) {
    this.time += dt;
    // стоянки: рядом с героем машины появляются, вдали — убираются
    for (const s of this.spots) {
      const d = Math.hypot(s.x - px, s.z - pz);
      if (!s.car && d < 105 && d > (s.near || 46) && this.time >= s.cool && this.list.length < this.max + (this.more || 0) && !(s.when && !s.when())) {
        const kind = s.kinds[this.R.int(0, s.kinds.length - 1)], P = CARS[kind].paints, paint = s.paint !== undefined ? s.paint : P[this.R.int(0, P.length - 1)];
        if (!this.list.some(o => Math.hypot(o.x - s.x, o.z - s.z) < 4.5)) { s.car = this.spawn(kind, paint, s.x, s.z, s.a, { spot: s, tag: s.tag }); if (s.alarm) s.car.alarmed = true; }
      }
    }
    for (let i = this.list.length - 1; i >= 0; i--) {
      const c = this.list[i], d = Math.hypot(c.x - px, c.z - pz);
      if (c === drive) { c.still = c.speed < 0.3 ? c.still + dt : 0; c.keep = this.time + 240; continue; }
      c.still = c.speed < 0.3 ? c.still + dt : 0;
      // физика — только пока машина катится или её толкнули
      if (c.ai || c.speed > 0.05 || c.awake > 0 || c.fly || c.burn > 0) {
        c.awake = Math.max(0, c.awake - dt);
        const dyn = this._dyn || (this._dyn = []); dyn.length = 0; this.dynFor(c, dyn); if (trafficDyn && d < (c.ai ? 90 : 40)) for (const q of trafficDyn) dyn.push(q);
        if (c.ai) c.wet = this.wet || 0; c.update(dt, c.ai && !c.dead ? c.ai(dt) : c.speed > 6 && !c.crashed ? COAST : IDLE, dyn);
        if (c.bash > 0) { if (c.bash > c.impact) { c.impact = c.bash; c.hit = c.bashAt; if (c.bash > 3.3 && c.hit) c.dent(c.hit, c.bash); } c.bash = 0; } // ударили другие (этап 26)
        if (c.impact > 5) c.hurt((c.impact - 5) * 3); if (c.impact > 2.5 && this.onCrash) this.onCrash(c);
        c.events.length = 0;
      }
      if (c.sunk) { if (this.onSunk) this.onSunk(c); this.remove(c); continue; }
      // убрать: далеко, не нужна и герой на ней не ездил недавно; обломки — через полминуты
      const idle = this.time > c.keep;
      if ((d > 150 && idle) || (d > 60 && c.dead && c.wreckT > 20) || (c.dead && c.wreckT > 75) || (d > 70 && idle && c.moved && !c.spot && surfaceR(c.x, c.z) === 'road')) { this.remove(c); continue; }
    }
    // огонь и взрыв — у всех, в том числе у машины героя
    for (const c of this.list) {
      if (c.dead) { c.wreckT += dt; continue; }
      if (c.burn > 0) { c.burn -= dt; if (c.burn <= 0) this.explode(c); }
    }
  }
  explode(c) {
    if (c.dead) return; c.dead = true; c.burn = 0; c.hp = 0; c.wreckT = 0;
    c.setLook(0x2a2226, 0x2a2226); c.setLive(false, false); c.vy = 0; c.bumpV += 9; c.awake = 2;
    if (this.onExplode) this.onExplode(c);
  }
  // ближайшая машина, в которую можно сесть (не обломки), в радиусе r от точки
  nearest(x, z, r = 3.4) {
    let best = null, bd = r;
    for (const c of this.list) { if (c.dead) continue; const d = distToCar(c, x, z); if (d < bd) { bd = d; best = c; } }
    return best;
  }
}
// расстояние от точки до кузова машины (до его прямоугольника)
export function distToCar(c, x, z) {
  const fx = Math.sin(c.a), fz = Math.cos(c.a), dx = x - c.x, dz = z - c.z, f = dx * fx + dz * fz, l = dx * fz - dz * fx;
  const hl = (c.len || 4.4) / 2, hw = (c.wid || 1.8) / 2;
  return Math.hypot(Math.max(0, Math.abs(f) - hl), Math.max(0, Math.abs(l) - hw));
}
