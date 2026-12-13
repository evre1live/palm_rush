// Розыск и полиция. Преступления дают «жар», жар — звёзды (до пяти). На звёзды съезжаются патрульные машины потока
// (едут по дорогам к герою, на высоком розыске — таранят), из них выходят полицейские: догоняют, стреляют, вяжут.
// Скрылся с глаз и продержался — розыск снят.
import { nearestEdge, surface, groundY, pushOut, rayHit, CURB } from './map.js';
import { randomLook } from './people.js';
import { turn } from './peds.js';
import { rng } from './geom.js';

// heat — сколько «жара» нужно на звезду; evade — сколько секунд не попадаться на глаза; cars — сколько патрульных машин гонится
export const WANTED = { heat: [1, 3.5, 8, 15, 26], evade: [8, 12, 17, 23, 30], lost: 32, cars: [0, 1, 2, 3, 4, 6], gun: ['', '', 'pistol', 'pistol', 'smg', 'smg'] };
// преступления: сколько жара и до скольких звёзд этим можно дорасти
export const CRIMES = {
  hitcar: { heat: 0.25, cap: 1 }, scare: { heat: 0.15, cap: 1 }, punch: { heat: 0.6, cap: 2 }, mug: { heat: 1.0, cap: 2 }, jack: { heat: 1.0, cap: 2 },
  shots: { heat: 0.5, cap: 3 }, runover: { heat: 1.0, cap: 3 }, kill: { heat: 1.8, cap: 4 }, hitcop: { heat: 2.5, cap: 4 }, copcar: { heat: 1.5, cap: 3 },
  killcop: { heat: 5, cap: 5 }, boom: { heat: 3.5, cap: 5 }, rob1: { heat: 3.5, cap: 3 }, rob2: { heat: 8, cap: 4 }, rob3: { heat: 15, cap: 5 }, alarm: { heat: 3.5, cap: 3 },
};
const COP_HP = 55;

