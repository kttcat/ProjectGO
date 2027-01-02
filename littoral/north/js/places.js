// What stands along the northern leg besides the road: the hills (every
// summit from the map, each where it is), eight drum skins, a few horses, the
// last shuttle, and the old control point with the fish ponds behind it.
import * as THREE from 'three/webgpu';
import { abs, attribute, cameraPosition, color, cos, exp, float, fract, length, max, mix, normalGeometry, normalWorld, positionGeometry, positionWorld, pow, sin, smoothstep, transformNormalToView, uniform, uv, vec3 } from 'three/tsl';
import { BUS, DRUM, HORSE, LINE, LOOK, OUT, POST, damp, hash, smooth } from './config.js';
import { Mesher, bar, block, roadFrame } from '../../js/geo.js';
import { canvasTexture } from '../../js/textures.js';
import { gallop, horseGeometry } from '../../js/horse.js';
import { U } from '../../js/uniforms.js';
import { INSIDE, MIRROR } from '../../js/van.js';
import { makeWater } from '../../js/water.js';
import { PACK, SKINS, inRain } from './legend.js';

const CON = [0.2, 0.2, 0.195], DARK = [0.05, 0.055, 0.065], STEEL = [0.15, 0.155, 0.16], TUBE = [1.5, 2.0, 1.8], RED = [2.6, 0.16, 0.08];
const mul = (c, k) => c.map((v) => v * k);

