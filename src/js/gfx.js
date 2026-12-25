// Материалы, процедурные текстуры и атлас вывесок.
import * as THREE from 'three';
import { rng } from './geom.js';
import { tr } from './lang.js';
import { litPatch } from './lit.js';

// uHdr — во сколько раз вечерние огни ярче белого, когда включена обработка кадра (без неё 1: ярче белого экран не покажет)
export const U = { uTime: { value: 0 }, uNight: { value: 0 }, uWind: { value: 1 }, uHdr: { value: 1 }, uBill: { value: 0 }, // uBill: 1 — ореолы разворачиваются к камере (не классический вид)
  uRain: { value: 0 }, uWet: { value: 0 }, uWetQ: { value: 1 }, // дождь: сила, намокание земли, подробно ли рисовать (лужи и рябь) — weather.js
  uAo: { value: null }, uAoB: { value: new THREE.Vector4(0, 0, 1, 1) }, uAoK: { value: 0 }, // карта затенения углов (ao.js): высоты города, размытые узко и широко
  uLm: { value: null }, uLmB: { value: new THREE.Vector4(0, 0, 1, 1) }, uLmS: { value: 1 }, uLmK: { value: 0 } }; // ночной свет фонарей и неона (lightmap.js); uLmK — сила (0 днём)
// отражения на машинах (этап 13, envcube.js): панорама вокруг машины игрока; uEnvK = (сила, на сколько уровней карта мельче 256 точек, 1 — в карте одно небо, запас);
// uSunW — направление на солнце (блик на лаке)
U.uEnv = { value: null }; U.uEnvK = { value: new THREE.Vector4(0, 0, 0, 0) }; U.uSunW = { value: new THREE.Vector3(0, 1, 0) };
U.uSkyZ = { value: new THREE.Color(0.2, 0.45, 0.8) }; U.uSkyH = { value: new THREE.Color(0.9, 0.7, 0.6) }; U.uBnc = { value: new THREE.Color(0, 0, 0) }; U.uLitK = { value: new THREE.Vector4(1, 1, 46, 0) }; U.uSunC = { value: new THREE.Color(1, 0.8, 0.6) }; U.uOc = { value: new THREE.Vector4(0, 0, 0, 0) }; U.uOcK = { value: new THREE.Vector4(0, 0, 0, 0) };  // блеск и рельеф вблизи (этап 22, lit.js)

