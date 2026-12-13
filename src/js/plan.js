// План Неон-Бэй: какие дома и знаковые места стоят в каких кварталах, и «места» игры — двери, у которых что-то происходит
// (отель-убежище, магазины для налётов, оружейная, покраска, клиника, участок…).
// Камера смотрит с юго-востока: видны южные и восточные фасады, поэтому вход знакового места — на юг (q = 0) или на восток (q = 1).
import * as THREE from 'three';
import { C } from './config.js';
import { CURB, blockById, addRect, addCircle } from './map.js';
import { rng, shade } from './geom.js';
import { building, frameS, frameDiag, STYLES } from './buildings.js';
import { PROTO, pool, halo, glowQuad, bougainvillea, crate, umbrella, tableSet } from './props.js';
import { houseLot, paveRect, gardenStrip, quadBlock, nextStyle } from './city.js';
import { neonBB, marketStall, stringLights, bunting } from './deco.js';
import { MODELS } from './models.js';
import { palmPit } from './street.js';
import { parkLot, RICH } from './parking.js';

// места игры: { id, kind, name, x, z (точка у входа на тротуаре), nx, nz (наружу от фасада), … }
export const PLACES = [];
export const placeById = id => PLACES.find(p => p.id === id);
// места моделей улицы (этап 6, dress.js): фрукты у прилавков рынка и доски у сёрф-лавки — { x, z, ry }
export const FRUIT = [], SURF = [];
// продавцы рынка (этап 12): в северном ряду стоят у прилавка со стороны улочки — иначе их закрывает навес, в южном — за прилавком; x, z, a — место и куда смотрит,
// hx, hz — куда прячутся при стрельбе (за прилавок, под навес)
export const VENDORS = [];
function addPlace(o) { if (!o.id) o.id = o.kind + PLACES.filter(p => p.kind === o.kind).length; PLACES.push(o); return o; }

