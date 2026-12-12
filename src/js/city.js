// Кварталы: раскладка домов по участкам, дворы, сады. Особые места — в landmarks.js.
import { blocks, CURB, addRect, addCircle } from './map.js';
import { C } from './config.js';
import { rng, shade } from './geom.js';
import { building, STYLES, SHOPS } from './buildings.js';
import { PROTO, hedge, bougainvillea, crate, tableSet, umbrella } from './props.js';
import { palmPit } from './street.js';
import { placeModel } from './sites.js';
import { MODELS } from './models.js';

const PS = 1 / 8;
let shopIdx = 0;
const shopOrder = [];
function nextShop(R) {
  if (!shopOrder.length) { for (let i = 0; i < SHOPS.length; i++) shopOrder.push(i); for (let i = shopOrder.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [shopOrder[i], shopOrder[j]] = [shopOrder[j], shopOrder[i]]; } }
  return SHOPS[shopOrder[shopIdx++ % shopOrder.length]];
}
let styleIdx = 0;
function nextStyle(R) { styleIdx = (styleIdx + R.int(1, 4)) % STYLES.length; return STYLES[styleIdx]; }

export function paveRect(world, x0, z0, x1, z1, tint = C.plaza, y = CURB) { world.at((x0 + x1) / 2, (z0 + z1) / 2).pave.rect(x0, z0, x1, z1, y, PS, tint); }
// высота площадки поверх мощения квартала: на 2 см выше. Две плиты на одной высоте спорят за каждую точку экрана —
// по ним бегут полосы и мерцают при движении камеры. Всё, что лежит на такой площадке (пятна, разметка), — ещё выше.
export const PAD_Y = CURB + 0.02;
export function grassRect(world, x0, z0, x1, z1, tint = C.grass, y = CURB + 0.03) {
  const ch = world.at((x0 + x1) / 2, (z0 + z1) / 2);
  ch.grass.rect(x0, z0, x1, z1, y, 1 / 5, tint);
  ch.main.box2(x0 - 0.12, CURB, z0 - 0.12, x1 + 0.12, y - 0.005, z1 + 0.12, C.curb, { f: 55 });
}
// садовая полоса с живой изгородью и растениями
export function gardenStrip(world, x0, z0, x1, z1, R, o = {}) {
  grassRect(world, x0, z0, x1, z1, R() < 0.5 ? C.grass : C.grass2);
  const b = world.at((x0 + x1) / 2, (z0 + z1) / 2).main;
  const horiz = (x1 - x0) > (z1 - z0), len = horiz ? x1 - x0 : z1 - z0;
  const n = Math.max(1, Math.round(len / (o.step || 3.4)));
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n + R.range(-0.08, 0.08) / n;
    const px = horiz ? x0 + len * t : (x0 + x1) / 2, pz = horiz ? (z0 + z1) / 2 : z0 + len * t;
    const k = R();
    if (k < 0.3) b.stamp(PROTO.bush[R.int(0, 3)], px, CURB, pz, R() * 6, R.range(0.9, 1.3));
    else if (k < 0.5) bougainvillea(b, px, CURB, pz, 1.6, 1.1, 1.0, R.int(1, 9999), { dens: 0.9 });
    else if (k < 0.62 && o.palms !== false) { b.stamp(PROTO.palmSmall[R.int(0, 1)], px, CURB, pz, R() * 6, R.range(0.9, 1.2)); }
    else if (k < 0.85) b.stamp(PROTO.bush[R.int(1, 2)], px, CURB, pz, R() * 6, R.range(1.0, 1.4));
  }
}
function alleyStuff(world, x0, z0, x1, z1, R) {
  const b = world.at((x0 + x1) / 2, (z0 + z1) / 2).main;
  const horiz = (x1 - x0) > (z1 - z0), len = horiz ? x1 - x0 : z1 - z0;
  const n = Math.round(len / 7);
  for (let i = 0; i < n; i++) {
    const t = (i + R()) / n;
    const px = horiz ? x0 + len * t : R.range(x0 + 0.6, x1 - 0.6), pz = horiz ? R.range(z0 + 0.6, z1 - 0.6) : z0 + len * t;
    const k = R();
    if (k < 0.3) { crate(b, px, CURB, pz, 0.8, 0.6, 0.6, C.wood, R() * 3); if (R() < 0.5) crate(b, px + 0.1, CURB + 0.6, pz, 0.7, 0.5, 0.55, shade(C.wood, 1.1), R() * 3); addCircle(px, pz, 0.5, 'crate'); }
    else if (k < 0.5) { b.stamp(PROTO.bin, px, CURB, pz, 0); addCircle(px, pz, 0.32, 'bin'); }
    else if (k < 0.75) { b.stamp(PROTO.plants[R.int(0, 6)], px, CURB, pz, R() * 6, R.range(0.9, 1.2)); addCircle(px, pz, 0.45, 'pot'); }
  }
}

