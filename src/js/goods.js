// Товары магазинов (этап 29) и что они дают. Что купить — в окне прилавка (ui.goods); оружейная и бутик — со своими окнами.
import { tr } from './lang.js';
export const GOODS = {
  espresso: { name: 'Эспрессо', price: 6, note: 'Полторы минуты бегаете быстрее', hp: 5, run: 90 },
  croissant: { name: 'Круассан', price: 9, note: '+25 здоровья', hp: 25 },
  breakfast: { name: 'Завтрак', price: 22, note: '+70 здоровья', hp: 70 },
  pizza: { name: 'Кусок пиццы', price: 12, note: '+35 здоровья', hp: 35 },
  burger: { name: 'Бургер', price: 18, note: '+60 здоровья', hp: 60 },
  combo: { name: 'Обед «Палм»', price: 32, note: 'Здоровье полностью', hp: 100 },
  cola: { name: 'Палм-кола', price: 8, note: '+15 здоровья', hp: 15 },
  cocktail: { name: 'Коктейль «Закат»', price: 20, note: '+40 здоровья, без алкоголя', hp: 40 },
  tip: { name: 'Слухи бармена', price: 50, note: 'Отметит на карте ближайшего фламинго', tip: 1 },
  pills: { name: 'Обезболивающее', price: 25, note: '+50 здоровья', hp: 50 },
  medkit: { name: 'Аптечка с собой', price: 60, note: 'Сработает сама, когда станет совсем плохо', med: 1 },
  chips: { name: 'Чипсы', price: 7, note: '+15 здоровья', hp: 15 },
  energy: { name: 'Энергетик', price: 10, note: 'Две минуты бегаете быстрее', hp: 5, run: 120 },
  lotto: { name: 'Лотерейный билет', price: 10, note: 'Можно выиграть до $5 000', lotto: 1 },
  disc: { name: 'Редкая пластинка', price: 40, note: 'Соберите все шесть — приз коллекционера $1 500', disc: 1 },
  walkman: { name: 'Плеер с наушниками', price: 180, note: 'Музыка играет и пешком', walk: 1 },
};
export const STOCK = { cafe: ['espresso', 'croissant', 'breakfast'], diner: ['pizza', 'burger', 'combo'], bar: ['cola', 'cocktail', 'tip'], pharm: ['pills', 'medkit'], market: ['chips', 'energy', 'lotto'], vinyl: ['disc', 'walkman'], arcade: [] };
export const MED = { max: 3, at: 25, hp: 55 }, DISCS = 6, DISC_PRIZE = 1500;
// лотерея: доля случаев и выигрыш; в среднем возвращает меньше цены билета
export const LOTTO = [[0.0004, 5000], [0.012, 200], [0.05, 50], [0.16, 10]];
export const lottoRoll = (r) => { for (const [p, w] of LOTTO) { if (r < p) return w; r -= p; } return 0; };
export const RUNK = 1.16; // во сколько раз быстрее бег после кофе и энергетика
export const goodName = (id) => tr(GOODS[id].name);
