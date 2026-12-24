/* PALM RUSH — заставка по особой ссылке ?intro (0.23.0).
   Кинематографичный экран загрузки вместо обычного: логотип, мозаика из сценок-комиксов, герои крупным планом, виды
   Неон-Бэя из движка игры, кадры действия — по кругу, пока игра грузится под заставкой. Только свои картинки и музыка
   (радио игры, radio_rush_1); при обычном заходе заставки нет. Когда игра готова, main.js зовёт PR_INTRO.ready(), и
   «Нажмите любую клавишу» уводит в меню. Музыка включается первым нажатием: без нажатия браузеры звук не дают.
   Пока заставка на экране, нажатия и касания до игры не доходят.
   Кадры не гаснут сами: следующий проступает поверх предыдущего, а тот уходит. Игра, пока грузится, надолго занимает
   поток страницы, и следующий кадр может запоздать — тогда текущий просто стоит дольше, а не гаснет в темноту.
   Классы — с приставкой pi-, чтобы правила игры (.logo, .panel…) их не задевали. */
(function () {
  'use strict';
  var D = document, W = window, html = D.documentElement;
  if (W.PR_INTRO) return;
  var Q = location.search + location.hash;
  var langs = navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language || 'en'];
  var ru = /[?&]lang=en/.test(Q) ? false : /[?&]lang=ru/.test(Q) ? true : langs.some(function (l) { return /^(ru|uk|be|kk|uz|ky|tg|az|hy|ka)/i.test(l); });
  var touch = W.matchMedia && W.matchMedia('(pointer: coarse)').matches;
  var T = ru ? { load: 'ЗАГРУЗКА', press: touch ? 'Коснитесь экрана' : 'Нажмите любую клавишу', sound: touch ? 'Коснитесь — включить звук' : 'Нажмите — включить звук', sub: 'НЕОН-БЭЙ · 1986' }
    : { load: 'LOADING', press: touch ? 'Tap the screen' : 'Press any key', sound: touch ? 'Tap to turn on the sound' : 'Press to turn on the sound', sub: 'NEON BAY · 1986' };
  var C = 'comics/', I = 'intro/';
  // герои: кадр сценки, имя, строка под ним, куда смотреть в кадре (по горизонтали, %), цвета фона
  var HEROES = [
    { img: 'act1-1', name: ru ? 'РИКО' : 'RICO', sub: ru ? 'Только что сошёл с автобуса' : 'Just got off the bus', x: 28, c: ['#ff5fa2', '#ffb347'] },
    { img: 'act1-3', name: ru ? 'ДЯДЯ МИГЕЛЬ' : 'UNCLE MIGUEL', sub: ru ? 'Гараж «Палм Раш» и чужие долги' : 'The Palm Rush garage and a debt', x: 45, c: ['#2ec4b6', '#7b4dff'] },
    { img: 'act3-1', name: ru ? 'ТЁТЯ РОЗА' : 'AUNT ROSA', sub: ru ? 'Рынок знает всё' : 'The market knows everything', x: 62, c: ['#ffd23f', '#ff5f7e'] },
    { img: 'act2-1', name: ru ? 'ЛОЛА МОНТАНА' : 'LOLA MONTANA', sub: ru ? 'Клуб «Фламинго»' : 'The Flamingo club', x: 70, c: ['#ff4fd8', '#5b2cff'] },
    { img: 'act2-2', name: ru ? 'КАПИТАН БЁРК' : 'CAPTAIN BURKE', sub: ru ? 'Закон Неон-Бэя' : 'The law of Neon Bay', x: 48, c: ['#3fa9ff', '#1d2b64'] },
    { img: 'act3-3', name: ru ? 'ВИКТОР СОЛЬ' : 'VICTOR SOL', sub: ru ? 'Хозяин этого города' : 'He owns this town', x: 40, c: ['#b06bff', '#ff6a3d'] },
  ];
  // виды города: картинка из движка игры, подпись, куда смотреть на узком экране (%)
  var CITY = [
    { img: 'city-solana', name: ru ? 'Отель «Солана»' : 'Solana Hotel', x: 62 },
    { img: 'city-ocean', name: ru ? 'Оушен-драйв' : 'Ocean Drive', x: 64 },
    { img: 'city-club', name: ru ? 'Клуб «Фламинго»' : 'Flamingo club', x: 46 },
    { img: 'city-downtown', name: ru ? 'Даунтаун' : 'Downtown', x: 66 },
  ];
  var ACTION = [{ img: 'fin-1', x: 50 }, { img: 'act3-4', x: 50 }, { img: 'debt-2', x: 50 }, { img: 'coupe', x: 50 }];
  var MOSAIC = ['act1-2', 'act2-1', 'fin-1', 'act3-3', 'act1-3', 'coupe', 'act3-1', 'debt-2', 'act2-2', 'act3-4', 'fin-2', 'act1-1'];
  var src = function (n) { return (/^city-/.test(n) ? I : C) + n + '.webp'; };
  // размытые фоны кадров (240 px, 18 КБ на все) лежат прямо здесь: сборка вписывает их из assets/intro/blur-*.webp
  var BLUR = /*BLUR*/{};
  var blur = function (n) { return BLUR[n] ? 'data:image/webp;base64,' + BLUR[n] : src(n); };
  // картинки — заранее, по очереди появления; размытые фоны уже в этом файле
  var pics = {};
  var want = MOSAIC.concat(HEROES.map(function (h) { return h.img; }), CITY.map(function (c) { return c.img; }), ACTION.map(function (a) { return a.img; }));
  want.forEach(function (n) { if (pics[n]) return; var im = new Image(); im.decoding = 'async'; im.src = src(n); pics[n] = im; });
  var ok = function (n) { var im = pics[n]; return im && im.complete && im.naturalWidth > 0; };

  // ---------- оформление ----------
  var css = '' +
    'html.pr-intro,html.pr-intro body{background:#0b0613}' +
    '#pri{position:fixed;inset:0;z-index:2147483000;overflow:hidden;background:#0b0613;color:#fff;font-family:"Fira Sans",system-ui,sans-serif;cursor:default;user-select:none;-webkit-user-select:none;touch-action:none;-webkit-tap-highlight-color:transparent}' +
    '#pri .pi-st,#pri .pi-sh{position:absolute;inset:0;overflow:hidden}' +
    '#pri .pi-bg{position:absolute;inset:-6%;background-size:cover;background-position:center;will-change:transform}' +
    '#pri .pi-pic{position:absolute;inset:-8%;background-size:cover;background-position:center;will-change:transform}' +
    '#pri .pi-logo{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);display:flex;flex-direction:column;align-items:center;line-height:1;white-space:nowrap;will-change:transform,opacity}' +
    '#pri .pi-lg{display:flex;align-items:baseline;gap:.18em;transform:rotate(-4deg)}' +
    '#pri .pi-lg b{font-family:Pacifico,cursive;font-weight:400;font-size:1.5em;color:#ff4f9a;text-shadow:0 0 .35em rgba(255,79,154,.75),0 .06em 0 #5a1238}' +
    '#pri .pi-lg i{font-weight:900;font-style:italic;font-size:1.72em;letter-spacing:.02em;color:#fff6ea;text-shadow:.06em .07em 0 #ff4f9a,0 0 .5em rgba(98,240,224,.45)}' +
    '#pri .pi-logo s{text-decoration:none;font-weight:800;font-size:.36em;letter-spacing:.5em;margin:1.5em -.5em 0 0;color:#62f0e0;text-shadow:0 0 .6em rgba(98,240,224,.6)}' +
    '#pri .pi-grid{position:absolute;left:50%;top:50%;display:grid;gap:1.1vmin;will-change:transform}' +
    '#pri .pi-tile{background-size:cover;background-position:center;border-radius:.8vmin;opacity:0;box-shadow:0 .6vmin 2.4vmin rgba(0,0,0,.45)}' +
    '#pri .pi-card{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);padding:4.4vmin 6vmin 4vmin;border-radius:2.4vmin;background:rgba(23,11,36,.82);box-shadow:0 0 0 .35vmin rgba(255,95,168,.85),0 2vmin 6vmin rgba(0,0,0,.6);will-change:transform,opacity}' +
    '#pri .pi-card .pi-logo{position:static;transform:none}' +
    '#pri .pi-panel{position:absolute;overflow:hidden;border-radius:1.8vmin;box-shadow:0 0 0 .3vmin rgba(255,255,255,.9),0 2.6vmin 7vmin rgba(0,0,0,.55);will-change:transform,opacity}' +
    '#pri .pi-name{position:absolute;will-change:transform,opacity}' +
    '#pri .pi-name b{display:block;font-weight:900;font-style:italic;font-size:clamp(28px,7.2vmin,96px);line-height:.95;letter-spacing:-.01em;color:#fff;text-shadow:.05em .06em 0 var(--c1,#ff4f9a),0 .2em .8em rgba(0,0,0,.5)}' +
    '#pri .pi-name span{display:block;margin-top:1.4vmin;font-weight:700;font-size:clamp(14px,2.3vmin,28px);letter-spacing:.06em;color:rgba(255,255,255,.94);text-shadow:0 .15em .6em rgba(0,0,0,.6)}' +
    '#pri .pi-place{position:absolute;font-weight:800;font-size:clamp(15px,2.6vmin,30px);letter-spacing:.12em;text-transform:uppercase;padding-left:2.2vmin;border-left:.5vmin solid #ff5fa8;text-shadow:0 .15em .7em rgba(0,0,0,.7);will-change:opacity,transform}' +
    '#pri .pi-tint{position:absolute;inset:0;mix-blend-mode:soft-light;opacity:.55}' +
    '#pri .pi-vig{position:absolute;inset:0;pointer-events:none;background:radial-gradient(ellipse at center,rgba(0,0,0,0) 55%,rgba(0,0,0,.55) 100%)}' +
    '#pri .pi-grain{position:absolute;inset:-8%;pointer-events:none;opacity:.07;background-image:url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' width=\'160\' height=\'160\'%3E%3Cfilter id=\'n\'%3E%3CfeTurbulence type=\'fractalNoise\' baseFrequency=\'.9\' numOctaves=\'2\' stitchTiles=\'stitch\'/%3E%3C/filter%3E%3Crect width=\'100%25\' height=\'100%25\' filter=\'url(%23n)\'/%3E%3C/svg%3E");animation:pi-grain .9s steps(6) infinite}' +
    '@keyframes pi-grain{0%{transform:translate(0,0)}20%{transform:translate(-3%,2%)}40%{transform:translate(2%,-3%)}60%{transform:translate(-2%,-1%)}80%{transform:translate(3%,3%)}100%{transform:translate(0,0)}}' +
    '#pri .pi-ld{position:absolute;right:4.2vw;bottom:6vh;display:flex;align-items:center;gap:1.6vmin;font-weight:800;font-size:clamp(12px,1.9vmin,22px);letter-spacing:.3em;color:rgba(255,255,255,.92);text-shadow:0 .1em .5em rgba(0,0,0,.6)}' +
    '#pri .pi-ring{width:clamp(18px,3vmin,34px);height:clamp(18px,3vmin,34px);border-radius:50%;box-sizing:border-box;border:clamp(2px,.45vmin,4px) solid rgba(255,255,255,.22);border-top-color:#ff5fa8;border-right-color:#62f0e0;animation:pi-spin 1s linear infinite}' +
    '@keyframes pi-spin{to{transform:rotate(360deg)}}' +
    '#pri .pi-ld.go .pi-ring{display:none}#pri .pi-ld.go{letter-spacing:.14em;animation:pi-blink 1.6s ease-in-out infinite}' +
    '@keyframes pi-blink{0%,100%{opacity:1}50%{opacity:.35}}' +
    '#pri .pi-snd{position:absolute;left:3.4vw;top:4.2vh;padding:1vmin 2vmin;border-radius:99px;background:rgba(23,11,36,.6);box-shadow:0 0 0 .2vmin rgba(255,255,255,.25);font-weight:700;font-size:clamp(12px,1.8vmin,20px);letter-spacing:.04em;opacity:0;transition:opacity .6s}' +
    '#pri .pi-snd.on{opacity:.92}' +
    '#pri .pi-fade{position:absolute;inset:0;background:#000;pointer-events:none;opacity:0}';
  var st = D.createElement('style'); st.textContent = css; D.head.appendChild(st);
  html.classList.add('pr-intro');

  var root = D.createElement('div'); root.id = 'pri'; root.setAttribute('aria-label', 'PALM RUSH');
  var stage = D.createElement('div'); stage.className = 'pi-st';
  var vig = D.createElement('div'); vig.className = 'pi-vig';
  var grain = D.createElement('div'); grain.className = 'pi-grain';
  var ld = D.createElement('div'); ld.className = 'pi-ld'; ld.innerHTML = '<div class="pi-ring"></div><span>' + T.load + '</span>';
  var snd = D.createElement('div'); snd.className = 'pi-snd'; snd.textContent = '\u{1F50A} ' + T.sound;
  var fade = D.createElement('div'); fade.className = 'pi-fade';
  root.appendChild(stage); root.appendChild(vig); root.appendChild(grain); root.appendChild(ld); root.appendChild(snd); root.appendChild(fade);
  var mount = function () { (D.body || html).appendChild(root); };
  if (D.body) mount(); else D.addEventListener('DOMContentLoaded', mount);

  // ---------- помощники ----------
  var EASE = 'cubic-bezier(.22,.8,.24,1)', EIN = 'cubic-bezier(.55,0,.75,.3)', FADE = 650, TAIL = 2.5;
  var anim = function (el, kf, ms, o) {
    if (!el.animate) return null;
    var a = { duration: ms, fill: 'both', easing: 'linear' }; for (var k in o || {}) a[k] = o[k];
    try { return el.animate(kf, a); } catch (e) { return null; }
  };
  // уход: от того, что сейчас на экране, к последнему кадру (неполные ключевые кадры)
  var out = function (el, kf, ms) { return anim(el, [kf], ms, { easing: EIN, fill: 'forwards' }); };
  var div = function (cls, parent) { var e = D.createElement('div'); if (cls) e.className = cls; (parent || stage).appendChild(e); return e; };
  var shot = function () { return div('pi-sh'); };
  var drop = function (s, ms) { setTimeout(function () { if (s.parentNode) s.parentNode.removeChild(s); }, ms); };
  var wide = function () { return innerWidth >= innerHeight * 1.05; };
  var logo = function (parent, size) {
    var l = div('pi-logo', parent); l.style.fontSize = size;
    l.innerHTML = '<div class="pi-lg"><b>Palm</b><i>RUSH</i></div><s>' + T.sub + '</s>';
    return l;
  };
  // рамка с картинкой: на широком экране — справа (side) или по середине, на узком — сверху по середине;
  // возвращает и нижний край рамки — под подпись
  var frame = function (s, img, x, side) {
    var w = wide(), V = innerWidth, H = innerHeight, pw, ph, L, Tp;
    if (w) { pw = Math.min(V * (side ? 0.62 : 0.74), H * 1.2); ph = pw * 9 / 16; L = side ? V * 0.93 - pw : (V - pw) / 2; Tp = (H - ph) / 2 - H * 0.04; }
    else { pw = V * 0.88; ph = Math.min(pw * 1.25, H * 0.58); L = (V - pw) / 2; Tp = Math.max(H * 0.1, (H - ph - H * 0.04 - 90) / 2 - H * 0.02); }
    var p = div('pi-panel', s); p.style.width = pw + 'px'; p.style.height = ph + 'px'; p.style.left = L + 'px'; p.style.top = Tp + 'px';
    var pic = div('pi-pic', p); pic.style.backgroundImage = 'url(' + src(img) + ')'; pic.style.backgroundPosition = x + '% 40%';
    return { p: p, pic: pic, top: Tp, h: ph, below: Tp + ph, w: w };
  };
  // фон кадра: та же картинка, заранее размытая (без фильтров — телефону легче); c — цвета героя поверх
  var soft = function (s, img, c, k) {
    if (c) s.style.background = 'linear-gradient(120deg,' + c[0] + ',' + c[1] + ')';
    var bg = div('pi-bg', s); bg.style.backgroundImage = 'url(' + blur(img) + ')'; bg.style.opacity = c ? '.62' : '1';
    if (c) { var tint = div('pi-tint', s); tint.style.background = 'linear-gradient(120deg,' + c[0] + ',' + c[1] + ')'; }
    anim(bg, [{ transform: 'scale(1.05)' }, { transform: 'scale(1.15)', offset: 0.4 }, { transform: 'scale(1.2)' }], k);
    return bg;
  };

  // ---------- кадры ----------
  // Каждый кадр строит себя и возвращает { s, exit }: exit зовут, когда поверх проступает следующий.
  // Движение рассчитано на TAIL длительностей кадра: если следующий запоздает, картинка продолжает медленно плыть.
  // 1. логотип на тёмном
  function sLogo(ms) {
    var s = shot(); s.style.background = 'radial-gradient(ellipse at 50% 55%,#3a1450 0%,#0b0613 70%)';
    var l = logo(s, wide() ? '7vmin' : '8.6vw');
    anim(l, [{ opacity: 0, transform: 'translate(-50%,-50%) scale(.92)', filter: 'blur(10px)' }, { opacity: 1, transform: 'translate(-50%,-50%) scale(1)', filter: 'blur(0px)', offset: 0.12 }, { opacity: 1, transform: 'translate(-50%,-50%) scale(1.07)', filter: 'blur(0px)' }], ms * TAIL);
    return { s: s, exit: function () { out(l, { opacity: 0, transform: 'translate(-50%,-50%) scale(1.14)', filter: 'blur(6px)' }, FADE); } };
  }
  // 2. мозаика из сценок, в середине — логотип
  function sMosaic(ms) {
    var s = shot(); s.style.background = '#120819';
    var w = wide(), cols = w ? 4 : 3, rows = w ? 3 : 4, g = div('pi-grid', s);
    g.style.width = innerWidth * 1.18 + 'px'; g.style.height = innerHeight * 1.18 + 'px';
    g.style.gridTemplateColumns = 'repeat(' + cols + ',1fr)'; g.style.gridTemplateRows = 'repeat(' + rows + ',1fr)';
    MOSAIC.slice(0, cols * rows).forEach(function (n, i) {
      var t = div('pi-tile', g); t.style.backgroundImage = 'url(' + src(n) + ')';
      anim(t, [{ opacity: 0, transform: 'scale(.86)' }, { opacity: 1, transform: 'scale(1)' }], 700, { delay: 120 + ((i * 7) % (cols * rows)) * 90, easing: EASE });
    });
    anim(g, [{ transform: 'translate(-50%,-50%) scale(1.1) rotate(-1.2deg)', easing: 'cubic-bezier(.25,.1,.25,1)' }, { transform: 'translate(-50%,-50%) scale(.96) rotate(0deg)', offset: 0.4 }, { transform: 'translate(-50%,-50%) scale(.92) rotate(.5deg)' }], ms * TAIL);
    var card = div('pi-card', s); logo(card, w ? '5.4vmin' : '6.6vw');
    anim(card, [{ opacity: 0, transform: 'translate(-50%,-50%) scale(.7)' }, { opacity: 1, transform: 'translate(-50%,-50%) scale(1.04)', offset: 0.7 }, { opacity: 1, transform: 'translate(-50%,-50%) scale(1)' }], 700, { delay: 1300, easing: EASE });
    return { s: s, exit: function () { out(card, { opacity: 0, transform: 'translate(-50%,-50%) scale(1.12)' }, FADE); } };
  }
  // 3. герой: фон — тот же кадр, размытый и в цветах героя; сверху — кадр в рамке, въезжает справа;
  // имя — слева (широкий экран) или под рамкой (узкий)
  function sHero(h, ms) {
    var s = shot(), k = ms * TAIL;
    soft(s, h.img, h.c, k);
    var f = frame(s, h.img, h.x, true), p = f.p;
    anim(f.pic, [{ transform: 'scale(1) translateX(1.5%)' }, { transform: 'scale(1.1) translateX(-1.5%)', offset: 0.4 }, { transform: 'scale(1.16) translateX(-3%)' }], k);
    var dx = f.w ? '34vw' : '60vw';
    anim(p, [{ opacity: 0, transform: 'translateX(' + dx + ') rotate(1.5deg)', easing: EASE }, { opacity: 1, transform: 'translateX(0) rotate(0deg)', offset: 0.065 }, { opacity: 1, transform: 'translateX(-1.2vw) rotate(0deg)', offset: 0.4 }, { opacity: 1, transform: 'translateX(-2.4vw) rotate(0deg)' }], k);
    var nm = div('pi-name', s); nm.style.setProperty('--c1', h.c[0]); nm.innerHTML = '<b>' + h.name + '</b><span>' + h.sub + '</span>';
    if (f.w) { nm.style.left = '6vw'; nm.style.bottom = '13vh'; } else { nm.style.left = '7vw'; nm.style.right = '7vw'; nm.style.top = (f.below + innerHeight * 0.04) + 'px'; }
    anim(nm, [{ opacity: 0, transform: 'translateX(-6vw)', easing: EASE }, { opacity: 1, transform: 'translateX(0)', offset: 0.08 }, { opacity: 1, transform: 'translateX(.8vw)', offset: 0.4 }, { opacity: 1, transform: 'translateX(1.6vw)' }], k, { delay: 250 });
    return { s: s, exit: function () { out(p, { opacity: 0, transform: 'translateX(-14vw) rotate(-1deg)' }, FADE); out(nm, { opacity: 0, transform: 'translateX(3vw)' }, FADE * 0.8); } };
  }
  // 4. город: на широком экране во весь экран с медленным наездом, на узком — в рамке; подпись места
  function sCity(c, ms, i) {
    var s = shot(), k = ms * TAIL, dir = i % 2 ? 1 : -1, pl = D.createElement('div');
    pl.className = 'pi-place';
    if (wide()) {
      var bg = div('pi-bg', s); bg.style.backgroundImage = 'url(' + src(c.img) + ')';
      anim(bg, [{ transform: 'scale(1.02) translateX(' + (dir * 1.5) + '%)' }, { transform: 'scale(1.12) translateX(' + (-dir * 1.5) + '%)', offset: 0.4 }, { transform: 'scale(1.18) translateX(' + (-dir * 3) + '%)' }], k);
      pl.style.left = '5vw'; pl.style.bottom = '9vh';
    } else {
      soft(s, c.img, null, k);
      var f = frame(s, c.img, c.x, false);
      anim(f.pic, [{ transform: 'scale(1.02)' }, { transform: 'scale(1.12)', offset: 0.4 }, { transform: 'scale(1.18)' }], k);
      anim(f.p, [{ opacity: 0, transform: 'scale(.94)', easing: EASE }, { opacity: 1, transform: 'scale(1)', offset: 0.07 }, { opacity: 1, transform: 'scale(1)' }], k);
      pl.style.left = '7vw'; pl.style.top = (f.below + innerHeight * 0.045) + 'px';
    }
    s.appendChild(pl); pl.textContent = c.name;
    anim(pl, [{ opacity: 0, transform: 'translateY(1.5vh)', easing: EASE }, { opacity: 1, transform: 'translateY(0)', offset: 0.07 }, { opacity: 1, transform: 'translateY(0)' }], k, { delay: 300 });
    return { s: s, exit: function () { out(pl, { opacity: 0 }, FADE * 0.6); } };
  }
  // 5. действие: быстрые кадры сценок — на широком экране во весь экран, на узком в рамке с наклоном
  function sAction(a, ms, i) {
    var s = shot(), k = ms * TAIL, sg = i % 2 ? 1 : -1;
    if (wide()) {
      var bg = div('pi-bg', s); bg.style.backgroundImage = 'url(' + src(a.img) + ')';
      anim(bg, [{ transform: 'scale(1.18) translate(' + (sg * 2) + '%,1%)', easing: 'cubic-bezier(.2,.7,.3,1)' }, { transform: 'scale(1.04) translate(0,0)', offset: 0.4 }, { transform: 'scale(1) translate(0,0)' }], k);
    } else {
      soft(s, a.img, null, k);
      var f = frame(s, a.img, a.x, false);
      f.p.style.top = (innerHeight - f.h) / 2 + 'px';
      anim(f.pic, [{ transform: 'scale(1.2)', easing: 'cubic-bezier(.2,.7,.3,1)' }, { transform: 'scale(1.05)', offset: 0.4 }, { transform: 'scale(1)' }], k);
      anim(f.p, [{ transform: 'rotate(' + (sg * 2.5) + 'deg) scale(.9)', easing: EASE }, { transform: 'rotate(' + (sg * 1.2) + 'deg) scale(1)', offset: 0.1 }, { transform: 'rotate(' + (sg * 0.6) + 'deg) scale(1.02)' }], k);
    }
    return { s: s, exit: function () {} };
  }

  // ---------- порядок ----------
  var loop = function (first) {
    var L = [];
    if (first) L.push([sLogo, 4200]);
    L.push([sMosaic, 8000]);
    HEROES.forEach(function (h) { L.push([function (ms) { return sHero(h, ms); }, 5600, h.img]); });
    CITY.forEach(function (c, i) { L.push([function (ms) { return sCity(c, ms, i); }, 4600, c.img]); });
    ACTION.forEach(function (a, i) { L.push([function (ms) { return sAction(a, ms, i); }, 3200, a.img]); });
    return L;
  };
  var PLAN = loop(true);
  var t0 = performance.now(), cur = 0, timer = 0, closed = false, ready = false, prompt = false, prev = null, MIN_SHOW = 24000;
  function next() {
    if (closed) return;
    if (cur >= PLAN.length) { PLAN = loop(false); cur = 0; }
    var it = PLAN[cur], need = it[2];
    // картинка ещё не пришла — текущий кадр постоит чуть дольше
    if (need && !ok(need) && !it.waited) { it.waited = true; timer = setTimeout(next, 900); return; }
    cur++;
    var sh = null;
    try { sh = it[0](it[1]); } catch (e) { sh = null; }
    if (sh) {
      anim(sh.s, [{ opacity: 0 }, { opacity: 1 }], prev ? FADE : 900, { easing: 'ease-out' });
      if (prev) {
        try { prev.exit(); } catch (e) { /* уход не вышел — новый кадр его всё равно закроет */ }
        drop(prev.s, FADE + 250);
      }
      prev = sh;
    }
    timer = setTimeout(next, it[1]);
  }

  // ---------- музыка ----------
  var music = new Audio('audio/music-radio_rush_1.mp3'); music.loop = true; music.preload = 'auto'; music.volume = 0;
  var soundOn = false;
  var setVol = function (v) { try { music.volume = Math.max(0, Math.min(1, v)); } catch (e) { /* громкость не меняется (iPhone) */ } };
  var fadeVol = function (to, ms) {
    var from = music.volume, s0 = performance.now();
    var f = function () { var k = Math.min(1, (performance.now() - s0) / ms); setVol(from + (to - from) * k); if (k < 1) requestAnimationFrame(f); };
    f();
  };
  var startMusic = function () {
    if (soundOn) return;
    var p = music.play(), okp = function () { soundOn = true; snd.classList.remove('on'); fadeVol(0.85, 2500); };
    if (p && p.then) p.then(okp).catch(function () {}); else okp();
  };
  // если браузер даёт звук без нажатия (уже бывали на сайте) — сразу
  startMusic();
  setTimeout(function () { if (!soundOn && !closed) snd.classList.add('on'); }, 1600);
  // вкладку свернули — музыка молчит, вернулись — играет дальше
  var onVis = function () {
    if (closed || !soundOn) return;
    try { if (D.hidden) music.pause(); else { var p = music.play(); if (p && p.catch) p.catch(function () {}); } } catch (e) { /* без звука */ }
  };
  D.addEventListener('visibilitychange', onVis);

  // ---------- готовность и выход ----------
  function showPrompt() { if (prompt || closed) return; prompt = true; ld.classList.add('go'); ld.lastChild.textContent = T.press; }
  function check() { if (!closed && ready && performance.now() - t0 >= MIN_SHOW) showPrompt(); }
  var chk = setInterval(check, 500);
  // игра так и не открылась за три минуты — выпустить всё равно
  setTimeout(function () { if (!closed) { ready = true; check(); } }, 180000);
  function close(fast) {
    if (closed) return; closed = true; clearTimeout(timer); clearInterval(chk);
    var ms = fast ? 200 : 1300;
    anim(fade, [{ opacity: 0 }, { opacity: 1, offset: 0.45 }, { opacity: 1 }], ms * 0.5);
    anim(root, [{ opacity: 1 }, { opacity: 1, offset: 0.45 }, { opacity: 0 }], ms, { easing: 'ease-in-out' });
    if (soundOn) fadeVol(0, 1500);
    setTimeout(function () {
      try { music.pause(); } catch (e) { /* уже молчит */ }
      if (root.parentNode) root.parentNode.removeChild(root);
      html.classList.remove('pr-intro'); off();
    }, ms + 50);
  }
  var EV = ['keydown', 'keyup', 'pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click', 'touchstart', 'touchend', 'wheel', 'contextmenu'];
  function onEv(e) {
    // и пока заставка гаснет, нажатие до игры не доходит
    if (closed) { e.stopImmediatePropagation(); return; }
    e.stopImmediatePropagation(); if (e.cancelable && e.type !== 'wheel') e.preventDefault();
    if (e.type !== 'keydown' && e.type !== 'pointerdown' && e.type !== 'touchstart') return;
    if (e.type === 'keydown' && e.repeat) return;
    if (prompt) { close(false); return; }
    startMusic();
  }
  EV.forEach(function (t) { W.addEventListener(t, onEv, { capture: true, passive: false }); });
  function off() { EV.forEach(function (t) { W.removeEventListener(t, onEv, { capture: true }); }); D.removeEventListener('visibilitychange', onVis); }

  W.PR_INTRO = {
    ready: function () { ready = true; check(); },
    fail: function () { close(true); },
    close: function () { close(true); },
    state: function () { return { t: Math.round(performance.now() - t0), ready: ready, prompt: prompt, closed: closed, soundOn: soundOn, shot: cur }; },
  };
  next();
})();
