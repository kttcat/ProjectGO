// Five corners of Hong Kong that have no business standing side by side: a
// painted slope, a hollow tower, a row of round holes, a street of pastel
// houses and a fishing village by the water. Built in code from what each
// place is known for, placed by eye, never measured; the pictures on the
// walls are our own. All of it goes into the camp's shared batches, so the
// five of them add no draw of their own. Camp space: x along the road, z out
// to sea, y up.
import { clamp, hash } from './config.js';
import { Mesher, bar, block } from './geo.js';

const PI = Math.PI, shade = (c, k) => c.map((v) => v * k);
const CREAM = [0.56, 0.47, 0.34], INK = [0.02, 0.05, 0.07], DEEP = [0.022, 0.08, 0.2], AQUA = [0.07, 0.3, 0.33], CORAL = [0.58, 0.12, 0.07], OCHRE = [0.66, 0.33, 0.05], ROSE = [0.6, 0.24, 0.24];
const WHITE = [0.5, 0.49, 0.45], STONE = [0.17, 0.163, 0.15], CONC = [0.15, 0.148, 0.14], GLASS = [0.022, 0.03, 0.038], IRON = [0.05, 0.055, 0.06], PIPE = [0.14, 0.33, 0.42], LEAF = [0.055, 0.15, 0.05], POT = [0.34, 0.13, 0.07], WARM = [0.62, 0.34, 0.13], COOL = [0.42, 0.5, 0.52];

// Plan of the place, shared by the builder, the walker and the tests.
export const HILL = { x: [-45, -31], z: [-3, 6.3], top: 1.9 };
export const RAMP = { x: [-31, -19], z: [-2.5, 1.2] };
export const HOLES = { x: -24, z: [10, 12, 14, 16, 18, 20], w: 3.7, h: 3.35, r: 1.34, y: 1.42, t: 0.26 };
export const TOWER = { x: [31, 55], z: [-0.3, 23.7], half: 5, deep: 1.5, floors: 27, ground: 3.4, storey: 2.7, door: [10.4, 13] };
const CX = (TOWER.x[0] + TOWER.x[1]) / 2, CZ = (TOWER.z[0] + TOWER.z[1]) / 2;
const SHEK = [
  { x: -43, w: 3.5, n: 2, c: [0.2, 0.43, 0.33], door: [0.5, 0.36, 0.1], lit: [2] },
  { x: -38.9, w: 3.9, n: 3, c: [0.2, 0.38, 0.52], door: [0.03, 0.13, 0.36], lit: [0], bell: true },
  { x: -34.95, w: 3.5, n: 2, c: [0.56, 0.27, 0.27], door: [0.44, 0.44, 0.4], lit: [1, 2] },
].map((h) => ({ z: -0.75, d: 3.9, y: HILL.top, ...h }));
const MAWAN = [
  { x: -42.7, w: 3.3, d: 3.9, n: 2, c: [0.5, 0.05, 0.04], door: [0.5, 0.34, 0.05], lit: [2] },
  { x: -39.2, w: 3.3, d: 4.3, n: 3, c: [0.6, 0.33, 0.03], door: [0.03, 0.2, 0.3], lit: [1, 4] },
  { x: -34.7, w: 3.1, d: 3.8, n: 2, c: [0.03, 0.14, 0.38], door: [0.5, 0.1, 0.06], lit: [0] },
  { x: -31.3, w: 3.3, d: 4.1, n: 3, c: [0.05, 0.28, 0.2], door: [0.55, 0.45, 0.3], lit: [3], painted: true },
].map((h) => ({ z: 14.3, y: 0, base: 2.5, ...h }));
export const GAP = [-26.8, -24.3]; // of the red line, still to be painted
export const STELE = [-34.1, 18.7], PLINTH = [CX, CZ, 1.8, 0.35];

// Names of the light pairs, two lamps to each piece.
export const SPACES = ['mural', 'holes0', 'holes1', 'holes2', 'shek0', 'shek1', 'shek2', 'mawan0', 'mawan1', 'mawan2', 'gable', 'court'];
// Faces that answer to something. Glow: the bell, the buoy, one code per floor.
// Solid: paint that is not on the wall yet.
export const TAG = { bell: 6, slow: 7, floor: 10, wet: 1 };

const rise = (x) => clamp((RAMP.x[1] - x) / (RAMP.x[1] - RAMP.x[0])) * HILL.top;
const part = (m, kind, flick = 0) => ({ node: 'corner', mat: 'corner', kind, flick, pos: m.p, nor: m.n, col: m.c, idx: m.i });
const lamp = (p, c, cd, range = 8) => ({ name: 'light_0', p, c, cd, range, aim: [0, -1, 0], cut: -2 });
const TUNGSTEN = [1, 0.47, 0.16], SODIUM = [1, 0.36, 0.07], TUBE = [0.72, 0.9, 1];

