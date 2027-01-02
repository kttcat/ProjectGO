// The sea, once you look down on it: how deep it is, the net of light on the
// street below, white water breathing along the foot of the walls, clouds going
// over, and every ring that something moving leaves behind. It lies a finger
// above the water that is already there, and only while the camera is up.
import * as THREE from 'three/webgpu';
import { attribute, clamp as limit, cos, exp, float, floor, fract, length, max, min, mix, positionGeometry, positionWorld, sin, smoothstep, step, texture, uniform, vec2, vec3 } from 'three/tsl';
import { CALM, TIER, clamp, smooth } from '../js/config.js';
import { E, landNode } from '../ebb/js/air.js';

const F = (v) => float(v), SIZE = 190, RINGS = TIER.name === 'lite' ? 28 : 64;

// How far the nearest wall is, as a texture: 0..8 m.
function walls(field) {
  const n = 512, k = field.N / n, px = new Uint8Array(n * n * 4); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const v = clamp(field.wall[Math.floor((j + 0.5) * k) * field.N + Math.floor((i + 0.5) * k)] / 8) * 255, q = (j * n + i) * 4; px[q] = px[q + 1] = px[q + 2] = v; px[q + 3] = 255; }
  const t = new THREE.DataTexture(px, n, n, THREE.RGBAFormat); t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
}

