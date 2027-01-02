// 81-ship-log: rules of the ocean line (pure logic, Node-safe).
// The ship never lands. By day you fish, cook, eat and talk; at night
// you count heads against the customs register. You cannot see yourself,
// so a good night looks one short and a bad night looks exactly right.
// What happened by day is what you can ask about at night.
// Every number that changes the feel is in TUNE.
import { Errands, parseErrands, TAGS } from './88-ship-errand.js';
import { SHORE_LINES } from './96-ship-coast.js';
export const SHIP_SAVE_KEY = 'townplace_save_ship';
export const TUNE = {
  san: { start: 72, floor: 5 },
  leg: 3, night: 6, talk: 2,        // SAN: one leg at sea, one night awake, first talk of the day
  meal: [6, 18],                    // burnt or raw .. just right
  right: 10, wrong: 10, slip: 4,    // log correct, log false, forgot yourself
  errand: { thing: 2, fit: 3, off: 1, ring: 4 }, // delivered, said so it is heard, said flat, ring closed
  bottle: 2, treat: 4,              // a letter read aloud; the boat nobody ordered
  asks: 3,                          // questions the lamp oil lasts for
  day: 190,                         // s of daylight at anchor before the bell
  cook: 0.105,                      // doneness per second
  leg_m: 400,                       // metres between anchorages
  // The line. One button is enough: hold it and the fish tires by itself.
  // Leaning against the fish is only quicker, and the line never breaks.
  line: {
    wait: [1.6, 2.2],               // s before a bite: at least, and up to this much more
    bite: 4.5, again: 1.5,          // s to strike, and how much longer after each one you miss
    tire: [0.55, 0.17, 0.02, 0.04], // fish strength lost per s: against it, holding on, with it, doing nothing
    strain: [-0.4, -0.03, 0.34, -0.03], // line strain per s, the same four
    hold: 0.1, rest: 4.5, reel: 0.5, // extra strain while holding on; s it stays tired; line in per s
  },
};

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const CREW = [
  { id: 'stove', name: '灶姐', job: '掌爐', reply: '鍋還熱著。', habit: '說話時看火，不看你。',
    answer: (x) => `${x}。我掌的爐，會記錯？`,
    talk: ['魚別翻第二次。人也是。', '我不暈船，我暈岸。', '你吃過的那一頓，晚上要記得。'] },
  { id: 'helm', name: '老舵', job: '掌舵', reply: '舵在，我在。', habit: '菸斗從來沒點著過。',
    answer: (x) => `${x}。風都聞得到。`,
    talk: ['錨下了，船還是會走，只是走得客氣一點。', '我看的是帆，不是岸。', '你站在舵邊的時候，也算一個人。'] },
  { id: 'net', name: '網仔', job: '補網', reply: '到。我沒睡。', habit: '十次有九次剛睡醒。',
    answer: (x) => `${x}……吧？對，${x}。`,
    talk: ['網眼太大漏魚，太小漏海。', '晚上別叫我數人，我會把月亮也算進去。', '有一次我數到剛剛好，老舵的臉就白了。'] },
  { id: 'lamp', name: '燈婆', job: '管燈', reply: '燈亮著，人就在。', habit: '先看邊，再看臉。',
    answer: (x) => `${x}。記這個做什麼？`,
    talk: ['人有邊，水沒有邊。燈一照就分得出來。', '油只夠問三句，想好再問。', '累的時候，誰的邊都會淡。先去吃飯。'] },
  { id: 'mute', name: '阿默', job: '看水', reply: '（敲了兩下船舷）', habit: '不說話，敲兩下算有。',
    answer: (x) => `（他用水在船板上寫：${x}。）`,
    talk: ['（他指了指水面，又指了指你。）', '（他敲兩下，想了想，再敲兩下。）', '（他把你那碗推近一點。）'] },
];
export const SELF = CREW.length;      // index of the player in every list of people
export const ABOARD = CREW.length + 1;

export const FISH = [
  { id: 'grouper', name: '石斑', pull: 1.15, color: 0xb5643c },
  { id: 'squid', name: '魷魚', pull: 0.75, color: 0xd9a7a0 },
  { id: 'bream', name: '黃腳鱲', pull: 0.95, color: 0xb9b48c },
  { id: 'threadfin', name: '馬友', pull: 1.05, color: 0x9fb0b4 },
  { id: 'rabbit', name: '泥鯭', pull: 0.65, color: 0x8b8a5c },
];

