// Механика тела (этап 24): всё, что делается поверх готовых движений.
//
// Клипы Tripo знают только ровный пол и ровный ход. Здесь тело получает вес: наклон при разгоне, торможении и повороте, стопы на
// бордюре и на песке, присед при приземлении, взгляд головой, оружие двумя руками, согнутые пальцы, моргание и речь.
// Поза — повороты двадцати суставов куклы в осях человека (вперёд — +Z, влево — +X, вверх — +Y), как в folk.js.
import * as THREE from 'three';
import { KEYS, CURL } from './folk.js';
import { floorY } from './map.js';

export const KI = Object.fromEntries(KEYS.map((k, i) => [k, i]));
export const ARM_R = [KI.aR, KI.eR, KI.hR], ARM_L = [KI.aL, KI.eL, KI.hL], ARMS = [...ARM_R, ...ARM_L];
// поворот верха тела вокруг вертикали (этап 14): суставы куклы — в осях человека, поэтому достаточно повернуть каждый (спина — частями)
const TWIST = [[KI.spine, 0.35], [KI.spine1, 0.7], ...[KI.spine2, KI.neck, KI.head, KI.shL, ...ARM_L, KI.shR, ...ARM_R].map(j => [j, 1])];
export function twistUpper(q, th) { for (const [j, w] of TWIST) { const a = th * w / 2, s = Math.sin(a), c = Math.cos(a), o = j * 4, x = q[o], y = q[o + 1], z = q[o + 2], ww = q[o + 3]; q[o] = c * x + s * z; q[o + 1] = c * y + s * ww; q[o + 2] = c * z - s * x; q[o + 3] = c * ww - s * y; } }

