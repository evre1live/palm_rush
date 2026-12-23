// Мелочи езды: следы и дым шин в заносе, искры при ударе, дымок из-под капота у битой машины.
import * as THREE from 'three';
import { surfaceR, CURB, WATER_Y, groundY, NZ, levelY } from './map.js';
import { U, addKeepA } from './gfx.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const NQ = 900; // звеньев следа в запасе: старые затираются новыми

// облачка-точки: дым (обычное смешение) и искры (сложение, падают).
// o.g — своё ускорение падения (брызги воды: обычное смешение, но падают); o.hold — точка не тает сразу, а держится почти всю жизнь
// и гаснет в конце (след от пули); o.streak — капля вытянута вдоль полёта (брызги из-под лодки).
// Облачко не проваливается под землю: пол — у дороги; у того, что родилось у воды (ниже −1 м), пол — её гладь. Раньше пол был один на всех,
// и брызги гидроцикла поднимало с воды на высоту тротуара — серые шары висели в воздухе
export class Puffs {
  constructor(scene, n, add, o = {}) {
    this.n = n; this.i = 0;
    const g = this.geo = new THREE.BufferGeometry();
    const A = (k, size) => { const a = new THREE.BufferAttribute(new Float32Array(n * size), size); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, a); return a; };
    this.p = A('position', 3); this.v = A('aV', 3); this.b = A('aB', 2); this.s = A('aS', 2); this.c = A('aC', 4); this.gy = A('aG', 1); this.soft = !add && !o.streak && !o.hold; // soft — облачко тает у земли, а не срезано ею по линейке (этап 26)
    for (let i = 0; i < n; i++) this.b.setXY(i, -1e6, 1);
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uT: { value: 0 }, uPx: { value: 30 }, uG: { value: o.g != null ? o.g : add ? 9 : 0 }, uLit: { value: 1 }, uPersp: { value: 0 }, uHold: { value: o.hold ? 1 : 0 }, uStreak: { value: o.streak ? 1 : 0 }, uSoft: { value: this.soft ? 1 : 0 } },
      vertexShader: `attribute vec3 aV; attribute vec2 aB; attribute vec2 aS; attribute vec4 aC; attribute float aG; uniform float uT; uniform float uPx; uniform float uG; uniform float uLit; uniform float uPersp; uniform float uHold; uniform float uStreak; varying vec4 vC; varying vec3 vDr; varying vec3 vG;
void main(){ float age = uT - aB.x, k = clamp(age / aB.y, 0.0, 1.0), live = step(0.0, age) * step(age, aB.y);
  vec3 p = position + aV * age * (1.0 - 0.4 * k); p.y -= 0.5 * uG * age * age; p.y = max(p.y, position.y < -1.0 ? ${(WATER_Y + 0.04).toFixed(2)} : aG + 0.04);
  vC = vec4(aC.rgb * uLit, aC.a * live * mix((1.0 - k) * smoothstep(0.0, 0.1, k), 1.0 - smoothstep(0.8, 1.0, k), uHold));
  vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = max(1.0, mix(aS.x, aS.y, sqrt(k)) * uPx / (uPersp > 0.5 ? max(0.6, -mv.z) : 1.0)) * live; vDr = vec3(1.0, 0.0, 1.0); { float s = mix(aS.x, aS.y, sqrt(k)); vG = vec3(p.y - aG, s * viewMatrix[1][1], 0.06 + s * 0.3); }
  if (uStreak > 0.5) { vec3 w = aV * (1.0 - 0.8 * k); w.y -= uG * age; vec3 q = mat3(modelViewMatrix) * w; float l = length(q.xy); vDr = vec3(l > 0.01 ? q.xy / l : vec2(0.0, 1.0), 1.0 + min(l * 0.35, 2.2)); gl_PointSize *= vDr.z; } }`, // с перспективой — меньше вдали
      fragmentShader: `varying vec4 vC; varying vec3 vDr; varying vec3 vG; uniform float uSoft; void main(){ vec2 q = vec2(gl_PointCoord.x - 0.5, 0.5 - gl_PointCoord.y); q = vec2(dot(q, vDr.xy), (q.y * vDr.x - q.x * vDr.y) * vDr.z); float a = smoothstep(0.5, 0.1, length(q)); if (uSoft > 0.5) a *= smoothstep(0.0, vG.z, vG.x + (0.5 - gl_PointCoord.y) * vG.y); if (a * vC.a < 0.004) discard; gl_FragColor = vec4(vC.rgb, vC.a * a);
#include <colorspace_fragment>
}`,
      transparent: true, depthWrite: false, toneMapped: false, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    if (add) addKeepA(this.mat);
    this.pts = new THREE.Points(g, this.mat); this.pts.frustumCulled = false; this.pts.renderOrder = add ? 9 : 4; scene.add(this.pts);
  }
  add(t, x, y, z, vx, vy, vz, life, s0, s1, r, g, b, a) {
    const i = this.i; this.i = (i + 1) % this.n;
    this.p.setXYZ(i, x, y, z); this.v.setXYZ(i, vx, vy, vz); this.b.setXY(i, t, life); this.s.setXY(i, s0, s1); this.c.setXYZW(i, r, g, b, a); this.gy.setX(i, y < -1 ? WATER_Y : this.soft || z < NZ ? groundY(x, z, y) : 0);
    this.dirty = true;
  }
  flush(t, px, lit, persp = false) { this.mat.uniforms.uT.value = t; this.mat.uniforms.uPx.value = px; this.mat.uniforms.uLit.value = lit; this.mat.uniforms.uPersp.value = persp ? 1 : 0; if (this.dirty) { this.dirty = false; for (const a of [this.p, this.v, this.b, this.s, this.c, this.gy]) a.needsUpdate = true; } }
}

