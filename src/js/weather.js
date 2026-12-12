// Погода: дождь приходит и уходит сам. rain — сила дождя 0…1, wet — насколько мокра земля 0…1 (намокает быстро, сохнет медленно).
// Всё, что зависит от погоды, читает общие числа U.uRain и U.uWet (шейдеры) или поля этого объекта (свет, звук, езда).
import * as THREE from 'three';
import { U } from './gfx.js';
import { rng } from './geom.js';

export class Weather {
  constructor(seed = 20261206) {
    this.R = rng(seed); this.rain = 0; this.wet = 0; this.on = true; this.force = null;
    this.raining = false; this.left = 95 + this.R() * 60; this.peak = 0; // первый дождь — через полторы-две с половиной минуты игры
    this.events = []; // 'start' | 'stop' — для подсказки игроку; 'thunder' — раскат грома (звук)
    this.thunder = 9 + this.R() * 14; this.TR = rng(seed ^ 0x51ed); // гром считает свой счётчик случайных чисел: расписание дождя от него не меняется
  }
  // дождь по заказу (глава сюжета «Маяк погас»): начинается сейчас и идёт не меньше sec секунд. Если дождь выключен в настройках — не начнётся
  storm(sec = 120) { if (!this.on || this.force != null) return false; this.left = this.raining ? Math.max(this.left, sec) : sec; this.raining = true; this.peak = Math.max(this.peak, 0.9); return true; }
  update(dt) {
    let want = 0;
    if (this.force != null) want = this.force;
    else if (this.on) {
      this.left -= dt;
      if (this.left <= 0) { this.raining = !this.raining; this.left = this.raining ? 70 + this.R() * 65 : 170 + this.R() * 160; this.peak = 0.6 + this.R() * 0.4; }
      want = this.raining ? this.peak : 0;
    }
    const was = this.rain > 0.3;
    // дождь набирает силу секунд за десять, стихает за шесть
    this.rain += Math.max(-dt / 6, Math.min(dt / 10, want - this.rain));
    if (this.rain > 0.04) this.wet = Math.min(1, this.wet + dt * this.rain / 5); else this.wet = Math.max(0, this.wet - dt / 70);
    const is = this.rain > 0.3;
    if (is !== was) this.events.push(is ? 'start' : 'stop');
    // в сильный дождь время от времени гремит гром
    if (this.rain > 0.55) { this.thunder -= dt; if (this.thunder <= 0) { this.thunder = 16 + this.TR() * 30; this.events.push('thunder'); } }
    U.uRain.value = this.rain; U.uWet.value = this.wet;
  }
}

// Струи дождя: один прямоугольник во весь кадр поверх города. Камера смотрит всегда под одним углом, поэтому струи можно
// рисовать прямо на экране: три слоя (ближний — редкие длинные быстрые, дальний — частые короткие), у каждой струи своё место
// в клетке, своя длина и скорость. Заодно лёгкая серая дымка. Альфу кадра слой не трогает (в ней метка луж).
export function makeRain() {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  const m = new THREE.ShaderMaterial({
    uniforms: { uRain: U.uRain, uTime: U.uTime, uNight: U.uNight, uAspect: { value: 1.78 }, uLayers: { value: 3 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `uniform float uRain; uniform float uTime; uniform float uNight; uniform float uAspect; uniform float uLayers; varying vec2 vUv;
float h1(float n){ return fract(sin(n * 91.345) * 47453.5453); }
float layer(vec2 uv, float cols, float rows, float speed, float seed, float dens){
  uv.x += uv.y * 0.13;
  float gx = uv.x * cols * uAspect, col = floor(gx), hc = h1(col + seed);
  float gy = uv.y * rows + uTime * speed * (0.8 + 0.4 * hc) + hc * 23.0, row = floor(gy), fy = gy - row, fx = gx - col;
  float id = col * 7.13 + row * 3.71 + seed;
  float x0 = 0.25 + 0.5 * h1(id * 1.7), len = 0.3 + 0.5 * h1(id * 0.37 + 2.0);
  return step(h1(id), dens) * smoothstep(0.075, 0.0, abs(fx - x0)) * smoothstep(0.0, 0.05, fy) * (1.0 - smoothstep(0.0, len, fy));
}
void main(){
  float k = smoothstep(0.02, 0.5, uRain), d = 0.16 + 0.38 * uRain;
  float a = layer(vUv, 24.0, 4.6, 8.0, 1.0, d) * 0.5;
  if (uLayers > 1.5) a += layer(vUv, 40.0, 7.5, 10.5, 7.0, d) * 0.36;
  if (uLayers > 2.5) a += layer(vUv, 64.0, 11.0, 12.5, 13.0, d) * 0.24;
  vec3 drop = mix(vec3(0.62, 0.72, 0.86), vec3(0.34, 0.36, 0.62), uNight), haze = mix(vec3(0.22, 0.27, 0.34), vec3(0.02, 0.015, 0.045), uNight);
  float sa = clamp(a, 0.0, 1.0) * 0.62 * k, ha = 0.055 * k;
  gl_FragColor = vec4(mix(haze, drop, sa / max(sa + ha, 1e-4)), sa + ha * (1.0 - sa));
#include <colorspace_fragment>
}`,
    transparent: true, depthTest: false, depthWrite: false, toneMapped: false,
    blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
  });
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 40; mesh.visible = false; mesh.name = 'rain';
  return mesh;
}
