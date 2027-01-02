// What is drawn on and just above the ground: the marks that come before
// everything, the arc of a swing, the torch, the lights that fly off, and the
// boxes people left in the street.
import * as THREE from 'three/webgpu';
import { abs, atan, attribute, float, length, max, min, mix, positionGeometry, positionWorld, sin, smoothstep, step, texture, uniform, uv, vec2, vec3 } from 'three/tsl';
import { hash } from '../../js/config.js';
import { Mesher, block } from '../../js/geo.js';
import { U } from '../../js/uniforms.js';
import { Store } from './store.js';

const F = (v) => float(v), flat = () => new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), glowing = (o = {}) => new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide, ...o });
function instanced(src, n, names) { const g = new THREE.InstancedBufferGeometry(), A = {}; g.index = src.index; for (const a of ['position', 'uv']) g.setAttribute(a, src.attributes[a]); for (const k of names) { const a = A[k] = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, a); } g.instanceCount = 0; return [g, A]; }

// --- the marks --- a shape says what is coming, its filling says when.
export class Marks {
  constructor(scene, cap) {
    const [g, A] = instanced(flat(), cap, ['aAt', 'aHow']); this.g = g; this.A = A; const m = glowing(), at = attribute('aAt', 'vec4'), how = attribute('aHow', 'vec4'), p0 = positionGeometry, strip = step(0.5, how.w).mul(step(how.w, 1.5)), rain = step(1.5, how.w), half = how.x, len = how.y, k = how.z;
    // aAt: x y z yaw. aHow: half width or radius, length, filling 0..1, kind.
    const L = vec3(p0.x.mul(half.mul(2)), 0, mix(p0.z.mul(half.mul(2)), p0.z.add(0.5).mul(len), strip)), s = sin(at.w), c = at.w.cos(); m.positionNode = vec3(L.x.mul(c).add(L.z.mul(s)), 0, L.z.mul(c).sub(L.x.mul(s))).add(at.xyz);
    const q = vec2(p0.x.mul(2), p0.z.mul(-2)), r = length(q), w = F(0.09).div(half), ring = smoothstep(w.mul(2), 0, abs(r.sub(w.oneMinus()))), fill = smoothstep(k.add(0.02), k, r).mul(step(r, 1)), front = smoothstep(w.mul(2.4), 0, abs(r.sub(k))).mul(step(r, 1));
    const along = p0.z.add(0.5), side = abs(p0.x).mul(2), edge = smoothstep(w.mul(2), 0, abs(side.sub(w.oneMinus()))).add(smoothstep(F(0.2).div(len), 0, along)), run = smoothstep(k, k.sub(0.004), along), chev = smoothstep(0.42, 0.5, abs(along.mul(len).div(1.6).sub(side.mul(0.45)).sub(U.time.mul(1.6)).fract().sub(0.5)).oneMinus().sub(0.45)).mul(0.5), lead = smoothstep(F(0.35).div(len), 0, abs(along.sub(k)));
    const a = mix(ring.mul(0.95).add(fill.mul(0.26)).add(front.mul(0.6)).add(step(r, 1).mul(0.07)), edge.mul(0.9).add(run.mul(0.24)).add(chev.mul(0.3)).add(lead.mul(0.65)).add(0.06), strip), hot = mix(vec3(0.95, 0.13, 0.055), vec3(0.12, 0.42, 0.85), rain);
    m.colorNode = hot.mul(smoothstep(0.8, 1, k).mul(0.8).add(1)); m.opacityNode = min(a, 0.95).mul(smoothstep(0, 0.1, k)); const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.renderOrder = 4; o.layers.set(1); scene.add(o);
  }
  show(q, height) { const { aAt, aHow } = this.A; for (let i = 0; i < q.n; i++) { const k = Math.min(1, Math.max(0.02, 1 - q.t[i] / q.total[i])), x = q.x[i], z = q.z[i], far = q.kind[i] === 1 ? z + Math.cos(q.yaw[i]) * q.len[i] * 0.5 : z; aAt.array.set([x, height(x, q.kind[i] === 1 ? Math.min(z, far) : z - q.half[i] * 0.5) + 0.05, z, q.yaw[i]], i * 4); aHow.array.set([q.half[i], q.len[i], k, q.kind[i]], i * 4); } this.g.instanceCount = q.n; aAt.needsUpdate = aHow.needsUpdate = true; }
}

