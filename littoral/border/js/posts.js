// The three lines. A departures hall with nobody at the desks, a coast guard
// hut, and two door frames on top of a dike. The lamp, the light and the
// counter change sides from run to run, so they are set by `deal`.
import * as THREE from 'three/webgpu';
import { Mesher, loft } from '../../js/geo.js';
import { damp, hash, lerp } from '../../js/config.js';
import { into, rgb, shade } from '../../ebb/js/build.js';
import { DECK, LANE, PIER, POSTS, STAIR } from './config.js';
import { ground, pierY } from './rules.js';
import { CONC, IRON, cube, face, flat, kit, print, rod, tube, wall } from './town.js';
import { shape } from './signs.js';

const Y = DECK, WALL = rgb(0xa9ada2), GREEN = [0.25, 1.7, 0.95], RED = [2, 0.24, 0.16], JADE = rgb(0x7fa398);

// A deck on legs: floor, edge, what holds it up, a rail along the sides.
function deck(k, [a, b], half, floor, { open = [] } = {}) {
  flat(k.gleam, Y, -half, half, a, b, floor, [half * 2, b - a]); flat(k.wall, Y - 0.5, -half, half, a, b, shade(CONC, 0.5), [0, 0], true);
  for (const s of [1, -1]) face(k.wall, s * half, -s, a, b, Y - 0.5, Y, CONC); for (const [z, back] of [[a, false], [b, true]]) { wall(k.wall, z, -half, half, Y - 0.5, Y, CONC, [0, 0], back); const lo = ground(0, z) - 0.5; for (const s of [1, -1]) { wall(k.wall, z, s > 0 ? STAIR : -11.5, s > 0 ? 11.5 : -STAIR, lo, Y - 0.5, shade(CONC, 0.8), [0, 0], back); if (open.includes(z)) continue; for (const h of [0.5, 1]) rod(k.wall, [s * STAIR, Y + h, z], [s * half, Y + h, z], 0.05, JADE); for (let x = STAIR; x <= half; x += 1.5) rod(k.wall, [s * x, Y, z], [s * x, Y + 1, z], 0.05, JADE); } }
}

