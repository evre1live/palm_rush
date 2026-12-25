// Рендерер, камеры (изометрическая и с перспективой — виды этапа 11.1), небо, свет и тени.
import * as THREE from 'three';
import { CAM, CF, CR } from './config.js';
import { Post } from './post.js';
import { U } from './gfx.js';
import { Sky } from './sky.js';
import { EnvCube } from './envcube.js';

softShadows();
const HDR = 2.8; // во сколько раз вечерние огни ярче белого при включённой обработке кадра

const PI = Math.PI;
// ночное освещение: лунный свет и небо (линейные доли света на белой поверхности) — тёмно-синие, чтобы огни города выделялись
export const NIGHT = { sun: [0.056, 0.058, 0.135], fill: [0.024, 0.02, 0.052], sky: [0.054, 0.046, 0.108], ground: [0.036, 0.026, 0.054] };
const lerp = (a, b, t) => a + (b - a) * t;

// высота солнца, градусы (этап 6): днём (золотой час), на закате — низко, тени пальм длинные; ночью — «луна»
export const SUN = { day: 34, low: 11, moon: 22 };
// Полутень по расстоянию (этап 22): у ног и колёс край тени чёткий, у тени кроны с восьми метров — мягкий, как у настоящего солнца.
// Карта теней отдаёт только «закрыто или нет», поэтому расстояние до заслона узнаётся тремя сравнениями с запасом по глубине
// (заслон хотя бы в 0, 2 и 6 м): какая доля закрыта на каждом — так далеко он и стоит. Глубина карты — около 420 м.
function softShadows() {
  const C = THREE.ShaderChunk, a = 'shadow = (\n\t\t\t\t\ttexture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( 0, 5, phi )', s = C.shadowmap_pars_fragment, i = s.indexOf(a), end = ') * 0.2;'; if (i < 0 || C._pr) return;
  const j = s.indexOf(end, i) + end.length; C._pr = true;
  C.shadowmap_pars_fragment = s.slice(0, i) + `if ( shadowRadius > 2.5 ) {
    vec2 wr = texelSize * 11.0; float s0 = 0.0, s2 = 0.0, s6 = 0.0;
    for ( int k = 0; k < 4; k ++ ) { vec2 o = shadowCoord.xy + vogelDiskSample( k, 4, phi ) * wr; s0 += 1.0 - texture( shadowMap, vec3( o, shadowCoord.z ) ); s2 += 1.0 - texture( shadowMap, vec3( o, shadowCoord.z - 2.0 / 420.0 ) ); s6 += 1.0 - texture( shadowMap, vec3( o, shadowCoord.z - 6.0 / 420.0 ) ); }
    if ( s0 > 0.001 ) {
      vec2 pr = texelSize * ( 1.5 + 3.5 * s2 / s0 + 6.5 * s6 / s0 ); shadow = 0.0;
      for ( int k = 0; k < 12; k ++ ) shadow += texture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( k, 12, phi ) * pr, shadowCoord.z ) );
      shadow /= 12.0;
    }
  } else ` + s.slice(i, j) + s.slice(j);
}
export class Engine {
  constructor(canvas) {
    this.canvas = canvas;
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance', stencil: true });
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.NoToneMapping;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    r.localClippingEnabled = true; // катер под мостом: то, что выше низа пролёта, не рисуется (этап 8)
    r.setClearColor(0x157f78, 1);
    this.scene = new THREE.Scene();
    this.camera = this.ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, 120, 520);
    this.persp = new THREE.PerspectiveCamera(55, 1, 0.8, 320); // виды «следом», «сзади» и «сверху»; ближе 0,8 м не рисуется (листва, столбы у самой камеры)
    this.mode = 'iso';
    // туман есть всегда (иначе при смене вида все материалы пересобираются), но действует только в виде «сзади»
    this.scene.fog = new THREE.Fog(0xf3d3c6, 1e6, 1e6 + 1);
    this.sky = new Sky(); this.scene.add(this.sky.mesh);
    this.dirF = new THREE.Vector3(CF.x * Math.cos(CAM.pitch), -Math.sin(CAM.pitch), CF.z * Math.cos(CAM.pitch));
    this.target = new THREE.Vector3();
    this.zoom = 1; this.viewH = CAM.viewH; this.aspect = 1; this.halfW = 1; this.halfH = 1;
    this.pixelRatio = 1; this.baseRatio = 1; this.scale = 1; this.quality = 'high'; // scale — чёткость (доля точек экрана): автоподбор снижает её раньше уровня графики
    this.viewport = null; // {x,y,w,h} в CSS-пикселях — окно предпросмотра

