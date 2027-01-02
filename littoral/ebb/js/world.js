// What moves: the water, what grows, halos, balloons, paper planes, spray.
import * as THREE from 'three/webgpu';
import { abs, attribute, cameraPosition, exp, float, length, max, min, mix, normalize, positionGeometry, positionWorld, reflector, smoothstep, texture, vec2, vec3 } from 'three/tsl';
import { hash, lerp } from '../../js/config.js';
import { Mesher, bar } from '../../js/geo.js';
import { E, air, clouds, landNode } from './air.js';
import { rgb } from './build.js';
import { scatter } from './city.js';
import { ground } from './config.js';

// The sea. It works out how deep it is from the lie of the land, so its edge
// follows the streets by itself. Near the water it holds a real mirror, and
// from the hill only the sky: two meshes, one of them asleep.
export function makeSea(noise, scale) {
  const surface = (mirror) => {
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: true }), w = positionWorld.xz, t = E.time, eye = positionWorld.sub(cameraPosition), far = max(length(eye), 0.1), e = eye.div(far);
    const n1 = texture(noise, w.mul(0.031).add(vec2(t.mul(0.006), t.mul(0.004)))), n2 = texture(noise, w.mul(0.113).sub(vec2(t.mul(0.009), t.mul(-0.007)))), slope = vec2(n1.r.add(n2.g).sub(1), n1.g.add(n2.r).sub(1)).mul(0.085).mul(E.calm.mul(0.5).add(0.5));
    const depth = E.level.sub(landNode(w)).add(n1.r.sub(0.5).mul(0.06)), look = normalize(vec3(e.x.add(slope.x), max(e.y.negate(), 0.02), e.z.add(slope.y))), K = clouds(noise, look); let sky = mix(air(look), K.tint, K.body.mul(0.9));
    if (mirror) sky = mix(sky, min(mirror.sample(mirror.uvNode.add(slope.mul(0.34).mul(smoothstep(0, 1, depth)))).rgb, 4), E.mirror);
    const fres = float(1).sub(max(e.y.negate(), 0)).pow(4).mul(0.72).add(0.2), body = mix(mix(vec3(0.44, 0.66, 0.64), vec3(0.17, 0.43, 0.5), smoothstep(0.2, 2.6, depth)), vec3(0.16, 0.19, 0.36), E.dusk.mul(0.75));
    const foam = smoothstep(0.1, 0.03, abs(depth.sub(0.07).sub(n2.r.mul(0.09)))).mul(smoothstep(0.42, 0.62, n2.g)).mul(smoothstep(160, 40, far)), lane = smoothstep(0.62, 0.78, n2.r.mul(0.5).add(n1.g.mul(0.5))).mul(0.06);
    m.colorNode = mix(body, sky, fres.mul(E.clear.mul(-0.6).add(1))).mul(mix(vec3(1), vec3(0.42, 0.82, 0.86), E.clear)).add(lane.mul(E.clear.oneMinus())).add(vec3(0.5).mul(foam)); m.opacityNode = smoothstep(0, 0.05, depth).mul(mix(float(0.42), float(0.97), smoothstep(0, 1.3, depth).max(fres.mul(0.9)))).mul(mix(smoothstep(2.4, 0.3, depth).mul(0.5), smoothstep(4.0, 0.4, depth).mul(0.8), E.clear).mul(E.clear).mul(-1).add(1)).max(foam.mul(0.8)).mul(smoothstep(-0.03, 0, depth)); return m;
  };
  const geo = new THREE.PlaneGeometry(4000, 4000).rotateX(-Math.PI / 2), far = new THREE.Mesh(geo, surface(null)); let near = null, mirror = null;
  if (scale) { mirror = reflector({ resolutionScale: scale, bounces: false }); mirror.target.rotateX(-Math.PI / 2); near = new THREE.Mesh(geo, surface(mirror)); near.visible = false; near.layers.set(1); }
  for (const o of [far, near]) if (o) { o.renderOrder = 2; o.frustumCulled = false; } far.layers.set(1);
  return { far, near, mirror, set(level, k) { for (const o of [far, near, mirror?.target]) if (o) o.position.y = level; E.mirror.value = near ? k : 0; const on = !!near && k > 0.01; far.visible = !on; if (near) near.visible = on; } };
}