let ART = null;
// неоновые вывески и рисунки для знаковых мест
export function makePlanArt(atlas) {
  const flamingo = g => {
    g.beginPath(); g.ellipse(95, 122, 40, 27, -0.25, 0, Math.PI * 2);
    g.moveTo(62, 106); g.bezierCurveTo(28, 92, 32, 44, 62, 40); g.bezierCurveTo(80, 38, 86, 54, 74, 62); g.lineTo(58, 76);
    g.moveTo(98, 149); g.lineTo(98, 214); g.lineTo(82, 222); g.moveTo(108, 147); g.lineTo(122, 180); g.lineTo(104, 198);
  };
  const diamond = g => { g.beginPath(); g.moveTo(20, 60); g.lineTo(50, 22); g.lineTo(110, 22); g.lineTo(140, 60); g.lineTo(80, 138); g.closePath(); g.moveTo(20, 60); g.lineTo(140, 60); g.moveTo(50, 22); g.lineTo(64, 60); g.lineTo(80, 138); g.lineTo(96, 60); g.lineTo(110, 22); };
  const palm = g => { g.beginPath(); g.moveTo(78, 150); g.quadraticCurveTo(70, 100, 82, 62); for (const [ex, ey, cx, cy] of [[20, 70, 44, 34], [36, 104, 40, 62], [140, 70, 116, 34], [128, 104, 122, 62], [82, 16, 82, 30]]) { g.moveTo(82, 62); g.quadraticCurveTo(cx, cy, ex, ey); } };
  ART = {
    solana: atlas.neon('Solana', { px: 96, color: '#ff5fa2' }), hotel: atlas.neon('HOTEL', { px: 60, font: 'Oswald', weight: 700, color: '#ffd84a', ls: 8 }),
    flamingo: atlas.neonShape(170, 240, '#ff4f9a', flamingo, 10), club: atlas.neon('Flamingo', { px: 84, color: '#62f0e0' }),
    diamond: atlas.neonShape(160, 160, '#7fe8ff', diamond, 8), jewel: atlas.neon('Бриллиант', { px: 78, color: '#ffd84a' }),
    rush: atlas.neon('Palm Rush', { px: 88, color: '#ff5fa2' }), palm: atlas.neonShape(160, 160, '#62f0b4', palm, 8),
    casino: atlas.neon('Fortuna', { px: 84, color: '#ffd84a' }), guns: atlas.neon('КАЛИБР', { px: 70, font: 'Oswald', weight: 700, color: '#ff6a4a', ls: 6 }),
    surf: atlas.neon('Surf', { px: 80, color: '#62f0e0' }), cafe: atlas.neon('Бриз', { px: 76, color: '#ff9fc8' }), motel: atlas.neon('MOTEL', { px: 60, font: 'Oswald', weight: 700, color: '#ff5fa2', ls: 8 }),
    spray: atlas.neon('Хамелеон', { px: 70, color: '#b48cff' }), bank: atlas.neon('BAY TRUST', { px: 54, font: 'Oswald', weight: 700, color: '#7fe8ff', ls: 6 }),
  };
  return ART;
}
// неон над крышей модели: у переднего (южного или восточного) края, лицом к камере
function roofNeon(world, S, defs, h = 2.6, up = 0.4, shift = 0) {
  if (!ART) return;
  const r = S.rect, y = (S.meta ? S.meta.roofY : 8) + up + (S.y || 0);
  let x = S.q === 1 ? r[2] - 0.6 : (r[0] + r[2]) / 2 + shift, z = S.q === 1 ? (r[1] + r[3]) / 2 + shift : r[3] - 0.6;
  for (const [key, hh, dy] of defs) { const d = ART[key]; if (!d) continue; neonBB(world.at(x, z), d, x, y + (dy || 0), z, hh || h, key !== 'flamingo' && key !== 'diamond' && key !== 'palm'); }
}
// модель на участке; вход — в сторону q; place — место игры у её входа; extra(world, S) — что добавить (неон, столики)
function site(id, q, place, extra) {
  return houseLot(id, q, (S, info) => {
    const [dx, dz] = info.door, [nx, nz] = info.n;
    if (place) addPlace({ ...place, x: dx + nx * 2.6, z: dz + nz * 2.6, nx, nz, site: S, model: id });
    if (extra && S) extra(S, info);
  });
}
// дом из кода на участке (с вывеской); place — место игры у входа с южной (face 'S') или восточной ('E') стороны
function shop(opts, place, extra) {
  return (world, x0, z0, x1, z1, R) => {
    const info = building(world, x0, z0, x1, z1, { seed: R.int(1, 1e6), style: nextStyle(R), ...opts });
    const face = (place && place.face) || 'S', px = face === 'S' ? (x0 + x1) / 2 : x1 + 2.6, pz = face === 'S' ? z1 + 2.6 : (z0 + z1) / 2;
    if (place) addPlace({ ...place, x: px, z: pz, nx: face === 'S' ? 0 : 1, nz: face === 'S' ? 1 : 0 });
    if (extra) extra(world, { rect: [x0, z0, x1, z1], meta: { roofY: info.H - CURB }, q: face === 'S' ? 0 : 1, y: 0 }, info);
  };
}

