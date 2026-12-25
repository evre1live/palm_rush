// Итоги (этап 10.3): «100 %» по разделам и достижения. Модуль достижений — из «Такси» (этап 12.2): список целей с прогрессом,
// открытое хранится в S.ach (id → время). Проверка — раз в секунду (game.js). Числа берутся из сохранения: counters() собирает их.
import { MISSIONS } from './story.js';
import { STREET, LIST, BIZ, PCT } from './side.js';
import { RAMP_N } from './ramps.js';

// счётчики игры из сохранения; ctx — то, чего в сохранении нет: сколько фламинго в городе и какие точки налёта есть
export function counters(S, ctx) {
  const st = S.stats || {}, jobs = S.jobs || {}, biz = S.biz || {}, rob = S.robOk || {};
  const jumps = Object.values(S.jumps || {});
  const robIds = ctx.robIds || [], ownAt = new Set(BIZ.filter(b => biz[b.id]).map(b => b.at)); // своё заведение грабить нельзя — оно засчитано
  return {
    story: Math.min(S.mission || 0, MISSIONS.length),
    races: STREET.filter(r => (S.races || {})[r.id]).length,
    stunts: Object.keys(S.jumps || {}).length,
    jumpBest: jumps.length ? Math.max(...jumps) : 0,
    flam: (ctx.flams || []).filter(id => (S.flam || {})[id]).length, flamN: (ctx.flams || []).length,
    taxi: jobs.taxi || 0, amb: jobs.amb || 0, taxiBest: jobs.taxiBest || 0, ambBest: jobs.ambBest || 0,
    list: LIST.kinds.filter(k => (S.list || {})[k]).length,
    robs: st.robs || 0, robPlaces: robIds.filter(id => rob[id] || ownAt.has(id)).length, robN: robIds.length, loot: st.loot || 0,
    best: st.best || 0, helis: st.helis || 0, cars: st.cars || 0,
    biz: BIZ.filter(b => biz[b.id]).length, bizDone: BIZ.filter(b => biz[b.id] && biz[b.id].done).length,
    heists: Object.keys((S.heist && S.heist.done) || {}).length, heistWays: Object.values((S.heist && S.heist.done) || {}).reduce((a, d) => a + Object.keys(d).length, 0), heistClean: (S.heist && S.heist.clean) || 0, // этап 30
    hq: S.hq ? 1 : 0, km: Math.floor((st.dist || 0) / 100) / 10,
  };
}

// «100 %»: разделы с весами (side.js, PCT); у каждого have/need и доля; total — сумма, округлённая вниз
export function percent(c) {
  const of = {
    story: [c.story, MISSIONS.length], races: [c.races, STREET.length], stunts: [c.stunts, RAMP_N], flam: [c.flam, c.flamN || 60],
    taxi: [c.taxi, 30], amb: [c.amb, 20], list: [c.list, LIST.kinds.length], robs: [c.robPlaces, c.robN || 15],
    biz: [c.biz + c.bizDone, BIZ.length * 2], hq: [c.hq, 1], heists: [c.heists, 5],
  };
  let sum = 0;
  const rows = PCT.map(p => { const [h, n] = of[p.id], k = n ? Math.min(1, h / n) : 0; sum += p.w * k; return { id: p.id, name: p.name, have: Math.min(h, n), need: n, w: p.w, k }; });
  const total = sum >= 99.999 ? 100 : Math.min(99, Math.floor(sum));
  return { total, rows };
}