const blob = (r, k, seed) => { const g = new THREE.IcosahedronGeometry(r, k), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const q = 0.78 + 0.44 * hash(Math.round(p.getX(i) * 40) * 73 + Math.round(p.getY(i) * 40) * 31 + Math.round(p.getZ(i) * 40), seed); p.setXYZ(i, p.getX(i) * q, p.getY(i) * q, p.getZ(i) * q); } g.computeVertexNormals(); return g; };
function clump(list, trunk) { // [x, y, z, r, colour, squash][] -> one geometry
  const m = new Mesher(); trunk?.(m); for (const [x, y, z, r, c, k = 0.8] of list) { const g = blob(r, 1, Math.round(x * 91 + y * 7) + 5), p = g.attributes.position, n = g.attributes.normal, b = m.p.length / 3; for (let i = 0; i < p.count; i++) { const nx = p.getX(i) / r, ny = p.getY(i) / r, nz = p.getZ(i) / r, s = 0.78 + 0.3 * ny; m.p.push(x + p.getX(i), y + p.getY(i) * k, z + p.getZ(i)); m.n.push(lerp(n.getX(i), nx, 0.6), lerp(n.getY(i), ny, 0.6), lerp(n.getZ(i), nz, 0.6)); m.t.push(0, 0); m.c.push(c[0] * s, c[1] * s, c[2] * s); m.i.push(b + i); } } return m.build();
}
export function grow(city, field, mat, lite) {
  const G = [rgb(0x8fae6a), rgb(0xa8bd76), rgb(0x769a66)], BLOOM = rgb(0xf0b7c4), out = [], free = (x, z, r) => !city.data.sites.some((s) => Math.hypot(s[1] - x, s[2] - z) < 11 + r) && !(Math.abs(x) < 9 && z > -210 && z < -84);
  const put = (geo, list, scale, shadow = true) => { const o = new THREE.InstancedMesh(geo, mat, list.length), M = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0); list.forEach(([x, z, r, , , y], i) => { const s = scale(r); M.compose(new THREE.Vector3(x, (y ?? ground(x, z)) - 0.06, z), q.setFromAxisAngle(up, r * 40), new THREE.Vector3(s, s * (0.85 + hash(i, 5) * 0.4), s)); o.setMatrixAt(i, M); const k = 0.86 + hash(i, 6) * 0.3; o.setColorAt(i, new THREE.Color(k, k * (0.96 + hash(i, 7) * 0.1), k * 0.95)); }); o.castShadow = o.receiveShadow = shadow; o.frustumCulled = false; out.push(o); return o; };
  const tree = clump([[0, 4.6, 0, 1.9, G[0]], [1.2, 3.9, 0.5, 1.35, G[1]], [-1.1, 4.0, -0.4, 1.4, G[2]], [0.2, 5.7, -0.3, 1.2, G[1]]], (m) => { bar(m, [0, -0.3, 0], [0.12, 3.4, 0.05], 0.26, rgb(0x94806f)); bar(m, [0.1, 2.5, 0], [1.1, 3.6, 0.4], 0.12, rgb(0x94806f)); });
  const pink = clump([[0, 3.9, 0, 1.7, BLOOM, 0.72], [1.3, 3.4, 0.2, 1.2, rgb(0xf7cfd6), 0.7], [-1.2, 3.5, 0.3, 1.25, BLOOM, 0.7]], (m) => { bar(m, [0, -0.3, 0], [-0.1, 2.9, 0], 0.2, rgb(0x8a7468)); });
  const bush = clump([[0, 0.4, 0, 0.75, G[0]], [0.6, 0.3, 0.25, 0.5, G[1]], [-0.45, 0.28, 0.4, 0.5, G[2]]]), tuft = new Mesher(); for (let k = 0; k < 7; k++) { const a = k * 2.4, c = Math.cos(a), s = Math.sin(a), h = 0.34 + hash(k, 3) * 0.4, o = 0.1 + hash(k, 4) * 0.14; tuft.quad([c * 0.05 - s * 0.03, 0, s * 0.05 + c * 0.03], [c * 0.05 + s * 0.03, 0, s * 0.05 - c * 0.03], [c * o + 0.002, h, s * o], [c * o, h, s * o], k % 3 ? G[1] : rgb(0xd6c98c)); }
  const dry = (x, z) => ground(x, z) > 2.6; // nothing with roots grows below
  put(tree, scatter(field, lite ? 60 : 110, 200, (r, w, x, z) => r > 1.6 && w > 2.6 && dry(x, z) && free(x, z, 2)), (r) => 0.75 + r * 0.7); put(pink, scatter(field, lite ? 20 : 34, 210, (r, w, x, z) => r > 1.2 && w > 2.4 && dry(x, z) && free(x, z, 2)), (r) => 0.8 + r * 0.5);
  const roofs = city.houses.filter((b) => b.d === 0 || b.d === 2).filter((b) => hash(b.i, 220) < 0.2).map((b) => [b.x, b.z, hash(b.i, 221), 0, 0, b.lo + b.h]).filter((b, i) => !(hash(i, 222) < (lite ? 0.5 : 0))); put(bush, [...scatter(field, lite ? 160 : 340, 230, (r, w, x, z) => r > 0.5 && w > 0.5 && ground(x, z) > 1.4 && free(x, z, 0)), ...roofs], (r) => 0.5 + r * 1.1);
  put(tuft.build(), scatter(field, lite ? 500 : 1500, 240, (r, w, x, z) => r > -0.5 && w > 0.2 && ground(x, z) > 2 && free(x, z, 0)), (r) => 0.6 + r * 0.9, false); return out;
}

