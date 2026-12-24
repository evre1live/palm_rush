// Предметы районов (этап 28): у каждого района — свои. Киоски, хот-доги и велопарковки Даунтауна; домино, соки, специи и попугаи Старого рынка;
// бочки, поддоны, сети и погрузчики Доков; фонтаны и вазоны вилл; красные канаты Норт-Бич; доски и подзорные трубы Саут-Пойнта; фургоны и
// усилители на севере. Модели — Tripo, по набору файлов на район (packs.js); рисует их StreetProps — копиями и только ближние. Здесь же — люки, решётки и счётчики парковки.
import * as THREE from 'three';
import { edges, nodes, surface, addCircle, terrainY, districtAt, edgePoint, CURB, EAST, NZ, tunnelAt, overAt } from './map.js';
import { PLACES } from './plan.js';
import { rng } from './geom.js';
import { clearAt } from './dress.js';
import { hallCuts } from './halls.js';
import { RAMPS } from './ramps.js';
import { FACE } from './facade.js';
import { OCEAN_SPOTS, inOcean } from './ocean.js';
import { SIGN_SPOTS } from './buildings.js';
import { unit } from './units.js';
import { PACKS } from './packs.js';

const { dress: _d, shops: _s, ...SETS } = PACKS, KINDS = Object.values(SETS).flat(); // наборы районов (packs.js)
export const CITY_SPOTS = Object.fromEntries(KINDS.map(k => [k, []]));
const SIDE = new Set(['dt-kiosk', 'mk-juice', 'mk-barrels', 'nc-amps', 'dk-nets']); // у этих моделей лицо — к +X, у остальных — к +Z
export const CITY_SETS = Object.fromEntries(Object.entries(SETS).map(([p, ids]) => [p, Object.fromEntries(ids.map(k => [k, { model: k, list: () => CITY_SPOTS[k], turn: SIDE.has(k) ? -Math.PI / 2 : 0 }]))]));
export const CITY_STAT = { by: {}, hatches: 0, grates: 0, meters: 0 };
// вид → [радиус препятствия, высота]
const R0 = { 'dt-kiosk': [0.92, 2.8], 'dt-hotdog': [0.8, 1.3], 'dt-bike': [0.85, 1.1], 'dt-vending': [0.5, 1.9], 'dt-statue': [1.0, 3], 'mk-domino': [0.95, 1.0], 'mk-juice': [1.1, 2.4], 'mk-barrels': [0.6, 1.4], 'mk-spices': [0.75, 1.0], 'mk-parrots': [0.36, 2.0], 'dk-forklift': [0.95, 2.2], 'dk-pallets': [0.72, 1.8], 'dk-drums': [0.75, 1.4], 'dk-nets': [0.95, 1.4], 'vl-fountain': [1.22, 2.5], 'vl-topiary': [0.5, 1.9], 'vl-pots': [0.5, 1.2], 'nb-ropes': [0.62, 1.1], 'nb-photo': [0.58, 2.2], 'sp-rack': [0.8, 2.2], 'sp-scope': [0.42, 1.8], 'nc-camper': [1.35, 2.5], 'nc-amps': [0.85, 2.1] };
// район → [вид, сколько, где]: curb — у бордюра лицом к домам, wall — у стены лицом к улице, door — по бокам входа, yard — во дворах и на площадках
const WANT = {
  'Даунтаун': [['dt-kiosk', 5, 'curb'], ['dt-hotdog', 5, 'curb'], ['dt-bike', 6, 'curb'], ['dt-vending', 8, 'wall'], ['dt-statue', 3, 'yard'], ['vl-topiary', 5, 'door']],
  'Старый рынок': [['mk-domino', 5, 'wall'], ['mk-juice', 5, 'curb'], ['mk-barrels', 7, 'wall'], ['mk-spices', 6, 'wall'], ['mk-parrots', 7, 'wall'], ['vl-pots', 6, 'door']],
  'Доки': [['dk-forklift', 3, 'yard'], ['dk-pallets', 9, 'wall'], ['dk-drums', 8, 'wall'], ['dk-nets', 4, 'wall'], ['dt-vending', 3, 'wall']],
  'Порт': [['dk-forklift', 3, 'yard'], ['dk-nets', 5, 'yard'], ['dk-pallets', 5, 'yard'], ['dk-drums', 5, 'yard']],
  'Остров Фламинго': [['vl-fountain', 4, 'yard'], ['vl-topiary', 8, 'wall'], ['vl-pots', 8, 'wall'], ['dt-bike', 2, 'curb']],
  'Норт-Бич': [['nb-ropes', 4, 'door'], ['nb-photo', 4, 'wall'], ['vl-topiary', 4, 'door'], ['dt-bike', 4, 'curb'], ['dt-hotdog', 2, 'curb']],
  'Саут-Пойнт': [['sp-rack', 6, 'wall'], ['mk-juice', 3, 'curb'], ['dt-bike', 4, 'curb'], ['vl-pots', 4, 'door']],
  'Пальмера': [['vl-fountain', 2, 'yard'], ['vl-pots', 8, 'wall'], ['vl-topiary', 6, 'wall']],
  'Каньон': [['nc-camper', 4, 'yard']], 'Холмы Кондора': [['nc-camper', 3, 'yard'], ['vl-topiary', 5, 'wall']],
  'Гитарный квартал': [['nc-amps', 6, 'wall'], ['nb-photo', 2, 'wall'], ['dt-hotdog', 3, 'curb'], ['dt-bike', 5, 'curb'], ['dt-kiosk', 2, 'curb']],
  'Сансет-Хайтс': [['vl-pots', 9, 'wall'], ['dt-bike', 5, 'curb'], ['dt-vending', 3, 'wall'], ['mk-juice', 2, 'curb']],
};
const GAP = 22; // одинаковые предметы — не ближе, м

