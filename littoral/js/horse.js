// A horse out of ellipses. One mesh: every vertex knows which leg it is on,
// and the vertex shader swings the legs, so a whole field of them is one
// draw call and costs the CPU nothing.
import * as THREE from 'three/webgpu';
import { attribute, cos, float, max, mix, normalGeometry, positionGeometry, sin, smoothstep, transformNormalToView, vec3 } from 'three/tsl';
import { Mesher, loft } from './geo.js';
import { U } from './uniforms.js';

// z forward, y up, hooves at y = 0, 1.62 m at the withers.
export function horseGeometry(legs = true) {
  const m = new Mesher(), limb = [], K = [1, 1, 1], mark = (v) => { while (limb.length < m.p.length / 3 * 4) limb.push(...v); };
  loft(m, [[0, 1.3, -0.86, 0.05, 0.07], [0, 1.32, -0.8, 0.2, 0.25], [0, 1.3, -0.6, 0.29, 0.33], [0, 1.25, -0.25, 0.28, 0.31], [0, 1.23, 0.15, 0.29, 0.34], [0, 1.27, 0.45, 0.25, 0.34], [0, 1.33, 0.66, 0.16, 0.24], [0, 1.36, 0.76, 0.05, 0.1]], K, 12);
  loft(m, [[0, 1.36, 0.5, 0.14, 0.24], [0, 1.55, 0.68, 0.115, 0.2], [0, 1.78, 0.9, 0.09, 0.155], [0, 1.94, 1.06, 0.08, 0.13], [0, 1.99, 1.14, 0.07, 0.1]], K, 10);
  loft(m, [[0, 2.0, 1.02, 0.05, 0.05], [0, 1.97, 1.08, 0.095, 0.135], [0, 1.9, 1.22, 0.09, 0.12], [0, 1.79, 1.42, 0.062, 0.08], [0, 1.72, 1.55, 0.058, 0.068], [0, 1.7, 1.6, 0.03, 0.04]], K, 10);
  for (const s of [-1, 1]) loft(m, [[s * 0.055, 2.18, 1.06, 0.005, 0.005], [s * 0.06, 2.11, 1.05, 0.03, 0.02], [s * 0.055, 2.03, 1.04, 0.03, 0.03]], K, 6, 'y');
  loft(m, [[0, 2.06, 0.99, 0.02, 0.06], [0, 1.98, 0.86, 0.022, 0.1], [0, 1.78, 0.66, 0.022, 0.11], [0, 1.6, 0.46, 0.015, 0.05]].reverse(), K, 6); // mane
  mark([0, 0, 0, 0]);
  loft(m, [[0, 1.45, -0.82, 0.05, 0.05], [0, 1.35, -1.0, 0.07, 0.07], [0, 1.0, -1.2, 0.08, 0.08], [0, 0.62, -1.3, 0.02, 0.03]], K, 7, 'y'); mark([0, 1.45, -0.84, 3]);
  // limb = (phase, hip height, hip z, 1 front / 2 hind / 3 tail)
  if (legs) for (const [x, z, ph, kind] of [[0.15, 0.48, 0, 1], [-0.15, 0.48, 0.16, 1], [0.16, -0.6, 0.52, 2], [-0.16, -0.6, 0.66, 2]]) {
    const h = kind === 2;
    loft(m, [[x, 1.3, z, 0.12, h ? 0.2 : 0.14], [x, 1.02, z + (h ? 0.05 : 0), 0.095, h ? 0.15 : 0.1], [x, 0.74, z + (h ? -0.03 : 0.01), 0.06, 0.075], [x, 0.62, z + (h ? -0.06 : 0.01), 0.05, 0.062], [x, 0.38, z + (h ? -0.03 : 0), 0.034, 0.04], [x, 0.16, z, 0.036, 0.042], [x, 0.09, z + 0.02, 0.045, 0.055], [x, 0, z + 0.04, 0.058, 0.072]], K, 8, 'y');
    mark([ph, 1.22, z, kind]);
  }
  const g = m.build();
  g.setAttribute('aLimb', new THREE.Float32BufferAttribute(limb, 4));
  return g;
}

// Gallop as a position node. `beat` is the stride clock in turns.
export function gallop(beat, amount = 1) {
  const p = positionGeometry, limb = attribute('aLimb', 'vec4'), kind = limb.w, on = smoothstep(0.5, 0.6, kind).mul(smoothstep(2.6, 2.4, kind)), tail = smoothstep(2.5, 2.6, kind);
  const T = float(Math.PI * 2), a = beat.add(limb.x).mul(T), hind = smoothstep(1.4, 1.6, kind);
  const turn = (v, oy, oz, ang) => { const y = v.y.sub(oy), z = v.z.sub(oz), c = cos(ang), s = sin(ang); return vec3(v.x, y.mul(c).sub(z.mul(s)).add(oy), y.mul(s).add(z.mul(c)).add(oz)); };
  const swing = sin(a).mul(0.78).add(hind.mul(-0.1)).mul(amount), fold = max(cos(a), 0).mul(1.5).mul(amount);
  const below = smoothstep(0.72, 0.6, p.y).mul(on);
  // Knee first, then hip: the lower leg folds while it comes forward.
  const knee = turn(p, 0.67, limb.z, fold.mul(mix(float(1), float(0.8), hind)).mul(below));
  let q = mix(p, turn(knee, limb.y, limb.z, swing.negate()), on);
  q = mix(q, turn(p, limb.y, limb.z, float(0.75).add(sin(a.add(beat.mul(T))).mul(0.2)).mul(amount)), tail);
  // The body rocks; the neck answers it.
  const rock = sin(beat.mul(T).add(0.6)).mul(0.07).mul(amount), nod = smoothstep(0.5, 1.2, p.z).mul(smoothstep(1.3, 1.8, p.y)).mul(sin(beat.mul(T).add(2.2)).mul(0.1)).mul(amount);
  q = turn(q, 1.25, 0, rock);
  return q.add(vec3(0, sin(beat.mul(T).sub(0.5)).mul(0.1).mul(amount).sub(nod), nod.mul(0.9)));
}

// A few of them at once. A node that moves vertices replaces the instance
// matrix, so place, heading and size travel as plain attributes instead.
export class Herd {
  constructor(geometry, material, n, squash = 1) {
    const g = this.g = new THREE.InstancedBufferGeometry(); g.index = geometry.index; g.instanceCount = n;
    for (const k of ['position', 'normal', 'uv', 'aLimb']) g.setAttribute(k, geometry.attributes[k]);
    this.at = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4); this.dir = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4);
    for (const [k, a] of [['aAt', this.at], ['aDir', this.dir]]) { a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, a); }
    const at = attribute('aAt', 'vec4'), d = attribute('aDir', 'vec4'), spin = (v) => vec3(v.x.mul(d.y).add(v.z.mul(d.x)), v.y, v.z.mul(d.y).sub(v.x.mul(d.x)));
    material.positionNode = spin(gallop(U.time.mul(2.35).add(d.z)).mul(vec3(squash, 1, 1)).mul(at.w)).add(at.xyz);
    material.normalNode = transformNormalToView(spin(normalGeometry));
    this.mesh = new THREE.Mesh(g, material); this.mesh.frustumCulled = false;
  }

  set(i, o, phase = 0) { const p = o.position; this.at.setXYZW(i, p.x, p.y, p.z, o.scale.x); this.dir.setXYZW(i, Math.sin(o.rotation.y), Math.cos(o.rotation.y), phase, 0); this.at.needsUpdate = this.dir.needsUpdate = true; }
}
