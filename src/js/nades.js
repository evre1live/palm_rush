// Граната и коктейль Молотова (этап 25): бросок по дуге туда, куда целятся; граната стукается о землю и стены и рвётся через
// пару секунд, бутылка разбивается сразу и оставляет огонь. Бросают и Рико, и враги: у каждого броска есть хозяин.
// Кому какой урон — решает игра (game.blast, game.fireHurt); здесь — полёт, огонь на земле и дуга прицела.
import * as THREE from 'three';
import { floorY, surface, pushOut, rayHit, WATER_Y } from './map.js';
import { weaponGeo } from './people.js';
import { makeMain, addKeepA } from './gfx.js';

export const NADE = {
  g: 12.5, r: 0.09, bounce: 0.36, rub: 0.55, fuse: 2.3, R: 6.2, // граната: тяжесть, радиус, отскок, трение, запал с броска, радиус взрыва
  min: 3, up: 1.75, v: 13.5, tMin: 0.55, tMax: 1.45,             // бросок: не ближе, высота руки, скорость по земле, время полёта
  fireR: 2.5, fireT: 7.5, burn: 16                               // огонь: радиус, сколько горит, урон в секунду
};
const _v = new THREE.Vector3();

export class Nades {
  constructor(game) {
    this.g = game; this.list = []; this.fires = []; this.geo = {}; this.mat = null; const scene = this.scene = game.engine.scene;
    // дуга броска: точки и круг там, куда упадёт
    this.N = 26; const lg = new THREE.BufferGeometry(); this.lp = new THREE.BufferAttribute(new Float32Array(this.N * 3), 3); this.lp.setUsage(THREE.DynamicDrawUsage); lg.setAttribute('position', this.lp);
    const lm = addKeepA(new THREE.LineDashedMaterial({ color: 0xffe9a8, transparent: true, opacity: 0.85, depthWrite: false, toneMapped: false, dashSize: 0.28, gapSize: 0.2 })); this.line = new THREE.Line(lg, lm); this.line.frustumCulled = false; this.line.visible = false; this.line.renderOrder = 9;
    const rg = new THREE.RingGeometry(0.93, 1, 48); rg.rotateX(-Math.PI / 2); this.ring = new THREE.Mesh(rg, addKeepA(new THREE.MeshBasicMaterial({ color: 0xff6a3c, transparent: true, opacity: 0.6, depthWrite: false, toneMapped: false }))); this.ring.visible = false; this.ring.renderOrder = 4;
    scene.add(this.line, this.ring);
  }
  mesh(kind) { if (!this.mat) this.mat = makeMain(); if (!this.geo[kind]) this.geo[kind] = weaponGeo(kind); const m = new THREE.Mesh(this.geo[kind], this.mat); m.castShadow = true; m.renderOrder = 2; return m; }
  // скорость броска из (x, y, z) в (tx, tz)
  aim(x, y, z, tx, tz, max, out) {
    let dx = tx - x, dz = tz - z, d = Math.hypot(dx, dz) || 1; const k = Math.max(NADE.min, Math.min(max, d)); dx = dx / d * k; dz = dz / d * k;
    const T = Math.max(NADE.tMin, Math.min(NADE.tMax, 0.28 + k / NADE.v)), ty = Math.max(floorY(x + dx, z + dz), WATER_Y) + NADE.r;
    out.vx = dx / T; out.vz = dz / T; out.vy = (ty - y + 0.5 * NADE.g * T * T) / T; out.T = T; out.x = x + dx; out.z = z + dz; out.y = ty; return out;
  }
  // бросить: kind — 'grenade' | 'molotov'; own — кто бросил (null — Рико)
  toss(kind, x, y, z, tx, tz, max, own = null) {
    const A = this.aim(x, y, z, tx, tz, max, {}), m = this.mesh(kind); m.position.set(x, y, z); this.scene.add(m);
    const n = { kind, own, m, x, y, z, vx: A.vx, vy: A.vy, vz: A.vz, t: 0, fuse: Math.max(NADE.fuse, A.T + 0.9), hits: 0, spin: 7 + Math.random() * 5, ax: Math.random() - 0.5, still: false, tx: A.x, tz: A.z }; this.list.push(n); return n;
  }
  // дуга прицела; null — убрать
  arc(x, y, z, tx, tz, max, R) {
    if (x === null) { this.line.visible = this.ring.visible = false; return; }
    const A = this.aim(x, y, z, tx, tz, max, this._a || (this._a = {})), P = this.lp.array; for (let i = 0; i < this.N; i++) { const t = A.T * i / (this.N - 1); P[i * 3] = x + A.vx * t; P[i * 3 + 1] = y + A.vy * t - 0.5 * NADE.g * t * t; P[i * 3 + 2] = z + A.vz * t; }
    this.lp.needsUpdate = true; this.line.computeLineDistances(); this.line.visible = true; this.ring.visible = true; this.ring.position.set(A.x, A.y + 0.05, A.z); this.ring.scale.setScalar(R);
  }
  kill(i) { const n = this.list[i]; this.scene.remove(n.m); this.list.splice(i, 1); }
  // огонь на земле
  fire(x, z, own = null, R = NADE.fireR) { const f = { x, z, y: Math.max(floorY(x, z), WATER_Y), R, t: 0, T: NADE.fireT, own, tick: 0, snd: 0 }; if (surface(x, z) === 'water') f.T = 2.2; this.fires.push(f); if (this.fires.length > 8) this.fires.shift(); return f; }
  // горит ли земля в точке
  hot(x, z, pad = 0) { for (const f of this.fires) if (Math.hypot(x - f.x, z - f.z) < f.R + pad) return f; return null; }
  update(dt) {
    const g = this.g;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const n = this.list[i]; n.t += dt;
      if (!n.still) {
        const st = Math.max(1, Math.ceil(dt * 60)), h = dt / st; let broke = false;
        for (let s = 0; s < st && !broke; s++) {
          const px = n.x, pz = n.z; n.vy -= NADE.g * h; n.x += n.vx * h; n.y += n.vy * h; n.z += n.vz * h;
          // стена: луч с высотой — над низким забором и крышей пролетает
          const l = Math.hypot(n.x - px, n.z - pz); if (l > 1e-5 && rayHit(px, pz, n.x, n.z, true, 0.04, n.y, 0) < 1) { const q = { x: n.x, z: n.z }; n.x = px; n.z = pz; pushOut(q, 0.12); const nx = q.x - n.x, nz = q.z - n.z; void nx; void nz; broke = n.kind === 'molotov'; n.vx *= -0.35; n.vz *= -0.35; n.hits++; if (n.hits < 4) g.say('bounce', n.x, n.z, 0.6); }
          // машины: бутылка бьётся о кузов, граната отскакивает
          if (n.y < 1.5 && n.t > 0.12) { const c = g.carAt(n.x, n.z); if (c && c !== n.car) { n.car = c; if (n.kind === 'molotov') broke = true; else { n.vx *= -0.3; n.vz *= -0.3; n.vy = Math.max(n.vy, 1); g.say('bounce', n.x, n.z, 0.7); } } }
          const water = surface(n.x, n.z) === 'water', gy = (water ? WATER_Y : floorY(n.x, n.z)) + NADE.r;
          if (n.y < gy) {
            if (water) { g.fx.splash(n.x, n.z); g.say('splash', n.x, n.z, 0.6); n.y = gy; if (n.kind === 'molotov') { this.kill(i); broke = null; break; } n.still = true; n.sunk = true; break; }
            n.y = gy; if (n.kind === 'molotov') { broke = true; break; }
            const v = -n.vy; n.vy = v * NADE.bounce; n.vx *= NADE.rub; n.vz *= NADE.rub; if (v > 0.9 && n.hits++ < 5) g.say('bounce', n.x, n.z, Math.min(1, 0.25 + v * 0.1)); if (v < 0.9) { n.vy = 0; if (Math.hypot(n.vx, n.vz) < 0.35) { n.still = true; break; } }
          }
        }
        if (broke === null) continue;
        if (broke) { const x = n.x, z = n.z, own = n.own; this.kill(i); this.fire(x, z, own); g.molotovHit(x, z, own); continue; }
        n.m.position.set(n.x, n.y, n.z); n.m.rotation.x += n.spin * dt * (n.y > 0.4 ? 1 : 0.4); n.m.rotation.z += n.ax * dt * 6;
        if (n.kind === 'molotov' && Math.random() < dt * 40) g.fx.smoke.add(g.fx.t, n.x, n.y, n.z, 0, 0.3, 0, 0.4, 0.12, 0.4, 0.3, 0.28, 0.28, 0.35);
      }
      if (n.kind === 'grenade' && n.t >= n.fuse) { const { x, z, own, sunk } = n; this.kill(i); if (sunk) { for (let k = 0; k < 4; k++) g.fx.splash(x + (Math.random() - 0.5) * 2, z + (Math.random() - 0.5) * 2); } g.blast(x, z, { R: NADE.R, k: 0.8, own, water: sunk }); }
    }
    for (let i = this.fires.length - 1; i >= 0; i--) {
      const f = this.fires[i]; f.t += dt; if (f.t > f.T) { this.fires.splice(i, 1); continue; }
      const k = Math.min(1, f.t / 0.35, (f.T - f.t) / 1.6); f.k = k;
      for (let n = dt * 9 * k; n > 0; n--) { if (n < 1 && Math.random() > n) break; const a = Math.random() * 6.28, r = Math.sqrt(Math.random()) * f.R * (0.4 + 0.6 * k); g.fx.burn(f.x + Math.cos(a) * r, f.y + 0.5, f.z + Math.sin(a) * r, 0.4); } /* искры и дым; само пламя — flames.js */ if ((f.gl = (f.gl || 0) - dt) <= 0) { f.gl = 0.3; g.fx.glow(f.x, f.z, 7 * k, 0.1 + 0.32 * g.night, 0.42); }
      if ((f.tick -= dt) <= 0) { f.tick = 0.25; g.fireHurt(f, NADE.burn * 0.25 * k); }
    }
  }
  clear() { while (this.list.length) this.kill(this.list.length - 1); this.fires.length = 0; }
}
void _v;
