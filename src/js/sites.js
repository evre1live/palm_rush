// Знаковые места моделями из Tripo. Модель стоит на участке отдельной сеткой; пока её файлы в пути (или не пришли вовсе),
// на её месте — простая заглушка тех же размеров и цветов. Столкновения и огни для отражений известны заранее из манифеста.
import * as THREE from 'three';
import { Batch, wetLight, shade } from './geom.js';
import { CURB, addRect, addCircle } from './map.js';
import { MODELS } from './models.js';

// Ставит модель id входом в сторону q (0 — на +Z, 1 — на +X, 2 — на −Z, 3 — на −X); (fx, fz) — середина входа на линии фасада.
// Возвращает место: rect — стены в координатах города, to(mx, mz) — точка модели в городе. o.y — на сколько опустить или поднять (песок, настил);
// o.round — радиус круглого препятствия вместо прямоугольника стен; o.spin — вращение вокруг оси, рад/с (карусель);
// o.collide: false — без препятствия (своё ставит вызывающий); o.tag — метка препятствия (по умолчанию 'b', дом).
export function placeModel(world, id, q, fx, fz, o = {}) {
  const meta = MODELS[id];
  if (!meta) return null;
  const c = [1, 0, -1, 0][q], s = [0, 1, 0, -1][q];
  const rot = (mx, mz) => [mx * c + mz * s, -mx * s + mz * c];
  const d = rot(meta.door || 0, meta.wall[3]);
  const x = fx - d[0], z = fz - d[1];
  const to = (mx, mz) => { const r = rot(mx, mz); return [x + r[0], z + r[1]]; };
  const a = to(meta.wall[0], meta.wall[1]), b = to(meta.wall[2], meta.wall[3]);
  const S = { id, meta, x, z, y: o.y || 0, q, spin: o.spin || 0, to, rect: [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])], mesh: null, ph: null };
  if (o.round) addCircle(x, z, o.round, 'b'); // круглое (карусель, бар): одно кольцо вместо прямоугольника и мелочей
  else if (o.collide !== false) addRect(S.rect[0], S.rect[1], S.rect[2], S.rect[3], o.tag || 'b').h = (meta.roofY || meta.H || 8) + (o.y || 0);
  if (!o.round) for (const p of meta.posts || []) { const w = to(p[0], p[1]); addCircle(w[0], w[1], p[2] || 0.2, 'post'); }
  if (!o.round) for (const r of meta.rects || []) { const p = to(r[0], r[1]), q2 = to(r[2], r[3]); addRect(Math.min(p[0], q2[0]), Math.min(p[1], q2[1]), Math.max(p[0], q2[0]), Math.max(p[1], q2[1]), 'b').h = 3; } // крыльцо, пристройки
  for (const L of meta.lights || []) { const w = to(L[0], L[2]); wetLight(w[0], L[1] + S.y, w[1], L[3], parseInt(L[4], 16)); }
  // свет i-го огня модели в координатах города: [x, y, z]
  S.light = (i) => { const L = (meta.lights || [])[i]; if (!L) return null; const w = to(L[0], L[2]); return [w[0], L[1] + S.y, w[1]]; };
  world.sites.push(S);
  return S;
}

// заглушка: коробка по стенам модели с её цветами
export function placeholder(S, mat, depth) {
  const b = new Batch(), m = S.meta, r = S.rect, tilt = S.ry !== undefined; if (tilt) b.at(S.x, S.y, S.z, S.ry); // дом под углом: стены — в его системе
  b.box2(r[0], CURB - 0.3 + (tilt ? 0 : S.y), r[1], r[2], m.roofY + (tilt ? 0 : S.y), r[3], parseInt(m.cWall, 16), { top: shade(parseInt(m.cRoof, 16), 1.15) });
  const mesh = new THREE.Mesh(b.build(), mat);
  mesh.castShadow = true; mesh.receiveShadow = true; mesh.customDepthMaterial = depth; mesh.matrixAutoUpdate = false; mesh.name = 'ph:' + S.id;
  return mesh;
}

// модель пришла: ставим её вместо заглушки
export function attachModel(world, S, m) {
  if (S.mesh || !m) return false;
  const mesh = new THREE.Mesh(m.geo, m.mat);
  mesh.rotation.y = S.ry !== undefined ? S.ry : S.q * Math.PI / 2; mesh.position.set(S.x, S.y, S.z); mesh.updateMatrix(); mesh.matrixAutoUpdate = false;
  mesh.castShadow = true; mesh.receiveShadow = true; mesh.name = 'site:' + S.id;
  if (m.geoLo) { mesh.userData.lod = { hi: m.geo, lo: m.geoLo, E: m.lodE }; const bb = m.geo.boundingBox; S.cy = S.y + (bb ? (bb.min.y + bb.max.y) / 2 : 4); } // облегчённая сетка вдали (этап 12.1)
  world.group.add(mesh); S.mesh = mesh;
  if (S.extra) { const e = S.extra(world); if (e) { world.group.add(e); S.extraObj = e; } } // то, что встаёт вместе с моделью: вывеска на её щите, огонь на макушке
  if (S.ph) { (S.ph.parent || world.group).remove(S.ph); S.ph.traverse(o => { if (o.geometry) o.geometry.dispose(); }); S.ph = null; } // заглушка или запасная версия из кода (группа)
  world.stats.tris += m.meta.tris;
  return true;
}

// вращающиеся модели (карусель): крутим только рядом с камерой
export function spinSites(world, dt, cx, cz) {
  for (const S of world.sites) if (S.spin && S.mesh && Math.abs(S.x - cx) < 90 && Math.abs(S.z - cz) < 90) { S.mesh.rotation.y += S.spin * dt; S.mesh.updateMatrix(); }
  for (const f of world.anims || []) f(dt, cx, cz); // колесо обозрения и прочее, что движется само (district.js)
}
