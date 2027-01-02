// Four bits of city that are not from here, and a stone that is. Generic
// shapes built in code: a tower with a hole through it, a ring of flats, a
// street that is a staircase, a village where the colour is the address.
// Each is cut into rooms, one per sign piece. A caught room is there. A
// missed one has no walls, only its windows, lit by something else, and the
// further north the brighter. All of it is one mesh and one draw.
import * as THREE from 'three/webgpu';
import {
  abs, attribute, cameraPosition, color, cross, dFdx, dFdy, float, floor, fract, fwidth, int, max, mix, normalGeometry, normalWorld, positionGeometry, positionWorld, sin, smoothstep, step, texture, transformNormalToView, uniformArray, uv, vec2, vec3,
} from 'three/tsl';
import { CALM, MEMORY, NORTH, STONE, TASK, damp, hash, smooth } from './config.js';
import { Mesher, block, loft } from './geo.js';
import { liftOf, mythAt } from './north.js';
import { U } from './uniforms.js';
import { INSIDE, MIRROR } from './van.js';

const W = 3.3, F = 3, PI = Math.PI, CON = [0.2, 0.19, 0.175], PALE = [0.34, 0.32, 0.29], DARK = [0.05, 0.052, 0.06], WARM = [2.3, 1.25, 0.5];
const PLAIN = 0, PANES = 1, LIT = 2, MURAL = 3, ROCK = 4;

// Local frame: x along the road, y up, z away from it. Fronts face -z.
class Bits extends Mesher {
  constructor() { super(); this.a = []; this.o = []; this.now = [0, 0, 0, 0]; this.out = [0, 0, 0]; }
  room(mem, j, out) { this.now[0] = mem; this.now[1] = mem < MEMORY.length ? MEMORY[mem].from + j : TASK.count; this.out = out; return this; }
  as(kind, seed = 0.37) { this.now[2] = kind; this.now[3] = seed; return this; }
  vert(p, n, t, c) { this.a.push(...this.now); this.o.push(...this.out); return super.vert(p, n, t, c); }
  // Upright wall from a to b (plan), seen from the side where a is on the left.
  wall(a, b, y0, y1, col, u0 = 0, v0 = 0) { const l = Math.hypot(b[0] - a[0], b[1] - a[1]); this.quad([a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]], col, [[u0, v0], [u0 + l, v0], [u0 + l, v0 + y1 - y0], [u0, v0 + y1 - y0]]); }
  flat(x0, z0, x1, z1, y, col, up = true) { const q = [[x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0]]; this.quad(...(up ? q : q.reverse()), col, [x1 - x0, z1 - z0]); }
  build() { const g = super.build(); g.setAttribute('aAt', new THREE.Float32BufferAttribute(this.a, 4)); g.setAttribute('aOut', new THREE.Float32BufferAttribute(this.o, 3)); return g; }
}

