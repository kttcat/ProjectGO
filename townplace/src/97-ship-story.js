// 97-ship-story: what each of them means by it (pure data and logic, Node-safe).
// At roll call everybody answers with the same few words, every night. Each
// answer turns out to be literally true, and that is the story. Six people,
// six answers: the five on deck, and BIG CHUM on channel six.
// A story opens at night, from the count itself: what you did by day decides
// who has something to say, the lamp on a face lets you ask. One a night.
// It costs no oil, gives no SAN, and nothing here is for sale or can be lost.
// What changes is what they answer from then on, and one small thing on deck.
// Pictures are 95, the page is 98, what is left on deck is 78.
import { CREW } from './81-ship-log.js';
import { CHUM } from './92-ship-radio.js';
import { FOLK as NET_FOLK, STORY as NET_STORY } from './72-crew-net.js';

// --- how a story is written ---
// A beat is one thing on the page: somebody speaks (`who`), or nobody does
// (a caption); a question has `picks`, and each leads back to the same road;
// `act` hands it to you (see the small things to do, below).
// mood: how the person the story belongs to stands while it is said (95).
const say = (who, text, mood = '', more = {}) => ({ who, text, mood, ...more });
const cap = (text, mood, more = {}) => ({ text, mood, ...more });
const ask = (text, ...picks) => ({ ask: text, picks: picks.map(([label, ...then]) => ({ label, then })) });
const act = (name) => ({ act: name });

// The net mender already has his, on a page of his own (72, 76). It is read
// from there, so there is one text and not two.
const FACE = { asleep: 'shut', awake: 'up', smile: 'warm', shy: 'warm', low: 'low', sleepy: '' };
// coat: ' oil' his oilskin, ' six' the patched one with a gap, ' sewn' once your piece is in.
const netPart = (id) => {
  let coat = ' oil'; const from = (b) => {
    if (b.skin) coat = ' six'; if (b.sewn) coat = ' sewn'; const more = { mood: (FACE[b.face] ?? '') + coat, ...(b.count ? { count: b.count } : {}) };
    if (b.ask) return { ask: b.ask, ...more, picks: b.picks.map((p) => ({ label: p.label, then: p.then.map(from) })) };
    return b.who == null ? { text: b.text, ...more } : { who: NET_FOLK[b.who].id, text: b.text, ...more };
  };
  const p = NET_STORY.parts.find((q) => q.id === id); return { hour: p.hour, beats: p.ring ? [act('ring')] : p.beats.map(from) };
};

