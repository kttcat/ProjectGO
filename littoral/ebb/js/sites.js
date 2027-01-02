// Eight rooms the sea has left tidy, the thing that is worth taking from each,
// and the camp those things turn into. Site space: x across, z to the street,
// y from the floor. Nobody is home in any of them, and nothing is wrong.
import * as THREE from 'three/webgpu';
import { float, mix, normalize, smoothstep, texture, uv, vec3, positionWorld, cameraPosition, max } from 'three/tsl';
import { hash, lerp } from '../../js/config.js';
import { Mesher, bar, block, loft } from '../../js/geo.js';
import { E, air, clouds } from './air.js';
import { CONC, IRON, into, rgb, shade, turned } from './build.js';
import { DECK, ITEMS, ground } from './config.js';

const WOOD = rgb(0xc79a72), PALE = rgb(0xf3ece0), PINK = rgb(0xf0b9bb), MINT = rgb(0xa9d6c6), BLUE = rgb(0xa9cbe6), BUTTER = rgb(0xf5e0a0), LILAC = rgb(0xcfc0e4), RED = rgb(0xd0574d), CREAM = rgb(0xefdcc2), INK = rgb(0x5d5a68);
const tub = (m, x, y, z, r, h, c, top = r, n = 12) => loft(m, [[x, y + h, z, 0.001, 0.001], [x, y + h, z, top, top], [x, y, z, r, r], [x, y, z, 0.001, 0.001]], c, n, 'y');
const ball = (m, x, y, z, r, c, k = 1, n = 10) => loft(m, Array.from({ length: 7 }, (_, i) => { const a = Math.PI * i / 6; return [x, y + Math.cos(a) * r * k, z, Math.sin(a) * r + 1e-3, Math.sin(a) * r + 1e-3]; }), c, n, 'y');
const legs = (m, x, z, w, d, h, c, t = 0.05, y = 0) => { for (const [a, b] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) block(m, x + a * (w / 2 - t), y + h / 2, z + b * (d / 2 - t), t, h, t, c, 'td'); };
const table = (m, x, z, w, d, h, c, l = WOOD) => { block(m, x, h - 0.025, z, w, 0.05, d, c); legs(m, x, z, w, d, h - 0.05, l); };
const chair = (m, x, z, t, c, l = IRON) => { const q = new Mesher(); block(q, 0, 0.45, 0, 0.42, 0.04, 0.42, c); block(q, 0, 0.78, -0.2, 0.42, 0.34, 0.035, c); legs(q, 0, 0, 0.42, 0.42, 0.44, l, 0.03); for (const s of [1, -1]) block(q, s * 0.19, 0.62, -0.2, 0.03, 0.4, 0.03, l, 'd'); into(m, q, [x, 0, z, t]); };

// The bones of the building: a floor in two colours, columns, and above them
// slabs that give out towards one corner.
function bones(S, w, d, { floors = 2, h = 3.5, a = PALE, b = PINK, wall = CREAM, seed = 1, cell = 1, back = true, side = 0 } = {}) {
  const { m, hit } = S; block(m, 0, -0.45, 0, w, 0.9, d, CONC, 't');
  const nx = Math.round(w / cell), nz = Math.round(d / cell), sx = w / nx, sz = d / nz; for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) { const c = shade((i + j) % 2 ? a : b, 0.9 + hash(i * 31 + j, seed) * 0.16), x = -w / 2 + i * sx, z = -d / 2 + j * sz; m.quad([x, 0, z + sz], [x + sx, 0, z + sz], [x + sx, 0, z], [x, 0, z], c); }
  const X = [-w / 2 + 0.3, 0, w / 2 - 0.3], Z = [-d / 2 + 0.3, d / 2 - 0.3]; for (const x of X) for (const z of Z) { const stub = !x && z > 0, H = stub ? 0.42 : h; block(m, x, H / 2, z, 0.42, H, 0.42, CONC, stub ? '' : 'td'); hit.push([x, z, 0.42, 0.42]); if (stub) for (const [a, b] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) bar(m, [a * 0.13, H, z + b * 0.13], [a * 0.16 + (hash(seed, a + 2) - 0.5) * 0.3, H + 0.2 + hash(seed + b, a + 5) * 0.45, z + b * 0.2], 0.025, rgb(0xb07a62)); } // the middle one in front fell, and the room can be seen from the street
  const corner = [hash(seed, 3) < 0.5 ? -1 : 1, 1], c = 1.5, ux = Math.round(w / c), uz = Math.round(d / c), gx = w / ux, gz = d / uz;
  for (let f = 1; f <= floors; f++) {
    const y = f * h, keep = (i, j) => { const x = -w / 2 + (i + 0.5) * gx, z = -d / 2 + (j + 0.5) * gz, e = ((corner[0] * x / w) + (corner[1] * z / d)) * 0.9 + 0.5; return e + (hash(i * 17 + j, seed + f) - 0.5) * 0.42 < 1.02 - f * 0.27; };
    for (let i = 0; i < ux; i++) for (let j = 0; j < uz; j++) if (keep(i, j)) { const x = -w / 2 + (i + 0.5) * gx, z = -d / 2 + (j + 0.5) * gz; block(m, x, y - 0.14, z, gx, 0.28, gz, shade(CONC, 0.96 + hash(i + j * 5, f) * 0.08)); if (!keep(i + 1, j) && i < ux - 1) for (const o of [-0.4, 0.1, 0.5]) bar(m, [x + gx / 2, y - 0.12, z + o], [x + gx / 2 + 0.35 + hash(i, j) * 0.5, y - 0.2 - hash(j, i) * 0.55, z + o * 1.1], 0.03, rgb(0xb07a62)); }
    if (f < floors) for (const x of X) for (const z of Z) if ((x || z < 0) && keep(Math.min(ux - 1, Math.floor((x / w + 0.5) * ux)), Math.min(uz - 1, Math.floor((z / d + 0.5) * uz)))) block(m, x, y + h / 2, z, 0.4, h, 0.4, CONC, 'd');
  }
  const panel = (x0, x1, y0, z, t) => { const q = new Mesher(), L = x1 - x0, H = h - 0.28; for (const [u, v, W, V] of [[0, 0.45, L, 0.9], [0, H - 0.3, L, 0.6], [-L / 2 + 0.35, H / 2, 0.7, H], [L / 2 - 0.35, H / 2, 0.7, H], [0, H / 2, 0.16, H]]) block(q, u, v, 0, W, V, 0.16, wall); into(m, q, t ? [z, y0, (x0 + x1) / 2, Math.PI / 2] : [(x0 + x1) / 2, y0, z, 0]); };
  if (back) for (let f = 0; f < floors; f++) for (const [x0, x1] of [[X[0], X[1]], [X[1], X[2]]]) if (f === 0 || hash(x0 * 3 + f, seed) < 0.6) { panel(x0, x1, f * h, Z[0], false); if (!f) hit.push([(x0 + x1) / 2, Z[0], x1 - x0, 0.2]); }
  if (side) { panel(Z[0], Z[1], 0, side * X[2], true); hit.push([side * X[2], 0, 0.2, d]); }
}

