// Материал вблизи (этап 22): блик солнца и отражение неба по шероховатости, мелкий рельеф, штукатурка, зерно асфальта, отсвет от земли.
// Раньше у города, людей и предметов был один рассеянный свет (Ламберт): всё выглядело матовой пластмассой. Здесь к нему
// прибавляется зеркальная часть (GGX) от солнца и небо под скользящим углом, а в видах с перспективой — рельеф вблизи камеры.
import * as THREE from 'three';
import { U } from './gfx.js';

// uSkyZ, uSkyH — небо в зените и у горизонта (линейные, ставит engine.setNight); uBnc — свет солнца, отражённый от земли на стены и снизу;
// uLitK = (сила блеска, подробный рельеф: 0 — нет, 1 — есть; до скольких метров; влажность воздуха не используется)
// (сами значения заведены в gfx.js: этот файл загружается раньше него)

const HEAD = `
uniform vec3 uSunL; uniform vec3 uSkyZ; uniform vec3 uSkyH; uniform vec3 uBnc; uniform vec4 uLitK; uniform float uLitP; varying vec3 vLitP;
vec3 gLitS = vec3(0.0); float gLitR = 0.8; float gLitF = 1.0;
float lh3(vec3 p){ p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
float ln3(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(mix(lh3(i), lh3(i + vec3(1,0,0)), f.x), mix(lh3(i + vec3(0,1,0)), lh3(i + vec3(1,1,0)), f.x), f.y), mix(mix(lh3(i + vec3(0,0,1)), lh3(i + vec3(1,0,1)), f.x), mix(lh3(i + vec3(0,1,1)), lh3(i + vec3(1,1,1)), f.x), f.y), f.z); }
float lh2(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float ln2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(lh2(i), lh2(i + vec2(1,0)), f.x), mix(lh2(i + vec2(0,1)), lh2(i + vec2(1,1)), f.x), f.y); }
vec3 litSky(vec3 r){ return mix(uSkyH, uSkyZ, smoothstep(0.0, 0.62, r.y)) * smoothstep(-0.35, 0.05, r.y); }
// нормаль по высоте рельефа h (метры) в этой точке экрана
vec3 litBump(vec3 P, vec3 N, float h){ vec3 sx = dFdx(P), sy = dFdy(P), r1 = cross(sy, N), r2 = cross(N, sx); float det = dot(sx, r1); vec3 g = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2); return normalize(abs(det) * N - g); }
`;
// штукатурка и камень стен: крупные неровности тона, подтёки сверху вниз, грязь у земли, мелкое зерно; только стены и только вблизи
const PLASTER = (k) => `
  { vec3 lWN = inverseTransformDirection(normal, viewMatrix); float lD = distance(vLitP, cameraPosition), lF = (1.0 - smoothstep(uLitK.z * 0.45, uLitK.z, lD)) * uLitK.y * uLitP * LIT_MASK;
    if (lF > 0.01) {
      vec3 lp = vLitP; float side = abs(lWN.x) > abs(lWN.z) ? lp.z : lp.x, wall = 1.0 - smoothstep(0.35, 0.7, abs(lWN.y));
      float px = length(fwidth(lp)), nr = 1.0 - smoothstep(0.012, 0.05, px);
      float a = ln3(lp * 0.55), b = ln3(lp * 2.7 + 7.0), c = ln3(lp * 19.0), e = nr > 0.01 ? ln3(lp * 61.0) : 0.5;
      float run = ln2(vec2(side * 3.1, lp.y * 0.16 + 3.0)) * ln2(vec2(side * 9.0, lp.y * 0.4)); // подтёки
      float dirt = (1.0 - smoothstep(0.0, 1.1, lp.y - 0.12 - 0.5 * b)) * wall;
      float t = 1.0 + ((a - 0.5) * 0.17 + (b - 0.5) * 0.12 + (c - 0.5) * 0.07 + (e - 0.5) * 0.07 * nr - smoothstep(0.3, 0.62, run) * 0.13 * wall) * ${k.toFixed(2)};
      diffuseColor.rgb *= mix(vec3(1.0), vec3(t) * mix(vec3(1.0), vec3(0.72, 0.66, 0.62), dirt * 0.55 * ${k.toFixed(2)}), lF);
      if (nr > 0.01) normal = normalize(mix(normal, litBump(-vViewPosition, normal, ((c - 0.5) * 0.010 + (e - 0.5) * 0.0035) * ${k.toFixed(2)} * lF), 0.85 * nr * lF));
      gLitR = clamp(gLitR + (b - 0.5) * 0.12, 0.2, 1.0);
    } }`;
