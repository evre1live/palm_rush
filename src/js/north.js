// Северный берег (этап 27): материк к северу от города. Только геометрия, без зависимостей от остальной игры:
// map.js берёт отсюда узлы, рёбра с высотой, сушу, кварталы и рельеф.
//
// Лагуна-роуд идёт кольцом по берегу, поднимаясь на западе и севере на обрывы. Поперёк — шоссе Каньон: сквозь хребет в туннеле,
// над проспектом Магнолий — по путепроводу со съездами. На северо-западе — холмы Кондора с серпантином, на западе — долина Пальмера,
// на востоке — две сетки улиц под разными углами: ровная с переулками (Гитарный квартал) и крутая (Сансет-Хайтс).
// Пересечения, кварталы любой формы и перекрёстки под любым углом — как на Западном берегу в «Такси» (west.js).

// ---------- геометрия ----------
const hyp = Math.hypot;
export function catmull(P, step = 4, closed = false) {
  const n = P.length, out = [], get = (i) => closed ? P[(i + n) % n] : P[Math.max(0, Math.min(n - 1, i))];
  const segs = closed ? n : n - 1;
  for (let i = 0; i < segs; i++) {
    const a = get(i - 1), b = get(i), c = get(i + 1), d = get(i + 2), L = hyp(c[0] - b[0], c[1] - b[1]), k = Math.max(2, Math.ceil(L / step));
    for (let j = 0; j < k; j++) {
      const t = j / k, t2 = t * t, t3 = t2 * t;
      out.push([0, 1].map(q => 0.5 * (2 * b[q] + (-a[q] + c[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t2 + (-a[q] + 3 * b[q] - 3 * c[q] + d[q]) * t3)));
    }
  }
  if (!closed) out.push(P[n - 1].slice());
  return out;
}
export function area(P) { let A = 0; for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length]; A += a[0] * b[1] - b[0] * a[1]; } return A / 2; }
export function inPoly(P, x, z) {
  let c = false;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const a = P[i], b = P[j]; if ((a[1] > z) !== (b[1] > z) && x < (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) + a[0]) c = !c; }
  return c;
}
export const cumOf = (P) => { const c = [0]; for (let i = 1; i < P.length; i++) c.push(c[i - 1] + hyp(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1])); return c; };
// точка ломаной на расстоянии s
export function atS(P, C, s) {
  let i = 0; while (i < P.length - 2 && C[i + 1] < s) i++;
  const L = C[i + 1] - C[i] || 1, k = Math.max(0, Math.min(1, (s - C[i]) / L));
  return [P[i][0] + (P[i + 1][0] - P[i][0]) * k, P[i][1] + (P[i + 1][1] - P[i][1]) * k];
}
function sub(P, C, s0, s1) { // кусок ломаной от s0 до s1
  const out = [atS(P, C, s0)];
  for (let i = 1; i < P.length - 1; i++) if (C[i] > s0 + 0.05 && C[i] < s1 - 0.05) out.push(P[i].slice());
  out.push(atS(P, C, s1)); return out;
}
export function norm(x, z) { const l = hyp(x, z) || 1; return [x / l, z / l]; }
// сдвиг ломаной влево по ходу (в осях x, z: поворот направления на +90°) на d; closed — замкнутая
export function offsetLine(P, d, closed = false) {
  const n = P.length, out = [];
  for (let i = 0; i < n; i++) {
    const p = P[i];
    const a = closed ? P[(i - 1 + n) % n] : P[Math.max(0, i - 1)], b = closed ? P[(i + 1) % n] : P[Math.min(n - 1, i + 1)];
    const d1 = norm(p[0] - a[0], p[1] - a[1]), d2 = norm(b[0] - p[0], b[1] - p[1]);
    let nx, nz;
    if (!closed && i === 0) { nx = -d2[1]; nz = d2[0]; }
    else if (!closed && i === n - 1) { nx = -d1[1]; nz = d1[0]; }
    else { const m = norm(d1[0] + d2[0], d1[1] + d2[1]), c = Math.max(0.35, d1[0] * m[0] + d1[1] * m[1]); nx = -m[1] / c; nz = m[0] / c; }
    out.push([p[0] + nx * d, p[1] + nz * d]);
  }
  return out;
}
export function segX(a, b, c, d) { // пересечение отрезков ab и cd: [t, u] или null
  const rx = b[0] - a[0], rz = b[1] - a[1], sx = d[0] - c[0], sz = d[1] - c[1], den = rx * sz - rz * sx;
  if (Math.abs(den) < 1e-9) return null;
  const t = ((c[0] - a[0]) * sz - (c[1] - a[1]) * sx) / den, u = ((c[0] - a[0]) * rz - (c[1] - a[1]) * rx) / den;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? [t, u] : null;
}
function lineX(p, d, q, e) { // пересечение прямых p + t·d и q + u·e: t или null
  const den = d[0] * e[1] - d[1] * e[0]; if (Math.abs(den) < 1e-6) return null;
  return ((q[0] - p[0]) * e[1] - (q[1] - p[1]) * e[0]) / den;
}
// направление ребра от узла внутрь (по точке не ближе 3 м)
export function armDir(pts, fromA) {
  const P = fromA ? pts : pts.slice().reverse(); let k = 1; while (k < P.length - 1 && hyp(P[k][0] - P[0][0], P[k][1] - P[0][1]) < 3) k++;
  return norm(P[k][0] - P[0][0], P[k][1] - P[0][1]);
}
// Перекрёсток под любыми углами. Для плеча i и соседнего по кругу плеча j (угол θ между ними, со стороны без других плеч):
// бордюры (на hw от осей) сходятся на расстоянии (hw_j + hw_i·cosθ)/sinθ вдоль плеча i — это край перекрёстка (box);
// «зебра» начинается там, где кончается тротуар соседней улицы: (hw_j + SW + hw_i·cosθ)/sinθ. Почти прямые продолжения не считаются.
export function junction(arms, SW) {
  arms.sort((a, b) => a.ang - b.ang);
  const n = arms.length;
  for (let i = 0; i < n; i++) {
    const A = arms[i]; let box = 2, cr = 0;
    if (n > 1) for (const [j, side] of [[(i + 1) % n, 1], [(i - 1 + n) % n, -1]]) {
      const B = arms[j];
      const gap = (((B.ang - A.ang) * side) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) || 2 * Math.PI;
      if (gap >= 2.8) continue;
      const s = Math.max(0.25, Math.sin(gap)), c = Math.cos(gap);
      box = Math.max(box, (B.hw + A.hw * c) / s); cr = Math.max(cr, (B.hw + SW + A.hw * c) / s);
    }
    A.box = Math.min(28, box); A.cross = Math.min(34, Math.max(A.box + SW, cr) + 2);
  }
  return arms;
}

