// Вода: бирюзовая, с сеткой бликов, пеной у берега и искрами заката.
import * as THREE from 'three';
import { ISLANDS, BOUNDS, WATER_Y, LANDS, NORTH } from './map.js';
import { U } from './gfx.js';
import { C, CAM } from './config.js';

// волны на глади (этап 12): три пологие волны идут из открытого моря к берегам; d — направление, l — длина, м, a — высота над гладью, м.
// Скорость — как у волн на глубокой воде (ω² = g·k). У берега гаснут: там свои гребни пены и прибой. В дождь — на 60 % выше.
// Глади нужен лишь вид волн: свет и тень на склонах (склоны для света круче в slope раз, свет — свой, light: волны видны в любое время суток),
// на гребнях, повёрнутых к камере, — блик солнца; катера и буи качаются на тех же волнах.
export const SWELL = { waves: [{ d: [-0.94, 0.34], l: 14, a: 0.12 }, { d: [-0.7, -0.71], l: 9, a: 0.05 }, { d: [-0.99, -0.14], l: 23, a: 0.08 }], rain: 0.6, slope: 5, light: [-0.84, 0.48, -0.25] };
for (const w of SWELL.waves) { const n = Math.hypot(w.d[0], w.d[1]); w.d = [w.d[0] / n, w.d[1] / n]; w.k = 2 * Math.PI / w.l; w.w = Math.sqrt(9.81 * w.k); }
let MASK = null; // открытость воды для кода: размытая маска суши (канал g, как в шейдере)
// 0 — у берега, 1 — открытая вода (то же, что op в шейдере)
export function openAt(x, z) {
  if (!MASK) return 0;
  const i = Math.min(MASK.W - 1, Math.max(0, Math.round((x - BOUNDS.x0) * MASK.sx))), j = Math.min(MASK.H - 1, Math.max(0, Math.round((z - BOUNDS.z0) * MASK.sz)));
  const g = MASK.g[j * MASK.W + i] / 255, depth = 1 - sstep(0, 0.5, g);
  return sstep(0.15, 0.75, depth);
}
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
// часы и дождь для волн: игра ставит их каждый шаг (swellTick) — те же секунды, что у шейдера (U.uTime = game.time)
let CLOCK = 0, RAIN = 0;
export function swellTick(t, rain) { CLOCK = t; RAIN = rain || 0; }
// высота волны h и наклоны gx, gz в точке (x, z) в момент t (секунды игры); rain — дождь 0…1
export function swellAt(x, z, t = CLOCK, rain = RAIN) {
  const o = openAt(x, z); let h = 0, gx = 0, gz = 0;
  if (o > 0) for (const w of SWELL.waves) { const ph = (w.d[0] * x + w.d[1] * z) * w.k - w.w * t, a = w.a * o * (1 + SWELL.rain * rain), c = Math.cos(ph) * a * w.k; h += Math.sin(ph) * a; gx += c * w.d[0]; gz += c * w.d[1]; }
  return { h, gx, gz, o };
}
// то же в шейдере: vec3(h, dh/dx, dh/dz), amp — множитель высоты (открытость и дождь)
const SWELL_GLSL = 'vec3 swell(vec2 p, float t, float amp){ vec3 r = vec3(0.0); float ph; ' + SWELL.waves.map(w => {
  const f = v => v.toFixed(5);
  return `ph = dot(vec2(${f(w.d[0])}, ${f(w.d[1])}), p) * ${f(w.k)} - ${f(w.w)} * t; r += vec3(sin(ph) * ${f(w.a)}, cos(ph) * ${f(w.a * w.k)} * vec2(${f(w.d[0])}, ${f(w.d[1])})) * amp; `;
}).join('') + 'return r; }';
// откуда на воду смотрит камера (для блика)
const VIEW = [Math.sin(CAM.yaw) * Math.cos(CAM.pitch), Math.sin(CAM.pitch), Math.cos(CAM.yaw) * Math.cos(CAM.pitch)];

