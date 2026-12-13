// Шум районов (этап 5): насколько герой близко к пляжу, порту, рынку и клубу — 0…1 для каждого; этап 9 — даунтаун.
// Внутри ближнего радиуса — в полную силу, дальше плавно стихает к дальнему. Звук ведёт Sound.ambient.
import { BEACH, PORT, DOCK, MAIN, HZ } from './map.js';
import { placeById } from './plan.js';

// [ближе — в полную силу, дальше — тишина], м: от края пляжа и порта, от входа на рынок и в клуб
export const ZONE = { beach: [6, 60], port: [8, 70], market: [14, 70], club: [10, 55], downtown: [0, 45] };
// даунтаун — северные ряды материка (до улицы ряда 2), как в districtAt
const DOWNTOWN = { x0: MAIN.x0, x1: MAIN.x1, z0: MAIN.z0, z1: HZ[2] };
const rectD = (R, x, z) => Math.hypot(Math.max(R.x0 - x, 0, x - R.x1), Math.max(R.z0 - z, 0, z - R.z1));
const near = (d, [a, b]) => d <= a ? 1 : d >= b ? 0 : 1 - (d - a) / (b - a);

export function zonesAt(x, z, out = {}) {
  out.beach = near(rectD(BEACH, x, z), ZONE.beach);
  out.port = near(Math.min(rectD(PORT, x, z), rectD(DOCK, x, z)), ZONE.port);
  const m = placeById('market'), c = placeById('club');
  out.market = m ? near(Math.hypot(m.x - x, m.z - z), ZONE.market) : 0;
  out.club = c ? near(Math.hypot(c.x - x, c.z - z), ZONE.club) : 0;
  out.downtown = near(rectD(DOWNTOWN, x, z), ZONE.downtown);
  return out;
}
