// Обработка кадра: настоящее свечение ярких огней, мягкое плечо у пересвета, закатные цвета, затемнение по краям.
// Сцена рисуется в буфер с запасом по яркости (огни там ярче белого), из него берётся свечение и собирается итог.
import * as THREE from 'three';
import { U } from './gfx.js';

const VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const HEAD = 'precision highp float; varying vec2 vUv; uniform sampler2D tSrc; uniform vec2 uTexel; vec3 s(vec2 o){ return texture2D(tSrc, vUv + o * uTexel).rgb; }\n';
// первый шаг: уменьшить вдвое и оставить только то, что ярче порога (огни, неон, фары)
const FS_PRE = HEAD + `uniform float uThr; uniform float uKnee;
void main(){
  vec3 c = (s(vec2(-1.0,-1.0)) + s(vec2(1.0,-1.0)) + s(vec2(-1.0,1.0)) + s(vec2(1.0,1.0))) * 0.25;
  c = min(c, vec3(24.0));
  float br = max(c.r, max(c.g, c.b));
  float soft = clamp(br - uThr + uKnee, 0.0, 2.0 * uKnee); soft = soft * soft / (4.0 * uKnee + 1e-4);
  c *= max(soft, br - uThr) / max(br, 1e-4);
  gl_FragColor = vec4(c, 1.0);
}`;
// уменьшение и увеличение «двойным фильтром»: широкое мягкое пятно за малое число выборок
const FS_DOWN = HEAD + 'void main(){ vec3 c = texture2D(tSrc, vUv).rgb * 4.0 + s(vec2(-1.0,-1.0)) + s(vec2(1.0,-1.0)) + s(vec2(-1.0,1.0)) + s(vec2(1.0,1.0)); gl_FragColor = vec4(c * 0.125, 1.0); }';
const FS_UP = HEAD + `uniform float uGain;
void main(){
  vec3 c = s(vec2(-2.0,0.0)) + s(vec2(2.0,0.0)) + s(vec2(0.0,-2.0)) + s(vec2(0.0,2.0)) + (s(vec2(-1.0,1.0)) + s(vec2(1.0,1.0)) + s(vec2(-1.0,-1.0)) + s(vec2(1.0,-1.0))) * 2.0;
  gl_FragColor = vec4(c * (uGain / 12.0), 1.0);
}`;
// Затенение в углах (этап 13.2). Считается по глубине готового кадра в половинном размере: вокруг точки по спирали берётся
// до 12 соседних точек; те, что выступают над её поверхностью ближе радиуса, заслоняют ей небо. Так темнеют стыки стен
// с землёй и между собой, места под навесами и балконами, колёсные арки и зазоры машин, земля у ног людей и у стволов пальм —
// и у того, что движется, чего запечённая карта высот (ao.js) не знает. Нормаль поверхности — из той же глубины.
// uPr: из точки экрана в пространство камеры (1/P00, 1/P11, сдвиг x, сдвиг y); uCz: ближняя и дальняя плоскости, 1 — камера
// с перспективой, 1/(дальняя − ближняя); uK: радиус в метрах, сила, число выборок, наибольший радиус в долях высоты кадра.
// В буфере: R — затенение (1 — открыто), GBA — расстояние от камеры, упакованное в 24 бита (нужно размытию и сборке кадра).
const AO_LIB = `uniform vec4 uCz;
float lz(float d){ return uCz.z > 0.5 ? uCz.x * uCz.y / (uCz.y - d * (uCz.y - uCz.x)) : uCz.x + d * (uCz.y - uCz.x); }
float up(vec3 e){ return dot(e, vec3(1.0, 1.0 / 255.0, 1.0 / 65025.0)); }
`;
const FS_AO = `precision highp float; varying vec2 vUv; uniform sampler2D tDepth; uniform vec2 uTexel; uniform vec4 uPr; uniform vec4 uK;
${AO_LIB}
vec3 vp(vec2 uv){ uv = (floor(uv / uTexel) + 0.5) * uTexel; float z = lz(texture2D(tDepth, uv).r); // точно в середину точки кадра: глубина берётся без сглаживания, и место должно быть её же — иначе ровная наклонная плоскость «заслоняет» сама себя
  return vec3((uv * 2.0 - 1.0 + uPr.zw) * uPr.xy * (uCz.z > 0.5 ? z : 1.0), -z); }
vec3 pk(float v){ vec3 e = fract(clamp(v, 0.0, 0.999999) * vec3(1.0, 255.0, 65025.0)); e.xy -= e.yz / 255.0; return e; }
void main(){
  vec2 uv = vUv - 0.5 * uTexel; // середина точки полного кадра, а не стык четырёх
  if (texture2D(tDepth, uv).r > 0.99999) { gl_FragColor = vec4(1.0); return; } // небо
  vec3 P = vp(uv);
  // нормаль: из двух соседей по каждой оси берётся тот, что ближе по глубине, — на краю предмета не цепляется чужая поверхность
  vec3 xa = vp(uv + vec2(uTexel.x, 0.0)) - P, xb = P - vp(uv - vec2(uTexel.x, 0.0)), ya = vp(uv + vec2(0.0, uTexel.y)) - P, yb = P - vp(uv - vec2(0.0, uTexel.y));
  vec3 N = normalize(cross(abs(xa.z) < abs(xb.z) ? xa : xb, abs(ya.z) < abs(yb.z) ? ya : yb));
  float zc = -P.z, pers = uCz.z > 0.5 ? 1.0 : 0.0;
  vec2 ruv = uK.x * 0.5 / uPr.xy / (pers > 0.5 ? zc : 1.0); // радиус на экране
  float cap = min(1.0, uK.w / max(ruv.y, 1e-6)), R = uK.x * cap, ao = 1.0; ruv *= cap; // у самой камеры радиус ограничен — иначе выборки разлетаются по всему кадру
  if (ruv.y > 2.0 * uTexel.y) {
    float R2 = R * R, bias = pers > 0.5 ? 0.025 + 0.003 * zc : 0.03, sum = 0.0;
    float rot = 6.2831853 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))); // свой поворот спирали у каждой точки: полосы превращаются в зерно, зерно уберёт размытие
    for (int i = 0; i < 12; i++) {
      if (float(i) >= uK.z) break;
      float a = (float(i) + 0.5) / uK.z, th = rot + a * 31.415927; // пять витков
      vec3 v = vp(uv + vec2(cos(th), sin(th)) * a * ruv) - P;
      float vv = dot(v, v), f = max(R2 - vv, 0.0);
      sum += f * f * f * max((dot(v, N) - bias) / (vv + 0.01), 0.0);
    }
    ao = max(pers > 0.5 ? 0.42 : 0.0, 1.0 - sum * uK.y * 5.0 / (R2 * R2 * R2 * uK.z)); // в видах с перспективой щель не чернеет до пунктира (этап 23)
    if (pers > 0.5) ao = mix(ao, 1.0, smoothstep(70.0, 130.0, zc)); // вдали — дымка, затенение там только грязнит
  }
  gl_FragColor = vec4(ao, pk((zc - uCz.x) * uCz.w));
}`;
// размытие затенения вдоль одной оси; сосед с другой глубиной (за краем предмета) в счёт не идёт. uTol: допуск по глубине, м (постоянный и на метр расстояния)
const FS_AOB = `precision highp float; varying vec2 vUv; uniform sampler2D tSrc; uniform vec2 uDir; uniform vec2 uTol;
${AO_LIB}
float w = 0.2, s = 0.0, v = 0.0, tol = 1.0;
void tap(float o, float g){ vec4 t = texture2D(tSrc, vUv + uDir * o); float q = g * max(0.0, 1.0 - abs(up(t.gba) - v) / (tol * abs(o))); s += t.r * q; w += q; }
void main(){
  vec4 c = texture2D(tSrc, vUv); v = up(c.gba);
  if (v > 0.9999) { gl_FragColor = c; return; }
  tol = (uTol.x + uTol.y * (uCz.x + v / uCz.w)) * uCz.w; s = c.r * 0.2;
  tap(-1.0, 0.176); tap(1.0, 0.176); tap(-2.0, 0.121); tap(2.0, 0.121); tap(-3.0, 0.065); tap(3.0, 0.065);
  gl_FragColor = vec4(s / w, c.gba);
}`;
// сборка кадра
const FS_OUT = `precision highp float; varying vec2 vUv;
uniform sampler2D tScene; uniform sampler2D tBloom; uniform float uBloom; uniform float uNight; uniform float uAspect; uniform float uVig; uniform float uGrade; uniform float uTime; uniform float uRush;
uniform sampler2D tDepth; uniform float uRefl; uniform vec4 uHgt; uniform float uRefK; uniform float uRefMax; uniform vec3 uSky; uniform float uRain;
uniform float uFlash; uniform float uMist; uniform vec3 uMistCol; uniform float uRays; uniform vec3 uRayCol; uniform vec3 uSunUV; uniform float uPersp; uniform float uDep; uniform vec2 uRayDir; uniform float uFilter;
uniform vec4 uAir; uniform vec3 uAirB; uniform vec3 uSunD; uniform mat4 uInvP; uniform mat4 uPm; uniform vec3 uUpV; uniform mat4 uInvVP; uniform vec3 uCamP;
uniform sampler2D tAO; uniform vec4 uAO; uniform vec4 uAOr; uniform vec2 uAOt; // затенение в углах (этап 13.2)
${AO_LIB}// свет в углу не пропадает, а переотражается между стенками: светлая поверхность темнеет меньше тёмной, цветная — меньше в своём цвете,
// поэтому складка на жёлтом кузове становится гуще и оранжевее, а не серой (формула Хименеса и др., 2016)
vec3 aoMb(float x, vec3 al){ vec3 a = 2.0404 * al - 0.3324, b = -4.7951 * al + 0.6417, k = 2.7552 * al + 0.6903; return max(vec3(x), ((x * a + b) * x + k) * x); }
vec3 toS(vec3 c){ c = max(c, vec3(0.0)); return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c)); }
float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y); }
// высота точки кадра над землёй (по глубине): камера без перспективы, поэтому это простая линейная формула
float hgt(vec2 uv){ return uHgt.x * (uv.x * 2.0 - 1.0) + uHgt.y * (uv.y * 2.0 - 1.0) + uHgt.z * (texture2D(tDepth, uv).r * 2.0 - 1.0) + uHgt.w; }
// камера с перспективой (этап 12.2): точка кадра в пространстве камеры по глубине и обратно — на экран
vec3 vpos(vec2 uv){ vec4 p = uInvP * vec4(uv * 2.0 - 1.0, texture2D(tDepth, uv).r * 2.0 - 1.0, 1.0); return p.xyz / p.w; }
vec2 vproj(vec3 v){ vec4 q = uPm * vec4(v, 1.0); return q.xy / q.w * 0.5 + 0.5; }
void main(){
  vec4 sc = texture2D(tScene, vUv); vec3 c = sc.rgb;
  // скорость (этап 26): края кадра смазываются от середины; середина с машиной — резкая
  if (uRush > 0.01) { vec2 dr = vUv - vec2(0.5, 0.52); float rr = smoothstep(0.3, 0.72, length(dr * vec2(1.0, 0.8))) * uRush; if (rr > 0.004) { vec3 s = min(c, vec3(4.0)); for (int i = 1; i < 6; i++) s += min(texture2D(tScene, vUv - dr * (float(i) * 0.016 * rr)).rgb, vec3(4.0)); c = mix(c, s / 6.0, min(1.0, rr * 3.0)); } }
  // Затенение в углах: буфер вдвое мельче кадра, поэтому берутся четыре его соседние точки и складываются с весами — по близости
  // на экране и по глубине (чужая глубина — за краем предмета — почти не в счёт: иначе вокруг машин и столбов был бы ореол).
  // Огни и неон не темнеют. uAO: сила, —, полточки кадра по x и y.
  if (uAO.x > 0.003) {
    float dC = texture2D(tDepth, vUv).r;
    if (dC < 0.99999) {
      float zC = lz(dC), tol = uAOt.x + uAOt.y * zC;
      vec2 st = (vUv + uAO.zw) * uAOr.xy - 0.5, fr = fract(st), bs = (floor(st) + 0.5) * uAOr.zw;
      vec4 t0 = texture2D(tAO, bs), t1 = texture2D(tAO, bs + vec2(uAOr.z, 0.0)), t2 = texture2D(tAO, bs + vec2(0.0, uAOr.w)), t3 = texture2D(tAO, bs + uAOr.zw);
      vec4 wz = max(vec4(0.02), 1.0 - abs(vec4(up(t0.gba), up(t1.gba), up(t2.gba), up(t3.gba)) / uCz.w + uCz.x - zC) / tol);
      vec4 wq = vec4((1.0 - fr.x) * (1.0 - fr.y), fr.x * (1.0 - fr.y), (1.0 - fr.x) * fr.y, fr.x * fr.y) * wz;
      float ao = dot(wq, vec4(t0.r, t1.r, t2.r, t3.r)) / max(dot(wq, vec4(1.0)), 1e-4);
      c *= mix(vec3(1.0), aoMb(ao, clamp(c, 0.0, 1.0)), uAO.x * (1.0 - smoothstep(1.0, 2.4, max(c.r, max(c.g, c.b)))));
    }
  }
  // Лужи. Мокрая земля помечена в альфе кадра (чем меньше альфа, тем сильнее зеркало). Отражение предмета высотой h лежит на
  // экране ровно под ним, на 2·h·cos(наклона) ниже, поэтому отражённый луч — это шаги вверх по столбцу кадра: где высота
  // увиденного сравнялась с высотой луча, там и взят цвет. Мимо всего — в луже небо.
  if (uRefl > 0.5 && uRefl < 1.5 && sc.a < 0.98 && sc.a > 0.1) {
    float m = clamp((1.0 - sc.a) * 1.25, 0.0, 1.0), h0 = hgt(vUv);
    float lim = min(uRefMax, 0.997 - vUv.y), tp = 0.0, dp = 0.0, th = -1.0, best = 0.0;
    int tries = 0;
    // d — насколько увиденное в точке кадра выше луча. Смена знака — луч пересёк то, что видно: стену спереди (− → +)
    // или крону и навес снизу (+ → −). Если у пересечения увиденное почти на высоте луча, это оно; большой скачок — луч прошёл за предметом.
    float n = m > 0.62 ? 12.0 : 8.0; // у слабого зеркала (плёнка воды) шагов меньше
    for (int i = 1; i <= 12; i++) {
      float f = float(i) / n, t = lim * f * (0.3 + 0.7 * f); if (f > 1.0) break;
      float d = hgt(vUv + vec2(0.0, t)) - h0 - t * uRefK;
      if ((d > 0.0) != (dp > 0.0) && tries < 2) {
        tries++;
        float a = tp, b = t, da = dp, db = d;
        for (int j = 0; j < 5; j++) { float mid = 0.5 * (a + b), dm = hgt(vUv + vec2(0.0, mid)) - h0 - mid * uRefK; if ((dm > 0.0) == (da > 0.0)) { a = mid; da = dm; } else { b = mid; db = dm; } }
        float q = 1.0 - smoothstep(0.35, 1.1, max(da, db)); if (q > best) { best = q; th = da > 0.0 ? a : b; } if (q > 0.9) break;
      }
      tp = t; dp = d;
    }
    vec3 rf = uSky * (0.9 + 0.2 * hash(floor(gl_FragCoord.xy * 0.5)) * uRain);
    if (th > 0.0) {
      float wob = sin(vUv.y * 170.0 + uTime * 5.0 + sin(vUv.x * 80.0 + uTime * 1.7) * 1.6) * 0.0011 * uRain;
      rf = mix(rf, min(texture2D(tScene, vUv + vec2(wob, th)).rgb, vec3(3.5)) * 0.92, best * (1.0 - smoothstep(0.8, 1.0, th / max(uRefMax, 1e-4))));
    }
    c = mix(c, rf, m * 0.66);
  }
  // Лужи в видах с перспективой (этап 12.2): отражённый от земли луч идёт шагами в пространстве камеры; где он ушёл за то,
  // что видно в кадре, — там отражение (место уточняется делением пополам). Небо в кадре луч проходит насквозь; ни во что
  // не упёрся — в луже небо: то, что было в кадре на его пути, или цвет неба.
  if (uRefl > 1.5 && sc.a < 0.98 && sc.a > 0.1) {
    float m = clamp((1.0 - sc.a) * 1.25, 0.0, 1.0);
    vec3 P = vpos(vUv), V = normalize(P), R = reflect(V, uUpV), Q = P, Qa = P;
    // сила: плёнка воды (не лужа) отражает слабее, а у камеры, где на землю смотрят сверху, слабее, чем вдали (как у настоящей воды)
    float fk = mix(0.62, 1.0, smoothstep(0.55, 0.85, m)) * mix(0.55, 1.0, pow(1.0 - abs(dot(V, uUpV)), 2.0));
    float st = 0.12 + 0.03 * -P.z, hit = 0.0; vec2 huv = vUv, skv = vec2(-1.0);
    for (int i = 0; i < 18; i++) {
      Qa = Q; Q += R * st; st *= 1.2;
      if (Q.z > -0.2) break;
      vec2 uv = vproj(Q);
      if (uv.x < 0.002 || uv.x > 0.998 || uv.y < 0.002 || uv.y > 0.998) break;
      if (texture2D(tDepth, uv).r > 0.99999) { skv = uv; continue; }
      float gap = vpos(uv).z - Q.z; // больше нуля — луч за тем, что видно в этой точке кадра
      if (gap > 0.0 && gap < 0.35 + st * 2.0) {
        vec3 a = Qa, b = Q;
        for (int j = 0; j < 5; j++) { vec3 h2 = 0.5 * (a + b); if (vpos(vproj(h2)).z - h2.z > 0.0) b = h2; else a = h2; }
        huv = vproj(b); hit = 1.0; break;
      }
    }
    vec3 rf = uSky * (0.9 + 0.2 * hash(floor(gl_FragCoord.xy * 0.5)) * uRain);
    float wob = sin(vUv.y * 170.0 + uTime * 5.0 + sin(vUv.x * 80.0 + uTime * 1.7) * 1.6) * 0.0011 * uRain;
    if (hit > 0.5) {
      float e = smoothstep(0.0, 0.06, huv.x) * smoothstep(1.0, 0.94, huv.x) * smoothstep(0.0, 0.04, huv.y) * smoothstep(1.0, 0.92, huv.y);
      vec3 hc = texture2D(tScene, huv + vec2(wob, 0.0)).rgb * 0.5 + (texture2D(tScene, huv + vec2(wob, 0.005)).rgb + texture2D(tScene, huv + vec2(wob, -0.005)).rgb) * 0.25; // мокрый асфальт шершавый: отражение чуть размыто
      rf = mix(rf, min(hc, vec3(3.5)) * 0.92, e);
    } else if (skv.x >= 0.0) rf = mix(rf, min(texture2D(tScene, skv).rgb, vec3(3.5)) * 0.92, 0.8);
    c = mix(c, rf, m * 0.66 * fk);
  }
  // Этап 11.10 (в видах с перспективой — с этапа 12.2): точка мира под пикселем — по глубине и обратной матрице камеры.
  if (uDep > 0.5 && (uMist > 0.003 || uRays > 0.003)) {
    float dz = texture2D(tDepth, vUv).r; vec4 w4 = uInvVP * vec4(vUv * 2.0 - 1.0, dz * 2.0 - 1.0, 1.0);
    bool sky = dz > 0.99999 || abs(w4.w) < 1e-6; vec3 W = sky ? vec3(0.0, 1000.0, 0.0) : w4.xyz / w4.w;
    vec2 wp = W.xz; float hh = W.y, nearK = uPersp > 0.5 ? 0.8 * smoothstep(3.0, 32.0, distance(W, uCamP)) : 1.0; // у самой камеры дымки нет
    // утренний туман: лежит у земли и над водой (выше 7 м его нет), клочьями, медленно плывёт
    if (uMist > 0.003 && !sky) {
      float n = vn(wp * 0.021 + vec2(uTime * 0.012, uTime * 0.007)) * 0.62 + vn(wp * 0.057 - vec2(uTime * 0.02, 0.0)) * 0.38;
      float m = uMist * nearK * (1.0 - smoothstep(0.3, 6.5, hh)) * (0.18 + 0.82 * smoothstep(0.3, 0.78, n));
      c = mix(c, uMistCol, clamp(m * 0.62, 0.0, 0.6));
    }
    // низкое солнце: тёплый свет заливает кадр со стороны солнца (оно за краем кадра), сильнее на высоких местах — крышах и кронах
    if (uRays > 0.003) {
      vec2 pc = (vUv - 0.5) * vec2(uAspect, 1.0) * 2.0 / max(uAspect, 1.0);
      float lk = smoothstep(-0.35, 1.15, dot(pc, uRayDir));
      c += uRayCol * uRays * lk * lk * (0.75 + 0.25 * smoothstep(0.0, 12.0, hh)) * (uPersp > 0.5 ? 0.7 : 1.0);
    }
  }
  // воздух (этап 22): даль в сторону солнца светится его цветом, в другую — уходит в синеву неба; небо светит само (sky.js)
  if (uPersp > 0.5 && uDep > 0.5 && uAir.w > 0.003) {
    float dz = texture2D(tDepth, vUv).r;
    if (dz < 0.99999) { vec4 w4 = uInvVP * vec4(vUv * 2.0 - 1.0, dz * 2.0 - 1.0, 1.0); vec3 vd = w4.xyz / w4.w - uCamP; float L = length(vd), f = 1.0 - exp(-max(L - 6.0, 0.0) * 0.0042), s = max(dot(vd / L, uSunD), 0.0);
      c = mix(c, uAirB, f * 0.16 * uAir.w * (1.0 - s)); c += uAir.rgb * (pow(s, 5.0) * 0.26 + pow(s, 24.0) * 0.3) * f * uAir.w; }
  }
  // Камера с перспективой: лучи от солнца сквозь просветы неба (по глубине: небо — дальняя плоскость), только когда солнце низко
  if (uPersp > 0.5 && uDep > 0.5 && uRays > 0.003 && uSunUV.z > 0.5) {
    vec2 dv = uSunUV.xy - vUv; float acc = 0.0;
    for (int i = 0; i < 18; i++) { vec2 p = vUv + dv * (float(i) / 18.0) * 0.92; acc += step(0.99999, texture2D(tDepth, clamp(p, 0.001, 0.999)).r) * step(abs(p.x - 0.5), 0.5) * step(abs(p.y - 0.5), 0.5); }
    float dl = length(dv * vec2(uAspect, 1.0));
    c += uRayCol * uRays * ((acc / 18.0) * exp(-dl * 2.2) * 5.0 + exp(-dl * 7.0) * 1.2);
  }
  c *= 1.0 + 0.45 * uFlash; // молния: на миг весь кадр светлее (сам свет сцены уже вспыхнул — engine.setFlash)
  vec3 b = texture2D(tBloom, vUv).rgb;
  c += b * uBloom;
  // плечо: всё, что ярче 0,8, плавно подходит к белому, а не срезается
  vec3 o = max(c - 0.8, vec3(0.0)); c = min(c, vec3(0.8)) + 0.2 * (1.0 - exp(-o * 5.0));
  c = toS(c);
  // цвет: тени — в бирюзу (вечером в сирень), света — в тёплое; чуть контраста и насыщенности
  float l = dot(c, vec3(0.299, 0.587, 0.114));
  vec3 sh = mix(vec3(0.955, 1.0, 1.045), vec3(0.99, 0.955, 1.07), uNight), hi = vec3(1.022, 1.0, 0.972);
  c *= mix(vec3(1.0), mix(sh, hi, smoothstep(0.08, 0.78, l)), uGrade);
  c = mix(c, c * c * (3.0 - 2.0 * c), 0.14 * uGrade);
  l = dot(c, vec3(0.299, 0.587, 0.114)); c = mix(vec3(l), c, 1.0 + 0.09 * uGrade);
  // фоторежим (этап 11.11): 1 — тёплый, 2 — холодный, 3 — ч/б, 4 — ретро, 5 — нуар
  if (uFilter > 0.5) {
    float L = dot(c, vec3(0.299, 0.587, 0.114));
    if (uFilter < 1.5) c *= vec3(1.07, 1.0, 0.88);
    else if (uFilter < 2.5) c *= vec3(0.9, 1.0, 1.1);
    else if (uFilter < 3.5) c = vec3(L) * 1.02;
    else if (uFilter < 4.5) c = mix(c, vec3(L) * vec3(1.1, 0.95, 0.76), 0.6) * 0.9 + 0.055;
    else if (uFilter > 5.5) { c *= mix(vec3(0.95, 0.975, 1.085), vec3(1.045, 0.99, 0.962), smoothstep(0.1, 0.8, L)); c = mix(vec3(dot(c, vec3(0.299, 0.587, 0.114))), c, 1.13); } // 6 — «Неон-Бэй»: тени в фиолетово-синее, света в розово-оранжевое, цвета сочнее
    else { float q = smoothstep(0.1, 0.85, L); c = vec3(q * q * (3.0 - 2.0 * q)); }
  }
  vec2 d = (vUv - 0.5) * vec2(clamp(uAspect, 0.6, 1.9), 1.0) / max(1.0, clamp(uAspect, 0.6, 1.9));
  c *= 1.0 - uVig * smoothstep(0.34, 0.74, length(d));
  c += (hash(gl_FragCoord.xy + fract(uTime) * 61.0) - 0.5) / 255.0; // от полос на плавных переходах
  gl_FragColor = vec4(c, 1.0);
}`;

