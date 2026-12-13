// Заслоны и шипы (этап 9). На трёх звёздах полиция встречает машину героя на мосту: поперёк полотна — патрульные
// машины с мигалками, перед ними — лента шипов, за машинами — полицейские с оружием. Проскочить можно тараном
// (машины заслона настоящие — их растолкать) или в объезд по другому мосту. На обычных улицах впереди по ходу
// кладут одиночную ленту шипов. Шины, проехавшие по шипам, лопаются: машина медленнее и рыскает — до ремонта.
import * as THREE from 'three';
import { BRIDGES, nearestEdge, surface, groundY } from './map.js';
import { lightBar, flashBar } from './traffic.js';
import { makeMain } from './gfx.js';
import { Batch } from './geom.js';

// stars — с какого розыска; ahead — на каком расстоянии до въезда на мост ставят [от, до]; spikeAt — шипы перед машинами;
// life — сколько стоит заслон; cool — пауза между заслонами; strip — одиночные шипы: через сколько секунд, на каком расстоянии впереди
export const BLOCK = { stars: 3, ahead: [45, 190], spikeAt: 9, life: 75, cool: 22, cops: 3, strip: { cool: 26, ahead: 85, life: 45 }, w: 0.55 };
const ZERO = 1e-4;

// лента шипов: тёмная полоса с рядом стальных зубьев; длина — 1 м (растягивается по ширине дороги)
function stripGeo() {
  const b = new Batch(); b.box(0, 0.005, 0, 1, 0.045, BLOCK.w, 0x2a2a30);
  for (let i = 0; i < 14; i++) { const x = -0.48 + i * (0.96 / 13); for (const z of [-0.14, 0.14]) b.box(x, 0.04, z, 0.025, 0.07, 0.025, 0xc8ccd4); }
  for (const x of [-0.5, 0.5]) b.box(x, 0.0, 0, 0.04, 0.06, BLOCK.w + 0.1, 0xffc12a);
  return b.build();
}
// конус: оранжевый с белой полосой
function coneGeo() { const b = new Batch(); b.box(0, 0, 0, 0.42, 0.04, 0.42, 0x2a2a30); b.cyl(0, 0.04, 0, 0.17, 0.035, 0.62, 10, 0xff6a1a); b.cyl(0, 0.3, 0, 0.11, 0.095, 0.1, 10, 0xfff6ea, { cap: false }); return b.build(); }

