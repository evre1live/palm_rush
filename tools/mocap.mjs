// Движения людей → один файл assets/models/mocap.json, общий для всех моделей людей.
//
//   node tools/mocap.mjs            дописать: клипы Tripo из art/tripo/raw/<герой>-b-<имя>.glb — в уже готовый
//                                   assets/models/mocap.json (походка, бег, жесты и танцы пришли из «Такси» и остаются)
//   node tools/mocap.mjs --info     то же, но только показать: длина, где в клипе движение, шаг походки
//
// PALM RUSH: клипы боя куплены у Tripo для Рико (pd-rico, скелет v1.0): взмах битой, удар кулаком, падение, попадание
// в корпус, бегство. Файлов походки и бега «Такси» здесь нет — их клипы берутся из готового mocap.json как есть.
//
// Формат тот же, что в «Рыбаке» (оттуда и библиотека art/mocap/rybak.json: жесты и танцы, купленные у Tripo для героя
// «Рыбака», и клипы из набора Quaternius Universal Animation Library, лицензия CC0). В клипе — не кости модели, а повороты
// двадцати суставов «куклы», у которой руки и ноги в исходной стойке смотрят прямо вниз: поворот кости = поворот
// сустава × исходная ориентация кости в этой стойке (её считает tools/folk.py для каждого человека). Таз — сдвиг
// в долях его высоты над стопой. Поэтому один клип подходит любому человеку.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const RAW = path.join(ROOT, 'art/tripo/raw');
const LIB = path.join(ROOT, 'art/mocap/rybak.json');
const OUT = path.join(ROOT, 'assets/models/mocap.json');
const FPS = 20;
// клипы Tripo: имя в игре → [герой, пресет, с какой секунды, сколько секунд (0 — до конца), по кругу]
// у походки и бега отрезок по кругу подбирается сам (cycle: сколько шагов взять)
const TRIPO = {
  bat: { src: 'pd-rico', preset: 'slash' },
  box: { src: 'pd-rico', preset: 'box_01' },
  fall: { src: 'pd-rico', preset: 'fall' },
  hit: { src: 'pd-rico', preset: 'hit_to_body_01' },
  // этап 14: перекат, попадания в голову, в бок, в живот, испуг (прохожий отпрыгивает от выстрела)
  dive: { src: 'pd-rico', preset: 'dive' }, hithead: { src: 'pd-rico', preset: 'hit_to_head' }, hitside: { src: 'pd-rico', preset: 'hit_to_side' },
  hitgut: { src: 'pd-rico', preset: 'hit_to_stomach' }, fright: { src: 'pd-rico', preset: 'frightened' },
  // этап 24: прыжок, спрыгивание, перелезание, связка ударов и пинок, поворот; раненый на земле (куплен на этапе 14)
  jump: { src: 'pd-rico', preset: 'jump' }, jumpdown: { src: 'pd-rico', preset: 'jump_down' }, climb: { src: 'pd-rico', preset: 'climb' },
  box2: { src: 'pd-rico', preset: 'box_02' }, box3: { src: 'pd-rico', preset: 'box_03' }, kick: { src: 'pd-rico', preset: 'front_kick_01' }, turn: { src: 'pd-rico', preset: 'turn' },
  hurt: { src: 'pd-rico', preset: 'hurt' }, shoot: { src: 'pd-rico', preset: 'shoot' }, scared: { src: 'pd-rico', preset: 'scared_01' }
  // куплены на этапе 14, но в игру пока не взяты: scared_01 (сжался от страха), hurt (раненый на земле, 13,8 с),
  // shoot (присед и стрельба, 9 с) — файлы в art/tripo/raw, задачи — в art/tripo/state.json
  // flee_01 (бегство) куплен, но цикл в нём один и стык плохой (21° на сустав) — в игру не взят
};
// клипы из библиотеки «Рыбака»: имя в игре → имя там
const FROM_LIB = process.env.MOCAP_LIB ? {
  relax: 'standing_relax', look: 'look_around', sit: 'u_sit', sit_talk: 'u_sit_talk', fold: 'u_fold', talk: 'u_talk', call: 'u_call',
  yes: 'u_yes', no: 'u_no', clap: 'clap', cheer: 'cheer', dance1: 'dance_01', dance2: 'dance_02', sad: 'frustrated_01',
  crouch: 'u_crouch', // этап 14: присел в укрытии (есть ещё u_kneel)
  throw: 'u_throw' // этап 25: бросок гранаты
} : {};
const NAMES = {
  hips: /Hips$/, spine: /Spine$/, spine1: /Spine1$/, spine2: /Spine2$/, neck: /Neck$/, head: /Head$/,
  shL: /LeftShoulder$/, aL: /LeftArm$/, eL: /LeftForeArm$/, hL: /LeftHand$/,
  shR: /RightShoulder$/, aR: /RightArm$/, eR: /RightForeArm$/, hR: /RightHand$/,
  lL: /LeftUpLeg$/, kL: /LeftLeg$/, fL: /LeftFoot$/, lR: /RightUpLeg$/, kR: /RightLeg$/, fR: /RightFoot$/
};
const KEYS = Object.keys(NAMES);
const DOWN = new THREE.Vector3(0, -1, 0);