// внутренний двор: газон, бассейн или столики
export function yard(world, x0, z0, x1, z1, R) {
  const w = x1 - x0, d = z1 - z0; if (w < 3 || d < 3) return;
  const ch = world.at((x0 + x1) / 2, (z0 + z1) / 2), b = ch.main;
  const k = R();
  if (k < 0.45 && w > 7 && d > 7) { // бассейн
    grassRect(world, x0 + 0.3, z0 + 0.3, x1 - 0.3, z1 - 0.3);
    const px0 = x0 + 1.6, pz0 = z0 + 1.8, px1 = x1 - 1.6, pz1 = z1 - 2.6;
    b.box2(px0 - 0.45, CURB, pz0 - 0.45, px1 + 0.45, CURB + 0.12, pz1 + 0.45, 0xfff0d6, { f: 55 });
    b.box2(px0, CURB + 0.121, pz0, px1, CURB + 0.125, pz1, 0x4fd2d0, { f: 4 });
    b.box2(px0 + 0.5, CURB + 0.126, pz0 + 0.5, px1 - 0.5, CURB + 0.127, (pz0 + pz1) / 2, 0x7fe6e0, { f: 4 });
    addRect(px0, pz0, px1, pz1, 'pool');
    for (let i = 0; i < 2; i++) b.stamp(PROTO.lounger[R.int(0, 2)], px0 + 1 + i * 1.4, CURB, pz1 + 1.4, Math.PI);
    b.stamp(PROTO.palmSmall[R.int(0, 1)], x1 - 1.0, CURB, z0 + 1.0, R() * 6, R.range(0.9, 1.2));
    b.stamp(PROTO.bush[R.int(0, 3)], x0 + 0.9, CURB, z0 + 0.9, R() * 6, 1.2);
  } else if (k < 0.8) { // сад
    grassRect(world, x0 + 0.3, z0 + 0.3, x1 - 0.3, z1 - 0.3, R() < 0.5 ? C.grass : C.grass2);
    const n = Math.round(w * d / 16);
    for (let i = 0; i < n; i++) {
      const px = R.range(x0 + 1, x1 - 1), pz = R.range(z0 + 1, z1 - 1), t = R();
      if (t < 0.35) { b.stamp(PROTO.palmSmall[R.int(0, 1)], px, CURB, pz, R() * 6, R.range(0.9, 1.3)); addCircle(px, pz, 0.3, 'palm'); }
      else if (t < 0.7) b.stamp(PROTO.bush[R.int(0, 3)], px, CURB, pz, R() * 6, R.range(0.9, 1.4));
      else bougainvillea(b, px, CURB, pz, 1.8, 1.2, 1.4, R.int(1, 9999), { dens: 0.8 });
    }
  } else { // дворик со столиками
    const n = Math.max(1, Math.round(w * d / 22));
    for (let i = 0; i < n; i++) {
      const px = R.range(x0 + 1.5, x1 - 1.5), pz = R.range(z0 + 1.5, z1 - 1.5);
      tableSet(b, px, CURB, pz, R.int(1, 9999), { chairs: R.int(2, 4) });
      if (R() < 0.6) umbrella(b, px, CURB, pz, 1.35, 2.3, R.pick([0xff8fa8, 0x8fd9bb, 0xffc94a, 0xff7f66]), 0xfff6ea, R() * 3);
      addCircle(px, pz, 0.9, 'table');
    }
    for (let i = 0; i < 3; i++) b.stamp(PROTO.plants[R.int(0, 6)], R.range(x0 + 0.6, x1 - 0.6), CURB, R() < 0.5 ? z0 + 0.6 : z1 - 0.6, R() * 6, 1.1);
  }
}