// наклон верха тела вперёд (за рулём гидроцикла): поворот вокруг оси «вправо», спина гнётся частями, голова — меньше (смотрит вперёд)
const LEAN = [[KI.spine, 0.3], [KI.spine1, 0.65], [KI.spine2, 1], [KI.neck, 0.7], [KI.head, 0.25], [KI.shL, 1], ...ARM_L.map(j => [j, 1]), [KI.shR, 1], ...ARM_R.map(j => [j, 1])];
export function leanUpper(q, th) { for (const [j, w] of LEAN) { const a = th * w / 2, s = Math.sin(a), c = Math.cos(a), o = j * 4, x = q[o], y = q[o + 1], z = q[o + 2], ww = q[o + 3]; q[o] = c * x + s * ww; q[o + 1] = c * y - s * z; q[o + 2] = c * z + s * y; q[o + 3] = c * ww - s * x; } }
// ---------- руки и ноги в цель (0.24.0): руки на рукоятках гидроцикла и штурвале, ноги — по обе стороны сиденья ----------
const _ia = new THREE.Vector3(), _ib = new THREE.Vector3(), _ic = new THREE.Vector3(), _id = new THREE.Vector3(), _ie = new THREE.Vector3(), _iu = new THREE.Vector3(), _if = new THREE.Vector3(), _it = new THREE.Vector3(), _ip = new THREE.Vector3();
const _iq = new THREE.Quaternion(), _iq2 = new THREE.Quaternion(), _rv = new Float32Array(3), _ipo = new THREE.Vector3();
// руки и ноги за рулём: [сустав, локоть или колено, кисть или стопа, номер точки (0 — правая), сторона (−1 — правая, по −x)]
export const RIDE_ARMS = [[KI.aR, KI.eR, KI.hR, 0, -1], [KI.aL, KI.eL, KI.hL, 1, 1]], RIDE_LEGS = [[KI.lR, KI.kR, KI.fR, 0, -1], [KI.lL, KI.kL, KI.fL, 1, 1]];
// две кости от сустава A к цели Tg (длины L1, L2); средний сустав (локоть, колено) уходит в сторону pole → направления костей в u, f
export function ik2(A, Tg, L1, L2, pole, u, f) {
  _ia.subVectors(Tg, A); let dd = _ia.length(); _ia.multiplyScalar(1 / (dd || 1));
  dd = Math.min(Math.max(dd, Math.abs(L1 - L2) + 1e-3), (L1 + L2) * 0.999);
  const a = (L1 * L1 - L2 * L2 + dd * dd) / (2 * dd), hh = Math.sqrt(Math.max(0, L1 * L1 - a * a));
  _ib.copy(pole).addScaledVector(_ia, -pole.dot(_ia)); if (_ib.lengthSq() < 1e-8) _ib.set(0, -1, 0); _ib.normalize();
  _ic.copy(A).addScaledVector(_ia, a).addScaledVector(_ib, hh);
  u.subVectors(_ic, A).normalize(); _id.copy(A).addScaledVector(_ia, dd); f.subVectors(_id, _ic).normalize();
}
// сустав ki — так, чтобы его кость (к суставу nk) смотрела вдоль dir: кратчайший поворот от стойки, потом поворот tw вокруг кости
export function aimJ(T, q, ki, nk, dir, tw = 0) {
  T.rest(ki, nk, _rv); _ie.set(_rv[0], _rv[1], _rv[2]).normalize(); _iq.setFromUnitVectors(_ie, dir);
  if (tw) _iq.premultiply(_iq2.setFromAxisAngle(dir, tw));
  const o = ki * 4; q[o] = _iq.x; q[o + 1] = _iq.y; q[o + 2] = _iq.z; q[o + 3] = _iq.w;
}
// рука или нога по цели (позу T.fk уже посчитал): A → B → C (плечо — локоть — кисть, бедро — колено — стопа); Tg и pole — в осях человека
export function limb(T, q, A, B, C, Tg, pole, tw = 0, flat = false) {
  const wp = T.wp, a = T.kb[A] * 3, b = T.kb[B] * 3, c = T.kb[C] * 3;
  _ip.set(wp[a], wp[a + 1], wp[a + 2]);
  const L1 = Math.hypot(wp[b] - wp[a], wp[b + 1] - wp[a + 1], wp[b + 2] - wp[a + 2]), L2 = Math.hypot(wp[c] - wp[b], wp[c + 1] - wp[b + 1], wp[c + 2] - wp[b + 2]);
  ik2(_ip, Tg, L1, L2, pole, _iu, _if); aimJ(T, q, A, B, _iu, tw * 0.45); aimJ(T, q, B, C, _if, tw); // поворот ладони делят плечо и предплечье — без перекрута у локтя
  const o = B * 4, oc = C * 4;
  if (flat) { q[oc] = 0; q[oc + 1] = 0; q[oc + 2] = 0; q[oc + 3] = 1; } // стопа — ровно, носком вперёд (как стоя)
  else { q[oc] = q[o]; q[oc + 1] = q[o + 1]; q[oc + 2] = q[o + 2]; q[oc + 3] = q[o + 3]; } // кисть — по предплечью
}

