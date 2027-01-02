// A small red motorcycle and somebody in a yellow raincoat. Built here, no
// maker's shape. x = left, y from the road, z = forward.
import * as THREE from 'three/webgpu';
import { Mesher, bar, block, loft } from '../../js/geo.js';
import { damp } from '../../js/config.js';
import { into, rgb, shade } from './build.js';
import { BIKE } from './config.js';

const RED = rgb(0xcf4338), CREAM = rgb(0xf1e6d2), STEEL = rgb(0xb4babd), DARK = rgb(0x4a464c), HIDE = rgb(0x9a6a4a), COAT = [0.95, 0.66, 0.12], DENIM = rgb(0x6d86a8), SKIN = rgb(0xe9bfa0), WHITE = rgb(0xf7f3ea);
function wheel() { // axle along x, centre at the origin
  const m = new Mesher(), R = BIKE.wheel, N = 20, P = (a, r, x) => [x, Math.cos(a) * r, Math.sin(a) * r]; for (let k = 0; k < N; k++) { const a = k / N * 2 * Math.PI, b = (k + 1) / N * 2 * Math.PI; for (const [r, x, q, y, c] of [[R, 0.035, R, -0.035, DARK], [R - 0.07, 0.045, R, 0.035, DARK], [R, -0.035, R - 0.07, -0.045, DARK], [R - 0.095, 0.03, R - 0.07, 0.045, STEEL], [R - 0.07, -0.045, R - 0.095, -0.03, STEEL]]) m.quad(P(b, r, x), P(a, r, x), P(a, q, y), P(b, q, y), c); if (k % 2) bar(m, P(a, 0.03, 0.02), P(a + 0.25, R - 0.09, 0), 0.008, STEEL); }
  for (const s of [1, -1]) loft(m, [[0, 0, 0, 0.001, 0.001]].concat([[0, 0, 0.0, 0.06, 0.06]]), STEEL, 10); block(m, 0, 0, 0, 0.16, 0.07, 0.07, STEEL); return m.build();
}

