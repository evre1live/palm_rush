// Фоторежим (этап 11.2, из «Такси»): игра на паузе, камера облетает героя или его машину. Тянуть — повернуть, колесо или два
// пальца — ближе и дальше (с клавиатуры: стрелки или свои клавиши ходьбы — повернуть и наклонить, «газ/тормоз» с Shift — ближе и
// дальше); фильтры и время суток; «Снять» — кадр без интерфейса сохраняется картинкой.
import { surface } from './map.js';

// фильтры — номера для обработки кадра (post.js, uFilter; 6 — «Неон-Бэй»); время — минуты суток (S.time) или null — как есть
export const PHOTO = {
  filters: [['Обычный', 0], ['Неон-Бэй', 6], ['Тёплый', 1], ['Холодный', 2], ['Ч/б', 3], ['Ретро', 4], ['Нуар', 5]],
  times: [['Сейчас', null], ['День', 675], ['Закат', 1140], ['Ночь', 1380], ['Рассвет', 360]],
  dist: [3, 40], pitch: [0.06, 1.3], fov: 50, roof: 26,
};
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export class Photo {
  constructor() { this.on = false; this.yaw = 0; this.pitch = 0.35; this.dist = 8; this.filter = 0; this.time = 0; this.time0 = 0; this.shots = 0; this.blob = null; this.url = null; }
  // войти: камера — сзади-сбоку от того, куда смотрит герой; time0 — время игры (вернётся при выходе)
  start(a, time0, inCar) { this.on = true; this.yaw = a + Math.PI + 0.6; this.pitch = 0.35; this.dist = inCar ? 9 : 6; this.time0 = time0; this.time = 0; this.filter = 0; return this; }
  stop() { this.on = false; return this.time0; }
  // тянуть: dx, dy — в долях экрана
  drag(dx, dy) { this.yaw -= dx * 3.2; this.pitch = clamp(this.pitch + dy * 2.2, PHOTO.pitch[0], PHOTO.pitch[1]); }
  zoom(k) { this.dist = clamp(this.dist * k, PHOTO.dist[0], PHOTO.dist[1]); }
  nextFilter() { this.filter = (this.filter + 1) % PHOTO.filters.length; return PHOTO.filters[this.filter]; }
  nextTime() { this.time = (this.time + 1) % PHOTO.times.length; return PHOTO.times[this.time]; }
  get fov() { return PHOTO.fov; }
  // камера на сфере вокруг цели t = { x, y, z, car } (чуть выше её середины). Ниже крыш в квартале она не встаёт — подтягивается
  // ближе к герою, пока не выйдет из дома; ниже земли не опускается
  eye(t, out, target) {
    const y0 = t.y + (t.car ? 0.8 : 1.0), c = Math.cos(this.pitch), sx = Math.sin(this.yaw) * c, sz = Math.cos(this.yaw) * c, sy = Math.sin(this.pitch);
    let d = this.dist;
    for (let i = 0; i < 14 && d > PHOTO.dist[0] && y0 + sy * d < PHOTO.roof && surface(t.x + sx * d, t.z + sz * d) === 'block'; i++) d = Math.max(PHOTO.dist[0], d * 0.84);
    target.set(t.x, y0, t.z);
    out.set(t.x + sx * d, Math.max(t.y + 0.35, y0 + sy * d), t.z + sz * d);
    this.used = d; return out;
  }
}
