// Магазины и кафе, в которые можно войти (этап 29). Настоящие двери лавок города (facade.js пишет их в FACE.shops): подошёл,
// нажал «дело» — короткое затемнение, и вместо дома стоит комната: дальние стены высокие, ближние — по пояс, как в залах (halls.js);
// в виде «Сзади» у комнаты есть всё — ближние стены, потолок, витрина на улицу. Дом разрезан, а не убран: за дальними стенами он стоит.
// Девять видов лавок, у каждого — своя обстановка, часы работы и товар. Обстановка строится при входе и живёт, пока лавка открыта.
import * as THREE from 'three';
import { Batch, TBatch, rng, shade } from './geom.js';
import { makeTex, U } from './gfx.js';
import { colliders, addRect, addSeg, addCircle, removeCollider, restoreCollider, CURB, setFlat } from './map.js';
import { FACE } from './facade.js';
import { model, propMat } from './models.js';
import { GL, PROTO } from './props.js';
import { CF } from './config.js';
import { randomLook } from './people.js';
import { HIDE, FLOOR } from './halls.js';
import { floorTex, posterTex, posterUV, menuTex, neonTex, openTex } from './shopart.js';

const ON = { value: 0.8 }; // огни моделей в магазине горят и днём
const PI = Math.PI, HT = 3.5, LOW = 0.92, T = 0.2, GAP = 0.95; // высота комнаты, низкая стена, толщина, половина двери
export const SHOP_MODELS = ['sh-cafe', 'sh-juke', 'sh-arcade', 'sh-vinyl', 'sh-dress', 'sh-guns', 'sh-shelf', 'dt-vending', 'oc-monstera', 'oc-sofa', 'pp-boxes', 'pp-fruit'];
const TURN = { 'sh-cafe': -PI / 2, 'sh-juke': -PI / 2, 'sh-guns': -PI / 2, 'sh-shelf': -PI / 2, 'pp-fruit': -PI / 2 }; // у этих моделей лицо — к +X
// виды лавок: вывески, часы (мин), комната (ширина, глубина), подпись
export const SHOP_KIND = {
  cafe: { signs: ['КОФЕ', 'КАФЕ', 'ПЕКАРНЯ', 'БАГЕТ'], name: 'Кофейня', h: [360, 1320], W: 9.6, D: 7.6 },
  diner: { signs: ['ПИЦЦА', 'ТАКО', 'ГРИЛЬ'], name: 'Закусочная', h: [540, 120], W: 10.4, D: 8.2 },
  vinyl: { signs: ['ПЛАСТИНКИ', 'ГИТАРЫ'], name: 'Пластинки', h: [600, 1320], W: 9.6, D: 8 },
  arcade: { signs: ['АРКАДА'], name: 'Игровые автоматы', h: [660, 180], W: 10.4, D: 8.6 },
  wear: { signs: ['МОДА', 'КУПАЛЬНИКИ', 'БУТИК'], name: 'Бутик', h: null, W: 9.6, D: 8 },
  guns: { signs: ['ОРУЖИЕ', 'КАЛИБР'], name: 'Оружейная', h: null, W: 9.2, D: 7.8 },
  pharm: { signs: ['АПТЕКА'], name: 'Аптека', h: [480, 1380], W: 9, D: 7.6 },
  market: { signs: ['ТАБАК', 'ФРУКТЫ', 'СПЕЦИИ', 'СИГАРЫ'], name: 'Магазин «24 часа»', h: null, W: 9.6, D: 8.4 },
  bar: { signs: ['КОКТЕЙЛИ'], name: 'Бар', h: [960, 300], W: 10, D: 8.2 },
};
const KIND_OF = new Map(Object.entries(SHOP_KIND).flatMap(([k, v]) => v.signs.map(s => [s, k])));
export const SHOP = { reach: 2.3, min: 2.0, rob: 2.6, sum: { cafe: [120, 260], diner: [160, 320], vinyl: [140, 300], arcade: [180, 360], wear: [220, 460], pharm: [160, 340], market: [180, 380], bar: [200, 420] }, shut: 420 };
// вкус каждой лавки: стена, панель, пояс, потолок, снаружи, свет (цвет и сила)
const LOOK = {
  cafe: { wall: 0xffe9cf, panel: 0x5fb8a4, trim: 0xfff6ea, ceil: 0xfff6ea, lamp: [1.0, 0.86, 0.66, 0.62] },
  diner: { wall: 0xffd9c4, panel: 0xd9384a, trim: 0xe8eef2, ceil: 0xf4f0ea, lamp: [1.0, 0.9, 0.78, 0.66] },
  vinyl: { wall: 0xf2a65a, panel: 0x6a3048, trim: 0xf6e0b4, ceil: 0x4a2a44, lamp: [1.0, 0.76, 0.5, 0.6] },
  arcade: { wall: 0x4a2c8c, panel: 0x261a56, trim: 0x39e0e8, ceil: 0x1c1440, lamp: [0.95, 0.7, 1.15, 0.95] },
  wear: { wall: 0xffd3df, panel: 0xffb0c8, trim: 0xd9b24a, ceil: 0xfff2f4, lamp: [1.0, 0.9, 0.86, 0.56] },
  guns: { wall: 0x5f7a72, panel: 0x4a2f24, trim: 0xffc94a, ceil: 0x4a4440, lamp: [1.0, 0.84, 0.6, 0.62] },
  pharm: { wall: 0xeaf8f2, panel: 0x7fd0ae, trim: 0xffffff, ceil: 0xffffff, lamp: [0.9, 1.0, 0.98, 0.52] },
  market: { wall: 0xf4ecdc, panel: 0x3a6ad0, trim: 0xffd23a, ceil: 0xf2f0ec, lamp: [0.96, 1.0, 1.0, 0.58] },
  bar: { wall: 0x5a2440, panel: 0x3a1a24, trim: 0xe0a04a, ceil: 0x2a1424, lamp: [1.0, 0.62, 0.5, 0.56] },
};
const C = { steel: 0xaab4be, steelD: 0x5e6670, wood: 0x7a4a2c, woodD: 0x4a2a1e, woodL: 0xb87a48, black: 0x1f1a22, cream: 0xfff6ea, gold: 0xd9b24a, chrome: 0xd8e2ea, cap: 0x2a1a30 };

// ---------- комната за дверью ----------
// s — вдоль фасада, d — вглубь дома; x — то же s, но комната всегда шире в сторону +x (big — куда смотрит эта сторона)
export function shopFrame(o) {
  const kind = KIND_OF.get(o.name); if (!kind) return null; const K = SHOP_KIND[kind], l = Math.hypot(o.nx, o.nz) || 1, n = { x: o.nx / l, z: o.nz / l }, t = { x: -n.z, z: n.x };
  const door = { x: o.x - n.x * 0.6, z: o.z - n.z * 0.6 }, [x0, z0, x1, z1] = o.rect, L = o.side === 'E' ? z1 - z0 : x1 - x0, dep = o.side === 'E' ? x1 - x0 : z1 - z0;
  const h0 = -(L - o.u), h1 = o.u; let s0 = Math.max(h0 + 0.05, -K.W / 2), s1 = Math.min(h1 - 0.05, s0 + K.W); s0 = Math.max(h0 + 0.05, s1 - K.W); const D = Math.min(dep - 0.1, K.D);
  if (s1 - s0 < 6.4 || D < 5.4 || s1 < 1.3 || s0 > -1.3) return null;
  const far = (ts, tn) => (t.x * ts - n.x * tn) * CF.x + (t.z * ts - n.z * tn) * CF.z > 0.05; // стена, которую камера «Классики» видит изнутри
  const F = { front: far(0, -1), back: far(0, 1), p: far(1, 0), m: far(-1, 0) }, y = o.m ? o.m[13] : 0;
  const W = (s, d) => [door.x + t.x * s - n.x * d, door.z + t.z * s - n.z * d], loc = (x, z) => [(x - door.x) * t.x + (z - door.z) * t.z, -((x - door.x) * n.x + (z - door.z) * n.z)];
  // срез: сторона, что к камере, — до края дома, дальняя — по стене комнаты; остаток дома стоит и показывает стену-разрез
  const cut = [F.m ? s0 : h0 - 0.75, -2.4, F.p ? s1 : h1 + 0.75, F.back ? D : dep + 0.75];
  return { kind, name: o.name, key: kind + ':' + Math.round(door.x) + ':' + Math.round(door.z), n, t, door, y, s0, s1, D, h0, h1, dep, Hw: o.Hw || 8, col: o.wall, far: F, cut, W, loc, big: s1 >= -s0 ? 1 : -1, x: door.x + n.x * 0.9, z: door.z + n.z * 0.9, seed: Math.abs(Math.round(door.x * 13 + door.z * 7)) + 1 };
}

