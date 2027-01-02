// The one in the yellow raincoat, standing up. On the bike it is
// ../ebb/js/rider.js; from above, on foot, it is this. Built here, no maker's
// shape. x = left, y from the ground, z = forward, 1.7 m with the hood up.
import * as THREE from 'three/webgpu';
import { Mesher, loft } from '../js/geo.js';
import { damp } from '../js/config.js';
import { rgb, shade } from '../ebb/js/build.js';

const COAT = [0.95, 0.66, 0.12], DENIM = rgb(0x6d86a8), SKIN = rgb(0xe9bfa0), BOOT = rgb(0x4a464c), PACK = rgb(0x8fb9b0);

// mat: one material that reads the vertex colours.
export function makePerson(mat, { pack = true } = {}) {
  const g = new THREE.Group(), lean = new THREE.Group(); g.add(lean);
  const part = (m, [x, y, z], to) => { const o = new THREE.Mesh(m.build(), mat), j = new THREE.Group(); j.position.set(x, y, z); o.castShadow = false; j.add(o); to.add(j); return j; };
  const body = new Mesher();
  loft(body, [[0, 1.4, 0, 0.07, 0.07], [0, 1.36, 0, 0.17, 0.12], [0, 1.24, 0, 0.21, 0.14], [0, 1.0, 0, 0.19, 0.14], [0, 0.72, 0, 0.27, 0.2], [0, 0.6, 0, 0.3, 0.23], [0, 0.6, 0, 0.01, 0.01]], (i) => (i > 4 ? shade(COAT, 0.72) : COAT), 14, 'y');
  // The hood, and a face in the front of it.
  loft(body, [[0, 1.7, -0.02, 0.01, 0.01], [0, 1.68, -0.02, 0.07, 0.08], [0, 1.6, -0.02, 0.13, 0.145], [0, 1.5, -0.02, 0.14, 0.15], [0, 1.4, 0, 0.1, 0.1], [0, 1.37, 0, 0.13, 0.11]], (i, p) => (p[2] > 0.085 && p[1] > 1.44 && p[1] < 1.64 ? SKIN : shade(COAT, 1.06)), 16, 'y');
  if (pack) loft(body, [[0, 1.32, -0.18, 0.1, 0.05], [0, 1.26, -0.21, 0.14, 0.08], [0, 0.98, -0.21, 0.13, 0.08], [0, 0.94, -0.19, 0.09, 0.05]], PACK, 10, 'y');
  const torso = part(body, [0, 0, 0], lean), leg = [], arm = [], hand = [];
  for (const s of [1, -1]) {
    const l = new Mesher(), a = new Mesher();
    loft(l, [[0, 0.02, 0, 0.1, 0.1], [0, -0.4, 0.01, 0.075, 0.08], [0, -0.44, 0.01, 0.09, 0.095], [0, -0.66, 0, 0.08, 0.085], [0, -0.72, 0.03, 0.085, 0.13], [0, -0.76, 0.03, 0.085, 0.135], [0, -0.76, 0.03, 0.01, 0.01]], (i) => (i < 2 ? DENIM : BOOT), 10, 'y');
    loft(a, [[0, 0.05, 0, 0.02, 0.02], [0, 0.03, 0, 0.075, 0.075], [0, -0.25, 0, 0.07, 0.07], [0, -0.48, 0.02, 0.075, 0.075], [0, -0.48, 0.02, 0.045, 0.045], [0, -0.56, 0.02, 0.045, 0.05], [0, -0.58, 0.02, 0.01, 0.01]], (i) => (i < 4 ? COAT : SKIN), 10, 'y');
    leg.push(part(l, [s * 0.1, 0.76, 0], lean)); const j = part(a, [s * 0.22, 1.28, 0], torso); j.rotation.order = 'ZXY'; j.rotation.z = s * 0.14; arm.push(j); const h = new THREE.Group(); h.position.set(0, -0.53, 0.02); j.add(h); hand.push(h);
  }
  return {
    g, lean, torso, arm, hand, yaw: 0, walk: 0,
    // at: { x, y, z, yaw }; pace in m/s; busy: an arm [pitch, out] the walk leaves alone.
    update(dt, at, pace, busy = null) {
      this.walk = damp(this.walk, Math.min(1, pace / 3), 0.09, dt); this.step = (this.step ?? 0) + pace * dt * 2.7; const s = Math.sin(this.step) * this.walk, turn = at.yaw - this.yaw; this.yaw += Math.atan2(Math.sin(turn), Math.cos(turn)) * (1 - Math.exp(-dt / 0.07));
      g.position.set(at.x, at.y + Math.abs(Math.cos(this.step)) * 0.03 * this.walk, at.z); g.rotation.y = this.yaw; lean.rotation.x = 0.1 * this.walk; torso.rotation.y = s * 0.1;
      leg[0].rotation.x = -s * 0.75; leg[1].rotation.x = s * 0.75; arm[0].rotation.x = s * 0.6; if (busy) { arm[1].rotation.x = busy[0]; arm[1].rotation.z = -0.14 - busy[1]; } else { arm[1].rotation.x = -s * 0.6; arm[1].rotation.z = -0.14; }
    },
  };
}
