// Погоня на колёсах (этап 26). Патрульные машины потока едут по рельсам дорог; рядом с машиной героя они «сходят с рельсов»: становятся
// настоящими машинами с физикой, и за рулём — этот водитель. Роли: один бьёт в заднее крыло (приём полиции: машину героя разворачивает),
// двое прижимают с боков, один обгоняет и тормозит перед носом, встречный ставит машину поперёк дороги. Герой встал или вышел —
// полицейские выскакивают; уехал — садятся и догоняют. Отстали — снова в поток.
import { rayHit, surfaceR, nearestEdge, curbPoi, routeTo, surface } from './map.js';
import { lightBar, flashBar } from './traffic.js';

export const PURS = {
  near: [0, 0, 1, 2, 3, 4],     // сколько машин с физикой рядом с героем на каждом числе звёзд
  take: 52, lose: 105, lost: 7, // ближе take — сходит с рельсов; дальше lose или lost секунд без толку — назад в поток
  pit: [0, 6, 6, 4.8, 3.6, 2.8], side: 2.45, front: 8.5, // приём в крыло: пауза между ударами, с; прижим сбоку и впереди, м
  stop: 13, still: 1.3          // пеший герой: встаёт в stop метрах; машина героя стоит still секунд — выходят
};
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const OUT = { thr: 0, steer: 0, hand: false, abs: null };

