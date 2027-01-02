// 78-crew-dress: BIG CHUM's sailor dress, and what the stories leave behind.
// The dress is rococo on a sailor's collar: a cream cake of four tiers, side
// hoops, swags, a ladder of bows, lace at the elbow, and her hair put up with
// a ship on it. (A ship in the hair is real: coiffure à la Belle Poule, 1778;
// see docs/crew-stories.md.) Clothes go on the ship's own bodies (83) the way
// the net mender's do (74): { look, sew }.
// Below that: small changes to the others once a story is told, and the few
// things that stay on deck. Nothing here gives the player anything.
import * as THREE from 'three';
import { Build, at, ring } from './82-ship-paint.js';
import { MAIN, THING, gunwale, inner, shift } from './81-ship-log.js';
import { netDress, tuft } from './74-crew-figure.js';

const TAU = Math.PI * 2, lerp = (a, b, t) => a + (b - a) * t;
const CREAM = 0xfff3e4, PINK = 0xf3a7b6, DEEP = 0xe0788f, SEA = 0x5c97bd, NAVY = 0x3f5a86, MINT = 0x8fcdbb, GOLD = 0xe7c36a, PEARL = 0xfffaf0, DARK = 0x43241a, WOOD = 0x8a5530, ROPE = 0xc9a86c;

// Two loops, two tails and a knot. s: how big; f: which way it faces (y turn).
function bow(b, x, y, z, s, color, { ry = 0, rz = 0, tails = 1, opt = {} } = {}) {
  const m = at(x, y, z, 0, ry, rz), put = (g, px, py, pz, r, c) => b.add(g, m.clone().multiply(at(px * s, py * s, pz * s, 0, 0, r)), c, { ink: 0.6, lo: 0.9, hi: 1.08, tint: 0.05, ...opt });
  for (const q of [1, -1]) { put(new THREE.IcosahedronGeometry(s, 1).scale(0.95, 0.62, 0.34), q * 0.92, 0.12, 0, q * 0.28, color); if (tails) put(new THREE.BoxGeometry(s * 0.5, s * 1.5 * tails, s * 0.12), q * 0.44, -0.9 * tails, -0.05, q * 0.3, color); }
  put(new THREE.IcosahedronGeometry(s * 0.42, 1).scale(1, 1, 0.9), 0, 0.06, 0.16, 0, color);
}
// A corkscrew curl hanging from (x, y, z).
function ringlet(b, x, y, z, len, r, color, turn = 1, lean = [0, 0]) {
  const n = 15; b.loft([...Array(n)].map((_, i) => { const t = i / (n - 1), a = turn * t * 15, w = r * (0.75 + 0.45 * Math.sin(Math.PI * Math.min(1, t * 1.25))) * (t > 0.9 ? 0.45 : 1), cx = x + lean[0] * t + Math.cos(a) * r * 0.42, cz = z + lean[1] * t + Math.sin(a) * r * 0.42; return ring(6, (q) => [cx + Math.sin(q) * w, y - len * t, cz + Math.cos(q) * w]); }).reverse(), color, { cap0: true, cap1: true, lo: 1.25, hi: 0.95, tint: 0.16, ink: 0.7, gloss: 0.2 });
}