// --- Painting on walls ---------------------------------------------------
// `at(u, v, k)`: right, up and how many coats of paint off the wall.
const facingSea = (z) => (u, v, k) => [u, v, z + k * 0.006], facingEast = (x) => (u, v, k) => [x + k * 0.006, v, -u];
const rect = (m, at, u0, v0, u1, v1, k, c) => m.quad(at(u0, v0, k), at(u1, v0, k), at(u1, v1, k), at(u0, v1, k), c);
const ring = (m, at, u, v, r0, r1, a0, a1, n, k, c) => { const p = (r, i) => { const a = a0 + (a1 - a0) * i / n; return at(u + Math.cos(a) * r, v + Math.sin(a) * r, k); }; for (let i = 0; i < n; i++) m.quad(p(r1, i), p(r1, i + 1), p(r0, i + 1), p(r0, i), c); };
const strip = (m, at, u0, u1, n, low, high, k, c) => { for (let i = 0; i < n; i++) { const a = u0 + (u1 - u0) * i / n, b = u0 + (u1 - u0) * (i + 1) / n; m.quad(at(a, low(a), k), at(b, low(b), k), at(b, high(b), k), at(a, high(a), k), c); } };

// Dressed granite, no two stones the same grey.
function masonry(m, at, u0, u1, v0, v1, seed) {
  rect(m, at, u0, v0, u1, v1, 0, shade(STONE, 0.35)); const rows = Math.max(1, Math.round((v1 - v0) / 0.38)), h = (v1 - v0) / rows;
  for (let r = 0; r < rows; r++) for (let u = u0, i = 0; u < u1 - 0.02; i++) { const w = Math.min(u1 - u, 0.46 + hash(i + r * 40, seed) * 0.5); rect(m, at, u + 0.012, v0 + r * h + 0.012, u + w - 0.012, v0 + (r + 1) * h - 0.012, 2, shade(STONE, 0.72 + hash(i + r * 40, seed + 1) * 0.6)); u += w; }
}
function rail(m, a, b, c, gap = 1.3, h = 0.98) {
  const n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[2] - a[2]) / gap)), up = (p, k) => [p[0], p[1] + k, p[2]];
  for (const k of [h, h * 0.52]) bar(m, up(a, k), up(b, k), 0.045, c);
  for (let i = 0; i <= n; i++) { const p = a.map((v, k) => v + (b[k] - v) * i / n); bar(m, p, up(p, h), 0.04, c); }
}
function plant(m, x, y, z, s, seed) { block(m, x, y + 0.14 * s, z, 0.3 * s, 0.28 * s, 0.3 * s, POT, 'd'); for (let i = 0; i < 6; i++) { const a = i * 2.4 + seed, r = (0.14 + hash(i, seed) * 0.16) * s; bar(m, [x, y + 0.26 * s, z], [x + Math.cos(a) * r, y + (0.55 + hash(i, seed + 1) * 0.35) * s, z + Math.sin(a) * r], 0.05 * s, shade(LEAF, 0.7 + hash(i, seed + 2) * 0.7)); } }

// --- The slope -----------------------------------------------------------
// A mural climbs it with whoever is walking. One red line runs the whole way
// up; somebody stopped in the middle of it. Our own picture.
function slope(out) {
  const m = new Mesher(), wet = new Mesher(), g = new Mesher(), [x0, x1] = RAMP.x, [z0, z1] = RAMP.z, L = -33.1, R = -17.6, top = 5.6, at = facingSea(z0);
  block(m, (L + R) / 2, top / 2, z0 - 0.16, R - L, top, 0.31, CREAM, 'd'); block(m, (L + R) / 2, top + 0.05, z0 - 0.14, R - L + 0.1, 0.12, 0.44, CONC);
  for (let i = 0; i < 40; i++) { const a = x0 + (x1 - x0) * i / 40, b = x0 + (x1 - x0) * (i + 1) / 40; m.quad([a, rise(a), z1], [b, rise(b), z1], [b, rise(b), z0], [a, rise(a), z0], shade(CONC, i % 2 ? 0.95 : 0.72)); }
  for (let i = 0; i < 12; i++) { const a = x0 + i, b = a + 1; m.quad([a, 0, z1 + 0.16], [b, 0, z1 + 0.16], [b, rise(b) + 0.2, z1 + 0.16], [a, rise(a) + 0.2, z1 + 0.16], shade(CONC, 0.8 + hash(i, 501) * 0.3)); m.quad([a, rise(a) + 0.2, z1 + 0.16], [b, rise(b) + 0.2, z1 + 0.16], [b, rise(b) + 0.2, z1], [a, rise(a) + 0.2, z1], CONC); m.quad([b, rise(b), z1], [a, rise(a), z1], [a, rise(a) + 0.2, z1], [b, rise(b) + 0.2, z1], CONC); }
  rail(m, [x1, 0.1, z1 + 0.08], [x0, HILL.top + 0.1, z1 + 0.08], PIPE, 1.5);

  const sun = [-27.7, 4.08], n = 44, foot = (u) => rise(u) - 0.02;
  ring(m, at, ...sun, 0, 1.06, 0, PI * 2, 22, 1, OCHRE); ring(m, at, ...sun, 1.2, 1.44, 0, PI * 2, 22, 1, CORAL);
  for (const [u, v, r] of [[-21.1, 4.75, 0.42], [-20.5, 4.9, 0.55], [-19.8, 4.72, 0.36], [-31.9, 4.95, 0.34], [-31.4, 5.05, 0.42]]) ring(m, at, u, v, 0, r, 0, PI * 2, 12, 1, [0.66, 0.64, 0.58]);
  strip(m, at, L, R, n, foot, (u) => 2.55 + rise(u) * 0.55 + 0.55 * Math.sin(u * 0.62 + 1) + 0.2 * Math.sin(u * 1.7), 2, AQUA);
  strip(m, at, L, R, n, foot, (u) => 1.55 + rise(u) * 0.8 + 0.42 * Math.sin(u * 0.83 + 2.4), 3, DEEP);
  for (let row = 0; row < 2; row++) for (let j = 0; j < 16; j++) { const u = L + 0.5 + j + row * 0.5, v = foot(u) + (1 - row) * 0.36; if (u > R - 0.4) continue; const c = [AQUA, ROSE, CREAM][(j + row) % 3]; ring(m, at, u, v, 0, 0.5, 0, PI, 7, 4 + row * 3, c); ring(m, at, u, v, 0, 0.33, 0, PI, 6, 5 + row * 3, INK); ring(m, at, u, v, 0, 0.17, 0, PI, 5, 6 + row * 3, CORAL); }
  const line = (u) => rise(u) + 1.98 + 0.26 * Math.sin(u * 0.95), red = [0.62, 0.035, 0.025], stroke = (q, a, b, k) => strip(q, at, a, b, Math.round((b - a) * 4), (u) => line(u) - 0.1, (u) => line(u) + 0.1, 11, k);
  stroke(m, L + 1.4, GAP[0], red); stroke(m, GAP[1], R - 0.5, red); stroke(wet, ...GAP, red);
  for (let u = -26.6; u < -24.3; u += 0.42) for (const s of [0.1, -0.1]) rect(m, at, u, line(u + 0.1) + s - 0.012, u + 0.2, line(u + 0.1) + s + 0.012, 10, [0.6, 0.58, 0.52]); // chalk
  const v = L + 1.1, y = line(v) + 0.02; rect(m, at, v - 0.52, y, v + 0.5, y + 0.44, 12, red); rect(m, at, v - 0.44, y + 0.24, v + 0.42, y + 0.4, 13, CREAM); for (const u of [v - 0.3, v + 0.3]) ring(m, at, u, y, 0, 0.1, 0, PI * 2, 8, 14, INK);
  const L2 = []; for (const x of [-22.2, -28.6]) { bar(m, [x, top, z0 - 0.1], [x, top + 0.45, z0 + 1.3], 0.06, IRON); block(m, x, top + 0.46, z0 + 1.35, 0.36, 0.08, 0.5, IRON); block(g, x, top + 0.4, z0 + 1.35, 0.26, 0.05, 0.38, [1, 0.62, 0.28]); L2.push(lamp([x, top - 0.1, z0 + 2.1], TUNGSTEN, 15, 10)); }
  out('mural', [part(m, 'solid'), part(wet, 'solid', TAG.wet), part(g, 'glow')], L2);
}

