// The street between the lines: two rows of arcaded shophouses, a school with
// its front gone, somebody's living room, a dike. The rows are generic (tiles,
// iron window cages, shutters, tanks, huts on the roof) and carry no names;
// what rises behind them is the OSM city of ../ebb/.
import * as THREE from 'three/webgpu';
import { hash, lerp } from '../../js/config.js';
import { Mesher, bar, block, loft } from '../../js/geo.js';
import { into, raise, rgb, shade } from '../../ebb/js/build.js';
import { DECK, FINDS, POSTS, STAIR, STREETS } from './config.js';
import { ground, stairZ } from './rules.js';
import { rect } from './signs.js';

export const CONC = rgb(0x8c8a84);
export const IRON = rgb(0x4c5254);
const RUST = rgb(0x6e4a38), TUBE = [1.5, 1.85, 1.75], WARM = [1.9, 1.15, 0.5];
const TILE = [0xb9a48c, 0x9a776a, 0x87958a, 0xbdb9ac, 0x76828c, 0xa48b66, 0x8f6a5e].map((h) => rgb(h)), METAL = [0x7f8f96, 0x6f8a80, 0x93785c, 0x8a8d90].map((h) => rgb(h)), FADED = [0xc9b9a0, 0xa9bdb6, 0xc7a29a, 0xb7b6a2].map((h) => rgb(h, 0.75));

// One kit per stretch, so that what is behind you can be left out.
export const kit = () => ({ wall: new Mesher(), gleam: new Mesher(), glass: new Mesher(), glow: new Mesher(), dull: new Mesher(), lit: new Mesher(), lamps: [], solid: [] });
// A wall along the street, facing it. s: side; seen from x = 0.
export const face = (m, x, s, z0, z1, y0, y1, c, uv = [0, 0]) => (s > 0 ? m.quad([x, y0, z0], [x, y0, z1], [x, y1, z1], [x, y1, z0], c, uv) : m.quad([x, y0, z1], [x, y0, z0], [x, y1, z0], [x, y1, z1], c, uv));
// Across it: towards whoever comes (back = false) or whoever has gone by.
export const wall = (m, z, x0, x1, y0, y1, c, uv = [0, 0], back = false) => (back ? m.quad([x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z], c, uv) : m.quad([x1, y0, z], [x0, y0, z], [x0, y1, z], [x1, y1, z], c, uv));
export const flat = (m, y, x0, x1, z0, z1, c, uv = [0, 0], down = false) => (down ? m.quad([x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1], c, uv) : m.quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], c, uv));
const cube = (m, x, y, z, w, h, d, c, skip) => { const q = new Mesher(); block(q, 0, 0, 0, w, h, d, c, skip); q.t.fill(0); into(m, q, [x, y, z]); };
const rod = (m, a, b, w, c) => { const q = new Mesher(); bar(q, a, b, w, c); q.t.fill(0); m.take(q); };
export { cube, rod };
export const print = (m, id, x, y, z, w, h, k = 1, turn = 0) => { const q = new Mesher(), c = [k, k, k]; q.quad([w / 2, -h / 2, 0], [-w / 2, -h / 2, 0], [-w / 2, h / 2, 0], [w / 2, h / 2, 0], c, rect(id)); into(m, q, [x, y, z, turn]); };
export function tube(k, x, y, z, along, l = 1.2, flick = 0, i = 9) { const q = new Mesher(); block(q, 0, 0, 0, along === 'x' ? l : 0.06, 0.05, along === 'x' ? 0.06 : l, flick ? shade(TUBE, 0.7) : TUBE); for (let n = 0; n < q.t.length; n += 2) { q.t[n] = flick; q.t[n + 1] = 0; } into(k.glow, q, [x, y, z]); cube(k.wall, x, y + 0.06, z, along === 'x' ? l + 0.1 : 0.14, 0.06, along === 'x' ? 0.14 : l + 0.1, CONC); if (i) k.lamps.push({ p: [x, y - 0.25, z], c: [0.72, 1, 0.92], i, r: 15, flick, halo: 0.5 }); }