// --- hills -----------------------------------------------------------------
// One curtain per summit, always turned to the eye, far ones first. Distance
// and height are true (drawn at 1/14 of both); the outline between a summit
// and its foot is made up.
export class Hills {
  constructor(scene, peaks) {
    this.peaks = peaks; this.order = peaks.map((_, i) => i); this.far = new Float32Array(peaks.length); this.x = this.z = Infinity;
    const g = this.g = new THREE.InstancedBufferGeometry(), N = 22, P = [], I = [];
    for (let i = 0; i <= N; i++) P.push(i / N * 2 - 1, 0, 0, i / N * 2 - 1, 1, 0);
    for (let i = 0; i < N; i++) { const a = i * 2; I.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.instanceCount = 0; // until update(); see Halos in ../../js/fog.js
    this.at = new THREE.InstancedBufferAttribute(new Float32Array(peaks.length * 4), 4); this.at.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aPeak', this.at);
    const at = attribute('aPeak', 'vec4'), m = new THREE.MeshBasicNodeMaterial({ fog: false, depthWrite: false, side: THREE.DoubleSide });
    const rel = at.xy.sub(cameraPosition.xz.add(U.shift)), far = max(length(rel), 1), dir = rel.div(far), x = positionGeometry.x, h = at.z.mul(smoothstep(280, 800, far));
    const rough = sin(x.mul(7).add(at.w.mul(40))).mul(0.07).add(sin(x.mul(19).add(at.w.mul(91))).mul(0.035)).mul(smoothstep(0, 0.22, abs(x)));
    const top = pow(float(1).sub(abs(x)), 1.25).mul(0.75).add(smoothstep(1, 0, abs(x)).mul(0.25)).add(rough.mul(float(1).sub(abs(x)))), w = h.mul(2.7).add(260);
    const y = mix(float(-70), h.mul(top).sub(2), positionGeometry.y);
    m.positionNode = cameraPosition.add(vec3(dir.x.mul(far).sub(dir.y.mul(x).mul(w)), y, dir.y.mul(far).add(dir.x.mul(x).mul(w))).div(14));
    // The further the paler, and every foot stands in mist.
    const haze = float(1).sub(exp(far.div(-5200))), foot = exp(max(y, 0).div(-90)).mul(0.75), rock = mix(vec3(0.005, 0.007, 0.014), vec3(0.085, 0.085, 0.15), U.dawn.mul(0.8).add(U.dream.mul(0.08)));
    m.colorNode = mix(rock, mix(U.sky.mul(0.75), U.fogColor.mul(0.95), exp(max(y, 0).div(-60))), max(haze, foot).clamp(0, 0.95));
    const o = this.mesh = new THREE.Mesh(g, m); o.frustumCulled = false; o.renderOrder = -9; o.layers.set(INSIDE); o.layers.enable(MIRROR); scene.add(o);
  }

  update(x, z) {
    if (Math.hypot(x - this.x, z - this.z) < 60) return;
    this.x = x; this.z = z; const { peaks, far, order, at } = this; let n = 0;
    peaks.forEach((p, i) => { far[i] = Math.hypot(p[0] - x, p[1] - z); });
    order.sort((a, b) => far[b] - far[a]);
    for (const i of order) if (far[i] < 15500 && far[i] > 300) { const p = peaks[i]; at.setXYZW(n++, p[0], p[1], p[2], hash(i, 5)); }
    this.g.instanceCount = this.shown = n; at.needsUpdate = true;
  }
}

// --- drums -----------------------------------------------------------------
// Drum faces standing across a lane. Each one is struck, and what lies on it
// gathers where the skin does not move; then it is dark again.
export class Drums {
  constructor(scene, route) {
    this.route = route; this.pulse = uniform(0).setName('uDrum'); this.phase = uniform(0).setName('uDrumPhase'); this.t = 0; this.n = 0; this.boom = 0; this.last = new THREE.Vector4(0, 0, 0, 0); this.hit = uniform(this.last).setName('uDrumHit'); this.p = {};
    const mid = this.mid = (SKINS[0].s + SKINS.at(-1).s) / 2, a = route.at(mid, {}), A = this.A = { x: a.x, y: a.y, z: a.z }, { P } = roadFrame(route, A), m = new Mesher(), R = 8.5;
    SKINS.forEach((k, i) => {
      const face = [i, 3 + i % 4, 2 + (i * 3) % 5], flat = (x, y) => P(k.s + y * R, k.u + x * R, 0.045), T = (e) => [[-e, -e], [e, -e], [e, e], [-e, e]], H = 2.75, e = H / R, up = (x, y) => P(k.s, k.u + x * H, H + y * H);
      m.quad(flat(-1, -1), flat(1, -1), flat(1, 1), flat(-1, 1), face, T(1)); m.quad(up(-1, -1), up(1, -1), up(1, 1), up(-1, 1), [face[0], face[1], face[2] + 10], T(e)); // its ring on the road, its face across the lane
    });
    const mat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false }), q = uv(), c = attribute('color', 'vec3'), r = length(q).mul(R), skin = r.div(2.5), ang = q.y.atan(q.x), stands = smoothstep(9, 9.5, c.z), m2 = c.z.sub(stands.mul(10));
    // Still lines of a round plate: n of them through the middle, m around it.
    const lines = abs(cos(ang.mul(c.y)).mul(sin(skin.mul(m2).mul(3.1416))).add(cos(skin.mul(m2.add(1)).mul(3.1416)).mul(0.5))), sand = smoothstep(0.2, 0.02, lines).mul(smoothstep(1, 0.96, skin)), hoop = smoothstep(0.09, 0.02, abs(skin.sub(1)));
    const ring = exp(r.sub(this.phase.mul(13).add(2.5)).div(0.45).pow(2).negate()).mul(smoothstep(8.5, 3, r)).mul(smoothstep(1, 1.15, skin)), struck = smoothstep(0.5, 0.4, abs(c.x.sub(this.hit.x))).mul(this.hit.y);
    const near = smoothstep(3, 17, cameraPosition.sub(positionWorld).length()); // nobody is ever blinded by one
    mat.colorNode = vec3(0.95, 0.9, 0.78).mul(sand.mul(2).add(hoop.mul(1.6)).add(ring.mul(0.9)).add(smoothstep(1, 0, skin).mul(0.16))).mul(this.pulse.add(struck).add(0.07)).mul(mix(float(1), smoothstep(1.05, 1.02, skin), stands)).add(color(LOOK.sodium).mul(struck).mul(exp(r.mul(-0.35))).mul(0.5)).mul(near);
    const o = this.mesh = new THREE.Mesh(m.build(), mat); o.frustumCulled = false; o.visible = false; o.renderOrder = 2; o.layers.enable(INSIDE); scene.add(o);
  }

  place(o) { this.mesh.position.set(this.A.x - o.x, this.A.y - o.y, this.A.z - o.z); }

  // Returns true on the beat.
  update(dt, s, origin, H, calm) {
    const k = this.k = inRain(s), on = k > 0; this.mesh.visible = on; this.boom *= Math.exp(-dt / 0.5); this.last.y = this.boom;
    if (!on) { this.t = 0; this.pulse.value = 0; this.beat = 0; return false; }
    this.t += dt; const n = Math.floor(this.t / DRUM.every), ph = this.t - n * DRUM.every, hit = n !== this.n; this.n = n;
    this.beat = Math.exp(-ph / (calm ? DRUM.fade * 2.4 : DRUM.fade)) * (calm ? 0.6 : 1); this.phase.value = ph; this.pulse.value = this.beat * k;
    for (const d of SKINS) { // the rain on it leaps: this is what shows from far away
      const a = d.s - s; if (a < -4 || a > DRUM.seen) continue;
      const w = this.pulse.value * (1 - smooth(DRUM.seen - 90, DRUM.seen, a)), p = this.route.place(d.s, d.u, 2.75, this.p), x = p.x - origin.x, y = p.y - origin.y, z = p.z - origin.z;
      const far = Math.max(1, a / 70), v = w * smooth(6, 24, a); H.add(x, y, z, 4.2 * far, 0.85 * v, 0.78 * v, 0.6 * v, 0.12);
    }
    return hit;
  }
  strike(i) { this.last.x = i; this.boom = 1; }
}

