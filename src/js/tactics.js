// Тактика стрелков (этап 25): банды, охрана и полиция не стоят в рост посреди улицы. Каждый ищет укрытие с дальней от героя стороны —
// машину, ящик, вазон, скамью, угол дома, — бежит туда, прячется, высовывается на очередь и прячется снова; время от времени меняет укрытие.
// Один из трёх обходит сбоку, пока остальные прижимают огнём; раненый отходит и прячется дольше; главарь зовёт своих; а если герой
// засел сам — в него летит бутылка или граната. Кто чем стреляет и с каким уроном — у хозяев (foes.js, police.js): здесь только «где быть и когда стрелять».
import { queryColliders, rayHit, pushOut, surface, boxAt } from './map.js';
import { turn } from './peds.js';
import { rng } from './geom.js';

export const TAC = {
  R: 13, stay: 5, gap: 0.52, minD: 5, run: 4.8, side: 2.3, duck: 0.5, // где искать укрытие, м (охранник зала — не дальше stay от места), на сколько от него стоять, не ближе к герою, скорости, присед
  hide: [1.3, 2.4], peek: [0.9, 1.5], supp: [1.5, 2.3], first: 0.45,  // сколько прячется и высовывается, с; supp — прижимает огнём, пока свой обходит
  look: [0.5, 0.9], moves: [3, 5],                                    // как часто ищет, если укрытия нет; через сколько выглядываний меняет место
  flank: [5.5, 8.5], flankR: 9.5, flankA: [1.0, 2.0],                 // обход: как часто, на сколько от героя, на сколько рад в сторону
  hurt: 0.38, call: 48,                                               // ранен: доля здоровья; на сколько метров слышно зов
  camp: 5.5, tossCd: [9, 14], tossD: [7, 21], group: 46, lost: 2.6    // герой сидит на месте — в него бросают; группа — кто ближе group к герою; сколько ждать, потеряв из виду
};
const LOW0 = { crate: 1, stall: 1, counter: 1, planter: 1 }, TALL0 = { b: 1, cont: 1, wall: 1, tower: 1, ship: 1, crane: 1 };
const LOW1 = { crate: 0.4, pot: 0.4, bench: 0.6, stall: 0.5, counter: 0.38, table: 0.6, bin: 0.32 }, TALL1 = { booth: 0.5, palm: 0.28, tree: 0.28, post: 0.5 };
const _cq = [], _q = { x: 0, z: 0 };
const lerp = (a, r) => a[0] + r * (a[1] - a[0]);
const GUARD_SAY = { cobra: 'g1', shark: 'g2' };

