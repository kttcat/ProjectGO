// The second line of the subtitles, for the part of the trip that was written
// with one. Up the road the two lines agree; at the crossing they stop agreeing
// (../border/js/film.js); down in the ruins nobody is checking any more, and
// they say the same thing again.
//
// The ruins put their sentences together from pieces, so this does too: the
// longest piece that fits, from left to right. A sentence with a piece that is
// not here comes back without a second line, and tools/test_littoral_trip.mjs fails.
import { ITEMS } from '../ebb/js/config.js';

const THINGS = { stove: 'stove', lights: 'string lights', canvas: 'cinema screen', peach: 'tinned peaches', blanket: 'blanket', cake: 'birthday cake', radio: 'radio', boots: 'rubber boots' };
const GOT = { stove: 'The flame is still on.', lights: 'Not one bulb is broken.', canvas: "It is showing today's sky.", peach: 'Best before: tomorrow.', blanket: 'Still warm.', cake: 'The candles have not burned down.', radio: 'It is reading out the tide times.', boots: 'Now you can ride through deeper water.' };
const PUT = { stove: 'The water is boiling.', lights: 'The broken bridge is as bright as a street.', canvas: 'The wind goes past outside the cloth.', peach: 'The peaches are sweet.', blanket: 'Big enough for two.', cake: "It was nobody's birthday. We blew out the candles anyway.", radio: "The radio says tomorrow is four o'clock too.", boots: 'A small crab has moved into the boots.' };

export const PIECES = {
  '海退到最遠了。氣球下面，都還有東西。': 'The sea is as far out as it goes. There is something under every balloon.',
  '遠處有一顆氣球鬆開，飄走了。': 'Far off, a balloon comes loose and drifts away.',
  '連雨鞋都不夠深了。': 'Too deep, even in boots.', '再過去，水就太深了。': 'Any further and it is too deep.',
  '海在回來了。': 'The sea is coming back.', '水快到牆上那條線了。': 'The water is nearly at the line on the wall.',
  '城裡沒有東西要拿了。坐下吧。': 'Nothing left to fetch. Sit down.',
  '門的另一邊是水。': 'There is water on the other side of the door.', '門的另一邊，還是四點。': "On the other side of the door it is still four o'clock.",
  '潮水把你送回了營地。': 'The tide carried you back to camp.', '潮水把你送回營地，留下了': 'The tide carried you back to camp and kept the ', '和': ' and the ', '。': '. ',
  '「喂？你那邊幾點？」「四點。」「我們這邊也是。」': '"Hello? What time is it there?" "Four." "Here too."', '「不用趕。海會等你先走。」': '"No hurry. The sea will let you go first."', '「燈不用關。」': '"Leave the lights on."',
  '「': '"', '還在。」': '. Still there."', '，': ': ', '北邊還有一間廚房': 'A kitchen, up north', '彎巷裡的遊樂場': 'The playground in the crooked lane', '西南邊的露天戲院': 'The open-air cinema, southwest', '海邊的雜貨店': 'The grocery by the sea', '東邊有人把客廳留著': 'Someone left a living room, east', '大道旁邊有一場生日會': 'A birthday party by the avenue', '西邊的教室': 'The classroom, west', '東南邊的泳池': 'The pool, southeast',
  '天晚了': 'It is late', '不在這裡了': 'It is not here any more', '架上滿了，先回營地': 'The rack is full. Back to camp first',
};
for (const [id, i] of Object.entries(ITEMS)) { PIECES[i.name] = THINGS[id]; PIECES[i.got] = GOT[id]; PIECES[i.put] = `${PUT[id]} `; }
const KEYS = Object.keys(PIECES).sort((a, b) => b.length - a.length);

// What the trip itself adds, said and written.
export const SAID = {
  bike: ['騎著它，天就亮了。', 'You ride it, and it is morning.'],
  ship: ['海先退走了。船擱在突堤旁邊，機車還在。', 'The sea left first. The boat is aground. The bike is still here.'],
  hello: ['海退到最遠了，昨晚的街還在。氣球下面都有東西。', 'The sea is as far out as it goes. Last night\'s street is still here.'],
  above: ['海到腳邊了。從上面看，比較清楚。', 'The sea is at your feet. It is easier to see from above.'],
  seen: ['水下面有一個影子，比街還寬。', 'There is a shadow in the water, wider than the street.'],
  heard: ['它聽得見引擎。放開油門，或往高處走。', 'It can hear the engine. Let go of the throttle, or head uphill.'],
  waded: ['它聽得見水聲。站著別動，或往高處走。', 'It can hear you wading. Stand still, or head uphill.'],
  hit: ['它只是翻了個身。浪把你推往淺處。', 'It only turned over. The wave put you in the shallows.'],
  gone: ['影子游回比較深的地方了。', 'The shadow has gone back to where it is deep.'],
  camp: ['斷橋上有人紮過營。', 'Somebody has camped on the broken bridge.'],
  hall: ['裡面還是四點。', "Inside, it is still four o'clock."],
  earth: ['土地公還在這裡。香也還在燒。', 'The Earth God is still here. So is the incense.'], stone: ['石敢當沒有倒。昨晚的水線就停在它腳邊。', 'The stone is still standing. Last night\'s waterline stops at its foot.'],
  greet: ['「土地公，借住一天。」東西會幫你顧著。', '"May I stay a day?" He will mind your things.'], raise: ['扶正了。潮水到這裡會先停一下。', 'Upright again. The tide will wait here a while.'],
  held: ['潮水在石敢當前面停下來了。', 'The tide has stopped in front of the stone.'], kept: ['潮水把你送回營地。東西一件都沒有少。', 'The tide carried you back to camp. Nothing is missing.'],
};

export function translate(zh) {
  let rest = zh, out = ''; while (rest) { const k = KEYS.find((q) => rest.startsWith(q)); if (!k) return ''; out += PIECES[k] + (k.length > 3 && rest.length > k.length && /[.?!"]$/.test(PIECES[k]) ? ' ' : ''); rest = rest.slice(k.length); }
  out = out.replace(/ +/g, ' ').replace(/ ([.:"])$/, '$1').replace(/^" /, '"').trim(); return out.charAt(0).toUpperCase() + out.slice(1);
}
export const both = (l) => (!l ? null : Array.isArray(l) ? l : [l, translate(l)]);