// --- horses ----------------------------------------------------------------
// Saddled, nobody up. Each has its own clock and its own hurry, so some can
// stand and drink while another one runs.
const POND = [[-7.5, 74, 2.6], [-12, 88, 0.5], [6.4, 79, -2.2], [12, 97, -0.7], [-4.2, 112, 1.4]];
export class Horses {
  constructor(scene, route) {
    this.route = route; this.n = PACK.length + POND.length; this.p = {}; this.clock = new Float32Array(this.n); this.pace = new Float32Array(this.n); this.restart();
    const a = horseGeometry(), m = new Mesher(), SEAT = [0.19, 0.045, 0.02], CLOTH = [0.3, 0.055, 0.035], IRON = [0.4, 0.38, 0.32];
    for (const s of [-1, 1]) { block(m, s * 0.3, 1.28, 0.1, 0.05, 0.5, 0.62, CLOTH); bar(m, [s * 0.33, 1.42, 0.16], [s * 0.36, 0.92, 0.18], 0.035, SEAT); block(m, s * 0.37, 0.86, 0.18, 0.1, 0.03, 0.12, IRON); block(m, s * 0.37, 0.9, 0.12, 0.02, 0.1, 0.02, IRON); }
    block(m, 0, 1.58, 0.1, 0.42, 0.07, 0.6, CLOTH); block(m, 0, 1.64, 0.08, 0.3, 0.08, 0.44, SEAT); block(m, 0, 1.72, 0.3, 0.12, 0.12, 0.07, SEAT); block(m, 0, 1.71, -0.15, 0.3, 0.1, 0.07, SEAT);
    const b = m.build(), g = this.g = new THREE.InstancedBufferGeometry(), nb = b.attributes.position.count, na = a.attributes.position.count;
    for (const [k, w] of [['position', 3], ['normal', 3]]) { const v = new Float32Array((na + nb) * w); v.set(a.attributes[k].array); v.set(b.attributes[k].array, na * w); g.setAttribute(k, new THREE.BufferAttribute(v, w)); }
    const tint = new Float32Array((na + nb) * 3).fill(-1); tint.set(b.attributes.color.array, na * 3); g.setAttribute('color', new THREE.BufferAttribute(tint, 3));
    const limb = new Float32Array((na + nb) * 4); limb.set(a.attributes.aLimb.array); g.setAttribute('aLimb', new THREE.BufferAttribute(limb, 4));
    g.setIndex([...a.index.array, ...[...b.index.array].map((i) => i + na)]); g.instanceCount = this.n; a.dispose(); b.dispose();
    this.at = new THREE.InstancedBufferAttribute(new Float32Array(this.n * 4), 4); this.dir = new THREE.InstancedBufferAttribute(new Float32Array(this.n * 4), 4);
    for (const [k, v] of [['aAt', this.at], ['aDir', this.dir]]) { v.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, v); }
    const at = attribute('aAt', 'vec4'), d = attribute('aDir', 'vec4'), spin = (v) => vec3(v.x.mul(d.y).add(v.z.mul(d.x)), v.y, v.z.mul(d.y).sub(v.x.mul(d.x)));
    const mat = new THREE.MeshStandardNodeMaterial({ roughness: 0.55 }), look = cameraPosition.sub(positionWorld).normalize(), rim = float(1).sub(abs(look.dot(normalWorld))).pow(2.4), c = attribute('color', 'vec3'), coat = smoothstep(-0.1, -0.5, c.x);
    // Grazing ones bend at the neck: everything ahead of the withers goes down.
    const low = smoothstep(0.62, 1, d.w.negate()), p = gallop(d.z, max(d.w, 0.02)), neck = smoothstep(0.42, 0.75, p.z).mul(smoothstep(1.15, 1.5, p.y)).mul(low).mul(1.35), y = p.y.sub(1.38), z = p.z.sub(0.55), bent = vec3(p.x, y.mul(cos(neck)).sub(z.mul(sin(neck))).add(1.38), y.mul(sin(neck)).add(z.mul(cos(neck))).add(0.55));
    mat.positionNode = spin(bent.mul(at.w)).add(at.xyz); mat.normalNode = transformNormalToView(spin(normalGeometry));
    const tone = fract(at.w.mul(37)); mat.colorNode = mix(c.max(0), mix(vec3(0.03, 0.018, 0.012), vec3(0.085, 0.075, 0.07), smoothstep(0.7, 0.9, tone)), coat);
    mat.emissiveNode = U.fogColor.mul(0.7).add(vec3(0.3, 0.3, 0.26)).mul(rim).mul(0.5).add(U.fogColor.mul(0.1)).add(color(0xff5a30).mul(float(1).sub(coat)).mul(0.012));
    const o = this.mesh = new THREE.Mesh(g, mat); o.frustumCulled = false; o.visible = false; o.layers.enable(MIRROR); scene.add(o);
  }

  restart() { this.pack = PACK.map((h) => ({ ...h, side: Math.sign(h.u) || 1, u0: h.u })); this.pace.fill(0); }
  put(i, x, y, z, yaw, size, hurry) { this.at.setXYZW(i, x, y, z, size); this.dir.setXYZW(i, Math.sin(yaw), Math.cos(yaw), this.clock[i], hurry); }

  // `shy(i)` is asked once for every animal that is passed too fast.
  update(dt, s, speed, origin, post, onFoot, shy) {
    const on = s > HORSE.from - 420; this.mesh.visible = on; this.near = this.walk = 0; if (!on) return;
    this.pack.forEach((h, i) => {
      const gap = h.s - s, close = Math.abs(gap) < HORSE.shy && !onFoot;
      if (close && !h.bolt && speed > HORSE.calm && gap > -4) { h.bolt = 1; shy(i); }
      const stop = LINE - 3.5 - (i % 3) * 3.4 - Math.floor(i / 3) * 1.1, walk = h.bolt ? 9 : h.s < stop ? 1.25 * h.k : 0;
      h.s += walk * dt; if (!h.bolt) h.s = Math.min(h.s, stop);
      // They make room for somebody who comes slowly.
      const want = h.bolt ? h.side * 17 : close && gap > -6 ? h.side * 4.9 : h.s > stop - 30 ? h.side * 4.4 : h.u0; h.u = damp(h.u, want, h.bolt ? 1.1 : 1.3, dt);
      this.pace[i] = damp(this.pace[i], h.bolt ? 1 : walk ? 0.36 : 0, 0.35, dt); this.clock[i] += dt * (h.bolt ? 2.2 : 0.86 * h.k) * (this.pace[i] > 0.03 ? 1 : 0);
      const p = this.route.place(h.s, h.u, 0, this.p), far = h.bolt && Math.abs(h.u) > 15.5; this.put(i, p.x - origin.x, p.y - origin.y, p.z - origin.z, Math.atan2(p.fx, p.fz) - (h.bolt ? h.side * 0.5 : 0), far ? 0.0001 : 1.03 * h.k, this.pace[i]);
      const k = Math.exp(-((gap / 30) ** 2)); if (h.bolt && !far) this.near = Math.max(this.near, k); else if (walk) this.walk = Math.max(this.walk, k);
    });
    POND.forEach(([x, z, yaw], j) => { const i = PACK.length + j, q = post.world([x, -0.5, z]); this.put(i, q.x, q.y, q.z, yaw + post.yaw, onFoot ? 1 + j * 0.013 : 0.0001, j % 3 === 2 ? 0.02 : -smooth(0.1, 0.5, 0.5 + 0.5 * Math.sin(U.time.value * 0.13 + j * 2))); });
    this.at.needsUpdate = this.dir.needsUpdate = true;
  }
}