// Still halos. Kind 0 always, 1 with the camp's lights, 2 with the fire.
export function makeGlows(list, right, up) {
  const g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(2, 2), n = list.length; g.index = q.index; g.setAttribute('position', q.attributes.position); g.setAttribute('aAt', new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap((v) => v.slice(0, 4))), 4)); g.setAttribute('aTint', new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap((v) => v.slice(4, 8))), 4)); g.instanceCount = n;
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }), at = attribute('aAt', 'vec4'), tint = attribute('aTint', 'vec4'), pull = cameraPosition.sub(at.xyz), far = length(pull), r = length(positionGeometry.xy);
  const k = mix(mix(float(1), E.camp, smoothstep(0.5, 0.9, tint.w)), E.fire, smoothstep(1.5, 1.9, tint.w)); m.positionNode = at.xyz.add(pull.div(max(far, 0.1)).mul(0.5)).add(right.mul(positionGeometry.x.mul(at.w))).add(up.mul(positionGeometry.y.mul(at.w)));
  m.colorNode = tint.rgb.mul(exp(r.mul(-4.2)).mul(0.9).add(exp(r.mul(-1.8)).mul(0.12))).mul(smoothstep(1, 0.5, r)).mul(k).mul(mix(float(0.55), float(1.5), E.dusk)).mul(smoothstep(330, 120, far)); const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.renderOrder = 4; o.layers.set(1); return o;
}

