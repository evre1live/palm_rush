// Люди: фигурки из частей, все рисуются инстансами (десяток вызовов отрисовки на всех).
import * as THREE from 'three';
import { rng, Batch, shade } from './geom.js';
import { clips, sampleClip, blendPose, KEYS, CURL } from './folk.js';
import { lightPatch, makeMain, tpPatch } from './gfx.js';
import { CURB } from './map.js';
import { WEAR } from './style.js';
import { KI, ARM_R, ARM_L, ARMS, twistUpper, leanUpper, limb, RIDE_ARMS, RIDE_LEGS, MOVE, HOLD, GRIP, bodyTick, plantFeet, holdWeapon, holdGuitar, turnHead, curlOf, handTo } from './body.js';
import { blinkAt, mouthAt } from './face.js';
import { litPatch } from './lit.js';
import { Ragdoll, RAG } from './ragdoll.js';
const NY = { on: false };

// люди-модели: чем человек занят, пока стоит; какие суставы берёт на себя взмах рукой
const IDLES = ['relax', 'look', 'fold', 'relax', 'talk', 'look'], IDLES_W = ['relax', 'look']; // с оружием в руках руки не складывают (этап 24)
const HITS = ['hit', 'hitside', 'hitgut', 'hithead']; // клипы попаданий: второй не перебивает первый в начале
const WAVE = [KI.aR, KI.eR, KI.hR];
const _qo = new Float32Array(KEYS.length * 4), _ho = new Float32Array(3); // разовое движение и падение
const _q1 = new Float32Array(KEYS.length * 4), _q2 = new Float32Array(KEYS.length * 4), _q3 = new Float32Array(KEYS.length * 4), _h1 = new Float32Array(3), _h2 = new Float32Array(3), _h3 = new Float32Array(3);
const _w1 = new THREE.Vector3(), _w2 = new THREE.Vector3(), _w3 = new THREE.Vector3(), _w4 = new THREE.Vector3(), _w5 = new THREE.Vector3(), _UP = new THREE.Vector3(0, 1, 0);
const _it = new THREE.Vector3(), _ipo = new THREE.Vector3(), _w6 = new THREE.Vector3(), _w7 = new THREE.Vector3(), _w8 = new THREE.Vector3(), _bqh = new THREE.Quaternion();
const _tint = [0, 0, 0, 0], _m2 = new THREE.Matrix4(), _q4 = new THREE.Quaternion(), _q5 = new THREE.Quaternion(), _p2 = new THREE.Vector3();
const ACC = ['hat', 'cap', 'bag', 'glasses', 'santa', 'beard', 'gun']; // зонтов нет: по просьбе владельца убраны и у прохожих, и у героя (14 декабря)
// верх тела: разовое движение на ходу (удар, взмах битой, попадание) идёт только в нём — ноги продолжают шаг
const UPPER = [KI.spine, KI.spine1, KI.spine2, KI.neck, KI.head, KI.shL, ...ARM_L, KI.shR, ...ARM_R];
// Разовые движения — клипы Tripo, купленные для Рико (этап 2), годятся любому человеку-модели: отрезок клипа [from, to]
// в секундах, скорость, вход и выход (в секундах клипа). box — удар кулаком, bat — взмах битой, hit — попадание в корпус
// когда удар доходит до цели, секунды от начала движения (0.24.0): урон и звук — в этот миг, а не в миг нажатия
export const MELEE_HIT = { fist: 0.15, bat: 0.21 };
export const ONCE = {
  box: { from: 0.28, to: 0.75, rate: 1.6, fin: 0.06, fout: 0.14 }, // 0.24.0: с замаха (кулак у лица) — кулак у цели через 0,15 с
  bat: { from: 1.6, to: 2.2, rate: 2.0, fin: 0.08, fout: 0.18 }, // 0.24.0: бита над головой — у цели через 0,21 с; без глубокого поклона до земли после удара
  hit: { from: 0.0, to: 0.9, rate: 1.3, fin: 0.04, fout: 0.2 },
  // этап 14 (клипы Tripo): перекат-отскок, попадания в голову, в бок, в живот, испуг (прохожий отпрыгивает от выстрела)
  dive: { from: 0.55, to: 2.45, rate: 2.5, fin: 0.04, fout: 0.12 },
  hithead: { from: 0.0, to: 1.0, rate: 1.3, fin: 0.04, fout: 0.2 }, hitside: { from: 0.0, to: 0.85, rate: 1.2, fin: 0.04, fout: 0.2 },
  hitgut: { from: 0.0, to: 1.05, rate: 1.3, fin: 0.04, fout: 0.2 }, fright: { from: 0.0, to: 1.3, rate: 1.4, fin: 0.06, fout: 0.2 },
  // этап 24: связка ударов (прямой левой, боковой, пинок), остановка с бега, подъём с земли; clip — из какого клипа отрезок
  jab: { clip: 'box2', from: 1.5, to: 2.0, rate: 1.7, fin: 0.07, fout: 0.14 }, hook: { clip: 'box3', from: 0.42, to: 1.2, rate: 1.8, fin: 0.07, fout: 0.2 },
  throw: { from: 0.1, to: 0.72, rate: 1.15, fin: 0.08, fout: 0.34 }, // этап 25: бросок гранаты — рука над головой через 0,2 с, разжимается через 0,28
  kick: { from: 0.5, to: 1.75, rate: 1.9, fin: 0.12, fout: 0.3, full: true }, stop: { clip: 'turn', from: 0.0, to: 0.62, rate: 1.5, fin: 0.12, fout: 0.42 }
};
// падение (клип fall, на спину): с какой и до какой секунды клипа, скорость, вход; подъём (сбитый встаёт) — тот же клип
// назад, вровень с p.fall, который игра ведёт к нулю
export const FALL = { from: 0.75, to: 2.6, rate: 1.5, fin: 0.15 }; // from — с какой секунды клипа (до неё — стояние)

const SKIN = [0xf2c9a8, 0xe6b090, 0xd09a74, 0xb07a55, 0x8f5f42, 0x6e4630];
const HAIR = [0x2a1c1c, 0x2a1c1c, 0x4a3024, 0x7a5030, 0xc9a050, 0xe8d090, 0xb8402a, 0xd9d2cc];
const TOPS = [0xfff6ea, 0xff5a8a, 0x4fa8b8, 0xffc94a, 0x8fd9bb, 0xff7f66, 0x9a6aa8, 0x6f9fd0, 0xf5a8c8, 0x3f8f86, 0xfff0a0, 0xe8503f];
const BOTS = [0x3a4a6a, 0xfff6ea, 0x8a6a4a, 0x2a2a3a, 0xd9c8a8, 0xff8fa8, 0x4f6fa8, 0x6a8f6a];

export function randomLook(R, o = {}) {
  const t = R();
  const legs = o.legs || (t < 0.34 ? 'pants' : t < 0.7 ? 'shorts' : t < 0.86 ? 'skirt' : 'dress');
  const top = o.top !== undefined ? o.top : R.pick(TOPS);
  const hatR = R();
  return {
    skin: o.skin !== undefined ? o.skin : R.pick(SKIN), hair: o.hair !== undefined ? o.hair : R.pick(HAIR),
    hairLong: o.hairLong !== undefined ? o.hairLong : (legs === 'skirt' || legs === 'dress' ? R() < 0.8 : R() < 0.12),
    top, bottom: o.bottom !== undefined ? o.bottom : (legs === 'dress' ? top : R.pick(BOTS)), legs,
    hat: o.hat !== undefined ? o.hat : (hatR < 0.12 ? 'straw' : hatR < 0.22 ? 'cap' : hatR < 0.25 ? 'fedora' : NY.on && hatR > 0.86 ? 'santa' : null), // в Новый год — колпаки
    hatCol: o.hatCol !== undefined ? o.hatCol : R.pick([0xfff6ea, 0xe35d4f, 0x4f8fd0, 0x3a2a36, 0xffc94a]),
    beard: !!o.beard,
    glasses: o.glasses !== undefined ? o.glasses : R() < 0.22,
    bag: o.bag !== undefined ? o.bag : (R() < 0.16 ? 'tote' : R() < 0.06 ? 'backpack' : null), bagCol: o.bagCol !== undefined ? o.bagCol : R.pick([0x8fd9bb, 0xff8fa8, 0xd9a070, 0x4f6fa8, 0xfff6ea, 0x62f0b4]),
    sleeves: o.sleeves !== undefined ? o.sleeves : R() < 0.5, shoes: R.pick([0xfff6ea, 0x3a2a36, 0x8a5a40, 0xff8fa8]),
    h: o.h || R.range(0.93, 1.06),
    apron: o.apron !== undefined && o.apron !== null, cop: !!o.cop, beach: !!o.beach, cast: o.cast || null,
    ...(o.cop ? { top: 0x9fc4ee, bottom: 0x26304a, hat: null, bag: null, legs: 'pants' } : null),
    ...(o.hat === undefined && o.hatCol === undefined && NY.on && hatR > 0.86 ? { hatCol: hatR > 0.97 ? 0x3a8f5a : 0xd8283a } : null), // колпак — красный, изредка зелёный
  };
}
// Кто кем выглядит. Вид человека (модель из Tripo) выбирается по описанию: форма — полицейский, фартук — продавец,
// пляж — в купальном, платье и юбка — женщины, брюки — чаще костюм, шорты — парень или турист.
export const CAST = { guy: 'pd-guy', girl: 'pd-girl', lady: 'pd-lady', suit: 'pd-suit', tourist: 'pd-tourist', beachF: 'pd-beach-f', beachM: 'pd-beach-m', vendor: 'pd-vendor', cop: 'pd-cop', rico: 'pd-rico2', mech: 'pd-mech', cashier: 'pd-cashier', thug1: 'pd-thug1', thug2: 'pd-thug2', guard: 'pd-guard', teller: 'pd-teller',
  miguel: 'pd-miguel', rosa: 'pd-rosa', lola: 'pd-lola', burke: 'pd-burke', victor: 'pd-victor', retiree: 'pd-retiree', jogger: 'pd-jogger', surfer: 'pd-surfer', yuppie: 'pd-yuppie' }; // герои сюжета (этап 16): модели по сценкам-комиксам // rico — герой (этап 2): модель по концептам, со своими цветами; громилы банд, охранник и кассир банка — этап 9
