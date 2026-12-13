// Управление: клавиатура и мышь, сенсорный стик и кнопки, геймпад.
// Пешком стик и WASD ведут героя по экрану («вверх» — туда, куда смотрит камера); за рулём клавиши — газ и руль, стик — «куда тянешь, туда едет».
import { VIEW } from './config.js';

export class Input {
  constructor() {
    this.keys = new Set(); this.thr = 0; this.steer = 0; this.hand = false; this.abs = null;
    this.mx = 0; this.mz = 0; this.mag = 0; this.fire = false; this.run = false; // пешком: куда идти (в мире), стрелять, бежать
    this.touch = false; this.mode = 'stick';
    this.stick = { on: false, id: -1, x0: 0, y0: 0, x: 0, y: 0 }; this.btn = { fire: false, run: false, hand: false, brake: false, gas: false };
    this.mouse = { x: 0, y: 0, down: false, right: false, at: -1e9, used: false }; // где курсор и когда им двигали
    this.on = {}; this.enabled = true;
    addEventListener('keydown', e => {
      if (e.repeat) return;
      const k = e.code; this.keys.add(k);
      if (k === 'KeyF' || k === 'Enter') this.fireEv('enter');
      if (k === 'KeyE') this.fireEv('use');
      if (k === 'Escape' || k === 'KeyP') this.fireEv('pause');
      if (k === 'KeyH') this.fireEv('horn');
      if (k === 'KeyM') this.fireEv('map');
      if (k === 'KeyN') this.fireEv('mute');
      if (k === 'KeyR') this.fireEv('radio');
      if (k === 'KeyQ') this.fireEv('prev');
      if (k === 'Tab') { this.fireEv('next'); e.preventDefault(); }
      if (k === 'KeyC') this.fireEv('cam');
      if (k === 'KeyV') this.fireEv('replay'); // повтор прыжка (этап 10.2)
      if (k === 'KeyT') this.fireEv('retry'); // повтор сорванного дела (этап 11)
      { const m = /^(?:Digit|Numpad)([1-6])$/.exec(k); if (m) { this.slot = +m[1]; this.fireEv('slot'); } }
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(k)) e.preventDefault();
    });
    addEventListener('keyup', e => this.keys.delete(e.code));
    addEventListener('blur', () => { this.keys.clear(); this.stick.on = false; this.mouse.down = false; this.mouse.right = false; for (const k in this.btn) this.btn[k] = false; });
  }
  fireEv(n) { if (this.on[n]) this.on[n](); }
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
    const R = () => Math.max(44, Math.min(innerWidth, innerHeight) * 0.11);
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
    if (K.has('KeyW') || K.has('ArrowUp')) { thr += 1; sy += 1; }
    if (K.has('KeyS') || K.has('ArrowDown')) { thr -= 1; sy -= 1; }
    if (K.has('KeyD') || K.has('ArrowRight')) { steer += 1; sx += 1; }
    if (K.has('KeyA') || K.has('ArrowLeft')) { steer -= 1; sx -= 1; }
    const space = K.has('Space');
    if (space) hand = true;
    let fire = this.mouse.down || space || K.has('ControlLeft') || K.has('ControlRight') || this.btn.fire;
    let run = K.has('ShiftLeft') || K.has('ShiftRight') || this.btn.run;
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
