// Полицейский вертолёт (этап 9): прилетает на четырёх звёздах, кружит над героем и светит прожектором.
// Пятно света — глаза полиции: пока оно на герое и тот не в укрытии (под мостом, в зале, на рынке под навесами,
// между контейнерами), полиция знает, где он. Пятно не поспевает за быстрой машиной — так от него и уходят.
// На пяти звёздах с борта стреляет снайпер. Вертолёт можно сбить: дымит, крутится и падает со взрывом.
// Камера смотрит сверху под углом, поэтому вертолёт на высоте виден не над своей точкой на земле, а дальше по экрану;
// чтобы он был над героем, он держится ближе к камере (FAR — на сколько), а пули ищут его там, где он виден (seenAt).
import * as THREE from 'three';
import { CF, CAM, VIEW } from './config.js';
import { groundY, surface, NZ, NORTH } from './map.js';
import { gridY } from './north.js';
import { Batch } from './geom.js';
import { makeMain, addKeepA } from './gfx.js';

// alt — высота; v — скорость (догоняет и быструю машину); ring — радиус круга над героем; spot — радиус пятна;
// lag — как быстро пятно догоняет цель, м/с; snipe — пауза снайпера [от, до]; mega — пауза громкоговорителя; cool — пауза после сбитого
export const HELI = { stars: 4, alt: 26, v: 19, acc: 9, ring: 9, spot: 4.4, lag: 11, hp: 240, snipe: [2.3, 3.6], hit: 0.3, mega: [13, 19], cool: 45, come: 150, r: 2.6 };
const FAR0 = (HELI.alt - 1) / Math.tan(CAM.pitch);
// в видах камеры с перспективой (этап 13) вертолёт виден там, где он есть: держаться ближе к камере не нужно
const farK = () => VIEW.mode === 'iso' ? FAR0 : 0;
const _v = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0), _q = new THREE.Quaternion();

