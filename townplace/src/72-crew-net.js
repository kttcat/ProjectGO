// 72-crew-net: who the net mender is (pure data and logic, Node-safe).
// One crew member of 在冊六人 worked out in full: card, voice sheet, one
// small story, one outfit. Drawing is in 73-74, the page in 75-76.
// Nothing here is for sale, he has no numbers, and nothing can be lost.
export const CREW_SAVE_KEY = 'townplace_save_crew';

// People are places in CREW (81): 0 stove, 1 helm, 2 net, 3 lamp, 4 mute; 5 is you.
export const NET = 2, YOU = 5;
export const FOLK = [
  { id: 'stove', name: '灶姐', color: '#9fd3c2' }, { id: 'helm', name: '老舵', color: '#8fb0d3' }, { id: 'net', name: '網仔', color: '#f2cf72' },
  { id: 'lamp', name: '燈婆', color: '#c9b4e2' }, { id: 'mute', name: '阿默', color: '#f2b0a4' }, { id: 'me', name: '你', color: '#f3a15f' },
];

export const CARD = {
  name: '網仔', job: '補網', age: '十九，自己說二十', seat: '名冊第三格', height: 1.44,
  belief: '網破了可以補。人鬆手了，就再遞一次線。',
  want: '一覺睡到天亮，醒來大家都還在。',
  fear: '數到剛剛好，結果數錯了。',
  does: [
    ['在船上', '補網、接繩。誰的袖口脫線，隔天會自己好，沒有人承認。'],
    ['在遊戲裡', '陪你說話，帶一段小故事。走完之後，六個人夜裡互相拉著一條線。'],
    ['不做的事', '沒有等級、沒有戰力，不用抽第二次。衣服只換樣子。'],
  ],
  // what hangs between him and each of the others
  ties: [
    [0, '圍裙上那排歪針腳是他縫的。她知道，沒拆。'],
    [1, '老舵打結給他拆。拆得開，才教下一種。'],
    [3, '他胸前的玻璃浮子，燈婆說是亂撿，又替他擦亮了。'],
    [4, '阿默不說話。阿默坐過來，他就知道自己又沒睡好。'],
    [5, '你提燈數人。他怕你忘了數自己。'],
  ],
};

// The voice sheet. No recordings and no synthetic voices exist; sec is the
// longest a take may run. `how` is for whoever reads it one day.
const v = (id, when, text, face, sec, how) => ({ id: `net_v${String(id).padStart(2, '0')}`, when, text, face, sec, how });
export const VOICE = [
  v(1, '拉上船', '到。我沒睡。', 'awake', 2, '剛被吵醒。「到」搶著出聲，後三個字越來越小'),
  v(2, '打招呼', '早。……還是晚？', 'sleepy', 2.5, '真的不知道，問得很認真'),
  v(3, '回來', '你回來了。線我沒有鬆。', 'smile', 2.5, '鬆一口氣，不要邀功'),
  v(4, '點他一下', '嗯？我在聽。眼睛是順便閉的。', 'sleepy', 3, '理直氣壯，尾音有鼻音'),
  v(5, '連續點他', '再戳，我把你也補進去。', 'awake', 2.5, '嚇人失敗，自己先笑'),
  v(6, '放著不動', '……網眼太大……漏魚……', 'asleep', 3.5, '夢話。氣聲，字黏在一起'),
  v(7, '叫醒', '到！……幾點了？', 'awake', 2, '第一聲像點名，第二句回到床上'),
  v(8, '信念', '網破了可以補。人鬆手了，就再遞一次線。', 'smile', 4.5, '平鋪直敘，像在講工序'),
  v(9, '聊補網', '先別急著拉。找到還好的那一圈，從那裡開始補。', 'sleepy', 4.5, '手上有事做的人的語氣'),
  v(10, '聊灶姐', '她說我吃太少。她的碗比我的臉大。', 'smile', 3.5, '抱怨，其實在炫耀'),
  v(11, '聊老舵', '第三種結我會了。你別先跟他講。', 'shy', 3, '壓低聲音，藏不住'),
  v(12, '聊燈婆', '這顆浮子是她擦的。她說是順手。', 'shy', 3, '摸著浮子說，中間停半拍'),
  v(13, '聊阿默', '他敲兩下是「在」。敲三下，是叫我去睡。', 'sleepy', 3.5, '最後三個字慢'),
  v(14, '聊你', '你數人的時候，記得有一個在提燈。', 'low', 3.5, '怕說太重，放輕'),
  v(15, '換上六家衣', '一人一塊。穿起來有點重，剛好。', 'smile', 3.5, '「剛好」要聽得出來是在說人'),
  v(16, '換回油布衣', '這件夠黃。掉進海裡比較好找。', 'sleepy', 3, '認真的實用主義'),
  v(17, '夜裡點名', '到。我沒睡。', 'low', 2, '跟第一句同字。這次完全清醒，很輕'),
  v(18, '點名，故事之後', '到。……我睡過了。', 'smile', 2.5, '自己也有點意外'),
  v(19, '道別', '去吧。你那條我拉著。', 'smile', 2.5, '語氣輕，不挽留'),
  v(20, '故事走完', '有人的線鬆了，跟我說。我就是補這個的。', 'smile', 4, '第一次說得有把握'),
];
export const voice = (n) => VOICE[n - 1];
export const CHAT = [8, 9, 10, 11, 12, 13, 14]; // what he talks about, in turn

