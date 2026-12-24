// Модели машин из Tripo: сетка — models/<id>.mesh.json, текстура — models/<id>.webp (готовит tools/cars.py).
// Если файл не пришёл (нет сети, страница открыта с диска), игра рисует прежние машины из кода.
import * as THREE from 'three';
import MAN from '../../assets/models/manifest.json';
import { U, addKeepA, lightPatch, seePatch } from './gfx.js';
import { litPatch } from './lit.js';
import { packOf, packUrl } from './packs.js';

export const MODELS = MAN.models;
export const TAXI_MODEL = {};   // машина игрока → модель
export const TRAFFIC_MODELS = []; // модели для потока
for (const m of Object.values(MODELS)) { if (m.car) TAXI_MODEL[m.car] = m.id; else if (m.group === 'traffic') TRAFFIC_MODELS.push(m.id); }
const BASE = 'models/';
const cache = new Map(), done = new Map();
export const TEXQ = { small: false }; // телефонам — текстуры зданий вдвое меньше: меньше качать и хранить

// двоичные данные сетки лежат в JSON строкой base64
const b64u8 = (str) => { const s = atob(str), n = s.length, u = new Uint8Array(n); for (let i = 0; i < n; i++) u[i] = s.charCodeAt(i); return u; };
function unpack(j) { return b64u8(j.data).buffer; }

// ---------- облегчённые сетки (LOD, этап 12.1) ----------
// lod в файле модели — упрощённые индексы поверх тех же вершин (tools/lod.mjs), lodErr — их ошибка (доля размера модели).
// Облегчённая сетка рисуется, когда её ошибка на экране меньше LOD.px точек экрана: вдали, на мелком масштабе и на слабой графике
// (там порог больше). LOD.iso, ppm (точек на метр в классике), f (фокус перспективы в точках) и место камеры обновляет кадр (main.js).
export const LOD = { px: 1.6, iso: true, ppm: 10, f: 600, cx: 0, cy: 0, cz: 0, off: false, n: 0 };
export function lodGeo(geo, idx) {
  const g = new THREE.BufferGeometry();
  for (const k in geo.attributes) g.setAttribute(k, geo.attributes[k]); // вершины общие: облегчённая сетка — только свои индексы
  g.setIndex(new THREE.BufferAttribute(idx, 1)); g.boundingSphere = geo.boundingSphere; g.boundingBox = geo.boundingBox;
  return g;
}
// m.geo уже со всеми своими атрибутами; lod = { b64, err } из файла модели
export function lodSetup(m, lod) {
  if (!lod || !lod.b64 || !m.geo || !m.geo.index) return;
  const u = b64u8(lod.b64), idx = m.geo.index.array instanceof Uint32Array ? new Uint32Array(u.buffer) : new Uint16Array(u.buffer);
  m.geoLo = lodGeo(m.geo, idx);
  const bb = m.geo.boundingBox || (m.geo.computeBoundingBox(), m.geo.boundingBox), sx = bb.max.x - bb.min.x, sy = bb.max.y - bb.min.y, sz = bb.max.z - bb.min.z;
  m.lodE = (lod.err || 0.03) * Math.max(sx, sy, sz); // ошибка в метрах
}
export const lodOf = (m) => ({ geoLo: (m && m.geoLo) || null, lodE: (m && m.lodE) || 0 });
// mesh.userData.lod = { hi, lo, E }: какую из двух сеток рисовать для точки (x, y, z); true — облегчённую
export function lodPick(mesh, x, y, z) {
  const L = mesh.userData.lod; if (!L) return false;
  let lo = false;
  if (!LOD.off) { const ppm = LOD.iso ? LOD.ppm : LOD.f / Math.max(1, Math.hypot(x - LOD.cx, y - LOD.cy, z - LOD.cz)); lo = L.E * ppm < LOD.px; }
  const g = lo ? L.lo : L.hi; if (mesh.geometry !== g) mesh.geometry = g;
  return lo;
}
// сетка: заголовок 40 байт, затем вершины (u16×3), координаты текстуры (u16×2), нормали (i8×3), индексы
export function parseMesh(buf) {
  const dv = new DataView(buf);
  if (dv.getUint32(0, true) !== 0x31435854) throw new Error('не сетка машины');
  const nv = dv.getUint32(4, true), ni = dv.getUint32(8, true), wide = dv.getUint32(12, true) & 1;
  const mn = [dv.getFloat32(16, true), dv.getFloat32(20, true), dv.getFloat32(24, true)], mx = [dv.getFloat32(28, true), dv.getFloat32(32, true), dv.getFloat32(36, true)];
  let o = 40;
  const qp = new Uint16Array(buf, o, nv * 3); o += nv * 6;
  const quv = new Uint16Array(buf, o, nv * 2); o += nv * 4;
  const qn = new Int8Array(buf, o, nv * 3); o += nv * 3; o += (4 - o % 4) % 4;
  const idx = wide ? new Uint32Array(buf, o, ni) : new Uint16Array(buf, o, ni);
  const pos = new Float32Array(nv * 3);
  for (let k = 0; k < 3; k++) { const a = mn[k], s = (mx[k] - mn[k]) / 65535; for (let i = k; i < nv * 3; i += 3) pos[i] = a + qp[i] * s; }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(qn, 3, true));
  g.setAttribute('uv', new THREE.BufferAttribute(quv, 2, true));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.computeBoundingSphere(); g.computeBoundingBox();
  return g;
}

