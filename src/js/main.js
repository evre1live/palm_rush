// PALM RUSH — запуск: загрузка, меню, цикл кадра. Игра сама — в game.js.
import * as THREE from 'three';
import { Engine } from './engine.js';
import { U } from './gfx.js';
import { CAM } from './config.js';
import { buildWorld } from './build.js';
import { People } from './people.js';
import { loadModel, model, loadModels, MODELS, LOD, TEXQ, propMat } from './models.js';
import { loadClips, loadFolk, FOLK_IDS } from './folk.js';
import { attachModel, spinSites } from './sites.js';
import { PROPS3D, attachProp } from './lands.js';
import { PLACES } from './plan.js';
import * as STORY from './story.js';
import * as SIDE from './side.js';
import { RAMPS } from './ramps.js';
import * as MAP from './map.js';
import { surfaceR } from './map.js';
import { zonesAt } from './zones.js';
import { StreetProps, STREET_IDS, SPR } from './streetprops.js';
import { DRESS, DRESS_IDS } from './dress.js';
import { Birds } from './birds.js';
import { HALL_MODELS } from './halls.js';
import { BOAT_MODELS } from './boats.js';
import { carMaterials } from './car.js';
import { Car } from './cars.js';
import { CARS } from './vehicles.js';
import { GarageHall } from './garage.js';
import { Sound } from './audio.js';
import { Input } from './input.js';
import { UI } from './ui.js';
import { Minimap } from './minimap.js';
import { Game } from './game.js';
import { S, load, save, reset, hasSave, exportCode, importCode, adopt } from './save.js';
import { WORDER } from './combat.js';
import { Replay } from './replay.js';

const frame = () => new Promise(r => requestAnimationFrame(() => r()));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const QL = ['high', 'mid', 'low', 'min'];
const AQ = { frames: 110, slow: 0.0275, skip: 50 }; // автоподбор графики: средний кадр за 110 кадров дольше 27,5 мс — уровнем ниже

