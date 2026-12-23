// Стоянки: площадки с машинами внутри кварталов (с юга открыты к тротуару) и отдельные места — у автосалонов, в порту, у гаража.
// Здесь только разметка и список мест; сами машины ставит и убирает Vehicles (cars.js), когда герой рядом.
import { C } from './config.js';
import { CURB, queryColliders, surface, boxAt } from './map.js';
import { flat } from './ground.js';
import { lampAt } from './street.js';

// место: { x, z, a (куда смотрит нос), kinds (какие машины бывают), paint?, alarm? (сигнализация: угон — сразу розыск), tag? }
export const SPOTS = [];
export const COMMON = ['sedan', 'sedan', 'hatch', 'hatch', 'van', 'wagon', 'conv', 'taxi', 'sedan'];
export const RICH = ['coupe', 'noche', 'conv', 'suv', 'noche', 'sport'];
const W = 2.9, D = 5.3; // ширина и глубина места

// площадка на участке квартала: ряд у северного края (носом к северу) и ряды вдоль западного и восточного краёв
export function parkLot(o = {}) {
  return (world, x0, z0, x1, z1, R) => {
    const y = CURB + 0.012, yl = CURB + 0.026, kinds = o.kinds || COMMON, fill = o.fill || 0.5, col = C.lineW;
    const ch = world.at((x0 + x1) / 2, (z0 + z1) / 2), b = ch.main;
    ch.road.rect(x0 + 0.3, z0 + 0.3, x1 - 0.3, z1, y, 1 / 12, C.asphaltDark);
    const line = (ax, az, bx, bz, c = col) => flat(b, [ax, az], [bx, az], [bx, bz], [ax, bz], yl, c);
    const add = (x, z, a) => { if (R() < fill) SPOTS.push({ x, z, a, kinds, lot: true }); };
    // северный ряд
    const nx0 = x0 + 0.6 + D + 0.9, nx1 = x1 - 0.6 - D - 0.9, n = Math.max(0, Math.floor((nx1 - nx0) / W)), off = (nx1 - nx0 - n * W) / 2, zr = z0 + 0.7;
    for (let k = 0; k <= n; k++) { const x = nx0 + off + k * W; line(x - 0.06, zr, x + 0.06, zr + D); if (k < n) add(x + W / 2, zr + D / 2 + 0.25, Math.PI); }
    // западный и восточный ряды
    const wz0 = zr + 1.2, wz1 = z1 - 2.0, m = Math.max(0, Math.floor((wz1 - wz0) / W)), xw = x0 + 0.7, xe = x1 - 0.7;
    for (let k = 0; k <= m; k++) {
      const z = wz0 + k * W; line(xw, z - 0.06, xw + D, z + 0.06); line(xe - D, z - 0.06, xe, z + 0.06);
      if (k < m) {
        add(xw + D / 2 + 0.25, z + W / 2, -Math.PI / 2);
        // у отеля крайнее к улице место восточного ряда — за машиной героя (розовая рамка)
        if (o.hero && k === m - 1) { const P = 0xff4f9a; line(xe - D, z + 0.06, xe - D + 0.14, z + W - 0.06, P); line(xe - D, z + 0.06, xe, z + 0.2, P); line(xe - D, z + W - 0.2, xe, z + W - 0.06, P); SPOTS.push({ x: xe - D / 2 - 0.25, z: z + W / 2, a: Math.PI / 2, kinds: ['rush'], paint: null, tag: 'hero', near: 16 }); }
        else add(xe - D / 2 - 0.25, z + W / 2, Math.PI / 2);
      }
    }
    // буква «P» посреди площадки
    { const px = (x0 + x1) / 2 - 1.2, pz = (wz0 + wz1) / 2 + 2.6, t = 0.5;
      line(px, pz - 4.4, px + t, pz); line(px + t, pz - 4.4, px + 2.4, pz - 4.4 + t); line(px + 2.4 - t, pz - 4.4 + t, px + 2.4, pz - 2.2); line(px + t, pz - 2.2 - t, px + 2.4, pz - 2.2); }
    // свет: два фонаря у северных углов
    lampAt(world, x0 + 0.9, z0 + 0.9, 0.7, 0.7); lampAt(world, x1 - 0.9, z0 + 0.9, -0.7, 0.7);
  };
}

// свободно ли место для машины (кузов 4,6 × 1,9 м): земля, а не вода, и ни столба, ни пальмы, ни стены
const _q = [];
export function spotFree(x, z, a, len = 4.7, wid = 2.0) {
  const fx = Math.sin(a), fz = Math.cos(a), r = wid / 2 + 0.15, k = len / 2 - wid / 2;
  queryColliders(x, z, len, _q);
  for (let i = -1; i <= 1; i++) {
    const cx = x + fx * k * i, cz = z + fz * k * i;
    if (surface(cx, cz) === 'water' || boxAt(cx, cz)) return false;
    for (const c of _q) {
      if (c.y1 !== undefined) continue;
      if (c.t === 0) { const px = Math.max(c.x0, Math.min(c.x1, cx)), pz = Math.max(c.z0, Math.min(c.z1, cz)); if ((cx - px) ** 2 + (cz - pz) ** 2 < r * r) return false; }
      else if (c.t === 1) { if ((cx - c.x) ** 2 + (cz - c.z) ** 2 < (r + c.r) ** 2) return false; }
      else { const ux = c.x1 - c.x0, uz = c.z1 - c.z0, L2 = ux * ux + uz * uz || 1, t = Math.max(0, Math.min(1, ((cx - c.x0) * ux + (cz - c.z0) * uz) / L2)); if ((cx - c.x0 - ux * t) ** 2 + (cz - c.z0 - uz * t) ** 2 < (r + c.r) ** 2) return false; }
    }
  }
  return true;
}
// место рядом с точкой: пробуем саму точку и сдвиги вдоль машины; не нашли — null
export function spotNear(x, z, a, o = {}) {
  const fx = Math.sin(a), fz = Math.cos(a);
  for (const d of [0, 2.5, -2.5, 5, -5, 7.5, -7.5, 10, -10, 13, -13]) { const sx = x + fx * d, sz = z + fz * d; if (spotFree(sx, sz, a)) return { x: sx, z: sz, a, ...o }; }
  return null;
}