const LANE_X = [174, 186];   // where the plan's side street comes out on the left
const ARC = 3.5, STOREY = 3.1, X0 = 11.5, X1 = 15, X2 = 23;
function shop(k, s, z0, w, seed, { open = 0 } = {}) {
  const r = (n) => hash(seed, n), z1 = z0 + w, zc = z0 + w / 2, base = ground(s * 12, zc), F = open ? 3 : 3 + (r(1) > 0.5 ? 1 : 0) + (r(2) > 0.86 ? 1 : 0), top = base + ARC + (F - 1) * STOREY, c = TILE[Math.floor(r(3) * TILE.length)], { wall: m, gleam, glass, glow } = k, x = s * X0, y1 = base + ARC;
  if (open) { face(m, x, s, z0, z1, y1 + STOREY, top + 0.8, c, [w, STOREY]); } else face(m, x, s, z0, z1, y1, top + 0.8, c, [w, top - y1]);
  flat(m, y1, Math.min(x, s * X1), Math.max(x, s * X1), z0, z1, shade(c, 0.7), [0, 0], true); for (const [z, back] of [[z0, false], [z1, true]]) wall(m, z, Math.min(x, s * X2), Math.max(x, s * X2), y1, top + 0.8, shade(CONC, 0.8), [0, 0], back); flat(m, top, Math.min(x, s * X2), Math.max(x, s * X2), z0, z1, shade(CONC, 0.7));
  cube(m, s * (X0 + 0.28), base + ARC / 2 - 0.2, z0, 0.56, ARC + 0.4, 0.5, shade(c, 0.85), 'td'); k.solid.push([s > 0 ? X0 : -X0 - 0.56, z0 - 0.25, s > 0 ? X0 + 0.56 : -X0, z0 + 0.25]);

  // Ground floor: a shutter in ribs, a door beside it, a tin awning above.
  const steel = METAL[Math.floor(r(4) * 4)], door = r(5) < 0.5 ? z0 + 0.35 : z1 - 1.25; face(m, s * X1, s, z0, z1, base - 0.3, y1, shade(c, 0.6)); const a = door < zc ? z0 + 1.5 : z0 + 0.3, b = door < zc ? z1 - 0.3 : z1 - 1.5;
  for (let y = base; y < base + 2.6; y += 0.13) { const X = s * (X1 - 0.05), Y = s * (X1 - 0.085); (s > 0 ? (p, q, u, v) => gleam.quad(p, q, u, v, steel, [0, 0]) : (p, q, u, v) => gleam.quad(q, p, v, u, steel, [0, 0]))([X, y, a], [X, y, b], [Y, y + 0.13, b], [Y, y + 0.13, a]); }
  cube(m, s * (X1 - 0.16), base + 2.76, (a + b) / 2, 0.34, 0.32, b - a + 0.1, shade(steel, 0.7)); face(m, s * (X1 - 0.04), s, door, door + 0.9, base, base + 2.05, rgb(0x54453a, 0.8)); if (r(6) < 0.35) cube(gleam, s * (X1 - 0.5), base + 0.34, lerp(a, b, r(7)), 0.5, 0.68, 0.5, FADED[Math.floor(r(8) * 4)]);
  for (let i = 0; i < 3; i++) if (r(10 + i) < 0.4) { const z = lerp(z0 + 0.6, z1 - 0.4, r(13 + i)), h = 0.24 + r(16 + i) * 0.12; loft(m, [[s * (X0 + 0.9), base + h, z, 0.19, 0.19], [s * (X0 + 0.9), base, z, 0.13, 0.13]], rgb(0x7a4c3a), 8, 'y'); k.solid.push([s * (X0 + 0.9) - 0.15, z - 0.15, s * (X0 + 0.9) + 0.15, z + 0.15]); for (let q = 0; q < 6; q++) { const t = q * 1.05 + i; rod(m, [s * (X0 + 0.9), base + h, z], [s * (X0 + 0.9) + Math.cos(t) * 0.3, base + h + 0.35 + 0.25 * r(20 + q), z + Math.sin(t) * 0.3], 0.05, rgb(0x3e5a3c)); } }

  // Above: a window to a floor, behind bars more often than not.
  for (let f = open ? 2 : 1; f < F; f++) {
    const y = y1 + (f - 1) * STOREY + 0.9, h = 1.5, u0 = z0 + 0.7, u1 = z1 - 0.7, q = (n) => hash(seed * 31 + f, n), home = q(1), light = home < 0.1 ? [0.62, 0.36, 0.14] : home < 0.16 ? [0.13, 0.3, 0.38] : [0.02, 0.02, 0.02], X = x - s * 0.02; face(glass, X, s, u0, u1, y, y + h, light, [u1 - u0, 1 + f]);
    for (const z of [u0, lerp(u0, u1, 1 / 3), lerp(u0, u1, 2 / 3), u1]) cube(m, x - s * 0.04, y + h / 2, z, 0.07, h, 0.07, METAL[3]); for (const e of [y, y + h * 0.68, y + h]) cube(m, x - s * 0.04, e, (u0 + u1) / 2, 0.07, 0.07, u1 - u0, METAL[3]);
    if (light[0] > 0.1 || light[2] > 0.1) k.lamps.push({ p: [x - s * 1.2, y + 0.9, (u0 + u1) / 2], c: light[0] > light[2] ? [1, 0.62, 0.3] : [0.4, 0.8, 1], i: 3.2, r: 9 });
    if (q(2) < 0.68) { // the cage
      const o = x - s * 0.5, col = q(3) < 0.5 ? RUST : shade(METAL[3], 0.8), lo = y - 0.1, hi = y + h + 0.06; for (let z = u0; z < u1 + 0.01; z += (u1 - u0) / Math.round((u1 - u0) / 0.24)) rod(m, [o, lo, z], [o, hi, z], 0.022, col); for (const e of [lo, lerp(lo, hi, 0.36), lerp(lo, hi, 0.72), hi]) { rod(m, [o, e, u0], [o, e, u1], 0.034, col); for (const z of [u0, u1]) rod(m, [x, e, z], [o, e, z], 0.03, col); } flat(m, lo, Math.min(o, x), Math.max(o, x), u0, u1, shade(col, 0.7)); flat(m, lo - 0.01, Math.min(o, x), Math.max(o, x), u0, u1, shade(col, 0.5), [0, 0], true);
      if (q(4) < 0.4) for (let n = 0; n < 3; n++) cube(m, x - s * 0.28, lo + 0.16, lerp(u0 + 0.4, u1 - 0.4, q(5 + n)), 0.24, 0.28, 0.24, rgb(0x7a4c3a));
    } else { const z = lerp(u0 + 0.5, u1 - 0.5, q(6)); cube(m, x - s * 0.24, y - 0.36, z, 0.46, 0.5, 0.74, rgb(0xa3a59c)); rod(m, [x - s * 0.3, y - 0.6, z + 0.3], [x - s * 0.05, base + ARC, z + 0.4], 0.04, shade(CONC, 0.6)); }
    cube(m, x - s * 0.3, y + h + 0.22, (u0 + u1) / 2, 0.62, 0.07, u1 - u0 + 0.3, shade(c, 0.7));
  }

  // What the roof has collected, and a board nobody has written on.
  if (r(30) < 0.5) { const h = 2.3, d = w - 0.8, H = METAL[Math.floor(r(31) * 4)]; cube(m, s * (X0 + 4.4), top + h / 2, zc, 5.4, h, d, shade(H, 0.8)); cube(m, s * (X0 + 4.2), top + h + 0.06, zc, 6.3, 0.1, d + 0.5, H); }
  if (r(32) < 0.62) { const X = s * (X0 + 1.7 + r(33) * 1.2), Z = lerp(z0 + 1, z1 - 1, r(34)), t = top + 0.9; for (const [p, q] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) rod(m, [X + p * 0.45, top, Z + q * 0.45], [X + p * 0.45, t, Z + q * 0.45], 0.06, IRON); loft(gleam, [[X, t + 1.75, Z, 0.02, 0.02], [X, t + 1.6, Z, 0.5, 0.5], [X, t + 1.5, Z, 0.56, 0.56], [X, t, Z, 0.56, 0.56], [X, t, Z, 0.02, 0.02]], rgb(0x8f979a), 12, 'y'); }
  for (let n = 0; n < 2; n++) if (r(36 + n) < 0.55) { const X = s * (X0 + 0.5 + n), Z = lerp(z0 + 0.5, z1 - 0.5, r(38 + n)), h = 2.1 + r(40 + n) * 1.5; rod(m, [X, top, Z], [X, top + h, Z], 0.04, IRON); for (let q = 0; q < 4; q++) rod(m, [X, top + h - 0.1 - q * 0.17, Z - 0.5 + q * 0.07], [X, top + h - 0.1 - q * 0.17, Z + 0.5 - q * 0.07], 0.022, IRON); }
  if (r(44) < 0.5 && !open) { const h = 2 + r(45) * 2.2, Y = y1 + 0.5 + h / 2, on = r(46) < 0.3, col = FADED[Math.floor(r(47) * 4)], X = x - s * 0.95; cube(m, X, Y, z1 - 0.3, 1.25, h, 0.2, shade(IRON, 1.1)); for (const o of [-0.11, 0.11]) { const q = new Mesher(); wall(q, z1 - 0.3 + o, X - 0.56, X + 0.56, Y - h / 2 + 0.07, Y + h / 2 - 0.07, on ? shade(col, 0.55) : shade(col, 0.5), [0, 0], o > 0); (on ? glow : m).take(q); } for (const e of [-h / 2 + 0.2, h / 2 - 0.2]) rod(m, [X, Y + e, z1 - 0.3], [x, Y + e, z1 - 0.3], 0.06, IRON); if (on) k.lamps.push({ p: [X - s * 0.9, Y, z1 - 0.3], c: [1, 0.86, 0.66], i: 4, r: 11, halo: 0 }); }
}

