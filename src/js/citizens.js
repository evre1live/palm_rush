// Жители заняты делом (этап 9): туристы фотографируют отель, пляж и мост (и героя, если он рядом); свидетели
// снимают драку и стрельбу на камеру — пока снимают, розыск не тает; свидетель без полиции рядом бежит к
// телефону-автомату — дозвонится, и полиция узнает о преступлении (успеешь напугать — не дозвонится);
// к сбитым и подстреленным приезжает скорая: двое в белом поднимают пострадавшего на ноги.
import * as THREE from 'three';
import { BRIDGES, BEACH, BW, CURB, surface, groundY, sandY, nearestEdge, pushOut, rayHit } from './map.js';
import { placeById } from './plan.js';
import { randomLook } from './people.js';
import { turn } from './peds.js';
import { rng } from './geom.js';
import { STREET } from './streetprops.js';
import { lightBar, flashBar } from './traffic.js';

// film — с какого расстояния снимают и сколько секунд; filmK — сколько секунд съёмки без розыска до звонка в полицию;
// call — с какого расстояния свидетель бежит звонить, booth — как далеко ищет будку, callT — сколько говорит;
// amb — через сколько едет скорая, maxT — сколько её ждать, medic — сколько секунд помогают
export const CIT = { film: 28, filmT: 9, filmSee: 32, filmK: 8, call: 34, booth: 75, callT: 4.5, callMax: 30, amb: 5, maxT: 75, medic: 5.5, photoR: 13 };
const FILM_CRIMES = { shots: 1, kill: 1, punch: 1, mug: 1, jack: 1, runover: 1, hitcop: 1, killcop: 1, boom: 1, copcar: 1 };
const AMB_BAR = [0xff2a1a, 0xf4f6ff];

