// Небо для вида «сзади» (этап 11.1): в остальных видах камера смотрит сверху и горизонта не видит.
// Купол вокруг камеры: у горизонта — дымка того же цвета, что и туман (даль города и море тают в ней), выше — синева,
// солнце или луна по направлению света, ночью — звёзды. Цвета идут за временем суток и дождём (engine.setNight).
import * as THREE from 'three';

const VS = `varying vec3 vDir;
void main() { vDir = normalize((modelMatrix * vec4(position, 1.0)).xyz - cameraPosition); gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0); gl_Position.z = gl_Position.w * 0.99999; }`; // всегда на дальней плоскости: ничего не заслоняет
const FS = `uniform vec3 uZen; uniform vec3 uHor; uniform vec3 uSun; uniform vec3 uSunCol; uniform float uNight; uniform float uTime; uniform float uFlash; uniform vec4 uBolt; uniform float uDisc;
varying vec3 vDir;
uniform vec3 uMid; uniform float uCover; // облачность 0…1
float ch(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float cn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0); return mix(mix(ch(i), ch(i + vec2(1, 0)), f.x), mix(ch(i + vec2(0, 1)), ch(i + vec2(1, 1)), f.x), f.y); }
float cf(vec2 p){ float a = 0.5, r = 0.0; for (int i = 0; i < 5; i++) { r += a * cn(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 7.3; a *= 0.5; } return r; }
float h1(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
void main() {
  vec3 d = normalize(vDir); float h = d.y;
  vec3 c = mix(mix(uHor, uMid, smoothstep(-0.01, 0.17, h)), uZen, smoothstep(0.10, 0.58, h));
  float s = max(dot(d, uSun), 0.0);
  c += uSunCol * (pow(s, 7.0) * 0.32 + pow(s, 60.0) * 0.5) * (1.0 - 0.6 * uNight); // сияние вокруг солнца, на закате шире
  c += uSunCol * smoothstep(0.9993, 0.99965, s) * (2.2 - 1.6 * uNight) * uDisc; // диск (ночью — луна, бледнее). В панораме для отражений диска нет — блик солнца считает сам лак
  if (uNight > 0.35 && h > 0.04 && uCover < 0.8) { // звёзды: круглые точки в клетках сетки направлений, мерцают; за тучами их нет
    vec3 g = d * 150.0, ci = floor(g); float r = h1(ci); if (r > 0.9955) { vec3 o = (vec3(h1(ci + 3.1), h1(ci + 7.7), h1(ci + 11.3)) - 0.5) * 0.3, e = fract(g) - 0.5 - o; float dr = length(e - d * dot(e, d));
      float sz = 0.10 + 0.13 * h1(ci + 1.7), tw = 0.6 + 0.4 * sin(uTime * 2.0 + r * 4000.0); c += mix(vec3(0.75, 0.85, 1.0), vec3(1.0, 0.9, 0.75), h1(ci + 5.5)) * (1.0 - smoothstep(sz * 0.35, sz, dr)) * smoothstep(0.35, 0.8, uNight) * smoothstep(0.04, 0.3, h) * (1.0 - smoothstep(0.42, 0.8, uCover)) * tw * 1.2; }
  }
  // облака (этап 22): кучевые — шум на плоскости над городом, освещены солнцем (сторона к солнцу светлее, край у солнца горит),
  // выше — перистые полосы; у горизонта тают в дымке, медленно плывут
  if (h > 0.015) {
    vec2 q = d.xz / (h + 0.13) * 0.85 + vec2(uTime * 0.0035, uTime * 0.0018) + 31.7; float fd = smoothstep(0.02, 0.2, h);
    float w1 = cf(q * 0.55 + 3.0), n = cf(q * 1.15 + w1 * 1.1), lo = mix(0.56, 0.33, uCover), c1 = smoothstep(lo, lo + 0.15, n);
    vec2 sd = normalize(uSun.xz + 1e-4) * 0.24; float n2 = cf((q + sd) * 1.15 + w1 * 1.1), lit = clamp(0.55 + (n - n2) * 3.2, 0.0, 1.0);
    float ci = smoothstep(0.5, 0.95, cf(vec2(q.x * 0.35 + q.y * 0.2, q.y * 1.7 - q.x * 0.5) + 11.0)) * 0.42;
    vec3 day = mix(vec3(1.0), uSunCol, 0.35), sh = mix(uZen, uMid, 0.72) * mix(0.92, 0.80, uCover), lt = mix(uHor, day, 0.66) * 1.08;
    vec3 cc = mix(sh, lt, lit * lit) + uSunCol * pow(s, 14.0) * (1.0 - c1) * 0.9; float nk = 1.0 - 0.80 * smoothstep(0.45, 0.95, uNight);
    float nq = smoothstep(0.45, 0.95, uNight); c = mix(c, mix(lt, uMid * 1.3 + uHor * 0.2, nq), ci * fd * (1.0 - c1) * mix(1.0, 0.6, nq));
    vec3 nc = mix(uZen * 1.15, uMid * 1.15 + uHor * 0.22, lit * lit) * (1.0 + 0.7 * pow(s, 10.0)); // ночью облака чуть светлее неба, снизу подсвечены городом
    c = mix(c, mix(nc, cc, nk), c1 * fd * mix(0.94, 0.72, uNight));
  }
  // молния (этап 11.10): во вспышку светлеет всё небо, выше — сильнее; сама молния — ломаная от тучи к горизонту
  c += vec3(0.55, 0.6, 0.8) * uFlash * (0.3 + 0.7 * smoothstep(0.0, 0.5, h));
  if (uBolt.w > 0.5 && h > -0.01 && h < 0.42) {
    float da = mod(atan(d.x, d.z) - uBolt.x + 3.14159265, 6.2831853) - 3.14159265, y = h / 0.42, zz = 0.0, amp = 0.06;
    for (int i = 0; i < 4; i++) { float fi = float(i), n = 3.0 + fi * 4.0, t = y * n, a = h1(vec3(floor(t), uBolt.z, fi)), b = h1(vec3(floor(t) + 1.0, uBolt.z, fi)); zz += (mix(a, b, fract(t)) - 0.5) * amp; amp *= 0.5; }
    float w = 0.0024 + 0.0036 * (1.0 - y), core = smoothstep(w, 0.0, abs(da - zz)), glow = exp(-abs(da - zz) / (w * 7.0));
    c += vec3(0.82, 0.88, 1.0) * (core * 7.0 + glow * 0.6) * uBolt.y;
  }
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
}`;

