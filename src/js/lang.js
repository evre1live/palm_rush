// Языки (этап 11.3): русский — как написано в коде, английский — словарь lang-en.js (русская строка или шаблон с {n} → перевод).
// Перевод — на экране: всё, что попадает в интерфейс (#ui), переводится на лету (MutationObserver); надписи, нарисованные в
// текстуры (вывески, буквы радара), — tr() при рисовании. Внутри игры строки остаются русскими: на них держится логика.
// Смена языка — с перезапуском страницы (вывески рисуются один раз при сборке города).
import { EN } from './lang-en.js';

export let LANG = 'ru';
export const dict = EN;
export const LANGS = [['ru', 'Русский'], ['en', 'English']];
const CYR = /[А-Яа-яЁё]/;
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
let exact = null, lower = null, tpls = null; const cache = new Map();
export const untr = new Set(); // что не нашлось в словаре (для проверок)

// язык: ?lang=ru|en, иначе выбранный в настройках, иначе язык браузера (русский — если среди языков есть ru или соседние)
export function pickLang(saved, q) {
  const nav = (typeof navigator !== 'undefined' && (navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language || 'ru'])) || ['ru'];
  const auto = nav.some(l => /^(ru|uz|kk|ky|tg|be|uk|az|hy|ka|tk)\b/i.test(l)) ? 'ru' : 'en';
  return q === 'en' || q === 'ru' ? q : saved === 'en' || saved === 'ru' ? saved : auto;
}
export function setLang(code) {
  LANG = code === 'en' ? 'en' : 'ru'; cache.clear();
  if (typeof document !== 'undefined') document.documentElement.lang = LANG;
  if (LANG === 'en' && !exact) prep();
  return LANG;
}
// разбор словаря: точные строки — в таблицу, шаблоны — в выражения (самые «буквенные» проверяются первыми, общие — последними)
function prep() {
  exact = new Map(); lower = new Map(); tpls = [];
  const strip = (x) => x.replace(/^[\s—:,·;.]+|[\s—:,·;]+$/g, ''); // обрывки фраз (« — розыск снимут», «, лучшее время {0}») — и без знаков по краям
  const addT = (k, v) => {
    const parts = k.split(/\{(\d+)\}/); let re = '^', lit = 0, key = ''; const idx = [];
    for (let i = 0; i < parts.length; i++) if (i % 2) idx.push(+parts[i]); else { lit += parts[i].replace(/[\s·:—,.!;]/g, '').length; if (parts[i].length > key.length) key = parts[i]; }
    for (let i = 0; i < parts.length; i++) {
      if (i % 2 === 0) { re += esc(parts[i]); continue; }
      const glued = i + 1 < parts.length && parts[i + 1] === '' && i + 2 < parts.length; // {1}{2} подряд: первое — цена или число (без кириллицы), жадно
      re += glued ? '([^А-Яа-яЁё«(]*)' : lit === 0 ? '([\\s\\S]+?)' : '([\\s\\S]*?)';
    }
    tpls.push({ re: new RegExp(re + '$'), idx, v, lit, key });
  };
  for (const k in EN) {
    const v = EN[k];
    if (/\{\d+\}/.test(k)) { addT(k, v); const k2 = strip(k); if (k2 !== k && k2 && !(k2 in EN)) addT(k2, strip(v)); }
    else { exact.set(k, v); lower.set(k.toLowerCase(), v); const k2 = strip(k); if (k2 !== k && k2 && !lower.has(k2.toLowerCase())) lower.set(k2.toLowerCase(), strip(v)); }
  }
  tpls.sort((a, b) => b.lit - a.lit);
}
const lowFirst = (s) => s.charAt(0).toLowerCase() + s.slice(1);
// перевести одну строку (без лишних пробелов по краям)
function one(s, depth) {
  if (!CYR.test(s)) return s;
  let r = exact.get(s);
  if (r === undefined) { const l = lower.get(s.toLowerCase()); if (l !== undefined) r = s.charAt(0) === s.charAt(0).toLowerCase() && s.charAt(0) !== s.charAt(0).toUpperCase() ? lowFirst(l) : l; }
  if (r !== undefined) return r;
  if (s.charAt(0) === '«' && s.charAt(s.length - 1) === '»' && depth < 6) { const in1 = s.slice(1, -1); let b = 0, okq = true; for (const ch of in1) { if (ch === '«') b++; else if (ch === '»' && --b < 0) { okq = false; break; } } if (okq && b === 0) return '«' + one(in1, depth + 1) + '»'; } // в кавычках: «реплика», «название»
  let partial = null;
  if (depth < 4) for (const t of tpls) {
    if (t.key && !s.includes(t.key)) continue; const m = t.re.exec(s); if (!m) continue;
    const vals = {}; let ok = true; t.idx.forEach((n, i) => { const v = m[i + 1].trim() === m[i + 1] ? one(m[i + 1], depth + 1) : m[i + 1].replace(m[i + 1].trim(), one(m[i + 1].trim(), depth + 1)); vals[n] = v; if (CYR.test(v)) ok = false; });
    const res = t.v.replace(/\{s:(\d+)\}/g, (_, n) => parseFloat(String(vals[n]).replace(',', '.')) === 1 ? '' : 's').replace(/\{(\d+)\}/g, (_, n) => vals[n] !== undefined ? vals[n] : '');
    if (ok) return res;
    if (!partial && t.lit > 0) partial = res; // перевелось не всё — запомним и попробуем другие шаблоны («— {0}» лучше, чем «{0} из {1}»)
  }
  if (s.includes(' · ')) { const p = s.split(' · ').map(x => one(x, depth + 1)); if (!p.some(x => CYR.test(x))) return p.join(' · '); }
  return partial || s;
}
// перевод для экрана: в русском — как есть
export function tr(s) {
  if (LANG === 'ru' || s == null) return s;
  s = String(s); if (!CYR.test(s) && !/\d %|[«»]/.test(s)) return s;
  const c = cache.get(s); if (c !== undefined) return c;
  const lead = s.match(/^\s*/)[0], tail = s.slice(lead.length).match(/\s*$/)[0], core = s.trim();
  let r = lead + one(core, 0) + tail; if (CYR.test(r) && !exact.has(core)) untr.add(core); // не нашлось (для проверок)
  r = r.replace(/«/g, '“').replace(/»/g, '”').replace(/(\d) %/g, '$1%').replace(/(\d),(\d{1,2})(?!\d)/g, '$1.$2');
  if (cache.size > 4000) cache.clear(); cache.set(s, r); cache.set(r, r); return r; // готовый перевод второй раз не переводится (в нём бывает кириллица: «Language · Язык»)
}
// числа: разделитель разрядов по языку
export const loc = () => (LANG === 'en' ? 'en-US' : 'ru-RU');

