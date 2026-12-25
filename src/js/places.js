// Места игры: светящиеся круги у входов и то, что там происходит. Налёты на магазины, оружейная, покраска, сервис,
// отель-убежище, свой гараж, экспорт машин в порту.
import * as THREE from 'three';
import { PLACES, placeById } from './plan.js';
import { PORT_SPOTS } from './lands.js';
import { groundY, surface } from './map.js';
import { addKeepA, U } from './gfx.js';
import { CARS, PAINTS } from './vehicles.js';
import { randomLook } from './people.js';
import { HALL_SUM } from './halls.js';
import { HERO_BAG } from './player.js';
import { LIST, BIZ, BIZ_UP } from './side.js';
import { loc } from './lang.js';

export const BAG_T = 75; // сколько секунд после налёта в зале герой носит сумку с добычей (в машине — сразу без неё)
export const HALL_CLOSE = 16; // на сколько метров отойти от зала, чтобы дом встал на место
export const ROB = { T: [7, 11, 16], sum: [[180, 420], [700, 1300], [3200, 5400]], stars: [2, 3, 4], cool: 300 };
export const PRICE = { spray: 120, repair: 80, hq: 15000, heal: 0 };
const COL = { cloth: 0xff9ad8, home: 0x62f0b4, rob: 0xff4f9a, gun: 0xff8a3c, spray: 0xb48cff, repair: 0x5fd0ff, garage: 0xffd84a, export: 0x62f0e0, job: 0xffe14a, race: 0xf4f0ff, biz: 0x9cff57, heist: 0xff7a3a };
// что написать в подсказке и на карте
export const KIND_NAME = { home: 'Убежище', cloth: 'Бутик', rob: 'Налёт', gun: 'Оружие', spray: 'Покраска', repair: 'Ремонт', garage: 'Гараж', export: 'Экспорт машин', job: 'Задание', police: 'Полиция', hospital: 'Клиника', race: 'Уличная гонка', ramp: 'Трамплин' , biz: 'Заведение', heist: 'Большой налёт'};
const fmt = n => '$' + Math.round(n).toLocaleString(loc()).replace(/ /g, ' ');