export function makeRider(toy, glow) {
  const g = new THREE.Group(), tilt = new THREE.Group(), fork = new THREE.Group(), m = new Mesher(), lamp = new Mesher(), f = new Mesher(), R = BIKE.wheel, ZF = BIKE.front, ZR = BIKE.rear; g.add(tilt);
  // Frame, engine, tank, seat, rack.
  for (const s of [1, -1]) { bar(m, [s * 0.05, 0.78, 0.38], [s * 0.1, 0.34, 0.16], 0.035, DARK); bar(m, [s * 0.1, 0.34, 0.16], [s * 0.11, 0.3, -0.26], 0.035, DARK); bar(m, [s * 0.09, 0.32, -0.2], [s * 0.09, R, ZR], 0.04, STEEL); bar(m, [s * 0.1, 0.66, -0.44], [s * 0.1, R + 0.03, ZR + 0.02], 0.035, STEEL); bar(m, [s * 0.17, 0.27, -0.02], [s * 0.3, 0.27, -0.02], 0.035, DARK); }
  bar(m, [0, 0.7, 0.36], [0, 0.66, -0.5], 0.05, DARK); block(m, 0, 0.36, 0.02, 0.2, 0.2, 0.3, STEEL); loft(m, [[0, 0.4, 0.1, 0.07, 0.07], [0, 0.5, 0.17, 0.085, 0.08], [0, 0.6, 0.22, 0.07, 0.06]], shade(STEEL, 0.9), 10, 'y'); bar(m, [-0.12, 0.34, 0.14], [-0.14, 0.25, -0.1], 0.045, STEEL); loft(m, [[-0.16, 0.27, -0.1, 0.03, 0.03], [-0.17, 0.3, -0.3, 0.045, 0.045], [-0.18, 0.34, -0.78, 0.045, 0.045], [-0.18, 0.34, -0.8, 0.001, 0.001]], STEEL, 10);
  loft(m, [[0, 0.79, 0.4, 0.01, 0.01], [0, 0.79, 0.37, 0.09, 0.07], [0, 0.8, 0.24, 0.13, 0.11], [0, 0.78, 0.06, 0.11, 0.095], [0, 0.75, -0.03, 0.06, 0.05], [0, 0.75, -0.05, 0.001, 0.001]], RED, 14); loft(m, [[0, 0.8, 0.3, 0.128, 0.1], [0, 0.8, 0.2, 0.134, 0.108]], CREAM, 14); loft(m, [[0, 0.915, 0.22, 0.025, 0.025], [0, 0.895, 0.22, 0.03, 0.03]], STEEL, 8, 'y');
  loft(m, [[0, 0.76, 0.02, 0.05, 0.02], [0, 0.77, -0.06, 0.11, 0.05], [0, 0.76, -0.3, 0.13, 0.055], [0, 0.77, -0.5, 0.11, 0.05], [0, 0.77, -0.54, 0.01, 0.01]], HIDE, 12); block(m, 0.13, 0.52, -0.24, 0.06, 0.2, 0.24, RED); block(m, -0.13, 0.52, -0.24, 0.06, 0.2, 0.24, RED);
  for (let k = 0; k < 9; k++) { const a = -0.5 + k * 0.28, b = a + 0.28, P = (t, x) => [x, R + Math.cos(t) * (R + 0.05), ZR - Math.sin(t) * (R + 0.05)]; m.quad(P(a, 0.065), P(b, 0.065), P(b, -0.065), P(a, -0.065), CREAM); }
  for (const s of [1, -1]) { bar(m, [s * 0.17, 0.79, -0.42], [s * 0.19, 0.8, -1.02], 0.025, STEEL); bar(m, [s * 0.17, 0.79, -0.46], [s * 0.1, 0.5, -0.56], 0.02, STEEL); } for (let z = -0.5; z > -1.03; z -= 0.13) bar(m, [-0.19, 0.8, z], [0.19, 0.8, z], 0.02, STEEL); block(lamp, 0, 0.66, -0.97, 0.13, 0.07, 0.03, [1.5, 0.2, 0.12]);
  // Fork: turns with the hands. Pivot on the steering head.
  for (const s of [1, -1]) { bar(f, [s * 0.075, 0.9, -0.2], [s * 0.075, R, 0.04], 0.035, STEEL); bar(f, [s * 0.05, 0.94, -0.21], [s * 0.3, 1.02, -0.3], 0.025, STEEL); bar(f, [s * 0.3, 1.02, -0.3], [s * 0.37, 1.0, -0.42], 0.038, DARK); bar(f, [s * 0.24, 1.0, -0.27], [s * 0.3, 1.2, -0.24], 0.012, STEEL); loft(f, [[s * 0.31, 1.23, -0.248, 0.058, 0.041], [s * 0.31, 1.23, -0.225, 0.05, 0.034], [s * 0.31, 1.23, -0.215, 0.001, 0.001]], DARK, 16); for (let k = 0; k < 16; k++) { const P = (q, r) => [s * 0.31 + Math.cos(q * Math.PI / 8) * r, 1.23 + Math.sin(q * Math.PI / 8) * r * 0.7, -0.249]; f.quad(P(k + 1, 0.054), P(k, 0.054), P(k, 0), P(k + 1, 0), P(k + 0.5, 1)[1] > 1.25 ? rgb(0xe9d3e6) : rgb(0xf6cfc0)); } }
  block(f, 0, 0.9, -0.19, 0.2, 0.04, 0.06, STEEL); loft(f, [[0, 0.88, -0.12, 0.04, 0.04], [0, 0.88, -0.08, 0.1, 0.1], [0, 0.88, 0.02, 0.11, 0.11]], CREAM, 14); const beam = new Mesher(); loft(beam, [[0, 0.88, 0.022, 0.1, 0.1], [0, 0.88, 0.03, 0.001, 0.001]], [1.9, 1.6, 1.15], 14); loft(f, [[0, 0.99, -0.15, 0.001, 0.001], [0, 0.99, -0.15, 0.055, 0.045], [0, 0.94, -0.13, 0.055, 0.045]], DARK, 12, 'y');
  for (let k = 0; k < 6; k++) { const a = -0.8 + k * 0.3, b = a + 0.3, P = (t, x) => [x, R + Math.cos(t) * (R + 0.04), 0.04 + Math.sin(t) * (R + 0.04)]; f.quad(P(a, -0.055), P(b, -0.055), P(b, 0.055), P(a, 0.055), CREAM); }
  const mesh = (q, mat, to) => { const o = new THREE.Mesh(q.build?.() ?? q, mat); o.castShadow = false; to.add(o); return o; };
  mesh(m, toy, tilt); mesh(lamp, glow, tilt); fork.position.set(0, 0, ZF - 0.04); mesh(f, toy, fork); mesh(beam, glow, fork); tilt.add(fork);
  const W = wheel(), front = new THREE.Mesh(W, toy), rear = new THREE.Mesh(W, toy); front.position.set(0, R, 0.04); rear.position.set(0, R, ZR); fork.add(front); tilt.add(rear);

  // The rider: a coat, a helmet, two hands on the bars.
  const p = new Mesher(), who = new THREE.Group(); loft(p, [[0, 0.78, -0.24, 0.19, 0.17], [0, 0.95, -0.22, 0.185, 0.15], [0, 1.15, -0.14, 0.2, 0.14], [0, 1.28, -0.08, 0.19, 0.12], [0, 1.36, -0.05, 0.08, 0.07], [0, 1.38, -0.05, 0.001, 0.001]].reverse(), COAT, 12, 'y');
  for (const s of [1, -1]) { const limb = (a, b, r, q, c) => { const d = [0, 1, 2].map((k) => b[k] - a[k]), l = Math.hypot(...d), t = new Mesher(); loft(t, [[0, 0, 0, 0.001, 0.001], [0, 0, 0, r, r], [0, 0, l, q, q], [0, 0, l, 0.001, 0.001]], c, 8); const g2 = t.build(); g2.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(...d).divideScalar(l))); const P = g2.attributes.position, N = g2.attributes.normal, base = p.p.length / 3; for (let i = 0; i < P.count; i++) { p.p.push(P.getX(i) + a[0], P.getY(i) + a[1], P.getZ(i) + a[2]); p.n.push(N.getX(i), N.getY(i), N.getZ(i)); p.t.push(0, 0); p.c.push(...c); } for (const i of t.i) p.i.push(base + i); };
    limb([s * 0.19, 1.26, -0.08], [s * 0.3, 1.02, 0.08], 0.062, 0.055, COAT); limb([s * 0.3, 1.02, 0.08], [s * 0.34, 1.02, 0.23], 0.055, 0.045, COAT); limb([s * 0.34, 1.02, 0.22], [s * 0.34, 1.01, 0.29], 0.04, 0.035, SKIN); limb([s * 0.1, 0.84, -0.18], [s * 0.2, 0.68, 0.18], 0.085, 0.065, DENIM); limb([s * 0.2, 0.68, 0.18], [s * 0.22, 0.34, -0.02], 0.062, 0.05, DENIM); limb([s * 0.22, 0.32, -0.08], [s * 0.22, 0.31, 0.14], 0.045, 0.04, DARK); }
  loft(p, Array.from({ length: 8 }, (_, i) => { const a = Math.PI * i / 7; return [0, 1.53 + Math.cos(a) * 0.155, -0.03, Math.sin(a) * 0.145 + 1e-3, Math.sin(a) * 0.155 + 1e-3]; }), (i, q) => (q[2] > 0.06 && q[1] < 1.56 ? (q[1] > 1.47 ? rgb(0x5f7a8a) : SKIN) : WHITE), 14, 'y');
  into(p, (() => { const q = new Mesher(); loft(q, [[0, 1.22, -0.3, 0.1, 0.05], [0, 1.1, -0.33, 0.13, 0.08], [0, 0.92, -0.34, 0.12, 0.07], [0, 0.88, -0.33, 0.1, 0.05]], rgb(0x8fb9b0), 10, 'y'); return q; })(), [0, 0, 0]); mesh(p, toy, who); tilt.add(who);
  const slots = [[0, 0.82, -0.66, 0], [0, 0.82, -0.66, 0]].map(() => { const s = new THREE.Group(); tilt.add(s); return s; });
  let stand = 1;
  return {
    g, who, slots, tilt, rack: [0, 0.82, -0.76],
    update(dt, b, riding, time, eye) {
      stand = damp(stand, riding ? 0 : 1, 0.2, dt); const shake = b.bump * Math.sin(time * 61) * (riding ? 1 : 0);
      g.position.set(b.x, b.y + shake, b.z); g.rotation.set(0, b.yaw - b.slip * 0.5, 0); tilt.rotation.set(-b.pitch, 0, -b.lean - stand * -0.16, 'YXZ'); fork.rotation.y = b.steer * 0.42 * (1 - Math.min(0.8, Math.abs(b.v) / 14)) + stand * 0.35;
      front.rotation.x = rear.rotation.x = b.roll % (Math.PI * 2); who.visible = riding && !eye;
    },
  };
}
