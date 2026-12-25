// Сцены с речью (этап 30): несколько человек, камера снимает по очереди — общий план, потом говорящий крупно, слегка наезжая.
// Реплики — heist.js (LINES): звучат по-английски, внизу — подпись на языке игры. Губы двигаются по громкости записи (этап 24).
// «Дальше» — следующая реплика, «Пропустить» — конец сцены. Мир в это время стоит, двигаются только люди сцены.
import { headTo } from './body.js';
import { mouthAt } from './face.js';
import { LINES, WHO, WHO_COL } from './heist.js';
import { LANG } from './lang.js';

export const lineText = (id) => { const L = LINES[id]; return L ? L[LANG === 'en' ? 2 : 1] : ''; };
const SHOT = { d: 1.75, side: 0.5, eye: 1.56, look: 1.46, fov: 33, dolly: 0.28, wideFov: 46 };
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export class Scene {
  constructor(game) { this.g = game; this.on = false; this.played = 0; }
  get face() { return this.on && !this.wide ? this.cast[this.who] || null : null; } // кого снимаем крупно
  // ids — реплики; cast — кто есть кто: { ines: человек, … }; o: { wide: { x, y, z, tx, ty, tz }, done, title }
  play(ids, cast, o = {}) {
    const g = this.g, h = g.hero; if (this.on) this.end(true); const L = ids.filter(id => LINES[id]); if (!L.length) { if (o.done) o.done(); return false; }
    this.on = true; this.ids = L; this.cast = cast; this.o = o; this.i = -1; this.played++; this.keep = new Map(); h.leaveCover(); h.vx = h.vz = 0; h.speed = 0; h.aimHold = 0; h.p.moving = false; h.p.act = null; h.p.gun = 0; h.p.wpn = null; h.p.twist = 0; h.crouch = false;
    for (const p of Object.values(cast)) if (p) { this.keep.set(p, { a: p.a, acts: p.acts }); p.moving = false; } g.ui.root.classList.add('cine'); g.ui.show('scene'); this.next(); return true;
  }
  next() {
    if (!this.on) return; const g = this.g; this.i++; if (this.i >= this.ids.length) { this.end(); return; } const id = this.ids[this.i], [who] = LINES[id], text = lineText(id); this.who = who; this.t = 0; this.heard = false;
    const v = g.sound.heistSay ? g.sound.heistSay(id, 1, 0, 0.12, true) : 0; this.dur = Math.max(1.6, v ? v + 0.55 : text.length / 15 + 1.1); this.textT = text.length / 15; g.ui.scene(WHO[who] || who, text, WHO_COL[who] || '#fff', `${this.i + 1} / ${this.ids.length}`);
    // говорящий смотрит на ближнего собеседника, остальные — на него
    const S = this.cast[who]; for (const [k, p] of Object.entries(this.cast)) { if (!p) continue; p.acts = k === who ? ['talk'] : ['relax', 'look']; if (p.an) p.an.left = 0; p.say = 0; } if (S) { let b = null, bd = 1e9; const pr = this.i ? this.cast[LINES[this.ids[this.i - 1]][0]] : null; for (const p of Object.values(this.cast)) { if (!p || p === S) continue; const d = Math.hypot(p.x - S.x, p.z - S.z) - (p === pr ? 50 : 0) - (p === g.hero.p ? 20 : 0); if (d < bd) { bd = d; b = p; } } this.to = b; if (b) S.wantA = Math.atan2(b.x - S.x, b.z - S.z); for (const p of Object.values(this.cast)) if (p && p !== S) { const a = Math.atan2(S.x - p.x, S.z - p.z), k = this.keep.get(p); p.wantA = Math.abs(wrap(a - k.a)) < 1.3 ? null : k.a + wrap(a - k.a) * 0.55; } }
    this.side = this.i % 2 ? -1 : 1; this.wide = !S || (this.o.wide && (this.i === 0 && this.ids.length > 1)); this.fit();
  }
  // где камера: перед говорящим, чуть сбоку; за спиной камеры стена — ближе
  fit() {
    const S = this.cast[this.who], g = this.g; if (this.wide || !S) return; const b = this.to, a = b ? Math.atan2(b.x - S.x, b.z - S.z) : S.a, best = { k: -1 };
    for (const s of [this.side, -this.side]) for (const off of [0.42, 0.75, 0.15]) { const q = a + s * off, dx = Math.sin(q), dz = Math.cos(q), k = g.camv.ray(S.x, S.z, S.x + dx * (SHOT.d + 0.3), S.z + dz * (SHOT.d + 0.3)); let hid = 0; for (const p of Object.values(this.cast)) { if (!p || p === S) continue; const px = p.x - S.x, pz = p.z - S.z, f = px * dx + pz * dz, l = Math.abs(px * dz - pz * dx); if (f > 0.2 && f < SHOT.d + 0.5 && l < 0.55) hid = 0.6; } if (k - hid > best.k + 0.01) { best.k = k - hid; best.d = k; best.q = q; best.s = s; } }
    this.cq = best.q; this.cd = Math.max(0.95, (SHOT.d + 0.3) * best.d - 0.3); this.cs = best.s;
  }
  tick(dt) {
    if (!this.on) return; const g = this.g; this.t += dt; const lv = g.sound.voiceLevel ? g.sound.voiceLevel() : -1; if (lv >= 0) this.heard = true; const S = this.cast[this.who];
    for (const [k, p] of Object.entries(this.cast)) { if (!p) continue; p.say = k === this.who ? (lv >= 0 ? lv * 0.85 : !this.heard && this.t < this.textT ? mouthAt(this.t, 2) * 0.66 : 0) : 0; const T = k === this.who ? this.to : S; if (T) headTo(p, Math.atan2(T.x - p.x, T.z - p.z), dt); if (p.wantA != null) p.a += wrap(p.wantA - p.a) * Math.min(1, dt * 5); p.dirty = true; }
    g.hero.a = g.hero.p.a; if (g.inside.cur) { g.inside.t += dt; g.inside.see(); } g.people.update(dt); if (this.t > this.dur && (lv < 0 || this.t > this.dur + 3)) this.next();
  }
  cam(out) {
    const S = this.cast[this.who], W = this.o.wide; if (this.wide || !S) { if (W) { const k = Math.min(1, this.t / 7) * 0.12; out.eye.set(W.x + (W.tx - W.x) * k, W.y, W.z + (W.tz - W.z) * k); out.target.set(W.tx, W.ty, W.tz); out.fov = SHOT.wideFov; return out; } }
    const p = S || this.g.hero.p, y = (p.y || 0), q = this.cq === undefined ? p.a : this.cq, d = Math.max(0.9, (this.cd || SHOT.d) - SHOT.dolly * Math.min(1, this.t / 5)), sx = Math.cos(q), sz = -Math.sin(q), hh = p.pose === 'sit' ? -0.42 : 0; const T = this.g.people.byCast && this.g.people.byCast[p.look.cast], ly = (T ? T.h * (p.look.h || 1) * (p.look.cast === 'girl' ? 0.71 : 0.77) : SHOT.look) + hh; out.eye.set(p.x + Math.sin(q) * d, y + ly + 0.1, p.z + Math.cos(q) * d); out.target.set(p.x + sx * 0.16 * (this.cs || 1), y + ly, p.z + sz * 0.16 * (this.cs || 1)); out.fov = SHOT.fov; return out;
  }
  end(quiet = false) {
    if (!this.on) return; this.on = false; const g = this.g, f = this.o.done; g.sound.hush(); for (const [p, k] of this.keep) { p.say = null; p.acts = k.acts; p.wantA = null; p.a = p === g.hero.p ? p.a : k.a; if (p.an) p.an.left = 0; p.dirty = true; } g.hero.a = g.hero.p.a; g.ui.root.classList.remove('cine'); if (g.camv) g.camv.snap = true; g.ui.show('play'); if (f && !quiet) f();
  }
  skip() { if (this.on) { this.i = this.ids.length; this.end(); } }
}
