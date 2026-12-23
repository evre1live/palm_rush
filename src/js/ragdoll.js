// Тело падает по физике (этап 25): пятнадцать точек — таз, грудь, голова, плечи, локти, кисти, бёдра, колени, стопы — связаны
// отрезками неизменной длины. Точки летят по инерции (верле), падают, трутся о землю и не проходят сквозь стены; поза куклы
// собирается по ним обратно в повороты суставов. Готовое падение (клип fall) остаётся тем, кто далеко или встанет.
import * as THREE from 'three';
import { KI } from './body.js';
import { floorY, pushOut, WATER_Y, surface } from './map.js';

export const RAG = { max: 9, far: 48, g: 13, h: 1 / 60, it: 7, sleep: 0.045, still: 0.45, life: 5, rub: 0.42 };
const PEL = 0, CHE = 1, HEA = 2, SL = 3, EL = 4, HL = 5, SR = 6, ER = 7, HR = 8, BL = 9, KL = 10, FL = 11, BR = 12, KR = 13, FR = 14, N = 15;
const JOINT = [KI.hips, KI.spine2, KI.head, KI.aL, KI.eL, KI.hL, KI.aR, KI.eR, KI.hR, KI.lL, KI.kL, KI.fL, KI.lR, KI.kR, KI.fR];
const RAD = [0.15, 0.17, 0.13, 0.13, 0.055, 0.05, 0.13, 0.055, 0.05, 0.13, 0.07, 0.06, 0.13, 0.07, 0.06];
// жёсткие отрезки: туловище, шея, руки, ноги; мягкие — накрест через поясницу (спина гнётся и немного крутится)
const HARD = [[PEL, CHE], [CHE, SL], [CHE, SR], [SL, SR], [PEL, BL], [PEL, BR], [BL, BR], [CHE, HEA], [SL, HEA], [SR, HEA], [SL, EL], [EL, HL], [SR, ER], [ER, HR], [BL, KL], [KL, FL], [BR, KR], [KR, FR], [CHE, BL], [CHE, BR], [PEL, SL], [PEL, SR]];
const SOFT = [[SL, BL], [SR, BR], [SL, BR], [SR, BL]];
// не ближе доли полной длины: колено и локоть не складываются насквозь, колени и стопы не слипаются
const FAR = [[SL, HL, 0.4], [SR, HR, 0.4], [BL, FL, 0.45], [BR, FR, 0.45]];
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _d = new THREE.Vector3(), _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3(), _m = new THREE.Matrix4();
const _qp = new THREE.Quaternion(), _qc = new THREE.Quaternion(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _qh = new THREE.Quaternion(), _r = new Float32Array(3), _pq = { x: 0, z: 0 };

export class Ragdoll {
  // T — вид человека, у которого только что посчитана поза (T.wp, T.wq); mat — место человека в мире; sc — его рост; V — толчок м/с
  constructor(p, T, mat, sc, V, head = false) {
    this.p = p; this.T = T; this.sc = sc; this.t = 0; this.calm = 0; this.acc = 0; this.done = false; this.hits = 0;
    const X = this.X = new Float32Array(N * 3), O = this.O = new Float32Array(N * 3), wp = T.wp, h = RAG.h;
    for (let i = 0; i < N; i++) { const b = T.kb[JOINT[i]] * 3; _a.set(wp[b], wp[b + 1], wp[b + 2]);
      if (i === HEA) { const o = T.kb[KI.head] * 4; _q.set(T.wq[o], T.wq[o + 1], T.wq[o + 2], T.wq[o + 3]); const R = T.rq, ob = T.kb[KI.head] * 4; _q2.set(-R[ob], -R[ob + 1], -R[ob + 2], R[ob + 3]); _q.multiply(_q2); _b.set(0, 0.075, 0.01).applyQuaternion(_q); _a.add(_b); }
      _a.applyMatrix4(mat); X[i * 3] = _a.x; X[i * 3 + 1] = _a.y; X[i * 3 + 2] = _a.z; }
    this.base = X[1] - 0.9; const m = p.mo || { vx: 0, vz: 0 }, gx = V[0], gy = V[1], gz = V[2];
    for (let i = 0; i < N; i++) { const k = i === HEA ? (head ? 1.7 : 1.15) : i === CHE || i === SL || i === SR ? 1 : i === PEL || i === BL || i === BR ? 0.62 : i === EL || i === ER || i === HL || i === HR ? 0.8 : 0.28, w = ((i * 7919 + (p.idx || 0) * 31) % 13 - 6) * 0.035;
      const vx = m.vx * 0.9 + gx * k + w, vy = gy * k, vz = m.vz * 0.9 + gz * k - w; O[i * 3] = X[i * 3] - vx * h; O[i * 3 + 1] = X[i * 3 + 1] - vy * h; O[i * 3 + 2] = X[i * 3 + 2] - vz * h; }
    const len = (a, b) => Math.hypot(X[a * 3] - X[b * 3], X[a * 3 + 1] - X[b * 3 + 1], X[a * 3 + 2] - X[b * 3 + 2]);
    // длины — по стойке куклы, а не по мигу смерти: там одно и то же, но у накрест — естественная поясница
    this.hard = HARD.map(([a, b]) => [a, b, len(a, b)]); this.soft = SOFT.map(([a, b]) => [a, b, len(a, b)]);
    this.min = FAR.map(([a, b, k]) => { const e = b - 1; return [a, b, (len(a, e) + len(e, b)) * k]; }); this.min.push([KL, KR, 0.13 * sc], [FL, FR, 0.12 * sc], [HL, PEL, 0.17 * sc], [HR, PEL, 0.17 * sc], [HL, HEA, 0.14 * sc], [HR, HEA, 0.14 * sc]);
    // пол снимается раз в десятую секунды под каждой точкой
    this.G = new Float32Array(N); this.gt = 0; this.ground();
  }
  ground() { const X = this.X; for (let i = 0; i < N; i++) { const x = X[i * 3], z = X[i * 3 + 2]; this.G[i] = surface(x, z) === 'water' ? Math.max(floorY(x, z), WATER_Y - 0.22) : floorY(x, z); } }
  // толкнуть ещё раз (взрыв, машина): скорость м/с
  push(vx, vy, vz) { const { O } = this, h = RAG.h; for (let i = 0; i < N; i++) { const k = i === FL || i === FR || i === KL || i === KR ? 0.7 : 1; O[i * 3] -= vx * k * h; O[i * 3 + 1] -= vy * k * h; O[i * 3 + 2] -= vz * k * h; } this.done = false; this.calm = 0; this.t = Math.min(this.t, 1); }
  // где тело: таз
  get x() { return this.X[0]; } get z() { return this.X[2]; }
  step(dt) {
    if (this.done) return; this.t += dt; this.acc = Math.min(0.1, this.acc + dt);
    while (this.acc >= RAG.h) { this.acc -= RAG.h; this.sub(); if (this.done) break; }
    const p = this.p; p.x = this.X[0]; p.z = this.X[2];
  }
  sub() {
    const { X, O, G } = this, h = RAG.h, g = RAG.g * h * h; let mv = 0;
    if ((this.gt += h) > 0.1) { this.gt = 0; this.ground(); }
    for (let i = 0; i < N; i++) { const o = i * 3, dmp = 0.992; for (let a = 0; a < 3; a++) { const v = (X[o + a] - O[o + a]) * dmp; O[o + a] = X[o + a]; X[o + a] += v - (a === 1 ? g : 0); } }
    const link = (a, b, L, k, only = 0) => { const p = a * 3, q = b * 3, dx = X[q] - X[p], dy = X[q + 1] - X[p + 1], dz = X[q + 2] - X[p + 2], d = Math.hypot(dx, dy, dz) || 1e-5; if (only && d >= L) return; const s = (d - L) / d * 0.5 * k; X[p] += dx * s; X[p + 1] += dy * s; X[p + 2] += dz * s; X[q] -= dx * s; X[q + 1] -= dy * s; X[q + 2] -= dz * s; };
    for (let it = 0; it < RAG.it; it++) {
      for (const [a, b, L] of this.hard) link(a, b, L, 1); for (const [a, b, L] of this.soft) link(a, b, L, 0.18); for (const [a, b, L] of this.min) link(a, b, L, 0.8, 1);
      if (!(it & 1)) this.knees();
      for (let i = 0; i < N; i++) { const o = i * 3, y = G[i] + RAD[i] * this.sc / 1.8; if (X[o + 1] < y) { if (it === 0) { const vy = O[o + 1] - X[o + 1]; if (vy > 0.03 && (i === PEL || i === CHE || i === HEA)) this.hits = Math.max(this.hits, vy / h); } X[o + 1] = y; O[o] += (X[o] - O[o]) * RAG.rub; O[o + 2] += (X[o + 2] - O[o + 2]) * RAG.rub; O[o + 1] = y + (O[o + 1] - y) * 0.15; } }
    }
    // стены и машины держат таз, грудь и голову
    for (const i of [PEL, CHE, HEA]) { const o = i * 3; _pq.x = X[o]; _pq.z = X[o + 2]; if (pushOut(_pq, 0.13, false)) { X[o] = _pq.x; X[o + 2] = _pq.z; } }
    for (let i = 0; i < N; i++) { const o = i * 3; mv = Math.max(mv, Math.abs(X[o] - O[o]) + Math.abs(X[o + 1] - O[o + 1]) + Math.abs(X[o + 2] - O[o + 2])); }
    this.calm = mv < RAG.sleep * h * 8 ? this.calm + h : 0; if (this.calm > RAG.still || this.t > RAG.life) this.done = true;
  }
  // колени гнутся только вперёд, локти — только назад: средний сустав уходит на свою сторону линии «бедро — стопа»
  knees() {
    const X = this.X, v = (i, out) => out.set(X[i * 3], X[i * 3 + 1], X[i * 3 + 2]);
    v(BL, _a); v(BR, _b); _x.subVectors(_a, _b); v(PEL, _a); v(CHE, _b); _y.subVectors(_b, _a); _z.crossVectors(_x, _y).normalize(); // вперёд у таза
    for (const [A, B, C, sg] of [[BL, KL, FL, 1], [BR, KR, FR, 1], [SL, EL, HL, -1], [SR, ER, HR, -1]]) {
      v(A, _a); v(B, _b); v(C, _c); _d.addVectors(_a, _c).multiplyScalar(0.5); _d.sub(_b).negate(); const s = _d.dot(_z) * sg; if (s < 0.012) { const k = (0.012 - s) * 0.35 * sg, o = B * 3; X[o] += _z.x * k; X[o + 1] += _z.y * k; X[o + 2] += _z.z * k; }
    }
  }
  // точки → поза куклы (повороты суставов в осях мира) и место таза
  pose(q, hip, mat) {
    const { X, T, sc } = this, v = (i, out) => out.set(X[i * 3], X[i * 3 + 1], X[i * 3 + 2]), set = (j, k) => { const o = j * 4; q[o] = k.x; q[o + 1] = k.y; q[o + 2] = k.z; q[o + 3] = k.w; };
    const frame = (L, R, lo, hi, out, rl, rr) => { v(L, _a); v(R, _b); _x.subVectors(_a, _b); v(hi, _a); v(lo, _b); _y.subVectors(_a, _b).normalize(); _x.addScaledVector(_y, -_x.dot(_y)).normalize(); _z.crossVectors(_x, _y); out.setFromRotationMatrix(_m.makeBasis(_x, _y, _z)); void rl; void rr; };
    frame(BL, BR, PEL, CHE, _qp); frame(SL, SR, PEL, CHE, _qc);
    set(KI.hips, _qp); set(KI.spine, _q.slerpQuaternions(_qp, _qc, 0.3)); set(KI.spine1, _q.slerpQuaternions(_qp, _qc, 0.65)); set(KI.spine2, _qc); set(KI.shL, _qc); set(KI.shR, _qc);
    // голова: от груди — кратчайшим поворотом к точке головы
    v(HEA, _a); v(SL, _b); v(SR, _c); _b.add(_c).multiplyScalar(0.5); _a.sub(_b).normalize(); _d.set(0, 1, 0).applyQuaternion(_qc); _qh.setFromUnitVectors(_d, _a).multiply(_qc); set(KI.neck, _q.slerpQuaternions(_qc, _qh, 0.55)); set(KI.head, _qh);
    const bone = (A, B, ki, nk, par, out) => { T.rest(ki, nk, _r); _d.set(_r[0], _r[1], _r[2]).normalize().applyQuaternion(par); v(A, _a); v(B, _b); _c.subVectors(_b, _a).normalize(); out.setFromUnitVectors(_d, _c).multiply(par); set(ki, out); };
    for (const [A, B, C, ka, kb, kc, par, foot] of [[SL, EL, HL, KI.aL, KI.eL, KI.hL, _qc, 0], [SR, ER, HR, KI.aR, KI.eR, KI.hR, _qc, 0], [BL, KL, FL, KI.lL, KI.kL, KI.fL, _qp, 1], [BR, KR, FR, KI.lR, KI.kR, KI.fR, _qp, 1]]) {
      bone(A, B, ka, kb, par, _q2); bone(B, C, kb, kc, _q2, _q); if (foot) { _q2.setFromAxisAngle(_x.set(1, 0, 0), 0.45); _q.multiply(_q2); } set(kc, _q);
    }
    hip[0] = hip[1] = hip[2] = 0; const h3 = T.hips * 3; _a.set(X[0] - T.rp[h3] * sc, X[1] - T.rp[h3 + 1] * sc - (this.p.sink || 0), X[2] - T.rp[h3 + 2] * sc); mat.makeScale(sc, sc, sc).setPosition(_a);
  }
}