// материал машины: цвет из текстуры; в альфа-канале — маска фар, фонарей и таблички (светятся в темноте).
// cut — общие для машины данные о дверях, багажнике и колёсах: кузов рисуется без них, а каждая часть — отдельно
// (та же сетка, лишние точки отбрасывает шейдер), поэтому двери открываются, а колёса крутятся без резки модели.
// keep: −1 — кузов; 0, 1 — двери; 2 — багажник; 10…13 — колёса.
// sig — огни машины: { uSig: (тормоз, левый поворотник, правый, насколько разбиты стёкла), uLamp: (z задних огней, z передних, выше этой высоты огни не в счёт) };
// dent — вмятины: { uDentP[4]: (место, радиус), uDentD[4]: смещение } — только у машины игрока
// paint — перекраска кузова и дисков (paintUniforms): своя у каждой машины игрока, у потока её нет
// spin — колёса-детали крутятся прямо в шейдере (у машин потока одна сетка на машину): { uWheelC[4]: (центр, 1 — переднее), uSpin: (угол качения, угол руля) }
// Блеск (этап 13): лак кузова, стёкла и диски отражают панораму города вокруг машины игрока (envcube.js) и дают блик солнца;
// резина матовая. opts.matte — без блеска (тёмная изнанка пустого кузова).
export function carMat(map, opts = {}, cut = null, keep = -1, sig = null, dent = null, paint = null, spin = null) {
  const matte = !!opts.matte; if ('matte' in opts) { opts = { ...opts }; delete opts.matte; }
  const m = new THREE.MeshLambertMaterial({ map, ...opts });
  m.shadowSide = THREE.DoubleSide;
  if (map && map.userData.nrm) { m.normalMap = map.userData.nrm; m.normalScale.set(1, -1); } // карта нормалей Tripo (этап 12.5), у текстуры перевёрнут v — зелёный наоборот
  const own = { ...(cut ? { ...cut, uKeep: { value: keep } } : {}), ...(sig ? { uBump: SIG0.uBump, ...sig } : { uSig: SIG0.uSig, uLamp: SIG0.uLamp, uBump: SIG0.uBump }), ...(dent || {}), ...(paint || {}), ...(spin || {}) };
  m.defines = {}; if (cut) m.defines.CAR_CUT = ''; if (dent) m.defines.CAR_DENT = ''; if (paint) m.defines.CAR_PAINT = ''; if (spin) m.defines.CAR_SPIN = ''; if (matte) m.defines.CAR_MATTE = '';
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uNight = U.uNight; sh.uniforms.uHdr = U.uHdr; sh.uniforms.uTime = U.uTime;
    sh.uniforms.uEnv = U.uEnv; sh.uniforms.uEnvK = U.uEnvK; sh.uniforms.uSunW = U.uSunW; sh.uniforms.uWet = U.uWet;
    Object.assign(sh.uniforms, own);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
varying vec3 vLoc;
uniform vec4 uBump; uniform vec3 uLamp; varying float vBump; // смятый бампер (этап 19): uBump — (зад, перёд модели по z, смято спереди, сзади)
#ifdef CAR_DENT
uniform vec4 uDentP[4]; uniform vec3 uDentD[4]; varying float vDent;
#endif
#ifdef CAR_SPIN
attribute float aWheel; uniform vec4 uWheelC[4]; uniform vec2 uSpin; varying float vWheelK;
// колесо k: качение вокруг своей оси (X), переднее — ещё и поворот руля вокруг вертикали через центр колеса
vec3 wheelTurn(vec3 v, int k, bool point) {
  vec3 c = uWheelC[k].xyz, p = point ? v - c : v; float cs = cos(uSpin.x), sn = sin(uSpin.x);
  p.yz = vec2(p.y * cs - p.z * sn, p.y * sn + p.z * cs);
  if (uWheelC[k].w > 0.5) { float cb = cos(uSpin.y), sb = sin(uSpin.y); p.xz = vec2(p.x * cb + p.z * sb, p.z * cb - p.x * sb); }
  return point ? p + c : p;
}
#endif`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
#ifdef CAR_SPIN
 if (aWheel > 0.5) objectNormal = wheelTurn(objectNormal, int(aWheel - 0.5), false);
#endif`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
 vLoc = position;
 { float bt = uLamp.z * 0.56, lk = 1.0 - smoothstep(bt - 0.1, bt + 0.08, position.y), bw = 0.72 + 0.28 * sin(position.x * 17.0 + position.y * 11.0);
   float bf = smoothstep(uBump.y - 0.62, uBump.y - 0.04, position.z) * uBump.z, br = (1.0 - smoothstep(uBump.x + 0.04, uBump.x + 0.62, position.z)) * uBump.w;
#ifdef CAR_SPIN
   if (aWheel > 0.5) { bf = 0.0; br = 0.0; }
#endif
   transformed.z += (br - bf) * lk * 0.2 * bw; transformed.y -= (bf + br) * lk * 0.05 * bw; vBump = (bf + br) * lk; }
#ifdef CAR_SPIN
 vWheelK = aWheel;
 if (aWheel > 0.5) transformed = wheelTurn(transformed, int(aWheel - 0.5), true);
#endif
#ifdef CAR_DENT
 { float dk = 0.0; for (int i = 0; i < 4; i++) { float r = uDentP[i].w; if (r > 0.0) { float k = 1.0 - smoothstep(0.0, r, distance(position, uDentP[i].xyz)); k *= k; transformed += uDentD[i] * k; dk += k * length(uDentD[i]) * 7.0; } } vDent = min(dk, 1.0); }
#endif`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
uniform float uNight; uniform float uHdr; uniform float uTime; uniform vec4 uSig; uniform vec3 uLamp; varying float vBump;
uniform samplerCube uEnv; uniform vec4 uEnvK; uniform vec3 uSunW; uniform float uWet;
varying vec3 vLoc;
// блеск точки: gGloss — насколько гладкая (1 — лак, 0 — резина), gGlass — стекло, gMetal — металл диска, gDirt — грязь; gSpec — блик солнца
// gNs — нормаль для отражений: мелкий рельеф карты нормалей в ней приглушён, иначе отражение дробится, как в мятой фольге
float gGloss = 0.0; float gGlass = 0.0; float gMetal = 0.0; float gDirt = 0.0; vec3 gSpec = vec3(0.0); vec3 gNs = vec3(0.0, 0.0, 1.0);
#ifdef CAR_SPIN
varying float vWheelK;
#endif
#ifdef CAR_DENT
varying float vDent;
#endif
#ifdef CAR_CUT
uniform vec3 uBoxMin[3]; uniform vec3 uBoxMax[3]; uniform vec3 uBoxOn; uniform vec4 uWheel[4]; uniform vec4 uWheelW; uniform float uKeep;
bool inBox(vec3 a, vec3 b) { return all(greaterThanEqual(vLoc, a)) && all(lessThanEqual(vLoc, b)); }
// цилиндр слитого с кузовом колеса k (у колеса-детали радиус 0 — кузов его не вырезает)
bool inWheel(int k) { vec4 w = uWheel[k]; return abs(vLoc.x - w.x) < uWheelW[k] && distance(vLoc.yz, w.yz) < w.w; }
#endif
#ifdef CAR_PAINT
uniform vec3 uPaintFrom; uniform vec3 uPaintTo; uniform vec2 uPaintK; uniform vec4 uPaintKeep; uniform vec4 uRim; uniform vec4 uPWheel[4]; uniform vec4 uDirt;
// грязь (этап 11.11): гладкий шум по месту точки на модели
float dh3(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
float dn3(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(mix(dh3(i), dh3(i + vec3(1.0, 0.0, 0.0)), f.x), mix(dh3(i + vec3(0.0, 1.0, 0.0)), dh3(i + vec3(1.0, 1.0, 0.0)), f.x), f.y), mix(mix(dh3(i + vec3(0.0, 0.0, 1.0)), dh3(i + vec3(1.0, 0.0, 1.0)), f.x), mix(dh3(i + vec3(0.0, 1.0, 1.0)), dh3(i + vec3(1.0, 1.0, 1.0)), f.x), f.y), f.z); }
vec3 pRgb2hsv(vec3 c) { vec4 K = vec4(0.0, -1.0 / 3.0, 2.0 / 3.0, -1.0); vec4 p = mix(vec4(c.bg, K.wz), vec4(c.gb, K.xy), step(c.b, c.g)); vec4 q = mix(vec4(p.xyw, c.r), vec4(c.r, p.yzx), step(p.x, c.r)); float d = q.x - min(q.w, q.y); return vec3(abs(q.z + (q.w - q.y) / (6.0 * d + 1.0e-10)), d / (q.x + 1.0e-10), q.x); }
vec3 pHsv2rgb(vec3 c) { vec4 K = vec4(1.0, 2.0 / 3.0, 1.0 / 3.0, 3.0); vec3 p = abs(fract(c.xxx + K.xyz) * 6.0 - K.www); return c.z * mix(K.xxx, clamp(p - K.xxx, 0.0, 1.0), c.y); }
bool pWheel(vec4 w) { return abs(vLoc.x - w.x) < 0.3 && distance(vLoc.yz, w.yz) < w.w; }
#endif`)
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
#ifdef CAR_CUT
  // uKeep: −1 — кузов; 0, 1 — двери; 2 — багажник; 20 — колесо-деталь (свои треугольники, без вырезки);
  // 30…33 — нижняя половина слитого колеса (её отражение рисует верх)
  { bool wh = inWheel(0) || inWheel(1) || inWheel(2) || inWheel(3);
    if (uKeep < -0.5) { if (wh || (uBoxOn.x > 0.5 && inBox(uBoxMin[0], uBoxMax[0])) || (uBoxOn.y > 0.5 && inBox(uBoxMin[1], uBoxMax[1])) || (uBoxOn.z > 0.5 && inBox(uBoxMin[2], uBoxMax[2]))) discard; }
    else if (uKeep < 2.5) { if (wh || !(uKeep < 0.5 ? inBox(uBoxMin[0], uBoxMax[0]) : uKeep < 1.5 ? inBox(uBoxMin[1], uBoxMax[1]) : inBox(uBoxMin[2], uBoxMax[2]))) discard; }
    else if (uKeep > 25.0) { int k = int(uKeep - 29.5); if (!inWheel(k) || vLoc.y > uWheel[k].y + 0.004) discard; } }
#endif`)
      .replace('#include <map_fragment>', `#include <map_fragment>
#ifdef CAR_PAINT
  // перекраска: пиксели цвета заводской краски (по тону) получают новый цвет, блики и тени остаются.
  // Огни и стёкла (альфа текстуры меньше 255: у стёкол 250) и табличку такси на крыше (ящик uPaintKeep) не трогаем. Диски — светлый металл внутри колёс
  if (diffuseColor.a > 0.99 && (uPaintK.x > 0.0 || uRim.a > 0.0)) {
    vec3 sc = pow(max(diffuseColor.rgb, 0.0), vec3(1.0 / 2.2)), hsv = pRgb2hsv(sc);
    bool wh = pWheel(uPWheel[0]) || pWheel(uPWheel[1]) || pWheel(uPWheel[2]) || pWheel(uPWheel[3]);
    if (wh) { if (uRim.a > 0.0) { float k = clamp((hsv.z - 0.4) / 0.2, 0.0, 1.0) * clamp((0.4 - hsv.y) / 0.15, 0.0, 1.0) * uRim.a; sc = mix(sc, uRim.rgb * (0.3 + 0.85 * hsv.z), k); } }
    else if (uPaintK.x > 0.0 && !(vLoc.y > uPaintKeep.w && abs(vLoc.x) < uPaintKeep.x && vLoc.z > uPaintKeep.y && vLoc.z < uPaintKeep.z)) {
      if (uPaintFrom.y < 0.05) {
        // чёрная заводская краска: красится тёмное и бесцветное (бирюзовые стёкла и огни не трогаем); блеск краски остаётся — тень темнее, блик светлее
        float k = clamp((0.5 - hsv.z) / 0.12, 0.0, 1.0) * clamp((uPaintK.y - hsv.y) / 0.08, 0.0, 1.0) * uPaintK.x;
        float v = uPaintTo.z * clamp(0.45 + hsv.z / uPaintFrom.z * 0.55, 0.3, 1.4);
        sc = mix(sc, pHsv2rgb(vec3(uPaintTo.x, uPaintTo.y, min(1.0, v))), k);
      } else {
        float dh = abs(hsv.x - uPaintFrom.x); dh = min(dh, 1.0 - dh) * 360.0;
        float k = clamp((42.0 - dh) / 14.0, 0.0, 1.0) * clamp((hsv.y - 0.1) / 0.14, 0.0, 1.0) * uPaintK.x;
        sc = mix(sc, pHsv2rgb(vec3(uPaintTo.x, min(1.0, hsv.y / uPaintFrom.y * uPaintTo.y), min(1.0, hsv.z / uPaintFrom.z * uPaintTo.z))), k);
      }
    }
    diffuseColor.rgb = pow(sc, vec3(2.2));
  }
  // грязь: налёт клочьями, гуще снизу кузова (пороги, колёса, бампер); огни не трогаем
  if (uDirt.x > 0.002 && diffuseColor.a > 0.97) {
    float low = 1.0 - smoothstep(uDirt.y, uDirt.z, vLoc.y), n = dn3(vLoc * 3.3 + uDirt.w) * 0.62 + dn3(vLoc * 11.0 - uDirt.w) * 0.38;
    float k = clamp(uDirt.x * (0.45 + 1.2 * low) * 1.25 - (1.0 - n) * 0.7, 0.0, 0.88);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.13, 0.095, 0.06) * (0.75 + 0.5 * n), k); gDirt = k;
  }
#endif`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
  { float gk = diffuseColor.a > 0.97 ? 0.0 : clamp((1.0 - diffuseColor.a) * 2.0, 0.0, 1.0), hk = 1.0 + (uHdr - 1.0) * uNight; // альфа 250 — стекло («не красить»), не огонь
    totalEmissiveRadiance += diffuseColor.rgb * gk * (0.15 + 1.25 * uNight) * hk;
    // стоп-сигналы и поворотники: огни ниже таблички, сзади и спереди
    float low = step(vLoc.y, uLamp.z), rear = step(vLoc.z, uLamp.x) * low, front = step(uLamp.y, vLoc.z) * low, glare = 1.0 + (uHdr - 1.0) * 0.55;
    totalEmissiveRadiance += diffuseColor.rgb * gk * rear * uSig.x * 1.5 * glare;
    float bl = (vLoc.x > 0.0 ? uSig.y : uSig.z) * gk * (rear + front) * step(0.5, fract(uTime * 1.45));
    totalEmissiveRadiance += vec3(1.0, 0.5, 0.06) * bl * 1.3 * glare; }
#ifdef CAR_DENT
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.5, 0.47, 0.47) + 0.03, vDent * 0.85);
#endif
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.3, 0.29, 0.3) + 0.015, clamp(vBump, 0.0, 1.0) * 0.85); // бампера нет — тёмное железо под ним
#ifndef CAR_MATTE
  { // блеск (этап 13): кузов — лак, стекло (альфа текстуры 250) зеркальнее, в колёсах тёмное — резина (матовая), светлое — металл диска
    float ga = diffuseColor.a, gmx = max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b)), gwh = 0.0;
    gGloss = 1.0; gGlass = step(0.972, ga) * (1.0 - step(0.99, ga)); gNs = normalize(mix(nonPerturbedNormal, normal, 0.1));
