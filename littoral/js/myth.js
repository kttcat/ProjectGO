// Two old stories that belong to this shore, told with light only.
// The harbour was a pearl fishery a thousand years ago and was called the
// Pool of Lovely Pearls: the floor of it starts to glow. The ridge across
// the water has eight summits, each named for one of the Eight Immortals:
// eight lights come on there, walk down, and cross the water. Nobody is
// drawn, and nobody says their names.
import * as THREE from 'three/webgpu';
import { attribute, cameraPosition, exp, float, floor, fract, length, max, min, mix, positionGeometry, sin, smoothstep, step, texture, vec2, vec3 } from 'three/tsl';
import { CALM, NORTH, clamp, hash, lerp, smooth } from './config.js';
import { SUMMITS } from './landmarks.js';
import { U } from './uniforms.js';
import { INSIDE, MIRROR } from './van.js';

// Light from below, added to whatever water is being drawn. `w` is world xz
// in metres, `far` the distance to the eye.
export function pearls(noise, w, far) {
  const glow = (size, seed, most) => {
    const g = w.div(size).add(seed), id = floor(g), r = texture(noise, id.add(0.5).div(512)).level(0), at = fract(g).sub(0.5).sub(vec2(r.r.sub(0.5), r.g.sub(0.5)).mul(0.5));
    const d = length(at).mul(size), breath = sin(U.time.mul(0.55).add(r.g.mul(50))).mul(0.4).add(0.6), small = smoothstep(0.5, 0.18, length(at));
    return step(most, r.b).mul(breath).mul(small).mul(exp(d.mul(d).mul(-0.9)).mul(2.6).add(exp(d.mul(-0.6)).mul(0.42)));
  };
  const on = smoothstep(...NORTH.pearls, U.myth), near = exp(far.mul(-0.006));
  return mix(vec3(0.36, 0.85, 0.78), vec3(0.62, 0.86, 0.74), smoothstep(0.8, 1, U.myth)).mul(glow(11, 0.37, 0.56).add(glow(26, 0.71, 0.5).mul(1.5))).mul(on).mul(near.mul(0.9).add(0.1)).mul(U.dawn.mul(-0.7).add(1));
}

// Where each one stands at the end, in camp space, in single file.
const BAY = Array.from({ length: 8 }, (_, i) => [-64 + i * 12 + hash(i, 431) * 4, 118 + Math.sin(i * 0.9) * 7]);
const GOLD = [1, 0.66, 0.3], TINT = Array.from({ length: 8 }, (_, i) => GOLD.map((v, k) => v * (0.9 + 0.2 * hash(i, 432 + k))));
const LAME = 3; // the fourth summit from the west is Iron-crutch Li's

