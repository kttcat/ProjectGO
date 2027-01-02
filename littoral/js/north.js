// V0.5. North is where the stories are. How far north the van has come is
// read off the map, and it decides how much of the night is a place and how
// much of it is a legend. The 24 sign pieces do a second job: each one is
// also a room in one of four remembered bits of city beside the road. What
// was not caught is not simply missing. Something else moves in.
// No three.js and no DOM in here, so all of it can be checked in Node.
import { MEMORY, NORTH, TASK, clamp } from './config.js';

// 0 in Sha Tin, 1 at Yuen Chau Tsai: the share of the way north, by latitude
// and not by odometer, so a stretch that runs west adds nothing.
export const northAt = (route, s) => {
  const a = route.pts[0][1], b = route.pts[route.n - 1][1];
  return clamp((a - route.at(clamp(s, 0, route.end)).z) / (a - b));
};
export const mythOf = (north) => clamp((north - NORTH.from) / (NORTH.full - NORTH.from)) ** NORTH.curve;
export const mythAt = (route, s) => mythOf(northAt(route, s));
export const liftOf = (myth) => NORTH.lift * myth ** 1.8; // m off the ground

// Piece i of the sign -> [which memory, which room of it].
export const ROOMS = MEMORY.flatMap((m, k) => Array.from({ length: m.to - m.from + 1 }, (_, j) => [k, j]));

const NUM = ['零', '一', '兩', '三', '四', '五', '六', '七', '八', '九', '十'];
export const count = (n) => (n <= 10 ? NUM[n] : n < 20 ? `十${n % 10 ? NUM[n % 10].replace('兩', '二') : ''}` : `二十${n % 10 ? NUM[n % 10].replace('兩', '二') : ''}`);

export class Recall {
  constructor() { this.kept = new Set(); this.told = new Set(); }
  restart() { this.kept.clear(); this.told.clear(); }
  keep(i) { if (i >= 0 && i < TASK.count) this.kept.add(i); }

  size(k) { return MEMORY[k].to - MEMORY[k].from + 1; }
  got(k) { let n = 0; for (let i = MEMORY[k].from; i <= MEMORY[k].to; i++) if (this.kept.has(i)) n++; return n; }
  share(k) { return this.got(k) / this.size(k); }
  get lost() { return TASK.count - this.kept.size; }

  // The one still being put together at s, for the corner of the tape.
  at(s) { const k = MEMORY.findIndex((m) => s < m.s); return k < 0 ? MEMORY.length - 1 : k; }

  // Said once, after it has gone by. If somebody was talking, only the
  // latest one is still worth mentioning.
  passing(s) {
    const k = MEMORY.findLastIndex((m) => s > m.s + NORTH.after);
    if (k < 0 || this.told.has(k)) return '';
    for (let i = 0; i <= k; i++) this.told.add(i);
    return this.line(k);
  }
  line(k) {
    const n = this.got(k), all = this.size(k), name = MEMORY[k].name;
    return n === all ? `${name}，全部記得。` : n ? `${name}，記得${count(n)}塊。其餘的亮著。` : `${name}，想不起來了。燈還亮著。`;
  }
  seat() { return this.lost ? `四塊地方都在水上。忘掉的${count(this.lost)}塊，有別的燈。` : '四塊地方都在水上，全部記得。'; }
  tally() {
    const k = [0, 1, 2, 3].reduce((a, b) => (this.share(b) > this.share(a) ? b : a));
    return !this.kept.size ? '四塊地方都想不起來，只剩下燈。' : this.lost ? `記得最清楚的是${MEMORY[k].name}。忘掉的${count(this.lost)}塊，由北邊的燈補上。` : '四塊地方都記得，北邊的燈沒有什麼要補。';
  }
}