// The answer at roll call is in 81 and 92. after: what it becomes. how: what opens it.
// parts: that night. coda: the morning after, at dawn on deck.
export const TALES = [
  { id: 'stove', title: '鍋還熱著', how: '開過飯的晚上，照到她的臉，再跟她說話。', after: '鍋還熱著。你那份在裡面。', left: '灶邊多了一張食譜卡，是你寫的。',
    parts: [{ hour: 'night', beats: [
      cap('你把她那句話又說了一遍：「鍋還熱著？」'),
      say('stove', '就是那個意思。你自己摸。'),
      cap('鍋是熱的。蓋子底下留著一份飯，沒有人動過。', 'away'),
      ask('她看著火，不看你。',
        ['這份留給誰？', say('stove', '還沒回來的那個。', 'away')],
        ['你自己還沒吃？', say('stove', '吃過了。這份不是我的。', 'away')]),
      say('stove', '以前我在岸上開店。打烊以後，鍋裡也留一份。總有人晚到。'),
      say('stove', '後來那條街拆了。鍋我搬走了。留一份的習慣，也跟著上了船。', 'low'),
      ask('她把鍋蓋蓋回去。',
        ['沒想過回岸上嗎？', say('stove', '回去過一次。站在路中間，想不起來店門朝哪一邊。', 'low'), say('stove', '從那天起，我暈岸。')],
        ['你說過，你暈岸。', cap('她的手停了一下。', 'low'), say('stove', '站在那條路中間，找不到自己的門。換你，你也暈。')]),
      cap('她拉開灶邊的抽屜。一疊食譜卡，邊角都是油。最後一張只寫了兩個字：晚到。', ''),
      say('stove', '店裡的菜我都寫下來了。只有這道寫不出來。每晚剩的都不一樣。'),
      say('stove', '你來寫。這艘船上，最晚到的就是你。', 'up'),
      act('card'),
      say('stove', '「{card}」……嗯。這個我會做。', 'warm'),
      ask('她把那份飯推到你面前。',
        ['這不是留給別人的嗎？', say('stove', '你上船那天，鍋就是熱的。你沒問，我就沒講。', 'warm')],
        ['我可以吃？', say('stove', '你上船那天就可以了。是你自己沒問。', 'warm')]),
      cap('你吃完了。她把鍋刷乾淨，又放了一份進去。', 'away'),
      say('stove', '看什麼。明天還有人會晚到。', 'warm'),
    ] }],
    coda: [
      cap('天亮了。灶邊多釘了一張卡，第一行是你的字。'),
      say('stove', '你的名字我補上去了。以後有人問這道菜誰寫的，我就指你。', 'warm'),
    ] },

  { id: 'helm', title: '一根火柴', how: '白天自己掌過舵的那一晚，照到他的臉，再跟他說話。', after: '舵在，我在。你也在。', left: '艙房後面多了一張凳子，你也可以坐。',
    parts: [{ hour: 'night', beats: [
      cap('錨下了，船不走。他的手還在舵輪上。'),
      say('helm', '舵在，我在。就是字面上的意思。'),
      cap('輪子的木頭上，磨出了兩個手掌的形狀。', 'away'),
      ask('他的膝蓋響了一聲。',
        ['錨都下了，去睡吧。', say('helm', '睡過。有一次。', 'away')],
        ['菸斗怎麼從來不點？', say('helm', '點過。有一次。', 'away')]),
      say('helm', '一根火柴的時間。我背著風，低下頭，點菸。', 'low'),
      say('helm', '抬起頭，船已經轉了半圈。船尾那盞小燈，不見了。'),
      cap('那盞燈是一條舢舨。划船的人回頭找船，船已經不在原來那一邊。', 'low'),
      say('helm', '就是現在守第六頻道的那個。燈升上去，她自己划回來了。鞋是乾的。'),
      say('helm', '她說，是自己貪看岸上的燈。她不知道，那時候我低著頭。', 'low'),
      ask('菸斗咬在他嘴裡，是冷的。',
        ['所以你不敢再放手。', say('helm', '手放著，心裡才有數。')],
        ['那不是你的錯。', say('helm', '我沒說是錯。我是說，我記得。')]),
      say('helm', '你白天碰過舵，知道它有多重。', 'up'),
      say('helm', '站在舵邊的時候，你也算一個人。……今晚算一次，好不好？', 'up'),
      act('watch'),
      say('helm', '……我睡著了？', 'up'),
      ask('船還在原來的地方。',
        ['一根火柴的時間。', cap('他笑了，笑到咳。', 'warm'), say('helm', '騙人。天都快亮了。', 'warm')],
        ['整整一更。', say('helm', '……腳麻了吧。我知道那個感覺。', 'warm')]),
      cap('他把菸斗拿下來看了看，又放回嘴裡。還是沒有點。', 'away'),
      say('helm', '還有一個人，我沒跟她講。再說吧。'),
    ] }],
    coda: [
      cap('早上，艙房後面多了一張凳子。腳用繩子綁死了，浪來也不會倒。'),
      say('helm', '膝蓋不好的人坐的。……你站累了，也可以坐。', 'warm'),
    ] },

  { id: 'lamp', title: '先看邊，再看臉', how: '晚上用燈油問過一句話以後，照到她的臉，再跟她說話。', after: '燈亮著，人就在。你的邊最好認。', left: '每個人的領口都多了一道白邊。',
    parts: [{ hour: 'night', beats: [
      cap('她說「人就在」的時候，臉朝著你左邊的空氣。', 'away'),
      ask('你把燈換到另一隻手。她的眼睛跟著燈走，沒有跟著你。',
        ['你在看哪裡？', say('lamp', '……看燈。燈在哪，我就看哪。', 'away')],
        ['你看得見我嗎？', say('lamp', '小聲一點。整艘船都聽見了。')]),
      say('lamp', '三年了。先是書上的字，再來是魚刺，去年輪到臉。', 'low'),
      say('lamp', '臉糊了，邊還在。燈一照，人有邊，水沒有。我就認邊。'),
      cap('她總是先看邊，再看臉。原來後面那一步，是做給你們看的。', 'low'),
      ask('她把燈罩又擦了一遍。',
        ['他們知道嗎？', say('lamp', '知道了，會來搶我的燈。')],
        ['你怕不怕？', say('lamp', '怕什麼。怕油貴。', 'warm')]),
      say('lamp', '你來試試。燈放低，眼睛瞇起來。', 'up'),
      act('edges'),
      say('lamp', '這個我最先認得。光從你手上出來，你的邊最亮。', 'warm'),
      say('lamp', '你老是數漏你自己。我從來沒有。', 'warm'),
      ask('燈芯跳了一下。',
        ['名冊上的字，我唸給你聽。', say('lamp', '字你唸，邊我看。兩個人湊一雙眼睛，夠用了。', 'warm')],
        ['我幫你把燈芯挑高。', say('lamp', '一格就好。……對。現在我看見你的鼻子了。', 'up'), say('lamp', '騙你的。', 'warm')]),
      say('lamp', '老了，事情要一件一件還回去。認人這件，我還想留著。'),
    ] }],
    coda: [
      cap('早上，每個人的領口都多了一道白邊，縫得很密。'),
      say('net', '線太多。順手。'),
      cap('她一個一個看過去，一個都沒有認錯。', 'up'),
      say('lamp', '……誰講的。', 'warm'),
      say('stove', '講什麼？我們什麼都不知道。'),
    ] },

  { id: 'mute', title: '兩下', how: '白天釣到魚的那一晚，照到他的臉，再跟他說話。', after: '（敲兩下，停住，等你也敲兩下。）', left: '船舷掛了一塊敲板。敲兩下，一定有人回。',
    parts: [{ hour: 'night', beats: [
      cap('他敲兩下。你正要走，才發現他沒有在看你。', 'away'),
      cap('他看著船舷外面，黑的那一邊。手掌貼著船板，等了很久。', 'away'),
      ask('你等他抬起頭。',
        ['那兩下，是敲給誰的？', say('mute', '（他用手指沾水，在船板上寫：不知道。）')],
        ['把耳朵貼到船板上。', cap('木頭裡有水聲，很遠，很慢。像有人在隔壁翻身。', 'away'), say('mute', '（他看著你，點點頭。）')]),
      cap('他寫字給你看。水乾得很快，你得讀快一點。', ''),
      say('mute', '（以前我用喊的。起霧的晚上，我喊船。）'),
      say('mute', '（有一條小船聽見了。可是霧裡的聲音，四面八方都是。）', 'low'),
      say('mute', '（它轉頭，往聲音那邊去。那邊沒有我。）', 'low'),
      cap('最後幾個字還沒乾，他就用手掌抹掉了。', 'low'),
      say('mute', '（後來我改用敲的。聲音走木頭，走水，是直的。）'),
      say('mute', '（敲兩下，水裡的人就知道船在哪裡。）'),
      ask('他的手又放回船板上。',
        ['有人敲回來過嗎？', say('mute', '（他想了想，聳聳肩。然後又敲兩下。）')],
        ['我陪你敲。', say('mute', '（他往旁邊讓了半步。）', 'up')]),
      act('knock'),
      cap('敲完，你們兩個一起等。水聲。風。', 'away'),
      cap('咚，咚。從船頭來的。', 'up', { snd: 'knock' }),
      cap('咚，咚。灶台那邊。咚，咚。船尾。', 'up', { snd: 'knock' }),
      cap('你提燈回頭照。鍋鏟敲著灶，菸斗敲著舵，燈座敲著桅杆，浮子敲著船板。', 'up', { snd: 'knock' }),
      say('stove', '敲好幾年了。就你沒聽見，你都只聽外面。', ''),
      say('net', '我每次都敲最大聲！', ''),
      cap('他張開嘴，沒有聲音出來。他又閉上，笑了。', 'warm'),
    ] }],
    coda: [
      cap('早上，船舷掛了一塊木板，旁邊吊著一支小槌。誰睡不著，就去敲兩下。一定有人回。'),
      say('mute', '（他對你敲了三下。這次你聽得懂：去睡。）', 'warm', { snd: 'knock' }),
    ] },

  { id: 'net', title: NET_STORY.title, how: '照到他的臉，再跟他說話。哪一晚都可以。', after: '到。……我睡過了。', left: '他換上了六家衣，六個人各一塊布。',
    parts: [{ hour: 'night', beats: [cap('「到。我沒睡。」他答得太快了。你想起今天傍晚看見的事。', 'up oil')] }, netPart('asleep'), netPart('ring'), netPart('count')],
    coda: netPart('coat').beats },

  { id: 'chum', title: '第二聲「喂」', how: '聽過老舵那一段以後，名冊寫對的那一晚，她會自己叫你。', after: '這裡是第六頻道。喂。都在。', left: '桅杆綁了一條粉紅緞帶，老舵的菸斗點著了。',
    parts: [{ hour: 'night', beats: [
      cap('名冊寫好了。船舷的喇叭沙沙響了一下。', '', { snd: 'static' }),
      say('chum', '這裡是第六頻道。喂，喂。……你還沒睡，對吧？'),
      ask('喇叭裡有她喝湯的聲音。',
        ['為什麼每次都喂兩聲？', say('chum', '第一聲，給聽得見的人。第二聲，給聽不見的。')],
        ['你怎麼也還沒睡？', say('chum', '晚上才有人需要我啊。第一聲喂，給聽得見的人。第二聲，給聽不見的。')]),
      say('chum', '大家聽到 BIG CHUM，都以為是個大塊頭。那是貼在機器上的膠帶，前一個守的人留下來的。'),
      say('chum', '我來的第一天，有人在那頭喊：BIG CHUM？我不敢說不是，就說：喂。', 'warm'),
      say('lamp', '那年她二十三，穿得像一塊蛋糕。'),
      say('chum', '水手服是我媽做的！她嫌太素，縫了三層花邊。老舵只說：這會卡到繩子。', 'warm'),
      cap('喇叭安靜了一下。她把聲音放小。', 'low', { snd: 'static' }),
      say('chum', '我跟你講過，我划遠的那一次。我只講了一半。', 'low'),
      say('chum', '那天黑到分不出天跟海。我不知道往哪邊划。', 'low'),
      say('chum', '然後很遠的地方，亮了一下。很小，一下就沒了。是一根火柴。', 'up'),
      say('chum', '我就往那一下划。划了很久，船上的燈才升起來。'),
      ask('老舵說過的那根火柴。',
        ['他以為你不知道。', say('chum', '我知道他以為我不知道。頻道開著，我怕他不好意思，就一直沒講。')],
        ['是那根火柴帶你回來的。', say('chum', '對。……講出來好短喔。我放了這麼久。')]),
      say('chum', '幫我一個忙。夜裡頻道會飄，你轉旋鈕，把他們五個都找出來。我想一次講完。', 'up'),
      act('tune'),
      say('chum', '都在？……老舵。那天那根火柴，我看見了。我是照著它回來的。'),
      cap('喇叭裡很久沒有聲音。', 'low'),
      say('helm', '……喔。', ''),
      say('lamp', '「喔」什麼。把菸點了。', ''),
      cap('船尾亮了一下。很小。這一次，沒有滅。', 'up', { snd: 'match' }),
      say('chum', '看見了。從村裡看，好清楚。', 'warm'),
    ] }],
    coda: [
      say('chum', '早安。這裡是第六頻道。喂。', 'warm'),
      cap('今天只有一聲。'),
      say('chum', '大家都聽得見，就省一聲。', 'warm'),
      cap('送菜的籃子裡多了一條粉紅緞帶，紙條上寫：綁在桅杆上，我這邊看得到。'),
    ] },
];
export const taleOf = (id) => TALES.find((t) => t.id === id) ?? null;
export const replyOf = (id) => (id === CHUM.id ? CHUM : CREW.find((c) => c.id === id)).reply;
// Every beat in the order it can be read; for the tests and for counting words.
export const beatsOf = (t) => { const walk = (b) => [b, ...(b.picks ?? []).flatMap((p) => p.then.flatMap(walk))]; return [...t.parts.flatMap((p) => p.beats), ...t.coda].flatMap(walk); };

