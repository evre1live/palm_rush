// Шины и вес (этап 26): две оси, у каждой свой боковой увод и предел сцепления. Перегрузил нос — машину сносит наружу, перегрузил
// зад — несёт боком; тормозишь — вес на передних колёсах, газуешь — на задних. Привод и развесовка у машин разные, поэтому разные и
// повадки: розовое купе ставит боком газом, хэтчбек тянет нос наружу, автобус валко поворачивает всем телом.
// Без three.js: числа можно гонять отдельно (tools/drivebench.mjs).
export const TIRE = {
  g: 2.95,             // сцепление из списка машин (grip) → боковое ускорение на пределе, м/с²: 7,2 → 21
  B: 12.5, C: 1.38,    // кривая шины: предел у 11° увода, дальше сцепление падает на пятую часть
  st: 0.6, more: 0.15, // наибольший угол колёс и запас угла сверх нужного на этой скорости, рад
  assist: 0.62,        // сам доворачивает колёса по ходу, когда машину несёт
  cg: 0.02,            // сколько веса перетекает на каждый м/с² разгона или торможения
  low: [2.4, 5.6],     // медленнее — едет точно по колёсам, быстрее — по шинам, м/с
  hand: 0.34, hold: 0.5, // во сколько раз хуже держат задние под ручником; и ещё секунду после него
  pw: { r: 0.2, f: 0, a: 0.08 }, pf: { r: 0, f: 0.17, a: 0.06 } // газ отнимает у ведущих колёс боковое сцепление
};
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const curve = (a) => Math.sin(TIRE.C * Math.atan(TIRE.B * a));
// c: { vf, vl — ход и снос влево, м/с; yr — вращение, рад/с; steer — угол колёс; axS — сглаженное ускорение; slideK — тянется ли занос }
// P: { grip, wb, vmax, acc, drive, wf — доля веса спереди, iz — как неохотно поворачивает всем телом }; k — сцепление с дорогой 0…1
export function tireSteer(c, P, st, k, h) {
  const v = Math.abs(c.vf), ay = P.grip * TIRE.g * k, lim = Math.min(TIRE.st, Math.atan(P.wb * ay / Math.max(1, v * v)) + TIRE.more), beta = v > 3 && c.vf > 0 ? Math.atan2(c.vl, v) : 0;
  const t = clamp(-st * lim + (Math.abs(beta) > 0.07 ? TIRE.assist * beta : 0), -TIRE.st, TIRE.st);
  c.steer += (t - c.steer) * Math.min(1, h * (Math.abs(t) > Math.abs(c.steer) ? 8 : 12)); return c.steer;
}
export function tireStep(c, P, thr, hand, k, h) {
  const v = Math.abs(c.vf), wb = P.wb, wf = P.wf || 0.53, lf = wb * (1 - wf), lr = wb * wf, ay = P.grip * TIRE.g * k, d = P.drive || 'r', yk = c.vf / wb * Math.tan(c.steer);
  let s = clamp((v - TIRE.low[0]) / (TIRE.low[1] - TIRE.low[0]), 0, 1); s = c.vf < 0 ? 0 : s * s * (3 - 2 * s);
  const on = Math.max(0, thr), Nf = clamp(wf - (c.axS || 0) * TIRE.cg, 0.3, 0.75), Nr = 1 - Nf;
  let kr = 1 - TIRE.pw[d] * on, kf = 1 - TIRE.pf[d] * on; if (hand) kr *= TIRE.hand; else kr *= 1 - TIRE.hold * (c.slideK || 0);
  const vx = Math.max(v, 2), af = Math.atan2(c.vl + c.yr * lf, vx) - c.steer, ar = Math.atan2(c.vl - c.yr * lr, vx);
  const Ff = -ay * Nf * kf * curve(af), Fr = -ay * Nr * kr * curve(ar);
  let yr = c.yr + (lf * Ff * Math.cos(c.steer) - lr * Fr) / (lf * lr * (P.iz || 1)) * h, vl = c.vl + (Ff * Math.cos(c.steer) + Fr) * h;
  yr *= Math.exp(-h * 0.5); if (s < 1) { yr = yk + (yr - yk) * s; vl = c.vl * Math.exp(-h * 9 * k) * (1 - s) + vl * s; }
  c.vf -= Ff * Math.sin(c.steer) * h * s * Math.sign(c.vf || 1); c.yr = yr; c.vl = vl; c.latA = (Ff + Fr) * s + c.vf * yk * (1 - s); c.slipF = Math.abs(af); c.slipR = Math.abs(ar);
}
