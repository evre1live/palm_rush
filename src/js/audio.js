// Звук: записи из ElevenLabs — короткие звуки одной дорожкой, петли мотора, шин и города, музыка «по радио».
// Этап 5: записанные выстрелы шести видов оружия, взрывы, удары, стекло, крики и голоса (полиция, прохожие),
// шум районов (пляж, порт, рынок, клуб), горящая машина, автосигнализация, отзвук в зале гаража.
// Этап 9: вертолёт, сирена скорой, звонок магазинной сигнализации, мотор катера, шум даунтауна; рация полиции, громкоговоритель
// вертолёта, спецназ, банды, свидетель у телефона; лопнувшая шина, затвор фотоаппарата, прыжок в воду и гребок; четыре новые темы радио.
// Громкость каждой записи выровнена при сборке (tools/audio.py) и лежит в манифесте; здесь — только сведение между собой.
// Пока записи грузятся или если браузер их не прочёл, звучит прежний синтез: мотор, сигналы, касса и музыка из кода.
import MAN from '../../assets/audio/manifest.json';
import { LANG } from './lang.js';
const mtof = m => 440 * Math.pow(2, (m - 69) / 12);
const BASE = 'audio/';
const MUS = 1.1; // громкость музыки при ползунке на 100 %
const FIRST = ['engine_idle', 'engine_run', 'skid', 'amb_day']; // эти петли нужны сразу, остальные догружаются
const NOZ = { beach: 0, port: 0, market: 0, club: 0, downtown: 0 };
const PANNED = { siren: 1, burn: 1, alarm: 1, heli: 1, siren_amb: 1, alarm_shop: 1 }; // эти петли слышны с той стороны, где источник
// радио за рулём (этап 9): днём — по очереди старые и новые темы, ночью — ночная и синти-вейв, в погоне (три звезды и выше) — погоня
const RADIO = { day: ['radio_day_1', 'radio_rush_2', 'radio_day_2', 'radio_rush_4'], night: ['radio_night', 'radio_rush_1'], chase: ['radio_rush_3', 'radio_rush_1'] };
// музыка погони (этап 18): тема на каждый уровень розыска — 1 напряжение, 2 погоня, 3 перестрелка. Все три — 120 ударов в минуту,
// одна сетка (доля 0,5 с, такт 2 с) и одна длина, поэтому переход идёт в долю (вверх) или в такт (вниз) с того же места темы.
// Темы держатся в памяти раскодированными с частотой rate (так в полтора раза легче, чем 48 кГц), лишние выгружаются через keep секунд.
// Пешком тема звучит с первой звезды, за рулём и в катере — с трёх (до того играет радио); раз начавшись, держится до конца розыска.
// up / down / stop — длина перехода, с; hold — сколько ждать, прежде чем стихнуть на уровень ниже; quiet — пауза после короткого сигнала.
export const HEATM = { cue: [null, 'heat_1', 'heat_3', 'heat_5'], up: 0.9, down: 2.4, stop: 1.8, hold: 6, beat: 0.5, bar: 2, keep: 45, rate: 32000, fadeIn: 0.35 };
// под мостом (этап 18): звуки города глуше (срез верхов, Гц) и с коротким отзвуком бетонного свода; музыка не меняется
export const BRIDGE = { lp: 1800, rev: 0.3, room: 0.85 };

