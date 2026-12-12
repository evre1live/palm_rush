// Бой: оружие, лучи выстрелов, вспышки, трассы, взрывы и подбираемые предметы.
// Кто кому наносит урон — решает игра (game.js); здесь только числа, геометрия и картинка.
import * as THREE from 'three';
import { U, addKeepA } from './gfx.js';
import { Puffs } from './drivefx.js';
import { rayHit, groundY } from './map.js';
import { CAM } from './config.js';

// melee — рукопашное; dmg — урон; rate — секунд между ударами или выстрелами; range — дальность, м; spread — разброс, рад;
// pellets — дробин за выстрел; auto — очередь, пока держишь; gun — как держат (1 — одной рукой, 2 — двумя); clip — сколько патронов дают при покупке
export const WEAPONS = {
  fist: { id: 'fist', name: 'Кулаки', melee: true, dmg: 12, rate: 0.42, range: 1.45, snd: 'punch' },
  bat: { id: 'bat', name: 'Бита', melee: true, dmg: 30, rate: 0.6, range: 1.9, snd: 'punch', price: 90 },
  pistol: { id: 'pistol', name: 'Пистолет', dmg: 24, rate: 0.34, range: 30, spread: 0.03, gun: 1, snd: 'shot', price: 280, clip: 34, ammoPrice: 60, noise: 38 },
  smg: { id: 'smg', name: 'Узи', dmg: 13, rate: 0.085, range: 26, spread: 0.085, gun: 1, snd: 'smg', auto: true, price: 900, clip: 90, ammoPrice: 140, noise: 42 },
  shotgun: { id: 'shotgun', name: 'Дробовик', dmg: 13, pellets: 7, rate: 0.95, range: 15, spread: 0.2, gun: 2, snd: 'shotgun', price: 700, clip: 16, ammoPrice: 110, noise: 48 },
  rifle: { id: 'rifle', name: 'Винтовка', dmg: 30, rate: 0.12, range: 40, spread: 0.045, gun: 2, snd: 'smg', auto: true, price: 2400, clip: 90, ammoPrice: 260, noise: 50 },
};
export const WORDER = ['fist', 'bat', 'pistol', 'smg', 'shotgun', 'rifle'];
export const ARMOR_PRICE = 300;

// луч (ox, oz) + t·(dx, dz) против круга: расстояние до входа или −1
export function rayCircle(ox, oz, dx, dz, cx, cz, r) {
  const fx = cx - ox, fz = cz - oz, t = fx * dx + fz * dz; if (t < -r) return -1;
  const px = fx - dx * t, pz = fz - dz * t, d2 = px * px + pz * pz; if (d2 > r * r) return -1;
  return Math.max(0, t - Math.sqrt(r * r - d2));
}
// луч против машины (три круга вдоль кузова); c — { x, z, a, len, wid }
export function rayCar(ox, oz, dx, dz, c) {
  const r = (c.wid || 1.8) * 0.5, k = (c.len || 4.4) * 0.5 - r, sx = Math.sin(c.a), sz = Math.cos(c.a); let best = -1;
  for (let i = -1; i <= 1; i++) { const t = rayCircle(ox, oz, dx, dz, c.x + sx * k * i, c.z + sz * k * i, r); if (t >= 0 && (best < 0 || t < best)) best = t; }
  return best;
}
// видна ли точка b из точки a (между ними нет домов и прочего высокого)
export const sees = (ax, az, bx, bz) => rayHit(ax, az, bx, bz, true) >= 1;