// Two villages, seen from the water only. In the first the owners chose
// the colours and a colour is an address; in the second a curator did,
// and every object has a label. Neither exists: names and layouts are
// invented, and the shore is pieces of other shores (96). The ids are
// older than the names; recipes and saves are keyed by them.
export const PLACES = [
  { id: 'sheko', name: '彩澳', line: '顏色就是門牌。從海上認得出來的，才算住址。', ask: '喊一個顏色', treat: 2,
    spots: [
      { name: '粉紅屋', color: '#e58fa0', gives: '番茄', word: '番茄' },
      { name: '藍屋', color: '#6fb1cf', gives: '海鹽', word: '鹽燒' },
      { name: '黃屋', color: '#edc15a', gives: '薑', word: '薑絲' },
      { name: '綠屋', color: '#86bf97', gives: '蔥', word: '蔥燒' },
    ] },
  { id: 'mawan', name: '展灣', line: '策展過的村。每樣東西都有說明牌，燈一次只准亮一盞。', ask: '點一件展品', treat: 3,
    spots: [
      { name: '稅廠碑', color: '#b9b2a4', gives: '粗鹽', word: '粗鹽' },
      { name: '棚屋', color: '#c98a5b', gives: '冬菜', word: '冬菜' },
      { name: '蝦醬缸', color: '#a7685e', gives: '蝦醬', word: '蝦醬' },
      { name: '渡頭', color: '#7fa7a3', gives: '檸檬', word: '檸檬' },
    ] },
];
const OLD_NAME = { 石澳: '彩澳', 馬灣: '展灣' }; // what a log written before 2027-01-02 calls them
export const placeOf = (night) => PLACES[(night - 1) % PLACES.length];

// A dish is a fish and whoever sent the seasoning; the key is what the
// recipe book (91) and the save use. No spot: cooked plain.
export const PLAIN = '清煮';
export const dishKey = (fish, place = null, spot = null) => (spot === null ? `${fish}.plain` : `${fish}.${place}.${spot}`);
export const DISHES = new Map(FISH.flatMap((f) => [[dishKey(f.id), PLAIN + f.name], ...PLACES.flatMap((p) => p.spots.map((s, k) => [dishKey(f.id, p.id, k), s.word + f.name]))]));
const TASTE = ['burnt', 'raw', 'brown', 'soft', 'right']; // worst first

export const FACTS = {
  dish: { q: '今晚吃什麼？', none: '沒開飯' },
  fish: { q: '今天釣到什麼？', none: '什麼都沒釣到' },
  spot: { q: '今天誰送的菜？', none: '沒有人送菜' },
  errand: { q: '我今天帶什麼給你？', none: '兩手空空' },
};

// Night 1 teaches the count, night 2 breaks it, night 3 turns it round.
export function planNight(night, rand) {
  const roll = rand();
  const kind = night === 1 ? 'plain' : night === 2 ? 'guest' : night === 3 ? 'ashore'
    : roll < 0.4 ? 'guest' : roll < 0.65 ? 'ashore' : 'plain';
  const keys = Object.keys(FACTS);
  return { kind, who: Math.floor(rand() * CREW.length), heard: keys[Math.floor(rand() * keys.length)], lie: rand() };
}

export class Voyage {
  constructor(rand, saved = null) {
    this.rand = rand;
    this.night = saved?.night ?? 1;
    this.san = saved?.san ?? TUNE.san.start;
    this.register = saved?.register ?? 0;    // what the customs paper says, 0 = not signed yet
    this.log = saved?.log ?? [];
    this.letters = saved?.letters ?? [];     // letters already read, by issue number
    this.cards = saved?.cards ?? {};         // recipes cooked: key -> { night, taste }. Words to keep, never a bonus
    this.errand = new Errands(saved?.errand);
    this.newDay();
  }
  newDay() {
    this.day = { fish: null, hold: null, spot: null, dish: null, quality: 0, talked: new Set() };
    this.errand.newDay(); this.plan = null; this.asks = TUNE.asks; this.misses = 0; this.done = null;
  }
  get place() { return placeOf(this.night); }
  feel(d) { this.san = clamp(this.san + d, TUNE.san.floor, 100); return d; }
  sign(n) { this.register = clamp(Math.round(n), 4, 8); return this.register; }

