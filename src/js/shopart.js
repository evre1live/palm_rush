// Рисунки для магазинов (этап 29): полы, плакаты, меню, неон и значки товаров. Всё рисуется кодом при первом входе в лавку.
import { canvasTex } from './gfx.js';
import { rng } from './geom.js';
import { tr } from './lang.js';

const PI = Math.PI, TAU = PI * 2;
const disc = (g, x, y, r, c) => { g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); };
const rr = (g, x, y, w, h, r, c) => { g.fillStyle = c; g.beginPath(); g.roundRect(x, y, w, h, r); g.fill(); };
const grad = (g, h, cols) => { const q = g.createLinearGradient(0, 0, 0, h); cols.forEach((c, i) => q.addColorStop(i / (cols.length - 1), c)); return q; };
const text = (g, s, x, y, px, col, font = '700 {}px Oswald, sans-serif', max) => { g.font = font.replace('{}', px); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = col; g.fillText(s, x, y, max); };
const palmSil = (g, x, y, h, c) => { g.strokeStyle = c; g.lineWidth = h * 0.05; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + h * 0.1, y - h * 0.5, x + h * 0.02, y - h); g.stroke(); g.lineWidth = h * 0.045; for (let i = 0; i < 7; i++) { const a = -PI * 0.05 - i * PI * 0.9 / 6; g.beginPath(); g.moveTo(x + h * 0.02, y - h); g.quadraticCurveTo(x + h * 0.02 + Math.cos(a) * h * 0.25, y - h + Math.sin(a) * h * 0.3, x + h * 0.02 + Math.cos(a) * h * 0.42, y - h + Math.sin(a) * h * 0.12 + h * 0.08); g.stroke(); } };

