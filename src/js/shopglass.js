// Стёкла витрин (этап 12): витрины первых этажей домов из кода (buildings.js, shopWin) бьются от пули, удара машины и взрыва.
// Летят осколки (game.js), в проёме остаётся пробоина: тёмный проём с острыми краями стекла и трещинами. Через back секунд,
// когда героя нет ближе backR, витрину вставляют снова.
import * as THREE from 'three';
import { canvasTex } from './gfx.js';

// n — сколько витрин может стоять разбитыми сразу; v — с какой скорости удара машины (м/с) бьётся витрина; pad — запас вокруг
// стекла при попадании, м; depth — насколько точка попадания может отстоять от плоскости стекла (пуля — в стене, машина — у стены)
export const SHOPGLASS = { n: 40, back: 80, backR: 60, v: 4.5, pad: 0.25, depth: 0.7, gap: 0.05, dark: 0.55 };
// витрины: { x, y, z — середина стекла, nx, nz — наружу, w, h — ширина и высота, broken — разбита ли }
export const SHOP_WINS = [];
const _v = new THREE.Vector3(), _n = new THREE.Vector3();
// записать витрину: m — рамка фасада (матрица штамповки), u — середина по фасаду, w — ширина, v0…vTop — низ и верх стекла
export function recordShopWin(m, u, w, v0, vTop) {
  _v.set(u, (v0 + vTop) / 2, 0.02); _n.set(0, 0, 1);
  if (m) { _v.applyMatrix4(m); _n.transformDirection(m); }
  const l = Math.hypot(_n.x, _n.z) || 1;
  SHOP_WINS.push({ x: _v.x, y: _v.y, z: _v.z, nx: _n.x / l, nz: _n.z / l, w, h: vTop - v0, broken: null });
}

// пробоина: тёмный проём, по краям — зубья уцелевшего стекла, от них — трещины
function holeTex() {
  return canvasTex(256, 256, (g, W, H) => {
    let s = 7; const R = () => (s = (s * 16807) % 2147483647) / 2147483647;
    g.clearRect(0, 0, W, H);
    g.fillStyle = 'rgba(16,12,22,0.8)'; g.fillRect(0, 0, W, H); // в проёме темно: свет в лавке погас
    const P = []; const side = (x0, y0, x1, y1, ix, iy) => { for (let i = 0; i <= 8; i++) { const t = i / 8, d = 6 + R() * (i % 2 ? 46 : 16); P.push([x0 + (x1 - x0) * t + ix * d, y0 + (y1 - y0) * t + iy * d]); } };
    side(0, 0, W, 0, 0, 1); side(W, 0, W, H, -1, 0); side(W, H, 0, H, 0, -1); side(0, H, 0, 0, 1, 0);
    // зубья: всё между краем рамы и ломаной — уцелевшее стекло
    g.beginPath(); g.rect(0, 0, W, H); g.moveTo(P[0][0], P[0][1]); for (const p of P) g.lineTo(p[0], p[1]); g.closePath();
    g.fillStyle = 'rgba(190,225,235,0.78)'; g.fill('evenodd');
    g.strokeStyle = 'rgba(255,255,255,0.9)'; g.lineWidth = 2; g.beginPath(); g.moveTo(P[0][0], P[0][1]); for (const p of P) g.lineTo(p[0], p[1]); g.closePath(); g.stroke();
    // трещины по уцелевшему стеклу и блики на осколках
    g.strokeStyle = 'rgba(255,255,255,0.75)'; g.lineWidth = 1.4;
    for (let i = 0; i < 14; i++) { const p = P[Math.floor(R() * P.length)]; g.beginPath(); g.moveTo(p[0], p[1]); let x = p[0], y = p[1]; for (let k = 0; k < 3; k++) { x += (R() - 0.5) * 50; y += (R() - 0.5) * 50; g.lineTo(x, y); } g.stroke(); }
    for (let i = 0; i < 26; i++) { g.fillStyle = `rgba(255,255,255,${0.25 + R() * 0.5})`; const x = R() * W, y = R() * H; g.beginPath(); g.moveTo(x, y); g.lineTo(x + 3 + R() * 6, y + 1); g.lineTo(x + 1, y + 4 + R() * 6); g.fill(); }
  }, false);
}

export class ShopGlass {
  constructor(scene) {
    this.tex = holeTex(); this.pool = []; this.list = []; this.stats = { broken: 0, fixed: 0 };
    const geo = new THREE.PlaneGeometry(1, 1), mat = this.mat = new THREE.MeshBasicMaterial({ map: this.tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    for (let i = 0; i < SHOPGLASS.n; i++) { const m = new THREE.Mesh(geo, mat); m.visible = false; m.renderOrder = 3; m.name = 'shopHole'; scene.add(m); this.pool.push(m); }
  }
  // витрина у точки: (x, y, z) — куда попало (y = null — по высоте не проверять: удар машины); d — запас от плоскости
  find(x, y, z, depth = SHOPGLASS.depth, pad = SHOPGLASS.pad) {
    let best = null, bd = 1e9;
    for (const W of SHOP_WINS) {
      if (Math.abs(W.x - x) > W.w + 3 || Math.abs(W.z - z) > W.w + 3) continue;
      const dx = x - W.x, dz = z - W.z, dn = dx * W.nx + dz * W.nz, al = dx * -W.nz + dz * W.nx;
      if (dn < -depth || dn > depth || Math.abs(al) > W.w / 2 + pad) continue;
      if (y != null && Math.abs(y - W.y) > W.h / 2 + pad) continue;
      if (Math.abs(dn) < bd) { bd = Math.abs(dn); best = W; }
    }
    return best;
  }
  // разбить: true — была цела (осколки и звук — у вызывающего)
  smash(W) {
    if (W.broken) return false;
    const m = this.pool.find(q => !q.visible); if (!m) return false;
    m.position.set(W.x + W.nx * SHOPGLASS.gap, W.y, W.z + W.nz * SHOPGLASS.gap); m.rotation.set(0, Math.atan2(W.nx, W.nz), 0); m.scale.set(W.w, W.h, 1); m.visible = true;
    W.broken = { t: 0, m }; this.list.push(W); this.stats.broken++; return true;
  }
  fix(W) { if (!W.broken) return; W.broken.m.visible = false; W.broken = null; const i = this.list.indexOf(W); if (i >= 0) this.list.splice(i, 1); this.stats.fixed++; }
  // (hx, hz) — где герой: стекло вставляют, когда прошло время и его рядом нет; night — ночью пробоина темнее (материал без освещения)
  update(dt, hx, hz, night = 0) {
    this.mat.color.setScalar(1 - SHOPGLASS.dark * night);
    for (let i = this.list.length - 1; i >= 0; i--) { const W = this.list[i], B = W.broken; B.t += dt; if (B.t > SHOPGLASS.back && Math.hypot(W.x - hx, W.z - hz) > SHOPGLASS.backR) this.fix(W); }
  }
  reset() { for (const W of [...this.list]) this.fix(W); }
  get brokenCount() { return this.list.length; }
}
