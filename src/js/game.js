// Игра: всё, что происходит в Неон-Бэй. Герой пешком, вплавь, за рулём и на катере, угон, драки и стрельба, прохожие, полиция и розыск,
// налёты, подбираемые предметы, задания. Здесь модули связываются друг с другом; картинку кадра ведёт main.js.
import * as THREE from 'three';
import { CAM, CF, CR, VIEW } from './config.js';
import { U, addKeepA } from './gfx.js';
import { rng } from './geom.js';
import { NZ, levelY, tunnelAt, overAt, underDeck, groundHit, surface, surfaceR, groundY, wadable, seaAt, pushOut, queryColliders, rayHit, districtAt, curbPoi, routeTo, landAt, LANDS, MAIN, STAR, EAST, HZ, VX, VT, HT, RT, BEACH, PORT, DOCK, blocks, BRIDGES, CURB } from './map.js';
import { Traffic } from './traffic.js';
import { Peds } from './peds.js';
import { Vehicles, Car } from './cars.js';
import { CARS, PAINTS, RIMS } from './vehicles.js';
import { model as loadedModel } from './models.js';
import { Player, HERO_LOOK, HERO_BAG, COVER as HCOVER, VAULT, GUN_Y } from './player.js';
import { headTo } from './body.js';
import { mouthAt } from './face.js';
import { GIVER as GIVER_ACTS } from './missions.js';
import { Boarding } from './board.js';
import { CarFx } from './carfx.js';
import { TUNE, OWN_WING } from './tune.js';
import { STYLE, STYLE0, styleLook } from './style.js';
import { NIGHT_LIGHT } from './car.js';
import { WallBeams } from './wallbeam.js';
import { swellTick } from './water.js';
import { LAMP_REC } from './street.js';
import { ShopGlass, SHOPGLASS, SHOP_WINS } from './shopglass.js';
import { poolLight } from './lightmap.js';
import { Police, WANTED, CRIMES } from './police.js';
import { Foes } from './foes.js';
import { TUN, MAST } from './northland.js';
import { Gangs } from './gangs.js';
import { Heli, HELI } from './heli.js';
import { Roadblocks } from './roadblock.js';
import { Citizens } from './citizens.js';
import { Places, KIND_NAME } from './places.js';
import { Missions } from './missions.js';
import { WEAPONS, WORDER, THROWN, ARMOR_PRICE, rayCircle, rayCar, Fx, Pickups } from './combat.js';
import { Nades } from './nades.js';
import { Tactics } from './tactics.js';
import { Flames } from './flames.js';
import { Pursuit } from './pursuit.js';
import { Inside } from './inside.js';
import { Heists } from './heists.js';
import { takeCand, takeStart, takeStep } from './stealth.js';
import { DriveFx } from './drivefx.js';
import { Knock, Crates, KNOCK, POT_BITS } from './wreck.js';
import { RouteFx, Boats, Buoys } from './fx.js';
import { Weather, makeRain } from './weather.js';
import { Atmos, mistAt, raysAt } from './atmos.js';
import { PLACES, placeById, VENDORS } from './plan.js';
import { pruneDress } from './dress.js';
import { Halls } from './halls.js';
import { Shops, SHOP_KIND } from './shops.js';
import { Life, TEXT as STREET_TEXT } from './life.js';
import { GOODS, STOCK, MED, DISCS, DISC_PRIZE, lottoRoll } from './goods.js';
import { goodIcon } from './shopart.js';
import { Arcade, ARC } from './arcade.js';
import { tr, loc } from './lang.js';
import { Fleet, BOAT, hullDist } from './boats.js';
import { MELEE_HIT } from './people.js';
import { PORT_SPOTS } from './lands.js';
import { SPOTS, RICH, COMMON, spotNear } from './parking.js';
import { BLIP } from './minimap.js';
import { RAMP_NAMES, RAMP_N, RAMP_SPOTS } from './ramps.js';
import { Achievements, counters, percent } from './ach.js';
import { FULL_PRIZE } from './side.js';
import { fmt$ } from './ui.js';
import { keyLabel } from './keys.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const _v = new THREE.Vector3(), _pr = { x: 0, y: 0 }, _cq = [], _door = { x: 0, z: 0 }, _mz = { x: 0, y: 0, z: 0 }, _hs = { x: 0, z: 0 };
// укрытия (этап 9): где розыск тает быстрее и полиция видит хуже; air — и с вертолёта не видно
const SEE_SHOP = 7.5; // круг вокруг героя в магазине, где пальмы и столбы улицы не мешают (этап 29)
const COVER = { hall: { air: true, name: 'в зале' }, bridge: { air: true, name: 'под мостом' }, tunnel: { air: true, name: 'в туннеле' }, over: { air: true, name: 'под путепроводом' }, market: { air: true, name: 'под навесами рынка' }, yard: { air: true, name: 'между контейнерами' }, parked: { air: false, name: 'пригнулись в машине на стоянке' } };
// крыша над головой на Северном берегу: туннель или путепровод (этап 27); y — высота, на которой герой
const roofN = (h, y) => tunnelAt(h.x, h.z, 1) && y < TUN.cut.y ? COVER.tunnel : overAt(h.x, h.z) && y < 3.4 ? COVER.over : null;
// часы игры: минута игры — секунда жизни. День 7:00–17:00, закат до 21:00, ночь до 5:00, рассвет до 7:00.
// phaseOf — то же время в счёте «Такси» (0…430): на нём стоят туман и лучи заката (atmos.js)
const PH = [[0, 0], [10, 165], [14, 215], [22, 380], [24, 430]];
export function phaseOf(min) { const h = (((min / 60 - 7) % 24) + 24) % 24; let i = 0; while (i < PH.length - 2 && h >= PH[i + 1][0]) i++; const a = PH[i], b = PH[i + 1]; return a[1] + (b[1] - a[1]) * (h - a[0]) / (b[0] - a[0]); }
export function nightOf(min) { const x = phaseOf(min), sm = k => k * k * (3 - 2 * k); if (x < 165) return 0; if (x < 215) return sm((x - 165) / 50); if (x < 380) return 1; return 1 - sm((x - 380) / 50); }
const COAST = { thr: 0, steer: 0, hand: false, abs: null };
const FOOT_ZOOM = 1.5; // пешком камера ближе: герой и прохожие должны читаться
// Камера пешком (этап 3): стоит и идёт спокойно — ближе всего; на бегу, с оружием в руках и в розыске отъезжает — видно, кто подбегает
// и откуда едут. STAR — на сколько дальше за каждую звезду (не больше STAR_MAX)
const FOOT_CAM = { idle: 1.74, walk: 1.64, run: 1.5, armed: 0.1, star: 0.05, starMax: 0.2, down: 1.9 };
// Остановка кадра на ударе (секунды настоящего времени) и замедление на трюке: K — во сколько раз медленнее, T — не дольше скольких секунд
// связка кулаком (этап 24): клип, когда удар доходит, пауза до следующего, урон, толчок м/с; wait — сколько ждать следующего удара
export const COMBO = { wait: 1.0, list: [{ clip: 'jab', hit: 0.15, rate: 0.34, dmg: 10 }, { clip: 'box', hit: 0.15, rate: 0.36, dmg: 12 }, { clip: 'hook', hit: 0.16, rate: 0.44, dmg: 15, push: 1.8 }, { clip: 'kick', hit: 0.2, rate: 0.78, dmg: 26, push: 4.2 }] };
const STOP = { kill: 0.05, punch: 0.045, bat: 0.07, boom: 0.1, crash: 0.07, runover: 0.05, k: 0.04 };
// Отдача: на сколько метров камеру толкает назад выстрел; BOOM — прочь от взрыва рядом
// поток вокруг героя (этап 26): want — машин в городе; near — сколько держать ближе R метров днём и ночью; ставятся в кольце ring, не на глазах;
// far — дальше этого обычные машины переезжают ближе к герою. CRASH — удар сильнее v сбрасывает машину потока с её пути: дальше она — по физике
export const FLOW = { want: 40, near: [9, 6], R: 80, ring: [66, 125], far: 215, every: 0.35 };
export const CRASH = { v: 6, max: 6, out: [1.4, 3], hero: 15, slow: 0.35, slowT: 0.55 };
const RELOAD_SND = { pistol: 'reload_pistol', smg: 'reload_pistol', shotgun: 'reload_shotgun', rifle: 'reload_rifle', sniper: 'reload_rifle' }; // этап 25
const RECOIL = { pistol: 0.16, auto: 0.07, shotgun: 0.42, boom: 0.9 };
export const HEAD = { y: 1.5, k: 3 }; // в голову (этап 14): выше 1,5 м над ногами, урон втрое
export const KICK = { pistol: 0.028, auto: 0.012, shotgun: 0.05, max: 0.14 }; // отдача поднимает взгляд камеры от третьего лица (рад)
export const CINE = { shot: 4.5, back: 1.9, dolly: 0.35, fov: 38 }; // сцена перед делом (этап 17): смена плана, отступ камеры за плечо, наезд, угол зрения
// музыка погони (этап 18): стрельба по герою (полиция, банды, охрана) копится в fightK и тает за tau секунд; больше fight — идёт перестрелка;
// полиция не видит героя дольше calm секунд — музыка стихает до напряжения; под мостом — не дальше edge метров от края настила
export const HEATG = { tau: 4, fight: 1.5, calm: 5, edge: 0.6 };
// что годится в укрытие (этап 14.3): прямоугольники карты и круги (ящики, кадки, скамьи, телефонные будки)
const COVER_BOX = { b: 1, cont: 1, stall: 1, crate: 1, wall: 1, tower: 1, ship: 1 }, COVER_RND = { crate: 1, pot: 1, bench: 1, booth: 1 };
const SLOW = { jump: 0.5, jumpT: 2.2, jumpV: 11, dead: 0.35, deadT: 1.3, out: 0.3 };
// трюки (этап 10.2): засчитывается прыжок не короче min метров; премия за каждый трамплин в первый раз и за все; повтор — с replay метров
export const STUNT = { min: 9, prize: 500, all: 5000, replay: 7 };
// розовые фламинго (с этапа 10.2 — пятьдесят, с этапа 27 — шестьдесят): за каждого и за всех
export const FLAM = { each: 200, all: 10000 };
// ещё сорок тайников (этап 10.2): места нашёл поиск — суша, до них можно дойти пешком от отеля, не у дороги и не на разгоне трамплинов, по 2–6 на район
const FLAMS40 = [[-202, 241], [-158, 333], [-278, 241], [390, 65], [382, -131], [386, -19], [410, 141], [-198, -11], [-86, 65], [-86, -59], [-290, 41], [-282, -47], [-166, 65], [-138, -219], [-182, -119], [-234, -191], [-86, -163], [-266, -111], [-114, 165], [-206, 141], [-262, 177], [-258, 97], [254, -91], [262, -219], [326, -187], [322, -99], [258, 161], [330, 121], [258, 85], [334, 189], [230, -11], [314, 25], [282, -39], [338, -47], [102, -15], [50, 49], [50, -35], [102, 37], [210, -183], [178, -203]];
// и десять на Северном берегу (этап 27): обсерватория, буквы, мачта, под путепроводом, переулок, мысы, двор, Лагуна-роуд, туннель
const FLAMS_N = [[-222, -732], [-180, -678], [-46, -602], [212, -556], [204, -414], [-402, -560], [-330, -766], [350, -724], [164, -640], [-60, -552]];
// точка на разгоне (30 м до трамплина) или в зоне посадки (до 48 м после) одного из трамплинов, полоса ±5,5 м
export const rampLane = (x, z) => RAMP_SPOTS.some(r => { const fx = Math.sin(r.a), fz = Math.cos(r.a), dx = x - r.x, dz = z - r.z, u = dx * fx + dz * fz; return u > -32 && u < 48 && Math.abs(dx * fz - dz * fx) < 5.5; });
// подсказки обучения (этап 11): показываются по одной и один раз (S.set.tips); t — сенсорный экран.
// Первые дела идут шаг за шагом: угнать (шаг «машина»), управление — при первой посадке (seenCar), стрелки к цели, укрытия в погоне
const TIPS = {
  steal: (t, K) => t ? 'Угнать: подойдите к машине — «Сесть». Машину на дороге — когда она стоит или едет медленно' : `Угнать: подойдите к машине и нажмите ${K('enter')}. Машину на дороге — когда она стоит или едет медленно`,
  wanted: (t) => 'Звёзды гаснут быстрее в укрытии — под мостом, под навесами рынка, между контейнерами — и в другой машине, пока полиция не видит',
  route: (t) => 'Розовые стрелки на дороге и жёлтая точка на радаре ведут к цели',
  gun: (t, K) => t ? 'Оружие: «Оружие» — сменить, «Огонь» — стрелять, цель берётся сама' : `Оружие: ${K('prev')} или ${K('next')} — сменить, мышь — прицел, левая кнопка — выстрел`,
  map: (t, K) => t ? 'Карта — на паузе (кнопка ❚❚): коснитесь карты, и к метке лягут стрелки' : `${K('map')} — карта: щёлкните по ней, и к метке лягут стрелки`,
  save: (t) => 'Игра сохраняется сама, когда нет погони и дела: «Продолжить» вернёт вас на это место',
  north: (t) => 'Северный берег: две гонки, десять фламинго, лавки для налёта и обсерватория на вершине. Карта — на паузе, вкладка «Северный берег»', // этап 27
  side: (t) => 'Занятия: на карте — уличные гонки «С» и трамплины «Т»; в такси и скорой «Дело» начинает подработку',
  take: (t, K) => 'Со спины врага можно снять тихо: подойдите сзади шагом или присев' + (t ? ' и нажмите «Дело»' : ` и нажмите ${K('use')}`),
  nade: (t, K) => t ? 'Гранаты и бутылки: «Бросок»; с гранатой в руке видно, куда она упадёт' : `${K('throw')} — бросить гранату или бутылку, не меняя оружия; с гранатой в руке видно, куда она упадёт`,
  crouch: (t, K) => t ? '«Укрытие» — прижаться к машине, ящику или стене, а в чистом поле — присесть' : `${K('cover')} — прижаться к укрытию, а если его рядом нет — присесть: попасть в вас труднее`,
  shop: (t) => 'В лавки с табличкой «Открыто» можно войти: еда лечит, кофе ускоряет бег, аптечка сработает сама, в баре расскажут слухи',
  biz: (t) => 'Свои заведения — зелёные круги «З» на карте: купите и забирайте выручку',
};
const SEE_FOOT = 2.4, SEE_CAR = 3.4;
// гараж (этап 4): краска, диски, ступень улучшения (× номер ступени); ups — что улучшается (car.up, car.recalc)
const GARAGE = { paint: 200, rim: 150, up: 500, ups: [{ id: 'engine', name: 'Двигатель' }, { id: 'brakes', name: 'Тормоза' }, { id: 'tires', name: 'Шины' }, { id: 'susp', name: 'Подвеска' }] }; // радиус «окна» к герою за домом, метры: пешком и в машине