// --- the last shuttle --------------------------------------------------------
// A plain yellow coach, no name on it. Always a hundred metres ahead, then not.
function coach() {
  const m = new Mesher(), lum = new Mesher(), Y = [0.5, 0.34, 0.035], W = 2.46, L = 11.2, skirt = [0.07, 0.07, 0.075];
  block(m, 0, 0.62, 0, W, 0.6, L, Y); block(m, 0, 1.13, 0, W, 0.46, L, Y); block(m, 0, 3.02, 0, W, 0.34, L, Y); block(m, 0, 3.26, -0.4, W * 0.72, 0.16, L * 0.7, skirt); block(m, 0, 0.34, 0, W - 0.12, 0.2, L - 0.3, skirt);
  for (const s of [-1, 1]) {
    for (let i = 0; i <= 7; i++) block(m, s * (W / 2 - 0.04), 2.1, -L / 2 + 0.1 + i * (L - 0.2) / 7, 0.08, 1.5, 0.12, skirt);
    for (const z of [-3.3, 3.6]) for (let k = 0; k < 6; k++) { const a = k * Math.PI / 6; m.box([s * (W / 2 - 0.1), 0.5, z], [0.13, 0, 0], [0, 0.48 * Math.cos(a), 0.48 * Math.sin(a)], [0, -0.13 * Math.sin(a), 0.13 * Math.cos(a)], [0.02, 0.02, 0.022]); }
    block(lum, s * 0.98, 0.98, -L / 2 - 0.02, 0.22, 0.34, 0.03, RED); block(lum, s * 0.98, 0.7, L / 2 + 0.02, 0.3, 0.16, 0.03, [1.8, 1.7, 1.4]);
    block(lum, s * 0.55, 2.8, 0, 0.1, 0.03, L - 1.2, [1.1, 0.85, 0.5]);
  }
  for (let i = 0; i < 9; i++) for (const s of [-1, 1]) block(m, s * 0.68, 1.62, -4.3 + i * 1.05, 0.86, 0.62, 0.16, [0.06, 0.09, 0.16]); // empty seats
  block(m, 0, 1.1, 0, W - 0.3, 0.04, L - 0.3, DARK);
  return [m.build(true), lum.build()];
}

