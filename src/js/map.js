// Карта Неон-Бэй: материк, Бич-Айленд и остров Фламинго между ними; сетка дорог, мосты, кварталы, пляж и порт, граф дорог.
// Устройство — как в «Такси» (Пальма-Бэй), но острова и мосты заданы списками, а не поимённо: суша — прямоугольники сетки улиц
// плюс «пристройки» (пляж, порт, причалы).
export const SW = 4.6;      // тротуар
export const PW = 6.0;      // набережная
export const BW = 3.4;      // тротуар на мосту
export const CURB = 0.14;
export const WATER_Y = -1.9;
export const RT = { ave: { hw: 6.4, lanes: 2, lw: 3.2 }, st: { hw: 3.7, lanes: 1, lw: 3.7 }, fwy: { hw: 7.8, lanes: 2, lw: 3.3, med: 0.5 } };

// улицы с севера на юг (x) и с запада на восток (z)
export const VX = [-300, -225, -150, -75, 40, 115, 220, 295, 370];
export const VT = ['st', 'st', 'ave', 'st', 'st', 'st', 'st', 'ave', 'st'];
export const HZ = [-228, -152, -76, 0, 76, 152, 228];
export const HT = ['st', 'st', 'ave', 'st', 'st', 'st', 'ave'];
export const VNAME = ['Западная набережная', 'ул. Манго', 'проспект Пальм', 'Бэйшор-драйв', 'Вест-Айленд-роуд', 'Ист-Айленд-роуд', 'Бэй-роуд', 'Фламинго-авеню', 'Оушен-драйв'];
export const HNAME = ['Северная дамба', 'ул. Лайм', 'бульвар Заката', 'ул. Коралловая', 'ул. Орхидей', 'ул. Портовая', 'Портовое шоссе'];

const vhw = i => RT[VT[i]].hw, hhw = j => RT[HT[j]].hw;
// острова: столбцы улиц i0…i1 и ряды j0…j1; суша — до края набережных
export const ISLANDS = [
  { id: 'W', name: 'Материк', i0: 0, i1: 3, j0: 0, j1: 6 },
  { id: 'S', name: 'Остров Фламинго', i0: 4, i1: 5, j0: 2, j1: 4 },
  { id: 'E', name: 'Бич-Айленд', i0: 6, i1: 8, j0: 0, j1: 6 },
];
for (const I of ISLANDS) Object.assign(I, { x0: VX[I.i0] - vhw(I.i0) - PW, x1: VX[I.i1] + vhw(I.i1) + PW, z0: HZ[I.j0] - hhw(I.j0) - PW, z1: HZ[I.j1] + hhw(I.j1) + PW, bridges: [], blocks: [] });
export const islandOf = (i, j) => ISLANDS.find(I => i >= I.i0 && i <= I.i1 && j >= I.j0 && j <= I.j1) || null;
export const MAIN = ISLANDS[0], STAR = ISLANDS[1], EAST = ISLANDS[2];
// ширина тротуара у улицы на острове: у крайних улиц — набережная
export const vWest = (i, I) => (I && i === I.i0) ? PW : SW;
export const vEast = (i, I) => (I && i === I.i1) ? PW : SW;
export const hNorth = (j, I) => (I && j === I.j0) ? PW : SW;
export const hSouth = (j, I) => (I && j === I.j1) ? PW : SW;

// мосты — вдоль рядов улиц: от узла (ia, j) до узла (ib, j) над водой между островами
export const BRIDGES = [
  { id: 'north', j: 0, ia: 3, ib: 6, kind: 'stone', name: 'Северная дамба' },
  { id: 'sunsetW', j: 2, ia: 3, ib: 4, kind: 'truss', name: 'мост Заката' },
  { id: 'sunsetE', j: 2, ia: 5, ib: 6, kind: 'truss', name: 'мост Заката' },
  { id: 'orchidW', j: 4, ia: 3, ib: 4, kind: 'stone', name: 'мост Орхидей' },
  { id: 'orchidE', j: 4, ia: 5, ib: 6, kind: 'stone', name: 'мост Орхидей' },
  { id: 'bay', j: 6, ia: 3, ib: 6, kind: 'arch', name: 'мост через залив' },
];
for (const B of BRIDGES) {
  const A = islandOf(B.ia, B.j), Bn = islandOf(B.ib, B.j);
  Object.assign(B, { h: true, z: HZ[B.j], hw: hhw(B.j), half: hhw(B.j) + BW, x0: A.x1, x1: Bn.x0, A, B: Bn });
  A.bridges.push(B); Bn.bridges.push(B);
}
// пристройки к островам: пляж (песок с уклоном к воде), порт (бетон вровень с дорогой), причалы (настил)
// surf: 'sand' | 'yard' | 'wood'; у пляжа dry — ширина сухого песка, дальше — пологий уход в воду
export const LANDS = [];
export const BEACH = { id: 'beach', surf: 'sand', x0: EAST.x1, x1: EAST.x1 + 38, z0: EAST.z0 + 8, z1: EAST.z1 - 8, dry: 27 };
export const PORT = { id: 'port', surf: 'yard', x0: MAIN.x0, x1: -150, z0: MAIN.z1, z1: MAIN.z1 + 96 };
// второй причал порта — через канал шириной 14 м (трамплин «Прыжок в порту» бьёт через него)
export const DOCK = { id: 'dock', surf: 'yard', x0: -136, x1: -78, z0: MAIN.z1, z1: MAIN.z1 + 96 };
LANDS.push(BEACH, PORT, DOCK);
// въезды в порт: дорога поперёк южной набережной материка
MAIN.drives = [[-272, -258], [-197, -183], [-116, -102]].map(([a, b]) => ({ x0: a, x1: b, z0: HZ[6] + hhw(6), z1: MAIN.z1 }));
// причалы марины на Бич-Айленде (со стороны залива) и пирс у пляжа; добавляются до сборки земли
export function addLand(o) { LANDS.push(o); return o; }
export const BOUNDS = { x0: -450, x1: 520, z0: -370, z1: 430 };

