// Наборы моделей (0.31.1): предметы, которые игра и так грузит вместе, лежат на сайте тремя файлами вместо трёх на каждую модель:
// models/pack-<набор>.mesh.json — сетки, .tex.json — полные текстуры, .small.json — уменьшенные (base64). Собирает их tools/build.mjs,
// распаковывает loadModel (models.js). В одной версии артефакта файлов не больше 512, поэтому новые предметы — сразу в набор.
// Дома сюда не входят: они грузятся по одному, ближние к герою первыми
export const PACKS = {
  // всё, что ждёт dressLoad (main.js): улица, Оушен-драйв, залы, шляпы, птицы
  dress: ['pp-planter', 'pp-scooter', 'pp-fruit', 'pp-surf', 'pp-trash', 'pp-boxes',
    'oc-trolley', 'oc-menu', 'oc-cafe', 'oc-meter', 'oc-agave', 'oc-cart', 'oc-valet', 'oc-sofa', 'oc-monstera',
    'pp-showcase', 'pp-vault', 'pp-slot', 'pw-cap', 'pw-fedora', 'fa-gull', 'fa-gull-fly', 'fa-pelican', 'fa-pelican-fly'],
  // предметы районов (этап 28, citydeco.js): по набору на район
  town: ['dt-kiosk', 'dt-hotdog', 'dt-bike', 'dt-vending', 'dt-statue'],
  market: ['mk-domino', 'mk-juice', 'mk-barrels', 'mk-spices', 'mk-parrots'],
  docks: ['dk-forklift', 'dk-pallets', 'dk-drums', 'dk-nets'],
  villas: ['vl-fountain', 'vl-topiary', 'vl-pots'],
  beach: ['nb-ropes', 'nb-photo', 'sp-rack', 'sp-scope'],
  north: ['nc-camper', 'nc-amps'],
  // обстановка магазинов и гитара уличного музыканта (этап 29)
  shops: ['sh-cafe', 'sh-juke', 'sh-arcade', 'sh-vinyl', 'sh-dress', 'sh-guns', 'sh-shelf', 'pr-guitar'],
};
const OF = new Map(Object.entries(PACKS).flatMap(([p, ids]) => ids.map(id => [id, p])));
export const packOf = (id) => OF.get(id) || null;
export const packUrl = (p, kind) => `pack-${p}.${kind}.json`; // kind: mesh, tex, small
