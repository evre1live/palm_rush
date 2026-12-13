// Прохожие Неон-Бэй: гуляют вокруг кварталов, по набережным, мостам, пляжу и рынку, переходят по «зебрам».
// На выстрелы и драки отвечают как живые: разбегаются, поднимают руки под прицелом, дают сдачи, падают под колёсами.
// Основа (пути, переходы, отскок от машины) — из «Такси»; состояния боя — новые.
import { blocks, CURB, ISLANDS, BRIDGES, BEACH, PW, VX, HZ, RT, VT, HT, BW, nodes, surface, groundY, pushOut, sandY } from './map.js';
import { rng } from './geom.js';
import { randomLook } from './people.js';
import { PLACES } from './plan.js';

const O = 2.5;
const RUN = 4.6;
export const turn = (a, b, k) => { let d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return a + d * Math.min(1, k); };

export class Peds {
  constructor(people, world) {
    this.people = people; this.walkers = []; this.paths = [];
    this.R = rng(9091); this.events = []; this.signals = null; this.carNear = null; this.time = 0;
    this.build(world);
    // неподвижные люди из мира: сидят в кафе, загорают, торгуют
    this.statics = [];
    for (const s of world.statics) { const p = people.add({ ...s, static: true, y: s.y !== undefined ? s.y : CURB, seed: Math.floor(Math.abs(s.x * 131 + s.z * 17)) + 3 }); if (p) this.statics.push(p); }
  }
  build(world) {
    const P = this.paths, R = this.R;
    const loops = new Map();
    for (const b of blocks) {
      const X0 = b.x0 - O, X1 = b.x1 + O, Z0 = b.z0 - O, Z1 = b.z1 + O;
      const p = { closed: true, pts: [[X0, Z0], [X1, Z0], [X1, Z1], [X0, Z1]], w: X1 - X0, d: Z1 - Z0, links: [], b };
      p.len = 2 * (p.w + p.d); loops.set(b.id, p); P.push(p);
    }
    const sN = (p, x) => x - p.pts[0][0], sE = (p, z) => p.w + (z - p.pts[0][1]), sS = (p, x) => p.w + p.d + (p.pts[1][0] - x), sW = (p, z) => 2 * p.w + p.d + (p.pts[2][1] - z);
    for (const a of blocks) for (const c of blocks) {
      if (a.isl !== c.isl) continue;
      const A = loops.get(a.id), B = loops.get(c.id);
      if (c.j === a.j && c.i === a.i + 1) for (const zc of [a.z0 + 2.0, a.z1 - 2.0]) { // сосед с востока
        A.links.push({ s: sE(A, zc), to: B, toS: sW(B, zc), ax: a.x1 + O, az: zc, bx: c.x0 - O, bz: zc });
        B.links.push({ s: sW(B, zc), to: A, toS: sE(A, zc), ax: c.x0 - O, az: zc, bx: a.x1 + O, bz: zc });
      }
      if (c.i === a.i && c.j === a.j + 1) for (const xc of [a.x0 + 2.0, a.x1 - 2.0]) { // сосед с юга
        A.links.push({ s: sS(A, xc), to: B, toS: sN(B, xc), ax: xc, az: a.z1 + O, bx: xc, bz: c.z0 - O });
        B.links.push({ s: sN(B, xc), to: A, toS: sS(A, xc), ax: xc, az: c.z0 - O, bx: xc, bz: a.z1 + O });
      }
    }
    // переход у светофора: какой это узел и какую улицу человек пересекает
    for (const p of P) for (const l of p.links) {
      const mx = (l.ax + l.bx) / 2, mz = (l.az + l.bz) / 2; let best = null, bd = 30;
      for (const n of nodes) { const d = Math.hypot(n.x - mx, n.z - mz); if (d < bd) { bd = d; best = n; } }
      l.node = best; l.kind = Math.abs(l.bx - l.ax) > Math.abs(l.bz - l.az) ? 'v' : 'h';
    }
    const line = (x0, z0, x1, z1, o = {}) => { const len = Math.hypot(x1 - x0, z1 - z0); if (len < 4) return null; const p = { closed: false, pts: [[x0, z0], [x1, z1]], len, links: [], ...o }; P.push(p); return p; };
    // набережные островов
    const hv = i => RT[VT[i]].hw, hh = j => RT[HT[j]].hw;
    for (const isl of ISLANDS) {
      const m = PW * 0.55, { i0, i1, j0, j1 } = isl;
      line(isl.x0 + 8, HZ[j0] - hh(j0) - m, isl.x1 - 8, HZ[j0] - hh(j0) - m); line(isl.x0 + 8, HZ[j1] + hh(j1) + m, isl.x1 - 8, HZ[j1] + hh(j1) + m);
      line(VX[i0] - hv(i0) - m, isl.z0 + 8, VX[i0] - hv(i0) - m, isl.z1 - 8); line(VX[i1] + hv(i1) + m, isl.z0 + 8, VX[i1] + hv(i1) + m, isl.z1 - 8);
    }
    // мосты: по тротуарам с обеих сторон
    for (const B of BRIDGES) for (const s of [-1, 1]) line(B.x0 - 4, B.z + s * (B.hw + BW * 0.5), B.x1 + 4, B.z + s * (B.hw + BW * 0.5), { few: true });
    // пляж: вдоль кромки и посередине песка — в купальном
    for (const dx of [7, 22]) line(BEACH.x0 + dx, BEACH.z0 + 10, BEACH.x0 + dx, BEACH.z1 - 10, { beach: true, yOf: (x) => sandY(BEACH, x) });
    // у отеля «Солана»: тротуар вдоль фасада — людно, как на концепте 01 (этап 6)
    { const hp = PLACES.find(q => q.id === 'home'); if (hp) { const tx = -hp.nz, tz = hp.nx, ok = (u) => surface(hp.x + tx * u, hp.z + tz * u) === 'walk'; let a = 0, b = 0; while (a > -34 && ok(a - 1)) a--; while (b < 34 && ok(b + 1)) b++; if (b - a > 12) line(hp.x + tx * a, hp.z + tz * a, hp.x + tx * b, hp.z + tz * b, { busy: true, n: 10, y: CURB, wide: 1.4 }); } }
    // рынок: улочка с прилавками
    for (const b of blocks) if (b.lane) line(b.lane.x0 + 1, b.lane.z, b.lane.x1 - 1, b.lane.z, { busy: true, y: CURB + 0.02, wide: 2.2 });
    // расселить
    for (const p of P) {
      const n = p.busy ? (p.n || 9) : p.beach ? Math.round(p.len / 23) : p.few ? Math.max(1, Math.round(p.len / 110)) : p.closed ? 3 + (R() < 0.5 ? 1 : 0) : Math.max(1, Math.round(p.len / 75));
      for (let k = 0; k < n; k++) this.spawn(p, R() * p.len);
    }
    void world;
  }
  spawn(path, s) {
    const R = this.R, cop = !path.beach && !path.busy && this.walkers.length % 19 === 11; // изредка среди прохожих — патрульный
    const pr = this.people.add({ seed: R.int(1, 1e9), y: CURB, cop, beach: !!path.beach && !cop, legs: path.beach ? 'shorts' : undefined });
    if (!pr) return null;
    pr.moving = true;
    const w = { p: pr, path, s, dir: R() < 0.5 ? 1 : -1, sp: R.range(1.0, 1.55), lat: R.range(-0.55, 0.55), st: 'walk', t: 0, ox: 0, oz: 0, cool: R() * 6, link: null, k: 0,
      hp: 30, cash: R.int(4, 46), cop, fem: !!(pr.look.hairLong || pr.look.legs === 'skirt' || pr.look.legs === 'dress'), brave: R() < 0.22, mugT: 0, mugged: false, id: this.walkers.length };
    pr.agent = w; this.walkers.push(w);
    return w;
  }
  at(path, s, out) {
    if (path.closed) {
      const w = path.w, d = path.d, L = path.len; s = ((s % L) + L) % L;
      const [X0, Z0] = path.pts[0];
      if (s < w) { out.x = X0 + s; out.z = Z0; out.dx = 1; out.dz = 0; }
      else if (s < w + d) { out.x = X0 + w; out.z = Z0 + (s - w); out.dx = 0; out.dz = 1; }
      else if (s < 2 * w + d) { out.x = X0 + w - (s - w - d); out.z = Z0 + d; out.dx = -1; out.dz = 0; }
      else { out.x = X0; out.z = Z0 + d - (s - 2 * w - d); out.dx = 0; out.dz = -1; }
    } else {
      const [a, b] = path.pts, t = Math.max(0, Math.min(1, s / path.len));
      out.x = a[0] + (b[0] - a[0]) * t; out.z = a[1] + (b[1] - a[1]) * t; out.dx = (b[0] - a[0]) / path.len; out.dz = (b[1] - a[1]) / path.len;
    }
    return out;
  }
  // ближайшая к (x, z) точка пути: её s
  project(path, x, z) {
    if (!path.closed) { const [a, b] = path.pts, L = path.len, t = ((x - a[0]) * (b[0] - a[0]) + (z - a[1]) * (b[1] - a[1])) / (L * L); return Math.max(0, Math.min(1, t)) * L; }
    const [X0, Z0] = path.pts[0], w = path.w, d = path.d, cx = Math.max(X0, Math.min(X0 + w, x)), cz = Math.max(Z0, Math.min(Z0 + d, z));
    const dl = cx - X0, dr = X0 + w - cx, dt = cz - Z0, db = Z0 + d - cz, m = Math.min(dl, dr, dt, db);
    if (m === dt) return cx - X0; if (m === dr) return w + (cz - Z0); if (m === db) return w + d + (X0 + w - cx); return 2 * w + d + (Z0 + d - cz);
  }
  // ---- что случилось рядом ----
  // выстрел, взрыв, драка в точке (x, z): все в радиусе r пугаются; who — кого не трогать (сам стрелок-полицейский)
  scare(x, z, r, power = 1) {
    const r2 = r * r;
    for (const w of this.walkers) {
      if (w.st === 'down' || w.st === 'knock' || w.held) continue;
      const dx = w.p.x - x, dz = w.p.z - z, d2 = dx * dx + dz * dz; if (d2 > r2) continue;
      if (w.cop) { w.alert = 6; continue; }
      if (w.st === 'fight' && power < 2) continue;
      if ((w.st === 'film' || w.st === 'call' || w.st === 'calling') && (power < 2 || d2 > 100)) continue; // снимает на камеру или бежит звонить — пугается, только если стреляют совсем рядом (этап 9)
      if (w.st === 'cower' && w.mugT > 0 && power < 2) continue;
      this.flee(w, x, z, 7 + this.R() * 7);
    }
  }
  flee(w, x, z, T = 9) {
    if (w.st === 'down' || w.st === 'knock') return;
    if (w.st !== 'flee') this.events.push({ t: 'scream', x: w.p.x, z: w.p.z, fem: w.fem });
    if (w.st === 'call' || w.st === 'calling') this.events.push({ t: 'nocall', w }); // напугали — не дозвонился
    if (w.p.wpn === 'camera' || w.p.wpn === 'phone') w.p.wpn = null;
    w.st = 'flee'; w.t = 0; w.fleeT = T; w.fx = x; w.fz = z; w.ja = (this.R() - 0.5) * 1.2; w.stuck = 0; w.link = null; w.p.act = null; w.p.moving = true; w.p.static = false;
  }
  // урон прохожему: from — откуда (x, z); cause: 'punch' | 'shot' | 'car' | 'boom'. Возвращает true, если убит
  hurt(w, dmg, fx, fz, cause = 'shot') {
    if (w.st === 'down') return false;
    w.hp -= dmg;
    if (w.hp <= 0) {
      if (w.st === 'call' || w.st === 'calling') this.events.push({ t: 'nocall', w });
      w.st = 'down'; w.t = 0; w.p.moving = false; w.p.act = null; w.p.static = false; w.p.wpn = null; w.p.a = Math.atan2(fx - w.p.x, fz - w.p.z); // падает на спину, ногами к обидчику
      this.events.push({ t: 'dead', w, x: w.p.x, z: w.p.z, cash: w.mugged ? 0 : w.cash, cop: w.cop, cause });
      return true;
    }
    if (cause !== 'car') this.people.once(w.p, 'hit'); // вздрогнул от попадания (клип Tripo, этап 2)
    if (cause === 'car') { if (w.st === 'call' || w.st === 'calling') this.events.push({ t: 'nocall', w }); w.st = 'knock'; w.t = 0; w.p.moving = false; w.p.act = null; w.p.wpn = null; w.fx = fx; w.fz = fz; }
    else if (cause === 'punch' && !w.cop && w.brave && !w.fem) { w.st = 'fight'; w.t = 0; w.hitT = 0.5; this.events.push({ t: 'angry', w }); }
    else if (!w.cop) this.flee(w, fx, fz, 10);
    return false;
  }
  // свободное движение (бегство, драка, возврат): шаг к цели со скоростью v, с обходом стен и воды. true — упёрся
  step(w, dx, dz, v, dt) {
    const p = w.p, l = Math.hypot(dx, dz) || 1, nx = p.x + dx / l * v * dt, nz = p.z + dz / l * v * dt, ox = p.x, oz = p.z;
    if (surface(nx, nz) === 'water') return true;
    p.x = nx; p.z = nz; pushOut(p, 0.3);
    if (surface(p.x, p.z) === 'water') { p.x = ox; p.z = oz; return true; }
    const moved = Math.hypot(p.x - ox, p.z - oz);
    p.a = turn(p.a, Math.atan2(dx, dz), dt * 10); p.speed = v; p.moving = true; p.y = groundY(p.x, p.z);
    return moved < v * dt * 0.35;
  }
  // ctx: { hero: { x, z, foot, speed, armed, target (в кого целится), fire }, cars: [машины с физикой], time }
  update(dt, ctx) {
    const o = _o, hero = ctx.hero, cars = ctx.cars || [], R = this.R; this.time += dt;
    for (const w of this.walkers) {
      const p = w.p; w.cool -= dt; w.t += dt;
      if (w.held) continue; // им управляет полиция (police.js)
      const hx = p.x - hero.x, hz = p.z - hero.z, hd2 = hx * hx + hz * hz;
      // под колёсами: любая машина с физикой, которая едет
      if (w.st !== 'down' && hd2 < 160 * 160) for (const c of cars) {
        const rx = p.x - c.x, rz = p.z - c.z, d2 = rx * rx + rz * rz; if (d2 > 90 || c.speed < 2.2) continue;
        const fx = Math.sin(c.a), fz = Math.cos(c.a), ahead = rx * fx + rz * fz, side = rx * fz - rz * fx, hl = c.len / 2, hw = c.wid / 2;
        if (Math.abs(side) < hw + 0.25 && ahead > -hl && ahead < hl + 0.35 && (c.air || 0) < 0.6) { // наехала
          const v = c.speed, sg = side >= 0 ? 1 : -1;
          p.x += fz * sg * 0.9 + fx * 0.5; p.z += -fx * sg * 0.9 + fz * 0.5; p.hop = 0.6;
          const killed = this.hurt(w, v > 7.5 ? 100 : (v - 1.5) * 7, c.x, c.z, 'car');
          this.events.push({ t: 'runover', w, car: c, v, killed, x: p.x, z: p.z }); break;
        }
        // отскок: успевает не каждый — чем быстрее машина, тем реже
        if ((w.st === 'walk' || w.st === 'cross' || w.st === 'wait') && ahead > -0.5 && ahead < 1.8 + c.speed * 0.5 && Math.abs(side) < 1.5 && (w.dodgeCd || 0) < this.time) {
          w.dodgeCd = this.time + 0.8;
          if (R() < Math.max(0.25, 1 - c.speed / 22)) { const sg = side >= 0 ? 1 : -1; w.jx = fz * sg * 1.9; w.jz = -fx * sg * 1.9; w.st0 = w.st; w.st = 'dodge'; w.t = 0; p.hop = 1; p.a = Math.atan2(-rx, -rz); this.events.push({ t: 'scare', w, d: Math.sqrt(d2) }); }
        }
      }
      // под прицелом героя: руки вверх; подержал на мушке — отдаёт кошелёк
      if (hero.foot && hero.armed && hero.target === w && hd2 < 64 && w.st !== 'down' && w.st !== 'knock' && !w.cop && w.st !== 'fight') {
        if (w.st !== 'cower') { w.st = 'cower'; w.t = 0; p.moving = false; p.act = 'hands'; p.actT = 0; p.static = false; w.mugT = 0; }
        w.aimed = 0.6; w.mugT += dt; p.a = turn(p.a, Math.atan2(-hx, -hz), dt * 8);
        if (w.mugT > 1.3 && !w.mugged) { w.mugged = true; this.events.push({ t: 'mug', w, x: p.x - hx * 0.3, z: p.z - hz * 0.3, cash: w.cash }); }
      } else if (w.aimed > 0) w.aimed -= dt;
      switch (w.st) {
        case 'dodge': {
          const k = Math.min(1, w.t / 0.32);
          w.ox += (w.jx * k - w.ox) * Math.min(1, dt * 14); w.oz += (w.jz * k - w.oz) * Math.min(1, dt * 14);
          p.moving = false;
          if (w.t > 1.25) { w.st = w.st0 || 'walk'; w.t = 0; p.moving = true; }
          break;
        }
        case 'walk': {
          const dec = Math.exp(-dt * 1.4); w.ox *= dec; w.oz *= dec;
          const s0 = w.s; w.s += w.dir * w.sp * dt;
          const path = w.path;
          if (path.closed) {
            if (w.cool < 0) for (const l of path.links) {
              const a = Math.min(s0, w.s), b = Math.max(s0, w.s);
              if (l.s >= a && l.s < b) { w.cool = 9; if (R() < 0.42) { w.link = l; w.st = 'wait'; w.t = 0; w.s = l.s; break; } }
            }
            if (w.s < 0) w.s += path.len; else if (w.s >= path.len) w.s -= path.len;
          } else if (w.s < 0 || w.s > path.len) { w.dir = -w.dir; w.s = Math.max(0, Math.min(path.len, w.s)); }
          this.at(path, w.s, o);
          const lat = w.lat * (path.wide || (path.closed ? 1 : 1.6));
          p.x = o.x - o.dz * lat + w.ox; p.z = o.z + o.dx * lat + w.oz;
          p.y = path.yOf ? path.yOf(p.x) : path.y !== undefined ? path.y : CURB;
          const ta = Math.atan2(o.dx * w.dir, o.dz * w.dir); p.a = turn(p.a, ta, dt * 7); p.speed = w.sp; p.moving = true;
          break;
        }
        case 'wait': {
          const l = w.link; p.moving = false; p.x = l.ax + w.ox; p.z = l.az + w.oz; p.a = turn(p.a, Math.atan2(l.bx - l.ax, l.bz - l.az), dt * 6);
          const sg = this.signals && l.node && l.node.sig ? this.signals : null;
          const go = sg ? (sg.state(l.node, l.kind) === 'r' && sg.redFor(l.node, l.kind) < 4.5) || w.t > 26 : w.t > 6 || !this.carNear || !this.carNear((l.ax + l.bx) / 2, (l.az + l.bz) / 2);
          if (w.t > 0.6 && go) { w.st = 'cross'; w.k = 0; w.t = 0; }
          break;
        }
        case 'cross': {
          const l = w.link, L = Math.hypot(l.bx - l.ax, l.bz - l.az);
          w.k += w.sp * 1.25 * dt / L;
          p.x = l.ax + (l.bx - l.ax) * w.k + w.ox; p.z = l.az + (l.bz - l.az) * w.k + w.oz; p.a = Math.atan2(l.bx - l.ax, l.bz - l.az); p.speed = w.sp * 1.25; p.moving = true;
          p.y = w.k > 0.14 && w.k < 0.86 ? 0 : CURB;
          if (w.k >= 1) { w.path = l.to; w.s = l.toS; w.dir = R() < 0.5 ? 1 : -1; w.st = 'walk'; w.cool = 10; w.link = null; p.y = CURB; }
          break;
        }
        case 'flee': {
          // прочь от угрозы, петляя; упёрся — в сторону
          let dx = p.x - w.fx, dz = p.z - w.fz; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
          const ca = Math.cos(w.ja), sa = Math.sin(w.ja), ex = dx * ca - dz * sa, ez = dx * sa + dz * ca;
          if (this.step(w, ex, ez, RUN * (w.fem ? 0.92 : 1), dt)) { w.stuck += dt; if (w.stuck > 0.15) { w.ja += (R() < 0.5 ? 1 : -1) * (0.9 + R() * 0.9); w.stuck = 0; } } else w.stuck = 0;
          if (w.t > w.fleeT || (l > 55 && w.t > 3)) { w.st = 'return'; w.t = 0; w.rs = this.project(w.path, p.x, p.z); }
          break;
        }
        case 'return': {
          this.at(w.path, w.rs, o);
          const dx = o.x - p.x, dz = o.z - p.z, d = Math.hypot(dx, dz);
          if (d < 0.5 || w.t > 25) { w.s = w.rs; w.st = 'walk'; w.ox = 0; w.oz = 0; w.cool = 6; p.y = w.path.y !== undefined ? w.path.y : CURB; }
          else if (this.step(w, dx, dz, 1.7, dt)) { w.stuck = (w.stuck || 0) + dt; if (w.stuck > 2.5) { p.x = o.x; p.z = o.z; } }
          break;
        }
        case 'cower': {
          p.moving = false;
          if (!(w.aimed > 0) && w.t > 0.8) this.flee(w, hero.x, hero.z, 9);
          break;
        }
        case 'fight': {
          // смельчак даёт сдачи: подходит и бьёт; у героя ствол — убегает
          const d = Math.sqrt(hd2); w.hitT -= dt;
          if (!hero.foot || d > 22 || w.t > 14 || (hero.armed && d < 12)) { this.flee(w, hero.x, hero.z, 8); break; }
          if (d > 1.25) this.step(w, -hx, -hz, 3.3, dt); else { p.moving = false; p.a = turn(p.a, Math.atan2(-hx, -hz), dt * 10); if (w.hitT <= 0) { w.hitT = 0.9; p.act = 'punch'; p.actT = 0; p.side = (w.id + (w.sw = (w.sw || 0) + 1)) & 1; this.events.push({ t: 'punch', w, dmg: 6 }); } }
          if (p.act === 'punch' && p.actT > 0.35) p.act = null;
          break;
        }
        case 'film': {
          // снимает героя на камеру (этап 9): стоит, держит камеру у глаз, поворачивается за ним; подошёл вплотную — убегает
          p.moving = false; p.act = 'film'; p.wpn = 'camera'; p.a = turn(p.a, Math.atan2(-hx, -hz), dt * 5);
          if (hd2 < 16 || w.t > (w.filmT || 9)) { p.act = null; p.wpn = null; if (hd2 < 16) this.flee(w, hero.x, hero.z, 8); else { w.st = 'return'; w.t = 0; w.rs = this.project(w.path, p.x, p.z); } }
          break;
        }
        case 'call': {
          // бежит к телефону-автомату (этап 9); добежал — звонит
          const B = w.booth, dx = B.fx - p.x, dz = B.fz - p.z, d = Math.hypot(dx, dz);
          if (d < 0.45) { w.st = 'calling'; w.t = 0; p.moving = false; p.act = 'phone'; p.wpn = 'phone'; this.events.push({ t: 'call', w, x: p.x, z: p.z }); break; }
          if (this.step(w, dx, dz, RUN * 0.95, dt)) { w.stuck = (w.stuck || 0) + dt; if (w.stuck > 1.6) { p.x = B.fx; p.z = B.fz; } } else w.stuck = 0;
          if (w.t > (w.callMax || 30)) { w.st = 'return'; w.t = 0; w.rs = this.project(w.path, p.x, p.z); this.events.push({ t: 'nocall', w }); }
          break;
        }
        case 'calling': {
          p.moving = false; p.a = turn(p.a, Math.atan2(w.booth.x - p.x, w.booth.z - p.z), dt * 6);
          if (w.t > (w.callT || 4.5)) { p.act = null; p.wpn = null; w.called = true; w.st = 'return'; w.t = 0; w.rs = this.project(w.path, p.x, p.z); this.events.push({ t: 'called', w, x: p.x, z: p.z }); }
          break;
        }
        case 'knock': {
          // сбили с ног: лежит, встаёт, убегает
          p.moving = false;
          if (w.t < 2.0) p.fall = Math.min(1, p.fall + dt * 3.2); else { p.fall = Math.max(0, p.fall - dt * 2.4); if (p.fall <= 0) { w.st = 'up'; this.flee(w, w.fx, w.fz, 9); } } // встал — убегает (раньше flee() не пускал из 'knock', и сбитый так и стоял)
          p.y = groundY(p.x, p.z);
          break;
        }
        case 'down': {
          p.moving = false; p.fall = Math.min(1, p.fall + dt * 3.0); p.y = groundY(p.x, p.z);
          if (w.t > 13) p.sink = Math.min(0.7, (p.sink || 0) + dt * 0.5);
          if (w.t > 15 && hd2 > 30 * 30) this.respawn(w, hero);
          else if (w.t > 40) this.respawn(w, hero);
          break;
        }
      }
    }
  }
  // убитый возвращается в город новым человеком — подальше от героя
  respawn(w, hero) {
    const R = this.R, p = w.p;
    let path = w.path, s = 0;
    for (let i = 0; i < 12; i++) { const q = this.paths[R.int(0, this.paths.length - 1)]; if (q.busy && R() < 0.6) continue; const ss = R() * q.len; this.at(q, ss, _o); if (Math.hypot(_o.x - hero.x, _o.z - hero.z) > 75) { path = q; s = ss; break; } }
    w.path = path; w.s = s; w.st = 'walk'; w.t = 0; w.hp = 30; w.cash = R.int(4, 46); w.mugged = false; w.mugT = 0; w.ox = w.oz = 0; w.link = null; w.held = false; w.alert = 0;
    w.cop = !path.beach && !path.busy && R() < 0.05; w.brave = R() < 0.22;
    p.fall = 0; p.sink = 0; p.act = null; p.gun = 0; p.wpn = null; p.moving = true; p.vis = true; w.booth = null; w.report = null; w.called = false;
    p.look = randomLook(R, { cop: w.cop, beach: !!path.beach && !w.cop, legs: path.beach ? 'shorts' : undefined }); this.people.colors(p);
    w.fem = !!(p.look.hairLong || p.look.legs === 'skirt' || p.look.legs === 'dress');
  }
  // есть ли пешеход на переходе рядом с точкой (для машин)
  crossingNear(x, z, r) {
    for (const w of this.walkers) if (w.st === 'cross' || w.st === 'dodge') { const dx = w.p.x - x, dz = w.p.z - z; if (dx * dx + dz * dz < r * r) return true; }
    return false;
  }
}
const _o = { x: 0, z: 0, dx: 0, dz: 0 };