// ---------- узлы и рёбра ----------
export const nodes = [];
export const edges = [];
const NODE = new Map();
const addNode = (i, j) => { const n = { id: nodes.length, i, j, x: VX[i], z: HZ[j], bx: vhw(i), bz: hhw(j), out: [], isl: islandOf(i, j).id }; nodes.push(n); NODE.set(i * 16 + j, n); };
for (const I of ISLANDS) for (let i = I.i0; i <= I.i1; i++) for (let j = I.j0; j <= I.j1; j++) addNode(i, j);
export const nodeAt = (i, j) => NODE.get(i * 16 + j);
// Ребро — отрезок от узла a к узлу b вдоль одной из осей. cost — «цена» ребра для маршрутов.
function addEdge(a, b, type, kind, o = {}) {
  const dx = Math.sign(b.x - a.x), dz = Math.sign(b.z - a.z);
  const e = { id: edges.length, a: a.id, b: b.id, type, kind, hw: RT[type].hw, lanes: RT[type].lanes, lw: RT[type].lw, med: RT[type].med || 0, dx, dz, len: Math.hypot(b.x - a.x, b.z - a.z), ...o };
  e.pts = [[a.x, a.z], [b.x, b.z]];
  e.da = [dx, dz]; e.db = [-dx, -dz];
  e.cum = [0, e.len]; e.cost = e.len;
  edges.push(e); a.out.push(e.id); b.out.push(e.id);
  return e;
}
for (const I of ISLANDS) {
  for (let i = I.i0; i <= I.i1; i++) for (let j = I.j0; j < I.j1; j++) addEdge(nodeAt(i, j), nodeAt(i, j + 1), VT[i], 'v', { vi: i, isl: I.id });
  for (let j = I.j0; j <= I.j1; j++) for (let i = I.i0; i < I.i1; i++) addEdge(nodeAt(i, j), nodeAt(i + 1, j), HT[j], 'h', { hj: j, isl: I.id });
}
for (const B of BRIDGES) B.edge = addEdge(nodeAt(B.ia, B.j), nodeAt(B.ib, B.j), HT[B.j], 'h', { hj: B.j, bridge: true, br: B.id }).id;

// эстакад в Неон-Бэй нет: заглушки для машины (car.js)
export function deckProj() { return null; }
export function deckFind() { return null; }
// полуразмер перекрёстка вдоль направления движения
export function boxHalf(node, dx, dz) { return dx !== 0 ? node.bx : node.bz; }
// направление ребра от узла n внутрь ребра
export function dirAt(e, n) { return n === e.a ? e.da : e.db; }
// от центра узла до начала полос ребра e
export function edgeBack(node, e) { const d = dirAt(e, node.id); return boxHalf(node, d[0], d[1]); }
// расстояние от центра узла до стоп-линии и до середины перехода вдоль плеча
export function armOffsets(node, e) {
  const along = edgeBack(node, e);
  return { box: along, cross: along + SW + 2.0, stop: along + SW + 4.1 };
}
// точка на ребре: s метров от узла from; направление (dx, dz) — по ходу от from
export function edgePoint(e, from, s, out = {}) {
  const a = e.pts[0], b = e.pts[1], L = e.len, u = from === e.a ? s : L - s, k = u / L, ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L;
  out.x = a[0] + (b[0] - a[0]) * k; out.z = a[1] + (b[1] - a[1]) * k; out.y = 0;
  if (from === e.a) { out.dx = ux; out.dz = uz; } else { out.dx = -ux; out.dz = -uz; }
  return out;
}
export function onHwy() { return null; }

// ---------- кварталы ----------
export const blocks = [];
// id: буква острова, номер столбца и ряда кварталов на острове (W00…W25, S00, S01, E00…E15)
for (const I of ISLANDS) for (let i = I.i0; i < I.i1; i++) for (let j = I.j0; j < I.j1; j++) {
  const x0 = VX[i] + vhw(i) + SW, x1 = VX[i + 1] - vhw(i + 1) - SW;
  const z0 = HZ[j] + hhw(j) + SW, z1 = HZ[j + 1] - hhw(j + 1) - SW;
  const b = { id: I.id + (i - I.i0) + (j - I.j0), i, j, isl: I.id, x0, x1, z0, z1, cx: (x0 + x1) / 2, cz: (z0 + z1) / 2, w: x1 - x0, d: z1 - z0 };
  blocks.push(b); I.blocks.push(b);
}
export const blockById = id => blocks.find(b => b.id === id);

