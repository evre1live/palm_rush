// Свои клавиши (этап 11.2): действия клавиатуры, клавиши по умолчанию и названия клавиш для подсказок.
// У каждого действия одна своя клавиша; в S.set.keys лежат только изменённые. Стрелки, правый Shift, Enter и Esc — запасные:
// их не видно в списке, и они работают, пока ни одно действие не взяло их своей клавишей. Мышь и 1–9 не переназначаются.
export const ACTS = [
  ['up', 'Вперёд, газ', 'KeyW'], ['down', 'Назад, тормоз', 'KeyS'], ['left', 'Влево', 'KeyA'], ['right', 'Вправо', 'KeyD'],
  ['run', 'Бег', 'ShiftLeft'], ['act', 'Удар и выстрел; за рулём — ручник', 'Space'],
  ['enter', 'Сесть, выйти, угнать', 'KeyF'], ['use', 'Дело у круга, «кошелёк или жизнь»', 'KeyE'],
  ['prev', 'Оружие: предыдущее', 'KeyQ'], ['next', 'Оружие: следующее', 'Tab'],
  ['horn', 'Сигнал', 'KeyH'], ['radio', 'Перезарядить; за рулём — следующая песня', 'KeyR'],
  ['map', 'Карта', 'KeyM'], ['pause', 'Пауза', 'KeyP'],
  ['replay', 'Повтор прыжка на машине', 'KeyB'], ['retry', 'Повторить сорванное дело', 'KeyT'],
  ['photo', 'Фоторежим', 'KeyK'], ['mute', 'Музыка: вкл. и выкл.', 'KeyN'], ['cam', 'Вид камеры', 'KeyC'],
  ['dodge', 'Перекат в сторону', 'KeyZ'], ['cover', 'Укрытие; в стороне от него — присесть', 'KeyX'],
  ['jump', 'Прыгнуть, перелезть', 'KeyV'], // этап 24
  ['throw', 'Бросить гранату или бутылку', 'KeyG'], // этап 25
];
export const ALT = { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight', run: 'ShiftRight', enter: 'Enter', pause: 'Escape' };
// действия-события (срабатывают в момент нажатия); остальные — удерживаемые (идти, бежать, стрелять)
export const EVENTS = new Set(['enter', 'use', 'pause', 'horn', 'map', 'mute', 'radio', 'prev', 'next', 'replay', 'retry', 'photo', 'cam', 'dodge', 'cover', 'jump', 'throw']);
// клавиши, которые не назначить: Esc отменяет выбор, 1–9 — оружие по номеру, системные клавиши браузера и ОС
export const FIXED = /^(Escape|Digit[1-9]|Numpad[1-9]|Meta(Left|Right)|OS(Left|Right)|ContextMenu|F5|F11|F12|PrintScreen)$/;

// клавиши действий: по умолчанию, поверх — изменённые (чужие и пустые значения отбрасываются)
export function keyMap(over) {
  const m = {}; for (const [id, , def] of ACTS) m[id] = over && typeof over[id] === 'string' && /^[A-Za-z0-9]+$/.test(over[id]) && !FIXED.test(over[id]) ? over[id] : def;
  // новое действие (этап 14), а его клавишу по умолчанию игрок уже отдал другому: новое берёт освободившуюся клавишу того действия
  for (let n = 0; n < ACTS.length; n++) {
    let moved = false;
    for (const [id, , def] of ACTS) {
      if (m[id] !== def || (over && typeof over[id] === 'string')) continue; // своё (сохранённое) действие игрока не трогаем
      const o = ACTS.find(([j, , dj]) => j !== id && m[j] === def && m[j] !== dj);
      if (o && !Object.values(m).includes(o[2])) { m[id] = o[2]; moved = true; }
    }
    if (!moved) break;
  }
  if (new Set(Object.values(m)).size !== ACTS.length) for (const [id, , def] of ACTS) m[id] = def; // одна клавиша у двух действий (испорченное сохранение) — всё по умолчанию
  return m;
}
// назначить клавишу code действию id. Если её занимало другое действие — оно получает прежнюю клавишу id (обмен).
// Возвращает { over — что сохранить в S.set.keys, swapped — с каким действием обменялись (или null) }
export function assign(over, id, code) {
  const m = keyMap(over), old = m[id]; let swapped = null;
  for (const [o] of ACTS) if (o !== id && m[o] === code) { m[o] = old; swapped = o; }
  m[id] = code;
  const out = {}; for (const [a, , def] of ACTS) if (m[a] !== def) out[a] = m[a];
  return { over: out, swapped };
}
export const actName = (id) => (ACTS.find(a => a[0] === id) || [id, id])[1];

const NAMES = {
  Space: 'Пробел', ShiftLeft: 'Shift', ShiftRight: 'Shift', ControlLeft: 'Ctrl', ControlRight: 'Ctrl', AltLeft: 'Alt', AltRight: 'Alt',
  Enter: 'Enter', Tab: 'Tab', Escape: 'Esc', Backspace: 'Backspace', CapsLock: 'Caps Lock', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→',
  Backquote: '`', Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Backslash: '\\', IntlBackslash: '\\', Semicolon: ';', Quote: "'",
  Comma: ',', Period: '.', Slash: '/', Delete: 'Del', Insert: 'Ins', Home: 'Home', End: 'End', PageUp: 'PgUp', PageDown: 'PgDn',
  NumpadEnter: 'Num Enter', NumpadAdd: 'Num +', NumpadSubtract: 'Num -', NumpadMultiply: 'Num *', NumpadDivide: 'Num /', NumpadDecimal: 'Num .',
};
// название клавиши для подсказок: KeyW → W, Digit7 → 7, Space → Пробел
export function keyLabel(code) {
  if (!code) return '—'; if (NAMES[code]) return NAMES[code];
  let m = /^Key([A-Z])$/.exec(code); if (m) return m[1];
  m = /^Digit(\d)$/.exec(code); if (m) return m[1];
  m = /^Numpad(\d)$/.exec(code); if (m) return 'Num ' + m[1];
  return code;
}
