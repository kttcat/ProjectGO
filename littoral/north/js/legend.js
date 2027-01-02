// What the three names ask of the driver. No three.js and no DOM in here, so
// that all of it can be played in Node (tools/test_littoral_north.mjs).
//
//   Lung Yeuk Tau   "a dragon leaps about these hills"     -> stay under it
//   Ta Kwu Ling     "on nights of wind and rain, drums"    -> see by ear
//   Lok Ma Chau     "whoever passed got off their horse"   -> stop, get out
import { DRAGON, DRUM, HORSE, LINE, LATITUDE, ROAD, clamp, hash, lerp, smooth } from './config.js';

// How far north, by latitude and not by odometer.
export const northAt = (route, s) => {
  const a = route.pts[0][1], b = route.pts[route.n - 1][1];
  return clamp((a - route.at(clamp(s, 0, route.end)).z) / (a - b));
};
export const mythAt = (route, s) => clamp((northAt(route, s) - LATITUDE.from) / (LATITUDE.full - LATITUDE.from)) ** LATITUDE.curve;

// How far gone the picture is (the shared lens reads this as `dream`). The
// names pull; the boundary itself is perfectly clear.
export const dreamAt = (route, s) => {
  const m = mythAt(route, s), on = (a, b, e = 300) => smooth(a - e, a, s) * (1 - smooth(b, b + e, s));
  return clamp(0.06 + 0.24 * m + 0.3 * on(DRAGON.down[0], DRAGON.off) + 0.34 * on(DRUM.from, DRUM.to) - 0.2 * smooth(HORSE.from - 300, HORSE.to, s));
};

// --- the dragon ----------------------------------------------------------
// One path, written down once: every light on its body passes through the
// same places, one after the other. That is all it takes to look alive.
// `pathAt` is the line to follow; `dragonAt` coils around it.
const SPAN = DRAGON.leap, LANES = [0, ROAD.lane, 0, -ROAD.lane, 0, ROAD.lane, -ROAD.lane];
const laneOf = (i) => LANES[((i % LANES.length) + LANES.length) % LANES.length];
export function pathAt(s, out = {}) {
  const [a, b] = DRAGON.down, [r0, r1] = DRAGON.road;
  const i = Math.floor((s - r0) / SPAN), t = (s - r0) / SPAN - i;
  // Between two landings it crosses from one lane to the next.
  const lane = lerp(laneOf(i), laneOf(i + 1), smooth(0.18, 0.82, t)), leap = Math.sin(t * Math.PI) ** 2;
  const brook = 44 + 7 * Math.sin(s / 31), come = smooth(r0 - 130, r0 + 10, s), go = smooth(r1, DRAGON.off, s);
  out.u = lerp(lerp(brook, lane, come), -120, go * go);
  const swim = -2.2 + 7.5 * Math.max(0, Math.sin(s / 27)) ** 1.5, over = 4.3 + DRAGON.high * leap; out.leap = leap * come * (1 - go);
  out.h = lerp(lerp(swim, over, come), 70, go * go) + 7.6 * Math.sin(come * Math.PI); // clear of the barrier on the way in
  if (s < b) { const k = smooth(a, b, s); out.u = lerp(205, out.u, k); out.h = lerp(84, out.h, k ** 0.7); }
  return out;
}
export function dragonAt(s, out = {}) {
  pathAt(s, out); const wide = smooth(20, 80, out.h), c = lerp(0.75 + 0.95 * out.leap, 7, wide);
  out.u += c * 1.15 * Math.sin(s / lerp(6.4, 15, wide)); out.h += c * (out.h < 2 ? 0.3 : 0.85) * Math.sin(s / lerp(4.9, 11, wide) + 1);
  return out;
}
// Where its head is while the van is at s. It waits on the slope, lets itself
// be caught up with in the brook, then leads.
export function headAt(s) {
  const [hill, near, lead] = DRAGON.ahead, [a] = DRAGON.down, [r0, r1] = DRAGON.road;
  const d = lerp(lerp(hill, near, smooth(a - hill, r0 - 60, s)), lead, smooth(r0 - 40, r0 + 420, s)) + 260 * smooth(r1, DRAGON.off, s);
  return Math.max(a, s + d);
}
// Where the van is meant to be: under the part of it that is overhead.
export const underAt = (s) => pathAt(s).u;
export const onDragon = (s) => s > DRAGON.road[0] && s < DRAGON.road[1];

