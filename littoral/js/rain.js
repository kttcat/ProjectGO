// Thin rain, one instanced quad per drop, wrapped in a box round the camera.
import * as THREE from 'three/webgpu';
import { attribute, cross, float, length, mod, normalize, positionGeometry, smoothstep, uv, vec3 } from 'three/tsl';
import { TIER, hash } from './config.js';
import { U } from './uniforms.js';
import { INSIDE } from './van.js';

export function makeRain() {
  const plane = new THREE.PlaneGeometry(1, 1), g = new THREE.InstancedBufferGeometry();
  g.index = plane.index; g.setAttribute('position', plane.attributes.position); g.setAttribute('uv', plane.attributes.uv);
  const r = new Float32Array(TIER.rain * 3).map((_, i) => hash(i, 55));
  g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(r, 3)); g.instanceCount = TIER.rain;
  const box = vec3(22, 9, 22), at = mod(attribute('aSeed', 'vec3').mul(box).add(U.rain), box).sub(box.mul(0.5));
  const dir = normalize(U.wind), side = normalize(cross(dir, normalize(at))), far = length(at);
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
  const near = smoothstep(2.4, 3.6, far); // none inside the cabin
  m.positionNode = at.add(dir.mul(positionGeometry.y.mul(0.42))).add(side.mul(positionGeometry.x.mul(float(0.004).add(far.mul(0.0009))))).mul(near);
  m.colorNode = U.cabin.mul(0.9).add(vec3(0.05, 0.045, 0.04));
  m.opacityNode = smoothstep(0.5, 0.1, uv().y.sub(0.5).abs()).mul(smoothstep(11, 6, far)).mul(0.34);
  const o = new THREE.Mesh(g, m);
  o.frustumCulled = false; o.renderOrder = 4; o.layers.set(INSIDE);
  return o;
}
