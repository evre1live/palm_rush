// Герой: ходит и бегает по городу, садится в машины и выходит из них, дерётся и стреляет.
// Движение — в мире по экрану («вверх» — туда, куда смотрит камера); в воду пешком не зайти.
import { CURB, surface, groundY, pushOut, rayHit } from './map.js';
import { WEAPONS, WORDER } from './combat.js';
import { turn } from './peds.js';

// Рико: модель pd-rico (рубашка с гибискусами, очки, борода — в самой модели); цвета ниже — для запасной фигурки из кода
export const HERO_LOOK = { skin: 0xd09a74, hair: 0x2a1c1c, hairLong: false, top: 0x1fb6a6, bottom: 0x26304a, legs: 'pants', hat: null, hatCol: 0xffffff, beard: false, glasses: false, bag: null, bagCol: 0x2b2430, sleeves: true, shoes: 0xfff6ea, h: 1.03, cast: 'rico' };
const WALK = 2.5, RUNV = 5.4;

export class Player {
  constructor(people) {
    this.people = people;
    this.p = people.add({ look: { ...HERO_LOOK }, y: CURB, seed: 4242 }); this.p.hero = true;
    this.x = 0; this.z = 0; this.a = 0; this.vx = 0; this.vz = 0; this.speed = 0;
    this.mode = 'foot';       // 'foot' | 'car' | 'in' (садится) | 'out' (выходит) | 'down' (лежит: убит или задержан)
    this.car = null; this.t = 0;
    this.health = 100; this.armor = 0;
    this.weapon = 'fist'; this.cool = 0; this.aimHold = 0; this.target = null; this.aimX = 0; this.aimZ = 1;
    // как помеха для машин потока
    this.len = 0.7; this.wid = 0.7; this.still = 0; this.el = 0;
    this.stepAcc = 0; this.events = [];
  }
  get foot() { return this.mode !== 'car'; }
  get down() { return this.mode === 'down'; }
  get armed() { const W = WEAPONS[this.weapon]; return !!W && !W.melee; }
  get gun() { return WEAPONS[this.weapon] || WEAPONS.fist; }
  place(x, z, a = 0) { this.x = x; this.z = z; this.a = a; this.vx = this.vz = 0; this.speed = 0; this.sync(); }
  sync() { const p = this.p; p.x = this.x; p.z = this.z; p.a = this.a; p.y = groundY(this.x, this.z); }
  // сменить оружие: dir — +1 / −1 по кругу из того, что есть; id — прямо
  cycle(S, dir = 1, id = null) {
    const have = WORDER.filter(w => S.guns[w] && (WEAPONS[w].melee || S.ammo[w] > 0));
    if (id) { if (have.includes(id)) this.weapon = id; } else { const i = have.indexOf(this.weapon); this.weapon = have[(i + dir + have.length) % have.length] || 'fist'; }
    S.cur = this.weapon; this.cool = Math.max(this.cool, 0.2);
    return this.weapon;
  }
  // пешком: inp — управление (mx, mz, mag, run, fire); aim — { x, z } куда целиться (или null: по ходу)
  walk(dt, inp, aim) {
    const p = this.p;
    let tx = 0, tz = 0, sp = 0;
    if (inp.mag > 0.1) { const l = Math.hypot(inp.mx, inp.mz) || 1; tx = inp.mx / l; tz = inp.mz / l; sp = (inp.run ? RUNV : WALK) * Math.min(1, inp.mag * 1.15); if (this.aimHold > 0 && this.armed) sp = Math.min(sp, 3.4); }
    const k = 1 - Math.exp(-dt * 12);
    this.vx += (tx * sp - this.vx) * k; this.vz += (tz * sp - this.vz) * k;
    const ox = this.x, oz = this.z;
    let nx = this.x + this.vx * dt, nz = this.z + this.vz * dt;
    // вода: по каждой оси отдельно — вдоль берега идти можно
    if (surface(nx, nz) === 'water') { if (surface(nx, oz) !== 'water') nz = oz; else if (surface(ox, nz) !== 'water') nx = ox; else { nx = ox; nz = oz; } }
    this.x = nx; this.z = nz;
    const q = _q; q.x = this.x; q.z = this.z; pushOut(q, 0.34);
    if (surface(q.x, q.z) !== 'water') { this.x = q.x; this.z = q.z; }
    const mv = Math.hypot(this.x - ox, this.z - oz) / Math.max(dt, 1e-4);
    this.speed = mv;
    // куда смотрит: под прицелом — на цель, иначе — по ходу
    if (this.aimHold > 0 && aim) this.a = turn(this.a, Math.atan2(aim.x, aim.z), dt * 16);
    else if (sp > 0.2) this.a = turn(this.a, Math.atan2(this.vx, this.vz), dt * 12);
    this.still = mv < 0.3 ? this.still + dt : 0;
    p.x = this.x; p.z = this.z; p.a = this.a; p.y = groundY(this.x, this.z); p.moving = mv > 0.35; p.speed = mv;
    // шаги
    if (p.moving) { this.stepAcc += mv * dt; if (this.stepAcc > (mv > 3.5 ? 1.5 : 0.9)) { this.stepAcc = 0; this.events.push({ t: 'step', run: mv > 3.5 }); } }
    this.aimHold = Math.max(0, this.aimHold - dt); this.cool = Math.max(0, this.cool - dt);
    const W = this.gun;
    p.wpn = W.id === 'fist' ? null : W.id; // что в руке: оружие видно всегда, а не только под прицелом
    if (this.aimHold > 0 && !W.melee) { if (p.act !== 'aim') { p.act = 'aim'; p.actT = 1; } p.gun = W.gun; }
    else if (p.act === 'aim') { p.act = null; p.gun = 0; }
    if (p.act === 'punch' && p.actT > 0.34) p.act = null;
  }
  // точка дульного среза и линия прицела
  muzzle(out = {}) { const s = Math.sin(this.a), c = Math.cos(this.a); out.x = this.x + s * 0.55 + c * 0.2; out.z = this.z + c * 0.55 - s * 0.2; out.y = this.p.y + 1.15; return out; }
  // урон герою: сначала по бронежилету
  hurt(d) {
    if (this.mode === 'down' || this.god) return 0;
    if (this.armor > 0) { const a = Math.min(this.armor, d * 0.8); this.armor -= a; d -= a; }
    this.health = Math.max(0, this.health - d); this.hurtT = 0.4;
    return d;
  }
  // герой падает (убит или схвачен)
  drop() { this.mode = 'down'; this.t = 0; const p = this.p; p.moving = false; p.act = null; p.gun = 0; p.wpn = null; p.vis = true; }
  // видно ли героя из точки
  visibleFrom(x, z) { return rayHit(x, z, this.x, this.z, true) >= 1; }
}
const _q = { x: 0, z: 0 };
