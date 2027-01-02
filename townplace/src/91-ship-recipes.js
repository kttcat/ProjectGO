// 91-ship-recipes: the recipe book (pure data, Node-safe).
// Five fish, nine ways to season them, forty-five cards. A card is
// written the first time the dish is served and is only ever words: it
// gives no SAN, no luck and no price, and nothing here can be bought.
// Which cards exist is decided in 81 (DISHES); this file says what is on them.
import { CREW, DISHES, FISH, PLACES, PLAIN, dishKey } from './81-ship-log.js';

const TIP = {
  grouper: '肉厚，火小一點，慢慢等。',
  squid: '一捲起來就好。多等一下，就咬不動。',
  bream: '皮薄，擦乾再下鍋，才不會黏。',
  threadfin: '自己有油，鍋裡少放一點。',
  rabbit: '背上的刺有毒。先剪掉，再煮。',
};
// how: what to do with it. say: who has an opinion, and the opinion.
const WAY = {
  plain: ['煎到金黃，加水滾一下。什麼都不放。', 4, '（他喝完湯，把碗倒過來給你看。）'],
  'sheko.0': ['番茄切大塊，先煎出汁，再把魚放回去。', 2, '湯汁留給我拌飯。'],
  'sheko.1': ['兩面抹海鹽，放一會兒，擦乾再煎。', 1, '鹹得剛好。像風。'],
  'sheko.2': ['薑切細，油熱先下。香了才放魚。', 3, '今晚站船尾，不會冷了。'],
  'sheko.3': ['蔥白先煎，蔥綠等起鍋才放。', 0, '蔥綠先放會苦。我講過三次。'],
  'mawan.0': ['粗鹽鋪在鍋底，小火，不要急著翻。', 1, '以前的鹽，也是這樣一粒一粒。'],
  'mawan.1': ['冬菜先洗過，再跟魚一起蓋鍋燜。', 0, '沒洗？那你多喝兩碗水。'],
  'mawan.2': ['蝦醬用油炒開。一小匙就夠。', 2, '好臭！……再給我一塊。'],
  'mawan.3': ['起鍋才擠檸檬。太早擠，會苦。', 3, '酸的醒眼睛。晚上好認人。'],
};
export const TASTE_WORD = { right: '剛剛好', soft: '嫩了一口氣', brown: '老了一點', raw: '那次沒熟', burnt: '那次焦了' };

export const RECIPES = FISH.map((f) => ({ fish: f, cards: [['plain', null, null], ...PLACES.flatMap((p) => p.spots.map((s, k) => [`${p.id}.${k}`, p, s, k]))].map(([way, place, spot, k]) => {
  const key = place ? dishKey(f.id, place.id, k) : dishKey(f.id), [how, who, say] = WAY[way];
  return { key, way, fish: f.id, name: DISHES.get(key), from: place ? `${place.name}，${spot.name}` : '船上', gives: spot?.gives ?? null, color: spot?.color ?? null,
    how, tip: TIP[f.id], who: CREW[who].id, say, hint: place ? `釣到${f.name}，到${place.name}找${spot.name}` : `釣到${f.name}，不等送菜就下鍋` };
}) }));
export const cardOf = (key) => RECIPES.flatMap((r) => r.cards).find((c) => c.key === key) ?? null;
export const TOTAL = DISHES.size;
export { PLAIN };