// ---------- рынок: пешеходная улочка с прилавками через весь квартал («Погоня на рынке») ----------
function marketBlock(world, blk, R) {
  const { x0, z0, x1, z1 } = blk, zc = (z0 + z1) / 2 - 1.5, lane = 6.2;
  paveRect(world, x0, z0, x1, z1, 0xf2cdb0);
  paveRect(world, x0 - 4.6, zc - lane, x1 + 4.6, zc + lane, 0xffb48a, CURB + 0.02); // улочка тянется поперёк тротуаров до самых дорог
  // северный ряд: лавки лицом к улочке и рыночный зал между ними
  const M = MODELS['lm-market'], hw = M ? (M.wall[2] - M.wall[0]) / 2 + 1.2 : 6, cx = (x0 + x1) / 2;
  building(world, x0 + 1.5, z0 + 1.9, cx - hw - 2.2, zc - lane - 0.2, { seed: 5101, floors: 2, shopS: true, shopE: false, roof: 'hip', sign: 'ФРУКТЫ', wall: C.butter, trim: C.white, acc: C.teal, awn: [0xff8a6e, 0xfff0d6] });
  building(world, cx + hw + 2.2, z0 + 1.9, x1, zc - lane - 0.2, { seed: 5102, floors: 2, shopS: true, shopE: true, roof: 'flat', sign: 'СПЕЦИИ', signE: 'ТАКО', wall: C.coral, trim: C.trimCream, acc: C.mint, awn: [0x8fd9bb, 0xfff0d6], round: 3 });
  houseLot('lm-market', 0, (S, info) => addPlace({ id: 'market', kind: 'rob', tier: 1, name: 'Рынок «Гавана»', x: info.door[0], z: info.door[1] + 2.4, nx: 0, nz: 1, site: S, model: 'lm-market' }))(world, cx - hw, z0 + 1.9, cx + hw, zc - lane - 0.2, R);
  // южный ряд: три дома лицом к улице, между ними — проходы на рынок
  const gap = 3.4, w3 = (x1 - x0 - 1.5 - 2 * gap) / 3, zs = zc + lane + 0.2;
  const S3 = [['ПЕКАРНЯ', C.pink, 1, 'flat'], ['СИГАРЫ', C.cream, 1, 'flat'], ['КОФЕ', C.aqua, 1, 'flat']];
  S3.forEach(([sign, wall, floors, roof], k) => { const a = x0 + 1.5 + k * (w3 + gap); building(world, a, zs, a + w3, z1, { seed: 5110 + k, floors, gh: 3.9, shopS: true, shopE: k === 2, facE: k === 2, roof, sign, signE: k === 2 ? 'СОКИ' : undefined, wall, trim: C.white, acc: C.teal, round: k === 2 ? 3 : 0 }); });
  // прилавки вдоль улочки: с северной стороны лицом на юг, с южной — лицом на север
  const cols = [[0xff8fa8, 0xfff6ea], [0x8fd9bb, 0xfff6ea], [0xffc94a, 0xfff6ea], [0xff7f66, 0xfff0d6], [0x6fb8e0, 0xfff6ea]];
  for (let k = 0; k < 7; k++) {
    const sx = x0 + 5 + k * ((x1 - x0 - 10) / 6);
    if (Math.abs(sx - cx) > hw + 1.4 && k % 3 !== 1) for (const u of [-2.65, 2.65]) FRUIT.push({ x: sx + u, z: zc - lane + 1.7, ry: Math.PI / 2 }); // ящики с фруктами по бокам фруктового прилавка (этап 6)
    if (k < 6) for (const u of [-2.55, 2.55]) if ((k + (u > 0 ? 1 : 0)) % 2 === 0) FRUIT.push({ x: sx + 4.4 + u, z: zc + lane - 1.7, ry: -Math.PI / 2 });
    if (Math.abs(sx - cx) > hw + 1.4) { marketStall(world.at(sx, zc - lane + 1), frameS(sx, zc - lane + 0.6), 3.6, R, cols[k % 5][0], cols[k % 5][1], k % 3 === 1 ? 'fish' : 'fruit'); addRect(sx - 1.8, zc - lane + 0.5, sx + 1.8, zc - lane + 2.4, 'stall'); VENDORS.push({ x: sx - 0.9, z: zc - lane + 2.95, a: 0.15, hx: sx - 0.4, hz: zc - lane + 1.2, y: CURB + 0.02, top: R.pick([0xfff6ea, 0xff8fa8, 0x8fd9bb]), hat: null }); }
    if (k < 6) { const tx = sx + 4.4; marketStall(world.at(tx, zc + lane - 1), frameDiag(tx, zc + lane - 0.6, Math.PI), 3.4, R, cols[(k + 2) % 5][0], cols[(k + 2) % 5][1], 'fruit'); addRect(tx - 1.7, zc + lane - 2.4, tx + 1.7, zc + lane - 0.5, 'stall'); VENDORS.push({ x: tx - 0.2, z: zc + lane - 1.1, a: Math.PI + 0.2, hx: tx - 0.1, hz: zc + lane - 0.95, y: CURB + 0.02, top: null, hat: 'straw' }); } // южный ряд: камера смотрит с юга — продавца видно за прилавком
  }
  // гирлянды поперёк улочки, ящики, вазоны, покупатели
  for (let k = 0; k < 4; k++) { const gx = x0 + 9 + k * ((x1 - x0 - 18) / 3); stringLights(world.at(gx, zc), gx, zc - lane + 0.3, gx + 2.5, zc + lane - 0.3, CURB + 4.6, R); }
  for (let k = 0; k < 5; k++) { const gx = x0 + 4 + k * ((x1 - x0 - 8) / 4); bunting(world.at(gx, zc), gx - 1.2, zc - lane - 0.1, gx + 1.6, zc + lane + 0.1, CURB + 5.2, R, 0.9); } // флажки (этап 6)
  for (let k = 0; k < 8; k++) { const px = R.range(x0 + 3, x1 - 3), pz = zc + R.range(-1.6, 1.6); if (k < 4) { crate(world.at(px, pz).main, px, CURB + 0.02, pz + (k % 2 ? 2.4 : -2.4), 0.8, 0.6, 0.6, C.wood, R() * 3); } world.person(px, pz, R() * 6.28, { y: CURB + 0.02, bag: R() < 0.5 ? 'tote' : null }); }
  for (const [px, pz] of [[x0 - 2.3, zc - lane - 0.9], [x0 - 2.3, zc + lane + 0.9], [x1 + 2.3, zc - lane - 0.9], [x1 + 2.3, zc + lane + 0.9]]) { const b = world.at(px, pz).main; b.stamp(PROTO.plants[5], px, CURB, pz, px, 1.25); bougainvillea(b, px, CURB + 0.9, pz, 1.5, 1.0, 1.2, Math.abs(px * 7 + pz) | 0, { dens: 1.2 }); addCircle(px, pz, 0.55, 'pot'); }
  gardenStrip(world, x0 + 0.2, z0 + 0.25, x1 - 0.2, z0 + 1.55, R);
  blk.lane = { x0: x0 - 4.6, x1: x1 + 4.6, z: zc, hw: lane };
  addPlace({ id: 'lane', kind: 'spot', name: 'Рыночная улочка', x: cx, z: zc, nx: 0, nz: 1 });
}

