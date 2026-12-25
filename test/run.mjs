// Проверки игры: запускает игру в Chrome без видеокарты и ведёт её шагами (sim) — без отрисовки, чтобы было быстро.
// node test/run.mjs [часть имени проверки…]   — без параметров идут все
import { launch, open, URL0, root } from './lib.mjs';
import { readFileSync } from 'node:fs';
const only = process.argv.slice(2), BOT = readFileSync(root + '/test/heist.js', 'utf8'); // бот больших налётов (этап 30)
const b = await launch();
const page = await open(b, { w: 1280, h: 720 });
await page.waitForFunction(() => window.__dbg && window.__dbg.G.state !== 'load', null, { timeout: 240000 });
let bad = 0, n = 0;
const run = async (name, js) => {
  if (only.length && !only.some(o => name.includes(o))) return;
  n++;
  try {
    const r = await page.evaluate(`(async () => { const d = window.__dbg, g = d.game, h = g.hero, S = d.S, M = d.MAP; d.G.hold = true;
      const ok = []; const eq = (c, t) => { ok.push([!!c, t]); };
      const tp = (x, z, a = 0) => { if (h.car) g.leaveCar(true); if (h.boat) g.leaveBoat(true); h.stopSwim(); h.place(x, z, a); g.cam.x = x; g.cam.z = z; };
      const place = id => d.PLACES.find(p => p.id === id);
      const fresh = () => { d.start(true); if (d.G.state === 'help') d.H.helpok(); g.police.off = false; g.god = false; g.auto = null; g.noTips = true; g.life.off = true; g.life.clear(); d.sim(0.2); }; // распорядок и уличные случаи (этап 29) в проверках включаются отдельно
      // подсказки обучения (этап 11) в проверках не мешают
      const drive = (thr, steer = 0) => { g.auto = () => ({ thr, steer, hand: false, abs: null, mx: 0, mz: 0, mag: 0, fire: false, run: false }); };
      // прохожий на открытом месте: рядом с ним (в dx метрах к востоку) свободно, других людей поблизости нет
      const lone = (dx, skip = []) => g.peds.walkers.find(q => { if (q.cop || q.st !== 'walk' || q.path.beach || q.path.busy || q.path.north || skip.includes(q) || Math.hypot(q.p.x - h.x, q.p.z - h.z) < 30) return false; const x = q.p.x + dx, z = q.p.z, t = { x, z }; M.pushOut(t, 0.5);
        return Math.hypot(t.x - x, t.z - z) < 0.01 && M.surface(x, z) !== 'water' && M.rayHit(x, z, q.p.x, q.p.z, true) >= 1 && !g.peds.walkers.some(o => o !== q && Math.hypot(o.p.x - q.p.x, o.p.z - q.p.z) < 7) && !g.traffic.cars.some(c => Math.hypot(c.x - x, c.z - z) < 12) && !g.vehicles.list.some(c => Math.hypot(c.x - x, c.z - z) < 8); });
      const walk = (mx, mz, run = false, fire = false) => { g.auto = () => ({ thr: 0, steer: 0, hand: false, abs: null, mx, mz, mag: (mx || mz) ? 1 : 0, fire, run }); };
      try { ${js}
      } catch (e) { ok.push([false, 'ошибка: ' + e.message + ' (' + String(e.stack || '').split('\\n').slice(1, 3).join(' ').trim() + ')']); } // проверки до ошибки остаются в отчёте
      g.auto = null; return ok; })()`);
    for (const [c, t] of r) { if (!c) bad++; console.log((c ? '  ok  ' : '  НЕТ ') + name + ': ' + t); }
  } catch (e) { bad++; console.log('  ОШИБКА ' + name + ': ' + e.message.split('\n').slice(0, 3).join(' | ')); }
};

await run('мир', `
  eq(d.PLACES.length >= 30, 'мест игры ' + d.PLACES.length);
  const badP = d.PLACES.filter(p => M.surface(p.x, p.z) === 'water').map(p => p.id);
  eq(!badP.length, 'ни одно место не в воде ' + badP.join(','));
  const svc = d.PLACES.filter(p => p.kind === 'spray' || p.kind === 'repair').map(p => p.id + ':' + M.surface(p.x, p.z));
  eq(svc.every(s => s.endsWith(':road')), 'круги покраски и сервиса — на дороге: ' + svc.join(' '));
  const st = g.vehicles.spots; eq(st.length > 40, 'мест стоянок ' + st.length + ', из них на площадках ' + st.filter(s => s.lot).length);
  eq(st.filter(s => s.tag === 'dealer').length === 6, 'у автосалонов машин: ' + st.filter(s => s.tag === 'dealer').length);
  eq(st.some(s => s.tag === 'hero') && st.some(s => s.tag === 'hq'), 'есть место машины героя у отеля и место у гаража');
  eq(g.flams.length === 60, 'фламинго ' + g.flams.length);
  eq(g.peds.walkers.length > 150 && d.people.free.length > 60, 'прохожих ' + g.peds.walkers.length + ', свободных мест людей ' + d.people.free.length);
  eq(g.traffic.cars.length === 40 && g.traffic.cars.filter(c => c.cop).length === 3, 'машин потока 40 (этап 26; было 34), патрульных 3');
  { const T = g.traffic, id = d.CARS.police.model; eq(T.copProto.model === id && T.cars.filter(c => c.cop).every(c => c.sigU && c.paint === null && c.mesh.geometry && (c.mesh.geometry === T.copProto.geo || c.mesh.geometry === T.copProto.geoLo)), 'патруль в потоке — на той же чёрно-белой машине, что и угнанная: ' + T.copProto.model); } // 0.33.2: были белые седаны
`);

await run('пешком', `
  fresh(); const p = place('home'); eq(h.mode === 'foot' && Math.hypot(h.x - p.x, h.z - p.z) < 4, 'новая игра: герой у отеля');
  eq(S.money === 60 && S.mission === 0 && h.weapon === 'fist', 'денег $60, заданий 0, в руках кулаки');
  tp(M.BEACH.x0 + 12, 40); const x0 = h.x, z0 = h.z; walk(0, 1, true); d.sim(2); const d1 = Math.hypot(h.x - x0, h.z - z0);
  eq(d1 > 9 && d1 < 11.5, 'бегом за 2 с — ' + d1.toFixed(1) + ' м'); walk(0, -1, false); d.sim(2); eq(Math.abs(Math.hypot(h.x - x0, h.z - z0) - d1 + 4.6) < 0.9, 'обратно шагом — 2,5 м/с (сперва гасит бег)');
  tp(M.BEACH.x0 + 14, 0); walk(1, 0, true); d.sim(4); eq(!h.swim && h.x > M.BEACH.x0 + 24 && h.x < M.BEACH.x1, 'с пляжа в море — сначала бредёт по мелководью: x=' + (h.x - M.BEACH.x0).toFixed(1) + ' м от края песка, ' + M.surface(h.x, h.z));
  d.sim(5); eq(h.swim && h.x > M.BEACH.x1, 'где мелководье кончается — прыгает и плывёт: ' + (h.x - M.BEACH.x1).toFixed(1) + ' м за песком'); walk(-1, 0, true); d.sim(7); eq(!h.swim && M.wadable(h.x, h.z), 'назад к берегу — встал на ноги на мелком');
  const r = M.colliders.rects.find(q => q.tag === 'b' && q.x1 - q.x0 > 10 && q.z1 - q.z0 > 10 && M.surface(q.x0 - 3, (q.z0 + q.z1) / 2) !== 'water' && M.rayHit(q.x0 - 3, (q.z0 + q.z1) / 2, q.x0 - 0.5, (q.z0 + q.z1) / 2, false) >= 1);
  tp(r.x0 - 3, (r.z0 + r.z1) / 2); walk(1, 0, true); d.sim(3); eq(h.x < r.x0, 'сквозь дом не пройти: x=' + h.x.toFixed(1) + ' при стене ' + r.x0.toFixed(1));
  // дорогу у отеля перейти можно, машины перед героем встают
  const p2 = place('home'); tp(p2.x + 6, p2.z); d.sim(12); eq(h.health === 100, 'стоит на дороге 12 с — машины не сбивают (здоровье ' + h.health + ')');
`);

await run('машины', `
  fresh(); const V = g.vehicles; d.sim(0.5);
  const sp = V.spots.filter(s => s.car && s.lot); eq(sp.length > 0, 'рядом с отелем на стоянках стоят машины: ' + sp.length + ' (всего настоящих ' + V.list.length + ')');
  const c = sp[0].car; tp(c.x + Math.cos(c.a) * 1.6, c.z - Math.sin(c.a) * 1.6);
  d.sim(0.1); g.hud(0.1); eq(!!g.carCand && !g.carCand.t, 'у стоящей машины есть подсказка «угнать»: ' + d.ui.el('hint').textContent);
  g.enter(); eq(h.mode === 'car' && h.car === c && !h.p.vis, 'сел в машину со стоянки (' + c.kind + ')');
  const x0 = c.x, z0 = c.z; drive(1); let vTop = 0; for (let i = 0; i < 25; i++) { d.sim(0.1); vTop = Math.max(vTop, c.speed); } eq(vTop > 4, 'едет: до ' + vTop.toFixed(1) + ' м/с, проехал ' + Math.hypot(c.x - x0, c.z - z0).toFixed(1) + ' м');
  drive(-1); d.sim(2.5); drive(0); d.sim(1.2); g.enter(); eq(h.mode === 'foot' && h.p.vis && !h.car, 'вышел из машины; стоит в ' + g.distCar(c, h.x, h.z).toFixed(2) + ' м от кузова');
  // угон машины потока
  const T = g.traffic, n0 = T.cars.length, w0 = g.peds.walkers.length, t = T.cars.find(q => !q.cop && q.st === 'edge');
  tp(t.x + Math.cos(t.a) * 1.7, t.z - Math.sin(t.a) * 1.7); t.v = 0; g.hud(0.1);
  eq(!!g.carCand && g.carCand.t, 'у машины потока — «выкинуть водителя»: ' + d.ui.el('hint').textContent);
  const cars0 = S.stats.cars; g.enter();
  eq(h.mode === 'car' && T.cars.length === n0 - 1 && S.stats.cars === cars0 + 1, 'угнал машину потока: в потоке ' + T.cars.length + ', за рулём ' + h.car.kind);
  eq(g.peds.walkers.length === w0 + 1, 'водитель оказался на улице');
  d.sim(8); eq(T.cars.length >= n0 - 1, 'поток пополняется: ' + T.cars.length);
  // автобус и скорая: редкие машины потока; скорая ещё и стоит у клиники
  g.leaveCar(true); g.god = true; g.police.clear(true);
  eq(T.protos.some(q => q.kind === 'bus') && T.protos.some(q => q.kind === 'amb'), 'в потоке бывают автобус и скорая (видов машин потока ' + new Set(T.protos.map(q => q.kind)).size + ')');
  const hp = place('hospital'), sa = V.spots.find(q => q.tag === 'amb'); tp(hp.x + 60, hp.z + 6); d.sim(1.5);
  const am = V.list.find(q => q.kind === 'amb'); eq(!!sa && !!am && Math.hypot(am.x - hp.x, am.z - hp.z) < 12, 'у клиники стоит скорая: ' + (am ? Math.hypot(am.x - hp.x, am.z - hp.z).toFixed(1) + ' м от входа' : 'нет'));
  if (am) { tp(am.x + Math.cos(am.a) * (am.wid / 2 + 1), am.z - Math.sin(am.a) * (am.wid / 2 + 1)); g.hud(0.1); g.enter(); drive(1); d.sim(2.5); eq(h.mode === 'car' && h.car === am && am.speed > 5, 'скорую можно угнать: ' + am.speed.toFixed(1) + ' м/с'); drive(0); g.leaveCar(true); }
  { const q = M.PORT, bus = V.spawn('bus', null, q.x1 - 8.2 - 110, q.z1 - 11.5, Math.PI / 2, {}); tp(bus.x, bus.z + bus.wid / 2 + 1); g.hud(0.1); g.enter(); drive(1); d.sim(4);
    eq(h.mode === 'car' && h.car === bus && bus.len > 8 && bus.speed > 5, 'автобус ведётся: длина ' + bus.len.toFixed(1) + ' м, ' + bus.speed.toFixed(1) + ' м/с'); drive(0); g.leaveCar(true); V.remove(bus); }
`);

await run('бой', `
  fresh(); g.police.off = true; const P = g.peds;
  const w = lone(0.9);
  tp(w.p.x + 0.9, w.p.z, -Math.PI / 2); w.brave = false; const hp0 = w.hp; walk(-1, 0, false, true); d.sim(0.35); g.auto = null; /* удар доходит через 0,15 с после замаха (0.24.0) */
  eq(w.hp < hp0, 'удар кулаком: здоровье прохожего ' + hp0 + ' → ' + w.hp + ', состояние ' + w.st);
  d.sim(0.5); eq(w.st === 'flee', 'побитый убегает (' + w.st + ')');
  // пистолет
  S.guns.pistol = 1; S.ammo.pistol = 20; g.cycle(1, 'pistol'); eq(h.weapon === 'pistol' && h.armed, 'пистолет в руках');
  const w2 = lone(6, [w]);
  tp(w2.p.x + 6, w2.p.z, -Math.PI / 2); const k0 = S.stats.kills, a0 = S.ammo.pistol; h.a = Math.atan2(w2.p.x - h.x, w2.p.z - h.z);
  walk(0, 0, false, true); d.sim(1.6); g.auto = null;
  eq(S.ammo.pistol < a0, 'патроны тратятся: ' + a0 + ' → ' + S.ammo.pistol);
  eq(w2.st === 'down' && S.stats.kills >= k0 + 1, 'прохожий застрелен (автоприцел): ' + w2.st + ', счёт ' + k0 + ' → ' + S.stats.kills);
  const cash = g.pickups.list.find(i => i.kind === 'cash' && Math.hypot(i.x - w2.p.x, i.z - w2.p.z) < 1); eq(!!cash, 'из него выпали деньги: $' + (cash ? cash.val : 0));
  const m0 = S.money; tp(cash.x, cash.z); d.sim(0.6); eq(S.money === m0 + cash.val, 'деньги подобраны: $' + m0 + ' → $' + S.money);
  // грабёж прохожего
  const w3 = lone(1.8, [w, w2]);
  tp(w3.p.x + 1.8, w3.p.z, -Math.PI / 2); g.hud(0.1); eq(g.mugCand === w3, 'прохожий перед стволом: ' + d.ui.el('hint').textContent);
  g.use(); d.sim(1.8); eq(w3.mugged, 'отдал кошелёк (состояние ' + w3.st + ')');
  const c3 = g.pickups.list.find(i => i.kind === 'cash' && Math.hypot(i.x - w3.p.x, i.z - w3.p.z) < 3); eq(!!c3, 'кошелёк лежит на земле: $' + (c3 ? c3.val : 0));
`);

await run('розыск', `
  fresh(); const P = g.police; g.god = true; d.sim(0.3);
  P.atLeast(2); eq(P.stars === 2, 'две звезды');
  let tHot = -1, tSeen = -1, tOut = -1, nb = S.stats.busted; for (let t = 0; t < 45 && S.stats.busted === nb; t += 0.5) { d.sim(0.5); if (tHot < 0 && g.traffic.cars.some(c => c.cop && c.hot)) tHot = t; if (tSeen < 0 && P.seen) tSeen = t; if (tOut < 0 && P.cops.length) tOut = t; }
  eq(tHot >= 0 && tHot < 2, 'патрульные машины выехали сразу (' + tHot + ' с)');
  eq(tSeen >= 0 && tSeen < 30, 'полиция нашла героя через ' + tSeen + ' с');
  eq(tOut >= 0, 'полицейские вышли из машины через ' + tOut + ' с');
  eq(S.stats.busted === nb + 1, 'стоял на месте — арестован'); d.sim(5.5); g.god = true;
  // уход от погони: далеко и не на глазах
  P.atLeast(1); P.met = true; tp(M.MAIN.x0 + 40, M.MAIN.z1 + 40); for (const a of [...P.cops]) P.dismiss(a); d.sim(14);
  eq(P.stars === 0, 'скрылся — розыск снят (звёзд ' + P.stars + ', не видели ' + P.unseen.toFixed(1) + ' с)');
  // арест
  g.god = false; fresh(); P.atLeast(1); const ag = P.addCop(h.x + 1.2, h.z, 0, {}); const b0 = S.stats.busted; d.sim(2.5);
  eq(S.stats.busted === b0 + 1 && h.down, 'полицейский рядом — арест');
  d.sim(5); const pp = place('police'); eq(!h.down && Math.hypot(h.x - pp.x, h.z - pp.z) < 6 && P.stars === 0, 'после ареста — у участка, розыска нет');
  // гибель
  fresh(); S.money = 1000; h.health = 5; g.hurtHero(50, 0, 0); d.sim(0.1); eq(h.down && S.stats.wasted === 1, 'здоровье кончилось — «Потрачено»');
  d.sim(5); const hp = place('hospital'); eq(!h.down && h.health === 100 && Math.hypot(h.x - hp.x, h.z - hp.z) < 6, 'очнулся у клиники'); eq(S.money === 900, 'счёт клиники: $1000 → $' + S.money);
`);

await run('стрельба полиции', `
  fresh(); const P = g.police; P.atLeast(3); tp(M.BEACH.x0 + 12, 60); const ag = P.addCop(h.x, h.z + 9, Math.PI, {}); const hp0 = h.health; let hpMin = hp0, hpT = 0; for (let i = 0; i < 24; i++) { d.sim(0.5); if (h.health < hpMin) { hpMin = h.health; hpT = hpT || i / 2 + 0.5; } }
  eq(hpMin < hp0, 'на трёх звёздах полицейский стреляет: здоровье ' + hp0 + ' → ' + Math.round(hpMin) + ', первое попадание через ' + hpT + ' с');
`);

await run('места', `
  fresh(); g.police.off = true; const PL = g.places;
  // налёт
  const gas = place('gas2'); tp(gas.x, gas.z); g.hud(0.1); eq(d.ui.el('hint').textContent.includes('нужен ствол'), 'без оружия налёт не начать: ' + d.ui.el('hint').textContent);
  S.guns.pistol = 1; S.ammo.pistol = 30; g.cycle(1, 'pistol'); g.hud(0.1); g.use(); eq(!!PL.rob, 'налёт начался: ' + gas.name);
  const m0 = S.money; d.sim(8); eq(!PL.rob && S.money > m0 + 150 && S.stats.robs === 1, 'касса взята: $' + m0 + ' → $' + S.money);
  g.hud(0.1); eq(d.ui.el('hint').textContent.includes('пуста'), 'касса остывает: ' + d.ui.el('hint').textContent);
  // оружейная
  const gun = place('guns'); tp(gun.x, gun.z); g.hud(0.1); S.money = 2000; g.use(); d.sim(0.6); eq(g.shops.cur && g.shops.cur.kind === 'guns', 'вошёл в оружейную «Калибр»'); { const c = g.shops.cur.spots.find(q => q.id === 'counter'); tp(c.x, c.z); g.hud(0.1); g.use(); } eq(d.G.state === 'shop', 'у прилавка — окно оружейной');
  g.buy('smg'); eq(S.guns.smg === 1 && S.ammo.smg === 90 && S.money === 1100, 'куплен узи: $2000 → $' + S.money); g.buy('armor'); eq(h.armor === 100 && S.money === 800, 'куплен бронежилет'); d.H.shopclose(); eq(d.G.state === 'play', 'из магазина — в игру'); g.shops.leave(true); eq(!g.shops.cur && Math.hypot(h.x - gun.x, h.z - gun.z) < 9, 'вышел на улицу у той же двери');
`);

await run('сервис', `
  fresh(); const V = g.vehicles, P = g.police;
  const spr = place('spray2'); const car = V.spawn('sedan', 0x6f9fd0, spr.x, spr.z, 0, {}); tp(spr.x + 3, spr.z); h.x = car.x + 1.5; h.z = car.z; g.enter(); eq(h.mode === 'car', 'в машине у покраски');
  S.money = 500; P.atLeast(2); P.seen = false; g.hud(0.1); const pr = d.ui.el('hint').textContent; g.use();
  eq(P.stars === 0 && S.money === 380 && car.paint !== 0x6f9fd0, 'покраска: розыск снят, −$120, цвет сменился (' + pr + ')');
  const rep = place('repair'); car.place(rep.x, rep.z, 0); car.hurt(60); h.x = car.x; h.z = car.z; g.hud(0.1); g.use(); eq(car.hp === car.maxHp && S.money === 300, 'ремонт: машина цела, −$80');
  // экспорт
  const ex = place('export'); car.place(ex.x, ex.z, 0); h.x = car.x; h.z = car.z; g.hud(0.1); const price = g.places.exportPrice(car); g.use();
  eq(h.mode === 'foot' && car.gone && S.money === 300 + price + 400 && S.stats.exported === 1 && S.list.sedan === 1, 'экспорт: машина сдана за $' + price + ' и +$400 — седан был в списке «Карго» (этап 10.2)');
  // гараж
  const hq = place('hq'); tp(hq.x, hq.z); g.hud(0.1); g.use(); eq(!S.hq, 'гараж без денег не купить: ' + d.ui.el('hint').textContent);
  S.money = 20000; g.use(); eq(S.hq && S.money === 5000, 'гараж куплен за $15 000'); g.use(); d.sim(1.2); eq(h.health === 100, 'в гараже можно отдохнуть');
`);

await run('взрыв и вода', `
  fresh(); const V = g.vehicles; g.police.off = true; const p = place('home');
  const car = V.spawn('sedan', null, p.x + 8, p.z + 14, 0, {}); tp(car.x + 9, car.z); const hp0 = h.health;
  car.hurt(1000); eq(car.burn > 0 && !car.dead, 'разбитая машина загорелась'); d.sim(4); eq(car.dead, 'и взорвалась');
  eq(h.health === hp0, 'в 9 м от взрыва герой цел'); tp(car.x + 3, car.z);
  const c2 = V.spawn('hatch', null, car.x + 3, car.z + 3.2, 0, {}); c2.hurt(1000); d.sim(4); eq(h.health < hp0, 'в 3 м от взрыва — ранен: ' + Math.round(h.health));
  // взрыв с героем внутри
  fresh(); const c3 = V.spawn('sedan', null, p.x + 8, p.z + 14, 0, {}); tp(c3.x + 1.6, c3.z); g.enter(); c3.hurt(1000); d.sim(4.2); eq(h.down && S.stats.wasted === 1, 'взрыв машины с героем внутри — «Потрачено»'); d.sim(5);
  // вода: машина тонет, герой — на берегу
  fresh(); const c4 = V.spawn('sedan', null, M.BEACH.x0 + 10, 40, Math.PI / 2, {}); tp(c4.x, c4.z + 1.7); g.enter(); drive(1); d.sim(7);
  eq(h.mode === 'foot' && c4.gone && M.surface(h.x, h.z) !== 'water', 'машина утонула у пляжа, герой на берегу: x=' + h.x.toFixed(1) + ' (' + M.surface(h.x, h.z) + ')');
`);

await run('трамплин', `
  fresh(); const V = g.vehicles, R = d.W ? null : null, sp = d.MAP.PORT, ramp = { x: sp.x1 - 8.2 }; void R;
  const rz = sp.z1 - 11.5, car = V.spawn('coupe', 0xff4f9a, sp.x1 - 90, rz, Math.PI / 2, {}); tp(car.x, car.z + 1.7); g.enter();
  const m0 = S.money; drive(1); let top = 0, flew = false, slowAir = 0, airT = 0, slowL = 9; for (let t = 0; t < 9; t += 0.1) { d.sim(0.1); if (flew && h.car && !h.car.fly) slowL = Math.min(slowL, g.slowT); top = Math.max(top, h.car ? h.car.air || 0 : 0); if (h.car && h.car.fly) { flew = true; airT += 0.1; slowAir = Math.max(slowAir, g.slowT); } if (!h.car) break; }
  const L = M.landAt(car.x, car.z);
  eq(flew && top > 1, 'купе взлетело с трамплина в порту: высота ' + top.toFixed(1) + ' м, скорость на взлёте до ' + (car.P.vmax * 3.6).toFixed(0) + ' км/ч');
  eq(!!h.car && !!L && L.id === 'dock', 'перелетело канал и встало на восточном причале: x=' + car.x.toFixed(1) + ' (' + (L ? L.id : 'нет земли') + ')');
  eq(S.jumps.port >= 1 && S.money === m0 + 500, 'премия за трюк: +$500 (длина прыжка в сохранении: ' + S.jumps.port + ' м)');
  eq(slowAir > 1 && slowL <= 0.3, 'в полёте время замедляется (в воздухе ' + airT.toFixed(1) + ' с игры), после приземления — снова обычное');
  g.stopT = 0; g.slowMo(0.4, 1); const w1 = g.warp(0.02); g.slowT = 0; g.hitStop(0.05); const w2 = g.warp(0.02), w3 = g.warp(0.02), w4 = g.warp(0.02), w5 = g.warp(0.02);
  eq(Math.abs(w1 - 0.008) < 1e-6 && w2 < 0.001 && w3 < 0.001 && w4 < 0.001 && w5 === 0.02, 'замедление: кадр 20 мс идёт как 8 мс; остановка на ударе 50 мс: три кадра почти стоят, четвёртый — обычный');
`);

await run('улица ломается', `
  await d.G.all; fresh(); const V = g.vehicles, K = g.knock, CR = g.crates; g.police.off = true; g.god = true; d.sim(0.1);
  const lane = M.blocks.find(b => b.lane).lane, mk = CR.items.filter(i => Math.abs(i.z - lane.z) < 5 && i.x > lane.x0 && i.x < lane.x1);
  eq(CR.items.length >= 35 && mk.length >= 8, 'ящиков и грузов ' + CR.items.length + ', из них на рынке ' + mk.length);
  eq(mk.every(i => Math.abs(i.z - lane.z) - i.K.r > 1.4) && CR.items.every(i => M.surface(i.x, i.z) !== 'water' && i.col && i.col.kn), 'рыночные ящики не стоят на пути прохожих; ни один не в воде; у каждого своё препятствие');
  const hyd = M.colliders.circles.filter(o => o.tag === 'hyd'), linked = hyd.filter(o => o.kn).length;
  eq(K.ready && K.linked > 250 && linked === hyd.length, 'сбиваемых предметов улицы ' + K.linked + '; гидрантов ' + hyd.length + ', все привязаны к своим моделям');
  // гидрант: место с разбегом
  const runway = o => { for (const [ax, az] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { let ok = true; for (let s = 1.5; s < 15; s += 1.5) { const x = o.x - ax * s, z = o.z - az * s, q = { x, z }; M.pushOut(q, 1.2); if (Math.hypot(q.x - x, q.z - z) > 0.01 || M.surface(x, z) === 'water') { ok = false; break; } } if (ok) return [ax, az]; } return null; };
  const hy = hyd.find(o => o.kn && runway(o)), [ax, az] = runway(hy);
  const go = (dist, thr, T) => { const c = V.spawn('sedan', null, hy.x - ax * dist, hy.z - az * dist, Math.atan2(ax, az), {}); tp(c.x + az * 1.6, c.z - ax * 1.6); g.enter(); drive(thr); const n0 = K.count; let t = 0, v = 0; while (K.count === n0 && t < T) { v = Math.max(v, c.speed); d.sim(0.05); t += 0.05; } return [c, v, K.count - n0]; };
  const [c0, v0, k0] = go(3.2, 0.25, 1.6); eq(k0 === 0 && !hy.dead, 'на малой скорости (' + (v0 * 3.6).toFixed(0) + ' км/ч) гидрант стоит');
  g.leaveCar(true); V.remove(c0);
  const [c1, v1, k1] = go(12, 1, 6); const S0 = hy.kn.S, i0 = hy.kn.i;
  eq(k1 === 1 && hy.dead && S0.gone[i0] === 1 && K.jets.length === 1 && K.fly.length === 1, 'на скорости ' + (v1 * 3.6).toFixed(0) + ' км/ч гидрант сбит: летит прочь, препятствия нет, бьёт фонтан');
  eq(c1.speed > v1 * 0.8, 'машина почти не теряет ход: ' + (c1.speed * 3.6).toFixed(0) + ' км/ч');
  drive(0); d.sim(3); eq(K.fly.length === 1 && K.fly[0].rest > 0 && Math.abs(Math.sin(K.fly[0].tilt)) > 0.99, 'сбитый гидрант упал и лежит на боку');
  const w0 = g.fx.water.i; for (let i = 0; i < 20; i++) { g.step(1 / 30); g.fx.update(1 / 30, d.engine, 0); } eq(g.fx.water.i !== w0, 'фонтан льёт воду');
  g.leaveCar(true); tp(hy.x + 200, hy.z); K.update(60, h.x, h.z, null, null);
  const back = M.colliders.circles.find(o => o.tag === 'hyd' && Math.hypot(o.x - hy.x, o.z - hy.z) < 0.01);
  eq(!!back && back.kn && S0.gone[i0] === 0 && !K.fly.length && !K.jets.length, 'через минуту, когда герой далеко, гидрант снова на месте');
  // ящики: машина, бита, пуля
  const it = mk[0], n1 = CR.count, cc = V.spawn('coupe', null, it.x - 9, it.z, Math.PI / 2, {}); tp(cc.x, cc.z + 1.6); g.enter(); drive(1); let tc = 0; while (CR.count === n1 && tc < 5) { d.sim(0.05); tc += 0.05; }
  eq(CR.count === n1 + 1 && !it.alive && !it.col && cc.speed > 4, 'машина разносит ящик с фруктами и едет дальше (' + (cc.speed * 3.6).toFixed(0) + ' км/ч); обломков в полёте ' + g.fx.chunks.count);
  g.leaveCar(true); V.remove(cc); drive(0); g.auto = null;
  const it2 = mk.find(i => i.alive && Math.hypot(i.x - it.x, i.z - it.z) > 6); tp(it2.x - 1.2, it2.z, Math.PI / 2); S.guns.bat = 1; h.cycle(S, 1, 'bat'); d.sim(0.2); h.cool = 0; g.attack({ x: 1, z: 0 }); d.sim(0.3);
  eq(!it2.alive, 'бита разбивает ящик');
  const it3 = mk.find(i => i.alive && Math.hypot(i.x - it2.x, i.z - it2.z) > 6); tp(it3.x - 4, it3.z, Math.PI / 2); S.guns.pistol = 1; S.ammo.pistol = 20; h.cycle(S, 1, 'pistol'); d.sim(0.2); h.cool = 0; g.attack({ x: 1, z: 0 });
  eq(!it3.alive, 'пуля разбивает ящик');
  tp(it.x + 300, it.z); CR.update(80, h.x, h.z, null, null); eq(it.alive && it2.alive && it3.alive && !!it.col, 'разбитые ящики возвращаются, когда героя нет рядом');
  // взрыв сносит всё вокруг
  const it4 = mk.find(i => i.alive), nk = CR.count, bc = V.spawn('sedan', null, it4.x + 2.5, it4.z + 1.5, 0, {}); tp(it4.x - 30, it4.z); bc.hurt(1e5); d.sim(4);
  eq(bc.dead && !it4.alive && CR.count > nk, 'взрыв машины разносит ящики рядом: разбито ' + (CR.count - nk));
  // стёкла машин
  const p = place('home'); tp(p.x + 2, p.z + 9, Math.PI / 2); const gc = V.spawn('sedan', null, h.x + 6, h.z, 0, {}); d.sim(0.2); h.cool = 0; g.attack({ x: 1, z: 0 });
  const w = gc.sigU ? gc.sigU.uSig.value.w : -1; eq(w > 0 && w < 1, 'пуля бьёт стёкла машины: разбито наполовину (' + w + ')'); h.cool = 0; g.attack({ x: 1, z: 0 }); eq(gc.sigU.uSig.value.w === 1, 'вторая — все');
  gc.fix(); eq(gc.sigU.uSig.value.w === 0, 'после ремонта стёкла целые');
  const tcar = g.traffic.cars.find(c => c.sig && !c.cop); const sw = tcar.sig.w; g.breakGlass(tcar, tcar.x, tcar.z, 1, 0, 1); eq(sw === 0 && tcar.sig.w === 1, 'у машин потока стёкла тоже бьются');
  // следы пуль и витрина
  const m0 = g.fx.marks || 0, rob = d.PLACES.find(q => q.kind === 'rob'); g.wallShot(rob.x, 1.2, rob.z, 0, 1); g.wallShot(rob.x, 1.2, rob.z, 0, 1);
  eq(g.fx.marks === m0 + 2 && g.alarmAt[rob.id] === g.time, 'выстрел в стену оставляет след; у дверей магазина бьётся витрина (один раз за 70 с)');
  // обломки живут и тают без ошибок
  for (let i = 0; i < 400; i++) g.fx.chunks.add(i % 2, { x: h.x, y: 1, z: h.z, vx: 3, vy: 4, vz: -2, life: 1 }); for (let i = 0; i < 420; i++) g.fx.update(1 / 30, d.engine, 0);
  eq(g.fx.chunks.live === 0, 'обломки отлетали и исчезли (запас — 460 кусков)');
`);

await run('камера', `
  fresh(); g.police.off = true; g.god = true; tp(M.BEACH.x0 + 12, 40); d.sim(4); const z0 = g.zoom / S.set.zoom;
  walk(0, 1, true); d.sim(4); const z1 = g.zoom / S.set.zoom; walk(0, 0); S.guns.pistol = 1; S.ammo.pistol = 20; h.cycle(S, 1, 'pistol'); d.sim(4); const z2 = g.zoom / S.set.zoom;
  eq(z0 > 1.7 && z1 < z0 - 0.15 && z2 < z0 - 0.05, 'пешком камера ближе, когда герой стоит (' + z0.toFixed(2) + '), и отъезжает на бегу (' + z1.toFixed(2) + ') и с оружием (' + z2.toFixed(2) + ')');
  // «окно» к герою за домом
  const r = M.colliders.rects.filter(q => q.tag === 'b' && q.h > 9 && q.x1 - q.x0 > 12 && q.z1 - q.z0 > 12).map(q => { for (let s = 2; s < 9; s += 1) { const x = q.x0 + (q.x1 - q.x0) * 0.4 + d.U.uSeeD.value.x * -0 - 0, z = q.z0 - s; void x; } return q; });
  let spot = null; for (const q of r) { for (let s = 1.5; s < 8 && !spot; s += 0.75) { const x = (q.x0 + q.x1) / 2, z = q.z0 - s, t = { x, z }; M.pushOut(t, 0.6); if (Math.hypot(t.x - x, t.z - z) < 0.01 && M.surface(x, z) !== 'water' && g.occluded(x, z)) spot = { x, z }; } if (spot) break; }
  eq(!!spot, 'нашлось место за высоким домом'); tp(spot.x, spot.z); for (let i = 0; i < 20; i++) g.hud(0.05);
  eq(d.U.uSeeD.value.w > 2.2 && Math.abs(d.U.uSeeP.value.x - h.x) < 0.01, 'герой за домом — дом над ним расступается: круг ' + d.U.uSeeD.value.w.toFixed(1) + ' м');
  tp(M.BEACH.x0 + 12, 40); for (let i = 0; i < 40; i++) g.hud(0.05); eq(d.U.uSeeD.value.w === 0, 'на открытом месте окно закрыто');
`);

await run('рико и оружие', `
  await d.G.all; fresh(); g.police.off = true; g.god = true; tp(M.BEACH.x0 + 12, 40); walk(0, 0); d.sim(1);
  const P = d.people, p = h.p;
  eq(P.folk && P.typeOf(p).id === 'pd-rico2', 'герой — модель Рико из Tripo (' + P.typeOf(p).id + ')');
  S.guns.pistol = 1; S.ammo.pistol = 20; h.cycle(S, 1, 'pistol'); d.sim(0.3); P.draw(h.x, h.z, 30);
  eq(p.wpn === 'pistol' && P.wpn.pistol.count >= 1, 'пистолет виден в руке героя: ' + p.wpn + ', моделей пистолета в кадре ' + P.wpn.pistol.count);
  h.cycle(S, 1, 'fist'); d.sim(0.3); eq(!p.wpn, 'с кулаками в руке пусто');
  walk(0, 0, false, true); d.sim(0.1); walk(0, 0); const o1 = p.once && p.once.name; d.sim(0.8); const o1end = p.once;
  S.guns.bat = 1; h.cycle(S, 1, 'bat'); d.sim(0.3); walk(0, 0, false, true); d.sim(0.1); walk(0, 0); const o2 = p.once && p.once.name; d.sim(0.9);
  eq(o1 === 'jab' && !o1end && o2 === 'bat' && !p.once, 'первый удар кулаком — прямой («jab», связка этапа 24), взмах битой — «bat», оба кончаются сами: ' + o1 + ', ' + o2);
  g.god = false; h.health = 100; g.hurtHero(6, h.x + 2, h.z); const o3 = p.once && p.once.name; h.health = 100; g.god = true; d.sim(1.2);
  eq(['hit', 'hitside', 'hitgut'].includes(o3) && !p.once, 'попали в героя — он вздрагивает (клип «' + o3 + '», с этапа 14 — один из трёх) и приходит в себя');
  // падение: убитый — клипом «fall» до конца; сбитый машиной — падает и встаёт тем же клипом назад
  const near = g.peds.walkers.filter(w => w.st !== 'down' && !w.cop && !w.held).sort((a, b) => Math.hypot(a.p.x - h.x, a.p.z - h.z) - Math.hypot(b.p.x - h.x, b.p.z - h.z));
  const w1 = near[0], w2 = near[1]; tp(w1.p.x + 3, w1.p.z); w2.p.x = h.x - 1.5; w2.p.z = h.z + 2; g.peds.hurt(w1, 999, h.x, h.z, 'shot'); g.peds.hurt(w2, 1, w2.p.x + 1, w2.p.z, 'car'); d.sim(0.4);
  const f0 = w1.p.an && w1.p.an.fall ? w1.p.an.fall.t : -1, k0 = w2.p.an && w2.p.an.fall ? w2.p.an.fall.t : -1; d.sim(1.6); const f1 = w1.p.an && w1.p.an.fall ? w1.p.an.fall.t : -1;
  eq(f0 > 0.75 && f0 < 2.6 && Math.abs(f1 - 2.6) < 0.01, 'убитый падает клипом «fall» и лежит на последнем кадре: ' + f0.toFixed(2) + ' → ' + f1.toFixed(2));
  d.sim(1.5); eq(k0 > 0.75 && w2.st !== 'knock' && w2.p.fall === 0 && !(w2.p.an && w2.p.an.fall), 'сбитый машиной падает клипом и встаёт: ' + k0.toFixed(2) + ', теперь ' + w2.st + ' (t ' + w2.t.toFixed(1) + ', fall ' + w2.p.fall.toFixed(2) + ')');
  // посадка: в логике — сразу за рулём; на картинке герой идёт к открытой двери, дверь закрывается за ним
  const c = g.vehicles.list.filter(c => !c.dead && c.doors && c.doors.length).sort((a, b) => Math.hypot(a.x - h.x, a.z - h.z) - Math.hypot(b.x - h.x, b.z - h.z))[0] || g.vehicles.spawn('taxi', null, h.x - 8, h.z, 0, {}); // на стоянках рядом могут оказаться машины без дверей-деталей — тогда своё такси
  const dp = c.doorPoint(1, {}); tp(dp.x, dp.z); d.sim(0.2); g.enter();
  const b0 = g.board.list[0], ghost = b0 && b0.p; eq(h.mode === 'car' && ghost && g.rider && !g.rider.on, 'сел: за рулём сразу, двойник героя идёт к двери, водитель в салоне пока скрыт');
  d.sim(0.25); const op1 = c.doorOpen[0]; d.sim(0.9);
  eq(op1 > 0.5 && c.doorOpen[0] < 0.05 && !g.board.list.length && g.rider.on && !P.list.includes(ghost), 'дверь открылась (' + op1.toFixed(2) + ') и закрылась, двойник убран, водитель на месте');
  g.enter(); d.sim(0.15); const op2 = c.doorOpen[0]; d.sim(1); eq(h.mode === 'foot' && op2 > 0.4 && c.doorOpen[0] < 0.05, 'вышел — водительская дверь открылась (' + op2.toFixed(2) + ') и захлопнулась');
`);

await run('машины и гараж', `
  await d.G.all; fresh(); g.police.off = true; g.god = true;
  const C = d.CARS, MD = d.MODELS;
  eq(C.rush.model === 'pr-rush' && C.police.model === 'pr-police' && C.sport.model === 'pr-sport' && MD['pr-rush'] && MD['pr-police'] && MD['pr-sport'], 'новые модели из Tripo: купе Рико, патрульная 80-х, «Сансет GT»');
  eq(g.mech && d.people.typeOf(g.mech).id === 'pd-mech', 'у ворот гаража стоит механик (модель pd-mech)');
  tp(M.BEACH.x0 + 12, 40); d.sim(0.5);
  const c = g.vehicles.spawn('rush', null, h.x + 4, h.z, 0, {}); d.sim(0.2);
  const fx = Math.sin(c.a), fz = Math.cos(c.a);
  c.hit = { x: c.x + fx * 2.2 + fz * 0.5, z: c.z + fz * 2.2 - fx * 0.5, nx: fx, nz: fz }; c.impact = 8; g.carfx.impact(c); const b1 = c.broken;
  c.impact = 12; g.carfx.impact(c); const b2 = c.broken, bump = c.bumperOff[0]; c.impact = 0;
  c.fix(); eq(b1 === 4 && b2 === 12 && bump && c.broken === 0 && !c.bumperOff[0], 'удар в нос бьёт фару (' + b1 + '), сильный — обе и бампер (' + b2 + '), ремонт всё чинит');
  // грязь: на песке машина пачкается в восемь раз быстрее, чем на сухом асфальте; ремонт и покраска её моют
  const CF = g.carfx, sand = { x: M.BEACH.x0 + 12, z: 40 }; c.x = sand.x; c.z = sand.z; c.a = 0; c.vx = 0; c.vz = 10; c.dirt = c.dirtShown = 0;
  for (let i = 0; i < 50; i++) CF.update(0.1, c, 0); const dSand = c.dirt; c.setDirt(0); c.dirt = c.dirtShown = 0;
  let road = null; { const hp = d.PLACES.find(q => q.id === 'home'); for (let r = 2; r < 40 && !road; r += 2) for (let k = 0; k < 16 && !road; k++) { const q = { x: hp.x + Math.cos(k * 0.39) * r, z: hp.z + Math.sin(k * 0.39) * r }; if (M.surface(q.x, q.z) === 'road') road = q; } }
  c.x = road.x; c.z = road.z; for (let i = 0; i < 50; i++) CF.update(0.1, c, 0); const dRoad = c.dirt; g.places.spray(c, 0, false);
  eq(M.surface(sand.x, sand.z) === 'sand' && dSand > 0.035 && dRoad > 0.003 && dSand > dRoad * 6 && c.dirt === 0, 'грязь: 50 м по песку — ' + dSand.toFixed(3) + ', по асфальту — ' + dRoad.toFixed(4) + '; ремонт моет');
  // занос: боком на скорости — очки идут; поехал прямо — серия уходит в счёт
  c.x = sand.x; c.z = sand.z; c.vx = Math.sin(0.6) * 12; c.vz = Math.cos(0.6) * 12; c.a = 0; CF.reset(); const t0 = CF.total;
  for (let i = 0; i < 15; i++) CF.update(0.1, c, 0); const run = CF.run; c.vx = 0; c.vz = 12; for (let i = 0; i < 12; i++) CF.update(0.1, c, 0);
  eq(run > 300 && CF.total - t0 === Math.round(run), 'занос 1,5 с под 34° на 12 м/с — ' + Math.round(run) + ' очков, ушли в счёт');
  // ручник на скорости действительно разворачивает машину боком
  h.place(c.x - 2.6, c.z, 0); c.vx = c.vz = 0; d.sim(0.1); g.enter(); let amax = 0;
  g.auto = () => ({ thr: 1, steer: 0, hand: false, abs: null, mx: 0, mz: 0, mag: 0, fire: false, run: false }); d.sim(2);
  g.auto = () => ({ thr: 1, steer: 1, hand: true, abs: null, mx: 0, mz: 0, mag: 0, fire: false, run: false }); for (let i = 0; i < 10; i++) { d.sim(0.1); amax = Math.max(amax, CF.ang); }
  eq(h.mode === 'car' && amax > 0.45, 'ручник с рулём на скорости — машина идёт боком: до ' + Math.round(amax * 57.3) + '°');
  g.carfx.run = 2000; g.carfx.on = true; const tt = g.carfx.total; g.carfx.bank(); eq(g.carfx.total - tt === 2000, 'серия заноса уходит в общий счёт');
  // гараж «Палм Раш»: зал с машиной на круге; краска, диски и двигатель покупаются, своё купе их запоминает
  g.auto = null; if (h.car) g.leaveCar(true); d.sim(0.3); g.vehicles.remove(c); /* купе после заноса стоит рядом: сел бы в него, а не в новое */ S.hq = true; S.money = 5000; S.garage = { paint: 'stock', rim: 'stock', up: { engine: 0, brakes: 0, tires: 0, susp: 0 } };
  const hc = g.vehicles.spawn('rush', null, h.x + 3, h.z, 0, { tag: 'hero' }); hc.tag = 'hero'; d.sim(0.2); h.place(hc.x - 2.6, hc.z, 0); d.sim(0.1); g.enter(); d.sim(0.3);
  const v0 = hc.P.vmax, opened = g.openGarage(h.car) && d.G.state === 'garage' && hc.group.parent === g.hall.holder;
  g.garageBuy('paint', 'mint'); g.garageBuy('rim', 'gold'); g.garageBuy('up', 'engine');
  eq(opened && S.money === 4150 && S.garage.paint === 'mint' && S.garage.rim === 'gold' && S.garage.up.engine === 1 && hc.P.vmax > v0, 'гараж: краска $200, диски $150, двигатель $500 — машина быстрее (' + v0.toFixed(1) + ' → ' + hc.P.vmax.toFixed(1) + ' м/с)');
  g.closeGarage(); d.sim(0.2); const back = d.G.state === 'play' && hc.group.parent === d.engine.scene && h.mode === 'car';
  g.leaveCar(true); d.sim(0.2); g.vehicles.remove(hc); const nc = g.vehicles.spawn('rush', null, h.x + 3, h.z + 3, 0, { tag: 'hero' }); nc.tag = 'hero'; g.applyGarage(nc);
  eq(back && nc.look.body === 0x5fe0b0 && nc.up.engine === 1, 'выехал из зала на улицу; новое купе у отеля — мятное, с улучшенным двигателем');
  g.auto = null; g.leaveCar(true);
`);

await run('задания', `
  // этап 10: сюжет из двадцати дел в трёх актах; новые шаги — банда, отряд, главный враг, гонка, слежка, разбить машину, спасти человека, сценка
  fresh(); const MS = g.missions, P = g.police, V = g.vehicles, T = g.traffic; g.god = true; let last = '';
  const skip = () => { let n = 0; while (d.G.state === 'comic' && n < 12) { d.H.comicnext(); n++; } return n; }; // сценка-комикс: пролистать все кадры
  let crimes = []; { const cr0 = P.crime.bind(P); P.crime = (k, x, z, f) => { crimes.push(k); if (crimes.length > 6) crimes.shift(); return cr0(k, x, z, f); }; } // что последним подняло розыск — для отчёта
  // перед следующим делом: выйти из машины, убрать горящие и разбитые машины прошлых дел (их взрыв поднял бы розыск), сбросить погоню
  const free = () => { if (h.car) g.leaveCar(true); if (h.boat) g.leaveBoat(true); for (const c of [...V.list]) if (c.burn > 0 || c.dead) V.remove(c); P.clear(true); d.sim(0.1); P.clear(true); };
  const job = () => { free(); const j = MS.job; tp(j.x, j.z); g.hud(0.1); return d.ui.el('hint').textContent; };
  let why = ''; const begin = () => { why = 'перед «E»: экран ' + d.G.state + ', звёзд ' + P.stars + ' (последние нарушения: ' + crimes.join(', ') + '), рядом ' + (g.places.near ? g.places.near.id : '—') + ', подсказка «' + d.ui.el('hint').textContent + '»'; g.use(); skip(); if (d.G.state !== 'story') return false; d.H.storyok(); return d.G.state === 'play' && !!MS.cur; };
  const done = (n) => { skip(); const okk = d.G.state === 'pass' && S.mission === n; last = d.ui.el('ps-text').textContent; if (d.G.state === 'pass') d.H.passok(); return okk; };
  const carTo = (id, r = 0) => { const c = h.car, p = id.x !== undefined ? id : place(id); c.place(p.x + r, p.z, c.a); c.vx = c.vz = 0; h.x = c.x; h.z = c.z; d.sim(0.4); };
  // своя машина на ближайшей к точке дороге
  const myCar = (x, z) => { if (h.car) g.leaveCar(true); const ne = M.nearestEdge(x, z), c = V.spawn('sedan', null, ne.px, ne.pz, Math.atan2(ne.e.pts[1][0] - ne.e.pts[0][0], ne.e.pts[1][1] - ne.e.pts[0][1]), {}); tp(c.x + Math.cos(c.a) * 1.7, c.z - Math.sin(c.a) * 1.7); g.enter(); d.sim(0.2); return h.car === c ? c : null; };
  const killAll = (L) => { for (const a of L) g.foes.hurt(a, 999, h.x, h.z, 'shot'); d.sim(0.3); };
  const evade = () => { if (MS.cur && MS.step().type === 'evade') { P.clear(); d.sim(0.2); } };
  // налёт в зале (этап 7): взять добычу по списку видов и выйти за дверь
  const robHall = (kinds) => { const Hs = g.halls, H = Hs.cur; if (!H) return false;
    const spot = (o) => { for (const r of [0.95, 1.15]) for (let k = 0; k < 12; k++) { const a = k / 12 * Math.PI * 2, t = { x: o.x + Math.cos(a) * r, z: o.z + Math.sin(a) * r }; if (!Hs.inside(t.x, t.z, H, -0.3)) continue; const q = { x: t.x, z: t.z }; if (!M.pushOut(q, 0.36)) return t; } return null; };
    for (const k of kinds) { const o = H.loot.find(q => q.kind === k && q.st !== 'empty' && !(q.locked && q.locked.st !== 'empty')); const t = o && spot(o); if (!t) continue; tp(t.x, t.z); d.sim(0.05); g.hud(0.05); g.use(); d.sim(k === 'vault' ? 6.8 : k === 'safe' ? 5.6 : 1.0); }
    const w = H.W(0, 1.0); tp(w[0], w[1]); g.auto = () => ({ thr: 0, steer: 0, hand: false, abs: null, mx: H.n.x, mz: H.n.z, mag: 1, fire: false, run: false }); d.sim(1.6); g.auto = null; return true; };
  const rob = (id, kinds) => { const pl = place(id); tp(pl.x, pl.z); S.guns.pistol = 1; S.ammo.pistol = Math.max(S.ammo.pistol || 0, 30); g.cycle(1, 'pistol'); g.hud(0.1); g.use(); const ok = !!g.places.rob && !!g.places.rob.hall; d.sim(2); robHall(kinds); return ok; };
  // ---------- Акт I ----------
  // 1 — перед первым делом сценка первого акта
  const pr = job(); eq(pr.includes('С приездом'), 'жёлтый круг у отеля: ' + pr);
  g.use(); eq(d.G.state === 'comic' && S.seen.act1 && d.ui.el('cm-title').textContent.includes('Акт I'), 'перед первым делом — сценка «' + d.ui.el('cm-title').textContent + '»');
  const pages = skip(); eq(pages === 4 && d.G.state === 'story' && d.ui.el('st-who').textContent === 'Дядя Мигель' && d.ui.el('st-sub').textContent.includes('Дело 1 из 20'), 'четыре кадра, потом говорит ' + d.ui.el('st-who').textContent + ' (' + d.ui.el('st-sub').textContent + ')');
  d.H.storyok(); eq(!!MS.cur && d.ui.el('toasts').textContent.includes('Рико:'), 'дело 1 начато, Рико отвечает: ' + d.ui.el('h-obj').textContent);
  const c1 = V.spawn('sedan', null, h.x + 3, h.z + 8, 0, {}); tp(c1.x + 1.6, c1.z); g.enter(); d.sim(0.2); eq(MS.cur && MS.cur.i === 1 && !!g.target && g.target.name.includes('Гараж'), 'сел в машину — цель: гараж');
  carTo('hq'); eq(done(1) && S.money === 310 && S.guns.pistol === 1 && S.ammo.pistol === 34, 'дело 1 сделано: $310, пистолет с 34 патронами');
  // 2 — слова в конце говорит тётя Роза
  eq(job().includes('Погоня на рынке') && begin(), 'дело 2 начато'); const lane = place('lane'); tp(lane.x - 8, lane.z); d.sim(0.3); eq(MS.cur.i === 1 && !!MS.cur.item, 'на рынке появился кейс');
  tp(MS.cur.item.x, MS.cur.item.z); d.sim(0.6); eq(MS.cur.i === 2 && P.stars >= 2, 'кейс взят — розыск ' + P.stars + ' зв.'); P.clear(); d.sim(0.2); eq(done(2) && S.money === 910 && last.startsWith('Тётя Роза:'), 'дело 2 сделано: $' + S.money + '; ' + last.slice(0, 40) + '…');
  // 3 — сценка после дела
  eq(job().includes('Розовая молния') && begin(), 'дело 3 начато'); const jc = MS.cur.car, dl = place('dealer3'); eq(!!jc && jc.kind === 'rush' && Math.hypot(jc.x - dl.x, jc.z - dl.z) < 16, 'розовое купе стоит у автосалона «Оушен»');
  tp(jc.x + Math.cos(jc.a) * 1.7, jc.z - Math.sin(jc.a) * 1.7); g.enter(); d.sim(0.2); eq(h.car === jc && MS.cur.i === 1 && P.stars >= 2, 'угнал купе — сигнализация, розыск ' + P.stars); P.clear(true);
  carTo('hq'); eq(d.G.state === 'comic' && d.ui.el('cm-title').textContent === 'Розовая молния', 'купе в гараже — сценка «' + d.ui.el('cm-title').textContent + '»'); eq(done(3) && S.hero === true, 'дело 3 сделано: купе теперь своё');
  // 4 — банда: кучка «Кобр» у рынка
  eq(job().includes('Змеиное гнездо') && begin(), 'дело 4 начато (даёт ' + d.ui.el('st-who').textContent + ')'); const c4 = MS.cur, cob = g.gangs.of('cobra');
  eq(c4.groups.length === 1 && c4.gang === cob && cob.hold && c4.groups[0].members.every(a => a.st !== 'down'), 'цель — кучка «Кобр» ближе всех к рынку: ' + c4.groups[0].x.toFixed(0) + ', ' + c4.groups[0].z.toFixed(0));
  { const t = MS.target(); eq(t && t.name === '«Кобры»' && c4.groups[0].members.some(a => a.p.x === t.x && a.p.z === t.z), 'маяк — над громилой'); }
  killAll(c4.groups[0].members); eq(!MS.cur || MS.step().type === 'evade', 'кучка разогнана — дальше уйти от погони'); evade(); eq(done(4) && !cob.hold, 'дело 4 сделано, банда снова живёт своей жизнью');
  // 5 — патрульная у участка — на склад «Карго»
  eq(job().includes('Чёрно-белая') && begin(), 'дело 5 начато'); const pc = MS.cur.car; eq(!!pc && pc.kind === 'police' && Math.hypot(pc.x - place('police').x, pc.z - place('police').z) < 16, 'патрульная машина у участка');
  tp(pc.x + Math.cos(pc.a) * 1.7, pc.z - Math.sin(pc.a) * 1.7); g.enter(); d.sim(0.2); eq(h.car === pc && P.stars >= 2, 'угнал патрульную: розыск ' + P.stars); P.clear(true); carTo('export'); evade(); eq(done(5), 'патрульная на складе — дело 5 сделано');
  // 6 — ювелирный
  eq(job().includes('Блеск') && begin(), 'дело 6 начато'); eq(rob('jewel', ['case', 'case', 'case', 'case']), 'налёт на ювелирный начат: дом раскрылся в зал');
  eq(!g.places.rob && MS.cur && MS.step().type === 'evade' && P.stars >= 3, 'ювелирный взят: розыск ' + P.stars); evade(); eq(done(6), 'дело 6 сделано');
  // 7 — к казино пешком, сценка, отряд «Акул»
  eq(job().includes('Долг') && begin(), 'дело 7 начато'); { const cs = place('casino'); myCar(cs.x, cs.z); carTo('casino'); d.sim(0.3); eq(MS.cur && MS.cur.i === 0, 'на машине у казино — шаг не засчитан (нужно пешком)'); g.leaveCar(true); tp(cs.x, cs.z); d.sim(0.3); }
  eq(d.G.state === 'comic' && d.ui.el('cm-title').textContent.includes('Фортуна'), 'пешком у входа — сценка «' + d.ui.el('cm-title').textContent + '»'); skip();
  { const F = MS.cur.foes; eq(F.length === 5 && F.every(f => f.hostile && f.p.vis && f.o.team === 'shark'), '«Акулы» вокруг казино: ' + F.length + ', с оружием: ' + F.map(f => f.gun).join(', ')); d.sim(2); eq(F.some(f => Math.hypot(f.p.x - h.x, f.p.z - h.z) < 22), 'идут на героя'); killAll(F); }
  evade(); eq(done(7) && last.startsWith('Виктор Соль:'), 'дело 7 сделано; ' + last.slice(0, 30) + '…');
  // ---------- Акт II ----------
  eq(job().includes('Ночной дрифт') && begin() && S.seen.act2, 'дело 8 начато после сценки второго акта'); d.sim(0.1); eq(d.game.night > 0.8, 'наступила ночь (' + S.time.toFixed(0) + ' мин)'); const van = MS.cur.car; eq(!!van && van.kind === 'van', 'фургон у клуба');
  tp(van.x + Math.cos(van.a) * 1.8, van.z - Math.sin(van.a) * 1.8); g.enter(); d.sim(0.3); eq(MS.cur.i === 1 && d.ui.el('h-timer').classList.contains('on'), 'сел в фургон — пошёл отсчёт: ' + d.ui.el('h-timer').textContent); P.clear(true);
  carTo('export'); eq(done(8), 'фургон в порту — дело 8 сделано');
  // 9 — гонка до маяка
  eq(job().includes('Гонка до маяка') && begin(), 'дело 9 начато'); const RC = MS.cur.race;
  eq(RC && RC.rivals.length === 2 && RC.rivals.every(r => r.car.halt && r.car.racer > 0 && (!r.car.seats || r.car.riders)) && RC.pts.length === 4, 'два соперника за рулём ждут у старта, точек ' + RC.pts.length);
  eq(MS.target().name === 'Старт гонки', 'цель — старт гонки'); myCar(RC.start.x, RC.start.z); d.sim(0.3); eq(RC.st === 'count', 'встал на старте — отсчёт');
  d.sim(3.3); eq(RC.st === 'go' && RC.rivals.every(r => !r.car.halt), 'старт дан');
  { const r = RC.rivals[0], L0 = T.goalLeft(r.car); let vm = 0; for (let k = 0; k < 16 && r.cp === 0; k++) { d.sim(0.5); vm = Math.max(vm, r.car.v); }
    eq((r.cp > 0 || T.goalLeft(r.car) < L0 - 60) && vm > 12, 'соперник рвёт к первой точке: по дорогам ' + L0.toFixed(0) + ' → ' + (r.cp > 0 ? 'взял точку' : T.goalLeft(r.car).toFixed(0) + ' м') + ', до ' + vm.toFixed(1) + ' м/с');
    eq(d.ui.el('h-goal').textContent.startsWith('Гонка:') && d.ui.el('h-goal').classList.contains('on'), 'строка гонки на экране: ' + d.ui.el('h-goal').textContent); }
  for (const p of RC.pts) carTo(p);
  eq(done(9) && !RC.rivals.some(r => r.car.racer || r.car.job), 'пришёл первым — дело 9 сделано, соперники снова обычные машины');
  // 10 — прыжок в порту
  eq(job().includes('Прыжок в порту') && begin(), 'дело 10 начато'); eq(P.stars >= 3, 'копы в порту: ' + P.stars + ' зв.');
  MS.event('jump', { id: 'port', ok: true }); evade(); eq(done(10), 'прыжок засчитан — дело 10 сделано');
  // 11 — слежка за фургоном «Акул», потом сжечь его
  eq(job().includes('Хвост') && begin() && d.ui.el('st-who').textContent === 'Капитан Бёрк', 'дело 11 начато: даёт капитан Бёрк' + (MS.cur ? '' : ' [' + why + ']')); const tv = MS.cur.tail;
  eq(!!tv && tv.halt && tv.kind === 'van', 'фургон «Акул» грузится в Доках');
  const near = (dist, sec, v = tv) => { if (h.car) g.leaveCar(true); for (let k = 0; k < sec * 2 && MS.cur && MS.step().type === 'tail'; k++) { tp(v.x - v.fx * dist, v.z - v.fz * dist); d.sim(0.5); } }; // пешком: расстояние до фургона — то же
  myCar(tv.x - tv.fx * 60, tv.z - tv.fz * 60); d.sim(0.4); eq(MS.cur.go && !tv.halt, 'подъехал ближе 90 м — фургон тронулся');
  { const x0 = tv.x, z0 = tv.z; near(40, 8); eq(MS.cur && MS.step().type === 'tail' && Math.hypot(tv.x - x0, tv.z - z0) > 20, 'едем следом в 40 м — не заметили, фургон проехал ' + Math.hypot(tv.x - x0, tv.z - z0).toFixed(0) + ' м'); }
  { const G0 = tv.goal; T.put(tv, G0.e, G0.e.a, Math.max(1, G0.t * G0.e.len - 25)); near(40, 20); }
  eq(MS.cur && MS.step().type === 'wreck' && tv.halt, 'фургон приехал на склад «Акул» — разбить его');
  tv.hp = 0; g.wreck(tv); d.sim(0.3); evade(); eq(done(11), 'фургон сожжён — дело 11 сделано');
  // 12 — катер в лагуне (этап 8)
  eq(job().includes('Катер в лагуне') && begin(), 'дело 12 начато'); const t12 = MS.target(), bt = t12 && g.fleet.list.find(o => Math.hypot(o.x - t12.x, o.z - t12.z) < 1);
  eq(!!bt && bt.kind === 'speed' && bt.home.place === 'marina', 'цель — розовый катер у марины');
  tp(bt.x + Math.cos(bt.a) * (bt.wid / 2 + 0.6), bt.z - Math.sin(bt.a) * (bt.wid / 2 + 0.6)); g.enter(); d.sim(0.2); eq(h.boat === bt && MS.cur.i === 1 && !!MS.cur.item && M.seaAt(MS.cur.item.x, MS.cur.item.z), 'сел в катер — груз плавает в заливе');
  { const it = MS.cur.item; bt.x = it.x; bt.z = it.z + 1; bt.vx = bt.vz = 0; bt.sync(); d.sim(0.5); } eq(MS.cur.i === 2 && P.stars >= 3, 'груз выловлен — розыск ' + P.stars + ' зв.');
  { const pd = MS.pos(MS.step().at); g.hud(0.1); bt.x = pd.x; bt.z = pd.z; bt.sync(); d.sim(0.5); } eq(MS.cur && MS.cur.i === 3, 'груз у сухогруза в порту'); evade(); eq(done(12), 'дело 12 сделано: $' + S.money);
  // 13 — машина детектива: разбить, забрать папку
  eq(job().includes('Улики') && begin(), 'дело 13 начато'); const dc = MS.cur.target;
  eq(!!dc && dc.job && dc.hp === 260 && (!dc.seats || dc.riders) && dc.name === 'Машина детектива', 'детектив за рулём, прочность ' + (dc && dc.hp));
  { const L0 = T.goalLeft(dc); d.sim(8); eq(T.goalLeft(dc) < L0 - 5, 'детектив едет к казино: до цели ' + L0.toFixed(0) + ' → ' + T.goalLeft(dc).toFixed(0) + ' м'); }
  { dc.hp = 0; const wc = g.wreck(dc); d.sim(0.2); const it = MS.cur && MS.cur.item; eq(MS.step().type === 'take' && !!it && Math.hypot(it.x - wc.x, it.z - wc.z) > 7.5 && M.surface(it.x, it.z) !== 'water', 'машина разбита — папка отлетела за круг взрыва: ' + (it ? Math.hypot(it.x - wc.x, it.z - wc.z).toFixed(1) : '—') + ' м');
    tp(it.x, it.z); d.sim(0.6); eq(MS.cur && MS.step().type === 'evade' && P.stars >= 2, 'папка взята — розыск ' + P.stars); }
  evade(); eq(done(13), 'дело 13 сделано');
  // 14 — шестеро «Акул» идут к клубу
  eq(job().includes('Война за клуб') && begin(), 'дело 14 начато'); { const F = MS.cur.foes, cl = place('club'); eq(F.length === 6 && F.every(f => f.hostile), '«Акул» у клуба: ' + F.length); const d0 = Math.min(...F.map(f => Math.hypot(f.p.x - h.x, f.p.z - h.z))); d.sim(3); eq(Math.min(...F.map(f => Math.hypot(f.p.x - h.x, f.p.z - h.z))) < d0 - 5, 'идут к герою: ближний ' + d0.toFixed(0) + ' → ' + Math.min(...F.map(f => Math.hypot(f.p.x - h.x, f.p.z - h.z))).toFixed(0) + ' м'); killAll(F); }
  evade(); eq(done(14), 'дело 14 сделано');
  // ---------- Акт III ----------
  eq(job().includes('Предательство') && begin() && S.seen.act3, 'дело 15 начато после сценки третьего акта'); const c15 = MS.cur, sha = g.gangs.of('shark');
  eq(c15.groups.length === 1 && c15.gang === sha, 'кучка «Акул» у склада: ' + c15.groups[0].x.toFixed(0) + ', ' + c15.groups[0].z.toFixed(0));
  killAll(c15.groups[0].members); const vp = c15.vip; eq(MS.step().type === 'rescue' && !!vp && vp.vis && vp.wave > 0, 'кучка разогнана — Мигель машет рукой');
  tp(vp.x + 1.4, vp.z); d.sim(0.5); eq(MS.step().type === 'rescue', 'пешком Мигеля не увести');
  { const c = V.spawn('sedan', null, vp.x + 3.2, vp.z, 0, {}); tp(c.x + 1.6, c.z + 1); g.enter(); d.sim(0.3); eq(MS.step().type === 'goto' && !vp.vis && c15.aboard === h.car, 'подъехал на машине — Мигель сел'); }
  carTo('hospital'); eq(vp.vis && Math.hypot(vp.x - h.x, vp.z - h.z) < 5, 'у клиники Мигель вышел из машины'); evade(); eq(done(15) && last.startsWith('Дядя Мигель:'), 'дело 15 сделано; ' + last.slice(0, 30) + '…');
  // 16 — касса казино
  eq(job().includes('Фортуна') && begin(), 'дело 16 начато'); eq(rob('casino', ['safe', 'drawer', 'chips', 'chips']), 'налёт на казино начат'); eq(MS.cur && MS.step().type === 'evade', 'касса взята: розыск ' + P.stars); evade(); eq(done(16), 'дело 16 сделано');
  // 17 — броневик
  eq(job().includes('Броневик') && begin(), 'дело 17 начато'); const ar = MS.cur.target; eq(!!ar && ar.armored && ar.hp === 600 && ar.name === 'Броневик', 'броневик Соля едет в банк, прочность ' + (ar && ar.hp));
  { ar.hp = 0; const wc = g.wreck(ar); d.sim(0.2); const it = MS.cur && MS.cur.item; eq(!!it && Math.hypot(it.x - wc.x, it.z - wc.z) > 7.5, 'броневик разбит — деньги вылетели'); tp(it.x, it.z); d.sim(0.6); eq(MS.cur && MS.step().type === 'evade' && P.stars >= 3, 'деньги взяты: розыск ' + P.stars); }
  evade(); eq(done(17), 'дело 17 сделано');
  // 18 — банк и мост через залив (этап 8)
  eq(job().includes('Мост через залив') && begin(), 'дело 18 начато'); rob('bank', ['vault', 'cash', 'cash', 'cash']); eq(MS.cur && MS.cur.i === 1 && P.stars >= 4, 'банк взят: розыск ' + P.stars);
  const hm = place('home'); tp(hm.x + 3, hm.z); d.sim(0.3); eq(MS.cur && MS.cur.i === 2, 'добрался до отеля'); evade(); eq(done(18), 'дело 18 сделано');
  // 19 — все три стаи «Акул»
  eq(job().includes('Акулы на дне') && begin(), 'дело 19 начато'); { const c = MS.cur; eq(c.groups.length === 3 && c.groups.every(q => q.members.every(a => a.st !== 'down')), 'все три стаи на местах: ' + c.groups.reduce((n, q) => n + q.members.length, 0) + ' человек');
    killAll(c.groups[0].members); killAll(c.groups[1].members); eq(MS.cur && MS.step().type === 'gang' && d.ui.el('h-goal').textContent.includes('осталось 3'), 'две стаи разогнаны: ' + d.ui.el('h-goal').textContent); killAll(c.groups[2].members); }
  evade(); eq(done(19), 'дело 19 сделано');
  // 20 — маяк: охрана и Виктор Соль
  eq(job().includes('Маяк') && begin(), 'дело 20 начато'); { const lh = place('light'); tp(lh.x, lh.z); d.sim(0.3); }
  { const c = MS.cur, B = c && c.boss; eq(!!B && B.name === 'Виктор Соль' && B.hp === 320 && c.foes.length === 5 && MS.target().name === 'Виктор Соль', 'на маяке Соль и четверо охраны, маяк — над Солем');
    killAll(c.foes.filter(f => !f.boss)); eq(MS.cur && MS.step().type === 'boss' && d.ui.el('h-goal').textContent.startsWith('Виктор Соль'), 'охрана повержена, Соль ещё стоит: ' + d.ui.el('h-goal').textContent); killAll([B]); }
  eq(d.G.state === 'comic' && d.ui.el('cm-title').textContent === 'Финал', 'Соль повержен — сценка «' + d.ui.el('cm-title').textContent + '»'); skip();
  eq(d.G.state === 'pass' && d.ui.el('ps-top').textContent === 'Сюжет пройден' && S.mission === 20, 'сюжет пройден: $' + S.money); d.H.passok();
  eq(!MS.job && !MS.next, 'заданий больше нет');
  // срывы: слежка слишком близко, соперник первым на финише, гибель
  fresh(); g.god = true; S.mission = 10; MS.placeJob(); job(); begin(); { const tv2 = MS.cur.tail; tp(tv2.x - tv2.fx * 60, tv2.z - tv2.fz * 60); d.sim(0.4); near(7, 6, tv2); }
  eq(!MS.cur && d.ui.el('toasts').textContent.includes('заметил хвост'), 'держался в 7 м за фургоном — водитель заметил, дело сорвано'); d.sim(0.5); eq(!!MS.job, 'жёлтый круг снова на месте');
  S.mission = 8; MS.placeJob(); job(); begin(); { const R2 = MS.cur.race; myCar(R2.start.x, R2.start.z); d.sim(3.8); const r = R2.rivals[0], F = R2.pts[R2.pts.length - 1]; r.cp = R2.pts.length - 1; r.car.halt = true; T.put(r.car, F.e, F.e.a, F.t * F.e.len); d.sim(0.3); }
  eq(!MS.cur && d.ui.el('toasts').textContent.includes('пришёл первым'), 'соперник первым на финише — гонка проиграна');
  fresh(); job(); begin(); const c9 = V.spawn('sedan', null, h.x + 3, h.z + 8, 0, {}); tp(c9.x + 1.6, c9.z); g.enter(); d.sim(0.2); g.god = false; h.health = 1; g.leaveCar(true); g.hurtHero(30, 0, 0); d.sim(0.2);
  eq(!MS.cur && S.mission === 0, 'погиб — дело сорвано'); d.sim(5); eq(!!MS.job, 'жёлтый круг снова на месте');
`);

await run('сохранение', `
  fresh(); S.money = 777; S.guns.pistol = 1; S.ammo.pistol = 9; h.health = 64; g.cycle(1, 'pistol'); g.save();
  const raw = JSON.parse(localStorage.getItem('palmrush.v1')); eq(raw.money === 777 && raw.health === 64 && raw.cur === 'pistol', 'в хранилище: $777, здоровье 64, пистолет');
  S.money = 1; d.start(false); eq(S.money === 777 && h.weapon === 'pistol' && Math.round(h.health) === 64, '«Продолжить» — всё на месте');
  d.start(true); if (d.G.state === 'help') d.H.helpok(); eq(S.money === 60 && h.weapon === 'fist', 'новая игра — с начала');
`);

await run('скорость', `
  fresh(); g.god = true; g.police.atLeast(4); const t0 = performance.now(); d.sim(20, 1 / 60); const ms = (performance.now() - t0) / 1200;
  eq(ms < 4, 'шаг игры при погоне — ' + ms.toFixed(2) + ' мс (1200 шагов)');
`);

await run('выносливость', `
  // десять минут игры «бота»: ходит, бегает, садится в машины, гоняет, стреляет, грабит прохожих, гибнет и попадается
  fresh(); S.guns.pistol = 1; S.ammo.pistol = 400; S.guns.smg = 1; S.ammo.smg = 800; S.money = 5000; g.cycle(1, 'smg');
  let seed = 12345; const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
  const T = g.traffic, V = g.vehicles, P = g.peds; let bad = '', inWater = 0, swam = 0, sailed = 0, entered = 0, maxStars = 0, wantCar = false, until = 0, inp = { thr: 0, steer: 0, hand: false, abs: null, mx: 0, mz: 0, mag: 0, fire: false, run: false };
  g.auto = () => inp; const t0 = performance.now();
  for (let t = 0; t < 600 && !bad; t += 0.5) {
    if (t >= until) { until = t + 1 + rnd() * 4; const a = rnd() * 6.28;
      if (h.mode === 'car' || h.mode === 'boat') { inp = { thr: rnd() < 0.85 ? 1 : -1, steer: rnd() < 0.5 ? 0 : rnd() * 2 - 1, hand: rnd() < 0.1, abs: null, mx: 0, mz: 0, mag: 0, fire: false, run: false }; if (rnd() < 0.12) g.enter(); }
      else { wantCar = rnd() < 0.4; inp = { thr: 0, steer: 0, hand: false, abs: null, mx: Math.sin(a), mz: Math.cos(a), mag: 1, fire: !wantCar && rnd() < 0.3, run: wantCar || rnd() < 0.6 }; if (rnd() < 0.5) { g.hud(0.1); if (g.mugCand || g.places.near) g.use(); } if (rnd() < 0.2) g.cycle(1); }
      if (d.G.state === 'story') d.H.storyno(); if (d.G.state === 'shop') d.H.shopclose(); if (d.G.state === 'pass') d.H.passok(); }
    if (h.mode === 'foot' && wantCar) { // идёт к ближайшей машине и садится
      let c = null, bd = 80; for (const q of [...V.list, ...T.cars]) { if (q.dead) continue; const dd = Math.hypot(q.x - h.x, q.z - h.z); if (dd < bd) { bd = dd; c = q; } }
      if (c) { inp.mx = (c.x - h.x) / (bd || 1); inp.mz = (c.z - h.z) / (bd || 1); inp.mag = 1; } g.hud(0.1); if (g.carCand) { g.enter(); if (h.mode === 'car') { entered++; wantCar = false; until = t; } } }
    try { d.sim(0.5); } catch (e) { bad = 'ошибка на ' + t + ' с: ' + e.message + ' ' + (e.stack || '').split('\\n')[1]; break; }
    if (!isFinite(h.x) || !isFinite(h.z) || !isFinite(g.cam.x)) bad = 'координаты героя испорчены на ' + t + ' с';
    if (h.mode === 'foot' && !h.swim && !M.wadable(h.x, h.z)) inWater++; if (h.swim) swam++; if (h.mode === 'boat') sailed++;
    maxStars = Math.max(maxStars, g.police.stars);
  }
  const ms = performance.now() - t0; g.auto = null;
  eq(!bad, bad || 'десять минут игры бота без ошибок (' + (ms / 1000).toFixed(1) + ' с счёта)');
  eq(inWater === 0, 'на ногах в глубокой воде не оказался ни разу (' + inWater + '); плавал ' + (swam / 2) + ' с, на катере ' + (sailed / 2) + ' с');
  eq(entered >= 2 && S.stats.cars >= 1, 'садился в машины ' + entered + ' раз, угнал ' + S.stats.cars);
  eq(maxStars >= 2, 'розыск доходил до ' + maxStars + ' зв.; задержан ' + S.stats.busted + ', погиб ' + S.stats.wasted + ', убито ' + S.stats.kills + ', из них полицейских ' + S.stats.cops);
  eq(P.walkers.length <= g.walkers0 + 15 && d.people.free.length > 30, 'людей не прибавляется без конца: прохожих ' + P.walkers.length + ' (было ' + g.walkers0 + '), свободных мест ' + d.people.free.length);
  eq(V.list.length <= V.max + 9 && T.cars.length <= T.want + 8 && T.cars.length >= T.want - 3, 'машин: настоящих ' + V.list.length + ', в потоке ' + T.cars.length);
  // поток не встал: за минуту без героя на дороге почти все машины едут
  g.god = true; g.police.clear(true); g.police.off = true; if (h.car) g.leaveCar(true); const pl = place('home'); tp(pl.x - 3, pl.z - 12); for (const c of [...V.list]) V.remove(c); d.sim(90);
  const stuck = T.cars.filter(c => (c.idle || 0) > 45).length; eq(stuck <= 3, 'заторов нет: стоят дольше 45 с — ' + stuck + ' из ' + T.cars.length);
`);
await run('звук', `
  // этап 5 (группа в конце: её действия не меняют путь бота в «выносливости» и других прежних проверках): записи ElevenLabs — выстрелы, удары, крики, голоса, шум районов, огонь, сигнализация, отзвук зала
  fresh(); const snd = d.sound; const wait = ms => new Promise(r => setTimeout(r, ms));
  const need = ['amb_beach', 'amb_port', 'amb_market', 'amb_club', 'burn', 'alarm', 'garage'];
  for (let i = 0; i < 150 && !(snd.bank && need.every(k => snd.L[k])); i++) await wait(100);
  eq(!!snd.bank && need.every(k => snd.L[k]), 'дорожка коротких звуков и новые петли раскодированы: ' + need.filter(k => snd.L[k]).join(', '));
  const rec = n => snd.recs[n] || 0, r0 = {};
  for (const n of ['shot', 'smg', 'rifle', 'shotgun', 'punch', 'thud', 'swing', 'notes', 'fire', 'cop_foot', 'cop_car', 'gun_alert', 'help', 'scream_f', 'scream_m', 'explode', 'empty']) r0[n] = rec(n);
  // оружие: каждый ствол звучит своей записью (винтовка — своей, а не узи)
  const pl = place('home'); tp(pl.x - 3, pl.z - 12); g.police.off = true;
  for (const w of ['pistol', 'smg', 'rifle', 'shotgun']) { S.guns[w] = 1; S.ammo[w] = 20; h.weapon = w; h.cool = 0; g.attack({ x: 1, z: 0 }); }
  eq(['shot', 'smg', 'rifle', 'shotgun'].every(n => rec(n) > r0[n]), 'выстрелы записями: пистолет ' + (rec('shot') - r0.shot) + ', узи ' + (rec('smg') - r0.smg) + ', винтовка ' + (rec('rifle') - r0.rifle) + ', дробовик ' + (rec('shotgun') - r0.shotgun));
  S.ammo.pistol = 0; h.weapon = 'pistol'; h.cool = 0; g.attack({ x: 1, z: 0 }); eq(rec('empty') > r0.empty, 'пустой магазин — сухой щелчок записью');
  // бита по человеку — глухой удар, кулак — свой
  const v = lone(1.2); eq(!!v, 'прохожий для удара найден');
  if (v) { tp(v.p.x - 1.1, v.p.z); v.st = 'cower'; v.t = 0; v.p.moving = false; /* стоит на месте (у «wait» нужен переход, которого здесь нет) */ S.guns.bat = 1; h.weapon = 'bat'; h.cool = 0; g.attack({ x: 1, z: 0 }); d.sim(0.3); h.cool = 0; h.weapon = 'fist'; g.attack({ x: 1, z: 0 }); d.sim(0.3); }
  eq(rec('thud') > r0.thud && rec('punch') + rec('swing') > r0.punch + r0.swing, 'бита — удар записью (' + (rec('thud') - r0.thud) + '), кулак — удар или взмах (' + (rec('punch') - r0.punch + rec('swing') - r0.swing) + ')');
  // деньги с земли — касса и шелест купюр
  g.take({ kind: 'cash', val: 5 }); eq(rec('notes') > r0.notes, 'деньги с земли: шелест купюр записью');
  // крики: женщина — крик или «Помогите!», мужчина — свой; «Он с пистолетом!»
  snd.vNext = 0; snd.play('gun_alert', 1, 0); snd.play('scream', 0, 0.3); snd.vNext = 0; for (let i = 0; i < 6; i++) snd.play('scream', 1, -0.3);
  eq(rec('gun_alert') > r0.gun_alert && rec('scream_m') > r0.scream_m && rec('scream_f') + rec('help') > r0.scream_f + r0.help, '«Он с пистолетом!», мужской крик, женский крик или «Помогите!» — записями');
  // полиция: пеший полицейский рядом кричит «Стоять! Полиция!», патрульная машина у героя за рулём — в рупор
  tp(M.BEACH.x0 + 12, -30); d.sim(0.1); // на открытом пляже: между полицейским и героем ни стены, ни пальмы
  g.police.off = false; snd.vNext = 0; g.police.shoutT = 0; g.police.atLeast(1); const cop = g.police.addCop(h.x + 9, h.z, -Math.PI / 2); d.sim(0.3);
  eq(rec('cop_foot') > r0.cop_foot, 'полицейский пешком кричит записью (' + (rec('cop_foot') - r0.cop_foot) + ')');
  g.police.clear(true); for (const c of [...g.police.cops]) g.police.dismiss(c);
  const car = g.vehicles.list.find(c => !c.dead && c.tag !== 'job'); tp(car.x + 3, car.z); g.enter(); d.sim(0.2);
  const pc = g.traffic.cars.find(c => c.cop); snd.vNext = 0; g.police.shoutT = 0; g.police.atLeast(1);
  if (pc && h.car) { h.car.place(pc.x + Math.sin(pc.a) * 12, pc.z + Math.cos(pc.a) * 12, pc.a); g.cam.x = h.car.x; g.cam.z = h.car.z; g.traffic.setHot(pc, true); } d.sim(0.2);
  eq(h.mode === 'car' && rec('cop_car') > r0.cop_car, 'патрульная машина рядом — голос в рупор (' + (rec('cop_car') - r0.cop_car) + ')');
  g.police.clear(true); g.police.off = true; if (h.car) g.leaveCar(true);
  // горящая машина: вспышка, потом треск тем громче, чем ближе
  if (h.car) g.leaveCar(true); const bc = g.vehicles.list.find(c => !c.dead && c !== h.car) || g.vehicles.spawn('sedan', null, h.x + 6, h.z + 6, 0, {}); tp(bc.x + 4, bc.z); bc.burn = 6; d.sim(0.3); // рядом может не оказаться стоящей машины — тогда своя
  eq(rec('fire') > r0.fire && snd.burnK > 0.6, 'машина загорелась: вспышка записью, треск рядом ' + (snd.burnK || 0).toFixed(2));
  tp(bc.x + 60, bc.z); d.sim(0.2); eq(snd.burnK < 0.01, 'отошёл на 60 м — треска не слышно: ' + (snd.burnK || 0).toFixed(2)); bc.burn = 0; d.sim(0.1);
  // автосигнализация: воет 6 с
  snd.play('alarm', 1); await wait(900); const ag = snd.L.alarm.g.gain.value; eq(ag > 0.5, 'сигнализация воет: громкость ' + ag.toFixed(2));
  // шум районов: у пляжа — прибой и люди, в порту — порт, у рынка — рынок, у клуба — клуб
  const Z = (x, z) => d.zonesAt(x, z, {}), mk = place('market'), cl = place('club');
  const zd = Z(-190, -190), zs = { 'пляж': Z(M.BEACH.x0 + 4, 0).beach, 'порт': Z((M.PORT.x0 + M.PORT.x1) / 2, M.PORT.z0 + 20).port, 'рынок': Z(mk.x, mk.z + 3).market, 'клуб': Z(cl.x, cl.z + 3).club, 'даунтаун': zd.downtown, 'прочее в даунтауне': Math.max(zd.beach, zd.port, zd.market, zd.club) };
  eq(zs['пляж'] > 0.95 && zs['порт'] > 0.95 && zs['рынок'] > 0.95 && zs['клуб'] > 0.95 && zs['даунтаун'] > 0.95 && zs['прочее в даунтауне'] < 0.05, 'районы: ' + Object.entries(zs).map(([k, v]) => k + ' ' + v.toFixed(2)).join(', ')); // даунтаун со своим шумом — с этапа 9
  snd.ambient(0, 0.3, 'city', 0, Z(M.BEACH.x0 + 4, 0)); await wait(1800);
  const gv = k => snd.L[k] ? snd.L[k].g.gain.value : -1;
  eq(gv('amb_beach') > 0.6 && gv('amb_port') < 0.05 && gv('amb_club') < 0.05, 'на пляже днём: прибой и люди ' + gv('amb_beach').toFixed(2) + ', порт ' + gv('amb_port').toFixed(2) + ', клуб ' + gv('amb_club').toFixed(2));
  snd.ambient(1, 0, 'city', 0, Z(cl.x, cl.z + 3)); await wait(1800);
  eq(gv('amb_club') > 0.8 && gv('amb_beach') < 0.1, 'у клуба ночью: музыка из-за стен ' + gv('amb_club').toFixed(2) + ', пляж ' + gv('amb_beach').toFixed(2));
  // зал гаража: свой гул и отзвук; в городе отзвука нет
  snd.ambient(0, 0, 'garage', 0); snd.space('hall'); await wait(1200);
  eq(!!snd.rev && snd.revg.gain.value > 0.2 && gv('garage') > 0.8 && gv('amb_day') < 0.1, 'в зале гаража: отзвук ' + (snd.revg ? snd.revg.gain.value.toFixed(2) : '—') + ', гул гаража ' + gv('garage').toFixed(2) + ', город ' + gv('amb_day').toFixed(2));
  snd.space('open'); await wait(900); eq(!snd.revg || snd.revg.gain.value < 0.03, 'вышли из зала — отзвук стих');
  // голоса не наслаиваются: второй крик сразу после первого не звучит
  snd.vNext = 0; const c1 = rec('cop_foot'); snd.play('cop_foot', 1); snd.play('cop_foot', 1); eq(rec('cop_foot') - c1 === 1, 'два голоса подряд — звучит один');
  g.police.off = false;
`);

// этап 6: город как на концептах — улицы, рынок, пляж, птицы, буи, катер, ночь у клуба, низкое солнце к закату
await run('город', `
  for (let i = 0; i < 240 && !(d.dress.on && d.birds.on); i++) await new Promise(r => setTimeout(r, 500));
  fresh(); g.god = true; g.police.off = true; g.police.clear(true);
  const cnt = d.dress.counts(); eq(d.dress.on && cnt.planter >= 300 && cnt.scooter >= 40 && cnt.fruit >= 10 && cnt.surf >= 4, 'на улицах вазонов ' + cnt.planter + ', мотороллеров ' + cnt.scooter + ', ящиков фруктов ' + cnt.fruit + ', досок ' + cnt.surf + (d.dress.on ? ', модели пришли' : ' — МОДЕЛИ НЕ ПРИШЛИ'));
  const where = {}; for (const [k, T] of Object.entries(d.dress.table)) for (const o of T.list()) { const v = M.surface(o.x, o.z); where[k + ' ' + v] = (where[k + ' ' + v] || 0) + 1; }
  eq(!Object.keys(where).some(k => / (road|water)$/.test(k)), 'ничего не стоит на дороге и в воде: ' + Object.entries(where).map(([k, v]) => k + ' ' + v).join(', '));
  // машины выезжают со стоянок: прямо перед ними (до 12 м, в полосе 1,4 м) нет вазонов и мотороллеров
  const blockers = [...d.dress.table.planter.list(), ...d.dress.table.scooter.list()]; let inWay = 0;
  for (const sp of g.vehicles.spots) { const fx = Math.sin(sp.a), fz = Math.cos(sp.a); for (const o of blockers) { const dx = o.x - sp.x, dz = o.z - sp.z, t = dx * fx + dz * fz, l = dx * fz - dz * fx; if (t > 2 && t < 12 && Math.abs(l) < 1.4) inWay++; } }
  eq(inWay === 0 && g.dressPruned > 0, 'перед стоянками свободно (на пути ' + inWay + '; убрано при сборке ' + g.dressPruned + ')');
  // рынок: под гирляндами флажков — ящики фруктов у прилавков, голуби на улочке
  const B = g.birds, L = B.lane; eq(B.on && !!L && B.pg.length >= 12 && B.gs.length >= 12 && B.pel.length >= 5, 'птицы: голубей ' + B.pg.length + ', чаек ' + B.gs.length + ', пеликанов ' + B.pel.length);
  { const hm = place('home'); tp(hm.x, hm.z); g.forceNight = 0; d.sim(240); } const off = B.pg.filter(b => b.st === 'ground' && !(b.x >= L.x0 && b.x <= L.x1 && Math.abs(b.z - L.z) < 2.5)).length;
  eq(off === 0, 'голуби и через 4 минуты клюют на рыночной улочке (ушли с неё ' + off + ' из ' + B.pg.length + ')');
  g.forceNight = 0; d.sim(0.4); const pf = B.pelicansFlying; g.forceNight = 1; d.sim(0.4); const pn = B.pelicansFlying; g.forceNight = 0; d.sim(0.2);
  eq(pf >= 3 && pn === 0, 'пеликаны днём летают клином (' + pf + '), ночью сидят на пирсе (в воздухе ' + pn + ')');
  d.sim(9); const pg = B.pg.find(b => b.st === 'ground'), s0 = B.scares;
  if (pg) { tp(pg.x + 1, pg.z); d.sim(0.4); } eq(!!pg && B.scares > s0 && B.pigeonsUp > 0, 'герой подошёл — голуби вспархивают: в воздухе ' + B.pigeonsUp);
  d.sim(12); const pg2 = B.pg.find(b => b.st === 'ground'); let up2 = -1;
  let n0 = 0; if (pg2) { tp(pg2.x + 14, pg2.z, -Math.PI / 2); S.guns.pistol = 1; S.ammo.pistol = 20; h.cycle(S, 1, 'pistol'); d.sim(0.2); n0 = B.pg.filter(b => b.st === 'ground' && Math.hypot(b.x - h.x, b.z - h.z) < 29).length; const u0 = B.pigeonsUp; h.cool = 0; g.attack({ x: 0, z: 1 }); d.sim(0.3); up2 = B.pigeonsUp - u0; }
  eq(n0 > 0 && up2 >= n0, 'выстрел в 14 м — взлетели все голуби в 30 м: ' + up2 + ' из ' + n0);
  // вода: буи и катера — на воде; четыре катера, один — в заливе между островами (концепт 06)
  const bs = g.buoys.list.filter(q => M.surface(q.x, q.z) === 'water').length; eq(g.buoys.list.length >= 20 && bs === g.buoys.list.length, 'буёв ' + g.buoys.list.length + ', на воде ' + bs);
  d.sim(3); const bt = g.boats.list.map(q => M.surface(q.m.position.x, q.m.position.z)); eq(bt.length >= 4 && bt.every(v => v === 'water'), 'катеров ' + bt.length + ', все на воде');
  // люди: на пляже и у отеля вдвое больше; очередь у клуба — только вечером
  const bw = g.peds.walkers.filter(w => w.path.beach).length, busy = g.peds.walkers.filter(w => w.path.busy).length, sand = g.peds.statics.filter(p => M.surface(p.x, p.z) === 'sand').length;
  eq(bw >= 30 && busy >= 15 && sand >= 40, 'на пляже гуляют ' + bw + ', отдыхают на песке ' + sand + ', у отеля и на бульварах ' + busy);
  const nc = g.peds.statics.filter(p => p.night); g.forceNight = 0; d.sim(0.3); const dayV = nc.filter(p => p.vis).length; g.forceNight = 1; d.sim(0.3); const nightV = nc.filter(p => p.vis).length;
  eq(nc.length >= 10 && dayV === 0 && nightV === nc.length, 'у «Фламинго»: днём никого (' + dayV + '), ночью очередь и охранник (' + nightV + ' из ' + nc.length + ')');
  // солнце: днём 34°, к закату опускается до 11° — тени длиннее
  const el = n => { d.engine.setNight(n); return Math.asin(d.engine.sunDir.y) * 180 / Math.PI; }, e0 = el(0), e5 = el(0.5); g.forceNight = null; d.sim(0.2);
  eq(Math.abs(e0 - 34) < 1 && Math.abs(e5 - 11) < 1, 'высота солнца: днём ' + e0.toFixed(1) + '°, на закате ' + e5.toFixed(1) + '°');
  g.police.off = false;
`);

// этап 7: залы — налёт внутри ювелирного, банка и казино
await run('залы', `
  for (let i = 0; i < 240 && !d.G.modelsDone; i++) await new Promise(r => setTimeout(r, 500));
  fresh(); g.god = true; g.police.off = true; g.police.clear(true); S.robbed = {}; S.money = 0;
  const Hs = g.halls, cutOn = () => d.U.uCutB.value.z > d.U.uCutB.value.x;
  eq(Hs.list.length === 3 && Hs.list.every(H => H.D > 8 && H.s1 - H.s0 > 12), 'залов три: ' + Hs.list.map(H => H.id + ' ' + (H.s1 - H.s0).toFixed(0) + '×' + H.D.toFixed(0) + ' м').join(', '));
  // место рядом с добычей, где герой не упирается в мебель
  const near = (o) => { const H = Hs.cur; for (const r of [0.95, 1.15]) for (let k = 0; k < 12; k++) { const a = k / 12 * Math.PI * 2, t = { x: o.x + Math.cos(a) * r, z: o.z + Math.sin(a) * r }; if (!Hs.inside(t.x, t.z, H, -0.3)) continue; const q = { x: t.x, z: t.z }; if (!M.pushOut(q, 0.36)) return t; } return null; };
  const take = (o, sec) => { const t = near(o); if (!t) return 'нет места'; tp(t.x, t.z); d.sim(0.05); g.hud(0.05); g.use(); d.sim(sec); return o.st; };
  const arm = () => { S.guns.pistol = 1; S.ammo.pistol = 40; h.cycle(S, 1, 'pistol'); };
  // ювелирный: круг у двери — дом раскрывается, внутри стены, витрины, кассирша
  const calls = [], cr0 = g.police.crime.bind(g.police); g.police.crime = (k, x, z, f) => { calls.push(k); return cr0(k, x, z, f); };
  arm(); const pj = place('jewel'); tp(pj.x, pj.z); g.hud(0.1); g.use(); d.sim(0.1);
  const J = Hs.cur, rb = g.places.rob;
  eq(!!J && J.id === 'jewel' && !!rb && rb.hall === J && cutOn(), 'налёт на ювелирный открыл зал: дом не рисуется (срез ' + (cutOn() ? 'включён' : 'выключен') + ')');
  const bodyGone = !M.colliders.rects.includes(J.body), cols = J.cols.length;
  eq(bodyGone && cols >= 12 && J.loot.filter(o => o.kind === 'case').length === 6, 'стены дома убраны, у зала препятствий ' + cols + ', витрин ' + J.loot.filter(o => o.kind === 'case').length);
  const cash = J.people.find(p => p.role === 'cashier'); d.sim(0.3);
  eq(!!cash && cash.look.cast === 'cashier' && !!d.MODELS['pd-cashier'] && cash.act === 'hands', 'кассирша за стойкой (модель ' + (d.MODELS['pd-cashier'] ? 'pd-cashier' : 'нет') + ') подняла руки');
  // в дверь проходит человек: идём внутрь
  { const w = J.W(0, -1.2); tp(w[0], w[1]); const ix = -J.n.x, iz = -J.n.z; d.G.fixedDt = 0; g.auto = () => ({ thr: 0, steer: 0, hand: false, abs: null, mx: ix, mz: iz, mag: 1, fire: false, run: false }); d.sim(1.6); g.auto = null; }
  eq(Hs.inside(h.x, h.z, J, -0.3) && rb.in, 'герой вошёл в дверь: ' + J.loc(h.x, h.z).map(v => v.toFixed(1)).join(', ') + ' (вдоль фасада, вглубь)');
  d.sim(1.5); eq(rb.called && Hs.alarmOn && calls.includes('rob3'), 'сработала сигнализация: лампа мигает, полиция вызвана (' + calls.filter(k => k === 'rob3').length + ')'); g.police.crime = cr0;
  // витрина: «дело» — стекло вдребезги и украшения в сумку
  const cases = J.loot.filter(o => o.kind === 'case'), c0 = cases[0]; const st0 = take(c0, 1.2);
  eq(st0 === 'empty' && rb.got === c0.val && rb.got > 0, 'витрина: разбил и взял — в сумке $' + rb.got);
  // выстрел по витрине издали бьёт стекло
  { const c1 = cases[1], w = J.W(J.loc(c1.x, c1.z)[0], J.loc(c1.x, c1.z)[1] - 3.2); tp(w[0], w[1]); d.sim(0.05); h.cool = 0; const dx = c1.x - h.x, dz = c1.z - h.z, l = Math.hypot(dx, dz); g.attack({ x: dx / l, z: dz / l }); d.sim(0.1); eq(c1.st === 'open', 'выстрел по витрине разбил стекло (' + c1.st + ')'); }
  for (const c of cases.slice(1)) take(c, 1.0);
  eq(cases.every(c => c.st === 'empty'), 'все шесть витрин пусты');
  // сейф: взлом, потом в сумку
  const sf = J.loot.find(o => o.kind === 'safe'), got0 = rb.got; take(sf, 4.8); d.sim(1.0);
  eq(sf.st === 'empty' && rb.got === got0 + sf.val && Hs.left(J) === 0, 'сейф взломан и пуст; в сумке $' + rb.got + ' из $' + rb.total);
  // полиция знает, где герой, пока воет сигнализация
  eq(g.police.time < g.police.pinT, 'пока внутри и воет сигнализация, полиция не теряет героя');
  // уходим за дверь: налёт кончен, деньги наши
  { const w = J.W(0, 1.2); tp(w[0], w[1]); const ox = J.n.x, oz = J.n.z; g.auto = () => ({ thr: 0, steer: 0, hand: false, abs: null, mx: ox, mz: oz, mag: 1, fire: false, run: false }); d.sim(1.8); g.auto = null; }
  eq(!g.places.rob && S.money === rb.got && S.robbed.jewel != null, 'вышел за дверь с добычей: налёт кончен, на руках $' + S.money);
  eq(!!Hs.cur, 'у двери зал ещё открыт');
  tp(pj.x + J.n.x * 26, pj.z + J.n.z * 26); d.sim(0.3);
  eq(!Hs.cur && !cutOn() && M.colliders.rects.includes(J.body), 'отошёл на 26 м — дом встал на место, его стены снова препятствие');
  // банк: хранилище — взлом, дверь открывается, внутри пачки денег
  g.police.clear(true); arm(); const pb = place('bank'); tp(pb.x, pb.z); g.hud(0.1); g.use(); d.sim(0.1);
  const B = Hs.cur, vt = B && B.loot.find(o => o.kind === 'vault'), packs = B ? B.loot.filter(o => o.kind === 'cash') : [];
  eq(!!B && B.id === 'bank' && !!vt && packs.length === 3 && packs.every(o => o.locked === vt), 'банк: хранилище и три пачки за его дверью');
  eq(packs.every(o => Hs.near(o.x, o.z) !== o), 'пока хранилище заперто, деньги не взять');
  take(vt, 6.4); d.sim(1.6);
  eq(vt.st === 'empty' && B.vaultOpen >= 1 && !B.vaultCol, 'хранилище взломано: дверь открыта (' + (B.vaultOpen || 0).toFixed(2) + '), проход свободен');
  for (const o of packs) take(o, 1.0);
  for (const o of B.loot.filter(o => o.kind === 'drawer')) take(o, 1.0);
  eq(Hs.left(B) === 0 && g.places.rob.got === g.places.rob.total, 'банк пуст: в сумке $' + g.places.rob.got);
  g.places.endRob(true); Hs.close();
  // казино: касса, фишки, сейф; гости приседают
  g.police.clear(true); arm(); const pc = place('casino'); tp(pc.x, pc.z); g.hud(0.1); g.use(); d.sim(0.4);
  const K = Hs.cur, guests = K ? K.people.filter(p => p.role === 'guest') : [];
  eq(!!K && K.id === 'casino' && (K.models.slot ? K.models.slot.count : 0) >= 4 && guests.length >= 2 && guests.every(p => p.act === 'cower'), 'казино: автоматов ' + (K && K.models.slot ? K.models.slot.count : 0) + ', гости присели (' + guests.length + ')');
  for (const o of K.loot) take(o, o.kind === 'safe' ? 5.6 : 1.0);
  eq(Hs.left(K) === 0, 'касса, фишки и сейф казино взяты: $' + g.places.rob.got);
  g.places.endRob(true);
  // в дверь не въехать: машина упирается в косяки
  { const car = g.vehicles.list.find(c => !c.dead && c.kind !== 'bus'); const w = K.W(0, -3.2); car.place(w[0], w[1], Math.atan2(-K.n.x, -K.n.z)); tp(w[0] + K.t.x * 2, w[1] + K.t.z * 2); g.enter(); drive(1); d.sim(3); drive(0); const inCar = h.car === car;
    eq(inCar && !Hs.inside(car.x, car.z, K, -0.5), 'в дверь зала машина не проходит: перед фасадом ' + (-K.loc(car.x, car.z)[1]).toFixed(1) + ' м'); g.leaveCar(true); }
  // полицейский снаружи идёт к двери, а не в стену
  { const w = K.W(K.s0 + 2.5, -2.0), wi = K.W(K.s0 + 3, 4); tp(wi[0], wi[1]); const r = Hs.route({ x: w[0], z: w[1] }, h); const out = K.W(0, -1.6);
    eq(!!r && Math.hypot(r[0] - out[0], r[1] - out[1]) < 0.01, 'полицейский снаружи идёт к двери зала'); }
  tp(pc.x + 30, pc.z); d.sim(0.3); eq(!Hs.cur && !cutOn(), 'казино закрылось за спиной');
  S.robbed = {}; g.police.off = false;
`);

await run('вода', `
  // этап 8: катер и гидроцикл у причалов, вода и мосты, плавание, полиция на воде, сохранения
  fresh(); g.police.off = true; g.god = true; const F = g.fleet, B = M.BEACH;
  const abs = (x, z, mag = 1) => { g.auto = () => ({ thr: 0, steer: 0, hand: false, abs: { x, z, mag }, mx: 0, mz: 0, mag: 0, fire: false, run: false }); };
  const keys = (thr, steer = 0, hand = false) => { g.auto = () => ({ thr, steer, hand, abs: null, mx: 0, mz: 0, mag: 0, fire: false, run: false }); };
  const side = (b, k = 0.6) => [b.x + Math.cos(b.a) * (b.wid / 2 + k), b.z - Math.sin(b.a) * (b.wid / 2 + k)];
  const hullWet = b => b.hull(b.x, b.z, b.a).every(([x, z]) => M.seaAt(x, z) && !M.inPillar(x, z));
  const by = p => F.list.filter(b => b.home.place === p);
  eq(by('marina').length === 3 && by('pier').length === 1 && by('port').length === 1 && by('marina').filter(b => b.kind === 'speed').length === 2, 'у причалов ' + F.list.length + ' лодок: в марине ' + by('marina').map(b => b.kind).join('+') + ', у пирса ' + by('pier').map(b => b.kind) + ', в порту ' + by('port').map(b => b.kind));
  eq(F.list.every(hullWet), 'все лодки на воде: корпус не задевает берег, причал и опоры');
  // с причала сесть можно у каждой: с суши в пределах двух метров от борта
  const reach = F.list.map(b => { for (let r = 0.4; r < 2.0; r += 0.2) for (let k = 0; k < 48; k++) { const a = k / 48 * 6.283, x = b.x + Math.sin(a) * (b.wid / 2 + r), z = b.z + Math.cos(a) * (b.wid / 2 + r); if (M.seaAt(x, z) || M.surface(x, z) === 'water') continue; const q = { x, z }; M.pushOut(q, 0.34); if (Math.hypot(q.x - x, q.z - z) < 0.05 && F.near(x, z) === b) return true; } return false; });
  eq(reach.every(Boolean), 'к каждой лодке можно подойти по причалу и сесть: ' + reach.map(v => v ? 'да' : 'нет').join(' '));
  // марина: сесть в катер, газ
  const bt = by('marina').find(b => b.kind === 'speed'); { const [x, z] = side(bt); tp(x, z); } g.hud(0.1);
  eq(F.near(h.x, h.z) === bt && d.ui.el('hint').textContent.includes('катер'), 'у борта подсказка: ' + d.ui.el('hint').textContent);
  g.enter(); d.sim(0.1); eq(h.mode === 'boat' && h.boat === bt && !h.p.vis && !!g.rider && bt.driver === 'player' && !h.foot, 'сел в катер: герой за штурвалом');
  { let dry = 0; keys(1); for (let i = 0; i < 12; i++) { d.sim(0.5); if (!hullWet(bt)) dry++; } eq(bt.speed * 3.6 > 60 && dry === 0, 'полный газ 6 с — ' + Math.round(bt.speed * 3.6) + ' км/ч, корпус всё время в воде'); }
  // под мостом: проходит между опорами, выше низа пролёта корпус прячется
  { const S1 = M.BRIDGES.find(q => q.id === 'sunsetE'); bt.x = 196; bt.z = S1.z - 30; bt.a = 0; bt.vx = 0; bt.vz = 12; bt.sync(); let under = false; abs(0, 1); for (let i = 0; i < 16; i++) { d.sim(0.25); if (bt.under) under = bt.clip[1].constant < 1e5; }
    eq(bt.z > S1.z + S1.half + 2 && under && bt.hp === bt.S.hp, 'прошёл под мостом Заката: срез корпуса под пролётом включался, ни царапины'); }
  { const P0 = M.pillars()[0], cx = (P0.x0 + P0.x1) / 2; eq(M.pillars().length >= 15 && F.list[0].free(cx, P0.z0 - 6, 0, []) && !F.list[0].free(cx, (P0.z0 + P0.z1) / 2, 0, []), 'опор мостов в воде ' + M.pillars().length + ': рядом с опорой — вода, сквозь опору не пройти'); }
  // в берег на полном ходу: удар, вмятина, корпус не в берегу
  { bt.x = 140; bt.z = 20; bt.a = -Math.PI / 2; bt.vx = 0; bt.vz = 0; bt.sync(); const hp0 = bt.hp; keys(1); d.sim(4); keys(0); d.sim(0.5);
    eq(bt.hp < hp0 && hullWet(bt) && bt.x > M.STAR.x1 && bt.speed < 1, 'с разгона в берег Фламинго: удар, прочность ' + Math.round(hp0) + ' → ' + Math.round(bt.hp) + ', на берег не выехал'); }
  // назад и разворот «стиком»: упёрся носом — сдаёт назад и уходит
  { abs(1, 0); d.sim(7); eq(bt.x > M.STAR.x1 + 12 && Math.cos(bt.a - Math.PI / 2) > 0.7, 'стик от берега: сдал назад, развернулся и ушёл на ' + (bt.x - M.STAR.x1).toFixed(0) + ' м'); }
  // выйти на открытой воде — плывёт; к лодке из воды — снова за штурвал
  keys(-1); d.sim(2); keys(0); d.sim(3); g.enter(); d.sim(0.1); eq(h.mode === 'foot' && h.swim && M.seaAt(h.x, h.z) && h.p.act === 'swim', 'вышел на открытой воде — плывёт рядом с катером');
  g.hud(0.1); eq(F.near(h.x, h.z) === bt && d.ui.el('hint').textContent.includes('забраться'), 'из воды подсказка: ' + d.ui.el('hint').textContent); g.enter(); d.sim(0.1); eq(h.mode === 'boat' && !h.swim, 'забрался в катер прямо из воды');
  g.leaveBoat(true); d.sim(0.1);
  // плывёт медленно, бегом — быстрее; к берегу — вылезает (через перила набережной)
  { h.stopSwim(); h.startSwim(165, 0, 0); const x0 = h.x, z0 = h.z; walk(0, 1); d.sim(3); const v1 = Math.hypot(h.x - x0, h.z - z0) / 3; const x1 = h.x, z1 = h.z; walk(0, 1, true); d.sim(3); const v2 = Math.hypot(h.x - x1, h.z - z1) / 3; eq(h.swim && v1 > 1.2 && v1 < 2.0 && v2 > v1 + 0.4 && v2 < 2.8, 'плывёт ' + v1.toFixed(1) + ' м/с, саженками ' + v2.toFixed(1) + ' м/с'); }
  { h.stopSwim(); h.startSwim(M.EAST.x0 - 4, -120, Math.PI / 2); walk(1, 0, true); let t = 0; while (h.swim && t < 6) { d.sim(0.25); t += 0.25; } eq(!h.swim && !M.seaAt(h.x, h.z) && M.surface(h.x, h.z) !== 'water', 'к набережной Бич-Айленда — вылез на берег за ' + t.toFixed(1) + ' с'); }
  // с пальца марины — прыжок в воду (у пальцев перил нет)
  { const fg = M.LANDS.filter(l => l.id === 'marina').find(l => l.z1 - l.z0 > l.x1 - l.x0); tp(fg.x1 - 0.5, (fg.z0 + fg.z1) / 2 + 5); walk(1, 0); d.sim(1.5); eq(h.swim && h.x > fg.x1, 'с причала марины — прыгнул в воду'); }
  // стрелять в воде нельзя, с катера — можно
  { S.guns.pistol = 1; S.ammo.pistol = 30; h.cycle(S, 1, 'pistol'); const a0 = S.ammo.pistol; g.auto = () => ({ thr: 0, steer: 0, hand: false, abs: null, mx: 0, mz: 0, mag: 0, fire: true, run: false }); d.sim(1); eq(S.ammo.pistol === a0 && h.swim, 'в воде руки заняты — не стреляет');
    g.auto = null; const b2 = F.list.find(b => b.kind === 'jetski' && b.home.place === 'pier'); { const [x, z] = side(b2, 0.5); tp(x, z); } const P = M.LANDS.find(l => l.id === 'pier'); if (M.seaAt(h.x, h.z)) h.place(b2.x, P.z1 - 0.7, 0); g.enter(); d.sim(0.1);
    eq(h.boat === b2, 'с пирса — на гидроцикл'); d.input.mouse.down = true; d.input.mouse.used = true; d.input.mouse.at = performance.now(); d.sim(1.2); d.input.mouse.down = false; eq(S.ammo.pistol < a0, 'с гидроцикла стреляет: патронов ' + a0 + ' → ' + S.ammo.pistol);
    keys(1); d.sim(3); keys(0); d.sim(4); g.enter(); d.sim(0.1); }
  // лодка утонула — герой в воде; лодка вернулась к причалу
  { const b3 = by('port')[0]; const [x, z] = side(b3, 0.5); tp(x, z); if (M.seaAt(h.x, h.z)) h.place(M.DOCK.x0 + 0.5, b3.z, 0); g.enter(); d.sim(0.1); const ok0 = h.boat === b3; b3.x = b3.home.x - 4; b3.z = M.PORT.z1 + 40; b3.sync(); d.sim(0.1); b3.hurt(1e3); d.sim(0.2);
    eq(ok0 && h.swim && b3.dead, 'катер потоплен — герой прыгнул в воду'); tp(b3.home.x + 60, b3.home.z - 60); d.sim(8); eq(!b3.dead && Math.hypot(b3.x - b3.home.x, b3.z - b3.home.z) < 0.5, 'потопленный катер снова у причала в порту'); }
  // полиция на воде: катера береговой охраны, погоня, стрельба и таран
  { fresh(); g.god = true; g.police.off = false; const b4 = by('marina').find(b => b.kind === 'speed'); b4.x = 165; b4.z = -20; b4.a = 0; b4.sync(); { const [x, z] = side(b4); h.stopSwim(); h.startSwim(x, z, 0); } g.enter(); d.sim(0.1);
    g.police.atLeast(3); keys(0.5, 0.25); let seen = false, near = 1e9; for (let i = 0; i < 70 && !(F.stats.shots && F.stats.rams); i++) { d.sim(0.5); seen = seen || g.police.seen; for (const c of F.cops) near = Math.min(near, Math.hypot(c.x - b4.x, c.z - b4.z)); }
    const c0 = F.cops[0];
    eq(F.cops.length >= 1 && F.cops.length <= 2 && F.stats.copBoats >= 1, 'на трёх звёздах — полицейские катера: ' + F.cops.length + ' (вызвано ' + F.stats.copBoats + ')');
    eq(!!c0 && c0.cop && !!c0.bar && !!c0.crew && (!c0.model || (c0.model.userData.id === 'bt-police' ? c0.model.material.customProgramCacheKey() !== 'propTexPolice' : c0.model.material.customProgramCacheKey() === 'propTexPolice')), 'у полицейского катера мигалка, полицейский за штурвалом, корпус в цветах береговой охраны' + (c0 && c0.model ? ' (модель ' + c0.model.userData.id + ')' : '')); // своя модель — с этапа 9
    eq(near < 12 && seen && (F.stats.shots > 0 || F.stats.rams > 0), 'катера догнали (ближе ' + near.toFixed(0) + ' м): выстрелов ' + F.stats.shots + ', таранов ' + F.stats.rams + ', прочность катера ' + Math.round(b4.hp));
    g.police.clear(true); keys(0); d.sim(6); eq(F.cops.length <= 2 && F.cops.every(c => c.st), 'розыск снят — катера уходят'); d.sim(30); eq(F.cops.length === 0, 'катера полиции ушли за кадр'); }
  // пловца на двух звёздах подбирают из воды
  { fresh(); g.god = true; g.police.off = false; h.startSwim(150, 40, 0); g.police.atLeast(2); walk(0, 0); let t = 0; while (d.G.state !== 'dead' && t < 60) { d.sim(0.5); t += 0.5; } eq(d.G.state === 'dead' && g.deadKind === 'busted', 'пловца на двух звёздах вытащили из воды за ' + t + ' с'); d.sim(5); }
  // новая игра — лодки у причалов, полиции на воде нет; старое сохранение «сюжет пройден» остаётся пройденным
  fresh(); eq(F.cops.length === 0 && F.list.every(b => !b.driver && !b.dead && Math.hypot(b.x - b.home.x, b.z - b.home.z) < 0.5), 'новая игра: все лодки у причалов');
  { const raw = JSON.parse(localStorage.getItem('palmrush.v1')); const old = { ...raw, mission: 7 }; delete old.story; localStorage.setItem('palmrush.v1', JSON.stringify(old)); d.start(false); const m8 = S.mission; S.mission = 0; S.story = 20; d.save();
    eq(m8 === 18, 'сохранение до этапа 8 с пройденным сюжетом (7 дел) — теперь ' + m8 + ' из 20: прежние дела пройдены, новые 19-е и 20-е впереди'); } // этап 10: сюжет из двадцати дел
  g.police.off = false; g.auto = null;
`);

await run('полиция и жители', `
  // этап 9: модели, сумка Рико, банды, охрана залов, вертолёт, заслоны и шипы, спецназ, укрытия, смена машины, жители, скорая, звуки
  fresh(); const P = g.police, snd = d.sound, pl = n => snd.plays[n] || 0, MAN = d.MODELS;
  eq(['pd-thug1', 'pd-thug2', 'pd-guard', 'pd-teller', 'bt-police', 'pp-bag'].every(id => MAN[id]), 'модели этапа 9 в манифесте: громилы, охранник, кассир банка, полицейский катер, сумка');
  eq(h.p.look.bag === 'shoulder', 'у Рико сумка через плечо');
  if (d.people.sbag) { d.people.draw(h.x, h.z, 40); const on = d.people.sbag.mesh.visible && d.people.sbag.strap.visible; eq(on, 'сумка видна на герое (с ремнём)'); } else eq(!d.people.folk, 'сумка — модель, если люди — модели');
  // банды
  const GG = g.gangs.list, cob = g.gangs.of('cobra'), sha = g.gangs.of('shark');
  eq(GG.length === 2 && GG.every(G => G.groups.length === 3 && G.members.length === 9), 'две банды по три кучки, по 9 человек');
  eq(cob.groups.every(q => M.districtAt(q.x, q.z) === 'Старый рынок') && sha.groups.every(q => M.districtAt(q.x, q.z) === 'Доки'), '«Кобры» стоят на Старом рынке, «Акулы» — в Доках');
  eq(cob.members[0].p.look.cast === 'thug1' && sha.members[0].p.look.cast === 'thug2' && cob.members.slice(1, 3).every(a => a.p.look.top === 0x8fdc3a), 'главари — свои модели, остальные — в цветах банды');
  { const q = cob.groups[0]; tp(q.x + 6.5, q.z); const w0 = pl('gang1_a'); d.sim(0.4); eq(pl('gang1_a') > w0 && cob.groups[0].members.every(a => a.watch), 'подошёл к «Кобрам» — окликнули («Эй! Это район Кобр!») и смотрят на него'); }
  { const q = cob.groups[0]; g.god = false; h.health = 100; h.armor = 0; tp(q.x + 2.6, q.z); const b0 = pl('gang1_b'); d.sim(4); eq(cob.hostile && pl('gang1_b') > b0, 'торчит рядом — напали: ' + cob.why); d.sim(4); eq(h.health < 100, 'бьют и стреляют: здоровье ' + h.health.toFixed(0)); h.health = 100; g.god = true; }
  { const n0 = g.pickups.list.filter(i => i.kind === 'cash').length; for (const a of cob.groups[0].members) g.foes.hurt(a, 999, h.x, h.z, 'shot'); eq(cob.groups[0].members.every(a => a.st === 'down') && g.pickups.list.filter(i => i.kind === 'cash').length > n0, 'кучка повержена — выпали деньги'); }
  { const q = cob.groups[0]; tp(q.x + 230, q.z - 60); d.sim(16); eq(!cob.hostile && cob.members.every(a => !a.hostile), 'ушёл далеко — «Кобры» успокоились'); d.sim(46); eq(cob.groups[0].members.every(a => a.st === 'idle' && a.p.vis), 'убитые снова стоят на своём месте'); }
  { const q = sha.groups[1]; tp(q.x + 9, q.z); S.guns.pistol = 1; S.ammo.pistol = 30; g.cycle(1, 'pistol'); h.cool = 0; g.attack({ x: 0, z: 1 }); d.sim(0.2); eq(sha.hostile && sha.why === 'shots', 'выстрел рядом с «Акулами» — напали'); for (const G of GG) { G.hostile = false; for (const a of G.members) a.hostile = false; } tp(q.x + 200, q.z); d.sim(0.5); }
  // охрана залов, кассиры банка
  { const bk = g.halls.byId.bank; g.halls.open(bk, 6000); const tel = bk.people.filter(p => p.role === 'teller'), gu = bk.guards || []; eq(tel.length === 2 && tel.every(p => p.look.cast === 'teller') && gu.length === 2 && gu.every(a => a.p.look.cast === 'guard'), 'банк: кассиры — своя модель (' + tel.length + '), охранников ' + gu.length); g.halls.close(); }
  { fresh(); g.god = false; h.health = 100; h.armor = 0; S.guns.pistol = 1; S.ammo.pistol = 30; g.cycle(1, 'pistol'); const jp = place('jewel'); tp(jp.x, jp.z); g.hud(0.1); g.use(); const H = g.halls.cur, gd = H && H.guards[0]; eq(!!gd && !gd.hostile, 'ювелирный: у двери охранник, пока спокоен');
    const iw = H.W(0.5, 2.6); h.place(iw[0], iw[1], 0); d.sim(2.5); eq(gd.hostile && (gd.p.act === 'aim' || gd.p.wpn === 'pistol'), 'тревога — охранник достал пистолет' + (gd.tac ? ' (' + (gd.tac.st || 'стоит') + ')' : ''));
    const h0 = h.health, s0 = pl('shot'); d.sim(5); eq(h.health < h0 || pl('shot') >= s0 + 2, 'охранник стреляет: выстрелов ' + (pl('shot') - s0) + ', здоровье ' + h0.toFixed(0) + ' → ' + h.health.toFixed(0)); h.health = 100;
    const pk = g.pickups.list.length; g.foes.hurt(gd, 999, h.x, h.z, 'shot'); d.sim(0.2); eq(gd.st === 'down' && g.pickups.list.length > pk, 'охранник убит — выпал пистолет'); g.places.endRob(false); g.halls.close(); }
  // вертолёт: прилетает на четырёх звёздах, находит пятном, в укрытии не видит, сбивается
  fresh(); g.god = true; tp(M.BEACH.x0 + 12, 30); P.atLeast(4); const HL = g.heli; let tt = 0; while (tt < 30 && !HL.sees) { d.sim(0.5); tt += 0.5; }
  eq(HL.on && HL.st === 'track' && HL.sees, 'вертолёт прилетел и нашёл героя пятном за ' + tt.toFixed(1) + ' с (на экране в ' + Math.hypot(HL.seenAt().x - h.x, HL.seenAt().z - h.z).toFixed(0) + ' м)');
  eq(HL.beam.visible && HL.spotM.visible && Math.hypot(HL.sx - h.x, HL.sz - h.z) < 5, 'луч прожектора и пятно на герое');
  { const B = M.BRIDGES.find(q => q.id === 'sunsetW'), bt = g.fleet.list.find(o => o.kind === 'speed'); tp(bt.x + Math.cos(bt.a) * (bt.wid / 2 + 0.6), bt.z - Math.sin(bt.a) * (bt.wid / 2 + 0.6)); g.enter(); bt.x = (B.x0 + B.x1) / 2 + 3; bt.z = B.z; bt.vx = bt.vz = 0; bt.a = Math.PI / 2; bt.sync(); d.sim(3);
    eq(h.mode === 'boat' && g.cover && g.cover.name === 'под мостом' && !HL.sees && !g.heliSees, 'под мостом на катере — вертолёт не видит (' + (g.cover ? g.cover.name : '—') + ')'); g.leaveBoat(true); tp(M.BEACH.x0 + 12, 30); d.sim(0.3); }
  { const n0 = HL.stats.downed; g.heliHit(9999); eq(HL.st === 'crash', 'вертолёт подбит — падает'); let t2 = 0; while (HL.on && t2 < 12) { d.sim(0.25); t2 += 0.25; } eq(!HL.on && HL.stats.downed === n0 + 1, 'упал и взорвался за ' + t2.toFixed(1) + ' с'); }
  { HL.cool = 0; P.atLeast(5); let t3 = 0; while (t3 < 40 && HL.stats.shots < 1) { d.sim(0.5); t3 += 0.5; } eq(HL.stats.shots >= 1, 'пять звёзд — снайпер с вертолёта стреляет (' + HL.stats.shots + ' за ' + t3.toFixed(0) + ' с)'); }
  // спецназ на пяти звёздах
  { let t4 = 0; while (t4 < 50 && !P.cops.some(a => a.swat)) { d.sim(0.5); t4 += 0.5; } const sw = P.cops.filter(a => a.swat);
    eq(sw.length === 4 && sw.every(a => a.hp === 90 && a.p.look.top === 0x23262e) && P.stats9.swat >= 1, 'спецназ: чёрный фургон, четверо в чёрном (прочность 90) за ' + t4.toFixed(0) + ' с' + (sw.length === 4 ? '' : ' [фургоны: ' + g.traffic.cars.filter(c => c.swat).map(c => Math.hypot(c.x - h.x, c.z - h.z).toFixed(0) + ' м, v ' + c.v.toFixed(1) + ', out ' + (c.out || 0) + ', hot ' + c.hot).join('; ') + '; выезжал ' + P.stats9.swat + ', звёзд ' + P.stars + ', герой ' + h.mode + ' ' + h.x.toFixed(0) + ',' + h.z.toFixed(0) + ']')); }
  // заслон на мосту через залив и шипы
  fresh(); g.god = true; { const B = M.BRIDGES.find(q => q.id === 'bay'), c = g.vehicles.spawn('sport', null, B.x0 - 120, B.z, Math.PI / 2, {}); h.place(c.x - 0.5, c.z + 2); d.sim(0.05); g.enter(); d.sim(1.2);
    c.hurt = () => {}; for (const q of [...g.traffic.cars]) if (q.cop) g.traffic.removeCar(q); P.spawnT = 999; // для проверки: машина не горит, патрули не таранят сзади
    P.atLeast(3); P.spawnT = 999; let t5 = 0; /* газ до упора и руль держит середину моста: без руля машину порой уводило к перилам, и она не доезжала до шипов (этап 12) */
    g.auto = () => ({ thr: 1, steer: Math.max(-1, Math.min(1, -1.2 * (Math.PI / 2 + Math.atan(0.12 * (c.z - B.z)) - c.a))), hand: false, abs: null, mx: 0, mz: 0, mag: 0, fire: false, run: false });
    const vBase = c.P.vmax; g.blocks.stripT = 99; while (t5 < 8 && !g.blocks.blocks.length) { d.sim(0.25); t5 += 0.25; } const bk = g.blocks.blocks[0];
    eq(!!bk && bk.B.id === 'bay' && bk.cars.length >= 3 && bk.cops.length === 3 && bk.strip && bk.strip.len > 12, 'три звезды, машина идёт к мосту — заслон: ' + (bk ? bk.cars.length + ' машины, ' + bk.cops.length + ' полицейских, шипы ' + bk.strip.len.toFixed(1) + ' м, у дальнего конца моста' : 'нет'));
    eq(bk && bk.cars.every(q => q.bar && q.kind === 'police') && bk.cops.every(a => a.st === 'post'), 'у машин заслона мигалки, полицейские на посту');
    for (const q of [...g.traffic.cars]) if (!q.cop && Math.abs(q.z - B.z) < B.half + 6 && q.x > Math.min(c.x, B.x0) - 12 && q.x < B.x1 + 30) g.traffic.removeCar(q); /* поток впереди и на мосту встал бы в очередь у заслона — для проверки дорога до заслона пустая */
    const bp0 = bk ? bk.cars.map(q => [q.x, q.z]) : []; let t6 = 0, hit6 = '';
    const road6 = () => { for (const q of [...g.traffic.cars]) if (!q.cop && !(bk && bk.cars.includes(q)) && Math.abs(q.z - B.z) < B.half + 6 && q.x > c.x - 8 && q.x < B.x1 + 30) { if (Math.hypot(q.x - c.x, q.z - c.z) < 9 && !hit6) hit6 = ', рядом была машина потока ' + (q.kind || '') + ' x ' + q.x.toFixed(0) + ' z ' + q.z.toFixed(0); g.traffic.removeCar(q); } }; /* машины потока, въехавшие на мост позже, — тоже долой */
    const trail6 = []; while (t6 < 30 && !(c.flat > 0)) { road6(); d.sim(0.2); t6 += 0.2; if (Math.round(t6 * 5) % 10 === 0) trail6.push(t6.toFixed(0) + 'с ' + c.x.toFixed(0) + ',' + c.z.toFixed(1) + ' ' + (c.speed * 3.6).toFixed(0)); }
    const near6 = () => [...g.traffic.cars.map(q => ['поток' + (q.cop ? '-коп' : '') + (bk && bk.cars.includes(q) ? '-заслон' : ''), q]), ...g.vehicles.list.filter(q => q !== c).map(q => ['машина-' + (q.tag || q.kind), q]), ...g.peds.walkers.map(q => ['пешеход', q.p || q])].filter(([, q]) => Math.hypot(q.x - c.x, q.z - c.z) < 14).map(([n, q]) => n + ' ' + q.x.toFixed(0) + ',' + q.z.toFixed(0)).slice(0, 8).join('; ');
    eq(c.flat >= 2 && pl('tire_pop') > 0, 'проехал по шипам: пробито колёс ' + c.flat + ', хлопок' + (c.flat > 0 ? '' : ' [машина x ' + c.x.toFixed(0) + ', шипы x ' + (bk && bk.strip ? bk.strip.x.toFixed(0) : '—') + ' z ' + (bk && bk.strip ? bk.strip.z.toFixed(1) : '—') + ', машина z ' + c.z.toFixed(1) + ' угол ' + c.a.toFixed(2) + ', мост z ' + B.z.toFixed(1) + ' ± ' + B.half + ', v ' + (c.speed * 3.6).toFixed(0) + ' км/ч' + hit6 + ', за рулём той же ' + (h.car === c) + ', путь ' + trail6.slice(-8).join(' / ') + ', рядом: ' + near6() + ', дождь ' + g.weather.rain.toFixed(2) + ']'));
    eq(c.P.vmax < vBase * 0.8, 'с пробитыми шинами медленнее: ' + (c.P.vmax * 3.6).toFixed(0) + ' км/ч вместо ' + (vBase * 3.6).toFixed(0));
    const moved = () => bk.cars.filter((q, k) => Math.hypot(q.x - bp0[k][0], q.z - bp0[k][1]) > 0.2).length; { let t9 = 0; while (t9 < 12 && !bk.passed && !moved()) { d.sim(0.25); t9 += 0.25; } }
    eq(moved() >= 1 || bk.passed, 'заслон: в машины врезался или проскочил (сдвинуто машин ' + moved() + (bk.passed ? ', проскочил' : '') + ')' + (bk.passed || g.blocks.stats.rammed ? '' : ' [герой x ' + h.x.toFixed(1) + ' z ' + h.z.toFixed(1) + ', заслон x ' + bk.x.toFixed(0) + ', v ' + (c.speed * 3.6).toFixed(0) + ', шин ' + c.flat + ', заслонов ' + g.blocks.blocks.length + ', машин потока рядом ' + g.traffic.cars.filter(q => Math.hypot(q.x - h.x, q.z - h.z) < 15).length + ']'));
    g.places.spray(c, 0, false); eq(!c.flat && c.P.vmax > vBase * 0.99, 'ремонт — шины целы'); drive(0); }
  // одиночная лента шипов на улице
  { g.blocks.clear(); P.clear(true); const c = g.vehicles.spawn('sport', null, -240, M.HZ[3] + 2, Math.PI / 2, {}); c.hurt = () => {}; tp(c.x - 0.5, c.z + 2); d.sim(0.05); g.enter(); d.sim(0.5); P.atLeast(3); P.spawnT = 999; g.blocks.stripT = 99; const s = g.blocks.addStrip(c.x + 30, c.z, 0, 12); /* без розыска одиночные шипы убирают */ c.vx = 0; c.vz = 0; c.x = s.x - 10; c.z = s.z; c.a = Math.PI / 2; c.vx = 14; c.sync && c.sync(0); drive(0.6); d.sim(2.5); eq(c.flat > 0, 'лента шипов поперёк дороги прокалывает шины: ' + c.flat + (c.flat > 0 ? '' : ' [за рулём ' + (h.car === c) + ', x ' + c.x.toFixed(1) + ' лента ' + s.x.toFixed(1) + ']')); g.blocks.clear(); P.clear(true); drive(0); }
  // смена машины и укрытия
  { P.atLeast(2); P.met = true; P.seen = false; P.unseen = 2; const ok = P.swap(); eq(ok && P.desc === 0 && P.unseen > 5.5, 'пересел, пока не видят: приметы не те, розыск тает быстрее (' + P.unseen.toFixed(1) + ' с)'); P.clear(true); }
  { const far = { x: 99999, z: 99999, foot: true, speed: 0, down: false, armed: false }; P.atLeast(2); P.met = true; P.filmed = false; P.cover = 0; P.unseen = 0; P.update(0.5, far); const u0 = P.unseen; P.cover = 1; P.unseen = 0; P.filmed = false; P.update(0.5, far); const u1 = P.unseen; P.clear(true); P.cover = 0;
    eq(u1 > u0 * 2 && u0 > 0.4, 'в укрытии розыск тает быстрее: за 0,5 с ' + u0.toFixed(2) + ' → ' + u1.toFixed(2)); }
  { if (h.car) g.leaveCar(true); const lb = M.blocks.find(b => b.lane); tp((lb.lane.x0 + lb.lane.x1) / 2, lb.lane.z); const cv = g.coverAt(h); eq(cv && cv.name === 'под навесами рынка' && cv.air, 'улочка рынка — укрытие и от вертолёта'); }
  { let pt = null; for (let x = M.PORT.x0 + 4; x < M.DOCK.x1 && !pt; x += 2) for (let z = M.PORT.z0 + 4; z < M.PORT.z1 - 4 && !pt; z += 2) { if (M.surface(x, z) === 'water') continue; const q = { x, z }; M.pushOut(q, 0.4); if (Math.hypot(q.x - x, q.z - z) > 0.01) continue; const n = M.queryColliders(x, z, 5.5, []).filter(o => o.tag === 'cont').length; if (n >= 3) pt = q; }
    if (pt) { tp(pt.x, pt.z); eq(g.coverAt(h) && g.coverAt(h).name === 'между контейнерами', 'между контейнерами в порту — укрытие'); } else eq(false, 'в порту не нашлось прохода между контейнерами'); }
  // пешая погоня: полицейский бегом сносит ящик на рынке
  { const it = g.crates.items.find(q => q.alive); const ag = P.addCop(it.x - 3, it.z, Math.PI / 2, {}); P.atLeast(2); const s0 = P.stats9.smashed; for (let i = 0; i < 30 && it.alive; i++) { P.step(ag, it.x - ag.p.x, it.z - ag.p.z, 5, 1 / 30); } eq(!it.alive && P.stats9.smashed > s0, 'полицейский бегом сносит ящик с фруктами'); P.clear(true); }
  // жители: туристы фотографируют, свидетели снимают и звонят, скорая
  { const C = g.citizens; eq(C.photos.length >= 3 && C.photos.every(q => q.p.wpn === 'camera'), 'туристов с фотоаппаратами: ' + C.photos.length); const ph = C.photos[0]; tp(ph.p.x + 4, ph.p.z + 2); const s0 = C.stats.photos; d.sim(9); eq(C.stats.photos > s0 && ph.hero, 'турист фотографирует героя (снимков ' + (C.stats.photos - s0) + ')'); }
  { fresh(); g.god = true; const C = g.citizens; const bo = C.booths[3]; tp(bo.x + 14, bo.z + 4); d.sim(0.2); for (const w of g.peds.walkers) if (w.st === 'film') w.st = 'walk';
    const w0 = g.peds.walkers.filter(w => w.st === 'walk' && !w.cop).sort((a, b2) => Math.hypot(a.p.x - h.x, a.p.z - h.z) - Math.hypot(b2.p.x - h.x, b2.p.z - h.z))[0]; w0.p.x = h.x + 7; w0.p.z = h.z;
    const called0 = C.stats.called, cr = C.crime, cn = P.copNear; P.copNear = () => false; C.crime = () => {}; P.crime('shots', h.x, h.z); C.crime = cr; P.copNear = cn; const cl = C.callers[0] || { w: {}, done: true }; // патруль рядом сделал бы свидетеля ненужным
    eq(!!cl && cl.w.st === 'call' && P.stars === 0, 'свидетель (полиции рядом нет) бежит к телефону-автомату; розыска пока нет');
    let t7 = 0; while (t7 < 30 && !P.stars) { d.sim(0.5); t7 += 0.5; } eq(P.stars >= 1 && C.stats.called === called0 + 1 && pl('booth_call') > 0, 'дозвонился через ' + t7.toFixed(1) + ' с — розыск ' + P.stars + ' зв.');
    P.clear(true); for (const w of g.peds.walkers) if (w.st === 'film') w.st = 'walk'; const w1 = g.peds.walkers.filter(w => w.st === 'walk' && !w.cop && w !== cl.w).sort((a, b2) => Math.hypot(a.p.x - h.x, a.p.z - h.z) - Math.hypot(b2.p.x - h.x, b2.p.z - h.z))[0]; w1.p.x = h.x + 7; w1.p.z = h.z;
    P.copNear = () => false; C.crime = () => {}; P.crime('punch', h.x, h.z); C.crime = cr; P.copNear = cn; const c2 = C.callers.find(q => !q.done) || { w: w1, done: false }; d.sim(1); g.peds.hurt(c2.w, 5, h.x, h.z, 'shot'); d.sim(0.5);
    eq(c2.done && !c2.ok && C.stats.stopped >= 1 && P.stars === 0, 'напугал свидетеля по дороге — не дозвонился, розыска нет'); }
  { fresh(); g.god = true; const C = g.citizens; C.reset(); tp(M.BEACH.x0 + 10, 20); d.sim(0.2); g.police.off = true; let w, t8 = 0, got = false; const rv0 = C.stats.revived, am0 = C.stats.amb;
    for (let k = 0; k < 2 && C.stats.amb === am0; k++) { /* машине скорой негде появиться у этого места — зовём к другому */ w = g.peds.walkers.find(q => q !== w && !q.cop && q.st === 'walk' && !q.path.beach && Math.hypot(q.p.x - h.x, q.p.z - h.z) < 160); g.peds.hurt(w, 999, w.p.x + 1, w.p.z, 'shot'); for (const e of g.peds.events) g.pedEvent(e); g.peds.events.length = 0; t8 = 0; while (t8 < 80 && C.stats.revived === rv0) { d.sim(0.5); t8 += 0.5; if (C.amb && C.amb.st === 'help') got = true; } }
    eq(C.stats.amb > am0 && got && C.stats.revived === rv0 + 1, 'к подстреленному приехала скорая, двое в белом подняли его на ноги (' + t8.toFixed(0) + ' с)' + (C.stats.revived > rv0 ? '' : ' [вызовов ' + (C.stats.amb - am0) + ', скорая ' + (C.amb ? C.amb.st + ' до места ' + Math.hypot(C.amb.c.x - C.amb.x, C.amb.c.z - C.amb.z).toFixed(0) + ' м, v ' + C.amb.c.v.toFixed(1) + ', осталось по пути ' + g.traffic.goalLeft(C.amb.c).toFixed(0) + ', t ' + C.amb.t.toFixed(0) : 'нет') + ', очередь ' + C.queue.length + ', пострадавший ' + w.st + ' held ' + !!w.held + ', звёзд ' + P.stars + ']')); d.sim(3); eq(w.st !== 'down', 'пострадавший встал: ' + w.st); g.police.off = false; }
  { fresh(); g.god = true; const C = g.citizens; tp(M.BEACH.x0 + 10, 20); d.sim(0.2); const w = g.peds.walkers.find(q => !q.cop && q.st === 'walk' && Math.hypot(q.p.x - h.x, q.p.z - h.z) < 26 && M.rayHit(q.p.x, q.p.z, h.x, h.z, true) >= 1);
    if (w) { w.brave = true; C.crime('shots', h.x, h.z); P.atLeast(1); P.met = true; d.sim(0.5); const film = g.peds.walkers.some(q => q.st === 'film'); P.unseen = 0; d.sim(1); eq(film && (P.filmed ? P.unseen < 0.01 : true) && C.stats.filmed > 0, 'свидетель снимает на камеру: ' + (P.filmed ? 'розыск не тает' : 'снимает')); } else eq(true, 'рядом нет прохожих для съёмки — пропуск'); P.clear(true); }
  // полицейский катер — своя модель; звуки и радио этапа 9
  { const A = d.MODELS; eq(!!A['bt-police'] && g.fleet.list.length > 0, 'модель полицейского катера загружается вместе с катерами'); }
  { const man = window.__man || null; void man; const need = ['dive', 'stroke', 'tire_pop', 'shutter', 'radio_block', 'radio_heli', 'radio_swat', 'radio_lost', 'heli_mega', 'swat_shout', 'gang1_a', 'gang1_b', 'gang2_a', 'gang2_b', 'booth_call'];
    const M2 = snd.manifest ? snd.manifest() : null; eq(!M2 || need.every(k => M2.sfx[k]) && ['heli', 'siren_amb', 'alarm_shop', 'boat_idle', 'boat_run', 'amb_downtown'].every(k => M2.loops[k]) && ['radio_rush_1', 'radio_rush_2', 'radio_rush_3', 'radio_rush_4'].every(k => M2.music[k]), 'записи этапа 9 собраны: 15 звуков, 6 петель, 4 темы радио'); }
`);

// этап 10.1: сюжет — три акта, двадцать дел, голоса реплик, сценки-комиксы, перенос старых сохранений
await run('сюжет', `
  const ST = d.STORY, MI = ST.MISSIONS, snd = d.sound, wait = ms => new Promise(r => setTimeout(r, ms));
  const KNOWN = ['car', 'goto', 'take', 'evade', 'rob', 'steal', 'bring', 'jump', 'boat', 'gang', 'foes', 'boss', 'race', 'tail', 'wreck', 'rescue', 'comic'];
  eq(MI.length === 20 && ST.ACTS.map(a => a.from).join() === '0,7,14', 'дел ' + MI.length + ', акты с дел 1, 8, 15');
  const badM = MI.filter(m => !ST.CAST[m.who] || !m.intro || !m.rico || !m.outro || !(m.reward > 0) || !m.steps.length || m.steps.some(q => !KNOWN.includes(q.type)) || (m.outWho && !ST.CAST[m.outWho]) || (m.comic && !ST.COMICS[m.comic]));
  eq(!badM.length, 'у каждого дела заказчик, слова, ответ Рико, шаги известных видов, награда' + (badM.length ? ': не так — ' + badM.map(m => m.id).join(', ') : ''));
  eq(new Set(MI.map(m => m.who)).size === 4 && MI.some(m => m.outWho === 'victor'), 'дела дают четверо (Мигель, Роза, Лола, Бёрк), Виктор Соль говорит в конце «Долга»');
  eq(MI.reduce((n, m) => n + m.reward, 0) === 73550, 'награды за сюжет: $' + MI.reduce((n, m) => n + m.reward, 0).toLocaleString('ru-RU'));
  // голоса: 60 реплик в дорожке, у каждой своё место; реплика играет и обрывает прежнюю
  fresh(); for (let i = 0; i < 200 && !snd.vbank; i++) await wait(100);
  const MV = snd.manifest().voice, ids = MI.flatMap(m => ['_in', '_re', '_out'].map(k => m.id + k));
  eq(!!snd.vbank && !!MV && ids.every(k => MV.lines[k] && MV.lines[k][1] > 0.5), 'голоса: дорожка загружена, реплик ' + (MV ? Object.keys(MV.lines).length : 0) + ' из ' + ids.length);
  { const dur = ids.map(k => MV.lines[k][1]), tot = dur.reduce((a, b) => a + b, 0); eq(tot > 380 && tot < 520 && Math.max(...dur) < 21, 'реплики: всего ' + tot.toFixed(0) + ' с, самая длинная ' + Math.max(...dur).toFixed(1) + ' с'); }
  { const p0 = snd.vplayed || 0; eq(snd.voice('m1_in') === true, 'реплика «m1_in» запущена'); for (let i = 0; i < 40 && (snd.vplayed || 0) === p0; i++) await wait(100); eq((snd.vplayed || 0) > p0 && !!snd.vlast && snd.vlast.id === 'm1_in' && snd.vlast.len > 3, 'реплика звучит: ' + JSON.stringify(snd.vlast || null));
    snd.voice('m1_re'); for (let i = 0; i < 40 && !(snd.vlast && snd.vlast.id === 'm1_re'); i++) await wait(100); eq(!!snd.vlast && snd.vlast.id === 'm1_re', 'новая реплика обрывает прежнюю'); snd.hush(); eq(!snd.vsrc, 'тишина: реплика остановлена'); }
  // разговор у жёлтого круга: голос заказчика, «Отложить» — замолкает
  { fresh(); g.god = true; const MS = g.missions, j = MS.job; tp(j.x, j.z); g.hud(0.1); g.use(); eq(d.G.state === 'comic', 'первое дело открывает сценка');
    d.ui.comicSkip(); eq(d.G.state === 'story' && snd.lastVoice === 'm1_in', 'Esc пролистал сценку; дядя Мигель говорит (голос ' + snd.lastVoice + ')'); d.H.storyno(); eq(d.G.state === 'play' && !MS.cur && !snd.vsrc, '«Отложить» — разговор окончен, голос стих');
    g.hud(0.1); g.use(); eq(d.G.state === 'story', 'второй раз сценки нет — сразу разговор'); d.H.storyok(); eq(!!MS.cur && snd.lastVoice === 'm1_re', 'дело взято — отвечает Рико (' + snd.lastVoice + ')'); }
  // сценки: все картинки на месте
  { const imgs = [...new Set(Object.values(ST.COMICS).flatMap(c => c.panels.map(q => q.img)))]; let okN = 0, kb = 0; for (const im of imgs) { const r = await fetch('comics/' + im + '.webp'); if (r.ok && (r.headers.get('content-type') || '').includes('webp')) { okN++; kb += (await r.arrayBuffer()).byteLength / 1024; } }
    eq(okN === imgs.length && imgs.length === 17, 'картинки сценок: ' + okN + ' из ' + imgs.length + ', ' + kb.toFixed(0) + ' КБ'); }
  { d.ui.comic({ title: 'Проба', panels: [{ img: 'нет-такой', cap: 'Подпись' }] }, null); for (let i = 0; i < 30 && !d.ui.el('cm-frame').classList.contains('noimg'); i++) await wait(100); eq(d.ui.el('cm-frame').classList.contains('noimg') && d.ui.el('cm-cap').textContent === 'Подпись', 'картинка не пришла — подпись на цветном фоне'); d.H.comicnext(); eq(d.G.state === 'play', 'сценка закрылась'); }
  // перенос сохранений: прежний сюжет из восьми дел — пройденное остаётся пройденным
  { const was = localStorage.getItem('palmrush.v1'), put = o => localStorage.setItem('palmrush.v1', JSON.stringify({ v: 1, money: 999, set: S.set, ...o }));
    put({ mission: 4, story: 8 }); d.start(false); const a = S.mission; put({ mission: 8, story: 8 }); d.start(false); const b2 = S.mission; put({ mission: 7 }); d.start(false); const c2 = S.mission; put({ mission: 3, story: 20 }); d.start(false); const d2 = S.mission;
    eq(a === 6 && b2 === 18 && c2 === 18 && d2 === 3 && S.story === 20 && S.money === 999, 'старые сохранения: 4 из 8 → ' + a + ' из 20, весь старый сюжет → ' + b2 + ', до этапа 8 → ' + c2 + ', новое → ' + d2);
    if (was) localStorage.setItem('palmrush.v1', was); else localStorage.removeItem('palmrush.v1'); }
`);

// этап 10.2: занятия — трамплины и повтор прыжка, уличные гонки, такси и скорая, угон по списку, пятьдесят фламинго
await run('занятия', `
  fresh(); g.god = true; const MS = g.missions, P = g.police, V = g.vehicles, T = g.traffic, SD = d.STORY && d.SIDE;
  const carTo = (p) => { const c = h.car; c.place(p.x, p.z, c.a); c.vx = c.vz = 0; h.x = c.x; h.z = c.z; d.sim(0.4); };
  const mount = (kind, x, z, a = 0) => { if (h.car) { const o = h.car; g.leaveCar(true); V.remove(o); } const c = V.spawn(kind, null, x, z, a, {});
    for (const q of [...g.traffic.cars]) if (Math.hypot(q.x - c.x, q.z - c.z) < 7) g.traffic.removeCar(q); for (const q of [...V.list]) if (q !== c && !q.tag && !q.mine && Math.hypot(q.x - c.x, q.z - c.z) < 7) V.remove(q); /* чужая машина рядом — герой сел бы в неё */
    tp(c.x + Math.cos(c.a) * 1.7, c.z - Math.sin(c.a) * 1.7); g.enter(); d.sim(0.2); return h.car === c ? c : null; };
  const toasts = () => d.ui.el('toasts').textContent;
  // ---------- трамплины ----------
  eq(d.RAMPS.length === 10, 'трамплинов в городе: ' + d.RAMPS.length);
  { let okN = 0; const bad = [];
    for (const r of d.RAMPS) { if (r.id === 'port') continue; P.clear(true);
      const c = mount('rush', r.x - r.fx * 26, r.z - r.fz * 26, r.a); if (!c) { bad.push(r.id + ': не сел'); continue; }
      const m0 = S.money; drive(1); let flew = false, t = 0; for (; t < 9; t += 0.1) { d.sim(0.1); if (h.car && h.car.fly) flew = true; if (flew && h.car && !h.car.fly && (h.car.air || 0) < 0.05) break; if (!h.car) break; }
      g.auto = null; d.sim(0.3);
      const ok = flew && S.jumps[r.id] >= 9 && S.money >= m0 + 500 && h.car && M.surface(h.car.x, h.car.z) !== 'water' && !h.car.dead;
      if (ok) okN++; else bad.push(r.id + ': ' + (flew ? 'летел' : 'не взлетел') + ', прыжок ' + (S.jumps[r.id] || 0) + ' м, ' + (h.car ? M.surface(h.car.x, h.car.z) : 'без машины')); }
    eq(okN === 9, 'с девяти новых трамплинов купе взлетает и садится на сушу, каждый трюк — +$500: ' + okN + ' из 9' + (bad.length ? ' [' + bad.join('; ') + ']' : '')); }
  { const bad = V.spots.filter(s => d.RAMPS.some(r => { if (r.id === 'port') return false; const dx = s.x - r.x, dz = s.z - r.z, u = dx * r.fx + dz * r.fz; return u > -30 && u < 45 && Math.abs(dx * r.fz - dz * r.fx) < 5; }));
    eq(!bad.length, 'на разгоне и посадке у трамплинов машины не паркуются' + (bad.length ? ': ' + bad.map(s => s.x.toFixed(0) + ',' + s.z.toFixed(0)).join(' ') : '')); }
  eq(Object.keys(S.jumps).length === 9 && S.stats.stunts >= 9 && toasts().length > 0, 'трюки в сохранении: ' + Object.entries(S.jumps).map(([k, v]) => k + ' ' + v + ' м').join(', '));
  { const R = g.replay; eq(!!R.offer && R.count > 30, 'после прыжка предложен повтор (записей ' + R.count + ')'); const c = h.car, x0 = c.x, z0 = c.z;
    d.H.replay(); eq(d.G.state === 'replay' && R.on, 'повтор начался: мир стоит, машина едет по записи');
    let moved = 0; for (let i = 0; i < 40 && R.on; i++) { R.step(0.05, c); moved = Math.max(moved, Math.hypot(c.x - x0, c.z - z0)); }
    eq(moved > 8, 'в повторе машина проезжает разгон и прыжок заново: до ' + moved.toFixed(0) + ' м от места'); d.H.replayexit(); eq(d.G.state === 'play' && Math.hypot(c.x - x0, c.z - z0) < 0.01, 'повтор кончился — машина там же, где была'); }
  { S.jumps = {}; const last = d.RAMPS.find(r => r.id === 'isle'); for (const r of d.RAMPS) if (r !== last) S.jumps[r.id] = 12; const m0 = S.money; g.stunt('isle', 14); eq(S.money === m0 + 5500 && toasts().includes('Все 10 трюков'), 'десятый трюк — премия $5 000 сверху'); }
  { const m0 = S.money; g.stunt('isle', 20); const a = toasts().includes('20 м — рекорд!'); g.stunt('isle', 15); eq(a && toasts().includes('15 м (рекорд — 20 м)') && S.money === m0 && S.jumps.isle === 20, 'повторный прыжок — без денег, дальше прежнего — рекорд'); }
  { const B = g.blips(); eq(B.filter(b => b.kind === 'race').length === 6 && !B.some(b => b.kind === 'ramp'), 'на радаре круги шести гонок; трамплины все сделаны — меток нет'); S.jumps = {}; eq(g.blips().filter(b => b.kind === 'ramp' && b.full).length === 10, 'несделанные трамплины — на карте паузы (не на радаре)'); }
  // ---------- уличные гонки ----------
  { const RP = d.PLACES.filter(p => p.kind === 'race'); eq(RP.length === 6 && RP.every(p => M.surface(p.x, p.z) === 'road'), 'кругов уличных гонок: ' + RP.length + ', все на дороге');
    const p = RP.find(q => q.race.id === 'downtown'); P.clear(true); mount('rush', p.x, p.z, 0); g.hud(0.1); eq(d.ui.el('hint').textContent.includes('уличная гонка «Даунтаун»') && d.ui.el('hint').textContent.includes('$1 500'), 'на машине в круге: ' + d.ui.el('hint').textContent);
    for (const q of [...g.traffic.cars]) if (!q.cop && Math.hypot(q.x - p.x, q.z - p.z) < 45) g.traffic.removeCar(q); /* у старта — без машин потока: соперник за чужой машиной порой стоял на месте (этап 12) */
    const m0 = S.money; g.use(); const R = MS.cur && MS.cur.race; eq(!!R && MS.cur.m.side === 'race' && R.rivals.length === 2, 'гонка началась, соперники: ' + (R ? R.rivals.map(r => r.name).join(', ') : '—'));
    d.sim(0.3); eq(R.st === 'count', 'отсчёт: герой уже на старте'); d.sim(3.3); eq(R.st === 'go', 'старт');
    const s0 = R.rivals.map(r => [r.car.x, r.car.z]); let vm = 0; for (let k = 0; k < 10; k++) { d.sim(0.5); vm = Math.max(vm, ...R.rivals.map(r => r.car.v)); } eq(vm > 12, 'соперники разгоняются: до ' + vm.toFixed(1) + ' м/с');
    { const mv = R.rivals.map((r, i) => Math.hypot(r.car.x - s0[i][0], r.car.z - s0[i][1])); eq(mv.every(m => m > 10), 'герой стоит на старте — соперник сзади объезжает его: за 5 с ' + mv.map(m => m.toFixed(0) + ' м').join(' и ')); }
    for (const q of R.pts) carTo(q);
    eq(d.G.state === 'pass' && d.ui.el('ps-top').textContent === 'Гонка выиграна' && S.money === m0 + 1500 && S.races.downtown > 0, 'гонка выиграна: +$1 500, время ' + S.races.downtown + ' с · ' + d.ui.el('ps-text').textContent); d.H.passok();
    carTo(p); g.hud(0.1); eq(d.ui.el('hint').textContent.includes('$400') && d.ui.el('hint').textContent.includes('лучшее время'), 'повторная гонка — приз меньше: ' + d.ui.el('hint').textContent);
    P.clear(true); g.use(); const R2 = MS.cur && MS.cur.race; if (!R2) throw new Error('повторная гонка не началась: звёзд ' + P.stars + ', ' + toasts()); d.sim(3.8); /* в полном прогоне первая гонка могла задеть кого-то — розыск не даёт начать */ const r = R2.rivals[0], F = R2.pts[R2.pts.length - 1]; r.cp = R2.pts.length - 1; T.put(r.car, F.e, F.e.a, F.t * F.e.len); d.sim(0.3);
    eq(!MS.cur && toasts().includes('Гонка проиграна'), 'соперник первым — гонка проиграна'); d.sim(0.5); eq(!!MS.job, 'жёлтый круг сюжета на месте'); }
  // ---------- такси ----------
  { P.clear(true); const hm = d.PLACES.find(p => p.id === 'home'), ne = M.nearestEdge(hm.x + 30, hm.z); const c = mount('taxi', ne.px, ne.pz, 0); g.hud(0.1);
    eq(!!c && d.ui.el('hint').textContent.includes('подработка: такси'), 'в такси: ' + d.ui.el('hint').textContent);
    const m0 = S.money; g.use(); const f = MS.cur && MS.cur.fare; eq(!!f && f.kind === 'taxi' && f.st === 'pick' && f.p.vis && f.p.wave > 0, 'смена началась: пассажир машет в ' + (f ? Math.hypot(f.p.x - h.x, f.p.z - h.z).toFixed(0) : '—') + ' м');
    eq(MS.target() && MS.target().name === 'Пассажир', 'маяк — над пассажиром');
    { const p = f.p; c.place(p.x + 3, p.z, c.a); c.vx = c.vz = 0; d.sim(0.3); } eq(f.st === 'ride' && !f.p.vis && d.ui.el('h-timer').classList.contains('on'), 'подъехал и встал — пассажир сел: ' + d.ui.el('h-obj').textContent);
    carTo(f.to); eq(S.jobs.taxi === 1 && S.money > m0 && f.st === 'pick' && f.n === 1, 'довёз: +$' + (S.money - m0) + ', следующий пассажир ждёт'); eq(d.ui.el('h-goal').textContent.startsWith('Такси: 1 пассажир ·'), 'строка смены: ' + d.ui.el('h-goal').textContent);
    g.use(); eq(!MS.cur && toasts().includes('смена окончена'), '«Дело» ещё раз — смена окончена');
    g.use(); const f2 = MS.cur.fare; { const p = f2.p; c.place(p.x + 3, p.z, c.a); c.vx = c.vz = 0; d.sim(0.3); } d.sim(f2.left + 1); eq(!MS.cur && toasts().includes('не дождался'), 'опоздал — пассажир ушёл, смена окончена');
    g.use(); d.sim(0.2); g.leaveCar(true); d.sim(0.2); eq(!MS.cur && toasts().includes('вышли из машины'), 'вышел из такси — смена окончена'); }
  // ---------- скорая ----------
  { P.clear(true); const hp = d.PLACES.find(p => p.id === 'hospital'), ne = M.nearestEdge(hp.x + 40, hp.z); const c = mount('amb', ne.px, ne.pz, 0);
    const m0 = S.money; g.use(); const f = MS.cur && MS.cur.fare; eq(!!f && f.kind === 'amb' && f.p.fall === 1, 'смена на скорой: больной лежит на тротуаре' + (f ? '' : ' [в скорую сел: ' + !!c + ', герой ' + (h.car ? h.car.kind : h.mode) + ', дело ' + (MS.cur ? MS.cur.m.id : '—') + ', подсказка «' + d.ui.el('hint').textContent + '»]')); if (!f) throw new Error('смена на скорой не началась');
    { const p = f.p; c.place(p.x + 3, p.z, c.a); c.vx = c.vz = 0; d.sim(0.3); } eq(f.st === 'ride' && f.to.name.includes('Санта-Роза'), 'больной в машине — в клинику');
    carTo(f.to); eq(S.jobs.amb === 1 && S.money > m0, 'больной в клинике: +$' + (S.money - m0)); g.use(); }
  // ---------- угон по списку ----------
  { P.clear(true); const L = d.SIDE.LIST, ex = d.PLACES.find(p => p.id === 'export'); S.list = {};
    const c = mount('hatch', ex.x, ex.z, 0); g.hud(0.1); eq(d.ui.el('hint').textContent.includes('в списке «Карго»'), 'на складе: ' + d.ui.el('hint').textContent);
    const m0 = S.money; g.places.sell(c); eq(S.list.hatch === 1 && S.money - m0 >= L.each && toasts().includes('1 из 12'), 'первая машина по списку: +$' + (S.money - m0));
    for (const k of L.kinds) if (k !== 'noche') S.list[k] = 1; const c2 = mount('noche', ex.x, ex.z, 0), m1 = S.money; g.places.sell(c2); eq(S.money - m1 >= L.each + L.all && toasts().includes('собран'), 'последняя — весь список: +$' + (S.money - m1));
    const pc = mount('police', ex.x, ex.z, 0); g.places.sell(pc); eq(!!h.car && toasts().includes('не возьмут'), 'патрульную не берут'); g.leaveCar(true); }
  // ---------- фламинго ----------
  { eq(g.flams.length === 60, 'фламинго: ' + g.flams.length); const F = g.pickups.list.filter(i => i.kind === 'flam'); eq(F.every(i => M.surface(i.x, i.z) !== 'water'), 'все на суше');
    const it = F.find(i => i.id === 'f30'); const m0 = S.money; g.take(it); eq(S.money === m0 + 200 && toasts().includes('из 60'), 'найден фламинго: ' + toasts().match(/Розовый фламинго[^·]*/)); }
  eq(g.legend().length === 15 && g.legend().some(l => l[2] === 'Уличная гонка') && g.legend().some(l => l[2] === 'Трамплин'), 'в легенде карты гонки и трамплины');
`);

// этап 10.3: заведения, итоги «100 %», награды
await run('итоги', `
  fresh(); g.god = true; const MS = g.missions, P = g.police, V = g.vehicles, T = g.traffic;
  const toasts = () => d.ui.el('toasts').textContent;
  const clearT = () => { for (const t of d.ui.toasts) t.el.remove(); d.ui.toasts.length = 0; };
  const free = () => { if (h.car) { const o = h.car; g.leaveCar(true); V.remove(o); } if (h.boat) g.leaveBoat(true); for (const c of [...V.list]) if (c.burn > 0 || c.dead) V.remove(c); P.clear(true); d.sim(0.1); P.clear(true); };
  const carTo = (id) => { const c = h.car, p = id.x !== undefined ? id : place(id); c.place(p.x, p.z, c.a); c.vx = c.vz = 0; h.x = c.x; h.z = c.z; d.sim(0.4); };
  const at = (B) => { free(); const p = place('biz_' + B); tp(p.x, p.z); d.sim(0.1); g.hud(0.1); return d.ui.el('hint').textContent; };
  const passed = () => { const ok = d.G.state === 'pass' && d.ui.el('ps-top').textContent === 'Дело заведения'; const t = d.ui.el('ps-text').textContent; if (d.G.state === 'pass') d.H.passok(); return ok ? t : ''; };
  // ---------- заведения: круги ----------
  const BP = d.PLACES.filter(p => p.kind === 'biz');
  { const others = d.PLACES.filter(p => p.ring && p.kind !== 'biz'); const near = BP.filter(b => others.some(o => Math.hypot(o.x - b.x, o.z - b.z) < 3.2));
    eq(BP.length === 5 && BP.every(p => p.ring && p.ring.visible && M.surface(p.x, p.z) === 'walk') && !near.length, 'заведений: ' + BP.map(p => p.name).join(', ') + ' — круги на тротуаре, ни один не на другом круге' + (near.length ? ' [рядом: ' + near.map(p => p.name).join(', ') + ']' : '')); }
  eq(g.blips().filter(b => b.kind === 'biz').length === 5 && g.legend().some(l => l[1] === 'З' && l[2] === 'Заведение'), 'на радаре и в легенде — «З»');
  // ---------- кафе: купить, выручка, касса, своё дело ----------
  S.money = 5000; eq(at('cafe') === 'E — купить кафе «Бриз» за $8 000: выручка $400 в сутки', 'у круга кафе: ' + d.ui.el('hint').textContent);
  g.use(); eq(!S.biz.cafe && S.money === 5000 && toasts().includes('пока не хватает'), 'денег не хватает — не продали');
  S.money = 20000; g.use(); eq(!!S.biz.cafe && S.money === 12000 && toasts().includes('Кафе «Бриз» — ваше'), 'купил кафе за $8 000');
  { const rp = place('cafe'); eq(!rp.ring.visible && !g.blips().some(b => b.kind === 'rob' && b.x === rp.x && b.z === rp.z), 'своё кафе не грабят: круг налёта и метка спрятаны'); }
  g.checkAch(); eq(!!S.ach.biz1 && toasts().includes('Новая награда — «Делец»'), 'награда за первое заведение: ' + (toasts().match(/Новая награда — «[^»]+»/) || ['—'])[0]);
  d.sim(60); eq(Math.abs(S.biz.cafe.cash - 400 / 1440 * 60) < 0.3, 'за минуту игры (час игрового времени) в кассе $' + S.biz.cafe.cash.toFixed(1));
  g.places.bizTick(5000); eq(S.biz.cafe.cash === 400, 'касса вмещает выручку одних суток: $' + S.biz.cafe.cash);
  g.hud(0.1); eq(d.ui.el('hint').textContent === 'E — забрать выручку: $400', 'подсказка: ' + d.ui.el('hint').textContent);
  { const m0 = S.money; g.use(); eq(S.money === m0 + 400 && S.biz.cafe.cash < 1 && toasts().includes('выручка +$400'), 'выручка забрана: +$400'); }
  { const home = place('home'); S.biz.cafe.cash = 0; g.rest(home); eq(Math.abs(S.biz.cafe.cash - 100) < 0.5, 'отдых в отеле — шесть часов: в кассе $' + S.biz.cafe.cash.toFixed(0)); S.biz.cafe.cash = 0; }
  g.hud(0.1); eq(d.ui.el('hint').textContent.includes('дело заведения «Дань»'), 'касса пуста — предлагают дело: ' + d.ui.el('hint').textContent);
  g.use(); const cc = MS.cur; eq(!!cc && cc.m.side === 'biz' && cc.foes.length === 4 && MS.target() && MS.target().name === '«Кобры»', 'дело «Дань»: четверо «Кобр» у кафе');
  d.sim(0.2); eq(d.ui.el('h-goal').textContent === '«Кобры»: осталось 4', 'строка дела: ' + d.ui.el('h-goal').textContent);
  for (const f of cc.foes) g.foes.hurt(f, 999, h.x, h.z, 'shot'); d.sim(0.3); if (MS.cur && MS.step().type === 'evade') { P.clear(); d.sim(0.2); }
  { const m0 = S.money, t = passed(); eq(t === 'Кафе «Бриз»: выручка теперь $600 в сутки' && S.biz.cafe.done === 1, 'дело заведения сделано: ' + t); }
  g.places.bizTick(5000); eq(S.biz.cafe.cash === 600, 'после дела касса — $600 в сутки');
  // ---------- радио: угнать фургон телевидения у мэрии и пригнать ----------
  at('radio'); S.money = 200000; g.use(); eq(!!S.biz.radio, 'купил радио «Волна FM»'); g.use();
  { const c = MS.cur, jc = c && c.car, hall = place('hall'); eq(!!jc && jc.kind === 'van' && Math.hypot(jc.x - hall.x, jc.z - hall.z) < 16, 'дело «Прямой эфир»: фургон телевидения у мэрии');
    tp(jc.x + Math.cos(jc.a) * 1.7, jc.z - Math.sin(jc.a) * 1.7); g.enter(); d.sim(0.2); P.clear(true); eq(h.car === jc && MS.cur.i === 1 && d.ui.el('h-timer').classList.contains('on'), 'фургон угнан — время пошло'); carTo('radio'); }
  { const t = passed(); eq(t.includes('$900') && S.biz.radio.done === 1, 'фургон у радио: ' + t); }
  // ---------- автосалон: срыв дела и заново ----------
  at('dealer3'); g.use(); g.use(); eq(MS.cur && MS.cur.car && MS.cur.car.kind === 'sport', 'дело «Витрина»: золотой «Сансет GT» у яхт-клуба');
  MS.fail('Проверка'); eq(!MS.cur && toasts().includes('Дело заведения сорвано: проверка'), 'срыв: ' + (toasts().match(/Дело заведения сорвано[^.]*/) || ['—'])[0]);
  at('dealer3'); g.use(); { const jc = MS.cur.car; tp(jc.x + Math.cos(jc.a) * 1.7, jc.z - Math.sin(jc.a) * 1.7); g.enter(); d.sim(0.2); P.clear(true); carTo('dealer3'); }
  { const t = passed(); eq(t.includes('$1 350') && S.biz.dealer3.done === 1, 'купе у витрины: ' + t); }
  // ---------- яхт-клуб: катер, груз в южной бухте, причал ----------
  at('yacht'); g.use(); g.use(); { const tg = MS.target(), bt = tg && g.fleet.list.find(o => Math.hypot(o.x - tg.x, o.z - tg.z) < 1); eq(!!bt && bt.home.place === 'marina', 'дело «Ночной груз»: катер у марины');
    tp(bt.x + Math.cos(bt.a) * (bt.wid / 2 + 0.6), bt.z - Math.sin(bt.a) * (bt.wid / 2 + 0.6)); g.enter(); d.sim(0.2); const it = MS.cur.item; eq(h.boat === bt && !!it && M.seaAt(it.x, it.z), 'сел в катер — груз в южной бухте (' + (it ? it.x.toFixed(0) + ', ' + it.z.toFixed(0) : '—') + ')');
    bt.x = it.x; bt.z = it.z + 1; bt.vx = bt.vz = 0; bt.sync(); d.sim(0.5); P.clear(true); const pd = MS.pos(MS.step().at); eq(MS.step().type === 'goto' && M.seaAt(pd.x, pd.z), 'груз выловлен — к причалу яхт-клуба');
    bt.x = pd.x; bt.z = pd.z; bt.sync(); d.sim(0.5); if (MS.cur && MS.step().type === 'evade') { P.clear(); d.sim(0.2); } g.leaveBoat(true); }
  { const t = passed(); eq(t.includes('$1 650') && S.biz.yacht.done === 1, 'груз у причала: ' + t); }
  // ---------- клуб: продают после «Войны за клуб»; звезда вечера ----------
  S.mission = 10; eq(at('club').includes('после дела «Война за клуб»'), 'до «Войны за клуб» клуб не продают: ' + d.ui.el('hint').textContent); g.use(); eq(!S.biz.club, 'не купить');
  S.mission = 14; MS.placeJob(); at('club'); g.use(); eq(!!S.biz.club && d.ui.el('toasts').textContent.includes('Клуб «Фламинго» — ваше'), 'после дела 14 — купил долю в клубе'); g.use();
  { const c = MS.cur, vp = c && c.vip, hm = place('home'); eq(!!vp && vp.vis && vp.wave > 0 && Math.hypot(vp.x - hm.x, vp.z - hm.z) < 6 && MS.target().name === 'Звезда', 'дело «Звезда вечера»: звезда машет у отеля');
    tp(vp.x + 1.2, vp.z); d.sim(0.4); eq(MS.step().type === 'rescue' && toasts().includes('пешком не ходит'), 'пешком звезду не увести');
    free(); const ne = M.nearestEdge(vp.x, vp.z), car = V.spawn('conv', null, ne.px, ne.pz, 0, {}); tp(car.x + Math.cos(car.a) * 1.7, car.z - Math.sin(car.a) * 1.7); g.enter(); d.sim(0.1); car.place(vp.x + 3, vp.z, car.a); car.vx = car.vz = 0; d.sim(0.4);
    eq(!vp.vis && MS.step().type === 'goto', 'звезда в машине — в клуб'); carTo('club'); eq(vp.vis, 'у клуба звезда вышла'); }
  { const t = passed(); eq(t.includes('$2 250') && S.biz.club.done === 1, 'звезда в клубе: ' + t); }
  g.checkAch(); eq(!!S.ach.bizAll && Object.keys(S.biz).length === 5, 'все пять заведений и их дела — награда «Хозяин города»');
  // ---------- «100 %» ----------
  { const { c, P: Pp } = g.progress(); eq(Pp.rows.length === 11 && Pp.rows.reduce((a, r) => a + r.w, 0) === 100 && Pp.rows.find(r => r.id === 'biz').have === 10, 'разделов «100 %»: ' + Pp.rows.map(r => r.name + ' ' + r.have + '/' + r.need).join(', ') + ' — всего ' + Pp.total + ' %'); }
  { S.mission = 10; S.races = { downtown: 60, docks: 70 }; S.jumps = {}; S.flam = {}; S.jobs = { taxi: 15, amb: 0, taxiBest: 3, ambBest: 0 }; S.list = {}; S.robOk = {}; S.hq = false;
    const t = g.progress().P.total; eq(t === 33, 'половина сюжета (16), две гонки из шести (2), 15 пассажиров из 30 (2), все заведения (13), своё кафе — одна точка налёта из 15 (0,3) — всего ' + t + ' %'); }
  { S.mission = 20; for (const r of d.SIDE.STREET.map(q => q.id)) S.races[r] = 60; for (const r of d.RAMPS) S.jumps[r.id] = 20; S.jumps.yard = 31; for (const id of g.flams) S.flam[id] = 1;
    S.jobs = { taxi: 30, amb: 20, taxiBest: 6, ambBest: 5 }; for (const k of d.SIDE.LIST.kinds) S.list[k] = 1; for (const p of d.PLACES.filter(q => q.kind === 'rob')) if (p.id !== 'cafe') S.robOk[p.id] = 1; S.hq = true;
    S.stats.robs = 15; S.stats.loot = 60000; S.stats.best = 5; S.stats.helis = 1; S.stats.cars = 50; S.stats.dist = 100500; S.full = 0; S.heist = { met: 1, called: 1, done: Object.fromEntries(['h1', 'h2', 'h3', 'h4', 'h5'].map(k => [k, { q: 1, t: 1, f: 1 }])), best: {}, cur: null, last: {}, sum: 0, clean: 3 };
    const P2 = g.progress().P; eq(P2.total === 100 && P2.rows.every(r => r.k === 1), 'всё сделано (кафе своё — налёт на него засчитан) — 100 %');
    const seen = [], t0 = d.ui.toast.bind(d.ui); d.ui.toast = (t, ...a) => { seen.push(t); return t0(t, ...a); };
    const m0 = S.money; g.checkAch(); const m1 = S.money; g.checkAch(); d.sim(3); d.ui.toast = t0;
    eq(S.full && m1 === m0 + 25000 && S.money === m1 && seen[0] && seen[0].includes('100 %'), 'за «100 %» — $25 000, один раз: ' + (seen[0] || '—'));
    eq(seen.filter(t => t.startsWith('Новая награда')).length >= 4 && g.achQ.length > 0, 'разом открытые награды показываются по одной в секунду: за 3 с — ' + seen.filter(t => t.startsWith('Новая награда')).length + ', в очереди ' + g.achQ.length); eq(d.SIDE && Object.keys(S.ach).length === 26, 'наград открыто: ' + Object.keys(S.ach).length + ' из 26'); }
  // ---------- экран итогов ----------
  d.H.pause(); eq(d.ui.el('p-stats').firstElementChild.textContent === 'Пройдено100 %', 'на паузе: ' + d.ui.el('p-stats').firstElementChild.textContent);
  d.H.stats(); eq(d.G.state === 'stats' && d.ui.el('sx-pct').textContent === '100 %' && d.ui.el('sx-rows').children.length === 11 && d.ui.el('sx-ach').querySelectorAll('.sx-a.done').length === 26 && d.ui.el('sx-nums').children.length === 16, 'экран итогов: 100 %, 11 разделов, 26 наград, 16 цифр');
  d.input.fireEv('pause'); eq(d.G.state === 'pause', 'Esc — назад на паузу'); d.H.resume();
  // ---------- счётчики ----------
  { free(); const d0 = S.stats.dist, ne = M.nearestEdge(h.x + 20, h.z), c = V.spawn('sport', null, ne.px, ne.pz, Math.atan2(ne.e.pts[1][0] - ne.e.pts[0][0], ne.e.pts[1][1] - ne.e.pts[0][1]), {}); tp(c.x + Math.cos(c.a) * 1.7, c.z - Math.sin(c.a) * 1.7); g.enter(); d.sim(0.2);
    g.auto = () => ({ thr: 1, steer: 0, hand: false, abs: null, mx: 0, mz: 0, mag: 0, fire: false, run: false }); d.sim(2); g.auto = null; eq(S.stats.dist - d0 > 10, 'проехано за 2 с: ' + (S.stats.dist - d0).toFixed(0) + ' м'); }
  { const e0 = S.stats.earned; g.pay(123); eq(S.stats.earned === e0 + 123, 'заработанное считается'); }
  // ---------- старые сохранения ----------
  { const was = localStorage.getItem('palmrush.v1'); localStorage.setItem('palmrush.v1', JSON.stringify({ v: 1, money: 999, mission: 3, story: 20, robbed: { store: 100, rio: 200 }, biz: { cafe: { cash: 50 } } })); d.start(false);
    eq(S.robOk.store === 1 && S.robOk.rio === 1 && S.biz.cafe.done === 0 && S.biz.cafe.cash === 50 && S.full === 0 && S.jobs.taxiBest === 0, 'старое сохранение: налёты засчитаны, у заведения есть касса и признак дела');
    if (was) localStorage.setItem('palmrush.v1', was); else localStorage.removeItem('palmrush.v1'); }
`);

// этап 11.1: место героя и автосохранение, перенос сохранения кодом, метка на карте, повтор дела, подсказки обучения
await run('удобство', `
  fresh(); g.god = true; const MS = g.missions, P = g.police, V = g.vehicles;
  const toasts = () => d.ui.el('toasts').textContent;
  const clearT = () => { for (const t of d.ui.toasts) t.el.remove(); d.ui.toasts.length = 0; };
  const free = () => { if (h.car) { const o = h.car; g.leaveCar(true); V.remove(o); } P.clear(true); d.sim(0.1); };
  const cont = () => { d.start(false); if (d.G.state === 'help') d.H.helpok(); g.noTips = true; d.sim(0.3); };
  const autosave = () => { g.saveT = 19.95; d.sim(0.2); };
  // ---------- место героя ----------
  const b = place('biz_cafe'); tp(b.x, b.z + 0.6, 0.7); autosave();
  eq(S.pos && Math.abs(S.pos.x - h.x) < 0.2 && Math.abs(S.pos.z - h.z) < 0.2 && !S.pos.car, 'автосохранение запомнило место героя: ' + (S.pos ? S.pos.x + ', ' + S.pos.z : '—'));
  { const raw = JSON.parse(localStorage.getItem('palmrush.v1')); eq(raw.pos && raw.pos.x === S.pos.x, 'место — в сохранении'); }
  { const p0 = { ...S.pos }; cont(); const hm = place('home'); eq(h.mode === 'foot' && Math.hypot(h.x - p0.x, h.z - p0.z) < 0.6 && Math.hypot(h.x - hm.x, h.z - hm.z) > 50, '«Продолжить» — на том же месте, а не у отеля'); }
  { free(); const ne = M.nearestEdge(b.x + 45, b.z), c = V.spawn('sport', 0xff4f9a, ne.px, ne.pz, Math.atan2(ne.e.pts[1][0] - ne.e.pts[0][0], ne.e.pts[1][1] - ne.e.pts[0][1]), {}); tp(c.x + Math.cos(c.a) * 1.7, c.z - Math.sin(c.a) * 1.7); g.enter(); d.sim(0.3);
    autosave(); eq(S.pos && S.pos.car === 'sport' && S.pos.paint === 0xff4f9a, 'в машине — запомнены место и машина'); const cars0 = S.stats.cars, p0 = { ...S.pos };
    cont(); eq(h.mode === 'car' && h.car.kind === 'sport' && h.car.paint === 0xff4f9a && Math.hypot(h.car.x - p0.x, h.car.z - p0.z) < 1 && S.stats.cars === cars0, '«Продолжить» — за рулём той же машины, угон не засчитан второй раз'); }
  { const p0 = JSON.stringify(S.pos); P.atLeast(2); autosave(); eq(JSON.stringify(S.pos) === p0, 'в розыске место не запоминается'); P.clear(true); }
  { S.pos = { x: 180, z: 120, a: 0, car: null }; d.save(); cont(); const hm = place('home'); eq(Math.hypot(h.x - hm.x, h.z - hm.z) < 6, 'место в воде — начало у отеля'); }
  { free(); const hm = place('home'); tp(hm.x + hm.nx * 1.4, hm.z + hm.nz * 1.4); g.rest(hm); eq(S.pos && Math.hypot(S.pos.x - h.x, S.pos.z - h.z) < 0.2, 'отдых в отеле запоминает место'); }
  { free(); g.god = false; g.hurtHero(999, h.x + 1, h.z); d.sim(7); g.god = true; const cl = place('hospital'); eq(S.pos && !S.pos.car && Math.hypot(S.pos.x - cl.x, S.pos.z - cl.z) < 6 && !h.down && g.posOk(S.pos), 'после «Потрачено» запомнено место у клиники: «Продолжить» начнётся там'); }
  // ---------- метка на карте ----------
  { free(); const tx = -150, tz = 76; d.H.pause(); const cv = d.ui.el('bigmap'), r = cv.getBoundingClientRect(), F = d.mini.full;
    const click = (x, z) => cv.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: r.left + (F.ox + (x - F.cx0) * F.k) * r.width / cv.width, clientY: r.top + (F.oz + (z - F.cz0) * F.k) * r.height / cv.height }));
    click(tx, tz); eq(g.wp && Math.hypot(g.wp.x - tx, g.wp.z - tz) < 2, 'щелчок по карте паузы — метка: ' + (g.wp ? g.wp.x.toFixed(0) + ', ' + g.wp.z.toFixed(0) : '—'));
    eq(g.blips().some(q => q.kind === 'wp'), 'метка — на радаре и карте'); d.H.resume();
    const ne = M.nearestEdge(h.x + 25, h.z), c = V.spawn('sedan', null, ne.px, ne.pz, 0, {}); tp(c.x + Math.cos(c.a) * 1.7, c.z - Math.sin(c.a) * 1.7); g.enter(); d.sim(1.2);
    eq(g.target === g.wp && !!g.route && g.route.pts.length > 1, 'в машине к метке ложатся стрелки (точек маршрута: ' + (g.route ? g.route.pts.length : 0) + ')');
    clearT(); const q = M.nearestEdge(tx, tz); h.car.place(q.px, q.pz, h.car.a); h.car.vx = h.car.vz = 0; d.sim(0.4); eq(!g.wp && toasts().includes('вы на месте'), 'доехал — метка снята');
    d.H.pause(); click(tx, tz); click(tx + 3, tz); eq(!g.wp, 'щелчок рядом с меткой — убрать'); d.H.resume(); }
  // ---------- повтор сорванного дела ----------
  { free(); S.mission = 1; S.seen.act1 = 1; MS.placeJob(); const j = MS.job; tp(j.x, j.z); g.hud(0.1); g.use(); d.H.storyok(); eq(!!MS.cur, 'дело 2 начато');
    tp(j.x + 300, j.z); clearT(); MS.fail('Проверка'); eq(MS.canRetry() && toasts().includes('Можно начать заново сразу'), 'дело сорвано — можно начать заново: ' + (toasts().match(/Дело сорвано[^.]*\./) || ['—'])[0]);
    P.atLeast(2); d.H.retry(); eq(!!MS.cur && MS.cur.m === MS.next && P.stars === 0 && Math.hypot(h.x - j.x, h.z - j.z) < 3 && !MS.canRetry(), 'T — дело заново: герой у жёлтого круга, погоня снята');
    MS.fail('Проверка'); d.sim(26); eq(!MS.canRetry(), 'через 25 секунд — только у жёлтого круга'); }
  { free(); const RP = d.PLACES.find(p => p.kind === 'race'); const ne = M.nearestEdge(RP.x, RP.z), c = V.spawn('sport', null, ne.px, ne.pz, 0, {}); tp(c.x + Math.cos(c.a) * 1.7, c.z - Math.sin(c.a) * 1.7); g.enter(); d.sim(0.2); h.car.place(RP.x, RP.z, h.car.a); d.sim(0.2); g.hud(0.1); g.use();
    eq(MS.cur && MS.cur.m.side === 'race', 'гонка началась'); MS.fail('Проверка'); eq(!MS.canRetry(), 'у гонки повтора нет: её начинают у круга'); }
  // ---------- подсказки обучения ----------
  { free(); S.mission = 0; S.seen.act1 = 1; MS.placeJob(); const j = MS.job; tp(j.x, j.z); g.hud(0.1); g.use(); d.H.storyok(); d.sim(0.2);
    g.checkAch(); g.achQ.length = 0; /* награды, открытые к этому месту прогона, идут раньше подсказок — убрать их из очереди */ g.noTips = false; S.set.tips = {}; clearT(); g.checkAch();
    const st = MS.cur && MS.cur.i >= 0 && MS.cur.m.steps[MS.cur.i];
    eq(st && st.type === 'car' && S.set.tips.steal && toasts().includes('Угнать: подойдите к машине и нажмите F'), 'первое дело, шаг «угоните машину» — подсказка, как угнать: ' + (st ? st.type : '—'));
    P.atLeast(1); P.spawnT = 999; clearT(); for (let i = 0; i < 5; i++) g.checkAch(); const early = !!S.set.tips.wanted; g.checkAch();
    eq(!early && S.set.tips.wanted && toasts().includes('Звёзды гаснут быстрее в укрытии'), 'шестая секунда погони — подсказка про укрытия (не вместе с «Вас ищет полиция!»)');
    clearT(); g.checkAch(); eq(!toasts().includes('Угнать') && !toasts().includes('Звёзды гаснут'), 'и они — по одному разу');
    P.clear(true); MS.fail('Проверка'); d.sim(0.1); g.noTips = true; }
  { free(); g.noTips = false; S.set.tips = {}; g.achQ.length = 0; S.mission = 1; clearT(); g.checkAch(); eq(S.set.tips.map && toasts().includes('M — карта'), 'после первого дела — подсказка про карту и метку');
    clearT(); g.checkAch(); eq(!toasts().includes('карта'), 'подсказка — один раз'); S.mission = 3; g.checkAch(); eq(S.set.tips.side && toasts().includes('уличные гонки'), 'после третьего — про занятия');
    eq(Object.keys(S.set.tips).length === 2, 'показано подсказок: ' + Object.keys(S.set.tips).join(', ')); g.noTips = true; }
  // ---------- перенос сохранения кодом ----------
  { free(); S.money = 7777; S.mission = 5; S.biz = { cafe: { cash: 12, done: 1 } }; d.H.settings(); await d.H.xcode(); const code = d.ui.el('xf-text').value;
    eq(/^PR[01]:[A-Za-z0-9_-]+$/.test(code) && code.length < 4000, 'код сохранения: ' + code.length + ' знаков (' + code.slice(0, 4) + '…)');
    S.money = 1; S.mission = 0; S.biz = {}; d.H.xenter(); d.ui.el('xf-text').value = 'мусор'; await d.H.xload(); eq(d.ui.el('xf-msg').textContent.includes('не код') && S.money === 1, 'чужой текст — «это не код»');
    d.ui.el('xf-text').value = code.slice(0, -6) + 'AAAAAA'; await d.H.xload(); eq(d.ui.el('xf-msg').className.includes('bad'), 'испорченный код — ошибка: ' + d.ui.el('xf-msg').textContent);
    d.ui.el('xf-text').value = code; await d.H.xload(); eq(d.ui.el('xf-msg').textContent.includes('ещё раз') && d.ui.el('xf-msg').textContent.includes('$7 777') && S.money === 1, 'первый раз — показывает, что в коде, и переспрашивает');
    await d.H.xload(); await new Promise(r => setTimeout(r, 500)); if (d.G.state === 'help') d.H.helpok();
    eq(S.money === 7777 && S.mission === 5 && S.biz.cafe && S.biz.cafe.done === 1 && d.G.state === 'play', 'второй раз — загружено: $7 777, дело 6 из 20, кафе своё'); g.noTips = true; }
`);

// этап 11.2: свои клавиши, кнопки на телефоне, отдача геймпада, фоторежим
await run('клавиши и фото', `
  fresh(); g.god = true; const I = d.input, V = g.vehicles, P = g.police;
  const key = (code, up = true) => { dispatchEvent(new KeyboardEvent('keydown', { code, bubbles: true })); if (up) dispatchEvent(new KeyboardEvent('keyup', { code, bubbles: true })); };
  const spyOn = (name) => { const f = I.on[name]; let n = 0; I.on[name] = () => { n++; }; return { get n() { return n; }, off() { I.on[name] = f; } }; };
  const free = () => { if (h.car) { const o = h.car; g.leaveCar(true); V.remove(o); } P.clear(true); d.sim(0.1); };
  // ---------- свои клавиши ----------
  { d.H.kreset(); d.H.kback(); d.H.back(); eq(I.map.use === 'KeyE' && I.map.enter === 'KeyF' && g.keyName('use') === 'E', 'клавиши по умолчанию: «Дело» — E, «Сесть» — F');
    d.H.pause(); d.H.settings(); eq(!!d.ui.el('set-body').querySelector('[data-a=keys]'), 'в настройках — кнопка «Клавиши»'); d.H.keys(); eq(d.G.state === 'keys' && d.ui.el('keys-body').querySelectorAll('.kr').length === 23, 'экран «Клавиши»: 23 действия (с этапа 13 — вид камеры, с этапа 14 — перекат и укрытие, с этапа 24 — прыжок, с этапа 25 — бросок)');
    d.H.kset({ k: 'use' }); eq(!!I.capture && !!d.ui.el('keys-body').querySelector('.kr.wait'), 'щелчок по клавише — ждём новую');
    key('KeyF'); eq(I.map.use === 'KeyF' && I.map.enter === 'KeyE' && S.set.keys.use === 'KeyF' && S.set.keys.enter === 'KeyE', 'F для «Дела» — «Сесть» получило E (обмен): ' + d.ui.el('k-msg').textContent);
    d.H.kset({ k: 'map' }); key('Digit1'); eq(I.map.map === 'KeyM' && d.ui.el('k-msg').className.includes('bad'), '1–6 не назначить: ' + d.ui.el('k-msg').textContent);
    d.H.kset({ k: 'map' }); key('Escape'); eq(I.map.map === 'KeyM' && !I.capture && d.G.state === 'keys', 'Esc — отмена, экран остаётся');
    d.H.kset({ k: 'retry' }); key('KeyG'); eq(d.ui.root.querySelector('#rt-offer .key').textContent === 'G', 'кнопка «Повторить дело» подписана новой клавишей: G');
    d.H.kset({ k: 'up' }); key('KeyI'); d.H.kback(); d.H.back(); d.H.resume(); eq(d.G.state === 'play', 'назад в игру');
    { const u = spyOn('use'), e = spyOn('enter'); key('KeyF'); key('KeyE'); key('Enter'); eq(u.n === 1 && e.n === 2, 'в игре F — «Дело», E и Enter (запасная) — «Сесть»'); u.off(); e.off(); }
    { key('KeyI', false); I.poll(); const a = I.thr; dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyI' })); key('KeyW', false); I.poll(); const b = I.thr; dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyW' })); key('ArrowUp', false); I.poll(); const c = I.thr; dispatchEvent(new KeyboardEvent('keyup', { code: 'ArrowUp' }));
      eq(a === 1 && b === 0 && c === 1, 'газ — на I (W свободна, стрелка вверх — запасная): ' + [a, b, c].join(', ')); }
    { const ne = M.nearestEdge(h.x + 20, h.z), c = V.spawn('sedan', null, ne.px, ne.pz, 0, {}); h.place(c.x + Math.cos(c.a) * 1.7, c.z - Math.sin(c.a) * 1.7, 0); d.sim(0.1); g.hud(0.1); eq(d.ui.el('hint').textContent.startsWith('E —'), 'подсказка у машины — своей клавишей: ' + d.ui.el('hint').textContent); V.remove(c); }
    d.H.help(); { const t = d.ui.el('help-body').textContent; eq(t.includes('I A S D') && t.includes('G') && t.includes('Геймпад'), 'справка — со своими клавишами и геймпадом'); } d.H.helpok();
    { const raw = JSON.parse(localStorage.getItem('palmrush.v1')); eq(raw.set && raw.set.keys && raw.set.keys.use === 'KeyF' && raw.set.keys.up === 'KeyI', 'свои клавиши — в сохранении (настройки устройства)'); }
    { const bad = { use: 'KeyF', enter: 'KeyF' }; I.setKeys(bad); eq(I.map.use === 'KeyE' && I.map.enter === 'KeyF', 'одна клавиша у двух действий (испорченное) — всё по умолчанию'); I.setKeys(S.set.keys); }
    { const ta = d.ui.el('xf-text'); ta.classList.remove('hide'); const m0 = spyOn('map'), p0 = spyOn('pause'); ta.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyM', bubbles: true })); ta.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyP', bubbles: true })); eq(m0.n === 0 && p0.n === 0, 'печать в поле кода — не управление'); m0.off(); p0.off(); ta.classList.add('hide'); }
    d.H.pause(); d.H.settings(); d.H.keys(); d.H.kreset(); eq(I.map.use === 'KeyE' && I.map.up === 'KeyW' && Object.keys(S.set.keys).length === 0, '«Как было» — всё по умолчанию'); d.H.kback(); d.H.back(); d.H.resume(); }
  // ---------- кнопки на телефоне ----------
  { d.ui.setTouch(true); d.sim(0.1); const fire = () => d.ui.el('tb-fire').getBoundingClientRect(), zone = () => d.ui.el('stickzone').getBoundingClientRect();
    const f0 = fire(), z0 = zone(); d.H.opt('tbl', true); d.H.opt('tbk', 1.2); const f1 = fire(), z1 = zone();
    eq(f0.left > innerWidth / 2 && z0.left < 10 && f1.right < innerWidth / 2 && z1.right > innerWidth - 10, 'для левой руки: «Огонь» слева, стик справа');
    eq(Math.abs(f1.width / f0.width - 1.2) < 0.03 && I.padK === 1.2, 'размер кнопок ×1,2 (и ход стика): ' + (f1.width / f0.width).toFixed(2));
    d.H.opt('tba', 0.5); eq(Math.abs(+getComputedStyle(d.ui.el('tb-fire').parentElement).opacity - 0.5) < 0.01, 'видимость кнопок 0,5');
    eq(S.set.tb.left === true && S.set.tb.k === 1.2 && S.set.tb.a === 0.5, 'раскладка — в настройках устройства');
    d.H.opt('tbl', false); d.H.opt('tbk', 1); d.H.opt('tba', 1); d.ui.setTouch(false); I.touch = false; }
  // ---------- отдача геймпада ----------
  { const calls = []; const pad = { id: 'проба', connected: true, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })), vibrationActuator: { playEffect: (t, o) => { calls.push([t, o]); return Promise.resolve('complete'); } } };
    const was = navigator.getGamepads; navigator.getGamepads = () => [pad];
    free(); g.rumbleT = 0; g._shk = 0; g.shake = 0.6; d.sim(0.05); /* толчок кадра, как от взрыва рядом */
    eq(calls.length >= 1 && calls[0][0] === 'dual-rumble' && calls[0][1].strongMagnitude > 0.5 && calls[0][1].strongMagnitude <= 1 && calls[0][1].duration > 100, 'толчок как от взрыва — геймпад дрогнул: ' + (calls[0] ? calls[0][1].strongMagnitude.toFixed(2) + ' на ' + calls[0][1].duration + ' мс' : 'нет'));
    S.set.rumble = false; calls.length = 0; g.rumbleT = 0; d.sim(1.5); g._shk = 0; g.shake = 0.6; d.sim(0.05); eq(calls.length === 0, 'отдача выключена — тихо'); S.set.rumble = true;
    { const u = spyOn('use'), m = spyOn('map'); pad.buttons[0].pressed = true; pad.buttons[8].pressed = true; I.enabled = true; I.poll(); pad.buttons[0].pressed = false; pad.buttons[8].pressed = false; I.poll(); pad.axes[0] = 1; I.poll(); const mag = I.mag; pad.axes[0] = 0; I.poll();
      eq(u.n === 1 && m.n === 1 && mag > 0.9, 'геймпад: A — «Дело», Back — карта, стик — ходьба'); u.off(); m.off(); }
    navigator.getGamepads = was; free(); }
  // ---------- фоторежим ----------
  { free(); g.forceNight = null; const ne = M.nearestEdge(h.x + 15, h.z), c = V.spawn('rush', null, ne.px, ne.pz, 0, {}); h.place(c.x + Math.cos(c.a) * 1.7, c.z - Math.sin(c.a) * 1.7, 0); g.enter(); d.sim(0.2);
    const t0 = S.time, gt = g.time; d.H.photo(); eq(d.G.state === 'photo' && d.engine.mode === 'chase' && d.ui.el('hud').classList.contains('off'), 'фоторежим: мир на паузе, камера с перспективой, экран без интерфейса');
    d.H.photoFilter(); eq(d.engine.post.fx.filter === 6 && d.ui.el('ph-f').textContent === 'Фильтр: Неон-Бэй', 'фильтр «Неон-Бэй»');
    d.H.photoTime(); d.H.photoTime(); d.H.photoTime(); eq(S.time === 1380 && g.night > 0.99 && d.ui.el('ph-t').textContent === 'Время: Ночь', 'время «Ночь»: на снимке ночь');
    { const ph = d.photo, o = new d.THREE.Vector3(), t = new d.THREE.Vector3(); let bad = 0; const H0 = { x: -150, y: 0, z: 76, car: false }; const B = M.blocks[5]; const T = { x: (B.x0 + B.x1) / 2, y: 0, z: B.z1 + 3, car: false };
      for (let i = 0; i < 24; i++) { ph.yaw = i / 24 * Math.PI * 2; ph.pitch = 0.2; ph.dist = 30; ph.eye(T, o, t); if (o.y < d.PHOTO.roof && M.surface(o.x, o.z) === 'block' && ph.used > d.PHOTO.dist[0] + 0.01) bad++; }
      eq(bad === 0, 'камера не встаёт внутрь дома: подтягивается к герою (из 24 сторон плохих ' + bad + ')'); }
    d.G.hold = false; d.H.photoShot(); { const w0 = performance.now(); while (d.photo.shots < 1 && performance.now() - w0 < 40000) await new Promise(r => setTimeout(r, 250)); } d.G.hold = true; /* снимок — в цикле кадра: первый кадр с перспективой собирает шейдеры долго */
    eq(d.photo.shots === 1 && !d.ui.el('ph-prev').classList.contains('hide') && d.ui.el('ph-save').href.startsWith('blob:') && S.stats.photos === 1, 'снимок: картинка и «Сохранить» (' + (d.G.snapErr || 'без ошибок') + ')');
    I.on.pause(); eq(d.G.state === 'photo' && d.ui.el('ph-prev').classList.contains('hide'), 'Esc — закрыть снимок');
    eq(g.time === gt, 'пока снимают — игра стоит');
    I.on.pause(); eq(d.G.state === 'pause' && S.time === t0 && d.engine.mode === 'iso' && d.engine.post.fx.filter === 0, 'Esc ещё раз — назад на паузу: время и вид прежние');
    d.H.resume(); I.on.photo(); eq(d.G.state === 'photo', 'клавиша фоторежима (K) — прямо из игры'); I.on.photo(); eq(d.G.state === 'pause', 'K ещё раз — выход'); d.H.resume(); free(); }
`);

// этап 12.1: доделки — продавцы на рынке; вазоны бьются, мотороллеры падают
await run('доделки', `
  await d.G.all; fresh(); g.police.off = true; g.god = true; d.sim(0.1);
  const P = g.peds, VS = P.vendors, M = d.MAP, K = g.knock, V = g.vehicles;
  const inStall = (x, z) => M.colliders.rects.some(r => r.tag === 'stall' && x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1);
  eq(VS.length === 12 && VS.every(w => w.st === 'post' && Math.hypot(w.p.x - w.post.x, w.p.z - w.post.z) < 0.1), 'продавцов на рынке ' + VS.length + ': все у своих прилавков');
  const N = VS.filter(w => Math.cos(w.post.a) > 0), SR = VS.filter(w => Math.cos(w.post.a) < 0);
  eq(N.length === 6 && SR.length === 6 && N.every(w => !inStall(w.post.x, w.post.z)) && SR.every(w => inStall(w.post.x, w.post.z)), 'северный ряд — у прилавка со стороны улочки (навес их не прячет), южный — за прилавком');
  eq(g.crates.items.every(it => VS.every(w => Math.hypot(it.x - w.post.x, it.z - w.post.z) > it.K.r + 0.3)), 'ящики с фруктами не стоят на месте продавцов');
  const w0 = N[1]; tp(w0.post.x + 1.5, w0.post.z + 3, Math.PI); let waved = false; for (let t = 0; t < 16; t += 0.1) { d.sim(0.1); if (w0.p.wave) waved = true; }
  const fa = Math.atan2(h.x - w0.p.x, h.z - w0.p.z), da = Math.abs(Math.atan2(Math.sin(w0.p.a - fa), Math.cos(w0.p.a - fa)));
  eq(waved && da < 0.3, 'продавец поворачивается к герою и машет рукой — зовёт к прилавку');
  P.scare(w0.p.x + 1, w0.p.z + 1.5, 25, 1); d.sim(1.5);
  const hid = VS.filter(w => w.st === 'hide'), ran = VS.filter(w => w.st === 'flee');
  eq(hid.length >= 6 && ran.includes(w0) && hid.every(w => w.p.act === 'cower'), 'выстрел на улочке: за прилавок прячутся ' + hid.length + ', убегает ' + ran.length + ' — тот, что совсем рядом');
  eq(N.filter(w => w.st === 'hide').every(w => inStall(w.p.x, w.p.z)), 'спрятавшиеся из северного ряда — за прилавком, под навесом');
  const atPost = () => VS.every(w => w.st === 'post' && Math.hypot(w.p.x - w.post.x, w.p.z - w.post.z) < 0.2); let tq = 0; while (tq < 60 && !atPost()) { d.sim(1); tq++; }
  eq(atPost(), 'стало тихо — через ' + tq + ' с все снова у своих прилавков' + (atPost() ? '' : ' [не на месте: ' + VS.filter(w => !(w.st === 'post' && Math.hypot(w.p.x - w.post.x, w.p.z - w.post.z) < 0.2)).map(w => w.st + ' ' + Math.hypot(w.p.x - w.post.x, w.p.z - w.post.z).toFixed(1) + ' м').join(', ') + ']'));
  P.hurt(w0, 100, w0.p.x + 1, w0.p.z, 'shot'); d.sim(0.2); const down = w0.st === 'down'; tp(w0.post.x + 200, w0.post.z); for (let t = 0; t < 120 && w0.st !== 'post'; t += 2) d.sim(2); // скорая может увезти — потом он снова в городе
  eq(down && w0.st === 'post' && Math.hypot(w0.p.x - w0.post.x, w0.p.z - w0.post.z) < 0.1, 'убитый продавец потом, когда героя нет рядом, снова стоит у своего прилавка');
  // вазоны и мотороллеры
  K.link(); const pots = M.colliders.circles.filter(o => o.tag === 'pot' && o.kn), scs = M.colliders.circles.filter(o => o.tag === 'scooter');
  eq(K.ready && pots.length > 400 && scs.length > 30 && scs.every(o => o.kn), 'сбиваемых вазонов ' + pots.length + ', мотороллеров ' + scs.length + ' — все привязаны к своим моделям');
  const runway = o => { for (const [ax, az] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { let ok = true; for (let s = 1.5; s < 15; s += 1.5) { const x = o.x - ax * s, z = o.z - az * s, q = { x, z }; M.pushOut(q, 1.3); if (Math.hypot(q.x - x, q.z - z) > 0.01 || M.surface(x, z) === 'water') { ok = false; break; } } if (ok) return [ax, az]; } return null; };
  const ram = (o, dist, thr, T) => { const [ax, az] = runway(o); for (const q of [...g.traffic.cars]) if (Math.hypot(q.x - o.x, q.z - o.z) < 24) g.traffic.removeCar(q); for (const q of [...V.list]) if (!q.tag && !q.mine && Math.hypot(q.x - o.x, q.z - o.z) < 18) V.remove(q); /* на пути к вазону — ни машины потока, ни брошенной */ const c = V.spawn('sedan', null, o.x - ax * dist, o.z - az * dist, Math.atan2(ax, az), {}); tp(c.x + az * 1.6, c.z - ax * 1.6); g.enter(); drive(thr); let t = 0, v = 0; while (!o.dead && t < T) { v = Math.max(v, c.speed); d.sim(0.02); t += 0.02; } return [c, v]; };
  const near = (L) => L.sort((a, b) => Math.hypot(a.x - h.x, a.z - h.z) - Math.hypot(b.x - h.x, b.z - h.z));
  tp(-40, 20); d.sim(0.2);
  const road = o => { const r = runway(o); return r && M.surface(o.x - r[0] * 7, o.z - r[1] * 7) === 'road' && M.surface(o.x - r[0] * 12, o.z - r[1] * 12) === 'road'; };
  const pot = near(pots.filter(o => !o.dead && road(o)))[0], PS = pot.kn.S, pi = pot.kn.i;
  const [c0, v0] = ram(pot, 3.2, 0.25, 1.6); eq(!pot.dead && PS.gone[pi] === 0, 'на малой скорости (' + (v0 * 3.6).toFixed(0) + ' км/ч) вазон стоит');
  g.leaveCar(true); V.remove(c0); d.sim(0.3);
  const ch0 = g.fx.chunks.count, fl0 = K.fly.length; const [c1, v1] = ram(pot, 13, 1, 6); d.sim(0.1);
  eq(pot.dead && PS.gone[pi] === 1 && g.fx.chunks.count - ch0 >= 25 && K.fly.length === fl0 && c1.speed > v1 * 0.7, 'на скорости ' + (v1 * 3.6).toFixed(0) + ' км/ч вазон разбит: черепков, земли и цветов ' + (g.fx.chunks.count - ch0) + ', препятствия нет, машина едет дальше (' + (c1.speed * 3.6).toFixed(0) + ' км/ч)');
  g.leaveCar(true); V.remove(c1); d.sim(0.3);
  const pot2 = near(pots.filter(o => !o.dead && o !== pot))[0]; const lh = g.lowHit(pot2.x - 6, pot2.z, 1, 0, 12); g.propShot(pot2, pot2.x, pot2.z, 1, 0);
  eq(lh && lh.o === pot2 && pot2.dead, 'вазон на линии огня ловит пулю и бьётся');
  const sc = near(scs.filter(o => !o.dead && runway(o)))[0]; const [c2, v2] = ram(sc, 13, 1, 6); drive(-1); d.sim(2.5); drive(0); d.sim(1.5);
  const f = K.fly.find(q => q.o === sc);
  eq(sc.dead && f && f.rest > 0 && Math.abs(Math.sin(f.tilt)) > 0.99, 'мотороллер от удара (' + (v2 * 3.6).toFixed(0) + ' км/ч) падает и лежит на боку');
  g.leaveCar(true); V.remove(c2); tp(pot.x + 300, pot.z); K.update(60, h.x, h.z, null, null, null);
  const back = o => M.colliders.circles.find(q => q.tag === o.tag && Math.hypot(q.x - o.x, q.z - o.z) < 0.01 && q.kn && !q.dead);
  eq(back(pot) && back(pot2) && back(sc) && PS.gone[pi] === 0 && !K.fly.some(q => q.o === sc), 'через минуту, когда героя нет рядом, вазоны и мотороллер снова на местах');
  // часть 12.2: пешая погоня — след героя, погоня за два угла дома, высадка у рынка
  fresh(); g.god = true; const PO = g.police, TC = g.traffic.cars.filter(c => c.cop), PC = g.peds.walkers.filter(w => w.cop && !w.held);
  for (const c of TC) c.cop = false; for (const w of PC) w.held = true; // за углом — только свой полицейский: без патрульных машин и постовых
  const free = (x, z) => { const q = { x, z }; M.pushOut(q, 0.5); return Math.hypot(q.x - x, q.z - z) < 0.01 && M.surface(x, z) !== 'water'; };
  const B = M.colliders.rects.filter(o => o.tag === 'b' && o.x1 - o.x0 > 9 && o.x1 - o.x0 < 20 && o.z1 - o.z0 > 12 && o.z1 - o.z0 < 26).find(o => {
    for (let z = o.z1 - 22; z <= o.z1 + 2; z += 1) if (!free(o.x0 - 2, z)) return false;
    for (let x = o.x0 - 2; x <= o.x1 + 2; x += 1) if (!free(x, o.z1 + 2)) return false;
    for (let z = o.z1 - 9; z <= o.z1 + 2; z += 1) if (!free(o.x1 + 2, z)) return false;
    return M.rayHit(o.x0 - 2, o.z1 - 22, o.x0 - 2, o.z1 - 6, true) >= 1 && M.rayHit(o.x0 - 2, o.z1 + 2, o.x1 + 2, o.z1 - 7, true) < 1 && M.rayHit(o.x1 + 2, o.z1 + 1, o.x1 + 2, o.z1 - 7, true) >= 1; });
  const path = [[B.x0 - 2, B.z1 - 6], [B.x0 - 2, B.z1 + 2], [B.x1 + 2, B.z1 + 2], [B.x1 + 2, B.z1 - 7]];
  const chase = () => { PO.clear(true); PO.atLeast(2); PO.spawnT = 1e9; tp(path[0][0], path[0][1], Math.PI); d.sim(0.1); const ag = PO.addCop(B.x0 - 2, B.z1 - 22, 0, {}); d.sim(0.3);
    for (let i = 1; i < path.length; i++) { const [ax, az] = path[i - 1], [bx, bz] = path[i], L = Math.hypot(bx - ax, bz - az), a = Math.atan2(bx - ax, bz - az); for (let s = 0; s < L; s += 6.5 * 0.05) { h.place(ax + (bx - ax) * s / L, az + (bz - az) * s / L, a); d.sim(0.05); } }
    h.place(path[3][0], path[3][1], 0); const T = PO.trail.map(q => [q.x, q.z]); let found = -1;
    for (let t = 0; t < 14; t += 0.1) { d.sim(0.1); if (!PO.cops.includes(ag)) break; if (Math.hypot(ag.p.x - h.x, ag.p.z - h.z) < 6) { found = +t.toFixed(1); break; } }
    return { found, T, stars: PO.stars }; };
  g.busted = () => {}; /* арест посреди проверки обрывал след */ const tt = PO.trailTarget; PO.trailTarget = () => null; const old = chase(); PO.trailTarget = tt; // как было до этапа 12: к месту, где видели, и поиск вокруг
  const tr0 = PO.stats12.trail; let now = chase(); for (let k = 0; k < 2 && (now.found < 0 || now.T.length < 20); k++) now = chase(); /* прохожий или машина могут заслонить героя в первую же секунду */ const T = now.T, gap = T.slice(1).map((q, i) => Math.hypot(q[0] - T[i][0], q[1] - T[i][1]));
  delete g.busted; eq(T.length >= 20 && gap.every(g2 => g2 >= 1.2 && g2 < 1.6), 'за пешим героем остаётся след: ' + T.length + ' точек через 1,2–1,6 м');
  eq(now.found >= 0 && PO.stats12.trail > tr0, 'полицейский бежит по следу за два угла дома и находит героя через ' + String(now.found).replace('.', ',') + ' с (как было — ' + (old.found >= 0 ? 'нашёл через ' + String(old.found).replace('.', ',') + ' с' : 'не нашёл, розыск ' + (old.stars ? 'не снят' : 'снят')) + ')');
  { const c = V.spawn('sedan', null, h.x + 2.5, h.z, 0, {}); tp(c.x - 1.6, c.z); g.enter(); d.sim(0.3); eq(PO.trail.length === 0, 'сел в машину — следа нет: за машиной гонятся машины'); g.leaveCar(true); V.remove(c); }
  for (const c of TC) c.cop = true; for (const w of PC) w.held = false;
  { const L = M.blocks.find(b => b.lane).lane; tp((L.x0 + L.x1) / 2 + 2, L.z + 1); d.sim(0.3); PO.clear(true); PO.atLeast(2); PO.spawnT = 0; PO.lastSeen.x = h.x; PO.lastSeen.z = h.z; // подмога снова разрешена: в погоне за углом её не было
    const ne = M.nearestEdge(h.x, h.z), f0 = PO.stats12.far; let stop = null, reach = -1;
    for (let t = 0; t < 60; t += 0.25) { d.sim(0.25); if (!stop) { const c = g.traffic.cars.find(q => q.cop && q.hot && q.v < 0.5 && Math.hypot(q.x - ne.px, q.z - ne.pz) < 32); if (c) stop = [t, Math.hypot(c.x - h.x, c.z - h.z)]; }
      if (PO.cops.some(a => Math.hypot(a.p.x - h.x, a.p.z - h.z) < 4)) { reach = t; break; } }
    eq(ne.d - ne.e.hw > 25 && stop && PO.stats12.far > f0 && reach > 0, 'герой в середине рынка (' + (ne.d - ne.e.hw).toFixed(0) + ' м от дороги): патрульная встала у въезда на улочку в ' + (stop ? stop[1].toFixed(0) : '?') + ' м от него, полицейские вышли и через ' + (stop && reach > 0 ? (reach - stop[0]).toFixed(0) : '?') + ' с у героя' + (stop && reach > 0 ? '' : ' (патрульных ' + g.traffic.cars.filter(q => q.cop).length + ', в погоне ' + g.traffic.cars.filter(q => q.cop && q.hot).map(q => Math.hypot(q.x - h.x, q.z - h.z).toFixed(0) + ' м: ребро ' + q.e.id + (g.traffic.aim ? '/' + g.traffic.aim.e.id : '') + ', до точки дороги ' + Math.hypot(q.x - ne.px, q.z - ne.pz).toFixed(0) + ' м, v ' + q.v.toFixed(1) + ', st ' + q.st + (q.halt ? ', halt' : '') + (q.flip ? ', flip' : '') + ', out ' + (q.out || 0) + ', след ' + (q.deployed ? (q.deployed - PO.time).toFixed(0) : '-')).join('; ') + ', звёзд ' + PO.stars + ', следов ' + PO.trail.length + ')')); }
  PO.clear(true);
  // часть 12.3: свет фар на стенах, волны на глади
  { g.police.off = true; const o = M.colliders.rects.find(q => q.tag === 'b' && q.t === 0 && q.x0 < -125 && q.x1 > -125 && q.z0 < -130 && q.z1 > -130);
    const r = d.WALL.wallHit(-125, o.z1 + 9, 0, -1, 12);
    eq(r && Math.abs(r.t - 9) < 0.05 && r.nx === 0 && r.nz === 1, 'луч фар упирается в стену дома через 9 м — к стене лицом');
    g.forceNight = 1; for (const q of V.list.filter(q => Math.hypot(q.x + 125, q.z - o.z1 - 7.5) < 9)) V.remove(q); /* там парковка: чужая машина мешала */ const c = V.spawn('sedan', null, -125, o.z1 + 7.5, Math.PI, {}); tp(c.x + 1.7, c.z); g.enter(); d.sim(0.4);
    const WB = g.wallBeams, sp = WB.pool.filter(m => m.visible), bm = h.car.beam, k = bm.scale.z, uv = bm.geometry.attributes.uv;
    eq(h.car === c && sp.length === 1 && Math.abs(sp[0].position.z - (o.z1 + 0.06)) < 0.02 && sp[0].material.color.r > 0.8 && k < 0.6 && Math.abs(uv.getY(2) - (1 - k)) < 1e-6,
      'ночью фары кладут пятно на стену (яркость ' + (sp[0] ? sp[0].material.color.r.toFixed(2) : '?') + '), а свет на земле кончается у стены: ' + (k * 12.5).toFixed(1).replace('.', ',') + ' м из 12,5 — обрезан, не сжат');
    g.forceNight = 0; d.sim(0.3); eq(WB.pool.every(m => !m.visible) && bm.scale.z === 1, 'днём пятна на стене нет, свет на земле — во всю длину');
    g.forceNight = 1; h.car.a = 0; d.sim(0.4); eq(WB.pool.every(m => !m.visible) && bm.scale.z === 1, 'ночью машина отвернулась от стены — пятна нет');
    g.leaveCar(true); V.remove(c); g.forceNight = null; d.sim(0.1);
    const Wt = d.WATER, sw = (t, rn = 0) => Wt.swellAt(454, -25, t, rn); let mx = 0, cross = 0, prev = 0; for (let t = 0; t < 30; t += 0.25) { const v = sw(t).h; mx = Math.max(mx, Math.abs(v)); if (prev * v < 0) cross++; prev = v; }
    eq(Wt.openAt(454, -25) > 0.8 && Wt.openAt(382, -25) < 0.05 && Math.abs(Wt.swellAt(382, -25, 10).h) < 0.005 && mx > 0.12 && mx < 0.26 && cross >= 10,
      'волны на открытой воде: до ' + mx.toFixed(2).replace('.', ',') + ' м над гладью, за 30 с прошло ' + Math.round(cross / 2) + ' гребней; у берега гладь — там прибой и пена');
    eq(Math.abs(sw(10, 1).h / sw(10, 0).h - 1.6) < 0.001, 'в дождь волны на 60 % выше');
    const b = g.boats.list.filter(q => q.model && q.m).sort((p, q) => Wt.openAt(q.x, q.z) - Wt.openAt(p.x, p.z))[0]; const ys = [], hs = [];
    for (let i = 0; i < 40; i++) { d.sim(0.1); ys.push(b.m.position.y); hs.push(Wt.swellAt(b.x, b.z, g.time, g.weather.rain).h); }
    const res = Math.max(...ys.map((y, i) => Math.abs(y - (M.WATER_Y - b.draft) - hs[i]))), rg = Math.max(...hs) - Math.min(...hs); // остаток — своя качка катера, не больше 5 см
    eq(Wt.openAt(b.x, b.z) > 0.5 && res <= 0.0505 && rg > 0.05, 'катер в заливе качается на тех же волнах: его высота — гребень волны ± 5 см своей качки (волна за 4 с — ' + rg.toFixed(2).replace('.', ',') + ' м)'); }
  // этап 12.4: фонарь падает от удара машины и гаснет, встаёт — горит; витрины бьются от пули, машины и взрыва и потом их вставляют
  { const Ls = M.colliders.circles.filter(o => o.tag === 'lamp' && o.kn); eq(Ls.length > 200 && Ls.every(o => g.lampAt(o.x, o.z)), 'фонарей, которые можно сбить: ' + Ls.length + ' — у каждого запомнены ореол и световое пятно'); }
  { // подъезд к фонарю: по дороге вдоль бордюра, в 3 м от линии фонарей, под углом к столбу
    const runway = o => { const ne = M.nearestEdge(o.x, o.z), nl = Math.hypot(o.x - ne.px, o.z - ne.pz) || 1, nx = (o.x - ne.px) / nl, nz = (o.z - ne.pz) / nl;
      for (const sg of [1, -1]) { const sx = o.x - ne.e.dx * sg * 12 - nx * 3, sz = o.z - ne.e.dz * sg * 12 - nz * 3, L = Math.hypot(o.x - sx, o.z - sz), ax = (o.x - sx) / L, az = (o.z - sz) / L; let ok = M.surface(sx, sz) === 'road';
        for (let s = 1.5; ok && s < L - 1.2; s += 1) { const x = sx + ax * s, z = sz + az * s, q = { x, z }; M.pushOut(q, 1.0); if (Math.hypot(q.x - x, q.z - z) > 0.01) ok = false; }
        if (ok) return [ax, az, L]; } return null; };
    g.forceNight = 1; tp(-60, -20); d.sim(0.3);
    const o = M.colliders.circles.filter(q => q.tag === 'lamp' && q.kn && !q.dead && runway(q)).sort((a, b) => Math.hypot(a.x - h.x, a.z - h.z) - Math.hypot(b.x - h.x, b.z - h.z))[0];
    const r = g.lampAt(o.x, o.z), HA = g.world.haloMesh[r.k].geometry.attributes.color.array, sum = () => { let s = 0; for (let i = r.i0 * 3; i < r.i1 * 3; i++) s += HA[i]; return s; }, s0 = sum(), [ax, az, Ln] = runway(o);
    for (const q of [...g.traffic.cars]) if (Math.hypot(q.x - o.x, q.z - o.z) < 30) g.traffic.removeCar(q);
    const c = V.spawn('sedan', null, o.x - ax * Ln, o.z - az * Ln, Math.atan2(ax, az), {}); tp(c.x + az * 1.6, c.z - ax * 1.6); d.sim(0.05); g.enter(); drive(1);
    let t = 0; while (!o.dead && t < 4) { d.sim(0.02); t += 0.02; } d.sim(0.3); const v1 = c.speed; drive(0);
    eq(o.dead && h.car === c && v1 > 4, 'машина сбивает фонарь на ходу и едет дальше (' + (v1 * 3.6).toFixed(0) + ' км/ч после удара)');
    drive(-1); d.sim(1.2); drive(0); d.sim(1.3); const f = K.fly.find(q => q.o === o);
    const me = f && f.mesh.matrix.elements; eq(!!f && f.rest > 0 && Math.abs(f.tilt - Math.PI / 2) < 0.1 && !f.mesh.matrixAutoUpdate && Math.hypot(me[12] - o.x, me[14] - o.z) < 1 && s0 > 0 && r.dark && sum() === 0 && r.pool.off, 'фонарь падает и лежит у своего основания, ореол и световое пятно на земле гаснут');
    g.leaveCar(true); V.remove(c); const gn = K.gone.find(q => q.o === o); gn.t = 60; tp(o.x + 80, o.z + 80); d.sim(0.2);
    eq(!r.dark && sum() === s0 && !r.pool.off && M.colliders.circles.some(q => q.tag === 'lamp' && q.kn && !q.dead && q.x === o.x && q.z === o.z), 'фонарь снова стоит — и снова горит');
    g.forceNight = null; d.sim(0.1); }
  { const SW = d.SHOP.SHOP_WINS, SG = g.shopGlass, G = d.SHOP.SHOPGLASS, b0 = SG.stats.broken;
    const atWall = W => { const o = { x: W.x + W.nx * 0.6, z: W.z + W.nz * 0.6 }, q = { ...o }; M.pushOut(q, 0.3); const i = { x: W.x - W.nx * 0.6, z: W.z - W.nz * 0.6 }, j = { ...i }; M.pushOut(j, 0.3); return Math.hypot(q.x - o.x, q.z - o.z) < 0.01 && Math.hypot(j.x - i.x, j.z - i.z) > 0.01; };
    const front = (W, r) => { for (let s = r + 0.2; s < 14; s += 0.8) { const x = W.x + W.nx * s, z = W.z + W.nz * s, q = { x, z }; M.pushOut(q, r); if (Math.hypot(q.x - x, q.z - z) > 0.01) return s; } return 14; };
    const near = (L, x, z) => L.sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z))[0];
    eq(SW.length > 150 && SW.filter(atWall).length >= SW.length * 0.95 && SG.brokenCount === 0, 'витрин на первых этажах: ' + SW.length + ' — стёкла на фасадах, все целые');
    const A = near(SW.filter(W => atWall(W) && front(W, 0.5) > 6), -178, -44); tp(A.x + A.nx * 5, A.z + A.nz * 5); d.sim(0.1); S.guns.pistol = 1; S.ammo.pistol = 30; h.cycle(S, 1, 'pistol'); d.sim(0.2);
    for (let i = 0; i < 40 && g.trace(h.x, 1.15, h.z, -A.nx, -A.nz, 0, h.gun.range, null).kind !== 'wall'; i++) d.sim(0.25); // прохожий на линии выстрела (2 случая из 60) — ждём, пока отойдёт
    const m0 = g.fx.marks || 0; g.shoot(h.x, 1.15, h.z, -A.nx, -A.nz, h.gun, null); const hole = A.broken && A.broken.m;
    eq(!!hole && hole.visible && Math.hypot(hole.position.x - A.x - A.nx * G.gap, hole.position.z - A.z - A.nz * G.gap) < 0.01 && hole.scale.x === A.w && hole.scale.y === A.h && (g.fx.marks || 0) === m0 && SG.brokenCount === 1,
      'пуля бьёт витрину: в проёме пробоина с осколками по краям, следа от пули нет');
    g.shoot(h.x, 1.15, h.z, -A.nx, -A.nz, h.gun, null); eq(SG.brokenCount === 1 && SG.stats.broken === b0 + 1, 'выстрел в пробоину ничего не бьёт второй раз');
    g.forceNight = 1; d.sim(0.3); const cn = SG.mat.color.r; g.forceNight = 0; d.sim(0.3); const cd = SG.mat.color.r; g.forceNight = null;
    eq(cn < 0.5 && cd > 0.95, 'ночью пробоина темнее: в лавке не горит свет (' + cn.toFixed(2).replace('.', ',') + ' против ' + cd.toFixed(2).replace('.', ',') + ' днём)');
    const B = near(SW.filter(W => W !== A && atWall(W) && front(W, 1.2) >= 12), h.x, h.z);
    for (const q of [...g.traffic.cars]) if (Math.hypot(q.x - B.x, q.z - B.z) < 30) g.traffic.removeCar(q); for (const q of [...V.list]) if (!q.tag && !q.mine && Math.hypot(q.x - B.x, q.z - B.z) < 14) V.remove(q);
    const c = V.spawn('sedan', null, B.x + B.nx * 11, B.z + B.nz * 11, Math.atan2(-B.nx, -B.nz), {}); tp(c.x - B.nz * 1.6, c.z + B.nx * 1.6); d.sim(0.05); g.enter(); drive(1);
    let t = 0, v = 0; while (!B.broken && t < 5) { v = c.speed; d.sim(0.02); t += 0.02; } drive(0); d.sim(0.2);
    eq(!!B.broken && h.car === c && c.hp > 50, 'машина въезжает в витрину на ' + (v * 3.6).toFixed(0) + ' км/ч — стекло вдребезги, машина цела (' + c.hp.toFixed(0) + ')');
    g.leaveCar(true); V.remove(c); const C = near(SW.filter(W => !W.broken && atWall(W) && front(W, 1.2) > 5), h.x, h.z);
    const e = V.spawn('sedan', null, C.x + C.nx * 3.2, C.z + C.nz * 3.2, Math.atan2(-C.nz, C.nx), {}); tp(C.x + C.nx * 14, C.z + C.nz * 14); d.sim(0.1); V.explode(e); d.sim(0.2);
    eq(!!C.broken, 'взрыв машины выбивает витрину рядом'); V.remove(e);
    const hb = B.broken.m; tp(B.x + B.nx * 8, B.z + B.nz * 8); B.broken.t = G.back + 1; d.sim(0.2); const stay = !!B.broken; tp(B.x + 90, B.z + 90); d.sim(0.2);
    eq(stay && !B.broken && !hb.visible && !!A.broken, 'через ' + G.back + ' с витрину вставляют, но не на глазах у героя');
    fresh(); eq(SG.brokenCount === 0 && SG.pool.every(m => !m.visible), 'новая игра — все витрины целые'); }
`);

// этап 13.1: виды камеры — классика, следом, от третьего лица, сверху
await run('виды камеры', `
  const CV = g.camv, E = d.engine, VW = d.CAMVIEW.VIEW, CAMV = d.CAMVIEW.CAMV, M = d.MAP, V = g.vehicles, aimNow = (n = 1) => { for (let i = 0; i < n; i++) CV.aim('play', g, 0, 1 / 30); };
  const behind = (px, pz) => { const c = E.camera.position; return (c.x - px) * VW.f.x + (c.z - pz) * VW.f.z; };
  fresh(); g.police.off = true; S.set.cam = 'iso'; d.input.on.cam(); const seq = [S.set.cam]; for (let i = 0; i < 3; i++) { d.input.on.cam(); seq.push(S.set.cam); }
  eq(seq.join(' ') === 'follow chase top iso', 'клавиша вида камеры перебирает виды по кругу: ' + seq.join(' → '));
  S.set.cam = 'chase'; CV.snap = true; aimNow(2);
  eq(E.mode === 'chase' && E.camera === E.persp && E.sky.mesh.visible && VW.mode === 'chase', 'от третьего лица — камера с перспективой и небом');
  { const c = E.camera.position, b = behind(h.x, h.z); eq(b < -2.5 && b > -6 && c.y > 1.2 && c.y < 3.6, 'пешком камера за спиной героя (' + (-b).toFixed(1).replace('.', ',') + ' м сзади, ' + c.y.toFixed(1).replace('.', ',') + ' м над землёй)'); }
  { const K = d.input.keys, code = d.input.map.up; K.add(code); d.input.poll(); const mx = d.input.mx, mz = d.input.mz; K.delete(code); d.input.poll();
    eq(Math.abs(mx - VW.f.x) < 0.01 && Math.abs(mz - VW.f.z) < 0.01, '«вперёд» — от камеры, куда она смотрит'); }
  { const p = g.screenToGround(E.width / 2, E.height / 2, 1), f = (p.x - h.x) * VW.f.x + (p.z - h.z) * VW.f.z; eq(f > 6 && f < 161, 'мышь целится в точку перед героем, куда смотрит камера (' + f.toFixed(0) + ' м)'); }
  { // спиной к стене дома: камера не уходит в дом, а встаёт ближе и чуть выше
    const B = M.colliders.rects.filter(o => o.tag === 'b' && o.x1 - o.x0 > 8 && !o.dead).find(o => { const q = { x: (o.x0 + o.x1) / 2, z: o.z1 + 1.3 }, q0 = { ...q }; M.pushOut(q, 0.5); return Math.hypot(q.x - q0.x, q.z - q0.z) < 0.01 && M.surface(q.x, q.z) !== 'water'; });
    tp((B.x0 + B.x1) / 2, B.z1 + 1.3); d.sim(0.1); CV.yaw = Math.PI; CV.snap = false; CV.camD = 1; aimNow(8);
    const c = E.camera.position, q = { x: c.x, z: c.z }; M.pushOut(q, 0.05); const inside = Math.hypot(q.x - c.x, q.z - c.z) > 0.001 || (c.x > B.x0 && c.x < B.x1 && c.z > B.z0 && c.z < B.z1);
    eq(CV.camD < 0.6 && inside === (d.U.uTpN.value.x > 0.5) && Math.hypot(c.x - h.x, c.z - h.z) > 1.3, 'спиной к дому камера не ближе 1,3 м к герою (' + (CV.camD * 100).toFixed(0) + ' % расстояния), а стена перед ним не рисуется');
    tp((B.x0 + B.x1) / 2, B.z1 + 3.4); d.sim(0.1); CV.yaw = Math.PI; CV.snap = false; CV.camD = 1; aimNow(8); eq(c.z > B.z1 + 0.2 && d.U.uTpN.value.x === 0, 'стена в 3,4 м — камера встаёт перед ней: до стены ' + (c.z - B.z1).toFixed(2) + ' м'); }
  { // в машине: камера за машиной, ниже светофоров; машины потока дальше 0,55 дальности не рисуются
    fresh(); g.police.off = true; S.set.cam = 'chase'; const e = M.nearestEdge(h.x, h.z), c = V.spawn('sedan', null, e.px, e.pz, Math.atan2(e.e.dx, e.e.dz), {}); tp(c.x + e.e.dz * 1.6, c.z - e.e.dx * 1.6); d.sim(0.1); g.enter(); drive(0.6); d.sim(1.5); drive(0); CV.snap = true; aimNow(2);
    const fx = Math.sin(c.a), fz = Math.cos(c.a), cp = E.camera.position, b = (cp.x - c.x) * fx + (cp.z - c.z) * fz; eq(h.car === c && b < -5 && cp.y < 4, 'в машине камера сзади: ' + (-b).toFixed(1).replace('.', ',') + ' м за машиной, ' + cp.y.toFixed(1).replace('.', ',') + ' м над дорогой');
    const far = E.persp.far * 0.55, T = g.traffic.cars.filter(q => q.mesh), bad = T.filter(q => (Math.hypot(q.x - cp.x, q.z - cp.z) < far) !== q.mesh.visible).length;
    eq(T.length > 5 && bad === 0, 'машины потока дальше ' + Math.round(far) + ' м не рисуются, ближе — рисуются'); }
  S.set.cam = 'follow'; CV.snap = true; aimNow(2);
  { const cp = E.camera.position, c = h.car; eq(E.mode === 'follow' && !E.sky.mesh.visible && cp.y > 15 && behind(c.x, c.z) < -8, 'следом — сверху и сзади (' + cp.y.toFixed(0) + ' м высоты)'); }
  S.set.cam = 'top'; CV.snap = true; aimNow(2);
  { const cp = E.camera.position; eq(E.mode === 'top' && cp.y > 15 && Math.abs(VW.f.x) < 1e-6 && Math.abs(VW.f.z + 1) < 1e-6 && Math.hypot(cp.x - g.cam.x, cp.z - g.cam.z) < 0.5, 'сверху — над героем, север вверху'); }
  { const H = g.heli; H.x = h.x + 10; H.z = h.z + 5; H.y = 26; const s = H.seenAt({}); eq(s.x === H.x && s.z === H.z, 'вертолёт в видах с перспективой ловят там, где он есть'); }
  S.set.cam = 'iso'; aimNow(2);
  eq(E.mode === 'iso' && E.camera === E.ortho && !E.sky.mesh.visible && Math.abs(VW.yaw - 33 * Math.PI / 180) < 1e-6 && g.traffic.cars.every(q => !q.mesh || q.mesh.visible), 'классика — как была: изометрия, все машины видны');
  { g.leaveCar(true); const bk = g.halls.byId.bank; g.halls.open(bk, 6000); const r = bk.rect; tp((r.x0 + r.x1) / 2, (r.z0 + r.z1) / 2); S.set.cam = 'chase'; aimNow(2);
    eq(g.halls.inside(h.x, h.z) && E.mode === 'iso', 'в зале налёта — классика, даже если выбран вид от третьего лица'); g.halls.close(); aimNow(1); eq(E.mode === 'chase', 'вышли из зала — снова от третьего лица'); }
  // этап 13.2: мышь и палец поворачивают камеру, прицел — в середину экрана
  { fresh(); g.police.off = true; S.set.cam = 'chase'; CV.snap = true; aimNow(2); const f0 = { ...VW.f }, r0 = { ...VW.r }, y0 = CV.yaw;
    CV.look(200, 0, 1); aimNow(1); const turned = Math.abs(Math.atan2(Math.sin(y0 - CV.yaw), Math.cos(y0 - CV.yaw)) - 200 * CAMV.look.k) < 1e-6;
    eq(turned && VW.f.x * r0.x + VW.f.z * r0.z > 0.5, 'мышь вправо — камера поворачивается вправо (' + (200 * CAMV.look.k * 57.3).toFixed(0) + '° на 200 точек)');
    const ey0 = E.camera.position.y; CV.look(0, 260, 1); aimNow(3); const ey1 = E.camera.position.y; CV.look(0, 9000, 1); const pHi = CV.pitch; CV.look(0, -9000, 1); aimNow(3); const ey2 = E.camera.position.y;
    eq(ey1 > ey0 + 0.8 && pHi <= CAMV.look.pitch[1] + 1e-9 && CV.pitch >= CAMV.look.pitch[0] - 1e-9 && ey2 >= h.p.y + 0.35 - 1e-6 && ey2 < ey0, 'мышь вниз — камера выше над героем, вверх — ниже плеча (наклон в пределах, над землёй)'); CV.pitch = 0; }
  { CV.locked = true; CV.look(1, 0, 1); const y0 = CV.yaw; g.auto = () => ({ thr: 0, steer: 0, hand: false, abs: null, mx: (VW.f.x + VW.r.x) * 0.7, mz: (VW.f.z + VW.r.z) * 0.7, mag: 1, fire: false, run: false });
    for (let i = 0; i < 40; i++) { d.sim(1 / 30); aimNow(1); } const still = Math.abs(CV.yaw - y0) < 1e-6; CV.locked = false; CV.manT = 3.5; for (let i = 0; i < 40; i++) { d.sim(1 / 30); aimNow(1); } g.auto = null;
    eq(still && Math.abs(CV.yaw - y0) > 0.02, 'с мышью пешком камера поворачивается только мышью; пальцем — через 3 с снова сама за героем'); }
  { const I = d.input, c = I.canvas, ev = (t, x) => c.dispatchEvent(new PointerEvent(t, { pointerId: 7, pointerType: 'touch', clientX: x, clientY: 300, bubbles: true }));
    I.lookOn = true; ev('pointerdown', 900); ev('pointermove', 1000); const L = I.takeLook({}); ev('pointerup', 1000); I.lookOn = false; I.touch = false;
    eq(Math.abs(L.dx - 230) < 1e-6 && I.look.id === -1, 'палец по экрану поворачивает камеру: 100 точек — ' + Math.round(L.dx) + ' точек поворота'); }
  { S.guns.pistol = 1; S.ammo.pistol = 30; g.cycle(1, 'pistol'); h.a = Math.atan2(VW.r.x, VW.r.z); const I = d.input; I.touch = true; const a1 = g.aimDir(false); const ok1 = a1.x * VW.f.x + a1.z * VW.f.z > 0.95; I.touch = false;
    I.mouse.used = true; I.mouse.at = performance.now(); I.mouse.x = E.width / 2; I.mouse.y = E.height / 2; const a2 = g.aimDir(false); const ok2 = a2.x * VW.f.x + a2.z * VW.f.z > 0.95; I.mouse.used = false; I.mouse.at = -1e9;
    eq(ok1 && ok2, 'от третьего лица стреляют туда, куда смотрит камера: и пальцем (герой смотрел вбок), и мышью — в середину экрана'); }
  { const st0 = d.G.state; d.G.lockSkip = false; d.input.onLock(false); const paused = d.G.state === 'pause'; d.H.resume();
    eq(st0 === 'play' && paused && d.G.state === 'play', 'отпустили мышь (Esc) в игре — пауза'); }
  { fresh(); g.police.off = true; S.set.cam = 'chase'; const e = M.nearestEdge(h.x, h.z), c = V.spawn('sedan', null, e.px, e.pz, Math.atan2(e.e.dx, e.e.dz), {}); tp(c.x + e.e.dz * 1.6, c.z - e.e.dx * 1.6); d.sim(0.1); g.enter(); CV.snap = true; aimNow(2);
    CV.look(400, 0, 1); aimNow(1); const off = Math.abs(Math.atan2(Math.sin(CV.yaw - c.a - Math.PI), Math.cos(CV.yaw - c.a - Math.PI))); drive(0.5);
    for (let i = 0; i < 30; i++) { d.sim(1 / 30); aimNow(1); } const hold = Math.abs(Math.atan2(Math.sin(CV.yaw - c.a - Math.PI), Math.cos(CV.yaw - c.a - Math.PI)));
    for (let i = 0; i < 150; i++) { d.sim(1 / 30); aimNow(1); } drive(0); const back = Math.abs(Math.atan2(Math.sin(CV.yaw - c.a - Math.PI), Math.cos(CV.yaw - c.a - Math.PI)));
    eq(off > 1 && hold > 0.7 && back < 0.1, 'в машине мышью можно оглядеться: секунду камера держится, потом сама встаёт за машиной (' + (off * 57.3).toFixed(0) + '° → ' + (back * 57.3).toFixed(0) + '°)'); g.leaveCar(true); V.remove(c); }
  { fresh(); g.police.off = true; S.set.cam = 'chase'; CV.snap = true; aimNow(2); CV.look(0, 9000, 1); aimNow(3); const T3 = d.THREE, cam = E.camera, v = new T3.Vector3(h.x, ((h.p && h.p.y) || 0) + 1, h.z).project(cam), fw = new T3.Vector3(); cam.getWorldDirection(fw); const down = Math.asin(-fw.y);
    S.guns.pistol = 1; S.ammo.pistol = 30; g.cycle(1, 'pistol'); const I = d.input; I.mouse.used = true; I.mouse.at = performance.now(); I.mouse.x = E.width / 2; I.mouse.y = E.height / 2; const a = g.aimDir(false); I.mouse.used = false; I.mouse.at = -1e9;
    eq(down > 0.9 && Math.abs(v.x) < 0.6 && Math.abs(v.y) < 0.8 && a.x * VW.f.x + a.z * VW.f.z > 0.9, 'мышь вниз до упора — камера смотрит на героя сверху (' + (down * 57.3).toFixed(0) + '° вниз), он в кадре; стреляет он всё равно вперёд, не себе под ноги'); CV.pitch = 0; }
  { fresh(); g.police.off = true; S.set.cam = 'chase'; const e = M.nearestEdge(h.x, h.z), L = Math.hypot(e.e.dx, e.e.dz), ex = e.e.dx / L, ez = e.e.dz / L; tp(e.px, e.pz); d.sim(0.1); CV.snap = true; aimNow(1); CV.yaw = Math.atan2(-ex, -ez); CV.manT = 0; aimNow(2);
    S.guns.pistol = 1; S.ammo.pistol = 30; g.cycle(1, 'pistol'); const w = g.peds.walkers.find(q => q.st !== 'down' && !q.held); w.p.x = h.x + ex * 9; w.p.z = h.z + ez * 9; w.p.y = h.p.y || 0;
    const I = d.input, X = d.ui.el('xhair'); I.mouse.used = true; I.mouse.x = E.width / 2; I.mouse.y = E.height / 2; I.mouse.right = true; I.mouse.at = performance.now(); d.sim(1 / 30); w.p.x = h.x + ex * 9; w.p.z = h.z + ez * 9; d.sim(1 / 30); aimNow(1); d.CAMVIEW.camXhair('play');
    const t = g.aimT, lk = X.classList.contains('lock') && /translate/.test(X.style.transform), shown = d.ui.root.classList.contains('xh');
    I.mouse.right = false; I.mouse.used = false; I.mouse.at = -1e9; d.sim(1 / 30); d.CAMVIEW.camXhair('play'); const off = !X.classList.contains('lock') && !X.style.transform;
    eq(shown && t && t.ref === w && lk && off, 'прицелились (правая кнопка) — прицел переезжает на прохожего; отпустили — снова в середине экрана'); }
  { const I = d.input, C = d.CAMVIEW; I.touch = false; S.set.cam = 'chase'; aimNow(1); C.camLook('play'); C.camXhair('play'); const a1 = I.lockWant && I.lookOn && d.ui.root.classList.contains('unl');
    S.set.cam = 'iso'; aimNow(1); C.camLook('play'); C.camXhair('play'); const a2 = !I.lockWant && !I.lookOn && !d.ui.root.classList.contains('unl');
    I.touch = true; S.set.cam = 'chase'; aimNow(1); C.camLook('play'); C.camXhair('play'); const a3 = !I.lockWant && I.lookOn && !d.ui.root.classList.contains('unl'); I.touch = false; C.camLook('pause'); const a4 = !I.lockWant && !I.lookOn;
    eq(a1 && a2 && a3 && a4, 'мышь захватывается только от третьего лица в игре (подсказка «щёлкните по игре»), на телефоне — палец; в классике и на паузе — нет'); }
  { const G = d.G, I = d.input; G.lockSkip = false; I.onLock(false); const p1 = G.state === 'pause'; I.fireEv('pause'); const p2 = G.state === 'pause'; G.unlockAt = -1e9; I.fireEv('pause');
    eq(p1 && p2 && G.state === 'play', 'Esc отпустил мышь — пауза, и та же клавиша её сразу не снимает'); }
  { S.set.cam = 'chase'; aimNow(1); g.fx.update(0, E, 0); const U1 = g.fx.smoke.mat.uniforms, U2 = g.fx.fire.mat.uniforms, ok = Number.isFinite(U1.uPx.value) && U1.uPx.value > 100 && U1.uPersp.value === 1 && U2.uPersp.value === 1; const px1 = U1.uPx.value;
    S.set.cam = 'iso'; aimNow(1); g.fx.update(0, E, 0); eq(ok && U1.uPersp.value === 0 && Number.isFinite(U1.uPx.value), 'дым, огонь, брызги и следы пуль видны и в видах с перспективой (раньше пропадали): ' + Math.round(px1) + ' точек на метр в 1 м от камеры'); }
  { S.set.cam = 'chase'; CV.snap = true; aimNow(2); const cp = E.camera.position, a = g.pickups.add('health', cp.x, cp.z), b = g.pickups.add('health', h.x + VW.f.x * 8, h.z + VW.f.z * 8);
    g.pickups.update(0.1, h.x + 60, h.z + 60, 0.1, () => false); const ok = !a.sp.visible && b.sp.visible; g.pickups.remove(a); g.pickups.remove(b); S.set.cam = 'iso'; aimNow(1);
    eq(ok, 'от третьего лица значок у самой камеры (аптечка) прячется и не заслоняет экран; дальше — виден'); }
  // этап 13.3: окна на северных и западных стенах (в классике их не видно, от третьего лица стены были гладкими); город тот же
  { const n = d.CAMVIEW.BACKWIN.n, sw = d.SHOP.SHOP_WINS.length; eq(n > 1500 && sw === 386, 'окна на северных и западных стенах домов: ' + n + '; витрин на фасадах ' + sw + ' (с этапа 23 — и на Оушен-драйв)'); }
  S.set.cam = 'iso'; aimNow(1);
`);

// этап 11.3: английский — словарь, шаблоны, кавычки, числа, перевод интерфейса на лету (группа последняя: включает английский)
// этап 14 «Бой от третьего лица»: пули в 3D (в голову, над препятствием, в землю), прицел по лучу камеры, отметка попадания, отдача
await run('бой от третьего лица', `
  const CV = g.camv, E = d.engine, VW = d.CAMVIEW.VIEW, M = d.MAP, T3 = d.THREE, aimNow = (n = 1) => { for (let i = 0; i < n; i++) CV.aim('play', g, 0, 1 / 30); };
  fresh(); g.police.off = true; g.god = true; S.guns.pistol = 1; S.ammo.pistol = 60; g.cycle(1, 'pistol');
  const e0 = M.nearestEdge(h.x, h.z), L0 = Math.hypot(e0.e.dx, e0.e.dz), ex = e0.e.dx / L0, ez = e0.e.dz / L0; tp(e0.px, e0.pz); d.sim(0.2);
  const walkers = g.peds.walkers.filter(w => w.st !== 'down' && !w.held && !w.post), wA = walkers[0], wB = walkers[1];
  const put = (w, k, side = 0) => { w.p.x = h.x + ex * k - ez * side; w.p.z = h.z + ez * k + ex * side; w.p.y = 0; w.st = 'walk'; w.hp = 30; w.p.dirty = true; };
  for (const w of walkers.slice(2)) if (Math.hypot(w.p.x - h.x, w.p.z - h.z) < 40) { w.p.x += 300; w.p.dirty = true; } // остальных — подальше
  { put(wA, 10); const T = (sl) => g.trace(h.x, 1.3, h.z, ex, ez, sl, 30, null);
    const a = T(0), b = T((1.75 - 1.3) / 10), c = T((1.0 - 1.3) / 10);
    eq(a.kind === 'ped' && !a.head && b.kind === 'ped' && b.head && c.kind === 'ped' && !c.head, 'пуля в 3D: на 1,75 м над ногами — в голову, на 1 м — в корпус, по земле (как в классике) — в корпус'); }
  { const T = g.trace(h.x, 1.3, h.z, ex, ez, (2.4 - 1.3) / 10, 30, null), U = g.trace(h.x, 1.3, h.z, ex, ez, -0.2, 30, null);
    eq(T.kind !== 'ped' && U.kind === 'ground' && Math.abs(U.t - 1.18 / 0.2) < 0.05, 'выше головы — мимо человека; вниз — в асфальт в ' + U.t.toFixed(1) + ' м'); wA.p.x += 300; wA.p.dirty = true; }
  { const C = []; M.queryColliders(h.x, h.z, 60, C); const B = C.find(o => o.tag === 'b' && o.t === 0 && o.h > 3 && o.h < 30);
    if (!B) eq(false, 'рядом нет дома для проверки'); else {
      const bx = (B.x0 + B.x1) / 2, bz = (B.z0 + B.z1) / 2, hw = (B.x1 - B.x0) / 2 + 12, ax = bx - hw, az = bz, L = bx - ax;
      const lo = M.rayHit(ax, az, bx, bz, true, 0, 1.3, 0), hi = M.rayHit(ax, az, bx, bz, true, 0, 1.3, (B.h + 2 - 1.3) / 12 * 1.01), old = M.rayHit(ax, az, bx, bz, true);
      eq(lo < 1 && hi >= 1 && old < 1, 'дом высотой ' + B.h.toFixed(1) + ' м: пуля на уровне груди в стену, над крышей — пролетает (без высоты — как раньше, в стену)'); } }
  { S.set.cam = 'chase'; CV.snap = true; aimNow(1); CV.yaw = Math.atan2(-ex, -ez); CV.manT = 0; CV.pitch = 0; aimNow(3);
    const o = E.camera.position.clone(), fw = new T3.Vector3(); E.camera.getWorldDirection(fw); const hl = Math.hypot(fw.x, fw.z), sl = fw.y / hl, fx = fw.x / hl, fz = fw.z / hl;
    const at = (Y) => (Y - o.y) / sl; const sA = at(1.0), sB = at(1.72);
    wA.p.x = o.x + fx * sA; wA.p.z = o.z + fz * sA; wA.p.y = 0; wA.st = 'walk'; wA.hp = 30; wB.p.x = o.x + fx * sB + 40 * fz; wB.p.z = o.z + fz * sB - 40 * fx; wB.p.y = 0; wB.st = 'walk';
    const pA = g.pickScreen(E.width / 2, E.height / 2); wA.p.x += 300;
    CV.pitch = -0.045; aimNow(3); const o2 = E.camera.position.clone(), f2 = new T3.Vector3(); E.camera.getWorldDirection(f2); const h2 = Math.hypot(f2.x, f2.z), s2 = ((1.72 - o2.y) / (f2.y / h2)); // взгляд почти ровно — голова дальше, ~15 м
    wB.p.x = o2.x + f2.x / h2 * s2; wB.p.z = o2.z + f2.z / h2 * s2; wB.hp = 30; const pB = g.pickScreen(E.width / 2, E.height / 2); const sBB = s2;
    eq(pA && pA.kind === 'ped' && pA.ref === wA && !pA.head && pB && pB.kind === 'ped' && pB.ref === wB && pB.head, 'прицел от третьего лица — луч из камеры: человек под прицелом найден, в корпус (' + sA.toFixed(1) + ' м) и в голову (' + sBB.toFixed(1) + ' м)');
    const I = d.input; I.mouse.used = true; I.mouse.at = performance.now(); I.mouse.x = E.width / 2; I.mouse.y = E.height / 2; I.mouse.right = true;
    const dir = g.aimDir(true), heads0 = S.stats.heads || 0; h.cool = 0; g.attack(dir); I.mouse.right = false; I.mouse.used = false; I.mouse.at = -1e9;
    const X = d.ui.el('xhair');
    eq(g.aimT && g.aimT.ref === wB && wB.st === 'down' && (S.stats.heads || 0) === heads0 + 1 && /hm-(kill|head)/.test(X.className), 'выстрел туда, куда навёл: в голову, одним выстрелом из пистолета; у прицела — отметка (' + X.className + ')');
    eq(CV.kick > 0.02, 'отдача поднимает взгляд камеры: ' + (CV.kick * 57.3).toFixed(1) + '°'); for (let i = 0; i < 30; i++) CV.track(1 / 30, g, 'chase'); eq(CV.kick < 0.005, 'через секунду взгляд вернулся');
    CV.pitch = 0; aimNow(3); put(wA, 12); wA.p.x = o.x + fx * sA; wA.p.z = o.z + fz * sA; wA.p.y = 0; g.aimDir(false); d.CAMVIEW.camXhair('play'); const over = X.classList.contains('over');
    eq(over && g.aimPick && g.aimPick.kind === 'ped', 'прицел над человеком — красный, ещё до выстрела'); S.set.cam = 'iso'; aimNow(1); }
  { const dir = { x: ex, z: ez, y: 0 }; put(wA, 9); wA.hp = 30; h.cool = 0; S.set.cam = 'iso'; aimNow(1); g.attack(dir); const hp1 = wA.hp; wA.p.x += 300;
    eq(hp1 === 30 - 24 && wA.st !== 'down', 'в классике всё как было: пуля по земле, в корпус (−24)'); }
  // этап 14.2: ходьба с оружием (ноги по ходу, верх — к прицелу, назад — пятится), отскок, отлёт от взрыва
  { tp(e0.px, e0.pz); d.sim(0.2); const W = (mx, mz) => { for (let i = 0; i < 24; i++) { h.aimHold = 1; h.walk(1 / 30, { mx, mz, mag: 1, run: false }, { x: 0, z: 1 }); } return { tw: h.p.twist, back: h.p.back }; };
    const side = W(1, 0), back = W(0, -1), fwd = W(0, 1); h.aimHold = 0;
    eq(Math.abs(Math.abs(side.tw) - 1.4) < 0.05 && !side.back && back.back && Math.abs(back.tw) < 0.1 && !fwd.back && Math.abs(fwd.tw) < 0.05, 'ходьба с оружием: вбок — ноги по ходу, верх к прицелу (' + (side.tw * 57.3).toFixed(0) + '°); назад — пятится; вперёд — как обычно'); }
  { tp(e0.px, e0.pz); d.sim(0.3); const x0 = h.x, z0 = h.z, I = d.input; I.mx = -ez; I.mz = ex; const ok = g.dodge(); I.mx = 0; I.mz = 0;
    const roll = !!(h.dodge && h.dodge.roll), clip = h.p.once && h.p.once.name, T = h.dodge ? h.dodge.T : 0;
    for (let i = 0; i < 30 && h.dodge; i++) h.walk(1 / 30, { mx: 0, mz: 0, mag: 0 }, null); const dd = Math.hypot(h.x - x0, h.z - z0);
    eq(ok && dd > 1.5 && dd < 3.8 && !h.dodge && !g.dodge() && (!d.people.folk || (roll && clip === 'dive')), (roll ? 'перекат (клип dive)' : 'отскок') + ' в сторону: ' + dd.toFixed(1) + ' м за ' + T.toFixed(2) + ' с; второй сразу — нельзя'); }
  { tp(e0.px, e0.pz); d.sim(0.3); for (let i = 0; i < 30; i++) h.walk(1 / 30, { mx: 0, mz: 0, mag: 0 }, null);
    const V = g.vehicles, c = V.spawn('sedan', null, h.x + ex * 4, h.z + ez * 4, 0, {}); const w = g.peds.walkers.filter(q => q.st !== 'down' && !q.held && !q.post)[3];
    w.p.x = c.x - ez * 3; w.p.z = c.z + ex * 3; w.p.y = 0; w.st = 'walk'; w.hp = 30; const pd0 = 3;
    V.explode(c); const fly = !!h.fly, pfly = (g.flyers || []).some(f => f.p === w.p) || !!w.p.rag; let maxH = 0, maxP = 0;
    for (let i = 0; i < 60; i++) { h.walk(1 / 30, { mx: 0, mz: 0, mag: 0 }, null); g.flyStep(1 / 30); d.people.ragStep(1 / 30); maxH = Math.max(maxH, h.p.y - M.floorY(h.x, h.z)); maxP = Math.max(maxP, w.p.rag ? Math.max(w.p.rag.X[1], w.p.rag.X[4], w.p.rag.X[34]) - w.p.rag.base : w.p.y); }
    const hd = Math.hypot(h.x - c.x, h.z - c.z), wd = Math.hypot(w.p.x - c.x, w.p.z - c.z);
    eq(fly && !h.fly && maxH > 0.4 && hd > 6, 'взрыв машины в 4 м: герой отлетает (подлетел на ' + maxH.toFixed(1) + ' м) и встаёт в ' + hd.toFixed(1) + ' м от неё');
    eq(w.st === 'down' && pfly && maxP > 0.3 && wd > pd0 + 2 && !(g.flyers || []).length, 'прохожий, убитый взрывом, отлетает ' + (w.p.rag ? 'по физике' : 'по дуге') + ' (' + maxP.toFixed(1) + ' м вверх) и падает в ' + wd.toFixed(1) + ' м от машины');
    V.remove(c); }
  // этап 14.3: укрытие (у машины — присел, пули с той стороны — в машину; высунулся — стреляет; вдоль — гусиным шагом; прочь — вышел),
  // колесо оружия (держат Tab — время медленнее, мышью к дробовику, отпустили — он в руке), попадания разными клипами, испуг прохожих
  { tp(e0.px, e0.pz); d.sim(0.3); for (let i = 0; i < 30; i++) h.walk(1 / 30, { mx: 0, mz: 0, mag: 0 }, null);
    const V = g.vehicles, nx = -ez, nz = ex, c = V.spawn('sedan', null, h.x - nx * 2.2, h.z - nz * 2.2, Math.atan2(ex, ez), {}); h.place(h.x + nx * 0.2, h.z + nz * 0.2, 0);
    const ok = g.toggleCover(), cv = h.cover, gap = cv ? Math.hypot(h.x - cv.x, h.z - cv.z) : 0;
    for (let i = 0; i < 6; i++) h.walk(1 / 30, { mx: 0, mz: 0, mag: 0 }, null);
    eq(ok && cv && cv.kind === 'car' && cv.ref === c && Math.abs(gap - 0.46) < 0.02 && h.p.pose === 'crouch' && cv.nx * nx + cv.nz * nz > 0.9, 'укрытие у машины: прижался (' + gap.toFixed(2) + ' м от кузова) и присел');
    const far = g.coverK(h.x - nx * 25, h.z - nz * 25), open = g.coverK(h.x + nx * 25, h.z + nz * 25), b0 = S.stats.coverBlock || 0, hp0 = h.health;
    const ag = { p: { x: h.x - nx * 18, z: h.z - nz * 18, a: Math.atan2(nx, nz), y: 0 } }; g.god = false; for (let i = 0; i < 40; i++) g.copFire(ag, 'pistol'); g.god = true; const blocked = (S.stats.coverBlock || 0) - b0, lost = hp0 - h.health; h.health = hp0;
    eq(far < 0.1 && open === 1 && blocked >= 20 && lost <= 50, 'пули из-за машины: попадание в ' + Math.round(1 / far) + ' раз реже, ' + blocked + ' из 40 — в кузов (Рико потерял ' + lost + '); с открытой стороны — как всегда');
    for (let i = 0; i < 6; i++) { h.aimHold = 1; h.walk(1 / 30, { mx: 0, mz: 0, mag: 0 }, { x: -nx, z: -nz }); } const peek = h.peek && h.p.pose == null && h.p.act === 'aim', kp = g.coverK(h.x - nx * 25, h.z - nz * 25);
    h.aimHold = 0; for (let i = 0; i < 4; i++) h.walk(1 / 30, { mx: 0, mz: 0, mag: 0 }, null);
    eq(peek && kp > far && kp < 0.6 && h.p.pose === 'crouch', 'прицелился в укрытии — встаёт и стреляет (попадают в него чаще: ×' + kp.toFixed(2) + '), опустил — снова присел');
    const x1 = h.x, z1 = h.z; for (let i = 0; i < 30; i++) h.walk(1 / 30, { mx: ex, mz: ez, mag: 1, run: false }, null); const sl = Math.hypot(h.x - x1, h.z - z1), g2 = Math.hypot(h.x - h.cover.x, h.z - h.cover.z);
    eq(h.cover && sl > 1.2 && sl < 1.7 && Math.abs(g2 - 0.46) < 0.03 && h.p.pose === 'crouch', 'вдоль машины — гусиным шагом: ' + sl.toFixed(2) + ' м за секунду, всё так же у кузова');
    for (let i = 0; i < 10; i++) h.walk(1 / 30, { mx: nx, mz: nz, mag: 1, run: false }, null);
    eq(!h.cover && h.p.pose == null, 'пошёл прочь от машины — вышел из укрытия, встал'); V.remove(c);
    tp(e0.px + nx * 0.2, e0.pz + nz * 0.2); d.sim(0.2); const C = []; M.queryColliders(h.x, h.z, 80, C); const B = C.find(o => o.tag === 'b' && o.t === 0);
    let wall = false; if (B) for (const [fx, fz] of [[B.x1 + 1.1, (B.z0 + B.z1) / 2], [B.x0 - 1.1, (B.z0 + B.z1) / 2], [(B.x0 + B.x1) / 2, B.z1 + 1.1], [(B.x0 + B.x1) / 2, B.z0 - 1.1]]) { // середина стены: у угла бывает кадка ближе
      tp(fx, fz); const f = g.coverFind(h.x, h.z); if (f && f.kind === 'b') { wall = g.toggleCover() && h.cover && h.cover.kind === 'b' && h.p.pose === 'crouch'; g.toggleCover(); break; } }
    tp(e0.px, e0.pz); d.sim(0.1); const out = g.coverFind(h.x + nx * 40, h.z + nz * 40, 0.4);
    eq(wall && !h.cover && !out, 'у стены дома — тоже укрытие; та же клавиша — выйти; в чистом поле укрытия нет'); }
  { const W = d.WHEEL, I = d.input, U = d.ui; S.guns.shotgun = 1; S.ammo.shotgun = 14; g.cycle(1, 'pistol'); I.keys.clear(); I.stick.on = false; const lk0 = I.locked; I.locked = false; I.keys.add('Tab'); I.poll(); // клавиши и захват мыши от прошлых проверок — прочь
    W.wheelTick(0.1, 'play'); const early = W.WH.open; W.wheelTick(0.3, 'play'); const open = W.WH.open && U.el('wheel').classList.contains('on') && g.wheelOpen, k = g.warp(1);
    I.mouse.used = true; I.touch = false; I.mouse.x = innerWidth / 2 + Math.sin(8 * Math.PI / 9) * 120; I.mouse.y = innerHeight / 2 - Math.cos(8 * Math.PI / 9) * 120; W.wheelTick(0.02, 'play'); const sel = W.WH.sel;
    I.keys.delete('Tab'); I.poll(); W.wheelTick(0.02, 'play'); I.mouse.used = false; I.mouse.at = -1e9; I.locked = lk0;
    eq(!early && open && k <= 0.26 && sel === 4 && !W.WH.open && !g.wheelOpen && h.weapon === 'shotgun' && !U.el('wheel').classList.contains('on'), 'колесо оружия: держат Tab — открылось (время ×' + k.toFixed(2) + '), мышью вниз — дробовик, отпустили — он в руке' + (h.weapon === 'shotgun' && sel === 4 && open && !early ? '' : ' [early ' + early + ', open ' + open + ', sel ' + sel + ', оружие ' + h.weapon + ', режим ' + h.mode + ', вниз ' + h.down + ', замер ' + d.BENCH.bench.on + ']')); g.cycle(1, 'pistol'); }
  { const w = g.peds.walkers.filter(q => q.st !== 'down' && !q.held && !q.post)[5], P = d.people, got = new Set();
    for (let i = 0; i < 12; i++) { w.p.once = null; P.clock += 0.15; P.hitOnce(w.p); if (w.p.once) got.add(w.p.once.name); } w.p.once = null; P.hitOnce(w.p, true); const head = w.p.once && w.p.once.name; w.p.once = null;
    eq(!P.folk || (got.size >= 3 && head === 'hithead'), 'попадания — разными клипами: ' + [...got].join(', ') + '; в голову — ' + head); }
  { let st = 0; const ws = g.peds.walkers.filter(q => q.st === 'walk' && !q.held && !q.post && !q.cop).slice(0, 30); for (const w of ws) { w.p.x = h.x + 6; w.p.z = h.z; w.startle = 0; } g.peds.scare(h.x, h.z, 12, 1);
    for (const w of ws) if (w.startle > 0) st++; const fled = ws.filter(w => w.st === 'flee').length; for (const w of ws) { w.p.x += 300; w.p.dirty = true; }
    eq(!d.people.folk || (fled === ws.length && st > 1 && st < ws.length * 0.6), 'выстрел рядом: все ' + fled + ' бегут, ' + st + ' сперва отпрыгивают (клип frightened)'); }
`);

// этап 1 «Замер и скорость»: проверка скорости по видам камеры, строка для чата, тень через кадр на средней графике, экран загрузки
// (имя группы «скорость» уже занято старой — эта называется «проверка скорости»)
await run('проверка скорости', `
  const B = d.BENCH.bench, E = d.engine, CV = g.camv, G = d.G;
  fresh(); g.police.off = false; S.set.cam = 'iso'; g.god = false; d.ui.show('play');
  eq(G.loadT > 0, 'время загрузки до меню записано: ' + (G.loadT / 1000).toFixed(1) + ' с');
  { const n = d.BENCH.gpuName; const a = n('ANGLE (Apple, ANGLE Metal Renderer: Apple M2, Unspecified Version)'), b = n('ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 (0x00002503) Direct3D11 vs_5_0 ps_5_0, D3D11)'), c = n('Apple GPU');
    eq(a === 'Apple M2 (Metal)' && b === 'NVIDIA GeForce RTX 3060 (D3D11)' && c === 'Apple GPU', 'видеокарта коротко: «' + a + '», «' + b + '», «' + c + '»'); }
  { d.ui.settings(S, E.quality, true); const btn = document.querySelector('[data-a="bench"]'), on = btn && !btn.disabled; d.ui.settings(S, E.quality, false); const off = document.querySelector('[data-a="bench"]').disabled; d.ui.show('play');
    eq(on && off, 'в настройках кнопка «Проверить»: в игре работает, из главного меню — нет (проверка идёт в городе)'); }
  { G.started = true; d.H.bench(); const started = B.on && d.ui.root.classList.contains('bench') && !d.input.enabled && g.god && g.police.off && S.set.cam === 'iso';
    let t = 1000; const step = (ms) => { t += ms; CV.aim('play', g, 0, ms / 1000); B.frame(t); };
    const views = []; let guard = 0; while (B.on && guard++ < 5000) { if (views[views.length - 1] !== B.view) views.push(B.view); step(16.667); }
    const line = B.line, r = B.res;
    eq(started && views.join(',') === 'iso,follow,chase,top' && r.length === 4 && r.every(x => Math.abs(x.fps - 60) < 1 && x.p95 < 17.5 && x.n > 550), 'проверка скорости: четыре вида по 10 с — ' + r.map(x => x.v + ' ' + Math.round(x.fps) + ' к/с').join(', '));
    eq(/Классика 60 к\\/с/.test(line) && /Следом 60/.test(line) && /От третьего лица 60/.test(line) && /Сверху 60/.test(line) && /старт \\d/.test(line) && line.startsWith('PALM RUSH '), 'итог — одна строка: «' + line.slice(0, 120) + '…»');
    eq(S.set.cam === 'iso' && !g.god && !g.police.off && G.state === 'bench' && d.ui.el('bench-line').value === line && !d.ui.root.classList.contains('bench'), 'после проверки всё как было (вид камеры, полиция, бессмертие), на экране — строка итога'); d.H.benchclose(); }
  { d.ui.show('play'); d.H.bench(); const on = B.on; let t = 5000; for (let i = 0; i < 200; i++) { t += 20; B.frame(t); } const mid = B.on && B.view === 'iso'; d.H.pause();
    eq(on && mid && !B.on && G.state === 'pause' && S.set.cam === 'iso' && !g.police.off && !d.ui.root.classList.contains('bench'), 'пауза посреди проверки отменяет её и возвращает всё как было'); d.H.resume(); }
  { const sk = (q, m) => { E.setQuality(q); E.setView(m, 300); return E.shadowSkip; }; const q0 = E.quality, m0 = E.mode;
    const r = [sk('mid', 'chase'), sk('mid', 'iso'), sk('high', 'chase'), sk('low', 'iso'), sk('mid', 'follow')]; E.setQuality(q0); E.setView(m0, 300);
    eq(r.join(',') === 'true,false,false,true,true', 'тень через кадр: на средней графике — в видах с перспективой, на низкой — всегда, на высокой — каждый кадр (' + r.join(', ') + ')'); }
  { const tips = [...document.querySelectorAll('#ld-tip')]; const L = window.__dbg.lang.dict; const list = d.LOAD_TIPS || [];
    eq(tips.length === 1 && list.length === 10 && list.every(x => L[x]), 'экран загрузки: место для совета есть, советов 10, у всех есть перевод'); }
`);

// этап 16 «Люди крупным планом»: Мигель, Роза, Лола, Бёрк и Соль — модели по сценкам; заказчик у жёлтого круга машет герою;
// Мигель в деле «спасти» и Соль-главарь — своими моделями; механик в зале гаража
await run('люди крупным планом', `
  fresh(); g.police.off = true; g.god = true;
  const P = d.people, ids = ['pd-miguel', 'pd-rosa', 'pd-lola', 'pd-burke', 'pd-victor'];
  { const have = []; for (const id of ids) { const r = await fetch('models/' + id + '.mesh.json'); if (r.ok) { const j = await r.json(); if (j.bones && j.bones.length >= 20) have.push(id); } }
    eq(have.length === 5, 'пять героев сюжета — модели со скелетом: ' + have.join(', ')); }
  // без моделей (проверки идут без них) — подставим «парня»: проверяется расстановка, а не картинка
  const real = P.folk && ids.every(id => P.types.some(t => t.id === id)); const saved = { folk: P.folk, by: { ...(P.byCast || {}) } };
  if (!real) { P.folk = true; P.byCast = P.byCast || {}; for (const k of ['miguel', 'rosa', 'lola', 'burke', 'victor']) P.byCast[k] = P.byCast[k] || { id: 'stub', h: 1.7 }; }
  const Ms = g.missions;
  { S.mission = 1; Ms.cur = null; Ms.placeJob(); const j = Ms.job, gv = Ms.giver, dj = gv ? Math.hypot(gv.x - j.x, gv.z - j.z) : 0;
    eq(gv && gv.who === 'miguel' && gv.look.cast === 'miguel' && dj > 1.5 && dj < 2.6 && gv.static, 'дело 2 «Погоня на рынке»: у жёлтого круга гаража стоит дядя Мигель (' + dj.toFixed(1) + ' м от круга)');
    const a0 = gv.a; h.place(j.x + j.nx * 6 + 2, j.z + j.nz * 6, 0); for (let i = 0; i < 30; i++) Ms.giverTick(1 / 30, h);
    const face = Math.cos(gv.a - Math.atan2(h.x - gv.x, h.z - gv.z)) > 0.95;
    eq(face && gv.wave === 1 && gv.hi, 'Рико подошёл — Мигель повернулся к нему и машет');
    for (let i = 0; i < 70; i++) Ms.giverTick(1 / 30, h); eq(gv.wave === 0, 'помахал и перестал'); }
  { S.mission = 3; Ms.placeJob(); const gv = Ms.giver; eq(gv && gv.who === 'rosa' && Ms.job && Math.hypot(gv.x - Ms.job.x, gv.z - Ms.job.z) < 2.6, 'дело 4 — у круга на рыночной улочке тётя Роза'); }
  { S.mission = 7; Ms.placeJob(); const gv = Ms.giver; eq(gv && gv.who === 'lola', 'дело 8 — у клуба «Фламинго» Лола Монтана');
    S.mission = 10; Ms.placeJob(); eq(Ms.giver && Ms.giver.who === 'burke', 'дело 11 — у полицейского участка капитан Бёрк');
    S.mission = 0; Ms.placeJob(); eq(!Ms.giver, 'дело 1 начинается звонком — у отеля заказчика нет'); }
  { S.mission = 1; Ms.placeJob(); const n0 = P.list.length; Ms.start(Ms.next); const kept = !!Ms.giver; Ms.cur = null; Ms.placeJob(); const n1 = P.list.length;
    eq(kept && Ms.giver && n1 <= n0 + 1, 'дело началось — заказчик остаётся на месте; после дела — новый, лишних людей нет'); }
  { const s = { type: 'rescue', who: 'miguel', to: 'hospital' }; Ms.cur = { m: { id: 't' }, people: [], foes: [], cars: [], i: 0 }; Ms.rescueStart(s); const v = Ms.cur.vip;
    eq(v && v.look.cast === 'miguel', 'дело «спасти Мигеля»: раненый Мигель — своей моделью'); if (v) P.remove(v); Ms.cur = null; }
  { const B = d.STORY.MISSIONS.flatMap(m => m.steps).find(s => s.type === 'boss'); eq(B && B.boss.name === 'Виктор Соль' && B.boss.look.cast === 'victor', 'последнее дело: главарь Виктор Соль — своей моделью'); }
  if (!real) { P.folk = saved.folk; P.byCast = saved.by; }
  S.mission = 0; Ms.placeJob();
`);

// этап 15 «Город вблизи»: на задних стенах — кондиционеры и пожарные лестницы; у стен — мешки с мусором и коробки; листва и стволы
// пальм у самой камеры тают (проверка — по данным, картинку смотрел глазами)
await run('город вблизи', `
  fresh(); g.police.off = true; g.god = true;
  { const K = d.CAMVIEW.BACKKIT, s = K.spots[0]; eq(K.ac > 100 && K.fire > 10 && s && Number.isFinite(s.x), 'задние стены: кондиционеров ' + K.ac + ', пожарных лестниц ' + K.fire); }
  { const T = d.DRESS.trash.list(), B = d.DRESS.boxes.list(), all = [...T, ...B]; let bad = 0, col = 0;
    for (const q of all) { if (d.PLACES.some(p => Math.hypot(p.x - q.x, p.z - q.z) < 4.4)) bad++; if (q.col) col++; }
    eq(T.length > 25 && B.length > 25 && !bad && col === all.length, 'у стен: мешков с мусором ' + T.length + ', коробок ' + B.length + '; у входов в заведения — нет; на каждом месте препятствие'); }
  { const T = d.DRESS.trash.list(); let walk = 0; for (const q of T) if (M.surface(q.x, q.z) === 'walk') walk++; eq(walk === T.length, 'мусор стоит на тротуаре, не на дороге'); }
`);

// этап 17 «Сцены на движке»: взял дело у круга — сцена: заказчик и Рико друг к другу, камера «через плечо», полосы кино; без заказчика —
// Рико по телефону; в деле за рулём заказчик звонит (голос и строка на экране)
await run('сцены на движке', `
  fresh(); g.police.off = true; g.god = true; const P = d.people, Ms = g.missions, U = d.ui;
  const hc = P.hasCast; P.hasCast = () => true; // без моделей людей (проверки идут без них) заказчик всё равно ставится — фигуркой
  { S.mission = 1; Ms.cur = null; Ms.placeJob(); const j = Ms.job, gv = Ms.giver; tp(j.x, j.z); d.sim(0.1);
    const ok = Ms.useAt(); const C = g.cine, face = gv && Math.cos(h.a - Math.atan2(gv.x - h.x, gv.z - h.z)) > 0.99, gface = gv && Math.cos(gv.a - Math.atan2(h.x - gv.x, h.z - gv.z)) > 0.99;
    eq(ok && d.G.state === 'story' && C && C.giver === gv && U.root.classList.contains('cine') && face && gface && gv.acts[0] === 'talk', 'взял дело у круга — сцена: Мигель и Рико лицом друг к другу, Мигель говорит, полосы кино');
    const o = { eye: new d.THREE.Vector3(), target: new d.THREE.Vector3() }; g.cineCam(o); const a = o.eye.clone(), at = o.target.clone(); C.t = 5; g.cineCam(o);
    const d1 = a.distanceTo(at), d2 = o.eye.distanceTo(o.target), swap = a.distanceTo(o.eye) > 1.5;
    eq(d1 > 1.5 && d1 < 4.5 && d2 > 1.5 && d2 < 4.5 && swap && Math.abs(at.y - (gv.y || 0) - 1.38) < 0.01, 'камера сцены: сперва из-за плеча Рико на Мигеля (' + d1.toFixed(1) + ' м), через 4,5 с — из-за плеча Мигеля на Рико');
    g.cineTick(0.5); const t1 = C.t; d.H.storyok(); eq(!g.cine && !U.root.classList.contains('cine') && Ms.cur && Ms.cur.m.id === 'm2' && t1 > 5 && gv.acts[0] !== 'talk', '«Взяться» — сцена кончилась, дело началось, Мигель снова ждёт по-своему'); }
  { Ms.cur = null; S.mission = 0; Ms.placeJob(); const j = Ms.job; tp(j.x, j.z); d.sim(0.1); Ms.useAt(); if (d.G.state === 'comic') { for (let i = 0; i < 12 && d.G.state === 'comic'; i++) d.H.comicnext(); }
    const C = g.cine; eq(C && !C.giver && h.p.act === 'phone' && d.G.state === 'story', 'дело 1 (у отеля заказчика нет) — Рико говорит по телефону, камера крупно');
    d.H.storyno(); eq(!g.cine && h.p.act !== 'phone' && d.G.state === 'play', '«Позже» — сцена кончилась, Рико убрал телефон'); }
  { S.mission = 1; Ms.cur = null; Ms.placeJob(); Ms.start(Ms.next); const PH = d.STORY.PHONE.miguel, el = U.el('call');
    const c0 = Ms.calls || 0; Ms.callUsed = {}; for (let i = 0; i < 20; i++) Ms.phoneTick(1, h); const foot = (Ms.calls || 0) === c0;
    h.mode = 'car'; for (let i = 0; i < 13; i++) Ms.phoneTick(1, h); const early = (Ms.calls || 0) === c0; Ms.phoneTick(1.5, h);
    const said = (Ms.calls || 0) === c0 + 1 && el.classList.contains('on') && U.el('call-text').textContent === PH[0].text && U.el('call-who').textContent === 'Дядя Мигель';
    eq(foot && early && said, 'в деле за рулём через 14 с звонит Мигель: строка на экране — «' + PH[0].text.slice(0, 24) + '…»; пешком не звонит');
    for (let i = 0; i < 49; i++) Ms.phoneTick(1, h); const n1 = Ms.calls; for (let i = 0; i < 25; i++) Ms.phoneTick(1, h); const n2 = Ms.calls;
    g.police.off = false; g.police.stars = 3; const n3 = Ms.calls; for (let i = 0; i < 90; i++) Ms.phoneTick(1, h); g.police.stars = 0; g.police.off = true;
    eq(n1 === c0 + 1 && n2 === c0 + 2 && Ms.calls === n3 && U.el('call-text').textContent === PH[1].text, 'следующий звонок — через 50–70 с, другая реплика; на трёх звёздах не звонят');
    const M = d.sound.manifest(); eq(PH.every(l => M.voice.lines[l.id] && M.voice_en.lines[l.id]) && Object.values(d.STORY.PHONE).flat().length === 20, 'у всех 20 звонков есть голос — по-русски и по-английски');
    h.mode = 'foot'; Ms.cur = null; }
  P.hasCast = hc; S.mission = 0; Ms.placeJob();
`);

await run('музыка погони', `
  // этап 18: тема на каждый уровень розыска, переходы в долю и в такт, радио молчит на время погони, короткие сигналы, звук под мостом
  fresh(); g.police.off = true; g.god = true; const snd = d.sound, MF = snd.manifest(), HM = d.HEAT.HEATM, HG = d.HEAT.HEATG, BR = d.HEAT.BRIDGE, P = g.police;
  const wait = ms => new Promise(r => setTimeout(r, ms)), last = () => snd.heatLog[snd.heatLog.length - 1], hold0 = HM.hold, mu0 = snd.muted, mo0 = snd.musicOn;
  snd.muted = false; snd.musicOn = true; snd.quiet = 0; snd.heat(0, 'off');
  eq(HM.cue.slice(1).every(n => MF.heat[n] && MF.heat[n].ls === 8 && MF.heat[n].le === 64 && MF.heat[n].gain > 0.3) && ['sting_wasted', 'sting_busted', 'sting_lost'].every(n => MF.sting[n] && MF.sting[n].dur > 3), 'в описи три темы погони (петля 8–64 с) и три коротких сигнала');
  // уровни: звёзды, поиск, стрельба
  { const lv = () => g.heatLevel(h, 1 / 60); P.stars = 0; g.fightK = 0; const L0 = lv(); P.search = false; P.unseen = 0;
    P.stars = 1; const L1 = lv(); P.stars = 3; const L3 = lv(); P.stars = 5; const L5 = lv(); P.stars = 3; P.search = true; P.unseen = HG.calm + 1; const Ls = lv(); P.search = false; P.unseen = 0;
    P.stars = 1; g.fightK = 0; const ag = { p: { x: h.x + 12, z: h.z, y: 0, a: -Math.PI / 2 } }; g.copFire(ag, 'pistol'); g.copFire(ag, 'pistol'); const Lf = lv(); P.stars = 0; const Lg = lv(); g.fightK = 0; const Lq = lv();
    eq(L0 === 0 && L1 === 1 && L3 === 2 && L5 === 3 && Ls === 1 && Lf === 2 && Lg === 3 && Lq === 0, 'уровни музыки: нет звёзд — 0, одна — 1, три — 2, пять — 3; полиция потеряла из виду — 1; по герою стреляют — на ступень выше (' + Lf + '), перестрелка с бандой без звёзд — 3'); }
  // темы грузятся заранее и раскодируются с меньшей частотой
  snd.heat(1, 'foot'); for (let i = 0; i < 150 && !(snd.HB.heat_1 && snd.HB.heat_3 && snd.hv); i++) { await wait(100); snd.heat(1, 'foot'); }
  { const b = snd.HB.heat_1; eq(!!b && !!snd.HB.heat_3 && Math.abs(b.duration - MF.heat.heat_1.dur) < 0.1 && b.sampleRate === HM.rate, 'одна звезда: «напряжение» и следующая тема раскодированы заранее — ' + (b ? b.duration.toFixed(1) + ' с, ' + b.sampleRate + ' Гц' : 'нет')); }
  const v1 = snd.hv, e1 = snd.heatLog.filter(e => e.name === 'heat_1').pop();
  eq(v1 && v1.name === 'heat_1' && e1 && e1.off === 0 && e1.xf === HM.fadeIn && v1.src.loop && v1.src.loopStart === 8 && v1.src.loopEnd === 64, 'пешком с одной звезды — «напряжение» с начала темы, дальше по кругу 8–64 с');
  { const n0 = snd.ctx.currentTime; snd.heat(2, 'foot'); const v2 = snd.hv, e = last(), k = (e.at - v1.t0) / HM.beat;
    eq(v2 && v2.name === 'heat_3' && Math.abs(k - Math.round(k)) < 0.01 && e.at - n0 < HM.beat + 0.1 && Math.abs(e.off - snd.heatPos(MF.heat.heat_3, e.at - v1.t0)) < 0.01 && e.xf === HM.up && Math.abs(v2.t0 - v1.t0) < 1e-6,
      'три звезды — «погоня» с ближайшей доли (через ' + (e.at - n0).toFixed(2) + ' с) и с того же места темы (' + e.off.toFixed(2) + ' с)'); }
  { HM.hold = 0.4; snd.heat(1, 'foot'); const still = snd.hv.name === 'heat_3'; await wait(520); snd.heat(1, 'foot'); const e = last(), k = (e.at - snd.hv.t0) / HM.bar;
    eq(still && snd.hv.name === 'heat_1' && e.xf === HM.down && Math.abs(k - Math.round(k)) < 0.01, 'розыск упал — тема держится ' + HM.hold + ' с и уходит к «напряжению» с начала такта'); }
  { snd.heat(0, 'foot'); await wait(450); snd.heat(0, 'foot'); const off = !snd.hv && last().name === null && last().xf === HM.stop; await wait(100);
    snd.heat(1, 'drive'); const radio = !snd.hv; snd.heat(2, 'drive'); const on = snd.hv && snd.hv.name === 'heat_3'; HM.hold = 0.2; snd.heat(1, 'drive'); await wait(260); snd.heat(1, 'drive'); const keep = snd.hv && snd.hv.name === 'heat_1';
    snd.heat(0, 'drive'); await wait(260); snd.heat(0, 'drive');
    eq(off && radio && on && keep && !snd.hv, 'звёзд нет — музыка стихла; за рулём одна звезда — радио, три — «погоня»; начавшись, тема за рулём держится до конца розыска'); }
  { snd.setScene('drive'); for (let i = 0; i < 30 && !(snd.mel && !snd.mel.paused); i++) await wait(100); const was = !!(snd.mel && !snd.mel.paused);
    snd.heat(2, 'drive'); await wait(1100); const quiet = snd.mel && snd.mel.paused, at = snd.radioAt;
    snd.heat(0, 'off'); for (let i = 0; i < 20 && snd.mel && snd.mel.paused; i++) await wait(100); const back = snd.mel && !snd.mel.paused;
    eq(!was || (quiet && at && at.name && back), was ? 'радио смолкло на время погони (запомнило «' + (at && at.name) + '», ' + (at ? at.t.toFixed(1) : '?') + ' с) и потом заиграло дальше' : 'радио в этом браузере не играет — проверено без него');
    snd.setScene('foot'); }
  // короткие сигналы: «Потрачено», «Оторвались», «Арестован»
  for (let i = 0; i < 60 && !(snd.SB && Object.keys(snd.SB).length === 3 && snd.HB.heat_5); i++) { snd.heat(2, 'foot'); await wait(100); }
  { snd.quiet = 0; snd.heat(3, 'foot'); const hot = snd.hv && snd.hv.name === 'heat_5', s0 = snd.stings || 0; snd.play('wasted');
    const st = snd.stings === s0 + 1 && snd.lastSting === 'wasted' && !snd.hv && snd.quiet > snd.ctx.currentTime + 3; snd.heat(3, 'foot');
    eq(hot && st && !snd.hv, 'пять звёзд — «перестрелка»; «Потрачено» — музыкальный сигнал, тема смолкла и не вернётся, пока он звучит'); }
  { snd.quiet = 0; snd.play('clear'); const lost = snd.lastSting === 'lost'; snd.quiet = 0; const r0 = snd.recs.busted || 0; snd.play('busted');
    eq(lost && snd.lastSting === 'busted' && (snd.recs.busted || 0) > r0, 'оторвались от погони — светлый аккорд; арест — щелчок наручников и сигнал'); snd.quiet = 0; }
  // в игре: уровень считает шаг игры, тема меняется сама
  { HM.hold = 0.2; P.stars = 3; P.search = false; d.sim(0.2); const a = g.heatL === 2 && snd.hv && snd.hv.name === 'heat_3'; P.stars = 0; d.sim(0.1); await wait(260); d.sim(0.1);
    eq(a && g.heatL === 0 && !snd.hv, 'в игре три звезды пешком — «погоня», звёзды ушли — тишина'); }
  // под мостом: вплавь или на катере под настилом — звук глуше и с отзвуком
  { const B = M.BRIDGES.find(b => M.seaAt((b.x0 + b.x1) / 2, b.z)), x = (B.x0 + B.x1) / 2; h.stopSwim(); h.startSwim(x, B.z, 0); const under = g.underBridge();
    h.startSwim(x, B.z + B.half + 8, 0); const out = !g.underBridge(); h.stopSwim(); tp(place('home').x, place('home').z); const land = !g.underBridge();
    snd.space('bridge'); await wait(700); const f1 = snd.muff.frequency.value, r1 = snd.brevg ? snd.brevg.gain.value : 0; snd.space('open'); await wait(1200); const f2 = snd.muff.frequency.value;
    eq(under && out && land && f1 < BR.lp * 1.3 && r1 > BR.rev * 0.8 && f2 > 15000, 'под мостом «' + B.name + '»: звуки глуше (срез ' + Math.round(f1) + ' Гц), отзвук ' + r1.toFixed(2) + '; выплыл — снова ' + Math.round(f2) + ' Гц'); }
  HM.hold = hold0; P.stars = 0; snd.heat(0, 'off'); snd.quiet = 0; snd.muted = mu0; snd.musicOn = mo0;
`);

await run('тюнинг и стиль', `
  // этап 19: фары и бампер бьются у всех машин, спойлеры и обвес в гараже, бутик одежды Рико
  await d.G.all; fresh(); g.police.off = true; g.god = true; const MD = d.MODELS;
  tp(M.BEACH.x0 + 12, 40); d.sim(0.5);
  // машина потока: удар в нос бьёт обе фары и сминает бампер (свет-квадраты убраны, свет на дороге погас, в шейдере — смятие)
  { const t = g.traffic.cars.filter(c => c.lampG && !c.cop && c.sigU)[0], fx = Math.sin(t.a), fz = Math.cos(t.a), P = t.lampG.geometry.attributes.position;
    t.hitFrom = { x: t.x + fx * 3, z: t.z + fz * 3 }; const hit1 = g.carfx.trafficHit(t, 8), b1 = t.broken; t.hitFrom = { x: t.x + fx * 3, z: t.z + fz * 3 }; g.carfx.trafficHit(t, 13);
    t.hitFrom = { x: t.x + fz * 3, z: t.z - fx * 3 }; const side = g.carfx.trafficHit(t, 13);
    eq(hit1 && (b1 === 4 || b1 === 8) && t.broken === 12 && P.getY(8) === -50 && P.getY(12) === -50 && t.beam.visible === false && t.bumperOff[0] && t.sigU.uBump.value.z === 1 && t.sigU.uBump.value.w === 0 && !side,
      'машина потока: удар в нос бьёт фару (' + b1 + '), сильный — обе, свет на дороге гаснет, бампер смят; удар в бок фар не бьёт'); }
  // своя машина: смятый бампер в шейдере, ремонт возвращает
  { const c = g.vehicles.spawn('sport', null, h.x + 4, h.z, 0, {}); d.sim(0.2); const fx = Math.sin(c.a), fz = Math.cos(c.a);
    c.hit = { x: c.x - fx * 2.2, z: c.z - fz * 2.2, nx: -fx, nz: -fz }; c.impact = 12; g.carfx.impact(c); const w = c.sigU.uBump.value.w; c.impact = 0; c.fix();
    eq(w === 1 && c.sigU.uBump.value.w === 0 && !c.bumperOff[1], 'удар в зад сминает задний бампер, ремонт его выправляет'); g.vehicles.remove(c); }
  // тюнинг: антикрыло стоит на палубе, пороги — у низа кузова, хвост — на крышке багажника; у машины из кода деталей нет
  { const c = g.vehicles.spawn('sport', null, h.x + 4, h.z, 0, {}); d.sim(0.2); const ok = c.setTune({ wing: 'gt', kit: 'kit' }), T = c.tuneG, A = d.TUNEA(c), wing = T.children.find(m => m.geometry && m.geometry.attributes.position.count > 500);
    eq(ok && T.children.length === 9 && wing && Math.abs(wing.position.y - (A.deck - 0.03)) < 0.01 && A.deck > 0.6 && A.deck < 1.3 && A.sill > 0.1 && A.sill < 0.6 && T.parent === c.bodyG,
      'антикрыло и обвес на «Сансет GT»: 9 деталей, палуба на ' + (A.deck || 0).toFixed(2) + ' м, порог на ' + (A.sill || 0).toFixed(2) + ' м');
    c.setTune({ wing: 'duck', kit: 'none' }); const n2 = c.tuneG.children.length, lid = A.lid; c.setLook(0xff4f9a, null); const col = c.tuneG.children[0].material.color.getHex();
    eq(n2 === 1 && lid && Math.abs(lid.yh - lid.yt) < 0.25 && Math.abs(c.tuneG.children[0].rotation.x + Math.atan2(lid.yh - lid.yt, lid.zh - lid.zt)) < 1e-6 && col === 0xff4f9a, 'утиный хвост — одна деталь, по наклону крышки багажника (' + (lid ? (lid.yh - lid.yt).toFixed(2) : '?') + ' м), перекраска красит и его (' + col.toString(16) + ', деталей ' + n2 + ')');
    g.vehicles.remove(c); }
  // гараж: спойлер и обвес покупаются; у купе Рико антикрыло своё; своё купе запоминает обвес
  { if (h.car) g.leaveCar(true); S.hq = true; S.money = 5000; S.garage = { paint: 'stock', rim: 'stock', up: { engine: 0, brakes: 0, tires: 0, susp: 0 } };
    const c = g.vehicles.spawn('sport', null, h.x + 3, h.z, 0, {}); d.sim(0.2); h.place(c.x - 2.6, c.z, 0); d.sim(0.1); g.enter(); d.sim(0.3);
    const op = g.openGarage(h.car) && d.G.state === 'garage', ui1 = !!d.ui.root.querySelector('[data-k=wing][data-id=gt]');
    g.garageBuy('wing', 'gt'); g.garageBuy('kit', 'kit'); const m1 = S.money; g.garageBuy('kit', 'kit');
    eq(op && ui1 && m1 === 3500 && S.money === 3500 && c.tune.wing === 'gt' && c.tune.kit === 'kit' && c.tuneG.children.length === 9, 'гараж: антикрыло $900 и обвес $600 на угнанной машине; второй раз то же не продаётся');
    g.closeGarage(); g.leaveCar(true); d.sim(0.2); g.vehicles.remove(c);
    const hc = g.vehicles.spawn('rush', null, h.x + 3, h.z, 0, { tag: 'hero' }); hc.tag = 'hero'; d.sim(0.2); h.place(hc.x - 2.6, hc.z, 0); d.sim(0.1); g.enter(); d.sim(0.3); g.openGarage(h.car);
    const own = d.ui.root.querySelector('[data-k=wing][data-id=gt]'), m0 = S.money; g.garageBuy('wing', 'gt'); const denied = S.money === m0 && hc.tune == null; g.garageBuy('kit', 'kit');
    g.closeGarage(); g.leaveCar(true); d.sim(0.2); g.vehicles.remove(hc); const nc = g.vehicles.spawn('rush', null, h.x + 3, h.z + 3, 0, { tag: 'hero' }); nc.tag = 'hero'; g.applyGarage(nc);
    eq(own && own.disabled && denied && S.garage.kit === 'kit' && nc.tune && nc.tune.kit === 'kit' && nc.tuneG.children.length === 8, 'купе Рико: антикрыло у него своё (не продаётся), обвес покупается и остаётся у нового купе');
    g.vehicles.remove(nc); }
  // бутик «Мода»: место у лавки с вывеской «МОДА» рядом с отелем; рубашки, шляпы, стёкла очков
  { const p = d.PLACES.find(q => q.id === 'cloth'), home = d.PLACES.find(q => q.id === 'home');
    eq(!!p && p.kind === 'cloth' && Math.hypot(p.x - home.x, p.z - home.z) < 700 && g.legend().some(l => l[1] === 'Б'), 'бутик «Мода» у лавки с вывеской «МОДА» (' + (p ? Math.round(Math.hypot(p.x - home.x, p.z - home.z)) : '?') + ' м от отеля), на легенде карты — «Б»');
    if (h.car) g.leaveCar(true); tp(p.x, p.z); d.sim(0.1); S.money = 1000; S.style = { shirt: 'stock', hat: 'none', lens: 'stock' }; g.applyStyle();
    const hint = g.places.hint ? g.places.hint(h) : ''; const st0 = h.p.look.shirt; g.police.off = false; g.police.stars = 2; const no = !g.openStyle(); g.police.stars = 0; g.police.off = true;
    const op = g.openStyle() && d.G.state === 'style'; g.styleBuy('shirt', 'pink'); g.styleBuy('hat', 'cap'); g.styleBuy('lens', 'gold'); const m1 = S.money; g.styleBuy('lens', 'gold');
    eq(st0 == null && no && op && m1 === 1000 - 150 - 200 - 90 && S.money === m1 && h.p.look.shirt === 0xff5fa8 && h.p.look.flower === 0xfff4fa && h.p.look.wear === 'cap' && h.p.look.lens === 0xffc24a,
      'бутик: в розыске закрыт; розовая рубашка $150, кепка $200, золотые стёкла $90 — сразу на Рико; второй раз то же не продаётся');
    g.styleBuy('hat', 'fedora'); g.styleBuy('shirt', 'stock'); const back = h.p.look.wear === 'fedora' && h.p.look.shirt == null && S.money === m1 - 250;
    const car = g.vehicles.spawn('sedan', null, h.x + 3, h.z, 0, {}); d.sim(0.1); g.closeStyle(); h.place(car.x - 2.6, car.z, 0); d.sim(0.1); g.enter(); d.sim(0.3); const rl = g.rider && g.rider.look;
    eq(back && d.G.state === 'play' && h.mode === 'car' && rl && rl.wear == null && rl.lens === 0xffc24a, 'своя рубашка — бесплатно, шляпа меняется на соломенную; за рулём шляпы нет, очки те же');
    g.leaveCar(true); d.sim(0.1); g.vehicles.remove(car);
    d.save(); const keep = JSON.parse(localStorage.getItem('palmrush.v1')).style; eq(keep && keep.hat === 'fedora' && keep.lens === 'gold' && keep.shirt === 'stock', 'одежда сохраняется вместе с игрой');
    S.style = { shirt: 'stock', hat: 'none', lens: 'stock' }; g.applyStyle(); }
  eq(['pw-cap', 'pw-fedora', 'pt-wing'].every(id => MD[id]) && MD['pd-rico2'].native && MD['pd-rico2'].native.top === '47c69e', 'модели Tripo: кепка, шляпа, антикрыло; у Рико маски рубашки, цветов и стёкол (родная рубашка ' + (MD['pd-rico2'].native || {}).top + ')');
`);

// этап 19 (недоделанное этапа 16 «больше разных прохожих»): пенсионер, бегунья, сёрфер и деловая дама — модели Tripo,
// перекрашиваются по маскам, как прежние; если модель не пришла — рисуется похожим прежним видом
await run('новые прохожие', `
  fresh();
  const P = d.people, F = d.FOLKP, ids = ['pd-retiree', 'pd-jogger', 'pd-surfer', 'pd-yuppie'], nw = ['retiree', 'jogger', 'surfer', 'yuppie'];
  { const have = []; for (const id of ids) { const r = await fetch('models/' + id + '.mesh.json'); if (r.ok) { const j = await r.json(); if (j.bones && j.bones.length >= 20) have.push(id); } }
    eq(have.length === 4, 'четыре новых вида прохожих — модели со скелетом: ' + have.join(', ')); }
  { const M = d.MODELS, nat = ids.map(id => M[id] && M[id].native), hue = (x) => { const c = new d.THREE.Color(parseInt(x, 16)), o = {}; c.getHSL(o); return o.h * 360; };
    eq(nw.every((k, i) => F.CAST[k] === ids[i]) && ids.every(id => M[id] && M[id].kind === 'folk' && d.FOLK_IDS.includes(id)), 'новые виды — в списке видов и среди людей манифеста');
    eq(nat.every(n => n && hue(n.top) > 130 && hue(n.top) < 195 && hue(n.bottom) > 170 && hue(n.bottom) < 240), 'маски перекраски легли на одежду: родной верх мятный, низ голубой (' + nat.map(n => n && n.top + '/' + n.bottom).join(', ') + ')'); }
  { const n = {}, N = 3000; for (let i = 0; i < N; i++) { const c = F.castOf(F.randomLook(F.rng(1000 + i * 7), {})); n[c] = (n[c] || 0) + 1; }
    const f = (k) => (n[k] || 0) / N, s = (l) => l.map(k => k + ' ' + Math.round(f(k) * 100) + '%').join(', ');
    eq(nw.every(k => f(k) > 0.015) && ['guy', 'suit', 'girl', 'lady', 'tourist'].every(k => f(k) > 0.04), 'на улицах видны все: новые — ' + s(nw) + '; прежние — ' + s(['guy', 'suit', 'girl', 'lady', 'tourist'])); }
  { const B = (o) => F.castOf({ h: 1, top: 0x123456, legs: 'shorts', ...o });
    eq(B({ cop: true }) === 'cop' && B({ apron: true }) === 'vendor' && ['beachF', 'beachM'].includes(B({ beach: true })) && B({ legs: 'dress', hairLong: true }) === 'lady', 'полицейский, продавец, пляж и платье — прежними видами');
    let sk = 0, sh = 0; for (let i = 0; i < 400; i++) { const L = { h: 0.93 + i * 0.0003, top: i * 977, hairLong: true }; if (F.castOf({ ...L, legs: 'skirt' }) === 'yuppie') sk++; if (F.castOf({ ...L, legs: 'shorts' }) === 'jogger') sh++; }
    eq(sk > 60 && sk < 340 && sh > 100 && sh < 400, 'юбка — то девушка, то деловая дама (' + sk + ' из 400); шорты с длинными волосами — чаще бегунья (' + sh + ' из 400)'); }
  { const saved = { folk: P.folk, by: P.byCast, types: P.types };
    P.byCast = { tourist: { id: 'pd-tourist' }, guy: { id: 'pd-guy' }, girl: { id: 'pd-girl' } }; P.types = [P.byCast.guy];
    const t = (k) => P.typeFor({ cast: k }).id;
    eq(t('retiree') === 'pd-tourist' && t('surfer') === 'pd-guy' && t('jogger') === 'pd-girl' && t('yuppie') === 'pd-girl', 'модели нового вида нет — пенсионер рисуется туристом, сёрфер — парнем, бегунья и деловая дама — девушкой');
    P.byCast = { ...saved.by, retiree: { id: 'pd-retiree' } }; eq(t('retiree') === 'pd-retiree', 'модель пришла — пенсионер своей моделью');
    P.byCast = saved.by; P.types = saved.types; P.folk = saved.folk; }
`);

// 0.22.5: модели машин пришли позже старта (медленная сеть — старт ждёт их 9 с, потом едет на машинах из кода): поток и машины
// на стоянках получают кузов-модель прямо в игре; особые машины не трогаются
await run('модели позже старта', `
  fresh();
  const T = g.traffic, plain = () => T.cars.filter(c => !(c.extra || c.job || c.fleet || c.racer)), C = d.CARS;
  const pick = plain()[3], at = { x: pick.x, z: pick.z, s: pick.s, e: pick.e, v: pick.v };
  T.useModels(true); d.sim(0.1);
  eq(plain().every(c => !c.sigU) && !T.protos.some(p => p.tex) && !(T.copProto && T.copProto.tex), 'старт без моделей: весь поток — машины из кода (' + plain().length + ')');
  const ex = T.cars.find(c => !c.cop && !c.sigU); ex.extra = true; /* как скорая или спецназ — особая */
  const m0 = C.sedan.model; C.sedan.model = null; const pc = g.vehicles.spawn('sedan', null, h.x + 6, h.z, 0, {}); C.sedan.model = m0;
  eq(pc && !pc.model, 'седан на стоянке без модели — машина из кода');
  const n = g.upgradeCars(); d.sim(0.1);
  eq(n >= plain().length && plain().every(c => c.sigU) && T.protos.every(p => p.tex) && T.copProto.tex, 'модели пришли — поток из моделей: заменено ' + n);
  eq(pick.e === at.e && Math.abs(pick.s - at.s) < 3 && pick.mesh.parent === d.engine.scene && Math.hypot(pick.mesh.position.x - pick.x, pick.mesh.position.z - pick.z) < 0.01, 'та же машина на том же месте пути, новый кузов на сцене');
  eq(!ex.sigU, 'особая машина не тронута'); ex.extra = false;
  eq(pc.model === m0 && pc.S && pc.S.L1 > 1, 'машина на стоянке стала моделью (' + pc.model + ')');
  eq(T.cars.filter(c => c.seats && c.riders && c.riders.length).length >= 5, 'в машинах-моделях с местами — водители');
  eq(g.upgradeCars() === 0, 'второй раз — заменять нечего');
  { const id = C.police.model; C.police.model = 'net-takoy'; T.buildProtos(); const cops = plain().filter(c => c.cop); for (const c of cops) T.reskin(c, T.copProto); C.police.model = id; eq(cops.length && cops.every(c => c.paint !== null), 'модель патрульной ещё не пришла — патруль на белых седанах (' + cops.length + ')');
    const k = g.upgradeCars(); d.sim(0.1); eq(k >= cops.length && cops.every(c => c.paint === null && c.riders && c.riders.length && c.mesh.parent === d.engine.scene) && T.copProto.model === id, 'пришла — те же машины стали чёрно-белыми, водители на местах: ' + k); eq(g.upgradeCars() === 0, 'и снова заменять нечего'); }
  g.vehicles.remove(pc);
`);

// 0.24.0: анимации и физика — руки на руле гидроцикла и катера, крен внутрь поворота, лодка без газа теряет ход, пловец в воде,
// сбитый отлетает по ходу машины, удар доходит вместе с движением, посадка с пассажирской стороны, прыжок из машины на ходу, рулевые
await run('анимации и физика', `
  fresh(); g.police.off = true; g.god = true; const F = g.fleet, P = d.people, V = g.vehicles;
  for (let i = 0; i < 900 && !(P.folk && P.types.length); i++) await new Promise(r => setTimeout(r, 100)); /* люди-модели и их движения — для поз за рулём */
  const keys = (thr, steer = 0) => { g.auto = () => ({ thr, steer, hand: false, abs: null, mx: 0, mz: 0, mag: 0, fire: false, run: false }); };
  const board = (kind) => { const b = F.list.find(q => q.kind === kind && !q.driver); tp(b.x + Math.cos(b.a) * (b.wid / 2 + 0.6), b.z - Math.sin(b.a) * (b.wid / 2 + 0.6)); g.enter(); return b; };
  // руки за рулём: кисти (запястья) — у точек руля в осях лодки
  const wrists = (b) => { const S = b.seat(0); for (const t of P.types) t.begin(); /* в проверках кадры не рисуются — строки людей не освобождаются */ P.poseRider(b, 0, g.heroLook(false), 0, b.x, b.z, 1e12); const R = P.rideAt, T = R.T, wp = T.wp, kb = T.kb, KR = d.FOLKP.KEYS.indexOf('hR'), KL = d.FOLKP.KEYS.indexOf('hL'), KFR = d.FOLKP.KEYS.indexOf('fR');
    const at = (k) => [R.ox + wp[kb[k] * 3] * R.sc, R.oy + wp[kb[k] * 3 + 1] * R.sc, R.oz + wp[kb[k] * 3 + 2] * R.sc], dist = (a, q) => Math.hypot(a[0] - q[0], a[1] - q[1], a[2] - q[2]);
    return { r: dist(at(KR), S.grip[0]), l: dist(at(KL), S.grip[1]), f: S.feet ? dist(at(KFR), S.feet[0]) : 0 }; };
  { const b = board('jetski'); eq(h.mode === 'boat' && h.boat === b, 'сел на гидроцикл');
    const w = wrists(b); eq(w.r < 0.07 && w.l < 0.07 && w.f < 0.06, 'гидроцикл: руки на рукоятках, стопы в нишах — промах кистей ' + (w.r * 100).toFixed(1) + ' и ' + (w.l * 100).toFixed(1) + ' см, стопы ' + (w.f * 100).toFixed(1) + ' см');
    keys(1); d.sim(3); keys(1, -1); d.sim(1.2); eq(b.w > 0.5 && b.roll < -0.1, 'в повороте влево гидроцикл ложится влево, внутрь поворота: крен ' + b.roll.toFixed(2));
    keys(1, 1); d.sim(1.6); eq(b.w < -0.5 && b.roll > 0.1, 'вправо — вправо: крен ' + b.roll.toFixed(2));
    keys(1); d.sim(2.5); const v0 = b.speed; keys(0); d.sim(2.5); eq(v0 > 12 && b.speed < v0 * 0.45, 'без газа теряет ход: ' + (v0 * 3.6).toFixed(0) + ' → ' + (b.speed * 3.6).toFixed(0) + ' км/ч за 2,5 с');
    keys(0); d.sim(4); g.leaveBoat(true); g.auto = null; }
  { const b = board('speed'); const w = wrists(b); eq(h.boat === b && w.r < 0.06 && w.l < 0.06, 'катер: руки на штурвале — промах ' + (w.r * 100).toFixed(1) + ' и ' + (w.l * 100).toFixed(1) + ' см'); g.leaveBoat(true); }
  // пловец — в воде: спина у поверхности, а не всё тело над водой
  { h.stopSwim(); h.startSwim(M.BEACH.x1 + 40, 30, Math.PI / 2); walk(1, 0); d.sim(1.5); g.auto = null; const sw = d.WATER.swellAt(h.x, h.z).h;
    eq(h.swim && h.p.tilt > 1.2 && h.p.y < M.WATER_Y + sw - 0.12 && h.p.y > M.WATER_Y + sw - 0.4, 'плывёт в воде: тело на ' + (M.WATER_Y + sw - h.p.y).toFixed(2) + ' м под поверхностью'); h.stopSwim(); }
  // разгон по пустому проспекту (x = −150): впереди дорога, ни воды, ни встречных
  const strip = () => { const x = M.VX[2] - 4.8, z = -70; tp(x + 3, z); const c = V.spawn('sedan', null, x, z, 0, {}); d.sim(0.2); for (const q of [...g.traffic.cars]) if (Math.hypot(q.x - c.x, q.z - c.z) < 90) g.traffic.removeCar(q);
    tp(c.x + Math.cos(c.a) * 2, c.z - Math.sin(c.a) * 2); g.enter(); keys(1); d.sim(1.2); return c; };
  // сбитый машиной отлетает по ходу машины и не попадает под неё снова
  { strip();
    const car = h.car, fx = Math.sin(car.a), fz = Math.cos(car.a), w = g.peds.walkers.find(q => !q.cop && q.st === 'walk' && Math.hypot(q.p.x - car.x, q.p.z - car.z) > 30);
    car.vx = fx * 14; car.vz = fz * 14; car.speed = 14; w.st = 'cower'; w.t = 0; w.hp = 500; w.p.x = car.x + fx * (car.len / 2 + 0.25); w.p.z = car.z + fz * (car.len / 2 + 0.25); w.p.y = 0.14; const x0 = w.p.x, z0 = w.p.z;
    let n = 0; const on = () => { n = g.peds.events.filter(e => e.t === 'runover' && e.w === w).length; }; let tt = 0; while (w.st === 'cower' && tt < 1) { d.sim(0.05); tt += 0.05; } const hp1 = w.hp; d.sim(1.0);
    const along = (w.p.x - x0) * fx + (w.p.z - z0) * fz; eq(w.st !== 'cower' && along > 2, 'сбитый на 50 км/ч отлетает по ходу машины на ' + along.toFixed(1) + ' м (' + w.st + ', ' + M.surface(w.p.x, w.p.z) + ')');
    eq(w.hp === hp1, 'та же машина не бьёт его снова, пока он отлетает (здоровье ' + hp1 + ' → ' + w.hp + ')'); keys(0); d.sim(1); g.leaveCar(true); V.remove(car); g.auto = null; }
  // полицейский пешком тоже попадает под машину (раньше машина проходила сквозь него)
  { strip();
    const car = h.car, fx = Math.sin(car.a), fz = Math.cos(car.a), P = g.police; P.atLeast(1);
    const ag = P.addCop(car.x + fx * (car.len / 2 + 0.25), car.z + fz * (car.len / 2 + 0.25), car.a + Math.PI, {}); ag.hp = 30; const x0 = ag.p.x, z0 = ag.p.z, cops0 = S.stats.cops;
    car.vx = fx * 14; car.vz = fz * 14; car.speed = 14; d.sim(1.0); const along = (ag.p.x - x0) * fx + (ag.p.z - z0) * fz;
    eq(ag.st === 'down' && along > 2 && S.stats.cops === cops0 + 1, 'полицейского на 50 км/ч сбивает, а не проезжает сквозь: ' + ag.st + ', отлетел на ' + along.toFixed(1) + ' м (' + M.surface(ag.p.x, ag.p.z) + ')');
    keys(0); d.sim(1); g.leaveCar(true); V.remove(car); g.auto = null; P.clear(); d.sim(0.5); }
  // удар доходит вместе с движением: в миг нажатия урона ещё нет, через 0,3 с — есть
  { const w = lone(0.9); tp(w.p.x + 0.9, w.p.z, -Math.PI / 2); w.brave = false; w.st = 'cower'; w.t = 0; const hp0 = w.hp; h.cool = 0; g.cycle(1, 'fist'); h.cool = 0; g.attack({ x: -1, z: 0 }); const hpNow = w.hp; d.sim(0.3);
    eq(hpNow === hp0 && w.hp < hp0, 'кулак: урон через ' + d.MELEE_HIT.fist + ' с после замаха, а не в миг нажатия (' + hp0 + ' → ' + hpNow + ' → ' + w.hp + ')'); }
  // посадка: с пассажирской стороны — в пассажирскую дверь; дверь у модели без разметки — у водительского места
  { const pl = place('home'); tp(pl.x + 2, pl.z + 30); /* герой рядом, иначе далёкую машину уберут с улицы */ const c = V.spawn('taxi', null, pl.x + 6, pl.z + 30, 0, {}); d.sim(0.2); const fx = Math.sin(c.a), fz = Math.cos(c.a); tp(c.x - fz * 1.9, c.z + fx * 1.9); g.enter();
    const B = g.board.list.find(q => q.car === c); eq(h.car === c && B && B.side === -1, 'сел с пассажирской стороны — через пассажирскую дверь (сторона ' + (B && B.side) + ', машина ' + (h.car === c ? 'та' : h.car ? h.car.id : 'нет') + ')'); d.sim(0.25);
    eq(!c.doorTarget || c.doorTarget[1] === 1 && c.doorTarget[0] === 0, 'открыта пассажирская дверь, водительская закрыта'); d.sim(1); g.leaveCar(true); V.remove(c);
    const s2 = V.spawn('sedan', null, pl.x + 6, pl.z + 30, 0, {}); eq(s2.doorZ > 0, 'дверь седана без разметки — у водительского места: ' + s2.doorZ.toFixed(2) + ' м от середины'); V.remove(s2); }
  // выпрыгнул на ходу: летит и валится
  { const pl = place('home'); const c = V.spawn('sedan', null, pl.x + 6, pl.z + 30, 0, {}); d.sim(0.2); tp(c.x + Math.cos(c.a) * 2, c.z - Math.sin(c.a) * 2); g.enter(); keys(1); d.sim(1.0); const v = h.car.speed; keys(0); g.auto = null; g.leaveCar(false);
    eq(h.mode === 'foot' && v > 4.5 && v < 9 && !!h.fly, 'выпрыгнул на ' + (v * 3.6).toFixed(0) + ' км/ч — летит по ходу машины'); d.sim(3); V.remove(c); }
  // декоративные лодки: у моторных и парусника есть рулевой
  for (let i = 0; i < 450 && !g.boats.list.some(b => b.model); i++) await new Promise(r => setTimeout(r, 100)); /* модели лодок грузятся после людей */
  { const L = g.boats.list, need = L.filter(b => b.model === 'bt-motor' || b.model === 'bt-sail'); eq(need.length === 3 && need.every(b => b.crew), 'у моторных лодок и парусника есть рулевой: ' + need.filter(b => b.crew).length + ' из ' + need.length); }
`);

// ---------- этап 24: движения ----------
await run('движения тела', `
  for (let i = 0; i < 900 && !(d.people.folk && d.people.wpn.rifle.userData.model); i++) await new Promise(r => setTimeout(r, 100)); // люди и оружие приходят после старта
  fresh(); g.god = true; g.police.off = true; S.set.cam = 'iso'; g.camv.snap = true; const P = d.people, CL = d.CLIPS, W = d.WEAP;
  const still = { mx: 0, mz: 0, mag: 0, run: false };
  eq(P.folk && ['jump', 'jumpdown', 'climb', 'box2', 'box3', 'kick', 'turn', 'hurt', 'shoot'].every(k => CL[k]), 'пришли новые клипы: ' + Object.keys(CL).length + ' всего');
  eq(P.typeOf(h.p).id === 'pd-rico2' && P.typeOf(h.p).geo.index.count / 3 > 18000, 'Рико подробный: ' + Math.round(P.typeOf(h.p).geo.index.count / 3) + ' треугольников');
  { const bad = P.types.filter(t => { const A = t.geo.attributes.aHand.array; let f = 0, th = 0; for (let i = 0; i < A.length; i += 4) { if (A[i] > 0) f++; if (A[i + 2] > 0) th++; } return !(f > 20 && th > 4 && t.palmL > 0.01 && t.palmL < 0.12); }); eq(bad.length <= 1 && P.types.every(t => t.palmL > 0.01 && t.palmL < 0.12), 'пальцы сгибаются у всех видов людей (у доньи Розы большой палец прижат): ' + P.types.length + (bad.length ? ', нет у ' + bad.map(t => { const A = t.geo.attributes.aHand.array; let f = 0, th = 0; for (let i = 0; i < A.length; i += 4) { if (A[i] > 0) f++; if (A[i + 2] > 0) th++; } return t.id + ' ' + f + '/' + th + ' ' + t.palmL; }) : '')); }
  // разгон, торможение, разворот
  const bx = M.BEACH.x0 + 13; tp(bx, 30); d.sim(0.5); walk(0, 1, true); let t = 0; while (h.speed < 5 && t < 2) { d.sim(1 / 30); t += 1 / 30; } const lean = h.p.mo.tilt; eq(t > 0.18 && t < 0.42, 'разгон до бега за ' + t.toFixed(2) + ' с'); eq(lean > 0.05, 'при разгоне тело наклонено вперёд: ' + lean.toFixed(2) + ' рад');
  d.sim(0.8); const zb = h.z; walk(0, 0); t = 0; let back = 0; while (h.speed > 0.2 && t < 2) { d.sim(1 / 30); t += 1 / 30; back = Math.min(back, h.p.mo.tilt); } eq(t > 0.12 && t < 0.4 && h.z - zb < 1.2, 'с бега останавливается за ' + t.toFixed(2) + ' с и ' + (h.z - zb).toFixed(2) + ' м'); eq(back < -0.04 && h.p.once && h.p.once.name === 'stop', 'тормозя, откидывается назад (' + back.toFixed(2) + ') и упирается ногами');
  // стопы на бордюре: одна на тротуаре, другая на дороге
  { let sp = null; for (let x = -200; x < 300 && !sp; x += 2.5) for (let z = -160; z < 160; z += 0.05) if (M.surfaceR(x, z) === 'road' && M.surfaceR(x, z + 0.06) === 'walk' && M.surfaceR(x + 0.6, z) === 'road' && M.surfaceR(x - 0.6, z + 0.06) === 'walk' && !M.queryColliders(x, z, 1, []).length) { sp = [x, z + 0.03]; break; }
    let best = 0; for (let k = -5; k <= 5; k++) { tp(sp[0], sp[1] + k * 0.04, Math.PI / 2); for (let i = 0; i < 14; i++) { d.sim(1 / 30); P.draw(h.x, h.z, 30); } best = Math.max(best, Math.abs(h.p.mo.fl - h.p.mo.fr)); }
    eq(Math.abs(best - 0.14) < 0.03, 'на бордюре одна стопа выше другой на ' + best.toFixed(3) + ' м'); }
  // прыжок
  tp(bx, 30); d.sim(0.3); eq(g.jumpKey() === 'jump' && !!h.jmp, 'клавиша прыжка: оторвался от земли'); let top = 0; t = 0; while (h.jmp && t < 2) { d.sim(1 / 30); t += 1 / 30; top = Math.max(top, h.p.air ? h.p.air.lift : 0); } eq(top > 0.55 && top < 0.95 && t > 0.5 && t < 0.85, 'прыжок: ' + top.toFixed(2) + ' м вверх, ' + t.toFixed(2) + ' с'); d.sim(0.05); eq(h.p.mo.dip > 0.005 || h.p.mo.dv > 0, 'приземлился с приседом');
  walk(0, 1, true); d.sim(0.8); const zj = h.z; g.input.mz = 1; g.input.mag = 1; g.jumpKey(); g.input.mz = 0; g.input.mag = 0; t = 0; while (h.jmp && t < 2) { d.sim(1 / 30); t += 1 / 30; } eq(h.z - zj > 2.6, 'с бега прыгает на ' + (h.z - zj).toFixed(1) + ' м'); walk(0, 0);
  // перелезает через перила набережной и через капот
  { let r = null, zm = 0; for (const q of M.colliders.rects) { if (q.tag !== 'rail' || q.x1 - q.x0 > 0.5 || !M.wadable(q.x0 - 1.4, (q.z0 + q.z1) / 2) || !M.wadable(q.x1 + 1.4, (q.z0 + q.z1) / 2)) continue; for (let z = q.z0 + 2; z < q.z1 - 2 && !r; z += 1.7) if (g.vaultFind(q.x0 - 0.5, z, 1, 0, 1.1)) { r = q; zm = z; } if (r) break; }
    tp(r.x0 - 0.5, zm, Math.PI / 2); d.sim(0.1); const k = g.jumpKey(), H = h.jmp && h.jmp.H; t = 0; while (h.jmp && t < 2) { d.sim(1 / 30); t += 1 / 30; } eq(k === 'vault' && h.x > r.x1 + 0.2, 'перелез через перила (' + H + ' м) за ' + t.toFixed(2) + ' с'); }
  { const p = place('home'); tp(p.x, p.z); d.sim(0.4); const c = g.vehicles.list.find(q => !q.gone && q.kind !== 'moto' && !g.traffic.cars.includes(q)); const sx = Math.sin(c.a), cz = Math.cos(c.a), f = (c.len || 4.4) * 0.36, w = (c.wid || 1.8) / 2; let ok = 0, any = 0;
    for (const sg of [1, -1]) { const x = c.x + sx * f + cz * sg * (w + 0.5), z = c.z + cz * f - sx * sg * (w + 0.5), v = g.vaultFind(x, z, -cz * sg, sx * sg, 1.1); if (v) { any = v; ok++; } } eq(ok > 0 && Math.abs(any.H - 1) < 0.01 && any.L > 1.8 && any.L < 3.6, 'через капот стоящей машины — тоже: ' + (any ? any.L.toFixed(1) + ' м' : 'нет')); }
  { const r = M.colliders.rects.find(q => q.tag === 'b' && q.x1 - q.x0 > 10 && q.z1 - q.z0 > 10 && M.surface(q.x0 - 3, (q.z0 + q.z1) / 2) !== 'water'); eq(!g.vaultFind(r.x0 - 0.6, (r.z0 + r.z1) / 2, 1, 0, 1.2), 'через дом не перелезть'); }
  // связка ударов
  tp(bx, 30); d.sim(0.3); g.auto = () => ({ thr: 0, steer: 0, hand: false, abs: null, mx: 0, mz: 0, mag: 0, fire: false, run: false }); g.cycle(1, 'fist'); g.comboT = -9; h.cool = 0; const seq = []; for (let i = 0; i < 5; i++) { while (h.cool > 0) d.sim(1 / 30); g.attack({ x: 0, z: 1 }); d.sim(1 / 30); seq.push(h.p.once && h.p.once.name); } eq(seq.join() === 'jab,box,hook,kick,jab', 'связка: ' + seq.join(' → '));
  // сбит — лежит и встаёт
  d.sim(1); h.knock(0, 1, 5); eq(!!h.fly, 'отлетел'); t = 0; let lay = 0; while ((h.fly || h.rise) && t < 4) { d.sim(1 / 30); t += 1 / 30; if (h.rise && h.p.fall === 1) lay += 1 / 30; } eq(lay > 0.25 && t > 1.2 && t < 2.6 && !h.p.fall && h.foot, 'упал, полежал ' + lay.toFixed(2) + ' с и встал: всего ' + t.toFixed(2) + ' с');
  // оружие двумя руками: кисти — на рукояти и на цевье
  for (const id of ['pistol', 'smg', 'shotgun', 'rifle']) { S.guns[id] = 1; S.ammo[id] = 50; g.cycle(1, id); h.p.act = 'aim'; h.p.gun = 1; h.aimHold = 3; for (let i = 0; i < 30; i++) { h.aimHold = 3; d.sim(1 / 30); } P.draw(h.x, h.z, 30);
    const T = P.typeOf(h.p), sc = T.h * h.p.look.h, K = d.FOLKP.KEYS, at = (k) => { const o = T.kb[K.indexOf(k)] * 3; return [T.wp[o] * sc, T.wp[o + 1] * sc, T.wp[o + 2] * sc]; }; P.poseFolk(h.p); const R = at('hR'), L = at('hL'), dd = Math.hypot(R[0] - L[0], R[1] - L[1], R[2] - L[2]);
    eq(R[1] > 0.95 && L[1] > 0.85 && R[2] > 0.1 && L[2] > 0.15 && dd < 0.62 && P.wpn[id].count >= 1 && P.wpn[id].userData.model, id + ': обе руки на оружии (кисти в ' + dd.toFixed(2) + ' м друг от друга), модель Tripo'); }
  // моргание и речь
  { const F = d.FACE, any = P.types.filter(t => t.blinks).length, talk = P.types.filter(t => t.talks).length; eq(any >= 20 && talk === P.types.length, 'моргают ' + any + ' видов людей (остальные в тёмных очках), говорят все ' + talk); let shut = 0; for (let i = 0; i < 600; i++) if (F.blinkAt(i / 60, 7) > 0.5) shut++; eq(shut > 6 && shut < 60, 'за 10 с глаза закрыты ' + (shut / 60).toFixed(2) + ' с'); let mx = 0, mn = 1; for (let i = 0; i < 300; i++) { const v = F.mouthAt(i / 60, 3); mx = Math.max(mx, v); mn = Math.min(mn, v); } eq(mx > 0.7 && mx <= 1 && mn === 0, 'рот открывается по слогам: 0…' + mx.toFixed(2)); }
  g.cycle(1, 'fist'); h.p.act = null; g.god = false; g.police.off = false;
`);

// этап 25: магазин и перезарядка, присед, граната и коктейль Молотова, снайперская винтовка, враги в укрытиях, падение по физике, тихий захват
await run('стрельба и враги', `
  fresh(); g.police.off = true; g.god = true; const P = d.people, T = g.tac, NT = d.NADE, W = d.WEAPONS, sim = (s) => { for (let i = 0; i < Math.round(s * 30); i++) d.sim(1 / 30); };
  for (let i = 0; i < 300 && !P.folk; i++) await new Promise(r => setTimeout(r, 100));
  // магазин: 12 в пистолете, пустой — меняет сам, R — раньше времени; запас не пропадает
  { g._pt = { x: -92, z: 253 }; /* двор порта: пусто и машины потока не ездят */ tp(g._pt.x, g._pt.z); d.sim(0.3); S.mag = {}; S.guns.pistol = 1; S.ammo.pistol = 40; g.cycle(1, 'pistol'); eq(h.magOf(S) === 12, 'в магазине пистолета 12 из 40');
    for (let i = 0; i < 12; i++) { h.cool = 0; g.attack({ x: 0, z: 1 }); } eq(S.ammo.pistol === 28 && S.mag.pistol === 0, 'двенадцать выстрелов: в магазине 0, всего 28'); sim(0.4); eq(!!h.rel && h.p.rel !== null, 'пустой магазин — перезаряжает сам');
    h.cool = 0; const a0 = S.ammo.pistol; g.attack({ x: 0, z: 1 }); eq(S.ammo.pistol === a0, 'пока перезаряжает — не стреляет'); sim(1.5); eq(!h.rel && S.mag.pistol === 12 && S.ammo.pistol === 28, 'через 1,3 с в магазине снова 12, всего 28');
    for (let i = 0; i < 3; i++) { h.cool = 0; g.attack({ x: 0, z: 1 }); } g.reloadKey(); eq(!!h.rel, 'R — перезарядка раньше времени'); S.guns.smg = 1; S.ammo.smg = 60; g.cycle(1, 'smg'); eq(!h.rel && h.magOf(S) === 30, 'сменил оружие — перезарядка прервана'); g.cycle(1, 'pistol'); eq(S.mag.pistol === 9, 'и магазин остался неполным: ' + S.mag.pistol);
    d.ui.setWeapon('pistol', S.ammo.pistol); eq(/^9\\D*16$/.test(d.ui.el('h-ammo').textContent), 'на экране — магазин и запас: ' + d.ui.el('h-ammo').textContent); }
  // присел: ниже, медленнее, ствол ниже; побежал — встал
  { for (let i = 0; i < 40 && g.coverFind(h.x, h.z); i++) tp(g._pt.x + i * 2, g._pt.z); g.toggleCover(); eq(h.crouch && !h.cover, 'в чистом поле X — присел'); walk(0, 1); sim(1); eq(h.speed < 1.8 && h.duck > 0.25 && h.p.duck > 0.25, 'гуськом: ' + h.speed.toFixed(1) + ' м/с, таз ниже на ' + h.duck.toFixed(2) + ' м'); eq(h.gunY < 1.1, 'ствол на высоте ' + h.gunY.toFixed(2)); walk(0, 1, true); sim(0.8); eq(!h.crouch && h.duck < 0.02, 'побежал — встал'); walk(0, 0); sim(0.3); }
  // граната: летит дугой, стукается, рвётся через пару секунд; стена закрывает
  { S.guns.grenade = 1; S.ammo.grenade = 3; g.cycle(1, 'pistol'); const dd = [[1, 0], [-1, 0], [0, 1], [0, -1]].find(([x, z]) => M.rayHit(h.x, h.z, h.x + x * 14, h.z + z * 14, true, 0.3) >= 1 && M.surface(h.x + x * 12, h.z + z * 12) !== 'water' && !g.traffic.cars.some(c => Math.hypot(c.x - h.x - x * 8, c.z - h.z - z * 8) < 9)) || [1, 0]; g.throwPt = () => ({ x: h.x + dd[0] * 12, z: h.z + dd[1] * 12 }); const w = g.peds.walkers.find(q => q.st === 'walk' && !q.cop); const n0 = g.nades.list.length; eq(g.toss() === true, 'G — бросок, оружие в руке прежнее'); sim(0.4); const N = g.nades.list[n0]; eq(!!N && S.ammo.grenade === 2 && h.weapon === 'pistol', 'граната летит, осталось 2'); let top = 0; for (let i = 0; i < 40 && g.nades.list.includes(N) && !N.hits; i++) { d.sim(1 / 30); top = Math.max(top, N.y); } const L = Math.hypot(N.x - h.x, N.z - h.z); eq(top > 2.2 && Math.abs(L - 12) < 1.5, 'дуга до ' + top.toFixed(1) + ' м, упала в ' + L.toFixed(1) + ' м');
    w.st = 'cower'; w.t = 0; w.p.x = N.x + 2; w.p.z = N.z; w.p.y = M.groundY(w.p.x, w.p.z); let k = 0; while (g.nades.list.includes(N) && k++ < 120) d.sim(1 / 30); eq(k < 100, 'рванула через ' + N.t.toFixed(1) + ' с, прохожий в двух метрах: ' + w.st); delete g.throwPt; sim(0.5); }
  // коктейль Молотова: разбивается сразу, огонь горит и жжёт
  { S.guns.molotov = 1; S.ammo.molotov = 2; g.throwPt = () => ({ x: h.x + 9, z: h.z }); sim(1); g.toss('molotov'); let k = 0; while (!g.nades.fires.length && k++ < 90) d.sim(1 / 30); const F = g.nades.fires[0]; d.sim(0.3); eq(!!F && g.flames.n > 10, 'бутылка разбилась — огонь на ' + (F ? F.R : 0) + ' м, языков пламени ' + g.flames.n);
    if (F) { const c = P.list.length; void c; g.god = false; h.health = 100; h.armor = 0; tp(F.x, F.z); sim(1); eq(h.health < 95, 'в огне Рико теряет здоровье: ' + h.health.toFixed(0)); g.god = true; h.health = 100; tp(F.x - 9, F.z); sim(NT.fireT); eq(!g.nades.fires.length, 'через ' + NT.fireT + ' с погасло'); } delete g.throwPt; }
  // снайперская винтовка: далеко и насмерть
  { eq(W.sniper.range > 100 && W.sniper.mag === 5 && W.sniper.zoom > 3, 'снайперская: ' + W.sniper.range + ' м, 5 в магазине, прицел ×' + W.sniper.zoom); for (let i = 0; i < 300 && !P.wpn.sniper.userData.model; i++) await new Promise(r => setTimeout(r, 100)); eq(!!P.wpn.sniper.userData.model, 'модель винтовки на месте'); }
  // враги: укрытие больше половины времени
  { T.time += 60; let best = []; for (const G of g.gangs.list) for (const a of G.members) a._w = [a.gun, a.range]; for (const [id, gi] of [['shark', 0], ['cobra', 1], ['shark', 2], ['cobra', 0]]) { const G = g.gangs.of(id), gr = G.groups[gi]; tp(gr.x + 11, gr.z, -Math.PI / 2); sim(0.3); for (const a of G.members) { a.gun = 'pistol'; a.range = 14; } S.ammo.pistol = 60; g.cycle(1, 'pistol'); g.gangs.provoke(G, 'shots'); T.stats.cover = T.stats.open = 0; sim(20); const s = T.stats, r = s.cover / (s.cover + s.open); best.push(id + ' ' + (r * 100).toFixed(0) + '%'); T._sum = (T._sum || 0) + r; for (const a of G.members) a.hostile = false; G.hostile = false; tp(0, 0); sim(0.5); }
    eq(T._sum / 4 > 0.5, 'в перестрелке враги в укрытии: ' + best.join(', ') + ' — в среднем ' + (T._sum * 25).toFixed(0) + '%'); for (const G of g.gangs.list) for (const a of G.members) [a.gun, a.range] = a._w; eq(T.stats.flanks > 0, 'обходов ' + T.stats.flanks + ', зовов ' + T.stats.calls + ', бросков ' + T.stats.tosses); }
  // спрятался за машиной — пуля в машину; высунулся — поверх неё
  { const c = g.vehicles.spawn('rush', null, g._pt.x, g._pt.z, 0, {}), nx = 1, nz = 0, tc = g.traffic.cars; g.traffic.cars = []; tp(c.x + nx * 7, c.z + nz * 7); const a = g.gangs.of('shark').members[0], o = { x: a.p.x, z: a.p.z }; a.p.x = c.x - nx * 1.5; a.p.z = c.z - nz * 1.5; a.p.y = M.groundY(a.p.x, a.p.z); a.tac = { st: 'hide', cv: { x: a.p.x, z: a.p.z, nx: -nx, nz: -nz, low: true, ref: c }, duck: 0.5 }; a.p.duck = 0.5; const r1 = g.trace(h.x, 1.36, h.z, -nx, -nz, 0, 30, null); a.tac.st = 'peek'; a.p.duck = 0; const r2 = g.trace(h.x, 1.36, h.z, -nx, -nz, 0, 30, null); eq(r1.kind === 'car' || r1.kind === 'hid', 'спрятался за машиной — пуля в неё: ' + r1.kind); eq(r2.kind === 'foe', 'высунулся — пуля в него: ' + r2.kind); a.tac = null; a.p.x = o.x; a.p.z = o.z; a.p.duck = 0; g.vehicles.remove(c); g.traffic.cars = tc; }
  // тело падает по физике: летит от выстрела, ложится и успокаивается, кости не рвутся
  if (P.folk) { tp(g._pt.x, g._pt.z); sim(0.3); const w = g.peds.walkers.find(q => q.st !== 'down' && !q.held && !q.cop); w.p.x = h.x + 4; w.p.z = h.z; w.p.y = M.groundY(w.p.x, w.p.z); w.st = 'cower'; w.t = 0; d.sim(1 / 30); P.draw(h.x, h.z, 60); g.people.killV = 5; g.peds.hurt(w, 999, h.x, h.z, 'shot'); const R = w.p.rag; eq(!!R, 'убит рядом — падает по физике, а не клипом'); if (R) { sim(3); let err = 0; for (const [a, b, L] of R.hard) err = Math.max(err, Math.abs(Math.hypot(R.X[a * 3] - R.X[b * 3], R.X[a * 3 + 1] - R.X[b * 3 + 1], R.X[a * 3 + 2] - R.X[b * 3 + 2]) - L) / L); let hi = 0; for (let i = 0; i < 15; i++) hi = Math.max(hi, R.X[i * 3 + 1] - R.G[i]); eq(err < 0.12, 'кости не растянулись: ' + (err * 100).toFixed(1) + '%'); eq(hi < 0.75 && R.done, 'лёг и успокоился за ' + R.t.toFixed(1) + ' с, выше всего ' + hi.toFixed(2) + ' м'); eq(w.p.x > h.x + 4.1, 'отбросило от стрелявшего на ' + (w.p.x - h.x - 4).toFixed(1) + ' м'); } }
  // тихий захват со спины
  { const G = g.gangs.of('cobra'), a = G.groups[2].members[0]; G.hostile = false; for (const q of G.members) q.hostile = false; const o = { x: a.p.x, z: a.p.z }, stars0 = g.police.stars, k0 = S.stats.takes || 0; g.police.off = false; for (const q of G.groups[2].members) if (q !== a) { q.p.x += 40; } tp(o.x - Math.sin(a.p.a) * 1.0, o.z - Math.cos(a.p.a) * 1.0, a.p.a); g.hud(0.1); eq(g.takeOn, 'сзади — подсказка «снять тихо»: ' + d.ui.el('hint').textContent); g.use(); eq(!!h.take && a.held, 'захват начался'); sim(1.6); eq(a.st === 'down' && !h.take && (S.stats.takes || 0) === k0 + 1, 'снят, счёт ' + S.stats.takes); eq(g.police.stars === stars0 && !G.hostile, 'без шума: розыска нет, банда не всполошилась'); g.police.off = true;
    const b = G.groups[1].members[0]; tp(b.p.x + Math.sin(b.p.a) * 1.2, b.p.z + Math.cos(b.p.a) * 1.2, b.p.a + Math.PI); g.hud(0.1); eq(!g.takeOn, 'спереди — нельзя'); }
  // колесо — девять мест, кнопки 1–9
  eq(d.WORDER.length === 9 && !d.keyFixed('KeyG') && d.keyFixed('Digit9'), 'оружия девять видов, 7–9 — тоже номера'); d.ui.wheel(true, S, 2); eq(d.ui.el('wheel').querySelectorAll('.wh-s').length === 9, 'в колесе девять мест'); d.ui.wheel(false);
  // сохранение: магазины не теряются
  { S.mag.pistol = 5; g.save(); const q = JSON.parse(localStorage.getItem('palmrush.v1')); eq(q.mag.pistol === 5 && q.ammo.grenade !== undefined, 'магазины и гранаты — в сохранении'); }
  g.nades.clear(); g.god = false; fresh();
`);

// этап 27: Северный берег — холмы, туннель, путепровод, новые улицы
await run('новая карта', `
  fresh(); g.police.off = true; g.god = true; const V = g.vehicles, N = d.NORTHLAND, U = Object.getPrototypeOf(g.pursuit), RD = M.NORTH.roads;
  // ---------- земля и дороги ----------
  { const len = RD.reduce((a, e) => a + e.len, 0), L = RD.flatMap(e => { const o = []; for (let s = 2; s < e.len - 2; s += 5) o.push([e, s]); return o; }), pp = {}; let off = 0, dy = 0, sl = 0;
    for (const [e, s] of L) { const p = M.edgePoint(e, e.a, s, pp); if (M.surface(p.x, p.z) !== 'road') off++; dy = Math.max(dy, Math.abs(M.levelY(p.x, p.z, p.y + 0.3) - p.y)); }
    for (const e of RD) for (let i = 1; i < e.pts.length; i++) sl = Math.max(sl, Math.abs(e.y[i] - e.y[i - 1]) / (e.cum[i] - e.cum[i - 1]));
    eq(len > 8000 && RD.length > 100 && M.NORTH.blocks.length > 40, 'новые дороги: ' + (len / 1000).toFixed(1) + ' км, ' + RD.length + ' участков, кварталов ' + M.NORTH.blocks.length);
    eq(off === 0 && dy < 0.7 && sl > 0.25 && sl < 0.4, 'дорога лежит на земле: точек мимо ' + off + ' из ' + L.length + ', расхождение до ' + dy.toFixed(2) + ' м; самый крутой подъём ' + (sl * 100).toFixed(0) + ' %'); }
  { const T = M.NORTH.tun, top = Math.max(...RD.flatMap(e => e.y)); const a = M.levelY(206, -540, 0.6), b = M.levelY(206, -540, 7.4), c = M.levelY(-50, -556, 4);
    eq(top > 33 && a < 1.4 && b > 7 && Math.abs(c - 4) < 0.4 && !!T, 'вершина ' + top.toFixed(0) + ' м; у путепровода два уровня: ' + a.toFixed(1) + ' и ' + b.toFixed(1) + ' м; дно туннеля ' + c.toFixed(1) + ' м'); }
  { const go = (a, b) => { const r = M.routeTo(a[0], a[1], 0, 1, M.curbPoi(b[0], b[1])); if (!r) return null; let w = 0, l = 0; r.pts.forEach((p, i) => { const q = r.pts[i - 1]; if (q) { const L = Math.hypot(p[0] - q[0], p[1] - q[1]); l += L; for (let s = 0; s < L; s += 3) if (M.surface(q[0] + (p[0] - q[0]) * s / L, q[1] + (p[1] - q[1]) * s / L) === 'water') w++; } }); return [l, w]; };
    const A = [go([370, 0], [-222, -700]), go([-300, 200], [320, -700]), go([-222, -700], [220, 230])]; eq(A.every(r => r && r[1] === 0 && r[0] > 700 && r[0] < 2400), 'стрелки из города на вершину и обратно: ' + A.map(r => r ? r[0].toFixed(0) + ' м' : '—').join(', ') + ', по воде — 0'); }
  // ---------- машина на холмах ----------
  const start = (k, x, z, a) => { if (h.car) { const q = h.car; g.leaveCar(true); V.remove(q); } const c = V.spawn(k, null, x, z, a, {}); h.place(x, z, 0); h.mode = 'car'; h.car = c; c.driver = 'player'; c.maxHp = c.hp = 1e6; return c; };
  const I0 = () => ({ thr: 0, steer: 0, hand: false, abs: null, mx: 0, mz: 0, mag: 0, fire: false, run: false });
  const pilot = (c, G, vmax, T) => { const u = { car: c, pathT: 0, path: null, stuck: 0, rev: 0, revS: 1 }, r = { t: 0, max: -9, fly: 0, top: 0, wat: 0, stuck: 0, el: 0 };
    g.auto = (dt) => { const Z = I0(); U.dt = dt; if (u.rev > 0) { u.rev -= dt; Z.thr = -1; Z.steer = u.revS; return Z; } const q = U.route.call(U, u, { x: G[0], z: G[1] }); if (!q) return Z; const da = Math.atan2(Math.sin(Math.atan2(q.x - c.x, q.z - c.z) - c.a), Math.cos(Math.atan2(q.x - c.x, q.z - c.z) - c.a)), vT = Math.max(5, vmax - q.turn * 17); if (c.speed < 0.8) { u.stuck += dt; if (u.stuck > 1.2) { u.stuck = 0; u.rev = 1.1; u.revS = da > 0 ? 1 : -1; r.stuck++; } } else u.stuck = 0; Z.thr = Math.max(-1, Math.min(1, (vT - c.vf) * 0.5)); Z.steer = Math.max(-1, Math.min(1, -da * 2.3)); return Z; };
    for (; r.t < T && Math.hypot(c.x - G[0], c.z - G[1]) > 16; r.t += 1 / 30) { d.sim(1 / 30); r.max = Math.max(r.max, c.el); if (c.fly) { r.fly++; r.top = Math.max(r.top, c.air); } if (M.surface(c.x, c.z) === 'water') r.wat++; if (!c.fly) r.el = Math.max(r.el, Math.abs(c.el - M.levelY(c.x, c.z, c.el + 0.4))); } g.auto = null; r.d = Math.hypot(c.x - G[0], c.z - G[1]); return r; };
  { const c = start('sport', -150, -300, Math.PI), r = pilot(c, [-225, -702], 17, 120); eq(r.d < 17 && r.max > 32 && r.wat === 0 && r.stuck < 3 && r.el < 0.9, 'с моста на вершину по серпантину: ' + r.t.toFixed(0) + ' с, поднялся до ' + r.max.toFixed(0) + ' м'); }
  { const c = start('sport', 300, -537, -1.6), r = pilot(c, [-230, -551], 24, 90); eq(r.d < 17 && r.max > 7 && r.max < 9 && r.wat === 0, 'шоссе: по путепроводу (' + r.max.toFixed(1) + ' м) и сквозь туннель — ' + r.t.toFixed(0) + ' с'); }
  { const c = start('sport', 128, -716, Math.atan2(-2, 56)), r = { fly: 0, top: 0 }; g.traffic.cars.filter(q => Math.abs(q.x - 128) < 14 && q.z < -600).forEach(q => g.traffic.remove(q)); c.vz = 23; c.vx = -0.8; g.auto = () => { const Z = I0(); Z.thr = 1; return Z; }; for (let t = 0; t < 3.6; t += 1 / 30) { d.sim(1 / 30); if (c.fly) { r.fly++; r.top = Math.max(r.top, c.air); } } g.auto = null; eq(r.fly > 8 && r.top > 0.4, 'Сансет-Хайтс: на гребнях машина отрывается от земли — ' + (r.fly / 30).toFixed(1) + ' с, до ' + r.top.toFixed(1) + ' м'); }
  { const run1 = (a) => { const c = start('sedan', 126.6, -640, a); d.sim(0.3); g.auto = () => { const Z = I0(); Z.thr = 1; return Z; }; let t = 0; while (t < 2.2) { d.sim(1 / 30); t += 1 / 30; } g.auto = null; return c.speed; }, up = run1(Math.PI), dn = run1(0);
    eq(dn > up * 1.12, 'в гору машина разгоняется хуже, чем с горы: ' + (up * 3.6).toFixed(0) + ' и ' + (dn * 3.6).toFixed(0) + ' км/ч за 2 с'); }
  // ---------- люди и поток ----------
  g.leaveCar(true); tp(170, -430); d.sim(6);
  { const W = g.peds.walkers.filter(w => w.path.north), T = g.traffic.cars.filter(c => c.z < M.NZ); let my = 0, wt = 0, cy = 0; for (const w of W) { if (w.st === 'walk') my = Math.max(my, Math.abs(w.p.y - M.groundY(w.p.x, w.p.z))); if (M.surface(w.p.x, w.p.z) === 'water') wt++; } for (const c of T) cy = Math.max(cy, Math.abs((c.y || 0) - M.levelY(c.x, c.z, (c.y || 0) + 0.4)));
    eq(W.length > 150 && my < 0.3 && wt === 0, 'прохожих на берегу ' + W.length + ', все на земле (мимо до ' + my.toFixed(2) + ' м)'); eq(T.length >= 8 && cy < 0.5, 'поток приехал следом: ' + T.length + ' машин, на дороге (мимо до ' + cy.toFixed(2) + ' м)'); }
  // ---------- туннель и укрытия ----------
  // земля не торчит в туннеле, а над проезжей частью есть холм
  { const T = M.NORTH.tun; let inn = 0, top = 0; d.engine.scene.traverse(o => { if (!o.geometry || !/^(grass|grain|tile|pave|road):/.test(o.name || '')) return; const p = o.geometry.attributes.position; if (!p) return; if (!o.geometry.boundingBox) o.geometry.computeBoundingBox(); const b = o.geometry.boundingBox; if (b.max.z < -590 || b.min.z > -530 || b.max.x < -110 || b.min.x > 30) return;
      for (let i = 0; i < p.count; i += 3) { const P = [0, 1, 2].map(k => [p.getX(i + k), p.getY(i + k), p.getZ(i + k)]); for (const [a, q, c] of [[1, 0, 0], [0, 1, 0], [0, 0, 1], [0.34, 0.33, 0.33], [0.5, 0.5, 0], [0, 0.5, 0.5], [0.5, 0, 0.5]]) { const x = P[0][0] * a + P[1][0] * q + P[2][0] * c, y = P[0][1] * a + P[1][1] * q + P[2][1] * c, z = P[0][2] * a + P[1][2] * q + P[2][2] * c, t = M.tunnelAt(x, z); if (!t) continue; if (t.v < 9.2 && y > t.y + 0.3 && y < t.y + 5.5) { inn++; break; } if (a === 0.34 && t.v < 7 && y > t.y + 6) top++; } } });
    eq(!!T && inn === 0 && top > 60, 'в туннеле земля не торчит из стен (' + inn + '), над проездом — склон (' + top + ' треугольников)'); }
  { tp(-50, -556); d.sim(0.2); const T = N.TUN.cut, v0 = S.set.view, U2 = d.U.uCutB.value; S.set.view = 'iso'; g.camv.aim && d.sim(0.1); g.hud(0.1); const on = g.tunCut && U2.z > U2.x && d.U.uCutY.value === T.y, nm = g.coverAt(h) && g.coverAt(h).name, ech = g.underBridge(); tp(170, -430); d.sim(0.1); g.hud(0.1); const off = !g.tunCut && U2.z <= U2.x; S.set.view = v0;
    eq(on && off, 'в классике холм над туннелем не рисуется, пока герой внутри'); eq(nm === 'в туннеле' && ech === true, 'туннель — укрытие от вертолёта, звук гулкий'); }
  { h.place(206, -540, 0, 0.6); d.sim(0.1); const a = g.coverAt(h), ya = h.p.y; h.place(206, -540, 0, 7.4); d.sim(0.1); const b = g.coverAt(h), yb = h.p.y; eq(a && a.name === 'под путепроводом' && !b && ya < 1.5 && yb > 7, 'под путепроводом — укрытие, наверху — нет'); }
  { const b = g.fleet.list[0], p = [b.x, b.z]; b.x = -150; b.z = -290; b.sync(); const u = b.under, n = b.clip[1].normal.x; b.x = p[0]; b.z = p[1]; b.sync(); eq(u && n === -1 && !b.under, 'катер проходит под мостом Кондора: корпус под настилом срезан'); }
  { const F = M.NORTH.foot, Q = F[40], c = Q.reduce((a, p) => [a[0] + p[0] / 4, a[1] + p[1] / 4], [0, 0]), p = { x: c[0], z: c[1], lvl: M.groundY(c[0], c[1]) }; M.pushOut(p, 0.34); eq(!!M.boxAt(c[0], c[1]) && !M.boxAt(p.x, p.z) && Math.hypot(p.x - c[0], p.z - c[1]) < 12, 'дома под углом сплошные: изнутри выталкивает к стене на ' + Math.hypot(p.x - c[0], p.z - c[1]).toFixed(1) + ' м'); }
  { const v0 = S.set.view; S.set.view = 'iso'; g.camv.basis(0.576, 0.87); const f = d.CAMVIEW.VIEW.f; let n = 0, k = 0; for (const Q of M.NORTH.foot) { const c = Q.reduce((a, p) => [a[0] + p[0] / 4, a[1] + p[1] / 4], [0, 0]); for (let s = 1; s < 14; s += 0.5) { const x = c[0] + f.x * s, z = c[1] + f.z * s; if (M.boxAt(x, z)) continue; const q = [x + f.x * 0.8, z + f.z * 0.8]; if (M.boxAt(q[0], q[1])) break; n++; if (g.occluded(q[0], q[1])) k++; break; } } S.set.view = v0; eq(n > 150 && k > n * 0.9, 'в классике дом под углом открывает «окно» к герою за ним: ' + k + ' из ' + n); }
  // ---------- места ----------
  { const L = d.PLACES.filter(p => p.north); eq(L.length === 7 && L.every(p => p.kind === 'spot' || (p.ring && M.surface(p.x, p.z) === (p.kind === 'spray' ? 'road' : 'walk'))), 'заведения на берегу: ' + L.map(p => p.name).join(', '));
    const near = (id) => { const p = place(id); tp(p.x, p.z); d.sim(0.2); g.hud(0.1); return d.ui.el('hint').textContent; }; const a = near('cloth'), b = near('cloth2'); eq(a.includes('бутик') && b.includes('бутик'), 'к бутикам можно подойти: ' + a + ' (в 0.30.0 подсказки не было)'); d.G.state = 'play';
    const p = place('luna'); tp(p.x, p.z); S.guns.pistol = 1; S.ammo.pistol = 30; h.cycle(S, 1, 'pistol'); d.sim(0.2); g.hud(0.1); const m0 = S.money; g.use(); for (let i = 0; i < 40 && g.places.rob; i++) d.sim(0.5); d.sim(0.5); eq(S.robOk && S.robOk.luna, 'налёт на кафе «Луна»: +$' + (S.money - m0)); g.police.stars = 0; }
  // ---------- гонка ----------
  { const p = g.missions.races.find(r => r.race.id === 'serp'), e = M.nearestEdge(p.x, p.z), c = start('sport', p.x, p.z, Math.atan2(e.tx, e.tz)); d.sim(0.3); g.missions.raceUse(p); d.sim(0.2); const R = g.missions.cur && g.missions.cur.race; let t = 0; if (R) { const u = { car: c, pathT: 0, path: null }; let last = -1; g.auto = (dt) => { const Z = I0(); if (R.st !== 'go') { Z.hand = true; return Z; } const P = R.pts[R.my]; if (!P) return Z; U.dt = dt; if (R.my !== last) { last = R.my; u.path = null; u.pathT = 0; } const q = U.route.call(U, u, P); if (!q) return Z; const da = Math.atan2(Math.sin(Math.atan2(q.x - c.x, q.z - c.z) - c.a), Math.cos(Math.atan2(q.x - c.x, q.z - c.z) - c.a)); Z.thr = Math.max(-1, Math.min(1, (Math.max(6, 26 - q.turn * 19) - c.vf) * 0.5)); Z.steer = Math.max(-1, Math.min(1, -da * 2.3)); return Z; }; for (; t < 120 && g.missions.cur; t += 1 / 30) d.sim(1 / 30); g.auto = null; }
    eq(R && R.my >= 3 && R.rivals.every(r => r.cp >= 1) && R.rivals.some(r => r.cp >= 2), 'гонка «Серпантин Кондора»: ' + (R ? 'я прошёл ' + R.my + ' точек, соперники ' + R.rivals.map(r => r.cp).join(' и ') + ', ' + R.T.toFixed(0) + ' с' : 'не началась')); if (g.missions.cur) g.missions.fail('стоп'); d.sim(3); }
  // ---------- погоня ----------
  { g.police.off = false; const c = start('sport', -160, -410, Math.PI); let near = 0, n = 0, yy = 0; const G = [[-244, -612], [-296, -665], [-108, -664], [-240, -694]]; for (const q of G) { const u0 = performance.now(); void u0; const r0 = { t: 0 }; const u = { car: c, pathT: 0, path: null }; g.auto = (dt) => { const Z = I0(); U.dt = dt; const k = U.route.call(U, u, { x: q[0], z: q[1] }); if (!k) return Z; const da = Math.atan2(Math.sin(Math.atan2(k.x - c.x, k.z - c.z) - c.a), Math.cos(Math.atan2(k.x - c.x, k.z - c.z) - c.a)); Z.thr = Math.max(-1, Math.min(1, (Math.max(5, 15 - k.turn * 14) - c.vf) * 0.5)); Z.steer = Math.max(-1, Math.min(1, -da * 2.3)); return Z; };
      for (; r0.t < 22 && Math.hypot(c.x - q[0], c.z - q[1]) > 18; r0.t += 1 / 30) { g.police.stars = Math.max(g.police.stars, 3); d.sim(1 / 30); n++; const K = g.traffic.cars.filter(o => o.cop); if (K.some(o => Math.hypot(o.x - c.x, o.z - c.z) < 50)) near++; for (const o of K) if (o.z < M.NZ) yy = Math.max(yy, Math.abs((o.y || 0) - M.levelY(o.x, o.z, (o.y || 0) + 0.5))); } } g.auto = null; g.police.stars = 0; g.police.off = true; g.leaveCar(true); V.remove(c);
    eq(near / n > 0.12 && yy < 1, 'погоня на серпантине: полиция ближе 50 м ' + (near / n * 100).toFixed(0) + ' % времени, машины на земле (мимо до ' + yy.toFixed(2) + ' м)'); }
  { const H = g.heli, vx = H.x; H.x = -60; H.z = -590; H.vx = H.vz = 0; const y = H.ground({ x: -50, z: -556 }); H.x = vx; eq(y > 18, 'вертолёт держит высоту над хребтом: земля под ним ' + y.toFixed(0) + ' м'); }
  // ---------- деревья, карта ----------
  { const G = d.world.grove, cone = { x: -300, z: -640, fx: 0.9, fz: 0.44, cos2: 0.5 }; G.last = null; G.update(0, 0, 60, cone, 300); const [a, b] = G.drawn; G.last = null; G.update(370, 0, 50, null, 300); const c = G.drawn[0] + G.drawn[1]; eq(G.n > 6000 && a > 10 && b > 60 && a + b < G.n * 0.4 && c > 10 && c < G.n * 0.1, 'деревья и зелень копиями: всего ' + G.n + ', у серпантина подробных ' + a + ', простых ' + b + ', у отеля сверху — ' + c + ' (с этапа 28 — весь город)'); }
  { d.G.state = 'play'; d.H.pause(); const m = d.mini || g.mini; const cv = d.ui.el('bigmap'); eq(d.G.state === 'pause' && cv.width > 100, 'карта на паузе открыта: ' + d.G.state + ', ' + cv.width); d.H.resume(); void m; }
  eq(M.districtAt(170, -430) === 'Гитарный квартал' && M.districtAt(-222, -700) === 'Холмы Кондора' && M.districtAt(128, -700) === 'Сансет-Хайтс' && M.districtAt(-150, -290) === 'Мост Кондора', 'районы: ' + [[170, -430], [-222, -700], [128, -700], [-150, -290]].map(p => M.districtAt(...p)).join(', '));
`);

// этап 26: шины и вес, удары, поток рядом с героем, погоня на колёсах
await run('машины и погони', `
  fresh(); g.police.off = true; g.god = true; g.flowOff = false; const T = g.traffic, V = g.vehicles, U = g.pursuit, sim = (s) => { for (let i = 0; i < Math.round(s * 30); i++) d.sim(1 / 30); };
  const Y = { x: -92, z: 253 }, drive0 = (c, inp, t, f) => { for (let i = 0; i < Math.round(t * 60); i++) { c.update(1 / 60, typeof inp === 'function' ? inp(i / 60) : inp, []); if (f) f(i / 60); } }, I = (thr, steer = 0, hand = false) => ({ thr, steer, hand, abs: null });
  const col = M.queryColliders, mk = (k) => { const c = V.spawn(k, null, 0, 0, 0, {}); c.collide = () => {}; c.surfAt = () => 'road'; c.onWater = () => {}; return c; }, kill = (c) => V.remove(c); void col;
  // повадки: радиус поворота, занос, тормоза — у каждой свои
  { const R = {}; for (const k of ['rush', 'hatch', 'bus', 'suv', 'sedan']) { const c = mk(k); c.vz = 12; drive0(c, () => I(Math.max(0, Math.min(1, (12 - c.speed) * 0.8 + 0.25)), -1), 3); const r = c.speed / Math.abs(c.yr); c.place(0, 0, 0); c.vz = 15; let b = 0; drive0(c, (t) => I(1, t < 0.45 ? -1 : 0, t < 0.45), 2.6, () => { b = Math.max(b, Math.abs(Math.atan2(c.vl, Math.abs(c.vf)))); }); const end = Math.abs(Math.atan2(c.vl, Math.abs(c.vf))); c.place(0, 0, 0); c.vz = 15; let s = 0; drive0(c, I(-1), 3, () => { if (c.vf > 0.6) s = c.z; }); R[k] = { r, b: b * 57.3, end: end * 57.3, s, m: c.P.mass }; kill(c); }
    eq(R.rush.r < R.hatch.r && R.hatch.r < R.bus.r + 6 && R.rush.r > 5, 'радиус поворота на 12 м/с: ' + Object.entries(R).map(([k, q]) => k + ' ' + q.r.toFixed(1)).join(', ')); eq(R.rush.b > 22 && R.rush.b > R.bus.b + 12 && R.rush.end < 12, 'ручник: купе ставит боком на ' + R.rush.b.toFixed(0) + '°, автобус — на ' + R.bus.b.toFixed(0) + '°; купе выровнялось (' + R.rush.end.toFixed(0) + '°)'); eq(R.bus.s > R.rush.s + 1.5, 'тормозной путь с 54 км/ч: купе ' + R.rush.s.toFixed(1) + ' м, автобус ' + R.bus.s.toFixed(1) + ' м'); eq(R.bus.m > 6 * R.rush.m, 'автобус тяжелее купе в ' + (R.bus.m / R.rush.m).toFixed(1) + ' раза'); }
  // удар: лёгкую отбрасывает, тяжёлую — нет; удар в угол разворачивает
  { const hitOne = (k, off) => { const a = V.spawn('sedan', null, Y.x + off, Y.z - 6, 0, {}), b = V.spawn(k, null, Y.x, Y.z, 0, {}); a.vz = 12; a.awake = 3; const dyn = []; for (let i = 0; i < 40; i++) { dyn.length = 0; V.dynFor(a, dyn); a.update(1 / 60, I(0), dyn); if (b.bash > 0) break; } const r = { v: Math.hypot(b.vx, b.vz), yr: Math.abs(b.yr || 0), left: a.vz }; V.remove(a); V.remove(b); return r; };
    const h1 = hitOne('hatch', 0), b1 = hitOne('bus', 0), c1 = hitOne('hatch', 1.1); eq(h1.v > 4 && b1.v < 2.6 && h1.v > b1.v * 2.5, 'седан врезался сзади: хэтчбек улетел на ' + h1.v.toFixed(1) + ' м/с, автобус — на ' + b1.v.toFixed(1)); eq(c1.yr > 0.8 && c1.yr > h1.yr * 2, 'удар в угол закрутил: ' + c1.yr.toFixed(1) + ' рад/с (в середину — ' + h1.yr.toFixed(1) + ')'); }
  // поток рядом с героем
  { const w = M.nearestEdge(40, 40); tp(w.px + w.tz * 7, w.pz - w.tx * 7); sim(8); let n = 0, k = 0; for (let i = 0; i < 20; i++) { sim(1); n += T.cars.filter(c => Math.hypot(c.x - h.x, c.z - h.z) < 80).length; k++; } eq(n / k >= 6 && n / k <= 17, 'в 80 м от героя машин в среднем ' + (n / k).toFixed(1) + ' (было 1,3)'); }
  // тяжёлая авария: машина потока сходит с пути, крутится, водитель вылезает
  { const c = T.cars.find(q => T.plain(q) && !q.cop && q.st === 'edge' && !q.e.bridge); tp(c.x + 6, c.z + 6); const n0 = V.list.length; let ej = 0; const ej0 = g.eject; g.eject = function (...a) { ej++; return ej0.apply(this, a); }; c.hitFrom = { x: c.x - c.fx * 2 + c.fz, z: c.z - c.fz * 2 - c.fx }; const car = g.crashOff(c, 9, { x: 5, z: 2, r: 2 }); eq(!!car && V.list.length === n0 + 1 && !T.cars.includes(c) && Math.abs(car.yr) > 0.5 && car.haz, 'удар 9 м/с: машина потока стала настоящей и закрутилась'); sim(4); delete g.eject; eq(ej > 0, 'водитель вылез'); if (V.list.includes(car)) V.remove(car); }
  // погоня: число машин, рядом, приём в крыло; машины съезжают с рельсов и возвращаются
  { const e0 = M.nearestEdge(20, 0), c = V.spawn('sport', null, e0.px, e0.pz, Math.atan2(e0.tx, e0.tz), {}); tp(e0.px + 1.5, e0.pz); h.mode = 'car'; h.car = c; c.maxHp = c.hp = 1e6; g.police.off = false; const goals = [[-140, -120], [150, 90], [-130, 140], [160, -130], [0, 0]]; let gi = 0; const u = { car: c, pathT: 0, path: null, stuck: 0, rev: 0, revS: 1 };
    g.auto = (dt) => { const G = goals[gi % 5], z = I(0); Object.assign(z, { mx: 0, mz: 0, mag: 0, fire: false, run: false }); if (Math.hypot(c.x - G[0], c.z - G[1]) < 26) { gi++; u.path = null; } U.dt = dt; if (u.rev > 0) { u.rev -= dt; z.thr = -1; z.steer = u.revS; return z; } const q = U.route(u, { x: G[0], z: G[1] }); if (!q) { gi++; return z; } const a = Math.atan2(q.x - c.x, q.z - c.z) - c.a, da = Math.atan2(Math.sin(a), Math.cos(a)); if (c.speed < 0.8) { u.stuck += dt; if (u.stuck > 1.2) { u.stuck = 0; u.rev = 1.1; u.revS = da > 0 ? 1 : -1; } } else u.stuck = 0; z.thr = Math.max(-1, Math.min(1, (Math.max(6, 18 - q.turn * 16) - c.vf) * 0.5)); z.steer = Math.max(-1, Math.min(1, -da * 2.3)); return z; };
    let n = 0, all = 0, near = 0, un = 0; for (let i = 0; i < 70 * 30 && h.mode === 'car'; i++) { g.police.heat = Math.max(g.police.heat, 16); g.police.sync(); g.police.unseen = 0; c.hp = 1e6; c.flat = 0; d.sim(1 / 30); if (i > 20 * 30) { const L = [...T.cars.filter(q => q.cop && q.hot), ...U.units.map(q => q.car)]; n++; all += L.length; near += L.filter(q => Math.hypot(q.x - h.x, q.z - h.z) < 30).length; un += U.units.length; } }
    eq(n > 0 && all / n >= 5 && all / n <= 9, 'на четырёх звёздах гонятся машин: ' + (all / n).toFixed(1) + ' (было 4)'); eq(near / n >= 1.5, 'из них ближе 30 м: ' + (near / n).toFixed(1) + ' (было 0,65)'); eq(un / n >= 1.2 && U.stats.taken > 0, 'съехали с рельсов и едут по физике: ' + (un / n).toFixed(1) + '; ударов в героя ' + (U.stats.hits || 0) + ', в заднее крыло ' + U.stats.pits + ', коробок ' + U.stats.boxes + ', наперерез ' + U.stats.heads);
    // герой встал — выходят
    g.auto = () => ({ thr: 0, steer: 0, hand: true, abs: null, mx: 0, mz: 0, mag: 0, fire: false, run: false }); let out = 0; for (let i = 0; i < 20 * 30 && !out; i++) { g.police.heat = Math.max(g.police.heat, 16); g.police.unseen = 0; c.hp = 1e6; d.sim(1 / 30); out = g.police.cops.length; } eq(out > 0, 'герой встал — полицейские вышли: ' + out); g.police.clear(true); sim(0.5); eq(!U.units.length, 'розыск снят — погоня распущена'); g.auto = null; if (h.car) g.leaveCar(true); }
  // дым тает у земли: у облачка записана высота земли под ним
  { const sm = g.dfx.smoke, a = sm.geo.attributes.aG, i = sm.i; sm.add(1, Y.x, 0.2, Y.z, 0, 0, 0, 1, 1, 1, 1, 1, 1, 1); eq(sm.soft && Math.abs(a.getX(i) - M.groundY(Y.x, Y.z)) < 1e-6 && !g.dfx.spark.soft && sm.mat.uniforms.uSoft.value === 1, 'дым тает у земли (искры — нет)'); }
  // звуки этапов 25–26 идут записями
  { const snd = d.sound, L = ['sniper', 'reload_pistol', 'reload_rifle', 'reload_shotgun', 'pin', 'bounce', 'molotov', 'whizz', 'bodyfall', 'takedown', 'passby', 'crash_big', 'scrape', 'g1_flank', 'cop_box']; for (let i = 0; i < 200 && !(snd.bank && snd.L.wind); i++) await new Promise(r => setTimeout(r, 100)); const bad = []; if (snd.bank) { for (const n of L) { const a = snd.recs[n] || 0; snd.vNext = 0; snd.play(n, 0.5); await new Promise(r => setTimeout(r, 30)); if (!((snd.recs[n] || 0) > a)) bad.push(n); } eq(!bad.length, 'новые звуки играют записями: ' + (L.length - bad.length) + ' из ' + L.length + (bad.length ? ' — молчат ' + bad.join(', ') : '')); eq(!!snd.L.wind, 'ветер — петля на месте'); } }
  g.god = false; fresh();
`);

await run('брызги на воде', `
  // 0.27.1: брызги гидроцикла висели серыми шарами на высоте тротуара — пол у облачков был один на всех
  fresh(); g.police.off = true; const F = g.fleet, b = F.list.find(q => q.kind === 'jetski'), X = g.dfx, D = X.drops; b.x = 168; b.z = 34; b.a = Math.PI; b.vx = 0; b.vz = -16; b.w = 0;
  const run1 = (dt) => { D.i = 0; F.acc = {}; const i0 = g.fx.smoke.i; for (let i = 0; i < Math.round(1 / dt); i++) { b.vz = -16; b.speed = 16; F.spray(b, dt); } return [D.i, g.fx.smoke.i - i0]; };
  const [n60, s60] = run1(1 / 60), [n20, s20] = run1(1 / 20), Y = Array.from({ length: Math.min(D.i, 300) }, (_, i) => D.p.getY(i));
  eq(n60 > 300 && Math.abs(n60 - n20) < n60 * 0.05, 'капель за секунду хода поровну при 60 и 20 кадрах: ' + n60 + ' и ' + n20);
  eq(s60 === 0 && s20 === 0 && Y.every(y => y > M.WATER_Y && y < M.WATER_Y + 0.3), 'дымных облачков из-под носа нет, капли рождаются у самой воды');
  eq(D.mat.vertexShader.includes('position.y < -1.0 ? ' + (M.WATER_Y + 0.04).toFixed(2)) && g.fx.smoke.mat.vertexShader.includes('position.y < -1.0'), 'пол у облачков над водой — её гладь, а не тротуар');
  { const t = b.nav.children[2]; eq(t.position.y < 0.5 && t.position.z < -b.len * 0.45, 'кормовой огонь гидроцикла — на корме, а не на спине у Рико'); }
  F.respawn(b);
`);

// Этап 28: весь город вблизи — фасады с проёмами, детали и зелень копиями, предметы районов, мощение, люки и решётки
await run('районы вблизи', `
  fresh(); const F = d.FACADE, B = F.FACE, U = F.UNIT_STAT, T = F.CITY_SPOTS, W = d.world.units, L = ['town', 'havana', 'dock', 'deco', 'mission', 'victor', 'boutique']; await d.PACK.cityLoad; g.police.off = true;
  eq(B.n > 300 && L.every(k => B.by[k] >= 10), 'домов из кода с новыми фасадами ' + B.n + ', у каждого района свой облик: ' + L.map(k => k + ' ' + B.by[k]).join(', '));
  eq(B.list.filter(q => !q.north).every(q => { const x = (q.rect[0] + q.rect[2]) / 2, z = (q.rect[1] + q.rect[3]) / 2, D = M.districtAt(x, z), K = { 'Даунтаун': 'town', 'Старый рынок': 'havana', 'Доки': 'dock' }[D] || 'deco'; return q.id === K; }), 'облик дома — по району, где он стоит');
  eq(B.holes > 6500 && W.n > 20000 && ['cas', 'sash', 'steel', 'arch', 'fr', 'tri', 'bar3', 'door1', 'door2', 'shop', 'awA', 'canopy', 'sill', 'gate', 'pedi', 'shut'].every(k => U.by[k] >= 20), 'проёмов ' + B.holes + ', деталей фасадов копиями ' + W.n + ' (окон с подъёмными рамами ' + U.by.sash + ', дверей ' + (U.by.door1 + U.by.door2) + ', ворот ' + U.by.gate + ')');
  { const cone = { x: -255, z: -152, fx: 0, fz: -1, cos2: 0.4 }; W.last = null; W.update(-255, -152, 60, cone, 300); const [a, b] = W.drawn; const back = W.sets.every(s => { for (let i = 0; i < s.hi.count; i++) if (s.hi.instanceMatrix.array[i * 16 + 14] > -152 + 60) return false; return true; }); W.last = null; W.update(-255, -152, 40, null, 300); const c = W.drawn[0], c2 = W.drawn[1]; W.last = null;
    eq(a > 200 && b > 200 && a + b < W.n * 0.25 && back && c > 100 && c2 === 0, 'рисуются только ближние и те, что перед камерой: подробных ' + a + ', простых ' + b + ' из ' + W.n + '; сверху — ' + c); }
  { const bad = B.doors.filter(q => { const p = { x: q[0] + q[2] * 0.3, z: q[1] + q[3] * 0.3 }, o = { ...p }; M.pushOut(p, 0.3); return Math.hypot(p.x - o.x, p.z - o.z) > 0.25; }); eq(B.doors.length > 250 && bad.length < B.doors.length * 0.06, 'дверей на улицу ' + B.doors.length + ', перед ними свободно (заставлено ' + bad.length + ')'); }
  const all = Object.entries(T).flatMap(([k, l]) => l.map(q => ({ k, ...q }))), where = all.map(q => M.surface(q.x, q.z));
  eq(Object.values(T).every(l => l.length >= 3) && all.length > 200 && F.cityProps.length === 6 && F.cityProps.every(p => p.on), 'предметов районов ' + all.length + ' (видов ' + Object.keys(T).length + '), все шесть наборов на улицах');
  eq(where.every(s => s === 'walk' || s === 'block' || s === 'yard' || s === 'grass'), 'на проезжей части и в воде ни одного (' + [...new Set(where)].join(', ') + ')');
  eq(all.every(q => !d.PLACES.some(p => Math.hypot(p.x - q.x, p.z - q.z) < 4)), 'места дел, лавок и гаражей свободны'); { const D = (k) => new Set(T[k].map(q => M.districtAt(q.x, q.z))); eq([...D('mk-domino')].join() === 'Старый рынок' && [...D('dk-forklift')].every(x => x === 'Доки' || x === 'Порт') && [...D('nb-ropes')].join() === 'Норт-Бич' && [...D('nc-amps')].join() === 'Гитарный квартал', 'предметы — каждый в своём районе'); }
  { g.knock.link(); const C = M.colliders.circles.filter(o => o.kn && /^(dt|mk|dk|vl|nb|sp|nc)-/.test(o.tag)), o = C.find(o => o.tag === 'dt-hotdog'), n0 = g.knock.count, r = o && g.knock.hit(o, 9, 0); d.sim(0.6); const f = g.knock.fly.find(f => f.o === o); eq(C.length > 170 && r === 'dt-hotdog' && g.knock.count === n0 + 1 && f && Math.hypot(f.x - o.x, f.z - o.z) > 0.4, 'предметы сбиваются машиной: тележка хот-догов отлетела на ' + (f ? Math.hypot(f.x - o.x, f.z - o.z).toFixed(1) : 0) + ' м (сбиваемых ' + C.length + ')'); }
  { const S = F.CITY_STAT; eq(S.hatches > 100 && S.grates > 300 && S.meters > 100, 'люков ' + S.hatches + ', ливневых решёток ' + S.grates + ', счётчиков парковки ' + S.meters); }
`);

await run('Оушен-драйв вблизи', `
  // этап 23: показательная улица — дома из деталей, комнаты за стеклом, террасы, пальмы с настоящими листьями, предметы Tripo
  fresh(); const O = d.OCEAN, R = O.OCEAN, C = O.OCEAN_STAT, L = O.ch, inR = (x, z) => x > R.x0 && x < R.x1 && z > R.z0 && z < R.z1; for (let i = 0; i < 600 && !O.ocean.on; i++) await new Promise(r => setTimeout(r, 100));
  const lay = (k) => L.filter(q => q.k === k), tri = (k) => lay(k).reduce((a, q) => a + q.m.geometry.attributes.position.count / 3, 0);
  eq(C.houses === 6 && C.rooms > 200 && C.palms >= 14 && tri('room') > 400, 'домов ' + C.houses + ', окон с комнатами ' + C.rooms + ', пальм с листочками ' + C.palms);
  eq(tri('fine') < 420000, 'мелких деталей ' + Math.round(tri('fine') / 1000) + ' тыс. треугольников — в пределах');
  eq(O.ocean.on && Object.values(O.OCEAN_SPOTS).every(l => l.length > 0) && Object.entries(O.OCEAN_SPOTS).flatMap(([k, l]) => k === 'meter' ? [] : l).every(q => q.x > R.x0 - 8 && q.x < R.x1 && q.z > R.z0 - 3 && q.z < R.z1 + 3), 'девять видов предметов пришли моделями: ' + Object.values(O.OCEAN_SPOTS).flat().length + ' мест');
  // вдали мелочь прячется, вместо подробных пальм — прежние; в классике видно подробные
  { const G = d.world.grove, X = 368, cone = { x: X, z: -8, fx: 0, fz: -1, cos2: 0.5 }; G.last = null; G.update(X, -8, 60, cone, 300); const P = G.sets.filter(q => q.key.startsWith('palm') && !q.key.startsWith('palmS')), H = P.reduce((s, q) => s + q.hi.count, 0), F = P.reduce((s, q) => s + q.lo.count, 0), at = (m, i) => Math.hypot(m.instanceMatrix.array[i * 16 + 12] - X, m.instanceMatrix.array[i * 16 + 14] + 8), hiFar = Math.max(...P.flatMap(q => Array.from({ length: q.hi.count }, (_, i) => at(q.hi, i)))), loNear = Math.min(...P.flatMap(q => Array.from({ length: q.lo.count }, (_, i) => at(q.lo, i)))); G.last = null;
    eq(H >= 6 && F >= 6 && hiFar <= loNear + 0.01 && lay('fine').length > 4, 'рядом — пальмы с листочками (' + H + ', до ' + hiFar.toFixed(0) + ' м), дальше — простые (' + F + ', от ' + loNear.toFixed(0) + ' м)'); }
  // к двери «Соланы» можно подойти, место отдыха — на тротуаре
  { const p = d.PLACES.find(q => q.id === 'home'); tp(p.x, p.z); d.sim(0.1); h.a = -Math.PI / 2; g.auto = () => ({ thr: 0, steer: 0, hand: false, abs: null, mx: -1, mz: 0, mag: 1, fire: false, run: false }); d.sim(2.2); g.auto = null; const reach = p.x - h.x;
    eq(M.surface(p.x, p.z) === 'walk' && reach > 3.6 && reach < 6.5 && Math.abs(h.z - p.z) < 0.6, 'от тротуара до двери «Соланы» проход свободен: ' + reach.toFixed(1) + ' м'); }
  { const W = d.SHOP.SHOP_WINS.filter(w => inR(w.x + 3, w.z)); const w = W[0]; eq(W.length >= 10 && w && g.shopGlass.find(w.x, w.y, w.z) === w && g.shopGlass.smash(w) === true && w.broken, 'витрин на улице ' + W.length + ', они бьются'); if (w && g.shopGlass.fix) g.shopGlass.fix(w); }
  eq(d.U.uOc.value.x === R.x0 && d.U.uOcK.value.x < d.U.uOcK.value.y, 'узор тротуара — только на показательной улице');
`);

await run('свет, небо, материалы', `
  // этап 22: блеск материалов, облака, мягкие тени, вода, настоящий свет фар, гладкие борта
  fresh(); const E = d.engine, U = d.U, V = g.vehicles, WB = g.wallBeams, q0 = E.quality, cam0 = S.set.cam;
  E.setQuality('min'); const k0 = U.uLitK.value.x; E.setQuality('low'); const kl = U.uLitK.value.toArray(); E.setQuality('high'); const kh = U.uLitK.value.toArray(), r0 = E.sun.shadow.radius;
  eq(k0 === 0 && kl[0] === 1 && kl[1] === 0 && kh[1] === 1 && kh[2] === 46, 'блеск есть везде, кроме самой простой графики; мелкий рельеф — только на средней и высокой, до ' + kh[2] + ' м');
  eq(r0 === 3 && E.sky.uni.uMid.value.r > 0 && E.sky.uni.uCover.value >= 0.35, 'на высокой графике край тени мягче вдали от предмета (радиус ' + r0 + '), у неба три цвета и облака');
  { E.setNight(0); const day = U.uBnc.value.clone(), sun = U.uSunC.value.clone(), z = U.uSkyZ.value.clone(); E.setNight(1); const n = U.uBnc.value; eq(day.r > 0.02 && n.r < day.r * 0.5 && sun.r > U.uSunC.value.r && z.b > U.uSkyZ.value.b, 'отсвет от земли, блик солнца на воде и цвет неба в отражениях идут за временем суток'); E.setNight(E.night); }
  // фары: у ближних машин в видах с перспективой светят по-настоящему, пятно на дороге у них не рисуется; сверху — пятно
  { g.forceNight = 1; const c = V.spawn('coupe', null, M.VX[2] - 4.8, -90, 0, {}); tp(M.VX[2] - 2, -90); g.enter(); S.set.cam = 'iso'; g.camv.mode = 'iso'; U.uBill.value = 0; d.sim(0.6); const HL = () => U.uHl.value.map(v => v.w), my = () => WB.slots.findIndex(s => s.o === h.car);
    const isoW = Math.max(...HL()), isoM = h.car.beam.layers.mask, isoC = WB.cones.shown; S.set.cam = 'chase'; g.camv.mode = 'chase'; U.uBill.value = 1; for (let i = 0; i < 12; i++) { U.uBill.value = 1; d.sim(0.05); }
    const s = my(), L = s >= 0 ? U.uHl.value[s] : null, D = s >= 0 ? U.uHd.value[s] : null;
    eq(h.car === c && isoW === 0 && isoM === 1 && isoC === 0, 'в виде сверху — пятно на дороге, лучей в воздухе нет');
    eq(s >= 0 && L.w > 5 && h.car.beam.layers.mask === 0 && WB.cones.shown >= 2 && Math.hypot(L.x - h.car.x, L.z - h.car.z) < 3 && Math.abs(D.x - Math.sin(h.car.a)) < 0.01, 'от третьего лица фары своей машины освещают город (сила ' + (L ? L.w.toFixed(1) : '?') + ', до ' + (D ? D.z.toFixed(0) : '?') + ' м), лучей в воздухе ' + WB.cones.shown);
    g.forceNight = 0; for (let i = 0; i < 6; i++) { U.uBill.value = 1; d.sim(0.1); } eq(Math.max(...HL()) === 0 && WB.cones.shown === 0, 'днём фары погашены'); U.uBill.value = 0; S.set.cam = cam0; g.camv.mode = 'iso'; d.sim(0.1); g.leaveCar(true); V.remove(c); g.forceNight = null; d.sim(0.1); }
  E.setQuality(q0); d.G.nightInit = false;
`);

await run('камера и герой вблизи', `
  // этап 21: камера от третьего лица у стен, ладони, ремень, развёртка моделей, драка по очереди
  fresh(); const P = d.people, V = g.vehicles, cv = g.camv, E = d.engine; for (let i = 0; i < 450 && !(P.folk && P.types.length > 20); i++) await new Promise(r => setTimeout(r, 100));
  S.set.cam = 'chase'; let R = 777; const rnd = () => (R = (R * 16807) % 2147483647) / 2147483647, sh = { x: 0, z: 0 }; let n = 0, near = 0, lost = 0, cut = 0, wall = 0; const v3 = E.camera.position.clone();
  for (let i = 0; i < 40000 && n < 3000; i++) { const x = M.VX[0] + rnd() * (M.VX[8] - M.VX[0]), z = M.HZ[0] + rnd() * (M.HZ[6] - M.HZ[0]), sf = M.surface(x, z); if (sf !== 'block' && sf !== 'walk') continue; sh.x = x; sh.z = z; if (M.pushOut(sh, 0.36)) continue; const ne = M.nearestEdge(x, z); if (!ne || Math.hypot(ne.px - x, ne.pz - z) > 12) continue;
    h.x = h.p.x = x; h.z = h.p.z = z; h.p.y = M.groundY(x, z); cv.yaw = rnd() * 6.283; cv.pitch = 0; cv.snap = false; cv.mode = 'chase'; cv.manT = 0; cv.camD = 1; cv.aim('play', g, 0, 9); n++;
    const C = E.camera.position, dh = Math.hypot(C.x - x, C.z - z); if (dh < 1.3) near++; if (cv.free < 1.45) cut++; v3.set(x, h.p.y + 1.5, z).project(E.camera); if (Math.abs(v3.x) > 1 || Math.abs(v3.y) > 1 || v3.z > 1) lost++; if (cv.free < 1.38 && !d.U.uTpN.value.x) wall++; }
  eq(n === 3000 && near === 0 && lost === 0, 'Рико в кадре всегда: положений ' + n + ', камера ближе 1,3 м — ' + near + ', голова за кадром — ' + lost + ', у стены спиной — ' + cut);
  eq(wall === 0 && cut < n * 0.05, 'у стены спиной стена перед ним не рисуется (без среза осталось ' + wall + ')'); S.set.cam = 'iso'; cv.aim('play', g, 0, 0.1); eq(d.U.uTpH.value.w === 0, 'в классике таяния нет');
  { const T = P.byCast.rico, all = P.types.filter(t => t.palmTw); eq(all.length === P.types.length && T.palmTw[0] < -1.2 && T.palmTw[1] > 1.2, 'ладони довёрнуты к бёдрам у всех ' + all.length + ' моделей, у Рико на ' + T.palmTw.map(a => Math.round(a * 57.3)).join('° и ') + '°'); }
  { let bad = []; for (const T of P.types) { const U = T.geo.attributes.uv, I = T.geo.index; for (let t = 0; t < T.geo.drawRange.count && t < I.count; t += 3) for (let a = 0; a < 3; a++) { const i = I.getX(t + a), j = I.getX(t + (a + 1) % 3); if (Math.hypot(U.getX(i) - U.getX(j), U.getY(i) - U.getY(j)) > 0.6) { bad.push(T.id); t = 1e9; break; } } } eq(!bad.length, 'полосатых осколков на людях нет: ' + bad.join(' ')); }
  for (let i = 0; i < 300 && !P.sbag; i++) await new Promise(r => setTimeout(r, 100));
  { tp(370, 0); d.sim(0.2); P.draw(h.x, h.z, 30); const st = P.sbag && P.sbag.strap, S1 = st && st.userData.S; eq(!!S1 && S1.N === 44 && st.visible, 'ремень сумки — лента вокруг тела'); }
  // драка: двое с битами не стоят в одной точке, вплотную — не больше двух
  { g.god = true; g.police.off = true; const res = []; for (const [id, gi] of [['cobra', 0], ['shark', 0], ['shark', 1]]) { const G = g.gangs.of(id), gr = G.groups[gi]; tp(gr.x + 9, gr.z); h.a = -Math.PI / 2; d.sim(1); S.guns.pistol = 1; S.ammo.pistol = 60; g.cycle(1, 'pistol'); h.cool = 0; g.attack({ x: -1, z: 0 }); let ov = 0, m = 0, hit = 0; d.sim(2.5);
      for (let t = 0; t < 32; t++) { d.sim(0.25); const A = gr.members.filter(a => a.st !== 'down'); m++; if (A.some((a, i) => A.some((b, j) => j > i && Math.hypot(a.p.x - b.p.x, a.p.z - b.p.z) < 0.6))) ov++; if (A.some(a => a.tok && Math.hypot(a.p.x - h.x, a.p.z - h.z) < 1.8)) hit++; } res.push([ov / m, hit / m]); g.gangs.calm ? g.gangs.calm() : 0; for (const a of G.members) { a.hostile = false; } G.hostile = false; }
    eq(res.every(q => q[0] < 0.05) && res.some(q => q[1] > 0.4), 'в драке никто не стоит в другом: доля времени ' + res.map(q => q[0].toFixed(2)).join(', ') + '; вплотную бьют ' + res.map(q => q[1].toFixed(2)).join(', ')); g.god = false; }
`);

await run('английский', `
  fresh(); const Lg = d.lang;
  eq(Lg.LANG === 'ru' && Lg.tr('Новая игра') === 'Новая игра', 'проверки идут по-русски: перевод выключен');
  eq(Lg.pickLang(null, 'en') === 'en' && Lg.pickLang('ru', null) === 'ru' && Lg.pickLang(null, null) === (navigator.languages.some(l => /^ru/i.test(l)) ? 'ru' : 'en'), 'язык: ?lang, выбор в настройках, язык браузера');
  { const bad = Object.entries(Lg.dict).filter(([k, v]) => /[А-Яа-яЁё]/.test(v) && !['Язык · Language', 'Русский'].includes(k)); eq(Object.keys(Lg.dict).length > 900 && bad.length === 0, 'словарь: ' + Object.keys(Lg.dict).length + ' строк, кириллица в переводе только у выбора языка' + (bad.length ? ' [' + bad.slice(0, 3).map(x => x[0]).join('; ') + ']' : '')); }
  { const raw = JSON.parse(localStorage.getItem('palmrush.v1')); delete raw.set.lang; localStorage.setItem('palmrush.v1', JSON.stringify(raw)); d.start(false); if (d.G.state === 'help') d.H.helpok(); eq(S.set.lang === 'ru', 'прежнее сохранение (до английского) — остаётся русский'); }
  d.H.pause(); d.H.settings(); { const sel = d.ui.el('set-body').querySelector('select[data-opt=lang]'); eq(sel && sel.options.length === 2 && sel.value === 'ru', 'в настройках — выбор языка (русский, английский)'); } d.H.back(); d.H.resume();
  eq(!!d.ui.root.querySelector('.m-lang') && d.ui.root.querySelector('.m-lang').textContent === 'English', 'в главном меню — кнопка «English»');
  Lg.set('en'); const T = Lg.tr;
  eq(T('Новая игра') === 'New game' && T('Дело сделано') === 'Job done', 'английский: точные строки');
  eq(T('E — купить кафе «Бриз» за $8,000: выручка $400 в сутки') === 'E — buy the Breeze café for $8,000: earns $400 a day', 'шаблон с вложенным названием: ' + T('E — купить кафе «Бриз» за $8,000: выручка $400 в сутки'));
  eq(T('Дядя Мигель: «Руки помнят дело. Держи пушку — в этом городе она нужнее зонта. И ещё: я должен Виктору Солю. Много.»').startsWith('Uncle Miguel: “The hands remember the trade.'), 'реплика в кавычках с именем говорящего');
  eq(T('Такси: смена окончена. 1 пассажир, $133') === 'Taxi: shift over. 1 passenger, $133' && T('Такси: 3 пассажира · $450') === 'Taxi: 3 passengers · $450', 'число и окончание: 1 passenger, 3 passengers');
  eq(T('Скорая: смена окончена — вышли из машины. 2 больных, $300') === 'Ambulance: shift over — you got out of the car. 2 patients, $300', 'обрывок фразы после тире');
  eq(T('0,0 км') === '0.0 km' && T('8 %') === '8%' && T('Гонка: 2-е место · точка 1 из 4 · 0:12') === 'Race: place 2 · checkpoint 1 of 4 · 0:12', 'числа: точка вместо запятой, проценты, место в гонке');
  eq(T('З') === 'B' && T('УЧАСТОК № 1') === 'PRECINCT #1' && T('ФРУКТЫ') === 'FRUIT', 'буквы радара и вывески');
  { const snd = d.sound, M = snd.manifest(), VE = M.voice_en, ids = [...d.STORY.MISSIONS.flatMap(m => ['_in', '_re', '_out'].map(k => m.id + k)), ...Object.values(d.STORY.PHONE).flat().map(l => l.id)]; // с этапа 17 — и звонки в дороге
    const nu = Object.create(Object.getPrototypeOf(snd)); // звук без начатой дорожки: её выбирает язык
    eq(!!VE && VE.file === 'voice-en.mp3' && ids.every(id => VE.lines[id]) && nu.vman() === VE && snd.vman() === M.voice, 'голоса: английская дорожка — ' + (VE ? Object.keys(VE.lines).length : 0) + ' реплик из ' + ids.length + ', по-английски берётся она; уже начатая русская не подменяется');
    if (VE && snd.ctx) { const t = Object.create(Object.getPrototypeOf(snd)); t.ctx = snd.ctx; t.VM = VE; t.vclips = new Map(); t.vbank = await (await fetch('audio/voice-en.mp3')).arrayBuffer();
      const got = []; for (const id of ['m1_in', 'm7_out', 'm20_re']) { const k = await t.clip(id); got.push(id + ' ' + (k.dur || (k.ab.duration - k.off)).toFixed(2) + '/' + VE.lines[id][1].toFixed(2)); }
      eq(!t.vfull && got.every(g => { const [a, b] = g.split(' ')[1].split('/').map(Number); return a >= b - 0.02; }), 'английские реплики раскодируются по одной: ' + got.join(', ')); } }
  { const mo = Lg.watch(d.ui.root); const el = d.ui.el('hint'); el.textContent = 'E — угнать: Корал'; await Promise.resolve(); await new Promise(r => setTimeout(r, 0)); const a = el.textContent;
    d.ui.toast('Вы оторвались от погони', 1); await new Promise(r => setTimeout(r, 0)); const b = d.ui.el('toasts').textContent;
    eq(a === 'E — steal: Coral' && b.includes('You lost the chase'), 'интерфейс переводится на лету: «' + a + '», тост «' + b.slice(-30) + '»'); if (mo) mo.disconnect(); }
  { const left = [...Lg.untr].filter(s => !/Проба|Подпись|проверка/i.test(s)); eq(left.length === 0, 'всё, что попало на экран в этой группе, переведено' + (left.length ? ': ' + left.slice(0, 3).join(' | ') : '')); }
  Lg.set('ru');
`);

// 0.23.0: заставка по ссылке ?intro — своя кинематографичная загрузка поверх обычной; без ?intro её нет. Игра на этой
// странице не грузится (проверяется сама заставка), часы подменены, чтобы не ждать 24 с до приглашения
if (!only.length || only.some(o => 'заставка ?intro'.includes(o))) {
  n++; const name = 'заставка ?intro', ok = [], eq = (c, t) => ok.push([!!c, t]); let ctx2 = null;
  try {
    eq(await page.evaluate(() => !window.PR_INTRO && !document.getElementById('pri') && !document.documentElement.classList.contains('pr-intro')), 'обычный заход: заставки нет, экран загрузки прежний');
    ctx2 = await b.newContext({ viewport: { width: 1280, height: 720 } });
    const p = await ctx2.newPage();
    await p.route('**/app.js*', r => r.abort()); const introReq = []; p.on('request', r => introReq.push(r.url()));
    await p.clock.install();
    await p.goto(URL0 + '?intro&lang=ru');
    await p.waitForFunction(() => window.PR_INTRO && document.getElementById('pri'), null, { timeout: 20000 });
    const st = () => p.evaluate(() => ({ ...window.PR_INTRO.state(), n: document.querySelectorAll('#pri .pi-st > .pi-sh').length, cls: document.documentElement.classList.contains('pr-intro'), pri: !!document.getElementById('pri'), ld: (document.querySelector('#pri .pi-ld') || {}).textContent }));
    let s = await st();
    eq(s.cls && s.pri && s.shot === 1 && s.ld === 'ЗАГРУЗКА', 'по ссылке ?intro — заставка: первый кадр (логотип), «ЗАГРУЗКА»');
    const lay = await p.evaluate(() => { const lg = document.querySelector('#pri .pi-logo .pi-lg').getBoundingClientRect(), t = document.querySelector('#pri .pi-logo s').getBoundingClientRect(); return { b: lg.bottom, t: t.top, d: Math.abs(lg.left + lg.width / 2 - (t.left + t.width / 2)), txt: document.querySelector('#pri .pi-logo').textContent }; });
    eq(lay.t >= lay.b - 2 && lay.d < 12 && lay.txt === 'PalmRUSHНЕОН-БЭЙ · 1986', 'логотип как в меню игры: «НЕОН-БЭЙ · 1986» под надписью, по середине (правила игры для .logo его не задевают)');
    await p.evaluate(() => { window.__keys = 0; addEventListener('keydown', () => window.__keys++); });
    await p.keyboard.press('KeyW'); await p.mouse.click(640, 360);
    s = await st(); eq(!s.closed && (await p.evaluate(() => window.__keys)) === 0, 'нажатия до игры не доходят, заставка не уходит, пока игра не готова');
    const bgs = []; for (let i = 0; i < 13; i++) { await p.clock.runFor(1000); bgs.push(...await p.evaluate(() => [...document.querySelectorAll('#pri .pi-bg')].map(e => getComputedStyle(e).backgroundImage))); } s = await st();
    eq(!introReq.some(u => /blur-/.test(u)) && introReq.some(u => /city-solana/.test(u)) && bgs.length > 0 && bgs.every(u => u.startsWith('url("data:image/webp;base64,')) && await p.evaluate(async (u) => { const im = new Image(); im.src = u.slice(5, -2); await im.decode(); return im.naturalWidth > 100; }, bgs[0]), 'размытые фоны — из самой заставки, отдельно не качаются (на сцене проверено ' + bgs.length + ')');
    eq(s.shot >= 3 && s.n === 1 && !s.prompt, 'кадры сменяются (за 13 с — кадр ' + s.shot + '), старые убираются (на сцене ' + s.n + ')');
    await p.evaluate(() => window.PR_INTRO.ready()); await p.clock.runFor(2000); s = await st();
    eq(s.ready && !s.prompt, 'игра готова, но 24 с ещё не прошло — приглашения нет');
    await p.clock.runFor(10000); s = await st();
    eq(s.prompt && s.ld === 'Нажмите любую клавишу', 'через 24 с — «Нажмите любую клавишу»');
    await p.keyboard.press('Enter'); s = await st();
    eq(s.closed && (await p.evaluate(() => window.__keys)) === 0, 'клавиша закрывает заставку и до игры не доходит');
    await p.clock.runFor(1500); s = await p.evaluate(() => ({ pri: !!document.getElementById('pri'), cls: document.documentElement.classList.contains('pr-intro') }));
    await p.keyboard.press('KeyW');
    eq(!s.pri && !s.cls && (await p.evaluate(() => window.__keys)) === 1, 'заставка ушла: её нет на странице, нажатия снова у игры');
  } catch (e) { ok.push([false, 'ошибка: ' + String(e.message).split('\n')[0]]); }
  if (ctx2) await ctx2.close().catch(() => {});
  for (const [c, t] of ok) { if (!c) bad++; console.log((c ? '  ok  ' : '  НЕТ ') + name + ': ' + t); }
}

// 0.31.1: место на странице игры — файлов меньше 480; предметы приходят наборами; телефон качает только уменьшенные текстуры;
// набор, который не пришёл с первого раза, запрашивается снова. Отдельная страница «телефона»: первый запрос набора обрывается, второй приходит битым
await run('магазины', `
  fresh(); const W = g.shops, MP = d.MAP, U = d.U, key = g.keyName('use'); g.police.off = true; g.god = true; const by = {}; for (const H of W.list) by[H.kind] = (by[H.kind] || 0) + 1;
  eq(W.list.length >= 70 && Object.keys(by).length === 9, 'открытых дверей в городе ' + W.list.length + ', видов лавок ' + Object.keys(by).length + ': ' + Object.entries(by).map(q => q.join(' ')).join(', '));
  // каждая лавка: вход свободен, до всех мест внутри можно дойти, продавец на месте, выход — на улицу
  const bad = []; for (const H of W.list) { h.place(H.x, H.z, 0); W.enter(H, true); d.sim(0.04); if (!W.cur) { bad.push(H.key + ' закрылась'); continue; }
    const free = (s, q) => { const p = H.W(s, q), c = { x: p[0], z: p[1], lvl: h.p.y }; MP.pushOut(c, 0.3); return Math.hypot(c.x - p[0], c.z - p[1]) < 0.04; }, st = 0.2, seen = new Set(['0,9']), Q = [[0, 9]]; if (!free(0, 1.8)) bad.push(H.key + ' вход занят');
    while (Q.length) { const [i, k] = Q.pop(); for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const u = i + a, v = k + b, id = u + ',' + v; if (seen.has(id)) continue; const s = u * st, q = v * st; if (s < H.s0 || s > H.s1 || q < 0 || q > H.D || !free(s, q)) continue; seen.add(id); Q.push([u, v]); } }
    for (const sp of H.spots) { const [s, q] = H.loc(sp.x, sp.z); if (![...seen].some(id => { const [u, v] = id.split(',').map(Number); return Math.hypot(u * st - s, v * st - q) < sp.r * 0.8; })) bad.push(H.key + ' не дойти: ' + sp.id); }
    if (seen.size * st * st < 18) bad.push(H.key + ' тесно'); if (!H.people.some(p => p.role === 'seller')) bad.push(H.key + ' без продавца'); if (Math.abs(h.p.y - H.y - 0.14) > 0.2) bad.push(H.key + ' пол'); W.leave(true); d.sim(0.04); if (W.cur || H.loc(h.x, h.z)[1] > -0.3) bad.push(H.key + ' не вышел'); }
  eq(!bad.length, 'в каждую лавку можно войти, дойти до прилавка и выйти' + (bad.length ? ': ' + bad.slice(0, 6).join('; ') : ''));
  eq(U.uCutB.value.z === 0 && U.uCutR.value.z === 1 && U.uHallL.value.w === 0 && MP.colliders.rects.every(o => !o.dead), 'после выхода дом на месте: срез, свет и преграды как были');
  // дверь: часы работы, розыск
  const cafe = W.list.find(q => q.kind === 'cafe'), at = (H) => { h.place(H.x, H.z, 0); g.cam.x = h.x; g.cam.z = h.z; d.sim(0.05); g.hud(0.1); return d.ui.el('hint').textContent; };
  S.time = 3 * 60; const shut = at(cafe); g.use(); d.sim(0.5); const no = !W.cur; S.time = 10 * 60; const open = at(cafe); eq(shut.includes('закрыто до 06:00') && no && open === key + ' — войти: Кофейня', 'ночью: «' + shut + '», утром: «' + open + '»');
  const pol = g.police.stars; g.police.stars = 2; const want = at(cafe); g.police.stars = pol; eq(want.includes('ищет полиция'), 'в розыске: «' + want + '»');
  at(cafe); g.use(); eq(!!W.go && !W.cur, 'вход — через затемнение'); d.sim(0.6); eq(W.cur === cafe && W.inside(h.x, h.z), 'герой внутри');
  { const n = d.S.stats && 0; void n; S.money = 500; h.health = 40; const c = cafe.spots.find(q => q.id === 'counter'); h.place(c.x, c.z, 0); d.sim(0.05); g.hud(0.1); g.use(); const st = d.G.state, items = document.querySelectorAll('#shop-body .si').length; g.buyGood('croissant'); const hp = h.health; g.buyGood('espresso'); eq(st === 'shop' && items === 3 && hp === 65 && h.perk > 80 && S.money === 485, 'у прилавка: товаров ' + items + ', круассан +25 здоровья, эспрессо — бодрость ' + Math.round(h.perk) + ' с, осталось $' + S.money); d.H.shopclose(); }
  { const e = cafe.spots.find(q => q.id === 'exit'); h.place(e.x, e.z, 0); d.sim(0.05); g.hud(0.1); const t = d.ui.el('hint').textContent; const w = cafe.W(0, -0.2); h.x = w[0]; h.z = w[1]; d.sim(0.5); eq(t.includes('выйти на улицу') && !W.cur, 'шагнул за порог — вышел'); }
  // бодрость: бег быстрее; аптечка: сама
  { h.place(364, -90, 0); const run = (p) => { h.perk = p; h.place(364, -90, 0); const z0 = h.z; walk(0, 1, true); d.sim(1.6); const L = Math.abs(h.z - z0); g.auto = null; d.sim(0.2); return L; }, a = run(0), b = run(60); h.perk = 0; eq(b > a * 1.08, 'после кофе за 1,6 с пробежал ' + b.toFixed(1) + ' м вместо ' + a.toFixed(1)); }
  { S.med = 2; h.health = 12; d.sim(0.1); eq(S.med === 1 && h.health === 67, 'аптечка сработала сама: здоровье 12 → ' + Math.round(h.health) + ', осталась ' + S.med); }
  // налёт: продавец под прицелом отдаёт кассу, приезжает полиция, лавка закрывается
  { g.police.off = false; g.police.clear(true); const k = W.list.find(q => q.kind === 'market'); h.place(k.x, k.z, 0); W.enter(k, true); d.sim(0.1); S.guns.pistol = 1; S.ammo.pistol = 30; h.weapon = 'pistol'; const p = k.people.find(q => q.role === 'seller'), c = k.spots.find(q => q.id === 'counter'); h.place(c.x, c.z, 0); const m0 = S.money; for (let i = 0; i < 80 && !(W.rob && W.rob.done); i++) { h.aimHold = 0.5; h.aimX = p.x - h.x; h.aimZ = p.z - h.z; h.a = Math.atan2(h.aimX, h.aimZ); d.sim(0.05); }
    const stars = g.police.stars, up = p.act === 'hands', got = S.money - m0; W.leave(true); d.sim(0.1); eq(got >= 180 && got <= 380 && stars >= 2 && up && !W.isOpen(k) && at(k).includes('после налёта'), 'налёт: +$' + got + ', звёзд ' + stars + ', лавка закрыта'); g.police.clear(true); g.police.off = true; S.robbed = {}; h.weapon = 'fist'; }
  // автомат
  { const A = g.openArcade(), st = d.G.state; A.tap(); let jumps = 0; for (let i = 0; i < 4000 && A.st === 'play'; i++) { const o = A.obs.find(q => q.x + q.w > A.x + 24), px = A.x + 24, dist = o ? o.x - px - 13 : 99; if (A.y <= 0.5 && o && o.k !== 'gull' && dist < A.sp * 0.1 && dist > -6) { A.tap(); jumps++; } A.step(1 / 60); if (A.score >= 26) break; }
    const sc = A.score; if (A.st === 'play') { A.obs = [{ k: 'boat', x: A.x + 26, w: 20, h: 11, y: 0 }]; A.y = 0; A.step(1 / 60); } eq(st === 'arcade' && jumps >= 3 && sc >= 20 && A.st === 'over' && S.arcade === A.score, 'автомат: прыжков ' + jumps + ', очков ' + A.score + ', рекорд записан'); d.H.arcclose(); eq(d.G.state === 'play', 'из автомата — в игру'); }
  { const n = {}; for (let i = 0; i < 20000; i++) { const w = d.GOODS.lottoRoll(i / 20000); n[w] = (n[w] || 0) + 1; } const mean = Object.entries(n).reduce((a, [w, k]) => a + w * k, 0) / 20000; eq(mean > 6 && mean < 9.5 && n[5000] === 8, 'лотерея: в среднем возвращает $' + mean.toFixed(1) + ' с билета за $10'); }
  { S.discs = 0; S.money = 5000; const m = S.money; for (let i = 0; i < 7; i++) g.buyGood('disc'); eq(S.discs === 63 && S.money === m - 6 * 40 + 1500, 'шесть редких пластинок — приз коллекционера'); }
  g.savePos(); h.place(cafe.x, cafe.z, 0); W.enter(cafe, true); d.sim(0.1); g.police.stars = 0; g.savePos(); eq(Math.hypot(S.pos.x - cafe.x, S.pos.z - cafe.z) < 0.1, 'сохранение в магазине — у его двери'); W.leave(true);
`);
await run('живые улицы', `
  await d.PACK.shopLoad; fresh(); const L = g.life, P = g.peds; g.police.off = true; g.god = true; g.noTips = true; L.off = false; L.next = 1e9; h.place(364, -100, 0); g.cam.x = 364; g.cam.z = -100; const say = L.say.bind(L); let said = []; L.say = (w, id, o) => { said.push(id); return say(w, id, o); };
  const at = (hr, sec) => { S.time = hr * 60; for (let i = 0; i < sec; i++) { S.time = hr * 60; d.sim(0.7); } return P.walkers.filter(w => w.st === 'home').length; }, N = P.walkers.length, day = at(14, 14), night = at(3, 14); eq(day < N * 0.12 && night > N * 0.45, 'днём дома ' + day + ' из ' + N + ' прохожих, в три ночи — ' + night);
  const back = at(14, 14); eq(back < N * 0.2, 'утром выходят снова: дома ' + back); eq(P.walkers.every(w => w.st !== 'home' || (!w.p.vis && w.held)), 'кто дома — тех на улице не видно');
  // разговоры
  L.clear(); let G = null; for (let i = 0; i < 12 && !G; i++) G = L.addGroup(); eq(!!G && Math.hypot(G.x - h.x, G.z - h.z) > 30, 'компания из ' + (G ? G.W.length : 0) + ' человек собралась в стороне от героя'); if (G) { h.place(G.x + 2.4, G.z + 1.2, 0); g.cam.x = h.x; g.cam.z = h.z; said = []; d.sim(6); g.hud(0.1); eq(said.length >= 2 && said[0].endsWith('a') && said[1].endsWith('b'), 'рядом слышен разговор: ' + said.slice(0, 2).join(', ')); eq(G.W.every(w => Math.hypot(w.p.x - G.x, w.p.z - G.z) < 1.2), 'стоят кружком'); P.scare(G.x, G.z, 10, 2); d.sim(1); eq(!L.groups.includes(G) && G.W.some(w => w.st === 'flee'), 'выстрел рядом — компания разбегается'); }
  // случаи: каждый начинается, идёт и кончается
  const go = (k) => { L.clear(); h.place(364, -100, 0); g.cam.x = 364; g.cam.z = -100; d.sim(0.2); said = []; let I = null; for (let i = 0; i < 20 && !I; i++) I = L.start(k); return I; }, near = (x, z) => { h.place(x, z, 0); g.cam.x = h.x; g.cam.z = h.z; };
  { const I = go('busker'); eq(!!I, 'уличный музыкант'); if (I) { const b = I.W[0].p; near(I.x + Math.sin(b.a) * 1.8, I.z + Math.cos(b.a) * 1.8); d.sim(0.5); S.money = 100; g.hud(0.1); const t = d.ui.el('hint').textContent; g.use(); eq(t.includes('музыканту') && S.money === 95 && said.includes('bus2') && b.act === 'guitar' && !!L.guitar || !!d.PACK.model('pr-guitar') && b.act === 'guitar' && S.money === 95, 'гитара в руках, «' + t + '», спасибо'); near(I.x + 200, I.z); d.sim(0.3); eq(!L.inc && !(L.guitar && L.guitar.visible), 'ушли далеко — случай кончился'); } }
  { const I = go('theft'); eq(!!I, 'кража'); if (I) { const [v, th] = I.W; let ran = 0; for (let i = 0; i < 50 && ran < 7; i++) { d.sim(0.5); ran = Math.hypot(th.p.x - I.x, th.p.z - I.z); } for (let i = 0; i < 40 && I.step === 1; i++) { near(th.p.x + Math.sin(i) * 0.8, th.p.z + Math.cos(i) * 0.8); d.sim(0.1); } const st = I.step, m0 = S.money; for (let i = 0; i < 12 && !L.near; i++) { near(v.p.x + Math.sin(i) * 1.2, v.p.z + Math.cos(i) * 1.2); d.sim(0.1); } g.hud(0.1); const t = d.ui.el('hint').textContent; g.use(); eq(ran > 6 && st === 2 && /вернуть (сумочку|кошелёк)/.test(t) && S.money >= m0 + 100 && said.some(q => q.startsWith('stop')) && said.some(q => q.startsWith('thx')), 'вор отбежал на ' + ran.toFixed(0) + ' м, пойман (' + st + '), вещь возвращена («' + t + '»): +$' + (S.money - m0)); } }
  { const I = go('crash'); eq(!!I && I.cars.length === 2, 'авария: машин ' + (I ? I.cars.length : 0)); if (I) { near(I.x + 1.5, I.z + 1.5); d.sim(9); eq(['d1', 'd2', 'd3', 'd4'].every(q => said.includes(q)), 'водители ссорятся: ' + said.join(', ')); eq(I.cars.every(c => c.dents && c.dents.every(q => [q.x, q.z, q.nx, q.nz].every(Number.isFinite))), 'вмятины настоящие'); } }
  { const I = go('fight'); eq(!!I, 'драка'); if (I) { near(I.x + 2.8, I.z); d.sim(4); S.money = 200; g.hud(0.1); const t = d.ui.el('hint').textContent; g.use(); const bet = I.bet, m = S.money; for (let i = 0; i < 40 && !I.over; i++) d.sim(1); eq(t.includes('поставить') && bet === 50 && m === 150 && I.over > 0 && (S.money === 150 || S.money === 250), 'ставка $50, бой кончился: $' + S.money); } }
  { const I = go('arrest'); eq(!!I, 'погоня за воришкой'); if (I) { let t = 0; while (I.step < 2 && t < 40 && L.inc === I) { const p = I.W[0].p; near(p.x + 12, p.z + 12); d.sim(0.5); t += 0.5; } d.sim(4); eq(I.step === 2 && said.includes('cop1') && said.includes('cop2'), 'полицейский догнал за ' + t + ' с'); } }
  // во время дела и розыска случаи не начинаются; дома людей случая отпускают
  L.end(); g.police.stars = 2; const no = !L.ready(); g.police.stars = 0; L.next = 0.1; near(364, -100); d.sim(0.4); let ok = !!L.inc || L.next > 0; eq(no && ok && L.ready() !== undefined, 'в розыске — тишина, без него случай приходит сам: ' + (L.inc ? L.inc.kind : 'места не нашлось')); L.off = true; L.clear(); d.sim(0.3); eq(P.walkers.every(w => w.st !== 'act' && w.st !== 'home' && w.p.acts == null), 'после очистки все прохожие снова обычные'); L.say = say; L.off = true;
`);
// ---------- большие налёты (этап 30) ----------
await run('налёты: штаб и доска', `
  fresh(); const Q = g.heists; Q.reset(); S.heist = null; S.mission = 7; d.sim(0.1); eq(!Q.open && !Q.marks.length, 'до восьмого дела сюжета налётов нет'); S.mission = 8; g.missions.placeJob(); tp(364, -60); d.sim(8); eq(Q.open && Q.marks.length === 1 && Q.S.called === 1 && g.sound.lastH === 'i_call', 'после восьмого — звонок Инес и круг у «Соланы»');
  const m = Q.marks[0], near = d.PLACES.filter(p => p !== m && p.kind !== 'spot' && p.kind !== 'heist' && Math.hypot(p.x - m.x, p.z - m.z) < 3.3).map(p => p.id); eq(M.surface(m.x, m.z) === 'walk' && !near.length, 'круг на тротуаре, ни на что не наложился: ' + m.x.toFixed(1) + ', ' + m.z.toFixed(1) + ' ' + near.join());
  tp(m.x, m.z); g.hud(0.1); eq(d.ui.el('hint').textContent.includes('Номер 26'), 'подсказка: ' + d.ui.el('hint').textContent); g.police.stars = 2; g.use(); d.sim(1); eq(!g.inside.cur, 'в розыске не войти'); g.police.clear(true); g.use(); d.sim(1.4); eq(!!g.inside.cur && Q.base && Object.keys(Q.base.people).length === 7 && h.z > 1500, 'вошёл в номер: команда из семи человек');
  eq(d.G.state === 'scene' && g.scene.on && g.scene.ids.length === 4, 'первая встреча — сцена из четырёх реплик'); for (let i = 0; i < 3; i++) d.H.scenenext(); eq(g.scene.i === 3 && g.scene.who === 'ines', '«Дальше» ведёт по репликам'); d.H.scenenext(); eq(d.G.state === 'play' && !g.scene.on && Q.S.met === 1, 'после последней — снова игра');
  const b = g.inside.cur.P.spots.board; h.place(b.x, b.z, 0); g.hud(0.1); g.use(); eq(d.G.state === 'board', 'доска открылась'); const D = Q.boardData(); eq(D.length === 5 && !D[0].lock && D.slice(1).every(q => q.lock), 'открыто первое дело, остальные ждут своей очереди');
  const E = d.ui.el('board-body'); eq(E.querySelectorAll('.hb-p').length === 5 && E.querySelectorAll('.hb-a').length === 3 && E.querySelectorAll('.hb-c').length === 6, 'на доске пять дел, три способа, шестеро на выбор'); Q.pick('id', 'h3'); eq(Q.sel.id === 'h1', 'закрытое дело не выбрать'); Q.pick('ap', 't'); Q.pick('tech', 'otto'); Q.pick('wheel', 'neon'); Q.pick('gun', 'chico');
  const sh = Q.shares(Q.sel.crew); eq(sh.me === 100 - 10 - 8 - 12 - 8 && E.textContent.includes(sh.me + ' %'), 'доля героя: ' + sh.me + ' %'); Q.take(); eq(d.G.state === 'scene' && S.heist.cur.id === 'h1' && S.heist.cur.ap === 't' && S.heist.cur.st === 'prep', 'взялся за дело — рассказ у доски'); d.H.sceneskip(); eq(d.G.state === 'play', 'сцену можно пропустить');
  eq(Q.marks.map(q => q.hx).join() === 'base,prep:scout,prep:t', 'на карте — две подготовки: ' + Q.marks.map(q => q.name).join('; ')); Q.leaveBase(); d.sim(1.4); eq(!g.inside.cur && h.z < 1500 && Math.hypot(h.x - m.x, h.z - m.z) < 4 && M.surface(h.x, h.z) === 'walk', 'вышел на улицу у отеля'); const t = Q.target(); eq(!!t && t.hx.startsWith('prep') && !!g.goal(), 'стрелки ведут к подготовке: ' + t.name);
  g.savePos(); eq(S.pos && S.pos.z < 1500, 'сохраняется место на улице'); Q.drop(); eq(!S.heist.cur && Q.marks.length === 1, 'дело можно отложить');
`);

await run('налёты: подготовка', `${BOT}
  fresh(); const R = {}; for (const id of ['h1', 'h2', 'h3', 'h4', 'h5']) for (const k of ['scout', 'q', 't', 'f']) R[id + k] = runPrep(id, k); const bad = Object.entries(R).filter(([k, r]) => !r.prep || !JSON.parse(r.prep)[k.slice(2)] || !(r.paid > 0)); eq(!bad.length, 'все двадцать подготовок проходятся до конца' + bad.map(([k, r]) => ' ' + k + ':' + r.log + ' ' + r.stuck).join(';'));
  g.police.clear(true); if (h.car) g.leaveCar(true); if (h.boat) g.leaveBoat(true); S.heist.cur = mkc('h1', 'q'); S.heist.cur.st = 'prep'; S.heist.cur.prep = { scout: 1 }; const Q0 = g.heists; Q0.sync(); const m = Q0.marks.find(q => q.hx === 'prep:q'); h.place(m.x, m.z, 0); Q0.useAt(m, h); g.missions.fail('Машина потеряна'); d.sim(0.2); eq(!g.missions.cur && !S.heist.cur.prep.q && Q0.marks.some(q => q.hx === 'prep:q'), 'сорванную подготовку можно начать заново'); Q0.useAt(m, h); g.missions.cur.i = 9; g.missions.finish(); eq(S.heist.cur.st === 'ready' && Q0.marks.some(q => q.hx === 'run'), 'обе готовы — на карте дверь налёта');
`);

await run('налёты: пятнадцать дорог', `${BOT}
  fresh(); const bad = [], A = []; for (const id of ['h1', 'h2', 'h3', 'h4', 'h5']) for (const ap of ['q', 't', 'f']) { const r = runBot(id, ap, { max: 200 }); A.push(id + ap + ' ' + r.t + ' с'); if (!r.ok || (ap === 'f') !== !!r.loud) bad.push(id + ap + ': ' + (r.err || '') + ' ' + r.log + ' тревога ' + r.loud); } eq(!bad.length, 'каждое дело каждым способом проходится от двери до двери: ' + (bad.length ? bad.join('; ') : A.join(', ')));
  eq(!g.inside.cur && !g.foes.list.some(a => a.kind === 'heist') && !g.police.mute && g.foes.nav === null, 'после выхода от помещения ничего не осталось'); const n = M.colliders.rects.filter(r => r.z0 > 1500 && !r.dead).length; eq(n === 0, 'стен помещений в мире не осталось: ' + n);
`);

await run('налёты: охрана', `${BOT}
  fresh(); g.god = true; const Q = g.heists, W = Q.watch, go = (id, ap) => { S.mission = 8; S.heist = S.heist || {}; Q.S; S.heist.cur = mkc(id, ap); Q.sync(); Q.begin(0); }, hero = (x, z, a = 0) => { h.place(x, 2400 + z, a); };
  go('h1', 'q'); const a = W.list.find(q => q.def.id === 'g4'), stand = (dx, dz) => { hero(a.p.x + dx, a.p.z - 2400 + dz); }; a.p.a = 0; a.route = [{ x: a.p.x, z: a.p.z, a: 0 }]; a.baseA = 0; stand(0, -1.3); d.sim(1); eq(a.sus === 0 && !a.hostile, 'со спины охранник не видит'); h.a = 0; g.hud(0.1); eq(d.ui.el('hint').textContent.includes('снять тихо'), 'сзади — «снять тихо»'); stand(0, -0.9); h.a = 0; g.use(); eq(!!h.take, 'захват начался'); d.sim(2.2); eq(a.st === 'down' && !Q.run.loud, 'охранник снят, тревоги нет');
  const c = W.list.find(q => q.def.id === 'g5'); hero(c.p.x - 2400 * 0 + Math.sin(c.p.a) * 3, c.p.z - 2400 + Math.cos(c.p.a) * 3); let t = 0, q1 = 0; while (!c.hostile && t < 6) { h.place(c.p.x + Math.sin(c.p.a) * 3, c.p.z + Math.cos(c.p.a) * 3, 0); d.sim(1 / 30); t += 1 / 30; if (!q1 && c.sus > 0.4) q1 = t; } eq(c.hostile && t > 0.6 && t < 3 && q1 > 0.2, 'на глазах: «?» через ' + q1.toFixed(1) + ' с, «!» через ' + t.toFixed(1) + ' с'); eq(!Q.run.loud, 'сразу после «!» тревоги ещё нет'); d.sim(2.2); eq(Q.run.loud && S.heist.cur.loud === 1, 'через полторы секунды — тревога: дело стало громким');
  go('h1', 'q'); W.list.forEach(q => { q.eyeR = 0.1; }); const C = W.cams[0]; let k = 0; while (!Q.run.loud && k < 8) { const aa = C.a + Math.sin(g.inside.t * 0.55 + C.ph) * C.sweep; h.place(C.x + Math.sin(aa) * 3, C.z + Math.cos(aa) * 3, 0); d.sim(1 / 30); k += 1 / 30; } eq(Q.run.loud && k > 0.5, 'камера поднимает тревогу за ' + k.toFixed(1) + ' с'); go('h1', 'q'); W.list.forEach(q => { q.eyeR = 0.1; }); W.sleep(5); h.place(W.cams[0].x + Math.sin(W.cams[0].a) * 3, W.cams[0].z + Math.cos(W.cams[0].a) * 3, 0); d.sim(3); eq(!Q.run.loud && !W.awake, 'спящая камера не видит'); d.sim(2.5); eq(W.awake, 'камеры проснулись');
  go('h1', 'q'); W.list.forEach(q => { q.eyeR = 0.1; }); W.sleep(Infinity); const L = g.inside.cur.lasers.find(q => q.group === 'rot'); h.place(L.cx, L.cz, 0); d.sim(0.1); eq(Q.run.loud, 'лазер — тревога сразу'); go('h1', 'q'); W.list.forEach(q => { q.eyeR = 0.1; }); W.sleep(Infinity); g.inside.lasersOff('rot'); h.place(L.cx, L.cz, 0); d.sim(0.3); eq(!Q.run.loud, 'выключенный лазер безопасен');
  go('h1', 'q'); W.noise(h.x, h.z, 60, true); d.sim(2); eq(Q.run.loud, 'выстрел слышат: тревога');
  go('h2', 't'); W.list.forEach(q => { q.mood = 'stand'; }); const p = W.list.find(q => q.def.id === 'g2'); h.crouch = false; for (let i = 0; i < 60; i++) { h.place(p.p.x + Math.sin(p.p.a) * 2.5, p.p.z + Math.cos(p.p.a) * 2.5, 0); h.crouch = false; d.sim(1 / 30); } eq(p.sus < 0.05 && !Q.run.loud, 'в форме в общем зале — свой'); const cap = g.inside.cur.P.rooms.find(r => r.id === 'cap'); eq(W.odd({ x: 6, z: 2420, aimHold: 0, speed: 0 }, 5) > 0, 'в служебной комнате форма не спасает'); eq(W.odd({ x: p.p.x, z: p.p.z, armed: true, aimHold: 1, speed: 0 }, 5) === 2, 'и с поднятым стволом тоже'); void cap;
  d.sim(0.1); Q.endRun(); d.sim(0.1); g.god = false;
`);

await run('налёты: тревога, повтор, сохранение', `${BOT}
  fresh(); g.god = true; const Q = g.heists, W = Q.watch; S.mission = 8; Q.S; S.heist.cur = mkc('h1', 'q'); Q.sync(); Q.begin(0); eq(g.heatLevel === undefined || Q.heat() === 0, 'пока тихо, музыки погони нет'); W.alarm('guard'); eq(Q.run.loud && Q.heat() >= 2, 'тревога — музыка погони'); d.sim(10); eq(!!g.crew.of('gun'), 'через девять секунд приходит стрелок'); d.sim(16); eq(Q.run.waves >= 1 && W.alive().length <= 7 + 5, 'подкрепления: волн ' + Q.run.waves + ', живых ' + W.alive().length);
  Q.run.i = 1; Q.advance(); eq(S.heist.cur.cp === 2 && Q.run.i === 2, 'после щита — точка сохранения'); Q.run.bag.push({ id: 'x', val: 900 }); S.heist.cur.bag = Q.run.bag.slice(); g.god = false; g.hurtHero(500, h.x, h.z); d.sim(0.3); eq(h.down, 'герой погиб'); d.sim(8); eq(!h.down && !!Q.run && Q.run.i === 2 && h.z > 1500 && h.health === 100, 'снова внутри, с последней точки'); eq(Math.abs(S.heist.cur.lose - 0.1) < 1e-6 && Q.run.bag.length === 1, 'добыча меньше на десятую часть, сумка цела'); eq(g.inside.cur.lasers.filter(l => l.group === 'rot').every(l => l.off), 'щит уже отключён'); eq(S.guns.smg === undefined ? S.guns.fist : 1, 'оружие при себе');
  g.savePos(); g.save(); const sv = JSON.parse(JSON.stringify(S.heist)); g.restart(); d.sim(0.3); eq(!g.inside.cur && !Q.run && h.z < 1500, 'игру закрыли посреди дела — герой на улице'); eq(S.heist.cur.st === 'run' && S.heist.cur.cp === 2 && sv.cur.cp === 2 && Q.marks.some(m => m.hx === 'run' && m.name.startsWith('Продолжить')), 'у двери — «Продолжить налёт»'); const m = Q.marks.find(q => q.hx === 'run'); tp(m.x, m.z); g.god = true; g.hud(0.1); eq(d.ui.el('hint').textContent.includes('продолжить налёт'), 'подсказка: ' + d.ui.el('hint').textContent); g.use(); d.sim(1.5); eq(!!Q.run && Q.run.i === 2, 'продолжил с той же точки');
  d.H.pause(); eq(!d.ui.el('p-habort').classList.contains('hide'), 'на паузе — «Бросить налёт»'); d.H.habort(); d.sim(1.4); eq(!Q.run && h.z < 1500 && S.heist.cur.st === 'run', 'бросить дело посреди можно, оно останется');
  S.heist.cur = mkc('h5', 'q'); Q.sync(); Q.begin(3); Q.run.i = 2; Q.advance(); Q.run.clock2 = 0.5; Q.run.got = false; h.place(20, 2400 + 12, 0); d.sim(1.6); eq(!!Q.run && S.heist.cur.lose > 0, 'замок закрылся — попытка с последней точки'); Q.endRun(); S.heist.cur = null; Q.sync(); g.god = false;
`);

await run('налёты: уход и делёж', `${BOT}
  fresh(); const bad = []; let tot = 0; for (const id of ['h1', 'h2', 'h3', 'h4', 'h5']) for (const ap of ['q', 't', 'f']) { const r = runAway(id, ap); if (r.stuck || r.st !== 'loot' || !(r.paid > 0) || r.paid !== r.me || !r.base) bad.push(id + ap + ' ' + r.log + ' ' + r.st + ' ' + r.stuck + ' ' + r.paid + '/' + r.me); tot++; } eq(!bad.length, 'уход каждым способом кончается дележом: ' + (bad.join('; ') || tot + ' из 15'));
  S.heist.done = {}; const Q = g.heists, a = runAway('h1', 'q'), b = runAway('h1', 'q', { keepDone: 1 }); eq(b.me < a.me * 0.8 && b.me > a.me * 0.4, 'повторный налёт платит меньше: ' + a.me + ' → ' + b.me); S.heist.last = { h1: S.playT }; eq(Q.boardData()[0].cool, 'сразу после дела место «гудит»'); S.heist.last = { h1: S.playT - 700 }; eq(!Q.boardData()[0].cool, 'через десять минут — снова можно'); eq(Q.boardData()[1].lock === null, 'второе дело открылось');
  S.heist.cur = mkc('h1', 'q', { tech: 'spark', wheel: 'neon', gun: 'bruno' }); S.heist.cur.st = 'away'; S.heist.cur.val = 10000; S.heist.cur.clean = 1; Q.sync(); Q.startAway(); d.sim(0.2); const car = g.missions.cur.car; eq(!!car && M.surface(car.x, car.z) !== 'water' && Math.hypot(car.x - h.x, car.z - h.z) < 40, 'машина команды у бордюра в ' + Math.hypot(car.x - h.x, car.z - h.z).toFixed(0) + ' м'); h.place(car.x + 1.7, car.z, 0); g.enter(); d.sim(1); eq(h.car === car && g.missions.cur.mates.length === 1, 'напарник за спиной'); g.missions.fail('Машина с добычей потеряна'); d.sim(0.1); eq(!g.missions.cur && S.heist.cur && S.heist.cur.lose === 0.1 && Q.marks.some(m => m.hx === 'run'), 'сорванный уход можно начать заново, добыча меньше'); if (h.car) g.leaveCar(true); S.heist.cur = null; S.heist.done = {}; Q.sync();
`);

await run('налёты: сцены, голоса, тексты', `
  fresh(); const HD = d.HEIST, MAN = g.sound.manifest(), V = MAN.heist, ids = Object.keys(HD.LINES), no = ids.filter(i => !V || !V.lines[i]); eq(!no.length, 'голос записан для каждой из ' + ids.length + ' реплик ' + no.join()); eq(!!MAN.music.heist && MAN.music.heist.dur > 50, 'своя тема налётов'); const used = new Set(), str = (s) => { if (s.startsWith('say:')) used.add(s.slice(4)); }; let steps = 0;
  for (const H of HD.HEISTS) { for (const k of ['brief', 'bq', 'bt', 'bf', 'after']) (H[k] || []).forEach(i => used.add(i)); for (const ap of ['q', 't', 'f']) { eqStep(H, ap); } } function eqStep(H, ap) { for (const s of H.run[ap]) { steps++; if (s.say) used.add(s.say); (s.on || []).forEach(str); (s.start || []).forEach(str); if (s.ask) { used.add(HD.ASKS[s.ask].line); used.add(HD.ASKS[s.ask].ok); } } } const miss = [...used].filter(i => !HD.LINES[i]); eq(!miss.length && steps > 50, 'в шагах (' + steps + ') все реплики на месте ' + miss.join());
  await g.sound.needHeist(); const Q = g.heists; S.mission = 8; Q.S.met = 1; Q.openBase(() => {}); d.sim(0.2); let done = 0; Q.tell(['b1_1', 'b1_2', 'b1_q'], null, () => { done++; }); const wide = g.scene.wide, c1 = g.scene.cam({ eye: { set() {} }, target: { set() {} } }); eq(d.G.state === 'scene' && wide && c1.fov > 40, 'сцена начинается общим планом'); g.scene.next(); eq(!g.scene.wide && g.scene.who === 'rico' && d.ui.el('sc-who').textContent === 'Рико', 'потом — говорящий крупно, с подписью'); const t0 = g.scene.dur; for (let i = 0; i < 400 && g.scene.i === 1; i++) g.scene.tick(1 / 30); eq(g.scene.i === 2 || !g.scene.on, 'реплика сама сменяется следующей (' + t0.toFixed(1) + ' с)'); while (g.scene.on) g.scene.next(); eq(done === 1 && d.G.state === 'play' && !d.ui.root.classList.contains('cine'), 'конец сцены — один раз, экран игры на месте'); Q.leaveBase(true); eq(!g.inside.cur, 'вышел');
  Q.S.cur = null; const EN = d.lang.dict, txt = new Set(); for (const H of HD.HEISTS) { [H.title, H.place, H.about, H.prize.name, ...Object.values(H.how)].forEach(t => txt.add(t)); for (const p of Object.values(H.prep)) { txt.add(p.title); p.steps.forEach(s => { txt.add(s.text); if (s.name) txt.add(s.name); }); } for (const L of [...Object.values(H.run), ...Object.values(H.away)]) for (const s of L) { txt.add(s.text); if (s.label) txt.add(s.label); if (s.late) txt.add(s.late); } } for (const A of Object.values(HD.ASKS)) [A.who, A.q, ...A.a].forEach(t => txt.add(t)); for (const T of Object.values(HD.CREW)) for (const m of Object.values(T)) [m.name, m.skill].forEach(t => txt.add(t)); const un = [...txt].filter(t => t && !(t in EN)); eq(txt.size > 200 && !un.length, 'английский: переведены все ' + txt.size + ' строк ' + un.slice(0, 5).join(' | '));
`);
if (!only.length || only.some(o => 'наборы и место'.includes(o))) {
  n++; const name = 'наборы и место', ok = [], eq = (c, t) => ok.push([!!c, t]); let ctx3 = null;
  try {
    const { readdirSync } = await import('node:fs'), cnt = readdirSync(root + '/public', { recursive: true, withFileTypes: true }).filter(f => f.isFile()).length, names = readdirSync(root + '/public/models');
    eq(cnt <= 480, 'файлов на странице игры ' + cnt + ' — не больше 480 (предел 512)');
    const q = await page.evaluate(async () => { const d = window.__dbg, K = d.PACK; await Promise.all([K.dressLoad, K.cityLoad]); return { packs: K.PACKS, ids: K.ids, none: Object.values(K.PACKS).flat().filter(id => !K.model(id)) }; });
    const all = Object.values(q.packs).flat(); eq(all.length === new Set(all).size && JSON.stringify([...q.packs.dress].sort()) === JSON.stringify([...q.ids].sort()), 'набор dress — ровно то, что игра грузит вместе: ' + q.ids.length + ' моделей');
    eq(!q.none.length, 'все модели из наборов пришли' + (q.none.length ? ': нет ' + q.none.join(', ') : '')); eq(!all.some(id => names.some(f => f.startsWith(id + '.'))) && Object.keys(q.packs).every(p => ['mesh', 'tex', 'small'].every(k => names.includes('pack-' + p + '.' + k + '.json'))), 'отдельных файлов у этих моделей нет, у набора — три');
    eq(!names.some(f => /^(lm-hotel|traffic-police)\./.test(f)), 'моделей, которые игра не загружает, на странице нет');
    ctx3 = await b.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true }); const p = await ctx3.newPage(), req = []; let k = 0;
    p.on('request', r => { const u = r.url().split('?')[0]; if (u.includes('/models/')) req.push(u.split('/').pop()); });
    await p.route('**/pack-dress.small.json*', r => { k++; if (k === 1) return r.abort(); if (k === 2) return r.fulfill({ status: 200, contentType: 'application/json', body: '{"pp-planter":"UklG' }); return r.continue(); });
    await page.evaluate(() => { window.__dbg.G.hold = true; }); // первая страница не отнимает процессор
    await p.goto(URL0); await p.waitForFunction(() => { const d = window.__dbg; return d && d.dress.on && d.OCEAN.ocean.on && d.birds.on; }, null, { timeout: 300000 });
    const s = await p.evaluate(() => { const d = window.__dbg, K = d.PACK; return { small: K.small.small, dress: d.dress.on, ocean: d.OCEAN.ocean.on, birds: d.birds.on, none: K.ids.filter(id => !K.model(id)), size: K.ids.map(id => { const m = K.model(id); return m ? m.tex.image.width : 0; }) }; });
    eq(s.small && !req.includes('pack-dress.tex.json') && req.includes('pack-dress.small.json') && Math.max(...s.size) <= 512, 'телефон качает только уменьшенные текстуры наборов (сторона до ' + Math.max(...s.size) + ')');
    eq(k === 3 && !s.none.length && s.dress && s.ocean && s.birds, 'набор не пришёл, потом пришёл битым — с третьей попытки всё на месте (запросов ' + k + ', без модели ' + s.none.length + ')');
    eq(req.filter(f => f === 'pack-dress.mesh.json').length === 1, 'сетки набора скачаны один раз'); eq(!req.some(f => /^(pd-(burke|cashier|guard|lola|mech|miguel|rosa|teller|thug1|thug2|victor))\.ms?\.webp$/.test(f)) && req.includes('pd-rico2.m.webp'), 'чёрные маски людей не качаются, маска Рико — своя');
  } catch (e) { ok.push([false, 'ошибка: ' + String(e.message).split('\n')[0]]); }
  if (ctx3) await ctx3.close().catch(() => {});
  for (const [c, t] of ok) { if (!c) bad++; console.log((c ? '  ok  ' : '  НЕТ ') + name + ': ' + t); }
}

console.log(bad ? `\nНе прошло: ${bad}` : `\nВсе проверки прошли (${n} групп)`);
if (process.env.PR_LANG === 'en') { const u = await page.evaluate(() => [...window.__dbg.lang.untr]); (await import('node:fs')).writeFileSync(process.env.PR_UNTR || '/tmp/untr.json', JSON.stringify(u, null, 1)); console.log('без перевода: ' + u.length); } // английский (этап 11.3)
const errs = page.logs.filter(l => !l.includes('GPU stall')); if (errs.length) console.log('--- консоль ---\n' + errs.slice(0, 20).join('\n'));
await b.close();
process.exit(bad ? 1 : 0);