// ---------- план ----------
const sm = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
// плавная кривая по точкам [x, z, y?]: у линий с высотой она идёт третьим числом
export function spline(P, step = 4, closed = false) {
  const n = P.length, out = [], get = (i) => closed ? P[(i + n) % n] : P[Math.max(0, Math.min(n - 1, i))], dim = P[0].length;
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const a = get(i - 1), b = get(i), c = get(i + 1), d = get(i + 2), k = Math.max(2, Math.ceil(hyp(c[0] - b[0], c[1] - b[1]) / step));
    for (let j = 0; j < k; j++) { const t = j / k, q = []; for (let u = 0; u < dim; u++) q.push(0.5 * (2 * b[u] + (-a[u] + c[u]) * t + (2 * a[u] - 5 * b[u] + 4 * c[u] - d[u]) * t * t + (-a[u] + 3 * b[u] - 3 * c[u] + d[u]) * t * t * t)); out.push(q); }
  }
  if (!closed) out.push(P[n - 1].slice());
  return out;
}
const Yat = (Y, C, s) => { let i = 0; while (i < C.length - 2 && C[i + 1] < s) i++; const k = Math.max(0, Math.min(1, (s - C[i]) / (C[i + 1] - C[i] || 1))); return Y[i] + (Y[i + 1] - Y[i]) * k; };

