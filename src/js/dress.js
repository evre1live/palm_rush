// Улица как на концептах (этап 6): вазоны с бугенвиллеей вдоль тротуаров и у входов, мотороллеры у кафе и магазинов,
// фрукты в ящиках у прилавков рынка, доски для сёрфинга у сёрф-лавки и на пляже, столбики со светом на набережной.
// Модели — Tripo (pp-*): места пишет dressCity при сборке города, рисует их второй набор StreetProps (DRESS) — копиями,
// только ближние к камере. Пока модели не пришли, на этих местах пусто, но препятствия уже стоят.
import { inOcean } from './ocean.js';
import { edges, nodes, surface, addCircle, addRect, addSeg, queryColliders, removeCollider, CURB, SW, BEACH, ISLANDS } from './map.js';
import { PLACES, FRUIT, SURF } from './plan.js';
import { rng } from './geom.js';
import { halo, pool, GL } from './props.js';
import { stanchion, rope } from './deco.js';
import { hallCuts } from './halls.js';
import { RAMPS } from './ramps.js';

// места моделей: { x, y, z, ry, sc, v } — v — номер перекраски (см. paint)
export const DRESS_SPOTS = { planter: [], scooter: [], fruit: [], surf: [], trash: [], boxes: [] };
export const DRESS = {
  planter: { model: 'pp-planter', list: () => DRESS_SPOTS.planter, paint: [null, 0xff7a3c, 0xb46cff, 0xff3f6a] }, // бугенвиллея розовая, оранжевая, сиреневая, алая
  scooter: { model: 'pp-scooter', list: () => DRESS_SPOTS.scooter, paint: [null, 0xff8fa8, 0xffc94a, 0x6fb8e0, 0xf4efe6] },
  fruit: { model: 'pp-fruit', list: () => DRESS_SPOTS.fruit },
  surf: { model: 'pp-surf', list: () => DRESS_SPOTS.surf },
  trash: { model: 'pp-trash', list: () => DRESS_SPOTS.trash }, // этап 15: мешки с мусором и коробки у стен — город вблизи живой
  boxes: { model: 'pp-boxes', list: () => DRESS_SPOTS.boxes },
};
export const DRESS_IDS = Object.values(DRESS).map(t => t.model);
// плотность: вазон между пальмами и фонарями у бордюра — с такой вероятностью (по районам), мотороллеры — пачкой у входов
export const DENSE = { planterCurb: { E: 0.62, W: 0.45, S: 0.35 }, planterWall: { E: 0.45, W: 0.25, S: 0.2 }, scooterCurb: { E: 0.1, W: 0.07, S: 0.04 }, door: 0.85, bollardStep: 4.2 };

const _q = [];
// свободно ли место радиусом r: не задевает домов, столбов, скамеек и уже поставленного
export function clearAt(x, z, r) {
  queryColliders(x, z, r + 0.2, _q);
  for (const o of _q) {
    if (o.dead) continue;
    if (o.t === 0) { const dx = Math.max(o.x0 - x, 0, x - o.x1), dz = Math.max(o.z0 - z, 0, z - o.z1); if (dx * dx + dz * dz < r * r) return false; }
    else if (o.t === 1) { if (Math.hypot(o.x - x, o.z - z) < o.r + r) return false; }
    else { const ax = o.x1 - o.x0, az = o.z1 - o.z0, L2 = ax * ax + az * az || 1, t = Math.max(0, Math.min(1, ((x - o.x0) * ax + (z - o.z0) * az) / L2)); if (Math.hypot(o.x0 + ax * t - x, o.z0 + az * t - z) < o.r + r) return false; }
  }
  return true;
}
const islandOf = (x, z) => { for (const I of ISLANDS) if (x >= I.x0 && x <= I.x1 && z >= I.z0 && z <= I.z1) return I.id; return null; };
const nearPlace = (x, z, r) => PLACES.some(p => Math.hypot(p.x - x, p.z - z) < r);

// столбик со светящимся пояском (концепт 04): ночью светится, днём — просто столбик
function litBollard(b, x, z) {
  b.cyl(x, CURB, z, 0.17, 0.15, 0.08, 10, 0x1f4d55);                        // цоколь
  b.cyl(x, CURB + 0.08, z, 0.14, 0.13, 0.62, 10, 0x2a6a72);                  // бирюзовый, как фонари
  b.cyl(x, CURB + 0.7, z, 0.135, 0.135, 0.13, 10, 0xffe2a8, { g: GL(1) });   // светящийся поясок: вечером горит
  b.ball(x, CURB + 0.86, z, 0.15, 0.08, 0.15, 0x1f4d55, { ws: 10, hs: 3 });  // шляпка
}

