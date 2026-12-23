// Бой: оружие, лучи выстрелов, вспышки, трассы, взрывы и подбираемые предметы.
// Кто кому наносит урон — решает игра (game.js); здесь только числа, геометрия и картинка.
import * as THREE from 'three';
import { U, addKeepA } from './gfx.js';
import { Puffs } from './drivefx.js';
import { rayHit, groundY, WATER_Y } from './map.js';
import { CAM } from './config.js';
import { Chunks } from './wreck.js';

// melee — рукопашное; dmg — урон; rate — секунд между ударами или выстрелами; range — дальность, м; spread — разброс, рад;
// pellets — дробин за выстрел; auto — очередь, пока держишь; gun — как держат (1 — одной рукой, 2 — двумя); clip — сколько патронов дают при покупке;
// mag — патронов в магазине, rel — сколько секунд перезаряжать (этап 25); thrown — бросают (граната, коктейль Молотова); zoom — прицел: во сколько раз ближе
export const WEAPONS = {
  fist: { id: 'fist', name: 'Кулаки', melee: true, dmg: 12, rate: 0.42, range: 1.45, snd: 'punch' },
  bat: { id: 'bat', name: 'Бита', melee: true, dmg: 30, rate: 0.6, range: 1.9, snd: 'punch', price: 90 },
  pistol: { id: 'pistol', name: 'Пистолет', dmg: 24, rate: 0.34, range: 30, spread: 0.03, gun: 1, snd: 'shot', price: 280, clip: 34, ammoPrice: 60, mag: 12, rel: 1.3, noise: 38 },
  smg: { id: 'smg', name: 'Узи', dmg: 13, rate: 0.085, range: 26, spread: 0.085, gun: 1, snd: 'smg', auto: true, price: 900, clip: 90, ammoPrice: 140, mag: 30, rel: 1.6, noise: 42 },
  shotgun: { id: 'shotgun', name: 'Дробовик', dmg: 13, pellets: 7, rate: 0.95, range: 15, spread: 0.2, gun: 2, snd: 'shotgun', price: 700, clip: 16, ammoPrice: 110, mag: 6, rel: 2.2, noise: 48 },
  rifle: { id: 'rifle', name: 'Винтовка', dmg: 30, rate: 0.12, range: 40, spread: 0.045, gun: 2, snd: 'rifle', auto: true, price: 2400, clip: 90, ammoPrice: 260, mag: 30, rel: 1.9, noise: 50 },
  sniper: { id: 'sniper', name: 'Снайперская винтовка', dmg: 110, rate: 1.35, range: 130, spread: 0.004, gun: 2, snd: 'sniper', price: 3600, clip: 15, ammoPrice: 300, mag: 5, rel: 2.5, noise: 64, zoom: 4.2 },
  grenade: { id: 'grenade', name: 'Граната', thrown: true, dmg: 130, rate: 0.95, range: 26, price: 240, clip: 3, ammoPrice: 240 },
  molotov: { id: 'molotov', name: 'Коктейль Молотова', thrown: true, dmg: 20, rate: 0.95, range: 22, price: 150, clip: 3, ammoPrice: 150 },
};
export const WORDER = ['fist', 'bat', 'pistol', 'smg', 'shotgun', 'rifle', 'sniper', 'grenade', 'molotov'];
export const THROWN = ['grenade', 'molotov'];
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
const dark = c => ((c >> 16 & 255) * 0.78 | 0) << 16 | ((c >> 8 & 255) * 0.78 | 0) << 8 | ((c & 255) * 0.78 | 0);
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
    // пятна на земле: копоть от взрыва (неровная, с брызгами) и лужа у сбитого гидранта
    this.scorch = [];
    { const n = 128, cv = document.createElement('canvas'); cv.width = cv.height = n; const g = cv.getContext('2d');
      const blob = (x, y, r, a) => { const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, `rgba(255,255,255,${a})`); gr.addColorStop(0.55, `rgba(255,255,255,${a * 0.7})`); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2); };
      blob(64, 64, 46, 0.95); let s = 7; const R = () => (s = (s * 16807) % 2147483647) / 2147483647;
      for (let i = 0; i < 26; i++) { const a = R() * 6.28, d = 26 + R() * 30; blob(64 + Math.cos(a) * d, 64 + Math.sin(a) * d, 5 + R() * 11, 0.5 + R() * 0.4); }
      this.sootTex = new THREE.CanvasTexture(cv); }
    this.scorchGeo = new THREE.PlaneGeometry(2, 2); this.scorchGeo.rotateX(-Math.PI / 2);
    // ударная волна: светлое кольцо расходится по земле
    { const n = 128, cv = document.createElement('canvas'); cv.width = cv.height = n; const g = cv.getContext('2d'), gr = g.createRadialGradient(64, 64, 42, 64, 64, 63);
      gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.6, 'rgba(255,240,220,0.2)'); gr.addColorStop(0.86, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, n, n);
      const tex = new THREE.CanvasTexture(cv); this.rings = []; this.ri = 0;
      for (let i = 0; i < 4; i++) { const m = new THREE.Mesh(this.scorchGeo, addKeepA(new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false, fog: false, blending: THREE.AdditiveBlending }))); m.visible = false; m.renderOrder = 8; scene.add(m); this.rings.push({ m, t: 9, k: 1 }); } }
    // отсвет выстрела и взрыва на земле: мягкий круг света на десятую секунды (большие точки-облачка для этого не годятся:
    // у видеокарт есть предел размера точки, за ним облачко превращается в квадрат)
    { const n = 64, cv = document.createElement('canvas'); cv.width = cv.height = n; const g = cv.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(255,255,255,0.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, n, n);
      const tex = new THREE.CanvasTexture(cv); this.glows = []; this.gi = 0;
      for (let i = 0; i < 6; i++) { const m = new THREE.Mesh(this.scorchGeo, addKeepA(new THREE.MeshBasicMaterial({ map: tex, color: 0xffb468, transparent: true, depthWrite: false, toneMapped: false, fog: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }))); m.visible = false; m.renderOrder = 3; scene.add(m); this.glows.push({ m, t: 9, a: 0, life: 0.1 }); } }
    // обломки и осколки, брызги воды (падают), следы от пуль (держатся и гаснут)
    this.chunks = new Chunks(scene); this.water = new Puffs(scene, 420, false, { g: 13 }); this.holes = new Puffs(scene, 200, false, { hold: true });
    this.q = 1; // сколько мелочи: 1 — всё, меньше — на слабых устройствах (ставит main.js по качеству картинки)
  }
  tracer(x0, y0, z0, x1, y1, z1, col = [1, 0.86, 0.5]) {
    const i = this.ti; this.ti = (i + 1) % NT; const T = this.tr[i]; T.t0 = this.t; T.col = col;
    this.tp.setXYZ(i * 2, x0, y0, z0); this.tp.setXYZ(i * 2 + 1, x1, y1, z1); this.tp.needsUpdate = true;
  }
  flash(x, y, z, k = 1) {
    const h = 1.5 * U.uHdr.value;
    this.fire.add(this.t, x, y, z, 0, 0.3, 0, 0.07, 0.75 * k, 0.25 * k, 1.0 * h, 0.82 * h, 0.4 * h, 1);
  }
  // выстрел: язык пламени вперёд, короткий отсвет на всём вокруг (вечером заметнее) и дымок у ствола. (dx, dz) — куда стреляют
  muzzle(x, y, z, dx, dz, k = 1, night = 0) {
    const h = 1.5 * U.uHdr.value;
    this.fire.add(this.t, x, y, z, dx * 1.5, 0.3, dz * 1.5, 0.07, 0.8 * k, 0.28 * k, 1.0 * h, 0.82 * h, 0.4 * h, 1);
    this.fire.add(this.t, x + dx * 0.35, y, z + dz * 0.35, dx * 3, 0.2, dz * 3, 0.06, 0.5 * k, 0.15 * k, 1.0 * h, 0.9 * h, 0.6 * h, 1);
    this.glow(x + dx * 0.6, z + dz * 0.6, 3.0 + 0.8 * k, (0.1 + 0.36 * night) * k, 0.1);
    this.smoke.add(this.t + 0.03, x + dx * 0.3, y + 0.05, z + dz * 0.3, dx * 0.8, 0.5, dz * 0.8, 0.5, 0.2, 0.7, 0.85, 0.83, 0.86, 0.22);
  }
  // круг света на земле: r — радиус, a — яркость, life — сколько секунд гаснет
  glow(x, z, r, a, life = 0.1) { const G = this.glows[this.gi = (this.gi + 1) % this.glows.length]; G.t = 0; G.a = a; G.life = life; G.m.position.set(x, groundY(x, z) + 0.05, z); G.m.scale.setScalar(r); G.m.visible = true; }
  // гильза: вылетает вправо от ствола и скачет по асфальту; big — красная гильза дробовика
  casing(x, y, z, dx, dz, big = false) {
    if (this.q < 0.5 && Math.random() < 0.5) return;
    const rx = dz, rz = -dx, v = 1.8 + Math.random() * 1.2, s = big ? 0.075 : 0.055;
    this.chunks.add(0, { x: x - dx * 0.25 + rx * 0.08, y, z: z - dz * 0.25 + rz * 0.08, vx: rx * v - dx * 0.5 + Math.random() - 0.5, vy: 2.4 + Math.random() * 1.4, vz: rz * v - dz * 0.5 + Math.random() - 0.5, sx: s, sy: s, sz: big ? 0.2 : 0.14, col: big ? 0xc8352e : 0xe2ae4a, life: 2.6, spin: 22, bounce: 0.45 });
  }
  // попадание в стену: искры, облачко пыли, крошка и след от пули. (nx, nz) — от стены к стрелку
  wallHit(x, y, z, nx, nz) {
    const h = 1.4 * U.uHdr.value;
    for (let i = 0; i < 4; i++) this.fire.add(this.t, x, y, z, nx * (1 + Math.random() * 2.5) + (Math.random() - 0.5) * 2.5, 0.6 + Math.random() * 2.4, nz * (1 + Math.random() * 2.5) + (Math.random() - 0.5) * 2.5, 0.14 + Math.random() * 0.2, 0.14, 0.04, 1.0 * h, 0.8 * h, 0.45 * h, 1);
    this.smoke.add(this.t, x + nx * 0.1, y, z + nz * 0.1, nx * 0.9, 0.5, nz * 0.9, 0.7, 0.3, 1.25, 0.9, 0.86, 0.82, 0.34);
    for (let i = Math.round(3 * this.q); i > 0; i--) this.chunks.add(0, { x: x + nx * 0.08, y, z: z + nz * 0.08, vx: nx * (1 + Math.random() * 2.2) + (Math.random() - 0.5) * 2, vy: 0.8 + Math.random() * 2.4, vz: nz * (1 + Math.random() * 2.2) + (Math.random() - 0.5) * 2, sx: 0.05 + Math.random() * 0.06, col: 0xe9dccb, life: 1.6 + Math.random(), spin: 14 });
    this.holes.add(this.t, x + nx * 0.06, y, z + nz * 0.06, 0, 0, 0, 18, 0.17, 0.17, 0.05, 0.04, 0.06, 0.82); this.marks = (this.marks || 0) + 1;
  }
  // стекло: осколки летят по (dx, dz) и сыплются на землю
  glass(x, y, z, dx, dz, n = 10) {
    const h = 1.2 * U.uHdr.value;
    for (let i = Math.round(n * this.q); i > 0; i--) { const a = Math.random() * 6.28, v = 1 + Math.random() * 3; this.chunks.add(0, { x: x + (Math.random() - 0.5) * 0.5, y: y + (Math.random() - 0.5) * 0.4, z: z + (Math.random() - 0.5) * 0.5, vx: dx * 2.2 + Math.cos(a) * v, vy: 1 + Math.random() * 3, vz: dz * 2.2 + Math.sin(a) * v, sx: 0.07 + Math.random() * 0.1, sy: 0.016, sz: 0.06 + Math.random() * 0.09, col: Math.random() < 0.5 ? 0xdff6ff : 0xa8dcee, life: 2.2 + Math.random() * 1.5, spin: 16, bounce: 0.3 }); }
    for (let i = 0; i < 5; i++) this.fire.add(this.t, x, y, z, (Math.random() - 0.5) * 5 + dx * 2, 1 + Math.random() * 3, (Math.random() - 0.5) * 5 + dz * 2, 0.2 + Math.random() * 0.2, 0.12, 0.03, 0.8 * h, 0.95 * h, 1.0 * h, 1);
  }
  // пыль у земли (упал сбитый предмет)
  dust(x, z, k = 1) { const y = groundY(x, z) + 0.2; for (let i = 0; i < 4; i++) { const a = Math.random() * 6.28; this.smoke.add(this.t, x, y, z, Math.cos(a) * 1.2 * k, 0.4 + Math.random() * 0.5, Math.sin(a) * 1.2 * k, 0.7 + Math.random() * 0.4, 0.4 * k, 1.5 * k, 0.86, 0.82, 0.78, 0.26); } }
  // горящий обломок на лету: искра и дымок
  ember(x, y, z) { const h = 1.3 * U.uHdr.value; this.fire.add(this.t, x, y, z, 0, 0.6, 0, 0.3, 0.3, 0.08, 1.0 * h, 0.55 * h, 0.15 * h, 0.9); this.smoke.add(this.t, x, y, z, 0, 0.7, 0, 0.9, 0.3, 1.0, 0.2, 0.18, 0.22, 0.4); }
  // обломок упал в воду
  drip(x, z) { for (let i = 0; i < 3; i++) this.smoke.add(this.t, x, WATER_Y + 0.3, z, (Math.random() - 0.5) * 1.5, 1.5 + Math.random() * 1.5, (Math.random() - 0.5) * 1.5, 0.5, 0.25, 0.8, 0.92, 0.98, 1.0, 0.6); }
  // струя из сбитого гидранта: k — сила (0…1)
  jet(x, z, k = 1) {
    const y = groundY(x, z) + 0.25, K = 0.45 + 0.55 * k;
    // плотный столб воды; наверху он рассыпается на брызги, которые падают вокруг; над всем — водяная пыль
    this.water.add(this.t, x + (Math.random() - 0.5) * 0.16, y, z + (Math.random() - 0.5) * 0.16, (Math.random() - 0.5) * 1.1, (12 + Math.random() * 3.4) * K, (Math.random() - 0.5) * 1.1, 1.3 + Math.random() * 0.35, 0.38, 0.66, 0.88, 0.96, 1.0, 0.85);
    if (Math.random() < 0.6) this.water.add(this.t, x, y + 0.4, z, (Math.random() - 0.5) * 6.4, (8 + Math.random() * 4.5) * K, (Math.random() - 0.5) * 6.4, 1.15 + Math.random() * 0.35, 0.17, 0.36, 0.92, 0.98, 1.0, 0.8);
    if (Math.random() < 0.2) this.smoke.add(this.t, x + (Math.random() - 0.5), y + 3.4 * K + Math.random() * 1.6, z + (Math.random() - 0.5), (Math.random() - 0.5) * 1.4, 0.3, (Math.random() - 0.5) * 1.4, 1.6, 1.2, 3.0, 0.9, 0.96, 1.0, 0.14);
  }
  // пятно на земле: копоть (взрыв) или лужа (гидрант)
  spot(x, z, r, col, a, life, grow = 0) {
    const m = new THREE.Mesh(this.scorchGeo, new THREE.MeshBasicMaterial({ map: this.sootTex, color: col, transparent: true, opacity: a, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    m.position.set(x, groundY(x, z) + 0.035, z); m.rotation.y = Math.random() * 6.28; m.scale.setScalar(grow ? r * 0.25 : r); m.renderOrder = 2; m.userData = { t0: this.t, life, a, r, grow }; this.scene.add(m); this.scorch.push(m);
    if (this.scorch.length > 16) { const o = this.scorch.shift(); this.scene.remove(o); o.material.dispose(); }
  }
  wetSpot(x, z) { this.spot(x, z, 3.4, 0x0e1a2c, 0.42, 48, 5); }
  // разбитый ящик: доски, фрукты, брызги сока. K — вид (wreck.js: CRATE_KINDS), (vx, vz) — чем и куда ударили
  crateBurst(x, y, z, vx, vz, K) {
    const q = this.q, v = Math.hypot(vx, vz), kx = vx * 0.45, kz = vz * 0.45, up = 2.4 + Math.min(4, v * 0.3);
    if (K.planks) { const [n, col, flat] = K.planks; for (let i = Math.round(n * q); i > 0; i--) this.chunks.add(0, { x: x + (Math.random() - 0.5) * 0.6, y: y + 0.2 + Math.random() * 0.6, z: z + (Math.random() - 0.5) * 0.5, vx: kx + (Math.random() - 0.5) * 5, vy: up * (0.5 + Math.random()), vz: kz + (Math.random() - 0.5) * 5, sx: flat ? 0.34 + Math.random() * 0.24 : 0.42 + Math.random() * 0.36, sy: flat ? 0.025 : 0.045, sz: flat ? 0.26 + Math.random() * 0.16 : 0.1, col: Math.random() < 0.5 ? col : dark(col), life: 4 + Math.random() * 3, spin: 11, bounce: flat ? 0.15 : 0.32 }); }
    if (K.balls) { const [n, col, d] = K.balls; for (let i = Math.round(n * Math.max(0.5, q)); i > 0; i--) this.chunks.add(1, { x: x + (Math.random() - 0.5) * 0.6, y: y + 0.6 + Math.random() * 0.4, z: z + (Math.random() - 0.5) * 0.5, vx: kx * 1.2 + (Math.random() - 0.5) * 5.5, vy: up * (0.6 + Math.random() * 0.8), vz: kz * 1.2 + (Math.random() - 0.5) * 5.5, sx: d * (0.9 + Math.random() * 0.2), col, life: 6 + Math.random() * 5, spin: 9, bounce: 0.42 }); }
    if (K.bits) { const [n, col] = K.bits; for (let i = Math.round(n * q); i > 0; i--) this.chunks.add(0, { x: x + (Math.random() - 0.5) * 0.5, y: y + 0.6, z: z + (Math.random() - 0.5) * 0.5, vx: kx + (Math.random() - 0.5) * 6, vy: up * (0.6 + Math.random()), vz: kz + (Math.random() - 0.5) * 6, sx: 0.1 + Math.random() * 0.12, col, life: 3 + Math.random() * 2, spin: 14 }); }
    if (K.juice != null) { const c = K.juice, r = (c >> 16 & 255) / 255, g = (c >> 8 & 255) / 255, b = (c & 255) / 255; for (let i = 0; i < 8; i++) this.smoke.add(this.t, x, y + 0.7, z, kx * 0.4 + (Math.random() - 0.5) * 3.4, 1 + Math.random() * 2.4, kz * 0.4 + (Math.random() - 0.5) * 3.4, 0.5 + Math.random() * 0.3, 0.4, 1.6, r, g, b, 0.55); }
    this.dust(x, z, 0.8);
  }
  // искры и пыль в месте попадания: hard — по железу и камню
  impact(x, y, z, nx, nz, hard = true) {
    const h = 1.4 * U.uHdr.value, n = hard ? 6 : 3;
    for (let i = 0; i < n; i++) this.fire.add(this.t, x, y, z, nx * (1 + Math.random() * 2.5) + (Math.random() - 0.5) * 2.5, 0.6 + Math.random() * 2.4, nz * (1 + Math.random() * 2.5) + (Math.random() - 0.5) * 2.5, 0.16 + Math.random() * 0.22, 0.09, 0.02, 1.0 * h, (hard ? 0.72 : 0.9) * h, (hard ? 0.3 : 0.75) * h, 1);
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
  boom(x, z, k = 1, debris = true) {
    const y = groundY(x, z) + 0.6, h = 1.6 * U.uHdr.value;
    for (let i = 0; i < 16; i++) { const a = Math.random() * 6.28, r = Math.random() * 1.6 * k, v = 1 + Math.random() * 4; this.fire.add(this.t, x + Math.cos(a) * r, y + Math.random() * 1.2, z + Math.sin(a) * r, Math.cos(a) * v, 1.5 + Math.random() * 4, Math.sin(a) * v, 0.45 + Math.random() * 0.5, 2.2 * k, 4.6 * k, 1.0 * h, (0.45 + Math.random() * 0.35) * h, 0.1 * h, 0.9); }
    for (let i = 0; i < 26; i++) { const a = Math.random() * 6.28, v = 4 + Math.random() * 9; this.fire.add(this.t, x, y, z, Math.cos(a) * v, 3 + Math.random() * 8, Math.sin(a) * v, 0.5 + Math.random() * 0.6, 0.3, 0.06, 1.0 * h, 0.8 * h, 0.3 * h, 1); }
    for (let i = 0; i < 12; i++) { const a = Math.random() * 6.28, r = Math.random() * 2 * k; this.smoke.add(this.t + 0.15 + Math.random() * 0.3, x + Math.cos(a) * r, y + 0.6, z + Math.sin(a) * r, Math.cos(a) * 0.8, 2.2 + Math.random() * 1.6, Math.sin(a) * 0.8, 2.0 + Math.random() * 1.4, 1.6, 5.2, 0.16, 0.14, 0.17, 0.62); }
    this.shake = Math.max(this.shake, 1.1 * k);
    this.spot(x, z, 4.6 * k, 0x140c12, 0.78, 90);
    // обломки: куски кузова разлетаются (первые горят на лету), колёса катятся прочь; по земле расходится ударная волна
    if (debris) for (let i = Math.round(15 * this.q); i > 0; i--) { const a = Math.random() * 6.28, v = 4 + Math.random() * 9; this.chunks.add(0, { x: x + Math.cos(a) * 0.8, y: y + 0.4 + Math.random(), z: z + Math.sin(a) * 0.8, vx: Math.cos(a) * v, vy: 5 + Math.random() * 9, vz: Math.sin(a) * v, sx: 0.14 + Math.random() * 0.34, sy: 0.05 + Math.random() * 0.12, sz: 0.14 + Math.random() * 0.4, col: i % 3 ? 0x2a2428 : 0x4a3a36, life: 4.5 + Math.random() * 3, spin: 12, trail: i <= 5 ? 1.3 : 0 }); }
    if (debris) for (let i = 0; i < 2; i++) { const a = Math.random() * 6.28, v = 5 + Math.random() * 5; this.chunks.add(1, { x: x + Math.cos(a), y: y + 0.3, z: z + Math.sin(a), vx: Math.cos(a) * v, vy: 4 + Math.random() * 4, vz: Math.sin(a) * v, sx: 0.64, sy: 0.24, sz: 0.64, col: 0x1c1a1e, life: 8, spin: 7, bounce: 0.5 }); }
    { const r = this.rings[this.ri = (this.ri + 1) % this.rings.length]; r.t = 0; r.k = k; r.m.position.set(x, groundY(x, z) + 0.14, z); r.m.visible = true; }
    this.glow(x, z, 10 * k, 0.14 + 0.5 * U.uNight.value, 0.35); // днём отсвет едва заметен, вечером вспышка освещает улицу
  }
  // вода: всплеск
  splash(x, z) { for (let i = 0; i < 14; i++) { const a = Math.random() * 6.28, v = 1 + Math.random() * 3; this.smoke.add(this.t, x, -1.6, z, Math.cos(a) * v, 3 + Math.random() * 4, Math.sin(a) * v, 0.7 + Math.random() * 0.5, 0.5, 2.0, 0.92, 0.98, 1.0, 0.7); } }
  update(dt, engine, night) {
    this.t += dt; const t = this.t; this.shake *= Math.exp(-dt * 6);
    const C = this.tc, k = 1.6 * U.uHdr.value;
    for (let i = 0; i < NT; i++) { const T = this.tr[i], a = Math.max(0, 1 - (t - T.t0) / T.life) * k; C.setXYZ(i * 2, T.col[0] * a * 0.25, T.col[1] * a * 0.25, T.col[2] * a * 0.25); C.setXYZ(i * 2 + 1, T.col[0] * a, T.col[1] * a, T.col[2] * a); }
    C.needsUpdate = true;
    for (const m of this.scorch) { const d = m.userData, age = t - d.t0; m.material.opacity = d.a * Math.max(0, 1 - age / d.life) * Math.min(1, age * 4); if (d.grow) m.scale.setScalar(d.r * (0.25 + 0.75 * Math.min(1, age / d.grow))); }
    for (const r of this.rings) if (r.m.visible) { r.t += dt; const q = r.t / 0.55; if (q >= 1) r.m.visible = false; else { const e = 1 - (1 - q) * (1 - q); r.m.scale.setScalar((1.4 + 11 * e) * r.k); r.m.material.opacity = (1 - q) * (1 - q) * 0.55 * (0.6 + 0.4 * U.uHdr.value); } }
    for (const G of this.glows) if (G.m.visible) { G.t += dt; const q = G.t / G.life; if (q >= 1) G.m.visible = false; else G.m.material.opacity = G.a * (1 - q) * (0.7 + 0.3 * U.uHdr.value); }
    this.chunks.update(dt, this);
    const cam = engine.camera, Hp = (engine.viewport ? engine.viewport.h : engine.height) * engine.pixelRatio, ps = !cam.isOrthographicCamera;
    const px = ps ? Hp * cam.projectionMatrix.elements[5] / 2 : Hp / Math.max(1e-3, cam.top - cam.bottom); // с перспективой (виды этапа 13) — точек на метр в 1 м от камеры: дым, огонь, брызги и следы пуль иначе пропадали
    this.smoke.flush(t, px, 1 - 0.4 * night, ps); this.fire.flush(t, px, 1, ps); this.water.flush(t, px, 1 - 0.45 * night, ps); this.holes.flush(t, px, 1 - 0.3 * night, ps);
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
  sniper: ['#ff8a3c', '#2a1a22', (g) => { g.fillRect(4, 27, 56, 4); g.fillRect(7, 28, 16, 10); g.fillRect(23, 29, 18, 5); g.fillRect(20, 16, 22, 6); g.fillRect(25, 21, 3, 7); g.fillRect(35, 21, 3, 7); g.fillRect(28, 33, 6, 8); }],
  grenade: ['#4f9a4a', '#16261a', (g) => { g.beginPath(); g.ellipse(32, 38, 12, 14, 0, 0, 7); g.fill(); g.fillRect(27, 15, 10, 10); g.fillRect(36, 15, 9, 4); g.fillRect(42, 17, 4, 15); g.lineWidth = 3; g.strokeStyle = '#16261a'; g.beginPath(); g.arc(22, 18, 5, 0, 7); g.stroke(); }],
  molotov: ['#e8542c', '#2a1420', (g) => { g.beginPath(); g.roundRect(23, 28, 18, 24, 4); g.fill(); g.fillRect(28, 17, 8, 13); g.fillStyle = '#ffd84a'; g.beginPath(); g.moveTo(32, 5); g.quadraticCurveTo(42, 13, 36, 20); g.lineTo(28, 20); g.quadraticCurveTo(24, 13, 32, 5); g.fill(); }],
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
    this.t += dt; const t = this.t, k = 0.75 + (U.uHdr.value - 1) * 0.12, cm = this.eng && this.eng.camera, cp = cm && !cm.isOrthographicCamera ? cm.position : null; // от третьего лица значок у самой камеры не заслоняет экран (этап 13.2)
    for (let i = this.list.length - 1; i >= 0; i--) {
      const it = this.list[i];
      if (it.off > 0) { it.off -= dt; if (it.off <= 0) { it.sp.visible = it.glow.visible = true; } continue; }
      const age = t - it.t0;
      if (it.life && age > it.life) { this.remove(it); continue; }
      const blink = it.life && age > it.life - 4 ? (Math.sin(t * 16) > 0 ? 1 : 0.25) : 1;
      it.sp.position.set(it.x, it.y + 0.75 + Math.sin(t * 2.6 + it.ph) * 0.12, it.z); it.sp.material.opacity = 1; it.sp.visible = (blink > 0.5 || !it.life) && !(cp && (it.x - cp.x) ** 2 + (it.y + 0.75 - cp.y) ** 2 + (it.z - cp.z) ** 2 < 17.6);
      it.glow.material.opacity = (0.5 + 0.3 * Math.sin(t * 3 + it.ph)) * k * blink;
      const dx = it.x - x, dz = it.z - z;
      if (age > 0.35 && dx * dx + dz * dz < r * r && take(it)) { if (it.respawn) { it.off = it.respawn; it.sp.visible = it.glow.visible = false; } else this.remove(it); }
    }
  }
}
void CAM;