// ---------- картинка боя ----------
const NT = 64; // трасс в запасе
export class Fx {
  constructor(scene) {
    this.scene = scene; this.t = 0; this.shake = 0;
    this.smoke = new Puffs(scene, 260, false); this.fire = new Puffs(scene, 260, true);
    // трассы: тонкие светящиеся отрезки, гаснут за десятую секунды
    const g = new THREE.BufferGeometry();
    this.tp = new THREE.BufferAttribute(new Float32Array(NT * 6), 3); this.tc = new THREE.BufferAttribute(new Float32Array(NT * 6), 3);
    this.tp.setUsage(THREE.DynamicDrawUsage); this.tc.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.tp); g.setAttribute('color', this.tc);
    this.tm = addKeepA(new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending }));
    this.lines = new THREE.LineSegments(g, this.tm); this.lines.frustumCulled = false; this.lines.renderOrder = 9; scene.add(this.lines);
    this.tr = []; for (let i = 0; i < NT; i++) this.tr.push({ t0: -9, life: 0.1, col: [1, 0.9, 0.5] }); this.ti = 0;
    // подпалины от взрывов
    this.scorch = []; this.scorchMat = new THREE.MeshBasicMaterial({ color: 0x1a1016, transparent: true, opacity: 0.55, depthWrite: false });
    this.scorchGeo = new THREE.CircleGeometry(1, 20); this.scorchGeo.rotateX(-Math.PI / 2);
  }
  tracer(x0, y0, z0, x1, y1, z1, col = [1, 0.86, 0.5]) {
    const i = this.ti; this.ti = (i + 1) % NT; const T = this.tr[i]; T.t0 = this.t; T.col = col;
    this.tp.setXYZ(i * 2, x0, y0, z0); this.tp.setXYZ(i * 2 + 1, x1, y1, z1); this.tp.needsUpdate = true;
  }
  flash(x, y, z, k = 1) {
    const h = 1.5 * U.uHdr.value;
    this.fire.add(this.t, x, y, z, 0, 0.3, 0, 0.07, 0.75 * k, 0.25 * k, 1.0 * h, 0.82 * h, 0.4 * h, 1);
  }
  // искры и пыль в месте попадания: hard — по железу и камню
  impact(x, y, z, nx, nz, hard = true) {
    const h = 1.4 * U.uHdr.value, n = hard ? 5 : 3;
    for (let i = 0; i < n; i++) this.fire.add(this.t, x, y, z, nx * (1 + Math.random() * 2.5) + (Math.random() - 0.5) * 2.5, 0.6 + Math.random() * 2.4, nz * (1 + Math.random() * 2.5) + (Math.random() - 0.5) * 2.5, 0.16 + Math.random() * 0.22, 0.16, 0.04, 1.0 * h, (hard ? 0.72 : 0.9) * h, (hard ? 0.3 : 0.75) * h, 1);
    this.smoke.add(this.t, x, y, z, nx * 0.5, 0.5, nz * 0.5, 0.45, 0.25, 0.9, 0.86, 0.82, 0.86, hard ? 0.3 : 0.2);
  }
  // звёздочки удара (кулак, бита, капот по человеку)
  bonk(x, y, z) {
    const h = 1.2 * U.uHdr.value;
    for (let i = 0; i < 6; i++) { const a = Math.random() * 6.28; this.fire.add(this.t, x, y, z, Math.cos(a) * 2.2, 1.2 + Math.random() * 1.6, Math.sin(a) * 2.2, 0.3 + Math.random() * 0.15, 0.2, 0.05, 1.0 * h, 0.92 * h, 0.45 * h, 1); }
  }
  // дым и огонь горящей машины
  burn(x, y, z, k = 1) {
    const h = 1.3 * U.uHdr.value;
    this.fire.add(this.t, x + (Math.random() - 0.5) * 0.9, y, z + (Math.random() - 0.5) * 0.9, (Math.random() - 0.5) * 0.5, 1.6 + Math.random() * 1.2, (Math.random() - 0.5) * 0.5, 0.4 + Math.random() * 0.3, 0.9 * k, 0.3, 1.0 * h, 0.5 * h, 0.12 * h, 0.85);
    this.smoke.add(this.t, x + (Math.random() - 0.5) * 0.7, y + 0.5, z + (Math.random() - 0.5) * 0.7, (Math.random() - 0.5) * 0.5, 1.6 + Math.random(), (Math.random() - 0.5) * 0.5, 1.4 + Math.random() * 0.8, 0.6, 2.4, 0.2, 0.18, 0.22, 0.5);
  }
  boom(x, z, k = 1) {
    const y = groundY(x, z) + 0.6, h = 1.6 * U.uHdr.value;
    for (let i = 0; i < 16; i++) { const a = Math.random() * 6.28, r = Math.random() * 1.6 * k, v = 1 + Math.random() * 4; this.fire.add(this.t, x + Math.cos(a) * r, y + Math.random() * 1.2, z + Math.sin(a) * r, Math.cos(a) * v, 1.5 + Math.random() * 4, Math.sin(a) * v, 0.45 + Math.random() * 0.5, 2.2 * k, 4.6 * k, 1.0 * h, (0.45 + Math.random() * 0.35) * h, 0.1 * h, 0.9); }
    for (let i = 0; i < 26; i++) { const a = Math.random() * 6.28, v = 4 + Math.random() * 9; this.fire.add(this.t, x, y, z, Math.cos(a) * v, 3 + Math.random() * 8, Math.sin(a) * v, 0.5 + Math.random() * 0.6, 0.3, 0.06, 1.0 * h, 0.8 * h, 0.3 * h, 1); }
    for (let i = 0; i < 12; i++) { const a = Math.random() * 6.28, r = Math.random() * 2 * k; this.smoke.add(this.t + 0.15 + Math.random() * 0.3, x + Math.cos(a) * r, y + 0.6, z + Math.sin(a) * r, Math.cos(a) * 0.8, 2.2 + Math.random() * 1.6, Math.sin(a) * 0.8, 2.0 + Math.random() * 1.4, 1.6, 5.2, 0.16, 0.14, 0.17, 0.62); }
    this.shake = Math.max(this.shake, 1.1 * k);
    const m = new THREE.Mesh(this.scorchGeo, this.scorchMat.clone()); m.position.set(x, groundY(x, z) + 0.03, z); m.scale.setScalar(3.6 * k); m.renderOrder = 2; m.userData.t0 = this.t; this.scene.add(m); this.scorch.push(m);
    if (this.scorch.length > 10) { const o = this.scorch.shift(); this.scene.remove(o); o.material.dispose(); }
  }
  // вода: всплеск
  splash(x, z) { for (let i = 0; i < 14; i++) { const a = Math.random() * 6.28, v = 1 + Math.random() * 3; this.smoke.add(this.t, x, -1.6, z, Math.cos(a) * v, 3 + Math.random() * 4, Math.sin(a) * v, 0.7 + Math.random() * 0.5, 0.5, 2.0, 0.92, 0.98, 1.0, 0.7); } }
  update(dt, engine, night) {
    this.t += dt; const t = this.t; this.shake *= Math.exp(-dt * 6);
    const C = this.tc, k = 1.6 * U.uHdr.value;
    for (let i = 0; i < NT; i++) { const T = this.tr[i], a = Math.max(0, 1 - (t - T.t0) / T.life) * k; C.setXYZ(i * 2, T.col[0] * a * 0.25, T.col[1] * a * 0.25, T.col[2] * a * 0.25); C.setXYZ(i * 2 + 1, T.col[0] * a, T.col[1] * a, T.col[2] * a); }
    C.needsUpdate = true;
    for (const m of this.scorch) m.material.opacity = 0.55 * Math.max(0, 1 - (t - m.userData.t0) / 60);
    const cam = engine.camera, Hp = (engine.viewport ? engine.viewport.h : engine.height) * engine.pixelRatio;
    const px = Hp / Math.max(1e-3, cam.top - cam.bottom);
    this.smoke.flush(t, px, 1 - 0.4 * night, false); this.fire.flush(t, px, 1, false);
  }
}

