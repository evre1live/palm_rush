// Фасады обычных домов (этап 28): стены с настоящими проёмами, за стеклом — комнаты, а рамы, наличники, балконы, маркизы и двери — копиями
// (units.js). У каждого района свой облик: ар-деко на побережье, колониальный Старый рынок, кирпичный Даунтаун, склады Доков, испанские
// виллы Пальмеры, дощатые дома Сансет-Хайтс, бутики Гитарного квартала. Размеры, входы, вывески и крыши — прежние: их считает building().
import * as THREE from 'three';
import { shade, mixc, rng, PAT, WXF } from './geom.js';
import { Kit, cornice } from './ocean.js';
import { ROOM } from './rooms.js';
import { unit, awning2 } from './units.js';
import { districtAt } from './map.js';
import { PROTO, bougainvillea } from './props.js';
import { recordShopWin } from './shopglass.js';

export const FACE = { n: 0, by: {}, holes: 0, list: [], doors: [], shops: [] }; // сколько домов и проёмов, по обликам (для проверок)
const PI = Math.PI, BRASS = 0xe8b95a;
const LOOK = { 'Даунтаун': 'town', 'Старый рынок': 'havana', 'Доки': 'dock', 'Порт': 'dock', 'Пальмера': 'mission', 'Холмы Кондора': 'mission', 'Каньон': 'mission', 'Сансет-Хайтс': 'victor', 'Гитарный квартал': 'boutique', 'Лагуна-роуд': 'mission' };
const EAT = new Set(['КАФЕ', 'ПЕКАРНЯ', 'МОРОЖЕНОЕ', 'ТАКО', 'БАГЕТ', 'СОКИ', 'ФРУКТЫ', 'СПЕЦИИ']), DINE = new Set(['ПИЦЦА', 'КОКТЕЙЛИ', 'ГРИЛЬ', 'АРКАДА']), WEAR = new Set(['МОДА', 'СЁРФ', 'КУПАЛЬНИКИ', 'РОЛИКИ', 'СУВЕНИРЫ', 'ОЧКИ', 'ИГРУШКИ']);
const roomOf = (n) => EAT.has(n) ? ROOM.cafe : DINE.has(n) ? ROOM.diner : WEAR.has(n) ? ROOM.surf : ROOM.salon;
const COR = {
  small: [[0, 0], [0.07, 0.02], [0.07, 0.1], [0.13, 0.16], [0.2, 0.26], [0.2, 0.36], [0.1, 0.42]],
  big: [[0, 0], [0.08, 0.03], [0.08, 0.12], [0.2, 0.18], [0.32, 0.3], [0.4, 0.32], [0.4, 0.46], [0.12, 0.52]],
  flat: [[0, 0], [0.1, 0], [0.1, 0.22], [0, 0.28]],
};
const BRICK = [0xb8654e, 0xc67a5c, 0xa8584a, 0xd08a68, 0xc9927a], STONE = [0xe9dccb, 0xdcd2c8, 0xf0dcc4, 0xd8c8c0], TIN = [0x8fb4b0, 0xd9b070, 0xa8bcc4, 0xcf9478, 0x9fb08a];

// облик дома: по району (или o.look), цвета — от стиля дома
export function lookOf(cx, cz, o, C0) {
  let x = cx, z = cz; const X = WXF.m; if (X) { const e = X.elements; x = e[0] * cx + e[8] * cz + e[12]; z = e[2] * cx + e[10] * cz + e[14]; }
  const R = rng((o.seed || 1) * 17 + 3), mix = R(); let id = o.look || LOOK[districtAt(x, z)] || 'deco'; if (!o.look) { if (id === 'victor' && mix < 0.42) id = 'mission'; else if (id === 'boutique' && mix < 0.22) id = 'deco'; } // на холмах — вперемешку дощатые дома и испанские виллы
  const v = o.wkind !== undefined ? o.wkind : (R() * 4) | 0, k = R(), S = { id, v, wall: C0.wall, trim: C0.trim, acc: C0.acc, frame: C0.frame, pat: 0, gpat: 0, gwall: null, cor: COR.small, base: shade(C0.wall, 0.8), R, k };
  if (id === 'town') { if (k < 0.5) { S.pat = PAT.brick; S.wall = R.pick(BRICK); S.trim = 0xf6e8d6; } else if (k < 0.8) { S.pat = PAT.stone; S.wall = R.pick(STONE); S.trim = 0xffffff; } S.gpat = PAT.stone; S.gwall = k < 0.8 ? mixc(R.pick(STONE), C0.wall, 0.25) : null; S.cor = COR.big; S.dent = true; S.pier = true; S.frame = R.pick([0x2f4a52, 0x4a2f3a, 0xfff6ea, 0x2f5a4a]); S.shopF = R.pick([0x2f3f48, BRASS, 0x3a2f38]); S.goose = 0x3a3640; S.base = shade(S.gwall || S.wall, 0.8); }
  else if (id === 'dock') { if (k < 0.55) { S.pat = PAT.brick; S.wall = R.pick(BRICK); S.trim = 0xe8d8c4; } else { S.pat = PAT.metal; S.wall = R.pick(TIN); S.trim = 0xf2e8da; } S.gpat = PAT.brick; S.gwall = S.pat === PAT.metal ? R.pick(BRICK) : null; S.cor = COR.flat; S.frame = R.pick([0x3f5a60, 0x5a4a4a, 0x2f6f6a]); S.shopF = S.frame; S.goose = 0x3f3a44; S.base = 0x8a7f80; }
  else if (id === 'havana') { S.gwall = mixc(R.pick([0x4fb0a6, 0xf0b050, 0xe8785c, 0xf2c868, 0x6fb0cc, 0xe88a9a]), 0xfff0dc, 0.22); S.gpat = k < 0.5 ? PAT.stone : 0; S.dent = true; S.quoin = k > 0.35; S.frame = R.pick([0xffffff, 0x2f8f88, 0xfff0d6, 0x3f6fae]); S.shut = R.pick([0x2f8f88, 0x3f7fae, 0xe0704a, 0x4f8f4a, C0.acc]); S.goose = 0x4a3a34; }
  else if (id === 'mission') { S.wall = mixc(C0.wall, 0xfff4e4, 0.45); S.quoin = k < 0.3; S.frame = R.pick([0x7a4a34, 0xffffff, 0x2f7f7a]); S.shut = R.pick([0x7a4a34, 0x2f7f7a, 0x4f7fa0]); S.rail = 0x3a3038; S.trim = 0xfff2de; }
  else if (id === 'victor') { S.pat = PAT.board; S.trim = 0xffffff; S.frame = R.pick([0xffffff, 0x5a3a5a, 0x2f5a6a]); S.dent = true; S.cor = COR.big; S.gpat = k < 0.4 ? PAT.brick : PAT.board; S.gwall = k < 0.4 ? R.pick(BRICK) : null; }
  else if (id === 'boutique') { S.frame = R.pick([0x3a3038, 0xfff6ea, BRASS]); S.shopF = BRASS; S.pat = k < 0.25 ? PAT.brick : 0; S.gpat = k < 0.5 ? PAT.tile : 0; S.gwall = k < 0.5 ? R.pick([0x3f8f86, 0xf6e6d6, 0xd9694a, 0x4a5f8a]) : null; S.shut = C0.acc; }
  else { S.gpat = k < 0.3 ? PAT.tile : 0; S.neon = k < 0.6 ? R.pick([0xff5fa2, 0x62f0e0, 0x7fc8ff, 0xffb35a]) : 0; S.shut = C0.acc; }
  return S;
}

