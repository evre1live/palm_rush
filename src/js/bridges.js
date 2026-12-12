// Мосты Неон-Бэй: каменная дамба, мосты с арочными фермами и белый арочный мост через залив.
// Полотно и тротуары кладёт ground.js (мост — на уровне островов), здесь — тело моста, опоры, перила, фонари.
import { C } from './config.js';
import { BRIDGES, CURB, WATER_Y, addRect } from './map.js';
import { shade } from './geom.js';
import { PROTO, GL, halo, pool, bougainvillea } from './props.js';
import { lampAt } from './street.js';
import { flat } from './ground.js';

const stone = 0xf0a898, stoneD = 0xcf8a80, green = 0xb9cf9c, greenD = 0x7fa07c, white = 0xfff3e6, whiteD = 0xe6cfc4, teal = 0x3f8f86, gold = 0xf2c66a;

// опоры: через каждые step метров, не ближе margin к берегам
function pierXs(x0, x1, step) {
  const n = Math.max(1, Math.round((x1 - x0) / step)), out = [];
  for (let i = 1; i < n; i++) out.push(x0 + (x1 - x0) * i / n);
  return out;
}
// фонарь с двумя шарами на тумбе парапета (как на концепте «Мост через залив»)
function twinLamp(world, x, z, s, post = teal) {
  const ch = world.at(x, z), b = ch.main, y = CURB + 1.2;
  b.cyl(x, y, z, 0.11, 0.08, 3.1, 6, post, { cap: false });
  b.box(x, y + 3.0, z, 1.5, 0.09, 0.09, post, { f: 63 }); b.box(x, y + 3.05, z, 0.24, 0.3, 0.24, gold);
  for (const dx of [-0.72, 0.72]) {
    b.cyl(x + dx, y + 3.05, z, 0.05, 0.05, 0.25, 5, post, { cap: false });
    b.ball(x + dx, y + 3.55, z, 0.27, 0.3, 0.27, C.lamp, { ws: 8, hs: 5, g: GL(1) });
    halo(ch.halo, x + dx, y + 3.55, z, 2.2, 0xffd9a0);
  }
  pool(ch.halo, x, z - s * 2.6, 10, 0x8a6030);
}