// ---------- классификация точки ----------
export function onBridge(x, z) {
  for (const b of BRIDGES) if (Math.abs(z - b.z) < b.half && x > b.x0 && x < b.x1) return b;
  return null;
}
export function islandAt(x, z) { for (const I of ISLANDS) if (x >= I.x0 && x <= I.x1 && z >= I.z0 && z <= I.z1) return I; return null; }
export function landAt(x, z) { for (const L of LANDS) if (x > L.x0 && x < L.x1 && z > L.z0 && z < L.z1) return L; return null; }
// сухой ли это песок (у пляжа дальний край уходит под воду)
const landDry = (L, x) => L.surf !== 'sand' || x < L.x0 + L.dry + 3.5;
export function isLand(x, z) { if (islandAt(x, z) || onBridge(x, z)) return true; const L = landAt(x, z); return !!L && landDry(L, x); }
function islSurface(I, x, z) {
  const zr0 = HZ[I.j0] - hhw(I.j0), zr1 = HZ[I.j1] + hhw(I.j1), xr0 = VX[I.i0] - vhw(I.i0), xr1 = VX[I.i1] + vhw(I.i1);
  if (z > zr0 && z < zr1) for (let i = I.i0; i <= I.i1; i++) if (Math.abs(x - VX[i]) < vhw(i)) return 'road';
  if (x > xr0 && x < xr1) for (let j = I.j0; j <= I.j1; j++) if (Math.abs(z - HZ[j]) < hhw(j)) return 'road';
  for (const B of I.bridges) if (Math.abs(z - B.z) < B.hw && (B.A === I ? x >= xr1 - 0.01 : x <= xr0 + 0.01)) return 'road'; // мост поперёк набережной
  for (const d of I.drives || []) if (x > d.x0 && x < d.x1 && z > d.z0 && z < d.z1) return 'road';                          // въезд (в порт) поперёк набережной
  for (const b of I.blocks) if (x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1) return 'block';
  return 'walk';
}
// 'road' | 'walk' | 'block' | 'sand' | 'yard' | 'wood' | 'water'
export function surface(x, z) {
  const I = islandAt(x, z);
  if (I) return islSurface(I, x, z);
  const b = onBridge(x, z); if (b) return Math.abs(z - b.z) < b.hw ? 'road' : 'walk';
  const L = landAt(x, z); if (L && landDry(L, x)) return L.surf;
  return 'water';
}
// скруглённые углы тротуаров: точка в угловой клетке ближе к перекрёстку, чем дуга, считается дорогой
export function surfaceR(x, z) {
  const s = surface(x, z);
  if (s !== 'walk') return s;
  const c = cornerAt(x, z);
  if (c && Math.hypot(x - c.cx, z - c.cz) > c.r) return 'road';
  return s;
}
// высота земли в точке (вода — её гладь)
export function groundY(x, z) {
  const s = surfaceR(x, z);
  if (s === 'road' || s === 'yard') return 0;
  if (s === 'sand') { const L = landAt(x, z); return sandY(L, x); }
  if (s === 'water') return WATER_Y;
  return CURB;
}
// песок: от набережной полого вниз, у воды — круче
export function sandY(L, x) {
  const u = x - L.x0, y0 = CURB - 0.02 - Math.min(u, L.dry) * 0.012;
  return u <= L.dry ? y0 : y0 + (WATER_Y - 0.35 - y0) * Math.min(1, (u - L.dry) / (L.x1 - L.x0 - L.dry));
}
// пол под ногами там, где «вода» (этап 8): у пляжа — песчаное дно (мелко, можно брести), в остальной воде — глубоко, только плыть
export const WADE = 0.55; // глубже этого (м под гладью) — уже плывут
export function seabed(x, z) { const L = landAt(x, z); return L && L.surf === 'sand' ? sandY(L, x) : WATER_Y - 5; } // дно (где море)
export function floorY(x, z) { const s = surface(x, z); if (s !== 'water') return groundY(x, z); return seabed(x, z); }
export function wadable(x, z) { return surface(x, z) !== 'water' || floorY(x, z) > WATER_Y - WADE; }
// под ногами море — мосты над водой не в счёт (пловец и катер проходят под пролётами)
export function seaAt(x, z) { if (islandAt(x, z)) return false; const L = landAt(x, z); return !(L && landDry(L, x)); }
// опоры мостов в воде (как их ставит bridges.js: через 30–34 м, шире полотна на полтора метра) — для катеров и пловцов;
// это не препятствия на суше: машины по мосту едут поверх них
let _pil = null;
export function pillars() {
  if (_pil) return _pil; _pil = [];
  for (const B of BRIDGES) { const step = B.kind === 'arch' ? 34 : B.kind === 'truss' ? 32 : 30, n = Math.max(1, Math.round((B.x1 - B.x0) / step));
    for (let i = 1; i < n; i++) { const px = B.x0 + (B.x1 - B.x0) * i / n; _pil.push({ t: 0, tag: 'pillar', x0: px - 2.1, x1: px + 2.1, z0: B.z - B.half - 1.5, z1: B.z + B.half + 1.5 }); } }
  return _pil;
}
export function inPillar(x, z, pad = 0) { for (const o of pillars()) if (x > o.x0 - pad && x < o.x1 + pad && z > o.z0 - pad && z < o.z1 + pad) return true; return false; }
// пловца выталкивает только то, что стоит в воде: опоры мостов, лодки у причалов, корабли, стены (перила моста — наверху)
const SWIM_HARD = { pillar: 1, boat: 1, ship: 1, b: 1, cont: 1, crane: 1, wall: 1, tower: 1 };
export function pushOutSea(p, r) {
  queryColliders(p.x, p.z, r + 1, _pc); for (const o of pillars()) if (p.x > o.x0 - r - 1 && p.x < o.x1 + r + 1 && p.z > o.z0 - r - 1 && p.z < o.z1 + r + 1) _pc.push(o);
  for (const c of _pc) {
    if (c.t !== 0 || !SWIM_HARD[c.tag]) continue;
    const px = Math.max(c.x0, Math.min(c.x1, p.x)), pz = Math.max(c.z0, Math.min(c.z1, p.z)), dx = p.x - px, dz = p.z - pz, d2 = dx * dx + dz * dz;
    if (d2 >= r * r) continue;
    if (d2 > 1e-8) { const d = Math.sqrt(d2); p.x += dx / d * (r - d); p.z += dz / d * (r - d); }
    else { const l = p.x - c.x0, rr = c.x1 - p.x, t = p.z - c.z0, b = c.z1 - p.z, m = Math.min(l, rr, t, b); if (m === l) p.x = c.x0 - r; else if (m === rr) p.x = c.x1 + r; else if (m === t) p.z = c.z0 - r; else p.z = c.z1 + r; }
  }
}
// по этой поверхности машина едет как по дороге (без потери сцепления)
export const hardSurf = s => s === 'road' || s === 'yard';
// угловая клетка тротуара у перекрёстка: центр дуги = угол квартала
export const corners = [];
for (const b of blocks) {
  const mk = (cx, cz, sx, sz) => corners.push({ cx, cz, sx, sz, wx: SW, wz: SW, r: SW, x0: Math.min(cx, cx + sx * SW), x1: Math.max(cx, cx + sx * SW), z0: Math.min(cz, cz + sz * SW), z1: Math.max(cz, cz + sz * SW) });
  mk(b.x0, b.z0, -1, -1); mk(b.x1, b.z0, 1, -1); mk(b.x1, b.z1, 1, 1); mk(b.x0, b.z1, -1, 1);
}
const CG = new Map(), ck = (x, z) => Math.floor((x + 600) / 40) * 64 + Math.floor((z + 600) / 40);
for (const c of corners) { const k = ck((c.x0 + c.x1) / 2, (c.z0 + c.z1) / 2); let a = CG.get(k); if (!a) CG.set(k, a = []); a.push(c); }
export function cornerAt(x, z) {
  const a = CG.get(ck(x, z)); if (!a) return null;
  for (const c of a) if (x >= c.x0 && x <= c.x1 && z >= c.z0 && z <= c.z1) return c;
  return null;
}