export class Game {
  // o: { engine, world, signals, water, people, ui, input, sound, S, saveFn }
  constructor(o) {
    Object.assign(this, o);
    const scene = this.engine.scene, S = this.S;
    this.R = rng(((Date.now() >>> 4) & 0xfffff) | 1);
    this.time = 0; this.cam = { x: 0, z: 0 }; this.zoom = 1; this.shake = 0; this.night = 0; this.seaK = 0; this.auto = null;
    this.peds = new Peds(this.people, this.world); this.peds.signals = this.signals;
    this.traffic = new Traffic(scene, FLOW.want); this.traffic.signals = this.signals; this.traffic.addRiders(this.people);
    this.walkers0 = this.peds.walkers.length;
    this.lateQ = []; // отложенные события: удар доходит до цели, когда кулак или бита в движении до неё дошли (0.24.0)
    this.hero = new Player(this.people); this.hero.coverFind = (x, z, R, prev) => this.coverFind(x, z, R, prev); this.hero.vaultFind = (x, z, dx, dz, reach) => this.vaultFind(x, z, dx, dz, reach); // укрытие (этап 14.3), перелезание (этап 24)
    this.board = new Boarding(scene, this.people); // посадка через дверь — картинка (этап 2)
    this.wallBeams = new WallBeams(scene); // свет фар на стенах (этап 12)
    this.shopGlass = new ShopGlass(scene); // стёкла витрин (этап 12)
    this.carfx = new CarFx(this); // разбитые фары и бамперы, грязь, занос со счётом (этап 4)
    { const p = placeById('hq'); if (p) { const x = p.x - 5.6, z = p.z + 2.4; this.mech = this.people.add({ look: { ...HERO_LOOK, cast: 'mech', top: 0x26242c, bottom: 0xff8a3c, h: 1, glasses: false }, x, z, y: groundY(x, z), a: -Math.PI / 2, static: true, seed: 777 }); this.mech.acts = ['fold', 'talk', 'look', 'relax']; } } // механик у ворот гаража (этап 4)
    { const sp = this.makeSpots(); this.dressPruned = pruneDress(sp); this.vehicles = new Vehicles(scene, sp); } // машины выезжают со своих мест: вазоны и мотороллеры на пути убраны (этап 6)
    this.fx = new Fx(scene); this.pickups = new Pickups(scene); this.pickups.eng = this.engine; this.dfx = new DriveFx(scene);
    this.routeFx = new RouteFx(scene); this.routeFx.setTint(0xff5fb0); this.route = null; this.routeT = 0;
    this.police = new Police({ traffic: this.traffic, people: this.people, peds: this.peds, hooks: {
      stars: (n, up) => this.onStars(n, up), cleared: () => { this.sound.play('clear'); this.ui.toast('Вы оторвались от погони', 2.6, 'good'); this.missions.event('cleared'); },
      copRun: (ag, v, killed) => { const x = ag.p.x, z = ag.p.z; this.sound.play('thud', clamp(v / 12, 0.4, 1), this.pan(x, z)); this.fx.bonk(x, 1.1, z); if (v > 6) this.hitStop(STOP.runover); this.shake = Math.max(this.shake, 0.2); if (killed) this.copDown(ag); else this.police.crime('hitcop', x, z, true); }, /* сбил полицейского (0.24.0) */
      copFire: (ag, gun) => this.copFire(ag, gun), copHit: (ag, dmg) => this.later(MELEE_HIT.fist, () => { const h = this.hero; if (ag.st !== 'down' && h.foot && !h.down && Math.hypot(ag.p.x - h.x, ag.p.z - h.z) < 1.9) { this.hurtHero(dmg, ag.p.x, ag.p.z); this.sound.play('punch', 0.9); } }), /* удар доходит вместе с движением (0.24.0) */ busted: () => this.busted(),
      shout: (x, z, car) => { const k = this.vol(x, z, 50); if (k > 0.05) this.sound.play(car ? 'cop_car' : 'cop_foot', 0.55 + 0.45 * k, this.pan(x, z)); } } }); // «Стоять! Полиция!», рупор (этап 5)
    this.places = new Places(this); this.missions = new Missions(this); this.ach = new Achievements(this.S); this.achQ = []; // достижения (этап 10.3)
    this.halls = new Halls(this); this.shops = new Shops(this); this.life = new Life(this); this.police.hooks.route = (p, hero) => this.halls.route(p, hero) || this.shops.route(p, hero); /* магазины (этап 29) */ // залы ювелирного, банка и казино (этап 7)
    this.weather = new Weather(); this.weather.on = S.set.rain !== false; this.rainFx = makeRain(); scene.add(this.rainFx); this.atmos = new Atmos();
    this.boats = new Boats(scene, this.water); this.boatWays();
    this.buoys = new Buoys(scene, this.buoyList()); // буи у пляжа, марины и порта (этап 6)
    this.fleet = new Fleet(this); this.police.hooks.seen = hero => this.fleet.seen(hero) || this.heliSees; // катера у причалов и полиция на воде (этап 8), вертолёт (этап 9)
    // этап 9: охрана и банды, вертолёт, заслоны и шипы, жители с занятиями
    this.foes = new Foes(this); this.gangs = new Gangs(this); this.heli = new Heli(scene); this.blocks = new Roadblocks(this); this.citizens = new Citizens(this); this.policeCrimes = CRIMES; this.heliSees = false; this.cover = null;
    Object.assign(this.police.hooks, {
      radio: k => this.radio(k), witness: (kind, x, z) => this.citizens.witness(kind, x, z), crime: (kind, x, z, force) => { if (!force) this.citizens.crime(kind, x, z); },
      bump: (p, vx, vz) => { const it = this.crates && this.crates.near(p.x, p.z, 0.45); if (it && this.crates.smash(it, vx, vz, this.fx)) { this.smashed(it, false); return true; } return false; },
      swatOut: c => { this.say('swat_shout', c.x, c.z, 1); this.ui.toast('Спецназ!', 2, 'bad'); } });
    this.pursuit = new Pursuit(this); this.police.hooks.units = () => this.pursuit.count(); this.vehicles.onCrash = (c) => this.crashFx(c); // этап 26: погоня на колёсах, аварии
    this.tac = new Tactics(this); this.nades = new Nades(this); this.flames = new Flames(scene); this.police.hooks.tac = (ag, hero, dt, E) => this.tac.step(ag, hero, dt, E); this.police.hooks.tacOff = (ag) => this.tac.drop(ag); // этап 25: тактика стрелков, гранаты и огонь
    this.inside = new Inside(this); this.heists = new Heists(this); // большие налёты (этап 30)
    this.people.onThud = (x, z, k) => this.say('bodyfall', x, z, 0.35 + 0.65 * k); // тело упало
    this.gangs.spawn();
    this.peds.carNear = (x, z) => this.traffic.near(x, z, 11) || (!!this.hero.car && this.hero.car.speed > 1.5 && Math.hypot(this.hero.car.x - x, this.hero.car.z - z) < 12);
    this.vehicles.onExplode = c => this.exploded(c); this.vehicles.onSunk = c => this.carSunk(c);
    // улица ломается: любая настоящая машина сбивает гидранты, урны, скамейки и крушит ящики (car.js зовёт onKnock)
    Car.prototype.onKnock = (c, car) => this.carKnock(c, car);
    this.say = (name, x, z, k = 1) => { const v = this.vol(x, z, 45); if (v > 0.03) this.sound.play(name, k * v, this.pan(x, z)); };
    this.stopT = 0; this.slowT = 0; this.slowK = 1; this.warpK = 1; this.alarmAt = {}; // alarmAt — когда у магазина последний раз звенела сигнализация (по id места)
    this.camK = { x: 0, z: 0 }; // отдача: камеру толкает назад от выстрела и прочь от взрыва, потом она возвращается
    // «окно» к герою: дом между камерой и героем в круге вокруг него не рисуется (gfx.js, seePatch); seeK — насколько окно открыто
    this.seeK = 0; U.uSeeD.value.set(CF.x, CF.z, Math.tan(CAM.pitch), 0); U.uSeeC.value = Math.cos(CAM.pitch);
    // маяк цели задания: круг на земле и столб света
    { const cv = document.createElement('canvas'); cv.width = 32; cv.height = 128; const g = cv.getContext('2d'), gr = g.createLinearGradient(0, 0, 0, 128); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(1, 'rgba(255,255,255,0.75)'); g.fillStyle = gr; g.fillRect(0, 0, 32, 128);
      const hg = g.createLinearGradient(0, 0, 32, 0); hg.addColorStop(0, 'rgba(0,0,0,1)'); hg.addColorStop(0.5, 'rgba(0,0,0,0)'); hg.addColorStop(1, 'rgba(0,0,0,1)'); g.globalCompositeOperation = 'destination-out'; g.fillStyle = hg; g.fillRect(0, 0, 32, 128);
      const geo = new THREE.PlaneGeometry(2.6, 11); geo.translate(0, 5.5, 0);
      const mk = () => addKeepA(new THREE.MeshBasicMaterial({ color: 0xffe14a, transparent: true, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
      const beam = new THREE.Mesh(geo, mk()); beam.material.map = new THREE.CanvasTexture(cv); beam.rotation.y = CAM.yaw; beam.renderOrder = 7;
      const ring = new THREE.Mesh(this.places.geo, mk()); ring.material.map = this.places.tex; ring.scale.setScalar(6.4); ring.renderOrder = 3;
      this.beacon = new THREE.Group(); this.beacon.add(beam, ring); this.beacon.visible = false; this.beacon.userData = { beam, ring }; scene.add(this.beacon); }
    this.staticPickups();
    this.lastLand = { x: 0, z: 0 }; this.myCar = null; this.rider = null; this.mug = null; this.mugCand = null; this.carCand = null; this.deadT = 0; this.deadKind = '';
    this.zoneName = ''; this.zoneT = 0; this.saveT = 0; this.refillT = 0; this.sayT = 0; this.hitCd = 0; this.aim = { x: 0, z: 1 }; this.aimPt = null; this.jump = null; this.fadeT = 0;
    this.spawnHero(true);
  }
  keyName(k) { return this.input.touch ? (k === 'use' ? '«Дело»' : this.hero.mode === 'car' || this.hero.mode === 'boat' ? '«Выйти»' : '«Сесть»') : keyLabel(this.input.map[k]); } // своя клавиша (этап 11.2)
  K(k) { return keyLabel(this.input.map[k]); }
  // ---------- гараж «Палм Раш» (этап 4): зал с машиной на круге — краска, диски, улучшения; ремонт и мойка бесплатно ----------
  openGarage(car) {
    if (!this.hall) return false;
    if (this.police.stars > 0) { this.ui.toast('Сначала оторвитесь от полиции', 2.2, 'bad'); this.sound.play('deny'); return true; }
    car.vx = car.vz = car.vf = 0; car.speed = 0; car.fix(); car.dirt = car.dirtShown = 0; if (car.setDirt) car.setDirt(0);
    this.garageCar = car; this.hall.open(car); this.garageUI(); this.sound.play('accept'); return true;
  }
  // модели машин пришли позже старта (медленная сеть: старт ждёт их 9 с, потом едет на машинах из кода; 0.22.5) — поток и машины
  // на стоянках, своя и угнанная тоже, получают кузов-модель на месте. Возвращает, сколько машин заменено
  upgradeCars() {
    let n = this.traffic.useModels();
    for (const c of this.vehicles.list) { const id = CARS[c.kind] && CARS[c.kind].model; if (id && !c.model && !c.dead && loadedModel(id)) { c.setModel(c.kind); n++; } }
    return n;
  }
  garageCur(car) {
    const G = car.tag === 'hero' ? this.S.garage : null, pid = (PAINTS.find(q => q.col === (car.look && car.look.body)) || PAINTS[0]).id, rid = (RIMS.find(q => q.col === (car.look && car.look.rim)) || RIMS[0]).id;
    const t = car.tune || {}; return { paint: G ? G.paint : pid, rim: G ? G.rim : rid, up: car.up, wing: t.wing || 'none', kit: t.kit || 'none' };
  }
  garagePrice(k, id) { if (k === 'wing' || k === 'kit') { const q = TUNE[k].find(x => x.id === id); return q ? q.price : 0; } if (k === 'paint') return id === 'stock' ? 0 : GARAGE.paint; if (k === 'rim') return id === 'stock' ? 0 : GARAGE.rim; const lv = (this.garageCar && this.garageCar.up[id]) || 0; return GARAGE.up * (lv + 1); }
  garageUI() { const c = this.garageCar; this.ui.garage(this.S, c, { name: CARS[c.kind] ? CARS[c.kind].name : 'Машина', paints: PAINTS, rims: RIMS, ups: GARAGE.ups, wings: TUNE.wing, kits: TUNE.kit, tune: !!c.model, ownWing: !!OWN_WING[c.kind], cur: this.garageCur(c), price: (k, id) => this.garagePrice(k, id) }); }
  garageBuy(k, id) {
    const c = this.garageCar, S = this.S; if (!c) return;
    const p = this.garagePrice(k, id); if (p > S.money) { this.sound.play('deny'); return; }
    if (k === 'paint') { const q = PAINTS.find(x => x.id === id); if (!q) return; c.paint = q.col; c.setLook(q.col, c.look ? c.look.rim : null); c.hot = false; if (c.tag === 'hero') S.garage.paint = id; }
    else if (k === 'rim') { const q = RIMS.find(x => x.id === id); if (!q) return; c.setLook(c.look ? c.look.body : null, q.col); if (c.tag === 'hero') S.garage.rim = id; }
    else if (k === 'wing' || k === 'kit') { // тюнинг (этап 19): спойлер и обвес
      if (!TUNE[k].some(x => x.id === id) || !c.model || (k === 'wing' && id !== 'none' && OWN_WING[c.kind]) || (c.tune && c.tune[k] === id)) { this.sound.play('deny'); return; }
      c.setTune({ ...(c.tune || {}), [k]: id }); if (c.tag === 'hero') S.garage[k] = id; }
    else { if (!(id in c.up) || c.up[id] >= 3) return; c.up = { ...c.up, [id]: c.up[id] + 1 }; c.recalc(); if (c.tag === 'hero') S.garage.up = { ...c.up }; }
    if (p) this.pay(-p); this.sound.play(k === 'up' ? 'repair' : 'buy'); this.hall.envDirty = true; this.garageUI(); this.save();
  }
  // ---------- бутик (этап 19): рубашки, шляпы, стёкла очков ----------
  heroLook(hat = true) { const l = { ...HERO_LOOK, ...styleLook(this.S.style) }; if (!hat) l.wear = null; return l; } // за рулём шляпы нет: она задела бы крышу
  applyStyle() { const h = this.hero; if (!this.S.style) this.S.style = { ...STYLE0 }; Object.assign(h.p.look, styleLook(this.S.style)); h.p.dirty = true; if (this.rider && this.rider.look) Object.assign(this.rider.look, this.heroLook(false)); }
  openStyle() {
    if (this.police.stars > 0) { this.ui.toast('Бутик закрыт: вас ищет полиция', 2.2, 'bad'); this.sound.play('deny'); return false; }
    this.styleOn = { t: 0, a: this.hero.a }; this.styleUI(); this.sound.play('accept'); return true;
  }
  styleUI() { this.ui.style(this.S, { shirts: STYLE.shirt, hats: STYLE.hat, lenses: STYLE.lens, cur: { ...STYLE0, ...this.S.style } }); }
  styleBuy(k, id) {
    const S = this.S, L = STYLE[k], q = L && L.find(x => x.id === id); if (!q) return;
    const cur = { ...STYLE0, ...S.style }; if (cur[k] === id) return;
    if (q.price > S.money) { this.sound.play('deny'); this.ui.toast('Не хватает денег', 1.8, 'bad'); return; }
    S.style = { ...cur, [k]: id }; if (q.price) this.pay(-q.price); this.applyStyle(); this.sound.play('buy'); this.styleUI(); this.save();
  }
  closeStyle() { if (!this.styleOn) return; this.styleOn = null; this.ui.show('play'); }
  // камера в бутике: спереди, чуть сбоку, на высоте груди — Рико виден целиком с головы до колен
  styleCam(out) {
    const so = this.styleOn; if (!so) return null; const h = this.hero, a = h.a + 0.35, fx = Math.sin(a), fz = Math.cos(a), y = (h.p.y || 0);
    const tall = (this.engine.aspect || 1.6) < 1, D = tall ? 5.2 : 2.9; // телефон стоя: панель снизу — камера дальше и смотрит ниже, Рико в верхней половине
    out.eye.set(h.x + fx * D, y + (tall ? 1.6 : 1.45), h.z + fz * D); out.target.set(h.x, y + (tall ? 0.2 : 1.2), h.z); out.fov = 40; return out;
  }
  closeGarage() { if (!this.garageCar) return; this.hall.close(); this.garageCar = null; this.ui.show('play'); this.fade(0.4); }
  // своё купе появляется у отеля таким, каким его сделали в гараже
  applyGarage(c) { const G = this.S.garage; if (!G || c.garageOk) return; c.garageOk = true; const P = PAINTS.find(q => q.id === G.paint), R = RIMS.find(q => q.id === G.rim); c.paint = P ? P.col : null; c.setLook(P ? P.col : null, R ? R.col : null); c.up = { engine: 0, brakes: 0, tires: 0, susp: 0, ...G.up }; c.recalc(); if (G.wing || G.kit) c.setTune({ wing: G.wing, kit: G.kit }); }
  save() { const S = this.S, h = this.hero; S.health = Math.round(h.health); S.armor = Math.round(h.armor); S.cur = h.weapon; this.saveFn(); }
  pay(n) {
    if (!n) return; const S = this.S; S.money = Math.max(0, S.money + n); this.ui.setMoney(S.money); if (n > 0) S.stats.earned = (S.stats.earned || 0) + n;
    const h = this.hero; this.engine.project(h.x, 2.2 + this.lvlHero(), h.z, _pr); this.ui.pop((n > 0 ? '+' : '−') + fmt$(Math.abs(n)), _pr.x, _pr.y, n > 0 ? 'good' : 'bad');
  }
  fade(sec) { this.ui.fade(true); this.fadeT = sec; }
  setClock(min, rain) { this.S.time = min; if (rain && this.weather.on) this.weather.storm(200); }
  // свет по S.time без хода времени (фоторежим, этап 11.2): ночь, туман и лучи заката
  relight() { const S = this.S, x = phaseOf(S.time), fc = this.forceNight != null; this.night = fc ? this.forceNight : nightOf(S.time); this.atmos.update(0, this.time, 430, this.weather.rain, true); this.atmos.mist = fc ? 0 : mistAt(x, 430) * (1 - Math.min(1, this.weather.rain * 2.5)); this.atmos.rays = fc ? 0 : raysAt(x, 430) * (1 - Math.min(1, this.weather.rain * 2)); }
  // сбиваемые предметы и ящики: sprops — копии моделей мелочей улиц (main.js создаёт их после игры)
  initWreck(sprops) {
    const scene = this.engine.scene, avoid = [];
    for (const p of PLACES) avoid.push([p.x, p.z, 7]);
    for (const s of this.vehicles.spots) avoid.push([s.x, s.z, 5.5]);
    for (const it of this.pickups.list) avoid.push([it.x, it.z, 2.5]);
    for (const v of VENDORS) avoid.push([v.x, v.z, 0.9]); // ящики не встают на место продавца (этап 12)
    this.knock = new Knock(scene, sprops); this.crates = new Crates(scene); this.crates.build(avoid);
    this.knock.onBack = (tag, o) => { if (tag === 'lamp') this.lampUp(o.x, o.z); }; // фонарь снова стоит — горит (этап 12)
    this.citizens.init(sprops); // телефонные будки и туристы с фотоаппаратами (этап 9)
  }
  // ---------- ход времени: остановка кадра и замедление ----------
  // t — на сколько секунд настоящего времени игра почти замирает (удар «весомее»)
  hitStop(t) { this.stopT = Math.max(this.stopT, t); }
  // k — во сколько раз медленнее идёт игра, t — сколько секунд настоящего времени
  slowMo(k, t) { this.slowK = k; this.slowT = t; }
  // сколько игрового времени прошло за dt настоящего (зовёт main.js перед шагом игры)
  warp(dt) {
    let k = 1;
    if (this.stopT > 0) { this.stopT -= dt; k = STOP.k; }
    else if (this.slowT > 0) { this.slowT -= dt; k = this.slowK + (1 - this.slowK) * (1 - Math.min(1, this.slowT / SLOW.out)); } // выход из замедления — плавный
    if (this.wheelOpen) k = Math.min(k, 0.25); // колесо оружия (этап 14.3): время вчетверо медленнее
    this.warpK = k; return dt * k;
  }
  // ---------- ломаем улицу ----------
  // машина задела сбиваемое: гидрант, урну, скамейку, ящик. true — предмет полетел, машина едет дальше (чуть медленнее)
  carKnock(c, car) {
    const kn = c.kn, v = Math.hypot(car.vx, car.vz), mine = car === this.hero.car;
    if (kn.crate) { if (v < 1.5 || !this.crates.smash(kn.crate, car.vx, car.vz, this.fx)) return false; this.smashed(kn.crate, mine); return true; }
    if (!this.knock) return false;
    const tag = this.knock.hit(c, car.vx, car.vz); if (!tag) return false;
    this.knocked(tag, c.x, c.z, v, mine); if (tag === 'lamp') car.knockK = 0.7; return true; // столб тормозит сильнее урны
  }
  knocked(tag, x, z, v, mine) {
    this.say(KNOCK[tag].snd, x, z, clamp(0.4 + v / 14, 0.4, 1)); if (tag === 'booth') this.fx.glass(x, 1.3, z, 0, 0, 14); if (tag === 'hyd') this.say('gush', x, z, 1);
    if (tag === 'lamp') this.lampDown(x, z, v); // фонарь: искры у основания, лампа бьётся и гаснет (этап 12)
    if (tag === 'pot') this.potBurst(this.knock.lastSmash, x, z); // вазон: черепки, земля, листья и цветы (этап 12)
    if (tag === 'scooter' && v > 6) { const K = this.knock.fly[this.knock.fly.length - 1]; this.fx.crateBurst(x, CURB, z, (K ? K.vx : 0), (K ? K.vz : 0), { bits: [7, 0x2a2a30] }); this.say('glass', x, z, 0.4); } // на скорости — осколки фары и пластик
    this.fx.dust(x, z, 0.8); if (mine) this.shake = Math.max(this.shake, clamp(v / 40, 0.08, 0.3));
    this.peds.scare(x, z, 9, 1); this.S.stats.knocks = (this.S.stats.knocks || 0) + 1;
  }
  // сбитый фонарь гаснет: ореол над ним и пятно света на земле (street.js, LAMP_REC; world.js, lampLight; lightmap.js, poolLight)
  lampAt(x, z) { for (const r of LAMP_REC) if (Math.abs(r.x - x) < 0.6 && Math.abs(r.z - z) < 0.6) return r; return null; }
  lampDown(x, z, v) {
    const f = this.knock.fly[this.knock.fly.length - 1], k = clamp(v / 14, 0.4, 1);
    this.dfx.sparks(x, z, f ? -f.vx : 0, f ? -f.vz : 0, k, z < NZ ? levelY(x, z, this.lvlHero() + 0.4) : 0); this.fx.glass(x, 0.6, z, 0, 0, 6); this.say('glass', x, z, 0.5);
    const r = this.lampAt(x, z); if (r && !r.dark) { r.dark = true; this.world.lampLight(r, false); poolLight(r.pool, false); }
  }
  lampUp(x, z) { const r = this.lampAt(x, z); if (r && r.dark) { r.dark = false; this.world.lampLight(r, true); poolLight(r.pool, true); } }
  potBurst(L, x, z) {
    const vx = L ? L.vx : 0, vz = L ? L.vz : 0, col = L ? L.col : POT_BITS.flower, B = POT_BITS;
    this.fx.crateBurst(x, CURB, z, vx, vz, { planks: [B.shards[0], B.shards[1]], bits: B.soil });
    this.fx.crateBurst(x, CURB + 0.3, z, vx * 0.6, vz * 0.6, { balls: [B.petals, col, 0.12], bits: B.leaves });
  }
  smashed(it, mine) {
    this.say('wood', it.x, it.z, 0.9); if (it.K.juice != null) this.say('squish', it.x, it.z, 0.8);
    if (mine) this.shake = Math.max(this.shake, 0.16);
    this.peds.scare(it.x, it.z, 8, 1); this.S.stats.crates = (this.S.stats.crates || 0) + 1;
  }
  // что из низкого (ящик, гидрант) стоит на линии огня ближе, чем best
  lowHit(ox, oz, dx, dz, best, skip = null) {
    let hit = null;
    for (const o of queryColliders(ox + dx * best / 2, oz + dz * best / 2, best / 2 + 2, _cq)) {
      if (!o.kn || o.dead || o.t !== 1 || !(o.kn.crate || o.kn.tag === 'hyd' || o.kn.tag === 'pot') || (skip && skip.includes(o))) continue;
      const t = rayCircle(ox, oz, dx, dz, o.x, o.z, o.r); if (t >= 0 && t < best) { best = t; hit = o; }
    }
    return hit ? { o: hit, t: best } : null;
  }
  // пуля попала в ящик или гидрант
  propShot(o, hx, hz, dx, dz) {
    const kn = o.kn;
    if (kn.crate) { if (this.crates.smash(kn.crate, dx * 5, dz * 5, this.fx)) this.smashed(kn.crate, false); return; }
    if (kn.tag === 'pot') { if (this.knock && this.knock.hit(o, dx * 4, dz * 4, true)) this.knocked('pot', o.x, o.z, 4, false); return; } // пуля бьёт вазон (этап 12)
    this.fx.impact(hx, 0.7, hz, -dx, -dz, true); if (this.R() < 0.5) this.say('ping', hx, hz, 0.6);
    if (this.knock && this.knock.burst(o)) this.say('gush', o.x, o.z, 1);
  }
  // пуля попала в стену: пыль, крошка, след; у дверей магазина первым делом бьётся витрина
  wallShot(x, y, z, dx, dz) {
    { const W = this.shopGlass.find(x, y, z); if (W) { this.glassOut(W, dx, dz, 1); return; } } // витрина (этап 12): стекло вдребезги
    this.fx.wallHit(x, y, z, -dx, -dz);
    for (const p of PLACES) {
      if (p.kind !== 'rob' || Math.abs(p.x - x) > 5.5 || Math.abs(p.z - z) > 5.5 || this.time - (this.alarmAt[p.id] || -1e9) < 70) continue;
      this.alarmAt[p.id] = this.time; this.fx.glass(x - dx * 0.2, y, z - dz * 0.2, -dx, -dz, 16); this.say('glass', x, z, 1); this.say('shop_alarm', x, z, 0.8); break;
    }
  }
  // витрина вдребезги (этап 12): осколки летят внутрь лавки и на тротуар, звон; у магазина, который грабят, — звонок сигнализации.
  // (dx, dz) — куда летела пуля или ехала машина; k — сила
  glassOut(W, dx, dz, k = 1) {
    if (!this.shopGlass.smash(W)) return false;
    // осколки — по всей ширине проёма: облако наружу, на тротуар, и россыпь у стены
    const n = Math.round(6 + 6 * k), tx = -W.nz, tz = W.nx, ox = W.nx * 0.9 + dx * 0.3, oz = W.nz * 0.9 + dz * 0.3;
    for (const s of [-1 / 3, 0, 1 / 3]) { const x = W.x + tx * s * W.w + W.nx * 0.25, z = W.z + tz * s * W.w + W.nz * 0.25; this.fx.glass(x, W.y + W.h * 0.15, z, ox, oz, n); this.fx.glass(x, W.y - W.h * 0.3, z, W.nx * 0.3, W.nz * 0.3, Math.round(n / 2)); }
    this.say('glass', W.x, W.z, 1); this.peds.scare(W.x, W.z, 10, 1);
    for (const p of PLACES) if (p.kind === 'rob' && Math.hypot(p.x - W.x, p.z - W.z) < 9 && this.time - (this.alarmAt[p.id] || -1e9) > 70) { this.alarmAt[p.id] = this.time; this.say('shop_alarm', W.x, W.z, 0.8); break; }
    return true;
  }
  // витрины рядом: удар машины у стены — разбиваются те, что у места удара; взрыв — в радиусе r
  glassNear(x, z, r, k = 1) { let n = 0; for (const W of SHOP_WINS) { if (W.broken) continue; const d = Math.hypot(W.x - x, W.z - z); if (d < r + W.w / 2 && this.glassOut(W, (W.x - x) / (d || 1), (W.z - z) / (d || 1), k)) n++; } return n; }
  // стёкла машины бьются от пули, сильного удара и взрыва: летят осколки, в окнах остаются тёмные проёмы (models.js: uSig.w).
  // c — настоящая машина или машина потока; k — насколько (0,5 — трещины и часть стёкол, 1 — все)
  breakGlass(c, x, z, dx, dz, k = 0.5) {
    const sig = c.sigU ? c.sigU.uSig.value : c.sig; if (!sig || sig.w >= 1) return false;
    sig.w = Math.min(1, sig.w + k); this.fx.glass(x, 1.15, z, dx, dz, 6 + 6 * k); this.say('glass', x, z, 0.85); return true;
  }
  pan(x, z) { return clamp(((x - this.cam.x) * VIEW.r.x + (z - this.cam.z) * VIEW.r.z) / 28, -1, 1); } // вправо по экрану — в любом виде камеры (этап 13)
  vol(x, z, r = 60) { return clamp(1 - Math.hypot(x - this.cam.x, z - this.cam.z) / r, 0, 1); }
  // ---------- стоянки ----------
  makeSpots() {
    const L = [...SPOTS], S = this.S, add = s => { if (s) L.push(s); };
    for (const s of L) if (s.tag === 'hero') s.when = () => S.hero && !this.vehicles.list.some(c => c.tag === 'hero' && !c.dead); // своя машина одна: пока жива прежняя, у отеля новая не появится
    // автосалоны: по две машины на тротуаре у витрины — дорогие и с сигнализацией
    for (const id of ['dealer', 'dealer2', 'dealer3']) { const p = placeById(id); if (!p) continue; const ax = p.nz, az = -p.nx, a = Math.atan2(ax, az);
      for (const d of [-6.5, 6.5]) { const at = (k) => spotNear(p.x - p.nx * 0.9 + ax * k, p.z - p.nz * 0.9 + az * k, a, { kinds: RICH, alarm: true, tag: 'dealer' });
        let s = at(d); if (s && rampLane(s.x, s.z)) s = at(-d * 3); add(s); } } // место на разгоне трамплина (у «Порта») — машина встаёт дальше, за второй машиной салона
    // клиника: скорая у входа
    { const p = placeById('hospital'); if (p) { const ax = p.nz, az = -p.nx; add(spotNear(p.x - p.nx * 0.9 + ax * 7.5, p.z - p.nz * 0.9 + az * 7.5, Math.atan2(ax, az), { kinds: ['amb'], tag: 'amb' })); } }
    // порт: рабочие машины у конторы и на восточном причале
    if (PORT_SPOTS.office) for (let k = 0; k < 4; k++) add(spotNear(PORT_SPOTS.office.x - 10 - k * 3.2, PORT_SPOTS.office.z + 4.5, Math.PI, { kinds: k % 2 ? ['van', 'sedan', 'wagon'] : COMMON }));
    add(spotNear(DOCK.x0 + 34, DOCK.z0 + 14, Math.PI / 2, { kinds: ['van', 'suv'] })); add(spotNear(DOCK.x0 + 34, DOCK.z0 + 18, Math.PI / 2, { kinds: COMMON }));
    // свой гараж: после покупки у ворот всегда ждёт машина
    { const p = placeById('hq'); if (p) add(spotNear(p.x - 8.5, p.z - 0.4, Math.PI / 2, { kinds: RICH, when: () => S.hq, tag: 'hq', near: 18 })); }
    return L.filter(s => !rampLane(s.x, s.z)); // на разгоне и посадке у трамплинов машины не стоят (этап 10.2: у автосалона «Порт» и стоянки на набережной)
  }
  // машина задания: встаёт у входа места, вдоль фасада; что там стояло — убирается
  spawnJobCar(kind, paint, at) {
    const p = at.p, nx = p ? p.nx : 0, nz = p ? p.nz : 1, ax = nz, az = -nx, a = Math.atan2(ax, az), V = this.vehicles;
    const s = spotNear(at.x - nx * 0.9 + ax * 6.5, at.z - nz * 0.9 + az * 6.5, a) || { x: at.x + ax * 6.5, z: at.z + az * 6.5, a };
    for (const c of [...V.list]) if (c !== this.hero.car && Math.hypot(c.x - s.x, c.z - s.z) < 5.5) V.remove(c);
    for (const sp of V.spots) if (Math.hypot(sp.x - s.x, sp.z - s.z) < 5.5) sp.cool = V.time + 900;
    const car = V.spawn(kind, paint, s.x, s.z, s.a, { tag: 'job' }); car.keep = 1e9; car.alarmed = true;
    return car;
  }
  // ---------- предметы по городу ----------
  staticPickups() {
    const P = this.pickups, ok = (x, z) => { const s = surface(x, z); if (s === 'water') return false; const q = { x, z }; pushOut(q, 0.5, false); return Math.hypot(q.x - x, q.z - z) < 0.05; };
    const at = (kind, x, z, o) => { for (const [dx, dz] of [[0, 0], [1.5, 0], [-1.5, 0], [0, 1.5], [0, -1.5], [2.5, 2.5], [-2.5, -2.5]]) if (ok(x + dx, z + dz)) return P.add(kind, x + dx, z + dz, o); return null; };
    const side = (id, d, kind, o) => { const p = placeById(id); if (p) at(kind, p.x - p.nz * d, p.z + p.nx * d, o); };
    side('hospital', 3.4, 'health', { respawn: 150 }); side('home', 3.4, 'health', { respawn: 150 }); side('hq', 4.2, 'health', { respawn: 150 }); side('club', -4, 'health', { respawn: 200 });
    side('light', 4, 'armor', { respawn: 300 }); side('yacht', 4, 'armor', { respawn: 300 }); side('radio', 4, 'armor', { respawn: 300 });
    side('cafe', -4.5, 'bat', { respawn: 400 });
    side('luna', 4, 'health', { respawn: 150 }); side('guns2', 4, 'armor', { respawn: 300 }); at('sniper', MAST.x + 6, MAST.z + 5, { respawn: 600, val: 5 }); at('smg', 210, -553, { respawn: 420, val: 60 }); // Северный берег (этап 27)
    if (PORT_SPOTS.office) at('smg', PORT_SPOTS.office.x + 5, PORT_SPOTS.office.z + 1.5, { respawn: 420, val: 60 });
    at('shotgun', DOCK.x1 - 9, DOCK.z1 - 9, { respawn: 420, val: 10 });
    at('grenade', DOCK.x0 + 10, DOCK.z1 - 14, { respawn: 420, val: 2 }); side('gas', -5, 'molotov', { respawn: 420, val: 2 }); side('light', -4, 'sniper', { respawn: 600, val: 5 }); // этап 25
    { const pier = LANDS.find(l => l.id === 'pier'); if (pier) at('pistol', pier.x1 - 4, (pier.z0 + pier.z1) / 2, { respawn: 360, val: 24 }); }
    // значки полиции (минус звезда розыска) — на углах кварталов
    const hv = i => RT[VT[i]].hw, hh = j => RT[HT[j]].hw;
    for (const [i, j] of [[1, 1], [2, 4], [0, 3], [1, 5], [7, 1], [8, 4], [6, 3], [7, 5], [4, 3], [5, 2]]) { const x = VX[i] + hv(i) + 2.3, z = HZ[j] + hh(j) + 2.3; if (surface(x, z) === 'walk') at('bribe', x, z, { respawn: 240 }); }
    // розовые фламинго — десять тайников по краям города
    const F = [];
    { const pier = LANDS.find(l => l.id === 'pier'), mar = LANDS.find(l => l.id === 'marina' || l.id === 'marina0'), lt = placeById('light'), lane = blocks.find(b => b.lane);
      if (pier) F.push([pier.x1 - 2.5, pier.z0 + 1.6]); if (mar) F.push([mar.x0 + 2, (mar.z0 + mar.z1) / 2]);
      F.push([PORT.x0 + 5, PORT.z1 - 26], [DOCK.x1 - 5, DOCK.z0 + 24], [STAR.x0 + 2.6, STAR.z0 + 2.6], [STAR.x1 - 2.6, STAR.z1 - 2.6], [MAIN.x0 + 2.6, MAIN.z0 + 2.6], [EAST.x1 - 2.6, EAST.z0 + 2.6], [BEACH.x0 + 16, BEACH.z1 - 12], [BEACH.x0 + 14, BEACH.z0 + 12], [MAIN.x0 + 2.6, MAIN.z1 - 2.6], [EAST.x0 + 2.6, EAST.z1 - 2.6]);
      if (lt) F.push([lt.x - lt.nz * 7, lt.z + lt.nx * 7]); if (lane) F.push([lane.lane.x1 - 3, lane.lane.z + 3.4]); }
    this.flams = [];
    for (const [x, z] of F) { if (this.flams.length >= 10) break; const id = 'f' + this.flams.length; if (!ok(x, z)) continue; this.flams.push(id); if (!this.S.flam[id]) at('flam', x, z, { id, size: 1.05 }); }
    for (const [x, z] of [...FLAMS40, ...FLAMS_N]) { const id = 'f' + this.flams.length; if (!ok(x, z)) continue; this.flams.push(id); if (!this.S.flam[id]) at('flam', x, z, { id, size: 1.05 }); } // ещё сорок (этап 10.2)
  }
  // буи (этап 6): граница купания вдоль пляжа — жёлтые; фарватер у марины и у причала порта — красно-белые
  buoyList() {
    const L = [];
    for (let z = BEACH.z0 + 14; z < BEACH.z1 - 12; z += 19) L.push({ x: BEACH.x1 + 9, z });
    const mar = LANDS.filter(l => l.id === 'marina'); if (mar.length) { const x0 = Math.min(...mar.map(l => l.x0)), z0 = Math.min(...mar.map(l => l.z0)), z1 = Math.max(...mar.map(l => l.z1)); for (const dz of [-10, 4, 18]) L.push({ x: x0 - 9, z: (z0 + z1) / 2 + dz, red: true }); }
    for (const dx of [-14, 0, 14]) L.push({ x: (DOCK.x0 + DOCK.x1) / 2 + dx, z: DOCK.z1 + 12, red: true });
    return L.filter(o => surface(o.x, o.z) === 'water');
  }
  // катера ходят по открытой воде: океан за пляжем, северная бухта, южный залив
  boatWays() {
    const B = this.boats.list, way = (b, o) => Object.assign(b, o, { rx: o.axis === 'x' ? o.L + o.r : o.r, rz: o.axis === 'x' ? o.r : o.L + o.r, P: 4 * o.L + 2 * Math.PI * o.r });
    if (B[0]) way(B[0], { cx: (MAIN.x1 + EAST.x0) / 2, cz: MAIN.z0 - 62, axis: 'x', L: 120, r: 12, v: 6 });
    if (B[1]) way(B[1], { cx: (DOCK.x1 + EAST.x0) / 2 + 20, cz: EAST.z1 + 70, axis: 'x', L: 90, r: 9, v: 6.5 });
    if (B[2]) way(B[2], { cx: BEACH.x1 + 46, cz: 0, axis: 'z', L: 150, r: 10, v: 4 });
    if (B[3]) way(B[3], { cx: (STAR.x1 + EAST.x0) / 2, cz: 0, axis: 'z', L: 44, r: 6.5, v: 8 }); // катер в заливе между Фламинго и Бич-Айлендом (этап 6)
  }
  // ---------- начало игры, сохранение ----------
  spawnHero(first) {
    const S = this.S, h = this.hero, p = placeById('home') || PLACES[0];
    h.mode = 'foot'; h.car = null; h.boat = null; h.stopSwim(); h.health = clamp(S.health || 100, 30, 100); h.armor = S.armor || 0; h.weapon = S.guns[S.cur] ? S.cur : 'fist'; h.p.fall = 0; h.p.sink = 0; h.p.vis = true; h.p.act = null; this.board.clear();
    h.place(p.x + p.nx * 1.4 - p.nz * 1.6, p.z + p.nz * 1.4 + p.nx * 1.6, Math.atan2(p.nx, p.nz));
    const at = first && this.posOk(S.pos) ? S.pos : null; // «Продолжить» (этап 11): там, где было последнее автосохранение
    if (at) h.place(at.x, at.z, at.a || 0);
    this.cam.x = h.x; this.cam.z = h.z; this.zoom = S.set.zoom * FOOT_ZOOM; this.lastLand.x = h.x; this.lastLand.z = h.z;
    this.ui.setMoney(S.money, true); this.ui.setStars(0); this.ui.setHealth(h.health, h.armor); this.ui.setWeapon(h.weapon, S.ammo[h.weapon] || 0);
    if (at && at.car && CARS[at.car]) { // был в машине — та же машина, герой за рулём
      const c = this.vehicles.spawn(at.car, at.paint != null ? at.paint : null, at.x, at.z, at.a || 0, at.tag ? { tag: at.tag } : {});
      if (c) { c.mine = true; if (at.tag === 'hero' && this.applyGarage) this.applyGarage(c); h.place(c.x + Math.cos(c.a) * 1.7, c.z - Math.sin(c.a) * 1.7, 0); this.enter(); if (h.car === c) this.board.clear(); }
    }
    if (first && S.mission === 0 && !at) this.ui.objective('Жёлтый круг у отеля «Солана» — первое дело');
  }
  // можно ли начать там, где сохранились: суша (пешком — не внутри квартала), в пределах города
  posOk(p) {
    if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.z)) return false;
    const sf = surface(p.x, p.z); if (sf === 'water' || sf === 'block' || (p.car && !['road', 'walk', 'sand', 'yard', 'wood'].includes(sf))) return false;
    const q = { x: p.x, z: p.z }; pushOut(q, 0.4); return Math.hypot(q.x - p.x, q.z - p.z) < 0.5;
  }
  // запомнить место героя для «Продолжить» (этап 11): пешком или в машине; в катере, в воде, в деле и в розыске — нет
  savePos() {
    const h = this.hero, S = this.S;
    if (h.down || h.swim || h.mode === 'boat' || this.missions.cur || this.police.stars || this.places.rob) return;
    if (this.inside.cur) { const m = this.heists.door(this.heists.run ? 'run' : 'base'); if (m) S.pos = { x: +m.x.toFixed(2), z: +m.z.toFixed(2), a: +Math.atan2(m.nx, m.nz).toFixed(3), car: null }; return; } // в номере или на деле — у двери (этап 30)
    if (this.shops.cur) { const H = this.shops.cur; S.pos = { x: +H.x.toFixed(2), z: +H.z.toFixed(2), a: +Math.atan2(H.n.x, H.n.z).toFixed(3), car: null }; return; } // в магазине — у его двери (этап 29)
    if (h.mode === 'car' && h.car && !h.car.dead) { const c = h.car; S.pos = { x: +c.x.toFixed(2), z: +c.z.toFixed(2), a: +c.a.toFixed(3), car: c.kind, paint: c.paint != null ? c.paint : null, tag: c.tag === 'hero' || c.tag === 'hq' ? c.tag : null }; }
    else if (h.mode === 'foot') S.pos = { x: +h.x.toFixed(2), z: +h.z.toFixed(2), a: +h.a.toFixed(3), car: null };
  }
  // новая игра или «продолжить»: мир возвращается к началу дня героя
  restart() {
    const V = this.vehicles; if (this.hero.car) this.leaveCar(true); if (this.hero.boat) this.leaveBoat(true); this.fleet.reset();
    for (const c of [...V.list]) V.remove(c); for (const s of V.spots) { s.car = null; s.cool = 0; }
    this.police.clear(true); if (this.places.rob) this.places.endRob(false); this.halls.close(); this.shops.close(); this.shops.go = null; this.life.clear(); this.places.bagT = 0; this.hero.p.look.bag = HERO_BAG; this.styleOn = null; this.applyStyle();
    this.pursuit.clear(); this.nades.clear(); this.blocks.clear(); this.heli.off(); this.heli.cool = 0; this.citizens.reset(); this.shopAlarm = null; for (const G of this.gangs.list) { G.hostile = false; for (const a of G.members) { a.hostile = false; if (a.st === 'down') this.foes.revive(a); } }
    this.heists.reset(); this.missions.reset(); // дело и всё, что оно расставило (враги, машины-цели, люди), — убрать сразу
    this.places.syncBiz(); this.achQ.length = 0; // своё кафе не грабят: круг налёта прячется; очередь наград — с чистого листа (этап 10.3)
    for (const it of [...this.pickups.list]) if (!it.respawn && it.kind !== 'flam') this.pickups.remove(it);
    for (const it of this.pickups.list) if (it.kind === 'flam' && this.S.flam[it.id]) this.pickups.remove(it);
    this.myCar = null; this.mug = null; this.deadT = 0; this.route = null; this.wp = null; this.stopT = 0; this.slowT = 0; this.alarmAt = {}; this.lateQ.length = 0;
    if (this.knock) { this.knock.reset(); this.crates.reset(); } this.fx.chunks.clear(); this.peds.resetVendors(); this.shopGlass.reset(); // продавцы — у своих прилавков, витрины целы (этап 12)
    this.spawnHero(true);
  }
  // ---------- розыск ----------
  onStars(n, up) {
    const S = this.S; this.ui.setStars(n);
    if (up) { this.sound.play('star'); if (n === 1) this.ui.toast('Вас ищет полиция! Скройтесь с глаз — или перекрасьте машину', 3.4, 'bad'); else if (n === 3) this.ui.toast('Три звезды: полиция стреляет на поражение и таранит', 3.2, 'bad'); else if (n === 5) this.ui.toast('Пять звёзд! За вами весь участок', 3.2, 'bad'); S.stats.best = Math.max(S.stats.best, n); }
  }
  // полицейский стреляет в героя
  copFire(ag, gun) {
    const h = this.hero, p = ag.p, d = Math.hypot(h.x - p.x, h.z - p.z), smg = gun === 'smg';
    if (d < 60) this.fightK = (this.fightK || 0) + 1; // по герою стреляют — музыка перестрелки (этап 18)
    this.sound.play(smg ? 'smg' : 'shot', 0.75 * this.vol(p.x, p.z, 70), this.pan(p.x, p.z));
    const mx = p.x + Math.sin(p.a) * 0.6, mz = p.z + Math.cos(p.a) * 0.6, my = p.y + 1.25 - (p.duck || 0); this.fx.muzzle(mx, my, mz, Math.sin(p.a), Math.cos(p.a), 0.8, this.night);
    let chance = clamp(0.62 - d * 0.018, 0.14, 0.6); if (h.mode === 'car' || h.mode === 'boat') chance = 0.75; else if (h.swim) chance *= 0.6; else if (h.speed > 3.5) chance *= 0.55; if (h.dodge) chance *= 0.15; else if (h.rise || h.jmp) chance *= 0.5; else if (h.foot && h.duck > 0.2) chance *= 0.72; if (h.take) chance *= 0.4; // в отскоке (этап 14), присел (этап 25)
    const ck = this.coverK(p.x, p.z); chance *= ck; // в укрытии (этап 14.3)
    const hit = this.R() < chance, ox = hit ? 0 : (this.R() - 0.5) * 2.6, oz = hit ? 0 : (this.R() - 0.5) * 2.6;
    if (!hit && ck < 1 && (h.cover || (h.duck > 0.25 && this.coverFind(h.x, h.z, 1.3))) && this.R() < 0.8) { // пуля — в укрытие: искры и звон по машине или стене, Рико не задело
      const c = h.cover || this.coverFind(h.x, h.z, 1.3), y = c.low ? 0.75 + this.R() * 0.4 : 0.9 + this.R() * 0.9, sx = c.x - c.nz * (this.R() - 0.5) * 1.2, sz = c.z + c.nx * (this.R() - 0.5) * 1.2;
      this.fx.tracer(mx, my, mz, sx, y, sz, [1, 0.8, 0.55]); this.fx.impact(sx, y, sz, -c.nx, -c.nz, true); this.say('ping', sx, sz, 0.55); this.S.stats.coverBlock = (this.S.stats.coverBlock || 0) + 1; return;
    }
    this.fx.tracer(mx, my, mz, h.x + ox, 1.0, h.z + oz, [1, 0.8, 0.55]);
    if (!hit && h.foot && this.R() < 0.4) this.sound.play('whizz', 0.5 + this.R() * 0.3, this.pan(h.x + ox * 3, h.z + oz * 3)); // просвистела мимо (этап 25)
    if (!hit) { if (surface(h.x + ox, h.z + oz) === 'water') this.fx.drip(h.x + ox, h.z + oz); else this.fx.impact(h.x + ox, 0.2, h.z + oz, 0, 0, true); if (this.R() < 0.3) this.say('ping', h.x + ox, h.z + oz, 0.5); return; }
    if (h.mode === 'boat') { h.boat.hurt(smg ? 3 : 4); this.fx.impact(h.boat.x, h.boat.y + 0.9, h.boat.z, p.x - h.x, p.z - h.z, true); this.sound.play('ping', 0.7); if (this.R() < 0.3) this.hurtHero(smg ? 3 : 5, p.x, p.z); return; }
    if (h.mode === 'car') { h.car.hurt(smg ? 5 : 8); this.fx.impact(h.car.x, 0.9, h.car.z, p.x - h.x, p.z - h.z, true); this.sound.play('ping', 0.7); { const l = d || 1; this.breakGlass(h.car, h.car.x, h.car.z, (h.x - p.x) / l, (h.z - p.z) / l); } if (this.R() < 0.22) this.hurtHero(smg ? 3 : 5, p.x, p.z); }
    else this.hurtHero(smg ? 6 : 10, p.x, p.z);
  }
  hurtHero(d, fx, fz) {
    if (fx !== undefined) this.hurtFrom = { x: fx, z: fz };
    const h = this.hero; if (h.down || this.god) return;
    if (h.hurt(d) > 0 || d > 0) { this.ui.hurtFlash(); this.shake = Math.max(this.shake, 0.25); if (h.mode === 'foot' && !h.swim && d >= 4) this.people.hitOnce(h.p); }
    this.ui.setHealth(h.health, h.armor); void fx; void fz;
  }
  // ---------- герой и машины ----------
  // что рядом можно завести: настоящая машина или машина потока (её водителя придётся выкинуть)
  findCar() {
    const h = this.hero; let best = null, bd = 2.3;
    for (const c of this.vehicles.list) { if (c.dead || c.burn > 0) continue; const d = this.distCar(c, h.x, h.z); if (d < bd) { bd = d; best = { c, t: false }; } }
    for (const c of this.traffic.cars) { if (c.v > 7.5 || Math.abs(c.x - h.x) > 8 || Math.abs(c.z - h.z) > 8) continue; const d = this.distCar(c, h.x, h.z); if (d < bd) { bd = d; best = { c, t: true }; } }
    return best;
  }
  distCar(c, x, z) { const fx = Math.sin(c.a), fz = Math.cos(c.a), dx = x - c.x, dz = z - c.z, f = dx * fx + dz * fz, l = dx * fz - dz * fx; return Math.hypot(Math.max(0, Math.abs(f) - (c.len || 4.4) / 2), Math.max(0, Math.abs(l) - (c.wid || 1.8) / 2)); }
  // водитель вылетает из машины и убегает (или лезет в драку); полицейский — берётся за героя
  eject(c, cop) {
    const h = this.hero, fx = Math.sin(c.a), fz = Math.cos(c.a), sd = ((h.x - c.x) * fz - (h.z - c.z) * fx) >= 0 ? -1 : 1; // с другой стороны от героя
    let x = c.x + fz * sd * (c.wid / 2 + 0.8), z = c.z - fx * sd * (c.wid / 2 + 0.8);
    if (surface(x, z) === 'water') { x = c.x - fz * sd * (c.wid / 2 + 0.8); z = c.z + fx * sd * (c.wid / 2 + 0.8); if (surface(x, z) === 'water') return; }
    if (cop) { if (this.police.stars > 0) this.police.addCop(x, z, c.a, {}); return; }
    if (this.peds.walkers.length > this.walkers0 + 14) return;
    let path = null, bd = 1e9, bs = 0; const o = { x: 0, z: 0 };
    for (const q of this.peds.paths) { if (q.beach || q.busy) continue; const s = this.peds.project(q, x, z); this.peds.at(q, s, o); const d = Math.hypot(o.x - x, o.z - z); if (d < bd) { bd = d; path = q; bs = s; } }
    const w = path && this.peds.spawn(path, bs); if (!w) return;
    w.cop = false; w.p.x = x; w.p.z = z; w.p.y = groundY(x, z); w.cash = this.R.int(15, 90);
    if (w.brave && !w.fem && !h.armed) { w.st = 'fight'; w.t = 0; w.hitT = 0.7; } else this.peds.flee(w, h.x, h.z, 9);
  }
  enter() {
    const h = this.hero;
    if (h.mode === 'car') { this.leaveCar(false); return; }
    if (h.mode === 'boat') { this.leaveBoat(false); return; }
    if (h.mode !== 'foot' || this.places.rob) return;
    const b = this.fleet.near(h.x, h.z), f = h.swim ? null : this.findCar();
    if (b && (!f || hullDist(b, h.x, h.z) < this.distCar(f.c, h.x, h.z))) { this.boardBoat(b); return; } // катер ближе машины — в катер
    if (!f) return;
    let car = f.c;
    if (f.t) { // машина потока: водителя — вон
      const c = f.c, cop = c.cop;
      this.police.crime(cop ? 'copcar' : 'jack', c.x, c.z, cop); this.eject(c, cop);
      car = this.vehicles.adopt(c, this.traffic); car.hot = true; this.sound.play('scream', cop ? 0 : this.R() < 0.5 ? 1 : 0, this.pan(c.x, c.z));
    } else if (car.alarmed && car.tag !== 'job') { car.alarmed = false; this.police.crime('alarm', car.x, car.z, true); this.sound.play('alarm', 1); this.ui.toast('Сигнализация! Полиция уже едет', 2.6, 'bad'); }
    if (!car.mine) { car.mine = true; if (car.tag !== 'hero' && car.tag !== 'hq') this.S.stats.cars++; }
    if (car !== this.lastDrove && this.police.swap()) this.ui.toast('Другая машина — полиция ищет не ту', 2.4, 'good'); // смена машины, пока не видят (этап 9)
    this.lastDrove = car;
    const from = { x: h.x, z: h.z, y: h.p.y };
    h.leaveCover(); h.mode = 'car'; h.car = car; h.p.vis = false; h.p.act = null; h.p.gun = 0; h.p.moving = false; this.mug = null;
    car.driver = 'player'; car.setLive(true, true); car.awake = 0; this.rider = this.people.addRider(car, 0, { look: this.heroLook(false) }); this.myCar = car;
    this.board.enter(car, from, HERO_LOOK, this.rider);
    this.sound.play('door_close'); this.sound.play('engine_start'); this.sound.setScene('drive'); this.dfx.clear();
    this.ui.root.classList.add('incar'); this.ui.el('tb-enter').textContent = 'Выйти'; this.missions.event('incar', car);
    if (!this.S.set.seenCar) { this.S.set.seenCar = true; this.ui.toast(this.input.touch ? 'Стик — «куда тянешь, туда и едет». «Выйти» — справа' : `${this.K('up')} ${this.K('left')} ${this.K('down')} ${this.K('right')} — газ и руль, ${this.K('act')} — ручник, ${this.K('enter')} — выйти`, 4.2); }
  }
  // выйти из машины: у левой двери, не вышло — у правой, сзади, спереди. force — выйти любой ценой (взрыв, арест, сдача на экспорт)
  leaveCar(force) {
    const h = this.hero, car = h.car; if (!car) return false;
    if (!force && car.speed > 9) { this.ui.toast('Слишком быстро — притормозите', 1.6, 'bad'); return false; }
    const fx = Math.sin(car.a), fz = Math.cos(car.a), C = [car.doorPoint(1, { x: 0, z: 0 }), car.doorPoint(-1, { x: 0, z: 0 }), { x: car.x - fx * (car.len / 2 + 0.9), z: car.z - fz * (car.len / 2 + 0.9) }, { x: car.x + fx * (car.len / 2 + 0.9), z: car.z + fz * (car.len / 2 + 0.9) }];
    let spot = null, side = 1; // дверь, у которой герой окажется: 1 — водительская, −1 — пассажирская (её и откроет высадка), 0 — у багажника или капота
    for (let k = 0; k < C.length; k++) { const c = C[k]; if (surface(c.x, c.z) === 'water') continue; const q = { x: c.x, z: c.z }; pushOut(q, 0.36); if (Math.hypot(q.x - c.x, q.z - c.z) > 0.9 || surface(q.x, q.z) === 'water') continue;
      if (this.vehicles.list.some(o => o !== car && this.distCar(o, q.x, q.z) < 0.35) || this.traffic.cars.some(o => Math.abs(o.x - q.x) < 6 && Math.abs(o.z - q.z) < 6 && this.distCar(o, q.x, q.z) < 0.3)) continue; spot = q; side = k === 0 ? 1 : k === 1 ? -1 : 0; break; }
    if (!spot) { if (!force) { this.ui.toast('Двери не открыть — отъедьте от стены', 1.8, 'bad'); return false; } spot = { x: car.x, z: car.z }; }
    const v = car.speed;
    car.driver = null; car.setLive(false, false); car.keep = this.vehicles.time + (surfaceR(car.x, car.z) === 'road' ? 40 : 240); car.awake = 1.5; // брошенную посреди дороги увезут быстро — иначе затор
    if (this.rider) { this.people.removeRider(this.rider); this.rider = null; }
    h.mode = 'foot'; h.car = null; h.p.vis = true; h.place(spot.x, spot.z, car.a, (car.el || 0) + 0.4); h.cool = 0.25; this.board.exit(car, side || 1); this.carfx.bank();
    if (v > 4.5 && !force) { this.hurtHero((v - 4.5) * 3, car.x, car.z); if (!h.down && v > 0.1) h.knock(car.vx / v, car.vz / v, Math.min(7, v * 0.65)); } // выпрыгнул на ходу — летит по ходу машины и валится, а не стоит как вкопанный (0.24.0)
    this.sound.play('door_open'); this.sound.setScene('foot'); this.sound.engine(0, 0, 0, false);
    this.ui.root.classList.remove('incar'); this.ui.el('tb-enter').textContent = 'Сесть'; this.ui.setSpeed(null);
    return true;
  }
  // ---------- катер и гидроцикл (этап 8) ----------
  // сесть: с причала или прямо из воды; руль — как у машины («куда тянешь — туда плывёт»)
  boardBoat(b) {
    const h = this.hero;
    if (h.swim) h.stopSwim();
    h.leaveCover(); h.mode = 'boat'; h.boat = b; h.car = null; h.p.vis = false; h.p.act = null; h.p.gun = 0; h.p.moving = false; this.mug = null;
    b.driver = 'player'; this.rider = this.people.addRider(b, 0, { look: this.heroLook(false) }); this.fleet.stats.boarded++;
    this.sound.play('engine_start'); this.sound.play('splash', 0.35); this.sound.setScene('drive');
    this.ui.root.classList.add('incar'); this.ui.el('tb-enter').textContent = 'Выйти'; this.missions.event('inboat', b);
    if (!this.S.set.seenBoat) { this.S.set.seenBoat = true; this.ui.toast(this.input.touch ? `${b.S.name}: стик — куда тянешь, туда и плывёт. «Выйти» — на причал или в воду` : `${b.S.name}: ${this.K('up')} ${this.K('left')} ${this.K('down')} ${this.K('right')} — газ и руль, ${this.K('act')} — резкий поворот, ${this.K('enter')} — выйти на причал или в воду`, 4.4); }
  }
  // выйти: на причал или берег рядом с бортом, а если суши нет — в воду (дальше вплавь). force — любой ценой (взрыв, арест, лодка тонет)
  leaveBoat(force) {
    const h = this.hero, b = h.boat; if (!b) return false;
    if (!force && b.speed > 6) { this.ui.toast('Слишком быстро — сбавьте ход', 1.6, 'bad'); return false; }
    const fx = Math.sin(b.a), fz = Math.cos(b.a), lx = fz, lz = -fx; let spot = null;
    for (const d of [0.5, 1.0, 1.5, 2.0, 2.6]) {
      for (const [sx, sz] of [[lx, lz], [-lx, -lz], [fx, fz], [-fx, -fz]]) {
        const ext = sx === fx || sx === -fx ? b.len / 2 : b.wid / 2, x = b.x + sx * (ext + d), z = b.z + sz * (ext + d);
        if (surface(x, z) === 'water' || seaAt(x, z)) continue; const q = { x, z }; pushOut(q, 0.36); if (Math.hypot(q.x - x, q.z - z) > 0.6 || surface(q.x, q.z) === 'water' || seaAt(q.x, q.z)) continue; spot = q; break; // на причал или берег, не на мост над головой
      }
      if (spot) break;
    }
    b.driver = null; if (this.rider) { this.people.removeRider(this.rider); this.rider = null; }
    h.mode = 'foot'; h.boat = null; h.p.vis = true; h.cool = 0.25;
    if (spot) h.place(spot.x, spot.z, b.a);
    else { // в воду у борта (со стороны, где нет другой лодки)
      let x = b.x + lx * (b.wid / 2 + 0.7), z = b.z + lz * (b.wid / 2 + 0.7); if (this.fleet.all().some(o => o !== b && hullDist(o, x, z) < 0.6)) { x = b.x - lx * (b.wid / 2 + 0.7); z = b.z - lz * (b.wid / 2 + 0.7); }
      h.startSwim(x, z, b.a, true); this.fx.splash(x, z);
    }
    this.sound.play(spot ? 'door_open' : 'splash', spot ? 0.5 : 0.8); this.sound.setScene('foot'); this.sound.engine(0, 0, 0, false);
    this.ui.root.classList.remove('incar'); this.ui.el('tb-enter').textContent = 'Сесть'; this.ui.setSpeed(null);
    return true;
  }
  // есть ли суша у борта (подсказка «выйти на причал / в воду»)
  leaveSpot() { const b = this.hero.boat; if (!b) return false; const fx = Math.sin(b.a), fz = Math.cos(b.a); for (const d of [1.0, 2.0]) for (const s of [1, -1]) { const x = b.x + fz * s * (b.wid / 2 + d), z = b.z - fx * s * (b.wid / 2 + d); if (surface(x, z) !== 'water' && !seaAt(x, z)) return true; } return false; }
  carSunk(c) {
    this.fx.splash(c.x, c.z); this.sound.play('splash', 1, this.pan(c.x, c.z));
    if (this.hero.car === c) { // герой выбирается на берег — туда, где в последний раз была земля под колёсами
      const h = this.hero; if (this.rider) { this.people.removeRider(this.rider); this.rider = null; }
      c.driver = null; h.mode = 'foot'; h.car = null; h.p.vis = true; h.place(this.lastLand.x, this.lastLand.z, h.a);
      { const q = { x: h.x, z: h.z }; pushOut(q, 0.4); h.place(q.x, q.z, h.a); }
      this.sound.setScene('foot'); this.sound.engine(0, 0, 0, false); this.ui.root.classList.remove('incar'); this.ui.el('tb-enter').textContent = 'Сесть'; this.ui.setSpeed(null); this.fade(0.7);
      this.ui.toast('Машина утонула. Вы выбрались на берег', 3.2, 'bad'); this.hurtHero(12, c.x, c.z);
    }
    if (this.myCar === c) this.myCar = null;
    this.missions.event('carlost', c);
  }
  // машина потока разбита: становится настоящей и загорается
  wreck(c) {
    this.eject(c, c.cop);
    const car = this.vehicles.adopt(c, this.traffic); car.hurt(1e5); this.missions.event('wrecked', { from: c, car }); return car;
  }
  // трюк засчитан: в первый раз — премия; все десять — большая премия; лучшая длина прыжка — в сохранении
  // подсказка обучения: один раз за всё время (не за игру); true — показана
  tip(id) {
    if (this.noTips) return false; const T = this.S.set.tips || (this.S.set.tips = {}); if (T[id] || !TIPS[id]) return false;
    T[id] = 1; this.ui.toast(TIPS[id](this.input.touch, (a) => this.K(a)), 6, 'tip'); return true;
  }
  // отдача (этап 11.2): геймпад с вибромоторами (vibrationActuator в Chrome и Edge, hapticActuators в Firefox); на телефоне —
  // вибрация (Android; iPhone её не даёт) только на сильных толчках. Слабая отдача не перебивает идущую сильную
  rumble(strong, weak, ms) {
    if (this.S.set.rumble === false || this.noRumble) return false;
    const now = performance.now(); if (now < (this.rumbleT || 0) && strong <= (this.rumbleS || 0)) return false;
    this.rumbleT = now + ms * 0.6; this.rumbleS = strong;
    try {
      const gp = navigator.getGamepads ? [...navigator.getGamepads()].find(g => g && g.connected) : null, va = gp && (gp.vibrationActuator || (gp.hapticActuators && gp.hapticActuators[0]));
      if (va && va.playEffect) { const p = va.playEffect('dual-rumble', { startDelay: 0, duration: Math.round(ms), weakMagnitude: weak, strongMagnitude: strong }); if (p && p.catch) p.catch(() => {}); this.rumbles = (this.rumbles || 0) + 1; return true; }
      if (va && va.pulse) { va.pulse(strong, Math.round(ms)); this.rumbles = (this.rumbles || 0) + 1; return true; }
      if (this.input.touch && navigator.vibrate && strong >= 0.45) { navigator.vibrate(Math.round(ms * 0.5)); this.rumbles = (this.rumbles || 0) + 1; return true; }
    } catch (e) { this.noRumble = true; }
    return false;
  }
  // метка на карте (этап 11): щелчок по карте паузы; щелчок рядом с меткой — убрать. Стрелки ведут к ней, когда нет цели дела
  setWaypoint(x, z) {
    if (this.wp && Math.hypot(this.wp.x - x, this.wp.z - z) < 14) this.wp = null; else this.wp = { x, z, name: 'Метка', wp: true };
    this.target = this.goal(); this.routeT = 0; return this.wp;
  }
  // куда вести: цель дела; без дела — метка, если есть (жёлтый круг следующего дела стрелок не даёт)
  goal() { const t = this.missions.target(); if (t && !t.job) return t; const q = this.heists && this.heists.target(); if (this.inside && this.inside.cur) return q; return this.wp || q || t; // налёт ведёт к подготовке и к двери (этап 30)
  }
  // итоги (этап 10.3): счётчики, «100 %» по разделам
  progress() {
    const c = counters(this.S, { flams: this.flams, robIds: PLACES.filter(p => p.kind === 'rob').map(p => p.id) }), P = percent(c); c.pct = P.total;
    return { c, P };
  }
  // цифры для экрана итогов: [подпись, значение]
  statsNums() {
    const S = this.S, st = S.stats, h = Math.floor(S.playT / 3600), m = Math.floor(S.playT / 60) % 60, km = ((st.dist || 0) / 1000).toFixed(1).replace('.', ',');
    return [['В игре', `${h} ч ${m} мин`], ['Заработано', fmt$(st.earned || 0)], ['Добыча налётов', fmt$(st.loot)], ['Налётов', st.robs], ['Угнано машин', st.cars], ['Сдано на экспорт', st.exported],
      ['Убито', st.kills], ['Полицейских', st.cops], ['Громил из банд', st.gangs || 0], ['Сбито вертолётов', st.helis || 0], ['Лучший розыск', st.best ? '★'.repeat(st.best) : 'нет'], ['Задержан / погиб', `${st.busted} / ${st.wasted}`],
      ['Проехано', `${km} км`], ['Гонок выиграно', st.races || 0], ['Трюков', st.stunts || 0], ['Такси / скорая', `${S.jobs.taxi || 0} / ${S.jobs.amb || 0}`]];
  }
  // раз в секунду: новые достижения — строкой с наградой; «100 %» — большая премия, один раз
  checkAch() {
    const { c, P } = this.progress(), S = this.S;
    if (P.total >= 100 && !S.full) { S.full = Date.now(); this.pay(FULL_PRIZE); this.sound.play('mission'); this.ui.toast(`Неон-Бэй — ваш: 100 %! Премия +${fmt$(FULL_PRIZE)}`, 5, 'ach'); }
    if (this.ach.check(c)) { this.achQ.push(...this.ach.events); this.ach.events.length = 0; this.save(); }
    this.wantT = this.police.stars ? (this.wantT || 0) + 1 : 0; // секунды погони: подсказка про укрытия — после «Вас ищет полиция!»
    if (!this.achQ.length) { const h = this.hero, mc = this.missions.cur, ms = mc && mc.i >= 0 && mc.m.steps[mc.i];
      this.tip(ms && (ms.type === 'car' || ms.type === 'steal') && h.mode === 'foot' ? 'steal' : '') || (this.wantT >= 6 && this.tip('wanted')) || this.tip(h.armed && h.weapon !== 'bat' ? 'gun' : '') || (S.mission >= 1 && this.tip('map')) || (S.mission >= 3 && this.tip('side')) || (S.money >= 8000 && !Object.keys(S.biz).length && this.tip('biz')); } // обучение (этап 11)
    if (this.achQ.length) { const a = this.achQ.shift(); this.ui.toast(`Новая награда — «${a.name}»`, 4, 'ach'); this.sound.play('mission'); } // по одной в секунду: разом открытые не вытесняют друг друга
  }
  stunt(id, dist) {
    const S = this.S, first = !S.jumps[id], name = RAMP_NAMES[id] || 'трамплин', m = Math.round(dist);
    const old = S.jumps[id] || 0; S.jumps[id] = Math.max(old, m, 1); S.stats.stunts = (S.stats.stunts || 0) + 1;
    if (!first) { this.ui.toast(m > old ? `Прыжок «${name}»: ${m} м — рекорд!` : `Прыжок «${name}»: ${m} м (рекорд — ${old} м)`, 2.4, 'good'); if (m > old) this.save(); return; }
    const n = Object.keys(S.jumps).filter(k => RAMP_NAMES[k]).length, all = n >= RAMP_N, sum = STUNT.prize + (all ? STUNT.all : 0);
    this.pay(sum); this.sound.play('mission');
    this.ui.toast(all ? `Все ${RAMP_N} трюков сделаны! +${fmt$(sum)}` : `Трюк «${name}»: ${m} м · ${n} из ${RAMP_N} · +${fmt$(sum)}`, 3.4, 'good');
    this.save();
  }
  exploded(c) {
    const h = this.hero;
    { const sig = c.sigU ? c.sigU.uSig.value : null; if (sig) sig.w = 1; }
    const inside = h.car === c; if (inside) { this.leaveCar(true); h.health = 0; this.ui.setHealth(0, h.armor); }
    this.blast(c.x, c.z, { R: 7.5, car: c, inside });
    if (this.myCar === c) this.myCar = null;
    this.missions.event('carlost', c);
  }
  // взрыв в точке (этап 25 — общий для машины, гранаты и вертолёта): бьёт и отбрасывает всех в R метрах, сносит мелочь, бьёт стёкла.
  // o: { R, k — сила, car — взорвалась эта машина, own — чья граната (null — Рико), water — на воде, big — огромный }
  blast(x, z, o = {}) {
    const h = this.hero, R = o.R || 7.5, K = o.k || 1, c = o.car || null, mine = !o.own; this.fx.boom(x, z, o.big ? 1.4 : K, !!c || !!o.big); if (this.vol(x, z, 60) > 0) this.hitStop(STOP.boom);
    if (o.water) for (let i = 0; i < 3; i++) this.fx.splash(x + (this.R() - 0.5) * 4, z + (this.R() - 0.5) * 4);
    { const dx = this.cam.x - x, dz = this.cam.z - z, d = Math.hypot(dx, dz) || 1, k = RECOIL.boom * K * this.vol(x, z, 40); this.camK.x += dx / d * k; this.camK.z += dz / d * k; }
    // взрыв сносит всё сбиваемое вокруг и бьёт стёкла соседних машин
    for (const q of queryColliders(x, z, R + 2, _cq)) {
      if (!q.kn || q.dead || q.t !== 1) continue; const dx = q.x - x, dz = q.z - z, d = Math.hypot(dx, dz) || 1; if (d > R + 1) continue;
      const v = 3 + 9 * K * (1 - d / (R + 2));
      if (q.kn.crate) { if (this.crates.smash(q.kn.crate, dx / d * v, dz / d * v, this.fx)) this.smashed(q.kn.crate, false); }
      else if (this.knock) { const tag = this.knock.hit(q, dx / d * v, dz / d * v, true); if (tag) this.knocked(tag, q.x, q.z, v, false); }
    }
    for (const q of [...this.vehicles.list, ...this.traffic.cars]) if (q !== c && Math.hypot(q.x - x, q.z - z) < R + 3) this.breakGlass(q, q.x, q.z, (q.x - x) / R, (q.z - z) / R, 1);
    this.sound.play('explode', 0.35 + 0.65 * this.vol(x, z, 120), this.pan(x, z)); if (this.birds) this.birds.scare(x, z, 45); this.shake = Math.max(this.shake, 1.2 * K * this.vol(x, z, 45));
    this.glassNear(x, z, R + 2); // взрыв бьёт витрины рядом (этап 12)
    this.peds.scare(x, z, 42, 2); if (mine) this.police.crime('boom', x, z);
    const fling = (p, d) => { if (d < R) { const l = d || 1; this.launch(p, (p.x - x) / l, (p.z - z) / l, 3 + 7 * K * (1 - d / R)); } }; // отлетают от взрыва (этап 14)
    const wall = (p) => !c && !o.big && rayHit(x, z, p.x, p.z, true) < 1; // за стеной граната не достаёт
    for (const w of this.peds.walkers) { if (w.st === 'down' || w.held) continue; const d = Math.hypot(w.p.x - x, w.p.z - z); if (d < R && !wall(w.p)) { if (!mine) w.byFoe = true; this.peds.hurt(w, 120 * (1 - d / R), x, z, 'boom'); if (w.st === 'down') fling(w.p, d); } }
    for (const ag of [...this.police.cops]) { if (o.own && o.own.cop) continue; const d = Math.hypot(ag.p.x - x, ag.p.z - z); if (d < R && !wall(ag.p) && this.police.hurt(ag, 130 * (1 - d / R), x, z, false, 'boom')) { if (mine) this.copDown(ag); fling(ag.p, d); } }
    for (const a of this.foes.list) { if (a.st === 'down') continue; const d = Math.hypot(a.p.x - x, a.p.z - z); if (d < R && !wall(a.p)) { this.foes.hurt(a, 130 * (1 - d / R), x, z, 'boom'); if (a.st === 'down') fling(a.p, d); } }
    this.gangs.noise(x, z, 30);
    for (const q of this.vehicles.list) { if (q === c || q.dead) continue; const d = Math.hypot(q.x - x, q.z - z); if (d < R + 1) { q.hurt(85 * (1 - d / (R + 1))); q.shove((q.x - x) / (d || 1), (q.z - z) / (d || 1), 3.5 * K * (1 - d / (R + 1))); } }
    for (const q of [...this.traffic.cars]) { const d = Math.hypot(q.x - x, q.z - z); if (d < R + 1) { q.hp -= 85 * (1 - d / (R + 1)); if (q.hp <= 0) this.wreck(q); else if (!q.cop) q.panic = 8; } else if (d < 40 && !q.cop) q.panic = Math.max(q.panic, 5); }
    if (h.foot && !h.down && !o.inside) { const d = Math.hypot(h.x - x, h.z - z); if (d < R && !wall(h)) { this.hurtHero(90 * (1 - d / R) * (h.cover || h.crouch ? 0.7 : 1), x, z); if (!h.down) { const l = d || 1; h.knock((h.x - x) / l, (h.z - z) / l, 3 + 6 * K * (1 - d / R)); } } } // герой отлетает от взрыва (этап 14)
  }
  // ---------- этап 26: поток рядом с героем, тяжёлые аварии ----------
  // не видно ли точку камере: за кадром, за домом или далеко
  unseen(x, z) {
    const c = this.engine.camera, dx = x - c.position.x, dz = z - c.position.z; if (c.isOrthographicCamera) return Math.hypot(x - this.cam.x, z - this.cam.z) > 62;
    const d = Math.hypot(dx, dz), f = VIEW.f, k = (dx * f.x + dz * f.z) / (d || 1); return d > 190 || k < 0.42 || rayHit(c.position.x, c.position.z, x, z, true) < 0.97;
  }
  // раз в треть секунды одна машина переезжает: издалека — ближе к герою, а если рядом с ним пусто — в кольцо вокруг него
  flowNear(dt) {
    if (this.flowOff || this.inside.cur || (this.flowT = (this.flowT || 0) - dt) > 0) return; this.flowT = FLOW.every; const T = this.traffic, h = this.hero; let near = 0, far = null, fd = 0;
    for (const c of T.cars) { const d = Math.hypot(c.x - h.x, c.z - h.z); if (d < FLOW.R) near++; if (d > fd && d > 140 && T.plain(c) && (!c.cop || d > 260)) { fd = d; far = c; } }
    this.flowN = near; if (!far) return; const want = this.halls.cur || this.shops.cur ? 4 : this.night > 0.6 ? FLOW.near[1] : FLOW.near[0]; if (near >= want + 3 || (near >= want && fd < FLOW.far)) return;
    if (this.unseen(far.x, far.z)) T.move(far, h.x, h.z, FLOW.ring[0], near < want ? FLOW.ring[1] : 190, (x, z) => this.unseen(x, z), near < want ? 0.8 : 0.4);
  }
  // встречная или обогнанная машина пронеслась вплотную: свист мимо уха; трётся бортом — скрежет
  passBy(dt) {
    const h = this.hero, car = h.car; if (!car || car.speed < 9) return; const T = this.traffic;
    const chk = (c, vx, vz) => { const dx = c.x - car.x, dz = c.z - car.z; if (dx * dx + dz * dz > 42 || (c.nmT || 0) > this.time) return; const rel = Math.hypot(vx - car.vx, vz - car.vz), fx = Math.sin(car.a), fz = Math.cos(car.a), al = Math.abs(dx * fx + dz * fz), la = dx * fz - dz * fx; if (rel < 12 || al > 2.2 || Math.abs(la) > 4.2 || (c.bumped || 0) > 0) return; c.nmT = this.time + 2.5; const k = clamp((rel - 8) / 22, 0.2, 1) * clamp(1.6 - (Math.abs(la) - 1.9) * 0.45, 0.35, 1); this.sound.play('passby', k, clamp(-la / 3, -1, 1)); this.S.stats.near = (this.S.stats.near || 0) + 1; };
    for (const c of T.cars) chk(c, c.fx * c.v, c.fz * c.v); for (const c of this.vehicles.list) if (c !== car) chk(c, c.vx, c.vz); void dt;
  }
  canCrash(c) { return this.traffic.plain(c) || (c.cop && c.hot && !c.halt && !(c.out > 0) && !c.swat); }
  // машина потока после тяжёлого удара: летит и крутится по физике, водитель вылезает и ругается или бежит
  crashOff(c, v, push) {
    if (!this.canCrash(c)) return null; const V = this.vehicles, cop = c.cop, hit = c.hitFrom || { x: c.x, z: c.z }, car = V.adopt(c, this.traffic); car.crashed = true; car.haz = true; car.keep = V.time + 40; car.awake = 4;
    if (push) { car.vx += clamp(push.x, -16, 16); car.vz += clamp(push.z, -16, 16); car.yr = clamp(push.r, -5, 5); } const dx = hit.x - car.x, dz = hit.z - car.z, l = Math.hypot(dx, dz) || 1; car.impact = v; car.hit = { x: hit.x, z: hit.z, nx: dx / l, nz: dz / l }; car.hurt((v - 5) * 3.4); if (car.dent) car.dent(car.hit, v); this.carfx.impact(car);
    this.S.stats.crashes = (this.S.stats.crashes || 0) + 1; this.fx.dust(car.x, car.z, 1.2); const L = V.list.filter(q => q.crashed && q !== this.hero.car); if (L.length > CRASH.max) { const o = L.sort((a, b) => Math.hypot(b.x - this.hero.x, b.z - this.hero.z) - Math.hypot(a.x - this.hero.x, a.z - this.hero.z))[0]; if (this.unseen(o.x, o.z) || Math.hypot(o.x - this.hero.x, o.z - this.hero.z) > 70) V.remove(o); }
    this.later(CRASH.out[0] + this.R() * (CRASH.out[1] - CRASH.out[0]), () => { if (car.gone || car.dead || car === this.hero.car || Math.hypot(car.x - this.hero.x, car.z - this.hero.z) > 75) return; this.eject(car, cop); if (cop && this.police.stars > 0) this.eject({ x: car.x, z: car.z, a: car.a + Math.PI, wid: car.wid }, true); });
    return car;
  }
  // удар чужих машин (этап 26): звук, искры, фары
  crashFx(c) { const v = c.impact, k = this.vol(c.x, c.z, 60); if (k <= 0 || (c.crT || 0) > this.time) return; c.crT = this.time + 0.12; this.sound.play(v > 9 ? 'crash_big' : 'crash', k * clamp(v / 9, 0.15, 1), this.pan(c.x, c.z)); if (c.hit) this.dfx.sparks(c.hit.x, c.hit.z, c.hit.nx, c.hit.nz, clamp(v / 10, 0.2, 1), c.el || 0); this.carfx.impact(c); }
  // ---------- этап 25: граната, бутылка, огонь, перезарядка ----------
  // машина, в кузове которой (или ближе pad) точка
  carAt(x, z, pad = 0) { for (const c of this.vehicles.list) if (!c.gone && Math.abs(c.x - x) < 5 && Math.abs(c.z - z) < 5 && this.distCar(c, x, z) <= pad) return c; for (const c of this.traffic.cars) if (Math.abs(c.x - x) < 6 && Math.abs(c.z - z) < 6 && this.distCar(c, x, z) <= pad) return c; return null; }
  reloadKey() { const h = this.hero; if (h.mode !== 'foot' || h.down) return false; return h.startReload(this.S); }
  // куда бросать: под курсором, в середине экрана от третьего лица, а с кнопок — в ближнего врага впереди или на десять метров вперёд
  throwPt(W) {
    const h = this.hero, q = this._tp || (this._tp = { x: 0, z: 0 }), e = this.engine, ch = VIEW.mode === 'chase' && !e.camera.isOrthographicCamera; let x, z;
    if (this.mouseMode && !ch) { const m = this.input.mouse, p = this.screenToGround(m.x, m.y, 0.2); x = p.x; z = p.z; }
    else if (ch) { const m = this.input.mouse, pk = this.mouseMode ? this.pickScreen(m.x, m.y, 60) : this.pickScreen(e.width / 2, e.height / 2, 60); if (pk && pk.kind) { x = pk.x; z = pk.z; } else { x = h.x + VIEW.f.x * 15; z = h.z + VIEW.f.z * 15; } }
    else { const t = this.pickTarget(h.x, h.z, Math.sin(h.a), Math.cos(h.a), W.range, 1.0, true); if (t && t.kind !== 'ped') { x = t.x; z = t.z; } else { x = h.x + Math.sin(h.a) * 10; z = h.z + Math.cos(h.a) * 10; } }
    q.x = x; q.z = z; return q;
  }
  // бросить: id — что (по умолчанию — что в руке, а если в руке не граната — что есть)
  toss(id = null) {
    const h = this.hero, S = this.S; if (h.mode !== 'foot' || h.swim || h.down || h.jmp || h.rise || h.fly || h.take || h.dodge || this.time < (this.tossT || 0) || (this.places.rob && !this.places.rob.hall)) return false;
    if (!id) id = h.thrown ? h.weapon : THROWN.find(k => S.guns[k] && S.ammo[k] > 0) || 'grenade'; const W = WEAPONS[id];
    if (!(S.guns[id] && S.ammo[id] > 0)) { this.ui.toast('Гранат и бутылок нет: загляните в оружейную', 1.8); this.sound.play('empty'); return false; }
    const q = this.throwPt(W), tx = q.x, tz = q.z; h.stopReload(); h.cool = Math.max(h.cool, 0.55); this.tossT = this.time + W.rate; h.a = Math.atan2(tx - h.x, tz - h.z); h.tossW = id; h.aimHold = 0; h.p.act = null; if (this.people.once) this.people.once(h.p, 'throw'); if (id === 'grenade') this.sound.play('pin', 0.8);
    this.later(0.28, () => { h.tossW = null; if (h.down || h.mode !== 'foot' || h.swim) return; S.ammo[id]--; S.stats.tossed = (S.stats.tossed || 0) + 1; this.sound.play('swing', 0.7); const s = Math.sin(h.a), c = Math.cos(h.a); this.nades.toss(id, h.x + s * 0.3 - c * 0.2, h.p.y + 1.78 - h.duck, h.z + c * 0.3 + s * 0.2, tx, tz, W.range);
      if (S.ammo[id] <= 0 && h.weapon === id) h.cycle(S, 1, this.lastGun && S.guns[this.lastGun] ? this.lastGun : 'fist'); this.ui.setWeapon(h.weapon, S.ammo[h.weapon] || 0); });
    return true;
  }
  // бросок врага: бутылка банды, граната спецназа; видно, кто и куда, — есть время уйти
  foeToss(u, kind, tx, tz) {
    const p = u.p; p.a = Math.atan2(tx - p.x, tz - p.z); p.act = null; if (this.people.once) this.people.once(p, 'throw'); u.cool = Math.max(u.cool, 1.1);
    if (kind === 'grenade') this.say('pin', p.x, p.z, 0.8);
    this.later(0.3, () => { if (u.st === 'down') return; this.nades.toss(kind, p.x + Math.sin(p.a) * 0.3, p.y + 1.7, p.z + Math.cos(p.a) * 0.3, tx, tz, 24, u); if (this.vol(p.x, p.z, 45) > 0) this.ui.toast(kind === 'grenade' ? 'Граната! Уходите' : 'Коктейль Молотова! Уходите с огня', 1.8, 'bad'); });
  }
  molotovHit(x, z, own) {
    this.say('molotov', x, z, 1); this.fx.burn(x, groundY(x, z) + 0.3, z, 1.4); this.fx.spot(x, z, 2.4, 0x140c12, 0.6, 60); this.shake = Math.max(this.shake, 0.25 * this.vol(x, z, 40)); this.peds.scare(x, z, 26, 2); if (this.birds) this.birds.scare(x, z, 26);
    if (!own) { this.police.crime('shots', x, z); this.gangs.noise(x, z, 18); } this.fireHurt({ x, z, R: 1.5, own }, 26);
  }
  // горящая земля жжёт всех, кто в ней: каждые четверть секунды
  fireHurt(f, dmg) {
    const h = this.hero, inn = (p) => Math.hypot(p.x - f.x, p.z - f.z) < f.R + 0.15, own = f.own;
    for (const w of this.peds.walkers) if (w.st !== 'down' && !w.held && inn(w.p)) { if (own) w.byFoe = true; this.peds.hurt(w, dmg, f.x, f.z, 'boom'); }
    for (const ag of [...this.police.cops]) if (ag.st !== 'down' && !(own && own.cop) && inn(ag.p) && this.police.hurt(ag, dmg, f.x, f.z, false, 'boom') && !own) this.copDown(ag);
    for (const a of this.foes.list) if (a.st !== 'down' && !(own && own.team === a.team) && inn(a.p)) this.foes.hurt(a, dmg, f.x, f.z, 'boom');
    for (const c of this.vehicles.list) if (!c.dead && this.distCar(c, f.x, f.z) < f.R * 0.6) c.hurt(dmg * 0.8);
    for (const c of this.traffic.cars) if (Math.abs(c.x - f.x) < 6 && Math.abs(c.z - f.z) < 6 && this.distCar(c, f.x, f.z) < f.R * 0.6) { c.hp -= dmg * 0.8; if (!c.cop) c.panic = Math.max(c.panic, 5); if (c.hp <= 0) this.wreck(c); }
    if (h.foot && !h.down && !h.swim && !h.jmp && inn(h)) this.hurtHero(dmg * (h.dodge ? 0.3 : 0.8), f.x, f.z);
  }
  // ---------- этап 9: рация, охрана и банды, шипы, вертолёт, укрытия ----------
  radio(kind) { this.sound.play('radio_' + kind, kind === 'lost' ? 0.7 : 0.8); }
  foeFire(a) { if (this.crew && this.crew.intercept(a)) return; this.copFire(a, a.gun === 'smg' ? 'smg' : 'pistol'); }
  later(t, fn) { this.lateQ.push({ t, fn }); }
  foeHit(a, dmg) { this.hurtHero(dmg, a.p.x, a.p.z); this.sound.play(a.gun === 'bat' ? 'thud' : 'punch', 0.9); this.shake = Math.max(this.shake, 0.12); }
  guardDown(a, cause) { this.S.stats.kills++; if (cause !== 'choke') this.police.crime('kill', a.p.x, a.p.z, true); this.pickups.add('pistol', a.p.x, a.p.z, { val: 10, life: 45 }); }
  tirePop(car, n) {
    this.sound.play('tire_pop', 1); if (n > 1) this.sound.play('tire_pop', 0.75, 0.3);
    this.dfx.sparks(car.x, car.z, Math.sin(car.a), Math.cos(car.a), 0.8, car.el || 0); this.shake = Math.max(this.shake, 0.2);
    if ((this.popT || 0) < this.time) { this.popT = this.time + 6; this.ui.toast(`Шипы! Пробито колёс: ${car.flat} — машина рыскает, нужен ремонт`, 2.8, 'bad'); }
  }
  // где герой прячется: в зале, под мостом (на воде), под навесами рынка, между контейнерами, в машине на стоянке
  // уровень музыки погони (этап 18): 0 — нет, 1 — напряжение (1–2 звезды; полиция потеряла из виду), 2 — погоня (3–4), 3 — перестрелка (5 звёзд или стрельба)
  heatLevel(h, dt) {
    const P = this.police, s = P.stars; this.fightK = (this.fightK || 0) * Math.exp(-dt / HEATG.tau); const fight = this.fightK > HEATG.fight && !h.down;
    if (this.inside && this.inside.cur) { const q = this.heists.heat(); if (q !== null) return q; }
    if (!s) return fight ? 3 : 0;
    let L = s >= 5 ? 3 : s >= 3 ? 2 : 1;
    if (P.search && P.unseen > HEATG.calm) L = 1; else if (fight) L = Math.min(3, L + 1);
    return L;
  }
  // герой в воде или в катере под настилом моста (этап 18: звук глуше)
  underBridge(h = this.hero) {
    if (h.z < NZ && h.mode !== 'boat' && !h.swim) return roofN(h, this.lvlHero()) === COVER.tunnel; // в туннеле звуки гулкие (этап 27)
    if (!(h.mode === 'boat' || h.swim) || !seaAt(h.x, h.z)) return false;
    return !!underDeck(h.x, h.z, HEATG.edge);
  }
  coverAt(h) {
    if (h.down) return null;
    if ((this.halls.cur && this.halls.inside(h.x, h.z)) || this.shops.cur) return COVER.hall;
    if ((h.mode === 'boat' || h.swim) && seaAt(h.x, h.z) && underDeck(h.x, h.z, 1.5)) return COVER.bridge;
    if (h.z < NZ) { const c = roofN(h, this.lvlHero()); if (c) return c; }
    if (h.mode === 'foot' && !h.swim) {
      for (const b of blocks) if (b.lane && h.x > b.lane.x0 && h.x < b.lane.x1 && Math.abs(h.z - b.lane.z) < 2.8) return COVER.market;
      let n = 0; for (const o of queryColliders(h.x, h.z, 5.5, _cq)) if (o.tag === 'cont') n++; if (n >= 3) return COVER.yard;
    }
    if (h.mode === 'car' && h.car.still > 2.5 && this.vehicles.spots.some(q => Math.hypot(q.x - h.car.x, q.z - h.car.z) < 2.8)) return COVER.parked;
    return null;
  }
  // попадание в вертолёт: искры у корпуса; сбит — падает
  heliHit(dmg) {
    const H = this.heli; if (!H.alive) return;
    this.fx.impact(H.x, H.y + 1, H.z, 0, 0, true); if (this.R() < 0.5) this.sound.play('ping', 0.5 * this.vol(H.x, H.z, 90), this.pan(H.x, H.z));
    if (H.hurt(dmg)) { this.police.crime('boom', H.x, H.z, true); this.S.stats.helis = (this.S.stats.helis || 0) + 1; this.ui.toast('Вертолёт сбит!', 2.4, 'good'); }
  }
  // упал: взрыв на земле или в воде
  heliCrash(x, z, water) { this.blast(x, z, { R: 8, big: true, water }); }
  // снайпер с вертолёта (пять звёзд): трассер с борта; пешего задевает реже, машину — чаще
  sniper() {
    const H = this.heli, h = this.hero, car = h.car || h.boat;
    this.sound.play('rifle', 0.5 + 0.5 * this.vol(H.x, H.z, 90), this.pan(H.x, H.z));
    let chance = car ? 0.55 : HELI.hit * (h.speed > 3.5 ? 0.6 : 1); if (this.cover) chance = 0;
    const hit = this.R() < chance, ox = hit ? 0 : (this.R() - 0.5) * 3, oz = hit ? 0 : (this.R() - 0.5) * 3;
    this.fx.tracer(H.x, H.y + 0.3, H.z, h.x + ox, 1, h.z + oz, [1, 0.9, 0.6]);
    if (!hit) { this.fx.impact(h.x + ox, 0.2, h.z + oz, 0, 0, true); return; }
    if (car) { car.hurt(10); this.fx.impact(car.x, 1, car.z, 0, 0, true); if (this.R() < 0.25) this.hurtHero(7, H.x, H.z); } else this.hurtHero(14, H.x, H.z);
  }
  copDown(ag) { this.S.stats.cops++; this.police.crime('killcop', ag.p.x, ag.p.z, true); this.pickups.add(this.R() < 0.3 ? 'armor' : 'pistol', ag.p.x, ag.p.z, { val: 12, life: 45 }); }
  // ---------- бой ----------
  screenToGround(sx, sy, y = 1) {
    const h = this.hero; if (h.z > NZ + 120) return this.screenPlane(sx, sy, y); // холмы (этап 27): плоскость — на высоте героя, дальше — на высоте земли в найденной точке
    let p = this.screenPlane(sx, sy, y + this.lvlHero()); for (let k = 0; k < 3; k++) p = this.screenPlane(sx, sy, y + (p.z < NZ ? Math.max(0, levelY(p.x, p.z, this.lvlHero() + 0.4)) : 0)); return p;
  }
  // высота земли под героем (или его машиной): в старом городе — ноль
  lvlHero() { const h = this.hero, v = h.car || h.boat; return h.z > NZ ? 0 : v ? v.el || 0 : h.swim ? 0 : levelY(h.x, h.z, h.p.y + 0.4); }
  screenPlane(sx, sy, y) {
    const e = this.engine, c = e.camera;
    if (c.isOrthographicCamera) { _v.set(sx / e.width * 2 - 1, -(sy / e.height * 2 - 1), 0).unproject(c); const d = e.dirF, t = (y - _v.y) / d.y; return { x: _v.x + d.x * t, z: _v.z + d.z * t }; }
    // камера с перспективой (виды этапа 13): луч из глаза камеры; выше горизонта и дальше 160 м — точка вдали по тому же направлению
    _v.set(sx / e.width * 2 - 1, -(sy / e.height * 2 - 1), 0.5).unproject(c); const o = c.position; let dx = _v.x - o.x, dy = _v.y - o.y, dz = _v.z - o.z;
    const l = Math.hypot(dx, dy, dz) || 1; dx /= l; dy /= l; dz /= l; const tmax = 160 / (Math.hypot(dx, dz) || 1); let t = dy < -0.005 ? (y - o.y) / dy : tmax; if (t < 0 || t > tmax) t = tmax;
    return { x: o.x + dx * t, z: o.z + dz * t };
  }
  // от третьего лица точка прицела не ближе 6 м вперёд по камере: камера смотрит сверху на героя — стреляет он всё равно вперёд, а не себе под ноги (этап 13.2)
  fwdPt(p) { const h = this.hero, f = VIEW.f, r = VIEW.r, dx = p.x - h.x, dz = p.z - h.z, a = Math.max(6, dx * f.x + dz * f.z), l = dx * r.x + dz * r.z; return { x: h.x + f.x * a + r.x * l, z: h.z + f.z * a + r.z * l }; }
  get mouseMode() { const m = this.input.mouse; return !this.input.touch && m.used && (m.down || m.right || performance.now() - m.at < 6000); }
  // кого видно на линии прицела (угол до da рад) или просто перед героем: ближайшая подходящая цель
  pickTarget(ox, oz, dx, dz, range, cone, copsFirst) {
    let best = null, bs = 1e9; const a0 = Math.atan2(dx, dz);
    const tryT = (x, z, kind, ref, pri) => {
      const rx = x - ox, rz = z - oz, d = Math.hypot(rx, rz); if (d > range || d < 0.2) return;
      let da = Math.atan2(rx, rz) - a0; da = Math.abs(Math.atan2(Math.sin(da), Math.cos(da))); if (da > cone) return;
      const s = d * (1 + da * 2.2) - pri; if (s >= bs) return; if (rayHit(ox, oz, x, z, true) < 1) return; bs = s; best = { x, z, kind, ref, d };
    };
    for (const ag of this.police.cops) if (ag.st !== 'down') tryT(ag.p.x, ag.p.z, 'cop', ag, (copsFirst ? 30 : 0) - (ag.tac && ag.tac.st === 'hide' ? 9 : 0));
    for (const w of this.peds.walkers) if (w.st !== 'down' && !w.held && Math.abs(w.p.x - ox) < range && Math.abs(w.p.z - oz) < range) tryT(w.p.x, w.p.z, 'ped', w, 0);
    for (const a of this.foes.list) if (a.st !== 'down' && a.p.vis && Math.abs(a.p.x - ox) < range && Math.abs(a.p.z - oz) < range) tryT(a.p.x, a.p.z, 'foe', a, (a.hostile ? 12 : 0) - (a.tac && a.tac.st === 'hide' ? 9 : 0)); // охрана и банды (этап 9)
    if (range > 5 && this.heli.alive) { // вертолёт: туда, где он виден; стены не мешают
      const q = this.heli.seenAt(_hs), rx = q.x - ox, rz = q.z - oz, d = Math.hypot(rx, rz); let da = Math.atan2(rx, rz) - a0; da = Math.abs(Math.atan2(Math.sin(da), Math.cos(da)));
      if (d < range && da < cone) { const sc = d * (1 + da * 2.2) - 8; if (sc < bs) { bs = sc; best = { x: q.x, z: q.z, kind: 'heli', ref: this.heli, d }; } }
    }
    return best;
  }
  // выстрел: луч от (ox, oz) по (dx, dz); в кого попал — тому и урон. own — машина героя (её пуля не задевает)
  // луч выстрела (этап 14 — в 3D): из (ox, oy, oz) по (dx, dz), подъём slope на метр пути; что первым на пути и где.
  // Люди — по росту (выше 1,5 м над ногами — в голову), машины — до 1,7 м, дома и столбы — до своей высоты, земля — когда луч
  // опускается. from — ближе этого не в счёт (луч из камеры начинается за спиной героя). slope = 0 — как раньше, по земле
  trace(ox, oy, oz, dx, dz, slope, R, own, from = 0) {
    const Y = (t) => oy + slope * t, sx = ox + dx * from, sz = oz + dz * from;
    let best = from + (R - from) * rayHit(sx, sz, ox + dx * R, oz + dz * R, true, 0, slope ? Y(from) : null, slope), kind = best < R - 0.01 ? 'wall' : '', ref = null, head = false;
    if (oz < NZ && slope) { const tg = groundHit(ox, oy, oz, dx, dz, slope, from, best); if (tg < best) { best = tg; kind = 'ground'; } } else if (slope < -0.002) { const tg = (oy - 0.12) / -slope; if (tg >= from && tg < best) { best = tg; kind = 'ground'; } }
    const skip = this._skip || (this._skip = []); skip.length = 0; { const c = this.hero.cover; if (c && c.low && c.ref) skip.push(c.ref); } // через своё низкое укрытие Рико стреляет поверх
    const tryP = (px, pz, gy, k, r) => { const t = rayCircle(ox, oz, dx, dz, px, pz, 0.45); if (t < from || t >= best) return; const y = Y(t), dk = (r.p && r.p.duck) || 0; if (y < gy - 0.1 || y > gy + 1.92 - dk) return;
      const C = r.tac && r.tac.cv; if (C && C.low && !C.open) { if (r.tac.st === 'peek' && dk < 0.3) { const o = C.ref && (C.ref.box || C.ref); if (o) skip.push(o); } else if (r.tac.st === 'hide' && dk > 0.25 && dx * C.nx + dz * C.nz > 0.25 && (!slope || y < gy + 1.02)) { best = Math.max(from, t - 0.7); kind = 'hid'; ref = r; head = false; return; } } // спрятался за низким — пуля в укрытие; высунулся — летит поверх него (этап 25)
      best = t; kind = k; ref = r; head = slope !== 0 && y > gy + HEAD.y - dk; };
    for (const w of this.peds.walkers) { if (w.st === 'down' || w.held || Math.abs(w.p.x - ox) > R || Math.abs(w.p.z - oz) > R) continue; tryP(w.p.x, w.p.z, w.p.y || 0, 'ped', w); }
    for (const ag of this.police.cops) { if (ag.st === 'down') continue; tryP(ag.p.x, ag.p.z, ag.p.y || 0, 'cop', ag); }
    for (const a of this.foes.list) { if (a.st === 'down' || !a.p.vis || Math.abs(a.p.x - ox) > R || Math.abs(a.p.z - oz) > R) continue; tryP(a.p.x, a.p.z, a.p.y || 0, 'foe', a); } // банды и охрана (этап 9)
    if (this.heli.alive) { const q = this.heli.seenAt(_hs), t = rayCircle(ox, oz, dx, dz, q.x, q.z, HELI.r); // вертолёт — над домами: стены не мешают; в 3D — ещё и по высоте
      if (t >= from && t < R && (t < best || kind === 'wall') && (!slope || Math.abs(Y(t) - this.heli.y) < HELI.r + 0.8)) { best = t; kind = 'heli'; ref = this.heli; head = false; } }
    for (const c of this.traffic.cars) { if (Math.abs(c.x - ox) > R + 4 || Math.abs(c.z - oz) > R + 4 || skip.includes(c)) continue; const t = rayCar(ox, oz, dx, dz, c); if (t >= from && t < best && Y(t) < 1.75 + (c.y || 0) && Y(t) > (c.y || 0) - 1.2) { best = t; kind = 'tcar'; ref = c; head = false; } }
    for (const c of this.vehicles.list) { if (c === own || Math.abs(c.x - ox) > R + 4 || Math.abs(c.z - oz) > R + 4 || skip.includes(c)) continue; const t = rayCar(ox, oz, dx, dz, c); if (t >= from && t < best && Y(t) < 1.75 + (c.el || 0) && Y(t) > (c.el || 0) - 1.2) { best = t; kind = 'car'; ref = c; head = false; } }
    { const lo = this.lowHit(ox, oz, dx, dz, best, skip); if (lo && lo.t >= from && (!slope || Y(lo.t) < 1.4 + (oz < NZ ? levelY(ox + dx * lo.t, oz + dz * lo.t) : 0))) { best = lo.t; kind = 'prop'; ref = lo.o; head = false; } } // ящик или гидрант на линии огня
    { const c = this.halls.cur ? this.halls.ray(ox, oz, dx, dz, best) : null; if (c && c.t >= from && Y(c.t) < 1.9) { best = c.t; kind = 'case'; ref = c.o; head = false; } } // витрина в зале
    return { t: best, kind, ref, head, x: ox + dx * best, y: Y(best), z: oz + dz * best };
  }
  shoot(ox, oy, oz, dx, dz, W, own, slope = 0) {
    if (!slope && oz < NZ) { const y1 = levelY(ox + dx * 14, oz + dz * 14, oy); slope = clamp((y1 + 1.2 - oy) / 14, -0.6, 0.6) || 1e-4; } // без прицела в 3D — вдоль склона
    this.people.killV = W.pellets ? 4.6 : W.id === 'sniper' ? 6 : W.id === 'rifle' ? 3.2 : 2.5;
    const r = this.trace(ox, oy, oz, dx, dz, slope, W.range, own), { kind, ref, head } = r, h = this.hero, hx = r.x, hz = r.z, g0 = hz < NZ ? levelY(hx, hz, oy) : 0;
    const wy = kind === 'wall' ? (slope ? Math.max(0.2 + g0, r.y) : Math.max(0.35, oy + (this.R() - 0.5) * 0.7)) : oy;
    if (kind === 'heli') this.fx.tracer(ox, oy, oz, ref.x, ref.y + 1, ref.z); else this.fx.tracer(ox, oy, oz, hx, kind === 'wall' ? wy : slope ? r.y : kind === 'prop' ? 0.7 + g0 : !kind ? oy : 1.0 + g0, hz);
    const dmg = head ? W.dmg * HEAD.k : W.dmg; let killed = false; // в голову — втрое (этап 14)
    if (head) this.headFx(hx, r.y, hz, dx, dz);
    if (kind === 'ped') { if ((killed = this.peds.hurt(ref, dmg, h.x, h.z, 'shot', head))) this.hitStop(STOP.kill); this.fx.bonk(hx, head ? r.y : 1.2 + g0, hz); }
    else if (kind === 'cop') { if ((killed = this.police.hurt(ref, dmg, h.x, h.z, head))) { this.copDown(ref); this.hitStop(STOP.kill); } else this.police.crime('hitcop', hx, hz, true); this.fx.bonk(hx, head ? r.y : 1.2 + g0, hz); }
    else if (kind === 'tcar') { ref.hp -= W.dmg * 0.55; this.fx.impact(hx, 0.9 + g0, hz, -dx, -dz, true); this.breakGlass(ref, hx, hz, dx, dz); if (ref.cop) this.police.crime('copcar', hx, hz, true); else ref.panic = Math.max(ref.panic, 7); if (ref.hp <= 0) this.wreck(ref); if (this.R() < 0.4) this.sound.play('ping', 0.6 * this.vol(hx, hz), this.pan(hx, hz)); }
    else if (kind === 'car') { if (ref.copCar && ref.ai) this.police.crime('copcar', hx, hz, true); ref.hurt(W.dmg * 0.55); ref.awake = Math.max(ref.awake, 0.3); this.fx.impact(hx, 0.9 + g0, hz, -dx, -dz, true); this.breakGlass(ref, hx, hz, dx, dz); if (this.R() < 0.4) this.sound.play('ping', 0.6 * this.vol(hx, hz), this.pan(hx, hz)); }
    else if (kind === 'wall') this.wallShot(hx, wy, hz, dx, dz);
    else if (kind === 'prop') this.propShot(ref, hx, hz, dx, dz);
    else if (kind === 'case') this.halls.smash(ref, dx, dz);
    else if (kind === 'foe') { if ((killed = this.foes.hurt(ref, dmg, h.x, h.z, 'shot', head))) this.hitStop(STOP.kill); this.fx.bonk(hx, head ? r.y : 1.2 + g0, hz); }
    else if (kind === 'heli') this.heliHit(W.dmg);
    else if (kind === 'hid') { this.fx.impact(hx, 0.5 + this.R() * 0.4, hz, -dx, -dz, true); if (this.R() < 0.5) this.say('ping', hx, hz, 0.5); }
    else if (kind === 'ground') this.fx.impact(hx, 0.12, hz, -dx, -dz, false); // пуля в асфальт: пыль (этап 14)
    return { kind, head, killed };
  }
  // попадание в голову (этап 14): брызги повыше и щелчок
  headFx(x, y, z, dx, dz) { this.fx.bonk(x, y, z); this.sound.play('ping', 0.5 * this.vol(x, z), this.pan(x, z)); this.S.stats.heads = (this.S.stats.heads || 0) + 1; }
  // удар ближнего боя дошёл до цели (0.24.0): кто перед героем по направлению удара в этот миг — тому и достаётся
  meleeLand(W, dir) {
    this.people.killV = W.push ? 2.4 + W.push * 0.5 : 2;
    const h = this.hero, t = this.pickTarget(h.x, h.z, dir.x, dir.z, W.range + 0.5, 1.15, true);
    if (t && t.d <= W.range + 0.25) {
      this.sound.play(W.id === 'bat' ? 'thud' : 'punch', W.id === 'bat' ? 1 : 0.8); this.fx.bonk(t.x, 1.3, t.z); this.hitStop(W.id === 'bat' ? STOP.bat : STOP.punch); this.shake = Math.max(this.shake, W.id === 'bat' ? 0.16 : 0.08);
      if (W.push && t.ref && t.ref.p) this.shove(t.ref.p, dir.x, dir.z, W.push);
      if (t.kind === 'ped') { this.peds.hurt(t.ref, W.dmg, h.x, h.z, 'punch'); this.police.crime('punch', t.x, t.z); this.peds.scare(h.x, h.z, 9, 1); }
      else if (t.kind === 'foe') { this.foes.hurt(t.ref, W.dmg, h.x, h.z, 'punch'); this.police.crime('punch', t.x, t.z); }
      else if (t.kind === 'heli') { /* до вертолёта не дотянуться */ }
      else if (this.police.hurt(t.ref, W.dmg, h.x, h.z)) this.copDown(t.ref); else this.police.crime('hitcop', t.x, t.z, true);
    } else {
      this.sound.play('swing', 0.9);
      // по витрине в зале: стекло вдребезги (этап 7)
      if (this.halls.hit(h.x + dir.x * 0.9, h.z + dir.z * 0.9, 0.45)) { this.hitStop(STOP.punch); return; }
      // по ящику: в щепки
      { const it = this.crates && this.crates.near(h.x + dir.x * 0.9, h.z + dir.z * 0.9, 0.3); if (it && this.crates.smash(it, dir.x * 4, dir.z * 4, this.fx)) { this.smashed(it, false); this.hitStop(STOP.punch); return; } }
      // по машине: вмятины от биты, водитель пугается
      for (const c of this.vehicles.list) if (c !== h.car && this.distCar(c, h.x + dir.x * 0.9, h.z + dir.z * 0.9) < 0.5) { c.hurt(W.dmg * 0.35); this.sound.play('thud', 0.8); break; }
      for (const c of this.traffic.cars) if (Math.abs(c.x - h.x) < 6 && Math.abs(c.z - h.z) < 6 && this.distCar(c, h.x + dir.x * 0.9, h.z + dir.z * 0.9) < 0.5) { c.hp -= W.dmg * 0.35; if (!c.cop) c.panic = 6; this.sound.play('thud', 0.8); if (c.hp <= 0) this.wreck(c); break; }
    }
  }
  // удар или выстрел героя. dir — куда (единичный вектор)
  attack(dir) {
    const h = this.hero, S = this.S, W = h.gun, p = h.p, inCar = h.mode === 'car' || h.mode === 'boat', host = h.car || h.boat;
    if (h.cool > 0 || h.swim || h.jmp || h.rise || h.fly || h.take) return;
    if (W.thrown) { if (!inCar) this.toss(W.id); return; } // этап 25
    if (W.melee) {
      if (inCar) return;
      // связка (этап 24): прямой, прямой, боковой, удар ногой; пауза дольше секунды — сначала. Последний бьёт вдвое сильнее и отталкивает
      let C = null; if (W.id === 'fist' && this.people.folk && this.people.has('kick')) { const n = this.time - (this.comboT || -9) < COMBO.wait ? ((this.combo || 0) + 1) % COMBO.list.length : 0; this.combo = n; this.comboT = this.time; C = COMBO.list[n]; }
      p.hitClip = C ? C.clip : null;
      h.cool = C ? C.rate : W.rate; p.act = 'punch'; p.actT = 0; p.side = (this.swing = (this.swing || 0) + 1) & 1; h.aimHold = 0;
      const t0 = this.pickTarget(h.x, h.z, dir.x, dir.z, W.range + 0.5, 1.15, true);
      if (t0) h.a = Math.atan2(t0.x - h.x, t0.z - h.z);
      // удар доходит, когда кулак или бита дошли до цели (0.24.0): урон, звук и отлёт — тогда, а не в миг нажатия.
      // Цель — та, что перед героем в этот миг: отскочила — промах
      const dx0 = t0 ? (t0.x - h.x) / (t0.d || 1) : dir.x, dz0 = t0 ? (t0.z - h.z) / (t0.d || 1) : dir.z;
      const W1 = C ? { ...W, dmg: C.dmg, push: C.push } : W.id === 'bat' ? { ...W, push: 2.4 } : W;
      this.later(C ? C.hit : MELEE_HIT[W.id === 'bat' ? 'bat' : 'fist'], () => { if (h.mode === 'foot' && !h.down && !h.swim && h.gun === W) this.meleeLand(W1, { x: dx0, z: dz0 }); });
      return;
    }
    if (inCar && W.gun !== 1) return;
    if (h.rel) return; // перезаряжает (этап 25)
    if (!(S.ammo[W.id] > 0)) { h.cool = 0.35; this.sound.play('empty'); const w = h.cycle(S, -1); this.ui.setWeapon(w, S.ammo[w] || 0); this.ui.toast('Патроны кончились', 1.6, 'bad'); return; }
    if (W.mag && h.magOf(S) <= 0) { h.startReload(S); return; } // магазин пуст — меняет сам
    this.lastGun = W.id; S.ammo[W.id]--; if (W.mag) S.mag[W.id]--; h.cool = W.rate; h.aimHold = 0.75; p.actT = 0; p.kick = 1;
    let ox, oy, oz;
    if (inCar) { ox = host.x + dir.x * 0.4; oz = host.z + dir.z * 0.4; oy = h.boat ? h.boat.y + 1.3 : 1.15; }
    else { h.a = Math.atan2(dir.x, dir.z); h.sync(); h.muzzle(_mz); ox = _mz.x; oy = _mz.y; oz = _mz.z; }
    { const mb = inCar ? 0.25 : h.barrel, my = oy + (inCar ? 0 : (dir.y || 0) * mb); this.fx.muzzle(ox + dir.x * mb, my, oz + dir.z * mb, dir.x, dir.z, W.pellets ? 1.5 : 1, this.night); } this.fx.casing(ox, oy, oz, dir.x, dir.z, !!W.pellets);
    this.sound.play(W.snd, 1, 0); this.shake = Math.max(this.shake, W.pellets ? 0.34 : W.auto ? 0.1 : 0.14);
    { const rk = W.pellets ? RECOIL.shotgun : W.auto ? RECOIL.auto : RECOIL.pistol; this.camK.x -= dir.x * rk; this.camK.z -= dir.z * rk; }
    const n = W.pellets || 1, a0 = Math.atan2(dir.x, dir.z);
    let mark = null; const rank = { hit: 1, head: 2, kill: 3 };
    for (let i = 0; i < n; i++) { const a = a0 + (this.R() - 0.5) * 2 * W.spread, r = this.shoot(ox, oy, oz, Math.sin(a), Math.cos(a), W, h.car, (dir.y || 0) + (n > 1 ? (this.R() - 0.5) * W.spread : 0));
      if (r && (r.kind === 'ped' || r.kind === 'cop' || r.kind === 'foe')) { const k = r.killed ? 'kill' : r.head ? 'head' : 'hit'; if (!mark || rank[k] > rank[mark]) mark = k; } }
    if (mark) this.ui.hitMark(mark); // отметка попадания у прицела (этап 14)
    this.tac.whizz(ox, oz, dir.x, dir.z, W.range); // пули прижимают врагов к укрытиям (этап 25)
    if (W.mag && S.mag[W.id] <= 0 && S.ammo[W.id] > 0) this.later(0.25, () => { if (h.weapon === W.id && !h.down) { if (h.foot) h.startReload(S); else { S.mag[W.id] = Math.min(W.mag, S.ammo[W.id]); h.cool = Math.max(h.cool, W.rel); this.sound.play(RELOAD_SND[W.id], 0.8); } } });
    if (VIEW.mode === 'chase' && this.camv) this.camv.kick = Math.min(KICK.max, this.camv.kick + (W.pellets ? KICK.shotgun : W.auto ? KICK.auto : KICK.pistol)); // отдача поднимает взгляд
    this.peds.scare(h.x, h.z, W.noise || 36, 1); this.police.crime('shots', h.x, h.z); if (this.birds) this.birds.scare(h.x, h.z, 30); // голуби вспархивают (этап 6)
    this.heists.watch.noise(h.x, h.z, 24, true); // охрана налёта слышит выстрел (этап 30)
    this.gangs.noise(h.x, h.z, 24); // банда рядом принимает на свой счёт (этап 9)
    for (const c of this.traffic.cars) if (!c.cop && Math.abs(c.x - h.x) < 26 && Math.abs(c.z - h.z) < 26) c.panic = Math.max(c.panic, 4.5);
    this.ui.setWeapon(W.id, S.ammo[W.id]);
  }
  // отскок в сторону (этап 14): куда жмёт игрок, а если стоит — вбок от прицела (вправо); пули полиции почти не попадают
  // ---------- сцена перед делом (этап 17) ----------
  // Рико взял дело у круга: заказчик (giver — человек у круга) и Рико стоят друг к другу, камера снимает их по очереди «через
  // плечо», полосы кино. Нет заказчика (дело начинается звонком) — Рико говорит по телефону, камера крупно спереди.
  cineStart(giver, who, len = 90) {
    const h = this.hero; if (h.mode !== 'foot' || h.swim || h.down) return false;
    h.leaveCover(); h.vx = h.vz = 0; h.speed = 0; h.aimHold = 0; const p = h.p; p.moving = false; p.act = null; p.gun = 0; p.twist = 0;
    if (giver) { h.a = Math.atan2(giver.x - h.x, giver.z - h.z); p.a = h.a; giver.a = Math.atan2(h.x - giver.x, h.z - giver.z); giver.acts = ['talk']; giver.wave = 0; giver.dirty = true; }
    else { p.act = 'phone'; p.actT = 0; p.wpn = 'cell'; }
    this.cine = { giver: giver || null, who, t: 0, len: 0.6 + len / 15 }; /* len — сколько секунд говорит, если голоса нет */ this.ui.root.classList.add('cine'); return true;
  }
  cineEnd() {
    const C = this.cine; if (!C) return; this.cine = null; this.ui.root.classList.remove('cine');
    const h = this.hero; if (h.p.act === 'phone') { h.p.act = null; h.p.wpn = null; }
    if (C.giver) C.giver.say = null; h.p.say = null;
    if (C.giver && C.giver.who && this.missions.giver === C.giver) { C.giver.acts = GIVER_ACTS[C.giver.who] || ['relax']; }
    if (this.camv) this.camv.snap = true;
  }
  // время сцены: люди двигаются (заказчик говорит), всё остальное стоит — игра в это время на паузе
  cineTick(dt) { const C = this.cine; if (!C) return; C.t += dt;
    // губы (этап 24): по громкости записанной реплики; голоса нет — слоги, пока идёт текст. Рико кивает взглядом на заказчика
    { const lv = this.sound.voiceLevel ? this.sound.voiceLevel() : -1; if (lv >= 0) C.heard = true; if (C.giver) { C.giver.say = lv >= 0 ? lv * 0.85 : !C.heard && C.t < C.len ? mouthAt(C.t, 2) * 0.66 : 0; headTo(C.giver, Math.atan2(this.hero.x - C.giver.x, this.hero.z - C.giver.z), dt); } headTo(this.hero.p, C.giver ? Math.atan2(C.giver.x - this.hero.x, C.giver.z - this.hero.z) : null, dt); }
    this.people.update(dt); this.hero.p.a = this.hero.a; }
  // камера сцены: две точки съёмки по 4,5 с с медленным наездом. → { eye, target, fov } (векторы out.eye, out.target)
  cineCam(out) {
    const C = this.cine, h = this.hero, gv = C.giver, t = C.t, hy = h.p.y || 0;
    if (gv) {
      const dx = gv.x - h.x, dz = gv.z - h.z, d = Math.hypot(dx, dz) || 1, fx = dx / d, fz = dz / d, rx = fz, rz = -fx, gy = gv.y || 0;
      const shot = Math.floor(t / CINE.shot) % 2, k = (t % CINE.shot) / CINE.shot, dl = CINE.back - CINE.dolly * k;
      if (shot === 0) { out.eye.set(h.x - fx * dl + rx * 0.7, hy + 1.72, h.z - fz * dl + rz * 0.7); out.target.set(gv.x, gy + 1.38, gv.z); }
      else { out.eye.set(gv.x + fx * dl - rx * 0.7, gy + 1.68, gv.z + fz * dl - rz * 0.7); out.target.set(h.x, hy + 1.45, h.z); }
    } else {
      const fx = Math.sin(h.a), fz = Math.cos(h.a), rx = fz, rz = -fx, k = Math.min(1, t / 8), ang = 0.55 - 0.5 * k;
      const ex = fx * Math.cos(ang) + rx * Math.sin(ang), ez = fz * Math.cos(ang) + rz * Math.sin(ang), dd = 2.6 - 0.5 * k;
      out.eye.set(h.x + ex * dd, hy + 1.6, h.z + ez * dd); out.target.set(h.x, hy + 1.45, h.z);
    }
    out.fov = CINE.fov; return out;
  }
  // ---------- укрытие (этап 14.3) ----------
  // во сколько раз реже попадает стрелок из (sx, sz): из-за укрытия — почти никогда, сбоку — вдвое реже, высунулся — чаще
  coverK(sx, sz) {
    const h = this.hero; let c = h.cover; if (h.mode !== 'foot') return 1;
    if (!c) { if (h.duck < 0.25) return 1; c = this.coverFind(h.x, h.z, 1.3); if (!c) return 1; } // присел за ящиком без «прижаться» — тоже закрыт (этап 25)
    const dx = sx - h.x, dz = sz - h.z, k = (dx * c.nx + dz * c.nz) / (Math.hypot(dx, dz) || 1);
    if (k > 0.35) return 1; // стреляют с открытой стороны
    const base = h.peek ? HCOVER.peek : HCOVER.k; return k < 0 ? base : base + (1 - base) * 0.5 * k / 0.35;
  }
  // ближайший край укрытия в R м от (x, z): дома, контейнеры, прилавки, ящики, стены, будки, кадки, скамьи и стоящие машины.
  // { x, z — точка края, nx, nz — от укрытия наружу, low — низкое, kind, ref }
  coverFind(x, z, R = HCOVER.R) {
    let best = null, bd = R; const out = this._cq || (this._cq = []);
    const take = (px, pz, low, kind, ref) => { const dx = x - px, dz = z - pz, d = Math.hypot(dx, dz); if (d > 1e-4 && d < bd) { bd = d; best = { x: px, z: pz, nx: dx / d, nz: dz / d, low, kind, ref }; } };
    queryColliders(x, z, R + 1, out);
    for (const o of out) {
      if (o.y1 !== undefined && o.y1 < 1) continue; // столбик, канат — ниже пояса
      if (o.t === 0 && COVER_BOX[o.tag]) take(clamp(x, o.x0, o.x1), clamp(z, o.z0, o.z1), o.tag === 'crate', o.tag, o);
      else if (o.t === 1 && COVER_RND[o.tag] && o.r >= 0.45) { const dx = x - o.x, dz = z - o.z, l = Math.hypot(dx, dz) || 1; take(o.x + dx / l * o.r, o.z + dz / l * o.r, o.tag !== 'booth', o.tag, o); }
    }
    const car = (c, slow) => { // машина — прямоугольник кузова; едущая укрытием не считается
      if (!slow || Math.abs(c.x - x) > R + 3 || Math.abs(c.z - z) > R + 3) return;
      const ux = Math.sin(c.a), uz = Math.cos(c.a), dx = x - c.x, dz = z - c.z, hl = (c.len || 4.4) / 2, hw = (c.wid || 1.8) / 2;
      const lu = dx * ux + dz * uz, lv = dx * uz - dz * ux; if (Math.abs(lu) < hl && Math.abs(lv) < hw) return;
      const cu = clamp(lu, -hl, hl), cv = clamp(lv, -hw, hw); take(c.x + ux * cu + uz * cv, c.z + uz * cu - ux * cv, true, 'car', c);
    };
    for (const c of this.traffic.cars) car(c, (c.v || 0) < 1.2);
    for (const c of this.vehicles.list) if (c !== this.hero.car && !c.gone) car(c, Math.abs(c.vf || 0) < 1.2);
    return best;
  }
  // Препятствие по пояс на пути (dx, dz), этап 24: где начинается и кончается, какой высоты и куда приземлиться; null — нечего или не перелезть.
  // Идём лучом по пять сантиметров: перила, ящики, скамьи, столики, прилавки в залах и машины
  vaultFind(x, z, dx, dz, reach) {
    const L = this._vq || (this._vq = []); queryColliders(x + dx * 1.8, z + dz * 1.8, 4.2, L);
    const cars = []; for (const c of this.traffic.cars) if ((c.v || 0) < 1.5 && Math.abs(c.x - x) < 7 && Math.abs(c.z - z) < 7) cars.push(c); for (const c of this.vehicles.list) if (!c.gone && Math.abs(c.vf || 0) < 1.5 && Math.abs(c.x - x) < 7 && Math.abs(c.z - z) < 7) cars.push(c);
    const inside = (o, px, pz, pad) => { if (o.t === 0) return px > o.x0 - pad && px < o.x1 + pad && pz > o.z0 - pad && pz < o.z1 + pad; if (o.t === 1) return Math.hypot(px - o.x, pz - o.z) < o.r + pad; const ux = o.x1 - o.x0, uz = o.z1 - o.z0, k = clamp(((px - o.x0) * ux + (pz - o.z0) * uz) / (ux * ux + uz * uz || 1), 0, 1); return Math.hypot(px - o.x0 - ux * k, pz - o.z0 - uz * k) < o.r + pad; };
    const at = (px, pz, pad) => { let h = 0; for (const o of L) { if (o.dead || (o.tag === 'planter' ? false : o.y1 !== undefined && o.y1 < 0.3) || !inside(o, px, pz, pad)) continue; const q = o.y1 !== undefined ? Math.min(o.y1, VAULT.H[o.tag] || 9) : o.h && o.h < 1.4 ? o.h : VAULT.H[o.tag]; if (!q) return 99; h = Math.max(h, q); }
      for (const c of cars) { const sx = Math.sin(c.a), cz = Math.cos(c.a), rx = px - c.x, rz = pz - c.z, f = rx * sx + rz * cz, l = rx * cz - rz * sx; if (Math.abs(f) < (c.len || 4.4) / 2 + pad && Math.abs(l) < (c.wid || 1.8) / 2 + pad) h = Math.max(h, Math.abs(f) > (c.len || 4.4) * 0.22 ? VAULT.H.car : 1.45); } return h; };
    let s0 = -1, s1 = 0, H = 0; for (let s = 0.1; s < reach + VAULT.max; s += 0.05) { const h = at(x + dx * s, z + dz * s, 0.1); if (h > 50) return null; if (h > 0) { if (s0 < 0) { if (s > reach) return null; s0 = s; } s1 = s; H = Math.max(H, h); } else if (s0 >= 0 && s - s1 > 0.35) break; else if (s0 < 0 && s > reach) return null; }
    if (s0 < 0 || s1 - s0 > VAULT.max || H < 0.35) return null;
    for (const add of [0.5, 0.75, 1.05]) { const ex = x + dx * (s1 + add), ez = z + dz * (s1 + add); if (at(ex, ez, 0.28) > 0) continue; const water = !wadable(ex, ez) && seaAt(ex, ez); if (!water && !wadable(ex, ez)) continue; return { s0, s1, H, L: s1 + add, water }; }
    return null;
  }
  // клавиша «Прыжок» (этап 24): куда жмёт игрок, а если стоит — вперёд
  jumpKey() {
    const h = this.hero, I = this.input; if (h.down || h.mode !== 'foot' || h.swim || this.cine || (this.places.rob && !this.places.rob.hall)) return false;
    const r = h.jump(I.mag > 0.1 ? I.mx : 0, I.mag > 0.1 ? I.mz : 0); if (r) { this.sound.play('swing', r === 'vault' ? 0.5 : 0.35); this.S.stats[r === 'vault' ? 'vaults' : 'hops'] = (this.S.stats[r === 'vault' ? 'vaults' : 'hops'] || 0) + 1; } return r;
  }
  // кто на кого смотрит (этап 24): Рико — туда, куда смотрит камера; прохожие рядом — на Рико: каждый третий и все, если он с оружием
  glances(dt) {
    { const v = this.sound.vsrc, lv = v && /re$/.test(v.id || '') && this.sound.voiceLevel ? this.sound.voiceLevel() : -1; this.hero.p.say = lv > 0 ? lv * 0.85 : null; } // Рико отвечает — губы двигаются
    const h = this.hero, p = h.p, chase = VIEW.mode === 'chase' && !this.engine.camera.isOrthographicCamera; headTo(p, chase && h.foot && !(h.aimHold > 0) && !this.cine ? Math.atan2(VIEW.f.x, VIEW.f.z) : null, dt);
    for (const w of this.peds.walkers) { const q = w.p; if (!q.mo || !q.near) continue; const dx = h.x - q.x, dz = h.z - q.z, d2 = dx * dx + dz * dz, see = w.st !== 'down' && h.foot && !h.down && d2 < 42 && d2 > 0.2 && ((w.id || q.idx) % 3 === 0 || h.armed); if (see || Math.abs(q.mo.look) > 0.01) headTo(q, see ? Math.atan2(dx, dz) : null, dt); }
  }
  // клавиша «Укрытие»: рядом есть — прижаться (низкое — присесть), уже в укрытии — выйти
  toggleCover() {
    const h = this.hero; if (h.mode !== 'foot' || h.swim || h.down || h.fly || h.dodge) return false;
    if (h.cover) { h.leaveCover(); return true; }
    const c = h.crouch ? null : this.coverFind(h.x, h.z); if (!c) { if (h.jmp || h.rise || h.take) return false; h.crouch = !h.crouch; this.sound.play('step', 0.5); return true; } // укрытия рядом нет — присел или встал (этап 25)
    if (!h.enterCover(c)) return false; this.sound.play('step', 0.8); this.S.stats.cover = (this.S.stats.cover || 0) + 1; return true;
  }
  dodge() {
    const h = this.hero, inp = this.input; if (h.down || h.mode !== 'foot' || h.swim) return false;
    let dx = inp.mx || 0, dz = inp.mz || 0; if (Math.hypot(dx, dz) < 0.2) { dx = Math.cos(h.a); dz = -Math.sin(h.a); }
    h.rollOk = !!this.people.folk && this.people.has('dive'); // перекат клипом — когда люди-модели и клипы пришли
    if (!h.startDodge(dx, dz)) return false; if (h.dodge.roll) this.people.once(h.p, 'dive'); this.sound.play('swing', 0.7); return true;
  }
  // толчок от сильного удара (этап 24): человек пятится на полметра-метр, оставаясь на ногах
  shove(p, dx, dz, v) { (this.shoves || (this.shoves = [])).push({ p, dx, dz, v }); }
  shoveStep(dt) { const L = this.shoves; if (!L || !L.length) return; for (let i = L.length - 1; i >= 0; i--) { const f = L[i], p = f.p, q = { x: p.x + f.dx * f.v * dt, z: p.z + f.dz * f.v * dt }; pushOut(q, 0.3); p.x = q.x; p.z = q.z; p.dirty = true; f.v -= 9 * dt; if (f.v <= 0) L.splice(i, 1); } }
  // отлёт людей от взрыва (этап 14): упавшие летят по дуге от него и падают дальше; p — человек, (dx, dz) — куда, v — скорость
  launch(p, dx, dz, v) { if (!p) return; if (p.rag) { p.rag.push(dx * v, 2.2 + v * 0.42, dz * v); return; } /* по физике (этап 25) */ (this.flyers || (this.flyers = [])).push({ p, vx: dx * v, vz: dz * v, vy: 2.2 + v * 0.3, h: 0, y0: p.y || 0 }); }
  flyStep(dt) {
    const L = this.flyers; if (!L || !L.length) return;
    for (let i = L.length - 1; i >= 0; i--) { const f = L[i], p = f.p; f.h += f.vy * dt; f.vy -= 14 * dt; const k = Math.exp(-dt * 0.9);
      const q = { x: p.x + f.vx * dt, z: p.z + f.vz * dt }; pushOut(q, 0.3); p.x = q.x; p.z = q.z; f.vx *= k; f.vz *= k; p.dirty = true;
      if (f.h <= 0 && f.vy < 0) { p.y = f.y0; L.splice(i, 1); } else p.y = f.y0 + f.h; }
  }
  cycle(dir, id) { const h = this.hero; if (h.down) return; const w = h.cycle(this.S, dir, id); this.ui.setWeapon(w, this.S.ammo[w] || 0); this.sound.play('click'); }
  // «дело» (E): место под ногами, иначе — «кошелёк или жизнь» для прохожего перед стволом
  use() {
    const h = this.hero; if (h.down || h.take) return;
    { const c = takeCand(this); if (c && takeStart(this, c)) return; } // тихий захват со спины (этап 25)
    if (this.inside.cur || this.inside.go) { if (!this.inside.go) this.heists.use(h); return; } // в помещении налёта (этап 30)
    if (this.shops.cur) { this.shops.use(h); return; } // в магазине (этап 29)
    if (h.mode === 'foot' && this.lifeOn && this.life.use()) return;
    if (this.places.near && this.places.use(h)) return;
    if (h.mode === 'foot' && this.shops.use(h)) return;
    if (h.mode === 'car' && this.missions.shiftUse(h.car)) return; // подработка в такси или скорой (этап 10.2)
    if (h.mode === 'foot' && h.armed && this.mugCand) { const w = this.mugCand; this.mug = { w, t: 2.6 }; this.ui.toast('Кошелёк или жизнь!', 1.6, 'bad'); this.sound.play(w.fem && Math.random() < 0.5 ? 'gun_alert' : 'scream', w.fem ? 1 : 0, this.pan(w.p.x, w.p.z)); this.peds.scare(h.x, h.z, 10, 1); if (w.st === 'flee' || w.st === 'return' || w.st === 'walk' || w.st === 'wait' || w.st === 'cross') { w.st = 'cower'; w.t = 0; w.aimed = 0.6; w.mugT = 0; w.p.moving = false; w.p.act = 'hands'; w.p.actT = 0; } }
  }
  horn() { if (this.hero.mode !== 'car') return; this.sound.play('horn'); for (const c of this.traffic.cars) if (!c.cop && Math.hypot(c.x - this.hero.x, c.z - this.hero.z) < 14) c.honk = Math.min(c.honk, 0.4); }
  // оружейная
  buy(id) {
    const S = this.S, h = this.hero;
    if (id === 'armor') { if (S.money < ARMOR_PRICE || h.armor >= 100) return this.sound.play('deny'); this.pay(-ARMOR_PRICE); h.armor = 100; }
    else { const W = WEAPONS[id]; if (!W) return; const have = !!S.guns[id], price = have && !W.melee ? W.ammoPrice : W.price; if ((have && W.melee) || S.money < price) return this.sound.play('deny'); this.pay(-price); S.guns[id] = 1; if (!W.melee) S.ammo[id] = (S.ammo[id] || 0) + W.clip; if (W.thrown) this.tip('nade'); else h.cycle(S, 1, id); }
    this.sound.play('buy'); this.ui.setHealth(h.health, h.armor); this.ui.setWeapon(h.weapon, S.ammo[h.weapon] || 0); this.save(); this.ui.shop(S);
  }
  openShop() { this.goodsK = null; this.ui.shop(this.S); }
  // ---------- прилавки, автомат, аптечка (этап 29) ----------
  heal(n) { const h = this.hero; h.health = Math.min(100, h.health + n); this.ui.setHealth(h.health, h.armor); }
  openGoods(k) {
    const S = this.S; this.goodsK = k; if (k === 'arcade') { const L = ARC.prizes, n = S.arcPrize || 0; this.ui.toast(n < L.length ? `Ваш рекорд — ${S.arcade || 0}. За ${L[n][0]} очков — приз $${L[n][1]}` : `Ваш рекорд — ${S.arcade || 0}. Все призы ваши!`, 3.4, 'good'); this.sound.play('accept'); return; }
    const left = this.discsLeft(), rows = STOCK[k].map(id => { const q = GOODS[id]; let off = '', note = q.note; if (q.med) { note = `${q.note}. В кармане: ${S.med || 0} из ${MED.max}`; if ((S.med || 0) >= MED.max) off = 'Полно'; } if (q.disc) { note = `${q.note}. Собрано: ${DISCS - left} из ${DISCS}`; if (!left) off = 'Собрано'; } if (q.walk && S.walkman) off = 'Есть'; if (q.hp && !q.run && this.hero.health >= 100) off = 'Сыты'; return { id, name: q.name, note, price: q.price, off, icon: this.goodIco(id) }; });
    this.ui.goods(S, SHOP_KIND[k].name, rows);
  }
  // продавец говорит: приветствие, прощание, «не стреляйте»
  shopVoice(kind, what) {
    const H = this.shops.cur, p = H && H.people.find(q => q.role === 'seller'); if (!p) return; const id = what === 'hi' ? 'sh_' + kind : what === 'bye' ? 'bye' : kind === 'guns' ? 'rob_guns' : ['cafe', 'diner', 'pharm', 'wear'].includes(kind) ? 'rob_f' : 'rob_m'; if (STREET_TEXT[id]) this.life.say(p, id, { r: 16, vol: 0.95 });
  }
  goodIco(id) { const C = this._gi || (this._gi = {}); return C[id] || (C[id] = goodIcon(id).toDataURL()); }
  discsLeft() { let n = DISCS; for (let i = 0; i < DISCS; i++) if ((this.S.discs || 0) & (1 << i)) n--; return n; }
  buyGood(id) {
    const S = this.S, q = GOODS[id], h = this.hero; if (!q) return; if (S.money < q.price) { this.sound.play('deny'); this.ui.toast('Не хватает денег', 1.8, 'bad'); return; }
    if ((q.med && (S.med || 0) >= MED.max) || (q.disc && !this.discsLeft()) || (q.walk && S.walkman) || (q.hp && !q.run && h.health >= 100)) { this.sound.play('deny'); return; }
    if (q.tip) { const L = this.pickups.list.filter(p => p.kind === 'flam' && !S.flam[p.id]).sort((a, b) => Math.hypot(a.x - h.x, a.z - h.z) - Math.hypot(b.x - h.x, b.z - h.z)); if (!L.length) { this.sound.play('deny'); this.ui.toast('Все фламинго уже найдены: бармену нечего рассказать', 2.6, 'bad'); return; } this.wp = null; this.setWaypoint(L[0].x, L[0].z); this.ui.toast('Бармен шепчет: рядом с меткой на карте спрятан фламинго', 3.4, 'good'); }
    if (this.shops.cur) this.shops.cur.bought = true; this.pay(-q.price); this.sound.play('buy'); if (q.hp) { this.heal(q.hp); this.sound.play('eat'); } if (q.run) { h.perk = Math.max(h.perk || 0, q.run); this.ui.toast('Бодрость: бег быстрее', 2, 'good'); }
    if (q.med) S.med = (S.med || 0) + 1;
    if (q.disc) { const L = []; for (let i = 0; i < DISCS; i++) if (!((S.discs || 0) & (1 << i))) L.push(i); S.discs = (S.discs || 0) | (1 << L[Math.floor(this.R() * L.length)]); this.sound.nextTrack(); if (!this.discsLeft()) { this.pay(DISC_PRIZE); this.sound.play('mission'); this.ui.toast(`Коллекция собрана! Приз коллекционера: +$${DISC_PRIZE.toLocaleString(loc())}`, 4, 'good'); } }
    if (q.walk) { S.walkman = 1; this.sound.walk = true; this.ui.toast(`Плеер ваш: музыка играет и пешком. ${this.keyName('mute')} — выключить и включить`, 4, 'good'); }
    if (q.lotto) { const w = lottoRoll(this.R()); S.stats.lotto = (S.stats.lotto || 0) + 1; if (w) { this.pay(w); this.sound.play(w >= 1000 ? 'mission' : 'cash'); this.ui.toast(w >= 1000 ? `ДЖЕКПОТ! +$${w.toLocaleString(loc())}` : `Билет выиграл $${w}`, 3, 'good'); } else this.ui.toast('Билет не выиграл', 1.8); }
    this.save(); if (this.goodsK) this.openGoods(this.goodsK);
  }
  openArcade() {
    const S = this.S, A = this.arcade || (this.arcade = new Arcade({ sound: this.sound, text: tr, close: () => this.closeArcade(), again: () => { if (S.money < 2) { this.sound.play('deny'); return false; } this.pay(-2); return true; }, over: (score, best) => { if (best) S.arcade = score; while ((S.arcPrize || 0) < ARC.prizes.length && score >= ARC.prizes[S.arcPrize || 0][0]) { const p = ARC.prizes[S.arcPrize || 0]; S.arcPrize = (S.arcPrize || 0) + 1; this.pay(p[1]); this.sound.play('cash'); this.ui.toast(`${p[0]} очков: приз $${p[1]}`, 3, 'good'); } this.arcNote(); this.save(); } }));
    this.ui.show('arcade'); this.arcNote(); A.open(this.ui.el('arc-cv'), S.arcade || 0); return A;
  }
  arcNote() { const S = this.S, L = ARC.prizes, n = S.arcPrize || 0; this.ui.el('arc-note').textContent = n < L.length ? `За ${L[n][0]} очков — приз $${L[n][1]}` : 'Все призы ваши!'; }
  closeArcade() { if (!this.arcade || this.arcade.st === 'off') return; this.arcade.close(); this.sound.play('click'); this.ui.show('play'); }
  // аптечка в кармане: стало совсем плохо — перевязался сам
  medTick(dt) { const h = this.hero, S = this.S; if (h.perk > 0 && (h.perk -= dt) <= 0) this.ui.toast('Бодрость прошла', 1.6); if (S.med > 0 && !h.down && h.health > 0 && h.health < MED.at) { S.med--; this.heal(MED.hp); this.sound.play('heal'); this.ui.toast(`Аптечка: +${MED.hp} здоровья. Осталось: ${S.med}`, 2.4, 'good'); } }
  // отдых в отеле или гараже: здоровье, сохранение, шесть часов вперёд
  rest(p) {
    if (this.police.stars > 0) { this.ui.toast('Сначала оторвитесь от полиции', 2.2, 'bad'); this.sound.play('deny'); return; }
    if (this.missions.cur) { this.ui.toast('Сначала закончите дело', 2.2, 'bad'); this.sound.play('deny'); return; }
    const h = this.hero; h.health = 100; this.S.time = (this.S.time + 360) % 1440; this.places.bizTick(360); this.ui.setHealth(100, h.armor); this.fade(0.9); this.savePos(); this.save(); this.sound.play('accept');
    this.ui.toast(`${p.kind === 'home' ? 'Отель «Солана»' : 'Гараж'}: вы отдохнули, игра сохранена`, 3, 'good');
  }
  // ---------- конец: погиб или задержан ----------
  wasted() {
    const h = this.hero; if (h.down) return; if (h.car) this.leaveCar(true); if (h.boat) this.leaveBoat(true); h.stopSwim();
    { const q = this.hurtFrom, dx = q ? h.x - q.x : -Math.sin(h.a), dz = q ? h.z - q.z : -Math.cos(h.a), l = Math.hypot(dx, dz) || 1; this.people.die(h.p, dx / l * 2.8, 1.1, dz / l * 2.8); } // герой тоже падает по физике (этап 25)
    h.drop(); this.deadT = 0; this.deadKind = 'wasted'; this.slowMo(SLOW.dead, SLOW.deadT); this.S.stats.wasted++; this.sound.play('wasted'); this.sound.siren(0); this.missions.event('wasted'); if (this.places.rob) this.places.endRob(false);
    this.ui.dead('wasted', 'Клиника «Санта-Роза» поставит вас на ноги');
  }
  busted() {
    const h = this.hero; if (h.down) return; if (h.car) this.leaveCar(true); if (h.boat) this.leaveBoat(true); h.stopSwim();
    h.drop(); h.p.act = 'hands'; this.deadT = 0; this.deadKind = 'busted'; this.S.stats.busted++; this.sound.play('busted'); this.sound.siren(0); this.missions.event('busted'); if (this.places.rob) this.places.endRob(false);
    this.ui.dead('busted', 'Оружие изымут, залог — из ваших денег');
  }
  respawn() {
    if (this.heists.respawn()) return; /* погиб в помещении налёта — с последней точки (этап 30) */ this.shops.close(); this.shops.go = null; const S = this.S, h = this.hero, bust = this.deadKind === 'busted', p = placeById(bust ? 'police' : 'hospital') || placeById('home');
    const fee = Math.min(bust ? 1500 : 800, Math.round(S.money * 0.1 / 10) * 10);
    this.police.clear(true); S.time = (S.time + 240) % 1440; this.places.bizTick(240);
    if (bust) { S.guns = { fist: 1 }; for (const k in S.ammo) S.ammo[k] = 0; h.weapon = 'fist'; h.armor = 0; }
    h.mode = 'foot'; h.boat = null; h.stopSwim(); h.health = 100; h.p.fall = 0; h.p.sink = 0; h.p.act = null; h.p.gun = 0; this.board.clear();
    h.place(p.x + p.nx * 1.4 + p.nz * 2, p.z + p.nz * 1.4 - p.nx * 2, Math.atan2(p.nx, p.nz));
    S.pos = { x: +h.x.toFixed(2), z: +h.z.toFixed(2), a: +h.a.toFixed(3), car: null }; // «Продолжить» — у дверей клиники или участка (этап 11)
    this.cam.x = h.x; this.cam.z = h.z; this.deadKind = ''; this.mug = null;
    if (fee) { S.money -= fee; this.ui.setMoney(S.money, true); }
    this.ui.setHealth(100, h.armor); this.ui.setWeapon(h.weapon, S.ammo[h.weapon] || 0); this.ui.setStars(0); this.ui.show('play'); this.fade(0.8);
    this.ui.toast(bust ? `Вас отпустили под залог${fee ? ': −' + fmt$(fee) : ''}. Оружие осталось в участке` : `Вас подлатали${fee ? ': счёт клиники −' + fmt$(fee) : ''}`, 4.2);
    this.save();
  }
  // меню: город живёт, герой стоит у отеля
  idle(dt) {
    const h = this.hero; this.time += dt; this.night = this.forceNight != null ? this.forceNight : nightOf(this.S.time); swellTick(this.time, this.weather.rain);
    this.signals.update(dt); this.boats.update(dt); this.buoys.update(dt); this.atmos.update(dt, this.time, 430, this.weather.rain, true); this.atmos.mist = 0; this.atmos.rays = this.forceNight != null ? 0 : raysAt(phaseOf(this.S.time), 430);
    this.traffic.obst.length = 0; this.traffic.update(dt, h, this.peds); this.traffic.events.length = 0;
    this.peds.update(dt, { hero: h, cars: [] }); this.peds.events.length = 0; this.board.update(dt); this.people.update(dt);
    const port = this.engine.height > this.engine.width, tx = h.x + (port ? CF.x * -6 : CR.x * -8 + CF.x * 1.5), tz = h.z + (port ? CF.z * -6 : CR.z * -8 + CF.z * 1.5), k = 1 - Math.exp(-dt * 3);
    this.cam.x += (tx - this.cam.x) * k; this.cam.z += (tz - this.cam.z) * k; this.zoom += (1.02 - this.zoom) * k; this.shake = 0;
    this.seeK = 0; U.uSeeD.value.w = 0; // в меню «окно» к герою закрыто
  }
  // ---------- шаг игры ----------
  step(dt) {
    const S = this.S, h = this.hero, T = this.traffic, V = this.vehicles, ui = this.ui, snd = this.sound;
    for (let i = this.lateQ.length - 1; i >= 0; i--) { const q = this.lateQ[i]; if (q && (q.t -= dt) <= 0) { this.lateQ.splice(i, 1); q.fn(); } }
    this.time += dt; S.playT += dt; S.time = (S.time + dt) % 1440; this.night = this.forceNight != null ? this.forceNight : nightOf(S.time); swellTick(this.time, this.weather.rain); // волны глади (этап 12)
    this.places.bizTick(dt); // выручка своих заведений (этап 10.3): минута игры — секунда
    if (h.mode === 'car') S.stats.dist = (S.stats.dist || 0) + Math.abs(h.speed || 0) * dt;
    if ((this.achT = (this.achT || 0) - dt) <= 0) { this.achT = 1; this.checkAch(); }
    this.atmos.update(dt, this.time, 430, this.weather.rain, true);
    { const x = phaseOf(S.time), fc = this.forceNight != null; this.atmos.mist = fc ? 0 : mistAt(x, 430) * (1 - Math.min(1, this.weather.rain * 2.5)); this.atmos.rays = fc ? 0 : raysAt(x, 430) * (1 - Math.min(1, this.weather.rain * 2)); }
    this.signals.update(dt); this.weather.update(dt); this.people.rain = this.weather.rain; this.boats.update(dt); this.buoys.update(dt);
    if (this.fadeT > 0) { this.fadeT -= dt; if (this.fadeT <= 0) ui.fade(false); }
    this.hitCd -= dt;
    const inp = this.auto ? this.auto(dt) : this.input.poll();
    if (this.wheelOpen) { inp.mx = inp.mz = inp.mag = 0; inp.fire = false; } // выбирает оружие — стоит и не стреляет
    // --- герой
    if (h.mode === 'down') {
      h.p.moving = false; if (this.deadKind === 'wasted') h.p.fall = Math.min(1, h.p.fall + dt * 3); h.p.y = groundY(h.x, h.z);
      this.deadT += dt; if (this.deadT > 3.4 && !this.fadeT) this.fade(1.2); if (this.deadT > 4.0) this.respawn();
    } else if (h.mode === 'car') {
      const car = h.car, dyn = this._dyn || (this._dyn = []); dyn.length = 0; for (const q of T.dyn) dyn.push(q); V.dynFor(car, dyn);
      car.wet = this.weather.wet; car.update(dt, car.onFire && car.burn < 1.2 ? COAST : inp, dyn);
      if (car.bash > 0) { const by = car.bashBy; if (car.bash > car.impact) { car.impact = car.bash; car.hit = car.bashAt; car.impactTag = 'car'; if (car.bash > 3.3 && car.hit) car.dent(car.hit, car.bash); } if (by && by.copCar) this.pursuit.hitHero(by, car.bash); car.bash = 0; } // ударили в машину героя (этап 26)
      h.x = car.x; h.z = car.z; h.a = car.a; h.speed = car.speed; h.still = car.still; h.cool = Math.max(0, h.cool - dt); h.aimHold = Math.max(0, h.aimHold - dt);
      if (car.sunk) { V.remove(car); this.carSunk(car); }
      else {
        if (!car.fly && (this.landT = (this.landT || 0) - dt) <= 0) { this.landT = 0.4; if (surfaceR(car.x, car.z) !== 'water') { this.lastLand.x = car.x; this.lastLand.z = car.z; } }
        if (car.impact > 2.2) {
          const k = clamp(car.impact / 9, 0.15, 1); if (car.impact > 10) snd.play('crash_big', clamp(car.impact / 16, 0.6, 1)); else snd.play('crash', k); if (car.impact < 4 && car.impactTag === 'car' && car.speed > 5 && (this.scrT || 0) < this.time) { this.scrT = this.time + 0.7; snd.play('scrape', 0.7); } this.shake = Math.max(this.shake, k * 0.5); if (car.hit) this.dfx.sparks(car.hit.x, car.hit.z, car.hit.nx, car.hit.nz, k, car.el || 0);
          if (car.impact > CRASH.hero) { this.slowMo(CRASH.slow, CRASH.slowT); this.shake = Math.max(this.shake, 0.9); car.haz = true; if (car.hit) for (let i = 0; i < 3; i++) this.fx.dust(car.hit.x, car.hit.z, 1.6); } // тяжёлая авария: время вязнет (этап 26)
          if (car.impact > 7) { this.hitStop(STOP.crash); if (car.hit) this.breakGlass(car, car.hit.x, car.hit.z, car.hit.nx, car.hit.nz, car.impact > 11 ? 1 : 0.5); }
          if (car.impact > 5) { car.hurt((car.impact - 5) * 3.2); if (car.impact > 12) this.hurtHero((car.impact - 12) * 2.2, car.x, car.z); }
          if (car.impactTag === 'b' && car.impact > SHOPGLASS.v && car.hit) { const W = this.shopGlass.find(car.hit.x, null, car.hit.z, 1.2, 0.6); if (W) this.glassOut(W, -car.hit.nx, -car.hit.nz, clamp(car.impact / 10, 0.5, 1)); } // в витрину — стекло вдребезги (этап 12)
          this.carfx.impact(car);
        }
        this.carfx.update(dt, car, this.weather.wet);
        if (car.tag === 'hero' && !car.garageOk) this.applyGarage(car);
        for (const e of car.events) {
          if (e.t === 'curb') snd.play('curb', clamp(e.v / 10, 0.3, 1));
          else if (e.t === 'takeoff') { this.jump = { ramp: e.ramp, v: e.v }; if (e.v > SLOW.jumpV) this.slowMo(SLOW.jump, SLOW.jumpT); } // в полёте время течёт медленнее
          else if (e.t === 'land') { snd.stunt('land', clamp(e.v / 8, 0.3, 1)); this.shake = Math.max(this.shake, clamp(e.v / 14, 0.15, 0.45)); this.slowT = Math.min(this.slowT, SLOW.out); this.fx.dust(car.x, car.z, 1.4); this.landed(car, e); }
          else if (e.t === 'burn') { ui.toast('Машина горит — выходите!', 2.6, 'bad'); snd.play('fire', 1); }
        }
        car.events.length = 0;
        // стрельба из окна: пистолет и узи, мышью (или кнопкой на экране)
        if ((this.input.mouse.down || this.input.btn.fire) && h.armed && h.gun.gun === 1 && !this.auto) { const d = this.aimDir(false); this.attack(d); }
      }
    } else if (h.mode === 'boat') {
      const b = h.boat; b.update(dt, b.dead ? COAST : inp, this.fleet.all());
      h.x = b.x; h.z = b.z; h.a = b.a; h.speed = b.speed; h.vx = b.vx; h.vz = b.vz; h.still = b.still; h.cool = Math.max(0, h.cool - dt); h.aimHold = Math.max(0, h.aimHold - dt);
      if (b.impact > 2.2) { const k = clamp(b.impact / 9, 0.15, 1); snd.play('crash', k * 0.8); this.shake = Math.max(this.shake, k * 0.45); this.fx.splash(b.x + Math.sin(b.a) * b.len * 0.45, b.z + Math.cos(b.a) * b.len * 0.45); if (b.impact > 11) this.hurtHero((b.impact - 11) * 2, b.x, b.z); }
      if (b.dead) { ui.toast(`${b.S.name} тонет — прыгайте!`, 2.6, 'bad'); snd.play('splash', 1); this.leaveBoat(true); }
      if (h.mode === 'boat' && (this.input.mouse.down || this.input.btn.fire) && h.armed && h.gun.gun === 1 && !this.auto) { const d = this.aimDir(false); this.attack(d); } // стрельба с борта: пистолет и узи
    } else {
      // пешком: куда целится, идёт, бьёт
      if (this.mug) { const m = this.mug, w = m.w; m.t -= dt; const d = Math.hypot(w.p.x - h.x, w.p.z - h.z); if (m.t <= 0 || w.st === 'down' || d > 9 || !h.armed) this.mug = null; else { h.aimHold = Math.max(h.aimHold, 0.3); h.target = w; this.aim.x = (w.p.x - h.x) / (d || 1); this.aim.z = (w.p.z - h.z) / (d || 1); if (w.mugged && m.t > 0.5) m.t = 0.5; } }
      const lock = this.places.rob && !this.places.rob.hall, fire = inp.fire && !lock && !h.swim, aiming = h.armed && !h.swim && (fire || this.input.mouse.right); // в воде руки заняты // налёт у двери держит ствол на продавце; в зале руки свободны (этап 7)
      let dir = this.aim;
      if (!this.mug) { dir = this.aimDir(fire || aiming); h.target = aiming && this.aimT && this.aimT.kind === 'ped' && this.aimT.d < 8 ? this.aimT.ref : null; }
      if (aiming) h.aimHold = Math.max(h.aimHold, 0.3);
      if (lock) { h.aimHold = Math.max(h.aimHold, 0.3); dir = { x: h.aimX, z: h.aimZ }; }
      else if (this.halls.busy) { const o = this.halls.busy.o, l = Math.hypot(o.x - h.x, o.z - h.z) || 1; h.aimHold = Math.max(h.aimHold, 0.3); dir = { x: (o.x - h.x) / l, z: (o.z - h.z) / l }; } // ломает сейф или кладёт в сумку — лицом к добыче
      if (h.take) takeStep(this, dt); else h.walk(dt, inp, dir); if (h.tossW) h.p.wpn = h.tossW; h.reloadStep(dt, S);
      if (fire && !h.take && (h.gun.melee || h.gun.auto || !this.fireHeld || (h.cool <= 0 && !h.gun.thrown))) this.attack(dir);
      if (h.thrown && !h.swim && !h.take && !lock && S.ammo[h.weapon] > 0) { const q = this.throwPt(h.gun), s = Math.sin(h.a), c = Math.cos(h.a); this.nades.arc(h.x + s * 0.3 - c * 0.2, h.p.y + 1.78 - h.duck, h.z + c * 0.3 + s * 0.2, q.x, q.z, h.gun.range, h.weapon === 'molotov' ? 2.5 : 5); this.arcOn = true; } else if (this.arcOn) { this.arcOn = false; this.nades.arc(null); }
      this.fireHeld = fire;
      for (const e of h.events) {
        if (e.t === 'step') snd.play('step', e.run ? 1 : 0.6);
        else if (e.t === 'splash') { snd.play('dive', 0.9); this.fx.splash(e.x, e.z); this.missions.event('swim'); }
        else if (e.t === 'stroke') { snd.play('stroke', 0.45); if (this.R() < 0.5) this.fx.drip(h.x + Math.sin(h.a) * 0.6, h.z + Math.cos(h.a) * 0.6); }
        else if (e.t === 'climb') { snd.play('step', 0.8); this.fx.drip(e.x, e.z); }
        else if (e.t === 'knock') { snd.play('thud', 1); this.shake = Math.max(this.shake, 0.3); } // отлетел (этап 14)
        else if (e.t === 'land') { snd.play('step', 1); this.fx.dust(h.x, h.z, e.v ? 0.45 + e.v * 0.4 : 0.8); }
        else if (e.t === 'reload') snd.play(RELOAD_SND[e.id], 0.9); // этап 25
        else if (e.t === 'loaded') ui.setWeapon(h.weapon, S.ammo[h.weapon] || 0);
        else if (e.t === 'skid') { snd.play('step', 0.9); this.fx.dust(h.x, h.z, 0.4); } // затормозил с бега (этап 24)
      }
      h.events.length = 0;
      this.glances(dt);
      if (!h.swim) { if (!h.jmp) this.heroVsCars(); this.lastLand.x = h.x; this.lastLand.z = h.z; } else h.sync();
    }
    if (h.health <= 0 && !h.down) this.wasted();
    this.flyStep(dt); this.shoveStep(dt); // отлетевшие от взрыва (этап 14), отброшенные ударом (этап 24)
    // --- поток: помехи на дороге — герой и брошенные машины
    { const ob = T.obst; ob.length = 0; if (h.mode === 'car') ob.push(h.car); else if (!h.down) ob.push(h);
      for (const c of V.list) { if (c === h.car) continue; if ((c.roadT = (c.roadT || 0) - dt) <= 0) { c.roadT = 1; c.onRoad = surfaceR(c.x, c.z) === 'road'; } if (c.onRoad) ob.push(c); } }
    T.update(dt, h, this.peds);
    for (const c of [...T.cars]) if (c.hitV > 0) { const v = c.hitV, push = c.push, by = c.hitCar, mine = !by || by === h.car; c.hitV = 0; c.push = null; c.hitCar = null; this.carfx.trafficHit(c, v); if (!mine) { if (v > CRASH.v) this.crashOff(c, v, push); else if (!c.cop) c.panic = Math.max(c.panic, 3); continue; }
      if (v > CRASH.v && c.hp > (v - 2.5) * 4.5 && this.canCrash(c)) { this.police.crime(c.cop ? 'copcar' : 'hitcar', c.x, c.z); this.crashOff(c, v, push); continue; } // тяжёлый удар: дальше — по физике (этап 26)
      if (v > 2.5) { c.hp -= (v - 2.5) * 4.5; if (!c.cop) c.panic = Math.max(c.panic, 4 + v * 0.3); this.police.crime(c.cop ? 'copcar' : 'hitcar', c.x, c.z); if (c.hp <= 0) this.wreck(c); } }
    for (const e of T.events) { const k = this.vol(e.x, e.z, 50); if (k > 0.05) snd.play('honk', k, this.pan(e.x, e.z)); } T.events.length = 0;
    if ((this.refillT -= dt) <= 0) {
      this.refillT = 1.5;
      // затор за кадром не должен стоять вечно: кто простоял дольше сорока секунд вдали от героя — уезжает из города, на его место приедет другой
      for (const c of [...T.cars]) if ((c.idle || 0) > 40 && !c.hot && !c.job && !(c.out > 0) && Math.hypot(c.x - h.x, c.z - h.z) > 62) T.removeCar(c);
      if (T.cars.filter(c => !c.extra).length < T.want && !this.flowOff && T.cars.filter(c => c.cop && !c.extra).length >= this.police.base) { const q = T.spot(h.x, h.z, FLOW.ring[0], 170, (x, z) => this.unseen(x, z), 0.6); if (q) { const c = T.spawnCar(T.protos[Math.floor(this.R() * T.protos.length)], false, q.e, q.from, q.s, q.lane); if (T.people && c.seats) c.riders = [T.people.addRider(c, 0, { seed: 1 + Math.floor(this.R() * 1e9) })]; } }
      else if (T.cars.filter(c => !c.extra).length < T.want) T.refill(h.x, h.z, 105, T.cars.filter(c => c.cop && !c.extra).length < this.police.base);
    }
    this.flowNear(dt); this.passBy(dt); T.wide = this.pursuit.units.length > 0; V.more = this.pursuit.units.length + 3; V.wet = this.weather.wet;
    V.update(dt, h.x, h.z, h.car, T.dyn); this.pursuit.update(dt, h);
    { let bl = 0, bp = 0; // огонь: вспышка, когда машина загорелась, потом треск — громче у ближней горящей (этап 5)
      for (const c of V.list) {
        if (!(c.burn > 0)) c.fireSaid = false;
        if (!(c.burn > 0 || (c.dead && c.wreckT < 28))) continue;
        if (this.R() < dt * (c.dead ? 9 : 22)) this.fx.burn(c.x, 0.9, c.z, c.dead ? 0.8 : 1);
        if (c.burn > 0 && !c.fireSaid) { c.fireSaid = true; if (c !== h.car) snd.play('fire', this.vol(c.x, c.z, 40), this.pan(c.x, c.z)); }
        const k = this.vol(c.x, c.z, 45) * (c.dead ? 0.7 : 1); if (k > bl) { bl = k; bp = this.pan(c.x, c.z); }
      }
      snd.burn(h.down ? 0 : bl, bp); }
    { const F = this.flames; F.begin(dt); for (const f of this.nades.fires) F.pool(f.x, f.y + 0.02, f.z, f.R, f.k || 0, Math.abs(f.x * 0.37) % 1, VIEW.f); // языки пламени (этап 25): лужа огня и горящие машины
      for (const c of V.list) { const b = c.burn > 0 ? 1 : c.dead && c.wreckT < 28 ? 0.62 * Math.min(1, (28 - c.wreckT) / 6) : 0; if (!b || Math.abs(c.x - this.cam.x) > 90 || Math.abs(c.z - this.cam.z) > 90) continue; const s = Math.sin(c.a), q = Math.cos(c.a), L = (c.len || 4.4) * (c.dead ? 0.32 : 0.36); for (let i = 0; i < 5; i++) { const o = (c.dead ? (i - 2) / 2 : 0.55 + 0.45 * ((i * 0.618) % 1)) * L, w = ((i * 0.381) % 1 - 0.5) * 1.1; F.put(c.x + s * o + q * w, (c.y || 0) + (c.dead ? 0.35 : 0.75), c.z + q * o - s * w, 1.25 + 0.5 * ((i * 0.7) % 1), 1.1, b, Math.abs(i * 0.618 + c.x * 0.01) % 1); } }
      F.end(); }
    if (this.birds) this.birds.update(dt, this.night, h.x, h.z, h.mode === 'foot' && h.speed > 3.6); // птицы: пеликаны, чайки, голуби (этап 6)
    { const on = this.night > 0.45; if (on !== this.nightCrowd) { this.nightCrowd = on; for (const p of this.peds.statics) if (p.night) { p.vis = on; p.dirty = true; } } } // очередь у клуба — только вечером и ночью
    // --- прохожие, полиция, места, задания
    this.peds.update(dt, { hero: h, cars: V.list });
    // --- этап 9: укрытие, вертолёт, охрана и банды, жители, заслоны
    { const cv = this.coverAt(h); if (cv !== this.cover && cv && this.police.stars) ui.toast(`Укрытие: ${cv.name} — розыск спадает быстрее`, 2.4, 'good'); this.cover = cv; this.police.cover = cv ? 1 : 0; }
    { const st = this.police.stars, H = this.heli, hv = this._hv || (this._hv = { x: 0, z: 0, vx: 0, vz: 0 }), mv = h.car || h.boat; hv.x = h.x; hv.z = h.z; hv.vx = mv ? mv.vx : (h.vx || 0); hv.vz = mv ? mv.vz : (h.vz || 0);
      this.heliSees = H.update(dt, hv, st >= HELI.stars && !h.down, !!(this.cover && this.cover.air), this.police.lastSeen, this.night);
      for (const e of H.events) { if (e.t === 'smoke') this.fx.burn(e.x, e.y, e.z, 0.8); else if (e.t === 'boom') this.heliCrash(e.x, e.z, e.water); else if (e.t === 'mega') this.say('heli_mega', H.x, H.z, 1); }
      if (H.alive && H.hp < HELI.hp * 0.5 && this.R() < dt * 12) this.fx.burn(H.x, H.y + 1.6, H.z, 0.6); // подбитый дымит
      if (this.heliSees && st >= 5 && H.snipe()) this.sniper();
      snd.heli(H.on && !h.down ? Math.max(0, 1.15 - Math.hypot(H.x - this.cam.x, H.z - this.cam.z) / 130) : 0, H.on ? this.pan(H.x, H.z) : 0);
      if (H.alive && !this.heliSaid) { this.heliSaid = true; this.radio('heli'); ui.toast('Полицейский вертолёт! Прячьтесь: под мост, под навесы рынка, между контейнерами', 3.4, 'bad'); } else if (!H.on) this.heliSaid = false; }
    this.tac.update(dt, h); this.nades.update(dt); if (this.arcOn && h.mode !== 'foot') { this.arcOn = false; this.nades.arc(null); }
    this.foes.update(dt, h); for (const e of this.foes.events) if (e.t === 'runover') { snd.play('thud', clamp(e.v / 12, 0.4, 1), this.pan(e.x, e.z)); this.fx.bonk(e.x, 1.1, e.z); if (!e.killed) this.police.crime('runover', e.x, e.z); } this.foes.events.length = 0;
    this.gangs.update(dt, h, this.aim); this.citizens.update(dt, h); this.blocks.update(dt, h, this.police.stars);
    { const ch = this.police.stars >= 3 && !h.down; if (ch !== snd.chase) { snd.chase = ch; if (h.mode === 'car') snd.retune(); } } // в погоне — своя музыка
    this.heatL = this.heatLevel(h, dt); snd.heat(this.heatL, h.down ? 'off' : h.mode === 'car' || h.mode === 'boat' ? 'drive' : 'foot'); // музыка растёт с розыском (этап 18)
    { const A = this.shopAlarm; snd.shopAlarm(A && this.time < A.until && !h.down ? this.vol(A.x, A.z, 70) : 0, A ? this.pan(A.x, A.z) : 0); } // звонок сигнализации магазина
    this.police.update(dt, h); this.fleet.update(dt, h, this.police.stars);
    this.medTick(dt); this.shops.update(dt, h, this.night); this.heists.update(dt, h); this.life.update(dt); this.places.update(dt, h, this.night); this.missions.update(dt, h);
    if (this.replay && h.mode === 'car') this.replay.rec(dt, this.time, h.car, T.cars); // последние секунды езды — для повтора прыжка (этап 10.2)
    for (const e of this.peds.events) this.pedEvent(e); this.peds.events.length = 0;
    this.pickups.update(dt, h.x, h.z, h.mode === 'car' ? 2.3 : h.mode === 'boat' ? h.boat.len * 0.5 : 1.15, it => !h.down && this.take(it));
    // --- сирены, маршрут, сохранение
    { let lv = 0, px = 0; if (this.police.stars > 0) for (const c of T.cars) if (c.cop && c.hot) { const k = clamp(1.2 - Math.hypot(c.x - h.x, c.z - h.z) / 90, 0.15, 1); if (k > lv) { lv = k; px = this.pan(c.x, c.z); } } snd.siren(h.down ? 0 : lv, px); }
    { if (this.wp && Math.hypot(h.x - this.wp.x, h.z - this.wp.z) < 14) { this.wp = null; ui.toast('Метка: вы на месте', 2, 'good'); }
      const t = this.goal(); this.target = t;
      if (t && h.mode === 'car' && !t.job) { if ((this.routeT -= dt) <= 0) { this.routeT = 0.5; const poi = this._poi && this._poi.tx === t.x && this._poi.tz === t.z ? this._poi : (this._poi = Object.assign(curbPoi(t.x, t.z), { tx: t.x, tz: t.z })); this.route = Math.hypot(t.x - h.x, t.z - h.z) > 26 ? routeTo(h.x, h.z, Math.sin(h.a), Math.cos(h.a), poi, this.lvlHero()) : null; if (this.route) this.tip('route'); } }
      else this.route = null; }
    if ((this.saveT += dt) > 20) { this.saveT = 0; if (!this.police.stars && !this.missions.cur && !h.down) { this.savePos(); this.save(); this.tip('save'); } } // автосохранение: и место героя (этап 11)
    this.board.update(dt); this.people.update(dt);
    { const L = this._wbL || (this._wbL = []); L.length = 0; // свет фар на стенах (этап 12)
      for (const c of this.traffic.cars) if (c.beam) L.push({ o: c, x: c.mesh.position.x, z: c.mesh.position.z, a: c.mesh.rotation.y, front: c.L1, beam: c.beam, off: c.L1 - 0.25, len0: NIGHT_LIGHT.beamLen - 1.3, on: c.mesh.visible !== false && c.beam.visible !== false });
      for (const v of this.vehicles.list) if (v.beam && v.beamL1 != null) L.push({ o: v, x: v.x, z: v.z, a: v.a, front: v.beamL1, beam: v.beam, off: v.beamL1 - 0.3, len0: NIGHT_LIGHT.beamLen, on: v.beam.visible });
      this.wallBeams.update(dt, L, this.cam.x, this.cam.z, this.night); }
    this.shopGlass.update(dt, h.x, h.z, this.night); // витрины вставляют снова (этап 12)
    // --- камера
    let tx = h.x, tz = h.z, zm = S.set.zoom * FOOT_ZOOM, zk = 2.4;
    if (h.mode !== 'car' && h.mode !== 'boat') { // пешком: чем спокойнее, тем ближе
      const F = FOOT_CAM; zk = 1.7;
      zm = S.set.zoom * (h.down ? F.down : (h.speed > 3.6 ? F.run : h.speed > 0.4 ? F.walk : F.idle) - (h.armed ? F.armed : 0) - Math.min(F.starMax, this.police.stars * F.star));
      if (!h.down && !this.mouseMode) { // без мыши камера заглядывает вперёд: по прицелу, а на бегу — по ходу
        if (h.armed && h.aimHold > 0) { tx += this.aim.x * 2.4; tz += this.aim.z * 2.4; }
        else if (h.speed > 3.6) { tx += h.vx * 0.28; tz += h.vz * 0.28; }
      }
    }
    if (h.mode === 'car') { const c = h.car, sf = clamp(c.speed / 20, 0, 1), fx = Math.sin(c.a), fz = Math.cos(c.a), ld = clamp(c.vf * 0.55, -2.5, 11); tx = c.x + fx * ld; tz = c.z + fz * ld; zm = S.set.zoom * 0.96 / (1 + 0.42 * sf); }
    else if (h.mode === 'boat') { const c = h.boat, sf = clamp(c.speed / 22, 0, 1), fx = Math.sin(c.a), fz = Math.cos(c.a), ld = clamp(c.vf * 0.6, -2.5, 13); tx = c.x + fx * ld; tz = c.z + fz * ld; zm = S.set.zoom * 0.9 / (1 + 0.45 * sf); } // на воде видно дальше: полицейские катера заходят издалека
    else if (this.aimPt && h.armed && this.mouseMode && !h.down) { const zz = h.gun.zoom && this.input.mouse.right, k = zz ? 0.62 : 0.26, m = zz ? 24 : 5; tx += clamp((this.aimPt.x - h.x) * k, -m, m); tz += clamp((this.aimPt.z - h.z) * k, -m, m); } // снайперская: правая кнопка — смотреть дальше (этап 25)
    if (this.camAt) { tx = this.camAt.x; tz = this.camAt.z; if (this.camAt.zoom) zm = this.camAt.zoom; }
    const k = 1 - Math.exp(-dt * 4.4); this.cam.x += (tx - this.cam.x) * k; this.cam.z += (tz - this.cam.z) * k; this.zoom += (zm - this.zoom) * (1 - Math.exp(-dt * zk));
    { const sh = Math.max(this.shake, this.fx.shake); if (sh > (this._shk || 0) + 0.05) this.rumble(clamp(sh * 1.6, 0.15, 1), clamp(sh * 2, 0.2, 1), 80 + sh * 300); // отдача (этап 11.2): толчок кадра — толчок в руках
      this.shake = sh * Math.exp(-dt * 7); this._shk = this.shake; }
    { const f = Math.exp(-dt * 12); this.camK.x *= f; this.camK.z *= f; }
    // --- сбитое и разбитое: летит, лежит, возвращается на место
    if (this.knock) { if (!this.knock.ready) this.knock.link(); this.knock.update(dt, h.x, h.z, this.fx, this.say, V.list); this.crates.update(dt, h.x, h.z, T.cars, this.fx, it => this.smashed(it, false)); }
  }
  // куда целится герой: мышь — точка под курсором (с подводкой к цели рядом с линией); иначе — ближайшая цель перед ним
  aimDir(active) {
    const h = this.hero, W = h.gun, range = W.melee ? 2.6 : W.range, d = this.aim; this.aimT = null; this.aimPick = null; d.y = 0;
    const ch = VIEW.mode === 'chase' && !this.engine.camera.isOrthographicCamera && h.mode !== 'boat', gy = (h.p.y || 0) + (h.foot ? h.gunY : GUN_Y); // высота ствола
    // от третьего лица (этап 14): что под прицелом — в 3D, лучом из камеры; на человека навёл сам — туда и стреляет (в голову — так в голову)
    const person = (pk) => pk && (pk.kind === 'ped' || pk.kind === 'cop' || pk.kind === 'foe');
    const slopeTo = (x, y, z) => clamp((y - gy) / Math.max(1, Math.hypot(x - h.x, z - h.z) - (h.foot ? 0.55 : 0)), -1.2, 1.2);
    if (this.mouseMode) {
      const m = this.input.mouse, pk = ch ? this.pickScreen(m.x, m.y) : null; this.aimPick = pk;
      const p0 = pk || this.screenToGround(m.x, m.y, 1.0), pt = this.aimPt = VIEW.mode === 'chase' ? this.fwdPt(p0) : p0; let dx = pt.x - h.x, dz = pt.z - h.z; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
      if (pk) d.y = slopeTo(pk.x, pk.y, pk.z);
      if (active && person(pk) && Math.hypot(pk.x - h.x, pk.z - h.z) <= range) { const dd = Math.hypot(pk.x - h.x, pk.z - h.z) || 1; this.aimT = { x: pk.x, z: pk.z, kind: pk.kind, ref: pk.ref, d: dd }; dx = (pk.x - h.x) / dd; dz = (pk.z - h.z) / dd; }
      else { const t = active ? this.pickTarget(h.x, h.z, dx, dz, range, W.melee ? 0.9 : 0.16, false) : null;
        if (t) { this.aimT = t; dx = (t.x - h.x) / t.d; dz = (t.z - h.z) / t.d; if (pk || h.z < NZ) d.y = this.aimSlope(t, gy); } }
      d.x = dx; d.z = dz; return d;
    }
    this.aimPt = null;
    let fx = Math.sin(h.a), fz = Math.cos(h.a); const tp = ch;
    if (tp) { const e = this.engine, pk = this.aimPick = this.pickScreen(e.width / 2, e.height / 2), p = this.fwdPt(pk || this.screenToGround(e.width / 2, e.height / 2, 1)), dx = p.x - h.x, dz = p.z - h.z, l = Math.hypot(dx, dz) || 1; fx = dx / l; fz = dz / l; if (pk) d.y = slopeTo(pk.x, pk.y, pk.z); } // от третьего лица — туда, куда смотрит камера (этап 13.2)
    const t = active ? this.pickTarget(h.x, h.z, fx, fz, W.melee ? range : Math.min(range, W.zoom ? 60 : 22), W.melee ? 1.2 : h.mode === 'car' ? 3.2 : tp ? 0.5 : 1.0, true) : null;
    if (t) { this.aimT = t; d.x = (t.x - h.x) / t.d; d.z = (t.z - h.z) / t.d; if (tp || h.z < NZ) d.y = this.aimSlope(t, gy); } else { d.x = fx; d.z = fz; }
    return d;
  }
  // подъём выстрела к цели автоприцела (этап 14): человеку — в грудь, вертолёту — в середину
  aimSlope(t, gy) { const h = this.hero, ty = t.kind === 'heli' ? this.heli.y : ((t.ref && t.ref.p && t.ref.p.y) || 0) + 1.2; return clamp((ty - gy) / Math.max(2, t.d), -1.2, 1.2); }
  // что под точкой экрана от третьего лица (этап 14): луч из камеры; ближе героя — не в счёт (камера у него за спиной)
  pickScreen(sx, sy, R = 150) {
    const e = this.engine, c = e.camera; if (c.isOrthographicCamera) return null;
    _v.set(sx / e.width * 2 - 1, -(sy / e.height * 2 - 1), 0.5).unproject(c); const o = c.position; let dx = _v.x - o.x, dy = _v.y - o.y, dz = _v.z - o.z;
    const hl = Math.hypot(dx, dz); if (hl < 1e-4) return null; const slope = clamp(dy / hl, -8, 8); dx /= hl; dz /= hl;
    const h = this.hero, from = Math.max(0, (h.x - o.x) * dx + (h.z - o.z) * dz + 0.6);
    return this.trace(o.x, o.y, o.z, dx, dz, slope, R, h.car, from);
  }
  // герой и машины: в кузов не войти; машина на ходу сбивает
  heroVsCars() {
    const h = this.hero;
    const test = (c, v) => {
      const fx = Math.sin(c.a), fz = Math.cos(c.a), dx = h.x - c.x, dz = h.z - c.z, f = dx * fx + dz * fz, l = dx * fz - dz * fx, hl = (c.len || 4.4) / 2 + 0.3, hw = (c.wid || 1.8) / 2 + 0.3;
      if (Math.abs(f) > hl || Math.abs(l) > hw) return;
      const pf = hl - Math.abs(f), pl = hw - Math.abs(l);
      if (pl < pf) { const s = l >= 0 ? 1 : -1; h.x += fz * s * pl; h.z -= fx * s * pl; } else { const s = f >= 0 ? 1 : -1; h.x += fx * s * pf; h.z += fz * s * pf; }
      if (v > 3.4 && f > 0 && this.hitCd <= 0) { this.hitCd = 0.7; const s = l >= 0 ? 1 : -1; h.x += fz * s * 1.1; h.z -= fx * s * 1.1; this.hurtHero((v - 2.4) * 4.5, c.x, c.z); this.sound.play('thud', 1); this.fx.bonk(h.x, 1.2, h.z); if (v > 6 && !h.down) h.knock(fx * 0.7 + fz * s * 0.7, fz * 0.7 - fx * s * 0.7, Math.min(9, v * 0.55)); } // быстрая машина отбрасывает (этап 14)
    };
    for (const c of this.vehicles.list) if (Math.abs(c.x - h.x) < 7 && Math.abs(c.z - h.z) < 7) test(c, c.speed);
    for (const c of this.traffic.cars) if (Math.abs(c.x - h.x) < 9 && Math.abs(c.z - h.z) < 9) test(c, c.v);
    const q = { x: h.x, z: h.z }; pushOut(q, 0.34); if (surface(q.x, q.z) !== 'water') { h.x = q.x; h.z = q.z; }
    h.sync();
  }
  // приземление после трамплина
  // приземлились после трамплина: через канал — только на восточный причал; по городу — на сушу и не ближе STUNT.min (этап 10.2)
  landed(car, e) {
    const J = this.jump; this.jump = null; if (!J || !J.ramp) return;
    const L = landAt(car.x, car.z), ok = J.ramp === 'port' ? (!!L && L.id === 'dock') : surface(car.x, car.z) !== 'water' && e.dist >= STUNT.min;
    if (ok) this.stunt(J.ramp, e.dist);
    if (e.dist >= STUNT.replay && this.replay) this.replay.propose(this.time, { t: 'jump', id: J.ramp }); // повтор прыжка (этап 10.2)
    this.missions.event('jump', { id: J.ramp, ok, dist: e.dist });
  }
  pedEvent(e) {
    const snd = this.sound, h = this.hero;
    if (e.t === 'scream') { if (this.time - this.sayT > 0.3) { this.sayT = this.time; const k = this.vol(e.x, e.z, 45); if (k > 0.05) snd.play(e.fem && h.armed && Math.random() < 0.35 ? 'gun_alert' : 'scream', e.fem ? 1 : 0, this.pan(e.x, e.z)); } } // «Он с пистолетом!»
    else if (e.t === 'dead' && e.w.byFoe) { e.w.byFoe = false; this.peds.scare(e.x, e.z, 16, 2); } // погиб от чужой гранаты — не на Рико (этап 25)
    else if (e.t === 'dead' && e.cause === 'choke') { this.S.stats.kills++; if (e.cop) this.pickups.add('pistol', e.x, e.z, { val: 12, life: 45 }); } // снят тихо
    else if (e.t === 'dead') { this.S.stats.kills++; this.police.crime(e.cop ? 'killcop' : 'kill', e.x, e.z, !!e.cop); if (e.cash > 0) this.pickups.add('cash', e.x, e.z, { val: e.cash, life: 50 }); else if (e.cop) this.pickups.add('pistol', e.x, e.z, { val: 12, life: 45 }); this.peds.scare(e.x, e.z, 16, 2); }
    else if (e.t === 'runover') { snd.play('thud', clamp(e.v / 12, 0.4, 1), this.pan(e.x, e.z)); this.fx.bonk(e.x, 1.1, e.z); if (e.v > 6 && h.mode === 'car') this.hitStop(STOP.runover); if (!e.killed) this.police.crime('runover', e.x, e.z); this.shake = Math.max(this.shake, 0.2); }
    else if (e.t === 'scare') this.police.crime('scare', e.w.p.x, e.w.p.z);
    else if (e.t === 'mug') { this.pickups.add('cash', e.x, e.z, { val: e.cash, life: 40 }); this.police.crime('mug', e.x, e.z); this.S.stats.mugs = (this.S.stats.mugs || 0) + 1; }
    else if (e.t === 'punch') { const w = e.w; this.later(MELEE_HIT.fist, () => { if (w.st === 'fight' && Math.hypot(w.p.x - h.x, w.p.z - h.z) < 1.9 && h.mode === 'foot' && !h.down) { this.hurtHero(e.dmg, w.p.x, w.p.z); snd.play('punch', 0.8); } }); } // кулак долетел (0.24.0)
    else if (e.t === 'angry') this.ui.toast('Прохожий лезет в драку!', 1.6, 'bad');
    else if (e.t === 'call' || e.t === 'called') this.citizens.event(e); // свидетель у телефона-автомата (этап 9)
    if (e.t === 'dead' && !e.cop) this.citizens.victim(e.w); // к пострадавшему едет скорая
  }
  // подобрать предмет: true — взял
  take(it) {
    const S = this.S, h = this.hero, ui = this.ui, k = it.kind;
    if (k === 'cash') { this.pay(it.val); this.sound.play('cash', 0.7); this.sound.play('notes', 0.8); return true; }
    if (k === 'health') { if (h.health >= 100) return false; h.health = 100; ui.setHealth(100, h.armor); this.sound.play('pickup'); return true; }
    if (k === 'armor') { if (h.armor >= 100) return false; h.armor = 100; ui.setHealth(h.health, 100); this.sound.play('pickup'); ui.toast('Бронежилет', 1.6, 'good'); return true; }
    if (k === 'bribe') { const P = this.police; if (!P.stars) return false; P.heat = P.stars > 1 ? WANTED.heat[P.stars - 2] : 0; P.sync(); if (!P.stars) P.clear(true); this.sound.play('pickup'); ui.toast('Значок полиции: минус звезда розыска', 2.4, 'good'); return true; }
    if (k === 'case') { this.sound.play('pickup'); this.missions.event('pickup', it); return true; }
    if (k === 'flam') { S.flam[it.id] = 1; const n = this.flams.filter(id => S.flam[id]).length, all = n >= this.flams.length; this.pay(all ? FLAM.all : FLAM.each); this.sound.play(all ? 'mission' : 'cash'); ui.toast(all ? `Все ${n} фламинго найдены! +${fmt$(FLAM.all)}` : `Розовый фламинго: ${n} из ${this.flams.length} · +${fmt$(FLAM.each)}`, 3.4, 'good'); this.save(); return true; }
    if (WEAPONS[k]) { const W = WEAPONS[k], had = !!S.guns[k]; if (W.melee && had) return false; S.guns[k] = 1; if (!W.melee) S.ammo[k] = (S.ammo[k] || 0) + (it.val || Math.round(W.clip / 2)); if (!had || WEAPONS[h.weapon].melee) { if (!W.thrown) h.cycle(S, 1, k); } if (W.thrown) this.tip('nade'); ui.setWeapon(h.weapon, S.ammo[h.weapon] || 0); this.sound.play('pickup'); ui.toast(W.melee ? W.name : W.thrown ? `${W.name}: +${it.val || Math.round(W.clip / 2)} шт.` : `${W.name}: +${it.val || Math.round(W.clip / 2)} патр.`, 2, 'good'); return true; }
    return false;
  }
  // закрыт ли герой от камеры домом (камера смотрит с юго-востока сверху)
  occluded(x, z) { // к камере — против «вверх экрана»; луч поднимается на тангенс наклона камеры за метр (этап 13: и в виде «следом»)
    const L = 24, F = VIEW.f, tp = Math.tan(VIEW.pitch), bx = x - F.x * L, bz = z - F.z * L, dx = bx - x, dz = bz - z; queryColliders((x + bx) / 2, (z + bz) / 2, L / 2 + 2, _cq);
    for (const o of _cq) {
      if (o.t === 2 && o.tag === 'b') { const ex = o.x1 - o.x0, ez = o.z1 - o.z0, den = dx * ez - dz * ex; if (Math.abs(den) < 1e-9) continue; const s = ((o.x0 - x) * ez - (o.z0 - z) * ex) / den, u = ((o.x0 - x) * dz - (o.z0 - z) * dx) / den; if (s >= 0 && s <= 1 && u >= 0 && u <= 1 && 7 > 1.25 + tp * s * L) return true; continue; } // стена дома под углом (этап 27)
      if (o.t !== 0 || (o.tag !== 'b' && o.tag !== 'cont' && o.tag !== 'ship') || o.y1 !== undefined) continue;
      let t0 = 0, t1 = 1;
      for (const [a, d, lo, hi] of [[x, dx, o.x0, o.x1], [z, dz, o.z0, o.z1]]) { if (Math.abs(d) < 1e-9) { if (a < lo || a > hi) { t0 = 2; break; } continue; } let ta = (lo - a) / d, tb = (hi - a) / d; if (ta > tb) { const q = ta; ta = tb; tb = q; } t0 = Math.max(t0, ta); t1 = Math.min(t1, tb); if (t0 > t1) { t0 = 2; break; } }
      if (t0 <= 1 && (o.h || (o.tag === 'ship' ? 12 : 7)) > 1.25 + tp * t0 * L) return true; // луч к камере поднимается на 1,19 м за метр: дом выше луча — герой за ним не виден
    }
    return false;
  }
  // ---------- то, что нужно каждому кадру (и на паузе): подсказки, полоски, радар ----------
  hud(dt, mini) {
    const S = this.S, h = this.hero, ui = this.ui, P = this.police;
    if (h.armed && this.police.stars >= 2 && h.foot) this.tip('crouch');
    ui.setStars(P.stars, P.evadeK, this.time); ui.setHealth(h.health, h.armor); ui.setClock(S.time);
    if (h.mode === 'car') ui.setSpeed(h.car.speed * 3.6); else if (h.mode === 'boat') ui.setSpeed(h.boat.speed * 3.6);
    // подсказка: место, машина рядом, прохожий под стволом
    const ins = this.inside.cur, shop = this.shops.cur || ins; if (shop) this.places.near = null; let text = ins ? this.heists.hint(h, this.keyName('use')) : shop ? null : this.places.prompt(h), shift = null; this.carCand = null; this.mugCand = null; this.boatCand = null; if (!text && !this.places.rob && !ins) text = this.shops.prompt(h, this.keyName('use')); this.lifeOn = !shop && h.mode === 'foot' && !this.places.rob && !!this.life.near; if (this.lifeOn) text = this.life.prompt(this.keyName('use'));
    const tk = takeCand(this); if (tk) { text = `${this.keyName('use')} — снять тихо`; this.tip('take'); } this.takeOn = !!tk; // этап 25
    if (h.mode === 'foot' && !this.places.rob && !shop) {
      const b = this.fleet.near(h.x, h.z); this.boatCand = b;
      if (!text && b) text = `${this.keyName('enter')} — ${h.swim ? 'забраться в' : 'сесть в'} ${b.kind === 'jetski' ? 'гидроцикл' : 'катер'}`;
      if (!text && h.swim) text = 'Вплавь: к берегу или причалу — вылезти, к лодке — сесть';
      const f = h.swim ? null : this.findCar(); this.carCand = f;
      if (!text && f) text = `${this.keyName('enter')} — ${f.t ? (f.c.cop ? 'угнать патрульную машину' : 'выкинуть водителя и угнать') : (f.c.tag === 'hero' || f.c.mine ? 'сесть за руль' : 'угнать') }: ${CARS[f.c.kind] ? CARS[f.c.kind].name : 'машина'}`;
      if (h.armed && !this.mug) { const t = this.pickTarget(h.x, h.z, Math.sin(h.a), Math.cos(h.a), 3.6, 1.2, false); if (t && t.kind === 'ped' && !t.ref.cop && !t.ref.mugged && t.ref.st !== 'knock') { this.mugCand = t.ref; if (!text) text = `${this.keyName('use')} — «Кошелёк или жизнь!»`; } }
    } else if (h.mode === 'car' && !text && (shift = this.missions.shiftHint(h.car))) text = shift; // подработка (этап 10.2)
    else if (h.mode === 'car' && !text && h.car.speed < 1 && !this.S.set.seenExit) { text = `${this.keyName('enter')} — выйти из машины`; if (this.time > 40) this.S.set.seenExit = true; }
    else if (h.mode === 'boat' && !text && h.boat.speed < 1.5) text = `${this.keyName('enter')} — выйти ${this.leaveSpot() ? 'на причал' : 'в воду'}`;
    ui.prompt(h.down ? '' : text);
    ui.root.classList.toggle('canuse', !!(this.places.near || (ins && this.heists.near) || this.mugCand || shift || tk || this.shops.nearSpot || this.lifeOn || (this.shops.nearH && text))); ui.root.classList.toggle('canthrow', h.mode === 'foot' && !h.swim && THROWN.some(k => S.guns[k] && S.ammo[k] > 0)); ui.reload(h.rel ? h.rel.t / h.rel.T : null); ui.root.classList.toggle('canenter', !!this.carCand || !!this.boatCand || h.mode === 'car' || h.mode === 'boat');
    // район
    if (ins) ui.eye(this.heists.run && this.heists.watch.on && !this.heists.run.loud && !this.heists.askOn ? this.heists.watch : null);
    if ((this.zoneT -= dt) <= 0) { this.zoneT = 0.6; const z = districtAt(h.x, h.z); if (z !== this.zoneName) { this.zoneName = z; ui.zone(z); if (h.z < -352 && surface(h.x, h.z) !== 'water') this.tip('north'); } ui.place(z); }
    // срез холма над туннелем (этап 27): в видах сверху — пока герой внутри
    if (!(this.halls && this.halls.cur) && !this.shops.cur && !ins) {
      const up = (VIEW.mode === 'iso' || VIEW.mode === 'top') && h.z < NZ && TUN.cut, y = up ? this.lvlHero() : 0;
      const C = !up ? null : tunnelAt(h.x, h.z, 2) && y < TUN.cut.y ? TUN.cut : overAt(h.x, h.z, 1.5) && y < 3.4 ? TUN.over : null;
      if (C !== (this.tunCut || null)) { this.tunCut = C; if (C) { U.uCutB.value.set(C.x0, C.z0, C.x1, C.z1); U.uCutY.value = C.y; } else { U.uCutB.value.set(0, 0, 0, 0); for (const c of this.traffic.cars) if (c.cutOff) { c.cutOff = false; if (c.mesh) c.mesh.visible = true; } } }
      if (C) for (const c of this.traffic.cars) { const off = (c.y || 0) > C.y && c.x > C.x0 && c.x < C.x1 && c.z > C.z0 && c.z < C.z1; if (off !== !!c.cutOff) { c.cutOff = off; if (c.mesh) c.mesh.visible = !off; } } // машины наверху — вместе с полотном
    }
    // окно к герою: открывается, когда его (или его машину) закрыл дом, и закрывается чуть медленнее
    { const car = h.mode === 'car' ? h.car : null, see = VIEW.mode === 'iso' || VIEW.mode === 'follow', occ = see && this.occluded(h.x, h.z); // окно — в классике и «следом» (этап 13)
      this.seeK += ((occ ? 1 : 0) - this.seeK) * Math.min(1, dt * (occ ? 9 : 5)); if (this.seeK < 0.004 && !occ) this.seeK = 0;
      const k = this.seeK * this.seeK * (3 - 2 * this.seeK);
      U.uSeeP.value.set(h.x, car ? (car.el || 0) + (car.air || 0) : h.p.y, h.z); if (this.shops.cur) U.uSeeP.value.y -= 0.3; U.uSeeD.value.w = this.shops.cur && see ? SEE_SHOP : see ? k * (car ? Math.max(SEE_CAR, (car.len || 4.4) * 0.62) : SEE_FOOT) : 0; U.uSeeD.value.x = VIEW.f.x; U.uSeeD.value.y = VIEW.f.z; U.uSeeD.value.z = Math.tan(VIEW.pitch); U.uSeeC.value = Math.cos(VIEW.pitch); } // в виде «следом» — по его камере
    // маяк цели
    { const t = this.target, B = this.beacon; B.visible = !!t && !t.job; if (B.visible) { B.position.set(t.x, groundY(t.x, t.z) + 0.06, t.z); { const cp = this.engine.camera.position; B.userData.beam.rotation.y = VIEW.mode === 'iso' ? CAM.yaw : Math.atan2(cp.x - t.x, cp.z - t.z); } const k = (0.55 + 0.25 * Math.sin(this.time * 3)) * (0.6 + (U.uHdr.value - 1) * 0.08); B.userData.beam.material.opacity = k * 0.8; B.userData.ring.material.opacity = k; } } // луч маяка — лицом к камере (этап 13)
    if (mini && (this.miniT = (this.miniT || 0) - dt) <= 0) { this.miniT = 0.07; mini.draw(h, this.blips(), this.route ? this.route.pts : null, this.time, ins); }
  }
  // герой на карте паузы: в помещении налёта — у его двери (этап 30)
  mapHero() { if (!this.inside.cur) return this.hero; const m = this.heists.door(this.heists.run ? 'run' : 'base'); return m ? { x: m.x, z: m.z, a: Math.atan2(m.nx, m.nz) } : this.hero; }
  blips(map = false) {
    const L = this._bl || (this._bl = []); L.length = 0; if (this.inside.cur && !map) { const t = this.target; if (t) L.push({ x: t.x, z: t.z, kind: 'target', r: 6.5, edge: true, letter: '' }); this.heists.blips(L); return L; } const h = this.hero, S = this.S, P = this.police;
    for (const p of PLACES) { const k = p.kind; if (!BLIP[k] || !KIND_NAME[k]) continue; if (k === 'rob' && (this.places.cooling(p) || this.places.ownAt(p.id))) continue; if (k === 'race' && this.missions.cur) continue; L.push({ x: p.x, z: p.z, kind: k, r: k === 'job' ? 8 : 6.2, edge: k === 'job' || k === 'home' || (k === 'garage' && S.hq) }); }
    const t = this.target; if (t && !t.job) L.push({ x: t.x, z: t.z, kind: t.wp ? 'wp' : 'target', r: 7.5, edge: true, letter: '' });
    if (P.stars) { const fl = Math.sin(this.time * 10) > 0; for (const c of this.traffic.cars) if (c.cop && c.hot) L.push({ x: c.x, z: c.z, col: fl ? '#ff4f6a' : '#5f9fff', r: 4.6, sq: true, edge: true, letter: '' }); for (const c of this.fleet.cops) if (!c.dead) L.push({ x: c.x, z: c.z, col: fl ? '#5f9fff' : '#ff4f6a', r: 5, sq: true, edge: true, letter: '' }); for (const a of P.cops) if (a.st !== 'down') L.push({ x: a.p.x, z: a.p.z, col: '#6f9fff', r: 3.2, letter: '' }); }
    if (h.mode !== 'car' && this.myCar && !this.myCar.gone && !this.myCar.dead) L.push({ x: this.myCar.x, z: this.myCar.z, kind: 'car', r: 4.2, letter: '' });
    if (this.heli.on) { const fl = Math.sin(this.time * 10) > 0; L.push({ x: this.heli.sx, z: this.heli.sz, col: '#fff1b0', r: 4, edge: false, letter: '' }); const q = this.heli.seenAt(_hs); L.push({ x: q.x, z: q.z, col: fl ? '#ff4f6a' : '#5f9fff', r: 5.6, sq: true, edge: true, letter: '' }); } // вертолёт и его пятно (этап 9)
    this.blocks.blips(L); this.gangs.blips(L); this.citizens.blips(L); this.life.blips(L); for (const H of this.shops.list) if (Math.abs(H.x - h.x) < 95 && Math.abs(H.z - h.z) < 95 && this.shops.isOpen(H)) L.push({ x: H.x, z: H.z, kind: 'shop', col: '#9ff0d8', r: 3.2, edge: false, letter: '' }); /* двери открытых лавок рядом — точками */
    for (const o of RAMP_SPOTS) if (!S.jumps[o.id]) L.push({ x: o.x, z: o.z, kind: 'ramp', r: 5.6, full: true }); // трамплины — только на карте паузы (этап 10.2)
    if (!S.jumps.port) L.push({ x: PORT.x1 - 8, z: this.portRampZ(), kind: 'ramp', r: 5.6, full: true });
    return L;
  }
  legend() { return ['home', 'job', 'heist', 'rob', 'gun', 'cloth', 'spray', 'repair', 'garage', 'export', 'hospital', 'police', 'race', 'ramp', 'biz'].map(k => [BLIP[k], ({ home: 'О', job: '!', rob: '$', gun: 'К', cloth: 'Б', spray: 'П', repair: 'Р', garage: 'Г', export: 'Э', hospital: '+', police: 'У', race: 'С', ramp: 'Т', biz: 'З', heist: 'Н' })[k], KIND_NAME[k]]); }
  portRampZ() { const r = this.missions.pos('ramp'); return r ? r.z : PORT.z1 - 10; }
}
void Car; void WORDER; void BEACH; void blocks;