// ---------- вес: наклоны, скорость, повороты ----------
// tilt — рад наклона на 1 м/с² ускорения вперёд, side — то же вбок (в повороте тело ложится внутрь), hunch — насколько распрямить
// спину в беге (в клипе бегун согнут почти пополам), up — плавность подъёма на бордюр, near — ближе скольких метров ставятся стопы
export const MOVE = { tilt: 0.0165, tiltMax: 0.2, side: 0.0135, sideMax: 0.2, vk: 13, lk: 9, hunch: 0.3, up: 15, near: 22, stepTurn: 1.3, foot: 0.4, look: 1.05, lookK: 7 };
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
// один шаг времени: скорость, ускорение и поворот считаются по тому, куда человека поставила игра
export function bodyTick(p, dt) {
  const m = p.mo || (p.mo = { x: p.x, y: p.y, z: p.z, a: p.a, vx: 0, vz: 0, tilt: 0, side: 0, yaw: 0, fl: 0, fr: 0, look: 0, dip: 0, dv: 0, aim: 0, say: 0, dt: 0 });
  if (dt < 1e-5) return m;
  const dx = p.x - m.x, dz = p.z - m.z; m.dt += dt;
  if (dx * dx + dz * dz > (1.2 + 34 * dt) ** 2) { m.x = p.x; m.y = p.y; m.z = p.z; m.a = p.a; m.vx = m.vz = m.tilt = m.side = m.yaw = m.fl = m.fr = m.dip = m.dv = 0; return m; } // переставили, а не дошёл
  const vx = dx / dt, vz = dz / dt, k = 1 - Math.exp(-dt * MOVE.vk), ax = (vx - m.vx) * MOVE.vk, az = (vz - m.vz) * MOVE.vk, s = Math.sin(p.a), c = Math.cos(p.a), L = 1 - Math.exp(-dt * MOVE.lk);
  m.vx += (vx - m.vx) * k; m.vz += (vz - m.vz) * k; m.x = p.x; m.z = p.z;
  const on = p.moving && p.act !== 'swim' && !p.fall && !p.tilt;
  const tF = on || Math.abs(m.tilt) > 0.002 ? clamp((ax * s + az * c) * MOVE.tilt, -MOVE.tiltMax, MOVE.tiltMax) : 0, tS = on ? clamp(-(ax * c - az * s) * MOVE.side, -MOVE.sideMax, MOVE.sideMax) : 0;
  m.tilt += (tF - m.tilt) * L; m.side += (tS - m.side) * L;
  m.yaw += (wrap(p.a - m.a) / dt - m.yaw) * (1 - Math.exp(-dt * 10)); m.a = p.a;
  // высота: бордюр в 14 см — плавно, а прыжок, вода и полёт — как есть
  const dy = p.y - m.y; if (Math.abs(dy) > 0.3 || p.act === 'swim' || p.air) m.y = p.y; else m.y += dy * (1 - Math.exp(-dt * MOVE.up));
  // приземление: пружина приседа
  m.dv += (-m.dip * 190 - m.dv * 19) * dt; m.dip = clamp(m.dip + m.dv * dt, -0.03, 0.36);
  return m;
}
// удар о землю: v — скорость падения, м/с
export function landed(p, v) { const m = p.mo; if (m) m.dv = Math.min(7.5, 1.4 + v * 0.75); }
// взгляд: голова поворачивается к цели (yaw — в мире) в пределах MOVE.look; null — прямо
export function headTo(p, yaw, dt) {
  const m = p.mo; if (!m) return; let w = 0; if (yaw !== null && yaw !== undefined) { const r = wrap(yaw - p.a - (p.twist || 0)); w = Math.abs(r) > 2.1 ? 0 : clamp(r, -MOVE.look, MOVE.look); }
  m.look += (w - m.look) * (1 - Math.exp(-dt * MOVE.lookK));
}
const yawJ = (q, j, th) => { const a = th / 2, s = Math.sin(a), c = Math.cos(a), o = j * 4, x = q[o], y = q[o + 1], z = q[o + 2], w = q[o + 3]; q[o] = c * x + s * z; q[o + 1] = c * y + s * w; q[o + 2] = c * z - s * x; q[o + 3] = c * w - s * y; };
export function turnHead(q, th) { if (Math.abs(th) < 0.01) return; yawJ(q, KI.spine2, th * 0.12); yawJ(q, KI.neck, th * 0.45); yawJ(q, KI.head, th * 0.9); }

// ---------- стопы на земле ----------
const _tL = new THREE.Vector3(), _tR = new THREE.Vector3(), _po = new THREE.Vector3(0, 0, 1), _fq = new Float32Array(8);
const LEGS = [[KI.lL, KI.kL, KI.fL], [KI.lR, KI.kR, KI.fR]];
// down — на сколько метров присесть (таз ниже, стопы на месте); возвращает true, если поза изменилась
export function plantFeet(T, q, hip, p, sc, down = 0) {
  const m = p.mo, fL = T.kb[KI.fL] * 3, fR = T.kb[KI.fR] * 3, wp = T.wp, s = Math.sin(p.a), c = Math.cos(p.a), k = 1 - Math.exp(-Math.min(0.1, m.dt) * 20);
  T.fk(q, hip);
  const gy = (o) => { const x = wp[o] * sc, z = wp[o + 2] * sc, g = floorY(p.x + x * c + z * s, p.z - x * s + z * c) - m.y; return Math.abs(g) > MOVE.foot ? 0 : g; };
  m.fl += (gy(fL) - m.fl) * k; m.fr += (gy(fR) - m.fr) * k;
  if (Math.abs(m.fl) + Math.abs(m.fr) < 0.006 && down < 0.004) return false;
  _tL.set(wp[fL], wp[fL + 1] + m.fl / sc, wp[fL + 2]); _tR.set(wp[fR], wp[fR + 1] + m.fr / sc, wp[fR + 2]);
  const lo = Math.min(0, m.fl, m.fr) - down; hip[1] += lo / (sc * T.hipY); T.fk(q, hip);
  for (let i = 0; i < 2; i++) { const [A, B, C] = LEGS[i], o = C * 4; for (let j = 0; j < 4; j++) _fq[j] = q[o + j]; limb(T, q, A, B, C, i ? _tR : _tL, _po.set(i ? -0.12 : 0.12, 0, 1)); for (let j = 0; j < 4; j++) q[o + j] = _fq[j]; }
  return true;
}