// --- your own --- the swing, the open umbrella's ring and the torch.
export function makeStrokes(scene, noise) {
  const add = (g, m, order = 5) => { const o = new THREE.Mesh(g, m); o.renderOrder = order; o.layers.set(1); o.visible = false; o.frustumCulled = false; scene.add(o); return o; }, light = { blending: THREE.AdditiveBlending };
  const sw = { k: uniform(0), half: uniform(1), dir: uniform(1), reach: uniform(3), hard: uniform(0) }, p = positionGeometry, r = length(p.xz), a = atan(p.x, p.z), m = glowing(light); { const t = a.div(sw.half).mul(sw.dir).mul(0.5).add(0.5), head = sw.k.mul(1.5), trail = smoothstep(head.sub(0.75), head, t).mul(step(t, head)).mul(step(0, t)).mul(step(t, 1)), g = r.div(sw.reach), band = smoothstep(0.3, 0.86, g).mul(smoothstep(1, 0.97, g)), thread = texture(noise, vec2(a.mul(0.06), g.mul(0.9))).g.mul(0.9).add(0.35); m.colorNode = mix(vec3(0.3, 0.5, 0.62), vec3(0.8, 0.42, 0.14), sw.hard).mul(thread).mul(band.mul(1.2).add(smoothstep(0.93, 0.965, g).mul(smoothstep(1, 0.975, g)).mul(1.1))); m.opacityNode = trail.mul(smoothstep(1, 0.6, sw.k)); }
  const ring = { k: uniform(0), reach: uniform(4.6) }, m2 = glowing(light); { const g = r.div(ring.reach), at = ring.k.oneMinus().pow(3).oneMinus(), petal = abs(a.div(Math.PI / 4).fract().sub(0.5)).mul(2); m2.colorNode = vec3(0.8, 0.45, 0.13).mul(smoothstep(0.1, 0, abs(g.sub(at))).mul(1.3).add(smoothstep(at, at.sub(0.6), g).mul(0.22)).add(smoothstep(0.93, 1, petal).mul(step(g, at)).mul(0.3))); m2.opacityNode = smoothstep(1, 0.45, ring.k).mul(step(g, 1.05)); }
  const torch = { on: uniform(0), len: uniform(12) }, m3 = glowing(light); { const q = uv(), along = q.y, side = abs(q.x.sub(0.5)).mul(2), w = along.mul(0.55).add(0.45), dust = texture(noise, positionWorld.xz.mul(0.16).add(U.time.mul(0.05))).r.mul(0.6).add(0.6); m3.colorNode = vec3(0.5, 0.42, 0.26).mul(smoothstep(w, w.mul(0.2), side)).mul(smoothstep(1, 0.55, along)).mul(dust).mul(0.85).add(vec3(0.7, 0.66, 0.5).mul(smoothstep(w.mul(0.16), 0, side)).mul(smoothstep(1, 0.2, along)).mul(0.5)); m3.opacityNode = torch.on.mul(smoothstep(0, 0.03, along)); }
  const disc = new THREE.PlaneGeometry(10, 10).rotateX(-Math.PI / 2), strip = new THREE.PlaneGeometry(1, 1).rotateX(Math.PI / 2).translate(0, 0, 0.5); return { swing: { o: add(disc, m), ...sw }, ring: { o: add(disc.clone(), m2), ...ring }, torch: { o: add(strip, m3), ...torch } };
}