// ---------- один фасад ----------
class Face {
  constructor(world, K, B, M, e0, e1) { Object.assign(this, { world, K, B, e0, e1, S: B.S, R: B.R }); K.on(M); K.holes = []; K._l = []; }
  U(kind, u, v, n = 0, w = 0, h = 0, col, d) { unit(this.world, this.K.M, kind, u, v, n, w, h, col, d); }
  // стекло проёма h: за ним — комната
  glass(h, o = {}) {
    const r = this.K.r, z = -(h.d || 0.22) + 0.015, p = h.u - h.w / 2, y0 = h.v, q = { type: 5 + (this.R() * 3 | 0), w: Math.max(3.1, h.w + 1), h: 2.75, d: 3.4, kind: 1, seed: this.R(), lit: 1, y: 0.85, ...o }; q.x = o.x === undefined ? (q.w - h.w) / 2 : o.x;
    if (h.round) { const P = [], c = h.w / 2; for (let i = 0; i < 16; i++) { const a = i / 16 * 2 * PI; P.push([h.u + Math.cos(a) * (c - 0.02), h.v + c + Math.sin(a) * (c - 0.02)]); } r.poly(P, z, { ...q, u0: p, v0: y0 }); return; }
    if (h.arch) { const ys = h.v + h.h - h.arch, P = [[p, y0], [p + h.w, y0]]; for (let i = 0; i <= 12; i++) { const a = i / 12 * PI; P.push([h.u + Math.cos(a) * h.w / 2, ys + Math.sin(a) * h.arch]); } r.poly(P, z, { ...q, u0: p, v0: y0 }); return; }
    r.pane(p, y0, p + h.w, y0 + h.h, z, q);
  }
  // окно: kind, середина u, пол этажа vb, ширина пролёта bw
  win(kind, u, vb, bw, o = {}) {
    const { K, S } = this, fr = S.frame, mx = Math.max(0.8, bw - 1.2); let H, sill = true;
    if (kind === 'round') { H = { u, v: vb + 1.15, w: 1.05, h: 1.05, d: 0.22, round: true }; K.holes.push(H); this.glass(H, { y: 1.2 }); this.U('round', u, H.v, 0, 0, 0, fr); return; }
    if (kind === 'arch') { const w = Math.min(1.5, mx), h = 2.2; H = { u, v: vb + 0.62, w, h, d: 0.22, arch: h * 0.75 / 2.2 }; H.arch = 0.75; K.holes.push(H); this.glass(H, { y: 0.55 }); this.U('arch', u, H.v, 0, w, 0, fr); this.U('archring', u, H.v, 0, w, 0, S.trim); this.U('sill', u, H.v, 0, w, 0, S.trim); if (o.box) this.box(u, H.v, w); return; }
    if (kind === 'fr') { // балконная дверь
      const w = Math.min(1.5, mx), bk = o.bal || 'balB'; H = { u, v: vb + 0.12, w, h: 2.35, d: 0.22 }; K.holes.push(H); this.glass(H, { y: 0.02 }); this.U('fr', u, H.v, 0, w, 0, fr); this.U('casing', u, H.v, 0, w, 2.35, S.trim); if (o.shut) this.shut(u, H.v, w, 2.35);
      const jl = bk === 'juliet', bwid = jl ? w + 0.35 : Math.min(bw - 0.6, 3.1); this.U(bk, u, H.v, 0, bwid, 0, bk === 'balS' ? mixc(S.wall, 0xffffff, 0.25) : S.rail || 0xffffff);
      if (!jl && this.R() < 0.55) K.b.stamp(PROTO.plants[this.R.int(0, 3)], u + (this.R() < 0.5 ? -1 : 1) * (bwid / 2 - 0.42), H.v, 0.62, this.R() * 6, 0.62); return;
    }
    if (kind === 'sash') { const n = bw > 3.6 ? 2 : 1, w = Math.min(1.15, mx), g = 0.24; for (let i = 0; i < n; i++) { const x = u + (i - (n - 1) / 2) * (w + g); H = { u: x, v: vb + 0.8, w, h: 1.9, d: 0.22 }; K.holes.push(H); this.glass(H); this.U('sash', x, H.v, 0, w, 0, fr); } const W2 = n * w + (n - 1) * g; this.U('sill', u, vb + 0.8, 0, W2, 0, S.trim); if (S.id === 'victor') { this.U('casing', u, vb + 0.8, 0, W2, 1.9, S.trim); if (o.pedi) this.U('pedi', u, vb + 2.86, 0, W2, 0, S.trim); } else this.U('lint', u, vb + 2.7, 0, W2, 0, S.trim); if (o.ac) this.U('ac', u + (n - 1) * (w + g) / 2, vb + 0.8, -0.12); return; }
    if (kind === 'steel') { const w = Math.min(2.7, mx); H = { u, v: vb + 0.9, w, h: 1.75, d: 0.22 }; K.holes.push(H); this.glass(H, { type: ROOM.flat, kind: 1 }); this.U('steel', u, H.v, 0, w, 1.75, fr); this.U('sill', u, H.v, 0, w, 0, S.trim); if (S.pat === PAT.brick) this.U('lint', u, H.v + 1.75, 0, w, 0, S.trim); if (o.ac) this.U('ac', u + w / 4, H.v, -0.12); return; }
    const big = kind === 'bar3' || kind === 'tri', w = Math.min(kind === 'tri' ? 2.6 : kind === 'bar3' ? 2.3 : 1.5, mx), h = kind === 'tri' ? 1.75 : 1.6; H = { u, v: vb + (o.v || 0.92), w, h: o.h || h, d: 0.22 }; K.holes.push(H); this.glass(H); this.U(big && w < 1.5 ? 'cas' : kind, u, H.v, 0, w, H.h, fr);
    if (sill) this.U('sill', u, H.v, 0, w, 0, S.trim); if (o.casing) this.U('casing', u, H.v, 0, w, H.h, S.trim); if (o.pedi) this.U('pedi', u, H.v + H.h + 0.17, 0, w, 0, S.trim); if (o.brow) this.U('brow', u, H.v + H.h + 0.16, 0, w + 0.5, 0, S.trim); if (o.shut && bw > w + 1.35) this.shut(u, H.v, w, H.h); if (o.box) this.box(u, H.v, w); if (o.ac) this.U('ac', u, H.v, -0.12);
  }
  shut(u, v, w, h) { for (const s of [-1, 1]) this.U('shut', u + s * (w / 2 + 0.3), v - 0.02, 0, 0, h + 0.04, this.S.shut || this.S.acc); }
  box(u, v, w) { this.U('fbox', u, v - 0.12, 0, w + 0.1, 0, this.R.pick([0xffffff, 0xd9694a, this.S.trim, 0x4fa8a0])); this.U('flow' + this.R.int(0, 2), u, v - 0.12, 0, w + 0.1, 0); }
  // дверной проём с витражом над дверью; двойная — у лавок и домов побогаче
  door(u, w, vTop, two, room) {
    const { K, S, R } = this, c = R.pick([0x3f8f86, 0x4a2238, 0x8a3a3a, 0x2f5a6a, 0xe0a040, S.acc]), d = 0.3; K.holes.push({ u, v: 0, w, h: vTop, d, open: true }); const dh = two ? 2.5 : 2.35, z = -d + 0.012;
    if (two) { this.U('door2', u, 0, 0, w, 0, c); this.U('brass', u, 0, 0, w, 0); K.r.pane(u - w / 2 + 0.05, 0.5, u + w / 2 - 0.05, 2.4, z, { type: room, w: 3.6, h: 3, d: 4.6, y: 0.5, kind: 0, seed: 0.3, lit: 1 }); }
    else { this.U('door1', u, 0, 0, w, 0, c); this.U('knob', u, 0, 0, w, 0); }
    if (vTop - dh > 0.2) { K.r.pane(u - w / 2, dh, u + w / 2, vTop, z, { type: room, w: 3.6, h: 3.4, d: 4.6, y: dh, kind: 0, seed: 0.3, lit: 1 }); K.bar(K.b, u - w / 2, dh, u + w / 2, dh + 0.07, z, z + 0.1, c); K.bar(K.b, u - w / 2, vTop - 0.06, u + w / 2, vTop, z, z + 0.08, c); if (two) K.bar(K.b, u - 0.03, dh, u + 0.03, vTop, z, z + 0.07, c); }
    this.U('step', u, 0, 0, w + 0.35, 0, 0xefdccb); if (this.B.baseY === undefined) { const p = new THREE.Vector3(u, 0, 0.6).applyMatrix4(K.M); if (WXF.m) p.applyMatrix4(WXF.m); const n = new THREE.Vector3(0, 0, 1).transformDirection(K.M); if (WXF.m) n.transformDirection(WXF.m); FACE.doors.push([p.x, p.z, n.x, n.z]); }
  }
  shopBay(u, w, vTop, room) {
    const { K, S } = this, v = 0.46, H = { u, v, w, h: vTop - v, d: 0.2 }, X = WXF.m, n = w > 4.4 ? 2 : 1; K.holes.push(H); K.r.pane(u - w / 2, v, u + w / 2, vTop, -0.185, { type: room, w: w + 1.2, h: Math.max(3, vTop + 0.25), d: 4.6, y: v, kind: 0, seed: this.R(), lit: 1 });
    recordShopWin(X ? X.clone().multiply(K.M) : K.M, u, w - 0.1, v, vTop); for (let i = 0; i < n; i++) this.U('shop', u + (i - (n - 1) / 2) * w / n, v, 0, w / n, H.h, S.shopF || S.frame); this.U('tiles', u, 0.06, 0, w, 0, S.tile || (S.tile = this.R.pick([S.acc, 0x3fa8a8, 0xffffff, S.trim, 0xe8856f])));
  }
  // полоса по фасаду, не заходящая в проёмы, которые идут от земли
  strip(v0, v1, dep, col) { const b = this.K.b, H = this.K.holes.filter(h => h.v < v1 - 0.01 && h.v + h.h > v0 + 0.01).map(h => [h.u - h.w / 2, h.u + h.w / 2]).sort((a, c) => a[0] - c[0]); let x = this.e0; for (const [p, q] of H) { if (p > x + 0.02) this.K.bar(b, x, v0, p, v1, 0, dep, col, 23); x = Math.max(x, q); } if (x < this.e1 - 0.02) this.K.bar(b, x, v0, this.e1, v1, 0, dep, col, 23); }
  belt(v, col, big) { const { K, e0, e1 } = this, b = K.b; K.bar(b, e0, v, e1, v + 0.16, 0, 0.1, col, 23); K.bar(b, e0, v + 0.16, e1, v + 0.22, 0, big ? 0.2 : 0.15, col, 31); }
  // стена: первый этаж может быть из другого материала; когда проёмы собраны
  close() { const { K, S, B, e0, e1 } = this, g = B.gh, H = K.holes, two = S.gwall || S.gpat !== S.pat; FACE.holes += H.length; if (two && B.Hw > g + 0.5) { K.pat = S.gpat; K.wall(e0, B.v0, e1, g, H.filter(h => h.v < g), S.gwall || S.wall); K.pat = S.pat; K.wall(e0, g, e1, B.Hw, H.filter(h => h.v >= g), S.wall); } else { K.pat = two ? S.gpat : S.pat; K.wall(e0, B.v0, e1, B.Hw, H, (two && S.gwall) || S.wall); } K.pat = 0; for (const f of K._l) f(); K.off(); }
}

