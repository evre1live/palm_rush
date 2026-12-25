// Живые улицы (этап 29): распорядок дня, компании с разговорами, пары прохожих и уличные случаи.
// Новых людей почти нет: для компании или случая берутся прохожие, которых герой не видит, — они «приходят» на место, а потом расходятся
// по своим дорогам. Прохожий в состоянии 'act' стоит, где поставили (peds.js его не ведёт), но пугается, падает и поднимает руки, как все.
import * as THREE from 'three';
import { surface, groundY, pushOut, NZ } from './map.js';
import { randomLook } from './people.js';
import { model, propMat } from './models.js';
import { mouthAt } from './face.js';
import { LANG } from './lang.js';
import { clearAt } from './dress.js';
import LINES from '../../art/audio/street.json';

const PI = Math.PI, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), turn = (a, b, k) => { let d = b - a; d = Math.atan2(Math.sin(d), Math.cos(d)); return a + d * Math.min(1, k); };
export const TEXT = Object.fromEntries(LINES.lines.map(l => [l.id, l.ru])), TEXT_EN = Object.fromEntries(LINES.lines.map(l => [l.id, l.text])); // что написано над головой: голос всегда английский, подпись — на языке игры
export const LIFE = {
  groups: 3, near: 74, talk: 13, every: [70, 120], first: 40, far: 105, stop: 130, // сколько компаний рядом; откуда их видно; с какого расстояния заговаривают; раз в сколько секунд случай
  // доля прохожих на улицах по часам: час → доля (между часами — плавно)
  crowd: [[0, 0.5], [2, 0.3], [5, 0.26], [7, 0.62], [9, 0.9], [12, 1], [20, 1], [22, 0.82], [24, 0.5]],
  beach: [[0, 0.06], [6, 0.08], [8, 0.5], [10, 1], [18, 1], [20, 0.4], [22, 0.1], [24, 0.06]],
  market: [[0, 0.12], [6, 0.15], [8, 0.8], [10, 1], [19, 1], [21, 0.6], [23, 0.2], [24, 0.12]],
};
const share = (T, h) => { for (let i = 1; i < T.length; i++) if (h <= T[i][0]) { const [a, u] = T[i - 1], [b, v] = T[i]; return u + (v - u) * (h - a) / (b - a || 1); } return T[T.length - 1][1]; };
// разговоры: [кто говорит, реплика]; f — у первого женский голос, у второго — sf; когда звучит
const TALKS = [
  { L: [[0, 'c1a'], [1, 'c1b']], g: 'fm' }, { L: [[0, 'c2a'], [1, 'c2b']], g: 'mm' }, { L: [[0, 'c3a'], [1, 'c3b']], g: 'mf' }, { L: [[0, 'c4a'], [1, 'c4b']], g: 'mf' }, { L: [[0, 'c5a'], [1, 'c5b']], g: 'mf' },
  { L: [[0, 'c6a'], [1, 'c6b']], g: 'ff' }, { L: [[0, 'c7a'], [1, 'c7b']], g: 'mm' }, { L: [[0, 'c8a'], [1, 'c8b']], g: 'mf', h: [11, 18] }, { L: [[0, 'c9a'], [1, 'c9b']], g: 'ff', h: [20, 5] }, { L: [[0, 'c10a'], [1, 'c10b']], g: 'ff' },
];
export const CASES = ['busker', 'theft', 'crash', 'fight', 'arrest'];
const NAME = { busker: 'Уличный музыкант', theft: 'Кража! Догоните вора', crash: 'Авария: водители ссорятся', fight: 'Уличная драка', arrest: 'Погоня за воришкой' };