  talk(i) {
    const first = !this.day.talked.has(i);
    if (first) { this.day.talked.add(i); this.feel(TUNE.talk); }
    const lines = CREW[i].talk;
    return { first, line: lines[(this.night - 1 + (first ? 0 : 1)) % lines.length] };
  }
  caught(fish) { this.day.fish = fish; this.day.hold = fish; }
  basket(i) { if (this.day.spot === null) this.day.spot = i; return this.place.spots[this.day.spot]; }
  get dishName() {
    const { hold, spot } = this.day;
    return hold ? `${spot === null ? PLAIN : this.place.spots[spot].word}${hold.name}` : null;
  }
  serve(doneness) {
    const { q: quality, id: taste } = tasteOf(doneness), key = dishKey(this.day.hold.id, this.place.id, this.day.spot), old = this.cards[key];
    this.day.fresh = old ? null : key; // first time: a new page in the book
    this.cards[key] = { night: old?.night ?? this.night, taste: old && TASTE.indexOf(old.taste) > TASTE.indexOf(taste) ? old.taste : taste };
    this.day.dish = this.dishName; this.day.quality = quality; this.day.hold = null;
    return this.feel(TUNE.meal[0] + (TUNE.meal[1] - TUNE.meal[0]) * quality);
  }

  // You carried it all the way. What it is worth depends on how you said it.
  deliver(i, pick = 0) {
    const r = this.errand.give(i, pick), t = TUNE.errand; if (!r) return null;
    this.feel((r.kind === 'thing' ? t.thing : r.fit ? t.fit : t.off) + (r.end ? t.ring : 0)); return r;
  }
  read(n) { if (Number.isInteger(n) && !this.letters.includes(n)) { this.letters.push(n); if (this.letters.length > 200) this.letters.shift(); } }
  // Close today's ring, then call the one address that likes sweets.
  treat(i) { return this.errand.rest && i === this.place.treat; }

