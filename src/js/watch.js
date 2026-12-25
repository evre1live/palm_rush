// Чувства охраны в помещениях налётов (этап 30): каждый охранник ходит по своему пути и видит перед собой веером; увидел чужого —
// шкала растёт, потом «!» и крик. Пока он не поднял тревогу, его ещё можно снять. Слышит выстрелы, бег рядом и разбитое стекло,
// замечает лежащих. Камеры у потолка видят так же, лазеры срабатывают сразу. В чужой одежде (способ «хитростью») можно ходить там,
// куда пускают, но не бегать, не доставать ствол и не заходить в служебное. Сами люди — из foes.js, помещение — inside.js.
import * as THREE from 'three';
import { rayHit } from './map.js';
import { canvasTex } from './gfx.js';
import { turn } from './peds.js';
import { randomLook } from './people.js';
import { rng } from './geom.js';
import { FLOOR } from './halls.js';
import { SP } from './inside.js';

export const EYE = { r: 9.5, half: 0.62, near: 2.1, duck: 0.68, dark: 0.45, fill: [1.0, 0.3], fade: 0.42, q: 0.4, shout: 1.7, hear: 4.2, body: 8, cam: 0.9, patrol: 1.35, search: 1.9 };
const N = 20, PI = Math.PI, wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), clamp = (v, a, b) => Math.max(a, Math.min(b, v));
let _q = null; const mark = (ch) => { _q = _q || {}; return _q[ch] || (_q[ch] = canvasTex(64, 64, (g) => { g.font = '900 58px "Fira Sans", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 9; g.strokeStyle = 'rgba(30,8,30,0.95)'; g.strokeText(ch, 32, 35); g.fillStyle = '#fff'; g.fillText(ch, 32, 35); }, false)); };
const CONE = [0xfff0c0, 0xffc030, 0xff3040, 0x7ad8ff];

export class Watch {
  constructor(game, inside) { this.g = game; this.in = inside; this.list = []; this.cams = []; this.grp = null; this.on = false; this.loud = false; this.R = rng(3030); this.camsT = 0; this.camsOff = false; this.outfit = false; this.frame = 0; this.max = 0; this.near = null; this.say = () => {}; this.onAlarm = () => {}; this.sayT = 0; this.away = false; this.stats = { seen: 0, alarms: 0, heard: 0 }; }
  // o: { outfit — в чужой одежде, onAlarm(why), say(id, p) }
  start(P, o = {}) {
    this.stop(); const g = this.g; this.on = true; this.loud = false; this.outfit = !!o.outfit; this.onAlarm = o.onAlarm || (() => {}); this.say = o.say || (() => {}); this.camsT = 0; this.camsOff = false; this.away = false; this.max = 0; this.pending = null; this.seenAny = 0;
    this.grp = new THREE.Group(); this.grp.name = 'watch'; g.engine.scene.add(this.grp);
    for (const d of P.guards) this.add(d);
    for (const c of P.cams) this.addCam(c);
  }
  stop() { const g = this.g; for (const a of this.list) { g.foes.remove(a); g.people.remove(a.p); } this.list = []; for (const c of this.cams) { c.fan.geometry.dispose(); c.fan.material.dispose(); } this.cams = []; if (this.grp) { this.grp.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material && o.material.dispose) o.material.dispose(); }); g.engine.scene.remove(this.grp); this.grp = null; } this.on = false; }
  fan(col) {
    const G = new THREE.BufferGeometry(), pos = new Float32Array((N + 2) * 3), c = new Float32Array((N + 2) * 4), idx = []; for (let i = 0; i < N; i++) idx.push(0, i + 2, i + 1); for (let i = 0; i < N + 2; i++) { c[i * 4] = c[i * 4 + 1] = c[i * 4 + 2] = 1; c[i * 4 + 3] = i ? 0.12 : 1; }
    G.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage)); G.setAttribute('color', new THREE.BufferAttribute(c, 4)); G.setIndex(idx);
    const m = new THREE.Mesh(G, new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.34, depthWrite: false, vertexColors: true, side: THREE.DoubleSide, toneMapped: false })); m.frustumCulled = false; m.renderOrder = 4; this.grp.add(m); return m;
  }
  // веер по полу, обрезанный стенами
  shape(m, x, z, a, half, r) { const P = m.geometry.attributes.position, y = FLOOR + 0.05; P.setXYZ(0, x, y, z); for (let i = 0; i <= N; i++) { const q = a - half + 2 * half * i / N, dx = Math.sin(q), dz = Math.cos(q), t = rayHit(x, z, x + dx * r, z + dz * r, true) * r; P.setXYZ(i + 1, x + dx * t, y, z + dz * t); } P.needsUpdate = true; }
  add(d) {
    const g = this.g, q = d.pts[0], look = d.look || randomLook(rng(700 + this.list.length * 13), { cast: 'guard', legs: 'pants', hat: null, bag: null, glasses: false });
    const p = g.people.add({ x: q.x, z: q.z, a: q.a === undefined ? 0 : q.a, y: FLOOR, look, seed: 8800 + this.list.length * 31 }); if (!p) return null;
    const a = g.foes.add(p, { kind: 'heist', team: 'heist', hp: d.hp || 70, gun: d.gun || 'pistol', range: d.range || 13, cash: 0, onHurt: (f, cause) => { if (cause !== 'choke' && !this.loud) this.shot(f); }, onDown: (f, cause) => this.down(f, cause) });
    Object.assign(a, { floorY: true, def: d, route: d.pts, ri: 0, wait: q.wait, sus: 0, mood: d.pts.length > 1 ? 'walk' : 'stand', eyeR: d.r || EYE.r, baseA: p.a, mt: 0, cone: this.fan(CONE[0]), known: false, brain: (f, dt, h) => this.brain(f, dt, h), keys: true, boss: !!d.boss, cop: d.cop });
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: mark('?'), transparent: true, depthWrite: false, depthTest: false, toneMapped: false })); sp.scale.setScalar(0.62); sp.renderOrder = 20; sp.visible = false; this.grp.add(sp); a.sign = sp;
    p.acts = ['look', 'relax', 'fold', 'relax']; p.dirty = true; this.list.push(a); return a;
  }
  addCam(c) {
    const m = new THREE.Group(), g = this.g, body = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 0.36), new THREE.MeshLambertMaterial({ color: 0xe8ecf0 })), lens = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.08, 12).rotateX(PI / 2), new THREE.MeshLambertMaterial({ color: 0x1a1a22 })), led = new THREE.Mesh(new THREE.SphereGeometry(0.028, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff3040, toneMapped: false })); lens.position.z = 0.21; led.position.set(0.05, 0.09, 0.12); m.add(body, lens, led); m.position.set(c.x, FLOOR + 2.75, c.z); m.rotation.order = 'YXZ'; m.rotation.x = 0.42; this.grp.add(m); void g;
    this.cams.push({ ...c, m, led, fan: this.fan(CONE[3]), sus: 0, ph: this.R() * 6, dead: false });
  }
  alive() { return this.list.filter(a => a.st !== 'down'); }
  // ---------- видимость ----------
  // насколько видно героя из (x, z): 0 — нет; рядом больше
  seen(x, z, a, half, r, h) {
    const dx = h.x - x, dz = h.z - z, d = Math.hypot(dx, dz); let R = r * (h.duck > 0.2 ? EYE.duck : 1) * (this.in.dark > 0.5 ? EYE.dark : 1); if (d > R) return 0;
    const da = Math.abs(wrap(Math.atan2(dx, dz) - a)), H = d < EYE.near ? 1.35 : half; if (da > H) return 0; if (!this.in.sees(x, z, h.x, h.z, h.duck)) return 0;
    const k = clamp((d - 2.5) / (R - 2.5), 0, 1); return EYE.fill[0] + (EYE.fill[1] - EYE.fill[0]) * k;
  }
  // в чужой одежде: что в герое подозрительно (0 — ничего); why — почему
  odd(h, d) {
    if (!this.outfit) return 1; const r = this.in.roomAt(h.x, h.z); this.why = '';
    if (h.armed && h.aimHold > 0) { this.why = 'gun'; return 2; } if (h.take) { this.why = 'gun'; return 2; } if (r && r.staff && !(this.pass && this.pass[r.id])) { this.why = 'staff'; return 0.55; } if (h.crouch) { this.why = 'odd'; return 0.4; } if (h.speed > 3.6 && d < 8) { this.why = 'run'; return 0.4; } if (h.armed && d < 5) { this.why = 'gun'; return 0.8; } if (this.busyK && d < 7) { this.why = 'odd'; return 0.35; } return 0;
  }
  talk(id, p, gap = 3.2) { if (this.sayT > 0) return; this.sayT = gap; this.say(id, p); }
  // ---------- ум спокойного охранника ----------
  brain(a, dt, h) {
    const p = a.p, F = this.g.foes; a.mt += dt; let R = this.away && a.awayP ? [a.awayP] : a.route;
    // видит ли героя
    const d = Math.hypot(h.x - p.x, h.z - p.z), v = h.down || h.hidden ? 0 : this.seen(p.x, p.z, p.a, EYE.half, a.eyeR, h), o = v ? this.odd(h, d) : 0;
    if (v && o) { a.sus = Math.min(1.02, a.sus + v * o * dt); a.lx = h.x; a.lz = h.z; a.seenT = 0; this.seenAny = 0.3; } else { a.seenT += dt; if (a.seenT > 0.7) a.sus = Math.max(a.mood === 'look' || a.mood === 'go' ? 0.18 : 0, a.sus - EYE.fade * dt); }
    if (!this.outfit && h.foot && h.speed > 3.4 && d < EYE.hear && !a.def.deaf) this.hear(a, h.x, h.z, 0.9 * dt); // бег за спиной слышно
    // чужая вещь в глазах: лежащий свой
    if (this.frame % 7 === a.id % 7) for (const b of this.list) if (b.st === 'down' && !b.found && b.p.vis && Math.hypot(b.p.x - p.x, b.p.z - p.z) < EYE.body && Math.abs(wrap(Math.atan2(b.p.x - p.x, b.p.z - p.z) - p.a)) < 0.8 && this.in.sees(p.x, p.z, b.p.x, b.p.z)) { b.found = true; a.lx = b.p.x; a.lz = b.p.z; a.sus = 1; }
    if (a.sus >= 1) { this.spot(a); return; }
    if (a.sus > EYE.q && a.mood !== 'look' && a.mood !== 'go' && a.mood !== 'warn') {
      a.back = { x: p.x, z: p.z }; a.mt = 0;
      if (this.outfit && this.why) { a.mood = 'warn'; this.talk(this.why === 'run' ? 'gd_run' : a.id & 1 ? 'gd_no' : 'gd_no2', p); } else { a.mood = 'look'; this.talk(a.id & 1 ? 'gd_who' : 'gd_what', p); }
    }
    p.act = p.act === 'aim' || p.act === 'punch' ? null : p.act; p.gun = 0; p.wpn = null;
    if (a.mood === 'warn') { p.moving = false; this.face(a, a.lx, a.lz, dt); if (a.sus < 0.12 || a.mt > 5) this.calm(a); return; }
    if (a.mood === 'look') { p.moving = false; this.face(a, a.lx, a.lz, dt); if (a.mt > 1.5) { a.mood = 'go'; a.mt = 0; a.goT = 0; } return; }
    if (a.mood === 'go') { a.goT += dt; const D = Math.hypot(a.lx - p.x, a.lz - p.z); if (D > 1.1 && a.goT < 9 && !a.def.still) F.go(a, a.lx, a.lz, EYE.search, dt); else { p.moving = false; a.mood = 'search'; a.mt = 0; a.sa = p.a; } return; }
    if (a.mood === 'search') { p.moving = false; p.a = turn(p.a, a.sa + Math.sin(a.mt * 1.5) * 1.5, dt * 3); if (a.mt > 3.6) { this.talk(a.id & 1 ? 'gd_nah' : 'gd_rat', p); this.calm(a); } return; }
    // путь: дошёл — постоял, посмотрел, пошёл дальше
    const q = R[a.ri % R.length], D = Math.hypot(q.x - p.x, q.z - p.z);
    if (D > 0.45) { F.go(a, q.x, q.z, this.away ? 2.6 : EYE.patrol, dt); a.wt = 0; return; }
    p.moving = false; a.wt = (a.wt || 0) + dt; const fa = q.a !== undefined ? q.a : R.length === 1 ? a.baseA : null; if (fa !== null) { const sway = a.def.still ? 0 : Math.sin((this.in.t + a.id * 1.7) * 0.55) * (R.length === 1 ? 0.75 : 0.45); p.a = turn(p.a, fa + sway, dt * 2.6); }
    if (R.length > 1 && a.wt > (q.wait || 0.05)) { a.ri = (a.ri + 1) % R.length; a.wt = 0; }
  }
  face(a, x, z, dt) { a.p.a = turn(a.p.a, Math.atan2(x - a.p.x, z - a.p.z), dt * 6); }
  calm(a) { a.mood = a.route.length > 1 ? 'walk' : 'stand'; a.sus = 0; a.mt = 0; a.wt = 0; let b = 0, bd = 1e9; a.route.forEach((q, i) => { const d = Math.hypot(q.x - a.p.x, q.z - a.p.z); if (d < bd) { bd = d; b = i; } }); a.ri = b; }
  // «!»: крикнул и через shout секунд поднимет тревогу; снять его ещё можно
  spot(a) {
    if (a.hostile || a.st === 'down') return; this.stats.seen++; a.hostile = true; a.st = 'attack'; a.sus = 1; a.cool = 0.9; a.lx = this.g.hero.x; a.lz = this.g.hero.z; this.sayT = 0; this.talk(a.id & 1 ? 'gd_alarm' : 'gd_alarm2', a.p); this.g.sound.play('offer', 0.8);
    if (!this.pending) this.pending = { a, t: EYE.shout };
  }
  shot(a) { if (a.st === 'down') return; a.sus = 1; this.spot(a); }
  down(a, cause) {
    const g = this.g; g.S.stats.kills++; if (a.cone) a.cone.visible = false; a.sign.visible = false; if (this.pending && this.pending.a === a) this.pending = null;
    if (this.onDown) this.onDown(a, cause); if (cause !== 'choke') { g.pickups.add('pistol', a.p.x, a.p.z, { val: 12, life: 60 }); if (!this.loud) this.noise(a.p.x, a.p.z, 5); }
  }
  hear(a, x, z, k) { if (a.st === 'down' || a.hostile) return; a.sus = Math.min(0.85, a.sus + k); a.lx = x; a.lz = z; a.seenT = 0; this.stats.heard++; }
  // шум: слышат все в радиусе; громкий (выстрел) — сразу тревога
  noise(x, z, r, loud = false) { if (!this.on || this.loud) return; for (const a of this.list) { if (a.st === 'down') continue; const d = Math.hypot(a.p.x - x, a.p.z - z); if (d < r) { if (loud) { a.lx = x; a.lz = z; this.spot(a); } else this.hear(a, x, z, 0.62); } } }
  alarm(why) { if (this.loud || !this.on) return; this.loud = true; this.pending = null; this.stats.alarms++; for (const a of this.list) if (a.st !== 'down') { a.hostile = true; a.sus = 1; a.lx = this.g.hero.x; a.lz = this.g.hero.z; } for (const c of this.cams) c.fan.visible = false; this.onAlarm(why); }
  // камеры спят sec секунд (Infinity — навсегда)
  sleep(sec) { this.camsT = Math.max(this.camsT, sec); if (sec === Infinity) this.camsOff = true; }
  get awake() { return !this.camsOff && !(this.camsT > 0); }
  // ---------- каждый кадр ----------
  update(dt, h) {
    if (!this.on) return; this.frame++; this.sayT -= dt; this.seenAny = Math.max(0, this.seenAny - dt); let mx = 0, near = null, nd = 1e9;
    if (this.camsT > 0 && this.camsT !== Infinity) { this.camsT -= dt; if (this.camsT <= 0 && !this.camsOff && this.cams.length && !this.loud) this.say('s_wake', null); }
    if (this.pending) { const q = this.pending; if (q.a.st === 'down' || q.a.held) this.pending = null; else if ((q.t -= dt) <= 0) this.alarm('guard'); }
    const full = this.in.cur && this.in.cur.full;
    for (const a of this.list) {
      const p = a.p, live = a.st !== 'down', C = a.cone, show = live && !this.loud && !a.hostile && !a.held && p.vis; C.visible = show;
      if (show) { if ((this.frame + a.id) % 3 === 0 || !a.drawn) { a.drawn = true; const R = a.eyeR * (h.duck > 0.2 ? EYE.duck : 1) * (this.in.dark > 0.5 ? EYE.dark : 1); this.shape(C, p.x, p.z, p.a, EYE.half, R); } C.material.color.setHex(a.sus > EYE.q ? CONE[1] : CONE[0]); C.material.opacity = (full ? 0.24 : 0.44) + a.sus * 0.2; if (a.sus > mx) mx = a.sus; const d = Math.hypot(p.x - h.x, p.z - h.z); if (d < nd) { nd = d; near = a; } }
      const sgn = live && !this.loud && !a.held && (a.sus > 0.12 || a.hostile); a.sign.visible = sgn; if (sgn) { const al = a.hostile || a.sus >= 1; if (a.signK !== al) { a.signK = al; a.sign.material.map = mark(al ? '!' : '?'); a.sign.material.needsUpdate = true; } a.sign.position.set(p.x, p.y + 2.2 + (al ? 0.08 * Math.abs(Math.sin(this.in.t * 9)) : 0), p.z); a.sign.material.color.setHex(al ? 0xff4050 : a.sus > EYE.q ? 0xffc030 : 0xffffff); a.sign.scale.setScalar(0.4 + 0.34 * a.sus); }
    }
    if (!this.loud) for (const c of this.cams) {
      const on = this.awake; c.fan.visible = on; c.led.material.color.setHex(on ? 0xff3040 : 0x30e070); const a = c.a + Math.sin(this.in.t * 0.55 + c.ph) * c.sweep; c.m.rotation.y = a; if (!on) { c.sus = 0; continue; }
      const v = h.down ? 0 : this.seen(c.x, c.z, a, 0.44, c.r, h), o = v ? this.odd(h, 9) : 0; if (v && o) { c.sus += v * o * EYE.cam * dt; this.seenAny = 0.3; } else c.sus = Math.max(0, c.sus - 0.5 * dt); if (c.sus > mx) mx = Math.min(1, c.sus);
      if (this.frame % 3 === 0) this.shape(c.fan, c.x + Math.sin(a) * 0.3, c.z + Math.cos(a) * 0.3, a, 0.44, c.r * (h.duck > 0.2 ? EYE.duck : 1)); c.fan.material.color.setHex(c.sus > EYE.q ? CONE[2] : CONE[3]); if (c.sus >= 1) { this.alarm('cam'); break; }
    }
    this.max = this.loud ? 0 : mx; this.near = near; this.nearD = nd;
    if (!this.loud && !this.outfit && h.foot && !h.down) { const L = this.in.laserHit(h.x, h.z, h.duck); if (L) this.alarm('laser'); }
  }
  // уйти с постов (проверка тревоги): все — к точке (x, z)
  goAway(x, z) { this.away = true; let i = 0; for (const a of this.list) if (a.st !== 'down') { a.awayP = { x: x + (i % 3) * 1.1, z: z + Math.floor(i / 3) * 1.0, wait: 1e9 }; i++; a.mood = 'walk'; a.sus = 0; a.ri = 0; a.def = { ...a.def, still: false }; } }
}
void SP;