// The school: two floors, and where the front of the upper one was, nothing.
// Somebody has left the light on.
function school(k, z1 = 182) {
  const { wall: m, gleam, dull } = k, z0 = 150, x = -11.5, back = -20.7, base = ground(-12, 166), fl = base + 2.95, hi = fl + 3.3, C = rgb(0xb9b7a8), P = rgb(0x7f9a8c), n = (z1 - z0) / 4, bay = (z1 - z0) / n;
  flat(gleam, fl, back, x, z0, z1, rgb(0x6d5f50), [32, 9]); flat(m, fl - 0.28, back, x, z0, z1, shade(C, 0.6), [0, 0], true); face(m, x, -1, z0, z1, fl - 0.28, fl, C); face(m, back, -1, z0, z1, base - 0.3, hi, shade(C, 0.8)); face(m, back + 0.02, -1, z0, z1, fl, fl + 1.1, P); flat(m, hi, back, x - 0.4, z0, z1, shade(C, 0.75), [0, 0], true); flat(m, hi + 0.3, back - 1, x + 0.3, z0 - 0.3, z1 + 0.3, CONC); face(m, x + 0.3, -1, z0 - 0.3, z1 + 0.3, hi, hi + 0.3, CONC);
  for (const [z, b] of [[z0, true], [z1, false]]) { wall(m, z, back, x, base - 0.3, hi, shade(C, 0.85), [0, 0], b); wall(m, z + (b ? -0.2 : 0.2), back, x, base - 0.3, hi, C, [0, 0], !b); }
  for (let i = 0; i <= n; i++) { const z = z0 + i * bay; cube(m, x - 0.25, base + 1.3, z, 0.45, 3.3, 0.45, C, 'td'); cube(m, x - 2.3, fl + 1.65, z, 0.3, 3.3, 0.3, C, 'td'); cube(m, x - 0.15, fl + 1.65, z, 0.16, 3.3, 0.16, shade(C, 0.8), 'td'); } for (const h of [0.45, 0.78, 1.05]) for (let i = 0; i < n; i++) if (hash(i, 71 + h * 100) < 0.8) rod(m, [x - 0.15, fl + h, z0 + i * bay], [x - 0.15, fl + h - (hash(i, 72) < 0.25 ? 0.4 : 0), z0 + (i + 1) * bay], 0.05, P);
  for (const z of [z0 + 12.1, z0 + 20.1]) wall(m, z, back, x - 2.3, fl, hi, shade(C, 0.9), [0, 0], z < 165), wall(m, z + (z < 165 ? -0.15 : 0.15), back, x - 2.3, fl, hi, shade(C, 0.8), [0, 0], z > 165);
  { const q = new Mesher(), w = 4.9, h = w / (820 / 480); q.quad([0, 0, w / 2], [0, 0, -w / 2], [0, h, -w / 2], [0, h, w / 2], [0.9, 0.9, 0.9], rect('board')); into(dull, q, [back + 0.12, fl + 0.95, 166]); cube(m, back + 0.12, fl + 0.88, 166, 0.16, 0.08, w + 0.2, rgb(0x6b5138)); }
  for (let a = 0; a < 3; a++) for (let b = 0; b < 4; b++) { const X = -14.9 - a * 1.5, Z = 163.2 + b * 1.85 + hash(a * 4 + b, 74) * 0.25, W = rgb(0x8a6b48), t = hash(a * 4 + b, 75); cube(m, X, fl + 0.7, Z, 0.45, 0.04, 0.66, W); for (const [p, q] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) rod(m, [X + p * 0.19, fl, Z + q * 0.28], [X + p * 0.19, fl + 0.7, Z + q * 0.28], 0.035, IRON); cube(m, X + 0.52, fl + (t < 0.2 ? 0.9 : 0.42), Z, 0.36, 0.04, 0.36, W); cube(m, X + 0.69, fl + (t < 0.2 ? 1.1 : 0.66), Z, 0.03, 0.34, 0.36, W); }
  tube(k, -15.6, hi - 0.3, 164, 'z', 1.2, 0, 11); tube(k, -18.4, hi - 0.3, 168.3, 'z', 1.2, 1, 7); tube(k, -12.9, hi - 0.25, 155, 'z', 1.2, 1, 0);
  rod(m, [-9.4, ground(-9.4, 176) - 0.2, 176], [-9.4, ground(-9.4, 176) + 11, 176], 0.11, rgb(0xa9aca6)); loft(m, [[-9.4, ground(-9.4, 176) + 11.2, 176, 0.01, 0.01], [-9.4, ground(-9.4, 176) + 11.1, 176, 0.12, 0.12], [-9.4, ground(-9.4, 176) + 10.95, 176, 0.01, 0.01]], rgb(0xb49a52), 10, 'y'); rod(m, [-9.28, ground(-9.4, 176) + 1.1, 176], [-9.3, ground(-9.4, 176) + 10.9, 176], 0.018, FADED[0]); // a pole, a rope, no flag
}

