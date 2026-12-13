// Повтор прыжка (этап 10.2; модуль из «Такси», этап 11.11): последние секунды езды пишутся всегда (30 раз в секунду: своя машина —
// как её рисует car.sync, машины потока рядом — где стоят); после прыжка с трамплина появляется «Повтор» (кнопка или V).
// Повтор: мир стоит, своя машина и поток ездят по записи, камера ближе, у самого прыжка — замедление. Потом всё возвращается
// как было: физика машины не трогается (её поля сохраняются и восстанавливаются). Пересел в другую машину — запись заново.

// rate — записей в секунду; keep — сколько секунд хранить; before/after — сколько показать до трюка и после; slow — во сколько раз
// медленнее у самого трюка (± slowW секунд); near — каких машин потока писать (метров от своей); cars — не больше стольких
export const REPLAY = { rate: 30, keep: 10, before: 4.5, after: 1.6, slow: 0.4, slowW: 1.1, near: 70, cars: 24, offer: 7 };
// поля машины, по которым её рисует car.sync
const CF = ['x', 'z', 'a', 'el', 'air', 'bump', 'pitch', 'roll', 'airPitch', 'steer', 'wheelSpin', 'wheelSpinR'];
const NC = CF.length + 4 + 3; // + высоты колёс + огни (тормоз, поворотники)
const NT = 5; // машина потока: x, y, z, курс, видна ли