// --- who has something to say tonight ---
// The net mender needs no reason, so he lets the others go first: he waits
// until four are counted. now: { night, dish, fish, helm, asked, counted,
// lit: [ids the lamp has found], odd: whoever is double or away }
const OPEN = { stove: (n) => n.dish, helm: (n) => n.helm, lamp: (n) => n.asked, mute: (n) => n.fish, net: (n) => n.counted > 3 };
const SAVE = 1;
export const TALE_KEY = 'townplace_ship_story';
export const habitOf = (p, told) => (p.id === 'helm' && 'chum' in told ? '菸斗點著了。他還是常常忘了抽。' : p.habit); // the one habit a story changes
export const ta = (id) => (['stove', 'lamp', 'chum'].includes(id) ? '她' : '他');

export class Tales {
  constructor(saved = null) { this.told = { ...saved?.told }; this.due = [...(saved?.due ?? [])]; this.card = saved?.card ? [...saved.card] : null; this.night = 0; }
  has(id) { return id in this.told || this.due.includes(id); }
  done(id) { return id in this.told; }
  get count() { return Object.keys(this.told).length; }
  // One a night. Whoever has a double, or is away, is left out: their own
  // story must never tell you which is which. The first night waits until
  // all five are counted, because counting is what that night teaches.
  // held: who has been waiting to talk. He is not passed over for the next one.
  next(now, held = null) {
    if (this.night === now.night || (now.night === 1 && now.lit.length < CREW.length)) return null;
    const may = (id) => id in OPEN && !this.has(id) && id !== now.odd && now.lit.includes(id) && OPEN[id](now);
    return may(held) ? held : Object.keys(OPEN).find(may) ?? null;
  }
  // The radio calls once the register is right, never before: a call during
  // the count would say that the count is over.
  calls(now) { return !!now.ok && this.night !== now.night && this.has('helm') && !this.has('chum'); }
  tell(id, night) { if (!this.has(id)) this.due.push(id); this.night = night; }
  // Morning: what was told last night is finished now.
  dawn(night) { const ids = this.due; this.due = []; for (const id of ids) this.told[id] = night; return ids; }
  // What somebody answers at roll call. The one who came out of the water
  // overheard the old answer and does not know the new one.
  reply(id, guest = false) { return !guest && this.done(id) ? taleOf(id).after : replyOf(id); }
  save() { return { v: SAVE, told: this.told, due: this.due, card: this.card }; }
}
export function parseTales(raw) {
  let s; try { s = typeof raw === 'string' ? JSON.parse(raw) : raw; } catch { return null; }
  if (!s || s.v !== SAVE || !s.told || typeof s.told !== 'object') return null;
  const told = {}; for (const t of TALES) if (Number.isInteger(s.told[t.id]) && s.told[t.id] >= 0 && s.told[t.id] <= 1e5) told[t.id] = s.told[t.id];
  const due = Array.isArray(s.due) ? [...new Set(s.due)].filter((id) => taleOf(id) && !(id in told)) : [];
  const card = Array.isArray(s.card) && s.card.length === LATE.length && s.card.every((n, i) => Number.isInteger(n) && n >= 0 && n < LATE[i].options.length) ? [...s.card] : null;
  return { told, due, card };
}

