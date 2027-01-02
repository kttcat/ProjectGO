// One day at low water. What is still out there, what is on the rack, what is
// at the camp, and how high the sea has come. No DOM, no three.js.
//
// `tie`, if there is one, lets the sea and the mind pull at each other and
// brings along whoever was greeted on the way: ../../trip/tie.js.
import { clamp, lerp } from '../../js/config.js';
import { ITEMS, RACK, SAN0, SIT, TIDE, ground } from './config.js';

export const IDS = Object.keys(ITEMS);
export const levelAt = (t) => lerp(TIDE.low, TIDE.mark, clamp(t / TIDE.time) ** TIDE.lag);

export class Day {
  constructor(city, san, tie = null) { this.city = city; this.tie = tie; this.start = san ?? SAN0; this.reset(); }
  reset() { this.t = 0; this.san = this.start; this.where = Object.fromEntries(IDS.map((k) => [k, 'out'])); this.rack = []; this.over = ''; this.swept = 0; this.earth = !!this.tie?.earth; this.stone = !!this.tie?.stone; this.held = 0; this.kept = false; }

  get level() { return levelAt(this.t); }
  get pace() { return this.tie ? this.tie.clock(this.san) : 1; }
  get left() { return Math.max(0, TIDE.time - this.t) / this.pace + (this.tie && this.stone && this.t < TIDE.time ? Math.max(0, this.tie.hold - this.held) : 0); }
  has(id) { return this.where[id] === 'camp' || this.where[id] === 'rack'; }
  at(s) { return IDS.filter((k) => this.where[k] === s); }
  get wade() { return (this.has('boots') ? TIDE.boots : TIDE.wade) + (this.tie?.wade ?? 0); }
  get knows() { return this.has('radio') || !!this.tie?.knows; }  // the radio says how long is left, or a table at the camp
  sill(id) { const [, x, z] = this.city.sites[ITEMS[id].site]; return ground(x, z); }

  // '' if it can be taken now, or the reason it cannot.
  why(id) { return this.over ? '天晚了' : this.where[id] !== 'out' ? '不在這裡了' : this.rack.length >= RACK ? '架上滿了，先回營地' : ''; }
  take(id) { if (this.why(id)) return false; this.where[id] = 'rack'; this.rack.push(id); return true; }
  unload() { const got = this.rack.splice(0); for (const k of got) { this.where[k] = 'camp'; this.san = clamp(this.san + ITEMS[k].san, 0, 100); } return got; }

  // The sea carries you back to the camp, and keeps what was on the rack: all
  // of it, or all but what was tied on first.
  sweep() { if (this.tie && this.earth && !this.kept && this.rack.length) { this.kept = true; this.swept++; return []; } const lost = this.rack.splice(this.tie?.rope ?? 0); for (const k of lost) this.where[k] = 'sea'; this.swept++; return lost; }

  // Returns the ids the water reached in this step.
  update(dt) {
    if (this.over) return [];
    // The tide waits once, for as long as the stone can keep it.
    const { tie } = this; if (tie) this.san = clamp(this.san + tie.pull(this.level, this.earth) * dt, 0, 100);
    if (tie && this.stone && this.held < tie.hold && this.level >= tie.foot) this.held += dt; else this.t += dt * this.pace; const gone = IDS.filter((k) => this.where[k] === 'out' && this.level - this.sill(k) > TIDE.boots + 0.15);
    for (const k of gone) this.where[k] = 'sea';
    if (this.t >= TIDE.time) this.over = 'tide';
    return gone;
  }

  greet(id) { if (!this.tie || this[id]) return false; this[id] = true; if (id === 'earth') this.san = clamp(this.san + this.tie.gift, 0, 100); return true; }

  get home() { return new Set(this.at('camp').map((k) => ITEMS[k].home).filter(Boolean)); }
  // Sit down and let the evening come. What came back with you on the rack is back.
  rest() { if (!this.over) this.over = 'rest'; this.unload(); const n = this.at('camp').length; this.san = clamp(this.san + SIT * (0.25 + 0.75 * n / IDS.length) + this.home.size, 0, 100); return this.report(); }

  report() {
    const got = this.at('camp'), h = this.home, n = got.length;
    return {
      n, san: Math.round(this.san), title: h.size === 4 ? '今晚，這裡是家' : n >= 4 ? '今晚不會太冷' : n ? '今晚先這樣' : '今晚只有天空',
      lines: n ? got.map((k) => ITEMS[k].put) : ['潮水上來了，很安靜。'], sea: this.at('sea').length + this.at('out').length,
    };
  }
}
