// Улица, которую можно ломать (этап 3). Три части:
// Chunks — обломки и осколки: гильзы, стекло, щепки, куски кузова, фрукты. Летят, отскакивают от земли и тают.
// Knock — сбиваемые предметы улицы (гидранты, урны, газетные автоматы, скамейки, телефонные будки): копия модели пропадает
//   с места и летит настоящим предметом; из сбитого гидранта бьёт фонтан. Через минуту, когда герой далеко, всё стоит как было.
// Crates — ящики с фруктами на рыночной улочке и грузы в порту: разлетаются от машины, пули, биты и взрыва.
import * as THREE from 'three';
import { Batch, rng, shade } from './geom.js';
import { makeMain } from './gfx.js';
import { C } from './config.js';
import { groundY, surfaceR, WATER_Y, addCircle, removeCollider, queryColliders, rayHit, PORT, DOCK, blocks } from './map.js';
import { crate } from './props.js';
import { RAMPS } from './ramps.js';

const NBOX = 300, NBALL = 160, GR = 17; // кусков в запасе (бруски и шарики); ускорение падения — чуть больше земного, куски «весомее»
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
const _zero = new THREE.Matrix4().makeScale(0, 0, 0), _up = new THREE.Vector3(0, 1, 0), _cq = [];
const rnd = (a = 1) => (Math.random() - 0.5) * 2 * a;

// ---------- обломки ----------
export class Chunks {
  constructor(scene) {
    const mat = makeMain();
    const mk = (geo, n) => {
      const m = new THREE.InstancedMesh(geo, mat, n);
      m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3).fill(1), 3); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      for (let i = 0; i < n; i++) m.setMatrixAt(i, _zero);
      m.frustumCulled = false; m.castShadow = true; m.name = 'chunks'; scene.add(m); return m;
    };
    const bb = new Batch(); bb.box(0, -0.5, 0, 1, 1, 1, 0xffffff); const sb = new Batch(); sb.ball(0, 0, 0, 0.5, 0.5, 0.5, 0xffffff, { ws: 6, hs: 4 });
    this.sets = [{ mesh: mk(bb.build(), NBOX), list: [], i: 0, n: NBOX }, { mesh: mk(sb.build(), NBALL), list: [], i: 0, n: NBALL }];
    for (const S of this.sets) for (let i = 0; i < S.n; i++) S.list.push({ on: false });
    this.live = 0; this.count = 0;
  }
  // kind: 0 — брусок, 1 — шарик. o: место, скорость, размеры (sx, sy, sz), цвет col, жизнь life (с), spin — как быстро вертится,
  // bounce — упругость, trail — сколько секунд дымит и искрит на лету
  add(kind, o) {
    const S = this.sets[kind], i = S.i; S.i = (i + 1) % S.n; const p = S.list[i];
    p.on = true; p.kind = kind; p.x = o.x; p.y = o.y; p.z = o.z; p.vx = o.vx || 0; p.vy = o.vy || 0; p.vz = o.vz || 0;
    p.sx = o.sx || 0.1; p.sy = o.sy || p.sx; p.sz = o.sz || p.sx; p.r = Math.min(p.sx, p.sy, p.sz) * 0.5;
    const w = o.spin == null ? 9 : o.spin; p.rx = Math.random() * 6.28; p.ry = Math.random() * 6.28; p.rz = Math.random() * 6.28; p.wx = rnd(w); p.wy = rnd(w); p.wz = rnd(w);
    p.t = 0; p.life = o.life || 3; p.bounce = o.bounce == null ? 0.35 : o.bounce; p.trail = o.trail || 0; p.rest = false; p.drawn = false; p.gy = groundY(o.x, o.z); p.landed = false;
    const c = o.col == null ? 0xffffff : o.col, A = S.mesh.instanceColor; A.setXYZ(i, (c >> 16 & 255) / 255, (c >> 8 & 255) / 255, (c & 255) / 255); A.needsUpdate = true;
    this.count++;
  }
  update(dt, fx) {
    let live = 0;
    for (const S of this.sets) {
      let dirty = false;
      for (let i = 0; i < S.n; i++) {
        const p = S.list[i]; if (!p.on) continue;
        p.t += dt;
        if (p.t >= p.life) { p.on = false; S.mesh.setMatrixAt(i, _zero); dirty = true; continue; }
        live++;
        if (!p.rest) {
          p.vy -= GR * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.rx += p.wx * dt; p.ry += p.wy * dt; p.rz += p.wz * dt;
          if (p.trail > 0) { p.trail -= dt; if (fx && Math.random() < dt * 34) fx.ember(p.x, p.y, p.z); }
          if (p.y < p.gy + p.r) {
            if (!p.landed) { // первое касание: под куском может оказаться вода или бордюр
              p.landed = true;
              if (surfaceR(p.x, p.z) === 'water') { p.gy = WATER_Y - 3; p.life = Math.min(p.life, p.t + 0.35); if (fx) fx.drip(p.x, p.z); }
              else p.gy = groundY(p.x, p.z);
            }
            if (p.y < p.gy + p.r) {
              p.y = p.gy + p.r;
              if (p.vy < -1.6) { p.vy = -p.vy * p.bounce; p.vx *= 0.62; p.vz *= 0.62; p.wx *= 0.6; p.wy *= 0.6; p.wz *= 0.6; }
              else { p.vy = 0; const f = Math.exp(-dt * (p.kind ? 1.7 : 7)); p.vx *= f; p.vz *= f; p.wx *= f; p.wy *= f; p.wz *= f; if (p.vx * p.vx + p.vz * p.vz < 0.015) p.rest = true; } // шарики катятся дольше
            }
          }
        }
        const k = Math.min(1, (p.life - p.t) / 0.35);
        if (p.rest && p.drawn && k >= 1) continue;
        p.drawn = true; _e.set(p.rx, p.ry, p.rz); _q.setFromEuler(_e);
        _m.compose(_p.set(p.x, p.y, p.z), _q, _s.set(p.sx * k, p.sy * k, p.sz * k)); S.mesh.setMatrixAt(i, _m); dirty = true;
      }
      if (dirty) S.mesh.instanceMatrix.needsUpdate = true;
    }
    this.live = live;
  }
  clear() { for (const S of this.sets) { for (let i = 0; i < S.n; i++) { S.list[i].on = false; S.mesh.setMatrixAt(i, _zero); } S.mesh.instanceMatrix.needsUpdate = true; } this.live = 0; }
}