// --- the small things to do. None can be failed, each can be done by key ---
// stove: the card nobody could write. Three choices, and every one is right.
export const LATE = [
  { ask: '鍋裡剩的', options: ['半條魚', '一把冬菜', '兩塊番茄'] },
  { ask: '怎麼熱', options: ['小火，蓋著', '加一碗湯', '不開火，靠著灶'] },
  { ask: '旁邊放什麼', options: ['一雙筷子', '一張紙條', '一盞小燈'] },
];
export const lateMeal = (card) => { const [a, b, c] = LATE.map((r, i) => r.options[card?.[i] ?? 0]); return { name: '晚到的飯', line: `${a}，${b}。旁邊放${c}。` }; };
export const fill = (text, card) => text.replace('{card}', () => lateMeal(card).line);

// helm: hold the wheel while he sleeps. Letting go only stops the clock.
export class Watch {
  constructor() { this.t = 0; this.said = 0; }
  // Returns a line when there is one to say.
  add(dt, held) { if (held && !this.done) this.t = Math.min(WATCH.sec, this.t + dt); const l = WATCH.lines[this.said]; if (l && this.k >= l[0]) { this.said++; return l[1]; } return null; }
  tap() { this.t = Math.min(WATCH.sec, this.t + WATCH.tap); } // for whoever cannot hold a button down
  get k() { return this.t / WATCH.sec; }
  get done() { return this.t >= WATCH.sec; }
}
export const WATCH = { sec: 9, tap: 1.5, lines: [[0.06, '輪子在手裡，比白天重。'], [0.3, '船偏了一點點。你把它帶回來。'], [0.55, '他的肩膀放下來了。'], [0.8, '他打呼。很小聲。']] };

