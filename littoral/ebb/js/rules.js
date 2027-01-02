// One day at low water. What is still out there, what is on the rack, what is
// at the camp, and how high the sea has come. No DOM, no three.js.
import { clamp, lerp } from '../../js/config.js';
import { ITEMS, RACK, SAN0, SIT, TIDE, ground } from './config.js';

export const IDS = Object.keys(ITEMS);
export const levelAt = (t) => lerp(TIDE.low, TIDE.mark, clamp(t / TIDE.time) ** TIDE.lag);

export class Day {
  constructor(city, san) { this.city = city; this.start = san ?? SAN0; this.reset(); }
  reset() { this.t = 0; this.san = this.start; this.where = Object.fromEntries(IDS.map((k) => [k, 'out'])); this.rack = []; this.over = ''; this.swept = 0; }

  get level() { return levelAt(this.t); }
  get left() { return Math.max(0, TIDE.time - this.t); }
  has(id) { return this.where[id] === 'camp' || this.where[id] === 'rack'; }
  at(s) { return IDS.filter((k) => this.where[k] === s); }
  get wade() { return this.has('boots') ? TIDE.boots : TIDE.wade; }
  get knows() { return this.has('radio'); }            // only the radio says how long is left
  sill(id) { const [, x, z] = this.city.sites[ITEMS[id].site]; return ground(x, z); }

  // '' if it can be taken now, or the reason it cannot.
  why(id) { return this.over ? '天晚了' : this.where[id] !== 'out' ? '不在這裡了' : this.rack.length >= RACK ? '架上滿了，先回營地' : ''; }
  take(id) { if (this.why(id)) return false; this.where[id] = 'rack'; this.rack.push(id); return true; }
  unload() { const got = this.rack.splice(0); for (const k of got) { this.where[k] = 'camp'; this.san = clamp(this.san + ITEMS[k].san, 0, 100); } return got; }

  // The sea carries you back to the camp, and keeps what was on the rack.
  sweep() { const lost = this.rack.splice(0); for (const k of lost) this.where[k] = 'sea'; this.swept++; return lost; }

  // Returns the ids the water reached in this step.
  update(dt) {
    if (this.over) return [];
    this.t += dt; const gone = IDS.filter((k) => this.where[k] === 'out' && this.level - this.sill(k) > TIDE.boots + 0.15);
    for (const k of gone) this.where[k] = 'sea';
    if (this.t >= TIDE.time) this.over = 'tide';
    return gone;
  }

  get home() { return new Set(this.at('camp').map((k) => ITEMS[k].home).filter(Boolean)); }
  // Sit down and let the evening come.
  rest() { if (!this.over) this.over = 'rest'; const n = this.at('camp').length; this.san = clamp(this.san + SIT * (0.25 + 0.75 * n / IDS.length) + this.home.size, 0, 100); return this.report(); }

  report() {
    const got = this.at('camp'), h = this.home, n = got.length;
    return {
      n, san: Math.round(this.san), title: h.size === 4 ? '今晚，這裡是家' : n >= 4 ? '今晚不會太冷' : n ? '今晚先這樣' : '今晚只有天空',
      lines: n ? got.map((k) => ITEMS[k].put) : ['潮水上來了，很安靜。'], sea: this.at('sea').length + this.at('out').length,
    };
  }
}
