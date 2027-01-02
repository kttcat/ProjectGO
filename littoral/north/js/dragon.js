// The dragon of Lung Yeuk Tau. A tube drawn along one path in legend.js: each
// ring stands where the ring ahead of it stood a moment ago. It wears the
// street lamps that went out, so where it is, there is light on the road.
import * as THREE from 'three/webgpu';
import { abs, attribute, cameraPosition, color, float, floor, fract, mix, normalWorld, positionWorld, sin, smoothstep, uv, vec3 } from 'three/tsl';
import { DRAGON, LOOK, TIER, clamp, smooth } from './config.js';
import { Mesher, bar, loft } from '../../js/geo.js';
import { Halos } from '../../js/fog.js';
import { U } from '../../js/uniforms.js';
import { dragonAt, headAt } from './legend.js';

const SIDES = 9, LENGTH = DRAGON.gap * DRAGON.n;
// Girth from neck to tail, 0..1 along the body.
const girth = (t) => (0.5 + 0.36 * smooth(0, 0.22, t)) * (1 - smooth(0.42, 1, t) ** 1.5 * 0.94);

function head() {
  const m = new Mesher(), K = [0.3, 0.2, 0.1], B = [0.62, 0.42, 0.18];
  loft(m, [[0, 0.02, -1.5, 0.3, 0.3], [0, 0.06, -0.9, 0.56, 0.54], [0, 0.12, -0.3, 0.64, 0.56], [0, 0.08, 0.25, 0.54, 0.44], [0, 0, 0.8, 0.38, 0.28], [0, 0, 1.4, 0.36, 0.24], [0, 0.03, 1.8, 0.31, 0.2], [0, 0.02, 1.98, 0.1, 0.08]], K, 12);
  loft(m, [[0, -0.32, -0.3, 0.4, 0.2], [0, -0.5, 0.5, 0.3, 0.12], [0, -0.62, 1.2, 0.25, 0.09], [0, -0.64, 1.6, 0.08, 0.05]], K, 8); // jaw
  for (const s of [-1, 1]) {
    const P = (x, y, z) => [s * x, y, z];
    bar(m, P(0.3, 0.5, -0.4), P(0.52, 1.25, -1.0), 0.13, B); bar(m, P(0.52, 1.25, -1.0), P(0.8, 1.72, -1.9), 0.09, B); bar(m, P(0.47, 1.05, -0.84), P(0.88, 1.5, -0.7), 0.07, B); // antler
    bar(m, P(0.3, 0.02, 1.7), P(0.95, -0.1, 1.5), 0.045, B); bar(m, P(0.95, -0.1, 1.5), P(1.6, 0.28, 0.3), 0.03, B);                                                     // whisker
    bar(m, P(0.3, 0.42, 0.1), P(0.5, 0.52, 0.55), 0.14, K);                                                                                                            // brow
    for (let i = 0; i < 5; i++) { const a = 0.15 + i * 0.5, x = Math.cos(a) * 0.5, y = Math.sin(a) * 0.5; m.quad(P(x, y, -0.7), P(x * 0.8, y * 0.8 + 0.16, -0.75), P(x * 1.7, y * 1.6, -2.1), P(x * 1.7, y * 1.6, -2.1), B); } // mane
  }
  return m.build();
}