// ---------- полы: метр пола = px точек ----------
export function floorTex(kind, W, D) {
  const px = Math.min(110, 1024 / Math.max(W, D)), cw = Math.round(W * px), ch = Math.round(D * px);
  return canvasTex(cw, ch, (g) => {
    const R = rng(91 + kind.length * 7);
    const checker = (q, a, b, n = 0.05) => { for (let i = 0; i * q < W + q; i++) for (let k = 0; k * q < D + q; k++) { g.fillStyle = (i + k) % 2 ? a : b; g.fillRect(i * q * px, k * q * px, q * px + 1, q * px + 1); g.fillStyle = `rgba(${R() < 0.5 ? '255,255,255' : '60,30,60'},${R() * n})`; g.fillRect(i * q * px, k * q * px, q * px + 1, q * px + 1); } };
    const planks = (w, cols) => { for (let i = 0; i * w < W + w; i++) { let y = -R() * 1.8; while (y < D) { const l = 1.4 + R() * 1.4; g.fillStyle = cols[Math.floor(R() * cols.length)]; g.fillRect(i * w * px, y * px, w * px, l * px); g.strokeStyle = 'rgba(30,14,20,0.35)'; g.lineWidth = 1.4; g.strokeRect(i * w * px, y * px, w * px, l * px); g.strokeStyle = 'rgba(30,14,20,0.10)'; g.lineWidth = 1; for (let k = 0; k < 3; k++) { const x = (i + 0.2 + R() * 0.6) * w * px; g.beginPath(); g.moveTo(x, y * px); g.quadraticCurveTo(x + (R() - 0.5) * 6, (y + l / 2) * px, x, (y + l) * px); g.stroke(); } y += l; } } };
    const edge = (b, c) => { g.strokeStyle = c; g.lineWidth = b * px * 2; g.strokeRect(0, 0, cw, ch); };
    if (kind === 'cafe') { checker(0.62, '#f7efdc', '#8fd8c4'); edge(0.16, '#2f8f86'); }
    else if (kind === 'diner') { checker(0.55, '#fbf6ee', '#26202c'); edge(0.14, '#d9384a'); }
    else if (kind === 'vinyl') { // ковёр семидесятых: дуги
      g.fillStyle = '#5a2a4a'; g.fillRect(0, 0, cw, ch); const q = 1.1 * px; for (let k = -1; k < ch / q + 1; k++) for (let i = -1; i < cw / q + 1; i++) { const x = (i + (k & 1) * 0.5) * q, y = k * q; for (const [r, c] of [[0.5, '#e8703a'], [0.38, '#f6b84a'], [0.26, '#8a3a5a'], [0.13, '#f6e0b4']]) disc(g, x, y, r * q, c); } g.fillStyle = 'rgba(70,24,50,0.30)'; g.fillRect(0, 0, cw, ch); edge(0.12, '#3a1a34');
    } else if (kind === 'arcade') { // тёмный ковёр зала автоматов: неоновые зигзаги, кольца, звёзды
      g.fillStyle = '#1c1440'; g.fillRect(0, 0, cw, ch); const C = ['#ff4fa8', '#39e0e8', '#ffd84a', '#8a5cff', '#5cf08a'];
      for (let i = 0; i < W * D * 2.1; i++) { const x = R() * cw, y = R() * ch, s = (0.1 + R() * 0.16) * px, k = Math.floor(R() * 4); g.save(); g.translate(x, y); g.rotate(R() * TAU); g.strokeStyle = g.fillStyle = C[Math.floor(R() * 5)]; g.lineWidth = 0.035 * px; if (k === 0) { g.beginPath(); for (let j = 0; j < 5; j++) g.lineTo((j - 2) * s * 0.6, j % 2 ? s * 0.4 : -s * 0.4); g.stroke(); } else if (k === 1) { g.beginPath(); g.arc(0, 0, s * 0.6, 0, TAU); g.stroke(); } else if (k === 2) { g.beginPath(); g.moveTo(0, -s * 0.6); g.lineTo(s * 0.55, s * 0.4); g.lineTo(-s * 0.55, s * 0.4); g.closePath(); g.stroke(); } else disc(g, 0, 0, s * 0.2, g.fillStyle); g.restore(); }
    } else if (kind === 'wear') { // розовый мрамор плитами
      const q = 0.9; for (let i = 0; i * q < W; i++) for (let k = 0; k * q < D; k++) { const c = 232 + R() * 14; g.fillStyle = `rgb(${c + 6},${c - 14},${c - 6})`; g.fillRect(i * q * px, k * q * px, q * px, q * px); }
      for (let i = 0; i < 60; i++) { g.strokeStyle = `rgba(200,120,150,${0.1 + R() * 0.16})`; g.lineWidth = 0.6 + R() * 1.4; g.beginPath(); let x = R() * cw, y = R() * ch; g.moveTo(x, y); for (let k = 0; k < 6; k++) { x += (R() - 0.45) * 60; y += (R() - 0.5) * 50; g.lineTo(x, y); } g.stroke(); }
      g.strokeStyle = 'rgba(200,150,90,0.55)'; g.lineWidth = 1.5; for (let i = 1; i * q < W; i++) { g.beginPath(); g.moveTo(i * q * px, 0); g.lineTo(i * q * px, ch); g.stroke(); } for (let k = 1; k * q < D; k++) { g.beginPath(); g.moveTo(0, k * q * px); g.lineTo(cw, k * q * px); g.stroke(); }
    } else if (kind === 'guns') { planks(0.2, ['#7a4a2c', '#6c4026', '#855434', '#744628']); }
    else if (kind === 'bar') { planks(0.24, ['#4a2420', '#54291f', '#3f1f1e', '#5c3024']); }
    else if (kind === 'pharm') { checker(0.6, '#f6fbf8', '#dff0e8', 0.03); g.strokeStyle = 'rgba(120,170,150,0.35)'; g.lineWidth = 1; for (let i = 0; i * 0.6 < W; i++) { g.beginPath(); g.moveTo(i * 0.6 * px, 0); g.lineTo(i * 0.6 * px, ch); g.stroke(); } edge(0.14, '#38a878'); }
    else { // круглосуточный: терраццо
      g.fillStyle = '#e6dfd6'; g.fillRect(0, 0, cw, ch); const C = ['#c98a7a', '#8fa8a0', '#d9b070', '#a89ab0', '#f6f0e6']; for (let i = 0; i < W * D * 46; i++) { g.fillStyle = C[Math.floor(R() * 5)]; g.save(); g.translate(R() * cw, R() * ch); g.rotate(R() * TAU); const s = (0.012 + R() * 0.03) * px; g.fillRect(-s, -s * 0.7, s * 2, s * 1.4); g.restore(); } g.strokeStyle = 'rgba(120,100,110,0.35)'; g.lineWidth = 1.4; for (let i = 1; i < W; i++) { g.beginPath(); g.moveTo(i * px, 0); g.lineTo(i * px, ch); g.stroke(); } for (let k = 1; k < D; k++) { g.beginPath(); g.moveTo(0, k * px); g.lineTo(cw, k * px); g.stroke(); }
    }
  }, false);
}

