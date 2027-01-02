// Two who keep a border, generic and made here: a roadside Tudigong shrine, no
// taller than a child, and a Shigandang stone. Front is +z, the ground y = 0.
// `m` painted stone and wood, `gleam` the same with a shine, `glow` lit, `sign`
// on the crossing's sheet of signs. What they mean and who says so: docs/ASSETS.md.
import { Mesher, block, loft } from '../js/geo.js';
import { rgb, shade } from '../ebb/js/build.js';
import { cube, rod } from '../border/js/town.js';
import { rect } from '../border/js/signs.js';

const STONE = rgb(0x8f8a7e), DARK = rgb(0x5f5b54), RED = rgb(0xa8322a), TILE = rgb(0xb5563a), GOLD = rgb(0xc79a3e), WHITE = rgb(0xe9e4d8), SKIN = rgb(0xc98f6d), BRONZE = rgb(0x6b5a3a);
const ball = (m, x, y, z, r, c, k = 1) => loft(m, [[x, y - r * k, z, 0.004, 0.004], [x, y - r * k * 0.7, z, r * 0.71, r * 0.71], [x, y, z, r, r], [x, y + r * k * 0.7, z, r * 0.71, r * 0.71], [x, y + r * k, z, 0.004, 0.004]], c, 10, 'y');
const plain = (q) => { q.t.fill(0); return q; };
const kit = () => ({ m: new Mesher(), gleam: new Mesher(), glow: new Mesher(), sign: new Mesher() });

export function shrine() {
  const k = kit(), { m, gleam, glow, sign } = k;
  cube(m, 0, 0.09, 0.1, 1.66, 0.18, 1.3, DARK); cube(m, 0, 0.3, -0.06, 1.4, 0.26, 0.92, STONE); cube(m, 0, 0.45, 0.02, 1.5, 0.05, 1.08, shade(STONE, 1.15));
  cube(m, 0, 0.86, -0.46, 1.3, 0.8, 0.08, STONE); for (const s of [1, -1]) { cube(m, s * 0.62, 0.86, -0.16, 0.08, 0.8, 0.62, STONE); loft(gleam, [[s * 0.62, 1.27, 0.34, 0.05, 0.05], [s * 0.62, 0.47, 0.34, 0.06, 0.06]], RED, 10, 'y'); cube(m, s * 0.62, 0.5, 0.34, 0.16, 0.07, 0.16, STONE); }
  cube(m, 0, 1.25, 0.3, 1.5, 0.12, 0.1, RED); cube(m, 0, 1.3, -0.08, 1.46, 0.06, 0.86, shade(RED, 0.6));
  { const q = new Mesher(), w = 0.66, h = w * 180 / 520; q.quad([-w / 2, -h / 2, 0], [w / 2, -h / 2, 0], [w / 2, h / 2, 0], [-w / 2, h / 2, 0], [1, 1, 1], rect('earth')); const b = sign.p.length / 3; q.p.forEach((v, i) => sign.p.push(v + [0, 1.25, 0.357][i % 3])); sign.n.push(...q.n); sign.t.push(...q.t); sign.c.push(...q.c); sign.i.push(...q.i.map((i) => i + b)); }

  // The roof: two slopes, tiles in rows, and a ridge that turns up at its ends.
  const N = 12, W = 1.02, up = (x) => 0.2 * Math.abs(x / W) ** 2.6, at = (x, t, s) => [x, 1.72 - t * 0.36 - t * (1 - t) * 0.07 + up(x), -0.08 + s * t * 0.72], q = new Mesher();
  for (let i = 0; i < N; i++) { const a = (i / N * 2 - 1) * W, b = ((i + 1) / N * 2 - 1) * W; for (let j = 0; j < 4; j++) for (const s of [1, -1]) { const u = j / 4, v = (j + 1) / 4, P = [at(a, v, s), at(b, v, s), at(b, u, s), at(a, u, s)], D = P.map(([x, y, z]) => [x, y - 0.035, z]); s > 0 ? (q.quad(...P, TILE), q.quad(D[1], D[0], D[3], D[2], shade(TILE, 0.5))) : (q.quad(P[1], P[0], P[3], P[2], TILE), q.quad(...D, shade(TILE, 0.5))); } }
  gleam.take(plain(q)); for (let i = 0; i <= N; i++) { const x = (i / N * 2 - 1) * W; for (const s of [1, -1]) for (let j = 0; j < 4; j++) rod(gleam, at(x, j / 4, s), at(x, (j + 1) / 4, s), 0.035, shade(TILE, 0.78)); }
  for (let i = 0; i < N; i++) { const p = (v) => { const x = (v / N * 2 - 1) * (W + 0.1); return [x, 1.76 + up(x) * 1.5, -0.08]; }; rod(m, p(i), p(i + 1), 0.085, i % 2 ? shade(TILE, 1.1) : rgb(0x3f6f64)); } ball(gleam, 0, 1.87, -0.08, 0.07, GOLD);

  // A red cloth, hung along the lintel. Nobody can say who changes it.
  for (let i = 0; i < 9; i++) { const a = -0.56 + i * 0.1245, d = (i % 2) * 0.014; cube(m, a + 0.062, 1.11, 0.34 + d, 0.1245, 0.17, 0.008, shade(RED, 1.05 + (i % 2) * 0.16)); cube(m, a + 0.062, 1.02, 0.342 + d, 0.1245, 0.022, 0.01, GOLD); }

  // Himself: seated, an ingot in one hand, a staff in the other.
  const Z = -0.2; cube(m, 0, 0.53, Z - 0.02, 0.5, 0.1, 0.4, rgb(0x6d2f22)); loft(gleam, [[0, 1.0, Z - 0.03, 0.08, 0.07], [0, 0.95, Z - 0.02, 0.15, 0.11], [0, 0.78, Z, 0.17, 0.15], [0, 0.66, Z + 0.06, 0.23, 0.2], [0, 0.57, Z + 0.07, 0.24, 0.21]], (i) => (i === 3 ? GOLD : rgb(0xb07a2a)), 12, 'y');
  ball(gleam, 0, 1.065, Z, 0.082, SKIN, 1.1); loft(gleam, [[0, 1.05, Z + 0.06, 0.055, 0.03], [0, 0.97, Z + 0.1, 0.045, 0.026], [0, 0.86, Z + 0.13, 0.006, 0.006]], WHITE, 8, 'y'); loft(gleam, [[0, 1.2, Z - 0.02, 0.05, 0.05], [0, 1.13, Z - 0.01, 0.088, 0.088], [0, 1.1, Z - 0.01, 0.09, 0.09]], rgb(0x2b2320), 10, 'y'); for (const s of [1, -1]) cube(m, s * 0.12, 1.14, Z - 0.03, 0.09, 0.035, 0.012, GOLD);
  for (const s of [1, -1]) ball(gleam, s * 0.15, 0.8, Z + 0.16, 0.036, SKIN); ball(gleam, 0.15, 0.845, Z + 0.17, 0.05, GOLD, 0.6); rod(m, [-0.17, 0.56, Z + 0.2], [-0.15, 1.12, Z + 0.13], 0.022, rgb(0x5b3b22));

  // What people leave: a pot of sticks, two red lamps, oranges, three cups.
  loft(gleam, [[0, 0.66, 0.42, 0.115, 0.1], [0, 0.63, 0.42, 0.1, 0.088], [0, 0.55, 0.42, 0.11, 0.096], [0, 0.49, 0.42, 0.06, 0.055]], BRONZE, 12, 'y'); cube(m, 0, 0.64, 0.42, 0.17, 0.01, 0.14, rgb(0x9a948a));
  for (const [x, z, l] of [[-0.03, 0.42, 0.24], [0.005, 0.44, 0.27], [0.035, 0.41, 0.22], [0.06, 0.44, 0.13]]) { rod(m, [x, 0.64, z], [x * 1.5, 0.64 + l, z], 0.008, RED); cube(glow, x * 1.5, 0.645 + l, z, 0.012, 0.016, 0.012, [2.6, 0.9, 0.3]); }
  for (const s of [1, -1]) { cube(m, s * 0.42, 0.51, 0.4, 0.09, 0.06, 0.09, GOLD); loft(glow, [[s * 0.42, 0.7, 0.4, 0.004, 0.004], [s * 0.42, 0.66, 0.4, 0.03, 0.03], [s * 0.42, 0.57, 0.4, 0.036, 0.036], [s * 0.42, 0.54, 0.4, 0.02, 0.02]], [1.7, 0.16, 0.08], 8, 'y'); }
  for (const [x, y, z] of [[0.23, 0.52, 0.4], [0.3, 0.52, 0.44], [0.265, 0.575, 0.42]]) ball(gleam, x, y, z, 0.038, rgb(0xd87a22)); for (let i = 0; i < 3; i++) loft(gleam, [[-0.29 + i * 0.06, 0.52, 0.45, 0.022, 0.022], [-0.29 + i * 0.06, 0.48, 0.45, 0.014, 0.014]], WHITE, 8, 'y');
  plain(m); plain(gleam); plain(glow); return { ...k, half: [0.72, 0.84] };
}

