// Карта Неон-Бэй: материк, Бич-Айленд и остров Фламинго между ними; сетка дорог, мосты, кварталы, пляж и порт, граф дорог.
// Устройство — как в «Такси» (Пальма-Бэй), но острова и мосты заданы списками, а не поимённо: суша — прямоугольники сетки улиц
// плюс «пристройки» (пляж, порт, причалы).
import { northPlan, relief, gridY, inPoly, offsetLine, armDir, natural, OVER, TUNNEL, GRID } from './north.js';
export const SW = 4.6;      // тротуар
export const PW = 6.0;      // набережная
export const BW = 3.4;      // тротуар на мосту
export const CURB = 0.14;
export const WATER_Y = -1.9;
export const RT = { ave: { hw: 6.4, lanes: 2, lw: 3.2 }, st: { hw: 3.7, lanes: 1, lw: 3.7 }, fwy: { hw: 7.8, lanes: 2, lw: 3.3, med: 0.5 }, lane: { hw: 2.7, lanes: 1, lw: 2.7 } }; // lane — переулок (этап 27)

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
export const BOUNDS = { x0: -470, x1: 520, z0: -900, z1: 430 }; // до этапа 27 — от −370: на севере вырос Северный берег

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
  if (e.pts) { // ломаная (Северный берег): направления у узлов и длина — по точкам; y — высота в каждой
    e.da = armDir(e.pts, true); e.db = armDir(e.pts, false); e.dx = e.da[0]; e.dz = e.da[1];
    e.cum = [0]; for (let i = 1; i < e.pts.length; i++) e.cum.push(e.cum[i - 1] + Math.hypot(e.pts[i][0] - e.pts[i - 1][0], e.pts[i][1] - e.pts[i - 1][1]));
    e.len = e.cum[e.cum.length - 1]; e.cost = e.len * (type === 'fwy' ? 0.8 : type === 'lane' ? 1.25 : 1);
  } else {
    e.pts = [[a.x, a.z], [b.x, b.z]];
    e.da = [dx, dz]; e.db = [-dx, -dz];
    e.cum = [0, e.len]; e.cost = e.len;
  }
  edges.push(e); a.out.push(e.id); b.out.push(e.id);
  return e;
}
for (const I of ISLANDS) {
  for (let i = I.i0; i <= I.i1; i++) for (let j = I.j0; j < I.j1; j++) addEdge(nodeAt(i, j), nodeAt(i, j + 1), VT[i], 'v', { vi: i, isl: I.id });
  for (let j = I.j0; j <= I.j1; j++) for (let i = I.i0; i < I.i1; i++) addEdge(nodeAt(i, j), nodeAt(i + 1, j), HT[j], 'h', { hj: j, isl: I.id });
}
for (const B of BRIDGES) B.edge = addEdge(nodeAt(B.ia, B.j), nodeAt(B.ib, B.j), HT[B.j], 'h', { hj: B.j, bridge: true, br: B.id }).id;

