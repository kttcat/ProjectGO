// On foot. Keys and a gamepad stick to walk, drag to look; on a touch screen
// the left of the picture is a stick and the right of it turns the head.
// Camp space: x along the road, z out to sea; yaw 0 looks at the water. `y` is
// the floor underfoot, `rise` the same thing a moment later, for the camera.
import { CALM, CAMP, clamp, damp } from './config.js';
import { groundAt } from './corners.js';

const R = 0.3;
export class Walker {
  constructor(el, input, signal) {
    this.input = input; this.x = this.y = this.z = this.rise = this.yaw = this.pitch = 0; this.eye = CAMP.eye; this.v = { x: 0, z: 0 }; this.step = 0; this.moved = 0; this.on = false;
    this.stick = null; this.look = null;
    const on = (type, f) => el.addEventListener(type, f, { signal });
    on('pointerdown', (e) => {
      if (!this.on) return;
      const left = e.pointerType !== 'mouse' && e.clientX < innerWidth * 0.42 && !this.stick;
      if (left) this.stick = { id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, dy: 0 }; else if (!this.look) this.look = { id: e.pointerId, x: e.clientX, y: e.clientY }; else return;
      el.setPointerCapture?.(e.pointerId);
    });
    on('pointermove', (e) => {
      const s = this.stick, l = this.look;
      if (s?.id === e.pointerId) { s.dx = clamp((e.clientX - s.x) / 54, -1, 1); s.dy = clamp((e.clientY - s.y) / 54, -1, 1); }
      if (l?.id === e.pointerId) { const k = 0.0042 * Math.min(1.6, 900 / innerHeight); this.turn(-(e.clientX - l.x) * k, -(e.clientY - l.y) * k); l.x = e.clientX; l.y = e.clientY; }
    });
    const end = (e) => { if (this.stick?.id === e.pointerId) this.stick = null; if (this.look?.id === e.pointerId) this.look = null; };
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) on(t, end);
  }

  turn(yaw, pitch) { this.yaw += yaw; this.pitch = clamp(this.pitch + pitch, -1.1, 1.5); }
  place(x, z, yaw, pitch = -0.05, y = this.y) { Object.assign(this, { x, y, z, yaw, pitch, rise: y, eye: CAMP.eye, moved: 0 }); this.v.x = this.v.z = 0; }
  release() { this.stick = this.look = null; }

  // Wanted movement in the walker's own frame, [right, forward].
  want() {
    const k = this.input.codes, on = (...c) => (c.some((v) => k.has(v)) ? 1 : 0), s = this.stick;
    let x = on('KeyD') - on('KeyA'), y = on('KeyW', 'ArrowUp') - on('KeyS', 'ArrowDown');
    if (s) { x += s.dx; y -= s.dy; }
    const g = this.input.gamepad(); if (g) { const dead = (v) => (Math.abs(v) < 0.15 ? 0 : v); x += dead(g.axes[0]); y -= dead(g.axes[1]); this.turn(-dead(g.axes[2] ?? 0) * 0.035, -dead(g.axes[3] ?? 0) * 0.025); }
    const l = Math.hypot(x, y); return l > 1 ? [x / l, y / l] : [x, y];
  }

  // `solid` is { floors: see GROUND in corners.js, boxes: [x0, z0, x1, z1][] };
  // `seat` sits down at a place.
  update(dt, solid, seat, auto) {
    const k = this.input.codes; this.turn(((k.has('ArrowLeft') ? 1 : 0) - (k.has('ArrowRight') ? 1 : 0)) * 1.7 * dt, 0);
    let [r, f] = this.want(); this.asked = Math.hypot(r, f) > 0.2;
    if (seat) {
      this.x = damp(this.x, seat.x, 0.28, dt); this.z = damp(this.z, seat.z, 0.28, dt); this.eye = damp(this.eye, seat.eye ?? CAMP.seat, 0.35, dt); this.y = groundAt(solid.floors, this.x, this.z, this.y) ?? this.y; this.rise = damp(this.rise, this.y, 0.12, dt); this.v.x = this.v.z = 0; this.pace = 0;
      return;
    }
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw); let wx = -c * r + s * f, wz = s * r + c * f;
    if (auto) { const d = Math.hypot(auto.x - this.x, auto.z - this.z) || 1, q = Math.min(1, d / 0.5); wx = (auto.x - this.x) / d * q; wz = (auto.z - this.z) / d * q; }
    this.v.x = damp(this.v.x, wx * CAMP.walk, 0.11, dt); this.v.z = damp(this.v.z, wz * CAMP.walk, 0.11, dt);
    const inside = (x, z) => groundAt(solid.floors, x, z, this.y) !== null, x0 = this.x, z0 = this.z;
    if (inside(this.x + this.v.x * dt, this.z)) this.x += this.v.x * dt;
    if (inside(this.x, this.z + this.v.z * dt)) this.z += this.v.z * dt;
    if (!auto) for (const [a, b, e, d] of solid.boxes) { // out by the nearest side
      const nx = clamp(this.x, a, e), nz = clamp(this.z, b, d), dx = this.x - nx, dz = this.z - nz, l = Math.hypot(dx, dz);
      if (l >= R) continue;
      if (l > 1e-5) { this.x = nx + dx / l * R; this.z = nz + dz / l * R; continue; }
      const side = [[this.x - a, () => { this.x = a - R; }], [e - this.x, () => { this.x = e + R; }], [this.z - b, () => { this.z = b - R; }], [d - this.z, () => { this.z = d + R; }]].sort((p, q) => p[0] - q[0]); side[0][1]();
    }
    if (!inside(this.x, this.z)) { this.x = x0; this.z = z0; }
    this.y = groundAt(solid.floors, this.x, this.z, this.y) ?? this.y; this.rise = damp(this.rise, this.y, 0.07, dt);
    const go = Math.hypot(this.x - x0, this.z - z0); this.moved += go; this.pace = go / Math.max(dt, 1e-4); this.step += go * 4.1;
    this.eye = damp(this.eye, CAMP.eye + (CALM ? 0 : Math.sin(this.step) * 0.016 * clamp(this.pace / 2)), 0.1, dt);
  }

  // Turn the head towards a point while the hands are busy with it.
  face(dt, [x, y, z], tau = 0.35) {
    const dx = x - this.x, dz = z - this.z, want = Math.atan2(dx, dz), d = Math.atan2(Math.sin(want - this.yaw), Math.cos(want - this.yaw));
    this.yaw += d * (1 - Math.exp(-dt / tau)); this.pitch = damp(this.pitch, Math.atan2(y - this.rise - this.eye, Math.hypot(dx, dz)), tau, dt);
  }
}