// The net comes up with him in it. One outcome, shown before you pull.
export const HAUL = { pulls: 3, table: [{ id: 'net', name: '網仔', rate: 1 }], cost: 0 };

// --- the small story: 0.1 ---
// who: a place in FOLK, or null for the caption. hour: day | dusk | night | dawn.
export const STORY = {
  version: '0.1', title: '今晚換我們拉', minutes: 3,
  parts: [
    { id: 'asleep', hour: 'dusk', name: '下午', beats: [
      { text: '傍晚。網仔抱著網睡著了，左手還抓著一把線。', face: 'asleep' },
      { ask: '他睡得很沉。', face: 'asleep', picks: [
        { label: '叫他', then: [{ who: NET, text: '到！……我沒睡。', face: 'awake' }, { who: NET, text: '手？手怎麼了。……喔。這個。', face: 'shy' }] },
        { label: '先看那把線', then: [{ text: '五條線，五種顏色。每一條都牽到一個人的吊床，最後一條牽到你的。', face: 'asleep' }, { who: NET, text: '別拉！……喔，是你。', face: 'awake' }] },
      ] },
      { who: NET, text: '晚上綁的。誰半夜起來，我這頭會動。', face: 'shy' },
      { who: NET, text: '上次輪到我數人，數到剛剛好。我說齊了，就去睡。', face: 'low' },
      { who: NET, text: '後來老舵臉都白了。剛剛好，就是有一個不對。', face: 'low' },
      { ask: '他把線又抓緊了一點。', face: 'low', picks: [
        { label: '那你什麼時候睡？', then: [{ who: NET, text: '現在啊。白天有你們醒著。', face: 'sleepy' }] },
        { label: '五條，你一個人抓？', then: [{ who: NET, text: '網就是這樣，一條都不能鬆。', face: 'sleepy' }] },
      ] },
      { text: '五條都是別人的。沒有一條是他的。', face: 'sleepy' },
    ] },
    { id: 'ring', hour: 'dusk', name: '把線分出去', ring: true },
    { id: 'count', hour: 'night', name: '夜裡', beats: [
      { text: '夜裡，你提燈數人。', face: 'asleep', dim: true },
      { who: 0, text: '鍋還熱著。', dim: true, count: 1 }, { who: 1, text: '舵在，我在。', dim: true, count: 2 }, { who: 3, text: '燈亮著，人就在。', dim: true, count: 3 }, { who: 4, text: '（敲了兩下船舷。）', dim: true, count: 4 },
      { text: '第五個沒有應。', face: 'asleep' },
      { text: '你手腕上的線動了一下。一個傳一個，繞了一圈，回到你這裡。', face: 'asleep', count: 5 },
      { who: NET, text: '……到。', face: 'asleep' },
      { text: '齊。六個人，有一個睡著了。', face: 'asleep', count: 6 },
    ] },
    { id: 'coat', hour: 'dawn', name: '天亮', beats: [
      { who: NET, text: '天亮了？我整晚都沒數。', face: 'awake' },
      { who: NET, text: '線動了好幾次。我一次都沒醒。', face: 'smile' },
      { who: 0, text: '你那件太黃，晚上會嚇到魚。拿去，湊的。', face: 'awake' },
      { who: NET, text: '灶姐的圍裙、老舵的舊旗、燈婆的棉布、阿默的褲腳，還有我自己那件。', face: 'shy', skin: 'six' },
      { who: NET, text: '這裡留了一道口。他們說，第六塊要等你。', face: 'shy' },
      { ask: '衣角還空著一塊，針在他手上。', face: 'shy', picks: [{ label: '遞出你的橘色布', then: [{ text: '他縫得很慢。最後一針，是你拉緊的。', face: 'smile', sewn: true }] }] },
      { who: NET, text: '有人的線鬆了，跟我說。我就是補這個的。', face: 'smile' },
    ] },
  ],
};