// ---------- остров Фламинго: виллы с бассейнами; на южном квартале — гараж «Палм Раш» с террасой ----------
function garageLot(world, x0, z0, x1, z1, R) {
  const cx = (x0 + x1) / 2;
  houseLot('lm-garage', 0, (S, info) => {
    addPlace({ id: 'hq', kind: 'garage', name: 'Гараж «Палм Раш»', x: info.door[0], z: info.door[1] + 3.0, nx: 0, nz: 1, site: S, model: 'lm-garage' });
    if (S) roofNeon(world, S, [['rush', 2.4, 0]], 2.4, 0.5);
  })(world, x0, z0, x1, z1, R);
  // площадка перед воротами
  const b = world.at(cx, z1 - 3).main;
  for (const dx of [-7.5, 7.5]) { b.stamp(PROTO.palmSmall[0], cx + dx, CURB, z1 - 1.2, dx, 1.3); addCircle(cx + dx, z1 - 1.2, 0.3, 'palm'); }
  pool(world.at(cx, z1).halo, cx, z1 + 1.5, 12, 0x6a2a4a);
}
const villa = (id, q) => site(id, q);

// ---------- ювелирный салон: дом в стиле ар-деко с золотом и неоновым бриллиантом ----------
function jewelLot(world, x0, z0, x1, z1, R) {
  const bx0 = x0 + 2.5, bz0 = z0 + 4;
  const info = building(world, bx0, bz0, x1, z1, { seed: 7707, floors: 2, gh: 5.2, shopS: true, shopE: true, roof: 'flat', fin: true, round: 3.6, pent: false, sign: 'ЮВЕЛИРНЫЙ ДОМ', signE: 'БРИЛЛИАНТ', signStyle: 1, wall: 0x2f8f86, trim: 0xf2c66a, acc: 0xf2c66a, frame: 0xf2c66a, awn: [0xff8fa8, 0xfff6ea] });
  addPlace({ id: 'jewel', kind: 'rob', tier: 3, name: 'Ювелирный дом «Бриллиант»', x: x1 + 2.6, z: (bz0 + z1) / 2, nx: 1, nz: 0 });
  roofNeon(world, { rect: [bx0, bz0, x1, z1], meta: { roofY: info.H - CURB }, q: 1, y: 0 }, [['diamond', 3.0, 1.9], ['jewel', 2.0, 0]], 2, 0.3);
  const b = world.at(x1, z1).main;
  for (const [px, pz] of [[x1 + 1.0, z1 - 1.5], [x1 + 1.0, bz0 + 1.5]]) { b.stamp(PROTO.plants[4], px, CURB, pz, px, 1.2); addCircle(px, pz, 0.5, 'pot'); }
  gardenStrip(world, x0 + 0.2, z0 + 0.3, x1 - 0.3, bz0 - 0.6, R);
  pool(world.at(x1, z1).halo, x1 + 2, (bz0 + z1) / 2, 12, 0x30606a);
}

