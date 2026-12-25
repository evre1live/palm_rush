// Большие налёты (этап 30) — как они идут. Номер 26 в «Солане» (доска и команда) → подготовка (общая и своя у способа; это дела
// missions.js с пометкой hprep) → дверь места: внутри помещение (inside.js) со своими шагами, охраной (watch.js) и напарниками
// (crew.js) → уход (дело с пометкой haway) → делёж и сцена. Способ: 'q' тихо, 't' хитростью, 'f' силой. Подняли тревогу —
// дело не сорвано, а становится громким. Каждый важный шаг — точка, с которой можно продолжить: погибли — оттуда же, с потерей
// десятой части добычи; закрыли игру — у двери ждёт «продолжить». Данные — heist.js, планы — heistmaps.js.
import * as THREE from 'three';
import { PLACES, placeById } from './plan.js';
import { surface, pushOut, groundY } from './map.js';
import { Batch, rng } from './geom.js';
import { randomLook } from './people.js';
import { FLOOR } from './halls.js';
import { HEISTS, heistOf, CREW, ROLE, INES_CUT, AP, HEIST, BASE, ASKS, LINES, WHO, WHO_COL } from './heist.js';
import { MAPS, faceLook } from './heistmaps.js';
import { SP } from './inside.js';
import { Watch } from './watch.js';
import { Crew } from './crew.js';
import { Scene, lineText } from './scene.js';
import { fmt$ } from './ui.js';
import { CARS } from './vehicles.js';

const PI = Math.PI;
export const ENTRY = { h1: { q: 'back', t: 'front', f: 'front' }, h2: { q: 'gate', t: 'front', f: 'gate' }, h3: { q: 'back', t: 'front', f: 'front' }, h4: { q: 'climb', t: 'aft', f: 'aft' }, h5: { q: 'hatch', t: 'front', f: 'front' } };
// одежда: рубашка и цветы на ней (style.js); pass — служебные комнаты, куда в ней пускают
export const OUTFIT = {
  q: { shirt: 0x2a2832, flower: 0x34323e }, f: { shirt: 0x2f3038, flower: 0x8a2a34 }, h1t: { shirt: 0xf6f2ea, flower: 0xe6ddcc }, h2t: { shirt: 0x9fc4ee, flower: 0x8ab2e0 }, h3t: { shirt: 0x5f6a62, flower: 0xc9a040 }, h4t: { shirt: 0xf6f4ee, flower: 0xf6f4ee }, h5t: { shirt: 0xe0a83a, flower: 0xb8842a },
};
const PASS = { h2: ['evid'], h3: ['count'], h5: ['corr', 'wash', 'count', 'sec', 'ante', 'lev', 'dock'], h4: [], h1: [] };
export const WAVE = { first: 13, every: [15, 21], max: 7, n: [2, 3], hp: 80, swat: 105, ease: [5, 3, 2, 1, 0], vest: 100, heal: 35 }; // подкрепления громкого налёта: через сколько первое, пауза, сколько врагов сразу
const PRIZE = { // главное в деле — маленькая модель из кода
  flamingo: (b) => { const P = 0xffb43a; b.cyl(0, 0, 0, 0.17, 0.15, 0.05, 20, 0x7a5020); b.cyl(-0.03, 0.05, 0, 0.012, 0.012, 0.3, 8, P); b.cyl(0.045, 0.05, 0.01, 0.012, 0.012, 0.3, 8, P); b.ball(0.01, 0.44, 0, 0.15, 0.1, 0.1, P); b.tube([[0.1, 0.48, 0], [0.2, 0.58, 0], [0.14, 0.7, 0], [0.18, 0.8, 0], [0.26, 0.8, 0]], 0.024, 8, P); b.ball(0.26, 0.8, 0, 0.045, 0.036, 0.034, P); b.cyl(0.3, 0.75, 0, 0.006, 0.022, 0.05, 8, 0x2a1c14); b.ball(-0.12, 0.47, 0, 0.08, 0.05, 0.07, 0xf09a28); },
  tube: (b) => { b.box(0, 0.75, 0, 0.75, 0.34, 0.5, 0xc89a5a); b.push(new THREE.Matrix4().makeRotationZ(PI / 2).setPosition(0.3, 1.14, 0)); b.cyl(0, 0, 0, 0.055, 0.055, 0.62, 16, 0x2f6aa8); b.cyl(0, -0.02, 0, 0.06, 0.06, 0.05, 16, 0xd9b24a); b.cyl(0, 0.58, 0, 0.06, 0.06, 0.05, 16, 0xd9b24a); b.pop(); },
  archive: (b) => { b.box(0, 0.5, 0, 0.9, 0.5, 0.6, 0x7a1c30); b.box(0, 0.68, 0.31, 0.3, 0.14, 0.02, 0xd9b24a); for (const x of [-0.42, 0.42]) b.box(x, 0.5, 0, 0.07, 0.52, 0.62, 0xd9b24a); b.box(0, 1.0, 0, 0.94, 0.05, 0.64, 0x5a1424); },
};
const AT = { flamingo: ['statue', 0.98], tube: ['box', 0], archive: ['prize', 0] };