// A tower round a light well, with a round hole where the wind goes through.
function atrium(m, K) {
  const X = 16.5, H = 42, Z = 12, CY = 20, R = 8.2, OUT = [[-0.8, -0.3, 0], [0.8, -0.3, 0], [-0.7, 0.7, 0], [0.7, 0.7, 0], [0, 0.1, -0.9]], S = [0.21, 0.63, 0.47, 0.88, 0.3];
  const go = (j) => m.room(K, j, OUT[j]), pick = (x, y) => (y < 21 ? 0 : 2) + (x < 0 ? 0 : 1);
  for (let i = 0; i < 10; i++) for (let j = 0; j < 14; j++) {
    const x = -X + i * W, y = j * F, c = pick(x + W / 2, y + F / 2); if (Math.hypot(x + W / 2, y + F / 2 - CY) < R + 0.5) continue;
    go(c).as(PANES, S[c]).wall([x + W, -Z], [x, -Z], y, y + F, CON, (9 - i) * W, y);
  }
  for (const [c, x0, x1, y0, y1] of [[0, -X, 0, 0, 21], [1, 0, X, 0, 21], [2, -X, 0, 21, H], [3, 0, X, 21, H]]) {
    const side = x0 < 0 ? -X : X; go(c).as(PANES, S[c]); m.wall([x0, Z], [x1, Z], y0, y1, CON, 0, y0);
    if (side < 0) m.wall([side, -Z], [side, Z], y0, y1, CON, 0, y0); else m.wall([side, Z], [side, -Z], y0, y1, CON, 0, y0);
    m.as(PLAIN); if (y0) { m.flat(x0, -Z, x1, Z, H, CON); block(m, (x0 + x1) / 2, H + 0.5, -Z + 0.15, X, 1, 0.3, CON); block(m, (x0 + x1) / 2, H + 2, 3, 6, 4, 5, CON, 'd'); for (let k = 0; k < 5; k++) { const x = x0 + 2 + k * 3.2, h = 2 + hash(k, 401 + c) * 2.5; block(m, x, H + h / 2, -Z + 2 + k, 0.08, h, 0.08, DARK, 'd'); for (const e of [0.9, 0.65]) block(m, x, H + h * e, -Z + 2 + k, 1.3, 0.06, 0.06, DARK); } } else m.flat(x0, -Z, x1, Z, 0, DARK, false);
  }
  // The well, seen through the hole: galleries, and a light on every floor.
  go(4).as(PANES, S[4]); m.wall([9.9, 5], [-9.9, 5], 9, 33, [0.26, 0.22, 0.18], 0, 9); m.as(PLAIN);
  for (let j = 3; j < 11; j++) { block(m, 0, j * F + 0.12, 4.1, 19.8, 0.24, 1.7, PALE); block(m, 0, j * F + 0.95, 3.3, 19.8, 0.1, 0.08, DARK); m.as(LIT); for (let k = -2; k <= 2; k++) if (hash(j * 7 + k, 402) > 0.3) block(m, k * 3.9, j * F + 2.75, 4.2, 1.1, 0.09, 0.16, hash(j + k * 5, 403) > 0.35 ? WARM : [1.1, 1.9, 1.7]); m.as(PLAIN); }
  const ring = (r0, z0, r1, z1, col) => { for (let i = 0; i < 36; i++) { const a = i / 36 * 2 * PI, b = (i + 1) / 36 * 2 * PI, p = (r, t, z) => [Math.cos(t) * r, CY + Math.sin(t) * r, z]; m.quad(p(r0, b, z0), p(r0, a, z0), p(r1, a, z1), p(r1, b, z1), col); } };
  ring(R - 0.5, -Z - 0.7, R + 2.4, -Z - 0.7, PALE); ring(R + 2.4, -Z - 0.7, R + 2.4, -Z, PALE); ring(R - 0.5, -Z + 7, R - 0.5, -Z - 0.7, PALE);
}

// Flats in a ring with a slice left out, and shops round the yard inside.
function ring(m, K) {
  const R = 30, r = 21, N = 13, H = N * F, A0 = PI / 6, step0 = (PI * 2 - PI / 3) / 30, S = [0.13, 0.52, 0.29, 0.71, 0.9, 0.44];
  const p = (q, a) => [-Math.sin(a) * q, -Math.cos(a) * q]; // a = 0 looks at the road
  for (let i = 0; i < 30; i++) {
    const a = A0 + i * step0, b = a + step0, c = Math.floor(i / 5), mid = A0 + (c * 5 + 2.5) * step0, out = p(1, mid);
    m.room(K, c, [out[0], (c % 2) * 0.5 - 0.2, out[1]]).as(PANES, S[c]);
    const w = R * step0, v = r * step0, tone = i % 5 === 2 ? [0.27, 0.16, 0.13] : [0.24, 0.215, 0.19];
    m.wall(p(R, b), p(R, a), 0, H, tone, (29 - i) * w, 0); m.wall(p(r, a), p(r, b), F, H, tone, i * v, F);
    m.as(PLAIN); const q = (rr, t, y) => { const e = p(rr, t); return [e[0], y, e[1]]; };
    m.quad(q(r, a, H), q(r, b, H), q(R, b, H), q(R, a, H), CON); m.quad(q(R, a, 0), q(R, b, 0), q(r, b, 0), q(r, a, 0), DARK);
    for (let j = 1; j < N; j++) { m.quad(q(r - 1.3, a, j * F), q(r - 1.3, b, j * F), q(r, b, j * F), q(r, a, j * F), PALE); m.quad(q(r - 1.3, b, j * F), q(r - 1.3, a, j * F), q(r - 1.3, a, j * F + 0.9), q(r - 1.3, b, j * F + 0.9), [0.3, 0.3, 0.28]); }
    const [x, z] = p(r - 0.02, (a + b) / 2), hue = [[2.2, 0.5, 0.3], WARM, [0.5, 1.7, 1.3], [2, 1.7, 1.1], [0.5, 0.8, 2]][Math.floor(hash(i, 411) * 5)];
    if (hash(i, 412) > 0.25) { m.as(LIT); m.wall(p(r - 0.05, a + 0.02), p(r - 0.05, b - 0.02), 0.4, 2.2, hue.map((h) => h * 0.55)); m.wall(p(r - 1.35, a + 0.03), p(r - 1.35, b - 0.03), 2.3, 2.9, hue); }
    if (i % 5 === 0) { m.as(PLAIN); block(m, x * 1.22, H + 1.7, z * 1.22, 4, 3.4, 4, CON, 'd'); }
  }
  for (const [c, a] of [[0, A0], [5, A0 + 30 * step0]]) { m.room(K, c, [0, 0, 0]).as(PANES, S[c]); const out = p(1, A0 + (c * 5 + 2.5) * step0); m.out = [out[0], (c % 2) * 0.5 - 0.2, out[1]]; if (c) m.wall(p(r, a), p(R, a), 0, H, CON); else m.wall(p(R, a), p(r, a), 0, H, CON); }
}