function hall() {
  const k = kit(), [a, b] = POSTS[0].z, H = POSTS[0].half, hi = Y + 3.5, L = POSTS[0].line, { wall: m, gleam, glass, glow, lit, dull } = k; deck(k, [a, b], H, rgb(0x8b8d84));
  flat(m, hi, -H, H, a, b, rgb(0x8a8e88), [0, 0], true); flat(m, hi + 0.5, -H - 0.6, H + 0.6, a - 0.6, b + 0.6, CONC); wall(m, a + 0.02, -H, H, Y, hi, WALL, [20, 3.5], true); wall(m, b + 0.6, -H - 0.6, H + 0.6, hi, hi + 0.5, CONC, [0, 0], true); wall(m, a - 0.1, -H, H, Y - 2, hi + 0.5, CONC);
  for (let z = a + 2; z < b; z += 4) { for (const x of [-6.2, 0, 6.2]) { const i = Math.round(z * 3 + x), dead = hash(i, 51) < 0.3, last = z > L - 1; if (last && x) continue; if (!dead) tube(k, x, hi - 0.12, z, 'x', 1.5, hash(i, 52) < 0.22 ? 1 : 0, x === 0 ? 10 : 0); else cube(m, x, hi - 0.1, z, 1.6, 0.06, 0.14, CONC); } cube(m, 0, hi - 0.03, z + 2, H * 2, 0.14, 0.16, shade(CONC, 0.7)); }
  // Glass down both sides: from in here the water can be watched.
  for (const s of [1, -1]) { for (let z = a; z <= b + 0.01; z += 4) cube(m, s * (H - 0.06), Y + 1.75, z, 0.16, 3.5, 0.16, JADE, 'td'); for (const h of [0.42, 2.7]) cube(m, s * (H - 0.06), Y + h, (a + b) / 2, 0.1, 0.08, b - a, JADE); face(m, s * (H - 0.02), s, a, b, Y, Y + 0.42, shade(WALL, 0.8)); face(m, s * H, -s, a, b, Y, Y + 0.42, CONC); for (let z = a + 3; z < L - 5; z += 6) for (let i = 0; i < 4; i++) { const q = z + i * 0.56; cube(gleam, s * (H - 0.75), Y + 0.43, q, 0.48, 0.05, 0.48, rgb(0xb06a3c)); cube(gleam, s * (H - 0.5), Y + 0.7, q, 0.05, 0.42, 0.48, rgb(0xb06a3c)); rod(m, [s * (H - 0.75), Y, q], [s * (H - 0.75), Y + 0.42, q], 0.05, IRON); } }
  // The line: a desk between two lanes, and lanes that are shut for good.
  cube(gleam, 0, Y + 0.55, L - 0.2, 4, 1.1, 2.2, rgb(0x5d6f6a)); cube(m, 0, Y + 2.45, L - 0.2, 4.1, 0.12, 2.3, JADE); for (const x of [-2, 2]) for (const z of [-1.3, 0.9]) cube(m, x, Y + 1.7, L + z, 0.08, 1.5, 0.08, JADE, 'td'); cube(gleam, 0.3, Y + 0.95, L + 0.3, 0.5, 0.08, 0.5, rgb(0x2f3437)); cube(gleam, 0.3, Y + 1.3, L + 0.52, 0.5, 0.62, 0.06, rgb(0x2f3437)); rod(m, [-0.9, Y + 1.1, L - 0.7], [-0.9, Y + 1.42, L - 0.6], 0.03, IRON); cube(glow, -0.9, Y + 1.42, L - 0.66, 0.34, 0.05, 0.12, [1.3, 1.25, 1]); cube(lit, 0, 0, 0, 0, 0, 0, [0, 0, 0]);
  for (const s of [1, -1]) { const x = s * (LANE.x + LANE.half + (H - LANE.x - LANE.half) / 2 + 0.1), w = H - LANE.x - LANE.half - 0.1; cube(m, x, Y + 1.25, L, w, 2.5, 0.16, shade(WALL, 0.66)); for (let h = 0.1; h < 2.4; h += 0.16) cube(gleam, x, Y + h, L - 0.1, w - 0.2, 0.1, 0.03, rgb(0x6e7674)); print(lit, 'closed', x, Y + 2.95, L - 0.12, 2.3, 2.3 / shape('closed'), 0.42); cube(m, x, Y + 2.95, L, 2.5, 0.8, 0.16, IRON); cube(m, s * LANE.x, Y + 2.62, L, 2.7, 0.24, 0.2, JADE); for (const e of [-1, 1]) cube(m, s * LANE.x + e * (LANE.half + 0.06), Y + 1.25, L, 0.12, 2.5, 0.3, JADE, 'd'); }
  print(lit, 'depart', 0, Y + 3.02, 106, 5.6, 5.6 / shape('depart'), 0.82); cube(m, 0, Y + 3.02, 106.08, 5.8, 0.78, 0.12, IRON); print(lit, 'ready', 0, Y + 3.02, L - 1.5, 4.4, 4.4 / shape('ready'), 0.5); cube(m, 0, Y + 3.02, L - 1.42, 4.5, 0.55, 0.1, IRON); print(dull, 'flap', 5.3, Y + 2.02, 112.6, 3.3, 3.3 / shape('flap'), 1.5); cube(m, 5.3, Y + 2.02, 112.68, 3.5, 1.7, 0.12, IRON); for (const x of [4, 6.6]) cube(m, x, Y + 0.6, 112.7, 0.1, 1.25, 0.1, IRON); k.lamps.push({ p: [5.3, Y + 2.3, 110.6], c: [1, 0.95, 0.8], i: 3.5, r: 6, halo: 0 });
  // Ropes for a queue that has gone home, to one side of the way through.
  for (let r = 0; r < 3; r++) { const z = 105.6 + r * 2.5, x0 = -8.6 + r * 0.5, x1 = x0 + 3.9, y = Y + 0.9; k.solid.push([x0, z - 0.05, x1, z + 0.05]); for (let i = 0; i < 4; i++) { const x = lerp(x0, x1, i / 3); loft(gleam, [[x, Y + 0.98, z, 0.03, 0.03], [x, Y + 0.05, z, 0.03, 0.03], [x, Y + 0.03, z, 0.17, 0.17], [x, Y, z, 0.17, 0.17]], rgb(0x9b9f9c), 10, 'y'); if (i) { let p = null; for (let q = 0; q <= 6; q++) { const t = q / 6, v = [lerp(x - 1.3, x, t), y - Math.sin(t * Math.PI) * 0.16, z]; if (p) rod(m, p, v, 0.045, rgb(0x6a2c2a)); p = v; } } } }
  k.solid.push([-2.12, L - 1.3, 2.12, L + 0.9], [LANE.x + LANE.half, L - 0.15, H, L + 0.15], [-H, L - 0.15, -LANE.x - LANE.half, L + 0.15], [3.6, 112.5, 7, 112.8], [H - 1.05, a + 2.7, H, L - 4.2], [-H, a + 2.7, 1.05 - H, L - 4.2]);
  return k;
}