export const ACH = [
  { id: 'act1', name: 'Свой в городе', desc: 'Пройдите первый акт сюжета', need: 7, of: c => c.story },
  { id: 'act2', name: 'Свой человек', desc: 'Пройдите второй акт', need: 14, of: c => c.story },
  { id: 'act3', name: 'Король Неон-Бэя', desc: 'Пройдите весь сюжет', need: MISSIONS.length, of: c => c.story },
  { id: 'rob10', name: 'Налётчик', desc: '10 удачных налётов', need: 10, of: c => c.robs },
  { id: 'robAll', name: 'Город взят', desc: 'Возьмите все точки налёта', need: 15, of: c => c.robPlaces },
  { id: 'loot50', name: 'Мешок денег', desc: 'Добыча $50 000', need: 50000, of: c => c.loot, unit: '$' },
  { id: 'star5', name: 'Враг народа', desc: 'Пять звёзд розыска', need: 5, of: c => c.best },
  { id: 'heli', name: 'Сбит над городом', desc: 'Собьите полицейский вертолёт', need: 1, of: c => c.helis },
  { id: 'cars50', name: 'Угонщик', desc: 'Угоните 50 машин', need: 50, of: c => c.cars },
  { id: 'list', name: 'Список «Карго»', desc: 'Сдайте все 12 видов машин', need: LIST.kinds.length, of: c => c.list },
  { id: 'stunts', name: 'Каскадёр', desc: `Трюки со всех ${RAMP_N} трамплинов`, need: RAMP_N, of: c => c.stunts },
  { id: 'jump30', name: 'Полёт', desc: 'Прыжок дальше 30 м', need: 30, of: c => c.jumpBest, unit: 'м' },
  { id: 'races', name: 'Король улиц', desc: 'Выиграйте все уличные гонки', need: STREET.length, of: c => c.races },
  { id: 'taxi5', name: 'Таксист', desc: '5 пассажиров за одну смену', need: 5, of: c => c.taxiBest },
  { id: 'amb5', name: 'Спасатель', desc: '5 больных за одну смену', need: 5, of: c => c.ambBest },
  { id: 'flam25', name: 'Охотник за фламинго', desc: 'Найдите 25 фламинго', need: 25, of: c => c.flam },
  { id: 'flamAll', name: 'Вся стая', desc: 'Найдите всех 60 фламинго', need: 60, of: c => c.flam },
  { id: 'hq', name: 'Своя крыша', desc: 'Купите гараж «Палм Раш»', need: 1, of: c => c.hq },
  { id: 'biz1', name: 'Делец', desc: 'Купите первое заведение', need: 1, of: c => c.biz },
  { id: 'bizAll', name: 'Хозяин города', desc: 'Все пять заведений и их дела', need: BIZ.length * 2, of: c => c.biz + c.bizDone },
  { id: 'heist1', name: 'Первая птица', desc: 'Проведите большой налёт', need: 1, of: c => c.heists },
  { id: 'heistAll', name: 'Кит на берегу', desc: 'Проведите все пять больших налётов', need: 5, of: c => c.heists },
  { id: 'heistClean', name: 'Тень', desc: 'Три больших налёта без единой тревоги', need: 3, of: c => c.heistClean },
  { id: 'heistWays', name: 'На все руки', desc: 'Каждый большой налёт — тремя способами', need: 15, of: c => c.heistWays },
  { id: 'km100', name: 'Сто километров', desc: 'Проедьте 100 км', need: 100, of: c => c.km, unit: 'км' },
  { id: 'full', name: 'Сто процентов', desc: 'Пройдите игру на 100 %', need: 100, of: c => c.pct, unit: '%' },
];

export class Achievements {
  constructor(S) { this.S = S; this.events = []; }
  get got() { return this.S.ach || (this.S.ach = {}); }
  has(id) { return !!this.got[id]; }
  count() { return ACH.filter(a => this.has(a.id)).length; }
  // c — счётчики (с c.pct); новые открытые — в events
  check(c) {
    let n = 0;
    for (const a of ACH) {
      if (this.has(a.id)) continue;
      if ((+a.of(c) || 0) >= a.need) { this.got[a.id] = Date.now(); this.events.push(a); n++; }
    }
    return n;
  }
  // для экрана итогов: [{ a, have, done }]
  list(c) { return ACH.map(a => ({ a, have: Math.min(a.need, Math.floor((+a.of(c) || 0) * 10) / 10), done: this.has(a.id) })); }
}
