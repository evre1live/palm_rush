// PALM RUSH — запуск: загрузка, меню, цикл кадра. Игра сама — в game.js.
import { FACE as FACADE } from './facade.js';
import { UNIT_STAT } from './units.js';
import { CITY_SETS, CITY_SPOTS, CITY_STAT } from './citydeco.js';
import { PACKS } from './packs.js';
import * as THREE from 'three';
import { swellAt, openAt, SWELL } from './water.js';
import { wallHit, WALLBEAM } from './wallbeam.js';
import { SHOP_WINS, SHOPGLASS } from './shopglass.js';
import { BACKWIN, BACKKIT, SIGN_SPOTS } from './buildings.js';
import { coneOf } from './grove.js';
import { gridY } from './north.js';
import { NSTAT, LETTERS, DOME, MAST, TUN, BULBS } from './northland.js';
import { Bench, BENCH, BENCH_NAMES, gpuName } from './bench.js';
import { Engine } from './engine.js';
import { U } from './gfx.js';
import { CAM, CAM_MODES, CAM_NAMES, VIEW } from './config.js';
import { CamView, CAMV } from './camview.js';
import { buildWorld } from './build.js';
import { People, CAST, castOf, randomLook, MELEE_HIT } from './people.js';
import { rng } from './geom.js';
import { loadModel, model, loadModels, MODELS, LOD, TEXQ, propMat } from './models.js';
import { FACE, blinkAt, mouthAt } from './face.js';
import { loadClips, loadFolk, FOLK_IDS, FOLK_HI, clips, sampleClip, KEYS } from './folk.js';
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
import { OCEAN, OCEAN_SET, OCEAN_IDS, OCEAN_SPOTS, OCEAN_STAT } from './ocean.js';
import { Birds } from './birds.js';
import { HALL_MODELS } from './halls.js';
import { SHOP_MODELS, SHOP_KIND } from './shops.js';
import { GOODS, lottoRoll } from './goods.js';
import { BOAT_MODELS } from './boats.js';
import { carMaterials } from './car.js';
import { Car } from './cars.js';
import { CARS } from './vehicles.js';
import { GarageHall } from './garage.js';
import { Sound, HEATM, BRIDGE } from './audio.js';
import { HEISTS, LINES, CREW, ASKS } from './heist.js';
import { ENTRY, WAVE } from './heists.js';
import { EYE } from './watch.js';
import { MAPS } from './heistmaps.js';
import { Input } from './input.js';
import { UI, LOAD_TIPS } from './ui.js';
import { Minimap } from './minimap.js';
import { Game, HEATG } from './game.js';
import { TUNE, anchors as tuneAnchors } from './tune.js';
import { WEAR_IDS } from './style.js';
import { S, load, save, reset, hasSave, exportCode, importCode, adopt } from './save.js';
import { WORDER, WEAPONS } from './combat.js';
import { NADE } from './nades.js';
import { TAC } from './tactics.js';
import { Replay } from './replay.js';
import { FIXED, assign, actName, keyLabel } from './keys.js';
import { Photo, PHOTO } from './photo.js';
import { pickLang, setLang, watch, LANG, loc, tr, untr, dict } from './lang.js';

const frame = () => new Promise(r => requestAnimationFrame(() => r()));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const QL = ['high', 'mid', 'low', 'min'];
const WHEEL = { hold: 0.28, slow: 0.25 }, WH = { t: 0, open: false, sel: -1, ax: 0, ay: 0 }; // колесо оружия (этап 14.3)
const CINEV = { eye: new THREE.Vector3(), target: new THREE.Vector3(), fov: 38 }; // камера сцены перед делом (этап 17)
const HM = { x: -3.9, z: 1.2, a: 1.87, q: new Float32Array(80), hip: new Float32Array(3), m: new THREE.Matrix4(), p: new THREE.Vector3(), r: new THREE.Quaternion(), s: new THREE.Vector3(), up: new THREE.Vector3(0, 1, 0), tint: [0x26242c, 0xff8a3c, 0x8a5a3c, 0x1a1414] }; // механик в зале (этап 16)
const AQ = { frames: 110, slow: 0.0275, skip: 50 }; // автоподбор графики: средний кадр за 110 кадров дольше 27,5 мс — уровнем ниже