// Дом моделью из Tripo на участке (этап 11.12, «город без повторов»): вход в сторону q (0 — на юг, +Z; 1 — на восток; 2 — на север;
// 3 — на запад), фасад — по краю участка у улицы, дом посередине; что осталось от участка за домом — двор (газон, бассейн или
// столики), по бокам — садовые полосы. Нет модели в манифесте — обычный дом из кода.
// cb(S, info) — зовётся, когда модель встала: info.door — середина входа на линии фасада, info.n — наружу от фасада
export function houseLot(id, q, cb = null) {
  return (world, x0, z0, x1, z1, R) => {
    const m = MODELS[id];
    if (!m) { building(world, x0, z0, x1, z1, { seed: R.int(1, 1e6), style: nextStyle(R), floors: 2, shopS: q === 0, roof: 'flat' }); if (cb) { const n = [[0, 1], [1, 0], [0, -1], [-1, 0]][q]; cb(null, { door: [(x0 + x1) / 2 + n[0] * (x1 - x0) / 2, (z0 + z1) / 2 + n[1] * (z1 - z0) / 2], n, q, lot: [x0, z0, x1, z1] }); } return; }
    const c = [1, 0, -1, 0][q], s = [0, 1, 0, -1][q], rot = (mx, mz) => [mx * c + mz * s, -mx * s + mz * c], set = 0.4;
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, F = [[cx, z1 - set], [x1 - set, cz], [cx, z0 + set], [x0 + set, cz]][q];
    const o = rot(0, m.wall[3]), d = rot(m.door || 0, m.wall[3]); // середина передней стены — на краю участка, дверь — где выйдет
    const S = placeModel(world, id, q, F[0] - o[0] + d[0], F[1] - o[1] + d[1]);
    if (cb) cb(S, { door: [F[0] - o[0] + d[0], F[1] - o[1] + d[1]], n: [[0, 1], [1, 0], [0, -1], [-1, 0]][q], q, lot: [x0, z0, x1, z1] });
    const A = S.to(m.box[0], m.box[1]), B = S.to(m.box[2], m.box[3]), r = [Math.min(A[0], B[0]), Math.min(A[1], B[1]), Math.max(A[0], B[0]), Math.max(A[1], B[1])], g = 0.7; // вся модель: с крыльцом, лестницей, оградой
    // двор за домом и полосы по бокам (если места хватает)
    const back = [[x0, z0, x1, r[1] - g], [x0, z0, r[0] - g, z1], [x0, r[3] + g, x1, z1], [r[2] + g, z0, x1, z1]][q];
    if (back[2] - back[0] > 4 && back[3] - back[1] > 4) yard(world, back[0] + 0.3, back[1] + 0.3, back[2] - 0.3, back[3] - 0.3, R);
    const sides = q % 2 === 0 ? [[x0, Math.max(z0, r[1]), r[0] - g, Math.min(z1, r[3])], [r[2] + g, Math.max(z0, r[1]), x1, Math.min(z1, r[3])]]
      : [[Math.max(x0, r[0]), z0, Math.min(x1, r[2]), r[1] - g], [Math.max(x0, r[0]), r[3] + g, Math.min(x1, r[2]), z1]];
    for (const L of sides) if (L[2] - L[0] > 1.6 && L[3] - L[1] > 1.6) gardenStrip(world, L[0] + 0.2, L[1] + 0.2, L[2] - 0.2, L[3] - 0.2, R, { palms: (L[2] - L[0]) > 2.4 && (L[3] - L[1]) > 2.4 });
  };
}