// --- loose lights --- windows that have left somebody, splashes, and the
// pieces on the ground. Nothing here matters to the rules.
export class Lights {
  constructor(scene, cap = 320) {
    this.s = new Store(cap, ['x', 'y', 'z', 'vx', 'vy', 'vz', 't', 'life', 'size', 'r', 'g', 'b', 'fall', 'soft']); const [g, A] = instanced(new THREE.PlaneGeometry(1, 1), cap + 128, ['aAt', 'aLit']); this.g = g; this.A = A; this.cap = cap; const m = glowing({ blending: THREE.AdditiveBlending, side: THREE.FrontSide }), at = attribute('aAt', 'vec4'), lit = attribute('aLit', 'vec4'), p = positionGeometry;
    m.positionNode = at.xyz.add(U.camRight.mul(p.x.mul(at.w))).add(U.camUp.mul(p.y.mul(at.w))); const q = abs(uv().sub(0.5)).mul(2), pane = smoothstep(0.42, 0.34, max(q.x, q.y.mul(0.8))), halo = smoothstep(1, 0, length(q)).pow(2); m.colorNode = lit.rgb; m.opacityNode = mix(pane.mul(0.8).add(halo.mul(0.2)), halo.mul(0.7), lit.a); const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.renderOrder = 6; o.layers.set(1); scene.add(o); this.n = 0;
  }
  add(o) { if (this.s.n === this.cap) this.s.drop(0); this.s.add({ size: 0.16, life: 1, r: 1, g: 0.66, b: 0.3, ...o }); }
  // Everything that was lit inside, let go at once: up, and out to sea.
  free(x, y, z, n, tall = 1.8, wide = 0.4) { for (let i = 0; i < n; i++) { const k = this.n++, a = hash(k, 71) * 6.283, v = 0.5 + hash(k, 72) * 1.5, warm = hash(k, 74) < 0.68; this.add({ x: x + Math.sin(a) * wide * hash(k, 75), y: y + tall * hash(k, 73), z: z + Math.cos(a) * wide * hash(k, 76), vx: Math.sin(a) * v, vy: 0.8 + hash(k, 77) * 2, vz: Math.cos(a) * v + 0.5, life: 1.1 + hash(k, 78) * 1.5, size: 0.13 + hash(k, 79) * 0.1, fall: -0.5, ...(warm ? { r: 0.95, g: 0.46, b: 0.13 } : { r: 0.25, g: 0.58, b: 0.8 }) }); } }
  spray(x, y, z, dx, dz, n, c = { r: 0.85, g: 0.66, b: 0.4 }) { for (let i = 0; i < n; i++) { const k = this.n++, a = Math.atan2(dx, dz) + (hash(k, 81) - 0.5) * 1.5, v = 3 + hash(k, 82) * 7; this.add({ x, y: y + hash(k, 83) * 0.7, z, vx: Math.sin(a) * v, vy: 1 + hash(k, 84) * 3, vz: Math.cos(a) * v, life: 0.22 + hash(k, 85) * 0.26, size: 0.1 + hash(k, 86) * 0.08, fall: 9, ...c }); } }
  splash(x, y, z, n) { for (let i = 0; i < n; i++) { const k = this.n++, a = hash(k, 91) * 6.283, v = 0.8 + hash(k, 92) * 2.2; this.add({ x: x + Math.sin(a) * 0.3, y, z: z + Math.cos(a) * 0.3, vx: Math.sin(a) * v, vy: 2 + hash(k, 93) * 2.6, vz: Math.cos(a) * v, life: 0.5, size: 0.09, fall: 9, soft: 1, r: 0.35, g: 0.55, b: 0.65 }); } }
  update(dt, bits, height, time) {
    const s = this.s; for (let i = s.n; i--;) { if ((s.t[i] += dt) > s.life[i]) { s.drop(i); continue; } s.vy[i] -= s.fall[i] * dt; const q = Math.exp(-dt * 1.4); s.vx[i] *= q; s.vz[i] *= q; s.x[i] += s.vx[i] * dt; s.y[i] += s.vy[i] * dt; s.z[i] += s.vz[i] * dt; }
    const { aAt, aLit } = this.A; let j = 0; for (let i = 0; i < s.n; i++, j++) { const k = 1 - s.t[i] / s.life[i], f = Math.min(1, k * 2.4); aAt.array.set([s.x[i], s.y[i], s.z[i], s.size[i] * 2.3], j * 4); aLit.array.set([s.r[i] * f, s.g[i] * f, s.b[i] * f, s.soft[i]], j * 4); }
    for (let i = 0; i < bits.n; i++, j++) { const b = 0.34 + 0.08 * Math.sin(time * 3 + bits.seed[i] * 9), k = Math.min(1, bits.t[i] * 5); aAt.array.set([bits.x[i], height(bits.x[i], bits.z[i]) + b, bits.z[i], 0.62], j * 4); aLit.array.set([1.15 * k, 0.66 * k, 0.2 * k, 0.1], j * 4); } this.g.instanceCount = j; aAt.needsUpdate = aLit.needsUpdate = true;
  }
}