export class Tactics {
  constructor(game) { this.g = game; this.R = rng(2525); this.teams = new Map(); this.stats = { cover: 0, open: 0, picks: 0, flanks: 0, backs: 0, calls: 0, tosses: 0, hid: 0 }; this.units = []; this.all = []; /* кто шагал в этом кадре и кто — в прошлом */ this.campT = 0; this.cx = 0; this.cz = 0; this.time = 0; this.tossCd = 6; }
  // точки укрытий вокруг (cx, cz) в R метрах, за которыми человека не видно от героя (hx, hz)
  spots(cx, cz, R, hx, hz, out) {
    out.length = 0; queryColliders(cx, cz, R + 1, _cq); const g = this.g, G = TAC.gap;
    const add = (x, z, nx, nz, low, ref, px, pz) => { if (Math.hypot(x - cx, z - cz) <= R) out.push({ x, z, nx, nz, low, ref, px, pz, rx: ref ? ref.x : 0, rz: ref ? ref.z : 0 }); };
    // из точки (x, z) отойти от (ox, oz)… низкое укрытие: стоим за ним, встали — стреляем поверх
    for (const o of _cq) {
      if (o.dead || (o.y1 !== undefined && o.y1 < 0.8 && !LOW0[o.tag])) continue;
      if (o.t === 1) {
        const low = LOW1[o.tag] !== undefined, k = low ? LOW1[o.tag] : TALL1[o.tag]; if (k === undefined || o.r < k) continue;
        const dx = o.x - hx, dz = o.z - hz, l = Math.hypot(dx, dz); if (l < 1.5) continue; const nx = dx / l, nz = dz / l, x = o.x + nx * (o.r + G), z = o.z + nz * (o.r + G);
        if (low) add(x, z, nx, nz, true, o, x, z); else for (const s of [1, -1]) add(x, z, nx, nz, false, o, x - nz * s * (o.r + 0.5), z + nx * s * (o.r + 0.5));
      } else if (o.t === 0) {
        const low = !!LOW0[o.tag]; if (!low && !TALL0[o.tag]) continue; const mx = (o.x0 + o.x1) / 2, mz = (o.z0 + o.z1) / 2;
        if (low) { // за дальней стороной — напротив середины и у краёв
          const sx = Math.sign(mx - hx) || 1, sz = Math.sign(mz - hz) || 1, w = o.x1 - o.x0, d = o.z1 - o.z0, R0 = { x: mx, z: mz, dead: false, box: o };
          if (Math.abs(hz - mz) > d / 2) for (const k of w > 2.4 ? [-0.3, 0.3] : [0]) add(mx + w * k, sz > 0 ? o.z1 + G : o.z0 - G, 0, sz, true, R0, mx + w * k, sz > 0 ? o.z1 + G : o.z0 - G);
          if (Math.abs(hx - mx) > w / 2) for (const k of d > 2.4 ? [-0.3, 0.3] : [0]) add(sx > 0 ? o.x1 + G : o.x0 - G, mz + d * k, sx, 0, true, R0, sx > 0 ? o.x1 + G : o.x0 - G, mz + d * k);
        } else for (const sx of [-1, 1]) for (const sz of [-1, 1]) { // углы: по каждой из двух стен у угла; высовывается за угол
          const qx = sx > 0 ? o.x1 : o.x0, qz = sz > 0 ? o.z1 : o.z0; if (Math.hypot(qx - cx, qz - cz) > R) continue;
          add(qx - sx * 0.6, qz + sz * G, 0, sz, false, null, qx + sx * 0.5, qz + sz * G); add(qx + sx * G, qz - sz * 0.6, sx, 0, false, null, qx + sx * G, qz + sz * 0.5);
        }
      }
    }
    for (const o of _cq) if (o.t === 2 && o.tag === 'b' && !o.dead) { // дом под углом (этап 27): у каждого конца стены — место за углом
      const ex = o.x1 - o.x0, ez = o.z1 - o.z0, l = Math.hypot(ex, ez); if (l < 3) continue; const ux = ex / l, uz = ez / l; let nx = uz, nz = -ux; if (boxAt((o.x0 + o.x1) / 2 + nx * 0.4, (o.z0 + o.z1) / 2 + nz * 0.4)) { nx = -nx; nz = -nz; }
      for (const s of [0, 1]) { const qx = s ? o.x1 : o.x0, qz = s ? o.z1 : o.z0, k = s ? 1 : -1; if (Math.hypot(qx - cx, qz - cz) > R) continue; add(qx - ux * k * 0.6 + nx * G, qz - uz * k * 0.6 + nz * G, nx, nz, false, null, qx + ux * k * 0.5 + nx * G, qz + uz * k * 0.5 + nz * G); } }
    const car = (c) => { // машина: длинная сторона напротив героя — три места, торцы — по одному
      if (Math.abs(c.x - cx) > R + 3 || Math.abs(c.z - cz) > R + 3) return; const ux = Math.sin(c.a), uz = Math.cos(c.a), hl = (c.len || 4.4) / 2, hw = (c.wid || 1.8) / 2, dx = c.x - hx, dz = c.z - hz;
      const sd = dx * uz - dz * ux, fd = dx * ux + dz * uz;
      if (Math.abs(sd) > hw) { const s = Math.sign(sd); for (const k of [-0.62, 0, 0.62]) { const x = c.x + ux * hl * k + uz * s * (hw + G), z = c.z + uz * hl * k - ux * s * (hw + G); add(x, z, uz * s, -ux * s, true, c, x, z); } }
      if (Math.abs(fd) > hl) { const s = Math.sign(fd), x = c.x + ux * s * (hl + G), z = c.z + uz * s * (hl + G); add(x, z, ux * s, uz * s, true, c, x, z); }
    };
    for (const c of g.traffic.cars) if ((c.v || 0) < 0.6) car(c);
    for (const c of g.vehicles.list) if (c !== g.hero.car && !c.gone && !(c.burn > 0) && Math.abs(c.vf || 0) < 0.6) car(c);
    return out;
  }
  // годится ли точка: на суше, не в чужом кузове, не занята, видно ли оттуда героя, когда высунется
  ok(s, u, hx, hz) {
    if (surface(s.x, s.z) === 'water') return false; _q.x = s.x; _q.z = s.z; pushOut(_q, 0.3); if (Math.hypot(_q.x - s.x, _q.z - s.z) > 0.16) return false;
    if (this.g.carAt(s.x, s.z, 0.2)) return false;
    for (const v of this.all) if (v !== u && v.st !== 'down' && v.tac && v.tac.cv && Math.hypot(v.tac.cv.x - s.x, v.tac.cv.z - s.z) < 0.95) return false;
    if (s.low) return rayHit(s.x, s.z, hx, hz, true) >= 1;
    if (rayHit(s.x, s.z, hx, hz, true) >= 1) return false; // стена должна закрывать
    _q.x = s.px; _q.z = s.pz; pushOut(_q, 0.3); return Math.hypot(_q.x - s.px, _q.z - s.pz) < 0.16 && rayHit(s.px, s.pz, hx, hz, true) >= 1;
  }
  // лучшее укрытие для u; o: { cx, cz, R — где искать, want — какое расстояние до героя лучше, min, max, not — кроме этого }
  pick(u, h, o) {
    const L = this.spots(o.cx, o.cz, o.R, h.x, h.z, this._sp || (this._sp = [])), p = u.p; let best = null, bs = 1e9; this.stats.picks++;
    for (const s of L) {
      const dh = Math.hypot(s.x - h.x, s.z - h.z); if (dh < o.min || dh > o.max) continue; if (o.not && Math.hypot(s.x - o.not.x, s.z - o.not.z) < 1.6) continue;
      const dp = Math.hypot(s.x - p.x, s.z - p.z); s.s = dp * (o.far || 1) + Math.abs(dh - o.want) * 0.45 + this.R() * 1.4 + (s.low ? 0 : 0.8);
      const wx = s.x - p.x, wz = s.z - p.z, t = Math.max(0, Math.min(1, ((h.x - p.x) * wx + (h.z - p.z) * wz) / (wx * wx + wz * wz || 1))); if (t > 0 && t < 1 && Math.hypot(p.x + wx * t - h.x, p.z + wz * t - h.z) < 4) s.s += 9; // мимо героя не бегают
    }
    L.sort((a, b) => (a.s || 1e9) - (b.s || 1e9)); let n = 0;
    for (const s of L) { if (s.s === undefined || s.s >= bs) continue; if (++n > 14) break; if (!this.ok(s, u, h.x, h.z)) continue; let c = s.s; if (rayHit(p.x, p.z, s.x, s.z, true, 0.15) < 1) c += 7; if (c < bs) { bs = c; best = s; } }
    return best;
  }
  // укрытие ещё закрывает: машина не уехала, ящик цел, герой — с той стороны
  holds(cv, h) {
    if (cv.ref) { if (cv.ref.dead || cv.ref.gone || (cv.ref.box && cv.ref.box.dead) || Math.hypot(cv.ref.x - cv.rx, cv.ref.z - cv.rz) > 0.5 || cv.ref.burn > 0) return false; }
    if (this.g.nades && (this.g.nades.hot(cv.x, cv.z, 0.4) || this.g.nades.list.some(n => n.kind === 'grenade' && n.own === null && n.t > 0.35 && Math.hypot(n.x - cv.x, n.z - cv.z) < 4))) return false; // граната или огонь рядом — бежит
    const dx = h.x - cv.x, dz = h.z - cv.z, l = Math.hypot(dx, dz) || 1; if (cv.low) return (dx * cv.nx + dz * cv.nz) / l < -0.12;
    return rayHit(cv.x, cv.z, h.x, h.z, true) < 1;
  }
  leave(u) { const T = u.tac; if (!T) return; T.cv = null; T.st = ''; T.role = ''; u.p.duck = 0; T.look = 0.2; }
  drop(u) { if (!u.tac) return; this.leave(u); u.tac = null; }
  // шаг стрелка. E: { d — до героя, los, range, wpn, canMove, home, R — где искать, step(dx, dz, v), go(x, z, v), fire() }.
  // true — тактика ведёт его сама; false — пусть действует по-старому (стреляет стоя, бежит за героем)
  step(u, h, dt, E) {
    const p = u.p, T = u.tac || (u.tac = { st: '', t: 0, len: 0, cv: null, look: this.R() * 0.4, chk: 0, fail: 0, n: 0, max: 3, role: '', lost: 0, duck: 0, supp: 0, bad: 0 }), R = this.R, S = this.stats, st0 = T.st;
    this.units.push(u); T.t += dt; T.supp = Math.max(0, T.supp - dt); T.bad = Math.max(0, T.bad - dt);
    if (E.los) T.lost = 0; else T.lost += dt;
    const fast = !h.foot && h.speed > 5, eng = E.d < E.range * 1.4 && (T.lost < 1 || !!T.cv); let res = true;
    if (fast || E.d < 2.6 || (T.lost > TAC.lost && T.st !== 'run')) { if (T.cv) { this.leave(u); T.look = fast ? 1.5 : 0.8; } if (eng) S.open += dt; return this.ease(u, 0, dt), false; }
    // проверка укрытия
    if (T.cv && !T.cv.open && (T.chk -= dt) <= 0) { T.chk = 0.25; if (!this.holds(T.cv, h)) { const role = T.role; this.leave(u); T.look = 0; T.role = role === 'back' ? 'back' : ''; } }
    if (!T.cv) {
      if ((T.look -= dt) <= 0) {
        T.look = lerp(TAC.look, R()); const back = T.role === 'back', hm = E.home;
        const cv = this.pick(u, h, { cx: hm ? hm.x : p.x, cz: hm ? hm.z : p.z, R: E.R || TAC.R + Math.min(3, T.fail) * 4, want: back ? Math.min(E.range * 1.25, E.d + 7) : Math.min(E.range * 0.72, Math.max(8, E.d * 0.9)), min: back ? E.d + 1 : TAC.minD, max: back ? 60 : E.range * 0.97, far: back ? 0.6 : 1 });
        T.fail = cv ? 0 : T.fail + 1; /* рядом нечего — смотрит дальше */ if (cv && !back && E.los && E.d < 10 && !T.stood && Math.hypot(cv.x - p.x, cv.z - p.z) > 7) { T.stood = true; T.look = 1.8 + R() * 1.2; /* герой в двух шагах, а укрытие далеко — сперва отстреливается стоя (этап 26) */ } else if (cv) { T.cv = cv; T.st = 'run'; T.t = 0; T.n = 0; T.max = Math.round(lerp(TAC.moves, R())); }
      }
      if (!T.cv) { if (eng) S.open += dt; this.ease(u, 0, dt); return false; }
    }
    const cv = T.cv, dcv = Math.hypot(cv.x - p.x, cv.z - p.z), dx = h.x - p.x, dz = h.z - p.z, face = Math.atan2(dx, dz); let duck = 0; p.wpn = E.wpn;
    if (T.st === 'run') {
      if (p.act === 'aim') { p.act = null; p.gun = 0; }
      if (dcv < 0.4) { T.st = cv.open ? 'peek' : 'hide'; T.t = 0; T.len = cv.open ? 3 : TAC.first + R() * 0.6; if (T.role === 'flank') T.role = 'side'; }
      else { E.go(cv.x, cv.z, TAC.run); if (E.los && u.cool <= -0.8 && E.d < 16 && Math.abs(Math.atan2(Math.sin(face - p.a), Math.cos(face - p.a))) < 0.9) E.fire(face); /* герой впереди — огрызается на бегу (этап 26) */ if (T.t > 6.5 || (T.t > 1.2 && u.stuck > 0.24 && R() < dt * 2)) { this.leave(u); T.look = 0.3; } }
    } else if (T.st === 'hide') {
      p.act = p.act === 'aim' ? null : p.act; p.gun = 0; this.settle(u, cv.x, cv.z, dt); p.a = turn(p.a, face, dt * 8); duck = cv.low ? TAC.duck : 0.12;
      if (T.supp > 0 && T.len < 3.4) T.len += dt * 0.8; // свистят пули — не высовывается
      if (T.t > T.len) { T.st = 'peek'; T.t = 0; T.len = lerp(this.flanking(u) ? TAC.supp : TAC.peek, R()) * (T.role === 'back' ? 0.75 : 1); }
    } else { // высунулся: над низким — встал, из-за угла — шаг в сторону
      if (cv.low || cv.open) this.settle(u, cv.x, cv.z, dt); else if (Math.hypot(cv.px - p.x, cv.pz - p.z) > 0.12) { E.step(cv.px - p.x, cv.pz - p.z, TAC.side); p.moving = true; } else p.moving = false;
      p.a = turn(p.a, face, dt * 12); p.act = 'aim'; p.gun = 1; if (p.actT < 0.5) p.actT = 0.5; duck = cv.low ? 0.04 : 0;
      if (E.los && u.cool <= 0 && T.t > 0.32 && T.duck < 0.16 && E.d < E.range * 1.06) E.fire(face);
      if (T.t > T.len) { T.n++; T.t = 0;
        if (cv.open) { this.leave(u); T.look = 0; }
        else if (T.n >= T.max && T.role !== 'back' && !E.home) { // перебежка в другое укрытие, поближе
          const c2 = this.pick(u, h, { cx: p.x, cz: p.z, R: TAC.R, want: Math.max(7, E.d * 0.7), min: TAC.minD, max: E.range * 0.95, not: cv }); T.n = 0; if (c2) { T.cv = c2; T.st = 'run'; T.role = ''; } else { T.st = 'hide'; T.len = lerp(TAC.hide, R()); } }
        else { T.st = 'hide'; T.len = lerp(TAC.hide, R()) * (T.role === 'back' ? 1.5 : 1) * (T.role === 'side' ? 0.7 : 1); } }
    }
    this.ease(u, duck, dt); if (eng) { if (T.st !== 'run' && !cv.open) S.cover += dt; else S.open += dt; if (T.st === 'hide') S.hid += dt; } void st0; return res;
  }
  ease(u, duck, dt) { const T = u.tac; T.duck += (duck - T.duck) * (1 - Math.exp(-dt * 9)); if (T.duck < 0.004 && !duck) T.duck = 0; u.p.duck = T.duck; }
  settle(u, x, z, dt) { const p = u.p, k = 1 - Math.exp(-dt * 7), dx = x - p.x, dz = z - p.z; p.moving = Math.hypot(dx, dz) > 0.16; if (p.moving) p.speed = 1.6; p.x += dx * k; p.z += dz * k; }
  flanking(u) { const G = this.teams.get(u.team || 'cops'); return !!G && G.on > this.time; }
  // пуля героя прошла рядом — прижать к укрытию
  whizz(ox, oz, dx, dz, t) { for (const u of this.all) { const rx = u.p.x - ox, rz = u.p.z - oz, k = rx * dx + rz * dz; if (k > 0 && k < t + 4 && Math.abs(rx * dz - rz * dx) < 1.3 && u.tac) u.tac.supp = 0.7; } }
  // раз в кадр, до стрелков: кто с кем заодно, обход, отход раненого, зов, бросок
  update(dt, h) {
    const g = this.g, R = this.R; this.time += dt; const U = this.all = this.units; this.units = [];
    // герой засел: ближе трёх метров к одной точке
    if (Math.hypot(h.x - this.cx, h.z - this.cz) > 3 || !h.foot) { this.cx = h.x; this.cz = h.z; this.campT = 0; } else this.campT += dt; this.tossCd -= dt;
    const by = new Map(); for (const u of U) { if (u.st === 'down' || !u.tac) continue; const k = u.team || 'cops'; if (!by.has(k)) by.set(k, []); by.get(k).push(u); }
    for (const [team, L] of by) {
      let G = this.teams.get(team); if (!G) this.teams.set(team, G = { t: lerp(TAC.flank, R()) * 0.7, on: 0, called: 0, saw: 0 }); if (this.time - G.saw > 20) { G.called = 0; G.t = lerp(TAC.flank, R()) * 0.6; } G.saw = this.time;
      const say = GUARD_SAY[team], shout = (w, u) => { if (say) g.say(say + '_' + w, u.p.x, u.p.z, 1); else if (g.copSay) g.copSay(w, u); };
      // раненый отходит
      for (const u of L) { const hp0 = u.hp0 || 55; if (!u.backed && u.hp < hp0 * TAC.hurt && !u.stay) { u.backed = true; const T = u.tac; T.role = 'back'; T.cv = null; T.st = ''; T.look = 0; this.stats.backs++; if (R() < 0.75) shout('hurt', u); } }
      // зовёт своих: один раз за бой, когда в группе потери или бой только начался
      if (!G.called && L.length && this.time - (G.t0 || (G.t0 = this.time)) > 1.5) { G.called = this.time; this.stats.calls++; if (g.gangs && L[0].gang) { let n = 0; for (const a of L[0].gang.members) if (a.st !== 'down' && !a.hostile && Math.hypot(a.p.x - L[0].p.x, a.p.z - L[0].p.z) < TAC.call) { a.hostile = true; n++; } if (n) shout('call', L[0]); } }
      // обход: двое и больше держат, один бежит сбоку
      if (L.length >= 3 && h.foot && (G.t -= dt) <= 0) {
        G.t = lerp(TAC.flank, R()); let mx = 0, mz = 0; for (const u of L) { mx += u.p.x; mz += u.p.z; } mx = mx / L.length - h.x; mz = mz / L.length - h.z; const a0 = Math.atan2(mx, mz);
        const C = L.filter(u => !u.stay && u.tac.role !== 'back' && u.tac.role !== 'flank' && Math.hypot(u.p.x - h.x, u.p.z - h.z) < 26); if (C.length) { const u = C[Math.floor(R() * C.length)], side = Math.sin(Math.atan2(u.p.x - h.x, u.p.z - h.z) - a0) >= 0 ? 1 : -1;
          for (const s of [side, -side]) { const a = a0 + s * lerp(TAC.flankA, R()), fx = h.x + Math.sin(a) * TAC.flankR, fz = h.z + Math.cos(a) * TAC.flankR; if (surface(fx, fz) === 'water') continue;
            const cv = this.pick(u, h, { cx: fx, cz: fz, R: 8, want: TAC.flankR, min: TAC.minD, max: 15, far: 0.25 }) || (rayHit(fx, fz, h.x, h.z, true) >= 1 && this.free(fx, fz) ? { x: fx, z: fz, nx: 0, nz: 0, low: true, ref: null, px: fx, pz: fz, open: true } : null);
            if (!cv) continue; const T = u.tac; T.cv = cv; T.st = 'run'; T.t = 0; T.role = 'flank'; G.on = this.time + 4.5; this.stats.flanks++; shout('flank', u); break; } }
      }
      // герой засел в одном месте — бутылка от банды, граната от спецназа
      if (this.campT > TAC.camp && this.tossCd <= 0 && h.foot && !h.down) { const u = L.find(q => (q.gang || q.swat) && !q.stay && q.tac.st !== 'run' && (() => { const d = Math.hypot(q.p.x - h.x, q.p.z - h.z); return d > TAC.tossD[0] && d < TAC.tossD[1]; })()); if (u) { this.tossCd = lerp(TAC.tossCd, R()); this.stats.tosses++; g.foeToss(u, u.swat ? 'grenade' : 'molotov', h.x + (R() - 0.5) * 2.2, h.z + (R() - 0.5) * 2.2); if (!u.swat) shout('fire', u); } }
    }
  }
  free(x, z) { _q.x = x; _q.z = z; pushOut(_q, 0.35); return Math.hypot(_q.x - x, _q.z - z) < 0.05 && !this.g.carAt(x, z, 0.3); }
}