// если модели нового вида нет — кем его рисовать (этап 19)
const CAST_ALT = { retiree: 'tourist', surfer: 'guy', jogger: 'girl', yuppie: 'girl' };
export function castOf(L) {
  if (L.cast) return L.cast;
  const pick = (L.h * 131.7 + ((L.top >>> 0) & 255) * 0.0137) % 1, fem = L.hairLong || L.legs === 'skirt' || L.legs === 'dress';
  // этап 19: ещё четыре вида — пенсионер и сёрфер (шорты), бегунья (шорты, длинные волосы), деловая дама (юбка); q — второе число из того же
  const q = (pick * 7.31) % 1;
  return L.cast = L.cop ? 'cop' : L.apron ? 'vendor' : L.beach ? (fem || pick > 0.56 ? 'beachF' : 'beachM') : L.legs === 'dress' ? 'lady'
    : fem ? (L.legs === 'skirt' && q < 0.45 ? 'yuppie' : L.legs === 'shorts' && q < 0.75 ? 'jogger' : 'girl')
    : L.legs === 'pants' ? (pick < 0.55 ? 'suit' : 'guy') : pick < 0.36 ? (q < 0.4 ? 'retiree' : 'tourist') : q < 0.35 ? 'surfer' : 'guy';
}

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, 'YXZ'), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _c = new THREE.Color();
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);

// ---------- оружие в руках (этап 2) ----------
// Модели из кода: ствол смотрит по +Z, верх — по +Y, рукоять — в начале координат (там кисть). Размеры чуть больше настоящих,
// чтобы оружие читалось сверху. Рисуется только у вооружённых людей в кадре (не больше WPN_MAX каждого вида).
const WPN_MAX = 24;
const WGUN = { pistol: [0.1, 0.188], smg: [0.062, 0.179], shotgun: [0.278, 0.186], rifle: [0.227, 0.276], sniper: [0.365, 0.2] };
const HELD = { camera: 1, phone: 1, cell: 1 }; // держат в кисти, а не вдоль предплечья
export const WPN_IDS = ['pistol', 'smg', 'shotgun', 'rifle', 'sniper', 'grenade', 'molotov', 'bat', 'camera', 'phone', 'cell']; // camera и phone — не оружие: фотоаппарат и трубка телефона-автомата (этап 9)
export function weaponGeo(id) {
  const b = new Batch(), D = 0x2b2a33, D2 = 0x3c3b47, ST = 0x8a8f9c, WD = 0x9a6238, WD2 = 0x7c4a28;
  // брусок от z0 до z1 (по стволу), по высоте от y0 до y1, шириной w
  const bar = (z0, z1, y0, y1, w, col) => b.box(0, y0, (z0 + z1) / 2, w, y1 - y0, z1 - z0, col);
  if (id === 'pistol') { bar(-0.06, 0.24, 0.0, 0.075, 0.055, D); bar(0.24, 0.265, 0.018, 0.058, 0.03, ST); bar(-0.055, 0.02, -0.15, 0.0, 0.05, D2); bar(0.02, 0.09, -0.045, -0.03, 0.02, D2); }
  else if (id === 'smg') { bar(-0.1, 0.24, 0.0, 0.1, 0.06, D); bar(0.24, 0.33, 0.03, 0.07, 0.034, ST); bar(-0.04, 0.035, -0.24, 0.0, 0.045, D2); bar(-0.2, -0.1, 0.055, 0.085, 0.03, D2); bar(0.0, 0.18, 0.1, 0.12, 0.02, D2); }
  else if (id === 'shotgun') { bar(-0.42, -0.1, -0.06, 0.05, 0.055, WD); bar(-0.1, 0.2, -0.02, 0.07, 0.06, D); bar(0.2, 0.78, 0.03, 0.07, 0.036, ST); bar(0.2, 0.7, -0.015, 0.025, 0.036, D2); bar(0.3, 0.5, -0.04, 0.03, 0.062, WD2); bar(-0.06, 0.0, -0.13, -0.02, 0.045, WD2); }
  else if (id === 'rifle') { bar(-0.4, -0.12, -0.05, 0.045, 0.05, WD); bar(-0.12, 0.34, -0.01, 0.075, 0.055, D); bar(0.34, 0.72, 0.03, 0.06, 0.028, ST); bar(0.34, 0.56, -0.012, 0.03, 0.05, WD2); bar(0.06, 0.14, -0.22, -0.01, 0.042, D2); bar(-0.07, -0.01, -0.14, -0.01, 0.044, D2); bar(0.6, 0.63, 0.06, 0.1, 0.014, D2); }
  else if (id === 'sniper') { bar(-0.42, -0.1, -0.06, 0.05, 0.055, WD); bar(-0.1, 0.5, -0.02, 0.06, 0.055, WD); bar(0.5, 0.98, 0.03, 0.06, 0.028, ST); bar(-0.02, 0.32, 0.1, 0.15, 0.05, D); bar(0.12, 0.22, -0.12, -0.02, 0.04, D2); }
  else if (id === 'grenade') { b.cyl(0, -0.055, 0, 0.034, 0.045, 0.03, 9, 0x3f6a3a); b.cyl(0, -0.025, 0, 0.045, 0.045, 0.045, 9, 0x4a7a43); b.cyl(0, 0.02, 0, 0.045, 0.026, 0.03, 9, 0x3f6a3a); b.cyl(0, 0.05, 0, 0.02, 0.02, 0.035, 7, 0x8a8f9c); b.box(0.022, 0.0, 0, 0.012, 0.085, 0.022, 0xa8adb8); } // граната (этап 25): корпус, запал, скоба
  else if (id === 'molotov') { b.cyl(0, -0.13, 0, 0.042, 0.042, 0.16, 9, 0x3f7a4a); b.cyl(0, 0.03, 0, 0.042, 0.018, 0.05, 9, 0x3f7a4a); b.cyl(0, 0.08, 0, 0.018, 0.018, 0.05, 8, 0x3f7a4a); b.cyl(0, 0.125, 0, 0.022, 0.012, 0.06, 6, 0xf2e6cc); b.cyl(0, 0.18, 0, 0.026, 0.004, 0.09, 6, 0xffa83c); } // бутылка с тряпкой и огоньком
  else if (id === 'camera') { b.box(0, -0.045, 0, 0.15, 0.09, 0.07, D); b.box(0.045, 0.045, 0, 0.04, 0.025, 0.05, D2); b.push(new THREE.Matrix4().makeRotationX(Math.PI / 2).setPosition(0, 0, 0.035)); b.cyl(0, 0, 0, 0.03, 0.03, 0.06, 10, D2); b.pop(); b.box(-0.05, 0.01, 0.036, 0.03, 0.02, 0.004, 0xbfe8ff); } // плёночная камера: корпус, видоискатель, объектив вперёд
  else if (id === 'phone') { b.box(0, -0.09, 0, 0.045, 0.2, 0.05, 0x2a2a30); b.box(0, 0.02, 0.02, 0.06, 0.05, 0.06, 0x2a2a30); b.box(0, -0.2, 0.02, 0.06, 0.05, 0.06, 0x2a2a30); } // трубка: ручка, наушник сверху, микрофон снизу
  else if (id === 'cell') { b.box(0, -0.1, 0, 0.055, 0.21, 0.07, 0x2c2c34); b.box(0, -0.02, 0.037, 0.04, 0.03, 0.006, 0x7fe0a0); b.box(0, -0.1, 0.037, 0.04, 0.09, 0.006, 0x55555f); b.cyl(0.018, 0.1, -0.02, 0.007, 0.007, 0.14, 6, 0x1c1c22); } // «кирпич» восьмидесятых: Рико говорит по телефону в сцене (этап 24)
  else { // бита: от рукояти к толстому концу
    b.push(new THREE.Matrix4().makeRotationX(Math.PI / 2));
    b.cyl(0, -0.12, 0, 0.03, 0.024, 0.08, 7, D2); b.cyl(0, -0.04, 0, 0.024, 0.03, 0.34, 7, 0xe2bd84); b.cyl(0, 0.3, 0, 0.03, 0.056, 0.5, 7, 0xe2bd84); b.cyl(0, 0.8, 0, 0.056, 0.05, 0.05, 7, shade(0xe2bd84, 0.9));
    b.pop();
  }
  return b.build();
}

// ---------- прыжок и перелезание (этап 24) ----------
// Поза в воздухе: с места — толчок, подобрал ноги, вытянул к земле (клип jumpdown); с бега — шаг застывает в самом широком месте;
// через препятствие — колено на верх и рука на него (клип climb), потом ноги к земле. Высоту ведёт игра (p.air.lift), сдвиг таза из клипов не берётся.
const smooth = (x) => { x = x < 0 ? 0 : x > 1 ? 1 : x; return x * x * (3 - 2 * x); };
function airPose(p, a, q, hip, CL) {
  const A = p.air, u = A.u; if (!CL.jumpdown) return;
  if (A.vault && CL.climb) { sampleClip(CL.climb, 1.22 + 0.85 * Math.min(1, u / 0.7), _qo, _ho); if (u > 0.55) { sampleClip(CL.jumpdown, 1.72 + 0.36 * (u - 0.55) / 0.45, _q2, _h2); blendPose(_qo, _ho, _q2, _h2, smooth((u - 0.55) / 0.25)); } }
  else { sampleClip(CL.jumpdown, 1.2 + 0.86 * u, _qo, _ho); if (A.run && CL.run) { sampleClip(CL.run, CL.run.dur * (0.36 + 0.1 * u), _q2, _h2); leanUpper(_q2, -0.2); blendPose(_qo, _ho, _q2, _h2, 0.72 * (1 - smooth((u - 0.62) / 0.38))); } }
  _ho[0] = _ho[2] = 0; _ho[1] = A.vault ? 0 : -0.05; blendPose(q, hip, _qo, _ho, smooth(Math.min(1, u / 0.16)));
}
// над препятствием стопы — не ниже его верха; левая рука опирается на верх
function airFeet(T, q, hip, p, sc) {
  const A = p.air; if (A.top === null && !A.hand) return; T.fk(q, hip); const wp = T.wp, y0 = (p.mo ? p.mo.y : p.y) + A.lift;
  if (A.top !== null) for (const [K, C, F, sg] of [[KI.lL, KI.kL, KI.fL, 1], [KI.lR, KI.kR, KI.fR, -1]]) { const o = T.kb[F] * 3, need = (A.top + 0.1 - y0) / sc; if (wp[o + 1] < need) { _it.set(wp[o], need, wp[o + 2]); const f = F * 4, s0 = q[f], s1 = q[f + 1], s2 = q[f + 2], s3 = q[f + 3]; limb(T, q, K, C, F, _it, _ipo.set(sg * 0.3, 0.3, 1)); q[f] = s0; q[f + 1] = s1; q[f + 2] = s2; q[f + 3] = s3; } }
  if (A.hand) { const dx = A.hand.x - p.x, dz = A.hand.z - p.z, s = Math.sin(p.a), c = Math.cos(p.a); _it.set((dx * c - dz * s) / sc, (A.hand.y + 0.06 - y0) / sc, (dx * s + dz * c) / sc); limb(T, q, KI.aL, KI.eL, KI.hL, _it, _ipo.set(0.8, 0.2, -0.6)); }
}