  // --- night ---
  startNight() { this.plan = planNight(this.night, this.rand); this.feel(-TUNE.night); return this.plan; }
  get present() { return CREW.map((_, i) => !(this.plan?.kind === 'ashore' && this.plan.who === i)); }
  get seen() { return this.present.filter(Boolean).length + (this.plan?.kind === 'guest' ? 1 : 0); }
  fact(key, i) {
    const d = this.day;
    const v = key === 'errand' ? this.errand.got[i] : key === 'dish' ? d.dish : key === 'fish' ? d.fish?.name : d.spot === null ? null : this.place.spots[d.spot].name;
    return v ?? FACTS[key].none;
  }
  // A guest overheard one thing today and makes up the rest.
  ask(i, key, guest = false) {
    if (this.asks <= 0) return null;
    this.asks--;
    let v = this.fact(key, i);
    if (guest && key !== this.plan.heard) {
      const pool = key === 'errand' ? TAGS : key === 'fish' ? FISH.map((f) => f.name)
        : key === 'spot' ? this.place.spots.map((s) => s.name)
        : FISH.map((f, k) => `${this.place.spots[k % 4].word}${f.name}`);
      const other = pool.filter((p) => p !== v);
      v = other[Math.floor(this.plan.lie * other.length)];
    }
    return CREW[i].answer(v);
  }
  get truth() {
    if (this.plan.kind === 'ashore') return 'less';
    const d = this.seen + 1 - this.register;
    return d > 0 ? 'more' : d < 0 ? 'less' : 'even';
  }
  // answer: even | more | less. who (for more): crew index, SELF or 'guest'.
  // Returns { end, text, san }; end false = the night goes on.
  judge(answer, who = null) {
    const { kind, who: k } = this.plan, name = CREW[k].name;
    const close = (ok, d, text, note) => {
      this.done = { ok, note }; this.register = ABOARD;
      return { end: true, ok, san: this.feel(d), text };
    };
    if (kind === 'guest') {
      if (answer === 'more' && who === 'guest') return close(true, TUNE.right, `水留下了，人沒有。甲板上只剩一個${name}。`, `多了一個${name}，問出來了`);
      if (answer === 'more' && who !== null) {
        this.misses++;
        const t = who === SELF ? '你在名冊上，第六格。再看一次甲板。' : `${CREW[who].name}：「${CREW[who].reply}」指錯人了。`;
        if (this.misses < 2) return { end: false, ok: false, san: this.feel(-TUNE.slip), text: t };
        return close(false, -TUNE.wrong, '油燒完了。天亮時桌上多一個空碗，碗是濕的。', '多了一個人，沒認出來');
      }
      if (answer === 'even') return close(false, -TUNE.wrong, '數字剛剛好。你忘了，你從來看不見自己。', '寫了「齊」，其實多一個');
      return close(false, -TUNE.wrong, `你喊了半夜。兩個${name}一起應你。`, '寫了「少」，其實多一個');
    }
    if (kind === 'ashore') {
      if (answer === 'less') return close(true, TUNE.right, `燈升上去。${name}划著舢舨回來，鞋是乾的，沒有上過岸。`, `${name}划遠了，用燈叫回來`);
      return close(false, -TUNE.wrong, `天亮才看見${name}自己划回來。「昨晚沒有人叫我。」`, `${name}不在，沒有人發現`);
    }
    const t = this.truth;
    if (t === 'even') {
      if (answer === 'even') return close(true, TUNE.right, '燈下五個，加上提燈的你，六個。', '六人，齊');
      if (answer === 'less') return close(false, -TUNE.slip, '老舵笑了很久。「少的那個，不就提著燈？」', '數漏了自己');
      if (who === null) return { end: false, ok: false, san: 0, text: '多的是哪一個？' };
      return close(false, -TUNE.slip, '沒有人多出來。是你太累了。', '冤枉了一個人');
    }
    // The paper itself is wrong: the player signed it that way.
    if (t === 'more') {
      if (answer === 'more' && who === SELF) return close(true, TUNE.right, '海關的紙上沒有你。你在第六格補上自己的名字。', '名冊漏了我，補上');
      if (answer === 'more') return who === null ? { end: false, ok: false, san: 0, text: '多的是哪一個？' } : { end: false, ok: false, san: this.feel(-TUNE.slip), text: `${CREW[who].name}：「${CREW[who].reply}」這一個在名冊上。再想想。` };
      return close(false, -TUNE.slip, '數字對上了，可是紙上沒有你。老舵替你補了第六格。', '名冊漏了我');
    }
    if (answer === 'less') return close(true, TUNE.right, '人沒有少，是紙上多寫了。你把那一格劃掉。', '名冊多寫，劃掉');
    return close(false, -TUNE.slip, '紙上多了一個沒有人認得的格子。燈婆把它劃掉。', '名冊多寫');
  }
  dawn() {
    const entry = { night: this.night, place: this.place.name, dish: this.day.dish, note: this.done?.note ?? '沒有點名', ok: !!this.done?.ok };
    this.log.push(entry); if (this.log.length > 30) this.log.shift();
    const ring = this.errand.rest; this.night++; this.feel(-TUNE.leg); this.newDay();
    return { ...entry, ring };
  }
  save() { return { v: 1, night: this.night, san: Math.round(this.san), register: this.register, log: this.log, letters: this.letters, cards: this.cards, errand: this.errand.save() }; }
}

export function parseVoyage(raw) {
  let s; try { s = JSON.parse(raw); } catch { return null; }
  const int = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
  if (!s || s.v !== 1 || !int(s.night, 1, 1e5) || !int(s.san, 0, 100) || !int(s.register, 0, 8) || !Array.isArray(s.log)) return null;
  const log = s.log.filter((e) => e && int(e.night, 1, 1e5) && [e.place, e.note].every((t) => typeof t === 'string' && t.length < 60)
    && (e.dish === null || (typeof e.dish === 'string' && e.dish.length < 20))).slice(-30)
    .map(({ night, place, dish, note, ok }) => ({ night, place: OLD_NAME[place] ?? place, dish, note, ok: !!ok }));
  return { night: s.night, san: Math.max(TUNE.san.floor, s.san), register: s.register, log, cards: parseCards(s.cards, log),
    letters: Array.isArray(s.letters) ? s.letters.filter((n) => int(n, 1, 1e9)).slice(-200) : [], errand: parseErrands(s.errand) };
}

