// 88-ship-errand: what the crew ask you to carry (pure logic, Node-safe).
// They live a few steps apart and never say it to each other, so the
// soup and the sentence both go through your hands. One ring a day:
// three errands that end where they began. Nothing expires. What you did
// not deliver stays in your pocket until tomorrow.
// People are places in CREW (81): 0 stove, 1 helm, 2 net, 3 lamp, 4 mute.
export const ME = 5;
const STOVE = 0, HELM = 1, NET = 2, LAMP = 3, MUTE = 4;

// Ten pairs in a crew of five; a delivery ties its pair.
export const PAIRS = [[0, 1], [0, 2], [0, 3], [0, 4], [1, 2], [1, 3], [1, 4], [2, 3], [2, 4], [3, 4]];
export const pairOf = (a, b) => PAIRS.findIndex(([x, y]) => (x === a && y === b) || (x === b && y === a));

// A thing has a shape and a colour and is simply handed over. A word can
// be said two ways; `fit` marks what that person is able to hear, and
// whoever sends it gives the hint. Neither way fails.
// tag: what the receiver can tell you at night about today.
const thing = (from, to, item, shape, color, ask, reply) => ({ kind: 'thing', from, to, item, tag: item, shape, color, ask, reply });
const word = (from, to, tag, ask, fit, ...say) => ({ kind: 'word', from, to, item: '一句話', tag, ask, fit, say: say.map(([text, reply]) => ({ text, reply })) });

export const RINGS = [
  { end: '薑湯出去，圍裙回來。灶姐這一圈，走完了。', hops: [
    thing(STOVE, HELM, '薑湯', 'bowl', 0xf3c9a5, '這碗薑湯給老舵。我拿去，他說不冷。你拿去，他會喝。', '誰說我冷。（他兩隻手捧著，沒有放下。）'),
    word(HELM, NET, '老舵的一句話', '跟網仔說，昨晚那張網收邊收歪了。那小子一聽人家挑錯，就縮回去。', 1,
      ['老舵說你的網收歪了。', '喔。（他低頭開始拆。）我重來。'],
      ['老舵看過你的網，要教你收邊。', '他有看？等我，我去拿線！']),
    thing(NET, STOVE, '補好的圍裙', 'cloth', 0xa9d6c5, '灶姐的圍裙破了洞，我偷偷補了。你拿去，別說是我。', '針腳歪成這樣，還會有誰。（她當場就繫上了。）'),
  ] },
  { end: '一塊布，一句話，一罐油。燈婆這一圈，走完了。', hops: [
    thing(LAMP, MUTE, '軟棉布', 'cloth', 0xcdbbe6, '阿默的手裂了。這塊布軟，叫他包著。我給，他會推回來。', '（他把布一圈一圈繞好，朝燈婆敲了兩下。）'),
    word(MUTE, STOVE, '阿默的比劃', '（他指指灶姐的鍋，兩手比了個大圓，再拍拍自己的肚子。）', 1,
      ['阿默說，你的鍋太大。', '大？我用二十年了。……他是看我刷得累吧。'],
      ['阿默說，昨天那頓他吃得很飽。', '他說的？（她把火轉小，笑了。）那今天多煮一點。']),
    thing(STOVE, LAMP, '一罐清油', 'jar', 0xf2d27a, '煎魚剩的油，我濾過三遍，點得著。給燈婆，她最近燈都捻得很小。', '有魚味的燈。（她把燈芯挑高了一格。）今晚人好認。'),
  ] },
  { end: '網仔站起來，自己走去問老舵。這條線，不用你拉了。', hops: [
    thing(NET, LAMP, '玻璃浮子', 'float', 0xa8dcd6, '網裡撈到一顆玻璃浮子，可以當燈罩吧？你幫我問燈婆，我怕她說我亂撿。', '亂撿。（她對著光看了很久。）……撿得好。'),
    word(LAMP, HELM, '燈婆的一句話', '叫老舵夜裡少站一更，那更我來。他膝蓋響，我在船尾都聽見。他最怕人說他老。', 1,
      ['燈婆聽見你膝蓋響，叫你少站一更。', '響的是舵。（他偷偷換了一條腿站。）'],
      ['燈婆想跟你分一更，她來站。', '她要站？……也好。我煮茶等她換班。']),
    thing(HELM, NET, '三種繩結', 'rope', 0xf0dcae, '這條短繩給網仔。我打了三種結，叫他拆開，再打回去。', '三種？（他已經坐下來拆了。）第二種怎麼打的……我自己去問他。'),
  ] },
  { end: '望遠鏡出去，海怪回來。老舵這一圈，走完了。', hops: [
    thing(HELM, MUTE, '舊望遠鏡', 'tube', 0xe7c36a, '阿默看水看得最遠。這支望遠鏡給他，放我這裡只會生鏽。', '（他看海，看岸，最後轉過來，把老舵看了很久。）'),
    word(MUTE, NET, '阿默的手勢', '（他指指網仔，雙手貼在臉邊當枕頭，再慢慢搖頭。）', 1,
      ['阿默說你睡太多。', '我哪有！……好啦，我去洗把臉。'],
      ['阿默看見你昨晚沒睡好。', '他看見了？我夢到數人，一直數不完。今晚我坐他旁邊。']),
    thing(NET, HELM, '一張畫', 'note', 0xf6d3d6, '我畫了老舵，鬍子畫太大。你拿給他。他要是皺眉，你就說是海怪。', '這海怪長得不錯。（他把畫夾進航海日誌。）'),
  ] },
  { end: '船上多了一面橘色小旗。從水面上看，很遠都看得見。', hops: [
    thing(MUTE, STOVE, '補過的碗', 'bowl', 0xa9cbe8, '（他從懷裡拿出一只補過的碗，指指灶姐，再伸出六根手指。）', '第六個碗。我以為早就破了。（她放在最順手的那一格。）'),
    word(STOVE, LAMP, '灶姐的一句話', '跟燈婆說，今晚點名，先照那個提燈的。就說我講的。', null,
      ['灶姐說，今晚先照提燈的人。', '提燈的照不到自己，才要我們來照。這個我記得。'],
      ['灶姐要你多看我一眼。', '看著呢。從第一晚就看著。']),
    { kind: 'thing', from: LAMP, to: ME, item: '橘色小旗', tag: '橘色小旗', shape: 'cloth', color: 0xf3a15f, ask: '這一份不用送。是你的。' },
  ] },
];
export const TAGS = [...new Set(RINGS.flatMap((r) => r.hops.filter((h) => h.to !== ME).map((h) => h.tag)))];
// After this many rings every pair has been tied once (four).
export const WHOLE = RINGS.findIndex((_, k) => new Set(RINGS.slice(0, k + 1).flatMap((r) => r.hops.map((h) => pairOf(h.from, h.to))).filter((p) => p >= 0)).size === PAIRS.length) + 1;

