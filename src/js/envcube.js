// Отражения на машинах (этап 13). Вокруг машины игрока снимается маленькая панорама города — кубическая карта: шесть граней,
// по одной за кадр, с уменьшенными копиями (по ним отражение размывается на матовых местах). Материал машины (models.js, carMat)
// берёт из панорамы цвет по отражённому лучу: в лаке, стёклах и дисках видны небо, дома, фонари и неон.
// Уровни графики: высокая — 256 точек на грань и грань за кадр; средняя — 128 точек и грань через кадр; низкая и минимальная —
// в панораме одно небо (пересчитывается, только когда меняются время суток или погода), город в отражениях не рисуется.
import * as THREE from 'three';
import { U } from './gfx.js';

const NEAR = 0.25, FAR = 150;
export const ENV = { size: { high: 256, mid: 128, low: 64, min: 64 }, far: FAR };

export class EnvCube {
  constructor(renderer, sky) {
    this.r = renderer; this.sky = sky; this.ok = true; this.hdr = true; this.size = 0; this.rt = null; this.cc = null;
    this.kind = 'off'; this.every = 1; this.face = 0; this.tick = 0; this.filled = false; this.skyKey = ''; this.shots = 0;
    this.K = new THREE.Vector4(); // значения uEnvK для города (салон и гараж на время своего кадра ставят свои)
    this._p = new THREE.Vector3(); this._s = new THREE.Vector3();
    this.room = null; this.roomCC = null; // панорама салона и гаража (showroom.js)
  }
  // q — уровень графики; hdr — умеет ли видеокарта буферы с запасом яркости (иначе в карте обычные 8 бит на цвет)
  setQuality(q, hdr) {
    const kind = q === 'high' || q === 'mid' ? 'city' : 'sky', size = ENV.size[q] || 64;
    this.every = q === 'mid' ? 2 : 1;
    if (kind === this.kind && size === this.size && !!hdr === this.hdr0) return;
    this.kind = kind; this.hdr0 = !!hdr; this.hdr = !!hdr; this.build(size);
  }
  make(size) {
    const rt = new THREE.WebGLCubeRenderTarget(size, { type: this.hdr ? THREE.HalfFloatType : THREE.UnsignedByteType, format: THREE.RGBAFormat, generateMipmaps: true,
      minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, depthBuffer: true, stencilBuffer: false });
    const cc = new THREE.CubeCamera(NEAR, FAR, rt); cc.coordinateSystem = this.r.coordinateSystem; cc.updateCoordinateSystem();
    // проверка: видеокарта должна принять такой буфер, иначе отражений просто нет (игра идёт как раньше)
    const r = this.r, gl = r.getContext(), prev = r.getRenderTarget(), pf = r.getActiveCubeFace(), pm = r.getActiveMipmapLevel();
    r.setRenderTarget(rt, 0); const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE; r.setRenderTarget(prev, pf, pm);
    return { rt, cc, ok };
  }
  build(size) {
    this.dispose(); this.size = size; this.filled = false; this.skyKey = ''; this.face = 0;
    let m = this.make(size);
    if (!m.ok && this.hdr) { m.rt.dispose(); this.hdr = false; m = this.make(size); }
    this.ok = m.ok; this.rt = m.rt; this.cc = m.cc;
    if (!this.ok) { m.rt.dispose(); this.rt = null; this.cc = null; }
    U.uEnv.value = this.ok ? this.rt.texture : null;
    this.K.set(this.ok ? 1 : 0, 8 - Math.log2(size), this.kind === 'sky' ? 1 : 0, 0); U.uEnvK.value.copy(this.K);
  }
  dispose() { if (this.rt) this.rt.dispose(); this.rt = null; this.cc = null; if (this.room) this.room.dispose(); this.room = null; this.roomCC = null; }
  // съёмка граней faces из точки (x, y, z): root — что рисовать (сцена или одно небо), hide — что спрятать на время съёмки.
  // city: true — это город: небо показывается и ставится вокруг точки съёмки, карта теней не пересчитывается (берётся от прошлого кадра)
  shoot(rt, cc, root, x, y, z, faces, hide, city) {
    const r = this.r, sky = this.sky.mesh, tex = rt.texture;
    const prev = r.getRenderTarget(), pf = r.getActiveCubeFace(), pm = r.getActiveMipmapLevel(), ac = r.autoClear;
    const sm = r.shadowMap.autoUpdate, nu = r.shadowMap.needsUpdate, sv = sky.visible;
    if (city) { r.shadowMap.autoUpdate = false; r.shadowMap.needsUpdate = false; this._p.copy(sky.position); this._s.copy(sky.scale); sky.visible = true; sky.position.set(x, y, z); sky.scale.setScalar(FAR * 0.9); sky.updateMatrixWorld(); this.sky.uni.uDisc.value = 0; }
    const hid = []; if (hide) for (const o of hide) if (o && o.visible) { o.visible = false; hid.push(o); }
    cc.position.set(x, y, z); cc.updateMatrixWorld(true);
    // пока панорама снимается, сама она никому не видна: читать текстуру, в которую идёт рисование, нельзя (да и отражения отражений ни к чему)
    const uE = U.uEnv.value, uK = U.uEnvK.value.x; U.uEnv.value = null; U.uEnvK.value.x = 0;
    r.autoClear = true;
    const mau = tex.mipmapsAutoUpdate;
    for (let i = 0; i < faces.length; i++) {
      tex.mipmapsAutoUpdate = i === faces.length - 1; // уменьшенные копии считаются один раз — после последней грани
      r.setRenderTarget(rt, faces[i]); r.render(root, cc.children[faces[i]]);
    }
    tex.mipmapsAutoUpdate = mau; this.shots += faces.length; U.uEnv.value = uE; U.uEnvK.value.x = uK;
    for (const o of hid) o.visible = true;
    if (city) { this.sky.uni.uDisc.value = 1; sky.visible = sv; sky.position.copy(this._p); sky.scale.copy(this._s); sky.updateMatrixWorld(); r.shadowMap.autoUpdate = sm; r.shadowMap.needsUpdate = nu; }
    r.setRenderTarget(prev, pf, pm); r.autoClear = ac;
  }
  // шаг кадра: (x, y, z) — середина машины игрока на высоте метра над дорогой; hide — сама машина и люди (водитель сидит в точке съёмки);
  // ready — карта теней города уже есть (до первого кадра города в панораме одно небо)
  update(scene, x, y, z, hide, night, rain, ready) {
    if (!this.ok || !this.rt) return;
    if (this.kind === 'sky' || !this.filled) {
      const key = Math.round(night * 60) + '|' + Math.round((rain || 0) * 30);
      if (key !== this.skyKey || !this.filled) { this.skyKey = key; this.shoot(this.rt, this.cc, this.sky.mesh, x, y, z, ALL, null, true); this.filled = true; }
      if (this.kind === 'sky') return;
    }
    if (!ready || (this.tick++ % this.every)) return;
    this.shoot(this.rt, this.cc, scene, x, y, z, [this.face], hide, true); this.face = (this.face + 1) % 6;
  }
  // панорама салона или гаража: все шесть граней сразу (сцена маленькая), машина на время съёмки прячется
  snapshot(scene, x, y, z, hide) {
    if (!this.ok) return null;
    if (!this.room) { const m = this.make(128); if (!m.ok) { m.rt.dispose(); return null; } this.room = m.rt; this.roomCC = m.cc; }
    this.shoot(this.room, this.roomCC, scene, x, y, z, ALL, hide, false);
    return this.room.texture;
  }
}
const ALL = [0, 1, 2, 3, 4, 5];