// A save from before the book has no cards; what the log remembers is copied in.
function parseCards(raw, log) {
  const out = {};
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    for (const key of DISHES.keys()) { const c = raw[key]; if (c && Number.isInteger(c.night) && c.night >= 1 && c.night <= 1e5) out[key] = { night: c.night, taste: TASTE.includes(c.taste) ? c.taste : null }; }
    return out;
  }
  for (const e of log) for (const [key, name] of DISHES) if (e.dish === name) out[key] ??= { night: e.night, taste: null };
  return out;
}

// Table talk: who says what over the dish. Night 1 carries the one rule
// that matters later: there are six bowls, and one of them is yours.
export function mealTalk(v) {
  const q = v.day.quality, given = v.day.spot === null ? null : v.place.spots[v.day.spot];
  const food = q >= 1 ? '嗯。這條可以。' : q >= 0.6 ? '能吃。火再看一眼就好。' : q > 0.1 ? '……它還會動嗎？' : '焦的那面給我，我牙好。';
  const shore = given ? `${given.gives}是${given.name}給的。欠一次。` : '今天沒有人送菜，就吃魚。';
  const count = v.night === 1 ? '六個碗。你那碗也要算。' : ['吃飯的時候不點名，會噎到。', '碗夠。人夠不夠，晚上再說。', '誰的碗是濕的？'][v.night % 3];
  return [[0, food], [2, shore], [4, '（他把魚頭夾給你，敲了兩下碗。）'], [3, count], [1, ['吃完再看一次錨。', '岸上的飯比較硬。', '風要轉了。慢慢吃。'][v.night % 3]]];
}

// --- stove: read the fish, not a bar ---
export function tasteOf(d) {
  if (d < 0.55) return { id: 'raw', q: 0.15, text: '還是生的' };
  if (d < 0.8) return { id: 'soft', q: 0.65, text: '嫩，差一口氣' };
  if (d <= 1.02) return { id: 'right', q: 1, text: '剛剛好' };
  if (d <= 1.25) return { id: 'brown', q: 0.6, text: '老了一點' };
  return { id: 'burnt', q: 0, text: '焦了' };
}

// --- line: hold on until the fish tires, then reel; lean against it to be quicker ---
// Nothing here can be lost. A bite you miss comes back slower, and too much
// strain lets line run out instead of breaking it.
export class Line {
  constructor(rand) { this.rand = rand; this.state = 'idle'; this.t = 0; this.strain = 0; this.pull = 0; this.left = 1; this.missed = 0; }
  cast() {
    this.fish = FISH[Math.floor(this.rand() * FISH.length)]; const [a, b] = TUNE.line.wait;
    Object.assign(this, { state: 'wait', t: a + this.rand() * b, strain: 0, left: 1, power: 1, pull: 0 });
  }
  strike() {
    if (this.state !== 'bite') return false;
    this.state = 'fight'; this.turn(); return true;
  }
  turn() { this.pull = this.pull ? -this.pull : this.rand() < 0.5 ? -1 : 1; this.t = 1.3 + this.rand() * 1.1; }
  // lean: -1 | 0 | 1, hold: reeling in. Returns an event name or null.
  update(dt, lean, hold) {
    const T = TUNE.line; this.t -= dt;
    switch (this.state) {
      case 'wait': if (this.t <= 0) { this.state = 'bite'; this.t = T.bite + this.missed * T.again; return 'bite'; } break;
      case 'bite': if (this.t <= 0) { this.state = 'idle'; this.missed++; return 'missed'; } break;
      case 'fight': {
        const how = lean === -this.pull ? 0 : lean === this.pull ? 2 : hold ? 1 : 3;
        this.power -= dt * T.tire[how] / this.fish.pull;
        this.strain = clamp(this.strain + dt * (T.strain[how] * (how === 2 ? this.fish.pull : 1) + (hold ? T.hold : 0)), 0, 1);
        if (this.t <= 0) this.turn();
        if (this.power <= 0) { this.state = 'tired'; this.t = T.rest; this.pull = 0; return 'tired'; }
        if (this.strain >= 1) { this.strain = 0.35; this.left = Math.min(1, this.left + 0.3); this.power = Math.min(1, this.power + 0.25); return 'slipped'; }
        break;
      }
      case 'tired':
        if (hold) this.left -= dt * T.reel;
        this.strain = Math.max(0, this.strain - dt * 0.3);
        if (this.left <= 0) { this.state = 'landed'; return 'landed'; }
        if (this.t <= 0) { this.state = 'fight'; this.power = 0.35; this.turn(); return 'again'; }
        break;
      default:
    }
    return null;
  }
}