// ---------- плакаты: лист 4×4 клетки по 256 точек ----------
const P = {
  sun(g) { g.fillStyle = grad(g, 256, ['#3a1a6a', '#ff4f8a', '#ffb84a']); g.fillRect(0, 0, 256, 256); disc(g, 128, 138, 62, '#ffe27a'); g.fillStyle = '#ff6a8a'; for (let i = 0; i < 5; i++) g.fillRect(60, 142 + i * 13, 136, 2 + i * 1.6); g.fillStyle = '#2a1450'; g.fillRect(0, 206, 256, 50); palmSil(g, 48, 214, 150, '#2a1450'); palmSil(g, 212, 214, 118, '#2a1450'); text(g, 'NEON BAY', 128, 232, 26, '#ffe27a'); },
  disc(g) { g.fillStyle = '#f6b84a'; g.fillRect(0, 0, 256, 256); disc(g, 128, 118, 92, '#1a1418'); g.strokeStyle = 'rgba(255,255,255,0.12)'; g.lineWidth = 1.5; for (let r = 40; r < 90; r += 7) { g.beginPath(); g.arc(128, 118, r, 0, TAU); g.stroke(); } disc(g, 128, 118, 30, '#e8405a'); disc(g, 128, 118, 5, '#f6b84a'); text(g, 'STEREO', 128, 234, 30, '#5a1a34'); },
  flam(g) { g.fillStyle = grad(g, 256, ['#7ae0d8', '#dff8ee']); g.fillRect(0, 0, 256, 256); g.strokeStyle = '#ff5f9a'; g.lineCap = 'round'; g.lineWidth = 15; g.beginPath(); g.moveTo(120, 146); g.bezierCurveTo(60, 120, 176, 80, 104, 44); g.stroke(); disc(g, 102, 44, 16, '#ff5f9a'); g.fillStyle = '#2a1a30'; g.beginPath(); g.moveTo(90, 42); g.lineTo(66, 62); g.lineTo(94, 56); g.fill(); g.fillStyle = '#ff7fae'; g.beginPath(); g.ellipse(142, 152, 48, 30, 0.2, 0, TAU); g.fill(); g.lineWidth = 6; g.strokeStyle = '#e84a86'; g.beginPath(); g.moveTo(138, 178); g.lineTo(138, 240); g.moveTo(152, 178); g.lineTo(164, 206); g.lineTo(140, 214); g.stroke(); disc(g, 99, 40, 3, '#2a1a30'); },
  burger(g) { g.fillStyle = '#e8405a'; g.fillRect(0, 0, 256, 256); g.fillStyle = '#ffd84a'; for (let i = 0; i < 16; i++) { const a = i / 16 * TAU; g.beginPath(); g.moveTo(128, 112); g.arc(128, 112, 190, a, a + 0.18); g.fill(); } rr(g, 58, 62, 140, 52, [50, 50, 8, 8], '#e0983a'); rr(g, 50, 112, 156, 14, 7, '#5cc05a'); rr(g, 56, 124, 144, 24, 10, '#6a3424'); rr(g, 52, 144, 152, 9, 3, '#ffd23a'); rr(g, 58, 152, 140, 28, [6, 6, 20, 20], '#d98a30'); for (const [x, y] of [[92, 78], [118, 70], [146, 74], [166, 86], [106, 92]]) disc(g, x, y, 3.4, '#fff0c8'); text(g, '$ 2.99', 128, 220, 46, '#fff6ea'); },
  cup(g) { g.fillStyle = '#f7ead2'; g.fillRect(0, 0, 256, 256); g.strokeStyle = '#a0603a'; g.lineWidth = 7; g.lineCap = 'round'; for (const x of [100, 128, 156]) { g.beginPath(); g.moveTo(x, 92); g.bezierCurveTo(x - 18, 74, x + 18, 58, x, 36); g.stroke(); } rr(g, 72, 104, 112, 76, [6, 6, 44, 44], '#2f8f86'); g.lineWidth = 12; g.strokeStyle = '#2f8f86'; g.beginPath(); g.arc(188, 134, 20, -1.3, 1.6); g.stroke(); g.fillStyle = '#6a3a24'; g.beginPath(); g.ellipse(128, 108, 50, 9, 0, 0, TAU); g.fill(); rr(g, 54, 186, 148, 10, 5, '#2f8f86'); text(g, 'CAFÉ', 128, 226, 40, '#a0603a', '400 {}px Pacifico, cursive'); },
  target(g) { g.fillStyle = '#f2ead8'; g.fillRect(0, 0, 256, 256); for (const [r, c] of [[104, '#1a1418'], [86, '#f2ead8'], [68, '#1a1418'], [50, '#f2ead8'], [32, '#1a1418'], [14, '#e8405a']]) disc(g, 128, 124, r, c); for (const [x, y] of [[120, 118], [139, 131], [131, 106], [150, 150], [101, 141]]) { disc(g, x, y, 6, '#8a7a60'); disc(g, x, y, 4, '#2a2024'); } text(g, '10', 128, 244, 20, '#1a1418'); },
  range(g) { g.fillStyle = '#26343a'; g.fillRect(0, 0, 256, 256); g.fillStyle = '#ffc94a'; g.fillRect(0, 26, 256, 8); g.fillRect(0, 222, 256, 8); text(g, 'KALIBR', 128, 88, 62, '#ffc94a'); text(g, 'ARMS & AMMO', 128, 142, 32, '#fff6ea'); text(g, 'SINCE 1961', 128, 186, 26, '#ff8a5a'); },
  cross(g) { g.fillStyle = '#e8f8f0'; g.fillRect(0, 0, 256, 256); rr(g, 96, 34, 64, 188, 10, '#2fb27a'); rr(g, 34, 96, 188, 64, 10, '#2fb27a'); g.strokeStyle = '#fff'; g.lineWidth = 6; g.beginPath(); g.moveTo(128, 64); g.lineTo(128, 192); g.stroke(); g.beginPath(); for (let i = 0; i <= 40; i++) g.lineTo(128 + Math.sin(i / 40 * TAU * 1.5) * (22 - i * 0.3), 76 + i * 2.7); g.stroke(); },
  pills(g) { g.fillStyle = '#ffd9e2'; g.fillRect(0, 0, 256, 256); rr(g, 78, 70, 100, 132, 16, '#e8703a'); rr(g, 70, 44, 116, 34, 8, '#fff6ea'); rr(g, 78, 104, 100, 62, 0, '#fff6ea'); text(g, 'VITA', 128, 124, 34, '#e8405a'); text(g, 'C + B12', 128, 150, 20, '#5a2a4a'); for (const [x, y, c] of [[44, 214, '#e8405a'], [86, 226, '#ffd84a'], [180, 224, '#4fc0c8'], [218, 206, '#e8405a']]) rr(g, x - 18, y - 9, 36, 18, 9, c); },
  lotto(g) { g.fillStyle = '#ffd23a'; g.fillRect(0, 0, 256, 256); text(g, 'LOTTO', 128, 56, 66, '#e8304a'); const C = ['#e8304a', '#2f9ad8', '#38b06a', '#8a4ad8', '#ff7a2a']; [7, 21, 33, 40, 58].forEach((n, i) => { const x = 44 + i * 42, y = 134 + (i % 2) * 34; disc(g, x, y, 25, C[i]); disc(g, x, y, 15, '#fff'); text(g, n, x, y + 1, 18, '#2a1a30'); }); text(g, '$ 5 000 !', 128, 224, 42, '#5a1a6a'); },
  soda(g) { g.fillStyle = '#2fb8c8'; g.fillRect(0, 0, 256, 256); g.fillStyle = '#7ae8e0'; for (let i = 0; i < 6; i++) { g.beginPath(); g.ellipse(40 + i * 44, 250, 40, 34, 0, 0, TAU); g.fill(); } g.save(); g.translate(128, 122); g.rotate(-0.16); rr(g, -46, -84, 92, 168, 14, '#e8304a'); g.fillStyle = '#fff6ea'; g.beginPath(); g.moveTo(-46, 6); g.bezierCurveTo(-10, -40, 14, 40, 46, -10); g.lineTo(46, 22); g.bezierCurveTo(14, 70, -10, -6, -46, 38); g.fill(); rr(g, -40, -92, 80, 12, 5, '#c8d0d8'); rr(g, -40, 80, 80, 12, 5, '#c8d0d8'); g.rotate(-PI / 2); text(g, 'PALM', 30, 0, 40, '#fff', '400 {}px Pacifico, cursive'); g.restore(); },
  game(g) { g.fillStyle = '#0c0a24'; g.fillRect(0, 0, 256, 256); const S = ['00100100', '00111100', '01111110', '11011011', '11111111', '10111101', '10100101', '00011000']; const spr = (x, y, s, c) => { g.fillStyle = c; S.forEach((r, j) => [...r].forEach((b, i) => { if (b === '1') g.fillRect(x + i * s, y + j * s, s, s); })); }; for (let i = 0; i < 4; i++) { spr(20 + i * 56, 66, 6, '#5cf08a'); spr(20 + i * 56, 124, 6, '#ff4fa8'); } g.fillStyle = '#39e0e8'; g.fillRect(108, 212, 40, 12); g.fillRect(122, 200, 12, 14); g.fillStyle = '#ffd84a'; g.fillRect(126, 180, 4, 14); text(g, 'HI-SCORE', 128, 32, 34, '#ffd84a'); },
  grid(g) { g.fillStyle = grad(g, 256, ['#160a3a', '#6a1a7a', '#ff4f9a']); g.fillRect(0, 0, 256, 256); disc(g, 128, 110, 56, '#ffd84a'); g.fillStyle = '#b02a86'; for (let i = 0; i < 5; i++) g.fillRect(66, 112 + i * 11, 124, 2 + i); g.fillStyle = '#160a3a'; g.fillRect(0, 160, 256, 96); g.strokeStyle = '#39e0e8'; g.lineWidth = 2; for (let i = -8; i <= 8; i++) { g.beginPath(); g.moveTo(128 + i * 12, 160); g.lineTo(128 + i * 46, 256); g.stroke(); } for (let i = 0; i < 7; i++) { const y = 160 + i * i * 2.7; g.beginPath(); g.moveTo(0, y); g.lineTo(256, y); g.stroke(); } },
  dress(g) { g.fillStyle = '#ffd6e4'; g.fillRect(0, 0, 256, 256); disc(g, 128, 118, 86, '#ff9ac0'); g.fillStyle = '#3a1a34'; g.beginPath(); g.ellipse(128, 86, 82, 19, -0.12, 0, TAU); g.fill(); g.beginPath(); g.ellipse(130, 66, 38, 32, -0.12, 0, TAU); g.fill(); g.fillStyle = '#f0b890'; g.beginPath(); g.ellipse(128, 124, 32, 38, 0, 0, TAU); g.fill(); rr(g, 92, 104, 32, 24, 11, '#1a1020'); rr(g, 132, 104, 32, 24, 11, '#1a1020'); g.fillStyle = '#d8304a'; g.beginPath(); g.ellipse(128, 146, 11, 5, 0, 0, TAU); g.fill(); text(g, 'MODA', 128, 222, 52, '#3a1a34', '400 {}px Pacifico, cursive'); },
  band(g) { g.fillStyle = '#5a1a6a'; g.fillRect(0, 0, 256, 256); g.fillStyle = '#ffd84a'; for (let i = 0; i < 12; i++) { g.save(); g.translate(128, 120); g.rotate(i / 12 * TAU); g.fillRect(-4, -170, 8, 120); g.restore(); } g.save(); g.translate(120, 128); g.rotate(0.6); rr(g, -34, -6, 68, 76, 30, '#e8405a'); rr(g, -26, -40, 52, 52, 24, '#e8405a'); rr(g, -8, -140, 16, 116, 3, '#6a3a24'); rr(g, -14, -164, 28, 30, 6, '#2a1a24'); disc(g, 0, 6, 13, '#2a1418'); g.fillStyle = '#fff'; for (const x of [-4, 0, 4]) g.fillRect(x - 0.6, -160, 1.2, 220); g.restore(); text(g, 'THE PELICANS', 128, 236, 32, '#fff6ea'); },
  wanted(g) { g.fillStyle = '#ecd9b0'; g.fillRect(0, 0, 256, 256); g.strokeStyle = '#7a4a2a'; g.lineWidth = 6; g.strokeRect(14, 14, 228, 228); text(g, 'BIG FISH', 128, 50, 46, '#7a3a24'); g.fillStyle = '#5a7a8a'; g.beginPath(); g.ellipse(118, 128, 68, 28, 0, 0, TAU); g.fill(); g.beginPath(); g.moveTo(178, 128); g.lineTo(218, 98); g.lineTo(218, 158); g.fill(); disc(g, 78, 120, 5, '#fff'); disc(g, 78, 120, 2.6, '#1a1418'); text(g, '32 KG', 128, 206, 40, '#7a3a24'); },
};
export const POSTER = Object.keys(P); // 15 плакатов
let _posters = null;
export function posterTex() {
  return _posters || (_posters = canvasTex(1024, 1024, (g) => {
    g.fillStyle = '#2a1a30'; g.fillRect(0, 0, 1024, 1024);
    POSTER.forEach((k, i) => { g.save(); g.translate((i % 4) * 256, Math.floor(i / 4) * 256); g.beginPath(); g.rect(0, 0, 256, 256); g.clip(); P[k](g); g.restore(); });
  }, false));
}
export const posterUV = (k) => { const i = Math.max(0, POSTER.indexOf(k)), u = (i % 4) / 4, v = 1 - Math.floor(i / 4) / 4, e = 0.004; return [u + e, v - 0.25 + e, u + 0.25 - e, v - e]; };