// разбиение суши островов и мостов на прямоугольные клетки (для земли); пристройки строят себя сами (lands.js)
export function groundCells() {
  const xs = new Set(), zs = new Set(), f = v => +v.toFixed(3);
  for (const I of ISLANDS) {
    for (let i = I.i0; i <= I.i1; i++) { const h = vhw(i); [VX[i] - h - vWest(i, I), VX[i] - h, VX[i] + h, VX[i] + h + vEast(i, I)].forEach(v => xs.add(f(v))); }
    for (let j = I.j0; j <= I.j1; j++) { const h = hhw(j); [HZ[j] - h - hNorth(j, I), HZ[j] - h, HZ[j] + h, HZ[j] + h + hSouth(j, I)].forEach(v => zs.add(f(v))); }
    xs.add(f(I.x0)); xs.add(f(I.x1)); zs.add(f(I.z0)); zs.add(f(I.z1));
    for (const d of I.drives || []) { xs.add(f(d.x0)); xs.add(f(d.x1)); zs.add(f(d.z0)); zs.add(f(d.z1)); }
  }
  for (const b of BRIDGES) { zs.add(f(b.z - b.half)); zs.add(f(b.z + b.half)); }
  const X = [...xs].sort((a, b) => a - b), Z = [...zs].sort((a, b) => a - b);
  const cells = [];
  for (let a = 0; a < X.length - 1; a++) for (let b = 0; b < Z.length - 1; b++) {
    const x0 = X[a], x1 = X[a + 1], z0 = Z[b], z1 = Z[b + 1];
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    if (!islandAt(cx, cz) && !onBridge(cx, cz)) continue;
    const t = surface(cx, cz);
    cells.push({ x0, x1, z0, z1, cx, cz, t, corner: t === 'walk' ? cornerAt(cx, cz) : null });
  }
  return cells;
}

