// Украшения мест: неон, вывески, прилавки, гирлянды, пристройки (перенесено из «Такси», landmarks.js).
import * as THREE from 'three';
import { C } from './config.js';
import { CURB, addRect, addCircle } from './map.js';
import { rng, shade, mixc, roundRect, wetLight } from './geom.js';
import { building, frameS, frameE, glass, win, door, awning, signQuad, flatRoof, roofStuff, porthole, FF } from './buildings.js';
import { PROTO, GW, GN, GL, billboard, halo, glowQuad, pool, bougainvillea, crate, lifebuoy, umbrella, fruitTray, BR, BU } from './props.js';
import { lampAt, chainPosts, palmPit } from './street.js';
import { gardenStrip } from './city.js';
import { placeModel } from './sites.js';
import { MODELS } from './models.js';
import { flat } from './ground.js';

// ---------- помощники ----------
export function neonOn(ch, M, def, u, v, h, n = 0.2) {
  const w = h * def.asp;
  for (const [tb, r, dn] of [[ch.nglow, def.glow, -0.03], [ch.neon, def.core, 0]]) {
    tb.setM(M); tb.sprite([u - w / 2, v, n + dn], [u + w / 2, v, n + dn], [u + w / 2, v + h, n + dn], [u - w / 2, v + h, n + dn], r); tb.setM(null);
  }
  { const e = M.elements, y = v + h / 2; wetLight(e[0] * u + e[4] * y + e[8] * n + e[12], e[1] * u + e[5] * y + e[9] * n + e[13], e[2] * u + e[6] * y + e[10] * n + e[14], Math.min(4, w * 0.5), neonHex(def)); }
  return w;
}
export const ART = {};
// неон лицом к камере; back — тёмный щит позади (чтобы читалось и днём)
export function neonBB(ch, def, x, y, z, h, back = true) {
  if (back && ART.panel) {
    const w = h * def.asp * 0.5 * 0.9, r = BR, u = BU, y0 = h * 0.2, y1 = h * 0.8, tb = ch.neon, bx = x - u[0] * 0.02, bz = z - u[2] * 0.02;
    tb.sprite([bx - r[0] * w + u[0] * y0, y + u[1] * y0, bz - r[2] * w + u[2] * y0], [bx + r[0] * w + u[0] * y0, y + u[1] * y0, bz + r[2] * w + u[2] * y0], [bx + r[0] * w + u[0] * y1, y + u[1] * y1, bz + r[2] * w + u[2] * y1], [bx - r[0] * w + u[0] * y1, y + u[1] * y1, bz - r[2] * w + u[2] * y1], ART.panel);
  }
  billboard(ch.nglow, def.glow, x, y, z, h); billboard(ch.neon, def.core, x, y, z, h);
  wetLight(x, y + h * 0.5, z, Math.min(4, h * def.asp * 0.4), neonHex(def));
}
// цвет отражения вывески: её собственный цвет, приглушённый
function neonHex(def) { const c = parseInt(String(def.color || '#ff5fa2').slice(1), 16) || 0xff5fa2; return ((c >> 16 & 255) * 0.6 << 16) | ((c >> 8 & 255) * 0.6 << 8) | ((c & 255) * 0.6 | 0); }
export function letters(atlas, text, o = {}) { return atlas.board(text, { px: 84, ls: 4, fg: '#fff3dc', stroke: '#4a2238', sw: 9, padX: 14, padY: 6, ...o }); }
function stripes3(b, uc, Wd, top, cA, cB, n = 0.04) { for (let i = 0; i < 3; i++) b.box(uc, top - 0.3 - i * 0.3, n, Wd, 0.2, 0.06, i === 1 ? cB : cA, { f: FF }); }
// стойка с канатом (красная дорожка)
function stanchion(b, x, z, col = 0xf2d27a) { b.cyl(x, CURB, z, 0.16, 0.14, 0.05, 8, col); b.cyl(x, CURB + 0.05, z, 0.04, 0.04, 0.95, 6, col, { cap: false }); b.ball(x, CURB + 1.04, z, 0.08, 0.08, 0.08, col, { ws: 6, hs: 4 }); }
function rope(b, x0, z0, x1, z1, col = 0xc8202a) { const pts = []; for (let k = 0; k <= 5; k++) { const t = k / 5; pts.push([x0 + (x1 - x0) * t, CURB + 0.92 - Math.sin(Math.PI * t) * 0.22, z0 + (z1 - z0) * t]); } b.tube(pts, 0.035, 4, col); }
// мопед
function scooter(b, x, y, z, ry, col = 0x8fd9bb) {
  b.at(x, y, z, ry);
  for (const zz of [-0.6, 0.6]) { b.push(new THREE.Matrix4().makeRotationZ(Math.PI / 2)); b.cyl(0.24, -0.06, zz, 0.24, 0.24, 0.12, 10, C.tire, { bot: true }); b.pop(); }
  b.box(0, 0.24, -0.25, 0.42, 0.42, 0.95, col, { f: 63 }); b.ball(0, 0.62, -0.5, 0.2, 0.14, 0.32, col, { ws: 8, hs: 4 });
  b.box(0, 0.7, -0.3, 0.3, 0.1, 0.66, 0x5a3a44, { f: 63 });
  b.box(0, 0.2, 0.2, 0.34, 0.06, 0.4, shade(col, 0.85), { f: 63 });
  b.box(0, 0.24, 0.48, 0.46, 0.7, 0.07, col, { f: 63 }); b.box(0, 0.94, 0.48, 0.3, 0.16, 0.1, 0xfff6ea, { f: 63, g: GL(0.6) });
  b.box(0, 1.02, 0.4, 0.62, 0.05, 0.05, C.chrome, { f: 63 }); b.box(0, 0.5, 0.56, 0.2, 0.1, 0.12, col, { f: 63 });
  b.pop();
}
// силуэт человека за стеклом (плоский)
export function bust(b, u, v, n, skin = 0xd9a07a, shirt = 0xfff6ea, hair = 0x3a2a24, hat = 0) {
  b.box(u, v, n, 0.56, 0.42, 0.01, shirt, { f: 16 }); b.box(u, v + 0.42, n, 0.14, 0.08, 0.01, skin, { f: 16 });
  b.box(u, v + 0.5, n, 0.26, 0.28, 0.01, skin, { f: 16 }); b.box(u, v + 0.72, n, 0.28, 0.09, 0.01, hair, { f: 16 });
  if (hat) { b.box(u, v + 0.78, n, 0.3, 0.1, 0.01, hat, { f: 16 }); b.box(u + 0.08, v + 0.76, n, 0.36, 0.04, 0.01, hat, { f: 16 }); }
}
export { scooter, stanchion, rope, stringLights, marketStall };