// --- the deck: one plan for the builder, for feet and for the tests ---
// Ship space: +z bow, -x starboard, metres, y 0 is the deck. The plan was
// drawn for a 16.5 m boat and is built BIG times as long and as wide. People
// and the things they use keep their size, so what is gained is room: `big`
// moves a place with the hull, `by` keeps it beside a thing that moved.
const lerp = (a, b, t) => a + (b - a) * t;
export const BIG = 1.35;
const big = ([x, z, ...more]) => [x * BIG, z * BIG, ...more];
export const shift = ([x, z]) => [x * (BIG - 1), z * (BIG - 1)]; // how far a thing standing at x, z was moved
const by = (thing, [x, z, ...more]) => { const [a, b] = shift(thing); return [x + a, z + b, ...more]; };
export const THING = { mast: [0, 1.2], fore: [0, 5.7], stove: [1.78, -1.15], table: [-0.92, 3.02], net: [0.98, 5], wheel: [0.1, -5.9], horn: [-2.5, -1.75], paper: [-0.75, -2.37], hatch: [-0.95, -0.35] };
export const MAIN = THING.mast[1] * BIG, FORE = THING.fore[1] * BIG;
export const LINES = [[-7.8, 1.75], [-6.4, 2.2], [-4, 2.6], [-1, 2.8], [2, 2.72], [4.6, 2.2], [6.6, 1.35], [8, 0.5], [8.7, 0.08]].map(([z, b]) => [z * BIG, b * BIG]);
const TIP = 8.7 * BIG;
export function beam(z) { let i = 0; while (i < LINES.length - 2 && z > LINES[i + 1][0]) i++; const [a, b] = [LINES[i], LINES[i + 1]]; return lerp(a[1], b[1], Math.min(1, Math.max(0, (z - a[0]) / (b[0] - a[0])))); }
export const gunwale = (z) => 0.82 + 1.15 * Math.max(0, (z / BIG - 3.5) / 5.2) ** 2 + 0.6 * Math.max(0, (-z / BIG - 4) / 3.8) ** 2;
export const keel = (z) => -2.3 + 1.7 * Math.max(0, (z / BIG - 3) / 5.7) ** 2 + 0.6 * Math.max(0, (-z / BIG - 4) / 3.8);
export const rake = (z, q) => (1 - q) * 2.3 * BIG * Math.max(0, (z / BIG - 3) / 5.7) ** 1.3; // the stem leans out over the water
export const deckQ = (z) => -keel(z) / (gunwale(z) - keel(z));
export const inner = (z) => { let w = z; for (let i = 0; i < 4; i++) w = Math.min(TIP, z + rake(w, deckQ(w))); return Math.max(0.03, beam(w) * deckQ(w) ** 0.25 - 0.1); };
const rail = (side, z, back, ...more) => [side * (inner(z) - back), z, ...more]; // beside the rail, `back` metres in
// People stand here by day; night posts are dealt from NIGHT.
export const POSTS = [by(THING.stove, [1.02, -1.74, 0.9]), by(THING.wheel, [0.6, -6.75, 0.2]), by(THING.net, [0.95, 4.1, 0.1]), by(THING.mast, [-0.75, 0.55, 2.4]), rail(1, 2.3, 0.42, 1.57)]; // x, z, facing
export const NIGHT = [[0.9, -1.35, 2.6], [0.55, -6.9, 2.9], [0.95, 4.0, -2.8], [-1.95, 1.9, -1.4], [2.1, 1.4, 1.5], [-0.35, 7.05, 0.1], [-1.7, -6.1, -1.9], [1.9, -3.6, 1.7], [-1.2, 5.0, -0.9], [0.55, 2.5, 0.5]].map(big);
export const SEATS = [[-1.8, 2.62, 1.2], [-1.85, 3.3, 1.57], [-1.35, 4.02, 2.6], [-0.4, 4.0, -2.6], [0.12, 3.15, -1.57]].map((s) => by(THING.table, s));
export const SPOT = { fish: rail(-1, 0.3, 0.42), call: by(THING.horn, [-1.95, -1.75]), stove: by(THING.stove, [1.2, -0.6]), table: by(THING.table, [-0.35, 2.2]), bell: by(THING.mast, [0.2, 1.75]), paper: by(THING.paper, [-0.75, -2.0]), eat: by(THING.table, [-0.93, 1.78]) };
export const WOK = [THING.stove[0] * BIG, 0.93, THING.stove[1] * BIG];
// Where the thing itself is, for finding it: [x, z]
export const AIM = { fish: rail(-1, 0.3, 0), call: by(THING.horn, [-2.55, -1.75]), stove: big(THING.stove), bell: by(THING.mast, [0, 1.65]), paper: big(THING.paper), jar: rail(1, 4.2, 0.1) };
// Things you walk around: circles [x, z, r] and boxes [x0, x1, z0, z1].
const box = (thing, [a, b, c, d]) => { const [x, z] = shift(thing); return [a + x, b + x, c + z, d + z]; };
export const SOLID = { round: [[0, MAIN, 0.34], [0, FORE, 0.28], by(THING.stove, [1.72, -1.15, 0.5]), by(THING.net, [0.98, 4.95, 0.7]), by(THING.wheel, [0.1, -5.9, 0.45])],
  rect: [[-1.3, 1.3, -5.2, -2.4].map((v) => v * BIG), box(THING.table, [-1.55, -0.3, 2.55, 3.5]), box(THING.stove, [1.75, 2.4, -2.7, -1.6]), box(THING.hatch, [-1.5, -0.4, -0.85, 0.15])] };
