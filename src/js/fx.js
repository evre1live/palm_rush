// Стрелки маршрута на дороге, рамка остановки, катера со следом.
import * as THREE from 'three';
import { Batch } from './geom.js';
import { canvasTex, U } from './gfx.js';
import { WATER_Y, NZ, levelY } from './map.js';
import { swellAt } from './water.js';
import { carMaterials } from './car.js';

// Стрелки маршрута — объёмные шевроны из «светящегося стекла»: срезанная кромка, стенки, светлая кайма по краю,
// внутри — точечная сетка, под стрелкой — отсвет на асфальте. Остриё смотрит по +z.
// W — половина ширины, S — насколько хвосты ниже острия, TZ — толщина плеча вдоль z, H — высота, C — срез кромки,
// Y — зазор над дорогой, G — шаг точечной сетки.
export const CHEV = { W: 1.0, S: 0.92, TZ: 0.8, H: 0.34, C: 0.06, Y: 0.1, G: 0.19 };
CHEV.T = (CHEV.S + CHEV.TZ) / 2;
// SP — шаг между стрелками, FLOW — скорость их бега по дороге (м/с), NEAR/FAR — где стрелки появляются и гаснут
export const ARROWS = { SP: 3.1, FLOW: 3.4, NEAR: 4, FAR: 64, N: 48 };

function chevronOutline() {
  const { W, S, TZ, T } = CHEV;
  return [[0, T], [-W, T - S], [-W, T - S - TZ], [0, T - TZ], [W, T - S - TZ], [W, T - S]]; // против часовой (x вправо, z вверх)
}
// внешние нормали рёбер контура: ребро i — от точки i к точке i+1
function outNormals(P) { return P.map((a, i) => { const b = P[(i + 1) % P.length], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz); return [dz / l, -dx / l]; }); }
function chevronGeometry() {
  const { H, C, Y } = CHEV, P = chevronOutline(), N = outNormals(P), n = P.length;
  // верхняя грань — контур, ужатый на C (вершина сдвигается по биссектрисе)
  const In = P.map((p, i) => { const a = N[(i + n - 1) % n], b = N[i], k = C / (1 + a[0] * b[0] + a[1] * b[1]); return [p[0] - (a[0] + b[0]) * k, p[1] - (a[1] + b[1]) * k]; });
  const pos = [], nor = [], part = [];
  const v = new THREE.Vector3(), w = new THREE.Vector3(), nn = new THREE.Vector3();
  const tri = (A, B, D, want, kind) => { // треугольник с плоской нормалью, обращённой в сторону want
    v.set(B[0] - A[0], B[1] - A[1], B[2] - A[2]); w.set(D[0] - A[0], D[1] - A[1], D[2] - A[2]); nn.crossVectors(v, w).normalize();
    if (nn.dot(want) < 0) { const t = B; B = D; D = t; nn.negate(); }
    for (const q of [A, B, D]) { pos.push(q[0], q[1], q[2]); nor.push(nn.x, nn.y, nn.z); part.push(kind); }
  };
  const up = new THREE.Vector3(0, 1, 0), yT = Y + H, yB = Y + H - C;
  for (const f of THREE.ShapeUtils.triangulateShape(In.map(p => new THREE.Vector2(p[0], p[1])), [])) tri([In[f[0]][0], yT, In[f[0]][1]], [In[f[1]][0], yT, In[f[1]][1]], [In[f[2]][0], yT, In[f[2]][1]], up, 0);
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, o = new THREE.Vector3(N[i][0], 0, N[i][1]), ob = o.clone().add(up);
    const a0 = [P[i][0], yB, P[i][1]], a1 = [P[j][0], yB, P[j][1]], b0 = [In[i][0], yT, In[i][1]], b1 = [In[j][0], yT, In[j][1]];
    tri(a0, a1, b1, ob, 1); tri(a0, b1, b0, ob, 1); // срезанная кромка
    const c0 = [P[i][0], Y, P[i][1]], c1 = [P[j][0], Y, P[j][1]];
    tri(c0, c1, a1, o, 2); tri(c0, a1, a0, o, 2); // стенка
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('aPart', new THREE.Float32BufferAttribute(part, 1));
  return g;
}
const CHEV_GLSL = (() => {
  const { W, S, TZ, T } = CHEV, l = Math.hypot(S, W), f = (x) => x.toFixed(5);
  // расстояние от точки (x, z) до края шеврона: больше нуля — внутри
  return `float sdChev(vec2 p) { p.x = abs(p.x); const vec2 cn = vec2(${f(S / l)}, ${f(W / l)});
  return min(min(dot(vec2(0.0, ${f(T)}) - p, cn), dot(p - vec2(0.0, ${f(T - TZ)}), cn)), ${f(W)} - p.x); }`;
})();
const ARROW_VS = `attribute float aPart; attribute vec2 aFade; varying vec3 vL; varying vec3 vN; varying float vPart; varying vec2 vF;
void main() { vL = position; vN = normal; vPart = aPart; vF = aFade;
  vec3 p = position; p.y -= (1.0 - aFade.x) * ${(CHEV.Y + CHEV.H + 0.12).toFixed(3)}; // появляется из асфальта и уходит в него
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * instanceMatrix * vec4(p, 1.0); }`;
// Общая окраска «светящегося стекла» — у стрелок маршрута и у полос светофоров. part: 0 — верх, 1 — срезанная кромка, 2 — стенка;
// sd — расстояние до края верха (внутри больше нуля), p — точка верха в метрах (для сетки), h — высота на стенке (0 — низ, 1 — верх),
// lit — освещённость стенки, fw — насколько светлее верх. Выход: a — плотность, m — насколько цвет ближе к светлому.
const HOLO_GLSL = `void holo(float part, float sd, vec2 p, float h, float lit, float fw, out float a, out float m) {
  if (part < 0.5) { // верх: светлая кайма по краю, внутри точечная сетка
    float rim = 1.0 - smoothstep(0.0, 0.075, sd);
    vec2 q = p * ${(1 / CHEV.G).toFixed(4)}; q.x += 0.5 * mod(floor(q.y), 2.0);
    float dd = length(fract(q) - 0.5), w = max(fwidth(dd), 1e-4), dots = 1.0 - smoothstep(0.27 - w, 0.27 + w, dd);
    dots = mix(dots, 0.3, clamp(fwidth(q.y) * 3.5 - 0.7, 0.0, 1.0)); // мелко для экрана — ровный тон вместо ряби
    a = mix(0.2 + 0.42 * dots + 0.18 * fw, 0.88, rim); m = max(rim * 0.85, dots * 0.35 + fw * 0.15);
  } else if (part < 1.5) { a = 0.94; m = 0.8; } // срезанная кромка — самая яркая
  else { a = (0.1 + 0.66 * h * h) * lit; m = h * 0.55; } // стенки: светлые сверху, к низу прозрачные
}
// своё смешение: чуть заслоняет то, что позади, и светит поверх; ночью светится сильнее (с обработкой кадра — ореол)
vec4 holoOut(vec3 col, vec3 hi, float a, float m, float k, float uNight, float uHdr) {
  float A = clamp(a * k, 0.0, 1.0), hk = 1.0 + (uHdr - 1.0) * uNight * 0.5;
  return vec4(mix(col, hi, m) * A * hk, A * (0.8 - 0.4 * uNight));
}`;
const ARROW_FS = `uniform vec3 uCol; uniform vec3 uHi; uniform float uNight; uniform float uHdr;
varying vec3 vL; varying vec3 vN; varying float vPart; varying vec2 vF;
${CHEV_GLSL}
${HOLO_GLSL}
void main() {
  float a, m;
  holo(vPart, sdChev(vL.xz) - ${CHEV.C.toFixed(3)}, vL.xz, clamp((vL.y - ${CHEV.Y.toFixed(3)}) / ${(CHEV.H - CHEV.C).toFixed(3)}, 0.0, 1.0), 0.82 + 0.18 * vN.z, smoothstep(-0.7, 0.8, vL.z), a, m);
  gl_FragColor = holoOut(uCol, uHi, a, m, vF.x, uNight, uHdr); gl_FragColor.rgb *= 1.0 + 0.3 * vF.y; // к острию стекло светлее; по стрелкам бежит светлая волна
  #include <colorspace_fragment>
}`;
const GLOW_VS = `attribute vec2 aFade; varying vec2 vL; varying float vF;
void main() { vL = position.xz; vF = aFade.x; gl_Position = projectionMatrix * viewMatrix * modelMatrix * instanceMatrix * vec4(position, 1.0); }`;
const GLOW_FS = `uniform vec3 uCol; uniform float uNight; uniform float uHdr; varying vec2 vL; varying float vF;
${CHEV_GLSL}
void main() { float sd = sdChev(vL), g = sd > 0.0 ? 1.0 : exp(sd * 2.6); g *= g * vF * (0.16 + 0.34 * uNight) * (1.0 + (uHdr - 1.0) * uNight * 0.4);
  if (g < 0.002) discard; gl_FragColor = vec4(uCol * g, 1.0);
  #include <colorspace_fragment>
}`;
// смешение «стекла»: src·1 + dst·(1 − a) — заслоняет и светит; для отсвета на асфальте — сложение. Альфа кадра (метки луж) не трогается.
const blend = (src, dst) => ({ transparent: true, depthWrite: false, toneMapped: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: src, blendDst: dst, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor });

// Полосы светофоров у стоп-линий — тем же светящимся стеклом: низкий брусок со срезанной кромкой, цвет — сигнал.
// Размер у каждой полосы свой, а кромка и сетка — одинаковые: вершина хранит угол (±1, ±1) и сдвиг от угла в метрах.
export const BAR = { H: 0.16, C: 0.05, Y: 0.012, M: 0.9 };
function barGeometry() {
  const { H, C, Y } = BAR, K = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  const pos = [], off = [], nor = [], part = [], v = new THREE.Vector3(), w = new THREE.Vector3(), nn = new THREE.Vector3();
  // q: [угол x, высота, угол z, сдвиг x, сдвиг z]; ориентация считается на бруске 2×2 м
  const tri = (A, B, D, want, kind) => {
    const P = (q) => [q[0] + q[3], q[1], q[2] + q[4]], a = P(A), b = P(B), d = P(D);
    v.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]); w.set(d[0] - a[0], d[1] - a[1], d[2] - a[2]); nn.crossVectors(v, w).normalize();
    if (nn.dot(want) < 0) { const t = B; B = D; D = t; }
    for (const q of [A, B, D]) { pos.push(q[0], q[1], q[2]); off.push(q[3], q[4]); nor.push(want.x, want.y, want.z); part.push(kind); }
  };
  const up = new THREE.Vector3(0, 1, 0), yT = Y + H, yB = Y + H - C, top = K.map(([x, z]) => [x, yT, z, -x * C, -z * C]);
  tri(top[0], top[1], top[2], up, 0); tri(top[0], top[2], top[3], up, 0);
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4, [x0, z0] = K[i], [x1, z1] = K[j], o = new THREE.Vector3(x0 === x1 ? x0 : 0, 0, z0 === z1 ? z0 : 0), ob = o.clone().add(up).normalize();
    const a0 = [x0, yB, z0, 0, 0], a1 = [x1, yB, z1, 0, 0];
    tri(a0, a1, top[j], ob, 1); tri(a0, top[j], top[i], ob, 1);
    const c0 = [x0, Y, z0, 0, 0], c1 = [x1, Y, z1, 0, 0];
    tri(c0, c1, a1, o, 2); tri(c0, a1, a0, o, 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aOff', new THREE.Float32BufferAttribute(off, 2));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('aPart', new THREE.Float32BufferAttribute(part, 1));
  return g;
}
const BAR_VS = `attribute vec2 aOff; attribute float aPart; attribute vec2 aSize; varying vec3 vL; varying vec3 vN; varying float vPart; varying vec2 vS; varying vec3 vC;
void main() { vec3 p = vec3(position.x * aSize.x + aOff.x, position.y, position.z * aSize.y + aOff.y); vL = p; vN = normal; vPart = aPart; vS = aSize;
  vC = vec3(1.0);
#ifdef USE_INSTANCING_COLOR
  vC = instanceColor;
#endif
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * instanceMatrix * vec4(p, 1.0); }`;
const BAR_FS = `uniform float uNight; uniform float uHdr; varying vec3 vL; varying vec3 vN; varying float vPart; varying vec2 vS; varying vec3 vC;
${HOLO_GLSL}
void main() {
  float a, m, sd = min(vS.x - abs(vL.x), vS.y - abs(vL.z)) - ${BAR.C.toFixed(3)};
  holo(vPart, sd, vL.xz, clamp((vL.y - ${BAR.Y.toFixed(3)}) / ${(BAR.H - BAR.C).toFixed(3)}, 0.0, 1.0), 0.85 + 0.15 * abs(vN.z), 0.25, a, m);
  // сигнал должен читаться и днём: стекло плотнее, светлого меньше, цвет сочнее
  a = min(1.0, a * 1.45 + 0.14); m *= 0.6;
  gl_FragColor = holoOut(vC, mix(vC, vec3(1.0), 0.4), a, m, 1.0, uNight, uHdr);
  #include <colorspace_fragment>
}`;
const BARGLOW_FS = `uniform float uNight; uniform float uHdr; varying vec3 vL; varying vec2 vS; varying vec3 vC;
void main() { float sd = min(vS.x - abs(vL.x), vS.y - abs(vL.z)), g = sd > 0.0 ? 1.0 : exp(sd * 3.0); g *= g * (0.14 + 0.36 * uNight) * (1.0 + (uHdr - 1.0) * uNight * 0.4);
  if (g < 0.002) discard; gl_FragColor = vec4(vC * g, 1.0);
  #include <colorspace_fragment>
}`;
// list: [{ x, z, w, d, ry }] — середина, ширина поперёк улицы, глубина вдоль, поворот. Цвет полосы — setColorAt(i, цвет).
export function holoBars(list) {
  const n = list.length, size = new THREE.InstancedBufferAttribute(new Float32Array(n * 2), 2), uni = { uNight: U.uNight, uHdr: U.uHdr };
  const g = barGeometry(); g.setAttribute('aSize', size);
  const bars = new THREE.InstancedMesh(g, new THREE.ShaderMaterial({ vertexShader: BAR_VS, fragmentShader: BAR_FS, uniforms: uni, ...blend(THREE.OneFactor, THREE.OneMinusSrcAlphaFactor) }), n);
  bars.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3).fill(1), 3);
  const M = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), up = new THREE.Vector3(0, 1, 0);
  list.forEach((t, i) => { q.setFromAxisAngle(up, t.ry); p.set(t.x, 0, t.z); bars.setMatrixAt(i, M.compose(p, q, one)); size.setXY(i, t.w / 2, t.d / 2); });
  // отсвет на асфальте вокруг полосы
  const m = BAR.M, gp = [], go = [];
  for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) { gp.push(x, 0.01, z); go.push(x * m, z * m); }
  const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.Float32BufferAttribute(gp, 3)); gg.setAttribute('aOff', new THREE.Float32BufferAttribute(go, 2)); gg.setAttribute('aSize', size);
  gg.setAttribute('normal', new THREE.Float32BufferAttribute(new Array(gp.length).fill(0), 3)); gg.setAttribute('aPart', new THREE.Float32BufferAttribute(new Array(gp.length / 3).fill(0), 1));
  const glow = new THREE.InstancedMesh(gg, new THREE.ShaderMaterial({ vertexShader: BAR_VS, fragmentShader: BARGLOW_FS, uniforms: uni, ...blend(THREE.OneFactor, THREE.OneFactor) }), n);
  glow.instanceMatrix = bars.instanceMatrix; glow.instanceColor = bars.instanceColor;
  bars.renderOrder = 3; glow.renderOrder = 2; bars.frustumCulled = glow.frustumCulled = false; glow.matrixAutoUpdate = false;
  bars.add(glow); bars.userData.glow = glow;
  return bars;
}