export class Police {
  constructor({ traffic, people, peds, hooks }) {
    this.traffic = traffic; this.people = people; this.peds = peds; this.hooks = hooks || {};
    this.stars = 0; this.heat = 0; this.unseen = 0; this.seen = false; this.cops = []; this.time = 0; this.spawnT = 0; this.grab = 0; this.R = rng(1312);
    this.lastSeen = { x: 0, z: 0 }; this.base = traffic.cars.filter(c => c.cop).length; this.search = false; this.off = false; this.met = false; this.wait = 0;
  }
  starsFor(h) { let s = 0; for (const t of WANTED.heat) if (h >= t) s++; return s; }
  // преступление в точке (x, z); force — свидетели не нужны (сработала сигнализация)
  crime(kind, x, z, force = false) {
    const C = CRIMES[kind]; if (!C || this.off) return;
    let k = 1;
    if (!force && this.stars === 0) { // пока розыска нет, нужен свидетель: полицейский рядом — наверняка, прохожий — как повезёт
      const cop = this.copNear(x, z, 55), ped = this.pedNear(x, z, 26);
      k = cop ? 1 : ped ? 0.55 : 0.12;
    }
    const cap = WANTED.heat[C.cap - 1] + (C.cap < 5 ? (WANTED.heat[C.cap] - WANTED.heat[C.cap - 1]) * 0.6 : 99);
    if (this.heat >= cap) return;
    this.heat = Math.min(cap, this.heat + C.heat * k); this.sync();
  }
  // розыск не ниже n звёзд (ограбление, задание)
  atLeast(n) { if (this.off) return; if (this.stars < n) { this.heat = Math.max(this.heat, WANTED.heat[n - 1]); this.sync(); } }
  sync() {
    const s = this.starsFor(this.heat);
    if (s !== this.stars) { const up = s > this.stars; if (!this.stars) { this.met = false; this.wait = 0; this.spawnT = 0; } this.stars = s; this.unseen = 0; this.search = false; if (this.hooks.stars) this.hooks.stars(s, up); }
  }
  clear(quiet = false) {
    const had = this.stars; this.heat = 0; this.stars = 0; this.unseen = 0; this.search = false; this.grab = 0;
    for (const c of this.traffic.cars) if (c.cop) { this.traffic.setHot(c, false); c.halt = false; c.deployed = 0; }
    this.traffic.aimP = null;
    for (const a of [...this.cops]) this.dismiss(a);
    if (had && !quiet && this.hooks.cleared) this.hooks.cleared(had);
  }
  copNear(x, z, r) {
    for (const a of this.cops) if (a.st !== 'down' && Math.hypot(a.p.x - x, a.p.z - z) < r) return true;
    for (const c of this.traffic.cars) if (c.cop && Math.hypot(c.x - x, c.z - z) < r) return true;
    for (const w of this.peds.walkers) if (w.cop && w.st !== 'down' && Math.hypot(w.p.x - x, w.p.z - z) < r * 0.8) return true;
    return false;
  }
  pedNear(x, z, r) { for (const w of this.peds.walkers) if (w.st !== 'down' && Math.hypot(w.p.x - x, w.p.z - z) < r) return true; return false; }
  // полицейский пешком: из патрульной машины (car) или постовой из прохожих (w)
  addCop(x, z, a, o = {}) {
    let p = o.w ? o.w.p : this.people.add({ x, z, a, y: groundY(x, z), look: randomLook(this.R, { cop: true }), seed: this.R.int(1, 1e9) });
    if (!p) return null;
    if (o.w) o.w.held = true;
    const ag = { p, w: o.w || null, car: o.car || null, st: 'chase', t: 0, hp: COP_HP, cool: 0.6 + this.R() * 0.8, stuck: 0, side: this.R() < 0.5 ? 1 : -1, det: 0, cop: true, id: this.cops.length + 1, sw: 0 };
    p.agent = ag; p.act = null; p.static = false; p.moving = true; p.vis = true;
    this.cops.push(ag);
    return ag;
  }
  dismiss(ag) {
    const i = this.cops.indexOf(ag); if (i >= 0) this.cops.splice(i, 1);
    const p = ag.p; p.act = null; p.gun = 0; p.wpn = null;
    if (ag.w) { const w = ag.w; if (ag.st === 'down') { w.st = 'down'; w.t = Math.max(w.t, 9); } else { w.st = 'return'; w.t = 0; w.rs = this.peds.project(w.path, p.x, p.z); } w.held = false; p.agent = w; }
    else this.people.remove(p);
    if (ag.car) { ag.car.out = Math.max(0, (ag.car.out || 0) - 1); if (!ag.car.out) ag.car.halt = false; }
  }
  // урон полицейскому; true — убит
  hurt(ag, dmg, fx, fz) {
    if (ag.st === 'down') return false;
    ag.hp -= dmg;
    if (ag.hp <= 0) { ag.st = 'down'; ag.t = 0; const p = ag.p; p.moving = false; p.act = null; p.gun = 0; p.wpn = null; p.a = Math.atan2(fx - p.x, fz - p.z); if (ag.car) { ag.car.out = Math.max(0, (ag.car.out || 0) - 1); if (!ag.car.out) ag.car.halt = false; ag.car = null; } return true; }
    if (!ag.car) this.people.once(ag.p, 'hit');
    return false;
  }
  step(ag, dx, dz, v, dt) {
    const p = ag.p, l = Math.hypot(dx, dz) || 1, nx = p.x + dx / l * v * dt, nz = p.z + dz / l * v * dt, ox = p.x, oz = p.z;
    if (surface(nx, nz) === 'water') return true;
    p.x = nx; p.z = nz; pushOut(p, 0.3);
    if (surface(p.x, p.z) === 'water') { p.x = ox; p.z = oz; return true; }
    p.a = turn(p.a, Math.atan2(dx, dz), dt * 10); p.speed = v; p.moving = true; p.y = groundY(p.x, p.z);
    return Math.hypot(p.x - ox, p.z - oz) < v * dt * 0.35;
  }
  // hero: { x, z, foot, speed, car, armed, down }
  update(dt, hero) {
    this.time += dt; const T = this.traffic, st = this.stars;
    // --- патрульные машины: гонятся, пока есть розыск
    if (st > 0 && !hero.down) {
      const ne = nearestEdge(hero.x, hero.z); T.aim = { e: ne.e, t: ne.t }; T.aimP = hero; T.ram = st >= 3 && !hero.foot;
      const cars = T.cars.filter(c => c.cop); let hot = 0;
      cars.sort((a, b) => Math.hypot(a.x - hero.x, a.z - hero.z) - Math.hypot(b.x - hero.x, b.z - hero.z));
      const want = WANTED.cars[st];
      if (!hero.foot && cars.length && cars[0].hot && this.time > (this.shoutT || 0) && Math.hypot(cars[0].x - hero.x, cars[0].z - hero.z) < 34) { this.shoutT = this.time + 6 + Math.random() * 4; if (this.hooks.shout) this.hooks.shout(cars[0].x, cars[0].z, true); } // рупор: «Остановите машину!»
      for (const c of cars) { const on = hot < want && (Math.hypot(c.x - hero.x, c.z - hero.z) < 240 || c.hot); if (on) hot++; if (c.hot !== on && !(c.out > 0)) { T.setHot(c, on); if (on) c.vHot = 15 + st * 1.6; } else if (on) c.vHot = 15 + st * 1.6; }
      // не хватает машин — вызывают подмогу: она появляется за кадром
      this.spawnT -= dt;
      if (hot < want && this.spawnT <= 0 && cars.length < want + this.base) { this.spawnT = Math.max(2.5, 7 - st); const c = T.refill(hero.x, hero.z, 62, true, 170); if (c) { c.extra = true; T.setHot(c, true); c.vHot = 15 + st * 1.6; } }
      // высадка: машина подъехала к пешему (или вставшему) герою — полицейские выходят
      for (const c of cars) {
        if (!c.hot || c.out > 0 || (c.deployed || 0) > this.time) continue;
        const d = Math.hypot(c.x - hero.x, c.z - hero.z);
        if (d < 17 && c.v < 2.5 && (hero.foot || hero.speed < 2.5)) {
          c.halt = true; c.deployed = this.time + 14; c.out = 0;
          for (const s of [1, -1]) { const fx = Math.sin(c.a), fz = Math.cos(c.a), x = c.x + fz * s * (c.wid / 2 + 0.7), z = c.z - fx * s * (c.wid / 2 + 0.7); if (surface(x, z) === 'water') continue; const ag = this.addCop(x, z, c.a, { car: c }); if (ag) c.out++; if (st < 3 && s === 1 && c.out) break; }
          if (!c.out) c.halt = false;
        }
      }
      // постовые из прохожих включаются в погоню, если видят героя
      for (const w of this.peds.walkers) if (w.cop && !w.held && w.st !== 'down' && w.st !== 'knock') { const d = Math.hypot(w.p.x - hero.x, w.p.z - hero.z); if (d < 42 && rayHit(w.p.x, w.p.z, hero.x, hero.z, true) >= 1) this.addCop(w.p.x, w.p.z, w.p.a, { w }); }
    } else if (T.aimP) { T.aimP = null; }
    // лишние патрульные машины (вызванная подмога) уезжают и пропадают за кадром
    if (st === 0) for (const c of [...T.cars]) if (c.extra && Math.hypot(c.x - hero.x, c.z - hero.z) > 95) T.removeCar(c);
    // --- полицейские пешком
    let seen = false, near = 1e9; const gun = WANTED.gun[st];
    for (const ag of [...this.cops]) {
      const p = ag.p; ag.t += dt; ag.cool -= dt;
      if (ag.st === 'down') { p.moving = false; p.fall = Math.min(1, p.fall + dt * 3); p.y = groundY(p.x, p.z); if (ag.t > 11) p.sink = Math.min(0.7, (p.sink || 0) + dt * 0.5); if (ag.t > 13) { p.fall = 0; p.sink = 0; this.dismiss(ag); } continue; }
      const dx = hero.x - p.x, dz = hero.z - p.z, d = Math.hypot(dx, dz), los = d < 60 && rayHit(p.x, p.z, hero.x, hero.z, true) >= 1;
      if (los && d < 48) { seen = true; this.lastSeen.x = hero.x; this.lastSeen.z = hero.z; }
      near = Math.min(near, d);
      if (st === 0 || hero.down || d > 85) { this.dismiss(ag); continue; }
      if (los && d < 26 && this.time > (this.shoutT || 0)) { this.shoutT = this.time + 5 + Math.random() * 4; if (this.hooks.shout) this.hooks.shout(p.x, p.z, false); } // «Стоять! Полиция!» (этап 5); случай — не из this.R: крик не меняет ход погони
      const armed = !!gun && (st >= 3 || hero.armed || !hero.foot || hero.speed > 3.6); // на двух звёздах в безоружного, который не бежит, не стреляют — вяжут
      // стрельба: на двух звёздах и выше, если видит и недалеко
      const range = gun === 'smg' ? 20 : 16;
      if (armed && los && d < range && d > 1.6) {
        p.act = 'aim'; p.gun = 1; p.wpn = gun === 'smg' ? 'smg' : 'pistol'; if (p.actT < 0.5) p.actT = 0.5;
        if (d < range * 0.55) { p.moving = false; p.a = turn(p.a, Math.atan2(dx, dz), dt * 9); } else this.step(ag, dx, dz, 3.0, dt);
        if (ag.cool <= 0) { ag.cool = gun === 'smg' ? 0.16 + (this.R() < 0.2 ? 1.1 : 0) : 0.85 + this.R() * 0.6; p.a = Math.atan2(dx, dz); p.actT = 0; p.kick = 1; if (this.hooks.copFire) this.hooks.copFire(ag, gun); }
      } else {
        if (p.act === 'aim' && (!armed || d > range + 3 || !los)) { p.act = null; p.gun = 0; p.wpn = null; }
        // погоня: прямо к герою (или туда, где его видели); упёрся — обходит вдоль стены
        let tx = los ? dx : this.lastSeen.x - p.x, tz = los ? dz : this.lastSeen.z - p.z;
        if (this.hooks.route) { const w = this.hooks.route(p, hero); if (w) { tx = w[0] - p.x; tz = w[1] - p.z; } } // в зал и из зала — через дверь (этап 7)
        if (ag.det > 0) { ag.det -= dt; const l = Math.hypot(tx, tz) || 1; const ex = -tz / l * ag.side, ez = tx / l * ag.side; tx = ex * 0.85 + tx / l * 0.3; tz = ez * 0.85 + tz / l * 0.3; }
        const v = d > 2.2 ? (hero.foot ? 5.0 : 4.2) : 2.2;
        if (d > 1.15) { if (this.step(ag, tx, tz, v, dt)) { ag.stuck += dt; if (ag.stuck > 0.25) { ag.stuck = 0; ag.det = 0.9; ag.side = this.R() < 0.35 ? -ag.side : ag.side; } } else ag.stuck = Math.max(0, ag.stuck - dt * 0.5); }
        else { p.moving = false; p.a = turn(p.a, Math.atan2(dx, dz), dt * 10); }
        // вплотную: вяжет (на малом розыске) или бьёт дубинкой
        if (d < 1.45 && (hero.foot || hero.speed < 1.2)) {
          if (st <= 2) this.grab += dt * (hero.foot ? 1 : 0.7);
          if (ag.cool <= 0 && hero.foot) { ag.cool = 0.9; p.act = 'punch'; p.actT = 0; p.side = (ag.sw++) & 1; if (this.hooks.copHit) this.hooks.copHit(ag, st >= 3 ? 9 : 4); }
        }
        if (p.act === 'punch' && p.actT > 0.35) p.act = null;
      }
    }
    if (this.grab > 0 && !(near < 1.6)) this.grab = Math.max(0, this.grab - dt * 1.5);
    if (this.grab > 1.15 && st > 0 && st <= 2 && !hero.down) { this.grab = 0; if (this.hooks.busted) this.hooks.busted(); return; }
    // --- видят ли героя: патрульные машины тоже смотрят
    if (st > 0) {
      for (const c of T.cars) if (c.cop && c.hot) { const d = Math.hypot(c.x - hero.x, c.z - hero.z); near = Math.min(near, d); if (d < 52 && rayHit(c.x, c.z, hero.x, hero.z, true) >= 1) { seen = true; this.lastSeen.x = hero.x; this.lastSeen.z = hero.z; } }
      if (this.time < (this.pinT || 0)) { seen = true; this.lastSeen.x = hero.x; this.lastSeen.z = hero.z; } // воет сигнализация в зале: полиция знает, где герой (этап 7)
      if (this.hooks.seen && this.hooks.seen(hero)) { seen = true; this.lastSeen.x = hero.x; this.lastSeen.z = hero.z; } // полицейские катера тоже смотрят (этап 8)
      this.seen = seen; this.near = near;
      if (seen) { this.unseen = 0; this.search = false; this.met = true; }
      else if (!this.met) { this.wait += dt; if (this.wait > WANTED.lost) this.clear(); } // полиция ещё едет: розыск не тает; не нашли за полминуты — отбой
      else { this.unseen += dt; this.search = true; if (this.unseen > WANTED.evade[st - 1]) this.clear(); }
    } else { this.seen = false; this.near = near; }
  }
  // сколько осталось прятаться (0…1) — для мигающих звёзд
  get evadeK() { return this.stars > 0 && this.search ? Math.min(1, this.unseen / WANTED.evade[this.stars - 1]) : 0; }
}
void CURB;