const spin = Math.PI;
const ROOMS = {
  kitchen(S, w, d) {
    const { m, g, hit } = S; bones(S, w, d, { a: MINT, b: PALE, wall: rgb(0xf4dfd2), seed: 11, side: -1 });
    block(m, 0.6, 0.45, -3.9, 7.4, 0.9, 0.65, MINT); block(m, 0.6, 0.92, -3.88, 7.5, 0.05, 0.72, PALE); for (let x = -2.6; x < 4.2; x += 0.9) block(m, x, 0.5, -3.56, 0.04, 0.7, 0.02, shade(MINT, 0.7)); block(m, 2.2, 0.96, -3.9, 0.8, 0.03, 0.44, IRON); bar(m, [2.2, 0.94, -4.1], [2.2, 1.3, -4.1], 0.04, IRON); bar(m, [2.2, 1.3, -4.1], [2.2, 1.26, -3.86], 0.04, IRON); hit.push([0.6, -3.9, 7.5, 0.75]);
    block(m, -4.9, 0.95, -3.8, 0.85, 1.9, 0.75, PALE, 'f'); block(m, -4.9, 0.95, -3.48, 0.75, 1.8, 0.02, rgb(0xfffbf0)); const door = new Mesher(); block(door, 0.42, 0.95, 0, 0.85, 1.9, 0.07, PALE); into(m, door, [-5.3, 0, -3.4, -1.5]); for (let y = 0.35; y < 1.8; y += 0.42) { block(g, -4.9, y, -3.46, 0.72, 0.02, 0.03, [1.1, 1.05, 0.9]); for (let k = 0; k < 3; k++) tub(m, -5.15 + k * 0.24, y + 0.02, -3.44, 0.07, 0.12 + hash(k, y * 9) * 0.12, [PINK, BUTTER, BLUE][(k + Math.round(y * 5)) % 3]); } hit.push([-4.9, -3.7, 0.9, 0.9]); S.light(-4.9, 1.1, -2.9, 2.4, 0.5, 0.48, 0.4);
    table(m, 0, 0.6, 1.7, 1.05, 0.76, PALE); hit.push([0, 0.6, 1.7, 1.05]); for (const [x, t] of [[-1.35, spin / 2], [1.35, -spin / 2]]) { chair(m, x, 0.6, t, BUTTER); hit.push([x, 0.6, 0.45, 0.45]); } tub(m, 0.5, 0.76, 0.85, 0.11, 0.02, BLUE, 0.13); tub(m, -0.55, 0.76, 0.35, 0.11, 0.02, BLUE, 0.13);
    bar(m, [0, 3.2, 0.6], [0, 2.1, 0.6], 0.025, INK); loft(m, [[0, 2.14, 0.6, 0.05, 0.05], [0, 1.88, 0.6, 0.34, 0.34]], RED, 14, 'y'); ball(g, 0, 1.9, 0.6, 0.09, [1.8, 1.35, 0.85]); S.light(0, 1.84, 0.6, 2.2, 0.7, 0.5, 0.28);
    return { at: [0, 0.77, 0.6, 0], stand: [0, 2.2] };
  },
  playground(S, w, d) {
    const { m, hit } = S; block(m, 0, -0.45, 0, w, 0.9, d, rgb(0xd9a7a0), 't'); const C = [rgb(0xe9a9a4), rgb(0xa8cfc0), rgb(0xf0d491), rgb(0xa9c3e0)]; for (let i = 0; i < 9; i++) for (let j = 0; j < 7; j++) { const x = -w / 2 + i * 2, z = -d / 2 + j * 2; m.quad([x, 0, z + 2], [x + 2, 0, z + 2], [x + 2, 0, z], [x, 0, z], shade(C[(i * 2 + j * 3 + (i * j) % 3) % 4], 0.95)); }
    for (const x of [-7.6, -3.4]) { bar(m, [x, 0, -4.9], [x + 0.2, 2.6, -4], 0.09, RED); bar(m, [x, 0, -3.1], [x + 0.2, 2.6, -4], 0.09, RED); } bar(m, [-7.4, 2.6, -4], [-3.2, 2.6, -4], 0.09, RED); S.swing = [[-6.4, 2.56, -4], [-4.4, 2.56, -4]]; hit.push([-5.4, -4, 4.4, 0.5]);
    for (let k = 0; k < 7; k++) { const a = spin * k / 6, b = spin * (k + 1) / 6, P = (t, z) => [4.6 - Math.cos(t) * 1.9, Math.sin(t) * 1.9, z]; if (k < 6) for (const z of [-5.4, -4.2]) bar(m, P(a, z), P(b, z), 0.07, rgb(0x7fb4d6)); bar(m, P(a, -5.4), P(a, -4.2), 0.05, BUTTER); } hit.push([2.7, -4.8, 0.3, 1.4], [6.5, -4.8, 0.3, 1.4]);
    tub(m, -6, 0, 3.2, 1.7, 0.3, PALE, 1.7, 8); tub(m, -6, 0.02, 3.2, 1.5, 0.29, rgb(0xe8d3a4), 1.5, 8); tub(m, -6.4, 0.3, 3.5, 0.16, 0.22, RED, 0.2); ball(m, -5.4, 0.48, 2.7, 0.2, BLUE); hit.push([-6, 3.2, 3.2, 3.2]);
    for (const [x, z] of [[-8.4, 6.2], [8.4, 6.2], [8.4, -6.2], [-8.4, -6.2]]) { bar(m, [x, 0, z], [x, 3.7, z], 0.1, PALE); ball(m, x, 3.75, z, 0.12, BUTTER); hit.push([x, z, 0.2, 0.2]); }
    S.cdn.push(['slide', 1.4, -1.2, 2.6], ['carousel_horse', 5.2, 1.6, -0.5], ['carousel_horse', 2.6, 3.4, 0.7], ['bench', -1.6, 5.7, spin]); hit.push([1.4, -1.2, 1.5, 1.9], [5.2, 1.6, 0.6, 1.3], [2.6, 3.4, 0.9, 1.1], [-1.6, 5.7, 1.4, 0.5]);
    return { at: [8.4, 1.4, 6.05, 0], stand: [7.4, 5.2], look: [8.3, 1.6, 6.2] };
  },
  classroom(S, w, d) {
    const { m, g, hit } = S; bones(S, w, d, { a: rgb(0xd9b48c), b: rgb(0xcfa67d), wall: rgb(0xdfeadf), seed: 23, cell: 0.9, side: 1 });
    block(m, 0, 1.75, -4.5, 5.6, 1.5, 0.08, rgb(0x6f9a86)); for (const y of [0.98, 2.52]) block(m, 0, y, -4.47, 5.8, 0.06, 0.12, WOOD); const K = rgb(0xf6f3e8), line = (a, b) => bar(m, [...a, -4.44], [...b, -4.44], 0.03, K); for (let k = 0; k < 12; k++) { const a = spin * 2 * k / 12, b = spin * 2 * (k + 1) / 12; line([-1.5 + Math.cos(a) * 0.3, 1.9 + Math.sin(a) * 0.3], [-1.5 + Math.cos(b) * 0.3, 1.9 + Math.sin(b) * 0.3]); line([-1.5 + Math.cos(a) * 0.4, 1.9 + Math.sin(a) * 0.4], [-1.5 + Math.cos(a) * 0.55, 1.9 + Math.sin(a) * 0.55]); } for (let k = 0; k < 14; k++) line([-2.6 + k * 0.37, 1.24 + Math.sin(k * 1.3) * 0.05], [-2.6 + (k + 1) * 0.37, 1.24 + Math.sin((k + 1) * 1.3) * 0.05]); // a sun over a line of water
    loft(m, [[2.1, 2.9, -4.48, 0.3, 0.3], [2.1, 2.9, -4.4, 0.3, 0.3], [2.1, 2.9, -4.4, 0.001, 0.001]], PALE, 18); bar(m, [2.1, 2.9, -4.38], [2.1, 3.14, -4.38], 0.02, INK); bar(m, [2.1, 2.9, -4.38], [2.26, 2.81, -4.38], 0.03, INK); // four o'clock
    table(m, 0, -3.1, 1.6, 0.75, 0.78, WOOD); hit.push([0, -3.1, 1.6, 0.75]);
    for (let j = 0; j < 3; j++) for (let i = 0; i < 4; i++) { const x = -4.05 + i * 2.7, z = -0.9 + j * 1.75; if (hash(i + j * 4, 24) < 0.12) continue; table(m, x, z, 0.72, 0.5, 0.72, CREAM, IRON); chair(m, x, z + 0.55, spin + (hash(i, j + 25) - 0.5) * 0.4, [MINT, PINK, BLUE][(i + j) % 3]); if (hash(i, j + 26) < 0.5) block(m, x + 0.1, 0.735, z, 0.2, 0.025, 0.28, [RED, BUTTER, BLUE][i % 3]); hit.push([x, z + 0.25, 0.72, 0.95]); }
    for (const x of [-2.6, 2.6]) { block(m, x, 3.05, 0.3, 0.2, 0.08, 1.5, PALE); block(g, x, 3.0, 0.3, 0.12, 0.03, 1.4, [0.95, 1.05, 1.1]); }
    return { at: [0.35, 0.79, -3.05, 0.3], stand: [0.3, -1.9] };
  },
  living(S, w, d) {
    const { m, hit, cloth } = S; bones(S, w, d, { floors: 1, a: rgb(0xd8b892), b: rgb(0xcda983), wall: rgb(0xe9c9c6), seed: 37, cell: 0.8 });
    m.quad([-3, 0.02, 2.6], [3, 0.02, 2.6], [3, 0.02, -2], [-3, 0.02, -2], rgb(0xb7c9dd)); m.quad([-2.7, 0.03, 2.3], [2.7, 0.03, 2.3], [2.7, 0.03, -1.7], [-2.7, 0.03, -1.7], rgb(0xe9dfe4));
    const s = rgb(0xe7a59a); block(m, 0, 0.28, -2.1, 2.5, 0.34, 1, s); block(m, 0, 0.66, -2.5, 2.5, 0.62, 0.28, s); for (const x of [-1.32, 1.32]) block(m, x, 0.4, -2.1, 0.24, 0.6, 1, shade(s, 0.94)); for (const x of [-0.6, 0.6]) block(m, x, 0.5, -2.02, 1.12, 0.14, 0.82, shade(s, 1.06)); block(m, 0.85, 0.72, -2.22, 0.42, 0.4, 0.16, BUTTER); hit.push([0, -2.1, 2.9, 1.1]);
    table(m, 0, -0.1, 1.2, 0.6, 0.4, WOOD); tub(m, 0.2, 0.4, -0.1, 0.05, 0.1, MINT); hit.push([0, -0.1, 1.2, 0.6]); block(m, 0, 0.25, 2.5, 1.3, 0.5, 0.45, WOOD); hit.push([0, 2.5, 1.3, 0.5]);
    for (let k = 0; k < 2; k++) { const x = -4.5 + k * 3.4; cloth.push([[x, 0.4, -4.5], [x + 1, 0.4, -4.5], [x + 1, 3.1, -4.5], [x, 3.1, -4.5], rgb(0xf6ecd9)]); } for (let y = 0.3; y < 2.2; y += 0.5) { block(m, 4.9, y, -2.6, 0.35, 0.04, 2, WOOD); for (let k = 0; k < 8; k++) if (hash(k, y * 7) < 0.7) block(m, 4.9, y + 0.17, -3.45 + k * 0.23, 0.24, 0.26 + hash(k, y) * 0.07, 0.12, [PINK, MINT, BLUE, BUTTER, LILAC][(k + Math.round(y * 4)) % 5]); } hit.push([4.9, -2.6, 0.4, 2.1]);
    S.cdn.push(['floor_lamp', 2.3, -2.4, 0], ['tv', 0, 2.5, spin, 0.5]); S.light(2.3, 1.5, -2.4, 3.6, 0.8, 0.5, 0.24); hit.push([2.3, -2.4, 0.35, 0.35]);
    return { at: [-0.62, 0.58, -2.02, 0.1], stand: [-0.75, -1.1] };
  },
  party(S, w, d) {
    const { m, g, hit } = S; bones(S, w, d, { floors: 2, a: BUTTER, b: PALE, wall: rgb(0xd8cbe6), seed: 41, side: -1 });
    block(m, 0, 0.74, -0.2, 5.2, 0.05, 1.25, PALE); for (const z of [-0.84, 0.44]) block(m, 0, 0.56, z, 5.2, 0.34, 0.02, PALE); for (const x of [-2.62, 2.62]) block(m, x, 0.56, -0.2, 0.02, 0.34, 1.27, PALE); legs(m, 0, -0.2, 5, 1.1, 0.72, WOOD); hit.push([0, -0.2, 5.3, 1.3]);
    for (let k = 0; k < 4; k++) for (const s of [1, -1]) { const x = -1.95 + k * 1.3, z = -0.2 + s * 1.02; chair(m, x, z, s > 0 ? spin : 0, [PINK, MINT, BLUE, LILAC][k]); hit.push([x, z, 0.45, 0.45]); const p = -0.2 + s * 0.4; tub(m, x, 0.765, p, 0.13, 0.015, PALE, 0.15); if (hash(k, s + 42) < 0.75) loft(m, [[x + 0.02, 1.05, p, 0.002, 0.002], [x, 0.78, p, 0.085, 0.085]], [RED, BLUE, BUTTER, MINT][(k + (s > 0)) % 4], 10, 'y'); }
    for (const z of [-3.6, 2.2]) for (let k = 0; k < 22; k++) { const u = k / 22, v = (k + 1) / 22, sag = (t) => 3.1 - 1.6 * t * (1 - t) * 1.5, X = (t) => -6 + 12 * t; bar(m, [X(u), sag(u), z], [X(v), sag(v), z], 0.015, PALE); const c = [PINK, BUTTER, MINT, BLUE, LILAC][k % 5], a = X(u) + 0.08, b = X(v) - 0.08, y = sag((u + v) / 2); m.quad([(a + b) / 2, y - 0.36, z], [b, y, z], [(a + b) / 2, y, z], [a, y, z], c); }
    for (let k = 0; k < 5; k++) ball(m, -5 + k * 0.5 + hash(k, 43), 0.24 + hash(k, 44) * 0.1, 3.4 + hash(k, 45) * 0.8, 0.22, [PINK, BUTTER, BLUE, MINT, LILAC][k], 1.15);
    return { at: [0, 0.77, -0.2, 0], stand: [0.65, 1.5] };
  },
  pool(S, w, d) {
    const { m, hit } = S; block(m, 0, -0.45, 0, w, 0.9, d, CONC, 't'); for (let i = 0; i < 19; i++) for (let j = 0; j < 14; j++) { const x = -w / 2 + i, z = -d / 2 + j; if (Math.abs(x + 1.5) < 5.5 && x > -7 && x < 5 && z > -5 && z < 2) continue; m.quad([x, 0, z + 1], [x + 1, 0, z + 1], [x + 1, 0, z], [x, 0, z], shade((i + j) % 2 ? PALE : rgb(0xe9c9c2), 0.96)); }
    for (const [x, z, a, b] of [[-1, 2.1, 12.5, 0.35], [-1, -5.1, 12.5, 0.35], [-7.1, -1.5, 0.35, 7.4], [5.1, -1.5, 0.35, 7.4]]) { block(m, x, 0.16, z, a, 0.56, b, rgb(0xcfe6ea)); block(m, x, 0.46, z, a + 0.08, 0.06, b + 0.08, PALE); } S.water = [-7, 5, -5, 2, 0.36]; hit.push([-1, -1.5, 12.5, 7.5]);
    for (const x of [3.4, 4]) { bar(m, [x, 0.1, 2.3], [x, 1.25, 2.3], 0.05, IRON); bar(m, [x, 1.25, 2.3], [x, 1.25, 1.75], 0.05, IRON); bar(m, [x, 1.25, 1.75], [x, 0.3, 1.75], 0.05, IRON); }
    for (const [x, t] of [[-5.4, 0.12], [-2.9, -0.05]]) { const q = new Mesher(), c = x < -4 ? MINT : PINK; for (let k = 0; k < 9; k++) block(q, 0, 0.34, -0.9 + k * 0.17, 0.6, 0.03, 0.12, c); for (let k = 0; k < 5; k++) block(q, 0, 0.42 + k * 0.13, 0.66 + k * 0.08, 0.6, 0.1, 0.03, c); legs(q, 0, 0, 0.62, 1.7, 0.34, PALE, 0.045); into(m, q, [x, 0, 4.5, t + spin]); hit.push([x, 4.5, 0.7, 1.9]); }
    bar(m, [-4.15, 0, 4.8], [-4.15, 2.5, 4.8], 0.06, PALE); for (let k = 0; k < 8; k++) { const a = k / 8 * 2 * spin, b = (k + 1) / 8 * 2 * spin, R = 1.5, P = (t) => [-4.15 + Math.cos(t) * R, 2.15, 4.8 + Math.sin(t) * R]; m.quad(P(b), P(a), [-4.15, 2.62, 4.8], [-4.15, 2.62, 4.8], k % 2 ? RED : PALE); } hit.push([-4.15, 4.8, 0.2, 0.2]);
    for (let k = 0; k < 20; k++) { const a = k / 20 * 2 * spin, b = (k + 1) / 20 * 2 * spin, P = (t) => [-3.2 + Math.cos(t) * 0.55, 0.42, -2.3 + Math.sin(t) * 0.55]; bar(m, P(a), P(b), 0.24, k % 5 < 2 ? RED : PALE); }
    block(m, 8.3, 0.24, 1, 0.5, 0.08, 2.4, WOOD); legs(m, 8.3, 1, 0.5, 2.4, 0.22, WOOD); hit.push([8.3, 1, 0.5, 2.4]);
    return { at: [7.5, 0.0, 3.1, -0.5], stand: [6.5, 4] };
  },
  cinema(S, w, d) {
    const { m, g, hit } = S; bones(S, w, d, { floors: 1, h: 6.2, a: rgb(0xa9667a), b: rgb(0xa26074), wall: rgb(0xc9a3ad), seed: 53, back: false, side: 0 });
    for (const x of [-5.4, 5.4]) { bar(m, [x, 0, -7.4], [x, 5.5, -7.4], 0.16, WOOD); bar(m, [x, 0, -8.1], [x, 3.4, -7.4], 0.1, WOOD); hit.push([x, -7.6, 0.3, 1]); } bar(m, [-5.4, 5.5, -7.4], [5.4, 5.5, -7.4], 0.16, WOOD); bar(m, [-5.4, 0.9, -7.4], [5.4, 0.9, -7.4], 0.1, WOOD);
    for (let j = 0; j < 5; j++) for (let i = 0; i < 9; i++) { if (i === 4) continue; const x = -5 + i * 1.25, z = -2.6 + j * 1.75, up = hash(i, j + 54) < 0.35, c = RED; block(m, x, 0.66, z + 0.28, 0.58, 0.72, 0.13, c); up ? block(m, x, 0.66, z + 0.13, 0.54, 0.46, 0.1, shade(c, 0.9)) : block(m, x, 0.44, z, 0.54, 0.12, 0.5, shade(c, 1.08)); for (const s of [1, -1]) block(m, x + s * 0.32, 0.34, z + 0.08, 0.06, 0.68, 0.5, WOOD); } for (let j = 0; j < 5; j++) for (const x of [-3.1, 3.1]) hit.push([x, -2.45 + j * 1.75, 4.6, 0.7]);
    block(m, 0, 0.6, 7.4, 0.7, 1.2, 0.7, INK); block(m, 0, 1.38, 7.35, 0.34, 0.36, 0.6, IRON); for (const z of [7.2, 7.55]) loft(m, [[-0.02, 1.78, z, 0.2, 0.2], [0.04, 1.78, z, 0.2, 0.2]].map(([x, y, q, a, b], i) => [x, y, q + i * 0.05, a, b]), IRON, 14); ball(g, 0, 1.4, 7.0, 0.08, [1.6, 1.5, 1.3]); S.light(0, 1.4, 6.95, 1.8, 0.6, 0.56, 0.5); hit.push([0, 7.4, 0.8, 0.8]);
    return { at: [0, 0, -7.35, 0], stand: [0, -4.2], look: [0, 3, -7.4], r: 2.6 };
  },
  market(S, w, d) {
    const { m, g, hit } = S; bones(S, w, d, { floors: 1, h: 3.7, a: PALE, b: rgb(0xc8dfe8), wall: rgb(0xf3e2c0), seed: 61, cell: 1, side: 1 });
    for (const x of [-4.2, -1.6]) { block(m, x, 0.95, -0.9, 0.06, 1.9, 4.6, PALE); for (let y = 0.1; y < 1.9; y += 0.44) { block(m, x, y, -0.9, 0.84, 0.04, 4.6, rgb(0xe3e7ea)); for (const s of [1, -1]) for (let k = 0; k < 14; k++) { if (hash(k + Math.round(y * 30), x * 7 + s + 70) < 0.24) continue; const c = [PINK, MINT, BLUE, BUTTER, LILAC, RED, PALE][Math.floor(hash(Math.floor(k / 3) + Math.round(y * 9), x + s + 71) * 7)], z = -3.05 + k * 0.33; hash(Math.floor(k / 3), y + 72) < 0.5 ? tub(m, x + s * 0.23, y + 0.02, z, 0.09, 0.22, c, 0.09, 8) : block(m, x + s * 0.23, y + 0.17, z, 0.22, 0.3, 0.2, c); } } hit.push([x, -0.9, 0.9, 4.7]); }
    block(m, 2.2, 0.45, -3.8, 4.6, 0.9, 1, PALE); block(g, 2.2, 0.92, -3.8, 4.3, 0.02, 0.76, [0.75, 1.05, 1.15]); for (let k = 0; k < 9; k++) block(m, 0.4 + k * 0.45, 0.97, -3.8 + (k % 2) * 0.2 - 0.1, 0.3, 0.07, 0.4, [PINK, BLUE, BUTTER][k % 3]); hit.push([2.2, -3.8, 4.7, 1]); S.light(2.2, 1.2, -3.8, 3, 0.3, 0.42, 0.46);
    table(m, 2.4, 0.4, 1.3, 1.3, 0.7, WOOD); for (let y = 0; y < 3; y++) for (let i = 0; i < 4 - y; i++) for (let j = 0; j < 4 - y; j++) { if (y === 2) continue; tub(m, 2.4 - (3 - y) * 0.13 + i * 0.26, 0.7 + y * 0.2, 0.4 - (3 - y) * 0.13 + j * 0.26, 0.11, 0.19, [1.0, 0.62, 0.36], 0.11, 9); } hit.push([2.4, 0.4, 1.4, 1.4]);
    const t = new Mesher(), G = rgb(0xb9c6cc); for (const y of [0.45, 0.65, 0.9]) for (const s of [1, -1]) { bar(t, [s * 0.28, y, -0.45], [s * 0.3, y, 0.45], 0.025, G); bar(t, [-0.28, y, s * 0.45], [0.28, y, s * 0.45], 0.025, G); } for (let k = -3; k < 4; k++) for (const s of [1, -1]) { bar(t, [s * 0.29, 0.45, k * 0.14], [s * 0.3, 0.9, k * 0.14], 0.012, G); } block(t, 0, 0.44, 0, 0.56, 0.02, 0.9, G); bar(t, [-0.3, 0.98, -0.55], [0.3, 0.98, -0.55], 0.045, RED); for (const s of [1, -1]) { bar(t, [s * 0.28, 0.9, -0.45], [s * 0.3, 0.98, -0.55], 0.03, G); bar(t, [s * 0.24, 0.12, -0.4], [s * 0.26, 0.45, 0.3], 0.03, G); for (const z of [0.35, -0.4]) ball(t, s * 0.24, 0.07, z, 0.06, INK); } into(m, t, [4.6, 0, 3.2, 0.7]); hit.push([4.6, 3.2, 0.9, 1]);
    S.cdn.push(['vending', -4.9, 4.1, 0]); hit.push([-4.9, 4.1, 1, 0.7]); S.light(-4.9, 1.2, 4.6, 2.6, 0.5, 0.42, 0.36);
    return { at: [2.4, 1.1, 0.4, 0], stand: [2.4, 1.9] };
  },
};

