// Большие налёты (этап 30) — только данные: команда, пять дел, подготовка, три способа (тихо, хитростью, силой), шаги внутри,
// уход и реплики. Как всё это идёт — heists.js, планы помещений — heistmaps.js, чувства охраны — watch.js, напарники — crew.js.
// Реплики звучат по-английски в обеих версиях игры (как улицы этапа 29); по-русски — подпись.

// ---------- команда ----------
// роль → двое на выбор: доля (cut, %), чем хорош. tech — взлом (hack — щиты и камеры, drill — сейфы: во сколько раз быстрее; dark — на сколько
// дольше спят камеры), wheel — руль (car — машина для ухода, bag — сколько мест в сумке, lose — во сколько раз быстрее полиция теряет след),
// gun — ствол (hp, wpn, dmg, spot — видит ли охрану сквозь стены)
export const CREW = {
  tech: {
    spark: { name: 'Искра', cut: 12, hack: 1.7, drill: 1.0, dark: 1.6, skill: 'Электроника: щиты — почти вдвое быстрее, камеры спят дольше' },
    otto: { name: 'Отто', cut: 8, hack: 1.0, drill: 1.7, dark: 1.0, skill: 'Замки и сейфы: почти вдвое быстрее. С камерами — как все' },
  },
  wheel: {
    neon: { name: 'Мисс Неон', cut: 12, car: 'sport', paint: 0x2ad0c8, bag: 5, lose: 1.6, skill: 'Быстрая машина, полиция теряет вас скорее' },
    tony: { name: 'Тони Шустрый', cut: 7, car: 'van', paint: 0x7a3aa8, bag: 8, lose: 1.0, skill: 'Фургон: медленнее, зато в сумку влезет больше' },
  },
  gun: {
    bruno: { name: 'Бруно', cut: 12, hp: 220, wpn: 'rifle', dmg: 17, cool: [0.26, 0.4], spot: true, skill: 'Винтовка, крепкий. Видит охрану сквозь стены — на радаре' },
    chico: { name: 'Чико', cut: 8, hp: 130, wpn: 'smg', dmg: 11, cool: [0.13, 0.22], spot: false, skill: 'Узи и смелость. Берёт меньше' },
  },
};
export const ROLE = { tech: 'Взлом', wheel: 'Руль', gun: 'Ствол' };
export const INES_CUT = 10; // доля Инес, %
export const AP = { q: { name: 'Тихо', note: 'Прокрасться и уйти, пока никто не понял' }, t: { name: 'Хитростью', note: 'Чужая одежда и крепкие нервы' }, f: { name: 'Силой', note: 'Войти громко и уйти быстро' } };
export const HEIST = { after: 8, retry: 0.1, clean: 0.2, again: 0.6, cool: 600, grab: 0.8 }; // после какого дела сюжета; что теряет добыча при повторе; премия за чистую работу; повторный налёт платит эту долю; пауза, с

// где доска: номер 26 в «Солане»
export const BASE = { id: 'heist', at: 'home', side: -4.6, name: 'Номер 26: доска налётов' };

// ---------- разговоры с охраной: вопрос, ответы (первый верный; на экране — вперемешку) ----------
export const ASKS = {
  critic: { who: 'Критик', line: 'q_critic', ok: 'a_critic', sec: 9, q: 'Скажите, что вы чувствуете, глядя на это полотно?', a: ['Одиночество фламинго в эпоху неона', 'Голод', 'А почём отдадите?'] },
  sergeant: { who: 'Дежурный', line: 'q_serg', ok: 'a_serg', sec: 8, q: 'Кого ведёшь? Фамилия задержанного?', a: ['Доу. Джонни Доу, мелкий мошенник', 'Не ваше дело, сержант', 'Э-э… Тони?'] },
  disp: { who: 'Диспетчер', line: 'q_disp', ok: 'a_disp', sec: 8, q: 'Новенькие? Пароль дня?', a: ['Пеликан', 'Фламинго', 'Мы забыли, а какой был вчера?'] },
  crowe: { who: 'Магнус Кроу', line: 'q_crowe', ok: 'a_crowe', sec: 9, q: 'Любезный, какого года это вино?', a: ['Семьдесят восьмого, сэр', 'Свежее, сэр, сегодня открыли', 'Красное'] },
  chief: { who: 'Начальник охраны', line: 'q_chief', ok: 'a_chief', sec: 8, q: 'Проверка сигнализации? Мне никто не звонил.', a: ['И не должны были. Проверка внезапная', 'Тогда мы зайдём завтра', 'Какой сигнализации?'] },
};

