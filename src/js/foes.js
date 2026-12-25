// Вооружённые люди, которые не полиция (этап 9): охрана в залах и члены банд. Каждый — человек из people.js
// и маленький «ум»: спокоен — стоит у своего места (или идёт к нему) и поглядывает на героя; зол — стреляет
// или бьёт; убит — лежит. Кого и когда злить, решают хозяева: залы (halls.js) и банды (gangs.js).
import { rayHit, groundY, surface, pushOut } from './map.js';
import { turn, throwBy, slideStep, separate, dieFrom } from './peds.js';
import { MELEE_HIT } from './people.js';
import { rng } from './geom.js';

// оружие: дальность, пауза между выстрелами или ударами [от, до], урон в ближнем бою
export const FOE_W = {
  pistol: { gun: true, range: 15, cool: [0.95, 1.7] },
  smg: { gun: true, range: 18, cool: [0.2, 0.34], burst: 5, rest: [1.1, 1.8] },
  bat: { melee: true, dmg: 8, cool: [0.95, 1.15] },
  fist: { melee: true, dmg: 6, cool: [0.8, 0.95] },
};
let SEQ = 1;

export class Foes {
  constructor(game) { this.g = game; this.list = []; this.R = rng(4711); this.events = []; this.melee = []; }
  // p — человек; o: { kind: 'guard' | 'gang', team, hp, gun, stay (охранник не выходит из зала), range, leash, cash, onHurt, onDown }
  add(p, o = {}) {
    const a = { p, kind: o.kind || 'gang', team: o.team || '', hp: o.hp || 60, hp0: o.hp || 60, gun: o.gun || 'fist', st: 'idle', t: 0, cool: 0.4, home: { x: p.x, z: p.z, a: p.a }, stay: !!o.stay,
      range: o.range || 0, leash: o.leash || 70, hostile: false, watch: false, stuck: 0, det: 0, side: 1, shots: 0, seenT: 0, lx: p.x, lz: p.z, cash: o.cash || 0, id: SEQ++, o, foe: true };
    p.foe = a; p.static = false; p.moving = false; this.list.push(a);
    return a;
  }
  remove(a) { const i = this.list.indexOf(a); if (i >= 0) this.list.splice(i, 1); if (a.p) { a.p.foe = null; a.p.act = null; a.p.gun = 0; a.p.wpn = null; } }
  alive(a) { return a.st !== 'down'; }
  // урон: from — откуда пришёл (x, z); true — убит
  hurt(a, dmg, fx, fz, cause = 'shot', head = false) {
    if (a.st === 'down') return false;
    a.hp -= dmg;
    if (a.hp <= 0) {
      const p = a.p; dieFrom(this.g.people, p, fx, fz, cause, head); this.g.tac && this.g.tac.drop(a); p.duck = 0; a.st = 'down'; a.t = 0; a.hostile = false; p.moving = false; p.act = null; p.gun = 0; p.wpn = null; p.a = Math.atan2(fx - p.x, fz - p.z);
      if (a.o.onDown) a.o.onDown(a, cause); return true;
    }
    if (cause !== 'car') this.g.people.hitOnce(a.p, head);
    if (a.o.onHurt) a.o.onHurt(a, cause);
    return false;
  }
  // снова на ногах (банда через время возвращает своих)
  revive(a) { const p = a.p; a.st = 'idle'; a.backed = false; a.held = false; p.dead = false; p.duck = 0; p.rag = null; a.t = 0; a.slide = null; a.hp = a.hp0; a.hostile = false; a.watch = false; p.fall = 0; p.sink = 0; p.vis = true; p.act = null; p.gun = 0; p.wpn = null; p.x = a.home.x; p.z = a.home.z; p.a = a.home.a; p.y = groundY(p.x, p.z, p.y + 0.4); p.dirty = true; }
  // ближайший живой в радиусе r
  near(x, z, r, f = null) { let best = null, bd = r; for (const a of this.list) { if (a.st === 'down' || (f && !f(a))) continue; const d = Math.hypot(a.p.x - x, a.p.z - z); if (d < bd) { bd = d; best = a; } } return best; }
  step(a, dx, dz, v, dt) {
    const p = a.p, l = Math.hypot(dx, dz) || 1, nx = p.x + dx / l * v * dt, nz = p.z + dz / l * v * dt, ox = p.x, oz = p.z;
    if (surface(nx, nz) === 'water') return true;
    p.x = nx; p.z = nz; pushOut(p, 0.3);
    if (surface(p.x, p.z) === 'water') { p.x = ox; p.z = oz; return true; }
    p.a = turn(p.a, Math.atan2(dx, dz), dt * 10); p.speed = v; p.moving = true; if (!a.floorY) p.y = groundY(p.x, p.z, p.y + 0.4);
    return Math.hypot(p.x - ox, p.z - oz) < v * dt * 0.35;
  }
  // идти к точке с обходом стен: упёрся — шаг вбок
  go(a, tx, tz, v, dt) {
    if (this.nav) { const q = this.nav(a, tx, tz); if (q) { tx = q.x; tz = q.z; if (Math.hypot(tx - a.p.x, tz - a.p.z) < 0.05) { a.p.moving = false; return; } } } // в помещении — по сетке путей (этап 30)
    let dx = tx - a.p.x, dz = tz - a.p.z;
    if (a.det > 0) { a.det -= dt; const l = Math.hypot(dx, dz) || 1, ex = -dz / l * a.side, ez = dx / l * a.side; dx = ex * 0.85 + dx / l * 0.3; dz = ez * 0.85 + dz / l * 0.3; }
    if (this.step(a, dx, dz, v, dt)) { a.stuck += dt; if (a.stuck > 0.25) { a.stuck = 0; a.det = 0.9; a.side = this.R() < 0.35 ? -a.side : a.side; } } else a.stuck = Math.max(0, a.stuck - dt * 0.5);
  }
  update(dt, h) {
    const g = this.g, car = h.mode === 'car' ? h.car : null;
    // драка по очереди (этап 21): вплотную бьют двое ближних, остальные кружат в двух с половиной метрах и ждут; очередь держится, пока
    // не упал, не отстал дальше 4 м или не прошло 3,5 с
    { const M = this.melee; M.length = 0; for (const a of this.list) { if (a.st === 'attack' && a.hostile && !FOE_W[a.gun].gun) { a.md = Math.hypot(a.p.x - h.x, a.p.z - h.z); if (a.tok && (a.md > 4 || (a.tokT -= dt) <= 0)) { a.tok = false; a.wait = 1.6; } if (a.wait > 0) a.wait -= dt; M.push(a); } else a.tok = false; }
      let n = 0; for (const a of M) if (a.tok) n++;
      while (n < 2) { let best = null; for (const a of M) if (!a.tok && (!best || a.md + (a.wait > 0 ? 5 : 0) < best.md + (best.wait > 0 ? 5 : 0))) best = a; if (!best) break; best.tok = true; best.tokT = 3.5; n++; } }
    for (const a of this.list) {
      const p = a.p; a.t += dt; a.cool -= dt;
      if (a.held) continue; // в захвате (этап 25)
      if (a.st === 'down') { p.moving = false; slideStep(a, p, dt); p.fall = Math.min(1, p.fall + dt * 3); if (a.t > 12) p.sink = Math.min(0.7, (p.sink || 0) + dt * 0.5); if (a.t > 13.5) p.vis = false; continue; }
      // под колёсами машины героя
      if (car && car.speed > 2.2) {
        const rx = p.x - car.x, rz = p.z - car.z;
        if (rx * rx + rz * rz < 90) {
          const fx = Math.sin(car.a), fz = Math.cos(car.a), ahead = rx * fx + rz * fz, side = rx * fz - rz * fx;
          if (Math.abs(side) < car.wid / 2 + 0.25 && ahead > -car.len / 2 && ahead < car.len / 2 + 0.35 && (car.air || 0) < 0.6) {
            const v = car.speed, sg = side >= 0 ? 1 : -1; p.x += fz * sg * 0.9 + fx * 0.5; p.z += -fx * sg * 0.9 + fz * 0.5; p.hop = Math.min(0.95, 0.55 + v * 0.02);
            const killed = this.hurt(a, v > 7.5 ? 100 : (v - 1.5) * 7, car.x, car.z, 'car'); if (killed) throwBy(a, p, fx, fz, sg, v); /* сбитый насмерть отлетает по ходу машины (0.24.0) */ this.events.push({ t: 'runover', a, v, killed, x: p.x, z: p.z }); continue;
          }
        }
      }
      const dx = h.x - p.x, dz = h.z - p.z, d = Math.hypot(dx, dz), W = FOE_W[a.gun] || FOE_W.fist;
      if (a.brain && !a.hostile) { if (a.tac) g.tac.drop(a); a.st = 'idle'; a.brain(a, dt, h); continue; } // охрана налётов ходит и смотрит сама (watch.js)
      if (!a.hostile || h.down) { if (a.tac) g.tac.drop(a);
        if (p.act === 'aim' || p.act === 'punch') { p.act = null; p.gun = 0; }
        p.wpn = a.gun === 'bat' ? 'bat' : null; a.st = 'idle'; // бита и в спокойствии в руке — видно, что за народ
        const hx = a.home.x - p.x, hz = a.home.z - p.z, hd = Math.hypot(hx, hz);
        if (hd > 0.7) this.go(a, a.home.x, a.home.z, a.t < 30 ? 1.7 : 3, dt);
        else { p.moving = false; p.a = turn(p.a, a.watch && d < 14 ? Math.atan2(dx, dz) : a.home.a, dt * 4); }
        continue;
      }
      // зол: видит — стреляет или бежит бить; не видит — туда, где видел
      a.st = 'attack';
      const los = d < 60 && rayHit(p.x, p.z, h.x, h.z, true) >= 1;
      if (los) { a.lx = h.x; a.lz = h.z; a.seenT = 0; } else a.seenT += dt;
      if (W.gun) {
        const range = a.range || W.range;
        // укрытие, перебежки, обход (этап 25); пистолет из укрытия бьёт короткими сериями
        if (g.tac.step(a, h, dt, { d, los, range, wpn: a.gun, home: a.stay ? a.home : null, R: a.stay ? 5 : 0, step: (x, z, v) => this.step(a, x, z, v, dt), go: (x, z, v) => this.go(a, x, z, v, dt), fire: (f) => { if (W.burst && ++a.shots >= W.burst) { a.shots = 0; a.cool = 0.5 + this.R() * 0.4; } else a.cool = W.burst ? W.cool[0] + this.R() * (W.cool[1] - W.cool[0]) : 0.4 + this.R() * 0.3; p.a = f; p.actT = 0; p.kick = 1; g.foeFire(a); } })) continue;
        if (los && d < range && d > 1.4) {
          p.act = 'aim'; p.gun = 1; p.wpn = a.gun; if (p.actT < 0.5) p.actT = 0.5;
          if (!a.stay && d > range * 0.78) this.step(a, dx, dz, 2.6, dt); else { p.moving = false; p.a = turn(p.a, Math.atan2(dx, dz), dt * 9); }
          if (a.cool <= 0) {
            if (W.burst && ++a.shots >= W.burst) { a.shots = 0; a.cool = W.rest[0] + this.R() * (W.rest[1] - W.rest[0]); }
            else a.cool = W.cool[0] + this.R() * (W.cool[1] - W.cool[0]);
            p.a = Math.atan2(dx, dz); p.actT = 0; p.kick = 1; g.foeFire(a);
          }
        } else {
          if (p.act === 'aim') { p.act = null; p.gun = 0; }
          if (a.stay) { const hd = Math.hypot(a.home.x - p.x, a.home.z - p.z); if (hd > 0.7) this.go(a, a.home.x, a.home.z, 2.2, dt); else { p.moving = false; p.a = turn(p.a, Math.atan2(dx, dz), dt * 6); } }
          else if (Math.hypot(a.lx - p.x, a.lz - p.z) > 1.2) this.go(a, los ? h.x : a.lx, los ? h.z : a.lz, h.foot ? 4.6 : 4.2, dt);
          else { p.moving = false; p.a = turn(p.a, Math.atan2(dx, dz), dt * 6); }
        }
      } else {
        const gap = h.foot ? 1.2 : 2.6; // машину кулаком не взять — стоит рядом и ругается
        if (h.foot && !a.tok && !a.stay && los && d < 3.4) { // ждёт очереди: держит 2,5 м и идёт по кругу
          const l = d || 1, sg = a.id & 1 ? 1 : -1, k = d > 2.8 ? 0.9 : d < 2.2 ? -0.9 : 0; this.step(a, dx / l * k - dz / l * sg * 0.55, dz / l * k + dx / l * sg * 0.55, 1.5, dt); p.a = turn(p.a, Math.atan2(dx, dz), dt * 14);
        } else if (d > gap) { if (a.stay && Math.hypot(a.home.x - p.x, a.home.z - p.z) > 4) this.go(a, a.home.x, a.home.z, 2.2, dt); else this.go(a, los ? h.x : a.lx, los ? h.z : a.lz, 4.5, dt); }
        else {
          p.moving = false; p.a = turn(p.a, Math.atan2(dx, dz), dt * 10);
          if (a.cool <= 0 && h.foot && !h.swim) { a.cool = W.cool[0] + this.R() * (W.cool[1] - W.cool[0]); p.act = 'punch'; p.actT = 0; p.side = (a.id + (a.sw = (a.sw || 0) + 1)) & 1; p.wpn = a.gun === 'bat' ? 'bat' : null; g.later(MELEE_HIT[a.gun === 'bat' ? 'bat' : 'fist'], () => { if (a.st !== 'down' && h.foot && !h.swim && !h.down && Math.hypot(h.x - a.p.x, h.z - a.p.z) < gap + 0.6) g.foeHit(a, W.dmg); }); } // удар — когда кулак или бита дошли (0.24.0)
        }
        if (p.act === 'punch' && p.actT > 0.4) { p.act = null; if (a.gun !== 'bat') p.wpn = null; }
      }
    }
    separate(this.list, h, dt);
  }
}