// Somebody's front room on the first floor, the set still on.
function room(k, z0, w) {
  const { wall: m, gleam, glow, lit } = k, s = 1, base = ground(12, z0 + w / 2), fl = base + ARC, hi = fl + STOREY, x = 11.6, back = 16.4, z1 = z0 + w, P = rgb(0x9db0a0), W = rgb(0x6a4a30);
  flat(gleam, fl + 0.02, x, back, z0, z1, rgb(0x7c6a58), [5, 5]); face(m, back, s, z0, z1, fl, hi, P); flat(m, hi - 0.02, x, back, z0, z1, shade(P, 0.7), [0, 0], true); wall(m, z0 + 0.06, x, back, fl, hi, shade(P, 0.9), [0, 0], true); wall(m, z1 - 0.06, x, back, fl, hi, shade(P, 0.9)); for (let z = z0 + 0.3; z < z1; z += 0.5) rod(m, [x, fl, z], [x, fl + 0.72, z], 0.03, RUST); rod(m, [x, fl + 0.72, z0], [x, fl + 0.72, z1], 0.05, RUST);
  const zc = z0 + w / 2, X = 15.5; cube(m, X + 0.2, fl + 0.3, zc, 0.6, 0.6, 2.2, W); cube(m, X + 0.28, fl + 1.28, zc, 0.62, 1.34, 1.96, rgb(0x3a2c22)); const q = new Mesher(); q.quad([0, 0, -0.84], [0, 0, 0.84], [0, 1.15, 0.84], [0, 1.15, -0.84], [1.25, 1.35, 1.4], rect('film')); into(lit, q, [X - 0.04, fl + 0.72, zc]);
  cube(m, 13.1, fl + 0.3, zc + 1.6, 0.9, 0.45, 0.9, rgb(0x8a5a4c)); cube(m, 13.1 - 0.4, fl + 0.72, zc + 1.6, 0.16, 0.6, 0.9, rgb(0x8a5a4c)); k.lamps.push({ p: [14.3, fl + 1.5, zc], c: [0.5, 0.85, 1], i: 9, r: 13, flick: 2, halo: 0 }); k.tv = [X - 0.2, fl + 1.3, zc]; rod(m, [14, hi, zc], [14, hi - 0.5, zc], 0.02, IRON); cube(glow, 14, hi - 0.6, zc, 0.16, 0.1, 0.16, [0.3, 0.16, 0.06]);
}

