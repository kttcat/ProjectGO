// What the night puts over the street: rain, what the signs leave on the wet
// road, and the lamps. Every one you let go lights the lamp nearest to where
// they stood, and it stays on. Nothing in here matters to the rules.
import * as THREE from 'three/webgpu';
import { abs, attribute, cos, float, floor, fract, length, max, mix, mod, positionGeometry, positionWorld, sin, smoothstep, step, texture, uniform, uv, vec2, vec3 } from 'three/tsl';
import { CALM, TIER, clamp, hash, lerp, smooth } from '../../js/config.js';
import { U } from '../../js/uniforms.js';
import { E } from '../../ebb/js/air.js';
import { STREET, VIEW } from './config.js';
import { ground } from '../../ebb/js/config.js';

const F = (v) => float(v), LITE = TIER.name === 'lite', SIDE = 9.9;
const soft = (o = {}) => new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending, ...o });
function many(src, n, names) { const g = new THREE.InstancedBufferGeometry(), A = {}; g.index = src.index; for (const a of ['position', 'uv']) g.setAttribute(a, src.attributes[a]); for (const k of names) { const a = A[k] = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, a); } g.instanceCount = 0; return [g, A]; }

// The road while it rains. Light lies on it in strips that run towards you,
// whole in the puddles and in crumbs between them, and every drop leaves a ring.
function wetRoad(noise) {
  const X = 13.5, z0 = STREET.z[0] - 9, z1 = STREET.z[1] + 9, nx = 9, nz = 22, p = [], t = [], ix = []; for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) { const x = lerp(-X, X, i / nx), z = lerp(z0, z1, j / nz); p.push(x, ground(x, z) + 0.035, z); t.push(0, 0); if (i < nx && j < nz) { const q = j * (nx + 1) + i; ix.push(q, q + nx + 1, q + 1, q + 1, q + nx + 1, q + nx + 2); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(t, 2)); g.setIndex(ix);
  const m = soft(), w = positionWorld.xz, s = Math.sin(VIEW.yaw), c = Math.cos(VIEW.yaw), mid = texture(noise, w.div(9)), big = texture(noise, w.div(31)), fine = texture(noise, w.mul(0.37)).g, pool = smoothstep(0.47, 0.66, mid.r.mul(0.6).add(big.g.mul(0.4)));
  const a0 = w.x.mul(c).sub(w.y.mul(s)), b = w.x.mul(s).add(w.y.mul(c)), tear = texture(noise, vec2(a0.mul(0.06), b.mul(0.23).add(U.time.mul(0.03)))).rg, chop = texture(noise, vec2(a0.mul(0.11).add(0.4), b.mul(0.71).sub(U.time.mul(0.05)))).g, a = a0.add(tear.x.sub(0.5).mul(0.5)).add(chop.sub(0.5).mul(0.3)); // torn across, never along
  const strip = (wide, long, seed) => { const u = a.div(wide).add(seed), v = b.div(long).add(floor(u).mul(0.37)), die = texture(noise, vec2(floor(u).mul(0.0731), floor(v).mul(0.0517)).add(seed)).level(0).b, in_ = fract(u).sub(0.5).abs(), on = fract(v).sub(0.5).abs(), hue = mix(mix(vec3(1, 0.44, 0.13), vec3(1, 0.72, 0.36), step(0.3, die)), mix(vec3(0.12, 0.62, 0.74), vec3(0.95, 0.16, 0.24), step(0.84, die)), step(0.64, die)); return hue.mul(smoothstep(0.34, 0.02, in_)).mul(smoothstep(0.5, 0.1, on)).mul(smoothstep(0.1, 0.5, fract(die.mul(17)))); };
  const signs = strip(1.9, 17, 0.13).add(strip(0.75, 11, 0.71).mul(0.5)).mul(smoothstep(0.25, 0.75, tear.y.mul(0.5).add(chop.mul(0.5))).mul(0.9).add(0.25)).mul(0.4), by = smoothstep(1, 8, w.x.abs()).mul(0.75).add(0.25);
  const ring = (size, seed) => { const q = w.div(size).add(seed), id = floor(q), d1 = texture(noise, id.mul(0.0173).add(seed)).level(0), at = d1.rg.sub(0.5).mul(0.5), age = fract(U.time.mul(d1.b.mul(0.5).add(0.75)).add(d1.b.mul(37))), r = length(fract(q).sub(0.5).sub(at)); return smoothstep(0.035, 0, abs(r.sub(age.mul(0.3)))).mul(age.oneMinus().pow(1.6)); };
  const rings = ring(0.62, 0.31).add(ring(0.95, 0.77)).mul(E.calm.mul(0.6).add(0.4)), dry = smoothstep(0.02, -0.04, E.level.sub(positionWorld.y)), end = smoothstep(z0, z0 + 6, w.y).mul(smoothstep(z1, z1 - 6, w.y));
  m.colorNode = signs.mul(by).mul(pool.mul(0.85).add(fine.mul(0.2)).add(0.05)).add(vec3(0.3, 0.42, 0.5).mul(rings).mul(pool.mul(0.42).add(0.1))); m.opacityNode = dry.mul(end); const o = new THREE.Mesh(g, m); o.renderOrder = 1; o.layers.set(1); o.frustumCulled = false; return o;
}

