// Fog in layers. Ground fog thins with height, banks of it drift between the
// eye and whatever it is looking at, and it lets go over the water: the road
// is thick, the far shore is clear.
import * as THREE from 'three/webgpu';
import {
  attribute, cameraPosition, dot, exp, float, fog, length, max, min, mix, output, positionGeometry, positionWorld, smoothstep, step, texture, uv, vec2, vec3, vec4,
} from 'three/tsl';
import { DEBUG, LOOK, TIER, hash } from './config.js';
import { U } from './uniforms.js';
import { INSIDE } from './van.js';

export function makeFog(noise) {
  const ray = positionWorld.sub(cameraPosition), far = length(ray), dir = ray.div(max(far, 0.01));
  const H = float(LOOK.fogDepth), eye = max(cameraPosition.y.sub(U.ground), 0), rise = ray.y.div(H);
  // Exact integral along the ray of a density that falls off with height.
  const dy = mix(rise, float(0.02), step(rise.abs(), 0.02)), lean = float(1).sub(exp(dy.negate())).div(dy);
  const side = dot(ray.xz, U.right), sea = smoothstep(14, 75, side).mul(U.open);
  let thick = U.fogGround.mul(exp(eye.div(H).negate())).mul(far).mul(min(lean, 6)).add(far.mul(LOOK.fogHigh));
  for (const [d, k, scale, drift] of [[20, 0.55, 1 / 46, 0.021], [52, 0.85, 1 / 83, -0.013], [120, 1.2, 1 / 160, 0.007]].slice(3 - TIER.banks)) {
    const at = cameraPosition.add(dir.mul(min(far, d))), n = texture(noise, at.xz.add(U.shift).mul(scale).add(vec2(U.time.mul(drift), U.time.mul(drift * 0.6)))).r;
    thick = thick.add(smoothstep(0.38, 0.9, n).mul(k).mul(U.fogBanks).mul(smoothstep(d * 0.45, d * 1.1, far)).mul(exp(max(at.y.sub(U.ground), 0).div(-5.5))));
  }
  const depth = thick.mul(mix(float(1), float(LOOK.fogSea), sea)), amount = float(1).sub(exp(depth.negate()));
  // Lamps and passing lights soak into what is close to the road.
  const low = exp(max(positionWorld.y.sub(U.ground), 0).div(-7)).mul(float(1).sub(sea));
  const glow = U.lamp.mul(0.17).mul(float(1).sub(U.dawn.mul(0.8))).add(U.flash.mul(0.16)).mul(low);
  const east = dir.x.mul(0.5).add(0.5).pow(3).mul(U.dawn.mul(U.dawn)).mul(0.5);
  const air = U.fogColor.add(glow).add(vec3(0.62, 0.34, 0.3).mul(east));
  if (!DEBUG.finish) return fog(air, amount);
  // Aerial perspective: blue is lost first on the way here and scattered in
  // first, so far things go cool before they go pale.
  const veil = vec3(1).sub(exp(depth.negate().mul(vec3(0.86, 1, 1.2))));
  return vec4(mix(output.rgb, air, veil), output.a);
}

