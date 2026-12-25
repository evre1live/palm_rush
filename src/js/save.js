// Сохранение: деньги, оружие, прогресс заданий, настройки — в хранилище браузера.
import { MISSIONS, OLD8 } from './story.js';
const KEY = 'palmrush.v1';
const fresh = () => ({
  v: 1, money: 60, health: 100, armor: 0,
  guns: { fist: 1 }, ammo: { pistol: 0, smg: 0, shotgun: 0, rifle: 0, sniper: 0, grenade: 0, molotov: 0 }, mag: {}, cur: 'fist', // mag — сколько патронов в магазине (этап 25)
  mission: 0,            // сколько заданий сюжета пройдено
  story: MISSIONS.length, // сколько дел было в сюжете, когда игру сохранили (этап 8: восемь; этап 10: двадцать)
  hq: false,             // куплен ли гараж «Палм Раш»
  hero: false,           // своё розовое купе (после задания «Розовая молния»)
  garage: { paint: 'stock', rim: 'stock', up: { engine: 0, brakes: 0, tires: 0, susp: 0 } }, // своё купе в гараже (этап 4)
  style: { shirt: 'stock', hat: 'none', lens: 'stock' }, // одежда Рико из бутика (этап 19)
  robbed: {},            // место → время игры, когда его обчистили
  robOk: {},             // где налёт удался хоть раз (этап 10.3: для «100 %»)
  jumps: {},             // сделанные трюковые прыжки
  flam: {},              // найденные фламинго
  seen: {},              // показанные сценки-комиксы (этап 10)
  races: {},             // гонки: трасса → лучшее время, с (этап 10)
  jobs: { taxi: 0, amb: 0, taxiBest: 0, ambBest: 0 }, // подработки: сколько пассажиров и больных довезено и лучшая смена (этап 10)
  list: {},              // угон по списку: какие машины уже сданы на склад «Карго» (этап 10)
  biz: {},               // свои заведения: id → { cash — сколько в кассе, done — сделано своё дело } (этап 10.3)
  shops: {}, med: 0, discs: 0, walkman: 0, arcade: 0, arcPrize: 0, // магазины (этап 29): где бывал, аптечки, пластинки (биты), плеер (1 — есть, 2 — выключен), рекорд автомата и взятые призы
  heist: null,           // большие налёты (этап 30): что сделано, текущее дело, подготовка, точка (heists.js)
  ach: {},               // достижения: id → когда открыто (этап 10.3)
  full: 0,               // премия за «100 %» выдана (этап 10.3)
  pos: null,             // где герой был при последнем автосохранении: { x, z, a, car, paint, tag } (этап 11)
  time: 17.6 * 60,       // время суток игры, минуты (начинаем перед закатом)
  playT: 0,              // сколько секунд сыграно (для остывания касс)
  stats: { kills: 0, cops: 0, cars: 0, robs: 0, loot: 0, busted: 0, wasted: 0, best: 0, dist: 0, exported: 0, helis: 0, races: 0, stunts: 0, gangs: 0, earned: 0 },
  set: { quality: 'auto', zoom: 1, music: 0.45, sfx: 0.8, touch: 'stick', rain: true, seenHelp: false, fps: false, aim: 'auto', tips: {}, keys: {}, tb: {}, rumble: true, lang: null }, // tips — показанные подсказки обучения (этап 11); keys — свои клавиши, tb — кнопки телефона, rumble — отдача (этап 11.2)
});
export const S = fresh();
let ok = true;
export function load() {
  try {
    const raw = localStorage.getItem(KEY); if (!raw) return false;
    const d = JSON.parse(raw); if (!d || d.v !== 1) return false;
    const f = fresh();
    Object.assign(S, f, d); S.set = { ...f.set, ...(d.set || {}) }; S.set.tips = { ...((d.set && d.set.tips) || {}) }; for (const k of ['keys', 'tb']) S.set[k] = d.set && d.set[k] && typeof d.set[k] === 'object' ? { ...d.set[k] } : {}; if (!d.set || d.set.lang === undefined) S.set.lang = 'ru'; // сохранение до этапа 11.3: играли по-русски — так и остаётся
    // прежние сохранения: новые поля — со значениями по умолчанию (до этапа 10 строка ниже стояла в комментарии и не работала)
    S.stats = { ...f.stats, ...(d.stats || {}) }; S.ammo = { ...f.ammo, ...(d.ammo || {}) }; S.guns = { fist: 1, ...(d.guns || {}) }; S.mag = { ...(d.mag || {}) };
    S.jobs = { ...f.jobs, ...(d.jobs || {}) }; S.garage = { ...f.garage, ...(d.garage || {}), up: { ...f.garage.up, ...((d.garage && d.garage.up) || {}) } }; S.style = { ...f.style, ...(d.style || {}) };
    for (const k of ['robbed', 'robOk', 'jumps', 'flam', 'seen', 'races', 'list', 'biz', 'ach', 'shops']) S[k] = { ...(d[k] || {}) };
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

// ---------- перенос сохранения кодом (этап 11) ----------
// Код — сохранение в одну строку: «PR1:» и сжатый JSON в base64url (если браузер не умеет сжимать — «PR0:» без сжатия).
// Настройки устройства (графика, звук, кнопки) в код не идут и при загрузке остаются свои.
const b64 = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const unb64 = (s) => { s = s.replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; };
const pipe = async (u8, T) => new Uint8Array(await new Response(new Blob([u8]).stream().pipeThrough(T)).arrayBuffer());
export async function exportCode() {
  const d = { ...S }; delete d.set; const raw = new TextEncoder().encode(JSON.stringify(d));
  if (typeof CompressionStream === 'function') { try { return 'PR1:' + b64(await pipe(raw, new CompressionStream('deflate-raw'))); } catch (e) { /* без сжатия */ } }
  return 'PR0:' + b64(raw);
}
// разобрать код: ответ — данные сохранения; ошибка — Error с понятным текстом
export async function importCode(code) {
  const m = /^\s*PR([01]):([A-Za-z0-9_-]+)\s*$/.exec(code || ''); if (!m) throw new Error('Это не код сохранения PALM RUSH');
  let u; try { u = unb64(m[2]); } catch (e) { throw new Error('Код повреждён'); }
  if (m[1] === '1') { if (typeof DecompressionStream !== 'function') throw new Error('Этот браузер не умеет читать сжатый код'); try { u = await pipe(u, new DecompressionStream('deflate-raw')); } catch (e) { throw new Error('Код повреждён'); } }
  let d; try { d = JSON.parse(new TextDecoder().decode(u), (k, v) => (k === '__proto__' || k === 'constructor' || k === 'prototype' ? undefined : v)); } catch (e) { throw new Error('Код повреждён'); }
  if (!d || d.v !== 1 || typeof d.money !== 'number' || typeof d.mission !== 'number') throw new Error('Код повреждён');
  return d;
}
// принять сохранение из кода: настройки этого устройства остаются
export function adopt(d) { const set = S.set; try { localStorage.setItem(KEY, JSON.stringify({ ...d, set })); ok = true; } catch (e) { return false; } return load(); }
