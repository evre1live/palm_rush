// Напарники в налёте (этап 30): идут за Рико, прикрывают огнём, встают к сейфу и сверлят. Упал — через несколько секунд
// поднимается сам, а если Рико рядом — сразу. Пути — inside.js, кто есть кто — heist.js (CREW).
import { rayHit } from './map.js';
import { turn, dieFrom } from './peds.js';
import { rng } from './geom.js';
import { FLOOR } from './halls.js';
import { CREW } from './heist.js';
import { faceLook } from './heistmaps.js';

export const MATE = { see: 17, hit: 0.5, down: 9, help: 1.6, helpR: 1.9, near: 2.4, far: 5, run: 4.7, jog: 3.2, take: 0.3, back: 0.6 };
const CALL = { bruno: { hi: 'br_1', ok: 'br_2', ow: 'br_3', more: 'br_4' }, chico: { hi: 'ch_1', ok: 'ch_2', ow: 'ch_3', more: 'ch_4' } };

export class Crew {
  constructor(game) { this.g = game; this.list = []; this.R = rng(77); this.say = () => {}; this.t = 0; this.stats = { shots: 0, kills: 0, downs: 0 }; }
  clear() { for (const m of this.list) this.g.people.remove(m.p); this.list = []; }
  // role — tech, wheel, gun; id — кто; at — { x, z, a }
  add(role, id, at) {
    const g = this.g, D = CREW[role][id], p = g.people.add({ x: at.x, z: at.z, a: at.a || 0, y: FLOOR, look: faceLook(id), seed: 6600 + this.list.length * 17 }); if (!p) return null;
    const gun = role === 'gun' ? D.wpn : role === 'tech' ? null : 'pistol', m = { id, role, p, D, hp: D.hp || 110, hp0: D.hp || 110, gun, st: 'follow', t: 0, cool: 1, look: 0, tgt: null, slot: this.list.length, sayT: 0, keys: false, x: at.x, z: at.z };
    p.mate = m; p.acts = ['look', 'relax']; this.list.push(m); return m;
  }
  of(role) { return this.list.find(m => m.role === role) || null; }
  has(id) { return this.list.some(m => m.id === id); }
  remove(id) { const i = this.list.findIndex(m => m.id === id); if (i < 0) return; this.g.people.remove(this.list[i].p); this.list.splice(i, 1); }
  // встать к точке и работать (сверлить); off — снова за Рико
  work(role, at) { const m = this.of(role); if (!m) return null; m.st = 'work'; m.at = at; m.t = 0; m.there = false; return m; }
  free(role) { const m = this.of(role); if (m && m.st === 'work') { m.st = 'follow'; m.p.act = null; m.p.pose = null; } }
  // чей выстрел врага: иногда — в напарника; true — пуля ушла туда
  intercept(a) {
    if (!this.list.length || this.R() > MATE.take) return false; const p = a.p; let b = null, bd = 16; for (const m of this.list) { if (m.st === 'down') continue; const d = Math.hypot(m.p.x - p.x, m.p.z - p.z); if (d < bd && rayHit(p.x, p.z, m.p.x, m.p.z, true) >= 1) { bd = d; b = m; } } if (!b) return false;
    const g = this.g, hit = this.R() < 0.45; p.a = Math.atan2(b.p.x - p.x, b.p.z - p.z); g.sound.play(a.gun === 'smg' ? 'smg' : 'shot', 0.7 * g.vol(p.x, p.z, 60), g.pan(p.x, p.z)); g.fx.muzzle(p.x + Math.sin(p.a) * 0.6, p.y + 1.25, p.z + Math.cos(p.a) * 0.6, Math.sin(p.a), Math.cos(p.a), 0.8, g.night); g.fx.tracer(p.x + Math.sin(p.a) * 0.6, p.y + 1.25, p.z + Math.cos(p.a) * 0.6, b.p.x + (hit ? 0 : (this.R() - 0.5) * 2), p.y + 1.1, b.p.z + (hit ? 0 : (this.R() - 0.5) * 2), [1, 0.8, 0.55]); if (hit) this.hurt(b, a.gun === 'smg' ? 6 : 10, p); return true;
  }
  hurt(m, dmg, from) {
    if (m.st === 'down') return; m.hp -= dmg; if (m.hp > 0) { this.g.people.hitOnce(m.p, false); if (m.hp < m.hp0 * 0.5) this.call(m, 'ow'); return; }
    m.back = m.st === 'work' ? 'work' : 'follow'; m.st = 'down'; m.t = 0; m.help = 0; this.stats.downs++; dieFrom(this.g.people, m.p, from.x, from.z, 'shot', false); m.p.act = null; m.p.gun = 0; m.p.wpn = null; m.p.moving = false; this.call(m, 'ow'); this.g.ui.toast(`${m.D.name}: на полу. Подойдите — поможете встать`, 2.4, 'bad');
  }
  call(m, k) { const C = CALL[m.id]; if (!C || m.sayT > 0) return; m.sayT = 6; this.say(C[k], m.p); }
  up(m) { const p = m.p; p.dead = false; p.rag = null; p.fall = 0; p.sink = 0; p.vis = true; p.act = null; p.duck = 0; p.y = FLOOR; p.dirty = true; m.hp = m.hp0 * MATE.back; m.st = m.back || 'follow'; m.t = 0; m.there = false; }
  update(dt, h) {
    this.t += dt; const g = this.g, I = g.inside; if (!this.list.length) return; const foes = g.foes.list;
    for (const m of this.list) {
      const p = m.p; m.t += dt; m.cool -= dt; m.sayT -= dt; m.look -= dt; m.x = p.x; m.z = p.z;
      if (m.st === 'down') { p.moving = false; p.fall = Math.min(1, (p.fall || 0) + dt * 3); if (h.foot && !h.down && Math.hypot(h.x - p.x, h.z - p.z) < MATE.helpR) { m.help += dt; if (m.help > MATE.help) { this.up(m); g.sound.play('heal', 0.7); continue; } } if (m.t > MATE.down) this.up(m); continue; }
      // цель: ближний злой, которого видно
      if (m.gun && m.look <= 0) { m.look = 0.22; let b = null, bd = MATE.see; for (const a of foes) { if (a.st === 'down' || !a.hostile || !a.p.vis) continue; const d = Math.hypot(a.p.x - p.x, a.p.z - p.z); if (d < bd && rayHit(p.x, p.z, a.p.x, a.p.z, true) >= 1) { bd = d; b = a; } } if (!b && m.tgt && !foes.some(a => a.hostile && a.st !== 'down')) this.call(m, 'ok'); if (b && !m.tgt) this.call(m, 'hi'); m.tgt = b; }
      const T = m.tgt && m.tgt.st !== 'down' ? m.tgt : null, dh = Math.hypot(h.x - p.x, h.z - p.z);
      if (m.st === 'work') {
        const q = m.at, d = Math.hypot(q.x - p.x, q.z - p.z); if (d > 0.4) { this.walk(m, q.x, q.z, MATE.run, dt); m.there = false; } else { p.moving = false; p.a = turn(p.a, q.a || 0, dt * 8); m.there = true; p.pose = 'crouch'; p.dirty = true; } continue;
      }
      p.pose = null;
      if (T && dh < 13) { this.fire(m, T, dt); continue; }
      if (p.act === 'aim') { p.act = null; p.gun = 0; p.wpn = null; }
      // за Рико: каждый — на своё место позади
      const a = h.a + Math.PI + [0.5, -0.5, 0.05][m.slot % 3], tx = h.x + Math.sin(a) * (1.7 + m.slot * 0.35), tz = h.z + Math.cos(a) * (1.7 + m.slot * 0.35), d = Math.hypot(tx - p.x, tz - p.z);
      if (dh > MATE.near + 0.5 && d > 0.8) this.walk(m, tx, tz, dh > MATE.far ? MATE.run + 0.7 : MATE.jog + (h.speed > 3 ? 1.5 : 0), dt); else { p.moving = false; if (dh < 6) p.a = turn(p.a, h.a, dt * 2); }
    }
    void I;
  }
  walk(m, tx, tz, v, dt) {
    const g = this.g, p = m.p, I = g.inside, q = I.cur ? I.next(m, p.x, p.z, tx, tz) : { x: tx, z: tz }, f = m._f || (m._f = { p, floorY: true, side: 1, det: 0, stuck: 0 }); if (q.bad && Math.hypot(tx - p.x, tz - p.z) > 9) { p.x = tx; p.z = tz; p.dirty = true; return; }
    if (g.foes.step(f, q.x - p.x, q.z - p.z, v, dt)) { m.stuck = (m.stuck || 0) + dt; if (m.stuck > 1.6) { m.stuck = 0; const c = I.cur && I.cell(p.x, p.z); if (c >= 0 && I.cur) { const N = I.cur.nav; p.x = N.x0 + (c % N.nx + 0.5) * N.s; p.z = N.z0 + (((c / N.nx) | 0) + 0.5) * N.s; } } } else m.stuck = 0; p.dirty = true;
  }
  fire(m, T, dt) {
    const g = this.g, p = m.p, dx = T.p.x - p.x, dz = T.p.z - p.z, d = Math.hypot(dx, dz) || 1; p.moving = false; p.act = 'aim'; p.gun = 1; p.wpn = m.gun; if (p.actT < 0.5) p.actT = 0.5; p.a = turn(p.a, Math.atan2(dx, dz), dt * 10); p.dirty = true; if (m.cool > 0) return;
    const C = m.D.cool || [0.6, 1.0]; m.burst = (m.burst || 0) + 1; m.cool = m.burst % 5 === 0 ? 0.9 + this.R() * 0.6 : C[0] + this.R() * (C[1] - C[0]); p.kick = 1; p.actT = 0; this.stats.shots++; const s = Math.sin(p.a), c = Math.cos(p.a), mx = p.x + s * 0.7, mz = p.z + c * 0.7, my = p.y + 1.3;
    g.sound.play(m.gun === 'rifle' ? 'rifle' : m.gun === 'smg' ? 'smg' : 'shot', 0.6 * g.vol(p.x, p.z, 60), g.pan(p.x, p.z)); g.fx.muzzle(mx, my, mz, s, c, 0.9, g.night); const hid = T.tac && T.tac.st === 'hide', hit = this.R() < (hid ? 0.12 : MATE.hit) * (d < 7 ? 1.3 : 1), o = hit ? 0 : 1.6;
    g.fx.tracer(mx, my, mz, T.p.x + (this.R() - 0.5) * o, T.p.y + 1.1, T.p.z + (this.R() - 0.5) * o, [1, 0.9, 0.6]); if (hit) { g.fx.bonk(T.p.x, T.p.y + 1.2, T.p.z); if (g.foes.hurt(T, m.D.dmg || 9, p.x, p.z, 'shot')) { this.stats.kills++; m.tgt = null; } } else g.fx.impact(T.p.x + (this.R() - 0.5) * 1.4, 0.8 + this.R(), T.p.z + (this.R() - 0.5) * 1.4, -dx / d, -dz / d, true);
  }
}
