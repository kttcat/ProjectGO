// The sea as it has to look from above: how deep it is must be readable at a
// glance, because it is the only life bar there is. Shallow is light, deep is
// dark, the edge is white, and where nobody can stand any more there is a
// second line of foam. Same land and same level as every other sea in here.
// And a way to look past the houses on this side.
import * as THREE from 'three/webgpu';
import { abs, cameraPosition, dot, float, length, max, mix, positionWorld, smoothstep, texture, uniform, vec2, vec3 } from 'three/tsl';
import { U } from '../../js/uniforms.js';
import { E, landNode } from '../../ebb/js/air.js';
import { MIND } from './config.js';

const F = (v) => float(v);
export function makeTide(noise) {
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false }), w = positionWorld.xz, t = U.time, calm = E.calm.mul(0.7).add(0.3), a = texture(noise, w.mul(0.055).add(vec2(t.mul(0.011), t.mul(-0.02)).mul(calm))), b = texture(noise, w.mul(0.17).add(vec2(t.mul(-0.017), t.mul(-0.031)).mul(calm))), fine = texture(noise, w.mul(0.43).add(vec2(t.mul(0.03), t.mul(-0.05)).mul(calm))).g;
  const depth = E.level.sub(landNode(w)).add(a.r.sub(0.5).mul(0.16)), far = smoothstep(0.05, 1.5, depth), net = smoothstep(0.1, 0, abs(a.g.add(b.r).sub(1)).sub(0.015)), c = mix(vec3(0.045, 0.15, 0.17), vec3(0.008, 0.035, 0.07), far).add(vec3(0.06, 0.12, 0.13).mul(net).mul(far.mul(-0.6).add(1)));
  const edge = smoothstep(0.03, 0.006, abs(depth.sub(0.03).sub(b.g.sub(0.5).mul(0.05)))).mul(smoothstep(0.3, 0.55, fine).mul(0.6).add(0.4)), last = smoothstep(0.03, 0.006, abs(depth.sub(MIND.wade).sub(b.g.sub(0.5).mul(0.05)))).mul(smoothstep(0.42, 0.62, fine));
  m.colorNode = c.add(vec3(0.42, 0.5, 0.5).mul(edge)).add(vec3(0.24, 0.36, 0.4).mul(last)); m.opacityNode = smoothstep(0, 0.05, depth).mul(mix(F(0.55), F(0.95), far)).max(edge.mul(0.9)).mul(smoothstep(-0.03, 0.01, depth));
  // A hand above its own level, so that the depth in here draws the edge and not the corners of the street.
  const o = new THREE.Mesh(new THREE.PlaneGeometry(900, 900).rotateX(-Math.PI / 2).translate(0, 0, 300), m); o.renderOrder = 2; o.frustumCulled = false; o.layers.set(1); return { o, set(level) { o.position.y = level + 0.09; E.level.value = level; E.mirror.value = 0; } };
}

// Whatever stands between the camera and you is left out, a little ragged.
export function cutaway(mats, noise) {
  const at = uniform(new THREE.Vector3()), w = positionWorld, d = at.sub(cameraPosition), t = dot(w.sub(cameraPosition), d).div(max(dot(d, d), 0.01)), off = length(w.sub(cameraPosition).sub(d.mul(t))), rag = texture(noise, w.xz.add(w.y).mul(0.21)).g.sub(0.5).mul(2.4);
  for (const m of mats) m.maskNode = off.add(rag).lessThan(18).and(t.lessThan(0.97)).and(w.y.greaterThan(at.y.add(2.6))).not(); return at;
}