export function chumDress() {
  return { look: {}, sew({ b, on, oval, r, y, W, D, k, Y, up, lo }) {
    const hair = 0x35262c, waist = y.hip + 0.07, hem = 0.4;
    // --- skirt: wider at the sides than front to back, as the hoops had it ---
    on(0); const wave = (yy, w, d, n, amp, dip, phase = 0) => ring(48, (a) => { const q = 1 + amp * Math.sin(a * n + phase), s = Math.sin(a), c = Math.cos(a); return [Math.sign(s) * Math.abs(s) ** 0.85 * w * q, yy - dip * (0.5 + 0.5 * Math.sin(a * n + phase)), c * d * q]; });
    const T = [[waist + 0.01, 0.12, 0.09, 0.265, 0.19], [waist - 0.15, 0.215, 0.155, 0.33, 0.235], [waist - 0.255, 0.28, 0.2, 0.372, 0.27], [waist - 0.345, 0.325, 0.235, 0.405, 0.3]];
    T.forEach(([top, w0, d0, w1, d1], i) => { const bot = i < 3 ? T[i + 1][0] - 0.035 : hem, h = top - bot, n = 12 + i * 2, edge = [PINK, SEA, PINK, SEA][i];
      b.loft([wave(bot, w1, d1, n, 0.035, 0.014, i), wave(bot + h * 0.28, lerp(w0, w1, 0.86), lerp(d0, d1, 0.86), n, 0.026, 0.006, i), wave(bot + h * 0.66, lerp(w0, w1, 0.56), lerp(d0, d1, 0.56), n, 0.014, 0, i), wave(top, w0, d0, n, 0.004, 0, i)], i % 2 ? 0xf0e0cd : 0xf2d9cf, { lo: 0.8, hi: 1.06, tint: 0.03, ink: 0.8 });
      b.loft([wave(bot - 0.006, w1 * 1.012, d1 * 1.012, n, 0.036, 0.014, i), wave(bot + 0.022, w1 * 0.995, d1 * 0.995, n, 0.034, 0.012, i)], edge, { lo: 0.95, hi: 1.05, tint: 0.03, ink: 0.5 });
      if (i) b.loft([wave(bot + 0.034, w1 * 0.985, d1 * 0.985, n, 0.033, 0.01, i), wave(bot + 0.044, w1 * 0.978, d1 * 0.978, n, 0.032, 0.01, i)], edge, { tint: 0.02, ink: 0 }); });
    b.loft([wave(hem - 0.036, 0.392, 0.288, 24, 0.03, 0.012), wave(hem + 0.02, 0.384, 0.284, 24, 0.02, 0)], 0xf4e9da, { ink: 0.5, lo: 0.9 }); // lace of the petticoat
    // swags: a striped overskirt caught up at the sides, open in front
    for (const s of [1, -1]) for (const [a0, a1, puff] of [[0.62, 1.5, 0.06], [1.42, 2.36, 0.075], [2.28, 3.2, 0.06]]) {
      const at_ = (u, v) => { const a = s * lerp(a0, a1, u), out = Math.sin(Math.PI * u) ** 0.7 * Math.sin(Math.PI * Math.min(1, v * 0.9 + 0.05)) * puff, w = lerp(0.128, 0.292, v ** 0.8) + out, d = lerp(0.098, 0.215, v ** 0.8) + out; return [Math.sign(Math.sin(a)) * Math.abs(Math.sin(a)) ** 0.85 * w, waist + 0.016 - v * 0.17 - Math.sin(Math.PI * u) * v * 0.05, Math.cos(a) * d]; };
      const grid = [...Array(7)].map((_, j) => [...Array(9)].map((_, i) => at_(i / 8, 1 - j / 6))); b.loft(s > 0 ? grid : grid.map((q) => [...q].reverse()), 0xf6ead9, { closed: false, lo: 0.9, hi: 1.02, tint: 0.02, ink: 0.7, paint: (x, _y, z) => { const a = Math.abs(Math.atan2(x / 1.3, z)); return Math.floor(a * 9) % 2 ? [0.5, 0.74, 0.9] : [1, 1, 1]; } });
      const e = at_(0, 1), f = at_(1, 1); for (const q of a0 < 1 ? [e, f] : [f]) bow(b, q[0], q[1] + 0.01, q[2], 0.027, PINK, { ry: Math.atan2(q[0], q[2]), tails: 0.8 }); }
    // --- bodice, stomacher, a ladder of bows that get smaller downwards ---
    on(1); b.loft([oval(14, waist - 0.005, 0.124, 0.096, 0.092), oval(14, waist + 0.1, 0.134, 0.108, 0.1), oval(14, y.arm - 0.1, 0.156, 0.126, 0.108), oval(14, y.arm - 0.02, 0.158, 0.112, 0.106)], 0xf0dfcb, { lo: 0.9, hi: 1.05, tint: 0.03 });
    b.loft([[waist - 0.05, 0.006, 0.108], [waist + 0.06, 0.04, 0.108], [y.arm - 0.1, 0.07, 0.126], [y.arm - 0.03, 0.074, 0.116]].map(([h, w, z]) => [-1, -0.5, 0, 0.5, 1].map((u) => [u * w, h, z + 0.006 - u * u * 0.018])), PINK, { closed: false, lo: 0.92, ink: 0.7, tint: 0.03 });
    [[0.034, 0.215], [0.028, 0.15], [0.022, 0.098]].forEach(([s, h], i) => bow(b, 0, waist + h - 0.05, 0.124 + (i === 0 ? 0.008 : 0), s, [DEEP, 0xea8fa2, PINK][i], { tails: i === 2 ? 0.7 : 0.25 }));
    b.loft([oval(14, waist - 0.014, 0.13, 0.102, 0.098), oval(14, waist + 0.016, 0.13, 0.102, 0.098)], NAVY, { ink: 0.6 });
    // the sailor collar: square behind, a V in front, two lines along its edge
    const collar = (grow, lift) => { const back = [...Array(6)].map((_, i) => lerp(-0.155, 0.155, i / 5)), Z = (x) => -D * 1.04 - 0.012 + Math.abs(x) * 0.16; return [back.map((x) => [x * grow, y.arm - 0.155 - lift, Z(x) - 0.022]), back.map((x) => [x * grow, y.arm - 0.05, Z(x) - 0.012 - lift]), back.map((x) => [x * 0.98 * grow, y.arm + 0.028 + lift, -D * 0.68 + Math.abs(x) * 0.15]), back.map((x) => [x * 0.44, y.neck + 0.012, -0.056])]; };
    b.loft(collar(1, 0).reverse(), SEA, { closed: false, lo: 0.9, hi: 1.08, ink: 0.8, tint: 0.03, gloss: -1 }); for (const [q, t] of [[0.018, 0.009], [0.036, 0.007]]) b.bar([-0.155 + q, y.arm - 0.155 + q, -D * 1.04 - 0.022], [0.155 - q, y.arm - 0.155 + q, -D * 1.04 - 0.022], t / 2, PEARL, { ink: 0, seg: 4, lo: 1 });
    for (const s of [1, -1]) { const E = [[0.052, y.neck + 0.014, -0.04], [0.148, y.arm + 0.054, -0.045], [0.174, y.arm + 0.036, 0.03], [0.146, y.arm - 0.02, 0.122], [0.012, y.arm - 0.128, 0.15]], I = [[0.046, y.neck + 0.024, -0.03], [0.062, y.neck + 0.012, 0.02], [0.068, y.arm + 0.046, 0.086], [0.046, y.arm - 0.004, 0.122], [0.006, y.arm - 0.1, 0.146]], f = (L) => L.map(([x, h, z]) => [s * x, h, z]); b.loft(s > 0 ? [f(I), f(E)] : [f(E), f(I)], SEA, { closed: false, lo: 0.94, hi: 1.06, ink: 0.8, gloss: -1, tint: 0.03 }); for (const q of [0.18, 0.34]) for (let i = 0; i < 4; i++) { const p = (j) => f(E)[j].map((v, c) => lerp(v, f(I)[j][c], q) + (c === 2 ? 0.003 : c === 1 ? 0.004 : 0)); b.bar(p(i), p(i + 1), 0.0035, PEARL, { ink: 0, seg: 4, lo: 1 }); } }
    b.loft([oval(12, y.neck + 0.008, 0.061, 0.066, 0.058), oval(12, y.neck + 0.03, 0.059, 0.064, 0.056)], PINK, { ink: 0.5 }); b.ball(0.012, 0, y.neck + 0.004, 0.07, PEARL, { detail: 1, gloss: 0.8, ink: 0.5 });
    // --- sleeves: a puff, then lace falling from the elbow ---
    for (const [s, a, f] of [[1, 3, 4], [-1, 5, 6]]) { const x = s * (W - 0.005), e = s * (W + 0.05); on(a).loft([[-0.11, 0.05], [-0.085, 0.078], [-0.03, 0.094], [0.02, 0.078], [0.045, 0.04]].map(([h, w], i) => ring(16, (q) => { const g = 1 + 0.06 * Math.sin(q * 8) * (i > 0 && i < 4 ? 1 : 0); return [lerp(x, e, 0.35) + Math.sin(q) * w * g, y.arm + h, Math.cos(q) * w * g]; })), 0xf0e0cf, { cap1: true, lo: 0.84, ink: 0.8, tint: 0.03 }); b.loft([oval(9, y.arm - 0.13, 0.05, 0.052, 0.05, lerp(x, e, 0.6)), oval(9, y.arm - 0.105, 0.052, 0.054, 0.052, lerp(x, e, 0.55))], SEA, { ink: 0.5 });
      on(f); const el = y.arm - up; [[0.0, 0.056, 0.05, 0xf1e2d2], [-0.03, 0.072, 0.055, 0xf6ecdf], [-0.06, 0.088, 0.05, 0xf1e2d2]].forEach(([h, w, len, c], i) => b.loft([ring(20, (q) => { const g = 1 + 0.1 * Math.sin(q * 7 + i); return [e + Math.sin(q) * w * g, el + h - len + 0.008 * Math.sin(q * 7 + i), Math.cos(q) * w * g]; }), ring(20, (q) => [e + Math.sin(q) * 0.047, el + h + 0.012, Math.cos(q) * 0.049])], c, { lo: 0.9, ink: 0.6, tint: 0.03 }));
      b.loft([ring(20, (q) => [e + Math.sin(q) * 0.046, el - 0.05, Math.cos(q) * 0.048]), ring(20, (q) => { const g = 1 + 0.1 * Math.sin(q * 7 + 2); return [e + Math.sin(q) * 0.0865 * g, el - 0.108 + 0.008 * Math.sin(q * 7 + 2), Math.cos(q) * 0.0865 * g]; })], 0xdccbbf, { ink: 0, tint: 0.03, lo: 0.95 }); // its lining, seen when an arm is up
       bow(b, e, el + 0.006, 0.056, 0.02, PINK, { tails: 0.6 }); }
    for (const [s, i] of [[1, 8], [-1, 10]]) { on(i); bow(b, s * W * 0.42, 0.13, 0.085, 0.022, PINK, { tails: 0.3 }); }
    // --- head ---
    on(2); const P = (x, yy, z) => [x * k, Y + yy * k, z * k];
    // the pouf: hair over a cushion, in waves, leaning back a little
    const Q = [[0.17, 0.106, 0.084, -0.016], [0.215, 0.124, 0.104, -0.014], [0.275, 0.138, 0.114, -0.02], [0.335, 0.136, 0.112, -0.03], [0.39, 0.112, 0.094, -0.042], [0.425, 0.066, 0.056, -0.052]];
    b.loft(Q.map(([h, w, d, z], j) => ring(22, (a) => { const g = 1 + 0.045 * Math.sin(a * 9 + j * 0.9), c = Math.cos(a), lift = j === 0 ? 0.04 * Math.max(0, c) : 0; return P(Math.sin(a) * w * g, h + lift, z + c * d * g); })), hair, { cap1: true, lo: 0.86, hi: 1.25, tint: 0.12, gloss: 0.2, ink: 0.9 });
    for (const s of [1, -1]) { // rolled curls at the sides, one over the other, then ringlets
      [[0.19, 0.136, -0.035, 0.034], [0.262, 0.15, -0.05, 0.036], [0.334, 0.14, -0.062, 0.032]].forEach(([h, x, z, w]) => { b.add(new THREE.CylinderGeometry(w * k, w * k, 0.13 * k, 10), at(...P(s * x, h, z), Math.PI / 2 - 0.35, 0, 0), hair, { lo: 0.95, hi: 1.2, ink: 0.8, gloss: 0.25, tint: 0.14 }); b.add(new THREE.CylinderGeometry(w * k * 0.36, w * k * 0.36, 0.134 * k, 8), at(...P(s * x, h, z), Math.PI / 2 - 0.35, 0, 0), 0x1d1419, { ink: 0 }); });
      ringlet(b, ...P(s * 0.108, 0.14, -0.05), 0.36, 0.027, hair, s, [s * 0.035, 0.045]); ringlet(b, ...P(s * 0.07, 0.11, -0.1), 0.42, 0.029, hair, -s, [s * 0.03, -0.05]);
      const T_ = (a, m, c, w) => tuft(b, P(...a), P(...m), P(...c), w * k, 0.5, hair, 0.35); T_([s * 0.05, 0.262, 0.07], [s * 0.1, 0.25, 0.12], [s * 0.108, 0.17, 0.07], 0.02); T_([s * 0.02, 0.262, 0.08], [s * 0.05, 0.285, 0.13], [s * 0.088, 0.215, 0.1], 0.017);
    }
    for (let i = -4; i <= 4; i++) { const u = i / 4, x = u * 0.088; tuft(b, P(x, 0.196 + 0.012 * Math.abs(u), 0.1 - u * u * 0.05), P(x * 1.45, 0.31, 0.15 - u * u * 0.055), P(x * 0.75, 0.415, 0.03 - u * u * 0.03), 0.03 * k, 0.42, hair, 0.28); }
    ringlet(b, ...P(0, 0.12, -0.13), 0.4, 0.033, hair, 1, [0.01, -0.04]);
    // pearls in two swags, a feather, and the ship on top of it all
    for (const [h0, dip, w, d, z] of [[0.33, 0.05, 0.141, 0.118, -0.028], [0.385, 0.035, 0.12, 0.1, -0.038]]) for (let i = 0; i <= 14; i++) { const a = (i / 14 - 0.5) * 2.5; b.ball(0.0075, ...P(Math.sin(a) * w, h0 - dip * Math.cos(a * 1.25), z + Math.cos(a) * d + 0.004), PEARL, { detail: 1, gloss: 0.7, ink: 0.3 }); }
    for (const [dx, c, len] of [[0, 0xffffff, 1], [0.022, PINK, 0.8]]) b.loft([[0, 0.006], [0.25, 0.026], [0.55, 0.036], [0.85, 0.026], [1, 0.004]].map(([t, w]) => { const q = P(-0.1 - dx - t * 0.08 * len, 0.33 + t * 0.2 * len - t * t * 0.03, -0.05 - t * t * 0.09); return [[-w, 0], [0, 0.007], [w, 0], [0, -0.007]].map(([u, v]) => [q[0] + u * 0.6, q[1] + u * 0.5, q[2] + v + u * 0.4]); }), c, { cap0: true, cap1: true, ink: 0.6, tint: 0.04, lo: 0.92 });
    { const m = at(...P(0.012, 0.452, -0.045), 0, 0.95, 0.07).scale(new THREE.Vector3(1.2, 1.2, 1.2)), put = (g, x, h, z, c, o = {}) => b.add(g, m.clone().multiply(at(x, h, z, o.rx, o.ry, o.rz)), c, { ink: 0.6, tint: 0.04, lo: 0.9, ...o });
      const hull = [[-0.075, 0.012, 0.03], [-0.045, 0.028, 0.02], [0, 0.033, 0.016], [0.045, 0.026, 0.02], [0.085, 0.003, 0.034]]; b.loft(hull.map(([z, w, t]) => [[w, t, z], [w * 0.6, -0.014, z * 0.9], [-w * 0.6, -0.014, z * 0.9], [-w, t, z]].reverse().map((v) => new THREE.Vector3(...v).applyMatrix4(m).toArray())), 0x8a5530, { cap0: true, cap1: true, ink: 0.7, lo: 0.8 });
      for (const [z, h] of [[-0.03, 0.12], [0.028, 0.135]]) { put(new THREE.CylinderGeometry(0.003, 0.004, h, 5), 0, 0.016 + h / 2, z, DARK, { ink: 0.3 }); for (const [u, w] of [[0.4, 0.062], [0.78, 0.045]]) put(new THREE.IcosahedronGeometry(w / 2, 1).scale(1.05, 0.78, 0.34), 0, 0.02 + h * u, z + 0.001, u < 0.5 ? CREAM : PINK, { ink: 0.5 }); } put(new THREE.BoxGeometry(0.002, 0.016, 0.03), 0, 0.158, 0.012, DEEP, { ink: 0.3 });
      for (let i = 0; i < 9; i++) { const a = i / 9 * TAU; put(new THREE.IcosahedronGeometry(0.02, 1).scale(1, 0.6, 1), Math.sin(a) * 0.045, -0.012, Math.cos(a) * 0.085, i % 3 ? 0xbfe0ea : 0xffffff, { ink: 0.3 }); } } // sitting in a little foam
    bow(b, ...P(0.118, 0.3, 0.05), 0.036, PINK, { ry: 0.7, rz: -0.25, tails: 0.9 }); for (const [x, h, z, c] of [[0.085, 0.272, 0.095, 0xffe0a0], [-0.1, 0.285, 0.085, MINT], [-0.07, 0.262, 0.105, PINK]]) { for (let i = 0; i < 5; i++) { const a = i / 5 * TAU; b.ball(0.009, ...P(x + Math.cos(a) * 0.009, h + Math.sin(a) * 0.009, z), c, { detail: 1, ink: 0.3, sz: 0.5 }); } b.ball(0.006, ...P(x, h, z + 0.006), GOLD, { ink: 0 }); }
    // eyes: larger and darker than the others', lashes up at the corner
    for (const s of [1, -1]) { const e = (w, h, d, x, yy, z, c, o = {}) => b.box(w * k, h * k, d * k, ...P(s * x, yy, z), c, { ink: 0, tint: 0, lo: 1, hi: 1, edge: false, ...o });
      e(0.05, 0.041, 0.008, 0.043, 0.145, 0.0865, 0xfffaf2); e(0.031, 0.04, 0.005, 0.042, 0.145, 0.0915, 0x5b3325); e(0.017, 0.02, 0.004, 0.042, 0.143, 0.0945, 0x1a1216); e(0.011, 0.011, 0.004, 0.035, 0.154, 0.0965, 0xffffff, { glow: 1 }); e(0.007, 0.006, 0.004, 0.049, 0.134, 0.0965, 0xffe7d6, { glow: 1 }); e(0.056, 0.007, 0.012, 0.045, 0.169, 0.0885, 0x1a1216, { rz: 0 }); e(0.016, 0.006, 0.01, 0.074, 0.173, 0.08, 0x1a1216, { rz: s * 0.55 }); e(0.03, 0.014, 0.004, 0.064, 0.098, 0.0855, 0xf29a94); }
    on(11); for (const s of [1, -1]) b.box(0.056 * k, 0.037 * k, 0.005, ...P(s * 0.044, 0.145, 0.099), 0xdba384, { ink: 0, tint: 0, lo: 1, hi: 1 });
  } };
}

