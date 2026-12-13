// Управление: клавиатура и мышь, сенсорный стик и кнопки, геймпад.
// Пешком стик и WASD ведут героя по экрану («вверх» — туда, куда смотрит камера); за рулём клавиши — газ и руль, стик — «куда тянешь, туда едет».
import { VIEW } from './config.js';
import { ACTS, ALT, EVENTS, keyMap } from './keys.js';

export class Input {
  constructor() {
    this.keys = new Set(); this.thr = 0; this.steer = 0; this.hand = false; this.abs = null;
    this.mx = 0; this.mz = 0; this.mag = 0; this.fire = false; this.run = false; // пешком: куда идти (в мире), стрелять, бежать
    this.touch = false; this.mode = 'stick';
    this.stick = { on: false, id: -1, x0: 0, y0: 0, x: 0, y: 0 }; this.btn = { fire: false, run: false, hand: false, brake: false, gas: false };
    this.mouse = { x: 0, y: 0, down: false, right: false, at: -1e9, used: false }; // где курсор и когда им двигали
    this.on = {}; this.enabled = true; this.capture = null; this.setKeys(null);
    addEventListener('keydown', e => {
      if (e.repeat) return;
      const k = e.code;
      if (this.capture) { e.preventDefault(); e.stopPropagation(); const f = this.capture; this.capture = null; f(k); return; } // выбор своей клавиши (этап 11.2)
      if (e.target && e.target.closest && e.target.closest('textarea,input[type=text]')) return; // код сохранения печатают — это не управление
      this.keys.add(k);
      const a = this.codeAct.get(k); if (a && EVENTS.has(a)) this.fireEv(a); // свои клавиши (этап 11.2): Esc и Enter — запасные у паузы и посадки
      { const m = /^(?:Digit|Numpad)([1-6])$/.exec(k); if (m) { this.slot = +m[1]; this.fireEv('slot'); } }
      if (k === 'Tab' || a === 'up' || a === 'down' || a === 'left' || a === 'right' || a === 'act' || ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(k)) e.preventDefault();
    });
    addEventListener('keyup', e => this.keys.delete(e.code));
    addEventListener('blur', () => { this.keys.clear(); this.stick.on = false; this.mouse.down = false; this.mouse.right = false; for (const k in this.btn) this.btn[k] = false; });
  }
  fireEv(n) { if (this.on[n]) this.on[n](); }
  // свои клавиши (этап 11.2): map — клавиша каждого действия, codeAct — действие по клавише (свои, потом запасные, если свободны)
  setKeys(over) {
    this.map = keyMap(over); this.codeAct = new Map();
    for (const [id] of ACTS) this.codeAct.set(this.map[id], id);
    for (const id in ALT) if (!this.codeAct.has(ALT[id])) this.codeAct.set(ALT[id], id);
    this.keys.clear(); return this.map;
  }
  held(id) { for (const k of this.keys) if (this.codeAct.get(k) === id) return true; return false; }
  // мышь на холсте: прицел и выстрел
  bindMouse(canvas) {
    canvas.addEventListener('pointermove', e => { if (e.pointerType !== 'mouse') return; this.mouse.x = e.clientX; this.mouse.y = e.clientY; this.mouse.at = performance.now(); this.mouse.used = true; });
    canvas.addEventListener('pointerdown', e => { if (e.pointerType !== 'mouse' || (e.button !== 0 && e.button !== 2)) return; this.mouse.x = e.clientX; this.mouse.y = e.clientY; this.mouse.at = performance.now(); this.mouse.used = true; if (e.button === 2) this.mouse.right = true; else this.mouse.down = true; });
    addEventListener('pointerup', e => { if (e.pointerType !== 'mouse') return; if (e.button === 2) this.mouse.right = false; else this.mouse.down = false; });
    canvas.addEventListener('wheel', e => { this.fireEv(e.deltaY > 0 ? 'next' : 'prev'); }, { passive: true });
    canvas.addEventListener('contextmenu', e => e.preventDefault());
  }
  // подключить сенсорные элементы: зона стика и кнопки [элемент, имя]; у кнопок-событий — имя события в ev
  bindTouch(zone, knob, base, buttons) {
    const st = this.stick;
    const R = () => Math.max(44, Math.min(innerWidth, innerHeight) * 0.11) * (this.padK || 1); // размер кнопок (этап 11.2) — и ход стика
    const draw = () => {
      if (!st.on) { base.classList.add('rest'); base.style.opacity = ''; base.style.left = ''; base.style.top = ''; knob.style.transform = ''; return; }
      base.classList.remove('rest'); base.style.opacity = '1'; base.style.left = st.x0 + 'px'; base.style.top = st.y0 + 'px';
      const r = R(); let dx = st.x - st.x0, dy = st.y - st.y0; const l = Math.hypot(dx, dy); if (l > r) { dx *= r / l; dy *= r / l; }
      knob.style.transform = `translate(${dx}px,${dy}px)`;
    };
    zone.addEventListener('pointerdown', e => { if (st.on) return; this.touch = true; st.on = true; st.id = e.pointerId; st.x0 = st.x = e.clientX; st.y0 = st.y = e.clientY; try { zone.setPointerCapture(e.pointerId); } catch (er) { /* */ } draw(); e.preventDefault(); });
    zone.addEventListener('pointermove', e => { if (!st.on || e.pointerId !== st.id) return; st.x = e.clientX; st.y = e.clientY; const r = R(), dx = st.x - st.x0, dy = st.y - st.y0, l = Math.hypot(dx, dy); if (l > r * 1.6) { st.x0 += dx * (1 - r * 1.6 / l); st.y0 += dy * (1 - r * 1.6 / l); } draw(); });
    const end = e => { if (e.pointerId !== st.id) return; st.on = false; st.id = -1; draw(); };
    zone.addEventListener('pointerup', end); zone.addEventListener('pointercancel', end);
    this._R = R; draw();
    for (const [el, name, ev] of buttons) {
      const dn = e => { this.touch = true; if (!ev) this.btn[name] = true; el.classList.add('on'); e.preventDefault(); e.stopPropagation(); try { el.setPointerCapture(e.pointerId); } catch (er) { /* */ } if (ev) this.fireEv(ev); };
      const up = () => { if (!ev) this.btn[name] = false; el.classList.remove('on'); };
      el.addEventListener('pointerdown', dn); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); el.addEventListener('lostpointercapture', up);
    }
  }
  poll() {
    const K = this.keys, F = VIEW.f, Rr = VIEW.r;
    let thr = 0, steer = 0, hand = false, sx = 0, sy = 0; this.abs = null;
    if (!this.enabled) { this.thr = 0; this.steer = 0; this.hand = false; this.mx = this.mz = this.mag = 0; this.fire = false; this.run = false; return this; }
    if (this.held('up')) { thr += 1; sy += 1; }
    if (this.held('down')) { thr -= 1; sy -= 1; }
    if (this.held('right')) { steer += 1; sx += 1; }
    if (this.held('left')) { steer -= 1; sx -= 1; }
    const act = this.held('act'); // пешком — удар и выстрел, за рулём — ручник
    if (act) hand = true;
    const ctrl = (K.has('ControlLeft') && !this.codeAct.has('ControlLeft')) || (K.has('ControlRight') && !this.codeAct.has('ControlRight')); // Ctrl — запасной выстрел, если не занят
    let fire = this.mouse.down || act || ctrl || this.btn.fire;
    let run = this.held('run') || this.btn.run;
    let mag = Math.hypot(sx, sy); if (mag > 0) { sx /= mag; sy /= mag; mag = 1; }
    // сенсор
    const st = this.stick, b = this.btn;
    if (st.on) {
      const r = this._R ? this._R() : 60; let dx = (st.x - st.x0) / r, dy = (st.y - st.y0) / r; const l = Math.hypot(dx, dy);
      if (l > 0.14) { const m = Math.min(1, l); dx /= l; dy /= l; this.abs = { x: Rr.x * dx + F.x * -dy, z: Rr.z * dx + F.z * -dy, mag: m }; sx = dx; sy = -dy; mag = m; if (m > 0.86) run = true; }
    }
    if (b.brake) { thr = -1; this.abs = null; }
    if (b.gas) thr = 1;
    if (b.hand) hand = true;
    // геймпад
    let gp = null; if (!this.noPad) { try { gp = navigator.getGamepads ? [...navigator.getGamepads()].find(g => g && g.connected) : null; } catch (e) { this.noPad = true; } }
    if (gp) {
      const ax = gp.axes[0] || 0, ay = gp.axes[1] || 0, l = Math.hypot(ax, ay);
      const rt = gp.buttons[7] ? gp.buttons[7].value : 0, lt = gp.buttons[6] ? gp.buttons[6].value : 0;
      if (rt > 0.05 || lt > 0.05) { thr += rt - lt; if (Math.abs(ax) > 0.15) steer += ax; }
      if (l > 0.25) { this.abs = { x: Rr.x * ax / l + F.x * -ay / l, z: Rr.z * ax / l + F.z * -ay / l, mag: Math.min(1, l) }; sx = ax / l; sy = -ay / l; mag = Math.min(1, l); }
      const press = (i, ev) => { const p = gp.buttons[i] && gp.buttons[i].pressed; if (p && !this['_g' + i]) this.fireEv(ev); this['_g' + i] = p; };
      press(3, 'enter'); press(0, 'use'); press(9, 'pause'); press(4, 'prev'); press(5, 'next');
      press(8, 'map'); press(14, 'prev'); press(15, 'next'); press(12, 'replay'); press(13, 'retry'); press(11, 'horn'); // этап 11.2: Back — карта, крестовина — оружие и повторы, R3 — сигнал
      this.pad = gp.id || 'pad';
      if (gp.buttons[1] && gp.buttons[1].pressed) hand = true;
      if (gp.buttons[2] && gp.buttons[2].pressed) fire = true;
      if (rt > 0.5 && !this.inCar) fire = true;
      if (gp.buttons[10] && gp.buttons[10].pressed) run = true;
    }
    this.thr = Math.max(-1, Math.min(1, thr)); this.steer = Math.max(-1, Math.min(1, steer)); this.hand = hand;
    // пешком: направление в мире по экрану
    this.mx = Rr.x * sx + F.x * sy; this.mz = Rr.z * sx + F.z * sy; this.mag = mag; this.fire = fire; this.run = run;
    return this;
  }
}