// --- the drums -----------------------------------------------------------
// 1 on the beat, out again before the next one.
export const pulse = (t) => Math.exp(-(t % DRUM.every) / DRUM.fade);
export const SKINS = Array.from({ length: DRUM.count }, (_, i) => ({ s: DRUM.first + i * DRUM.gap, u: [0, ROAD.lane, -ROAD.lane][(i * 2 + (hash(i, 611) > 0.5 ? 1 : 0)) % 3] }));
export const inRain = (s) => smooth(DRUM.from - 160, DRUM.from, s) * (1 - smooth(DRUM.to, DRUM.to + 160, s));

// Share of the street lamps that is left: none under the dragon, which
// carries them; among the drums only what each beat lends; and none at all
// for the last stretch, where the only light is the one to stop at.
export function lampsAt(s, beat) {
  const d = smooth(DRAGON.down[0] - 200, DRAGON.road[0] - 120, s) * (1 - smooth(DRAGON.road[1] + 60, DRAGON.off, s)), r = inRain(s);
  return clamp(((1 - d) * (1 - r) + r * 0.85 * beat) * (1 - smooth(HORSE.from - 120, LINE - 400, s)));
}

// --- the crossing --------------------------------------------------------
// In twos and threes, on the sides of the lanes.
export const PACK = Array.from({ length: HORSE.n }, (_, i) => {
  const group = Math.floor(i * 5 / HORSE.n), side = (i + group) % 2 ? 1 : -1;
  return { s: HORSE.from + group * (HORSE.to - HORSE.from - 20) / 4 + (i % 3) * 7.5 + hash(i, 631) * 3, u: side * (3 + hash(i, 632) * 1.5), k: 0.94 + hash(i, 621) * 0.2 };
});

// What was done about it, and what the form says at the end.
export class Passage {
  constructor() { this.restart(); }
  restart() { Object.assign(this, { under: 0, over: 0, heard: new Set(), missed: new Set(), bolted: new Set(), loops: 0, down: false, stamped: false, told: new Set() }); }
  // Starting half way: what is behind was never asked.
  skipTo(s) { SKINS.forEach((k, i) => { if (k.s < s) this.missed.add(i); }); }

  get share() { const n = this.under + this.over; return n ? this.under / n : 0; }

  // `ds` metres of road since the last call. Returns SAN gained or lost.
  drive(s, u, ds, speed) {
    let san = 0;
    if (onDragon(s) && ds > 0) {
      if (Math.abs(u - underAt(s)) < DRAGON.near) { this.under += ds; san += DRAGON.san * ds / (DRAGON.road[1] - DRAGON.road[0]); } else this.over += ds;
    }
    this.struck = -1;
    SKINS.forEach((k, i) => {
      if (s < k.s || s - ds > k.s || this.heard.has(i) || this.missed.has(i)) return;
      if (Math.abs(u - k.u) < DRUM.reach) { this.heard.add(i); this.struck = i; san += DRUM.san; } else this.missed.add(i);
    });
    return san;
  }

  // Passing an animal too fast. True the first time it happens to this one.
  startle(i) { if (this.bolted.has(i)) return false; this.bolted.add(i); return true; }

  // At the line: '' not there yet, 'loop' sent back, 'down' stopped.
  gate(s, speed) {
    if (this.down) return '';
    if (s >= LINE - 16 && Math.abs(speed) < 0.7) { this.down = true; return 'down'; }
    if (s < LINE) return '';
    if (Math.abs(speed) <= HORSE.stop) { this.down = true; return 'down'; }
    this.loops++; this.bolted.clear(); return 'loop';
  }

  rows() {
    const p = Math.round(this.share * 100), n = this.heard.size;
    return [
      ['龍躍頭', this.under + this.over === 0 ? '沒有經過' : p >= 80 ? `一路在龍底下，${p}%` : p >= 40 ? `跟了一段，${p}%` : `讓牠先走，${p}%`],
      ['打鼓嶺', n ? `聽見 ${n} 下，共 ${DRUM.count} 下` : '只聽見雨'],
      ['落馬洲', !this.down ? '還在路上' : this.loops ? `下馬，第 ${this.loops + 1} 次才停` : '下馬'],
    ];
  }
}