const PARK = (x, z) => ({ x, z });
// ---------- пять дел ----------
// shift — игровое время налёта (ч); at — у какого места дверь (door: точка, если места нет); prize — что главное и сколько стоит;
// brief — сцена у доски (общие реплики, потом своя у способа); after — сцена в штабе после удачи;
// prep — подготовка: scout — общая, q/t/f — своя у способа (шаги — missions.js); run — шаги внутри; away — уход (шаги missions.js)
// Шаги внутри: go — дойти, do — работать у точки (role — чья работа ускоряет), take — забрать главное, ask — разговор, crew — напарник
// сверлит, а вы прикрываете, wait — продержаться, out — выйти. on — что происходит после шага (heists.js, fx). cp — отсюда можно продолжить
export const HEISTS = [
  { id: 'h1', map: 'gallery', title: 'Золотой фламинго', place: 'Галерея «Обскура»', at: 'obscura', shift: { q: 25, t: 20.5, f: 21 }, prize: { name: 'Золотой фламинго', val: 10000, model: 'flamingo' }, lamp: { q: [0.62, 0.72, 1.0, 0.42], t: [1, 0.9, 0.76, 0.64], f: [1, 0.9, 0.76, 0.64] },
    about: 'В статуэтке спрятан ключ от служебных дверей хранилища «Левиафан».',
    how: { q: 'Ночью, через служебный вход. Камеры, лазеры и пятеро охранников', t: 'Вечером на приёме. Белый костюм, разговор об искусстве и подмена в темноте', f: 'С улицы, всей командой. Витрины вдребезги, полиция через полторы минуты' },
    brief: ['b1_1', 'b1_2'], bq: ['b1_q'], bt: ['b1_t'], bf: ['b1_f'], after: ['o1_1', 'o1_2', 'o1_3'],
    prep: {
      scout: { title: 'Осмотр галереи', reward: 300, steps: [{ type: 'scout', at: 'obscura', pts: [[6, 0], [2, 13], [2, -13]], text: 'Осмотрите галерею «Обскура» со стороны улицы: вход и оба угла', nm: 'Точка осмотра' }] },
      q: { title: 'Фургон связистов', reward: 400, steps: [{ type: 'steal', at: 'radio', kind: 'van', paint: 0xf0c040, wanted: 0, quiet: 1, text: 'Угоните фургон связистов у радио «Волна FM»: в нём отмычки и глушилка' }, { type: 'bring', at: 'hq', text: 'Пригоните фургон в гараж «Палм Раш»' }] },
      t: { title: 'Белый костюм', reward: 400, steps: [{ type: 'goto', at: 'cloth2', r: 5, foot: true, text: 'Заберите белый костюм в бутике «Закат»' }, { type: 'steal', at: 'luna', kind: 'noche', paint: 0xf4f0ea, wanted: 2, text: 'Угоните белый лимузин у кафе «Луна»: гости пешком не приходят' }, { type: 'bring', at: 'home', text: 'Пригоните машину к отелю «Солана»' }] },
      f: { title: 'Стволы «Кобр»', reward: 400, steps: [{ type: 'gang', gang: 'cobra', near: 'market', text: 'Отберите оружие у «Кобр»: разгоните их у рынка «Гавана»' }, { type: 'evade', text: 'Оторвитесь от полиции' }] },
    },
    run: {
      q: [{ t: 'go', at: 'panel', text: 'Проберитесь в комнату охраны на западе', cp: 1, say: 'r_in', on: ['cams:14', 'say:s_cams'] }, { t: 'do', at: 'panel', sec: 7, role: 'hack', text: 'Отключите лазеры ротонды у щита', label: 'Щит лазеров', on: ['lasers:rot', 'cams:off', 'say:s_lasers'], cp: 1 }, { t: 'take', at: 'statue', sec: 2.2, text: 'Заберите «Золотого фламинго» в ротонде', on: ['prize', 'say:i_got'], cp: 1 }, { t: 'out', at: 'back', text: 'Уходите через служебный вход на складе' }],
      t: [{ t: 'ask', at: 'critic', ask: 'critic', text: 'Поговорите с критиком в красном зале: он хозяин вечера', say: 'i_walk' }, { t: 'do', at: 'fuse', sec: 5, role: 'hack', text: 'Найдите щиток света в западном служебном коридоре — туда гостям нельзя', label: 'Щиток света', start: ['cams:40', 'say:s_cams'], on: ['dark:26', 'say:s_dark', 'look:statue'], cp: 1 }, { t: 'take', at: 'statue', sec: 2.4, limit: 26, text: 'Темно! Подмените статуэтку, пока не включили свет', on: ['prize', 'say:i_calm'], late: 'Свет включился, а вы у статуэтки' }, { t: 'out', at: 'front', text: 'Спокойно выйдите через главный вход: не бегите' }],
      f: [{ t: 'take', at: 'statue', sec: 5, text: 'Пробейтесь в ротонду и снимите «Золотого фламинго» с постамента', say: 'g_go', on: ['prize', 'say:i_got', 'clock:75', 'say:i_min'] }, { t: 'out', at: 'front', text: 'Уходите через главный вход. Витрины и картины — по пути' }],
    },
    away: {
      q: [{ type: 'ride', text: 'Садитесь в машину за углом' }, { type: 'cool', at: 'home', text: 'Доезжайте до «Соланы», не привлекая полицию' }],
      t: [{ type: 'ride', text: 'Садитесь в лимузин у входа' }, { type: 'cool', at: 'home', limit: 210, text: 'Доезжайте до «Соланы», пока подмену не заметили' }],
      f: [{ type: 'ride', wanted: 3, text: 'Прыгайте в машину!' }, { type: 'swap', at: 'spray3', text: 'Оторвитесь и смените машину у покраски «Мираж»' }, { type: 'cool', at: 'home', text: 'Доезжайте до «Соланы» на новой машине' }],
    } },
  { id: 'h2', map: 'station', title: 'Вещдок', place: 'Полицейский участок № 1', at: 'police', shift: { q: 26, t: 15, f: 22 }, prize: { name: 'Чертежи «Левиафана»', val: 9000, model: 'tube' }, lamp: { q: [0.6, 0.72, 0.95, 0.42], t: [0.95, 0.97, 1, 0.6], f: [0.95, 0.97, 1, 0.6] },
    about: 'Чертежи хранилища лежат в вещдоках с тех пор, как их отобрали у Отто.',
    how: { q: 'Ночью, через гараж. Мало людей, но у каждого пистолет и свисток', t: 'Днём, в полицейской форме: сдать «задержанного» и расписаться за коробку', f: 'Грузовиком в ворота гаража. Спецназ будет через минуту' },
    brief: ['b2_1', 'b2_2'], bq: ['b2_q'], bt: ['b2_t'], bf: ['b2_f'], after: ['o2_1', 'o2_2'],
    prep: {
      scout: { title: 'Смена караула', reward: 300, steps: [{ type: 'scout', at: 'police', pts: [[7, 0], [3, 12], [3, -12]], text: 'Осмотрите полицейский участок: вход, угол гаража и окна', nm: 'Точка осмотра' }] },
      q: { title: 'Ключ от Бёрка', reward: 400, steps: [{ type: 'goto', at: 'hall', r: 6, foot: true, text: 'Капитан Бёрк оставил ключ у мэрии. Заберите его пешком', cop: 0 }, { type: 'take', at: 'hall', kind: 'case', text: 'Возьмите свёрток с ключом' }] },
      t: { title: 'Форма и мигалка', reward: 500, steps: [{ type: 'goto', at: 'laundry', r: 5, foot: true, text: 'Заберите полицейскую форму из прачечной «Фламинго»' }, { type: 'steal', at: 'police', kind: 'police', paint: null, wanted: 2, text: 'Угоните патрульную машину' }, { type: 'bring', at: 'hq', text: 'Спрячьте её в гараже «Палм Раш»' }] },
      f: { title: 'Таран', reward: 500, steps: [{ type: 'steal', at: 'export', kind: 'van', paint: 0x3a3a44, wanted: 2, text: 'Угоните грузовой фургон у склада «Карго»' }, { type: 'bring', at: 'repair', text: 'Пригоните его в «Турбо»: там приварят отбойник' }] },
    },
    run: {
      q: [{ t: 'go', at: 'evpanel', text: 'Проберитесь через гараж к двери хранилища вещдоков', cp: 1, say: 'r_in2', on: ['unlock:ev2'], start: ['cams:12', 'say:s_cams', 'unlock:ev2'] }, { t: 'take', at: 'box', sec: 2.2, text: 'Найдите коробку с чертежами', on: ['prize', 'say:i_got'], cp: 1 }, { t: 'out', at: 'gate', text: 'Уходите через ворота гаража' }],
      t: [{ t: 'ask', at: 'desk', ask: 'sergeant', text: 'Ведите «задержанного» к стойке дежурного', say: 'i_walk' }, { t: 'do', at: 'cell', sec: 3, text: 'Отведите «задержанного» к камерам на востоке', label: 'Камера', on: ['drop:tony', 'say:t_jail', 'unlock:ev'], cp: 1 }, { t: 'do', at: 'sign', sec: 4, text: 'Распишитесь за вещдок у стола в хранилище', label: 'Журнал вещдоков', on: ['say:c_sign'] }, { t: 'take', at: 'box', sec: 1.8, text: 'Заберите коробку с чертежами', on: ['prize', 'say:i_calm'], cp: 1 }, { t: 'out', at: 'gate', text: 'Выйдите через гараж к патрульной машине' }],
      f: [{ t: 'crew', at: 'evdoor', who: 'tech', sec: 26, role: 'drill', text: 'Прикройте: дверь хранилища режут', say: 'g_go', on: ['unlock:ev2', 'open:ev2', 'say:o_open'], waves: [3, 9, 'cop'], cp: 1 }, { t: 'take', at: 'box', sec: 1.6, text: 'Заберите коробку с чертежами', on: ['prize', 'say:i_got', 'clock:60', 'say:i_swat'], cp: 1 }, { t: 'out', at: 'gate', text: 'Уходите через ворота гаража' }],
    },
    away: {
      q: [{ type: 'ride', text: 'Садитесь в машину за углом' }, { type: 'cool', at: 'home', text: 'Доезжайте до «Соланы», не привлекая полицию' }],
      t: [{ type: 'ride', kind: 'police', paint: null, text: 'Садитесь в патрульную машину' }, { type: 'cool', at: 'hq', limit: 150, text: 'Отгоните патрульную в гараж «Палм Раш», пока её не хватились' }],
      f: [{ type: 'ride', wanted: 4, text: 'Прыгайте в машину!' }, { type: 'goto', at: 'yacht', r: 12, text: 'Прорвитесь к яхт-клубу: там ждёт катер' }, { type: 'boat', text: 'Садитесь в катер у марины' }, { type: 'goto', at: { x: 392, z: -60, name: 'Пляж у «Соланы»' }, boat: true, r: 22, text: 'Уходите морем к пляжу «Соланы»' }],
    } },
  { id: 'h3', map: 'depot', title: 'Броня', place: 'Депо «Кроу Секьюрити»', at: 'export', door: PARK(-262, 252), shift: { q: 25.5, t: 9, f: 21.5 }, prize: { name: 'Броневик Кроу', val: 14000, model: null }, lamp: { q: [0.6, 0.7, 0.95, 0.42], t: [1, 0.95, 0.86, 0.6], f: [1, 0.95, 0.86, 0.6] },
    about: 'К воротам «Левиафана» без вопросов подпускают только броневик самой фирмы.',
    how: { q: 'Ночью через склад: ключи от броневика — в диспетчерской', t: 'Утром в форме инкассаторов: путевой лист, три точки — и не вернуться', f: 'Вскрыть хранилище депо и уехать на полном броневике' },
    brief: ['b3_1', 'b3_2'], bq: ['b3_q'], bt: ['b3_t'], bf: ['b3_f'], after: ['o3_1', 'o3_2'],
    prep: {
      scout: { title: 'Маршрут броневика', reward: 400, steps: [{ type: 'tail', from: 'bank', to: 'export', kind: 'van', paint: 0x5f6a62, name: 'Броневик', text: 'Проследите за броневиком от банка до депо: не ближе 12 м и не дальше 110 м' }] },
      q: { title: 'План склада', reward: 400, steps: [{ type: 'goto', at: 'hall', r: 6, foot: true, text: 'План депо хранится в мэрии: дойдите до входа' }, { type: 'take', at: 'hall', kind: 'case', wanted: 1, say: 'Чиновник заметил пропажу!', text: 'Заберите папку с планом' }, { type: 'evade', text: 'Оторвитесь от полиции' }] },
      t: { title: 'Форма инкассаторов', reward: 500, steps: [{ type: 'wreck', spawn: { kind: 'sedan', paint: 0x5f6a62, from: 'casino', to: 'bank', hp: 220, name: 'Машина курьера' }, drop: 'case', fail: 'Курьер доехал', text: 'Остановите курьера с формой инкассаторов: разбейте его машину' }, { type: 'take', at: 'drop', kind: 'case', wanted: 1, say: 'Форма у вас!', text: 'Заберите сумку с формой' }, { type: 'evade', text: 'Оторвитесь от полиции' }] },
      f: { title: 'Термит', reward: 500, steps: [{ type: 'foes', at: 'docks', n: 5, ring: [12, 20], look: { top: 0x9a5ad8, bottom: 0x9a5ad8 }, guns: ['pistol', 'bat', 'smg', 'pistol', 'bat'], who: '«Акулы»', text: '«Акулы» в Доках торгуют термитом: отберите его' }, { type: 'evade', text: 'Оторвитесь от полиции' }] },
    },
    run: {
      q: [{ t: 'take', at: 'keys', sec: 2, text: 'Проберитесь в диспетчерскую и возьмите ключи от броневика', cp: 1, say: 'r_in', start: ['cams:14', 'say:s_cams'], on: ['say:i_keys', 'unlock:cnt'] }, { t: 'do', at: 'panel', sec: 8, role: 'hack', text: 'Откройте хранилище с пульта охраны — или сразу идите к броневику', label: 'Замок хранилища', opt: 'truck', on: ['unlock:cnt', 'unlock:vlt', 'open:vlt', 'lasers:vlt', 'cams:off', 'say:s_lasers'], cp: 1 }, { t: 'out', at: 'truck', prize: 1, text: 'Садитесь в броневик в гараже. Можно набрать денег по пути' }],
      t: [{ t: 'ask', at: 'desk', ask: 'disp', text: 'Получите путевой лист у стойки диспетчера', say: 'i_walk', on: ['unlock:cnt'] }, { t: 'take', at: 'keys', sec: 1.6, text: 'Снимите ключи с доски', on: ['say:w_keys'], cp: 1 }, { t: 'out', at: 'truck', prize: 1, text: 'Идите в гараж и садитесь в броневик' }],
      f: [{ t: 'crew', at: 'vdoor', who: 'tech', sec: 34, role: 'drill', text: 'Прикройте: режут дверь хранилища', say: 'g_go', start: ['unlock:cnt'], on: ['unlock:vlt', 'open:vlt', 'say:o_open'], waves: [3, 9, 'guard'], cp: 1 }, { t: 'loot', n: 3, vault: 1, text: 'Грузите деньги из хранилища', on: ['say:i_got'], cp: 1 }, { t: 'out', at: 'truck', prize: 1, text: 'Пробейтесь к броневику в гараже' }],
    },
    away: {
      q: [{ type: 'ride', kind: 'armor', text: 'Вы в броневике' }, { type: 'cool', at: 'hq', text: 'Отгоните броневик в гараж «Палм Раш», не привлекая полицию' }],
      t: [{ type: 'ride', kind: 'armor', text: 'Вы в броневике' }, { type: 'goto', at: 'store', r: 9, car: true, limit: 120, text: 'Первая точка: универмаг «Палас». Опаздывать нельзя', bag: 1500, stopK: 1 }, { type: 'goto', at: 'bank', r: 9, car: true, limit: 110, text: 'Вторая точка: банк «Бэй Траст»', bag: 2500, stopK: 1 }, { type: 'goto', at: 'casino', r: 9, car: true, limit: 170, text: 'Третья точка: казино «Фортуна»', bag: 3000, stopK: 1 }, { type: 'cool', at: 'hq', text: 'А теперь — не в депо, а в гараж «Палм Раш»' }],
      f: [{ type: 'ride', kind: 'armor', wanted: 4, text: 'Вы в броневике. Напролом!' }, { type: 'jump', id: 'port', text: 'Порт перекрыт. Разгонитесь вдоль причала и перелетите канал с трамплина', opt: 1 }, { type: 'swap', at: 'repair', keep: 1, text: 'Оторвитесь и спрячьте броневик в «Турбо»' }],
    } },
  { id: 'h4', map: 'yacht', title: 'Аукцион', place: 'Яхта «Сирена»', at: 'yacht', shift: { q: 25, t: 21, f: 22 }, sea: true, prize: { name: 'Перстень Кроу', val: 16000, model: 'ring' }, lamp: { q: [0.7, 0.74, 0.95, 0.44], t: [1, 0.86, 0.64, 0.66], f: [1, 0.86, 0.64, 0.66] },
    about: 'Печать на перстне Магнуса Кроу — последнее, без чего «Левиафан» не откроется.',
    how: { q: 'Ночью вплавь к корме, по боковой палубе — в каюту Кроу', t: 'Официантом на аукционе: вино, комплименты и чужой перстень', f: 'На катере, с двух сторон, под музыку оркестра' },
    brief: ['b4_1', 'b4_2'], bq: ['b4_q'], bt: ['b4_t'], bf: ['b4_f'], after: ['o4_1', 'o4_2', 'o4_3'],
    prep: {
      scout: { title: 'Взгляд с воды', reward: 400, steps: [{ type: 'boat', text: 'Садитесь в катер у марины' }, { type: 'goto', at: { x: 180, z: 40, name: 'Точка наблюдения' }, boat: true, r: 16, text: 'Осмотрите залив, где бросит якорь «Сирена»' }] },
      q: { title: 'Акваланг', reward: 400, steps: [{ type: 'boat', text: 'Садитесь в катер у марины' }, { type: 'take', at: { x: 137, z: 30, name: 'Ящик в заливе' }, kind: 'case', text: 'Выловите ящик с аквалангом' }, { type: 'goto', at: { x: 205, z: -175, name: 'Причал яхт-клуба' }, boat: true, r: 14, text: 'Верните катер к причалу яхт-клуба' }] },
      t: { title: 'Шеф-повар', reward: 500, steps: [{ type: 'rescue', at: 'cafe', who: 'Шеф-повар', look: { cast: 'vendor', apron: 0xffffff, top: 0xffffff, bottom: 0x2a2a30 }, hi: 'Шеф-повар: «Вы за мной? На яхту? Я опаздываю!»', board: 'Шеф-повар в машине. К яхт-клубу!', warn: 'Шеф-повар пешком не пойдёт — подъезжайте на машине', text: 'Подвезите шеф-повара «Сирены»: он устроит вас официантом' }, { type: 'goto', at: 'yacht', car: true, r: 12, text: 'Отвезите шеф-повара к яхт-клубу' }] },
      f: { title: 'Морской дозор', reward: 500, steps: [{ type: 'foes', at: 'docks', n: 6, ring: [12, 22], look: { top: 0x2a3a5a, bottom: 0x2a3a5a }, guns: ['smg', 'pistol', 'pistol', 'smg', 'pistol', 'bat'], who: 'Охрана Кроу', text: 'Люди Кроу грузят патроны в Доках: разгоните их и заберите ящики' }, { type: 'evade', text: 'Оторвитесь от полиции' }] },
    },
    run: {
      q: [{ t: 'go', at: 'panel', text: 'По боковой палубе проберитесь к посту охраны', say: 'r_in4', start: ['cams:12', 'say:s_cams'], cp: 1 }, { t: 'do', at: 'panel', sec: 7, role: 'hack', text: 'Откройте каюту Кроу со щита', label: 'Замок каюты', on: ['unlock:suite', 'cams:off', 'say:s_done'], cp: 1 }, { t: 'do', at: 'safe', sec: 10, role: 'drill', text: 'Вскройте сейф в каюте Кроу', label: 'Сейф Кроу', on: ['prize', 'say:o_open'], cp: 1 }, { t: 'out', at: 'aft', text: 'Вернитесь на корму и прыгайте за борт' }],
      t: [{ t: 'take', at: 'tray', sec: 1.6, text: 'Возьмите поднос на камбузе', say: 'i_walk', on: ['say:l_wine'] }, { t: 'do', at: 't1', sec: 2.4, text: 'Подайте вино гостям у западного ряда', label: 'Вино гостям' }, { t: 'ask', at: 'crowe', ask: 'crowe', text: 'Подайте вино Магнусу Кроу — он у восточной стены', on: ['say:l_dance', 'unlock:suite', 'npc:crowe:out'], cp: 1 }, { t: 'do', at: 'safe', sec: 8, role: 'drill', text: 'Кроу танцует с Лолой. Быстро в его каюту: вскройте сейф', label: 'Сейф Кроу', on: ['prize', 'say:i_calm'], cp: 1 }, { t: 'out', at: 'aft', text: 'Спокойно вернитесь на корму к катеру' }],
      f: [{ t: 'crew', at: 'safe', who: 'tech', sec: 30, role: 'drill', text: 'Прикройте: в каюте Кроу сверлят сейф', say: 'g_go', start: ['unlock:suite', 'open:suite'], on: ['prize', 'say:o_open', 'clock:70', 'say:i_swat2'], waves: [3, 9, 'guard'], cp: 1 }, { t: 'out', at: 'aft', text: 'Прорвитесь на корму к катеру' }],
    },
    away: {
      q: [{ type: 'goto', at: { x: 392, z: -60, name: 'Пляж у «Соланы»' }, boat: true, r: 22, text: 'Тихо уходите на катере к пляжу «Соланы»' }],
      t: [{ type: 'goto', at: { x: 205, z: -175, name: 'Причал яхт-клуба' }, boat: true, r: 16, limit: 120, text: 'Верните катер к яхт-клубу, пока Кроу не открыл сейф' }],
      f: [{ type: 'goto', at: { x: 180, z: 120, name: 'Южная бухта' }, boat: true, wanted: 4, r: 18, text: 'Уходите в южную бухту, за мост Орхидей' }, { type: 'goto', at: { x: 392, z: -60, name: 'Пляж у «Соланы»' }, boat: true, r: 22, text: 'Прорвитесь морем к пляжу «Соланы»' }],
    } },
  { id: 'h5', map: 'leviathan', title: 'Левиафан', place: 'Хранилище под казино «Фортуна»', at: 'casino', shift: { q: 27, t: 23, f: 24 }, need: 4, prize: { name: 'Архив Кроу', val: 45000, model: 'archive' }, lamp: { q: [0.62, 0.7, 0.95, 0.44], t: [1, 0.8, 0.7, 0.62], f: [1, 0.8, 0.7, 0.62] },
    about: 'Ключ, чертежи, броневик и печать собраны. Замок с часами откроется на несколько минут.',
    how: { q: 'Через тоннель прачечной, мимо пересчёта — к замку с часами', t: 'Как техники фирмы Кроу: внезапная проверка сигнализации', f: 'Через игровой зал, всей командой, до последнего патрона' },
    brief: ['b5_1', 'b5_2', 'b5_3'], bq: ['b5_q'], bt: ['b5_t'], bf: ['b5_f'], after: [],
    prep: {
      scout: { title: 'Старый Отто помнит', reward: 500, steps: [{ type: 'scout', at: 'casino', pts: [[7, 0], [3, 13], [3, -13]], text: 'Осмотрите казино «Фортуна»: вход, погрузку и решётки тоннеля', nm: 'Точка осмотра' }] },
      q: { title: 'Ночная прачечная', reward: 600, steps: [{ type: 'steal', at: 'laundry', kind: 'van', paint: 0xff9ad0, wanted: 2, text: 'Угоните фургон прачечной «Фламинго»: он возит бельё в казино' }, { type: 'bring', at: 'hq', text: 'Пригоните фургон в гараж «Палм Раш»' }] },
      t: { title: 'Техники Кроу', reward: 600, steps: [{ type: 'goto', at: 'repair', r: 7, foot: true, text: 'Заберите комбинезоны техников в «Турбо»' }, { type: 'steal', at: 'bank', kind: 'van', paint: 0x5f6a62, wanted: 2, text: 'Угоните служебный фургон «Кроу Секьюрити» у банка' }, { type: 'bring', at: 'hq', text: 'Пригоните фургон в гараж «Палм Раш»' }] },
      f: { title: 'Большой бур', reward: 600, steps: [{ type: 'wreck', spawn: { kind: 'van', paint: 0xe0a83a, from: 'export', to: 'hospital', hp: 420, name: 'Фургон строителей' }, drop: 'case', fail: 'Фургон с буром ушёл', text: 'Остановите фургон строителей с алмазным буром' }, { type: 'take', at: 'drop', kind: 'case', wanted: 3, say: 'Бур у вас — полиция уже едет!', text: 'Заберите бур' }, { type: 'evade', text: 'Оторвитесь от полиции' }] },
    },
    run: {
      q: [{ t: 'go', at: 'panel', text: 'Из прачечной по коридору проберитесь к пульту охраны', say: 'r_in5', start: ['cams:16', 'say:s_cams', 'unlock:d1'], cp: 1 }, { t: 'do', at: 'panel', sec: 9, role: 'hack', text: 'Отключите лазеры и замки у пульта', label: 'Пульт охраны', on: ['cams:off', 'lasers:ante', 'unlock:cnt', 'unlock:ante', 'say:s_lasers'], cp: 1 }, { t: 'do', at: 'levdoor', sec: 14, role: 'drill', text: 'Через пересчёт — к «Левиафану». Введите код и поверните перстень', label: 'Замок «Левиафана»', on: ['unlock:lev', 'open:lev', 'lasers:lev', 'say:o_lev', 'clock2:120'], cp: 1 }, { t: 'take', at: 'prize', sec: 2.2, text: 'Заберите архив Кроу. Деньги и золото — пока открыт замок', on: ['prize', 'say:c_bravo', 'unlock:dk'], cp: 1 }, { t: 'out', at: 'truck', text: 'К броневику на погрузке' }],
      t: [{ t: 'ask', at: 'chief', ask: 'chief', text: 'Покажите бумаги начальнику охраны в служебном коридоре', say: 'i_walk', on: ['unlock:cnt', 'unlock:ante'], cp: 1 }, { t: 'do', at: 'panel', sec: 6, role: 'hack', text: 'Включите «проверку тревоги» на пульте: охрана уйдёт на построение', label: 'Проверка тревоги', on: ['cams:off', 'guards:away', 'say:s_test'], cp: 1 }, { t: 'do', at: 'levdoor', sec: 12, role: 'drill', text: 'Введите код и поверните перстень у двери «Левиафана»', label: 'Замок «Левиафана»', on: ['unlock:lev', 'open:lev', 'say:o_lev', 'clock2:110'], cp: 1 }, { t: 'take', at: 'prize', sec: 2.2, text: 'Заберите архив Кроу. Деньги и золото — пока открыт замок', on: ['prize', 'say:c_bravo', 'unlock:dk'], cp: 1 }, { t: 'out', at: 'truck', text: 'К броневику на погрузке' }],
      f: [{ t: 'crew', at: 'cdoor', who: 'tech', sec: 14, role: 'drill', text: 'Прикройте: режут дверь пересчёта', say: 'g_go', on: ['unlock:cnt', 'open:cnt', 'unlock:ante'], waves: [2, 8, 'guard'], cp: 1 }, { t: 'crew', at: 'levdoor', who: 'tech', sec: 38, role: 'drill', text: 'Прикройте бур у двери «Левиафана»', on: ['unlock:lev', 'open:lev', 'lasers:lev', 'say:o_lev'], waves: [3, 10, 'guard'], start: ['lasers:ante'], cp: 1 }, { t: 'take', at: 'prize', sec: 2, text: 'Заберите архив Кроу и грузите золото', on: ['prize', 'say:c_bravo', 'unlock:dk', 'open:dk', 'clock:90', 'boss'], cp: 1 }, { t: 'boss', text: 'Дрейк, начальник охраны, перекрыл погрузку: свалите его', cp: 1 }, { t: 'out', at: 'truck', text: 'К броневику на погрузке!' }],
    },
    away: {
      q: [{ type: 'ride', kind: 'armor', wanted: 2, text: 'Вы в броневике. Кроу поднял тревогу' }, { type: 'swap', at: 'spray2', text: 'Оторвитесь и смените машину у покраски «Радуга»' }, { type: 'cool', at: 'home', text: 'Доезжайте до «Соланы»' }],
      t: [{ type: 'ride', kind: 'armor', text: 'Вы в броневике. Никто ещё не понял' }, { type: 'cool', at: 'home', limit: 200, text: 'Доезжайте до «Соланы» раньше, чем Кроу откроет хранилище' }],
      f: [{ type: 'ride', kind: 'armor', wanted: 5, text: 'Вы в броневике. Весь город против вас' }, { type: 'swap', at: 'gas2', text: 'Прорвитесь к заправке «Пляж» и смените машину' }, { type: 'cool', at: 'home', text: 'Доезжайте до «Соланы»' }],
    } },
];
export const heistOf = (id) => HEISTS.find(h => h.id === id) || null;