function readGlb(file) {
  const b = fs.readFileSync(file);
  const jl = b.readUInt32LE(12);
  const json = JSON.parse(b.subarray(20, 20 + jl).toString('utf8'));
  const bo = 20 + jl;
  return { json, bin: b.subarray(bo + 8, bo + 8 + b.readUInt32LE(bo)) };
}
const SIZE = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
function accessor(g, i) {
  const a = g.json.accessors[i], v = g.json.bufferViews[a.bufferView], n = SIZE[a.type];
  const T = { 5126: [4, (o) => g.bin.readFloatLE(o)], 5122: [2, (o) => Math.max(-1, g.bin.readInt16LE(o) / 32767)], 5120: [1, (o) => Math.max(-1, g.bin.readInt8(o) / 127)], 5123: [2, (o) => g.bin.readUInt16LE(o) / 65535], 5121: [1, (o) => g.bin.readUInt8(o) / 255] }[a.componentType];
  if (!T) throw new Error(`не умею читать числа вида ${a.componentType}`);
  const off = (v.byteOffset || 0) + (a.byteOffset || 0), stride = v.byteStride || n * T[0];
  const out = new Float32Array(a.count * n);
  for (let k = 0; k < a.count; k++) for (let c = 0; c < n; c++) out[k * n + c] = T[1](off + k * stride + c * T[0]);
  return out;
}
/** Скелет файла: узлы с исходными поворотами, кто чей родитель, какая кость — какой сустав. */
function rig(g) {
  const N = g.json.nodes.map((n, i) => {
    const o = { i, name: n.name || '', parent: -1, t: new THREE.Vector3(), q: new THREE.Quaternion(), s: new THREE.Vector3(1, 1, 1) };
    if (n.matrix) new THREE.Matrix4().fromArray(n.matrix).decompose(o.t, o.q, o.s);
    else { if (n.translation) o.t.fromArray(n.translation); if (n.rotation) o.q.fromArray(n.rotation); if (n.scale) o.s.fromArray(n.scale); }
    return o;
  });
  g.json.nodes.forEach((n, i) => (n.children || []).forEach((c) => (N[c].parent = i)));
  const key = {};
  for (const k of KEYS) { const hit = N.find((n) => NAMES[k].test(n.name)); if (!hit) throw new Error(`нет кости ${k}`); key[k] = hit.i; }
  const order = [], seen = new Set();
  const visit = (i) => { if (seen.has(i)) return; if (N[i].parent >= 0) visit(N[i].parent); seen.add(i); order.push(i); };
  N.forEach((_, i) => visit(i));
  return { N, key, order };
}
/** Мировые матрицы всех узлов при данных местных поворотах (q[i]) и сдвигах (t[i]). */
function pose(R, q, t) {
  const W = R.N.map(() => new THREE.Matrix4()), m = new THREE.Matrix4();
  for (const i of R.order) {
    const n = R.N[i];
    m.compose(t[i] || n.t, q[i] || n.q, n.s);
    if (n.parent >= 0) W[i].multiplyMatrices(W[n.parent], m); else W[i].copy(m);
  }
  return W;
}
const quatOf = (m) => { const p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3(); m.decompose(p, q, s); return q; };
const posOf = (m) => new THREE.Vector3().setFromMatrixPosition(m);
/** Исходные ориентации костей «в стойке куклы» — то же правило, что в tools/folk.py. */
function canonOf(R) {
  const W = pose(R, [], []), at = {};
  for (const k in R.key) at[k] = posOf(W[R.key[k]]);
  const left = at.aL.clone().sub(at.aR).setY(0).normalize();
  const fwd = left.clone().cross(new THREE.Vector3(0, 1, 0)).normalize();
  // поворот вокруг вертикали, а не «кратчайший»: человек, стоящий спиной, не должен перевернуться
  const fix = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -Math.atan2(fwd.x, fwd.z));
  const rest = {};
  for (const k in R.key) { rest[k] = quatOf(W[R.key[k]]).premultiply(fix); at[k].applyQuaternion(fix); }
  const canon = {};
  for (const k in rest) canon[k] = rest[k].clone();
  const swing = (a, b) => new THREE.Quaternion().setFromUnitVectors(at[b].clone().sub(at[a]).normalize(), DOWN);
  for (const [a, b, tip] of [['aL', 'eL'], ['eL', 'hL', 'hL'], ['aR', 'eR'], ['eR', 'hR', 'hR'], ['lL', 'kL'], ['kL', 'fL', 'fL'], ['lR', 'kR'], ['kR', 'fR', 'fR']]) {
    const s = swing(a, b);
    canon[a] = s.clone().multiply(rest[a]);
    if (tip) canon[tip] = s.clone().multiply(rest[tip]);
  }
  const feet = Math.min(at.fL.y, at.fR.y);
  return { fix, canon, hipY: at.hips.y - feet, hip0: at.hips.clone(), at };
}
/** Клип файла: по времени — местные повороты и сдвиги узлов. */
function sampler(g, anim) {
  const tracks = anim.channels.map((c) => {
    const s = anim.samplers[c.sampler];
    return { node: c.target.node, path: c.target.path, time: accessor(g, s.input), val: accessor(g, s.output), step: s.interpolation === 'STEP' };
  }).filter((t) => t.path === 'rotation' || t.path === 'translation');
  const t0 = Math.min(...tracks.map((t) => t.time[0])), t1 = Math.max(...tracks.map((t) => t.time[t.time.length - 1]));
  const a = new THREE.Quaternion(), b = new THREE.Quaternion();
  return {
    dur: t1 - t0,
    at(time, q, tr) {
      time += t0;
      for (const t of tracks) {
        const T = t.time;
        let i = 0;
        while (i < T.length - 2 && T[i + 1] <= time) i++;
        const k = T.length < 2 || t.step ? 0 : Math.min(1, Math.max(0, (time - T[i]) / Math.max(1e-6, T[i + 1] - T[i])));
        const j = Math.min(T.length - 1, i + 1);
        if (t.path === 'rotation') q[t.node] = a.fromArray(t.val, i * 4).clone().slerp(b.fromArray(t.val, j * 4), k);
        else tr[t.node] = new THREE.Vector3().fromArray(t.val, i * 3).lerp(new THREE.Vector3().fromArray(t.val, j * 3), k);
      }
    }
  };
}
/** Поза куклы в момент time: повороты суставов, сдвиг таза (в долях его высоты) и места стоп (в осях человека, в долях высоты таза). */
function puppet(R, C, S, time) {
  const q = [], tr = [];
  S.at(time, q, tr);
  const W = pose(R, q, tr), out = { q: {}, hip: null, foot: {} };
  for (const k of KEYS) out.q[k] = quatOf(W[R.key[k]]).premultiply(C.fix).multiply(C.canon[k].clone().invert()).normalize();
  out.hip = posOf(W[R.key.hips]).applyQuaternion(C.fix).sub(C.hip0).divideScalar(C.hipY);
  for (const k of ['fL', 'fR']) out.foot[k] = posOf(W[R.key[k]]).applyQuaternion(C.fix).divideScalar(C.hipY);
  return out;
}
const b64 = (i16) => Buffer.from(i16.buffer, i16.byteOffset, i16.byteLength).toString('base64');
const unb64 = (s) => { const b = Buffer.from(s, 'base64'); return new Int16Array(b.buffer, b.byteOffset, b.byteLength / 2); };