// --- what a story changes on a person ---
// After the lamp's story everybody has a pale edge at the collar. [height
// from the neck, width, front, back], fitted over what each of them wears.
const TRIM = { stove: [0.016, 0.078, 0.082, 0.07], helm: [0.022, 0.1, 0.098, 0.082], net: [0.034, 0.088, 0.098, 0.082], lamp: [0.022, 0.096, 0.13, 0.11], mute: [0.03, 0.106, 0.112, 0.1] };
// told: ids of finished stories. coat: what the net mender has on: null for
// his oilskin, 'six' the patched coat, 'cut' the same with your piece missing.
export function dressOf(id, { told = [], coat = null } = {}) {
  if (id === 'chum') return chumDress(); const base = id === 'net' && coat ? netDress('six', coat !== 'cut') : null, edge = told.includes('lamp') && TRIM[id], lit = id === 'helm' && told.includes('chum'); if (!edge && !lit) return base;
  return { look: base?.look ?? {}, sew(q) {
    base?.sew(q); const { b, on, oval, y, k, Y } = q;
    if (edge) { const [h, w, f, d] = edge; on(1).loft([oval(14, y.neck + h - 0.014, w * 1.08, f * 1.08, d * 1.08), oval(14, y.neck + h + 0.012, w, f, d), oval(14, y.neck + h + 0.014, w * 0.84, f * 0.84, d * 0.84)], 0xfffdf6, { lo: 1, hi: 1.1, ink: 0.7, tint: 0.02 }); }
    if (lit) { const p = [0.04 * k + 0.03, Y + 0.052 * k + 0.014, 0.095 * k + 0.11]; on(2).ball(0.0165, ...p, 0xff9b45, { glow: 1, ink: 0.3, sy: 0.7 }); for (const [dx, h, r] of [[0.012, 0.035, 0.009], [0.034, 0.07, 0.014], [0.05, 0.12, 0.02]]) b.ball(r, p[0] + dx, p[1] + h, p[2] + 0.01, 0xf3ead8, { ink: 0.35, lo: 1, hi: 1.1 }); }
  } };
}

