// The second line of the subtitles on the road and at the camp. Keyed by the
// first line, so a line that is changed or added without one is caught by
// tools/test_littoral.mjs. No DOM, no three.js.
// What is written is Mandarin as written in Taiwan. What is heard stays as it
// was: the radio out there speaks Cantonese (events.js, dreamsound.js).
import { count } from './north.js';

export const EN = {
  // the radio
  '各位乘客，本班車不設終點。': 'Passengers, please note: this service has no last stop.',
  '氣象台說，今晚有小雨。明天不會來。': 'The Observatory says light rain tonight. Tomorrow is not coming.',
  '山上那個人，還在那裡等。': 'The one on the hill is still waiting.',
  '現在時間，三點五十九分。': 'The time is three fifty-nine.',
  '海底的珠子，還沒熄燈。': 'The pearls on the seabed still have their lights on.',
  '對面那棟樓，一直都在。': 'The building across the water has been there all along.',
  '天亮了。': 'It is morning.',
  '八盞燈，正往這邊走來。': 'Eight lights are walking this way.',
  // the phone
  '喂？': 'Hello?', '你到哪裡了？': 'How far have you got?', '不用急，慢慢開。': 'No rush. Drive slowly.', '燈幫你留著。': 'I left the light on for you.',
  '吃飯了嗎？': 'Have you eaten?', '早點睡。': 'Go to bed early.', '明天見。': 'See you tomorrow.', '未接來電': 'Missed call',
  // the camp
  '元洲仔。夜還沒有過去。': 'Yuen Chau Tsai. The night is not over yet.', '天要亮了，霧開始上來。': 'It is getting light. The fog is coming up.',
  '手上有事。': 'Your hands are full.', '做過了。': 'Done already.', '先打開桌椅。': 'Set up the table and chairs first.', '還沒煮。': 'Nothing is cooked yet.', '還在路上。': 'Still on the road.',
  '燈亮了。': 'The light is on.', '這樣就有屋簷了。': 'Now there are eaves.', '兩張椅子，一張空著。': 'Two chairs, one of them empty.', '水滾了。': 'The water is boiling.', '是熱的。': 'It is hot.',
  '風會慢慢把它吹乾。': 'The wind will dry it, slowly.', '客廳搬到了海邊。': 'The living room has moved to the sea.', '今晚不開車了。': 'No more driving tonight.',
  '找回來的零錢是一九九七年的。': 'The change is from 1997.', '雪花也算一種天氣。': 'Static counts as weather too.', '它沒有停下來的打算。': 'It has no plans to stop.', '比記得的短。': 'Shorter than you remember.',
  '線接上了。油漆還沒乾。': 'The line joins up. The paint is still wet.', '最裡面那盞燈，離這裡比較遠。': 'The innermost light is further away.', '沒有人應門。樓上的燈亮了。': 'Nobody answers. A light comes on upstairs.', '「借地七英尺」。沒有寫哪一天要還。': '"Seven feet of land, on loan." It does not say until when.',
  '門後還是三點五十九分。': 'Behind the door it is still three fifty-nine.', '第三碟一直沒有轉過來。': 'The third plate never comes round.', '沒有人生日。': 'It is nobody\'s birthday.', '凌晨的冰淇淋化得比較慢。': 'Ice cream melts more slowly before dawn.',
  '隔壁包廂有人在合音。': 'Somebody in the next room is singing harmony.', '肩膀還記得方向盤。': 'Your shoulders still remember the wheel.', '十一台電視，同一片雪花。': 'Eleven televisions, the same static.',
  '四塊地方都在水上，全部記得。': 'All four places are out on the water, every piece remembered.',
};

// What the night remembers is put together from a name and a number (north.js).
const PLACE = { 天井: 'The lightwell', 圓環: 'The roundabout', 斜街: 'The sloping street', 彩屋: 'The painted houses' };
const N = Object.fromEntries(Array.from({ length: 25 }, (_, n) => [count(n), n])), of = (w) => (N[w] === 1 ? '1 piece' : `${N[w]} pieces`);
const RULES = [
  [/^(..)，全部記得。$/, (p) => `${PLACE[p]}: you remember all of it.`],
  [/^(..)，記得(.+)塊。其餘的亮著。$/, (p, n) => `${PLACE[p]}: ${of(n)} remembered. The rest is lit.`],
  [/^(..)，想不起來了。燈還亮著。$/, (p) => `${PLACE[p]}: gone. The lights are still on.`],
  [/^四塊地方都在水上。忘掉的(.+)塊，有別的燈。$/, (n) => `All four places are out on the water. Other lights stand in for the ${of(n)} you forgot.`],
];
export const english = (zh) => { if (EN[zh]) return EN[zh]; for (const [r, f] of RULES) { const m = zh.match(r); if (m) return f(...m.slice(1)); } return ''; };
