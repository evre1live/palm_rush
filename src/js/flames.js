// Языки пламени (этап 25): горящая лужа от коктейля Молотова и горящие машины. Каждый язык — плоскость лицом к камере, стоящая на
// земле; форму рисует шум, который ползёт вверх: у земли пламя широкое и светлое, выше рвётся на клочья и темнеет до красного.
import * as THREE from 'three';
import { U } from './gfx.js';

// обычное наложение, а не сложение: языки не выжигают друг друга добела; прозрачность кадра не трогает
function keepA(m) { m.blending = THREE.CustomBlending; m.blendEquation = THREE.AddEquation; m.blendSrc = THREE.SrcAlphaFactor; m.blendDst = THREE.OneMinusSrcAlphaFactor; m.blendSrcAlpha = THREE.ZeroFactor; m.blendDstAlpha = THREE.OneFactor; return m; }

const MAX = 150;
export class Flames {
  constructor(scene) {
    const q = new THREE.PlaneGeometry(1, 1); q.translate(0, 0.5, 0); const g = this.geo = new THREE.InstancedBufferGeometry(); g.index = q.index; g.setAttribute('position', q.attributes.position); g.setAttribute('uv', q.attributes.uv);
    const A = (k) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, a); return a; }; this.p = A('iP'); this.s = A('iS');
    this.mat = keepA(new THREE.ShaderMaterial({ transparent: true, depthWrite: false, toneMapped: false, uniforms: { uT: { value: 0 }, uHdr: U.uHdr },
      vertexShader: `attribute vec4 iP; attribute vec4 iS; varying vec2 vU; varying vec2 vS; uniform float uT;
void main(){ vU = uv; vS = iS.xy; vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]), rt = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]); vec3 Y = normalize(mix(vec3(0.0, 1.0, 0.0), up, 0.35)); // чуть наклонён к камере: сверху пламя тоже видно
  float sw = sin(uT * 3.1 + iS.x * 40.0) * 0.16 + sin(uT * 7.3 + iS.x * 17.0) * 0.07; vec3 w = iP.xyz + rt * (position.x * iS.z + sw * position.y * position.y * iS.z) + Y * position.y * iP.w * (0.86 + 0.14 * sin(uT * 9.0 + iS.x * 60.0));
  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0); }`,
      fragmentShader: `varying vec2 vU; varying vec2 vS; uniform float uT; uniform float uHdr;
float h1(vec2 p){ p = fract(p * vec2(0.1031, 0.1130)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h1(i), h1(i + vec2(1.0, 0.0)), f.x), mix(h1(i + vec2(0.0, 1.0)), h1(i + vec2(1.0, 1.0)), f.x), f.y); }
void main(){ float y = vU.y; vec2 q = vec2(vU.x * 3.4 + vS.x * 91.0, y * 2.3 - uT * 2.4 + vS.x * 37.0);
  float n = vn(q) * 0.55 + vn(q * 2.1 + 5.0) * 0.3 + vn(q * 4.3 + 11.0) * 0.15;
  float x = (vU.x - 0.5) * 2.0 + (n - 0.5) * 0.9 * y, w = mix(0.95, 0.16, pow(y, 0.8)), xx = x / w; // снизу шире, кверху сужается; шум гнёт края и отрывает клочья
  float f = (1.0 - xx * xx) * (1.0 - y * 0.55) * smoothstep(-0.05, 0.34, y) - (1.0 - n) * (0.3 + 1.05 * y) + 0.1; f *= vS.y; float a = smoothstep(0.0, 0.16, f); if (a < 0.02) discard;
  vec3 c = mix(vec3(0.86, 0.12, 0.02), vec3(1.0, 0.36, 0.03), smoothstep(0.08, 0.3, f)); c = mix(c, vec3(1.0, 0.66, 0.12), smoothstep(0.3, 0.55, f)); c = mix(c, vec3(1.0, 0.9, 0.48), smoothstep(0.62, 0.95, f)); // край — красный, середина — жёлтая
  gl_FragColor = vec4(c * mix(1.0, uHdr, 0.45), a * 0.9);
#include <colorspace_fragment>
}` }));
    this.m = new THREE.Mesh(g, this.mat); this.m.frustumCulled = false; this.m.renderOrder = 8; this.m.visible = false; scene.add(this.m); this.n = 0; this.t = 0;
  }
  begin(dt) { this.t += dt; this.n = 0; }
  // язык: место, высота, ширина, сила 0…1, номер (у каждого своё движение)
  put(x, y, z, h, w, k, seed) { const i = this.n; if (i >= MAX || k <= 0.02) return; this.n++; this.p.setXYZW(i, x, y, z, h); this.s.setXYZW(i, seed, k, w, 0); }
  // пятно огня радиуса R: языки по спирали, в середине выше
  pool(x, y, z, R, k, seed = 0, V = null) { const L = this._L || (this._L = []); L.length = 0; const n = Math.min(26, Math.round(8 + R * 6.4)); for (let i = 0; i < n; i++) { const r = Math.sqrt((i + 0.4) / n) * R * (0.35 + 0.65 * k), a = i * 2.39996 + seed; const px = Math.cos(a) * r, pz = Math.sin(a) * r; L.push([px, pz, (2.3 - 1.0 * r / R) * (0.7 + 0.45 * ((i * 0.618) % 1)) * (0.4 + 0.6 * k), 0.9 + 0.35 * ((i * 0.377) % 1), (i * 0.618 + seed) % 1, V ? px * V.x + pz * V.z : 0]); }
    if (V) L.sort((p, q) => q[5] - p[5]); /* дальние — первыми */ for (const q of L) this.put(x + q[0], y, z + q[1], q[2], q[3], k, q[4]); }
  end() { const n = this.n; this.m.visible = n > 0; this.geo.instanceCount = n; if (n) { this.p.needsUpdate = this.s.needsUpdate = true; this.mat.uniforms.uT.value = this.t % 1000; } }
}