// lamp: know them the way she does. A wrong name only gets you a hint.
export const EDGES = [
  { who: 'net', options: ['mute', 'net', 'helm'], clue: '頭髮亂成這樣的，船上只有一個。' },
  { who: 'mute', options: ['stove', 'helm', 'mute'], clue: '那頂帽子，他晚上也不摘。' },
  { who: 'helm', options: ['helm', 'mute', 'stove'], clue: '手舉著菸斗，站得直直的那個。' },
  { who: 'me', options: ['me'], clue: '' },
];

// mute: he knocks, you knock back. Only the number counts, not the beat.
export const KNOCKS = [[2, '兩下。「在。」'], [3, '三下。「去睡。」'], [2, '再兩下。敲給外面聽。']];
export class Knock {
  constructor() { this.round = 0; this.n = 0; this.quiet = 0; }
  get want() { return KNOCKS[this.round]?.[0] ?? 0; }
  get done() { return this.round >= KNOCKS.length; }
  tap() { if (!this.done) { this.n++; this.quiet = 0; } return this.n; }
  // Judged once you have been quiet for a moment: null | 'right' | 'again'
  rest(dt) { if (!this.n || this.done) return null; this.quiet += dt; if (this.quiet < 0.9) return null; const ok = this.n === this.want; this.n = this.quiet = 0; if (ok) this.round++; return ok ? 'right' : 'again'; }
}

// chum: five voices somewhere on the dial. Stay near one and it holds.
export const VOICES = [['stove', 14, '誰把鍋蓋……喂？'], ['lamp', 33, '小聲一點，有人在睡。'], ['mute', 52, '（咚，咚。）'], ['net', 69, '到！……我沒睡。'], ['helm', 88, '……有話快講。']];
export class Dial {
  constructor() { this.at = 0; this.found = []; this.stay = 0; }
  get done() { return this.found.length === VOICES.length; }
  // 0 static .. 1 right on somebody you have not found yet
  get near() { return Math.max(0, ...VOICES.filter(([id]) => !this.found.includes(id)).map(([, v]) => 1 - Math.abs(v - this.at) / 12)); }
  turn(v) { this.at = Math.max(0, Math.min(100, v)); this.stay = 0; }
  update(dt) { const v = VOICES.find(([id, q]) => !this.found.includes(id) && Math.abs(q - this.at) <= 3); if (!v) { this.stay = 0; return null; } this.stay += dt; if (this.stay < 0.35) return null; this.stay = 0; this.found.push(v[0]); return v; }
}