// захват со спины (этап 25): у Рико правая рука — поперёк шеи того, кто впереди, левая — на его затылке; у того — обе руки на его руке у горла
function takeArms(T, q, hip, p, sc) {
  T.fk(q, hip); const wp = T.wp, nk = T.kb[KI.neck] * 3, y = wp[nk + 1], z = wp[nk + 2], k = 1 / sc;
  if (p.hold > 0) { limb(T, q, KI.aR, KI.eR, KI.hR, _it.set(0.06 * k, y + 0.0 * k, z + 0.5 * k), _ipo.set(-0.95, 0.1, 0.5)); handTo(q, KI.hR, _p2.set(0.9, 0.05, -0.42).normalize(), _ipo.set(0, 1, 0)); limb(T, q, KI.aL, KI.eL, KI.hL, _it.set(0.2 * k, y + 0.05 * k, z + 0.36 * k), _ipo.set(0.95, -0.3, 0.1)); handTo(q, KI.hL, _p2.set(-0.75, 0.3, 0.6).normalize(), _ipo.set(0, 1, 0.2)); }
  else { limb(T, q, KI.aR, KI.eR, KI.hR, _it.set(-0.15 * k, y - 0.14 * k, z + 0.2 * k), _ipo.set(-1, -0.7, 0.1)); handTo(q, KI.hR, _p2.set(0.72, 0.62, -0.1).normalize(), _ipo.set(0, 0.3, 1)); limb(T, q, KI.aL, KI.eL, KI.hL, _it.set(0.15 * k, y - 0.14 * k, z + 0.2 * k), _ipo.set(1, -0.7, 0.1)); handTo(q, KI.hL, _p2.set(-0.72, 0.62, -0.1).normalize(), _ipo.set(0, 0.3, 1)); }
}

// цвета модели человека: верх, низ, кожа, волосы. У Рико (этап 19) маски другие — ткань рубашки, цветы на ней и стёкла очков:
// цвета берутся из магазина одежды (look.shirt, look.flower, look.lens), без покупки — родные цвета модели
function tintOf(L, T) {
  if (L.cast === 'rico' && T.native) { _tint[0] = L.shirt != null ? L.shirt : T.native[0]; _tint[1] = L.flower != null ? L.flower : T.native[1]; _tint[2] = L.lens != null ? L.lens : T.native[2]; _tint[3] = 0xffffff; return; }
  _tint[0] = L.top; _tint[1] = L.bottom; _tint[2] = L.skin; _tint[3] = L.hair;
}
function boxG(w, h, d, oy) { const g = new THREE.BoxGeometry(w, h, d); g.translate(0, oy, 0); return g; }

