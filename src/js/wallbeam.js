// Свет фар на стенах (этап 12): ночью фары машины, упёршиеся в дом, кладут на стену светлое пятно, а пятно на земле
// обрывается у стены (раньше оно уходило под дом). Пятен на стенах — не больше n сразу: у ближних к камере машин.
import * as THREE from 'three';
import { queryColliders } from './map.js';
import { NIGHT_LIGHT, beamMode } from './car.js';
import { canvasTex, U } from './gfx.js';

// n — пятен сразу; near — дальше от камеры машины не смотрят, м; every — как часто машина заново ищет стену, с (между поисками
// пятно скользит по той же стене); y0 — низ пятна над землёй, м; gap — отступ от стены; w0 + wk·t — ширина пятна на расстоянии t
// от бампера, h0 + hk·t — высота; k — яркость (у бампера пятно на стене ярче пятна на земле: стена стоит к фарам лицом);
// tags — во что упирается свет (дома, стены, контейнеры, будки)
export const WALLBEAM = { n: 12, near: 75, every: 0.12, y0: 0.15, gap: 0.06, w0: 1.7, wk: 0.42, h0: 1.3, hk: 0.15, k: 2.1, tags: { b: 1, wall: 1, cont: 1, booth: 1 } };

// пятно фар на стене: два круга от фар сливаются в один овал, низ ярче, вверх гаснет
function splashTex() {
  return canvasTex(128, 64, (g, w, h) => {
    const im = g.createImageData(w, h), d = im.data;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const u = (x + 0.5) / w * 2 - 1, v = (y + 0.5) / h; // v: 0 — верх пятна, 1 — низ
      const lob = Math.max(Math.exp(-((u - 0.34) ** 2) / 0.05), Math.exp(-((u + 0.34) ** 2) / 0.05));
      const body = Math.pow(Math.max(0, 1 - u * u), 1.4);
      const vert = Math.exp(-((v - 0.66) ** 2) / 0.09) * Math.min(1, (1 - v) / 0.1);
      const a = Math.min(1, (body * 0.75 + lob * 0.55 * body) * vert * 1.15);
      const i = (y * w + x) * 4; d[i] = 255; d[i + 1] = 236; d[i + 2] = 204; d[i + 3] = Math.round(a * 255);
    }
    g.putImageData(im, 0, 0);
  }, false);
}

const _q = [];
// Луч из (ax, az) по (dx, dz) (единичный) длиной L: ближайшая стена — { t, nx, nz } (нормаль — к лучу) или null
export function wallHit(ax, az, dx, dz, L) {
  queryColliders(ax + dx * L / 2, az + dz * L / 2, L / 2 + 2, _q);
  let best = null;
  for (const o of _q) {
    if (!WALLBEAM.tags[o.tag] || o.y1 !== undefined) continue;
    if (o.t === 0) {
      if (ax > o.x0 && ax < o.x1 && az > o.z0 && az < o.z1) continue; // бампер уже в стене — не светит
      let t0 = 0, t1 = L, nx = 0, nz = 0, ok = true;
      if (Math.abs(dx) < 1e-9) { if (ax < o.x0 || ax > o.x1) ok = false; }
      else { let ta = (o.x0 - ax) / dx, tb = (o.x1 - ax) / dx; if (ta > tb) { const q = ta; ta = tb; tb = q; } if (ta > t0) { t0 = ta; nx = dx > 0 ? -1 : 1; nz = 0; } t1 = Math.min(t1, tb); }
      if (ok) {
        if (Math.abs(dz) < 1e-9) { if (az < o.z0 || az > o.z1) ok = false; }
        else { let ta = (o.z0 - az) / dz, tb = (o.z1 - az) / dz; if (ta > tb) { const q = ta; ta = tb; tb = q; } if (ta > t0) { t0 = ta; nx = 0; nz = dz > 0 ? -1 : 1; } t1 = Math.min(t1, tb); }
      }
      if (ok && t0 <= t1 && t0 > 0 && (nx || nz) && (!best || t0 < best.t)) best = { t: t0, nx, nz };
    } else if (o.t !== 1) { // отрезок стены
      const ex = o.x1 - o.x0, ez = o.z1 - o.z0, den = dx * ez - dz * ex;
      if (Math.abs(den) < 1e-9) continue;
      const s = ((o.x0 - ax) * ez - (o.z0 - az) * ex) / den, u = ((o.x0 - ax) * dz - (o.z0 - az) * dx) / den;
      if (s > 0 && s <= L && u >= 0 && u <= 1 && (!best || s < best.t)) { const l = Math.hypot(ex, ez); let nx = -ez / l, nz = ex / l; if (nx * dx + nz * dz > 0) { nx = -nx; nz = -nz; } best = { t: s, nx, nz }; }
    }
  }
  return best;
}