const info = process.argv.includes('--info');
const out = fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, 'utf8')) : { fps: FPS, keys: KEYS, clips: {} };
if (out.fps !== FPS || out.keys.join() !== KEYS.join()) throw new Error('готовый mocap.json в другом виде');
const only = (process.argv.find((a) => a.startsWith('--only=')) || '').slice(7).split(',').filter(Boolean);
// ---------- клипы Tripo ----------
for (const [name, c] of Object.entries(TRIPO)) {
  if (only.length && !only.includes(name)) continue;
  const file = path.join(RAW, `${c.src}-b-${c.preset}.glb`);
  if (!fs.existsSync(file)) { console.log(`${name}: файла нет — пропуск`); continue; }
  const g = readGlb(file), R = rig(g), C = canonOf(R), S = sampler(g, g.json.animations[0]);
  let from = c.from || 0, len = c.len || S.dur - from, loop = !!c.loop, stride = 0, note = '';
  if (c.cycle) {
    // Походка: ищем отрезок в целое число шагов, у которого начало и конец совпадают лучше всего.
    // Шаг виден по тому, какая стопа впереди: знак разности стоп вдоль хода меняется дважды за цикл.
    const dt = 1 / 120, n = Math.floor(S.dur / dt), P = [];
    for (let i = 0; i <= n; i++) P.push(puppet(R, C, S, i * dt));
    const d = P.map((p) => p.foot.fL.z - p.foot.fR.z);
    const zero = [];
    for (let i = 1; i < d.length; i++) if (d[i - 1] <= 0 && d[i] > 0) zero.push(i - d[i] / (d[i] - d[i - 1])); // левая стопа выходит вперёд
    if (zero.length < 2) throw new Error(`${name}: в клипе нет полного цикла шагов`);
    const per = (zero[zero.length - 1] - zero[0]) / (zero.length - 1) * dt; // длительность цикла (два шага)
    const cycles = Math.max(1, Math.min(Math.round(c.cycle / 2), Math.floor((S.dur - zero[0] * dt) / per + 1e-3)));
    const diff = (a, b) => KEYS.reduce((s, k) => s + a.q[k].angleTo(b.q[k]), 0);
    // начало — в миг, когда левая стопа выходит вперёд: у походки и бега один и тот же отсчёт, их можно смешивать по фазе
    // (если лучший стык выходит от шага другой ноги, отрезок берётся от него, а кадры потом сдвигаются по кругу на полцикла)
    const zeroR = [];
    for (let i = 1; i < d.length; i++) if (d[i - 1] >= 0 && d[i] < 0) zeroR.push(i - d[i] / (d[i] - d[i - 1]));
    let best = null;
    for (const [list, half] of [[zero, 0], [zeroR, 1]]) for (const z0 of list) { const i = Math.round(z0), j = i + Math.round(per * cycles / dt); if (j > n) continue; const e = diff(P[i], P[j]); if (!best || e < best.e) best = { e, i, half }; }
    if (!best) throw new Error(`${name}: цикл не помещается в клип`);
    c.half = best.half;
    from = best.i * dt; len = per * cycles; loop = true;
    // длина шага: пока стопа на земле, она уходит назад относительно таза — её путь за опору и есть шаг
    const z = P.map((p) => Math.max(p.foot.fL.z, p.foot.fR.z) - Math.min(p.foot.fL.z, p.foot.fR.z));
    stride = 2 * Math.max(...z); // путь за цикл в долях высоты таза: два шага по наибольшему разносу стоп
    note = `; цикл ${per.toFixed(3)} с × ${cycles}, начало ${from.toFixed(3)} с${best.half ? ' (с шага правой, сдвинут на полцикла)' : ''}, стык ${(best.e / KEYS.length * 57.3).toFixed(2)}° на сустав, путь за цикл ${stride.toFixed(2)} высоты таза`;
  }
  const n = Math.max(2, Math.round(len * FPS) + 1), step = len / (n - 1);
  const Q = new Int16Array(n * KEYS.length * 4), H = new Int16Array(n * 3), prev = {}, act = [];
  for (let f = 0; f < n; f++) {
    const p = puppet(R, C, S, from + f * step);
    let move = 0;
    KEYS.forEach((k, ki) => {
      const q = p.q[k];
      if (prev[k]) { if (prev[k].dot(q) < 0) q.set(-q.x, -q.y, -q.z, -q.w); move += prev[k].angleTo(q); }
      prev[k] = q.clone();
      Q.set([q.x, q.y, q.z, q.w].map((v) => Math.round(v * 32767)), (f * KEYS.length + ki) * 4);
    });
    act.push(move);
    H.set([p.hip.x, p.hip.y, p.hip.z].map((v) => Math.round(Math.max(-3, Math.min(3, v)) * 10000)), f * 3);
  }
  if (c.cycle) {
    // шаг и бег «на месте» у Tripo стоят не над началом координат (бег — на полметра впереди): средний сдвиг таза по земле убираем
    for (const c3 of [0, 2]) { let m = 0; for (let f = 0; f < n; f++) m += H[f * 3 + c3]; m = Math.round(m / n); for (let f = 0; f < n; f++) H[f * 3 + c3] -= m; }
  }
  if (loop) {
    // последний кадр = первому: стык без скачка (отрезок подобран, остаток разносим по последней четверти секунды)
    const B = Math.min(Math.round(FPS * 0.25), Math.floor(n / 4)), qa = new THREE.Quaternion(), qb = new THREE.Quaternion();
    for (let i = 1; i <= B; i++) {
      const f = n - 1 - B + i, k = i / B;
      for (let ki = 0; ki < KEYS.length; ki++) {
        const o = (f * KEYS.length + ki) * 4, l = ((n - 1) * KEYS.length + ki) * 4;
        // на сколько последний кадр расходится с первым — эту разницу плавно убираем
        qa.set(Q[l], Q[l + 1], Q[l + 2], Q[l + 3]).normalize(); qb.set(Q[ki * 4], Q[ki * 4 + 1], Q[ki * 4 + 2], Q[ki * 4 + 3]).normalize();
        if (qa.dot(qb) < 0) qb.set(-qb.x, -qb.y, -qb.z, -qb.w);
        const fixq = qb.clone().multiply(qa.clone().invert()); // поправка, переводящая последний кадр в первый
        const cur = new THREE.Quaternion(Q[o], Q[o + 1], Q[o + 2], Q[o + 3]).normalize();
        const part = new THREE.Quaternion().slerp(fixq, k);
        const res = part.multiply(cur).normalize();
        if (res.dot(cur) < 0) res.set(-res.x, -res.y, -res.z, -res.w);
        Q.set([res.x, res.y, res.z, res.w].map((v) => Math.round(v * 32767)), o);
      }
      for (let c3 = 0; c3 < 3; c3++) H[f * 3 + c3] = Math.round(H[f * 3 + c3] + (H[c3] - H[(n - 1) * 3 + c3]) * k);
    }
  }
  if (c.half) {
    // сдвиг по кругу на полцикла: клип начинается с выхода вперёд левой стопы
    const m = n - 1, k = Math.round(m / 2), Q2 = new Int16Array(Q.length), H2 = new Int16Array(H.length), W = KEYS.length * 4;
    for (let f = 0; f < n; f++) { const g2 = (f + k) % m; Q2.set(Q.subarray(g2 * W, g2 * W + W), f * W); H2.set(H.subarray(g2 * 3, g2 * 3 + 3), f * 3); }
    // знак кватерниона на стыке сдвинутых половин мог перевернуться — выравниваем по соседнему кадру
    for (let f = 1; f < n; f++) for (let ki = 0; ki < KEYS.length; ki++) { const o = f * W + ki * 4, p0 = o - W; if (Q2[o] * Q2[p0] + Q2[o + 1] * Q2[p0 + 1] + Q2[o + 2] * Q2[p0 + 2] + Q2[o + 3] * Q2[p0 + 3] < 0) for (let c4 = 0; c4 < 4; c4++) Q2[o + c4] = -Q2[o + c4]; }
    Q.set(Q2); H.set(H2);
  }
  out.clips[name] = { n, loop, fps: +(1 / step).toFixed(4), ...(stride ? { stride: +stride.toFixed(4) } : {}), q: b64(Q), hip: b64(H) };
  console.log(`${name}: ${len.toFixed(2)} с из ${S.dur.toFixed(2)}, ${n} кадров${loop ? ', по кругу' : ''}${note}`);
  if (info) { const per = []; for (let s = 0; s * FPS < act.length; s++) per.push(Math.round((act.slice(s * FPS, (s + 1) * FPS).reduce((a, b) => a + b, 0) / FPS) * 100)); console.log(`   движение по секундам: ${per.join(' ')}`); }
}
// ---------- клипы из библиотеки ----------
const lib = Object.keys(FROM_LIB).length ? JSON.parse(fs.readFileSync(LIB, 'utf8')) : { fps: FPS, keys: KEYS, clips: {} };
if (lib.fps !== FPS || lib.keys.join() !== KEYS.join()) throw new Error('библиотека клипов в другом виде');
for (const [name, src] of Object.entries(FROM_LIB)) {
  const c = lib.clips[src];
  if (!c) { console.log(`${name}: в библиотеке нет ${src} — пропуск`); continue; }
  out.clips[name] = { n: c.n, loop: !!c.loop, q: c.q, hip: c.hip };
  if (info) {
    const H = unb64(c.hip); let lo = 9, hi = -9;
    for (let f = 0; f < c.n; f++) { lo = Math.min(lo, H[f * 3 + 1] / 1e4); hi = Math.max(hi, H[f * 3 + 1] / 1e4); }
    console.log(`${name} (${src}): ${((c.n - 1) / FPS).toFixed(2)} с${c.loop ? ', по кругу' : ''}; таз по высоте ${lo.toFixed(2)}…${hi.toFixed(2)}`);
  }
}
if (!info) {
  fs.writeFileSync(OUT, JSON.stringify(out));
  console.log(`→ ${path.relative(ROOT, OUT)} (${(fs.statSync(OUT).size / 1024).toFixed(0)} КБ), клипов: ${Object.keys(out.clips).length}`);
}