function watch() {
  const k = kit(), [a, b] = POSTS[1].z, H = POSTS[1].half, L = POSTS[1].line, { wall: m, gleam, glass, glow, dull } = k, TIN = rgb(0x66746c), BAG = rgb(0x84785c), hut = rgb(0x8d9488); deck(k, [a, b], H, rgb(0x6f6d66));
  for (const s of [1, -1]) { for (const h of [0.5, 1]) rod(m, [s * (H - 0.1), Y + h, a], [s * (H - 0.1), Y + h, b], 0.05, JADE); for (let z = a; z < b; z += 2) rod(m, [s * (H - 0.1), Y, z], [s * (H - 0.1), Y + 1, z], 0.05, JADE); for (const z of [L - 3.2, L + 3.2]) rod(m, [s * 5.3, Y, z], [s * 5.3, Y + 3.2, z], 0.12, IRON); }
  // A tin roof over the lanes, in waves.
  for (let x = -6; x < 6; x += 0.3) { const q = (v) => Y + 3.3 - Math.abs(v) * 0.09 + (Math.round(v / 0.3) % 2 ? 0.05 : 0); m.quad([x, q(x), L + 3.8], [x + 0.3, q(x + 0.3), L + 3.8], [x + 0.3, q(x + 0.3), L - 3.8], [x, q(x), L - 3.8], TIN, [0, 0]); m.quad([x, q(x) - 0.02, L - 3.8], [x + 0.3, q(x + 0.3) - 0.02, L - 3.8], [x + 0.3, q(x + 0.3) - 0.02, L + 3.8], [x, q(x) - 0.02, L + 3.8], shade(TIN, 0.6), [0, 0]); } for (const z of [-3.2, 3.2]) rod(m, [-5.9, Y + 3.1, L + z], [5.9, Y + 3.1, L + z], 0.1, IRON);
  // The hut between the lanes: a window, a stool, a thermos, a log book.
  cube(m, 0, Y + 0.5, L, 3.9, 1, 2.4, hut); cube(m, 0, Y + 2.62, L, 4.1, 0.14, 2.7, CONC); for (const x of [-1.9, 1.9]) for (const z of [-1.15, 1.15]) cube(m, x, Y + 1.75, L + z, 0.12, 1.6, 0.12, hut, 'td'); wall(m, L + 1.1, -1.9, 1.9, Y + 1, Y + 2.55, hut); cube(m, 0, Y + 1.02, L - 1, 3.6, 0.05, 0.7, rgb(0x6b5138)); loft(gleam, [[0.9, Y + 1.42, L - 0.95, 0.04, 0.04], [0.9, Y + 1.36, L - 0.95, 0.08, 0.08], [0.9, Y + 1.05, L - 0.95, 0.08, 0.08]], rgb(0x9a3a30), 12, 'y'); cube(m, -0.4, Y + 1.07, L - 1, 0.5, 0.05, 0.36, rgb(0xd8d2bd)); print(dull, 'pass', 0, Y + 2.25, L - 1.25, 1.9, 1.9 / shape('pass'), 1);
  // Sandbags, in courses.
  for (const s of [1, -1]) for (let r = 0; r < 4; r++) for (let i = 0; i < 6 - (r > 2 ? 2 : 0); i++) { const x = s * (5.2 + i * 0.76 + (r % 2) * 0.38), q = new Mesher(); if (x * s > H - 0.5) continue; loft(q, [[0, 0, -0.38, 0.01, 0.01], [0, 0, -0.33, 0.16, 0.09], [0, 0, 0, 0.21, 0.125], [0, 0, 0.33, 0.16, 0.09], [0, 0, 0.38, 0.01, 0.01]], shade(BAG, 0.8 + hash(r * 9 + i, 61) * 0.35), 9); q.t.fill(0); into(m, q, [x, Y + 0.12 + r * 0.22, L - 0.2 + hash(i + r * 7, 62) * 0.06, Math.PI / 2 + (hash(i + r, 63) - 0.5) * 0.2]); }
  // A mast: loudspeakers, and the day's colours for whoever is still at sea.
  { const x = 7.4, z = L + 2.4; rod(m, [x, Y, z], [x, Y + 7.4, z], 0.14, IRON); for (const t of [0.5, 2.6, 4.6]) { const q = new Mesher(); loft(q, [[0, 0, 0, 0.06, 0.06], [0, 0, 0.3, 0.1, 0.1], [0, 0, 0.62, 0.34, 0.34]], rgb(0x8b9296), 14); loft(q, [[0, 0, 0.62, 0.34, 0.34], [0, 0, 0.3, 0.08, 0.08]], rgb(0x2b2f31), 14); q.t.fill(0); into(m, q, [x, Y + 6.2, z, t + 1.6]); } [[0.35, 1.3, 1.5], [1.6, 1.55, 1.4], [1.9, 0.25, 0.16]].forEach((c, i) => { const y = Y + 5.2 - i * 0.55; cube(m, x, y, z - 0.16, 0.4, 0.46, 0.2, IRON); cube(glow, x, y, z - 0.28, 0.26, 0.26, 0.04, c); k.lamps.push({ p: [x, y, z - 0.7], c: c.map((v) => v / 1.9), i: 1.6, r: 6, halo: 0.4 }); }); }
  for (const s of [1, -1]) for (let i = 0; i < 46; i++) { const t = i / 46 * 18 * Math.PI, u = (i + 1) / 46 * 18 * Math.PI, P = (v) => [s * (H - 0.1) + Math.cos(v) * 0.22, Y + 1.25 + Math.sin(v) * 0.22, a + v / (18 * Math.PI) * (b - a)]; for (let q = 0; q < 4; q++) rod(m, P(lerp(t, u, q / 4)), P(lerp(t, u, (q + 1) / 4)), 0.018, IRON); }
  k.solid.push([-2.1, L - 1.35, 2.1, L + 1.35], [LANE.x + LANE.half, L - 0.5, H, L + 0.1], [-H, L - 0.5, -LANE.x - LANE.half, L + 0.1], [7.25, L + 2.25, 7.55, L + 2.55]); return k;
}

