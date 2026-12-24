// Люди-модели из Tripo: у каждого вида человека одна сетка со скелетом, все люди этого вида рисуются одним вызовом.
//
// Позы считает процессор (два-три десятка людей в кадре — это тысячи простых умножений), а в видеокарту уходит маленькая
// таблица: строка на человека, в ней поворот и сдвиг каждой кости и четыре цвета — верх одежды, низ, кожа, волосы.
// Движения — клипы «куклы» из models/mocap.json (tools/mocap.mjs): повороты двадцати суставов, одинаковых для всех людей.
// Поворот кости = поворот сустава × её исходная ориентация в стойке куклы (её готовит tools/folk.py).
import * as THREE from 'three';
import { MODELS, parseMesh, lodSetup } from './models.js';
import { lightPatch, tpPatch } from './gfx.js';
import { litPatch } from './lit.js';
import { FACE } from './face.js';

export const KEYS = ['hips', 'spine', 'spine1', 'spine2', 'neck', 'head', 'shL', 'aL', 'eL', 'hL', 'shR', 'aR', 'eR', 'hR', 'lL', 'kL', 'fL', 'lR', 'kR', 'fR'];
const NK = KEYS.length, TW = 64, COL0 = 48; // ширина таблицы костей; с какой точки строки лежат цвета
export const FOLK_IDS = Object.values(MODELS).filter(m => m.kind === 'folk').map(m => m.id);

// свои люди — всегда с полной текстурой, их немного: вид → сколько их бывает сразу. Уменьшенных копий текстур у них в сборке нет (tools/build.mjs читает эту строку)
export const FOLK_HI = { 'pd-rico2': 4, 'pd-mech': 4, 'pd-cashier': 4, 'pd-thug1': 8, 'pd-thug2': 8, 'pd-guard': 8, 'pd-teller': 4, 'pd-miguel': 3, 'pd-rosa': 2, 'pd-lola': 2, 'pd-burke': 2, 'pd-victor': 2 };
export const HERO_ID = 'pd-rico2'; // этап 24: Рико по тому же образу, подробнее втрое
export const CURL = { relax: 0.3, run: 0.62, fist: 1, grip: 0.86, fore: 0.72, wheel: 0.8, open: 0.08 }; // насколько согнуты пальцы (1 — кулак)

const HAND_BACK = { 'pd-miguel': 1, 'pd-burke': 1 };

// ---------- клипы ----------
export const clips = { ready: false, failed: false, list: {} };
let clipLoad = null;
const b64 = (s) => { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return new Int16Array(u.buffer); };
export function loadClips(url = 'models/mocap.json') {
  if (!clipLoad) clipLoad = fetch(url).then(r => { if (!r.ok) throw new Error('клипы ' + r.status); return r.json(); }).then(j => {
    if (j.keys.join() !== KEYS.join()) throw new Error('клипы в другом виде');
    for (const [name, c] of Object.entries(j.clips)) { const fps = c.fps || j.fps; clips.list[name] = { name, n: c.n, loop: !!c.loop, fps, dur: (c.n - 1) / fps, stride: c.stride || 0, q: b64(c.q), hip: b64(c.hip) }; }
    clips.ready = true; return true;
  }).catch(e => { clips.failed = true; console.warn('Движения людей не загрузились — люди остаются фигурками из частей.', e && e.message); return false; });
  return clipLoad;
}
// поза клипа в момент t: q — повороты суставов (NK×4), hip — сдвиг таза в долях его высоты
export function sampleClip(c, t, q, hip) {
  const last = c.n - 1; let f = t * c.fps;
  if (c.loop) f = ((f % last) + last) % last; else f = f < 0 ? 0 : f > last - 1e-4 ? last - 1e-4 : f;
  const i = f | 0, k = f - i, Q = c.q, o0 = i * NK * 4, o1 = o0 + NK * 4;
  for (let j = 0; j < NK * 4; j += 4) {
    const ax = Q[o0 + j], ay = Q[o0 + j + 1], az = Q[o0 + j + 2], aw = Q[o0 + j + 3]; let bx = Q[o1 + j], by = Q[o1 + j + 1], bz = Q[o1 + j + 2], bw = Q[o1 + j + 3];
    if (ax * bx + ay * by + az * bz + aw * bw < 0) { bx = -bx; by = -by; bz = -bz; bw = -bw; }
    const x = ax + (bx - ax) * k, y = ay + (by - ay) * k, z = az + (bz - az) * k, w = aw + (bw - aw) * k, n = 1 / Math.sqrt(x * x + y * y + z * z + w * w);
    q[j] = x * n; q[j + 1] = y * n; q[j + 2] = z * n; q[j + 3] = w * n;
  }
  const H = c.hip, h0 = i * 3;
  for (let a = 0; a < 3; a++) hip[a] = (H[h0 + a] + (H[h0 + 3 + a] - H[h0 + a]) * k) * 1e-4;
}
// смешать две позы: q ← q·(1−w) + q2·w; only — номера суставов, которые берутся из второй позы (остальные не трогаются)
export function blendPose(q, hip, q2, hip2, w, only = null) {
  const mix = (j) => {
    let bx = q2[j], by = q2[j + 1], bz = q2[j + 2], bw = q2[j + 3];
    if (q[j] * bx + q[j + 1] * by + q[j + 2] * bz + q[j + 3] * bw < 0) { bx = -bx; by = -by; bz = -bz; bw = -bw; }
    const x = q[j] + (bx - q[j]) * w, y = q[j + 1] + (by - q[j + 1]) * w, z = q[j + 2] + (bz - q[j + 2]) * w, ww = q[j + 3] + (bw - q[j + 3]) * w, n = 1 / Math.sqrt(x * x + y * y + z * z + ww * ww);
    q[j] = x * n; q[j + 1] = y * n; q[j + 2] = z * n; q[j + 3] = ww * n;
  };
  if (only) { for (const k of only) mix(k * 4); return; }
  for (let j = 0; j < NK * 4; j += 4) mix(j);
  for (let a = 0; a < 3; a++) hip[a] += (hip2[a] - hip[a]) * w;
}

