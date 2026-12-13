// Сюжет: восемь дел Рико Вальдеса — от первой угнанной машины до катера в лагуне, банка и погони через мост.
// Задание берётся у жёлтого круга; шаги идут по порядку. Погиб или задержан — задание сорвано, взять можно заново.
import { PLACES, placeById } from './plan.js';
import { PORT_SPOTS } from './lands.js';
import { DRIFT } from './carfx.js';

const P = id => placeById(id);
// шаги: car — сесть в любую машину; goto — добраться до места; take — подобрать предмет; evade — уйти от полиции;
// rob — обчистить место; steal — угнать нужную машину (она появляется в начале шага); bring — пригнать её; jump — трюк;
// boat — сесть в катер (этап 8). У goto флаг boat — добраться по воде, на катере
// груз в заливе между Фламинго и Бич-Айлендом (концепт 06) и причал порта у склада «Карго» — куда его доставить
export const LAGOON = { x: 137, z: 30, name: 'Груз в заливе' }, PORT_DROP = { x: -262, z: 370, name: 'Сухогруз у склада «Карго»' };
export const MISSIONS = [
  { id: 'm1', title: 'С приездом', at: 'home', who: 'Рико Вальдес',
    intro: 'Добро пожаловать в Неон-Бэй, амиго. Без колёс ты здесь никто. Добудь любую тачку и приезжай в мой гараж на острове Фламинго — поговорим о делах.',
    steps: [{ type: 'car', text: 'Угоните любую машину: со стоянки за отелем — или остановите на дороге' }, { type: 'goto', at: 'hq', car: true, text: 'Приезжайте в гараж Рико на острове Фламинго' }],
    reward: 250, gift: { pistol: 34 }, outro: 'Неплохо для первого дня. Держи пушку — в этом городе она нужнее зонта.' },
  { id: 'm2', title: 'Погоня на рынке', at: 'hq', who: 'Рико Вальдес',
    intro: 'Курьер тёти Розы задолжал мне кейс. Он на рыночной улочке на материке. Забери кейс — и ноги в руки: участок там за углом.',
    steps: [{ type: 'goto', at: 'lane', r: 16, text: 'Найдите рыночную улочку в Старом рынке' }, { type: 'take', at: 'lane', kind: 'case', wanted: 2, text: 'Заберите кейс на рынке' }, { type: 'evade', text: 'Оторвитесь от полиции' }],
    reward: 600, outro: 'Кейс у меня, копы с носом. Мне нравится, как ты работаешь.' },
  { id: 'm3', title: 'Розовая молния', at: 'hq', who: 'Рико Вальдес',
    intro: 'У автосалона «Оушен» на Фламинго-авеню выставили розовое купе «Вайпер». Оно слишком красивое, чтобы пылиться на витрине. Пригони его мне — и постарайся не помять.',
    steps: [{ type: 'steal', at: 'dealer3', kind: 'rush', paint: null, wanted: 2, text: 'Угоните розовое купе у автосалона «Оушен»' }, { type: 'bring', at: 'hq', text: 'Пригоните купе в гараж Рико' }],
    reward: 900, hero: true, outro: 'Красавица! Знаешь что? Катайся сам. Она будет ждать тебя у отеля.' },
  { id: 'm4', title: 'Блеск', at: 'home', who: 'Рико Вальдес',
    intro: 'Ювелирный дом «Бриллиант» на Оушен-драйв. Нужны ствол и крепкие нервы. Возьми всё, что успеешь, и уйди от погони.',
    steps: [{ type: 'rob', place: 'jewel', text: 'Устройте налёт на ювелирный дом «Бриллиант»' }, { type: 'evade', text: 'Оторвитесь от полиции' }],
    reward: 1500, outro: 'Камни чистой воды. Весь Оушен-драйв теперь знает твоё лицо — носи очки.' },
  { id: 'm5', title: 'Ночной дрифт', at: 'club', who: 'Рико Вальдес', night: true,
    intro: 'У клуба «Фламинго» стоит фургон с моим товаром. Копы о нём уже знают. Доставь фургон в порт, на склад «Карго». У тебя три минуты — и не утопи груз.',
    steps: [{ type: 'steal', at: 'club', kind: 'van', paint: 0x322c38, wanted: 3, text: 'Садитесь в фургон у клуба «Фламинго»' }, { type: 'bring', at: 'export', limit: 180, text: 'Доставьте фургон в порт, на склад «Карго»' }],
    reward: 2200, drift: true, outro: 'Груз на месте. Говорят, ты прошёл бульвар Заката боком. Жаль, я не видел.' },
  { id: 'm6', title: 'Прыжок в порту', at: 'export', who: 'Рико Вальдес',
    intro: 'Мосты перекрыты, амиго, а копы уже в порту. Выход один — трамплин у кранов. Разгонись вдоль причала и перелети канал. Не долетишь — искупаешься.',
    steps: [{ type: 'jump', id: 'port', wanted: 3, text: 'Разгонитесь вдоль причала и перелетите канал с трамплина' }, { type: 'evade', text: 'Оторвитесь от полиции' }],
    reward: 2800, outro: 'Ты летел красивее пеликана. Остался один разговор — большой.' },
  { id: 'm7', title: 'Катер в лагуне', at: 'hq', who: 'Рико Вальдес',
    intro: 'С яхты «Сирена» скинули мой груз — ящик плавает в заливе у Фламинго. Возьми розовый катер в марине на Бич-Айленде, вылови груз и гони морем в порт: у склада «Карго» его примут прямо с воды, с борта сухогруза. Береговая охрана уже вышла — на воде за тобой пойдут катера.',
    steps: [{ type: 'boat', text: 'Садитесь в розовый катер у марины на Бич-Айленде' }, { type: 'take', at: LAGOON, kind: 'case', wanted: 3, say: 'Береговая охрана заметила катер — полиция на воде!', text: 'Выловите груз из воды в заливе у Фламинго' },
      { type: 'goto', at: PORT_DROP, boat: true, r: 16, text: 'Доставьте груз морем к сухогрузу у склада «Карго» в порту' }, { type: 'evade', text: 'Оторвитесь от полиции' }],
    reward: 3500, outro: 'Груз сухой, катер почти целый. В этом городе на тебя работает даже вода.' },
  { id: 'm8', title: 'Мост через залив', at: 'hq', who: 'Рико Вальдес',
    intro: 'Последнее дело. Банк «Бэй Траст» в Даунтауне. Потом — через мост через залив, домой, в «Солану». Весь город будет у тебя на хвосте.',
    steps: [{ type: 'rob', place: 'bank', text: 'Возьмите банк «Бэй Траст» в Даунтауне' }, { type: 'goto', at: 'home', r: 14, text: 'Прорвитесь на Бич-Айленд, к отелю «Солана»' }, { type: 'evade', text: 'Оторвитесь от полиции' }],
    reward: 12000, outro: 'Ты сделал это. Неон-Бэй твой, амиго. Отдыхай — город теперь открыт весь.', final: true },
];

