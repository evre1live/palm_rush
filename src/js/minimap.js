// Радар в углу экрана и карта города на паузе. Город рисуется один раз на свой холст (2 точки на метр),
// радар — его поворот под камеру (верх экрана — туда же, куда смотрит камера) и метки поверх.
import { ISLANDS, BRIDGES, LANDS, BOUNDS, blocks, edges, nodes, colliders, VX, HZ, RT, VT, HT, MAIN, BEACH, PORT, NORTH, NBR, NZ, NAREAS } from './map.js';
import { TUNNEL } from './north.js';
import { VIEW } from './config.js';
import { tr } from './lang.js';

const BS = 2; // точек на метр на снимке города
const COL = { water: '#178f8c', land: '#f6c9a6', block: '#e99f8a', road: '#4a2a4a', line: '#7a4f6c', sand: '#f3dca8', yard: '#d8c8c0', wood: '#c08a5e', house: '#c9736f', bridge: '#f2d3bd' };
export const BLIP = { cloth: '#ff9ad8', home: '#62f0b4', rob: '#ff4f9a', gun: '#ff8a3c', spray: '#b48cff', repair: '#5fd0ff', garage: '#ffd84a', export: '#62f0e0', job: '#ffe14a', police: '#6f9fff', hospital: '#ff6f7f', target: '#ffe14a', car: '#ffffff', heist: '#ff7a3a', race: '#f4f0ff', ramp: '#ffb02a', biz: '#9cff57', wp: '#ff5fd0' };
const DARK = new Set(['job', 'garage', 'home', 'export', 'target', 'race', 'ramp', 'biz', 'heist']); // светлые метки — с тёмной буквой
const LETTER = { home: 'О', rob: '$', gun: 'К', spray: 'П', repair: 'Р', garage: 'Г', export: 'Э', job: '!', police: 'У', hospital: '+', race: 'С', ramp: 'Т', biz: 'З', heist: 'Н' };