// Torn sheets of it hang across the road and are driven through. They stand
// still in the world, so they are also how speed is felt in the dark.
export class Mist {
  constructor(scene, route, noise) {
    this.route = route; this.n = TIER.mist; this.gap = 24;
    const g = new THREE.InstancedBufferGeometry(), plane = new THREE.PlaneGeometry(1, 1);
    g.index = plane.index; g.setAttribute('position', plane.attributes.position); g.setAttribute('uv', plane.attributes.uv);
    this.at = new THREE.InstancedBufferAttribute(new Float32Array(this.n * 4), 4); this.at.setUsage(THREE.DynamicDrawUsage);
    this.dir = new THREE.InstancedBufferAttribute(new Float32Array(this.n * 4), 4); this.dir.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aAt', this.at); g.setAttribute('aDir', this.dir); g.instanceCount = this.n;
    const at = attribute('aAt', 'vec4'), dir = attribute('aDir', 'vec4'), m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false, forceSinglePass: true });
    const p = at.xyz.add(vec3(dir.x, 0, dir.y).mul(positionGeometry.x.mul(dir.z))).add(vec3(0, positionGeometry.y.add(0.5).mul(dir.w), 0));
    m.positionNode = p;
    const far = length(p.sub(cameraPosition)), q = uv();
    const a = texture(noise, q.mul(vec2(0.55, 0.2)).add(vec2(at.w, at.w.mul(1.7))).add(vec2(U.time.mul(0.012), 0))).r, b = texture(noise, q.mul(vec2(1.3, 0.55)).add(at.w.mul(2.3))).g;
    const shape = smoothstep(0.42, 0.95, a.mul(0.7).add(b.mul(0.3))).mul(smoothstep(0, 0.3, q.x)).mul(smoothstep(1, 0.7, q.x)).mul(smoothstep(1, 0.25, q.y)).mul(smoothstep(0, 0.12, q.y));
    m.colorNode = U.fogColor.mul(1.7).add(U.lamp.mul(0.17).mul(float(1).sub(U.dawn.mul(0.85)))).add(U.flash.mul(0.2));
    m.opacityNode = shape.mul(smoothstep(3.5, 20, far)).mul(smoothstep(360, 150, far)).mul(U.fogBanks.add(0.15)).mul(0.95);
    const o = this.mesh = new THREE.Mesh(g, m);
    o.frustumCulled = false; o.renderOrder = 3; o.layers.set(INSIDE); scene.add(o);
    this.p = {};
  }

  update(s, origin) {
    const first = Math.ceil((s + 2) / this.gap), p = this.p;
    for (let j = 0; j < this.n; j++) {
      const i = first + j, slot = ((i % this.n) + this.n) % this.n, r = (k) => hash(i, k);
      this.route.place(i * this.gap + r(71) * 14, -13 + r(72) * 26, 0, p);
      const a = (r(73) - 0.5) * 0.9, c = Math.cos(a), n = Math.sin(a), x = -p.fz * c + p.fx * n, z = p.fx * c + p.fz * n;
      this.at.setXYZW(slot, p.x - origin.x, p.y - origin.y - 0.2, p.z - origin.z, r(74));
      this.dir.setXYZW(slot, x, z, 20 + r(75) * 26, 2.6 + r(76) * 6);
    }
    this.at.needsUpdate = this.dir.needsUpdate = true;
  }
}

// One pool of glowing discs for every lamp worth a halo: soft core, wide
// veil, and the thin coloured ring that fine droplets draw round a light.
export class Halos {
  constructor(scene) {
    this.max = TIER.halos; this.n = 0;
    const g = new THREE.InstancedBufferGeometry(), plane = new THREE.PlaneGeometry(2, 2);
    g.index = plane.index; g.setAttribute('position', plane.attributes.position);
    this.at = new THREE.InstancedBufferAttribute(new Float32Array(this.max * 4), 4); this.at.setUsage(THREE.DynamicDrawUsage);
    this.tint = new THREE.InstancedBufferAttribute(new Float32Array(this.max * 4), 4); this.tint.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aAt', this.at); g.setAttribute('aTint', this.tint); this.g = g; g.instanceCount = 0; // until flush(). three's own default is Infinity, which WebGPU refuses to draw: the dragon's lights are on stage for one frame before they are ever flushed
    const at = attribute('aAt', 'vec4'), tint = attribute('aTint', 'vec4'), m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
    const pull = cameraPosition.sub(at.xyz), far = length(pull), near = at.xyz.add(pull.div(max(far, 0.01)).mul(min(far.mul(0.2), 1.6)));
    m.positionNode = near.add(U.camRight.mul(positionGeometry.x.mul(at.w))).add(U.camUp.mul(positionGeometry.y.mul(at.w)));
    const r = length(positionGeometry.xy).toVar(), edge = smoothstep(1, 0.6, r);
    const ring = (o) => exp(r.sub(o).div(0.085).pow(2).negate());
    m.colorNode = tint.rgb.mul(exp(r.mul(-7)).mul(0.9).add(exp(r.mul(-2.6)).mul(0.24))).add(tint.rgb.add(tint.rgb.length().mul(0.5)).mul(0.45).mul(vec3(ring(0.63), ring(0.6), ring(0.57)).mul(smoothstep(8, 60, far))).mul(tint.w)).mul(edge);
    const o = this.mesh = new THREE.Mesh(g, m);
    o.frustumCulled = false; o.renderOrder = 3; o.layers.set(INSIDE); scene.add(o);
  }

  clear() { this.n = 0; }
  add(x, y, z, size, r, g, b, ring = 0.05) {
    if (this.n >= this.max) return;
    this.at.setXYZW(this.n, x, y, z, size); this.tint.setXYZW(this.n++, r, g, b, ring);
  }
  flush() { this.g.instanceCount = Math.max(1, this.n); if (!this.n) this.tint.setXYZW(0, 0, 0, 0, 0); this.at.needsUpdate = this.tint.needsUpdate = true; }
}
