// Птицы (этап 6): пеликаны летают клином над заливом и отдыхают на пирсе у пляжа, чайки сидят на краю причалов порта
// и кружат над портом и пирсом, белые голуби клюют на рыночной улочке и вспархивают, когда рядом пробегает герой
// или звучит выстрел (концепт 02). Модели — из «Такси» (fa-*): крылья машут шейдером, птицы рисуются копиями.
import * as THREE from 'three';
import { blocks, BEACH, LANDS, CURB, groundY } from './map.js';

// пеликаны: n всего, fly — летают клином (остальные всё время на пирсе), h — высота полёта, v — скорость, м/с
export const PELICANS = { n: 7, fly: 5, h: 14, v: 9, loop: [[-45, -230], [200, -230], [218, -120], [218, 120], [200, 250], [-45, 250], [-58, 120], [-58, -120]] };
// чайки: sit — сколько сидит в порту и на пирсе, rings — где кружат [x, z, радиус, высота], fly — сколько в воздухе
export const GULLS = { sit: 14, fly: 6, v: 5.5, rings: [[-110, 300, 20, 11], [430, -76, 18, 10], [80, 236, 16, 12.5]] };
// голуби на рынке: n, scare — с какого расстояния вспархивают от героя (бегом — вдвое дальше), sc — масштаб модели чайки
export const PIGEONS = { n: 14, scare: 3.2, sc: 0.55, fly: [3.5, 6.5], h: [4, 8] };

const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
// птица в полёте (крылья вдоль X): у каждой точки крыла вес изгиба aWing, угол взмаха у каждой птицы свой — aFlap
function flapGeo(geo, W, n) {
  const g = geo.clone(), P = g.attributes.position, N = P.count;
  let ys = 0, cn = 0; for (let i = 0; i < N; i++) if (Math.abs(P.getX(i)) < W * 0.08) { ys += P.getY(i); cn++; }
  g.translate(0, -(cn ? ys / cn : 0), 0);
  const w = new Float32Array(N); for (let i = 0; i < N; i++) { const x = P.getX(i); w[i] = Math.sign(x) * sstep(0.1, 0.62, Math.abs(x) / (W / 2)); }
  g.setAttribute('aWing', new THREE.BufferAttribute(w, 1));
  const flap = new THREE.InstancedBufferAttribute(new Float32Array(n), 1); flap.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aFlap', flap);
  return g;
}
function flapMat(base, key) {
  const m = base.clone(), prev = base.onBeforeCompile;
  m.onBeforeCompile = (sh, r) => {
    if (prev) prev.call(m, sh, r);
    const rot = (v) => `{ float a = aFlap * aWing; float c = cos(a), s = sin(a); ${v}.xy = vec2(${v}.x * c - ${v}.y * s, ${v}.x * s + ${v}.y * c); }`;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aWing; attribute float aFlap;')
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n' + rot('objectNormal')).replace('#include <begin_vertex>', '#include <begin_vertex>\n' + rot('transformed'));
  };
  m.customProgramCacheKey = () => key; m.side = THREE.DoubleSide;
  return m;
}
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _t = new THREE.Vector3(), ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
function inst(scene, geo, mat, n, shadow = false) {
  const m = new THREE.InstancedMesh(geo, mat, n); m.frustumCulled = false; m.renderOrder = 2; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.castShadow = shadow;
  for (let i = 0; i < n; i++) m.setMatrixAt(i, ZERO); scene.add(m); return m;
}
const setM = (mesh, i, x, y, z, yaw, pitch = 0, roll = 0, sc = 1) => { _e.set(pitch, yaw, roll, 'YXZ'); _q.setFromEuler(_e); _m.compose(_p.set(x, y, z), _q, _s.set(sc, sc, sc)); mesh.setMatrixAt(i, _m); };