// Ночной свет: карта света города (lightmap.js) по месту точки прибавляется к её освещению — земля и стены у фонарей
// и вывесок светлеют. Свет фонарей падает сверху: выше девяти метров его уже нет, стены получают меньше, чем земля.
// Фары, которые по-настоящему освещают город (этап 22): у трёх ближних к камере машин свет считается в каждой точке — на дороге, стенах,
// людях и других машинах. uHl = (x, y, z фар, сила; 0 — нет), uHd = (куда светят: x, z; докуда, м; полуширина между фарами, м).
// Ставит wallbeam.js в видах с перспективой; у остальных машин и в видах сверху — пятно на дороге (TEX.beam)
U.uHl = { value: [new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4()] }; U.uHd = { value: [new THREE.Vector4(0, 1, 30, 0.6), new THREE.Vector4(0, 1, 30, 0.6), new THREE.Vector4(0, 1, 30, 0.6)] };
// Рельеф Северного берега (этап 27): свет фонарей и тени в углах считаются от земли, а не от нуля. uTer — высоты сеткой (north.js)
U.uTer = { value: null }; U.uTerB = { value: new THREE.Vector4(0, 0, 1, 1) };
const TER_GLSL = 'uniform sampler2D uTer; uniform vec4 uTerB; float terAt(vec3 p){ vec2 q = (p.xz - uTerB.xy) * uTerB.zw; return p.z < -300.0 && q.x > 0.0 && q.x < 1.0 && q.y > 0.0 ? texture2D(uTer, q).r : 0.0; }';
export function setTerrain(H, G) { const a = new Uint16Array(G.nx * G.nz); for (let i = 0; i < a.length; i++) a[i] = THREE.DataUtils.toHalfFloat(H[i]); const t = new THREE.DataTexture(a, G.nx, G.nz, THREE.RedFormat, THREE.HalfFloatType); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; U.uTer.value = t; U.uTerB.value.set(G.x0 - G.step / 2, G.z0 - G.step / 2, 1 / (G.nx * G.step), 1 / (G.nz * G.step)); }
// поворот среза и света зала (этап 29): uCutR = (x, z двери, ось вдоль фасада x, z); (1, 0) — оси мира. У домов севера фасады под углом
U.uCutR = { value: new THREE.Vector4(0, 0, 1, 0) }; U.uHallB = { value: new THREE.Vector4(0, 0, 0, 0) }; U.uHallL = { value: new THREE.Vector4(0, 0, 0, 0) }; // uHallB — зал в тех же осях, uHallL — его свет (цвет) и высота потолка
export const CUTQ = `
#ifndef CUTQ_ON
#define CUTQ_ON
uniform vec4 uCutR; vec2 cutQ(vec2 p) { vec2 q = p - uCutR.xy; return vec2(dot(q, uCutR.zw), dot(q, vec2(-uCutR.w, uCutR.z))); }
#endif
`;
export function lightPatch(sh) {
  sh.uniforms.uCutR = U.uCutR; sh.uniforms.uHallB = U.uHallB; sh.uniforms.uHallL = U.uHallL;
  sh.uniforms.uTer = U.uTer; sh.uniforms.uTerB = U.uTerB;
  sh.uniforms.uHl = U.uHl; sh.uniforms.uHd = U.uHd;
  sh.uniforms.uLm = U.uLm; sh.uniforms.uLmB = U.uLmB; sh.uniforms.uLmS = U.uLmS; sh.uniforms.uLmK = U.uLmK;
  sh.vertexShader = sh.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vLmP; varying float vLmG;\n#ifndef TER_AT\n#define TER_AT\n' + TER_GLSL + '\n#endif')
    .replace('#include <project_vertex>', `#include <project_vertex>
 { vec4 lmW = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
 lmW = instanceMatrix * lmW;
#endif
 vLmP = (modelMatrix * lmW).xyz; vLmG = vLmP.y - terAt(vLmP); }`);
  sh.fragmentShader = sh.fragmentShader
    .replace('#include <common>', '#include <common>\nuniform sampler2D uLm; uniform vec4 uLmB; uniform float uLmS; uniform float uLmK; varying vec3 vLmP; varying float vLmG; uniform vec4 uHl[3]; uniform vec4 uHd[3]; uniform vec4 uHallB; uniform vec4 uHallL;' + CUTQ)
    .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
  if (uHallL.w > 0.5) { vec2 hq = cutQ(vLmP.xz); if (hq.x > uHallB.x && hq.x < uHallB.z && hq.y > uHallB.y && hq.y < uHallB.w && vLmP.y < uHallL.w) { float hUp = inverseTransformDirection(normal, viewMatrix).y; reflectedLight.indirectDiffuse += uHallL.rgb * (0.72 + 0.28 * hUp) * material.diffuseColor; } } // лампы зала (этап 29)
  if (uLmK > 0.001) {
    vec3 lmL = texture2D(uLm, (vLmP.xz - uLmB.xy) * uLmB.zw).rgb * uLmS;
    float lmUp = inverseTransformDirection(normal, viewMatrix).y;
    reflectedLight.indirectDiffuse += lmL * (uLmK * (1.0 - smoothstep(3.0, 9.5, vLmG)) * (0.6 + 0.4 * clamp(lmUp, 0.0, 1.0))) * material.diffuseColor;
    vec3 hWN = inverseTransformDirection(normal, viewMatrix); float hSum = 0.0;
    for (int i = 0; i < 3; i++) if (uHl[i].w > 0.0) {
      vec3 hv = vLmP - uHl[i].xyz; float al = dot(hv.xz, uHd[i].xy), hd = length(hv);
      if (al > 0.0 && hd < uHd[i].z) {
        vec3 hl = hv / hd; float lat = max(abs(hv.x * uHd[i].y - hv.z * uHd[i].x) - uHd[i].w, 0.0) / hd, nl = -dot(hWN, hl);
        float cone = exp(-lat * lat * 11.0) * (1.0 - smoothstep(0.0, 0.17, hl.y)) * smoothstep(0.0, 2.4, al) * (1.0 - smoothstep(uHd[i].z * 0.55, uHd[i].z, hd));
        hSum += uHl[i].w * cone * clamp(nl * 4.0 + 0.35, 0.0, 1.0) * (0.42 + 0.58 * max(nl, 0.0)) / (1.0 + hd * hd * 0.014);
      }
    }
    reflectedLight.indirectDiffuse += vec3(1.0, 0.87, 0.66) * (hSum / (1.0 + hSum * 0.12)) * material.diffuseColor;
  }`);
}

// «Окно» к герою (PALM RUSH, этап 3). Всё, что стоит между камерой и героем — стены, крыши, кроны, вывески, — в круге вокруг него
// не рисуется: героя за домом видно, как в срезе. Точка мешает, если она ближе к камере, чем герой, и луч взгляда через неё проходит
// рядом с героем. uSeeP — ноги героя; uSeeD = (взгляд по земле x, z; тангенс наклона камеры; радиус круга в метрах, 0 — окно закрыто);
// uSeeC — косинус наклона камеры: высота на экране сжата, а круг должен быть круглым. Нижние 45 см остаются — срез стоит на «цоколе».
U.uSeeP = { value: new THREE.Vector3() }; U.uSeeD = { value: new THREE.Vector4(0, -1, 1.19, 0) }; U.uSeeC = { value: 0.64 };
// Зал (этап 7): дом, в который вошёл герой, не рисуется — ни стены, ни крыша, ни вывески. uCutB — прямоугольник (x0, z0, x1, z1;
// x1 <= x0 — выключено), uCutY — всё, что ниже, остаётся (пол). Сам зал рисуется материалами с noCut — их срез не трогает.
U.uCutB = { value: new THREE.Vector4(0, 0, 0, 0) }; U.uCutY = { value: 0 };
const CUT_GLSL = 'if (uCutB.z > uCutB.x && vSeeP.y > uCutY) { vec2 cq = cutQ(vSeeP.xz); if (cq.x > uCutB.x && cq.x < uCutB.z && cq.y > uCutB.y && cq.y < uCutB.w) discard; }';
// Вид от третьего лица (этап 21): всё, что стоит между камерой и героем — кроны, столбы, вазоны, навесы, — тает сеткой точек в круге
// вокруг луча взгляда; то, что ближе камеры сбоку или за героем, остаётся целым. uTpH — точка на герое (x, y, z) и 1 — вид включён;
// uTpN = (1 — камера стоит в стене: герой прижат к ней спиной, стена перед ним не рисуется; уровень земли; радиусы, где ещё пусто и где уже целое)
U.uTpH = { value: new THREE.Vector4(0, 0, 0, 0) }; U.uTpN = { value: new THREE.Vector4(0, 0, 0.6, 1.15) }; U.uTpM = { value: 0.5 }; // uTpM — запас перед героем, м
const TP_GLSL = `
  if (uTpH.w > 0.5 && vSeeP.y > uTpN.y + 0.35 && !((uTpN.x > 1.5 || uTpN.x < -0.5) && vSeeP.y > uTpN.y + 3.15)) { // в помещении налёта (x = 2 или −1) потолок не тает: над ним небо
    vec3 tA = vSeeP - cameraPosition, tD = uTpH.xyz - cameraPosition; float tL = length(tD); tD /= tL; float tT = dot(tA, tD);
    if (tT < tL - uTpM) {
      float tR = length(tA - tD * tT), tK = uTpN.x > 0.5 ? smoothstep(3.2, 4.2, tR) : smoothstep(uTpN.z, uTpN.w, tR);
      if (tK < 1.0 && fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715)))) >= tK) discard;
    }
  }`;
// для людей расстояние до луча берётся по земле, без высоты: прохожий тает целиком, а не остаётся парой ботинок (этап 22)
const TP_MAN = `
  if (uTpH.w > 0.5) {
    vec2 tA = vSeeP.xz - cameraPosition.xz, tD = uTpH.xz - cameraPosition.xz; float tL = max(length(tD), 1e-3); tD /= tL; float tT = dot(tA, tD);
    if (tT < tL - uTpM) {
      float tR = length(tA - tD * tT), tK = min(smoothstep(uTpN.z * 0.8, uTpN.w * 0.9, tR), smoothstep(1.9, 2.3, length(tA))); // и тот, кто подошёл к самой камере сбоку
      if (tK < 1.0 && fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715)))) >= tK) discard;
    }
  }`;
// ground — слои земли: на Северном берегу склон позади героя выше его ног, и земля не должна таять (этап 27; там z < −240)
export function seePatch(sh, noCut = false, ground = false) {
  sh.uniforms.uTpH = U.uTpH; sh.uniforms.uTpN = U.uTpN; sh.uniforms.uTpM = U.uTpM;
  sh.uniforms.uSeeP = U.uSeeP; sh.uniforms.uSeeD = U.uSeeD; sh.uniforms.uSeeC = U.uSeeC; sh.uniforms.uCutB = U.uCutB; sh.uniforms.uCutY = U.uCutY; sh.uniforms.uCutR = U.uCutR;
  sh.vertexShader = sh.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vSeeP;')
    .replace('#include <project_vertex>', `#include <project_vertex>
 { vec4 seW = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
 seW = instanceMatrix * seW;
#endif
 vSeeP = (modelMatrix * seW).xyz; }`);
  sh.fragmentShader = sh.fragmentShader
    .replace('#include <common>', '#include <common>' + CUTQ + '\nuniform vec3 uSeeP; uniform vec4 uSeeD; uniform float uSeeC; varying vec3 vSeeP; uniform vec4 uCutB; uniform float uCutY; uniform vec4 uTpH; uniform vec4 uTpN; uniform float uTpM;')
    .replace('void main() {', `void main() {
  ${noCut ? '' : CUT_GLSL}${ground ? `if (vSeeP.z > -240.0) {${TP_GLSL}}` : TP_GLSL}
  float seEdge = 0.0;
  if (uSeeD.w > 0.01${noCut ? ' && uCutB.z <= uCutB.x' : ''}) { // обстановка зала и магазина в «окно» к герою не попадает (этап 29)
    vec3 seR = vSeeP - uSeeP;
    float seS = -dot(seR.xz, uSeeD.xy);
    if (seS > 0.55 && seR.y > 0.45) {
      float seH = seR.y - seS * uSeeD.z - 1.0, seL = seR.x * uSeeD.y - seR.z * uSeeD.x;
      float seD = length(vec2(seL, seH * uSeeC)) / uSeeD.w;
      if (seD < 1.0 && fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) >= smoothstep(0.9, 1.0, seD)) discard;
      if (uSeeD.w < 7.0) seEdge = 1.0 - smoothstep(0.0, 0.14, abs(seD - 1.02) * uSeeD.w); // тёмный ободок по краю среза: видно, что это окно, а не дыра в доме
    }
  }`)
    .replace('#include <dithering_fragment>', '#include <dithering_fragment>\n  gl_FragColor.rgb *= 1.0 - 0.62 * seEdge;');
}
// только таяние перед героем от третьего лица — для людей (этап 21): прохожий между камерой и Рико не закрывает его затылком
export function tpPatch(sh) {
  sh.uniforms.uTpH = U.uTpH; sh.uniforms.uTpN = U.uTpN; sh.uniforms.uTpM = U.uTpM;
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vSeeP;').replace('#include <project_vertex>', `#include <project_vertex>
 { vec4 seW = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
 seW = instanceMatrix * seW;
#endif
 vSeeP = (modelMatrix * seW).xyz; }`);
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vSeeP; uniform vec4 uTpH; uniform vec4 uTpN; uniform float uTpM;').replace('void main() {', 'void main() {' + TP_MAN); // люди — целиком, вместе с ногами
}
// то же для готового материала без своих вставок (вывески, ореолы): key — метка для кэша программ
export function seeWrap(m, key) {
  const prev = m.onBeforeCompile, pk = m.customProgramCacheKey;
  m.onBeforeCompile = (sh, r) => { if (prev) prev.call(m, sh, r); seePatch(sh); };
  m.customProgramCacheKey = () => 'see-' + key + (pk && prev ? '-' + pk.call(m) : '');
  return m;
}

// затенение углов: земля темнеет у стен и под навесами, стены — у земли и в узких улицах
function aoPatch(sh) {
  sh.uniforms.uAo = U.uAo; sh.uniforms.uAoB = U.uAoB; sh.uniforms.uAoK = U.uAoK; sh.uniforms.uTer = U.uTer; sh.uniforms.uTerB = U.uTerB;
  sh.vertexShader = sh.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vAoP;\nvarying float vAoN;\n#ifndef TER_AT\n#define TER_AT\n' + TER_GLSL + '\n#endif')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\n { vec4 aoW = vec4(transformed, 1.0);\n#ifdef USE_INSTANCING\n aoW = instanceMatrix * aoW;\n#endif\n vAoP = (modelMatrix * aoW).xyz; vAoP.y -= terAt(vAoP); vAoN = normalize(mat3(modelMatrix) * objectNormal).y; }');
  sh.fragmentShader = sh.fragmentShader
    .replace('#include <common>', `#include <common>