// Seven narrow houses up a flight of steps, and somebody has painted them.
function stairs(m, K) {
  const w = 6.3, Z = 6.5, INK = [[0.5, 0.13, 0.1], [0.1, 0.32, 0.36], [0.55, 0.36, 0.08], [0.14, 0.2, 0.42], [0.42, 0.14, 0.27], [0.15, 0.34, 0.16], [0.5, 0.27, 0.12]];
  for (let i = 0; i < 7; i++) {
    const x0 = -22.05 + i * w, x1 = x0 + w, y = i * 2.5, n = 4 + [1, 0, 2, 0, 1, 2, 0][i], h = n * 3.4, c = INK[i], s = 0.1 + i * 0.123, dim = c.map((v, k) => v * 0.35 + CON[k] * 0.75);
    m.room(K, i, [(i - 3) * 0.33, 0.25 * (i % 2 ? 1 : -1), i % 2 ? -0.3 : 0.2]);
    m.as(PANES, s).wall([x1, -Z], [x0, -Z], y + 3.6, y + h, dim, 0, 0); m.wall([x0, Z], [x1, Z], y, y + h, dim);
    m.as(MURAL, s).wall([x1, -Z], [x0, -Z], y, y + 3.6, c, i * 9, 0); m.wall([x0, -Z], [x0, Z], y, y + h, c, i * 17, 3); m.wall([x1, Z], [x1, -Z], y, y + h, INK[(i + 3) % 7], i * 17 + 40, 9);
    m.as(PLAIN).flat(x0, -Z, x1, Z, y + h, CON); block(m, (x0 + x1) / 2, y + h + 0.45, -Z + 0.1, w, 0.9, 0.2, dim);
    for (let j = 1; j < n; j++) { block(m, (x0 + x1) / 2, y + j * 3.4 + 0.4, -Z - 0.6, w - 0.7, 0.16, 1.2, PALE); block(m, (x0 + x1) / 2, y + j * 3.4 + 1.3, -Z - 1.15, w - 0.7, 0.07, 0.07, DARK); for (const e of [-1, 1]) block(m, (x0 + x1) / 2 + e * (w / 2 - 0.4), y + j * 3.4 + 0.85, -Z - 1.15, 0.1, 0.9, 0.07, DARK); }
    block(m, (x0 + x1) / 2, y - 3, -1.8, w, 6, 2 * Z + 3.6, [0.13, 0.125, 0.12]); for (let j = 0; j < 9; j++) block(m, x0 + (j + 0.5) * w / 9, y + j * 0.278 - 0.1, -Z - 2.4, w / 9, 0.28 + j * 0.02, 2.4, j % 2 ? PALE : CON);
    // A door with the light on, a lamp on the landing, a sign that says nothing.
    m.as(LIT); block(m, x0 + 1.4, y + 1.25, -Z - 0.05, 1.1, 2.3, 0.06, WARM.map((v) => v * 0.7)); block(m, x1 - 0.5, y + 4.4, -Z - 3.3, 0.5, 0.5, 0.5, [3, 1.7, 0.7]); if (i % 2) block(m, x0 + 0.6, y + 7.4, -Z - 1.7, 0.16, 4.4, 1.3, [[1.7, 0.25, 0.3], [0.25, 1.4, 1.1], [1.6, 1.2, 0.3]][(i - 1) / 2]);
    m.as(PLAIN); block(m, x1 - 0.5, y + 2, -Z - 3.3, 0.1, 4.6, 0.1, DARK);
  }
}