// A slab with three characters on both faces, leaning until somebody minds.
export function stele() {
  const k = kit(), { m, sign } = k, w = 0.27, d = 0.11, n = 8, ring = (z) => { const out = [[-w, 0.0, z], [w, 0.0, z]]; for (let i = 0; i <= n; i++) { const a = i / n * Math.PI; out.push([Math.cos(a) * w, 1.18 + Math.sin(a) * 0.17, z]); } return out; }, F = ring(d), B = ring(-d), q = new Mesher();
  for (let i = 1; i < F.length - 1; i++) { q.quad(F[0], F[i], F[i + 1], F[i + 1], STONE); q.quad(B[0], B[i + 1], B[i], B[i], STONE); } for (let i = 0; i < F.length; i++) { const j = (i + 1) % F.length; q.quad(F[i], B[i], B[j], F[j], shade(STONE, 0.82)); } m.take(plain(q));
  for (const s of [1, -1]) { const g = new Mesher(), W = 0.21, a = 0.2, b = 1.27, z = s * (d + 0.004); s > 0 ? g.quad([-W, a, z], [W, a, z], [W, b, z], [-W, b, z], [1, 1, 1], rect('stele')) : g.quad([W, a, z], [-W, a, z], [-W, b, z], [W, b, z], [1, 1, 1], rect('stele')); sign.take(g); }
  block(m, 0, 0.05, 0, 0.86, 0.1, 0.5, DARK); for (const [x, z, r] of [[-0.42, 0.22, 0.13], [0.4, -0.2, 0.15], [0.46, 0.2, 0.1], [-0.38, -0.24, 0.1]]) ball(m, x, r * 0.5, z, r, shade(DARK, 1.2), 0.7);
  plain(m); return { ...k, half: [0.36, 0.34] };
}