// земля: зерно асфальта и камня, пятна и заплатки, швы темнее; рельеф — из яркости самой текстуры и зерна
const GROUND = (kind) => `
  { float lD = distance(vLitP, cameraPosition), lF = (1.0 - smoothstep(uLitK.z * 0.5, uLitK.z * 1.3, lD)) * uLitK.y * uLitP;
    if (lF > 0.01) {
      vec2 lp = vLitP.xz; float px = max(length(dFdx(lp)), length(dFdy(lp))), n1 = 1.0 - smoothstep(0.02, 0.07, px), n2 = 1.0 - smoothstep(0.007, 0.022, px);
      float a = ln2(lp * 0.23), b = ln2(lp * 1.3 + 5.0), c = n1 > 0.01 ? ln2(lp * 21.0) : 0.5, e = n2 > 0.01 ? ln2(lp * 74.0) : 0.5;
      float lum = dot(texture2D(map, vMapUv).rgb, vec3(0.333));
      ${kind === 1 ? `float stone = smoothstep(0.62, 0.86, e) * n2; // светлая щебёнка в битуме
      float wear = smoothstep(0.55, 0.8, a) * 0.10 - smoothstep(0.62, 0.78, b) * smoothstep(0.4, 0.7, a) * 0.13;
      diffuseColor.rgb *= mix(vec3(1.0), vec3(1.0 + wear + (c - 0.5) * 0.20 * n1 + (e - 0.5) * 0.30 * n2) + stone * vec3(0.30, 0.27, 0.25), lF);
      float hgt = (c - 0.5) * 0.006 * n1 + (e - 0.5) * 0.005 * n2; gLitR = 0.62 + 0.2 * b;`
    : `float tone = lh2(floor(lp) + 3.7); // плиты немного разного тона
      diffuseColor.rgb *= mix(vec3(1.0), (0.93 + 0.12 * tone) * vec3(1.0 + (a - 0.5) * 0.14 + (b - 0.5) * 0.10 + (c - 0.5) * 0.10 * n1 + (e - 0.5) * 0.12 * n2) * mix(vec3(1.0), vec3(0.80, 0.77, 0.76), smoothstep(0.58, 0.85, b) * 0.5), lF);
      float hgt = (lum - 0.8) * 0.02 + (c - 0.5) * 0.003 * n1 + (e - 0.5) * 0.0025 * n2; gLitR = 0.46 + 0.22 * b + 0.12 * tone;`}
      normal = normalize(mix(normal, litBump(-vViewPosition, normal, hgt), 0.8 * max(n1, n2) * lF));
    } }`;
/** Дополнить шейдер Ламберта. o: rough — шероховатость 0,2…1; spec — сила блика; sky — сила отражения неба; rim — контровой свет (люди);
 *  detail: 'plaster' | 'ground1' | 'ground2' | null; k — сила штукатурки; mask — выражение: где деталь есть (например, не листва и не окна) */