// The thing itself, as it sits on the rack, about 40 cm across.
export function parcel(id) {
  const m = new Mesher(), g = new Mesher();
  ({
    stove() { block(m, 0, 0.06, 0, 0.44, 0.12, 0.34, MINT); block(m, 0, 0.13, 0, 0.4, 0.02, 0.3, INK); tub(m, 0.16, 0.05, 0.18, 0.025, 0.03, RED); for (let k = 0; k < 8; k++) { const a = k / 8 * 2 * spin; loft(g, [[Math.cos(a) * 0.07, 0.19, Math.sin(a) * 0.07, 0.002, 0.002], [Math.cos(a) * 0.07, 0.14, Math.sin(a) * 0.07, 0.014, 0.014]], [0.4, 0.9, 1.7], 5, 'y'); } for (const a of [0, 1]) bar(m, a ? [-0.15, 0.17, 0] : [0, 0.17, -0.13], a ? [0.15, 0.17, 0] : [0, 0.17, 0.13], 0.015, INK); tub(m, 0, 0.19, 0, 0.11, 0.14, RED, 0.09); tub(m, 0, 0.33, 0, 0.03, 0.03, INK); bar(m, [0.09, 0.28, 0], [0.18, 0.35, 0], 0.03, RED); },
    lights() { for (let k = 0; k < 26; k++) { const a = k * 0.72, b = (k + 1) * 0.72, R = 0.17 + 0.03 * Math.sin(k * 1.7), P = (t) => [Math.cos(t) * R, 0.07 + (k % 5) * 0.025, Math.sin(t) * R]; bar(m, P(a), P(b), 0.018, INK); if (k % 2) ball(g, ...P(b), 0.032, [[1.8, 1.2, 0.6], [1.6, 0.7, 0.6], [0.7, 1.4, 1.2]][k % 3], 1.2, 6); } },
    canvas() { loft(m, [[0, 0.1, -0.42, 0.001, 0.001], [0, 0.1, -0.42, 0.1, 0.1], [0, 0.1, 0.42, 0.1, 0.1], [0, 0.1, 0.42, 0.001, 0.001]], rgb(0xa8cdea), 12); for (const z of [-0.22, 0.22]) loft(m, [[0, 0.1, z - 0.02, 0.106, 0.106], [0, 0.1, z + 0.02, 0.106, 0.106]], WOOD, 12); },
    peach() { for (const [x, z] of [[-0.12, 0], [0.12, 0], [0, 0.17]]) { tub(m, x, 0, z, 0.1, 0.2, [1.0, 0.6, 0.34], 0.1); tub(m, x, 0.2, z, 0.102, 0.012, IRON); ball(m, x, 0.1, z + 0.075, 0.045, [1.0, 0.8, 0.5]); } },
    blanket() { for (let k = 0; k < 4; k++) block(m, 0, 0.04 + k * 0.07, 0, 0.46 - k * 0.01, 0.065, 0.36, k % 2 ? PALE : rgb(0xd98b84)); },
    cake() { tub(m, 0, 0, 0, 0.22, 0.02, PALE, 0.23, 18); tub(m, 0, 0.02, 0, 0.17, 0.13, rgb(0xffeef0), 0.17, 18); tub(m, 0, 0.15, 0, 0.175, 0.02, PINK, 0.172, 18); for (let k = 0; k < 6; k++) { const a = k / 6 * 2 * spin, x = Math.cos(a) * 0.12, z = Math.sin(a) * 0.12; ball(m, x * 1.15, 0.185, z * 1.15, 0.022, RED, 1, 6); } for (let k = 0; k < 4; k++) { const a = k / 4 * 2 * spin + 0.4, x = Math.cos(a) * 0.07, z = Math.sin(a) * 0.07; bar(m, [x, 0.17, z], [x, 0.27, z], 0.016, [BLUE, BUTTER, MINT, PINK][k]); ball(g, x, 0.295, z, 0.014, [2, 1.35, 0.6], 1.7, 6); } },
    radio() { block(m, 0, 0.13, 0, 0.44, 0.26, 0.13, RED); block(m, 0, 0.13, 0.066, 0.4, 0.22, 0.01, CREAM); for (let k = 0; k < 7; k++) block(m, -0.09, 0.05 + k * 0.026, 0.074, 0.18, 0.01, 0.006, INK); block(g, 0.11, 0.18, 0.075, 0.13, 0.05, 0.006, [1.3, 0.9, 0.45]); tub(m, 0.11, 0.05, 0.075, 0.03, 0.05, INK); bar(m, [-0.17, 0.28, 0], [0.17, 0.28, 0], 0.025, INK); bar(m, [0.19, 0.26, -0.03], [0.34, 0.72, -0.06], 0.012, IRON); },
    boots() { for (const [x, t] of [[-0.1, 0.1], [0.1, -0.12]]) { const q = new Mesher(), c = [0.96, 0.72, 0.16]; tub(q, 0, 0.05, 0, 0.065, 0.28, c, 0.08, 10); loft(q, [[0, 0.06, -0.08, 0.05, 0.05], [0, 0.065, 0.02, 0.066, 0.065], [0, 0.055, 0.14, 0.06, 0.048], [0, 0.05, 0.19, 0.01, 0.02]], c, 10); block(q, 0, 0.012, 0.04, 0.13, 0.024, 0.28, INK); into(m, q, [x, 0, 0, t]); } },
  })[id](); return { m, g };
}

