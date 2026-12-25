// Виды камеры (этап 13): «Классика» — изометрия, как всегда; «Следом» — сверху и сзади, поворачивается за героем;
// «Сзади» — от третьего лица, низко за спиной героя, за машиной и катером, вдали небо и дымка; «Сверху» — прямо сверху, север вверху.
// Движок умеет обе камеры (engine.setView, lookPersp — из «Такси», этап 11.1), здесь — где стоит камера и куда смотрит.
// Базис экрана на земле (VIEW) меняется вместе с камерой: «вперёд» стика и клавиш — вперёд по экрану.
import * as THREE from 'three';
import { CAM, DEG, VIEW, CAM_MODES } from './config.js';
import { U } from './gfx.js';
import { queryColliders, NZ, levelY, tunnelAt } from './map.js';
import { TUNNEL } from './north.js';
import { SPR } from './streetprops.js';

export const CAMV = {
  far: { high: 300, mid: 230, low: 170, min: 150 },     // дальность вида «Сзади» по уровню графики: дальше — дымка
  follow: { d: 34, foot: 0.62, boat: 1.1, pitch: 54 * DEG, fov: 46 }, // «Следом»: расстояние делится на масштаб; пешком ближе
  top: { h: 85, fov: 22 },                               // «Сверху»: высота делится на масштаб; узкий угол — крыши высоких домов не лезут в кадр
  // «Сзади»: расстояние и высота камеры; у машины растут со скоростью; look — куда смотрит (вперёд, высота); side — плечо
  car: { d: 7.4, dk: 1.5, h: 2.6, hk: -0.35, look: 6, ly: 1.15, fov: 55, fovK: 21 }, // этап 26: на скорости угол шире, камера ниже — дорога летит навстречу
  boat: { d: 8.95, dk: 2.35, h: 3.0, hk: 0.5, look: 7, ly: 1.0, fov: 56, fovK: 8 },
  foot: { d: 4.14, h: 2.06, side: 0.55, look: 5, ly: 1.45, fov: 58 },
  // как быстро камера разворачивается за машиной (за катером, за героем); задним ходом — почти не разворачивается
  turn: { car: 3.4, carF: 2.4, boat: 2.8, foot: 2.4, rev: 0.12 },
  wall: { b: 1, cont: 1, wall: 1, tower: 1, ship: 1, crane: 1 }, // во что камера «Сзади» не залезает
  // поворот камеры мышью и пальцем (этап 13.2): радиан на точку экрана (×чувствительность из настроек); наклон — от низа
  // (камера ниже плеча, смотрит вверх) до верха (сверху на героя); в машине и на катере через hold с камера плавно встаёт за ними
  look: { k: 0.0032, pitch: [-0.37, 1.08], th: [-0.3, 1.15], hold: 1.6, back: 1.4 }, // th — наклон взгляда: от 17° вверх до 66° вниз
  // стена за спиной (этап 21): ближе near метров (пешком, в машине, на катере) камера к герою не подходит — тогда она встаёт в стену,
  // а стена между ней и героем не рисуется (gfx.js, uTpN); gap — зазор от камеры до стены
  near: { foot: 1.45, car: 4.2, boat: 4.5 }, gap: 0.3,
  shadow: { k: 0.3, ahead: 0.15 }, // от третьего лица: сторона коробки тени и её середина впереди — доли дальности (этап 13.3)
};
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const UP = new THREE.Vector3(0, 1, 0), NORTH = new THREE.Vector3(0, 0, -1);
const _e = new THREE.Vector3(), _t = new THREE.Vector3(), _sc = new THREE.Vector3();

