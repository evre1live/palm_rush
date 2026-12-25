// Отдельные помещения (этап 30): залы больших налётов и номер-штаб. В отличие от магазинов и залов (halls.js, shops.js), они
// не вставлены в дом, а стоят далеко за краем карты — поэтому могут быть любого размера, из многих комнат с дверями. Герой
// попадает внутрь через затемнение у двери в городе. План (heistmaps.js) описывает комнаты прямоугольниками, двери — точками
// на стенах; стены, потолки, полы, препятствия и сетка путей для охраны и напарников строятся отсюда.
// Виды: «Классика», «Следом» и «Сверху» — разрез (дальние наружные стены высокие, остальные по пояс, потолка нет), «От третьего лица» —
// комнаты целиком. x — вправо, z — вниз по плану; север (−z) — дальняя от камеры «Классики» сторона.
import * as THREE from 'three';
import { Batch, TBatch, rng, shade } from './geom.js';
import { makeTex, canvasTex, U } from './gfx.js';
import { addRect, addSeg, addCircle, removeCollider, restoreCollider, queryColliders, rayHit, CURB, setSpace } from './map.js';
import { model, propMat } from './models.js';
import { GL, PROTO } from './props.js';
import { CF } from './config.js';
import { FLOOR } from './halls.js';
import { posterTex, posterUV, neonTex } from './shopart.js';
import { insideFloor, artTex, artUV, cityTex } from './insideart.js';

export const SP = { x: 0, z: 2400 }; // начало координат помещений в мире
export const HT = 3.3, LOW = 0.95, T = 0.22; // высота комнаты, низкой стены в разрезе, толщина стен
const PI = Math.PI, ON = { value: 0.8 };
export const COL = { steel: 0xaab4be, steelD: 0x5e6670, wood: 0x7a4a2c, woodD: 0x4a2a1e, woodL: 0xb87a48, black: 0x1f1a22, cream: 0xfff6ea, gold: 0xd9b24a, chrome: 0xd8e2ea, cap: 0x2a1a30, red: 0xd8304a, blue: 0x2f6ad8, teal: 0x2f8f86, green: 0x3a8a5a, paper: 0xf4eeda };

// облик комнат: стена, панель, пояс, потолок, пол
export const LOOKS = {
  gallery: { wall: 0xf6efe4, panel: 0xe9dfce, trim: 0xd9b24a, ceil: 0xfffaf0, floor: 'marble' },
  galleryR: { wall: 0x9c2f45, panel: 0x6e1f33, trim: 0xd9b24a, ceil: 0xf6ead8, floor: 'parquet' },
  galleryB: { wall: 0x2f6f7c, panel: 0x1f4a58, trim: 0xd9b24a, ceil: 0xf0f4ee, floor: 'parquet' },
  rotunda: { wall: 0x1f3a4a, panel: 0x142a38, trim: 0xd9b24a, ceil: 0x24485a, floor: 'star' },
  staff: { wall: 0xcfd8d2, panel: 0x7f9a90, trim: 0x5e6670, ceil: 0xe6ece6, floor: 'lino' },
  sec: { wall: 0x5a6674, panel: 0x38424e, trim: 0x8a96a2, ceil: 0x6a7682, floor: 'rubber' },
  store: { wall: 0xb8a890, panel: 0x7a6a58, trim: 0x5a4a3a, ceil: 0xa89a86, floor: 'concrete' },
  office: { wall: 0x4a6a54, panel: 0x5a3626, trim: 0xc9964a, ceil: 0xe8dcc4, floor: 'carpetG' },
  police: { wall: 0xd8e2ee, panel: 0x4a72a8, trim: 0x2f4a70, ceil: 0xf0f2f4, floor: 'checkB' },
  cells: { wall: 0xb8c0b4, panel: 0x7a867a, trim: 0x4a544a, ceil: 0xaab2a6, floor: 'concrete' },
  evid: { wall: 0x9aa6b4, panel: 0x5a6878, trim: 0xe0b03a, ceil: 0xc0c8d0, floor: 'rubber' },
  depot: { wall: 0xc4b8a6, panel: 0xe0a83a, trim: 0x2a2630, ceil: 0x8a8278, floor: 'concrete' },
  count: { wall: 0xdfe8da, panel: 0x6a9a78, trim: 0x3a5a48, ceil: 0xf2f4ee, floor: 'lino' },
  steel: { wall: 0x98a4b0, panel: 0x5a6672, trim: 0xe0b03a, ceil: 0x6a747e, floor: 'plate' },
  saloon: { wall: 0xf4e6d0, panel: 0x7a3e24, trim: 0xe0b050, ceil: 0xfff6e6, floor: 'carpetR' },
  cabin: { wall: 0xe8d4b4, panel: 0x8a4a2c, trim: 0xe0b050, ceil: 0xfff2dc, floor: 'carpetB' },
  galley: { wall: 0xe6eef0, panel: 0x9ab8c0, trim: 0xaab4be, ceil: 0xffffff, floor: 'tile' },
  bridge: { wall: 0xf0ece0, panel: 0x8a4a2c, trim: 0xe0b050, ceil: 0xfff6e6, floor: 'teak' },
  deck: { open: true, floor: 'teak' },
  casino: { wall: 0x7a1f3c, panel: 0x3a0f22, trim: 0xe0b050, ceil: 0x4a1830, floor: 'casino' },
  corr: { wall: 0xb0a89c, panel: 0x6a5a50, trim: 0x4a3a34, ceil: 0xc8c0b4, floor: 'lino' },
  laundry: { wall: 0xdce8ec, panel: 0x6ab0c0, trim: 0xffffff, ceil: 0xf0f6f8, floor: 'tile' },
  hotel: { wall: 0xffd9c4, panel: 0x5fb8a4, trim: 0xfff6ea, ceil: 0xfff2e6, floor: 'planks' },
};
// модели, у которых лицо — к +X
const TURN = { 'sh-cafe': -PI / 2, 'sh-juke': -PI / 2, 'sh-guns': -PI / 2, 'sh-shelf': -PI / 2, 'pp-fruit': -PI / 2 };