uniform sampler2D uAo; uniform vec4 uAoB; uniform float uAoK; varying vec3 vAoP; varying float vAoN;
float aoAt() {
  vec2 hh = texture2D(uAo, (vAoP.xz - uAoB.xy) * uAoB.zw).rg * 25.5;
  float y = vAoP.y;
  float occN = clamp((hh.x - y - 0.12) / 2.0, 0.0, 1.0), occW = clamp((hh.y - y - 0.3) / 4.0, 0.0, 1.0);
  float aoH = occN * 0.5 + occW * 0.25;
  float aoV = exp(-max(y - 0.1, 0.0) / 0.6) * 0.3 + occW * 0.22;
  return min(mix(aoV, aoH, smoothstep(0.35, 0.8, vAoN)), 0.55) * uAoK;
}`)
    .replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb *= 1.0 - aoAt();');
}

function patchCommon(sh, sway) {
  sh.uniforms.uTime = U.uTime; sh.uniforms.uNight = U.uNight; sh.uniforms.uWind = U.uWind; sh.uniforms.uHdr = U.uHdr;
  sh.vertexShader = sh.vertexShader
    .replace('#include <common>', '#include <common>\nattribute vec2 aFx;\nuniform float uTime;\nuniform float uWind;\nvarying float vGlow;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + (sway ? 'if(aFx.y>0.0 && aFx.y<0.9){ vec4 wp0 = vec4(position,1.0);\n#ifdef USE_INSTANCING\n wp0 = instanceMatrix * wp0;\n#endif\n wp0 = modelMatrix * wp0; float ph = uTime*1.7 + wp0.x*0.23 + wp0.z*0.19; transformed.x += (sin(ph)+0.35*sin(ph*2.3+1.0))*aFx.y*0.42*uWind; transformed.z += cos(ph*0.83)*aFx.y*0.30*uWind; transformed.y += sin(ph*1.31)*aFx.y*0.10*uWind; transformed.x += aFx.y*0.32*max(uWind-1.0,0.0); }\n' : ''));
}

// основной материал: цвет по вершинам (sRGB в байтах), свечение окон/неона, покачивание листвы
export function makeMain(opts = {}) {
  const noCut = !!opts.noCut; opts = { ...opts }; delete opts.noCut; // noCut — материал зала (этап 7): срез дома его не трогает
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, ...opts });
  m.shadowSide = THREE.DoubleSide;
  m.onBeforeCompile = (sh) => {
    patchCommon(sh, true);
    sh.vertexShader = 'varying vec3 vWPw;\nvarying float vSwy;\nvarying float vPat;\n' + sh.vertexShader.replace('#include <color_vertex>', `#include <color_vertex>
 vColor.rgb = pow(vColor.rgb, vec3(2.2));
 vGlow = aFx.x;
 vSwy = aFx.y < 0.9 ? aFx.y : 0.0; vPat = aFx.y < 0.9 ? 0.0 : floor((aFx.y * 255.0 - 232.0) / 4.0 + 0.5); // от 0,9 — не качка, а вид стены (этап 28, geom.js: PAT)
 vWPw = position;
#ifdef USE_INSTANCING
 vWPw = (instanceMatrix * vec4(position, 1.0)).xyz;
