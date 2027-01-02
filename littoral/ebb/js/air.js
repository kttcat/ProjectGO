// One uniform set, one sky. Everything pale: the morning that does not move,
// and the evening it turns into once somebody sits down.
import * as THREE from 'three/webgpu';
import { cameraPosition, color, dot, exp, float, fog, length, max, mix, normalize, positionLocal, positionWorld, sin, smoothstep, step, texture, uniform, vec2, vec3 } from 'three/tsl';
import { LAND } from './config.js';

export const SUN = new THREE.Vector3(0.52, 0.3, 0.66).normalize();
export const E = {
  time: uniform(0).setName('eTime'), dusk: uniform(0).setName('eDusk'), level: uniform(-1.1).setName('eLevel'), mark: uniform(4.4).setName('eMark'),
  white: uniform(0).setName('eWhite'), soft: uniform(0.5).setName('eSoft'), aspect: uniform(1.6).setName('eAspect'), mirror: uniform(0).setName('eMirror'), green: uniform(0).setName('eGreen'),
  camp: uniform(0).setName('eCampLights'), fire: uniform(0).setName('eFire'), ride: uniform(0).setName('eRide'), calm: uniform(1).setName('eCalm'), clear: uniform(0).setName('eClear'), // 1: seen from above, the street shows through
};

// Colour of the air in a direction, without clouds: horizon, zenith, sun.
export function air(d) {
  const up = max(d.y, 0), toSun = max(dot(d, vec3(SUN.x, SUN.y, SUN.z)), 0);
  const low = mix(color(0xffd9c6), color(0xe08f8c), E.dusk), mid = mix(color(0xdfcfe6), color(0x8a6fa8), E.dusk), top = mix(color(0x8fc3e4), color(0x2d3768), E.dusk);
  const c = mix(mix(low, mid, smoothstep(0, 0.2, up)), top, smoothstep(0.14, 0.75, up));
  return c.add(color(0xffe2b0).mul(toSun.pow(7)).mul(mix(float(0.3), float(0.2), E.dusk))).mul(mix(float(1), float(0.62), E.dusk));
}

export function clouds(noise, d) {
  const q = vec2(d.x, d.z).div(d.y.add(0.16)), w = vec2(E.time.mul(0.0011), E.time.mul(0.0004));
  const a = texture(noise, q.mul(0.052).add(w)).r, b = texture(noise, q.mul(0.14).add(w.mul(1.7)).add(0.3)).g, c = texture(noise, q.mul(0.37).sub(w)).g;
  const n = a.mul(0.62).add(b.mul(0.27)).add(c.mul(0.11)), body = smoothstep(0.5, 0.66, n).mul(smoothstep(0.015, 0.13, d.y)), lit = smoothstep(0.5, 0.84, n);
  return { body, tint: mix(mix(color(0xfffaf2), color(0xf3a58f), E.dusk), mix(color(0xd9cfe4), color(0x6d5a8e), E.dusk), lit.mul(0.85)) };
}

export function makeSky(noise) {
  const m = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false, fog: false }), d = normalize(positionLocal), toSun = dot(d, vec3(SUN.x, SUN.y, SUN.z));
  let c = air(d); const k = clouds(noise, d);
  c = c.add(color(0xfff1d6).mul(smoothstep(0.9952, 0.9962, toSun)).mul(mix(float(0.9), float(0.3), E.dusk))); // a sun a little too large
  const cell = d.xz.div(d.y.add(0.35)).mul(46), pick = texture(noise, cell.floor().add(0.5).div(512)).level(0).b;
  c = c.add(vec3(0.9, 0.92, 1).mul(step(0.965, pick)).mul(smoothstep(0.24, 0.05, length(cell.fract().sub(0.5)))).mul(smoothstep(0.12, 0.5, d.y)).mul(smoothstep(0.55, 1, E.dusk)).mul(sin(E.time.mul(1.3).add(pick.mul(900))).mul(0.3).add(0.7)));
  c = mix(c, k.tint.mul(mix(float(1.02), float(0.8), E.dusk)), k.body.mul(0.92));
  m.colorNode = c; const o = new THREE.Mesh(new THREE.SphereGeometry(1500, 40, 24), m); o.frustumCulled = false; o.renderOrder = -10; return o;
}

export function makeFog() {
  const ray = positionWorld.sub(cameraPosition), far = length(ray), d = ray.div(max(far, 0.01)), low = exp(max(positionWorld.y.sub(2), 0).div(-26)).mul(0.65).add(0.35);
  return fog(air(normalize(vec3(d.x, max(d.y, 0).mul(0.5).add(0.02), d.z))), float(1).sub(exp(far.div(mix(float(430), float(520), E.dusk)).pow(1.5).mul(low).negate())));
}

// The ground, as the shaders know it. Same sines as config.js.
export function landNode(p) {
  let h = float(LAND.at).add(p.y.mul(LAND.fall)); for (const [a, kx, kz, o] of LAND.waves) h = h.add(sin(p.x.mul(kx).add(p.y.mul(kz)).add(o)).mul(a));
  return h.sub(smoothstep(LAND.wall[0], LAND.wall[1], p.y).mul(LAND.wall[2])).sub(smoothstep(LAND.flats[0], LAND.flats[1], p.x.abs()).mul(LAND.flats[2]));
}