// One balloon over every room that still has something in it. It can be seen
// from the other end of town, and it comes along with what it was tied to.
export const SKIN = [0xe8564a, 0xf5c04a, 0x7fc4e8, 0xf09a78, 0xf2a3bd, 0xfff2e0, 0x9a8fd6, 0x6fc2a4].map((h) => new THREE.Color(h));
export class Balloons {
  constructor(scene, n) {
    const g = new THREE.SphereGeometry(1, 20, 14), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i), k = y < 0 ? 1 - 0.2 * y * y : 1; p.setXYZ(i, p.getX(i) * k, y * (y < 0 ? 1.28 : 1.06), p.getZ(i) * k); } g.computeVertexNormals();
    const mat = new THREE.MeshLambertNodeMaterial(); mat.emissiveNode = vec3(0.1); this.mesh = new THREE.InstancedMesh(g, mat, n); this.mesh.frustumCulled = false; scene.add(this.mesh);
    this.n = n; this.seg = 7; this.pos = new Float32Array(n * this.seg * 6); const l = new THREE.BufferGeometry(); this.attr = new THREE.BufferAttribute(this.pos, 3); this.attr.setUsage(THREE.DynamicDrawUsage); l.setAttribute('position', this.attr); const lm = new THREE.LineBasicNodeMaterial({ color: 0xfff6ea, transparent: true, opacity: 0.85 }); this.line = new THREE.LineSegments(l, lm); this.line.frustumCulled = false; this.line.layers.set(1); scene.add(this.line);
    this.at = Array.from({ length: n }, (_, i) => { this.mesh.setColorAt(i, SKIN[i % SKIN.length]); return { p: new THREE.Vector3(), v: new THREE.Vector3(), tie: new THREE.Vector3(), len: 30, r: 1.7, free: false, gone: false }; }); this.M = new THREE.Matrix4(); this.Q = new THREE.Quaternion(); this.S = new THREE.Vector3(); this.X = new THREE.Euler();
  }
  hold(i, x, y, z, len, r, snap) { const b = this.at[i]; b.tie.set(x, y, z); b.len = len; b.r = r; b.free = b.gone = false; if (snap) { b.p.set(x, y + len, z); b.v.set(0, 0, 0); b.size = r; } }
  free(i) { this.at[i].free = true; }
  update(dt, time) {
    this.at.forEach((b, i) => {
      b.size = lerp(b.size ?? b.r, b.r, 1 - Math.exp(-dt * 2)); const wx = Math.sin(time * 0.5 + i * 2) * 0.5 + 0.3, wz = Math.cos(time * 0.37 + i) * 0.4;
      for (let left = Math.min(dt, 0.1); left > 1e-5; left -= 1 / 60) { const h = Math.min(left, 1 / 60); b.v.x += (wx - b.v.x * 1.5) * h; b.v.y += (b.free ? 2.4 - b.v.y * 0.7 : 7 - b.v.y * 1.5) * h; b.v.z += (wz - b.v.z * 1.5) * h; b.p.addScaledVector(b.v, h); if (!b.free) { const dx = b.p.x - b.tie.x, dy = b.p.y - b.tie.y, dz = b.p.z - b.tie.z, l = Math.hypot(dx, dy, dz) || 1; if (l > b.len) { const k = b.len / l, ox = b.p.x, oy = b.p.y, oz = b.p.z; b.p.set(b.tie.x + dx * k, b.tie.y + dy * k, b.tie.z + dz * k); b.v.x += (b.p.x - ox) / h * 0.5; b.v.y += (b.p.y - oy) / h * 0.5; b.v.z += (b.p.z - oz) / h * 0.5; b.v.clampLength(0, 30); } } }
      if (b.free && b.p.y > 260) b.gone = true; const s = b.gone ? 0 : b.size; this.X.set((b.p.z - b.tie.z) / b.len * (b.free ? 0 : 0.9), 0, -(b.p.x - b.tie.x) / b.len * (b.free ? 0 : 0.9)); this.M.compose(b.p, this.Q.setFromEuler(this.X), this.S.set(s, s, s)); this.mesh.setMatrixAt(i, this.M);
      const a = [b.p.x, b.p.y - s * 1.26, b.p.z], e = b.free ? [b.p.x + 0.3, b.p.y - s - 5, b.p.z] : [b.tie.x, b.tie.y, b.tie.z], o = i * this.seg * 6; for (let k = 0; k < this.seg; k++) for (let j = 0; j < 2; j++) { const t = (k + j) / this.seg, sag = Math.sin(t * Math.PI) * 0.06 * b.len * 0.3; this.pos.set(b.gone ? [0, -99, 0] : [lerp(a[0], e[0], t) + sag * 0.4, lerp(a[1], e[1], t) - sag, lerp(a[2], e[2], t)], o + (k * 2 + j) * 3); }
    }); this.mesh.instanceMatrix.needsUpdate = true; this.attr.needsUpdate = true;
  }
}