// Rain from above is short lines that lean the same way.
function makeRain() {
  const n = LITE ? 240 : 620, [g, { aSeed }] = many(new THREE.PlaneGeometry(1, 1), n, ['aSeed']); for (let i = 0; i < n; i++) aSeed.setXYZW(i, hash(i, 21), hash(i, 22), hash(i, 23), 0.7 + hash(i, 24) * 0.6); g.instanceCount = n;
  const m = soft({ side: THREE.DoubleSide }), at = uniform(new THREE.Vector3()), hush = uniform(0), seed = attribute('aSeed', 'vec4'), box = vec3(34, 15, 34), v = new THREE.Vector3(1.7, -15, 0.9), dir = vec3(v.x, v.y, v.z), pos = mod(seed.xyz.mul(box).add(dir.mul(U.time).mul(seed.w)).sub(at), box).sub(box.mul(0.5)), p = positionGeometry, d = v.clone().normalize();
  // An open umbrella pushes it out of the way.
  const out = smoothstep(6.5, 0, length(pos.xz)).mul(hush); m.positionNode = pos.add(vec3(pos.x, 0, pos.z).mul(out.mul(0.9))).add(at).add(vec3(0, 6, 0)).add(vec3(d.x, d.y, d.z).mul(p.y.mul(0.95))).add(U.camRight.mul(p.x.mul(0.017)));
  m.colorNode = vec3(0.36, 0.48, 0.58); m.opacityNode = smoothstep(0.5, 0, uv().y.sub(0.5).abs()).mul(seed.w.mul(0.3)).mul(smoothstep(17, 11, length(pos.xz))).mul(out.oneMinus()); const o = new THREE.Mesh(g, m); o.renderOrder = 7; o.layers.set(1); o.frustumCulled = false; return { o, at, hush };
}

// --- the lamps --- one for everybody who was on this street.
export class Street {
  constructor(scene, noise) {
    this.wet = wetRoad(noise); this.rain = makeRain(); scene.add(this.wet, this.rain.o); this.of = []; const step_ = 2.35;
    for (let z = STREET.z[0] + 2.4, i = 0; z < STREET.z[1] - 1; z += step_, i++) for (const s of [1, -1]) this.of.push({ x: s * SIDE, z: z + (s > 0 ? 0 : step_ / 2), y: ground(s * SIDE, z), from: null, t: -1, warm: hash(i, s + 31) < 0.8 });
    const N = this.of.length, [g, A] = many(new THREE.PlaneGeometry(1, 1), N * 3, ['aAt', 'aLit']); this.g = g; this.A = A; const m = soft({ side: THREE.DoubleSide }), at = attribute('aAt', 'vec4'), lit = attribute('aLit', 'vec4'), p = positionGeometry, flat = step(0.5, lit.w), r = length(uv().sub(0.5)).mul(2);
    // w of aLit: 0 the bulb, facing you; 1 its light on the ground, drawn out towards you.
    const s = Math.sin(VIEW.yaw), c = Math.cos(VIEW.yaw), L = vec3(p.x.mul(c).add(p.y.mul(1.5 * s)), 0, p.y.mul(1.5 * c).sub(p.x.mul(s))).mul(at.w); m.positionNode = at.xyz.add(mix(U.camRight.mul(p.x).add(U.camUp.mul(p.y)).mul(at.w), L, flat));
    const pools = texture(noise, positionWorld.xz.div(9)).r.mul(0.6).add(texture(noise, positionWorld.xz.div(31)).g.mul(0.4)), gloss = smoothstep(0.5, 0.62, pools).mul(0.75).add(0.5); m.colorNode = lit.rgb.mul(mix(smoothstep(0.34, 0.2, r).mul(2.4).add(smoothstep(1, 0, r).pow(3).mul(0.7)), smoothstep(1, 0, r).pow(2).mul(gloss), flat)); m.opacityNode = float(1);
    const o = new THREE.Mesh(g, m); o.renderOrder = 5; o.layers.set(1); o.frustumCulled = false; scene.add(o); this.on = 0;
  }
  clear() { for (const l of this.of) { l.from = null; l.t = -1; } this.on = 0; }
  // Somebody has gone from here: their light goes to the nearest lamp that is out.
  send(x, y, z) { let best = null, m = Infinity; for (const l of this.of) if (!l.from) { const d = Math.hypot(l.x - x, l.z - z); if (d < m) { m = d; best = l; } } if (!best) return; best.from = [x, y + 1, z]; best.t = -0.35 - Math.min(0.9, m * 0.05); best.len = -best.t; }
  // look: what the camera looks at. hush: 0..1, an umbrella that has just opened. ring(n): one more is on.
  update(dt, look, level, hush, ring) {
    this.rain.at.value.copy(look); this.rain.hush.value = hush; const { aAt, aLit } = this.A; let j = 0; const put = (x, y, z, s, c, k, f) => { aAt.setXYZW(j, x, y, z, s); aLit.setXYZW(j++, c[0] * k, c[1] * k, c[2] * k, f); };
    for (const l of this.of) { if (!l.from) continue; const was = l.t; l.t += dt; const c = l.warm ? [1, 0.47, 0.14] : [0.24, 0.7, 0.86], y = l.y + 3.1; if (l.t < 0) { const k = smooth(0, 1, 1 + l.t / l.len); put(lerp(l.from[0], l.x, k), lerp(l.from[1], y, k) + Math.sin(k * Math.PI) * 2.2, lerp(l.from[2], l.z, k), 0.9, c, 0.9, 0); continue; }
      if (was < 0) { this.on++; ring?.(this.on); } const k = (CALM ? 1 : l.t < 0.5 ? 0.35 + 0.65 * Math.abs(Math.sin(l.t * 31)) * (0.4 + l.t) : 1) * (1 + 0.9 * Math.exp(-l.t * 3)), g = Math.max(l.y, level) + 0.06; put(l.x, y, l.z, 1, c, 0.85 * k, 0); put(l.x * 0.88, g, l.z, 9.5, c, 0.24 * k, 1); }
    this.g.instanceCount = j; aAt.needsUpdate = aLit.needsUpdate = true;
  }
}