export class Places {
  constructor(game) {
    this.g = game; this.rob = null; this.near = null; this.t = 0; this.exportList = [];
    if (PORT_SPOTS.export && !placeById('export')) PLACES.push({ id: 'export', kind: 'export', name: 'Склад «Карго»: экспорт машин', x: PORT_SPOTS.export.x, z: PORT_SPOTS.export.z + 3, nx: 0, nz: 1 });
    // свои заведения (этап 10.3): круг сбоку от входа — с другой стороны, чем жёлтый круг дела (у кафе вход остаётся налёту)
    for (const B of BIZ) { const a = placeById(B.at); if (!a || placeById('biz_' + B.id)) continue; PLACES.push({ id: 'biz_' + B.id, kind: 'biz', name: B.name, x: a.x - a.nz * 4.4, z: a.z + a.nx * 4.4, nx: a.nx, nz: a.nz, biz: B }); }
    // круги на земле
    const cv = document.createElement('canvas'); cv.width = cv.height = 128; const c = cv.getContext('2d');
    const gr = c.createRadialGradient(64, 64, 30, 64, 64, 62); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.55, 'rgba(255,255,255,0.16)'); gr.addColorStop(0.8, 'rgba(255,255,255,0.95)'); gr.addColorStop(0.9, 'rgba(255,255,255,0.5)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = gr; c.fillRect(0, 0, 128, 128);
    this.tex = new THREE.CanvasTexture(cv); this.geo = new THREE.PlaneGeometry(1, 1); this.geo.rotateX(-Math.PI / 2);
    this.group = new THREE.Group(); this.group.name = 'places'; game.engine.scene.add(this.group);
    // покраска и сервис принимают машины: их круг — на дороге у бордюра, напротив ворот
    for (const p of PLACES) if ((p.kind === 'spray' || p.kind === 'repair') && !p.moved) { p.moved = true; for (let k = 0; k < 16 && surface(p.x, p.z) !== 'road'; k++) { p.x += p.nx * 0.6; p.z += p.nz * 0.6; } p.x += p.nx * 1.7; p.z += p.nz * 1.7; }
    for (const p of PLACES) { p.ring = null; if (COL[p.kind]) this.mark(p); }
    this.rollExport(); this.syncBiz();
  }
  mark(p) {
    const m = new THREE.Mesh(this.geo, addKeepA(new THREE.MeshBasicMaterial({ map: this.tex, color: COL[p.kind] || 0xffffff, transparent: true, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending })));
    const big = p.kind === 'spray' || p.kind === 'repair' || p.kind === 'export' || p.kind === 'garage' || p.kind === 'race';
    p.r = big ? 3.6 : 1.9; m.scale.setScalar(p.r * 2); m.position.set(p.x, groundY(p.x, p.z) + 0.05, p.z); m.renderOrder = 3; m.userData.p = p;
    this.group.add(m); p.ring = m;
    return m;
  }
  // какие машины сегодня берут на экспорт (три вида, меняются раз в игровые сутки)
  rollExport() { const K = ['sedan', 'hatch', 'van', 'conv', 'coupe', 'taxi', 'wagon', 'suv', 'noche', 'rush', 'sport'], R = this.g.R, L = []; while (L.length < 3) { const k = K[R.int(0, K.length - 1)]; if (!L.includes(k)) L.push(k); } this.exportList = L; }
  cooling(p) { const t = this.g.S.robbed[p.id]; return t != null && this.g.S.playT - t < ROB.cool; }
  // что можно сделать здесь и сейчас: { p, text, can } или null
  find(hero) {
    let best = null, bd = 1e9;
    for (const p of PLACES) { if (!p.ring || !p.ring.visible) continue; const d = Math.hypot(p.x - hero.x, p.z - hero.z); if (d < p.r + (hero.foot ? 0.4 : 1.2) && d < bd) { bd = d; best = p; } }
    return best;
  }
  prompt(hero) {
    const g = this.g, S = g.S, key = g.keyName('use');
    // налёт в зале (этап 7): подсказка у добычи
    if (this.rob && this.rob.hall) { const o = g.halls.near(hero.x, hero.z); this.near = o ? { loot: o } : null; return o ? `${key} — ${g.halls.say(o)}` : null; }
    const p = this.near = this.rob ? null : this.find(hero); if (!p) return null;
    switch (p.kind) {
      case 'home': return hero.foot ? `${key} — отдохнуть в «Солане»: сохранить игру и подлечиться` : 'Отель «Солана»: выйдите из машины';
      case 'garage': if (!S.hq) return hero.foot ? `${key} — купить гараж «Палм Раш» за ${fmt(PRICE.hq)}` : `${key} — купить гараж за ${fmt(PRICE.hq)}`;
        return hero.foot ? `${key} — отдохнуть в гараже: сохранить игру и подлечиться` : `${key} — починить и перекрасить (бесплатно)`;
      case 'rob': if (this.ownAt(p.id)) return null; if (!hero.foot) return `${p.name}: выйдите из машины`; if (this.cooling(p)) return `${p.name}: касса пуста, загляните позже`; if (!hero.armed) return `${p.name}: для налёта нужен ствол`; return `${key} — налёт: ${p.name}`;
      case 'gun': return hero.foot ? (g.police.stars > 1 ? 'Оружейная закрыта: вас ищет полиция' : p.id === 'guns2' ? `${key} — оружейная «Гребень»` : `${key} — оружейная «Калибр»`) : p.id === 'guns2' ? 'Оружейная «Гребень»: выйдите из машины' : 'Оружейная «Калибр»: выйдите из машины';
      case 'cloth': return hero.foot ? (g.police.stars > 0 ? 'Бутик закрыт: вас ищет полиция' : p.id === 'cloth2' ? `${key} — бутик «Закат»: рубашки, шляпы, очки` : `${key} — бутик «Мода»: рубашки, шляпы, очки`) : p.id === 'cloth2' ? 'Бутик «Закат»: выйдите из машины' : 'Бутик «Мода»: выйдите из машины';
      case 'spray': return hero.foot ? `${p.name}: приезжайте на машине` : `${key} — перекрасить и починить за ${fmt(PRICE.spray)}${g.police.stars ? ' — розыск снимут' : ''}`;
      case 'repair': return hero.foot ? `${p.name}: приезжайте на машине` : `${key} — починить машину за ${fmt(PRICE.repair)}`;
      case 'export': { const n = LIST.kinds.filter(k => S.list[k]).length, onList = !hero.foot && LIST.kinds.includes(hero.car.kind) && !S.list[hero.car.kind];
        return hero.foot ? `Экспорт машин. Сегодня берут: ${this.exportList.map(k => CARS[k].name).join(', ')}. Угон по списку: ${n} из ${LIST.kinds.length}` : `${key} — сдать машину на экспорт: ${fmt(this.exportPrice(hero.car))}${onList ? ` (в списке «Карго» +${fmt(LIST.each)})` : ''}`; }
      case 'job': return g.missions.promptAt(p);
      case 'race': return g.missions.racePrompt(p);
      case 'biz': return this.bizPrompt(p, hero, key);
      case 'heist': return g.heists.prompt(p, hero, key); // этап 30
    }
    return null;
  }
  exportPrice(car) { if (!car) return 0; const sp = CARS[car.kind], want = this.exportList.includes(car.kind); return Math.round(sp.price * (want ? 1 : 0.3) * (0.4 + 0.6 * car.hp / car.maxHp) / 10) * 10; }
  use(hero) {
    if (this.rob && this.rob.hall) return this.g.halls.use(hero);
    const p = this.near, g = this.g, S = g.S; if (!p || this.rob) return false;
    switch (p.kind) {
      case 'home': if (!hero.foot) return false; g.rest(p); return true;
      case 'garage':
        if (!S.hq) { if (S.money < PRICE.hq) { g.ui.toast(`Гараж стоит ${fmt(PRICE.hq)} — пока не хватает`, 2.6, 'bad'); g.sound.play('deny'); return true; } g.pay(-PRICE.hq); S.hq = true; g.sound.play('buy'); g.ui.toast('Гараж «Палм Раш» — ваш! Здесь можно сохраняться, чиниться и красить машины бесплатно', 5, 'good'); g.save(); return true; }
        if (hero.foot) g.rest(p); else if (!g.openGarage(hero.car)) this.spray(hero.car, 0, true); // зал с машиной на круге (этап 4)
        return true;
      case 'rob': if (!hero.foot || this.cooling(p) || !hero.armed) { g.sound.play('deny'); return true; } this.startRob(p); return true;
      case 'gun': if (!hero.foot || g.police.stars > 1) { g.sound.play('deny'); return true; } if (!g.shops.enterAt(p, 'guns')) g.openShop(); return true; // внутрь, к прилавку (этап 29)
      case 'cloth': if (!hero.foot || g.police.stars > 0) { g.sound.play('deny'); return true; } if (!g.shops.enterAt(p, 'wear')) g.openStyle(); return true; // бутик (этап 19)
      case 'spray': if (hero.foot) return false; this.spray(hero.car, PRICE.spray, true); return true;
      case 'repair': if (hero.foot) return false; this.spray(hero.car, PRICE.repair, false); return true;
      case 'export': if (hero.foot) return false; this.sell(hero.car); return true;
      case 'job': return g.missions.useAt(p);
      case 'race': return g.missions.raceUse(p);
      case 'biz': return this.bizUse(p, hero);
      case 'heist': return g.heists.useAt(p, hero);
    }
    return false;
  }
  // ---- свои заведения (этап 10.3) ----
  // своё ли заведение у этого места (кафе: свою кассу не грабят — круг налёта прячется)
  ownAt(id) { const B = BIZ.find(b => b.at === id); return !!B && !!this.g.S.biz[B.id]; }
  syncBiz() { for (const p of PLACES) if (p.kind === 'rob' && p.ring) p.ring.visible = !this.ownAt(p.id); }
  bizPrompt(p, hero, key) {
    const g = this.g, S = g.S, B = p.biz, o = S.biz[B.id];
    if (!o) {
      if (B.after && S.mission < B.after) return `${B.name}: Лола продаст долю в клубе после дела «Война за клуб»`;
      return hero.foot ? `${key} — купить ${B.low} за ${fmt(B.price)}: выручка ${fmt(B.day)} в сутки` : `${B.name} продаётся: выйдите из машины`;
    }
    if (!hero.foot) return `${B.name} — ваше: выйдите из машины`;
    const cash = Math.floor(o.cash || 0);
    if (cash >= 10) return `${key} — забрать выручку: ${fmt(cash)}`;
    if (!o.done && !g.missions.cur) return `${key} — дело заведения «${B.job.title}»: ${fmt(B.job.reward)}, и выручка в полтора раза больше`;
    return `${B.name} — ваше: касса пуста, загляните позже`;
  }
  bizUse(p, hero) {
    const g = this.g, S = g.S, B = p.biz; let o = S.biz[B.id];
    if (!hero.foot) { g.sound.play('deny'); return true; }
    if (!o) {
      if (B.after && S.mission < B.after) { g.sound.play('deny'); return true; }
      if (S.money < B.price) { g.ui.toast(`${B.name} стоит ${fmt(B.price)} — пока не хватает`, 2.6, 'bad'); g.sound.play('deny'); return true; }
      g.pay(-B.price); o = S.biz[B.id] = { cash: 0, done: 0 }; g.sound.play('buy'); this.syncBiz();
      g.ui.toast(`${B.name} — ваше! Выручка копится в кассе: ${fmt(B.day)} в сутки`, 3.6, 'good'); g.save(); return true;
    }
    const cash = Math.floor(o.cash || 0);
    if (cash >= 10) { o.cash -= cash; g.pay(cash); g.sound.play('cash'); g.ui.toast(`${B.name}: выручка +${fmt(cash)}`, 2.6, 'good'); g.save(); return true; }
    if (!o.done && !g.missions.cur) {
      if (g.police.stars > 0) { g.ui.toast('Сначала оторвитесь от полиции', 2.2, 'bad'); g.sound.play('deny'); return true; }
      g.missions.startSide({ id: 'biz_' + B.id, side: 'biz', biz: B.id, title: B.job.title, reward: B.job.reward, steps: B.job.steps }); return true;
    }
    g.sound.play('deny'); return true;
  }
  // выручка копится: minutes — сколько игровых минут прошло (минута игры — секунда; отдых в отеле — шесть часов сразу)
  bizTick(minutes) {
    const S = this.g.S;
    for (const B of BIZ) { const o = S.biz[B.id]; if (!o) continue; const k = o.done ? BIZ_UP : 1; o.cash = Math.min(B.day * k, (o.cash || 0) + B.day * k * minutes / 1440); }
  }
  // покраска и ремонт: paint — ещё и новый цвет, и снять розыск (если полиция не видит)
  spray(car, price, paint) {
    const g = this.g;
    if (g.S.money < price) { g.ui.toast(`Нужно ${fmt(price)}`, 2, 'bad'); g.sound.play('deny'); return; }
    if (paint && g.police.stars > 0 && g.police.seen && g.police.near < 40) { g.ui.toast('Полиция на хвосте — сначала оторвитесь', 2.4, 'bad'); g.sound.play('deny'); return; }
    if (price) g.pay(-price);
    car.fix(); car.dirt = car.dirtShown = 0; if (car.setDirt) car.setDirt(0); // и помыли (этап 4)
    if (paint) { const cols = PAINTS.filter(q => q.col != null && q.col !== car.paint); const c = cols[g.R.int(0, cols.length - 1)]; car.paint = c.col; car.setLook(c.col, null); car.hot = false; if (g.police.stars) g.police.clear(true); g.ui.toast(`Перекрашено: «${c.name}»${price ? '' : ''}. Полиция вас не узнает`, 3, 'good'); }
    else g.ui.toast('Машина как новая', 2.2, 'good');
    g.sound.play('repair'); g.fade(0.5);
  }
  sell(car) {
    const g = this.g, sum = this.exportPrice(car);
    if (car.cop) { g.ui.toast('Патрульную машину не возьмут — слишком приметная', 2.6, 'bad'); g.sound.play('deny'); return; }
    if (g.police.stars > 0) { g.ui.toast('С полицией на хвосте груз не примут', 2.4, 'bad'); g.sound.play('deny'); return; }
    g.leaveCar(true); g.vehicles.remove(car); g.pay(sum); g.S.stats.exported++; g.sound.play('buy');
    g.ui.toast(`${CARS[car.kind].name} ушла на экспорт: +${fmt(sum)}`, 3.2, 'good'); g.fade(0.5); g.missions.event('export', car);
    this.listCar(car.kind);
  }
  // угон по списку (этап 10.2): первая машина каждого вида — премия; весь список — большая премия
  listCar(kind) {
    const g = this.g, S = g.S; if (!LIST.kinds.includes(kind) || S.list[kind]) return;
    S.list[kind] = 1; const n = LIST.kinds.filter(k => S.list[k]).length, all = n >= LIST.kinds.length, sum = LIST.each + (all ? LIST.all : 0);
    g.pay(sum); g.sound.play(all ? 'mission' : 'cash');
    g.ui.toast(all ? `Список «Карго» собран: все ${n} видов! +${fmt(sum)}` : `Угон по списку: ${CARS[kind].name} — ${n} из ${LIST.kinds.length} · +${fmt(sum)}`, 3.6, 'good'); g.save();
  }
  // ---- налёт ----
  startRob(p) {
    const g = this.g, R = g.R, tier = p.tier || 1, [a, b] = ROB.sum[tier - 1];
    // ювелирный, банк и казино (этап 7): налёт внутри — дом раскрывается, добыча в зале
    const H = g.halls && g.halls.of(p);
    if (H) {
      const [h0, h1] = HALL_SUM[p.id], Hs = g.halls; Hs.open(H, Math.round(R.range(h0, h1) / 10) * 10);
      this.rob = { p, hall: H, t: 0, total: H.total, got: 0, tier, bell: 0, called: false, clerk: null, in: false };
      Hs.onLoot = (o) => { const r = this.rob; if (!r || r.hall !== H) return; r.got += o.val; g.sound.play('notes', 1); g.ui.toast(`+${fmt(o.val)} в сумке`, 1.4, 'good'); if (!Hs.left(H)) g.ui.toast('Всё взяли — уходим!', 2.4, 'good'); };
      g.ui.toast(p.id === 'bank' ? 'Это налёт! Хранилище — наше!' : p.id === 'casino' ? 'Это налёт! Касса и фишки — в сумку!' : 'Всем лежать! Камни — в сумку!', 2.6, 'bad');
      g.sound.play('scream', 0); g.peds.scare(p.x, p.z, 16, 2); g.missions.event('robstart', p);
      return;
    }
    const cx = p.x - p.nx * 2.0, cz = p.z - p.nz * 2.0; // продавец выходит к порогу с поднятыми руками
    const clerk = g.people.add({ x: cx, z: cz, a: Math.atan2(p.nx, p.nz), y: groundY(cx, cz), look: randomLook(R, tier === 3 ? { legs: 'pants', top: 0x2a2630, glasses: true } : { apron: 0xfff6ea }), seed: R.int(1, 1e9) });
    if (clerk) { clerk.act = 'hands'; clerk.actT = 0; clerk.static = false; }
    this.rob = { p, t: 0, T: ROB.T[tier - 1], total: Math.round(R.range(a, b) / 10) * 10, got: 0, clerk, tier, bell: 0, called: false };
    g.ui.toast(tier === 3 ? 'Всем лежать! Камни — в сумку!' : 'Это налёт! Кассу — в сумку!', 2.4, 'bad'); g.sound.play('scream', 0);
    g.peds.scare(p.x, p.z, 16, 2); g.missions.event('robstart', p);
  }
  endRob(done) {
    const r = this.rob, g = this.g; if (!r) return;
    this.rob = null;
    const sum = Math.round(r.got / 10) * 10;
    if (r.clerk) { const c = r.clerk; c.act = null; setTimeout(() => g.people.remove(c), 1200); }
    g.S.robbed[r.p.id] = g.S.playT;
    if (sum > 0) (g.S.robOk || (g.S.robOk = {}))[r.p.id] = 1;
    if (sum > 0) { g.pay(sum); g.S.stats.robs++; g.S.stats.loot += sum; g.sound.play('cash'); g.ui.toast(r.hall ? (done ? `Взяли всё: +${fmt(sum)}. Гоним!` : `Унесли ${fmt(sum)}`) : done ? `Касса пуста: +${fmt(sum)}. Уходим!` : `Успели взять ${fmt(sum)}`, 3, 'good'); }
    g.ui.progress(null); g.missions.event('rob', { p: r.p, sum, done });
    if (r.hall) { if (sum > 0) this.bagT = BAG_T; else g.hero.p.look.bag = HERO_BAG; }
  }
  update(dt, hero, night) {
    this.t += dt; const g = this.g, k = 0.55 + (U.uHdr.value - 1) * 0.1;
    for (const m of this.group.children) {
      const p = m.userData.p, cool = p.kind === 'rob' && this.cooling(p);
      m.material.opacity = (cool ? 0.18 : 0.55 + 0.3 * Math.sin(this.t * 3.2 + p.x)) * k * (0.75 + 0.25 * night);
      const s = p.r * 2 * (1 + 0.05 * Math.sin(this.t * 2.2 + p.z)); m.scale.set(s, 1, s);
    }
    const Hs = g.halls, r = this.rob;
    if (this.bagT > 0) { this.bagT -= dt; if (this.bagT <= 0 || !hero.foot) { this.bagT = 0; if (!(r && r.hall)) hero.p.look.bag = HERO_BAG; } } // сумку с добычей бросил в машину или донёс
    if (Hs) {
      Hs.update(dt, hero, night, !!(r && r.hall));
      // налёт кончился, герой отошёл (или погиб, попался) — дом встаёт на место
      if (Hs.cur && !(r && r.hall === Hs.cur)) { const q = Hs.cur.rect, dd = Math.hypot(Math.max(q.x0 - hero.x, 0, hero.x - q.x1), Math.max(q.z0 - hero.z, 0, hero.z - q.z1)); if (dd > HALL_CLOSE || hero.down) Hs.close(); }
    }
    if (!r) return;
    if (r.hall) { this.hallRob(dt, hero, r); return; }
    const d = Math.hypot(hero.x - r.p.x, hero.z - r.p.z);
    if (!hero.foot || hero.down || d > 4.2) { this.endRob(false); return; }
    r.t += dt; r.got = r.total * Math.min(1, r.t / r.T); r.bell -= dt;
    hero.aimHold = 0.5; hero.aimX = -r.p.nx; hero.aimZ = -r.p.nz;
    if (r.t > 1.6 && !r.called) { r.called = true; g.police.crime('rob' + r.tier, r.p.x, r.p.z, true); g.police.atLeast(ROB.stars[r.tier - 1] - (r.tier === 3 ? 1 : 0)); g.ui.toast('Сработала сигнализация!', 2.2, 'bad'); }
    if (r.tier === 3 && r.t > r.T * 0.6) g.police.atLeast(ROB.stars[2]);
    if (r.called) g.shopAlarm = { x: r.p.x, z: r.p.z, until: g.time + 25 }; // звонок сигнализации — записью (этап 9), звенит и после налёта
    if (r.bell <= 0 && r.called && !g.sound.hasLoop('alarm_shop')) { r.bell = 0.5; g.sound.play('shop_alarm', 1); }
    if (Math.floor(r.t * 2) !== Math.floor((r.t - dt) * 2)) g.sound.play(Math.floor(r.t * 2) % 2 ? 'notes' : 'bag'); // деньги в сумку: шелест купюр и молния
    g.ui.progress(`В сумке ${fmt(r.got)} из ${fmt(r.total)}`, r.t / r.T);
    if (r.t >= r.T) this.endRob(true);
  }
  // налёт в зале: сигнализация, полиция, уход за дверь с добычей
  hallRob(dt, hero, r) {
    const g = this.g, H = r.hall, Hs = g.halls; r.t += dt; r.bell -= dt;
    if (hero.down) { this.endRob(false); return; }
    const inside = Hs.inside(hero.x, hero.z, H, 0.25), dIn = H.loc(hero.x, hero.z)[1];
    if (inside) r.in = true;
    if (r.in && !inside && dIn < -0.9) { this.endRob(!Hs.left(H)); return; } // вышел за дверь — налёт кончен
    if (!r.in && (Math.hypot(hero.x - r.p.x, hero.z - r.p.z) > 9 || !hero.foot)) { this.endRob(false); return; } // так и не вошёл
    if (r.t > 1.6 && !r.called) { r.called = true; Hs.alarm(); g.police.crime('rob' + r.tier, r.p.x, r.p.z, true); g.police.atLeast(ROB.stars[2] - 1); g.ui.toast('Сработала сигнализация!', 2.2, 'bad'); }
    if (r.called && (r.got >= r.total * 0.6 || r.t > 30)) g.police.atLeast(ROB.stars[2]); // взял больше половины или замешкался — четыре звезды
    if (r.called) g.shopAlarm = { x: r.p.x, z: r.p.z, until: g.time + 25 };
    if (r.bell <= 0 && r.called && !g.sound.hasLoop('alarm_shop')) { r.bell = 0.5; g.sound.play('shop_alarm', 1); }
    if (inside && r.called) g.police.pinT = g.police.time + 0.6; // тревога: полиция знает, где герой
    if (r.got > 0 && hero.p.look.bag !== 'duffel') hero.p.look.bag = 'duffel'; // добыча — в сумке в руке
    const w = Hs.work(), left = Hs.left(H);
    g.ui.progress(w ? w[0] : left ? `В сумке ${fmt(r.got)} из ${fmt(r.total)}` : `В сумке ${fmt(r.got)} — уходите!`, w ? w[1] : r.got / Math.max(1, r.total));
  }
}
