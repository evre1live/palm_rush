// Общие константы и палитра.
export const DEG = Math.PI / 180;
export const CAM = { yaw: 33 * DEG, pitch: 50 * DEG, viewH: 26.5 };
// базис камеры на земле: f — «вверх экрана», r — «вправо экрана»
export const CF = { x: -Math.sin(CAM.yaw), z: -Math.cos(CAM.yaw) };
export const CR = { x: Math.cos(CAM.yaw), z: -Math.sin(CAM.yaw) };
// Вид камеры сейчас (этап 11.1): режим и базис экрана на земле — куда смотрят «вверх» и «вправо» экрана. Меняется каждый кадр (main.js):
// iso — классика (как всегда: сверху под углом, с юго-востока), follow — следом (сверху сзади, поворачивается с машиной),
// chase — сзади (от третьего лица), top — сверху (север вверху)
export const VIEW = { mode: 'iso', yaw: CAM.yaw, pitch: CAM.pitch, f: { x: CF.x, z: CF.z }, r: { x: CR.x, z: CR.z } }; // pitch — наклон камеры к земле (этап 13: у вида «следом» свой)
export const CAM_MODES = ['iso', 'follow', 'chase', 'top'];
export const CAM_NAMES = { iso: 'Классика', follow: 'Следом', chase: 'От третьего лица', top: 'Сверху' };

export const C = {
  // земля
  asphalt: 0x9c6b66, asphaltDark: 0x8d605e,
  walk: 0xffba94, prom: 0xffc7a2, plaza: 0xffdcb4, curb: 0xffe2cc, curbSide: 0xdcae9c,
  lineY: 0xf5b547, lineW: 0xf5e9dc,
  grass: 0x8fbf5f, grass2: 0x7fb257, sand: 0xf1d9a6, sandWet: 0xd9bd8c,
  quay: 0xd9a595, quayDark: 0xb98a80, wood: 0xc48f63, woodDark: 0x9a6a48,
  // стены
  coral: 0xff7f66, salmon: 0xff9a80, pink: 0xffa9b4, rose: 0xf6879a, peach: 0xffc49a, cream: 0xffe9c8, butter: 0xffd98a,
  mint: 0x9fe0c0, teal: 0x5fb3a1, aqua: 0x7fd4d0, lav: 0xc9a9e6, sky: 0x9cc9ef, white: 0xfff6ea, orange: 0xff8a50,
  trimCream: 0xfff0d6, trimTeal: 0x3f8f86, trimMint: 0x8fd9bb,
  glass: 0x2f6f7c, glassHi: 0x58a9b0, glassLit: 0xffd58a, glassWarm: 0xffb86a,
  terracotta: 0xf0714f, terracotta2: 0xdc6247, roofFlat: 0xc9a9b0, roofFlat2: 0xb898a6, roofMint: 0xa8dcc8,
  metal: 0xb8c0c4, metalDark: 0x6d7880, dark: 0x3a2a36, plum: 0x4a2238,
  // зелень
  palm1: 0x7dbb3c, palm2: 0xa9cf45, palm3: 0x4f9638, palmDry: 0xd9c25a, trunk: 0xb98a62, trunk2: 0x9a6f4f,
  leaf: 0x4fa64a, leaf2: 0x72c257, leafDark: 0x357a3d,
  boug1: 0xff3f9a, boug2: 0xe0287f, boug3: 0xff7ac0, hib: 0xff5a6e,
  pot: 0xd9694a, pot2: 0xf08a64,
  // вода
  water: 0x22a898, waterDeep: 0x14857f, waterShallow: 0x5fd8c0, foam: 0xf4fff8,
  // машины
  taxi: 0xffb820, taxiRoof: 0xfff0d2, chrome: 0xdfe6ea, tire: 0x2e2630, rubber: 0x3a2f3a,
  carPurple: 0x9a6aa8, carTeal: 0x7fb5a0, carPink: 0xf58fa0, carCream: 0xf3e2c0, carRed: 0xe35d4f, carBlue: 0x6f9fd0, carWhite: 0xf7f2ea, carMint: 0x7fd0b0,
  // свет
  lamp: 0xffe2a0, neonPink: 0xff4f9a, neonMint: 0x62f0b4, neonBlue: 0x5fd0ff, neonYellow: 0xffd84a,
  lampPost: 0x3f8468,
};
// интерфейс
export const UI = { mint: '#62eeae', plum: '#441c2c', cream: '#f6e6cf', coral: '#f29a7c' };