export class Citizens {
  constructor(game) {
    this.g = game; this.R = rng(2468); this.photos = []; this.booths = []; this.callers = []; this.amb = null; this.queue = []; this.t = 0; this.filmK = 0; this.filmSaid = false;
    this.stats = { calls: 0, called: 0, stopped: 0, filmed: 0, photos: 0, shots: 0, amb: 0, revived: 0 };
  }
  // телефонные будки — места моделей st-booth (их записала штамповка); перед будкой — точка, где стоит звонящий
  init(sprops) {
    this.booths = (sprops ? sprops.spots(STREET.booth) : []).map(b => { const fx = b.x + Math.sin(b.ry) * 0.85, fz = b.z + Math.cos(b.ry) * 0.85; const ok = surface(fx, fz) !== 'water'; return { x: b.x, z: b.z, fx: ok ? fx : b.x + 0.85, fz: ok ? fz : b.z }; });
    this.spawnPhotographers();
  }
  spawnPhotographers() {
    const g = this.g, spots = [], R = this.R;
    const add = (x, z, a, y) => { if (surface(x, z) === 'water') return; spots.push({ x, z, a, y: y !== undefined ? y : groundY(x, z) }); };
    const home = placeById('home'); if (home) for (const s of [-1, 1]) { const tx = -home.nz, tz = home.nx; for (const o of [5.5, 4.2, 3.2]) { const x = home.x + home.nx * o + tx * s * 7, z = home.z + home.nz * o + tz * s * 7; if (surface(x, z) === 'walk') { add(x, z, Math.atan2(-home.nx, -home.nz) + s * 0.25, CURB); break; } } }
    for (const dz of [-24, 18]) { const x = BEACH.x0 + 15, z = (BEACH.z0 + BEACH.z1) / 2 + dz; add(x, z, Math.PI / 2 + R.range(-0.3, 0.3), sandY(BEACH, x)); }
    const bay = BRIDGES.find(b => b.id === 'bay'); if (bay) { const x = (bay.x0 + bay.x1) / 2 + 12, z = bay.z + bay.hw + BW * 0.5; add(x, z, 0, CURB); }
    const mk = placeById('market'); if (mk) { const x = mk.x + mk.nx * 3.5, z = mk.z + mk.nz * 3.5; if (surface(x, z) === 'walk') add(x, z, Math.atan2(-mk.nx, -mk.nz), CURB); }
    for (const s of spots) {
      const look = randomLook(rng(Math.floor(Math.abs(s.x * 31 + s.z * 7))), { cast: 'tourist', legs: 'shorts', hat: R() < 0.6 ? 'straw' : 'cap', bag: null, glasses: R() < 0.5 });
      const p = g.people.add({ x: s.x, z: s.z, a: s.a, y: s.y, look, seed: 6100 + this.photos.length });
      if (!p) continue;
      p.static = false; p.wpn = 'camera'; this.photos.push({ p, a: s.a, t: R() * 5, next: 2 + R() * 5, shoot: 0, hero: false });
    }
  }
  // преступление героя: свидетели рядом достают камеры
  crime(kind, x, z) {
    if (!FILM_CRIMES[kind]) return;
    const P = this.g.peds, R = this.R; let n = 0;
    for (const w of P.walkers) {
      if (n >= 2) break; if (w.cop || w.held || w.st === 'down' || w.st === 'knock' || w.st === 'film' || w.st === 'call' || w.st === 'calling' || w.st === 'cower') continue;
      const d = Math.hypot(w.p.x - x, w.p.z - z); if (d > CIT.film || d < 6) continue;
      if (!w.brave && R() > 0.3) continue;
      w.st = 'film'; w.t = 0; w.filmT = CIT.filmT + R() * 3; w.p.moving = false; w.p.static = false; n++; this.stats.filmed++;
    }
  }
  // свидетель (полиции рядом нет): бежит к ближайшей будке; true — побежал (полиция узнает потом)
  witness(kind, x, z) {
    const run = this.callers.find(c => !c.done);
    if (run) { run.report.push(kind); return true; } // уже бежит — расскажет и об этом
    let booth = null, bd = CIT.booth; for (const b of this.booths) { const d = Math.hypot(b.x - x, b.z - z); if (d < bd) { bd = d; booth = b; } }
    if (!booth) return false;
    let best = null, bw = CIT.call;
    for (const w of this.g.peds.walkers) { if (w.cop || w.held || w.st === 'down' || w.st === 'knock' || w.st === 'film' || w.st === 'cower') continue; const d = Math.hypot(w.p.x - x, w.p.z - z) + Math.hypot(w.p.x - booth.x, w.p.z - booth.z) * 0.5; if (d < bw + 30) { if (!best || d < bw) { bw = d; best = w; } } }
    if (!best) return false;
    best.st = 'call'; best.t = 0; best.booth = booth; best.called = false; best.callT = CIT.callT; best.callMax = CIT.callMax; best.p.act = null; best.p.moving = true; best.p.static = false;
    this.callers.push({ w: best, report: [kind], x, z, done: false, t: 0 }); this.stats.calls++;
    this.g.ui.toast('Свидетель бежит к телефону — остановите его!', 2.8, 'bad');
    return true;
  }
  // события прохожих: начал звонить (голос в трубку); дозвонился — это видно по w.called в update
  event(e) { if (e.t === 'call') this.g.say('booth_call', e.x, e.z, 1); }
  reported(c) {
    const g = this.g; c.done = true; c.ok = true; this.stats.called++;
    for (const k of c.report.slice(0, 24)) g.police.crime(k, c.x, c.z, true); // рассказал обо всём, что видел, пока бежал
    g.police.atLeast(1); g.police.lastSeen.x = c.x; g.police.lastSeen.z = c.z; // вызов — это минимум одна звезда
    g.ui.toast('Свидетель дозвонился — полиция едет', 2.6, 'bad');
  }
  // новая игра: никто не бежит звонить, скорая никуда не едет
  reset() {
    if (this.amb) this.endAmb(false); if (this.leaving && !this.leaving.gone) this.g.traffic.removeCar(this.leaving); this.leaving = null;
    for (const c of this.callers) if (!c.done && (c.w.st === 'call' || c.w.st === 'calling')) { c.w.st = 'return'; c.w.t = 0; c.w.p.act = null; c.w.p.wpn = null; c.w.rs = this.g.peds.project(c.w.path, c.w.p.x, c.w.p.z); }
    this.callers.length = 0; this.queue.length = 0; this.filmK = 0; this.filmSaid = false; this.g.police.filmed = false;
  }
  // сбили или подстрелили прохожего — скорая
  victim(w) { if (!w || w.cop) return; if (this.queue.some(q => q.w === w) || (this.amb && this.amb.w === w)) return; this.queue.push({ w, x: w.p.x, z: w.p.z, t: 0 }); }
  dispatch(q) {
    const g = this.g, T = g.traffic, P = T.ambProto(); if (!P) return false;
    const c = T.refill(q.x, q.z, 85, false, 200, P); if (!c) return false;
    c.extra = true; c.em = true; c.amb = true; c.kind = 'amb'; const bar = lightBar(P.H || 2.2, AMB_BAR); c.mesh.add(bar); c.bar = bar;
    const ne = nearestEdge(q.x, q.z); T.setGoal(c, ne.e, ne.t, null, true);
    q.w.held = true; q.w.p.sink = 0; this.amb = { c, w: q.w, x: q.x, z: q.z, t: 0, st: 'drive', medics: [] }; this.stats.amb++;
    return true;
  }
  endAmb(ok) {
    const g = this.g, A = this.amb; if (!A) return; this.amb = null;
    for (const m of A.medics) g.people.remove(m.p);
    if (!ok && A.w.held && A.w.st === 'down') A.w.held = false; // не доехали — пусть лежит, потом вернётся в город
    if (!A.c.gone) { A.c.em = false; A.c.flash = false; A.c.halt = false; g.traffic.clearGoal(A.c); A.c.leaveT = 0; this.leaving = A.c; }
  }
  move(p, tx, tz, v, dt) { const dx = tx - p.x, dz = tz - p.z, d = Math.hypot(dx, dz); if (d < 0.05) return true; const s = Math.min(d, v * dt); p.x += dx / d * s; p.z += dz / d * s; pushOut(p, 0.3); p.a = turn(p.a, Math.atan2(dx, dz), dt * 9); p.moving = true; p.speed = v; p.y = groundY(p.x, p.z); return d < 0.5; }
  update(dt, hero) {
    const g = this.g, P = g.police, snd = g.sound; this.t += dt;
    // туристы с фотоаппаратами: щёлкают виды, а рядом с героем — героя
    for (const ph of this.photos) {
      const p = ph.p; ph.t += dt; const d = Math.hypot(hero.x - p.x, hero.z - p.z);
      ph.hero = d < CIT.photoR && !hero.down && (hero.foot || hero.speed < 4);
      p.a = turn(p.a, ph.hero ? Math.atan2(hero.x - p.x, hero.z - p.z) : ph.a, dt * 3);
      if (ph.shoot > 0) { ph.shoot -= dt; if (ph.shoot <= 1.0 && !ph.clicked) { ph.clicked = true; this.stats.photos++; const k = g.vol(p.x, p.z, 30); if (k > 0.05) snd.play('shutter', k, g.pan(p.x, p.z)); g.fx.flash(p.x + Math.sin(p.a) * 0.3, p.y + 1.6, p.z + Math.cos(p.a) * 0.3, 0.35); } if (ph.shoot <= 0) p.act = null; }
      else if (ph.t > ph.next) { ph.t = 0; ph.next = (ph.hero ? 2.2 : 4.5) + this.R() * 4; ph.shoot = 2.2; ph.clicked = false; p.act = 'photo'; p.actT = 0; }
    }
    // съёмка на камеру: кто-то снимает и видит героя — розыск не тает; без розыска — через несколько секунд звонок в полицию
    let film = false;
    for (const w of g.peds.walkers) if (w.st === 'film') { const d = Math.hypot(w.p.x - hero.x, w.p.z - hero.z); if (d < CIT.filmSee && rayHit(w.p.x, w.p.z, hero.x, hero.z, true) >= 1) { film = true; break; } }
    P.filmed = film && !hero.down;
    if (film && !hero.down) {
      this.filmK += dt;
      if (!this.filmSaid) { this.filmSaid = true; g.ui.toast('Вас снимают на камеру — розыск не спадёт', 2.6, 'bad'); }
      if (P.stars === 0 && this.filmK > CIT.filmK) { P.atLeast(1); this.filmK = -99; this.stats.shots++; g.ui.toast('Запись попала в полицию', 2.4, 'bad'); }
    } else { this.filmK = Math.max(0, this.filmK - dt); if (this.filmK <= 0) this.filmSaid = false; }
    // звонящие: не дозвонился (напугали, сбили, убили) — помечаем
    for (const c of this.callers) { c.t += dt; if (c.done) continue; if (c.w.called) this.reported(c); else if (c.w.st !== 'call' && c.w.st !== 'calling') { c.done = true; this.stats.stopped++; g.ui.toast('Свидетель не дозвонился', 2, 'good'); } }
    this.callers = this.callers.filter(c => !c.done || c.t < 2);
    // скорая
    for (const q of this.queue) q.t += dt;
    if (!this.amb && P.stars <= 3) { const q = this.queue.find(q2 => q2.t > CIT.amb && q2.w.st === 'down' && !q2.w.held); if (q) { this.queue.splice(this.queue.indexOf(q), 1); if (!this.dispatch(q)) q.t = 0; } }
    this.queue = this.queue.filter(q => q.w.st === 'down' && q.t < 40);
    const A = this.amb;
    if (A) {
      A.t += dt; const c = A.c;
      if (c.gone || A.t > CIT.maxT || A.w.st !== 'down') this.endAmb(false); // угнали скорую, не доехала, человека уже нет
      else if (A.st === 'drive') {
        if ((g.traffic.goalLeft(c) < 9 || Math.hypot(c.x - A.x, c.z - A.z) < 14) && c.v < 0.5) { // встала рядом, но путь «по правилам» ещё идёт в объезд квартала — врачи дойдут пешком (этап 12)
          A.st = 'help'; c.flash = true; c.em = false; c.halt = true;
          const fx = Math.sin(c.a), fz = Math.cos(c.a);
          for (const s of [-1, 1]) { const x = c.x - fx * (c.len * 0.5 + 0.5) + fz * s * 0.5, z = c.z - fz * (c.len * 0.5 + 0.5) - fx * s * 0.5; const p = g.people.add({ x, z, a: c.a + Math.PI, y: groundY(x, z), look: randomLook(rng(700 + this.stats.amb * 3 + s), { legs: 'pants', top: 0xf4f6fa, bottom: 0xf4f6fa, hat: 'cap', hatCol: 0xf4f6fa, bag: null, glasses: false, sleeves: true }), seed: 7300 + s }); if (p) { p.static = false; A.medics.push({ p, st: 'go', side: s, t: 0 }); } }
        }
      } else if (A.st === 'help') {
        const wp = A.w.p; let done = 0;
        for (const m of A.medics) {
          m.t += dt; const tx = wp.x + m.side * 0.8, tz = wp.z;
          if (m.st === 'go') { if (this.move(m.p, tx, tz, 2.6, dt) || m.t > 20) { m.st = 'kneel'; m.t = 0; m.p.moving = false; m.p.act = 'cower'; m.p.actT = 0; } }
          else if (m.st === 'kneel') { m.p.a = turn(m.p.a, Math.atan2(wp.x - m.p.x, wp.z - m.p.z), dt * 6); if (m.t > CIT.medic) done++; }
          else if (m.st === 'back') { if (this.move(m.p, c.x - Math.sin(c.a) * (c.len * 0.5 + 0.4), c.z - Math.cos(c.a) * (c.len * 0.5 + 0.4), 2.4, dt) || m.t > 15) { m.p.vis = false; m.st = 'in'; } }
        }
        if (done === A.medics.length && done > 0) { // подняли: встаёт и уходит
          const w = A.w; w.held = false; w.hp = 30; w.st = 'knock'; w.t = 2.0; w.fx = w.p.x - 3; w.fz = w.p.z; w.p.sink = 0; this.stats.revived++;
          for (const m of A.medics) { m.st = 'back'; m.t = 0; m.p.act = null; }
          A.st = 'back';
        }
      } else if (A.st === 'back') {
        let all = true;
        for (const m of A.medics) { m.t += dt; if (m.st === 'back') { all = false; if (this.move(m.p, c.x - Math.sin(c.a) * (c.len * 0.5 + 0.4), c.z - Math.cos(c.a) * (c.len * 0.5 + 0.4), 2.6, dt) || m.t > 15) { m.p.vis = false; m.st = 'in'; } } }
        if (all) { c.halt = false; this.endAmb(true); }
      }
      if (this.amb && !c.gone && c.bar) { c.bar.visible = true; flashBar(c.bar, this.t); }
    }
    // уехавшая скорая — убрать за кадром
    const L = this.leaving; if (L) { L.leaveT = (L.leaveT || 0) + dt; if (L.gone) this.leaving = null; else if (L.leaveT > 30 || (L.leaveT > 4 && Math.hypot(L.x - hero.x, L.z - hero.z) > 120)) { g.traffic.removeCar(L); this.leaving = null; } else if (L.bar) L.bar.visible = false; }
    // сирена скорой
    { let lv = 0, pan = 0; if (A && !A.c.gone && A.st === 'drive') { lv = Math.max(0, 1.2 - Math.hypot(A.c.x - g.cam.x, A.c.z - g.cam.z) / 100); pan = g.pan(A.c.x, A.c.z); } snd.ambSiren(hero.down ? 0 : Math.min(1, lv), pan); }
  }
  // для радара: кто снимает, кто бежит звонить, скорая
  blips(out) {
    const fl = Math.sin(this.t * 8) > 0;
    for (const c of this.callers) if (!c.done) out.push({ x: c.w.p.x, z: c.w.p.z, col: fl ? '#ffe14a' : '#ff8a3c', r: 6, edge: true, letter: '!' });
    for (const w of this.g.peds.walkers) if (w.st === 'film') out.push({ x: w.p.x, z: w.p.z, col: '#ff5fd0', r: 3.4, edge: false, letter: '' });
    if (this.amb && !this.amb.c.gone) out.push({ x: this.amb.c.x, z: this.amb.c.z, col: fl ? '#ffffff' : '#ff4f5a', r: 4.4, sq: true, edge: false, letter: '' });
  }
}
void THREE;