// --- Six round holes -----------------------------------------------------
// Pale blue walls in a row, a circle cut through each, all on one axis.
function holes(out) {
  const { x, z: Z, w, h, r, y, t } = HOLES, C = [0.16, 0.39, 0.5], corner = [[w / 2, h - y], [-w / 2, h - y], [-w / 2, -y], [w / 2, -y]].map(([a, b]) => (Math.atan2(b, a) + PI * 2) % (PI * 2));
  const A = [...Array.from({ length: 36 }, (_, i) => i / 36 * PI * 2), ...corner].sort((a, b) => a - b);
  const rim = (a) => { const c = Math.cos(a), s = Math.sin(a), k = Math.min(Math.abs(c) > 1e-6 ? w / 2 / Math.abs(c) : 1e9, s > 1e-6 ? (h - y) / s : s < -1e-6 ? y / -s : 1e9); return [c * k, s * k]; };
  const lights = [8.7, 13, 15, 17, 19, 21.6];
  for (let pair = 0; pair < 3; pair++) {
    const m = new Mesher(), g = new Mesher();
    for (const z of Z.slice(pair * 2, pair * 2 + 2)) {
      const f = z + t / 2, b = z - t / 2, c = shade(C, 0.94 + hash(Math.round(z), 511) * 0.12);
      for (let i = 0; i < A.length; i++) {
        const a = A[i], e = A[(i + 1) % A.length], P = [x + Math.cos(a) * r, y + Math.sin(a) * r], Q = [x + Math.cos(e) * r, y + Math.sin(e) * r], U = rim(a), V = rim(e);
        m.quad([...P, f], [x + U[0], y + U[1], f], [x + V[0], y + V[1], f], [...Q, f], c); m.quad([...Q, b], [x + V[0], y + V[1], b], [x + U[0], y + U[1], b], [...P, b], c); m.quad([...P, f], [...Q, f], [...Q, b], [...P, b], shade(c, 1.12));
      }
      for (const s of [1, -1]) { const q = [[x + s * w / 2, 0, f], [x + s * w / 2, 0, b], [x + s * w / 2, h, b], [x + s * w / 2, h, f]]; m.quad(...(s > 0 ? q : q.reverse()), c); }
      m.quad([x - w / 2, h, f], [x + w / 2, h, f], [x + w / 2, h, b], [x - w / 2, h, b], c);
    }
    // Beams over the gaps: they rule the floor with shadow in daylight.
    const a = Z[pair * 2] - (pair ? 1 : 1.3), b = Z[pair * 2 + 1] + (pair < 2 ? 1 : 1.3);
    for (const s of [1, -1]) block(m, x + s * (w / 2 - 0.14), h + 0.11, (a + b) / 2, 0.2, 0.22, b - a, C);
    for (let z = a + 0.15; z < b; z += 0.44) block(m, x, h + 0.27, z, w + 0.3, 0.1, 0.09, shade(C, 0.9));
    const two = lights.slice(pair * 2, pair * 2 + 2); for (const z of two) { block(m, x, h + 0.16, z, 0.8, 0.05, 0.14, IRON); block(g, x, h + 0.11, z, 0.7, 0.05, 0.08, pair < 2 ? [0.62, 0.72, 0.76] : [0.9, 0.56, 0.26]); }
    if (pair === 2) { const q = new Mesher(); block(m, x, 0.2, 61, 1.1, 1, 1.1, CORAL); bar(m, [x, 0.6, 61], [x, 1.5, 61], 0.12, IRON); block(q, x, 1.56, 61, 0.34, 0.34, 0.34, [2.4, 0.5, 0.2]); out('buoy', [part(q, 'glow', TAG.slow)], []); }
    out(`holes${pair}`, [part(m, 'solid'), part(g, 'glow')], two.map((z, i) => lamp([x, h - 0.25, z], pair + i < 2 ? TUBE : TUNGSTEN, 4.6, 5)));
  }
}