// ---------- картинки для атласа ----------
function drawPoster(g, w, h, k) {
  const gr = g.createLinearGradient(0, 0, 0, h);
  const P = [['#3a1c5a', '#ff5a8a', '#ffb84a'], ['#1f4a6a', '#ff8a5a', '#ffe08a'], ['#5a1c3a', '#ff7a4a', '#ffd06a']][k % 3];
  gr.addColorStop(0, P[0]); gr.addColorStop(0.55, P[1]); gr.addColorStop(1, P[2]); g.fillStyle = gr; g.fillRect(0, 0, w, h);
  g.fillStyle = '#fff3c0'; g.beginPath(); g.arc(w * 0.5, h * 0.56, w * 0.24, 0, 7); g.fill();
  g.fillStyle = '#2a1230'; g.fillRect(0, h * 0.72, w, h * 0.28);
  g.strokeStyle = '#2a1230'; g.lineWidth = w * 0.035; g.beginPath(); g.moveTo(w * 0.3, h * 0.75); g.quadraticCurveTo(w * 0.36, h * 0.5, w * 0.3, h * 0.3); g.stroke();
  for (let i = 0; i < 6; i++) { const a = -2.6 + i * 0.75; g.beginPath(); g.moveTo(w * 0.3, h * 0.3); g.quadraticCurveTo(w * 0.3 + Math.cos(a) * w * 0.16, h * 0.3 + Math.sin(a) * w * 0.2 - 4, w * 0.3 + Math.cos(a) * w * 0.28, h * 0.3 + Math.sin(a) * w * 0.2 + w * 0.12); g.stroke(); }
  g.fillStyle = '#fff3dc'; g.fillRect(w * 0.14, h * 0.8, w * 0.72, h * 0.055); g.fillRect(w * 0.26, h * 0.89, w * 0.48, h * 0.03);
  g.strokeStyle = '#f2d27a'; g.lineWidth = 6; g.strokeRect(3, 3, w - 6, h - 6);
}