function dike() {
  const k = kit(), [a, b] = POSTS[2].z, L = POSTS[2].line, { wall: m, gleam, lit } = k, C = rgb(0x7f7d76); flat(gleam, Y, -90, 90, a, b, C); const lo = -1.5; for (const s of [1, -1]) { const x0 = s > 0 ? STAIR : -90, x1 = s > 0 ? 90 : -STAIR; wall(m, a, x0, x1, lo, Y, shade(CONC, 0.85)); m.quad([x0, lo, b + 7], [x1, lo, b + 7], [x1, Y, b], [x0, Y, b], shade(CONC, 0.8), [0, 0]); for (const h of [0.5, 1]) rod(m, [s * STAIR, Y + h, a + 0.15], [s * 10, Y + h, a + 0.15], 0.05, JADE); for (let x = STAIR; x <= 10; x += 1.5) rod(m, [s * x, Y, a + 0.15], [s * x, Y + 1, a + 0.15], 0.05, JADE); }
  for (const [x, w] of [[0, 4], [47.5, 85.4], [-47.5, 85.4]]) { cube(m, x, Y + 0.6, L, w, 1.2, 0.5, CONC, 'd'); cube(m, x, Y + 1.24, L, w, 0.1, 0.62, shade(CONC, 1.15)); }
  { // the jetty: a ramp, a slab, four bollards
    const [x0, x1] = PIER.x, [z0, z1, z2] = PIER.z, y0 = pierY(z0), top = PIER.top, S = rgb(0x85827a); flat(gleam, top, x0, x1, z1, z2, S); gleam.quad([x0, y0, z1 - (z1 - z0)], [x0, top, z1], [x1, top, z1], [x1, y0, z0], S, [0, 0]); wall(m, z2, x0, x1, -2, top, shade(S, 0.8), [0, 0], true);
    for (const s of [1, -1]) { const x = s > 0 ? x1 : x0; face(m, x, -s, z1, z2, -2, top, shade(S, 0.8)); const a = [x, -2, z0], b = [x, -2, z1], c = [x, top, z1], d = [x, y0, z0]; s > 0 ? m.quad(b, a, d, c, shade(S, 0.8), [0, 0]) : m.quad(a, b, c, d, shade(S, 0.8), [0, 0]); for (const z of [z1 + 2.5, z2 - 1.2]) { loft(gleam, [[x - s * 0.35, top + 0.42, z, 0.01, 0.01], [x - s * 0.35, top + 0.4, z, 0.17, 0.17], [x - s * 0.35, top + 0.3, z, 0.17, 0.17], [x - s * 0.35, top + 0.26, z, 0.11, 0.11], [x - s * 0.35, top, z, 0.13, 0.13]], rgb(0x3a3f41), 12, 'y'); k.solid.push([x - s * 0.35 - 0.12, z - 0.12, x - s * 0.35 + 0.12, z + 0.12]); } }
  }
  for (const s of [1, -1]) { const T = rgb(0x8fb0a4), h = 3; for (const e of [-1, 1]) cube(m, s * LANE.x + e * (LANE.half + 0.1), Y + h / 2, L, 0.2, h, 0.24, T, 'd'); cube(m, s * LANE.x, Y + h + 0.1, L, LANE.half * 2 + 0.5, 0.2, 0.28, T); } k.solid.push([-2, L - 0.25, 2, L + 0.25], [LANE.x + LANE.half, L - 0.25, 90, L + 0.25], [-90, L - 0.25, -LANE.x - LANE.half, L + 0.25]); return k;
}