// ---------- сбиваемые предметы улицы ----------
// метка препятствия → вид предмета (streetprops.js). light — лёгкое: подлетает и кувыркается, иначе — валится набок;
// hw — половина толщины (лежит на боку — приподнят на столько); v0 — с какой скорости машины сбивается; snd — звук
export const KNOCK = {
  hyd: { k: 'hydrant', light: true, hw: 0.17, v0: 2.2, snd: 'clang' },
  bin: { k: 'bin', light: true, hw: 0.26, v0: 1.6, snd: 'clang' },
  news: { k: 'news', light: true, hw: 0.24, v0: 1.8, snd: 'clang' },
  bench: { k: 'bench', light: false, hw: 0.3, v0: 3.2, snd: 'wood' },
  booth: { k: 'booth', light: false, hw: 0.45, v0: 5.5, snd: 'glass' },
  // этап 12: вазоны с бугенвиллеей и мотороллеры (dress.js). Вазон не летит целым — бьётся (smash): черепки, земля, листья и цветы
  pot: { k: 'planter', light: false, hw: 0.4, v0: 2.4, snd: 'pot', smash: true },
  scooter: { k: 'scooter', light: false, hw: 0.36, v0: 2.0, snd: 'clang' },
  // этап 12: фонарь — не летит, а валится вокруг основания (lamp): толчок по ходу машины kv, подскок vy, начальный разгон наклона tv,
  // сдвиг основания push; гаснет (game.knocked), загорается, когда снова встаёт (onBack)
  // этап 28: предметы районов (citydeco.js). Метка препятствия = вид предмета
  'mk-parrots': { k: 'mk-parrots', light: true, hw: 0.3, v0: 1.8, snd: 'clang' }, 'mk-barrels': { k: 'mk-barrels', light: false, hw: 0.45, v0: 3.0, snd: 'wood' }, 'mk-spices': { k: 'mk-spices', light: false, hw: 0.4, v0: 2.6, snd: 'wood' }, 'mk-domino': { k: 'mk-domino', light: false, hw: 0.4, v0: 2.4, snd: 'wood' },
  'dt-hotdog': { k: 'dt-hotdog', light: false, hw: 0.5, v0: 3.0, snd: 'clang' }, 'dt-vending': { k: 'dt-vending', light: false, hw: 0.36, v0: 3.4, snd: 'glass' }, 'dt-bike': { k: 'dt-bike', light: true, hw: 0.3, v0: 2.2, snd: 'clang' }, 'dk-drums': { k: 'dk-drums', light: true, hw: 0.5, v0: 2.6, snd: 'clang' }, 'dk-pallets': { k: 'dk-pallets', light: false, hw: 0.5, v0: 3.4, snd: 'wood' },
  'vl-topiary': { k: 'vl-topiary', light: false, hw: 0.4, v0: 2.6, snd: 'wood' }, 'vl-pots': { k: 'vl-pots', light: true, hw: 0.35, v0: 2.2, snd: 'clang' }, 'nb-ropes': { k: 'nb-ropes', light: true, hw: 0.4, v0: 1.6, snd: 'clang' }, 'nb-photo': { k: 'nb-photo', light: false, hw: 0.4, v0: 4.0, snd: 'glass' }, 'sp-rack': { k: 'sp-rack', light: false, hw: 0.4, v0: 2.8, snd: 'wood' }, 'sp-scope': { k: 'sp-scope', light: false, hw: 0.3, v0: 4.0, snd: 'clang' }, 'nc-amps': { k: 'nc-amps', light: true, hw: 0.4, v0: 2.4, snd: 'clang' },
  lamp: { k: 'lamp', light: false, hw: 0.14, v0: 6, snd: 'clang', lamp: true, kv: 0.12, vy: 0, tv: 1.1, push: 0.3 },
};
// падение фонаря: наклон разгоняется, как у столба на петле (g · sin наклона), удар о землю — подскок на долю скорости
export const LAMP_FALL = { g: 3.2, bounce: 0.16, min: 1.4 };
// что летит из разбитого вазона: черепки и земля, листья и цветы (цвет цветов — перекраска вазона)
export const POT_BITS = { shards: [11, 0xc4693e], soil: [9, 0x5c3b26], leaves: [12, 0x3f8f3c], flower: 0xff4f9a, petals: 16 };
// сколько секунд бьёт фонтан из сбитого гидранта; через сколько предмет возвращается на место (если герой дальше BACK_R)
export const JET_T = 16, BACK_T = 55, BACK_R = 60;
// погасший фонарь (этап 12): тот же материал модели, но огни по маске в альфе текстуры (propMat, models.js) не горят ни днём, ни ночью
const OFF = new WeakMap(), GK = 'float gk = clamp((1.0 - diffuseColor.a) * 2.0, 0.0, 1.0);';
export function offMat(m) {
  let o = OFF.get(m); if (o) return o;
  o = m.clone(); const ob = m.onBeforeCompile, key = m.customProgramCacheKey ? m.customProgramCacheKey() : '';
  o.onBeforeCompile = (sh, r) => { if (ob) ob.call(o, sh, r); sh.fragmentShader = sh.fragmentShader.replace(GK, 'float gk = 0.0;'); };
  o.customProgramCacheKey = () => key + ':off'; OFF.set(m, o); return o;
}

