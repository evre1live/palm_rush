// Комнаты за стеклом (этап 23, «Оушен-драйв»): окно — одна плоскость, а за ней считается комната — задняя стена, бока, пол, потолок,
// предметы посередине и у самого стекла. Идёшь мимо — видно зал под другим углом, как настоящий (ложная глубина, «interior mapping»).
// Рисунки стен и предметов — на холсте при запуске, скачивать нечего. На стекле — отражение неба и улицы и блик солнца.
import * as THREE from 'three';
import { U, canvasTex, seePatch, TEX } from './gfx.js';
import { TEXQ } from './models.js';

// виды комнат: 0 холл отеля, 1 бар-кафе, 2 сёрф-лавка, 3 салон (украшения, платья), 4 закусочная; 5–7 — комнаты этажей
export const ROOM = { lobby: 0, cafe: 1, surf: 2, salon: 3, diner: 4, roomA: 5, roomB: 6, flat: 7 };

// сборщик стёкол: у каждой вершины — место на стекле (м от левого нижнего угла комнаты), размеры комнаты, вид, число-затравка, свет
export class RoomBatch {
  constructor() { this.pos = []; this.nor = []; this.a = []; this.b = []; this.m = null; this._st = []; }
  get tris() { return this.pos.length / 9; }
  push(m) { this._st.push(this.m); this.m = this.m ? this.m.clone().multiply(m) : m.clone(); return this; }
  pop() { this.m = this._st.pop(); return this; }
  // стекло u0…u1 × v0…v1 на глубине n; o: type, w, h, d — размеры комнаты (по умолчанию — чуть больше стекла), x, y — где в ней
  // левый нижний угол стекла, seed 0…1, lit — горит ли вечером (0…1), kind: 0 — витрина, 1 — окно с занавеской, 2 — матовое
  pane(u0, v0, u1, v1, n, o = {}) {
    const w = u1 - u0, h = v1 - v0, W = o.w || w + 0.5, H = o.h || h + 0.6, D = o.d || 3, x = o.x !== undefined ? o.x : (W - w) / 2, y = o.y !== undefined ? o.y : 0.25;
    this.poly([[u0, v0], [u1, v0], [u1, v1], [u0, v1]], n, { ...o, w: W, h: H, d: D, x, y, u0, v0 });
  }
  // выпуклое стекло по точкам (арка, круг): всё от угла (o.u0, o.v0)
  poly(P, n, o) {
    const M = this.m, e = M ? M.elements : null, N = e ? [e[8], e[9], e[10]] : [0, 0, 1], l = Math.hypot(N[0], N[1], N[2]) || 1, seed = o.seed === undefined ? 0.5 : o.seed, t = (o.type || 0) + 0.001;
    const put = (p) => {
      let x = p[0], y = p[1], z = n; if (e) { const X = e[0] * x + e[4] * y + e[8] * z + e[12], Y = e[1] * x + e[5] * y + e[9] * z + e[13], Z = e[2] * x + e[6] * y + e[10] * z + e[14]; x = X; y = Y; z = Z; }
      this.pos.push(x, y, z); this.nor.push(N[0] / l, N[1] / l, N[2] / l); this.a.push(p[0] - o.u0 + o.x, p[1] - o.v0 + o.y, o.w, o.h); this.b.push(o.d, t + (o.kind || 0) * 16, seed, o.lit === undefined ? 1 : o.lit);
    };
    for (let i = 1; i < P.length - 1; i++) { put(P[0]); put(P[i]); put(P[i + 1]); }
  }
  build() {
    const g = new THREE.BufferGeometry(), F = (a, k) => new THREE.BufferAttribute(new Float32Array(a), k);
    g.setAttribute('position', F(this.pos, 3)); g.setAttribute('normal', F(this.nor, 3)); g.setAttribute('aRa', F(this.a, 4)); g.setAttribute('aRb', F(this.b, 4));
    g.computeBoundingSphere(); g.computeBoundingBox(); return g;
  }
}