// What each of them says on taking a line, by who takes it.
export const TAKE = ['拿來。我本來就最早起。', '我睡得淺。這頭給我。', '……我？也要有人拉我？', '我夜裡反正醒著。', '（他把線在手腕上繞兩圈，敲兩下。）', '提燈的也要有一條。'];

// From one hand holding everything to everybody holding one.
// to[i] is who holds i's line. He starts with five and nobody has his.
// Done when each has given one and taken one, and it is a single ring.
export class Ring {
  constructor(saved = null) { this.to = saved ? [...saved] : FOLK.map((_, i) => (i === NET ? null : NET)); this.moves = 0; }
  held(k) { return this.to.filter((h) => h === k).length; }
  // A hand that already has one passes the old one back, so nobody is ever
  // stuck. Returns { ok, why, back }: why is self | same | moved.
  give(i, k) {
    if (i === k) return { ok: false, why: 'self', back: null }; if (this.to[i] === k) return { ok: false, why: 'same', back: null };
    let back = null; if (k !== NET) { const j = this.to.indexOf(k); if (j >= 0) { back = j; this.to[j] = j === NET ? null : NET; } }
    this.to[i] = k; this.moves++; return { ok: true, why: 'moved', back };
  }
  // The ring someone is in, walking from hand to hand; null if it runs out or runs into a knot.
  round(i) { const seen = [i]; for (let k = this.to[i]; k !== i; k = this.to[k]) { if (k === null || seen.includes(k)) return null; seen.push(k); } return seen; }
  get small() { for (let i = 0; i < FOLK.length; i++) { const r = this.round(i); if (r && r.length < FOLK.length) return r; } return null; }
  get done() { return this.round(NET)?.length === FOLK.length; }
  hint() {
    if (this.done) return '一圈，六個人。';
    const s = this.small; if (s) return `${s.map((i) => FOLK[i].name).join('、')}自己成了一圈，其他人在外面。換一條。`;
    const n = this.held(NET); if (n > 1) return `網仔手上還有 ${n} 條。分給別人。`;
    return this.to[NET] === null ? '還有一條沒人拉：網仔自己的。' : '看看誰手上還空著。';
  }
}

// --- what is remembered: met him, story done, what he wears ---
export const fresh = () => ({ v: 1, met: false, story: false, skin: 'oil' });
export function parseCrew(raw) {
  let s; try { s = typeof raw === 'string' ? JSON.parse(raw) : raw; } catch { return fresh(); }
  if (!s || s.v !== 1 || !['oil', 'six'].includes(s.skin)) return fresh();
  return { v: 1, met: s.met === true, story: s.story === true, skin: s.skin };
}