class Room {
  constructor(H, g) {
    this.H = H; this.g = g; this.L = LOOK[H.kind]; this.cols = []; this.mods = []; this.spots = []; this.staff = []; this.posters = [[], []]; this.neons = []; this.menus = []; this.lamps = []; this.R = rng(H.seed);
    const M = this.M = new THREE.Matrix4().makeBasis(new THREE.Vector3(H.t.x, 0, H.t.z), new THREE.Vector3(0, 1, 0), new THREE.Vector3(-H.n.x, 0, -H.n.z)); M.setPosition(H.door.x, 0, H.door.z);
    for (const k of ['b', 'sh', 'capb', 'gl', 'glS']) { this[k] = new Batch(); this[k].push(M); } // обстановка; ближние стены и потолок; кромки срезов; стёкла
    this.a = Math.min(-H.s0, H.s1); this.bx = Math.max(-H.s0, H.s1); this.D = H.D; // комната: x от −a до bx, d от 0 до D
  }
  s(x) { return x * this.H.big; }
  // коробка с серединой (x, d), низом y над полом
  // то, что висит на задней стене: если она ближняя к камере, в разрезе его нет
  onBack(fn) { this.q = this.H.far.back ? this.b : this.sh; fn(); this.q = null; }
  box(x, y, d, w, h, dp, col, o) { (this.q || this.b).box(this.s(x), FLOOR + y, d, w, h, dp, col, o); return this; }
  cyl(x, y, d, r0, r1, h, seg, col, o) { (this.q || this.b).cyl(this.s(x), FLOOR + y, d, r0, r1, h, seg, col, o); return this; }
  ball(x, y, d, r, col, o) { (this.q || this.b).ball(this.s(x), FLOOR + y, d, r, r, r, col, o); return this; }
  // преграды: прямоугольник по осям комнаты (у домов под углом — отрезок с толщиной), круг
  block(x0, d0, x1, d1, tag = 'counter') {
    const H = this.H, a = H.W(this.s(x0), d0), b = H.W(this.s(x1), d1);
    if (Math.abs(H.n.x) > 0.999 || Math.abs(H.n.z) > 0.999) { this.cols.push(['rect', Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1]), tag]); return; }
    const w = Math.abs(x1 - x0), h = Math.abs(d1 - d0), r = Math.min(w, h) / 2, cx = (x0 + x1) / 2, cd = (d0 + d1) / 2, e = Math.max(w, h) / 2 - r, p = w > h ? [cx - e, cd, cx + e, cd] : [cx, cd - e, cx, cd + e], A = H.W(this.s(p[0]), p[1]), B = H.W(this.s(p[2]), p[3]);
    if (e < 0.05) this.cols.push(['circle', A[0], A[1], r, tag]); else this.cols.push(['seg', A[0], A[1], B[0], B[1], r, tag]);
  }
  round(x, d, r, tag = 'table') { const a = this.H.W(this.s(x), d); this.cols.push(['circle', a[0], a[1], r, tag]); }
  wallCol(s0, d0, s1, d1, tag = 'wall') { const a = this.H.W(s0, d0), b = this.H.W(s1, d1); this.cols.push(['seg', a[0], a[1], b[0], b[1], T / 2 + 0.02, tag]); }
  // модель: лицом к (fx, fd)
  mod(id, x, d, fx = 0, fd = -1, sc = 1, y = 0) { this.mods.push({ id, s: this.s(x), d, a: Math.atan2(this.s(fx), fd) + (TURN[id] || 0), sc, y }); }
  person(x, d, fx, fd, look, o = {}) { const w = this.H.W(this.s(x), d), f = this.H.W(this.s(x + fx), d + fd); this.staff.push({ x: w[0], z: w[1], a: Math.atan2(f[0] - w[0], f[1] - w[1]), look, ...o }); }
  spot(id, x, d, r, o = {}) { const w = this.H.W(this.s(x), d); this.spots.push({ id, x: w[0], z: w[1], r, ...o }); }
  // плакат, меню и неон на стене: (x, d) — точка на стене, face — куда смотрит; near — висит на ближней стене (виден только в виде «Сзади»)
  poster(k, x, d, fx, fd, w = 0.9, y = 1.35, near = false) { this.posters[near ? 1 : 0].push({ k, s: this.s(x), d, f: [this.s(fx), fd], w, h: w, y }); }
  neon(s, x, d, fx, fd, h, y, col, o = {}) { this.neons.push({ text: s, s: this.s(x), d, f: [this.s(fx), fd], h, y, col, ...o }); }
  menu(x, d, fx, fd, w, y) { this.menus.push({ s: this.s(x), d, f: [this.s(fx), fd], w, h: w / 2, y }); }
  // дальняя ли стена x = +bx (или −a) в «Классике»
  farX(side) { const H = this.H; return (side * H.big > 0) ? H.far.p : H.far.m; }

  // ---------- стены, потолок, витрина ----------
  shell() {
    const H = this.H, L = this.L, { s0, s1, D, far } = H, b = this.b, sh = this.sh;
    // стена: along — вдоль s или d; at — где внутренний край; out — наружу (+1/−1)
    const put = (Q, along, at, out, a0, a1, y0, y1, col, th = T, ins = 0) => { const c = at + out * (ins + th / 2), m = (a0 + a1) / 2, l = a1 - a0; if (l < 0.01 || y1 - y0 < 0.01) return; if (along) Q.box(m, FLOOR + y0, c, l, y1 - y0, th, col); else Q.box(c, FLOOR + y0, m, th, y1 - y0, l, col); };
    const plain = (along, at, out, a0, a1, isFar) => {
      put(b, along, at, out, a0, a1, -0.05, 1.0, L.panel); put(b, along, at, -out, a0, a1, 0.0, 0.12, shade(L.panel, 0.7), 0.03); // панель и плинтус
      const Q = isFar ? b : sh; put(isFar ? b : sh, along, at, -out, a0, a1, 0.97, 1.05, L.trim, 0.035);
      put(Q, along, at, out, a0, a1, 1.0, HT, L.wall); put(Q, along, at, -out, a0, a1, HT - 0.2, HT - 0.04, L.trim, 0.06);
      if (!isFar) put(this.capb, along, at, out, a0, a1, 1.0, 1.07, C.cap, T + 0.04, -0.02);
    };
    // стены стоят внутри дома: внутренний край комнаты — на толщину внутрь
    const i0 = s0 + T, i1 = s1 - T, iD = D - T;
    plain(false, i1, 1, 0, D, far.p); plain(false, i0, -1, 0, D, far.m); plain(true, iD, 1, s0, s1, far.back);
    this.wallCol(s1 - T / 2, 0, s1 - T / 2, D); this.wallCol(s0 + T / 2, 0, s0 + T / 2, D); this.wallCol(s0, D - T / 2, s1, D - T / 2);
    // фасад: дверь, по сторонам — витрины от 0,55 до 2,65 м
    const Q = far.front ? b : sh, gQ = far.front ? this.gl : this.glS, at = T, fr = shade(L.panel, 0.62);
    for (const [a0, a1] of [[s0, -GAP], [GAP, s1]]) {
      const l = a1 - a0; this.wallCol(a0, T / 2, a1, T / 2);
      put(b, true, at, -1, a0, a1, -0.05, 0.55, L.panel); put(Q, true, at, -1, a0, a1, 2.65, HT, L.wall); put(b, true, at, 1, a0, a1, 0.52, 0.6, L.trim, 0.1); // подоконник
      if (!far.front) put(this.capb, true, at, -1, a0, a1, 0.55, 0.62, C.cap, T + 0.04, -0.02);
      const p0 = a0 < 0 ? 0.32 : 0.16, p1 = a0 < 0 ? 0.16 : 0.32; put(Q, true, at, -1, a0, a0 + p0, 0.55, 2.65, L.wall); put(Q, true, at, -1, a1 - p1, a1, 0.55, 2.65, L.wall);
      const w0 = a0 + p0, w1 = a1 - p1, nw = Math.max(1, Math.round((w1 - w0) / 1.7)); if (w1 - w0 < 0.4) { put(Q, true, at, -1, w0, w1, 0.55, 2.65, L.wall); continue; }
      gQ.box((w0 + w1) / 2, FLOOR + 0.6, T * 0.5, w1 - w0, 2.02, 0.02, 0xcfeff5); for (let k = 0; k <= nw; k++) Q.box(w0 + (w1 - w0) * k / nw, FLOOR + 0.55, T * 0.5, 0.07, 2.1, 0.09, fr); Q.box((w0 + w1) / 2, FLOOR + 2.58, T * 0.5, w1 - w0, 0.08, 0.1, fr); Q.box((w0 + w1) / 2, FLOOR + 1.98, T * 0.5, w1 - w0, 0.05, 0.07, fr); void l;
    }
    put(Q, true, at, -1, -GAP, GAP, 2.65, HT, L.wall); put(Q, true, at, 1, s0, s1, HT - 0.2, HT - 0.04, L.trim, 0.06);
    // дверь: косяки, перемычка и две створки, открытые наружу
    for (const sg of [-1, 1]) { (far.front ? b : sh).box(sg * (GAP + 0.04), FLOOR, T / 2, 0.1, 2.65, T + 0.08, fr); if (!far.front) b.box(sg * (GAP + 0.04), FLOOR, T / 2, 0.1, 1.0, T + 0.08, fr);
      const m = new THREE.Matrix4().makeRotationY(sg * -1.25); m.setPosition(sg * GAP, 0, 0); b.push(m); this.gl.push(m); const w = 0.88; for (const [y, h] of [[0, 0.16], [2.3, 0.12], [1.02, 0.06]]) b.box(-sg * w / 2, FLOOR + y, 0, w, h, 0.05, fr); for (const e of [0.03, w - 0.03]) b.box(-sg * e, FLOOR, 0, 0.07, 2.42, 0.055, fr); b.box(-sg * (w - 0.12), FLOOR + 0.95, 0.05, 0.03, 0.36, 0.05, C.gold); this.gl.box(-sg * w / 2, FLOOR + 0.16, 0, w - 0.12, 2.14, 0.015, 0xcfeff5); b.pop(); this.gl.pop(); }
    b.box(0, FLOOR - 0.01, 0.95, 1.5, 0.025, 1.0, shade(L.panel, 0.55)); b.box(0, FLOOR, 0.95, 1.34, 0.025, 0.84, shade(L.panel, 0.8)); // коврик
    // потолок — только для вида «Сзади»
    const under = (a, c, p, q, y, col) => sh.qn([a, y, c], [p, y, c], [p, y, q], [a, y, q], 0, -1, 0, col); // коробка снизу без грани: потолок и балки видно как раз снизу
    sh.box((s0 + s1) / 2, FLOOR + HT, D / 2, s1 - s0, 0.12, D, L.ceil); under(s0, 0, s1, D, FLOOR + HT - 0.002, L.ceil); for (let k = 1; k < 4; k++) { const z = D * k / 4; sh.box((s0 + s1) / 2, FLOOR + HT - 0.1, z, s1 - s0 - 2 * T, 0.1, 0.12, shade(L.ceil, 0.92)); under(s0 + T, z - 0.06, s1 - T, z + 0.06, FLOOR + HT - 0.102, shade(L.ceil, 0.88)); }
    this.house();
  }
  // остаток дома: стена-разрез над комнатой и по бокам, а там, где дом убран до края, — пол соседних комнат и низкие стенки
  house() {
    const H = this.H, b = this.b, { s0, s1, D, far, h0, h1, dep, Hw } = H, col = H.col || 0xe8c8b8, slab = 0xd8ccd4, wall = shade(col, 0.94), nf = Math.max(1, Math.round((Hw - HT) / 3.4)), fh = (Hw - 0.1 - HT) / nf, tone = [0xffdfc8, 0xd8ecf0, 0xf6d8e4, 0xe6e8c8, 0xe4dcf4];
    // разрезанные этажи: обои у каждого свои, между ними — перекрытия
    const sect = (along, at, out, a0, a1) => { const m = (a0 + a1) / 2, l = a1 - a0; if (l < 0.05) return; for (let i = 0; i < nf; i++) { const y = FLOOR + HT + i * fh, c = tone[(H.seed + i + (along ? 0 : 2)) % 5]; for (const [yy, h, cc, o] of [[y, 0.28, C.cap, 0.06], [y + 0.28, fh - 0.28, c, 0]]) { if (along) b.box(m, yy, at + out * (0.05 + o / 2), l, h, 0.1 + o, cc); else b.box(at + out * (0.05 + o / 2), yy, m, 0.1 + o, h, l, cc); } } const yt = FLOOR + Hw - 0.1; if (along) b.box(m, yt, at + 0.08 * out, l, 0.16, 0.2, C.cap); else b.box(at + 0.08 * out, yt, m, 0.2, 0.16, l, C.cap); };
    const cs0 = Math.max(H.cut[0], h0), cs1 = Math.min(H.cut[2], h1), cd = Math.min(H.cut[3], dep);
    if (far.back) sect(true, D, 0, cs0, cs1); if (far.p) sect(false, s1, 0, 0, cd); if (far.m) sect(false, s0, 0, 0, cd);
    const room = (x0, d0, x1, d1) => { if (x1 - x0 < 0.3 || d1 - d0 < 0.3) return; b.box2(x0, FLOOR - 0.06, d0, x1, FLOOR - 0.01, d1, slab); const w = 0.16, h = 0.62, e = (a, c, p, q) => { b.box2(a, FLOOR - 0.02, c, p, FLOOR + h, q, wall); this.capb.box2(a - 0.01, FLOOR + h, c - 0.01, p + 0.01, FLOOR + h + 0.05, q + 0.01, C.cap); }; e(x0, d0, x1, d0 + w); e(x0, d1 - w, x1, d1); e(x0, d0 + w, x0 + w, d1 - w); e(x1 - w, d0 + w, x1, d1 - w); if (x1 - x0 > 8) { const m = (x0 + x1) / 2; e(m - w / 2, d0 + w, m + w / 2, d1 - w); } if (d1 - d0 > 9) { const m = (d0 + d1) / 2; e(x0 + w, m - w / 2, x1 - w, m + w / 2); } };
    if (!far.m) room(h0, 0, s0, cd); if (!far.p) room(s1, 0, h1, cd); if (!far.back) room(s0, D, s1, dep);
    // за стенами комнаты никто не ходит: там дом
    const E = H.W, B = (a, c, p, q) => { if (p - a < 0.2 || q - c < 0.2) return; const m0 = Math.min(p - a, q - c) / 2, x = (a + p) / 2, z = (c + q) / 2, A = p - a > q - c ? [a + m0, z, p - m0, z] : [x, c + m0, x, q - m0], u = E(A[0], A[1]), v = E(A[2], A[3]); this.cols.push(['seg', u[0], u[1], v[0], v[1], m0, 'wall']); };
    B(h0, 0, s0, dep); B(s1, 0, h1, dep); B(s0, D, s1, dep);
  }

  // ---------- мебель ----------
  // прилавок вдоль x: низ, столешница, цоколь; lip — выступ столешницы
  counter(x0, x1, d, o = {}) {
    const h = o.h || 1.02, dp = o.dp || 0.62, m = (x0 + x1) / 2, w = x1 - x0, front = o.front || this.L.panel, top = o.top || C.woodL; this.box(m, 0.08, d, w, h - 0.08, dp, front); this.box(m, 0, d, w - 0.06, 0.08, dp - 0.1, C.black); this.box(m, h, d, w + 0.08, 0.06, dp + 0.12, top);
    const n = Math.max(2, Math.round(w / 0.75)); for (let k = 0; k < n; k++) this.box(x0 + (k + 0.5) * w / n, 0.2, d - dp / 2 - 0.012, w / n - 0.12, h - 0.36, 0.024, shade(front, k % 2 ? 1.12 : 1.05)); this.box(m, h - 0.1, d - dp / 2 - 0.02, w, 0.05, 0.03, o.trim || this.L.trim); this.block(x0, d - dp / 2, x1, d + dp / 2);
  }
  // прилавок вдоль d (стенка x)
  counterD(x, d0, d1, o = {}) { const sd = o.side || -1; const h = o.h || 1.02, dp = o.dp || 0.62, m = (d0 + d1) / 2, w = d1 - d0, front = o.front || this.L.panel; this.box(x, 0.08, m, dp, h - 0.08, w, front); this.box(x, 0, m, dp - 0.1, 0.08, w - 0.06, C.black); this.box(x, h, m, dp + 0.12, 0.06, w + 0.08, o.top || C.woodL); this.box(x + sd * (dp / 2 + 0.02), h - 0.1, m, 0.03, 0.05, w, o.trim || this.L.trim); const n = Math.max(2, Math.round(w / 0.75)); for (let k = 0; k < n; k++) this.box(x + sd * (dp / 2 + 0.012), 0.2, d0 + (k + 0.5) * w / n, 0.024, h - 0.36, w / n - 0.12, shade(front, k % 2 ? 1.12 : 1.05)); this.block(x - dp / 2, d0, x + dp / 2, d1); }
  register(x, d, h = 1.08, fd = -1) { this.box(x, h, d, 0.42, 0.16, 0.38, 0x3a3440); this.box(x, h + 0.16, d - fd * 0.08, 0.4, 0.16, 0.2, 0x3a3440); this.box(x, h + 0.2, d - fd * 0.08 + fd * 0.105, 0.3, 0.08, 0.012, 0x7af0b0, { g: GL(0.7) }); for (let i = 0; i < 6; i++) this.box(x - 0.12 + (i % 3) * 0.12, h + 0.16, d - fd * -0.1 + (i > 2 ? 0.06 : 0), 0.07, 0.02, 0.045, i % 2 ? C.cream : 0xff8a5a); }
  stool(x, d, col = 0xe8405a, h = 0.72) { this.cyl(x, 0, d, 0.2, 0.17, 0.04, 16, C.chrome); this.cyl(x, 0.04, d, 0.035, 0.035, h - 0.12, 8, C.chrome); this.cyl(x, h - 0.1, d, 0.18, 0.21, 0.05, 16, C.chrome); this.cyl(x, h - 0.05, d, 0.21, 0.19, 0.08, 16, col); this.cyl(x, h * 0.36, d, 0.15, 0.15, 0.025, 14, C.chrome); }
  chair(x, d, fx, fd, col = 0xffc94a) { const m = new THREE.Matrix4().makeRotationY(Math.atan2(this.s(fx), fd)); m.setPosition(this.s(x), 0, d); const b = this.b; b.push(m); b.box(0, FLOOR + 0.43, 0, 0.42, 0.05, 0.42, col); for (const [a, c] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) b.cyl(a * 0.17, FLOOR, c * 0.17, 0.018, 0.022, 0.43, 6, C.chrome); for (const a of [-1, 1]) b.cyl(a * 0.17, FLOOR + 0.48, -0.19, 0.018, 0.018, 0.42, 6, C.chrome); b.box(0, FLOOR + 0.66, -0.2, 0.42, 0.26, 0.04, col); b.pop(); }
  table(x, d, r = 0.42, col = C.cream, rim = C.chrome) { this.cyl(x, 0, d, 0.26, 0.2, 0.04, 18, C.black); this.cyl(x, 0.04, d, 0.04, 0.04, 0.68, 8, C.steelD); this.cyl(x, 0.72, d, r, r, 0.035, 26, rim); this.cyl(x, 0.752, d, r - 0.02, r - 0.02, 0.012, 26, col); this.round(x, d, r * 0.75); }
  cup(x, d, y = 0.765, col = 0xffffff) { this.cyl(x, y, d, 0.075, 0.075, 0.012, 14, col); this.cyl(x, y + 0.012, d, 0.028, 0.045, 0.06, 12, col); this.cyl(x, y + 0.066, d, 0.04, 0.04, 0.004, 12, 0x5a3020); }
  plateFood(x, d, y = 0.765, col = 0xe0983a) { this.cyl(x, y, d, 0.1, 0.13, 0.016, 16, 0xffffff); this.ball(x - 0.02, y + 0.035, d, 0.055, col); this.ball(x + 0.05, y + 0.03, d + 0.03, 0.035, 0x5cc05a); }
  // диван закусочной: сиденье и спинка вдоль x, лицом к fd
  booth(x, d, w, fd, col) { this.box(x, 0, d, w, 0.18, 0.5, C.black); this.box(x, 0.18, d, w, 0.3, 0.56, col); this.box(x, 0.46, d - fd * 0.26, w, 0.62, 0.13, col); this.box(x, 1.06, d - fd * 0.26, w + 0.04, 0.05, 0.17, C.chrome); const n = Math.round(w / 0.24); for (let k = 0; k < n; k++) this.box(x - w / 2 + (k + 0.5) * w / n, 0.52, d - fd * 0.19, w / n - 0.03, 0.5, 0.03, shade(col, k % 2 ? 1.1 : 1.16)); this.block(x - w / 2, d - 0.28, x + w / 2, d + 0.28, 'sofa'); }
  // лампа на шнуре: светится, под ней — круг света
  pendant(x, d, col = 0xff8a5a, y = 2.35, r = 0.24) { this.b.cyl(this.s(x), FLOOR + y + 0.2, d, 0.008, 0.008, HT - y - 0.2, 5, C.black); this.cyl(x, y, d, r, r * 0.34, 0.2, 18, col); this.cyl(x, y + 0.2, d, r * 0.34, r * 0.12, 0.05, 12, shade(col, 0.8)); this.cyl(x, y - 0.012, d, r * 0.9, r * 0.9, 0.02, 18, 0xfff0c8, { g: GL(1) }); this.lamps.push([this.s(x), d, 0xffd9a0]); }
  tube(x, d, l, along = true, col = 0xf4fbff) { const Q = this.sh; Q.box(this.s(x), FLOOR + HT - 0.13, d, along ? l : 0.22, 0.05, along ? 0.22 : l, C.steel); Q.box(this.s(x), FLOOR + HT - 0.16, d, along ? l - 0.1 : 0.12, 0.035, along ? 0.12 : l - 0.1, col, { g: GL(1) }); this.lamps.push([this.s(x), d, 0xe8f4ff]); }
  plant(x, d, k = 4, sc = 1.2) { const p = PROTO.plants && PROTO.plants[k]; if (p) this.b.stamp(p, this.s(x), FLOOR, d, x * 0.7 + d, sc); this.round(x, d, 0.34, 'pot'); }
  rug(x, d, w, dp, c0, c1) { this.box(x, 0.002, d, w, 0.012, dp, c0); this.box(x, 0.012, d, w - 0.24, 0.006, dp - 0.24, c1); this.box(x, 0.016, d, w - 0.36, 0.006, dp - 0.36, c0); }
  // полка на стене с товаром: лицом к fd (стена сзади); fill — чем заставить
  shelfW(...a) { this.onBack(() => this.shelfB(...a)); }
  shelfB(x, d, w, fd, ys, fill = 'cups', col = C.woodL) {
    const R = this.R; for (const y of ys) { this.box(x, y, d, w, 0.04, 0.26, col); for (const e of [-1, 1]) this.box(x + e * (w / 2 - 0.12), y - 0.14, d - fd * 0.06, 0.03, 0.14, 0.14, C.steelD);
      for (let u = -w / 2 + 0.12; u < w / 2 - 0.08;) {
        if (fill === 'bottles') { const c = R.pick([0x3a8a4a, 0x8a4a1a, 0xd9a03a, 0x4a9ad0, 0xd84a5a, 0xf0e6d0, 0x7a3a8a]), h = 0.2 + R() * 0.1, r = 0.034 + R() * 0.012; this.cyl(x + u, y + 0.04, d, r, r, h * 0.62, 9, c, { g: GL(0.16) }); this.cyl(x + u, y + 0.04 + h * 0.62, d, r, r * 0.36, h * 0.14, 9, c); this.cyl(x + u, y + 0.04 + h * 0.76, d, r * 0.36, r * 0.36, h * 0.24, 7, c); this.cyl(x + u, y + 0.04 + h * 0.2, d, r + 0.002, r + 0.002, h * 0.24, 9, C.cream); u += r * 2 + 0.035 + R() * 0.03; }
        else if (fill === 'cups') { const c = R.pick([0xffffff, 0x8fd8c4, 0xffc94a, 0xff9a8a]); this.cyl(x + u, y + 0.04, d, 0.04, 0.055, 0.085, 12, c); if (R() < 0.4) this.cyl(x + u, y + 0.125, d, 0.04, 0.055, 0.085, 12, c); u += 0.15 + R() * 0.05; }
        else if (fill === 'boxes') { const bw = 0.09 + R() * 0.09, h = 0.14 + R() * 0.13, c = R.pick([0xffffff, 0x4fb8a0, 0xff8a7a, 0x6a9ae0, 0xffd86a, 0xc8e8dc]); this.box(x + u + bw / 2, y + 0.04, d, bw, h, 0.12, c); this.box(x + u + bw / 2, y + 0.04 + h * 0.45, d + fd * 0.061, bw * 0.8, h * 0.28, 0.004, shade(c, 0.72)); u += bw + 0.03; }
        else { const bw = 0.16 + R() * 0.1, h = 0.1 + R() * 0.14; this.box(x + u + bw / 2, y + 0.04, d, bw, h, 0.18, R.pick([0x4a5a3a, 0x6a4a2a, 0x3a4a5a, 0x8a3a2a])); this.box(x + u + bw / 2, y + 0.04 + h * 0.3, d + fd * 0.091, bw * 0.86, h * 0.4, 0.004, 0xffd86a); u += bw + 0.05; }
      } }
  }
  // холодильник у стены: стеклянные двери, внутри светло
  fridge(x, d, n, fd = -1) { const w = 0.82 * n; this.box(x, 0, d, w, 2.15, 0.7, 0xe8eef2); this.box(x, 0.16, d + fd * 0.3, w - 0.1, 1.74, 0.12, 0xd8f4ff, { g: GL(0.42) }); this.box(x, 1.94, d + fd * 0.36, w, 0.2, 0.02, 0x2f8ad8, { g: GL(0.3) }); const R = this.R; for (let k = 0; k < n; k++) { const c = x - w / 2 + 0.41 + k * 0.82; for (let j = 0; j < 4; j++) { const y = 0.24 + j * 0.42; this.box(c, y - 0.025, d + fd * 0.37, 0.74, 0.02, 0.05, C.steel); for (let i = 0; i < 7; i++) { const q = R.pick([0xe8304a, 0x3a9ad8, 0x3ab06a, 0xffc93a, 0xff7a3a, 0xf4f0ea, 0x8a4ad8]); this.cyl(c - 0.31 + i * 0.103, y, d + fd * 0.38, 0.036, 0.036, 0.2 + (j % 2) * 0.05, 8, q, { g: GL(0.14) }); } } for (const e of [-0.4, 0.4]) this.box(c + e, 0.1, d + fd * 0.43, 0.04, 1.84, 0.04, C.steelD); this.box(c + 0.3, 0.9, d + fd * 0.47, 0.025, 0.4, 0.03, C.chrome); this.gl.box(this.s(c), FLOOR + 0.14, d + fd * 0.43, 0.76, 1.78, 0.012, 0xd8f4ff); } this.block(x - w / 2, d - 0.36, x + w / 2, d + 0.36, 'shelf'); }
}