// Sky, printed on cloth: the screen in the cinema, later the roof of the camp.
export function skyCloth(noise) { const m = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide }), q = uv(), d = normalize(vec3(q.x.sub(0.5).mul(1.6), q.y.mul(0.5).add(0.14), 0.7)), k = clouds(noise, d); m.colorNode = mix(mix(vec3(0.72, 0.87, 0.95), vec3(0.3, 0.56, 0.84), smoothstep(0, 1, q.y)), vec3(0.98, 0.97, 0.95), k.body).mul(mix(float(0.95), float(0.62), E.dusk)); return m; }
function poolWater(noise) { const m = new THREE.MeshBasicNodeMaterial(), w = positionWorld.xz, t = E.time.mul(0.02), a = texture(noise, w.mul(0.12).add(t)).r, b = texture(noise, w.mul(0.15).sub(t.mul(1.3))).r, web = smoothstep(0.07, 0, a.sub(b).abs()), e = positionWorld.sub(cameraPosition).normalize(); m.colorNode = mix(vec3(0.36, 0.75, 0.8).add(web.mul(0.3)), air(normalize(vec3(e.x, max(e.y.negate(), 0.03), e.z))), float(1).sub(max(e.y.negate(), 0)).pow(3).mul(0.75)); return m; }

export function furnishSites(city, noise) {
  const m = new Mesher(), g = new Mesher(), cloth = new Mesher(), glows = [], cdn = [], spots = {}, extra = new THREE.Group(), swings = [];
  for (const [id, x, z, t, w, d] of city.data.sites) {
    let y = -Infinity; for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, 0]]) y = Math.max(y, ground(...turned([id, x, z, t], u * w / 2, v * d / 2))); y += 0.1;
    const F = [id, x, z, t], P = (u, h, v) => { const [a, b] = turned(F, u, v); return [a, y + h, b]; }, S = { m: new Mesher(), g: new Mesher(), hit: [], cdn: [], cloth: [], light: (u, h, v, size, r, gg, b) => glows.push([...P(u, h, v), size, r, gg, b, 0]) };
    const thing = ROOMS[id](S, w, d), at = [x, y, z, t]; into(m, S.m, at); into(g, S.g, at);
    for (const [a, b, c, e, col] of S.cloth) cloth.quad(P(...a), P(...b), P(...c), P(...e), col, [[0, 1], [1, 1], [1, 0], [0, 0]]);
    for (const [k, u, v, q, h = 0] of S.cdn) { const [a, b] = turned(F, u, v); cdn.push([k, a, y + h, b, t + q]); }
    for (const [u, v, a, b] of S.hit) city.box(F, u, v, a, b); city.box(F, 0, 0, w, d).lv = 3; (city.floors ??= []).push({ F, y, w, d });
    if (S.water) { const [x0, x1, z0, z1, h] = S.water, q = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0).rotateX(-Math.PI / 2), poolWater(noise)); q.position.set(...P((x0 + x1) / 2, h, (z0 + z1) / 2)); q.rotation.y = t; extra.add(q); }
    for (const s of S.swing ?? []) swings.push({ p: P(...s), t });
    const item = Object.keys(ITEMS).find((k) => ITEMS[k].site === id), look = thing.look ? P(...thing.look) : P(thing.at[0], thing.at[1] + 0.1, thing.at[2]); spots[item] = { p: P(...thing.at.slice(0, 3)), t: t + thing.at[3], stand: P(thing.stand[0], 0, thing.stand[1]), look, r: thing.r ?? 2, door: turned(F, 0, d / 2 + 3), y, poles: id === 'playground' ? [[-8.4, 6.2], [8.4, 6.2], [8.4, -6.2], [-8.4, -6.2]].map(([a, b]) => P(a, 3.6, b)) : null, screen: id === 'cinema' ? [P(-5.3, 1, -7.35), P(5.3, 1, -7.35), P(5.3, 5.4, -7.35), P(-5.3, 5.4, -7.35)] : null };
  }
  return { m, g, cloth, glows, cdn, spots, extra, swings };
}