// A dozen small houses on three ledges. No numbers: you say which colour.
function village(m, K) {
  const HUE = [[0.56, 0.2, 0.16], [0.6, 0.45, 0.13], [0.13, 0.36, 0.5], [0.5, 0.25, 0.37], [0.18, 0.42, 0.3], [0.55, 0.31, 0.12], [0.31, 0.24, 0.5], [0.52, 0.5, 0.42], [0.1, 0.42, 0.45], [0.58, 0.28, 0.27], [0.38, 0.45, 0.16], [0.22, 0.3, 0.52]];
  for (let i = 0; i < 12; i++) {
    const row = Math.floor(i / 4), col = i % 4, j = Math.floor(i / 2), x = -11 + col * 7.2 + (row % 2) * 2.1, z = -5 + row * 6.8, y = row * 3.4, w = 5.6 + hash(i, 421) * 0.9, d = 5.6, n = 1 + Math.floor(hash(i, 422) * 2.6), h = 0.4 + n * 3.1, c = HUE[(i * 5) % 12];
    m.room(K, j, [(col < 2 ? -0.8 : 0.8), 0.4 * (row - 0.6), (row - 1) * 0.5]);
    const x0 = x - w / 2, x1 = x + w / 2, z0 = z - d / 2, z1 = z + d / 2, s = 0.07 + i * 0.077;
    m.as(PANES, s).wall([x1, z0], [x0, z0], y, y + h, c, 0.5, 0.1); m.wall([x0, z0], [x0, z1], y, y + h, c, 0.3, 0.1); m.wall([x1, z1], [x1, z0], y, y + h, c, 0.3, 0.1); m.wall([x0, z1], [x1, z1], y, y + h, c, 0, 0.1);
    m.as(PLAIN).flat(x0, z0, x1, z1, y + h, PALE); for (const [bx, bz, bw, bd] of [[x, z0, w, 0.12], [x0, z, 0.12, d], [x1, z, 0.12, d]]) block(m, bx, y + h + 0.4, bz, bw, 0.8, bd, c.map((v) => Math.min(0.7, v * 1.4)));
    block(m, x + 1, y + h + 0.8, z + 1.2, 1.3, 1.6, 1.3, [0.3, 0.36, 0.4]); block(m, x, y - 2.2, z, 7.4, 4.4, 7, [0.15, 0.14, 0.13]);
    m.as(LIT); block(m, x0 + 1.3, y + 1.15, z0 - 0.05, 1, 2.1, 0.06, c.map((v) => v * 3.2)); block(m, x0 + 2.4, y + 2.5, z0 - 0.3, 0.24, 0.24, 0.24, [4, 2.3, 0.9]);
  }
}

// About fifteen metres of granite, like somebody with a child on her back.
function stone(m, K) {
  m.room(K, 0, [0, 0, 0]).as(ROCK); const C = [0.12, 0.12, 0.13], from = m.p.length;
  loft(m, [[0.9, 15.3, 0, 0.05, 0.05], [0.9, 15, 0, 0.95, 0.95], [1, 14, 0, 1.35, 1.25], [0.8, 13, 0, 1.05, 1], [0.5, 12.3, 0, 0.72, 0.8], [0.3, 11.6, 0, 1.5, 2.1], [0.2, 10, 0, 1.9, 2.3], [0.4, 7.6, 0, 1.5, 1.9], [0.2, 4.5, 0, 2.1, 2.4], [-0.2, 1.5, 0, 2.5, 2.7], [0.1, -5, 0, 3.4, 3.3]], C, 9, 'y');
  loft(m, [[-2.5, 12.1, 0.2, 0.05, 0.05], [-2.5, 11.8, 0.2, 0.7, 0.7], [-2.6, 11, 0.2, 0.95, 0.9], [-2.4, 10.2, 0.2, 0.6, 0.65], [-2.5, 9.5, 0.2, 1.15, 1.3], [-2.2, 7.6, 0.1, 1.35, 1.5], [-1.5, 6, 0, 0.9, 1.1], [-0.8, 5, 0, 0.3, 0.4]], C, 7, 'y');
  for (let i = from; i < m.p.length; i += 3) { const y = m.p[i + 1], a = Math.atan2(m.p[i + 2], m.p[i]), k = 0.34 * Math.sin(y * 1.3 + a * 2) + 0.2 * Math.sin(y * 3.7 - a * 3); m.p[i] += Math.cos(a) * k; m.p[i + 2] += Math.sin(a) * k; }
}