const PAL = { // sRGB: зенит и горизонт — день, закат, ночь; дождь — серое
  zen: [0x3f8fe0, 0x4b4cb4, 0x0a0d30], mid: [0xb4cdf2, 0xd97ba8, 0x1b1850], hor: [0xf8d6c4, 0xffa076, 0x3a2a66],
  zenR: [0x8f99ad, 0x5d5874, 0x0f1220], midR: [0xa7adbb, 0x766d83, 0x161827], horR: [0xbdc0c9, 0x8f8291, 0x1d1d30],
};
const _a = new THREE.Color(), _b = new THREE.Color();
function mix3(out, arr, n) { const t = n < 0.5 ? n * 2 : n * 2 - 1; _a.setHex(n < 0.5 ? arr[0] : arr[1]); _b.setHex(n < 0.5 ? arr[1] : arr[2]); return out.copy(_a).lerp(_b, t); }

export class Sky {
  constructor() {
    this.uni = { uZen: { value: new THREE.Color() }, uHor: { value: new THREE.Color() }, uSun: { value: new THREE.Vector3(0, 1, 0) }, uSunCol: { value: new THREE.Color() }, uNight: { value: 0 }, uTime: { value: 0 }, uFlash: { value: 0 }, uCover: { value: 0.35 }, uMid: { value: new THREE.Color() }, uBolt: { value: new THREE.Vector4() }, uDisc: { value: 1 } };
    const m = new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: FS, uniforms: this.uni, side: THREE.BackSide, depthWrite: false, depthTest: true, fog: false });
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), m);
    this.mesh.name = 'sky'; this.mesh.frustumCulled = false; this.mesh.renderOrder = -1000; this.mesh.visible = false;
    this.hor = new THREE.Color();
  }
  // цвета по времени суток (0 — день, 0,5 — закат, 1 — ночь) и дождю; hor — цвет дымки у горизонта (он же цвет тумана)
  set(n, rain, sunDir) {
    const u = this.uni, c1 = mix3(new THREE.Color(), PAL.zen, n), c2 = mix3(new THREE.Color(), PAL.hor, n);
    if (rain > 0.002) { c1.lerp(mix3(_a.clone(), PAL.zenR, n), Math.min(1, rain * 1.2)); c2.lerp(mix3(_b.clone(), PAL.horR, n), Math.min(1, rain * 1.2)); }
    const c3 = mix3(new THREE.Color(), PAL.mid, n); if (rain > 0.002) c3.lerp(mix3(_a.clone(), PAL.midR, n), Math.min(1, rain * 1.2)); u.uMid.value.copy(c3);
    u.uZen.value.copy(c1); u.uHor.value.copy(c2); this.hor.copy(c2);
    u.uSun.value.copy(sunDir); u.uNight.value = n; u.uCover.value = 0.35 + 0.65 * Math.min(1, rain * 1.3);
    u.uSunCol.value.setRGB(1.0, 0.78 - 0.25 * Math.min(1, n * 2), 0.55 - 0.3 * Math.min(1, n * 2)).lerp(_a.setRGB(0.75, 0.82, 1.0), Math.max(0, n - 0.5) * 2).multiplyScalar(1 - 0.85 * rain);
  }
  // молния в небе: b — atmos.bolt (направление, сила) или null
  bolt(b) { const v = this.uni.uBolt.value; if (b) v.set(b.az, b.k, b.seed % 997, 1); else v.w = 0; }
  update(camera, time) { this.mesh.position.copy(camera.position); this.mesh.scale.setScalar(camera.far * 0.9); this.mesh.updateMatrixWorld(); this.uni.uTime.value = time; }
}
