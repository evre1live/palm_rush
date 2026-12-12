// Небо для вида «сзади» (этап 11.1): в остальных видах камера смотрит сверху и горизонта не видит.
// Купол вокруг камеры: у горизонта — дымка того же цвета, что и туман (даль города и море тают в ней), выше — синева,
// солнце или луна по направлению света, ночью — звёзды. Цвета идут за временем суток и дождём (engine.setNight).
import * as THREE from 'three';

const VS = `varying vec3 vDir;
void main() { vDir = normalize((modelMatrix * vec4(position, 1.0)).xyz - cameraPosition); gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0); gl_Position.z = gl_Position.w * 0.99999; }`; // всегда на дальней плоскости: ничего не заслоняет
const FS = `uniform vec3 uZen; uniform vec3 uHor; uniform vec3 uSun; uniform vec3 uSunCol; uniform float uNight; uniform float uTime; uniform float uFlash; uniform vec4 uBolt; uniform float uDisc;
varying vec3 vDir;
float h1(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
void main() {
  vec3 d = normalize(vDir); float h = d.y;
  vec3 c = mix(uHor, uZen, smoothstep(-0.02, 0.62, h));
  float s = max(dot(d, uSun), 0.0);
  c += uSunCol * (pow(s, 7.0) * 0.32 + pow(s, 60.0) * 0.5) * (1.0 - 0.6 * uNight); // сияние вокруг солнца, на закате шире
  c += uSunCol * smoothstep(0.9993, 0.99965, s) * (2.2 - 1.6 * uNight) * uDisc; // диск (ночью — луна, бледнее). В панораме для отражений диска нет — блик солнца считает сам лак
  if (uNight > 0.35 && h > 0.04) { // звёзды: точки на сетке направлений, мерцают
    vec3 q = floor(d * 260.0); float r = h1(q);
    float tw = 0.6 + 0.4 * sin(uTime * 2.0 + r * 40.0);
    c += vec3(0.85, 0.9, 1.0) * step(0.9965, r) * smoothstep(0.35, 0.8, uNight) * smoothstep(0.04, 0.3, h) * tw * 0.9;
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
  zen: [0x7ab5e8, 0x6a5cb8, 0x0b0f2a], hor: [0xf3d3c6, 0xff9f88, 0x2c2a56],
  zenR: [0x8f99ad, 0x5d5874, 0x0f1220], horR: [0xbdc0c9, 0x8f8291, 0x1d1d30],
};
const _a = new THREE.Color(), _b = new THREE.Color();
function mix3(out, arr, n) { const t = n < 0.5 ? n * 2 : n * 2 - 1; _a.setHex(n < 0.5 ? arr[0] : arr[1]); _b.setHex(n < 0.5 ? arr[1] : arr[2]); return out.copy(_a).lerp(_b, t); }

export class Sky {
  constructor() {
    this.uni = { uZen: { value: new THREE.Color() }, uHor: { value: new THREE.Color() }, uSun: { value: new THREE.Vector3(0, 1, 0) }, uSunCol: { value: new THREE.Color() }, uNight: { value: 0 }, uTime: { value: 0 }, uFlash: { value: 0 }, uBolt: { value: new THREE.Vector4() }, uDisc: { value: 1 } };
    const m = new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: FS, uniforms: this.uni, side: THREE.BackSide, depthWrite: false, depthTest: true, fog: false });
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), m);
    this.mesh.name = 'sky'; this.mesh.frustumCulled = false; this.mesh.renderOrder = -1000; this.mesh.visible = false;
    this.hor = new THREE.Color();
  }
  // цвета по времени суток (0 — день, 0,5 — закат, 1 — ночь) и дождю; hor — цвет дымки у горизонта (он же цвет тумана)
  set(n, rain, sunDir) {
    const u = this.uni, c1 = mix3(new THREE.Color(), PAL.zen, n), c2 = mix3(new THREE.Color(), PAL.hor, n);
    if (rain > 0.002) { c1.lerp(mix3(_a.clone(), PAL.zenR, n), Math.min(1, rain * 1.2)); c2.lerp(mix3(_b.clone(), PAL.horR, n), Math.min(1, rain * 1.2)); }
    u.uZen.value.copy(c1); u.uHor.value.copy(c2); this.hor.copy(c2);
    u.uSun.value.copy(sunDir); u.uNight.value = n;
    u.uSunCol.value.setRGB(1.0, 0.78 - 0.25 * Math.min(1, n * 2), 0.55 - 0.3 * Math.min(1, n * 2)).lerp(_a.setRGB(0.75, 0.82, 1.0), Math.max(0, n - 0.5) * 2).multiplyScalar(1 - 0.85 * rain);
  }
  // молния в небе: b — atmos.bolt (направление, сила) или null
  bolt(b) { const v = this.uni.uBolt.value; if (b) v.set(b.az, b.k, b.seed % 997, 1); else v.w = 0; }
  update(camera, time) { this.mesh.position.copy(camera.position); this.mesh.scale.setScalar(camera.far * 0.9); this.mesh.updateMatrixWorld(); this.uni.uTime.value = time; }
}
