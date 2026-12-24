// Игровой автомат (этап 29): «Пеликан» — бегун в одну кнопку. Пеликан летит над заливом: буи и катера — перепрыгнуть, под чайками —
// не прыгать, рыбу — ловить. Экран 160×120 точек, как в восьмидесятых; звук — писк прямо из кода.
const W = 160, H = 120, GY = 92, G = 420, JUMP = 158; // уровень воды; тяжесть и прыжок — точек в секунду
export const ARC = { prizes: [[25, 40], [60, 120], [120, 400]] }; // очки → приз: каждый — один раз
const PEL = [ // пеликан 16×12, два кадра: крылья вверх и вниз
  ['................', '.....ww.........', '....www....ww...', '....www...wkw...', '...wwww...wwoo..', '..wwwwwwwwwooooo', '.wwwwwwwwwwyyyy.', 'gwwwwwwwwww.yy..', '.ggwwwwwww......', '...ggggww.......', '.....o.o........', '................'],
  ['................', '................', '...........ww...', '..........wkw...', '..........wwoo..', '..wwwwwwwwwooooo', '.wwwggwwwwwyyyy.', 'gwwwwggwwww.yy..', '.ggwwwggww......', '...ggwwww.......', '.....www........', '......w.........'],
];
const COL = { w: '#ffffff', g: '#b8c4d8', o: '#ff9a3a', y: '#ffd84a', k: '#1a1030' };
const spr = (g, S, x, y) => { S.forEach((r, j) => { for (let i = 0; i < r.length; i++) { const c = COL[r[i]]; if (c) { g.fillStyle = c; g.fillRect((x + i) | 0, (y + j) | 0, 1, 1); } } }); };

