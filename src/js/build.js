// Сборка города Неон-Бэй: земля, мосты, пляж, порт и марина, кварталы по плану, улицы, светофоры, берега, вода.
// Возвращает всё, что нужно игре: мир, светофоры, воду, запечённые тени в углах и ночной свет.
import * as THREE from 'three';
import { ISLANDS, BRIDGES, MAIN, EAST, HZ, RT } from './map.js';
import { WET, STAMPS } from './geom.js';
import { setTerrain, Atlas, makeTextures, glowTexture, streakTexture, TEX } from './gfx.js';
import { World } from './world.js';
import { buildGround } from './ground.js';
import { makeWater } from './water.js';
import { makeProtos } from './props.js';
import { buildStreets, buildShores, buildWet } from './street.js';
import { buildCity } from './city.js';
import { makeArt } from './deco.js';
import { buildBridges } from './bridges.js';
import { buildBeach, buildPort, buildMarina, containerMeshes } from './lands.js';
import { buildRamps } from './ramps.js';
import { cityPlan, makePlanArt } from './plan.js';
import { Signals } from './signals.js';
import { dressCity } from './dress.js';
import { bakeAO } from './ao.js';
import { oceanStreet } from './ocean.js';
import { bakeLights } from './lightmap.js';
import { buildNorth } from './northland.js';
import { cityDeco } from './citydeco.js';
import { NBR, NORTH } from './map.js';
import { GRID } from './north.js';

export async function buildWorld(engine, step = async () => {}) {
  setTerrain(NORTH.H, GRID); makeTextures(); TEX.glow = glowTexture(); TEX.streak = streakTexture(); makeProtos(); WET.on = true; STAMPS.on = false;
  const atlas = new Atlas(2048, 3072), world = new World(atlas);
  await step(0.12, 'Кладём асфальт…');
  buildGround(world);
  makeArt(atlas); makePlanArt(atlas);
  await step(0.22, 'Строим мосты, порт и пляж…');
  buildBridges(world);
  const beach = buildBeach(world), marina = buildMarina(world);
  buildPort(world); buildRamps(world); // трамплины по городу (этап 10.2)
  await step(0.36, 'Возводим кварталы…');
  buildCity(world, cityPlan(world));
  await step(0.6, 'Сажаем пальмы…');
  buildStreets(world); oceanStreet(world);
  world.dress = dressCity(world, beach); // вазоны, мотороллеры, фрукты, доски, столбики (этап 6)
  await step(0.66, 'Насыпаем холмы…'); buildNorth(world); cityDeco(world); // Северный берег (этап 27), предметы районов (этап 28)
  const signals = new Signals(); signals.build(world);
  // разрывы в ограждении берегов: мосты, выходы на пляж, причал марины, порт вдоль южного берега материка
  const gaps = {};
  const add = (k, g) => { (gaps[k] || (gaps[k] = [])).push(...g); };
  for (const B of BRIDGES) { const g = [[B.z - B.half - 0.3, B.z + B.half + 0.3]]; add(B.A.id + 'E', g); add(B.B.id + 'W', g); }
  for (const B of NBR) add(B.isl.id + 'N', [[B.x - B.half - 0.3, B.x + B.half + 0.3]]); // мосты на Северный берег
  add('EE', beach.gaps); add('EW', marina.gaps);
  add('WS', [[MAIN.x0 - 1, -76]]); // порт и второй причал: южный берег материка открыт до самого моста
  void ISLANDS; void EAST; void HZ; void RT;
  buildShores(world, gaps);
  await step(0.72, 'Включаем неон…');
  buildWet(world);
  world.finalize();
  containerMeshes(world);
  let ao = null, lm = null;
  try { ao = bakeAO(engine.renderer, world.group, engine.post.ok); } catch (e) { console.warn('Тени в углах не запеклись — игра идёт без них.', e && e.message); }
  const reLights = () => { try { const old = lm; lm = bakeLights(engine.renderer, world.group, engine.post.ok); if (old) old.rt.dispose(); } catch (e) { console.warn('Ночной свет не запёкся.', e && e.message); } return lm; };
  reLights();
  engine.scene.add(world.group);
  const water = makeWater(); engine.scene.add(water);
  engine.scene.add(signals.meshes());
  const reAO = () => { try { const old = ao; ao = bakeAO(engine.renderer, world.group, engine.post.ok); if (old && old.rt) old.rt.dispose(); } catch (e) { /* остаётся прежняя */ } return ao; };
  return { world, atlas, signals, water, reAO, reLights };
}
void THREE;