// ---------- препятствия ----------
const CELL = 16;
const grid = new Map();
export const colliders = { rects: [], circles: [], segs: [] };
function gkey(ix, iz) { return ix * 4096 + iz; }
function gadd(o, x0, z0, x1, z1) {
  for (let ix = Math.floor(x0 / CELL); ix <= Math.floor(x1 / CELL); ix++) for (let iz = Math.floor(z0 / CELL); iz <= Math.floor(z1 / CELL); iz++) {
    const k = gkey(ix + 2048, iz + 2048); let a = grid.get(k); if (!a) grid.set(k, a = []); a.push(o);
  }
}
export const XF = { m: null };
// h — высота препятствия (для пуль и взгляда: через низкое — скамейку, вазон — стреляют и видят); у домов её нет — «до неба»
export function addRect(x0, z0, x1, z1, tag) {
  const o = { t: 0, x0: Math.min(x0, x1), z0: Math.min(z0, z1), x1: Math.max(x0, x1), z1: Math.max(z0, z1), tag };
  colliders.rects.push(o); gadd(o, o.x0, o.z0, o.x1, o.z1); return o;
}
export function addCircle(x, z, r, tag, y0, y1) {
  const o = { t: 1, x, z, r, tag }; if (y1 !== undefined) { o.y0 = y0; o.y1 = y1; }
  colliders.circles.push(o); gadd(o, x - r, z - r, x + r, z + r); return o;
}
// отрезок толщиной 2r
export function addSeg(x0, z0, x1, z1, r, tag, y0, y1) {
  const o = { t: 2, x0, z0, x1, z1, r, tag }; if (y1 !== undefined) { o.y0 = y0; o.y1 = y1; }
  colliders.segs.push(o); gadd(o, Math.min(x0, x1) - r, Math.min(z0, z1) - r, Math.max(x0, x1) + r, Math.max(z0, z1) + r); return o;
}
// вернуть убранное препятствие на место (дом после зала, этап 7)
export function restoreCollider(o) {
  o.dead = false;
  if (o.t === 0) { colliders.rects.push(o); gadd(o, o.x0, o.z0, o.x1, o.z1); }
  else if (o.t === 1) { colliders.circles.push(o); gadd(o, o.x - o.r, o.z - o.r, o.x + o.r, o.z + o.r); }
  else { colliders.segs.push(o); gadd(o, Math.min(o.x0, o.x1) - o.r, Math.min(o.z0, o.z1) - o.r, Math.max(o.x0, o.x1) + o.r, Math.max(o.z0, o.z1) + o.r); }
  return o;
}
// убрать препятствие (взорванный ящик, открытые ворота): из сетки поиска и из списков
export function removeCollider(o) {
  o.dead = true;
  for (const a of grid.values()) { const i = a.indexOf(o); if (i >= 0) a.splice(i, 1); }
  for (const L of [colliders.rects, colliders.circles, colliders.segs]) { const i = L.indexOf(o); if (i >= 0) L.splice(i, 1); }
}
let _stamp = 0;
export function queryColliders(x, z, r, out) {
  out.length = 0; _stamp++;
  for (let ix = Math.floor((x - r) / CELL); ix <= Math.floor((x + r) / CELL); ix++) for (let iz = Math.floor((z - r) / CELL); iz <= Math.floor((z + r) / CELL); iz++) {
    const a = grid.get(gkey(ix + 2048, iz + 2048)); if (!a) continue;
    for (const o of a) { if (o._s === _stamp) continue; o._s = _stamp; out.push(o); }
  }
  return out;
}
// какие препятствия высокие: закрывают обзор и останавливают пули (дома, контейнеры, стволы, столбы)
export const TALL = { b: 1, cont: 1, palm: 1, tree: 1, lamp: 1, tower: 1, booth: 1, post: 1, pier: 1, truss: 1, wall: 1, crane: 1, ship: 1 };
const _rc = [];
// Луч по земле от (ax, az) к (bx, bz): доля пути до первого препятствия (1 — путь свободен). tall — только высокие препятствия.
// высота препятствий для пули в 3D (этап 14): у домов своя (o.h), у остального — по виду; выше — пуля пролетает
export const TALL_H = { b: 8, cont: 2.7, palm: 9, tree: 6, lamp: 5.5, tower: 30, booth: 2.5, post: 1.2, pier: 1.4, truss: 9, wall: 3.2, crane: 40, ship: 14 };
// ay, slope — луч в 3D (этап 14): высота в начале и подъём на метр пути; препятствие ниже луча не мешает
export function rayHit(ax, az, bx, bz, tall = true, pad = 0, ay = null, slope = 0) {
  const dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz); if (L < 0.01) return 1;
  let tm = 1; queryColliders((ax + bx) / 2, (az + bz) / 2, L / 2 + 2, _rc);
  for (const o of _rc) {
    if (tall && !TALL[o.tag]) continue;
    let t = 2;
    if (o.t === 0) {
      let t0 = 0, t1 = 1;
      for (const [a, d, lo, hi] of [[ax, dx, o.x0 - pad, o.x1 + pad], [az, dz, o.z0 - pad, o.z1 + pad]]) {
        if (Math.abs(d) < 1e-9) { if (a < lo || a > hi) { t0 = 2; break; } continue; }
        let ta = (lo - a) / d, tb = (hi - a) / d; if (ta > tb) { const q = ta; ta = tb; tb = q; } t0 = Math.max(t0, ta); t1 = Math.min(t1, tb); if (t0 > t1) { t0 = 2; break; }
      }
      t = t0;
    } else if (o.t === 1) {
      const fx = ax - o.x, fz = az - o.z, r = o.r + pad, A = dx * dx + dz * dz, B = 2 * (fx * dx + fz * dz), Cq = fx * fx + fz * fz - r * r, D = B * B - 4 * A * Cq;
      if (D >= 0) { const s = (-B - Math.sqrt(D)) / (2 * A); if (s >= 0 && s <= 1) t = s; else if (Cq < 0) t = 0; }
    } else {
      const ex = o.x1 - o.x0, ez = o.z1 - o.z0, den = dx * ez - dz * ex;
      if (Math.abs(den) > 1e-9) { const s = ((o.x0 - ax) * ez - (o.z0 - az) * ex) / den, u = ((o.x0 - ax) * dz - (o.z0 - az) * dx) / den; if (s >= 0 && s <= 1 && u >= 0 && u <= 1) t = s; }
    }
    if (t < tm && ay !== null && t <= 1 && ay + slope * t * L > (o.h || TALL_H[o.tag] || 6)) t = 2; // над крышей или над столбом
    if (t < tm) tm = t;
  }
  return tm;
}
// Вытолкнуть круг (человека) из препятствий; возвращает true, если упёрся. Вода — тоже стена: в воду пешком не зайти.
const _pc = [];
export function pushOut(p, r, water = true) {
  let hit = false;
  queryColliders(p.x, p.z, r + 1, _pc);
  for (const c of _pc) {
    if (c.y1 !== undefined) continue;
    if (c.t === 0) {
      const px = Math.max(c.x0, Math.min(c.x1, p.x)), pz = Math.max(c.z0, Math.min(c.z1, p.z));
      const dx = p.x - px, dz = p.z - pz, d2 = dx * dx + dz * dz;
      if (d2 >= r * r) continue;
      if (d2 > 1e-8) { const d = Math.sqrt(d2); p.x += dx / d * (r - d); p.z += dz / d * (r - d); }
      else { const l = p.x - c.x0, rr = c.x1 - p.x, t = p.z - c.z0, b = c.z1 - p.z, m = Math.min(l, rr, t, b); if (m === l) p.x = c.x0 - r; else if (m === rr) p.x = c.x1 + r; else if (m === t) p.z = c.z0 - r; else p.z = c.z1 + r; }
      hit = true;
    } else if (c.t === 1) {
      const dx = p.x - c.x, dz = p.z - c.z, rr = r + c.r, d2 = dx * dx + dz * dz;
      if (d2 < rr * rr && d2 > 1e-8) { const d = Math.sqrt(d2); p.x += dx / d * (rr - d); p.z += dz / d * (rr - d); hit = true; }
    } else {
      const ux = c.x1 - c.x0, uz = c.z1 - c.z0, L2 = ux * ux + uz * uz || 1, t = Math.max(0, Math.min(1, ((p.x - c.x0) * ux + (p.z - c.z0) * uz) / L2));
      const dx = p.x - c.x0 - ux * t, dz = p.z - c.z0 - uz * t, rr = r + c.r, d2 = dx * dx + dz * dz;
      if (d2 < rr * rr && d2 > 1e-8) { const d = Math.sqrt(d2); p.x += dx / d * (rr - d); p.z += dz / d * (rr - d); hit = true; }
    }
  }
  return hit;
}