export class Birds {
  constructor(scene) {
    this.scene = scene; this.on = false; this.t = 0; this.scares = 0; this.flights = 0;
    // пирс у пляжа (его место — в списке пристроек) и края причалов порта
    const pier = LANDS.find(l => l.id === 'pier'), dock = LANDS.find(l => l.id === 'dock'), port = LANDS.find(l => l.id === 'port');
    this.roost = []; // где сидят пеликаны: [x, y, z, куда смотрит]
    if (pier) for (let i = 0; i < PELICANS.n; i++) { const x = pier.x1 - 1.2 - (i % 4) * 2.3, z = i % 2 ? pier.z0 + 0.5 : pier.z1 - 0.5; this.roost.push([x, groundY(x, z), z, i % 2 ? Math.PI : 0]); }
    this.gs = []; // где сидят чайки
    const edge = (x0, z0, x1, z1, n) => { for (let i = 0; i < n; i++) { const t = (i + 0.5) / n, x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t; this.gs.push([x, groundY(x, z) + 0.02, z, Math.random() * 6.28]); } };
    if (dock) { edge(dock.x0 + 0.5, dock.z1 - 0.5, dock.x1 - 0.5, dock.z1 - 0.5, 4); edge(dock.x1 - 0.5, dock.z0 + 8, dock.x1 - 0.5, dock.z1 - 4, 3); }
    if (port) edge(port.x0 + 20, port.z1 - 0.5, port.x1 - 6, port.z1 - 0.5, 4);
    if (pier) edge(pier.x0 + 3, pier.z1 - 0.4, pier.x1 - 12, pier.z1 - 0.4, GULLS.sit - this.gs.length);
    // голуби: рыночная улочка (blocks.lane — пишет plan.js)
    const lane = blocks.find(b => b.lane); this.lane = lane ? lane.lane : null;
    this.pg = [];
    if (this.lane) for (let i = 0; i < PIGEONS.n; i++) this.pg.push(this.spot({ st: 'ground', k: i, t: 0 }));
    this.loopCurve = new THREE.CatmullRomCurve3(PELICANS.loop.map(([x, z]) => new THREE.Vector3(x, 0, z)), true, 'centripetal'); this.loopL = this.loopCurve.getLength();
  }
  // новое место голубя на улочке (подальше от героя, если он задан)
  spot(b, hx = 1e9, hz = 1e9) {
    const L = this.lane; let x = 0, z = 0;
    for (let k = 0; k < 8; k++) { x = L.x0 + 6 + Math.random() * (L.x1 - L.x0 - 12); z = L.z + (Math.random() * 2 - 1) * 1.9; if (Math.hypot(x - hx, z - hz) > 9) break; }
    b.x = b.tx = x; b.z = b.tz = z; b.y = CURB + 0.02; b.yaw = Math.random() * 6.28; b.peck = Math.random() * 6; return b;
  }
  // модели пришли: get — models.js model
  useModels(get) {
    if (this.on) return false;
    const gs = get('fa-gull'), gf = get('fa-gull-fly'), ps = get('fa-pelican'), pf = get('fa-pelican-fly');
    if (!gs || !gf || !ps || !pf) return false;
    const s = this.scene;
    this.pelSit = inst(s, ps.geo, ps.mat, PELICANS.n, true); { const g = flapGeo(pf.geo, pf.meta.W, PELICANS.n); this.pelFlap = g.attributes.aFlap; this.pelFly = inst(s, g, flapMat(pf.mat, 'pelicanFly'), PELICANS.n); }
    this.gullSit = inst(s, gs.geo, gs.mat, this.gs.length, true); { const g = flapGeo(gf.geo, gf.meta.W, GULLS.fly); this.gullFlap = g.attributes.aFlap; this.gullFly = inst(s, g, flapMat(gf.mat, 'gullFly'), GULLS.fly); }
    this.gs.forEach((q, i) => setM(this.gullSit, i, q[0], q[1], q[2], q[3])); this.gullSit.instanceMatrix.needsUpdate = true;
    if (this.pg.length) { this.pgSit = inst(s, gs.geo, gs.mat, this.pg.length, true); const g = flapGeo(gf.geo, gf.meta.W, this.pg.length); this.pgFlap = g.attributes.aFlap; this.pgFly = inst(s, g, flapMat(gf.mat, 'gullFly'), this.pg.length); }
    this.pel = []; for (let i = 0; i < PELICANS.n; i++) { const r = this.roost[i] || [0, 0, 0, 0]; this.pel.push({ x: r[0], y: r[1], z: r[2], yaw: r[3], roll: 0 }); }
    this.on = true; return true;
  }
  // испуг: голуби в радиусе r от точки вспархивают (выстрел, взрыв)
  scare(x, z, r) { if (!this.on) return 0; let n = 0; for (const b of this.pg) if (b.st === 'ground' && Math.hypot(b.x - x, b.z - z) < r) { this.takeOff(b, x, z); n++; } if (n) this.scares++; return n; }
  takeOff(b, fx, fz) {
    const a = Math.atan2(b.x - fx, b.z - fz) + (Math.random() - 0.5) * 1.2, d = 6 + Math.random() * 6;
    b.st = 'fly'; b.t = 0; b.T = PIGEONS.fly[0] + Math.random() * (PIGEONS.fly[1] - PIGEONS.fly[0]); b.h = PIGEONS.h[0] + Math.random() * (PIGEONS.h[1] - PIGEONS.h[0]);
    b.sx = b.x; b.sz = b.z; b.mx = b.x + Math.sin(a) * d; b.mz = b.z + Math.cos(a) * d; this.spot(b, fx, fz); b.tx = b.x; b.tz = b.z; b.x = b.sx; b.z = b.sz; this.flights++;
  }
  // night 0…1; hx, hz, run — где герой и бежит ли он
  update(dt, night, hx, hz, run) {
    if (!this.on) return; this.t += dt; const t = this.t;
    // пеликаны: днём — клином по кругу над заливом, ночью — на пирсе
    const sitAll = this.sitAll = night > 0.6, u0 = (t * PELICANS.v / this.loopL) % 1;
    for (let i = 0; i < PELICANS.n; i++) {
      const b = this.pel[i], r = this.roost[i] || [b.x, b.y, b.z, b.yaw];
      if (sitAll || i >= PELICANS.fly) { b.x = r[0]; b.y = r[1]; b.z = r[2]; setM(this.pelSit, i, r[0], r[1], r[2], r[3] + 0.3 * Math.sin(t * 0.3 + i) * (Math.sin(t * 0.1 + i) > 0.6 ? 1 : 0)); this.pelFly.setMatrixAt(i, ZERO); continue; }
      const back = [0, 2.6, 2.6, 5.2, 5.2][i] / this.loopL, side = [0, -2.6, 2.6, -5.2, 5.2][i], u = (u0 - back + 1) % 1, p = this.loopCurve.getPointAt(u, _p), tg = this.loopCurve.getTangentAt(u, _t);
      const x = p.x - tg.z * side, z = p.z + tg.x * side, y = PELICANS.h + 1.2 * Math.sin(t * 0.5 + i * 1.3), yaw = Math.atan2(tg.x, tg.z), cyc = (t + i * 0.35) % 4.2;
      setM(this.pelFly, i, x, y, z, yaw, 0, -0.15 * Math.sin(t * 0.2)); this.pelSit.setMatrixAt(i, ZERO);
      this.pelFlap.array[i] = cyc < 1.8 ? 0.5 * Math.sin(2 * Math.PI * 1.25 * cyc) : 0.06;
    }
    this.pelSit.instanceMatrix.needsUpdate = true; this.pelFly.instanceMatrix.needsUpdate = true; this.pelFlap.needsUpdate = true;
    // чайки в воздухе: круги своей высоты; ночью — на краях причалов
    const R = GULLS.rings;
    for (let i = 0; i < GULLS.fly; i++) {
      if (night > 0.7) { this.gullFly.setMatrixAt(i, ZERO); continue; }
      const [cx, cz, r, h] = R[i % R.length], dir = i % 2 ? 1 : -1, a = t * dir * GULLS.v / r + i * 2.1, cyc = (t + i * 0.7) % 3.4;
      setM(this.gullFly, i, cx + Math.cos(a) * r, h + 1.4 * Math.sin(t * 0.4 + i * 1.7), cz + Math.sin(a) * r, Math.atan2(-Math.sin(a) * dir, Math.cos(a) * dir), 0, dir * 0.3);
      this.gullFlap.array[i] = cyc < 1.2 ? 0.55 * Math.sin(2 * Math.PI * 2.2 * cyc) : 0.05;
    }
    this.gullFly.instanceMatrix.needsUpdate = true; this.gullFlap.needsUpdate = true;
    // голуби: клюют, подпрыгивают; рядом герой — вспархивают, облетают круг и садятся в другом месте улочки; ночью их нет
    if (!this.pgSit) return;
    const sc = PIGEONS.sc, far = night > 0.75, rr = PIGEONS.scare * (run ? 2 : 1);
    for (let i = 0; i < this.pg.length; i++) {
      const b = this.pg[i];
      if (far) { this.pgSit.setMatrixAt(i, ZERO); this.pgFly.setMatrixAt(i, ZERO); continue; }
      if (b.st === 'ground') {
        if (Math.hypot(b.x - hx, b.z - hz) < rr) { this.takeOff(b, hx, hz); this.scares++; }
        else {
          b.peck += dt; const hop = b.peck % 5.5 < 0.25 ? Math.sin(b.peck % 5.5 / 0.25 * Math.PI) * 0.08 : 0; // изредка подпрыгивают
          if (b.peck % 5.5 < 0.25) { b.x += Math.sin(b.yaw) * dt * 1.2; b.z += Math.cos(b.yaw) * dt * 1.2; }
          { const L = this.lane; if (b.x < L.x0 + 3 || b.x > L.x1 - 3 || Math.abs(b.z - L.z) > 2.1) { b.x = clamp(b.x, L.x0 + 3, L.x1 - 3); b.z = clamp(b.z, L.z - 2.1, L.z + 2.1); b.yaw = Math.atan2((L.x0 + L.x1) / 2 - b.x, L.z - b.z); } } // за край улочки не уходят: разворачиваются к середине
          if (b.peck > 11) { b.peck = 0; b.yaw += (Math.random() - 0.5) * 2; }
          const nod = Math.max(0, Math.sin(b.peck * 4.2)) * 0.32; // клюёт: наклон к земле
          setM(this.pgSit, i, b.x, b.y + hop, b.z, b.yaw, nod, 0, sc); this.pgFly.setMatrixAt(i, ZERO); continue;
        }
      }
      // полёт: от места взлёта через точку mx, mz вверх и к новому месту
      b.t += dt; const k = clamp(b.t / b.T, 0, 1), k1 = 1 - k;
      const x = k1 * k1 * b.sx + 2 * k1 * k * b.mx + k * k * b.tx, z = k1 * k1 * b.sz + 2 * k1 * k * b.mz + k * k * b.tz, y = CURB + Math.sin(Math.PI * k) * b.h;
      const dx = 2 * k1 * (b.mx - b.sx) + 2 * k * (b.tx - b.mx), dz = 2 * k1 * (b.mz - b.sz) + 2 * k * (b.tz - b.mz);
      if (k >= 1) { b.st = 'ground'; b.x = b.tx; b.z = b.tz; b.y = CURB + 0.02; b.yaw = Math.atan2(dx, dz); b.peck = 0.3; this.pgFly.setMatrixAt(i, ZERO); continue; }
      setM(this.pgFly, i, x, y, z, Math.atan2(dx, dz), -0.25 * Math.cos(Math.PI * k), 0, sc); this.pgSit.setMatrixAt(i, ZERO);
      this.pgFlap.array[i] = 0.6 * Math.sin(t * (k < 0.25 ? 22 : 15) + i);
    }
    this.pgSit.instanceMatrix.needsUpdate = true; this.pgFly.instanceMatrix.needsUpdate = true; this.pgFlap.needsUpdate = true;
  }
  // для проверок
  get pigeonsUp() { return this.pg.filter(b => b.st === 'fly').length; }
  get pelicansFlying() { return this.on && !this.sitAll ? Math.min(PELICANS.fly, this.pel.length) : 0; }
}
void BEACH;
