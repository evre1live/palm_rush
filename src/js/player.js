// Герой: ходит и бегает по городу, садится в машины и выходит из них, дерётся и стреляет.
// Движение — в мире по экрану («вверх» — туда, куда смотрит камера). У пляжа можно брести по мелководью; упёрся в глубокую
// воду — прыгает и плывёт (этап 8): медленно, без оружия, вылезает на берег или причал, садится в лодку прямо из воды.
import { NZ, CURB, WATER_Y, WADE, surface, floorY, seabed, wadable, seaAt, pushOut, pushOutSea, rayHit } from './map.js';
import { WEAPONS, WORDER } from './combat.js';
import { swellAt } from './water.js';
import { turn } from './peds.js';
import { HOLD, landed } from './body.js';

// Рико: модель pd-rico (рубашка с гибискусами, очки, борода — в самой модели); цвета ниже — для запасной фигурки из кода
export const HERO_LOOK = { skin: 0xd09a74, hair: 0x2a1c1c, hairLong: false, top: 0x1fb6a6, bottom: 0x26304a, legs: 'pants', hat: null, hatCol: 0xffffff, beard: false, glasses: false, bag: 'shoulder', bagCol: 0x8a5a36, sleeves: true, shoes: 0xfff6ea, h: 1.03, cast: 'rico' };
export const HERO_BAG = 'shoulder'; // сумка через плечо, как на концептах (модель — этап 9); пока несёт добычу — в руке сумка с деньгами
const WALK = 2.5, RUNV = 5.4, PERK = 1.16; // PERK — бег после кофе и энергетика (этап 29)

// плавание: скорость, рывок; сколько секунд упираться в глубокую воду, чтобы прыгнуть, и в берег, чтобы вылезти; наклон тела (лёжа на воде и стоя в ней)
export const SWIM = { v: 1.9, fast: 2.7, edge: 0.35, climb: 0.45, lie: 1.42, tread: 0.3, half: 0.9 };