export class Eight {
  constructor(scene) {
    const n = 16, g = this.g = new THREE.InstancedBufferGeometry(), plane = new THREE.PlaneGeometry(2, 2); // eight lights, eight paths on the water
    g.index = plane.index; g.setAttribute('position', plane.attributes.position); g.instanceCount = n;
    this.at = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4); this.tint = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4);
    for (const [k, a] of [['aAt', this.at], ['aTint', this.tint]]) { a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, a); }
    const at = attribute('aAt', 'vec4'), tint = attribute('aTint', 'vec4'), flat = tint.w, q = positionGeometry.xy, m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, side: THREE.DoubleSide, forceSinglePass: true });
    const to = vec2(cameraPosition.x.sub(at.x), cameraPosition.z.sub(at.z)), l = max(length(to), 1), d = to.div(l), len = min(l.mul(0.42), 70); // a path runs from the foot of the light towards you
    const up = at.xyz.add(U.camRight.mul(q.x.mul(at.w))).add(U.camUp.mul(q.y.mul(at.w))), lie = vec3(at.x, at.y, at.z).add(vec3(d.x, 0, d.y).mul(q.y.add(1).mul(0.5).mul(len))).add(vec3(d.y.negate(), 0, d.x).mul(q.x.mul(at.w)));
    m.positionNode = mix(up, lie, flat);
    const r = length(q), edge = smoothstep(1, 0.5, r), body = exp(q.x.mul(q.x).mul(900).add(q.y.mul(q.y).mul(120)).negate()).mul(5), soft = exp(r.mul(-9)).mul(1.3).add(exp(r.mul(-3.1)).mul(0.22)), halo = exp(r.sub(0.52).div(0.05).pow(2).negate()).mul(0.06);
    const wave = sin(q.y.mul(len).mul(1.7).add(U.time.mul(2.1)).add(sin(q.x.mul(5).add(U.time)).mul(1.4))).mul(0.5).add(0.5), streak = exp(q.x.mul(q.x).mul(-7)).mul(smoothstep(1, -0.9, q.y)).mul(smoothstep(-1, -0.96, q.y)).mul(wave.mul(0.8).add(0.1)).mul(0.5);
    m.colorNode = tint.rgb.mul(mix(body.add(soft).add(halo).mul(edge), streak, flat));
    const o = this.mesh = new THREE.Mesh(g, m); o.frustumCulled = false; o.visible = false; o.renderOrder = 3; o.layers.set(INSIDE); o.layers.enable(MIRROR); scene.add(o);
    this.t = new Float32Array(8); this.p = {}; this.up = 0;
  }

  put(i, x, y, z, size, k, sea) {
    const c = TINT[i]; this.at.setXYZW(i, x, y, z, size); this.tint.setXYZW(i, c[0] * k, c[1] * k, c[2] * k, 0);
    this.at.setXYZW(i + 8, x, sea + 0.12, z, 1.1); this.tint.setXYZW(i + 8, c[0] * k, c[1] * k, c[2] * k, 1);
  }
  flush(on) { this.mesh.visible = on; if (on) this.at.needsUpdate = this.tint.needsUpdate = true; }

  // A stride, in metres. The fourth one favours a leg.
  gait(i, time, k) { const a = time * 2.1 + i * 1.7; return CALM ? 0 : k * (i === LAME ? 0.34 * Math.max(Math.sin(a), -0.2) + 0.1 : 0.14 * Math.abs(Math.sin(a))); }

  drive(s, time, myth, origin, cam, camp, dawn, strike) {
    const on = smooth(...NORTH.lights, myth); if (on <= 0) { this.up = 0; this.flush(false); return; }
    const [a, b, gap] = NORTH.walk, q = this.p; let down = 0;
    for (let i = 0; i < 8; i++) {
      // The ridge is drawn at a fourteenth of its distance, so its lamps are too.
      const [X, Z, Y] = SUMMITS[i], x0 = cam.x + (X - cam.x - origin.x) / 14, y0 = cam.y - 6 + Y / 14 + 1.5, z0 = cam.z + (Z - cam.z - origin.z) / 14;
      const t = clamp((s - a - i * gap) / (b - a - 7 * gap)), e = t * t * (3 - 2 * t); if (t > 0) down++;
      camp.world([BAY[i][0] - 40 * (1 - e), 0, BAY[i][1] + 60 * (1 - e)], q); const sea = q.y - 4, foot = smooth(0.72, 0.95, t);
      const x = lerp(x0, q.x, e), z = lerp(z0, q.z, e), y = lerp(y0, sea + 2.2, t ** 0.7) + this.gait(i, time, foot), d = Math.hypot(x - cam.x, z - cam.z);
      const k = on * smooth(i * 0.07, 0.4 + i * 0.07, on) * (1 - 0.15 * dawn) * (0.9 + 0.1 * Math.sin(time * 1.3 + i * 2.4)); this.put(i, x, y, z, Math.max(10, d * 0.075), k * 1.8, sea);
      if (foot <= 0) this.tint.setXYZW(i + 8, 0, 0, 0, 1);
    }
    if (down > this.up && this.up >= 0) strike?.(down - 1); this.up = down; this.flush(true);
  }

  // Out in the bay they keep walking, north, and are gone by morning.
  bay(time, t, camp, left) {
    const q = this.p, k = smooth(0.02, 0.2, left);
    for (let i = 0; i < 8; i++) { const [x, z] = BAY[i]; camp.world([x + t * 0.32, 0, z + t * 0.05], q); const sea = q.y - 0.4; this.put(i, q.x, sea + 2.2 + this.gait(i, time, 1), q.z, 8, k * 1.15, sea); this.tint.setXYZW(i + 8, 0, 0, 0, 1); }
    this.flush(k > 0);
  }
}
