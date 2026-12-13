// Ночной свет города без нагрузки на кадр. Фонари, подсветка входов и неон освещают землю и стены рядом с собой:
// при загрузке город один раз «снимается» сверху как карта света — у каждого огня мягкое пятно, пятна складываются.
// Материалы читают карту одной выборкой по месту точки и прибавляют этот свет к своему цвету (gfx.js, lightPatch).
// Ночью улицы тёмные, а под фонарями и у вывесок светло — как в настоящем городе.
import * as THREE from 'three';
import { U } from './gfx.js';
import { WET } from './geom.js';
import { POOLS } from './props.js';

const LAMP = 0xffd9a0; // цвет ореола фонаря: у фонарей уже есть пятно на земле (POOLS), второй раз их не считаем
const lin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
// цвет огня в линейном виде, самый яркий канал — 1; white — сколько подмешать белого (свет ламп не бывает чисто цветным)
function hue(c, white) {
  const r = c >> 16 & 255, g = c >> 8 & 255, b = c & 255, m = Math.max(r, g, b, 1), lm = lin(m);
  return [lin(r) / lm, lin(g) / lm, lin(b) / lm].map(v => v + (1 - v) * white);
}

// настройки пятен: размер и сила фонарей, подсветки входов, отсветов неона
export const LMP = { lampR: 0.62, lampH: 3.6, lampK: 1.45, lampCol: 0xffc690, lampWhite: 0.24, poolR: 0.6, poolH: 0.3, poolK: 1, poolWhite: 0.16, wetK: 0.35 };
// список огней: { x, z, R — радиус пятна, h — высота огня (чем ниже, тем пятно резче), c — цвет с силой, lamp — уличный фонарь }
// огонь пятна на земле (POOLS); с этапа 12 у сбитого фонаря off — его в карте нет
function poolEntry(p) {
  const P = LMP, m = Math.max(p.col >> 16 & 255, p.col >> 8 & 255, p.col & 255), k = Math.min(1.25, m / 138);
  const lamp = p.size > 10 && p.size < 11; // уличный фонарь: высокий, пятно широкое и ровное, свет тёплый белый
  return lamp ? { x: p.x, z: p.z, R: p.size * P.lampR, h: P.lampH, c: hue(P.lampCol, P.lampWhite).map(v => v * P.lampK), lamp: true }
    : { x: p.x, z: p.z, R: p.size * P.poolR, h: Math.max(2.2, Math.min(4.5, p.size * P.poolH)), c: hue(p.col, P.poolWhite).map(v => v * k * P.poolK) };
}
export function lightList() {
  const L = [], P = LMP;
  for (const p of POOLS) if (!p.off) L.push(poolEntry(p));
  // неон, вывески, огни на моделях зданий: цветной отсвет на тротуаре и стене под ними
  for (const w of WET) {
    if (w.col === LAMP || !(w.y > 0.3)) continue;
    const r = w.col >> 16 & 255, g = w.col >> 8 & 255, b = w.col & 255, m = Math.max(r, g, b);
    if (m < 24) continue;
    const y = Math.min(w.y, 14), c = hue(w.col, 0.08), k = Math.min(1, m / 200) * Math.min(1.6, 0.45 + w.w * 0.4) * P.wetK / (1 + Math.max(0, y - 4) * 0.18);
    L.push({ x: w.x, z: w.z, R: Math.min(8, 2.6 + y * 0.7), h: Math.max(1.3, y * 0.75), c: c.map(v => v * k) });
  }
  return L;
}

const VS = `attribute vec4 aC; attribute vec3 aCol; varying vec2 vP; varying vec4 vC; varying vec3 vCol;
void main(){ vP = position.xz; vC = aC; vCol = aCol; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`;
// освещённость земли от огня на высоте h: как у настоящей лампы (по косинусу и квадрату расстояния), к краю пятна — в ноль
const FS = `precision highp float; varying vec2 vP; varying vec4 vC; varying vec3 vCol; uniform float uScale;
void main(){ float d = distance(vP, vC.xy), h = vC.w, q = h / sqrt(h * h + d * d);
  float I = q * q * q * (1.0 - smoothstep(vC.z * 0.55, vC.z, d));
  gl_FragColor = vec4(vCol * I * uScale, 1.0); }`;

