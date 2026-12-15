// Посадка и высадка (этап 2 «Рико и оружие»): у машины распахивается водительская дверь, герой проходит в неё
// и пропадает в салоне; выходит — дверь открывается, он у двери, дверь хлопает. Дверь — настоящая дверь модели
// (car.doorTarget, как у такси в «Такси»: кусок кузова вырезается и поворачивается на петле); у машины без
// размеченной двери вместо неё — простая панель того же места. Это только картинка: в логике игры
// посадка мгновенная, как и раньше (машина слушается руля сразу, проверки и погони от этого не зависят).
import * as THREE from 'three';
import { Batch } from './geom.js';
import { makeMain } from './gfx.js';

// секунды: дверь открывается; герой идёт к двери (быстрым шагом, а если далеко — рывком) и ныряет в салон;
// когда дверь начинает закрываться после посадки и после высадки; сколько она закрывается
const T = { open: 0.18, walk: 0.26, dive: 0.16, shutIn: 0.5, shutOut: 0.34, shut: 0.2 };
const ANG = 1.1; // на сколько открывается дверь, радианы
const NO_PAINT = 0x8d8a99; // машина в родной окраске (краска не задана) — дверь серая

// Дверь тянется от петли (начало координат) назад по −X; низ — кузов (цвет даёт краска машины), верх — рамка и стекло
function doorGeo(glass) {
  const b = new Batch();
  if (glass) { b.box(-0.47, 0.44, 0, 0.88, 0.27, 0.03, 0xa6dcea); return b.build(); }
  b.box(-0.47, 0.0, 0, 0.94, 0.44, 0.07, 0xf0eef4); b.box(-0.47, 0.71, 0, 0.94, 0.04, 0.05, 0xf0eef4);
  b.box(-0.03, 0.44, 0, 0.05, 0.27, 0.05, 0xf0eef4); b.box(-0.91, 0.44, 0, 0.05, 0.27, 0.05, 0xf0eef4);
  b.box(-0.8, 0.27, -0.045, 0.14, 0.03, 0.03, 0x2b2a33); // ручка (снаружи: +Z модели смотрит в салон)
  return b.build();
}

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1), _c = new THREE.Color();
const ease = (k) => { k = Math.max(0, Math.min(1, k)); return k * k * (3 - 2 * k); };