export class Pursuit {
  constructor(game) { this.g = game; this.units = []; this.roleT = 0; this.t = 0; this.stats = { taken: 0, pits: 0, boxes: 0, heads: 0, outs: 0, back: 0 }; this.off = false; }
  count() { return this.units.length; }
  // рация погони: не чаще раза в девять секунд
  say(kind) { if ((this.sayT || 0) > this.t) return; this.sayT = this.t + 9; this.g.radio(kind); }
  // машина потока c → настоящая с водителем-полицейским
  take(c) {
    const g = this.g, swat = !!c.swat, car = g.vehicles.adopt(c, g.traffic); car.keep = 1e9; car.copCar = true; car.lights = true; if (car.setLive) car.setLive(true, false);
    const bar = lightBar(car.S && car.S.roof ? car.S.roof + 0.2 : 1.62); bar.visible = true; car.group.add(bar); car.bar = bar;
    const u = { car, swat, t: 0, role: '', side: 1, stuck: 0, rev: 0, revS: 1, lost: 0, path: null, pathT: 0, hitT: 0, out: [], halt: 0, dead: 0, riders: [] };
    if (g.people.addRider) for (let i = 0; i < 2; i++) u.riders.push(g.people.addRider(car, i, { seed: 3001 + this.stats.taken * 17 + i, cop: true }));
    car.ai = (dt) => this.drive(u, dt); this.units.push(u); this.stats.taken++; return u;
  }
  riders(u, on) { for (const r of u.riders) r.on = on; }
  // отпустить машину: 'rail' — назад в поток, иначе остаётся стоять пустой
  drop(u, how = '') {
    const g = this.g, i = this.units.indexOf(u); if (i >= 0) this.units.splice(i, 1); const car = u.car; car.ai = null; for (const r of u.riders) g.people.removeRider(r); u.riders = [];
    if (car.bar) car.bar.visible = false; if (how !== 'rail' || car.gone) { car.keep = g.vehicles.time + 40; return; }
    const ne = nearestEdge(car.x, car.z, car.el || 0), T = g.traffic; if (car === g.hero.car) return; const x = car.x, z = car.z; g.vehicles.remove(car); void x; void z;
    if (ne && g.police.stars > 0) { const e = ne.e, fwd = (ne.tx || 0) * Math.sin(car.a) + (ne.tz || 0) * Math.cos(car.a) >= 0, from = fwd ? e.a : e.b, s = clamp((fwd ? ne.t : 1 - ne.t) * e.len, 8, Math.max(9, e.len - 12)); if (!T.cars.some(c => c.e === e && Math.abs(c.s - s) < 8)) { const c = T.spawnCar(u.swat ? T.swatProto() : T.copProto, true, e, from, s, 0); c.extra = true; if (u.swat) c.swat = true; if (T.people && c.seats) c.riders = [T.people.addRider(c, 0, { seed: 77, cop: true })]; T.setHot(c, true); this.stats.back++; } }
  }
  clear() { for (const u of [...this.units]) this.drop(u); }
  // машина полиции car ударила машину героя: приём в крыло — если сзади-сбоку
  hitHero(car, v) { const u = this.units.find(q => q.car === car), hc = this.g.hero.car; if (!u || !hc || v < 0.7 || u.hitT > 0) return; const dx = car.x - hc.x, dz = car.z - hc.z, al = dx * Math.sin(hc.a) + dz * Math.cos(hc.a), la = Math.abs(dx * Math.cos(hc.a) - dz * Math.sin(hc.a)); u.hitT = PURS.pit[this.g.police.stars] || 4; u.pit = 0; this.stats.hits = (this.stats.hits || 0) + 1; if (al < 0 && la > 0.7) { this.stats.pits++; this.say('pit'); } }
  update(dt, h) {
    const g = this.g, P = g.police, st = P.stars, hc = h.mode === 'car' ? h.car : null; this.t += dt; this.dt = dt;
    if (this.off || st === 0 || h.down) { for (const u of [...this.units]) if (Math.hypot(u.car.x - h.x, u.car.z - h.z) > 60 || st === 0) this.drop(u); else { u.halt = 1; } if (st === 0 || this.off) return; }
    // сойти с рельсов: рядом, видит героя, герой едет
    if (hc && !h.down && this.units.length < PURS.near[st] && (this.takeT = (this.takeT || 0) - dt) <= 0) {
      this.takeT = 0.35; let best = null, bd = PURS.take;
      for (const c of g.traffic.cars) { if (!c.cop || !c.hot || c.halt || c.out > 0 || c.st !== 'edge' || Math.abs((c.y || 0) - (hc.el || 0)) > 2.5) continue; const d = Math.hypot(c.x - h.x, c.z - h.z); if (d < bd && d > 6 && rayHit(c.x, c.z, h.x, h.z, true) >= 1) { bd = d; best = c; } }
      if (best) this.take(best);
    }
    // роли: ближний сзади — в крыло, дальше — бока и нос; кто впереди навстречу — поперёк
    if (hc && (this.roleT -= dt) <= 0) {
      this.roleT = 0.6; const v = Math.max(0.1, hc.speed), fx = hc.speed > 3 ? hc.vx / v : Math.sin(hc.a), fz = hc.speed > 3 ? hc.vz / v : Math.cos(hc.a), free = ['pit', 'left', 'right', 'front'].slice(0, Math.max(1, st >= 4 ? 4 : st >= 3 ? 3 : 1));
      const L = this.units.filter(u => !u.halt && !u.out.length); for (const u of this.units) if (u.halt || u.out.length) u.role = ''; for (const u of L) { const dx = u.car.x - hc.x, dz = u.car.z - hc.z; u.al = dx * fx + dz * fz; u.la = dx * fz - dz * fx; u.d = Math.hypot(dx, dz); }
      L.sort((a, b) => a.d - b.d);
      for (const u of L) { if (u.al > 16 && u.role !== 'front' && Math.cos(u.car.a - Math.atan2(fx, fz)) < 0.3) { if (u.role !== 'head') { u.role = 'head'; this.stats.heads++; this.say('head'); } continue; } if (u.role === 'head' && u.al > 4) continue; u.role = ''; }
      const take = (role, score) => { let b = null, bs = 1e9; for (const u of L) if (!u.role) { const s = score(u); if (s < bs) { bs = s; b = u; } } if (b) { b.role = role; b.side = b.la >= 0 ? 1 : -1; } };
      if (free.includes('front')) take('front', u => -u.al + Math.abs(u.la)); if (free.includes('pit')) take('pit', u => u.d);
      if (free.includes('left')) take('left', u => Math.abs(u.la - 2.5) + Math.abs(u.al)); if (free.includes('right')) take('right', u => Math.abs(u.la + 2.5) + Math.abs(u.al)); for (const u of L) if (!u.role) u.role = 'pit2';
      const box = L.filter(u => (u.role === 'left' || u.role === 'right' || u.role === 'front') && u.d < 9).length; if (box >= 2 && !this.boxed) { this.boxed = true; this.stats.boxes++; if (hc.speed < 5) g.sound.play('cop_box', 0.8); else this.say('box'); } else if (box < 2) this.boxed = false;
    }
    for (const u of [...this.units]) {
      const c = u.car; u.t += dt; u.hitT -= dt; if (c.gone || c.dead || c.sunk || c === h.car) { if (c === h.car && c.bar) c.bar.visible = false; this.drop(u); continue; }
      if (c.burn > 0 && !u.out.length) { this.exit(u); if (!u.out.length) this.drop(u); continue; } // горит — выпрыгивают
      if (c.bar && c.bar.visible) flashBar(c.bar, this.t + c.uid * 0.17);
      const d = Math.hypot(c.x - h.x, c.z - h.z), los = d < 90 && rayHit(c.x, c.z, h.x, h.z, true) >= 1; u.d = d; u.los = los; u.lost = los && d < 60 ? 0 : u.lost + dt;
      // полицейские вышли: ждём, пока вернутся (или погибнут)
      if (u.out.length) { u.halt = 1; const alive = u.out.filter(a => a.st !== 'down'); const near = alive.filter(a => P.cops.includes(a)); if (!alive.length) { this.drop(u); continue; }
        if (hc && hc.speed > 5 && d > 16) { for (const a of near) P.dismiss(a); u.out = []; u.halt = 0; c.out = 0; this.riders(u, true); u.lost = 0; } // герой уехал — прыгают за руль
        else if (!near.length && !hc) { u.out = []; u.halt = 0; this.riders(u, true); } continue; }
      if (h.down) continue;
      u.still = hc ? (hc.speed < 2 ? (u.still || 0) + dt : 0) : 9; u.halt = 0;
      if (h.foot && h.mode !== 'boat' && d < PURS.stop + 3) u.halt = 1;
      if (d < PURS.stop + 3 && c.speed < 2.6 && u.still > PURS.still && !(P.off)) { this.exit(u); continue; }
      if (d > PURS.lose || u.lost > PURS.lost) { if (d > 45 || u.lost > PURS.lost * 2) this.drop(u, 'rail'); }
    }
  }
  // выскакивают из машины
  exit(u) {
    const g = this.g, c = u.car, fx = Math.sin(c.a), fz = Math.cos(c.a); u.out = []; for (const s of [1, -1]) { const x = c.x + fz * s * (c.wid / 2 + 0.7), z = c.z - fx * s * (c.wid / 2 + 0.7); if (surface(x, z) === 'water') continue; const ag = g.police.addCop(x, z, c.a, { car: c, swat: u.swat }); if (ag) u.out.push(ag); if (g.police.stars < 3 && u.out.length) break; }
    c.out = u.out.length; u.halt = 1; if (u.out.length) { this.riders(u, false); this.stats.outs++; } else u.halt = 0;
  }
  // куда смотреть за рулём: дорога к герою, если его не видно
  route(u, h) {
    const c = u.car; if ((u.pathT -= this.dt) <= 0 || !u.path) { u.pathT = 0.8; const r = routeTo(c.x, c.z, Math.sin(c.a), Math.cos(c.a), curbPoi(h.x, h.z, 0, 1, 0, '', null, h.car ? h.car.el || 0 : h.p ? h.p.y : undefined), c.el || 0); u.path = r ? r.pts : null; u.pi = 0; }
    const P = u.path; if (!P || P.length < 2) return null; const look = 5.5 + c.speed * 0.5;
    // самая близкая точка пути — на отрезке, а от неё — на look метров вперёд по ломаной
    let bs = 0, bd = 1e9, bi = 0; for (let k = 0; k < P.length - 1; k++) { const [x0, z0] = P[k], [x1, z1] = P[k + 1], ux = x1 - x0, uz = z1 - z0, L2 = ux * ux + uz * uz || 1e-6, t = clamp(((c.x - x0) * ux + (c.z - z0) * uz) / L2, 0, 1), dd = Math.hypot(x0 + ux * t - c.x, z0 + uz * t - c.z) + k * 0.02; if (dd < bd) { bd = dd; bi = k; bs = t * Math.sqrt(L2); } if (k > 12 && bd < 3) break; }
    const at = (len) => { let k = bi, r = bs + len; for (; k < P.length - 2; k++) { const l = Math.hypot(P[k + 1][0] - P[k][0], P[k + 1][1] - P[k][1]); if (r <= l) break; r -= l; } const l = Math.hypot(P[k + 1][0] - P[k][0], P[k + 1][1] - P[k][1]) || 1e-6, t = Math.min(1, r / l); return [P[k][0] + (P[k + 1][0] - P[k][0]) * t, P[k][1] + (P[k + 1][1] - P[k][1]) * t]; };
    let q = at(look); const ne = nearestEdge(c.x, c.z, c.el || 0), out = ne ? ne.d - (ne.e.hw || 4) + 0.6 : 0; // съехал на тротуар — сперва на дорогу: там деревья и вазоны
    if (out > 0 && !c.deck && ne) { const dx = q[0] - c.x, dz = q[1] - c.z, k = dx * ne.tx + dz * ne.tz >= 0 ? 1 : -1; q = [ne.px + ne.tx * k * (3.5 + c.speed * 0.3), ne.pz + ne.tz * k * (3.5 + c.speed * 0.3)]; }
    const f = at(look + 9), turn = Math.max(Math.abs(wrap(Math.atan2(q[0] - c.x, q[1] - c.z) - c.a)), Math.abs(wrap(Math.atan2(f[0] - q[0], f[1] - q[1]) - c.a)) * 0.8); // крутой поворот впереди — сбросить
    return { x: q[0], z: q[1], turn };
  }
  // водитель: руль, газ, ручник
  drive(u, dt) {
    const g = this.g, c = u.car, h = g.hero, hc = h.mode === 'car' ? h.car : h.mode === 'boat' ? h.boat : null; OUT.thr = 0; OUT.steer = 0; OUT.hand = false;
    if (u.halt || c.burn > 0) { const vf = c.vf || 0; OUT.thr = vf > 0.6 ? -1 : 0; OUT.hand = Math.abs(vf) < 4; return OUT; }
    if (u.rev > 0) { u.rev -= dt; OUT.thr = -1; OUT.steer = u.revS; return OUT; }
    const v = c.speed, dx = h.x - c.x, dz = h.z - c.z, d = Math.hypot(dx, dz); let tx = h.x, tz = h.z, vT = 14, hand = false;
    if (hc && !h.foot && u.los && d < 42) {
      const hv = hc.speed, fx = hv > 3 ? hc.vx / hv : Math.sin(hc.a), fz = hv > 3 ? hc.vz / hv : Math.cos(hc.a), lx = fz, lz = -fx, al = -(dx * fx + dz * fz), la = -(dx * lx + dz * lz), s = la >= 0 ? 1 : -1, hx = Math.sin(hc.a), hz = Math.cos(hc.a), L = hc.len || 4.4; // al — я впереди героя, la — левее него
      const lead = clamp(d / Math.max(8, v + 4), 0.12, 0.9); let ox = 0, oz = 0;
      if (u.role === 'head') { // встречный: на линию героя, у него перед носом — поперёк
        if (d > 24) { ox = fx * 9; oz = fz * 9; vT = 15; } else { ox = fx * 7 + lx * 3 * u.side; oz = fz * 7 + lz * 3 * u.side; vT = 5; hand = v > 5; if (v < 2 && d < 14) { u.halt = 1; return this.drive(u, dt); } }
      } else if (u.role === 'front' && al > -2) { const gap = al - PURS.front; ox = fx * (al + 10); oz = fz * (al + 10); vT = Math.max(0, hv - 3.2 + clamp(-gap, -3, 7) * 0.9); if (Math.abs(la) > 1.2 && al < 5) { ox += lx * la; oz += lz * la; vT = hv + 7; } }
      else if (u.role === 'front') { ox = fx * 10 + lx * 3.1 * s; oz = fz * 10 + lz * 3.1 * s; vT = hv + 9; }
      else if ((u.role === 'left' || u.role === 'right') && hv > 2) { const q = u.role === 'left' ? 1 : -1, near = al > -5; ox = fx * (near ? 6 : 1) + lx * q * (near ? PURS.side - 0.55 : 3.2); oz = fz * (near ? 6 : 1) + lz * q * (near ? PURS.side - 0.55 : 3.2); vT = hv + clamp((0.6 - al) * 1.1, -7, 8); }
      else { // в заднее крыло: сбоку-сзади, потом резко в него
        if (al > 1.5 && hv > 5) { vT = Math.max(4, hv - 4); ox = fx * 14 + lx * 3 * s; oz = fz * 14 + lz * 3 * s; }
        else if (u.hitT > 0) { ox = -fx * 5 + lx * 2.4 * s; oz = -fz * 5 + lz * 2.4 * s; vT = hv + 1; }
        else if (al > -L * 0.95 && al < -L * 0.12 && Math.abs(la) < 3.1 && Math.abs(la) > 0.9 && hv > 6) { const q = -s; OUT.steer = q > 0 ? -1 : 1; OUT.thr = 1; if (!u.pit) { u.pit = 0.55; } u.pit -= dt; if (u.pit <= 0) { u.pit = 0; u.hitT = PURS.pit[this.g.police.stars] || 4; } return OUT; }
        else { ox = -hx * L * 0.3 + lx * 1.95 * s; oz = -hz * L * 0.3 + lz * 1.95 * s; vT = hv + clamp(d * 0.55, 2.5, 11); }
      }
      tx = h.x + ox + (hc.vx || 0) * lead; tz = h.z + oz + (hc.vz || 0) * lead;
    } else { const q = d > 20 || !u.los ? this.route(u, h) : null; if (q) { tx = q.x; tz = q.z; vT = Math.max(21, hc ? hc.speed + 4 : 0) - Math.min(13, q.turn * 16); } else vT = 12; if (h.foot) vT = Math.min(vT, 3 + Math.max(0, d - PURS.stop) * 0.6); }
    vT = Math.min(vT, c.P.vmax * 1.12);
    // объезд стен, воды и чужих машин: веер лучей, ближайший свободный к нужному курсу
    let want = Math.atan2(tx - c.x, tz - c.z); const L = 5 + v * 0.62, free = (a) => { const sx = Math.sin(a), cz = Math.cos(a), x1 = c.x + sx * L, z1 = c.z + cz * L; let t = rayHit(c.x, c.z, x1, z1, true, 0.75); if (t >= 1 && surfaceR(x1, z1) === 'water' && !(c.deck)) t = 0.3; if (t > 0.35) for (const o of g.traffic.cars) { const rx = o.x - c.x, rz = o.z - c.z, f = rx * sx + rz * cz; if (f > 1 && f < L + 2 && Math.abs(rx * cz - rz * sx) < 1.9 && Math.abs((o.y || 0) - (c.el || 0)) < 2) t = Math.min(t, Math.max(0.1, (f - 4) / L)); } return t; };
    if (v > 1.5) { const near = hc && u.los && d < 9; if (!near) { let best = want, bs = -1e9; for (const o of [0, 0.22, -0.22, 0.45, -0.45, 0.8, -0.8]) { const a = want + o, t = free(a), s = Math.min(1, t) * 3 - Math.abs(o) * 1.1; if (s > bs) { bs = s; best = a; } if (o === 0 && t >= 1) break; } want = best; } }
    let da = wrap(want - c.a); if (Math.abs(da) > 2.2 && v < 7) { OUT.thr = -1; OUT.steer = da > 0 ? 1 : -1; return OUT; } // цель позади — сдать с разворотом
    OUT.steer = clamp(-da * 2.3, -1, 1); if (Math.abs(da) > 0.7) vT = Math.min(vT, 9); const ev = vT - (c.vf || 0); OUT.thr = clamp(ev * 0.5, -1, 1); if (hand) OUT.hand = true; else if (Math.abs(da) > 1.1 && v > 8) OUT.hand = true;
    // застрял — назад
    if (v < 0.9 && OUT.thr > 0.2) { u.stuck += dt; if (u.stuck > 1) { u.stuck = 0; u.rev = 0.9 + Math.random() * 0.5; u.revS = da > 0 ? 1 : -1; } } else u.stuck = Math.max(0, u.stuck - dt);
    return OUT;
  }
}