// The parts that depend on the hand that was dealt.
export class Lines {
  constructor(scene, mats, signs) {
    this.kits = [hall(), watch(), dike()]; this.flaps = []; const mk = (q, mat, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(q.build(), mat); o.position.set(x, y, z); scene.add(o); return o; };
    // Lamps over the first two lanes: a round one and a barred one, so that
    // colour is not the only way to tell them apart.
    const round = new Mesher(), barred = new Mesher(); loft(round, [[0, 0, -0.06, 0.01, 0.01], [0, 0, -0.06, 0.2, 0.2], [0, 0, 0, 0.22, 0.22]], [1, 1, 1], 20); for (const h of [-0.15, 0, 0.15]) cube(barred, 0, h, -0.04, 0.5, 0.08, 0.06, [1, 1, 1]); round.t.fill(0); this.lampMat = [GREEN, RED].map((c) => { const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(...c), fog: false, side: THREE.DoubleSide }); return m; }); this.round = mk(round, this.lampMat[0]); this.barred = mk(barred, this.lampMat[1]);
    const wing = new Mesher(); cube(wing, 0.58, 0, 0, 1.1, 1, 0.05, rgb(0xb5562f)); for (const s of [1, -1]) for (const e of [1, -1]) { const o = mk(wing, mats.gleam, s * LANE.x - e * LANE.half, Y + 0.75, POSTS[0].line); o.rotation.y = e > 0 ? 0 : Math.PI; this.flaps.push({ o, x: s * LANE.x, e, open: 0 }); }
    const pole = new Mesher(); for (let i = 0; i < 7; i++) cube(pole, 0.2 + i * 0.4, 0, 0, 0.4, 0.09, 0.09, i % 2 ? rgb(0xb5362a) : rgb(0xcfcabb)); cube(pole, -0.25, 0, 0, 0.5, 0.2, 0.2, IRON); this.bars = [1, -1].map((s) => { const o = mk(pole, mats.gleam, s * (LANE.x + LANE.half + 0.1), Y + 1, POSTS[1].line - 1.3); o.rotation.y = s > 0 ? Math.PI : 0; return { o, x: s * LANE.x, open: 0 }; });
    const bulb = new Mesher(); cube(bulb, 0, 0, 0, 0.16, 0.2, 0.16, [2.6, 2, 1.1]); this.bulb = mk(bulb, mats.glow, 0, Y + 2.85, POSTS[1].line - 0.6);
    const desk = new Mesher(), top = new Mesher(); cube(desk, 0, 0.5, 0, 0.7, 1, 0.9, rgb(0x6b5138)); rod(desk, [0, 1, 0.3], [0, 1.5, 0.25], 0.03, IRON); cube(desk, 0, 1.5, 0.1, 0.2, 0.06, 0.34, IRON); this.desk = mk(desk, mats.wall); top.quad([0.24, 1.02, -0.3], [-0.24, 1.02, -0.3], [-0.24, 1.02, 0.1], [0.24, 1.02, 0.1], [1, 1, 1], [[0, 0], [1, 0], [1, 1], [0, 1]]); this.slip = mk(top, signs.slip); this.lamps = [{}, {}, {}, {}].map(() => ({ p: [0, -99, 0], c: [1, 1, 1], i: 0, r: 9, halo: 0.6 }));
  }
  deal(calls) {
    const [a, b, c] = calls, L = POSTS.map((p) => p.line), put = (o, side, lamp) => { o.position.set(side * LANE.x, Y + 2.95, L[0] - 0.12); o.material = this.lampMat[lamp]; };
    put(a.lamp ? this.barred : this.round, a.side, a.lamp); put(a.lamp ? this.round : this.barred, -a.side, 1 - a.lamp); [[a.side, a.lamp], [-a.side, 1 - a.lamp]].forEach(([s, l], i) => Object.assign(this.lamps[i], { p: [s * LANE.x, Y + 2.6, L[0] - 0.9], c: l ? [1, 0.2, 0.14] : [0.2, 1, 0.6], i: 7, halo: 0.7 }));
    this.bulb.position.x = -b.side * LANE.x; Object.assign(this.lamps[2], { p: [-b.side * LANE.x, Y + 2.6, L[1] - 0.6], c: [1, 0.78, 0.45], i: 20, r: 13, halo: 0.9 });
    const x = -c.side * (LANE.x - LANE.half - 0.5); this.desk.position.set(x, Y, L[2] - 0.9); this.slip.position.copy(this.desk.position); Object.assign(this.lamps[3], { p: [x, Y + 1.5, L[2] - 1.1], c: [1, 0.82, 0.5], i: 5, r: 8, halo: 0.45 }); for (const f of [...this.flaps, ...this.bars]) f.open = 0;
  }
  update(dt, x, z) {
    for (const f of this.flaps) { const d = z - POSTS[0].line, on = Math.abs(x - f.x) < 1.7 && d > -3.4 && d < 2.6 ? 1 : 0; f.open = damp(f.open, on, 0.14, dt); f.o.rotation.y = (f.e > 0 ? 0 : Math.PI) + (f.e > 0 ? -1 : 1) * f.open * 1.5; }
    for (const f of this.bars) { const d = z - POSTS[1].line, on = Math.abs(x - f.x) < 1.9 && d > -5.4 && d < 4 ? 1 : 0; f.open = damp(f.open, on, 0.4, dt); f.o.rotation.z = f.open * 1.35; }
  }
}