export class Arcade {
  constructor(o = {}) { this.o = o; this.st = 'off'; this.best = 0; this.R = o.rnd || Math.random; this.key = (e) => { if (this.st === 'off') return; if (['Space', 'ArrowUp', 'KeyW', 'KeyE', 'Enter'].includes(e.code)) { e.preventDefault(); e.stopImmediatePropagation(); if (!e.repeat) this.tap(); } else if (e.code === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); if (o.close) o.close(); } }; }
  open(cv, best) { this.cv = cv; this.g = cv.getContext('2d'); this.g.imageSmoothingEnabled = false; this.best = best || 0; this.reset(); this.st = 'ready'; this.last = 0; addEventListener('keydown', this.key, true); this.tick = (t) => { if (this.st === 'off') return; const dt = this.last ? Math.min(0.05, (t - this.last) / 1000) : 0; this.last = t; this.step(dt); this.draw(); requestAnimationFrame(this.tick); }; requestAnimationFrame(this.tick); }
  close() { this.st = 'off'; removeEventListener('keydown', this.key, true); }
  reset() { this.x = 0; this.y = 0; this.v = 0; this.sp = 62; this.obs = []; this.fish = []; this.next = 90; this.score = 0; this.t = 0; this.pop = 0; }
  beep(f, d = 0.07, type = 'square', to = 0) { const s = this.o.sound; if (!s || !s.ctx || !s.sfx) return; try { const c = s.ctx, q = c.createOscillator(), a = c.createGain(), t = c.currentTime; q.type = type; q.frequency.setValueAtTime(f, t); if (to) q.frequency.exponentialRampToValueAtTime(to, t + d); a.gain.setValueAtTime(0.09, t); a.gain.exponentialRampToValueAtTime(0.001, t + d); q.connect(a); a.connect(s.sfx); q.start(t); q.stop(t + d + 0.02); } catch (e) { /* без звука */ } }
  tap() {
    if (this.st === 'ready') { this.st = 'play'; this.beep(520, 0.1, 'square', 880); return; }
    if (this.st === 'over') { if (this.t > 0.7) { this.reset(); this.st = 'play'; if (this.o.again && !this.o.again()) { this.st = 'over'; this.t = 1; } } return; }
    if (this.y <= 0.5) { this.v = JUMP; this.beep(300, 0.12, 'square', 620); }
  }
  // шаг игры; отдельно от рисования — для проверок
  step(dt) {
    this.t += dt; if (this.st !== 'play') return;
    this.sp = Math.min(150, this.sp + dt * 1.9); this.x += this.sp * dt; this.score = Math.floor(this.x / 22) + this.got() * 3; this.v -= G * dt; this.y = Math.max(0, this.y + this.v * dt); if (this.y === 0 && this.v < 0) this.v = 0;
    if (this.x + W > this.next) { const r = this.R(), k = this.x > 700 && r < 0.26 ? 'gull' : r < 0.62 ? 'buoy' : 'boat'; this.obs.push({ k, x: this.next + 40, w: k === 'boat' ? 20 : k === 'gull' ? 12 : 7, h: k === 'boat' ? 11 : k === 'gull' ? 8 : 13, y: k === 'gull' ? 19 : 0 }); if (this.R() < 0.6) this.fish.push({ x: this.next + 40 + (this.R() < 0.5 ? 44 : 3), y: k === 'gull' ? 2 : 27 + this.R() * 6, on: true }); this.next += 74 + this.R() * 58 + this.sp * 0.42; }
    this.obs = this.obs.filter(o => o.x > this.x - 30); this.fish = this.fish.filter(o => o.x > this.x - 30 || o.taken); const px = this.x + 24;
    for (const f of this.fish) if (f.on && Math.abs(f.x - (px + 9)) < 9 && Math.abs(f.y - this.y - 4) < 9) { f.on = false; f.taken = true; this.pop = 0.6; this.beep(880, 0.06); this.beep(1320, 0.1); }
    for (const o of this.obs) if (px + 13 > o.x && px + 3 < o.x + o.w && this.y < o.y + o.h - 2 && this.y + 9 > o.y) { this.st = 'over'; this.t = 0; this.beep(240, 0.4, 'sawtooth', 60); this.isBest = this.score > this.best; if (this.isBest) this.best = this.score; if (this.o.over) this.o.over(this.score, this.isBest); return; }
    this.pop = Math.max(0, this.pop - dt);
  }
  got() { let n = 0; for (const f of this.fish) if (f.taken) n++; return n; }
  text(s, x, y, c, px = 8, al = 'left') { const g = this.g; g.font = `700 ${px}px monospace`; g.textAlign = al; g.textBaseline = 'top'; g.fillStyle = '#160a3a'; g.fillText(s, x + 1, y + 1); g.fillStyle = c; g.fillText(s, x, y); }
  draw() {
    const g = this.g; if (!g) return; const L = this.o.text || ((s) => s);
    const B = ['#2a1560', '#4a1f86', '#84299a', '#c93a96', '#ff6a86', '#ffa45c']; B.forEach((c, i) => { g.fillStyle = c; g.fillRect(0, i * 12, W, 12); }); g.fillStyle = '#ffa45c'; g.fillRect(0, 72, W, 24);
    g.fillStyle = '#ffe27a'; for (let j = -22; j <= 22; j++) { const w = Math.floor(Math.sqrt(484 - j * j)); if (j < 4 || j % 5 > 1) g.fillRect(112 - w, 58 + j, w * 2, 1); }
    // город вдали и пальмы: едут медленнее
    for (let i = 0; i < 14; i++) { const h = 10 + ((i * 37) % 22), x = ((i * 19 - this.x * 0.12) % 266 + 266) % 266 - 30; g.fillStyle = '#5a2a8a'; g.fillRect(x | 0, 78 - h, 13, h); g.fillStyle = '#ffd84a'; for (let k = 0; k < h - 4; k += 4) if ((i + k) % 3) g.fillRect((x | 0) + 2 + ((k * 5) % 7), 80 - h + k, 2, 1); }
    g.fillStyle = '#2f7fc8'; g.fillRect(0, 78, W, 42); g.fillStyle = '#59b8e8'; for (let i = 0; i < 26; i++) { const y = 80 + (i * 7) % 38, k = 0.4 + (y - 78) / 40, x = ((i * 47 - this.x * k) % 190 + 190) % 190 - 14; g.fillRect(x | 0, y, 8 + (i % 3) * 4, 1); }
    for (const o of this.obs) { const x = (o.x - this.x) | 0, y = GY - o.y; if (o.k === 'buoy') { g.fillStyle = '#e8304a'; g.fillRect(x, y - 11, 7, 10); g.fillStyle = '#fff'; g.fillRect(x, y - 7, 7, 3); g.fillStyle = '#ffe14a'; g.fillRect(x + 2, y - 14, 3, 3); g.fillStyle = '#1f5a9a'; g.fillRect(x - 1, y - 1, 9, 2); } else if (o.k === 'boat') { g.fillStyle = '#fff'; g.fillRect(x + 1, y - 6, 18, 4); g.fillRect(x + 3, y - 2, 14, 2); g.fillStyle = '#ff4fa8'; g.fillRect(x + 1, y - 4, 18, 1); g.fillStyle = '#39e0e8'; g.fillRect(x + 7, y - 10, 7, 4); } else { const f = Math.sin(this.t * 14) > 0; g.fillStyle = '#fff'; g.fillRect(x + 3, y - 6, 7, 3); g.fillRect(x + (f ? 0 : 2), y - (f ? 8 : 3), 4, 2); g.fillRect(x + (f ? 9 : 7), y - (f ? 8 : 3), 4, 2); g.fillStyle = '#ff9a3a'; g.fillRect(x - 1, y - 5, 4, 1); } }
    for (const f of this.fish) if (f.on) { const x = (f.x - this.x) | 0, y = (GY - f.y - 6 + Math.sin(this.t * 6 + f.x) * 1.5) | 0; g.fillStyle = '#5cf0d0'; g.fillRect(x, y, 7, 4); g.fillRect(x + 7, y - 1, 2, 6); g.fillStyle = '#160a3a'; g.fillRect(x + 1, y + 1, 1, 1); }
    spr(g, PEL[this.y > 1 ? 0 : Math.floor(this.t * 7) % 2], 24, GY - 12 - this.y); g.fillStyle = 'rgba(20,20,80,0.35)'; g.fillRect(28, GY, 10 - Math.min(6, this.y * 0.12), 1);
    this.text(String(this.score).padStart(4, '0'), 5, 4, '#fff', 9); this.text(L('РЕКОРД') + ' ' + this.best, W - 5, 4, '#ffe27a', 9, 'right'); if (this.pop > 0) this.text('+3', 40, GY - 34 - this.y, '#5cf0d0', 9);
    if (this.st === 'ready') { this.text(L('ПЕЛИКАН'), W / 2, 34, '#ffe27a', 18, 'center'); if (Math.sin(this.t * 6) > -0.3) this.text(L('ЖМИТЕ — ПРЫЖОК'), W / 2, 58, '#fff', 9, 'center'); }
    if (this.st === 'over') { this.text(L(this.isBest ? 'НОВЫЙ РЕКОРД!' : 'ИГРА ОКОНЧЕНА'), W / 2, 36, this.isBest ? '#5cf0d0' : '#ff8ab0', 13, 'center'); if (this.t > 0.7) this.text(L('ЕЩЁ РАЗ — $2'), W / 2, 56, '#fff', 9, 'center'); }
    g.fillStyle = 'rgba(10,4,30,0.13)'; for (let y = 0; y < H; y += 2) g.fillRect(0, y, W, 1); // строки кинескопа
  }
}