// Запечь карту света. box — рамка города (как у теней в углах); float — можно ли буфер с дробными числами
// (иначе свет хранится вдвое слабее, чтобы яркие места не упирались в белый, и шейдер умножает его обратно).
export function bakeLights(renderer, group, float = true) {
  const box = new THREE.Box3().setFromObject(group);
  if (box.isEmpty()) return null;
  const x0 = box.min.x - 6, x1 = box.max.x + 6, z0 = box.min.z - 6, z1 = box.max.z + 6, W = x1 - x0, D = z1 - z0;
  const cap = Math.min(2048, renderer.capabilities.maxTextureSize || 2048), texel = Math.max(0.7, Math.max(W, D) / cap);
  const tw = Math.ceil(W / texel), th = Math.ceil(D / texel);
  const L = lightList(), n = L.length;
  const geo = quads(L);
  const scale = float ? 1 : 0.5;
  const mat = new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: FS, uniforms: { uScale: { value: scale } }, depthTest: false, depthWrite: false, side: THREE.DoubleSide,
    blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor });
  const mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false;
  const scene = new THREE.Scene(); scene.add(mesh);
  const cam = new THREE.OrthographicCamera(-W / 2, W / 2, D / 2, -D / 2, 1, 400);
  cam.position.set((x0 + x1) / 2, 300, (z0 + z1) / 2); cam.up.set(0, 0, -1); cam.lookAt((x0 + x1) / 2, 0, (z0 + z1) / 2); cam.updateMatrixWorld();
  const rt = new THREE.WebGLRenderTarget(tw, th, { type: float ? THREE.HalfFloatType : THREE.UnsignedByteType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false, depthBuffer: false, stencilBuffer: false });
  const r = renderer, keep = { rt: r.getRenderTarget(), ac: r.autoClear, sm: r.shadowMap.autoUpdate, col: r.getClearColor(new THREE.Color()), al: r.getClearAlpha(), sc: r.getScissorTest() };
  r.shadowMap.autoUpdate = false; r.autoClear = true; r.setScissorTest(false); r.setClearColor(0x000000, 1);
  r.setRenderTarget(rt); r.render(scene, cam);
  r.setRenderTarget(keep.rt); r.autoClear = keep.ac; r.shadowMap.autoUpdate = keep.sm; r.setClearColor(keep.col, keep.al); r.setScissorTest(keep.sc);
  geo.dispose(); mat.dispose();
  U.uLm.value = rt.texture; U.uLmB.value.set(x0, z1, 1 / W, -1 / D); U.uLmS.value = 1 / scale;
  BAKE = { renderer, rt, cam, scale };
  return { rt, w: tw, h: th, texel, n };
}
// квадраты пятен для запекания: на огонь — четыре вершины и два треугольника
function quads(L) {
  const n = L.length, pos = new Float32Array(n * 12), cen = new Float32Array(n * 16), col = new Float32Array(n * 12), idx = new Uint32Array(n * 6);
  L.forEach((l, i) => {
    const R = l.R;
    [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([a, b], j) => {
      const v = i * 4 + j; pos.set([l.x + a * R, 0, l.z + b * R], v * 3); cen.set([l.x, l.z, R, l.h], v * 4); col.set(l.c, v * 3);
    });
    idx.set([i * 4, i * 4 + 2, i * 4 + 1, i * 4, i * 4 + 3, i * 4 + 2], i * 6);
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('aC', new THREE.BufferAttribute(cen, 4)); geo.setAttribute('aCol', new THREE.BufferAttribute(col, 3));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  return geo;
}
let BAKE = null; // последняя запечённая карта: куда и с какой камерой дорисовывать
// Пятно света на земле гаснет или загорается снова (этап 12, сбитый фонарь): пятно этого огня вычитается из карты света
// (или прибавляется обратно) — карта складывает пятна, так что остальные огни не меняются. off помнится: при новом запекании
// погасшего огня в карте нет. Возвращает true, если карта изменилась.
export function poolLight(p, on) {
  if (!p || !!p.off === !on) return false;
  p.off = !on; if (!BAKE) return false;
  const { renderer: r, rt, cam, scale } = BAKE, geo = quads([poolEntry(p)]);
  const mat = new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: FS, uniforms: { uScale: { value: scale } }, depthTest: false, depthWrite: false, side: THREE.DoubleSide,
    blending: THREE.CustomBlending, blendEquation: on ? THREE.AddEquation : THREE.ReverseSubtractEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor });
  const mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false; const scene = new THREE.Scene(); scene.add(mesh);
  const keep = { rt: r.getRenderTarget(), ac: r.autoClear, sm: r.shadowMap.autoUpdate, sc: r.getScissorTest() };
  r.shadowMap.autoUpdate = false; r.autoClear = false; r.setScissorTest(false);
  r.setRenderTarget(rt); r.render(scene, cam);
  r.setRenderTarget(keep.rt); r.autoClear = keep.ac; r.shadowMap.autoUpdate = keep.sm; r.setScissorTest(keep.sc);
  geo.dispose(); mat.dispose(); return true;
}
