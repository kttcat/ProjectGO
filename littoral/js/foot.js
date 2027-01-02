// The lie of the land beside the road, and how a building stands on it. No
// three.js in here: chunks.js draws by these rules and tools/test_littoral.mjs
// measures by the same ones.
//
// s metres along the road, u metres right of it (the hill is on the left,
// the harbour on the right), heights against the road at s.
import { ROAD, clamp, smooth } from './config.js';

export const HILL = [ROAD.width / 2, 7.2, 12, 30, 80, 230]; // m left of the centreline where the slope has an edge
export const BANK = 26, SEA = -3.7;                         // m right where the grass starts; the water
const SINK = 1, QUAY = { top: -0.35, foot: -5, wide: 3 };   // m a wall goes into the ground; a quay, and how far it sticks out

export class Terrain {
  // level(s): 0 where a landmark wants flat ground, else 1.
  constructor(route, level = () => 1) {
    this.route = route; this.level = level;
    // Buildings on the hill side flatten the slope; empty stretches climb.
    const town = this.towns = new Float32Array(route.n + 1);
    for (const b of route.blds) if (this.side(b) < 0) for (let j = -24; j <= 24; j++) { const q = b[0] + j; if (q >= 0 && q < route.n) town[q] = Math.min(1, town[q] + 0.35 * (1 - Math.abs(j) / 25)); }
  }

  side([i, x, z]) { const p = this.route.at(i * this.route.step); return -(x - p.x) * p.fz + (z - p.z) * p.fx; }
  town(s) { return this.towns[clamp(Math.round(s / this.route.step), 0, this.route.n - 1)]; }
  climb(s, u) { return (1 - this.town(s)) * this.level(s) * (u * 0.34 + 3 * Math.sin(s / 47) * smooth(10, 60, u)); }
  slope(s, j) { return (j === 0 ? 0 : -0.06) + (HILL[j] > 7.3 ? this.climb(s, HILL[j] - 7.2) : 0); }
  // Where the harbour is close it is drawn closer still, or the barrier hides it.
  shore(s) { const d = this.route.shore(s); return d < 150 ? BANK + 1 + Math.max(0, d - BANK - 1) * 0.2 : d; }

  // What is drawn at (s, u). Past the last edge of the hill nothing is, and
  // nobody can see that from the road: it counts as the edge.
  at(s, u) {
    if (u < 0) { const a = clamp(-u, HILL[0], HILL.at(-1)), i = Math.max(0, HILL.findLastIndex((v, k) => a >= v && k < HILL.length - 1)), lo = this.slope(s, i); return lo + (this.slope(s, i + 1) - lo) * (a - HILL[i]) / (HILL[i + 1] - HILL[i]); }
    const e = this.shore(s); return u <= BANK ? -0.1 : u < e ? -0.1 - 0.7 * (u - BANK) / (e - BANK) : SEA;
  }

  // A box from OSM, [i, x, z, w, d, h, angle]: where its walls start and end,
  // against the road at i. `quay` if any of it is out over the water.
  foot([i, x, z, w, d, h, ang]) {
    const { route } = this, s = i * route.step, y = route.height(s), u = this.side([i, x, z]), c = Math.cos(ang), n = Math.sin(ang); let low = Infinity, wet = false;
    // Not the corners alone: along a wall of 60 m the ground dips in between.
    const nx = Math.max(1, Math.ceil(w / 12)), nz = Math.max(1, Math.ceil(d / 12));
    for (let a = 0; a <= nx; a++) for (let b = 0; b <= nz; b++) { const r = (a / nx - 0.5) * w, e = (b / nz - 0.5) * d, q = route.project(x + r * c + e * n, z + r * n - e * c, s), g = this.at(q.s, q.u); if (g === SEA) wet = true; else low = Math.min(low, route.height(q.s) + g - y); }
    const base = u < 0 ? this.climb(s, Math.max(0, -u - 7)) * 0.9 : -0.5; // as before: how high it reaches does not change
    return { u, top: base + h, bottom: (wet ? QUAY.top : Math.min(low, base)) - SINK, quay: wet ? { ...QUAY, w: w / 2 + QUAY.wide, d: d / 2 + QUAY.wide } : null };
  }
}