// Природный рельеф: холмы — гладкие купола, у воды — своя высота
export const HILLS = [
  { x: -212, z: -684, rx: 150, rz: 112, h: 27 },   // холмы Кондора (сверх подъёма к северу)
  { x: -42, z: -566, rx: 84, rz: 100, h: 30 },     // хребет над туннелем
  { x: -30, z: -476, rx: 66, rz: 60, h: 7 },
  { x: 128, z: -668, rx: 78, rz: 74, h: 10.5 },      // Сансет-Хайтс
  { x: 262, z: -694, rx: 64, rz: 64, h: 7.5 },
  { x: 320, z: -640, rx: 60, rz: 60, h: 2 },
];
export function natural(x, z) {
  let y = sm(-556, -772, z) * (7 + 9 * sm(40, -130, x)); // к северу земля поднимается, на северо-западе — вдвое выше
  y += 4.2 * sm(-410, -545, z) * sm(-560, -545, z) * sm(-110, -190, x) + 2.4 * sm(-330, -396, x) * sm(-560, -500, z); // долина Пальмера: полого вверх к шоссе и к обрыву
  for (const H of HILLS) { const q = hyp((x - H.x) / H.rx, (z - H.z) / H.rz); if (q < 1) y += H.h * (1 - sm(0.08, 1, q)); }
  return y;
}
// Дороги. Третье число точки — высота; нет его — дорога лежит на рельефе
export const RING = [[-150, -346, 0], [-80, -362, 0.2], [-22, -396, 1], [48, -402, 1], [118, -374, 0.2], [195, -350, 0.2], [252, -350, 0.1], [295, -350, 0], [346, -362, 0.3], [378, -404, 1.2], [376, -470, 2], [390, -540, 2.5], [384, -632, 4], [344, -716, 6], [262, -768, 7], [160, -778, 7], [60, -764, 8], [-30, -782, 10], [-110, -800, 13], [-190, -796, 16], [-272, -786, 17], [-344, -744, 16], [-384, -676, 14], [-392, -596, 11], [-378, -520, 5.6], [-392, -446, 2.4], [-370, -384, 0.8], [-312, -350, 0.4], [-230, -356, 0.2]];
export const FWY = [[-378, -520, 5.6], [-318, -536, 4.8], [-258, -548, 4.4], [-200, -556, 4], [-140, -560, 4], [-90, -560, 4], [-30, -558, 4], [24, -556, 3.6], [64, -553, 2.6], [112, -548, 1.6], [206, -540, 1], [304, -536, 1.4], [345, -537, 1.8], [390, -540, 2.5]];
export const TUNNEL = { x0: -92, x1: 8, h: 5.6, half: 9.4 };  // туннель под хребтом: от портала до портала вдоль шоссе
export const OVER = { x: 206, z: -540, h: 6.4, half: 17, low: 12.4, run: 66 }; // путепровод: высота полотна над улицей, половина пролёта, длина подъёма
export const LINES = [
  { name: 'проспект Магнолий', type: 'ave', pts: [[295, -350, 0], [291, -410, 0.4], [252, -468, 0.6], [222, -504, 0.6], [206, -540, 0.6], [196, -580, 0.8], [201, -619, 1.9], [210, -672, 4.4], [214, -730, 6.4], [210, -790, 7]] },
  { name: 'Каньон-роуд', type: 'ave', pts: [[-150, -346, 0], [-160, -410, 0.6], [-186, -470, 1.8], [-200, -556, 4]] },
  { name: 'серпантин Кондора', type: 'st', pts: [[-200, -556, 4], [-208, -590, 6], [-244, -612, 9], [-292, -616, 12], [-320, -640, 14.5], [-296, -665, 17], [-244, -658, 19.5], [-190, -650, 22.5], [-138, -642, 25.5], [-108, -664, 28], [-134, -690, 30], [-186, -690, 32.5], [-240, -694, 34], [-284, -712, 32], [-276, -742, 29.5], [-230, -744, 27], [-190, -756, 21.4], [-172, -776, 17.6], [-170, -812, 15]] },
  { name: 'Ридж-роуд', type: 'st', pts: [[-108, -664, 28], [-78, -690, 23.5], [-54, -724, 16], [-46, -756, 11.6], [-44, -800, 10.2]] },
  // съезды развязки: с шоссе на проспект, с юго-запада и с северо-востока
  { name: 'съезд Каньон', type: 'st', pts: [[112, -548, 1.6], [150, -522, 1.2], [180, -486, 0.8], [216, -468, 0.6], [252, -468, 0.6]] },
  { name: 'съезд Магнолий', type: 'st', pts: [[304, -536, 1.4], [288, -566, 1.2], [260, -592, 1.4], [230, -612, 1.7], [201, -619, 1.9]] },
  // Пальмера: кривые улочки в долине
  { name: 'ул. Ящериц', type: 'st', pts: [[-410, -446], [-340, -432], [-282, -452], [-226, -436], [-166, -430]] },
  { name: 'ул. Кактусов', type: 'st', pts: [[-266, -330], [-262, -396], [-282, -452], [-298, -500], [-294, -541]] },
  // под хребтом
  { name: 'ул. Подгорная', type: 'st', pts: [[-166, -430], [-112, -424], [-52, -438], [0, -452], [44, -456]] },
  // Гитарный квартал: улицы и переулки
  { name: 'ул. Маяковая', type: 'st', pts: [[34, -390], [38, -424], [44, -456], [52, -500], [64, -553]] },
  { name: 'ул. Маяковая', type: 'st', pts: [[64, -553], [63, -612], [58, -668], [54, -722], [50, -790]] },
  { name: 'ул. Сапфировая', type: 'st', pts: [[44, -456], [108, -462], [172, -438], [226, -430], [282, -424]] },
  { name: 'пер. Гитаристов', type: 'lane', pts: [[38, -426], [108, -424], [168, -400], [225, -392], [294, -390]] },
  { name: 'ул. Янтарная', type: 'st', pts: [[106, -360], [108, -424], [108, -462], [110, -500], [112, -548]] },
  { name: 'ул. Коралловых рифов', type: 'st', pts: [[158, -340], [168, -400], [172, -438], [180, -486]] },
  { name: 'ул. Ракушек', type: 'st', pts: [[222, -340], [225, -392], [226, -430], [216, -468]] },
  { name: 'пер. Чистильщиков', type: 'lane', pts: [[76, -459], [80, -505], [88, -550]], off: true },
  { name: 'пер. Рыбаков', type: 'lane', pts: [[74, -425], [76, -459]] },
  { name: 'пер. Кошачий', type: 'lane', pts: [[138, -412], [140, -450]] },
  { name: 'пер. Танцоров', type: 'lane', pts: [[198, -396], [199, -434]] },
  { name: 'пер. Сигарный', type: 'lane', pts: [[108, -500], [164, -505]] },
  { name: 'ул. Лунная', type: 'st', pts: [[252, -468], [310, -466], [340, -468], [392, -470]] },
  { name: 'ул. Фонтанов', type: 'st', pts: [[334, -340], [338, -410], [340, -468], [345, -537]] },
  { name: 'пер. Почтовый', type: 'lane', pts: [[292, -404], [338, -410]] },
  // Сансет-Хайтс: крутые улицы
  { name: 'ул. Фонтанов', type: 'st', pts: [[345, -537], [338, -600], [322, -664]] },
  { name: 'ул. Лесенка', type: 'st', pts: [[63, -612], [128, -608], [201, -619]] },
  { name: 'ул. Обрывистая', type: 'st', pts: [[58, -668], [126, -664], [210, -672], [264, -672], [322, -664], [400, -652]] },
  { name: 'ул. Облачная', type: 'st', pts: [[54, -722], [128, -720], [214, -730], [266, -728], [302, -708], [322, -664]] },
  { name: 'ул. Ветреная', type: 'st', pts: [[128, -608], [126, -664], [128, -720], [130, -790]] },
  { name: 'ул. Закатная', type: 'st', pts: [[260, -592], [264, -672], [266, -728], [262, -790]] },
  { name: 'ул. Лунная', type: 'st', pts: [[260, -592], [338, -600], [400, -606]] },
].filter(l => !l.off).map(l => ({ keep: l.type !== 'lane', ...l }));
export function northLines() { return LINES.map(l => ({ ...l })); }
const typeRank = { fwy: 3, ave: 2, st: 1, lane: 0 };
export function northPlan(RT, K = {}) {
  const SW = K.SW ?? 4.6;
  let ring = spline(RING, 4, true); const ccw = area(ring) > 0, D = K.D ?? 19;
  const land = offsetLine(ring, ccw ? -D : D, true).map(p => [p[0], p[1]]);
  const L = [{ pts: ring.concat([ring[0]]), type: 'ave', name: 'Лагуна-роуд', ring: true }, { pts: spline(FWY, 4), type: 'fwy', name: 'шоссе Каньон', fwy: true }];
  for (const B of K.bridges || []) L.push({ pts: [[B.x, B.z], [B.x, B.zr]], type: 'ave', name: B.name, bridge: true, anchor: B.anchor });
  for (const l of northLines()) L.push({ ...l, pts: l.pts.length > 2 ? spline(l.pts, 4) : l.pts });
  for (const l of L) { l.hasY = l.pts[0].length > 2; l.cum = cumOf(l.pts); l.Y = l.hasY ? l.pts.map(p => p[2]) : null; l.pts = l.pts.map(p => [p[0], p[1]]); }
  const cuts = L.map(() => []);
  for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) {
    const A = L[i], B = L[j];
    for (let a = 0; a < A.pts.length - 1; a++) { const p = A.pts[a], q = A.pts[a + 1], ax0 = Math.min(p[0], q[0]), ax1 = Math.max(p[0], q[0]), az0 = Math.min(p[1], q[1]), az1 = Math.max(p[1], q[1]);
      for (let b = 0; b < B.pts.length - 1; b++) { const r = B.pts[b], s = B.pts[b + 1];
        if (Math.max(r[0], s[0]) < ax0 || Math.min(r[0], s[0]) > ax1 || Math.max(r[1], s[1]) < az0 || Math.min(r[1], s[1]) > az1) continue;
        const x = segX(p, q, r, s); if (!x) continue; const P = [p[0] + (q[0] - p[0]) * x[0], p[1] + (q[1] - p[1]) * x[0]];
        if (!A.ring && !B.ring && !inPoly(ring, P[0], P[1])) continue;
        cuts[i].push({ s: A.cum[a] + hyp(q[0] - p[0], q[1] - p[1]) * x[0], P }); cuts[j].push({ s: B.cum[b] + hyp(s[0] - r[0], s[1] - r[1]) * x[1], P }); } }
  }
  // концы линий, стоящие ровно на другой линии (съезды, Каньон-роуд, серпантин)
  L.forEach((l, i) => { if (l.ring) return; for (const [k, e] of [[0, 0], [l.pts.length - 1, l.cum[l.cum.length - 1]]]) { const P = l.pts[k]; L.forEach((m, j) => { if (i === j) return; let bd = 3.5, bs = 0, bp = null; for (let a = 0; a < m.pts.length - 1; a++) { const p = m.pts[a], q = m.pts[a + 1], ux = q[0] - p[0], uz = q[1] - p[1], L2 = ux * ux + uz * uz || 1, t = Math.max(0, Math.min(1, ((P[0] - p[0]) * ux + (P[1] - p[1]) * uz) / L2)), d = hyp(P[0] - p[0] - ux * t, P[1] - p[1] - uz * t); if (d < bd) { bd = d; bs = m.cum[a] + Math.sqrt(L2) * t; bp = [p[0] + ux * t, p[1] + uz * t]; } } if (bp && !cuts[j].some(c => Math.abs(c.s - bs) < 3)) { cuts[j].push({ s: bs, P: bp }); } if (bp && !l.bridge) l.pts[k] = bp; void e; }); } });
  const nodes = [], nodeAt = (P) => { for (const n of nodes) if (hyp(n.x - P[0], n.z - P[1]) < 3.6) return n; const n = { id: nodes.length, x: P[0], z: P[1] }; nodes.push(n); return n; };
  let pieces = [];
  L.forEach((l, i) => { const c = cuts[i].sort((a, b) => a.s - b.s), len = l.cum[l.cum.length - 1], marks = [{ s: 0, P: l.pts[0] }, ...c, { s: len, P: l.pts[l.pts.length - 1] }];
    for (let k = 0; k < marks.length - 1; k++) { const m0 = marks[k], m1 = marks[k + 1]; if (m1.s - m0.s < 1.5) continue; const a = nodeAt(m0.P), b = nodeAt(m1.P); if (a === b && !l.ring) continue; if (k === 0 && l.anchor !== undefined) { a.anchor = l.anchor; a.fixed = true; } pieces.push({ a: a.id, b: b.id, s0: m0.s, s1: m1.s, type: l.type, name: l.name, line: l, ring: !!l.ring, bridge: !!l.bridge }); } });
  const ptsOf = (p) => { const P = sub(p.line.pts, p.line.cum, p.s0, p.s1); P[0] = [nodes[p.a].x, nodes[p.a].z]; P[P.length - 1] = [nodes[p.b].x, nodes[p.b].z]; return P; };
  const mid = (p) => atS(p.line.pts, p.line.cum, (p.s0 + p.s1) / 2);
  pieces = pieces.filter(p => { if (p.ring || p.bridge) return true; const M = mid(p); if (!inPoly(ring, M[0], M[1])) return false;
    return true; });
  const X0 = nodes.reduce((m, n) => hyp(n.x - 206, n.z + 540) < hyp(m.x - 206, m.z + 540) ? n : m, nodes[0]); X0.fixed = true; X0.over = true; // путепровод: в плане — узел, на деле — два уровня
  const cutTails = () => { for (let g = 0; g < 80; g++) { const deg = new Map(); for (const p of pieces) for (const k of [p.a, p.b]) deg.set(k, (deg.get(k) || 0) + 1); const n0 = pieces.length; pieces = pieces.filter(p => !([p.a, p.b].some(k => deg.get(k) === 1 && nodes[k].anchor === undefined))); if (pieces.length === n0) break; } };
  const glue = () => { for (let g = 0; g < 600; g++) { const at = new Map(); for (const p of pieces) for (const k of [p.a, p.b]) { if (!at.has(k)) at.set(k, []); at.get(k).push(p); } let done = true;
    for (const [k, ps] of at) { if (ps.length !== 2 || nodes[k].fixed || ps[0].line !== ps[1].line || ps[0] === ps[1]) continue; const [p, q] = ps[0].s0 < ps[1].s0 ? ps : [ps[1], ps[0]]; if (p.b !== k || q.a !== k) continue; pieces = pieces.filter(x => x !== p && x !== q); pieces.push({ ...p, b: q.b, s1: q.s1 }); done = false; break; } if (done) break; } };
  cutTails(); glue();
  const lenOf = (p) => { const P = ptsOf(p); let l = 0; for (let i = 1; i < P.length; i++) l += hyp(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]); return l; };
  const minor = (p) => !p.ring && !p.bridge && !p.line.keep && typeRank[p.type] < 2; let removed = 0; const killed = [];
  for (let g = 0; g < 160; g++) {
    const at = new Map(); pieces.forEach((p, id) => { p.id = id; const P = ptsOf(p); for (const [k, fa] of [[p.a, true], [p.b, false]]) { if (!at.has(k)) at.set(k, []); const d = armDir(P, fa); at.get(k).push({ p, fa, ang: Math.atan2(d[1], d[0]), hw: RT[p.type].hw }); } });
    const B = new Map(); let kill = null;
    for (const arms of at.values()) { junction(arms, SW); for (const a of arms) B.set(a.p.id + (a.fa ? 'a' : 'b'), a.box);
      for (let i = 0; i < arms.length && !kill && arms.length > 2; i++) { const a = arms[i], b = arms[(i + 1) % arms.length], gap = ((b.ang - a.ang) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI); if (gap < (K.sharp ?? 0.62)) kill = minor(a.p) ? (minor(b.p) && lenOf(b.p) < lenOf(a.p) ? b.p : a.p) : minor(b.p) ? b.p : null; } }
    if (!kill) { let wv = 0; for (const p of pieces) { const v = lenOf(p) - B.get(p.id + 'a') - B.get(p.id + 'b') - (K.gap ?? 13); if (v >= wv) continue; let c = minor(p) ? p : null; if (!c) for (const k of [p.a, p.b]) for (const a of at.get(k)) if (a.p !== p && minor(a.p) && (!c || lenOf(a.p) < lenOf(c))) c = a.p; if (c) { wv = v; kill = c; } } }
    if (!kill) break; killed.push(kill.name); pieces = pieces.filter(q => q !== kill); removed++; cutTails(); glue();
  }
  const used = new Map(), N = [];
  for (const p of pieces) for (const k of [p.a, p.b]) if (!used.has(k)) { used.set(k, N.length); const n = nodes[k]; N.push({ id: N.length, x: n.x, z: n.z, over: !!n.over, anchor: n.anchor, out: [] }); }
  const E = pieces.map((p, i) => { const e = { id: i, a: used.get(p.a), b: used.get(p.b), pts: ptsOf(p), type: p.type, name: p.name, ring: p.ring, bridge: p.bridge, hw: RT[p.type].hw, line: p.line, s0: p.s0, s1: p.s1 }; N[e.a].out.push(i); N[e.b].out.push(i); return e; });
  // высота у узлов: главная дорога решает; дальше — по рёбрам
  const yLine = (e, s) => e.bridge ? 0 : e.line.hasY ? Yat(e.line.Y, e.line.cum, s) : null;
  for (const n of N) { let best = null; for (const i of n.out) { const e = E[i], y = yLine(e, e.a === n.id ? e.s0 : e.s1); if (y !== null && (!best || typeRank[e.type] + (e.ring ? 0.5 : 0) > best.r)) best = { r: typeRank[e.type] + (e.ring ? 0.5 : 0), y }; } n.y = n.anchor !== undefined ? 0 : best ? best.y : natural(n.x, n.z); }
  for (const e of E) { // частые точки и высота в каждой
    const P = [], src = e.pts, cu = cumOf(src), len = cu[cu.length - 1], k = Math.max(1, Math.round(len / 4)); for (let i = 0; i <= k; i++) P.push(atS(src, cu, len * i / k));
    if (src.length > 2 || len > 8) e.pts = P; e.cum = cumOf(e.pts); e.len = e.cum[e.cum.length - 1];
    let Y = e.pts.map((p, i) => { const y = yLine(e, e.s0 + (e.s1 - e.s0) * e.cum[i] / e.len); return y === null ? natural(p[0], p[1]) : y; });
    // у перекрёстков — ровные площадки, между ними высота гладко тянется к рельефу (или к своей записи): мягче изгибы — ниже крутизна
    const T = Y.slice(), lam = e.line.hasY ? 0.3 : 0.03 + 0.22 * sm(60, 130, e.len), pr = (n) => Math.min(e.len * 0.3, 5.5 + Math.max(0, ...n.out.filter(i => i !== e.id).map(i => E[i].hw))), ra = pr(N[e.a]), rb = pr(N[e.b]), pin = e.cum.map(c => c < ra ? 1 : c > e.len - rb ? 2 : 0);
    const over = N[e.a].over ? 1 : N[e.b].over ? 2 : 0; Y = Y.map((y, i) => pin[i] && pin[i] !== over ? N[pin[i] === 1 ? e.a : e.b].y : y); Y[0] = N[e.a].y; Y[Y.length - 1] = N[e.b].y; pin[0] = 1; pin[pin.length - 1] = 2;
    for (let r = 0; r < 400; r++) for (let i = 1; i < Y.length - 1; i++) if (!pin[i] || pin[i] === over) Y[i] = (lam * T[i] + Y[i - 1] + Y[i + 1]) / (lam + 2);
    e.y = Y;
  }
  for (const n of N) { n.arms = junction(n.out.map(i => { const e = E[i], d = armDir(e.pts, e.a === n.id); return { e: i, fa: e.a === n.id, ang: Math.atan2(d[1], d[0]), d, hw: e.hw }; }), SW); n.r = Math.max(...n.arms.map(a => a.box)); }
  const usedHE = new Set(), faces = [];
  for (const e of E) for (const fwd of [true, false]) {
    const key0 = e.id * 2 + (fwd ? 0 : 1); if (usedHE.has(key0)) continue; const runs = []; let ce = e, f = fwd, ok = true;
    for (let g = 0; g < 600; g++) { const key = ce.id * 2 + (f ? 0 : 1); if (usedHE.has(key)) { ok = key === key0; break; } usedHE.add(key); runs.push({ e: ce, fwd: f }); const v = f ? ce.b : ce.a, list = N[v].arms, idx = list.findIndex(o => o.e === ce.id && o.fa === !f), nx = list[(idx - 1 + list.length) % list.length]; f = nx.fa; ce = E[nx.e]; }
    if (!ok || runs.length < 2) continue; const poly = []; for (const r of runs) { const P = r.fwd ? r.e.pts : r.e.pts.slice().reverse(); for (let k = 0; k < P.length - 1; k++) poly.push(P[k]); } faces.push({ runs, poly, A: area(poly) });
  }
  const outer = faces.reduce((m, f) => Math.abs(f.A) > Math.abs(m.A) ? f : m, faces[0]), blocks = faces.filter(f => f !== outer && Math.sign(f.A) !== Math.sign(outer.A) && !f.runs.some(r => r.e.bridge));
  blocks.forEach((b, k) => { Object.assign(b, blockShape(b, SW)); b.id = 'N' + String(k).padStart(2, '0'); });
  return { ring, land, ccw, nodes: N, edges: E, blocks, D, removed, killed };
}