// путь маршрута: длины по ломаной, точка и направление на расстоянии s
class RoutePath {
  constructor(r) {
    this.pts = r.pts; const n = r.pts.length; this.cum = new Float64Array(n);
    for (let i = 1; i < n; i++) this.cum[i] = this.cum[i - 1] + Math.hypot(r.pts[i][0] - r.pts[i - 1][0], r.pts[i][1] - r.pts[i - 1][1]);
    this.len = this.cum[n - 1]; this.o = { x: 0, z: 0 };
  }
  // точка на расстоянии s (за концами — продолжение крайнего отрезка)
  at(s, o = this.o) {
    const P = this.pts, C = this.cum, n = P.length; let i;
    if (s <= 0) i = 1; else if (s >= this.len) i = n - 1; else { let lo = 1, hi = n - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (C[m] < s) lo = m + 1; else hi = m; } i = lo; }
    const a = P[i - 1], b = P[i], L = C[i] - C[i - 1] || 1, k = (s - C[i - 1]) / L;
    o.x = a[0] + (b[0] - a[0]) * k; o.z = a[1] + (b[1] - a[1]) * k; o.y = (a[2] || 0) + ((b[2] || 0) - (a[2] || 0)) * k; return o; // y — на эстакаде
  }
  // ближайшая точка пути к (x, z) на участке [0, sMax]: расстояние и s
  project(x, z, sMax) {
    const P = this.pts, C = this.cum; let bd = Infinity, bs = 0;
    for (let i = 1; i < P.length && C[i - 1] <= sMax; i++) {
      const a = P[i - 1], b = P[i], dx = b[0] - a[0], dz = b[1] - a[1], L2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / L2));
      const d = Math.hypot(a[0] + dx * t - x, a[1] + dz * t - z); if (d < bd) { bd = d; bs = C[i - 1] + t * Math.sqrt(L2); }
    }
    return { d: bd, s: bs };
  }
  // место стрелки: углы сглажены (стрелка поворачивает плавно и чуть срезает угол)
  pose(s, o) {
    const p = this._p || (this._p = { x: 0, z: 0 }), r = 1.5;
    let x = 0, z = 0;
    this.at(s - r, p); x += p.x * 0.25; z += p.z * 0.25; this.at(s, p); x += p.x * 0.5; z += p.z * 0.5; const y = p.y || 0; this.at(s + r, p); x += p.x * 0.25; z += p.z * 0.25;
    this.at(s - 1.8, p); const x0 = p.x, z0 = p.z; this.at(s + 1.8, p);
    o.x = x; o.z = z; o.y = y; o.yaw = Math.atan2(p.x - x0, p.z - z0); return o;
  }
}
const wrapA = (a) => a - Math.round(a / (Math.PI * 2)) * Math.PI * 2;
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export class RouteFx {
  constructor(scene) {
    const N = this.N = ARROWS.N, geo = chevronGeometry();
    this.fade = new THREE.InstancedBufferAttribute(new Float32Array(N * 2), 2); this.fade.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aFade', this.fade);
    this.uni = { uCol: { value: new THREE.Color(0x62eeae) }, uHi: { value: new THREE.Color() }, uNight: U.uNight, uHdr: U.uHdr };
    // своё смешение: стрелка чуть заслоняет дорогу и светит поверх; альфа кадра (метки луж) не трогается
    this.mat = new THREE.ShaderMaterial({ vertexShader: ARROW_VS, fragmentShader: ARROW_FS, uniforms: this.uni, ...blend(THREE.OneFactor, THREE.OneMinusSrcAlphaFactor) });
    this.mesh = new THREE.InstancedMesh(geo, this.mat, N); this.mesh.frustumCulled = false; this.mesh.renderOrder = 4; this.mesh.count = 0;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(this.mesh);
    // отсвет на асфальте — те же места и та же яркость появления
    const { W, T } = CHEV, m = 1.3, gg = new THREE.PlaneGeometry(2 * (W + m), 2 * (T + m)); gg.rotateX(-Math.PI / 2); gg.translate(0, 0.022, 0); gg.setAttribute('aFade', this.fade);
    this.gmat = new THREE.ShaderMaterial({ vertexShader: GLOW_VS, fragmentShader: GLOW_FS, uniforms: this.uni, ...blend(THREE.OneFactor, THREE.OneFactor) });
    this.glow = new THREE.InstancedMesh(gg, this.gmat, N); this.glow.instanceMatrix = this.mesh.instanceMatrix; this.glow.frustumCulled = false; this.glow.renderOrder = 3; this.glow.count = 0; scene.add(this.glow);
    this.setTint(0x62eeae);
    this.path = null; this.route = null; this.live = new Map(); this.dead = []; this.g0 = 0; this.flow = 0; this.shown = 0; this.drops = 0; this.swaps = 0;
    this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._p = new THREE.Vector3(); this._s = new THREE.Vector3(1, 1, 1); this._y = new THREE.Vector3(0, 1, 0); this._x = new THREE.Vector3(1, 0, 0); this._q2 = new THREE.Quaternion(); this._o = { x: 0, z: 0, yaw: 0 };
    // рамка остановки
    const tex = canvasTex(512, 192, (c, W, H) => {
      c.clearRect(0, 0, W, H);
      c.fillStyle = 'rgba(130,255,200,0.07)'; rr(c, 8, 8, W - 16, H - 16, 26); c.fill();
      c.save(); rr(c, 8, 8, W - 16, H - 16, 26); c.clip(); c.shadowColor = 'rgba(120,255,196,0.95)'; c.shadowBlur = 34; c.strokeStyle = 'rgba(120,255,196,0.55)'; c.lineWidth = 12; for (let i = 0; i < 2; i++) { rr(c, 2, 2, W - 4, H - 4, 30); c.stroke(); } c.restore();
      c.strokeStyle = 'rgba(98,238,174,0.7)'; c.lineWidth = 5; rr(c, 8, 8, W - 16, H - 16, 26); c.stroke();
      c.strokeStyle = '#62eeae'; c.lineWidth = 11; c.lineCap = 'round';
      const k = 54; for (const [x, y, sx, sy] of [[10, 10, 1, 1], [W - 10, 10, -1, 1], [W - 10, H - 10, -1, -1], [10, H - 10, 1, -1]]) { c.beginPath(); c.moveTo(x, y + sy * k); c.lineTo(x, y + sy * 20); c.quadraticCurveTo(x, y, x + sx * 20, y); c.lineTo(x + sx * k, y); c.stroke(); }
      c.fillStyle = '#62eeae'; c.beginPath(); c.moveTo(W / 2, H / 2 + 44); c.bezierCurveTo(W / 2 - 46, H / 2 - 6, W / 2 - 30, H / 2 - 50, W / 2, H / 2 - 50); c.bezierCurveTo(W / 2 + 30, H / 2 - 50, W / 2 + 46, H / 2 - 6, W / 2, H / 2 + 44); c.fill();
      c.globalCompositeOperation = 'destination-out'; c.beginPath(); c.arc(W / 2, H / 2 - 16, 13, 0, 7); c.fill(); c.globalCompositeOperation = 'source-over';
    }, false);
    const zg = new THREE.PlaneGeometry(8.0, 3.0); zg.rotateX(-Math.PI / 2);
    this.zmat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false });
    this.zone = new THREE.Mesh(zg, this.zmat); this.zone.renderOrder = 3; this.zone.visible = false; scene.add(this.zone);
  }
  setZone(poi) {
    if (!poi) { this.zone.visible = false; return; }
    const st = poi.stop; this.zone.visible = true; this.zone.position.set(st.x, st.z < NZ ? levelY(st.x, st.z) + 0.04 : 0.03, st.z); this.zone.rotation.y = st.kind === 'g' ? Math.atan2(-st.tdz, st.tdx) : st.kind === 'h' ? 0 : Math.PI / 2;
  }
  // цвет стрелок: мятный — к пассажиру и к адресу, янтарный — к заправке или зарядке
  setTint(hex) { this.uni.uCol.value.setHex(hex); this.uni.uHi.value.setHex(hex).lerp(new THREE.Color(1, 1, 1), 0.6); }
  // все стрелки на дороге гаснут на месте (уходят в асфальт)
  drop() { if (this.live.size) this.drops++; for (const a of this.live.values()) this.dead.push({ x: a.x, z: a.z, yaw: a.yaw, f: a.f }); this.live.clear(); }
  // новый маршрут (его считают заново от места машины несколько раз в секунду). Счёт стрелок сдвигается на то,
  // сколько машина проехала по старому пути, — на том же пути стрелки остаются где были. Где путь другой
  // (свернул не туда, новый адрес, срезал угол на перекрёстке), стрелка гаснет на старом месте и проявляется на новом.
  setRoute(r) {
    const old = this.path; this.route = r;
    if (!r) { this.drop(); this.path = null; return; }
    const P = new RoutePath(r);
    if (old && P.len > 1) { // сдвиг — по нескольким точкам нового пути, лежащим на старом (у машины путь бывает другим: срезан угол перекрёстка)
      const ds = [], A = { x: 0, z: 0 };
      for (const sa of [10, 20, 32, 46]) { if (sa > P.len - 2) break; P.at(sa, A); const pr = old.project(A.x, A.z, sa + 30); if (pr.d < 0.35) ds.push(pr.s - sa); }
      if (!ds.length) { const sa = P.len * 0.5; P.at(sa, A); const pr = old.project(A.x, A.z, sa + 30); if (pr.d < 0.6) ds.push(pr.s - sa); }
      if (ds.length) { ds.sort((a, b) => a - b); this.g0 += ds[ds.length >> 1]; }
    }
    this.path = P;
  }
  update(dt, route, show, t) {
    if (!(dt > 0)) return; // пауза: всё как было
    this.zmat.opacity = 0.78 + Math.sin(t * 4.5) * 0.2;
    const r = route && show && route.pts.length > 1 ? route : null;
    if (r !== this.route) this.setRoute(r);
    this.flow += dt * ARROWS.FLOW;
    const M = this.mesh, F = this.fade.array, kp = 1 - Math.exp(-dt / 0.07), kb = dt / 0.3, o = this._o;
    let n = 0;
    const put = (x, z, yaw, f, s, y = 0) => {
      this._q.setFromAxisAngle(this._y, yaw); this._p.set(x, z < NZ ? levelY(x, z, (y || 0) + 0.4) : y, z);
      if (z < NZ) { const sx = Math.sin(yaw), sz = Math.cos(yaw), k = levelY(x + sx, z + sz, y + 0.4) - levelY(x - sx, z - sz, y + 0.4); if (Math.abs(k) > 0.01) this._q.multiply(this._q2.setFromAxisAngle(this._x, -Math.atan(k / 2))); } // стрелка лежит по склону
      M.setMatrixAt(n, this._m.compose(this._p, this._q, this._s));
      F[n * 2] = f; F[n * 2 + 1] = Math.pow(0.5 + 0.5 * Math.sin((s - t * 15) * 0.42), 6); n++; // по стрелкам бежит светлая волна
    };
    if (this.path) {
      const P = this.path, s0 = ARROWS.NEAR, s1 = Math.min(ARROWS.FAR, P.len - 3), SP = ARROWS.SP;
      const kLo = Math.ceil((this.g0 + s0 - this.flow) / SP), kHi = Math.floor((this.g0 + s1 - this.flow) / SP);
      for (const id of this.live.keys()) if (id < kLo || id > kHi) this.live.delete(id);
      for (let k = kLo; k <= kHi && n < this.N; k++) {
        const s = k * SP + this.flow - this.g0; P.pose(s, o);
        let a = this.live.get(k);
        if (!a) { a = { x: o.x, z: o.z, y: o.y || 0, yaw: o.yaw, born: 0, f: 0 }; this.live.set(k, a); }
        else {
          const dx = o.x - a.x, dz = o.z - a.z, dy = wrapA(o.yaw - a.yaw);
          if (dx * dx + dz * dz > 0.64 || Math.abs(dy) > 0.8) { // место заметно сменилось: не ехать туда, а погаснуть и проявиться
            if (a.f > 0.02) this.dead.push({ x: a.x, z: a.z, y: a.y, yaw: a.yaw, f: a.f });
            a.x = o.x; a.z = o.z; a.y = o.y || 0; a.yaw = o.yaw; a.born = 0; this.swaps++;
          } else { a.x += dx * kp; a.z += dz * kp; a.y += ((o.y || 0) - a.y) * kp; a.yaw += dy * kp; }
        }
        a.born = Math.min(1, a.born + kb);
        a.f = a.born * smooth(s0, s0 + 4.5, s) * smooth(s1, s1 - 9, s);
        put(a.x, a.z, a.yaw, a.f, s, a.y);
      }
    }
    for (let i = this.dead.length - 1; i >= 0; i--) {
      const a = this.dead[i]; a.f -= kb * 1.2;
      if (a.f <= 0) { this.dead[i] = this.dead[this.dead.length - 1]; this.dead.pop(); continue; }
      if (n < this.N) put(a.x, a.z, a.yaw, a.f, 0, a.y || 0);
    }
    this.shown = n; M.count = n; this.glow.count = n; M.instanceMatrix.needsUpdate = true; this.fade.needsUpdate = true;
  }
}
function rr(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.lineTo(x + w - r, y); g.quadraticCurveTo(x + w, y, x + w, y + r); g.lineTo(x + w, y + h - r); g.quadraticCurveTo(x + w, y + h, x + w - r, y + h); g.lineTo(x + r, y + h); g.quadraticCurveTo(x, y + h, x, y + h - r); g.lineTo(x, y + r); g.quadraticCurveTo(x, y, x + r, y); g.closePath(); }