export class People {
  constructor(scene, max = 200) {
    this.max = max; this.list = []; this.free = [];
    this.scene = scene; this.types = []; this.folk = false; this.folkOk = true; this.folkShadow = true; this.shown = 0;
    this.rags = []; this.ragOk = true; this.riders = []; this.clock = 0; // люди в машинах: водители и пассажиры
    for (let i = max - 1; i >= 0; i--) this.free.push(i);
    const mat = new THREE.MeshLambertMaterial({ color: 0xffffff }); mat.onBeforeCompile = (sh) => { lightPatch(sh); tpPatch(sh); }; mat.customProgramCacheKey = () => 'peopleLm22'; // ночью под фонарями светлее
    const mk = (geo, n, cast) => { const m = new THREE.InstancedMesh(geo, mat, n); m.count = n; m.castShadow = !!cast; m.receiveShadow = false; m.frustumCulled = false; m.renderOrder = 2; for (let i = 0; i < n; i++) m.setMatrixAt(i, ZERO); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.setColorAt(0, _c.set(0xffffff)); scene.add(m); return m; };
    const brim = new THREE.CylinderGeometry(0.27, 0.29, 0.03, 10); const crown = new THREE.CylinderGeometry(0.13, 0.15, 0.12, 8); crown.translate(0, 0.07, 0);
    const hatG = mergeGeo([brim, crown]);
    const capG = mergeGeo([(() => { const g = new THREE.SphereGeometry(0.145, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2); return g; })(), (() => { const g = new THREE.BoxGeometry(0.2, 0.02, 0.16); g.translate(0, 0.01, 0.17); return g; })()]);
    const skirtG = new THREE.CylinderGeometry(0.17, 0.3, 1, 8); skirtG.translate(0, -0.5, 0);
    // новогодний колпак: красный конус с загнутой назад макушкой, белая опушка и помпон (aFur — белые части не красятся)
    const santaG = (() => {
      const cone = new THREE.CylinderGeometry(0.014, 0.148, 0.31, 8, 3, true); cone.translate(0, 0.185, 0); // попроще: у всех 420 мест людей рисуется колпак (у кого его нет — нулевого размера)
      const P = cone.attributes.position; for (let i = 0; i < P.count; i++) { const y = P.getY(i), u = Math.max(0, (y - 0.03) / 0.31); P.setZ(i, P.getZ(i) - 0.2 * u * u); P.setY(i, y - 0.06 * u * u); }
      cone.computeVertexNormals();
      const brim = new THREE.TorusGeometry(0.146, 0.034, 4, 10); brim.rotateX(Math.PI / 2); brim.translate(0, 0.032, 0);
      const pom = new THREE.SphereGeometry(0.046, 5, 3); pom.translate(0, 0.43, -0.2);
      const parts = [[cone, 0], [brim, 1], [pom, 1]], g = mergeGeo(parts.map(q => q[0]));
      const fur = []; for (const [q, f] of parts) { const n = (q.index ? q.index.count : q.attributes.position.count); for (let i = 0; i < n; i++) fur.push(f); }
      g.setAttribute('aFur', new THREE.Float32BufferAttribute(fur, 1)); return g;
    })();
    const beardG = (() => { const g = new THREE.SphereGeometry(0.1, 6, 4, 0, Math.PI * 2, Math.PI * 0.25, Math.PI * 0.75); g.scale(1.02, 1.25, 0.7); return g; })();
    const hairG = new THREE.SphereGeometry(0.15, 8, 5, 0, Math.PI * 2, 0, Math.PI * 0.55); hairG.translate(0, 0.01, -0.012);
    const hairBackG = boxG(0.26, 0.34, 0.1, -0.14); hairBackG.translate(0, 0, -0.1);
    this.m = {
      torso: mk(boxG(0.38, 0.56, 0.22, 0.28), max, true), legU: mk(boxG(0.15, 0.44, 0.17, -0.22), max * 2, true), legL: mk(mergeGeo([boxG(0.125, 0.4, 0.14, -0.2), (() => { const g = new THREE.BoxGeometry(0.13, 0.08, 0.24); g.translate(0, -0.4, 0.04); return g; })()]), max * 2, true),
      armU: mk(boxG(0.11, 0.3, 0.12, -0.15), max * 2, false), armL: mk(boxG(0.09, 0.3, 0.1, -0.15), max * 2, false),
      head: mk(new THREE.SphereGeometry(0.135, 9, 7), max, true), hair: mk(hairG, max, false), hairBack: mk(hairBackG, max, false),
      hat: mk(hatG, max, false), cap: mk(capG, max, false), santa: mk(santaG, max, false), beard: mk(beardG, max, false), skirt: mk(skirtG, max, true), bag: mk(boxG(1, 1, 1, 0), max, true), glasses: mk(boxG(0.25, 0.05, 0.04, 0), max, false),
      gun: mk((() => { const g = mergeGeo([(() => { const b = new THREE.BoxGeometry(0.05, 0.07, 0.3); b.translate(0, 0.02, 0.13); return b; })(), (() => { const b = new THREE.BoxGeometry(0.045, 0.14, 0.07); b.translate(0, -0.06, 0.0); return b; })()]); return g; })(), max, false),
    };
    { const sm = new THREE.MeshLambertMaterial({ color: 0xffffff });
      sm.onBeforeCompile = (sh) => { lightPatch(sh); sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aFur;').replace('#include <color_vertex>', '#include <color_vertex>\n#ifdef USE_INSTANCING_COLOR\n vColor.xyz = mix(instanceColor.xyz, vec3(1.0), aFur);\n#endif'); };
      sm.customProgramCacheKey = () => 'peopleSanta'; this.m.santa.material = sm; }
    this.m.santa.visible = this.m.beard.visible = NY.on; // вне праздника — ни одного лишнего вызова отрисовки
    this.rain = 0;
    this.dirtyColors = true;
    // оружие в руках: по пачке копий на вид
    { const wm = makeMain(); this.wpn = {};
      for (const id of WPN_IDS) { const m = new THREE.InstancedMesh(weaponGeo(id), wm, WPN_MAX); m.count = 0; m.frustumCulled = false; m.castShadow = false; m.renderOrder = 2; m.name = 'weapon:' + id; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(m); this.wpn[id] = m; } }
  }
  // Оружие из Tripo (этап 24) вместо брусков из кода: get(id) → { geo, tex } или null. WGUN — где у модели середина рукояти (z, y);
  // модель из props.py смотрит стволом в −Z и стоит низом на высоте бордюра
  setWeapons(got) {
    for (const [id, [gz, gy]] of Object.entries(WGUN)) {
      const m = got[id], I = this.wpn[id]; if (!m || !I || I.userData.model) continue;
      const g = m.geo.clone(); g.rotateY(Math.PI); g.translate(0, -gy + GRIP[1], gz + GRIP[2]); g.computeBoundingSphere();
      const mat = new THREE.MeshLambertMaterial({ map: m.mat ? m.mat.map : m.tex }); mat.onBeforeCompile = (sh) => { lightPatch(sh); litPatch(sh, { rough: 0.38, spec: 1.3, sky: 1.1, rim: 0.4 }); }; mat.customProgramCacheKey = () => 'gun24';
      I.geometry = g; I.material = mat; I.castShadow = true; I.userData.model = true;
    }
  }
  // шляпы из магазина одежды (этап 19): модели Tripo; низ — на нуле, середина — на оси, козырёк — вперёд (+Z)
  useWear(get) {
    if (this.wear) return true; const got = {};
    for (const [k, w] of Object.entries(WEAR)) { const m = get(w.model); if (!m) return false; got[k] = m; }
    this.wear = {};
    for (const [k, m] of Object.entries(got)) {
      const g = m.geo.clone(); g.computeBoundingBox(); let b = g.boundingBox; g.translate(-(b.min.x + b.max.x) / 2, -b.min.y, -(b.min.z + b.max.z) / 2); if (WEAR[k].yaw) g.rotateY(WEAR[k].yaw);
      g.computeBoundingBox(); g.computeBoundingSphere(); b = g.boundingBox;
      const hat = new THREE.MeshLambertMaterial({ map: m.mat.map }); hat.onBeforeCompile = (sh) => { lightPatch(sh); tpPatch(sh); }; hat.customProgramCacheKey = () => 'wear23'; /* шляпа тает вместе с прохожим у камеры (этап 23) */ const mesh = new THREE.InstancedMesh(g, hat, 6); mesh.count = 0; mesh.frustumCulled = false; mesh.castShadow = true; mesh.renderOrder = 2; mesh.name = 'wear:' + k; mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.scene.add(mesh); this.wear[k] = { mesh, w: b.max.x - b.min.x };
    }
    return true;
  }
  // шляпа k на голове человека из строки row вида T: ширина — по голове, низ — ниже макушки, наклон — вместе с головой
  putWear(k, T, row) {
    const W = this.wear[k], m = W.mesh, C = WEAR[k], H = T.head; if (m.count >= 6) return;
    T.point(row, T.kBoneHead, H.c[0], H.y - H.r * C.down, H.c[2] + H.r * (C.fwd || 0), _p2, _q4); _p2.applyMatrix4(_m);
    _q5.copy(_q).multiply(_q4); const s = _s.setFromMatrixScale(_m).x * H.r * 2 * C.fit / W.w;
    m.setMatrixAt(m.count++, _m2.compose(_p2, _q5, _s.set(s, s, s)));
  }
  // оружие в правой руке человека из строки row вида T
  putWeapon(id, T, row, mat, yaw, q, swing, sc) {
    const m = this.wpn[id]; if (!m || m.count >= WPN_MAX) return;
    const h = T.kBoneHandR * 3;
    if (HELD[id]) { T.point(row, T.kBoneHandR, T.rp[h], T.rp[h + 1], T.rp[h + 2], _w1).applyMatrix4(mat); _m2.makeRotationY(yaw + (id !== 'camera' ? 1.25 : 0)).setPosition(_w1.x + Math.sin(yaw) * 0.04, _w1.y + (id !== 'camera' ? 0.1 : 0.02), _w1.z + Math.cos(yaw) * 0.04); m.setMatrixAt(m.count++, _m2); return; } // фотоаппарат — объективом туда, куда смотрит человек; трубка — у уха
    // рамка оружия — рамка кисти (этап 24): пальцы — вдоль ствола, большой палец — вверх; рукоять — в середине ладони.
    // Биту кисть обхватывает поперёк: она идёт по большому пальцу, в покое — вниз и вперёд
    const o = KI.hR * 4, palm = T.palmL || 0.045; _bqh.set(q[o], q[o + 1], q[o + 2], q[o + 3]); _w3.set(0, -1, 0).applyQuaternion(_bqh); _w4.set(0, 0, 1).applyQuaternion(_bqh);
    _w1.set(T.wp[h], T.wp[h + 1], T.wp[h + 2]).addScaledVector(_w3, palm);
    if (id === 'bat') { const f = swing ? 0.45 : 0.78, t = swing ? 0.89 : 0.62; _w6.copy(_w3).multiplyScalar(f).addScaledVector(_w4, t).normalize(); _w4.addScaledVector(_w6, -_w4.dot(_w6)).normalize(); _w3.copy(_w6); }
    else if (id !== 'grenade' && id !== 'molotov') _w1.addScaledVector(_w4, -GRIP[1] / sc).addScaledVector(_w3, -GRIP[2] / sc);
    _w5.crossVectors(_w4, _w3); _q4.setFromRotationMatrix(_m2.makeBasis(_w5, _w4, _w3)); _w1.applyMatrix4(mat); _q4.premultiply(_q);
    _m2.compose(_w1, _q4, _s.set(1, 1, 1));
    m.setMatrixAt(m.count++, _m2);
  }
  add(o = {}) {
    if (!this.free.length) return null;
    const idx = this.free.pop();
    const R = rng((o.seed || (idx * 7919 + 13)) >>> 0);
    const p = { idx, x: o.x || 0, y: o.y !== undefined ? o.y : 0.14, z: o.z || 0, a: o.a || 0, pose: o.pose || 'stand', phase: R() * 6.28, speed: 0, moving: false, look: o.look || randomLook(R, o), vis: true, hop: 0, tilt: 0, wave: 0, carry: 0, scale: 1, dirty: true, static: !!o.static, night: !!o.night, t: 0, act: null, actT: 0, gun: 0, fall: 0, sink: 0 };
    this.list.push(p); this.colors(p);
    return p;
  }
  remove(p) {
    const i = this.list.indexOf(p); if (i < 0) return;
    this.list.splice(i, 1); this.hide(p); this.free.push(p.idx);
  }
  hide(p) { const M = this.m, i = p.idx; for (const k of ['torso', 'head', 'hair', 'hairBack', 'hat', 'cap', 'skirt', 'bag', 'glasses', 'santa', 'beard', 'gun']) { M[k].setMatrixAt(i, ZERO); M[k].instanceMatrix.needsUpdate = true; } for (const k of ['legU', 'legL', 'armU', 'armL']) { M[k].setMatrixAt(i * 2, ZERO); M[k].setMatrixAt(i * 2 + 1, ZERO); M[k].instanceMatrix.needsUpdate = true; } }
  colors(p) {
    const M = this.m, i = p.idx, L = p.look;
    const set = (k, j, c) => M[k].setColorAt(j, _c.set(c));
    set('torso', i, L.top); set('head', i, L.skin); set('hair', i, L.hair); set('hairBack', i, L.hair); set('hat', i, L.hat === 'fedora' ? 0x5a4a3a : 0xf2dca8); set('cap', i, L.hatCol); set('santa', i, L.hatCol); set('beard', i, 0xf6f4f0);
    set('skirt', i, L.bottom); set('bag', i, L.bagCol); set('glasses', i, 0x2a2230); set('gun', i, 0x2a2630);
    const short = L.legs === 'shorts' || L.legs === 'skirt' || L.legs === 'dress';
    for (const j of [i * 2, i * 2 + 1]) { set('legU', j, L.legs === 'skirt' || L.legs === 'dress' ? L.skin : L.bottom); set('legL', j, short ? L.skin : L.bottom); set('armU', j, L.sleeves ? L.top : L.skin); set('armL', j, L.skin); }
    for (const k in M) if (M[k].instanceColor) M[k].instanceColor.needsUpdate = true;
  }
  // обновить матрицы: неподвижные — один раз, остальные — каждый кадр
  update(dt) {
    const M = this.m; let any = false; this.clock += dt;
    const folk = this.folk && this.folkOk;
    this.bodies(!folk);
    for (const p of this.list) {
      if (folk) {
        // человек-модель: здесь идёт только время движений, позу считает draw() — раз в кадр и только для тех, кто в кадре
        if (!p.asFolk) { p.asFolk = true; this.hide(p); any = true; }
        if (p.moving) p.phase += dt * (5.2 + p.speed * 3.4);
        if (p.hop > 0) p.hop = Math.max(0, p.hop - dt * 2.6);
        if (p.act) p.actT += dt;
        this.animate(p, dt);
        continue;
      }
      if (p.asFolk) { p.asFolk = false; p.dirty = true; }
      if (p.act) p.actT += dt;
      if (p.static && !p.dirty && !p.act && !p.fall) continue;
      if (!p.vis) { if (p.dirty) { this.hide(p); p.dirty = false; } continue; }
      any = true; p.dirty = false;
      if (p.moving) p.phase += dt * (5.2 + p.speed * 3.4);
      if (p.hop > 0) p.hop = Math.max(0, p.hop - dt * 2.6);
      this.pose(p);
    }
    if (this.rags.length) this.ragStep(dt);
    if (any) for (const k in M) M[k].instanceMatrix.needsUpdate = true;
  }
  // ---------- люди-модели ----------
  // types — загруженные виды людей (FolkType); зовётся, когда пришли модели и клипы
  setFolk(types) {
    this.types = types.filter(Boolean); this.byCast = {};
    for (const t of this.types) this.scene.add(t.mesh);
    for (const k in CAST) this.byCast[k] = this.types.find(t => t.id === CAST[k]) || null;
    this.folk = this.types.length > 0 && clips.ready;
  }
  // части фигурок (кроме шляп, очков и сумок) не рисуются вовсе, пока люди — модели: это два десятка вызовов отрисовки
  bodies(on) { if (this.bodyOn === on) return; this.bodyOn = on; for (const k in this.m) if (!ACC.includes(k)) this.m[k].visible = on; }
  // вид человека по его описанию; если нужная модель не пришла — парень или любая, какая есть
  typeFor(L) { const c = castOf(L); return this.byCast[c] || this.byCast[CAST_ALT[c]] || this.byCast.guy || this.types[0]; } // новый вид не загрузился — похожий прежний
  typeOf(p) { return this.typeFor(p.look); }
  // время движений одного человека: какой клип идёт, с какой скоростью, плавная смена
  animate(p, dt) {
    const mo = bodyTick(p, dt); { const w = p.act === 'aim' || (p.rel !== null && p.rel !== undefined) ? 1 : 0; mo.aim += (w - mo.aim) * (1 - Math.exp(-dt * (w ? 17 : 8))); }
    const L = clips.list, a = p.an || (p.an = { cur: null, t: 0, prev: null, pt: 0, w: 1, set: IDLES, idle: (p.idx * 5) % IDLES.length, left: 2 + (p.idx % 7), wave: 0, wt: 0 });
    // разовые движения: удар (p.act = 'punch': кулак или бита в руке), попадание (once), падение (p.fall)
    // (новый удар — p.act стал 'punch' или его время p.actT пошло заново: кулаки бьют чаще, чем гаснет 'punch')
    if (p.act === 'punch' && (a.act !== 'punch' || p.actT < a.actT)) this.once(p, p.wpn === 'bat' ? 'bat' : p.hitClip || (p.side && L.box3 ? 'hook' : 'box'));
    a.act = p.act; a.actT = p.actT;
    if (p.once && !p.once.hold) { const o = p.once; o.t += dt * o.d.rate; if (o.t >= o.to) p.once = null; }
    if (p.fall > 0 && L.fall) {
      const f = a.fall || (a.fall = { t: FALL.from, last: 0, top: 0 });
      if (f.hold) { /* кадр для снимка */ } else if (p.fall < f.last) { if (!f.top) f.top = f.t; f.t = FALL.from + (f.top - FALL.from) * p.fall; } else { f.top = 0; f.t = Math.min(FALL.to, f.t + dt * FALL.rate); }
      f.last = p.fall; p.once = null;
    } else if (a.fall) a.fall = null;
    let c, rate = 1;
    if (p.pose === 'sit') c = (p.idx % 3 ? L.sit : L.sit_talk) || L.sit;
    else if (p.pose === 'lie') { c = L.relax; rate = 0; }
    else if (p.pose === 'crouch' && L.crouch) { c = L.crouch; rate = p.moving ? 1.7 : 1; } // в укрытии (этап 14): присел; вдоль укрытия — гусиным шагом
    else if (p.moving && L.walk) {
      // Походка и бег начинаются с одного и того же мига шага, поэтому смешиваются по фазе: до 1,5 м/с — шаг, к 2,9 м/с — бег,
      // между ними — трусца (пассажир спешит к машине). Путь за цикл известен: фаза идёт так, чтобы стопа на земле не скользила;
      // у коротких ног шаг мелкий, поэтому частоту шагов держим в разумных пределах — пусть лучше стопа чуть проскользнёт
      const T = this.typeOf(p), k = L.run ? Math.min(1, Math.max(0, (p.speed - 1.5) / 1.4)) : 0; c = L.walk; a.run = k;
      const path = (L.walk.stride + ((L.run ? L.run.stride : 0) - L.walk.stride) * k) * T.hipY * T.h * p.look.h, dur = L.walk.dur + ((L.run ? L.run.dur : 0) - L.walk.dur) * k;
      rate = Math.min(1.5 + 0.2 * k, Math.max(0.55, p.speed * dur / Math.max(0.2, path))) * L.walk.dur / dur; // в секундах клипа походки
      if (p.back) rate = -rate; // пятится с оружием (этап 14): шаг назад
    } else if (Math.abs(mo.yaw) > MOVE.stepTurn && L.walk && p.pose !== 'crouch' && !p.act) { c = L.walk; rate = 0.95; a.run = 0; // поворачивается на месте — переступает (этап 24), а не крутится на пятках
    } else {
      // стоит на месте: обычные движения ожидания или свой набор (p.acts — зрители концерта танцуют и хлопают)
      const set = p.acts || (p.wpn && (HOLD[p.wpn] || p.wpn === 'bat') ? IDLES_W : IDLES); a.left -= dt;
      if (a.set !== set) { a.set = set; a.idle = p.idx % set.length; a.left = 0.2 + (p.idx % 7) * 0.35; }
      else if (a.left <= 0) { a.idle = (a.idle + 1 + (p.idx & 1)) % set.length; const n = L[set[a.idle]] || L.relax; a.left = n.loop ? 4 + (p.idx % 5) : n.dur - 0.4; }
      c = L[set[a.idle]] || L.relax;
    }
    if (a.cur !== c) {
      a.prev = a.cur; a.pt = a.t; a.w = a.cur ? 0 : 1; a.cur = c;
      a.t = c === L.walk ? (p.phase % 6.283) / 6.283 * c.dur : c.loop || !a.prev ? ((p.idx * 0.377) % 1) * c.dur * (c.loop ? 1 : 0.5) : 0;
      if (!c.loop) a.left = c.dur - a.t - 0.4;
    }
    a.t += dt * (p.fall > 0.3 ? 0 : rate);
    if (a.w < 1) a.w = Math.min(1, a.w + dt * 4.5);
    const wv = p.wave > 0 && !p.moving ? 1 : 0; a.wave += (wv - a.wave) * Math.min(1, dt * 7);
    if (a.wave > 0.01) a.wt += dt; else a.wt = 0;
  }
  // разовое движение name (из ONCE) у человека p; t — с какой секунды отрезка, hold — стоять на этом кадре (снимки, проверки)
  once(p, name, o = {}) {
    const d = ONCE[name], c = d && clips.list[d.clip || name]; if (!c || !d || (p.an && p.an.fall) || p.fall > 0) return false;
    if (HITS.includes(name) && p.once && (!HITS.includes(p.once.name) || p.once.t - p.once.d.from < 0.35)) return false; // очередь пуль не дёргает его каждый кадр, удар не прерывается
    p.once = { name, c, d, t: d.from + (o.t || 0), to: Math.min(c.dur, d.to), hold: !!o.hold }; return true;
  }
  has(name) { return !!clips.list[name]; } // пришёл ли клип
  hasCast(k) { return !!(this.folk && this.byCast && this.byCast[k]); } // пришла ли модель этого героя (этап 16)
  // попадание (этап 14): в голову — свой клип, иначе один из трёх (в корпус, в бок, в живот), если клипы пришли
  hitOnce(p, head = false) {
    const L = clips.list; let name = 'hit';
    if (head && L.hithead) name = 'hithead'; else { const k = HITS[((p.idx || 0) + Math.floor(this.clock * 7)) % 3]; if (L[k]) name = k; }
    return this.once(p, name);
  }
  // раз в кадр: позы и места тех, кто в круге радиуса r вокруг точки (cx, cz), — в таблицы видов; остальные не рисуются
  draw(cx, cz, r) {
    this.cx = cx; this.cz = cz;
    const M = this.m, on = this.folk && this.folkOk;
    if (this.sbag) this.sbag.mesh.visible = this.sbag.strap.visible = false; // сумка Рико видна, только если его нарисовали в этом кадре
    for (const t of this.types) { t.begin(); t.mesh.castShadow = this.folkShadow; }
    for (const id of WPN_IDS) this.wpn[id].count = 0;
    if (this.wear) for (const k in this.wear) this.wear[k].mesh.count = 0;
    let acc = false, shown = 0, pax = 0;
    if (on) {
      const r2 = r * r, wetOut = this.rain > 0.3; // в дождь на пляже не загорают
      for (const p of this.list) {
        const dx = p.x - cx, dz = p.z - cz;
        if (p.inCar && p.ride) { if (this.poseRider(p.ride.host, p.ride.i, p.look, p.idx, cx, cz, r2)) { shown++; pax++; } }
        p.near = dx * dx + dz * dz < MOVE.near * MOVE.near;
        if (!p.vis || !p.an || !p.an.cur || dx * dx + dz * dz > r2 || (wetOut && p.pose === 'lie') || !this.poseFolk(p)) { if (p.accOn) { p.accOn = false; for (const k of ACC) M[k].setMatrixAt(p.idx, ZERO); acc = true; } continue; }
        shown++; if (p.look.hat || p.look.bag || p.look.glasses || p.look.beard || p.gun || p.accOn) { p.accOn = true; acc = true; }
      }
      // люди в машинах: водители потока и своей машины
      for (const rd of this.riders) if (rd.on && this.poseRider(rd.host, rd.i, rd.look, rd.ph, cx, cz, r2)) shown++;
    }
    for (const t of this.types) t.end();
    for (const id of WPN_IDS) if (this.wpn[id].count) this.wpn[id].instanceMatrix.needsUpdate = true;
    if (this.wear) for (const k in this.wear) if (this.wear[k].mesh.count) this.wear[k].mesh.instanceMatrix.needsUpdate = true;
    if (acc) for (const k of ACC) M[k].instanceMatrix.needsUpdate = true;
    this.shown = shown; this.shownPax = pax; // всего людей в кадре; из них пассажиров, сидящих в машине
  }
  // ---------- сумка через плечо (этап 2, модель — этап 9) ----------
  // m — модель pp-bag (props.py: низ на высоте CURB − 2 см, длинная сторона по x); ремень — тонкая полоска от сумки к правому плечу
  setBag(m, mat) {
    if (!m || this.sbag) return false;
    const g = m.geo.clone(); g.translate(0, -(CURB - 0.02) - 0.15, 0); g.rotateY(Math.PI / 2); // середина сумки — в начале координат; широкой стороной к бедру
    const mesh = new THREE.Mesh(g, mat); mesh.castShadow = true; mesh.visible = false; mesh.scale.setScalar(1.05); mesh.name = 'rico-bag';
    const strap = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshLambertMaterial({ color: 0x5a3220, side: THREE.DoubleSide })); strap.visible = false; strap.castShadow = true; strap.frustumCulled = false; strap.name = 'rico-strap';
    this.scene.add(mesh, strap); this.sbag = { mesh, strap }; return true;
  }
  // Ремень сумки (этап 21): лента, натянутая вокруг тела от правого плеча к левому бедру. Раньше была прямая планка, она врастала
  // в рубашку. Плоскость ремня режет туловище в исходной стойке, выпуклая оболочка среза — это и есть натянутый ремень; каждая его
  // точка держится за ближайшую вершину рубашки и двигается вместе с ней.
  strapBuild(strap, T, side, sc) {
    const pos = T.geo.attributes.position, bn = T.geo.attributes.aBone, bw = T.geo.attributes.aWeight, body = new Set(['hips', 'spine', 'spine1', 'spine2', 'neck'].map(k => T.kb[KI[k]]));
    for (let i = 0; i < T.nb; i++) if (T.keyOf[i] === KI.shL || T.keyOf[i] === KI.shR) body.add(i);
    const sp = T.kBoneSpine * 3, x1 = side * 0.118, y1 = T.rp[sp + 1] - 0.42 / sc + 0.1, x0 = -side * 0.062, y0 = T.rp[sp + 1] + 0.12; // низ — у сумки, верх — на плече
    let dx = x0 - x1, dy = y0 - y1; const L = Math.hypot(dx, dy); dx /= L; dy /= L; const nx = -dy, ny = dx, P = [];
    for (let v = 0; v < pos.count; v++) {
      let w = 0; for (let k = 0; k < 4; k++) if (body.has(bn.getComponent(v, k))) w += bw.getComponent(v, k); if (w < 0.7) continue;
      const x = pos.getX(v), y = pos.getY(v), z = pos.getZ(v), off = (x - x1) * nx + (y - y1) * ny; if (Math.abs(off) > 0.013) continue;
      P.push([(x - x1) * dx + (y - y1) * dy, z, v]);
    }
    P.sort((a, b) => a[0] - b[0] || a[1] - b[1]); const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]), H = [];
    for (const A of [P, [...P].reverse()]) { const h = []; for (const q of A) { while (h.length > 1 && cr(h[h.length - 2], h[h.length - 1], q) <= 0) h.pop(); h.push(q); } h.pop(); H.push(...h); }
    if (H.length < 6) return false;
    // оболочка → 44 точки через равные отрезки, чуть над тканью
    let mS = 0, mZ = 0; for (const q of H) { mS += q[0] / H.length; mZ += q[1] / H.length; }
    const seg = H.map((q, i) => { const r = H[(i + 1) % H.length]; return Math.hypot(r[0] - q[0], r[1] - q[1]); }), per = seg.reduce((a, b) => a + b, 0), N = 44, W = 0.0115, R = [];
    for (let i = 0, e = 0, acc = 0; i < N; i++) { const t = per * i / N; while (acc + seg[e] < t) acc += seg[e++]; const k = (t - acc) / seg[e], q = H[e], r = H[(e + 1) % H.length]; let S = q[0] + (r[0] - q[0]) * k, Z = q[1] + (r[1] - q[1]) * k; const g = Math.hypot(S - mS, Z - mZ), o = 1 + 0.0055 / g; S = mS + (S - mS) * o; Z = mZ + (Z - mZ) * o;
      let best = q[2], bd = 1e9; for (const u of P) { const d = (u[0] - S) ** 2 + (u[1] - Z) ** 2; if (d < bd) { bd = d; best = u[2]; } } R.push([x1 + dx * S, y1 + dy * S, Z, best]); }
    const rest = new Float32Array(N * 6), bone = new Uint8Array(N * 4), wt = new Float32Array(N * 4), idx = [];
    R.forEach((q, i) => { rest.set([q[0] + nx * W, q[1] + ny * W, q[2], q[0] - nx * W, q[1] - ny * W, q[2]], i * 6); for (let k = 0; k < 4; k++) { bone[i * 4 + k] = bn.getComponent(q[3], k); wt[i * 4 + k] = bw.getComponent(q[3], k); } const a = i * 2, b = (i + 1) % N * 2; idx.push(a, b, a + 1, b, b + 1, a + 1); });
    const g = strap.geometry; g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 6), 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(N * 6), 3)); g.setIndex(idx);
    strap.userData.S = { N, rest, bone, wt }; return true;
  }
  strapPose(strap, T, row, side, sc) {
    if (strap.userData.S === undefined && !this.strapBuild(strap, T, side, sc)) strap.userData.S = null; const S = strap.userData.S; if (!S) return;
    const P = strap.geometry.attributes.position; let ax = 0, ay = 0, az = 0;
    for (let i = 0; i < S.N * 2; i++) { _w3.set(0, 0, 0); const q = (i >> 1) * 4; for (let k = 0; k < 4; k++) { const w = S.wt[q + k]; if (w > 0.01) _w3.addScaledVector(T.point(row, S.bone[q + k], S.rest[i * 3], S.rest[i * 3 + 1], S.rest[i * 3 + 2], _w4), w); } P.setXYZ(i, _w3.x, _w3.y, _w3.z); ax += _w3.x; ay += _w3.y; az += _w3.z; }
    const M = strap.geometry.attributes.normal, n = S.N * 2; ax /= n; ay /= n; az /= n; for (let i = 0; i < n; i++) { _w3.set(P.getX(i) - ax, (P.getY(i) - ay) * 0.3, P.getZ(i) - az).normalize(); M.setXYZ(i, _w3.x, _w3.y, _w3.z); }
    P.needsUpdate = M.needsUpdate = true; _m.decompose(strap.position, strap.quaternion, strap.scale); strap.visible = true;
  }
  shoulder(p, T, row, sc) {
    const B = this.sbag; if (p.act === 'swim' || p.pose === 'sit' || p.pose === 'lie' || p.fall > 0.2) return;
    const b = T.kBoneSpine * 3, side = Math.sign(T.rp[T.kBoneHandL * 3]) || 1; // в какую сторону по x у модели левая рука
    T.point(row, T.kBoneSpine, T.rp[b] + side * 0.23 / sc, T.rp[b + 1] - 0.42 / sc, T.rp[b + 2] + 0.07 / sc, _w1); _w1.applyMatrix4(_m);
    B.mesh.position.copy(_w1); B.mesh.quaternion.copy(_q); B.mesh.visible = true;
    this.strapPose(B.strap, T, row, side, sc);
  }
  // ---------- люди в машинах ----------
  // host — машина: host.seat(i) → {x, z, cy, k} (место в осях кузова) и host.seatObj() → её кузов (Object3D)
  addRider(host, i, o = {}) { const R = rng((o.seed || 4242 + this.riders.length * 31) >>> 0), rd = { host, i, look: o.look || randomLook(R, { ...o, hat: null, bag: null, glasses: false }), on: true, ph: R() * 20 }; this.riders.push(rd); return rd; }
  removeRider(rd) { const i = this.riders.indexOf(rd); if (i >= 0) this.riders.splice(i, 1); }
  // на сколько подвинуть сидящего, чтобы таз пришёлся на середину стула (0.34.0): в движении «сидит» таз на 15–33 см позади точки человека; y — приподнять низкорослых до подушки
  seatFix(look, top = 0.5) {
    const T = this.folk && this.typeFor(look), C = clips.list.sit; if (!T || !C || !T.rp) return { k: 0.25, y: 0 };
    sampleClip(C, 0, _q1, _h1); const sc = T.h * ((look && look.h) || 1); return { k: Math.min(0.4, Math.max(0, -(T.rp[T.hips * 3 + 2] + _h1[2] * T.hipY) * sc)), y: Math.min(0.1, Math.max(0, top + 0.05 - (T.rp[T.hips * 3 + 1] + _h1[1] * T.hipY) * sc)) };
  }
  // человек сидит в салоне: клип «сидит», таз — на подушке сиденья; водитель (место 0) держит руль
  poseRider(host, i, look, ph, cx, cz, r2) {
    const S = host.seat(i), CL = clips.list; if (!S || !CL.sit || !this.types.length) return false;
    const ob = host.seatObj(); ob.updateWorldMatrix(true, false);
    const e = ob.matrixWorld.elements, dx = e[12] - cx, dz = e[14] - cz; if (dx * dx + dz * dz > r2) return false;
    const T = this.typeFor(look);
    sampleClip(CL.sit, (this.clock + ph) * 0.6, _q1, _h1);
    if (i === 0 && !S.grip) {
      // руки вперёд, к рулю; чуть покачиваются. Поворот вокруг оси «вправо-влево»: рука висит — 0, вперёд — −90°
      const sw = Math.sin((this.clock + ph) * 1.7) * 0.05, up = -1.02, fore = -1.72;
      for (const [A, E, Hn, sg] of [[KI.aL, KI.eL, KI.hL, 1], [KI.aR, KI.eR, KI.hR, -1]]) {
        const a1 = up + sw * sg, a2 = fore - sw * sg;
        _q1[A * 4] = Math.sin(a1 / 2); _q1[A * 4 + 1] = 0; _q1[A * 4 + 2] = 0; _q1[A * 4 + 3] = Math.cos(a1 / 2);
        for (const J of [E, Hn]) { _q1[J * 4] = Math.sin(a2 / 2); _q1[J * 4 + 1] = 0; _q1[J * 4 + 2] = 0; _q1[J * 4 + 3] = Math.cos(a2 / 2); }
      }
    }
    const sc = T.h * S.k;
    // где окажется таз при этой позе (в осях человека) — и сдвиг, чтобы он лёг на подушку
    const py = (T.rp[T.hips * 3 + 1] + _h1[1] * T.hipY) * sc, pz = (T.rp[T.hips * 3 + 2] + _h1[2] * T.hipY) * sc;
    const ox = S.x, oy = S.cy + 0.1 * S.k - py, oz = S.z - 0.06 - pz; // начало осей человека — в осях машины или лодки
    if (i === 0 && S.grip) {
      // за рулём по цели (0.24.0): верх тела наклонён, кисти — на рукоятках гидроцикла или на штурвале катера (локти наружу и вниз),
      // на гидроцикле ноги — по обе стороны сиденья, стопы — в нишах для ног. Точки — в осях лодки: grip — [правая, левая], feet — тоже
      if (S.lean) leanUpper(_q1, S.lean + Math.sin((this.clock + ph) * 1.3) * 0.015);
      T.fk(_q1, _h1); this.rideAt = { ox, oy, oz, sc, T }; // для проверок: где оси человека в осях лодки
      for (const [A, B, C, gp, sg] of RIDE_ARMS) { const g = S.grip[gp]; _it.set((g[0] - ox) / sc, (g[1] - oy) / sc, (g[2] - oz) / sc); limb(T, _q1, A, B, C, _it, _ipo.set(sg * 0.8, -0.55, -0.35)); }
      if (S.feet) for (const [A, B, C, gp, sg] of RIDE_LEGS) { const g = S.feet[gp]; _it.set((g[0] - ox) / sc, (g[1] - oy) / sc, (g[2] - oz) / sc); limb(T, _q1, A, B, C, _it, _ipo.set(sg * 0.55, 0.25, 1), 0, true); }
    }
    _m.compose(_p.set(ox, oy, oz), _q.identity(), _s.set(sc, sc, sc)).premultiply(ob.matrixWorld);
    tintOf(look, T); T.curl[0] = T.curl[1] = i === 0 ? CURL.wheel : CURL.relax; T.face[0] = dx * dx + dz * dz < 200 && T.blinks ? blinkAt(this.clock, ph * 3 | 0) : 0; T.face[1] = 0;
    return T.put(_q1, _h1, _m, _tint) >= 0;
  }
  // ---------- смерть по физике (этап 25) ----------
  // человек p падает по физике от толчка (vx, vy, vz), м/с; head — удар пришёлся в голову. false — далеко или мест нет: упадёт клипом
  die(p, vx, vy, vz, head = false) {
    p.dead = true; if (!this.ragOk || !this.folk || !this.folkOk || p.rag || !p.an || !p.an.cur || !p.vis || p.inCar || p.act === 'swim') return false;
    const dx = p.x - (this.cx || 0), dz = p.z - (this.cz || 0); if (dx * dx + dz * dz > RAG.far * RAG.far || this.rags.length >= RAG.max) return false;
    const T = this.typeOf(p), n = T.count; T.count = 0; const ok = this.poseFolk(p); T.count = n; if (!ok) return false; // поза, в которой его застали: точки тела — из неё
    p.rag = new Ragdoll(p, T, _m, T.h * p.look.h * p.scale, [vx, vy, vz], head); this.rags.push(p.rag); p.once = null; return true;
  }
  ragStep(dt) {
    for (let i = this.rags.length - 1; i >= 0; i--) { const r = this.rags[i], p = r.p;
      if (!p.vis || (p.fall < 0.97 && r.t > 0.6) || p.rag !== r || !this.list.includes(p)) { if (p.rag === r) p.rag = null; this.rags.splice(i, 1); continue; } // поднимают на ноги (скорая) или убрали
      r.step(dt); if (r.hits > 1.2 && !r.thud) { r.thud = true; if (this.onThud) this.onThud(r.x, r.z, Math.min(1, r.hits / 5)); } }
  }
  poseFolk(p) {
    const T = this.typeOf(p), a = p.an, L = p.look, CL = clips.list;
    if (p.rag) { p.rag.pose(_q1, _h1, _m); _q.identity(); T.curl[0] = T.curl[1] = 0.34; T.face[0] = 1; T.face[1] = 0; return this.finish(p, T, _q1, _h1, p.rag.sc, null, false); }
    let q = _q1, hip = _h1;
    sampleClip(a.cur, a.t, _q1, _h1);
    if (a.cur === CL.walk && a.run > 0.01 && CL.run) { sampleClip(CL.run, a.t / CL.walk.dur * CL.run.dur, _q3, _h3); blendPose(_q1, _h1, _q3, _h3, a.run); leanUpper(_q1, -MOVE.hunch * a.run); } // бежит прямее, чем в клипе (этап 24)
    if (a.w < 1 && a.prev) { sampleClip(a.prev, a.pt, _q2, _h2); const w = a.w * a.w * (3 - 2 * a.w); blendPose(_q2, _h2, _q1, _h1, w); q = _q2; hip = _h2; }
    if (a.wave > 0.01) {
      // пассажир зовёт такси: правая рука поднята вверх и в сторону, предплечье качается. Суставы куклы заданы поворотами
      // в осях человека, поэтому руку можно поставить прямо: поворот вокруг оси «вперёд» (рука висит — 0, вверх — 180°)
      // (у игрушечных пропорций рука короче головы — поднятая прямо вверх прячется за голову, поэтому рука идёт в сторону)
      const up = -2.1 + Math.sin(a.wt * 6.5) * 0.14, fore = up - 0.2 + Math.sin(a.wt * 6.5 + 0.7) * 0.62;
      _q3.set(q); const A = KI.aR * 4, E = KI.eR * 4, Hn = KI.hR * 4;
      _q3[A] = 0; _q3[A + 1] = 0; _q3[A + 2] = Math.sin(up / 2); _q3[A + 3] = Math.cos(up / 2);
      _q3[E] = _q3[Hn] = 0; _q3[E + 1] = _q3[Hn + 1] = 0; _q3[E + 2] = _q3[Hn + 2] = Math.sin(fore / 2); _q3[E + 3] = _q3[Hn + 3] = Math.cos(fore / 2);
      blendPose(q, hip, _q3, _h3, a.wave, WAVE);
    }
    const o = p.once, fl = a.fall;
    if (fl && CL.fall) { // падение — клип целиком, вместе с тазом; тело не поворачивается (см. fe ниже)
      sampleClip(CL.fall, fl.t, _qo, _ho); const k = Math.max(0, Math.min(1, (fl.t - FALL.from) / FALL.fin)); blendPose(q, hip, _qo, _ho, k * k * (3 - 2 * k));
    } else if (o) { // удар, взмах битой, попадание: стоя — всем телом, на ходу — только верхом (ноги идут своим шагом)
      sampleClip(o.c, o.t, _qo, _ho);
      const k = Math.max(0, Math.min(1, (o.t - o.d.from) / o.d.fin, (o.to - o.t) / o.d.fout));
      blendPose(q, hip, _qo, _ho, k * k * (3 - 2 * k), p.moving && o.name !== 'dive' && !o.d.full ? UPPER : null); // перекат и пинок — всем телом и на ходу
    }
    if (p.air) { if (q !== _q1) { _q1.set(q); q = _q1; hip = _h1; } airPose(p, a, q, hip, CL); } // этап 24: прыжок и перелезание
    if (p.act) { // бой: руки ставятся прямо, поворотами в осях человека (вокруг оси «вправо»: рука висит — 0, вперёд — −90°)
      if (q !== _q3) { _q3.set(q); }
      const setX = (j, a) => { const o = j * 4; _q3[o] = Math.sin(a / 2); _q3[o + 1] = 0; _q3[o + 2] = 0; _q3[o + 3] = Math.cos(a / 2); };
      const setZ = (j, a) => { const o = j * 4; _q3[o] = 0; _q3[o + 1] = 0; _q3[o + 2] = Math.sin(a / 2); _q3[o + 3] = Math.cos(a / 2); };
      let only = ARM_R;
      if (p.act === 'guitar') only = null; /* руки поставит holdGuitar (этап 29) */
      else if (p.act === 'aim' && HOLD[p.wpn]) only = null; /* руки поставит holdWeapon (этап 24) */
      else if (p.act === 'aim') { const k = -1.5 + Math.max(0, 0.22 - p.actT * 2.2) * (p.kick || 0); for (const j of ARM_R) setX(j, k); if (p.gun > 1) { for (const j of ARM_L) setX(j, -1.25); only = ARMS; } }
      else if (p.act === 'punch' && !o) { const t = Math.min(1, p.actT / 0.28), sw = t < 0.4 ? t / 0.4 : 1 - (t - 0.4) / 0.6, R = (p.side || 0) ? ARM_L : ARM_R; setX(R[0], -0.3 - 1.3 * sw); setX(R[1], -1.9 + 0.5 * sw); setX(R[2], -1.9 + 0.5 * sw); only = R; }
      else if (p.act === 'hands') { const w = Math.sin(p.actT * 9) * 0.05; for (const [A, sg] of [[ARM_R, -1], [ARM_L, 1]]) { setZ(A[0], sg * (2.5 + w)); setZ(A[1], sg * (2.75 + w)); setZ(A[2], sg * (2.75 + w)); } only = ARMS; }
      else if (p.act === 'cower') { for (const [A, sg] of [[ARM_R, -1], [ARM_L, 1]]) { setX(A[0], -2.2); setX(A[1], -3.0 + sg * 0.1); setX(A[2], -3.0); } only = ARMS; }
      else if (p.act === 'photo') { for (const A of [ARM_R, ARM_L]) { setX(A[0], -1.15); setX(A[1], -2.65); setX(A[2], -2.65); } only = ARMS; } // фотоаппарат у лица двумя руками (этап 9)
      else if (p.act === 'film') { setX(KI.aR, -1.35); setX(KI.eR, -1.95); setX(KI.hR, -1.95); } // снимает на камеру: рука с камерой у глаз
      else if (p.act === 'phone') { setX(KI.aR, -0.55); setX(KI.eR, -2.95); setX(KI.hR, -2.95); } // трубка телефона-автомата у уха
      else if (p.act === 'swim') { // кроль (этап 8): рука идёт над головой, гребёт под себя к бедру и возвращается по воздуху; руки — в противофазе
        const t = p.actT * (p.moving ? 4.6 : 2.2); for (const [A, ph] of [[ARM_R, 0], [ARM_L, Math.PI]]) { const a = -Math.PI + ((t + ph) % (2 * Math.PI)); setX(A[0], a); setX(A[1], a - 0.25); setX(A[2], a - 0.25); } only = ARMS; }
      if (q !== _q3 && only) blendPose(q, hip, _q3, _h3, Math.min(1, p.actT * 9), only);
    }
    if (p.twist) { if (q !== _q3) { _q3.set(q); q = _q3; } twistUpper(q, p.twist); } // ходьба с оружием (этап 14): верх тела — к прицелу
    const sc = T.h * L.h * p.scale, lie = p.pose === 'lie', mo = p.mo, up = !lie && !(p.fall > 0.02) && p.pose !== 'sit' && p.act !== 'swim', near = p.near;
    // ---------- этап 24: вес, взгляд, оружие двумя руками, стопы, пальцы, лицо ----------
    let run = a.cur === CL.walk ? a.run || 0 : 0;
    if (mo && up) {
      if (q !== _q1 && q !== _q2 && q !== _q3) q = _q1;
      if (near) turnHead(q, mo.look);
      const H = HOLD[p.wpn]; if (H && (H.long || mo.aim > 0.02) && p.act !== 'hands' && p.act !== 'cower' && !p.air) {
        const kick = Math.max(0, 1 - p.actT * 6) * (p.act === 'aim' ? p.kick || 0 : 0), rel = p.rel === undefined ? null : p.rel, bob = p.moving ? Math.sin(a.t / (CL.walk ? CL.walk.dur : 1) * 12.566) * 0.012 * (1 + run) : 0;
        if (H.long) holdWeapon(T, q, hip, p.wpn, mo.aim, p.twist || 0, p.el || 0, sc, kick, bob, rel);
        else { _qo.set(q); _ho.set(hip); holdWeapon(T, _qo, _ho, p.wpn, 1, p.twist || 0, p.el || 0, sc, kick, 0, rel); const e = mo.aim; blendPose(q, hip, _qo, _ho, e * e * (3 - 2 * e), ARMS); }
      }
      if (p.hold > 0 || p.choke > 0) { _qo.set(q); _ho.set(hip); takeArms(T, _qo, _ho, p, sc); blendPose(q, hip, _qo, _ho, Math.min(1, p.hold > 0 ? p.hold : p.choke), ARMS); } // захват со спины (этап 25)
      if (p.act === 'guitar') p.guitar = holdGuitar(T, q, hip, sc, this.clock, p.guitar);
      if (p.air) airFeet(T, q, hip, p, sc);
      else if (near && !p.tilt && !(p.hop > 0)) plantFeet(T, q, hip, p, sc, Math.max(0, mo.dip) + (p.duck || 0));
    }
    if (mo) mo.dt = 0;
    curlOf(p, run, T.curl); T.face[0] = p.choke > 0 ? Math.min(1, (p.duck || 0) * 3) : near && T.blinks ? blinkAt(this.clock, p.idx) : 0;
    { let say = 0; if (near && T.talks) say = p.say !== undefined && p.say !== null ? p.say : p.talk || a.cur === CL.talk || a.cur === CL.sit_talk ? mouthAt(this.clock, p.idx) * 0.62 : 0; if (mo) { mo.say += (say - mo.say) * 0.45; say = mo.say; } T.face[1] = say; }
    // падение: человек валится на спину (fall 0…1), лежит и «тонет» в земле, когда его пора убрать (sink)
    const fk = p.fall > 0 && !(fl && CL.fall) ? Math.min(1, p.fall) : 0, fe = fk * fk * (3 - 2 * fk);
    const baseY = (mo && up ? mo.y : p.y) + (p.air ? p.air.lift : 0) + Math.sin(Math.min(1, p.hop) * Math.PI) * 0.45 + fe * 0.1 - (p.sink || 0);
    _e.set(lie ? -Math.PI / 2 + 0.12 : p.tilt - fe * (Math.PI / 2 - 0.06) + (mo && up ? mo.tilt : 0), p.a, (p.lean || 0) + (mo && up ? mo.side : 0), 'YXZ'); _q.setFromEuler(_e);
    _m.compose(_p.set(p.x, baseY, p.z), _q, _s.set(sc, sc, sc));
    return this.finish(p, T, q, hip, sc, o, lie);
  }
  // поза готова: человек — в таблицу, на нём — оружие, шляпа, сумка
  finish(p, T, q, hip, sc, o, lie) {
    const L = p.look; tintOf(L, T);
    const row = T.put(q, hip, _m, _tint);
    if (row < 0) return false;
    if (p.wpn && !p.fall && !lie) this.putWeapon(p.wpn, T, row, _m, p.a + (p.twist || 0), q, o && o.name === 'bat' ? 1 : 0, sc);
    if (L.wear && this.wear && this.wear[L.wear] && T.head) this.putWear(L.wear, T, row);
    // шляпа, очки, сумка — прежние детали, надетые на кости модели
    if (L.hat || L.bag || L.glasses || L.beard || p.accOn || p.gun) {
      const M = this.m, i = p.idx, H = T.head, hs = H.r * sc / 0.135;
      // точка модели, привязанная к кости, → место детали в мире; upright — деталь не наклоняется вместе с костью; dy — ниже или выше
      const on = (mesh, bone, x, y, z, sx, sy, sz, upright = false, dy = 0) => {
        T.point(row, bone, x, y, z, _p2, _q4); _p2.applyMatrix4(_m); _p2.y += dy;
        if (upright) _q5.copy(_q); else _q5.copy(_q).multiply(_q4);
        mesh.setMatrixAt(i, _m2.compose(_p2, _q5, _s.set(sx, sy, sz)));
      };
      M.gun.setMatrixAt(i, ZERO); // брусок-пистолет — только у фигурок из частей; у моделей оружие своё (putWeapon)
      if (L.hat === 'straw' || L.hat === 'fedora') { const k = L.hat === 'fedora' ? 0.8 : 1; on(M.hat, T.kBoneHead, H.c[0], H.y - H.r * 0.42, H.c[2], hs * k * 0.86, hs * 0.9, hs * k * 0.86); } else M.hat.setMatrixAt(i, ZERO);
      if (L.hat === 'cap') on(M.cap, T.kBoneHead, H.c[0], H.y - H.r * 0.95, H.c[2] + H.r * 0.05, hs * 1.04, hs * 1.04, hs * 1.04); else M.cap.setMatrixAt(i, ZERO);
      if (L.glasses) on(M.glasses, T.kBoneHead, H.c[0], H.eye, H.f - H.r * 0.06, hs * 0.74, hs * 0.8, hs * 0.5); else M.glasses.setMatrixAt(i, ZERO);
      if (L.hat === 'santa') on(M.santa, T.kBoneHead, H.c[0], H.y - H.r * 0.9, H.c[2] + H.r * 0.04, hs * 1.06, hs * 1.06, hs * 1.06); else M.santa.setMatrixAt(i, ZERO);
      if (L.beard) on(M.beard, T.kBoneHead, H.c[0], H.eye - H.r * 0.62, H.f - H.r * 0.42, hs * 1.05, hs * 1.05, hs * 1.05); else M.beard.setMatrixAt(i, ZERO);
      if (L.bag === 'suitcase') { _p2.set(0.42 / sc, 0.36 / sc, 0.05 / sc).applyMatrix4(_m); M.bag.setMatrixAt(i, _m2.compose(_p2, _q, _s.set(0.36, 0.62, 0.24))); }
      else if (L.bag === 'tote') { const b = T.kBoneHandL * 3; on(M.bag, T.kBoneHandL, T.rp[b], T.rp[b + 1], T.rp[b + 2], 0.1, 0.26, 0.3, true, -0.2); }
      else if (L.bag === 'duffel') { const b = T.kBoneHandL * 3; on(M.bag, T.kBoneHandL, T.rp[b], T.rp[b + 1], T.rp[b + 2], 0.26, 0.3, 0.58, true, -0.26); } // сумка с добычей (этап 7)
      else if (L.bag === 'backpack') { const b = T.kBoneSpine * 3; on(M.bag, T.kBoneSpine, T.rp[b], T.rp[b + 1] - 0.03, T.back - 0.07 / sc, 0.3, 0.38, 0.14); }
      else if (L.bag === 'shoulder' && this.sbag) { M.bag.setMatrixAt(i, ZERO); this.shoulder(p, T, row, sc); }
      else M.bag.setMatrixAt(i, ZERO);
    }
    return true;
  }
  pose(p) {
    const M = this.m, i = p.idx, L = p.look, sc = L.h * p.scale;
    const cy = Math.cos(p.a), sy = Math.sin(p.a);
    let tilt = p.tilt, baseY = p.y + (p.air ? p.air.lift : 0) + Math.sin(Math.min(1, p.hop) * Math.PI) * 0.45;
    let l1 = 0, l2 = 0, k1 = 0, k2 = 0, a1 = 0, a2 = 0, f1 = 0, f2 = 0, hipY = 0.86, lean = 0;
    const ph = p.phase;
    if (p.pose === 'sit') { l1 = l2 = -1.5; k1 = k2 = 1.5; hipY = 0.5; a1 = a2 = -0.5; f1 = f2 = -0.7; }
    else if (p.pose === 'lie') { tilt = -Math.PI / 2 + 0.12; hipY = 0.86; a1 = 0.1; a2 = -0.1; baseY -= 0.0; }
    else if (p.moving) {
      const s = Math.sin(ph), amp = Math.min(0.75, 0.42 + p.speed * 0.12);
      l1 = -s * amp; l2 = s * amp; k1 = Math.max(0, Math.cos(ph)) * 0.8 * amp; k2 = Math.max(0, -Math.cos(ph)) * 0.8 * amp;
      a1 = s * amp * 0.8; a2 = -s * amp * 0.8; f1 = f2 = -0.25;
      baseY += Math.abs(Math.cos(ph)) * 0.035; lean = Math.min(0.14, p.speed * 0.035);
    } else { a1 = 0.04; a2 = -0.04; }
    if (p.wave > 0) { a2 = -2.7 + Math.sin(p.t * 9) * 0.35; f2 = -0.3; }
    if (p.carry) { a1 = 0.12; f1 = 0; }
    if (p.act === 'aim') { a2 = -1.5; f2 = 0; if (p.gun > 1) { a1 = -1.25; f1 = -0.2; } }
    else if (p.act === 'punch') { const t = Math.min(1, p.actT / 0.28), sw = t < 0.4 ? t / 0.4 : 1 - (t - 0.4) / 0.6; a2 = -0.3 - 1.3 * sw; f2 = -1.4 + 1.2 * sw; }
    else if (p.act === 'hands' || p.act === 'cower') { a1 = a2 = -2.9; f1 = f2 = -0.2; }
    else if (p.act === 'photo') { a1 = a2 = -1.2; f1 = f2 = -1.4; } else if (p.act === 'film') { a2 = -1.4; f2 = -0.5; } else if (p.act === 'phone') { a2 = -0.6; f2 = -2.3; } // этап 9
    else if (p.act === 'swim') { const t = p.actT * (p.moving ? 4.6 : 2.2); a1 = -Math.PI + (t % (2 * Math.PI)); a2 = -Math.PI + ((t + Math.PI) % (2 * Math.PI)); f1 = f2 = -0.2; }
    if (p.fall > 0) { const fk = Math.min(1, p.fall), fe = fk * fk * (3 - 2 * fk); tilt -= fe * (Math.PI / 2 - 0.06); baseY += fe * 0.1 - (p.sink || 0); l1 = l2 = k1 = k2 = 0; a1 = 0.2; a2 = -0.2; }
    const put = (mesh, j, ox, oy, oz, ax, sx = 1, syy = 1, sz = 1) => {
      const ct = Math.cos(tilt + lean), st = Math.sin(tilt + lean);
      const y2 = oy * ct - oz * st, z2 = oy * st + oz * ct;
      _p.set(p.x + (ox * cy + z2 * sy) * sc, baseY + y2 * sc, p.z + (-ox * sy + z2 * cy) * sc);
      _e.set(tilt + lean + ax, p.a, 0, 'YXZ'); _q.setFromEuler(_e); _s.set(sx * sc, syy * sc, sz * sc);
      mesh.setMatrixAt(j, _m.compose(_p, _q, _s));
    };
    const skirt = L.legs === 'skirt' || L.legs === 'dress';
    put(M.torso, i, 0, hipY, 0, 0);
    // ноги
    const legs = [[-0.1, l1, k1], [0.1, l2, k2]];
    for (let k = 0; k < 2; k++) {
      const [lx, th, kn] = legs[k];
      put(M.legU, i * 2 + k, lx, hipY, 0, th);
      put(M.legL, i * 2 + k, lx, hipY - 0.44 * Math.cos(th), -0.44 * Math.sin(th), th + kn);
    }
    // руки
    const arms = [[-0.245, a1, f1], [0.245, a2, f2]];
    for (let k = 0; k < 2; k++) {
      const [ax, th, fo] = arms[k], sh = hipY + 0.53;
      put(M.armU, i * 2 + k, ax, sh, 0, th);
      put(M.armL, i * 2 + k, ax, sh - 0.3 * Math.cos(th), -0.3 * Math.sin(th), th + fo);
    }
    const hy = hipY + 0.71;
    put(M.head, i, 0, hy, 0.01, 0, 1, 1.08, 1);
    put(M.hair, i, 0, hy + 0.005, 0, -0.12);
    if (L.hairLong) put(M.hairBack, i, 0, hy + 0.06, 0, 0.05); else M.hairBack.setMatrixAt(i, ZERO);
    if (L.hat === 'straw' || L.hat === 'fedora') put(M.hat, i, 0, hy + 0.1, 0, -0.08, L.hat === 'fedora' ? 0.8 : 1, 1, L.hat === 'fedora' ? 0.8 : 1); else M.hat.setMatrixAt(i, ZERO);
    if (L.hat === 'cap') put(M.cap, i, 0, hy + 0.035, 0.0, -0.05); else M.cap.setMatrixAt(i, ZERO);
    if (L.hat === 'santa') put(M.santa, i, 0, hy + 0.045, 0.0, -0.05); else M.santa.setMatrixAt(i, ZERO);
    if (L.beard) put(M.beard, i, 0, hy - 0.035, 0.085, 0); else M.beard.setMatrixAt(i, ZERO);
    if (L.glasses) put(M.glasses, i, 0, hy + 0.02, 0.118, 0); else M.glasses.setMatrixAt(i, ZERO);
    if (skirt && p.pose !== 'lie') put(M.skirt, i, 0, hipY + 0.06, p.pose === 'sit' ? 0.12 : 0, p.pose === 'sit' ? -1.1 : 0, 1, L.legs === 'dress' ? 0.62 : 0.42, 1); else M.skirt.setMatrixAt(i, ZERO);
    // сумка / чемодан / рюкзак
    if (L.bag === 'suitcase') { put(M.bag, i, 0.42, 0.36, 0.05, 0, 0.36, 0.62, 0.24); }
    else if (L.bag === 'tote') { const th = arms[0][1]; put(M.bag, i, -0.3, hipY + 0.53 - 0.62 * Math.cos(th) - 0.12, -0.62 * Math.sin(th), 0, 0.1, 0.26, 0.3); }
    else if (L.bag === 'duffel') { const th = arms[0][1]; put(M.bag, i, -0.32, hipY + 0.53 - 0.62 * Math.cos(th) - 0.17, -0.62 * Math.sin(th), 0, 0.26, 0.3, 0.58); }
    else if (L.bag === 'backpack') put(M.bag, i, 0, hipY + 0.2, -0.17, 0, 0.3, 0.38, 0.14);
    else if (L.bag === 'shoulder') put(M.bag, i, 0.24, hipY - 0.04, 0.02, 0, 0.1, 0.24, 0.32); // сумка через плечо — у фигурки из частей коробочкой у бедра
    else M.bag.setMatrixAt(i, ZERO);
    if (p.gun && p.act === 'aim' && !p.fall) put(M.gun, i, 0.245, hipY + 0.53 - 0.02, 0.6, 0, 1.1, 1.1, p.gun > 1 ? 2.1 : 1); else M.gun.setMatrixAt(i, ZERO);
  }
}

function mergeGeo(list) {
  let n = 0; for (const g of list) n += (g.index ? g.index.count : g.attributes.position.count);
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3); let o = 0;
  for (const g0 of list) { const g = g0.index ? g0.toNonIndexed() : g0; pos.set(g.attributes.position.array, o); nor.set(g.attributes.normal.array, o); o += g.attributes.position.array.length; }
  const out = new THREE.BufferGeometry(); out.setAttribute('position', new THREE.BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  return out;
}