// ---------- Северный берег (этап 27) ----------
// Два моста на север продолжают проспект Пальм и Фламинго-авеню; план берега (дороги с высотой, кварталы, рельеф) строит north.js.
// Узлы берега — перекрёстки под любым углом (gen): у каждого плеча свой размер (back) и своё место «зебры» (cross).
export const NBR = [{ id: 'northW', i: 2, zr: -346, name: 'мост Кондора', isl: MAIN }, { id: 'northE', i: 7, zr: -350, name: 'мост Магнолий', isl: EAST }].map(B => ({ ...B, x: VX[B.i], hw: RT.ave.hw, half: RT.ave.hw + BW, z1: B.isl.z0 }));
for (const B of NBR) (B.isl.drives || (B.isl.drives = [])).push({ x0: B.x - B.hw, x1: B.x + B.hw, z0: B.isl.z0, z1: HZ[0] - hhw(0), north: true });
export const NORTH = northPlan(RT, { SW, bridges: NBR.map(B => ({ x: B.x, z: HZ[0], zr: B.zr, name: B.name, anchor: nodeAt(B.i, 0).id })) });
export const NZ = MAIN.z0 - 1e-3; // севернее — вода пролива, мосты и берег
{
  const P = NORTH, X = P.nodes.find(n => n.over), map = P.nodes.map(n => { if (n.over) return null; if (n.anchor !== undefined) return nodes[n.anchor]; const g = { id: nodes.length, i: -2, j: -2, x: n.x, z: n.z, y: n.y, bx: n.r, bz: n.r, r: n.r, out: [], isl: 'N', gen: true, back: {}, cross: {} }; nodes.push(g); return g; });
  P.roads = []; const put = (a, b, w, pts, y) => { const e = addEdge(a, b, w.type, w.bridge ? 'v' : 'g', { pts, y, gen: !w.bridge, isl: 'N', name: w.name, ring: w.ring, ...(w.bridge ? { bridge: true, br: NBR.find(B => Math.abs(B.x - pts[0][0]) < 1).id, vi: NBR.find(B => Math.abs(B.x - pts[0][0]) < 1).i } : {}) }); if (!w.bridge) P.roads.push(e); return e; };
  const at = P.edges.filter(w => w.a === X.id || w.b === X.id);
  for (const w of P.edges) if (!at.includes(w)) { w.gid = put(map[w.a], map[w.b], w, w.pts, w.y).id; }
  // путепровод: улица и шоссе в месте пересечения — цельные рёбра, без общего узла; шоссе поднимается над улицей
  for (const type of ['fwy', 'ave']) {
    const [p, q] = at.filter(w => w.type === type), inP = p.b === X.id, outQ = q.a === X.id, P1 = inP ? p.pts : p.pts.slice().reverse(), Y1 = inP ? p.y : p.y.slice().reverse(), P2 = outQ ? q.pts : q.pts.slice().reverse(), Y2 = outQ ? q.y : q.y.slice().reverse();
    const e = put(map[inP ? p.a : p.b], map[outQ ? q.b : q.a], p, [...P1, ...P2.slice(1)], [...Y1, ...Y2.slice(1)]), s = e.cum[P1.length - 1]; p.gid = q.gid = e.id;
    if (type === 'fwy') { P.over = { e, s, x: X.x, z: X.z }; e.y = e.y.map((y, i) => { const u = Math.abs(e.cum[i] - s), t = Math.max(0, Math.min(1, (u - OVER.half) / OVER.run)); return y + OVER.h * (1 - t * t * (3 - 2 * t)); }); } else P.under = { e, s };
  }
  P.nodes.forEach((n, k) => { const g = map[k]; if (!g || !g.gen) return; for (const A of n.arms) { const id = P.edges[A.e].gid; g.back[id] = A.box; g.cross[id] = A.cross; } });
  // туннель: где порталы вдоль шоссе
  for (const e of P.roads) if (e.type === 'fwy') { const f = (x) => { for (let i = 0; i < e.pts.length - 1; i++) { const a = e.pts[i], b = e.pts[i + 1]; if ((a[0] - x) * (b[0] - x) <= 0 && a[0] !== b[0]) return e.cum[i] + (e.cum[i + 1] - e.cum[i]) * (x - a[0]) / (b[0] - a[0]); } return null; }, s0 = f(TUNNEL.x0), s1 = f(TUNNEL.x1); if (s0 !== null && s1 !== null) P.tun = { e, s0: Math.min(s0, s1), s1: Math.max(s0, s1) }; }
  P.ringCurb = offsetLine(P.ring, P.ccw ? -RT.ave.hw : RT.ave.hw, true).map(p => [p[0], p[1]]);
  for (const b of P.blocks) { const Q = b.curb; b.bb = [Math.min(...Q.map(p => p[0])), Math.min(...Q.map(p => p[1])), Math.max(...Q.map(p => p[0])), Math.max(...Q.map(p => p[1]))]; b.c = Q.reduce((a, p) => [a[0] + p[0] / Q.length, a[1] + p[1] / Q.length], [0, 0]); }
  P.H = relief(P, P.over, P.tun);
}
// Что где на берегу: картинка с шагом 1 м (0 — вода, 1 — дорога, 2 — тротуар, 3 — участок); у границ (бит 4) — точный ответ по многоугольникам
const NC = { x0: -428, z0: -848, w: 860, h: 552 }; NC.a = new Uint8Array(NC.w * NC.h);
const nExact = (x, z) => {
  for (const B of NBR) if (Math.abs(x - B.x) < B.half && z > B.zr + 6.2 && z < B.z1 + 0.5) { if (Math.abs(x - B.x) < B.hw) return 1; if (!inPoly(NORTH.land, x, z)) return 2; }
  if (!inPoly(NORTH.land, x, z)) return 0; if (!inPoly(NORTH.ringCurb, x, z)) return 2;
  for (const b of NORTH.blocks) if (x > b.bb[0] && x < b.bb[2] && z > b.bb[1] && z < b.bb[3] && inPoly(b.curb, x, z)) return b.lot && inPoly(b.lot, x, z) ? 3 : 2;
  return 1;
};
{
  const { x0, z0, w, h, a } = NC, fill = (P, code) => { for (let j = 0; j < h; j++) { const z = z0 + j + 0.5, X = []; for (let i = 0, k = P.length - 1; i < P.length; k = i++) { const p = P[i], q = P[k]; if ((p[1] > z) !== (q[1] > z)) X.push(p[0] + (q[0] - p[0]) * (z - p[1]) / (q[1] - p[1])); } X.sort((u, v) => u - v); for (let k = 0; k + 1 < X.length; k += 2) for (let i = Math.max(0, Math.ceil(X[k] - x0 - 0.5)); i <= Math.min(w - 1, X[k + 1] - x0 - 0.5); i++) a[j * w + i] = code; } };
  const rect = (rx0, rz0, rx1, rz1, code) => fill([[rx0, rz0], [rx1, rz0], [rx1, rz1], [rx0, rz1]], code);
  for (const B of NBR) rect(B.x - B.half, B.zr + 10, B.x + B.half, B.z1 + 1, 2); fill(NORTH.land, 2); fill(NORTH.ringCurb, 1); for (const b of NORTH.blocks) { fill(b.curb, 2); if (b.lot) fill(b.lot, 3); }
  for (const B of NBR) rect(B.x - B.hw, B.zr + 6, B.x + B.hw, B.z1 + 1, 1);
  const c = a.slice(); for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const q = j * w + i, v = c[q]; if (i === 0 || j === 0 || i === w - 1 || j === h - 1) continue; if (c[q - 1] !== v || c[q + 1] !== v || c[q - w] !== v || c[q + w] !== v || c[q - w - 1] !== v || c[q - w + 1] !== v || c[q + w - 1] !== v || c[q + w + 1] !== v) a[q] = v | 4; }
}
export function northCode(x, z) { const i = Math.floor(x - NC.x0), j = Math.floor(z - NC.z0); if (i < 0 || j < 0 || i >= NC.w || j >= NC.h) return NBR.some(B => Math.abs(x - B.x) < B.half && z > B.zr && z < B.z1 + 0.5) ? nExact(x, z) : 0; const c = NC.a[j * NC.w + i]; return c & 4 ? nExact(x, z) : c; }
const NS = ['water', 'road', 'walk', 'block'];
export const northLand = (x, z) => z < -300 && inPoly(NORTH.land, x, z);
// путепровод: место на полотне над улицей — { y, u, v } или null (u — вдоль шоссе от середины, v — поперёк)
export function overAt(x, z, pad = 0.9) {
  const O = NORTH.over; if (Math.abs(x - O.x) > 30 || Math.abs(z - O.z) > 30) return null; const p = projectOnEdge(O.e, x, z), u = p.t * O.e.len - O.s; if (Math.abs(u) > OVER.half || p.d > O.e.hw + pad) return null;
  return { y: edgeY(O.e, p.t * O.e.len), u, v: p.d, e: O.e, s: p.t * O.e.len };
}
// туннель под хребтом: внутри — { y, v, s }
export function tunnelAt(x, z, pad = 0) {
  const T = NORTH.tun; if (!T || x < TUNNEL.x0 - 14 || x > TUNNEL.x1 + 14 || z < -582 || z > -540) return null; const p = projectOnEdge(T.e, x, z), s = p.t * T.e.len; if (s < T.s0 - pad || s > T.s1 + pad || p.d > TUNNEL.half + 0.4) return null;
  return { y: edgeY(T.e, s), v: p.d, s, tx: p.tx, tz: p.tz, px: p.px, pz: p.pz };
}
const edgeY = (e, s) => { if (!e.y) return 0; const C = e.cum; let lo = 0, hi = C.length - 2; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (C[m] <= s) lo = m; else hi = m - 1; } return e.y[lo] + (e.y[lo + 1] - e.y[lo]) * Math.max(0, Math.min(1, (s - C[lo]) / (C[lo + 1] - C[lo] || 1))); };
export const terrainY = (x, z) => gridY(NORTH.H, x, z);
// уровень земли без бордюра: y — где примерно стоит тот, кто спрашивает (на путепроводе или под ним)
export function levelY(x, z, y) {
  if (z >= NZ) return 0; const t = tunnelAt(x, z); if (t) return t.y; if (y !== undefined && y > 3.4) { const o = overAt(x, z); if (o && y > o.y - 2.4) return o.y; }
  return northLand(x, z) ? gridY(NORTH.H, x, z) : 0;
}
// машина держится той дороги, на чьей она высоте (car.js)
export function deckProj() { return null; }
export function deckFind() { return null; }
// полуразмер перекрёстка вдоль направления движения
export function boxHalf(node, dx, dz) { return dx !== 0 ? node.bx : node.bz; }
// направление ребра от узла n внутрь ребра
export function dirAt(e, n) { return n === e.a ? e.da : e.db; }
// от центра узла до начала полос ребра e
export function edgeBack(node, e) { if (node.gen) return node.back[e.id]; const d = dirAt(e, node.id); return boxHalf(node, d[0], d[1]); }
// расстояние от центра узла до стоп-линии и до середины перехода вдоль плеча
export function armOffsets(node, e) {
  const along = edgeBack(node, e);
  if (node.gen) { // перекрёсток под любым углом; на коротком перегоне «зебр» нет, и стоп-линия — сразу за краем перекрёстка
    const o = nodes[e.a === node.id ? e.b : e.a], oc = o.gen ? o.cross[e.id] : armOffsets(o, e).cross, room = e.type !== 'fwy' && e.type !== 'lane' && e.len - node.cross[e.id] - oc >= 6;
    return { box: along, cross: node.cross[e.id], stop: room ? node.cross[e.id] + 2.1 : along + 2.0, room };
  }
  return { box: along, cross: along + SW + 2.0, stop: along + SW + 4.1 };
}
// точка на ребре: s метров от узла from; направление (dx, dz) — по ходу от from
export function edgePoint(e, from, s, out = {}) {
  const P = e.pts, C = e.cum, L = e.len, u = from === e.a ? s : L - s, n = P.length; let i = 0;
  if (n > 2) { let lo = 0, hi = n - 2; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (C[m] <= u) lo = m; else hi = m - 1; } i = lo; }
  const a = P[i], b = P[i + 1], l = C[i + 1] - C[i] || 1, k = (u - C[i]) / l, ux = (b[0] - a[0]) / l, uz = (b[1] - a[1]) / l;
  out.x = a[0] + (b[0] - a[0]) * k; out.z = a[1] + (b[1] - a[1]) * k; out.y = e.y ? e.y[i] + (e.y[i + 1] - e.y[i]) * Math.max(0, Math.min(1, k)) : 0; out.sl = e.y ? (e.y[i + 1] - e.y[i]) / l * (from === e.a ? 1 : -1) : 0; // sl — подъём по ходу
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
export function isLand(x, z) { if (z > 1500) return inSpace(x, z); if (z < NZ) return northCode(x, z) !== 0; if (islandAt(x, z) || onBridge(x, z)) return true; const L = landAt(x, z); return !!L && landDry(L, x); }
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
// отдельные помещения (этап 30, inside.js): стоят далеко за краем карты, z > 1500; пока герой внутри, там ровный пол
let SPACE = null; export function setSpace(b) { SPACE = b; }
export const inSpace = (x, z) => z > 1500 && SPACE !== null && x > SPACE.x0 && x < SPACE.x1 && z > SPACE.z0 && z < SPACE.z1;
export function surface(x, z) {
  if (z > 1500) return inSpace(x, z) ? 'walk' : 'water';
  if (z < NZ) return NS[northCode(x, z)];
  const I = islandAt(x, z);
  if (I) return islSurface(I, x, z);
  const b = onBridge(x, z); if (b) return Math.abs(z - b.z) < b.hw ? 'road' : 'walk';
  const L = landAt(x, z); if (L && landDry(L, x)) return L.surf;
  return 'water';
}
// скруглённые углы тротуаров: точка в угловой клетке ближе к перекрёстку, чем дуга, считается дорогой
export function surfaceR(x, z) {
  if (z > 1500) return inSpace(x, z) ? 'walk' : 'water';
  if (z < NZ) return NS[northCode(x, z)];
  const s = surface(x, z);
  if (s !== 'walk') return s;
  const c = cornerAt(x, z);
  if (c && Math.hypot(x - c.cx, z - c.cz) > c.r) return 'road';
  return s;
}
// ровный пол магазина в доме на склоне (этап 29): прямоугольник в осях фасада
let FLAT = null; export function setFlat(f) { FLAT = f; }
// высота земли в точке (вода — её гладь)
export function groundY(x, z, y) {
  if (FLAT) { const dx = x - FLAT.x, dz = z - FLAT.z, s = dx * FLAT.tx + dz * FLAT.tz, d = -dx * FLAT.tz + dz * FLAT.tx; if (s > FLAT.s0 && s < FLAT.s1 && d > FLAT.d0 && d < FLAT.d1) return FLAT.y + CURB; }
  if (z < NZ) { const c = northCode(x, z); if (y > 3.4) { const o = overAt(x, z); if (o && y > o.y - 2.4) return o.y; } return c === 0 ? WATER_Y : levelY(x, z) + (c > 1 ? CURB : 0); }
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
export function floorY(x, z, y) { const s = surface(x, z); if (s !== 'water') return groundY(x, z, y); return seabed(x, z); }
export function wadable(x, z) { return surface(x, z) !== 'water' || floorY(x, z) > WATER_Y - WADE; }
// под ногами море — мосты над водой не в счёт (пловец и катер проходят под пролётами)
export function seaAt(x, z) { if (z > 1500) return !inSpace(x, z); if (z < NZ) return !northLand(x, z); if (islandAt(x, z)) return false; const L = landAt(x, z); return !(L && landDry(L, x)); }
// опоры мостов в воде (как их ставит bridges.js: через 30–34 м, шире полотна на полтора метра) — для катеров и пловцов;
// это не препятствия на суше: машины по мосту едут поверх них
let _pil = null;
export function pillars() {
  if (_pil) return _pil; _pil = [];
  for (const B of BRIDGES) { const step = B.kind === 'arch' ? 34 : B.kind === 'truss' ? 32 : 30, n = Math.max(1, Math.round((B.x1 - B.x0) / step));
    for (let i = 1; i < n; i++) { const px = B.x0 + (B.x1 - B.x0) * i / n; _pil.push({ t: 0, tag: 'pillar', x0: px - 2.1, x1: px + 2.1, z0: B.z - B.half - 1.5, z1: B.z + B.half + 1.5 }); } }
  for (const B of NBR) for (const pz of B.piers || (B.piers = [1, 2].map(k => B.z1 + (B.zr + 19 - B.z1) * k / 3))) _pil.push({ t: 0, tag: 'pillar', x0: B.x - B.half - 1.5, x1: B.x + B.half + 1.5, z0: pz - 2.1, z1: pz + 2.1 });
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
// нутро домов под углом (этап 27): стены у них — отрезки, и точка посреди дома стен не касается; кто оказался внутри (взрыв, появление), выходит к ближней стене
const BXG = new Map();
function addBox(P) { let a = 0; for (let i = 0; i < 4; i++) { const p = P[i], q = P[(i + 1) % 4]; a += p[0] * q[1] - q[0] * p[1]; } if (a < 0) P = P.slice().reverse(); const X = P.map(p => p[0]), Z = P.map(p => p[1]); for (let ix = Math.floor(Math.min(...X) / CELL); ix <= Math.floor(Math.max(...X) / CELL); ix++) for (let iz = Math.floor(Math.min(...Z) / CELL); iz <= Math.floor(Math.max(...Z) / CELL); iz++) { const k = gkey(ix + 2048, iz + 2048), L = BXG.get(k); if (L) L.push(P); else BXG.set(k, [P]); } }
// { d — до ближней стены, nx, nz — наружу } или null
export function boxAt(x, z) {
  if (FLAT) { const dx = x - FLAT.x, dz = z - FLAT.z, s = dx * FLAT.tx + dz * FLAT.tz, d = -dx * FLAT.tz + dz * FLAT.tx; if (s > FLAT.h0 && s < FLAT.h1 && d > -0.3 && d < FLAT.dep) return null; } // дом, в магазине которого герой: стены комнаты — свои (этап 29)
  const L = BXG.get(gkey(Math.floor(x / CELL) + 2048, Math.floor(z / CELL) + 2048)); if (!L) return null;
  for (const P of L) { let bd = 1e9, bx = 0, bz = 0; for (let i = 0; i < 4; i++) { const a = P[i], b = P[(i + 1) % 4], ux = b[0] - a[0], uz = b[1] - a[1], l = Math.hypot(ux, uz) || 1, d = ((z - a[1]) * ux - (x - a[0]) * uz) / l; if (d < 0) { bd = -1; break; } if (d < bd) { bd = d; bx = uz / l; bz = -ux / l; } } if (bd > 0) return { d: bd, nx: bx, nz: bz }; }
  return null;
}
// h — высота препятствия (для пуль и взгляда: через низкое — скамейку, вазон — стреляют и видят); у домов её нет — «до неба»
const xfP = (x, z) => { const e = XF.m.elements; return [e[0] * x + e[8] * z + e[12], e[2] * x + e[10] * z + e[14]]; };
export function addRect(x0, z0, x1, z1, tag) {
  if (XF.m) { const P = [xfP(x0, z0), xfP(x1, z0), xfP(x1, z1), xfP(x0, z1)]; let o = null; for (let i = 0; i < 4; i++) o = addSeg(P[i][0], P[i][1], P[(i + 1) % 4][0], P[(i + 1) % 4][1], 0.08, tag); if (tag === 'b') addBox(P); return o; } // дом под углом (северный берег) — четыре стены отрезками
  const o = { t: 0, x0: Math.min(x0, x1), z0: Math.min(z0, z1), x1: Math.max(x0, x1), z1: Math.max(z0, z1), tag };
  colliders.rects.push(o); gadd(o, o.x0, o.z0, o.x1, o.z1); return o;
}
export function addCircle(x, z, r, tag, y0, y1) {
  if (XF.m) [x, z] = xfP(x, z);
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
export const TALL = { b: 1, cont: 1, palm: 1, tree: 1, rock: 1, lamp: 1, tower: 1, booth: 1, post: 1, pier: 1, truss: 1, wall: 1, crane: 1, ship: 1 };
const _rc = [];
// на какой высоте стоит препятствие (холмы Северного берега); считается один раз
function colBase(o) { if (o.gy === undefined) { const x = o.t === 1 ? o.x : (o.x0 + o.x1) / 2, z = o.t === 1 ? o.z : (o.z0 + o.z1) / 2; o.gy = z < NZ ? levelY(x, z) : 0; } return o.gy; }
// где луч уходит в землю на холмах: расстояние или Infinity
export function groundHit(ox, oy, oz, dx, dz, slope, from, to) { let p = from; for (let t = from + 1.5; t < to; t += 1.5) { const x = ox + dx * t, z = oz + dz * t, y = oy + slope * t; if (y < (z < NZ ? levelY(x, z, y) : 0) + 0.06) { for (let k = 0; k < 4; k++) { const m = (p + t) / 2, zz = oz + dz * m; if (oy + slope * m < (zz < NZ ? levelY(ox + dx * m, zz, oy + slope * m) : 0) + 0.06) t = m; else p = m; } return t; } p = t; } return Infinity; }
// Луч по земле от (ax, az) к (bx, bz): доля пути до первого препятствия (1 — путь свободен). tall — только высокие препятствия.
// высота препятствий для пули в 3D (этап 14): у домов своя (o.h), у остального — по виду; выше — пуля пролетает
export const TALL_H = { b: 8, cont: 2.7, palm: 9, tree: 6, rock: 1.3, lamp: 5.5, tower: 30, booth: 2.5, post: 1.2, pier: 1.4, truss: 9, wall: 3.2, crane: 40, ship: 14 };
// ay, slope — луч в 3D (этап 14): высота в начале и подъём на метр пути; препятствие ниже луча не мешает
export function rayHit(ax, az, bx, bz, tall = true, pad = 0, ay = null, slope = 0) {
  const dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz); if (L < 0.01) return 1;
  let tm = 1; queryColliders((ax + bx) / 2, (az + bz) / 2, L / 2 + 2, _rc);
  if (tall && (az < NZ || bz < NZ)) { // холм тоже закрывает: с подъёмом — сам луч, без него — взгляд от глаз до глаз
    const y0 = ay !== null ? ay : levelY(ax, az) + 1.5, k = ay !== null ? slope * L : levelY(bx, bz) + 1.4 - y0, n = Math.min(60, Math.ceil(L / 3)); for (let i = 1; i < n; i++) { const t = i / n, x = ax + dx * t, z = az + dz * t; if (z < NZ && levelY(x, z, y0 + k * t) > y0 + k * t + 0.15) { tm = t; break; } }
  }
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
    if (t < tm && ay !== null && t <= 1 && ay + slope * t * L > (o.h || TALL_H[o.tag] || 6) + colBase(o)) t = 2; // над крышей или над столбом
    if (t < tm) tm = t;
  }
  return tm;
}
// Вытолкнуть круг (человека) из препятствий; возвращает true, если упёрся. Вода — тоже стена: в воду пешком не зайти.
const _pc = [];
export function pushOut(p, r, water = true) {
  let hit = false; const y = p.lvl !== undefined ? p.lvl : p.y, up = y > 3.4 && p.z < NZ && !!overAt(p.x, p.z, 1.4); // up — стоит на путепроводе: дома и фонари внизу не мешают, зато есть свои перила (y0…y1)
  if (p.z < NZ && !up) { const B = boxAt(p.x, p.z); if (B) { p.x += B.nx * (B.d + r + 0.09); p.z += B.nz * (B.d + r + 0.09); hit = true; } }
  queryColliders(p.x, p.z, r + 1, _pc);
  for (const c of _pc) {
    if (c.y1 !== undefined ? !(y !== undefined && y + 1.4 >= c.y0 && y - 0.3 <= c.y1) : up) continue;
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
// под настилом моста (пролёт над водой): мосты города тянутся по x, мосты на Северный берег — по z; ответ: { B, ns } или null
export function underDeck(x, z, pad = 0) {
  for (const B of BRIDGES) if (Math.abs(z - B.z) < B.half + pad && x > B.x0 && x < B.x1) return { B, ns: false };
  for (const B of NBR) if (Math.abs(x - B.x) < B.half + pad && z > B.zr + 4 && z < B.z1) return { B, ns: true };
  return null;
}
export function curbPoi(x, z, fx = 0, fz = 1, back = 0, short = 'Тротуар', onEdge = null, y) {
  let best = null;
  if (onEdge) best = { e: onEdge, ...projectOnEdge(onEdge, x, z) }; else { best = nearestEdge(x, z, y); if (best.e.type === 'fwy' && !best.e.gen) { best = null; for (const e of edges) { if (e.type === 'fwy') continue; const p = projectOnEdge(e, x, z); if (!best || p.d < best.d) best = { e, ...p }; } } } // у шоссе не останавливаются
  const e = best.e;
  const side = ((x - best.px) * -best.tz + (z - best.pz) * best.tx) >= 0 ? 1 : -1; // с какой стороны улицы точка: справа по ходу a→b — 1
  const lo = edgeBack(nodes[e.a], e) + SW * 0.5 + 3, hi = e.len - edgeBack(nodes[e.b], e) - SW * 0.5 - 3;
  const s = hi > lo ? Math.max(lo, Math.min(hi, best.t * e.len - back)) : e.len / 2;
  const st = stopG(e.id, s, side);
  return { id: 'curb', name: short, short, stop: st, edge: e.id, t: st.t, tdx: st.tdx, tdz: st.tdz, curb: true,
    wait: { x: st.x + st.nx * 2.9, z: st.z + st.nz * 2.9 }, door: { x: st.x + st.nx * 4.6, z: st.z + st.nz * 4.6 } };
}

// ---------- маршруты ----------
export function projectOnEdge(e, x, z) {
  if (e.pts.length > 2) {
    const P = e.pts; let bd = Infinity, bs = 0, bx = 0, bz = 0, tx = 0, tz = 1;
    for (let i = 0; i < P.length - 1; i++) { const a = P[i], b = P[i + 1], ux = b[0] - a[0], uz = b[1] - a[1], L2 = ux * ux + uz * uz || 1e-9; let t = ((x - a[0]) * ux + (z - a[1]) * uz) / L2; t = t < 0 ? 0 : t > 1 ? 1 : t; const px = a[0] + ux * t, pz = a[1] + uz * t, d = (x - px) * (x - px) + (z - pz) * (z - pz); if (d < bd) { const l = Math.sqrt(L2); bd = d; bs = e.cum[i] + l * t; bx = px; bz = pz; tx = ux / l; tz = uz / l; } }
    return { t: bs / e.len, px: bx, pz: bz, d: Math.sqrt(bd), tx, tz };
  }
  const a = e.pts[0], b = e.pts[1], ux = b[0] - a[0], uz = b[1] - a[1], L2 = ux * ux + uz * uz;
  let t = ((x - a[0]) * ux + (z - a[1]) * uz) / L2; t = Math.max(0, Math.min(1, t));
  const px = a[0] + ux * t, pz = a[1] + uz * t, l = Math.sqrt(L2);
  return { t, px, pz, d: Math.hypot(x - px, z - pz), tx: ux / l, tz: uz / l };
}
// Ближняя улица. Рёбер больше двухсот, поэтому город поделён на клетки по 32 м: у каждой — список тех, кто может оказаться ближним
// (расстояние до середины клетки не больше самого малого плюс её поперечник). y — высота: на путепроводе ближнее — шоссе, под ним — улица.
const NEG = new Map(), NEC = 32;
export function nearestEdge(x, z, y) {
  const ix = Math.floor(x / NEC), iz = Math.floor(z / NEC), k = ix * 4096 + iz; let L = NEG.get(k);
  if (!L) { const cx = (ix + 0.5) * NEC, cz = (iz + 0.5) * NEC, D = edges.map(e => projectOnEdge(e, cx, cz).d), m = Math.min(...D) + NEC * 1.4143; L = edges.filter((e, i) => D[i] <= m); NEG.set(k, L); }
  let best = null; for (const e of L) { const p = projectOnEdge(e, x, z); if (!best || p.d < best.d) best = { e, ...p }; }
  if (y !== undefined && z < NZ && (best.e === NORTH.over.e || best.e === NORTH.under.e) && overAt(x, z)) { const e = y > 3.4 ? NORTH.over.e : NORTH.under.e; if (best.e !== e) { const p = projectOnEdge(e, x, z); if (p.d < 30) best = { e, ...p }; } }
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
function lanePoint(e, from, s, off) { const p = edgePoint(e, from, s, _lp); return e.y ? [p.x - p.dz * off, p.z + p.dx * off, p.y] : [p.x - p.dz * off, p.z + p.dx * off]; } // у дорог с высотой она — третьим числом
// точки изгибов ребра между s0 и s1 (от узла from), сдвинутые на полосу
function curvePts(e, from, s0, s1, off, out) {
  if (e.pts.length <= 2 || s1 <= s0) return; const P = e.pts, C = e.cum, L = e.len, fwd = from === e.a, n = P.length;
  for (let k = 1; k < n - 1; k++) { const i = fwd ? k : n - 1 - k, u = fwd ? C[i] : L - C[i]; if (u <= s0 || u >= s1) continue; const a = P[i - 1], b = P[i + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; let dx = (b[0] - a[0]) / l, dz = (b[1] - a[1]) / l; if (!fwd) { dx = -dx; dz = -dz; } out.push([P[i][0] - dz * off, P[i][1] + dx * off, e.y ? e.y[i] : 0]); }
}
// полоса маршрута — крайняя правая
export const laneOff = e => e.med + e.lw * (e.lanes - 0.5);
// ломаная через перекрёсток: с ребра e1 (входим в узел n) на ребро e2
export function turnPath(n, e1, e2, off1, off2, out, seg = 6) {
  const node = nodes[n];
  const a1 = dirAt(e1, n), a2 = dirAt(e2, n), d1x = -a1[0], d1z = -a1[1], d2x = a2[0], d2z = a2[1];
  const h1 = edgeBack(node, e1) + SW * 0.5, h2 = edgeBack(node, e2) + SW * 0.5;
  const A = [node.x - d1x * h1 - d1z * off1, node.z - d1z * h1 + d1x * off1];
  const B = [node.x + d2x * h2 - d2z * off2, node.z + d2z * h2 + d2x * off2];
  const dot = d1x * d2x + d1z * d2z, ny = node.y;
  if (ny) { A.push(ny); B.push(ny); }
  if (node.gen ? dot > 0.985 : d1x === d2x && d1z === d2z) { out.push(A, B); return; }
  let C;
  if (node.gen ? dot < -0.985 : d1x === -d2x && d1z === -d2z) C = [node.x + d1x * 2, node.z + d1z * 2];
  else if (node.gen) { // под любым углом: вершина дуги — где сходятся линии въезда и выезда
    const den = d1x * d2z - d1z * d2x, t = den ? ((B[0] - A[0]) * d2z - (B[1] - A[1]) * d2x) / den : -1;
    C = t > 0 && t < h1 + h2 + 8 ? [A[0] + d1x * t, A[1] + d1z * t] : [(A[0] + B[0]) / 2 * 0.6 + node.x * 0.4, (A[1] + B[1]) / 2 * 0.6 + node.z * 0.4];
  }
  else C = [node.x - d1z * off1 - d2z * off2, node.z + d1x * off1 + d2x * off2];
  for (let i = 0; i <= seg; i++) { const t = i / seg, u = 1 - t; { const p = [u * u * A[0] + 2 * u * t * C[0] + t * t * B[0], u * u * A[1] + 2 * u * t * C[1] + t * t * B[1]]; if (ny) p.push(ny); out.push(p); } }
}
// Маршрут от точки (x, z) с курсом (hx, hz) до остановки poi. Возвращает { pts:[[x,z]...], len }
// Поиск идёт по «направленным рёбрам»: состояние — ребро и узел, к которому едем. Разворот стоит как PEN метров.
const PEN = 26;
const sid = (e, to) => e.id * 2 + (to === e.b ? 0 : 1);
const dirTo = (e, to) => { const d = dirAt(e, to); return [-d[0], -d[1]]; };
export function nodeBoxAt(x, z, m = SW * 0.5) { for (const n of nodes) if (n.gen ? Math.abs(x - n.x) < 40 && Math.hypot(x - n.x, z - n.z) < n.r + m : Math.abs(x - n.x) < n.bx + m && Math.abs(z - n.z) < n.bz + m) return n; return null; }
export function routeTo(x, z, hx, hz, poi, y) {
  const te = edges[poi.edge], E2 = edges.length * 2;
  const init = [], inNode = nodeBoxAt(x, z);
  if (inNode) {
    for (const ei of inNode.out) { const e = edges[ei], to = other(e, inNode.id), d = dirAt(e, inNode.id), hd = hx * d[0] + hz * d[1]; init.push({ e, to, s0: 0, cost: e.cost + (hd < -0.35 ? PEN : hd < 0.35 ? 4 : 0) }); }
  } else {
    const st = nearestEdge(x, z, y), e = st.e, hd = hx * st.tx + hz * st.tz;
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
    curvePts(curE, other(curE, curTo), sCur, curE.len - edgeBack(n, curE) - SW * 0.5, laneOff(curE), pts);
    if (e2 === curE) { // разворот в узле
      const d = dirTo(curE, curTo), off = laneOff(curE), h = edgeBack(n, curE) + SW * 0.5;
      pts.push([n.x - d[0] * h - d[1] * off, n.z - d[1] * h + d[0] * off], [n.x, n.z], [n.x - d[0] * h + d[1] * off, n.z - d[1] * h - d[0] * off]);
    } else turnPath(curTo, curE, e2, laneOff(curE), laneOff(e2), pts);
    sCur = edgeBack(n, e2) + SW * 0.5;
    curE = e2; curTo = to2;
  }
  curvePts(curE, other(curE, curTo), sCur, endTo === curTo ? sStopEnd - 4 : curE.len, laneOff(curE), pts);
  {
    const lp = lanePoint(te, other(te, endTo), Math.max(sStopEnd - 6, 0), laneOff(te)), last = pts[pts.length - 1], d = dirTo(te, endTo);
    if (Math.hypot(lp[0] - last[0], lp[1] - last[1]) > 2 && (lp[0] - last[0]) * d[0] + (lp[1] - last[1]) * d[1] > 0) pts.push(lp);
    pts.push(te.y ? [poi.stop.x, poi.stop.z, edgeY(te, poi.t * te.len)] : [poi.stop.x, poi.stop.z]);
  }
  const out = [pts[0]]; let len = 0;
  for (let i = 1; i < pts.length; i++) { const a = out[out.length - 1], b = pts[i]; const d = Math.hypot(b[0] - a[0], b[1] - a[1]); if (d > 0.05) { out.push(b); len += d; } }
  return { pts: out, len };
}

// ---------- районы ----------
// название района в точке (для строки на экране при въезде в район)
export const NAREAS = [['Пальмера', -276, -440], ['Холмы Кондора', -214, -668], ['Каньон', -60, -470], ['Гитарный квартал', 170, -430], ['Сансет-Хайтс', 200, -668], ['Лагуна-роуд', 0, 0]];
export function northArea(x, z) {
  if (!northLand(x, z)) { const B = NBR.find(b => Math.abs(x - b.x) < b.half && z > b.zr); return B ? B.name[0].toUpperCase() + B.name.slice(1) : 'Залив'; }
  if (!inPoly(NORTH.ringCurb, x, z)) return 'Лагуна-роуд'; const p = projectOnEdge(NORTH.fwyLine || (NORTH.fwyLine = { pts: NORTH.roads.filter(e => e.type === 'fwy').sort((a, b) => a.pts[0][0] - b.pts[0][0]).flatMap(e => e.pts[0][0] < e.pts[e.pts.length - 1][0] ? e.pts : e.pts.slice().reverse()), cum: new Array(400).fill(0), len: 1 }), x, z), north = z < p.pz;
  return north ? (x < 56 ? 'Холмы Кондора' : 'Сансет-Хайтс') : x < -170 ? 'Пальмера' : x < 48 ? 'Каньон' : 'Гитарный квартал';
}
export function districtAt(x, z) {
  if (z > 1500) return '';
  if (z < NZ) return northArea(x, z);
  const L = landAt(x, z); if (L && !islandAt(x, z)) return L.id === 'port' || L.id === 'dock' ? 'Порт' : L.id === 'beach' ? 'Пляж' : L.id === 'pier' ? 'Пирс' : 'Марина';
  const b = onBridge(x, z); if (b && !islandAt(x, z)) return b.name[0].toUpperCase() + b.name.slice(1);
  const I = islandAt(x, z); if (!I) return 'Залив';
  if (I.id === 'S') return 'Остров Фламинго';
  // ряды кварталов 0–1, 2–3 и 4–5 — три района острова
  if (I.id === 'W') return ['Даунтаун', 'Старый рынок', 'Доки'][z < HZ[2] ? 0 : z < HZ[4] ? 1 : 2];
  return ['Норт-Бич', 'Оушен-драйв', 'Саут-Пойнт'][z < HZ[2] ? 0 : z < HZ[4] ? 1 : 2];
}
