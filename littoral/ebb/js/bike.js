// A small old motorcycle. Honest where it is felt: it turns because it leans,
// so the faster it goes the wider it swings. Walls scrape, they do not kill.
import { clamp, damp, smooth } from '../../js/config.js';
import { BIKE, TIDE, floorAt, onDeck } from './config.js';

export class Bike {
  constructor(city) { this.city = city; this.input = { steer: 0, gas: 0, brake: 0, hand: 0 }; this.reset(0, 0, 0); }

  reset(x, z, yaw, y = floorAt(x, z, 99)) { Object.assign(this, { x, z, y, yaw, v: 0, lean: 0, pitch: 0, steer: 0, slip: 0, yawRate: 0, accel: 0, depth: 0, bump: 0, hit: 0, roll: 0, rough: 0, deck: onDeck(x, z, y), blocked: false }); }

  update(dt, level, wade = TIDE.wade) {
    const B = BIKE, I = this.input, sp = Math.abs(this.v), v0 = this.v;
    this.steer = damp(this.steer, I.steer, 0.09, dt);
    this.depth = this.deck ? 0 : level - this.y; const wet = smooth(0.06, wade, this.depth);
    const edge = this.deck ? -1 : this.city.street(this.x, this.z); this.rough = damp(this.rough, smooth(0.1, 1.4, edge), 0.1, dt);
    const top = Math.min(B.top, B.top + (B.rough - B.top) * this.rough) * (1 - 0.68 * wet);

    // Along the road.
    let a = 0;
    if (I.gas) a += B.power * I.gas * (this.v < 0 ? 1.6 : 1 - smooth(0.55, 1, sp / top) * 0.96);
    if (I.brake) a += this.v > 0.25 ? -B.brake * I.brake : this.v > -B.back ? -3.2 * I.brake : 0;
    if (I.hand) a -= Math.sign(this.v) * Math.min(6.5, sp / dt);
    a -= this.v * B.drag * (1 - 0.55 * I.gas) + Math.sign(this.v) * Math.max(0, sp - top) * 3.5 + Math.sin(this.pitch) * 9.81 * 0.55;
    this.v += a * dt; if (!I.gas && !I.brake && Math.abs(this.v) < 0.25) this.v = 0;

    // Round the corner: g tan(lean) / v, and plain steering at walking pace.
    const go = smooth(1.2, 8, sp), slide = I.hand * smooth(4, 9, sp);
    this.lean = damp(this.lean, this.steer * B.lean * smooth(0.8, 7, sp), B.leanLag, dt);
    this.yawRate = (9.81 * Math.tan(this.lean) / Math.max(sp, 5)) * go + this.steer * B.turn * (1 - go) * clamp(sp / 1.4) * Math.sign(this.v || 1);
    this.yawRate *= 1 + slide * 0.75; this.slip = damp(this.slip, slide * this.steer * 0.5, 0.14, dt);
    this.yaw += this.yawRate * dt;

    const dir = this.yaw - this.slip, fx = Math.sin(dir), fz = Math.cos(dir), x0 = this.x, z0 = this.z; this.hit = 0;
    this.x += fx * this.v * dt; this.z += fz * this.v * dt;
    for (const e of [B.front, B.rear]) {
      const hx = Math.sin(this.yaw), hz = Math.cos(this.yaw), p = { x: this.x + hx * e, z: this.z + hz * e }, n = this.city.push(p, B.radius, this.deck); if (!n) continue;
      this.x += n.x * n.far; this.z += n.z * n.far; const on = (n.x * fx + n.z * fz) * Math.sign(this.v || 1), side = n.x * hz - n.z * hx;
      if (on < 0) { this.hit = Math.max(this.hit, -on * sp); this.v *= 1 - clamp(-on * 1.15) * (on < -0.5 ? 0.8 : 0.12); }
      this.yaw += side * Math.sign(e) * clamp(sp * 0.05, 0.012, 0.05);
    }
    // Too deep is a wall with a soft face: back out is always possible.
    const next = floorAt(this.x, this.z, this.y), deep = this.deck ? -1 : level - next; this.blocked = false;
    if (deep > wade && next < floorAt(x0, z0, this.y) - 1e-5) { this.x = x0; this.z = z0; this.v = clamp(this.v, -0.6, 0.6) * 0.5; this.blocked = true; }

    this.deck = onDeck(this.x, this.z, this.y);
    const sx = Math.sin(this.yaw), cz = Math.cos(this.yaw), F = floorAt(this.x + sx * B.front, this.z + cz * B.front, this.y), R = floorAt(this.x + sx * B.rear, this.z + cz * B.rear, this.y);
    this.y = damp(this.y, (F + R) / 2, 0.05, dt); this.pitch = damp(this.pitch, Math.atan2(F - R, B.front - B.rear), 0.08, dt);
    this.accel = damp(this.accel, (this.v - v0) / dt, 0.08, dt); this.roll += this.v * dt / B.wheel;
    this.bump = (0.004 + this.rough * 0.022) * smooth(1, 12, sp);
  }
}