function landMask() {
  const W = 1024, H = Math.round(W * (BOUNDS.z1 - BOUNDS.z0) / (BOUNDS.x1 - BOUNDS.x0) / 8) * 8; // метр на точку — по обеим осям одинаково
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  const sx = W / (BOUNDS.x1 - BOUNDS.x0), sz = H / (BOUNDS.z1 - BOUNDS.z0);
  const base = document.createElement('canvas'); base.width = W; base.height = H;
  const b = base.getContext('2d');
  b.fillStyle = '#000'; b.fillRect(0, 0, W, H); b.fillStyle = '#fff';
  const rect = (r) => b.fillRect((r.x0 - BOUNDS.x0) * sx, (r.z0 - BOUNDS.z0) * sz, (r.x1 - r.x0) * sx, (r.z1 - r.z0) * sz);
  for (const I of ISLANDS) rect(I);
  b.beginPath(); NORTH.land.forEach((p, i) => { const x = (p[0] - BOUNDS.x0) * sx, z = (p[1] - BOUNDS.z0) * sz; if (i) b.lineTo(x, z); else b.moveTo(x, z); }); b.closePath(); b.fill(); // Северный берег (этап 27)
  // пристройки: песок — до кромки воды, бетон порта — целиком; настилы на сваях сушей не считаются (под ними вода)
  for (const L of LANDS) { if (L.surf === 'sand') rect({ x0: L.x0 - 1, x1: L.x0 + L.dry + 6, z0: L.z0, z1: L.z1 }); else if (L.surf === 'yard') rect(L); }
  // размытие через уменьшение и обратное растяжение (работает во всех браузерах)
  const blur = (k) => {
    const s = document.createElement('canvas'); s.width = Math.max(2, W / k | 0); s.height = Math.max(2, H / k | 0);
    const sg = s.getContext('2d'); sg.imageSmoothingEnabled = true; sg.imageSmoothingQuality = 'high';
    sg.drawImage(base, 0, 0, s.width, s.height);
    const o = document.createElement('canvas'); o.width = W; o.height = H;
    const og = o.getContext('2d'); og.imageSmoothingEnabled = true; og.imageSmoothingQuality = 'high';
    og.drawImage(s, 0, 0, W, H);
    return og.getImageData(0, 0, W, H).data;
  };
  const near = blur(6), wide = blur(40);
  // синий канал (этап 6): мелководье с песчаным дном — у пляжа, вокруг острова Фламинго и у марины; у причалов порта и стенок материка глубоко
  b.fillStyle = '#000'; b.fillRect(0, 0, W, H); b.fillStyle = '#fff';
  for (const L of LANDS) if (L.surf === 'sand' || L.id === 'marina') rect(L);
  for (const I of ISLANDS) if (I.id === 'S') rect(I);
  const sand = blur(SHALLOW.blur);
  const img = g.createImageData(W, H);
  for (let i = 0; i < W * H; i++) { img.data[i * 4] = near[i * 4]; img.data[i * 4 + 1] = wide[i * 4]; img.data[i * 4 + 2] = sand[i * 4]; img.data[i * 4 + 3] = 255; }
  { const gch = new Uint8Array(W * H); for (let i = 0; i < W * H; i++) gch[i] = wide[i * 4]; MASK = { W, H, sx, sz, g: gch }; } // для openAt (этап 12)
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.NoColorSpace; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.flipY = false;
  t.minFilter = THREE.LinearFilter; t.generateMipmaps = false;
  return t;
}