export class Missions {
  constructor(game) {
    this.g = game; this.cur = null; this.job = null; this.failT = 0;
    this.placeJob();
  }
  get next() { return MISSIONS[this.g.S.mission] || null; }
  pos(at) { if (typeof at !== 'string') return at; if (at === 'ramp') return PORT_SPOTS.ramp; const p = P(at); return p ? { x: p.x, z: p.z, name: p.name, p } : null; }
  // жёлтый круг следующего задания: рядом с местом, где его дают
  placeJob() {
    const g = this.g, m = this.next;
    if (this.job) { const i = PLACES.indexOf(this.job); if (i >= 0) PLACES.splice(i, 1); if (this.job.ring) { g.places.group.remove(this.job.ring); this.job.ring.material.dispose(); } this.job = null; }
    if (!m || this.cur) return;
    const a = this.pos(m.at); if (!a) return;
    const nx = a.p ? a.p.nx : 0, nz = a.p ? a.p.nz : 1;
    this.job = { id: 'job', kind: 'job', name: `Задание: «${m.title}»`, x: a.x + nz * 4.4, z: a.z - nx * 4.4, nx, nz };
    PLACES.push(this.job); if (g.places) g.places.mark(this.job);
  }
  promptAt() { const m = this.next; if (!m || this.cur) return null; return this.g.hero.foot ? `${this.g.keyName('use')} — задание: «${m.title}»` : `Задание «${m.title}»: выйдите из машины`; }
  useAt() {
    const m = this.next, g = this.g; if (!m || this.cur || !g.hero.foot) return false;
    if (g.police.stars > 0) { g.ui.toast('Сначала оторвитесь от полиции', 2.2, 'bad'); return true; }
    g.ui.story(m.who, m.intro, `Дело ${g.S.mission + 1} из ${MISSIONS.length}: «${m.title}»`, () => this.start(m));
    return true;
  }
  start(m) {
    const g = this.g;
    this.cur = { m, i: -1, car: null, item: null, t: 0, left: 0, drift0: g.carfx ? g.carfx.total : 0 }; this.placeJob();
    if (m.night) g.setClock(22 * 60, 0.9);
    g.sound.play('accept'); this.advance();
  }
  step() { return this.cur ? this.cur.m.steps[this.cur.i] : null; }
  advance() {
    const c = this.cur, g = this.g; if (!c) return;
    c.i++; c.t = 0;
    const s = c.m.steps[c.i];
    if (!s) return this.finish();
    c.left = s.limit || 0;
    if (s.wanted && s.type !== 'take' && s.type !== 'steal') g.police.atLeast(s.wanted);
    if (s.type === 'take') { const a = this.pos(s.at); c.item = g.pickups.add(s.kind, a.x + 3, a.z + 0.6, { tag: 'job', size: 1.15 }); }
    if (s.type === 'steal') {
      const a = this.pos(s.at), p = a.p, nx = p ? p.nx : 0, nz = p ? p.nz : 1;
      // машина стоит перед входом, вдоль фасада
      const x = a.x + nx * 0.4 + nz * 5.5, z = a.z + nz * 0.4 - nx * 5.5;
      c.car = g.vehicles.spawn(s.kind, s.paint, x, z, Math.atan2(-nz, nx) + Math.PI / 2, { tag: 'job' }); c.car.keep = 1e9; c.car.alarmed = true;
    }
    if (s.type === 'evade' && g.police.stars === 0) return this.advance();
    g.ui.objective(s.text, true); g.sound.play('offer');
  }
  // куда вести героя сейчас: { x, z, name } или null
  target() {
    const c = this.cur, g = this.g;
    if (!c) { const j = this.job; return j && this.next ? { x: j.x, z: j.z, name: j.name, job: true } : null; }
    const s = this.step(); if (!s) return null;
    if (s.type === 'goto' || s.type === 'bring') { if (s.type === 'bring' && c.car && g.hero.car !== c.car) return { x: c.car.x, z: c.car.z, name: 'Машина' }; return this.pos(s.at); }
    if (s.type === 'take') return c.item && !c.item.gone ? { x: c.item.x, z: c.item.z, name: 'Кейс' } : null;
    if (s.type === 'steal') return c.car ? { x: c.car.x, z: c.car.z, name: 'Машина' } : null;
    if (s.type === 'rob') return this.pos(s.place);
    if (s.type === 'jump') return this.pos('ramp');
    if (s.type === 'boat') { const b = g.fleet.list.find(o => o.kind === 'speed' && o.home.place === 'marina' && !o.dead && !o.driver) || g.fleet.list.find(o => !o.dead && !o.driver); return b ? { x: b.x, z: b.z, name: 'Катер' } : null; }
    return null;
  }
  // события игры: 'incar', 'rob', 'jump', 'pickup', 'cleared', 'wasted', 'busted', 'carlost'
  event(name, d) {
    const c = this.cur, g = this.g; if (!c) return;
    const s = this.step(); if (!s) return;
    if (name === 'wasted' || name === 'busted') return this.fail(name === 'wasted' ? 'Вы погибли' : 'Вас задержали');
    if (name === 'carlost' && c.car && d === c.car && (s.type === 'bring' || s.type === 'steal')) return this.fail('Машина потеряна');
    if (s.type === 'car' && name === 'incar') return this.advance();
    if (s.type === 'boat' && name === 'inboat') return this.advance();
    if (s.type === 'steal' && name === 'incar' && d === c.car) { if (s.wanted) { g.police.crime('alarm', d.x, d.z, true); g.police.atLeast(s.wanted); g.sound.play('alarm', 1); g.ui.toast('Сигнализация! Полиция уже едет', 2.4, 'bad'); } return this.advance(); }
    if (s.type === 'take' && name === 'pickup' && d === c.item) { if (s.wanted) { g.police.crime('alarm', d.x, d.z, true); g.police.atLeast(s.wanted); g.ui.toast(s.say || 'Курьер поднял шум — полиция рядом!', 2.4, 'bad'); } return this.advance(); }
    if (s.type === 'rob' && name === 'rob' && d.p.id === s.place) { if (d.sum > 0) return this.advance(); return this.fail('Налёт сорвался'); }
    if (s.type === 'jump' && name === 'jump' && d.id === s.id) { if (d.ok) return this.advance(); g.ui.toast('Не долетели! Разгонитесь сильнее', 2.4, 'bad'); }
    if (s.type === 'evade' && name === 'cleared') return this.advance();
  }
  update(dt, hero) {
    const c = this.cur, g = this.g; if (!c) return;
    const s = this.step(); if (!s) return; c.t += dt;
    if (s.limit) { c.left -= dt; g.ui.timer(Math.max(0, c.left)); if (c.left <= 0) return this.fail('Время вышло'); }
    if (s.type === 'goto') { const a = this.pos(s.at), d = Math.hypot(hero.x - a.x, hero.z - a.z); if (s.boat && g.police.stars) g.police.pinT = g.police.time + 0.5; if (d < (s.r || 7) && (!s.car || !hero.foot) && (!s.boat || hero.mode === 'boat')) this.advance(); } // с грузом на борту береговая охрана не теряет катер из виду
    else if (s.type === 'bring') { const a = this.pos(s.at); if (c.car && hero.car === c.car && Math.hypot(hero.x - a.x, hero.z - a.z) < (s.r || 7) && hero.speed < 4) { g.ui.timer(null); this.advance(); } if (c.car && (c.car.dead || c.car.gone)) this.fail('Машина потеряна'); }
    else if (s.type === 'steal') { if (c.car && (c.car.dead || c.car.gone)) this.fail('Машина потеряна'); }
    else if (s.type === 'evade') { if (g.police.stars === 0) this.advance(); }
  }
  finish() {
    const c = this.cur, g = this.g, m = c.m, S = g.S;
    this.cur = null; S.mission++; g.ui.timer(null); g.ui.objective(null);
    g.pay(m.reward);
    if (m.drift) { g.carfx.bank(); const b = Math.min(DRIFT.max, Math.round((g.carfx.total - (c.drift0 || 0)) / DRIFT.per)); if (b > 0) { g.pay(b); g.ui.toast(`Бонус за занос: +$${b.toLocaleString('ru-RU')}`, 3, 'good'); } } // «Ночной дрифт» (этап 4)
    if (m.gift) for (const [w, n] of Object.entries(m.gift)) { S.guns[w] = 1; S.ammo[w] = (S.ammo[w] || 0) + n; g.hero.cycle(S, 1, w); }
    if (m.hero) { S.hero = true; if (c.car) { c.car.keep = 0; c.car.tag = 'hero'; c.car.alarmed = false; } }
    if (c.car && !m.hero) c.car.keep = g.vehicles.time + 20;
    if (m.gift) g.ui.toast(g.input.touch ? '«Огонь» — стрелять: цель берётся сама. «Дело» рядом с прохожим — ограбить' : 'Мышь — прицел, левая кнопка — огонь. E у прохожего — «кошелёк или жизнь»; «$» на радаре — налёты', 7, 'good');
    g.sound.play('mission'); g.ui.passed(m.title, m.reward, m.outro, m.final);
    g.save(); this.placeJob();
  }
  fail(why) {
    const c = this.cur, g = this.g; if (!c) return;
    if (c.item && !c.item.gone) g.pickups.remove(c.item);
    if (c.car && !c.car.gone && g.hero.car !== c.car) g.vehicles.remove(c.car); else if (c.car) c.car.keep = 0;
    this.cur = null; g.ui.timer(null); g.ui.objective(null);
    g.ui.toast(`Дело сорвано: ${why.toLowerCase()}. Возьмите его заново у жёлтого круга`, 4.5, 'bad'); g.sound.play('deny');
    this.placeJob();
  }
}