export function makeArt(atlas) {
  const A = {};
  A.panel = ART.panel = atlas.add(96, 48, (g, w, h) => { g.fillStyle = '#3a1c34'; g.beginPath(); g.roundRect ? g.roundRect(1, 1, w - 2, h - 2, 9) : g.rect(1, 1, w - 2, h - 2); g.fill(); g.strokeStyle = '#6a4a62'; g.lineWidth = 2; g.stroke(); });
  A.posters = [0, 1, 2].map(k => atlas.add(128, 190, (g, w, h) => drawPoster(g, w, h, k)));
  return A;
}

// ---------- пристройки и мелочи ----------
// простая пристройка к зданию-модели: коробка с плоской крышей, цоколем и полосой под карнизом;
// o.neon — цвета светящихся полос на южной и восточной стенах
export function annex(world, x0, z0, x1, z1, Hh, wall, o = {}) {
  const ch = world.at((x0 + x1) / 2, (z0 + z1) / 2), b = ch.main, cream = o.trim || 0xfff0d6;
  const pts = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
  b.poly(pts, CURB - 0.3, CURB + Hh, wall, { smooth: true, cap: false });
  addRect(x0, z0, x1, z1, 'b');
  flatRoof(b, pts, CURB + Hh, { cap: o.cap || cream, roof: o.roof || 0xc9b9a8, tb: ch.grain, ph: 0.45 });
  if (o.stuff !== false) roofStuff(ch, x0 + 1, z0 + 1, x1 - 1, z1 - 1, CURB + Hh, rng(o.seed || 7), {});
  for (const [M, L] of [[frameS(x0, z1), x1 - x0], [frameE(x1, z1), z1 - z0]]) {
    b.push(M);
    b.box(L / 2, 0, 0.05, L, 0.45, 0.1, shade(wall, 0.75), { f: FF });
    if (o.neon) o.neon.forEach((c, k) => b.box(L / 2, Hh - 0.4 - k * 0.45, 0.04, L - 0.6, 0.12, 0.08, c, { f: FF, g: GN(1) }));
    else b.box(L / 2, Hh - 0.5, 0.05, L, 0.22, 0.08, cream, { f: FF });
    b.pop();
  }
  return { ch, b, H: CURB + Hh };
}
// бельевая верёвка с простынями между двумя столбиками (вдоль X); простыни качаются на ветру
function clothesline(ch, xa, xb, z, y, R) {
  const b = ch.main;
  for (const x of [xa, xb]) { b.cyl(x, CURB, z, 0.05, 0.05, y - CURB + 0.12, 5, 0xfff0d6); b.box(x, y, z, 0.08, 0.06, 1.0, 0xfff0d6); addCircle(x, z, 0.12, 'post'); }
  for (const dz of [-0.4, 0.4]) {
    b.tube([[xa, y + 0.03, z + dz], [(xa + xb) / 2, y - 0.1, z + dz], [xb, y + 0.03, z + dz]], 0.012, 3, 0xe9e2d8);
    let x = xa + R.range(0.3, 0.8);
    while (x < xb - 1.6) {
      const wd = R.range(0.7, 1.5), h = R.range(0.8, 1.45), col = R.pick([0xfffaf0, 0xffd9e2, 0xc8f0e0, 0xfff0b8, 0xcfe4ff, 0xfffaf0]), zz = z + dz, y0 = y - 0.06;
      for (const n of [1, -1]) { // две стороны: простыню видно и спереди, и сзади
        const P4 = n > 0 ? [[x, y0], [x + wd, y0], [x + wd, y0 - h], [x, y0 - h]] : [[x + wd, y0], [x, y0], [x, y0 - h], [x + wd, y0 - h]];
        for (const k of [0, 1, 2, 0, 2, 3]) b.v(P4[k][0], P4[k][1], zz, 0, 0.3, n, col, 0, k >= 2 ? 0.5 : 0.03);
      }
      x += wd + R.range(0.15, 0.6);
    }
  }
}
// прилавок под полосатым навесом; M — его место: u — вдоль прилавка, n — к покупателю; kind: 'fish' — лёд и рыба, иначе — лотки с фруктами
function marketStall(ch, M, w, R, cA, cB, kind) {
  const b = ch.main, d = 1.9, hB = 2.95, hF = 2.45, post = 0xfff0d6;
  b.push(M);
  for (const u of [-w / 2 + 0.07, w / 2 - 0.07]) { b.box(u, 0, 0.07, 0.11, hB, 0.11, post); b.box(u, 0, d - 0.07, 0.11, hF, 0.11, post); }
  b.box(0, 0, 0.05, w - 0.25, 1.05, 0.07, shade(C.wood, 0.9));
  awning(b, 0, hB + 0.02, w + 0.5, d + 0.55, hB - hF + 0.18, cA, cB, { stripe: 0.62 });
  if (kind === 'fish') {
    b.box(0, 0, 1.15, w - 0.5, 0.85, 1.15, 0xe9d3c4, { top: 0xeaf6f8 }); b.box(0, 0.85, 1.15, w - 0.7, 0.06, 0.98, 0xf6fdff);
    const n = Math.round((w - 0.9) / 0.42);
    for (let i = 0; i < n; i++) for (let r = 0; r < 2; r++) b.ball(-(w - 0.9) / 2 + 0.2 + i * 0.42 + R.range(-0.05, 0.05), 0.95, 0.9 + r * 0.42, 0.17, 0.05, 0.07, R.pick([0xb9c9d2, 0xb9c9d2, 0x8fa9c0, 0xff9a8a, 0xffb07a, 0xd8e2e6]), { ws: 6, hs: 3 });
  } else {
    b.box(0, 0, 1.15, w - 0.5, 0.62, 1.15, shade(C.wood, 1.05), { top: shade(C.wood, 0.8) });
    const n = Math.max(2, Math.round((w - 0.7) / 0.95)), cols = [0xff8a3c, 0xffd23c, 0xe8404a, 0x8fd04a, 0xff6f91, 0xffb03c];
    for (let i = 0; i < n; i++) fruitTray(b, -(w - 0.7) / 2 + (i + 0.5) * (w - 0.7) / n, 0.62, 1.15, 0.8, 0.85, cols[(i + R.int(0, 5)) % 6], 0, R.int(1, 999));
  }
  b.ball(0, hF - 0.32, 1.0, 0.11, 0.11, 0.11, C.lamp, { ws: 6, hs: 4, g: GL(1) });
  b.pop();
  const p = new THREE.Vector3(0, hF - 0.32, 1.0).applyMatrix4(M), g = new THREE.Vector3(0, 0, 1.7).applyMatrix4(M);
  halo(ch.halo, p.x, p.y, p.z, 1.5, 0xffd9a0); pool(ch.halo, g.x, g.z, 6.5, 0x70481f);
}
// флажки-треугольники на шнуре между двумя стенами (этап 6, концепт 02): провисают посередине, цвета по кругу
export function bunting(ch, xa, za, xb, zb, y, R, sag = 0.7) {
  const b = ch.main, L = Math.hypot(xb - xa, zb - za), n = Math.max(6, Math.round(L / 0.62)), pts = [], cols = [0xff5a8a, 0xffd23c, 0x3fc9b8, 0xfff6ea, 0xff8a3c, 0x8a6cff];
  for (let i = 0; i <= n; i++) { const t = i / n; pts.push([xa + (xb - xa) * t, y - Math.sin(Math.PI * t) * sag, za + (zb - za) * t]); }
  b.tube(pts, 0.012, 3, 0xe9e2d8);
  const nx = -(zb - za) / L, nz = (xb - xa) / L, k0 = R.int(0, 5);
  for (let i = 0; i < n; i++) { const p = pts[i], q = pts[i + 1], c = cols[(i + k0) % 6], m = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2 - 0.36, (p[2] + q[2]) / 2];
    b.tri(p, q, m, c); b.tri(q, p, m, c); } // две стороны: флажок видно и с той, и с другой стороны
  void nx; void nz;
}
// гирлянда лампочек между двумя столбиками
function stringLights(ch, xa, za, xb, zb, y, R) {
  const b = ch.main, L = Math.hypot(xb - xa, zb - za), n = Math.max(4, Math.round(L / 0.95)), pts = [];
  for (const [x, z] of [[xa, za], [xb, zb]]) { b.cyl(x, CURB, z, 0.06, 0.05, y - CURB + 0.1, 6, 0x5a4a5a); addCircle(x, z, 0.14, 'post'); }
  for (let i = 0; i <= n; i++) { const t = i / n; pts.push([xa + (xb - xa) * t, y - Math.sin(Math.PI * t) * 0.55, za + (zb - za) * t]); }
  b.tube(pts, 0.018, 3, 0x4a3a44);
  const cols = [0xffe9a0, 0xffb0c8, 0xa8f0d0, 0xffe9a0];
  for (let i = 1; i < n; i++) { const q = pts[i]; b.ball(q[0], q[1] - 0.09, q[2], 0.085, 0.1, 0.085, cols[i % 4], { ws: 5, hs: 3, g: GL(1) }); if (i % 4 === 2) halo(ch.halo, q[0], q[1] - 0.09, q[2], 1.3, 0xd9b070); }
}
export { clothesline };