export class Errands {
  constructor(saved = null) {
    this.ring = saved?.ring ?? 0;           // rings finished so far
    this.step = saved?.step ?? 0;
    this.held = saved?.held ?? false;       // is it in your hands yet
    this.ties = saved?.ties ? [...saved.ties] : PAIRS.map(() => 0);
    this.newDay();
  }
  newDay() { this.rest = false; this.got = {}; } // rest: today's ring is done
  get hop() { return this.rest ? null : RINGS[this.ring % RINGS.length].hops[this.step]; }
  get tied() { return this.ties.filter(Boolean).length; }
  get mine() { return this.ring >= RINGS.length; } // the orange flag
  // Somebody asks. Returns the errand, or null if it is not their turn.
  offer(i) { const h = this.hop; if (!h || this.held || i !== h.from) return null; this.held = true; return h; }
  // You hand it over, or say it. The receiver passes you the next one at once.
  give(i, pick = 0) {
    const h = this.hop; if (!h || !this.held || i !== h.to) return null;
    const ring = RINGS[this.ring % RINGS.length], p = pairOf(h.from, h.to), first = this.ties[p] === 0;
    this.ties[p]++; this.got[i] = h.tag; this.step++;
    const next = ring.hops[this.step] ?? null, done = !next || next.to === ME;
    if (done) { this.ring++; this.step = 0; this.held = false; this.rest = true; }
    return { text: h.kind === 'word' ? h.say[pick].reply : h.reply, kind: h.kind, fit: h.kind === 'thing' || h.fit === null || h.fit === pick, first,
      next, end: done ? ring.end : null, full: done && this.ring === WHOLE };
  }
  save() { return { ring: this.ring, step: this.step, held: this.held, ties: [...this.ties] }; }
}
// Bad social data costs the errands, never the voyage.
export function parseErrands(s) {
  const int = (v, hi) => Number.isInteger(v) && v >= 0 && v <= hi;
  if (!s || typeof s !== 'object' || !int(s.ring, 1e5) || !int(s.step, 2) || typeof s.held !== 'boolean' || (s.step > 0 && !s.held)) return null;
  if (RINGS[s.ring % RINGS.length].hops[s.step].to === ME) return null;
  if (!Array.isArray(s.ties) || s.ties.length !== PAIRS.length || !s.ties.every((n) => int(n, 1e6))) return null;
  return { ring: s.ring, step: s.step, held: s.held, ties: [...s.ties] };
}