// интерфейс: перевод текстов и подписей (aria-label, placeholder, title, alt) — сразу и при каждом изменении
const ATTRS = ['aria-label', 'placeholder', 'title', 'alt'];
function trNode(n) { const t = n.data; if (!t) return; const r = tr(t); if (r !== t) n.data = r; }
function trAttr(e, a) { const v = e.getAttribute && e.getAttribute(a); if (v && CYR.test(v)) e.setAttribute(a, tr(v)); }
function trEl(el) {
  const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); let n; while ((n = w.nextNode())) trNode(n);
  for (const a of ATTRS) trAttr(el, a);
  if (el.querySelectorAll) for (const e of el.querySelectorAll('[aria-label],[placeholder],[title],[alt]')) for (const a of ATTRS) trAttr(e, a);
}
export function watch(root) {
  if (LANG === 'ru' || !root) return null;
  trEl(root); document.title = tr(document.title);
  const mo = new MutationObserver((list) => {
    for (const m of list) {
      if (m.type === 'characterData') trNode(m.target);
      else if (m.type === 'childList') { for (const n of m.addedNodes) if (n.nodeType === 3) trNode(n); else if (n.nodeType === 1) trEl(n); }
      else if (m.type === 'attributes') trAttr(m.target, m.attributeName);
    }
  });
  mo.observe(root, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  return mo;
}