#endif
 vWPw = (modelMatrix * vec4(vWPw, 1.0)).xyz;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uNight;\nuniform float uHdr;\nuniform float uTime;\nuniform float uBill;\nvarying float vGlow;\nvarying float vSwy;\nvarying float vPat;\nvarying vec3 vWPw;\nuniform samplerCube uEnv; uniform vec4 uEnvK; float gWin = 0.0;')
      // листва вплотную к камере (этап 15, с этапа 21 — только ближе 1,6 м: то, что закрывает героя, тает в seePatch)
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
  if (vSwy > 0.0 && uBill > 0.5) { float dc = distance(vWPw, cameraPosition), kf = smoothstep(0.9, 1.6, dc);
    if (kf < 1.0 && fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715)))) > kf) discard; }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
  if (vGlow > 0.02) {
    float hk = 1.0 + (uHdr - 1.0) * uNight;
    if (vGlow < 0.26) { // окна: днём стекло, вечером тёплый свет
      vec3 wcol = vGlow < 0.075 ? vec3(1.0,0.78,0.42) : vGlow < 0.125 ? vec3(1.0,0.60,0.30) : vGlow < 0.175 ? vec3(1.0,0.64,0.62) : vGlow < 0.225 ? vec3(0.50,0.72,1.0) : vec3(1.0,0.86,0.55);
      // комнаты за окнами (этап 6): у каждого окна своя жизнь — где-то темно, где-то лампа у потолка, где-то мерцает телевизор, где-то жалюзи
      { vec3 cid = floor(vec3(vWPw.x / 2.3, vWPw.y / 3.1, vWPw.z / 2.3)); float rh = fract(sin(dot(cid, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
        float fy = fract(vWPw.y / 3.1), lamp = 0.55 + 0.45 * smoothstep(0.25, 0.8, fy), sofa = 1.0 - 0.5 * (1.0 - smoothstep(0.22, 0.34, fy));
        float blind = rh > 0.82 ? step(0.55, fy) * step(0.5, fract(fy * 16.0)) * 0.65 : 0.0;
        vec3 room = rh < 0.62 ? wcol : rh < 0.74 ? vec3(0.42, 0.66, 1.0) * (0.78 + 0.22 * sin(uTime * 6.3 + rh * 40.0)) : mix(wcol, vec3(1.0, 0.6, 0.58), 0.5);
        wcol = room * lamp * sofa * (1.0 - blind) * step(0.2, rh); }
      totalEmissiveRadiance += wcol * uNight * 0.95 * hk; diffuseColor.rgb *= (1.0 - 0.85*uNight); gWin = 1.0 - 0.75 * uNight;
    } else if (vGlow < 0.51) { totalEmissiveRadiance += vColor.rgb * ((vGlow-0.25)*4.0) * (0.3 + uNight) * 1.1 * hk; }
    else { totalEmissiveRadiance += vColor.rgb * ((vGlow-0.5)*2.0) * (0.5+0.8*uNight) * hk; }
  }`)
      // стёкла окон отражают панораму вокруг машины игрока (этап 13, envcube.js): небо и улицу, сильнее под острым углом взгляда;
      // вечером, когда окна светятся изнутри, отражение слабее
      .replace('#include <envmap_fragment>', `#include <envmap_fragment>
  if (gWin > 0.0 && uEnvK.x > 0.0) {
    vec3 wr = inverseTransformDirection(reflect(-geometryViewDir, geometryNormal), viewMatrix);
    vec3 we = textureLod(uEnv, wr, max(0.0, 1.2 - uEnvK.y)).rgb;
    if (uEnvK.z > 0.5) we *= mix(0.16, 1.0, smoothstep(-0.10, 0.08, wr.y));
    float wf = (0.14 + 0.86 * pow(1.0 - saturate(dot(geometryNormal, geometryViewDir)), 4.0)) * gWin * uEnvK.x;
    outgoingLight = mix(outgoingLight, we, wf * 0.85);
  }`);
    sh.uniforms.uEnv = U.uEnv; sh.uniforms.uEnvK = U.uEnvK; sh.uniforms.uBill = U.uBill;
    aoPatch(sh); lightPatch(sh); seePatch(sh, noCut);
    litPatch(sh, { rough: 0.82, spec: 0.9, sky: 0.7, detail: opts.transparent ? null : 'plaster', k: 1, mask: 'step(vSwy, 0.0001) * step(vGlow, 0.02)', leaf: 'step(0.0001, vSwy)', pat: true }); // этап 22
  };
  m.customProgramCacheKey = () => 'main28' + (opts.side || 0) + (opts.transparent ? 't' : '') + (noCut ? 'n' : '');
  return m;
}
export function makeDepth(noCut = false) {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide });
  m.onBeforeCompile = (sh) => { patchCommon(sh, true); if (!noCut) cutDepth(sh); };
  m.customProgramCacheKey = () => 'depthSway28' + (noCut ? 'n' : 'c');
  return m;
}
// срез зала в карте теней: невидимый дом не бросает тень на зал
export function cutDepth(sh) {
  sh.uniforms.uCutB = U.uCutB; sh.uniforms.uCutY = U.uCutY;
  sh.vertexShader = sh.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vSeeP;')
    .replace('#include <project_vertex>', `#include <project_vertex>
 { vec4 seW = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
 seW = instanceMatrix * seW;
#endif
 vSeeP = (modelMatrix * seW).xyz; }`);
  sh.fragmentShader = sh.fragmentShader
    .replace('#include <common>', '#include <common>' + CUTQ + '\nvarying vec3 vSeeP; uniform vec4 uCutB; uniform float uCutY;')
    .replace('void main() {', 'void main() {\n  ' + CUT_GLSL);
}
// текстурный материал с подкраской по вершинам (sRGB)
// wet: 1 — асфальт (в дождь темнеет, блестит, собираются лужи с рябью от капель), 2 — плитка (то же, слабее),
// 3 — песок, плоские крыши, доски: только темнеют и чуть блестят, луж и зеркала нет
export function makeTex(map, opts = {}) {
  const wet = opts.wet || 0, see = opts.see !== false, noCut = !!opts.noCut, walk = !!opts.walk; opts = { ...opts }; delete opts.walk; delete opts.wet; delete opts.see; delete opts.noCut; // see — «окно» к герою: плоские крыши и настилы сделаны из тех же материалов, что и земля
  const m = new THREE.MeshLambertMaterial({ map, vertexColors: true, ...opts });
  m.shadowSide = THREE.DoubleSide;
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <color_vertex>', '#include <color_vertex>\n vColor.rgb = pow(vColor.rgb, vec3(2.2));');
    if (!opts.transparent) aoPatch(sh);
    if (wet && !opts.transparent) wetPatch(sh, wet);
    lightPatch(sh); if (see) seePatch(sh, noCut, !opts.transparent && !opts.alphaTest);
    if (!opts.transparent) litPatch(sh, { rough: wet === 2 ? 0.55 : wet === 1 ? 0.7 : 0.85, spec: 1, sky: 1, detail: wet === 1 ? 'ground1' : wet === 2 ? 'ground2' : null, walk });
  };
  m.customProgramCacheKey = () => 'tex28' + (walk ? 'k' : '') + (opts.alphaTest || 0) + (opts.transparent ? 't' : '') + (opts.side || 0) + (wet ? 'w' + wet : '') + (see ? 's' : '') + (noCut ? 'n' : '');
  return m;
}
// Ореолы лицом к камере (этап 11.1): у вершин квадрата — середина aC и смещение угла aO (TBatch.glow). В классическом виде квадрат
// и так повёрнут к камере (uBill = 0); в других видах угол ставится по осям экрана: строки матрицы вида — «вправо» и «вверх» камеры.
// У вершин без смещения (aO = 0) ничего не меняется.
export function billPatch(m) {
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uBill = U.uBill;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 aC;\nattribute vec2 aO;\nuniform float uBill;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
  if (uBill > 0.5 && abs(aO.x) + abs(aO.y) > 0.0) {
    vec3 cr = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), cu = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
    transformed = aC + cr * aO.x + cu * aO.y;
  }`);
  };
  m.customProgramCacheKey = () => 'bill';
  return m;
}
// Прибавляющий слой (огни, блики), который не трогает альфу кадра: в ней лежит метка луж для отражений (post.js).
export function addKeepA(m) { m.blending = THREE.CustomBlending; m.blendEquation = THREE.AddEquation; m.blendSrc = THREE.SrcAlphaFactor; m.blendDst = THREE.OneFactor; m.blendSrcAlpha = THREE.ZeroFactor; m.blendDstAlpha = THREE.OneFactor; return m; }
// Трещины (недоделанное этапа 15 «Город вблизи»): асфальт трескается сеткой многоугольников (края ячеек Вороного, сдвинутые
// шумом) пятнами на ~15 % дорог, часть краёв цела; на тротуаре расколота каждая ~16-я плитка (плитки — 1 м, как в TEX.tile; трещина 2,2 см).
// Только вблизи: толщина трещины 1,5 см, где точка экрана крупнее 6 см — не рисуется (в классике почти не видно, от третьего
// лица и следом — видно). Хэш без синуса (ch1): у sin больших чисел на части видеокарт теряется точность. Вкл. с uWetQ > 0.5
// (средняя и высокая графика). crkPx — метров в точке экрана, считается до ветвлений (производные — только в общем потоке).
export const CRACK = { width: 0.015, tileW: 0.022, far: 0.06, near: 0.025, cell: 0.75, patch: [0.66, 0.76], tile: 0.06, dark: 0.6 };
const f3 = (x) => Number(x).toFixed(3);
const CRACK_HEAD = `
  float crkPx = length(fwidth(vAoP.xz)), crk = 0.0;
  if (uWetQ > 0.5 && vAoN > 0.9 && crkPx < ${f3(CRACK.far)}) {
    vec2 cp = vAoP.xz;`;
