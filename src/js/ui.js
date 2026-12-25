// Интерфейс: загрузка, меню, HUD (как на концепте «Мост через залив»: деньги, звёзды, здоровье, радар, спидометр),
// пауза с картой города, настройки, оружейная, реплики сюжета, сенсорное управление.
import { WEAPONS, WORDER, ARMOR_PRICE, iconCanvas } from './combat.js';
import { MISSIONS } from './missions.js';
import { ACTS, keyLabel } from './keys.js';
import { CAM_MODES, CAM_NAMES } from './config.js';
import { LANG, LANGS, loc } from './lang.js';
import { CREW, ROLE, AP, INES_CUT, HEIST } from './heist.js';

const $ = (h) => { const d = document.createElement('div'); d.innerHTML = h.trim(); return d.firstElementChild; };
export const fmt$ = n => '$' + Math.round(n).toLocaleString(loc()).replace(/[  ]/g, ' ');
const CUP = '<svg viewBox="0 0 24 24"><path d="M6 3h12v2h3v3a4 4 0 0 1-4 4h-.4A5 5 0 0 1 13 14.9V18h3v3H8v-3h3v-3.1A5 5 0 0 1 7.4 12H7a4 4 0 0 1-4-4V5h3zm0 4H5v1a2 2 0 0 0 1 1.7zm12 0v2.7A2 2 0 0 0 19 8V7z" fill="currentColor"/></svg>';
const STAR = '<svg viewBox="0 0 24 24"><path d="M12 1.8l3.1 6.6 7.1.9-5.2 5 1.3 7.1L12 17.9l-6.3 3.5 1.3-7.1-5.2-5 7.1-.9z"/></svg>';
const LOGO = '<span class="lg-palm">Palm</span><span class="lg-rush">RUSH</span>';
// советы на экране загрузки (этап 1)
export const LOAD_TIPS = ['Вид камеры меняется клавишей C или кнопкой с камерой у паузы', 'Без свидетелей нет розыска: стреляйте, когда никто не смотрит',
  'Покраска снимает розыск — и стоит всего $120', 'За каждого розового фламинго — $200, за всех шестьдесят — ещё $10 000',
  'Под мостом на катере полиция теряет вас из виду', 'Свои заведения копят выручку, пока вы гуляете по городу',
  'Трамплины: за трюк — $500, а «Повтор прыжка» покажет его ещё раз в замедлении', 'Сорвалось дело — сразу после провала можно «Повторить дело»',
  'Сменить машину без свидетелей — верный способ уйти от погони', 'В отеле «Солана» игра сохраняется, а здоровье восстанавливается'];

// портреты и виды на доске налётов — один лист 4 × 3 (этап 30): пять мест, Инес, шестеро из команды
const HB = ['h1', 'h2', 'h3', 'h4', 'h5', 'ines', 'spark', 'otto', 'neon', 'tony', 'bruno', 'chico'], hbPos = (id, wide) => { const i = Math.max(0, HB.indexOf(id)), r = Math.floor(i / 4); return `background-position:${(i % 4) * 100 / 3}% ${wide ? [7.4, 50, 92.6][r] : r * 50}%`; }; /* wide — кадр 3 : 2 из квадратной клетки */