// --- Village houses ------------------------------------------------------
// Front to the sea. Windows are numbered from the ground up, left to right.
function house(m, g, bell, { x, z, y, w, d, n, c, door, lit, base = 0, bell: rings, painted }, seed) {
  const fh = 2.65, H = n * fh, f = z + d / 2, l = x - w / 2; let count = 0;
  block(m, x, y + H / 2, z, w, H, d, c, 'd'); block(m, x, y + H + 0.16, z, w + 0.14, 0.34, d + 0.14, shade(WHITE, 0.9), 'd'); block(m, x, y + H + 0.335, z, w - 0.2, 0.01, d - 0.2, shade(CONC, 0.7), 'd');
  if (base) { const at = facingSea(f + 0.012), side = facingEast(x + w / 2 + 0.012); masonry(m, at, l, x + w / 2, y, y + base, seed); masonry(m, side, -f, -(z - d / 2), y, y + base, seed + 3); }
  else block(m, x, y + 0.16, z, w + 0.05, 0.32, d + 0.05, shade(c, 0.5), 'd');
  const pane = (cx, cy, ww, hh) => {
    const on = lit.includes(count++), up = rings && cy > y + fh, q = [[cx - ww / 2, cy - hh / 2, f + 0.085], [cx + ww / 2, cy - hh / 2, f + 0.085], [cx + ww / 2, cy + hh / 2, f + 0.085], [cx - ww / 2, cy + hh / 2, f + 0.085]];
    block(m, cx, cy, f + 0.04, ww + 0.18, hh + 0.18, 0.08, WHITE, 'b'); if (up) bell.quad(...q, [0.72, 0.42, 0.17]); else if (on) g.quad(...q, shade(WARM, 0.75 + hash(count, seed) * 0.4)); else m.quad(...q, GLASS);
    block(m, cx, cy, f + 0.1, 0.045, hh, 0.03, WHITE); block(m, cx, cy + hh * 0.17, f + 0.1, ww, 0.045, 0.03, WHITE); block(m, cx, cy - hh / 2 - 0.12, f + 0.13, ww + 0.34, 0.07, 0.26, WHITE);
  };
  block(m, x - w * 0.24, y + 1.05, f + 0.05, 1.04, 2.1, 0.1, WHITE, 'b'); block(m, x - w * 0.24, y + 1.0, f + 0.09, 0.84, 1.98, 0.08, door, 'b'); block(m, x - w * 0.24 + 0.3, y + 1.0, f + 0.15, 0.05, 0.14, 0.05, OCHRE); block(m, x - w * 0.24, y + 0.06, f + 0.3, 1.2, 0.12, 0.55, CONC, 'd');
  block(m, x - w * 0.24, y + 2.42, f + 0.34, 1.3, 0.07, 0.66, shade(c, 0.55)); block(g, x - w * 0.24 + 0.66, y + 1.9, f + 0.12, 0.13, 0.2, 0.14, [1, 0.6, 0.25]);
  pane(x + w * 0.24, y + 1.4, 1.05, 1.15);
  for (let i = 1; i < n; i++) {
    const b = y + i * fh;
    if (i === 1) { block(m, x, b + 0.02, f + 0.44, w * 0.94, 0.13, 0.88, WHITE); const e = f + 0.84, a = l + 0.14, k = x + w / 2 - 0.14; rail(m, [a, b + 0.08, e], [k, b + 0.08, e], base ? IRON : WHITE, 0.3, 0.86); for (const s of [a, k]) bar(m, [s, b + 0.94, f], [s, b + 0.94, e], 0.045, base ? IRON : WHITE); plant(m, l + 0.45, b + 0.08, f + 0.5, 0.8, seed); }
    else block(m, x, b, f + 0.03, w, 0.1, 0.1, WHITE);
    pane(x - w * 0.24, b + 1.45, 0.95, 1.2); pane(x + w * 0.24, b + 1.45, 0.95, 1.2);
  }
  if (rings) { block(m, x - w * 0.24 + 0.72, y + 1.3, f + 0.03, 0.12, 0.2, 0.05, WHITE, 'b'); block(g, x - w * 0.24 + 0.72, y + 1.32, f + 0.06, 0.05, 0.05, 0.03, [1.1, 0.35, 0.12]); } // the bell
  const e = x + w / 2; for (let i = base ? 1 : 0; i < n && !painted; i++) { const b = y + i * fh + 1.45; block(m, e + 0.03, b, z - 0.5, 0.06, 1.1, 0.9, WHITE); block(m, e + 0.05, b, z - 0.5, 0.05, 0.94, 0.74, GLASS); } // the side seen from the camp
  bar(m, [e + 0.07, y, f - 0.25], [e + 0.07, y + H, f - 0.25], 0.08, shade(WHITE, 0.7)); if (!painted) block(m, e + 0.2, y + fh * (n - 1) + 0.6, z + 0.75, 0.36, 0.5, 0.72, shade(WHITE, 0.8)); // pipe, air conditioner
  block(m, x - 0.6, y + H + 0.85, z - 0.9, 0.8, 0.9, 0.8, shade(PIPE, 0.9)); bar(m, [x + 1, y + H + 0.3, z - 1], [x + 1, y + H + 2, z - 1], 0.03, IRON); for (const k of [1.3, 1.6, 1.9]) bar(m, [x + 0.65, y + H + k, z - 1], [x + 1.35, y + H + k, z - 1], 0.02, IRON); // tank, aerial
  return lamp([x - w * 0.24 + 0.66, y + 1.95, f + 0.95], TUNGSTEN, 3.4, 6.5);
}