// ---------- точки интереса: места у бордюра (стоянки у знаковых мест) ----------
export const pois = [];
function stopH(j, x, side) {
  const s = side === 'N' ? -1 : 1, hw = hhw(j);
  return { x, z: HZ[j] + s * (hw - 1.45), ang: side === 'N' ? -Math.PI / 2 : Math.PI / 2, nx: 0, nz: s, kind: 'h', j, curb: HZ[j] + s * hw };
}
function stopV(i, z, side) {
  const s = side === 'W' ? -1 : 1, hw = vhw(i);
  return { x: VX[i] + s * (hw - 1.45), z, ang: side === 'W' ? 0 : Math.PI, nx: s, nz: 0, kind: 'v', i, curb: VX[i] + s * hw };
}
export { stopH, stopV };
// остановка у бордюра ребра: s метров от узла a, side: 1 — справа по ходу a→b, −1 — слева
export function stopG(ei, s, side) {
  const e = edges[ei], p = edgePoint(e, e.a, s, {}), nx = -p.dz * side, nz = p.dx * side;
  return { x: p.x + nx * (e.hw - 1.45), z: p.z + nz * (e.hw - 1.45), ang: Math.atan2(p.dx * side, p.dz * side), nx, nz, kind: 'g', edge: ei, t: s / e.len, tdx: p.dx, tdz: p.dz, curb: e.hw };
}
export const stopAlong = st => st.kind === 'g' ? [st.tdx, st.tdz] : st.kind === 'h' ? [1, 0] : [0, 1];
export function addPoi(id, name, stop, o = {}) {
  const p = { id, name, short: o.short || name, stop, door: o.door || { x: stop.x + stop.nx * 4.6, z: stop.z + stop.nz * 4.6 }, wait: { x: stop.x + stop.nx * 2.9, z: stop.z + stop.nz * 2.9 }, ...o };
  for (const e of edges) {
    const a = nodes[e.a], b = nodes[e.b];
    if (stop.kind === 'h' && e.kind === 'h' && e.hj === stop.j && stop.x > Math.min(a.x, b.x) && stop.x <= Math.max(a.x, b.x)) { p.edge = e.id; p.t = (stop.x - a.x) / (b.x - a.x); }
    if (stop.kind === 'v' && e.kind === 'v' && e.vi === stop.i && stop.z > Math.min(a.z, b.z) && stop.z <= Math.max(a.z, b.z)) { p.edge = e.id; p.t = (stop.z - a.z) / (b.z - a.z); }
  }
  if (stop.kind === 'g') { p.edge = stop.edge; p.t = stop.t; p.tdx = stop.tdx; p.tdz = stop.tdz; }
  pois.push(p); return p;
}
export const poiById = id => pois.find(p => p.id === id);
// Остановка у бордюра ближней к точке улицы: цель для маршрута к любому месту города.
export function curbPoi(x, z, fx = 0, fz = 1, back = 0, short = 'Тротуар', onEdge = null) {
  let best = null;
  for (const e of onEdge ? [onEdge] : edges) { const p = projectOnEdge(e, x, z); if (!best || p.d < best.d) best = { e, ...p }; }
  const e = best.e, a = nodes[e.a];
  const side = ((x - a.x) * -e.dz + (z - a.z) * e.dx) >= 0 ? 1 : -1; // с какой стороны улицы точка: справа по ходу a→b — 1
  const lo = edgeBack(nodes[e.a], e) + SW * 0.5 + 3, hi = e.len - edgeBack(nodes[e.b], e) - SW * 0.5 - 3;
  const s = hi > lo ? Math.max(lo, Math.min(hi, best.t * e.len - back)) : e.len / 2;
  const st = stopG(e.id, s, side);
  return { id: 'curb', name: short, short, stop: st, edge: e.id, t: st.t, tdx: st.tdx, tdz: st.tdz, curb: true,
    wait: { x: st.x + st.nx * 2.9, z: st.z + st.nz * 2.9 }, door: { x: st.x + st.nx * 4.6, z: st.z + st.nz * 4.6 } };
}