// Poles down both kerbs, and everything that hangs between them.
function wires(k, from, to) {
  const { wall: m, glow } = k, poles = []; for (let z = from, i = 0; z < to; z += 21, i++) { const s = i % 2 ? 1 : -1, x = s * 10.7, y = ground(x, z), h = 8.2; loft(m, [[x, y + h, z, 0.1, 0.1], [x, y - 0.3, z, 0.17, 0.17]], CONC, 8, 'y'); cube(m, x, y + h - 0.5, z, 1.7, 0.1, 0.1, IRON); poles.push([x, y + h - 0.42, z]); k.solid.push([x - 0.15, z - 0.15, x + 0.15, z + 0.15]); if (i % 4 !== 2) { const X = x - s * 1.5, Y = y + 5.4; rod(m, [x, Y - 0.2, z], [X, Y + 0.12, z], 0.06, IRON); cube(m, X, Y + 0.16, z, 0.5, 0.1, 0.26, IRON); cube(glow, X, Y + 0.08, z, 0.4, 0.06, 0.18, WARM); k.lamps.push({ p: [X, Y - 0.15, z], c: [1, 0.66, 0.34], i: 46, r: 30, halo: 0.75 }); } }
  for (let i = 0; i + 1 < poles.length; i++) for (const o of [-0.7, 0, 0.7]) { const [a, b] = [poles[i], poles[i + 1]]; let p = null; for (let q = 0; q <= 7; q++) { const t = q / 7, v = [lerp(a[0], b[0], t) + o, lerp(a[1], b[1], t) - Math.sin(t * Math.PI) * (0.7 + 0.3 * hash(i, o * 10)), lerp(a[2], b[2], t)]; if (p) rod(m, p, v, 0.03, rgb(0x16181a)); p = v; } }
}

