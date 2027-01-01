// Dream pace and the autopilot. No three.js in here: the handling test
// drives the whole road with this file in Node.
import { DRIVE, PACE, clamp, lerp, smooth } from './config.js';
import { BODY } from './vehicle.js';

// How many metres of road go by for each metre driven.
export function stretchAt(s, speed = 99) {
  let near = 0;
  for (const [a, b] of PACE.slow) near = Math.max(near, smooth(a - PACE.ease, a, s) * (1 - smooth(b, b + PACE.ease, s)));
  return lerp(1, lerp(PACE.stretch[1], PACE.stretch[0], near), smooth(...PACE.wake, speed));
}

// Slide the van `ds` further along the road after a physics step, keeping its
// offset, heading and slide relative to the road exactly as they were.
// Bends are followed for free, so speed never costs grip.
const A = {}, B = {};
export function carry(body, route, origin, s, ds) {
  route.at(s, A); route.at(s + ds, B);
  const turn = Math.atan2(B.fx, B.fz) - Math.atan2(A.fx, A.fz), c = Math.cos(turn), n = Math.sin(turn);
  const t = body.translation(), r = body.rotation(), v = body.linvel(), w = body.angvel();
  const spin = (x, z) => [x * c + z * n, z * c - x * n];
  const [x, z] = spin(t.x + origin.x - A.x, t.z + origin.z - A.z), [vx, vz] = spin(v.x, v.z), [wx, wz] = spin(w.x, w.z);
  const hy = Math.sin(turn / 2), hw = Math.cos(turn / 2);
  body.setTranslation({ x: B.x + x - origin.x, y: t.y + B.y - A.y, z: B.z + z - origin.z }, true);
  body.setRotation({ x: hw * r.x + hy * r.z, y: hw * r.y + hy * r.w, z: hw * r.z - hy * r.x, w: hw * r.w - hy * r.y }, true);
  body.setLinvel({ x: vx, y: v.y, z: vz }, true);
  body.setAngvel({ x: wx, y: w.y, z: wz }, true);
}

// Hands for ?auto and for the tests: full throttle, hold the offset `want`.
export function autopilot(van, route, s, u, want, out) {
  const { fwd } = van.axes(), q = route.at(s, A), v = Math.max(4, Math.abs(van.speed));
  const nose = fwd[0] * -q.fz + fwd[2] * q.fx;                 // heading, + to the right of the road
  const aim = clamp((want - u) * 0.055, -0.11, 0.11);
  const lock = Math.min(DRIVE.steerMax, Math.atan(2 * BODY.axle * DRIVE.steerLatAccel / (v * v)) * 1.15);
  const need = route.bend(s + 4, 12) * 2 * BODY.axle + (aim - nose) * 0.3;
  out.steer = clamp(-need / lock, -1, 1);
  out.gas = 1; out.brake = 0; out.hand = 0;
  return out;
}
