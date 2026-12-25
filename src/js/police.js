// Розыск и полиция. Преступления дают «жар», жар — звёзды (до пяти). На звёзды съезжаются патрульные машины потока
// (едут по дорогам к герою, на высоком розыске — таранят), из них выходят полицейские: догоняют, стреляют, вяжут.
// Скрылся с глаз и продержался — розыск снят.
// Этап 9: на пяти звёздах приезжает спецназ (чёрный фургон, четверо в чёрном с автоматами); полицейские на постах
// (заслоны, шипы) стоят и целятся, пока герой не проскочит; потеряв его, разбредаются искать вокруг места, где видели;
// бегом сносят ящики на рынке. Уйти легче: сменить машину (приметы не те), отсидеться в укрытии (cover), но пока
// прохожий снимает героя на камеру (filmed), розыск не тает.
import { nearestEdge, surface, groundY, pushOut, rayHit, CURB } from './map.js';
import { randomLook } from './people.js';
import { turn, throwBy, slideStep, separate, dieFrom } from './peds.js';
import { rng } from './geom.js';

// heat — сколько «жара» нужно на звезду; evade — сколько секунд не попадаться на глаза; cars — сколько патрульных машин гонится
export const WANTED = { heat: [1, 3.5, 8, 15, 26], evade: [8, 12, 17, 23, 30], lost: 32, cars: [0, 1, 3, 5, 7, 8], gun: ['', '', 'pistol', 'pistol', 'smg', 'smg'] };
// преступления: сколько жара и до скольких звёзд этим можно дорасти
export const CRIMES = {
  hitcar: { heat: 0.25, cap: 1 }, scare: { heat: 0.15, cap: 1 }, punch: { heat: 0.6, cap: 2 }, mug: { heat: 1.0, cap: 2 }, jack: { heat: 1.0, cap: 2 },
  shots: { heat: 0.5, cap: 3 }, runover: { heat: 1.0, cap: 3 }, kill: { heat: 1.8, cap: 4 }, hitcop: { heat: 2.5, cap: 4 }, copcar: { heat: 1.5, cap: 3 },
  killcop: { heat: 5, cap: 5 }, boom: { heat: 3.5, cap: 5 }, rob1: { heat: 3.5, cap: 3 }, rob2: { heat: 8, cap: 4 }, rob3: { heat: 15, cap: 5 }, alarm: { heat: 3.5, cap: 3 },
};
const COP_HP = 55;
// спецназ: прочность, сколько выходит из фургона, через сколько секунд после пяти звёзд выезжает
export const SWAT = { hp: 90, n: 4, after: 6, look: { top: 0x23262e, bottom: 0x1a1c22, hat: 'cap', hatCol: 0x14161a, glasses: true, bag: null, legs: 'pants', sleeves: true } };
// укрытие и смена машины: во сколько раз хуже видят и во сколько быстрее тает розыск
export const EVADE = { coverSee: 0.45, coverK: 2.2, descSee: 0.6, descK: 1.5, swapBonus: 4, search: 18 };
// пешая погоня (этап 12): след героя — точки через step метров, не больше max; потеряв героя из виду, полицейские бегут по следу:
// до места, где видели, и ещё hear секунд пути дальше (видели, куда свернул, слышали шаги); дальше — ищут вокруг.
// Машина, которая не может подъехать к пешему герою (рынок, проходы между домами, пляж), высаживает полицейских издалека:
// стоит не дальше far метров, медленнее slow м/с дольше wait секунд, не дальше near от ближней к герою точки дороги (или застряла в потоке дольше stuck секунд),
// а герой — дальше off от края дороги. Застрявшая дольше stuck секунд ближе jam метров к пешему герою (фургон спецназа — jamSwat) высаживает всегда
export const TRAIL = { step: 1.2, max: 160, hear: 3, look: 0.25, ahead: 12, far: 70, slow: 1.3, wait: 1.0, off: 8, near: 16, stuck: 3, jam: 30, jamSwat: 55 };