// A flight with solid sides. [z top, z bottom] as in STREETS.
export function stairs(k, [a, b]) {
  const { wall: m, gleam, dull } = k, lo = ground(0, b), n = Math.round((DECK - lo) / 0.17), d = (b - a) / n, rise = (DECK - lo) / n, C = rgb(0x93918a), q = Math.sign(b - a);
  for (let i = 0; i < n; i++) { const y = DECK - i * rise, z = a + i * d; flat(gleam, y - rise * 0.5, -STAIR, STAIR, Math.min(z, z + d), Math.max(z, z + d), C); wall(m, z + d, -STAIR, STAIR, y - rise * 1.5, y - rise * 0.5, shade(C, 0.72), [0, 0], q > 0); flat(gleam, y - rise * 0.5 + 0.004, -STAIR, STAIR, Math.min(z + d, z + d * 0.84), Math.max(z + d, z + d * 0.84), rgb(0xa38a3c)); }
  for (const s of [1, -1]) { const X = s * (STAIR + 0.14), h = 0.95, P = (x, y, z) => [x, y, z]; for (const o of [0.14, -0.14]) { const pts = [P(X + o, lo - 0.5, a), P(X + o, lo - 0.5, b), P(X + o, lo + h, b), P(X + o, DECK + h, a)], c = shade(CONC, 0.9); ((o > 0) === (q > 0) ? m.quad(pts[1], pts[0], pts[3], pts[2], c, [0, 0]) : m.quad(...pts, c, [0, 0])); } const t = [P(X - 0.16, DECK + h, a), P(X + 0.16, DECK + h, a), P(X + 0.16, lo + h, b), P(X - 0.16, lo + h, b)]; q > 0 ? m.quad(t[3], t[2], t[1], t[0], CONC, [0, 0]) : m.quad(...t, CONC, [0, 0]); wall(m, b + q * 0.02, X - 0.16, X + 0.16, lo - 0.5, lo + h, CONC, [0, 0], q > 0); wall(m, a, X - 0.16, X + 0.16, DECK, DECK + h, CONC, [0, 0], q < 0); }
  // The gauge: what the water here really measures.
  const X = -(STAIR + 0.5), Z = lerp(a, b, 0.5), q2 = new Mesher(), w = 0.34, hgt = 5.5; cube(m, X, -1.1 + hgt / 2, Z, w + 0.1, hgt + 0.1, 0.06, IRON); q2.quad([w / 2, -1.1, 0], [-w / 2, -1.1, 0], [-w / 2, 4.4, 0], [w / 2, 4.4, 0], [0.9, 0.9, 0.9], rect('gauge')); into(dull, q2, [X, 0, Z - 0.05]); into(dull, q2, [X, 0, Z + 0.05, Math.PI]);
}

