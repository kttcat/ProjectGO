// The real road: OSM centreline at 5 m steps, read as a smooth curve.
// World frame: x east, y up, z south. Forward x up = right of the driver.
// s = metres along the road, u = metres right of the centreline.
import { clamp, smooth } from './config.js';

export class Route {
  constructor(data) {
    Object.assign(this, data);
    this.n = this.pts.length;
    this.end = (this.n - 1) * this.step;
  }

  // Synthetic relief, under 1 % grade: OSM carries no heights here, and the
  // mirror plane needs a road that is close to flat.
  height(s) { return 1.15 * Math.sin(s / 310) + 0.45 * Math.sin(s / 131 + 1); }

  at(s, out = {}) {
    const f = clamp(s, 0, this.end - 0.01) / this.step;
    const i = Math.floor(f), t = f - i, P = this.pts, m = this.n - 1;
    const a = P[Math.max(0, i - 1)], b = P[i], c = P[Math.min(m, i + 1)], d = P[Math.min(m, i + 2)];
    const over = s - clamp(s, 0, this.end - 0.01);
    for (const k of [0, 1]) {
      const A = -a[k] + 3 * b[k] - 3 * c[k] + d[k], B = 2 * a[k] - 5 * b[k] + 4 * c[k] - d[k], C = c[k] - a[k];
      out[k ? 'z' : 'x'] = 0.5 * (((A * t + B) * t + C) * t + 2 * b[k]);
      out[k ? 'fz' : 'fx'] = (1.5 * A * t + B) * t + 0.5 * C;
    }
    const l = Math.hypot(out.fx, out.fz);
    out.fx /= l; out.fz /= l;
    out.x += out.fx * over; out.z += out.fz * over;
    out.y = this.height(s);
    return out;
  }

  // World point for (s, u, h above the road).
  place(s, u, h = 0, out = {}) {
    this.at(s, out);
    out.x -= out.fz * u; out.z += out.fx * u; out.y += h;
    return out;
  }

  // Signed bend, 1/m, positive to the right, averaged over a short window.
  bend(s, span = 20) {
    const a = this.at(s - span), b = this.at(s + span, {});
    return (a.fx * b.fz - a.fz * b.fx) / (2 * span);
  }

  // Nearest s and u for a world point, walking from a close guess.
  project(x, z, guess) {
    let s = guess;
    const p = {};
    for (let k = 0; k < 6; k++) {
      this.at(s, p);
      const d = (x - p.x) * p.fx + (z - p.z) * p.fz;
      s += d;
      if (Math.abs(d) < 0.01) break;
    }
    this.at(s, p);
    return { s, u: -(x - p.x) * p.fz + (z - p.z) * p.fx };
  }

  shore(s) { return this.coast[clamp(Math.round(s / this.step), 0, this.n - 1)]; }
}

// How far gone the night is. Sha Tin already slips; each airport sign pulls
// harder, and the last kilometre lets go.
export function dreamAt(s, signs = []) {
  let d = 0.08 + 0.3 * smooth(300, 1300, s) + 0.14 * Math.sin(s / 540) * smooth(600, 1600, s);
  for (const g of signs) if (g.dream) d += g.dream * smooth(-420, -30, s - g.s) * (1 - smooth(60, 620, s - g.s));
  return clamp(d * (1 - 0.8 * smooth(9300, 10250, s)));
}