// ---------- кватернионы на массивах ----------
function qmul(o, oi, a, ai, b, bi) {
  const ax = a[ai], ay = a[ai + 1], az = a[ai + 2], aw = a[ai + 3], bx = b[bi], by = b[bi + 1], bz = b[bi + 2], bw = b[bi + 3];
  o[oi] = aw * bx + ax * bw + ay * bz - az * by; o[oi + 1] = aw * by - ax * bz + ay * bw + az * bx; o[oi + 2] = aw * bz + ax * by - ay * bx + az * bw; o[oi + 3] = aw * bw - ax * bx - ay * by - az * bz;
}
function qrot(o, oi, q, qi, vx, vy, vz) {
  const x = q[qi], y = q[qi + 1], z = q[qi + 2], w = q[qi + 3];
  const tx = 2 * (y * vz - z * vy), ty = 2 * (z * vx - x * vz), tz = 2 * (x * vy - y * vx);
  o[oi] = vx + w * tx + (y * tz - z * ty); o[oi + 1] = vy + w * ty + (z * tx - x * tz); o[oi + 2] = vz + w * tz + (x * ty - y * tx);
}

// ---------- шейдер ----------
const VS_PARS = `
attribute vec4 aBone; attribute vec4 aWeight;
uniform highp sampler2D uBones;
varying vec3 vT0; varying vec3 vT1; varying vec3 vT2; varying vec3 vT3;
vec3 fqrot(vec4 q, vec3 v) { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
attribute vec4 aHand; uniform vec3 uHv[10]; uniform vec4 uMouth; uniform vec2 uFz; varying vec3 vBP; varying vec2 vEx;
// Пальцы и подбородок (этап 24): пальцы сгибаются в кулак одной дугой — от костяшек к кончикам, большой палец ложится поверх;
// ex: x — левая кисть, y — правая (0 — ладонь раскрыта, 1 — кулак), z — веки, w — рот
void fDeform(inout vec3 P, inout vec3 Nn, vec4 ex) {
  if (aHand.w != 0.0) {
    int o = aHand.w > 0.0 ? 0 : 5; float C = aHand.w > 0.0 ? ex.x : ex.y; vec3 F = uHv[o], N = uHv[o + 1], Z = uHv[o + 2]; float Lf = uHv[o + 4].x;
    if (aHand.x > 0.0 && C > 0.004) {
      float kp = 3.6 * C / Lf, th = kp * min(aHand.x, Lf * 1.04), n = min(aHand.y, 0.86 / kp), s = sin(th), c = cos(th);
      P += F * (s / kp) + N * ((1.0 - c) / kp) - F * aHand.x + (N * c - F * s) * n - N * aHand.y;
      float a = dot(Nn, F), b = dot(Nn, N); Nn += F * (a * (c - 1.0) - b * s) + N * (a * s + b * (c - 1.0));
    }
    if (aHand.z > 0.0) {
      vec3 T = uHv[o + 3], G = normalize(N * 0.8 + F * 0.42), d = P - T; float th = 1.05 * C * aHand.z, s = sin(th), c = cos(th);
      float a = dot(d, Z), b = dot(d, G); P += Z * (a * (c - 1.0) - b * s) + G * (a * s + b * (c - 1.0));
      a = dot(Nn, Z); b = dot(Nn, G); Nn += Z * (a * (c - 1.0) - b * s) + G * (a * s + b * (c - 1.0));
    }
  }
  if (ex.w > 0.01 && P.z > uFz.x) { float k = smoothstep(uMouth.y + uMouth.z * 0.25, uMouth.y - uMouth.z * 0.9, P.y) * (1.0 - smoothstep(0.7, 1.5, (uMouth.y - P.y) / uFz.y)) * (1.0 - smoothstep(0.45, 1.0, abs(P.x - uMouth.x) / uFz.y)); P.y -= k * ex.w * uMouth.z * 0.42; }
}`;
const VS_FETCH = `
  int fRow = gl_InstanceID; ivec4 fb = ivec4(aBone) * 2;
  vec4 fq0 = texelFetch(uBones, ivec2(fb.x, fRow), 0), fq1 = texelFetch(uBones, ivec2(fb.y, fRow), 0), fq2 = texelFetch(uBones, ivec2(fb.z, fRow), 0), fq3 = texelFetch(uBones, ivec2(fb.w, fRow), 0);
  vec4 fEx = texelFetch(uBones, ivec2(${COL0 + 4}, fRow), 0); vec3 fP = position, fN = vec3(0.0, 1.0, 0.0);`;