export class Post {
  constructor(renderer) {
    this.r = renderer;
    const x = renderer.extensions;
    this.ok = !!(renderer.capabilities.isWebGL2 !== false && (x.has('EXT_color_buffer_float') || x.has('EXT_color_buffer_half_float')));
    this.on = false; this.levels = 5; this.w = 0; this.h = 0; this.samples = 4;
    this.bloom = 0.2; this.thr = 1.5; this.knee = 0.35; this.vig = 0.16; this.grade = 1;
    this.cam = new THREE.Camera();
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 0, 2, 0, 0, 2]), 2));
    this.tri = new THREE.Mesh(g, null); this.tri.frustumCulled = false;
    const mk = (fs, uni, add) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: fs, uniforms: { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() }, ...uni }, depthTest: false, depthWrite: false, toneMapped: false,
      ...(add ? { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquation: THREE.AddEquation, transparent: true } : { blending: THREE.NoBlending }) });
    this.mPre = mk(FS_PRE, { uThr: { value: 1.5 }, uKnee: { value: 0.35 } });
    this.mDown = mk(FS_DOWN, {});
    this.mUp = mk(FS_UP, { uGain: { value: 1 } }, true);
    this.mOut = new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: FS_OUT, depthTest: false, depthWrite: false, toneMapped: false, blending: THREE.NoBlending,
      uniforms: { tScene: { value: null }, tBloom: { value: null }, uBloom: { value: 0.2 }, uNight: { value: 0 }, uAspect: { value: 1 }, uVig: { value: 0.16 }, uGrade: { value: 1 }, uTime: { value: 0 }, uRush: { value: 0 },
        tDepth: { value: null }, uRefl: { value: 0 }, uHgt: { value: new THREE.Vector4() }, uRefK: { value: 1 }, uRefMax: { value: 0.5 }, uSky: { value: new THREE.Color() }, uRain: U.uRain,
        uFlash: { value: 0 }, uMist: { value: 0 }, uMistCol: { value: new THREE.Color() }, uRays: { value: 0 }, uRayCol: { value: new THREE.Color() }, uSunUV: { value: new THREE.Vector3() }, uPersp: { value: 0 }, uDep: { value: 0 },
        uRayDir: { value: new THREE.Vector2(1, 0) }, uAir: { value: new THREE.Vector4() }, uAirB: { value: new THREE.Color() }, uSunD: { value: new THREE.Vector3(0, 1, 0) }, uFilter: { value: 0 },
        uInvP: { value: new THREE.Matrix4() }, uPm: { value: new THREE.Matrix4() }, uUpV: { value: new THREE.Vector3(0, 1, 0) }, uInvVP: { value: new THREE.Matrix4() }, uCamP: { value: new THREE.Vector3() } } });
    // затенение в углах (этап 13.2): aoOn включает engine.setQuality (высокая графика), aoK — общий множитель (карта города ставит 0)
    this.aoOn = false; this.aoK = 1; this.aoS = 1; this.aoR = [2, 1.8]; this.aoI = [2.4, 1.8]; this.aoN = 12; this.aoA = null; this.aoB = null; // aoR и aoI — радиус (м) и сила: в классическом виде и в видах с перспективой
    const raw = (fs, uniforms) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: fs, uniforms, depthTest: false, depthWrite: false, toneMapped: false, blending: THREE.NoBlending });
    const uCz = { value: new THREE.Vector4(1, 2, 0, 1) };
    this.mAO = raw(FS_AO, { tDepth: { value: null }, uTexel: { value: new THREE.Vector2() }, uPr: { value: new THREE.Vector4() }, uCz, uK: { value: new THREE.Vector4() } });
    this.mAOB = raw(FS_AOB, { tSrc: { value: null }, uDir: { value: new THREE.Vector2() }, uCz, uTol: { value: new THREE.Vector2() } });
    Object.assign(this.mOut.uniforms, { tAO: { value: null }, uAO: { value: new THREE.Vector4() }, uAOr: { value: new THREE.Vector4(1, 1, 1, 1) }, uAOt: { value: new THREE.Vector2(1, 0) }, uCz });
    this.fx = { flash: 0, mist: 0, mistCol: new THREE.Color(), rays: 0, rayCol: new THREE.Color(), sun: new THREE.Vector3(0, 1, 0), filter: 0, air: new THREE.Color(), airB: new THREE.Color(), airK: 0 }; // свет и жизнь в кадре (этап 11.10) — заполняет main.js
    this.depthOk = true; // буфер кадра с читаемой глубиной — для отражений в лужах
    this.rt = null; this.chain = [];
  }
  aoDispose() { if (this.aoA) this.aoA.dispose(); if (this.aoB) this.aoB.dispose(); this.aoA = this.aoB = null; }
  // буферы затенения: вдвое мельче кадра, обычные 8 бит на канал (такие принимает любая видеокарта), без сглаживания выборки
  aoSize(w, h) {
    const hw = Math.max(2, w >> 1), hh = Math.max(2, h >> 1);
    if (this.aoA && this.aoA.width === hw && this.aoA.height === hh) return;
    this.aoDispose();
    const o = { type: THREE.UnsignedByteType, format: THREE.RGBAFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false, depthBuffer: false, stencilBuffer: false };
    this.aoA = new THREE.WebGLRenderTarget(hw, hh, o); this.aoB = new THREE.WebGLRenderTarget(hw, hh, o);
  }
  dispose() { this.aoDispose(); if (this.rt) { if (this.rt.depthTexture) this.rt.depthTexture.dispose(); this.rt.dispose(); } for (const t of this.chain) t.dispose(); this.rt = null; this.chain = []; this.w = this.h = 0; }
  // true — буферы готовы; false — видеокарта не умеет такие буферы, обработку надо выключить
  size(w, h) {
    if (w === this.w && h === this.h && this.rt && this.rt.samples === this.samples) return true;
    this.dispose(); this.w = w; this.h = h;
    const o = { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false };
    const mkScene = (samples, depth) => { const t = new THREE.WebGLRenderTarget(w, h, { ...o, depthBuffer: true, stencilBuffer: true, samples });
      if (depth) { const d = new THREE.DepthTexture(w, h, THREE.UnsignedInt248Type); d.format = THREE.DepthStencilFormat; d.minFilter = d.magFilter = THREE.NearestFilter; t.depthTexture = d; }
      t.resolveStencilBuffer = false; return t; };
    this.rt = mkScene(this.samples, this.depthOk);
    let cw = w, ch = h;
    for (let i = 0; i < this.levels; i++) { cw = Math.max(2, cw >> 1); ch = Math.max(2, ch >> 1); this.chain.push(new THREE.WebGLRenderTarget(cw, ch, { ...o, depthBuffer: false, stencilBuffer: false })); if (cw <= 8 || ch <= 8) break; }
    // проверка: браузер должен принять такие буферы, иначе вместо игры будет чёрный экран
    const r = this.r, gl = r.getContext(), good = (t) => { r.setRenderTarget(t); return gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE; };
    let ok = good(this.chain[0]) && good(this.rt);
    if (!ok && this.depthOk && good(this.chain[0])) { // без читаемой глубины (значит, и без отражений в лужах)
      this.rt.dispose(); this.depthOk = false; this.rt = mkScene(this.samples, false); ok = good(this.rt);
    }
    if (!ok && this.samples > 0 && good(this.chain[0])) { // без сглаживания в буфере — попробуем так
      this.rt.dispose(); this.samples = 0; this.rt = mkScene(0, false); ok = good(this.rt);
    }
    r.setRenderTarget(null);
    if (!ok) { this.dispose(); this.ok = false; this.on = false; }
    return ok;
  }
  pass(mat, src, dst, tw, th) { mat.uniforms.tSrc.value = src.texture; mat.uniforms.uTexel.value.set(tw / src.width, th / src.height); this.tri.material = mat; this.r.setRenderTarget(dst); this.r.render(this.tri, this.cam); }
  // сцена → буфер → свечение → экран (vp — окно на экране в CSS-пикселях или null)
  render(scene, camera, vp, W, H, dpr, night, time) {
    const r = this.r, w = Math.max(4, Math.round((vp ? vp.w : W) * dpr)), h = Math.max(4, Math.round((vp ? vp.h : H) * dpr));
    if (!this.size(w, h)) return false;
    const ac = r.autoClear;
    r.setRenderTarget(this.rt); r.setScissorTest(false); r.autoClear = true; r.render(scene, camera);
    const sm = r.shadowMap.autoUpdate, nu = r.shadowMap.needsUpdate; r.autoClear = false; r.shadowMap.autoUpdate = false; r.shadowMap.needsUpdate = false;
    const u = this.mOut.uniforms, ao = this.aoOn && this.rt.depthTexture ? this.aoK * this.aoS : 0;
    if (ao > 0.003) {
      this.aoSize(w, h);
      const P = camera.projectionMatrix.elements, pers = camera.isPerspectiveCamera ? 1 : 0, ua = this.mAO.uniforms, ub = this.mAOB.uniforms, A = this.aoA, B = this.aoB;
      ua.tDepth.value = this.rt.depthTexture; ua.uTexel.value.set(1 / w, 1 / h); ua.uPr.value.set(1 / P[0], 1 / P[5], pers ? P[8] : -P[12], pers ? P[9] : -P[13]);
      ua.uCz.value.set(camera.near, camera.far, pers, 1 / (camera.far - camera.near)); ua.uK.value.set(this.aoR[pers], this.aoI[pers], Math.max(1, Math.min(12, this.aoN)), 0.1);
      this.tri.material = this.mAO; r.setRenderTarget(A); r.render(this.tri, this.cam);
      ub.uTol.value.set(pers ? 0.15 : 0.5, pers ? 0.05 : 0); this.tri.material = this.mAOB;
      ub.tSrc.value = A.texture; ub.uDir.value.set(1 / A.width, 0); r.setRenderTarget(B); r.render(this.tri, this.cam);
      ub.tSrc.value = B.texture; ub.uDir.value.set(0, 1 / A.height); r.setRenderTarget(A); r.render(this.tri, this.cam);
      u.tAO.value = A.texture; u.uAO.value.set(ao * (1 - 0.35 * night), 0, 0.5 / w, 0.5 / h); u.uAOr.value.set(A.width, A.height, 1 / A.width, 1 / A.height); u.uAOt.value.copy(ub.uTol.value);
    } else { u.tAO.value = null; u.uAO.value.x = 0; if (this.aoA && !this.aoOn) this.aoDispose(); }
    const C = this.chain;
    this.mPre.uniforms.uThr.value = this.thr; this.mPre.uniforms.uKnee.value = this.knee;
    this.pass(this.mPre, this.rt, C[0], 1, 1);
    for (let i = 1; i < C.length; i++) this.pass(this.mDown, C[i - 1], C[i], 1, 1);
    for (let i = C.length - 1; i > 0; i--) this.pass(this.mUp, C[i], C[i - 1], 0.5, 0.5);
    u.tScene.value = this.rt.texture; u.tBloom.value = C[0].texture; u.uBloom.value = this.bloom * (1 + 0.4 * night); u.uNight.value = night; u.uAspect.value = w / h; u.uVig.value = this.vig * (1 + 0.8 * night); // ночью огни светятся шире, края кадра темнее
    u.uGrade.value = this.grade; u.uRush.value = this.rush || 0; u.uTime.value = time || 0; // с этапа 8.3 эти два присваивания стояли за комментарием строкой выше и не работали: время в сборке кадра стояло (рябь луж и туман не двигались, зерно не менялось)
    // отражения в лужах: в классике высота точки по глубине и шаг луча — из матриц камеры (uRefl = 1);
    // в видах с перспективой (этап 12.2) луч идёт в пространстве камеры: нужны её проекция и «вверх» мира в её осях (uRefl = 2)
    const ortho = !!camera.isOrthographicCamera, rf = this.rt.depthTexture && U.uWetQ.value > 1.5 && U.uWet.value > 0.003;
    u.uRefl.value = rf ? (ortho ? 1 : 2) : 0; u.tDepth.value = this.rt.depthTexture || null;
    if (rf) { const rn = U.uRain.value, L = (a, b) => a + (b - a) * night; u.uSky.value.setRGB(L(0.40 + (0.29 - 0.40) * rn, 0.035), L(0.40 + (0.35 - 0.40) * rn, 0.026), L(0.43 + (0.44 - 0.43) * rn, 0.07)); }
    if (rf && ortho) { const e = _m.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse).elements; u.uHgt.value.set(e[1], e[5], e[9], e[13]);
      const k = (camera.top - camera.bottom) / camera.zoom / Math.max(0.2, camera.matrixWorld.elements[5]) / 2; u.uRefK.value = k; u.uRefMax.value = 15 / k; }
    if (rf && !ortho) { u.uInvP.value.copy(camera.projectionMatrixInverse); u.uPm.value.copy(camera.projectionMatrix); u.uUpV.value.set(0, 1, 0).transformDirection(camera.matrixWorldInverse); }
    // этап 11.10: вспышка, туман, лучи; с этапа 12.2 туман и тёплый свет низкого солнца — и в видах с перспективой
    const F = this.fx;
    u.uFlash.value = F.flash; u.uFilter.value = F.filter || 0; u.uMist.value = F.mist; u.uMistCol.value.copy(F.mistCol); u.uRays.value = F.rays; u.uRayCol.value.copy(F.rayCol);
    u.uPersp.value = ortho ? 0 : 1; u.uDep.value = this.rt.depthTexture ? 1 : 0; u.tDepth.value = this.rt.depthTexture || null;
    u.uAir.value.set(F.air.r, F.air.g, F.air.b, ortho ? 0 : F.airK); u.uAirB.value.copy(F.airB); u.uSunD.value.copy(F.sun);
    if (this.rt.depthTexture && (F.mist > 0.003 || F.rays > 0.003 || !ortho)) { u.uInvVP.value.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse); u.uCamP.value.setFromMatrixPosition(camera.matrixWorld);
      _q.copy(F.sun).transformDirection(camera.matrixWorldInverse); { const l = Math.hypot(_q.x, _q.y) || 1; u.uRayDir.value.set(_q.x / l, _q.y / l); } } // направление на солнце в кадре
    if (!ortho && F.rays > 0.003) { _p.copy(camera.position).addScaledVector(F.sun, 1000); _q.copy(_p).applyMatrix4(camera.matrixWorldInverse); _p.project(camera);
      u.uSunUV.value.set(_p.x * 0.5 + 0.5, _p.y * 0.5 + 0.5, _q.z < 0 ? 1 : 0); } else u.uSunUV.value.z = 0;
    r.setRenderTarget(null);
    if (vp) { const y = H - vp.y - vp.h; r.setScissorTest(true); r.setViewport(vp.x, y, vp.w, vp.h); r.setScissor(vp.x, y, vp.w, vp.h); } else { r.setScissorTest(false); r.setViewport(0, 0, W, H); }
    this.tri.material = this.mOut; r.render(this.tri, this.cam);
    r.autoClear = ac; r.shadowMap.autoUpdate = sm; r.shadowMap.needsUpdate = nu;
  }
}
const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _q = new THREE.Vector3();
