// Магазин одежды Рико (этап 19): рубашки — цвет ткани и цветов на ней, шляпы — модели Tripo, стёкла очков.
// Цвета рубашки и стёкол красит шейдер людей по маскам модели Рико (tools/folk.py: top — ткань, bottom — цветы, skin — стёкла),
// шляпа надевается на кость головы (people.js, putWear). Цена — за смену; родное — бесплатно.
export const STYLE = {
  shirt: [
    { id: 'stock', name: 'Бирюзовая с розовыми цветами', price: 0, a: null, b: null, sw: [0x48c9a4, 0xef7980] },
    { id: 'pink', name: 'Розовая с белыми цветами', price: 150, a: 0xff5fa8, b: 0xfff4fa },
    { id: 'white', name: 'Белая с голубыми цветами', price: 150, a: 0xf4efe6, b: 0x3fb2ff },
    { id: 'black', name: 'Чёрная с красными цветами', price: 150, a: 0x2b2731, b: 0xff4545 },
    { id: 'yellow', name: 'Жёлтая с бирюзовыми цветами', price: 150, a: 0xffd23f, b: 0x1fb6a6 },
    { id: 'violet', name: 'Фиолетовая с оранжевыми цветами', price: 150, a: 0x7d4dff, b: 0xff9a3c },
  ],
  hat: [{ id: 'none', name: 'Без шляпы', price: 0 }, { id: 'cap', name: 'Розовая кепка', price: 200 }, { id: 'fedora', name: 'Соломенная шляпа', price: 250 }],
  lens: [
    { id: 'stock', name: 'Бирюзовые', price: 0, c: null, sw: 0x378d93 }, { id: 'gold', name: 'Золотые', price: 90, c: 0xffc24a },
    { id: 'pink', name: 'Розовые', price: 90, c: 0xff4f9a }, { id: 'black', name: 'Чёрные', price: 90, c: 0x1c1c24 }, { id: 'silver', name: 'Серебряные', price: 90, c: 0xdfe8ef },
  ],
};
export const STYLE0 = { shirt: 'stock', hat: 'none', lens: 'stock' };
// шляпы: модель, поворот (козырёк — вперёд, к +Z), ширина по голове (доля её поперечника), насколько ниже макушки низ шляпы
// и насколько вперёд (доли радиуса головы)
export const WEAR = { cap: { model: 'pw-cap', yaw: -Math.PI / 2, fit: 1.18, down: 0.95, fwd: 0.08 }, fedora: { model: 'pw-fedora', yaw: 0, fit: 1.95, down: 0.9, fwd: 0 } };
export const WEAR_IDS = Object.values(WEAR).map(w => w.model);
// одежда из сохранения → поля look Рико (people.js: tintOf — рубашка и стёкла, putWear — шляпа)
export function styleLook(st) {
  const s = st || STYLE0, sh = STYLE.shirt.find(q => q.id === s.shirt), ln = STYLE.lens.find(q => q.id === s.lens);
  return { shirt: sh ? sh.a : null, flower: sh ? sh.b : null, lens: ln ? ln.c : null, wear: s.hat && WEAR[s.hat] ? s.hat : null };
}