// Hands for ?auto and for the tests: follow a line of points.
export class Hands {
  constructor() { this.line = null; }
  go(line) { this.line = line; this.k = 0; this.t = 0; this.stuck = 0; this.back = 0; }
  get done() { return !this.line; }

  drive(b, dt, out) {
    Object.assign(out, { steer: 0, gas: 0, brake: 0, hand: 0 }); if (!this.line) { out.hand = 1; return; }
    const L = this.line, at = (ahead) => { // a point this far on from the nearest place on the line
      let i = this.k, t = this.t, left = ahead; for (; i < L.length - 1; i++) { const l = Math.hypot(L[i + 1][0] - L[i][0], L[i + 1][1] - L[i][1]), rest = l * (1 - t); if (left <= rest) { const q = t + left / l; return [L[i][0] + (L[i + 1][0] - L[i][0]) * q, L[i][1] + (L[i + 1][1] - L[i][1]) * q, 0]; } left -= rest; t = 0; } return [...L.at(-1), left];
    };
    // Nearest place a little further on. Never past the next few metres, or a
    // hairpin and the lane beside it would look like the same road.
    const reach = this.lost ? 1e4 : 12; let best = Infinity, run = 0; for (let i = this.k; i < L.length - 1 && run < reach; i++) { const [ax, az] = L[i], ex = L[i + 1][0] - ax, ez = L[i + 1][1] - az, l = Math.hypot(ex, ez), low = i === this.k ? this.t : 0, t = clamp(((b.x - ax) * ex + (b.z - az) * ez) / (l * l || 1), low, Math.max(low, Math.min(1, low + (reach - run) / (l || 1)))), d = Math.hypot(b.x - ax - ex * t, b.z - az - ez * t); if (d < best - 1e-6) { best = d; this.nk = i; this.nt = t; } run += l * (1 - low); }
    this.lost = best > 16; if (this.nk !== undefined) { this.k = this.nk; this.t = this.nt; this.nk = undefined; }
    const turn = ([x, z]) => { const a = Math.atan2(x - b.x, z - b.z) - b.yaw; return Math.atan2(Math.sin(a), Math.cos(a)); }, sp = Math.max(0, b.v), p = at(2.6 + sp * 0.42), e0 = turn(p), e = Math.abs(e0) > 2 ? Math.abs(e0) * (this.round ??= Math.sign(e0) || 1) : e0, left = at(1e5)[2] - 1e5, rest = -left;
    if (Math.abs(e0) < 1.6) this.round = undefined; // half way round: stay with the side it began on
    let want = 17; for (const d of [6, 11, 17, 24]) { const q = at(d + sp * 0.3), r = at(d + 3 + sp * 0.3); const a = Math.atan2(r[0] - q[0], r[1] - q[1]) - b.yaw; if (r[2] === 0) want = Math.min(want, 4.6 + 13 * (1 - smooth(0.12, 0.9, Math.abs(Math.atan2(Math.sin(a), Math.cos(a))))) + Math.max(0, d - 9) * 0.35); }
    want = Math.min(want, Math.abs(e) > 1.2 ? 2.6 : 20, 1.2 + rest * 0.55);
    if (rest < 1.6) { this.line = null; out.brake = b.v > 0.3 ? 1 : 0; return; }
    this.stuck = sp < 0.5 ? this.stuck + dt : 0; if (this.stuck > 1.4) { this.back = 1.1; this.stuck = 0; }
    if (this.back > 0) { this.back -= dt; out.brake = 1; out.steer = -Math.sign(e); return; }
    out.steer = clamp(e * 2.6, -1, 1); if (sp < want) out.gas = clamp((want - sp) * 0.6, 0.15, 1); else if (sp > want + 0.8) out.brake = clamp((sp - want) * 0.3, 0, 1);
  }
}
