// Свет фар на стенах (этап 12): ночью фары машины, упёршиеся в дом, кладут на стену светлое пятно, а пятно на земле
// обрывается у стены (раньше оно уходило под дом). Пятен на стенах — не больше n сразу: у ближних к камере машин.
import * as THREE from 'three';
import { queryColliders } from './map.js';
import { NIGHT_LIGHT } from './car.js';
import { canvasTex } from './gfx.js';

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

export class WallBeams {
  constructor(scene) {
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
  // cars: [{ o — сама машина (для запоминания стены), x, z, a — где и куда смотрит, front — бампер от центра, beam, off, len0, on }];
  // cx, cz — центр камеры, night — 0…1
  update(dt, cars, cx, cz, night) {
    const lvl = Math.max(0, night * NIGHT_LIGHT.beam - 0.12), hits = []; let clipped = 0;
    for (const c of cars) {
      const o = c.o;
      if (lvl <= 0.02 || !c.on || Math.hypot(c.x - cx, c.z - cz) > WALLBEAM.near) { o._wb = null; this.clip(c, null); continue; }
      const fx = Math.sin(c.a), fz = Math.cos(c.a), ax = c.x + fx * c.front, az = c.z + fz * c.front, reach = c.len0 - (c.front - c.off);
      if ((o._wbT = (o._wbT || 0) - dt) <= 0) { o._wbT = WALLBEAM.every * (0.8 + Math.random() * 0.4); const r = wallHit(ax, az, fx, fz, reach); this.stats.rays++; o._wb = r ? { nx: r.nx, nz: r.nz, d: r.nx * (ax + fx * r.t) + r.nz * (az + fz * r.t) } : null; }
      let t = null, W = o._wb;
      if (W) { const den = W.nx * fx + W.nz * fz; if (den < -0.05) { t = (W.d - (W.nx * ax + W.nz * az)) / den; if (t < 0 || t > reach) t = null; } }
      this.clip(c, t);
      if (t != null) { clipped++; hits.push({ x: ax + fx * t, z: az + fz * t, t, nx: W.nx, nz: W.nz, cs: -(W.nx * fx + W.nz * fz), dc: Math.hypot(c.x - cx, c.z - cz), reach }); }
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
    this.stats.shown = k; this.stats.clipped = clipped;
  }
}