// ---------- контуры квартала ----------
// Бордюр — оси улиц по кругу квартала, сдвинутые внутрь на полширины каждой улицы и сведённые в углах; углы скруглены.
// Участок под дома — то же со сдвигом на полширины + тротуар, углы острые.
export function runOffset(face, extra, fillet) {
  const sgn = face.A > 0 ? 1 : -1; // внутренность — слева по обходу, если обход против часовой (в осях x, z)
  const parts = face.runs.map(r => { const P = r.fwd ? r.e.pts : r.e.pts.slice().reverse(); return offsetLine(P, sgn * (r.e.hw + extra)); });
  for (let i = 0; i < parts.length; i++) {
    const A = parts[i], B = parts[(i + 1) % parts.length];
    // где сходятся: пересечение концов кусков (до 40 м назад и вперёд), иначе — продолжения крайних отрезков
    let hit = null;
    const cA = cumOf(A.slice().reverse()), cB = cumOf(B);
    for (let a = A.length - 1; a > 0 && !hit && cA[A.length - 1 - a] < 40; a--) for (let b = 0; b < B.length - 1 && cB[b] < 40; b++) {
      const x = segX(A[a - 1], A[a], B[b], B[b + 1]); if (x) { hit = { a, b, P: [A[a - 1][0] + (A[a][0] - A[a - 1][0]) * x[0], A[a - 1][1] + (A[a][1] - A[a - 1][1]) * x[0]] }; break; }
    }
    if (!hit) {
      const p = A[A.length - 1], d = norm(p[0] - A[A.length - 2][0], p[1] - A[A.length - 2][1]), q = B[0], e = norm(B[1][0] - q[0], B[1][1] - q[1]);
      const t = lineX(p, d, q, e);
      const P = t !== null && Math.abs(t) < 30 && d[0] * e[0] + d[1] * e[1] < 0.96 ? /* почти прямое продолжение — без «клюва» */ [p[0] + d[0] * t, p[1] + d[1] * t] : [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
      let a = A.length; if (t !== null && t < 0) while (a > 2 && (A[a - 1][0] - P[0]) * d[0] + (A[a - 1][1] - P[1]) * d[1] > -0.05) a--; // линии сошлись раньше конца куска — хвост отрезать
      hit = { a, b: 0, P, ext: true };
    }
    A.cutEnd = hit; B.cutStart = hit;
  }
  const out = [];
  for (const P of parts) {
    const s = P.cutStart, e = P.cutEnd;
    out.push({ P: s.P.slice(), corner: true });
    for (let k = s.b + 1; k <= e.a - 1; k++) out.push({ P: P[k].slice() });
  }
  const pts = []; for (const o of out) { const l = pts[pts.length - 1]; if (!l || hyp(o.P[0] - l.P[0], o.P[1] - l.P[1]) > 0.3) pts.push(o); }
  if (pts.length > 2 && hyp(pts[0].P[0] - pts[pts.length - 1].P[0], pts[0].P[1] - pts[pts.length - 1].P[1]) < 0.3) pts.pop();
  if (!fillet) return pts.map(o => o.P);
  // скругление выпуклых углов
  const res = [];
  for (let i = 0; i < pts.length; i++) {
    const o = pts[i]; if (!o.corner) { res.push(o.P); continue; }
    const pv = pts[(i - 1 + pts.length) % pts.length].P, nx = pts[(i + 1) % pts.length].P, p = o.P;
    const d1 = norm(p[0] - pv[0], p[1] - pv[1]), d2 = norm(nx[0] - p[0], nx[1] - p[1]), cr = (d1[0] * d2[1] - d1[1] * d2[0]) * sgn;
    const turn = Math.acos(Math.max(-1, Math.min(1, d1[0] * d2[0] + d1[1] * d2[1])));
    if (cr <= 0 || turn < 0.15) { res.push(p); continue; }
    const l1 = hyp(p[0] - pv[0], p[1] - pv[1]), l2 = hyp(nx[0] - p[0], nx[1] - p[1]);
    let r = fillet, t = r * Math.tan(turn / 2); const tm = Math.min(l1, l2) * 0.45; if (t > tm) { t = tm; r = t / Math.tan(turn / 2); }
    const a = [p[0] - d1[0] * t, p[1] - d1[1] * t], b = [p[0] + d2[0] * t, p[1] + d2[1] * t];
    const nrm = [-d1[1] * sgn, d1[0] * sgn], c = [a[0] + nrm[0] * r, a[1] + nrm[1] * r];
    const a0 = Math.atan2(a[1] - c[1], a[0] - c[0]), a1 = Math.atan2(b[1] - c[1], b[0] - c[0]);
    let da = a1 - a0; while (da > Math.PI) da -= 2 * Math.PI; while (da < -Math.PI) da += 2 * Math.PI;
    const k = Math.max(2, Math.ceil(Math.abs(da) / 0.2));
    for (let j = 0; j <= k; j++) { const t2 = a0 + da * j / k; res.push([c[0] + r * Math.cos(t2), c[1] + r * Math.sin(t2)]); }
  }
  return res;
}
// простой (без самопересечений) многоугольник
export function simple(P) {
  const n = P.length; if (n < 3) return false;
  for (let i = 0; i < n; i++) for (let j = i + 2; j < n; j++) {
    if (i === 0 && j === n - 1) continue;
    if (segX(P[i], P[(i + 1) % n], P[j], P[(j + 1) % n])) return false;
  }
  return true;
}
export function blockShape(face, SW) {
  const sgn = face.A > 0 ? 1 : -1;
  let curb = runOffset(face, 0, 3.2), lot = runOffset(face, SW, 0);
  const okCurb = curb.length > 2 && simple(curb) && area(curb) * sgn > 30;
  const okLot = okCurb && lot.length > 2 && simple(lot) && area(lot) * sgn > 120 && lot.every(p => inPoly(curb, p[0], p[1]));
  if (!okCurb) curb = null;
  if (!okLot) { lot = null; if (curb) { const c = curb.reduce((a, p) => [a[0] + p[0] / curb.length, a[1] + p[1] / curb.length], [0, 0]), q = curb.map(p => [c[0] + (p[0] - c[0]) * 0.7, c[1] + (p[1] - c[1]) * 0.7]); if (inPoly(curb, c[0], c[1]) && q.every(p => inPoly(curb, p[0], p[1])) && area(q) * sgn > 200) lot = q; } } // клин у развязки: участок — уменьшенный бордюр
  // обход против часовой (в осях x, z: площадь > 0)
  if (sgn < 0) { if (curb) curb.reverse(); if (lot) lot.reverse(); }
  return { curb, lot, plaza: !!curb && !lot };
}

// ---------- рельеф ----------
// Высота земли — сетка с шагом 4 м, каждая клетка из двух треугольников; так же нарезана и видимая земля (northland.js), поэтому ноги и колёса
// стоят ровно на том, что нарисовано. Вдоль дорог (с тротуаром) земля ровная поперёк и идёт по высоте дороги, дальше плавно
// переходит в холмы. Ближние метры путепровода и туннель — отдельно: там два уровня.
export const GRID = { x0: -428, z0: -848, step: 4, nx: 215, nz: 138 };
// ровная площадка обсерватории: x, z, радиус, высота
export const FLAT = { x: -222, z: -715, r: 13.5, r1: 21, y: 34.3 };
export function relief(P, over, tun) { // over: { e, s } — полотно и место пересечения; tun: { e, s0, s1 }
  const { x0, z0, step, nx, nz } = GRID, n = nx * nz, W = new Float64Array(n), S = new Float64Array(n), dm = new Float32Array(n).fill(1e9), bd = new Float32Array(n), by = new Float32Array(n), H = new Float32Array(n);
  const outer = new Uint8Array(n); for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) outer[j * nx + i] = inPoly(P.ring, x0 + i * step, z0 + j * step) ? 0 : 1;
  const REACH = 46, touched = [];
  for (const e of P.roads) {
    bd.fill(1e9); touched.length = 0; const N2 = Math.ceil(e.len);
    for (let k = 0; k <= N2; k++) {
      const u = Math.min(e.len, k), ui = Yidx(e, u), a = e.pts[ui], b = e.pts[ui + 1], l = e.cum[ui + 1] - e.cum[ui] || 1, t = (u - e.cum[ui]) / l, px = a[0] + (b[0] - a[0]) * t, pz = a[1] + (b[1] - a[1]) * t, dx = (b[0] - a[0]) / l, dz = (b[1] - a[1]) / l, sl = (e.y[ui + 1] - e.y[ui]) / l, y = e.y[ui] + (e.y[ui + 1] - e.y[ui]) * t;
      if (over && e === over.e && Math.abs(u - over.s) < OVER.low + 2) continue; if (tun && e === tun.e && u > tun.s0 && u < tun.s1) continue;
      for (let j = Math.max(0, Math.ceil((pz - REACH - z0) / step)); j <= Math.min(nz - 1, (pz + REACH - z0) / step); j++) for (let i = Math.max(0, Math.ceil((px - REACH - x0) / step)); i <= Math.min(nx - 1, (px + REACH - x0) / step); i++) {
        const vx = x0 + i * step - px, vz = z0 + j * step - pz, d = Math.sqrt(vx * vx + vz * vz), q = j * nx + i; if (d >= bd[q] || d > REACH) continue; if (bd[q] > 1e8) touched.push(q); bd[q] = d; by[q] = y + sl * Math.max(-0.5, Math.min(0.5, vx * dx + vz * dz));
      }
    }
    for (const q of touched) { if (over && e === over.e && Math.abs(x0 + (q % nx) * step - over.x) < OVER.low) continue; const c = e.ring && outer[q] ? 27 : e.hw + (e.type === 'fwy' ? 3.4 : 4.6) + 2.4, d = Math.max(0, bd[q] - c), w = (bd[q] < e.hw + 3.6 ? 60 : 1) / ((0.05 + d) ** 3 * (1 + bd[q] * 0.3) ** 4); /* у перекрёстка решает ближняя ось */ W[q] += w; S[q] += w * by[q]; if (d < dm[q]) dm[q] = d; }
  }
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const q = j * nx + i, T = natural(x0 + i * step, z0 + j * step); if (!W[q]) { H[q] = outer[q] ? 0 : T; continue; } const r = S[q] / W[q], Rb = Math.max(10, Math.min(42, 8 + 1.5 * Math.abs(T - r))); H[q] = r + (T - r) * sm(0, Rb, dm[q]);
    const fd = hyp(x0 + i * step - FLAT.x, z0 + j * step - FLAT.z); if (fd < FLAT.r1) H[q] += (FLAT.y - H[q]) * (1 - sm(FLAT.r, FLAT.r1, fd)) * sm(0, 5, dm[q]); }
  return H;
}
const Yidx = (e, u) => { const C = e.cum; let lo = 0, hi = C.length - 2; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (C[m] <= u) lo = m; else hi = m - 1; } return lo; };
// высота на сетке: клетка делится диагональю (0,0)–(1,1)
export function gridY(H, x, z) {
  const { x0, z0, step, nx, nz } = GRID; let u = (x - x0) / step, v = (z - z0) / step; u = u < 0 ? 0 : u > nx - 1.001 ? nx - 1.001 : u; v = v < 0 ? 0 : v > nz - 1.001 ? nz - 1.001 : v;
  const i = u | 0, j = v | 0, a = u - i, b = v - j, q = j * nx + i, h00 = H[q], h11 = H[q + nx + 1]; return a >= b ? h00 + (H[q + 1] - h00) * a + (h11 - H[q + 1]) * b : h00 + (h11 - H[q + nx]) * a + (H[q + nx] - h00) * b;
}