export class Replay {
  constructor() {
    const n = REPLAY.rate * REPLAY.keep;
    this.n = n; this.t = new Float64Array(n); this.car = new Float32Array(n * NC); this.tr = new Float32Array(n * REPLAY.cars * NT); this.trRef = new Array(n * REPLAY.cars).fill(null);
    this.head = 0; this.count = 0; this.acc = 0; this.on = false; this.offer = null; this.off = false;
  }
  // запись (шаг мира): time — время игры; car — своя машина; cars — машины потока
  rec(dt, time, car, cars) {
    if (this.on || this.off) return;
    if (car !== this.who) { this.who = car; this.head = 0; this.count = 0; this.acc = 0; this.offer = null; } // другая машина — прошлое не годится
    this.acc += dt; if (this.acc < 1 / REPLAY.rate && this.count) return; this.acc = 0;
    const i = this.head, o = i * NC; this.t[i] = time;
    for (let k = 0; k < CF.length; k++) this.car[o + k] = car[CF[k]] || 0;
    const W = car.wheels || []; for (let k = 0; k < 4; k++) this.car[o + CF.length + k] = W[k] ? W[k].userData.h || 0 : 0;
    const s = car.sigU ? car.sigU.uSig.value : null; this.car[o + CF.length + 4] = s ? s.x : 0; this.car[o + CF.length + 5] = s ? s.y : 0; this.car[o + CF.length + 6] = s ? s.z : 0;
    let m = 0; const T = i * REPLAY.cars, r2 = REPLAY.near * REPLAY.near;
    for (const c of cars) { if (m >= REPLAY.cars) break; if (!c.mesh) continue; const dx = c.mesh.position.x - car.x, dz = c.mesh.position.z - car.z; if (dx * dx + dz * dz > r2) continue;
      const q = (T + m) * NT, p = c.mesh.position; this.tr[q] = p.x; this.tr[q + 1] = p.y; this.tr[q + 2] = p.z; this.tr[q + 3] = c.mesh.rotation.y; this.tr[q + 4] = c.mesh.visible ? 1 : 0; this.trRef[T + m] = c; m++; }
    for (; m < REPLAY.cars; m++) this.trRef[T + m] = null;
    this.head = (i + 1) % this.n; this.count = Math.min(this.n, this.count + 1);
  }
  // самая ранняя и поздняя записи
  span() { if (!this.count) return null; const last = (this.head - 1 + this.n) % this.n, first = this.count < this.n ? 0 : this.head; return [this.t[first], this.t[last]]; }
  // запись, ближайшая к моменту t (индексы двух соседних и доля между ними)
  find(t) {
    const S = this.span(); if (!S) return null; t = Math.max(S[0], Math.min(S[1], t));
    let lo = this.count < this.n ? 0 : this.head, n = this.count; // двоичный поиск по кольцу
    let a = 0, b = n - 1; const at = (k) => (lo + k) % this.n;
    while (b - a > 1) { const mid = (a + b) >> 1; if (this.t[at(mid)] <= t) a = mid; else b = mid; }
    const i = at(a), j = at(b), ti = this.t[i], tj = this.t[j]; return { i, j, f: tj > ti ? Math.max(0, Math.min(1, (t - ti) / (tj - ti))) : 0 };
  }
  // предложить повтор трюка: кнопка висит REPLAY.offer секунд
  propose(time, e) { if (this.off) return null; this.offer = { at: time, until: time + REPLAY.offer, e }; return this.offer; }
  // начать повтор момента at: сохраняется состояние своей машины (оно вернётся в конце)
  start(car, at) {
    const S = this.span(); if (!S || this.on) return false;
    const t0 = Math.max(S[0], at - REPLAY.before), t1 = Math.min(S[1], at + REPLAY.after); if (t1 - t0 < 1.2) return false;
    this.live = {}; for (const k of CF) this.live[k] = car[k]; this.liveW = (car.wheels || []).map(w => w.userData.h); this.liveSig = car.sigU ? car.sigU.uSig.value.clone() : null;
    this.liveTr = new Map(); for (let k = 0; k < this.trRef.length; k++) { const c = this.trRef[k]; if (c && c.mesh && !this.liveTr.has(c)) this.liveTr.set(c, [c.mesh.position.x, c.mesh.position.y, c.mesh.position.z, c.mesh.rotation.y, c.mesh.visible]); }
    this.on = true; this.t0 = t0; this.t1 = t1; this.at = at; this.cur = t0; this.offer = null;
    return true;
  }
  // шаг повтора: dt — реальное время; возвращает false, когда кончился
  step(dt, car) {
    if (!this.on) return false;
    const near = Math.abs(this.cur - this.at) < REPLAY.slowW; this.cur += dt * (near ? REPLAY.slow : 1);
    this.apply(car, this.cur);
    return this.cur < this.t1;
  }
  // поставить всё как было в момент t
  apply(car, t) {
    const F = this.find(t); if (!F) return;
    const { i, j, f } = F, A = i * NC, B = j * NC, L = (k) => this.car[A + k] + (this.car[B + k] - this.car[A + k]) * f;
    for (let k = 0; k < CF.length; k++) { let v = L(k); if (CF[k] === 'a') { let d = this.car[B + k] - this.car[A + k]; d = Math.atan2(Math.sin(d), Math.cos(d)); v = this.car[A + k] + d * f; } car[CF[k]] = v; }
    (car.wheels || []).forEach((w, k) => { w.userData.h = L(CF.length + k); });
    if (car.sigU) { const s = car.sigU.uSig.value; s.x = L(CF.length + 4); s.y = this.car[A + CF.length + 5]; s.z = this.car[A + CF.length + 6]; }
    car.sync();
    const T = (f < 0.5 ? i : j) * REPLAY.cars;
    for (let m = 0; m < REPLAY.cars; m++) { const c = this.trRef[T + m]; if (!c || !c.mesh) continue; const q = (T + m) * NT; c.mesh.position.set(this.tr[q], this.tr[q + 1], this.tr[q + 2]); c.mesh.rotation.y = this.tr[q + 3]; c.mesh.visible = this.tr[q + 4] > 0.5; }
  }
  // конец: своя машина — как была, машины потока — на свои места (следующий шаг мира и так их поставит)
  stop(car) {
    if (!this.on) return; this.on = false;
    for (const k of CF) car[k] = this.live[k]; (car.wheels || []).forEach((w, k) => { if (this.liveW[k] != null) w.userData.h = this.liveW[k]; });
    if (this.liveSig && car.sigU) car.sigU.uSig.value.copy(this.liveSig);
    car.sync();
    for (const [c, v] of this.liveTr) if (c.mesh) { c.mesh.position.set(v[0], v[1], v[2]); c.mesh.rotation.y = v[3]; c.mesh.visible = v[4]; }
    this.liveTr = null;
  }
  // камера повтора (у PALM RUSH вид сверху под постоянным углом): ближе обычного, у самого прыжка — ещё ближе
  zoomK() { return Math.abs(this.cur - this.at) < REPLAY.slowW ? 1.9 : 1.55; }
}
