// Залы (этап 7, концепт 03): налёт на ювелирный дом, банк и казино идёт внутри. Круг у двери начинает налёт: дом исчезает
// (срез в шейдерах, gfx.js: uCutB), на его месте — зал под тем же углом камеры: дальние стены высокие, ближние — по пояс,
// крыши нет. Добыча: витрины (разбить и взять), кассы и фишки (взять), сейф и хранилище (взломать, потом взять).
// Стены и мебель — препятствия; в дверь проходит человек, но не машина. Унёс добычу за дверь — налёт кончен (places.js),
// а когда герой отошёл, дом встаёт на место.
// Этап 9: у двери каждого зала — охранник (модель Tripo); сработала тревога — достаёт пистолет и стреляет, из зала не выходит.
// В банке за стойкой — кассиры своей модели.
import * as THREE from 'three';
import { Batch, TBatch, rng } from './geom.js';
import { makeMain, makeDepth, makeTex, canvasTex, U } from './gfx.js';
import { colliders, addRect, addSeg, addCircle, removeCollider, restoreCollider, CURB } from './map.js';
import { placeById } from './plan.js';
import { model, propMat } from './models.js';
import { GL, PROTO } from './props.js';
import { CF } from './config.js';
import { randomLook } from './people.js';
import { tr } from './lang.js';

// margin — поля среза вокруг дома (маркизы, вывески); gap — ширина двери; reach — с какого расстояния берут добычу;
// grab — сколько секунд класть в сумку; close — на сколько метров отойти от дома, чтобы он встал на место
export const HALL = { margin: 1.8, gap: 1.8, wallH: 4.4, lowH: 0.95, reach: 1.45, grab: 0.8, close: 16 };
export const HALL_IDS = ['jewel', 'bank', 'casino'];
export const HALL_MODELS = ['pp-showcase', 'pp-vault', 'pp-slot'];
// сколько в зале денег (у налёта у двери третьей ступени было 3 200–5 400)
export const HALL_SUM = { jewel: [4000, 6000], bank: [5200, 8000], casino: [4500, 7000] };
// добыча: w — доля суммы, drill — секунды взлома, glass — сначала разбить стекло
export const LOOT = {
  case: { w: 1, glass: true, say: 'разбить витрину' }, drawer: { w: 0.55, say: 'взять деньги из кассы' }, cash: { w: 2.2, say: 'забрать пачки денег' },
  chips: { w: 0.45, say: 'забрать фишки' }, safe: { w: 2.6, drill: 4.5, say: 'взломать сейф' }, vault: { w: 0, drill: 6, say: 'взломать хранилище' },
};
export const FLOOR = CURB + 0.045; const CUT_Y = CURB + 0.03, MODEL_Y = FLOOR - (CURB - 0.02); // модели предметов стоят низом на высоте CURB − 2 см
export const CASE = { sc: 1.35, glassY: 0.98 }; // витрина: тумба растянута вширь; колпак — от верха тумбы
export const HIDE = { b: 1, pot: 1, planter: 1, scooter: 1, palm: 1, lamp: 1, post: 1, rope: 1, table: 1, surf: 1, tree: 1 }; // что убрать вместе с домом
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
const GUARD = { hp: 70, range: 13 }; // охранник зала: прочность и с какого расстояния стреляет
const guardLook = (seed) => randomLook(rng(seed), { cast: 'guard', legs: 'pants', bag: null, hat: null, glasses: false });

// ---------- где зал: дом за кругом, дверь, оси ----------
// s — вдоль фасада (ось t), d — вглубь дома (против n); мир = дверь + t·s − n·d
export function hallFrame(p) {
  if (!p) return null;
  const tx = p.x - p.nx * 5, tz = p.z - p.nz * 5; let best = null, bd = 1e9;
  for (const o of colliders.rects) {
    if (o.tag !== 'b') continue;
    const d = Math.hypot(Math.max(o.x0 - tx, 0, tx - o.x1), Math.max(o.z0 - tz, 0, tz - o.z1)) - (o.x1 - o.x0) * (o.z1 - o.z0) * 1e-4;
    if (d < bd) { bd = d; best = o; }
  }
  if (!best || bd > 8) return null;
  const r = best, n = { x: p.nx, z: p.nz }, t = { x: -p.nz, z: p.nx };
  const door = Math.abs(n.x) > 0.5 ? { x: n.x > 0 ? r.x1 : r.x0, z: Math.max(r.z0 + 2, Math.min(r.z1 - 2, p.z)) } : { x: Math.max(r.x0 + 2, Math.min(r.x1 - 2, p.x)), z: n.z > 0 ? r.z1 : r.z0 };
  const loc = (x, z) => [(x - door.x) * t.x + (z - door.z) * t.z, -((x - door.x) * n.x + (z - door.z) * n.z)];
  const cs = [[r.x0, r.z0], [r.x1, r.z0], [r.x0, r.z1], [r.x1, r.z1]].map(([x, z]) => loc(x, z));
  const s0 = Math.min(...cs.map(c => c[0])), s1 = Math.max(...cs.map(c => c[0])), D = Math.max(...cs.map(c => c[1]));
  // срез: дом с полями и то, что пристроено к фасаду (портик банка, стойки навеса казино)
  const M = HALL.margin; let cut = { x0: r.x0 - M, z0: r.z0 - M, x1: r.x1 + M, z1: r.z1 + M };
  for (const o of colliders.rects) {
    if (o === r || o.tag !== 'b') continue;
    const [cs_, cd] = loc((o.x0 + o.x1) / 2, (o.z0 + o.z1) / 2);
    if (cd < 0.3 && cd > -6 && cs_ > s0 - 0.5 && cs_ < s1 + 0.5) cut = { x0: Math.min(cut.x0, o.x0 - 0.6), z0: Math.min(cut.z0, o.z0 - 0.6), x1: Math.max(cut.x1, o.x1 + 0.6), z1: Math.max(cut.z1, o.z1 + 0.6) };
  }
  const W = (s, d) => [door.x + t.x * s - n.x * d, door.z + t.z * s - n.z * d];
  return { id: p.id, p, rect: { x0: r.x0, z0: r.z0, x1: r.x1, z1: r.z1 }, cut, n, t, door, s0, s1, D, body: r, W, loc };
}
// прямоугольники срезов (dress.js не ставит туда вазоны и мотороллеры: вместе с домом они бы исчезали)
export function hallCuts() { return HALL_IDS.map(id => hallFrame(placeById(id))).filter(Boolean).map(H => H.cut); }