function gradTex(radial) {
  const cv = document.createElement('canvas'); cv.width = cv.height = 64; const g = cv.getContext('2d');
  if (radial) { const gr = g.createRadialGradient(32, 32, 2, 32, 32, 31); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.55, 'rgba(255,255,255,0.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); }
  else { const gr = g.createLinearGradient(0, 0, 0, 64); gr.addColorStop(0, 'rgba(255,255,255,0.9)'); gr.addColorStop(0.6, 'rgba(255,255,255,0.45)'); gr.addColorStop(1, 'rgba(255,255,255,0.22)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); } // луч: у прожектора ярче, к земле тает (верх холста — верх цилиндра)
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export class Heli {
  constructor(scene) {
    this.scene = scene; this.on = false; this.st = 'off'; this.cool = 0; this.hp = HELI.hp; this.t = 0;
    this.x = 0; this.y = HELI.alt; this.z = 0; this.vx = 0; this.vz = 0; this.a = 0; this.spin = 0; this.ring = Math.random() * 6.28;
    this.sx = 0; this.sz = 0; this.sees = false; this.seenT = 0; this.snipeT = 3; this.megaT = 4; this.smokeT = 0; this.vy = 0; this.events = [];
    this.stats = { came: 0, downed: 0, shots: 0, seen: 0 };
    this.build();
  }
  build() {
    const g = this.group = new THREE.Group(); g.visible = false; g.rotation.order = 'YXZ'; this.scene.add(g);
    const W = 0xf4f6fa, NAVY = 0x1f3f8a, DARK = 0x2a2e38, b = new Batch();
    // корпус: бочка с носом, синяя полоса, хвостовая балка, киль, стабилизатор, полозья
    b.cyl(0, 0.55, 0, 0.92, 0.92, 1.25, 16, W, { top: W, bot: true });
    b.push(new THREE.Matrix4().makeRotationX(Math.PI / 2).setPosition(0, 1.18, -1.35)); b.cyl(0, 0, 0, 0.62, 0.92, 1.4, 16, W, { cap: false }); b.pop();
    b.push(new THREE.Matrix4().makeRotationX(-Math.PI / 2).setPosition(0, 1.18, 1.35)); b.cyl(0, 0, 0, 0.92, 0.25, 1.15, 16, W, { cap: true }); b.pop();
    b.box(0, 0.9, 0, 1.9, 0.2, 2.75, NAVY);
    b.push(new THREE.Matrix4().makeRotationX(Math.PI / 2).setPosition(0, 1.32, -2.6)); b.cyl(0, 0, 0, 0.3, 0.13, 3.3, 10, W); b.pop();
    b.box(0, 1.32, -5.75, 0.09, 1.25, 0.8, NAVY); b.box(0, 1.25, -5.1, 1.5, 0.07, 0.42, NAVY); b.box(0, 1.65, -4.3, 0.05, 0.05, 0.05, W);
    b.box(0, 1.98, -0.1, 0.5, 0.36, 1.2, W); b.cyl(0, 2.15, -0.1, 0.11, 0.11, 0.4, 8, DARK); // кожух мотора и вал винта
    for (const s of [-1, 1]) { b.box(s * 0.78, 0.06, 0.05, 0.08, 0.08, 3.1, DARK); b.box(s * 0.62, 0.06, 0.75, 0.06, 0.6, 0.07, DARK); b.box(s * 0.62, 0.06, -0.65, 0.06, 0.6, 0.07, DARK); }
    b.box(0, 0.32, 1.95, 0.32, 0.22, 0.32, DARK); // прожектор под носом
    const mat = makeMain(); const body = new THREE.Mesh(b.build(), mat); body.castShadow = true; g.add(body);
    // стекло кабины
    const cg = new THREE.SphereGeometry(1, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.55); cg.scale(0.86, 0.78, 1.15);
    const cab = new THREE.Mesh(cg, new THREE.MeshStandardMaterial({ color: 0x24426e, roughness: 0.15, metalness: 0.4 })); cab.position.set(0, 1.1, 0.95); cab.rotation.x = 0.35; g.add(cab);
    // винты
    const rb = new Batch(); for (let i = 0; i < 4; i++) { rb.push(new THREE.Matrix4().makeRotationY(i * Math.PI / 2)); rb.box(0, 0, 2.75, 0.3, 0.05, 5.5, DARK); rb.pop(); }
    this.rotor = new THREE.Mesh(rb.build(), mat); this.rotor.position.set(0, 2.5, -0.1); this.rotor.castShadow = true; g.add(this.rotor);
    const disc = new THREE.Mesh(new THREE.CircleGeometry(5.6, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x1a1c22, transparent: true, opacity: 0.16, depthWrite: false }));
    disc.position.set(0, 2.52, -0.1); g.add(disc); this.disc = disc;
    const tb = new Batch(); tb.box(0, 0, 0, 0.04, 1.3, 0.14, DARK); tb.box(0, 0, 0, 0.04, 0.14, 1.3, DARK);
    this.tail = new THREE.Mesh(tb.build(), mat); this.tail.position.set(0.12, 1.45, -5.75); g.add(this.tail);
    // мигалки: красная и синяя под брюхом, белая на хвосте
    this.lamps = [0xff2a3a, 0x2a6aff, 0xffffff].map((c, i) => { const m = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 6), new THREE.MeshBasicMaterial({ color: c, toneMapped: false })); m.position.set(i === 2 ? 0 : (i ? 0.45 : -0.45), i === 2 ? 2.0 : 0.42, i === 2 ? -6.1 : -0.4); g.add(m); return m; });
    // луч прожектора и пятно на земле (в мире, не в группе: тянутся от вертолёта к цели)
    const cone = new THREE.CylinderGeometry(0.06, 1, 1, 20, 1, true); cone.translate(0, -0.5, 0);
    this.beam = new THREE.Mesh(cone, addKeepA(new THREE.MeshBasicMaterial({ map: gradTex(false), color: 0xfff3d6, transparent: true, opacity: 0.2, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false })));
    this.beam.visible = false; this.beam.renderOrder = 8; this.scene.add(this.beam);
    this.spotM = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), addKeepA(new THREE.MeshBasicMaterial({ map: gradTex(true), color: 0xfff1cc, transparent: true, opacity: 0.6, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false })));
    this.spotM.visible = false; this.spotM.renderOrder = 7; this.scene.add(this.spotM);
  }
  // где вертолёт виден на земле (куда наводить прицел): точка, над которой он на экране
  seenAt(out = {}) { if (VIEW.mode !== 'iso') { out.x = this.x; out.z = this.z; return out; } const k = (this.y - 1) / Math.tan(CAM.pitch); out.x = this.x + CF.x * k; out.z = this.z + CF.z * k; return out; }
  get alive() { return this.on && this.st !== 'crash'; }
  spawn(hx, hz) {
    // заходит со стороны, откуда его не видно: за кадром, сзади-сбоку
    const a = Math.random() * Math.PI * 2;
    const FAR = farK(); this.x = hx - CF.x * FAR + Math.sin(a) * HELI.come; this.z = hz - CF.z * FAR + Math.cos(a) * HELI.come; this.y = HELI.alt + 6;
    this.vx = this.vz = 0; this.vy = 0; this.hp = HELI.hp; this.st = 'come'; this.on = true; this.t = 0; this.sees = false; this.seenT = 0; this.snipeT = 3; this.megaT = 5;
    this.seenT = 99; this.sx = hx + Math.sin(a) * 30; this.sz = hz + Math.cos(a) * 30; this.group.visible = true; this.beam.visible = this.spotM.visible = true; this.stats.came++;
  }
  hurt(d) { if (!this.alive) return false; this.hp -= d; if (this.hp <= 0) { this.st = 'crash'; this.vy = 0; this.events.push({ t: 'crash' }); return true; } return false; }
  // над чем держать высоту (этап 27): холм под вертолётом, холм по курсу через 1,5 и 3 с и земля под героем
  ground(hero) {
    let y = 0; for (const t of [0, 1.5, 3]) { const x = this.x + this.vx * t, z = this.z + this.vz * t; if (z < NZ) y = Math.max(y, gridY(NORTH.H, x, z)); }
    return hero.z < NZ ? Math.max(y, gridY(NORTH.H, hero.x, hero.z) - 8) : y;
  }
  off() { this.on = false; this.st = 'off'; this.group.visible = false; this.beam.visible = this.spotM.visible = false; this.sees = false; }
  // hero — герой; want — нужен ли вертолёт (звёзд хватает); cover — герой в укрытии от воздуха; last — где его видели в последний раз;
  // night — 0…1. Возвращает, видит ли он героя
  update(dt, hero, want, cover, last, night) {
    this.events.length = 0; this.cool -= dt;
    if (!this.on) { if (want && this.cool <= 0) this.spawn(hero.x, hero.z); else return false; }
    this.t += dt; this.spin += dt * (this.st === 'crash' ? 34 : 28);
    if (this.st === 'crash') {
      // падает, крутясь вокруг вала; у земли (или воды) — взрыв
      this.vy -= dt * 9; this.y += this.vy * dt; this.a += dt * 5; this.x += this.vx * dt; this.z += this.vz * dt; this.vx *= Math.exp(-dt * 0.6); this.vz *= Math.exp(-dt * 0.6);
      this.smokeT -= dt; if (this.smokeT <= 0) { this.smokeT = 0.05; this.events.push({ t: 'smoke', x: this.x, y: this.y + 1.2, z: this.z }); }
      const gy = surface(this.x, this.z) === 'water' ? 0 : groundY(this.x, this.z);
      if (this.y <= gy + 0.6) { this.events.push({ t: 'boom', x: this.x, z: this.z, water: gy === 0 && surface(this.x, this.z) === 'water' }); this.off(); this.cool = HELI.cool; this.stats.downed++; return false; }
      this.sync(dt, night, false); return false;
    }
    if (!want && this.st !== 'leave') this.st = 'leave';
    // куда лететь: над героем по кругу, с упреждением по его скорости; потерял — кружит над местом, где видели
    let tx, tz, sp = HELI.v;
    if (this.st === 'leave') { const l = Math.hypot(this.x - hero.x, this.z - hero.z) || 1; tx = this.x + (this.x - hero.x) / l * 60; tz = this.z + (this.z - hero.z) / l * 60; this.y += dt * 3; if (l > 190) { this.off(); this.cool = 8; return false; } }
    else {
      this.ring += dt * 0.32;
      // летит на вызов — к герою (полиция по рации знает район); над местом — ищет пятном, нашёл — держит
      const come = this.st === 'come', hv = Math.hypot(hero.vx || 0, hero.vz || 0), seen = this.sees || this.seenT < 2.5, fol = seen || come, cx = fol ? hero.x + (hero.vx || 0) * 0.9 : last.x, cz = fol ? hero.z + (hero.vz || 0) * 0.9 : last.z;
      const r = seen ? HELI.ring : 16, FAR = farK(); tx = cx + Math.sin(this.ring) * r - CF.x * FAR; tz = cz + Math.cos(this.ring) * r - CF.z * FAR;
      sp = Math.max(HELI.v, hv * 1.2); if (this.st === 'come' && Math.hypot(tx - this.x, tz - this.z) < 40) this.st = 'track';
      this.y += (HELI.alt + this.ground(hero) - this.y) * Math.min(1, dt * 0.8);
      // прожектор: на героя, если тот на виду; иначе шарит вокруг места, где видели
      const ox = come ? hero.x : last.x, oz = come ? hero.z : last.z, ax = seen ? hero.x : ox + Math.sin(this.t * 0.9) * 11, az = seen ? hero.z : oz + Math.sin(this.t * 0.63 + 1) * 11;
      const dx = ax - this.sx, dz = az - this.sz, d = Math.hypot(dx, dz), m = HELI.lag * dt * (seen ? 1 : 0.7);
      if (d > m) { this.sx += dx / d * m; this.sz += dz / d * m; } else { this.sx = ax; this.sz = az; }
    }
    // полёт: разгон к цели, не быстрее sp
    { const dx = tx - this.x, dz = tz - this.z, d = Math.hypot(dx, dz) || 1, want_ = Math.min(sp, d * 0.9), wx = dx / d * want_, wz = dz / d * want_, k = Math.min(1, dt * HELI.acc / Math.max(1, sp) * 2.2);
      this.vx += (wx - this.vx) * k; this.vz += (wz - this.vz) * k; this.x += this.vx * dt; this.z += this.vz * dt;
      const hv = Math.hypot(this.vx, this.vz), face = hv > 3 ? Math.atan2(this.vx, this.vz) : Math.atan2(hero.x - this.x, hero.z - this.z); let da = face - this.a; da = Math.atan2(Math.sin(da), Math.cos(da)); this.a += da * Math.min(1, dt * 1.6); }
    // видит ли: пятно на герое, герой не в укрытии
    const was = this.sees;
    this.sees = this.st !== 'leave' && this.st !== 'come' && !cover && Math.hypot(hero.x - this.sx, hero.z - this.sz) < HELI.spot * 1.15;
    if (this.sees) { this.seenT = 0; if (!was) this.stats.seen++; } else this.seenT += dt;
    this.snipeT -= dt; this.megaT -= dt;
    if (this.sees && this.megaT <= 0) { this.megaT = HELI.mega[0] + Math.random() * (HELI.mega[1] - HELI.mega[0]); this.events.push({ t: 'mega' }); }
    this.sync(dt, night, true);
    return this.sees;
  }
  // выстрел снайпера: true — пора стрелять (решает игра — на пяти звёздах и если видит)
  snipe() { if (!this.sees || this.snipeT > 0) return false; this.snipeT = HELI.snipe[0] + Math.random() * (HELI.snipe[1] - HELI.snipe[0]); this.stats.shots++; return true; }
  sync(dt, night, beam) {
    const g = this.group, hv = Math.hypot(this.vx, this.vz), fx = Math.sin(this.a), fz = Math.cos(this.a), vf = this.vx * fx + this.vz * fz, vl = this.vx * fz - this.vz * fx;
    g.position.set(this.x, this.y, this.z); g.rotation.set(Math.min(0.32, vf * 0.018), this.a, Math.max(-0.3, Math.min(0.3, -vl * 0.018)) + (this.st === 'crash' ? Math.sin(this.t * 7) * 0.2 : 0));
    this.rotor.rotation.y = this.spin; this.tail.rotation.x = this.spin * 1.7; this.disc.material.opacity = 0.12 + 0.06 * Math.sin(this.spin * 0.5);
    const p = (this.t * 1.6) % 1; this.lamps[0].visible = p < 0.12; this.lamps[1].visible = p > 0.5 && p < 0.62; this.lamps[2].visible = (this.t * 1.1) % 1 < 0.08;
    void hv;
    // луч: от прожектора под носом к пятну; днём еле виден, ночью — столб света
    if (!beam) { this.beam.visible = this.spotM.visible = false; return; }
    _v.set(0, 0.32, 1.95).applyEuler(g.rotation).add(g.position);
    const gy = groundY(this.sx, this.sz) + 0.06, dx = this.sx - _v.x, dy = gy - _v.y, dz = this.sz - _v.z, L = Math.hypot(dx, dy, dz);
    this.beam.position.copy(_v); _q.setFromUnitVectors(_up, _v.set(-dx / L, -dy / L, -dz / L)); this.beam.quaternion.copy(_q); this.beam.scale.set(HELI.spot * 0.95, L, HELI.spot * 0.95);
    this.beam.material.opacity = 0.05 + 0.2 * night; this.beam.visible = true;
    this.spotM.position.set(this.sx, gy, this.sz); this.spotM.scale.setScalar(HELI.spot * 2.2); this.spotM.material.opacity = (0.28 + 0.55 * night) * (this.sees ? 1.15 : 1); this.spotM.visible = true;
  }
}
