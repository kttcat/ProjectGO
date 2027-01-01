// One skeleton, three skins. Every red van in the night is hung on the same
// hard points: the one you drive, the one whose tail lights stay 155 m ahead,
// and the bare frame left in the building site. A modelled van can replace
// `skin` without touching physics, cabin, cameras or the other two.
// Body space: x = left, y from the road, z = forward.
import * as THREE from 'three/webgpu';
import { float, mix, positionLocal, smoothstep, vec3 } from 'three/tsl';
import { Mesher, bar, block } from './geo.js';
import { BODY } from './vehicle.js';

export const SKELETON = {
  width: 1.74,
  side: [[-2.24, 0.4], [1.86, 0.4], [1.98, 0.66], [1.95, 0.98], [1.62, 1.14], [0.98, 1.9], [0.62, 2.02], [-2.06, 2.04], [-2.25, 1.86]],
  belt: 1.14, sill: 1.16, head: 1.8,
  panes: [[0.2, 1.12], [-0.94, 0.08], [-2.06, -1.06]],   // side windows, z from..to
  tail: [0.74, 1.02, -2.3], lamp: [0.64, 0.8, 1.99], mirror: [1.0, 1.26, 1.1],
  axle: BODY.axle, track: BODY.track, radius: BODY.radius,
};
const S = SKELETON, K = [1, 1, 1];

// Side profile [z, y] pulled across the width of a vehicle.
export function profile(points, width, bevel = 0.05) {
  const s = new THREE.Shape(points.map(([z, y]) => new THREE.Vector2(z, y)));
  const g = new THREE.ExtrudeGeometry(s, { depth: width - bevel * 2, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2 });
  g.rotateY(-Math.PI / 2);
  g.translate(width / 2 - bevel, 0, 0);
  return g;
}

const both = (f) => { f(1); f(-1); };
export function lamps(tail, head) {
  both((s) => {
    if (tail) { block(tail, s * S.tail[0], S.tail[1], S.tail[2], 0.13, 0.5, 0.06, K); }
    if (head) { block(head, s * S.lamp[0], S.lamp[1], S.lamp[2], 0.3, 0.19, 0.06, K); }
  });
}

// Red all round, cream from the gutter up: the paint is picked by height.
export function makePaint() {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.3, metalness: 0.1 }), y = positionLocal.y;
  m.colorNode = mix(vec3(0.42, 0.018, 0.014), vec3(0.5, 0.44, 0.34), smoothstep(1.875, 1.885, y)).mul(mix(float(0.5), float(1), smoothstep(0.35, 0.8, y))); // road dirt towards the sill
  return m;
}
export function skin() {
  const body = profile(S.side, S.width);

  const glass = new Mesher();
  glass.quad([0.73, 1.2, 1.63], [-0.73, 1.2, 1.63], [-0.67, 1.85, 1.085], [0.67, 1.85, 1.085], K);
  glass.quad([-0.7, 1.26, -2.315], [0.7, 1.26, -2.315], [0.68, 1.78, -2.315], [-0.68, 1.78, -2.315], K);
  both((s) => {
    for (const [z0, z1] of S.panes) {
      const x = s * (S.width / 2 + 0.007), lean = z1 > 1 ? 0.36 : 0, a = [x, S.sill, z1], b = [x, S.sill, z0], d = [x, S.head, z0], e = [x, S.head, z1 - lean];
      if (s > 0) glass.quad(a, b, d, e, K); else glass.quad(b, a, e, d, K);
    }
  });

  const trim = new Mesher();
  block(trim, 0, 0.45, -2.3, 1.72, 0.22, 0.14, K); block(trim, 0, 0.47, 2.0, 1.72, 0.26, 0.16, K); block(trim, 0, 0.82, 1.995, 0.86, 0.13, 0.04, K);
  block(trim, 0, 2.07, -0.9, 0.62, 0.07, 0.7, K);                               // roof vent
  both((s) => {
    block(trim, s * S.mirror[0], S.mirror[1], S.mirror[2], 0.17, 0.28, 0.09, K);
    block(trim, s * (S.width / 2 + 0.005), 1.0, -1.0, 0.02, 0.03, 2.3, K);      // door rail
    block(trim, s * (S.width / 2 + 0.01), 1.02, 0.12, 0.03, 0.035, 0.16, K);
    for (const z of [S.axle, -S.axle]) block(trim, s * (S.width / 2 - 0.02), 0.62, z, 0.07, 0.5, 0.86, K); // arches
    block(trim, s * 0.5, 2.06, -0.4, 0.03, 0.05, 2.6, K);
  });
  return { body, glass: glass.build(), trim: trim.build() };
}

// The same hard points with nothing on them: tube frame and four hubs.
export function bones(m, place, col, w = 0.055) {
  const P = (x, y, z) => place([x, y, z]), x = S.width / 2, ring = S.side;
  const link = (a, b) => bar(m, P(...a), P(...b), w, col);
  both((s) => { for (let i = 0; i < ring.length; i++) { const a = ring[i], b = ring[(i + 1) % ring.length]; link([s * x, a[1], a[0]], [s * x, b[1], b[0]]); } link([s * x, S.belt, -2.24], [s * x, S.belt, 1.62]);
    for (const z of [0.14, -1.0]) link([s * x, 0.4, z], [s * x, 2.03, z]); });
  for (const [z, y] of ring) link([x, y, z], [-x, y, z]);
  for (const z of [0.14, -1.0]) link([x, 2.03, z], [-x, 2.03, z]);
}
