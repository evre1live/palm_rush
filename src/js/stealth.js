// Тихий захват со спины (этап 25): подкрался сзади к тому, кто не ждёт, — «Дело» (E): Рико берёт его в захват, и тот оседает без шума.
// Годятся охранники залов, банды и полицейские, пока не заметили; кто стоит лицом и видит — услышит и обернётся.
import { rayHit, floorY } from './map.js';

export const TAKE = { r: 1.55, back: 0.25, T: 1.25, gap: 0.36, run: 3.2, near: 7, see: 13 }; // дистанция, насколько сзади (косинус), сколько длится, где стоит Рико; услышат бег; кто рядом увидит

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
// кого можно взять: ближайший подходящий или null
export function takeCand(g) {
  const h = g.hero; if (h.mode !== 'foot' || h.swim || h.down || h.fly || h.jmp || h.rise || h.dodge || h.take || h.speed > TAKE.run) return null;
  let best = null, bd = TAKE.r;
  const tryP = (p, ref, kind) => { const dx = h.x - p.x, dz = h.z - p.z, d = Math.hypot(dx, dz); if (d > bd || d < 0.2 || p.fall || p.inCar) return; if ((dx * Math.sin(p.a) + dz * Math.cos(p.a)) / d > -TAKE.back) return; // не сзади
    const fa = Math.abs(wrap(Math.atan2(-dx, -dz) - h.a)); if (fa > 1.2 || rayHit(h.x, h.z, p.x, p.z, true) < 1) return; bd = d; best = { kind, ref, p }; };
  for (const a of g.foes.list) if (a.st !== 'down' && !a.hostile && a.p.vis && !a.held) tryP(a.p, a, 'foe');
  for (const ag of g.police.cops) if (ag.st !== 'down' && !ag.los && !ag.held) tryP(ag.p, ag, 'cop');
  if (!g.police.stars) for (const w of g.peds.walkers) if (w.cop && w.st !== 'down' && w.st !== 'knock' && !w.held && Math.abs(w.p.x - h.x) < 2 && Math.abs(w.p.z - h.z) < 2) tryP(w.p, w, 'ped');
  return best;
}
export function takeStart(g, c) {
  const h = g.hero, p = c.p; h.leaveCover(); h.stopReload(); h.crouch = false; h.take = { ...c, t: 0, a: p.a, x: p.x, z: p.z }; c.ref.held = true; if (c.kind === 'ped') { c.ref.held0 = true; }
  h.vx = h.vz = 0; h.aimHold = 0; g.sound.play('takedown', 0.85); p.moving = false; p.act = null; p.gun = 0; return true;
}
// шаг захвата; true — герой занят
export function takeStep(g, dt) {
  const h = g.hero, K = h.take; if (!K) return false; const p = K.p, q = h.p, u = Math.min(1, (K.t += dt) / TAKE.T), s = Math.sin(K.a), c = Math.cos(K.a);
  if (h.down || K.ref.st === 'down') { K.ref.held = false; h.take = null; q.hold = null; p.choke = null; return false; }
  // Рико вплотную за спиной, оба чуть пятятся и оседают
  const back = u * 0.22, k = 1 - Math.exp(-dt * 12), gx = K.x - s * (TAKE.gap + back), gz = K.z - c * (TAKE.gap + back); h.x += (gx - h.x) * k; h.z += (gz - h.z) * k; h.a += wrap(K.a - h.a) * k;
  const sag = u > 0.55 ? (u - 0.55) / 0.45 : 0; p.x = K.x - s * back; p.z = K.z - c * back; p.a = K.a; p.moving = false; p.duck = sag * sag * 0.36; p.act = null; p.gun = 0; p.wpn = null; p.choke = Math.min(1, u / 0.18); p.dirty = true; p.y = p.foe && p.foe.floorY ? p.y : floorY(p.x, p.z);
  q.x = h.x; q.z = h.z; q.a = h.a; q.y = floorY(h.x, h.z); q.moving = false; q.act = null; q.gun = 0; q.wpn = null; q.twist = 0; q.duck = h.duck = sag * sag * 0.3; q.hold = Math.min(1, u / 0.18, (1 - u) / 0.1 + 0.25); h.speed = 0;
  if (u < 1) return true;
  // готово: тело оседает, шума нет; рядом свои увидели — тревога
  K.ref.held = false; h.take = null; q.hold = null; p.choke = null; p.duck = 0; g.S.stats.takes = (g.S.stats.takes || 0) + 1; g.quiet = true; const fx = h.x, fz = h.z;
  if (K.kind === 'foe') g.foes.hurt(K.ref, 999, fx, fz, 'choke'); else if (K.kind === 'cop') { if (g.police.hurt(K.ref, 999, fx, fz, false, 'choke')) g.S.stats.cops++; } else { g.peds.hurt(K.ref, 999, fx, fz, 'choke'); }
  g.quiet = false; let seen = null;
  for (const a of g.foes.list) if (a !== K.ref && a.st !== 'down' && !a.hostile && Math.hypot(a.p.x - fx, a.p.z - fz) < TAKE.near) { const d = Math.hypot(a.p.x - fx, a.p.z - fz) || 1, front = ((fx - a.p.x) * Math.sin(a.p.a) + (fz - a.p.z) * Math.cos(a.p.a)) / d; if (front > 0.2 && rayHit(a.p.x, a.p.z, fx, fz, true) >= 1) { seen = a; if (a.gang) g.gangs.provoke(a.gang, 'hurt', a); else a.hostile = true; } }
  const cop = g.police.cops.some(ag => ag.st !== 'down' && Math.hypot(ag.p.x - fx, ag.p.z - fz) < 30 && rayHit(ag.p.x, ag.p.z, fx, fz, true) >= 1); if (cop) g.police.crime(K.kind === 'foe' ? 'kill' : 'killcop', fx, fz, true); else if (K.kind !== 'foe') g.police.crime('kill', fx, fz);
  if (!seen && !cop) g.ui.toast('Тихо снят: никто не услышал', 1.8, 'good'); g.tip('take'); return false;
}