export function buildBridges(world) {
  for (const B of BRIDGES) {
    const x0 = B.x0, x1 = B.x1, L = x1 - x0, zN = B.z - B.half, zS = B.z + B.half, mx = (x0 + x1) / 2;
    const arch = B.kind === 'arch', truss = B.kind === 'truss';
    const body = arch ? white : truss ? greenD : stone, piers = pierXs(x0, x1, arch ? 34 : truss ? 32 : 30);
    // тело моста кусками по 40 м (каждый — в свой участок города) и опоры
    for (let x = x0; x < x1 - 0.01; x += 40) {
      const xa = Math.min(x1, x + 40), b = world.at((x + xa) / 2, B.z).main;
      b.box2(x, -1.25, zN, xa, -0.03, zS, body, { f: 59 });
      const edge = arch ? shade(white, 1.02) : truss ? green : shade(stone, 1.05);
      b.box2(x, CURB - 0.5, zN - 0.02, xa, CURB - 0.01, zN + 0.3, edge, { f: 51 }); b.box2(x, CURB - 0.5, zS - 0.3, xa, CURB - 0.01, zS + 0.02, edge, { f: 51 });
    }
    for (const px of piers) {
      const b = world.at(px, B.z).main, pc = arch ? white : stone, pd = arch ? whiteD : stoneD;
      b.box2(px - 1.8, WATER_Y - 1, zN - 1.2, px + 1.8, -1.2, zS + 1.2, pc, {}); b.box2(px - 2.1, WATER_Y - 1, zN - 1.5, px + 2.1, WATER_Y + 0.5, zS + 1.5, pd, {});
    }
    const cols = [x0 + 0.8, ...piers, x1 - 0.8];
    if (arch) {
      // арки под полотном между опорами — видны с южной стороны и с воды
      for (let i = 0; i < cols.length - 1; i++) {
        const a = cols[i] + (i ? 1.8 : 0), c = cols[i + 1] - (i < cols.length - 2 ? 1.8 : 0), n = 10;
        for (const zz of [zN - 0.1, zS + 0.1]) {
          const b = world.at((a + c) / 2, zz).main, up = [];
          for (let k = 0; k <= n; k++) { const t = k / n; up.push([a + (c - a) * t, WATER_Y + 0.4 + (-1.5 - WATER_Y - 0.4) * (1 - Math.pow(2 * t - 1, 2)), zz]); }
          b.tube(up, 0.34, 5, whiteD);
          for (let k = 1; k < n; k++) if (k !== n / 2) b.box(up[k][0], up[k][1], zz, 0.3, -1.3 - up[k][1], 0.3, white);
        }
      }
      // парапеты с балясинами и тумбами, на тумбах — фонари в два шара
      for (const [zz, s] of [[zN + 0.25, -1], [zS - 0.25, 1]]) {
        for (let x = x0; x < x1 - 0.01; x += 40) {
          const xa = Math.min(x1, x + 40), b = world.at((x + xa) / 2, zz).main;
          b.box2(x, CURB, zz - 0.2, xa, CURB + 0.28, zz + 0.2, white, {}); b.box2(x, CURB + 0.86, zz - 0.24, xa, CURB + 1.02, zz + 0.24, white, { top: shade(white, 1.06) });
          for (let u = x + 0.35; u < xa; u += 0.7) b.box(u, CURB + 0.28, zz, 0.16, 0.58, 0.16, shade(white, 0.95), { f: 51 });
        }
        addRect(x0, zz - 0.3, x1, zz + 0.3, 'rail');
        const lampXs = []; for (let x = x0 + 4; x < x1 - 3; x += 17) lampXs.push(x);
        for (const px of lampXs) {
          const b = world.at(px, zz).main;
          b.box(px, CURB, zz, 1.0, 1.2, 0.8, white, { top: shade(white, 1.08) }); b.box(px, CURB + 1.2, zz, 1.16, 0.1, 0.94, gold);
          twinLamp(world, px, zz, s);
        }
      }
      // смотровые балконы над опорами с вазонами
      for (const px of piers) for (const [zz, s] of [[zN, -1], [zS, 1]]) {
        const b = world.at(px, zz).main;
        b.box(px, CURB - 0.5, zz + s * 0.9, 4.2, 0.5, 1.8, white, { top: 0xffe2cc });
        b.box(px, CURB, zz + s * 1.7, 4.2, 0.9, 0.3, white); for (const dx of [-2.0, 2.0]) b.box(px + dx, CURB, zz + s * 0.9, 0.3, 0.9, 1.8, white);
        b.stamp(PROTO.plants[5], px, CURB, zz + s * 1.0, px * 0.37, 1.0);
      }
    } else if (truss) {
      // перила, тумбы с цветами
      for (const [zz, s] of [[zN + 0.22, -1], [zS - 0.22, 1]]) {
        for (let i = 0; i < cols.length; i++) {
          const px = cols[i], b = world.at(px, zz).main;
          b.box(px, CURB, zz, 1.5, 1.5, 1.3, stone, { top: shade(stone, 1.08) }); b.box(px, CURB + 1.5, zz, 1.7, 0.16, 1.5, shade(stone, 1.1));
          b.box(px, CURB + 1.66, zz, 1.1, 0.4, 0.9, 0xd9694a, { top: 0x5a3a2c });
          bougainvillea(b, px, CURB + 2.0, zz, 1.2, 0.7, 1.0, 900 + i + (s > 0 ? 10 : 0), { dens: 1.6, hang: 2 });
          addRect(px - 0.75, zz - 0.65, px + 0.75, zz + 0.65, 'pier');
          if (i < cols.length - 1) {
            const qx = cols[i + 1], bb = world.at((px + qx) / 2, zz).main;
            for (const yy of [0.35, 0.72, 1.08]) bb.box((px + qx) / 2, CURB + yy, zz, qx - px - 1.5, 0.09, 0.09, greenD, { f: 63 });
            const n = Math.round((qx - px - 1.5) / 1.5);
            for (let k = 1; k < n; k++) bb.box(px + 0.75 + k * (qx - px - 1.5) / n, CURB, zz, 0.1, 1.12, 0.1, greenD);
            addRect(px, zz - 0.15, qx, zz + 0.15, 'rail');
            lampAt(world, (px + qx) / 2, zz - s * 0.9, 0, -s, { collide: false });
          }
        }
      }
      // арочные фермы между проезжей частью и тротуарами: по пролёту между опорами
      const top = 7.0, bot = 0.5;
      for (let i = 0; i < cols.length - 1; i++) {
        const tx0 = cols[i] + 1.4, tx1 = cols[i + 1] - 1.4, n = 8;
        const yT = t => CURB + bot + 0.5 + (top - bot - 0.5) * (1 - Math.pow(2 * t - 1, 2));
        for (const zz of [B.z - B.hw - 0.28, B.z + B.hw + 0.28]) {
          const b = world.at((tx0 + tx1) / 2, zz).main, up = [], dn = [];
          for (let k = 0; k <= n; k++) { const t = k / n, x = tx0 + (tx1 - tx0) * t; up.push([x, yT(t), zz]); dn.push([x, CURB + bot, zz]); }
          b.tube(up, 0.2, 4, green); b.tube(dn, 0.16, 4, green);
          for (let k = 0; k <= n; k++) { b.tube([dn[k], up[k]], 0.11, 4, green); if (k < n) { const a = k < n / 2 ? dn[k] : up[k], c = k < n / 2 ? up[k + 1] : dn[k + 1]; b.tube([a, c], 0.09, 4, greenD); } }
          b.box(tx0, CURB, zz, 0.9, 1.4, 0.7, stone); b.box(tx1, CURB, zz, 0.9, 1.4, 0.7, stone);
          addRect(tx0 - 0.4, zz - 0.25, tx1 + 0.4, zz + 0.25, 'truss');
        }
        const b = world.at((tx0 + tx1) / 2, B.z).main;
        for (let k = 2; k <= n - 2; k++) { const t = k / n, x = tx0 + (tx1 - tx0) * t, y = yT(t); if (y < CURB + 5.2) continue; b.tube([[x, y, B.z - B.hw - 0.28], [x, y, B.z + B.hw + 0.28]], 0.1, 4, green); }
      }
    } else {
      // каменная дамба: сплошные парапеты с тумбами, на тумбах — фонари
      for (const [zz, s] of [[zN + 0.25, -1], [zS - 0.25, 1]]) {
        for (let x = x0; x < x1 - 0.01; x += 40) {
          const xa = Math.min(x1, x + 40), b = world.at((x + xa) / 2, zz).main;
          b.box2(x, CURB, zz - 0.25, xa, CURB + 0.95, zz + 0.25, stone, { top: shade(stone, 1.1) });
          b.box2(x, CURB + 0.95, zz - 0.32, xa, CURB + 1.07, zz + 0.32, 0xffd9c8, {});
        }
        addRect(x0, zz - 0.3, x1, zz + 0.3, 'rail');
        cols.forEach((px, i) => {
          const b = world.at(px, zz).main;
          b.box(px, CURB, zz, 1.3, 1.5, 1.0, shade(stone, 0.96), { top: 0xffd9c8 }); b.box(px, CURB + 1.5, zz, 1.5, 0.14, 1.2, 0xffd9c8);
          if (i === 0 || i === cols.length - 1) { b.box(px, CURB + 1.64, zz, 1.0, 0.36, 0.8, 0xd9694a, { top: 0x5a3a2c }); bougainvillea(b, px, CURB + 2.0, zz, 1.1, 0.6, 0.9, 950 + i, { dens: 1.6, hang: 2 }); }
          else { b.cyl(px, CURB + 1.64, zz, 0.07, 0.06, 2.4, 6, C.lampPost, { cap: false }); b.ball(px, CURB + 4.2, zz, 0.3, 0.3, 0.3, C.lamp, { ws: 8, hs: 5, g: GL(1) }); halo(world.at(px, zz).halo, px, CURB + 4.2, zz, 2.4, 0xffd9a0); pool(world.at(px, zz).halo, px, zz - s * 2.5, 9, 0x8a6030); }
        });
        // между тумбами — ещё по фонарю, если пролёт длинный
        for (let i = 0; i < cols.length - 1; i++) if (cols[i + 1] - cols[i] > 24) lampAt(world, (cols[i] + cols[i + 1]) / 2, zz - s * 0.9, 0, -s, { collide: false });
      }
    }
    // шов посередине длинных мостов
    if (L > 150) { const b = world.at(mx, B.z).main; flat(b, [mx - 0.3, B.z - B.hw], [mx + 0.3, B.z - B.hw], [mx + 0.3, B.z + B.hw], [mx - 0.3, B.z + B.hw], 0.014, 0x6a5a66); }
  }
}