// `ruin`: the same rows the morning after, for ../../trip/street.js. The same
// shops in the same places; no stairs, and nothing across the lane at z = 180.
export function makeTown(ruin = false) {
  const A = kit(), B = kit(), D = kit(); let n = 1;
  const row = (k, s, z0, z1, skip = []) => { let z = z0; while (z < z1 - 3) { const gap = skip.find(([a, b]) => z >= a - 0.1 && z < b); if (gap) { z = gap[1]; continue; } const next = Math.min(z1, ...skip.map((v) => v[0]).filter((v) => v > z)), w = next - z < 9 ? (next - z > 6.4 ? (next - z) / 2 : next - z) : 4.5 + hash(n, 91) * 1.1; if (ruin && s < 0 && z < LANE_X[1] && z + w > LANE_X[0]) n++; else shop(k, s, z, w, n++); z += w; } };
  row(A, 1, 128.5, 195); row(A, -1, 128.5, 195, [[150, 182]]); school(A, ruin ? LANE_X[0] : 182); wires(A, 138, 193); if (!ruin) for (const s of [STREETS[0].down, STREETS[0].up]) stairs(A, s);
  row(B, 1, 212.5, 262, [[235.4, 240.6]]); row(B, -1, 212.5, 262); shop(B, 1, 235.4, 5.2, 500, { open: 1 }); room(B, 235.4, 5.2); wires(B, 224, 262); if (!ruin) { stairs(B, STREETS[1].down); stairs(B, STREETS[1].up); stairs(D, STREETS[2].down); }

  { // the telephone, in the arcade
    const [x, z] = FINDS.phone.at, y = ground(x, z), X = 14.72, R = rgb(0xa8382c); cube(A.wall, X, y + 1.45, z, 0.4, 0.95, 0.72, rgb(0x6f8f88)); cube(A.gleam, X - 0.22, y + 1.42, z, 0.2, 0.5, 0.36, R); cube(A.gleam, X - 0.34, y + 1.5, z - 0.11, 0.07, 0.3, 0.08, rgb(0x191919)); cube(A.glow, X - 0.33, y + 1.5, z + 0.07, 0.02, 0.12, 0.1, [0.5, 1.1, 0.8]); rod(A.wall, [X, y, z], [X, y + 1, z], 0.1, IRON); A.lamps.push({ p: [X - 0.9, y + 2.2, z], c: [0.7, 1, 0.9], i: 5, r: 8, halo: 0 }); tube(A, X - 0.7, y + 3.3, z, 'z', 0.8, 0, 0);
    const [u, v] = FINDS.notice.at, h = ground(u, v); for (const o of [-0.5, 0.5]) rod(B.wall, [-10.7, h - 0.2, v + o], [-10.7, h + 2.5, v + o], 0.08, IRON); const q = new Mesher(), W = 1.3, H = W / (520 / 590); q.quad([0, 0, W / 2], [0, 0, -W / 2], [0, H, -W / 2], [0, H, W / 2], [1, 1, 1], rect('notice')); into(B.dull, q, [-10.64, h + 0.95, v]); cube(B.wall, -10.7, h + 0.95 + H / 2, v, 0.05, H + 0.06, W + 0.06, IRON); B.solid.push([-10.8, v - 0.65, -10.6, v + 0.65]); B.lamps.push({ p: [-9.2, h + 3, v], c: [1, 0.8, 0.55], i: 5, r: 8, halo: 0 });
  }
  return [A, B, D];
}

// The other city, where it can be seen from here.
export function backdrop(city) {
  const seen = city.houses.filter((b) => { const e = b.p.reduce((m, v, i) => (i % 2 ? [m[0], m[1], Math.min(m[2], v), Math.max(m[3], v)] : [Math.min(m[0], v), Math.max(m[1], v), m[2], m[3]]), [1e9, -1e9, 1e9, -1e9]); return e[2] > -60 && e[3] < 262 && e[0] > -190 && e[1] < 260 && (e[1] < -24.5 || e[0] > 24.5); });
  const { parts } = raise({ houses: seen }, true), front = new THREE.BufferGeometry(), F = { p: [], n: [], t: [], c: [], k: [], i: [] }, plain = new Mesher(); for (const q of parts) { const base = F.p.length / 3; for (const a of 'pntck') for (const v of q.front[a]) F[a].push(v); for (const v of q.front.i) F.i.push(base + v); q.plain.t.fill(0); plain.take(q.plain); }
  for (const [name, a, size] of [['position', F.p, 3], ['normal', F.n, 3], ['uv', F.t, 2], ['color', F.c, 3], ['aInfo', F.k, 4]]) front.setAttribute(name, new THREE.Float32BufferAttribute(a, size)); front.setIndex(F.i); front.computeBoundingSphere(); for (let i = 0; i < plain.c.length; i++) plain.c[i] *= 0.45; return { front, plain: plain.build(), n: seen.length };
}

// Four-legged blocks, thrown at the foot of the dike.
export function blocks(mat) {
  const m = new Mesher(), dirs = [[0, 1, 0], [0.943, -0.333, 0], [-0.471, -0.333, 0.816], [-0.471, -0.333, -0.816]]; for (const d of dirs) { const q = new Mesher(); loft(q, [[0, 0, -0.1, 0.34, 0.34], [0, 0, 1.15, 0.23, 0.23], [0, 0, 1.22, 0.01, 0.01]], rgb(0x8d8c86), 9); const g = q.build(); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(...d))); const b = m.p.length / 3, P = g.attributes.position.array, N = g.attributes.normal.array; m.p.push(...P); m.n.push(...N); m.c.push(...q.c); m.t.push(...q.t.map(() => 0)); for (const i of q.i) m.i.push(b + i); }
  const at = []; for (const s of [1, -1]) for (let x = 6.4; x < 62; x += 1.9) for (let r = 0; r < 3; r++) if (hash(Math.round(x * 10) + r, 95 + s) < 0.93) at.push([s * (x + r * 0.8), 281.4 + r * 1.9 + hash(Math.round(x * 10), 96 + r) * 0.8, 2.7 - r * 1.25]); const o = new THREE.InstancedMesh(m.build(), mat, at.length), M = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), one = new THREE.Vector3(1.15, 1.15, 1.15);
  at.forEach(([x, z, y], i) => { e.set(hash(i, 97) * 6, hash(i, 98) * 6, hash(i, 99) * 6); o.setMatrixAt(i, M.compose(new THREE.Vector3(x, y, z), q.setFromEuler(e), one)); }); o.frustumCulled = false; return o;
}