export class Boarding {
  constructor(scene, people) {
    this.people = people; this.list = [];
    const mk = (glass) => { const m = new THREE.InstancedMesh(doorGeo(glass), makeMain(), 4); m.count = 0; m.frustumCulled = false; m.castShadow = true; scene.add(m); return m; };
    this.body = mk(false); this.glass = mk(true);
    for (let i = 0; i < 4; i++) this.body.setColorAt(i, _c.set(NO_PAINT));
  }
  // сел: from — где стоял герой ({x, z, y}), look — его вид, rider — он же в салоне (покажется, когда войдёт)
  // С какой стороны стоял герой, в ту дверь и садится (0.24.0): с пассажирской стороны — через пассажирскую дверь и пересаживается
  // за руль, а не проходит сквозь машину к водительской
  enter(car, from, look, rider) {
    this.cancel(car);
    const fx = Math.sin(car.a), fz = Math.cos(car.a), side = (from.x - car.x) * fz - (from.z - car.z) * fx >= 0 ? 1 : -1;
    const d = car.doorPoint(side, {}), p = this.people.add({ look: { ...look }, x: from.x, z: from.z, y: from.y, a: Math.atan2(d.x - from.x, d.z - from.z), seed: 4242 });
    p.moving = true; p.speed = Math.min(6, Math.max(2.2, Math.hypot(d.x - from.x, d.z - from.z) / T.walk));
    if (rider) rider.on = false;
    this.list.push({ car, t: 0, p, rider, x0: from.x, z0: from.z, y0: from.y, side });
  }
  // вышел: герой уже стоит у двери (side: 1 — водительская, −1 — пассажирская), дверь открыта и хлопает
  exit(car, side = 1) { this.cancel(car); this.list.push({ car, t: T.open, out: true, side }); }
  // прервать посадку у этой машины (вышел, не успев сесть): двойник героя убирается, водитель в салоне — на месте
  cancel(car) {
    for (let i = this.list.length - 1; i >= 0; i--) { const b = this.list[i]; if (b.car !== car) continue; this.shut(b); this.list.splice(i, 1); }
  }
  drop(b) { if (b.p) { this.people.remove(b.p); b.p = null; } if (b.rider) { b.rider.on = true; b.rider = null; } }
  shut(b) { this.drop(b); if (b.car.doorTarget) b.car.doorTarget[(b.side || 1) > 0 ? 0 : 1] = 0; }
  clear() { for (const b of this.list) this.shut(b); this.list.length = 0; this.body.count = this.glass.count = 0; }
  update(dt) {
    let n = 0;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const b = this.list[i], car = b.car; b.t += dt;
      const shut = b.out ? T.shutOut : T.shutIn, end = shut + T.shut;
      if (b.p) { // двойник героя: к двери, потом — в салон, к сиденью водителя
        const p = b.p, d = car.doorPoint(b.side || 1, {}), fx = Math.sin(car.a), fz = Math.cos(car.a), side = car.wid * 0.18 * (b.side || 1);
        if (b.t < T.walk) { const k = b.t / T.walk; p.x = b.x0 + (d.x - b.x0) * k; p.z = b.z0 + (d.z - b.z0) * k; p.a = Math.atan2(d.x - b.x0, d.z - b.z0); }
        else if (b.t < T.walk + T.dive) {
          const k = ease((b.t - T.walk) / T.dive), sx = car.x + fz * side + fx * car.doorZ, sz = car.z - fx * side + fz * car.doorZ;
          p.x = d.x + (sx - d.x) * k; p.z = d.z + (sz - d.z) * k; p.a = Math.atan2(sx - d.x, sz - d.z); p.scale = 1 - 0.3 * k; p.y = b.y0 - 0.25 * k;
        } else this.drop(b);
      }
      if (b.t >= end) { this.shut(b); this.list.splice(i, 1); continue; }
      if (car.doors && car.doors.length && car.doorTarget) { // настоящая дверь: машина сама плавно её ведёт (car.update)
        car.doorTarget[(b.side || 1) > 0 ? 0 : 1] = b.t < shut ? 1 : 0; car.awake = Math.max(car.awake || 0, 0.3); continue;
      }
      if (n >= 4 || car.model) continue; // у моделей без размеченных дверей плоская панель на боку кузова не совпадала с машиной — её нет (0.24.0)
      // дверь: петля у переднего края двери, на боку машины; открыта — задний край отходит наружу на угол ANG
      const open = ease(b.t / T.open) * (1 - ease((b.t - shut) / T.shut)) * ANG;
      const sd = b.side || 1, fx = Math.sin(car.a), fz = Math.cos(car.a), sxv = Math.cos(car.a) * sd, szv = -Math.sin(car.a) * sd, hw = car.wid / 2 + 0.02, hz = car.doorZ + 0.47; // пассажирская — зеркально
      const dx = -fx * Math.cos(open) + sxv * Math.sin(open), dz = -fz * Math.cos(open) + szv * Math.sin(open);
      _e.set(0, Math.atan2(dz, -dx), 0); _q.setFromEuler(_e);
      _m.compose(_p.set(car.x + sxv * hw + fx * hz, (car.y || 0) + 0.3, car.z + szv * hw + fz * hz), _q, _s);
      this.body.setMatrixAt(n, _m); this.glass.setMatrixAt(n, _m);
      this.body.setColorAt(n, _c.set(car.look && car.look.body != null ? car.look.body : NO_PAINT));
      n++;
    }
    this.body.count = this.glass.count = n;
    if (n) { this.body.instanceMatrix.needsUpdate = this.glass.instanceMatrix.needsUpdate = true; if (this.body.instanceColor) this.body.instanceColor.needsUpdate = true; }
  }
}