export class Roadblocks {
  constructor(game) {
    this.g = game; this.blocks = []; this.strips = []; this.cool = 6; this.stripT = 14; this.t = 0;
    this.mat = makeMain(); this.sGeo = stripGeo(); this.cGeo = coneGeo();
    this.stats = { blocks: 0, strips: 0, pops: 0, rammed: 0 };
  }
  // мост впереди по ходу машины: въезд в ahead метрах, за ним — заслон у дальнего конца
  bridgeAhead(car) {
    const vx = car.vx, vz = car.vz, v = Math.hypot(vx, vz); if (v < 6 || Math.abs(vx) < v * 0.72) return null;
    const dir = Math.sign(vx);
    for (const B of BRIDGES) {
      if (Math.abs(car.z - B.z) > B.hw + 26) continue;
      const enter = dir > 0 ? B.x0 : B.x1, exit = dir > 0 ? B.x1 : B.x0, d = (enter - car.x) * dir;
      const on = car.x > B.x0 && car.x < B.x1, left = (exit - car.x) * dir;
      if ((d > BLOCK.ahead[0] && d < BLOCK.ahead[1]) || (on && left > 70)) return { B, dir, x: exit - dir * 14 };
    }
    return null;
  }
  deploy(B, dir, bx) {
    const g = this.g, V = g.vehicles, P = g.police, hw = B.half - 0.4, n = Math.max(2, Math.ceil(hw * 2 / 4.3)), face = dir > 0 ? -Math.PI / 2 : Math.PI / 2; // поперёк всего моста, с тротуарами
    const blk = { B, dir, x: bx, z: B.z, t: 0, cars: [], cones: [], cops: [], strip: null, passed: false, warned: false };
    for (let i = 0; i < n; i++) {
      const z = B.z - hw + (i + 0.5) * (hw * 2 / n), tilt = (i % 2 ? 1 : -1) * 0.5, x = bx + (i % 2 ? dir * 1.2 : 0);
      const c = V.spawn('police', null, x, z, face + tilt, { tag: 'block' }); c.keep = 1e9; c.block = blk;
      const bar = lightBar(1.62); bar.visible = true; c.group.add(bar); c.bar = bar; blk.cars.push(c);
    }
    // шипы перед машинами — во всю ширину полотна
    blk.strip = this.addStrip(bx - dir * BLOCK.spikeAt, B.z, 0, hw * 2 + 0.4, blk); // шипы — перед машинами, навстречу герою
    for (const s of [-1, 1]) { const m = new THREE.Mesh(this.cGeo, this.mat); m.position.set(bx - dir * (BLOCK.spikeAt + 1.2), groundY(bx, B.z + s * (B.hw - 0.3)), B.z + s * (B.hw - 0.3)); m.castShadow = true; g.engine.scene.add(m); blk.cones.push(m); }
    // полицейские за машинами: стоят, целятся навстречу; проскочил мимо — бегут следом
    for (let i = 0; i < BLOCK.cops; i++) {
      const z = B.z + (i - (BLOCK.cops - 1) / 2) * (B.hw * 0.62), x = bx + dir * 2.6; // за машинами
      const ag = P.addCop(x, z, face + Math.PI, { post: { x, z, a: dir > 0 ? -Math.PI / 2 : Math.PI / 2 } }); if (ag) blk.cops.push(ag);
    }
    this.blocks.push(blk); this.stats.blocks++; this.stripT = Math.max(this.stripT, 20);
    g.radio('block'); return blk;
  }
  // лента шипов: середина (x, z), a — поворот (0 — поперёк оси x), len — длина
  addStrip(x, z, a, len, blk = null) {
    const m = new THREE.Mesh(this.sGeo, this.mat); m.position.set(x, groundY(x, z) + 0.01, z); m.rotation.y = -a - Math.PI / 2; m.scale.set(len, 1, 1); // длинная сторона ленты — поперёк дороги: (−sin a, cos a) m.receiveShadow = true;
    this.g.engine.scene.add(m);
    const s = { x, z, a, len, m, blk, t: 0, hit: false }; this.strips.push(s); return s;
  }
  removeStrip(s) { const i = this.strips.indexOf(s); if (i >= 0) this.strips.splice(i, 1); this.g.engine.scene.remove(s.m); }
  remove(blk) {
    const g = this.g, i = this.blocks.indexOf(blk); if (i >= 0) this.blocks.splice(i, 1);
    for (const c of blk.cars) if (!c.gone && c !== g.hero.car) { if (c.dead) { c.keep = 0; c.block = null; } else g.vehicles.remove(c); } // обломки и угнанная машина остаются
    for (const m of blk.cones) g.engine.scene.remove(m);
    if (blk.strip) this.removeStrip(blk.strip);
    for (const ag of blk.cops) if (g.police.cops.includes(ag) && ag.st === 'post') g.police.dismiss(ag);
  }
  clear() { for (const b of [...this.blocks]) this.remove(b); for (const s of [...this.strips]) this.removeStrip(s); }
  // где колёса машины сейчас: [x, z] × 4 (перед левое, перед правое, зад левое, зад правое)
  wheels(car, out) {
    const fx = Math.sin(car.a), fz = Math.cos(car.a), lx = fz, lz = -fx, L = car.len * 0.36, W = car.wid * 0.42;
    [[L, W], [L, -W], [-L, W], [-L, -W]].forEach(([f, l], i) => { out[i][0] = car.x + fx * f + lx * l; out[i][1] = car.z + fz * f + lz * l; });
    return out;
  }
  // колёса, проехавшие по ленте: у каждого своя шина (car.flats — какие лопнули). Колесо за кадр может перескочить узкую ленту,
  // поэтому проверяется отрезок пути колеса от прошлого кадра до этого (car.wPrev)
  overStrip(car, s) {
    const ca = Math.cos(s.a), sa = Math.sin(s.a), half = BLOCK.w * 0.5 + 0.12; let n = 0; // ось ленты: поперёк — (cos a, sin a), вдоль — (−sin a, cos a)
    car.flats = car.flats || [false, false, false, false];
    const now = this.wheels(car, this._wn || (this._wn = [[0, 0], [0, 0], [0, 0], [0, 0]])), prev = car.wPrev || now;
    for (let i = 0; i < 4; i++) {
      if (car.flats[i]) continue;
      const ax = prev[i][0] - s.x, az = prev[i][1] - s.z, bx = now[i][0] - s.x, bz = now[i][1] - s.z;
      const c0 = ax * ca + az * sa, c1 = bx * ca + bz * sa, al0 = -ax * sa + az * ca, al1 = -bx * sa + bz * ca; // поперёк и вдоль: было и стало
      let hit = Math.abs(c1) < half && Math.abs(al1) < s.len / 2;
      if (!hit && c0 * c1 < 0) { const k = c0 / (c0 - c1), al = al0 + (al1 - al0) * k; hit = Math.abs(al) < s.len / 2; } // перескочило за кадр
      if (hit) { car.flats[i] = true; n++; }
    }
    if (n) { car.flat = car.flats.filter(Boolean).length; if (car.recalc) car.recalc(); }
    return n;
  }
  update(dt, hero, stars) {
    const g = this.g; this.t += dt; this.cool -= dt; this.stripT -= dt;
    const car = hero.mode === 'car' ? hero.car : null;
    // заслон на мосту впереди
    if (car && stars >= BLOCK.stars && this.cool <= 0 && !this.blocks.length) { const q = this.bridgeAhead(car); if (q) { this.deploy(q.B, q.dir, q.x); this.cool = BLOCK.cool; } }
    // одиночная лента шипов впереди по ходу — на обычной улице
    if (car && stars >= BLOCK.stars && this.stripT <= 0 && car.speed > 9 && !this.blocks.length && !this.strips.some(s => !s.blk)) { // при заслоне впереди одиночных шипов не кладут
      this.stripT = BLOCK.strip.cool;
      const v = car.speed || 1, ax = car.x + car.vx / v * BLOCK.strip.ahead, az = car.z + car.vz / v * BLOCK.strip.ahead, ne = nearestEdge(ax, az);
      if (ne && !ne.e.bridge && ne.t > 0.18 && ne.t < 0.82 && ne.d < ne.e.hw && Math.abs(ne.tx * car.vx + ne.tz * car.vz) > v * 0.7 && surface(ne.px, ne.pz) === 'road') {
        const s = this.addStrip(ne.px, ne.pz, Math.atan2(ne.tz, ne.tx), ne.e.hw * 2 + 0.3); s.life = BLOCK.strip.life; this.stats.strips++;
        const ox = -ne.tz, oz = ne.tx, side = (this.stats.strips % 2 ? 1 : -1), cx = ne.px + ox * side * (ne.e.hw + 1.6), cz = ne.pz + oz * side * (ne.e.hw + 1.6);
        if (surface(cx, cz) !== 'water') { const ag = g.police.addCop(cx, cz, Math.atan2(car.x - cx, car.z - cz), { post: { x: cx, z: cz, a: Math.atan2(car.x - cx, car.z - cz) } }); if (ag) s.cop = ag; }
      }
    }
    // шипы: какие колёса машины героя проехали
    if (car && car.wPrev && car.wPrevAt !== car) car.wPrev = null;
    for (const s of [...this.strips]) {
      s.t += dt;
      if (car && Math.abs(car.x - s.x) < s.len / 2 + 4 && Math.abs(car.z - s.z) < s.len / 2 + 4) {
        const n = this.overStrip(car, s);
        if (n) { s.hit = true; this.stats.pops += n; g.tirePop(car, n); }
      }
      if (!s.blk && (s.t > (s.life || 45) || stars === 0 || Math.hypot(hero.x - s.x, hero.z - s.z) > 160)) { if (s.cop && g.police.cops.includes(s.cop) && s.cop.st === 'post') g.police.dismiss(s.cop); this.removeStrip(s); }
    }
    if (car) { const w = car.wPrev || (car.wPrev = [[0, 0], [0, 0], [0, 0], [0, 0]]); this.wheels(car, w); car.wPrevAt = car; } // где колёса были в этом кадре — для следующего
    // заслоны: мигалки, предупреждение, снять, когда не нужны
    for (const blk of [...this.blocks]) {
      blk.t += dt;
      for (const c of blk.cars) if (c.bar && !c.gone) { c.bar.visible = !c.dead && c !== hero.car; if (c.bar.visible) flashBar(c.bar, this.t + c.uid * 0.13); if (c.speed > 2 && !c.rammed) { c.rammed = true; this.stats.rammed++; } }
      const d = Math.hypot(hero.x - blk.x, hero.z - blk.z), ahead = (blk.x - hero.x) * blk.dir > 0;
      if (!blk.warned && car && ahead && d < 95) { blk.warned = true; g.ui.toast(`Впереди заслон: ${blk.B.name}!`, 2.6, 'bad'); }
      if (!blk.passed && (hero.x - blk.x) * blk.dir > 3 && Math.abs(hero.z - blk.z) < blk.B.half + 2) { blk.passed = true; for (const ag of blk.cops) if (ag.st === 'post') ag.st = 'chase'; } // проскочил — погоня
      const far = ahead ? d > 520 : d > 200, old = blk.t > BLOCK.life && d > 90; // мост длинный: заслон впереди ждёт и за полкилометра
      if (stars < 2 || far || old) this.remove(blk);
    }
  }
  // для радара: заслоны и ленты шипов
  blips(out) { for (const b of this.blocks) out.push({ x: b.x, z: b.z, col: '#ff4f6a', r: 5.5, sq: true, edge: true, letter: '' }); for (const s of this.strips) if (!s.blk) out.push({ x: s.x, z: s.z, col: '#ffc12a', r: 3.5, sq: true, edge: false, letter: '' }); }
}
void ZERO;
