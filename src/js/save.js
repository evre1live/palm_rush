// Сохранение: деньги, оружие, прогресс заданий, настройки — в хранилище браузера.
const KEY = 'palmrush.v1';
const fresh = () => ({
  v: 1, money: 60, health: 100, armor: 0,
  guns: { fist: 1 }, ammo: { pistol: 0, smg: 0, shotgun: 0, rifle: 0 }, cur: 'fist',
  mission: 0,            // сколько заданий сюжета пройдено
  story: 8,              // сколько дел было в сюжете, когда игру сохранили (этап 8: перед банком появился «Катер в лагуне»)
  hq: false,             // куплен ли гараж «Палм Раш»
  hero: false,           // своё розовое купе (после задания «Розовая молния»)
  garage: { paint: 'stock', rim: 'stock', up: { engine: 0, brakes: 0, tires: 0, susp: 0 } }, // своё купе в гараже (этап 4)
  robbed: {},            // место → время игры, когда его обчистили
  jumps: {},             // сделанные трюковые прыжки
  flam: {},              // найденные фламинго
  time: 17.6 * 60,       // время суток игры, минуты (начинаем перед закатом)
  playT: 0,              // сколько секунд сыграно (для остывания касс)
  stats: { kills: 0, cops: 0, cars: 0, robs: 0, loot: 0, busted: 0, wasted: 0, best: 0, dist: 0, exported: 0 },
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
    if (!d.story) { S.story = 8; if (d.mission >= 7) S.mission = 8; } // сохранение до этапа 8: пройденный сюжет из семи дел остаётся пройденным S.stats = { ...f.stats, ...(d.stats || {}) }; S.ammo = { ...f.ammo, ...(d.ammo || {}) }; S.guns = { fist: 1, ...(d.guns || {}) };
    return true;
  } catch (e) { ok = false; return false; }
}
export function save() { if (!ok) return; try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { ok = false; } }
// новая игра: прогресс заново, настройки остаются
export function reset() { const set = S.set; Object.assign(S, fresh()); S.set = set; save(); }
export const hasSave = () => { try { const raw = localStorage.getItem(KEY); return !!raw && JSON.parse(raw).v === 1; } catch (e) { return false; } };