// The boat that turns up whenever the street is too deep. Bow = +z.
export function sampan() {
  const m = new Mesher(), glow = new Mesher(), W = rgb(0x6b5440), D = rgb(0x4b3b2e), R = [[-2.5, 0.52, 0.42], [-2.2, 0.66, 0.34], [-1, 0.78, 0.24], [0.6, 0.76, 0.24], [1.9, 0.52, 0.34], [2.75, 0.14, 0.58]]; // z, half width, height of the rim
  for (let i = 0; i < R.length - 1; i++) { const [a, w, h] = R[i], [b, v, g] = R[i + 1]; for (const s of [1, -1]) { const o = [[s * w, h, a], [s * v, g, b], [s * v * 0.6, -0.22, b], [s * w * 0.66, -0.25, a]], n = o.map(([x, y, z]) => [x * 0.94, y, z]); s > 0 ? (m.quad(o[3], o[0], o[1], o[2], W, [0, 0]), m.quad(n[3], n[2], n[1], n[0], D, [0, 0])) : (m.quad(o[3], o[2], o[1], o[0], W, [0, 0]), m.quad(n[3], n[0], n[1], n[2], D, [0, 0])); rod(m, o[0], o[1], 0.06, shade(W, 1.25)); } m.quad([-w * 0.8, 0, a], [-v * 0.8, 0, b], [v * 0.8, 0, b], [w * 0.8, 0, a], shade(D, 1.2), [0, 0]); }
  for (const [z, w] of [[-1.3, 0.76], [0.9, 0.72]]) cube(m, 0, 0.24, z, w * 2, 0.05, 0.3, shade(W, 1.15)); rod(m, [0.1, 0.45, 2.3], [0.14, 1.75, 2.42], 0.045, W); rod(m, [0.14, 1.73, 2.42], [0.14, 1.77, 2.86], 0.035, W); cube(m, 0.14, 1.62, 2.84, 0.2, 0.04, 0.2, IRON); cube(m, 0.14, 1.32, 2.84, 0.2, 0.04, 0.2, IRON); cube(glow, 0.14, 1.47, 2.84, 0.13, 0.22, 0.13, [2.2, 1.25, 0.5]); return { body: m.build(), glow: glow.build(), lamp: [0.14, 1.47, 2.84] };
}

// Six lamps and a hull, far enough out to be anybody's.
export function ship() {
  const m = new Mesher(), glow = new Mesher(), K = rgb(0x1c2226), lamps = []; loft(m, [[0, 1.2, -15, 0.2, 1.4], [0, 1, -13, 2.6, 2], [0, 0.9, 0, 3.3, 2], [0, 1.1, 10, 2.6, 2.2], [0, 1.9, 15.5, 0.2, 1.6]], K, 14); cube(m, 0, 4, -8, 4, 3.4, 6, K); cube(m, 0, 6.4, -8.6, 2.8, 1.6, 3.6, K); rod(m, [0, 2, 5], [0, 12, 5], 0.24, K); rod(m, [0, 11, 5], [0, 4, 14], 0.05, K); rod(m, [0, 11, 5], [0, 6, -7], 0.05, K); for (let i = 0; i < 6; i++) { const z = -11 + i * 4.4, y = 4.2 + Math.sin(i / 5 * Math.PI) * 1.6; cube(glow, 1.8, y, z, 0.34, 0.34, 0.34, [2.4, 1.4, 0.55]); lamps.push([1.8, y, z]); } for (let i = 0; i < 3; i++) cube(glow, 2.03, 4.4, -10 + i * 1.9, 0.04, 0.6, 0.8, [1.2, 0.75, 0.35]); return { body: m.build(), glow: glow.build(), lamps };
}
export { ARC, X0, POSTS, stairZ };