export class Dragon {
  constructor(scene, route) {
    this.route = route; this.p = {}; this.q = {};
    const N = this.N = TIER.name === 'lite' ? 34 : 60, n = N * (SIDES + 1), fin = N * 2, g = this.g = new THREE.BufferGeometry(), idx = [], T = [];
    for (const k of ['position', 'normal']) { const a = new THREE.BufferAttribute(new Float32Array((n + fin) * 3), 3); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, a); }
    for (let i = 0; i < N; i++) for (let k = 0; k <= SIDES; k++) T.push(i / (N - 1), k / SIDES);
    for (let i = 0; i < N; i++) T.push(i / (N - 1), 2, i / (N - 1), 3);
    for (let i = 0; i < N - 1; i++) {
      for (let k = 0; k < SIDES; k++) { const a = i * (SIDES + 1) + k, b = a + SIDES + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
      const a = n + i * 2; idx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
    }
    g.setAttribute('uv', new THREE.Float32BufferAttribute(T, 2)); g.setIndex(idx);

    // Lacquer with lamplight under it: scales overlap towards the tail, and
    // a slow wave of light runs the length of the body.
    const hide = this.hide = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide }), t = uv().x, w = uv().y, look = cameraPosition.sub(positionWorld).normalize();
    const rows = t.mul(LENGTH * 1.15), row = floor(rows), cell = fract(w.mul(SIDES).add(row.mul(0.5))), lip = fract(rows).sub(abs(cell.sub(0.5)).mul(0.9)).fract();
    const edge = smoothstep(0.62, 0.97, lip), rim = float(1).sub(abs(look.dot(normalWorld))).pow(2), wave = sin(t.mul(21).add(U.time.mul(3.1))).mul(0.5).add(0.5), sodium = color(LOOK.sodium), fins = smoothstep(1.5, 1.6, w);
    const scales = vec3(0.05, 0.022, 0.012).add(sodium.mul(edge.mul(wave.mul(0.8).add(0.35)))).add(sodium.mul(rim.mul(0.5)));
    hide.colorNode = mix(scales, sodium.mul(smoothstep(2, 3, w).mul(0.9).add(0.25)), fins);
    this.body = new THREE.Mesh(g, hide); this.body.frustumCulled = false;
    const skull = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide }), tint = attribute('color', 'vec3');
    skull.colorNode = tint.mul(0.28).add(sodium.mul(rim.mul(0.75).add(0.05)));
    this.head = new THREE.Mesh(head(), skull); this.head.scale.setScalar(1.7); this.head.frustumCulled = false;
    this.lights = new Halos(scene); this.lights.mesh.layers.enable(0); // the wet road sees them too
    for (const o of [this.body, this.head]) scene.add(o);
    this.show(false); this.m = new THREE.Matrix4(); this.a = new THREE.Vector3(); this.b = new THREE.Vector3(); this.c = new THREE.Vector3();
  }

  show(on) { for (const o of [this.body, this.head, this.lights.mesh]) o.visible = on; }

  // World point of the body, `back` metres behind the head.
  at(back, origin, out) {
    const s = this.s - back, { u, h } = dragonAt(s, this.q), p = this.route.place(s, u, h, this.p);
    return out.set(p.x - origin.x, p.y - origin.y, p.z - origin.z);
  }

  // `glow` 0..1. Returns true while it is anywhere to be seen.
  update(s, origin, time, glow, cam) {
    const on = s > DRAGON.wake && s < DRAGON.off + 120; this.show(on); if (!on) return false;
    this.s = headAt(s);
    const { N, a, b, c } = this, P = this.g.attributes.position, Q = this.g.attributes.normal, n = N * (SIDES + 1), wake = smooth(DRAGON.wake, DRAGON.wake + 420, s), gone = 1 - smooth(DRAGON.off - 60, DRAGON.off + 100, s), k = wake * gone;
    for (let i = 0; i < N; i++) {
      const t = i / (N - 1), d = t * LENGTH, r = girth(t) * k * 1.45;
      this.at(d, origin, a); this.at(d + 0.8, origin, b);
      b.subVectors(a, b).normalize(); const l = Math.hypot(b.x, b.z) || 1, sx = b.z / l, sz = -b.x / l; // side; up = along x side
      c.set(b.y * sz, b.z * sx - b.x * sz, -b.y * sx); if (c.y < 0) c.negate();
      for (let j = 0; j <= SIDES; j++) {
        const g = j / SIDES * Math.PI * 2, x = Math.cos(g), y = Math.sin(g), q = i * (SIDES + 1) + j, nx = sx * x + c.x * y, ny = c.y * y, nz = sz * x + c.z * y;
        P.setXYZ(q, a.x + nx * r, a.y + ny * r, a.z + nz * r); Q.setXYZ(q, nx, ny, nz);
      }
      const tall = r * (i % 2 ? 1.25 : 1.9);
      P.setXYZ(n + i * 2, a.x + c.x * r * 0.9, a.y + c.y * r * 0.9, a.z + c.z * r * 0.9); P.setXYZ(n + i * 2 + 1, a.x + c.x * tall, a.y + c.y * tall, a.z + c.z * tall);
      Q.setXYZ(n + i * 2, sx, 0, sz); Q.setXYZ(n + i * 2 + 1, sx, 0, sz);
    }
    P.needsUpdate = Q.needsUpdate = true;
    this.at(-2, origin, a); this.at(0.6, origin, b); this.head.position.copy(a); this.head.visible = k > 0.5;
    this.head.quaternion.setFromRotationMatrix(this.m.lookAt(a, b, c.set(0, 1, 0))); // +z looks where it is going

    // Lamps on its back come on one after another while it is still asleep.
    const H = this.lights, step = Math.ceil(DRAGON.n / H.max), lit = smooth(DRAGON.wake, DRAGON.down[0] - 220, s) * 1.15; H.clear();
    for (let i = 1; i < DRAGON.n; i += step) {
      const t = i / DRAGON.n, e = clamp((lit - t) * 9) * gone; if (e <= 0) continue;
      this.at(t * LENGTH, origin, a); const w = (0.75 + 0.25 * Math.sin(t * 21 + time * 3.1)) * e * glow * (1 - 0.5 * t), up = girth(t) * 1.5, far = a.distanceTo(cam);
      H.add(a.x, a.y + up, a.z, Math.max(2.4 + 1.4 * (1 - t), far * 0.017), 0.95 * w, 0.47 * w, 0.15 * w, 0.05);
    }
    for (const x of [-0.36, 0.36]) { c.set(x, 0.3, 0.42).applyMatrix4(this.head.matrixWorld.compose(this.head.position, this.head.quaternion, this.head.scale)); H.add(c.x, c.y, c.z, 0.9, 1.1 * k, 1.05 * k, 0.7 * k, 0); }
    H.flush();
    return true;
  }

  // Lend the street lamps' lights to the body: [light, metres behind the head].
  lend(slots, s, origin, glow) {
    slots.forEach(({ l }, i) => {
      const s1 = s + [7, 24, 44, 68, 92, 116][i], back = this.s - s1;
      if (back < 0 || back > LENGTH) { l.intensity = 0; return; }
      this.at(back, origin, l.position); l.position.y -= 1.1; l.color.setHex(LOOK.sodium); l.intensity = 105 * glow * (1 - 0.6 * back / LENGTH);
    });
  }
}