const LEG = 0.24; // how wide you are
// Where a step really ends: round things push, boxes stop, the rail holds.
export function slide(x, z, people = []) {
  z = clamp(z, -7.1 * BIG, 7.2 * BIG);
  for (const [cx, cz, r] of [...SOLID.round, ...people.map((p) => [p[0], p[1], 0.22])]) { const dx = x - cx, dz = z - cz, d = Math.hypot(dx, dz), R = r + LEG; if (d < R) { x = cx + dx / (d || 1) * R; z = cz + dz / (d || 1) * R; } }
  for (const [a, b, e, f] of SOLID.rect) { const A = a - LEG, B = b + LEG, E = e - LEG, F = f + LEG; if (x > A && x < B && z > E && z < F) { const m = [x - A, B - x, z - E, F - z], i = m.indexOf(Math.min(...m)); if (i === 0) x = A; else if (i === 1) x = B; else if (i === 2) z = E; else z = F; } }
  const lim = Math.max(0.1, inner(z) - 0.3); return [clamp(x, -lim, lim), z];
}
// Lamplight reaches 5.2 m and does not go through the deckhouse.
export const REACH = 5.2;
export function lit(x, z, cx, cz) {
  if (Math.hypot(cx - x, cz - z) > REACH) return false; const [a, b, e, f] = SOLID.rect[0];
  for (let i = 1; i < 12; i++) { const px = lerp(x, cx, i / 12), pz = lerp(z, cz, i / 12); if (px > a && px < b && pz > e && pz < f) return false; }
  return true;
}
// Facing counts, height does not: somebody short at your elbow is still
// somebody you see. half is half the width of the view, in radians.
export function faced(me, cx, cz, half) {
  const a = Math.atan2(cx - me.x, cz - me.z) - me.yaw, off = Math.abs(Math.atan2(Math.sin(a), Math.cos(a)));
  return off < half * 0.8 && Math.abs(me.pitch) < 0.95;
}
// Night posts, shuffled; a double stands as far from its double as it can.
export function deal(plan, rand) {
  const spots = NIGHT.map((p) => [rand(), p]).sort((a, b) => a[0] - b[0]).map((p) => p[1]), crew = spots.slice(0, CREW.length), w = crew[plan.who];
  const far = (p) => Math.hypot(p[0] - w[0], p[1] - w[1]);
  return { crew, extra: plan.kind === 'guest' ? spots.slice(CREW.length).sort((a, b) => far(b) - far(a))[0] : null };
}