#ifdef CAR_PAINT
    if (pWheel(uPWheel[0]) || pWheel(uPWheel[1]) || pWheel(uPWheel[2]) || pWheel(uPWheel[3])) gwh = 1.0;
#endif
#ifdef CAR_CUT
    if (uKeep > 9.5) gwh = 1.0;
#endif
#ifdef CAR_SPIN
    if (vWheelK > 0.5) gwh = 1.0;
#endif
    if (gwh > 0.5) { gGlass = 0.0; gGloss = mix(0.05, 1.0, smoothstep(0.03, 0.12, gmx)); gMetal = 0.7 * smoothstep(0.06, 0.25, gmx); }
    if (uSig.w > 0.0 && gGlass > 0.5) { // разбитое стекло (этап 3): тёмный проём, по нему — белёсые осколки и трещины; uSig.w — насколько разбито
      vec3 gq = floor(vLoc * 19.0 + 0.37); float gh = fract(sin(dot(gq, vec3(12.9898, 78.233, 37.719))) * 43758.5453), gh2 = fract(gh * 57.31);
      float gone = step(gh2, uSig.w * 0.95), shard = step(0.9, gh) * (1.0 - gone * 0.5);
      diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.03, 0.028, 0.045), vec3(0.66, 0.78, 0.84), shard), max(gone, shard * uSig.w));
      gGlass *= 1.0 - gone; gGloss *= 1.0 - 0.7 * gone;
    }
    gGloss *= 1.0 - 0.9 * gDirt;