export class Knock {
  // sprops — мелочи улиц (streetprops.js); с этапа 12 к ним добавляется второй набор — вазоны и мотороллеры (addProps)
  constructor(scene, sprops) { this.scene = scene; this.sps = [sprops]; this.ready = false; this.fly = []; this.jets = []; this.gone = []; this.count = 0; this.linked = 0; this.lastSmash = null; }
  addProps(sp) { if (sp && !this.sps.includes(sp)) { this.sps.push(sp); this.ready = false; } }
  // связать препятствия с копиями моделей: у каждого гидранта, урны, скамейки, вазона — свой круг в карте (street.js, city.js, dress.js).
  // Наборы связываются по мере того, как приходят их модели; ready — связаны все
  link() {
    if (this.ready) return true;
    for (const sp of this.sps) {
      if (!sp.on || sp.linked) continue;
      for (const S of sp.sets) {
        const tag = Object.keys(KNOCK).find(t => KNOCK[t].k === S.k); if (!tag) continue;
        S.gone = new Uint8Array(S.n);
        for (let i = 0; i < S.n; i++) {
          let best = null, bd = 0.6;
          for (const o of queryColliders(S.xs[i], S.zs[i], 1, _cq)) { if (o.t !== 1 || o.tag !== tag || o.kn) continue; const d = Math.hypot(o.x - S.xs[i], o.z - S.zs[i]); if (d < bd) { bd = d; best = o; } }
          if (best) { best.kn = { S, i, tag, sp }; this.linked++; }
        }
      }
      sp.linked = true;
    }
    this.ready = this.sps.every(sp => sp.linked); return this.ready;
  }
  // сбить предмет: o — его круг-препятствие, (vx, vz) — скорость того, кто сбил; force — сбить при любой скорости (взрыв, пуля).
  // Возвращает вид предмета ('hyd', 'bin'…), если он полетел
  hit(o, vx, vz, force = false) {
    const K = o.kn; if (!K || !K.S || o.dead) return null;
    const T = KNOCK[K.tag], v = Math.hypot(vx, vz); if (!force && v < T.v0) return null;
    const { S, i } = K; S.gone[i] = 1; K.sp.last = null; removeCollider(o);
    if (T.smash) { // вазон бьётся на месте: черепки и цветы пускает game.knocked (lastSmash — откуда и куда)
      this.lastSmash = { x: o.x, z: o.z, vx, vz, col: S.col != null ? S.col : POT_BITS.flower }; this.gone.push({ o, K, t: 0, f: null }); this.count++;
      return K.tag;
    }
    const mesh = new THREE.Mesh(S.mesh.geometry, T.lamp ? offMat(S.mesh.material) : S.mesh.material); mesh.castShadow = true; mesh.receiveShadow = true; mesh.matrixAutoUpdate = false; mesh.frustumCulled = false; // упавший фонарь не горит (этап 12)
    const p0 = new THREE.Vector3(), q0 = new THREE.Quaternion(), s0 = new THREE.Vector3(); _m.fromArray(S.mats, i * 16).decompose(p0, q0, s0);
    const nx = v > 0.1 ? vx / v : 1, nz = v > 0.1 ? vz / v : 0, k = Math.min(1, v / 14), kv = T.kv != null ? T.kv : T.light ? 0.85 : 0.45, pu = T.push != null ? T.push : 1.2;
    const f = { o, K, T, mesh, p0, q0, s0, x: p0.x, y: 0, z: p0.z, vx: vx * kv + nx * pu, vy: T.vy != null ? T.vy : T.light ? 2.6 + 3.4 * k + Math.random() : 0.8 + 1.2 * k, vz: vz * kv + nz * pu,
      ax: nz, az: -nx, tilt: 0, tv: T.tv != null ? T.tv * (1 + k) : T.light ? 5 + 7 * k : 3.2 + 2 * k, spin: 0, sv: T.lamp ? 0 : T.light ? rnd(4) : rnd(0.8), t: 0, rest: 0, out: 0, kick: 0.3 };
    this.scene.add(mesh); this.fly.push(f); this.gone.push({ o, K, t: 0, f }); this.count++;
    if (K.tag === 'hyd') this.jets.push({ x: o.x, z: o.z, t: 0, acc: 0, snd: 0 });
    this.place(f);
    return K.tag;
  }
  // прострелили гидрант: фонтан бьёт, сам он стоит на месте
  burst(o) { if (!o.kn || o.kn.tag !== 'hyd' || o.dead || this.jets.some(j => j.x === o.x && j.z === o.z)) return false; this.jets.push({ x: o.x, z: o.z, t: 0, acc: 0, snd: 0 }); this.count++; return true; }
  place(f) {
    _q.setFromAxisAngle(_p.set(f.ax, 0, f.az), f.tilt); _q2.setFromAxisAngle(_up, f.spin); _q.multiply(_q2).multiply(f.q0);
    const k = f.out > 0 ? Math.max(0, 1 - f.out / 0.4) : 1;
    f.mesh.matrix.compose(_p.set(f.x, f.p0.y + f.y + Math.abs(Math.sin(f.tilt)) * f.T.hw, f.z), _q, _s.copy(f.s0).multiplyScalar(k)); f.mesh.matrixWorldNeedsUpdate = true;
  }
  drop(f) { this.scene.remove(f.mesh); const i = this.fly.indexOf(f); if (i >= 0) this.fly.splice(i, 1); f.done = true; }
  // (hx, hz) — где герой; fx — эффекты (combat.js); say(name, x, z, k) — звук в точке; cars — настоящие машины (cars.js)
  update(dt, hx, hz, fx, say, cars) {
    for (let i = this.fly.length - 1; i >= 0; i--) {
      const f = this.fly[i]; f.t += dt;
      // сбитое не лежит под колёсами: машина, наехав, отбрасывает его дальше
      if ((f.kick -= dt) <= 0 && cars && f.y < 0.8 && !f.T.lamp) for (const c of cars) {
        if (Math.abs(c.x - f.x) > 6 || Math.abs(c.z - f.z) > 6) continue; const v = Math.hypot(c.vx, c.vz); if (v < 1.2) continue;
        const sx = Math.sin(c.a), sz = Math.cos(c.a), dx = f.x - c.x, dz = f.z - c.z, fw = dx * sx + dz * sz, lt = dx * sz - dz * sx;
        if (Math.abs(fw) > c.len / 2 + 0.35 || Math.abs(lt) > c.wid / 2 + 0.3) continue;
        const side = lt >= 0 ? 1 : -1; f.vx = c.vx * 1.05 + sz * side * 1.6; f.vz = c.vz * 1.05 - sx * side * 1.6; f.vy = 1.2 + Math.min(3, v * 0.2); f.tv = 3 + v * 0.5; f.sv = rnd(3);
        f.ax = f.vz / (Math.hypot(f.vx, f.vz) || 1); f.az = -f.vx / (Math.hypot(f.vx, f.vz) || 1); f.tilt = 0; f.rest = 0; f.out = 0; f.kick = 0.3; f.y = Math.max(f.y, 0.02);
        if (say) say(f.T.snd === 'glass' ? 'clang' : f.T.snd, f.x, f.z, 0.5); break;
      }
      if (f.out > 0) { f.out += dt; if (f.out >= 0.4) this.drop(f); else this.place(f); continue; }
      if (f.rest > 0) { f.rest += dt; if (f.rest > 45) f.out = 1e-6; else if (Math.hypot(f.x - hx, f.z - hz) > BACK_R + 8) this.drop(f); continue; }
      if (f.T.lamp) { // фонарь валится вокруг основания: наклон разгоняется, о землю — подскок, потом лежит
        const e = Math.exp(-dt * 4); f.x += f.vx * dt; f.z += f.vz * dt; f.vx *= e; f.vz *= e;
        f.tv += LAMP_FALL.g * Math.sin(Math.max(0.12, f.tilt)) * dt; f.tilt += f.tv * dt;
        if (f.tilt >= Math.PI / 2) {
          f.tilt = Math.PI / 2;
          if (!f.bounced && f.tv > LAMP_FALL.min) { f.bounced = true; f.tv = -f.tv * LAMP_FALL.bounce; if (say) say('thud', f.x, f.z, 0.8); if (fx) fx.dust(f.x + f.az * -2.5, f.z + f.ax * 2.5, 0.8); }
          else { f.tv = 0; f.rest = 1e-6; }
        }
        this.place(f); continue;
      }
      const ox = f.x, oz = f.z;
      f.vy -= 18 * dt; f.x += f.vx * dt; f.y += f.vy * dt; f.z += f.vz * dt; f.tilt += f.tv * dt; f.spin += f.sv * dt;
      if (rayHit(ox, oz, f.x, f.z, true) < 1) { f.x = ox; f.z = oz; f.vx *= -0.3; f.vz *= -0.3; } // в стену — отскок
      if (f.y <= 0) {
        if (surfaceR(f.x, f.z) === 'water') { if (fx) fx.splash(f.x, f.z); if (say) say('splash', f.x, f.z, 0.7); this.drop(f); continue; }
        f.y = 0;
        if (f.vy < -2.2) { f.vy = -f.vy * 0.32; f.vx *= 0.6; f.vz *= 0.6; f.tv *= 0.6; f.sv *= 0.5; if (say) say('thud', f.x, f.z, 0.5); if (fx) fx.dust(f.x, f.z, 0.6); }
        else {
          f.vy = 0; const k = Math.exp(-dt * 5); f.vx *= k; f.vz *= k; f.sv *= k; f.tv *= Math.exp(-dt * 8);
          // на земле предмет ложится на бок: угол тянется к ближайшему «лежачему» положению
          const lie = (Math.floor(f.tilt / Math.PI) + 0.5) * Math.PI; f.tilt += (lie - f.tilt) * Math.min(1, dt * 9);
          if (Math.abs(lie - f.tilt) < 0.03 && f.vx * f.vx + f.vz * f.vz < 0.04) { f.tilt = lie; f.rest = 1e-6; }
        }
      }
      this.place(f);
    }
    // фонтаны из сбитых гидрантов
    for (let i = this.jets.length - 1; i >= 0; i--) {
      const j = this.jets[i]; j.t += dt; if (j.t > JET_T) { this.jets.splice(i, 1); continue; }
      if (!fx || Math.hypot(j.x - hx, j.z - hz) > 70) continue;
      const k = Math.min(1, j.t / 0.5) * Math.min(1, (JET_T - j.t) / 3); // набирает силу за полсекунды, к концу слабеет
      if (j.t - dt <= 0) fx.wetSpot(j.x, j.z);
      j.acc += dt * 60 * (0.35 + 0.65 * k) * fx.q;
      while (j.acc >= 1) { j.acc -= 1; fx.jet(j.x, j.z, k); }
      if ((j.snd -= dt) <= 0) { j.snd = 0.42; if (say) say('gush', j.x, j.z, k); }
    }
    // сбитое возвращается на место, когда прошло время и герой далеко
    for (let i = this.gone.length - 1; i >= 0; i--) {
      const g = this.gone[i]; g.t += dt;
      if (g.t < BACK_T || Math.hypot(g.o.x - hx, g.o.z - hz) < BACK_R) continue;
      if (g.f && !g.f.done) this.drop(g.f);
      g.K.S.gone[g.K.i] = 0; g.K.sp.last = null; addCircle(g.o.x, g.o.z, g.o.r, g.o.tag, g.o.y0, g.o.y1).kn = g.K; this.gone.splice(i, 1);
      if (this.onBack) this.onBack(g.K.tag, g.o); // снова на месте: фонарь загорается (этап 12)
    }
  }
  // всё на места (новая игра)
  reset() {
    for (const f of [...this.fly]) this.drop(f);
    for (const g of this.gone) { g.K.S.gone[g.K.i] = 0; g.K.sp.last = null; addCircle(g.o.x, g.o.z, g.o.r, g.o.tag, g.o.y0, g.o.y1).kn = g.K; if (this.onBack) this.onBack(g.K.tag, g.o); }
    this.gone.length = 0; this.jets.length = 0;
  }
}