function shek(out) {
  const [x0, x1] = HILL.x, [z0, z1] = HILL.z, T = HILL.top;
  SHEK.forEach((h, i) => {
    const m = new Mesher(), g = new Mesher(), bell = new Mesher(), L = [house(m, g, bell, h, 520 + i * 7)], a = i ? h.x - h.w / 2 - 0.25 : x0, b = i < 2 ? SHEK[i + 1].x - SHEK[i + 1].w / 2 - 0.25 : x1;
    L.push(lamp([h.x + 1.3, T + 2.5, 4.4], SODIUM, 3.4, 7)); bar(m, [h.x + 1.3, T, 5.95], [h.x + 1.3, T + 2.7, 5.95], 0.07, PIPE); bar(m, [h.x + 1.3, T + 2.7, 5.95], [h.x + 1.3, T + 2.8, 4.6], 0.05, PIPE); block(g, h.x + 1.3, T + 2.72, 4.5, 0.2, 0.08, 0.34, [1, 0.5, 0.14]);
    // The terrace under each house belongs to it, so its own lamps light it.
    for (let u = a; u < b - 0.01; u += 1) for (let v = z0; v < z1 - 0.01; v += 1.55) { const e = Math.min(b, u + 1), q = Math.min(z1, v + 1.55); m.quad([u, T, q], [e, T, q], [e, T, v], [u, T, v], shade(CONC, 0.72 + hash(Math.round(u * 7 + v * 31), 530) * 0.4)); }
    masonry(m, facingSea(z1), Math.max(a, -42.5), b, 0, T, 540 + i); block(m, (Math.max(a, -42.5) + b) / 2, T + 0.04, z1 - 0.1, b - Math.max(a, -42.5), 0.1, 0.3, CONC);
    rail(m, [Math.max(a, -42.45), T, z1 - 0.12], [b, T, z1 - 0.12], PIPE);
    for (const [dx, dz, s] of [[0.5, 0.3, 1.2], [1.5, 0.35, 0.9]]) plant(m, h.x + dx, T, h.z + h.d / 2 + dz, s, 550 + i);
    if (i === 2) { masonry(m, facingEast(x1), -z1, -RAMP.z[1] - 0.16, 0, T, 545); rail(m, [x1 - 0.1, T, 1.4], [x1 - 0.1, T, z1 - 0.12], PIPE); }
    if (!i) { // down to the water
      const n = 11, run = 4.4 / n; for (let k = 0; k < n; k++) { const top = T * (1 - (k + 1) / (n + 0.0001)) + T / n * 0.5; block(m, -43.55, top / 2, z1 + (k + 0.5) * run, 1.9, top, run, shade(CONC, k % 2 ? 1 : 0.84), 'd'); }
      for (const x of [-44.45, -42.62]) rail(m, [x, T, z1], [x, 0.05, z1 + 4.4], PIPE); block(m, -43.75, T / 2, z1 - 0.06, 2.5, T, 0.1, CONC, 'd');
    }
    out(`shek${i}`, [part(m, 'solid'), part(g, 'glow'), part(bell, 'glow', TAG.bell)], L);
  });
}