async function boot() {
  const canvas = document.getElementById('game'), root = document.getElementById('ui');
  const G = { state: 'load', ret: 'menu' }, Q = new URLSearchParams(location.search);
  load(); setLang(pickLang(S.set.lang, Q.get('lang'))); // язык (этап 11.3) — до сборки города: вывески рисуются на нём
  const sound = new Sound(); sound.setVol(S.set.music, S.set.sfx); // звук качается после моделей машин (ниже): они нужнее к старту
  const coarse = matchMedia('(pointer: coarse)').matches;
  let game = null, engine = null, mini = null, world = null;
  const input = new Input(); input.enabled = false;
  const photo = new Photo(), _pe = new THREE.Vector3(), _pt = new THREE.Vector3(), _ps = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0); // фоторежим (этап 11.2)
  const H = {
    onShow: (name) => { G.state = name; if (input) input.enabled = name === 'play'; if (engine) engine.shadowDirty = true; },
    cont: () => start(false),
    new: (d) => { if (hasSave() && !G.sure) { G.sure = true; const b = ui.el('m-play'), t = b.textContent; b.textContent = 'Стереть прогресс и начать заново?'; setTimeout(() => { G.sure = false; b.textContent = t; }, 3500); sound.play('deny'); return; } G.sure = false; start(true); void d; },
    help: () => { G.helpRet = G.state; sound.play('click'); ui.help(input.touch); },
    helpok: () => { sound.play('click'); if (!S.set.seenHelp) { S.set.seenHelp = true; save(); } back(G.helpRet); },
    settings: () => { G.setRet = G.state; sound.play('click'); ui.settings(S, engine.quality, !!G.started); },
    // проверка скорости (этап 1): из настроек во время игры — по 10 с каждого вида камеры, потом строка для чата
    bench: () => { if (!G.started || bench.on) return; sound.play('click'); save(); input.unlock(); G.lockSkip = true; ui.show('play'); bench.start({ S, game, engine, input, G }); ui.benchShow(true); },
    benchstop: () => { if (!bench.on) return; bench.cancel(); ui.benchShow(false); sound.play('click'); ui.toast('Проверка отменена', 2); },
    benchcopy: () => { const line = bench.line; const ok = () => ui.benchMsg('Скопировано — вставьте в чат'); try { navigator.clipboard.writeText(line).then(ok, () => { ui.benchSelect(); try { document.execCommand('copy'); ok(); } catch (e) { ui.benchMsg('Выделите строку и скопируйте'); } }); } catch (e) { ui.benchSelect(); ui.benchMsg('Выделите строку и скопируйте'); } },
    benchshare: () => { try { navigator.share({ text: bench.line }).catch(() => {}); } catch (e) { /* нет */ } },
    benchclose: () => { sound.play('click'); showPause(); },
    back: () => { sound.play('click'); save(); back(G.setRet); },
    // свои клавиши (этап 11.2): экран «Клавиши» из настроек; щелчок по клавише — ждём новую (Esc — отмена), занятую — обмен
    lang: () => { sound.play('click'); H.opt('lang', LANG === 'en' ? 'ru' : 'en'); }, // кнопка языка в меню (этап 11.3)
    keys: () => { sound.play('click'); input.capture = null; ui.keys(input.map); },
    kback: () => { sound.play('click'); input.capture = null; save(); ui.settings(S, engine.quality); },
    kreset: () => { sound.play('click'); input.capture = null; S.set.keys = {}; const m = input.setKeys(null); ui.setKeys(m); save(); ui.keys(m, null, 'Все клавиши — как было'); },
    kset: (ds) => { const id = ds.k; if (!input.map[id]) return; sound.play('click'); ui.keys(input.map, id);
      input.capture = (code) => {
        if (code === 'Escape') { ui.keys(input.map); return; }
        if (FIXED.test(code)) { ui.keys(input.map, null, `«${keyLabel(code)}» не назначить: Esc, 1–9 и системные клавиши заняты`, true); return; }
        const r = assign(S.set.keys, id, code); S.set.keys = r.over; const m = input.setKeys(S.set.keys); ui.setKeys(m); save(); sound.play('click');
        ui.keys(m, null, `«${actName(id)}» — ${keyLabel(m[id])}` + (r.swapped ? `; «${actName(r.swapped)}» — теперь ${keyLabel(m[r.swapped])}` : ''));
      }; },
    pause: () => { if (G.state !== 'play' || game.hero.down) return; if (bench.on) { bench.cancel(); ui.benchShow(false); } sound.play('click'); sound.pause(true); sound.siren(0); showPause(); },
    resume: () => { if (G.state !== 'pause') return; sound.play('click'); sound.pause(false); ui.show('play'); if (S.set.cam === 'chase' && !input.touch) input.lock(); }, // от третьего лица — снова мышь у камеры (этап 13.2)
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
        if (G.xsure !== code) { G.xsure = code; m.className = 'xf-msg'; m.textContent = `В коде: сюжет ${Math.min(d.mission, 20)} из 20, ${'$' + Math.round(d.money).toLocaleString(loc()).replace(/\s/g, ' ')}. Нынешний прогресс заменится — нажмите «Загрузить» ещё раз`; return; }
        G.xsure = null; if (!adopt(d)) throw new Error('Не удалось записать сохранение');
        m.className = 'xf-msg'; m.textContent = 'Сохранение загружено'; if (G.started) setTimeout(() => start(false), 300); else setTimeout(() => ui.menu(true), 300);
      } catch (e) { m.className = 'xf-msg bad'; m.textContent = e.message || 'Код повреждён'; } },
    menu: () => { sound.play('click'); sound.pause(false); sound.engine(0, 0, 0, false); if (!game.police.stars && !game.missions.cur) { game.savePos(); game.save(); } sound.setScene('menu'); ui.menu(hasSave() || !!G.started); },
    shopclose: () => { sound.play('click'); ui.show('play'); },
    good: (d) => game.buyGood(d.id), arctap: () => { if (game.arcade) game.arcade.tap(); }, arcclose: () => game.closeArcade(), // прилавки и автомат (этап 29)
    gbuy: (ds) => game.garageBuy(ds.k, ds.id), gclose: () => { sound.play('click'); game.closeGarage(); },
    sbuy: (ds) => game.styleBuy(ds.k, ds.id), sclose: () => { sound.play('click'); game.closeStyle(); }, // бутик (этап 19)
    storyok: () => { const f = ui._ok; ui._ok = null; ui.show('play'); if (f) f(); },
    storyno: () => { sound.play('click'); sound.hush(); const f = ui._no; ui._no = null; ui.show('play'); if (f) f(); },
    passok: () => { sound.play('click'); ui.show('play'); },
    // большие налёты (этап 30): сцена, доска, разговор, делёж
    habort: () => { if (G.state !== 'pause') return; H.resume(); if (game.heists.abort()) ui.toast('Вы ушли. Вернуться можно с последней точки', 3); },
    scenenext: () => { if (G.state === 'scene') { sound.play('click', 0.6); game.scene.next(); } }, sceneskip: () => { if (G.state === 'scene') game.scene.skip(); },
    hpick: (d) => { if (G.state === 'board') game.heists.pick(d.k, d.v); }, htake: () => { if (G.state === 'board') game.heists.take(); }, hdrop: () => { if (G.state === 'board') { sound.play('click'); game.heists.drop(); } }, hclose: () => { if (G.state === 'board') { sound.play('click'); ui.show('play'); } },
    askpick: (d) => { if (G.state === 'play') game.heists.answer(+d.i); }, lootok: () => { if (G.state !== 'loot') return; sound.play('cash'); ui.show('play'); const f = ui._loot; ui._loot = null; if (f) f(); },
    comicnext: () => { sound.play('click'); ui.comicNext(); },
    // повтор прыжка (этап 10.2): мир стоит, машина и поток ездят по записи
    replay: () => { const car = game.hero.car; if (G.state !== 'play' || !replay.offer || !car || game.time > replay.offer.until) return; if (replay.start(car, replay.offer.at)) { replay.apply(car, replay.cur); game.cam.x = car.x; game.cam.z = car.z; game.zoom = S.set.zoom * replay.zoomK(); ui.replayOffer(false); sound.play('click'); ui.show('replay'); } }, // повтор — сразу склейкой к началу разгона
    replayexit: () => { if (G.state !== 'replay') return; const car = game.hero.car; if (car) replay.stop(car); else replay.on = false; ui.show('play'); },
    buy: (d) => game.buy(d.id),
    // фоторежим (этап 11.2): из паузы (или клавишей в игре); мир стоит, камера облетает героя; выход — назад на паузу
    photo: () => { if (G.state === 'play') H.pause(); if (G.state !== 'pause') return; const h = game.hero, t = photoTarget(); photo.start(t.a, S.time, !!(h.car || h.boat));
      engine.post.fx.filter = 0; U.uSeeD.value.w = 0; engine.setView('chase', 320); ui.photoHide(); ui.photoLabels(PHOTO.filters[0][0], PHOTO.times[0][0]); ui.photoHint(id => keyLabel(input.map[id])); sound.play('click'); ui.show('photo'); },
    photoExit: () => { if (G.state !== 'photo') return; S.time = photo.stop(); game.relight(); engine.post.fx.filter = 0; ui.photoHide(); engine.setView('iso'); if (game.camv) game.camv.mode = 'photo'; sound.play('click'); showPause(); },
    // вид камеры (этап 13): классика → следом → от третьего лица → сверху → классика
    cam: (to) => { if ((G.state !== 'play' && G.state !== 'pause') || bench.on) return; const i = CAM_MODES.indexOf(S.set.cam || 'iso'); S.set.cam = CAM_MODES.includes(to) ? to : CAM_MODES[(i + 1) % CAM_MODES.length]; save(); ui.camLabel(S.set.cam); sound.play('click');
      if (G.state === 'play') { const ch = S.set.cam === 'chase'; ui.toast(`Вид: ${CAM_NAMES[S.set.cam]}`, 1.6); if (ch && !input.touch) { input.lock(); ui.toast('Мышь поворачивает камеру · Esc — пауза', 3); } else if (ch && input.touch) ui.toast('Проведите пальцем по свободной части экрана — камера повернётся', 3); } }, // этап 13.2: от третьего лица мышь захватывается
    photoFilter: () => { if (G.state !== 'photo') return; const f = photo.nextFilter(); engine.post.fx.filter = f[1]; ui.photoLabels(f[0], PHOTO.times[photo.time][0]); sound.play('click'); },
    photoTime: () => { if (G.state !== 'photo') return; const t = photo.nextTime(); S.time = t[1] == null ? photo.time0 : t[1]; game.relight(); ui.photoLabels(PHOTO.filters[photo.filter][0], t[0]); sound.play('click'); },
    photoShot: () => { if (G.state === 'photo') { G.snap = true; sound.play('shutter', 1); } },
    photoShare: () => { const b = photo.blob; if (!b || !navigator.share) return; try { navigator.share({ files: [new File([b], 'palm-rush.png', { type: 'image/png' })], title: 'PALM RUSH' }).catch(() => {}); } catch (e) { /* не поделиться */ } },
    photoBack: () => { sound.play('click'); ui.photoHide(); },
    opt: (k, v) => {
      if (k === 'quality') { S.set.quality = v; G.autoQ = null; applyQuality(); }
      else if (k === 'zoom') S.set.zoom = +v;
      else if (k === 'cam') { if (CAM_MODES.includes(v)) { S.set.cam = v; ui.camLabel(v); } }
      else if (k === 'look') S.set.look = +v; // поворот камеры мышью и пальцем: чувствительность (этап 13.2)
      else if (k === 'music') { S.set.music = +v; sound.setVol(S.set.music, S.set.sfx); }
      else if (k === 'sfx') { S.set.sfx = +v; sound.setVol(S.set.music, S.set.sfx); }
      else if (k === 'rain') { S.set.rain = !!v; game.weather.on = !!v; }
      else if (k === 'fps') { S.set.fps = !!v; if (!v) ui.setFps(null); }
      else if (k === 'lang') { if (v !== LANG) { S.set.lang = v; if (G.started && !game.police.stars && !game.missions.cur) { game.savePos(); game.save(); } else save(); location.reload(); } } // язык (этап 11.3): с перезапуском
      else if (k === 'rumble') { S.set.rumble = !!v; if (v) game.rumble(0.5, 0.25, 160); } // отдача (этап 11.2): включили — коротко дрогнет
      else if (k === 'tbk' || k === 'tba' || k === 'tbl') { const tb = S.set.tb = { ...(S.set.tb || {}) }; if (k === 'tbl') tb.left = !!v; else tb[k === 'tbk' ? 'k' : 'a'] = +v; ui.applyPad(tb); input.padK = ui.padK; } // кнопки на телефоне (этап 11.2)
    },
  };
  const back = (to) => { if (to === 'menu') ui.menu(hasSave() || !!G.started); else if (to === 'pause') showPause(); else ui.show('play'); };
  // метка на карте паузы (этап 11): щелчок или касание; рядом с меткой — убрать
  const mapTap = (e) => { if (G.state !== 'pause') return; const cv = ui.el('bigmap'), r = cv.getBoundingClientRect(); if (mini.tab((e.clientX - r.left) * cv.width / r.width, (e.clientY - r.top) * cv.height / r.height)) { sound.play('click'); mini.drawFull(cv, game.mapHero(), game.blips(true), game.time); return; } const w = mini.unproject((e.clientX - r.left) * cv.width / r.width, (e.clientY - r.top) * cv.height / r.height); if (!w) return;
    const wp = game.setWaypoint(w.x, w.z); sound.play('click'); mini.drawFull(cv, game.mapHero(), game.blips(true), game.time); ui.toast(wp ? 'Метка поставлена: стрелки поведут к ней, когда вы в машине' : 'Метка убрана', 2.2, 'good'); };
  // цель фоторежима: машина или катер героя, иначе он сам (a — куда смотрит)
  const photoTarget = () => { const h = game.hero, v = h.car || h.boat; return v ? { x: v.x, z: v.z, y: (v.el || 0) + (v.air || 0), a: v.a, car: true } : { x: h.x, z: h.z, y: h.p.y || 0, a: h.a || 0, car: false }; };
  { const P = new Map(); let pd = 0; // фоторежим: тянуть — повернуть, два пальца — ближе и дальше, колесо — тоже
    addEventListener('pointerdown', (e) => { if (G.state !== 'photo' || (e.target.closest && e.target.closest('button,a,img'))) return; P.set(e.pointerId, [e.clientX, e.clientY]); if (P.size === 2) { const [a, b] = [...P.values()]; pd = Math.hypot(a[0] - b[0], a[1] - b[1]); } });
    addEventListener('pointermove', (e) => { if (G.state !== 'photo' || !P.has(e.pointerId)) return; const q = P.get(e.pointerId);
      if (P.size === 1) photo.drag((e.clientX - q[0]) / Math.max(1, innerWidth), (e.clientY - q[1]) / Math.max(1, innerHeight));
      P.set(e.pointerId, [e.clientX, e.clientY]); if (P.size === 2) { const [a, b] = [...P.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pd > 0 && d > 0) photo.zoom(pd / d); pd = d; } });
    const up = (e) => { P.delete(e.pointerId); pd = 0; }; addEventListener('pointerup', up); addEventListener('pointercancel', up);
    addEventListener('wheel', (e) => { if (G.state === 'photo') photo.zoom(e.deltaY > 0 ? 1.1 : 1 / 1.1); }, { passive: true }); }
  const showPause = () => { ui.inHeist = !!game.heists.run; ui.pause(S, game.legend(), game.police.stars, game.progress().P.total); const cv = ui.el('bigmap'); mini.drawFull(cv, game.mapHero(), game.blips(true), game.time); };
  const ui = new UI(root, H); watch(root); // английский: интерфейс переводится на лету (этап 11.3)
  ui.el('bigmap').addEventListener('pointerdown', mapTap); // метка на карте (этап 11)
  input.on = {
    enter: () => { if (G.state === 'play') game.enter(); else if (G.state === 'story') H.storyok(); else if (G.state === 'pass') H.passok(); else if (G.state === 'comic') H.comicnext(); else if (G.state === 'help') H.helpok(); else if (G.state === 'scene') H.scenenext(); else if (G.state === 'loot') H.lootok(); },
    use: () => { if (G.state === 'play') game.use(); else if (G.state === 'scene') H.scenenext(); },
    pause: () => { if (G.state === 'pause' && performance.now() - (G.unlockAt || -1e9) < 400) return; if (G.state === 'play') H.pause(); else if (G.state === 'pause') H.resume(); else if (G.state === 'scene') H.sceneskip(); else if (G.state === 'board') H.hclose(); else if (G.state === 'loot') H.lootok(); else if (G.state === 'shop') H.shopclose(); else if (G.state === 'arcade') H.arcclose(); else if (G.state === 'garage') H.gclose(); else if (G.state === 'style') H.sclose(); else if (G.state === 'set') H.back(); else if (G.state === 'keys') H.kback(); else if (G.state === 'help') H.helpok(); else if (G.state === 'story') H.storyno(); else if (G.state === 'comic') { sound.play('click'); ui.comicSkip(); } else if (G.state === 'replay') H.replayexit(); else if (G.state === 'stats') H.statsback(); else if (G.state === 'photo') { if (!ui.el('ph-prev').classList.contains('hide')) H.photoBack(); else H.photoExit(); } },
    map: () => { if (G.state === 'play') H.pause(); else if (G.state === 'pause') H.resume(); },
    horn: () => { if (G.state === 'play') game.horn(); },
    mute: () => { const on = sound.toggleMusic(); ui.toast(on ? 'Музыка включена' : 'Музыка выключена', 1.4); },
    radio: () => { if (G.state !== 'play') return; if (game.hero.mode === 'car') { sound.nextTrack(); ui.toast('Радио: следующая песня', 1.4); } else if (!bench.on) game.reloadKey(); }, // пешком — перезарядка (этап 25)
    throw: () => { if (G.state === 'play' && !bench.on) game.toss(); }, // граната или бутылка (этап 25)
    next: () => { if (G.state === 'play') { if (game.heists.askOn) game.heists.moveAsk(1); else game.cycle(1); } }, prev: () => { if (G.state === 'play') { if (game.heists.askOn) game.heists.moveAsk(-1); else game.cycle(-1); } },
    slot: () => { if (G.state === 'play' && game.heists.askOn) game.heists.answer(input.slot - 1); else if (G.state === 'play') game.cycle(1, WORDER[input.slot - 1]); },
    cam: () => H.cam(),
    dodge: () => { if (G.state === 'play' && !bench.on) game.dodge(); }, // перекат (этап 14)
    cover: () => { if (G.state === 'play' && !bench.on) game.toggleCover(); }, // укрытие (этап 14.3)
    jump: () => { if (G.state === 'play' && !bench.on) game.jumpKey(); }, // прыжок и перелезание (этап 24)
    replay: () => H.replay(),
    retry: () => H.retry(),
    photo: () => { if (G.state === 'photo') H.photoExit(); else H.photo(); }, // фоторежим (этап 11.2)
  };
  input.bindMouse(canvas);
  input.onLock = (on) => { ui.root.classList.toggle('mlock', on); if (!on) G.unlockAt = performance.now(); if (!on && !G.lockSkip && G.state === 'play') H.pause(); G.lockSkip = false; }; // отпустили мышь (Esc) — пауза (этап 13.2)
  const _lk = { dx: 0, dy: 0, t: 0 }, _xp = new THREE.Vector3();
  const bench = new Bench(); bench.onDone = (line) => { ui.benchShow(false); sound.pause(true); sound.siren(0); ui.benchResult(line); };
  input.bindTouch(ui.el('stickzone'), ui.el('stickknob'), ui.el('stickbase'), [[ui.el('tb-fire'), 'fire'], [ui.el('tb-brake'), 'brake'], [ui.el('tb-hand'), 'hand'], [ui.el('tb-enter'), 'enter', 'enter'], [ui.el('tb-use'), 'use', 'use'], [ui.el('tb-wpn'), 'next', 'next'], [ui.el('tb-horn'), 'horn', 'horn'], [ui.el('tb-dodge'), 'dodge', 'dodge'], [ui.el('tb-cover'), 'cover', 'cover'], [ui.el('tb-jump'), 'jump', 'jump'], [ui.el('tb-throw'), 'throw', 'throw']]);
  if (coarse) { input.touch = true; ui.setTouch(true); }
  input.setKeys(S.set.keys); ui.setKeys(input.map); ui.applyPad(S.set.tb); input.padK = ui.padK; // свои клавиши и кнопки телефона (этап 11.2)
  addEventListener('pointerdown', e => { if (e.pointerType === 'touch' && !ui.touch) { input.touch = true; ui.setTouch(true); if (mini) mini.resize(Math.round(150 * ui.hs)); } }, true);
  addEventListener('contextmenu', e => e.preventDefault());

  engine = new Engine(canvas);
  TEXQ.small = coarse || ['mid', 'low', 'min'].includes(S.set.quality);
  if (Q.get('q') && QL.includes(Q.get('q'))) S.set.quality = Q.get('q');
  const carIds = [...new Set([...Object.values(CARS).map(c => c.model), TUNE.wingModel].filter(id => MODELS[id]))]; // с машинами — и антикрыло тюнинга (этап 19)
  const firstModels = loadModels(carIds);
  ui.loading(0.04, 'Смешиваем краски…'); await frame();
  try { const T = 'Solana Неон-Бэй 123'; await Promise.race([Promise.all([document.fonts.load('700 40px Oswald', T), document.fonts.load('400 40px Pacifico', T), document.fonts.load("800 20px 'Fira Sans'", T), document.fonts.load("italic 900 20px 'Fira Sans'", T)]), new Promise(r => setTimeout(r, 2500))]); } catch (e) { /* шрифты не обязательны */ }
  const W = await buildWorld(engine, async (k, text) => { ui.loading(k, text); await frame(); });
  world = W.world; const { signals, water } = W;
  { // бутик одежды Рико (этап 19): лавка с вывеской «МОДА», ближайшая к отелю «Солана»
    const home = PLACES.find(p => p.id === 'home'), list = SIGN_SPOTS.filter(q => q.name === 'МОДА');
    if (home && list.length && !PLACES.some(p => p.id === 'cloth')) { const q = list.sort((a, b) => Math.hypot(a.x - home.x, a.z - home.z) - Math.hypot(b.x - home.x, b.z - home.z))[0]; PLACES.push({ id: 'cloth', kind: 'cloth', name: 'Бутик «Мода»', x: q.x, z: q.z, nx: q.nx, nz: q.nz }); }
  }
  carMaterials();
  ui.loading(0.82, 'Выпускаем прохожих…'); await frame();
  const people = new People(engine.scene, 760);
  ui.loading(0.88, 'Выгоняем машины из гаражей…'); await frame();
  await Promise.race([firstModels, new Promise(r => setTimeout(r, 9000))]); // медленная сеть — поедем на машинах из кода
  sound.load(); // звуки (около 4 МБ к старту) — после моделей машин, чтобы не делить с ними сеть (0.22.5)
  game = new Game({ engine, world, signals, water, people, ui, input, sound, S, saveFn: save }); ui.magOf = (id) => game.hero.magOf(S, id); // сколько в магазине (этап 25)
  const replay = game.replay = new Replay();
  const camv = game.camv = new CamView(engine, world, game.traffic, signals); // виды камеры (этап 13)
  game.hall = new GarageHall(engine); // зал гаража «Палм Раш» (этап 4)
  if (Q.get('night') != null && Q.get('night') !== '') game.forceNight = clamp(+Q.get('night') || 0, 0, 1);
  if (Q.get('rain') != null && Q.get('rain') !== '') game.weather.force = clamp(+Q.get('rain') || 0, 0, 1);
  const sprops = new StreetProps(engine.scene); game.initWreck(sprops);
  const ocean = new StreetProps(engine.scene, OCEAN_SET, 'oceanProps'), cityProps = Object.entries(CITY_SETS).map(([p, t]) => new StreetProps(engine.scene, t, 'cityProps:' + p)); /* этап 28: cityProps — предметы районов, по набору на район; предметы показательной улицы (этап 23) */ const dress = new StreetProps(engine.scene, DRESS, 'dressProps'); // вазоны, мотороллеры, фрукты, доски (этап 6)
  game.knock.addProps(dress); for (const p of cityProps) game.knock.addProps(p); // с этапа 12 вазоны и мотороллеры тоже сбиваются
  const birds = game.birds = new Birds(engine.scene); // пеликаны, чайки, голуби (этап 6)
  mini = new Minimap(ui.el('minimap')); mini.resize(Math.round((ui.touch ? 150 : 176) * ui.hs));
  ui.loading(0.95, 'Рисуем карту…'); await frame();
  mini.bake();
  // модели зданий встают на места по мере загрузки — ближние к герою первыми; потом заново снимаются тени в углах
  const reAO = () => { clearTimeout(G.aoT); G.aoT = setTimeout(() => { W.reAO(); G.aoAt = performance.now(); }, Math.max(250, 4000 - (performance.now() - (G.aoAt || -1e9)))); };
  const h0 = game.hero, siteQ = [...world.sites].sort((a, b) => Math.hypot(a.x - h0.x, a.z - h0.z) - Math.hypot(b.x - h0.x, b.z - h0.z));
  const siteRun = async () => { await folkFirst; for (let s; (s = siteQ.shift());) { const m = await loadModel(s.id); if (attachModel(world, s, m)) reAO(); } };
  const folkLoad = Q.get('folk') === '0' ? Promise.resolve() : Promise.all([loadClips(), ...FOLK_IDS.map(id => FOLK_HI[id] ? loadFolk(id, false, FOLK_HI[id]) : loadFolk(id, TEXQ.small, 170))]).then(([ok, ...types]) => { if (ok) people.setFolk(types); }).catch(e => console.warn('люди-модели', e));
  // люди-модели — первыми после машин: они у камеры везде; дома, предметы, улица и катера — следом (или через 6 с), чтобы не делить с людьми сеть (0.22.5)
  const folkFirst = Promise.race([folkLoad, new Promise(r => setTimeout(r, 6000))]);
  const propLoad = (async () => { await folkFirst; for (const p of PROPS3D) { try { attachProp(world, p, await loadModel(p.id)); } catch (e) { /* без модели — пусто */ } } })();
  const lateLoad = folkFirst.then(() => loadModels([...STREET_IDS, 'bt-yacht', 'bt-motor', 'bt-sail', ...BOAT_MODELS].filter(id => MODELS[id]))).then(() => { try { game.boats.useModels(model); game.boats.crew(people); } catch (e) { console.warn('лодки', e); } try { game.fleet.useModels(model); } catch (e) { console.warn('катера', e); } try { if (sprops.useModels(model)) world.hideProps(); } catch (e) { console.warn('мелочи улиц', e); } });
  const gunLoad = folkFirst.then(() => loadModels(['wp-pistol', 'wp-smg', 'wp-shotgun', 'wp-rifle', 'wp-sniper'].filter(id => MODELS[id]))).then(() => { try { people.setWeapons({ pistol: model('wp-pistol'), smg: model('wp-smg'), shotgun: model('wp-shotgun'), rifle: model('wp-rifle'), sniper: model('wp-sniper') }); } catch (e) { console.warn('оружие', e); } }).catch(() => {}); // оружие в руках — модели Tripo (этап 24)
  const bagLoad = MODELS['pp-bag'] ? loadModel('pp-bag').then(m => { try { people.setBag(m, propMat(m.tex)); } catch (e) { console.warn('сумка', e); } }).catch(() => {}) : Promise.resolve(); // сумка Рико через плечо (этап 9)
  const dressLoad = folkFirst.then(() => loadModels([...DRESS_IDS, ...OCEAN_IDS, ...HALL_MODELS, ...WEAR_IDS, 'fa-gull', 'fa-gull-fly', 'fa-pelican', 'fa-pelican-fly'].filter(id => MODELS[id]))).then(() => { try { dress.useModels(model); } catch (e) { console.warn('улица', e); } try { ocean.useModels(model); } catch (e) { console.warn('Оушен-драйв', e); } try { people.useWear(model); } catch (e) { console.warn('шляпы', e); } try { birds.useModels(model); } catch (e) { console.warn('птицы', e); } }).catch(() => {});
  // модели машин не успели к старту — придут позже, и машины из кода на улицах сменятся моделями прямо в игре (0.22.5)
  firstModels.then(() => { try { const n = game.upgradeCars(); if (n) console.info('Модели машин пришли после старта — машин заменено: ' + n); G.carsUp = (G.carsUp || 0) + n; } catch (e) { console.warn('машины-модели', e); } });
  // предметы районов (этап 28): наборы по районам, ближний к герою — первым; не пришёл один — остальные на местах
  const cityLoad = dressLoad.then(async () => { const h = game.hero, dist = (p) => Math.min(...Object.values(p.table).flatMap(t => t.list()).map(q => Math.hypot(q.x - h.x, q.z - h.z)), 1e9); for (const p of cityProps.map(p => [dist(p), p]).sort((a, b) => a[0] - b[0]).map(q => q[1])) { await loadModels(Object.values(p.table).map(t => t.model)); try { p.useModels(model); } catch (e) { console.warn('предметы района ' + p.group.name, e); } } }).catch(() => {});
  // обстановка магазинов (этап 29): своим набором, последней; у двери лавки — сразу
  const shopIds = [...new Set([...SHOP_MODELS, 'pr-guitar'])].filter(id => MODELS[id]); game.shops.need = () => { game.shops.need = null; loadModels(shopIds); }; const shopLoad = cityLoad.then(() => { game.shops.need = null; return loadModels(shopIds); });
  G.all = Promise.all([shopLoad, siteRun(), siteRun(), siteRun(), folkLoad, propLoad, lateLoad, dressLoad, cityLoad, bagLoad, gunLoad]).then(() => { G.modelsT = performance.now(); G.modelsDone = true; reAO(); });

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
    sound.walk = !!S.walkman; if (sound.walk) sound.setScene('foot'); // плеер из магазина пластинок (этап 29)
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
  // поворот камеры мышью и пальцем (этап 13.2): мышь захвачена только от третьего лица в игре; палец — в видах «следом» и «от третьего лица»
  // колесо оружия (этап 14.3): смену оружия (Q, Tab, «Оружие», LB/RB) держат дольше WHEEL.hold — колесо, время идёт вчетверо
  // медленнее; мышью, стиком или клавишами — к оружию; отпустили — оно в руке (если есть)
  function wheelTick(dt, st) {
    const h = game.hero, can = st === 'play' && h.mode === 'foot' && !h.swim && !h.down && !bench.on;
    if (!(input.wheelHold && can)) { if (WH.open) wheelClose(can); WH.t = 0; return; }
    WH.t += dt;
    if (!WH.open) { if (WH.t < WHEEL.hold) return; WH.open = true; WH.ax = WH.ay = 0; WH.sel = WORDER.indexOf(h.weapon); game.wheelOpen = true; ui.wheel(true, S, WH.sel); sound.play('click'); }
    let dx = 0, dy = 0;
    if (input.locked) { WH.ax += input.look.dx; WH.ay += input.look.dy; input.look.dx = input.look.dy = 0; const l = Math.hypot(WH.ax, WH.ay); if (l > 80) { WH.ax *= 80 / l; WH.ay *= 80 / l; } if (l > 20) { dx = WH.ax; dy = WH.ay; } }
    else if (input.mouse.used && !input.touch) { dx = input.mouse.x - innerWidth / 2; dy = input.mouse.y - innerHeight / 2; if (Math.hypot(dx, dy) < 40) dx = dy = 0; }
    if (Math.hypot(input.sx || 0, input.sy || 0) > 0.4) { dx = input.sx; dy = -input.sy; }
    if (dx || dy) { const i = ((Math.round(Math.atan2(dx, -dy) / (Math.PI * 2 / WORDER.length)) % WORDER.length) + WORDER.length) % WORDER.length; if (i !== WH.sel) { WH.sel = i; ui.wheel(true, S, i); sound.play('click', 0.35); } }
  }
  function wheelClose(pick) { WH.open = false; game.wheelOpen = false; ui.wheel(false); if (pick && WH.sel >= 0 && WORDER[WH.sel] !== game.hero.weapon) game.cycle(1, WORDER[WH.sel]); }
  function camLook(st) {
    input.syncLock(); const L = input.takeLook(_lk); camv.locked = input.locked; if (st === 'play') camv.look(L.dx, L.dy, (S.set.look || 1) * (camv.mode === 'chase' ? camv.fovK : 1)); ui.scope(st === 'play' && camv.mode === 'chase' && camv.scope);
    input.lockWant = st === 'play' && camv.mode === 'chase' && !input.touch && !bench.on; input.lookOn = st === 'play' && (camv.mode === 'chase' || camv.mode === 'follow');
    if (input.locked && !input.lockWant) { G.lockSkip = true; input.unlock(); }
  }
  // прицел в середине экрана — от третьего лица с огнестрельным; навели на цель — прицел на ней (после того, как камера встала)
  function camXhair(st) {
    const h = game.hero, xh = st === 'play' && camv.mode === 'chase' && h.armed && !h.gun.melee && !h.down && h.mode !== 'boat', t = xh ? game.aimT : null, pk = xh ? game.aimPick : null;
    ui.root.classList.toggle('xh', xh); ui.root.classList.toggle('unl', input.lockWant && !input.locked);
    ui.xhair(t ? (_xp.set(t.x, MAP.groundY(t.x, t.z) + 1.05, t.z).project(engine.camera), _xp) : null, camv.kick, !!pk && (pk.kind === 'ped' || pk.kind === 'cop' || pk.kind === 'foe' || pk.kind === 'heli')); // отдача раздувает прицел, над целью он красный (этап 14)
  }
  // механик в зале гаража (этап 16): та же модель, что у ворот гаража, на время зала переходит в его сцену и стоит у машины
  function hallMech(on) {
    const T = people.byCast && people.byCast.mech; if (!T) return;
    if (!on) { if (T.mesh.parent !== people.scene) people.scene.add(T.mesh); return; }
    const H = game.hall; if (T.mesh.parent !== H.scene) H.scene.add(T.mesh);
    const C = clips.list.fold || clips.list.relax; if (!C) return;
    sampleClip(C, (performance.now() / 1000 * 0.8) % C.dur, HM.q, HM.hip);
    HM.m.compose(HM.p.set(HM.x, 0.02, HM.z), HM.r.setFromAxisAngle(HM.up, HM.a), HM.s.setScalar(T.h));
    T.begin(); T.put(HM.q, HM.hip, HM.m, HM.tint); T.end();
  }
  function loop(now) {
    requestAnimationFrame(loop);
    let dt = Math.min(0.05, (now - last) / 1000); last = now; if (dt <= 0) return;
    if (G.fixedDt) dt = G.fixedDt;
    if (G.hold) return; // для проверок: кадры не рисуются, игру ведёт sim()
    // заставка по ссылке ?intro (0.23.0) закрывает экран целиком: под ней игра рисует кадр в секунду, а не каждый
    if (document.documentElement.classList.contains('pr-intro')) { if (now - (G.introT || 0) < 1000) return; G.introT = now; }
    const st = G.state, live = st === 'play' || st === 'dead', h = game.hero, car = h.car;
    ui.tick(dt);
    const gdt = live ? game.warp(dt) : dt; // остановка кадра на ударе и замедление на трюке: игра идёт медленнее настоящего времени
    if (live) { const n = G.steps || 1; for (let i = 0; i < n; i++) game.step(gdt); } else if (st === 'menu') game.idle(dt);
    sound.tense(live || st === 'scene' || st === 'board' ? game.heists.mood : 0); // тема налётов (этап 30)
    if (!live) sound.heat(0, 'off'); // меню, сцена, гараж — музыка погони уходит (этап 18)
    if (st === 'replay') { if (!car || !replay.step(dt, car)) H.replayexit(); else { const k = 1 - Math.exp(-dt * 6); game.cam.x += (car.x - game.cam.x) * k; game.cam.z += (car.z - game.cam.z) * k; game.zoom += (S.set.zoom * replay.zoomK() - game.zoom) * k; } }
    { const rt = st === 'play' && game.missions.canRetry(); ui.retryOffer(rt); ui.replayOffer(!rt && st === 'play' && !!car && !!replay.offer && game.time < replay.offer.until); }
    U.uTime.value = game.time;
    if (st === 'garage' && game.hall) { sound.ambient(game.night, 0, 'garage', 0); sound.space('hall'); game.hall.update(dt); hallMech(true); game.hall.render(); window.__frames = (window.__frames || 0) + 1; return; } // зал гаража (этап 4): свой гул и отзвук (этап 5)
    hallMech(false); // механик вернулся к воротам гаража (этап 16)
    sound.space(game.inside.cur ? 'hall' : st === 'play' && game.underBridge() ? 'bridge' : 'open'); // под мостом звук глуше (этап 18)
    const ng = game.night, wx = game.weather, at = game.atmos;
    // звук: мотор, море, дождь
    sound.wind(st === 'play' && !game.hero.down ? (car ? Math.max(0, (car.speed - 9) / 19) ** 1.4 : game.hero.boat ? Math.max(0, (game.hero.boat.speed - 9) / 18) ** 1.4 * 0.8 : 0) : 0); // ветер на скорости (этап 26)
    if (st === 'play' && car) { sound.boat(0, 0, false); sound.engine(car.speed / car.P.vmax, input.abs ? input.abs.mag : (Math.abs(car.speed) < 1 || input.thr * car.vf > 0 ? Math.abs(input.thr) : 0), car.skid, true); }
    else if (st === 'play' && h.boat) { const b = h.boat; sound.boat(Math.min(1, b.speed / b.S.vmax * 1.1), input.abs ? input.abs.mag : Math.abs(input.thr), true); } // мотор катера (этап 8; своя запись — этап 9)
    else { sound.engine(0, 0, 0, false); sound.boat(0, 0, false); }
    if (st !== 'load') sound.tick();
    G.seaT = (G.seaT || 0) - dt;
    if (G.seaT <= 0) { G.seaT = 0.33; let w = 0; for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, cx = Math.cos(a), sz = Math.sin(a); if (surfaceR(h.x + cx * 15, h.z + sz * 15) === 'water') w += 1.5; if (surfaceR(h.x + cx * 30, h.z + sz * 30) === 'water') w += 1; } G.seaK = Math.min(1, w / 8); G.zone = zonesAt(h.x, h.z, G.zone || {}); if (game.inside.cur) { G.seaK = game.inside.cur.o.sea ? 0.7 : 0; for (const k in G.zone) G.zone[k] = 0; } }
    sound.ambient(ng, G.seaK || 0, game.inside.cur && !game.inside.cur.o.sea ? 'shop' : 'city', wx.rain, G.zone);
    sound.wetRoad(st === 'play' && car ? wx.wet * clamp((car.speed - 2) / 11, 0, 1) : 0);
    // свет: время суток и дождь
    if (Math.abs(ng - engine.night) > 0.002 || !G.nightInit) { G.nightInit = true; engine.setNight(ng); world.setNight(ng); Car.prototype.setNight(ng); signals.setNight(ng); }
    if (engine.setWeather(wx.rain) || Math.abs(wx.wet - (G.wetShown || 0)) > 0.01) { G.wetShown = wx.wet; world.setNight(engine.night); }
    const rf = game.rainFx; rf.visible = wx.rain > 0.02 && !(game.inside.cur && !(game.inside.cur.o.sea && (game.inside.roomAt(h.x, h.z) || {}).open)); if (rf.visible) { const u = rf.material.uniforms; u.uAspect.value = engine.aspect; u.uLayers.value = engine.quality === 'min' ? 1 : engine.quality === 'low' ? 2 : 3; }
    U.uWetQ.value = game.inside.cur || engine.quality === 'min' || engine.quality === 'low' ? 0 : !(engine.post.on && engine.post.depthOk) ? 1 : engine.quality === 'high' ? 3 : 2;
    for (const e of wx.events) { if (e === 'thunder') { if (live) at.strike(null); } else if (st === 'play') ui.toast(e === 'start' ? 'Пошёл дождь: дорога скользкая' : 'Дождь кончился', 2.6); } wx.events.length = 0;
    for (const e of at.events) if (e.t === 'thunder' && live) sound.play('thunder', 0.3 + 0.7 * e.k, Math.random() * 1.4 - 0.7); at.events.length = 0;
    engine.dim = game.inside.cur ? game.inside.dark : 0; engine.setFlash(at.flash); engine.sky.bolt(at.bolt);
    engine.post.rush = st === 'play' && camv.mode === 'chase' && game.hero.mode === 'car' && engine.quality !== 'min' && engine.quality !== 'low' ? Math.max(0, Math.min(1, (game.hero.car.speed - 13) / 15)) : 0; // смаз по краям на скорости (этап 26)
    { const F = engine.post.fx, n = engine.night; F.flash = at.flash; F.mist = at.mist; F.rays = at.rays; F.sun.copy(engine.sunDir);
      F.mistCol.setRGB(0.82 + (0.1 - 0.82) * n, 0.74 + (0.09 - 0.74) * n, 0.75 + (0.15 - 0.75) * n); F.rayCol.setRGB(0.98, 0.5, 0.36).multiplyScalar(0.34 * (1 - 0.6 * n)); }
    // камера
    const shx = game.shake > 0.003 ? (Math.sin(now * 0.071) + Math.sin(now * 0.113)) * game.shake * 0.5 : 0;
    if (st === 'story' && game.cine) game.cineTick(dt); else if (game.cine && st !== 'story' && st !== 'comic') game.cineEnd(); // сцена перед делом (этап 17)
    if (st === 'style' && game.styleOn) game.people.update(dt); else if (game.styleOn && st !== 'style') game.styleOn = null; // бутик (этап 19): Рико перед камерой
    if (st === 'scene') { if (game.scene.on) game.scene.tick(dt); else ui.show('play'); } // сцена с речью (этап 30)
    const ct = st === 'scene' && game.scene.on ? game.scene.cam(CINEV) : st === 'story' && game.cine ? game.cineCam(CINEV) : st === 'style' && game.styleOn ? game.styleCam(CINEV) : null;
    const pt = st === 'photo' ? photoTarget() : ct ? { x: game.hero.x, z: game.hero.z } : null; // фоторежим (этап 11.2): камера с перспективой облетает героя
    if (pt && !ct) { const kd = dt * 0.35; if (input.held('left')) photo.drag(-kd, 0); if (input.held('right')) photo.drag(kd, 0); if (input.held('up')) photo.drag(0, kd * 0.6); if (input.held('down')) photo.drag(0, -kd * 0.6);
      photo.eye(pt, _pe, _pt); _ps.set(_pt.x, 0, _pt.z); engine.lookPersp(_pe, _pt, _up, photo.fov, _ps, 90); }
    if (ct) { if (engine.mode !== 'chase') { engine.setView('chase', 220); camv.mode = 'cine'; } _ps.set(ct.target.x, 0, ct.target.z); engine.lookPersp(ct.eye, ct.target, _up, ct.fov, _ps, 60); }
    wheelTick(dt, st); camLook(st);
    if (pt) { const T = U.uTpH.value, H = game.hero, Q = st === 'scene' ? game.scene.face : null; if (Q) T.set(Q.x, (Q.y || 0) + 1.2, Q.z, 1); else T.set(H.x, (H.p.y || 0) + 1.2, H.z, ct && st !== 'scene' ? 1 : 0); /* сцена этапа 30: тает то, что между камерой и говорящим, а не Рико */ U.uTpN.value.set(0, H.p.y || 0, 0.7, 1.2); U.uTpM.value = 0.6; } // сцена перед делом: ствол или столб перед Рико тает; фоторежим — всё как есть
    const cv = pt ? null : camv.aim(st, game, shx, dt); // виды камеры (этап 13): классика, следом, от третьего лица, сверху
    camXhair(st);
    const vx = pt ? pt.x : cv.x, vz = pt ? pt.z : cv.z, vr = pt ? 70 : cv.r;
    sprops.update(vx, vz, vr, cv && cv.cone); dress.update(vx, vz, vr, cv && cv.cone); ocean.update(vx, vz, vr, cv && cv.cone); for (const p of cityProps) p.update(vx, vz, vr, cv && cv.cone); { const gc = pt ? coneOf(engine.camera) : cv.cone; world.grove.update(vx, vz, vr, gc, engine.persp.far); world.units.update(vx, vz, vr, gc, engine.persp.far); } // в виде от третьего лица — только перед камерой (этап 13)
    const play = st === 'play' || st === 'dead';
    game.dfx.update(play ? gdt : 0, car, engine, ng, play && !!car, wx.wet);
    game.fx.update(play ? gdt : 0, engine, ng);
    game.routeFx.update(st === 'pause' ? 0 : dt, play ? game.route : null, play && !!game.route, game.time);
    if (st !== 'pause' && st !== 'photo') spinSites(world, dt, game.cam.x, game.cam.z);
    if (st === 'play' || st === 'dead' || st === 'story' || st === 'pass' || st === 'shop' || st === 'scene') game.hud(st === 'play' || st === 'dead' ? dt : 0, st === 'play' || st === 'dead' ? mini : null);
    ui.root.classList.toggle('driveby', !!car && h.armed && h.gun.gun === 1);
    people.draw(vx, vz, pt ? 80 : cv.pr);
    // отражения на машинах: панорама города вокруг героя — по грани за кадр
    envHide.length = 0; if (car) envHide.push(car.group); for (const t of people.types) envHide.push(t.mesh);
    engine.env.update(engine.scene, h.x, 1.05, h.z, envHide, engine.night, wx.rain, !!engine.sun.shadow.map || !engine.sun.castShadow);
    engine.render();
    if (bench.on) { bench.frame(now); if (bench.on) ui.benchTick(BENCH_NAMES[bench.view], bench.i + 1, BENCH.views.length, bench.left); }
    if (G.snap) { G.snap = false; try { canvas.toBlob((b) => { if (!b) return; photo.blob = b; photo.shots++; S.stats.photos = (S.stats.photos || 0) + 1; if (photo.url) URL.revokeObjectURL(photo.url); photo.url = URL.createObjectURL(b);
      let share = false; try { share = !!(navigator.canShare && navigator.canShare({ files: [new File([b], 'palm-rush.png', { type: 'image/png' })] })); } catch (e) { /* нет */ } ui.photoPreview(photo.url, share); }, 'image/png'); } catch (e) { G.snapErr = String(e); } } // снимок — сразу после кадра
    window.__frames = (window.__frames || 0) + 1;
    { const F = G.fc || (G.fc = { t0: now, n: 0 }); F.n++; const el = now - F.t0; if (el >= 500) { G.fpsNow = el > 2000 ? 0 : Math.round(F.n * 1000 / el); F.t0 = now; F.n = 0; if (S.set.fps) ui.setFps(G.fpsNow, engine.quality, engine.scale); } }
    if (st === 'play' && S.set.quality === 'auto' && !G.fixedDt && !bench.on) autoQ(now); else if (G.aq) G.aq.last = now;
  }
  // для проверок: шаги игры без отрисовки
  const sim = (sec, dt = 1 / 30) => { const n = Math.round(sec / dt); for (let i = 0; i < n; i++) game.step(dt); return game.time; };
  window.__dbg = { HEIST: { HEISTS, ENTRY, WAVE, EYE, LINES, CREW, ASKS, MAPS }, SHOP_KIND, GOODS: { GOODS, lottoRoll }, FACADE: { FACE: FACADE, UNIT_STAT, CITY_SPOTS, CITY_STAT, cityProps }, PACK: { PACKS, model, small: TEXQ, dressLoad, cityLoad, shopLoad, ids: [...DRESS_IDS, ...OCEAN_IDS, ...HALL_MODELS, ...WEAR_IDS, 'fa-gull', 'fa-gull-fly', 'fa-pelican', 'fa-pelican-fly'] }, NORTHLAND: { gridY: (x, z) => gridY(MAP.NORTH.H, x, z), NSTAT, LETTERS, DOME, MAST, TUN, BULBS }, NADE, TAC, WEAPONS, WORDER, keyFixed: (k) => FIXED.test(k), CLIPS: clips.list, FACE: { FACE, blinkAt, mouthAt }, OCEAN: { OCEAN, OCEAN_SPOTS, OCEAN_STAT, ocean, ch: world.lod }, G, H, game, engine, world, S, MAP, PLACES, U, WATER: { swellAt, openAt, SWELL }, WALL: { wallHit, WALLBEAM }, SHOP: { SHOP_WINS, SHOPGLASS }, CAMVIEW: { VIEW, CAMV, CAM_MODES, camLook, camXhair, BACKWIN, BACKKIT }, WHEEL: { WHEEL, WH, wheelTick }, HEAT: { HEATM, HEATG, BRIDGE }, TUNEA: (c) => tuneAnchors(model(c.model)), FOLKP: { CAST, castOf, randomLook, rng, KEYS }, MELEE_HIT, DRESS, BENCH: { bench, BENCH, gpuName }, LOAD_TIPS, people, ui, input, sound, sprops, dress, birds, mini, MODELS, THREE, W, sim, save, start, CARS, PROPS3D, STREET_IDS, FOLK_IDS, zonesAt, STORY, SIDE, RAMPS, photo, PHOTO, lang: { tr, untr, dict, set: setLang, watch, pickLang, get LANG() { return LANG; } } };
  ui.loading(1, 'Готово'); await frame(); G.loadT = performance.now(); // для проверки скорости (этап 1): от начала загрузки страницы до меню
  sound.setScene('menu');
  ui.menu(hasSave() || !!G.started);
  try { if (window.PR_INTRO) window.PR_INTRO.ready(); } catch (e) { /* заставка по ссылке ?intro (0.23.0): игра готова — можно в меню */ }
  requestAnimationFrame(loop);
}
boot().catch(e => {
  console.error(e); try { if (window.PR_INTRO) window.PR_INTRO.fail(); } catch (e2) { /* заставку — прочь: пусть видно ошибку */ }
  const msg = String(e && e.message || e), el = document.getElementById('ld-text');
  if (el) el.textContent = /webgl/i.test(msg) ? 'Игра не запустилась: браузер не дал доступ к 3D-графике (WebGL). Включите аппаратное ускорение или откройте игру в другом браузере.' : 'Игра не запустилась: ' + msg;
  else document.body.insertAdjacentHTML('beforeend', '<pre style="position:fixed;top:0;left:0;right:0;margin:0;padding:12px;color:#fff;background:#a01040;z-index:99;white-space:pre-wrap">' + (e && e.stack || e) + '</pre>');
});