export function litPatch(sh, o = {}) {
  const { rough = 0.8, spec = 1, sky = 1, rim = 0, detail = null, k = 1, mask = '1.0', leaf = '0.0' } = o;
  sh.uniforms.uSunL = U.uSunW; sh.uniforms.uSkyZ = U.uSkyZ; sh.uniforms.uSkyH = U.uSkyH; sh.uniforms.uBnc = U.uBnc; sh.uniforms.uLitK = U.uLitK; sh.uniforms.uLitP = U.uBill;
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vLitP;').replace('#include <project_vertex>', `#include <project_vertex>
 { vec4 liW = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
 liW = instanceMatrix * liW;
#endif
 vLitP = (modelMatrix * liW).xyz; }`);
  const det = detail === 'plaster' ? PLASTER(k).replace('LIT_MASK', `(${mask})`) : detail === 'ground1' ? GROUND(1) : detail === 'ground2' ? GROUND(2) : '';
  sh.fragmentShader = sh.fragmentShader
    .replace('#include <common>', '#include <common>' + HEAD)
    .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n  gLitR = ${rough.toFixed(2)};${det}
  { vec3 lnx = dFdx(normal), lny = dFdy(normal); gLitR = min(1.0, sqrt(gLitR * gLitR + min(0.5 * (dot(lnx, lnx) + dot(lny, lny)), 0.25))); } // блик не мерцает на мелких изгибах`)
    .replace('#include <lights_lambert_pars_fragment>', `#include <lights_lambert_pars_fragment>
// блик солнца: GGX с шероховатостью gLitR; тень уже учтена в цвете света
void RE_Direct_Lit( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in LambertMaterial material, inout ReflectedLight reflectedLight ) {
  RE_Direct_Lambert( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
  if (uLitK.x > 0.0 && dot(directLight.direction, normalize((viewMatrix * vec4(uSunL, 0.0)).xyz)) > 0.99) {
    vec3 hv = normalize(directLight.direction + geometryViewDir); float nl = saturate(dot(geometryNormal, directLight.direction)), nv = max(saturate(dot(geometryNormal, geometryViewDir)), 0.05), nh = saturate(dot(geometryNormal, hv)), vh = saturate(dot(geometryViewDir, hv));
    float a = gLitR * gLitR, a2 = a * a, q = nh * nh * (a2 - 1.0) + 1.0, D = a2 / (PI * q * q), kk = (gLitR + 1.0) * (gLitR + 1.0) * 0.125, V = 0.25 / ((nl * (1.0 - kk) + kk) * (nv * (1.0 - kk) + kk)), F = 0.04 + 0.96 * pow(1.0 - vh, 5.0);
    gLitS += directLight.color * min(D * V * F, 6.0) * nl * ${spec.toFixed(2)} * (isOrthographic ? 0.35 : 1.0);
    // листва на просвет: солнце сзади светит сквозь лист
    float lf = ${leaf}; if (lf > 0.0) gLitS += directLight.color * material.diffuseColor * vec3(1.05, 1.15, 0.55) * pow(saturate(-dot(geometryViewDir, directLight.direction) * 0.5 + 0.5), 3.0) * 0.30 * lf;
  }
}
#undef RE_Direct
#define RE_Direct RE_Direct_Lit`)
    .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
  { vec3 lN = inverseTransformDirection(normal, viewMatrix); reflectedLight.indirectDiffuse += uBnc * (0.5 - 0.5 * lN.y) * exp(-max(vLitP.y, 0.0) * 0.16) * BRDF_Lambert(material.diffuseColor); }`)
    .replace('#include <opaque_fragment>', `
  if (uLitK.x > 0.0) {
    float lnv = saturate(dot(geometryNormal, geometryViewDir)); vec3 lR = inverseTransformDirection(reflect(-geometryViewDir, geometryNormal), viewMatrix);
    float lfr = pow(1.0 - lnv, 5.0) * (1.0 - gLitR * 0.72) * ${sky.toFixed(2)} * (isOrthographic ? 0.0 : 1.0);
    outgoingLight = mix(outgoingLight, litSky(lR), saturate(lfr * 0.8 * gLitF)) + gLitS * uLitK.x;
    ${rim > 0 ? `{ vec3 lWN = inverseTransformDirection(geometryNormal, viewMatrix); outgoingLight += (diffuseColor.rgb * 0.7 + 0.12) * litSky(normalize(lWN + vec3(0.0, 0.35, 0.0))) * pow(1.0 - lnv, 3.0) * ${rim.toFixed(2)} * (isOrthographic ? 0.5 : 1.0); }` : ''}
  }
  #include <opaque_fragment>`);
}