export function makeWater({ scene, noise, field }) {
  const k = uniform(0), sheet = walls(field), t = E.time, w = positionWorld.xz, depth = E.level.sub(landNode(w)), n = (s, a, b, v = w) => texture(noise, v.mul(s).add(vec2(t.mul(a), t.mul(b))));
  const slow = n(0.017, 0.004, 0.003), mid = n(0.07, -0.006, 0.005), warp = vec2(slow.r.add(mid.g).sub(1), slow.g.add(mid.r).sub(1)).mul(0.5);

  // The net of light: two sheets of fine lines sliding over each other, sharp
  // where it is shallow and gone where the light does not reach.
  const q = w.add(warp.mul(3.2)), a = texture(noise, q.mul(0.052).add(vec2(t.mul(0.008), t.mul(0.005)))).level(1).a, b = texture(noise, q.mul(0.081).sub(vec2(t.mul(0.007), t.mul(-0.009))).add(0.37)).level(1).a;
  const net = a.add(b).mul(0.34).add(a.mul(b).mul(1.1)).mul(smoothstep(0.04, 0.4, depth)).mul(smoothstep(2.3, 0.5, depth)).mul(mid.b.mul(0.2).add(0.8));
  // Depth you can read: over what you can wade it stays clear.
  const deep = smoothstep(0.5, 2.5, depth), cloud = smoothstep(0.46, 0.68, n(0.0062, 0.0021, 0.0009).r).mul(0.2).mul(E.calm.mul(0.5).add(0.5));
  // White water at the foot of the walls, in and out like something asleep.
  const wall = mix(F(8), texture(sheet, w.add(field.half).div(field.half * 2)).r.mul(8), step(max(w.x.abs(), w.y.abs()), field.half - 1)), breath = sin(t.mul(0.9).add(slow.r.mul(14))).mul(0.5).add(0.5);
  const lace = smoothstep(breath.mul(0.75).add(0.35), 0.05, wall.sub(0.25)).mul(smoothstep(0.34, 0.62, mid.g.mul(0.6).add(n(0.31, 0.01, 0.008).g.mul(0.5)))).mul(smoothstep(0.02, 0.16, depth));
  // The sun, in pieces.
  const cell = w.add(warp.mul(1.5)).div(0.85), die = texture(noise, floor(cell).mul(0.0137).add(0.21)).level(0).b, spot = fract(cell).sub(0.5), star = exp(spot.x.abs().mul(-34)).mul(exp(spot.y.abs().mul(-7))).add(exp(spot.y.abs().mul(-34)).mul(exp(spot.x.abs().mul(-7))));
  const glint = star.mul(step(0.9, die)).mul(max(sin(t.mul(1.6).add(die.mul(700))), 0).pow(9)).mul(smoothstep(0.5, 0.66, slow.g.mul(0.7).add(mid.r.mul(0.35)))).mul(smoothstep(0.05, 0.3, depth)).mul(E.calm);

  const ad = limit(deep.mul(0.66).add(cloud).add(0.06), 0, 0.84), al = limit(net.mul(0.62).add(lace.mul(0.75)).add(glint.mul(1.4)), 0, 1), alpha = max(ad, al).add(min(ad, al).mul(0.3)).clamp(0, 0.95);
  const light = vec3(0.98, 1, 0.84).mul(net.mul(0.72)).add(vec3(0.95, 0.99, 1).mul(lace.mul(0.78))).add(vec3(1.5, 1.3, 1).mul(glint.mul(1.5)));
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: true }); m.name = 'from above'; m.colorNode = mix(vec3(0.02, 0.3, 0.36), vec3(0.01, 0.09, 0.19), deep.mul(deep)).mul(ad).add(light).div(max(alpha, 0.02));
  const edge = smoothstep(SIZE / 2, SIZE / 2 - 30, length(positionGeometry.xz)); m.opacityNode = alpha.mul(k).mul(edge).mul(smoothstep(0, 0.06, depth));
  const o = new THREE.Mesh(new THREE.PlaneGeometry(SIZE, SIZE).rotateX(-Math.PI / 2), m); o.renderOrder = 2.5; o.layers.set(1); o.visible = false; o.frustumCulled = false; scene.add(o);

  // Rings. Two lines of them side by side make the wake; nobody draws the wake.
  const plane = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), g = new THREE.InstancedBufferGeometry(); g.index = plane.index; g.setAttribute('position', plane.attributes.position); g.instanceCount = 0;
  const A = new THREE.InstancedBufferAttribute(new Float32Array(RINGS * 4), 4), B = new THREE.InstancedBufferAttribute(new Float32Array(RINGS * 4), 4); for (const v of [A, B]) v.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aAt', A); g.setAttribute('aHow', B);
  const at = attribute('aAt', 'vec4'), how = attribute('aHow', 'vec4'), rm = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false }), p = positionGeometry.xz, r = length(p), age = how.x, rag = texture(noise, positionWorld.xz.mul(0.16)).g.sub(0.5).mul(0.16), thin = F(0.07).add(how.z), line = (c) => smoothstep(thin, 0, r.add(rag).sub(c).abs());
  rm.positionNode = vec3(p.x.mul(at.w).add(at.x), at.y, p.y.mul(at.w).add(at.z)); const crest = line(0.84).add(line(0.58).mul(0.45)), trough = line(0.72).mul(0.5);
  rm.colorNode = mix(vec3(0.05, 0.26, 0.34), vec3(0.94, 0.99, 1), smoothstep(-0.1, 0.2, crest.sub(trough))); rm.opacityNode = max(crest, trough).mul(how.y).mul(age.oneMinus()).mul(age.oneMinus()).mul(smoothstep(0, 0.12, age)).mul(smoothstep(0, 0.1, E.level.sub(landNode(positionWorld.xz)))).mul(k);
  const R = new THREE.Mesh(g, rm); R.renderOrder = 3.5; R.layers.set(1); R.frustumCulled = false; R.visible = false; scene.add(R);
  const list = []; // { x, z, from, to, t, life, strength, thick }

  return {
    ring(x, z, to, life, strength = 0.5, thick = 0, from = 0.2, later = 0) { if (list.length >= RINGS) list.shift(); list.push({ x, z, from, to, t: -later, life, strength, thick }); },
    clear() { list.length = 0; },
    update(dt, { level, x, z, view }) {
      k.value = smooth(0.25, 1, view); o.visible = R.visible = view > 0.25; o.position.set(x, level + 0.012, z); for (let i = list.length; i--;) if ((list[i].t += dt) >= list[i].life) list.splice(i, 1); if (!o.visible) return;
      list.forEach((q, i) => { const a = clamp(q.t / q.life), s = q.from + (q.to - q.from) * (1 - (1 - a) ** 1.7); A.setXYZW(i, q.x, level + 0.03, q.z, s); B.setXYZW(i, a, q.strength * (CALM ? 0.6 : 1), q.thick, 0); }); g.instanceCount = list.length; A.needsUpdate = B.needsUpdate = true; R.visible = list.length > 0;
    },
  };
}