// ---------- ящики с фруктами и грузы ----------
// r — круг-препятствие; что летит при разрушении: planks — доски [сколько, цвет, плоские ли (картон)], balls — [сколько, цвет, поперечник],
// juice — цвет брызг
const WOOD = C.wood || 0xc48f63, CARD = 0xcda676;
const fruitKind = (col, col2) => ({ r: 0.52, planks: [8, WOOD], balls: [18, col, 0.23], juice: col, col, col2, build: (b, R) => fruitStack(b, R, col, col2) }); // фрукты в полёте чуть крупнее, чем в ящике: их должно быть видно и из машины
function fruitStack(b, R, col, col2) {
  crate(b, 0, 0, 0, 0.86, 0.44, 0.62, WOOD, 0);
  crate(b, 0.02, 0.44, 0.01, 0.78, 0.26, 0.56, shade(WOOD, 1.08), 0.1);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) b.ball(-0.27 + i * 0.18 + R() * 0.02, 0.74 + R() * 0.03, -0.17 + j * 0.17, 0.095, 0.095, 0.095, R() < 0.8 ? col : col2, { ws: 6, hs: 4 });
  for (let i = 0; i < 3; i++) b.ball(-0.18 + i * 0.18, 0.86, -0.06 + (i % 2) * 0.12, 0.09, 0.09, 0.09, col, { ws: 6, hs: 4 });
}
export const CRATE_KINDS = {
  orange: fruitKind(0xff9a2e, 0xf07a1c), tomato: fruitKind(0xe8432e, 0xc8301e), lime: fruitKind(0x9bd13a, 0x79b02a), lemon: fruitKind(0xffd83a, 0xf0bc20),
  melon: { r: 0.56, planks: [8, WOOD], balls: [6, 0x3f9a46, 0.36], bits: [14, 0xf0525a], juice: 0xf0525a,
    build: (b) => { crate(b, 0, 0, 0, 0.92, 0.42, 0.7, WOOD, 0); for (const [x, z, s] of [[-0.24, -0.12, 1], [0.2, -0.1, 0.92], [-0.02, 0.16, 1.05]]) b.ball(x, 0.42 + 0.19 * s, z, 0.2 * s, 0.19 * s, 0.2 * s, 0x3f9a46, { ws: 7, hs: 5, col2: 0x2f7a3a }); } },
  crate: { r: 0.62, planks: [14, WOOD], port: true,
    build: (b, R) => { crate(b, 0, 0, 0, 1.0, 0.72, 0.9, WOOD, 0); crate(b, 0.06, 0.72, -0.04, 0.7, 0.5, 0.66, shade(WOOD, 0.9), 0.3 + R() * 0.4); } },
  boxes: { r: 0.58, planks: [10, CARD, true], port: true,
    build: (b, R) => { b.box(0, 0, 0, 0.8, 0.5, 0.62, CARD, { top: shade(CARD, 0.86) }); b.at(0.05, 0.5, 0.02, 0.35 + R() * 0.3); b.box(0, 0, 0, 0.6, 0.4, 0.5, shade(CARD, 1.06), { top: shade(CARD, 0.9) }); b.pop(); b.at(-0.5, 0, 0.36, -0.4); b.box(0, 0, 0, 0.46, 0.34, 0.4, shade(CARD, 0.94), { top: shade(CARD, 0.8) }); b.pop(); } },
};
const MARKET = ['orange', 'tomato', 'melon', 'lemon', 'lime', 'orange', 'melon', 'tomato'];
export const CRATE_BACK = 75; // через сколько секунд разбитое появляется снова (если герой далеко)