// ---------- план помещения ----------
export class Plan {
  constructor(game, seed = 1) {
    this.g = game; this.R = rng(seed); this.rooms = []; this.doors = []; this.cols = []; this.mods = []; this.spots = {}; this.marks = {}; this.lamps = []; this.arts = [[], []]; this.neons = []; this.wins = []; this.cams = []; this.lasers = []; this.loot = []; this.routes = {}; this.guards = []; this.npcs = []; this.tops = []; // tops — то, что можно унести: каждая вещь своей сеткой
    this.b = new Batch(); this.sh = new Batch(); this.cap = new Batch(); this.gl = new Batch(); // обстановка; то, что видно только в комнатах целиком; кромки разреза; стёкла
  }
  // ----- разметка -----
  room(id, x0, z0, x1, z1, look, o = {}) { const r = { id, x0, z0, x1, z1, L: LOOKS[look], look, ...o }; r.open = !!r.L.open; this.rooms.push(r); return r; }
  roomAt(x, z) { let q = null; for (const r of this.rooms) if (x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1) q = r; return q; }
  // дверь: середина на стене, along — стена идёт вдоль 'x' или 'z'; type: arch, swing, glass, steel, roll, bars, vault; lock — заперта (имя замка)
  door(id, x, z, along, type = 'swing', o = {}) { const D = { id, x, z, along, type, w: o.w || (type === 'arch' ? 1.8 : type === 'roll' ? 4.4 : type === 'vault' ? 2.4 : 1.2), h: o.h || (type === 'roll' ? 3 : 2.35), lock: o.lock || null, open: 0, ...o }; this.doors.push(D); return D; }
  spot(id, x, z, r = 1.3, o = {}) { this.spots[id] = { id, x: SP.x + x, z: SP.z + z, r, ...o }; return this.spots[id]; }
  mark(id, x, z, a = 0) { this.marks[id] = { x: SP.x + x, z: SP.z + z, a }; }
  route(id, pts) { this.routes[id] = pts.map(p => ({ x: SP.x + p[0], z: SP.z + p[1], wait: p[2] || 0, a: p[3] })); }
  // охранник: ходит по точкам пути [x, z, сколько стоять, куда смотреть] или стоит на одной; o: { gun, hp, r — дальность взгляда, look, boss, name, sit }
  guard(id, pts, o = {}) { this.guards.push({ id, pts: pts.map(p => ({ x: SP.x + p[0], z: SP.z + p[1], wait: p[2] || 0, a: p[3] })), ...o }); }
  // человек без оружия: role — guest, staff, crew; look — описание, sit — сидит
  npc(id, x, z, a, look, o = {}) { this.npcs.push({ id, x: SP.x + x, z: SP.z + z, a, look, ...o }); }
  // добыча сверх плана: val — сколько стоит, name — что в подсказке
  prize(id, x, z, val, name, o = {}) { this.loot.push({ id, x: SP.x + x, z: SP.z + z, val, name, r: o.r || 1.25, ...o }); }
  // камера наблюдения: точка у потолка, куда смотрит (a) и на сколько водит (sweep)
  camera(x, z, a, sweep = 0.7, r = 8.5) { this.cams.push({ x: SP.x + x, z: SP.z + z, a, sweep, r }); }
  // лазер: отрезок между стенами; group — какой щит их выключает; y — высоты лучей; move — ходит вдоль нормали: [размах, секунд]
  laser(group, x0, z0, x1, z1, ys = [0.35, 0.85, 1.35], move = null) { this.lasers.push({ group, x0: SP.x + x0, z0: SP.z + z0, x1: SP.x + x1, z1: SP.z + z1, ys, move }); }
  // ----- кирпичики -----
  box(x, y, z, w, h, d, col, o) { (this.q || this.b).box(x, FLOOR + y, z, w, h, d, col, o); return this; }
  cyl(x, y, z, r0, r1, h, seg, col, o) { (this.q || this.b).cyl(x, FLOOR + y, z, r0, r1, h, seg, col, o); return this; }
  ball(x, y, z, r, col, o) { (this.q || this.b).ball(x, FLOOR + y, z, r, r, r, col, o); return this; }
  // повернуть всё, что нарисует fn: начало — в (x, z), «лицо» предмета (−z… его местный +z) смотрит по углу a
  at(x, z, a, fn) { const m = new THREE.Matrix4().makeRotationY(a); m.setPosition(x, 0, z); this.b.push(m); this.sh.push(m); this.gl.push(m); fn(); this.b.pop(); this.sh.pop(); this.gl.pop(); return this; }
  // вещь, которую уносят: рисуется в свою сетку, начало — в (x, z), поворот a
  top(x, z, a, fn, big = false) { const b = new Batch(), q = this.q, m = new THREE.Matrix4().makeRotationY(a); m.setPosition(x, 0, z); b.push(m); this.q = b; fn(); this.q = q; this.tops.push({ x, z, b, big }); }
  block(x0, z0, x1, z1, tag = 'counter') { this.cols.push(['rect', Math.min(x0, x1), Math.min(z0, z1), Math.max(x0, x1), Math.max(z0, z1), tag]); return this; }
  // прямоугольник w × d с серединой (x, z), повёрнутый на a (по четвертям — прямоугольник, иначе круг)
  blockA(x, z, w, d, a, tag = 'counter') { const s = Math.abs(Math.sin(a)), c = Math.abs(Math.cos(a)); if (s > 0.02 && c > 0.02) return this.round(x, z, Math.max(w, d) / 2, tag); const W = c > 0.5 ? w : d, D = c > 0.5 ? d : w; return this.block(x - W / 2, z - D / 2, x + W / 2, z + D / 2, tag); }
  round(x, z, r, tag = 'table') { this.cols.push(['circle', x, z, r, tag]); return this; }
  mod(id, x, z, a = 0, sc = 1, y = 0) { this.mods.push({ id, x, z, a: a + (TURN[id] || 0), sc, y }); return this; }
  light(x, z, col = 0xffe2b0, r = 1.7) { this.lamps.push([x, z, col, r]); }
  // картина или плакат на стене: (x, z) — точка на стене, a — куда смотрит; kind: 'art:3' — лист insideart, иначе плакат магазинов
  pic(kind, x, z, a, w = 1.2, y = 1.25, h = 0) { const art = kind.startsWith('art:'); this.arts[art ? 1 : 0].push({ k: art ? +kind.slice(4) : kind, x, z, a, w, h: h || w * (art ? 0.75 : 1), y }); this.at(x, z, a, () => { const H = h || w * (art ? 0.75 : 1); this.box(0, y - 0.05, 0.02, w + 0.12, H + 0.1, 0.04, art ? COL.gold : COL.black); }); return this; }
  neon(s, x, z, a, h, y, col, o = {}) { this.neons.push({ text: s, x, z, a, h, y, col, ...o }); }
  // окно с видом на ночной город: вставка в наружной стене
  window(x, z, a, w = 2, h = 1.4, y = 0.95) { this.wins.push({ x, z, a, w, h, y }); this.at(x, z, a, () => { for (const s of [-1, 1]) this.box(s * (w / 2 + 0.04), y - 0.05, 0.02, 0.08, h + 0.1, 0.08, COL.cream); this.box(0, y - 0.08, 0.05, w + 0.24, 0.07, 0.16, COL.cream); this.box(0, y + h, 0.02, w + 0.16, 0.07, 0.08, COL.cream); this.box(0, y, 0.03, 0.05, h, 0.05, COL.cream); }); }