// ---------- текстуры полов ----------
function floorTex(kind, H) {
  const W = H.s1 - H.s0, D = H.Dw || H.D, px = 1024 / Math.max(W, D), cw = Math.round(W * px), ch = Math.round(D * px);
  return canvasTex(cw, ch, (g) => {
    const X = s => (s - H.s0) * px, Y = d => d * px, R = rng(77 + kind.length);
    if (kind === 'jewel') {
      // мрамор цвета сливок с прожилками, по краю — зелёная кайма с золотом; в середине — солнце из зелёных и кремовых лучей
      g.fillStyle = '#efe4d2'; g.fillRect(0, 0, cw, ch);
      g.strokeStyle = 'rgba(160,140,120,0.22)'; g.lineWidth = 1.2; for (let i = 0; i < 70; i++) { g.beginPath(); let x = R() * cw, y = R() * ch; g.moveTo(x, y); for (let k = 0; k < 6; k++) { x += (R() - 0.5) * 90; y += (R() - 0.3) * 60; g.lineTo(x, y); } g.stroke(); }
      g.strokeStyle = 'rgba(120,100,80,0.18)'; g.lineWidth = 1; for (let s = H.s0; s < H.s1; s += 1.2) { g.beginPath(); g.moveTo(X(s), 0); g.lineTo(X(s), ch); g.stroke(); } for (let d = 0; d < D; d += 1.2) { g.beginPath(); g.moveTo(0, Y(d)); g.lineTo(cw, Y(d)); g.stroke(); }
      const b = 0.7 * px; g.fillStyle = '#1f6a57'; g.fillRect(0, 0, cw, b); g.fillRect(0, ch - b, cw, b); g.fillRect(0, 0, b, ch); g.fillRect(cw - b, 0, b, ch);
      g.strokeStyle = '#d9b24a'; g.lineWidth = 0.12 * px; g.strokeRect(b, b, cw - 2 * b, ch - 2 * b);
      const cx = X(0), cy = Y(H.sun), r0 = H.sunR * px;
      for (let i = 0; i < 32; i++) { const a0 = i / 32 * Math.PI * 2, a1 = (i + 1) / 32 * Math.PI * 2; g.fillStyle = i % 2 ? '#e8dcc4' : '#1f6a57'; g.beginPath(); g.moveTo(cx, cy); g.arc(cx, cy, r0, a0, a1); g.closePath(); g.fill(); }
      g.strokeStyle = '#d9b24a'; for (const [rr, w] of [[r0, 0.16], [r0 * 0.62, 0.1], [r0 * 0.25, 0.12]]) { g.lineWidth = w * px; g.beginPath(); g.arc(cx, cy, rr, 0, Math.PI * 2); g.stroke(); }
      g.fillStyle = '#d9b24a'; g.beginPath(); g.arc(cx, cy, r0 * 0.12, 0, Math.PI * 2); g.fill();
    } else if (kind === 'bank') {
      // мраморные ромбы: сливки и бирюза, по краю — тёмная кайма
      g.fillStyle = '#ece2cf'; g.fillRect(0, 0, cw, ch);
      const q = 1.1 * px; for (let i = -2; i < cw / q + 2; i++) for (let k = -2; k < ch / q + 2; k++) if ((i + k) % 2 === 0) { const x = i * q, y = k * q; g.fillStyle = (i * 7 + k * 3) % 5 ? '#2f7d7a' : '#3a8f8a'; g.beginPath(); g.moveTo(x, y - q / 2); g.lineTo(x + q / 2, y); g.lineTo(x, y + q / 2); g.lineTo(x - q / 2, y); g.closePath(); g.fill(); }
      g.strokeStyle = 'rgba(255,255,255,0.18)'; g.lineWidth = 1; for (let i = 0; i < 40; i++) { g.beginPath(); let x = R() * cw, y = R() * ch; g.moveTo(x, y); for (let k = 0; k < 5; k++) { x += (R() - 0.5) * 70; y += (R() - 0.5) * 70; g.lineTo(x, y); } g.stroke(); }
      const b = 0.55 * px; g.fillStyle = '#5a3a2a'; g.fillRect(0, 0, cw, b); g.fillRect(0, ch - b, cw, b); g.fillRect(0, 0, b, ch); g.fillRect(cw - b, 0, b, ch);
      g.strokeStyle = '#d9b24a'; g.lineWidth = 0.08 * px; g.strokeRect(b, b, cw - 2 * b, ch - 2 * b);
    } else {
      // ковёр казино: вишнёвый, золотые ромбы и бирюзовые кружки
      g.fillStyle = '#8a1630'; g.fillRect(0, 0, cw, ch);
      const q = 1.0 * px; for (let i = 0; i < cw / q + 1; i++) for (let k = 0; k < ch / q + 1; k++) {
        const x = i * q, y = k * q; g.strokeStyle = '#d9a84a'; g.lineWidth = 0.05 * px; g.beginPath(); g.moveTo(x, y - q * 0.42); g.lineTo(x + q * 0.42, y); g.lineTo(x, y + q * 0.42); g.lineTo(x - q * 0.42, y); g.closePath(); g.stroke();
        g.fillStyle = (i + k) % 2 ? '#3fb8b0' : '#f2c14e'; g.beginPath(); g.arc(x + q / 2, y + q / 2, 0.07 * px, 0, Math.PI * 2); g.fill();
      }
      const b = 0.45 * px; g.fillStyle = '#4a0c1c'; g.fillRect(0, 0, cw, b); g.fillRect(0, ch - b, cw, b); g.fillRect(0, 0, b, ch); g.fillRect(cw - b, 0, b, ch);
    }
  }, false);
}
// круг света на полу (вечером): белый круг с мягким краем
let _pool = null;
const poolTex = () => _pool || (_pool = canvasTex(64, 64, (g) => { const r = g.createRadialGradient(32, 32, 2, 32, 32, 31); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.5, 'rgba(255,255,255,0.45)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); }, false));
// блёстка: четырёхлучевая звёздочка
let _star = null;
const starTex = () => _star || (_star = canvasTex(64, 64, (g) => { const r = g.createRadialGradient(32, 32, 0, 32, 32, 12); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); g.fillStyle = 'rgba(255,255,255,0.9)'; for (const [w, h] of [[2.5, 30], [30, 2.5]]) { g.beginPath(); g.ellipse(32, 32, w, h, 0, 0, Math.PI * 2); g.fill(); } }, false));
// вывеска на стене: золотые буквы на тёмном
function signTex(text, col = '#f2d27a', bg = '#2a1a30') {
  text = tr(text); // английский (этап 11.3)
  return canvasTex(512, 128, (g, w, h) => { g.fillStyle = bg; g.fillRect(0, 0, w, h); g.strokeStyle = col; g.lineWidth = 5; g.strokeRect(8, 8, w - 16, h - 16); g.font = '700 64px Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.shadowColor = col; g.shadowBlur = 12; g.fillStyle = col; g.fillText(text, w / 2, h / 2 + 3); }, false);
}

// ---------- сборка зала ----------
const C = {
  gold: 0xd9b24a, goldD: 0xa8822e, marble: 0x1f6a57, marbleL: 0x2f8a70, cream: 0xefe4d2, velvet: 0x7a1428, steel: 0x9aa4b0, steelD: 0x5e6670,
  cap: 0x2a1a30, wood: 0x6a3a24, woodL: 0x8a5232, felt: 0x1f7a4a, black: 0x1a1418,
};
// стиль стен по залу: inner — стена над панелью, panel — панель до 1,1 м, out — снаружи (цвет дома)
const STYLE = {
  jewel: { inner: 0xf2a7b8, panel: C.marble, out: 0x2f8f86, trim: C.gold },
  bank: { inner: 0xe9dcc2, panel: 0x5a3a2a, out: 0xd99a6c, trim: C.gold },
  casino: { inner: 0x5a1a3a, panel: 0x2a0c1a, out: 0xd8946a, trim: C.gold },
};

class Kit {
  constructor(H, mat) {
    this.H = H; this.b = new Batch(); this.glass = new Batch(); this.tb = new TBatch(); this.pools = []; this.cols = []; this.loot = []; this.staff = []; this.cases = []; this.slots = []; this.signs = [];
    const M = new THREE.Matrix4().makeBasis(new THREE.Vector3(H.t.x, 0, H.t.z), new THREE.Vector3(0, 1, 0), new THREE.Vector3(-H.n.x, 0, -H.n.z)); M.setPosition(H.door.x, 0, H.door.z);
    this.M = M; this.b.push(M); this.glass.push(M); this.mat = mat;
  }
  W(s, d) { return this.H.W(s, d); }
  // препятствия (в мире)
  seg(s0, d0, s1, d1, r, tag) { const a = this.W(s0, d0), b = this.W(s1, d1); this.cols.push(['seg', a[0], a[1], b[0], b[1], r, tag]); }
  circle(s, d, r, tag) { const a = this.W(s, d); this.cols.push(['circle', a[0], a[1], r, tag]); }
  box(s0, d0, s1, d1, tag) { const a = this.W(s0, d0), b = this.W(s1, d1); this.cols.push(['rect', Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1]), tag]); }
  pool(s, d, size, col) { this.pools.push({ s, d, size, col }); }
  item(kind, s, d, o = {}) { const w = this.W(s, d), it = { kind, s, d, x: w[0], z: w[1], ...o }; this.loot.push(it); return it; }
  person(s, d, face, look, o = {}) { const w = this.W(s, d), f = this.W(s + face[0], d + face[1]); this.staff.push({ x: w[0], z: w[1], a: Math.atan2(f[0] - w[0], f[1] - w[1]), look, ...o }); }
  // стены по периметру: дальние (их камера видит изнутри) — высокие, ближние — по пояс; в фасаде — дверь
  walls(st, doorH = 2.5) {
    const H = this.H, b = this.b, T = 0.24, gap = HALL.gap / 2, D = H.Dw || H.D; // Dw — глубина открытой части зала (дальше — подсобка под крышей)
    const sides = [
      { a: [H.s0, 0], b: [H.s1, 0], o: [0, -1], door: true }, { a: [H.s1, 0], b: [H.s1, D], o: [1, 0] },
      { a: [H.s1, D], b: [H.s0, D], o: [0, 1] }, { a: [H.s0, D], b: [H.s0, 0], o: [-1, 0] },
    ];
    this.far = {};
    for (const w of sides) {
      const ox = H.t.x * w.o[0] - H.n.x * w.o[1], oz = H.t.z * w.o[0] - H.n.z * w.o[1], far = ox * CF.x + oz * CF.z > 0.05;
      this.far[w.o.join(',')] = far;
      const h = far ? HALL.wallH : HALL.lowH, along = w.o[0] === 0; // стена вдоль s (фасад и задняя) или вдоль d (боковые)
      const pieces = w.door ? [[H.s0, -gap], [gap, H.s1]] : [[0, 1]];
      for (const [p0, p1] of pieces) {
        let a0, a1; if (w.door) { a0 = p0; a1 = p1; } else if (along) { a0 = H.s0; a1 = H.s1; } else { a0 = 0; a1 = D; }
        const len = a1 - a0, mid = (a0 + a1) / 2;
        // коробка стены: вдоль s — (mid, edge), вдоль d — (edge, mid); толщина внутрь
        const put = (inset, th, y0, hh, col, o) => {
          if (along) { const dEdge = w.o[1] < 0 ? 0 : D, dc = w.o[1] < 0 ? dEdge + inset + th / 2 : dEdge - inset - th / 2; b.box(mid, y0, dc, len, hh, th, col, o); }
          else { const sEdge = w.o[0] > 0 ? H.s1 : H.s0, sc = w.o[0] > 0 ? sEdge - inset - th / 2 : sEdge + inset + th / 2; b.box(sc, y0, mid, th, hh, len, col, o); }
        };
        put(0, 0.06, FLOOR - 0.05, h + 0.05, st.out);                 // снаружи — цвет дома
        put(0.06, T - 0.06, FLOOR, Math.min(h, 1.1), st.panel);         // панель
        if (h > 1.2) put(0.06, T - 0.06, FLOOR + 1.1, h - 1.1, st.inner); // стена
        put(T - 0.01, 0.04, FLOOR + 1.08, 0.06, st.trim, { g: 0 });      // золотой поясок
        if (far) put(T - 0.01, 0.06, FLOOR + h - 0.42, 0.14, st.trim);  // карниз
        put(-0.02, T + 0.04, FLOOR + h, 0.1, C.cap);                     // срез стены — тёмная кромка
        // препятствие: низкая стена не мешает видеть и стрелять поверх
        if (along) { const dc = w.o[1] < 0 ? T / 2 : D - T / 2; this.seg(a0, dc, a1, dc, T / 2 + 0.02, far ? 'wall' : 'hall'); }
        else { const sc = w.o[0] > 0 ? H.s1 - T / 2 : H.s0 + T / 2; this.seg(sc, a0, sc, a1, T / 2 + 0.02, far ? 'wall' : 'hall'); }
      }
    }
    // дверь: золотые косяки и открытые стеклянные створки
    for (const sg of [-1, 1]) {
      b.box(sg * (gap + 0.1), FLOOR, 0.12, 0.2, doorH, 0.28, C.gold); this.circle(sg * (gap + 0.1), 0.12, 0.16, 'post');
      // створка открыта наружу на 70°
      const L = 0.95, a = sg * 1.2, hx = sg * gap, ex = hx + Math.sin(-a) * 0, cx = hx + sg * Math.cos(1.2) * L / 2 * -1, cz = -Math.sin(1.2) * L / 2;
      const m = new THREE.Matrix4().makeRotationY(sg * -1.2); m.setPosition(hx, 0, 0);
      b.push(m); this.glass.push(m);
      b.box(-sg * L / 2, FLOOR, 0, L, 0.08, 0.06, C.gold); b.box(-sg * L / 2, FLOOR + doorH - 0.12, 0, L, 0.1, 0.06, C.gold);
      b.box(-sg * 0.03, FLOOR, 0, 0.06, doorH, 0.07, C.gold); b.box(-sg * (L - 0.03), FLOOR, 0, 0.06, doorH, 0.07, C.gold);
      for (const y of [0.9, 1.6]) b.box(-sg * L / 2, FLOOR + y, 0, L, 0.035, 0.05, C.gold); // ар-деко: перекладины
      this.glass.box(-sg * L / 2, FLOOR + 0.08, 0, L - 0.08, doorH - 0.2, 0.02, 0xcfeff5);
      b.pop(); this.glass.pop(); void ex; void cx; void cz;
    }
    b.box(0, FLOOR + doorH, 0.12, HALL.gap + 0.4, 0.22, 0.3, C.gold); // перемычка над дверью
    // подсобка за дальней стеной зала — под крышей, как остаток дома
    if (H.Dw && H.Dw < H.D - 0.3) { const d0 = H.Dw, hh = HALL.wallH + 0.25; b.box((H.s0 + H.s1) / 2, FLOOR - 0.05, (d0 + H.D) / 2, H.s1 - H.s0, hh, H.D - d0, st.out, { top: st.roof || 0x7a6a86 }); b.box((H.s0 + H.s1) / 2, FLOOR + hh - 0.05, d0 + 0.12, H.s1 - H.s0, 0.35, 0.24, C.cap); this.box(H.s0, d0, H.s1, H.D, 'wall'); }
  }
  floor(kind) {
    const H = this.H, tb = this.tb; tb.setM(this.M);
    const D = H.Dw || H.D; tb.quad([H.s0, FLOOR, D], [H.s1, FLOOR, D], [H.s1, FLOOR, 0], [H.s0, FLOOR, 0], [0, 1], [1, 1], [1, 0], [0, 0]);
    this.floorTex = floorTex(kind, H);
  }
  // бра: золотой веер на стене, вечером светится; под ним — круг света на полу
  sconce(s, d, face, col = 0xffe2a8) {
    const b = this.b, m = new THREE.Matrix4().makeRotationY(Math.atan2(face[0], face[1])); m.setPosition(s, 0, d);
    b.push(m); b.box(0, FLOOR + 2.3, 0.04, 0.16, 0.5, 0.08, C.gold); b.cyl(0, FLOOR + 2.55, 0.1, 0.22, 0.05, 0.28, 10, col, { g: GL(1), a0: Math.PI, a1: Math.PI * 2 }); b.ball(0, FLOOR + 2.62, 0.12, 0.09, 0.09, 0.09, col, { g: GL(1) }); b.pop();
    this.pool(s + face[0] * 1.0, d + face[1] * 1.0, 2.4, col);
  }
  column(s, d, r = 0.3) {
    const b = this.b; b.cyl(s, FLOOR, d, r + 0.08, r + 0.08, 0.3, 14, C.gold); b.cyl(s, FLOOR + 0.3, d, r, r, HALL.wallH - 0.8, 14, C.marbleL); b.cyl(s, FLOOR + HALL.wallH - 0.5, d, r, r + 0.14, 0.3, 14, C.gold); b.box(s, FLOOR + HALL.wallH - 0.2, d, (r + 0.18) * 2, 0.2, (r + 0.18) * 2, C.gold);
    this.circle(s, d, r + 0.1, 'post');
  }
  plant(s, d, k = 4, sc = 1.25) { const P = PROTO.plants && PROTO.plants[k]; if (P) this.b.stamp(P, s, FLOOR, d, s * 0.7 + d, sc); this.circle(s, d, 0.42, 'pot'); }
  palm(s, d) { const P = PROTO.palmSmall && PROTO.palmSmall[0]; if (P) { this.b.cyl(s, FLOOR, d, 0.42, 0.34, 0.55, 12, C.gold); this.b.stamp(P, s, FLOOR + 0.45, d, s + d, 0.75); } this.circle(s, d, 0.45, 'pot'); }
  // ниша на дальней стене с колье на бархатном бюсте (как на концепте 03)
  niche(s, d, face) {
    const b = this.b, m = new THREE.Matrix4().makeRotationY(Math.atan2(face[0], face[1])); m.setPosition(s, 0, d);
    b.push(m);
    b.box(0, FLOOR + 1.25, 0.02, 1.05, 1.45, 0.05, C.goldD); b.box(0, FLOOR + 1.3, 0.05, 0.9, 1.3, 0.04, 0x3a0e1c);
    b.cyl(0, FLOOR + 2.55, 0.06, 0.52, 0.52, 0.06, 16, C.goldD, { a0: 0, a1: Math.PI });
    b.box(0, FLOOR + 1.3, 0.22, 0.9, 0.06, 0.34, C.gold); // полочка
    b.cyl(0, FLOOR + 1.36, 0.2, 0.06, 0.06, 0.32, 8, C.velvet); b.ball(0, FLOOR + 1.72, 0.2, 0.2, 0.16, 0.1, C.velvet); b.ball(0, FLOOR + 1.98, 0.2, 0.09, 0.12, 0.09, C.velvet);
    const pts = []; for (let k = 0; k <= 10; k++) { const a = Math.PI * (0.1 + 0.8 * k / 10); pts.push([Math.cos(a) * 0.16, FLOOR + 1.76 - Math.sin(a) * 0.14, 0.3]); } b.tube(pts, 0.018, 5, 0xf4d77a, { g: GL(0.4) });
    for (let k = 0; k < 7; k++) { const a = Math.PI * (0.15 + 0.7 * k / 6); b.ball(Math.cos(a) * 0.16, FLOOR + 1.76 - Math.sin(a) * 0.14, 0.31, 0.025, 0.025, 0.025, k === 3 ? 0xe0304a : 0xfff4e6); }
    b.ball(0, FLOOR + 2.4, 0.12, 0.06, 0.06, 0.06, 0xffe8c0, { g: GL(1) }); // лампочка в нише
    b.pop();
  }
  // красная лампа тревоги на стене (мигает, пока воет сигнализация)
  alarm(s, d, face) { const w = this.W(s + face[0] * 0.16, d + face[1] * 0.16); this.lamp = { x: w[0], z: w[1], y: FLOOR + 3.3 }; const b = this.b, m = new THREE.Matrix4().makeRotationY(Math.atan2(face[0], face[1])); m.setPosition(s, 0, d); b.push(m); b.box(0, FLOOR + 3.1, 0.05, 0.36, 0.14, 0.1, C.steelD); b.pop(); }
  // витрина ювелирного: тумба-модель с украшениями под стеклянным колпаком
  showcase(s, d) { const it = this.item('case', s, d, { glassI: this.cases.length, r: 0.42 }); this.cases.push({ s, d, ry: Math.atan2(-s, -d) }); this.circle(s, d, 0.42, 'case'); return it; }
  sign(text, s, d, face, w = 3.2, y = 3.3, col) { this.signs.push({ text, s, d, face, w, y, col }); }
}

// ---------- три зала ----------
const LAYOUT = {
  // Ювелирный дом «Бриллиант» (концепт 03): солнце на мраморном полу, шесть витрин кольцом, изогнутая стойка с кассиршей,
  // ниши с колье на бархатных бюстах, бра-веера, колонны, диван для гостей. Зал — передняя часть дома, сзади — подсобка под крышей.
  jewel(k) {
    const H = k.H, b = k.b, S0 = H.s0, S1 = H.s1; H.Dw = Math.min(H.D, 11.5); const D = H.Dw;
    H.sun = D * 0.5; H.sunR = Math.min(4.4, (S1 - S0) * 0.24);
    k.floor('jewel'); k.walls({ ...STYLE.jewel, roof: 0x6f6178 });
    const back = [0, -1], side = [1, 0];
    const ns = 5, sp = (S1 - S0 - 5.0) / (ns - 1);
    for (let i = 0; i < ns; i++) { const s = S0 + 2.5 + i * sp; if (Math.abs(s - (S0 + 3.8)) < 1.2) continue; k.niche(s, D - 0.25, back); if (i < ns - 1) k.sconce(s + sp / 2, D - 0.25, back); }
    for (const d of [2.6, 5.4]) { k.niche(S0 + 0.25, d, side); k.sconce(S0 + 0.25, d + 1.4, side); }
    k.sign('БРИЛЛИАНТ', S1 - 4.2, D - 0.26, back, 3.6, 3.45, '#f2d27a');
    // витрины кольцом вокруг солнца; проход от двери свободен
    const c = H.sun;
    for (const [sx, dd] of [[-2.9, -1.9], [2.9, -1.9], [-3.6, 0.6], [3.6, 0.6], [-1.7, 2.7], [1.7, 2.7]]) k.showcase(sx, c + dd);
    // стойка кассира: дуга в дальнем углу у стены s0, кассирша за ней, сейф у стены
    const cs = S0 + 3.8, cd = D - 2.6, rr = 1.9;
    for (let i = 0; i < 7; i++) {
      const a = -Math.PI * 0.08 + i * Math.PI * 0.62 / 6, s = cs + Math.cos(a) * rr, d = cd - Math.sin(a) * rr, m = new THREE.Matrix4().makeRotationY(Math.PI / 2 - a); m.setPosition(s, 0, d);
      b.push(m); b.box(0, FLOOR, 0, 0.6, 1.0, 0.48, C.marble); b.box(0, FLOOR + 1.0, 0, 0.64, 0.07, 0.6, C.gold); b.box(0, FLOOR + 0.02, 0, 0.62, 0.1, 0.5, C.goldD); b.box(0, FLOOR + 0.45, -0.25, 0.4, 0.3, 0.02, C.gold, { g: GL(0.25) }); b.pop();
      if (i % 2 === 0) k.circle(s, d, 0.4, 'counter');
    }
    b.box(cs + 0.5, FLOOR + 1.07, cd - 1.25, 0.42, 0.22, 0.32, 0x2a2a30); b.box(cs + 0.5, FLOOR + 1.29, cd - 1.2, 0.36, 0.2, 0.04, 0x8fe8c0, { g: GL(0.6) }); // касса с экраном
    b.cyl(cs + 1.5, FLOOR + 1.07, cd - 0.45, 0.08, 0.05, 0.36, 8, C.gold); b.cyl(cs + 1.5, FLOOR + 1.43, cd - 0.45, 0.05, 0.16, 0.12, 10, 0xfff0c8, { g: GL(1) }); // лампа на стойке
    b.cyl(cs - 1.0, FLOOR + 1.07, cd - 1.6, 0.09, 0.07, 0.2, 10, C.gold); b.stamp(PROTO.plants[5] || PROTO.plants[0], cs - 1.0, FLOOR + 1.1, cd - 1.6, 0, 0.45); // цветы на стойке
    k.person(cs - 0.5, cd + 0.35, [0.5, -1], randomLook(rng(4242), { cast: 'cashier', legs: 'dress', top: 0x7a1f3a, hairLong: true, glasses: false, bag: null, hat: null }), { role: 'cashier' });
    k.person(S1 - 2.1, 2.2, [-0.6, 1], guardLook(3131), { role: 'guard' }); // охранник у двери (этап 9)
    k.item('safe', S0 + 0.75, D - 1.0, { face: [1, 0] }); // сейф за стойкой
    b.box(S0 + 0.55, FLOOR, D - 1.0, 0.6, 1.05, 0.9, C.steelD); b.box(S0 + 0.87, FLOOR + 0.12, D - 1.0, 0.04, 0.8, 0.7, C.steel); b.cyl(S0 + 0.9, FLOOR + 0.55, D - 1.0, 0.11, 0.11, 0.05, 12, C.gold);
    k.box(S0 + 0.24, D - 1.5, S0 + 0.86, D - 0.5, 'counter');
    k.alarm(S0 + 3.8, D - 0.26, back);
    // диван для гостей и столик у южной стены
    { const ss = S1 - 1.0, sd = D * 0.62; b.box(ss, FLOOR, sd, 0.85, 0.42, 2.6, 0xd85a8a); b.box(ss + 0.35, FLOOR + 0.42, sd, 0.18, 0.5, 2.6, 0xc8487a); for (const e of [-1, 1]) b.box(ss, FLOOR + 0.42, sd + e * 1.25, 0.85, 0.22, 0.14, 0xc8487a); for (let q = 0; q < 3; q++) b.box(ss + 0.05, FLOOR + 0.43, sd - 0.85 + q * 0.85, 0.7, 0.06, 0.78, 0xe57aa0);
      b.cyl(ss - 1.2, FLOOR, sd, 0.42, 0.42, 0.05, 16, C.gold); b.cyl(ss - 1.2, FLOOR + 0.05, sd, 0.05, 0.05, 0.4, 8, C.gold); b.cyl(ss - 1.2, FLOOR + 0.45, sd, 0.46, 0.46, 0.04, 16, 0xe8f6f4); b.stamp(PROTO.plants[5] || PROTO.plants[0], ss - 1.2, FLOOR + 0.49, sd, 1, 0.4);
      k.box(ss - 0.45, sd - 1.35, ss + 0.45, sd + 1.35, 'sofa'); k.circle(ss - 1.2, sd, 0.5, 'table'); }
    // колонны, пальмы у входа, цветы
    for (const [s, d] of [[S0 + 1.3, 1.6], [S1 - 1.3, 1.6], [S1 - 1.3, D - 1.4]]) k.column(s, d);
    k.palm(S0 + 0.9, D - 0.9); k.palm(S1 - 2.6, D - 0.9);
    for (const s of [-3.6, 3.6, -7.0, 7.0]) k.plant(s, 0.75, 5, 1.2);
  },
  // Банк «Бэй Траст»: стойка с окошками и кассирами, хранилище за стеной со стальной дверью
  bank(k) {
    const H = k.H, b = k.b, S0 = H.s0, S1 = H.s1, D = H.D;
    k.floor('bank'); k.walls(STYLE.bank);
    const back = [0, -1], side = [1, 0], vs = S0 + 3.2; // хранилище — полоса у стены s0 за перегородкой
    // перегородка хранилища с круглым проёмом под дверь
    const vd = Math.min(6.2, D * 0.55), half = 1.3;
    for (const [d0, d1] of [[0.25, vd - half], [vd + half, D - 0.25]]) { b.box(vs, FLOOR, (d0 + d1) / 2, 0.36, HALL.wallH, d1 - d0, STYLE.bank.inner); b.box(vs + 0.19, FLOOR, (d0 + d1) / 2, 0.02, 1.1, d1 - d0, STYLE.bank.panel); b.box(vs, FLOOR + HALL.wallH, (d0 + d1) / 2, 0.42, 0.1, d1 - d0, C.cap); k.seg(vs, d0, vs, d1, 0.2, 'wall'); }
    b.box(vs, FLOOR + 2.7, vd, 0.36, HALL.wallH - 2.7, half * 2, STYLE.bank.inner); b.box(vs, FLOOR + HALL.wallH, vd, 0.42, 0.1, half * 2, C.cap);
    b.box(vs + 0.2, FLOOR, vd, 0.12, 2.75, half * 2 + 0.3, C.steelD, { f: 1 }); // стальная рама
    k.vault = { s: vs + 0.3, d: vd, hinge: vd + half - 0.05 }; // петли двери — со стороны задней стены
    const v = k.item('vault', vs + 0.95, vd, { face: [-1, 0], r: 1.3 }); k.vaultCol = ['seg', ...k.W(vs, vd - half), ...k.W(vs, vd + half), 0.25, 'wall'];
    // внутри хранилища: стеллажи с деньгами и слитками
    for (let i = 0; i < 3; i++) {
      const d = 1.6 + i * (D - 3.0) / 2;
      b.box(S0 + 0.55, FLOOR, d, 0.7, 2.2, 1.6, C.steelD); for (const y of [0.5, 1.1, 1.7]) { b.box(S0 + 0.6, FLOOR + y, d, 0.62, 0.04, 1.5, C.steel); for (let j = 0; j < 4; j++) b.box(S0 + 0.62, FLOOR + y + 0.04, d - 0.55 + j * 0.37, 0.34, 0.16, 0.3, (i + j) % 3 ? 0x5fae6a : 0xf2c94e); }
      k.box(S0 + 0.2, d - 0.85, S0 + 0.92, d + 0.85, 'shelf');
      k.item('cash', S0 + 1.35, d, { locked: v });
    }
    // стойка с окошками: вдоль задней стены, за ней двое кассиров; правый конец открыт — пройти за стойку
    const td = D - 2.3, t0 = vs + 0.5, t1 = S1 - 2.6;
    b.box((t0 + t1) / 2, FLOOR, td, t1 - t0, 1.1, 0.6, C.wood); b.box((t0 + t1) / 2, FLOOR + 1.1, td, t1 - t0 + 0.08, 0.06, 0.7, 0x3a2418); b.box((t0 + t1) / 2, FLOOR + 0.04, td - 0.31, t1 - t0, 0.08, 0.02, C.gold);
    k.box(t0, td - 0.32, t1, td + 0.32, 'counter');
    const wins = 3, step = (t1 - t0) / wins;
    for (let i = 0; i <= wins; i++) b.box(t0 + i * step, FLOOR + 1.16, td - 0.2, 0.06, 1.2, 0.06, C.gold);
    b.box((t0 + t1) / 2, FLOOR + 2.36, td - 0.2, t1 - t0, 0.08, 0.08, C.gold);
    for (let i = 0; i < wins; i++) {
      const s = t0 + (i + 0.5) * step; k.glass.box(s, FLOOR + 1.45, td - 0.2, step - 0.1, 0.9, 0.02, 0xcfeff5); b.box(s, FLOOR + 1.16, td - 0.2, step - 0.1, 0.06, 0.06, C.gold);
      k.item('drawer', s, td + 0.55, {});
      if (i < 2) k.person(s, td + 0.75, [0, -1], randomLook(rng(900 + i), { cast: 'teller', legs: 'pants', top: i ? 0x2a3a5a : 0x3a2a4a, bottom: 0x26304a, glasses: i === 0, bag: null, hat: null }), { role: 'teller' }); // кассир банка — своя модель (этап 9)
    }
    k.sign('БЭЙ ТРАСТ', (t0 + t1) / 2, D - 0.26, back, 3.4, 3.2, '#f2d27a');
    k.person(S1 - 2.0, 2.2, [-0.7, 1], guardLook(3232), { role: 'guard' }); k.person(vs + 1.4, 2.4, [0.7, 1], guardLook(3233), { role: 'guard' }); // двое охранников у входа (этап 9)
    for (let i = 0; i < 3; i++) k.sconce(t0 + (i + 0.5) * (t1 - t0) / 3, D - 0.25, back);
    k.alarm(t1 + 1.0, D - 0.26, back);
    // зал: стол для бланков, ленты очереди, скамья, пальмы
    b.box((vs + S1) / 2 + 0.5, FLOOR, D * 0.36, 2.2, 0.95, 0.8, C.woodL); b.box((vs + S1) / 2 + 0.5, FLOOR + 0.95, D * 0.36, 2.3, 0.05, 0.9, 0x3a2418); k.box((vs + S1) / 2 - 0.65, D * 0.36 - 0.45, (vs + S1) / 2 + 1.65, D * 0.36 + 0.45, 'counter');
    for (let i = 0; i < 4; i++) { const s = S1 - 4.5 + i * 1.1, d = td - 1.6; b.cyl(s, FLOOR, d, 0.16, 0.14, 0.05, 8, C.gold); b.cyl(s, FLOOR + 0.05, d, 0.035, 0.035, 0.95, 6, C.gold); b.ball(s, FLOOR + 1.02, d, 0.07, 0.07, 0.07, C.gold); if (i < 3) { const pts = []; for (let q = 0; q <= 5; q++) pts.push([s + 1.1 * q / 5, FLOOR + 0.92 - Math.sin(Math.PI * q / 5) * 0.2, d]); b.tube(pts, 0.03, 5, 0x1f4a6a); } k.circle(s, d, 0.15, 'post'); }
    b.box(S1 - 0.7, FLOOR, D * 0.45, 0.6, 0.45, 2.4, C.wood); b.box(S1 - 0.95, FLOOR + 0.45, D * 0.45, 0.12, 0.5, 2.4, C.wood); k.box(S1 - 1.0, D * 0.45 - 1.2, S1 - 0.4, D * 0.45 + 1.2, 'bench');
    k.palm(vs + 0.8, 0.9); k.palm(S1 - 0.9, 0.9);
    k.column(vs + 1.0, D - 0.9, 0.26); void side;
  },
  // Казино «Фортуна»: ковёр, автоматы вдоль стены, рулетка и стол для карт, касса за золотой решёткой
  casino(k) {
    const H = k.H, b = k.b, S0 = H.s0, S1 = H.s1, D = H.D;
    k.floor('casino'); k.walls(STYLE.casino);
    const back = [0, -1], side = [1, 0];
    // автоматы вдоль стены s0, лицом в зал
    const nSlots = Math.max(4, Math.floor((D - 4.4) / 1.2));
    for (let i = 0; i < nSlots; i++) { const d = 1.6 + i * 1.2; k.slots.push({ s: S0 + 0.75, d, ry: Math.PI / 2 }); k.box(S0 + 0.3, d - 0.45, S0 + 1.2, d + 0.45, 'slot'); }
    // касса: стойка с золотой решёткой у задней стены, кассирша за ней, сейф у стены
    const cd = D - 2.4, c0 = S0 + 2.6, c1 = S1 - 4.2;
    b.box((c0 + c1) / 2, FLOOR, cd, c1 - c0, 1.05, 0.6, 0x3a0c1c); b.box((c0 + c1) / 2, FLOOR + 1.05, cd, c1 - c0 + 0.1, 0.06, 0.7, C.gold);
    k.box(c0, cd - 0.32, c1, cd + 0.32, 'counter');
    for (let s = c0; s <= c1 + 0.01; s += 0.16) { const win = [0.3, 0.7].some(f => Math.abs(s - (c0 + (c1 - c0) * f)) < 0.42); if (!win) b.cyl(s, FLOOR + 1.11, cd - 0.2, 0.018, 0.018, 1.3, 5, C.gold); }
    b.box((c0 + c1) / 2, FLOOR + 2.4, cd - 0.2, c1 - c0 + 0.1, 0.1, 0.1, C.gold);
    for (const f of [0.3, 0.7]) { const s = c0 + (c1 - c0) * f; b.box(s, FLOOR + 1.11, cd - 0.25, 0.8, 0.04, 0.3, C.goldD); k.item('drawer', s, cd + 0.6, {}); }
    k.person((c0 + c1) / 2, cd + 0.8, [0, -1], randomLook(rng(5151), { cast: 'cashier', legs: 'dress', top: 0x7a1f3a, hairLong: true, bag: null, hat: null }), { role: 'cashier' });
    k.person(S1 - 2.0, 2.2, [-0.7, 1], guardLook(3333), { role: 'guard' }); // охранник у двери (этап 9)
    k.item('safe', c1 + 1.2, D - 0.75, { face: [0, -1] }); b.box(c1 + 1.2, FLOOR, D - 0.55, 0.95, 1.2, 0.6, C.steelD); b.box(c1 + 1.2, FLOOR + 0.12, D - 0.86, 0.78, 0.95, 0.04, C.steel); b.cyl(c1 + 1.2, FLOOR + 0.6, D - 0.9, 0.12, 0.12, 0.05, 12, C.gold);
    k.box(c1 + 0.7, D - 0.85, c1 + 1.7, D - 0.25, 'counter');
    k.sign('ФОРТУНА', (c0 + c1) / 2, D - 0.26, back, 3.4, 3.3, '#ff5fae');
    // рулетка и стол для карт
    const rs = (S0 + S1) / 2 + 0.8, rd = D * 0.4;
    b.box(rs, FLOOR, rd, 2.6, 0.82, 1.3, C.wood); b.box(rs, FLOOR + 0.82, rd, 2.7, 0.06, 1.4, C.felt); b.cyl(rs - 0.75, FLOOR + 0.88, rd, 0.45, 0.45, 0.1, 24, C.woodL); b.cyl(rs - 0.75, FLOOR + 0.98, rd, 0.36, 0.3, 0.06, 24, 0x2a1418); b.cyl(rs - 0.75, FLOOR + 1.04, rd, 0.05, 0.03, 0.12, 8, C.gold);
    for (let j = 0; j < 6; j++) b.box(rs + 0.2 + (j % 3) * 0.3, FLOOR + 0.88, rd - 0.2 + Math.floor(j / 3) * 0.4, 0.2, 0.02, 0.32, j % 2 ? 0xd8283a : 0x1a1418);
    k.box(rs - 1.35, rd - 0.7, rs + 1.35, rd + 0.7, 'table'); k.item('chips', rs + 0.6, rd + 1.15, {});
    const bs = S1 - 2.2, bd = D * 0.62;
    b.cyl(bs, FLOOR, bd, 1.1, 1.1, 0.82, 20, C.wood, { a0: Math.PI, a1: Math.PI * 2 }); b.cyl(bs, FLOOR + 0.82, bd, 1.2, 1.2, 0.06, 20, C.felt, { a0: Math.PI, a1: Math.PI * 2 });
    k.circle(bs, bd - 0.45, 0.9, 'table'); k.item('chips', bs, bd + 0.75, {});
    k.person(rs - 0.2, rd - 1.1, [0, 1], randomLook(rng(61), { legs: 'pants', top: 0xfff6ea, bottom: 0x1a1418, glasses: false, bag: null, hat: null }), { role: 'croupier' });
    for (const [s, d, sd] of [[rs + 1.6, rd + 0.2, 1], [rs - 0.3, rd + 1.15, 2], [bs - 0.6, bd - 1.5, 3]]) k.person(s, d, [rs - s, rd - d], randomLook(rng(700 + sd), { bag: null }), { role: 'guest' });
    for (let i = 0; i < 3; i++) k.sconce(S0 + 0.25, 2.2 + i * (D - 4) / 2, side, 0xff9ad0);
    for (let i = 0; i < 2; i++) k.sconce(c0 + (i + 0.5) * (c1 - c0) / 2, D - 0.25, back, 0xffd08a);
    k.alarm(c1 + 1.2, D - 0.26, back);
    k.palm(S1 - 0.9, 0.9); k.palm(S1 - 0.9, D - 0.9); k.column(S0 + 2.2, 0.9, 0.24);
  },
};

// ---------- залы в игре ----------
export class Halls {
  constructor(game) {
    this.g = game; this.list = []; this.cur = null; this.t = 0; this.alarmOn = false;
    for (const id of HALL_IDS) { const H = hallFrame(placeById(id)); if (H) this.list.push(H); }
    this.byId = Object.fromEntries(this.list.map(H => [H.id, H]));
    this.mat = makeMain({ noCut: true }); this.depth = makeDepth(true);
    this.glassMat = new THREE.MeshBasicMaterial({ color: 0xd8f6ff, transparent: true, opacity: 0.22, depthWrite: false });
    this.poolMat = new THREE.MeshBasicMaterial({ map: poolTex(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, vertexColors: true, opacity: 0 });
    this.redMat = new THREE.MeshBasicMaterial({ color: 0xff2030, toneMapped: false });
    this.redPool = new THREE.MeshBasicMaterial({ map: poolTex(), color: 0xff2030, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, opacity: 0 });
    this.stats = { opened: 0 };
  }
  of(p) { return p ? this.byId[p.id] || null : null; }
  inside(x, z, H = this.cur, pad = 0) { if (!H) return false; const r = H.rect; return x > r.x0 - pad && x < r.x1 + pad && z > r.z0 - pad && z < r.z1 + pad; }
  // ---------- сборка (один раз на зал, при первом входе) ----------
  build(H) {
    const k = new Kit(H, this.mat); LAYOUT[H.id](k);
    const grp = new THREE.Group(); grp.name = 'hall:' + H.id; grp.visible = false; grp.matrixAutoUpdate = false;
    const add = (geo, mat, o = {}) => { const m = new THREE.Mesh(geo, mat); m.castShadow = o.cast !== false; m.receiveShadow = o.recv !== false; m.customDepthMaterial = this.depth; m.matrixAutoUpdate = false; if (o.order) m.renderOrder = o.order; grp.add(m); return m; };
    add(k.b.build(), this.mat);
    const fm = makeTex(k.floorTex, { noCut: true }); fm.side = THREE.FrontSide; add(k.tb.build(), fm, { cast: false });
    if (k.glass.pos.length) add(k.glass.build(), this.glassMat, { cast: false, recv: false, order: 4 });
    // вывески
    for (const sg of k.signs) {
      const tex = signTex(sg.text, sg.col), m = new THREE.Mesh(new THREE.PlaneGeometry(sg.w, sg.w / 4), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, color: 0xbbbbbb }));
      const w = H.W(sg.s + sg.face[0] * 0.04, sg.d + sg.face[1] * 0.04), f = H.W(sg.s + sg.face[0], sg.d + sg.face[1]);
      m.position.set(w[0], FLOOR + sg.y, w[1]); m.lookAt(f[0], FLOOR + sg.y, f[1]); m.updateMatrix(); m.matrixAutoUpdate = false; grp.add(m); (H.signMats = H.signMats || []).push(m.material);
    }
    // круги света на полу (вечером)
    { const pos = [], uv = [], col = [], c3 = new THREE.Color();
      for (const p of k.pools) { const w = H.W(p.s, p.d), h = p.size / 2; c3.setHex(p.col); const q = [[-h, -h, 0, 0], [h, -h, 1, 0], [h, h, 1, 1], [-h, -h, 0, 0], [h, h, 1, 1], [-h, h, 0, 1]]; for (const [a, b, u, v] of q) { pos.push(w[0] + a, FLOOR + 0.012, w[1] + b); uv.push(u, v); col.push(c3.r, c3.g, c3.b); } }
      if (pos.length) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); const m = add(g, this.poolMat, { cast: false, recv: false, order: 3 }); m.frustumCulled = false; } }
    // лампа тревоги и её красный свет
    if (k.lamp) {
      const L = k.lamp, bulb = new THREE.Mesh(new THREE.SphereGeometry(0.17, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), this.redMat.clone()); bulb.position.set(L.x, L.y, L.z); bulb.updateMatrix(); bulb.matrixAutoUpdate = false; grp.add(bulb);
      const rp = new THREE.Mesh(new THREE.PlaneGeometry(9, 9).rotateX(-Math.PI / 2), this.redPool.clone()); rp.position.set(L.x, FLOOR + 0.02, L.z); rp.renderOrder = 3; grp.add(rp);
      H.bulb = bulb; H.redPool = rp;
    }
    // витрины: тумбы-модели (пока полные), пустые тумбы (после налёта), стеклянные колпаки
    H.cases = k.cases; H.slots = k.slots; H.models = {};
    if (k.cases.length) {
      const eb = new Batch(); eb.box(0, FLOOR, 0, 0.56, 0.9, 0.56, C.marble); eb.box(0, FLOOR + 0.9, 0, 0.64, 0.06, 0.64, C.gold); eb.box(0, FLOOR + 0.96, 0, 0.56, 0.05, 0.56, C.velvet); eb.box(0, FLOOR, 0, 0.62, 0.08, 0.62, C.goldD);
      for (const sg of [-1, 1]) eb.box(sg * 0.12, FLOOR + 1.01, 0, 0.1, 0.24, 0.1, C.velvet); // пустые бюсты
      for (const [x, z, a] of [[-0.2, 0.18, 0.6], [0.16, -0.2, -0.4], [0.22, 0.15, 1.2], [-0.05, -0.24, 2.0]]) { eb.push(new THREE.Matrix4().makeRotationY(a).setPosition(x, FLOOR + 1.02, z)); eb.box(0, 0, 0, 0.12, 0.012, 0.05, 0xc8f0ff, { g: GL(0.15) }); eb.pop(); } // осколки стекла
      const em = new THREE.InstancedMesh(eb.build(), this.mat, k.cases.length); em.castShadow = true; em.receiveShadow = true; em.customDepthMaterial = this.depth; em.frustumCulled = false; grp.add(em);
      const gm = new THREE.InstancedMesh(new THREE.BoxGeometry(0.62, 0.5, 0.62).translate(0, 0.25, 0), this.glassMat, k.cases.length); gm.renderOrder = 4; gm.frustumCulled = false; grp.add(gm);
      // колпак: тонкие золотые рёбра (в мерке модели; тумба растянута вширь — CASE.sc)
      const fr = new Batch(); for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) fr.box(x * 0.3, 0, z * 0.3, 0.025, 0.5, 0.025, C.gold);
      for (const [x, z, w, dd] of [[0, -0.3, 0.62, 0.025], [0, 0.3, 0.62, 0.025], [-0.3, 0, 0.025, 0.62], [0.3, 0, 0.025, 0.62]]) fr.box(x, 0.48, z, w, 0.025, dd, C.gold);
      const fm2 = new THREE.InstancedMesh(fr.build(), this.mat, k.cases.length); fm2.castShadow = true; fm2.customDepthMaterial = this.depth; fm2.frustumCulled = false; grp.add(fm2);
      H.empty = em; H.glassI = gm; H.frames = fm2;
      // блёстки над полными витринами
      H.glints = k.cases.map((c) => { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: starTex(), color: 0xfff4d0, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false })); const w = H.W(c.s, c.d); sp.position.set(w[0], FLOOR + 1.3, w[1]); sp.scale.setScalar(0.42); sp.renderOrder = 5; grp.add(sp); return sp; });
    }
    // вечером в зале тепло: мягкий свет на весь пол
    { const D = H.Dw || H.D, c0 = H.W((H.s0 + H.s1) / 2, D / 2), sz = Math.max(H.s1 - H.s0, D) * 1.25, m = new THREE.Mesh(new THREE.PlaneGeometry(sz, sz).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: poolTex(), color: 0xffcf96, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, opacity: 0 })); m.position.set(c0[0], FLOOR + 0.01, c0[1]); m.renderOrder = 3; grp.add(m); H.fill = m; }
    // хранилище банка: дверь-модель на петле
    if (k.vault) { const piv = new THREE.Group(), w = H.W(k.vault.s, k.vault.hinge); piv.position.set(w[0], 0, w[1]); grp.add(piv); H.vaultPiv = piv; H.vault = k.vault; }
    H.group = grp; H.loot0 = k.loot; H.staff0 = k.staff; H.cols0 = k.cols; H.vaultCol0 = k.vaultCol || null; H.far = k.far;
    this.g.engine.scene.add(grp);
    this.models(H);
    return grp;
  }
  // модели Tripo: ставятся, как только пришли (до этого на их местах — пустые тумбы и голые места)
  models(H) {
    if (!H.group) return;
    const sc = model('pp-showcase'), sl = model('pp-slot'), vt = model('pp-vault');
    if (sc && H.cases.length && !H.models.case) { const m = new THREE.InstancedMesh(sc.geo, propMat(sc.tex, {}, 0, true), H.cases.length); m.castShadow = true; m.receiveShadow = true; m.customDepthMaterial = this.depth; m.frustumCulled = false; H.group.add(m); H.models.case = m; }
    if (sl && H.slots.length && !H.models.slot) {
      const m = new THREE.InstancedMesh(sl.geo, propMat(sl.tex, {}, 0, true), H.slots.length); m.castShadow = true; m.receiveShadow = true; m.customDepthMaterial = this.depth; m.frustumCulled = false;
      const M4 = new THREE.Matrix4(), q = new THREE.Quaternion();
      H.slots.forEach((o, i) => { const w = H.W(o.s, o.d), yaw = Math.atan2(-H.t.z, H.t.x); q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw); M4.compose(new THREE.Vector3(w[0], MODEL_Y, w[1]), q, new THREE.Vector3(1, 1, 1)); m.setMatrixAt(i, M4); });
      H.group.add(m); H.models.slot = m;
    }
    if (vt && H.vaultPiv && !H.models.vault) {
      const m = new THREE.Mesh(vt.geo, propMat(vt.tex, {}, 0, true)); m.castShadow = true; m.receiveShadow = true; m.customDepthMaterial = this.depth;
      // дверь стоит на ребре лицом в зал (+s), петля — у края ближе к задней стене: модель повёрнута лицом по t, сдвинута на радиус от петли к фасаду
      const half = 1.25; m.rotation.y = Math.atan2(-H.t.z, H.t.x); m.position.set(H.n.x * half, MODEL_Y - 0.05, H.n.z * half); m.updateMatrix(); // лицо модели — по +x, петли — по +z
      H.vaultPiv.add(m); H.models.vault = m;
    }
    this.syncCases(H);
  }
  // что видно у витрин: полная тумба или пустая, цел ли колпак
  syncCases(H) {
    if (!H.cases || !H.cases.length || !H.loot) return;
    const M4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
    const SC = new THREE.Vector3(CASE.sc, 1, CASE.sc);
    H.cases.forEach((c, i) => {
      const it = H.loot.find(o => o.kind === 'case' && o.glassI === i), w = H.W(c.s, c.d); q.setFromAxisAngle(up, Math.atan2(H.t.x, H.t.z) + 0.25 * (i % 3 - 1));
      const full = !it || it.st !== 'empty', glass = !it || it.st === 'full';
      M4.compose(new THREE.Vector3(w[0], MODEL_Y, w[1]), q, SC);
      if (H.models.case) H.models.case.setMatrixAt(i, full ? M4 : ZERO);
      M4.compose(new THREE.Vector3(w[0], 0, w[1]), q, SC);
      H.empty.setMatrixAt(i, full && H.models.case ? ZERO : M4);
      M4.compose(new THREE.Vector3(w[0], FLOOR + CASE.glassY, w[1]), q, SC);
      H.glassI.setMatrixAt(i, glass ? M4 : ZERO); H.frames.setMatrixAt(i, glass ? M4 : ZERO);
      if (H.glints) H.glints[i].visible = full;
    });
    for (const m of [H.models.case, H.empty, H.glassI, H.frames]) if (m) m.instanceMatrix.needsUpdate = true;
  }
  // ---------- открыть и закрыть ----------
  open(H, total) {
    if (this.cur && this.cur !== H) this.close();
    if (!H.group) this.build(H);
    const g = this.g;
    this.cur = H; H.open = true; H.group.visible = true; this.stats.opened++;
    U.uCutB.value.set(H.cut.x0, H.cut.z0, H.cut.x1, H.cut.z1); U.uCutY.value = CUT_Y;
    // дом без тени и препятствий; на их месте — стены и мебель зала
    for (const S of g.world.sites || []) if (S.mesh && S.x > H.cut.x0 && S.x < H.cut.x1 && S.z > H.cut.z0 && S.z < H.cut.z1) { S.mesh.castShadow = false; (H.sitesOff = H.sitesOff || []).push(S.mesh); }
    H.hidden = [];
    for (const L of [colliders.rects, colliders.circles, colliders.segs]) for (const o of [...L]) {
      if (!HIDE[o.tag]) continue;
      const cx = o.t === 0 ? (o.x0 + o.x1) / 2 : o.t === 1 ? o.x : (o.x0 + o.x1) / 2, cz = o.t === 0 ? (o.z0 + o.z1) / 2 : o.t === 1 ? o.z : (o.z0 + o.z1) / 2;
      if (cx > H.cut.x0 && cx < H.cut.x1 && cz > H.cut.z0 && cz < H.cut.z1) { removeCollider(o); H.hidden.push(o); }
    }
    H.cols = H.cols0.map(c => c[0] === 'seg' ? addSeg(c[1], c[2], c[3], c[4], c[5], c[6]) : c[0] === 'circle' ? addCircle(c[1], c[2], c[3], c[4]) : addRect(c[1], c[2], c[3], c[4], c[5]));
    if (H.vaultCol0) H.vaultCol = addSeg(...H.vaultCol0.slice(1));
    // добыча: сумма на зал делится по долям
    const L = H.loot0.map(o => ({ ...o, st: 'full', t: 0 }));
    const wsum = L.reduce((a, o) => a + LOOT[o.kind].w, 0) || 1;
    for (const o of L) { o.val = Math.round(total * LOOT[o.kind].w / wsum / 10) * 10; if (o.locked) o.locked = L[H.loot0.indexOf(o.locked)]; }
    H.loot = L; H.total = L.reduce((a, o) => a + o.val, 0);
    if (H.vaultPiv) { H.vaultPiv.rotation.y = 0; H.vaultPiv.updateMatrixWorld(true); H.vaultOpen = 0; }
    this.syncCases(H);
    // люди зала
    H.people = [];
    for (const s of H.staff0) { const p = g.people.add({ x: s.x, z: s.z, a: s.a, y: FLOOR, look: s.look, seed: 77 + H.people.length }); if (p) { p.static = true; p.role = s.role; p.home = { x: s.x, z: s.z, a: s.a }; p.dirty = true; H.people.push(p); } }
    H.guards = []; H.guardSaid = false;
    if (g.foes) for (const p of H.people) if (p.role === 'guard') { const a = g.foes.add(p, { kind: 'guard', team: 'hall:' + H.id, hp: GUARD.hp, gun: 'pistol', stay: true, range: GUARD.range, onDown: (q, cause) => g.guardDown(q, cause) }); a.floorY = true; p.acts = ['fold', 'look', 'relax']; H.guards.push(a); }
    this.alarmOn = false; this.busy = null;
    return H;
  }
  close() {
    const H = this.cur; if (!H) return;
    const g = this.g;
    H.group.visible = false; H.open = false; this.cur = null; this.busy = null; this.alarmOn = false;
    U.uCutB.value.set(0, 0, 0, 0);
    for (const m of H.sitesOff || []) m.castShadow = true; H.sitesOff = [];
    for (const o of H.cols || []) removeCollider(o); H.cols = [];
    if (H.vaultCol) { removeCollider(H.vaultCol); H.vaultCol = null; }
    for (const o of H.hidden || []) restoreCollider(o); H.hidden = [];
    for (const a of H.guards || []) g.foes.remove(a); H.guards = [];
    for (const p of H.people || []) g.people.remove(p); H.people = [];
  }
  // ---------- налёт внутри ----------
  // ближайшая добыча, до которой можно дотянуться
  near(x, z) {
    const H = this.cur; if (!H || !H.loot) return null; let best = null, bd = 1e9;
    for (const o of H.loot) { if (o.st === 'empty' || (o.locked && o.locked.st !== 'empty')) continue; const d = Math.hypot(o.x - x, o.z - z) - (o.r || 0) * 0.5; if (d < HALL.reach && d < bd) { bd = d; best = o; } }
    return best;
  }
  say(o) {
    if (!o) return '';
    if (o.kind === 'case') return o.st === 'full' ? 'разбить витрину' : 'взять украшения';
    if ((o.kind === 'safe' || o.kind === 'vault') && o.st === 'full') return (o.t > 0 ? 'ломать дальше: ' : '') + LOOT[o.kind].say;
    return o.kind === 'safe' ? 'забрать деньги из сейфа' : LOOT[o.kind].say;
  }
  // разбить стекло (удар, выстрел или «дело» у витрины)
  smash(o, dx = 0, dz = 0) {
    const g = this.g, H = this.cur; if (!o || o.kind !== 'case' || o.st !== 'full') return false;
    o.st = 'open'; g.fx.glass(o.x, FLOOR + 1.3, o.z, dx || -H.n.x, dz || -H.n.z, 14); g.say('glass', o.x, o.z, 1);
    if (g.hitStop) g.hitStop(0.05); this.syncCases(H); this.alarm('glass');
    return true;
  }
  // «дело» у добычи: витрина — разбить и сразу взять; сейф — ломать; касса — взять
  use(hero) {
    const o = this.near(hero.x, hero.z); if (!o) return false;
    if (o.kind === 'case' && o.st === 'full') this.smash(o, o.x - hero.x, o.z - hero.z);
    if (LOOT[o.kind].drill && o.st === 'full') { this.busy = { o, drill: true }; this.g.sound.play('click'); return true; }
    this.busy = { o, t: 0 }; this.g.sound.play('bag', 1); return true;
  }
  // попадание пули в витрину: t — где на луче (как у lowHit)
  ray(ox, oz, dx, dz, best) {
    const H = this.cur; if (!H || !H.loot) return null; let hit = null;
    for (const o of H.loot) { if (o.kind !== 'case' || o.st !== 'full') continue; const fx = o.x - ox, fz = o.z - oz, t = fx * dx + fz * dz; if (t < 0 || t > best) continue; const l = Math.abs(fx * dz - fz * dx); if (l < 0.38) { best = t; hit = { t, o }; } }
    return hit;
  }
  // удар рукой или битой рядом с витриной
  hit(x, z, r) { const H = this.cur; if (!H || !H.loot) return false; for (const o of H.loot) if (o.kind === 'case' && o.st === 'full' && Math.hypot(o.x - x, o.z - z) < r + 0.42) return this.smash(o, o.x - x, o.z - z); return false; }
  // сигнализация: включается с налётом (places.js) и от разбитого стекла
  alarm() { this.alarmOn = true; }
  // путь полицейского к герою через дверь: снаружи — к двери, в проёме — внутрь
  route(p, hero) {
    const H = this.cur; if (!H) return null;
    const hin = this.inside(hero.x, hero.z, H, -0.2), pin = this.inside(p.x, p.z, H, -0.2); if (hin === pin) return null;
    const [ps] = H.loc(p.x, p.z), out = H.W(0, -1.6), inn = H.W(0, 1.8), dn = H.loc(p.x, p.z)[1];
    if (!pin) { if (Math.abs(ps) > 0.6 || dn < -2.2) return out; return inn; }
    if (Math.abs(ps) > 0.6 || dn > 1.0) return H.W(0, 0.6); return out;
  }
  update(dt, hero, night, robbing) {
    const H = this.cur; if (!H) return;
    this.t += dt; const g = this.g;
    if (!H.models.case && H.cases.length || !H.models.slot && H.slots.length || !H.models.vault && H.vaultPiv) this.models(H);
    // огни: вечером горят бра и круги света
    this.poolMat.opacity = 0.18 + 0.5 * night;
    if (H.fill) H.fill.material.opacity = 0.32 * night;
    if (H.glints) H.glints.forEach((sp, i) => { const f = Math.max(0, Math.sin(this.t * 2.3 + i * 1.7)); sp.material.opacity = 0.25 + 0.75 * f * f; sp.scale.setScalar(0.25 + 0.3 * f); });
    for (const m of H.signMats || []) m.color.setScalar(0.75 + 0.35 * night);
    // тревога: лампа мигает, красный свет бегает
    if (H.bulb) { const on = this.alarmOn && robbing, f = on ? (Math.sin(this.t * 14) > 0 ? 1 : 0.25) : 0.12; H.bulb.material.color.setRGB(f, 0.05 + 0.1 * f, 0.08); H.redPool.material.opacity = on ? 0.55 * f : 0; }
    // дверь хранилища: открывается после взлома
    if (H.vaultPiv) { const v = H.loot.find(o => o.kind === 'vault'), want = v && v.st === 'empty' ? 1 : 0; if (H.vaultOpen !== want) { H.vaultOpen = Math.min(want, (H.vaultOpen || 0) + dt * 0.8); H.vaultPiv.rotation.y = -1.75 * (1 - Math.pow(1 - H.vaultOpen, 2)); H.vaultPiv.updateMatrixWorld(true); if (H.vaultOpen >= 1 && H.vaultCol) { removeCollider(H.vaultCol); H.vaultCol = null; } } }
    // работа у добычи: взлом или «в сумку»
    const B = this.busy;
    if (B) {
      const o = B.o, d = Math.hypot(o.x - hero.x, o.z - hero.z) - (o.r || 0) * 0.5;
      if (d > HALL.reach + 0.35 || hero.down || !hero.foot) { this.busy = null; }
      else if (B.drill) {
        o.t += dt; if (Math.floor(o.t * 3) !== Math.floor((o.t - dt) * 3)) g.sound.play('click', 0.7);
        hero.aimHold = 0.3; hero.aimX = o.x - hero.x; hero.aimZ = o.z - hero.z;
        if (o.t >= LOOT[o.kind].drill) { this.busy = null; if (o.kind === 'vault') { o.st = 'empty'; g.sound.play('thud', 1); g.ui.toast('Хранилище открыто!', 2.2, 'good'); } else { o.st = 'open'; g.sound.play('thud', 0.8); this.busy = { o, t: 0 }; } }
      } else {
        B.t += dt; hero.aimHold = 0.3; hero.aimX = o.x - hero.x; hero.aimZ = o.z - hero.z;
        if (B.t >= HALL.grab) { this.busy = null; o.st = 'empty'; this.syncCases(H); if (this.onLoot) this.onLoot(o); }
      }
    }
    // люди: кассирша поднимает руки, гости приседают
    if (robbing) for (const p of H.people) { if (p.role === 'guard') continue; const want = p.role === 'guest' ? 'cower' : 'hands'; if (p.act !== want) { p.act = want; p.actT = 0; p.static = false; } }
    // охрана: тревога — к оружию; герой со стволом в зале — тоже
    for (const a of H.guards || []) { if (a.st === 'down') continue; a.watch = this.inside(hero.x, hero.z, H, 1); if (!a.hostile && ((this.alarmOn && robbing) || (hero.armed && hero.aimHold > 0 && a.watch))) { a.hostile = true; if (g.ui && !H.guardSaid) { H.guardSaid = true; g.ui.toast('Охрана открыла огонь!', 2.2, 'bad'); } } }
  }
  // сколько осталось взять и взято ли всё
  left(H = this.cur) { return H && H.loot ? H.loot.filter(o => o.st !== 'empty' && o.kind !== 'vault').length : 0; }
  // прогресс работы у добычи (для полоски): [текст, доля] или null
  work() { const B = this.busy; if (!B) return null; const o = B.o; if (B.drill) return [`Взлом: ${o.kind === 'vault' ? 'хранилище' : 'сейф'}`, o.t / LOOT[o.kind].drill]; return ['В сумку…', B.t / HALL.grab]; }
}