// --- what a story leaves on deck ---
// told: ids. One painted mesh and one ink mesh for all of it, or null.
export function keepsakes(told = []) {
  const has = (id) => told.includes(id); if (!['stove', 'helm', 'mute', 'chum'].some(has)) return null; const b = new Build(78), from = ([x, z], draw) => { b.base = at(x, 0, z); draw(); b.base = null; };
  if (has('stove')) from(shift(THING.stove), () => { b.bar([1.62, 0.86, -2.68], [1.62, 1.66, -2.68], 0.02, WOOD); b.bar([2.3, 0.86, -2.68], [2.3, 1.66, -2.68], 0.02, WOOD); b.bar([1.56, 1.62, -2.68], [2.36, 1.62, -2.68], 0.018, WOOD); // a rail of cards over the shelf, the newest in front
    for (const [x, c, rz, h] of [[1.7, 0xf1e4c4, 0.05, 0.24], [2.22, 0xf0dcc0, -0.06, 0.24], [1.96, 0xfffdf6, 0.02, 0.34]]) { const w = h * 0.82, y = 1.6 - h / 2, z = -2.655; b.box(w, h, 0.012, x, y, z, c, { rz, lo: 0.96, ink: 0.9 }); b.box(w, h * 0.16, 0.014, x, y + h * 0.36, z + 0.002, c === 0xfffdf6 ? PINK : 0xd6b04c, { rz, ink: 0 }); for (let i = 0; i < 3; i++) b.box(w * (0.72 - i * 0.12), h * 0.05, 0.004, x - w * 0.05 * i, y + h * (0.12 - i * 0.17), z + 0.008, 0x5a4a44, { rz, ink: 0 }); b.ball(0.016, x, y + h * 0.46, z + 0.014, 0xb8322a, { ink: 0.3 }); }
  });
  if (has('helm')) from(shift([0.9, -5.55]), () => { const x = 1.02, z = -5.55; b.cyl(0.2, 0.2, 0.055, x, 0.5, z, 0xb06a3e, { seg: 12 }); b.cyl(0.205, 0.205, 0.02, x, 0.535, z, 0x3e7f86, { seg: 12, ink: 0.5 }); for (let i = 0; i < 4; i++) { const a = i / 4 * TAU + 0.78, p = [x + Math.sin(a) * 0.19, 0, z + Math.cos(a) * 0.19]; b.bar(p, [x + Math.sin(a) * 0.13, 0.48, z + Math.cos(a) * 0.13], 0.022, DARK); b.add(new THREE.TorusGeometry(0.036, 0.013, 5, 9).rotateX(Math.PI / 2), at(p[0], 0.05, p[2]), ROPE, { ink: 0.5 }); b.bar([p[0], 0.05, p[2]], [x + Math.sin(a) * 0.36, 0.01, z + Math.cos(a) * 0.36], 0.011, ROPE, { ink: 0.4 }); } b.add(new THREE.TorusGeometry(0.16, 0.012, 5, 16).rotateX(Math.PI / 2), at(x, 0.24, z), ROPE, { ink: 0.4 }); });
  if (has('mute')) { const z = 3.2 * 1.35, x = inner(z) - 0.03, h = gunwale(z) - 0.2; b.box(0.05, 0.3, 0.52, x, h, z, 0xb58a5a, { plank: 0.15 }); b.cyl(0.06, 0.06, 0.012, x - 0.03, h + 0.02, z - 0.08, 0xe0bd8a, { rz: Math.PI / 2, seg: 12, ink: 0.4 }); for (const s of [1, -1]) b.bar([x, h + 0.14, z + s * 0.2], [x + 0.03, gunwale(z) + 0.05, z + s * 0.2], 0.01, ROPE, { ink: 0.4 }); const q = z + 0.34; b.bar([x, gunwale(z) + 0.02, q], [x - 0.02, h - 0.03, q], 0.006, ROPE, { ink: 0.3, seg: 4 }); b.bar([x - 0.02, h - 0.02, q], [x - 0.02, h - 0.2, q], 0.014, WOOD); b.cyl(0.035, 0.035, 0.1, x - 0.02, h - 0.21, q, WOOD, { rx: Math.PI / 2, seg: 8 }); }
  if (has('chum')) { const y = 2.02, z = MAIN, RIBBON = 0xff8270, opt = { lo: 1.25, hi: 1.3 }; /* it hangs in the blue shade of the sail: warmer than it should look */ b.cyl(0.225, 0.225, 0.07, 0, y, z, RIBBON, { seg: 12, ...opt }); bow(b, -0.05, y, z + 0.235, 0.1, RIBBON, { tails: 1.5, opt }); bow(b, 0, y, z - 0.235, 0.1, RIBBON, { ry: Math.PI, tails: 1.5, opt }); }
  return b.done();
}