export class Life {
  constructor(g) {
    this.g = g; this.off = false; this.t = 0; this.groups = []; this.talks = []; this.inc = null; this.next = LIFE.first; this.last = ''; this.schedT = 0; this.grpT = 2; this.pairs = []; this.stats = { talks: 0, cases: 0, groups: 0, home: 0 }; this.rank = new Map(); this.guitar = null; this.coins = 0; this.near = null;
  }
  h24() { return (this.g.S.time % 1440) / 60; }
  // ---------- распорядок: кто сейчас на улице ----------
  schedule() {
    const g = this.g, P = g.peds, h = this.h24(), S = { c: share(LIFE.crowd, h), b: share(LIFE.beach, h), m: share(LIFE.market, h) }, hero = g.hero; let home = 0;
    for (const w of P.walkers) {
      let r = this.rank.get(w); if (r === undefined) { r = (w.id * 0.61803 + 0.13) % 1; this.rank.set(w, r); }
      if (w.cop) continue; const out = r < (w.post ? S.m * 1.15 : w.path && w.path.beach ? S.b : w.path && w.path.busy ? S.m : S.c);
      if (w.st === 'home') { home++; if (out && !this.sees(w.hx, w.hz)) { w.held = false; w.p.vis = true; if (w.post) P.respawn(w, null); else { P.respawn(w, hero); this.dress(w, h); } } }
      else if (!out && !w.held && (w.st === 'walk' || w.st === 'post') && Math.hypot(w.p.x - hero.x, w.p.z - hero.z) > 46 && !this.sees(w.p.x, w.p.z)) { w.hx = w.p.x; w.hz = w.p.z; w.st = 'home'; w.held = true; w.p.vis = false; w.p.moving = false; w.p.x = -4000 - w.id * 3; w.p.z = -4000; w.p.dirty = true; home++; }
    }
    // загорающие, сидящие в кафе и у фонтанов: ночью пляж и лавочки пустеют (у кого свой час — p.night — тех ведёт игра)
    P.statics.forEach((p, i) => { if (p.night) return; const r = (i * 0.61803 + 0.37) % 1, sand = p.sand === undefined ? (p.sand = surface(p.x, p.z) === 'sand' || !!p.look.beach) : p.sand, on = r < (sand ? S.b : Math.max(0.12, S.c)); if (on !== p.vis && !this.sees(p.x, p.z)) { p.vis = on; p.dirty = true; } });
    this.stats.home = home;
  }
  // вечером одеваются иначе: платья и пиджаки вместо шорт
  dress(w, h) { if (w.cop || w.path.beach || !(h > 19 || h < 4) || w.id % 3) return; const R = this.g.R, f = w.id % 2; w.p.look = randomLook(R, f ? { legs: 'dress', top: R.pick([0x7a1f3a, 0x1f2a5a, 0xd8304a, 0x2a1a30, 0xc89a3a]), hairLong: true, bag: null, hat: null } : { legs: 'pants', top: R.pick([0xf4f0ea, 0x2a2a3a, 0x8a2a4a, 0x2f5a6a]), bottom: 0x1f1a26, hat: null, bag: null }); this.g.people.colors(w.p); w.fem = !!f; }
  sees(x, z) { return !this.g.unseen(x, z); }
  // ---------- взять прохожих, которых не видно ----------
  recruit(n, want = null) {
    const g = this.g, h = g.hero, L = [];
    for (const w of g.peds.walkers) { if (w.held || w.cop || w.post || (w.path && w.path.beach) || (w.st !== 'walk' && w.st !== 'home')) continue; const d = w.st === 'home' ? 500 + w.id : Math.hypot(w.p.x - h.x, w.p.z - h.z); if (d < 80 || this.sees(w.p.x, w.p.z)) continue; L.push([d, w]); }
    L.sort((a, b) => b[0] - a[0]); const out = []; for (let i = 0; i < n; i++) { const f = want && want[i], k = f == null ? g.R.int(0, Math.min(14, L.length - 1)) : L.findIndex(q => q[1].fem === f), q = L.splice(k < 0 ? 0 : k, 1)[0]; if (!q) return []; out.push(q[1]); if (f != null && q[1].fem !== f) this.recast(q[1], f); } return out;
  }
  recast(w, fem) { const R = this.g.R; w.p.look = randomLook(R, fem ? { legs: R() < 0.5 ? 'dress' : 'skirt', hairLong: true } : { legs: R() < 0.6 ? 'pants' : 'shorts', hairLong: false }); w.fem = fem; this.g.people.colors(w.p); }
  put(w, x, z, a, o = {}) { const p = w.p; w.held = false; w.st = 'act'; w.t = 0; w.ox = w.oz = 0; w.link = null; w.hp = o.hp || 30; w.mugged = false; p.vis = true; p.x = x; p.z = z; p.y = groundY(x, z); p.a = a; p.moving = false; p.speed = 0; p.act = null; p.wpn = null; p.acts = o.acts || null; p.fall = 0; p.sink = 0; p.dirty = true; w.role = o.role || null; const path = this.g.peds.paths; if (!w.path || w.path.beach) w.path = path[0]; return w; }
  // отпустить: расходятся по ближайшей дороге
  release(w) { const p = w.p; p.acts = null; p.say = null; p.hitClip = null; w.role = null; if (p.wpn === 'guitar') p.wpn = null; if (w.st !== 'act') return; p.act = null; const P = this.g.peds; let b = null, bd = 1e9; for (const q of P.paths) { if (q.beach || q.busy) continue; const s = P.project(q, p.x, p.z), o = P.at(q, s, _o), d = Math.hypot(o.x - p.x, o.z - p.z); if (d < bd) { bd = d; b = [q, s]; } } if (b) { w.path = b[0]; w.rs = b[1]; } w.st = 'return'; w.t = 0; w.stuck = 0; w.lat = (this.g.R() - 0.5) * 1.1; }
  // точка на тротуаре: от r0 до r1 от героя, чтобы его не видел (или он её)
  place(r0, r1, need = 2.2) {
    const g = this.g, h = g.hero, P = g.peds, R = g.R; const near = P.paths.filter(q => !q.beach && !q.busy && (() => { const s = P.project(q, h.x, h.z), o = P.at(q, s, _o); return Math.hypot(o.x - h.x, o.z - h.z) < r1; })()); if (!near.length) return null;
    for (let i = 0; i < 90; i++) {
      const q = near[R.int(0, near.length - 1)], o = P.at(q, R() * q.len, _o), d = Math.hypot(o.x - h.x, o.z - h.z); if (d < r0 || d > r1 || this.sees(o.x, o.z)) continue;
      if ((o.z < NZ) !== (h.z < NZ) || surface(o.x, o.z) !== 'walk') continue; let nx = -o.dz, nz = o.dx; if (surface(o.x + nx * 2.4, o.z + nz * 2.4) === 'road') { nx = -nx; nz = -nz; } // n — от дороги к домам
      const x = o.x + nx * 0.3, z = o.z + nz * 0.3; let ok = true; for (const [a, b] of [[0, 0], [0.3, 0.27], [-0.3, 0.27], [0, 0.27], [0.6, 0], [-0.6, 0], [0.32, -0.2], [-0.32, -0.2], [0, -0.35], [0.45, 0.12], [-0.45, 0.12]].map(q => [q[0] * need, q[1] * need])) { const px = x + o.dx * a + nx * b, pz = z + o.dz * a + nz * b, c = { x: px, z: pz }; pushOut(c, 0.3); if (Math.hypot(c.x - px, c.z - pz) > 0.05 || surface(px, pz) === 'water' || !clearAt(px, pz, 0.4)) { ok = false; break; } } if (!ok) continue;
      if (this.groups.some(G => Math.hypot(G.x - x, G.z - z) < 24) || (this.inc && Math.hypot(this.inc.x - x, this.inc.z - z) < 26) || g.shops.door(x, z, 3)) continue; return { x, z, dx: o.dx, dz: o.dz, nx, nz, q };
    } return null;
  }
  // ---------- реплика: голос, губы, текст над головой ----------
  say(w, id, o = {}) {
    const g = this.g, p = w.p || w, h = g.hero, d = Math.hypot(p.x - h.x, p.z - h.z), T = o.r || 24, vol = clamp(1.15 - d / T, 0, 1) * (o.vol || 1); let dur = g.sound.street ? g.sound.street(id, vol, g.pan(p.x, p.z), o.delay || 0) : 0; if (!dur) dur = 1.1 + (TEXT[id] || '').length * 0.05;
    const q = { p, id, t: -(o.delay || 0), dur, r: T * 0.8 }; this.talks = this.talks.filter(k => k.p !== p); this.talks.push(q); this.stats.talks++; return dur;
  }
  talkTick(dt) {
    const g = this.g, h = g.hero; let best = null, bd = 1e9; for (const q of this.talks) { q.t += dt; if (q.t >= 0) q.p.say = q.t < q.dur ? mouthAt(q.t, q.p.idx) * 0.75 : null; if (q.t > 0 && q.t < q.dur + 0.4) { const d = Math.hypot(q.p.x - h.x, q.p.z - h.z); if (d < q.r && d < bd) { bd = d; best = q; } } }
    this.talks = this.talks.filter(q => q.t < q.dur + 0.4); if (best) { const p = best.p; g.engine.project(p.x, (p.y || 0) + 2.25, p.z, _pr); g.ui.bubble((LANG === 'en' ? TEXT_EN : TEXT)[best.id] || '', _pr.x, _pr.y, 1 - bd / best.r); } else g.ui.bubble(null);
  }
  // короткое движение и назад к обычным
  gest(w, name, T) { if (w.st !== 'act') return; const old = w.p.acts, one = [name]; w.p.acts = one; this.g.later(T, () => { if (w.p.acts === one) w.p.acts = old; }); }
  // ---------- компании ----------
  addGroup(at = null, talk = null) {
    const g = this.g, P = at || this.place(34, LIFE.near); if (!P) return null; const h = this.h24(), ok = TALKS.filter(t => t !== this.lastTalk && (!t.h || (t.h[0] < t.h[1] ? h >= t.h[0] && h < t.h[1] : h >= t.h[0] || h < t.h[1]))), T = talk || g.R.pick(ok), n = g.R() < 0.4 ? 3 : 2, W = this.recruit(n, [T.g[0] === 'f', T.g[1] === 'f', null]); if (W.length < n) return null;
    const r = n === 3 ? 0.62 : 0.55, a0 = g.R() * PI * 2; W.forEach((w, i) => { const a = a0 + i / n * PI * 2, x = P.x + Math.sin(a) * r, z = P.z + Math.cos(a) * r; this.put(w, x, z, Math.atan2(P.x - x, P.z - z), { role: 'talk', acts: i ? ['relax', 'fold', 'look', 'yes'] : ['relax', 'talk', 'look', 'fold'] }); });
    const G = { x: P.x, z: P.z, W, T, i: -1, wait: 0.6 + g.R(), life: 90 + g.R() * 80, said: 0 }; this.lastTalk = T; this.groups.push(G); this.stats.groups++; return G;
  }
  groupTick(dt) {
    const g = this.g, h = g.hero; for (let k = this.groups.length - 1; k >= 0; k--) {
      const G = this.groups[k], d = Math.hypot(G.x - h.x, G.z - h.z), live = G.W.filter(w => w.st === 'act'); G.life -= dt;
      if (live.length < G.W.length || d > LIFE.far || (G.life < 0 && d > 26)) { for (const w of G.W) this.release(w); this.groups.splice(k, 1); continue; }
      if (d > LIFE.talk || h.down) continue; if ((G.wait -= dt) > 0) continue;
      if (G.i < 0 && G.said && G.T.L.length) { G.T = g.R.pick(TALKS.filter(t => t !== G.T && t.g === G.T.g && !t.h)) || G.T; }
      G.i++; const L = G.T.L[G.i]; if (!L) { G.i = -1; G.said++; G.wait = 14 + g.R() * 14; for (const w of G.W) if (g.R() < 0.5) this.gest(w, 'yes', 2.5); continue; }
      const w = G.W[L[0]], dur = this.say(w, L[1]); w.p.acts = ['talk']; for (const q of G.W) if (q !== w) q.p.acts = ['relax', 'yes', 'fold', 'look']; G.wait = dur + 0.35;
    }
    if ((this.grpT -= dt) <= 0) { this.grpT = 3; const hr = this.h24(), want = hr > 1 && hr < 6 ? 1 : LIFE.groups; if (this.groups.length < want && !g.police.stars) this.addGroup(); }
  }
  // ---------- пары: второй идёт рядом с первым ----------
  pairTick(dt) {
    const g = this.g, P = g.peds, h = g.hero; if (this.pairs.length < 10 && (this.pairT = (this.pairT || 0) - dt) <= 0) { this.pairT = 1.5; const w = P.walkers[g.R.int(0, P.walkers.length - 1)]; if (w && w.st === 'walk' && !w.cop && !w.held && w.path && !w.path.busy && !w.path.beach && !w.mate) { const d = Math.hypot(w.p.x - h.x, w.p.z - h.z); if (d > 45 && d < 170 && !this.sees(w.p.x, w.p.z)) { const [m] = this.recruit(1); if (m && m !== w) { this.put(m, w.p.x + Math.cos(w.p.a) * 0.72, w.p.z - Math.sin(w.p.a) * 0.72, w.p.a, { role: 'mate' }); m.lead = w; w.mate = m; w.lat = -0.35; this.pairs.push(m); } } } }
    for (let i = this.pairs.length - 1; i >= 0; i--) { const m = this.pairs[i], w = m.lead, p = m.p, q = w.p; const ok = m.st === 'act' && (w.st === 'walk' || w.st === 'wait' || w.st === 'cross') && !w.held;
      if (!ok || Math.hypot(p.x - h.x, p.z - h.z) > 240) { this.pairs.splice(i, 1); w.mate = null; m.lead = null; if (m.st === 'act') this.release(m); continue; }
      const s = 0.72, tx = q.x + Math.cos(q.a) * s, tz = q.z - Math.sin(q.a) * s, dx = tx - p.x, dz = tz - p.z, d = Math.hypot(dx, dz), v = Math.min(d / Math.max(dt, 1e-3), w.sp * 1.6 + d); if (d > 0.02) { p.x += dx / d * v * dt; p.z += dz / d * v * dt; } p.y = q.y; p.moving = q.moving && d < 6; p.speed = q.speed; p.a = turn(p.a, q.a, dt * 7); }
  }
  // ---------- уличные случаи ----------
  ready() { const g = this.g, h = g.hero; return !this.inc && !g.police.stars && !g.missions.cur && !g.places.rob && !g.shops.cur && !g.halls.cur && !h.down && !h.swim && h.mode !== 'boat' && (h.mode === 'foot' || h.car.speed < 12); }
  start(kind, at = null) {
    const g = this.g; if (this.inc) this.end(); const o = this['go_' + kind](at); if (!o) return null; this.inc = { kind, t: 0, heard: false, name: NAME[kind], ...o }; this.stats.cases++; this.last = kind; return this.inc;
  }
  end(calm = true) { const I = this.inc; if (!I) return; this.inc = null; this.near = null; for (const w of I.W || []) this.release(w); if (I.cars) for (const c of I.cars) { c.keep = 0; } if (I.kind === 'busker') this.g.sound.busk && this.g.sound.busk(0); if (this.guitar) this.guitar.visible = false; this.next = LIFE.every[0] + this.g.R() * (LIFE.every[1] - LIFE.every[0]); void calm; }
  go_busker(at) {
    if (!model('pr-guitar')) return null; const P = at || this.place(28, 86, 3.4); if (!P) return null; const W = this.recruit(5, [false, null, null, null, null]); if (W.length < 5) return null; const g = this.g, bx = P.x + P.nx * 0.9, bz = P.z + P.nz * 0.9, a = Math.atan2(-P.nx, -P.nz); this.put(W[0], bx, bz, a, { role: 'busker' }); W[0].p.act = 'guitar'; W[0].p.actT = 0; W[0].p.look.bag = null; W[0].p.look.hat = 'straw'; W[0].p.wear = undefined; g.people.colors(W[0].p);
    W.slice(1).forEach((w, i) => { const u = (i - 1.5) * 0.62, r = 2.5 + (i % 2) * 0.5, x = bx + Math.sin(a + u) * r, z = bz + Math.cos(a + u) * r; this.put(w, x, z, Math.atan2(bx - x, bz - z), { role: 'fan', acts: i % 2 ? ['relax', 'clap', 'look', 'dance1'] : ['relax', 'dance2', 'clap', 'look'] }); });
    return { x: bx, z: bz, W, life: 150, clapT: 12, tips: 0 };
  }
  go_theft(at) {
    const P = at || this.place(26, 84, 2); if (!P) return null; const f = this.g.R() < 0.6, W = this.recruit(2, [f, false]); if (W.length < 2) return null; const [v, th] = W; this.put(v, P.x, P.z, Math.atan2(P.dx, P.dz), { role: 'victim', acts: ['relax', 'look'] }); this.put(th, P.x + P.dx * 0.9, P.z + P.dz * 0.9, Math.atan2(P.dx, P.dz), { role: 'thief', hp: 45 }); th.p.look = randomLook(this.g.R, { legs: 'pants', top: 0x2a2a34, bottom: 0x3a3a48, hat: 'cap', hatCol: 0x1f1f28, bag: 'tote', bagCol: f ? 0xff5f9a : 0x7a4a2a, hairLong: false, glasses: false }); this.g.people.colors(th.p); v.p.look.bag = null; this.g.people.colors(v.p);
    return { x: P.x, z: P.z, W, f, step: 0, cash: this.g.R.int(6, 16) * 10, life: 120, ja: 0, stuck: 0 };
  }
  // авария: две машины у бордюра, наполовину на тротуаре (поток объезжать не приходится), водители — рядом на тротуаре
  go_crash(at) {
    const g = this.g, V = g.vehicles, R = g.R; let b = null; const P0 = at ? [at] : null;
    for (let i = 0; i < (at ? 1 : 7) && !b; i++) { const P = P0 ? P0[0] : this.place(26, 90, 2.4); if (!P) continue; let kc = 0; while (kc < 5 && surface(P.x - P.nx * kc, P.z - P.nz * kc) === 'walk') kc += 0.1; if (kc < 0.8 || kc >= 5) continue;
      const fx = P.nz, fz = -P.nx, cx = P.x - P.nx * (kc - 0.2), cz = P.z - P.nz * (kc - 0.2); let ok = true; for (const u of [-7, -4.5, -2.3, 0, 2.3, 4.5, 7]) { const x = cx + fx * u, z = cz + fz * u; if (surface(x - P.nx * 1.2, z - P.nz * 1.2) !== 'road' || surface(x + P.nx * 0.8, z + P.nz * 0.8) !== 'walk') { ok = false; break; } if (Math.abs(u) < 5) { const q = { x, z }; pushOut(q, 0.75); if (Math.hypot(q.x - x, q.z - z) > 0.12) { ok = false; break; } } }
      if (!ok || V.list.some(c => Math.hypot(c.x - cx, c.z - cz) < 9) || g.traffic.cars.some(c => Math.hypot(c.x - cx, c.z - cz) < 10)) continue; b = [P, cx, cz, fx, fz]; }
    if (!b) return null; const W = this.recruit(2, [false, false]); if (W.length < 2) return null; const [P, cx, cz, fx, fz] = b, a = Math.atan2(fx, fz), K = ['sedan', 'hatch', 'coupe', 'wagon', 'taxi'], cars = [];
    for (const [k, da] of [[1, 0.05], [-1, -0.13]]) { const c = V.spawn(R.pick(K), null, cx + fx * k * 2.28, cz + fz * k * 2.28, a + da, {}); if (!c) continue; c.hp = Math.min(c.hp, c.maxHp * 0.34); c.keep = V.time + 150; if (c.dent) try { c.dent({ x: cx, z: cz, nx: fx * k, nz: fz * k }, 7); } catch (e) { /* без вмятины */ } cars.push(c); }
    if (cars.length < 2) { for (const c of cars) V.remove(c); return null; }
    [[0.62, 0], [-0.62, 1]].forEach(([k, i]) => this.put(W[i], P.x + P.nx * 0.25 + fx * k, P.z + P.nz * 0.25 + fz * k, Math.atan2(-fx * k, -fz * k), { role: 'driver', acts: i ? ['no', 'talk', 'fold'] : ['talk', 'yes', 'talk'] })); return { x: P.x, z: P.z, W, cars, i: 0, wait: 0.4, life: 85 };
  }
  go_fight(at) {
    const P = at || this.place(28, 86, 3.6); if (!P) return null; const W = this.recruit(6, [false, false, true, null, null, true]); if (W.length < 6) return null; const big = W[0]; for (const [i, k] of [[0, 0.5], [1, -0.5]]) { this.put(W[i], P.x + P.dx * k, P.z + P.dz * k, Math.atan2(-P.dx * k, -P.dz * k), { role: 'fighter', hp: 60 }); W[i].fem = false; } big.p.look.h = 1.12; big.p.look.top = 0xd8304a; this.g.people.colors(big.p); W[1].p.look.top = 0x2f8ad8; this.g.people.colors(W[1].p);
    W.slice(2).forEach((w, i) => { const a = (i + 0.5) / 4 * PI * 2, x = P.x + Math.sin(a) * 2.2, z = P.z + Math.cos(a) * 1.9; this.put(w, x, z, Math.atan2(P.x - x, P.z - z), { role: 'crowd', acts: ['cheer', 'clap', 'look'] }); }); return { x: P.x, z: P.z, W, hit: 1.2, turn: 0, T: 26, bet: null, life: 70, chant: 0.5 };
  }
  go_arrest(at) {
    const P = at || this.place(30, 86, 2); if (!P) return null; const W = this.recruit(2, [false, false]); if (W.length < 2) return null; const [run, cop] = W; this.put(run, P.x, P.z, 0, { role: 'runner', hp: 45 }); this.put(cop, P.x - P.dx * 5.5, P.z - P.dz * 5.5, 0, { role: 'cop' }); cop.p.look = randomLook(this.g.R, { cop: true }); this.g.people.colors(cop.p); run.p.look = randomLook(this.g.R, { legs: 'shorts', top: 0xffb43a, hairLong: false, bag: null }); this.g.people.colors(run.p); cop.cop = false; cop.badge = true; return { x: P.x, z: P.z, W, step: 0, ja: 0, stuck: 0, dir: Math.atan2(P.dx, P.dz), life: 70 };
  }
  // бежать прочь: шаг со скоростью v, упёрся — свернул
  runStep(I, w, dx, dz, v, dt) { const c = Math.cos(I.ja), s = Math.sin(I.ja), ex = dx * c - dz * s, ez = dx * s + dz * c; if (this.g.peds.step(w, ex, ez, v, dt)) { I.stuck += dt; if (I.stuck > 0.12) { I.ja += (I.sg || (I.sg = this.g.R() < 0.5 ? 1 : -1)) * (0.7 + this.g.R() * 0.8); I.stuck = 0; } } else { I.stuck = 0; I.ja *= Math.exp(-dt * 0.5); } }
  incTick(dt) {
    const g = this.g, h = g.hero, I = this.inc; if (!I) { if (this.ready()) { this.next -= dt; if (this.next <= 0) { const hr = this.h24(), L = CASES.filter(k => k !== this.last && (k !== 'busker' || hr > 9)), k = g.R.pick(L); if (!this.start(k)) this.next = 3; } } return; }
    I.t += dt; const lead = I.W[I.W.length > 1 && (I.kind === 'theft') ? 1 : 0].p, d = Math.hypot(I.x - h.x, I.z - h.z), dl = Math.hypot(lead.x - h.x, lead.z - h.z); this.near = null;
    if (!I.heard && Math.min(d, dl) < (I.kind === 'theft' || I.kind === 'arrest' ? 88 : 48) && (I.kind !== 'theft' || I.step)) { I.heard = true; if (I.kind !== 'busker') g.ui.toast('Рядом: ' + I.name, 2.6); }
    if (Math.min(d, dl) > LIFE.stop || (I.t > I.life && d > 30) || g.missions.cur && d > 40) { this.end(); return; } this['do_' + I.kind](I, dt, h, d);
  }
  do_busker(I, dt, h, d) {
    const g = this.g, b = I.W[0]; if (b.st !== 'act') { this.end(); return; } g.sound.busk && g.sound.busk(clamp(1.1 - d / 34, 0, 1) * (g.shops.cur ? 0.3 : 1), g.pan(I.x, I.z)); this.strum(b.p);
    if ((I.clapT -= dt) <= 0) { I.clapT = 18 + g.R() * 10; if (d < 30) { g.sound.play('clap', clamp(1 - d / 30, 0, 1), g.pan(I.x, I.z)); for (const w of I.W.slice(1)) this.gest(w, 'clap', 3.4); if (g.R() < 0.5) this.say(I.W[1], 'crowd1', { r: 26, delay: 0.4 }); else this.say(b, 'bus1', { r: 26, delay: 0.5 }); } }
    if (h.foot && Math.hypot(b.p.x - h.x, b.p.z - h.z) < 2.4) this.near = { text: 'бросить музыканту $5', use: () => { if (g.S.money < 5) { g.sound.play('deny'); return; } g.pay(-5); g.sound.play('coin'); I.tips++; this.say(b, I.tips % 2 ? 'bus2' : 'bus1', { r: 26 }); g.S.stats.tips = (g.S.stats.tips || 0) + 1; if (I.tips === 3) { g.heal(100); g.ui.toast('Музыка поднимает настроение: здоровье полностью', 2.6, 'good'); } } };
  }
  // гитара в руках: корпус у живота, гриф — влево и вверх (руки ставит body.js, holdGuitar)
  strum(p) {
    const M = model('pr-guitar'); if (!M) return; if (!this.guitar) { const m = this.guitar = new THREE.Mesh(M.geo, propMat(M.tex, {})); m.castShadow = true; m.name = 'guitar'; m.matrixAutoUpdate = false; this.g.engine.scene.add(m); }
    const G = p.guitar; this.guitar.visible = !!G && p.fall < 0.05; if (!G) return; const ca = Math.cos(p.a), sa = Math.sin(p.a), w = (x, y, z, out) => out.set(ca * x + sa * z, y, -sa * x + ca * z); w(G.d[0], G.d[1], G.d[2], _y); w(G.f[0], G.f[1], G.f[2], _x); _x.addScaledVector(_y, -_x.dot(_y)).normalize(); _z.crossVectors(_x, _y); w(G.c[0], G.c[1], G.c[2], _c); const s = G.s; _c.x += p.x; _c.y += p.y; _c.z += p.z; _c.addScaledVector(_y, -0.37 * s).addScaledVector(_x, -0.06 * s); this.guitar.matrix.makeBasis(_x, _y, _z).scale(_s.set(s, s, s)).setPosition(_c); this.guitar.matrixWorldNeedsUpdate = true;
  }
  do_theft(I, dt, h, d) {
    const g = this.g, [v, th] = I.W, p = th.p, vp = v.p; const dt2 = Math.hypot(p.x - h.x, p.z - h.z);
    if (I.step === 0) { if ((d < 92 && I.t > 1.5) || I.t > 40) { I.step = 1; I.t = 0; this.say(v, I.f ? 'stop_f' : 'stop_m', { r: 60 }); this.say(th, 'th1', { r: 40, delay: 1.6 }); v.p.act = 'hands'; v.p.actT = 0; } return; }
    if (v.st === 'act' && I.t > 1.6 && v.p.act === 'hands') { v.p.act = null; v.p.acts = ['no', 'look', 'sad']; } if (I.step < 3 && v.st === 'act') vp.a = turn(vp.a, Math.atan2(p.x - vp.x, p.z - vp.z), dt * 4);
    if (I.step === 1) {
      const down = th.st === 'down' || th.st === 'knock'; if (th.st === 'act') { let fx = p.x - vp.x, fz = p.z - vp.z; if (dt2 < 15 || I.t > 16) I.met = true; if (I.met) { if (dt2 < 30) { fx = p.x - h.x; fz = p.z - h.z; } } else { fx = h.x + (h.z - p.z) * 0.2 - p.x; fz = h.z - (h.x - p.x) * 0.2 - p.z; } /* сперва бежит мимо героя, увидел его — прочь */ const l = Math.hypot(fx, fz) || 1; this.runStep(I, th, fx / l, fz / l, dt2 < 9 ? 4.7 : 4.2, dt); }
      if ((h.foot && dt2 < 1.5 && !h.down) || (down && dt2 < 2.4) || (th.st === 'fight' && dt2 < 1.6) || th.st === 'cower') { if (th.st !== 'down') { this.put(th, p.x, p.z, Math.atan2(h.x - p.x, h.z - p.z), { role: 'thief' }); p.act = 'hands'; p.actT = 0; this.say(th, 'th2'); } p.look.bag = null; g.people.colors(p); g.sound.play('bag', 0.8); I.step = 2; I.t = 0; I.life = 60; g.ui.toast(`Вор пойман. ${I.f ? 'Верните сумочку хозяйке' : 'Верните кошелёк хозяину'} — или оставьте себе`, 4, 'good'); }
      else if (dt2 > (I.met ? 78 : 130) && d > (I.met ? 78 : 130)) { /* пока не пробежал мимо героя, случай не кончается: начаться он может и в 92 м (0.34.0) */ g.ui.toast('Вор ушёл', 1.8, 'bad'); this.end(); } return;
    }
    if (I.step === 2) { if (th.st === 'act' && I.t > 2.4) { p.act = null; g.peds.flee(th, h.x, h.z, 9); } const dv = Math.hypot(vp.x - h.x, vp.z - h.z); if (v.st !== 'act' && v.st !== 'return') { this.end(); return; }
      if (dv < 2.4 && h.foot) this.near = { text: I.f ? 'вернуть сумочку' : 'вернуть кошелёк', use: () => { I.step = 3; I.t = 0; const r = I.cash + 40; g.pay(r); g.sound.play('cash'); this.say(v, I.f ? 'thx_f' : 'thx_m'); v.p.acts = ['cheer', 'yes']; vp.wave = 1; g.S.stats.helped = (g.S.stats.helped || 0) + 1; g.ui.toast(`Награда: +$${r}`, 2.4, 'good'); if (I.f) { v.p.look.bag = 'tote'; g.people.colors(vp); } } };
      else if (dv > 62 || I.t > 55) { g.pay(I.cash * 2); this.say(v, I.f ? 'mad_f' : 'mad_m', { r: 90 }); g.ui.toast(`Вы оставили добычу себе: +$${I.cash * 2}`, 2.6); this.end(); } return; }
    if (I.step === 3 && I.t > 4) { vp.wave = 0; this.end(); }
  }
  do_crash(I, dt, h, d) {
    const g = this.g, [a, b] = I.W; if (I.cars.some(c => c === h.car)) { if (!I.took) { I.took = true; this.say(a, 'mad_m', { r: 40 }); for (const w of I.W) if (w.st === 'act') { w.p.acts = ['no', 'sad', 'look']; } } if (d > 40) this.end(); return; }
    if (a.st !== 'act' || b.st !== 'act') { this.end(); return; } if (d > 30 || (I.wait -= dt) > 0) return; const L = ['d1', 'd2', 'd3', 'd4']; if (I.i < 4) { const w = I.W[I.i % 2], q = I.W[(I.i + 1) % 2]; I.wait = this.say(w, L[I.i], { r: 34 }) + 0.3; w.p.acts = ['talk']; q.p.acts = ['no', 'fold']; I.i++; } else { I.wait = 9; I.i = I.i === 4 ? 5 : 0; for (const w of I.W) w.p.acts = ['fold', 'no', 'talk']; }
    void g;
  }
  do_fight(I, dt, h, d) {
    const g = this.g, [a, b] = I.W; if (I.over) { if (I.t > I.over + 5) this.end(); return; } if (a.st !== 'act' || b.st !== 'act') { this.end(); return; }
    if (d < 34 && (I.chant -= dt) <= 0) { const k = I.ch = (I.ch || 0) + 1; I.chant = k === 1 ? this.say(a, 'f1', { r: 34 }) + 0.2 : k === 2 ? this.say(b, 'f2', { r: 34 }) + 0.3 : k % 3 === 0 ? this.say(I.W[2], 'fight', { r: 34 }) + 2.5 : k % 3 === 1 ? this.say(I.W[5], 'bet', { r: 34 }) + 3 : 3; }
    if (I.t > 3.4 && (I.hit -= dt) <= 0) { I.hit = 0.75 + g.R() * 0.7; const w = g.R() < 0.55 ? a : b, q = w === a ? b : a; w.p.act = 'punch'; w.p.actT = 0; w.p.side = g.R() < 0.5 ? 1 : 0; g.later(0.22, () => { if (I !== this.inc || q.st !== 'act') return; g.people.hitOnce(q.p, g.R() < 0.4); g.sound.play('punch', clamp(1 - d / 34, 0, 1) * 0.8, g.pan(I.x, I.z)); }); }
    for (const w of [a, b]) if (w.p.act === 'punch' && w.p.actT > 0.4) w.p.act = null;
    if (!I.bet && I.t < I.T - 5 && h.foot && d < 3.6) this.near = { text: 'поставить $50 на здоровяка в красном', use: () => { if (g.S.money < 50) { g.sound.play('deny'); return; } g.pay(-50); g.sound.play('notes'); I.bet = 50; g.ui.toast('Ставка принята: $50 на красного', 2); } };
    if (I.t > I.T) { const red = g.R() < 0.55, w = red ? a : b, q = red ? b : a; I.over = I.t; q.p.act = null; g.peds.hurt(q, 0, w.p.x, w.p.z, 'car'); w.p.act = null; w.p.acts = ['cheer']; this.say(w, red ? 'cool' : 'f2', { r: 30 }); for (const c of I.W.slice(2)) this.gest(c, 'cheer', 4); g.sound.play('clap', clamp(1 - d / 34, 0, 1)); if (I.bet) { if (red) { g.pay(100); g.sound.play('cash'); g.ui.toast('Ваш боец победил: +$100', 2.6, 'good'); } else g.ui.toast('Ваш боец проиграл', 2, 'bad'); } }
  }
  do_arrest(I, dt, h, d) {
    const g = this.g, [r, c] = I.W, p = r.p, q = c.p; if (r.st === 'down' || c.st !== 'act') { this.end(); return; } const dc = Math.hypot(p.x - q.x, p.z - q.z), dh = Math.hypot(p.x - h.x, p.z - h.z);
    if (I.step === 0) { if ((Math.min(d, dh) > 80 && I.t < 30) || I.t < 1.5) return; I.step = 1; I.dir = Math.atan2(h.x + (h.z - p.z) * 0.18 - p.x, h.z - (h.x - p.x) * 0.18 - p.z); I.t = 0; this.say(c, 'cop1', { r: 60 }); this.say(r, 'run1', { r: 40, delay: 2 }); g.sound.play('whistle', 0.6, g.pan(q.x, q.z)); }
    if (I.step === 1) { if (r.st === 'act') this.runStep(I, r, Math.sin(I.dir), Math.cos(I.dir), I.t < 9 ? 4.6 : 3.7, dt); I.dir += (g.R() - 0.5) * dt * 0.8; const l = dc || 1; if (dc > 1.1) { if (g.peds.step(c, (p.x - q.x) / l, (p.z - q.z) / l, 4.35, dt)) { const k = { x: q.x + (p.x - q.x) / l * 0.6, z: q.z + (p.z - q.z) / l * 0.6 }; if (I.t > 14 && dc > 9) { q.x = k.x; q.z = k.z; } } }
      const byHero = h.foot && dh < 1.4 && !h.down; if (byHero || dc < 1.25 || r.st === 'knock' || r.st === 'cower') { if (r.st !== 'act') this.put(r, p.x, p.z, p.a, { role: 'runner' }); I.step = 2; I.t = 0; I.life = 30; p.moving = q.moving = false; p.act = 'hands'; p.actT = 0; I.hero = byHero; if (byHero) g.ui.toast('Вы задержали воришку', 2, 'good'); } return; }
    if (I.step === 2) { const l = dc || 1; if (dc > 1.2) g.peds.step(c, (p.x - q.x) / l, (p.z - q.z) / l, 4.3, dt); else { q.moving = false; q.a = turn(q.a, Math.atan2(p.x - q.x, p.z - q.z), dt * 6); p.a = turn(p.a, q.a, dt * 5); if (!I.said) { I.said = true; p.act = 'cower'; p.actT = 0; this.say(c, 'cop2', { r: 30 }); q.acts = ['talk', 'fold']; if (I.hero) { g.pay(100); g.sound.play('cash'); g.ui.toast('Полицейский благодарит: +$100', 2.6, 'good'); } } } if (I.t > 14 && d > 24) this.end(); }
  }
  // ---------- подсказка, метка на карте, кадр ----------
  prompt(key) { return this.near ? `${key} — ${this.near.text}` : null; }
  use() { if (!this.near) return false; this.near.use(); this.near = null; return true; }
  blips(L) { const I = this.inc; if (I && I.heard) { const q = I.kind === 'theft' && I.step === 1 ? I.W[1].p : I.kind === 'theft' && I.step === 2 ? I.W[0].p : I.kind === 'arrest' ? I.W[0].p : I; L.push({ x: q.x, z: q.z, kind: 'event', col: '#ffe27a', r: 6.4, edge: I.kind === 'theft', letter: I.kind === 'busker' ? '♪' : '!' }); } }
  clear() { if (this.inc) this.end(); for (const G of this.groups) for (const w of G.W) this.release(w); this.groups = []; for (const m of this.pairs) { if (m.lead) m.lead.mate = null; m.lead = null; this.release(m); } this.pairs = []; this.talks = []; this.near = null; if (this.g.ui.bubble) this.g.ui.bubble(null); for (const p of this.g.peds.statics) if (!p.night && !p.vis) { p.vis = true; p.dirty = true; } for (const w of this.g.peds.walkers) if (w.st === 'act') this.release(w); else if (w.st === 'home') { w.held = false; w.p.vis = true; this.g.peds.respawn(w, w.post ? null : this.g.hero); } }
  update(dt) {
    if (this.g.inside && this.g.inside.cur) return; /* герой в помещении налёта: подписи над головами — там свои (этап 30) */ if (this.off) return; this.t += dt; if ((this.schedT -= dt) <= 0) { this.schedT = 0.7; this.schedule(); } this.groupTick(dt); this.pairTick(dt); this.incTick(dt); this.talkTick(dt); }
}
const _o = { x: 0, z: 0, dx: 0, dz: 0 }, _pr = { x: 0, y: 0 }, _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3(), _c = new THREE.Vector3(), _s = new THREE.Vector3();