// --- sailing: arcade hull with a wind rose, and a crew that can do it alone ---
// Heading h: forward = (sin h, cos h). Starboard is -x in ship space.
export const windPush = (h, wind) => {
  const a = Math.abs(Math.atan2(Math.sin(h - wind), Math.cos(h - wind))); // 0 = running before it
  return 0.38 + 0.62 * Math.sin(Math.min(Math.PI, a * 0.78 + 0.62)) ** 2;
};
export class Hull {
  constructor() { Object.assign(this, { x: 0, z: 0, h: 0, v: 0, rudder: 0, sail: 1 }); }
  update(dt, wind, helm, sail) {
    this.sail += clamp(sail - this.sail, -dt * 0.5, dt * 0.5);
    this.rudder += (clamp(helm, -1, 1) - this.rudder) * Math.min(1, dt * 2.6);
    const want = 11 * this.sail * windPush(this.h, wind);
    this.v += (want - this.v) * Math.min(1, dt * (want > this.v ? 0.32 : 0.5));
    this.h -= this.rudder * dt * 0.34 * Math.min(1, this.v / 4);
    this.x += Math.sin(this.h) * this.v * dt; this.z += Math.cos(this.h) * this.v * dt;
  }
  bearing(x, z) { const a = Math.atan2(x - this.x, z - this.z) - this.h; return Math.atan2(Math.sin(a), Math.cos(a)); }
}
// The one rule of this line: whoever holds the wheel, she turns before the
// shallows. Land is a block `deep` x `half * 2` metres, `off` metres to
// starboard of the anchorage; the drawn shore stays inside it (tested), so
// keeping off the block is keeping off every headland. Returns the helm she
// actually gets.
export const SHORE = { off: 84, half: 152, deep: 110 };
export function landNear(hull, goal) {
  const x = clamp(hull.x, goal.x - SHORE.off - SHORE.deep, goal.x - SHORE.off), z = clamp(hull.z, goal.z + 4 - SHORE.half, goal.z + 4 + SHORE.half);
  return { x, z, d: Math.hypot(hull.x - x, hull.z - z) };
}
export function keepOff(hull, goal, want) {
  const s = landNear(hull, goal), b = hull.bearing(s.x, s.z), turned = s.d < 44 + hull.v * 3 && Math.abs(b) < 1.9;
  return { helm: turned ? (b < 0 ? -1 : 1) : want, turned };
}
// helm > 0 turns to starboard (h falls), so steer against the bearing.
export const crewHelm = (hull, x, z) => clamp(-hull.bearing(x, z) * 1.8, -1, 1);

// --- the shore, as [x, z] points in village space: x along it, +z the sea ---
export const shoreLine = (id) => { const v = SHORE_LINES[id]; return Array.from({ length: v.length / 2 }, (_, i) => [v[i * 2] / 10, v[i * 2 + 1] / 10]); };
// Metres inland of a shore, below 0 out at sea; and the last land before the sea at x.
export function inlandOf(line) {
  return (x, z) => {
    let best = Infinity, over = 0;
    for (let i = 0; i < line.length - 1; i++) {
      const [ax, az] = line[i], [bx, bz] = line[i + 1], dx = bx - ax, dz = bz - az, t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1), 0, 1);
      best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t));
      if ((ax > x) !== (bx > x) && z < az + dz * (x - ax) / dx) over++; // shore seawards of here: odd means land
    }
    return over % 2 ? best : -best;
  };
}
export function frontOf(line) {
  return (x) => { let z = -Infinity; for (let i = 0; i < line.length - 1; i++) { const [ax, az] = line[i], [bx, bz] = line[i + 1]; if ((ax > x) !== (bx > x)) z = Math.max(z, az + (bz - az) * (x - ax) / (bx - ax)); } return z; };
}