// ---------- оружие в руках ----------
// Ствол у модели оружия смотрит по +Z, верх — по +Y, рукоять — в начале координат. Кисть куклы: пальцы — вниз (−Y), большой палец —
// вперёд (+Z), ладонь — к телу. Поэтому рамка оружия — это рамка правой кисти: пальцы — вдоль ствола, большой палец — вверх.
// carry — как несут, aim — как целятся: at — где рукоять от основания шеи, м (влево, вверх, вперёд), dir — куда ствол; pole — куда
// уходит локоть; left — где держит левая рука (в осях оружия), under — снизу под цевьё (иначе — поверх правой кисти)
export const HOLD = {
  pistol: { aim: { at: [-0.05, -0.09, 0.5] }, left: [0.035, -0.09, 0.0], len: 0.24, mag: [0.01, -0.2, -0.02], bolt: [0.03, 0.05, -0.02] },
  smg: { aim: { at: [-0.07, -0.12, 0.44] }, left: [0.0, -0.015, 0.13], len: 0.29, under: 0.85, mag: [0.01, -0.24, 0.0], bolt: [0.03, 0.05, 0.04] },
  shotgun: { long: true, aim: { at: [-0.13, -0.13, 0.33] }, carry: { at: [-0.2, -0.45, 0.2], dir: [0.66, 0.16, 0.7] }, left: [0, -0.04, 0.4], under: 1, len: 0.82, mag: [0, -0.07, 0.14], bolt: [0, -0.04, 0.3] },
  rifle: { long: true, aim: { at: [-0.13, -0.13, 0.33] }, carry: { at: [-0.2, -0.45, 0.2], dir: [0.66, 0.16, 0.7] }, left: [0, 0.01, 0.37], under: 1, len: 0.74, mag: [0, -0.13, 0.14], bolt: [0.03, 0.05, 0.06] },
  sniper: { long: true, aim: { at: [-0.13, -0.16, 0.33] }, carry: { at: [-0.2, -0.45, 0.2], dir: [0.66, 0.2, 0.7] }, left: [0, 0.0, 0.42], under: 1, len: 0.98, mag: [0, -0.12, 0.2], bolt: [0.04, 0.05, 0.06] }
};
const _o = new THREE.Vector3(), _d = new THREE.Vector3(), _u = new THREE.Vector3(), _w = new THREE.Vector3(), _n = new THREE.Vector3(), _pl = new THREE.Vector3(), _bx = new THREE.Vector3(), _by = new THREE.Vector3(), _bm = new THREE.Matrix4(), _bq = new THREE.Quaternion(), _cq = new THREE.Quaternion(), _a1 = new THREE.Vector3(), _yq = new THREE.Quaternion(), _Y = new THREE.Vector3(0, 1, 0);
// поворот кисти K: пальцы — вдоль f, большой палец — к t
export function handTo(q, K, f, t) { _by.copy(f).multiplyScalar(-1).normalize(); _bx.crossVectors(_by, t).normalize(); _n.crossVectors(_bx, _by); _bq.setFromRotationMatrix(_bm.makeBasis(_bx, _by, _n)); const o = K * 4; q[o] = _bq.x; q[o + 1] = _bq.y; q[o + 2] = _bq.z; q[o + 3] = _bq.w; }
export const GRIP = [0, -0.07, -0.015]; // середина рукояти в осях оружия
// руки держат оружие id; aim 0…1 — насколько оно поднято; tw — куда повёрнут верх тела; el — подъём ствола; kick 0…1 — отдача
// перезарядка (этап 25): rel — доля времени 0…1. Левая рука: к магазину, к поясу за новым, снова к магазину, к затвору и назад на цевьё;
// оружие тем временем опущено и чуть наклонено. MAGS — [доля, куда]: 0 — где держит, 1 — магазин, 2 — пояс, 3 — затвор
const MAGS = [[0, 0], [0.13, 1], [0.2, 1], [0.38, 2], [0.45, 2], [0.63, 1], [0.7, 1], [0.8, 3], [0.88, 3], [1, 0]];
const _belt = new THREE.Vector3(), _k0 = new THREE.Vector3(), _k1 = new THREE.Vector3();
export function holdWeapon(T, q, hip, id, aim, tw, el, sc, kick = 0, bob = 0, rel = null) {
  const H = HOLD[id]; if (!H) return false;
  let rk = 0; if (rel !== null && rel !== undefined) { rk = Math.min(1, rel / 0.1, (1 - rel) / 0.12); rk = rk * rk * (3 - 2 * rk); el = el * (1 - rk) - 0.12 * rk; }
  T.fk(q, hip); const wp = T.wp, nk = T.kb[KI.neck] * 3, A = H.aim; _yq.setFromAxisAngle(_Y, tw);
  _o.set(A.at[0], A.at[1], A.at[2] - kick * (H.long ? 0.05 : 0.07)); _d.set(0, Math.sin(el) + kick * (H.long ? 0.05 : 0.16), Math.cos(el)).normalize();
  if (H.carry && aim < 1) { // несёт наперевес: вместе с грудью
    const o = KI.spine2 * 4, C = H.carry, e = aim * aim * (3 - 2 * aim); _cq.set(q[o], q[o + 1], q[o + 2], q[o + 3]);
    _a1.set(C.at[0], C.at[1] + bob, C.at[2]); _o.applyQuaternion(_yq); _a1.applyQuaternion(_cq); _o.lerpVectors(_a1, _o, e);
    _a1.set(C.dir[0], C.dir[1], C.dir[2]).normalize().applyQuaternion(_cq); _d.applyQuaternion(_yq); _d.lerpVectors(_a1, _d, e).normalize();
  } else { _o.applyQuaternion(_yq); _d.applyQuaternion(_yq); }
  if (rk) { _a1.set(0.06, -0.13, -0.05).multiplyScalar(rk).applyQuaternion(_yq); _o.add(_a1); _a1.set(0.32, 0.2, 0).multiplyScalar(rk).applyQuaternion(_yq); _d.add(_a1).normalize(); }
  _o.multiplyScalar(1 / sc); _o.x += wp[nk]; _o.y += wp[nk + 1]; _o.z += wp[nk + 2];
  _u.set(0, 1, 0).addScaledVector(_d, -_d.y).normalize(); _a1.crossVectors(_u, _d); // _a1 — вбок (влево) у оружия
  const palm = (T.palmL || 0.045);
  // правая: ладонь на рукояти, пальцы вдоль ствола
  _w.copy(_o).addScaledVector(_u, GRIP[1] / sc).addScaledVector(_d, GRIP[2] / sc - palm); limb(T, q, KI.aR, KI.eR, KI.hR, _w, _pl.set(-0.75, -0.8, -0.1).applyQuaternion(_yq)); handTo(q, KI.hR, _d, _u);
  // левая: под цевьём ладонью вверх или поверх правой кисти
  const L = H.left, un = H.under || 0; _w.copy(_o).addScaledVector(_a1, L[0] / sc).addScaledVector(_u, L[1] / sc).addScaledVector(_d, L[2] / sc);
  const fd = _it2.copy(_a1).multiplyScalar(-(0.55 + 0.35 * un)).addScaledVector(_d, 0.83 - 0.45 * un).addScaledVector(_u, un * 0.25).normalize(), th = _ip2.copy(_u).multiplyScalar(1 - un).addScaledVector(_d, un * 0.9).addScaledVector(_a1, un * 0.35);
  if (rk) { // левая рука занята магазином
    const at = (k, out) => { if (k === 2) return out.copy(_belt); const P = k === 1 ? H.mag : k === 3 ? H.bolt : L; return out.copy(_o).addScaledVector(_a1, P[0] / sc).addScaledVector(_u, P[1] / sc).addScaledVector(_d, P[2] / sc); };
    _belt.set(0.2, -0.56, 0.09).applyQuaternion(_yq).multiplyScalar(1 / sc); _belt.x += wp[nk]; _belt.y += wp[nk + 1]; _belt.z += wp[nk + 2];
    let i = 0; while (i < MAGS.length - 2 && rel > MAGS[i + 1][0]) i++; const [t0, k0] = MAGS[i], [t1, k1] = MAGS[i + 1]; let u = Math.max(0, Math.min(1, (rel - t0) / (t1 - t0))); u = u * u * (3 - 2 * u); _w.lerpVectors(at(k0, _k0), at(k1, _k1), u);
  }
  _w.addScaledVector(fd, -palm); if (un > 0.5) _w.addScaledVector(_u, -0.03 / sc);
  limb(T, q, KI.aL, KI.eL, KI.hL, _w, _pl.set(0.6, -0.9, 0.05).applyQuaternion(_yq)); handTo(q, KI.hL, fd, th);
  return true;
}
const _it2 = new THREE.Vector3(), _ip2 = new THREE.Vector3();
// гитара уличного музыканта (этап 29): корпус у живота, гриф — влево и вверх; правая рука бьёт по струнам, левая ходит по ладам.
// → где корпус (от ног, без поворота человека, м), куда гриф и куда лицо гитары — по ним life.js ставит модель
export function holdGuitar(T, q, hip, sc, t, G) {
  T.fk(q, hip); const wp = T.wp, nk = T.kb[KI.neck] * 3, beat = t * 5.03, st = Math.sin(beat) * (0.75 + 0.25 * Math.sin(beat * 0.25)), fret = Math.floor(t * 0.42) % 4;
  _d.set(0.9, 0.42, 0.1).normalize(); _u.set(0.02, 0.1, 1).normalize(); _o.set(-0.06, -0.47, 0.25).multiplyScalar(1 / sc); _o.x += wp[nk]; _o.y += wp[nk + 1]; _o.z += wp[nk + 2];
  _w.copy(_o).addScaledVector(_d, -0.015 / sc); _w.y += (0.0 + st * 0.05) / sc; _w.x += (-0.03 - st * 0.015) / sc; _w.z += 0.085 / sc; limb(T, q, KI.aR, KI.eR, KI.hR, _w, _pl.set(-0.95, -0.35, -0.2)); _a1.set(0.75, -0.55 - st * 0.25, 0.1).normalize(); handTo(q, KI.hR, _a1, _u);
  _w.copy(_o).addScaledVector(_d, (0.5 - fret * 0.045) / sc); _w.z += 0.05 / sc; _w.y -= 0.035 / sc; limb(T, q, KI.aL, KI.eL, KI.hL, _w, _pl.set(0.75, -0.75, -0.1)); _a1.set(-0.1, 0.75, 0.65).normalize(); handTo(q, KI.hL, _a1, _d);
  G = G || { c: [0, 0, 0], d: [0, 0, 0], f: [0, 0, 0], s: 0.82 }; G.c[0] = _o.x * sc; G.c[1] = _o.y * sc; G.c[2] = _o.z * sc; G.d[0] = _d.x; G.d[1] = _d.y; G.d[2] = _d.z; G.f[0] = _u.x; G.f[1] = _u.y; G.f[2] = _u.z; return G;
}
// сколько согнуты пальцы: [левая, правая]
export function curlOf(p, run, out) {
  if (p.air) { out[0] = p.air.hand ? 0.12 : 0.5; out[1] = p.wpn ? CURL.grip : 0.5; return out; }
  const w = p.wpn, H = HOLD[w], fist = p.act === 'punch' || p.fists > 0; let l = CURL.relax + (CURL.run - CURL.relax) * run, r = l;
  if (w === 'bat') r = CURL.fist * 0.95; else if (H) { r = CURL.grip; if (H.long || (p.mo && p.mo.aim > 0.4)) l = CURL.fore; } else if (w) r = CURL.grip;
  if (fist) { l = CURL.fist; if (!w) r = CURL.fist; }
  if (p.act === 'hands') l = r = CURL.open; else if (p.act === 'cower') l = r = 0.45; else if (p.act === 'photo') l = CURL.grip; else if (p.act === 'swim') l = r = 0.12;
  out[0] = l; out[1] = r; return out;
}