const CRACK_ASPHALT = `
    float mk = smoothstep(${f3(CRACK.patch[0])}, ${f3(CRACK.patch[1])}, cvn(cp * 0.04 + 31.0));
    if (mk > 0.0) {
      vec2 j = (vec2(cvn(cp * 5.0 + 2.0), cvn(cp * 5.0 + vec2(9.0, 1.0))) - 0.5) * 0.10 + (vec2(cvn(cp * 0.9 + vec2(0.0, 4.0)), cvn(cp * 0.9 + vec2(6.0, 0.0))) - 0.5) * 0.5;
      vec2 q = (cp + j) * ${f3(CRACK.cell)}, c = floor(q), f = q - c;
      float F1 = 9.0, F2 = 9.0;
      for (int i = -1; i <= 1; i++) for (int n = -1; n <= 1; n++) {
        vec2 o = vec2(float(i), float(n)), cc = c + o;
        float d = length(o + vec2(ch1(cc), ch1(cc + vec2(7.3, 3.1))) * 0.8 + 0.1 - f);
        if (d < F1) { F2 = F1; F1 = d; } else if (d < F2) F2 = d;
      }
      float e = (F2 - F1) / ${f3(CRACK.cell)}, g = crkPx * 1.5 + 1e-4;
      crk = clamp((${f3(CRACK.width * 0.5)} - e) / g + 0.5, 0.0, 1.0) * min(1.0, ${f3(CRACK.width)} / g) * mk * smoothstep(0.38, 0.52, cvn(cp * 0.7 + vec2(13.0, 2.0)));
    }`;
const CRACK_TILE = `
    vec2 c = floor(cp), f = cp - c;
    if (ch1(c + vec2(17.3, 5.1)) < ${f3(CRACK.tile)}) {
      bool vt = ch1(c + vec2(2.7, 9.4)) < 0.5;
      float u = vt ? f.y : f.x, v = vt ? f.x : f.y, a = ch1(c + vec2(1.1, 3.3)) * 0.8 + 0.1, b = ch1(c + vec2(4.4, 6.6)) * 0.8 + 0.1;
      float d = abs(v - mix(a, b, u) - (cvn(vec2(u * 9.0 + c.x * 3.0, c.y * 5.0)) - 0.5) * 0.06), g = crkPx * 0.85 + 1e-4;
      crk = clamp((${f3(CRACK.tileW * 0.5)} - d) / g + 0.5, 0.0, 1.0) * min(1.0, ${f3(CRACK.tileW)} / g);
      diffuseColor.rgb *= 1.0 - 0.03 * smoothstep(${f3(CRACK.far)}, ${f3(CRACK.near)}, crkPx);
    }`;
const CRACK_TAIL = `
    diffuseColor.rgb *= 1.0 - ${f3(CRACK.dark)} * crk * smoothstep(${f3(CRACK.far)}, ${f3(CRACK.near)}, crkPx);
  }`;