// какое окно в пролёте k этажа f (по облику и рисунку дома v)
function pick(F, k, f, nb, top) {
  const S = F.S, R = F.R, v = S.v, bal = F.B.balcony !== false, mid = nb % 2 && k === (nb - 1) / 2, r = R();
  switch (S.id) {
    case 'town': return v === 1 && top ? ['arch', {}] : v === 2 ? ['tri', { casing: true }] : v === 3 && mid && bal ? ['fr', { bal: 'juliet' }] : ['sash', { ac: r < 0.1 }];
    case 'dock': return ['steel', { ac: r < 0.14 }];
    case 'havana': return v === 0 && bal ? ['fr', { bal: 'juliet', shut: true }] : v === 1 ? (k % 2 === 0 && bal ? ['fr', { bal: 'balB', shut: true }] : ['arch', { box: r < 0.4 }]) : v === 2 ? ['cas', { casing: true, pedi: true, shut: true, box: r < 0.35 }] : mid && bal ? ['fr', { bal: 'balB' }] : ['cas', { casing: true, shut: r < 0.7, box: r > 0.6, ac: r > 0.4 && r < 0.5 }];
    case 'mission': return v === 0 ? ['arch', { box: r < 0.4 }] : v === 1 && k % 2 === 0 && bal ? ['fr', { bal: 'balB', shut: r < 0.6 }] : v === 3 && mid && bal ? ['fr', { bal: 'balB' }] : ['cas', { shut: r < 0.75, box: r < 0.4, casing: v === 2 }];
    case 'victor': return ['sash', { pedi: v < 2 || k % 2 === 0 }];
    case 'boutique': return v === 0 ? ['tri', { casing: true, box: r < 0.35 }] : v === 1 && bal ? ['fr', { bal: 'juliet' }] : v === 2 ? ['arch', { box: r < 0.5 }] : ['cas', { casing: true, shut: r < 0.5, box: r > 0.55 }];
    default: return v === 0 ? ['bar3', { brow: true }] : v === 1 ? (k % 2 === 0 && bal ? ['fr', { bal: S.k < 0.5 ? 'balT' : 'balS' }] : ['bar3', {}]) : v === 2 ? ['tri', { brow: true, box: r < 0.25 }] : mid && bal ? ['fr', { bal: 'balS' }] : (k + f) % 3 === 0 && nb > 2 ? ['round', {}] : ['cas', { brow: r < 0.6, shut: r > 0.7, box: r > 0.8 }];
  }
}
// эркер: три грани с окнами на все верхние этажи
function bayWindow(F, u, vb, v1) {
  const { K, S, B } = F, P = [[u - 1.32, 0], [u - 0.78, 0.72], [u + 0.78, 0.72], [u + 1.32, 0]], v0 = vb + 0.12, M0 = K.M, hold = K.holes;
  for (let i = 0; i < 3; i++) { const [a, n0] = P[i], [c, n1] = P[i + 1], len = Math.hypot(c - a, n1 - n0), L = new THREE.Matrix4().makeRotationY(Math.atan2(-(n1 - n0), c - a)).setPosition(a, 0, n0); K.b.push(L); K.f.push(L); K.r.push(L); K.M = M0.clone().multiply(L); K.holes = [];
    const w = i === 1 ? 1.1 : 0.62; for (let f = 1; f < B.floors; f++) { const y = B.gh + (f - 1) * B.fh + 0.75, H = { u: len / 2, v: y, w, h: 1.9, d: 0.16 }; K.holes.push(H); F.glass(H); F.U('sash', len / 2, y, 0.06, w, 0, S.frame); F.U('casing', len / 2, y, 0, w, 1.9, S.trim); F.U('sill', len / 2, y, 0, w, 0, S.trim); }
    K.pat = S.pat; K.wall(0, v0, len, v1, K.holes, S.wall); K.pat = 0; for (let f = 1; f < B.floors; f++) K.bar(K.b, 0, B.gh + (f - 1) * B.fh + 0.42, len, B.gh + (f - 1) * B.fh + 0.54, 0, 0.05, S.trim, 20); K.bar(K.b, 0, v1 - 0.3, len, v1, 0, 0.09, S.trim, 20); K.b.pop(); K.f.pop(); K.r.pop(); }
  K.M = M0; K.holes = hold; const Q = P.map(([a, n]) => [u + (a - u) * 1.12, n ? n + 0.14 : 0]); K.slab(K.b, Q, v1, v1 + 0.12, S.trim, { bevel: 0.04 }); K.slab(K.b, P.map(([a, n]) => [u + (a - u) * 1.05, n ? n + 0.05 : 0]), v0 - 0.12, v0, S.trim, { bevel: 0.04 }); K.slab(K.b, P.map(([a, n]) => [u + (a - u) * 0.72, n * 0.6]), v0 - 0.42, v0 - 0.12, shade(S.wall, 0.92), { bevel: 0.2, top: false });
}