// катера, кружащие по воде; оставляют расходящиеся кольца пены
// пена за лодками (этап 11.10): n сечений; step — секунд хода между сечениями; w0 — полуширина у кормы, spread — на сколько шире на метр;
// len — полкорпуса (от середины до кормы) у моделей и у лодки из кода
export const WAKE = { n: 26, step: 0.16, w0: 0.7, spread: 0.16, len: { 'bt-yacht': 6.4, 'bt-motor': 3.0, 'bt-sail': 4.4, code: 3.3 } };
// буи (этап 6): жёлтые — граница купания у пляжа, красно-белые — фарватер у марины и порта; качаются на волне
export const BUOY = { bob: 0.06, tilt: 0.07 };
export class Buoys {
  // list: [{ x, z, red }]
  constructor(scene, list) {
    const M = carMaterials(), mk = (body, band) => { const b = new Batch();
      b.cyl(0, -0.35, 0, 0.36, 0.42, 0.62, 12, body); b.cyl(0, 0.0, 0, 0.37, 0.37, 0.14, 12, band); b.cyl(0, 0.27, 0, 0.16, 0.05, 0.6, 8, body); b.ball(0, 0.92, 0, 0.11, 0.11, 0.11, band, { ws: 8, hs: 5 }); return b.build(); };
    this.list = list; this.sets = [];
    for (const red of [false, true]) {
      const L = list.filter(o => !!o.red === red); if (!L.length) continue;
      const m = new THREE.InstancedMesh(mk(red ? 0xe8352f : 0xffd23c, 0xfff6ea), M.sharedMat, L.length); m.castShadow = true; m.frustumCulled = false; m.name = red ? 'buoysRed' : 'buoysYellow'; scene.add(m);
      this.sets.push({ m, L });
    }
    this.t = 0; this.update(0);
  }
  update(dt) {
    this.t += dt; const t = this.t, M4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3(1, 1, 1);
    for (const S of this.sets) { S.L.forEach((o, i) => { const ph = o.x * 0.13 + o.z * 0.07, W = swellAt(o.x, o.z); e.set(Math.sin(t * 1.3 + ph) * BUOY.tilt - Math.atan(W.gz * 1.6), ph, Math.cos(t * 1.1 + ph) * BUOY.tilt + Math.atan(W.gx * 1.6)); q.setFromEuler(e); M4.compose(p.set(o.x, WATER_Y + W.h + Math.sin(t * 1.6 + ph) * BUOY.bob, o.z), q, s); S.m.setMatrixAt(i, M4); }); S.m.instanceMatrix.needsUpdate = true; } // с этапа 12 буй ещё и на волне глади
  }
}
// пена за кормой: лента, uv.x — от кормы (0) к хвосту (1), uv.y — поперёк (этап 11.10 «Такси»; катера героя — этап 8)
export function wakeMaterial(k = 1, pw = 1.6) { // k — насколько густая пена, pw — как быстро тает к хвосту
  return new THREE.ShaderMaterial({ uniforms: { uTime: U.uTime, uNight: U.uNight, uK: { value: k }, uP: { value: pw } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform float uTime; uniform float uNight; uniform float uK; uniform float uP; varying vec2 vUv;
float hs(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hs(i), hs(i + vec2(1.0, 0.0)), f.x), mix(hs(i + vec2(0.0, 1.0)), hs(i + vec2(1.0, 1.0)), f.x), f.y); }
void main(){
  float e = 1.0 - abs(vUv.y * 2.0 - 1.0), n = vn(vec2(vUv.x * 22.0 - uTime * 1.4, vUv.y * 7.0)) * 0.6 + vn(vec2(vUv.x * 55.0 - uTime * 2.3, vUv.y * 15.0)) * 0.4;
  float rg = vn(vec2(vUv.x * 40.0 - uTime * 1.7, vUv.y * 4.0)) * 0.12, ed = smoothstep(0.0, 0.10 + rg, e) * smoothstep(0.36, 0.12, e); // «усы»: мягкие с обеих сторон, рваные — без прямого края ленты
  float foam = (ed * 0.75 * (1.0 - vUv.x) + smoothstep(0.42, 1.0, e + rg - 0.06) * (1.0 - vUv.x) * 0.95) * smoothstep(0.32, 0.74, n + 0.24 * (1.0 - vUv.x));
  float a = min(0.95, foam * pow(1.0 - vUv.x, uP) * smoothstep(0.0, 0.06, vUv.x + 0.02) * 0.8 * uK);
  gl_FragColor = vec4(mix(vec3(0.96, 0.98, 1.0), vec3(0.13, 0.16, 0.25), uNight), a);
  #include <colorspace_fragment>
}`, transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
}
// рулевые декоративных лодок: место, наклон и куда руки (румпель, колено) — в осях модели (нос — +Z)
const HELM = {
  'bt-motor': { x: 0.35, cy: 1.26, z: -1.25, k: 1, lean: 0.05, grip: [[0.08, 1.62, -1.2], [0.55, 1.47, -0.85]] },
  'bt-sail': { x: 0.45, cy: 1.45, z: -3.85, k: 1, lean: 0.05, grip: [[0.22, 1.72, -4.05], [0.62, 1.62, -3.45]] },
};
export class Boats {
  constructor(scene, water) {
    this.scene = scene; this.uni = water.userData.uni.uWake.value; this.list = []; this.rings = []; this.t = 0;
    const M = carMaterials();
    const mk = (col) => {
      const b = new Batch();
      const hull = [[3.6, 0], [2.2, -1.05], [-3.0, -1.1], [-3.3, -0.8], [-3.3, 0.8], [-3.0, 1.1], [2.2, 1.05]];
      b.poly(hull, WATER_Y - 0.2, WATER_Y + 0.45, col, { cap: false, smooth: true });
      b.poly(hull, WATER_Y + 0.45, WATER_Y + 0.7, 0xb8744a, { top: 0xd9955f, smooth: true });
      b.box(-0.6, WATER_Y + 0.7, 0, 2.6, 0.04, 1.5, 0x6a3f2a, { f: 4 });
      b.box(0.9, WATER_Y + 0.7, 0, 0.08, 0.5, 1.6, 0x9fd8dc, { f: 63 });
      b.box(-0.2, WATER_Y + 0.7, 0, 0.5, 0.3, 1.3, 0xfff0d6); b.box(-1.5, WATER_Y + 0.7, 0, 0.5, 0.3, 1.3, 0xfff0d6);
      b.box(-0.2, WATER_Y + 1.0, 0.3, 0.36, 0.42, 0.4, 0xfff6ea); b.ball(-0.2, WATER_Y + 1.58, 0.3, 0.15, 0.16, 0.15, 0xd9a07a, { ws: 6, hs: 4 });
      b.box(-3.35, WATER_Y + 0.3, 0, 0.3, 0.6, 0.5, 0x3a2a36);
      const m = new THREE.Mesh(b.build(), M.sharedMat); m.castShadow = true; scene.add(m); return m;
    };
    // круги катеров — мимо шоссе (этап 10.2): к северу от него, между Новым городом и южным шоссе, у пляжа
    // Дорога — «стадион» (этап 11.9): две прямые и два полукруга радиуса r (на узком эллипсе длинная яхта вертелась бы на месте);
    // ось — вдоль x или z; v — скорость, м/с; rx, rz — размах дороги; s — где лодка сейчас (м). Модели из «Рыбака» (useModels):
    // моторная яхта, катер, парусник
    const way = (o) => ({ ...o, rx: o.axis === 'x' ? o.L + o.r : o.r, rz: o.axis === 'x' ? o.r : o.L + o.r, P: 4 * o.L + 2 * Math.PI * o.r });
    this.list.push({ m: mk(0xfff6ea), ...way({ cx: -40, cz: -212, axis: 'x', L: 84, r: 11, v: 6 }), s: 30, want: 'bt-yacht' });
    this.list.push({ m: mk(0xff8fa8), ...way({ cx: 0, cz: 348, axis: 'x', L: 112, r: 5.5, v: 6.5 }), s: 260, want: 'bt-motor' });
    this.list.push({ m: mk(0x8fd9bb), ...way({ cx: 410, cz: 0, axis: 'z', L: 92, r: 8, v: 4 }), s: 120, want: 'bt-sail' });
    this.list.push({ m: mk(0xff5fa2), ...way({ cx: 167, cz: 0, axis: 'z', L: 44, r: 6.5, v: 8 }), s: 40, want: 'bt-motor' }); // катер в заливе между островами (этап 6, концепт 06)
    this.k = 0;
    // пена за кормой (этап 11.10): лента по пройденной дороге, расширяется и тает; по краям — «усы» волны, в середине — бурун
    const N = WAKE.n, nb = this.list.length, pos = new Float32Array(nb * (N + 1) * 2 * 3), uv = new Float32Array(nb * (N + 1) * 2 * 2), idx = [];
    for (let b = 0; b < nb; b++) for (let k = 0; k <= N; k++) { const o = (b * (N + 1) + k) * 2; uv.set([k / N, 0, k / N, 1], o * 2); if (k < N) idx.push(o, o + 2, o + 1, o + 1, o + 2, o + 3); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(idx);
    const wm = wakeMaterial();
    this.wake = new THREE.Mesh(g, wm); this.wake.frustumCulled = false; this.wake.renderOrder = 3; this.wake.name = 'wake'; scene.add(this.wake);
  }
  // точка дороги-«стадиона» в s метрах от начала: [x, z, куда смотрит dx, dz]
  pos(b, s) {
    const L = b.L, r = b.r, P = b.P; s = ((s % P) + P) % P; let u, v, du, dv;
    if (s < 2 * L) { u = -L + s; v = -r; du = 1; dv = 0; }
    else if (s < 2 * L + Math.PI * r) { const a = (s - 2 * L) / r - Math.PI / 2; u = L + r * Math.cos(a); v = r * Math.sin(a); du = -Math.sin(a); dv = Math.cos(a); }
    else if (s < 4 * L + Math.PI * r) { u = L - (s - 2 * L - Math.PI * r); v = r; du = -1; dv = 0; }
    else { const a = (s - 4 * L - Math.PI * r) / r + Math.PI / 2; u = -L + r * Math.cos(a); v = r * Math.sin(a); du = -Math.sin(a); dv = Math.cos(a); }
    return b.axis === 'z' ? [b.cx + v, b.cz + u, dv, du] : [b.cx + u, b.cz + v, du, dv];
  }
  // модели лодок из «Рыбака» (носом к +Z): get — models.js model; draft — осадка, м (на столько корпус в воде)
  useModels(get) {
    const DRAFT = { 'bt-yacht': 0.95, 'bt-motor': 0.5, 'bt-sail': 0.6 }; let n = 0;
    for (const b of this.list) {
      const m = get(b.want); if (!m || b.model) continue;
      const mesh = new THREE.Mesh(m.geo, m.mat); mesh.castShadow = true; mesh.rotation.order = 'YXZ'; this.scene.add(mesh); this.scene.remove(b.m);
      if (m.geoLo) mesh.userData.lod = { hi: m.geo, lo: m.geoLo, E: m.lodE }; // вдали — облегчённая сетка (этап 12.1)
      b.m = mesh; b.model = b.want; b.draft = DRAFT[b.want] || 0.5; n++;
    }
    return n;
  }
  // кто правит лодкой (0.24.0): у моторной лодки и парусника на кругах раньше никого не было — лодки ходили сами. Рулевой сидит
  // у кормы, правая рука — на румпеле, левая — на колене (места — в осях модели). У яхты рулевой в рубке, его не видно
  crew(people) {
    if (!people || !people.addRider) return 0; let n = 0;
    this.list.forEach((b, i) => {
      const S = HELM[b.model]; if (!S || b.crew) return;
      const host = { seat: (k) => (k === 0 ? S : null), seatObj: () => b.m };
      b.crew = people.addRider(host, 0, { seed: 5100 + i * 17 }); n++;
    });
    return n;
  }
  // кольцо волны на воде (катер героя, полиция): занимает следующее из четырёх мест
  ring(x, z) { this.rings[this.k % 4] = { x, z, t: this.t }; this.k++; this.last = this.t; }
  update(dt) {
    this.t += dt;
    this.list.forEach((b, i) => {
      b.s += b.v * dt; const [x, z, dx, dz] = this.pos(b, b.s), W = swellAt(x, z), bob = Math.sin(this.t * 2 + i) * 0.05 + W.h; // с этапа 12 — и на волнах глади
      const gF = W.gx * dx + W.gz * dz, gX = W.gx * dz - W.gz * dx; // склон вдоль хода и поперёк (к правому борту)
      if (b.model) { b.m.position.set(x, WATER_Y - b.draft + bob, z); b.m.rotation.y = Math.atan2(dx, dz); b.m.rotation.z = Math.sin(this.t * 1.7 + i) * 0.03 + Math.atan(gX * 1.4); b.m.rotation.x = Math.sin(this.t * 1.3 + i * 2) * 0.012 - Math.atan(gF * 1.4); }
      else { b.m.position.set(x, bob, z); b.m.rotation.y = Math.atan2(-dz, dx); b.m.rotation.z = Math.sin(this.t * 1.7 + i) * 0.04; }
      b.x = x; b.z = z;
    });
    // пена: сечения ленты по дороге за кормой (корма — полкорпуса позади), шаг — по скорости
    { const A = this.wake.geometry.attributes.position, P = A.array, N = WAKE.n;
      this.list.forEach((b, bi) => {
        const half = (WAKE.len[b.model || 'code'] || 3.3), step = b.v * WAKE.step;
        for (let k = 0; k <= N; k++) {
          const [x, z, dx, dz] = this.pos(b, b.s - half - k * step), w = WAKE.w0 + k * step * WAKE.spread, o = ((bi * (N + 1) + k) * 2) * 3;
          P[o] = x - dz * w; P[o + 1] = WATER_Y + 0.04; P[o + 2] = z + dx * w; P[o + 3] = x + dz * w; P[o + 4] = WATER_Y + 0.04; P[o + 5] = z - dx * w;
        }
      });
      A.needsUpdate = true; }
    // кольца следа: по очереди за каждым катером
    if (this.t - (this.last || 0) > 0.55) { this.last = this.t; const b = this.list[this.k % this.list.length]; this.rings[this.k % 4] = { x: b.x, z: b.z, t: this.t }; this.k++; }
    for (let i = 0; i < 4; i++) { const r = this.rings[i], u = this.uni[i]; if (!r) { u.w = 0; continue; } const age = this.t - r.t; u.set(r.x, r.z, 1.2 + age * 3.2, Math.max(0, 0.75 - age * 0.34)); }
  }
}