export class Shuttle {
  constructor(scene, route, M) {
    this.route = route; this.p = {}; this.s = BUS.from; this.g = new THREE.Group(); const [a, b] = coach(); this.lum = M.lum.clone(); this.power = uniform(1).setName('uShuttle'); this.lum.colorNode = attribute('color', 'vec3').mul(this.power);
    this.g.add(new THREE.Mesh(a, M.solid), new THREE.Mesh(b, this.lum)); this.g.traverse((o) => { o.layers.enable(INSIDE); o.layers.enable(MIRROR); }); scene.add(this.g); this.restart();
  }
  restart() { this.gap = BUS.from; this.u = -0.4; }
  update(dt, s, origin, post, H) {
    const last = s > HORSE.from - 300, away = smooth(BUS.to, BUS.gone, s); this.g.visible = last || s < BUS.gone; if (!this.g.visible) return;
    if (last) { const q = post.world([7, 0.05, 21]); this.g.position.set(q.x, q.y, q.z); this.g.rotation.y = post.yaw; this.power.value = 0.12; return; }
    const want = Math.max(BUS.from - s, BUS.gap + 14 * Math.sin(s / 410) + away * 900); this.gap = Math.abs(want - this.gap) > 400 ? want : damp(this.gap, want, 0.9, dt); this.s = s + this.gap; this.u = damp(this.u, hash(Math.floor(this.s / 900), 7) > 0.5 ? -3.4 : 0, 2.5, dt);
    const p = this.route.place(this.s, this.u, 0, this.p); this.g.position.set(p.x - origin.x, p.y - origin.y, p.z - origin.z); this.g.rotation.y = Math.atan2(p.fx, p.fz); this.power.value = 1;
    for (const x of [-0.98, 0.98]) { const c = Math.cos(this.g.rotation.y), n = Math.sin(this.g.rotation.y), z = -5.7; H.add(this.g.position.x + x * c + z * n, this.g.position.y + 0.98, this.g.position.z - x * n + z * c, 3.4, 2.6 * (1 - away), 0.14 * (1 - away), 0.06 * (1 - away), 0.1); }
  }
}

// --- the control point --------------------------------------------------------
export const SPOTS = [
  { id: 'form', x: 2.2, z: 20, r: 2.1, look: [3.4, 1.15, 20] },
];
const BOOTHS = Array.from({ length: POST.lanes + 1 }, (_, i) => (i - POST.lanes / 2) * POST.pitch);
export const FLOORS = [[-5.3, -60, 5.3, 0.6, 0], [POST.x[0], 0, POST.x[1], POST.water - 0.3, 0], [-3.3, POST.water - 1, 3.3, POST.end, 0]];
export const WALLS = BOOTHS.flatMap((x) => [[x - 0.95, 17.6, x + 0.95, 22.4], [x - 0.35, 11.7, x + 0.35, 12.3], [x - 0.35, 27.7, x + 0.35, 28.3]]).concat([[5.7, 15.3, 8.3, 26.7]]);