  // ----- мебель: лицо смотрит по углу a (0 — на юг, +z) -----
  desk(x, z, a, o = {}) { const w = o.w || 1.5, d = 0.75, c = o.col || COL.woodL; this.at(x, z, a, () => { this.box(0, 0.72, 0, w, 0.05, d, c); this.box(-w / 2 + 0.2, 0, 0, 0.36, 0.72, d - 0.1, shade(c, 0.8)); this.box(w / 2 - 0.05, 0, 0, 0.05, 0.72, d - 0.1, shade(c, 0.8)); this.box(0, 0.3, d / 2 - 0.06, w - 0.1, 0.42, 0.03, shade(c, 0.88)); for (const y of [0.12, 0.34, 0.54]) this.box(-w / 2 + 0.2, y, -d / 2 + 0.06, 0.3, 0.14, 0.02, shade(c, 0.95)); if (o.pc) { this.box(0.2, 0.77, 0.05, 0.42, 0.34, 0.34, 0xd8d0c0); this.box(0.2, 0.83, -0.13, 0.32, 0.24, 0.01, 0x7af0b0, { g: GL(0.8) }); this.box(0.15, 0.77, -0.27, 0.42, 0.03, 0.16, 0xc8c0b0); } if (o.papers !== false) { this.box(-0.3, 0.77, -0.05, 0.24, 0.02, 0.3, COL.paper); this.box(-0.42, 0.77, 0.18, 0.2, 0.05, 0.26, 0xe0b060); this.cyl(0.55, 0.77, -0.2, 0.04, 0.05, 0.09, 10, 0xffffff); } if (o.lamp) { this.cyl(-0.55, 0.77, 0.2, 0.07, 0.07, 0.02, 12, COL.gold); this.cyl(-0.55, 0.79, 0.2, 0.012, 0.012, 0.24, 6, COL.gold); this.box(-0.55, 1.02, 0.2, 0.26, 0.08, 0.12, 0x2f8a5a, { g: GL(0.5) }); } }); this.blockA(x, z, w, d, a, 'table'); return this; }
  chair(x, z, a, col = 0x4a72a8, office = false) { this.at(x, z, a, () => { this.box(0, 0.43, 0, 0.46, 0.07, 0.44, col); this.box(0, 0.5, -0.2, 0.44, 0.5, 0.06, col); if (office) { this.cyl(0, 0.08, 0, 0.03, 0.03, 0.36, 8, COL.steelD); this.cyl(0, 0.02, 0, 0.26, 0.05, 0.06, 5, COL.black); } else for (const [q, r] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) this.box(q * 0.19, 0, r * 0.18, 0.035, 0.43, 0.035, COL.steelD); }); return this; }
  table(x, z, r = 0.45, col = COL.cream) { this.cyl(x, 0, z, 0.28, 0.22, 0.04, 18, COL.black); this.cyl(x, 0.04, z, 0.045, 0.045, 0.68, 8, COL.steelD); this.cyl(x, 0.72, z, r, r, 0.045, 26, col); this.round(x, z, r * 0.8); return this; }
  tableB(x, z, a, w, d, col = COL.woodL, h = 0.74) { this.at(x, z, a, () => { this.box(0, h - 0.05, 0, w, 0.06, d, col); for (const [q, r] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) this.box(q * (w / 2 - 0.08), 0, r * (d / 2 - 0.08), 0.07, h - 0.05, 0.07, shade(col, 0.75)); }); this.blockA(x, z, w, d, a, 'table'); return this; }
  sofa(x, z, a, w = 1.9, col = 0xe8705a) { this.at(x, z, a, () => { this.box(0, 0.06, 0.02, w, 0.2, 0.8, shade(col, 0.7)); this.box(0, 0.24, 0.06, w - 0.3, 0.2, 0.66, col); this.box(0, 0.24, -0.32, w, 0.6, 0.2, shade(col, 0.94)); for (const s of [-1, 1]) this.box(s * (w / 2 - 0.08), 0.2, 0.04, 0.18, 0.4, 0.78, shade(col, 0.88)); const n = Math.round(w / 0.8); for (let i = 0; i < n; i++) this.box(-w / 2 + 0.15 + (i + 0.5) * (w - 0.3) / n, 0.43, 0.08, (w - 0.3) / n - 0.04, 0.07, 0.6, shade(col, 1.08)); }); this.blockA(x, z, w, 0.82, a, 'sofa'); return this; }
  plant(x, z, k = 4, sc = 1.2) { const p = PROTO.plants && PROTO.plants[k]; if (p) this.b.stamp(p, x, FLOOR, z, x * 0.7 + z, sc); this.round(x, z, 0.34, 'pot'); return this; }
  palm(x, z, sc = 0.75) { const p = PROTO.palmSmall && PROTO.palmSmall[0]; if (p) { this.cyl(x, 0, z, 0.42, 0.34, 0.5, 14, COL.gold); this.b.stamp(p, x, FLOOR + 0.4, z, x + z, sc); } this.round(x, z, 0.42, 'pot'); return this; }
  rug(x, z, w, d, c0, c1) { this.box(x, 0.003, z, w, 0.012, d, c0); this.box(x, 0.014, z, w - 0.26, 0.006, d - 0.26, c1); this.box(x, 0.019, z, w - 0.42, 0.006, d - 0.42, c0); return this; }
  crate(x, z, s = 0.8, a = 0, col = 0xb8864a) { this.at(x, z, a, () => { this.box(0, 0, 0, s, s, s, col); for (const q of [-1, 1]) { this.box(q * (s / 2 - 0.05), 0, s / 2 + 0.01, 0.09, s, 0.03, shade(col, 0.8)); this.box(0, q > 0 ? s - 0.1 : 0.01, s / 2 + 0.012, s, 0.09, 0.03, shade(col, 0.86)); this.box(s / 2 + 0.01, 0, q * (s / 2 - 0.05), 0.03, s, 0.09, shade(col, 0.8)); } }); this.round(x, z, s * 0.6, 'crate'); return this; }
  // стеллаж: полки с коробками; лицо — по a
  shelf(x, z, a, w = 1.8, o = {}) { const h = o.h || 2, d = o.d || 0.5, c = o.col || COL.steel, R = this.R; this.at(x, z, a, () => { for (const s of [-1, 1]) for (const q of [-1, 1]) this.box(s * (w / 2 - 0.02), 0, q * (d / 2 - 0.02), 0.04, h, 0.04, shade(c, 0.7)); const n = o.n || 4; for (let k = 0; k < n; k++) { const y = 0.12 + k * (h - 0.2) / (n - 0.4); this.box(0, y, 0, w, 0.03, d, c); if (o.fill === 'none') continue; for (let u = -w / 2 + 0.1; u < w / 2 - 0.2;) { const bw = 0.2 + R() * 0.2, bh = 0.14 + R() * 0.2; if (R() < 0.85) { const q = R.pick(o.cols || [0xc89a5a, 0xb8864a, 0xd8b070, 0x9a7a54]); this.box(u + bw / 2, y + 0.03, 0, bw, bh, d * 0.8, q); this.box(u + bw / 2, y + 0.03 + bh * 0.3, d * 0.4 + 0.003, bw * 0.6, bh * 0.4, 0.004, COL.paper); } u += bw + 0.04; } } }); this.blockA(x, z, w, d, a, h > 1.5 ? 'wall' : 'counter'); return this; }
  lockers(x, z, a, n = 4, col = 0x6a8ab0) { const w = 0.42 * n; this.at(x, z, a, () => { for (let i = 0; i < n; i++) { const u = -w / 2 + 0.21 + i * 0.42; this.box(u, 0, 0, 0.41, 1.85, 0.45, i % 2 ? col : shade(col, 0.93)); for (let k = 0; k < 3; k++) this.box(u, 1.5 + k * 0.07, 0.228, 0.22, 0.025, 0.01, shade(col, 0.6)); this.box(u + 0.13, 0.95, 0.235, 0.03, 0.12, 0.02, COL.chrome); } }); this.blockA(x, z, w, 0.46, a, 'wall'); return this; }
  cabinet(x, z, a, n = 2, col = 0x8a9484) { const w = 0.5 * n; this.at(x, z, a, () => { for (let i = 0; i < n; i++) { const u = -w / 2 + 0.25 + i * 0.5; this.box(u, 0, 0, 0.49, 1.3, 0.55, shade(col, 0.96 + 0.08 * (i % 2))); for (let k = 0; k < 4; k++) { this.box(u, 0.05 + k * 0.31, 0.28, 0.43, 0.27, 0.02, shade(col, 1.06)); this.box(u, 0.2 + k * 0.31, 0.3, 0.14, 0.03, 0.03, COL.chrome); } } }); this.blockA(x, z, w, 0.56, a, 'counter'); return this; }
  // пульт охраны: стол с мониторами
  monitors(x, z, a, n = 3) { const w = n * 0.62 + 0.3; this.at(x, z, a + PI, () => { /* экраны — в ту сторону, куда a */ this.box(0, 0, 0, w, 0.74, 0.7, 0x3a4450); this.box(0, 0.74, 0, w + 0.06, 0.05, 0.78, 0x2a323c); for (const row of [0, 1]) for (let i = 0; i < n; i++) { const u = -w / 2 + 0.46 + i * 0.62, y = 0.82 + row * 0.5; this.box(u, y, 0.14, 0.56, 0.46, 0.4, 0x2a2e36); this.box(u, y + 0.06, -0.068, 0.44, 0.34, 0.012, (i + row) % 3 ? 0x7fd8e8 : 0xa8e8b0, { g: GL(0.9) }); for (let k = 0; k < 3; k++) this.box(u - 0.12 + k * 0.1, y + 0.1 + k * 0.05, -0.076, 0.07, 0.12, 0.004, 0x2f6a78, { g: GL(0.4) }); } for (let i = 0; i < 9; i++) this.box(-w / 2 + 0.25 + i * (w - 0.5) / 8, 0.79, -0.24, 0.06, 0.02, 0.06, [0xe8304a, 0xffd24a, 0x4ad87a][i % 3], { g: GL(0.7) }); }); this.blockA(x, z, w, 0.8, a, 'counter'); return this; }
  // щит на стене (сигнализация, свет, лазеры): серый шкаф с лампочками
  panel(x, z, a, col = 0x8a96a2) { this.at(x, z, a, () => { this.box(0, 0.95, 0.08, 0.7, 0.95, 0.16, col); this.box(0, 1.0, 0.165, 0.6, 0.85, 0.01, shade(col, 0.8)); for (let i = 0; i < 6; i++) this.box(-0.18 + (i % 3) * 0.18, 1.15 + Math.floor(i / 3) * 0.24, 0.175, 0.09, 0.13, 0.03, i % 4 ? 0x2a2e36 : 0xe8304a); for (let i = 0; i < 4; i++) this.box(-0.2 + i * 0.13, 1.74, 0.175, 0.05, 0.05, 0.02, [0x4ad87a, 0xffd24a, 0xe8304a, 0x4ad87a][i], { g: GL(1) }); }); return this; }
  safe(x, z, a, sc = 1) { this.at(x, z, a, () => { this.box(0, 0, 0, 0.9 * sc, 1.05 * sc, 0.75 * sc, 0x3a4450); this.box(0, 0.08 * sc, 0.378 * sc, 0.76 * sc, 0.88 * sc, 0.03, 0x56626e); this.q = null; const y = 0.55 * sc; this.box(0.0, y - 0.1, 0.4 * sc, 0.2, 0.2, 0.04, COL.chrome); this.box(-0.22 * sc, y - 0.16, 0.41 * sc, 0.04, 0.32, 0.03, COL.gold); }); this.blockA(x, z, 0.9 * sc, 0.76 * sc, a, 'counter'); return this; }
  // тумба с вещью под стеклом
  showcase(x, z, col, top = 0) { this.box(x, 0, z, 0.72, 0.92, 0.72, 0x2a3a48); this.box(x, 0.92, z, 0.8, 0.05, 0.8, COL.gold); this.gl.box(x, FLOOR + 0.97, z, 0.66, 0.55, 0.66, 0xcfeff5); this.round(x, z, 0.46, 'case'); this.top(x, z, 0, () => { if (top === 0) { this.ball(0, 1.12, 0, 0.14, col); this.cyl(0, 0.97, 0, 0.1, 0.04, 0.08, 12, COL.gold); } else if (top === 1) { this.cyl(0, 0.97, 0, 0.06, 0.14, 0.2, 14, col); this.cyl(0, 1.17, 0, 0.14, 0.05, 0.1, 14, col); } else { this.box(0, 0.98, 0, 0.34, 0.05, 0.22, COL.wood); this.box(0, 1.03, 0, 0.3, 0.12, 0.05, col); } }); return this; }
  // деньги: поддон пачек (n слоёв) и слитки
  cash(x, z, n = 3, a = 0) { this.at(x, z, a, () => this.box(0, 0, 0, 1.15, 0.12, 0.85, 0x8a6a44)); this.top(x, z, a, () => { for (let k = 0; k < n; k++) for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) { this.box(-0.4 + i * 0.27, 0.12 + k * 0.15, -0.26 + j * 0.26, 0.25, 0.14, 0.24, (i + j + k) % 2 ? 0x7fb87a : 0x8ec488); this.box(-0.4 + i * 0.27, 0.12 + k * 0.15, -0.26 + j * 0.26, 0.255, 0.142, 0.06, COL.paper); } }, true); this.blockA(x, z, 1.15, 0.85, a, 'counter'); return this; }
  gold(x, z, a = 0) { this.at(x, z, a, () => this.box(0, 0, 0, 1.1, 0.12, 0.8, 0x5a4a3a)); this.top(x, z, a, () => { for (let k = 0; k < 3; k++) for (let i = 0; i < 4 - k; i++) for (let j = 0; j < 3; j++) this.box(-0.38 + k * 0.12 + i * 0.25, 0.12 + k * 0.1, -0.24 + j * 0.24, 0.21, 0.09, 0.2, (i + j) % 2 ? 0xf2c040 : 0xe0a82a); }, true); this.blockA(x, z, 1.1, 0.8, a, 'counter'); return this; }
  bed(x, z, a, col = 0x5fb8a4, w = 1.3) { this.at(x, z, a, () => { this.box(0, 0.05, 0, w, 0.28, 2.05, COL.wood); this.box(0, 0.33, 0, w - 0.06, 0.16, 1.98, 0xffffff); this.box(0, 0.36, 0.28, w, 0.17, 1.4, col); this.box(0, 0.5, -0.76, w - 0.3, 0.12, 0.34, 0xfff6ea); this.box(0, 0.05, -1.03, w + 0.1, 0.95, 0.08, COL.wood); }); this.blockA(x, z, w, 2.1, a, 'sofa'); return this; }
  // стойка: прилавок вдоль своей оси x
  counter(x, z, a, w, o = {}) { const h = o.h || 1.04, d = o.d || 0.65, f = o.front || COL.woodL, t = o.top || COL.cream; this.at(x, z, a, () => { this.box(0, 0.06, 0, w, h - 0.06, d, f); this.box(0, 0, 0, w - 0.06, 0.06, d - 0.1, COL.black); this.box(0, h, 0, w + 0.08, 0.06, d + 0.12, t); const n = Math.max(2, Math.round(w / 0.75)); for (let k = 0; k < n; k++) this.box(-w / 2 + (k + 0.5) * w / n, 0.2, d / 2 + 0.012, w / n - 0.12, h - 0.36, 0.024, shade(f, k % 2 ? 1.12 : 1.05)); }); this.blockA(x, z, w, d, a, 'counter'); return this; }
  stool(x, z, col = 0xe8405a, h = 0.74) { this.cyl(x, 0, z, 0.2, 0.17, 0.04, 16, COL.chrome); this.cyl(x, 0.04, z, 0.035, 0.035, h - 0.12, 8, COL.chrome); this.cyl(x, h - 0.08, z, 0.2, 0.2, 0.1, 16, col); return this; }
  // бронированный фургон: корпус стоит неподвижно (ехать в нём — уже настоящая машина на улице); лицо — по a
  van(x, z, a, col = 0x5f6a62, stripe = COL.gold) { this.at(x, z, a, () => { this.box(0, 0.34, -0.5, 2.0, 1.75, 3.6, col); this.box(0, 0.34, 1.75, 1.9, 1.0, 1.1, shade(col, 0.95)); this.box(0, 1.3, 1.45, 1.86, 0.72, 0.75, shade(col, 0.95)); this.box(0, 1.4, 1.84, 1.6, 0.5, 0.02, 0x16303a, { g: GL(0.1) }); for (const s of [-1, 1]) { this.box(s * 0.945, 1.4, 1.5, 0.02, 0.5, 0.55, 0x16303a); this.box(s * 1.005, 1.0, -0.5, 0.02, 0.22, 3.6, stripe); this.box(s * 0.7, 0.72, 2.31, 0.34, 0.2, 0.04, 0xfff2c8, { g: GL(0.4) }); for (const q of [-1.55, 1.65]) this.at(0, 0, 0, () => { const m = new THREE.Matrix4().makeRotationZ(PI / 2); m.setPosition(s * 1.02, FLOOR + 0.42, q); this.b.push(m); this.b.cyl(0, -0.14, 0, 0.42, 0.42, 0.28, 18, 0x1c1a20); this.b.cyl(0, 0.12, 0, 0.2, 0.2, 0.05, 12, 0x8a9098); this.b.cyl(0, -0.17, 0, 0.2, 0.2, 0.05, 12, 0x8a9098); this.b.pop(); }); } this.box(0, 0.3, 2.33, 1.9, 0.22, 0.12, 0x2a2a30); this.box(0, 0.3, -2.33, 2.0, 0.2, 0.1, 0x2a2a30); for (const s of [-1, 1]) this.box(s * 0.48, 0.5, -2.31, 0.9, 1.5, 0.04, shade(col, 1.08)); this.box(0.06, 1.1, -2.35, 0.05, 0.4, 0.05, COL.chrome); }); this.blockA(x, z, 2.1, 4.8, a, 'wall'); return this; }
  // лампы: труба дневного света и люстра-тарелка — висят только в комнатах целиком; пятно света на полу — всегда
  tube(x, z, l = 1.8, along = 'x', col = 0xf4fbff) { const w = along === 'x' ? l : 0.22, d = along === 'x' ? 0.22 : l; this.sh.box(x, FLOOR + HT - 0.13, z, w, 0.05, d, COL.steel); this.under(x - w / 2 + 0.04, z - d / 2 + 0.04, x + w / 2 - 0.04, z + d / 2 - 0.04, HT - 0.135, col, GL(1)); this.light(x, z, 0xe8f4ff); return this; }
  dome(x, z, col = 0xffe2b0, r = 0.3) { this.sh.cyl(x, FLOOR + HT - 0.16, z, r * 0.6, r, 0.16, 18, COL.gold); this.under(x - r * 0.7, z - r * 0.7, x + r * 0.7, z + r * 0.7, HT - 0.165, 0xfff0c8, GL(1)); this.light(x, z, col); return this; }
  spotlight(x, z, col = 0xfff0d0) { this.sh.cyl(x, FLOOR + HT - 0.3, z, 0.1, 0.06, 0.3, 12, COL.black); this.under(x - 0.07, z - 0.07, x + 0.07, z + 0.07, HT - 0.302, 0xfff8e0, GL(1)); this.light(x, z, col, 1.3); return this; }
  // грань вниз: коробка снизу без грани, а потолок и лампы видно как раз снизу
  under(x0, z0, x1, z1, y, col, g) { this.sh.qn([x0, FLOOR + y, z0], [x1, FLOOR + y, z0], [x1, FLOOR + y, z1], [x0, FLOOR + y, z1], 0, -1, 0, col, g); }

  // ---------- стены ----------
  // все края комнат режутся на отрезки: с одной стороны комната A, с другой B (или улица); в отрезках — проёмы дверей
  build() {
    const by = new Map(), add = (axis, at, a, b, r, side) => { const k = axis + at.toFixed(2); let q = by.get(k); if (!q) by.set(k, q = { axis, at, E: [] }); q.E.push({ a, b, r, side }); };
    for (const r of this.rooms) { add('x', r.z0, r.x0, r.x1, r, 1); add('x', r.z1, r.x0, r.x1, r, -1); add('z', r.x0, r.z0, r.z1, r, 1); add('z', r.x1, r.z0, r.z1, r, -1); } // axis — вдоль чего идёт стена; side: +1 — комната в сторону роста координаты
    this.segs = [];
    for (const q of by.values()) {
      const cut = [...new Set(q.E.flatMap(e => [e.a, e.b]).map(v => +v.toFixed(3)))].sort((a, b) => a - b); let last = null;
      for (let i = 0; i < cut.length - 1; i++) {
        const a = cut[i], b = cut[i + 1], m = (a + b) / 2, P = q.E.find(e => e.side > 0 && e.a < m && e.b > m), N = q.E.find(e => e.side < 0 && e.a < m && e.b > m); if (!P && !N) { last = null; continue; }
        const pr = P ? P.r : null, nr = N ? N.r : null; if (last && last.pr === pr && last.nr === nr && Math.abs(last.b - a) < 0.01) { last.b = b; continue; } last = { axis: q.axis, at: q.at, a, b, pr, nr }; this.segs.push(last);
      }
    }
    for (const s of this.segs) this.wall(s);
    for (const r of this.rooms) if (!r.open) { this.sh.box((r.x0 + r.x1) / 2, FLOOR + HT, (r.z0 + r.z1) / 2, r.x1 - r.x0 + T, 0.12, r.z1 - r.z0 + T, shade(r.L.ceil, 0.8)); this.under(r.x0, r.z0, r.x1, r.z1, HT - 0.002, r.L.ceil); }
    return this;
  }
  wall(s) {
    const { axis, at, a, b, pr, nr } = s, rail = (!pr || pr.open) && (!nr || nr.open);
    if (pr && nr && pr.open && nr.open) return; // палубы сливаются
    const D = this.doors.filter(d => d.along === axis && Math.abs((axis === 'x' ? d.z : d.x) - at) < 0.05 && (axis === 'x' ? d.x : d.z) > a && (axis === 'x' ? d.x : d.z) < b).sort((p, q) => (axis === 'x' ? p.x - q.x : p.z - q.z));
    // дальняя ли стена для «Классики»: за ней (по ходу взгляда) ничего нет — только тогда она стоит во весь рост
    const back = (axis === 'x' ? CF.z : CF.x) > 0 ? pr : nr, far = !rail && (!back || back.open), top = rail ? 1.02 : HT;
    s.far = far;
    const put = (Q, c0, c1, off, th, y0, y1, col, o) => { const l = c1 - c0; if (l < 0.01 || y1 - y0 < 0.005) return; const m = (c0 + c1) / 2; if (axis === 'x') Q.box(m, FLOOR + y0, at + off, l, y1 - y0, th, col, o); else Q.box(at + off, FLOOR + y0, m, th, y1 - y0, l, col, o); };
    const span = (c0, c1, y0, y1, door = false) => {
      if (rail) { for (const y of [0.98, 0.52]) put(this.b, c0, c1, 0, 0.07, y - 0.05, y, 0xffffff); put(this.b, c0, c1, 0, 0.05, 0.02, 0.1, COL.woodL); const n = Math.max(1, Math.round((c1 - c0) / 1.1)); for (let i = 0; i <= n; i++) { const c = c0 + (c1 - c0) * i / n; put(this.b, c - 0.03, c + 0.03, 0, 0.06, 0, 0.98, 0xffffff); } return; }
      for (const [r, sg] of [[pr, 1], [nr, -1]]) {
        const L = r && !r.open ? r.L : null, off = sg * T / 4, h = T / 2, out = L ? null : (r && r.open ? 0xf4f0ea : 0xc9a896), cut = (Y0, Y1, col, th = h, of = off, o) => { if (far) { put(this.b, c0, c1, of, th, Math.max(y0, Y0), Math.min(y1, Y1), col, o); return; } put(this.b, c0, c1, of, th, Math.max(y0, Y0), Math.min(y1, Y1, LOW), col, o); put(this.sh, c0, c1, of, th, Math.max(y0, Y0, LOW), Math.min(y1, Y1), col, o); };
        if (!L) { cut(0, HT, out); continue; }
        cut(-0.05, 1.0, L.panel); cut(1.0, HT, L.wall); if (y0 < 0.1) cut(0, 0.12, shade(L.panel, 0.7), 0.03, sg * (T / 2 + 0.01)); cut(0.97, 1.05, L.trim, 0.035, sg * (T / 2 + 0.01)); cut(HT - 0.2, HT - 0.05, L.trim, 0.06, sg * (T / 2 + 0.02));
      }
      if (!far && y0 < 0.1) put(this.cap, c0, c1, 0, T + 0.03, LOW, LOW + 0.06, COL.cap); if (far && y0 < 0.1) put(this.b, c0, c1, 0, T + 0.05, HT, HT + 0.1, COL.cap); void door;
    };
    let c = a; const seg = (p, q) => { if (q - p < 0.02) return; span(p, q, -0.05, top); const e = 0, x0 = axis === 'x' ? p - e : at, z0 = axis === 'x' ? at : p - e, x1 = axis === 'x' ? q + e : at, z1 = axis === 'x' ? at : q + e; this.cols.push(['seg', x0, z0, x1, z1, rail ? 0.08 : T / 2 + 0.01, rail ? 'hall' : 'wall']); };
    for (const d of D) {
      const m = axis === 'x' ? d.x : d.z, w = d.w / 2; seg(c, m - w); c = m + w; d.far = far; d.pr = pr; d.nr = nr; d.rail = rail;
      if (!rail) { // перемычка над проёмом и косяки
        const L = (pr && !pr.open ? pr : nr && !nr.open ? nr : { L: LOOKS.staff }).L, fr = d.type === 'steel' || d.type === 'vault' || d.type === 'bars' ? COL.steelD : d.type === 'roll' ? 0x2a2630 : shade(L.panel, 0.7);
        for (const [r, sg] of [[pr, 1], [nr, -1]]) { const col = r && !r.open ? r.L.wall : 0xf4f0ea; put(far ? this.b : this.sh, m - w, m + w, sg * T / 4, T / 2, d.h, HT, col); if (r && !r.open) put(far ? this.b : this.sh, m - w, m + w, sg * (T / 2 + 0.02), 0.06, HT - 0.2, HT - 0.05, r.L.trim); }
        for (const e of [-1, 1]) { put(this.b, m + e * w - 0.05, m + e * w + 0.05, 0, T + 0.08, 0, far ? d.h : LOW, fr); if (!far) { put(this.sh, m + e * w - 0.05, m + e * w + 0.05, 0, T + 0.08, LOW, d.h, fr); put(this.cap, m + e * w - 0.05, m + e * w + 0.05, 0, T + 0.09, LOW, LOW + 0.06, COL.cap); } }
        put(far ? this.b : this.sh, m - w - 0.05, m + w + 0.05, 0, T + 0.08, d.h, d.h + 0.09, fr); this.sh.qn(...(axis === 'x' ? [[m - w, FLOOR + d.h, at - T / 2], [m + w, FLOOR + d.h, at - T / 2], [m + w, FLOOR + d.h, at + T / 2], [m - w, FLOOR + d.h, at + T / 2]] : [[at - T / 2, FLOOR + d.h, m - w], [at + T / 2, FLOOR + d.h, m - w], [at + T / 2, FLOOR + d.h, m + w], [at - T / 2, FLOOR + d.h, m + w]]), 0, -1, 0, fr);
      }
    }
    seg(c, b);
  }
}