// кафе со столиками на тротуаре перед входом
function terrace(world, S, info, n = 3) {
  const [dx, dz] = info.door, [nx, nz] = info.n, R = rng(Math.abs(dx * 13 + dz * 7) | 0), b = world.at(dx, dz).main;
  for (let k = 0; k < n; k++) {
    const u = (k - (n - 1) / 2) * 3.4 + 4.4, px = dx + nx * 1.5 + (nx ? 0 : u), pz = dz + nz * 1.5 + (nz ? 0 : u);
    tableSet(b, px, CURB, pz, R.int(1, 9999), { chairs: R.int(2, 3) }); umbrella(b, px, CURB, pz, 1.3, 2.3, R.pick([0xff8fa8, 0x8fd9bb, 0xffc94a, 0xff7f66]), 0xfff6ea, R() * 3); addCircle(px, pz, 0.85, 'table');
  }
}

// ---------- план кварталов ----------
export function cityPlan(world) {
  const rob = (tier, name, id) => ({ kind: 'rob', tier, name, id });
  const tall = (floors, o = {}) => ({ floors, roof: 'flat', ...o });
  const neonOf = (...defs) => (S) => roofNeon(world, S, defs);
  const P = {};
  // ===== Материк: Даунтаун (ряды 0–1) =====
  P.W00 = { ov: {
    SE: shop({ floors: 3, gh: 4.8, sign: 'ПОЛИЦИЯ', signE: 'УЧАСТОК № 1', signStyle: 4, wall: 0x9cc9ef, trim: 0xfff6ea, acc: 0x2f5f9a, frame: 0xfff6ea, awn: null, roof: 'flat', round: 3 }, { id: 'police', kind: 'police', name: 'Полиция Неон-Бэй' }),
    SW: shop({ floors: 4, gh: 4.6, sign: 'КЛИНИКА', signStyle: 4, wall: 0xfff6ea, trim: 0xff7f8a, acc: 0xe8452f, frame: 0xff9fa8, awn: [0xe8452f, 0xfff6ea], roof: 'flat', shopE: false }, { id: 'hospital', kind: 'hospital', name: 'Клиника «Санта-Роза»' }),
    NE: site('tw-condo', 1), NW: tall(3) } };
  P.W10 = { ov: { SE: site('lm-hall', 0, { id: 'hall', kind: 'spot', name: 'Мэрия' }), NE: site('tw-mirror', 1), SW: site('tw-radio', 0, { id: 'radio', kind: 'spot', name: 'Радио «Волна FM»' }), NW: tall(4) } };
  P.W20 = { ov: { SE: site('tw-bank', 1, rob(3, 'Банк «Бэй Траст»', 'bank'), neonOf(['bank', 1.5, 0])), NE: site('tw-hotel', 1), SW: tall(5, { sign: 'ОФИСЫ', shopE: false }), NW: tall(4) } };
  P.W01 = { ov: {
    SE: shop({ floors: 2, gh: 4.6, sign: 'ОРУЖИЕ', signE: 'КАЛИБР', signStyle: 2, wall: 0x4a5a6a, trim: 0xffc94a, acc: 0xff6a4a, frame: 0xffc94a, awn: [0xff6a4a, 0x2a2a3a], roof: 'flat', round: 3 }, { id: 'guns', kind: 'gun', name: 'Оружейная «Калибр»' }, (w, S) => roofNeon(w, S, [['guns', 1.8, 0]])),
    SW: site('lm-dealer2', 0, { id: 'dealer', kind: 'spot', name: 'Автосалон «Модерн»' }), NE: tall(4), NW: tall(3) } };
  P.W11 = { ov: { SE: site('tw-store', 0, rob(2, 'Универмаг «Палас»', 'store')), SW: site('hs-blue', 0), NE: site('tw-colonial', 1), NW: tall(3) } };
  P.W21 = { ov: { SE: site('tw-condo', 1), SW: parkLot(), NE: tall(6, { round: 3.4, fin: true }), NW: tall(5) } };
  // ===== Материк: Старый рынок (ряды 2–3) =====
  P.W02 = { ov: { SE: site('lm-rio', 0, rob(1, 'Кинотеатр «Рио»', 'rio')), NE: site('hs-yellow', 1), SW: parkLot() } };
  P.W12 = marketBlock;
  P.W22 = { ov: { SE: site('lm-cafe', 1, rob(1, 'Кафе «Бриз»', 'cafe'), (S, info) => { roofNeon(world, S, [['cafe', 1.8, 0]]); terrace(world, S, info, 2); }), SW: site('lm-laundry', 0, rob(1, 'Прачечная «Фламинго»', 'laundry')), NE: site('hs-mint', 1) } };
  P.W03 = { tpl: 'rows' };
  P.W13 = { ov: { SE: site('lm-detail', 0, { id: 'spray1', kind: 'spray', name: 'Покраска «Хамелеон»' }, neonOf(['spray', 1.8, 0])), NE: site('hs-coral', 1), SW: parkLot() } };
  P.W23 = { ov: { SW: site('lm-gas', 0, rob(1, 'Заправка «Бэйшор»', 'gas1')), SE: site('hs-pink', 1) } };
  // ===== Материк: Доки (ряды 4–5) =====
  P.W04 = { tpl: 'rows' };
  P.W14 = { ov: { NE: site('hs-white', 1), SW: parkLot({ fill: 0.4 }) } };
  P.W24 = { ov: { SE: site('hs-diner', 1, rob(1, 'Закусочная «Якорь»', 'diner1')), SW: parkLot({ fill: 0.4 }) } };
  P.W05 = { ov: { SE: site('lm-service', 0, { id: 'repair', kind: 'repair', name: 'Автосервис «Турбо»' }), SW: { floors: 1, sign: 'СКЛАД № 4', shopE: false, roof: 'flat' } } };
  P.W15 = { tpl: 'rows', ov: { S3: site('lm-dealer', 0, { id: 'dealer2', kind: 'spot', name: 'Автосалон «Порт»' }) } };
  P.W25 = { ov: { SE: site('hs-motel', 1, null, neonOf(['motel', 1.6, 0])) } };
  // ===== Остров Фламинго =====
  P.S00 = { ov: { NW: villa('hs-coral', 0), NE: villa('lm-villa', 1), SW: villa('hs-white', 0), SE: villa('hs-mint', 1) } };
  P.S01 = { ov: { NW: null, NE: villa('hs-coral', 1), SW: villa('lm-villa', 0), SE: garageLot } };
  // ===== Бич-Айленд: Норт-Бич (ряды 0–1) =====
  P.E00 = { ov: { SE: site('lm-casino', 1, rob(3, 'Казино «Фортуна»', 'casino'), neonOf(['casino', 2.2, 0])), SW: site('lm-marina', 0, { id: 'yacht', kind: 'spot', name: 'Яхт-клуб' }), NE: site('tw-condo', 1) } };
  P.E10 = { ov: { SE: site('hs-motel', 1, null, neonOf(['motel', 1.6, 0])), NE: site('tw-hotel', 1, null, neonOf(['hotel', 1.5, 0])), SW: parkLot({ kinds: RICH, fill: 0.45 }) } };
  P.E01 = { ov: {
    SW: site('lm-club', 0, { id: 'club', kind: 'spot', name: 'Клуб «Фламинго»' }, (S) => { roofNeon(world, S, [['flamingo', 5.0, 2.5]], 2, 0.3); roofNeon(world, S, [['club', 1.7, 0]], 2, 0.3, 5.4); }),
    SE: site('hs-pink', 0), NE: tall(3, { signE: 'СЁРФ' }) } };
  P.E11 = { ov: {
    SE: site('lm-hotel', 1, { id: 'home', kind: 'home', name: 'Отель «Солана»' }, (S) => roofNeon(world, S, [['solana', 2.7, 1.3], ['hotel', 1.2, 0]], 2, 1.05, 7.4)),
    NE: site('hs-white', 1), SW: parkLot({ hero: true, fill: 0.45 }) } };
  // ===== Бич-Айленд: Оушен-драйв (ряды 2–3) =====
  P.E02 = { ov: { SE: tall(3, { sign: 'ОТЕЛЬ «КОРАЛЛ»', round: 3.4, fin: true }), NE: site('hs-mint', 1), SW: parkLot() } };
  P.E12 = { ov: { NE: site('hs-pink', 1, null, (S, info) => { roofNeon(world, S, [['surf', 2.0, 0]]); const [dx, dz] = info.door, [nx, nz] = info.n; for (const u of [-2.4, 2.4]) SURF.push({ x: dx + nx * 1.3 - nz * u, z: dz + nz * 1.3 + nx * u, ry: Math.atan2(nx, nz) + Math.PI / 2 }); }), SE: jewelLot } }; // доски у сёрф-лавки (этап 6)
  P.E03 = { ov: { SE: site('lm-dealer', 1, { id: 'dealer3', kind: 'spot', name: 'Автосалон «Оушен»' }) } };
  P.E13 = { ov: { SE: site('hs-diner', 1, rob(1, 'Закусочная «Дюна»', 'diner2')), NE: site('hs-motel', 1), SW: parkLot() } };
  // ===== Бич-Айленд: Саут-Пойнт (ряды 4–5) =====
  P.E04 = { ov: { SW: site('lm-gas', 0, rob(1, 'Заправка «Пляж»', 'gas2')), SE: site('lm-detail', 1, { id: 'spray2', kind: 'spray', name: 'Покраска «Радуга»' }) } };
  P.E14 = { ov: { SE: site('tw-condo', 1), NE: site('hs-yellow', 1), SW: parkLot({ fill: 0.4 }) } };
  P.E05 = { tpl: 'rows' };
  P.E15 = { ov: { SE: site('lm-light', 1, { id: 'light', kind: 'spot', name: 'Маяк' }), NE: site('hs-coral', 1) } };
  return P;
}
void THREE; void shade; void STYLES; void quadBlock; void halo; void glowQuad; void palmPit; void blockById;