export class Post {
  constructor(scene, route, M, noise) {
    const a = route.at(LINE, {}), g = this.g = new THREE.Group(); this.A = { x: a.x, y: a.y, z: a.z }; this.yaw = Math.atan2(a.fx, a.fz); this.M = M; this.q = {}; this.k = 0;
    g.rotation.y = this.yaw; g.visible = false; scene.add(g);
    const ground = new Mesher(), solid = new Mesher(), lum = new Mesher(), [x0, x1] = POST.x, [z0, z1] = POST.z, R = POST.roof, put = (m, x, y, z, w, h, l, c, skip) => block(m, x, y, z, w, h, l, c, skip);
    for (let x = x0; x < x1; x += 4) for (let z = 0; z < POST.water; z += 4) { const w = Math.min(4, POST.water - z); ground.quad([x + 4, 0.03, z], [x, 0.03, z], [x, 0.03, z + w], [x + 4, 0.03, z + w], [0.07, 0.07, 0.074], [[x + 4, z], [x, z], [x, z + w], [x + 4, z + w]]); }
    for (let z = POST.water; z < POST.end; z += 4) ground.quad([3.5, 0.03, z], [-3.5, 0.03, z], [-3.5, 0.03, z + 4], [3.5, 0.03, z + 4], [0.075, 0.075, 0.08], [[3.5, z], [-3.5, z], [-3.5, z + 4], [3.5, z + 4]]);
    for (const s of [-1, 1]) put(solid, s * 3.5, -0.3, (POST.water + POST.end) / 2, 0.24, 0.72, POST.end - POST.water, CON);
    put(solid, 0, -0.4, POST.end, 7.2, 0.86, 0.24, CON); put(solid, (x0 + x1) / 2, -0.4, POST.water, x1 - x0, 0.84, 0.3, CON);
    put(solid, 0, 0.045, 0.6, 11.2, 0.02, 0.5, [0.75, 0.75, 0.72]); // the line
    for (let z = 36; z < POST.end - 3; z += 8) put(solid, 0, 0.045, z, 0.12, 0.02, 3, [0.6, 0.6, 0.56]);
    for (let x = -5.25; x <= 5.3; x += 0.75) put(lum, x, 0.07, 1.1, 0.16, 0.05, 0.16, mul(RED, 0.8));

    // Roof on ten islands, a booth on each.
    put(solid, 0, R + 0.35, (z0 + z1) / 2, x1 - x0, 0.7, z1 - z0, CON); put(solid, 0, R + 0.95, z0 + 0.3, x1 - x0, 1.9, 0.3, mul(CON, 0.8));
    for (let x = x0 + 2; x < x1; x += 4) put(solid, x, R - 0.16, (z0 + z1) / 2, 0.22, 0.32, z1 - z0 - 0.4, mul(CON, 0.7));
    BOOTHS.forEach((x, i) => {
      const ours = Math.abs(x) < 4; put(solid, x, 0.1, 20, 1.9, 0.2, 19, mul(CON, 1.3));
      for (const z of [12, 28]) put(solid, x, R / 2, z, 0.5, R, 0.5, CON);
      put(solid, x, 0.75, 20, 1.5, 1.1, 3.2, [0.13, 0.15, 0.15]); put(solid, x, 2.62, 20, 1.8, 0.16, 3.6, [0.13, 0.15, 0.15]); for (const dx of [-0.7, 0.7]) for (const dz of [-1.55, 1.55]) put(solid, x + dx, 1.95, 20 + dz, 0.08, 1.35, 0.08, STEEL);
      if (ours) { put(lum, x, 2.5, 20, 1.1, 0.05, 2.4, TUBE); put(lum, x - Math.sign(x) * 0.42, 1.372, 19.95, 0.3, 0.012, 0.42, [0.62, 0.59, 0.5]); put(solid, x, 1.33, 20.3, 1.2, 0.06, 2.3, [0.2, 0.17, 0.12]); }
      if (i === BOOTHS.length - 1) return;
      const c = x + POST.pitch / 2, mine = Math.abs(c) < 1; // the lane between this island and the next
      for (const z of [11, 17, 23, 29]) put(lum, c, R - 0.1, z, 0.16, 0.07, 2.6, mul(TUBE, mine ? 1 : 0.16));
      const sy = R + 0.95, sz = z0 + 0.1; put(solid, c, sy, sz, 1.3, 1.3, 0.1, DARK); const P = (dx, dy) => [c + dx, sy + dy, sz - 0.08];
      if (mine) { bar(lum, P(0, 0.42), P(0, -0.42), 0.11, [0.25, 2.1, 0.9]); for (const k of [-1, 1]) bar(lum, P(0, -0.44), P(k * 0.34, -0.08), 0.11, [0.25, 2.1, 0.9]); } else for (const k of [-1, 1]) bar(lum, P(-0.38, 0.38 * k), P(0.38, -0.38 * k), 0.1, mul(RED, 0.55));
      if (!mine) { put(solid, c, 1.0, 15.4, 5, 0.1, 0.09, [0.5, 0.48, 0.45]); put(solid, c + 2.5, 0.55, 15.4, 0.24, 1.1, 0.3, STEEL); } else { put(solid, x + 1.2, 0.55, 15.4, 0.24, 1.1, 0.3, STEEL); bar(solid, [x + 1.2, 1.05, 15.4], [x + 1.6, 5.7, 15.4], 0.1, [0.5, 0.48, 0.45]); } // barrier: down, up
    });
    const add = (m, mat) => { const o = new THREE.Mesh(m.build(mat === M.solid), mat); o.layers.enable(INSIDE); o.layers.enable(MIRROR); g.add(o); return o; };
    add(ground, M.ground); add(solid, M.solid); this.lum = add(lum, M.lum);

    // What was the far side of the line is fish ponds. Painted, like the water
    // at the end of the first leg, and only there once the van has stopped.
    this.water = makeWater(noise); this.water.mesh.position.set(0, -0.5, POST.water - 6); this.water.mirror.target.position.y = -0.5; g.add(this.water.mesh, this.water.mirror.target);
    this.water.mesh.scale.set(1.6, 1, 1); this.bunds(g);
  }