// ---------- фасад с входом ----------
export function front(world, K, B, M, e0, e1, rec) {
  const F = new Face(world, K, B, M, e0, e1), { S, R, gh, fh, floors, Hw } = B, tr = S.trim; if (!rec) return rear(world, K, B, M, e1, B.R, { n: 0 }, e0, F);
  const { u0, u1, nb, bw, doorBay } = rec, uc = (u0 + u1) / 2, Wd = u1 - u0, vTop = Math.min(3.05, gh - 0.9), up = floors > 1, low = B.baseY !== undefined;
  if (rec.shop) {
    const room = roomOf(rec.name); for (let k = 0; k < nb; k++) { const u = u0 + (k + 0.5) * bw; if (k === doorBay) { F.door(u, 1.9, vTop, true, room); if (!low && rec.name) { const q = FACE.list[FACE.list.length - 1], D = FACE.doors[FACE.doors.length - 1]; FACE.shops.push({ name: rec.name, x: D[0], z: D[1], nx: D[2], nz: D[3], rect: q.rect, north: q.north, side: rec.side, u, e0, e1, m: WXF.m ? WXF.m.elements.slice() : null, Hw, wall: S.wall }); } } /* дверь лавки — для этапа 29 */ else F.shopBay(u, bw - (S.pier ? 0.8 : 0.7), vTop, room); }
    if (S.pier) for (let k = 0; k <= nb; k++) { const u = u0 + k * bw, a = Math.max(e0, u - 0.2), c = Math.min(e1, u + 0.2); K.bar(K.b, a, 0, c, gh - 0.18, 0, 0.1, shade(S.gwall || S.wall, 1.04), 23); K.bar(K.b, a - 0.03, 0, c + 0.03, 0.4, 0, 0.14, S.base, 23); K.bar(K.b, a - 0.03, gh - 0.42, c + 0.03, gh - 0.24, 0, 0.15, tr, 31); }
    F.strip(0, 0.4, 0.05, S.base);
    const dep = rec.side === 'S' ? 1.1 : 1.35, kind = rec.kind; const cA = rec.awn ? rec.awn[0] : S.acc, cB = rec.awn ? rec.awn[1] : 0xfff6ea;
    if (rec.awn && kind === 0 && S.id !== 'dock') awning2(world, K.M, uc, vTop + 0.32, Wd - 0.4, dep, cA, cB);
    else if (rec.awn && kind === 1 && S.id !== 'dock') for (let k = 0; k < nb; k++) awning2(world, K.M, u0 + (k + 0.5) * bw, vTop + 0.32, bw - 0.55, dep - 0.1, cA, cB);
    else if (S.id === 'dock' || S.id === 'town') { const n = Math.max(1, Math.round(Wd / 4.4)); for (let i = 0; i < n; i++) F.U('canopy', u0 + (i + 0.5) * Wd / n, vTop + 0.12, 0, Wd / n, 0, S.id === 'town' ? shade(S.frame, 1.1) : 0xb8c0c4); }
    else { const P = K.lip(u0, u1, 0.85, 0.42, 5); K.slab(K.b, P, vTop + 0.13, vTop + 0.3, tr, { bevel: 0.05 }); K.bar(K.b, u0 + 0.05, vTop + 0.3, u1 - 0.05, vTop + 0.35, 0, 0.07, S.acc); if (S.neon) K.neonPath(K.lip(u0 - 0.02, u1 + 0.02, 0.88, 0.44, 5), vTop + 0.22, S.neon); }
    if (rec.name) { // щит вывески: рамка, над ним — лампы на дугах или неоновый кант
      const w = rec.sw, h = rec.sh, v = rec.sv, a = uc - w / 2 - 0.1, c = uc + w / 2 + 0.1; K.bar(K.b, a, v - 0.06, c, v + h + 0.06, 0, 0.12, shade(tr, 0.92)); for (const [p, q, x, y] of [[a - 0.05, v - 0.11, c + 0.05, v - 0.04], [a - 0.05, v + h + 0.04, c + 0.05, v + h + 0.11], [a - 0.05, v - 0.04, a + 0.03, v + h + 0.04], [c - 0.03, v - 0.04, c + 0.05, v + h + 0.04]]) K.bar(K.b, p, q, x, y, 0, 0.17, S.acc, 31);
      if (S.goose) { const n = Math.max(2, Math.round(w / 1.6)); for (let i = 0; i < n; i++) F.U('goose', uc + (i - (n - 1) / 2) * w / n, Math.min(v + h - 0.02, gh - 0.5), 0.1, 0, 0, S.goose); } else if (S.neon && v + h + 0.2 < gh) K.tubeN(a, v + h + 0.16, c, v + h + 0.16, 0.12, S.neon);
    }
  } else {
    const gate = S.id === 'dock' && !low; for (let k = 0; k < nb; k++) { const u = u0 + (k + 0.5) * bw;
      if (k === doorBay && rec.entry) { const two = S.v % 2 === 0 && bw > 3; F.door(u, two ? 1.7 : 1.1, two ? Math.min(2.95, gh - 0.5) : 2.35, two, ROOM.lobby); if (S.id === 'victor' || S.id === 'havana') F.U('pedi', u, two ? Math.min(3.05, gh - 0.5) : 2.5, 0, two ? 2.1 : 1.5, 0, tr); else F.U('brow', u, two ? Math.min(3.02, gh - 0.45) : 2.55, 0, two ? 2.9 : 2.2, 0, tr, 1.6); for (const s of [-1, 1]) F.U('sconce', u + s * (two ? 1.2 : 0.95), 1.95); }
      else if (gate && (k + S.v) % 2 === 0 && bw > 3.2) { const w = Math.min(3.4, bw - 0.6), h = Math.min(3.1, gh - 0.4); K.holes.push({ u, v: 0, w, h, d: 0.22, open: true }); F.U('gate', u, 0, 0, w, h, R.pick([0x8fa8a8, 0xd8a050, 0xc86a50, 0x6f94a8])); }
      else { const [kd, o] = low ? ['cas', {}] : pick(F, k, 0, nb, false); F.win(kd === 'fr' || kd === 'round' || kd === 'bar3' ? 'cas' : kd, u, low ? 0 : 0.3, bw, { ...o, bal: 0, pedi: false, ac: false, h: kd === 'arch' ? undefined : 1.55 }); } }
    F.strip(0, 0.42, 0.08, S.base);
  }
  // верхние этажи; у дощатых домов — эркеры через пролёт
  if (up || rec.shop) F.belt(gh - 0.2, tr, S.cor === COR.big);
  const bays = S.id === 'victor' && up && bw > 3.3; for (let f = 1; f < floors; f++) { const vb = gh + (f - 1) * fh; for (let k = 0; k < nb; k++) { if (bays && k % 2 === 0) continue; const [kd, o] = pick(F, k, f, nb, f === floors - 1); F.win(kd, u0 + (k + 0.5) * bw, vb, bw, o); } if (f < floors - 1) F.belt(vb + fh - 0.16, tr); }
  if (bays) for (let k = 0; k < nb; k += 2) bayWindow(F, u0 + (k + 0.5) * bw, gh, Hw - 0.35);
  if (up && S.id === 'town') for (let k = 0; k <= nb; k++) { const u = u0 + k * bw; K.bar(K.b, Math.max(e0, u - 0.17), gh + 0.04, Math.min(e1, u + 0.17), Hw - 0.3, 0, 0.09, S.pat ? shade(S.wall, 1.06) : tr, 19); }
  if (S.quoin && !low) for (const [u, s] of [[e0, 1], [e1, -1]]) { if (B.rnd && u === (rec.side === 'S' ? e1 : e0)) continue; const n = Math.max(1, Math.round((Hw - 0.4) / 3)); for (let i = 0; i < n; i++) F.U('quoin', u + s * 0.27, i * (Hw - 0.4) / n, 0, 0, (Hw - 0.4) / n, tr); }
  if (S.dent && Wd > 2) { const n = Math.round((e1 - e0) / 1.2), w = (e1 - e0) / n, y = Hw - (B.roof === 'flat' ? S.cor === COR.big ? 0.68 : 0.58 : 0.34); for (let i = 0; i < n; i++) F.U('dent', e0 + (i + 0.5) * w, y, 0, w, 0, tr); }
  if (rec.stripes && (S.id === 'deco' || S.id === 'boutique')) { const y = Hw - (B.roof === 'flat' ? 0.66 : 0.55); if (S.v === 3 && floors > 1 && Wd > 6) K.frieze(e0 + 0.2, e1 - 0.2, y - 0.16, 0.34, S.k < 0.3 ? 'fan' : 'zig', S.acc, tr); else for (let i = 0; i < 3; i++) K.bar(K.b, e0, y - i * 0.15, e1, y - i * 0.15 + 0.07, 0, 0.05, i === 1 ? tr : S.acc, 23); }
  if (!low) F.U('pipe', rec.side === 'S' ? e0 + 0.16 : e1 - 0.16, 0.1, 0, 0, Hw - 0.5, S.pat ? 0x6a6268 : shade(S.wall, 0.86));
  if (rec.boug) bougainvillea(K.b, rec.boug[0], rec.boug[1], 0.35, rec.boug[2], rec.boug[3], 0.7, rec.boug[4], { hang: rec.boug[5] });
  if (B.roof === 'flat' && !low && !B.rnd && (S.id === 'deco' || S.id === 'boutique') && S.v !== 2 && e1 - e0 > 7) K.parapet(e0, e1, Hw, S.v === 0 ? [[0, 1, 0.56], [0.22, 0.78, 0.95], [0.36, 0.64, 1.35]] : S.v === 1 ? [[0, 1, 0.56], [0.3, 0.7, 1.0]] : [[0, 1, 0.56], [0, 0.16, 0.95], [0.84, 1, 0.95]], S.wall, tr);
  F.close();
}
// задняя или боковая стена: окна проще — рама, подоконник, комната; пролёты те же, что у пожарных лестниц (backKit)
export function rear(world, K, B, M, len, Rb, BACKWIN, e0 = 0, F = new Face(world, K, B, M, e0, len)) {
  const { S, gh, fh, floors } = B, u0 = e0 + 0.3, Wd = len - e0 - 0.6, nb = Math.max(1, Math.round(Wd / 4.3)), bw = Wd / nb, ww = Math.min(bw - 1.5, 1.5), ground = B.baseY === undefined, kd = S.id === 'dock' ? 'steel' : S.id === 'town' || S.id === 'victor' ? 'sash' : 'cas';
  if (Wd >= 2.4 && ww >= 0.7) for (let f = 0; f < floors; f++) { const low = f === 0 && ground, v = f === 0 ? (ground ? 1.2 : 0.95) : gh + (f - 1) * fh + 0.95, h = low ? Math.min(1.4, gh - 2.1) : Math.min(1.6, (f === 0 ? gh : fh) - 1.3); if (h < 0.8) continue;
    for (let k = 0; k < nb; k++) { if (low && Rb() < 0.25) continue; Rb(); const u = u0 + (k + 0.5) * bw, H = { u, v, w: ww, h, d: 0.22 }; K.holes.push(H); F.glass(H); F.U(kd, u, v, 0, ww, h, S.frame); F.U('sill', u, v, 0, ww, 0, S.trim); BACKWIN.n++; } }
  for (let f = 1; f < floors; f++) K.bar(K.b, e0, gh + (f - 1) * fh - 0.12, len, gh + (f - 1) * fh + 0.02, 0, 0.06, S.trim, 23);
  F.close();
}
// скруглённый угол: гладкая дуга стены и ленточные окна с настоящей глубиной
export function corner(world, K, B, cx, cz, r) {
  const { S, gh, fh, floors, y0, Hw } = B, b = K.b, N = r > 3 ? 8 : 6, q = PI / 2 / N, A = Array.from({ length: N + 1 }, (_, i) => i * q);
  const arc = (rr, ya, yb, col, pat = 0) => { for (let i = 0; i < N; i++) { const V = (a, y) => b.v(cx + Math.cos(a) * rr, y, cz + Math.sin(a) * rr, Math.cos(a), 0, Math.sin(a), col, undefined, pat || undefined), a = A[i], e = A[i + 1]; V(e, ya); V(a, ya); V(a, yb); V(e, ya); V(a, yb); V(e, yb); } };
  const flat = (ra, rb, y, up, col) => { for (let i = 0; i < N; i++) { const V = (a, rr) => b.v(cx + Math.cos(a) * rr, y, cz + Math.sin(a) * rr, 0, up, 0, col), a = A[i], e = A[i + 1], L = up > 0 ? [[a, ra], [e, rb], [a, rb], [a, ra], [e, ra], [e, rb]] : [[a, ra], [a, rb], [e, rb], [a, ra], [e, rb], [e, ra]]; for (const [t, k] of L) V(t, k); } };
  const dep = 0.18, wallAt = (ya, yb) => { const g = y0 + gh, two = S.gwall || S.gpat !== S.pat, c0 = two && S.gwall || S.wall; if (yb <= g + 0.01) arc(r, ya, yb, c0, two ? S.gpat : S.pat); else if (ya >= g - 0.01) arc(r, ya, yb, S.wall, S.pat); else { arc(r, ya, g, c0, two ? S.gpat : S.pat); arc(r, g, yb, S.wall, S.pat); } }; let y = y0 + B.v0;
  for (let f = 0; f < floors; f++) { const v0 = y0 + (f === 0 ? 0.5 : gh + (f - 1) * fh + 0.92), v1 = y0 + (f === 0 ? Math.min(3.05, gh - 0.9) : gh + (f - 1) * fh + 2.52); wallAt(y, v0); y = v1; flat(r - dep, r, v0, 1, shade(S.trim, 0.95)); flat(r - dep, r, v1, -1, shade(S.wall, 0.62)); const seed = B.R(), type = f ? 5 + (B.R() * 3 | 0) : ROOM.surf, c = 2 * (r - dep) * Math.sin(q / 2), rc = (r - dep) * Math.cos(q / 2);
    for (let i = 0; i < N; i++) { const m = (A[i] + A[i + 1]) / 2, L = new THREE.Matrix4().makeRotationY(PI / 2 - m).setPosition(cx + Math.cos(m) * rc, 0, cz + Math.sin(m) * rc); K.r.push(L); K.r.pane(-c / 2, v0, c / 2, v1, 0, { type, w: 4.2, h: f ? 2.75 : 3.2, d: 4, x: 0.3 + (N - 1 - i) * 0.42, y: f ? 0.85 : 0.5, kind: f ? 1 : 0, seed, lit: 1 }); K.r.pop(); unit(world, L, 'rib', 0, v0, 0, c + 0.01, v1 - v0, f ? S.frame : S.shopF || S.frame); }
    b.cyl(cx, v0 - 0.13, cz, r + 0.09, r + 0.13, 0.13, N, S.trim, { a0: 0, a1: PI / 2, cap: true }); b.cyl(cx, v1, cz, r + 0.09, r + 0.09, 0.1, N, S.trim, { a0: 0, a1: PI / 2, cap: true }); if (f) { b.cyl(cx, v1 + 0.16, cz, r + 0.42, r + 0.42, 0.12, N, S.trim, { a0: 0, a1: PI / 2, cap: true }); flat(r, r + 0.42, v1 + 0.16, -1, shade(S.trim, 0.72)); } if (f && f < floors) b.cyl(cx, y0 + gh + (f - 1) * fh - 0.2, cz, r + 0.12, r + 0.12, 0.22, N, S.trim, { a0: 0, a1: PI / 2, cap: true }); }
  if (floors < 2) void 0; wallAt(y, y0 + Hw); arc(r + 0.05, y0, y0 + 0.4, S.base);
  if (S.id === 'deco' || S.id === 'boutique') for (let i = 0; i < 3; i++) arc(r + 0.05, y0 + Hw - (B.roof === 'flat' ? 0.66 : 0.55) - i * 0.15, y0 + Hw - (B.roof === 'flat' ? 0.66 : 0.55) - i * 0.15 + 0.07, i === 1 ? S.trim : S.acc);
  const v = y0 + Math.min(3.05, gh - 0.9) + 0.13; b.cyl(cx, v, cz, r + 0.85, r + 0.85, 0.17, N, S.trim, { a0: 0, a1: PI / 2, cap: true }); flat(r, r + 0.85, v, -1, shade(S.trim, 0.72)); // козырёк над витриной угла
}
// карниз по контуру плоской крыши; со скруглённым углом — по дуге
export function crownLine(b, B, x0, z0, x1, z1, rnd, H, ph) {
  const S = B.S, P = [[x0, z1]]; if (rnd) { const N = 8; for (let i = N; i >= 0; i--) { const a = i / N * PI / 2; P.push([x1 - rnd + Math.cos(a) * rnd, z1 - rnd + Math.sin(a) * rnd]); } } else P.push([x1, z1]); P.push([x1, z0], [x0, z0]);
  const c = S.cor, h = c[c.length - 1][1]; cornice(b, P, H - h, c, S.trim); for (let i = 0; i < P.length; i++) { const a = P[i], q = P[(i + 1) % P.length]; b.quad([a[0], H, a[1]], [q[0], H, q[1]], [q[0], H + ph, q[1]], [a[0], H + ph, a[1]], S.wall); } // наружная сторона парапета
}
export function faces(world, x0, z0, x1, z1, y0, o, C0, rec, BACKWIN) {
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, S = lookOf(cx, cz, o, C0), K = new Kit(world, cx, cz, (o.seed || 1) * 3 + 11), rnd = o.round || 0, W = x1 - x0, D = z1 - z0;
  const B = { S, R: rng((o.seed || 1) * 5 + 7), gh: rec.gh, fh: rec.fh, floors: rec.floors, Hw: rec.Hw, y0, rnd, baseY: o.baseY, v0: o.baseY !== undefined ? 0 : -0.3, balcony: o.balcony, roof: o.roof || 'flat' }; FACE.n++; if (o.baseY === undefined) { const e = WXF.m && WXF.m.elements, q = { id: S.id, v: S.v, rect: [x0, z0, x1, z1], S: !!rec.S, E: !!rec.E }, X = (u, w) => e ? [e[0] * u + e[8] * w + e[12], e[2] * u + e[10] * w + e[14]] : [u, w]; q.front = X(cx, z1); q.n = e ? [e[8], e[10]] : [0, 1]; q.north = !!e; FACE.list.push(q); } FACE.by[S.id] = (FACE.by[S.id] || 0) + 1;
  const T = (x, z, a) => { const m = new THREE.Matrix4().makeRotationY(a); m.setPosition(x, y0, z); return m; };
  front(world, K, B, T(x0, z1, 0), 0, W - rnd, rec.S); front(world, K, B, T(x1, z1, PI / 2), rnd, D, rec.E); if (rnd) corner(world, K, B, x1 - rnd, z1 - rnd, rnd);
  const Rb = rng((o.seed || 1) * 7 + 13); rear(world, K, B, T(x1, z0, PI), W, Rb, BACKWIN); rear(world, K, B, T(x0, z0, -PI / 2), D, Rb, BACKWIN); return { B, S, K };
}