export function dressCity(world, beach) {
  const R = rng(6060);
  // у ювелирного, банка и казино вазонов нет: дом с ними раскрывается в зал, и всё у фасада исчезает вместе с ним (этап 7)
  const holes = hallCuts(), clear = (x, z, r) => !holes.some(c => x > c.x0 - r && x < c.x1 + r && z > c.z0 - r && z < c.z1 + r) && clearAt(x, z, r);
  const put = (k, x, z, ry, o = {}) => { const q = { x, y: o.y !== undefined ? o.y : CURB, z, ry, sc: o.sc || 1, v: o.v || 0 }; DRESS_SPOTS[k].push(q); return q; };
  const planter = (x, z, ry) => { if (!clear(x, z, 0.62)) return false; const q = put('planter', x, z, ry, { v: R.int(0, 3), sc: R.range(1.0, 1.25) }); q.col = addCircle(x, z, 0.55, 'pot', 0, 1.2); return true; };
  const scooter = (x, z, ry) => { if (!clear(x, z, 0.85)) return false; const q = put('scooter', x, z, ry, { v: R.int(0, 4) }); q.col = addCircle(x, z, 0.6, 'scooter', 0, 1.1); return true; };
  // 1) у бордюра — между пальмами, фонарями и скамейками (их места — середины шага street.js: 6,9 м)
  for (const e of edges) {
    if (e.bridge || e.hwy || e.gen) continue;
    const a = nodes[e.a], dx = e.dx, dz = e.dz, isl = a.isl || islandOf(a.x, a.z) || 'W';
    const P = (s, l) => [a.x + dx * s - dz * l, a.z + dz * s + dx * l];
    for (const side of [-1, 1]) {
      const mid = P(e.len / 2, side * (e.hw + SW + 1.2)); if (surface(mid[0], mid[1]) !== 'block') continue; // набережная — без вазонов: там скамейки и вид на воду
      const s0 = 12, s1 = e.len - 12, n = Math.max(2, Math.round((s1 - s0) / 6.9)), step = (s1 - s0) / n, ry = Math.atan2(-side * dz, -side * dx);
      for (let i = 0; i < n; i++) {
        const s = s0 + (i + 0.5) * step + R.range(-0.6, 0.6), p = P(s, side * (e.hw + 1.05)), t = R();
        if (nearPlace(p[0], p[1], 2.2)) continue;
        if (t < DENSE.planterCurb[isl] * (inOcean(p[0], p[1]) ? 0.35 : 1)) planter(p[0], p[1], R() * 6.28);
        else if (t < DENSE.planterCurb[isl] + DENSE.scooterCurb[isl]) { const q = P(s, side * (e.hw + 1.25)); scooter(q[0], q[1], ry + Math.PI / 2 + R.range(-0.25, 0.25)); } // поперёк бордюра, колесом к дороге
      }
    }
  }
  // 1б) у фасадов: вазоны вдоль домов, через один-два шага, — плотнее на Бич-Айленде (концепт 01)
  for (const e of edges) {
    if (e.bridge || e.hwy || e.gen) continue;
    const a = nodes[e.a], dx = e.dx, dz = e.dz, isl = a.isl || islandOf(a.x, a.z) || 'W', pk = DENSE.planterWall[isl];
    const P = (s, l) => [a.x + dx * s - dz * l, a.z + dz * s + dx * l];
    for (const side of [-1, 1]) {
      const mid = P(e.len / 2, side * (e.hw + SW + 1.2)); if (surface(mid[0], mid[1]) !== 'block') continue;
      for (let s = 14; s < e.len - 14; s += R.range(6.5, 9.5)) { if (R() > pk) continue; const p = P(s, side * (e.hw + SW - 0.75)); if (nearPlace(p[0], p[1], 3.4) || surface(p[0], p[1]) !== 'walk') continue; planter(p[0], p[1], R() * 6.28); }
    }
  }
  // 1в) у стен (этап 15): мешки с мусором и коробки — реже вазонов, не у входов; свой счётчик случайностей: остальное — как было
  // у трамплинов (этап 10.2) — ничего: разгон и полёт свободны (40 м назад от трамплина и 60 м вперёд, полоса 9 м)
  const nearRamp = (x, z) => RAMPS.some(r => { const dx = x - r.x, dz = z - r.z, u = dx * r.fx + dz * r.fz, v = Math.abs(dx * r.fz - dz * r.fx); return u > -40 && u < 60 && v < 9; });
  { const Rt = rng(1515), litter = (k, x, z, ry) => { if (nearRamp(x, z) || !clear(x, z, 0.7)) return false; const q = put(k, x, z, ry, { sc: Rt.range(0.9, 1.1) }); q.col = addCircle(x, z, 0.5, 'crate', 0, 1.0); return true; };
    for (const e of edges) {
      if (e.bridge || e.hwy || e.gen) continue;
      const a = nodes[e.a], dx = e.dx, dz = e.dz, P = (s, l) => [a.x + dx * s - dz * l, a.z + dz * s + dx * l];
      for (const side of [-1, 1]) {
        const mid = P(e.len / 2, side * (e.hw + SW + 1.2)); if (surface(mid[0], mid[1]) !== 'block') continue;
        for (let s = 9; s < e.len - 9; s += Rt.range(16, 28)) { if (Rt() > 0.38) continue; const p = P(s, side * (e.hw + SW - 0.6)); if (nearPlace(p[0], p[1], 4.5) || surface(p[0], p[1]) !== 'walk') continue;
          litter(Rt() < 0.55 ? 'trash' : 'boxes', p[0], p[1], Math.atan2(dx, dz) + (side > 0 ? Math.PI : 0) + Rt.range(-0.4, 0.4)); }
      }
    } }
  // 2) у входов в заведения: вазоны по бокам двери, у кафе, клуба и отеля — мотороллеры у бордюра
  for (const p of PLACES) {
    if (!['rob', 'gun', 'spray', 'spot', 'home', 'hospital', 'repair', 'police'].includes(p.kind) || p.id === 'lane' || p.id === 'export') continue;
    const tx = -p.nz, tz = p.nx; // вдоль фасада
    if (surface(p.x, p.z) === 'walk' && !inOcean(p.x, p.z)) for (const u of [-2.5, 2.5]) if (R() < DENSE.door) planter(p.x + tx * u - p.nx * 1.4, p.z + tz * u - p.nz * 1.4, R() * 6.28);
    const want = { club: 4, home: 3, cafe: 3, diner1: 2, diner2: 2, rio: 2, store: 2, laundry: 1, market: 0 }[p.id] ?? (p.kind === 'rob' ? 1 : 0);
    let got = 0; for (let k = 0; k < 10 && got < want; k++) {
      const u = (k % 2 ? 1 : -1) * (4.2 + Math.floor(k / 2) * 1.1), x = p.x + tx * u + p.nx * 1.1, z = p.z + tz * u + p.nz * 1.1;
      if (surface(x, z) === 'walk' && scooter(x, z, Math.atan2(p.nx, p.nz) + R.range(-0.3, 0.3))) got++;
    }
  }
  // 3) столбики со светом: набережная Оушен-драйв у пляжа и подъезд к отелю (концепты 01, 04)
  { const x = BEACH.x0 - 1.1; for (let z = BEACH.z0 + 6; z < BEACH.z1 - 6; z += DENSE.bollardStep) { if (!clear(x, z, 0.25) || surface(x, z) !== 'walk') continue; const ch = world.at(x, z); litBollard(ch.main, x, z); addCircle(x, z, 0.14, 'post', 0, 0.8); if (Math.round(z / DENSE.bollardStep) % 2 === 0) haloAt(ch, x, z); } }
  const home = PLACES.find(p => p.id === 'home');
  if (home) for (const u of [-5.5, -3.8, 3.8, 5.5]) { const x = home.x - home.nz * u + home.nx * 1.9, z = home.z + home.nx * u + home.nz * 1.9; if (!clear(x, z, 0.25) || surface(x, z) !== 'walk') continue; const ch = world.at(x, z); litBollard(ch.main, x, z); addCircle(x, z, 0.14, 'post', 0, 0.8); haloAt(ch, x, z); }
  // 4) доски для сёрфинга: у сёрф-лавки (её место пишет plan.js в SURF) и у выходов на пляж
  for (const s of SURF) if (clear(s.x, s.z, 0.6)) { put('surf', s.x, s.z, s.ry); addRect(s.x - 0.4, s.z - 0.4, s.x + 0.4, s.z + 0.4, 'surf'); }
  if (beach && beach.gaps) for (const [g0, g1] of beach.gaps.slice(0, 6)) { const x = BEACH.x0 + 3.2, z = (g0 + g1) / 2 + 4.5; if (surface(x, z) === 'sand' && clear(x, z, 0.8)) { put('surf', x, z, Math.PI / 2, { y: CURB - 0.06 }); addRect(x - 0.45, z - 1.0, x + 0.45, z + 1.0, 'surf'); } }
  // 6) клуб «Фламинго»: красная дорожка от двери до бордюра, вдоль фасада — стойки с канатом; ночью у входа очередь (концепт 04)
  { const c = PLACES.find(p => p.id === 'club'); if (c) {
    const nx = c.nx, nz = c.nz, tx = -nz, tz = nx, fx = c.x - nx * 2.6, fz = c.z - nz * 2.6, ch = world.at(c.x, c.z), b = ch.main, y = CURB + 0.012;
    const P = (u, w) => [fx + tx * u + nx * w, y, fz + tz * u + nz * w];
    b.quad(P(-1.1, 0.05), P(1.1, 0.05), P(1.1, 4.3), P(-1.1, 4.3), 0xc8202a); b.quad(P(-1.25, 0.05), P(-1.1, 0.05), P(-1.1, 4.3), P(-1.25, 4.3), 0xf2d27a); b.quad(P(1.1, 0.05), P(1.25, 0.05), P(1.25, 4.3), P(1.1, 4.3), 0xf2d27a);
    const posts = []; for (let u = 1.6; u <= 9.7; u += 2.0) { const [x, , z] = P(u, 1.15); stanchion(b, x, z); posts.push([x, z]); }
    for (let i = 1; i < posts.length; i++) { rope(b, posts[i - 1][0], posts[i - 1][1], posts[i][0], posts[i][1]); addSeg(posts[i - 1][0], posts[i - 1][1], posts[i][0], posts[i][1], 0.06, 'rope', 0, 1.1); }
    const R2 = rng(4747), tops = [0xff5fa2, 0x62f0e0, 0xffd84a, 0xfff6ea, 0x8a6cff, 0xff8a3c, 0x111111];
    for (let k = 0; k < 7; k++) { const [x, , z] = P(2.1 + k * 1.12 + R2.range(-0.15, 0.15), 0.55); world.person(x, z, Math.atan2(-tx, -tz) + R2.range(-0.4, 0.4), { y: CURB, night: true, top: tops[k], legs: k % 2 ? 'dress' : undefined, bag: k === 2 ? 'tote' : null }); }
    { const [x, , z] = P(-1.7, 0.9); world.person(x, z, Math.atan2(nx, nz), { y: CURB, night: true, top: 0x15151a, bottom: 0x15151a, glasses: true, h: 1.1 }); } // охранник у двери
    for (let k = 0; k < 4; k++) { const [x, , z] = P(-4.5 - k * 1.4, 2.6 + (k % 2) * 0.8); world.person(x, z, R2.range(0, 6.28), { y: CURB, night: true, top: tops[(k + 3) % 7], legs: k % 2 ? 'dress' : undefined }); } // компании у бордюра
    halo(ch.halo, fx + nx * 0.4, CURB + 3.0, fz + nz * 0.4, 2.6, 0xff4fa0); pool(ch.halo, fx + nx * 1.5, fz + nz * 1.5, 7, 0x8a2a5a); // розовый свет над входом
  } }
  // 5) фрукты у прилавков рынка (места пишет plan.js в FRUIT)
  for (const f of FRUIT) if (clear(f.x, f.z, 0.55)) { put('fruit', f.x, f.z, f.ry, { y: CURB + 0.02 }); addRect(f.x - 0.5, f.z - 0.5, f.x + 0.5, f.z + 0.5, 'crate'); }
  return { planter: DRESS_SPOTS.planter.length, scooter: DRESS_SPOTS.scooter.length, fruit: DRESS_SPOTS.fruit.length, surf: DRESS_SPOTS.surf.length };
}
function haloAt(ch, x, z) { halo(ch.halo, x, CURB + 0.68, z, 0.9, 0xffc878); pool(ch.halo, x, z, 3.2, 0x6a4a22); } // ночью — ореол и пятно света на плитке

// машины на стоянках, у автосалонов и у клиники должны выезжать: вазоны и мотороллеры на их пути убираются
// (spots — места машин: x, z, a — куда смотрит нос). Путь — от 6 м позади до 26 м впереди, шириной 2,6 м в каждую сторону
export const KEEP_OUT = { back: 6, ahead: 26, half: 2.6 };
export function pruneDress(spots) {
  let n = 0;
  for (const k of ['planter', 'scooter']) {
    const L = DRESS_SPOTS[k];
    for (let i = L.length - 1; i >= 0; i--) {
      const q = L[i];
      for (const s of spots) {
        const fx = Math.sin(s.a), fz = Math.cos(s.a), dx = q.x - s.x, dz = q.z - s.z, t = dx * fx + dz * fz;
        if (t < -KEEP_OUT.back || t > KEEP_OUT.ahead || Math.abs(dx * fz - dz * fx) > KEEP_OUT.half) continue;
        if (q.col) removeCollider(q.col); L.splice(i, 1); n++; break;
      }
    }
  }
  return n;
}