export class Heists {
  constructor(game) {
    const g = this.g = game; this.watch = new Watch(g, g.inside); this.crew = new Crew(g); g.crew = this.crew; g.scene = this.scene = new Scene(g); this.run = null; this.base = null; this.marks = []; this.near = null; this.askOn = null; this.callT = 6; this.R = rng(((Date.now() >>> 3) & 0xffff) | 1); this.riders = []; this.off = false; this.stats = { entered: 0, done: 0, retries: 0 };
    this.crew.say = (id, p) => this.say(id, p); g.foes.nav = null; this.sync();
  }
  get S() { const S = this.g.S; if (!S.heist || !S.heist.done) S.heist = { met: 0, called: 0, done: {}, best: {}, cur: null, last: {}, sum: 0, clean: 0 }; return S.heist; }
  get open() { return this.g.S.mission >= HEIST.after; }
  get busy() { return !!this.run || !!this.base || this.scene.on || !!this.g.inside.go; }
  // ---------- круги в городе ----------
  // свободное место у фасада: рядом с другими кругами не встаём
  spotAt(at) {
    const p = typeof at === 'string' ? placeById(at) || this.g.missions.pos(at) : at; if (!p) return null; const nx = p.nx !== undefined ? p.nx : 0, nz = p.nz !== undefined ? p.nz : 1; let best = null;
    for (const k of [4.6, -4.6, 8.8, -8.8, 12.6, -12.6, 0]) for (const o of [0, 1.6, 3]) { const q = { x: p.x + nz * -k + nx * o, z: p.z + nx * k + nz * o }; if (surface(q.x, q.z) === 'water' || surface(q.x, q.z) === 'road' || surface(q.x, q.z) === 'block') continue; const c = { x: q.x, z: q.z }; pushOut(c, 0.5); if (Math.hypot(c.x - q.x, c.z - q.z) > 0.12) continue; if (PLACES.some(r => r.kind !== 'heist' && r.kind !== 'spot' && r.kind !== 'police' && r.kind !== 'hospital' && r !== p && Math.hypot(r.x - q.x, r.z - q.z) < 3.4) || (p.kind && p.kind !== 'spot' && p.kind !== 'police' && k === 0)) continue; best = best || { x: q.x, z: q.z, nx, nz }; } return best || { x: p.x, z: p.z, nx, nz };
  }
  mark(hx, at, name) { const q = this.spotAt(at); if (!q) return null; const m = { id: 'heist_' + hx, kind: 'heist', hx, name, x: q.x, z: q.z, nx: q.nx, nz: q.nz }; PLACES.push(m); if (this.g.places) this.g.places.mark(m); this.marks.push(m); return m; }
  sync() {
    const g = this.g; for (const m of this.marks) { const i = PLACES.indexOf(m); if (i >= 0) PLACES.splice(i, 1); if (m.ring) { g.places.group.remove(m.ring); m.ring.material.dispose(); } } this.marks = []; if (!this.open) return; g.sound.needHeist(); const C = this.S.cur;
    this.mark('base', BASE.at, BASE.name); if (!C) return; const H = heistOf(C.id); if (!H) { this.S.cur = null; return; }
    if (C.st === 'prep') { for (const k of ['scout', C.ap]) if (!C.prep[k]) { const P = H.prep[k]; this.mark('prep:' + k, this.prepAt(P, H), `Подготовка: «${P.title}»`); } }
    else this.mark('run', H.door || H.at, C.st === 'ready' ? `Налёт: «${H.title}»` : `Продолжить налёт: «${H.title}»`);
  }
  prepAt(P, H) { const s = P.steps[0]; if (s.type === 'scout') return s.at; if (s.type === 'steal' || s.type === 'goto' || s.type === 'take' || s.type === 'rescue' || s.type === 'foes') return typeof s.at === 'string' ? s.at : 'yacht'; if (s.type === 'gang') return s.near; if (s.type === 'tail') return s.from; if (s.type === 'boat') return 'yacht'; if (s.type === 'wreck') return s.spawn.from; return H.at; }
  // куда вести, пока нет другого дела: к подготовке или к двери
  target() {
    if (this.run) { const s = this.step(); if (!s) return null; const q = this.g.inside.cur && this.g.inside.cur.P.spots[s.at]; if (s.t === 'loot') { const L = this.lootLeft(true)[0]; return L ? { x: L.x, z: L.z, name: 'Добыча' } : null; } if (s.t === 'boss') { const b = this.boss; return b && b.st !== 'down' ? { x: b.p.x, z: b.p.z, name: 'Дрейк' } : null; } return q ? { x: q.x, z: q.z, name: s.label || 'Цель', r: q.r } : null; }
    if (this.base || !this.S.cur) return null; const L = this.marks.filter(m => m.hx !== 'base'), h = this.g.hero; if (!L.length) return null; return L.map(m => ({ m, d: Math.hypot(m.x - h.x, m.z - h.z) })).sort((a, b) => a.d - b.d)[0].m;
  }
  // ---------- подсказка и «дело» ----------
  prompt(p, hero, key) {
    const g = this.g, C = this.S.cur; if (!hero.foot) return `${p.name}: выйдите из машины`; if (g.missions.cur) return `${p.name}: сначала закончите дело`; if (g.police.stars > 0) return `${p.name}: сначала оторвитесь от полиции`;
    if (p.hx === 'base') return `${key} — ${p.name}`; if (p.hx === 'run') return C.st === 'ready' ? `${key} — начать налёт «${heistOf(C.id).title}»: ${AP[C.ap].name.toLowerCase()}` : `${key} — продолжить налёт «${heistOf(C.id).title}»`; return `${key} — ${p.name}`;
  }
  useAt(p, hero) {
    const g = this.g, C = this.S.cur; if (!hero.foot || g.missions.cur || g.police.stars > 0) { g.sound.play('deny'); if (g.police.stars > 0) g.ui.toast('Сначала оторвитесь от полиции', 2.2, 'bad'); return true; }
    if (p.hx === 'base') { this.enterBase(); return true; } if (!C) return true; const H = heistOf(C.id);
    if (p.hx === 'run') { if (C.st === 'away') this.startAway(); else this.enter(C.st === 'run' ? C.cp : 0); return true; }
    const k = p.hx.slice(5), P = H.prep[k]; g.missions.startSide({ id: 'hp_' + H.id + k, side: 'hprep', key: k, title: P.title, reward: P.reward, steps: P.steps }); this.voice(k === 'scout' ? 'i_in' : null); return true;
  }
  // подготовка сделана (missions.finishSide)
  prepDone(m) { const C = this.S.cur; if (!C) return; C.prep[m.key] = 1; const ok = C.prep.scout && C.prep[C.ap], H = heistOf(C.id); if (ok) C.st = 'ready'; this.g.pay(m.reward); this.g.sound.play('mission'); this.g.ui.toast(ok ? `Всё готово. Дверь ждёт: ${H.place}` : `Подготовка сделана: «${m.title}». Осталась ещё одна`, 4.5, 'good'); this.sync(); this.g.save(); }
  // ---------- штаб ----------
  door(id = null) { const p = this.marks.find(m => m.hx === (id || 'base')); return p || placeById('home'); }
  enterBase(then = null) {
    const g = this.g; if (this.busy && !then) return; g.sound.play('door_open'); g.inside.cross(() => this.openBase(then));
  }
  openBase(then = null) {
    const g = this.g, I = g.inside, S = this.S; this.endRun(); I.open('hideout', MAPS.hideout, { lamp: [1, 0.86, 0.68, 0.62], seed: 3 }); const P = I.cur.P; this.base = { people: {} };
    for (const id of ['ines', 'spark', 'otto', 'neon', 'tony', 'bruno', 'chico']) { const m = P.marks[id], p = g.people.add({ x: m.x, z: m.z, a: m.a, y: FLOOR, look: faceLook(id), seed: 6100 + id.length * 13 + id.charCodeAt(0) }); if (p) { p.static = true; p.acts = id === 'ines' ? ['fold', 'look', 'talk'] : ['relax', 'look', 'fold', 'relax']; p.home = { a: m.a }; p.dirty = true; this.base.people[id] = p; } }
    const m = P.marks.in; this.place(m.x, m.z, m.a); g.sound.setScene('foot'); this.goalUI(); if (then) { then(); return; }
    if (!S.met) { S.met = 1; g.save(); this.tell(['a_1', 'a_2', 'a_3', 'a_4'], null, () => g.ui.toast('Подойдите к доске: выберите дело, способ и команду', 4, 'good')); } else if (!S.cur) g.ui.toast('Подойдите к доске: выберите дело, способ и команду', 3);
  }
  leaveBase(now = false) { const g = this.g, fn = () => { this.closeBase(); const p = this.door(); this.place(p.x + p.nx * 0.6, p.z + p.nz * 0.6, Math.atan2(p.nx, p.nz)); g.sound.setScene('foot'); this.goalUI(); }; g.sound.play('door_open'); if (now) fn(); else g.inside.cross(fn); }
  closeBase() { if (!this.base) return; const g = this.g; for (const p of Object.values(this.base.people)) g.people.remove(p); this.base = null; g.inside.close(); }
  place(x, z, a) { this.g.shops.place(x, z, a); this.g.hero.p.y = groundY(x, z); this.g.lastLand.x = x; this.g.lastLand.z = z; }
  // сцена у доски: общий план — с юга; extra — кто ещё пришёл
  tell(ids, extra, done) {
    const g = this.g, I = g.inside, B = this.base; if (!B || !I.cur) { if (done) done(); return; } const M = I.cur.P.marks, cast = { ...B.people, rico: g.hero.p }, add = []; const m = M.rico; g.hero.place(m.x, m.z, m.a); g.hero.p.y = FLOOR; g.hero.a = g.hero.p.a = m.a;
    for (const id of new Set(ids.map(i => LINES[i] && LINES[i][0]))) if (id && !cast[id] && (id === 'lola' || id === 'burke' || id === 'miguel') && g.people.hasCast(id)) { const q = M[id], p = g.people.add({ x: q.x, z: q.z, a: q.a, y: FLOOR, look: { ...faceLook('ines'), cast: id, h: 1 }, seed: 6900 }); if (p) { p.static = true; cast[id] = p; add.push(p); } }
    void extra; const X = SP.x, Z = SP.z; this.scene.play(ids, cast, { wide: { x: X + 9.6, y: 2.35, z: Z + 6.9, tx: X + 5.0, ty: 1.15, tz: Z + 1.9 }, done: () => { for (const p of add) g.people.remove(p); g.camv.snap = true; if (done) done(); } });
  }
  // доска: что показать
  boardData() {
    const S = this.S, C = S.cur, n = HEISTS.filter(h => S.done[h.id]).length; return HEISTS.map((H, i) => { const D = S.done[H.id] || null, need = i > 0 && !S.done[HEISTS[i - 1].id], cool = S.last[H.id] !== undefined && this.g.S.playT - S.last[H.id] < HEIST.cool; return { H, i, done: D, best: S.best[H.id] || 0, lock: need ? `Сначала «${HEISTS[i - 1].title}»` : null, cool, cur: C && C.id === H.id ? C : null, n }; });
  }
  openBoard() { const g = this.g, S = this.S, L = this.boardData(), f = L.find(q => q.cur) || L.find(q => !q.lock && !q.done) || L[0]; this.sel = this.sel && !L.find(q => q.H.id === this.sel.id).lock ? this.sel : { id: f.H.id, ap: f.cur ? f.cur.ap : 'q', crew: f.cur ? { ...f.cur.crew } : { tech: 'spark', wheel: 'tony', gun: 'bruno' } }; void S; g.sound.play('accept'); g.ui.board(this); }
  pick(k, v) { const s = this.sel; if (!s) return; if (k === 'id') { const q = this.boardData().find(o => o.H.id === v); if (!q || q.lock) { this.g.sound.play('deny'); return; } s.id = v; if (q.cur) { s.ap = q.cur.ap; s.crew = { ...q.cur.crew }; } } else if (k === 'ap') s.ap = v; else s.crew[k] = v; this.g.sound.play('click'); this.g.ui.board(this); }
  shares(crew) { let k = INES_CUT; for (const r in crew) k += CREW[r][crew[r]].cut; return { me: 100 - k, all: k }; }
  // взяться за выбранное дело: рассказ у доски, потом — подготовка
  take() {
    const g = this.g, S = this.S, s = this.sel, q = this.boardData().find(o => o.H.id === s.id); if (!q || q.lock) return; if (q.cool) { g.sound.play('deny'); g.ui.toast('Место ещё гудит. Дайте шуму улечься — минут десять', 2.6, 'bad'); return; }
    const old = S.cur, same = old && old.id === s.id && old.ap === s.ap, H = q.H; S.cur = same ? { ...old, crew: { ...s.crew } } : { id: s.id, ap: s.ap, crew: { ...s.crew }, prep: old && old.id === s.id && old.prep.scout ? { scout: 1 } : {}, st: 'prep', cp: 0, bag: [], lose: 0, loud: 0 };
    g.ui.show('play'); this.sync(); g.save(); g.sound.play('accept'); if (same) { g.ui.toast('Команда обновлена', 2, 'good'); return; } this.tell([...H.brief, ...H['b' + s.ap]], null, () => { g.ui.toast(`Подготовка отмечена на карте: ${S.cur.prep.scout ? 'осталась одна' : 'две точки'}`, 4, 'good'); this.goalUI(); });
  }
  drop() { const g = this.g; this.S.cur = null; this.sync(); g.save(); g.ui.show('play'); g.ui.toast('Дело отложено', 2); this.goalUI(); }
  goalUI() {
    const g = this.g, C = this.S.cur; if (this.run || g.missions.cur) return; if (this.base) { g.ui.objective(null); g.ui.goal(null); return; } if (!C) { g.ui.objective(null); return; } const H = heistOf(C.id);
    if (C.st === 'prep') { const n = (C.prep.scout ? 1 : 0) + (C.prep[C.ap] ? 1 : 0); g.ui.objective(`Налёт «${H.title}»: подготовка ${n} из 2`); } else if (C.st === 'ready') g.ui.objective(`Налёт «${H.title}»: ${H.place}`); else g.ui.objective(`Налёт «${H.title}» прерван: вернитесь к месту`);
  }
  // ---------- реплики ----------
  voice(id, delay = 0) { if (!id || !LINES[id]) return; const [w] = LINES[id], g = this.g; g.sound.heistSay(id, 0.95, 0, delay); g.ui.phone(WHO[w], lineText(id), WHO_COL[w], Math.max(3, lineText(id).length / 13 + 1.6)); }
  // голос с места: охранник, напарник — громкость по расстоянию, подпись над головой
  say(id, p) { if (!LINES[id]) return; if (!p) { this.voice(id); return; } const g = this.g, v = g.vol(p.x, p.z, 26); g.sound.heistSay(id, 0.35 + 0.65 * v, g.pan(p.x, p.z)); this.bub = { p, text: lineText(id), t: Math.max(2, lineText(id).length / 13 + 1.2) }; }
  // ---------- вход ----------
  enter(cp = 0) { const g = this.g, C = this.S.cur; if (!C || g.inside.go) return; const H = heistOf(C.id); g.sound.play('door_open'); if (cp === 0) { g.S.time = (H.shift[C.ap] * 60) % 1440; } g.fade(1.0); g.inside.go = { t: 0.35, fn: () => this.begin(cp) }; }
  begin(cp = 0) {
    const g = this.g, I = g.inside, C = this.S.cur, H = heistOf(C.id), ap = C.ap, h = g.hero; this.endRun(); if (h.car) g.leaveCar(true);
    I.open(H.map, (P) => MAPS[H.map](P, { ap, loud: C.loud }), { lamp: H.lamp[ap], sea: H.sea, seed: 11 + H.id.charCodeAt(1) }); const P = I.cur.P; g.police.mute = true; g.foes.nav = (a, x, z) => (I.cur && a.p.z > 1500 ? I.next(a, a.p.x, a.p.z, x, z) : null); g.camv.snap = true;
    const steps = H.run[ap], tech = CREW.tech[C.crew.tech], wheel = CREW.wheel[C.crew.wheel]; C.st = 'run'; C.cp = cp;
    const R = this.run = { H, ap, i: -1, steps, tech, wheel, loud: false, wasLoud: !!C.loud, got: false, bag: C.bag.slice(), work: null, clock: null, waveT: null, waves: 0, cpDone: cp, bagMax: wheel.bag, taken: new Set(C.bag.map(b => b.id)), t: 0, jam: 0, npcs: {}, drake: false, vault: false };
    // люди: гости, работники, Кроу, Лола
    for (const n of P.npcs) { const look = n.look || randomLook(rng(500 + n.x * 7), {}), F = n.sit ? g.people.seatFix(look) : { k: 0, y: 0 }, p = g.people.add({ x: n.x + Math.sin(n.a) * F.k, z: n.z + Math.cos(n.a) * F.k, a: n.a, y: FLOOR + (n.y || 0) + F.y, look, seed: 8100 + Object.keys(R.npcs).length * 23, pose: n.sit ? 'sit' : 'stand' }); if (!p) continue; p.static = true; p.role = n.role; p.home = { x: n.x, z: n.z, a: n.a }; p.acts = n.role === 'staff' ? ['look', 'relax', 'fold'] : n.role === 'talk' ? ['look', 'fold', 'relax'] : ['look', 'relax', 'talk', 'relax']; p.dirty = true; R.npcs[n.id] = p; }
    this.watch.start(P, { outfit: ap === 't', onAlarm: (w) => this.alarm(w), say: (id, p) => this.say(id, p) }); this.watch.pass = Object.fromEntries((PASS[H.id] || []).map(k => [k, 1])); this.watch.onDown = () => { if (this.run) this.run.bodies = (this.run.bodies || 0) + 1; };
    if (ap === 'f') this.gear(cp); this.dress(ap === 't' ? H.id + 't' : ap); this.lootMeshes(I); this.prizeMesh(I, H);
    // где встать: у входа или там, где сделан последний шаг
    const e = P.marks[ENTRY[H.id][ap]] || P.marks.front, last = cp > 0 ? P.spots[steps[cp - 1].at] : null, at = last ? { x: last.x, z: last.z, a: h.a } : e; this.place(at.x, at.z, at.a || 0);
    if (ap === 'f') { this.crew.add('gun', C.crew.gun, this.free(P.marks.c1, at, 1)); this.crew.add('tech', C.crew.tech, this.free(P.marks.c2, at, 2)); } if (ap === 't' && H.id === 'h2' && cp < 2) { const m = this.crew.add('wheel', 'tony', this.free(P.marks.c1, at, 1)); if (m) { m.gun = null; m.p.act = 'hands'; } }
    if (last) for (const a of this.watch.list) if (Math.hypot(a.p.x - at.x, a.p.z - at.z) < 7) { a.p.vis = false; this.watch.down(a, 'choke'); a.st = 'down'; a.hostile = false; a.cone.visible = false; }
    // шаги до точки уже сделаны: двери открыты, щиты выключены
    for (let k = 0; k < cp; k++) { for (const f of steps[k].start || []) this.fx(f, true); for (const f of steps[k].on || []) this.fx(f, true); } if (cp > 0 && steps.slice(0, cp).some(s => (s.on || []).includes('prize'))) this.gotPrize(true);
    g.sound.setScene('foot'); this.stats.entered++; if (cp) this.voice('i_retry', 0.4); R.i = cp - 1; this.advance(); this.teach(ap); if (ap === 'f' || C.loud) { this.watch.onAlarm = () => {}; this.watch.alarm('go'); this.watch.onAlarm = (w) => this.alarm(w); this.goLoud((cp > 0 || C.loud ? 6 : 9) + this.ease, true); } g.save();
  }
  // первый раз каждым способом — одна подсказка, как он устроен
  teach(ap) { const g = this.g, S = this.S, K = (id) => g.keyName(id), t = g.ui.touch; if ((S.tips = S.tips || {})[ap] || g.noTips) return; S.tips[ap] = 1; const T = ap === 'q' ? `Светлый веер — куда смотрит охрана. ${t ? 'Кнопка «Укрытие»' : K('cover')} — присесть: так видно хуже. Со спины ${t ? '«Дело»' : K('use')} — снять тихо` : ap === 't' ? 'В чужой одежде вы свой, пока не бежите, не достаёте оружие и не заходите в служебные двери' : 'Напарник упал — постойте рядом, и он встанет. Подкрепления идут волнами'; g.later(4, () => { if (this.run) g.ui.toast(T, 7, 'tip'); }); }
  // громкий налёт: команда выдаёт жилет, а тому, кто пришёл с пустыми руками, — автомат
  gear(cp) { const g = this.g, h = g.hero, S = g.S; h.armor = Math.max(h.armor, cp ? WAVE.vest * 0.6 : WAVE.vest); g.ui.setHealth(h.health, h.armor); if (!['smg', 'rifle', 'shotgun'].some(k => S.guns[k] && S.ammo[k] > 30)) { S.guns.smg = 1; S.ammo.smg = Math.max(S.ammo.smg || 0, 180); if (!h.armed) g.cycle(1, 'smg'); if (!cp) g.ui.toast('Команда выдала вам жилет и автомат', 2.8, 'good'); } else if (!cp) g.ui.toast('Команда выдала вам жилет', 2.4, 'good'); }
  free(m, at, k) { if (!at || !m || Math.hypot(m.x - at.x, m.z - at.z) < 6) return m || at; const I = this.g.inside, c = I.cell(at.x + (k === 1 ? 1.2 : -1.2), at.z + 1), N = I.cur.nav; return c >= 0 ? { x: N.x0 + (c % N.nx + 0.5) * N.s, z: N.z0 + (((c / N.nx) | 0) + 0.5) * N.s, a: at.a || 0 } : at; }
  dress(k) { const o = OUTFIT[k]; if (!o) return; const h = this.g.hero; Object.assign(h.p.look, { shirt: o.shirt, flower: o.flower, wear: null }); h.p.dirty = true; }
  // блёстки над добычей
  lootMeshes(N) { const R = this.run, I = N.cur; I.glint = new THREE.Group(); for (const L of I.P.loot) { const sp = new THREE.Sprite(this.gm || (this.gm = new THREE.SpriteMaterial({ map: this.star(), color: 0xffe9a0, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }))); sp.position.set(L.x - SP.x, FLOOR + 1.35, L.z - SP.z); sp.scale.setScalar(0.34); sp.renderOrder = 6; I.glint.add(sp); L.sp = sp; L.gone = R.taken.has(L.id); sp.visible = !L.gone; if (L.gone) N.took(L.x, L.z); } I.group.add(I.glint); }
  star() { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 0, 32, 32, 14); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); g.fillStyle = 'rgba(255,255,255,0.9)'; for (const [w, h] of [[2.5, 30], [30, 2.5]]) { g.beginPath(); g.ellipse(32, 32, w, h, 0, 0, 7); g.fill(); } const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; }
  prizeMesh(N, H) { const I = N.cur, k = H.prize.model, A = AT[k]; this.pz = null; if (!A || !PRIZE[k]) return; const m = I.P.marks[A[0]]; if (!m) return; const b = new Batch(); PRIZE[k](b); const M = new THREE.Mesh(b.build(), N.mat); M.castShadow = true; M.receiveShadow = true; M.position.set(m.x - SP.x, FLOOR + A[1], m.z - SP.z); M.rotation.y = 0.5; if (k === 'flamingo') M.scale.setScalar(1.15); I.group.add(M); M.updateMatrixWorld(true); I.drop.push(M.geometry); this.pz = M; }
  // ---------- шаги ----------
  step() { const R = this.run; return R ? R.steps[R.i] || null : null; }
  advance() {
    const g = this.g, R = this.run, C = this.S.cur; if (!R) return; const done = R.steps[R.i]; if (done) { for (const f of done.on || []) this.fx(f); if (done.cp) { C.cp = R.i + 1; C.bag = R.bag.slice(); R.cpDone = C.cp; C.loud = R.loud ? 1 : 0; if (R.loud && !g.hero.down) { g.hero.health = Math.min(100, g.hero.health + WAVE.heal); g.ui.setHealth(g.hero.health, g.hero.armor); } g.save(); if (R.i + 1 < R.steps.length) g.ui.toast('Точка пройдена: отсюда можно продолжить', 1.8); } }
    R.i++; R.work = null; R.t = 0; R.jam = 0; R.lim = null; g.ui.progress(null); const s = R.steps[R.i]; if (!s) return this.finishRun();
    for (const f of s.start || []) this.fx(f); if (s.say) this.voice(s.say, 0.5); if (s.t === 'ask' && R.loud) { this.advance(); return; } if (s.t === 'crew') { const sp = g.inside.cur.P.spots[s.at], m = g.inside.cur.P.marks.work, near = m && Math.hypot(m.x - sp.x, m.z - sp.z) < 2.6; this.crew.work('tech', near ? m : { x: sp.x, z: sp.z, a: 0 }); R.cw = 0; R.jams = 0; R.wv = s.waves ? { n: s.waves[0], t: 3, every: s.waves[1], kind: s.waves[2] } : null; } if (s.t === 'boss') this.bossIn(); if (s.limit) R.lim = s.limit;
    g.ui.objective(s.text, true); g.sound.play('offer');
  }
  fx(str, quiet = false) {
    const g = this.g, I = g.inside, [k, a, b] = str.split(':'); if (!I.cur) return;
    if (k === 'say') { if (!quiet) this.voice(a, 0.25); } else if (k === 'cams') { if (a === 'off') this.watch.sleep(Infinity); else if (!quiet) this.watch.sleep(+a * this.run.tech.dark); } else if (k === 'lasers') { I.lasersOff(a); if (!quiet) g.sound.play('click'); }
    else if (k === 'unlock') I.unlock(a); else if (k === 'open') I.unlock(a, true); else if (k === 'dark') { if (!quiet) { I.lightsOff(+a); g.sound.play('click', 1); } } else if (k === 'prize') { if (!quiet) this.gotPrize(); } else if (k === 'clock') { if (!quiet) this.run.clock = +a; } else if (k === 'clock2') { if (!quiet) this.run.clock2 = +a; }
    else if (k === 'drop') { this.crew.remove(a); } else if (k === 'guards') { const r = I.cur.P.rooms.find(q => q.id === 'wash') || I.cur.P.rooms[0]; this.watch.goAway(SP.x + r.x0 + 3, SP.z + r.z1 - 5); } else if (k === 'npc') { const p = this.run.npcs[a]; if (p && b === 'out') { const l = this.run.npcs.lola; if (l) { p.x = l.x + 0.9; p.z = l.z + 0.2; p.a = Math.atan2(l.x - p.x, l.z - p.z); l.a = Math.atan2(p.x - l.x, p.z - l.z); p.acts = ['dance1', 'dance2']; l.acts = ['dance2', 'dance1']; if (p.an) p.an.left = 0; if (l.an) l.an.left = 0; p.dirty = l.dirty = true; } } }
  }
  gotPrize(quiet = false) { const R = this.run; R.got = true; if (this.pz) this.pz.visible = false; if (!quiet) { this.g.sound.play('notes', 1); this.g.ui.toast(`Есть: ${R.H.prize.name}`, 2.6, 'good'); this.g.hero.p.look.bag = 'money'; } }
  lootLeft(vault = false) { const R = this.run, I = this.g.inside.cur; if (!R || !I) return []; const h = this.g.hero; return I.P.loot.filter(L => !L.gone && (!vault || L.vault)).sort((a, b) => Math.hypot(a.x - h.x, a.z - h.z) - Math.hypot(b.x - h.x, b.z - h.z)); }
  get ease() { const R = this.run; return R ? WAVE.ease[HEISTS.indexOf(R.H)] || 0 : 0; } // первые дела легче: подкрепления реже
  bagSum() { return this.run ? this.run.bag.reduce((a, b) => a + b.val, 0) : 0; }
  // ---------- тревога и подкрепления ----------
  alarm(why) { const g = this.g, R = this.run; if (!R || R.loud) return; g.ui.toast(why === 'cam' ? 'Камера вас увидела!' : why === 'laser' ? 'Лазер! Тревога!' : 'Тревога! Охрана знает о вас', 2.6, 'bad'); this.voice('i_loud', 0.9); this.goLoud(WAVE.first + this.ease); this.dressOff(); }
  dressOff() { this.watch.outfit = false; }
  goLoud(first, quiet = false) {
    const g = this.g, R = this.run; R.loud = true; R.wasLoud = true; if (this.S.cur) this.S.cur.loud = 1; g.inside.alarmK = 1; R.waveT = first; g.shopAlarm = null; if (!quiet) g.sound.alarm && g.sound.alarm(6, 0.7); this.closeAsk(); for (const p of Object.values(R.npcs)) { if (p.role === 'friend' || p.role === 'jail') continue; p.pose = 'stand'; p.y = FLOOR; p.act = p.role === 'staff' ? 'hands' : 'cower'; p.actT = 0; p.static = false; p.dirty = true; } if (!quiet) g.sound.play('scream', 0); const s = this.step(); if (s && s.t === 'ask') this.advance();
    if (R.ap !== 'f') g.later(9, () => { if (this.run === R && !this.crew.of('gun')) { const m = this.spawnPt(); const w = this.crew.add('gun', this.S.cur.crew.gun, m); if (w) { g.ui.toast(`${w.D.name}: на подмогу!`, 2.2, 'good'); this.crew.call(w, 'hi'); } } });
  }
  // точка, откуда входят: подальше от героя и не на глазах
  spawnPt() { const M = this.g.inside.cur.P.marks, h = this.g.hero, L = ['swat1', 'swat2', 'swat3'].map(k => M[k]).filter(Boolean).map(m => ({ m, d: Math.hypot(m.x - h.x, m.z - h.z), v: this.g.inside.sees(h.x, h.z, m.x, m.z) })).sort((a, b) => (a.v - b.v) * 100 + (b.d - a.d)); return L[Math.floor(this.R() * Math.min(2, L.filter(q => q.v === L[0].v).length))].m; }
  wave(n, kind = null, hp = WAVE.hp) {
    const g = this.g, R = this.run, P = g.inside.cur.P, cop = kind === 'cop' || R.H.id === 'h2'; let k = 0; if (this.watch.alive().length >= WAVE.max) return 0; for (let i = 0; i < n; i++) { const m = this.spawnPt(), smg = this.R() < 0.4; const a = this.watch.add({ pts: [{ x: m.x + (i - 1) * 0.8, z: m.z + (i % 2) * 0.6, a: m.a }], hp, gun: smg ? 'smg' : 'pistol', cop, look: randomLook(rng(9000 + R.waves * 7 + i), cop ? { cop: true } : { cast: 'guard', legs: 'pants', hat: null, bag: null, glasses: false }) }); if (!a) continue; a.hostile = true; a.st = 'attack'; a.lx = g.hero.x; a.lz = g.hero.z; a.cone.visible = false; k++; } R.waves++; if (k && R.waves % 2 === 0) { const w = this.crew.of('gun'); if (w && w.st !== 'down') this.crew.call(w, 'more'); } void P; return k;
  }
  bossIn() { const g = this.g, m = g.inside.cur.P.marks.swat3 || this.spawnPt(), a = this.watch.add({ pts: [{ x: m.x, z: m.z, a: m.a }], hp: 420, gun: 'smg', boss: true, look: randomLook(rng(51), { cast: 'suit', legs: 'pants', top: 0x3a1a22, bottom: 0x1f1a22, hair: 0x9a9aa2, hat: null, bag: null, glasses: true }) }); if (!a) { this.advance(); return; } a.hostile = true; a.st = 'attack'; a.boss = true; a.name = 'Дрейк'; this.boss = a; this.wave(2); this.say('d_boss', a.p); }
  // ---------- работа и подсказка ----------
  spotNear(hero) { const s = this.step(), P = this.g.inside.cur.P; if (!s || !s.at) return null; const q = P.spots[s.at]; return q && Math.hypot(q.x - hero.x, q.z - hero.z) < q.r ? q : null; }
  lootNear(hero) { const R = this.run; let b = null, bd = 9; for (const L of this.g.inside.cur.P.loot) { if (L.gone) continue; const d = Math.hypot(L.x - hero.x, L.z - hero.z); if (d < L.r && d < bd && this.g.inside.sees(hero.x, hero.z, L.x, L.z)) { bd = d; b = L; } } void R; return b; }
  hint(hero, key) {
    const g = this.g, I = g.inside; this.near = null; if (!I.cur || I.go || this.scene.on) return null; if (this.askOn) return null;
    if (this.base) { const S = I.cur.P.spots; for (const k of ['board', 'exit']) if (Math.hypot(S[k].x - hero.x, S[k].z - hero.z) < S[k].r) { this.near = { base: k }; return k === 'board' ? `${key} — к доске: дело, способ, команда` : `${key} — выйти на улицу`; } return null; }
    const R = this.run; if (!R || hero.down) return null; if (R.work) return null; const s = this.step(), q = this.spotNear(hero); if (s && q) {
      if (s.t === 'do') { this.near = { step: s, q }; return `${key} — ${s.label}`; } if (s.t === 'take') { this.near = { step: s, q }; return `${key} — взять: ${s.at === 'tray' ? 'поднос' : s.at === 'keys' ? 'ключи' : R.H.prize.name}`; } if (s.t === 'ask') { this.near = { step: s, q }; return `${key} — ${s.ask === 'crowe' ? 'подать вино' : 'заговорить'}: ${ASKS[s.ask].who}`; } if (s.t === 'crew' && this.jammed) { this.near = { step: s, q, jam: true }; return `${key} — помочь: бур заклинило`; } if (s.t === 'out') { this.near = { step: s, q }; return `${key} — ${s.at === 'truck' ? 'в броневик' : s.at === 'aft' ? 'к катеру' : 'уйти'}`; } }
    if (s && s.opt) { const o = I.cur.P.spots[s.opt]; if (Math.hypot(o.x - hero.x, o.z - hero.z) < o.r) { this.near = { opt: s, q: o }; return `${key} — в броневик, без денег из хранилища`; } }
    const L = this.lootNear(hero); if (L) { if (R.bag.length >= R.bagMax) return `Сумка полна: ${R.bag.length} из ${R.bagMax}`; this.near = { loot: L }; return `${key} — ${L.drill ? 'вскрыть' : 'взять'} ${L.name}: ${fmt$(L.val)}`; } return null;
  }
  use(hero) {
    const g = this.g, R = this.run, N = this.near; if (this.askOn) { this.answer(this.askOn.sel); return true; } if (!N) return true; if (N.base === 'board') { this.openBoard(); return true; } if (N.base === 'exit') { this.leaveBase(); return true; } if (!R || R.work) return true;
    if (N.opt) { R.i = R.steps.length - 2; R.steps[R.i] = { t: 'skip' }; this.advance(); this.finishRun(); return true; }
    if (N.loot) { const L = N.loot, sec = L.drill ? L.drill / R.tech.drill : HEIST.grab; if (L.glass) { g.fx.glass(L.x, FLOOR + 1.2, L.z, 0, 1, 12); g.say('glass', L.x, L.z, 1); this.watch.noise(L.x, L.z, 11); } this.begin2({ sec, at: L, r: L.r + 0.4, label: L.drill ? 'Сейф' : 'В сумку…', drill: !!L.drill, done: () => { L.gone = true; if (L.sp) L.sp.visible = false; g.inside.took(L.x, L.z); R.bag.push({ id: L.id, val: L.val }); R.taken.add(L.id); g.sound.play('notes', 1); g.ui.toast(`+${fmt$(L.val)} в сумке`, 1.4, 'good'); const s = this.step(); if (s && s.t === 'loot' && this.lootN(s) >= Math.min(s.n, R.bagMax)) this.advance(); } }); return true; }
    const s = N.step, q = N.q; if (N.jam) { this.begin2({ sec: 1.4, at: q, r: q.r + 0.5, label: 'Чиним бур', done: () => { this.jammed = false; g.sound.play('thud', 0.8); } }); return true; }
    if (s.t === 'ask') { this.openAsk(s); return true; } if (s.t === 'out') { this.finishRun(); return true; }
    const k = s.role === 'hack' ? R.tech.hack : s.role === 'drill' ? R.tech.drill : 1; this.begin2({ sec: s.sec / k, at: q, r: q.r + 0.4, label: s.label || 'Берём…', drill: s.role === 'drill', hack: s.role === 'hack', done: () => this.advance() }); return true;
  }
  lootN(s) { const P = this.g.inside.cur.P; return this.run.bag.filter(b => { const L = P.loot.find(q => q.id === b.id); return L && (!s.vault || L.vault); }).length; }
  begin2(w) { this.run.work = { t: 0, ...w }; this.g.sound.play(w.drill ? 'click' : 'bag', 1); }
  // ---------- разговор ----------
  openAsk(s) { const A = ASKS[s.ask], g = this.g, o = A.a.map((t, i) => ({ t, ok: i === 0 })); for (let i = o.length - 1; i > 0; i--) { const j = Math.floor(this.R() * (i + 1)); [o[i], o[j]] = [o[j], o[i]]; } const p = this.askWho(s); this.askOn = { s, A, o, t: A.sec, sel: 0, p }; g.hero.vx = g.hero.vz = 0; if (p) { p.a = Math.atan2(g.hero.x - p.x, g.hero.z - p.z); p.acts = ['talk']; if (p.an) p.an.left = 0; p.dirty = true; } g.sound.heistSay(A.line, 1); g.ui.ask(this.askOn, WHO_COL[LINES[A.line][0]]); }
  askWho(s) { const R = this.run; if (s.ask === 'critic') return R.npcs.critic; if (s.ask === 'crowe') return R.npcs.crowe; const a = this.watch.list.find(q => q.def.talk); return a ? a.p : null; }
  closeAsk() { if (!this.askOn) return; const p = this.askOn.p; if (p) { p.acts = ['look', 'relax', 'fold']; if (p.an) p.an.left = 0; } this.askOn = null; this.g.ui.ask(null); }
  moveAsk(d) { const A = this.askOn; if (!A) return; A.sel = (A.sel + d + A.o.length) % A.o.length; this.g.sound.play('click', 0.6); this.g.ui.ask(A, null, true); }
  answer(i) { const A = this.askOn, g = this.g; if (!A || !A.o[i]) return; const ok = A.o[i].ok, p = A.p; this.closeAsk(); if (ok) { this.say(A.A.ok, p); g.sound.play('accept'); g.later(0.4, () => { if (this.run && this.step() === A.s) this.advance(); }); } else { g.sound.play('deny'); this.missAsk = (this.missAsk || 0) + 1; g.ui.toast('Вам не поверили', 2.2, 'bad'); this.watch.alarm('ask'); } }
  // ---------- каждый кадр ----------
  update(dt, h) {
    const g = this.g, I = g.inside; if (this.off) return;
    if (this.openWas !== this.open) { this.openWas = this.open; this.sync(); } if (this.bub) { this.bub.t -= dt; if (this.bub.t <= 0 || this.bub.p.vis === false || !I.cur) { this.bub = null; g.ui.bubble(null); } else { const p = this.bub.p, v = g.engine.project(p.x, (p.y || 0) + 2.25, p.z, this._v || (this._v = new THREE.Vector3())); void v; g.ui.bubble(this.bub.text, this._v.x, this._v.y, 1); } }
    if (this.open && !this.S.called && !this.S.met && !g.missions.cur && !g.police.stars && !I.cur && h.foot && !h.down) { if ((this.callT -= dt) <= 0) { this.S.called = 1; this.voice('i_call'); g.sound.play('booth_call'); g.ui.toast('Новое место на карте: номер 26 в отеле «Солана»', 5, 'good'); g.save(); } }
    if (!I.cur && !I.go) return; const W = this._w || (this._w = []); W.length = 0; W.push(h); if (this.run) { for (const a of this.watch.list) if (a.st !== 'down') { a.x = a.p.x; a.z = a.p.z; W.push(a); } for (const m of this.crew.list) W.push(m); } I.update(dt, h, W); if (!I.cur) return;
    if (this.base) { const B = this.base.people; for (const k in B) { const p = B[k], d = Math.hypot(h.x - p.x, h.z - p.z), a = d < 2.6 ? Math.atan2(h.x - p.x, h.z - p.z) : p.home.a, e = Math.atan2(Math.sin(a - p.a), Math.cos(a - p.a)); if (Math.abs(e) > 0.1) { p.a += e * Math.min(1, dt * 4); p.dirty = true; } } return; }
    if (this.run) this.runUpdate(dt, h);
  }
  runUpdate(dt, h) {
    const g = this.g, R = this.run, I = g.inside, s = this.step(); R.t += dt; this.watch.busyK = !!R.work && !(s && (s.t === 'do' || s.t === 'take') && R.work.at === I.cur.P.spots[s.at] && !this.watch.odd0); this.watch.update(dt, h); if (!this.run) return; this.crew.update(dt, h);
    if (I.cur.glint) for (const L of I.cur.P.loot) if (L.sp && !L.gone) { const f = Math.max(0, Math.sin(I.t * 2.2 + L.x)); L.sp.scale.setScalar(0.2 + 0.26 * f); } if (this.pz && this.pz.visible) this.pz.rotation.y += dt * 0.5;
    if (h.down) return; if (!s) return;
    // разговор: время идёт, отошёл — разговор окончен
    if (this.askOn) { const A = this.askOn; h.vx = h.vz = 0; A.t -= dt; g.ui.askTime(Math.max(0, A.t / A.A.sec)); if (A.t <= 0) { this.closeAsk(); g.ui.toast('Вы молчали слишком долго', 2.2, 'bad'); this.watch.alarm('ask'); } return; }
    // работа у точки
    const W = R.work; if (W) { const d = Math.hypot(W.at.x - h.x, W.at.z - h.z); if (d > W.r || !h.foot || h.take || (h.armed && h.aimHold > 0.5 && g.input.mouse.down)) { R.work = null; g.ui.progress(null); } else { W.t += dt; h.aimHold = Math.max(h.aimHold, 0); if (W.drill || W.hack) { if (Math.floor(W.t * 3) !== Math.floor((W.t - dt) * 3)) g.sound.play('click', W.drill ? 0.7 : 0.4); if (W.drill && !R.loud && Math.floor(W.t) !== Math.floor(W.t - dt)) this.watch.noise(h.x, h.z, 3.2); } g.ui.progress(W.label, Math.min(1, W.t / W.sec)); if (W.t >= W.sec) { R.work = null; g.ui.progress(null); W.done(); if (!this.run || this.step() !== s) return; } } }
    // сам шаг
    if (s.t === 'go') { if (this.spotNear(h)) { this.advance(); return; } }
    else if (s.t === 'crew') { const m = this.crew.of('tech'); if (!m) { s.t = 'do'; s.label = 'Режем дверь'; } else { const on = m.st === 'work' && m.there && !this.jammed; if (on) { R.cw += dt * R.tech.drill * (s.role === 'drill' ? 1 : R.tech.hack); if (Math.floor(R.cw * 2.5) !== Math.floor((R.cw - dt * R.tech.drill) * 2.5)) g.say('click', m.p.x, m.p.z, 0.9); if (this.R() < dt * 14) g.dfx.sparks(m.p.x + Math.sin(m.p.a) * 0.6, m.p.z + Math.cos(m.p.a) * 0.6, -Math.sin(m.p.a), -Math.cos(m.p.a), 0.35, FLOOR + 0.5); const f = R.cw / s.sec; if (R.jams < 2 && f > [0.36, 0.72][R.jams]) { R.jams++; this.jammed = true; this.jamT = 9; this.voice(m.id === 'otto' ? 'o_stuck' : 's_stuck'); } else if (R.jams === 1 && f > 0.55 && !R.said) { R.said = 1; this.voice(m.id === 'otto' ? 'o_work' : 's_work'); } if (f >= 1) { this.crew.free('tech'); g.sound.play('thud', 1); R.wv = null; this.advance(); return; } } if (this.jammed && (this.jamT -= dt) <= 0) this.jammed = false; g.ui.goal(this.jammed ? 'Бур заклинило: помогите (или подождите)' : m.st === 'down' ? `${m.D.name} на полу: помогите встать` : `${m.D.name}: ${Math.min(99, Math.floor(R.cw / s.sec * 100))} %`); if (R.wv && (R.wv.t -= dt) <= 0) { R.wv.t = R.wv.every; this.wave(R.wv.n, R.wv.kind); } } }
    else if (s.t === 'boss') { if (!this.boss || this.boss.st === 'down') { this.boss = null; g.ui.toast('Дрейк повержен!', 2.6, 'good'); this.advance(); return; } }
    else if (s.t === 'loot') { if (this.lootN(s) >= Math.min(s.n, R.bagMax) || !this.lootLeft(true).length) { this.advance(); return; } }
    if (R.lim !== null && R.lim !== undefined && !R.loud) { R.lim -= dt; g.ui.timer(Math.max(0, R.lim)); if (R.lim <= 0) { R.lim = null; g.ui.timer(null); g.ui.toast(s.late || 'Время вышло', 2.4, 'bad'); this.watch.alarm('late'); return; } }
    // часы: полиция едет; замок «Левиафана»
    if (R.clock !== null) { R.clock -= dt; g.ui.timer(Math.max(0, R.clock)); if (R.clock <= 0) { R.clock = 16; this.wave(4, null, WAVE.swat); if (!R.swat) { R.swat = true; g.ui.toast(R.H.sea ? 'Катера причалили: подкрепление!' : 'Спецназ внутри!', 2.4, 'bad'); g.ui.timer(null); } } if (R.swat) g.ui.timer(null); }
    if (R.clock2 > 0) { R.clock2 -= dt; if (R.clock === null) g.ui.timer(Math.max(0, R.clock2)); if (R.clock2 < 20 && !R.warn) { R.warn = true; this.voice('i_time'); } if (R.clock2 <= 0) { R.clock2 = 0; g.ui.timer(null); const D = I.door('lev'), r = I.roomAt(h.x, h.z); if (D) { D.held = false; D.lock = 'time'; } g.sound.play('thud', 1); if (r && r.id === 'lev') { this.fail('Замок закрылся: вы остались внутри'); return; } if (!R.got) { this.fail('Замок закрылся до утра'); return; } g.ui.toast('«Левиафан» закрылся до утра', 2.6); } }
    if (R.loud && R.waveT !== null) { R.waveT -= dt; if (R.waveT <= 0) { R.waveT = this.ease + WAVE.every[0] + this.R() * (WAVE.every[1] - WAVE.every[0]); if (s.t !== 'crew' || !R.wv) this.wave(WAVE.n[0] + (this.R() < 0.4 ? 1 : 0)); } }
    if (s.t !== 'crew') g.ui.goal(s.t === 'boss' && this.boss ? `Дрейк: ${Math.max(0, Math.round(this.boss.hp))}` : `Сумка: ${R.bag.length} из ${R.bagMax} · ${fmt$(this.bagSum())}`); if (R.lim == null && R.clock === null && !(R.clock2 > 0)) g.ui.timer(null);
  }
  // своя тема: в номере — тихо, в деле без тревоги — громче; при тревоге играет музыка погони
  get mood() { const g = this.g; return g.scene.on ? 0.22 : this.base ? 0.4 : this.run && !this.run.loud && !g.hero.down ? 0.85 : 0; }
  heat() { const R = this.run; if (!R) return this.g.inside.cur ? 0 : null; if (!R.loud) return 0; return this.watch.list.some(a => a.hostile && a.st !== 'down') ? 3 : 2; }
  // ---------- срыв и повтор ----------
  // погибли внутри: экран «Потрачено», потом — точка, с которой можно продолжить (game.respawn)
  respawn() {
    const g = this.g, C = this.S.cur, h = g.hero; if (!this.run) return false; C.lose = Math.min(0.5, (C.lose || 0) + HEIST.retry); this.stats.retries++; h.mode = 'foot'; h.boat = null; h.health = 100; h.p.fall = 0; h.p.sink = 0; h.p.act = null; h.p.gun = 0; h.p.dead = false; h.p.rag = null; h.p.vis = true; g.deadKind = ''; const cp = C.cp || 0, loud = this.run.loud && cp > 0; C.loud = loud ? 1 : 0; this.begin(cp); g.ui.setHealth(100, h.armor); g.ui.show('play'); g.fade(0.7); g.ui.toast(`Снова с последней точки. Добыча меньше на ${Math.round(C.lose * 100)} %`, 3.4, 'bad'); return true;
  }
  fail(why) { const g = this.g; g.ui.toast(why, 3, 'bad'); g.sound.play('deny'); g.fade(0.9); const C = this.S.cur; C.lose = Math.min(0.5, (C.lose || 0) + HEIST.retry); this.g.inside.go = { t: 0.4, fn: () => this.begin(C.cp || 0) }; }
  // бросить налёт посреди: на улицу, дело останется «прерванным»
  abort() { const g = this.g; if (!this.run || g.inside.go) return false; g.inside.cross(() => { const d = this.door('run'); this.endRun(); this.sync(); this.place(d.x, d.z, Math.atan2(d.nx, d.nz)); this.goalUI(); }); return true; }
  endRun() {
    const g = this.g; if (!this.run && !this.base) { g.police.mute = false; return; } if (this.base) this.closeBase(); if (this.run) { this.closeAsk(); for (const p of Object.values(this.run.npcs)) g.people.remove(p); this.watch.stop(); this.crew.clear(); this.run = null; this.boss = null; this.jammed = false; g.inside.close(); g.applyStyle(); g.hero.p.look.bag = 'shoulder'; } g.police.mute = false; g.foes.nav = null; g.inside.alarmK = 0; g.ui.timer(null); g.ui.goal(null); g.ui.progress(null); g.ui.eye && g.ui.eye(null); g.ui.bubble(null); this.bub = null; for (const it of [...g.pickups.list]) if (it.z > 1500) g.pickups.remove(it); g.nades.clear();
  }
  // ---------- уход ----------
  finishRun() { const g = this.g, R = this.run, C = this.S.cur; if (!R || g.inside.go) return; const s = R.steps[R.steps.length - 1]; if (s.prize && !R.got) R.got = true; C.st = 'away'; C.bag = R.bag.slice(); C.loud = R.loud || R.ap === 'f' ? 1 : 0; C.val = Math.round((R.H.prize.val * (this.S.done[R.H.id] ? HEIST.again : 1) + this.bagSum()) / 10) * 10; C.clean = R.wasLoud ? 0 : 1; g.sound.play('door_open'); g.save(); g.inside.cross(() => { this.endRun(); this.sync(); this.startAway(); }, 0.8); }
  startAway() {
    const g = this.g, C = this.S.cur, H = heistOf(C.id), h = g.hero, W = CREW.wheel[C.crew.wheel], d = this.door('run'); let steps = H.away[C.ap].map(s => ({ ...s })); const first = steps[0];
    if (H.sea) { const b = g.fleet.list.find(q => q.kind === 'speed' && !q.dead && !q.driver) || g.fleet.list.find(q => !q.dead && !q.driver); if (h.car) g.leaveCar(true); if (b) { b.x = 180; b.z = 40; b.a = -0.6; b.vx = b.vz = 0; if (b.sync) b.sync(); h.place(180, 40, 0); g.boardBoat(b); } } else { this.place(d.x + d.nx * 0.8, d.z + d.nz * 0.8, Math.atan2(d.nx, d.nz)); }
    if (first && first.type === 'ride') { first.at = H.door || H.at; if (!first.kind) { first.kind = W.car; first.paint = W.paint; } if (first.kind === 'armor') { first.armor = 1; first.kind = 'van'; first.paint = 0x5f6a62; } first.crew = C.ap === 'f' ? [C.crew.wheel, C.crew.gun, C.crew.tech] : [C.crew.wheel]; first.line = C.crew.wheel === 'neon' ? 'n_go' : 't_go'; }
    const stars = Math.max(first && first.wanted ? first.wanted : 0, C.loud && C.ap !== 'f' ? 3 : 0); if (C.loud && C.ap !== 'f' && !H.sea) { const last = steps[steps.length - 1]; if (last.type === 'cool') last.limit = 0; } if (first) first.wanted = stars; this.lose(W.lose); g.sound.setScene(h.mode === 'boat' ? 'drive' : 'foot');
    g.missions.startSide({ id: 'ha_' + H.id, side: 'haway', title: H.title, reward: 0, steps }); if (H.sea && stars) g.police.atLeast(stars);
  }
  lose(k) { this.g.police.loseK = k || 1; }
  // довезли (missions.finishSide): делёж, сцена
  awayDone(c) {
    const g = this.g, S = this.S, C = S.cur, H = heistOf(C.id); this.lose(1); const again = !!S.done[H.id], gross = Math.round((C.val + (c.bagAdd || 0)) * (1 - (C.lose || 0)) / 10) * 10, clean = C.clean && !g.missions.hot ? Math.round(H.prize.val * HEIST.clean / 10) * 10 : 0, total = gross + clean, cut = (p) => Math.round(total * p / 1000) * 10, rows = [[H.prize.name, H.prize.val * (again ? HEIST.again : 1)], ['Добыча сверх плана', C.val - H.prize.val * (again ? HEIST.again : 1) + (c.bagAdd || 0)]]; if (C.lose) rows.push([`Повторы: −${Math.round(C.lose * 100)} %`, gross - C.val - (c.bagAdd || 0)]); if (clean) rows.push(['Чистая работа: ни одной тревоги', clean]);
    const team = [['Инес', INES_CUT], ...Object.entries(C.crew).map(([r, id]) => [CREW[r][id].name, CREW[r][id].cut])].map(([n, p]) => [n, p, -cut(p)]), me = total + team.reduce((a, t) => a + t[2], 0); S.done[H.id] = { ...(S.done[H.id] || {}), [C.ap]: (S.done[H.id] && S.done[H.id][C.ap] || 0) + 1 }; S.best[H.id] = Math.max(S.best[H.id] || 0, me); S.last[H.id] = g.S.playT; S.sum += me; if (clean) S.clean++; S.cur = null; g.S.stats.heists = (g.S.stats.heists || 0) + 1; this.stats.done++; this.res = { H, ap: C.ap, rows, total, team, me, again }; if (g.hero.car) g.leaveCar(true); if (g.hero.boat) g.leaveBoat(true); g.police.clear(true); g.pay(me); g.save(); this.sync();
    const show = () => { g.sound.play('mission'); g.ui.loot(this.res, () => { if (clean) this.voice('i_clean', 0.3); }); }, last = H.id === 'h5' && !again; g.sound.play('cash');
    g.fade(1.0); g.inside.go = { t: 0.5, fn: () => { if (last) this.finale(show); else this.openBase(() => { if (!again && H.after.length) this.tellAfter(H, show); else show(); }) } };
  }
  tellAfter(H, show) { if (H.id !== 'h4') { this.tell(H.after, null, show); return; } const p = this.base.people.ines; void p; this.tell(H.after, null, show); }
  // финал: Бёрк арестовывает Кроу в его же хранилище; потом — номер 26
  finale(show) {
    const g = this.g, I = g.inside; I.open('leviathan', (P) => MAPS.leviathan(P, { ap: 'x', off: 1 }), { lamp: [1, 0.86, 0.7, 0.66], seed: 16 }); I.lasersOff(); I.unlock('lev', true); const X = SP.x, Z = SP.z, add = (cast, look, x, z, a) => { const p = g.people.add({ x: X + x, z: Z + z, a, y: FLOOR, look, seed: 6950 + x }); if (p) { p.static = true; p.dirty = true; } return p; }; const B = add('burke', { ...faceLook('ines'), cast: 'burke', h: 1 }, 20.8, 2.2, PI), C = add('crowe', faceLook('crowe'), 19.6, 0.4, 0), k = [add('cop', { ...randomLook(rng(4), { cop: true }) }, 18.2, 2.4, 2.4), add('cop', { ...randomLook(rng(9), { cop: true }) }, 21.9, 0.6, -1.4)]; this.place(X + 22.6, Z + 4.4, -2.4); g.sound.setScene('foot');
    this.scene.play(['z_1', 'z_2', 'z_3'], { burke: B, crowe: C }, { wide: { x: X + 24.2, y: 2.3, z: Z + 6.6, tx: X + 19.8, ty: 1.2, tz: Z + 0.6 }, done: () => { for (const p of [B, C, ...k]) if (p) g.people.remove(p); I.close(); g.inside.go = { t: 0.35, fn: () => this.openBase(() => this.tell(['z_4', 'z_5'], null, show)) }; g.fade(0.8); } });
  }
  // уход сорван (missions.fail): добыча меньше, начать уход можно снова у двери
  awayFail() { const C = this.S.cur; this.lose(1); if (!C) return; C.lose = Math.min(0.5, (C.lose || 0) + HEIST.retry); this.sync(); this.g.save(); this.goalUI(); }
  // новая игра или «Продолжить»
  reset() { this.g.inside.go = null; if (this.scene.on) { this.scene.on = false; this.g.ui.root.classList.remove('cine'); } this.endRun(); if (this.g.inside.cur) this.g.inside.close(); this.lose(1); this.sel = null; this.callT = 6; this.sync(); this.goalUI(); }
  blips(L) { if (!this.run) return; const R = this.run, see = R.ap === 'f' || CREW.gun[this.S.cur.crew.gun].spot; for (const a of this.watch.list) if (a.st !== 'down' && (see || a.hostile || a.sus > 0.1 || Math.hypot(a.p.x - this.g.hero.x, a.p.z - this.g.hero.z) < 11)) L.push({ x: a.p.x, z: a.p.z, a: a.p.a, col: a.hostile ? '#ff4f5a' : a.sus > 0.4 ? '#ffc040' : '#e8e0d0', cone: !R.loud, r: 3.6, letter: '' }); for (const m of this.crew.list) L.push({ x: m.p.x, z: m.p.z, col: '#5ff0b0', r: 3.6, letter: '' }); }
}
void ROLE; void CARS;