function mawan(out) {
  const sets = [0, 1, 2].map(() => ({ m: new Mesher(), g: new Mesher(), L: [] }));
  MAWAN.forEach((h, i) => { const s = sets[[0, 1, 1, 2][i]]; s.L.push(house(s.m, s.g, null, h, 560 + i * 7)); });
  // A wall that is all half circles; it faces the camp.
  const e = MAWAN[3], at = facingEast(e.x + e.w / 2 + 0.03), m = new Mesher(), lit = new Mesher(), u = -e.z, v = 2.62, out1 = e.x + e.w / 2 + 1.5; rect(m, at, -(e.z + e.d / 2), 2.5, -(e.z - e.d / 2), 7.9, 1, [0.5, 0.44, 0.34]);
  [[1.9, CORAL], [1.52, CREAM], [1.18, DEEP], [0.82, OCHRE], [0.46, CREAM]].forEach(([r, c], k) => ring(m, at, u, v, 0, r, 0, PI, 16, 3 + k, c)); [[1.5, AQUA], [1.05, CREAM], [0.62, CORAL]].forEach(([r, c], k) => ring(m, at, u, 7.3, 0, r, PI, PI * 2, 14, 8 + k, c));
  for (const z of [e.z - 0.9, e.z + 0.9]) { bar(m, [out1 - 1.5, 2.3, z], [out1, 2.3, z], 0.05, IRON); block(m, out1, 2.3, z, 0.24, 0.1, 0.42, IRON); block(lit, out1, 2.37, z, 0.18, 0.04, 0.34, [1, 0.62, 0.28]); } // lights that look up
  out('gable', [part(m, 'solid'), part(lit, 'glow')], [e.z - 0.9, e.z + 0.9].map((z) => lamp([out1 + 0.3, 2.9, z], TUNGSTEN, 5, 8)));
  // The boundary stone. What is cut into it is read out, not drawn.
  const [x, z] = STELE, q = sets[2]; block(q.m, x, 0.1, z, 0.95, 0.2, 0.5, shade(STONE, 0.7), 'd'); block(q.m, x, 0.82, z, 0.52, 1.25, 0.17, shade(STONE, 1.35), 'd'); block(q.m, x, 1.48, z, 0.4, 0.09, 0.17, shade(STONE, 1.35));
  for (let k = 0; k < 8; k++) for (const [a, b, ww, hh] of [[0, 0.03, 0.12, 0.014], [0, -0.03, 0.14, 0.014], [k % 2 ? 0.03 : -0.03, 0, 0.014, 0.1]]) block(q.m, x + a, 1.33 - k * 0.135 + b, z + 0.087, ww, hh, 0.006, INK);
  bar(q.m, [x + 1.1, 0, z + 0.1], [x + 1.1, 2.7, z + 0.1], 0.08, IRON); block(q.g, x + 1.1, 2.72, z + 0.1, 0.2, 0.26, 0.2, [1, 0.58, 0.22]); q.L.push(lamp([x + 1.0, 2.5, z + 0.55], TUNGSTEN, 6, 8));
  sets[0].L.push(lamp([-43.2, 2.6, 18.6], SODIUM, 4, 7)); bar(sets[0].m, [-44.1, 0, 18.6], [-44.1, 2.8, 18.6], 0.08, IRON); block(sets[0].g, -43.9, 2.8, 18.6, 0.4, 0.08, 0.2, [1, 0.5, 0.14]);
  for (const [a, b, s] of [[-41.2, 16.9, 1.1], [-37.6, 17.1, 1.3], [-34.2, 16.7, 1]]) plant(sets[a < -40 ? 0 : 1].m, a, 0, b, s, 590);
  sets.forEach((s, i) => out(`mawan${i}`, [part(s.m, 'solid'), part(s.g, 'glow')], s.L));
}