#ifdef CAR_DENT
    gGloss *= 1.0 - 0.6 * vDent;
#endif
  }
#endif`)
      // блик солнца на лаке и стекле: к обычному свету Ламберта прибавляется зеркальная часть — узкий яркий блик и широкий мягкий.
      // Считается только для солнца (второй, боковой свет бликов не даёт); тень от домов гасит блик вместе со светом
      .replace('#include <lights_lambert_pars_fragment>', `#include <lights_lambert_pars_fragment>
#ifndef CAR_MATTE
void RE_Direct_Car( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in LambertMaterial material, inout ReflectedLight reflectedLight ) {
  RE_Direct_Lambert( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
  if (uEnvK.x > 0.0 && dot(directLight.direction, normalize((viewMatrix * vec4(uSunW, 0.0)).xyz)) > 0.99) {
    float nl = saturate(dot(gNs, directLight.direction)), nh = saturate(dot(gNs, normalize(directLight.direction + geometryViewDir)));
    float sp = pow(nh, mix(110.0, 420.0, gGlass)) * mix(1.5, 2.4, gGlass) + pow(nh, 22.0) * 0.16;
    if (isOrthographic) sp *= 0.3; // в классическом виде блик ложится на всю плоскость сразу — делаем его мягче
    gSpec += directLight.color * (RECIPROCAL_PI * sp * smoothstep(0.0, 0.15, nl) * gGloss * uEnvK.x);
  }
}
#undef RE_Direct
#define RE_Direct RE_Direct_Car
#endif`)
      // отражение панорамы: по отражённому лучу, сильнее под скользящим углом (как у настоящего лака); на матовых местах — размытое
      .replace('#include <envmap_fragment>', `#include <envmap_fragment>
#ifndef CAR_MATTE
  if (uEnvK.x > 0.0) {
    float gnv = saturate(dot(gNs, geometryViewDir)), gw = 0.5 * uWet;
    vec3 grW = inverseTransformDirection(reflect(-geometryViewDir, gNs), viewMatrix);
    // кузов из Tripo неровный: резкое отражение на нём дробится в полосы, поэтому у лака оно сильно размыто (мягкие пятна света:
    // небо сверху, тёплые дома сбоку, неон ночью), а у стекла и дисков — чёткое
    float gdark = 1.0 - smoothstep(0.02, 0.25, max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b)));
    float glod = mix(mix(3.7, 2.8, gw), 0.9, gGlass); glod = mix(glod, 2.3, gMetal) + (1.0 - gGloss) * 2.0;
    vec3 genv = textureLod(uEnv, grW, clamp(glod - uEnvK.y, 0.0, 6.0)).rgb, gavg = textureLod(uEnv, grW, 5.6 - uEnvK.y).rgb;
    if (uEnvK.z > 0.5) { float gk = mix(0.16, 1.0, smoothstep(-0.10, 0.08, grW.y)); genv *= gk; gavg *= mix(0.16, 1.0, smoothstep(-0.5, 0.5, grW.y)); } // в панораме одно небо: вместо земли — тёмное
    // Стекло тёмное: отражение его заменяет — тем сильнее, чем острее угол взгляда.
    // Лак: средний тон краски уже задан светом, поэтому от отражения берётся его рисунок (разница с размытым фоном: небо светлее,
    // дома и пальмы темнее) — краска не белеет и не тускнеет, а на ней читаются отражения; у края кузова, под скользящим углом,
    // отражение настоящее. На тёмной краске оно сильнее.
    float gedge = pow(1.0 - gnv, 5.0) * 0.9, gfg = (0.15 + 0.05 * gw + 0.85 * gedge) * gGlass;
    float gpk = (1.0 - gGlass) * gGloss * uEnvK.x;
    outgoingLight = outgoingLight * (1.0 - 0.55 * gfg * uEnvK.x - 0.5 * gedge * gpk) + genv * (gfg * gGloss * uEnvK.x + (gedge + 0.05 * gdark + 0.03 * gw) * gpk);
    outgoingLight = max(outgoingLight + clamp(genv - gavg, vec3(-0.22), vec3(0.5)) * (0.5 * (1.0 + gw) * gpk * (1.0 - gMetal)), vec3(0.0));
    outgoingLight = mix(outgoingLight, genv * min(diffuseColor.rgb * 1.5 + 0.06, vec3(1.0)), gMetal * gGloss * uEnvK.x * 0.8);
    outgoingLight += gSpec;
  }
#endif`);
    lightPatch(sh);
  };
  m.customProgramCacheKey = () => 'carTex22' + (opts.side || 0) + (cut ? 'cut' : '') + (dent ? 'dent' : '') + (paint ? 'paint' : '') + (spin ? 'spin' : '') + (matte ? 'matte' : '');
  return m;
}
// материал здания или предмета из Tripo: цвет из текстуры; в альфа-канале — маска огней (неон, лампочки, окна): вечером светятся.
// warm — у модели по маске стекло (бирюзовое, серое): днём оно своего цвета и не светится, вечером горит тёплым светом, как окна домов из кода
export function propMat(map, opts = {}, warm = 0, noCut = false, night = null) { // night — своё «насколько темно» (в магазине огни горят и днём, этап 29)
  // noCut — предмет в зале (этап 7): срез дома его не трогает
  const m = new THREE.MeshLambertMaterial({ map, ...opts });
  m.shadowSide = THREE.DoubleSide;
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uNight = night || U.uNight; sh.uniforms.uHdr = U.uHdr; sh.uniforms.uWarm = { value: warm };
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uNight; uniform float uHdr; uniform float uWarm;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  { float gk = clamp((1.0 - diffuseColor.a) * 2.0, 0.0, 1.0); totalEmissiveRadiance += mix(diffuseColor.rgb, vec3(1.0, 0.8, 0.52), uWarm) * gk * (0.25 * (1.0 - uWarm) + 1.15 * uNight) * (1.0 + (uHdr - 1.0) * uNight); }');
    lightPatch(sh); seePatch(sh, noCut); litPatch(sh, { rough: 0.72, spec: 1, sky: 0.9, detail: 'plaster', k: 0.8, mask: 'step(0.97, diffuseColor.a)' });
  };
  m.customProgramCacheKey = () => 'prop22' + (noCut ? 'n' : '');
  return m;
}
const SIG0 = { uSig: { value: new THREE.Vector4(0, 0, 0, 0) }, uLamp: { value: new THREE.Vector3(-9, 9, 1.2) }, uBump: { value: new THREE.Vector4(-9, 9, 0, 0) } };
// Места в салоне модели: подушки сидений измерены по самой модели (tools/cars.py, seats3d). → [{x, z, cy, k}] — 0 водитель (левый руль),
// 1 рядом с ним, 2 и 3 — сзади справа и слева, 4 и 5 — третий ряд; cy — высота подушки, k — во сколько раз уменьшить человека,
// чтобы голова была под потолком (у людей пропорции игрушечные, у машин — настоящие)
export function carSeats(meta) {
  const rows = meta.seats3d, g = meta.glass; if (!rows || !rows.length || !g) return null;
  const sx = 0.37 * meta.W / 1.78, out = [], n = ['van', 'suv', 'mpv'].includes(meta.kind) && meta.group === 'taxi' ? Math.min(3, rows.length) : Math.min(2, rows.length);
  const top = g.y[1] + (meta.kind === 'conv' ? 0.22 : 0); // у кабриолета крыши нет: голова — выше рамки стекла
  for (let r = 0; r < n; r++) { const [z, cy] = rows[r], k = Math.min(0.8, Math.max(0.55, (top - cy - 0.1) / 1.03)); out.push({ x: sx, z, cy, k }, { x: -sx, z, cy, k }); }
  if (out.length > 3) { const t = out[2]; out[2] = out[3]; out[3] = t; } // сзади сначала правое место — оно ближе к тротуару
  return out;
}
// Стёкла машины. У моделей Tripo окна — пустые проёмы, а салон настоящий; стеклом служит оболочка кабины (tools/cars.py), утопленная
// внутрь: за стойками и крышей её не видно, в проёмах она темнит салон и отражает небо. cut — те же данные о дверях, что у кузова:
// пока дверь открыта, стекла в её проёме нет.
// Тонировка стёкол по моделям (0 — обычное стекло, 1 — глухая тонировка): у новых моделей салон сквозь стекло выглядел неряшливо
// (этап 12.5: у новых моделей стёкла глухие, оболочки нет — тонировать нечего; таблица ждёт моделей с пустыми проёмами окон)
// тёмные стёкла: у моделей этапа 4 Tripo нарисовал за стёклами пёстрый салон — стекло почти непрозрачное (0…1)
export const GLASS_TINT = { 'pr-police': 0.9, 'pr-sport': 0.9, 'pr-rush': 0.75 };
export function glassMat(cut = null, tint = 0) {
  const m = new THREE.MeshLambertMaterial({ color: tint > 0 ? 0x05141a : 0x0a2a30, transparent: true, depthWrite: false });
  m.defines = {}; if (cut) m.defines.CAR_CUT = '';
  const uTint = m.userData.tint = { value: tint };
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uNight = U.uNight; sh.uniforms.uTint = uTint; if (cut) Object.assign(sh.uniforms, cut);
    // оболочка идёт по прямой от пояса к крыше, а стойки чуть утоплены — стекло отодвигается от камеры на 7 см вдоль взгляда
    // (у прямоугольной камеры место на экране от этого не меняется): стойки и рамки дверей остаются поверх стекла
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vLoc;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vLoc = position;')
      .replace('#include <project_vertex>', '#include <project_vertex>\n mvPosition.z -= 0.07; gl_Position = projectionMatrix * mvPosition;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
uniform float uNight; uniform float uTint; varying vec3 vLoc;
#ifdef CAR_CUT
uniform vec3 uBoxMin[3]; uniform vec3 uBoxMax[3]; uniform vec3 uBoxOn;
#endif`)
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
#ifdef CAR_CUT
  if ((uBoxOn.x > 0.5 && all(greaterThanEqual(vLoc, uBoxMin[0] - 0.05)) && all(lessThanEqual(vLoc, uBoxMax[0] + 0.05))) || (uBoxOn.y > 0.5 && all(greaterThanEqual(vLoc, uBoxMin[1] - 0.05)) && all(lessThanEqual(vLoc, uBoxMax[1] + 0.05)))) discard;
#endif`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
  { // под скользящим углом в стекле отражается небо; вечером стекло темнее
    float fr = pow(1.0 - abs(normal.z), 1.5), sk = 1.0 - 0.82 * uNight;
    totalEmissiveRadiance += vec3(0.46, 0.66, 0.72) * (0.1 + fr * 0.6) * sk;
    diffuseColor.a = clamp(mix(0.4 + 0.45 * fr + 0.12 * uNight, 0.95, uTint), 0.0, 0.96); totalEmissiveRadiance *= 1.0 - 0.35 * uTint; }`);
  };
  m.customProgramCacheKey = () => 'carGlass' + (cut ? 'cut' : '');
  return m;
}
// огни одной машины: свои значения у каждой
export function sigUniforms(meta) { return { uSig: { value: new THREE.Vector4(0, 0, 0, 0) }, uLamp: { value: new THREE.Vector3(meta.L0 + 0.75, meta.L1 - 0.75, meta.lampY || 1.18) }, uBump: { value: new THREE.Vector4(meta.L0, meta.L1, 0, 0) } }; } // lampY — у машин с высокими фонарями (tools/cars.py)
// вспышки огней над фонарями: стоп-сигналы (красные, сзади) и поворотники (янтарные, по углам) — чтобы читались сверху и днём
const GLOW_VS = `attribute float aK; uniform vec4 uSig; uniform float uTime; uniform float uHdr; uniform float uNight; uniform float uBill; uniform float uS; varying vec3 vCol; varying vec2 vUv;
void main(){ float rear = step(aK, 1.5), left = 1.0 - mod(aK, 2.0), blink = (left > 0.5 ? uSig.y : uSig.z) * step(0.5, fract(uTime * 1.45));
  vCol = (vec3(1.0, 0.1, 0.07) * rear * uSig.x * 0.85 + vec3(1.0, 0.5, 0.06) * blink) * (0.75 + 0.25 * uNight) * (1.0 + (uHdr - 1.0) * 0.45);
  vUv = uv; vec4 wp = modelMatrix * vec4(position, 1.0);
  if (uBill > 0.5) { // не классический вид: пятно у фонаря встаёт лицом к камере (сбоку и сзади плоское пятно не видно)
    vec2 o = (uv - 0.5) * 2.0 * uS; vec3 c = (modelMatrix * vec4(position - vec3(o.x, 0.0, o.y), 1.0)).xyz;
    wp = vec4(c + vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]) * o.x + vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]) * o.y, 1.0); }
  gl_Position = projectionMatrix * viewMatrix * wp; }`;
const GLOW_FS = `varying vec3 vCol; varying vec2 vUv; void main(){ float a = smoothstep(0.5, 0.0, length(vUv - 0.5)); a *= a; if (max(vCol.r, vCol.g) * a < 0.004) discard; gl_FragColor = vec4(vCol * a, 1.0);
#include <colorspace_fragment>
}`;
export function lampGlow(L0, L1, W, sig, size = 0.95, lampH = null) { // lampH — высота огней модели [сзади, спереди] (tools/cars.py)
  const g = new THREE.BufferGeometry(), P = [], UV = [], K = [], I = [], hx = W / 2 - 0.2, s = size / 2, yr = lampH ? lampH[0] : 0.74, yf = lampH ? lampH[1] : 0.7;
  [[hx, yr, L0 + 0.02], [-hx, yr, L0 + 0.02], [hx, yf, L1 - 0.04], [-hx, yf, L1 - 0.04]].forEach(([x, y, z], k) => {
    const o = k * 4; P.push(x - s, y, z - s, x + s, y, z - s, x + s, y, z + s, x - s, y, z + s); UV.push(0, 0, 1, 0, 1, 1, 0, 1); K.push(k, k, k, k); I.push(o, o + 2, o + 1, o, o + 3, o + 2);
  });
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2)); g.setAttribute('aK', new THREE.Float32BufferAttribute(K, 1)); g.setIndex(I);
  const m = new THREE.ShaderMaterial({ vertexShader: GLOW_VS, fragmentShader: GLOW_FS, uniforms: { uSig: sig.uSig, uTime: U.uTime, uHdr: U.uHdr, uNight: U.uNight, uBill: U.uBill, uS: { value: s } }, transparent: true, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
  addKeepA(m);
  const mesh = new THREE.Mesh(g, m); mesh.renderOrder = 9; mesh.userData.own = true;
  return mesh;
}
export function dentUniforms() { const V = (n, f) => Array.from({ length: n }, f); return { uDentP: { value: V(4, () => new THREE.Vector4()) }, uDentD: { value: V(4, () => new THREE.Vector3()) } }; }
// Заводская краска такси в текстуре модели [тон 0…360, насыщенность, яркость] — по ней шейдер узнаёт кузов
// Четвёртое число — 1, если табличка такси на крыше того же цвета, что кузов: тогда всё, что выше стёкол, не красим
// заводская краска модели — в манифесте (meta.paint из tools/cars.py): оттенок (градусы), насыщенность, яркость; у чёрных машин насыщенность 0 —
// краской считается тёмное и бесцветное (см. CAR_PAINT). Табличка такси, лампы и стёкла помечены в альфа-канале текстуры — их краска не трогает;
// meta.paintKeep — ящик [полуширина, z от, z до, выше какой высоты], который тоже не красится (у прежних моделей — табличка)
const hsvOf = (color) => { const r = (color >> 16 & 255) / 255, g = (color >> 8 & 255) / 255, b = (color & 255) / 255, mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn; let h = 0; if (d > 1e-6) { h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h *= 60; if (h < 0) h += 360; } return [h, mx > 0 ? d / mx : 0, mx]; };
// Изнанка пустого кузова. У моделей этапа 12.5 салона нет (стёкла глухие): в проёме открытой двери или багажника был бы виден асфальт.
// Те же грани рисуются обратной стороной тёмным цветом — получается тёмное нутро машины и внутренняя сторона двери.
let DARK_TEX = null;
export function innerMat(cut = null, keep = -1, dent = null) {
  if (!DARK_TEX) { DARK_TEX = new THREE.DataTexture(new Uint8Array([34, 27, 36, 255]), 1, 1); DARK_TEX.colorSpace = THREE.SRGBColorSpace; DARK_TEX.needsUpdate = true; }
  return carMat(DARK_TEX, { side: THREE.BackSide, matte: true }, cut, keep, null, dent, null);
}
// перекраска кузова и дисков для carMat: me — описание модели (колёса, высота стёкол); красить — setPaint
export function paintUniforms(me) {
  const w = me.wheels || [], from = me.paint || [0, 1, 1], kb = me.paintKeep || [0, 0, 0, 99];
  return { uPaintFrom: { value: new THREE.Vector3(from[0] / 360, from[1], from[2]) }, uPaintTo: { value: new THREE.Vector3(0, 0, 1) },
    uPaintK: { value: new THREE.Vector2(0, from[3] || 0.2) }, uPaintKeep: { value: new THREE.Vector4(kb[0], kb[1], kb[2], kb[3]) }, // uPaintK.y — у чёрной краски: до какой насыщенности тёмное считается краской
    uRim: { value: new THREE.Vector4(1, 1, 1, 0) }, uDirt: { value: new THREE.Vector4(0, 0.18, 1.05, 0) }, uPWheel: { value: [0, 1, 2, 3].map(i => (w[i] ? new THREE.Vector4(w[i][0], w[i][1], w[i][2], (w[i][3] || me.wr || 0.36) + 0.01) : new THREE.Vector4(0, -99, 0, 0))) } };
}
// body, rim — цвета 0xRRGGBB или null (заводской вид)
export function setPaint(u, body, rim) {
  if (!u) return;
  if (body == null) u.uPaintK.value.x = 0; else { const h = hsvOf(body); u.uPaintTo.value.set(h[0] / 360, h[1], h[2]); u.uPaintK.value.x = 1; }
  if (rim == null) u.uRim.value.w = 0; else u.uRim.value.set(Math.pow((rim >> 16 & 255) / 255, 1), Math.pow((rim >> 8 & 255) / 255, 1), (rim & 255) / 255, 1);
}
// данные о частях машины для carMat: ящики дверей и багажника, цилиндры колёс
export function cutUniforms() {
  const V = (n, f) => Array.from({ length: n }, f);
  return { uBoxMin: { value: V(3, () => new THREE.Vector3()) }, uBoxMax: { value: V(3, () => new THREE.Vector3()) }, uBoxOn: { value: new THREE.Vector3() }, uWheel: { value: V(4, () => new THREE.Vector4(0, -9, 0, 0)) }, uWheelW: { value: new THREE.Vector4(0.14, 0.14, 0.14, 0.14) } };
}
function setupTex(t) { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; return t; }
const loadTex = (url) => new Promise((res, rej) => new THREE.TextureLoader().load(url, t => res(setupTex(t)), undefined, () => rej(new Error('текстура ' + url.slice(0, 80)))));

// колёса-детали: в сетке их треугольники лежат после кузова (tools/cars.py). У вершин колеса — его номер с единицы (aWheel),
// чтобы поток крутил колёса в шейдере; bodyTris — сколько треугольников у кузова, wheelGeo(k) — сетка одного колеса
function wheelAttr(m) {
  const T = m.meta.wheelTris, g = m.geo, ix = g.index.array, a = new Float32Array(g.attributes.position.count);
  let body = ix.length / 3;
  T.forEach((r, k) => { if (!r) return; body = Math.min(body, r[0]); for (let t = r[0] * 3, e = (r[0] + r[1]) * 3; t < e; t++) a[ix[t]] = k + 1; });
  g.setAttribute('aWheel', new THREE.BufferAttribute(a, 1));
  m.bodyTris = body;
}
// часть сетки модели: треугольники с t0 по t0 + n (вершины общие с целой сеткой)
export function rangeGeo(geo, t0, n) {
  const ix = geo.index.array, g = new THREE.BufferGeometry();
  for (const k of ['position', 'normal', 'uv']) g.setAttribute(k, geo.attributes[k]);
  g.setIndex(new THREE.BufferAttribute(ix.slice(t0 * 3, (t0 + n) * 3), 1)); g.boundingSphere = geo.boundingSphere; g.boundingBox = geo.boundingBox;
  return g;
}
// Наборы (packs.js): файл качается один раз на все свои модели; не пришёл или пришёл битым — ещё четыре попытки, с паузами. Взятое из набора
// удаляется, пустой набор забывается — строки с base64 не лежат в памяти; не вышло совсем — следующий запрос начнёт заново
export const PACK_RETRY = [1000, 3000, 8000, 20000];
const files = new Map();
async function packJson(url) {
  for (let n = 0; ; n++) {
    try { const r = await fetch(url, n ? { cache: 'reload' } : {}); if (!r.ok) throw new Error('ответ ' + r.status); return await r.json(); }
    catch (e) { if (n >= PACK_RETRY.length) throw e; console.info('Набор ' + url + ' не пришёл (' + (e && e.message) + ') — ещё раз через ' + PACK_RETRY[n] / 1000 + ' с'); await new Promise(r => setTimeout(r, PACK_RETRY[n])); }
  }
}
async function fromPack(p, kind, id) {
  const url = BASE + packUrl(p, kind); if (!files.has(url)) { const q = packJson(url); q.catch(() => files.delete(url)); files.set(url, q); }
  const J = await files.get(url), v = J[id]; if (v === undefined) throw new Error('в наборе ' + url + ' нет ' + id);
  delete J[id]; if (!Object.keys(J).length) files.delete(url); return v;
}
const meshFile = (id) => fetch(BASE + id + '.mesh.json').then(r => { if (!r.ok) throw new Error('сетка ' + r.status); return r.json(); });
// загрузка модели: { id, meta, geo, tex, mat } или null, если не вышло
export function loadModel(id) {
  if (!MODELS[id]) return Promise.resolve(null);
  if (!cache.has(id)) cache.set(id, (async () => {
    try {
      const prop = MODELS[id].kind === 'prop', pack = packOf(id), little = ((prop && MODELS[id].webpS) || MODELS[id].sm) && TEXQ.small;
      let glass = null, lod = null;
      const [buf, tex] = await Promise.all([(pack ? fromPack(pack, 'mesh', id) : meshFile(id)).then(j => { glass = j.glass || null; lod = j.lod ? { b64: j.lod, err: j.lodErr } : null; return unpack(j); }), pack ? fromPack(pack, little ? 'small' : 'tex', id).then(b => loadTex('data:image/webp;base64,' + b)) : loadTex(BASE + id + (little ? '.s.webp' : '.webp'))]);
      // карта нормалей машины (этап 12.5): мелкий рельеф Tripo — швы, решётки, фары; не пришла — машина без неё
      if (MODELS[id].nrm) { const nt = await loadTex(BASE + id + (TEXQ.small ? '.ns' : '.n') + '.webp').catch(() => null); if (nt) { nt.colorSpace = THREE.NoColorSpace; tex.userData.nrm = nt; } }
      const m = { id, meta: MODELS[id], geo: parseMesh(buf), tex };
      if (m.meta.wheelTris) wheelAttr(m);
      lodSetup(m, lod); // после колёс: облегчённой сетке нужны все атрибуты
      if (glass) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(glass.p, 3)); g.setIndex(glass.i); g.computeVertexNormals(); m.glassGeo = g; }
      m.mat = prop ? propMat(tex, {}, MODELS[id].warm || 0) : carMat(tex);
      done.set(id, m);
      return m;
    } catch (e) { console.warn('Модель ' + id + ' не загрузилась — ' + (MODELS[id].kind === 'prop' ? 'на её месте остаётся простое здание.' : 'рисуем машину из кода.'), e && e.message); return null; }
  })());
  return cache.get(id);
}
export const loadModels = (ids) => Promise.all(ids.map(loadModel));
// уже загруженная модель (или null)
export const model = (id) => done.get(id) || null;
export const taxiModel = (carId) => (TAXI_MODEL[carId] ? model(TAXI_MODEL[carId]) : null);

// ---------- перекраска кузова для потока ----------
const rgb2hsv = (r, g, b) => { const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn; let h = 0; if (d > 1e-6) { h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h *= 60; if (h < 0) h += 360; } return [h, mx > 0 ? d / mx : 0, mx]; };
const hsv2rgb = (h, s, v) => { const c = v * s, x = c * (1 - Math.abs((h / 60) % 2 - 1)), m = v - c; const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x]; return [r + m, g + m, b + m]; };
// paint — цвет краски в текстуре модели [h, s, v]; color — новый цвет (0xRRGGBB), null — оставить заводской. Блики и тени краски сохраняются.
export function repaint(tex, paint, color) {
  if (color == null || !paint) return tex; // заводской цвет
  const img = tex.image, w = img.width, h = img.height;
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const g = cv.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0);
  const id = g.getImageData(0, 0, w, h), d = id.data;
  const [ph, ps, pv] = paint, T = rgb2hsv((color >> 16 & 255) / 255, (color >> 8 & 255) / 255, (color & 255) / 255);
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 253) continue; // огни и стёкла (альфа меньше 255) остаются своего цвета
    const [hh, s, v] = rgb2hsv(d[i] / 255, d[i + 1] / 255, d[i + 2] / 255);
    let dh = Math.abs(hh - ph); if (dh > 180) dh = 360 - dh;
    const k = Math.min(1, Math.max(0, (42 - dh) / 14)) * Math.min(1, Math.max(0, (s - 0.1) / 0.14));
    if (k <= 0) continue;
    const ns = Math.min(1, s / ps * T[1]), nv = Math.min(1, v / pv * T[2]);
    const [r, gg, b] = hsv2rgb(T[0], ns, nv);
    d[i] += (r * 255 - d[i]) * k; d[i + 1] += (gg * 255 - d[i + 1]) * k; d[i + 2] += (b * 255 - d[i + 2]) * k;
  }
  g.putImageData(id, 0, 0);
  const t = setupTex(new THREE.CanvasTexture(cv)); t.userData.nrm = tex.userData.nrm; // карта нормалей — та же
  return t;
}