// звуки этапов 25 и 26: имя записи → чем заменить, если её нет ('' — тишина)
const NEW = { sniper: 'rifle', reload_pistol: 'click', reload_rifle: 'click', reload_shotgun: 'click', pin: 'click', bounce: 'ping', molotov: 'glass', whizz: 'swing', bodyfall: 'thud', takedown: 'thud', passby: 'swing', crash_big: 'crash', scrape: '', shop_bell: 'accept', eat: 'click', coin: 'click', vend: 'click', heal: 'accept' };
const SHOUT = /^(g[12]_(flank|hurt|fire|call)|cop_box)$/;
export class Sound {
  constructor() {
    this.ctx = null; this.mv = 0.45; this.sv = 0.8; this.step = 0; this.next = 0; this.musicOn = true; this.muted = false;
    this.raw = {}; this.bank = null; this.shift = 0; this.L = {}; this.scene = null; this.wantScene = 'menu'; this.nightK = 0; this.track = null; this.recMusic = !!(MAN.music && MAN.music.menu); this.ambNext = 0; this.dayFlip = 0;
    this.plays = {}; this.recs = {}; this.sirenK = 0; this.wetK = 0; this.pumpOn = false; this.chargeOn = false; // что и сколько раз просили сыграть — для проверок
    this.vbank = null; this.vclips = new Map(); this.vtok = 0; this.vmode = 'clip'; // голоса: сжатая дорожка, последние раскодированные реплики, номер последней просьбы
    this.HB = {}; this.HBload = {}; this.HBfail = {}; this.HBused = {}; this.hv = null; this.hdownT = 0; this.quiet = 0; this.heatLog = []; // музыка погони (этап 18)
  }
  // ---------- записи ----------
  // файлы качаются заранее (пока строится город), раскодируются после первого нажатия, когда браузер разрешит звук
  load() {
    if (this.loading || typeof fetch !== 'function') return; this.loading = true;
    const get = (f) => fetch(BASE + f).then(r => { if (!r.ok) throw new Error(f + ' ' + r.status); return r.arrayBuffer(); }).catch(e => { console.warn('Звук ' + f + ' не загрузился — играет синтез.', e && e.message); return null; });
    this.raw.sfx = get('sfx.mp3');
    for (const k of FIRST) if (MAN.loops[k]) this.raw[k] = get(MAN.loops[k].file);
    // фоны ночи, моря и гаража — следом, чтобы не мешать старту; голоса (8 МБ) — когда пришли модели города (gate, этап 12.1)
    Promise.all(Object.values(this.raw)).then(() => { for (const [k, l] of Object.entries(MAN.loops)) if (!this.raw[k]) { this.raw[k] = get(l.file); if (this.ctx) this.decode(k); }
      return this.gate; }).then(() => { const VM = this.vman(); if (VM && !this.raw.voice) { this.VM = VM; this.raw.voice = get(VM.file); this.raw.voice.then(buf => { if (buf) this.vbank = buf; }); } if (MAN.street && !this.raw.street) { this.raw.street = Promise.resolve(null); get(MAN.street.file).then(buf => { if (buf) this.sbank = buf; }); } }); // голоса не раскодируются заранее — см. clip()
  }
  decode(k) {
    const c = this.ctx, p = this.raw[k]; if (!c || !p || p.done || k === 'voice' || k === 'street' || k === 'heist') return; p.done = true;
    p.then(buf => buf && new Promise((res, rej) => { const r = c.decodeAudioData(buf, res, rej); if (r && r.catch) r.catch(() => {}); })).then(ab => {
      if (!ab) return;
      if (k === 'sfx') { // щелчок-метка в начале дорожки показывает, на сколько раскодировщик сдвинул звук
        const d = ab.getChannelData(0), n = Math.min(d.length, Math.floor(ab.sampleRate * 0.3)); let mi = 0, mv = 0; for (let i = 0; i < n; i++) { const v = Math.abs(d[i]); if (v > mv) { mv = v; mi = i; } }
        this.shift = mv > 0.08 ? mi / ab.sampleRate - MAN.sync : 0; this.syncPeak = mv; this.bank = ab;
        if (this.wantStart != null && c.currentTime - this.wantStart < 2.5 && this.one('engine_start')) this.engOn = c.currentTime + 0.5; this.wantStart = null; // «Играть» нажали раньше, чем звук раскодировался
      } else this.startLoop(k, ab);
    }).catch(e => console.warn('Звук ' + k + ' не раскодирован — играет синтез.', e && e.message));
  }
  startLoop(k, ab) {
    const c = this.ctx, l = MAN.loops[k], s = c.createBufferSource(), g = c.createGain(); s.buffer = ab; s.loop = true; s.loopStart = l.start; s.loopEnd = Math.min(l.end, ab.duration - 0.02); g.gain.value = 0; s.connect(g); g.connect(this.sfx); s.start(0, l.start);
    this.L[k] = { s, g };
    if (PANNED[k] && c.createStereoPanner) { const sp = c.createStereoPanner(); g.disconnect(); g.connect(sp); sp.connect(this.sfx); this.L[k].pan = sp; } // сирена, пожар, сигнализация, вертолёт слышны с той стороны, где они
    if (k === 'alarm' && this.alarmUntil > c.currentTime) { g.gain.setTargetAtTime(this.alarmVol || 0.8, c.currentTime, 0.05); g.gain.setTargetAtTime(0, this.alarmUntil, 0.35); } // сигнализация сработала, пока запись раскодировалась
  }
  // одна запись из дорожки коротких звуков; false — записи нет, нужен синтез
  one(name, vol = 1, rate = 1, pan = 0, when = 0) {
    const v = this.bank && MAN.sfx[name]; if (!v) return false;
    const c = this.ctx, [o, d, lv = 0.5] = v[(Math.random() * v.length) | 0], s = c.createBufferSource(), g = c.createGain(); s.buffer = this.bank; s.playbackRate.value = rate; g.gain.value = lv * vol; s.connect(g);
    if (pan && c.createStereoPanner) { const sp = c.createStereoPanner(); sp.pan.value = Math.max(-1, Math.min(1, pan)); g.connect(sp); sp.connect(this.sfx); } else g.connect(this.sfx); // звук со стороны — в своё ухо
    s.start(when, Math.max(0, o + this.shift), d); this.recs[name] = (this.recs[name] || 0) + 1; // сколько раз сыграна запись — для проверок
    return true;
  }
  // ---------- голоса ----------
  // Дорожка голосов (около 13 минут речи) лежит в памяти сжатой, а раскодируется по одной реплике: из неё берётся кусок MP3
  // по байтам из манифеста — [начало, длина, усиление, байт начала, байт конца, место начала речи в куске]. Вся дорожка
  // в раскодированном виде — это полторы сотни мегабайт: телефону столько держать незачем. Кусок начинается и кончается
  // в тишине между репликами, поэтому разница раскодировщиков (у каждого браузера свой сдвиг в начале) на слух не влияет.
  // Не раскодировался кусок — запасной путь: вся дорожка разом, как было до этапа 12.4.
  // дорожка голосов на языке игры (этап 11.3): по-английски — voice-en.mp3, если она собрана; иначе — русская. Выбирается один раз, когда
  // дорожка начинает качаться (this.VM): все места в манифесте дальше берутся из неё же. Смена языка перезапускает игру.
  vman() { return this.VM || (LANG === 'en' && MAN.voice_en) || MAN.voice || null; }
  dec(buf) { const c = this.ctx; return new Promise((res, rej) => { const r = c.decodeAudioData(buf, res, rej); if (r && r.catch) r.catch(() => {}); }); }
  full() {
    if (!this.vfullP) this.vfullP = this.dec(this.vbank.slice(0)).then(ab => { // метка в начале дорожки показывает сдвиг раскодировщика
      const d = ab.getChannelData(0), n = Math.min(d.length, Math.floor(ab.sampleRate * 0.3)); let mi = 0, mv = 0; for (let i = 0; i < n; i++) { const v = Math.abs(d[i]); if (v > mv) { mv = v; mi = i; } }
      this.vshift = mv > 0.08 ? mi / ab.sampleRate - MAN.sync : 0; return ab; });
    return this.vfullP.then(ab => { this.vfull = ab; this.vmode = 'full'; this.vclips.clear(); return ab; });
  }
  // проба раскодировщика (один раз): начало дорожки берётся таким же куском, и щелчок-метка в нём должен оказаться на своём месте.
  // Заодно меряется сдвиг этого браузера (cshift). Метки нет или она далеко — куски здесь раскодируются не так: вся дорожка, как раньше.
  probe() {
    const H = this.vman().head;
    return this.vprobeP || (this.vprobeP = (H ? this.dec(this.vbank.slice(H[0], H[1])) : Promise.reject(new Error('в манифесте нет пробы'))).then(ab => {
      const d = ab.getChannelData(0); let mi = 0, mv = 0; for (let i = 0; i < d.length; i++) { const v = Math.abs(d[i]); if (v > mv) { mv = v; mi = i; } }
      const sh = mi / ab.sampleRate - H[2]; if (mv < 0.08 || Math.abs(sh) > 0.06) throw new Error('метка не на месте (' + sh.toFixed(3) + ' с, высота ' + mv.toFixed(2) + ')');
      this.cshift = sh;
    }).catch(e => { console.warn('Голоса: по одной реплике не раскодируются — раскодируется вся дорожка.', e && e.message); return this.full(); }));
  }
  // раскодированная реплика: { ab — звук, off — с какого места играть, dur — сколько (0 — до конца) }
  clip(id) {
    const VM = this.vman(), v = VM.lines[id], whole = () => this.full().then(ab => ({ ab, off: Math.max(0, v[0] + (this.vshift || 0)), dur: v[1] }));
    if (this.vfull || v.length < 6) return whole();
    const hit = this.vclips.get(id); if (hit) { this.vclips.delete(id); this.vclips.set(id, hit); return hit; } // недавняя — уже раскодирована
    const T = (v[4] - v[3]) / ((VM.kbps || 80) * 125); // длина куска по числу байт: поток постоянный
    const p = this.probe().then(() => this.vfull ? whole() : this.dec(this.vbank.slice(v[3], v[4])).then(ab => {
      if (Math.abs(ab.duration - T) > 0.09) throw new Error('кусок раскодирован не целиком');
      return { ab, off: Math.max(0, v[5] + (this.cshift || 0) - 0.05), dur: 0 }; // за 50 мс до речи: там тишина, а запас покрывает разницу раскодировщиков
    })).catch(e => { console.warn('Голос ' + id + ': реплика отдельно не раскодировалась — раскодируется вся дорожка.', e && e.message); return whole(); });
    this.vclips.set(id, p); if (this.vclips.size > 8) this.vclips.delete(this.vclips.keys().next().value);
    return p;
  }
  // реплика по номеру (art/audio/voice.json): пассажир, патруль, заправщик, механик; false — голосов нет, останется только текст на экране.
  // delay — через сколько секунд начать (механик говорит, когда гайковёрт умолк).
  // Новая реплика обрывает прежнюю: двое разом не говорят.
  // насколько громко звучит реплика сейчас (этап 24): 0…1; −1 — реплики нет. Для запущенной, но ещё не начавшейся — 0
  voiceLevel() {
    const v = this.vsrc; if (!v || !v.an || !this.ctx) return -1; if (this.ctx.currentTime < v.t) return 0;
    const b = this._vb || (this._vb = new Float32Array(512)); v.an.getFloatTimeDomainData(b); let e = 0; for (let i = 0; i < 512; i++) e += b[i] * b[i]; return Math.min(1, Math.sqrt(e / 512) * 5.5);
  }
  voice(id, vol = 1, delay = 0) {
    const VM = this.vbank && this.vman(), v = VM && VM.lines[id]; if (!v || !this.ctx) return false;
    const c = this.ctx, tok = ++this.vtok, at = c.currentTime + Math.max(0, delay), lv = v[2] == null ? 0.7 : v[2];
    if (this.vsrc) { try { this.vsrc.g.gain.setTargetAtTime(0, c.currentTime, 0.03); this.vsrc.s.stop(c.currentTime + 0.15); } catch (e) { /* уже доиграла */ } this.vsrc = null; }
    this.voiced = (this.voiced || 0) + 1; this.lastVoice = id;
    this.clip(id).then(k => {
      if (tok !== this.vtok) return; // пока реплика раскодировалась, заговорил другой
      const s = c.createBufferSource(), g = c.createGain(); s.buffer = k.ab; g.gain.value = lv * vol; s.connect(g); g.connect(this.sfx);
      const an = c.createAnalyser(); an.fftSize = 512; s.connect(an); s.onended = () => { if (this.vsrc && this.vsrc.s === s) this.vsrc = null; }; // громкость речи — для губ (этап 24)
      const t = Math.max(c.currentTime, at); if (k.dur) s.start(t, k.off, k.dur); else s.start(t, k.off);
      this.vsrc = { s, g, an, t, id }; this.vplayed = (this.vplayed || 0) + 1; this.vlast = { id, off: k.off, len: k.ab.duration, late: +(c.currentTime - at).toFixed(3) };
    }).catch(e => console.warn('Голос ' + id + ' не сыгран.', e && e.message));
    return true;
  }
  // раскодировать реплику заранее (герой подходит к заказчику, дело идёт к концу): потом она зазвучит сразу (этап 10)
  prep(id) { const VM = this.vbank && this.vman(); if (!(VM && this.ctx && VM.lines[id])) return false; this.clip(id).catch(() => {}); return true; }
  // замолчать: заказчик не договорил, а дело отложили (этап 10)
  hush() { this.vtok++; if (this.vsrc && this.ctx) { try { this.vsrc.g.gain.setTargetAtTime(0, this.ctx.currentTime, 0.03); this.vsrc.s.stop(this.ctx.currentTime + 0.15); } catch (e) { /* уже доиграла */ } this.vsrc = null; } }
  // фон: город днём и ночью, море рядом, гараж. night 0…1, sea 0…1, place: 'city' | 'garage' | 'shop'
  // Z — насколько близко районы со своим шумом (zones.js): { beach, port, market, club } по 0…1
  ambient(night, sea, place, rain = 0, Z = null) {
    if (place === 'city') this.nightK = night; const c = this.ctx; if (!c || c.currentTime < this.ambNext) return; this.ambNext = c.currentTime + 0.2;
    // дождь: записью, если она загрузилась, иначе — шум из кода; в гараже и салоне он слышен глуше
    if (this.L.rain) { this.L.rain.g.gain.setTargetAtTime((place === 'city' ? 1 : 0.35) * Math.min(1, rain * 1.15), c.currentTime, 0.7); if (this.rg) this.rg.gain.setTargetAtTime(0, c.currentTime, 0.3); }
    else if (this.rg) this.rg.gain.setTargetAtTime(place === 'city' ? rain * 0.075 : rain * 0.025, c.currentTime, 0.7);
    const t = c.currentTime, L = this.L, city = place === 'city' ? 1 : 0, set = (k, v) => { if (L[k]) L[k].g.gain.setTargetAtTime(v, t, 0.5); };
    const dry = 1 - 0.55 * Math.min(1, rain); // в дождь город тише: птицы молчат, людей на улице меньше
    const z = Z || NOZ, busy = Math.max(z.beach, z.port, z.market, z.club, z.downtown || 0), base = 1 - 0.5 * busy; this.zone = z; // в районе со своим шумом общий гул города тише
    set('amb_day', city * (1 - night) * 0.8 * dry * base); set('amb_night', city * night * 0.8 * dry * base); set('sea', city * sea); set('garage', place === 'garage' ? 1 : 0);
    set('amb_beach', city * z.beach * (1 - 0.75 * night) * dry);              // пляж: прибой, чайки, люди — ночью и в дождь пусто
    set('amb_port', city * z.port * (1 - 0.3 * night) * (1 - 0.4 * Math.min(1, rain))); // порт: краны, гудки, вода — работает и ночью
    set('amb_market', city * z.market * (1 - 0.85 * night) * dry);            // рынок: торговцы и покупатели — днём
    set('amb_club', city * z.club * (0.4 + 0.6 * night));                    // клуб «Фламинго»: ночью громче, дождь ему не помеха
    set('amb_downtown', city * (z.downtown || 0) * (1 - 0.45 * night) * (1 - 0.3 * Math.min(1, rain))); // даунтаун: машины, шаги, голоса (этап 9)
    if (this.ag) this.ag.gain.setTargetAtTime(L.amb_day || L.sea ? 0 : 0.02, t, 0.5); // синтезированное море — только пока нет записей
  }
  // музыка: в меню, салоне и гараже — своя тема, за рулём — «радио»: дневные темы по очереди, ночью — ночная.
  // Записи играет обычный плеер браузера (файл не держим в памяти целиком), а громкость ведёт общий микшер.
  // магазин (этап 29): негромко играет дневное радио; с плеером (walk) музыка идёт и пешком
  setScene(scene) {
    if (scene === 'foot' && this.walk) scene = 'walk';
    this.wantScene = scene; if (!this.ctx || !this.recMusic || scene === this.scene) return;
    if (scene === 'foot') { // вышел из машины — радио осталось в ней
      if (this.scene === 'drive' && this.mel && this.track && this.track !== 'menu') this.radioAt = { name: this.track, t: this.mel.currentTime };
      this.scene = scene; if (this.mel) { this.fadeTo(0, 0.2); clearTimeout(this.sw); this.sw = setTimeout(() => { if (this.scene === 'foot' && this.mel) this.mel.pause(); }, 700); }
      return;
    }
    // вышли из машины в салон или гараж — радио запоминает, где остановилось, и потом продолжит с того же места
    if (this.scene === 'drive' && this.mel && this.track && this.track !== 'menu') this.radioAt = { name: this.track, t: this.mel.currentTime };
    this.scene = scene;
    if (!this.mel) {
      const c = this.ctx, a = this.mel = new Audio(); a.preload = 'auto';
      this.mfade = c.createGain(); this.mfade.gain.value = 0; this.mfade.connect(this.mus);
      try {
        const src = c.createMediaElementSource(a); src.connect(this.mfade);
        // сторож тишины: в чужом окне браузер может молча заглушить плеер — тогда пробуем запасной путь
        this.mprobe = c.createAnalyser(); this.mprobe.fftSize = 256; src.connect(this.mprobe); this.mbuf = this.mprobe.getFloatTimeDomainData ? new Float32Array(256) : null;
      } catch (e) { this.recMusic = false; return; }
      a.addEventListener('ended', () => this.nextTrack());
      a.addEventListener('timeupdate', () => this.musicTime());
      a.addEventListener('loadedmetadata', () => { const m = this.tm, t0 = m ? Math.max(this.seekTo || 0, m.start > 0.3 ? m.start : 0) : 0; if (t0 > 0 && a.currentTime < t0) { try { a.currentTime = t0; } catch (e) { /* начнём с нуля */ } } });
      a.addEventListener('error', () => this.musicError());
      this.nextTrack(); return;
    }
    this.fadeTo(0, 0.12); clearTimeout(this.sw); this.sw = setTimeout(() => this.nextTrack(true), 450);
  }
  // погоня началась или кончилась (этап 9): за рулём — сразу другая тема
  retune() { if (!this.mel || this.scene !== 'drive' || !this.recMusic || this.hv) return; this.fadeTo(0, 0.15); clearTimeout(this.sw); this.sw = setTimeout(() => { if (this.scene === 'drive') this.nextTrack(); }, 500); }
  fadeTo(v, tau) { const g = this.mfade.gain, t = this.ctx.currentTime; g.cancelScheduledValues(t); g.setTargetAtTime(v, t, tau); }
  nextTrack(back) {
    const a = this.mel; if (!a || !this.recMusic) return; clearTimeout(this.sw);
    let name = 'menu'; this.seekTo = 0;
    if (this.scene === 'drive' || this.scene === 'shop' || this.scene === 'walk') {
      const r = back && this.radioAt, rm = r && MAN.music[r.name];
      if (rm && r.t > 1 && r.t < rm.end - 6) { name = r.name; this.seekTo = r.t; } // вернулись за руль — та же тема с того же места
      else { const set = (this.chase ? RADIO.chase : this.nightK > 0.5 ? RADIO.night : RADIO.day).filter(n => MAN.music[n]); name = set.length ? set[this.dayFlip++ % set.length] : 'radio_day_1'; }
    }
    const m = MAN.music[name] || MAN.music.menu; if (!m) { this.recMusic = false; return; }
    this.track = name; this.tm = m; this.viaBlob = false; this.setSrc(BASE + m.file);
  }
  setSrc(url) {
    const a = this.mel, g = this.mfade.gain, t = this.ctx.currentTime; this.ending = false; this.heard = false; this.mute0 = 0;
    a.src = url; g.cancelScheduledValues(t); g.setValueAtTime(0.0001, t); g.setTargetAtTime((this.tm.gain || 1) * (this.scene === 'shop' ? 0.42 : this.scene === 'walk' ? 0.55 : 1), t, 0.25);
    this.playMusic();
  }
  playMusic() { const a = this.mel; if (!a || !this.recMusic || !this.musicOn || this.muted || document.hidden || this.scene === 'foot' || this.hv) return; const p = a.play(); if (p && p.catch) p.catch(() => {}); }
  // за секунду с небольшим до конца записи — плавный уход и следующая тема
  musicTime() {
    const a = this.mel, m = this.tm; if (!m) return;
    if (!this.heard && this.mbuf && !a.paused && a.currentTime > Math.max(m.start, this.seekTo || 0) + 1 && this.ctx.state === 'running') { // запись идёт — а звук есть?
      this.mprobe.getFloatTimeDomainData(this.mbuf); let any = false; for (let i = 0; i < 256; i++) if (Math.abs(this.mbuf[i]) > 1e-6) { any = true; break; }
      if (any) this.heard = true; else if (++this.mute0 > 14) { this.mute0 = 0; this.musicError(); return; }
    }
    if (this.ending || !(m.end > 2) || a.currentTime < m.end - 1.3) return;
    this.ending = true; this.fadeTo(0, 0.35); clearTimeout(this.sw); this.sw = setTimeout(() => this.nextTrack(), 1300);
  }
  // плеер не взял файл напрямую (так бывает, если сервер не отдаёт его по частям) — качаем целиком и играем из памяти
  musicError() {
    const m = this.tm; if (!this.recMusic || !m) return;
    if (this.viaBlob || typeof fetch !== 'function') { this.musicOff(); return; }
    this.viaBlob = true; const tok = m;
    fetch(BASE + m.file).then(r => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); }).then(buf => {
      if (this.tm !== tok || !this.recMusic) return;
      if (this.blobUrl) URL.revokeObjectURL(this.blobUrl);
      this.blobUrl = URL.createObjectURL(new Blob([buf], { type: 'audio/mpeg' })); this.setSrc(this.blobUrl);
    }).catch(() => { if (this.tm === tok) this.musicOff(); });
  }
  musicOff() { if (this.recMusic) { this.recMusic = false; if (this.mel) this.mel.pause(); console.warn('Музыка не загрузилась — играет музыка из кода.'); } }
  // ---------- музыка погони (этап 18) ----------
  // L — уровень розыска для музыки (0…3, считает game.heatLevel), place — 'foot' пешком, 'drive' за рулём или в катере, 'off' — не в игре
  heat(L, place) {
    const c = this.ctx; if (!c || !MAN.heat) return; const now = c.currentTime;
    if (L >= 1) { for (const n of [HEATM.cue[Math.min(3, L)], HEATM.cue[Math.min(3, L + 1)]]) { this.heatLoad(n); if (this.HB[n]) this.HBused[n] = now; } this.stingLoad(); } // эта тема и следующая — наготове
    if (now > (this.hgc || 0)) { this.hgc = now + 5; for (const n of Object.keys(this.HB)) if ((!this.hv || this.hv.name !== n) && now - (this.HBused[n] || 0) > HEATM.keep) delete this.HB[n]; }
    let want = place === 'foot' ? L : place === 'drive' ? (this.hv || L >= 2 ? L : 0) : 0;
    if (now < this.quiet || !this.musicOn || this.muted || this.mv <= 0.001) want = 0;
    let name = HEATM.cue[want] || null; while (name && !MAN.heat[name] && want > 1) name = HEATM.cue[--want]; // нет темы — ближайшая ниже
    if (name && !MAN.heat[name]) name = null;
    const cur = this.hv ? this.hv.name : null; if (cur) this.HBused[cur] = now;
    if (name === cur) { this.hdownT = 0; return; }
    const lv = n => n ? HEATM.cue.indexOf(n) : 0;
    if (lv(name) < lv(cur) && place !== 'off' && now >= this.quiet) { if (!this.hdownT) this.hdownT = now + HEATM.hold; if (now < this.hdownT) return; } // стихает не сразу
    this.hdownT = 0;
    if (name && !this.HB[name]) return; // тема ещё грузится — пока играет прежняя
    this.heatSwitch(name, !cur ? HEATM.fadeIn : !name ? (place === 'off' || now < this.quiet ? 0.3 : HEATM.stop) : lv(name) > lv(cur) ? HEATM.up : HEATM.down);
  }
  // место в теме через t секунд после её нуля: вступление (до ls) играет один раз, дальше — круг ls…le
  heatPos(m, t) { return t < m.le ? Math.max(0, t) : m.ls + (t - m.ls) % (m.le - m.ls); }
  heatSwitch(name, xf) {
    const c = this.ctx, now = c.currentTime, old = this.hv; let at = now + 0.03, off = 0;
    if (old && name) { // вверх — с ближайшей доли, вниз — с ближайшего такта; новая тема — с того же места, что и прежняя
      const q = HEATM.cue.indexOf(name) > HEATM.cue.indexOf(old.name) ? HEATM.beat : HEATM.bar, p = now - old.t0;
      const k = Math.ceil((p + 0.06) / q) * q; at = old.t0 + k; off = this.heatPos(MAN.heat[name], this.heatPos(old.m, k));
    }
    if (old) { const g = old.g.gain, t0 = old && name ? at : now; g.cancelScheduledValues(now); g.setValueAtTime(g.value, now); g.setValueAtTime(g.value, t0); g.linearRampToValueAtTime(0, t0 + xf); try { old.src.stop(t0 + xf + 0.05); } catch (e) { /* уже остановлена */ } }
    this.hv = null;
    if (name) {
      const m = MAN.heat[name], src = c.createBufferSource(), g = c.createGain(); src.buffer = this.HB[name]; src.loop = true; src.loopStart = m.ls; src.loopEnd = m.le;
      g.gain.value = 0; g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(m.gain || 1, at + xf); src.connect(g); g.connect(this.hbus);
      src.start(at, off); this.hv = { name, src, g, m, t0: at - off }; this.HBused[name] = now;
    }
    this.heatLog.push({ t: now, at, name, off, xf }); if (this.heatLog.length > 40) this.heatLog.shift();
    this.radioHeat(!!name, name ? 0 : xf);
  }
  // радио на время погони молчит: запоминает, где остановилось, и потом продолжает с того же места
  radioHeat(on, wait) {
    if (!this.mel || (this.scene !== 'drive' && this.scene !== 'walk' && this.scene !== 'shop')) return;
    if (on) { if (this.mel.paused) return; if (this.track && this.track !== 'menu') this.radioAt = { name: this.track, t: this.mel.currentTime }; this.fadeTo(0, 0.25); clearTimeout(this.sw); this.sw = setTimeout(() => { if (this.hv && this.mel) this.mel.pause(); }, 900); }
    else { clearTimeout(this.sw); this.sw = setTimeout(() => { if ((this.scene === 'drive' || this.scene === 'walk' || this.scene === 'shop') && !this.hv) this.nextTrack(true); }, Math.max(0.4, wait + Math.max(0, this.quiet - this.ctx.currentTime)) * 1000); }
  }
  heatLoad(name) {
    const m = name && MAN.heat && MAN.heat[name]; if (!m || this.HB[name] || this.HBload[name] || this.HBfail[name] || typeof fetch !== 'function') return;
    this.HBload[name] = fetch(BASE + m.file).then(r => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); }).then(b => this.decLow(b)).then(ab => { this.HB[name] = ab; this.HBused[name] = this.ctx.currentTime; })
      .catch(e => { this.HBfail[name] = true; console.warn('Музыка погони ' + name + ' не загрузилась.', e && e.message); }).then(() => { delete this.HBload[name]; });
  }
  // раскодировать с меньшей частотой: буфер из «тихого» контекста играет и в обычном (браузер пересчитает частоту сам)
  decLow(buf) {
    const OC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    if (OC && HEATM.rate) { try { const oc = new OC(2, 1, HEATM.rate); return new Promise((res, rej) => { const r = oc.decodeAudioData(buf, res, rej); if (r && r.catch) r.catch(() => {}); }).catch(() => this.dec(buf)); } catch (e) { /* такой частоты нет — как обычно */ } }
    return this.dec(buf);
  }
  stingLoad() {
    if (this.SB || !MAN.sting || typeof fetch !== 'function') return; this.SB = {};
    for (const [n, m] of Object.entries(MAN.sting)) fetch(BASE + m.file).then(r => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); }).then(b => this.dec(b)).then(ab => { this.SB[n] = ab; }).catch(() => {});
  }
  // короткий музыкальный сигнал: 'wasted', 'busted', 'lost'; тема погони уходит, радио ждёт, пока он отзвучит. false — сигнала нет (играет прежний звук)
  sting(kind, delay = 0) {
    const c = this.ctx, n = 'sting_' + kind, m = MAN.sting && MAN.sting[n], ab = this.SB && this.SB[n]; if (!c || !m || !ab || !this.musicOn || this.muted || this.mv <= 0.001) return false;
    const t = c.currentTime + delay, src = c.createBufferSource(), g = c.createGain(); src.buffer = ab; g.gain.value = m.gain || 1; src.connect(g); g.connect(this.hbus); src.start(t);
    this.quiet = t + m.dur * (kind === 'lost' ? 0.6 : 1); this.stings = (this.stings || 0) + 1; this.lastSting = kind;
    if (this.hv) this.heatSwitch(null, kind === 'lost' ? HEATM.stop : 0.3);
    else if (this.mel && this.scene === 'drive' && !this.mel.paused) { this.radioHeat(true, 0); this.radioHeat(false, 0); } // радио смолкает на время сигнала
    return true;
  }
  // вкладку свернули — тишина; вернулись или нажали что-нибудь — звук продолжается
  watch() {
    document.addEventListener('visibilitychange', () => {
      const c = this.ctx; if (!c) return;
      if (document.hidden) { if (this.mel) this.mel.pause(); if (this.bk) this.bk.a.pause(); try { const p = c.suspend(); if (p && p.catch) p.catch(() => {}); } catch (e) { /* */ } } else this.wake();
    });
    for (const ev of ['pointerdown', 'keydown', 'touchend']) addEventListener(ev, () => this.wake(), { passive: true, capture: true });
  }
  wake() {
    const c = this.ctx; if (!c || document.hidden) return;
    if (c.state !== 'running') { try { const p = c.resume(); if (p && p.catch) p.catch(() => {}); } catch (e) { /* звук запрещён — играем молча */ } }
    if (this.mel && this.mel.paused && this.mel.currentSrc) this.playMusic();
  }
  start() {
    if (this.ctx) { if (this.ctx.state === 'suspended') { try { const p = this.ctx.resume(); if (p && p.catch) p.catch(() => {}); } catch (e) { /* звук запрещён — играем молча */ } } return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    try {
      const c = this.ctx = new AC();
      this.master = c.createDynamicsCompressor(); this.master.threshold.value = -14; this.master.ratio.value = 4;
      // ограничитель на самом выходе: несколько громких звуков разом не должны хрипеть
      this.lim = c.createDynamicsCompressor(); this.lim.threshold.value = -4; this.lim.knee.value = 0; this.lim.ratio.value = 20; this.lim.attack.value = 0.001; this.lim.release.value = 0.12;
      this.master.connect(this.lim); this.lim.connect(c.destination);
      this.sfx = c.createGain(); this.sfx.gain.value = this.sv;
      this.muff = c.createBiquadFilter(); this.muff.type = 'lowpass'; this.muff.frequency.value = 20000; this.muff.Q.value = 0.5; this.sfx.connect(this.muff); this.muff.connect(this.master); // под мостом — глуше
      this.mus = c.createGain(); this.mus.gain.value = this.mv * MUS; this.mus.connect(this.master);
      this.hbus = c.createGain(); this.hbus.gain.value = 1; this.hbus.connect(this.mus); // музыка погони и короткие сигналы
      this.syn = c.createGain(); this.syn.gain.value = 0.55; this.syn.connect(this.mus); // музыка из кода (запас) звучит тише записанной
      // эхо для музыки
      this.delay = c.createDelay(1.5); this.delay.delayTime.value = 0.45; this.fb = c.createGain(); this.fb.gain.value = 0.33; const dl = c.createBiquadFilter(); dl.type = 'lowpass'; dl.frequency.value = 2600;
      this.delay.connect(dl); dl.connect(this.fb); this.fb.connect(this.delay); const dw = c.createGain(); dw.gain.value = 0.3; dl.connect(dw); dw.connect(this.syn);
      // шум
      const nb = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), d = nb.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; this.noiseBuf = nb;
      // мотор
      this.eo1 = c.createOscillator(); this.eo1.type = 'sawtooth'; this.eo2 = c.createOscillator(); this.eo2.type = 'square';
      this.ef = c.createBiquadFilter(); this.ef.type = 'lowpass'; this.ef.frequency.value = 500; this.eg = c.createGain(); this.eg.gain.value = 0;
      const g2 = c.createGain(); g2.gain.value = 0.5; this.eo1.connect(this.ef); this.eo2.connect(g2); g2.connect(this.ef); this.ef.connect(this.eg); this.eg.connect(this.sfx);
      this.eo1.frequency.value = 50; this.eo2.frequency.value = 25; this.eo1.start(); this.eo2.start();
      // визг шин
      const ns = c.createBufferSource(); ns.buffer = nb; ns.loop = true; this.sf = c.createBiquadFilter(); this.sf.type = 'bandpass'; this.sf.frequency.value = 1900; this.sf.Q.value = 2.4; this.sg = c.createGain(); this.sg.gain.value = 0;
      ns.connect(this.sf); this.sf.connect(this.sg); this.sg.connect(this.sfx); ns.start();
      // море вдалеке
      const as = c.createBufferSource(); as.buffer = nb; as.loop = true; const af = c.createBiquadFilter(); af.type = 'lowpass'; af.frequency.value = 520; this.ag = c.createGain(); this.ag.gain.value = 0.02;
      const lfo = c.createOscillator(); lfo.frequency.value = 0.13; const lg = c.createGain(); lg.gain.value = 0.012; lfo.connect(lg); lg.connect(this.ag.gain); lfo.start();
      as.connect(af); af.connect(this.ag); this.ag.connect(this.sfx); as.start();
      // дождь: шум в двух полосах — ровный шелест и редкая дробь по крышам (громкость ведёт ambient)
      { const rs = c.createBufferSource(); rs.buffer = nb; rs.loop = true; rs.playbackRate.value = 0.93; const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 1500; const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 7600;
        const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 520; bp.Q.value = 0.7; const bg = c.createGain(); bg.gain.value = 0.55;
        this.rg = c.createGain(); this.rg.gain.value = 0; rs.connect(hp); hp.connect(lp); lp.connect(this.rg); rs.connect(bp); bp.connect(bg); bg.connect(this.rg); this.rg.connect(this.sfx); rs.start(); }
      this.next = c.currentTime + 0.3;
      for (const k of Object.keys(this.raw)) this.decode(k);
      this.setScene(this.wantScene); this.watch();
    } catch (e) { this.ctx = null; }
  }
  setVol(m, s) { this.mv = m; this.sv = s; if (!this.ctx) return; this.sfx.gain.setTargetAtTime(this.muted ? 0 : s, this.ctx.currentTime, 0.05); this.mus.gain.setTargetAtTime(this.muted || !this.musicOn ? 0 : m * MUS * (this.duck == null ? 1 : this.duck), this.ctx.currentTime, 0.05); }
  toggleMusic() {
    this.musicOn = !this.musicOn; this.setVol(this.mv, this.sv);
    if (this.mel && this.recMusic) { if (this.musicOn) this.playMusic(); else this.mel.pause(); }
    return this.musicOn;
  }
  pause(p) {
    if (!this.ctx) return; const t = this.ctx.currentTime;
    this.eg.gain.setTargetAtTime(0, t, 0.05); this.sg.gain.setTargetAtTime(0, t, 0.05);
    for (const k of ['engine_idle', 'engine_run', 'skid', 'siren', 'pump', 'wet', 'ev_motor', 'ev_charge', 'burn', 'alarm']) if (this.L[k]) this.L[k].g.gain.setTargetAtTime(0, t, 0.08);
    if (p) { this.alarmUntil = 0; if (this.bk) this.bk.a.pause(); for (const k of ['amb_arcade', 'amb_cafe']) if (this.L[k]) this.L[k].g.gain.setTargetAtTime(0, t, 0.08); }
    if (this.evg) this.evg.gain.setTargetAtTime(0, t, 0.08); if (this.cg) this.cg.gain.setTargetAtTime(0, t, 0.08);
    if (this.srg) this.srg.gain.setTargetAtTime(0, t, 0.05); if (this.pg) this.pg.gain.setTargetAtTime(0, t, 0.05); if (this.chg) this.chg.gain.setTargetAtTime(0, t, 0.05);
    this.paused = p;
    if (!p) { if (this.pumpOn) this.pump(true); if (this.chargeOn) this.charge(true); }
  }
  // Концерт у «Рио», как он слышен с улицы: издалека — глухой бит и бас, ближе — хлопки, тарелки и гул толпы.
  // k: 0…1 — насколько близко машина. Пока из кода (записей нет). Радио рядом с концертом делается тише
  concert(k) {
    const c = this.ctx; k = this.paused ? 0 : Math.max(0, Math.min(1, k)); this.concertK = k; if (!c || (!this.cg && k <= 0)) return;
    const t = c.currentTime;
    if (!this.cg) {
      this.cf = c.createBiquadFilter(); this.cf.type = 'lowpass'; this.cf.frequency.value = 300; this.cg = c.createGain(); this.cg.gain.value = 0; this.cf.connect(this.cg); this.cg.connect(this.sfx);
      const ns = c.createBufferSource(); ns.buffer = this.noiseBuf; ns.loop = true; ns.playbackRate.value = 0.8; const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1150; bp.Q.value = 0.55;
      this.crowd = c.createGain(); this.crowd.gain.value = 0.05; const lfo = c.createOscillator(); lfo.frequency.value = 0.23; const lg = c.createGain(); lg.gain.value = 0.022; lfo.connect(lg); lg.connect(this.crowd.gain); lfo.start();
      ns.connect(bp); bp.connect(this.crowd); this.crowd.connect(this.cf); ns.start();
      this.cnext = t + 0.1; this.cstep = 0;
    }
    this.cg.gain.setTargetAtTime(k * 0.5, t, 0.3);
    this.cf.frequency.setTargetAtTime(260 + 3400 * k * k, t, 0.3); // издалека доходит один бас
    const duck = 1 - 0.65 * k; if (Math.abs(duck - (this.duck == null ? 1 : this.duck)) > 0.02) { this.duck = duck; this.mus.gain.setTargetAtTime(this.muted || !this.musicOn ? 0 : this.mv * MUS * duck, t, 0.35); }
    if (k <= 0.01 || c.state !== 'running') { this.cnext = Math.max(this.cnext, t + 0.1); return; }
    const S16 = 60 / 124 / 4; if (this.cnext < t - 0.5) this.cnext = t + 0.05;
    while (this.cnext < t + 0.3) { this.cseq(this.cstep, this.cnext, S16); this.cstep++; this.cnext += S16; }
  }
  // такт концерта: ля минор (Am Am F G), бочка в каждую долю
  cseq(st, t, S) {
    const bar = Math.floor(st / 16), s = st % 16, root = [45, 45, 41, 43][bar % 4], out = this.cf;
    if (s % 4 === 0) this.tone('sine', 150, 44, t, 0.24, 0.9, out);
    if (s % 4 === 2) this.tone('sawtooth', mtof(root), mtof(root), t, S * 1.8, 0.3, out);
    if (s === 4 || s === 12) this.noise(t, 0.13, 0.26, 'bandpass', 1700, 0.9, out);
    if (s % 2 === 1) this.noise(t, 0.04, 0.06, 'highpass', 7600, 0.7, out);
    if (s === 0 && bar % 2 === 0) for (const n of [root + 12, root + (root === 45 ? 15 : 16), root + 19]) this.tone('triangle', mtof(n + 12), mtof(n + 12), t, S * 6, 0.07, out, 0.02);
    if (s === 0 && bar % 8 === 7) this.noise(t, 2.4, 0.22, 'bandpass', 1500, 0.5, out); // раз в восемь тактов толпа взрывается
    this.cbars = bar + 1;
  }
  // горящая машина рядом: level 0…1 — насколько близко, pan — с какой стороны. Запись треска; пока её нет — редкие вспышки из кода
  burn(level, pan = 0) {
    this.burnK = level; const c = this.ctx; if (!c || this.paused) return; const t = c.currentTime, L = this.L.burn;
    if (L) { L.g.gain.setTargetAtTime(Math.max(0, Math.min(1, level)) * 0.95, t, 0.3); if (L.pan) L.pan.pan.setTargetAtTime(pan, t, 0.2); return; }
    if (level > 0.05 && t > (this.burnNext || 0)) { this.burnNext = t + 0.5 + Math.random(); this.play('fire', level, pan); }
  }
  // автосигнализация: воет sec секунд и стихает. false — записи нет (тогда — короткий сигнал из кода)
  alarm(sec = 6, vol = 1, pan = 0) {
    const c = this.ctx; if (!c) return false; const t = c.currentTime, L = this.L.alarm; this.alarmUntil = t + sec; this.alarmVol = 0.8 * vol;
    if (!L) return !!(MAN.loops.alarm && this.raw.alarm); // запись ещё раскодируется — заиграет, как только будет готова (startLoop)
    const g = L.g.gain; g.cancelScheduledValues(t); g.setTargetAtTime(this.alarmVol, t, 0.03); g.setTargetAtTime(0, t + sec, 0.35); if (L.pan) L.pan.pan.setValueAtTime(Math.max(-1, Math.min(1, pan)), t);
    return true;
  }
  // пространство: 'open' — город; 'hall' — зал гаража: ко всем звукам добавляется отзвук помещения
  space(kind) {
    if (kind === this.spaceK) return; const was = this.spaceK; this.spaceK = kind; const c = this.ctx; if (!c) return; const t = c.currentTime;
    if (kind === 'bridge' || was === 'bridge') this.bridge(kind === 'bridge');
    if (kind === 'bridge') return;
    clearTimeout(this.revOff);
    if (kind === 'hall') {
      if (!this.rev) { this.rev = c.createConvolver(); this.rev.buffer = this.room(1.4); this.revg = c.createGain(); this.revg.gain.value = 0; this.sfx.connect(this.rev); this.rev.connect(this.revg); this.revg.connect(this.master); }
      this.revg.gain.setTargetAtTime(0.32, t, 0.25);
    } else if (this.rev) { // хвост отзвука затихает, потом свёртка отключается — в городе она не нужна
      this.revg.gain.setTargetAtTime(0, t, 0.2);
      this.revOff = setTimeout(() => { if (this.spaceK !== 'hall' && this.rev) { try { this.sfx.disconnect(this.rev); } catch (e) { /* уже отключена */ } this.rev = null; this.revg = null; } }, 2500);
    }
  }
  // под мостом (этап 18): у звуков города срезаны верхи, к ним — короткий отзвук свода; вышел — через пару секунд свёртка отключается
  bridge(on) {
    const c = this.ctx; if (!c || !this.muff) return; const t = c.currentTime; clearTimeout(this.brevOff);
    this.muff.frequency.cancelScheduledValues(t); this.muff.frequency.setTargetAtTime(on ? BRIDGE.lp : 20000, t, on ? 0.15 : 0.3);
    if (on && !this.brev) { this.brev = c.createConvolver(); this.brev.buffer = this.room(BRIDGE.room); this.brevg = c.createGain(); this.brevg.gain.value = 0; this.sfx.connect(this.brev); this.brev.connect(this.brevg); this.brevg.connect(this.muff); }
    if (this.brevg) this.brevg.gain.setTargetAtTime(on ? BRIDGE.rev : 0, t, 0.2);
    if (!on && this.brev) this.brevOff = setTimeout(() => { if (this.spaceK !== 'bridge' && this.brev) { try { this.sfx.disconnect(this.brev); } catch (e) { /* уже отключена */ } this.brev = null; this.brevg = null; } }, 2500);
  }
  // отклик помещения для отзвука: шум с затуханием, ранние отражения чуть громче
  room(sec) {
    const c = this.ctx, n = Math.floor(c.sampleRate * sec), b = c.createBuffer(2, n, c.sampleRate), a = Math.floor(c.sampleRate * 0.008);
    for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); for (let i = 0; i < n; i++) { const u = i / n; d[i] = (Math.random() * 2 - 1) * Math.pow(1 - u, 2.6) * (i < a ? i / a : 1) * (u < 0.06 ? 1.6 : 1); } }
    return b;
  }
  // голос (полиция, прохожие): не чаще раза в gap секунд — двое разом не кричат
  voiceOk(gap) { const t = this.ctx.currentTime; if (t < (this.vNext || 0)) return false; this.vNext = t + gap; return true; }
  has(name) { return !!(this.bank && MAN.sfx[name]); }
  hasLoop(k) { return !!this.L[k]; }
  // ---------- улицы и магазины (этап 29) ----------
  // голос прохожего или продавца: своя дорожка, только английская; говорят и двое разом, громкость и сторона — по месту. → сколько длится, с (0 — записи нет)
  street(id, vol = 1, pan = 0, delay = 0) {
    const M = MAN.street, v = M && M.lines[id]; if (!v) return 0; this.said = (this.said || 0) + 1; this.lastSaid = id; if (!this.ctx || !this.sbank || vol < 0.03 || this.muted) return v[1]; const c = this.ctx, at = c.currentTime + Math.max(0, delay);
    this.sclip(id, v).then(k => { const s = c.createBufferSource(), g = c.createGain(); s.buffer = k.ab; g.gain.value = (v[2] == null ? 0.7 : v[2]) * vol; s.connect(g); if (pan && c.createStereoPanner) { const sp = c.createStereoPanner(); sp.pan.value = Math.max(-1, Math.min(1, pan)); g.connect(sp); sp.connect(this.sfx); } else g.connect(this.sfx); const t = Math.max(c.currentTime, at); if (k.dur) s.start(t, k.off, k.dur); else s.start(t, k.off); this.splayed = (this.splayed || 0) + 1; }).catch(e => console.warn('Реплика ' + id + ' не сыграна.', e && e.message)); return v[1];
  }
  // ---------- большие налёты (этап 30) ----------
  // дорожка голосов налётов (около 5 МБ) загружается, только когда налёты открылись
  needHeist() { if (!MAN.heist || this.hload) return this.hload; return (this.hload = fetch(BASE + MAN.heist.file).then(r => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); }).then(b => { this.hbank = b; return true; }).catch(e => { console.warn('голоса налётов', e && e.message); this.hload = null; return false; })); }
  // реплика налёта: lead — говорит герой сцены (прежняя реплика обрывается, по громкости двигаются губы). → сколько длится, с (0 — записи нет)
  heistSay(id, vol = 1, pan = 0, delay = 0, lead = false) {
    const M = MAN.heist, v = M && M.lines[id]; this.hsaid = (this.hsaid || 0) + 1; this.lastH = id; if (!v) return 0; if (!this.hbank) this.needHeist(); if (!this.ctx || !this.hbank || vol < 0.03 || this.muted) return v[1]; const c = this.ctx, at = c.currentTime + Math.max(0, delay); if (lead) this.hush(); const tok = this.vtok;
    this.hclip(id, v).then(k => {
      if (lead && tok !== this.vtok) return; const s = c.createBufferSource(), g = c.createGain(); s.buffer = k.ab; g.gain.value = (v[2] == null ? 0.7 : v[2]) * vol; s.connect(g); if (pan && c.createStereoPanner) { const sp = c.createStereoPanner(); sp.pan.value = Math.max(-1, Math.min(1, pan)); g.connect(sp); sp.connect(this.sfx); } else g.connect(this.sfx);
      const t = Math.max(c.currentTime, at); if (k.dur) s.start(t, k.off, k.dur); else s.start(t, k.off); this.hplayed = (this.hplayed || 0) + 1; if (lead) { const an = c.createAnalyser(); an.fftSize = 512; s.connect(an); s.onended = () => { if (this.vsrc && this.vsrc.s === s) this.vsrc = null; }; this.vsrc = { s, g, an, t, id }; }
    }).catch(e => console.warn('Реплика налёта ' + id + ' не сыграна.', e && e.message)); return v[1];
  }
  hclip(id, v) {
    const C = this.hclips || (this.hclips = new Map()), hit = C.get(id); if (hit) { C.delete(id); C.set(id, hit); return hit; } const B = this.hbank, H = MAN.heist.head, whole = () => (this.hwhole || (this.hwhole = this.dec(B.slice(0)))).then(ab => ({ ab, off: v[0], dur: v[1] }));
    const pr = this.hprobe || (this.hprobe = this.dec(B.slice(H[0], H[1])).then(ab => { const d = ab.getChannelData(0); let mi = 0, mv = 0; for (let i = 0; i < d.length; i++) { const q = Math.abs(d[i]); if (q > mv) { mv = q; mi = i; } } const sh = mi / ab.sampleRate - H[2]; if (mv < 0.08 || Math.abs(sh) > 0.06) throw new Error('метка не на месте'); return sh; }));
    const p = pr.then(sh => this.dec(B.slice(v[3], v[4])).then(ab => ({ ab, off: Math.max(0, v[5] + sh - 0.05), dur: 0 }))).catch(whole); C.set(id, p); if (C.size > 10) C.delete(C.keys().next().value); return p;
  }
  // реплика раскодируется отдельным куском, как в clip(); не вышло — вся дорожка (минута)
  sclip(id, v) {
    const C = this.sclips || (this.sclips = new Map()), hit = C.get(id); if (hit) { C.delete(id); C.set(id, hit); return hit; }
    const M = MAN.street, H = M.head, whole = () => (this.swhole || (this.swhole = this.dec(this.sbank.slice(0)))).then(ab => ({ ab, off: v[0], dur: v[1] }));
    const pr = this.sprobe || (this.sprobe = this.dec(this.sbank.slice(H[0], H[1])).then(ab => { const d = ab.getChannelData(0); let mi = 0, mv = 0; for (let i = 0; i < d.length; i++) { const q = Math.abs(d[i]); if (q > mv) { mv = q; mi = i; } } const sh = mi / ab.sampleRate - H[2]; if (mv < 0.08 || Math.abs(sh) > 0.06) throw new Error('метка не на месте'); return sh; }));
    const p = pr.then(sh => this.dec(this.sbank.slice(v[3], v[4])).then(ab => ({ ab, off: Math.max(0, v[5] + sh - 0.05), dur: 0 }))).catch(whole); C.set(id, p); if (C.size > 10) C.delete(C.keys().next().value); return p;
  }
  // гитара уличного музыканта: свой плеер (запись в память не раскодируется), level 0…1 — по расстоянию
  busk(level, pan = 0) {
    const c = this.ctx, m = MAN.music.busker; this.buskK = level; if (!c || !m) return; let B = this.bk;
    if (!B) { if (level <= 0) return; const a = new Audio(); a.preload = 'auto'; a.loop = true; const g = c.createGain(); g.gain.value = 0; try { c.createMediaElementSource(a).connect(g); } catch (e) { return; } B = this.bk = { a, g }; if (c.createStereoPanner) { B.p = c.createStereoPanner(); g.connect(B.p); B.p.connect(this.sfx); } else g.connect(this.sfx); a.src = BASE + m.file; }
    B.g.gain.setTargetAtTime(Math.max(0, level) * (m.gain || 1), c.currentTime, 0.2); if (B.p) B.p.pan.setTargetAtTime(Math.max(-1, Math.min(1, pan)) * 0.7, c.currentTime, 0.1);
    if (level > 0.01) { if (B.a.paused && !this.muted) { const p = B.a.play(); if (p && p.catch) p.catch(() => {}); } } else if (!B.a.paused) { clearTimeout(B.off); B.off = setTimeout(() => { if (!(this.buskK > 0.01)) B.a.pause(); }, 700); }
  }
  // тема налёта (этап 30): свой плеер по кругу, level 0…1. Тихо — играет, при тревоге уступает музыке погони
  tense(level) {
    const c = this.ctx, m = MAN.music.heist; if (!c || !m) return; if (this.muted || !this.musicOn || this.mv <= 0.001) level = 0; if (this.tenseK === level && !(level > 0.01 && this.tn && this.tn.a.paused)) return; this.tenseK = level; let B = this.tn;
    if (!B) { if (level <= 0) return; const a = new Audio(); a.preload = 'auto'; a.loop = true; const g = c.createGain(); g.gain.value = 0; try { c.createMediaElementSource(a).connect(g); } catch (e) { return; } g.connect(this.hbus || this.master); B = this.tn = { a, g }; a.src = BASE + m.file; }
    B.g.gain.setTargetAtTime(level * (m.gain || 1), c.currentTime, level > 0 ? 0.5 : 0.25); if (level > 0.01) { clearTimeout(B.off); if (B.a.paused) { const p = B.a.play(); if (p && p.catch) p.catch(() => {}); } } else if (!B.a.paused) { clearTimeout(B.off); B.off = setTimeout(() => { if (!(this.tenseK > 0.01)) B.a.pause(); }, 1200); }
  }
  // фон магазина: автоматы или посуда и негромкий гул; kind = null — тишина
  shopAmb(kind) { this.loop('amb_arcade', kind === 'arcade' ? 0.9 : 0, 0, 0.4); this.loop('amb_cafe', kind === 'cafe' || kind === 'diner' || kind === 'bar' ? 0.8 : 0, 0, 0.4); }
  manifest() { return MAN; } // для проверок
  // сирена патруля: level 0…1 — насколько близко, pan — с какой стороны. Запись; пока её нет — вой из кода
  siren(level, pan = 0) {
    this.sirenK = level; const c = this.ctx; if (!c || this.paused) return; const t = c.currentTime, L = this.L.siren;
    if (L) { L.g.gain.setTargetAtTime(level * 0.9, t, 0.12); if (L.pan) L.pan.pan.setTargetAtTime(pan, t, 0.1); if (this.srg) this.srg.gain.setTargetAtTime(0, t, 0.05); return; }
    if (!this.srg) {
      if (level <= 0) return;
      const o = c.createOscillator(), f = c.createBiquadFilter(), g = this.srg = c.createGain(), lfo = c.createOscillator(), lg = c.createGain();
      o.type = 'sawtooth'; o.frequency.value = 980; lfo.type = 'triangle'; lfo.frequency.value = 0.34; lg.gain.value = 370; lfo.connect(lg); lg.connect(o.frequency);
      f.type = 'bandpass'; f.frequency.value = 1100; f.Q.value = 0.9; g.gain.value = 0; o.connect(f); f.connect(g);
      if (c.createStereoPanner) { this.srp = c.createStereoPanner(); g.connect(this.srp); this.srp.connect(this.sfx); } else g.connect(this.sfx);
      o.start(); lfo.start();
    }
    this.srg.gain.setTargetAtTime(level * 0.085, t, 0.12); if (this.srp) this.srp.pan.setTargetAtTime(pan, t, 0.1);
  }
  // петля с громкостью level (0…1) и стороной pan; false — записи нет (этап 9: вертолёт, сирена скорой, магазинная сигнализация)
  loop(k, level, pan = 0, tau = 0.15, gain = 0.9) {
    this[k + 'K'] = level; const c = this.ctx; if (!c || this.paused) return false; const L = this.L[k]; if (!L) return false; const t = c.currentTime;
    L.g.gain.setTargetAtTime(Math.max(0, Math.min(1, level)) * gain, t, tau); if (L.pan) L.pan.pan.setTargetAtTime(Math.max(-1, Math.min(1, pan)), t, 0.1); return true;
  }
  wind(level) { return this.loop('wind', level, 0, 0.25, 0.8); } // этап 26
  heli(level, pan = 0) { return this.loop('heli', level, pan, 0.2, 0.95); }
  ambSiren(level, pan = 0) { return this.loop('siren_amb', level, pan, 0.12, 0.85); }
  shopAlarm(level, pan = 0) { return this.loop('alarm_shop', level, pan, 0.06, 0.9); }
  // мотор катера (этап 9): холостые и ход — свои записи; пока их нет — гул машины
  boat(sf, thr, on) {
    const c = this.ctx; if (!c || this.paused) return; const L = this.L, idle = L.boat_idle, run = L.boat_run, t = c.currentTime;
    if (!idle || !run) { this.engine(sf, thr, 0, on); return; }
    if (on) this.engine(0, 0, 0, false);
    if (!on) { for (const x of [idle, run]) x.g.gain.setTargetAtTime(0, t, 0.15); return; }
    const s = Math.min(1, Math.max(0, sf)), mix = Math.min(1, s * 3 + Math.max(0, thr) * 0.5);
    run.s.playbackRate.setTargetAtTime(0.7 + s * 0.55 + Math.max(0, thr) * 0.08, t, 0.12); run.g.gain.setTargetAtTime(mix * (0.5 + Math.max(0, thr) * 0.45), t, 0.12);
    idle.s.playbackRate.setTargetAtTime(1 + mix * 0.25, t, 0.12); idle.g.gain.setTargetAtTime((1 - mix) * 0.7, t, 0.15);
  }
  // колонка на заправке гудит, пока льётся топливо
  pump(on) {
    this.pumpOn = !!on; const c = this.ctx; if (!c) return; const t = c.currentTime, L = this.L.pump;
    if (L) { L.g.gain.setTargetAtTime(on ? 0.8 : 0, t, 0.08); return; }
    if (!this.pg) { if (!on) return; const s = c.createBufferSource(), f = c.createBiquadFilter(), g = this.pg = c.createGain(); s.buffer = this.noiseBuf; s.loop = true; f.type = 'bandpass'; f.frequency.value = 420; f.Q.value = 1.6; g.gain.value = 0; s.connect(f); f.connect(g); g.connect(this.sfx); s.start(); }
    this.pg.gain.setTargetAtTime(on ? 0.09 : 0, t, 0.08);
  }
  // зарядка гудит, пока идёт ток: запись ev_charge, без неё — тихий гул из кода
  charge(on) {
    this.chargeOn = !!on; const c = this.ctx; if (!c) return; const t = c.currentTime, L = this.L.ev_charge;
    if (L) { L.g.gain.setTargetAtTime(on && !this.paused ? 0.85 : 0, t, 0.1); return; }
    if (!this.chg) { if (!on) return; const o = c.createOscillator(), g = this.chg = c.createGain(); o.type = 'sine'; o.frequency.value = 100; g.gain.value = 0; o.connect(g); g.connect(this.sfx); o.start(); }
    this.chg.gain.setTargetAtTime(on && !this.paused ? 0.03 : 0, t, 0.1);
  }
  // шелест шин по мокрой дороге: k 0…1 — насколько мокро и быстро (только запись, без неё — тишина)
  wetRoad(k) { this.wetK = k; const c = this.ctx, L = this.L.wet; if (c && L && !this.paused) L.g.gain.setTargetAtTime(Math.max(0, Math.min(1, k)) * 0.75, c.currentTime, 0.15); }
  engine(sf, thr, skid, on) {
    const c = this.ctx; if (!c || this.paused) return; const t = c.currentTime;
    const L = this.L, run = L.engine_run, idle = L.engine_idle, sk = L.skid;
    if (!on) { this.eg.gain.setTargetAtTime(0, t, 0.1); this.sg.gain.setTargetAtTime(0, t, 0.1); if (this.evg) this.evg.gain.setTargetAtTime(0, t, 0.1); for (const x of [run, idle, sk, L.ev_motor]) if (x) x.g.gain.setTargetAtTime(0, t, 0.1); return; }
    const s = Math.min(0.999, Math.max(0, sf)), gear = Math.floor(s * 4), g = s * 4 - gear, rpm = gear === 0 ? 0.18 + 0.82 * g : 0.42 + 0.58 * g;
    const skv = Math.max(0, Math.min(1, (skid - 2.4) / 5));
    if (sk) { sk.g.gain.setTargetAtTime(skv * 0.9, t, 0.05); this.sg.gain.setTargetAtTime(0, t, 0.05); } else this.sg.gain.setTargetAtTime(skv * 0.13, t, 0.05);
    const em = L.ev_motor;
    if (this.ev && em) { // электромотор (запись ev_motor): тихий свист, выше с набором скорости; мотора и холостых не слышно
      em.s.playbackRate.setTargetAtTime(0.62 + s * 0.85 + Math.max(0, thr) * 0.08, t, 0.09);
      em.g.gain.setTargetAtTime(s > 0.012 || thr > 0.05 ? 0.22 + s * 0.42 + Math.max(0, thr) * 0.2 : 0, t, 0.12);
      if (this.evg) this.evg.gain.setTargetAtTime(0, t, 0.1);
      for (const x of [run, idle]) if (x) x.g.gain.setTargetAtTime(0, t, 0.1); this.eg.gain.setTargetAtTime(0, t, 0.05);
      this.evRec = true; return;
    }
    this.evRec = false; if (em) em.g.gain.setTargetAtTime(0, t, 0.1);
    if (this.ev) { // электромотор из кода — пока запись не загрузилась
      if (!this.evg) { const o1 = this.evo = c.createOscillator(), o2 = this.evo2 = c.createOscillator(), f = c.createBiquadFilter(), g = this.evg = c.createGain(); o1.type = 'sine'; o2.type = 'triangle'; f.type = 'lowpass'; f.frequency.value = 2600; g.gain.value = 0; const g2 = c.createGain(); g2.gain.value = 0.35; o1.connect(f); o2.connect(g2); g2.connect(f); f.connect(g); g.connect(this.sfx); o1.start(); o2.start(); }
      const f0 = 170 + s * 640 + Math.max(0, thr) * 70;
      this.evo.frequency.setTargetAtTime(f0, t, 0.09); this.evo2.frequency.setTargetAtTime(f0 * 2.01, t, 0.09);
      this.evg.gain.setTargetAtTime(s > 0.012 || thr > 0.05 ? 0.014 + s * 0.022 + Math.max(0, thr) * 0.024 : 0, t, 0.1);
      for (const x of [run, idle]) if (x) x.g.gain.setTargetAtTime(0, t, 0.1); this.eg.gain.setTargetAtTime(0, t, 0.05);
      return;
    }
    if (this.evg) this.evg.gain.setTargetAtTime(0, t, 0.1);
    if (run) { // записанный мотор: холостые плавно сменяются ходом, высота — по оборотам
      const mix = Math.min(1, s * 6 + Math.max(0, thr) * 0.6);
      // запись «на ходу» сделана примерно на 3900 об/мин; скорость проигрывания 0,65…1,33 — это около 2500…5200 об/мин
      run.s.playbackRate.setTargetAtTime(0.52 + rpm * 0.72 + gear * 0.03, t, 0.07);
      const live = this.engOn ? Math.max(0, Math.min(1, (t - this.engOn) / 0.6)) : 1; // после запуска мотор «схватывает» не сразу
      run.g.gain.setTargetAtTime(live * mix * (0.44 + Math.max(0, thr) * 0.52 + s * 0.16), t, 0.08); // под газом мотор громче, накатом — тише
      if (idle) { idle.g.gain.setTargetAtTime(live * (1 - mix) * 0.56, t, 0.1); idle.s.playbackRate.setTargetAtTime(1 + mix * 0.3, t, 0.1); } // трогаемся — холостые чуть подхватывают обороты
      this.eg.gain.setTargetAtTime(0, t, 0.05); return;
    }
    const f = 44 + rpm * 78 + gear * 5;
    this.eo1.frequency.setTargetAtTime(f, t, 0.06); this.eo2.frequency.setTargetAtTime(f * 0.5, t, 0.06);
    this.ef.frequency.setTargetAtTime(380 + rpm * 700 + Math.max(0, thr) * 700, t, 0.08);
    this.eg.gain.setTargetAtTime(0.028 + Math.max(0, thr) * 0.04 + s * 0.012, t, 0.08);
  }
  env(g, t, a, d, peak) { g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); }
  tone(type, f0, f1, t, dur, peak, out, a = 0.005) { const c = this.ctx, o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.setValueAtTime(f0, t); if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + dur); this.env(g, t, a, dur, peak); o.connect(g); g.connect(out || this.sfx); o.start(t); o.stop(t + dur + a + 0.05); return g; }
  noise(t, dur, peak, type, freq, q, out) { const c = this.ctx, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.noiseBuf; s.loop = true; f.type = type; f.frequency.value = freq; f.Q.value = q || 0.7; this.env(g, t, 0.002, dur, peak); s.connect(f); f.connect(g); g.connect(out || this.sfx); s.start(t, Math.random()); s.stop(t + dur + 0.05); }
  play(name, k = 1, pan = 0) {
    this.plays[name] = (this.plays[name] || 0) + 1;
    const c = this.ctx; if (!c) return; const t = c.currentTime + 0.005;
    const R = (n, v, r, p) => this.one(n, v, r, p), jit = (a) => 1 - a / 2 + Math.random() * a;
    let out = this.sfx; if (pan && c.createStereoPanner && !this.muted) { const sp = c.createStereoPanner(); sp.pan.value = Math.max(-1, Math.min(1, pan)); sp.connect(this.sfx); out = sp; }
    if (SHOUT.test(name)) { if (this.has(name) && this.voiceOk(name === 'cop_box' ? 3 : 1.4)) R(name, k, 1, pan); return; } // крики банд и рупор (этапы 25–26)
    if (NEW[name] !== undefined) { if (R(name, k, jit(name === 'passby' ? 0.2 : 0.08), pan)) return; if (!NEW[name]) return; name = NEW[name]; } // записи этапов 25–26; нет записи — похожий синтез
    switch (name) { // запись; если её нет — ниже синтез
      case 'click': if (R('ui_click')) return; break;
      case 'deny': if (R('ui_deny')) return; break;
      case 'offer': case 'accept': case 'cash': case 'horn': if (R(name)) return; break;
      case 'whistle': case 'ticket': case 'nozzle': case 'pump_ding': case 'stall': case 'tow': if (R(name, k, 1, pan)) return; break;
      case 'ev_plug': if (R('ev_plug', k, jit(0.06), pan)) return; break;
      case 'ev_charged': if (R('ev_charged')) { this.one('ev_charged', 1, 1.26, 0, t + 0.2); return; } break; // два писка, второй выше
      case 'repair': if (R('repair', 1, jit(0.08))) return; break;
      case 'thunder': if (R('thunder', Math.min(1.1, 0.4 + k * 0.7), jit(0.1), pan)) return; break;
      case 'buy': if (R('cash')) { R('fanfare'); return; } break;
      case 'upgrade': if (R('upgrade')) return; name = 'buy'; break;
      case 'door_open': case 'door_close': case 'trunk_open': case 'trunk_close': if (R(name, 1, jit(0.1))) return; name = 'door'; break;
      case 'curb': if (R('curb', Math.min(1.2, 0.5 + k * 0.6), jit(0.12))) return; break;
      case 'crash': if (R(k > 0.5 ? 'crash_heavy' : 'crash_light', Math.min(1.2, 0.5 + k * 0.6), jit(0.14))) return; break;
      case 'honk': if (R('honk', Math.min(1, 0.25 + k), 0.9 + Math.random() * 0.25, pan)) return; break;
      case 'eh': if (R(Math.random() < 0.5 ? 'hey_man' : 'hey_woman', 1, jit(0.1), pan)) return; break;
      case 'scream': { // k > 0 — кричит женщина: иногда — «Помогите!»
        const f = k > 0;
        if (f && Math.random() < 0.3 && this.has('help') && this.voiceOk(1.8) && R('help', 0.9, jit(0.05), pan)) return;
        if (R(f ? 'scream_f' : 'scream_m', 0.8, jit(0.12), pan)) return;
        if (R(f ? 'hey_woman' : 'hey_man', 0.9, 1.15 + Math.random() * 0.25, pan)) return; name = 'eh'; break;
      }
      case 'gun_alert': // «Он с пистолетом!» — прохожая видит оружие
        if (this.has('gun_alert') && this.voiceOk(1.8) && R('gun_alert', 0.9, jit(0.05), pan)) return;
        if (R('scream_f', 0.8, jit(0.12), pan)) return; name = 'eh'; break;
      case 'cop_foot': case 'cop_car': // «Стоять! Полиция!», рупор патрульной машины; без записи — молча
        if (this.has(name) && this.voiceOk(2.4)) R(name, k, 1, pan); return;
      case 'shot': case 'smg': case 'rifle': case 'shotgun': case 'explode': if (R(name, k, jit(0.08), pan)) return; break;
      case 'glass': case 'ping': case 'clang': case 'wood': case 'punch': case 'thud': case 'swing': case 'empty': case 'fire': case 'bag': if (R(name, k, jit(0.1), pan)) return; break;
      case 'notes': R('notes', k, jit(0.08), pan); return; // шелест купюр — только записью: без неё хватает кассы
      case 'busted': if (R('busted')) { if (!this.sting('busted', 0.45)) for (const [f, d] of [[392, 0], [311, 0.18], [233, 0.36]]) this.tone('square', f, f, t + 0.5 + d, 0.16, 0.07); return; } break; // наручники, потом музыкальный сигнал (этап 18) или прежний
      case 'wasted': if (this.sting('wasted')) return; break; // «Потрачено» — музыкальный сигнал (этап 18); нет его — прежний синтез
      case 'clear': if (this.sting('lost')) return; break; // оторвались от погони
      case 'alarm': if (this.alarm(6, k, pan)) return; name = 'shop_alarm'; break; // автосигнализация воет 6 с
      case 'mission': if (R('fanfare')) return; name = 'buy'; break;
      case 'jack': R('door_open', 1, jit(0.1)); return;
      case 'splash': if (R('splash')) return; this.noise(t, 0.5, 0.3, 'lowpass', 900); return;
      case 'dive': if (R('dive', k, jit(0.08), pan) || R('splash', k, 1, pan)) return; this.noise(t, 0.5, 0.3, 'lowpass', 900); return; // прыжок в воду (этап 9)
      case 'stroke': R('stroke', k, jit(0.12), pan); return; // гребок — только записью
      case 'tire_pop': if (R('tire_pop', k, jit(0.08), pan)) return; this.noise(t, 0.12, 0.5 * k, 'lowpass', 1600, 0.7, out); this.noise(t + 0.08, 0.5, 0.12 * k, 'bandpass', 3000, 1, out); return;
      case 'shutter': if (R('shutter', k, jit(0.06), pan)) return; this.noise(t, 0.04, 0.12 * k, 'highpass', 3500, 0.7, out); return;
      case 'radio_block': case 'radio_heli': case 'radio_swat': case 'radio_lost': case 'radio_pit': case 'radio_box': case 'radio_head': // рация полиции: не чаще раза в три секунды
        if (this.has(name) && this.voiceOk(3)) { R(name, k); return; } name = 'radio'; break;
      case 'heli_mega': case 'swat_shout': case 'booth_call': case 'gang1_a': case 'gang1_b': case 'gang2_a': case 'gang2_b':
        if (this.has(name) && this.voiceOk(1.6)) R(name, k, 1, pan); return;
      case 'engine_start': if (R('engine_start')) this.engOn = c.currentTime + 0.5; else if (!this.bank && this.raw.sfx) this.wantStart = c.currentTime; return; // пока крутит стартер, гул мотора выжидает
    }
    switch (name) {
      case 'click': this.tone('sine', 900, 620, t, 0.05, 0.12); break;
      case 'deny': this.tone('square', 170, 120, t, 0.14, 0.09); break;
      case 'offer': this.tone('triangle', 880, 880, t, 0.22, 0.2); this.tone('triangle', 1174.7, 1174.7, t + 0.13, 0.32, 0.2); this.tone('sine', 1760, 1760, t + 0.13, 0.4, 0.06); break;
      case 'accept': [659.3, 880, 1318.5].forEach((f, i) => this.tone('triangle', f, f, t + i * 0.07, 0.12, 0.16)); break;
      case 'cash': this.noise(t, 0.04, 0.3, 'highpass', 5000); this.tone('sine', 1568, 1568, t + 0.03, 0.5, 0.2); this.tone('sine', 2093, 2093, t + 0.1, 0.6, 0.18); this.tone('triangle', 1046.5, 1046.5, t + 0.1, 0.35, 0.08); this.noise(t + 0.16, 0.05, 0.12, 'bandpass', 3200, 3); break;
      case 'buy': [523.3, 659.3, 784, 1046.5, 1318.5].forEach((f, i) => this.tone('triangle', f, f, t + i * 0.08, 0.3, 0.16)); this.tone('sine', 2093, 2093, t + 0.4, 0.7, 0.1); break;
      case 'door': this.tone('sine', 130, 60, t, 0.09, 0.3); this.noise(t, 0.03, 0.12, 'lowpass', 1400); break;
      case 'curb': this.tone('sine', 95, 50, t, 0.07, 0.22 * k); break;
      case 'crash': this.noise(t, 0.26, 0.5 * k, 'lowpass', 700); this.tone('sine', 90, 38, t, 0.22, 0.5 * k); this.noise(t, 0.08, 0.2 * k, 'bandpass', 2600, 1.5); break;
      case 'horn': { const g = this.tone('sawtooth', 392, 392, t, 0.34, 0.11, null, 0.02); void g; this.tone('sawtooth', 494, 494, t, 0.34, 0.1, null, 0.02); break; }
      case 'honk': this.tone('sawtooth', 349, 349, t, 0.26, 0.07 * k, null, 0.02); this.tone('sawtooth', 440, 440, t, 0.26, 0.06 * k, null, 0.02); break;
      case 'eh': this.tone('triangle', 520, 380, t, 0.16, 0.1); break;
      // ---- звуки боя и погони (синтез; записей пока нет) ----
      case 'shot': this.noise(t, 0.07, 0.55 * k, 'bandpass', 1700, 0.6, out); this.tone('square', 240, 60, t, 0.06, 0.26 * k, out); this.noise(t + 0.02, 0.24, 0.13 * k, 'lowpass', 800, 0.7, out); break;
      case 'smg': this.noise(t, 0.045, 0.42 * k, 'bandpass', 2300, 0.7, out); this.tone('square', 300, 90, t, 0.04, 0.18 * k, out); break;
      case 'rifle': this.noise(t, 0.06, 0.6 * k, 'bandpass', 1500, 0.6, out); this.tone('square', 210, 50, t, 0.07, 0.3 * k, out); this.noise(t + 0.02, 0.3, 0.16 * k, 'lowpass', 700, 0.7, out); break;
      case 'shotgun': this.noise(t, 0.16, 0.8 * k, 'lowpass', 1300, 0.7, out); this.tone('sine', 130, 40, t, 0.2, 0.5 * k, out); this.noise(t + 0.03, 0.4, 0.2 * k, 'lowpass', 600, 0.7, out); this.tone('square', 310, 170, t + 0.42, 0.05, 0.07 * k, out); this.noise(t + 0.42, 0.04, 0.1 * k, 'bandpass', 2200, 2, out); break;
      case 'punch': this.tone('sine', 170, 70, t, 0.07, 0.4 * k, out); this.noise(t, 0.05, 0.22 * k, 'bandpass', 900, 1, out); break;
      case 'swing': this.noise(t, 0.12, 0.08 * k, 'bandpass', 1400, 1.4, out); break;
      case 'ping': this.noise(t, 0.03, 0.2 * k, 'bandpass', 4200, 5, out); this.tone('sine', 2600 + Math.random() * 900, 1200, t, 0.09, 0.07 * k, out); break;
      case 'thud': this.tone('sine', 110, 50, t, 0.09, 0.3 * k, out); this.noise(t, 0.05, 0.12 * k, 'lowpass', 700, 0.7, out); break;
      case 'explode': this.noise(t, 1.5, 0.95 * k, 'lowpass', 280, 0.7, out); this.tone('sine', 78, 26, t, 0.9, 0.7 * k, out); this.noise(t + 0.05, 2.0, 0.22 * k, 'lowpass', 900, 0.7, out); for (let i = 0; i < 9; i++) this.noise(t + 0.2 + Math.random() * 1.1, 0.04, 0.1 * k, 'highpass', 3000 + Math.random() * 3000, 0.7, out); break;
      case 'fire': this.noise(t, 0.5, 0.1 * k, 'bandpass', 600, 0.5, out); break;
      case 'pickup': this.tone('triangle', 880, 880, t, 0.09, 0.14); this.tone('triangle', 1318.5, 1318.5, t + 0.07, 0.16, 0.14); break;
      case 'star': [740, 932, 740, 932].forEach((f, i) => this.tone('square', f, f, t + i * 0.11, 0.09, 0.06)); break;
      case 'clear': [523.3, 659.3, 784, 1046.5].forEach((f, i) => this.tone('triangle', f, f, t + i * 0.09, 0.22, 0.13)); break;
      case 'wasted': this.tone('sawtooth', 196, 92, t, 1.3, 0.16, null, 0.04); this.tone('sine', 98, 46, t, 1.5, 0.3, null, 0.04); this.noise(t, 1.2, 0.08, 'lowpass', 500); break;
      case 'busted': this.noise(t, 0.12, 0.2, 'highpass', 3000); for (const [f, d] of [[392, 0], [311, 0.18], [233, 0.36]]) this.tone('square', f, f, t + 0.1 + d, 0.16, 0.09); break;
      case 'empty': this.tone('square', 900, 500, t, 0.03, 0.08); break;
      case 'alarm': case 'shop_alarm': this.tone('square', 1244, 1244, t, 0.16, 0.06 * k, out); this.tone('square', 932, 932, t + 0.2, 0.16, 0.06 * k, out); break;
      case 'glass': this.noise(t, 0.08, 0.3 * k, 'highpass', 4500, 0.7, out); for (let i = 0; i < 6; i++) this.tone('sine', 3000 + Math.random() * 3500, 2000, t + 0.03 + Math.random() * 0.3, 0.06, 0.05 * k, out); break;
      // улица ломается (этап 3) — пока синтез, записи будут на этапе 5
      case 'wood': this.noise(t, 0.09, 0.42 * k, 'bandpass', 1100, 0.8, out); this.noise(t + 0.03, 0.2, 0.2 * k, 'lowpass', 600, 0.7, out); for (let i = 0; i < 4; i++) this.tone('triangle', 240 + Math.random() * 260, 120, t + 0.02 + Math.random() * 0.16, 0.05, 0.1 * k, out); break;
      case 'clang': this.noise(t, 0.05, 0.3 * k, 'bandpass', 2400, 2, out); for (const f of [523, 811, 1370]) this.tone('square', f * (0.95 + Math.random() * 0.1), f * 0.97, t, 0.22, 0.045 * k, out); this.tone('sine', 150, 70, t, 0.1, 0.25 * k, out); break;
      case 'gush': this.noise(t, 0.5, 0.16 * k, 'bandpass', 2600, 0.5, out); this.noise(t, 0.5, 0.1 * k, 'lowpass', 500, 0.7, out); break;
      case 'squish': this.noise(t, 0.1, 0.25 * k, 'lowpass', 900, 1.2, out); this.tone('sine', 260, 90, t, 0.1, 0.16 * k, out); break;
      case 'pot': this.noise(t, 0.07, 0.4 * k, 'bandpass', 1900, 0.9, out); this.tone('sine', 150, 60, t, 0.1, 0.26 * k, out); for (let i = 0; i < 5; i++) this.tone('triangle', 900 + Math.random() * 1500, 640, t + 0.02 + Math.random() * 0.22, 0.05, 0.05 * k, out); this.noise(t + 0.05, 0.25, 0.1 * k, 'lowpass', 700, 0.7, out); break; // глиняный вазон бьётся (этап 12)
      case 'radio': this.noise(t, 0.3, 0.07, 'bandpass', 1800, 3); this.tone('square', 1200, 1200, t, 0.05, 0.03); this.tone('square', 900, 900, t + 0.26, 0.05, 0.03); break;
      case 'bag': this.noise(t, 0.1, 0.12, 'bandpass', 1200, 1); this.tone('sine', 1568, 1568, t + 0.04, 0.2, 0.1); break;
      case 'step': this.noise(t, 0.03, 0.05 * k, 'lowpass', 500, 0.7); break;
      // звуки «города с правилами» — пока нет записей
      case 'whistle': for (const d of [0, 0.26]) { this.tone('square', 2850, 3080, t + d, 0.17, 0.07 * k); this.noise(t + d, 0.18, 0.06 * k, 'bandpass', 3000, 7); } break;
      case 'ticket': this.noise(t, 0.16, 0.16, 'highpass', 3600); this.tone('sine', 210, 105, t + 0.2, 0.1, 0.26); break;
      case 'nozzle': this.tone('square', 310, 170, t, 0.05, 0.11); this.noise(t, 0.04, 0.14, 'bandpass', 2200, 2); break;
      case 'pump_ding': this.tone('sine', 1760, 1760, t, 0.5, 0.2); this.tone('sine', 2637, 2637, t, 0.34, 0.08); break;
      case 'ev_plug': this.noise(t, 0.05, 0.2, 'bandpass', 1500, 1.5); this.tone('square', 220, 140, t + 0.03, 0.06, 0.08); break;
      case 'ev_charged': this.tone('sine', 880, 880, t, 0.16, 0.14); this.tone('sine', 1109, 1109, t + 0.2, 0.2, 0.14); break;
      case 'stall': for (let i = 0; i < 4; i++) this.tone('sawtooth', 74 - i * 9, 38, t + i * 0.15, 0.12, 0.2 - i * 0.03); break;
      case 'tow': this.noise(t, 0.7, 0.16, 'lowpass', 560); this.tone('sawtooth', 100, 168, t, 0.7, 0.07, null, 0.05); break;
      case 'repair': for (let i = 0; i < 3; i++) this.noise(t + i * 0.17, 0.11, 0.2, 'bandpass', 1700, 1.2); break;
      case 'thunder': this.noise(t, 2.6, 0.32 * k, 'lowpass', 150); this.noise(t + 0.25, 1.6, 0.18 * k, 'lowpass', 330); break;
    }
  }
  // салют и куранты (Новый год, этап 11.2) — синтез, записей нет. k — громкость по расстоянию, pan — сторона,
  // delay — звук приходит позже вспышки (340 м/с)
  fw(name, k = 1, pan = 0, delay = 0) {
    this.plays[name] = (this.plays[name] || 0) + 1;
    const c = this.ctx; if (!c || k < 0.01 || this.muted || this.paused) return;
    const t = c.currentTime + 0.005 + delay; let out = this.sfx;
    if (pan && c.createStereoPanner) { const sp = c.createStereoPanner(); sp.pan.value = Math.max(-1, Math.min(1, pan)); sp.connect(this.sfx); out = sp; }
    if (name === 'fw_launch') { this.tone('sine', 700 + Math.random() * 300, 2300, t, 0.85, 0.028 * k, out, 0.05); this.noise(t, 0.5, 0.05 * k, 'bandpass', 2600, 1.2, out); }
    else if (name === 'fw_boom' || name === 'fw_crackle') {
      this.noise(t, 1.5, 0.4 * k, 'lowpass', 340, 0.7, out); this.tone('sine', 72, 30, t, 0.7, 0.3 * k, out); this.noise(t + 0.06, 2.2, 0.1 * k, 'lowpass', 900, 0.7, out);
      if (name === 'fw_crackle') for (let i = 0; i < 16; i++) this.noise(t + 0.35 + Math.random() * 1.4, 0.03, 0.09 * k, 'highpass', 3500 + Math.random() * 3500, 0.7, out);
    } else if (name === 'bell') { const f = 392; for (const [m, d, a] of [[1, 3.2, 0.16], [2, 1.8, 0.06], [2.76, 1.2, 0.05], [5.4, 0.6, 0.025], [0.5, 4, 0.05]]) this.tone('sine', f * m, f * m, t, d, a * k, out, 0.004); }
  }
  // езда со стилем (этап 11.3) — синтез: «вжух» впритирку, удар при посадке, звонок за трюк (выше — чем длиннее цепочка)
  stunt(name, k = 1) {
    this.plays[name] = (this.plays[name] || 0) + 1;
    const c = this.ctx; if (!c || this.muted || this.paused) return; const t = c.currentTime + 0.005;
    if (name === 'whoosh') { this.noise(t, 0.45, 0.22, 'bandpass', 900, 0.9); this.noise(t + 0.05, 0.35, 0.12, 'bandpass', 2200, 1.2); }
    else if (name === 'land') { this.tone('sine', 82, 36, t, 0.32, 0.42 * k); this.noise(t, 0.2, 0.3 * k, 'lowpass', 600); }
    else if (name === 'chime') { const f = 784 * k; this.tone('triangle', f, f, t, 0.22, 0.11); this.tone('triangle', f * 1.26, f * 1.26, t + 0.08, 0.3, 0.1); this.tone('sine', f * 2, f * 2, t + 0.08, 0.4, 0.035); }
  }
  // ---------- музыка ----------
  tick() {
    const c = this.ctx; if (!c || this.recMusic || this.hv || !this.musicOn || this.muted || this.mv <= 0.001 || c.state !== 'running') { if (c) this.next = Math.max(this.next, c.currentTime + 0.1); return; }
    const S16 = 60 / 100 / 4;
    if (this.next < c.currentTime - 0.5) this.next = c.currentTime + 0.05;
    while (this.next < c.currentTime + 0.3) { this.seq(this.step, this.next, S16); this.step++; this.next += S16; }
  }
  seq(st, t, S) {
    const CH = [[41, [65, 69, 72, 76]], [43, [67, 71, 74, 79]], [40, [64, 67, 71, 74]], [45, [64, 69, 72, 76]]]; // Fmaj7 G Em7 Am7
    const bar = Math.floor(st / 16), s = st % 16, ch = CH[Math.floor(bar / 2) % 4], sect = Math.floor(bar / 8) % 4;
    const M = this.syn, drums = bar >= 4 && !(sect === 3 && bar % 8 >= 6), full = bar >= 8;
    // пэд
    if (s === 0 && bar % 2 === 0) for (const n of ch[1].slice(0, 3)) for (const det of [-6, 7]) { const o = this.ctx.createOscillator(), f = this.ctx.createBiquadFilter(), g = this.ctx.createGain(); o.type = 'sawtooth'; o.frequency.value = mtof(n - 12); o.detune.value = det; f.type = 'lowpass'; f.frequency.value = 900; const L = S * 32; g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.028, t + 0.5); g.gain.setValueAtTime(0.028, t + L - 0.6); g.gain.linearRampToValueAtTime(0.0001, t + L); o.connect(f); f.connect(g); g.connect(M); o.start(t); o.stop(t + L + 0.05); }
    // бас восьмыми
    if (s % 2 === 0) { const n = ch[0] + (s === 14 ? 12 : 0), o = this.ctx.createOscillator(), f = this.ctx.createBiquadFilter(), g = this.ctx.createGain(); o.type = 'sawtooth'; o.frequency.value = mtof(n); f.type = 'lowpass'; f.frequency.setValueAtTime(900, t); f.frequency.exponentialRampToValueAtTime(260, t + S * 1.6); this.env(g, t, 0.005, S * 1.7, 0.2); o.connect(f); f.connect(g); g.connect(M); o.start(t); o.stop(t + S * 2); }
    // арпеджио
    if (bar >= 2) { const pat = [0, 1, 2, 3, 2, 1, 2, 3, 0, 1, 2, 3, 3, 2, 1, 2], n = ch[1][pat[s]] + (s >= 8 && sect % 2 ? 12 : 0); if (s % 2 === 0 || full) { const g = this.tone('triangle', mtof(n), mtof(n), t, 0.13, s % 4 === 0 ? 0.07 : 0.045, M); g.connect(this.delay); } }
    // ударные
    if (drums) {
      if (s === 0 || s === 8 || (s === 10 && bar % 2)) { this.tone('sine', 150, 44, t, 0.2, 0.55, M); }
      if (s === 4 || s === 12) { this.noise(t, 0.16, 0.3, 'bandpass', 1900, 0.8, M); this.tone('triangle', 200, 150, t, 0.1, 0.16, M); }
      if (s % 2 === 0) this.noise(t, s % 4 === 2 ? 0.07 : 0.03, s % 4 === 2 ? 0.07 : 0.045, 'highpass', 7800, 0.7, M);
    }
    // мелодия
    if (full && sect % 2 === 1) { const mel = [[76, 0], [79, 3], [81, 6], [79, 8], [76, 11], [74, 14]], tr = [0, 2, -1, 0][Math.floor(bar / 2) % 4]; for (const [n, at] of mel) if (at === s && (bar % 2 === 0 || at < 9)) { const g = this.tone('sine', mtof(n + tr), mtof(n + tr), t, 0.34, 0.085, M, 0.02); g.connect(this.delay); this.tone('triangle', mtof(n + tr + 12), mtof(n + tr + 12), t, 0.2, 0.02, M, 0.02); } }
  }
}