export class CamView {
  constructor(engine, world, traffic, signals) {
    this.e = engine; this.world = world; this.traffic = traffic; this.signals = signals;
    this.yaw = CAM.yaw; this.pitch = 0; this.manT = 1e9; this.locked = false; this.kick = 0; this.snap = true; this.camD = 1; this.ads = 0; this.scope = false; this.fovK = 1; this.q = []; this.mode = 'iso'; this.out = { x: 0, z: 0, r: 0, pr: 0, cone: null }; this.cone = { x: 0, z: 0, fx: 0, fz: 1, cos2: 0.3, near2: 324 }; // kick — отдача (этап 14)
  }
  // какой вид сейчас: выбранный в настройках — в игре; в меню, в зале налёта (он задуман сверху) и для проверок с camAt — классика
  pick(st, game) {
    const want = CAM_MODES.includes(game.S.set.cam) ? game.S.set.cam : 'iso', h = game.hero;
    if (!(st === 'play' || st === 'pause' || st === 'dead' || st === 'story' || st === 'pass' || st === 'shop' || st === 'arcade' || st === 'comic')) return 'iso';
    if (game.camAt || (game.halls.cur && game.halls.inside(h.x, h.z))) return 'iso';
    if (((game.shops && game.shops.cur) || (game.inside && game.inside.cur)) && want === 'follow') return 'iso'; // магазин (этап 29): «Следом» смотрел бы в крышу
    return want;
  }
  basis(yaw, pitch) { VIEW.yaw = yaw; VIEW.pitch = pitch; VIEW.f.x = -Math.sin(yaw); VIEW.f.z = -Math.cos(yaw); VIEW.r.x = Math.cos(yaw); VIEW.r.z = -Math.sin(yaw); }
  // луч от героя (машины) к камере «Сзади»: доля пути до первой стены — камера встаёт перед ней, а не в доме
  ray(ax, az, bx, bz) {
    const dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz); if (L < 0.01) return 1;
    let tm = 1; queryColliders((ax + bx) / 2, (az + bz) / 2, L / 2 + 2, this.q);
    for (const o of this.q) {
      if (!CAMV.wall[o.tag] || o.y1 !== undefined || o.dead) continue;
      let t = 2;
      if (o.t === 0) {
        // герой стоит у самой стены (ближе запаса 0,35 м): запас меньше, иначе камеру прижимало бы к нему в любую сторону (этап 21)
        const oxd = Math.max(o.x0 - ax, ax - o.x1), ozd = Math.max(o.z0 - az, az - o.z1), od = Math.max(oxd, ozd); if (od <= 0) continue;
        let t0 = 0, t1 = 1; const m = Math.min(0.35, od * 0.96);
        for (const [a, d, lo, hi] of [[ax, dx, o.x0 - m, o.x1 + m], [az, dz, o.z0 - m, o.z1 + m]]) {
          if (Math.abs(d) < 1e-9) { if (a < lo || a > hi) { t0 = 2; break; } continue; }
          let ta = (lo - a) / d, tb = (hi - a) / d; if (ta > tb) { const q = ta; ta = tb; tb = q; } t0 = Math.max(t0, ta); t1 = Math.min(t1, tb); if (t0 > t1) { t0 = 2; break; }
        }
        t = t0;
      } else if (o.t === 1) {
        const fx = ax - o.x, fz = az - o.z, r = Math.min(o.r + 0.35, Math.hypot(fx, fz) * 0.98), A = dx * dx + dz * dz, B = 2 * (fx * dx + fz * dz), Cq = fx * fx + fz * fz - r * r, D = B * B - 4 * A * Cq;
        if (D >= 0) { const s = (-B - Math.sqrt(D)) / (2 * A); if (s >= 0 && s <= 1) t = s; }
      } else {
        const ex = o.x1 - o.x0, ez = o.z1 - o.z0, den = dx * ez - dz * ex;
        if (Math.abs(den) > 1e-9) { const s = ((o.x0 - ax) * ez - (o.z0 - az) * ex) / den, u = ((o.x0 - ax) * dz - (o.z0 - az) * dx) / den; if (s >= 0 && s <= 1 && u >= 0 && u <= 1) { const l = Math.hypot(ex, ez), d0 = Math.abs((o.x0 - ax) * ez - (o.z0 - az) * ex) / l; t = Math.max(0, s - Math.min(0.35, d0 * 0.96) * l / Math.abs(den)); } } // у домов под углом — тот же запас 0,35 м (этап 27)
      }
      if (t < tm) tm = t;
    }
    return tm;
  }
  // повернуть камеру мышью или пальцем: dx, dy — точки экрана; k — чувствительность. Только в видах «следом» и «от третьего лица»
  look(dx, dy, k = 1) {
    if ((this.mode !== 'chase' && this.mode !== 'follow') || (!dx && !dy)) return;
    const L = CAMV.look; this.yaw -= dx * L.k * k; this.yaw = Math.atan2(Math.sin(this.yaw), Math.cos(this.yaw));
    if (this.mode === 'chase') this.pitch = clamp(this.pitch + dy * L.k * k * 0.8, L.pitch[0], L.pitch[1]);
    this.manT = 0;
  }
  // поворот камеры за героем: в машине и на катере — по ходу (задним ходом почти не поворачивается);
  // пешком — когда герой идёт от камеры: боком и к камере она стоит, иначе вид кружил бы вместе с героем
  track(dt, game, mode) {
    this.kick *= Math.exp(-dt * 6); // отдача гаснет: взгляд возвращается (этап 14)
    const h = game.hero; let want = this.yaw, rate = 0;
    if (h.mode === 'car' && h.car) { const c = h.car; let ca = c.a; if (mode === 'chase' && c.vf > 5) { const b = Math.atan2(c.vl || 0, c.vf); ca += clamp(b, -0.9, 0.9) * 0.55; } /* в заносе камера смотрит между носом и ходом машины (этап 26) */ want = ca + Math.PI; rate = (mode === 'chase' ? CAMV.turn.car : CAMV.turn.carF) * (c.vf < -0.5 ? CAMV.turn.rev : 1); }
    else if (h.mode === 'boat' && h.boat) { const b = h.boat; want = b.a + Math.PI; rate = CAMV.turn.boat * ((b.vf || 0) < -0.5 ? CAMV.turn.rev : 1); }
    else {
      const sp = Math.hypot(h.vx || 0, h.vz || 0);
      if (sp > 0.6 && !h.down) { want = Math.atan2(h.vx, h.vz) + Math.PI; const fwd = (h.vx * VIEW.f.x + h.vz * VIEW.f.z) / sp; rate = CAMV.turn.foot * clamp(fwd, 0, 1); }
    }
    // повернули сами: пешком камера так и стоит, в машине и на катере через hold с — снова за ними
    this.manT += dt; const veh = h.mode === 'car' || h.mode === 'boat';
    if (!veh && this.locked) rate = 0; // пешком с мышью камера только у мыши
    else if (this.manT < 1e8) { if (veh) { if (this.manT < CAMV.look.hold) rate = 0; else { rate *= clamp((this.manT - CAMV.look.hold) / CAMV.look.back, 0, 1); this.pitch *= Math.exp(-dt * 1.5); } }
      else if (this.manT < 3) rate = 0; else rate *= clamp((this.manT - 3) / 2, 0, 1); } // пальцем — через 3 с снова сама за героем
    if (this.snap) { this.yaw = want; this.snap = false; this.camD = 1; this.pitch = 0; this.manT = 1e9; return; }
    let d = want - this.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); this.yaw += d * (1 - Math.exp(-dt * rate));
  }
  // поставить камеру. Возвращает, где мелочи улиц и людей рисовать: середина (x, z), радиус мелочей r, радиус людей pr
  aim(st, game, shx, dt) {
    const e = this.e, mode = this.pick(st, game), O = this.out, q = e.quality; O.cone = null;
    U.uTpH.value.w = 0; O.eye = null;
    const ins = !!(game.inside && game.inside.cur), far = mode === 'chase' ? ((game.shops && game.shops.cur) || ins ? 120 : CAMV.far[q] || CAMV.far.mid) : 320; // из магазина видна только улица за витриной (этап 29)
    if (mode !== e.mode || e.persp.far !== far) { e.setView(mode, far); this.signals.faceCam(mode === 'iso' ? null : e.camera); if (mode !== this.mode) { this.snap = true; if (mode === 'iso') for (const c of this.traffic.cars) if (c.mesh) c.mesh.visible = true; } }
    this.mode = VIEW.mode = mode;
    const cx = game.cam.x + shx + game.camK.x, cz = game.cam.z + shx * 0.6 + game.camK.z;
    if (mode === 'iso') {
      const yT = game.lvlHero(); this.yS = this.yS === undefined || Math.abs(yT - this.yS) > 9 || this.snap ? yT : this.yS + (yT - this.yS) * (1 - Math.exp(-dt * 7)); this.snap = false; /* холмы (этап 27): камера плавно держит высоту героя */ e.look(cx, cz, game.zoom, this.yS); this.basis(CAM.yaw, CAM.pitch); this.world.lodPass(null);
      O.x = game.cam.x; O.z = game.cam.z; O.r = SPR.iso / game.zoom + SPR.isoPad; O.pr = Math.hypot(e.halfW, e.halfH / Math.sin(CAM.pitch)) + 6; return O;
    }
    this.track(dt, game, mode);
    const h = game.hero, v = h.mode === 'car' ? h.car : h.mode === 'boat' ? h.boat : null, zf = game.zoom, y0 = v ? (v.el || 0) + (v.air || 0) * 0.5 : game.lvlHero();
    const foot = !v, kf = foot ? 1 : 0;
    if (mode === 'top') { // сверху: север вверху
      const H = CAMV.top.h / zf, half = H * Math.tan(CAMV.top.fov * DEG / 2) * Math.max(1, e.aspect) * 1.3; _t.set(cx, y0, cz); _e.set(cx, y0 + H, cz + 0.001);
      e.lookPersp(_e, _t, NORTH, CAMV.top.fov, _t, half * 2); this.basis(0, Math.PI / 2); O.x = cx; O.z = cz; O.r = half + 8; O.pr = half + 4;
    } else if (mode === 'follow') { // следом: сверху сзади, «вперёд» героя — вверх экрана
      const F = CAMV.follow, yaw = this.yaw, Fx = -Math.sin(yaw), Fz = -Math.cos(yaw), d = F.d * (foot ? F.foot * 1.5 : h.mode === 'boat' ? F.boat : 1) / zf;
      _t.set(cx, y0, cz); _e.set(cx - Fx * d * Math.cos(F.pitch), y0 + d * Math.sin(F.pitch), cz - Fz * d * Math.cos(F.pitch));
      _sc.set(cx + Fx * d * 0.12, y0, cz + Fz * d * 0.12);
      e.lookPersp(_e, _t, UP, F.fov, _sc, d * 1.6); this.basis(yaw, F.pitch); O.x = _sc.x; O.z = _sc.z; O.r = d * 1.05; O.pr = d * 1.05;
    } else { // сзади, от третьего лица; если сзади стена — камера ближе и чуть выше
      const yaw = this.yaw, Fx = -Math.sin(yaw), Fz = -Math.cos(yaw), Rx = Math.cos(yaw), Rz = -Math.sin(yaw), zk = clamp(game.S.set.zoom, 0.8, 1.3);
      const pk = e.aspect < 1 ? 1 / Math.sqrt(Math.max(0.35, e.aspect)) : 1; // телефон стоя: экран узкий — камера дальше
      const P = foot ? CAMV.foot : h.mode === 'boat' ? CAMV.boat : CAMV.car, sf = v ? Math.pow(clamp(v.speed / 27, 0, 1), 1.25) : 0;
      const px = v ? v.x : h.x, pz = v ? v.z : h.z, py = v ? y0 : (h.p && h.p.y) || 0;
      { const w = v && v.axS && h.mode === 'car' ? clamp(v.axS * 0.07, -0.75, 0.7) : 0; this.lag = (this.lag || 0) + (w - (this.lag || 0)) * (1 - Math.exp(-dt * 3.2)); this.sf = v ? sf : 0; } // газ — машина уходит вперёд от камеры, тормоз — камера догоняет
      const dist = (P.d + (P.dk || 0) * sf + this.lag) * pk / zk, hgt = Math.min(3.4, (P.h + (P.hk || 0) * sf) * Math.sqrt(pk) / Math.sqrt(zk));
      let sx = (P.side || 0) * kf * Math.min(1, e.aspect);
      if (sx > 0) sx = Math.max(0, this.ray(px, pz, px + Rx * (sx + CAMV.gap), pz + Rz * (sx + CAMV.gap)) * (sx + CAMV.gap) - CAMV.gap); // справа стена — плечо меньше
      const ox = px + Rx * sx, oz = pz + Rz * sx; // пешком — через правое плечо (на узком экране — меньше)
      // камера ходит по дуге вокруг точки над плечом и смотрит через неё (этап 13.2): без наклона — как прежде (из-за спины на шаги впереди),
      // мышь вниз — камера поднимается и смотрит вниз на героя, вверх — опускается ниже плеча и смотрит вверх
      const dh = hgt - P.ly, ah = dh * P.look / (dist + P.look), cy = py + P.ly + ah, R0 = Math.hypot(dist, dh - ah), LK = Math.hypot(P.look, ah);
      { const c = v && h.mode === 'car' ? v : null, sl = c && c.z < NZ ? clamp(c.slF || 0, -0.3, 0.3) * Math.cos(yaw + Math.PI - c.a) : 0; this.tilt = (this.tilt || 0) + (sl - (this.tilt || 0)) * (1 - Math.exp(-dt * 3)); } // на подъёме камера ниже и смотрит в гору, на спуске — выше
      const th = clamp(Math.atan2(dh - ah, dist) + this.pitch - this.kick - Math.atan(this.tilt) * 0.8, CAMV.look.th[0], CAMV.look.th[1]), cth = Math.cos(th), sth = Math.sin(th), hor = R0 * cth;
      // сколько места за спиной до стены; меньше near — камера остаётся на near, а стена перед ней не рисуется
      const far0 = hor + CAMV.gap, room = game.shops && game.shops.cur ? game.shops.room(px, pz, ox - Fx * far0, oz - Fz * far0) : ins ? Math.min(0.999, this.ray(px, pz, ox - Fx * far0, oz - Fz * far0)) : 1, free = (room < 1 ? Math.min(room * far0, this.ray(px, pz, ox - Fx * far0, oz - Fz * far0) * far0) : this.ray(px, pz, ox - Fx * far0, oz - Fz * far0) * far0) - CAMV.gap, near = Math.min(hor, room < 1 ? 1.15 : foot ? CAMV.near.foot : v === h.boat ? CAMV.near.boat : CAMV.near.car);
      const want = Math.max(near, Math.min(hor, free)) / hor;
      this.camD += (want - this.camD) * (1 - Math.exp(-dt * (want < this.camD ? 30 : 2.5))); this.free = free;
      const kd = this.camD, dd = hor * kd;
      _e.set(ox - Fx * dd + shx, Math.max(py + 0.35, cy + R0 * sth * kd + (1 - kd) * (foot ? 0.6 : 1.6)), oz - Fz * dd + shx * 0.6);
      { const T = U.uTpH.value, N = U.uTpN.value; T.set(px, py + (foot ? 1.0 : 0.8), pz, 1); N.set(dd > free + 0.05 ? (ins ? 2 : 1) : ins ? -1 : 0, py, foot ? 0.6 : 1.3, foot ? 1.15 : 2.1); U.uTpM.value = foot ? 0.5 : (v.len || 4.4) * 0.5 + 0.3; }
      if (v && h.mode === 'car' && sf > 0.45 && !(v.fly)) { const t = game.time, a = (sf - 0.45) * 0.05; _e.y += Math.sin(t * 47) * a * 0.5 + Math.sin(t * 31.7) * a * 0.4; _e.x += Math.sin(t * 38.3) * a * 0.4; } // на большой скорости камеру потряхивает
      if (_e.z < NZ) { const g = levelY(_e.x, _e.z, py + 0.6), m = levelY((_e.x + px) / 2, (_e.z + pz) / 2, py + 0.6), t = tunnelAt(px, pz); _e.y = Math.max(_e.y, g + 0.5, 2 * (m + 0.35) - py - 1.2); if (t) _e.y = Math.min(_e.y, t.y + TUNNEL.h - 0.55); } // не под землю и не сквозь свод туннеля
      if ((game.shops && game.shops.cur) || (ins && !(game.inside.roomAt(px, pz) || {}).open)) _e.y = Math.min(_e.y, py + 2.95); // под потолком магазина (этап 29)
      O.eye = _e;
      _t.set(ox + Fx * LK * cth + game.camK.x * 0.5, cy - LK * sth, oz + Fz * LK * cth + game.camK.z * 0.5);
      // тень (этап 13.3): коробка тени — квадрат вокруг точки впереди; солнце видит её по диагонали, поэтому 120 м давали 188 м на 188 —
      // с домами позади камеры и далеко по бокам. Теперь сторона — 0,3 дальности (90 м на высокой графике), середина — на 0,15 дальности впереди
      const ss = Math.max(60, far * CAMV.shadow.k); _sc.set(px + Fx * far * CAMV.shadow.ahead, py, pz + Fz * far * CAMV.shadow.ahead);
      // прицеливание (этап 25): правая кнопка — камера чуть ближе; у снайперской винтовки — взгляд через прицел, прямо от глаз
      { const W = foot && h.armed && !h.rel && !h.jmp && !h.dodge && !h.fly && !h.rise && !h.down && game.input.mouse.right && !game.cine ? h.gun : null; this.ads += ((W ? 1 : 0) - this.ads) * (1 - Math.exp(-dt * 13)); if (this.ads < 0.004) this.ads = 0;
        this.scope = !!W && !!W.zoom && this.ads > 0.55; this.fovK = 1 - 0.2 * this.ads; if (this.scope) { this.fovK = 1 / W.zoom; const sw = game.time, wx = Math.sin(sw * 0.9) * 0.0016, wy = Math.sin(sw * 1.7) * 0.0012, cy2 = Math.cos(yaw + wx), sy2 = Math.sin(yaw + wx); _e.set(h.x - sy2 * 0.4, py + 1.66 - h.duck, h.z - cy2 * 0.4); _t.set(_e.x - sy2 * cth * 40, _e.y - Math.sin(th + wy) * 40, _e.z - cy2 * cth * 40); } }
      e.lookPersp(_e, _t, UP, (P.fov + (P.fovK || 0) * sf) * this.fovK, _sc, ss); this.basis(yaw, 0.25);
      O.x = px + Fx * 40; O.z = pz + Fz * 40; O.r = SPR.persp * far; O.pr = 72;
      // мелочи улиц — только перед камерой: в угле обзора по ширине (с запасом 12°) и всё в 18 м вокруг камеры (их тени)
      { const K = this.cone, ha = Math.atan(Math.tan(e.persp.fov * DEG / 2) * e.aspect) + 0.21; K.x = e.camera.position.x; K.z = e.camera.position.z; K.fx = Fx; K.fz = Fz; K.cos2 = Math.cos(Math.min(1.45, ha)) ** 2; O.cone = K; }
      // машины потока дальше 0,55 дальности не рисуются (они и так в дымке)
      const cf = far * 0.55, cpx = e.camera.position.x, cpz = e.camera.position.z;
      for (const c of this.traffic.cars) if (c.mesh) c.mesh.visible = Math.hypot(c.x - cpx, c.z - cpz) < cf;
    }
    if (mode !== 'chase' && this.mode === mode) for (const c of this.traffic.cars) if (c.mesh && !c.mesh.visible) c.mesh.visible = true;
    this.world.lodPass(e.camera, e.persp.far, e.night);
    return O;
  }
}