// ---------- обстановка девяти лавок. x: дверь в нуле, комната шире в сторону +x; d — от двери вглубь ----------
const wallD = (k) => k.D - T - 0.012, wallB = (k) => k.bx - T - 0.012, wallA = (k) => -(k.a - T - 0.012); // лицо задней и боковых стен
const LAYOUT = {
  // Кофейня: витрина с выпечкой и кофемашиной, полки с чашками, доска с меню, столики у окна
  cafe(k) {
    const { a, bx, D } = k, cd = D - 1.9, c0 = 0.95; k.mod('sh-cafe', Math.min(c0, bx - 3.4), cd, 0, -1, 1.18); k.block(Math.min(c0, bx - 3.4) - 1.6, cd - 0.55, Math.min(c0, bx - 3.4) + 1.6, cd + 0.5);
    const r0 = Math.min(c0, bx - 3.4) + 1.6; k.counter(r0, Math.min(bx - 0.25, r0 + 1.75), cd, { front: 0x5fb8a4, top: C.woodL }); k.register(r0 + 0.5, cd); k.plateFood(r0 + 1.2, cd, 1.08, 0xd98a34);
    const mx = (bx - a) / 2; k.menu(mx - 0.2, wallD(k), 0, -1, 2.7, 1.75); k.shelfW(mx + 2.5 > bx - 0.9 ? bx - 1.1 : mx + 2.5, D - T - 0.14, 1.5, -1, [1.45, 1.95], 'cups'); k.shelfW(Math.max(-a + 1.05, mx - 2.6), D - T - 0.14, 1.4, -1, [1.45, 1.95], 'cups');
    k.neon('Coffee', bx - 1.9 > mx + 1.6 ? bx - 1.3 : mx + 1.7, wallD(k), 0, -1, 0.62, 2.55, '#ff7ab0', { script: true });
    k.person(r0 + 0.5, cd + 0.78, 0, -1, randomLook(rng(k.H.seed), { apron: 0x2f8f86, legs: 'pants', top: 0xfff6ea, bag: null, hat: null, glasses: false }), { role: 'seller' }); k.spot('counter', r0 + 0.45, cd - 0.85, 1.35);
    let i = 0; for (const [x, d] of [[bx - 1.15, 1.35], [bx - 1.15, 3.35], [bx - 3.0, 1.55]]) { if (x < 1.6) continue; k.table(x, d, 0.4, [C.cream, 0xffd3df, 0x8fd8c4][i % 3]); k.chair(x, d + 0.66, 0, -1, 0xff8a7a); k.chair(x, d - 0.66, 0, 1, 0xffc94a); k.cup(x - 0.12, d + 0.14); if (i !== 2) k.plateFood(x + 0.14, d - 0.1); k.pendant(x, d, [0xff8a5a, 0x5fb8a4, 0xffc94a][i % 3]); i++; }
    k.guest(bx - 1.15, 1.35 + 0.62, 0, -1, true); k.guest(bx - 1.15, 3.35 - 0.62, 0, 1, true); k.guest(bx - 1.15, 3.35 + 0.62, 0, -1, true); k.guest(Math.max(0.6, r0 - 1.2), cd - 1.0, 0, 1);
    k.pendant(r0 - 0.7, cd, 0xff8a5a); k.pendant(r0 + 0.9, cd, 0x5fb8a4); k.mod('oc-monstera', -a + 0.62, D - 0.75, 0.4, -1, 1); k.round(-a + 0.62, D - 0.75, 0.4, 'pot'); k.plant(-a + 0.6, 0.75, 4, 1.1);
    k.poster('cup', wallB(k), D * 0.42, -1, 0, 1.0, 1.5, !k.farX(1)); k.poster('sun', wallB(k), D * 0.62, -1, 0, 1.0, 1.5, !k.farX(1)); k.poster('flam', wallA(k), D * 0.5, 1, 0, 1.0, 1.5, !k.farX(-1));
  },
  // Закусочная: шахматный пол, стойка с высокими табуретами, красные диваны, музыкальный автомат
  diner(k) {
    const { a, bx, D } = k, cd = D - 1.95, c0 = -a + 1.3, c1 = bx - 1.9; k.counter(c0, c1, cd, { front: 0xd9384a, top: 0xf4f0ea, trim: C.chrome, h: 1.04 }); k.register(c0 + 0.6, cd);
    const n = Math.floor((c1 - c0 - 1.6) / 0.85); for (let i = 0; i < n; i++) { const x = c0 + 1.7 + i * 0.85; k.stool(x, cd - 0.72, 0xe8304a, 0.78); if (i % 2 === 0) { k.plateFood(x, cd - 0.08, 1.1, 0xe0983a); k.cyl(x + 0.2, 1.1, cd - 0.05, 0.04, 0.05, 0.16, 12, 0xe8304a); } }
    for (let i = 0; i < 3; i++) { const x = c0 + 1.2 + i * 1.5; if (x < c1 - 0.3) { k.cyl(x, 1.1, cd + 0.16, 0.035, 0.03, 0.15, 10, 0xd8303a); k.cyl(x + 0.1, 1.1, cd + 0.16, 0.035, 0.03, 0.15, 10, 0xffc93a); } }
    // окно кухни в задней стене: плита, вытяжка, свет
    const mx = (c0 + c1) / 2 + 0.7; k.onBack(() => { k.box(mx, 1.18, D - T - 0.03, 2.5, 0.08, 0.3, C.steel); k.box(mx, 1.26, D - T - 0.015, 2.4, 0.95, 0.02, 0x7a5a4a, { g: GL(0.3) }); for (const [x, y, w, c] of [[-0.8, 1.3, 0.5, 0x3a3440], [-0.2, 1.3, 0.36, 0x9aa4b0], [0.5, 1.3, 0.7, 0x4a4450]]) k.box(mx + x, y, D - T - 0.05, w, 0.3, 0.06, c); for (let i = 0; i < 5; i++) k.box(mx - 1.0 + i * 0.5, 2.06, D - T - 0.1, 0.14, 0.2, 0.012, C.cream); k.box(mx, 2.24, D - T - 0.05, 2.62, 0.09, 0.12, C.chrome); });
    k.menu(Math.max(-a + 1.55, mx - 2.75), wallD(k), 0, -1, 2.3, 1.55); k.neon('BURGERS & PIZZA', mx + 0.1, wallD(k), 0, -1, 0.46, 2.9, '#ff4f6a');
    k.person(c0 + 0.7, cd + 0.75, 0, -1, randomLook(rng(k.H.seed), { apron: 0xfff6ea, legs: 'pants', top: 0xd9384a, bag: null, hat: 'cap', hatCol: 0xfff6ea, glasses: false }), { role: 'seller' }); k.spot('counter', c0 + 0.6, cd - 0.95, 1.35);
    // диваны у стены +x: два стола
    let i = 0; for (const d of [1.35, 3.55]) { if (d + 1.0 > cd - 1.3) break; const x = bx - T - 0.85; k.booth(x, d - 0.72, 1.5, 1, 0xe8304a); k.booth(x, d + 0.72, 1.5, -1, 0xe8304a); k.box(x, 0, d, 0.1, 0.7, 0.1, C.steelD); k.box(x, 0.7, d, 1.3, 0.05, 0.62, 0xf4f0ea); k.box(x, 0.7, d, 1.34, 0.035, 0.66, C.chrome); k.block(x - 0.6, d - 0.28, x + 0.6, d + 0.28, 'table'); k.plateFood(x - 0.2, d - 0.14, 0.75, 0xffb43a); k.cyl(x + 0.2, 0.75, d + 0.1, 0.04, 0.05, 0.15, 12, 0x3ab0a0); k.pendant(x, d, 0xe8304a, 2.2, 0.28); k.guest(x - 0.25, d + 0.68, 0, -1, true); if (i) k.guest(x - 0.2, d - 0.68, 0, 1, true); i++; }
    k.mod('sh-juke', -a + 0.62, D * 0.42, 1, 0, 1.08); k.round(-a + 0.6, D * 0.42, 0.5, 'slot'); k.spot('juke', -a + 1.35, D * 0.42, 1.0); if (n > 2) k.guestStool(c0 + 1.7 + 0.85, cd - 0.72, 0, 1);
    k.poster('burger', wallA(k), D * 0.68, 1, 0, 0.95, 1.5, !k.farX(-1)); k.poster('soda', wallB(k), 1.35, -1, 0, 0.95, 1.55, !k.farX(1)); k.poster('sun', wallB(k), 3.55, -1, 0, 0.95, 1.55, !k.farX(1)); k.tube(0, D * 0.35, 2.6); k.tube((c0 + c1) / 2, cd, 3.2); k.plant(-a + 0.6, 0.75, 4, 1.05);
  },
  // Пластинки: ящики с дисками, стена обложек, прилавок с проигрывателем
  vinyl(k) {
    const { a, bx, D } = k; const cx = bx - 1.75; k.counterD(cx, D - 3.6, D - 1.0, { front: 0x6a3048, top: C.wood }); k.register(cx, D - 1.5);
    k.box(cx, 1.08, D - 2.9, 0.46, 0.09, 0.42, C.woodD); k.cyl(cx, 1.17, D - 2.9, 0.17, 0.17, 0.012, 26, 0x15101a); k.cyl(cx, 1.182, D - 2.9, 0.055, 0.055, 0.004, 14, 0xff4f9a); k.box(cx + 0.18, 1.18, D - 2.78, 0.02, 0.02, 0.24, C.chrome); // проигрыватель на прилавке
    k.person(cx + 0.72, D - 1.6, -1, 0, randomLook(rng(k.H.seed), { legs: 'pants', top: 0xf6b84a, bag: null, hat: null, glasses: true }), { role: 'seller' }); k.spot('counter', cx - 0.85, D - 1.7, 1.3); k.spot('listen', cx - 0.85, D - 3.1, 0.85);
    // ящики с пластинками: два ряда спинами друг к другу и один у стены
    const xs = Math.min(1.5, cx - 2.3); k.mod('sh-vinyl', xs, 3.0, 0, -1); k.mod('sh-vinyl', xs, 3.62, 0, 1); k.block(xs - 0.6, 2.75, xs + 0.6, 3.9, 'shelf'); k.mod('sh-vinyl', xs - 0.2, D - T - 0.32, 0, -1); k.block(xs - 0.85, D - 0.75, xs + 0.45, D - 0.1, 'shelf'); if (xs - 1.55 > -a + 0.7) { k.mod('sh-vinyl', xs - 1.5, D - T - 0.32, 0, -1); k.block(xs - 2.15, D - 0.75, xs - 0.85, D - 0.1, 'shelf'); }
    k.mod('sh-vinyl', bx - T - 0.32, 1.9, -1, 0); k.block(bx - 0.75, 1.3, bx - 0.1, 2.5, 'shelf');
    // обложки по дальней стене в два ряда
    const P = ['disc', 'band', 'grid', 'sun', 'flam', 'dress', 'game', 'cup']; let i = 0; for (let x = -a + 0.75; x < bx - 0.5; x += 0.74) for (const y of [1.55, 2.24]) k.poster(P[(i++ * 3 + k.H.seed) % 8], x, wallD(k), 0, -1, 0.6, y);
    k.neon('VINYL', wallB(k), D - 2.3, -1, 0, 0.66, 2.35, '#39e0e8', { near: !k.farX(1) }); k.poster('band', wallA(k), D * 0.36, 1, 0, 1.1, 1.5, !k.farX(-1)); k.poster('grid', wallA(k), D * 0.62, 1, 0, 1.1, 1.5, !k.farX(-1));
    k.rug(xs, 2.05, 1.9, 1.1, 0xe8703a, 0xf6e0b4); k.guest(xs + 0.2, 2.3, 0, 1); k.guest(xs - 0.5, D - 1.2, 0, 1); k.pendant(xs, 3.3, 0xf6b84a); k.pendant(cx, D - 2.3, 0xe8405a); k.pendant(bx - 1.4, 1.9, 0x39c0c8); k.plant(-a + 0.6, 0.75, 4, 1.1);
  },
  // Зал автоматов: два ряда вдоль стен, неон под потолком, прилавок с призами
  arcade(k) {
    const { a, bx, D } = k; let n = 0; const S = []; for (let d = 1.5; d < D - 2.4; d += 1.02) { S.push([bx - T - 0.55, d, -1, 0]); } for (let d = 2.4; d < D - 0.9; d += 1.02) S.push([-a + T + 0.55, d, 1, 0]); if (bx > 4.4) for (const x of [bx - 3.3, bx - 2.32]) S.push([x, 3.6, 0, -1]);
    for (const [x, d, fx, fd] of S) { k.mod('sh-arcade', x, d, fx, fd); if (fx) k.block(x - 0.42, d - 0.46, x + 0.42, d + 0.46, 'slot'); else k.block(x - 0.46, d - 0.42, x + 0.46, d + 0.42, 'slot'); n++; }
    k.spot('game', bx - T - 1.5, 2.0, 1.15); const g0 = S.filter(q => q[2] < 0); k.guest(bx - T - 1.35, g0[Math.min(3, g0.length - 1)][1], 1, 0); if (bx > 4.4) k.guest(bx - 3.3, 2.75, 0, 1); k.guest(-a + T + 1.4, 3.45, -1, 0);
    const c0 = Math.max(0.2, bx - 5.2), c1 = bx - 0.9, cd = D - 1.55; k.counter(c0, c1, cd, { front: 0x3a2272, top: 0x1c1440, trim: 0xff4fa8 }); k.gl.box(k.s((c0 + c1) / 2), FLOOR + 1.08, cd, c1 - c0, 0.26, 0.5, 0xcfeff5); k.register(c0 + 0.45, cd, 1.08); const R = k.R; for (let x = c0 + 1.0; x < c1 - 0.2; x += 0.3) { const c = R.pick([0xff4fa8, 0x39e0e8, 0xffd84a, 0x8a5cff, 0x5cf08a]); if (R() < 0.5) { k.ball(x, 1.16, cd, 0.08, c); k.ball(x, 1.27, cd, 0.055, c); } else k.box(x, 1.08, cd, 0.16, 0.16, 0.16, c); }
    k.onBack(() => { for (const y of [1.55, 2.05]) { k.box((c0 + c1) / 2, y, D - T - 0.16, c1 - c0, 0.04, 0.3, 0x5a3a9a); for (let x = c0 + 0.25; x < c1 - 0.15; x += 0.42) { const c = R.pick([0xff8ab8, 0x7ae0e8, 0xffd84a, 0xb08aff, 0x8af0a8]); k.ball(x, y + 0.15, D - T - 0.16, 0.12, c); k.ball(x, y + 0.31, D - T - 0.18, 0.09, c); for (const e of [-1, 1]) k.ball(x + e * 0.07, y + 0.4, D - T - 0.16, 0.035, c); } } });
    k.person(c0 + 0.7, cd + 0.72, 0, -1, randomLook(rng(k.H.seed), { legs: 'pants', top: 0x39c0c8, bag: null, hat: 'cap', hatCol: 0xff4fa8, glasses: false }), { role: 'seller' }); k.spot('counter', c0 + 0.6, cd - 0.9, 1.15);
    // неоновые линии по стенам и под потолком
    const line = (x0, d0, x1, d1, y, c, near) => (near ? k.sh : k.b).tube([[k.s(x0), FLOOR + y, d0], [k.s(x1), FLOOR + y, d1]], 0.028, 6, c, { g: GL(1.1) }); for (const [y, c] of [[2.72, 0xff4fa8], [2.9, 0x39e0e8]]) { line(-a + T + 0.04, D - T - 0.05, bx - T - 0.04, D - T - 0.05, y, c, !k.H.far.back); line(bx - T - 0.05, T, bx - T - 0.05, D - T, y, c, !k.farX(1)); line(-a + T + 0.05, T, -a + T + 0.05, D - T, y, c, !k.farX(-1)); }
    k.neon('ARCADE', (bx - a) / 2 - 0.3, wallD(k), 0, -1, 0.62, 3.02 - 0.12, '#ffd84a'); k.poster('game', wallA(k), 1.35, 1, 0, 0.9, 1.5, !k.farX(-1)); for (let i = 0; i < 3; i++) k.lamps.push([k.s(-a + 1.6 + i * (bx + a - 3.2) / 2), D * 0.42, [0xff4fa8, 0x39c0ff, 0x9a5cff][i]]);
  },
  // Бутик: вешалки и манекены, круглый подиум с зеркалом, диван, стойка
  wear(k) {
    const { a, bx, D } = k, cx = bx - 1.5; k.counter(bx - 2.9, bx - 0.75, D - 1.55, { front: 0xffb0c8, top: 0xfff6ea, trim: C.gold }); k.register(bx - 1.2, D - 1.55); k.person(cx - 0.1, D - 0.85, 0, -1, randomLook(rng(k.H.seed), { cast: 'cashier', legs: 'dress', top: 0x3a1a34, hairLong: true, glasses: false, bag: null, hat: null }), { role: 'seller' }); k.spot('counter', cx - 0.4, D - 2.45, 1.25);
    // подиум и зеркало в золотой раме
    const px = Math.min(0.4, bx - 4.6), pd = D - 1.95; k.cyl(px, 0, pd, 0.95, 0.95, 0.07, 36, C.gold); k.cyl(px, 0.07, pd, 0.9, 0.9, 0.03, 36, 0xfff2f4); k.spot('style', px, pd, 1.25, { stand: [k.s(px), pd] });
    for (const [x, r] of [[-0.95, 0.55], [0, 0], [0.95, -0.55]]) { const m = new THREE.Matrix4().makeRotationY(k.s(r)); m.setPosition(k.s(px + x), 0, D - T - 0.14 - Math.abs(x) * 0.16); k.b.push(m); k.b.box(0, FLOOR + 0.12, 0, 0.92, 2.2, 0.05, C.gold); k.b.box(0, FLOOR + 0.18, -0.03, 0.8, 2.08, 0.02, 0xcfe4ee, { g: GL(0.1) }); k.b.box(-0.16, FLOOR + 0.5, -0.042, 0.1, 1.6, 0.004, 0xeaf6fb, { g: GL(0.12) }); k.b.pop(); }
    k.mod('sh-dress', bx - 1.15, 1.6, -0.5, -1, 1); k.round(bx - 1.15, 1.6, 0.75, 'shelf'); if (bx > 4.2) { k.mod('sh-dress', bx - 1.2, D * 0.52, -1, 0, 1); k.round(bx - 1.2, D * 0.52, 0.75, 'shelf'); }
    // вешало: дуга с рубашками
    for (const [x, d] of [[Math.min(2.2, bx - 2.6), 2.2], [-a + 0.75, D * 0.46]]) { const al = x > 0, R = k.R; for (const e of [-0.62, 0.62]) { k.cyl(al ? x + e : x, 0, al ? d : d + e, 0.14, 0.14, 0.03, 12, C.gold); k.cyl(al ? x + e : x, 0.03, al ? d : d + e, 0.018, 0.018, 1.4, 8, C.gold); } if (al) k.box(x, 1.42, d, 1.28, 0.03, 0.03, C.gold); else k.box(x, 1.42, d, 0.03, 0.03, 1.28, C.gold); for (let i = 0; i < 9; i++) { const u = -0.52 + i * 0.13, c = R.pick([0xff5f9a, 0x4fc8c0, 0xffd84a, 0xffffff, 0x8a6ae8, 0xff8a5a, 0x3a5ac8]), L = 0.55 + (i % 3) * 0.12; if (al) { k.box(x + u, 1.4 - L, d, 0.07, L, 0.4, c); k.box(x + u, 1.4 - L * 0.55, d, 0.074, 0.06, 0.41, shade(c, 0.8)); } else { k.box(x, 1.4 - L, d + u, 0.4, L, 0.07, c); k.box(x, 1.4 - L * 0.55, d + u, 0.41, 0.06, 0.074, shade(c, 0.8)); } } if (al) k.block(x - 0.68, d - 0.2, x + 0.68, d + 0.2, 'shelf'); else k.block(x - 0.2, d - 0.68, x + 0.2, d + 0.68, 'shelf'); }
    k.rug((px + 1.0) / 2 + 0.2, D * 0.44, 2.2, 1.5, 0xff8ab0, 0xfff2f4); k.neon('Moda', cx - 0.3, wallD(k), 0, -1, 0.85, 2.35, '#ff4f9a', { script: true }); k.poster('dress', wallA(k), D * 0.72, 1, 0, 1.1, 1.5, !k.farX(-1)); k.poster('flam', wallB(k), D * 0.3, -1, 0, 1.0, 1.7, !k.farX(1)); k.poster('dress', wallB(k), D * 0.66, -1, 0, 1.0, 1.7, !k.farX(1));
    k.shelfW(cx + 0.1, D - T - 0.14, 1.5, -1, [1.2, 1.6], 'boxes', C.gold); k.guest(Math.min(2.2, bx - 2.6), 2.85, 0, -1); for (const [x, d] of [[px, pd - 0.2], [cx, D - 1.6], [bx - 1.4, 1.9]]) k.pendant(x, d, C.gold, 2.6, 0.2); k.plant(-a + 0.6, 0.75, 5, 1.1); k.plant(-a + 0.6, D - 0.7, 4, 1.3);
  },
  // Оружейная: стена со стволами, стеклянный прилавок, ящики патронов, мишени
  guns(k) {
    const { a, bx, D } = k, cd = D - 1.85, c0 = -a + 0.9, c1 = bx - 0.25; k.counter(c0, c1, cd, { front: 0x4a2f24, top: 0x2a2024, trim: 0xffc94a, h: 0.98, dp: 0.7 }); k.gl.box(k.s((c0 + c1) / 2 + 0.6), FLOOR + 1.04, cd, c1 - c0 - 1.6, 0.18, 0.6, 0xcfeff5);
    for (let x = c0 + 1.7; x < c1 - 0.3; x += 0.55) { k.box(x, 1.045, cd, 0.4, 0.012, 0.3, 0x8a2a3a); k.box(x, 1.06, cd - 0.02, 0.24, 0.035, 0.05, C.black); k.box(x - 0.08, 1.06, cd + 0.05, 0.05, 0.035, 0.12, 0x3a3034); }
    k.register(c0 + 0.45, cd, 1.04); const m = (bx - a) / 2; for (const x of [m - 1.15, m + 1.15]) k.mod('sh-guns', x, D - T - 0.32, 0, -1); k.block(m - 2.1, D - 0.7, m + 2.1, D, 'shelf');
    k.person(c0 + 1.1, cd + 0.72, 0, -1, randomLook(rng(k.H.seed), { apron: 0x5a4a2a, legs: 'pants', top: 0x8a3a2a, bag: null, hat: 'cap', hatCol: 0x4a5a3a, glasses: false, beard: true }), { role: 'seller' }); k.spot('counter', c0 + 1.1, cd - 0.95, 1.6);
    k.neon('AMMO', m, wallD(k), 0, -1, 0.5, 2.85, '#ffb43a'); for (const [x, d, r] of [[bx - 0.75, 1.0, 0.3], [bx - 0.8, 2.0, -0.2]]) { k.mod('pp-boxes', x, d, r, -1, 0.95); k.round(x, d, 0.5, 'crate'); }
    // ящики с патронами
    for (const [x, d, y] of [[bx - 0.7, 3.1, 0], [bx - 0.7, 3.75, 0], [bx - 0.72, 3.4, 0.36]]) { k.box(x, y, d, 0.7, 0.34, 0.55, 0x5a6a3a); k.box(x, y + 0.27, d, 0.72, 0.03, 0.57, 0x3a4a2a); k.box(x - 0.352, y + 0.1, d, 0.006, 0.12, 0.34, 0xffd86a); } k.block(bx - 1.08, 2.8, bx - 0.3, 4.05, 'crate');
    k.poster('target', wallB(k), D * 0.3, -1, 0, 1.1, 1.45, !k.farX(1)); k.poster('range', wallB(k), D * 0.52, -1, 0, 1.0, 1.5, !k.farX(1)); k.poster('target', wallA(k), D * 0.3, 1, 0, 1.1, 1.4, !k.farX(-1)); k.poster('wanted', wallA(k), D * 0.52, 1, 0, 0.95, 1.5, !k.farX(-1)); k.shelfW(-a + 1.1, D - T - 0.14, 1.2, -1, [1.3, 1.75, 2.2], 'ammo', C.woodD);
    k.guest(Math.min(2.3, bx - 1.9), cd - 1.0, 0, 1); k.pendant(c0 + 1.2, cd, 0x3a5a4a, 2.4, 0.26); k.pendant((c0 + c1) / 2 + 0.6, cd, 0x3a5a4a, 2.4, 0.26); k.pendant(1.2, 2.2, 0x3a5a4a, 2.5, 0.26); k.rug(0.6, 2.7, 2.2, 1.4, 0x7a2a2a, 0xd9b070);
  },
  // Аптека: белый прилавок, стеллажи с коробками, зелёный крест
  pharm(k) {
    const { a, bx, D } = k, cd = D - 1.75, c0 = Math.max(-a + 1.2, 0.1), c1 = bx - 0.9; k.counter(c0, c1, cd, { front: 0xffffff, top: 0x7fd0ae, trim: 0x38a878 }); k.register(c0 + 0.6, cd); for (let i = 0; i < 4; i++) k.cyl(c0 + 1.5 + i * 0.22, 1.08, cd, 0.05, 0.05, 0.14, 12, [0xe8703a, 0x4fb8e0, 0xe8405a, 0x7a5ac8][i]);
    const m = (c0 + c1) / 2; k.shelfW(m, D - T - 0.14, c1 - c0 - 0.2, -1, [0.55, 1.0, 1.45, 1.9], 'boxes', 0xffffff); k.neon('✚', Math.max(-a + 0.8, c0 - 0.75), wallD(k), 0, -1, 1.0, 1.9, '#4cffa8'); k.menu(m, wallD(k), 0, -1, 1.9, 2.32);
    k.person(c0 + 0.8, cd + 0.7, 0, -1, randomLook(rng(k.H.seed), { cast: 'teller', legs: 'pants', top: 0xffffff, bottom: 0x7fb8a8, bag: null, hat: null, glasses: true }), { role: 'seller' }); k.spot('counter', c0 + 0.7, cd - 0.9, 1.35);
    const x0 = Math.min(1.9, bx - 2.4); k.mod('sh-shelf', x0, 2.9, 0, -1); k.mod('sh-shelf', x0, 3.42, 0, 1); k.block(x0 - 0.8, 2.6, x0 + 0.8, 3.75, 'shelf'); k.mod('sh-shelf', bx - T - 0.3, 1.8, -1, 0); k.block(bx - 0.75, 1.0, bx - 0.1, 2.6, 'shelf');
    k.box(-a + 0.62, 0, D * 0.55, 0.5, 0.12, 0.5, C.steel); k.box(-a + 0.62, 0.12, D * 0.55 + 0.18, 0.08, 1.3, 0.08, C.steel); k.box(-a + 0.62, 1.4, D * 0.55 + 0.16, 0.34, 0.26, 0.08, 0xffffff); k.round(-a + 0.62, D * 0.55, 0.32, 'post'); // весы
    k.poster('cross', wallA(k), D * 0.34, 1, 0, 1.0, 1.5, !k.farX(-1)); k.poster('pills', wallB(k), D * 0.55, -1, 0, 1.0, 1.5, !k.farX(1)); k.poster('pills', wallA(k), D * 0.76, 1, 0, 0.9, 1.5, !k.farX(-1)); k.tube(1.0, D * 0.3, 2.6); k.tube(m, D * 0.62, 2.6); k.plant(-a + 0.55, 0.75, 4, 1.05); k.guest(x0 - 0.2, 2.1, 0, 1); k.guest(Math.min(c0 + 2.2, c1 - 0.4), cd - 0.95, 0, 1);
  },
  // «24 часа»: стеллажи рядами, холодильники, автомат, лотерея у кассы
  market(k) {
    const { a, bx, D } = k; const cx = -a + 1.05; k.counterD(cx, 2.7, 4.9, { side: 1, front: 0x3a6ad0, top: 0xf4f0ea, trim: 0xffd23a });
    k.register(cx, 3.2, 1.08); k.box(cx, 1.08, 4.3, 0.4, 0.42, 0.34, 0xffd23a); k.box(cx + 0.202, 1.12, 4.3, 0.006, 0.34, 0.28, 0xe8304a); for (let i = 0; i < 4; i++) k.box(cx + 0.1, 1.08, 3.65 + i * 0.1, 0.16, 0.1, 0.07, [0xe8304a, 0x3ab06a, 0xffc93a, 0x8a4ad8][i]);
    k.person(cx - 0.68, 3.45, 1, 0, randomLook(rng(k.H.seed), { apron: 0x3a6ad0, legs: 'pants', top: 0xffd23a, bag: null, hat: 'cap', hatCol: 0x3a6ad0, glasses: false }), { role: 'seller' }); k.spot('counter', cx + 0.95, 3.5, 1.3);
    const nf = Math.max(2, Math.min(5, Math.floor((bx + a - 2.6) / 0.82))); k.fridge(bx - T - 0.05 - nf * 0.41, D - T - 0.36, nf); const rows = bx > 5 ? [bx - 3.9, bx - 1.9] : [bx - 1.9];
    for (const x of rows) for (const d of [2.6, 4.5]) { k.mod('sh-shelf', x - 0.27, d, -1, 0); k.mod('sh-shelf', x + 0.27, d, 1, 0); k.block(x - 0.55, d - 0.8, x + 0.55, d + 0.8, 'shelf'); }
    k.mod('pp-fruit', Math.min(1.75, rows[0] - 1.3), 1.0, 0, -1, 0.95); k.round(Math.min(1.75, rows[0] - 1.3), 1.0, 0.55, 'crate'); k.mod('dt-vending', -a + 0.72, D - T - 0.45, 0, -1); k.block(-a + 0.1, D - 1.0, -a + 1.35, D - 0.1, 'slot'); k.spot('vend', -a + 0.75, D - 1.75, 0.9);
    k.neon('24 H', wallA(k), 3.8, 1, 0, 0.8, 2.3, '#ffe14a', { near: !k.farX(-1) }); k.poster('lotto', wallA(k), 5.55, 1, 0, 0.95, 1.45, !k.farX(-1)); k.poster('soda', wallA(k), 1.5, 1, 0, 1.0, 1.5, !k.farX(-1)); k.poster('burger', wallB(k), 1.6, -1, 0, 1.0, 1.5, !k.farX(1)); k.poster('soda', wallB(k), 3.6, -1, 0, 1.0, 1.6, !k.farX(1)); k.menu(Math.max(0.6, -a + 2.6), wallD(k), 0, -1, 1.9, 2.35);
    for (const d of [2.0, 4.6]) { k.tube(0.9, d, 2.8); k.tube(bx - 2.2, d, 2.8); } k.guest(rows[0] - 1.05, 4.6, 1, 0); k.guest(bx - 1.8, D - 1.75, 0, 1);
  },
  // Бар: длинная стойка, подсвеченные бутылки, бильярд, музыкальный автомат
  bar(k) {
    const { a, bx, D } = k, cd = D - 1.95, c0 = -a + 1.2, c1 = bx - 0.9; k.counter(c0, c1, cd, { front: 0x4a2218, top: 0x2a1410, trim: 0xe0a04a, h: 1.08, dp: 0.66 }); k.box((c0 + c1) / 2, 0.22, cd - 0.46, c1 - c0, 0.04, 0.04, C.gold);
    const m = (c0 + c1) / 2, w = Math.min(4.4, c1 - c0 - 0.4); k.shelfW(m, D - T - 0.16, w, -1, [0.95, 1.4, 1.85], 'bottles', C.woodD); k.onBack(() => { k.box(m, 0.9, D - T - 0.02, w + 0.2, 1.7, 0.03, 0xffb45a, { g: GL(0.34) }); for (const e of [-1, 1]) k.box(m + e * (w / 2 + 0.12), 0, D - T - 0.16, 0.14, 2.7, 0.32, C.woodD); k.box(m, 2.62, D - T - 0.16, w + 0.4, 0.14, 0.36, C.woodD); });
    for (let i = 0; i < 4; i++) k.cyl(c0 + 1.0 + i * 0.16, 1.14, cd + 0.1, 0.03, 0.05, 0.16, 12, 0xe8f4ff); k.cyl(c0 + 2.2, 1.14, cd + 0.05, 0.05, 0.05, 0.4, 10, C.gold); for (const e of [-0.1, 0, 0.1]) k.box(c0 + 2.2 + e, 1.42, cd - 0.06, 0.03, 0.16, 0.03, [0xe8405a, C.cream, 0x3ab06a][Math.round(e * 10) + 1]);
    const n = Math.floor((c1 - c0 - 1.2) / 0.95); for (let i = 0; i < n; i++) k.stool(c0 + 1.5 + i * 0.95, cd - 0.74, 0x8a2a3a, 0.8); if (n > 2) k.guestStool(c0 + 1.5 + 0.95 * 2, cd - 0.74, 0, 1); if (n > 4) k.guestStool(c0 + 1.5 + 0.95 * 3, cd - 0.74, 0, 1);
    k.person(c0 + 0.8, cd + 0.76, 0, -1, randomLook(rng(k.H.seed), { apron: 0x2a1a24, legs: 'pants', top: 0xfff6ea, bag: null, hat: null, glasses: false, beard: true }), { role: 'seller' }); k.spot('counter', c0 + 0.7, cd - 0.95, 1.3);
    // бильярд
    const x = bx - 2.0, d = 2.55; k.box(x, 0.66, d, 2.3, 0.2, 1.3, C.wood); k.box(x, 0.85, d, 2.06, 0.03, 1.06, 0x1f8a5a); for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { k.box(x + u * 1.0, 0, d + v * 0.5, 0.16, 0.66, 0.16, C.woodD); k.cyl(x + u * 1.0, 0.875, d + v * 0.5, 0.065, 0.065, 0.012, 14, 0x120c10); } for (let i = 0; i < 9; i++) k.ball(x + 0.45 + (i % 3) * 0.085, 0.92, d - 0.12 + Math.floor(i / 3) * 0.085, 0.038, [0xffd23a, 0x2a5ad8, 0xe8304a, 0x6a2a8a, 0xff7a2a, 0x1f8a4a, 0x8a2a2a, 0x151015, 0xffc93a][i]); k.ball(x - 0.55, 0.92, d + 0.05, 0.038, 0xffffff); k.block(x - 1.15, d - 0.65, x + 1.15, d + 0.65, 'table');
    k.box(x, 2.1, d, 1.5, 0.16, 0.36, 0x1f6a4a); k.box(x, 2.085, d, 1.4, 0.03, 0.28, 0xfff0c0, { g: GL(1) }); k.b.box(k.s(x), FLOOR + 2.26, d, 0.02, HT - 2.26, 0.02, C.gold); k.lamps.push([k.s(x), d, 0xffe0a0]); k.guest(x - 1.55, d + 0.3, 1, 0);
    k.mod('sh-juke', -a + 0.62, D * 0.4, 1, 0, 1.08); k.round(-a + 0.6, D * 0.4, 0.5, 'slot'); k.spot('juke', -a + 1.35, D * 0.4, 1.0); k.neon('Sunset Bar', m, wallD(k), 0, -1, 0.56, 3.12, '#ff6ab0', { script: true }); k.poster('sun', wallB(k), D * 0.34, -1, 0, 1.0, 1.5, !k.farX(1)); k.poster('band', wallB(k), D * 0.55, -1, 0, 1.0, 1.5, !k.farX(1)); k.poster('wanted', wallA(k), D * 0.66, 1, 0, 0.95, 1.5, !k.farX(-1));
    for (let q = 0; q < 3; q++) k.pendant(c0 + 1.0 + q * (c1 - c0 - 2) / 2, cd, 0xe0a04a, 2.35, 0.2); k.plant(-a + 0.6, 0.75, 4, 1.1);
  },
};
// гости лавки: стоят у полок или сидят за столом (sit); кто именно — от номера лавки и от часа
Room.prototype.guest = function (x, d, fx, fd, sit = false) { this.person(x, d, fx, fd, null, { role: 'guest', sit }); };
Room.prototype.guestStool = function (x, d, fx, fd) { this.person(x, d, fx, fd, null, { role: 'guest', sit: true, y: 0.28 }); };

