// Зал гаража «Палм Раш» (этап 4, концепт 07): машина героя на круге с неоновым кольцом, за открытой стеной — закат над
// заливом и город, на стене — неон «Palm Rush», диски и щит с инструментами. Отдельная сцена: на время визита машина
// героя (её группа) переезжает сюда; краска, диски и ремонт меняются на ней же и видны сразу. Что купить — game.garage*.
import * as THREE from 'three';
import { Batch } from './geom.js';
import { makeMain, makeDepth, canvasTex, U } from './gfx.js';

const PI = Math.PI;
const PR = 3.2; // радиус круга

function sunsetTex() {
  return canvasTex(512, 256, (g, w, h) => {
    const s = g.createLinearGradient(0, 0, 0, h * 0.62); s.addColorStop(0, '#4a2f8a'); s.addColorStop(0.5, '#ff6fa0'); s.addColorStop(1, '#ffb878'); g.fillStyle = s; g.fillRect(0, 0, w, h);
    g.fillStyle = '#fff0c8'; g.beginPath(); g.arc(w * 0.56, h * 0.56, 26, 0, 7); g.fill();
    // город за заливом: башни с огнями
    for (let i = 0; i < 40; i++) { const x = w * 0.3 + i * 7.5, bh = 14 + (i * 37 % 46); g.fillStyle = i % 3 ? '#5a3a7a' : '#4a2f6a'; g.fillRect(x, h * 0.6 - bh, 6.5, bh); g.fillStyle = '#ffd98a'; for (let k = 4; k < bh; k += 6) if ((i * 7 + k) % 3) g.fillRect(x + 2, h * 0.6 - k, 2, 2); }
    const sea = g.createLinearGradient(0, h * 0.6, 0, h); sea.addColorStop(0, '#ff9ab8'); sea.addColorStop(0.25, '#3fb8c0'); sea.addColorStop(1, '#1a5a7a'); g.fillStyle = sea; g.fillRect(0, h * 0.6, w, h * 0.4);
    g.fillStyle = 'rgba(255,230,190,0.55)'; for (let i = 0; i < 16; i++) g.fillRect(w * 0.47 + (i * 53 % 50) - 20, h * 0.63 + i * 5, 34 - i * 1.5, 2);
    // пальмы на переднем плане
    g.strokeStyle = '#2a1a3a'; g.fillStyle = '#2a1a3a';
    for (const [x0, top] of [[w * 0.12, h * 0.12], [w * 0.22, h * 0.24], [w * 0.88, h * 0.08]]) {
      g.lineWidth = 7; g.beginPath(); g.moveTo(x0, h); g.quadraticCurveTo(x0 - 18, h * 0.55, x0 + 6, top); g.stroke();
      g.lineWidth = 4; for (let i = 0; i < 8; i++) { const a = -2.8 + i * 0.42; g.beginPath(); g.moveTo(x0 + 6, top); g.quadraticCurveTo(x0 + 6 + Math.cos(a) * 34, top + Math.sin(a) * 34 - 8, x0 + 6 + Math.cos(a) * 62, top + Math.sin(a) * 38 + 16); g.stroke(); }
    }
  }, false);
}
function neonTex() {
  return canvasTex(512, 160, (g, w, h) => {
    g.clearRect(0, 0, w, h); g.font = 'italic 700 92px Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    for (const [blur, col] of [[28, '#ff2f8a'], [12, '#ff5fae'], [0, '#ffe0f0']]) { g.shadowColor = '#ff2f8a'; g.shadowBlur = blur; g.fillStyle = col; g.fillText('Palm Rush', w / 2, h / 2 + 4); }
  }, false);
}