// ---------- створки ----------
// каждая дверь — своя маленькая сетка на петле (или шторка, которая уходит вверх)
function doorGeo(D) {
  const b = new Batch(), w = D.w, h = D.h, y = FLOOR, t = D.type;
  const leaf = (x0, l, col, s) => { // створка от петли x0 длиной l в сторону s
    const m = x0 + s * l / 2; b.box(m, y + 0.02, 0, l - 0.02, h - 0.06, 0.055, col); for (const q of [-1, 1]) { b.box(m, y + 0.22, q * 0.034, l * 0.62, h * 0.36, 0.012, shade(col, 0.9)); b.box(m, y + 1.22, q * 0.034, l * 0.62, h * 0.36, 0.012, shade(col, 0.9)); b.box(x0 + s * (l - 0.12), y + 1.0, q * 0.06, 0.05, 0.05, 0.09, COL.gold); }
  };
  if (t === 'swing') { if (w > 1.5) { leaf(-w / 2, w / 2, D.col || 0x8a5232, 1); } else leaf(-w / 2, w, D.col || 0x8a5232, 1); }
  else if (t === 'glass') { const l = w > 1.5 ? w / 2 : w, x0 = -w / 2; for (const [yy, hh] of [[0.02, 0.16], [h - 0.14, 0.12], [1.02, 0.05]]) b.box(x0 + l / 2, y + yy, 0, l - 0.02, hh, 0.05, D.col || COL.gold); for (const e of [0.04, l - 0.05]) b.box(x0 + e, y + 0.02, 0, 0.07, h - 0.04, 0.055, D.col || COL.gold); }
  else if (t === 'steel') { const c = D.col || 0x7a8692; b.box(0, y + 0.02, 0, w - 0.03, h - 0.05, 0.09, c); for (const q of [-1, 1]) { b.box(0, y + 1.0, q * 0.05, w - 0.1, 0.2, 0.012, 0xe0b03a); for (let i = 0; i < 4; i++) b.box(-w / 2 + 0.2 + i * (w - 0.4) / 3, y + 1.0, q * 0.058, 0.09, 0.2, 0.008, 0x1f1a22); b.box(w / 2 - 0.2, y + 1.3, q * 0.055, 0.1, 0.22, 0.05, COL.chrome); } }
  else if (t === 'bars') { const n = Math.round(w / 0.14); for (let i = 0; i <= n; i++) b.cyl(-w / 2 + 0.03 + (w - 0.06) * i / n, y + 0.02, 0, 0.018, 0.018, h - 0.04, 6, 0x4a525c); for (const yy of [0.06, 1.1, h - 0.1]) b.box(0, y + yy, 0, w - 0.02, 0.05, 0.05, 0x4a525c); b.box(w / 2 - 0.15, y + 1.0, 0, 0.16, 0.22, 0.09, 0x2a2e36); }
  else if (t === 'roll') { const n = Math.round(h / 0.2); for (let i = 0; i < n; i++) b.box(0, y + 0.01 + i * h / n, 0, w - 0.06, h / n - 0.015, 0.08, i % 2 ? 0xb8bec4 : 0xa6adb4); b.box(0, y, 0, w - 0.04, 0.1, 0.12, 0xe0b03a); }
  else if (t === 'vault') { const m = new THREE.Matrix4().makeRotationX(PI / 2); m.setPosition(0, y + 1.18, 0); b.push(m); b.cyl(0, -0.16, 0, 1.16, 1.16, 0.32, 36, 0xa8b2bc); b.cyl(0, 0.16, 0, 0.98, 0.98, 0.05, 36, 0xc8d0d8); b.cyl(0, 0.2, 0, 0.36, 0.3, 0.06, 24, 0x6a747e); b.cyl(0, -0.22, 0, 0.9, 0.9, 0.06, 32, 0x8a949e); for (let i = 0; i < 12; i++) { const a = i / 12 * PI * 2; b.cyl(Math.cos(a) * 0.82, 0.2, Math.sin(a) * 0.82, 0.05, 0.05, 0.05, 8, COL.gold); } for (let i = 0; i < 5; i++) { const a = i / 5 * PI * 2; b.cyl(Math.cos(a) * 0.27, 0.24, Math.sin(a) * 0.27, 0.045, 0.045, 0.1, 8, COL.chrome); } b.pop(); }
  return b.build();
}

