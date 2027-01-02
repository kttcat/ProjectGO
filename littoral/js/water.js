// The water at the camp, painted. A second planar mirror turns the camp
// upside down, and the surface lays it back down in brush marks: short dabs
// across the view, each one holding a single slightly wrong place to look.
// It costs a second render of the scene, so the mesh is only ever visible
// while the van is parked (an unseen mirror is never rendered), and it only
// sees what has been put on its own layer: brush marks forgive a lot.
import * as THREE from 'three/webgpu';
import { abs, cameraPosition, dot, exp2, float, floor, fract, log2, max, min, mix, positionWorld, reflector, smoothstep, texture, vec2, vec3 } from 'three/tsl';
import { CALM, TIER } from './config.js';
import { pearls } from './myth.js';
import { U } from './uniforms.js';
import { INSIDE } from './van.js';

export function makeWater(noise) {
  const mirror = reflector({ resolutionScale: TIER.name === 'lite' ? 0.35 : 0.6, bounces: false });
  mirror.target.rotateX(-Math.PI / 2);
  // A slow bend in the grid keeps the marks from lining up like floorboards.
  const w0 = positionWorld.xz.add(U.shift), w = w0.add(texture(noise, w0.mul(0.021)).rb.sub(0.5).mul(7)).add(texture(noise, w0.mul(0.083)).gr.sub(0.5).mul(1.6)), away = cameraPosition.sub(positionWorld), far = max(away.length(), 1), look = away.div(far);
  // Repainted a few times a second, like animation on twos.
  const beat = floor(U.time.mul(CALM ? 1 : 5));
  const dabs = (long, short, seed, k) => {
    const grow = exp2(floor(log2(far.div(9)).add(texture(noise, w.mul(0.031)).r.mul(0.9)).max(0))), g = vec2(w.x.div(grow.mul(short)), w.y.div(grow.mul(long)).add(seed)), row = floor(g.x), q = vec2(g.x, g.y.add(texture(noise, vec2(row.mul(0.0371), seed)).level(0).b.mul(7)).add(U.time.mul(0.05)));
    const id = floor(q), f = fract(q), r = texture(noise, id.mul(vec2(0.0717, 0.0391)).add(seed)).level(0), b = texture(noise, id.mul(vec2(0.0533, 0.0919)).add(beat.mul(0.0617)).add(seed)).level(0);
    const bristle = texture(noise, vec2(q.y.mul(0.11), q.x.mul(0.9)).add(r.r)).g, edge = smoothstep(0, 0.16, f.y).mul(smoothstep(1, 0.84, f.y)).mul(smoothstep(0, 0.2, f.x)).mul(smoothstep(1, 0.8, f.x));
    const shift = vec2(r.b.sub(0.5).mul(0.013), r.g.sub(0.5).mul(0.05).add(b.b.sub(0.5).mul(0.012))).mul(k);
    return { shift, mask: smoothstep(0.28, 0.62, edge.mul(bristle.mul(0.7).add(0.55))), tone: r.b, bristle };
  };
  const A = dabs(1.5, 0.3, 0.13, 1.25), B = dabs(0.62, 0.15, 0.57, 0.7), at = (s) => min(mirror.sample(mirror.uvNode.add(s)).rgb, 9);
  let c = mix(at(vec2(0, 0.004)), at(A.shift), A.mask); c = mix(c, at(B.shift), B.mask.mul(0.6));
  // Palette: fewer steps of light, more colour, shadows that go to ink.
  const lum = dot(c, vec3(0.2126, 0.7152, 0.0722)), steps = float(9), held = floor(lum.pow(0.45).mul(steps).add(A.tone.mul(0.9))).div(steps).pow(2.2);
  c = mix(vec3(lum), c, 1.34).max(0).mul(mix(float(1), held.add(0.004).div(lum.add(0.004)), 0.42));
  const loose = smoothstep(3, 22, far).mul(0.75).add(0.25); // close up the paint is thinner
  c = c.mul(A.tone.sub(0.5).mul(0.2).mul(loose).add(1)).add(vec3(0.012, 0.016, 0.045).mul(smoothstep(0.14, 0, lum)));
  c = c.add(c.mul(A.bristle.sub(B.bristle)).mul(loose.mul(0.26)));
  const f = float(1).sub(abs(look.y)).pow(4).mul(0.72).add(0.24), deep = vec3(0.006, 0.014, 0.022).add(U.sky.mul(0.05));
  const m = new THREE.MeshBasicNodeMaterial(); m.name = 'painted-water';
  m.colorNode = mix(deep, c, f).add(pearls(noise, w0.add(A.shift.mul(6)), far).mul(0.36));
  const o = new THREE.Mesh(new THREE.PlaneGeometry(640, 620).rotateX(-Math.PI / 2).translate(0, 0, 316), m);
  o.visible = false; o.layers.set(INSIDE); o.frustumCulled = false; o.renderOrder = -1;
  return { mesh: o, mirror };
}
