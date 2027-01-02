// On foot, over floors that are a function instead of a list, and as slowly as
// the water allows. Looking around is ../../js/walker.js, untouched.
import { CALM, CAMP, clamp, damp } from './config.js';
import { Walker } from '../../js/walker.js';
import { floorAt } from './rules.js';

const R = 0.3;
export class Stroll extends Walker {
  place(...where) { super.place(...where); this.eye = CAMP.eye; }
  // slow: 0..1 of walking pace; boxes: [x0, z0, x1, z1][]. Returns true on a footfall.
  move(dt, slow, boxes, auto) {
    const k = this.input.codes; this.turn(((k.has('ArrowLeft') ? 1 : 0) - (k.has('ArrowRight') ? 1 : 0)) * 1.7 * dt, 0);
    const [r, f] = this.want(), s = Math.sin(this.yaw), c = Math.cos(this.yaw); let wx = -c * r + s * f, wz = s * r + c * f;
    if (auto) { const d = Math.hypot(auto.x - this.x, auto.z - this.z) || 1, q = Math.min(1, d / 0.5); wx = (auto.x - this.x) / d * q; wz = (auto.z - this.z) / d * q; }
    this.v.x = damp(this.v.x, wx * CAMP.walk * slow, 0.11, dt); this.v.z = damp(this.v.z, wz * CAMP.walk * slow, 0.11, dt);
    const on = (x, z) => floorAt(x, z) !== null, x0 = this.x, z0 = this.z;
    if (on(this.x + this.v.x * dt, this.z)) this.x += this.v.x * dt;
    if (on(this.x, this.z + this.v.z * dt)) this.z += this.v.z * dt;
    if (!auto) for (const [a, b, e, d] of boxes) { // out by the nearest side
      if (this.z < b - R || this.z > d + R) continue;
      const nx = clamp(this.x, a, e), nz = clamp(this.z, b, d), dx = this.x - nx, dz = this.z - nz, l = Math.hypot(dx, dz); if (l >= R) continue;
      if (l > 1e-5) { this.x = nx + dx / l * R; this.z = nz + dz / l * R; } else { this.x = x0; this.z = z0; }
    }
    if (!on(this.x, this.z)) { this.x = x0; this.z = z0; }
    this.y = floorAt(this.x, this.z) ?? this.y; this.rise = damp(this.rise, this.y, 0.07, dt);
    const go = Math.hypot(this.x - x0, this.z - z0), was = Math.floor(this.step / Math.PI); this.moved += go; this.pace = go / Math.max(dt, 1e-4); this.step += go * 4.1;
    this.eye = damp(this.eye, CAMP.eye + (CALM ? 0 : Math.sin(this.step * 2) * 0.02 * clamp(this.pace / 2)), 0.1, dt);
    return Math.floor(this.step / Math.PI) !== was;
  }
}