// --- what was left on the street --- crates and foam boxes, and what becomes
// of them. The planks fall by a few lines of arithmetic. The seam for Rapier
// is here and nowhere else: `smash` and `step` are all the page knows about,
// and nothing the rules decide depends on where a plank ends up.
export class Boxes {
  constructor(scene, mat, cap = 12, each = 7) {
    this.each = each; this.cap = cap; this.p = new Store(cap * each, ['x', 'y', 'z', 'vx', 'vy', 'vz', 'a', 'b', 'va', 'vb', 't', 'kind', 'w', 'h', 'd']); const unit = () => { const m = new Mesher(); block(m, 0, 0, 0, 1, 1, 1, [1, 1, 1]); m.t.fill(0); return m.build(); }; this.o = new THREE.InstancedMesh(unit(), mat, cap * 2 + cap * each); this.o.frustumCulled = false; this.o.layers.set(1); this.M = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.e = new THREE.Euler(); this.v = new THREE.Vector3(); this.s = new THREE.Vector3(); this.C = [new THREE.Color(0.34, 0.2, 0.1), new THREE.Color(0.5, 0.53, 0.52)]; scene.add(this.o); this.k = 0; for (let i = 0; i < this.o.count; i++) this.o.setColorAt(i, this.C[0]);
  }
  smash(x, y, z, vx, vz, kind) { for (let i = 0; i < this.each; i++) { const k = this.k++, a = hash(k, 51) * 6.283, v = 1 + hash(k, 52) * 3; if (this.p.n === this.p.cap) this.p.drop(0); this.p.add({ x: x + Math.sin(a) * 0.2, y: y + 0.15 + hash(k, 53) * 0.5, z: z + Math.cos(a) * 0.2, vx: vx * 5 + Math.sin(a) * v, vy: 2 + hash(k, 54) * 3.5, vz: vz * 5 + Math.cos(a) * v, a, b: hash(k, 55) * 6, va: (hash(k, 56) - 0.5) * 16, vb: (hash(k, 57) - 0.5) * 16, kind, w: 0.1 + hash(k, 58) * 0.14, h: 0.04 + kind * 0.07, d: 0.4 + hash(k, 59) * 0.32 }); } }
  put(i, x, y, z, a, b, w, h, d, kind) { this.e.set(b, a, 0); this.o.setMatrixAt(i, this.M.compose(this.v.set(x, y, z), this.q.setFromEuler(this.e), this.s.set(w, h, d))); this.o.setColorAt(i, this.C[kind]); }
  step(dt, boxes, height, level) {
    const p = this.p; for (let i = p.n; i--;) { p.t[i] += dt; if (p.t[i] > 14) { p.drop(i); continue; } const y = height(p.x[i], p.z[i]) + 0.04, wet = level >= y - 0.06; p.vy[i] -= 14 * dt; p.x[i] += p.vx[i] * dt; p.y[i] += p.vy[i] * dt; p.z[i] += p.vz[i] * dt; p.a[i] += p.va[i] * dt; p.b[i] += p.vb[i] * dt; if (p.y[i] < y) { p.y[i] = y; p.vy[i] = Math.abs(p.vy[i]) > 1.2 ? -p.vy[i] * 0.35 : 0; const k = Math.exp(-dt * (wet ? 3 : 9)); p.vx[i] *= k; p.vz[i] = p.vz[i] * k + (wet ? 0.5 * dt : 0); p.va[i] *= k; p.vb[i] *= k; if (!p.vy[i]) p.b[i] = Math.round(p.b[i] / Math.PI) * Math.PI; } }
    let n = 0; for (let i = 0; i < boxes.n; i++) { const k = boxes.kind[i], y = height(boxes.x[i], boxes.z[i]); this.put(n++, boxes.x[i], y + 0.24, boxes.z[i], boxes.yaw[i], 0, 0.74, 0.46, 0.54, k); this.put(n++, boxes.x[i] + 0.06, y + 0.66, boxes.z[i] - 0.04, boxes.yaw[i] + 0.4, 0, 0.66, 0.36, 0.5, k); } for (let i = 0; i < p.n; i++) this.put(n++, p.x[i], p.y[i], p.z[i], p.a[i], p.b[i], p.w[i], p.h[i], p.d[i], p.kind[i]); this.o.count = n; this.o.instanceMatrix.needsUpdate = true; if (this.o.instanceColor) this.o.instanceColor.needsUpdate = true;
  }
}