// Paper planes, always on their way somewhere down the avenue.
export function makePlanes(mat) { const m = new Mesher(), W = rgb(0xfffaf0), D = rgb(0xdfe3ee); m.quad([0, 0, 0.9], [0, 0, 0.9], [0, 0, -0.7], [0.62, 0.1, -0.7], W); m.quad([0, 0, 0.9], [-0.62, 0.1, -0.7], [0, 0, -0.7], [0, 0, -0.7], W); m.quad([0, 0, 0.9], [0, -0.26, -0.7], [0, 0, -0.7], [0, 0, -0.7], D); const N = 16, o = new THREE.InstancedMesh(m.build(), mat, N), M = new THREE.Matrix4(), e = new THREE.Euler(), q = new THREE.Quaternion(), one = new THREE.Vector3(), at = new THREE.Vector3(); o.frustumCulled = false; return { o, update(time) { for (let i = 0; i < N; i++) { const L = 760, r = (k) => hash(i, 300 + k), z = ((r(0) * L + time * (5 + r(1) * 3)) % L) - L / 2, w = time * (0.3 + r(2) * 0.3) + i * 2, x = (r(3) - 0.5) * 60 + Math.sin(w) * 9; e.set(Math.sin(w * 1.7) * 0.12, Math.cos(w) * 0.5, -Math.cos(w) * 0.5); M.compose(at.set(x, 20 + r(4) * 22 + Math.sin(w * 1.3) * 2 - z * 0.02, z), q.setFromEuler(e), one.setScalar(1.1)); o.setMatrixAt(i, M); } o.instanceMatrix.needsUpdate = true; } }; }

// Water thrown up by the wheels, dust when there is none.
export class Spray {
  constructor(scene, right, up) { const N = this.N = 40, g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(2, 2); g.index = q.index; g.setAttribute('position', q.attributes.position); this.a = new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4); this.b = new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4); for (const v of [this.a, this.b]) v.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aAt', this.a); g.setAttribute('aTint', this.b); g.instanceCount = N; const at = attribute('aAt', 'vec4'), c = attribute('aTint', 'vec4'), m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false }); m.positionNode = at.xyz.add(right.mul(positionGeometry.x.mul(at.w))).add(up.mul(positionGeometry.y.mul(at.w))); m.colorNode = c.rgb; m.opacityNode = smoothstep(1, 0.1, length(positionGeometry.xy)).mul(c.w); const o = this.mesh = new THREE.Mesh(g, m); o.frustumCulled = false; o.renderOrder = 3; o.layers.set(1); scene.add(o); this.p = Array.from({ length: N }, () => ({ life: 0 })); this.i = 0; this.t = 0; }
  update(dt, b) { const sp = Math.abs(b.v), wet = b.depth > 0.03 && !b.deck, rate = sp > 3 ? (wet ? sp * 2.4 : b.rough > 0.3 ? sp * 0.9 : 0) : 0; this.t += rate * dt; while (this.t > 1) { this.t--; const q = this.p[this.i = (this.i + 1) % this.N], r = () => Math.random() - 0.5, bx = Math.sin(b.yaw), bz = Math.cos(b.yaw), s = Math.sign(r()); Object.assign(q, { x: b.x - bx * 0.5 + bz * s * 0.16, y: Math.max(b.y, wet ? b.y + b.depth : b.y) + 0.05, z: b.z - bz * 0.5 - bx * s * 0.16, vx: b.v * bx * 0.3 + bz * s * (wet ? 1.6 : 0.4) + r(), vy: (wet ? 1.6 : 0.5) + Math.random() * (wet ? sp * 0.13 : 0.4), vz: b.v * bz * 0.3 - bx * s * (wet ? 1.6 : 0.4) + r(), life: 1, wet, s: wet ? 0.16 : 0.3 }); }
    this.p.forEach((q, i) => { if (q.life > 0) { q.life -= dt * (q.wet ? 1.7 : 1.1); q.vy -= (q.wet ? 7 : 0.2) * dt; q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt; q.s += dt * (q.wet ? 0.35 : 1.3); } const k = Math.max(0, q.life); this.a.setXYZW(i, q.x ?? 0, k ? q.y : -99, q.z ?? 0, q.s ?? 0); this.b.setXYZW(i, ...(q.wet ? [0.93, 0.96, 0.98] : [0.8, 0.72, 0.62]), k * (q.wet ? 0.6 : 0.3)); }); this.a.needsUpdate = this.b.needsUpdate = true; }
}
