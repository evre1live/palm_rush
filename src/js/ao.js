// Мягкие тени в углах без нагрузки на кадр: один раз при загрузке город снимается сверху как карта высот,
// карта размывается на два радиуса (узко — тень у самой стены, широко — полумрак узких улиц),
// а материалы земли и стен читают её одной выборкой.
import * as THREE from 'three';
import { U } from './gfx.js';

const CITY_Z = -246;
export const AO_RANGE = 25.5; // высота, которой соответствует единица в карте, м
const VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const W13 = [0.0044, 0.0175, 0.054, 0.1296, 0.242, 0.3521, 0.399, 0.3521, 0.242, 0.1296, 0.054, 0.0175, 0.0044];
const SUM = W13.reduce((a, b) => a + b, 0);
const FS_BLUR = `precision highp float; varying vec2 vUv; uniform sampler2D tSrc; uniform vec2 uDir;
void main(){ vec4 c = vec4(0.0); ${W13.map((w, i) => `c += texture2D(tSrc, vUv + uDir * ${(i - 6).toFixed(1)}) * ${(w / SUM).toFixed(5)};`).join(' ')} gl_FragColor = c; }`;
const FS_JOIN = 'precision highp float; varying vec2 vUv; uniform sampler2D tA; uniform sampler2D tB; void main(){ gl_FragColor = vec4(texture2D(tA, vUv).r, texture2D(tB, vUv).r, 0.0, 1.0); }';

export function bakeAO(renderer, group, float = true) {
  const box = new THREE.Box3().setFromObject(group);
  if (box.isEmpty()) return null; box.min.z = Math.max(box.min.z, CITY_Z); // Северный берег (этап 27) в карту не входит: иначе в городе она стала бы в полтора раза грубее; там углы затеняет проход по кадру
  const x0 = box.min.x - 6, x1 = box.max.x + 6, z0 = box.min.z - 6, z1 = box.max.z + 6, W = x1 - x0, D = z1 - z0;
  const cap = Math.min(2048, renderer.capabilities.maxTextureSize || 2048), texel = Math.max(0.25, Math.max(W, D) / cap);
  const tw = Math.ceil(W / texel), th = Math.ceil(D / texel);
  const cam = new THREE.OrthographicCamera(-W / 2, W / 2, D / 2, -D / 2, 1, 400);
  cam.position.set((x0 + x1) / 2, 300, (z0 + z1) / 2); cam.up.set(0, 0, -1); cam.lookAt((x0 + x1) / 2, 0, (z0 + z1) / 2); cam.updateMatrixWorld();
  // высота поверхности; листва (то, что качается на ветру) в счёт не идёт: крона — не стена
  const hMat = new THREE.ShaderMaterial({
    vertexShader: 'attribute vec2 aFx; varying float vH; varying float vLeaf; void main(){ vec4 lp = vec4(position, 1.0);\n#ifdef USE_INSTANCING\n lp = instanceMatrix * lp;\n#endif\n vec4 wp = modelMatrix * lp; vH = wp.y; vLeaf = aFx.y; gl_Position = projectionMatrix * viewMatrix * wp; }',
    fragmentShader: `precision highp float; varying float vH; varying float vLeaf; void main(){ if (vLeaf > 0.004) discard; gl_FragColor = vec4(vec3(clamp(vH / ${AO_RANGE.toFixed(1)}, 0.0, 1.0)), 1.0); }`,
    side: THREE.DoubleSide,
  });
  const type = float ? THREE.HalfFloatType : THREE.UnsignedByteType;
  const mkRT = (depth) => new THREE.WebGLRenderTarget(tw, th, { type, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false, depthBuffer: depth, stencilBuffer: false });
  const H = mkRT(true), A = mkRT(false), B = mkRT(false), N = mkRT(false), OUT = mkRT(false);
  const r = renderer, keep = { rt: r.getRenderTarget(), ac: r.autoClear, sm: r.shadowMap.autoUpdate, col: r.getClearColor(new THREE.Color()), al: r.getClearAlpha(), sc: r.getScissorTest() };
  r.shadowMap.autoUpdate = false; r.autoClear = true; r.setScissorTest(false); r.setClearColor(0x000000, 1);
  // снимаем только то, что отбрасывает тень (дома, стены, мебель улиц): земля, вывески и ореолы — не преграда
  const swapped = [];
  group.traverse(o => { if (!o.isMesh) return; swapped.push([o, o.material, o.visible]); if (o.castShadow) o.material = hMat; else o.visible = false; });
  r.setRenderTarget(H); r.render(group, cam);
  for (const [o, m, v] of swapped) { o.material = m; o.visible = v; }
  const tri = new THREE.Mesh(new THREE.BufferGeometry(), null); tri.frustumCulled = false;
  tri.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  tri.geometry.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 0, 2, 0, 0, 2]), 2));
  const pc = new THREE.Camera();
  const blur = new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: FS_BLUR, uniforms: { tSrc: { value: null }, uDir: { value: new THREE.Vector2() } }, depthTest: false, depthWrite: false, blending: THREE.NoBlending });
  const run = (src, dst, dx, dy) => { blur.uniforms.tSrc.value = src.texture; blur.uniforms.uDir.value.set(dx / tw, dy / th); tri.material = blur; r.setRenderTarget(dst); r.render(tri, pc); };
  const k = 0.25 / texel; // радиусы заданы в метрах, а не в точках карты
  run(H, A, 1 * k, 0); run(A, N, 0, 1 * k);                 // узко: около полуметра
  run(N, A, 2 * k, 0); run(A, B, 0, 2 * k);                 // шире
  run(B, A, 4.5 * k, 0); run(A, B, 0, 4.5 * k);             // широко: около двух с половиной метров
  const join = new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: FS_JOIN, uniforms: { tA: { value: N.texture }, tB: { value: B.texture } }, depthTest: false, depthWrite: false, blending: THREE.NoBlending });
  tri.material = join; r.setRenderTarget(OUT); r.render(tri, pc);
  r.setRenderTarget(keep.rt); r.autoClear = keep.ac; r.shadowMap.autoUpdate = keep.sm; r.setClearColor(keep.col, keep.al); r.setScissorTest(keep.sc);
  H.dispose(); A.dispose(); B.dispose(); N.dispose(); hMat.dispose(); blur.dispose(); join.dispose(); tri.geometry.dispose();
  U.uAo.value = OUT.texture; U.uAoB.value.set(x0, z1, 1 / W, -1 / D); U.uAoK.value = 1;
  return { rt: OUT, w: tw, h: th, texel };
}