export class Police {
  constructor({ traffic, people, peds, hooks }) {
    this.traffic = traffic; this.people = people; this.peds = peds; this.hooks = hooks || {};
    this.stars = 0; this.heat = 0; this.unseen = 0; this.seen = false; this.cops = []; this.time = 0; this.spawnT = 0; this.grab = 0; this.R = rng(1312);
    this.lastSeen = { x: 0, z: 0 }; this.base = traffic.cars.filter(c => c.cop).length; this.search = false; this.off = false; this.met = false; this.wait = 0;
    this.cover = 0; this.desc = 1; this.filmed = false; this.swatT = 0; this.swatOut = false; this.lostSaid = false; this.stats9 = { swat: 0, swaps: 0, smashed: 0 };
    this.trail = []; this.seenT = -99; this.stats12 = { trail: 0, far: 0 };
  }
  // след героя пешком: точка через TRAIL.step метров; старые уходят, номера у полицейских сдвигаются
  mark(hero) {
    const T = this.trail, L = T[T.length - 1];
    if (L && Math.hypot(hero.x - L.x, hero.z - L.z) < TRAIL.step) return;
    T.push({ x: hero.x, z: hero.z, t: this.time });
    if (T.length > TRAIL.max) { T.shift(); for (const ag of this.cops) if (ag.ti != null) ag.ti = Math.max(0, ag.ti - 1); }
  }
  // куда бежать полицейскому, который не видит героя: следующая видная ему точка следа (не дальше того, что известно); null — след кончился
  trailTarget(ag) {
    const T = this.trail, p = ag.p; if (T.length < 2) return null;
    let kn = T.length - 1; while (kn > 0 && T[kn].t > this.seenT + TRAIL.hear) kn--;
    const see = q => rayHit(p.x, p.z, q.x, q.z, true) >= 1;
    if (ag.ti == null || ag.ti > kn) { // с какой точки начать: самая дальняя видная, а нет — ближайшая
      let best = -1; for (let k = kn; k >= 0 && kn - k < 60; k--) if (see(T[k])) { best = k; break; }
      if (best < 0) { let bd = 1e9; for (let k = 0; k <= kn; k++) { const dd = Math.hypot(T[k].x - p.x, T[k].z - p.z); if (dd < bd) { bd = dd; best = k; } } }
      ag.ti = best; ag.tl = 0; this.stats12.trail++;
    }
    if ((ag.tl -= this.dt) <= 0) { ag.tl = TRAIL.look; for (let k = Math.min(kn, ag.ti + TRAIL.ahead); k > ag.ti; k--) if (see(T[k])) { ag.ti = k; break; } } // срезать: видна точка дальше по следу
    const q = T[ag.ti]; if (Math.hypot(q.x - p.x, q.z - p.z) < 1.2) { if (ag.ti >= kn) { ag.tEnd = { x: q.x, z: q.z }; return null; } ag.ti++; } // след кончился — искать там, где он кончился
    return T[ag.ti];
  }
  starsFor(h) { let s = 0; for (const t of WANTED.heat) if (h >= t) s++; return s; }
  // преступление в точке (x, z); force — свидетели не нужны (сработала сигнализация)
  crime(kind, x, z, force = false) {
    const C = CRIMES[kind]; if (!C || this.off || this.mute) return; /* mute — герой в помещении налёта: город не видит (этап 30) */
    if (this.hooks.crime) this.hooks.crime(kind, x, z, force); // свидетели достают камеры (этап 9)
    let k = 1;
    if (!force && this.stars === 0) { // пока розыска нет, нужен свидетель: полицейский рядом — наверняка, прохожий — как повезёт
      const cop = this.copNear(x, z, 55), ped = this.pedNear(x, z, 26);
      if (!cop && ped && this.hooks.witness && this.hooks.witness(kind, x, z)) return; // свидетель побежал к телефону-автомату: полиция узнает, когда он дозвонится (этап 9)
      k = cop ? 1 : ped ? 0.55 : 0.12;
    }
    const cap = WANTED.heat[C.cap - 1] + (C.cap < 5 ? (WANTED.heat[C.cap] - WANTED.heat[C.cap - 1]) * 0.6 : 99);
    if (this.heat >= cap) return;
    if (!this.seen) { this.lastSeen.x = x; this.lastSeen.z = z; } // где случилось — туда и едут
    this.heat = Math.min(cap, this.heat + C.heat * k); this.sync();
  }
  // розыск не ниже n звёзд (ограбление, задание)
  atLeast(n) { if (this.off) return; if (this.stars < n) { this.heat = Math.max(this.heat, WANTED.heat[n - 1]); this.sync(); } }
  sync() {
    const s = this.starsFor(this.heat);
    if (s !== this.stars) { const up = s > this.stars; if (!this.stars) { this.met = false; this.wait = 0; this.spawnT = 0; } if (s >= 5 && this.stars < 5) this.swatT = SWAT.after; this.stars = s; this.unseen = 0; this.search = false; if (this.hooks.stars) this.hooks.stars(s, up); }
  }
  clear(quiet = false) {
    const had = this.stars; this.heat = 0; this.stars = 0; this.unseen = 0; this.search = false; this.grab = 0; this.desc = 1; this.swatOut = false; this.lostSaid = false;
    for (const c of this.traffic.cars) if (c.cop) { this.traffic.setHot(c, false); c.halt = false; c.deployed = 0; }
    this.traffic.aimP = null;
    for (const a of [...this.cops]) this.dismiss(a);
    this.trail.length = 0; this.seenT = -99;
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
    const look = o.swat ? randomLook(this.R, { cop: true }) : null; if (look) Object.assign(look, SWAT.look); // спецназ: та же форма, но чёрная, кепка и очки
    let p = o.w ? o.w.p : this.people.add({ x, z, a, y: groundY(x, z), look: look || randomLook(this.R, { cop: true }), seed: this.R.int(1, 1e9) });
    if (!p) return null;
    if (o.w) o.w.held = true;
    const ag = { p, w: o.w || null, car: o.car || null, st: o.post ? 'post' : 'chase', post: o.post || null, swat: !!o.swat, t: 0, hp: o.swat ? SWAT.hp : COP_HP, hp0: o.swat ? SWAT.hp : COP_HP, los: false, cool: 0.6 + this.R() * 0.8, stuck: 0, side: this.R() < 0.5 ? 1 : -1, det: 0, cop: true, id: this.cops.length + 1, sw: 0, sx: null, sz: null };
    p.agent = ag; p.act = null; p.static = false; p.moving = true; p.vis = true;
    this.cops.push(ag);
    return ag;
  }
  dismiss(ag) {
    const i = this.cops.indexOf(ag); if (i >= 0) this.cops.splice(i, 1);
    const p = ag.p; if (this.hooks.tacOff) this.hooks.tacOff(ag); p.duck = 0; p.act = null; p.gun = 0; p.wpn = null;
    if (ag.w) { const w = ag.w; if (ag.st === 'down') { w.st = 'down'; w.t = Math.max(w.t, 9); } else { w.st = 'return'; w.t = 0; w.rs = this.peds.project(w.path, p.x, p.z); } w.held = false; p.agent = w; }
    else this.people.remove(p);
    if (ag.car) { ag.car.out = Math.max(0, (ag.car.out || 0) - 1); if (!ag.car.out) ag.car.halt = false; }
  }
  // герой пересел в другую машину, пока его не видят: приметы не те — видят хуже, розыск тает быстрее (этап 9)
  swap() { if (!this.stars || this.seen || this.unseen < 1.5) return false; this.desc = 0; this.unseen += EVADE.swapBonus; this.stats9.swaps++; return true; }
  // урон полицейскому; true — убит
  hurt(ag, dmg, fx, fz, head = false, cause = 'shot') {
    if (ag.st === 'down') return false;
    ag.hp -= dmg;
    if (ag.hp <= 0) { dieFrom(this.people, ag.p, fx, fz, cause, head); if (this.hooks.tacOff) this.hooks.tacOff(ag); ag.p.duck = 0; ag.st = 'down'; ag.t = 0; const p = ag.p; p.moving = false; p.act = null; p.gun = 0; p.wpn = null; p.a = Math.atan2(fx - p.x, fz - p.z); if (ag.car) { ag.car.out = Math.max(0, (ag.car.out || 0) - 1); if (!ag.car.out) ag.car.halt = false; ag.car = null; } return true; }
    if (!ag.car) this.people.hitOnce(ag.p, head);
    return false;
  }
  step(ag, dx, dz, v, dt) {
    const p = ag.p, l = Math.hypot(dx, dz) || 1, nx = p.x + dx / l * v * dt, nz = p.z + dz / l * v * dt, ox = p.x, oz = p.z;
    if (surface(nx, nz) === 'water') return true;
    p.x = nx; p.z = nz; pushOut(p, 0.3);
    if (surface(p.x, p.z) === 'water') { p.x = ox; p.z = oz; return true; }
    p.a = turn(p.a, Math.atan2(dx, dz), dt * 10); p.speed = v; p.moving = true; p.y = groundY(p.x, p.z, p.y + 0.4);
    if (v > 3.5 && this.hooks.bump && this.hooks.bump(p, dx / l * v, dz / l * v)) this.stats9.smashed++; // бегом через рынок — ящики вдребезги
    return Math.hypot(p.x - ox, p.z - oz) < v * dt * 0.35;
  }
  // бегом к точке с обходом стен (к укрытию)
  goTo(ag, x, z, v, dt) {
    let tx = x - ag.p.x, tz = z - ag.p.z; if (ag.det > 0) { ag.det -= dt; const l = Math.hypot(tx, tz) || 1, ex = -tz / l * ag.side, ez = tx / l * ag.side; tx = ex * 0.85 + tx / l * 0.3; tz = ez * 0.85 + tz / l * 0.3; }
    if (this.step(ag, tx, tz, v, dt)) { ag.stuck += dt; if (ag.stuck > 0.25) { ag.stuck = 0; ag.det = 0.9; ag.side = this.R() < 0.35 ? -ag.side : ag.side; } } else ag.stuck = Math.max(0, ag.stuck - dt * 0.5);
  }
  // hero: { x, z, foot, speed, car, armed, down }
  update(dt, hero) {
    this.time += dt; this.dt = dt; const T = this.traffic, st = this.stars;
    if (st > 0 && hero.foot && !hero.down) this.mark(hero); else if (!hero.foot && this.trail.length) this.trail.length = 0; // за рулём след не нужен
    // --- патрульные машины: гонятся, пока есть розыск
    if (st > 0 && !hero.down) {
      const ne = nearestEdge(hero.x, hero.z, hero.car ? hero.car.el || 0 : hero.p ? hero.p.y : 0); T.aim = { e: ne.e, t: ne.t }; T.aimP = hero; T.ram = st >= 3 && !hero.foot;
      const cars = T.cars.filter(c => c.cop), units = this.hooks.units ? this.hooks.units() : 0; let hot = units; // units — сошли с рельсов дорог (pursuit.js, этап 26)
      cars.sort((a, b) => Math.hypot(a.x - hero.x, a.z - hero.z) - Math.hypot(b.x - hero.x, b.z - hero.z));
      const want = WANTED.cars[st];
      if (!hero.foot && cars.length && cars[0].hot && this.time > (this.shoutT || 0) && Math.hypot(cars[0].x - hero.x, cars[0].z - hero.z) < 34) { this.shoutT = this.time + 6 + Math.random() * 4; if (this.hooks.shout) this.hooks.shout(cars[0].x, cars[0].z, true); } // рупор: «Остановите машину!»
      for (const c of cars) { if (c.swat) { if (!c.hot && !(c.out > 0)) T.setHot(c, true); c.vHot = 16 + st * 1.6; continue; } // фургон спецназа гонится всегда, сверх счёта
        const on = hot < want && (Math.hypot(c.x - hero.x, c.z - hero.z) < 240 || c.hot); if (on) hot++; if (c.hot !== on && !(c.out > 0)) { T.setHot(c, on); if (on) c.vHot = 15 + st * 1.6; } else if (on) c.vHot = 15 + st * 1.6; }
      // пять звёзд — спецназ: чёрный фургон появляется за кадром и едет к герою
      if (st >= 5 && !this.swatOut && (this.swatT -= dt) <= 0) { const c = T.refill(hero.x, hero.z, 55, true, 120, T.swatProto()); if (c) { c.extra = true; c.swat = true; T.setHot(c, true); c.vHot = 15 + st * 1.6; this.swatOut = true; this.stats9.swat++; if (this.hooks.radio) this.hooks.radio('swat'); } else this.swatT = 2; }
      // не хватает машин — вызывают подмогу: она появляется за кадром
      this.spawnT -= dt;
      if (hot < want && this.spawnT <= 0 && cars.length + units < want + this.base) { this.spawnT = Math.max(1.8, 6 - st); const V = hero.car && hero.car.speed > 8 && this.R() < 0.6 ? hero.car : null, c = T.refill(hero.x, hero.z, 62, true, 170, null, V ? (x, z) => { const dx = x - V.x, dz = z - V.z; return (dx * V.vx + dz * V.vz) > 0.6 * V.speed * Math.hypot(dx, dz); } : null); /* чаще — впереди по ходу героя: перехват (этап 26) */ if (c) { c.extra = true; T.setHot(c, true); c.vHot = 15 + st * 1.6; } }
      // отставший патруль (дальше 100 м, герой уезжает и на виду) сменяет другой экипаж — впереди по ходу, за кадром (этап 26)
      if (st >= 2 && hero.car && hero.car.speed > 7 && this.unseen < 2 && (this.relayT = (this.relayT || 0) - dt) <= 0) { const V = hero.car, far = cars.filter(c => c.hot && !c.swat && !(c.out > 0) && !c.halt && Math.hypot(c.x - hero.x, c.z - hero.z) > 100).pop(); this.relayT = 0.6;
        if (far && T.move(far, hero.x + V.vx * 1.2, hero.z + V.vz * 1.2, 60, 125, (x, z) => { const dx = x - hero.x, dz = z - hero.z; return (dx * V.vx + dz * V.vz) > 0.25 * V.speed * Math.hypot(dx, dz) && Math.hypot(dx, dz) > 62; }, 1)) { this.relayT = 4.2 - st * 0.55; this.stats9.relay = (this.stats9.relay || 0) + 1; } }
      // высадка: машина подъехала к пешему (или вставшему) герою — полицейские выходят
      for (const c of cars) {
        if (!c.hot || c.out > 0 || (c.deployed || 0) > this.time) continue;
        const d = Math.hypot(c.x - hero.x, c.z - hero.z);
        c.slowT = c.v < TRAIL.slow ? (c.slowT || 0) + dt : 0; // встала и не подъедет ближе: герой там, куда машине нельзя (этап 12)
        const far = hero.foot && ne.d - (ne.e.hw || 4) > TRAIL.off && d < TRAIL.far && c.slowT > TRAIL.wait && (Math.hypot(c.x - ne.px, c.z - ne.pz) < TRAIL.near || c.slowT > TRAIL.stuck);
        const jam = hero.foot && c.slowT > TRAIL.stuck && d < (c.swat ? TRAIL.jamSwat : TRAIL.jam); // застряла в потоке недалеко от пешего героя — тоже выходят
        if ((d < (c.swat ? 42 : 17) || far || jam) && c.v < 2.5 && (hero.foot || hero.speed < 2.5)) { // спецназ выскакивает и подальше: фургон не подъедет к пляжу или во двор
          if ((far || jam) && d >= (c.swat ? 42 : 17)) this.stats12.far++;
          c.halt = true; c.deployed = this.time + 14; c.out = 0;
          const fx = Math.sin(c.a), fz = Math.cos(c.a);
          if (c.swat) { for (let i = 0; i < SWAT.n; i++) { const s = i % 2 ? 1 : -1, b = i < 2 ? -0.6 : -1.9, x = c.x + fz * s * (c.wid / 2 + 0.7) + fx * b, z = c.z - fx * s * (c.wid / 2 + 0.7) + fz * b; if (surface(x, z) === 'water') continue; const ag = this.addCop(x, z, c.a, { car: c, swat: true }); if (ag) c.out++; } if (c.out && this.hooks.swatOut) this.hooks.swatOut(c); }
          else for (const s of [1, -1]) { const x = c.x + fz * s * (c.wid / 2 + 0.7), z = c.z - fx * s * (c.wid / 2 + 0.7); if (surface(x, z) === 'water') continue; const ag = this.addCop(x, z, c.a, { car: c }); if (ag) c.out++; if (st < 3 && s === 1 && c.out) break; }
          if (!c.out) c.halt = false;
        }
      }
      // постовые из прохожих включаются в погоню, если видят героя
      for (const w of this.peds.walkers) if (w.cop && !w.held && w.st !== 'down' && w.st !== 'knock') { const d = Math.hypot(w.p.x - hero.x, w.p.z - hero.z); if (d < 42 && rayHit(w.p.x, w.p.z, hero.x, hero.z, true) >= 1) this.addCop(w.p.x, w.p.z, w.p.a, { w }); }
    } else if (T.aimP) { T.aimP = null; }
    // лишние патрульные машины (вызванная подмога) уезжают и пропадают за кадром
    if (st === 0) for (const c of [...T.cars]) if (c.extra && !c.amb && Math.hypot(c.x - hero.x, c.z - hero.z) > 95) T.removeCar(c); // скорую не трогать (этап 9)
    // --- полицейские пешком
    let seen = false, near = 1e9; const gun0 = WANTED.gun[st], see = (this.cover ? EVADE.coverSee : 1) * (this.desc ? 1 : EVADE.descSee); // в укрытии и с новыми приметами видят хуже
    const car = hero.mode === 'car' ? hero.car : null;
    for (const ag of [...this.cops]) {
      const p = ag.p; ag.t += dt; ag.cool -= dt; if (ag.held) continue; // в захвате (этап 25)
      if (ag.st === 'down') { p.moving = false; slideStep(ag, p, dt); p.fall = Math.min(1, p.fall + dt * 3); p.y = groundY(p.x, p.z, p.y + 0.4); if (ag.t > 11) p.sink = Math.min(0.7, (p.sink || 0) + dt * 0.5); if (ag.t > 13) { p.fall = 0; p.sink = 0; this.dismiss(ag); } continue; }
      // под колёсами машины героя (0.24.0; раньше машина проходила сквозь пешего полицейского): как у прохожих и врагов
      if (car && car.speed > 2.2 && !(ag.carCd > this.time)) {
        const rx = p.x - car.x, rz = p.z - car.z;
        if (rx * rx + rz * rz < 90) {
          const fx = Math.sin(car.a), fz = Math.cos(car.a), ahead = rx * fx + rz * fz, side = rx * fz - rz * fx;
          if (Math.abs(side) < car.wid / 2 + 0.25 && ahead > -car.len / 2 && ahead < car.len / 2 + 0.35 && (car.air || 0) < 0.6) {
            const v = car.speed, sg = side >= 0 ? 1 : -1; p.x += fz * sg * 0.9 + fx * 0.5; p.z += -fx * sg * 0.9 + fz * 0.5; pushOut(p, 0.3); p.hop = Math.min(0.95, 0.55 + v * 0.02); ag.carCd = this.time + 1.2;
            const killed = this.hurt(ag, v > 7.5 ? 100 : (v - 1.5) * 7, car.x, car.z, false, 'car');
            if (killed) throwBy(ag, p, fx, fz, sg, v);
            if (this.hooks.copRun) this.hooks.copRun(ag, v, killed);
            if (killed) continue;
          }
        }
      }
      const dx = hero.x - p.x, dz = hero.z - p.z, d = Math.hypot(dx, dz), los = d < 60 && rayHit(p.x, p.z, hero.x, hero.z, true) >= 1, gun = ag.swat ? 'smg' : gun0; ag.los = los && d < 48 * see;
      if (los && d < 48 * see) { seen = true; this.lastSeen.x = hero.x; this.lastSeen.z = hero.z; ag.sx = null; ag.ti = null; ag.tEnd = null; }
      near = Math.min(near, d);
      if (st === 0 || hero.down || d > (ag.post ? 600 : 85)) { this.dismiss(ag); continue; } // пост на дальнем конце длинного моста ждёт и за полкилометра
      // на посту (заслон, шипы): стоит, целится навстречу; подъехал вплотную или пешком рядом — в погоню
      if (ag.st === 'post') {
        const P = ag.post; if (Math.hypot(P.x - p.x, P.z - p.z) > 0.6) this.step(ag, P.x - p.x, P.z - p.z, 2.4, dt); else { p.moving = false; p.a = turn(p.a, los && d < 40 ? Math.atan2(dx, dz) : P.a, dt * 6); }
        if (gun && los && d < 34 && d > 2) { p.act = 'aim'; p.gun = 1; p.wpn = gun === 'smg' ? 'smg' : 'pistol'; if (ag.cool <= 0 && d < 26) { ag.cool = 0.9 + this.R() * 0.7; p.a = Math.atan2(dx, dz); p.actT = 0; p.kick = 1; if (this.hooks.copFire) this.hooks.copFire(ag, gun); } }
        else if (p.act === 'aim') { p.act = null; p.gun = 0; p.wpn = null; }
        if (d < 7 && (hero.foot || hero.speed < 3)) ag.st = 'chase';
        continue;
      }
      if (los && d < 26 && this.time > (this.shoutT || 0)) { this.shoutT = this.time + 5 + Math.random() * 4; if (this.hooks.shout) this.hooks.shout(p.x, p.z, false); } // «Стоять! Полиция!» (этап 5); случай — не из this.R: крик не меняет ход погони
      const armed = !!gun && (st >= 3 || hero.armed || !hero.foot || hero.speed > 3.6); // на двух звёздах в безоружного, который не бежит, не стреляют — вяжут
      // стрельба: на двух звёздах и выше, если видит и недалеко
      const range = gun === 'smg' ? 20 : 16;
      // перестрелка (этап 25): с вооружённым или на трёх звёздах полицейские стреляют из-за машин и углов, обходят и отходят ранеными; спецназ — тоже
      if (armed && this.hooks.tac && (st >= 3 || hero.armed) && (hero.foot || hero.speed < 3)) {
        if (this.hooks.tac(ag, hero, dt, { d, los, range, wpn: gun === 'smg' ? 'smg' : 'pistol', home: null, R: 0, step: (x, z, v) => this.step(ag, x, z, v, dt), go: (x, z, v) => this.goTo(ag, x, z, v, dt), fire: (f) => { ag.cool = gun === 'smg' ? 0.15 + (this.R() < 0.16 ? 0.7 : 0) : 0.42 + this.R() * 0.3; p.a = f; p.actT = 0; p.kick = 1; if (this.hooks.copFire) this.hooks.copFire(ag, gun); } })) continue;
      } else if (ag.tac) this.hooks.tacOff(ag);
      if (armed && los && d < range && d > 1.6) {
        p.act = 'aim'; p.gun = 1; p.wpn = gun === 'smg' ? 'smg' : 'pistol'; if (p.actT < 0.5) p.actT = 0.5;
        if (d < range * 0.55) { p.moving = false; p.a = turn(p.a, Math.atan2(dx, dz), dt * 9); } else this.step(ag, dx, dz, 3.0, dt);
        if (ag.cool <= 0) { ag.cool = gun === 'smg' ? 0.16 + (this.R() < 0.2 ? 1.1 : 0) : 0.85 + this.R() * 0.6; p.a = Math.atan2(dx, dz); p.actT = 0; p.kick = 1; if (this.hooks.copFire) this.hooks.copFire(ag, gun); }
      } else {
        if (p.act === 'aim' && (!armed || d > range + 3 || !los)) { p.act = null; p.gun = 0; p.wpn = null; }
        // погоня: прямо к герою (или туда, где его видели); дошёл до места и никого — ищет вокруг; упёрся — обходит вдоль стены
        let tx = los ? dx : this.lastSeen.x - p.x, tz = los ? dz : this.lastSeen.z - p.z;
        const tr = !los && hero.foot ? this.trailTarget(ag) : null; // по следу: за угол, в проход между домами, через рынок (этап 12)
        if (tr) { tx = tr.x - p.x; tz = tr.z - p.z; ag.sx = null; }
        else if (!los) {
          const b = ag.tEnd || this.lastSeen; tx = b.x - p.x; tz = b.z - p.z; // искать вокруг конца следа, а если следа не было — вокруг места, где видели
          if (ag.sx === null && Math.hypot(tx, tz) < 3) { const a = this.R() * Math.PI * 2, r = 6 + this.R() * EVADE.search; ag.sx = b.x + Math.sin(a) * r; ag.sz = b.z + Math.cos(a) * r; }
          if (ag.sx !== null) { tx = ag.sx - p.x; tz = ag.sz - p.z; if (Math.hypot(tx, tz) < 2 || ag.stuck > 0.2) ag.sx = null; }
        }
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
    separate(this.cops, hero, dt, 0.9, 0.85);
    if (this.grab > 0 && !(near < 1.6)) this.grab = Math.max(0, this.grab - dt * 1.5);
    if (this.grab > 1.15 && st > 0 && st <= 2 && !hero.down) { this.grab = 0; if (this.hooks.busted) this.hooks.busted(); return; }
    // --- видят ли героя: патрульные машины тоже смотрят
    if (st > 0) {
      for (const c of T.cars) if (c.cop && c.hot) { const d = Math.hypot(c.x - hero.x, c.z - hero.z); near = Math.min(near, d); if (d < 52 * see && rayHit(c.x, c.z, hero.x, hero.z, true) >= 1) { seen = true; this.lastSeen.x = hero.x; this.lastSeen.z = hero.z; } }
      if (this.time < (this.pinT || 0)) { seen = true; this.lastSeen.x = hero.x; this.lastSeen.z = hero.z; } // воет сигнализация в зале: полиция знает, где герой (этап 7)
      if (this.hooks.seen && this.hooks.seen(hero)) { seen = true; this.lastSeen.x = hero.x; this.lastSeen.z = hero.z; } // полицейские катера тоже смотрят (этап 8)
      this.seen = seen; this.near = near;
      if (seen) { this.unseen = 0; this.search = false; this.met = true; this.desc = 1; this.lostSaid = false; this.seenT = this.time; }
      else if (!this.met) { this.wait += dt; if (this.wait > WANTED.lost) this.clear(); } // полиция ещё едет: розыск не тает; не нашли за полминуты — отбой
      else if (this.filmed) { this.search = true; } // прохожий снимает на камеру: полиция получает картинку — розыск не тает
      else {
        this.unseen += dt * (this.loseK || 1) * (this.cover ? EVADE.coverK : 1) * (this.desc ? 1 : EVADE.descK); this.search = true;
        if (!this.lostSaid && this.unseen > 2.5 && st >= 2) { this.lostSaid = true; if (this.hooks.radio) this.hooks.radio('lost'); } // «Потеряли его из виду»
        if (this.unseen > WANTED.evade[st - 1]) this.clear();
      }
    } else { this.seen = false; this.near = near; }
  }
  // сколько осталось прятаться (0…1) — для мигающих звёзд
  get evadeK() { return this.stars > 0 && this.search ? Math.min(1, this.unseen / WANTED.evade[this.stars - 1]) : 0; }
}
void CURB;
