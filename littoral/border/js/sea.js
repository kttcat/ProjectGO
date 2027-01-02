// The ground and what stands on it. The sea works out its own depth from the
// lie of the land, so its edge follows the street; close to, it is a mirror.
import * as THREE from 'three/webgpu';
import { abs, cameraPosition, float, fract, length, max, min, mix, normalize, normalWorldGeometry, positionWorld, reflector, smoothstep, step, texture, transformNormalToView, vec2, vec3 } from 'three/tsl';
import { U } from '../../js/uniforms.js';
import { E, landNode } from '../../ebb/js/air.js';
import { ground } from './rules.js';
import { night } from './paint.js';

const F = (v) => float(v);

export function makeGround(noise, stone) {
  const X = [-700, -300, -160, -90]; for (let x = -60; x <= 60; x += 4) X.push(x); X.push(90, 160, 300, 700); const Z = [60, 80]; for (let z = 90; z <= 334; z += 4) Z.push(z); Z.push(335, 336, 337, 338, 339, 345, 400, 900);
  const p = [], n = [], i = []; for (const z of Z) for (const x of X) { const k = Math.min(1, Math.max(0, (Math.abs(x) - 60) / 100)); p.push(x, ground(x, z) - 0.4 * k, z); const dx = ground(x + 0.5, z) - ground(x - 0.5, z), dz = ground(x, z + 0.5) - ground(x, z - 0.5), l = Math.hypot(dx, 1, dz); n.push(-dx / l, 1 / l, -dz / l); }
  for (let b = 0; b < Z.length - 1; b++) for (let a = 0; a < X.length - 1; a++) { const q = b * X.length + a; i.push(q, q + X.length, q + 1, q + 1, q + X.length, q + X.length + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setIndex(i); g.computeBoundingSphere();
  const m = new THREE.MeshStandardNodeMaterial({ metalness: 0 }); m.name = 'night-street'; const w = positionWorld.xz, far = length(positionWorld.sub(cameraPosition)), big = texture(noise, w.div(31)), mid = texture(noise, w.div(9)), fine = texture(stone, w.div(1.7)), sand = smoothstep(276, 283, w.y.add(mid.r.mul(3)));
  const walk = smoothstep(11.05, 11.12, abs(w.x)), t = w.div(0.4), check = abs(t.x.floor().add(t.y.floor()).mod(2)), seam = smoothstep(0.44, 0.5, max(abs(fract(t.x).sub(0.5)), abs(fract(t.y).sub(0.5)))).mul(smoothstep(26, 8, far));
  let road = mix(vec3(0.042, 0.044, 0.047), vec3(0.085, 0.083, 0.08), fine.b.mul(0.7).add(mid.g.mul(0.3))).mul(mid.a.mul(smoothstep(0.3, 0.7, big.g)).mul(-0.6).add(1));
  const paint = smoothstep(0.07, 0.05, abs(w.x)).mul(step(fract(w.y.div(6)), 0.4)).add(smoothstep(0.06, 0.04, abs(abs(w.x).sub(8.6)))); road = mix(road, vec3(0.4, 0.38, 0.33), paint.min(1).mul(smoothstep(0.35, 0.65, mid.g.add(fine.b.mul(0.3)))).mul(0.62));
  const pave = mix(vec3(0.16, 0.115, 0.1), vec3(0.19, 0.175, 0.15), check).mul(seam.mul(-0.4).add(1)).mul(fine.b.mul(0.4).add(0.8)), ripple = texture(noise, vec2(w.x.mul(0.05).add(mid.r.mul(0.04)), w.y.mul(0.9))).g, beach = mix(vec3(0.13, 0.115, 0.095), vec3(0.25, 0.225, 0.185), ripple.mul(0.6).add(fine.b.mul(0.4)));
  const silt = smoothstep(0.5, 0.72, big.r.mul(0.7).add(mid.r.mul(0.3)).add(smoothstep(2.5, 0, positionWorld.y).mul(0.16))), c = mix(mix(road, pave, walk), beach, max(sand, silt.mul(0.75)));
  const near = smoothstep(0.55, 0.05, positionWorld.y.sub(E.level)), pool = smoothstep(0.55, 0.62, mid.r.mul(0.6).add(big.g.mul(0.4))).mul(sand.mul(-0.7).add(1)), wet = max(pool, near);
  m.colorNode = c.mul(wet.mul(-0.5).add(1)); m.roughnessNode = mix(mix(F(0.72), F(0.9), sand), F(0.1), wet.mul(0.94)); const k = fine.rg.sub(0.5).mul(wet.mul(-0.92).add(1)).mul(smoothstep(40, 5, far)).mul(0.55); m.normalNode = transformNormalToView(normalize(normalWorldGeometry.add(vec3(k.x, 0, k.y))));
  const o = new THREE.Mesh(g, m); o.layers.set(1); return o;
}

export function makeSea(noise, scale) {
  const surface = (mirror) => {
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false }), w = positionWorld.xz, t = U.time, ray = positionWorld.sub(cameraPosition), far = max(length(ray), 0.1), e = ray.div(far), calm = E.calm.mul(0.6).add(0.4);
    const a = texture(noise, w.mul(0.047).add(vec2(t.mul(0.008), t.mul(0.005)))), b = texture(noise, w.mul(0.19).sub(vec2(t.mul(0.012), t.mul(-0.016)))), s = vec2(a.r.add(b.g).sub(1), a.g.add(b.r).sub(1)).mul(0.1).mul(calm), depth = E.level.sub(landNode(w)).add(a.r.sub(0.5).mul(0.05));
    let sky = night(max(e.y.negate().add(s.x.mul(0.5)), 0.01)); if (mirror) sky = mix(sky, min(mirror.sample(mirror.uvNode.add(s.mul(vec2(0.22, 0.55)).mul(smoothstep(0, 0.6, depth)))).rgb, 5), E.mirror);
    const f = F(1).sub(max(e.y.negate(), 0)).pow(3).mul(0.72).add(0.2), deep = mix(vec3(0.02, 0.034, 0.034), vec3(0.004, 0.011, 0.016), smoothstep(0.1, 2.4, depth)), foam = smoothstep(0.07, 0.01, abs(depth.sub(0.05).sub(b.r.mul(0.07)))).mul(smoothstep(0.4, 0.65, b.g)).mul(smoothstep(60, 10, far)), glint = smoothstep(0.66, 0.84, b.r.mul(0.5).add(a.g.mul(0.5))).mul(0.018);
    m.colorNode = mix(deep, sky, f).add(glint).add(vec3(0.1, 0.11, 0.11).mul(foam)); m.opacityNode = smoothstep(0, 0.04, depth).mul(mix(F(0.55), F(0.98), smoothstep(0, 1, depth).max(f))).max(foam.mul(0.5)).mul(smoothstep(-0.02, 0.01, depth)); return m;
  };
  const g = new THREE.PlaneGeometry(1800, 1800, 1, 1).rotateX(-Math.PI / 2).translate(0, 0, 300), far = new THREE.Mesh(g, surface(null)), mirror = reflector({ resolutionScale: scale, bounces: false }); mirror.target.rotateX(-Math.PI / 2); const near = new THREE.Mesh(g, surface(mirror));
  for (const o of [far, near]) { o.renderOrder = 2; o.frustumCulled = false; o.layers.set(1); } near.visible = false;
  // Without water near the eye the mirror sleeps: a hidden one is never drawn.
  return { far, near, mirror, set(level, k) { far.position.y = near.position.y = mirror.target.position.y = level; E.level.value = level; E.mirror.value = k; near.visible = k > 0.01; far.visible = !near.visible; } };
}