const VS_NORMAL = VS_FETCH + `
  vBP = position; vEx = fEx.zw; fDeform(fP, objectNormal, fEx);
  objectNormal = normalize(fqrot(fq0, objectNormal) * aWeight.x + fqrot(fq1, objectNormal) * aWeight.y + fqrot(fq2, objectNormal) * aWeight.z + fqrot(fq3, objectNormal) * aWeight.w);
  vT0 = texelFetch(uBones, ivec2(${COL0}, fRow), 0).rgb; vT1 = texelFetch(uBones, ivec2(${COL0 + 1}, fRow), 0).rgb; vT2 = texelFetch(uBones, ivec2(${COL0 + 2}, fRow), 0).rgb; vT3 = texelFetch(uBones, ivec2(${COL0 + 3}, fRow), 0).rgb;`;
const VS_POS = `
  transformed = (fqrot(fq0, fP) + texelFetch(uBones, ivec2(fb.x + 1, fRow), 0).xyz) * aWeight.x + (fqrot(fq1, fP) + texelFetch(uBones, ivec2(fb.y + 1, fRow), 0).xyz) * aWeight.y
    + (fqrot(fq2, fP) + texelFetch(uBones, ivec2(fb.z + 1, fRow), 0).xyz) * aWeight.z + (fqrot(fq3, fP) + texelFetch(uBones, ivec2(fb.w + 1, fRow), 0).xyz) * aWeight.w;`;