const ROCKS = MEMORY.length, N = ROCKS + 1;
export class Fragments {
  constructor(scene, route, noise) {
    Object.assign(this, { route, p: {} });
    const m = new Bits(); [atrium, ring, stairs, village, stone].forEach((f, k) => f(m, k));
    const fill = (n) => Array.from({ length: n }, () => new THREE.Vector4());
    this.place = uniformArray(fill(N), 'vec4'); this.turn = uniformArray(fill(N), 'vec4');        // xyz, size | sin, cos, shown, gap
    this.keep = uniformArray(Array(TASK.count + 1).fill(0), 'float'); this.keep.array[TASK.count] = 1;
    const o = this.mesh = new THREE.Mesh(m.build(), this.material(noise)); o.frustumCulled = false; o.visible = false; o.layers.set(INSIDE); o.layers.enable(MIRROR); scene.add(o);
    this.spots = MEMORY.map((q) => { const p = route.place(q.s, q.u, 0, {}), myth = mythAt(route, q.s); return { x: p.x, y: p.y - 0.3 + liftOf(myth), z: p.z, sin: -p.fz, cos: p.fx, gap: myth }; });
    this.stones = STONE.map(([s, u, a, k]) => { const p = route.place(s, u, (-u - 7.2) * 0.34 - 2, {}), t = Math.atan2(-p.fz, p.fx) + a; return { s, k, x: p.x, y: p.y, z: p.z, sin: Math.sin(t), cos: Math.cos(t) }; });
  }