export class DriveFx {
  constructor(scene) {
    this.t = 0; this.q = 0; this.last = [null, null, null, null]; this.acc = [0, 0, 0, 0]; this.hoodAcc = 0; this.count = { marks: 0, puffs: 0, sparks: 0 };
    // следы шин: лента из четырёхугольников, каждый помнит, когда появился, и со временем бледнеет
    const g = new THREE.BufferGeometry(), idx = new Uint16Array(NQ * 6);
    for (let i = 0; i < NQ; i++) idx.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3], i * 6);
    this.mp = new THREE.BufferAttribute(new Float32Array(NQ * 12), 3); this.mm = new THREE.BufferAttribute(new Float32Array(NQ * 8), 2);
    this.mp.setUsage(THREE.DynamicDrawUsage); this.mm.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < NQ * 4; i++) this.mm.setXY(i, -1e6, 0);
    g.setAttribute('position', this.mp); g.setAttribute('aM', this.mm); g.setIndex(new THREE.BufferAttribute(idx, 1));
    this.markMat = new THREE.ShaderMaterial({
      uniforms: { uT: { value: 0 }, uLife: { value: 45 } },
      vertexShader: 'attribute vec2 aM; uniform float uT; uniform float uLife; varying float vA; void main(){ float age = uT - aM.x; vA = aM.y * (1.0 - smoothstep(uLife * 0.45, uLife, age)); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'varying float vA; void main(){ if (vA < 0.004) discard; gl_FragColor = vec4(0.035, 0.02, 0.03, vA);\n#include <colorspace_fragment>\n}',
      transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
    });
    this.marks = new THREE.Mesh(g, this.markMat); this.marks.frustumCulled = false; this.marks.renderOrder = 2; scene.add(this.marks);
    this.smoke = new Puffs(scene, 140, false); this.spark = new Puffs(scene, 160, true);
    this.drops = new Puffs(scene, 1500, false, { g: 9.8, streak: true }); this.drops.pts.visible = false; this.dropT = 0; // капли из-под лодки: летят дугой и падают в воду
  }
  // звено следа колеса i: от прошлой точки до нынешней
  mark(i, x, z, y, dx, dz, w, a) {
    const s = this.last[i], px = -dz * w / 2, pz = dx * w / 2, L = [x + px, z + pz], R = [x - px, z - pz];
    if (s && s.on) {
      const d = Math.hypot(x - s.x, z - s.z);
      if (d < 0.16) return; // стоим почти на месте — звено не нужно
      if (d < 3.5) {
        const q = this.q; this.q = (q + 1) % NQ; const o = q * 4, P = this.mp, M = this.mm, t = this.t, y1 = z < NZ ? y : Math.max(y, s.y), y0 = z < NZ ? s.y : y1;
        P.setXYZ(o, s.L[0], y0, s.L[1]); P.setXYZ(o + 1, s.R[0], y0, s.R[1]); P.setXYZ(o + 2, R[0], y1, R[1]); P.setXYZ(o + 3, L[0], y1, L[1]);
        M.setXY(o, t, s.a); M.setXY(o + 1, t, s.a); M.setXY(o + 2, t, a); M.setXY(o + 3, t, a);
        this.dirtyM = true; this.count.marks++;
      }
    }
    this.last[i] = { on: true, x, z, y, L, R, a };
  }
  // искры в месте удара: n — куда оттолкнуло машину, power 0…1
  sparks(x, z, nx, nz, power, y0 = 0) { // y0 — высота (удар на эстакаде)
    const n = Math.round(8 + power * 18), tx = -nz, tz = nx;
    for (let i = 0; i < n; i++) {
      const a = (Math.random() - 0.5) * 7 * (0.5 + power), b = 1 + Math.random() * 3.5 * (0.6 + power), up = 1.2 + Math.random() * 3.6, k = 0.75 + Math.random() * 0.5, hot = 1.6 * U.uHdr.value;
      this.spark.add(this.t, x, y0 + 0.35 + Math.random() * 0.4, z, nx * b + tx * a, up, nz * b + tz * a, 0.25 + Math.random() * 0.4, 0.2 * k, 0.05, 1.0 * hot, (0.62 + Math.random() * 0.25) * hot, 0.22 * hot, 1);
    }
    this.count.sparks += n;
    for (let i = 0; i < 3 + power * 4; i++) this.smoke.add(this.t, x, y0 + 0.4, z, nx * 0.8 + (Math.random() - 0.5), 0.5 + Math.random() * 0.5, nz * 0.8 + (Math.random() - 0.5), 0.6 + Math.random() * 0.4, 0.4, 1.3, 0.78, 0.74, 0.8, 0.28);
  }
  update(dt, car, engine, night, play, wet = 0) {
    this.t += dt; const t = this.t;
    if (play && car.wheels && car.wheels.length === 4 && dt > 0) {
      const fx = Math.sin(car.a), fz = Math.cos(car.a), v = Math.abs(car.vf), sp = Math.hypot(car.vx, car.vz);
      const dx = sp > 0.6 ? car.vx / sp : fx, dz = sp > 0.6 ? car.vz / sp : fz;
      const slide = clamp((car.skid - 1.8) / 4, 0, 1), hand = car.inHand && v > 2.5 ? clamp(v / 9, 0.3, 1) : 0;
      const lock = car.inThr < -0.6 && car.vf > 7 ? 0.5 : 0, spin = car.inThr > 0.85 && car.vf > 0.25 && car.vf < 3.4 ? 0.5 : 0;
      const rear = Math.max(slide, hand, lock, spin), front = Math.max(slide * 0.8, lock), E = car.el || 0; // E — высота полотна под машиной (эстакада)
      for (let i = 0; i < 4; i++) {
        const w = car.wheels[i].position, k = i < 2 ? front : rear;
        const x = car.x + fz * w.x + fx * w.z, z = car.z - fx * w.x + fz * w.z, s = car.surfAt ? car.surfAt(x, z) : surfaceR(x, z);
        if (k > 0.12 && (s === 'road' || s === 'walk' || s === 'yard' || s === 'block')) {
          this.mark(i, x, z, (z < NZ ? levelY(x, z, E + 0.4) + 0.01 : E) + (s === 'road' || s === 'yard' ? 0 : CURB) + 0.025, dx, dz, 0.2, 0.2 + 0.42 * k);
          if (i >= 2 && k > 0.3) { // дым — от задних колёс
            this.acc[i] += dt * k * 26;
            while (this.acc[i] >= 1) { this.acc[i] -= 1; this.count.puffs++;
              this.smoke.add(t, x + (Math.random() - 0.5) * 0.3, E + 0.18, z + (Math.random() - 0.5) * 0.3, car.vx * 0.1 + (Math.random() - 0.5) * 0.7, 0.45 + Math.random() * 0.5, car.vz * 0.1 + (Math.random() - 0.5) * 0.7, 0.75 + Math.random() * 0.55, 0.45, 1.5 + Math.random() * 0.7, 0.95, 0.92, 0.97, 0.2 + 0.14 * k); }
          }
        } else if (this.last[i]) this.last[i].on = false;
      }
      if (wet > 0.25 && sp > 3.5) { // мокрая дорога: из-под задних колёс летит водяная пыль, тем гуще, чем быстрее
        this.sprayAcc = (this.sprayAcc || 0) + dt * wet * Math.min(42, sp * 2.8) * (1 + 2.5 * rear); // в заносе — веер втрое гуще (этап 4)
        while (this.sprayAcc >= 1) { this.sprayAcc -= 1; const w = car.wheels[2 + (Math.random() < 0.5 ? 0 : 1)].position, x = car.x + fz * w.x + fx * w.z, z = car.z - fx * w.x + fz * w.z;
          if ((car.surfAt ? car.surfAt(x, z) : surfaceR(x, z)) !== 'road') continue; this.count.spray = (this.count.spray || 0) + 1;
          this.smoke.add(t, x + (Math.random() - 0.5) * 0.3, E + 0.12, z + (Math.random() - 0.5) * 0.3, car.vx * 0.36 - dx * 1.0 + (car.vx - fx * car.vf) * 0.7 * rear + (Math.random() - 0.5) * 1.2, 0.8 + Math.random() * 1.0, car.vz * 0.36 - dz * 1.0 + (car.vz - fz * car.vf) * 0.7 * rear + (Math.random() - 0.5) * 1.2, 0.5 + Math.random() * 0.4, 0.35, 1.7 + Math.random() * 0.5, 0.86, 0.91, 0.97, 0.34 * wet); }
      }
      if (car.damage > 0.5) { // битая машина дымит из-под капота
        this.hoodAcc += dt * (4 + car.damage * 8);
        while (this.hoodAcc >= 1) { this.hoodAcc -= 1; const hz = car.S.L1 - 0.7; this.smoke.add(t, car.x + fx * hz + (Math.random() - 0.5) * 0.4, E + 0.95, car.z + fz * hz + (Math.random() - 0.5) * 0.4, car.vx * 0.5 + (Math.random() - 0.5) * 0.4, 0.9 + Math.random() * 0.5, car.vz * 0.5 + (Math.random() - 0.5) * 0.4, 1.0 + Math.random() * 0.6, 0.35, 1.5, 0.55, 0.53, 0.58, 0.3); }
      }
    } else for (const s of this.last) if (s) s.on = false;
    this.markMat.uniforms.uT.value = t;
    if (this.dirtyM) { this.dirtyM = false; this.mp.needsUpdate = true; this.mm.needsUpdate = true; }
    const cam = engine.camera, Hp = (engine.viewport ? engine.viewport.h : engine.height) * engine.pixelRatio, persp = !cam.isOrthographicCamera;
    const px = persp ? Hp * cam.projectionMatrix.elements[5] / 2 : Hp / Math.max(1e-3, cam.top - cam.bottom); // точек на метр (с перспективой — на метр на расстоянии 1 м)
    this.smoke.flush(t, px, 1 - 0.4 * night, persp); this.spark.flush(t, px, 1, persp);
    if (this.drops.pts.visible = t < this.dropT) this.drops.flush(t, px, 1 - 0.62 * night, persp);
  }
  clear() { for (let i = 0; i < NQ * 4; i++) this.mm.setXY(i, -1e6, 0); this.dirtyM = true; for (const s of this.last) if (s) s.on = false; }
}