// ---------- маршруты ----------
export function projectOnEdge(e, x, z) {
  const a = e.pts[0], b = e.pts[1], ux = b[0] - a[0], uz = b[1] - a[1], L2 = ux * ux + uz * uz;
  let t = ((x - a[0]) * ux + (z - a[1]) * uz) / L2; t = Math.max(0, Math.min(1, t));
  const px = a[0] + ux * t, pz = a[1] + uz * t, l = Math.sqrt(L2);
  return { t, px, pz, d: Math.hypot(x - px, z - pz), tx: ux / l, tz: uz / l };
}
export function nearestEdge(x, z) {
  let best = null;
  for (const e of edges) { const p = projectOnEdge(e, x, z); if (!best || p.d < best.d) best = { e, ...p }; }
  return best;
}
const other = (e, n) => e.a === n ? e.b : e.a;
// кратчайшие расстояния по дорогам от набора узлов [[узел, начальная цена]…] до всех узлов
export function dijkstra(starts) {
  const dist = new Float64Array(nodes.length).fill(Infinity), prev = new Int32Array(nodes.length).fill(-1), pe = new Int32Array(nodes.length).fill(-1);
  const done = new Uint8Array(nodes.length);
  for (const [n, c] of starts) if (c < dist[n]) dist[n] = c;
  for (let k = 0; k < nodes.length; k++) {
    let u = -1, bd = Infinity;
    for (let i = 0; i < nodes.length; i++) if (!done[i] && dist[i] < bd) { bd = dist[i]; u = i; }
    if (u < 0) break; done[u] = 1;
    for (const ei of nodes[u].out) { const e = edges[ei], v = other(e, u); const nd = dist[u] + e.cost; if (nd < dist[v]) { dist[v] = nd; prev[v] = u; pe[v] = ei; } }
  }
  return { dist, prev, pe };
}
const _lp = {};
function lanePoint(e, from, s, off) { const p = edgePoint(e, from, s, _lp); return [p.x - p.dz * off, p.z + p.dx * off]; }
// полоса маршрута — крайняя правая
export const laneOff = e => e.med + e.lw * (e.lanes - 0.5);
// ломаная через перекрёсток: с ребра e1 (входим в узел n) на ребро e2
export function turnPath(n, e1, e2, off1, off2, out, seg = 6) {
  const node = nodes[n];
  const a1 = dirAt(e1, n), a2 = dirAt(e2, n), d1x = -a1[0], d1z = -a1[1], d2x = a2[0], d2z = a2[1];
  const h1 = edgeBack(node, e1) + SW * 0.5, h2 = edgeBack(node, e2) + SW * 0.5;
  const A = [node.x - d1x * h1 - d1z * off1, node.z - d1z * h1 + d1x * off1];
  const B = [node.x + d2x * h2 - d2z * off2, node.z + d2z * h2 + d2x * off2];
  if (d1x === d2x && d1z === d2z) { out.push(A, B); return; }
  let C;
  if (d1x === -d2x && d1z === -d2z) C = [node.x + d1x * 2, node.z + d1z * 2];
  else C = [node.x - d1z * off1 - d2z * off2, node.z + d1x * off1 + d2x * off2];
  for (let i = 0; i <= seg; i++) { const t = i / seg, u = 1 - t; out.push([u * u * A[0] + 2 * u * t * C[0] + t * t * B[0], u * u * A[1] + 2 * u * t * C[1] + t * t * B[1]]); }
}
// Маршрут от точки (x, z) с курсом (hx, hz) до остановки poi. Возвращает { pts:[[x,z]...], len }
// Поиск идёт по «направленным рёбрам»: состояние — ребро и узел, к которому едем. Разворот стоит как PEN метров.
const PEN = 26;
const sid = (e, to) => e.id * 2 + (to === e.b ? 0 : 1);
const dirTo = (e, to) => { const d = dirAt(e, to); return [-d[0], -d[1]]; };
export function nodeBoxAt(x, z, m = SW * 0.5) { for (const n of nodes) if (Math.abs(x - n.x) < n.bx + m && Math.abs(z - n.z) < n.bz + m) return n; return null; }
export function routeTo(x, z, hx, hz, poi) {
  const te = edges[poi.edge], E2 = edges.length * 2;
  const init = [], inNode = nodeBoxAt(x, z);
  if (inNode) {
    for (const ei of inNode.out) { const e = edges[ei], to = other(e, inNode.id), d = dirAt(e, inNode.id), hd = hx * d[0] + hz * d[1]; init.push({ e, to, s0: 0, cost: e.cost + (hd < -0.35 ? PEN : hd < 0.35 ? 4 : 0) }); }
  } else {
    const st = nearestEdge(x, z), e = st.e, hd = hx * st.tx + hz * st.tz;
    init.push({ e, to: e.b, s0: st.t * e.len, cost: (1 - st.t) * e.cost + (hd < -0.3 ? PEN : 0) });
    init.push({ e, to: e.a, s0: (1 - st.t) * e.len, cost: st.t * e.cost + (hd > 0.3 ? PEN : 0) });
  }
  const dist = new Float64Array(E2).fill(Infinity), prev = new Int32Array(E2).fill(-1), done = new Uint8Array(E2);
  const relax = (cost, e, to, code) => { for (const ei of nodes[to].out) { const e2 = edges[ei], i2 = sid(e2, other(e2, to)), c = cost + e2.cost + (e2 === e ? PEN : 0); if (c < dist[i2]) { dist[i2] = c; prev[i2] = code; } } };
  init.forEach((s, k) => relax(s.cost, s.e, s.to, -(k + 2)));
  for (;;) { let u = -1, bd = Infinity; for (let i = 0; i < E2; i++) if (!done[i] && dist[i] < bd) { bd = dist[i]; u = i; } if (u < 0) break; done[u] = 1; const e = edges[u >> 1]; relax(dist[u], e, (u & 1) ? e.a : e.b, u); }
  const tdx = poi.tdx ?? te.dx, tdz = poi.tdz ?? te.dz;
  const rightAB = (poi.stop.nx * -tdz + poi.stop.nz * tdx) > 0, sAB = poi.t * te.len;
  let best = Infinity, code = 0, endTo = te.b;
  for (const to of [te.b, te.a]) {
    const ab = to === te.b, sStop = ab ? sAB : te.len - sAB, side = ab === rightAB ? 0 : PEN, i = sid(te, to);
    if (dist[i] < Infinity) { const c = dist[i] - te.len + sStop + side; if (c < best) { best = c; code = i; endTo = to; } }
    init.forEach((s, k) => { if (s.e === te && s.to === to && sStop >= s.s0 - 1.5) { const c = s.cost - (te.len - s.s0) + Math.max(0, sStop - s.s0) + side; if (c < best) { best = c; code = -(k + 2); endTo = to; } } });
  }
  const seq = []; let c = code; while (c >= 0) { seq.push(c); c = prev[c]; } seq.reverse();
  const s0 = init[-c - 2], pts = [[x, z]];
  let curE = s0.e, curTo = s0.to;
  const sStopEnd = endTo === te.b ? sAB : te.len - sAB;
  let sCur = s0.s0;
  {
    const from = other(curE, curTo);
    if (inNode) { sCur = edgeBack(inNode, curE) + SW * 0.5 + 1.5; pts.push(lanePoint(curE, from, sCur, laneOff(curE))); }
    else if (seq.length) { const lim = curE.len - edgeBack(nodes[curTo], curE) - SW * 0.5, s1 = Math.min(s0.s0 + 7, lim); if (s1 > s0.s0 + 1) { pts.push(lanePoint(curE, from, s1, laneOff(curE))); sCur = s1; } }
    else if (sStopEnd - s0.s0 > 14) { pts.push(lanePoint(curE, from, s0.s0 + 7, laneOff(curE))); sCur = s0.s0 + 7; }
  }
  for (const i of seq) {
    const e2 = edges[i >> 1], to2 = (i & 1) ? e2.a : e2.b, n = nodes[curTo];
    if (e2 === curE) { // разворот в узле
      const d = dirTo(curE, curTo), off = laneOff(curE), h = edgeBack(n, curE) + SW * 0.5;
      pts.push([n.x - d[0] * h - d[1] * off, n.z - d[1] * h + d[0] * off], [n.x, n.z], [n.x - d[0] * h + d[1] * off, n.z - d[1] * h - d[0] * off]);
    } else turnPath(curTo, curE, e2, laneOff(curE), laneOff(e2), pts);
    sCur = edgeBack(n, e2) + SW * 0.5;
    curE = e2; curTo = to2;
  }
  {
    const lp = lanePoint(te, other(te, endTo), Math.max(sStopEnd - 6, 0), laneOff(te)), last = pts[pts.length - 1], d = dirTo(te, endTo);
    if (Math.hypot(lp[0] - last[0], lp[1] - last[1]) > 2 && (lp[0] - last[0]) * d[0] + (lp[1] - last[1]) * d[1] > 0) pts.push(lp);
    pts.push([poi.stop.x, poi.stop.z]);
  }
  void sCur;
  const out = [pts[0]]; let len = 0;
  for (let i = 1; i < pts.length; i++) { const a = out[out.length - 1], b = pts[i]; const d = Math.hypot(b[0] - a[0], b[1] - a[1]); if (d > 0.05) { out.push(b); len += d; } }
  return { pts: out, len };
}

// ---------- районы ----------
// название района в точке (для строки на экране при въезде в район)
export function districtAt(x, z) {
  const L = landAt(x, z); if (L && !islandAt(x, z)) return L.id === 'port' || L.id === 'dock' ? 'Порт' : L.id === 'beach' ? 'Пляж' : L.id === 'pier' ? 'Пирс' : 'Марина';
  const b = onBridge(x, z); if (b && !islandAt(x, z)) return b.name[0].toUpperCase() + b.name.slice(1);
  const I = islandAt(x, z); if (!I) return 'Залив';
  if (I.id === 'S') return 'Остров Фламинго';
  // ряды кварталов 0–1, 2–3 и 4–5 — три района острова
  if (I.id === 'W') return ['Даунтаун', 'Старый рынок', 'Доки'][z < HZ[2] ? 0 : z < HZ[4] ? 1 : 2];
  return ['Норт-Бич', 'Оушен-драйв', 'Саут-Пойнт'][z < HZ[2] ? 0 : z < HZ[4] ? 1 : 2];
}