// этап 24. Вес: разгон, торможение и разворот, м/с²; turn, turnRun — как быстро поворачивается шагом и на бегу, рад/с
export const STEP = { acc: 21, brake: 25, pivot: 34, turn: 12, turnRun: 9.5 };
// прыжок: v — толчок вверх, g — тяжесть, stand и run — ход вперёд, м/с; перелезание: reach — за сколько метров, H — высота препятствий
// (по виду; чего здесь нет — не перелезть), max — самое широкое, что перемахнёт, м
export const JUMP = { v: 4.5, g: 13.6, stand: 1.0, run: 5.9, cd: 0.22 };
export const VAULT = { reach: 1.1, reachRun: 1.9, max: 3.5, H: { rail: 1.0, crate: 0.95, planter: 0.95, bench: 0.55, table: 0.85, stall: 1.0, bin: 0.95, hyd: 0.8, news: 1.1, pot: 0.8, post: 1.0, scooter: 0.95, counter: 1.05, car: 1.0 } };
// подъём с земли: сколько лежит и сколько встаёт, с
export const RISE = { lie: 0.35, up: 0.85 };
export const GUN_Y = 1.36; // высота ствола у плеча
// присел (этап 25): на сколько ниже таз, стоя на месте и на ходу, м; скорость, м/с
export const DUCK = { still: 0.44, move: 0.34, v: 1.6, k: 9 };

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
    this.swim = false; this.edgeT = 0; this.climbT = 0; this.boat = null; // в воде; сколько упирается в край; лодка, которой правит
    this.fly = null; this.dodge = null; this.dodgeCd = 0; // этап 14: отлетает от взрыва или машины; отскок в сторону
    this.jmp = null; this.rise = null; this.jumpCd = 0; this.fastT = 0; this.vaultFind = null; // этап 24: прыжок или перелезание; встаёт с земли
    this.cover = null; this.peek = false; this.rollOk = false; this.coverFind = null; this.crouch = false; this.duck = 0; this.rel = null; this.take = null; /* этап 25: присел, перезарядка, захват со спины */ // этап 14.3: укрытие; перекат клипом, если он пришёл
  }
  get lvl() { return this.p.y; } // высота для препятствий: на путепроводе — свои (этап 27)
  get foot() { return this.mode !== 'car' && this.mode !== 'boat'; }
  get down() { return this.mode === 'down'; }
  get armed() { const W = WEAPONS[this.weapon]; return !!W && !W.melee && !W.thrown; }
  get thrown() { const W = WEAPONS[this.weapon]; return !!W && !!W.thrown; }
  get gunY() { return GUN_Y - this.duck; } // присел — ствол ниже
  get gun() { return WEAPONS[this.weapon] || WEAPONS.fist; }
  place(x, z, a = 0, y) { if (y !== undefined) this.p.y = y; else if (Math.hypot(x - this.x, z - this.z) > 6) this.p.y = 0; this.x = x; this.z = z; this.a = a; this.vx = this.vz = 0; this.speed = 0; this.sync(); }
  sync() { const p = this.p; if (this.swim) return this.swimPose(0); p.x = this.x; p.z = this.z; p.a = this.a; p.y = floorY(this.x, this.z, this.p.y + 0.4); }
  // сменить оружие: dir — +1 / −1 по кругу из того, что есть; id — прямо
  cycle(S, dir = 1, id = null) {
    const have = WORDER.filter(w => S.guns[w] && (WEAPONS[w].melee || S.ammo[w] > 0)), was = this.weapon;
    if (id) { if (have.includes(id)) this.weapon = id; } else { const i = have.indexOf(this.weapon); this.weapon = have[(i + dir + have.length) % have.length] || 'fist'; }
    if (this.weapon !== was) this.stopReload(); S.cur = this.weapon; this.cool = Math.max(this.cool, 0.2);
    return this.weapon;
  }
  // ---------- магазин и перезарядка (этап 25) ----------
  // сколько патронов в магазине оружия id; S.ammo — всего, вместе с магазином
  magOf(S, id = this.weapon) { const W = WEAPONS[id]; if (!W || !W.mag) return 0; const M = S.mag || (S.mag = {}), a = S.ammo[id] || 0; if (M[id] === undefined || M[id] > W.mag) M[id] = W.mag; return (M[id] = Math.max(0, Math.min(M[id], a))); }
  // начать перезарядку; false — незачем, нечем или руки заняты
  startReload(S) {
    const W = this.gun; if (!W.mag || this.rel || this.down || this.swim || this.fly || this.rise || this.jmp || this.take) return false;
    const m = this.magOf(S); if (m >= W.mag || (S.ammo[W.id] || 0) <= m) return false;
    this.rel = { id: W.id, t: 0, T: W.rel }; this.events.push({ t: 'reload', id: W.id }); return true;
  }
  stopReload() { this.rel = null; this.p.rel = null; }
  reloadStep(dt, S) {
    const r = this.rel; if (!r) { this.p.rel = null; return; }
    if (this.weapon !== r.id || this.down || this.swim) return this.stopReload();
    r.t += dt; this.p.rel = Math.min(1, r.t / r.T); if (r.t < r.T) return;
    const W = WEAPONS[r.id]; (S.mag || (S.mag = {}))[r.id] = Math.min(W.mag, S.ammo[r.id] || 0); this.stopReload(); this.events.push({ t: 'loaded', id: r.id });
  }
  // приседает и встаёт плавно; want — присел ли, moving — идёт ли
  duckStep(dt, want, moving) { const g = want ? (moving ? DUCK.move : DUCK.still) : 0; this.duck += (g - this.duck) * (1 - Math.exp(-dt * DUCK.k)); if (this.duck < 0.004 && !g) this.duck = 0; this.p.duck = this.duck; }
  // пешком: inp — управление (mx, mz, mag, run, fire); aim — { x, z } куда целиться (или null: по ходу)
  walk(dt, inp, aim) {
    if (this.swim) return this.swimStep(dt, inp);
    this.dodgeCd = Math.max(0, this.dodgeCd - dt);
    this.jumpCd = Math.max(0, this.jumpCd - dt);
    if (this.fly || this.rise || this.jmp || this.dodge) { this.duckStep(dt, false, false); this.crouch = this.crouch && !!this.dodge; }
    if (this.fly) return this.flyStep(dt);
    if (this.rise) return this.riseStep(dt);
    if (this.jmp) return this.jumpStep(dt, inp);
    if (this.dodge) return this.dodgeStep(dt);
    if (this.cover && this.coverStep(dt, inp, aim)) return;
    const p = this.p; if (this.crouch && (inp.run || WATER_Y - floorY(this.x, this.z, this.p.y + 0.4) > 0.25)) this.crouch = false; // побежал — встал
    let tx = 0, tz = 0, sp = 0;
    if (inp.mag > 0.1) { const l = Math.hypot(inp.mx, inp.mz) || 1; tx = inp.mx / l; tz = inp.mz / l; sp = (inp.run ? RUNV * (this.perk > 0 ? PERK : 1) : WALK) * Math.min(1, inp.mag * 1.15); if (this.aimHold > 0 && this.armed) sp = Math.min(sp, 3.4); if (this.crouch) sp = Math.min(sp, DUCK.v); if (this.rel) sp = Math.min(sp, 4.2); }
    { const dep = WATER_Y - floorY(this.x, this.z, this.p.y + 0.4); if (dep > 0) sp *= 1 - Math.min(0.45, dep * 1.3); } // бредёт по воде — медленнее
    // разгон и торможение (этап 24): тело набирает ход за треть секунды, тормозит чуть быстрее, назад на бегу — упор и разворот
    { const wx = tx * sp - this.vx, wz = tz * sp - this.vz, dl = Math.hypot(wx, wz), v = Math.hypot(this.vx, this.vz);
      if (dl > 1e-4) { const A = sp < 0.1 ? STEP.brake : v > 1.5 && (this.vx * tx + this.vz * tz) / v < -0.2 ? STEP.pivot : STEP.acc, k = Math.min(1, A * dt / dl); this.vx += wx * k; this.vz += wz * k; }
      if (v > 3.8 && sp > 3) this.fastT += dt; else if (sp < 0.1 && this.fastT > 0.45 && v > 2.4) { this.fastT = 0; if (this.people.once && this.people.folk) this.people.once(p, 'stop'); this.events.push({ t: 'skid' }); } else if (v < 2) this.fastT = 0; }
    const ox = this.x, oz = this.z;
    let nx = this.x + this.vx * dt, nz = this.z + this.vz * dt;
    // глубокая вода: по каждой оси отдельно — вдоль берега идти можно; у пляжа мелко — бредёт
    const deep = !wadable(nx, nz);
    if (nz < NZ) { const y0 = p.y, up = (x, z) => floorY(x, z, y0 + 0.4) - y0 > 0.3 + 1.05 * Math.hypot(x - ox, z - oz); if (up(nx, nz)) { if (!up(nx, oz)) nz = oz; else if (!up(ox, nz)) nx = ox; else { nx = ox; nz = oz; } } } // отвесный склон — не взойти (этап 27)
    if (deep) { if (wadable(nx, oz)) nz = oz; else if (wadable(ox, nz)) nx = ox; else { nx = ox; nz = oz; } }
    this.x = nx; this.z = nz;
    const q = _q; q.x = this.x; q.z = this.z; q.lvl = p.y; pushOut(q, 0.34);
    if (wadable(q.x, q.z)) { this.x = q.x; this.z = q.z; }
    const mv = Math.hypot(this.x - ox, this.z - oz) / Math.max(dt, 1e-4);
    this.speed = mv;
    // упёрся в глубокую воду и толкает дальше — прыгает в воду
    if (deep && sp > 1 && mv < sp * 0.4 && !(this.aimHold > 0) && !wadable(this.x + tx * 0.7, this.z + tz * 0.7)) { this.edgeT += dt; if (this.edgeT > SWIM.edge && this.dive(tx, tz)) return; } else this.edgeT = 0;
    // куда смотрит: под прицелом — на цель, иначе — по ходу
    if (this.aimHold > 0 && aim) this.a = turn(this.a, Math.atan2(aim.x, aim.z), dt * 16);
    else if (sp > 0.2) this.a = turn(this.a, Math.atan2(tx * sp + this.vx * 0.6, tz * sp + this.vz * 0.6), dt * (mv > 3.8 ? STEP.turnRun : STEP.turn));
    p.el = this.aimHold > 0 && aim && aim.y && this.armed ? Math.max(-0.9, Math.min(0.9, Math.atan(aim.y))) : 0; // ствол смотрит вверх или вниз — туда, куда целится
    this.still = mv < 0.3 ? this.still + dt : 0; this.duckStep(dt, this.crouch, mv > 0.35);
    p.x = this.x; p.z = this.z; p.a = this.a; p.y = floorY(this.x, this.z, this.p.y + 0.4); p.moving = mv > 0.35; p.speed = mv; this.el = p.y;
    // ходьба с оружием (этап 14): ноги идут по ходу, верх тела смотрит в прицел; назад — пятится, лицом к цели
    p.twist = 0; p.back = false;
    if (this.aimHold > 0 && aim && p.moving) { const ma = Math.atan2(this.vx, this.vz); let rel = wrapA(ma - this.a); if (Math.abs(rel) > STRAFE.back) { p.back = true; rel = wrapA(rel - Math.PI); }
      const legs = this.a + Math.max(-STRAFE.max, Math.min(STRAFE.max, rel)); p.twist = wrapA(this.a - legs); p.a = legs; }
    // шаги
    if (p.moving) { this.stepAcc += mv * dt; if (this.stepAcc > (mv > 3.5 ? 1.5 : 0.9)) { this.stepAcc = 0; this.events.push({ t: 'step', run: mv > 3.5 }); } }
    this.aimHold = Math.max(0, this.aimHold - dt); this.cool = Math.max(0, this.cool - dt);
    const W = this.gun;
    p.wpn = W.id === 'fist' ? null : W.id; // что в руке: оружие видно всегда, а не только под прицелом
    if (this.aimHold > 0 && !W.melee && !W.thrown) { if (p.act !== 'aim') { p.act = 'aim'; p.actT = 1; } p.gun = W.gun; }
    else if (p.act === 'aim') { p.act = null; p.gun = 0; }
    if (p.act === 'punch' && p.actT > 0.34) p.act = null;
  }
  // ---------- этап 14: отлёт и отскок ----------
  // отлетает от взрыва или удара машиной: (dx, dz) — куда, v — скорость; летит на спине и встаёт на ноги
  knock(dx, dz, v) {
    if (this.mode !== 'foot' || this.swim || this.down || this.rise) return false;
    this.jmp = null; this.p.air = null; this.leaveCover(); this.fly = { vx: dx * v, vz: dz * v, vy: 2.6 + v * 0.32, h: 0, t: 0 }; this.dodge = null; this.a = Math.atan2(-dx, -dz); // лицом к взрыву — падает на спину
    this.events.push({ t: 'knock' }); return true;
  }
  flyStep(dt) {
    const f = this.fly, p = this.p; f.t += dt; f.h += f.vy * dt; f.vy -= 14 * dt; const k = Math.exp(-dt * 0.9);
    const q = _q; q.x = this.x + f.vx * dt; q.z = this.z + f.vz * dt; pushOut(q, 0.34); if (wadable(q.x, q.z)) { this.x = q.x; this.z = q.z; } else { f.vx = f.vz = 0; }
    f.vx *= k; f.vz *= k; const land = f.h <= 0 && f.vy < 0;
    p.x = this.x; p.z = this.z; p.y = floorY(this.x, this.z, this.p.y + 0.4) + Math.max(0, f.h); p.a = this.a; p.moving = false; p.twist = 0; p.back = false;
    const real = this.people.folk && this.people.has && this.people.has('fall'); if (real) { p.tilt = 0; p.fall = 1; p.act = null; p.gun = 0; } // падает движением (этап 24): в воздухе уже валится на спину
    else p.tilt = land ? 0 : -Math.min(1.15, f.t * 3.6); // летит, откинувшись назад
    if (land) { this.fly = null; this.vx = this.vz = 0; this.speed = 0; if (real) this.rise = { t: 0 }; else p.hop = 0.55; this.events.push({ t: 'land', v: 1 }); }
    this.speed = Math.hypot(f.vx, f.vz); this.aimHold = 0; this.cool = Math.max(0, this.cool - dt);
  }
  // лежит после падения и встаёт (этап 24): клип падения идёт назад — из лёжа в сед, из седа на ноги
  riseStep(dt) {
    const r = this.rise, p = this.p; r.t += dt; const u = (r.t - RISE.lie) / RISE.up; p.fall = u <= 0 ? 1 : Math.max(0, 1 - u);
    p.x = this.x; p.z = this.z; p.y = floorY(this.x, this.z, this.p.y + 0.4); p.a = this.a; p.moving = false; p.act = null; p.gun = 0; p.twist = 0; this.speed = 0; this.vx = this.vz = 0; this.aimHold = 0; this.cool = Math.max(0.1, this.cool - dt);
    if (u >= 1) { p.fall = 0; this.rise = null; }
  }
  // ---------- этап 24: прыжок и перелезание ----------
  // (dx, dz) — куда; препятствие по пояс впереди — перелезает через него, иначе прыгает. Возвращает 'vault', 'jump' или false
  jump(dx, dz) {
    if (this.mode !== 'foot' || this.swim || this.down || this.fly || this.dodge || this.jmp || this.rise || this.jumpCd > 0) return false;
    const l = Math.hypot(dx, dz), v = Math.hypot(this.vx, this.vz), run = v > 3; if (l > 0.1) { dx /= l; dz /= l; } else { dx = Math.sin(this.a); dz = Math.cos(this.a); }
    const V = this.vaultFind ? this.vaultFind(this.x, this.z, dx, dz, run ? VAULT.reachRun : VAULT.reach) : null; this.leaveCover();
    this.aimHold = 0; this.a = Math.atan2(dx, dz); this.jumpCd = JUMP.cd;
    if (V) { const L = V.L, T = 0.3 + L / (run ? 5.2 : 3.6); this.jmp = { kind: 'vault', t: 0, T, x0: this.x, z0: this.z, dx, dz, L, s0: V.s0, s1: V.s1, H: V.H, y0: floorY(this.x, this.z, this.p.y + 0.4), y1: V.water ? WATER_Y : floorY(this.x + dx * L, this.z + dz * L), water: !!V.water, run, hand: { x: this.x + dx * (V.s0 + 0.12) + dz * 0.34, y: 0, z: this.z + dz * (V.s0 + 0.12) - dx * 0.34 } }; this.jmp.hand.y = this.jmp.y0 + V.H; this.events.push({ t: 'vault' }); return 'vault'; }
    const sp = l > 0.1 || v > 1 ? Math.max(JUMP.stand + 1.4, Math.min(JUMP.run, v + 0.6)) : 0;
    this.jmp = { kind: 'jump', t: 0, h: 0, vy: JUMP.v, vx: dx * sp, vz: dz * sp, run, top: JUMP.v * 2 / JUMP.g }; this.events.push({ t: 'jump' }); return 'jump';
  }
  jumpStep(dt, inp) {
    const j = this.jmp, p = this.p; j.t += dt; p.moving = false; p.act = null; p.gun = 0; p.twist = 0; p.back = false; p.a = this.a;
    if (j.kind === 'vault') {
      const u = Math.min(1, j.t / j.T), s = j.L * u; this.x = j.x0 + j.dx * s; this.z = j.z0 + j.dz * s; this.vx = j.dx * j.L / j.T; this.vz = j.dz * j.L / j.T;
      // таз — пологой дугой: чем выше препятствие, тем выше; стопы проходят над верхом (это ставит people.js)
      const base = j.y0 + (j.y1 - j.y0) * u, c = (j.s0 + j.s1) / 2 / j.L, arc = u < c ? Math.sin(Math.PI / 2 * u / c) : Math.cos(Math.PI / 2 * (u - c) / (1 - c));
      p.x = this.x; p.z = this.z; p.y = base; p.air = { u, lift: Math.max(0.12, j.H - 0.52) * arc, top: s > j.s0 - 0.5 && s < j.s1 + 0.28 ? j.y0 + j.H + 0.03 : null, hand: s < (j.s0 + j.s1) / 2 + 0.35 ? j.hand : null, vault: true, run: j.run };
      if (u >= 1) { this.jmp = null; p.air = null; if (j.water) { this.startSwim(this.x, this.z, this.a, true); return; } this.touch(3.2, inp); }
      this.speed = j.L / j.T; return;
    }
    j.h += j.vy * dt; j.vy -= JUMP.g * dt; const q = _q; q.x = this.x + j.vx * dt; q.z = this.z + j.vz * dt; pushOut(q, 0.34);
    if (wadable(q.x, q.z)) { this.x = q.x; this.z = q.z; } else if (seaAt(q.x, q.z)) { this.x = q.x; this.z = q.z; j.sea = true; } else j.vx = j.vz = 0;
    p.x = this.x; p.z = this.z; p.y = j.sea ? WATER_Y : floorY(this.x, this.z, this.p.y + 0.4); p.air = { u: Math.min(1, j.t / j.top), lift: Math.max(0, j.h), top: null, hand: null, run: j.run && Math.hypot(j.vx, j.vz) > 2.5 };
    this.vx = j.vx; this.vz = j.vz; this.speed = Math.hypot(j.vx, j.vz);
    if (j.h <= 0 && j.vy < 0) { this.jmp = null; p.air = null; if (j.sea && seaAt(this.x, this.z)) { this.startSwim(this.x, this.z, this.a, true); return; } this.touch(-j.vy, inp); }
  }
  touch(v, inp) { landed(this.p, v * (inp && inp.mag > 0.1 ? 0.5 : 1)); this.events.push({ t: 'land', v: 0.6 }); if (!inp || inp.mag < 0.1) { this.vx *= 0.35; this.vz *= 0.35; } }
  // отскок в сторону (клавиша «Уклон»): короткий прыжок на два метра, пули полиции в это время почти не попадают
  startDodge(dx, dz) {
    if (this.mode !== 'foot' || this.swim || this.down || this.fly || this.dodge || this.jmp || this.rise || this.dodgeCd > 0) return false;
    const l = Math.hypot(dx, dz) || 1, roll = this.rollOk; this.leaveCover();
    this.dodge = { dx: dx / l, dz: dz / l, t: 0, T: roll ? ROLL.T : STRAFE.dodgeT, roll }; this.dodgeCd = STRAFE.dodgeCd + (roll ? ROLL.T - STRAFE.dodgeT : 0); this.p.hop = roll ? 0 : 1; return true;
  }
  dodgeStep(dt) {
    const g = this.dodge, p = this.p; g.t += dt; const sp = g.roll ? ROLL.v0 + (ROLL.v1 - ROLL.v0) * Math.min(1, g.t / g.T) : STRAFE.dodgeV * (1 - 0.45 * g.t / g.T);
    const q = _q; q.x = this.x + g.dx * sp * dt; q.z = this.z + g.dz * sp * dt; pushOut(q, 0.34); if (wadable(q.x, q.z)) { this.x = q.x; this.z = q.z; }
    p.x = this.x; p.z = this.z; p.y = floorY(this.x, this.z, this.p.y + 0.4); p.a = this.a; p.moving = true; p.speed = 2.4; p.twist = 0; p.back = false;
    const side = g.dx * Math.cos(this.a) - g.dz * Math.sin(this.a); p.lean = g.roll ? 0 : -side * 0.32 * Math.sin(Math.PI * Math.min(1, g.t / g.T)); // наклон в сторону отскока
    if (g.roll) { p.a = Math.atan2(g.dx, g.dz); p.moving = false; p.act = null; p.gun = 0; } // перекат (клип dive): кувырок по ходу, всем телом
    this.vx = g.dx * sp; this.vz = g.dz * sp; this.speed = sp;
    if (g.t >= g.T) { this.dodge = null; p.lean = 0; if (g.roll) p.a = this.a; }
    this.aimHold = Math.max(0, this.aimHold - dt); this.cool = Math.max(0, this.cool - dt);
  }
  // ---------- этап 14.3: укрытие ----------
  // c — край укрытия от game.coverFind: точка (x, z) на краю, нормаль (nx, nz) от укрытия к герою, low — низкое (машина, ящик)
  enterCover(c) {
    if (this.mode !== 'foot' || this.swim || this.down || this.fly || this.dodge || !c) return false;
    this.cover = { x: c.x, z: c.z, nx: c.nx, nz: c.nz, low: !!c.low, kind: c.kind, ref: c.ref || null, t: 0 };
    this.x = c.x + c.nx * COVER.gap; this.z = c.z + c.nz * COVER.gap; this.vx = this.vz = 0; this.speed = 0; this.a = Math.atan2(-c.nx, -c.nz);
    this.events.push({ t: 'cover' }); this.coverPose(false); return true;
  }
  leaveCover() { if (!this.cover) return; this.cover = null; this.peek = false; const p = this.p; if (p.pose === 'crouch') p.pose = null; }
  coverPose(moving) { const p = this.p; p.x = this.x; p.z = this.z; p.y = floorY(this.x, this.z, this.p.y + 0.4); p.a = this.a; p.moving = moving; p.speed = moving ? COVER.v : 0; p.twist = 0; p.back = false; p.pose = this.peek ? null : 'crouch'; p.duck = this.duck; }
  // шаг в укрытии: вдоль края — гусиным шагом (до края укрытия, дальше не идёт), от укрытия — выход; прицел — встаёт и стреляет.
  // Возвращает false, если укрытия больше нет (тогда идёт обычный шаг)
  coverStep(dt, inp, aim) {
    const c = this.cover; c.t += dt; this.crouch = false; this.duck *= Math.exp(-dt * DUCK.k); if (this.duck < 0.004) this.duck = 0;
    let mx = 0, mz = 0; if (inp.mag > 0.1) { const l = Math.hypot(inp.mx, inp.mz) || 1; mx = inp.mx / l; mz = inp.mz / l; }
    if (inp.run || (inp.mag > 0.5 && mx * c.nx + mz * c.nz > COVER.out)) { this.leaveCover(); return false; } // побежал или пошёл прочь — вышел
    const tx = -c.nz, tz = c.nx, along = (mx * tx + mz * tz) * Math.min(1, inp.mag * 1.2);
    if (Math.abs(along) > 0.2 && this.coverFind) {
      const step = Math.sign(along) * COVER.v * dt, f = this.coverFind(this.x + tx * step, this.z + tz * step, COVER.gap + 0.35);
      if (f) { c.x = f.x; c.z = f.z; c.nx = f.nx; c.nz = f.nz; c.low = !!f.low; c.ref = f.ref || null; this.x = f.x + f.nx * COVER.gap; this.z = f.z + f.nz * COVER.gap; this.vx = tx * step / dt; this.vz = tz * step / dt; } // край кончился — стоит у угла
      else { this.vx = this.vz = 0; }
    } else { this.vx = this.vz = 0; }
    // машина-укрытие уехала или укрытия рядом больше нет — выходит
    if (this.coverFind && c.t > 0.25 && !this.coverFind(this.x, this.z, COVER.gap + 0.4)) { this.leaveCover(); return false; }
    const moving = Math.hypot(this.vx, this.vz) > 0.3; this.speed = moving ? COVER.v : 0;
    this.peek = this.aimHold > 0 && this.armed && !this.rel; // перезаряжает — за укрытием (этап 25)
    if (this.peek && aim) this.a = turn(this.a, Math.atan2(aim.x, aim.z), dt * 16);
    else this.a = turn(this.a, Math.atan2(-c.nx, -c.nz), dt * 10); // лицом к укрытию — смотрит поверх
    this.coverPose(moving); const p = this.p;
    if (moving) { this.stepAcc += COVER.v * dt; if (this.stepAcc > 0.7) { this.stepAcc = 0; this.events.push({ t: 'step', run: false }); } }
    this.aimHold = Math.max(0, this.aimHold - dt); this.cool = Math.max(0, this.cool - dt); this.still = moving ? 0 : this.still + dt;
    const W = this.gun; p.wpn = W.id === 'fist' ? null : W.id;
    if (this.peek) { if (p.act !== 'aim') { p.act = 'aim'; p.actT = 1; } p.gun = W.gun; } else if (p.act === 'aim') { p.act = null; p.gun = 0; }
    if (p.act === 'punch' && p.actT > 0.34) p.act = null;
    return true;
  }
  // ---------- в воде ----------
  // прыжок в воду по направлению (tx, tz): первая глубокая точка в пределах 2,5 м, ещё на полметра дальше
  dive(tx, tz) {
    for (let d = 0.4; d <= 2.6; d += 0.3) { const x = this.x + tx * d, z = this.z + tz * d; if (!wadable(x, z) && seaAt(x, z) && seaAt(x + tx * 0.5, z + tz * 0.5)) return this.startSwim(x + tx * 0.5, z + tz * 0.5, Math.atan2(tx, tz), true); }
    return false;
  }
  startSwim(x, z, a = this.a, splash = false) {
    this.swim = true; this.edgeT = 0; this.climbT = 0; this.x = x; this.z = z; this.a = a; this.vx = this.vz = 0; this.speed = 0;
    const p = this.p; p.act = 'swim'; p.actT = 0; p.gun = 0; p.wpn = null; p.tilt = SWIM.tread; this.aimHold = 0;
    if (splash) this.events.push({ t: 'splash', x, z });
    this.swimPose(0); return true;
  }
  stopSwim() { this.swim = false; this.climbT = 0; const p = this.p; if (p.act === 'swim') p.act = null; p.tilt = 0; p.sink = 0; }
  // плывёт: медленно, поворачивает плавно; вылезти — упереться в берег или причал; у пляжа встаёт сразу, как стало мелко
  swimStep(dt, inp) {
    let tx = 0, tz = 0, sp = 0;
    if (inp.mag > 0.1) { const l = Math.hypot(inp.mx, inp.mz) || 1; tx = inp.mx / l; tz = inp.mz / l; sp = (inp.run ? SWIM.fast : SWIM.v) * Math.min(1, inp.mag * 1.15); }
    const k = 1 - Math.exp(-dt * 3.2); this.vx += (tx * sp - this.vx) * k; this.vz += (tz * sp - this.vz) * k;
    const ox = this.x, oz = this.z; let nx = ox + this.vx * dt, nz = oz + this.vz * dt;
    const land = (x, z) => !seaAt(x, z); // суша, а не мост над водой
    if (seaAt(nx, nz) && seabed(nx, nz) > WATER_Y - WADE) { this.stopSwim(); this.x = nx; this.z = nz; this.events.push({ t: 'climb', x: nx, z: nz }); this.sync(); return; } // мелко: встал и бредёт
    // суша прямо по курсу (за перилами набережной — тоже): упёрся — через миг вылезает, на метр от края
    if (sp > 0.5 && (land(nx, nz) || land(ox + tx * 1.2, oz + tz * 1.2))) {
      this.climbT += dt; if (land(nx, nz)) { nx = ox; nz = oz; }
      if (this.climbT > SWIM.climb) for (let d = 0.6; d <= 2.2; d += 0.2) { const q = { x: ox + tx * d, z: oz + tz * d }; pushOut(q, 0.34); if (land(q.x, q.z) && surface(q.x, q.z) !== 'water' && Math.hypot(q.x - ox - tx * d, q.z - oz - tz * d) < 0.5) { this.stopSwim(); this.place(q.x, q.z, Math.atan2(tx, tz)); this.events.push({ t: 'climb', x: q.x, z: q.z }); return; } }
    } else this.climbT = 0;
    { const q = _q; q.x = nx; q.z = nz; pushOutSea(q, 0.4); if (seaAt(q.x, q.z)) { nx = q.x; nz = q.z; } } // сваи, опоры мостов и борта лодок
    this.x = nx; this.z = nz;
    const mv = Math.hypot(this.x - ox, this.z - oz) / Math.max(dt, 1e-4); this.speed = mv; this.still = mv < 0.3 ? this.still + dt : 0;
    if (sp > 0.2) this.a = turn(this.a, Math.atan2(this.vx, this.vz), dt * 5);
    this.aimHold = 0; this.cool = Math.max(0, this.cool - dt);
    if (mv > 0.4) { this.stepAcc += mv * dt; if (this.stepAcc > 1.6) { this.stepAcc = 0; this.events.push({ t: 'stroke' }); } }
    this.swimPose(dt);
  }
  // тело на воде: плывёт — лёжа (ноги на шаг позади головы), стоит в воде — почти вертикально, по плечи
  swimPose(dt) {
    const p = this.p, want = this.speed > 0.5 ? SWIM.lie : SWIM.tread;
    p.tilt = dt > 0 ? p.tilt + (want - p.tilt) * Math.min(1, dt * 4) : (p.tilt || SWIM.tread);
    const f = Math.max(0, Math.min(1, (p.tilt - SWIM.tread) / (SWIM.lie - SWIM.tread))), back = Math.sin(p.tilt) * SWIM.half;
    p.x = this.x - Math.sin(this.a) * back; p.z = this.z - Math.cos(this.a) * back; p.a = this.a;
    // в воде, а не на ней (0.24.0): плывёт — голова и спина у самой поверхности, тело под ней; стоит в воде — по плечи; качается на волнах
    p.y = WATER_Y + swellAt(this.x, this.z).h - 1.32 + f * 1.17 + Math.sin(this.t * 2.1) * 0.03; p.moving = this.speed > 0.35; p.speed = Math.min(this.speed, 1.6); p.act = 'swim'; p.wpn = null; p.gun = 0;
    this.t += dt;
  }
  // точка дульного среза и линия прицела
  muzzle(out = {}) { const s = Math.sin(this.a), c = Math.cos(this.a); out.x = this.x + s * 0.55 - c * 0.07; out.z = this.z + c * 0.55 + s * 0.07; out.y = this.p.y + this.gunY; return out; }
  // от этой точки до конца ствола, м (этап 24): вспышка — у дула, а не у ладони
  get barrel() { const H = HOLD[this.weapon]; return H ? H.len + H.aim.at[2] - 0.52 : 0.25; }
  // урон герою: сначала по бронежилету
  hurt(d) {
    if (this.mode === 'down' || this.god) return 0;
    if (this.armor > 0) { const a = Math.min(this.armor, d * 0.8); this.armor -= a; d -= a; }
    this.health = Math.max(0, this.health - d); this.hurtT = 0.4;
    return d;
  }
  // герой падает (убит или схвачен)
  drop() { this.mode = 'down'; this.t = 0; this.stopReload(); this.crouch = false; this.duck = 0; this.take = null; this.jmp = null; this.rise = null; const p = this.p; p.air = null; p.duck = 0; p.moving = false; p.act = null; p.gun = 0; p.wpn = null; p.vis = true; }
  // видно ли героя из точки
  visibleFrom(x, z) { return rayHit(x, z, this.x, this.z, true) >= 1; }
}
const _q = { x: 0, z: 0 };
const wrapA = (a) => Math.atan2(Math.sin(a), Math.cos(a));
// ходьба с оружием и отскок (этап 14): ноги поворачиваются к ходу не больше чем на 80°, дальше 112° — пятится; отскок — 0,4 с, 6 м/с
export const STRAFE = { max: 1.4, back: 1.95, dodgeT: 0.4, dodgeV: 6.2, dodgeCd: 0.7 };
// перекат (этап 14.3, клип Tripo dive): длится T с, скорость от v0 до v1 м/с — около трёх метров
export const ROLL = { T: 0.76, v0: 6.6, v1: 2.0 };
// укрытие (этап 14.3): ищется в R м; герой встаёт в gap м от края; вдоль укрытия — v м/с; от укрытия — выход, если ввод
// от него больше out; в укрытии пули с той стороны почти не попадают (k), высунулся стрелять — меньше (peek)
export const COVER = { R: 1.6, gap: 0.46, v: 1.5, out: 0.72, k: 0.08, peek: 0.45 };