// --- The hollow tower ----------------------------------------------------
// Twenty-seven galleries round a square shaft, and a small square of sky.
// Each floor carries its own tag: they go dark from the top as the night
// runs out, so down here the building is the clock.
function court(out) {
  const { x: [x0, x1], z: [z0, z1], half, deep, floors, ground, storey, door } = TOWER, m = new Mesher(), g = new Mesher(), H = ground + floors * storey, W = x1 - x0, parts = [], C = [0.1, 0.125, 0.16], back = half + deep;
  // The four sides of the shaft, seen from inside: `o` out from the middle, `l` along.
  const side = [[1, 0], [0, 1], [-1, 0], [0, -1]].map(([a, b]) => (o, l, y) => [CX + a * o - b * l, y, CZ + b * o + a * l]);
  const inner = (q, p, o, l0, l1, y0, y1, c) => q.quad(p(o, l0, y0), p(o, l1, y0), p(o, l1, y1), p(o, l0, y1), c);
  for (let i = 0; i < floors; i++) {
    const q = new Mesher(), y = ground + i * storey, k = 1 - i / floors * 0.25;
    side.forEach((p, s) => {
      inner(q, p, half, -half, half, y - 0.3, y, [0.035, 0.045, 0.052]); inner(q, p, half, -half, half, y, y + 0.5, shade([0.05, 0.075, 0.095], k)); inner(q, p, half, -half, half, y + 0.5, y + 1.06, shade([0.075, 0.108, 0.132], k));
      inner(q, p, back, -back, back, y, y + storey - 0.3, shade([0.15, 0.185, 0.19], k)); const u = y + storey - 0.3;
      q.quad(p(half, -half, u), p(half, half, u), p(back, back, u), p(back, -back, u), shade([0.12, 0.145, 0.15], k));
      for (const l of [-2.6, 2.6]) q.quad(p(half + 0.55, l - 0.62, u - 0.03), p(half + 0.55, l + 0.62, u - 0.03), p(half + 0.72, l + 0.62, u - 0.03), p(half + 0.72, l - 0.62, u - 0.03), shade(COOL, hash(i * 4 + s, l > 0 ? 601 : 602) < 0.12 ? 0.12 : 2.1)); // some tubes are gone
      if (i < 9) for (let d = -2; d <= 2; d++) inner(q, p, back - 0.03, d * 2.3 - 0.5, d * 2.3 + 0.5, y + 0.02, y + 2.05, shade([0.03, 0.1, 0.19], 0.8 + hash(i * 20 + s * 5 + d, 603) * 0.6)); // blue gates
    });
    parts.push(part(q, 'glow', TAG.floor + i));
  }
  // Ground floor: columns, a low stage in the middle, the way in.
  side.forEach((p, s) => {
    for (const [a, b] of s === 2 ? [[-back, CZ - door[1]], [CZ - door[0], back]] : [[-back, back]]) inner(m, p, back, a, b, 0, ground, [0.16, 0.2, 0.22]);
    for (const l of [-half, -1.9, 1.9]) { const c = p(half, l, ground / 2); block(m, ...c, 0.42, ground, 0.42, [0.15, 0.2, 0.24]); } inner(m, p, half, -half, half, ground - 0.55, ground - 0.3, C);
  });
  block(m, CX, PLINTH[3] / 2, CZ, PLINTH[2] * 2, PLINTH[3], PLINTH[2] * 2, [0.17, 0.17, 0.165], 'd'); block(m, CX, PLINTH[3] + 0.005, CZ, PLINTH[2] * 2 - 0.3, 0.012, PLINTH[2] * 2 - 0.3, [0.12, 0.16, 0.18], 'd');
  const e = CX - back; for (const [z, flip] of [[door[0], 0], [door[1], 1]]) { const q = [[x0, 0, z], [e, 0, z], [e, 3, z], [x0, 3, z]]; m.quad(...(flip ? q.reverse() : q), [0.15, 0.19, 0.21]); } m.quad([x0, 3, door[0]], [e, 3, door[0]], [e, 3, door[1]], [x0, 3, door[1]], [0.14, 0.15, 0.15]);
  for (const x of [x0 + 1.4, x0 + 4]) block(g, x, 2.95, CZ, 1.1, 0.06, 0.12, shade(COOL, 2)); block(g, x0 - 0.06, 3.25, CZ, 0.08, 0.28, 2.4, shade(TUBE, 0.75)); // the sign over the way in is blank
  // Outside: bands, columns of dark glass, the few windows still awake.
  const face = [[(u, v, k) => [x0 - k * 0.02, v, z0 + u], 7], [(u, v, k) => [x0 + u, v, z1 + k * 0.02], 8], [(u, v, k) => [x1 - u, v, z0 - k * 0.02], 9]], [d0, d1] = door.map((v) => v - z0);
  face.forEach(([at, seed], s) => {
    for (const [a, b, y0, y1] of s ? [[0, W, 0, H]] : [[0, d0, 0, 3.1], [d1, W, 0, 3.1], [0, W, 3.1, H]]) rect(m, at, a, y0, b, y1, 0, C);
    for (let j = 0; j < 8; j++) rect(m, at, j * 3 + 0.7, ground + 0.2, j * 3 + 2.3, H - 0.4, 1, GLASS);
    for (let i = 0; i <= floors; i++) { const y = ground + i * storey; rect(m, at, 0, y - 0.35, W, y + 0.72, 2, shade(C, 1.25 - (i % 3) * 0.12)); for (let j = 0; j < 8 && i < floors; j++) if (hash(i * 8 + j, 610 + seed) < 0.13) rect(g, at, j * 3 + 0.74, y + 0.76, j * 3 + 1.5 + hash(i * 8 + j, 620) * 0.76, y + 2.3, 1.4, shade(hash(i * 8 + j, 630) < 0.3 ? COOL : WARM, 0.35 + hash(i * 8 + j, 640) * 0.5)); }
  });
  m.quad([x1, 0, z1], [x1, 0, z0], [x1, H, z0], [x1, H, z1], C); for (const [a, b, c, d] of [[x0, z0, x1, CZ - half], [x0, CZ + half, x1, z1], [x0, CZ - half, CX - half, CZ + half], [CX + half, CZ - half, x1, CZ + half]]) m.quad([a, H, d], [c, H, d], [c, H, b], [a, H, b], shade(C, 0.6));
  out('court', [part(m, 'solid'), part(g, 'glow'), ...parts], [lamp([CX - 3.4, 3.1, CZ], TUBE, 12, 13), lamp([CX + 3.6, 3.1, CZ + 0.5], TUBE, 11, 13)]);
}

// Near version, for when the van has stopped.
export function cornersNear() { const all = []; for (const f of [slope, holes, shek, mawan, court]) f((name, parts, lights) => all.push({ name, parts: parts.filter((p) => p.idx.length), lights })); return all; }