async function boot() {
  const canvas = document.getElementById('game'), root = document.getElementById('ui');
  const G = { state: 'load', ret: 'menu' }, Q = new URLSearchParams(location.search);
  load();
  const sound = new Sound(); sound.load(); sound.setVol(S.set.music, S.set.sfx);
  const coarse = matchMedia('(pointer: coarse)').matches;
  let game = null, engine = null, mini = null, world = null;
  const input = new Input(); input.enabled = false;
  const H = {
    onShow: (name) => { G.state = name; if (input) input.enabled = name === 'play'; if (engine) engine.shadowDirty = true; },
    cont: () => start(false),
    new: (d) => { if (hasSave() && !G.sure) { G.sure = true; const b = ui.el('m-play'), t = b.textContent; b.textContent = 'Стереть прогресс и начать заново?'; setTimeout(() => { G.sure = false; b.textContent = t; }, 3500); sound.play('deny'); return; } G.sure = false; start(true); void d; },
    help: () => { G.helpRet = G.state; sound.play('click'); ui.help(input.touch); },
    helpok: () => { sound.play('click'); if (!S.set.seenHelp) { S.set.seenHelp = true; save(); } back(G.helpRet); },
    settings: () => { G.setRet = G.state; sound.play('click'); ui.settings(S, engine.quality); },
    back: () => { sound.play('click'); save(); back(G.setRet); },
    pause: () => { if (G.state !== 'play' || game.hero.down) return; sound.play('click'); sound.pause(true); sound.siren(0); showPause(); },
    resume: () => { if (G.state !== 'pause') return; sound.play('click'); sound.pause(false); ui.show('play'); },
    stats: () => { if (G.state !== 'pause') return; sound.play('click'); const { c, P } = game.progress(); ui.stats(P, game.ach.list(c), game.statsNums(), game.ach.count()); }, // итоги (этап 10.3)
    statsback: () => { if (G.state !== 'stats') return; sound.play('click'); showPause(); },
    retry: () => { if (G.state === 'play' && game.missions.retryNow()) sound.play('click'); }, // повтор сорванного дела (этап 11)
    // перенос сохранения кодом (этап 11)
    xcode: async () => { sound.play('click'); const t = ui.el('xf-text'), m = ui.el('xf-msg'); if (!G.started) save(); else if (!game.police.stars && !game.missions.cur) { game.savePos(); game.save(); } // как автосохранение: не в погоне и не посреди дела
      try { const code = await exportCode(); t.value = code; t.readOnly = true; t.classList.remove('hide'); ui.el('xf-load').classList.add('hide'); t.focus(); t.select();
        let copied = false; try { await navigator.clipboard.writeText(code); copied = true; } catch (e) { /* без буфера обмена */ }
        m.className = 'xf-msg'; m.textContent = copied ? 'Код скопирован: вставьте его в «Ввести код» на другом устройстве' : 'Скопируйте код и вставьте его в «Ввести код» на другом устройстве'; } catch (e) { m.className = 'xf-msg bad'; m.textContent = 'Код не получился'; } },
    xenter: () => { sound.play('click'); const t = ui.el('xf-text'); t.value = ''; t.readOnly = false; t.placeholder = 'Вставьте код сохранения'; t.classList.remove('hide'); ui.el('xf-load').classList.remove('hide'); ui.el('xf-msg').textContent = ''; G.xsure = null; t.focus(); },
    xload: async () => { sound.play('click'); const t = ui.el('xf-text'), m = ui.el('xf-msg'), code = t.value.trim();
      try { const d = await importCode(code);
        if (G.xsure !== code) { G.xsure = code; m.className = 'xf-msg'; m.textContent = `В коде: сюжет ${Math.min(d.mission, 20)} из 20, ${'$' + Math.round(d.money).toLocaleString('ru-RU').replace(/\s/g, ' ')}. Нынешний прогресс заменится — нажмите «Загрузить» ещё раз`; return; }
        G.xsure = null; if (!adopt(d)) throw new Error('Не удалось записать сохранение');
        m.className = 'xf-msg'; m.textContent = 'Сохранение загружено'; if (G.started) setTimeout(() => start(false), 300); else setTimeout(() => ui.menu(true), 300);
      } catch (e) { m.className = 'xf-msg bad'; m.textContent = e.message || 'Код повреждён'; } },
    menu: () => { sound.play('click'); sound.pause(false); sound.engine(0, 0, 0, false); if (!game.police.stars && !game.missions.cur) { game.savePos(); game.save(); } sound.setScene('menu'); ui.menu(hasSave() || !!G.started); },
    shopclose: () => { sound.play('click'); ui.show('play'); },
    gbuy: (ds) => game.garageBuy(ds.k, ds.id), gclose: () => { sound.play('click'); game.closeGarage(); },
    storyok: () => { const f = ui._ok; ui._ok = null; ui.show('play'); if (f) f(); },
    storyno: () => { sound.play('click'); sound.hush(); const f = ui._no; ui._no = null; ui.show('play'); if (f) f(); },
    passok: () => { sound.play('click'); ui.show('play'); },
    comicnext: () => { sound.play('click'); ui.comicNext(); },
    // повтор прыжка (этап 10.2): мир стоит, машина и поток ездят по записи
    replay: () => { const car = game.hero.car; if (G.state !== 'play' || !replay.offer || !car || game.time > replay.offer.until) return; if (replay.start(car, replay.offer.at)) { replay.apply(car, replay.cur); game.cam.x = car.x; game.cam.z = car.z; game.zoom = S.set.zoom * replay.zoomK(); ui.replayOffer(false); sound.play('click'); ui.show('replay'); } }, // повтор — сразу склейкой к началу разгона
    replayexit: () => { if (G.state !== 'replay') return; const car = game.hero.car; if (car) replay.stop(car); else replay.on = false; ui.show('play'); },
    buy: (d) => game.buy(d.id),
    opt: (k, v) => {
      if (k === 'quality') { S.set.quality = v; G.autoQ = null; applyQuality(); }
      else if (k === 'zoom') S.set.zoom = +v;
      else if (k === 'music') { S.set.music = +v; sound.setVol(S.set.music, S.set.sfx); }
      else if (k === 'sfx') { S.set.sfx = +v; sound.setVol(S.set.music, S.set.sfx); }
      else if (k === 'rain') { S.set.rain = !!v; game.weather.on = !!v; }
      else if (k === 'fps') { S.set.fps = !!v; if (!v) ui.setFps(null); }
    },
  };
  const back = (to) => { if (to === 'menu') ui.menu(hasSave() || !!G.started); else if (to === 'pause') showPause(); else ui.show('play'); };
  // метка на карте паузы (этап 11): щелчок или касание; рядом с меткой — убрать
  const mapTap = (e) => { if (G.state !== 'pause') return; const cv = ui.el('bigmap'), r = cv.getBoundingClientRect(); const w = mini.unproject((e.clientX - r.left) * cv.width / r.width, (e.clientY - r.top) * cv.height / r.height); if (!w) return;
    const wp = game.setWaypoint(w.x, w.z); sound.play('click'); mini.drawFull(cv, game.hero, game.blips(), game.time); ui.toast(wp ? 'Метка поставлена: стрелки поведут к ней, когда вы в машине' : 'Метка убрана', 2.2, 'good'); };
  const showPause = () => { ui.pause(S, game.legend(), game.police.stars, game.progress().P.total); const cv = ui.el('bigmap'); mini.drawFull(cv, game.hero, game.blips(), game.time); };
  const ui = new UI(root, H);
  ui.el('bigmap').addEventListener('pointerdown', mapTap); // метка на карте (этап 11)
  input.on = {
    enter: () => { if (G.state === 'play') game.enter(); else if (G.state === 'story') H.storyok(); else if (G.state === 'pass') H.passok(); else if (G.state === 'comic') H.comicnext(); else if (G.state === 'help') H.helpok(); },
    use: () => { if (G.state === 'play') game.use(); },
    pause: () => { if (G.state === 'play') H.pause(); else if (G.state === 'pause') H.resume(); else if (G.state === 'shop') H.shopclose(); else if (G.state === 'garage') H.gclose(); else if (G.state === 'set') H.back(); else if (G.state === 'help') H.helpok(); else if (G.state === 'story') H.storyno(); else if (G.state === 'comic') { sound.play('click'); ui.comicSkip(); } else if (G.state === 'replay') H.replayexit(); else if (G.state === 'stats') H.statsback(); },
    map: () => { if (G.state === 'play') H.pause(); else if (G.state === 'pause') H.resume(); },
    horn: () => { if (G.state === 'play') game.horn(); },
    mute: () => { const on = sound.toggleMusic(); ui.toast(on ? 'Музыка включена' : 'Музыка выключена', 1.4); },
    radio: () => { if (G.state === 'play' && game.hero.mode === 'car') { sound.nextTrack(); ui.toast('Радио: следующая песня', 1.4); } },
    next: () => { if (G.state === 'play') game.cycle(1); }, prev: () => { if (G.state === 'play') game.cycle(-1); },
    slot: () => { if (G.state === 'play') game.cycle(1, WORDER[input.slot - 1]); },
    cam: () => {},
    replay: () => H.replay(),
    retry: () => H.retry(),
  };
  input.bindMouse(canvas);
  input.bindTouch(ui.el('stickzone'), ui.el('stickknob'), ui.el('stickbase'), [[ui.el('tb-fire'), 'fire'], [ui.el('tb-brake'), 'brake'], [ui.el('tb-hand'), 'hand'], [ui.el('tb-enter'), 'enter', 'enter'], [ui.el('tb-use'), 'use', 'use'], [ui.el('tb-wpn'), 'next', 'next'], [ui.el('tb-horn'), 'horn', 'horn']]);
  if (coarse) { input.touch = true; ui.setTouch(true); }
  addEventListener('pointerdown', e => { if (e.pointerType === 'touch' && !ui.touch) { input.touch = true; ui.setTouch(true); if (mini) mini.resize(Math.round(150 * ui.hs)); } }, true);
  addEventListener('contextmenu', e => e.preventDefault());

  engine = new Engine(canvas);
  TEXQ.small = coarse || ['mid', 'low', 'min'].includes(S.set.quality);
  if (Q.get('q') && QL.includes(Q.get('q'))) S.set.quality = Q.get('q');
  const carIds = [...new Set(Object.values(CARS).map(c => c.model).filter(id => MODELS[id]))];
  const firstModels = loadModels(carIds);
  ui.loading(0.04, 'Смешиваем краски…'); await frame();
  try { const T = 'Solana Неон-Бэй 123'; await Promise.race([Promise.all([document.fonts.load('700 40px Oswald', T), document.fonts.load('400 40px Pacifico', T), document.fonts.load("800 20px 'Fira Sans'", T), document.fonts.load("italic 900 20px 'Fira Sans'", T)]), new Promise(r => setTimeout(r, 2500))]); } catch (e) { /* шрифты не обязательны */ }
  const W = await buildWorld(engine, async (k, text) => { ui.loading(k, text); await frame(); });
  world = W.world; const { signals, water } = W;
  carMaterials();
  ui.loading(0.82, 'Выпускаем прохожих…'); await frame();
  const people = new People(engine.scene, 540);
  ui.loading(0.88, 'Выгоняем машины из гаражей…'); await frame();
  await Promise.race([firstModels, new Promise(r => setTimeout(r, 9000))]); // медленная сеть — поедем на машинах из кода
  game = new Game({ engine, world, signals, water, people, ui, input, sound, S, saveFn: save });
  const replay = game.replay = new Replay();
  game.hall = new GarageHall(engine); // зал гаража «Палм Раш» (этап 4)
  if (Q.get('night') != null && Q.get('night') !== '') game.forceNight = clamp(+Q.get('night') || 0, 0, 1);
  if (Q.get('rain') != null && Q.get('rain') !== '') game.weather.force = clamp(+Q.get('rain') || 0, 0, 1);
  const sprops = new StreetProps(engine.scene); game.initWreck(sprops);
  const dress = new StreetProps(engine.scene, DRESS, 'dressProps'); // вазоны, мотороллеры, фрукты, доски (этап 6)
  const birds = game.birds = new Birds(engine.scene); // пеликаны, чайки, голуби (этап 6)
  mini = new Minimap(ui.el('minimap')); mini.resize(Math.round((ui.touch ? 150 : 176) * ui.hs));
  ui.loading(0.95, 'Рисуем карту…'); await frame();
  mini.bake();
  // модели зданий встают на места по мере загрузки — ближние к герою первыми; потом заново снимаются тени в углах
  const reAO = () => { clearTimeout(G.aoT); G.aoT = setTimeout(() => { W.reAO(); G.aoAt = performance.now(); }, Math.max(250, 4000 - (performance.now() - (G.aoAt || -1e9)))); };
  const h0 = game.hero, siteQ = [...world.sites].sort((a, b) => Math.hypot(a.x - h0.x, a.z - h0.z) - Math.hypot(b.x - h0.x, b.z - h0.z));
  const siteRun = async () => { for (let s; (s = siteQ.shift());) { const m = await loadModel(s.id); if (attachModel(world, s, m)) reAO(); } };
  const FOLK_HI = { 'pd-rico': 4, 'pd-mech': 4, 'pd-cashier': 4, 'pd-thug1': 8, 'pd-thug2': 8, 'pd-guard': 8, 'pd-teller': 4 }; // свои люди — с полной текстурой, их немного (громилы, охрана и кассир — этап 9)
  const folkLoad = Q.get('folk') === '0' ? Promise.resolve() : Promise.all([loadClips(), ...FOLK_IDS.map(id => FOLK_HI[id] ? loadFolk(id, false, FOLK_HI[id]) : loadFolk(id, TEXQ.small, 170))]).then(([ok, ...types]) => { if (ok) people.setFolk(types); }).catch(e => console.warn('люди-модели', e));
  const propLoad = (async () => { for (const p of PROPS3D) { try { attachProp(world, p, await loadModel(p.id)); } catch (e) { /* без модели — пусто */ } } })();
  const lateLoad = loadModels([...STREET_IDS, 'bt-yacht', 'bt-motor', 'bt-sail', ...BOAT_MODELS].filter(id => MODELS[id])).then(() => { try { game.boats.useModels(model); } catch (e) { console.warn('лодки', e); } try { game.fleet.useModels(model); } catch (e) { console.warn('катера', e); } try { if (sprops.useModels(model)) world.hideProps(); } catch (e) { console.warn('мелочи улиц', e); } });
  const bagLoad = MODELS['pp-bag'] ? loadModel('pp-bag').then(m => { try { people.setBag(m, propMat(m.tex)); } catch (e) { console.warn('сумка', e); } }).catch(() => {}) : Promise.resolve(); // сумка Рико через плечо (этап 9)
  const dressLoad = loadModels([...DRESS_IDS, ...HALL_MODELS, 'fa-gull', 'fa-gull-fly', 'fa-pelican', 'fa-pelican-fly'].filter(id => MODELS[id])).then(() => { try { dress.useModels(model); } catch (e) { console.warn('улица', e); } try { birds.useModels(model); } catch (e) { console.warn('птицы', e); } }).catch(() => {});
  G.all = Promise.all([siteRun(), siteRun(), siteRun(), folkLoad, propLoad, lateLoad, dressLoad, bagLoad]).then(() => { G.modelsDone = true; reAO(); });

  function applyQuality() {
    let q = S.set.quality; if (q === 'auto') q = G.autoQ || (coarse ? 'mid' : 'high');
    people.folkOk = q !== 'min'; people.folkShadow = q !== 'low';
    game.fx.q = q === 'min' ? 0.4 : q === 'low' ? 0.65 : 1; // на слабых устройствах обломков и осколков меньше
    if (engine.quality !== q) { engine.setQuality(q); if (G.nightInit) { world.setNight(engine.night); Car.prototype.setNight(engine.night); signals.setNight(engine.night); } }
  }
  applyQuality();
  engine.onPostLost = () => { if (G.nightInit) { world.setNight(engine.night); Car.prototype.setNight(engine.night); signals.setNight(engine.night); } console.warn('Обработка кадра выключена: видеокарта не поддерживает нужные буферы.'); };
  engine.post.fx.filter = 6; // цвета Неон-Бэй: тени в фиолетовое, света в розово-оранжевое
  LOD.off = true; LOD.iso = true;
  if (world.mats && world.mats.wet) world.mats.wet.visible = true;
  signals.faceCam(null);

  function start(fresh) {
    sound.start(); sound.setScene('foot'); G.started = true;
    if (fresh) reset(); else load();
    sound.setVol(S.set.music, S.set.sfx);
    game.restart(); ui.show('play');
    if (!S.set.seenHelp) { G.helpRet = 'play'; ui.help(input.touch); }
  }
  addEventListener('resize', () => { engine.resize(); ui.fitHud(); mini.resize(Math.round((ui.touch ? 150 : 176) * ui.hs)); });
  document.addEventListener('visibilitychange', () => { if (document.hidden && G.state === 'play') H.pause(); });

  function autoQ(now) {
    const A = G.aq || (G.aq = { last: now, list: [], skip: 0 });
    const dt = Math.min(0.05, (now - A.last) / 1000); A.last = now; if (dt <= 0) return;
    if (A.skip > 0) { A.skip--; return; }
    A.list.push(dt); if (A.list.length < AQ.frames) return;
    const avg = A.list.reduce((a, b) => a + b, 0) / A.list.length; A.list.length = 0; G.fpsAvg = Math.round(1 / avg);
    const i = QL.indexOf(engine.quality); if (avg > AQ.slow && i < QL.length - 1) { G.autoQ = QL[i + 1]; applyQuality(); A.skip = AQ.skip; }
  }
  const envHide = [];
  let last = performance.now();
  function loop(now) {
    requestAnimationFrame(loop);
    let dt = Math.min(0.05, (now - last) / 1000); last = now; if (dt <= 0) return;
    if (G.fixedDt) dt = G.fixedDt;
    if (G.hold) return; // для проверок: кадры не рисуются, игру ведёт sim()
    const st = G.state, live = st === 'play' || st === 'dead', h = game.hero, car = h.car;
    ui.tick(dt);
    const gdt = live ? game.warp(dt) : dt; // остановка кадра на ударе и замедление на трюке: игра идёт медленнее настоящего времени
    if (live) { const n = G.steps || 1; for (let i = 0; i < n; i++) game.step(gdt); } else if (st === 'menu') game.idle(dt);
    if (st === 'replay') { if (!car || !replay.step(dt, car)) H.replayexit(); else { const k = 1 - Math.exp(-dt * 6); game.cam.x += (car.x - game.cam.x) * k; game.cam.z += (car.z - game.cam.z) * k; game.zoom += (S.set.zoom * replay.zoomK() - game.zoom) * k; } }
    { const rt = st === 'play' && game.missions.canRetry(); ui.retryOffer(rt); ui.replayOffer(!rt && st === 'play' && !!car && !!replay.offer && game.time < replay.offer.until); }
    U.uTime.value = game.time;
    if (st === 'garage' && game.hall) { sound.ambient(game.night, 0, 'garage', 0); sound.space('hall'); game.hall.update(dt); game.hall.render(); window.__frames = (window.__frames || 0) + 1; return; } // зал гаража (этап 4): свой гул и отзвук (этап 5)
    sound.space('open');
    const ng = game.night, wx = game.weather, at = game.atmos;
    // звук: мотор, море, дождь
    if (st === 'play' && car) { sound.boat(0, 0, false); sound.engine(car.speed / car.P.vmax, input.abs ? input.abs.mag : (Math.abs(car.speed) < 1 || input.thr * car.vf > 0 ? Math.abs(input.thr) : 0), car.skid, true); }
    else if (st === 'play' && h.boat) { const b = h.boat; sound.boat(Math.min(1, b.speed / b.S.vmax * 1.1), input.abs ? input.abs.mag : Math.abs(input.thr), true); } // мотор катера (этап 8; своя запись — этап 9)
    else { sound.engine(0, 0, 0, false); sound.boat(0, 0, false); }
    if (st !== 'load') sound.tick();
    G.seaT = (G.seaT || 0) - dt;
    if (G.seaT <= 0) { G.seaT = 0.33; let w = 0; for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, cx = Math.cos(a), sz = Math.sin(a); if (surfaceR(h.x + cx * 15, h.z + sz * 15) === 'water') w += 1.5; if (surfaceR(h.x + cx * 30, h.z + sz * 30) === 'water') w += 1; } G.seaK = Math.min(1, w / 8); G.zone = zonesAt(h.x, h.z, G.zone || {}); }
    sound.ambient(ng, G.seaK || 0, 'city', wx.rain, G.zone);
    sound.wetRoad(st === 'play' && car ? wx.wet * clamp((car.speed - 2) / 11, 0, 1) : 0);
    // свет: время суток и дождь
    if (Math.abs(ng - engine.night) > 0.002 || !G.nightInit) { G.nightInit = true; engine.setNight(ng); world.setNight(ng); Car.prototype.setNight(ng); signals.setNight(ng); }
    if (engine.setWeather(wx.rain) || Math.abs(wx.wet - (G.wetShown || 0)) > 0.01) { G.wetShown = wx.wet; world.setNight(engine.night); }
    const rf = game.rainFx; rf.visible = wx.rain > 0.02; if (rf.visible) { const u = rf.material.uniforms; u.uAspect.value = engine.aspect; u.uLayers.value = engine.quality === 'min' ? 1 : engine.quality === 'low' ? 2 : 3; }
    U.uWetQ.value = engine.quality === 'min' || engine.quality === 'low' ? 0 : !(engine.post.on && engine.post.depthOk) ? 1 : engine.quality === 'high' ? 3 : 2;
    for (const e of wx.events) { if (e === 'thunder') { if (live) at.strike(null); } else if (st === 'play') ui.toast(e === 'start' ? 'Пошёл дождь: дорога скользкая' : 'Дождь кончился', 2.6); } wx.events.length = 0;
    for (const e of at.events) if (e.t === 'thunder' && live) sound.play('thunder', 0.3 + 0.7 * e.k, Math.random() * 1.4 - 0.7); at.events.length = 0;
    engine.setFlash(at.flash); engine.sky.bolt(at.bolt);
    { const F = engine.post.fx, n = engine.night; F.flash = at.flash; F.mist = at.mist; F.rays = at.rays; F.sun.copy(engine.sunDir);
      F.mistCol.setRGB(0.82 + (0.1 - 0.82) * n, 0.74 + (0.09 - 0.74) * n, 0.75 + (0.15 - 0.75) * n); F.rayCol.setRGB(0.98, 0.5, 0.36).multiplyScalar(0.34 * (1 - 0.6 * n)); }
    // камера
    const shx = game.shake > 0.003 ? (Math.sin(now * 0.071) + Math.sin(now * 0.113)) * game.shake * 0.5 : 0;
    engine.look(game.cam.x + shx + game.camK.x, game.cam.z + shx * 0.6 + game.camK.z, game.zoom, 0);
    sprops.update(game.cam.x, game.cam.z, SPR.iso / game.zoom + SPR.isoPad); dress.update(game.cam.x, game.cam.z, SPR.iso / game.zoom + SPR.isoPad);
    const play = st === 'play' || st === 'dead';
    game.dfx.update(play ? gdt : 0, car, engine, ng, play && !!car, wx.wet);
    game.fx.update(play ? gdt : 0, engine, ng);
    game.routeFx.update(st === 'pause' ? 0 : dt, play ? game.route : null, play && !!game.route, game.time);
    if (st !== 'pause') spinSites(world, dt, game.cam.x, game.cam.z);
    if (st === 'play' || st === 'dead' || st === 'story' || st === 'pass' || st === 'shop') game.hud(st === 'play' || st === 'dead' ? dt : 0, st === 'play' || st === 'dead' ? mini : null);
    ui.root.classList.toggle('driveby', !!car && h.armed && h.gun.gun === 1);
    people.draw(game.cam.x, game.cam.z, Math.hypot(engine.halfW, engine.halfH / Math.sin(CAM.pitch)) + 6);
    // отражения на машинах: панорама города вокруг героя — по грани за кадр
    envHide.length = 0; if (car) envHide.push(car.group); for (const t of people.types) envHide.push(t.mesh);
    engine.env.update(engine.scene, h.x, 1.05, h.z, envHide, engine.night, wx.rain, !!engine.sun.shadow.map || !engine.sun.castShadow);
    engine.render();
    window.__frames = (window.__frames || 0) + 1;
    { const F = G.fc || (G.fc = { t0: now, n: 0 }); F.n++; const el = now - F.t0; if (el >= 500) { G.fpsNow = el > 2000 ? 0 : Math.round(F.n * 1000 / el); F.t0 = now; F.n = 0; if (S.set.fps) ui.setFps(G.fpsNow, engine.quality, engine.scale); } }
    if (st === 'play' && S.set.quality === 'auto' && !G.fixedDt) autoQ(now); else if (G.aq) G.aq.last = now;
  }
  // для проверок: шаги игры без отрисовки
  const sim = (sec, dt = 1 / 30) => { const n = Math.round(sec / dt); for (let i = 0; i < n; i++) game.step(dt); return game.time; };
  window.__dbg = { G, H, game, engine, world, S, MAP, PLACES, U, people, ui, input, sound, sprops, dress, birds, mini, MODELS, THREE, W, sim, save, start, CARS, PROPS3D, STREET_IDS, FOLK_IDS, zonesAt, STORY, SIDE, RAMPS };
  ui.loading(1, 'Готово'); await frame();
  sound.setScene('menu');
  ui.menu(hasSave() || !!G.started);
  requestAnimationFrame(loop);
}
boot().catch(e => {
  console.error(e);
  const msg = String(e && e.message || e), el = document.getElementById('ld-text');
  if (el) el.textContent = /webgl/i.test(msg) ? 'Игра не запустилась: браузер не дал доступ к 3D-графике (WebGL). Включите аппаратное ускорение или откройте игру в другом браузере.' : 'Игра не запустилась: ' + msg;
  else document.body.insertAdjacentHTML('beforeend', '<pre style="position:fixed;top:0;left:0;right:0;margin:0;padding:12px;color:#fff;background:#a01040;z-index:99;white-space:pre-wrap">' + (e && e.stack || e) + '</pre>');
});