// Мокрая земля. В дождь поверхность темнеет и блестит, в пятнах шума (они растут с намоканием) стоят лужи, по ним расходятся
// кольца от капель. Место точки берётся из данных для затенения углов (vAoP — мир, vAoN — насколько поверхность горизонтальна).
// uWetQ: 0 — только потемнение и ровный блеск; 1 — лужи отражают небо (рисуется здесь же); 2 — лужи помечаются в альфе кадра,
// а отражения неба, домов, машин и огней добавляет сборка кадра (post.js); 3 — то же, плюс слабое зеркало на всей мокрой дороге.
function wetPatch(sh, kind) {
  sh.uniforms.uWet = U.uWet; sh.uniforms.uRain = U.uRain; sh.uniforms.uWetQ = U.uWetQ; sh.uniforms.uTime = U.uTime; sh.uniforms.uNight = U.uNight;
  const k = kind === 1 ? 1 : kind === 2 ? 0.8 : 0.7, plain = kind === 3;
  const crack = kind === 1 ? CRACK_ASPHALT : kind === 2 ? CRACK_TILE : '';
  sh.fragmentShader = sh.fragmentShader
    .replace('#include <common>', `#include <common>
uniform float uWet; uniform float uRain; uniform float uWetQ; uniform float uTime; uniform float uNight;
float wh1(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
float wvn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(wh1(i), wh1(i + vec2(1, 0)), f.x), mix(wh1(i + vec2(0, 1)), wh1(i + vec2(1, 1)), f.x), f.y); }
float ch1(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float cvn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(ch1(i), ch1(i + vec2(1, 0)), f.x), mix(ch1(i + vec2(0, 1)), ch1(i + vec2(1, 1)), f.x), f.y); }`)
    .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
  ${crack ? CRACK_HEAD + crack + CRACK_TAIL : ''}
  float wetM = 0.0;
  if (uWet > 0.003) {
    float w = uWet * step(0.9, vAoN) * ${k.toFixed(2)};
    vec3 sky = mix(mix(vec3(0.40, 0.40, 0.43), vec3(0.29, 0.35, 0.44), uRain), vec3(0.035, 0.026, 0.07), uNight);
    float pud = 0.0, rip = 0.0, film = 0.0;
    if (uWetQ > 0.5 && ${plain ? 'false' : 'true'}) {
      vec2 wp = vAoP.xz;
      pud = smoothstep(0.545, 0.62, wvn(wp * 0.19) * 0.66 + wvn(wp * 0.53 + 9.0) * 0.34 + (uWet - 1.0) * 0.3);
      film = 0.2 + 0.4 * wvn(wp * 2.3 + 4.0); // плёнка воды лежит неровно — зеркало на ней пятнами
      vec2 g = wp * 1.7, c = floor(g); float h = wh1(c), ph = uTime * (0.8 + 0.5 * h) + h * 7.0, tt = fract(ph), id = floor(ph);
      vec2 o = (vec2(wh1(c + id), wh1(c + id + 3.7)) - 0.5) * 0.3;
      rip = smoothstep(0.035, 0.0, abs(length(fract(g) - 0.5 - o) - tt * 0.33)) * (1.0 - tt) * (1.0 - tt) * step(wh1(c + id * 1.3 + 5.1), 0.6) * uRain;
    }
    diffuseColor.rgb *= 1.0 - (0.30 + 0.24 * pud) * w;
    totalEmissiveRadiance += sky * w * 0.09 * (1.0 - pud) + sky * rip * w * (0.22 + 0.9 * pud);
    if (uWetQ > 1.5) wetM = w * max(pud, uWetQ > 2.5 ? film : 0.0); else totalEmissiveRadiance += sky * w * 0.5 * pud;
    ${plain ? 'wetM = 0.0;' : ''}
  }`)
    .replace('#include <opaque_fragment>', '#include <opaque_fragment>\n  gl_FragColor.a = 1.0 - 0.8 * wetM;');
}

export function canvasTex(w, h, draw, repeat = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'); draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  t.anisotropy = 4;
  return t;
}

export const TEX = {};
export function makeTextures() {
  const R = rng(77);
  // плитка тротуара: 8×8 плиток на 8 м
  TEX.tile = canvasTex(512, 512, (g, w) => {
    g.fillStyle = '#d6c8c0'; g.fillRect(0, 0, w, w);
    const n = 8, s = w / n;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const v = 240 + R() * 15, k = R();
      g.fillStyle = `rgb(${v | 0},${(v * (0.955 + k * 0.045)) | 0},${(v * (0.93 + k * 0.07)) | 0})`;
      g.fillRect(i * s + 1.2, j * s + 1.2, s - 2.4, s - 2.4);
      if (R() < 0.1) { g.fillStyle = 'rgba(120,70,60,0.05)'; g.fillRect(i * s + 1.2, j * s + 1.2, s - 2.4, s - 2.4); }
    }
    for (let i = 0; i < 2600; i++) { g.fillStyle = R() < 0.5 ? 'rgba(90,50,50,0.07)' : 'rgba(255,255,255,0.10)'; g.fillRect(R() * w, R() * w, 1 + R() * 1.6, 1 + R() * 1.6); }
  });
  // плитка площадей: крупнее, со смещением рядов
  TEX.pave = canvasTex(512, 512, (g, w) => {
    g.fillStyle = '#cbbfb4'; g.fillRect(0, 0, w, w);
    const rows = 8, rh = w / rows;
    for (let j = 0; j < rows; j++) for (let i = -1; i < 4; i++) {
      const bw = w / 4, x = i * bw + (j % 2) * bw / 2;
      const v = 226 + R() * 28;
      g.fillStyle = `rgb(${v | 0},${(v * 0.975) | 0},${(v * 0.94) | 0})`;
      g.fillRect(x + 1.3, j * rh + 1.3, bw - 2.6, rh - 2.6);
    }
    for (let i = 0; i < 2200; i++) { g.fillStyle = R() < 0.5 ? 'rgba(90,60,50,0.06)' : 'rgba(255,255,255,0.09)'; g.fillRect(R() * w, R() * w, 1 + R() * 1.5, 1 + R() * 1.5); }
  });
  // асфальт: 12 м
  TEX.asphalt = canvasTex(512, 512, (g, w) => {
    g.fillStyle = '#d2cacc'; g.fillRect(0, 0, w, w);
    for (let i = 0; i < 26; i++) {
      const x = R() * w, y = R() * w, r = 40 + R() * 90;
      for (const [ox, oy] of [[0, 0], [w, 0], [-w, 0], [0, w], [0, -w]]) {
        const gr = g.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r);
        const d = R() < 0.5;
        gr.addColorStop(0, d ? 'rgba(60,40,50,0.06)' : 'rgba(255,245,240,0.07)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = gr; g.fillRect(x + ox - r, y + oy - r, r * 2, r * 2);
      }
    }
    for (let i = 0; i < 9000; i++) { const d = R(); g.fillStyle = d < 0.45 ? 'rgba(50,30,40,0.16)' : d < 0.9 ? 'rgba(255,250,245,0.16)' : 'rgba(255,220,190,0.3)'; const s = 0.8 + R() * 1.5; g.fillRect(R() * w, R() * w, s, s); }
  });
  // зерно: трава, песок, гравий на крышах
  TEX.grain = canvasTex(256, 256, (g, w) => {
    g.fillStyle = '#e4e4e4'; g.fillRect(0, 0, w, w);
    for (let i = 0; i < 5200; i++) { const d = R(); g.fillStyle = d < 0.5 ? 'rgba(40,40,40,0.13)' : 'rgba(255,255,255,0.20)'; const s = 0.8 + R() * 1.8; g.fillRect(R() * w, R() * w, s, s); }
  });
  // трава: мазки
  TEX.grass = canvasTex(256, 256, (g, w) => {
    g.fillStyle = '#dcdcdc'; g.fillRect(0, 0, w, w);
    for (let i = 0; i < 2600; i++) {
      const x = R() * w, y = R() * w, l = 3 + R() * 6, d = R();
      g.strokeStyle = d < 0.5 ? 'rgba(30,60,30,0.16)' : 'rgba(255,255,220,0.22)'; g.lineWidth = 1 + R();
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + (R() - 0.5) * 3, y - l); g.stroke();
    }
  });
  // черепица: 2.4 м, 6 рядов
  TEX.roof = canvasTex(256, 256, (g, w) => {
    const rows = 6, rh = w / rows, cols = 8, cw = w / cols;
    for (let j = 0; j < rows; j++) {
      for (let i = -1; i < cols + 1; i++) {
        const x = i * cw + (j % 2) * cw / 2, y = j * rh;
        const v = 205 + R() * 50;
        const gr = g.createLinearGradient(0, y, 0, y + rh);
        gr.addColorStop(0, `rgb(${v | 0},${v | 0},${v | 0})`); gr.addColorStop(0.75, `rgb(${(v * 0.9) | 0},${(v * 0.88) | 0},${(v * 0.88) | 0})`); gr.addColorStop(1, `rgb(${(v * 0.62) | 0},${(v * 0.58) | 0},${(v * 0.6) | 0})`);
        g.fillStyle = gr; g.fillRect(x, y, cw, rh);
        const g2 = g.createLinearGradient(x, 0, x + cw, 0);
        g2.addColorStop(0, 'rgba(60,30,30,0.35)'); g2.addColorStop(0.12, 'rgba(60,30,30,0)'); g2.addColorStop(0.5, 'rgba(255,255,255,0.14)'); g2.addColorStop(0.88, 'rgba(60,30,30,0)'); g2.addColorStop(1, 'rgba(60,30,30,0.35)');
        g.fillStyle = g2; g.fillRect(x, y, cw, rh);
      }
    }
  });
  TEX.roof.anisotropy = 8;
  // доски
  TEX.wood = canvasTex(256, 256, (g, w) => {
    const n = 8, s = w / n;
    for (let i = 0; i < n; i++) {
      const v = 200 + R() * 50;
      g.fillStyle = `rgb(${v | 0},${(v * 0.96) | 0},${(v * 0.9) | 0})`; g.fillRect(0, i * s, w, s);
      g.fillStyle = 'rgba(60,35,25,0.5)'; g.fillRect(0, i * s, w, 1.6);
      for (let k = 0; k < 16; k++) { g.fillStyle = 'rgba(70,40,30,0.10)'; g.fillRect(R() * w, i * s + R() * s, 20 + R() * 60, 1); }
      const jx = R() * w; g.fillStyle = 'rgba(60,35,25,0.45)'; g.fillRect(jx, i * s, 1.6, s);
      g.fillStyle = 'rgba(40,25,20,0.5)'; g.beginPath(); g.arc(jx + 5, i * s + s / 2, 1.5, 0, 7); g.arc(jx - 5, i * s + s / 2, 1.5, 0, 7); g.fill();
    }
  });
  // свет фар на дороге (у машины — сверху): веер расширяется и гаснет вдаль, края мягкие; ярче всего — в паре метров перед бампером,
  // где сходятся пятна двух фар
  TEX.beam = canvasTex(128, 256, (g, w, h) => {
    const im = g.createImageData(w, h), d = im.data;
    for (let y = 0; y < h; y++) {
      const v = (y + 0.5) / h, half = 0.34 + 0.66 * Math.pow(v, 0.62), r0 = Math.min(1, v / 0.17);
      const along = r0 * r0 * (3 - 2 * r0) * Math.pow(1 - v, 1.7) * (0.55 + 0.75 * Math.exp(-Math.pow((v - 0.24) / 0.17, 2))); // этап 22: без жёсткого края у бампера и по бокам
      for (let x = 0; x < w; x++) {
        const u = (x + 0.5) / w * 2 - 1, a = Math.abs(u) / half;
        const lobes = 1 + 0.35 * Math.exp(-Math.pow((Math.abs(u) - 0.22 * (1 - v)) / (0.1 + 0.3 * v), 2)) * (1 - v); // два пятна у бампера сливаются вдали
        const across = a >= 1 ? 0 : Math.exp(-a * a * 2.0) * Math.pow(1 - a, 0.7);
        const i = (y * w + x) * 4; d[i] = 255; d[i + 1] = 238; d[i + 2] = 206; d[i + 3] = Math.round(Math.min(1, along * across * lobes) * 255);
      }
    }
    g.putImageData(im, 0, 0);
  }, false);
  return TEX;
}

// ---------- атлас вывесок, декалей и неона ----------
export class Atlas {
  // width × height: в WebGL2 у текстуры любой высоты есть мипмапы, поэтому атлас растёт вниз, не вчетверо
  constructor(size = 2048, height = size) {
    this.size = size; this.height = height;
    this.canvas = document.createElement('canvas'); this.canvas.width = size; this.canvas.height = height;
    this.g = this.canvas.getContext('2d');
    this.y = 4; this.shelves = []; this.lost = 0; // полки: { x, y, h } — вывески раскладываются по полкам своей высоты; lost — сколько не поместилось
    this.tex = new THREE.CanvasTexture(this.canvas);
    this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.anisotropy = 4;
    this.tex.generateMipmaps = true; this.tex.minFilter = THREE.LinearMipmapLinearFilter;
  }
  // место под картинку w × h: на полку чуть выше неё (не больше чем на четверть), иначе — новая полка ниже; места нет — на любую полку повыше.
  // Раньше полка была одна на ряд и брала высоту самой высокой вывески: под низкими оставались пустоты, и атлас переполнялся
  add(w, h, draw) {
    w = Math.ceil(w); h = Math.ceil(h);
    const pad = 6, S = this.size, SH = this.height, fits = (s, k) => s.h >= h && s.h <= h * k + 4 && s.x + w + pad <= S;
    let sh = null;
    for (const s of this.shelves) if (fits(s, 1.25) && (!sh || s.h < sh.h)) sh = s;
    if (!sh && this.y + h + pad <= SH && w + 4 + pad <= S) { sh = { x: 4, y: this.y, h }; this.shelves.push(sh); this.y += h + pad; }
    if (!sh) for (const s of this.shelves) if (fits(s, 1e9) && (!sh || s.h < sh.h)) sh = s;
    if (!sh) { this.lost++; console.warn('Атлас переполнен'); return { u0: 0, v0: 0, u1: 0.01, v1: 0.01, w, h, asp: w / h }; }
    const x = sh.x, y = sh.y, g = this.g; sh.x += w + pad;
    g.save(); g.translate(x, y); g.beginPath(); g.rect(0, 0, w, h); g.clip(); draw(g, w, h); g.restore();
    const r = { u0: x / S, u1: (x + w) / S, v1: 1 - y / SH, v0: 1 - (y + h) / SH, w, h, asp: w / h };
    this.tex.needsUpdate = true;
    return r;
  }
  // надпись на плашке
  board(text, o = {}) {
    text = tr(text); // английский (этап 11.3): вывески — на языке игры
    const px = o.px || 56, font = `${o.weight || 700} ${px}px ${o.font || 'Oswald'}`;
    const g = this.g; g.font = font;
    const ls = o.ls || 0;
    const tw = g.measureText(text).width + ls * text.length;
    const padX = o.padX !== undefined ? o.padX : px * 0.45, padY = o.padY !== undefined ? o.padY : px * 0.22;
    const w = tw + padX * 2, h = px * 1.12 + padY * 2;
    return this.add(w, h, (g, w, h) => {
      if (o.bg) { g.fillStyle = o.bg; rr(g, 0, 0, w, h, o.radius || 0); g.fill(); }
      if (o.border) { g.strokeStyle = o.border; g.lineWidth = o.bw || 5; rr(g, (o.bw || 5) / 2 + 2, (o.bw || 5) / 2 + 2, w - (o.bw || 5) - 4, h - (o.bw || 5) - 4, Math.max(0, (o.radius || 0) - 3)); g.stroke(); }
      g.font = font; g.textBaseline = 'middle'; g.textAlign = 'left';
      if (ls) try { g.letterSpacing = ls + 'px'; } catch (e) { /* нет поддержки */ }
      if (o.shadow) { g.fillStyle = o.shadow; g.fillText(text, padX + px * 0.05, h / 2 + px * 0.09); }
      if (o.stroke) { g.strokeStyle = o.stroke; g.lineWidth = o.sw || px * 0.12; g.lineJoin = 'round'; g.strokeText(text, padX, h / 2 + px * 0.04); }
      g.fillStyle = o.fg || '#fff'; g.fillText(text, padX, h / 2 + px * 0.04);
      if (ls) try { g.letterSpacing = '0px'; } catch (e) { /* */ }
    });
  }
  // неоновая надпись: возвращает { core, glow }
  neon(text, o = {}) {
    text = tr(text);
    const px = o.px || 90, font = `${o.weight || 400} ${px}px ${o.font || 'Pacifico'}`;
    const g = this.g; g.font = font;
    const ls = o.ls || 0;
    const tw = g.measureText(text).width + ls * text.length, pad = px * (o.pad !== undefined ? o.pad : 0.55);
    const w = tw + pad * 2, h = px * 1.3 + pad * 2;
    const color = o.color || '#ff5fa2';
    const drawT = (g, glow) => {
      g.font = font; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.lineCap = 'round';
      if (ls) try { g.letterSpacing = ls + 'px'; } catch (e) { /* */ }
      if (glow) {
        g.shadowColor = color; g.shadowBlur = px * 0.42; g.strokeStyle = color; g.lineWidth = px * 0.16;
        g.strokeText(text, pad, h / 2); g.strokeText(text, pad, h / 2);
        g.shadowBlur = 0;
      } else {
        g.strokeStyle = color; g.lineWidth = o.tube || px * 0.11; g.strokeText(text, pad, h / 2);
        g.strokeStyle = 'rgba(255,255,255,0.85)'; g.lineWidth = (o.tube || px * 0.11) * 0.36; g.strokeText(text, pad, h / 2);
        if (o.fill) { g.fillStyle = o.fill; g.fillText(text, pad, h / 2); }
      }
      if (ls) try { g.letterSpacing = '0px'; } catch (e) { /* */ }
    };
    const core = this.add(w, h, g => drawT(g, false));
    const glow = this.add(w * 0.5, h * 0.5, g => { g.scale(0.5, 0.5); drawT(g, true); });
    return { core, glow, asp: w / h, color };
  }
  // неоновый рисунок по контуру: draw(g) рисует path в координатах w×h
  neonShape(w, h, color, path, tube = 9) {
    const core = this.add(w, h, g => {
      g.lineJoin = 'round'; g.lineCap = 'round';
      g.strokeStyle = color; g.lineWidth = tube; path(g); g.stroke();
      g.strokeStyle = 'rgba(255,255,255,0.85)'; g.lineWidth = tube * 0.36; path(g); g.stroke();
    });
    const glow = this.add(w * 0.5, h * 0.5, g => {
      g.scale(0.5, 0.5); g.lineJoin = 'round'; g.lineCap = 'round';
      g.shadowColor = color; g.shadowBlur = tube * 3.6; g.strokeStyle = color; g.lineWidth = tube * 1.5; path(g); g.stroke(); path(g); g.stroke();
    });
    return { core, glow, asp: w / h };
  }
}
export function rr(g, x, y, w, h, r) {
  g.beginPath();
  if (r <= 0) { g.rect(x, y, w, h); return; }
  r = Math.min(r, w / 2, h / 2);
  g.moveTo(x + r, y); g.lineTo(x + w - r, y); g.quadraticCurveTo(x + w, y, x + w, y + r); g.lineTo(x + w, y + h - r); g.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  g.lineTo(x + r, y + h); g.quadraticCurveTo(x, y + h, x, y + h - r); g.lineTo(x, y + r); g.quadraticCurveTo(x, y, x + r, y); g.closePath();
}

// полоса отражения огня в мокром асфальте: длинное мягкое пятно, неровное, как блик на шероховатой дороге
export function streakTexture() {
  const R = rng(5);
  return canvasTex(64, 256, (g, w, h) => {
    const im = g.createImageData(w, h), d = im.data, rowN = Array.from({ length: h }, () => R());
    for (let y = 0; y < h; y++) {
      const v = (y + 0.5) / h * 2 - 1, row = 0.86 + 0.14 * (rowN[y] + rowN[Math.max(0, y - 1)] + rowN[Math.min(h - 1, y + 1)] + rowN[Math.max(0, y - 2)] + rowN[Math.min(h - 1, y + 2)]) / 5; // вдоль полосы: ярче всего в середине
      const along = Math.exp(-v * v * 3.2) * (1 - Math.pow(Math.abs(v), 6));
      for (let x = 0; x < w; x++) {
        const u = (x + 0.5) / w * 2 - 1, across = Math.exp(-u * u * 4.5) * (1 - Math.pow(Math.abs(u), 6));
        const a = Math.max(0, along * across * row * (0.86 + 0.14 * R()));
        const i = (y * w + x) * 4; d[i] = d[i + 1] = d[i + 2] = 255; d[i + 3] = Math.round(a * 255);
      }
    }
    g.putImageData(im, 0, 0);
  }, false);
}
// радиальное пятно света (для ореолов и пятен на земле)
export function glowTexture() {
  return canvasTex(128, 128, (g, w) => {
    const gr = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,255,255,0.55)'); gr.addColorStop(0.6, 'rgba(255,255,255,0.14)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, w, w);
  }, false);
}