const FS_TINT = `
  { vec3 fm = texture2D(uMask, vMapUv).rgb; float fh = clamp((1.0 - diffuseColor.a) * 2.0, 0.0, 1.0);
    diffuseColor.rgb *= vec3(1.0) + fm.r * (vT0 - 1.0) + fm.g * (vT1 - 1.0) + fm.b * (vT2 - 1.0) + fh * (vT3 - 1.0); diffuseColor.a = 1.0;
    if (vBP.z > uFz.x && vBP.y > uMouth.y - uFz.y) {
      // веко: опускается сверху; у края — ресницы
      if (vEx.x > 0.02 && uEyeR.x > 0.0) for (int i = 0; i < 2; i++) {
        vec2 e = (vBP.xy - (i == 0 ? uEye.xy : uEye.zw)) / (uEyeR * vec2(1.32, 1.28)); float r = dot(e, e), top = 1.0 - 2.0 * vEx.x; if (r > 1.0 || e.y < top) continue;
        vec3 lid = uLid.rgb * mix(vec3(1.0), vT2, uLid.a) * (0.94 - 0.1 * r); float lash = smoothstep(top + 0.3, top + 0.12, e.y) * step(0.2, vEx.x);
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(lid, vec3(0.05, 0.035, 0.03), lash * 0.85), smoothstep(1.0, 0.86, r)); }
      // рот: овал растёт вниз от линии губ; сверху — зубы, внизу — язык
      if (vEx.y > 0.02) {
        float hw = uMouth.z * (0.86 - 0.16 * vEx.y), hh = uMouth.z * (0.1 + 0.62 * vEx.y); vec2 e = vec2((vBP.x - uMouth.x) / hw, (vBP.y - uMouth.y + hh * 0.62) / hh); float r = dot(e, e);
        if (r < 1.0) { vec3 mc = mix(vec3(0.12, 0.018, 0.022), vec3(0.42, 0.09, 0.09), smoothstep(-0.35, -0.75, e.y)); mc = mix(mc, vec3(0.8, 0.78, 0.74), smoothstep(0.42, 0.56, e.y) * step(0.25, vEx.y));
          diffuseColor.rgb = mix(diffuseColor.rgb, mc, smoothstep(1.0, 0.82, r)); }
      }
    } }`;
// места глаз и рта, оси кистей — в осях исходной стойки модели (FolkType.setup)
const uniFolk = (sh, U) => { for (const k in U) sh.uniforms[k] = U[k]; };
function folkMat(map, mask, bones, U, hero = false) {
  const m = new THREE.MeshLambertMaterial({ map });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uBones = { value: bones }; sh.uniforms.uMask = { value: mask }; uniFolk(sh, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>' + VS_PARS)
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>' + VS_NORMAL).replace('#include <begin_vertex>', '#include <begin_vertex>' + VS_POS);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uMask; varying vec3 vT0; varying vec3 vT1; varying vec3 vT2; varying vec3 vT3; varying vec3 vBP; varying vec2 vEx; uniform vec4 uMouth, uEye, uLid; uniform vec2 uFz, uEyeR;')
      .replace('#include <map_fragment>', '#include <map_fragment>' + FS_TINT)
      // на сгибах пальцев сглаженная нормаль смотрит от камеры — край вспыхивал белым: доворачиваем её к зрителю (этап 24)
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n { vec3 fvd = normalize(vViewPosition); float fnv = dot(normal, fvd); if (fnv < 0.16) normal = normalize(normal + fvd * (0.16 - fnv)); }');
    lightPatch(sh); litPatch(sh, { rough: 0.58, spec: 0.8, sky: 0.8, rim: 0.55 }); if (!hero) tpPatch(sh); // сам Рико перед камерой не тает
  };
  m.customProgramCacheKey = () => 'folk24' + (hero ? 'h' : '');
  return m;
}
function folkDepth(bones, U) {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uBones = { value: bones }; uniFolk(sh, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>' + VS_PARS).replace('#include <begin_vertex>', '#include <begin_vertex>' + VS_FETCH + ' fDeform(fP, fN, fEx);' + VS_POS);
  };
  m.customProgramCacheKey = () => 'folkDepth24';
  return m;
}
const srgb = (c) => { const v = c / 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };

// ---------- вид человека ----------
export class FolkType {
  constructor(id, j, tex, mask, max = 128) {
    const meta = MODELS[id]; this.id = id; this.meta = meta; this.max = max; this.h = meta.h || 1.75;
    const nb = this.nb = j.bones.length; if (nb * 2 > COL0) throw new Error('слишком много костей');
    this.parent = new Int8Array(nb); this.rp = new Float32Array(nb * 3); this.rq = new Float32Array(nb * 4);
    this.lt = new Float32Array(nb * 3); this.lq = new Float32Array(nb * 4); this.iq = new Float32Array(nb * 4); this.it = new Float32Array(nb * 3);
    this.keyOf = new Int8Array(nb).fill(-1); this.bone = {};
    j.bones.forEach((b, i) => { this.parent[i] = b.parent; this.rp.set(b.p, i * 3); this.rq.set(b.q, i * 4); this.bone[b.name] = i; });
    KEYS.forEach((k, ki) => { this.keyOf[j.keys[k]] = ki; }); this.kb = KEYS.map(k => j.keys[k]); // кость каждого сустава куклы
    this.canon = new Float32Array(NK * 4); KEYS.forEach((k, ki) => this.canon.set(j.canon[k], ki * 4));
    this.hipY = j.hipY; this.hips = j.keys.hips; this.head = j.head; this.back = j.back || -0.06; this.kBoneHead = j.keys.head; this.kBoneHandL = j.keys.hL; this.kBoneHandR = j.keys.hR; this.kBoneForeR = j.keys.eR; this.kBoneSpine = j.keys.spine2;
    const cq = new Float32Array(4), v = new Float32Array(3);
    for (let i = 0; i < nb; i++) {
      const p = this.parent[i];
      cq[0] = -this.rq[i * 4]; cq[1] = -this.rq[i * 4 + 1]; cq[2] = -this.rq[i * 4 + 2]; cq[3] = this.rq[i * 4 + 3];
      this.iq.set(cq, i * 4); qrot(v, 0, cq, 0, -this.rp[i * 3], -this.rp[i * 3 + 1], -this.rp[i * 3 + 2]); this.it.set(v, i * 3);
      if (p >= 0) {
        cq[0] = -this.rq[p * 4]; cq[1] = -this.rq[p * 4 + 1]; cq[2] = -this.rq[p * 4 + 2]; cq[3] = this.rq[p * 4 + 3];
        qrot(v, 0, cq, 0, this.rp[i * 3] - this.rp[p * 3], this.rp[i * 3 + 1] - this.rp[p * 3 + 1], this.rp[i * 3 + 2] - this.rp[p * 3 + 2]); this.lt.set(v, i * 3);
        qmul(this.lq, i * 4, cq, 0, this.rq, i * 4);
      } else { this.lt.set(this.rp.subarray(i * 3, i * 3 + 3), i * 3); this.lq.set(this.rq.subarray(i * 4, i * 4 + 4), i * 4); }
    }
    this.wq = new Float32Array(nb * 4); this.wp = new Float32Array(nb * 3); this.tmp = new Float32Array(4);
    // таблица костей и цветов: строка — человек
    this.data = new Float32Array(TW * max * 4);
    const bt = this.bones = new THREE.DataTexture(this.data, TW, max, THREE.RGBAFormat, THREE.FloatType);
    bt.minFilter = bt.magFilter = THREE.NearestFilter; bt.generateMipmaps = false; bt.needsUpdate = true;
    // сетка
    const s = atob(j.data), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
    const geo = this.geo = parseMesh(u.buffer), nv = geo.attributes.position.count;
    const sk = atob(j.skin), su = new Uint8Array(sk.length); for (let i = 0; i < sk.length; i++) su[i] = sk.charCodeAt(i);
    geo.setAttribute('aBone', new THREE.BufferAttribute(su.subarray(0, nv * 4), 4, false)); geo.setAttribute('aWeight', new THREE.BufferAttribute(su.subarray(nv * 4, nv * 8), 4, true));
    this.palms(geo, su, nv);
    this.uni = this.faceSetup(id); this.fingers(geo, su, nv); this.curl = [CURL.relax, CURL.relax]; this.face = [0, 0]; // пальцы, веки и рот следующего человека (этап 24): put() кладёт их в таблицу
    lodSetup(this, j.lod ? { b64: j.lod, err: j.lodErr } : null); // облегчённая сетка (этап 12.1): кости и веса — те же
    this.mat = folkMat(tex, mask, bt, this.uni, id === HERO_ID);
    const mesh = this.mesh = new THREE.InstancedMesh(geo, this.mat, max);
    mesh.count = 0; mesh.frustumCulled = false; mesh.castShadow = true; mesh.receiveShadow = false; mesh.renderOrder = 2; mesh.customDepthMaterial = folkDepth(bt, this.uni); mesh.name = 'folk:' + id;
    this.count = 0;
    const N = meta.native || {}; this.native = ['top', 'bottom', 'skin', 'hair'].map(k => (N[k] ? parseInt(N[k], 16) : 0xffffff));
  }
  // Кисти (этап 21). У моделей Tripo руки в исходной стойке повёрнуты по-разному, и в стойке куклы (руки вниз) ладони смотрели вперёд,
  // а большие пальцы — в стороны. По точкам кисти находится её плоскость и большой палец, и рука закручивается вокруг своей оси так,
  // чтобы большой палец смотрел вперёд, ладонь — к бедру: плечо — на четверть, предплечье — на три четверти, кисть — полностью.
  palms(geo, su, nv) {
    const pos = geo.attributes.position, { iq, rp, canon } = this, v = new Float32Array(3), t = new Float32Array(4), w = new Float32Array(4); this.palmTw = [0, 0];
    [['aL', 'eL', 'hL', 1], ['aR', 'eR', 'hR', -1]].forEach(([A, E, H, sg], side) => {
      const kh = KEYS.indexOf(H), b = this.kb[kh], X = [], Z = [];
      for (let i = 0; i < nv; i++) {
        let k = 0; for (let q = 0; q < 4; q++) if (su[i * 4 + q] === b) k += su[nv * 4 + i * 4 + q]; if (k < 153) continue;
        qrot(v, 0, iq, b * 4, pos.getX(i) - rp[b * 3], pos.getY(i) - rp[b * 3 + 1], pos.getZ(i) - rp[b * 3 + 2]); qrot(v, 0, canon, kh * 4, v[0], v[1], v[2]); X.push(v[0]); Z.push(v[2]);
      }
      const n = X.length; if (n < 20) return;
      let mx = 0, mz = 0, xx = 0, zz = 0, xz = 0, sk = 0; for (let i = 0; i < n; i++) { mx += X[i] / n; mz += Z[i] / n; }
      for (let i = 0; i < n; i++) { const x = X[i] - mx, z = Z[i] - mz; xx += x * x; zz += z * z; xz += x * z; }
      const th = 0.5 * Math.atan2(2 * xz, xx - zz), ax = Math.cos(th), az = Math.sin(th); // ось наибольшей ширины кисти
      let a = Math.atan2(ax, az), want = sg * 1.4; for (const c of [a + Math.PI, a - Math.PI]) if (Math.abs(c - want) < Math.abs(a - want)) a = c; // большой палец — с наружной стороны
      let tw = -(a - sg * -0.12); // куда довернуть: пальцем вперёд и чуть внутрь
      if (HAND_BACK[this.id]) tw -= Math.sign(tw) * Math.PI; // в исходной стойке ладони назад (этап 24): иначе кисть вывернута наизнанку
      if (Math.abs(tw) > 2.4) tw = Math.sign(tw) * 2.4; this.palmTw[side] = tw;
      for (const [J, share] of [[A, 0.25], [E, 0.75], [H, 1]]) { const o = KEYS.indexOf(J) * 4, h = tw * share / 2; t[1] = Math.sin(h); t[3] = Math.cos(h); qmul(w, 0, t, 0, canon, o); canon.set(w, o); }
    });
  }
  // лицо: место глаз и рта модели (face.js) — в шейдер
  faceSetup(id) {
    const F = FACE[id] || {}, H = this.head || { c: [0, 0.88, 0], r: 0.1, eye: 0.88 }, m = F.mouth || [H.c[0], H.eye - H.r * 0.5, 0.0001], L = new THREE.Color(F.lid || 0), e = F.eye || [0, 0, 0, 0, 0, 0];
    this.talks = !!F.mouth; this.blinks = !!F.eye;
    return { uHv: { value: Array.from({ length: 10 }, () => new THREE.Vector3()) }, uMouth: { value: new THREE.Vector4(m[0], m[1], m[2], 0) }, uFz: { value: new THREE.Vector2(H.c[2] + H.r * 0.05, H.r) },
      uEye: { value: new THREE.Vector4(e[0], e[1], e[2], e[3]) }, uEyeR: { value: new THREE.Vector2(e[4], e[5]) }, uLid: { value: new THREE.Vector4(L.r, L.g, L.b, F.skin ? 1 : 0) } };
  }
  // Пальцы (этап 24): после palms() большой палец смотрит вперёд (+Z куклы), пальцы — вниз, ладонь — к бедру. Для каждой вершины кисти:
  // сколько от костяшек до неё вдоль пальца, насколько она в стороне от середины пальца к ладони, и доля большого пальца
  fingers(geo, su, nv) {
    const pos = geo.attributes.position, { iq, rp, rq, canon } = this, A = new Float32Array(nv * 4), U = this.uni.uHv.value, v = new Float32Array(3), ci = new Float32Array(4), t = new Float32Array(3);
    [['hL', 1], ['hR', -1]].forEach(([H, sg], side) => {
      const kh = KEYS.indexOf(H), b = this.kb[kh], V = [];
      for (let i = 0; i < nv; i++) {
        let k = 0; for (let q = 0; q < 4; q++) if (su[i * 4 + q] === b) k += su[nv * 4 + i * 4 + q]; if (k < 100) continue;
        qrot(v, 0, iq, b * 4, pos.getX(i) - rp[b * 3], pos.getY(i) - rp[b * 3 + 1], pos.getZ(i) - rp[b * 3 + 2]); qrot(v, 0, canon, kh * 4, v[0], v[1], v[2]); V.push([i, -v[1], -sg * v[0], v[2]]); // вниз, к ладони, вперёд
      }
      if (V.length < 20) return; const pc = (L, p) => { const S = [...L].sort((a, b) => a - b); return S[Math.min(S.length - 1, Math.max(0, Math.round((S.length - 1) * p)))]; };
      const L = pc(V.map(q => q[1]), 0.985), K = L * 0.54, F = V.filter(q => q[1] > L * 0.72), z0 = pc(F.map(q => q[3]), 0.03), z1 = pc(F.map(q => q[3]), 0.97), w = Math.max(0.004, z1 - z0), zT = z1 + w * 0.12;
      const isT = (q) => q[3] > zT && q[1] > L * 0.12 && q[1] < L * 0.8, Tb = V.filter(isT);
      // середина толщины пальцев: линия по двум отрезкам — у костяшек и у кончиков
      const mid = (a, c) => { const S = V.filter(q => q[1] > a && q[1] <= c && !isT(q)).map(q => q[2]); return S.length ? (pc(S, 0.06) + pc(S, 0.94)) / 2 : 0; }, m0 = mid(L * 0.45, L * 0.65), m1 = mid(L * 0.78, L * 1.05);
      const base = Tb.length ? [pc(Tb.map(q => q[1]), 0.2), pc(Tb.map(q => q[2]), 0.5), zT - w * 0.1] : [L * 0.3, 0, zT], zE = Tb.length ? pc(Tb.map(q => q[3]), 0.97) : zT + 0.01;
      for (const q of V) {
        const [i, y, n, z] = q, o = i * 4; A[o + 3] = sg;
        if (isT(q)) A[o + 2] = Math.min(1, Math.max(0, (z - zT) / Math.max(1e-4, (zE - zT) * 0.45)));
        else if (y > K) { A[o] = y - K; A[o + 1] = n - (m0 + (m1 - m0) * Math.min(1, (y - K) / (L - K))); }
      }
      // оси кисти куклы → в исходную стойку модели
      ci[0] = -canon[kh * 4]; ci[1] = -canon[kh * 4 + 1]; ci[2] = -canon[kh * 4 + 2]; ci[3] = canon[kh * 4 + 3];
      const back = (x, y, z, out, at = false) => { qrot(t, 0, ci, 0, x, y, z); qrot(t, 0, rq, b * 4, t[0], t[1], t[2]); out.set(t[0], t[1], t[2]); if (at) { out.x += rp[b * 3]; out.y += rp[b * 3 + 1]; out.z += rp[b * 3 + 2]; } };
      const o = side * 5; back(0, -1, 0, U[o]); back(-sg, 0, 0, U[o + 1]); back(0, 0, 1, U[o + 2]); back(-sg * base[1], -base[0], base[2], U[o + 3], true); U[o + 4].set(L - K, 0, 0); this.palmL = side ? (this.palmL + K * 0.82) / 2 : K * 0.82; // от запястья до середины ладони
    });
    geo.setAttribute('aHand', new THREE.BufferAttribute(A, 4));
  }
  begin() { this.count = 0; }
  // поза → повороты и места всех костей в осях человека (wq, wp), без записи в таблицу: по ним руки и ноги ставятся в цель
  fk(q, hip) {
    const { nb, parent, keyOf, wq, wp, lt, lq, canon } = this;
    for (let b = 0; b < nb; b++) {
      const p = parent[b], k = keyOf[b], b3 = b * 3, b4 = b * 4;
      if (k >= 0) qmul(wq, b4, q, k * 4, canon, k * 4);
      else if (p >= 0) qmul(wq, b4, wq, p * 4, lq, b4);
      else { wq[b4] = lq[b4]; wq[b4 + 1] = lq[b4 + 1]; wq[b4 + 2] = lq[b4 + 2]; wq[b4 + 3] = lq[b4 + 3]; }
      if (p >= 0) { qrot(wp, b3, wq, p * 4, lt[b3], lt[b3 + 1], lt[b3 + 2]); wp[b3] += wp[p * 3]; wp[b3 + 1] += wp[p * 3 + 1]; wp[b3 + 2] += wp[p * 3 + 2]; }
      else { wp[b3] = lt[b3]; wp[b3 + 1] = lt[b3 + 1]; wp[b3 + 2] = lt[b3 + 2]; }
      if (b === this.hips) { wp[b3] += hip[0] * this.hipY; wp[b3 + 1] += hip[1] * this.hipY; wp[b3 + 2] += hip[2] * this.hipY; }
    }
  }
  // направление кости сустава ki (от неё к следующей кости цепи) при повороте сустава «ноль» — в осях человека; out — [x, y, z]
  rest(ki, nextKi, out) { const b = this.kb[nextKi]; qrot(out, 0, this.canon, ki * 4, this.lt[b * 3], this.lt[b * 3 + 1], this.lt[b * 3 + 2]); return out; }
  // q, hip — поза куклы; mat — место человека в мире (Matrix4, уже с ростом); tint — [верх, низ, кожа, волосы] (0xRRGGBB). → номер строки или −1
  put(q, hip, mat, tint) {
    if (this.count >= this.max) return -1;
    const row = this.count++, { nb, wq, wp, iq, it, data, tmp } = this, base = row * TW * 4;
    this.fk(q, hip);
    for (let b = 0; b < nb; b++) {
      const b3 = b * 3, b4 = b * 4, o = base + b * 8;
      qmul(data, o, wq, b4, iq, b4); qrot(tmp, 0, wq, b4, it[b3], it[b3 + 1], it[b3 + 2]);
      data[o + 4] = wp[b3] + tmp[0]; data[o + 5] = wp[b3 + 1] + tmp[1]; data[o + 6] = wp[b3 + 2] + tmp[2];
    }
    for (let i = 0; i < 4; i++) { const c = tint[i], o = base + (COL0 + i) * 4; data[o] = srgb(c >> 16 & 255); data[o + 1] = srgb(c >> 8 & 255); data[o + 2] = srgb(c & 255); }
    { const o = base + (COL0 + 4) * 4; data[o] = this.curl[0]; data[o + 1] = this.curl[1]; data[o + 2] = this.face[0]; data[o + 3] = this.face[1]; }
    this.mesh.setMatrixAt(row, mat);
    return row;
  }
  // точка модели в исходной стойке (x, y, z), привязанная к кости b, → где она сейчас у человека из строки row (в осях человека); rot — поворот кости
  point(row, b, x, y, z, out, rot = null) {
    const o = row * TW * 4 + b * 8, d = this.data;
    qrot(this.tmp, 0, d, o, x, y, z); out.set(this.tmp[0] + d[o + 4], this.tmp[1] + d[o + 5], this.tmp[2] + d[o + 6]);
    if (rot) rot.set(d[o], d[o + 1], d[o + 2], d[o + 3]);
    return out;
  }
  end() { this.mesh.count = this.count; if (this.count) { this.bones.needsUpdate = true; this.mesh.instanceMatrix.needsUpdate = true; } }
}