  // Low banks between the ponds, and reeds.
  bunds(g) {
    const m = new Mesher(), E = [0.035, 0.045, 0.025], box = (x, z, w, l) => block(m, x, -0.42, z, w, 0.5, l, E, 'd');
    for (const z of [128, 205, 300]) box(0, z, 760, 3.2); for (const x of [-46, 58, -150, 168]) box(x, 210, 3, 260);
    for (let i = 0; i < 260; i++) { const r = (k) => hash(i, k), side = r(1) < 0.5, x = side ? (r(2) < 0.5 ? -46 : 58) + (r(3) - 0.5) * 3 : (r(2) - 0.5) * 170, z = side ? 90 + r(4) * 110 : 127 + (r(3) - 0.5) * 3, h = 0.8 + r(5) * 1.7, a = r(6) * 3; for (const t of [a, a + 1.5]) m.quad([x - Math.cos(t) * 0.5, -0.3, z - Math.sin(t) * 0.5], [x + Math.cos(t) * 0.5, -0.3, z + Math.sin(t) * 0.5], [x + Math.cos(t) * 0.08 + (r(7) - 0.5) * 0.5, h, z], [x - Math.cos(t) * 0.08, h, z], [0.05, 0.05, 0.028]); }
    const mat = this.reeds = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide }); mat.colorNode = attribute('color', 'vec3').mul(U.sky.mul(2.2).add(0.05));
    const o = this.far = new THREE.Mesh(m.build(), mat); o.layers.set(INSIDE); o.layers.enable(MIRROR); o.visible = false; g.add(o);
  }

  place(o) { this.g.position.set(this.A.x - o.x, this.A.y - o.y, this.A.z - o.z); this.g.updateMatrixWorld(true); }
  world([x, y, z], out = {}) { const c = Math.cos(this.yaw), s = Math.sin(this.yaw), p = this.g.position; out.x = p.x + x * c + z * s; out.y = p.y + y; out.z = p.z - x * s + z * c; return out; }

  open(on) { this.water.mesh.visible = this.far.visible = on; }
  seen(camera, ...list) { for (const o of list) o.layers.enable(MIRROR); this.g.parent.traverse((o) => { if (o.isLight) o.layers.enable(MIRROR); }); this.water.mirror.reflector.getVirtualCamera(camera).layers.set(MIRROR); }

  // The only light for the last four hundred metres.
  update(s, H, slots, dawn, onFoot = false) {
    const near = this.g.visible = s > LINE - 620; if (!near) return;
    const k = smooth(LINE - 560, LINE - 330, s), q = this.q, day = (1 - 0.55 * dawn) * (onFoot ? 0.4 : 1);
    for (const [x, y, z, size, c, w] of [[0, 6.1, 11, 8, TUBE, 0.17], [0, 6.1, 20, 7, TUBE, 0.14], [0, 6.1, 29, 7, TUBE, 0.12], [3.5, 2.4, 20, 4, TUBE, 0.16], [-3.5, 2.4, 20, 4, TUBE, 0.16], [0, 7.3, 8, 3, [0.25, 2.1, 0.9], 0.3], ...[-28, -21, -14, -7, 7, 14, 21, 28].map((v) => [v, 7.35, 8, 2.4, RED, 0.16])]) { this.world([x, y, z], q); const v = w * k * day; H.add(q.x, q.y, q.z, size, c[0] * v, c[1] * v, c[2] * v, 0.06); }
    const glow = smooth(LINE - 620, LINE - 420, s) * (1 - smooth(LINE - 130, LINE - 30, s)) * 0.3; this.world([0, 5, 34], q); H.add(q.x, q.y, q.z, 62, 0.62 * glow, 0.8 * glow, 0.74 * glow, 0); // what the animals stand out against
    if (s < LINE - 330) return;
    const L = [[0, 5.9, 12.5, 150], [0, 5.9, 26, 130], [3.1, 2.3, 20, 9], [0, 5.6, 2, 70]];
    slots.forEach(({ l }, i) => { const v = L[i]; if (!v) { l.intensity = 0; return; } this.world(v, l.position); l.color.setRGB(0.82, 1, 0.92); l.intensity = v[3] * k * day; });
  }
}