// Лучи фар в воздухе (этап 22): из каждой фары вперёд — раструб света, видный сбоку и сзади; только в видах с перспективой (сверху
// он закрывал бы дорогу). Гуще у фары и там, где взгляд идёт вдоль края раструба, к концу тает; в дождь и туман плотнее.
export const BEAMCONE = { n: 10, near: 60, len: 7.5, r0: 0.09, r1: 1.05, k: 0.085, wet: 1.5, side: 0.66 };
class BeamCones {
  constructor(scene) {
    const g = new THREE.CylinderGeometry(BEAMCONE.r1, BEAMCONE.r0, 1, 20, 1, true); g.translate(0, 0.5, 0); g.rotateX(Math.PI / 2);
    this.k = new THREE.InstancedBufferAttribute(new Float32Array(BEAMCONE.n * 2), 1); g.setAttribute('aK', this.k);
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
      vertexShader: `attribute float aK; varying float vK; varying float vL; varying vec3 vN; varying vec3 vV;
void main() { vec4 w = instanceMatrix * vec4(position, 1.0); vL = position.z; vK = aK; vN = normalize(mat3(instanceMatrix) * vec3(position.xy, 0.0)); vV = cameraPosition - w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `varying float vK; varying float vL; varying vec3 vN; varying vec3 vV;
void main() { float f = abs(dot(normalize(vN), normalize(vV))), a = vK * f * f * smoothstep(0.0, 0.03, vL) * pow(max(1.0 - vL, 0.0), 2.2); gl_FragColor = vec4(vec3(1.0, 0.86, 0.64) * a, 1.0); }` });
    this.mesh = new THREE.InstancedMesh(g, m, BEAMCONE.n * 2); this.mesh.frustumCulled = false; this.mesh.renderOrder = 9; this.mesh.visible = false; this.mesh.name = 'beamCones'; scene.add(this.mesh); this.shown = 0; this.o = new THREE.Object3D();
  }
  update(cars, cx, cz, lvl, rain) {
    const M = this.mesh; let k = 0; this.shown = 0;
    if (lvl > 0.05 && U.uBill.value > 0.5) {
      const L = cars.filter(c => c.on && Math.hypot(c.x - cx, c.z - cz) < BEAMCONE.near).sort((a, b) => Math.hypot(a.x - cx, a.z - cz) - Math.hypot(b.x - cx, b.z - cz)).slice(0, BEAMCONE.n);
      for (const c of L) {
        const fx = Math.sin(c.a), fz = Math.cos(c.a), sc = c.beam.scale.z, y = ((c.o.groundY ? c.o.groundY() : 0) + (c.o.el || c.o.y || 0)) + 0.62, fade = 1 - Math.hypot(c.x - cx, c.z - cz) / BEAMCONE.near;
        for (const s of [-1, 1]) {
          this.o.position.set(c.x + fx * (c.front - 0.12) + fz * s * BEAMCONE.side, y, c.z + fz * (c.front - 0.12) - fx * s * BEAMCONE.side); this.o.rotation.set(0.05, c.a, 0, 'YXZ'); this.o.scale.set(1, 0.72, BEAMCONE.len * Math.max(0.12, sc)); this.o.updateMatrix();
          M.setMatrixAt(k, this.o.matrix); this.k.setX(k++, lvl * BEAMCONE.k * (1 + BEAMCONE.wet * rain) * Math.min(1, fade * 2.5) * (U.uHdr.value > 1.01 ? 1.7 : 1));
        }
      }
    }
    M.count = k; M.visible = k > 0; this.shown = k; if (k) { M.instanceMatrix.needsUpdate = true; this.k.needsUpdate = true; }
  }
}

// настоящий свет фар у ближних машин: I — сила, len — докуда светят, м, near — дальше от камеры не считается, fade — как быстро место переходит к другой машине, 1/с
export const HEADLIGHT = { I: 15, len: 34, near: 45, fade: 4, y: 0.62 };
export class WallBeams {
  constructor(scene) {
    this.cones = new BeamCones(scene);
    this.slots = [0, 1, 2].map(() => ({ o: null, k: 0 }));
    this.tex = splashTex(); this.pool = []; this.stats = { shown: 0, clipped: 0, rays: 0 };
    const geo = new THREE.PlaneGeometry(1, 1);
    for (let i = 0; i < WALLBEAM.n; i++) {
      const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: this.tex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, color: 0x000000, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
      m.renderOrder = 8; m.visible = false; m.name = 'wallBeam'; scene.add(m); this.pool.push(m);
    }
  }
  // пятно на земле — до стены: длина сетки пятна len0, ближний край в off от центра машины по ходу; t — от бампера (front) до стены
  // сетка пятна у каждой машины своя: дальний край сетки берёт текстуру с 1 − k — пятно обрезано у стены, а не сжато
  clip(c, t) {
    const B = c.beam; if (!B) return; const k = t == null ? 1 : Math.min(1, Math.max(0.06, (t + c.front - c.off) / c.len0));
    if (B.scale.z === k) return;
    B.scale.z = k; B.position.z = c.off * (1 - k);
    const uv = B.geometry.attributes.uv; if (uv && uv.count === 4) { uv.setY(2, 1 - k); uv.setY(3, 1 - k); uv.needsUpdate = true; }
  }
  // места настоящего света: три ближние к камере машины с горящими фарами; у них пятно на дороге и на стене не рисуется
  head(dt, cars, cx, cz, lvl) {
    const on = lvl > 0.02 && U.uBill.value > 0.5 && U.uHdr.value > 1.01, by = new Map(); for (const c of cars) by.set(c.o, c);
    const want = on ? cars.filter(c => c.on && Math.hypot(c.x - cx, c.z - cz) < HEADLIGHT.near).sort((a, b) => Math.hypot(a.x - cx, a.z - cz) - Math.hypot(b.x - cx, b.z - cz)).slice(0, 3).map(c => c.o) : [];
    for (const s of this.slots) { if (s.o && (!by.has(s.o) || !on)) { s.o = null; s.k = 0; } if (s.o && !want.includes(s.o)) { s.k -= dt * HEADLIGHT.fade; if (s.k <= 0) { s.o = null; s.k = 0; } } else if (s.o) s.k = Math.min(1, s.k + dt * HEADLIGHT.fade); }
    for (const o of want) if (!this.slots.some(s => s.o === o)) { const s = this.slots.find(q => !q.o); if (s) { s.o = o; s.k = Math.min(1, dt * HEADLIGHT.fade + 0.2); } }
    for (const c of cars) c.beam.layers.mask = 1;
    this.slots.forEach((s, i) => {
      const L = U.uHl.value[i], D = U.uHd.value[i], c = s.o && by.get(s.o); if (!c) { L.w = 0; return; }
      const fx = Math.sin(c.a), fz = Math.cos(c.a), t = c.o._wb && c.wt != null ? c.wt + 2.5 : HEADLIGHT.len; c.beam.layers.mask = 0;
      L.set(c.x + fx * (c.front - 0.2), ((c.o.groundY ? c.o.groundY() : 0) + (c.o.el || c.o.y || 0)) + HEADLIGHT.y, c.z + fz * (c.front - 0.2), c.on ? lvl * HEADLIGHT.I * s.k : 0); D.set(fx, fz, Math.min(HEADLIGHT.len, Math.max(4, t * 1.6)), 0.55);
    });
  }
  // cars: [{ o — сама машина (для запоминания стены), x, z, a — где и куда смотрит, front — бампер от центра, beam, off, len0, on }];
  // cx, cz — центр камеры, night — 0…1
  update(dt, cars, cx, cz, night) {
    beamMode(U.uHdr.value > 1.01);
    const lvl = Math.max(0, night * NIGHT_LIGHT.beam - 0.12), hits = []; let clipped = 0;
    for (const c of cars) {
      const o = c.o;
      if (lvl <= 0.02 || !c.on || Math.hypot(c.x - cx, c.z - cz) > WALLBEAM.near) { o._wb = null; this.clip(c, null); continue; }
      const fx = Math.sin(c.a), fz = Math.cos(c.a), ax = c.x + fx * c.front, az = c.z + fz * c.front, reach = c.len0 - (c.front - c.off);
      if ((o._wbT = (o._wbT || 0) - dt) <= 0) { o._wbT = WALLBEAM.every * (0.8 + Math.random() * 0.4); const r = wallHit(ax, az, fx, fz, reach); this.stats.rays++; o._wb = r ? { nx: r.nx, nz: r.nz, d: r.nx * (ax + fx * r.t) + r.nz * (az + fz * r.t) } : null; }
      let t = null, W = o._wb;
      if (W) { const den = W.nx * fx + W.nz * fz; if (den < -0.05) { t = (W.d - (W.nx * ax + W.nz * az)) / den; if (t < 0 || t > reach) t = null; } }
      this.clip(c, t); c.wt = t;
      if (t != null) { clipped++; if (!this.slots.some(s => s.o === o && s.k > 0.5)) hits.push({ x: ax + fx * t, z: az + fz * t, t, nx: W.nx, nz: W.nz, cs: -(W.nx * fx + W.nz * fz), dc: Math.hypot(c.x - cx, c.z - cz), reach }); }
    }
    hits.sort((a, b) => a.dc - b.dc);
    let k = 0;
    for (const H of hits) {
      if (k >= this.pool.length) break;
      const m = this.pool[k++], w = (WALLBEAM.w0 + WALLBEAM.wk * H.t) / Math.max(0.45, H.cs), hh = WALLBEAM.h0 + WALLBEAM.hk * H.t;
      const I = Math.min(1.6, lvl * Math.pow(1 - H.t / H.reach, 0.5) * (0.4 + 0.6 * H.cs) * WALLBEAM.k);
      m.position.set(H.x + H.nx * WALLBEAM.gap, WALLBEAM.y0 + hh / 2, H.z + H.nz * WALLBEAM.gap); m.rotation.set(0, Math.atan2(H.nx, H.nz), 0); m.scale.set(w, hh, 1);
      m.material.color.setScalar(I); m.visible = I > 0.01;
    }
    for (let i = k; i < this.pool.length; i++) this.pool[i].visible = false;
    this.stats.shown = k; this.stats.clipped = clipped; this.cones.update(cars, cx, cz, lvl, U.uRain ? U.uRain.value : 0); this.head(dt, cars, cx, cz, lvl);
  }
}