// ---------- рисунки ----------
const CELL = 512, COLS = 5, ROWS = 4;
function paint(g, W, H, k) {
  g.clearRect(0, 0, W, H); const sx = W / (CELL * COLS); g.save(); g.scale(sx, sx); void k; void H;
  let s = 11; const R = () => (s = (s * 16807) % 2147483647) / 2147483647, pick = (a) => a[Math.floor(R() * a.length)];
  const S = 512, cell = (i, f) => { g.save(); g.translate((i % COLS) * S, Math.floor(i / COLS) * S); g.beginPath(); g.rect(0, 0, S, S); g.clip(); f(); g.restore(); };
  const grad = (y0, y1, ...c) => { const q = g.createLinearGradient(0, y0, 0, y1); c.forEach((v, i) => q.addColorStop(i / (c.length - 1), v)); return q; };
  const rect = (x, y, w, h, c) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
  const rr = (x, y, w, h, r, c) => { g.fillStyle = c; g.beginPath(); g.roundRect(x, y, w, h, r); g.fill(); };
  const circ = (x, y, r, c) => { g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, 6.2832); g.fill(); };
  const glow = (x, y, r, c, a = 0.8) => { const q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, `rgba(${c},${a})`); q.addColorStop(1, `rgba(${c},0)`); g.fillStyle = q; g.fillRect(x - r, y - r, r * 2, r * 2); };
  const shadow = (x, y, w, h, a = 0.25) => { const q = g.createLinearGradient(0, y, 0, y + h); q.addColorStop(0, `rgba(40,15,35,${a})`); q.addColorStop(1, 'rgba(40,15,35,0)'); g.fillStyle = q; g.fillRect(x, y, w, h); };
  const wall = (a, b, base, baseH = 90) => { rect(0, 0, S, S, grad(0, S, a, b)); if (base) { rect(0, S - baseH, S, baseH, base); rect(0, S - baseH - 8, S, 8, 'rgba(255,240,215,0.8)'); shadow(0, S - baseH, S, 24, 0.2); } shadow(0, 0, S, 60, 0.28); };
  const frond = (x, y, a, len, c) => { g.save(); g.translate(x, y); g.rotate(a); g.strokeStyle = c; g.lineWidth = 5; g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(len * 0.5, -len * 0.25, len, len * 0.1); g.stroke(); g.fillStyle = c; for (let i = 1; i < 11; i++) { const t = i / 11, px = len * t, py = -len * 0.5 * t * (1 - t) + len * 0.1 * t * t, l = len * 0.42 * Math.sin(Math.PI * (t * 0.8 + 0.15)); for (const d of [-1, 1]) { g.beginPath(); g.moveTo(px - 5, py); g.quadraticCurveTo(px + l * 0.35, py + d * l * 0.5, px + l * 0.6, py + d * l); g.quadraticCurveTo(px + l * 0.15, py + d * l * 0.45, px + 5, py); g.fill(); } } g.restore(); };
  const plant = (x, y, k2, pot) => { for (let i = 0; i < 8; i++) frond(x, y - 60 * k2, -2.8 + i * 0.36, 130 * k2 * (0.8 + R() * 0.4), pick(['#2f7a4a', '#3f9a58', '#246040', '#58b060'])); g.fillStyle = pot; g.beginPath(); g.moveTo(x - 36 * k2, y - 66 * k2); g.lineTo(x + 36 * k2, y - 66 * k2); g.lineTo(x + 26 * k2, y); g.lineTo(x - 26 * k2, y); g.fill(); };
  const bottle = (x, y, h, c) => { rr(x - 7, y - h * 0.68, 14, h * 0.68, 4, c); rect(x - 3, y - h, 6, h * 0.36, c); rect(x - 5, y - h * 0.45, 10, h * 0.2, 'rgba(255,245,220,0.8)'); rect(x - 5, y - h * 0.6, 2, h * 0.5, 'rgba(255,255,255,0.45)'); };
  const sun = (x, y, r0, r1, n, c1, c2) => { for (let i = 0; i < n; i++) { const a = Math.PI + Math.PI * i / n, b = Math.PI + Math.PI * (i + 1) / n; g.fillStyle = i % 2 ? c1 : c2; g.beginPath(); g.arc(x, y, r1, a, b); g.arc(x, y, r0, b, a, true); g.fill(); } };
  const shelf = (x, y, w) => { rr(x, y, w, 10, 3, '#c98a52'); shadow(x, y + 10, w, 14, 0.3); };
  const lampG = (x, y) => { glow(x, y, 90, '255,220,150', 0.9); circ(x, y, 13, '#fff4cf'); };
  const surfb = (x, y, w, h, c1, c2, a = 0) => { g.save(); g.translate(x, y); g.rotate(a); g.fillStyle = c1; g.beginPath(); g.moveTo(0, -h / 2); g.bezierCurveTo(w * 0.7, -h * 0.25, w * 0.6, h * 0.35, 0, h / 2); g.bezierCurveTo(-w * 0.6, h * 0.35, -w * 0.7, -h * 0.25, 0, -h / 2); g.fill(); g.clip(); rect(-3, -h / 2, 6, h, c2); rect(-w, -h * 0.12, w * 2, h * 0.09, c2); rect(-w, h * 0.02, w * 2, h * 0.04, c2); g.restore(); };

  // ----- задние стены -----
  cell(0, () => { wall('#ffc9a8', '#ff9f8a', '#7a3a4a'); sun(256, 250, 60, 190, 13, '#f2c66a', '#fff0d2'); circ(256, 250, 58, '#fff6e2'); circ(256, 250, 46, '#e8825a'); rect(40, 248, 432, 10, '#f2c66a');
    rr(150, 290, 212, 110, 8, '#5a2f3f'); for (let j = 0; j < 3; j++) for (let i = 0; i < 8; i++) { rr(160 + i * 25, 300 + j * 33, 20, 26, 3, '#8a4a52'); rect(169 + i * 25, 306 + j * 33, 3, 12, '#f2d27a'); }
    lampG(70, 190); lampG(442, 190); for (const x of [24, 480]) rect(x, 60, 8, 350, 'rgba(242,198,106,0.8)'); });
  cell(1, () => { wall('#2f8f93', '#1f6a78', '#5a2f3f'); rr(60, 70, 392, 250, 14, '#123f4c'); rr(70, 80, 372, 230, 10, grad(80, 310, '#4fb0b4', '#2a7684'));
    for (const y of [150, 225, 300]) { shelf(66, y, 380); for (let i = 0; i < 13; i++) if (R() < 0.9) bottle(88 + i * 28, y, 46 + R() * 20, pick(['#e0563f', '#f2b84a', '#5fc08a', '#8a5fd0', '#d8f0f0', '#c23f6a', '#f28a3a'])); }
    glow(256, 60, 230, '255,95,162', 0.55); g.strokeStyle = '#ff8fc4'; g.lineWidth = 7; g.beginPath(); g.arc(256, 36, 90, 0.25, Math.PI - 0.25); g.stroke(); g.strokeStyle = '#fff0f8'; g.lineWidth = 2.5; g.stroke();
    rr(392, 335, 90, 80, 8, '#c8ccd4'); rr(402, 345, 70, 26, 5, '#5a606c'); circ(420, 392, 6, '#e0563f'); circ(446, 392, 6, '#f2c66a'); });
  cell(2, () => { wall('#fff2da', '#f2dcc0', null); for (let x = 0; x < S; x += 37) rect(x, 0, 2, S, 'rgba(160,110,80,0.28)'); rect(0, 420, S, 92, '#3fb0b0');
    [['#ff6a5a', '#fff2da'], ['#3fb8c0', '#ffe07a'], ['#ffc23f', '#ff6a8a'], ['#fff8ea', '#3f7fd0'], ['#ff8fc0', '#5a3fa0']].forEach(([a, b], i) => { g.fillStyle = 'rgba(60,30,40,0.18)'; surfb(72 + i * 54 + 8, 250, 50, 330, 'rgba(60,30,40,0.18)', 'rgba(0,0,0,0)'); surfb(72 + i * 54, 242, 48, 330, a, b); });
    rr(344, 60, 140, 130, 6, '#ff9f6a'); circ(414, 140, 42, '#ffe07a'); rect(344, 146, 140, 44, '#3fa0b8'); for (const y of [262, 340]) { shelf(338, y, 150); for (let i = 0; i < 4; i++) rr(346 + i * 36, y - 26, 30, 26, 5, pick(['#ff6a5a', '#3fb8c0', '#ffc23f', '#8a5fd0', '#fff8ea'])); } });
  cell(3, () => { wall('#1f7a78', '#125a60', '#0f3f48'); for (const x of [40, 192, 344]) { g.fillStyle = '#f2c66a'; g.beginPath(); g.moveTo(x, 420); g.lineTo(x, 150); g.arc(x + 64, 150, 64, Math.PI, 0); g.lineTo(x + 128, 420); g.fill(); g.fillStyle = grad(90, 420, '#fff2cf', '#e8b98a'); g.beginPath(); g.moveTo(x + 9, 411); g.lineTo(x + 9, 152); g.arc(x + 64, 152, 55, Math.PI, 0); g.lineTo(x + 119, 411); g.fill(); glow(x + 64, 130, 110, '255,240,190', 0.9); }
    for (const [x, c] of [[104, '#c23f6a'], [408, '#3f6ac2']]) { g.fillStyle = c; g.beginPath(); g.moveTo(x - 18, 230); g.lineTo(x + 18, 230); g.lineTo(x + 13, 285); g.lineTo(x + 42, 396); g.lineTo(x - 42, 396); g.lineTo(x - 13, 285); g.fill(); rect(x - 3, 205, 6, 26, '#c9a06a'); }
    rr(222, 250, 68, 90, 30, '#5a2f4a'); g.strokeStyle = '#ffe9a0'; g.lineWidth = 6; g.beginPath(); g.arc(256, 262, 26, 0.2, Math.PI - 0.2); g.stroke(); circ(256, 292, 9, '#8fe8ff'); rect(206, 372, 100, 40, '#8a5a3a'); });
  cell(4, () => { wall('#ffb0b8', '#ff8a98', '#fff2da', 130); for (let i = 0; i < 16; i++) for (let j = 0; j < 2; j++) if ((i + j) % 2) rect(i * 32, 360 + j * 22, 32, 22, '#2a2a3a');
    rr(60, 90, 170, 110, 10, '#2a2a3a'); g.fillStyle = '#ffd84a'; g.font = '700 34px Oswald, sans-serif'; g.fillText('БУРГЕР  2', 78, 134); g.fillText('ШЕЙК  1', 78, 178); circ(330, 140, 52, '#62f0e0'); circ(330, 140, 44, '#fff8ea'); g.strokeStyle = '#3a2a3a'; g.lineWidth = 6; g.beginPath(); g.moveTo(330, 108); g.lineTo(330, 140); g.lineTo(354, 152); g.stroke();
    rr(420, 230, 76, 180, 34, '#c2483a'); rr(430, 244, 56, 70, 26, '#ffe07a'); rr(434, 322, 48, 70, 6, '#5a2030'); glow(458, 280, 90, '255,220,120', 0.7); lampG(256, 50); });
  cell(5, () => { wall('#a8dce0', '#86c4d0', null); rect(0, 470, S, 42, '#f2e2cc'); g.fillStyle = '#e8786a'; g.beginPath(); g.moveTo(116, 420); g.arc(256, 300, 150, Math.PI, 0); g.lineTo(396, 420); g.fill(); g.strokeStyle = '#c85a52'; g.lineWidth = 4; for (let i = 1; i < 8; i++) { g.beginPath(); g.moveTo(256, 430); g.lineTo(256 - Math.cos(Math.PI * i / 8) * 150, 300 - Math.sin(Math.PI * i / 8) * 150); g.stroke(); }
    for (const x of [150, 262]) rr(x, 356, 100, 58, 22, '#fff8ee'); rr(100, 400, 312, 80, 14, '#fff2da'); rr(100, 432, 312, 52, 10, '#3fa8a8'); for (const x of [58, 454]) { rr(x - 28, 410, 56, 80, 5, '#c98a52'); lampG(x, 370); rr(x - 22, 346, 44, 34, 6, '#ffe7b8'); } rr(206, 60, 100, 74, 4, '#fff8ea'); rr(212, 66, 88, 62, 2, '#ff9f7a'); circ(256, 104, 16, '#ffe07a'); });
  cell(6, () => { wall('#ffd2b0', '#ffb898', null); for (let x = 0; x < S; x += 32) rect(x, 0, 14, S, 'rgba(255,240,220,0.45)'); rect(0, 474, S, 38, '#8a4a52'); rr(40, 110, 150, 366, 6, '#a8643f'); rect(112, 118, 4, 350, '#6a3a2a'); circ(104, 300, 6, '#f2d27a'); circ(124, 300, 6, '#f2d27a'); rr(250, 100, 120, 190, 60, '#f2c66a'); rr(258, 108, 104, 174, 52, grad(108, 282, '#dff4f4', '#9fd0d8')); rr(240, 350, 230, 126, 8, '#c98a52'); for (let i = 0; i < 3; i++) { rect(248, 360 + i * 38, 214, 3, '#8a5a3a'); circ(355, 378 + i * 38, 5, '#f2d27a'); } lampG(430, 316); rr(410, 292, 40, 32, 5, '#ffe7b8'); });
  cell(7, () => { wall('#f2e0c0', '#e2c49a', null); rect(0, 474, S, 38, '#7a4a3a'); rr(30, 90, 210, 386, 6, '#8a5638'); for (let j = 0; j < 5; j++) { rect(40, 100 + j * 75, 190, 66, '#5a3626'); let x = 44; while (x < 220) { const w = 9 + R() * 12, h = 40 + R() * 20; rect(x, 166 + j * 75 - h, w, h, pick(['#c2483a', '#3f8f86', '#f2c66a', '#4a5a9a', '#fff2da', '#8a5fd0', '#5f9a5a'])); x += w + 1.5; } } rr(290, 300, 190, 120, 10, '#2a2a34'); rr(302, 310, 166, 98, 8, grad(310, 408, '#8fd0ff', '#3f7fc0')); glow(385, 360, 150, '140,200,255', 0.5); rr(282, 420, 206, 56, 6, '#a8643f'); rr(330, 110, 120, 90, 4, '#fff8ea'); frond(390, 190, -1.9, 60, '#3f9a58'); frond(390, 190, -1.2, 60, '#58b060'); frond(390, 190, -2.5, 50, '#246040'); });
  // ----- у самого стекла: 8 бар, 9 сёрф, 18 салон, 19 холл -----
  cell(8, () => { shelf(0, 470, S); rect(0, 480, S, 32, '#7a3a2a'); for (let i = 0; i < 5; i++) { const x = 58 + i * 98; if (i % 2) { rr(x - 30, 430, 60, 40, 6, 'rgba(230,245,250,0.55)'); for (let j = 0; j < 3; j++) circ(x - 18 + j * 18, 456, 11, pick(['#e8a45a', '#c98a52', '#ff9fb0'])); } else { rr(x - 14, 440, 28, 30, 5, '#fff8ee'); g.strokeStyle = '#fff8ee'; g.lineWidth = 5; g.beginPath(); g.arc(x + 17, 453, 8, -1.4, 1.4); g.stroke(); } } for (const x of [110, 256, 402]) { rect(x - 2, 0, 4, 70, '#3a2a3a'); g.fillStyle = '#ff7a5a'; g.beginPath(); g.moveTo(x - 32, 104); g.quadraticCurveTo(x, 40, x + 32, 104); g.fill(); glow(x, 112, 60, '255,225,160', 0.8); circ(x, 106, 9, '#fff6d8'); } });
  cell(9, () => { shelf(0, 478, S); rect(0, 488, S, 24, '#3a8a8a'); for (const [x, c, c2] of [[120, '#ff6a5a', '#ffd24a'], [370, '#3f9fd0', '#fff2da']]) { rr(x - 38, 200, 76, 120, 18, c2); rect(x - 38, 240, 76, 18, c); rr(x - 40, 318, 38, 92, 8, c); rr(x + 2, 318, 38, 92, 8, c); rect(x - 26, 408, 14, 70, '#e0a888'); rect(x + 12, 408, 14, 70, '#e0a888'); rect(x - 8, 176, 16, 28, '#e0a888'); circ(x, 158, 26, '#e0a888'); rr(x - 60, 210, 22, 100, 10, c2); rr(x + 38, 210, 22, 100, 10, c2); } circ(246, 440, 38, '#ff8fa8'); g.fillStyle = '#fff6ea'; g.beginPath(); g.moveTo(246, 440); g.arc(246, 440, 38, 0, 1.05); g.fill(); g.beginPath(); g.moveTo(246, 440); g.arc(246, 440, 38, 2.1, 3.15); g.fill(); g.beginPath(); g.moveTo(246, 440); g.arc(246, 440, 38, 4.2, 5.25); g.fill(); });
  cell(18, () => { rect(0, 486, S, 26, '#f2c66a'); for (const x of [92, 256, 420]) { rr(x - 44, 420, 88, 68, 6, '#fff2da'); g.fillStyle = '#4a2a42'; g.beginPath(); g.moveTo(x - 38, 420); g.quadraticCurveTo(x - 34, 340, x - 12, 330); g.lineTo(x - 11, 296); g.lineTo(x + 11, 296); g.lineTo(x + 12, 330); g.quadraticCurveTo(x + 34, 340, x + 38, 420); g.fill(); g.strokeStyle = '#ffe9a0'; g.lineWidth = 5; g.beginPath(); g.arc(x, 326, 24, 0.25, Math.PI - 0.25); g.stroke(); for (let i = 0; i < 5; i++) { const a = 0.35 + i * 0.61; circ(x + Math.cos(a) * 24, 326 + Math.sin(a) * 24, 4.5, '#aef2ff'); } glow(x, 350, 40, '255,250,220', 0.5); } });
  cell(19, () => { plant(74, 512, 1.5, '#fff2da'); plant(440, 512, 1.3, '#3fa8a8'); });
  // ----- посередине зала: 10 + вид -----
  cell(10, () => { rr(96, 330, 320, 182, 10, '#fff2da'); rect(96, 330, 320, 18, '#7a3a4a'); for (let i = 0; i < 9; i++) rect(112 + i * 34, 360, 18, 152, '#f2b08a'); circ(150, 312, 13, '#f2c66a'); rect(146, 318, 8, 12, '#c99a3a'); g.fillStyle = '#3fa8a8'; g.beginPath(); g.ellipse(360, 316, 20, 16, 0, 0, 6.3); g.fill(); for (let i = 0; i < 7; i++) circ(342 + i * 7, 284 - (i % 3) * 14, 13, pick(['#ff6a8a', '#ffd24a', '#ff9f7a'])); });
  cell(11, () => { rr(30, 356, 452, 156, 10, '#b8553f'); rect(20, 344, 472, 18, '#fff2da'); for (let i = 0; i < 13; i++) rect(44 + i * 34, 372, 5, 140, 'rgba(70,20,30,0.35)'); for (const x of [90, 200, 310, 420]) { rr(x - 30, 400, 60, 16, 8, '#3fb0b0'); rect(x - 4, 416, 8, 96, '#c8ccd4'); } });
  cell(12, () => { rect(60, 236, 300, 7, '#c8ccd4'); rect(70, 240, 6, 272, '#c8ccd4'); rect(344, 240, 6, 272, '#c8ccd4'); for (let i = 0; i < 9; i++) { const x = 84 + i * 29; rr(x, 250, 26, 110 + (i % 3) * 8, 8, pick(['#ff6a5a', '#3fb8c0', '#ffc23f', '#fff8ea', '#8a5fd0', '#ff8fc0', '#5fb070'])); } surfb(440, 330, 56, 350, '#ffc23f', '#ff5a6a', 0.08); });
  cell(13, () => { for (const x of [110, 256, 402]) { rr(x - 54, 380, 108, 132, 6, '#1a5a62'); rect(x - 54, 372, 108, 10, '#f2c66a'); rr(x - 48, 326, 96, 48, 5, 'rgba(225,245,250,0.5)'); g.strokeStyle = '#ffe9a0'; g.lineWidth = 4; g.beginPath(); g.arc(x - 16, 356, 12, 0, 6.3); g.stroke(); circ(x + 18, 356, 8, '#ff7ab0'); glow(x, 345, 56, '255,250,220', 0.6); } });
  cell(14, () => { for (const x of [130, 382]) { rr(x - 92, 330, 40, 182, 14, '#c2483a'); rr(x + 52, 330, 40, 182, 14, '#c2483a'); rect(x - 48, 396, 96, 12, '#fff2da'); rect(x - 5, 408, 10, 104, '#c8ccd4'); rr(x - 34, 368, 14, 28, 4, '#ffb0c0'); circ(x + 20, 386, 14, '#e8a45a'); } });
  cell(15, () => { rr(320, 340, 130, 172, 30, '#ffb03f'); rr(332, 400, 106, 60, 18, '#ffd07a'); rect(92, 250, 8, 262, '#8a5a3a'); g.fillStyle = '#fff2cf'; g.beginPath(); g.moveTo(62, 256); g.lineTo(130, 256); g.lineTo(114, 200); g.lineTo(78, 200); g.fill(); glow(96, 236, 110, '255,225,160', 0.8); });
  cell(16, () => { plant(120, 512, 1.2, '#e8786a'); rr(330, 380, 120, 132, 20, '#3fa8a8'); rr(340, 340, 100, 60, 18, '#5fc0c0'); });
  cell(17, () => { rr(80, 370, 340, 142, 26, '#3f7f9a'); rr(96, 340, 150, 90, 20, '#4f94b0'); rr(254, 340, 150, 90, 20, '#4f94b0'); rr(120, 380, 60, 50, 10, '#ffc23f'); });
  g.restore();
}
let tex = null;
export function roomTex() {
  if (tex) return tex;
  const k = TEXQ.small ? 0.5 : 1;
  tex = canvasTex(CELL * COLS * k, CELL * ROWS * k, (g, W, H) => paint(g, W, H, k), false);
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping; tex.colorSpace = THREE.SRGBColorSpace; tex.generateMipmaps = true; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.anisotropy = 1; tex.needsUpdate = true;
  return tex;
}