export class Crates {
  constructor(scene) {
    this.scene = scene; this.items = []; this.sets = {}; this.count = 0; this.mat = makeMain();
  }
  // расставить: рыночная улочка и порт. avoid — точки, рядом с которыми ничего не ставим: [x, z, радиус]
  build(avoid = []) {
    const R = rng(7341), spots = [];
    const clear = (x, z, r, gap = 1.5) => {
      for (const o of queryColliders(x, z, r + 2, _cq)) {
        if (o.t === 1) { if (Math.hypot(o.x - x, o.z - z) < o.r + r) return false; }
        else if (o.t === 0) { const px = Math.max(o.x0, Math.min(o.x1, x)), pz = Math.max(o.z0, Math.min(o.z1, z)); if (Math.hypot(px - x, pz - z) < r) return false; }
        else { const ux = o.x1 - o.x0, uz = o.z1 - o.z0, t = Math.max(0, Math.min(1, ((x - o.x0) * ux + (z - o.z0) * uz) / (ux * ux + uz * uz || 1))); if (Math.hypot(o.x0 + ux * t - x, o.z0 + uz * t - z) < r + o.r) return false; }
      }
      for (const a of avoid) if (Math.hypot(a[0] - x, a[1] - z) < a[2] + r) return false;
      for (const s of spots) if (Math.hypot(s.x - x, s.z - z) < gap) return false;
      // разбег и приземление трамплинов — свободны
      for (const q of RAMPS) { const dx = x - q.x, dz = z - q.z, f = dx * q.fx + dz * q.fz, l = dx * q.fz - dz * q.fx; if (Math.abs(l) < 6 && f > -95 && f < 80) return false; } // разбег — 95 м (этап 12: раньше 70 — ящик мог встать в начале разбега)
      return true;
    };
    // рынок: по обе стороны улочки, перед прилавками; середина свободна — там ходят люди
    for (const b of blocks) {
      if (!b.lane) continue; const L = b.lane; let k = 0;
      for (let x = L.x0 + 7.5; x < L.x1 - 7; x += 3.1 + R() * 1.2, k++) {
        const side = k % 2 ? 1 : -1, z = L.z + side * (2.15 + R() * 0.95), a = R() * 0.5 - 0.25 + (side > 0 ? Math.PI : 0);
        const dx = [0, 1.3, -1.3].find(u => clear(x + u, z, 0.6)); // место занято (продавец, этап 12) — ящик чуть в сторону
        if (dx !== undefined) spots.push({ kind: MARKET[k % MARKET.length], x: x + dx, z, a });
      }
    }
    // порт и причал: груз стоит кучками по два-четыре места там, где свободно
    for (const [P, n] of [[PORT, 11], [DOCK, 5]]) {
      for (let i = 0, tries = 0; i < n && tries < n * 40; tries++) {
        const x = P.x0 + 5 + R() * (P.x1 - P.x0 - 10), z = P.z0 + 5 + R() * (P.z1 - P.z0 - 10);
        if (surfaceR(x, z) !== 'yard' || !clear(x, z, 2.6, 9)) continue;
        const kind = R() < 0.6 ? 'crate' : 'boxes', m = 2 + R.int(0, 2), a0 = R() * 6.28; i++;
        spots.push({ kind, x, z, a: R() * 6.28 });
        for (let k = 1; k < m; k++) { const a = a0 + k * 2.1 + R() * 0.5, d = 1.3 + R() * 0.45, px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d; if (surfaceR(px, pz) === 'yard' && clear(px, pz, 0.7, 1.2)) spots.push({ kind: R() < 0.75 ? kind : kind === 'crate' ? 'boxes' : 'crate', x: px, z: pz, a: R() * 6.28 }); }
      }
    }
    // по копии на место: виды рисуются пачками
    const by = {}; for (const s of spots) (by[s.kind] = by[s.kind] || []).push(s);
    for (const [kind, list] of Object.entries(by)) {
      const K = CRATE_KINDS[kind], b = new Batch(); K.build(b, rng(kind.length * 977 + 5));
      const mesh = new THREE.InstancedMesh(b.build(), this.mat, list.length); mesh.castShadow = true; mesh.receiveShadow = true; mesh.frustumCulled = false; mesh.name = 'crates:' + kind; this.scene.add(mesh);
      this.sets[kind] = mesh;
      list.forEach((s, i) => {
        const it = { kind, K, x: s.x, z: s.z, a: s.a, y: groundY(s.x, s.z) + 0.01, i, mesh, alive: true, t: 0, col: null };
        it.m = new THREE.Matrix4().compose(new THREE.Vector3(it.x, it.y, it.z), new THREE.Quaternion().setFromAxisAngle(_up, it.a), new THREE.Vector3(1, 1, 1));
        mesh.setMatrixAt(i, it.m); this.stand(it); this.items.push(it);
      });
      mesh.instanceMatrix.needsUpdate = true;
    }
    return this.items.length;
  }
  stand(it) { it.alive = true; it.col = addCircle(it.x, it.z, it.K.r, 'crate'); it.col.kn = { crate: it }; it.mesh.setMatrixAt(it.i, it.m); it.mesh.instanceMatrix.needsUpdate = true; }
  // разбить: (vx, vz) — куда и с какой силой летят обломки
  smash(it, vx, vz, fx) {
    if (!it.alive) return false;
    it.alive = false; it.t = 0; if (it.col) { removeCollider(it.col); it.col = null; }
    it.mesh.setMatrixAt(it.i, _zero); it.mesh.instanceMatrix.needsUpdate = true; this.count++;
    if (fx) fx.crateBurst(it.x, it.y, it.z, vx, vz, it.K);
    return true;
  }
  // ближайший целый ящик к точке (не дальше r)
  near(x, z, r) { let best = null, bd = r; for (const it of this.items) { if (!it.alive) continue; const d = Math.hypot(it.x - x, it.z - z) - it.K.r; if (d < bd) { bd = d; best = it; } } return best; }
  // (hx, hz) — где герой; cars — машины потока: те, что несутся напролом, тоже ломают
  update(dt, hx, hz, cars, fx, onSmash) {
    this.acc = (this.acc || 0) + dt;
    const check = this.acc > 0.1; if (check) this.acc = 0;
    for (const it of this.items) {
      if (!it.alive) { it.t += dt; if (it.t > CRATE_BACK && Math.hypot(it.x - hx, it.z - hz) > 62) this.stand(it); continue; }
      if (!check || !cars || Math.abs(it.x - hx) > 70 || Math.abs(it.z - hz) > 70) continue;
      for (const c of cars) {
        if (Math.abs(c.x - it.x) > 4 || Math.abs(c.z - it.z) > 4 || !(c.v > 1.5)) continue;
        const fx_ = Math.sin(c.a), fz_ = Math.cos(c.a), dx = it.x - c.x, dz = it.z - c.z, f = dx * fx_ + dz * fz_, l = dx * fz_ - dz * fx_;
        if (Math.abs(f) < (c.len || 4.4) / 2 + it.K.r && Math.abs(l) < (c.wid || 1.8) / 2 + it.K.r) { if (this.smash(it, fx_ * c.v, fz_ * c.v, fx) && onSmash) onSmash(it); break; }
      }
    }
  }
  reset() { for (const it of this.items) if (!it.alive) this.stand(it); }
}