// ---------- доска с меню (2:1) ----------
const MENU = {
  cafe: ['КОФЕЙНЯ', [['Эспрессо', 6], ['Круассан', 9], ['Завтрак', 22]], '#1f4a44', '#8fe8d0'],
  diner: ['ЗАКУСОЧНАЯ', [['Кусок пиццы', 12], ['Бургер', 18], ['Обед «Палм»', 32]], '#5a1424', '#ffd84a'],
  bar: ['КОКТЕЙЛИ', [['Палм-кола', 8], ['Коктейль «Закат»', 20], ['Слухи бармена', 50]], '#2a1450', '#ff8fd0'],
  pharm: ['АПТЕКА', [['Обезболивающее', 25], ['Аптечка с собой', 60]], '#f4fbf8', '#1f8f62'],
  market: ['24 ЧАСА', [['Чипсы', 7], ['Энергетик', 10], ['Лотерея', 10]], '#243a8a', '#ffe14a'],
};
export function menuTex(kind) {
  const [title, rows, bg, fg] = MENU[kind] || MENU.cafe;
  return canvasTex(768, 384, (g, w, h) => {
    g.fillStyle = bg; g.fillRect(0, 0, w, h); g.strokeStyle = fg; g.lineWidth = 8; g.strokeRect(14, 14, w - 28, h - 28); g.lineWidth = 2; g.strokeRect(28, 28, w - 56, h - 56);
    text(g, tr(title), w / 2, 82, 70, fg, '700 {}px Oswald, sans-serif', w - 90);
    const lite = bg === '#f4fbf8' ? '#24443a' : '#fff6ea', st = rows.length > 2 ? 74 : 92;
    rows.forEach(([n, p], i) => { const y = 170 + i * st; g.font = '500 44px Oswald, sans-serif'; g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillStyle = lite; const s = tr(n); g.fillText(s, 62, y, 480); const tw = Math.min(480, g.measureText(s).width); g.textAlign = 'right'; g.fillStyle = fg; g.fillText('$ ' + p, w - 62, y); g.fillStyle = lite; g.globalAlpha = 0.45; for (let x = 78 + tw; x < w - 170; x += 16) g.fillRect(x, y + 14, 5, 5); g.globalAlpha = 1; });
  }, false);
}
// ---------- неон: светящиеся буквы на прозрачном ----------
export function neonTex(s, col, script = false) {
  if (s === '✚') { const t = canvasTex(200, 200, (g) => { g.lineJoin = 'round'; g.strokeStyle = col; g.shadowColor = col; const cr = (a, b) => { g.beginPath(); for (const [x, y] of [[-a, -b], [a, -b], [a, -a], [b, -a], [b, a], [a, a], [a, b], [-a, b], [-a, a], [-b, a], [-b, -a], [-a, -a]]) g.lineTo(100 + x, 100 + y); g.closePath(); g.stroke(); }; g.shadowBlur = 22; g.lineWidth = 9; cr(24, 66); g.shadowBlur = 8; g.lineWidth = 5; cr(12, 50); g.shadowBlur = 0; g.strokeStyle = '#f4fff8'; g.lineWidth = 2.4; cr(24, 66); }, false); t.userData = { asp: 1 }; return t; }
  s = tr(s); const px = 118, font = script ? `400 ${px}px Pacifico, cursive` : `700 ${px}px Oswald, sans-serif`;
  const m = document.createElement('canvas').getContext('2d'); m.font = font; const w = Math.min(1024, Math.ceil(m.measureText(s).width + 90)), t = canvasTex(w, 200, (g) => {
    g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.strokeStyle = col; g.shadowColor = col; g.shadowBlur = 34; g.lineWidth = 9; g.strokeText(s, w / 2, 104, w - 60); g.shadowBlur = 14; g.lineWidth = 6; g.strokeText(s, w / 2, 104, w - 60); g.shadowBlur = 0; g.strokeStyle = '#fff8f4'; g.lineWidth = 2.4; g.strokeText(s, w / 2, 104, w - 60);
  }, false); t.userData = { asp: w / 200 }; return t;
}
// табличка на двери: открыто и закрыто — две половины одной картинки
let _open = null;
export function openTex() {
  return _open || (_open = canvasTex(512, 128, (g) => {
    for (const [x, s, c, on] of [[0, 'ОТКРЫТО', '#5cf0a0', 1], [256, 'ЗАКРЫТО', '#ff6a7a', 0]]) { rr(g, x + 4, 4, 248, 120, 20, '#1a1028'); g.strokeStyle = c; g.lineWidth = 6; g.globalAlpha = on ? 1 : 0.6; g.beginPath(); g.roundRect(x + 14, 14, 228, 100, 14); g.stroke(); g.shadowColor = c; g.shadowBlur = on ? 16 : 0; text(g, tr(s), x + 128, 67, 52, c, '700 {}px Oswald, sans-serif', 206); g.shadowBlur = 0; g.globalAlpha = 1; }
  }, false));
}
// ---------- значки товаров, 96×96 ----------
const I = {
  espresso(g) { rr(g, 22, 42, 44, 32, [4, 4, 18, 18], '#fff6ea'); g.strokeStyle = '#fff6ea'; g.lineWidth = 6; g.beginPath(); g.arc(68, 56, 9, -1.3, 1.5); g.stroke(); g.fillStyle = '#6a3a24'; g.beginPath(); g.ellipse(44, 44, 19, 4.5, 0, 0, TAU); g.fill(); rr(g, 14, 76, 60, 6, 3, '#8fd8c4'); g.strokeStyle = 'rgba(255,255,255,0.8)'; g.lineWidth = 4; g.lineCap = 'round'; for (const x of [36, 50]) { g.beginPath(); g.moveTo(x, 34); g.bezierCurveTo(x - 7, 27, x + 7, 21, x, 13); g.stroke(); } },
  croissant(g) { for (let i = 0; i < 5; i++) { const a = PI * (1.12 + i * 0.19), x = 48 + Math.cos(a) * 28, y = 64 + Math.sin(a) * 28; g.save(); g.translate(x, y); g.rotate(a + PI / 2); g.fillStyle = i % 2 ? '#f0b050' : '#d98a34'; g.beginPath(); g.ellipse(0, 0, 13 - Math.abs(i - 2) * 1.6, 18 - Math.abs(i - 2) * 4, 0, 0, TAU); g.fill(); g.restore(); } },
  breakfast(g) { disc(g, 48, 52, 36, '#fff6ea'); disc(g, 48, 52, 29, '#e8dcd0'); g.fillStyle = '#fff'; g.beginPath(); g.ellipse(40, 48, 17, 14, 0.4, 0, TAU); g.fill(); disc(g, 41, 48, 7, '#ffb52a'); g.strokeStyle = '#c0402a'; g.lineWidth = 7; g.lineCap = 'round'; g.beginPath(); g.moveTo(54, 66); g.quadraticCurveTo(66, 62, 68, 46); g.stroke(); disc(g, 60, 36, 6, '#e8405a'); },
  pizza(g) { g.fillStyle = '#d98a34'; g.beginPath(); g.moveTo(14, 26); g.quadraticCurveTo(48, 8, 82, 26); g.lineTo(78, 34); g.lineTo(18, 34); g.fill(); g.fillStyle = '#ffcf4a'; g.beginPath(); g.moveTo(18, 31); g.lineTo(78, 31); g.lineTo(48, 86); g.fill(); for (const [x, y] of [[36, 42], [58, 44], [47, 62]]) disc(g, x, y, 7, '#d8303a'); disc(g, 47, 46, 3, '#4aa04a'); },
  burger(g) { rr(g, 16, 22, 64, 24, [24, 24, 4, 4], '#e0983a'); rr(g, 12, 45, 72, 7, 3, '#5cc05a'); rr(g, 15, 51, 66, 12, 5, '#6a3424'); rr(g, 13, 61, 70, 5, 2, '#ffd23a'); rr(g, 16, 66, 64, 13, [3, 3, 10, 10], '#d98a30'); for (const x of [32, 46, 62]) disc(g, x, 32, 2, '#fff0c8'); },
  combo(g) { g.save(); g.scale(0.72, 0.72); g.translate(-6, 34); I.burger(g); g.restore(); rr(g, 58, 14, 26, 44, 4, '#e8304a'); g.fillStyle = '#fff'; g.fillRect(58, 30, 26, 9); g.strokeStyle = '#fff6ea'; g.lineWidth = 3; g.beginPath(); g.moveTo(74, 14); g.lineTo(80, 2); g.stroke(); },
  cola(g) { rr(g, 30, 16, 36, 64, 8, '#e8304a'); g.fillStyle = '#fff6ea'; g.beginPath(); g.moveTo(30, 50); g.bezierCurveTo(44, 34, 52, 62, 66, 44); g.lineTo(66, 54); g.bezierCurveTo(52, 72, 44, 44, 30, 60); g.fill(); rr(g, 33, 11, 30, 7, 3, '#c8d0d8'); rr(g, 33, 78, 30, 7, 3, '#c8d0d8'); },
  cocktail(g) { g.fillStyle = 'rgba(255,255,255,0.35)'; g.beginPath(); g.moveTo(18, 20); g.lineTo(78, 20); g.lineTo(48, 54); g.fill(); g.fillStyle = '#ff7a4a'; g.beginPath(); g.moveTo(26, 28); g.lineTo(70, 28); g.lineTo(48, 53); g.fill(); g.fillStyle = '#ff4f9a'; g.beginPath(); g.moveTo(37, 41); g.lineTo(59, 41); g.lineTo(48, 53); g.fill(); g.strokeStyle = '#e8f4ff'; g.lineWidth = 4; g.beginPath(); g.moveTo(48, 54); g.lineTo(48, 80); g.moveTo(32, 82); g.lineTo(64, 82); g.stroke(); disc(g, 72, 18, 10, '#ffd23a'); disc(g, 72, 18, 6, '#fff0a0'); },
  tip(g) { rr(g, 12, 18, 72, 44, 14, '#fff6ea'); g.fillStyle = '#fff6ea'; g.beginPath(); g.moveTo(30, 58); g.lineTo(26, 80); g.lineTo(50, 60); g.fill(); text(g, '?!', 48, 41, 34, '#e8405a'); },
  medkit(g) { rr(g, 34, 14, 28, 16, 5, '#a83040'); rr(g, 12, 26, 72, 54, 9, '#e8405a'); rr(g, 41, 36, 14, 34, 2, '#fff'); rr(g, 31, 46, 34, 14, 2, '#fff'); },
  pills(g) { rr(g, 28, 30, 40, 52, 8, '#e8703a'); rr(g, 24, 16, 48, 16, 5, '#fff6ea'); rr(g, 28, 44, 40, 22, 0, '#fff6ea'); disc(g, 48, 55, 7, '#e8405a'); },
  chips(g) { g.fillStyle = '#ffc93a'; g.beginPath(); g.moveTo(24, 14); g.lineTo(72, 14); g.quadraticCurveTo(66, 48, 72, 82); g.lineTo(24, 82); g.quadraticCurveTo(30, 48, 24, 14); g.fill(); disc(g, 48, 48, 16, '#e8304a'); g.fillStyle = '#ffe08a'; g.beginPath(); g.ellipse(48, 48, 11, 7, 0.5, 0, TAU); g.fill(); },
  energy(g) { rr(g, 32, 14, 32, 68, 7, '#3a5ae8'); g.fillStyle = '#ffe14a'; g.beginPath(); g.moveTo(52, 26); g.lineTo(38, 52); g.lineTo(47, 52); g.lineTo(43, 72); g.lineTo(59, 44); g.lineTo(50, 44); g.fill(); rr(g, 35, 9, 26, 7, 3, '#c8d0d8'); },
  lotto(g) { g.save(); g.translate(48, 48); g.rotate(-0.14); rr(g, -36, -22, 72, 44, 5, '#ffd23a'); g.fillStyle = '#e8304a'; g.fillRect(-36, -22, 72, 12); [['#2f9ad8', -22], ['#38b06a', 0], ['#8a4ad8', 22]].forEach(([c, x]) => { disc(g, x, 6, 9, c); disc(g, x, 6, 5, '#fff'); }); g.restore(); },
  disc(g) { disc(g, 48, 48, 36, '#1a1418'); g.strokeStyle = 'rgba(255,255,255,0.2)'; g.lineWidth = 1.4; for (const r of [18, 23, 28, 32]) { g.beginPath(); g.arc(48, 48, r, 0, TAU); g.stroke(); } disc(g, 48, 48, 13, '#ff4f9a'); disc(g, 48, 48, 2.6, '#1a1418'); },
  walkman(g) { rr(g, 18, 26, 48, 56, 6, '#ffd23a'); rr(g, 24, 34, 36, 24, 3, '#3a2a40'); disc(g, 34, 46, 6, '#fff6ea'); disc(g, 50, 46, 6, '#fff6ea'); for (const x of [26, 36, 46]) rr(g, x, 66, 7, 8, 2, '#e8405a'); g.strokeStyle = '#c8d0d8'; g.lineWidth = 4; g.beginPath(); g.arc(68, 30, 18, PI, 0.3); g.stroke(); disc(g, 50, 33, 6, '#ff7a3a'); disc(g, 86, 38, 7, '#ff7a3a'); },
};
export function goodIcon(id) { const c = document.createElement('canvas'); c.width = c.height = 96; const g = c.getContext('2d'); (I[id] || I.tip)(g); return c; }