export function roomMat() {
  const m = new THREE.MeshBasicMaterial({ color: 0xffffff });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { tRoom: { value: roomTex() }, uNight: U.uNight, uHdr: U.uHdr, uSkyZ: U.uSkyZ, uSkyH: U.uSkyH, uSunL: U.uSunW, uSunC: U.uSunC, uEnv: U.uEnv, uEnvK: U.uEnvK, uTime: U.uTime });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aRa; attribute vec4 aRb; varying vec4 vRa; varying vec4 vRb; varying vec3 vRN; varying vec3 vRP;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n vRa = aRa; vRb = aRb; vRN = normal; vRP = position;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
uniform sampler2D tRoom; uniform float uNight; uniform float uHdr; uniform vec3 uSkyZ; uniform vec3 uSkyH; uniform vec3 uSunL; uniform vec3 uSunC; uniform samplerCube uEnv; uniform vec4 uEnvK; uniform float uTime;
varying vec4 vRa; varying vec4 vRb; varying vec3 vRN; varying vec3 vRP;
vec4 rCell(float i, vec2 uv, float lod){ float pad = 0.6 * exp2(lod) / ${CELL}.0; uv = clamp(uv, vec2(pad), vec2(1.0 - pad)); vec2 c = vec2(mod(i + 0.01, ${COLS}.0), floor((i + 0.01) / ${COLS}.0)); c.x = floor(c.x); return textureLod(tRoom, vec2((c.x + uv.x) / ${COLS}.0, 1.0 - (c.y + 1.0 - uv.y) / ${ROWS}.0), lod); }`)
      .replace('#include <color_fragment>', `
  {
    vec3 N = normalize(vRN), T = normalize(vec3(N.z, 0.0, -N.x)), V = isOrthographic ? -vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]) : normalize(vRP - cameraPosition);
    float W = vRa.z, H = vRa.w, D = vRb.x, kd = floor(vRb.y / 16.0), ty = floor(vRb.y - kd * 16.0), seed = vRb.z, dist = isOrthographic ? 14.0 : distance(vRP, cameraPosition);
    vec3 ro = vec3(vRa.xy, 0.0), rd = vec3(dot(V, T), V.y, max(-dot(V, N), 0.02));
    float tx = (rd.x > 0.0 ? (W - ro.x) : -ro.x) / (abs(rd.x) < 1e-4 ? 1e-4 : rd.x), ty2 = (rd.y > 0.0 ? (H - ro.y) : -ro.y) / (abs(rd.y) < 1e-4 ? 1e-4 : rd.y), tz = D / rd.z;
    float t = min(tz, min(tx, ty2)); vec3 p = ro + rd * t; float lod = clamp(log2(max((dist + t) * 0.17, 1.0)), 0.0, 4.5); vec3 c; float room = step(4.5, ty);
    if (t == tz) c = rCell(ty, vec2(p.x / W, p.y / H), lod).rgb;
    else if (t == tx) c = rCell(ty, vec2(rd.x > 0.0 ? 0.985 : 0.015, p.y / H), max(lod, 2.5)).rgb * 0.82;
    else if (rd.y < 0.0) { vec2 q = floor(p.xz * (room > 0.5 ? vec2(0.01, 5.0) : vec2(1.7))); float ch = mod(q.x + q.y, 2.0); c = room > 0.5 ? mix(vec3(0.42, 0.20, 0.10), vec3(0.52, 0.27, 0.14), ch) : ty < 0.5 || ty > 2.5 ? mix(vec3(0.80, 0.62, 0.50), vec3(0.30, 0.13, 0.15), ch) : mix(vec3(0.62, 0.40, 0.24), vec3(0.52, 0.32, 0.19), ch); }
    else { c = vec3(0.78, 0.66, 0.56); vec2 q = fract(p.xz / 1.5) - 0.5; c += vec3(1.0, 0.80, 0.50) * exp(-dot(q, q) * 34.0) * 1.6; }
    float shade = mix(1.0, 0.62, clamp(p.z / D, 0.0, 1.0)) * mix(0.72, 1.0, smoothstep(0.0, 0.35, min(p.y, H - p.y))); c *= shade;
    { float dm = D * 0.46, tm = dm / rd.z; if (tm < t + 0.001) { vec3 q = ro + rd * tm; vec4 k = rCell(10.0 + ty, vec2(seed > 0.5 && room > 0.5 ? 1.0 - q.x / W : q.x / W, q.y / H), lod + 0.7); c = mix(c, k.rgb * mix(1.0, 1.0 / max(k.a, 0.2), min(lod + 0.7, 1.0)) * 0.74, k.a); } }
    float fr = ty < 0.5 ? 19.0 : ty < 1.5 ? 8.0 : ty < 2.5 ? 9.0 : ty < 3.5 ? 18.0 : -1.0;
    if (fr > 0.0) { float dm = 0.28, tm = dm / rd.z; if (tm < t) { vec3 q = ro + rd * tm; vec4 k = rCell(fr, vec2(q.x / W, q.y / H), lod); c = mix(c, k.rgb * mix(1.0, 1.0 / max(k.a, 0.2), min(lod, 1.0)), k.a); } }
    // свет: днём в зале темнее, чем на улице; вечером горят лампы, в комнатах — не во всех
    float on = room > 0.5 ? step(0.42, fract(seed * 7.31)) * vRb.w : vRb.w, warm = 1.0 - 0.35 * step(0.8, fract(seed * 3.7));
    vec3 day = c * mix(vec3(1.0), vec3(0.86, 0.95, 1.08), 0.6) * (room > 0.5 ? 0.40 : 0.60), nite = c * mix(vec3(0.030, 0.034, 0.075), mix(vec3(0.75, 0.95, 1.35), vec3(1.55, 1.12, 0.70), warm) * (room > 0.5 ? 0.85 : 1.05), on) * (1.0 + (uHdr - 1.0) * 0.45 * on);
    vec3 inside = mix(day, nite, smoothstep(0.35, 0.85, uNight));
    if (kd > 0.5 && kd < 1.5) { // занавески: у каждого окна свои, где-то задёрнуты
      float cu = vRa.x / W, op = 0.10 + 0.34 * fract(seed * 5.3), e = min(cu, 1.0 - cu), cl = fract(seed * 11.7) > 0.86 ? 1.0 : 1.0 - smoothstep(op - 0.015, op, e);
      float fold = 0.80 + 0.20 * sin(vRa.x * 46.0 + sin(vRa.y * 2.0) * 0.8); vec3 cc = mix(vec3(0.92, 0.80, 0.68), vec3(0.72, 0.36, 0.30), step(0.6, fract(seed * 2.3))) * fold;
      inside = mix(inside, mix(cc * 0.72, cc * mix(vec3(0.05, 0.05, 0.10), vec3(1.1, 0.72, 0.38) * (1.0 + (uHdr - 1.0) * 0.3), on), smoothstep(0.35, 0.85, uNight)), cl * 0.94);
    }
    // стекло: небо и улица в отражении, сильнее под острым углом; блик солнца
    float nv = clamp(-dot(V, N), 0.0, 1.0), fz = 0.07 + 0.93 * pow(1.0 - nv, 4.5); vec3 wob = N + T * (sin(vRP.y * 1.3 + seed * 20.0) * 0.012) + vec3(0.0, sin((vRP.x + vRP.z) * 1.1) * 0.008, 0.0), rf = reflect(V, normalize(wob));
    vec3 sky = mix(uSkyH, uSkyZ, smoothstep(0.02, 0.6, rf.y)), low = mix(vec3(0.30, 0.20, 0.17), vec3(0.03, 0.025, 0.05), uNight);
    vec3 env = mix(low, sky, smoothstep(-0.03, 0.06, rf.y)); if (uEnvK.x > 0.0) env = mix(env, textureLod(uEnv, rf, max(0.0, 1.0 - uEnvK.y)).rgb, uEnvK.z > 0.5 ? 0.35 : 0.8);
    if (isOrthographic) { fz *= 0.7; }
    vec3 outc = mix(inside, env, clamp(fz, 0.0, 0.92)); outc += uSunC * pow(max(dot(rf, uSunL), 0.0), 900.0) * 6.0 * (1.0 - uNight);
    if (kd > 1.5) outc = mix(vec3(0.62, 0.72, 0.70), vec3(1.5, 1.1, 0.7) * on, uNight) * (0.9 + 0.1 * sin(vRa.x * 60.0));
    diffuseColor.rgb = outc;
  }`);
    seePatch(sh);
  };
  m.customProgramCacheKey = () => 'room23';
  return m;
}
void TEX;