export class Minimap {
  constructor(canvas) {
    this.cv = canvas; this.g = canvas.getContext('2d'); this.range = 105; this.base = null; this.size = 0;
  }
  bake() {
    const W = Math.ceil((BOUNDS.x1 - BOUNDS.x0) * BS), H = Math.ceil((BOUNDS.z1 - BOUNDS.z0) * BS);
    const c = this.base = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d');
    const X = x => (x - BOUNDS.x0) * BS, Z = z => (z - BOUNDS.z0) * BS, rect = (x0, z0, x1, z1) => g.fillRect(X(x0), Z(z0), (x1 - x0) * BS, (z1 - z0) * BS);
    g.fillStyle = COL.water; g.fillRect(0, 0, W, H);
    for (const L of LANDS) { g.fillStyle = COL[L.surf] || COL.land; rect(L.x0, L.z0, L.surf === 'sand' ? L.x0 + L.dry + 4 : L.x1, L.z1); }
    g.fillStyle = COL.land; for (const I of ISLANDS) rect(I.x0, I.z0, I.x1, I.z1);
    g.fillStyle = COL.bridge; for (const B of BRIDGES) rect(B.x0 - 1, B.z - B.half, B.x1 + 1, B.z + B.half);
    const poly = (P) => { g.beginPath(); P.forEach((p, i) => i ? g.lineTo(X(p[0]), Z(p[1])) : g.moveTo(X(p[0]), Z(p[1]))); g.closePath(); g.fill(); };
    for (const B of NBR) rect(B.x - B.half, B.zr, B.x + B.half, B.z1 + 1); g.fillStyle = COL.land; poly(NORTH.land); // Северный берег (этап 27)
    for (const b of NORTH.blocks) if (b.lot) { g.fillStyle = b.kind === 'wild' || b.kind === 'green' ? '#a9c07a' : b.kind === 'villa' ? '#c6cf8e' : COL.block; poly(b.lot); }
    g.fillStyle = COL.house; for (const Q of NORTH.foot || []) poly(Q);
    g.fillStyle = COL.block; for (const b of blocks) rect(b.x0, b.z0, b.x1, b.z1);
    g.fillStyle = COL.house; for (const r of colliders.rects) if (r.tag === 'b' && r.x1 - r.x0 > 3 && r.z1 - r.z0 > 3) rect(r.x0, r.z0, r.x1, r.z1);
    g.fillStyle = '#b06a80'; for (const r of colliders.rects) if (r.tag === 'cont' || r.tag === 'ship') rect(r.x0, r.z0, r.x1, r.z1);
    g.fillStyle = COL.road;
    { const way = (e, w, col) => { g.strokeStyle = col; g.lineWidth = w * BS; g.lineJoin = g.lineCap = 'round'; g.beginPath(); e.pts.forEach((p, i) => i ? g.lineTo(X(p[0]), Z(p[1])) : g.moveTo(X(p[0]), Z(p[1]))); g.stroke(); }, N = edges.filter(e => e.isl === 'N'), U = NORTH.under.e, O = NORTH.over.e;
      for (const e of [...N.filter(e => e !== O && e !== U), U]) if (e.type !== 'fwy') way(e, e.hw * 2, COL.road); for (const e of N) if (e.type === 'fwy') { way(e, e.hw * 2 + 2, '#ffd9a0'); way(e, e.hw * 2, '#6b3f63'); }
      { const T = NORTH.tun; g.globalAlpha = 0.72; g.strokeStyle = '#a9c07a'; g.lineWidth = 24 * BS; g.lineCap = 'butt'; g.beginPath(); let on = false; T.e.pts.forEach((p, i) => { if (T.e.cum[i] < T.s0 || T.e.cum[i] > T.s1) return; if (on) g.lineTo(X(p[0]), Z(p[1])); else g.moveTo(X(p[0]), Z(p[1])); on = true; }); g.stroke(); g.globalAlpha = 1; void TUNNEL; } }
    for (const e of edges) { if (e.isl === 'N') continue; const a = nodes[e.a], b = nodes[e.b]; if (e.kind === 'h') rect(Math.min(a.x, b.x) - a.bx, a.z - e.hw, Math.max(a.x, b.x) + b.bx, a.z + e.hw); else rect(a.x - e.hw, Math.min(a.z, b.z) - a.bz, a.x + e.hw, Math.max(a.z, b.z) + b.bz); }
    for (const I of ISLANDS) for (const d of I.drives || []) rect(d.x0, d.z0, d.x1, d.z1);
    g.strokeStyle = COL.line; g.lineWidth = 1; g.setLineDash([6, 6]);
    for (const e of edges) { if (e.type === 'lane') continue; g.beginPath(); e.pts.forEach((p, i) => i ? g.lineTo(X(p[0]), Z(p[1])) : g.moveTo(X(p[0]), Z(p[1]))); g.stroke(); }
    g.setLineDash([]);
    void VX; void HZ; void RT; void VT; void HT;
    return c;
  }
  resize(px) { const d = Math.min(2, window.devicePixelRatio || 1); this.size = px; this.cv.width = this.cv.height = Math.round(px * d); this.cv.style.width = this.cv.style.height = px + 'px'; this.dpr = d; }
  // hero: { x, z, a }; blips: [{ x, z, kind, col, r, edge (держать на краю, если далеко), blink, arrow }]; route: [[x, z]…]
  draw(hero, blips, route, t, ins = null) {
    if (!this.base) this.bake();
    const g = this.g, S = this.cv.width, R = S / 2, k = R / (ins ? 19 : this.range), yaw = VIEW.yaw; // вверх радара — вверх экрана в любом виде камеры (этап 13)
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, S, S);
    g.save(); g.beginPath(); g.arc(R, R, R - 1, 0, 7); g.clip();
    g.fillStyle = ins ? '#1a1024' : COL.water; g.fillRect(0, 0, S, S);
    g.translate(R, R); g.rotate(yaw); g.scale(k, k); g.translate(-hero.x, -hero.z);
    g.imageSmoothingEnabled = true;
    if (ins) this.rooms(g, ins, blips); else g.drawImage(this.base, BOUNDS.x0, BOUNDS.z0, BOUNDS.x1 - BOUNDS.x0, BOUNDS.z1 - BOUNDS.z0);
    if (route && route.length > 1) { g.strokeStyle = '#ffe14a'; g.lineWidth = 5.5; g.lineJoin = 'round'; g.lineCap = 'round'; g.beginPath(); g.moveTo(route[0][0], route[0][1]); for (let i = 1; i < route.length; i++) g.lineTo(route[i][0], route[i][1]); g.stroke(); }
    g.restore();
    // метки — в экранных координатах радара
    const cy = Math.cos(yaw), sy = Math.sin(yaw), px = this.dpr || 1;
    for (const b of blips) {
      if (b.full) continue; // только на карте паузы (трамплины)
      let dx = (b.x - hero.x) * k, dz = (b.z - hero.z) * k, x = dx * cy - dz * sy, y = dx * sy + dz * cy; const d = Math.hypot(x, y), lim = R - 9 * px;
      let out = false; if (d > lim) { if (!b.edge) continue; x *= lim / d; y *= lim / d; out = true; }
      if (b.blink && Math.sin(t * 9 + (b.ph || 0)) < 0) continue;
      const r = (b.r || 5) * px * (out ? 0.8 : 1);
      g.fillStyle = b.col || BLIP[b.kind] || '#fff'; g.strokeStyle = 'rgba(20,6,26,0.9)'; g.lineWidth = 1.6 * px;
      g.beginPath(); if (b.sq) g.rect(R + x - r, R + y - r, r * 2, r * 2); else g.arc(R + x, R + y, r, 0, 7); g.fill(); g.stroke();
      const L = tr(b.letter !== undefined ? b.letter : LETTER[b.kind]); // буквы — на языке игры (этап 11.3)
      if (L && r > 5.5 * px) { g.fillStyle = DARK.has(b.kind) ? '#2a1026' : '#fff'; g.font = `800 ${Math.round(r * 1.35)}px "Fira Sans", sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(L, R + x, R + y + r * 0.08); }
    }
    // герой: стрелка в середине
    g.save(); g.translate(R, R); g.rotate(yaw + Math.PI - hero.a); const s = 7.5 * px;
    g.beginPath(); g.moveTo(0, -s * 1.25); g.lineTo(s * 0.85, s); g.lineTo(0, s * 0.45); g.lineTo(-s * 0.85, s); g.closePath();
    g.fillStyle = '#fff'; g.strokeStyle = '#2a1026'; g.lineWidth = 2 * px; g.fill(); g.stroke(); g.restore();
  }
  // план помещения (этап 30): комнаты, двери (запертые — красные), куда смотрит охрана
  rooms(g, I, blips) {
    const ox = 0, oz = 2400, P = I.P; for (const r of P.rooms) { g.fillStyle = r.open ? '#2f5f7a' : r.staff ? '#5a3f5e' : '#7d5a78'; g.fillRect(ox + r.x0, oz + r.z0, r.x1 - r.x0, r.z1 - r.z0); } g.strokeStyle = '#f0dcec'; g.lineWidth = 0.32; for (const s of P.segs) { if (s.pr && s.nr && s.pr.open && s.nr.open) continue; g.beginPath(); if (s.axis === 'x') { g.moveTo(ox + s.a, oz + s.at); g.lineTo(ox + s.b, oz + s.at); } else { g.moveTo(ox + s.at, oz + s.a); g.lineTo(ox + s.at, oz + s.b); } g.stroke(); }
    for (const D of P.doors) { g.fillStyle = D.lock ? '#ff5a6a' : '#ffd890'; const w = D.w, e = 0.5; if (D.along === 'x') g.fillRect(ox + D.x - w / 2, oz + D.z - e / 2, w, e); else g.fillRect(ox + D.x - e / 2, oz + D.z - w / 2, e, w); }
    for (const b of blips) if (b.cone) { g.fillStyle = 'rgba(255,230,170,0.35)'; g.beginPath(); g.moveTo(b.x, b.z); g.arc(b.x, b.z, 5, Math.PI / 2 - b.a - 0.6, Math.PI / 2 - b.a + 0.6); g.fill(); }
  }
  // точка холста карты паузы (в пикселях холста) → место в городе (этап 11: метка)
  // нажали вкладку карты: переключить часть города
  tab(px, py) { const i = (this.tabs || []).findIndex(t => px >= t[0] && px <= t[0] + t[2] && py >= t[1] && py <= t[1] + t[3]); if (i < 0) return false; this.fullAt = i; return true; }
  unproject(px, py) { const F = this.full; return F ? { x: F.cx0 + (px - F.ox) / F.k, z: F.cz0 + (py - F.oz) / F.k } : null; }
  // карта на паузе: весь город, север вверху
  drawFull(cv, hero, blips, t) {
    if (!this.base) this.bake();
    // в кадре — старый город, Северный берег (этап 27) или всё сразу: вкладки в углу; сама открывается та часть, где герой
    if (this.fullAt === undefined || this.fullAuto !== (hero.z < NZ - 60)) { this.fullAuto = hero.z < NZ - 60; this.fullAt = this.fullAuto ? 1 : 0; }
    const R = [[MAIN.x0 - 34, BEACH.x1 + 34, MAIN.z0 - 60, PORT.z1 + 44], [-436, 436, -846, MAIN.z0 + 40], [-440, 440, -846, PORT.z1 + 30]][this.fullAt], [cx0, cx1, cz0, cz1] = R;
    const g = cv.getContext('2d'), W = cv.width, H = cv.height, bw = cx1 - cx0, bh = cz1 - cz0, k = Math.min(W / bw, H / bh), ox = (W - bw * k) / 2, oz = (H - bh * k) / 2;
    g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = COL.water; g.fillRect(0, 0, W, H);
    g.drawImage(this.base, ox + (BOUNDS.x0 - cx0) * k, oz + (BOUNDS.z0 - cz0) * k, (BOUNDS.x1 - BOUNDS.x0) * k, (BOUNDS.z1 - BOUNDS.z0) * k);
    const X = x => ox + (x - cx0) * k, Z = z => oz + (z - cz0) * k, px = W / 640; this.full = { cx0, cz0, k, ox, oz, W, H };
    for (const b of blips) {
      if (b.blink && Math.sin(t * 9) < 0) continue;
      const r = Math.max(6, (b.r || 5) * 1.5) * px;
      g.fillStyle = b.col || BLIP[b.kind] || '#fff'; g.strokeStyle = 'rgba(20,6,26,0.9)'; g.lineWidth = 2 * px; g.beginPath(); g.arc(X(b.x), Z(b.z), r, 0, 7); g.fill(); g.stroke();
      const L = tr(b.letter !== undefined ? b.letter : LETTER[b.kind]); /* буквы — на языке игры (этап 11.3) */ if (L) { g.fillStyle = DARK.has(b.kind) ? '#2a1026' : '#fff'; g.font = `800 ${Math.round(r * 1.3)}px "Fira Sans", sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(L, X(b.x), Z(b.z) + r * 0.08); }
    }
    if (this.fullAt === 1) { g.font = `700 ${Math.round(11 * px)}px "Fira Sans", sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; for (const [name, x, z] of NAREAS) { if (!x) continue; const t2 = tr(name), w = g.measureText(t2).width + 12 * px; g.fillStyle = 'rgba(42,16,38,0.72)'; g.fillRect(X(x) - w / 2, Z(z) - 9 * px, w, 18 * px); g.fillStyle = '#ffe9d0'; g.fillText(t2, X(x), Z(z)); } }
    this.tabs = []; { let x = 8 * px; g.font = `700 ${Math.round(12 * px)}px "Fira Sans", sans-serif`; g.textAlign = 'left'; g.textBaseline = 'middle'; ['Город', 'Северный берег', 'Всё'].forEach((n, i) => { const t2 = tr(n), w = g.measureText(t2).width + 18 * px; g.fillStyle = i === this.fullAt ? '#ff4f9a' : 'rgba(42,16,38,0.78)'; g.fillRect(x, 8 * px, w, 24 * px); g.fillStyle = '#fff'; g.fillText(t2, x + 9 * px, 20.5 * px); this.tabs.push([x, 8 * px, w, 24 * px]); x += w + 6 * px; }); }
    g.save(); g.translate(X(hero.x), Z(hero.z)); g.rotate(Math.PI - hero.a); const s = 9 * px;
    g.beginPath(); g.moveTo(0, -s * 1.25); g.lineTo(s * 0.85, s); g.lineTo(0, s * 0.45); g.lineTo(-s * 0.85, s); g.closePath(); g.fillStyle = '#fff'; g.strokeStyle = '#2a1026'; g.lineWidth = 2.5 * px; g.fill(); g.stroke(); g.restore();
    return { X, Z, k };
  }
}
