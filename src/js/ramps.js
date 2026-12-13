// Трамплины: в порту через канал (lands.js, id 'port'); с этапа 10.2 — ещё девять по городу. Места нашёл поиск по карте:
// разгон 24 м без помех, сам трамплин не на дороге и не в воде (поток едет по рельсам и проехал бы сквозь него), за ним 30 м
// свободно. Город плотный — пять мест на пляже (вдоль берега, по очереди на юг и на север), остальные в порту, Доках,
// на острове Фламинго и на набережной Норт-Бич. Машина въезжает по наклону; слетела с верхнего края — летит (car.js)
import { CURB, groundY } from './map.js';
import { shade } from './geom.js';

export const RAMPS = [];
export const RAMP_SPOTS = [
  { id: 'nbeach', x: 399, z: -192, a: 0, name: 'Пляж Норт-Бич' },
  { id: 'pier1', x: 399, z: -111, a: Math.PI, name: 'Пляж у пирса, север' },
  { id: 'pier2', x: 399, z: -42, a: 0, name: 'Пляж у пирса, юг' },
  { id: 'ocean', x: 399, z: 60, a: Math.PI, name: 'Пляж Оушен-драйв' },
  { id: 'south', x: 399, z: 117, a: 0, name: 'Пляж Саут-Пойнт' },
  { id: 'yard', x: -306, z: 267, a: 0, name: 'Западный двор порта' },
  { id: 'docks', x: -159, z: 237, a: 0, name: 'Доки' },
  { id: 'isle', x: 48, z: 21, a: Math.PI, name: 'Остров Фламинго' },
  { id: 'prom', x: 309, z: -159, a: Math.PI * 0.75, name: 'Набережная Норт-Бич' },
];
// имена всех трюков (с прыжком через канал) и сколько их
export const RAMP_NAMES = { port: 'Канал в порту', ...Object.fromEntries(RAMP_SPOTS.map(o => [o.id, o.name])) };
export const RAMP_N = RAMP_SPOTS.length + 1;
export function buildRamps(world) { for (const o of RAMP_SPOTS) buildRamp(world, { x: o.x, z: o.z, a: o.a, id: o.id, y: groundY(o.x, o.z) }); }
// r: x, z — середина нижнего края; a — курс подъёма (вперёд = (sin a, cos a), как у машины); l — длина, w — ширина, h — высота верхнего края;
// y — высота земли. Ответ: { r, u — сколько проехано по подъёму, y — высота полотна в этой точке } или null
export function rampAt(x, z, pad = 0) {
  for (const r of RAMPS) {
    const dx = x - r.x, dz = z - r.z, u = dx * r.fx + dz * r.fz, v = dx * r.fz - dz * r.fx;
    if (u >= -pad && u <= r.l + pad && Math.abs(v) <= r.w / 2 + pad) return { r, u, y: r.y + r.h * Math.max(0, Math.min(1, u / r.l)) };
  }
  return null;
}

// клин в общей геометрии квартала: наклонная дорожка в жёлто-тёмную полосу, борта, задняя стенка на стойках
export function buildRamp(world, o) {
  const r = { l: 6.5, w: 4.6, h: 1.35, ...o, y: o.y !== undefined ? o.y : CURB }; r.fx = Math.sin(r.a); r.fz = Math.cos(r.a); RAMPS.push(r);
  const ch = world.at(r.x + r.fx * r.l / 2, r.z + r.fz * r.l / 2), b = ch.main, y = r.y + 0.01;
  const P = (u, v, h) => [r.x + r.fx * u + r.fz * v, y + h, r.z + r.fz * u - r.fx * v], H = (u) => r.h * u / r.l, w = r.w / 2;
  const n = 7, side = 0x7a5a48, steel = 0x5a5a6a;
  for (let i = 0; i < n; i++) { // полосы поперёк подъёма
    const u0 = r.l * i / n, u1 = r.l * (i + 1) / n, col = i % 2 ? 0x2a2230 : 0xffc93a;
    b.quad(P(u0, -w, H(u0)), P(u1, -w, H(u1)), P(u1, w, H(u1)), P(u0, w, H(u0)), col);
  }
  b.tri(P(0, -w, 0), P(r.l, -w, 0), P(r.l, -w, r.h), side); b.tri(P(0, w, 0), P(r.l, w, r.h), P(r.l, w, 0), side); // борта
  b.quad(P(r.l, -w, 0), P(r.l, w, 0), P(r.l, w, r.h), P(r.l, -w, r.h), shade(side, 0.8)); // задняя стенка
  for (const v of [-w + 0.15, w - 0.15]) b.tube([P(0.2, v, 0.12), P(r.l - 0.05, v, r.h + 0.12)], 0.06, 4, steel); // поручни по краям
  for (const v of [-w + 0.3, w - 0.3]) { const p = P(r.l - 0.3, v, 0); b.box(p[0], r.y, p[2], 0.18, r.h, 0.18, steel); } // стойки у задней стенки
  return r;
}
