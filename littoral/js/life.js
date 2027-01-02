// Camp life: what the road took out of you, and the short while in which
// some of it can be put back. No three.js and no DOM in here, so the whole
// economy can be played in Node (tools/test_littoral.mjs).
import { CAMP, EYES, SAN, clamp, lerp } from './config.js';

// t seconds, san points. `cosy` things make every later minute in a chair
// worth more, so the question is how long to build before sitting down.
export const ACTS = {
  lamp: { text: '點亮車廂燈', t: 1, san: 2, cosy: 1, say: '燈亮了。' },
  awning: { text: '拉開遮陽篷', t: 4, san: 3, cosy: 1, say: '這樣就有屋簷了。' },
  table: { text: '打開摺疊桌椅', t: 4, san: 3, say: '兩張椅子，一張空著。' },
  cook: { text: '煮麵', t: 9, san: 3, needs: 'table', say: '水滾了。' },
  eat: { text: '趁熱吃', t: 5, san: 9, needs: 'cook', cosy: 1, say: '是熱的。' },
  laundry: { text: '把衣服晾起來', t: 6, san: 5, cosy: 1, say: '風會慢慢把它吹乾。' },
  stand: { text: '打開落地燈', t: 1, san: 2, cosy: 1, say: '客廳搬到了海邊。' },
  sit: { text: '坐下看水', needs: 'table', rest: true },
  bench: { text: '坐在長椅上', rest: true },
  beer: { text: '開一罐啤酒，今晚不再開車', again: '再開一罐', t: 3, san: 8, times: 2, drink: true, say: '今晚不開車了。' },
  call: { text: '打電話回家', t: 10, san: 7 },
  cocoa: { text: '買一罐熱可可', t: 3, san: 4, say: '找回來的零錢是一九九七年的。' },
  tv: { text: '看沒有節目的電視', t: 6, san: 3, say: '雪花也算一種天氣。' },
  horse: { text: '騎一下木馬', t: 6, san: 5, say: '它沒有停下來的打算。' },
  slide: { text: '溜一次溜滑梯', t: 4, san: 4, say: '比記得的短。' },
  // Five corners. Looking up needs no furniture: better than a bare bench,
  // worth less than a home.
  mural: { text: '把斷掉的紅線補上', t: 6, san: 6, say: '線接上了。油漆還沒乾。' },
  holes: { text: '從六個圓裡看出去', t: 5, san: 5, say: '最裡面那盞燈，離這裡比較遠。' },
  bell: { text: '按藍色那戶的門鈴', t: 2, san: 3, say: '沒有人應門。樓上的燈亮了。' },
  stele: { text: '讀石碑', t: 4, san: 4, say: '「借地七英尺」。沒有寫哪一天要還。' },
  court: { text: '躺下來看天井', rest: true, rate: 0.16 },
  // Time for sanity: pays only if the camp is worth sitting in.
  door: { text: '推開那道門，多借 40 秒', t: 2, san: -8, hold: 40, say: '門後還是三點五十九分。' },
  sushi: { text: '吃兩碟壽司', t: 12, san: 7, shop: true, say: '第三碟一直沒有轉過來。' },
  dessert: { text: '吃一塊蛋糕', t: 10, san: 6, shop: true, say: '沒有人生日。' },
  icecream: { text: '買一球冰淇淋', t: 7, san: 5, shop: true, say: '凌晨的冰淇淋化得比較慢。' },
  ktv: { text: '唱一首歌', t: 18, san: 10, shop: true, say: '隔壁包廂有人在合音。' },
  gym: { text: '拉拉筋', t: 12, san: 6, shop: true, say: '肩膀還記得方向盤。' },
  electronics: { text: '看一整牆的電視', t: 8, san: 4, shop: true, say: '十一台電視，同一片雪花。' },
};
const COSY = Object.keys(ACTS).filter((k) => ACTS[k].cosy);

export class Life {
  constructor() { this.san = SAN.start; this.missed = false; this.reset(); }

  reset() { Object.assign(this, { on: false, left: 0, held: CAMP.hold, done: {}, cans: 0, shops: 0, busy: null, rest: null, over: '' }); }

  add(v) { this.san = clamp(this.san + v, SAN.floor, 100); }

  // On the road. `ds` metres, `dream` 0..1.
  drive(ds, dream) { this.add(-Math.max(0, ds) / 1000 * (SAN.road + SAN.dream * dream)); }
  hit() { this.add(-SAN.hit); }
  piece() { this.add(SAN.piece); }
  phone(answered) { this.missed = !answered; this.add(answered ? SAN.answered : -SAN.missed); }

  // What the rest of the game reads.
  get reach() { return lerp(SAN.reach, 1, clamp(this.san / 60)); }
  get astig() { return clamp(lerp(EYES.astig[1], EYES.astig[0], clamp(this.san / 90)) + this.cans * EYES.can); }
  get cosy() { return COSY.filter((k) => this.done[k]).length; }
  get rate() { return this.rest ? ACTS[this.rest].rate ?? SAN.sit * (1 + SAN.cosy * this.cosy) : 0; }
  get night() { return clamp(this.left / this.held); }        // 1 on arrival, 0 when it is morning
  get canDrive() { return !this.cans; }

  arrive() { const { san, missed } = this; this.reset(); Object.assign(this, { san, missed, on: true, left: CAMP.hold }); }

  // '' if it can be done now, otherwise the reason it cannot. Nothing in this
  // table, a drink least of all, exists while the van is moving.
  why(id) {
    const a = ACTS[id], n = this.done[id] ?? 0;
    if (!this.on || this.over) return '還在路上';
    if (this.busy) return '手上有事';
    if (n >= (a.times ?? (a.rest ? Infinity : 1))) return '做過了';
    if (a.needs && !this.done[a.needs]) return a.needs === 'table' ? '先打開桌椅' : '還沒煮';
    return '';
  }

  begin(id) {
    if (this.why(id)) return false;
    if (ACTS[id].rest) this.rest = id; else { this.rest = null; this.busy = { id, t: 0 }; }
    return true;
  }
  stand() { this.rest = null; }

  worth(id) {
    const a = ACTS[id];
    if (id === 'call' && this.missed) return a.san * 2;
    return a.san * (a.shop ? SAN.again ** this.shops : a.times ? SAN.again ** (this.done[id] ?? 0) : 1);
  }

  // Returns the id of whatever was finished in this step.
  update(dt) {
    if (!this.on || this.over) return '';
    this.left = Math.max(0, this.left - dt);
    let did = '';
    if (this.rest) this.add(this.rate * dt);
    if (this.busy && (this.busy.t += dt) >= ACTS[this.busy.id].t) {
      did = this.busy.id; const a = ACTS[did]; this.busy = null;
      this.add(this.worth(did)); this.done[did] = (this.done[did] ?? 0) + 1;
      if (a.shop) this.shops++;
      if (a.drink) this.cans++;
      if (a.hold) { this.left += a.hold; this.held = Math.max(this.held, this.left); }
      if (did === 'call') this.missed = false;
    }
    if (!this.left) this.leave();
    return did;
  }

  // Sober: back on the road. Otherwise the van stays where it is until morning.
  leave() { if (!this.on || this.over) return; this.over = this.canDrive ? 'road' : 'sleep'; this.busy = this.rest = null; }

  // The next night starts with what this one left, less the hangover.
  next() { const san = this.san - this.cans * SAN.hangover; this.reset(); this.missed = false; this.san = clamp(san, SAN.floor, 100); }
}