  material(noise) {
    const at = attribute('aAt', 'vec4'), id = int(at.x.add(0.5)), P = this.place.element(id), T = this.turn.element(id), k = this.keep.element(int(at.y.add(0.5))), kind = at.z, seed = at.w, is = (n) => step(abs(kind.sub(n)), 0.5);
    const spin = (v) => vec3(v.x.mul(T.y).add(v.z.mul(T.x)), v.y, v.z.mul(T.y).sub(v.x.mul(T.x)));
    const m = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, roughness: 0.9, metalness: 0 });
    // Rooms come apart as the road goes north. Forgotten ones drift furthest.
    const gone = k.oneMinus(), sway = sin(U.time.mul(CALM ? 0.15 : 0.45).add(seed.mul(29))).mul(0.35);
    const local = positionGeometry.add(attribute('aOut', 'vec3').mul(T.w.mul(NORTH.gap)).mul(gone.mul(1.9).add(1))).add(vec3(0, sway.mul(T.w).mul(gone.mul(2).add(1)), 0));
    m.positionNode = spin(local).mul(P.w).add(P.xyz); m.normalNode = transformNormalToView(spin(normalGeometry));

    const g = uv().div(vec2(W, F)), cell = floor(g), f = fract(g), soft = fwidth(g).x.add(fwidth(g).y), look = texture(noise, cell.add(seed.mul(311)).add(0.5).div(512)).level(0);
    const frame = smoothstep(0.5, 0.44, abs(f.x.sub(0.5)).mul(1.35)).mul(smoothstep(0.5, 0.44, abs(f.y.sub(0.55)).mul(1.6))), panes = is(PANES), pane = mix(frame, float(0.35), smoothstep(0.35, 1.1, soft)).mul(panes);
    // Walls form out of noise, and go the same way.
    const grain = texture(noise, positionGeometry.xy.add(positionGeometry.zz.mul(0.7)).mul(0.083)).r.mul(0.9).add(0.05), have = k.mul(T.z), solid = step(grain, have), rim = smoothstep(0.07, 0, have.sub(grain)).mul(step(have, 0.985)).mul(solid);
    const home = step(0.62, look.b), other = step(0.3, look.b).mul(smoothstep(0.02, 0.5, U.myth)), ghost = solid.oneMinus().mul(step(0.5, frame)).mul(panes).mul(other).mul(step(0.04, T.z));
    m.maskNode = solid.add(ghost).greaterThan(0.5);

    const grit = texture(noise, uv().mul(0.21)), base = attribute('color', 'vec3');
    // Murals: three flat colours with a pale line between them.
    const q = uv().mul(0.028).add(seed.mul(7)), a = texture(noise, q).level(4).r, b = texture(noise, q.mul(1.3).add(0.4)).level(4).r, edge = (v, t) => smoothstep(0.014, 0.008, abs(v.sub(t)));
    const art = mix(mix(base, base.zxy.mul(1.15), step(0.5, a)), vec3(0.55, 0.47, 0.32), step(0.56, b)).add(max(edge(a, 0.5), edge(b, 0.56)).mul(0.3));
    const paint = mix(base, art, is(MURAL)).mul(grit.r.mul(0.24).add(0.84)).mul(pane.mul(-0.75).add(1));
    m.colorNode = paint.mul(is(LIT).oneMinus()).mul(solid);

    // Who keeps the lights on: people, or the water, or the ridge.
    const people = mix(color(0xffb060), color(0xe8f0ff), step(0.7, fract(look.b.mul(91)))), spirit = mix(vec3(0.5, 0.95, 0.88), vec3(1, 0.6, 0.22), smoothstep(0.55, 0.95, U.myth));
    const breath = sin(U.time.mul(0.7).add(look.g.mul(40))).mul(0.3).add(0.7), day = U.dawn.mul(-0.45).add(1);
    // Split granite, not a statue: facets, lit a little from the town below.
    const stone = is(ROCK), facet = cross(dFdx(positionWorld), dFdy(positionWorld)).normalize(), eye = cameraPosition.sub(positionWorld).normalize(), face = mix(normalWorld, facet, stone).dot(eye).abs(), chip = mix(float(1), facet.dot(vec3(0.5, -0.55, 0.67)).abs().mul(1.5).add(0.25), stone);
    m.emissiveNode = paint.mul(U.fogColor.mul(0.9).add(U.sky.mul(0.45)).add(vec3(0.05, 0.042, 0.034))).mul(is(MURAL).mul(0.9).add(1)).mul(stone.mul(0.7).add(1)).mul(chip).mul(solid)
      .add(people.mul(pane).mul(home).mul(look.g.mul(0.7).add(0.45)).mul(solid).mul(1.15).mul(day)).add(base.mul(is(LIT)).mul(solid).mul(day))
      .add(spirit.mul(ghost).mul(breath).mul(U.myth.mul(0.9).add(0.4))).add(spirit.mul(rim).mul(0.9)).add(U.fogColor.mul(face.oneMinus().pow(3)).mul(stone).mul(0.8));
    return m;
  }

  set(i, x, y, z, size, sine, cosine, shown, gap) { this.place.array[i].set(x, y, z, size); this.turn.array[i].set(sine, cosine, shown, gap); }
  hide(i) { this.place.array[i].set(0, -400, 0, 0); this.turn.array[i].set(0, 1, 0, 0); }

  // Rooms fill in a moment after the piece is caught.
  fade(dt, recall) { const K = this.keep.array; for (let i = 0; i < TASK.count; i++) { const to = recall.kept.has(i) ? 1 : 0; K[i] = dt ? damp(K[i], to, 0.5, dt) : to; if (Math.abs(K[i] - to) < 0.004) K[i] = to; } }

  drive(dt, s, origin, recall, H) {
    this.fade(dt, recall); let any = false;
    MEMORY.forEach((q, i) => {
      const d = q.s - s, shown = smooth(...NORTH.seen, d) * smooth(-170, -120, d), p = this.spots[i]; if (shown <= 0) { this.hide(i); return; }
      any = true; this.set(i, p.x - origin.x, p.y - origin.y, p.z - origin.z, q.k, p.sin, p.cos, shown, p.gap);
      const c = 0.35 * shown * smooth(-60, 40, d); H?.add(p.x - origin.x, p.y - origin.y + 16, p.z - origin.z, 46, 0.3 * c, 0.34 * c, 0.36 * c, 0);
    });
    const r = this.stones.find((v) => s > v.s - 640 && s < v.s + 40);
    if (r) { any = true; this.set(ROCKS, r.x - origin.x, r.y - origin.y, r.z - origin.z, r.k, r.sin, r.cos, 1, 0); } else this.hide(ROCKS);
    this.mesh.visible = any;
  }

  // At the camp: all four out on the water, as complete as they got.
  bay(dt, camp, recall, left) {
    this.fade(dt, recall); this.mesh.visible = true; this.hide(ROCKS);
    MEMORY.forEach((q, i) => { const [x, y, z, a] = q.bay, p = camp.world([x, y, z], this.p), t = camp.phi + a; this.set(i, p.x, p.y, p.z, q.k * 0.92, Math.sin(t), Math.cos(t), smooth(0, 0.16, left), 1); });
  }
  warm() { MEMORY.forEach((_, i) => this.set(i, 0, 0, -60, 0.1, 0, 1, 1, 0)); this.mesh.visible = true; }
}
