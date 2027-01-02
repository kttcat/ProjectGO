// The first ten seconds: what to do and which way, then an arrow for one
// round trip. It follows the streets, not the crow: the way into the city
// starts by riding away from it. After the first thing is home it is gone for
// good. No DOM, no three.js (tools/test_littoral_ebb.mjs plays it in Node).
import { beside, homeward, outward } from './city.js';
import { DECK, ITEMS } from './config.js';
import { IDS } from './rules.js';

export const PLACES = { stove: ['廚房', 'the kitchen'], lights: ['遊樂場', 'the playground'], canvas: ['露天戲院', 'the open-air cinema'], peach: ['雜貨店', 'the grocery'], blanket: ['客廳', 'the living room'], cake: ['生日會', 'the birthday party'], radio: ['教室', 'the classroom'], boots: ['泳池', 'the pool'] };

// [s after setting off, line, s on screen]. Both are out before ten seconds are.
export const OPENING = {
  camp: [[0, () => ['潮水回來以前，把氣球下面的東西載回這裡。', 'Before the tide is back, bring what is under the balloons up here.'], 3.6], [3.7, (id) => [`先去最近的${PLACES[id][0]}，跟著箭頭走。`, `Start with ${PLACES[id][1]}. Follow the arrow.`], 4.6]],
  jetty: [[0, null, 4.9], [4.9, () => ['潮水回來以前，把氣球下面的東西載回斷橋上的營地。', 'Before the tide is back, take what is under the balloons up to the camp on the broken bridge.'], 3.6], [8.6, (id) => [`先去最近的${PLACES[id][0]}，跟著箭頭走。`, `Start with ${PLACES[id][1]}. Follow the arrow.`], 4.6]], // the first line is the trip's own
};
export const LEARNT = ['就是這樣。靠海的房間會先淹，早一點去。', 'That is all there is to it. Rooms near the sea flood first, so go early.'];

const AHEAD = 20, EVERY = 0.4; // m along the street that the arrow looks; s between two looks
const long = (l) => l.reduce((a, p, i) => (i ? a + Math.hypot(p[0] - l[i - 1][0], p[1] - l[i - 1][1]) : 0), 0);

export class Guide {
  constructor(city, doors) { this.city = city; this.doors = doors; this.on = false; this.to = ''; }
  start(on) { this.on = on; this.to = ''; this.wait = 0; this.left = 0; this.bearing = 0; }

  line(o, to, shut) {
    const { city } = this, from = [o.x, o.z];
    if (to === 'camp') return o.deck || (Math.abs(o.x) < 4.2 && o.z > DECK.z0 - 20 && o.z < DECK.z0 + 1) ? // at the foot of the ramp it is straight up
      [from, [0, DECK.camp + 3]] : [from, ...(homeward(city, ...from, shut) ?? homeward(city, ...from))];
    const e = this.doors[to]; if (o.deck) { const l = outward(city, ...e, shut); return l && [from, ...l.slice(1), e]; }
    const l = city.way(...from, ...e, shut); return l && [from, ...beside(l.line).line, e];
  }

  // Nearest by street, of what is still out there and can still be reached.
  nearest(o, day, shut) { let best = '', m = Infinity; for (const id of IDS) if (day.where[id] === 'out') { const l = this.line(o, id, shut); if (l && long(l) < m) { m = long(l); best = id; } } return best; }

  // o: whoever moves, { x, z, deck, foot }. Sets to, left (m) and bearing (yaw).
  update(dt, o, day, shut = () => false) {
    if (!this.on) return; if (day.at('camp').length || day.over) { this.on = false; this.to = ''; return; } if ((this.wait -= dt) > 0) return; this.wait = EVERY;
    const to = day.rack.length ? 'camp' : day.where[this.to] === 'out' ? this.to : this.nearest(o, day, shut); this.to = to; if (!to) return;
    const e = to === 'camp' ? [0, DECK.camp + 3] : this.doors[to], near = Math.hypot(e[0] - o.x, e[1] - o.z), line = o.foot && near < 30 ? [[o.x, o.z], e] : this.line(o, to, shut); if (!line) { this.to = ''; return; }
    this.left = long(line); let go = AHEAD, p = line.at(-1); for (let i = 1; i < line.length; i++) { const l = Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]); if (l >= go) { const t = go / l; p = [line[i - 1][0] + (line[i][0] - line[i - 1][0]) * t, line[i - 1][1] + (line[i][1] - line[i - 1][1]) * t]; break; } go -= l; }
    this.bearing = Math.atan2(p[0] - o.x, p[1] - o.z);
  }

  get name() { return this.to === 'camp' ? '營地' : this.to ? `${PLACES[this.to][0]}，${ITEMS[this.to].name}` : ''; }
}