export class GarageHall {
  constructor(engine) {
    this.e = engine; this.car = null; this.t = 0; this.spin = 0; this.envDirty = true;
    const sc = this.scene = new THREE.Scene(); sc.background = new THREE.Color(0x24183a);
    this.cam = new THREE.PerspectiveCamera(32, 1, 0.3, 140);
    const h = new THREE.HemisphereLight(0xffd8e8, 0x3a2a4a, PI * 0.75); sc.add(h);
    const d = new THREE.DirectionalLight(0xffb070, PI * 1.1); d.position.set(10, 7, 3); d.castShadow = true; d.shadow.mapSize.set(2048, 2048);
    const S = d.shadow.camera; S.left = -8; S.right = 8; S.top = 8; S.bottom = -8; S.near = 1; S.far = 40; d.shadow.bias = -0.0006; d.shadow.normalBias = 0.04; sc.add(d);
    const f = new THREE.DirectionalLight(0xff6fb0, PI * 0.35); f.position.set(-8, 5, 6); sc.add(f);
    sc.userData.sunW = new THREE.Vector3(10, 7, 3).normalize();
    const mat = makeMain(), depth = makeDepth(), b = new Batch();
    const mesh = (bb, o = {}) => { const m = new THREE.Mesh(bb.build(), o.mat || mat); m.castShadow = o.cast !== false; m.receiveShadow = true; m.customDepthMaterial = depth; return m; };
    // пол: тёмная плитка; круг — светлый, с неоновым кольцом
    const ft = canvasTex(256, 256, (g, w) => { g.fillStyle = '#3a2f4c'; g.fillRect(0, 0, w, w); g.strokeStyle = '#2c2238'; g.lineWidth = 3; for (let i = 0; i <= 4; i++) { g.beginPath(); g.moveTo(i * w / 4, 0); g.lineTo(i * w / 4, w); g.stroke(); g.beginPath(); g.moveTo(0, i * w / 4); g.lineTo(w, i * w / 4); g.stroke(); } });
    ft.repeat.set(10, 10); const floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 40).rotateX(-PI / 2), new THREE.MeshLambertMaterial({ map: ft })); floor.receiveShadow = true; sc.add(floor);
    b.cyl(0, 0, 0, PR, PR, 0.12, 56, 0xe0d8ea); b.cyl(0, 0.12, 0, PR - 0.25, PR - 0.25, 0.005, 56, 0xcfc4dc);
    // задняя стена: щит с инструментами, полка с дисками, шкафы
    b.box(0, 0, -6.4, 16, 5.6, 0.3, 0x3a2c4e); b.box(0, 5.6, -3, 16, 0.25, 7, 0x2a2038);
    b.box(-4.6, 1.1, -6.2, 3.2, 1.8, 0.08, 0x5a4a70); for (let i = 0; i < 9; i++) b.box(-5.9 + i * 0.32, 1.4 + (i % 3) * 0.45, -6.12, 0.06, 0.34, 0.05, i % 2 ? 0xd8dde6 : 0xff8a3c);
    b.box(-4.6, 0, -6.0, 3.4, 0.95, 0.7, 0xc8324e); b.box(-4.6, 0.95, -6.0, 3.5, 0.06, 0.75, 0xd8d8e0); for (let i = 0; i < 3; i++) b.box(-5.7 + i * 1.1, 0.25, -5.64, 0.9, 0.04, 0.02, 0x2a2030);
    b.box(2.6, 0.5, -6.15, 3.6, 0.08, 0.4, 0x8a8a9a); b.box(2.6, 2.0, -6.15, 3.6, 0.08, 0.4, 0x8a8a9a);
    b.push(new THREE.Matrix4().makeRotationX(PI / 2));
    for (let r = 0; r < 2; r++) for (let i = 0; i < 4; i++) { const x = 1.2 + i * 0.95, y = 0.95 + r * 1.5; b.cyl(x, -6.0, -y, 0.4, 0.4, 0.22, 18, 0x2a2830); b.cyl(x, -5.79, -y, 0.3, 0.3, 0.02, 14, [0xf2c14e, 0xd8dde6, 0xd8dde6, 0xf2c14e][(i + r) % 4]); }
    b.pop();
    // слева стены нет — терраса с перилами и закат над заливом (как на концепте 07); потолочные балки
    b.box(-7.6, 0.95, -0.3, 0.08, 0.06, 12.2, 0xd8d8e0); for (let i = 0; i < 9; i++) b.box(-7.6, 0, -6.2 + i * 1.5, 0.07, 0.95, 0.07, 0xd8d8e0);
    for (let i = 0; i < 3; i++) b.box(0, 5.3, -5 + i * 2.6, 16, 0.3, 0.28, 0x2a2038);
    sc.add(mesh(b));
    // неоновое кольцо круга и вывеска
    this.ring = new THREE.Mesh(new THREE.TorusGeometry(PR + 0.04, 0.05, 6, 72).rotateX(PI / 2), new THREE.MeshBasicMaterial({ color: 0xff4fa0, toneMapped: false })); this.ring.position.y = 0.1; sc.add(this.ring);
    const glow = new THREE.Mesh(new THREE.RingGeometry(PR - 0.1, PR + 0.55, 72).rotateX(-PI / 2), new THREE.MeshBasicMaterial({ color: 0xff4fa0, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })); glow.position.y = 0.02; sc.add(glow); this.glow = glow;
    const nt = neonTex(), sign = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 1.12), new THREE.MeshBasicMaterial({ map: nt, transparent: true, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending })); sign.position.set(-4.4, 3.7, -6.2); sc.add(sign);
    // открытая сторона слева: закат, залив, город, пальмы
    const sky = new THREE.Mesh(new THREE.PlaneGeometry(44, 22), new THREE.MeshBasicMaterial({ map: sunsetTex(), toneMapped: false })); sky.position.set(-22, 6, -2); sky.rotation.y = PI / 2; sc.add(sky);
    this.holder = new THREE.Group(); this.holder.position.y = 0.12; sc.add(this.holder);
  }
  // машина переезжает в зал (её группа), при выходе — обратно на улицу на прежнее место
  open(car) {
    if (this.car) this.close();
    const g = car.group; this.car = car; this.was = { parent: g.parent, p: g.position.clone(), q: g.quaternion.clone() };
    if (g.parent) g.parent.remove(g); this.holder.add(g); g.position.set(0, 0, 0); g.quaternion.identity();
    this.spin = -0.55; this.t = 0; this.envDirty = true;
  }
  close() {
    const c = this.car; if (!c) return; const g = c.group; this.holder.remove(g);
    if (this.was.parent) this.was.parent.add(g); g.position.copy(this.was.p); g.quaternion.copy(this.was.q); this.car = null;
  }
  update(dt) {
    this.t += dt; this.spin += dt * 0.22; this.holder.rotation.y = this.spin;
    this.glow.material.opacity = 0.18 + Math.sin(this.t * 2.2) * 0.06;
  }
  render() {
    const e = this.e, w = e.width, h = e.height, port = h > w, cam = this.cam;
    cam.aspect = w / h; cam.fov = port ? 48 : 30; const k = port ? 1.35 : 1;
    cam.position.set(7.4 * k, 3.0 * k, 8.6 * k); cam.lookAt(0, 0.9, 0);
    cam.setViewOffset(w, h, port ? 0 : w * 0.12, port ? h * 0.18 : h * 0.03, w, h); cam.updateProjectionMatrix();
    const n = U.uNight.value; U.uNight.value = 0.45; // закат
    e.viewport = null; e.renderer.setScissorTest(false); e.renderer.setViewport(0, 0, w, h); e.renderer.shadowMap.needsUpdate = true;
    const env = e.env, uE = U.uEnv ? U.uEnv.value : null;
    if (env && env.snapshot && U.uEnv) {
      if (this.envDirty) { this.envDirty = false; this.envTex = env.snapshot(this.scene, 0, 1.1, 0, [this.holder]); }
      if (this.envTex) { U.uEnv.value = this.envTex; if (U.uEnvK) U.uEnvK.value.set(1, 1, 0, 0); }
    }
    e.render(this.scene, cam);
    if (U.uEnv) { U.uEnv.value = uE; if (U.uEnvK && env && env.K) U.uEnvK.value.copy(env.K); }
    U.uNight.value = n;
  }
}