export function string(m, g, a, b, n, sag, k = 0) { for (let i = 0; i < n; i++) { const P = (t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t) - sag * 4 * t * (1 - t), lerp(a[2], b[2], t)], p = P(i / n), q = P((i + 1) / n); bar(m, p, q, 0.022, INK); if (i) ball(g, p[0], p[1] - 0.09, p[2], 0.07, [[1.8, 1.15, 0.55], [1.7, 0.75, 0.55], [0.75, 1.35, 1.15], [1.6, 1.3, 0.8]][(i + k) % 4], 1.2, 7); } }

// The camp. `put[id]` is what an item becomes once it is home.
export const FIRE = [0, -100.6], SEATS = [[1.35, -103.1], [-1.3, -103.1]], PARK = [3.6, -119];
export function campKit(noise) {
  const Y = DECK.top, base = new Mesher(), put = {}, kit = (id) => { const k = { m: new Mesher(), g: new Mesher() }; put[id] = k; return k; }, at = (q, x, z, t = 0, y = 0, k = 1) => [q, [x, Y + y, z, t], k];
  for (let k = 0; k < 11; k++) { const a = k / 11 * 2 * spin, s = 0.2 + hash(k, 80) * 0.1; const q = new Mesher(); block(q, 0, s * 0.4, 0, s * 1.3, s, s, shade(CONC, 0.8 + hash(k, 81) * 0.25)); into(base, q, [FIRE[0] + Math.cos(a) * 0.7, Y, FIRE[1] + Math.sin(a) * 0.7, a]); } tub(base, FIRE[0], Y, FIRE[1], 0.62, 0.03, rgb(0x7a7377), 0.6);
  const seat = (c) => { const q = new Mesher(); for (const s of [1, -1]) { bar(q, [s * 0.26, 0, 0.26], [s * 0.26, 0.5, -0.26], 0.03, IRON); bar(q, [s * 0.26, 0, -0.3], [s * 0.26, 0.5, 0.24], 0.03, IRON); bar(q, [s * 0.26, 0.42, -0.24], [s * 0.26, 0.98, -0.42], 0.03, IRON); block(q, s * 0.28, 0.62, -0.06, 0.05, 0.03, 0.46, WOOD); } q.quad([-0.25, 0.47, 0.24], [0.25, 0.47, 0.24], [0.25, 0.4, -0.24], [-0.25, 0.4, -0.24], c); q.quad([-0.25, 0.44, -0.24], [0.25, 0.44, -0.24], [0.25, 0.98, -0.41], [-0.25, 0.98, -0.41], c); return q; };
  SEATS.forEach(([x, z], i) => into(base, seat(i ? rgb(0x8fc0b4) : rgb(0xe9a59a)), [x, Y, z, i ? 0.16 : -0.16]));
  block(base, 0.05, Y + 0.19, -103.3, 0.74, 0.38, 0.5, WOOD); for (const y of [0.1, 0.27]) block(base, 0.05, Y + y, -103.3, 0.76, 0.03, 0.52, shade(WOOD, 0.75));
  block(base, -4.3, Y + 0.05, -105.6, 0.95, 0.1, 2.05, rgb(0x9db7cf)); block(base, -4.3, Y + 0.13, -106.3, 0.6, 0.12, 0.36, PALE); loft(base, [[-5.5, Y + 0.55, -104.4, 0.1, 0.08], [-5.5, Y + 0.45, -104.4, 0.22, 0.17], [-5.5, Y + 0.1, -104.4, 0.24, 0.19], [-5.5, Y, -104.4, 0.2, 0.16]], rgb(0xd9a441), 10, 'y');
  const T = [[-2.4, -103.6], [-6.3, -103.6], [-6.3, -108.2], [-2.4, -108.2]], H = [2.7, 2.35, 1.7, 1.95]; T.forEach(([x, z], i) => bar(base, [x, Y, z], [x, Y + H[i] + 0.1, z], 0.06, WOOD));
  for (const [x, z, h, c] of [[5.9, -106, 0.5, BLUE], [5.9, -106.8, 0.42, RED], [5.2, -107.2, 0.34, CREAM]]) { block(base, x, Y + h / 2, z, 0.5, h, 0.42, c); block(base, x, Y + h, z, 0.2, 0.05, 0.05, INK); } // suitcases
  for (const [x, z] of [[6.5, -96.2], [6.5, -110.4], [-6.6, -110.4]]) bar(base, [x, Y, z], [x, Y + 3.3, z], 0.07, WOOD);
  const into2 = (k, id, [q, where, s]) => { into(k.m, q.m, where, s); into(k.g, q.g, where, s); };
  { const k = kit('stove'); into2(k, '', at(parcel('stove'), FIRE[0], FIRE[1], 0.2, 0.04, 1.35)); for (let i = 0; i < 6; i++) { const a = i / 6 * 2 * spin; bar(k.m, [FIRE[0] + Math.cos(a) * 0.55, Y + 0.05, FIRE[1] + Math.sin(a) * 0.55], [FIRE[0] + Math.cos(a) * 0.2, Y + 0.12, FIRE[1] + Math.sin(a) * 0.2], 0.08, WOOD); } }
  { const k = kit('lights'), P = [[6.5, Y + 3.25, -96.2], [6.5, Y + 3.25, -110.4], [-6.6, Y + 3.25, -110.4], [-6.6, Y + 4.3, -97.4]]; for (let i = 0; i < 4; i++) string(k.m, k.g, P[i], P[(i + 1) % 4], 15, 0.75, i); string(k.m, k.g, P[1], P[3], 19, 0.9, 2); }
  { const k = kit('canvas'), n = 8, V = (u, v) => { const x = lerp(lerp(T[0][0], T[1][0], u), lerp(T[3][0], T[2][0], u), v), z = lerp(T[0][1], T[2][1], v), y = lerp(lerp(H[0], H[1], u), lerp(H[3], H[2], u), v) - 0.34 * Math.sin(u * spin) * Math.sin(v * spin); return [x, Y + y, z]; }; k.sky = new Mesher(); for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) k.sky.quad(V(i / n, j / n), V((i + 1) / n, j / n), V((i + 1) / n, (j + 1) / n), V(i / n, (j + 1) / n), PALE, [[i / n, j / n], [(i + 1) / n, j / n], [(i + 1) / n, (j + 1) / n], [i / n, (j + 1) / n]]); for (const [x, z, a, b] of [[...T[0], 1.1, 1.2], [...T[1], -0.5, 1.2], [...T[2], -0.5, -1.3], [...T[3], 1.1, -1.3]]) bar(k.m, [x, Y + H[T.findIndex((q) => q[0] === x && q[1] === z)], z], [x + a, Y + 0.02, z + b], 0.018, PALE); }
  { const k = kit('peach'); into2(k, '', at(parcel('peach'), -0.14, -103.3, 0.5, 0.38)); for (const x of [0.16, 0.32]) { tub(k.m, x, Y + 0.38, -103.16, 0.05, 0.05, BLUE, 0.075); ball(k.m, x, Y + 0.44, -103.16, 0.045, [1, 0.66, 0.34], 0.7); } }
  { const k = kit('blanket'), c = rgb(0xd98b84), s = SEATS[0]; const q = new Mesher(); for (let i = 0; i < 6; i++) { const z = 0.28 - i * 0.1, y = 0.5 - i * 0.012, col = i % 2 ? PALE : c; q.quad([-0.34, y, z], [0.34, y, z], [0.34, y - 0.012, z - 0.1], [-0.34, y - 0.012, z - 0.1], col); } q.quad([-0.34, 0.46, -0.28], [0.34, 0.46, -0.28], [0.34, 1.02, -0.43], [-0.34, 1.02, -0.43], c); q.quad([0.34, 1.03, -0.45], [-0.34, 1.03, -0.45], [-0.36, 0.3, -0.52], [0.36, 0.3, -0.52], PALE); q.quad([-0.34, 0.1, 0.36], [0.34, 0.1, 0.36], [0.34, 0.5, 0.28], [-0.34, 0.5, 0.28], c); into(k.m, q, [s[0], Y, s[1], -0.16]); }
  { const k = kit('cake'), q = new Mesher(); table(q, 0, 0, 0.7, 0.55, 0.5, PALE); into(k.m, q, [2.75, Y, -102.3, 0.3]); into2(k, '', at(parcel('cake'), 2.75, -102.3, 0.3, 0.5, 1.15)); }
  into2(kit('radio'), '', at(parcel('radio'), -2.35, -102.3, 0.5, 0, 1.1)); into2(kit('boots'), '', at(parcel('boots'), -3.45, -104.5, 0.7, 0, 1));
  return { base, put, sky: skyCloth(noise) };
}