// Once the form is stamped there is a door in the road, and night behind it.
// Whoever walks in has black in front of the lens, and there the next leg
// takes over (../../trip/trip.js), so the walk is never cut.
export class Door {
  static WALLS = [[-OUT.half - 0.42, OUT.door - 0.2, -OUT.half, OUT.door + OUT.deep], [OUT.half, OUT.door - 0.2, OUT.half + 0.42, OUT.door + OUT.deep]];
  constructor(post) {
    const g = this.g = new THREE.Group(), m = new Mesher(), lum = new Mesher(), dark = new Mesher(), { half: w, high: h, deep: d } = OUT, C = [0.36, 0.37, 0.35], G = [0.05, 0.2, 0.16];
    for (const s of [1, -1]) { block(m, s * (w + 0.21), h / 2, 0, 0.42, h, 0.5, C); block(m, s * (w + 0.02), h / 2, -0.27, 0.07, h, 0.06, G); } block(m, 0, h + 0.3, 0, w * 2 + 0.84, 0.6, 0.5, C); block(m, 0, h + 0.28, -0.27, w * 2, 0.36, 0.05, G); block(m, 0, 0.04, -0.3, w * 2 + 0.84, 0.05, 0.5, C);
    block(lum, 0, h + 0.03, -0.3, w * 1.5, 0.05, 0.07, [1.5, 2, 1.85]); block(dark, 0, h / 2 + 0.03, d / 2, w * 2, h - 0.02, d, [0, 0, 0]);
    const mat = (o) => Object.assign(new THREE.MeshBasicNodeMaterial(o), { colorNode: attribute('color', 'vec3') }), solid = new THREE.MeshLambertNodeMaterial(); solid.colorNode = attribute('color', 'vec3'); solid.emissiveNode = attribute('color', 'vec3').mul(vec3(0.24, 0.34, 0.3)).mul(smoothstep(0, h, positionGeometry.y).mul(0.85).add(0.15)); // the tube's own light, without another lamp for every material to count
    g.add(new THREE.Mesh(m.build(), solid), new THREE.Mesh(lum.build(), mat({ fog: false })), new THREE.Mesh(dark.build(), mat({ fog: false, side: THREE.DoubleSide })));
    const over = new THREE.MeshBasicNodeMaterial({ fog: false, map: canvasTexture(1024, 144, (c) => { c.fillStyle = '#0b2f29'; c.fillRect(0, 0, 1024, 144); c.fillStyle = '#d9dccb'; c.textBaseline = 'middle'; c.font = '700 92px "Noto Sans TC", sans-serif'; c.fillText('離境', 60, 76); c.font = '500 66px "Noto Sans TC", sans-serif'; c.fillText('Departures', 300, 78); c.fillStyle = '#f2c14a'; c.font = '700 88px sans-serif'; c.fillText('↑', 890, 74); }) }), plate = new THREE.Mesh(new THREE.PlaneGeometry(w * 2, 0.366), over); plate.position.set(0, h + 0.28, -0.3); plate.rotation.y = Math.PI; g.add(plate);
    g.position.z = OUT.door; g.visible = false; post.add(g);
  }
  open(on) { this.g.visible = on; }
}