    // свет
    this.sun = new THREE.DirectionalLight(0xffffff, 1);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0005; this.sun.shadow.normalBias = 0.05; this.sun.shadow.radius = 2.2;
    this.sun.shadow.camera.near = 1; this.sun.shadow.camera.far = 420;
    this.fill = new THREE.DirectionalLight(0xffffff, 1);
    this.fill.position.set(0.9, 0.55, 0.25);
    this.hemi = new THREE.HemisphereLight(0xffffff, 0xffffff, 1);
    this.scene.add(this.sun, this.sun.target, this.fill, this.hemi);
    this.sunDir = new THREE.Vector3();
    this.night = 0;
    this.post = new Post(r);
    this.env = new EnvCube(r, this.sky); // отражения на машинах (этап 13)
    this.setNight(0);
    this.setQuality('high');
  }
  setQuality(q) {
    this.quality = q;
    const weak = q === 'low' || q === 'min';
    const dpr = Math.min(window.devicePixelRatio || 1, weak ? 1 : q === 'mid' ? 1.5 : 2);
    this.baseRatio = dpr; this.pixelRatio = dpr * this.scale;
    // карта теней: на высокой графике 4096 точек (этап 13: тени листьев, столбов и людей вдвое чётче), на средней 2048, на слабой 1024
    const ms = weak ? 1024 : q === 'high' && this.renderer.capabilities.maxTextureSize >= 8192 ? 4096 : 2048;
    this.sun.castShadow = q !== 'min'; // на самом слабом уровне теней нет вовсе
    if (this.sun.shadow.mapSize.x !== ms) { this.sun.shadow.mapSize.set(ms, ms); if (this.sun.shadow.map) { this.sun.shadow.map.dispose(); this.sun.shadow.map = null; } }
    this.sun.shadow.radius = weak ? 1.2 : q === 'high' ? 3 : 2.2; // больше 2,5 — тени с полутенью по расстоянию (этап 22, softShadows)
    U.uLitK.value.set(q === 'min' ? 0 : 1, weak ? 0 : 1, q === 'high' ? 46 : 26, 0); // блеск и мелкий рельеф вблизи (этап 22)
    this.syncShadowSkip();
    // обработка кадра (свечение, цвет) — на средней и высокой графике; на слабой кадр идёт прямо на экран, как раньше
    this.post.on = this.post.ok && !weak && !this.noPost; this.post.samples = q === 'high' ? 4 : 2; if (!this.post.on) this.post.dispose();
    this.post.aoOn = q === 'high'; // затенение в углах проходом по кадру (этап 13.2) — только на высокой графике
    U.uHdr.value = this.post.on ? HDR : 1;
    this.env.setQuality(q, this.post.ok && !this.noPost);
    this.resize();
  }
  // чёткость кадра (этап 12.1): 1 — все точки уровня графики, меньше — кадр мельче и растягивается на экран
  setScale(k) { k = Math.max(0.5, Math.min(1, k)); if (Math.abs(k - this.scale) < 1e-3) return; this.scale = k; this.pixelRatio = this.baseRatio * k; this.resize(); }
  resize() {
    const w = this.canvas.clientWidth || window.innerWidth, h = this.canvas.clientHeight || window.innerHeight;
    this.width = w; this.height = h;
    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.setSize(w, h, false);
    this.updateFrustum();
  }
  updateFrustum() {
    const vp = this.viewport;
    const w = vp ? vp.w : this.width, h = vp ? vp.h : this.height;
    const a = this.aspect = w / Math.max(1, h);
    const V = this.viewH / this.zoom;
    if (a >= 1) { this.halfH = V / 2; this.halfW = this.halfH * a; }
    else { this.halfW = V * 0.56; this.halfH = this.halfW / a; }
    const c = this.camera;
    c.left = -this.halfW; c.right = this.halfW; c.top = this.halfH; c.bottom = -this.halfH;
    c.updateProjectionMatrix();
    this.persp.aspect = a; this.persp.updateProjectionMatrix();
  }
  // вид камеры: iso — изометрия (как всегда), остальные — камера с перспективой. far — дальность (туман тает к ней) для вида «сзади»
  setView(mode, far = 320) {
    const iso = mode === 'iso';
    this.mode = mode; this.camera = iso ? this.ortho : this.persp;
    U.uBill.value = iso ? 0 : 1; this.syncShadowSkip();
    this.sky.mesh.visible = mode === 'chase';
    const f = this.scene.fog;
    this.viewFar = far; this.mistK = -1; // туман пересчитает setMist
    if (mode === 'chase') { f.near = far * 0.36; f.far = far * 0.94; } else { f.near = 1e6; f.far = 1e6 + 1; }
    if (this.persp.far !== far) { this.persp.far = far; this.persp.updateProjectionMatrix(); }
    this.shadowDirty = true;
  }
  // тень через кадр: на низкой графике — всегда, на средней — в видах с перспективой (этап 1: там тень — почти половина цены кадра)
  syncShadowSkip() { const q = this.quality; this.shadowSkip = q === 'low' || (q === 'mid' && !!this.mode && this.mode !== 'iso'); this.renderer.shadowMap.autoUpdate = !this.shadowSkip; this.renderer.shadowMap.needsUpdate = true; }
  // камера с перспективой: из точки eye смотрит на target; тени — коробка size × size вокруг точки sc на земле
  lookPersp(eye, target, up, fov, sc, size) {
    const c = this.persp;
    if (Math.abs(c.fov - fov) > 0.01) { c.fov = fov; c.updateProjectionMatrix(); }
    c.position.copy(eye); c.up.copy(up); c.lookAt(target); c.updateMatrixWorld();
    this.target.copy(target);
    if (this.mode === 'chase') this.sky.update(c, U.uTime.value);
    this.tick = (this.tick || 0) + 1;
    if (this.shadowSkip && (this.tick & 1) && !this.shadowDirty) return;
    this.shadowDirty = false;
    this.aimShadow(sc, size, size);
  }
  // 0 — золотой час, 0,5 — закат, 1 — ночь: улицы тёмные, светят фонари, окна, неон и фары (свет фонарей — карта света, lightmap.js)
  setNight(n) {
    this.night = n; this.shadowDirty = true;
    const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
    const el = (n < 0.5 ? lerp(SUN.day, SUN.low, sm(0, 0.5, n)) : lerp(SUN.low, SUN.moon, sm(0.5, 0.8, n))) * PI / 180; // этап 6: к закату солнце опускается до 11° — длинные тени; ночью свет луны с той же стороны
    const hx = -0.6, hz = 0.8;
    this.sunDir.set(hx * Math.cos(el), Math.sin(el), hz * Math.cos(el)).normalize(); U.uSunW.value.copy(this.sunDir);
    // цвета заданы в линейном пространстве (доля света на белой поверхности): день → закат → ночь
    const t = n < 0.5 ? n * 2 : n * 2 - 1;
    const L3 = (o, d, e, f) => { const a = n < 0.5 ? d : e, b = n < 0.5 ? e : f; o.setRGB(lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)); };
    L3(this.sun.color, [1.02, 0.83, 0.555], [0.92, 0.42, 0.21], NIGHT.sun); this.sun.intensity = PI;
    L3(this.fill.color, [0.13, 0.115, 0.17], [0.14, 0.095, 0.24], NIGHT.fill); this.fill.intensity = PI;
    L3(this.hemi.color, [0.35, 0.40, 0.56], [0.42, 0.33, 0.60], NIGHT.sky); L3(this.hemi.groundColor, [0.31, 0.27, 0.29], [0.40, 0.26, 0.37], NIGHT.ground); this.hemi.intensity = PI;
    // дождь: солнце за тучами — прямой свет слабее и серее, тени мягче, рассеянный свет холоднее
    const r = this.rain || 0;
    if (r > 0.002) {
      const g = (c, k, cool) => { const l = c.r * 0.3 + c.g * 0.59 + c.b * 0.11; c.setRGB((c.r + (l * 0.9 - c.r) * cool) * k, (c.g + (l - c.g) * cool) * k, (c.b + (l * 1.14 - c.b) * cool) * k); };
      g(this.sun.color, 1 - 0.55 * r, 0.6 * r); g(this.fill.color, 1 - 0.2 * r, 0.5 * r); g(this.hemi.color, 1 - 0.06 * r, 0.55 * r); g(this.hemi.groundColor, 1 - 0.1 * r, 0.5 * r);
    }
    this.sun.shadow.intensity = 1 - 0.6 * r;
    U.uBnc.value.copy(this.sun.color).multiplyScalar(PI * Math.sin(el) * 0.34); U.uSunC.value.copy(this.sun.color).multiplyScalar(PI); U.uBnc.value.g *= 0.86; U.uBnc.value.b *= 0.74; // свет солнца, отражённый землёй (этап 22)
    this.sky.set(n, r, this.sunDir); U.uSkyZ.value.copy(this.sky.uni.uZen.value); U.uSkyH.value.copy(this.sky.uni.uHor.value);
    { const F = this.post && this.post.fx; if (F) { F.air.copy(this.sky.uni.uSunCol.value); F.airB.copy(this.sky.uni.uMid.value); F.airK = (1 - 0.6 * r) * (1 - 0.75 * sm(0.5, 0.9, n)); } } /* воздух (этап 22) */ this.scene.fog.color.copy(this.sky.hor); this.mistK = -1; // небо и дымка у горизонта (вид «сзади»); утренний туман перекрасит заново
  }
  // молния (этап 11.10): на миг город заливает холодный свет — рассеянный и боковой; ночью вспышка заметнее
  setFlash(f) {
    const k = f * (0.7 + 2.6 * this.night);
    const q = 1 - 0.86 * (this.dim || 0); this.hemi.intensity = PI * (1 + 3.2 * k) * q; this.fill.intensity = PI * (1 + 5.5 * k) * q; this.sun.intensity = PI * q; // dim — в помещении налёта погас свет (этап 30)
    this.sky.uni.uFlash.value = f;
  }
  // утренний туман (этап 11.10) в видах с перспективой: туман сцены ближе и светлее; в классике его рисует обработка кадра
  setMist(m, col) {
    if (this.mode === 'iso') return;
    if (Math.abs(m - this.mistK) < 0.002) return; this.mistK = m;
    const f = this.scene.fog, far = this.viewFar || this.persp.far;
    if (this.mode === 'chase') { f.near = far * (0.36 - 0.3 * m); f.far = far * (0.94 - 0.5 * m); }
    else if (m > 0.01) { f.near = far * (0.62 - 0.45 * m); f.far = far * (1.6 - 0.75 * m); } else { f.near = 1e6; f.far = 1e6 + 1; }
    f.color.copy(this.sky.hor).lerp(col, m);
  }
  // сила дождя 0…1: свет пересчитывается, когда она заметно изменилась
  setWeather(r) { if (Math.abs(r - (this.rain || 0)) > 0.004 || (r === 0 && this.rain)) { this.rain = r; this.setNight(this.night); return true; } return false; }
  // камера смотрит на точку target (на земле)
  look(x, z, zoom, y = 0) { // y — высота точки взгляда (машина на эстакаде)
    if (zoom !== undefined && zoom !== this.zoom) { this.zoom = zoom; this.updateFrustum(); }
    this.target.set(x, y, z);
    const c = this.camera;
    c.position.copy(this.target).addScaledVector(this.dirF, -300);
    c.up.set(0, 1, 0);
    c.lookAt(this.target);
    c.updateMatrixWorld();
    // тени: коробка вокруг видимой области, привязка к текселям
    // на низком качестве солнце и карта теней пересчитываются через кадр (запас по краям это позволяет)
    this.tick = (this.tick || 0) + 1;
    if (this.shadowSkip && (this.tick & 1) && !this.shadowDirty) return;
    this.shadowDirty = false;
    this.aimShadow(this.target, this.halfW * 2, this.halfH * 2 / Math.sin(CAM.pitch));
  }
  // тени: коробка солнца вокруг точки T на земле, чтобы покрыть участок W × D метров (по экрану и вглубь)
  aimShadow(T, W, D) {
    this.renderer.shadowMap.needsUpdate = true;
    const R = Math.ceil(0.5 * Math.hypot(W, D) * 1.04 + (this.shadowSkip ? 8 : 6));
    const sc = this.sun.shadow.camera;
    const off = Math.max(210, R + 40); // солнце отодвигается, чтобы в коробку попали и далёкие дома (карта на весь город)
    if (sc.right !== R || sc.far !== off * 2) { sc.left = -R; sc.right = R; sc.top = R; sc.bottom = -R; sc.far = off * 2; sc.updateProjectionMatrix(); }
    const L = this.sunDir;
    const lx = _v1.set(0, 1, 0).cross(L).normalize(), ly = _v2.copy(L).cross(lx).normalize();
    const texel = 2 * R / this.sun.shadow.mapSize.x;
    const a = Math.round(T.dot(lx) / texel) * texel, b = Math.round(T.dot(ly) / texel) * texel, cc = T.dot(L);
    _v3.set(0, 0, 0).addScaledVector(lx, a).addScaledVector(ly, b).addScaledVector(L, cc);
    this.sun.target.position.copy(_v3);
    this.sun.position.copy(_v3).addScaledVector(L, off);
    this.sun.target.updateMatrixWorld();
  }
  // мировая точка на земле → экран (CSS-пиксели)
  // точка позади камеры с перспективой (out.behind) уходит далеко за край экрана в свою сторону — указатель цели смотрит верно
  project(x, y, z, out) {
    _v1.set(x, y, z).applyMatrix4(this.camera.matrixWorldInverse); const behind = !this.camera.isOrthographicCamera && _v1.z > -0.1;
    _v1.set(x, y, z).project(this.camera);
    const vp = this.viewport;
    const w = vp ? vp.w : this.width, h = vp ? vp.h : this.height, ox = vp ? vp.x : 0, oy = vp ? vp.y : 0;
    let nx = _v1.x, ny = _v1.y;
    if (behind) { const l = Math.hypot(nx, ny) || 1; nx = -nx / l * 50; ny = -ny / l * 50; if (Math.abs(ny) < 1e-3) ny = -50; }
    out.x = ox + (nx * 0.5 + 0.5) * w; out.y = oy + (-ny * 0.5 + 0.5) * h; out.behind = behind;
    return out;
  }
  render(scene = this.scene, camera = this.camera) {
    const r = this.renderer, vp = this.viewport;
    if (this.post.on) {
      if (this.post.render(scene, camera, vp, this.width, this.height, this.pixelRatio, U.uNight.value, U.uTime.value) !== false) return;
      U.uHdr.value = 1; if (this.onPostLost) this.onPostLost(); // видеокарта не справилась с буферами — дальше рисуем прямо на экран
    }
    if (vp) {
      r.setScissorTest(true);
      const y = this.height - vp.y - vp.h;
      r.setViewport(vp.x, y, vp.w, vp.h); r.setScissor(vp.x, y, vp.w, vp.h);
    } else { r.setScissorTest(false); r.setViewport(0, 0, this.width, this.height); }
    r.render(scene, camera);
  }
}
const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3();