// загрузка одного вида человека: сетка со скелетом, цвет и маски. small — телефонам текстуры вдвое меньше
const texLoad = (url, srgbSpace) => new Promise((res, rej) => new THREE.TextureLoader().load(url, t => { t.colorSpace = srgbSpace ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = 2; res(t); }, undefined, () => rej(new Error('текстура ' + url))));
// у кого не перекрашивается ничего (герои сюжета), маска целиком чёрная: файла нет (mask: false в манифесте), вместо него — одна чёрная точка
let BLACK = null; const blackMask = () => { if (!BLACK) { BLACK = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); BLACK.colorSpace = THREE.NoColorSpace; BLACK.needsUpdate = true; } return BLACK; };
export async function loadFolk(id, small = false, max = 128, base = 'models/') {
  try {
    const [j, tex, mask] = await Promise.all([fetch(base + id + '.mesh.json').then(r => { if (!r.ok) throw new Error('сетка ' + r.status); return r.json(); }),
      texLoad(base + id + (small ? '.s' : '') + '.webp', true), MODELS[id] && MODELS[id].mask === false ? blackMask() : texLoad(base + id + (small ? '.ms' : '.m') + '.webp', false)]);
    return new FolkType(id, j, tex, mask, max);
  } catch (e) { console.warn('Человек ' + id + ' не загрузился — люди остаются фигурками из частей.', e && e.message); return null; }
}