// ---------- реплики: id → [кто, по-русски, по-английски] ----------
export const LINES = {
  // знакомство
  i_call: ['ines', 'Рико Вальдес? Меня зовут Инес Вега. У меня пять дел, которые в этом городе никому не по зубам. Отель «Солана», номер двадцать шесть. Приходи один.', 'Rico Valdez? My name is Inés Vega. I have five jobs that nobody in this town could pull off. Solana Hotel, room twenty-six. Come alone.'],
  a_1: ['ines', 'Магнус Кроу. Его фирма охраняет полгорода: галерею, участок, деньги. А своё он держит под казино, в хранилище «Левиафан».', 'Magnus Crowe. His company guards half this city: the gallery, the precinct, the money. His own he keeps under the casino, in a vault called Leviathan.'],
  a_2: ['otto', 'Я делал для него замок. И пообещал себе однажды его открыть.', 'I built the lock for it. And I promised myself I would open it one day.'],
  a_3: ['rico', 'И зачем вам я?', 'So what do you need me for?'],
  a_4: ['ines', 'Мне нужен тот, кто выйдет оттуда живым. Говорят, у тебя это вошло в привычку.', 'I need someone who walks out alive. I hear you make a habit of it.'],
  // 1. галерея
  b1_1: ['ines', 'Начнём с птички. «Золотой фламинго», галерея «Обскура». Внутри — ключ от служебных дверей «Левиафана».', 'We start with a bird. The Golden Flamingo, Obscura Gallery. Inside it is the key to Leviathan’s service doors.'],
  b1_2: ['rico', 'Ключ в птице. А просто под коврик положить нельзя было?', 'A key inside a bird. He couldn’t just use a doormat?'],
  b1_q: ['spark', 'Ночью там камеры, лазеры и пятеро скучающих охранников. Камеры усыплю я. Охранники — твои.', 'At night it’s cameras, lasers and five bored guards. I’ll put the cameras to sleep. The guards are all yours.'],
  b1_t: ['ines', 'Сегодня там приём. Наденешь белый костюм, похвалишь картины и подменишь птицу, когда погаснет свет.', 'There’s a party tonight. White suit, a few kind words about art, and you swap the bird when the lights go out.'],
  b1_f: ['bruno', 'Входим с улицы. Громко. Полторы минуты — и нас там нет.', 'We go in through the front. Loud. Ninety seconds, and we were never there.'],
  o1_1: ['ines', 'Вот он, ключ. Кроу думает, что его обокрал какой-то коллекционер.', 'There it is. The key. Crowe thinks some collector robbed him.'],
  o1_2: ['rico', 'А птицу куда?', 'And the bird?'],
  o1_3: ['ines', 'Птица останется здесь. Она одна не задаёт вопросов.', 'The bird stays here. It’s the only one who doesn’t ask questions.'],
  // 2. участок
  b2_1: ['ines', 'Чертежи «Левиафана» лежат в хранилище вещдоков. В полицейском участке. Знаю, знаю.', 'The Leviathan blueprints are in an evidence room. Inside a police station. I know. I know.'],
  b2_2: ['otto', 'Их забрали у меня двадцать два года назад. Вместе с моим лучшим термосом.', 'They took them from me twenty-two years ago. Along with my best thermos.'],
  b2_q: ['burke', 'Я ничего не знаю, Вальдес. И про ключ от гаража под цветочным горшком — тоже.', 'I know nothing, Valdez. And I know nothing about a garage key under a flower pot.'],
  b2_t: ['ines', 'Форма тебе пойдёт. Тони сыграет задержанного: его зовут Джонни Доу. Запомни — спросят.', 'The uniform will suit you. Tony plays your prisoner. His name is Johnny Doe. Remember it, they will ask.'],
  b2_f: ['chico', 'Грузовик. Ворота. Бум! Мне нравится этот план!', 'Truck. Gate. Boom! I love this plan!'],
  o2_1: ['otto', 'Мои чертежи! Даже пятно от кофе на месте. А термос?', 'My blueprints! Even the coffee stain is still here. And my thermos?'],
  o2_2: ['spark', 'Три метра стали и замок с часами. Отто, да ты романтик.', 'Ten feet of steel and a time lock. Otto, you old romantic.'],
  // 3. депо
  b3_1: ['ines', 'К «Левиафану» подпускают только броневики самого Кроу. Значит, нам нужен один.', 'Only Crowe’s own armored trucks get near Leviathan. So we need one.'],
  b3_2: ['neon', 'Броневик? Он же разгоняется неделю! Ладно. Беру.', 'An armored truck? It takes a week to hit fifty! Fine. I’ll take it.'],
  b3_q: ['spark', 'Ключи висят в диспетчерской, на гвоздике. Восемь замков, три камеры — и гвоздик.', 'The keys are in dispatch, hanging on a nail. Eight locks, four cameras, and a nail.'],
  b3_t: ['ines', 'Вы — экипаж инкассаторов. Пароль дня — «пеликан». Три точки по расписанию, и не возвращайтесь.', 'You’re a pickup crew. The password today is Pelican. Three stops, on schedule. Then don’t come back.'],
  b3_f: ['bruno', 'Вскроем их хранилище и уедем на их машине. Будет справедливо.', 'We crack their vault and leave in their truck. Seems fair.'],
  o3_1: ['neon', 'Он уродливый, медленный и пахнет деньгами. Кажется, я влюбилась.', 'It’s ugly, it’s slow, and it smells like money. I think I’m in love.'],
  o3_2: ['ines', 'Не привязывайся. Мы вернём его хозяину — прямо к дверям.', 'Don’t get attached. We’re taking it back to the owner. Right to his door.'],
  // 4. яхта
  b4_1: ['ines', 'Последнее — перстень Кроу. Его печать открывает «Левиафан». Снимает он его только на яхте, в своей каюте.', 'One last thing: Crowe’s ring. Its seal opens Leviathan. He only takes it off on his yacht, in his cabin.'],
  b4_2: ['lola', 'Я буду в салоне, дорогой. Отвлеку его на один танец. Может, на два.', 'I’ll be in the salon, darling. I can keep him busy for one dance. Maybe two.'],
  b4_q: ['spark', 'Вода тёплая, акулы сытые. С кормы — по боковой палубе, и не звякай.', 'The water’s warm, the sharks are full. Up the stern, along the side deck. And don’t clink.'],
  b4_t: ['ines', 'Ты официант. Если Кроу спросит про вино — семьдесят восьмой год. Не восьмидесятый. Семьдесят восьмой.', 'You’re a waiter. If Crowe asks about the wine, it’s a seventy-eight. Not an eighty. A seventy-eight.'],
  b4_f: ['chico', 'Абордаж! Я всегда хотел это крикнуть. Абордаж!', 'Boarding party! I always wanted to yell that. Boarding party!'],
  o4_1: ['crowe', 'Мистер Вальдес. Вы взяли у меня четыре вещи. Я возьму у вас одну — город.', 'Mister Valdez. You have taken four things from me. I will take only one from you. This city.'],
  o4_2: ['rico', 'Встаньте в очередь, мистер Кроу.', 'Get in line, Mister Crowe.'],
  o4_3: ['ines', 'Он знает. Тем лучше: торопиться будет он, а не мы.', 'He knows. Good. Now he’s the one in a hurry, not us.'],
  // 5. Левиафан
  b5_1: ['ines', 'Ключ. Чертежи. Броневик. Печать. Осталось войти и забрать то, что Кроу украл у всего города.', 'The key. The plans. The truck. The seal. All that’s left is to walk in and take what Crowe stole from this whole city.'],
  b5_2: ['otto', 'Замок с часами. Он откроется на две минуты. Потом — только утром.', 'It’s a time lock. It stays open for two minutes. After that, not until morning.'],
  b5_3: ['rico', 'Две минуты? В прошлый раз мне хватило одной.', 'Two minutes? Last time I only needed one.'],
  b5_q: ['otto', 'Через прачечную, мимо пересчёта. Тихо. Я тридцать лет жду, не спугни мне её.', 'Through the laundry, past the count room. Quietly. I waited thirty years for her. Don’t scare her off.'],
  b5_t: ['spark', 'Мы — техники Кроу. Внезапная проверка тревоги. Все злятся, все терпят, никто не звонит.', 'We’re Crowe’s own technicians. Surprise alarm test. Everybody’s annoyed, nobody makes the call.'],
  b5_f: ['bruno', 'Хватит красться. Сегодня постучим.', 'Enough sneaking around. Tonight, we knock.'],
  // финал
  z_1: ['burke', 'Магнус Кроу, вы арестованы. Тридцать лет мечтал сказать это кому-нибудь богатому.', 'Magnus Crowe, you are under arrest. Thirty years I’ve dreamed of saying that to somebody rich.'],
  z_2: ['crowe', 'Вы хоть понимаете, кто вам платил, капитан?', 'Do you have any idea who was paying you, Captain?'],
  z_3: ['burke', 'Понимаю. В архиве всё записано. Очень аккуратный архив.', 'I do. It’s all in your archive. Very tidy archive.'],
  z_4: ['ines', 'Вот и всё. Что теперь, Вальдес?', 'That’s it, then. What now, Valdez?'],
  z_5: ['rico', 'Теперь завтрак. Платит мистер Кроу.', 'Now? Breakfast. Mister Crowe is paying.'],
  // во время дела: Инес
  i_in: ['ines', 'Я на связи. Не геройствуй.', 'I’m on the line. No heroics.'], i_walk: ['ines', 'Иди спокойно. Гости не бегают.', 'Walk. Don’t run. Guests don’t run.'], i_got: ['ines', 'Есть! Теперь на выход.', 'You’ve got it! Now get out.'], i_calm: ['ines', 'Отлично. А теперь — медленно — к двери.', 'Beautiful. Now walk, slowly, to the door.'],
  i_loud: ['ines', 'Тебя заметили! План «Б»: быстро и громко!', 'You’ve been made! Plan B: fast and loud!'], i_min: ['ines', 'Полиция будет через минуту!', 'Police in one minute!'], i_swat: ['ines', 'Спецназ на подходе! Уходите!', 'SWAT is coming! Move!'], i_swat2: ['ines', 'К яхте идут катера! Уходите!', 'Boats inbound! Get off that yacht!'], i_keys: ['ines', 'Ключи у тебя. Броневик — в гараже.', 'You have the keys. The truck is in the garage.'], i_near: ['ines', 'Осторожно, он рядом.', 'Careful. He’s close.'], i_time: ['ines', 'Время выходит!', 'You’re running out of time!'], i_clean: ['ines', 'Ни одного выстрела. Вот это я понимаю.', 'Not a single shot fired. Now that’s what I like.'], i_retry: ['ines', 'Дыши. Начнём отсюда ещё раз.', 'Breathe. We go again from here.'],
  r_in: ['rico', 'Я внутри. Тихо, как в библиотеке.', 'I’m in. Quiet as a library.'], r_in2: ['rico', 'Я в полицейском гараже. Мама бы не поверила.', 'I’m in the police garage. My mother would never believe it.'], r_in4: ['rico', 'Поднялся на борт. Ботинки хлюпают.', 'I’m on board. My shoes are squeaking.'], r_in5: ['rico', 'Пахнет порошком и большими деньгами.', 'Smells like detergent and big money.'],
  // Искра
  s_cams: ['spark', 'Камеры спят. Ненадолго!', 'Cameras are asleep. Not for long!'], s_lasers: ['spark', 'Щит наш. Лазеров больше нет.', 'The panel is ours. No more lasers.'], s_dark: ['spark', 'Свет гаснет… сейчас!', 'Lights out in three, two… now!'], s_done: ['spark', 'Готово. Дверь открыта, никто не знает.', 'Done. Door’s open, and nobody knows.'], s_test: ['spark', 'Внимание, проверка тревоги. Всем постам — на построение. Обожаю эту работу.', 'Attention, alarm test. All posts, report to assembly. I love this job.'], s_wake: ['spark', 'Камеры проснулись!', 'Cameras are back up!'],
  // Отто
  o_open: ['otto', 'Тише… тише… Есть! Открыто.', 'Easy… easy… there! She’s open.'], o_work: ['otto', 'Замки не любят шум. А тут, прямо скажем, шумно.', 'Locks don’t like noise. And this, I must say, is noisy.'], o_lev: ['otto', '«Левиафан» открыт. Здравствуй, моя красавица.', 'Leviathan is open. Hello, beautiful.'], o_stuck: ['otto', 'Заклинило! Прикройте, я сейчас!', 'It’s jammed! Cover me, one moment!'],
  s_work: ['spark', 'Ещё чуть-чуть! Не пускайте их!', 'Almost there! Keep them off me!'], s_stuck: ['spark', 'Заело! Дайте мне секунду!', 'It’s stuck! Give me a second!'],
  // стволы
  g_go: ['ines', 'Пошли, пошли, пошли!', 'Go, go, go!'], br_1: ['bruno', 'Прикрываю.', 'I’ve got you covered.'], br_2: ['bruno', 'Чисто.', 'Clear.'], br_3: ['bruno', 'Меня задело. Ерунда.', 'I’m hit. It’s nothing.'], br_4: ['bruno', 'Ещё идут.', 'More of them.'], ch_1: ['chico', 'Кто следующий?', 'Who’s next?'], ch_2: ['chico', 'Чисто! Вы видели? Чисто!', 'Clear! Did you see that? Clear!'], ch_3: ['chico', 'Ай! Моя любимая рубашка!', 'Ow! That’s my favorite shirt!'], ch_4: ['chico', 'Ещё идут! Отлично!', 'More of them! Great!'],
  // руль
  n_go: ['neon', 'Садись, красавчик. И держись крепче.', 'Get in, handsome. And hold on tight.'], n_swap: ['neon', 'Новая машина, новая жизнь. Поехали.', 'New car, new life. Let’s go.'], n_good: ['neon', 'Никого в зеркале. Я даже разочарована.', 'Nobody in the mirror. I’m almost disappointed.'], t_go: ['tony', 'Прыгайте, пока я не передумал!', 'Jump in before I change my mind!'], t_swap: ['tony', 'Пересаживаемся! Только чур, веду не я.', 'Switch cars! And please, somebody else drive.'], t_good: ['tony', 'Мы оторвались? Мы правда оторвались? Ха!', 'We lost them? We actually lost them? Ha!'], t_jail: ['tony', 'Начальник, я невиновен! Почти.', 'Officer, I’m innocent! Mostly.'], w_keys: ['neon', 'Ключи у тебя? Я уже грею мотор.', 'Got the keys? I’m warming up the engine.'],
  // Лола и Кроу
  l_wine: ['lola', 'Тебе идёт поднос, дорогой. Кроу — у восточной стены.', 'The tray suits you, darling. Crowe is by the east wall.'], l_dance: ['lola', 'Мистер Кроу! Вы обещали мне танец.', 'Mister Crowe! You promised me a dance.'], c_bravo: ['crowe', 'Браво. Только выход отсюда один, мистер Вальдес. И там мои люди.', 'Bravo. But there is only one way out, Mister Valdez. And my men are there.'],
  // охрана и встречные
  gd_who: ['guard1', 'Эй, кто здесь?', 'Hey! Who’s there?'], gd_nah: ['guard1', 'Показалось…', 'Must be nothing.'], gd_alarm: ['guard1', 'Тревога! Здесь чужой!', 'Intruder! Sound the alarm!'], gd_what: ['guard2', 'Что это было?', 'What was that?'], gd_rat: ['guard2', 'Опять крысы.', 'Rats again.'], gd_alarm2: ['guard2', 'Стоять! Тревога!', 'Freeze! Alarm! Alarm!'], gd_no: ['guard1', 'Сюда нельзя. Вернитесь к гостям.', 'You can’t be back here. Return to the others, please.'], gd_no2: ['guard2', 'Эй! Служебное помещение!', 'Hey! Staff only!'], gd_run: ['guard2', 'Не бегать!', 'No running!'],
  q_critic: ['critic', 'Скажите, что вы чувствуете, глядя на это полотно?', 'Tell me, what do you feel when you look at this canvas?'], a_critic: ['critic', 'Гениально! Наконец-то хоть кто-то понимает!', 'Genius! Finally, somebody understands!'], q_serg: ['guard2', 'Кого ведёшь? Фамилия задержанного?', 'Who’ve you got there? Prisoner’s name?'], a_serg: ['guard2', 'Опять этот Доу. Веди в камеру. Коробку с его делом возьмёшь в хранилище.', 'Doe again. Put him in a cell. His box is in evidence.'], q_disp: ['guard1', 'Новенькие? Пароль дня?', 'New guys, huh? What’s the password today?'], a_disp: ['guard1', 'Верно. Ключи на доске, машина в гараже. Не опаздывайте.', 'That’s right. Keys on the board, truck’s in the garage. Don’t be late.'], q_crowe: ['crowe', 'Любезный, какого года это вино?', 'Waiter. What year is this wine?'], a_crowe: ['crowe', 'Семьдесят восьмой. Наконец-то приличный официант.', 'Seventy-eight. At last, a competent waiter.'], q_chief: ['drake', 'Проверка сигнализации? Мне никто не звонил.', 'An alarm test? Nobody called me.'], a_chief: ['drake', 'Внезапная… Терпеть не могу внезапные. Проходите.', 'A surprise test. I hate surprises. Go ahead.'],
  c_sign: ['guard2', 'Распишись здесь. И здесь. И верни ручку.', 'Sign here. And here. And give me back my pen.'], d_boss: ['drake', 'Вальдес! Дальше ты не пройдёшь!', 'Valdez! This is as far as you go!'],
};
export const WHO = { ines: 'Инес', otto: 'Отто', spark: 'Искра', neon: 'Мисс Неон', tony: 'Тони Шустрый', bruno: 'Бруно', chico: 'Чико', rico: 'Рико', lola: 'Лола Монтана', burke: 'Капитан Бёрк', crowe: 'Магнус Кроу', drake: 'Дрейк', guard1: 'Охранник', guard2: 'Охранник', critic: 'Критик' };
export const WHO_COL = { ines: '#ff9a5a', otto: '#d9c08a', spark: '#c08aff', neon: '#4ae8dc', tony: '#c08aff', bruno: '#8ad08a', chico: '#ffc24a', rico: '#3fd0c0', lola: '#ff5fb4', burke: '#7ab4ff', crowe: '#e8e8f0', drake: '#ff6a5a', guard1: '#b8c4d0', guard2: '#b8c4d0', critic: '#e0b0ff' };