// From the road, and upside down in the water: boxes with a light on.
export function cornersFar() {
  const all = [], put = (name, f) => { const m = new Mesher(), g = new Mesher(); f(m, g); all.push({ name, parts: [part(m, 'solid'), part(g, 'glow')].filter((p) => p.idx.length), lights: [] }); };
  const hut = (m, g, h) => { const H = h.n * 2.65, f = h.z + h.d / 2; block(m, h.x, h.y + H / 2, h.z, h.w, H + 0.4, h.d, h.c, 'd'); for (let i = 0; i < h.n; i++) if (i % 2 === h.lit[0] % 2) rect(g, facingSea(f), h.x - h.w * 0.3, h.y + i * 2.65 + 0.9, h.x + h.w * 0.3, h.y + i * 2.65 + 2, 2, shade(WARM, 0.6)); };
  put('mural', (m, g) => { block(m, -25.35, 2.8, -2.66, 15.5, 5.6, 0.3, AQUA, 'd'); rect(m, facingSea(-2.5), -33, 2.9, -17.7, 5.5, 1, CREAM); ring(m, facingSea(-2.5), -27.7, 4.08, 0, 1.3, 0, PI * 2, 10, 2, OCHRE); for (const x of [-22.2, -28.6]) block(g, x, 6, -1.15, 0.3, 0.06, 0.4, [1, 0.62, 0.28]); });
  for (let p = 0; p < 3; p++) put(`holes${p}`, (m) => { for (const z of HOLES.z.slice(p * 2, p * 2 + 2)) ring(m, facingSea(z), HOLES.x, HOLES.y + 0.25, 1.34, 2.2, PI / 4, PI * 2.25, 8, 0, [0.16, 0.39, 0.5]); });
  SHEK.forEach((h, i) => put(`shek${i}`, (m, g) => { hut(m, g, h); if (!i) block(m, -38, HILL.top / 2, 1.65, 14, HILL.top, 9.3, STONE, 'd'); }));
  MAWAN.forEach((h, i) => put(`mawan${[0, 1, 1, 2][i]}`, (m, g) => hut(m, g, h)));
  const { x, z, floors, ground, storey } = TOWER, H = ground + floors * storey;
  put('court', (m, g) => { block(m, CX, H / 2, CZ, x[1] - x[0], H, z[1] - z[0], [0.1, 0.125, 0.16], 'd'); for (let i = 1; i < floors; i++) for (let j = 0; j < 8; j++) { if (hash(i * 8 + j, 617) < 0.13) rect(g, (u, v) => [x[0] - 0.03, v, z[0] + u], j * 3 + 0.74, ground + i * storey + 0.76, j * 3 + 2, ground + i * storey + 2.3, 1, shade(WARM, 0.6)); if (hash(i * 8 + j, 618) < 0.13) rect(g, facingSea(z[1]), x[0] + j * 3 + 0.74, ground + i * storey + 0.76, x[0] + j * 3 + 2, ground + i * storey + 2.3, 5, shade(WARM, 0.6)); } });
  return all;
}

// --- Underfoot -----------------------------------------------------------
// [x0, z0, x1, z1, height at the low end of the axis, at the high end, axis]
const T = HILL.top;
export const GROUND = [
  [-30.6, 1.62, 30.6, 23.55, 0, 0], [-18.9, -2.7, 30.6, 1.7, 0, 0],                         // the slab, less the slope
  [-44.5, 10.4, -30.5, 23.55, 0, 0], [-42.3, 6.7, -30.5, 10.5, 0, 0],                       // the village's side of it
  [RAMP.x[0] - 0.2, RAMP.z[0] + 0.25, RAMP.x[1] + 0.3, RAMP.z[1] - 0.2, T, 0, 'x'],
  [-33, RAMP.z[0] + 0.25, RAMP.x[0], 5.85, T, T], [-44.6, 1.55, RAMP.x[0] - 0.3, 5.85, T, T], [-44.2, 5.7, -42.9, 10.7, T, 0, 'z'],
  [30.4, TOWER.door[0] + 0.3, CX - TOWER.half - TOWER.deep + 0.6, TOWER.door[1] - 0.3, 0, 0], [CX - TOWER.half - TOWER.deep + 0.35, CZ - TOWER.half - TOWER.deep + 0.35, CX + TOWER.half + TOWER.deep - 0.35, CZ + TOWER.half + TOWER.deep - 0.35, 0, 0],
  [CX - PLINTH[2], CZ - PLINTH[2], CX + PLINTH[2], CZ + PLINTH[2], PLINTH[3], PLINTH[3]],
];
const foot = ({ x, z, w, d }, e = 0) => [x - w / 2 - e, z - d / 2 - e, x + w / 2 + e, z + d / 2 + e];
export const WALLS = [
  ...SHEK.map((h) => foot(h)), ...MAWAN.map((h) => foot(h, 0.05)), [STELE[0] - 0.5, STELE[1] - 0.25, STELE[0] + 0.5, STELE[1] + 0.25], [STELE[0] + 1, STELE[1], STELE[0] + 1.2, STELE[1] + 0.2],
  ...HOLES.z.flatMap((z) => [-1, 1].map((s) => [HOLES.x + (s < 0 ? -HOLES.w / 2 : 0.92), z - HOLES.t / 2, HOLES.x + (s < 0 ? -0.92 : HOLES.w / 2), z + HOLES.t / 2])),
  ...[[1, 0], [0, 1], [-1, 0], [0, -1]].flatMap(([a, b]) => [-TOWER.half, -1.9, 1.9].map((l) => { const x = CX + a * TOWER.half - b * l, z = CZ + b * TOWER.half + a * l; return [x - 0.21, z - 0.21, x + 0.21, z + 0.21]; })),
];
// What stands on the slab and keeps the light off it.
export const SHADOWS = [...MAWAN.map((h) => foot(h)), [-42.5, HILL.z[0], HILL.x[1], HILL.z[1]], ...HOLES.z.flatMap((z) => [-1, 1].map((s) => [HOLES.x + (s < 0 ? -HOLES.w / 2 : 0.7), z - 0.13, HOLES.x + (s < 0 ? -0.7 : HOLES.w / 2), z + 0.13]))];

// Highest floor at (x, z) that a step from height `y` can reach, or null.
export function groundAt(floors, x, z, y) {
  let best = null;
  for (const [a, b, c, d, h0 = 0, h1 = h0, axis] of floors) {
    if (x <= a || x >= c || z <= b || z >= d) continue;
    const h = axis === 'x' ? h0 + (h1 - h0) * clamp((x - RAMP.x[0]) / (RAMP.x[1] - RAMP.x[0])) : axis === 'z' ? h0 + (h1 - h0) * clamp((z - HILL.z[1]) / 4.4) : h0;
    if (Math.abs(h - y) < 0.5 && (best === null || h > best)) best = h;
  }
  return best;
}