// мелководье (этап 6): на сколько метров от берега видно дно (размытие маски), и как вода окрашивает песок
export const SHALLOW = { blur: 30, from: 0.03, to: 0.5 };
export function makeWater(quality = 'high') {
  const geo = new THREE.PlaneGeometry(BOUNDS.x1 - BOUNDS.x0 + 1600, BOUNDS.z1 - BOUNDS.z0 + 1600, 1, 1); // с запасом: карту можно отвести далеко к порту и аэропорту
  geo.rotateX(-Math.PI / 2);
  geo.translate((BOUNDS.x0 + BOUNDS.x1) / 2, WATER_Y, (BOUNDS.z0 + BOUNDS.z1) / 2);
  const mat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  const mask = landMask();
  const uni = {
    uMask: { value: mask },
    uB: { value: new THREE.Vector4(BOUNDS.x0, BOUNDS.z0, 1 / (BOUNDS.x1 - BOUNDS.x0), 1 / (BOUNDS.z1 - BOUNDS.z0)) },
    uShallow: { value: new THREE.Color(C.waterShallow) }, uMid: { value: new THREE.Color(C.water) }, uDeep: { value: new THREE.Color(C.waterDeep) },
    uWake: { value: [new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4()] },
  };
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = U.uTime; sh.uniforms.uNight = U.uNight; sh.uniforms.uHdr = U.uHdr; sh.uniforms.uRain = U.uRain; sh.uniforms.uSunW = U.uSunW; sh.uniforms.uBill = U.uBill;
    Object.assign(sh.uniforms, uni);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWP;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n vWP = (modelMatrix * vec4(position,1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec3 vWP; uniform float uTime; uniform float uNight; uniform float uHdr; uniform float uRain; uniform sampler2D uMask; uniform vec4 uB; uniform vec3 uShallow; uniform vec3 uMid; uniform vec3 uDeep; uniform vec4 uWake[4];
vec2 wh2(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.xx + p3.yz) * p3.zy); }
float wh1(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); } // без синуса: вдали от начала координат синус больших чисел даёт полосы вместо случайных искр
float voro(vec2 x, float t){ vec2 n=floor(x), f=fract(x); float md=8.0; for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){ vec2 g=vec2(float(i),float(j)); vec2 o=wh2(n+g); o=0.5+0.42*sin(t+6.2831*o); vec2 r=g+o-f; md=min(md,dot(r,r)); } return md; }
float vnoise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(wh1(i),wh1(i+vec2(1,0)),f.x), mix(wh1(i+vec2(0,1)),wh1(i+vec2(1,1)),f.x), f.y); }
uniform vec3 uSunW; uniform float uBill; uniform vec3 uSkyZ; uniform vec3 uSkyH; uniform vec4 uLitK; uniform vec3 uSunC;
// шум с наклонами: (высота, dh/dx, dh/dz)
vec3 vnd(vec2 p){ vec2 i = floor(p), f = fract(p), u = f*f*(3.0-2.0*f), du = 6.0*f*(1.0-f); float a = wh1(i), b = wh1(i+vec2(1,0)), c = wh1(i+vec2(0,1)), d = wh1(i+vec2(1,1)); return vec3(a+(b-a)*u.x+(c-a)*u.y+(a-b-c+d)*u.x*u.y, du*(vec2(b-a, c-a)+(a-b-c+d)*u.yx)); }
vec3 gWN = vec3(0.0, 1.0, 0.0); float gWO = 0.0;
${SWELL_GLSL}`)
      .replace('#include <map_fragment>', `
  vec2 p = vWP.xz;
  vec3 mk = texture2D(uMask, (p - uB.xy) * uB.zw).rgb;
  float depth = 1.0 - smoothstep(0.0, 0.5, mk.g);
  float big = vnoise(p*0.018 + vec2(uTime*0.01, 0.0));
  vec3 wc = mix(uShallow, uMid, smoothstep(0.0, 0.55, depth + big*0.25));
  wc = mix(wc, uDeep, smoothstep(0.45, 1.0, depth) * (0.55 + 0.45*big));
  vec2 q = p*0.21 + vec2(sin(p.y*0.06+uTime*0.23), cos(p.x*0.05-uTime*0.19))*0.55;
  float c1 = voro(q, uTime*0.85);
  ${quality === 'low' ? 'float c2 = c1;' : 'float c2 = voro(q*1.83 + 7.3, uTime*1.1 + 2.0);'}
  float net = smoothstep(0.30, 0.95, c1) * 0.75 + smoothstep(0.35, 1.0, c2) * 0.45;
  wc += net * vec3(0.20, 0.34, 0.27) * (1.0 - 0.45*uNight);
  // мелководье: сквозь воду видно дно — песок с рябью, тёмные камни с водорослями, кораллы, по дну бегут световые сетки (концепт 06)
  { float sh = smoothstep(${SHALLOW.from.toFixed(2)}, ${SHALLOW.to.toFixed(2)}, mk.b);
    if (sh > 0.001) {
      float rk = smoothstep(0.6, 0.7, vnoise(p * 0.17 + 11.0)) * (1.0 - 0.6 * sh);
      float co = smoothstep(0.62, 0.72, vnoise(p * 0.33 + 5.0)) * (1.0 - rk) * smoothstep(0.05, 0.45, 1.0 - sh * 0.8);
      vec3 sb = vec3(0.96, 0.93, 0.84) * (0.92 + 0.08 * sin(p.x * 1.9 + p.y * 0.6 + vnoise(p * 0.3) * 5.0));
      sb = mix(sb, mix(vec3(0.27, 0.34, 0.33), vec3(0.24, 0.42, 0.30), vnoise(p * 0.8)), rk * 0.9);
      float cv = vnoise(p * 0.7 + 2.0);
      sb = mix(sb, cv < 0.33 ? vec3(1.0, 0.42, 0.55) : cv < 0.66 ? vec3(0.98, 0.6, 0.28) : vec3(0.72, 0.45, 0.95), co * 0.85);
      float cau = smoothstep(0.42, 0.85, c1) * 0.65 + smoothstep(0.5, 0.95, c2) * 0.45;
      sb += cau * vec3(0.36, 0.40, 0.33) * (1.0 - 0.8 * uNight);
      vec3 seen = sb * vec3(0.30, 0.80, 0.82) * (1.0 - 0.3 * (1.0 - sh)); // вода красит дно в бирюзу: глубже — темнее
      wc = mix(wc, seen, sh * (1.0 - 0.75 * uNight) * (1.0 - 0.6 * uRain));
    } }
  // волны на глади (этап 12): склон к солнцу светлее, от солнца — темнее; на гребнях, повёрнутых к камере, — блик солнца
  float swShade = 0.0;
  { float op = smoothstep(0.15, 0.75, depth);
    if (op > 0.001) {
      vec3 sw = swell(p, uTime, op * (1.0 + ${SWELL.rain.toFixed(2)} * uRain));
      vec3 nrm = normalize(vec3(-sw.y * ${SWELL.slope.toFixed(2)}, 1.0, -sw.z * ${SWELL.slope.toFixed(2)}));
      vec3 Ls = normalize(vec3(${SWELL.light.map(v => v.toFixed(3)).join(', ')}));
      float dif = dot(nrm, Ls) - Ls.y;
      vec3 L = normalize(uSunW + vec3(0.0, 0.25, 0.0));
      vec3 Vd = uBill > 0.5 ? normalize(cameraPosition - vWP) : vec3(${VIEW.map(v => v.toFixed(4)).join(', ')}); // в видах с перспективой (этап 13) — к настоящей камере
      vec3 Hh = normalize(L + Vd);
      float glint = pow(max(dot(nrm, Hh), 0.0), uBill > 0.5 ? 170.0 : 90.0) * smoothstep(0.02, 0.2, L.y) * (uBill > 0.5 ? 0.8 : 1.0); // вскользь блик шире — уже и тише, чтобы искрил, а не лежал пятном
      float day = 1.0 - 0.75 * uNight;
      wc *= 1.0 + dif * (dif > 0.0 ? 1.5 : 1.1) * day; // тень мягче света: впадины не чернеют
      if (uBill > 0.5) glint = 0.0; // в видах с перспективой блик считает рябь ниже: широкий блик волны ложился бежевыми пятнами
      wc += vec3(1.0, 0.92, 0.78) * glint * 0.55 * day * op * (1.0 - 0.7 * uRain);
      wc += vec3(0.10, 0.15, 0.14) * smoothstep(0.5, 1.0, sw.x / (0.25 * op * (1.0 + ${SWELL.rain.toFixed(2)} * uRain) + 0.001)) * day * op;
      swShade = glint * day * op;
    } }
  // мелкая рябь (этап 22): нормаль воды для отражения неба и солнечной дорожки в видах с перспективой; вдали рябь сглаживается
  if (uBill > 0.5) {
    float wd = distance(vWP, cameraPosition), fine = 1.0 - smoothstep(14.0, 70.0, wd), mid = 1.0 - smoothstep(60.0, 260.0, wd); vec2 g = vec2(0.0);
    g += vnd(p * 0.42 + vec2(uTime * 0.28, -uTime * 0.17)).yz * 0.42 * 0.30; g += vnd(mat2(0.8, 0.6, -0.6, 0.8) * p * 1.15 - vec2(uTime * 0.5, uTime * 0.21)).yz * 1.15 * 0.10 * mid;
    if (fine > 0.01) { g += vnd(p * 3.3 + vec2(-uTime * 0.9, uTime * 0.7)).yz * 3.3 * 0.030 * fine; g += vnd(mat2(0.6, -0.8, 0.8, 0.6) * p * 8.1 + uTime * 1.3).yz * 8.1 * 0.010 * fine; }
    g *= 0.75 + 0.7 * uRain; gWN = normalize(vec3(-g.x, 1.0, -g.y)); gWO = 1.0 - smoothstep(0.30, 0.46, mk.r);
  }
  // тёмные пятна дна
  float bed = vnoise(p*0.07 + 3.1);
  wc *= 1.0 - smoothstep(0.62, 0.9, bed) * 0.16 * (1.0 - depth*0.6);
  // искры заката
  float gpatch = smoothstep(0.6, 0.86, vnoise(p*0.012 + vec2(-uTime*0.008, 4.0)));
  vec2 sp = p*vec2(2.6, 4.4) + vec2(uTime*0.22, 0.0);
  vec2 sc = floor(sp), sf = fract(sp) - 0.5;
  float tw = wh1(sc + floor(uTime*2.2 + wh1(sc)*3.0));
  float sd = max(abs(sf.x), abs(sf.y)*1.6);
  float spark = step(0.993 - gpatch*0.055, tw) * smoothstep(0.5, 0.12, sd) * (0.3 + gpatch) * (1.0 - 0.85*uRain) * (1.0 - 0.92 * smoothstep(0.5, 1.0, uNight)) * (1.0 - uBill); // ночью солнца нет — искры гаснут; в видах с перспективой вместо них — рябь и дорожка (этап 22)
  wc += spark * mix(vec3(1.0, 0.74, 0.40), vec3(1.0, 0.5, 0.65), uNight) * 0.55;
  // след от катеров
  for (int i=0;i<4;i++){ vec4 wk = uWake[i]; if (wk.w > 0.0){ vec2 d = p - wk.xy; float r = length(d); float ring = smoothstep(wk.z+0.9, wk.z, r) * smoothstep(wk.z-1.6, wk.z-0.3, r); wc = mix(wc, vec3(0.96,1.0,0.98), ring * wk.w); } }
  // дождь: вода сереет, по ней расходятся кольца от капель (редкие, разного размера)
  if (uRain > 0.01) {
    wc = mix(wc, vec3(dot(wc, vec3(0.3, 0.59, 0.11))) * vec3(0.86, 0.95, 1.06), 0.4 * uRain);
    vec2 rg = p * 0.62, rc = floor(rg); float rh = wh1(rc), rph = uTime * (0.6 + 0.4 * rh) + rh * 7.0, rt = fract(rph), rid = floor(rph);
    vec2 ro = (wh2(rc + rid) - 0.5) * 0.4;
    float ring = smoothstep(0.045, 0.0, abs(length(fract(rg) - 0.5 - ro) - rt * (0.2 + 0.2 * rh))) * (1.0 - rt) * (1.0 - rt) * step(wh1(rc + rid * 1.7 + 3.1), 0.5);
    wc += ring * uRain * vec3(0.3, 0.36, 0.38) * (1.0 - 0.72*uNight);
  }
  // волны идут к берегу: рваные гребни пены на расстоянии до сорока метров, у самого берега они сливаются с прибоем; в дождь выше и чаще
  { float sh0 = mk.g, band = smoothstep(0.05, 0.22, sh0) * (1.0 - smoothstep(0.34, 0.5, sh0));
    float wv = sin(sh0 * 58.0 - uTime * (0.75 + 0.35*uRain) + vnoise(p * 0.06 + vec2(uTime * 0.015, 0.0)) * 7.0);
    float lace = 0.3 + 0.7 * smoothstep(0.3, 0.72, vnoise(p * 0.5 + vec2(0.0, uTime * 0.1)));
    float crest = smoothstep(0.925, 0.992, wv) * band * lace * (0.3 + 0.7 * smoothstep(0.32, 0.6, vnoise(p * 0.05 + 7.0)));
    wc = mix(wc, vec3(0.93, 1.0, 0.97), crest * (0.44 + 0.3*uRain));
    wc *= 1.0 - smoothstep(-0.2, 0.9, wv) * band * 0.05; }
  // пена у берега
  float wob = sin(uTime*1.25 + p.x*0.37 + p.y*0.31) * 0.035 + (c1 - 0.4) * 0.06;
  float foam = smoothstep(0.33, 0.43, mk.r + wob);
  float foam2 = smoothstep(0.16, 0.2, mk.r + wob*1.6) * (1.0 - smoothstep(0.2, 0.26, mk.r + wob*1.6));
  wc = mix(wc, vec3(0.93, 1.0, 0.97), clamp(foam*0.85 + foam2*0.45, 0.0, 1.0));
  diffuseColor.rgb = wc;`)
      // с обработкой кадра искры заката на воде ярче белого и сами дают лёгкое сияние
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance += mix(vec3(1.0, 0.74, 0.40), vec3(1.0, 0.5, 0.65), uNight) * spark * (uHdr - 1.0) * 1.1 + vec3(1.0, 0.9, 0.75) * swShade * (uHdr - 1.0) * 0.7;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', `
  if (uBill > 0.5 && uLitK.x > 0.0) {
    vec3 wV = normalize(cameraPosition - vWP), wL = normalize(uSunW + vec3(0.0, 0.02, 0.0)), wH = normalize(wV + wL), wR = reflect(-wV, gWN); wR.y = abs(wR.y);
    float wf = (0.02 + 0.98 * pow(1.0 - max(dot(gWN, wV), 0.0), 5.0)) * gWO; vec3 ws = mix(uSkyH, uSkyZ, smoothstep(0.0, 0.5, wR.y + 0.12));
    outgoingLight = mix(outgoingLight, mix(ws, ws * outgoingLight * 1.9, 0.45), clamp(wf * 0.85, 0.0, 0.52)); // небо в воде остаётся бирюзовым
    float wn = max(dot(gWN, wH), 0.0), sp = pow(wn, 900.0) * 5.5 + pow(wn, 140.0) * 0.35;
    outgoingLight += uSunC * sp * gWO * (1.0 - smoothstep(0.1, 0.7, uRain)) * (1.0 - 0.35 * uNight) * (0.35 + 0.65 * pow(1.0 - max(wV.y, 0.0), 2.0));
  }
  #include <opaque_fragment>`);
    sh.uniforms.uSkyZ = U.uSkyZ; sh.uniforms.uSkyH = U.uSkyH; sh.uniforms.uLitK = U.uLitK; sh.uniforms.uSunC = U.uSunC;
  };
  mat.customProgramCacheKey = () => 'water22' + quality;
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true; mesh.matrixAutoUpdate = false; mesh.name = 'water';
  mesh.userData.uni = uni;
  return mesh;
}