// ---------- помещение в игре ----------
export class Inside {
  constructor(game) { this.g = game; this.cur = null; this.go = null; this.t = 0; this.dark = 0; this.stats = { opened: 0 }; this.mat = game.halls.mat; this.depth = game.halls.depth; this.glassMat = new THREE.MeshBasicMaterial({ color: 0xd8f6ff, transparent: true, opacity: 0.16, depthWrite: false }); this.laserMat = new THREE.MeshBasicMaterial({ color: 0xff2438, transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }); this.stains = { value: 0 }; }
  get on() { return !!this.cur; }
  has(x, z) { return z > 1500 && !!this.cur; }
  roomAt(x, z) { return this.cur ? this.cur.P.roomAt(x - SP.x, z - SP.z) : null; }
  // затемнение, на чёрном — смена
  cross(fn, sec = 0.62) { const g = this.g; g.fade(sec); this.go = { t: 0.3, fn }; g.hero.vx = g.hero.vz = 0; }
  // построить и показать; layout(P) — план; o: { lamp: [r, g, b, k] }
  open(id, layout, o = {}) {
    const g = this.g; if (this.cur) this.close(); if (g.shops.cur) g.shops.close(); if (g.halls.cur) g.halls.close();
    const P = new Plan(g, o.seed || 7); layout(P); P.build();
    const I = this.cur = { id, P, o, group: new THREE.Group(), near: new THREE.Group(), capG: new THREE.Group(), drop: [], made: {}, cols: [], full: null }; I.group.name = 'inside:' + id; I.group.position.set(SP.x, 0, SP.z); I.group.add(I.near, I.capG);
    let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9; for (const r of P.rooms) { x0 = Math.min(x0, r.x0); z0 = Math.min(z0, r.z0); x1 = Math.max(x1, r.x1); z1 = Math.max(z1, r.z1); } I.box = { x0, z0, x1, z1 };
    setSpace({ x0: SP.x + x0 - 6, z0: SP.z + z0 - 6, x1: SP.x + x1 + 6, z1: SP.z + z1 + 6 });
    const add = (geo, mat, q = {}) => { const m = new THREE.Mesh(geo, mat); m.castShadow = q.cast !== false; m.receiveShadow = q.recv !== false; m.customDepthMaterial = this.depth; if (q.order) m.renderOrder = q.order; (q.to || I.group).add(m); I.drop.push(geo); if (q.own) I.drop.push(mat); return m; };
    if (!o.sea) { const w = x1 - x0 + 40, l = z1 - z0 + 40, S = new THREE.Mesh(new THREE.BoxGeometry(w, 26, l), this.shellMat || (this.shellMat = new THREE.MeshBasicMaterial({ color: 0x120a22, side: THREE.BackSide, fog: false }))); S.position.set((x0 + x1) / 2, 9, (z0 + z1) / 2); S.frustumCulled = false; I.near.add(S); I.drop.push(S.geometry); } /* темнота вокруг: за растаявшей стеной и дверью не видно неба */
    add(P.b.build(), this.mat); if (P.sh.pos.length) add(P.sh.build(), this.mat, { to: I.near }); if (P.cap.pos.length) add(P.cap.build(), this.mat, { to: I.capG, cast: false }); if (P.gl.pos.length) add(P.gl.build(), this.glassMat, { cast: false, recv: false, order: 4 });
    // полы: по виду — одна сетка с повторяющейся текстурой
    { const F = new Map(); for (const r of P.rooms) { const k = r.floor || r.L.floor; if (!F.has(k)) F.set(k, new TBatch()); const tb = F.get(k), f = insideFloor(k), s = 1 / f.userData.m; if (k === 'star') { const cx = (r.x0 + r.x1) / 2, cz = (r.z0 + r.z1) / 2, R = f.userData.m / 2, u = (x) => (x - cx) / (2 * R) + 0.5, v = (z) => 0.5 - (z - cz) / (2 * R); tb.quad([r.x0, FLOOR, r.z1], [r.x1, FLOOR, r.z1], [r.x1, FLOOR, r.z0], [r.x0, FLOOR, r.z0], [u(r.x0), v(r.z1)], [u(r.x1), v(r.z1)], [u(r.x1), v(r.z0)], [u(r.x0), v(r.z0)]); } else tb.rect(r.x0, r.z0, r.x1, r.z1, FLOOR, s); }
      for (const [k, tb] of F) { const m = this.fm || (this.fm = {}); if (!m[k]) { m[k] = makeTex(insideFloor(k), { noCut: true }); m[k].side = THREE.FrontSide; } add(tb.build(), m[k], { cast: false }); } }
    // картины и плакаты
    P.arts.forEach((L, i) => { if (!L.length) return; const tb = new TBatch(); for (const q of L) { const M = new THREE.Matrix4().makeRotationY(q.a); M.setPosition(q.x + Math.sin(q.a) * 0.045, FLOOR + q.y, q.z + Math.cos(q.a) * 0.045); tb.setM(M); const uv = i ? artUV(q.k) : posterUV(q.k), w = q.w / 2; tb.quad([-w, 0, 0], [w, 0, 0], [w, q.h, 0], [-w, q.h, 0], [uv[0], uv[1]], [uv[2], uv[1]], [uv[2], uv[3]], [uv[0], uv[3]]); } const m = this.pm || (this.pm = []); if (!m[i]) m[i] = makeTex(i ? artTex() : posterTex(), { noCut: true }); add(tb.build(), m[i], { cast: false }); });
    // окна: ночной город светится, днём — небо
    if (P.wins.length) { const tb = new TBatch(); P.wins.forEach((q, i) => { const M = new THREE.Matrix4().makeRotationY(q.a); M.setPosition(q.x + Math.sin(q.a) * 0.012, FLOOR + q.y, q.z + Math.cos(q.a) * 0.012); tb.setM(M); const w = q.w / 2, u0 = (i * 0.37) % 0.6, u1 = u0 + Math.min(0.4, q.w * 0.12); tb.quad([-w, 0, 0], [w, 0, 0], [w, q.h, 0], [-w, q.h, 0], [u0, 0.06], [u1, 0.06], [u1, 0.94], [u0, 0.94]); }); this.wm = this.wm || new THREE.MeshBasicMaterial({ map: cityTex(), toneMapped: true }); add(tb.build(), this.wm, { cast: false, recv: false }); }
    I.neon = []; for (const q of P.neons) { const tex = neonTex(q.text, q.col, q.script), h = q.h * 1.7, w = h * tex.userData.asp, m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false })); m.position.set(q.x + Math.sin(q.a) * 0.08, FLOOR + q.y, q.z + Math.cos(q.a) * 0.08); m.rotation.y = q.a; m.renderOrder = 4; I.group.add(m); I.neon.push(m); I.drop.push(tex, m.material, m.geometry); }
    // пятна света под лампами
    if (P.lamps.length) { const pos = [], uv = [], col = [], c3 = new THREE.Color(); for (const [x, z, c, h] of P.lamps) { c3.setHex(c); for (const [a, b, u, v] of [[-h, -h, 0, 0], [h, h, 1, 1], [h, -h, 1, 0], [-h, -h, 0, 0], [-h, h, 0, 1], [h, h, 1, 1]]) { pos.push(x + a, FLOOR + 0.03, z + b); uv.push(u, v); col.push(c3.r, c3.g, c3.b); } } const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); G.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); G.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); I.poolM = g.halls.poolMat.clone(); add(G, I.poolM, { cast: false, recv: false, order: 3, own: true }); }
    I.tops = P.tops.map(t => ({ x: SP.x + t.x, z: SP.z + t.z, big: t.big, m: add(t.b.build(), this.mat) })); I.arts = P.arts[1].map(q => ({ ...q, wx: SP.x + q.x, wz: SP.z + q.z }));
    // подставка: тёмная земля вокруг, чтобы разрез стоял как макет на столе; у яхты — море
    if (o.sea && g.water && g.water.material) { const G = new THREE.PlaneGeometry(900, 900); G.rotateX(-PI / 2); const m = new THREE.Mesh(G, g.water.material); m.position.y = -1.6; m.renderOrder = g.water.renderOrder || 0; I.group.add(m); I.drop.push(G); I.sea = m; }
    else { const G = new THREE.PlaneGeometry(260, 260); G.rotateX(-PI / 2); const m = new THREE.Mesh(G, this.baseM || (this.baseM = new THREE.MeshBasicMaterial({ color: 0x120c1c, fog: false }))); m.position.set((x0 + x1) / 2, -0.35, (z0 + z1) / 2); I.group.add(m); I.drop.push(G); }
    // преграды
    const W = (x) => SP.x + x, Z = (z) => SP.z + z; I.cols = P.cols.map(c => c[0] === 'seg' ? addSeg(W(c[1]), Z(c[2]), W(c[3]), Z(c[4]), c[5], c[6]) : c[0] === 'circle' ? addCircle(W(c[1]), Z(c[2]), c[3], c[4]) : addRect(W(c[1]), Z(c[2]), W(c[3]), Z(c[4]), c[5]));
    this.makeNav(I); // до дверей: сквозь двери пути есть
    for (const D of P.doors) this.makeDoor(I, D);
    this.makeLasers(I); this.models(I);
    // свет комнат: одинаковый на всё помещение
    U.uCutR.value.set(0, 0, 1, 0); U.uHallB.value.set(SP.x + x0 - 0.3, SP.z + z0 - 0.3, SP.x + x1 + 0.3, SP.z + z1 + 0.3); const l = o.lamp || [1, 0.88, 0.72, 0.6]; this.lamp0 = l; U.uHallL.value.set(l[0] * l[3], l[1] * l[3], l[2] * l[3], FLOOR + HT + 0.1); this.dark = 0; this.darkT = 0;
    I.group.updateMatrixWorld(true); g.engine.scene.add(I.group); this.see(true); this.stats.opened++; return I;
  }
  close() {
    const I = this.cur, g = this.g; if (!I) return; this.cur = null; setSpace(null); U.uHallL.value.set(0, 0, 0, 0); U.uHallB.value.set(0, 0, 0, 0);
    for (const o of I.cols) if (!o.dead) removeCollider(o); for (const D of I.P.doors) if (D.col && !D.col.dead) removeCollider(D.col);
    for (const m of Object.values(I.made)) m.dispose(); g.engine.scene.remove(I.group); for (const q of I.drop) q.dispose();
  }
  // модели Tripo ставятся, как только пришли
  models(I) {
    let miss = 0; const by = new Map(); for (const q of I.P.mods) (by.get(q.id) || by.set(q.id, []).get(q.id)).push(q);
    for (const [id, L] of by) {
      if (I.made[id]) continue; const M = model(id); if (!M) { miss++; continue; }
      const mats = this.pmat || (this.pmat = {}), J = new THREE.InstancedMesh(M.geo, mats[id] || (mats[id] = propMat(M.tex, {}, 0, true, ON)), L.length), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
      L.forEach((o, i) => { q.setFromAxisAngle(up, o.a); m4.compose(new THREE.Vector3(o.x, FLOOR - (CURB - 0.02) * o.sc + o.y, o.z), q, new THREE.Vector3(o.sc, o.sc, o.sc)); J.setMatrixAt(i, m4); }); J.castShadow = true; J.receiveShadow = true; J.customDepthMaterial = this.depth; J.frustumCulled = false; I.group.add(J); I.made[id] = J;
    }
    I.miss = miss; if (miss && this.g.shops.need) this.g.shops.need();
  }
  see(force) { const I = this.cur; if (!I) return; const g = this.g, full = (g.camv && g.camv.mode === 'chase') || (g.scene && g.scene.on) || (g.camv && g.camv.mode === 'cine'); if (force || I.full !== full) { I.full = full; I.near.visible = full; I.capG.visible = !full; for (const D of I.P.doors) if (D.piv && !D.far && D.type !== 'arch') D.piv.scale.y = full ? 1 : LOW / D.h; } }
  // ---------- двери ----------
  makeDoor(I, D) {
    if (D.type === 'arch') { D.open = 1; return; }
    const G = doorGeo(D), M = new THREE.Mesh(G, this.mat); M.castShadow = true; M.receiveShadow = true; M.customDepthMaterial = this.depth; I.drop.push(G);
    const piv = D.piv = new THREE.Group(), base = D.along === 'x' ? 0 : -PI / 2; D.base = base; D.leaves = [];
    const leafs = (D.type === 'swing' || D.type === 'glass') && D.w > 1.5 ? 2 : 1; piv.position.set(D.x, 0, D.z); piv.rotation.y = base; I.group.add(piv);
    for (let i = 0; i < leafs; i++) { const h = new THREE.Group(), m = i ? M.clone() : M, s = i ? -1 : 1, hx = D.type === 'roll' ? 0 : -s * D.w / 2; h.position.x = hx; if (i) m.rotation.y = PI; m.position.x = -hx; h.add(m); piv.add(h); D.leaves.push({ h, s }); }
    if (D.type === 'glass') { const q = new THREE.PlaneGeometry(D.w > 1.5 ? D.w / 2 - 0.14 : D.w - 0.14, D.h - 0.3); I.drop.push(q); D.leaves.forEach((l) => { const g2 = new THREE.Mesh(q, this.glassMat); g2.material.side = THREE.DoubleSide; g2.position.set(l.s * (D.w > 1.5 ? D.w / 4 : D.w / 2), FLOOR + D.h / 2 + 0.02, 0); g2.renderOrder = 4; l.h.add(g2); }); }
    D.wx = SP.x + D.x; D.wz = SP.z + D.z; this.shutCol(D);
  }
  shutCol(D) { if (D.col && !D.col.dead) return; const h = D.w / 2, x0 = D.along === 'x' ? D.wx - h : D.wx, x1 = D.along === 'x' ? D.wx + h : D.wx, z0 = D.along === 'x' ? D.wz : D.wz - h, z1 = D.along === 'x' ? D.wz : D.wz + h; if (D.col) restoreCollider(D.col); else D.col = addSeg(x0, z0, x1, z1, 0.07, D.type === 'bars' || D.type === 'glass' ? 'hall' : 'wall'); }
  door(id) { return this.cur ? this.cur.P.doors.find(d => d.id === id) : null; }
  unlock(id, open = false) { const D = this.door(id); if (!D) return; D.lock = null; if (open) D.held = true; this.g.sound.play('click', 0.9); }
  // открывается сама, когда рядом кто-то есть и она не заперта; запертая — только для своих (охрана с ключами)
  doorsTick(dt, walkers) {
    const I = this.cur, g = this.g; for (const D of I.P.doors) {
      if (!D.piv) continue; let near = !!D.held; const r = D.type === 'roll' ? 3 : D.type === 'vault' ? 0 : 1.5 + D.w * 0.2;
      if (!near && !D.stay) for (const w of walkers) { if (D.lock && !w.keys) continue; const dx = w.x - D.wx, dz = w.z - D.wz; if (dx * dx + dz * dz < r * r) { near = true; D.side = Math.sign(D.along === 'x' ? dz : -dx) || 1; break; } }
      const want = near ? 1 : 0, was = D.open; D.open += Math.max(-dt * 1.8, Math.min(dt * (D.type === 'vault' ? 0.45 : D.type === 'roll' ? 0.6 : 3.2), want - D.open));
      if (D.open !== was) { if (was === 0) { const k = g.vol(D.wx, D.wz, 22); if (k > 0.05) g.sound.play(D.type === 'steel' || D.type === 'vault' || D.type === 'roll' ? 'thud' : 'door_open', 0.5 * k, g.pan(D.wx, D.wz)); D.dir = D.side || 1; }
        const e = D.open * D.open * (3 - 2 * D.open); if (D.type === 'roll') { D.leaves[0].h.position.y = e * (D.h - 0.25); D.leaves[0].h.scale.y = 1 - e * 0.86; } else for (const l of D.leaves) l.h.rotation.y = -l.s * (D.dir || 1) * e * (D.type === 'vault' ? 1.9 : 1.62);
        if (D.open > 0.45) { if (D.col && !D.col.dead) removeCollider(D.col); } else if (D.open < 0.3 && D.col.dead) this.shutCol(D); }
    }
  }
  // вещь унесли: ближняя к (x, z) исчезает; картина — пустая рама
  took(x, z) {
    const I = this.cur; if (!I) return; let b = null, bd = 1.9; for (const t of I.tops) { if (!t.m.visible) continue; const d = Math.hypot(t.x - x, t.z - z); if (d < bd) { bd = d; b = t; } } if (b) { b.m.visible = false; return; }
    let q = null; bd = 1.7; for (const p of I.arts) { if (p.gone) continue; const d = Math.hypot(p.wx - x, p.wz - z); if (d < bd) { bd = d; q = p; } } if (!q) return; q.gone = true; const G = new THREE.PlaneGeometry(q.w, q.h), m = new THREE.Mesh(G, this.blankM || (this.blankM = new THREE.MeshLambertMaterial({ color: 0x2a2226 }))); m.position.set(q.x + Math.sin(q.a) * 0.052, FLOOR + q.y + q.h / 2, q.z + Math.cos(q.a) * 0.052); m.rotation.y = q.a; I.group.add(m); m.updateMatrixWorld(true); I.drop.push(G);
  }
  // ---------- лазеры ----------
  makeLasers(I) { I.lasers = I.P.lasers.map(L => { const l = Math.hypot(L.x1 - L.x0, L.z1 - L.z0), G = new THREE.Group(), geo = new THREE.BoxGeometry(l, 0.022, 0.022); I.drop.push(geo); for (const y of L.ys) { const m = new THREE.Mesh(geo, this.laserMat); m.position.y = FLOOR + y; m.renderOrder = 6; G.add(m); } G.rotation.y = -Math.atan2(L.z1 - L.z0, L.x1 - L.x0); I.group.add(G); const q = { ...L, G, off: false, cx: (L.x0 + L.x1) / 2, cz: (L.z0 + L.z1) / 2, l, nx: -(L.z1 - L.z0) / l, nz: (L.x1 - L.x0) / l, sh: 0 }; G.position.set(q.cx - SP.x, 0, q.cz - SP.z); return q; }); }
  lasersOff(group, off = true) { if (this.cur) for (const L of this.cur.lasers) if (!group || L.group === group) { L.off = off; L.G.visible = !off; } }
  // задел ли герой луч; присевший проходит под верхними, но нижний на 35 см не перешагнуть
  laserHit(x, z, duck) { const I = this.cur; if (!I) return null; for (const L of I.lasers) { if (L.off) continue; const dx = x - (L.cx + L.nx * L.sh), dz = z - (L.cz + L.nz * L.sh), n = dx * L.nx + dz * L.nz, t = dx * L.nz - dz * L.nx; if (Math.abs(n) < 0.24 && Math.abs(t) < L.l / 2 && L.ys.some(y => y < (duck > 0.2 ? 1.0 : 1.75))) return L; } return null; }
  // ---------- сетка путей ----------
  makeNav(I) {
    const s = 0.36, B = I.box, nx = Math.ceil((B.x1 - B.x0) / s), nz = Math.ceil((B.z1 - B.z0) / s), free = new Uint8Array(nx * nz), q = [];
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const x = B.x0 + (i + 0.5) * s, z = B.z0 + (j + 0.5) * s; if (!I.P.roomAt(x, z)) { let dr = false; for (const D of I.P.doors) if (Math.abs(x - D.x) < (D.along === 'x' ? D.w / 2 - 0.2 : 0.4) && Math.abs(z - D.z) < (D.along === 'x' ? 0.4 : D.w / 2 - 0.2)) dr = true; if (!dr) continue; }
      const X = SP.x + x, Z = SP.z + z; queryColliders(X, Z, 0.5, q); let d = 9; for (const o of q) { let e = 9; if (o.t === 0) e = Math.hypot(Math.max(o.x0 - X, 0, X - o.x1), Math.max(o.z0 - Z, 0, Z - o.z1)); else if (o.t === 1) e = Math.hypot(o.x - X, o.z - Z) - o.r; else { const ex = o.x1 - o.x0, ez = o.z1 - o.z0, t = Math.max(0, Math.min(1, ((X - o.x0) * ex + (Z - o.z0) * ez) / (ex * ex + ez * ez || 1))); e = Math.hypot(o.x0 + ex * t - X, o.z0 + ez * t - Z) - o.r; } if (e < d) d = e; }
      free[j * nx + i] = d > 0.29 ? (d > 0.5 ? 2 : 1) : 0;
    }
    I.nav = { s, nx, nz, x0: SP.x + B.x0, z0: SP.z + B.z0, free, gc: new Float32Array(nx * nz), from: new Int32Array(nx * nz), st: new Int32Array(nx * nz), tick: 0 };
  }
  cell(x, z) { const N = this.cur.nav, i = Math.floor((x - N.x0) / N.s), j = Math.floor((z - N.z0) / N.s); if (i >= 0 && j >= 0 && i < N.nx && j < N.nz && N.free[j * N.nx + i]) return j * N.nx + i; let b = -1, bd = 1e9; for (let dj = -4; dj <= 4; dj++) for (let di = -4; di <= 4; di++) { const a = i + di, c = j + dj; if (a < 0 || c < 0 || a >= N.nx || c >= N.nz || !N.free[c * N.nx + a]) continue; const d = di * di + dj * dj; if (d < bd) { bd = d; b = c * N.nx + a; } } return b; }
  clear(ax, az, bx, bz) { const N = this.cur.nav, l = Math.hypot(bx - ax, bz - az), n = Math.ceil(l / (N.s * 0.5)); for (let k = 0; k <= n; k++) { const x = ax + (bx - ax) * k / (n || 1), z = az + (bz - az) * k / (n || 1), i = Math.floor((x - N.x0) / N.s), j = Math.floor((z - N.z0) / N.s); if (i < 0 || j < 0 || i >= N.nx || j >= N.nz || !N.free[j * N.nx + i]) return false; } return true; }
  // путь: A* по клеткам, потом лишние точки выбрасываются; [] — рядом, null — не пройти
  path(ax, az, bx, bz, cost = null) {
    const N = this.cur && this.cur.nav; if (!N) return null; const A = this.cell(ax, az), B = this.cell(bx, bz); if (A < 0 || B < 0) return null; if (A === B) return [{ x: bx, z: bz }];
    const T0 = ++N.tick, nx = N.nx, H = [], bi = B % nx, bj = (B / nx) | 0, hx = (k) => { const dx = Math.abs(k % nx - bi), dz = Math.abs(((k / nx) | 0) - bj); return Math.max(dx, dz) + 0.41 * Math.min(dx, dz); };
    const push = (k, f) => { let i = H.length; H.push([f, k]); while (i) { const p = (i - 1) >> 1; if (H[p][0] <= f) break; H[i] = H[p]; i = p; } H[i] = [f, k]; };
    const pop = () => { const r = H[0], e = H.pop(); if (H.length) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= H.length) break; if (c + 1 < H.length && H[c + 1][0] < H[c][0]) c++; if (H[c][0] >= e[0]) break; H[i] = H[c]; i = c; } H[i] = e; } return r; };
    N.gc[A] = 0; N.st[A] = T0; N.from[A] = -1; push(A, hx(A)); let found = false, it = 0;
    while (H.length && it++ < 14000) { const [f, k] = pop(); if (k === B) { found = true; break; } if (f > N.gc[k] + hx(k) + 1e-3) continue; const i = k % nx, j = (k / nx) | 0;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { if (!di && !dj) continue; const a = i + di, c = j + dj; if (a < 0 || c < 0 || a >= nx || c >= N.nz) continue; const m = c * nx + a; if (!N.free[m]) continue; if (di && dj && (!N.free[j * nx + a] || !N.free[c * nx + i])) continue; const g = N.gc[k] + (di && dj ? 1.41 : 1) * (N.free[m] === 1 ? 1.7 : 1) + (cost ? cost(m) : 0); if (N.st[m] !== T0 || g < N.gc[m] - 1e-4) { N.st[m] = T0; N.gc[m] = g; N.from[m] = k; push(m, g + hx(m)); } } }
    if (!found) return null; const L = []; for (let k = B; k >= 0; k = N.from[k]) L.push({ x: N.x0 + (k % nx + 0.5) * N.s, z: N.z0 + (((k / nx) | 0) + 0.5) * N.s }); L.reverse(); L[L.length - 1] = { x: bx, z: bz };
    const out = []; let i = 0; while (i < L.length - 1) { let j = Math.min(L.length - 1, i + 24); while (j > i + 1 && !this.clear(L[i].x, L[i].z, L[j].x, L[j].z)) j--; out.push(L[j]); i = j; } return out;
  }
  // следующая точка пути для ходока o (держит путь у себя); прямо видно — сразу цель
  next(o, x, z, tx, tz) {
    const n = o._nv || (o._nv = { p: null, i: 0, tx: 1e9, tz: 0, t: 0 }), now = this.t; if (this.clear(x, z, tx, tz)) { n.p = null; return { x: tx, z: tz }; }
    if (!n.p || Math.hypot(tx - n.tx, tz - n.tz) > 1.2 || now - n.t > 4) { n.p = this.path(x, z, tx, tz); n.i = 0; n.tx = tx; n.tz = tz; n.t = now; if (!n.p) return { x: tx, z: tz, bad: true }; }
    while (n.i < n.p.length - 1 && Math.hypot(n.p[n.i].x - x, n.p[n.i].z - z) < 0.4) n.i++; return n.p[n.i];
  }
  // взгляд: стены и закрытые двери закрывают; присевшего прячет и низкое
  sees(ax, az, bx, bz, duck = 0) { return rayHit(ax, az, bx, bz, true) >= 1 && (duck < 0.25 || rayHit(ax, az, bx, bz, false, 0) >= 0.985 || Math.hypot(bx - ax, bz - az) < 1.3); }
  // ---------- каждый кадр ----------
  update(dt, hero, walkers) {
    this.t += dt; const g = this.g; if (this.go) { hero.vx = hero.vz = 0; this.go.t -= dt; if (this.go.t <= 0) { const f = this.go.fn; this.go = null; f(); } return; }
    const I = this.cur; if (!I) return; if (I.miss) this.models(I); this.see(); this.doorsTick(dt, walkers);
    for (const L of I.lasers) if (L.move && !L.off) { L.sh = Math.sin(this.t * 2 * PI / L.move[1]) * L.move[0]; L.G.position.set(L.cx - SP.x + L.nx * L.sh, 0, L.cz - SP.z + L.nz * L.sh); } this.laserMat.opacity = 0.7 + 0.2 * Math.sin(this.t * 23);
    if (this.darkT > 0) this.darkT -= dt; const wantD = this.darkT > 0 ? 1 : 0; this.dark += Math.max(-dt * 2.5, Math.min(dt * 6, wantD - this.dark));
    const night = g.night, l = this.lamp0, k = (0.85 + 0.3 * night) * (I.full ? 1 : 0.35 + 0.65 * night) * (1 - 0.88 * this.dark) * l[3], al = this.alarmK ? 0.5 + 0.5 * Math.sin(this.t * 7) : 0; U.uHallL.value.set(l[0] * k * (1 + 0.5 * al), l[1] * k * (1 - 0.35 * al), l[2] * k * (1 - 0.35 * al), FLOOR + HT + 0.1);
    if (I.poolM) I.poolM.opacity = (0.2 + 0.24 * night) * (1 - this.dark); I.neon.forEach((m, i) => m.material.color.setScalar((Math.sin(this.t * 31 + i * 7) > 0.985 && Math.sin(this.t * 1.3 + i) > 0.6 ? 0.45 : 1) * (1 - this.dark))); if (this.wm) this.wm.color.setScalar(0.42 + 0.58 * night);
  }
  lightsOff(sec) { this.darkT = sec; }
}