// ---------- лавки в игре ----------
export class Shops {
  constructor(game) {
    this.g = game; this.list = []; this.cur = null; this.go = null; this.t = 0; this.rob = null; this.stats = { entered: 0, robbed: 0 }; this.off = false;
    for (const o of FACE.shops) { const H = shopFrame(o); if (H) this.list.push(H); }
    this.mat = game.halls.mat; this.depth = game.halls.depth;
    this.glassMat = new THREE.MeshBasicMaterial({ color: 0xd8f6ff, transparent: true, opacity: 0.14, depthWrite: false });
    this.signs(); this.nearH = null; this.nearSpot = null;
  }
  // таблички «Открыто» и «Закрыто» у дверей, в которые можно войти: один вызов на все
  signs() {
    const n = this.list.length; if (!n) return; const geo = new THREE.PlaneGeometry(0.62, 0.31), of = this.signOf = new THREE.InstancedBufferAttribute(new Float32Array(n), 1); geo.setAttribute('aOpen', of);
    const m = new THREE.MeshBasicMaterial({ map: openTex(), transparent: true, toneMapped: false, side: THREE.DoubleSide, fog: true }); m.onBeforeCompile = (sh) => { sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aOpen;').replace('#include <uv_vertex>', '#include <uv_vertex>\n vMapUv = vec2(uv.x * 0.5 + (aOpen > 0.5 ? 0.0 : 0.5), uv.y);'); }; m.customProgramCacheKey = () => 'openSign';
    const I = this.signM = new THREE.InstancedMesh(geo, m, n), M = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1); I.name = 'shopsigns'; I.frustumCulled = false; I.renderOrder = 2;
    this.list.forEach((H, i) => { const w = H.W(0, -0.05); q.setFromAxisAngle(up, Math.atan2(H.n.x, H.n.z)); M.compose(new THREE.Vector3(w[0], H.y + CURB + 1.75, w[1]), q, one); I.setMatrixAt(i, M); }); this.g.engine.scene.add(I); this.hoursT = 0; this.hours(true);
  }
  hours(force) { const S = this.g.S, A = this.signOf; if (!A) return; let ch = force; this.list.forEach((H, i) => { const v = this.isOpen(H) ? 1 : 0; if (A.array[i] !== v) { A.array[i] = v; ch = true; } }); if (ch) A.needsUpdate = true; void S; }
  // часы: h = [с, до] в минутах; «до» меньше «с» — за полночь
  isOpen(H) { const h = SHOP_KIND[H.kind].h, m = this.g.S.time % 1440; if (this.shut(H)) return false; if (!h) return true; return h[0] < h[1] ? m >= h[0] && m < h[1] : m >= h[0] || m < h[1]; }
  shut(H) { const t = this.g.S.robbed && this.g.S.robbed[H.key]; return t != null && this.g.S.playT - t < SHOP.shut; } // после налёта
  opensAt(H) { const h = SHOP_KIND[H.kind].h, m = h ? h[0] : 0; return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); }
  title(H) { return SHOP_KIND[H.kind].name; }
  door(x, z, r = SHOP.reach) { let b = null, bd = r; for (const H of this.list) { const d = Math.hypot(H.x - x, H.z - z); if (d < bd) { bd = d; b = H; } } return b; }
  inside(x, z, pad = 0) { const H = this.cur; if (!H) return false; const [s, d] = H.loc(x, z); return s > H.s0 - pad && s < H.s1 + pad && d > -pad && d < H.D + pad; }
  // ---------- подсказка и «дело» ----------
  prompt(hero, key) {
    if (this.off || this.go) return null; const g = this.g;
    if (this.cur) {
      const s = this.nearSpot = this.spotAt(hero); if (!s) return null; if (this.rob) return s.id === 'exit' ? `${key} — уйти` : null; return this.say(s, key);
    }
    this.nearSpot = null; const H = this.nearH = hero.foot && !hero.swim ? this.door(hero.x, hero.z) : null; if (!H) return null; const nm = this.title(H);
    if (this.shut(H)) return `${nm}: закрыто после налёта`; if (!this.isOpen(H)) return `${nm}: закрыто до ${this.opensAt(H)}`; if (g.police.stars > 0) return `${nm}: дверь заперта — вас ищет полиция`; g.tip('shop'); return `${key} — войти: ${nm}`;
  }
  spotAt(hero) {
    const H = this.cur, seller = H.people.find(p => p.role === 'seller'); let b = null, bd = 9; for (const s of H.spots) { if (s.id === 'counter' && !seller) continue; const d = Math.hypot(s.x - hero.x, s.z - hero.z); if (d < s.r && d / s.r < bd) { bd = d / s.r; b = s; } } return b;
  }
  say(s, key) {
    const k = this.cur.kind; if (s.id === 'exit') return `${key} — выйти на улицу`; if (s.id === 'counter') return k === 'guns' ? `${key} — посмотреть оружие` : k === 'wear' ? `${key} — примерить одежду` : k === 'arcade' ? `${key} — спросить про рекорд` : `${key} — к прилавку`;
    if (s.id === 'style') return `${key} — встать к зеркалу и примерить`; if (s.id === 'juke') return `${key} — музыкальный автомат: следующая песня ($1)`; if (s.id === 'listen') return `${key} — послушать другую пластинку`; if (s.id === 'game') return `${key} — сыграть ($2)`; if (s.id === 'vend') return `${key} — газировка ($3)`; return null;
  }
  use(hero) {
    if (this.off || this.go) return false; const g = this.g;
    if (!this.cur) { const H = this.nearH; if (!H || !hero.foot) return false; if (!this.isOpen(H) || g.police.stars > 0) { g.sound.play('deny'); return true; } this.enter(H); return true; }
    const s = this.nearSpot; if (!s) return false; if (s.id === 'exit') { this.leave(); return true; } if (this.rob) return false; return this.act(s, hero);
  }
  act(s, hero) {
    const g = this.g, S = g.S, k = this.cur.kind;
    const cost = (n) => { if (S.money < n) { g.sound.play('deny'); g.ui.toast('Не хватает денег', 1.8, 'bad'); return false; } g.pay(-n); return true; };
    if (s.id === 'style' || (s.id === 'counter' && k === 'wear')) { const w = this.cur.stand; hero.x = w[0]; hero.z = w[1]; hero.p.x = w[0]; hero.p.z = w[1]; hero.a = hero.p.a = Math.atan2(this.cur.n.x, this.cur.n.z); hero.p.dirty = true; g.openStyle(); return true; }
    if (s.id === 'counter') { if (k === 'guns') g.openShop(); else g.openGoods(k); return true; }
    if (s.id === 'juke') { if (!cost(1)) return true; g.sound.play('coin'); g.sound.nextTrack(); g.ui.toast('Автомат ставит другую песню', 1.8); for (const p of this.cur.people) if (p.role === 'guest' && p.pose !== 'sit') p.acts = ['dance1', 'dance2', 'clap']; return true; }
    if (s.id === 'listen') { g.sound.play('click'); g.sound.nextTrack(); g.ui.toast('Играет другая пластинка', 1.8); return true; }
    if (s.id === 'vend') { if (!cost(3)) return true; g.sound.play('vend'); g.heal(10); g.ui.toast('Холодная газировка: +10 здоровья', 2, 'good'); return true; }
    if (s.id === 'game') { if (!cost(2)) return true; g.sound.play('coin'); g.openArcade(); return true; }
    return false;
  }
  // ---------- войти и выйти ----------
  // затемнение, на чёрном — смена, потом снова светло
  cross(fn) { const g = this.g; g.fade(0.62); this.go = { t: 0.3, fn }; g.hero.vx = g.hero.vz = 0; }
  enter(H, now = false) {
    const g = this.g, h = g.hero; if (this.cur || this.go) return; g.sound.play('door_open');
    const fn = () => { this.open(H); const w = H.W(0, 1.9); this.place(w[0], w[1], Math.atan2(-H.n.x, -H.n.z)); this.stats.entered++; if (!g.S.shops) g.S.shops = {}; g.S.shops[H.kind] = (g.S.shops[H.kind] || 0) + 1; g.sound.setScene('shop'); g.sound.shopAmb(H.kind); g.sound.play('shop_bell'); g.missions.event('shopin', H); this.hello = 0.7; void h; };
    if (now) fn(); else this.cross(fn);
  }
  // круг оружейной или бутика на карте: войти в ближайшую дверь той же лавки
  enterAt(p, kind) { if (this.off || this.go) return false; let b = null, bd = 16; for (const H of this.list) { if (H.kind !== kind) continue; const d = Math.hypot(H.x - p.x, H.z - p.z); if (d < bd) { bd = d; b = H; } } if (!b) return false; if (this.shut(b)) { this.g.sound.play('deny'); this.g.ui.toast(`${this.title(b)}: закрыто после налёта`, 2, 'bad'); return true; } this.enter(b); return true; }
  leave(now = false) {
    const H = this.cur, g = this.g; if (!H || this.go) return; g.sound.play('door_open'); if (!this.rob && H.bought && g.shopVoice) g.shopVoice(H.kind, 'bye');
    const fn = () => { this.close(); const w = H.W(0, -1.15); this.place(w[0], w[1], Math.atan2(H.n.x, H.n.z)); g.sound.setScene('foot'); };
    if (now) fn(); else this.cross(fn);
  }
  place(x, z, a) { const g = this.g, h = g.hero; h.place(x, z, a); h.vx = h.vz = 0; h.p.dirty = true; g.cam.x = x; g.cam.z = z; const V = g.camv; if (V) { V.yaw = a + PI; V.pitch = 0; V.camD = 0.3; V.manT = 1e9; V.snap = false; V.yS = undefined; } }
  open(H) {
    const g = this.g; if (this.cur) this.close(); if (g.halls.cur) g.halls.close();
    const k = this.k = new Room(H, g); k.tb = new TBatch(); k.shell(); LAYOUT[H.kind](k); k.spot('exit', 0, 0.55, 1.15); H.spots = k.spots; { const st = k.spots.find(s => s.stand); H.stand = st ? [st.x, st.z] : H.W(0, 3); }
    this.cur = H; this.build(H, k);
    U.uCutB.value.set(H.cut[0], H.cut[1], H.cut[2], H.cut[3]); U.uCutR.value.set(H.door.x, H.door.z, H.t.x, H.t.z); U.uCutY.value = H.y + CURB + 0.03;
    const l = LOOK[H.kind].lamp; U.uHallB.value.set(H.s0, -0.2, H.s1, H.D); U.uHallL.value.set(l[0] * l[3], l[1] * l[3], l[2] * l[3], H.y + FLOOR + HT + 0.1); this.lamp0 = U.uHallL.value.clone();
    setFlat({ x: H.door.x, z: H.door.z, tx: H.t.x, tz: H.t.z, s0: H.s0, s1: H.s1, d0: -0.6, d1: H.D, y: H.y, h0: H.h0 - 0.2, h1: H.h1 + 0.2, dep: H.dep + 0.2 });
    // преграды дома убираются, вместо них — стены комнаты и мебель
    H.hidden = []; const inn = (o) => { const cx = o.t === 1 ? o.x : (o.x0 + o.x1) / 2, cz = o.t === 1 ? o.z : (o.z0 + o.z1) / 2, [s, d] = H.loc(cx, cz); return s > H.h0 - 0.4 && s < H.h1 + 0.4 && d > -1.2 && d < H.dep + 0.4; };
    for (const L of [colliders.rects, colliders.circles, colliders.segs]) for (const o of [...L]) if (HIDE[o.tag] && inn(o)) { removeCollider(o); H.hidden.push(o); }
    H.cols = k.cols.map(c => c[0] === 'seg' ? addSeg(c[1], c[2], c[3], c[4], c[5], c[6]) : c[0] === 'circle' ? addCircle(c[1], c[2], c[3], c[4]) : addRect(c[1], c[2], c[3], c[4], c[5]));
    // люди: продавец и гости; ночью и рано утром гостей меньше
    H.people = []; const night = g.night > 0.6, R = rng(H.seed * 31 + Math.floor(g.S.time / 90)); for (const s of k.staff) {
      if (s.role === 'guest' && R() < (night ? 0.5 : 0.18)) continue; const look = s.look || randomLook(R, { hat: null }), F = s.sit ? g.people.seatFix(look) : { k: 0, y: 0 }, p = g.people.add({ x: s.x + Math.sin(s.a) * F.k, z: s.z + Math.cos(s.a) * F.k, a: s.a, y: H.y + FLOOR + (s.y || 0) + F.y, look, seed: R.int(1, 1e8), pose: s.sit ? 'sit' : 'stand' }); if (!p) continue;
      p.static = true; p.role = s.role; p.home = { x: s.x, z: s.z, a: s.a }; p.acts = s.role === 'seller' ? ['relax', 'look', 'fold', 'relax'] : ['look', 'relax', 'call', 'relax']; p.dirty = true; H.people.push(p);
    }
    this.rob = null; this.foe = null; this.hideSign(H, true); this.see(true); return H;
  }
  build(H, k) {
    const grp = H.group = new THREE.Group(); grp.name = 'shop:' + H.kind; grp.position.y = H.y; const near = H.nearG = new THREE.Group(), cap = H.capG = new THREE.Group(); grp.add(near, cap); H.drop = [];
    const add = (geo, mat, o = {}) => { const m = new THREE.Mesh(geo, mat); m.castShadow = o.cast !== false; m.receiveShadow = o.recv !== false; m.customDepthMaterial = this.depth; if (o.order) m.renderOrder = o.order; (o.to || grp).add(m); H.drop.push(geo); if (o.own) H.drop.push(mat); return m; };
    add(k.b.build(), this.mat); add(k.sh.build(), this.mat, { to: near }); if (k.capb.pos.length) add(k.capb.build(), this.mat, { to: cap, cast: false }); if (k.gl.pos.length) add(k.gl.build(), this.glassMat, { cast: false, recv: false, order: 4 }); if (k.glS.pos.length) add(k.glS.build(), this.glassMat, { cast: false, recv: false, order: 4, to: near });
    // пол
    { const tb = k.tb; tb.setM(k.M); tb.quad([H.s0, FLOOR, H.D], [H.s1, FLOOR, H.D], [H.s1, FLOOR, 0], [H.s0, FLOOR, 0], [0, 1], [1, 1], [1, 0], [0, 0]); const tex = floorTex(H.kind, H.s1 - H.s0, H.D), m = makeTex(tex, { noCut: true }); m.side = THREE.FrontSide; add(tb.build(), m, { cast: false, own: true }); H.drop.push(tex); }
    // плакаты и меню: рамка и картинка
    const wallQ = (tb, q, uv) => { const M = new THREE.Matrix4().makeRotationY(Math.atan2(q.f[0], q.f[1])); M.setPosition(q.s + q.f[0] * 0.03, FLOOR + q.y, q.d + q.f[1] * 0.03); tb.setM(k.M.clone().multiply(M)); const w = q.w / 2, h = q.h; tb.quad([-w, 0, 0], [w, 0, 0], [w, h, 0], [-w, h, 0], [uv[0], uv[1]], [uv[2], uv[1]], [uv[2], uv[3]], [uv[0], uv[3]]); };
    const frames = [new Batch(), new Batch()]; for (const near01 of [0, 1]) { const L = k.posters[near01]; if (!L.length) continue; const tb = new TBatch(), fb = frames[near01]; fb.push(k.M); for (const q of L) { wallQ(tb, q, posterUV(q.k)); const M = new THREE.Matrix4().makeRotationY(Math.atan2(q.f[0], q.f[1])); M.setPosition(q.s, FLOOR + q.y, q.d); fb.push(M); fb.box(0, -0.03, 0.008, q.w + 0.06, q.h + 0.06, 0.03, C.black); fb.pop(); } this.pm = this.pm || makeTex(posterTex(), { noCut: true }); add(tb.build(), this.pm, { cast: false, to: near01 ? near : grp }); add(fb.build(), this.mat, { cast: false, to: near01 ? near : grp }); }
    if (k.menus.length) { const tb = new TBatch(); for (const q of k.menus) wallQ(tb, q, [0, 0, 1, 1]); const tex = menuTex(H.kind), m = new THREE.MeshBasicMaterial({ map: tex, color: 0xd8d8d8 }); add(tb.build(), m, { cast: false, recv: false, own: true, to: H.far.back ? grp : near }); H.drop.push(tex); }
    H.neon = []; const nb = [new Batch(), new Batch()]; nb[0].push(k.M); nb[1].push(k.M); for (const q of k.neons) { const tex = neonTex(q.text, q.col, q.script), h = q.h * 1.7, w = h * tex.userData.asp, inN = q.near || (q.f[1] < -0.5 && !H.far.back);
      { const B = nb[inN ? 1 : 0], M = new THREE.Matrix4().makeRotationY(Math.atan2(q.f[0], q.f[1])); M.setPosition(q.s, FLOOR + q.y, q.d); B.push(M); B.box(0, -h * 0.36, 0.018, w * 0.96, h * 0.72, 0.04, C.black); B.box(0, -h * 0.36 - 0.02, 0.006, w * 0.96 + 0.05, h * 0.72 + 0.04, 0.03, LOOK[H.kind].trim); B.pop(); } /* тёмный щит под неоном: на светлой стене он иначе тонет */
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false })), p = H.W(q.s + q.f[0] * 0.08, q.d + q.f[1] * 0.08), f = H.W(q.s + q.f[0], q.d + q.f[1]); m.position.set(p[0], FLOOR + q.y, p[1]); m.lookAt(f[0], FLOOR + q.y, f[1]); m.renderOrder = 4; (inN ? near : grp).add(m); H.neon.push(m); H.drop.push(tex, m.material, m.geometry); }
    nb.forEach((B, i) => { if (B.pos.length) add(B.build(), this.mat, { cast: false, to: i ? near : grp }); });
    // пятна света под лампами
    if (k.lamps.length) { const pos = [], uv = [], col = [], c3 = new THREE.Color(), h = 1.5; for (const [s, d, c] of k.lamps) { const w = H.W(s, Math.min(H.D - 0.9, d)); c3.setHex(c); for (const [a, b, u, v] of [[-h, -h, 0, 0], [h, h, 1, 1], [h, -h, 1, 0], [-h, -h, 0, 0], [-h, h, 0, 1], [h, h, 1, 1]]) { pos.push(w[0] + a, FLOOR + 0.03, w[1] + b); uv.push(u, v); col.push(c3.r, c3.g, c3.b); } } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); const m = H.poolM = this.g.halls.poolMat.clone(); add(g, m, { cast: false, recv: false, order: 3, own: true }); }
    H.mods = k.mods; H.made = {}; this.models(H); grp.updateMatrixWorld(true); this.g.engine.scene.add(grp);
  }
  // модели Tripo ставятся, как только пришли; чего ещё нет — запрашиваем
  models(H) {
    let miss = 0; const by = new Map(); for (const q of H.mods) (by.get(q.id) || by.set(q.id, []).get(q.id)).push(q);
    for (const [id, L] of by) {
      if (H.made[id]) continue; const M = model(id); if (!M) { miss++; continue; }
      const mat = this.pmat || (this.pmat = {}), I = new THREE.InstancedMesh(M.geo, mat[id] || (mat[id] = propMat(M.tex, {}, 0, true, ON)), L.length), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), yaw = Math.atan2(-H.n.x, -H.n.z);
      L.forEach((o, i) => { const w = H.W(o.s, o.d); q.setFromAxisAngle(up, yaw + o.a); m4.compose(new THREE.Vector3(w[0], FLOOR - (CURB - 0.02) * o.sc + o.y, w[1]), q, new THREE.Vector3(o.sc, o.sc, o.sc)); I.setMatrixAt(i, m4); });
      I.castShadow = true; I.receiveShadow = true; I.customDepthMaterial = this.depth; I.frustumCulled = false; H.group.add(I); I.updateMatrixWorld(true); H.made[id] = I;
    }
    H.miss = miss; if (miss && this.need) this.need();
  }
  close() {
    const H = this.cur; if (!H) return; const g = this.g; g.sound.shopAmb(null); this.hideSign(H, false); this.cur = null; this.rob = null; g.ui.progress(null);
    U.uCutB.value.set(0, 0, 0, 0); U.uCutR.value.set(0, 0, 1, 0); U.uHallL.value.set(0, 0, 0, 0); setFlat(null);
    for (const o of H.cols || []) removeCollider(o); for (const o of H.hidden || []) restoreCollider(o); H.cols = []; H.hidden = [];
    if (this.foe) { g.foes.remove(this.foe); this.foe = null; } for (const p of H.people || []) g.people.remove(p); H.people = [];
    for (const I of Object.values(H.made || {})) I.dispose(); if (H.group) g.engine.scene.remove(H.group); for (const q of H.drop || []) q.dispose(); H.group = H.nearG = H.capG = H.poolM = null; H.drop = []; H.neon = []; H.made = {}; H.mods = []; this.k = null;
    // полицейские, зашедшие следом, выходят на улицу
    for (const c of g.police.cops || []) if (c.p) { const [s, d] = H.loc(c.p.x, c.p.z); if (s > H.s0 - 0.3 && s < H.s1 + 0.3 && d > -0.3 && d < H.D + 0.3) { const w = H.W((g.R() - 0.5) * 3, -2.2); c.p.x = w[0]; c.p.z = w[1]; c.p.dirty = true; } }
  }
  // сколько места за спиной героя до стены комнаты: камера «Сзади» не выходит на улицу. Доля пути от a до b
  room(ax, az, bx, bz) { const H = this.cur; if (!H) return 1; const [s0, d0] = H.loc(ax, az), [s1, d1] = H.loc(bx, bz); let t = 1; for (const [a, b, lo, hi] of [[s0, s1, H.s0 + T + 0.12, H.s1 - T - 0.12], [d0, d1, T + 0.12, H.D - T - 0.12]]) { if (b < lo) t = Math.min(t, (a - lo) / (a - b || 1)); if (b > hi) t = Math.min(t, (hi - a) / (b - a || 1)); } return Math.max(0, t); }
  // табличка своей двери изнутри не нужна
  hideSign(H, off) { const i = this.list.indexOf(H), I = this.signM; if (i < 0 || !I) return; if (off) { this._sm = this._sm || new THREE.Matrix4(); I.getMatrixAt(i, this._sm); I.setMatrixAt(i, new THREE.Matrix4().makeScale(0, 0, 0)); } else if (this._sm) { I.setMatrixAt(i, this._sm); this._sm = null; } I.instanceMatrix.needsUpdate = true; }
  // вид «Сзади» и примерка — комната с потолком и витриной; остальные виды — разрез
  see(force) { const H = this.cur; if (!H) return; const g = this.g, full = (g.camv && g.camv.mode === 'chase') || !!g.styleOn; if (force || H.full !== full) { H.full = full; H.nearG.visible = full; H.capG.visible = !full; } }
  // ---------- каждый кадр ----------
  update(dt, hero, night) {
    this.t += dt; const g = this.g; if ((this.hoursT -= dt) <= 0) { this.hoursT = 1; this.hours(); }
    if (this.go) { hero.vx = hero.vz = 0; this.go.t -= dt; if (this.go.t <= 0) { const f = this.go.fn; this.go = null; f(); } return; }
    const H = this.cur; if (!H) return; if (hero.down) { this.close(); return; }
    if (H.miss) this.models(H); this.see();
    const [s, d] = H.loc(hero.x, hero.z); if (hero.foot && d < 0.02 && Math.abs(s) < 1.4) { this.leave(); return; }
    if (!hero.foot || s < H.s0 - 1 || s > H.s1 + 1 || d > H.D + 1 || d < -2.5) { this.close(); g.sound.setScene(hero.mode === 'car' ? 'drive' : 'foot'); return; } // унесло (задание, случай)
    const L = this.lamp0, k = (0.8 + 0.35 * night) * (H.full ? 1 : 0.3 + 0.7 * night); /* без потолка днём светит солнце */ U.uHallL.value.set(L.x * k, L.y * k, L.z * k, L.w); if (H.poolM) H.poolM.opacity = 0.16 + 0.22 * night;
    H.neon.forEach((m, i) => { const f = Math.sin(this.t * 31 + i * 7) > 0.985 && Math.sin(this.t * 1.3 + i) > 0.6 ? 0.45 : 1; m.material.color.setScalar(f); });
    if (this.hello !== undefined && (this.hello -= dt) <= 0) { this.hello = undefined; const p = H.people.find(q => q.role === 'seller'); if (p) { p.wave = 1.4; g.shopVoice && g.shopVoice(H.kind, 'hi'); } }
    // продавец поворачивается к герою, гости — каждый при своём
    for (const p of H.people) if (p.role === 'seller' && !p.foe) { const a = Math.atan2(hero.x - p.x, hero.z - p.z), q = Math.hypot(hero.x - p.x, hero.z - p.z) < 5 ? a : p.home.a, e = Math.atan2(Math.sin(q - p.a), Math.cos(q - p.a)); if (Math.abs(e) > 0.12) { p.a += e * Math.min(1, dt * 4); p.dirty = true; } }
    this.robStep(dt, hero, H);
  }
  // ---------- налёт: держать продавца на прицеле, пока выгребает кассу ----------
  robStep(dt, hero, H) {
    const g = this.g, p = H.people.find(q => q.role === 'seller'); if (!p) return; let r = this.rob;
    if (!r) {
      if (!hero.armed || !(hero.aimHold > 0)) return; const dx = p.x - hero.x, dz = p.z - hero.z, l = Math.hypot(dx, dz), ax = hero.aimX || Math.sin(hero.a), az = hero.aimZ || Math.cos(hero.a), al = Math.hypot(ax, az) || 1; if (l > 7.5 || (dx * ax + dz * az) / (l * al || 1) < 0.86) return;
      r = this.rob = { t: 0, T: SHOP.rob, p, sum: 0, done: false, calls: 0 }; g.missions.event('robstart', { id: H.key, name: this.title(H) });
      for (const q of H.people) if (q !== p) { q.static = false; q.act = 'cower'; q.actT = 0; } g.sound.play('scream', 0); if (g.shopVoice) g.shopVoice(H.kind, 'rob');
      if (H.kind === 'guns') { // оружейник не сдаётся
        g.ui.toast('Оружейник хватается за пистолет!', 2.4, 'bad'); this.foe = g.foes.add(p, { kind: 'guard', team: 'shop', hp: 90, gun: 'pistol', stay: true, range: 11, onDown: () => { r.t = r.T; } }); this.foe.floorY = true; this.foe.hostile = true; r.fight = true; r.sum = Math.round(g.R.range(350, 700) / 10) * 10; this.alarm(H); return; }
      p.static = false; p.act = 'hands'; p.actT = 0; const [a, b] = SHOP.sum[H.kind]; r.sum = Math.round(g.R.range(a, b) / 10) * 10; g.ui.toast('Это налёт! Кассу — в сумку!', 2.2, 'bad'); return;
    }
    if (!r.done && !r.fight) {
      if (Math.hypot(p.x - hero.x, p.z - hero.z) < 6.5) { const q0 = r.t; r.t += dt; if (Math.floor(r.t * 2) !== Math.floor(q0 * 2)) g.sound.play(Math.floor(r.t * 2) % 2 ? 'notes' : 'bag'); } if (r.t > 1.2 && !r.called) this.alarm(H);
      g.ui.progress('Касса: держите продавца на прицеле', r.t / r.T);
    }
    if (!r.done && r.t >= r.T) { r.done = true; g.ui.progress(null); g.pay(r.sum); g.S.robbed[H.key] = g.S.playT; g.S.stats.robs++; g.S.stats.loot += r.sum; this.stats.robbed++; g.sound.play('cash'); g.ui.toast(`Касса пуста: +$${r.sum.toLocaleString('ru')}. Уходим!`, 2.8, 'good'); g.missions.event('rob', { p: { id: H.key }, sum: r.sum, done: true }); }
    if (r.called) { g.police.pinT = g.police.time + 0.6; g.shopAlarm = { x: H.door.x, z: H.door.z, until: g.time + 20 }; } // полиция знает, где герой
  }
  alarm(H) { const g = this.g, r = this.rob; if (!r || r.called) return; r.called = true; g.police.crime('rob1', H.door.x, H.door.z, true); g.police.atLeast(2); g.ui.toast('Сработала сигнализация!', 2.2, 'bad'); }
  // путь полицейского через дверь (как в залах)
  route(p, hero) {
    const H = this.cur; if (!H) return null; const hin = this.inside(hero.x, hero.z, -0.2), pin = this.inside(p.x, p.z, -0.2); if (hin === pin) return null; const [ps, dn] = H.loc(p.x, p.z), out = H.W(0, -1.6), inn = H.W(0, 1.8);
    if (!pin) return Math.abs(ps) > 0.6 || dn < -2.2 ? out : inn; return Math.abs(ps) > 0.6 || dn > 1.0 ? H.W(0, 0.6) : out;
  }
}
