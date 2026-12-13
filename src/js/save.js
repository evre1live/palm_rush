// Сохранение: деньги, оружие, прогресс заданий, настройки — в хранилище браузера.
import { MISSIONS, OLD8 } from './story.js';
const KEY = 'palmrush.v1';
const fresh = () => ({
  v: 1, money: 60, health: 100, armor: 0,
  guns: { fist: 1 }, ammo: { pistol: 0, smg: 0, shotgun: 0, rifle: 0 }, cur: 'fist',
  mission: 0,            // сколько заданий сюжета пройдено
  story: MISSIONS.length, // сколько дел было в сюжете, когда игру сохранили (этап 8: восемь; этап 10: двадцать)
  hq: false,             // куплен ли гараж «Палм Раш»
  hero: false,           // своё розовое купе (после задания «Розовая молния»)
  garage: { paint: 'stock', rim: 'stock', up: { engine: 0, brakes: 0, tires: 0, susp: 0 } }, // своё купе в гараже (этап 4)
  robbed: {},            // место → время игры, когда его обчистили
  robOk: {},             // где налёт удался хоть раз (этап 10.3: для «100 %»)
  jumps: {},             // сделанные трюковые прыжки
  flam: {},              // найденные фламинго
  seen: {},              // показанные сценки-комиксы (этап 10)
  races: {},             // гонки: трасса → лучшее время, с (этап 10)
  jobs: { taxi: 0, amb: 0, taxiBest: 0, ambBest: 0 }, // подработки: сколько пассажиров и больных довезено и лучшая смена (этап 10)
  list: {},              // угон по списку: какие машины уже сданы на склад «Карго» (этап 10)
  biz: {},               // свои заведения: id → { cash — сколько в кассе, done — сделано своё дело } (этап 10.3)
  ach: {},               // достижения: id → когда открыто (этап 10.3)
  full: 0,               // премия за «100 %» выдана (этап 10.3)
  time: 17.6 * 60,       // время суток игры, минуты (начинаем перед закатом)
  playT: 0,              // сколько секунд сыграно (для остывания касс)
  stats: { kills: 0, cops: 0, cars: 0, robs: 0, loot: 0, busted: 0, wasted: 0, best: 0, dist: 0, exported: 0, helis: 0, races: 0, stunts: 0, gangs: 0, earned: 0 },
  set: { quality: 'auto', zoom: 1, music: 0.45, sfx: 0.8, touch: 'stick', rain: true, seenHelp: false, fps: false, aim: 'auto' },
});
export const S = fresh();
let ok = true;
export function load() {
  try {
    const raw = localStorage.getItem(KEY); if (!raw) return false;
    const d = JSON.parse(raw); if (!d || d.v !== 1) return false;
    const f = fresh();
    Object.assign(S, f, d); S.set = { ...f.set, ...(d.set || {}) };
    // прежние сохранения: новые поля — со значениями по умолчанию (до этапа 10 строка ниже стояла в комментарии и не работала)
    S.stats = { ...f.stats, ...(d.stats || {}) }; S.ammo = { ...f.ammo, ...(d.ammo || {}) }; S.guns = { fist: 1, ...(d.guns || {}) };
    S.jobs = { ...f.jobs, ...(d.jobs || {}) }; S.garage = { ...f.garage, ...(d.garage || {}), up: { ...f.garage.up, ...((d.garage && d.garage.up) || {}) } };
    for (const k of ['robbed', 'robOk', 'jumps', 'flam', 'seen', 'races', 'list', 'biz', 'ach']) S[k] = { ...(d[k] || {}) };
    if (!d.robOk) for (const id in S.robbed) S.robOk[id] = 1; // до этапа 10.3 удачи не отмечались: засчитываем всё, где был налёт
    for (const id in S.biz) S.biz[id] = { cash: 0, done: 0, ...S.biz[id] };
    if (!d.story) { S.story = 8; if (d.mission >= 7) S.mission = 8; } // сохранение до этапа 8: пройденный сюжет из семи дел остаётся пройденным
    if (S.story === 8) { S.mission = OLD8[Math.max(0, Math.min(8, S.mission | 0))]; S.story = MISSIONS.length; } // до этапа 10: пройденные дела остаются пройденными в новом сюжете
    S.mission = Math.max(0, Math.min(MISSIONS.length, S.mission | 0));
    return true;
  } catch (e) { ok = false; return false; }
}
export function save() { if (!ok) return; try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { ok = false; } }
// новая игра: прогресс заново, настройки остаются
export function reset() { const set = S.set; Object.assign(S, fresh()); S.set = set; save(); }
export const hasSave = () => { try { const raw = localStorage.getItem(KEY); return !!raw && JSON.parse(raw).v === 1; } catch (e) { return false; } };