export function cityDeco(world) {
  const R = rng(2828), cuts = hallCuts(), all = [], pp = {};
  const nearRamp = (x, z) => RAMPS.some(r => { const dx = x - r.x, dz = z - r.z, u = dx * r.fx + dz * r.fz, v = Math.abs(dx * r.fz - dz * r.fx); return u > -40 && u < 60 && v < 9; });
  const far = (L, x, z, d) => !L.some(p => Math.abs(p[0] - x) < d && Math.abs(p[1] - z) < d && Math.hypot(p[0] - x, p[1] - z) < d);
  const ok = (x, z, r) => clearAt(x, z, r) && !nearRamp(x, z) && !inOcean(x, z) && !PLACES.some(p => Math.hypot(p.x - x, p.z - z) < 4.5 + r) && !cuts.some(c => x > c.x0 - r - 1 && x < c.x1 + r + 1 && z > c.z0 - r - 1 && z < c.z1 + r + 1) && !SIGN_SPOTS.some(s => Math.hypot(s.x - x, s.z - z) < 1.6 + r) && !tunnelAt(x, z, 8) && !overAt(x, z, 6);
  const yOf = (x, z) => z < NZ ? terrainY(x, z) + CURB : CURB;
  const flat = (x, z) => z >= NZ || Math.max(...[[1, 0], [-1, 0], [0, 1], [0, -1]].map(([a, b]) => Math.abs(terrainY(x + a, z + b) - terrainY(x, z)))) < 0.07;
  const put = (k, x, z, ry) => { const [r, h] = R0[k], y = yOf(x, z); CITY_SPOTS[k].push({ x, y, z, ry, sc: 1, v: 0 }); if (z < NZ) addCircle(x, z, r, k); else addCircle(x, z, r, k, 0, h); CITY_STAT.by[k] = (CITY_STAT.by[k] || 0) + 1; all.push([x, z]); };
  // точка вдоль улицы: s — от начала, off — вбок от оси; на севере улицы кривые
  const at = (e, s, off) => { if (e.gen) { const p = edgePoint(e, e.a, s, pp); return [p.x - p.dz * off, p.z + p.dx * off, p.dx, p.dz]; } const a = nodes[e.a]; return [a.x + e.dx * s - e.dz * off, a.z + e.dz * s + e.dx * off, e.dx, e.dz]; };
  // места у бордюра и у стен: через 3,4 м вдоль всех улиц
  const line = { curb: [], wall: [] };
  for (const e of edges) {
    if (e.bridge || e.hwy || e.type === 'fwy') continue;
    for (const side of [-1, 1]) for (let s = 13; s < e.len - 13; s += 3.4) {
      const c = at(e, s, side * (e.hw + 0.6)); if (surface(c[0], c[1]) !== 'walk') continue; let w = 0.6; while (w < 8 && surface(...at(e, s, side * (e.hw + w + 0.3)).slice(0, 2)) === 'walk') w += 0.3; if (w < 2.6) continue;
      const D = districtAt(c[0], c[1]), out = Math.atan2(-side * c[3], side * c[2]); // out — от дороги к домам
      line.curb.push({ e, s, side, w, D, out }); line.wall.push({ e, s, side, w, D, out });
    }
  }
  for (const L of Object.values(line)) for (let i = L.length - 1; i > 0; i--) { const j = (R() * (i + 1)) | 0; [L[i], L[j]] = [L[j], L[i]]; }
  const doors = FACE.doors.slice(); for (let i = doors.length - 1; i > 0; i--) { const j = (R() * (i + 1)) | 0; [doors[i], doors[j]] = [doors[j], doors[i]]; }
  for (const [D, list] of Object.entries(WANT)) for (const [k, n, where] of list) {
    const r = R0[k][0], mine = CITY_SPOTS[k].map(p => [p.x, p.z]); let left = n; const done = (x, z, ry) => { put(k, x, z, ry); mine.push([x, z]); left--; };
    if (where === 'curb' || where === 'wall') for (const q of line[where]) {
      if (!left) break; if (q.D !== D) continue; const off = where === 'curb' ? q.e.hw + 0.35 + r : q.e.hw + q.w - r - 0.12; if (where === 'curb' && q.w - 0.35 - 2 * r < 1.5) continue; if (where === 'wall' && q.w - 2 * r < 1.5) continue;
      const p = at(q.e, q.s, q.side * off); if (surface(p[0], p[1]) !== 'walk' || !flat(p[0], p[1]) || !far(mine, p[0], p[1], GAP) || !ok(p[0], p[1], r + 0.15) || (where === 'wall' && !far(doors, p[0], p[1], 1.9 + r))) continue; done(p[0], p[1], where === 'curb' ? q.out : q.out + Math.PI);
    } else if (where === 'door') for (const d of doors) {
      if (!left) break; if (districtAt(d[0], d[1]) !== D || !far(mine, d[0], d[1], GAP)) continue; const [nx, nz] = [d[2], d[3]], ry = Math.atan2(nx, nz), P = [-1, 1].map(s => [d[0] + nz * s * (1.25 + r) + nx * (r - 0.35), d[1] - nx * s * (1.25 + r) + nz * (r - 0.35)]); if (!P.every(p => ok(p[0], p[1], r) && flat(p[0], p[1]))) continue;
      for (const p of P) put(k, p[0], p[1], ry); mine.push([d[0], d[1]]); left--;
    } else for (let t = 0; t < 2600 && left; t++) {
      const B = BOX[D]; if (!B) break; const x = R.range(B[0], B[2]), z = R.range(B[1], B[3]); if (districtAt(x, z) !== D) continue; const s = surface(x, z); if (s !== 'block' && s !== 'yard' && s !== 'grass') continue;
      if (!flat(x, z) || !far(mine, x, z, GAP) || !far(doors, x, z, 2.6 + r) || !ok(x, z, r + 0.7)) continue; done(x, z, Math.round(R() * 4) * Math.PI / 2 + R.range(-0.2, 0.2));
    }
  }
  // за домино сидят и болеют
  for (const q of CITY_SPOTS['mk-domino']) for (const [a, d] of [[0, 1], [Math.PI, 1], [Math.PI / 2, 0]]) { const x = q.x + Math.sin(q.ry + a) * (d ? 0.72 : 1.35), z = q.z + Math.cos(q.ry + a) * (d ? 0.72 : 1.35); if (d) world.person(x, z, q.ry + a + Math.PI, { y: q.y + 0.02, pose: 'sit' }); else if (clearAt(x, z, 0.1)) world.person(x, z, q.ry + a + Math.PI, { y: q.y }); }
  // подзорные трубы на набережной у пляжа — лицом к океану
  for (let z = 96, n = 0; z < 226 && n < 5; z += 3) for (const x of [EAST.x1 - 1.1, EAST.x1 - 2.2]) if (surface(x, z) === 'walk' && far(CITY_SPOTS['sp-scope'].map(p => [p.x, p.z]), x, z, 24) && ok(x, z, 0.6)) { put('sp-scope', x, z, Math.PI / 2); n++; break; }
  roads(world, at);
}
const BOX = { 'Даунтаун': [-300, -228, -75, -76], 'Доки': [-300, 76, -75, 228], 'Порт': [-300, 228, -76, 335], 'Остров Фламинго': [40, -76, 115, 76], 'Пальмера': [-300, -560, -170, -355], 'Каньон': [-170, -580, 48, -355], 'Холмы Кондора': [-300, -800, 56, -560] };
// люки посреди полос, решётки у бордюров перед перекрёстками, счётчики парковки там, где много лавок
function roads(world, at) {
  const lay = (k, x, y, z, ry) => { const m = new THREE.Matrix4().makeRotationY(ry); m.setPosition(x, y, z); unit(world, m, k, 0, 0, 0, 0, 0); }, PAY = new Set(['Даунтаун', 'Норт-Бич', 'Саут-Пойнт', 'Гитарный квартал', 'Старый рынок']);
  for (const e of edges) {
    if (e.bridge || e.hwy || e.type === 'fwy') continue; const R = rng(Math.round(e.len * 13) + e.a.toString().length * 7 + 1), y = (x, z) => z < NZ ? terrainY(x, z) + 0.014 : 0.014, lvl = (p) => p[1] >= NZ || (Math.abs(terrainY(p[0] + p[2], p[1] + p[3]) - terrainY(p[0] - p[2], p[1] - p[3])) < 0.05 && !tunnelAt(p[0], p[1], 6) && !overAt(p[0], p[1], 6));
    for (let s = 18 + R() * 14; s < e.len - 14; s += 36 + R() * 18) { const p = at(e, s, (R() < 0.5 ? -1 : 1) * e.hw * 0.46); if (inOcean(p[0], p[1]) || !lvl(p) || surface(p[0], p[1]) !== 'road') continue; lay('hatch', p[0], y(p[0], p[1]), p[1], R() * 6); CITY_STAT.hatches++; }
    for (const s of [15, e.len - 15]) for (const side of [-1, 1]) { const p = at(e, s, side * (e.hw - 0.27)); if (e.len < 34 || inOcean(p[0], p[1]) || !lvl(p) || surface(p[0], p[1]) !== 'road') continue; lay('grate', p[0], y(p[0], p[1]), p[1], Math.atan2(p[2], p[3])); CITY_STAT.grates++; }
    for (let s = 20; s < e.len - 18; s += 15.6) { const p = at(e, s, e.hw + 0.45); if (!PAY.has(districtAt(p[0], p[1])) || inOcean(p[0], p[1]) || surface(p[0], p[1]) !== 'walk' || !lvl(p) || !clearAt(p[0], p[1], 0.3) || PLACES.some(q => Math.hypot(q.x - p[0], q.z - p[1]) < 4)) continue; OCEAN_SPOTS.meter.push({ x: p[0], y: p[1] < NZ ? terrainY(p[0], p[1]) + CURB : CURB, z: p[1], ry: Math.atan2(-p[3], p[2]), sc: 1, v: 0 }); if (p[1] < NZ) addCircle(p[0], p[1], 0.18, 'post'); else addCircle(p[0], p[1], 0.18, 'post', 0, 1.4); CITY_STAT.meters++; }
  }
}