// ---------- подбираемые предметы ----------
// kind: 'cash' | 'health' | 'armor' | 'pistol' | 'smg' | 'shotgun' | 'rifle' | 'bat' | 'bribe' | 'case' | 'flam'
const ICONS = {
  cash: ['#1f9d57', '#eafff2', (g) => { g.font = '900 44px "Fira Sans", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('$', 32, 35); }],
  health: ['#ff3f6a', '#fff', (g) => { g.beginPath(); g.moveTo(32, 50); g.bezierCurveTo(4, 30, 14, 10, 32, 24); g.bezierCurveTo(50, 10, 60, 30, 32, 50); g.fill(); }],
  armor: ['#3f86e8', '#fff', (g) => { g.beginPath(); g.moveTo(32, 12); g.lineTo(50, 19); g.quadraticCurveTo(50, 44, 32, 54); g.quadraticCurveTo(14, 44, 14, 19); g.closePath(); g.fill(); }],
  pistol: ['#ff8a3c', '#2a1a22', (g) => { g.fillRect(14, 22, 36, 10); g.fillRect(16, 30, 11, 18); g.fillRect(27, 32, 8, 5); }],
  smg: ['#ff8a3c', '#2a1a22', (g) => { g.fillRect(10, 22, 40, 9); g.fillRect(16, 30, 9, 16); g.fillRect(30, 30, 7, 20); g.fillRect(48, 24, 8, 4); }],
  shotgun: ['#ff8a3c', '#2a1a22', (g) => { g.fillRect(8, 24, 48, 6); g.fillRect(8, 30, 14, 10); g.fillRect(28, 31, 16, 5); }],
  rifle: ['#ff8a3c', '#2a1a22', (g) => { g.fillRect(6, 24, 52, 6); g.fillRect(8, 29, 14, 9); g.fillRect(30, 30, 7, 16); g.fillRect(24, 18, 12, 5); }],
  bat: ['#ff8a3c', '#2a1a22', (g) => { g.save(); g.translate(32, 32); g.rotate(-0.7); g.fillRect(-24, -3, 30, 6); g.fillRect(4, -5, 22, 10); g.restore(); }],
  bribe: ['#3f5fd0', '#ffd84a', (g) => { star(g, 32, 33, 17, 7.5); g.fill(); }],
  case: ['#c9853c', '#3a2414', (g) => { g.fillRect(13, 24, 38, 24); g.clearRect(27, 34, 10, 5); g.lineWidth = 4; g.strokeStyle = '#3a2414'; g.strokeRect(25, 16, 14, 9); }],
  flam: ['#ff4f9a', '#fff', (g) => { g.lineWidth = 5; g.lineCap = 'round'; g.strokeStyle = '#fff'; g.beginPath(); g.ellipse(36, 34, 11, 8, -0.2, 0, 6.3); g.fill(); g.beginPath(); g.moveTo(28, 30); g.bezierCurveTo(16, 26, 18, 12, 28, 12); g.lineTo(23, 18); g.moveTo(36, 42); g.lineTo(36, 54); g.stroke(); }],
};
function star(g, cx, cy, R, r) { g.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, q = i % 2 ? r : R; g.lineTo(cx + Math.cos(a) * q, cy + Math.sin(a) * q); } g.closePath(); }
export function iconCanvas(kind, size = 64) {
  const c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d'); g.scale(size / 64, size / 64);
  const [bg, fg, draw] = ICONS[kind] || ICONS.cash;
  g.fillStyle = 'rgba(20,8,26,0.55)'; g.beginPath(); g.arc(32, 34, 28, 0, 7); g.fill();
  g.fillStyle = bg; g.beginPath(); g.arc(32, 32, 27, 0, 7); g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 3.5; g.beginPath(); g.arc(32, 32, 25.5, 0, 7); g.stroke();
  g.fillStyle = fg; draw(g);
  return c;
}
export class Pickups {
  constructor(scene) {
    this.scene = scene; this.list = []; this.mats = {}; this.t = 0;
    const ring = document.createElement('canvas'); ring.width = ring.height = 64; const g = ring.getContext('2d');
    const gr = g.createRadialGradient(32, 32, 6, 32, 32, 30); gr.addColorStop(0, 'rgba(255,255,255,0.75)'); gr.addColorStop(0.6, 'rgba(255,255,255,0.22)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    this.glowTex = new THREE.CanvasTexture(ring); this.glowGeo = new THREE.PlaneGeometry(1.7, 1.7); this.glowGeo.rotateX(-Math.PI / 2);
  }
  mat(kind) {
    if (!this.mats[kind]) { const t = new THREE.CanvasTexture(iconCanvas(kind, 96)); t.colorSpace = THREE.SRGBColorSpace; this.mats[kind] = new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false, toneMapped: false }); }
    return this.mats[kind];
  }
  // o: { val — сколько (деньги, патроны), life — сколько секунд лежит (нет — вечно), id — чтобы запомнить подобранное, respawn — через сколько появится снова }
  add(kind, x, z, o = {}) {
    const sp = new THREE.Sprite(this.mat(kind)); sp.scale.setScalar(o.size || 0.95); sp.renderOrder = 6;
    const glow = new THREE.Mesh(this.glowGeo, addKeepA(new THREE.MeshBasicMaterial({ map: this.glowTex, color: o.col || ({ cash: 0x62f0a0, health: 0xff6f8f, armor: 0x6fb0ff, bribe: 0xffd84a, case: 0xffc24a, flam: 0xff6fb0 }[kind] || 0xffa860), transparent: true, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending })));
    glow.renderOrder = 3;
    const it = { kind, x, z, y: groundY(x, z), val: o.val || 0, t0: this.t, life: o.life || 0, id: o.id || null, respawn: o.respawn || 0, sp, glow, ph: Math.random() * 6, off: 0, tag: o.tag || null };
    glow.position.set(x, it.y + 0.04, z); this.scene.add(sp, glow); this.list.push(it);
    return it;
  }
  remove(it) { const i = this.list.indexOf(it); if (i >= 0) this.list.splice(i, 1); this.scene.remove(it.sp, it.glow); it.glow.material.dispose(); it.gone = true; }
  // (x, z) — герой; take(it) → true, если взял
  update(dt, x, z, r, take) {
    this.t += dt; const t = this.t, k = 0.75 + (U.uHdr.value - 1) * 0.12;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const it = this.list[i];
      if (it.off > 0) { it.off -= dt; if (it.off <= 0) { it.sp.visible = it.glow.visible = true; } continue; }
      const age = t - it.t0;
      if (it.life && age > it.life) { this.remove(it); continue; }
      const blink = it.life && age > it.life - 4 ? (Math.sin(t * 16) > 0 ? 1 : 0.25) : 1;
      it.sp.position.set(it.x, it.y + 0.75 + Math.sin(t * 2.6 + it.ph) * 0.12, it.z); it.sp.material.opacity = 1; it.sp.visible = blink > 0.5 || !it.life;
      it.glow.material.opacity = (0.5 + 0.3 * Math.sin(t * 3 + it.ph)) * k * blink;
      const dx = it.x - x, dz = it.z - z;
      if (age > 0.35 && dx * dx + dz * dz < r * r && take(it)) { if (it.respawn) { it.off = it.respawn; it.sp.visible = it.glow.visible = false; } else this.remove(it); }
    }
  }
}
void CAM;