// квартал 2×2
export function quadBlock(world, blk, R, ov = {}) {
  const { x0, z0, x1, z1 } = blk, g = 3.6;
  const xm = (x0 + x1) / 2 + R.range(-3, 3), zm = (z0 + z1) / 2 + R.range(-3, 3);
  paveRect(world, x0, z0, x1, z1, 0xf2cdb0);
  const gN = 1.9, gW = 1.5;
  const lots = {
    NW: [x0 + gW, z0 + gN, xm - g / 2, zm - g / 2], NE: [xm + g / 2, z0 + gN, x1, zm - g / 2],
    SW: [x0 + gW, zm + g / 2, xm - g / 2, z1], SE: [xm + g / 2, zm + g / 2, x1, z1],
  };
  blk.lots = lots;
  const def = {
    SE: () => ({ floors: R.pick([2, 3, 3]), shopS: true, shopE: true, round: R() < 0.55 ? 3.4 : 0, roof: 'flat', fin: R() < 0.35, sign: nextShop(R), signE: nextShop(R) }),
    SW: () => ({ floors: 2, shopS: true, shopE: false, roof: R() < 0.45 ? 'hip' : 'flat', sign: nextShop(R) }),
    NE: () => ({ floors: R.pick([1, 2, 2]), shopS: false, shopE: true, roof: R() < 0.4 ? 'hip' : 'flat', signE: nextShop(R) }),
    NW: () => ({ floors: R.pick([1, 2]), shopS: false, shopE: false, roof: R() < 0.6 ? 'hip' : 'flat' }),
  };
  for (const k of ['NW', 'NE', 'SW', 'SE']) {
    const L = lots[k], o = ov[k];
    if (o === null) continue;
    if (typeof o === 'function') { o(world, L[0], L[1], L[2], L[3], R, blk); continue; }
    const base = { ...def[k](), ...(o || {}) };
    const lw = L[2] - L[0], ld = L[3] - L[1];
    if (!o && k === 'SW' && lw > 19 && R() < 0.75) {
      // два дома вплотную
      const xs = L[0] + lw * R.range(0.42, 0.58);
      building(world, L[0], L[1] + R.range(0, 2.5), xs, L[3], { seed: R.int(1, 1e6), style: nextStyle(R), ...base, facE: false, floors: R.pick([2, 2, 3]) });
      building(world, xs + 0.02, L[1], L[2], L[3], { seed: R.int(1, 1e6), style: nextStyle(R), ...def.SW(), floors: R.pick([1, 2, 3]) });
    } else if (!o && k === 'NE' && ld > 19 && R() < 0.75) {
      const zs = L[1] + ld * R.range(0.42, 0.58);
      building(world, L[0] + R.range(0, 2.5), L[1], L[2], zs, { seed: R.int(1, 1e6), style: nextStyle(R), ...base, facS: false, floors: R.pick([1, 2]) });
      building(world, L[0], zs + 0.02, L[2], L[3], { seed: R.int(1, 1e6), style: nextStyle(R), ...def.NE(), floors: R.pick([2, 2, 3]) });
    } else if (!o && k === 'NW' && R() < 0.8) {
      // домик и сад с бассейном
      const hx = L[0] + lw * R.range(0.5, 0.62), hz = L[1] + ld * R.range(0.5, 0.62);
      const big = R() < 0.5;
      if (big) { building(world, L[0], L[1], hx, L[3], { seed: R.int(1, 1e6), style: nextStyle(R), ...base }); yard(world, hx + 0.6, L[1], L[2], L[3], R); }
      else { building(world, L[0], L[1], L[2], hz, { seed: R.int(1, 1e6), style: nextStyle(R), ...base }); yard(world, L[0], hz + 0.6, L[2], L[3], R); }
    } else building(world, L[0], L[1], L[2], L[3], { seed: R.int(1, 1e6), style: nextStyle(R), ...base });
  }
  // сады с севера и запада, проходы между домами
  gardenStrip(world, x0 + 0.2, z0 + 0.25, x1 - 0.2, z0 + gN - 0.35, R);
  gardenStrip(world, x0 + 0.2, z0 + gN + 0.4, x0 + gW - 0.3, z1 - 0.3, R, { palms: false });
  alleyStuff(world, xm - g / 2, z0 + gN, xm + g / 2, z1 - 4, R);
  alleyStuff(world, x0 + gW, zm - g / 2, x1 - 4, zm + g / 2, R);
  return lots;
}
// квартал «улица»: три дома вплотную с юга, два с севера
export function rowBlock(world, blk, R, ov = {}) {
  const { x0, z0, x1, z1 } = blk, g = 3.8;
  const w = x1 - x0, zm = (z0 + z1) / 2 + R.range(-2, 4);
  paveRect(world, x0, z0, x1, z1, 0xf2cdb0);
  const gN = 1.9, gW = 1.5;
  const a = x0 + gW + (w - gW) * R.range(0.3, 0.37), c = x0 + gW + (w - gW) * R.range(0.63, 0.7), xm = (x0 + x1) / 2 + R.range(-4, 4);
  const lots = {
    S1: [x0 + gW, zm + g / 2, a, z1], S2: [a + 0.02, zm + g / 2 + R.range(0, 2), c, z1], S3: [c + 0.02, zm + g / 2, x1, z1],
    N1: [x0 + gW, z0 + gN, xm - g / 2, zm - g / 2], N2: [xm + g / 2, z0 + gN, x1, zm - g / 2],
  };
  blk.lots = lots;
  const def = {
    S1: () => ({ floors: R.pick([2, 2, 3]), shopS: true, facE: false, roof: R() < 0.4 ? 'hip' : 'flat', sign: nextShop(R) }),
    S2: () => ({ floors: R.pick([2, 3]), shopS: true, facE: false, roof: 'flat', fin: R() < 0.5, sign: nextShop(R) }),
    S3: () => ({ floors: R.pick([2, 3, 3]), shopS: true, shopE: true, round: R() < 0.5 ? 3.2 : 0, roof: 'flat', sign: nextShop(R), signE: nextShop(R) }),
    N1: () => ({ floors: R.pick([1, 2]), shopS: false, shopE: false, roof: R() < 0.6 ? 'hip' : 'flat' }),
    N2: () => ({ floors: 2, shopS: false, shopE: true, roof: R() < 0.4 ? 'hip' : 'flat', signE: nextShop(R) }),
  };
  for (const k of ['N1', 'N2', 'S1', 'S2', 'S3']) {
    const L = lots[k], o = ov[k];
    if (o === null) continue;
    if (typeof o === 'function') { o(world, L[0], L[1], L[2], L[3], R, blk); continue; }
    const d = def[k]();
    // у соседних домов разная высота — видно торцы
    building(world, L[0], L[1], L[2], L[3], { seed: R.int(1, 1e6), style: nextStyle(R), ...d, ...(o || {}) });
  }
  gardenStrip(world, x0 + 0.2, z0 + 0.25, x1 - 0.2, z0 + gN - 0.35, R);
  gardenStrip(world, x0 + 0.2, z0 + gN + 0.4, x0 + gW - 0.3, z1 - 0.3, R, { palms: false });
  alleyStuff(world, x0 + gW, zm - g / 2, x1 - 4, zm + g / 2, R);
  alleyStuff(world, xm - g / 2, z0 + gN, xm + g / 2, zm - g / 2, R);
  return lots;
}

export function buildCity(world, plan = {}) {
  for (const blk of blocks) {
    const R = rng(1000 + blk.i * 37 + blk.j * 101);
    const p = plan[blk.id];
    if (typeof p === 'function') p(world, blk, R);
    else if (p && p.tpl === 'rows') rowBlock(world, blk, R, p.ov || {});
    else quadBlock(world, blk, R, (p && p.ov) || {});
  }
}
void addRect; void hedge; void palmPit;
export { nextStyle, nextShop, alleyStuff };