export class UI {
  constructor(root, H) {
    this.root = root; this.H = H; this.toasts = []; this.hs = 1; this.touch = false; this.state = 'load'; this.money = -1; this.moneyShown = 0; this.zoneT = 0;
    root.innerHTML = '';
    root.append(
      $(`<div id="s-load" class="scr on"><div class="ld-bg"></div><div class="logo big">${LOGO}</div><div class="sub">Неон-Бэй · 1986</div><div class="bar"><i id="ld-bar"></i></div><div id="ld-tip"></div><div id="ld-text">Заводим мотор…</div></div>`),
      $(`<div id="s-menu" class="scr"><div class="m-box"><div class="logo big">${LOGO}</div><div class="sub">Неон-Бэй · 1986</div>
        <div class="m-btns"><button class="btn pri" id="m-cont" data-a="cont">Продолжить</button><button class="btn pri" id="m-play" data-a="new">Новая игра</button><button class="btn" data-a="help">Управление</button><button class="btn" data-a="settings">Настройки</button></div>
        <div class="m-foot">Угоняй. Грабь. Уходи от погони.</div></div><div class="m-share"><claude-share></claude-share></div><button class="m-lang" data-a="lang">${LANG === 'en' ? 'Русский' : 'English'}</button></div>`),
      $(`<div id="hud" class="off">
        <div class="h-logo logo">${LOGO}</div>
        <div class="h-stat"><div class="money" id="h-money">$0</div><div class="stars" id="h-stars">${STAR.repeat(5)}</div>
          <div class="barrow"><svg class="ic" viewBox="0 0 24 24"><path d="M12 21C1 13 4 4 12 9c8-5 11 4 0 12z"/></svg><div class="segs" id="h-hp"><i></i></div></div>
          <div class="barrow ar" id="h-arrow"><svg class="ic" viewBox="0 0 24 24"><path d="M12 2l8 3v6c0 5-3.5 9-8 11-4.5-2-8-6-8-11V5z"/></svg><div class="segs" id="h-ar"><i></i></div></div>
          <div class="wp" id="h-wp"><canvas id="h-wpi" width="64" height="64"></canvas><b id="h-wpn">Кулаки</b><span id="h-ammo"></span></div></div>
        <div class="h-obj" id="h-obj"><span id="h-objt"></span><span class="h-goal" id="h-goal"></span></div><div class="h-timer" id="h-timer"></div><div class="h-count" id="h-count"></div>
        <div class="toasts" id="toasts"></div>
        <button class="rp-offer hide" id="rt-offer" data-a="retry"><svg viewBox="0 0 24 24"><path d="M12 4a8 8 0 1 1-7.4 5H2l3.5-4L9 9H6.7A6 6 0 1 0 12 6z" fill="currentColor"/></svg>Повторить дело<i class="key">T</i></button>
        <button class="rp-offer hide" id="rp-offer" data-a="replay"><svg viewBox="0 0 24 24"><path d="M7 5l12 7-12 7z" fill="currentColor"/></svg>Повтор прыжка<i class="key">V</i></button>
        <div class="h-zone" id="h-zone"></div>
        <div class="h-radar"><canvas id="minimap"></canvas><div class="h-clock" id="h-clock">19:00</div></div>
        <div class="h-place" id="h-place"></div>
        <div class="h-speed" id="h-speed"><b id="h-kmh">0</b><span>км/ч</span></div>
        <div class="h-prog" id="h-prog"><span id="h-progt"></span><div><i id="h-progb"></i></div></div>
        <div class="h-prompt" id="hint"></div><div class="bubble" id="bubble"></div>
        <div class="eye" id="eye"><svg viewBox="0 0 48 28"><path d="M2 14C9 4 16 1 24 1s15 3 22 13c-7 10-14 13-22 13S9 24 2 14z" fill="rgba(20,8,28,.85)" stroke="currentColor" stroke-width="2.4"/><circle cx="24" cy="14" r="8" fill="currentColor"/><circle cx="24" cy="14" r="3.6" fill="#140820"/></svg><i><b id="eye-b"></b></i><span id="eye-t"></span></div>
        <div class="askbox" id="askbox"><b id="ask-who"></b><p id="ask-q"></p><div id="ask-a"></div><i><u id="ask-t"></u></i></div>
        <button class="pausebtn" data-a="pause" aria-label="Пауза"><i></i><i></i></button>
        <div class="benchbox" id="benchbox"><b>Проверка скорости</b><span id="bb-v"></span><em>около 50 с, ничего не нажимайте</em><button class="btn" data-a="benchstop">Отмена</button></div>
        <div class="xhair" id="xhair"><i></i><s></s></div><div class="scope" id="scope"><i></i><s></s><u></u></div><div class="wheel" id="wheel"></div><div class="call" id="call"><i>Звонок</i><b id="call-who"></b><span id="call-text"></span></div><div class="lockhint" id="lockhint">Щёлкните по игре — камера пойдёт за мышью</div>
        <button class="cambtn" id="cambtn" data-a="cam" aria-label="Вид камеры" title="Вид камеры"><svg viewBox="0 0 24 24"><path d="M4 7h3l2-2.5h6L17 7h3a1.5 1.5 0 0 1 1.5 1.5v9A1.5 1.5 0 0 1 20 19H4a1.5 1.5 0 0 1-1.5-1.5v-9A1.5 1.5 0 0 1 4 7z" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="13" r="3.6" fill="none" stroke="currentColor" stroke-width="2"/></svg></button>
        <div id="touch"><div id="stickzone"></div><div id="stickbase" class="rest"><div id="stickknob"></div></div>
          <div class="tbs"><button id="tb-fire" class="tb big">Огонь</button><button id="tb-enter" class="tb">Сесть</button><button id="tb-use" class="tb">Дело</button><button id="tb-wpn" class="tb sm">Оружие</button>
          <button id="tb-brake" class="tb car">Тормоз</button><button id="tb-hand" class="tb car sm">Ручник</button><button id="tb-horn" class="tb car sm">Сигнал</button><button id="tb-dodge" class="tb sm">Перекат</button><button id="tb-cover" class="tb sm">Укрытие</button><button id="tb-jump" class="tb sm">Прыжок</button><button id="tb-throw" class="tb sm">Бросок</button></div></div>
      </div>`),
      $(`<div id="s-pause" class="scr dim"><div class="panel wide"><h2>Пауза</h2><div class="p-cols"><div class="p-map"><canvas id="bigmap" width="800" height="700"></canvas><div class="legend" id="legend"></div><div class="map-tip" id="map-tip"></div></div>
        <div class="p-side"><div class="p-stats" id="p-stats"></div><button class="btn pri" data-a="resume">Продолжить</button><button class="btn hide" id="p-habort" data-a="habort">Бросить налёт</button><div class="p-row"><button class="btn" data-a="stats">Итоги</button><button class="btn" data-a="photo">Фото</button></div><button class="btn" data-a="settings">Настройки</button><button class="btn" data-a="help">Управление</button><button class="btn" data-a="menu">В главное меню</button></div></div></div></div>`),
      $(`<div id="s-stats" class="scr dim"><div class="panel wide sx"><div class="sx-h"><h2>Итоги</h2><div class="sx-pct"><b id="sx-pct">0 %</b><span>игры пройдено</span></div></div>
        <div class="sx-cols"><div class="sx-col"><h3>Прогресс</h3><div class="sx-rows" id="sx-rows"></div><h3>Цифры</h3><div class="sx-nums" id="sx-nums"></div></div>
        <div class="sx-col"><h3>Награды <span id="sx-achn"></span></h3><div class="sx-ach" id="sx-ach"></div></div></div><button class="btn pri" data-a="statsback">Назад</button></div></div>`),
      $(`<div id="s-bench" class="scr dim"><div class="panel"><h2>Проверка скорости</h2><p class="bn-p">Пришлите эту строку в чат: по ней видно, как игра идёт на вашем устройстве в каждом виде камеры.</p><textarea id="bench-line" readonly spellcheck="false"></textarea><div class="xf-btns"><button class="btn pri" data-a="benchcopy">Скопировать</button><button class="btn" id="bench-share" data-a="benchshare">Поделиться</button><button class="btn" data-a="benchclose">Закрыть</button></div><div class="xf-msg" id="bench-msg"></div></div></div>`),
      $(`<div id="s-set" class="scr dim"><div class="panel"><h2>Настройки</h2><div class="set" id="set-body"></div><button class="btn pri" data-a="back">Готово</button></div></div>`),
      $(`<div id="s-photo" class="scr"><div class="ph-top"><button class="ph-back" data-a="photoExit" aria-label="Назад"><svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg></button><b>Фоторежим</b><span class="ph-hint" id="ph-hint"></span></div>
        <div class="ph-bar"><button class="ph-chip" data-a="photoFilter" id="ph-f"></button><button class="ph-shutter" data-a="photoShot" aria-label="Снять"><i></i></button><button class="ph-chip" data-a="photoTime" id="ph-t"></button></div>
        <div class="ph-prev hide" id="ph-prev"><img id="ph-img" alt="Снимок"><div class="ph-act"><a class="btn pri" id="ph-save" download="palm-rush.png">Сохранить</a><button class="btn hide" data-a="photoShare" id="ph-share">Поделиться</button><button class="btn" data-a="photoBack">Ещё снимок</button></div></div></div>`),
      $(`<div id="s-keys" class="scr dim"><div class="panel wide"><h2>Клавиши</h2><div class="keys" id="keys-body"></div><div class="k-msg" id="k-msg"></div><div class="k-btns"><button class="btn" data-a="kreset">Как было</button><button class="btn pri" data-a="kback">Готово</button></div></div></div>`),
      $(`<div id="s-help" class="scr dim"><div class="panel"><h2>Управление</h2><div class="help" id="help-body"></div><button class="btn pri" data-a="helpok">Понятно</button></div></div>`),
      $(`<div id="s-shop" class="scr dim"><div class="panel"><h2 id="shop-t">Оружейная</h2><div class="shop-money" id="shop-money"></div><div class="shop" id="shop-body"></div><button class="btn pri" data-a="shopclose">Уйти</button></div></div>`),
      $(`<div id="s-arcade" class="scr dim"><div class="arc"><div class="arc-top">ПЕЛИКАН</div><canvas id="arc-cv" width="160" height="120"></canvas><div class="arc-note" id="arc-note"></div><div class="arc-b"><button class="btn pri" data-a="arctap">Прыжок</button><button class="btn" data-a="arcclose">Уйти</button></div></div></div>`), // игровой автомат (этап 29)
      $(`<div id="s-garage" class="scr"><div class="gpanel" id="garage-body"></div></div>`),
      $(`<div id="s-style" class="scr"><div class="gpanel" id="style-body"></div></div>`), // бутик (этап 19)
      $(`<div id="s-story" class="scr"><div class="story"><div class="st-sub" id="st-sub"></div><div class="st-who" id="st-who"></div><div class="st-text" id="st-text"></div><div class="st-btns"><button class="btn" data-a="storyno">Позже</button><button class="btn pri" data-a="storyok">За дело</button></div></div></div>`),
      $(`<div id="s-scene" class="scr" data-a="scenenext"><div class="sc-bar t"></div><div class="sc-bar b"></div><div class="sc-box"><b id="sc-who"></b><p id="sc-text"></p></div><div class="sc-btns"><span id="sc-n"></span><button class="btn" data-a="sceneskip">Пропустить</button><button class="btn pri" data-a="scenenext">Дальше</button></div></div>`), // сцена с речью (этап 30)
      $(`<div id="s-board" class="scr dim"><div class="panel wide hb" id="board-body"></div></div>`), // доска налётов (этап 30)
      $(`<div id="s-loot" class="scr dim"><div class="panel hl" id="loot-body"></div></div>`), // делёж (этап 30)
      $(`<div id="s-pass" class="scr"><div class="pass"><div class="ps-top" id="ps-top">Дело сделано</div><div class="ps-title" id="ps-title"></div><div class="ps-sum" id="ps-sum"></div><div class="ps-text" id="ps-text"></div><button class="btn pri" data-a="passok">Дальше</button></div></div>`),
      $(`<div id="s-comic" class="scr" data-a="comicnext"><div class="cm"><div class="cm-title" id="cm-title"></div><div class="cm-frame" id="cm-frame"><img id="cm-img" alt="" draggable="false"><div class="cm-cap" id="cm-cap"></div></div><div class="cm-hint" id="cm-hint">Коснитесь — дальше</div></div></div>`),
      $(`<div id="s-replay" class="scr"><div class="rp-bar t"></div><div class="rp-bar b"></div><div class="rp-tag"><i></i>ПОВТОР</div><button class="rp-x" data-a="replayexit">Выйти<span class="kb"> · Esc</span></button></div>`),
      $(`<div id="s-dead" class="scr"><div class="dead" id="dead-box"><b id="dead-title">ПОТРАЧЕНО</b><span id="dead-sub"></span></div></div>`),
      $(`<div id="fade"></div>`),
    );
    root.addEventListener('click', (e) => { const b = e.target.closest('[data-a]'); if (!b) return; const a = b.dataset.a; if (this.H[a]) this.H[a](b.dataset); });
    root.addEventListener('input', (e) => { const b = e.target.closest('[data-opt]'); if (b && this.H.opt) this.H.opt(b.dataset.opt, b.type === 'checkbox' ? b.checked : b.value); });
    this.stars = [...this.el('h-stars').children];
    this.fitHud(); addEventListener('resize', () => this.fitHud());
    { const b = document.getElementById('boot'); if (b) b.remove(); } this.tips(); // экран загрузки из index.html больше не нужен: дальше — свой, с советами
  }
  el(id) { return document.getElementById(id); }
  fitHud() { const w = innerWidth, h = innerHeight, s = Math.max(0.62, Math.min(1.25, Math.min(w / 1280, h / 720) * (this.touch ? 1.08 : 1))); this.hs = s; this.root.style.setProperty('--hs', s.toFixed(3)); this.root.classList.toggle('port', h > w); }
  show(name) {
    this.state = name; if (this.H.onShow) this.H.onShow(name);
    for (const s of this.root.querySelectorAll('.scr')) s.classList.toggle('on', s.id === 's-' + name);
    this.el('hud').classList.toggle('off', !(name === 'play' || name === 'pause' || name === 'story' || name === 'pass' || name === 'dead' || name === 'shop' || name === 'arcade' || name === 'comic' || name === 'scene'));
    this.el('hud').classList.toggle('quiet', name !== 'play'); this.el('hud').classList.toggle('paused', name === 'pause');
  }
  // проверка скорости (этап 1): окно поверх игры, ход проверки и итог
  benchShow(on) { this.root.classList.toggle('bench', on); }
  benchTick(view, i, n, left) { const k = `${view} · ${i} из ${n} · ${left} с`; if (this._bk !== k) { this._bk = k; this.el('bb-v').textContent = k; } }
  benchResult(line) { this.el('bench-line').value = line; this.el('bench-msg').textContent = ''; this.el('bench-share').classList.toggle('hide', !(typeof navigator !== 'undefined' && navigator.share)); this.show('bench'); }
  benchMsg(t) { this.el('bench-msg').textContent = t; }
  benchSelect() { const t = this.el('bench-line'); t.focus(); t.select(); }
  // советы на экране загрузки (этап 1) — по одному, сменяются каждые 4 с, пока игра грузится
  tips() { const T = LOAD_TIPS; let i = Math.floor(Math.random() * T.length); const set = () => { const el = this.el('ld-tip'); if (el) el.textContent = T[i++ % T.length]; }; set(); this._tipT = setInterval(() => { if (this.state !== 'load') { clearInterval(this._tipT); return; } set(); }, 4000); }
  loading(k, text) { this.el('ld-bar').style.width = Math.round(k * 100) + '%'; if (text) this.el('ld-text').textContent = text; }
  menu(hasSave) { this.el('m-cont').style.display = hasSave ? '' : 'none'; this.el('m-play').classList.toggle('pri', !hasSave); this.show('menu'); }
  setTouch(on) { this.touch = on; this.root.classList.toggle('touch', on); this.fitHud(); }
  // свои клавиши (этап 11.2): подписи клавиш на кнопках повтора; экран «Клавиши» (wait — действие, для которого ждём клавишу)
  setKeys(map) { this.km = map; const q = (sel, id) => { const e = this.root.querySelector(sel); if (e) e.textContent = keyLabel(map[id]); }; q('#rt-offer .key', 'retry'); q('#rp-offer .key', 'replay'); }
  keys(map, wait, msg, bad) {
    this.el('keys-body').innerHTML = ACTS.map(([id, name]) => `<div class="kr${wait === id ? ' wait' : ''}"><span>${name}</span><button class="kbtn" data-a="kset" data-k="${id}">${wait === id ? 'Нажмите клавишу…' : keyLabel(map[id])}</button></div>`).join('');
    const m = this.el('k-msg'); m.className = 'k-msg' + (bad ? ' bad' : ''); m.textContent = msg || 'Щёлкните по клавише и нажмите новую; Esc — отмена. Запасные: стрелки — идти и руль, Enter — сесть, Esc — пауза.';
    if (this.state !== 'keys') this.show('keys');
  }
  // вид камеры (этап 13): подпись кнопки на телефоне
  // прицел от третьего лица (этап 13.2): p — точка цели после project() (−1…1) или null — в середине экрана
  xhair(p, kick = 0, over = false) { const el = this.$xh || (this.$xh = this.el('xhair')), sc = 1 + Math.min(0.6, kick * 6);
    const k = (p ? `translate(${(p.x * 0.5 * innerWidth).toFixed(1)}px,${(-p.y * 0.5 * innerHeight).toFixed(1)}px)` : '') + (sc > 1.01 ? ` scale(${sc.toFixed(2)})` : '');
    if (el._k !== k) { el._k = k; el.style.transform = k; } el.classList.toggle('lock', !!p); el.classList.toggle('over', !p && over); }
  // отметка попадания у прицела (этап 14): белый крестик, в голову — золотой, насмерть — красный
  // колесо оружия (этап 14.3; с этапа 25 — девять мест): по кругу (сверху по часовой — как WORDER), sel — выбранное; нет оружия — бледное
  wheel(on, S = null, sel = -1) {
    const el = this.$wh || (this.$wh = this.el('wheel')); el.classList.toggle('on', !!on); if (!on || !S) return;
    if (!this._whIcons) this._whIcons = WORDER.map(id => { if (id !== 'fist') return iconCanvas(id, 96).toDataURL(); const c = document.createElement('canvas'); c.width = c.height = 96; const g = c.getContext('2d'); g.scale(1.5, 1.5); g.fillStyle = '#ff8a3c'; g.beginPath(); g.arc(32, 32, 27, 0, 7); g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 3.5; g.beginPath(); g.arc(32, 32, 25.5, 0, 7); g.stroke(); g.fillStyle = '#2a1a22'; g.beginPath(); g.roundRect(18, 22, 28, 24, 7); g.fill(); g.fillRect(18, 18, 6, 12); g.fillRect(25, 16, 6, 12); g.fillRect(32, 16, 6, 12); g.fillRect(39, 18, 6, 12); return c.toDataURL(); });
    const have = id => id === 'fist' || (S.guns[id] && (WEAPONS[id].melee || S.ammo[id] > 0)), cur = WORDER[sel];
    el.innerHTML = WORDER.map((id, i) => `<div class="wh-s${i === sel ? ' sel' : ''}${have(id) ? '' : ' no'}" style="--a:${i * 360 / WORDER.length}deg"><img src="${this._whIcons[i]}" alt=""><em>${WEAPONS[id].melee || !have(id) ? '' : S.ammo[id] || 0}</em></div>`).join('')
      + `<div class="wh-c"><b>${cur ? WEAPONS[cur].name : ''}</b><span>${cur && !have(cur) ? '—' : cur && !WEAPONS[cur].melee ? S.ammo[cur] || 0 : ''}</span></div>`;
  }
  // звонок в дороге (этап 17): кто звонит и что говорит; гаснет сам через sec секунд
  phone(who, text, col, sec = 7) {
    const el = this.el('call'), w = this.el('call-who'); w.textContent = who; w.style.color = col || ''; this.el('call-text').textContent = text;
    el.classList.remove('on'); void el.offsetWidth; el.classList.add('on'); clearTimeout(this._callT); this._callT = setTimeout(() => el.classList.remove('on'), sec * 1000);
  }
  hitMark(kind) { const el = this.$xh || (this.$xh = this.el('xhair')); el.classList.remove('hm-hit', 'hm-head', 'hm-kill'); void el.offsetWidth; el.classList.add('hm-' + kind); clearTimeout(this._hmT); this._hmT = setTimeout(() => el.classList.remove('hm-' + kind), 320); }
  camLabel(mode) { const b = this.el('cambtn'); if (b) b.title = `Вид камеры: ${CAM_NAMES[mode] || CAM_NAMES.iso}`; }
  // фоторежим (этап 11.2): подписи фильтра и времени, снимок, подсказка
  photoLabels(f, t) { this.el('ph-f').textContent = 'Фильтр: ' + f; this.el('ph-t').textContent = 'Время: ' + t; }
  photoPreview(url, share) { this.el('ph-img').src = url; this.el('ph-save').href = url; this.el('ph-share').classList.toggle('hide', !share); this.el('ph-prev').classList.remove('hide'); }
  photoHide() { this.el('ph-prev').classList.add('hide'); }
  photoHint(L) { this.el('ph-hint').textContent = this.touch ? 'тяните — повернуть, двумя пальцами — ближе и дальше' : `тяните мышью или ${L('left')} ${L('right')} ${L('up')} ${L('down')} — повернуть, колесо — ближе и дальше, Esc — выйти`; }
  // кнопки на телефоне (этап 11.2): размер, видимость, для левой руки
  applyPad(tb) { tb = tb || {}; const k = Math.max(0.8, Math.min(1.3, +tb.k || 1)), a = Math.max(0.35, Math.min(1, +tb.a || 1)); this.root.style.setProperty('--tbk', k); this.root.style.setProperty('--tba', a); this.root.classList.toggle('lefty', !!tb.left); this.padK = k; }
  // ---- HUD ----
  setMoney(n, instant) { this.money = n; if (instant) { this.moneyShown = n; this.el('h-money').textContent = fmt$(n); } }
  setStars(n, searchK = 0, t = 0) { const blink = searchK > 0 && Math.sin(t * 9) > 0; this.stars.forEach((s, i) => { s.classList.toggle('on', i < n && !blink); s.classList.toggle('dim', i < n && blink); }); this.el('h-stars').classList.toggle('hot', n > 0); }
  setHealth(h, a) { this.el('h-hp').firstElementChild.style.width = Math.max(0, Math.min(100, h)) + '%'; this.el('h-hp').classList.toggle('low', h < 30); this.el('h-arrow').style.display = a > 0 ? '' : 'none'; this.el('h-ar').firstElementChild.style.width = Math.max(0, Math.min(100, a)) + '%'; }
  setWeapon(id, ammo) {
    if (this._w !== id) { this._w = id; const c = this.el('h-wpi'), g = c.getContext('2d'); g.clearRect(0, 0, 64, 64); if (id !== 'fist') g.drawImage(iconCanvas(id, 64), 0, 0); else { g.drawImage(iconCanvas('bat', 64), 0, 0); g.clearRect(0, 0, 64, 64); g.fillStyle = '#ff8a3c'; g.beginPath(); g.arc(32, 32, 27, 0, 7); g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 3.5; g.beginPath(); g.arc(32, 32, 25.5, 0, 7); g.stroke(); g.fillStyle = '#2a1a22'; g.beginPath(); g.roundRect(18, 22, 28, 24, 7); g.fill(); g.fillRect(18, 18, 6, 12); g.fillRect(25, 16, 6, 12); g.fillRect(32, 16, 6, 12); g.fillRect(39, 18, 6, 12); } this.el('h-wpn').textContent = WEAPONS[id].name; }
    const W = WEAPONS[id], m = W.mag && this.magOf ? this.magOf(id) : null; this.el('h-ammo').innerHTML = W.melee ? '' : m === null ? String(ammo) : `${m}<small>/${Math.max(0, ammo - m)}</small>`; this.el('h-ammo').classList.toggle('low', m !== null && m <= Math.ceil(W.mag * 0.2)); // в магазине / в запасе (этап 25)
  }
  // перезарядка (этап 25): кольцо вокруг оружия; k — доля времени, null — не перезаряжает
  reload(k) { const e = this.el('h-wpi').parentNode, v = k === null ? null : Math.round(k * 50) / 50; if (this._rl === v) return; this._rl = v; e.classList.toggle('rel', v !== null); if (v !== null) e.style.setProperty('--rk', v); }
  scope(on) { if (this._sc === on) return; this._sc = on; this.root.classList.toggle('scoped', !!on); }
  setSpeed(kmh) { const e = this.el('h-speed'); e.classList.toggle('on', kmh != null); if (kmh != null) this.el('h-kmh').textContent = Math.round(kmh); }
  setClock(min) { const h = Math.floor(min / 60) % 24, m = Math.floor(min % 60); this.el('h-clock').textContent = String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0'); }
  zone(name) { const e = this.el('h-zone'); e.textContent = name; e.classList.remove('show'); void e.offsetWidth; e.classList.add('show'); }
  place(text) { const e = this.el('h-place'); if (this._pl !== text) { this._pl = text; e.textContent = text || ''; } }
  // реплика над головой прохожего (этап 29): (x, y) — точка на экране, k — насколько видно; null — убрать
  bubble(text, x = 0, y = 0, k = 1) { const e = this.el('bubble'); if (!text) { if (this._bb) { this._bb = null; e.classList.remove('on'); } return; } if (this._bb !== text) { this._bb = text; e.textContent = text; e.classList.add('on'); } const W = innerWidth, m = Math.min(130, W * 0.3); e.style.transform = `translate(${Math.round(Math.max(m, Math.min(W - m, x)))}px,${Math.round(Math.max(90, y))}px) translate(-50%,-100%)`; e.style.opacity = Math.min(1, 0.35 + k * 1.2).toFixed(2); }
  // ---- большие налёты (этап 30) ----
  // видит ли охрана: глаз и шкала; null — убрать
  eye(w) {
    const e = this.$eye || (this.$eye = this.el('eye')); if (!w) { if (this._ey) { this._ey = null; e.classList.remove('on'); } return; } const k = Math.min(1, w.max || 0), n = Math.round(k * 25), st = k > 0.6 ? 'hot' : k > 0.02 ? 'warm' : w.outfit ? 'mask' : 'calm', key = st + n; if (this._ey === key) return; this._ey = key; e.className = 'eye on ' + st; this.el('eye-b').style.width = n * 4 + '%'; this.el('eye-t').textContent = st === 'calm' ? 'Вас не видят' : st === 'mask' ? 'Вы свой' : st === 'warm' ? 'Вас заметили' : 'Сейчас поднимут тревогу';
  }
  ask(A, col, sel = false) {
    const e = this.el('askbox'); e.classList.toggle('on', !!A); if (!A) return; if (!sel) { const w = this.el('ask-who'); w.textContent = A.A.who; w.style.color = col || ''; this.el('ask-q').textContent = '«' + A.A.q + '»'; this.el('ask-a').innerHTML = A.o.map((o, i) => `<button data-a="askpick" data-i="${i}"><em>${i + 1}</em><span>${o.t}</span></button>`).join(''); } [...this.el('ask-a').children].forEach((b, i) => b.classList.toggle('sel', i === A.sel));
  }
  askTime(k) { this.el('ask-t').style.width = Math.round(k * 100) + '%'; }
  scene(who, text, col, n) { const w = this.el('sc-who'); w.textContent = who; w.style.color = col || ''; this.el('sc-text').textContent = text; this.el('sc-n').textContent = n || ''; }
  board(hs) {
    const L = hs.boardData(), s = hs.sel, q = L.find(o => o.H.id === s.id), H = q.H, C = q.cur, sh = hs.shares(s.crew), got = q.done ? Object.keys(q.done).length : 0;
    const pol = L.map((o, i) => `<button class="hb-p${o.H.id === s.id ? ' on' : ''}${o.lock ? ' lock' : ''}${o.done ? ' done' : ''}" style="--r:${[-2.2, 1.4, -1, 2, -1.6][i]}deg" data-a="hpick" data-k="id" data-v="${o.H.id}"><i style="${hbPos(o.H.id, true)}"></i><b>${o.H.title}</b>${o.lock ? '<u>Закрыто</u>' : o.cur ? '<u class="go">В работе</u>' : o.done ? '<u class="ok">Сделано</u>' : ''}</button>`).join('');
    const ap = Object.entries(AP).map(([k, a]) => `<button class="hb-a${s.ap === k ? ' on' : ''}" data-a="hpick" data-k="ap" data-v="${k}"><b>${a.name}</b><span>${H.how[k]}</span><em>${q.done && q.done[k] ? 'уже так делали' : a.note}</em></button>`).join('');
    const crew = Object.entries(CREW).map(([r, T]) => `<div class="hb-r"><h4>${ROLE[r]}</h4><div>${Object.entries(T).map(([id, m]) => `<button class="hb-c${s.crew[r] === id ? ' on' : ''}" data-a="hpick" data-k="${r}" data-v="${id}"><i style="${hbPos(id)}"></i><div><b>${m.name}</b><em>доля ${m.cut} %</em><span>${m.skill}</span></div></button>`).join('')}</div></div>`).join('');
    const prep = ['scout', s.ap].map(k => { const ok = C && (k === 'scout' || C.ap === s.ap) && C.prep[k]; return `<li class="${ok ? 'ok' : ''}">${H.prep[k].title}</li>`; }).join(''), same = C && C.ap === s.ap, pay = Math.round(H.prize.val * (q.done ? HEIST.again : 1) * sh.me / 1000) * 10;
    this.el('board-body').innerHTML = `<div class="hb-h"><h2>Доска налётов</h2><span>${q.n} из ${L.length} сделано</span><button class="btn sm" data-a="hclose">Закрыть</button></div><div class="hb-ps">${pol}</div>
      <div class="hb-b"><div class="hb-l"><h3>${H.title}</h3><div class="hb-pl">${H.place}</div><p>${H.about}</p><div class="hb-as">${ap}</div></div>
      <div class="hb-m"><div class="hb-crew">${crew}</div></div></div>
      <div class="hb-f"><ul>${prep}</ul><div class="hb-s"><span>Ваша доля</span><b>${sh.me} %</b><em>Инес ${INES_CUT} %, команда ${sh.all - INES_CUT} %</em></div><div class="hb-s"><span>Вам не меньше</span><b>${fmt$(pay)}</b><em>${q.best ? `лучший раз: ${fmt$(q.best)}` : 'и всё, что влезет в сумку'}</em></div>
      <div class="hb-go">${C ? '<button class="btn" data-a="hdrop">Отложить дело</button>' : ''}<button class="btn pri" data-a="htake" ${q.lock || q.cool ? 'disabled' : ''}>${q.lock ? q.lock : q.cool ? 'Место ещё гудит' : same ? 'Обновить команду' : got ? 'Взяться снова' : 'Взяться за дело'}</button></div></div>`; if (this.state !== 'board') this.show('board');
  }
  loot(r, done) {
    this._loot = done; const row = (n, v, c = '') => `<div class="${c}"><span>${n}</span><b>${v < 0 ? '−' : ''}${fmt$(Math.abs(v))}</b></div>`; this.el('loot-body').innerHTML = `<div class="ps-top">${AP[r.ap].name}</div><h2>${r.H.title}</h2><div class="hl-rows">${r.rows.filter(q => q[1]).map(q => row(q[0], q[1])).join('')}${row('Всего', r.total, 'sum')}${r.team.map(t => row(`${t[0]}: ${t[1]} %`, t[2], 'cut')).join('')}${row('Ваша доля', r.me, 'me')}</div><button class="btn pri" data-a="lootok">Забрать</button>`; this.show('loot');
  }
  prompt(text) { const e = this.el('hint'); if (this._pr !== text) { this._pr = text; e.textContent = text || ''; e.classList.toggle('on', !!text); } }
  progress(label, k) { const e = this.el('h-prog'); e.classList.toggle('on', label != null); if (label != null) { this.el('h-progt').textContent = label; this.el('h-progb').style.width = Math.round(Math.max(0, Math.min(1, k)) * 100) + '%'; } }
  objective(text, flash) { const e = this.el('h-obj'); this.el('h-objt').textContent = text || ''; e.classList.toggle('on', !!text); if (flash && text) { e.classList.remove('flash'); void e.offsetWidth; e.classList.add('flash'); } }
  // строка хода дела второй строкой задания (этап 10): место в гонке, сколько врагов осталось, расстояние до фургона; null — убрать
  goal(text) { const e = this.el('h-goal'); if (this._goal !== text) { this._goal = text; e.textContent = text || ''; e.classList.toggle('on', !!text); } }
  timer(sec) { const e = this.el('h-timer'); e.classList.toggle('on', sec != null); if (sec != null) { const s = Math.ceil(sec); e.textContent = Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); e.classList.toggle('low', sec < 20); } }
  toast(text, sec = 2.6, kind = '') {
    if (this.toasts.some(t => t.text === text)) return;
    const el = $(`<div class="toast ${kind}"></div>`); el.textContent = text; this.el('toasts').append(el);
    this.toasts.push({ el, text, t: sec }); while (this.toasts.length > 3) { const o = this.toasts.shift(); o.el.remove(); }
    requestAnimationFrame(() => el.classList.add('on'));
  }
  // всплывающая сумма у героя (деньги, урон)
  pop(text, x, y, kind = '') { const el = $(`<div class="pop ${kind}"></div>`); el.textContent = text; el.style.left = x + 'px'; el.style.top = y + 'px'; this.el('hud').append(el); setTimeout(() => el.remove(), 1100); }
  tick(dt) {
    for (let i = this.toasts.length - 1; i >= 0; i--) { const t = this.toasts[i]; t.t -= dt; if (t.t <= 0) { t.el.classList.remove('on'); const e = t.el; setTimeout(() => e.remove(), 300); this.toasts.splice(i, 1); } }
    if (this.moneyShown !== this.money) { const d = this.money - this.moneyShown, st = Math.sign(d) * Math.max(1, Math.ceil(Math.abs(d) * Math.min(1, dt * 7))); this.moneyShown = Math.abs(d) <= Math.abs(st) ? this.money : this.moneyShown + st; const e = this.el('h-money'); e.textContent = fmt$(this.moneyShown); e.classList.toggle('up', d > 0); e.classList.toggle('down', d < 0); } else { const e = this.el('h-money'); if (e.classList.contains('up') || e.classList.contains('down')) { e.classList.remove('up'); e.classList.remove('down'); } }
  }
  hurtFlash() { const h = this.el('hud'); h.classList.remove('hurt'); void h.offsetWidth; h.classList.add('hurt'); }
  fade(on) { this.el('fade').classList.toggle('on', !!on); }
  // ---- экраны ----
  story(who, text, sub, ok, no, col) { const w = this.el('st-who'); w.textContent = who; w.style.color = col || ''; this.el('st-text').textContent = '«' + text + '»'; this.el('st-sub').textContent = sub || ''; this._ok = ok; this._no = no; this.show('story'); }
  passed(title, sum, text, final, who, top) { this.el('ps-top').textContent = top || (final ? 'Сюжет пройден' : 'Дело сделано'); this.el('ps-title').textContent = '«' + title + '»'; this.el('ps-sum').textContent = '+' + fmt$(sum); this.el('ps-text').textContent = text ? (who ? who + ': «' + text + '»' : who === null ? text : '— ' + text) : ''; this.show('pass'); } // who === null — итог без реплики (гонка, заведение)
  // сценка-комикс (этап 10): кадры по одному; касание или «Ввод» — следующий, после последнего — done. Картинка не пришла — подпись на цветном фоне
  comic(sc, done) {
    if (!sc || !sc.panels || !sc.panels.length) { if (done) done(); return; }
    this._cm = { sc, i: -1, done, ret: this.state === 'comic' ? (this._cm && this._cm.ret) || 'play' : this.state }; this.el('cm-title').textContent = sc.title || '';
    this.show('comic'); this.comicNext();
  }
  comicNext() {
    const C = this._cm; if (!C) return;
    C.i++; const p = C.sc.panels[C.i];
    if (!p) { this._cm = null; const f = C.done; this.show(C.ret === 'story' || C.ret === 'pass' || C.ret === 'comic' ? 'play' : (C.ret || 'play')); if (f) f(); return; }
    const img = this.el('cm-img'), fr = this.el('cm-frame'); fr.classList.remove('noimg', 'in'); void fr.offsetWidth; fr.classList.add('in');
    img.onerror = () => fr.classList.add('noimg'); img.src = 'comics/' + p.img + '.webp';
    const more = C.i < C.sc.panels.length - 1; this.el('cm-cap').textContent = p.cap || '';
    this.el('cm-hint').textContent = this.touch ? (more ? 'Коснитесь — дальше' : 'Коснитесь — продолжить') : (more ? 'Щелчок или Enter — дальше · Esc — пропустить' : 'Щелчок или Enter — продолжить');
    for (const q of C.sc.panels.slice(C.i + 1, C.i + 2)) { const im = new Image(); im.src = 'comics/' + q.img + '.webp'; } // следующий кадр — заранее
  }
  // кнопка «Повтор прыжка» (этап 10.2)
  // кнопка «Повтор прыжка»: на компьютере — сразу под блоком денег и оружия (он выше, когда есть броня)
  replayOffer(on) { if (on === this.rpOn) return; this.rpOn = on; this.offerBtn('rp-offer', on); }
  retryOffer(on) { if (on === this.rtOn) return; this.rtOn = on; this.offerBtn('rt-offer', on); } // повтор сорванного дела (этап 11)
  offerBtn(id, on) {
    const b = this.el(id); b.classList.toggle('hide', !on);
    if (on && !this.touch && !this.root.classList.contains('port')) { const st = this.root.querySelector('.h-stat').getBoundingClientRect(), hud = this.el('hud').getBoundingClientRect(); b.style.top = Math.round(st.bottom - hud.top + 8) + 'px'; } else b.style.top = '';
  }
  // пропустить сценку целиком (Esc)
  comicSkip() { const C = this._cm; if (!C) return; C.i = C.sc.panels.length - 1; this.comicNext(); }
  // крупная надпись посреди экрана: отсчёт перед гонкой (этап 10); null — убрать
  count(text) { const e = this.el('h-count'); clearTimeout(this._cnt); if (!text) { e.classList.remove('on'); return; } e.textContent = text; e.classList.remove('on'); void e.offsetWidth; e.classList.add('on'); this._cnt = setTimeout(() => e.classList.remove('on'), 900); }
  dead(kind, sub) { const b = this.el('dead-box'); b.className = 'dead ' + kind; this.el('dead-title').textContent = kind === 'busted' ? 'ЗАДЕРЖАН' : 'ПОТРАЧЕНО'; this.el('dead-sub').textContent = sub || ''; this.show('dead'); b.classList.remove('go'); void b.offsetWidth; b.classList.add('go'); }
  pause(S, legend, stars, pct = 0) {
    const st = S.stats, m = Math.min(S.mission, MISSIONS.length);
    this.el('p-stats').innerHTML = `<div><span>Пройдено</span><b>${pct} %</b></div><div><span>Наличные</span><b>${fmt$(S.money)}</b></div><div><span>Сюжет</span><b>${m} из ${MISSIONS.length}</b></div><div><span>Налётов</span><b>${st.robs}</b></div><div><span>Добыча</span><b>${fmt$(st.loot)}</b></div><div><span>Угнано машин</span><b>${st.cars}</b></div><div><span>Сдано на экспорт</span><b>${st.exported}</b></div><div><span>Задержан / погиб</span><b>${st.busted} / ${st.wasted}</b></div><div><span>Розыск</span><b>${stars ? '★'.repeat(stars) : 'нет'}</b></div>`;
    this.el('legend').innerHTML = legend.map(([c, l, n]) => `<span><i style="background:${c}">${l}</i>${n}</span>`).join('');
    this.el('p-habort').classList.toggle('hide', !this.inHeist); // посреди налёта можно уйти: дело останется с последней точки (этап 30)
    this.el('map-tip').textContent = this.touch ? 'Коснитесь карты — метка: к ней лягут стрелки. Ещё раз рядом — убрать' : 'Щёлкните по карте — метка: к ней лягут стрелки. Ещё раз рядом — убрать';
    this.show('pause');
  }
  // итоги (этап 10.3): P — «100 %» по разделам, list — награды, nums — цифры [подпись, значение], got — сколько наград открыто
  stats(P, list, nums, got) {
    const val = (v, a) => a.unit === '$' ? fmt$(v) : a.unit === 'км' ? String(v).replace('.', ',') : Math.floor(v);
    this.el('sx-pct').textContent = `${P.total} %`;
    this.el('sx-rows').innerHTML = P.rows.map(r => `<div class="sx-row${r.k >= 1 ? ' full' : ''}"><span>${r.name}</span><i><b style="width:${Math.round(r.k * 100)}%"></b></i><em>${r.have} из ${r.need}</em></div>`).join('');
    this.el('sx-nums').innerHTML = nums.map(([a, b]) => `<div><span>${a}</span><b>${b}</b></div>`).join('');
    this.el('sx-achn').textContent = `${got} из ${list.length}`;
    this.el('sx-ach').innerHTML = list.map(({ a, have, done }) => `<div class="sx-a${done ? ' done' : ''}"><i>${CUP}</i><div><b>${a.name}</b><span>${a.desc}</span><em>${done ? 'получена' : `${val(have, a)} из ${val(a.need, a)}${a.unit && a.unit !== '$' ? ' ' + a.unit : ''}`}</em></div></div>`).join('');
    this.el('sx-ach').scrollTop = 0; this.show('stats');
  }
  settings(S, quality, canBench = false) {
    const q = [['auto', 'Авто'], ['high', 'Высокая'], ['mid', 'Средняя'], ['low', 'Низкая'], ['min', 'Минимум']], tb = S.set.tb || {};
    this.el('set-body').innerHTML = `
      <label><span>Язык · Language</span><select data-opt="lang">${LANGS.map(([v, n]) => `<option value="${v}" ${LANG === v ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
      <label><span>Графика${S.set.quality === 'auto' ? ` <em>(сейчас: ${({ high: 'высокая', mid: 'средняя', low: 'низкая', min: 'минимум' })[quality] || quality})</em>` : ''}</span><select data-opt="quality">${q.map(([v, n]) => `<option value="${v}" ${S.set.quality === v ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
      <label><span>Вид камеры</span><select data-opt="cam">${CAM_MODES.map(v => `<option value="${v}" ${(S.set.cam || 'iso') === v ? 'selected' : ''}>${CAM_NAMES[v]}</option>`).join('')}</select></label>
      <label><span>Масштаб камеры</span><input type="range" min="0.8" max="1.3" step="0.05" value="${S.set.zoom}" data-opt="zoom"></label>
      <label><span>Поворот камеры ${this.touch ? 'пальцем' : 'мышью'}</span><input type="range" min="0.4" max="2" step="0.1" value="${S.set.look || 1}" data-opt="look"></label>
      <label><span>Музыка</span><input type="range" min="0" max="1" step="0.05" value="${S.set.music}" data-opt="music"></label>
      <label><span>Звуки</span><input type="range" min="0" max="1" step="0.05" value="${S.set.sfx}" data-opt="sfx"></label>
      <label class="chk"><span>Дождь</span><input type="checkbox" ${S.set.rain ? 'checked' : ''} data-opt="rain"></label>
      <label class="chk"><span>Счётчик кадров</span><input type="checkbox" ${S.set.fps ? 'checked' : ''} data-opt="fps"></label>
      <div class="xfer"><span>Проверка скорости: по 10 секунд каждый вид камеры, итог — строка для чата</span><div class="xf-btns"><button class="btn" data-a="bench" ${canBench ? '' : 'disabled'}>Проверить</button></div>${canBench ? '' : '<div class="xf-msg">Начните игру: проверка идёт в городе</div>'}</div>
      <label class="chk"><span>${this.touch ? 'Вибрация и отдача геймпада' : 'Отдача геймпада'}</span><input type="checkbox" ${S.set.rumble !== false ? 'checked' : ''} data-opt="rumble"></label>
      ${this.touch ? `<div class="xfer"><span>Кнопки на экране</span>
        <label><span>Размер</span><input type="range" min="0.8" max="1.3" step="0.05" value="${tb.k || 1}" data-opt="tbk"></label>
        <label><span>Видимость</span><input type="range" min="0.35" max="1" step="0.05" value="${tb.a || 1}" data-opt="tba"></label>
        <label class="chk"><span>Для левой руки: стик справа</span><input type="checkbox" ${tb.left ? 'checked' : ''} data-opt="tbl"></label></div>`
    : `<div class="xfer set-keys"><span>Свои клавиши</span><button class="btn" data-a="keys">Клавиши</button></div>`}
      <div class="xfer"><span>Перенос сохранения на другое устройство</span><div class="xf-btns"><button class="btn" data-a="xcode">Получить код</button><button class="btn" data-a="xenter">Ввести код</button></div>
        <textarea id="xf-text" class="hide" spellcheck="false" autocomplete="off"></textarea><button class="btn pri hide" id="xf-load" data-a="xload">Загрузить</button><div class="xf-msg" id="xf-msg"></div></div>`;
    this.show('set');
  }
  help(touch) {
    const K = (k, t) => `<div><b>${k}</b><span>${t}</span></div>`, L = (id) => keyLabel(this.km && this.km[id]);
    this.el('help-body').innerHTML = touch
      ? [K('Стик слева', 'идти и ехать; до упора — бег'), K('Огонь', 'удар или выстрел (цель берётся сама)'), K('Сесть / Выйти', 'сесть в машину или катер рядом — или выкинуть водителя; в воде — плыть к берегу или лодке'), K('Дело', 'налёт, магазин, задание — у светящегося круга; со стволом у прохожего — ограбить'), K('Оружие', 'сменить оружие'), K('Прыжок', 'прыгнуть; у перил, ящика или капота машины — перелезть'), K('Укрытие', 'прижаться к машине, ящику или стене; нет укрытия рядом — присесть'), K('Бросок', 'граната или бутылка — в ближнего врага впереди'), K('Тормоз, Ручник', 'за рулём: стик — «куда тянешь, туда едет»'), K('Камера', 'вид: классика, следом, от третьего лица, сверху; в виде от третьего лица палец по экрану поворачивает камеру'), K('❚❚ — пауза', 'карта (коснитесь — метка), итоги, фото, настройки (размер и место кнопок); игра сохраняется сама'), K('Розыск', 'спрячьтесь: под мост, под навесы рынка, между контейнерами; другая машина — полиция ищет не ту')].join('')
      : [K(`${L('up')} ${L('left')} ${L('down')} ${L('right')}`, 'идти; за рулём — газ, тормоз и руль (и стрелки)'), K(L('run'), 'бежать'), K(`Мышь / ${L('act')}`, `мышь — прицел, левая кнопка или ${L('act')} — удар и выстрел; за рулём ${L('act')} — ручник`), K(L('enter'), 'сесть в машину или катер, выйти (чужую машину — угнать); в воду — шагнуть с причала или пляжа'), K(L('use'), 'налёт, магазин, задание — у светящегося круга; со стволом у прохожего — «кошелёк или жизнь»'), K(`${L('prev')} · ${L('next')} · 1–9`, 'сменить оружие; держать — колесо оружия: время медленнее, мышью к оружию, отпустить — в руке'), K(L('cam'), 'вид камеры: классика, следом, от третьего лица, сверху'), K(L('dodge'), 'перекат в сторону: пули полиции почти не попадают'), K(L('jump'), 'прыгнуть; у перил, ящика, скамьи или капота машины — перелезть'), K(L('cover'), 'укрытие: у машины, стены, ящика — присесть; вдоль — гусиным шагом, прицел — высунуться и стрелять; нет укрытия рядом — просто присесть'), K(L('throw'), 'бросить гранату или бутылку, не меняя оружия'), K('Правая кнопка мыши', 'прицелиться; у снайперской винтовки — смотреть в прицел'), K('Мышь (от третьего лица)', 'щелчок по игре — мышь поворачивает камеру, прицел в середине экрана; Esc — пауза'), K(`${L('horn')} · ${L('radio')}`, 'сигнал · перезарядить, а за рулём — следующая песня по радио'), K(`${L('map')} · Esc`, 'карта и пауза: щелчок по карте — метка; итоги'), K(`${L('replay')} · ${L('retry')}`, 'повтор прыжка · начать сорванное дело заново'), K(L('photo'), 'фоторежим: облететь героя, фильтры, снимок'), K('Розыск', 'спрячьтесь: под мост, под навесы рынка, между контейнерами; другая машина — полиция ищет не ту'), K('Геймпад', 'левый стик — идти и руль, RT — газ и выстрел, LT — тормоз, A — дело, Y — сесть, X — удар, B — ручник, пешком — перекат, LT пешком — укрытие, LB и RB — оружие (держать — колесо), Start — пауза, Back — карта'), K('Настройки', 'свои клавиши, громкость, перенос сохранения')].join('');
    this.show('help');
  }
  // прилавок (этап 29): название лавки и товары; rows — [{ id, name, note, price, icon, off }]
  goods(S, title, rows) {
    this.el('shop-t').textContent = title; this.el('shop-money').textContent = 'Наличные: ' + fmt$(S.money);
    this.el('shop-body').innerHTML = rows.map(r => `<div class="si"><img src="${r.icon}" alt=""><div><b>${r.name}</b><span>${r.note}</span></div><button class="btn sm ${!r.off && S.money >= r.price ? 'pri' : 'no'}" data-a="good" data-id="${r.id}" ${r.off ? 'disabled' : ''}>${r.off || fmt$(r.price)}</button></div>`).join('');
    if (this.state !== 'shop') this.show('shop');
  }
  shop(S) {
    this.el('shop-t').textContent = 'Оружейная';
    this.el('shop-money').textContent = 'Наличные: ' + fmt$(S.money);
    const rows = [];
    for (const id of WORDER) { const W = WEAPONS[id]; if (!W.price) continue; const have = !!S.guns[id];
      rows.push(`<div class="si"><img src="${iconCanvas(id, 96).toDataURL()}" alt=""><div><b>${W.name}</b><span>${W.melee ? 'Бьёт втрое сильнее кулака' : W.thrown ? (have ? `Есть: ${S.ammo[id] || 0} · ещё ${W.clip} шт.` : `${W.clip} шт.`) : have ? `Патроны: ${S.ammo[id]} · ещё ${W.clip} шт.` : `С патронами: ${W.clip} шт.`}</span></div><button class="btn sm ${S.money >= (have && !W.melee ? W.ammoPrice : W.price) ? 'pri' : 'no'}" data-a="buy" data-id="${id}" ${have && W.melee ? 'disabled' : ''}>${have && W.melee ? 'Есть' : fmt$(have ? W.ammoPrice : W.price)}</button></div>`); }
    rows.push(`<div class="si"><img src="${iconCanvas('armor', 96).toDataURL()}" alt=""><div><b>Бронежилет</b><span>${S.armor >= 100 ? 'Надет, целый' : 'Берёт на себя большую часть пуль'}</span></div><button class="btn sm ${S.money >= ARMOR_PRICE && S.armor < 100 ? 'pri' : 'no'}" data-a="buy" data-id="armor" ${S.armor >= 100 ? 'disabled' : ''}>${S.armor >= 100 ? 'Есть' : fmt$(ARMOR_PRICE)}</button></div>`);
    this.el('shop-body').innerHTML = rows.join('');
    if (this.state !== 'shop') this.show('shop');
  }
  // гараж «Палм Раш» (этап 4): краска, диски, улучшения; o — { paints, rims, ups, price(k, id), cur: { paint, rim, up } }
  garage(S, car, o) {
    const hex = (c) => '#' + (c >>> 0).toString(16).padStart(6, '0'), money = S.money;
    const sw = (k, list, cur) => list.map(q => { const p = o.price(k, q.id), on = cur === q.id; return `<button class="gsw${on ? ' on' : ''}" data-a="gbuy" data-k="${k}" data-id="${q.id}" title="${q.name}${p ? ' — ' + fmt$(p) : ''}" style="background:${q.col == null ? 'linear-gradient(135deg,#ff4f9a,#ffd84a 50%,#5fe0b0)' : hex(q.col)}"${!on && p > money ? ' disabled' : ''}></button>`; }).join('');
    const ups = o.ups.map(u => { const lv = o.cur.up[u.id] || 0, p = o.price('up', u.id); return `<div class="gup"><span>${u.name}</span><i>${'●'.repeat(lv)}${'○'.repeat(3 - lv)}</i><button class="btn sm" data-a="gbuy" data-k="up" data-id="${u.id}"${lv >= 3 || p > money ? ' disabled' : ''}>${lv >= 3 ? 'макс.' : fmt$(p)}</button></div>`; }).join('');
    // тюнинг (этап 19): спойлер и обвес — кнопками с названием и ценой; у машины из кода деталей нет, у купе Рико антикрыло уже своё
    const tx = (k, list, cur, off) => list.map(q => `<button class="gtx${cur === q.id ? ' on' : ''}" data-a="gbuy" data-k="${k}" data-id="${q.id}"${(off && q.id !== 'none') || (q.price > money && cur !== q.id) ? ' disabled' : ''}>${q.name}${q.price ? ' · ' + fmt$(q.price) : ''}</button>`).join('');
    const tune = o.tune ? `<div class="gsec">Спойлер</div><div class="gtxs">${tx('wing', o.wings, o.cur.wing, o.ownWing)}</div>${o.ownWing ? '<div class="gnote">Антикрыло у этой машины своё</div>' : ''}<div class="gsec">Обвес</div><div class="gtxs">${tx('kit', o.kits, o.cur.kit, false)}</div>` : '';
    this.el('garage-body').innerHTML = `<h2>Гараж «Палм Раш»</h2><div class="gcar">${o.name}</div><div class="shop-money">Наличные: ${fmt$(money)}</div>
      <div class="gsec">Краска · ${fmt$(o.price('paint', 'x'))}</div><div class="gsws">${sw('paint', o.paints, o.cur.paint)}</div>
      <div class="gsec">Диски · ${fmt$(o.price('rim', 'x'))}</div><div class="gsws">${sw('rim', o.rims, o.cur.rim)}</div>
      ${tune}
      <div class="gsec">Улучшения</div>${ups}
      <div class="gnote">Ремонт и мойка в своём гараже — бесплатно</div><button class="btn" data-a="gclose">Выехать</button>`;
    if (this.state !== 'garage') this.show('garage');
  }
  // бутик «Мода» (этап 19): рубашки — кружки из двух цветов (ткань и цветы), шляпы — кнопки, стёкла — кружки; o — { shirts, hats, lenses, cur }
  style(S, o) {
    const hex = (c) => '#' + (c >>> 0).toString(16).padStart(6, '0'), money = S.money, cost = (q) => q.price ? ' — ' + fmt$(q.price) : '';
    const dis = (q, cur) => q.price > money && cur !== q.id ? ' disabled' : '';
    const shirts = o.shirts.map(q => { const [a, b] = q.a == null ? q.sw : [q.a, q.b]; return `<button class="gsw${o.cur.shirt === q.id ? ' on' : ''}" data-a="sbuy" data-k="shirt" data-id="${q.id}" title="${q.name}${cost(q)}" style="background:radial-gradient(circle at 34% 34%,${hex(b)} 0 26%,transparent 27%),radial-gradient(circle at 70% 66%,${hex(b)} 0 18%,transparent 19%),${hex(a)}"${dis(q, o.cur.shirt)}></button>`; }).join('');
    const hats = o.hats.map(q => `<button class="gtx${o.cur.hat === q.id ? ' on' : ''}" data-a="sbuy" data-k="hat" data-id="${q.id}"${dis(q, o.cur.hat)}>${q.name}${q.price ? ' · ' + fmt$(q.price) : ''}</button>`).join('');
    const lenses = o.lenses.map(q => `<button class="gsw${o.cur.lens === q.id ? ' on' : ''}" data-a="sbuy" data-k="lens" data-id="${q.id}" title="${q.name}${cost(q)}" style="background:linear-gradient(135deg,${hex(q.c == null ? q.sw : q.c)} 40%,#ffffff 52%,${hex(q.c == null ? q.sw : q.c)} 64%)"${dis(q, o.cur.lens)}></button>`).join('');
    const sh = o.shirts.find(q => q.id === o.cur.shirt), ln = o.lenses.find(q => q.id === o.cur.lens);
    this.el('style-body').innerHTML = `<h2>Бутик</h2><div class="gcar">Одежда Рико</div><div class="shop-money">Наличные: ${fmt$(money)}</div>
      <div class="gsec">Рубашка · ${fmt$(150)}</div><div class="gsws">${shirts}</div><div class="gnote">${sh ? sh.name : ''}</div>
      <div class="gsec">Шляпа</div><div class="gtxs">${hats}</div>
      <div class="gsec">Стёкла очков · ${fmt$(90)}</div><div class="gsws">${lenses}</div><div class="gnote">${ln ? ln.name : ''}</div>
      <div class="gnote">Своя рубашка и свои очки — бесплатно</div><button class="btn" data-a="sclose">Выйти</button>`;
    if (this.state !== 'style') this.show('style');
  }
  setFps(f, q, sc) { let e = this.el('h-fps'); if (!e) { e = $('<div id="h-fps"></div>'); this.el('hud').append(e); } e.textContent = f == null ? '' : `${f} к/с · ${q}${sc < 1 ? ' · ' + Math.round(sc * 100) + '%' : ''}`; }
}
