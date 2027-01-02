// 92-ship-radio: channel six (pure data, Node-safe).
// BIG CHUM is one of the crew, on the shore shift: she stays in Townplace
// and minds the radio. She is a voice, never a body on deck, so she is not
// on the register and the count at night stays what it was (81).
// Episodes open with the nights you have slept through. Nothing is sold.
// Lines are [who, text]; who is 'chum' or an id in CREW.
export const CHUM = { id: 'chum', name: 'BIG CHUM', job: '守無線電', reply: '這裡是第六頻道。喂，喂。', habit: '一個人吃兩份，說話只說一半。', where: '這一班留在 Townplace 村裡，人不在船上，所以名冊上沒有她。' };

export const EPISODES = [
  { after: 0, title: '開機', lines: [
    ['chum', '喂，喂。這裡是第六頻道。有人在聽嗎？'],
    ['chum', '我是 BIG CHUM，Townplace 的船員。這一班輪我留在村裡，守這台無線電。'],
    ['chum', '外面那艘船叫「半日閒」。船上幾個人，等你自己數。'],
    ['helm', '錨要起了。別跟她聊太久。'],
    ['chum', '剛剛那是老舵。船交給他就好，你想掌舵，再伸手。'],
    ['chum', '白天釣一條魚，喊岸上送菜，大家開飯。晚上提燈，把人數一遍。'],
    ['stove', '叫他快一點。鍋在等。'],
    ['chum', '船不靠岸。岸上的事，我替你們看著。去吧，第六頻道一直開著。'],
  ] },
  { after: 1, title: '燈在誰手上', lines: [
    ['chum', '昨晚數得怎麼樣？先別說數字。'],
    ['chum', '我第一次守夜，數來數去都少一個，整晚沒睡。'],
    ['net', '後來呢？'],
    ['chum', '後來燈婆問我：燈是誰提的？'],
    ['lamp', '她臉紅了三天。'],
    ['chum', '所以少一個的時候，先別慌。想想燈在誰手上。'],
    ['chum', '今晚換個難的。數字要是剛剛好，先別急著寫「齊」。'],
  ] },
  { after: 2, title: '慢半拍', lines: [
    ['chum', '昨晚第六頻道多了一個聲音。跟你們船上的人一模一樣，就是慢半拍。'],
    ['mute', '（敲了兩下。停一停。又一下。）'],
    ['chum', '阿默只敲兩下。後面那一下，不是他敲的。'],
    ['chum', '我沒關機。我問那個聲音：你今天吃了什麼？'],
    ['chum', '沒有回答。白天一起吃過飯的，都答得出來。'],
    ['lamp', '記得問。油只夠三句。'],
    ['chum', '還有，少了人也別馬上怪水。有時候，只是划遠了。'],
  ] },
  { after: 3, title: '鞋是乾的', lines: [
    ['chum', '划遠的那個，以前是我。'],
    ['chum', '岸上的燈太好看，我多划了十下。回頭的時候，船只剩一點點大。'],
    ['chum', '然後船上那盞燈升起來了。我就照著它划。'],
    ['helm', '我只看她的鞋。乾的，沒上過岸。'],
    ['chum', '他沒罵我。隔天就叫我去守無線電，說我愛講話，適合待在有電的地方。'],
    ['stove', '是因為她一個人吃兩份。'],
    ['chum', '也有啦。總之，看見有人不在，就把燈升上去。不用喊，他看得到。'],
  ] },
  { after: 5, title: '麥克風在你那邊', lines: [
    ['chum', '村裡的屋頂，今天補好最後一片了。'],
    ['chum', '他們問我，船什麼時候回來。我說，船不靠岸。'],
    ['chum', '可是菜會到，信會到，聲音也會到。'],
    ['net', '那你什麼時候換班？'],
    ['chum', '等有人肯坐下來，聽別人把話講完。'],
    ['chum', '你聽了這麼多天，大概也會了。'],
    ['chum', '麥克風在你那邊。說一句吧，第六頻道一直開著。'],
  ], letter: true },
];
// In reach: enough nights behind you, or heard once before.
export const inReach = (i, night, heard = []) => night > EPISODES[i].after || heard.includes(i);
// The first one in reach that you have not heard, or -1. In order: it is one story.
export const nextUp = (night, heard = []) => EPISODES.findIndex((_, i) => inReach(i, night) && !heard.includes(i));

// Which ones you have heard. Its own key: starting the voyage again does
// not make you deaf to what you already know.
export const RADIO_KEY = 'townplace_ship_radio';
export function parseHeard(raw) {
  try { const a = JSON.parse(raw); return Array.isArray(a) ? [...new Set(a.filter((n) => Number.isInteger(n) && n >= 0 && n < EPISODES.length))] : []; } catch { return []; }
}

// Short calls while you play, first voyage only: one thing at a time.
export const CALLS = {
  sail: '第六頻道，BIG CHUM。船自己會開，想掌舵再伸手。',
  day: '白天三件事：釣一條魚，喊岸上送菜，開飯。別的不急。',
  night: '提燈走近一點，照到臉才算數。慢慢數，我在聽。',
  more: '有新的一段。有空的時候，打開選單，按無線電。',
};
