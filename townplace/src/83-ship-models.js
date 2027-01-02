// 83-ship-models: everything you can see from the deck, built in code.
// Two levels for the ship: L0 under sail (blocks, seen from outside),
// L2 at anchor (the deck you live on). Villages have the same two.
// Ship space: +z bow, -x starboard, y 0 is the deck. Villages: +z is the
// sea. Shapes are generic and invented. Only the lines where land meets
// water come from somewhere: pieces of OSM coast, cut up and put together
// as a shore that does not exist (96).
// The ship was drawn 16.5 m long and is built BIG times that: hull, house,
// masts and sails are stretched, things people use are moved and keep
// their size (`move`), so coordinates below are still the small boat's.
import * as THREE from 'three';
import { mulberry32, makeNoise2d } from './00-util.js';
import { Build, at, ring } from './82-ship-paint.js';
import { BIG, PLACES, MAIN, FORE, LINES, SEATS, THING, beam, frontOf, gunwale, inlandOf, keel, rake, deckQ, inner, shift, shoreLine } from './81-ship-log.js';
import { ISLE_RINGS } from './96-ship-coast.js';

// The ship is a chocolate bar: milk planks, dark timber, a wafer deck,
// cream running over the rail, sugar-almond cloth.
const WOOD = 0x7a4527, DARK = 0x43241a, DECK = 0xd0a468, TEAL = 0x7fc0ae, CREAM = 0xf6e8c8, BRICK = 0xe48c97, LEAD = 0x54291c, ROSE = 0xefb0b8, APRICOT = 0xf0b184, IRON = 0x3c4450, ROPE = 0xc9a86c, LAMP = 0xffc46a;
export const WATER = -1.5; // sea level in ship space
const TALL = 1.25; // masts and sails, upwards
const stretch = (y = 1) => new THREE.Matrix4().makeScale(BIG, y, BIG);
// Draw a thing where the bigger deck has it: beside `a`, its own place by default.
const move = (b, a, draw) => { const [x, z] = shift(a); b.base = at(x, 0, z); draw(); b.base = null; };
const lerp = (a, b, t) => a + (b - a) * t, sm = (t) => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };

// --- hull lines ---
const side = (z, q, out = 0) => [beam(z) * q ** 0.25 + out, lerp(keel(z), gunwale(z), q), z - rake(z, q)];

function hull(b, near) {
  const zs = near ? [...Array(27)].map((_, i) => (-7.8 + i * 16.5 / 26) * BIG) : LINES.map((l) => l[0]), Z = (v) => v * BIG;
  const strip = (q0, q1, color, out, opt = {}) => {
    const n = near ? Math.max(1, Math.round((q1 - q0) * 8)) : 1, qs = [...Array(n + 1)].map((_, i) => lerp(q0, q1, i / n));
    b.loft(zs.map((z) => qs.map((q) => side(z, q, out))), color, { closed: false, lo: 0.7, hi: 1.05, ...opt });
    b.loft(zs.map((z) => [...qs].reverse().map((q) => { const p = side(z, q, out); return [-p[0], p[1], p[2]]; })), color, { closed: false, lo: 0.7, hi: 1.05, ...opt });
  };
  strip(0, 0.3, LEAD, 0); strip(0.29, 0.77, WOOD, 0, { plank: near ? 0.24 : 0 }); strip(0.74, 0.83, ROSE, 0.05); strip(0.79, 1, WOOD, 0, { plank: near ? 0.2 : 0 });
  for (let i = 0; i < 4; i++) { const a = side(Z(8.68), i / 4), c = side(Z(8.68), (i + 1) / 4); b.bar([0, a[1], a[2]], [0, c[1] + (i === 3 ? 0.35 : 0.02), c[2] + (i === 3 ? 0.12 : 0)], 0.16, DARK, { seg: near ? 7 : 5 }); } // stem post
  const t = Z(-7.8), back = [...Array(5)].map((_, i) => side(t, 0.02 + i * 0.245)); // transom
  b.loft([[...back.map((p) => [-p[0], p[1], t]).reverse(), ...back], [...back.map((p) => [-p[0] * 0.98, p[1], t + 0.05]).reverse(), ...back.map((p) => [p[0] * 0.98, p[1], t + 0.05])]], 0x7d4d32, { cap0: true, cap1: true, plank: near ? 0.22 : 0 }); b.box(Z(3.5), 0.13, 0.26, 0, gunwale(t) + 0.02, t + 0.04, CREAM, { lo: 0.85 });
  for (const s of [1, -1]) { // painted eye, so she can see where she is going
    const p = side(Z(6.7), 0.62), f = side(Z(7), 0.62), a = side(Z(6.4), 0.62), up = side(Z(6.7), 0.7), lo = side(Z(6.7), 0.54), ry = s * Math.atan2(a[2] - f[2] ? f[2] - a[2] : 1, a[0] - f[0]), tip = Math.atan2(up[0] - lo[0], up[1] - lo[1]) * 0.7; p[0] += 0.06 * Math.sin(Math.abs(ry)); p[2] += 0.06 * Math.cos(ry);
    b.add(new THREE.CylinderGeometry(0.38, 0.38, 0.05, near ? 14 : 8).rotateX(Math.PI / 2), at(s * p[0], p[1], p[2], tip, ry, 0), CREAM, { lo: 0.95 });
    b.add(new THREE.CylinderGeometry(0.19, 0.19, 0.09, near ? 12 : 6).rotateX(Math.PI / 2), at(s * (p[0] + 0.01), p[1] - 0.03, p[2] + 0.02, tip, ry, 0), 0x14202b, { ink: 0 });
  }
  // cream over the rail: a wavy edge outside, near and far alike
  for (const s of [1, -1]) { const zd = [...Array(near ? 85 : 57)].map((_, i, a) => lerp(Z(-7.7), Z(8.1), i / (a.length - 1))), low = (i) => 0.9 - 0.15 * Math.max(0, Math.sin(i * 1.45)) * (0.55 + 0.45 * Math.sin(i * 0.61 + s)); b.loft(zd.map((z, i) => { const r = [side(z, 1, 0.09), side(z, 0.95, 0.1), side(z, low(i), 0.075)].map((p) => [s * p[0], p[1], p[2]]); return s > 0 ? r.reverse() : r; }), CREAM, { closed: false, lo: 0.92, hi: 1.06, ink: 0.8, gloss: 0.25 }); }
  const foot = (z) => { const q = deckQ(z); return [Math.max(0.03, beam(z) * q ** 0.25 - 0.1), 0, z - rake(z, q)]; };
  b.loft(zs.map((z) => { const f = foot(z); return [f, [-f[0], 0, f[2]]]; }), DECK, { closed: false, ink: 0, lo: 1, hi: 1, plank: near ? 0.21 : 0, tint: 0.02 });
  for (const s of [1, -1]) {
    const wall = zs.map((z) => { const g = gunwale(z), f = foot(z), top = [s * Math.max(0.02, beam(z) - 0.1), g, z], low = [s * f[0], 0, f[2]]; return s > 0 ? [top, low] : [low, top]; });
    b.loft(wall, 0x9a6540, { closed: false, ink: 0, plank: near ? 0.2 : 0 });
    b.loft(zs.map((z) => { const x = s * beam(z), g = gunwale(z), w = 0.13; return [[x + w, g - 0.05, z], [x + w, g + 0.06, z], [x - w, g + 0.06, z], [x - w, g - 0.05, z]]; }), CREAM, { lo: 0.85, cap0: true, cap1: true });
    if (near) for (let z = Z(-7); z < Z(7); z += 1.2) b.box(0.1, gunwale(z) - 0.03, 0.12, s * (inner(z) - 0.02), (gunwale(z) - 0.03) / 2, z, DARK, { ink: 0 });
  }
}

// Battened lug sail. foot/head: [fore z, aft z, y at fore, rise towards aft].
function sail(b, x, foot, head, near, color) {
  const n = 7, cols = near ? 7 : 4, edge = (i) => foot.map((f, k) => lerp(f, head[k], (i / n) ** (k === 3 ? 1.6 : 1)));
  const pt = (i, u, off) => { const [f, a, y, r] = edge(i), v = (i % 1 === 0 ? 0 : 1); return [x + off + 0.42 * Math.sin(Math.PI * u) * Math.sin(Math.PI * Math.min(1, i / n + 0.12)) + v * 0.1, y + r * u, lerp(f, a, u) + v * 0.16 * (u > 0.9 ? 1 : 0)]; };
  const us = [...Array(cols)].map((_, k) => k / (cols - 1)), rings = [];
  for (let i = 0; i <= n; i += near ? 0.5 : 1) rings.push([...us.map((u) => pt(i, u, 0.02)), ...[...us].reverse().map((u) => pt(i, u, -0.02))]);
  b.loft(rings, color, { lo: 0.72, hi: 1.12, tint: 0.1, gloss: -1, cap0: true, cap1: true });
  for (let i = 0; i <= n; i++) for (const o of [0.05]) b.bar(pt(i, 0, o), pt(i, 1, o), i === 0 || i === n ? 0.075 : 0.035, i === 0 || i === n ? DARK : 0x6f4a2c, { ink: near ? 0.8 : 0 });
  if (near) return;
  const q = pt(2, 0.35, 0.05); b.box(0.03, 0.75, 0.9, q[0], q[1] + 0.3, q[2], 0xd9a53f, { ink: 0 }); const r = pt(4, 0.62, 0.05); b.box(0.03, 0.6, 0.6, r[0], r[1] + 0.35, r[2], TEAL, { ink: 0 });
}
function lantern(b, x, y, z, s = 1) {
  b.cyl(0.1 * s, 0.12 * s, 0.22 * s, x, y, z, LAMP, { glow: 1, seg: 6, ink: 1 }); b.cyl(0.03 * s, 0.14 * s, 0.07 * s, x, y + 0.145 * s, z, IRON, { seg: 6 }); b.cyl(0.13 * s, 0.11 * s, 0.05 * s, x, y - 0.13 * s, z, IRON, { seg: 6 });
  b.bar([x, y + 0.18 * s, z], [x, y + 0.34 * s, z], 0.012, IRON, { ink: 0 });
}
const beside = (a, x, y, z) => { const [dx, dz] = shift(a); return [x + dx, y, z + dz]; };
export const LAMPS = [[0.38, 2.18, MAIN - 0.34], beside(THING.stove, 1.05, 2.0, -0.9), [-0.9 * BIG, 1.95, -5.5 * BIG]]; // mast, stove, stern

// --- L0: what the sea sees ---
export function shipFar() {
  const b = new Build(3); hull(b, false);
  b.cyl(0.13, 0.22, 10.6 * TALL, 0, 5.3 * TALL, MAIN, DARK, { seg: 6 }); b.cyl(0.09, 0.16, 7.4 * TALL, 0, 3.7 * TALL, FORE, DARK, { seg: 6 });
  // sheeted out to port, the way they sit with the wind on the quarter
  for (const [z, turn, draw] of [[MAIN, -0.82, () => sail(b, 0.2, [1.7, -4.9, 1.95, 0.3], [0.7, -2.8, 8.6, 1.7], false, BRICK)], [FORE, -0.7, () => sail(b, 0.16, [1.5, -2.3, 2.1, 0.2], [0.7, -1.4, 5.8, 1], false, APRICOT)]]) { b.base = at(0, 0, z, 0, turn, 0).multiply(stretch(TALL)); draw(); }
  b.base = stretch();
  b.box(2.5, 2, 2.8, 0, 1, -3.8, 0xa86a42, { ink: 1 }); b.box(3, 0.16, 3.4, 0, 2.1, -3.8, TEAL); b.box(0.5, 0.45, 0.06, 0.7, 1.25, -2.38, LAMP, { glow: 1, ink: 0 }); b.box(0.06, 0.45, 0.8, -1.27, 1.25, -3.8, LAMP, { glow: 1, ink: 0 }); b.box(0.06, 0.45, 0.8, 1.27, 1.25, -3.8, LAMP, { glow: 1, ink: 0 }); b.base = null;
  move(b, THING.stove, () => b.cyl(0.35, 0.42, 0.7, 1.75, 0.35, -1.1, 0xa5573a)); move(b, THING.table, () => b.box(1.5, 0.5, 0.8, -1, 0.3, 2.9, DECK)); move(b, THING.net, () => b.ball(0.7, 1.2, 0.3, 4.7, 0x6f8a78, { sy: 0.5 })); move(b, THING.hatch, () => b.box(1.1, 0.34, 1, -0.95, 0.17, -0.35, 0x9a6540));
  for (const l of LAMPS) lantern(b, ...l, 1.3);
  b.box(0.02, 0.45, 1.4, 0, 10.5 * TALL, MAIN - 0.75, 0xd9a53f, { ink: 0.6 });
  // Six on board: five crew and you, in the orange scarf, at the wheel.
  const man = (x, z, h, c, hat) => move(b, [x, z], () => { b.cyl(0.12, 0.24, h * 0.72, x, h * 0.36, z, c, { seg: 6 }); b.ball(0.15, x, h * 0.86, z, 0xc98b62, { detail: 0 }); b.cyl(0.05, 0.19, 0.12, x, h * 0.97, z, hat, { seg: 6 }); });
  man(1, -1.2, 1.55, TEAL, 0x8d2f2a); man(-0.9, 6.4, 1.8, 0x31586a, 0x25364a); man(1.2, 4.2, 1.3, 0xe0ac3a, 0xe0ac3a); man(-0.8, 0.6, 1.4, 0x74496b, 0xb9b9bd); man(2, 1.7, 1.7, 0x3d4a63, 0xd8bd80);
  move(b, THING.wheel, () => { b.cyl(0.12, 0.24, 1.19, 0.1, 0.59, -6.5, 0x51604f, { seg: 6 }); b.ball(0.15, 0.1, 1.42, -6.5, 0xc98b62, { detail: 0 }); b.cyl(0.05, 0.19, 0.12, 0.1, 1.6, -6.5, 0x3b2a22, { seg: 6 }); b.cyl(0.15, 0.17, 0.12, 0.1, 1.3, -6.5, 0xe57a2e, { seg: 6, ink: 0 }); b.cyl(0.42, 0.42, 0.07, 0.1, 1, -5.95, DARK, { rx: Math.PI / 2, seg: 10 }); });
  return b.done();
}

// --- L2: where you live ---
export function shipNear() {
  const b = new Build(5); hull(b, true);
  b.cyl(0.15, 0.21, 10.6 * TALL, 0, 5.3 * TALL, MAIN, DARK, { seg: 10 }); b.cyl(0.11, 0.15, 7.4 * TALL, 0, 3.7 * TALL, FORE, DARK, { seg: 9 });
  for (const y of [0.9, 1.6, 2.5]) b.cyl(0.22, 0.22, 0.08, 0, y, MAIN, IRON, { seg: 10 });
  // furled sails: folds of cloth and battens over the boom
  const furl = (z0, z1, y, x, h, c) => {
    const n = 21, tie = (t) => 0.72 + 0.28 * Math.abs(Math.sin(t * Math.PI * 5)) ** 0.6;
    b.loft([...Array(n)].map((_, i) => { const t = i / (n - 1), k = tie(t) * (t === 0 || t === 1 ? 0.8 : 1); return ring(14, (a, u) => { const f = 1 + 0.2 * Math.sin(a * 6 + t * 5) * (u > 0.25 && u < 0.75 ? 1 : 0.7); return [x + Math.sin(a) * 0.23 * k * f, y + h / 2 - Math.cos(a) * h * 0.52 * k * f, lerp(z0, z1, t)]; }); }), c, { cap0: true, cap1: true, lo: 0.5, hi: 1.12, tint: 0.1 });
    for (let i = 0; i < 4; i++) for (const s of [1, -1]) b.bar([x + s * (0.19 + 0.03 * (i % 2)), y + h * (0.16 + i * 0.22), z0 - 0.12 * (i % 3)], [x + s * (0.19 + 0.03 * (i % 2)), y + h * (0.18 + i * 0.22), z1 + 0.14 * ((i + 1) % 3)], 0.026, 0xa9783f, { ink: 0.5 });
    b.bar([x, y - 0.06, z0 - 0.35], [x, y - 0.06, z1 + 0.35], 0.085, DARK);
    for (let k = 0; k <= 5; k++) { const z = lerp(z0, z1, k / 5), e = k === 0 ? 0.06 : k === 5 ? -0.06 : 0; b.loft([-0.035, 0.035].map((d) => ring(9, (a) => [x + Math.sin(a) * 0.235, y + h / 2 - 0.03 - Math.cos(a) * h * 0.52, z + e + d])), ROPE, { ink: 0.5 }); }
  };
  furl(-3.4 * BIG, 3 * BIG, 2.62, 0.4, 0.86, BRICK); furl(3.5 * BIG, 7 * BIG, 2.52, 0.3, 0.66, APRICOT);
  // deckhouse: walls, roof and windows stretch; door, register and ring do not
  b.base = stretch();
  b.box(2.5, 2, 2.8, 0, 1, -3.8, 0xa86a42, { plank: 0.23 }); b.box(3, 0.1, 3.4, 0, 2.05, -3.8, DARK); b.loft([-5.5, -4.65, -3.8, -2.95, -2.1].map((z, i) => { const h = 2.12 + 0.14 * Math.sin(i / 4 * Math.PI); return [[1.55, h - 0.03, z], [1.55, h + 0.08, z], [0, h + 0.2, z], [-1.55, h + 0.08, z], [-1.55, h - 0.03, z]]; }), TEAL, { cap0: true, cap1: true, plank: 0.3 });
  for (const [x, z, ry] of [[-1.27, -3.3, 0], [-1.27, -4.4, 0], [1.27, -3.3, 0], [1.27, -4.4, 0]]) { b.box(0.06, 0.52, 0.66, x, 1.3, z, LAMP, { glow: 1, ink: 0, ry }); b.box(0.09, 0.06, 0.78, x, 1.58, z, DARK); b.box(0.09, 0.06, 0.78, x, 1.02, z, DARK); b.box(0.08, 0.52, 0.05, x, 1.3, z, DARK, { ink: 0 }); }
  b.base = null;
  move(b, [0.35, -2.37], () => { b.box(0.82, 1.72, 0.07, 0.35, 0.9, -2.37, TEAL, { plank: 0.2 }); b.box(0.94, 0.09, 0.1, 0.35, 1.8, -2.36, DARK); b.ball(0.035, 0.05, 0.9, -2.31, 0xe0b04a, { detail: 0 }); });
  move(b, THING.paper, () => { b.box(0.52, 0.66, 0.03, -0.75, 1.42, -2.37, 0xf1e4c4, { ink: 1, lo: 0.95 }); for (let i = 0; i < 6; i++) b.box(0.36, 0.022, 0.01, -0.75, 1.62 - i * 0.075, -2.35, i === 5 ? 0xc0392b : 0x39424e, { ink: 0 }); b.cyl(0.07, 0.07, 0.02, -0.62, 1.2, -2.35, 0xb8322a, { rx: Math.PI / 2, ink: 0, seg: 10 }); }); // the register
  move(b, [1.0, -2.33], () => { b.add(new THREE.TorusGeometry(0.27, 0.075, 7, 14), at(1.0, 1.25, -2.33), 0xe07a3a, { paint: (x, y) => (Math.abs(Math.atan2(y, x) * 2 / Math.PI % 1) < 0.35 ? [1.05, 1.9, 2.6] : [1, 1, 1]) }); });
  // roof garden: pots, a crate, a rack of drying fish
  move(b, [-0.35, -2.5], () => { for (let i = 0; i < 4; i++) { const x = -1.1 + i * 0.5; b.cyl(0.15, 0.11, 0.22, x, 2.42, -2.5, i % 2 ? 0xb5603f : 0x3f6f86, { seg: 7 }); for (let k = 0; k < 5; k++) b.bar([x, 2.5, -2.5], [x + Math.sin(k * 2.4 + i) * 0.19, 2.85 + 0.1 * (k % 3), -2.5 + Math.cos(k * 2.4 + i) * 0.19], 0.03, k % 2 ? 0x5d9a55 : 0x3f7a4b, { r1: 0.006, seg: 4, ink: 0.4 }); } });
  move(b, [0.75, -4.6], () => { b.box(0.8, 0.5, 0.6, 0.75, 2.5, -4.6, 0xb08446, { plank: 0.16, ry: 0.2 }); }); move(b, [-0.6, -4.9], () => { b.bar([-1.2, 2.3, -4.9], [-1.2, 3.1, -4.9], 0.03, DARK); b.bar([0, 2.3, -4.9], [0, 3.1, -4.9], 0.03, DARK); b.bar([-1.3, 3.05, -4.9], [0.1, 3.05, -4.9], 0.025, DARK); for (let i = 0; i < 6; i++) b.ball(0.075, -1.1 + i * 0.2, 2.82, -4.9, 0xb9b08c, { sy: 2.3, sz: 0.5, detail: 0, ink: 0.7 }); });
  // galley: clay stove, wok, shelf, tarpaulin
  move(b, THING.stove, () => {
    b.cyl(0.43, 0.36, 0.72, 1.78, 0.36, -1.15, 0xb0603f, { seg: 9, tint: 0.12 }); b.box(0.06, 0.24, 0.3, 1.38, 0.3, -1.15, 0xff9a3c, { glow: 1, ink: 0 }); b.cyl(0.42, 0.18, 0.18, 1.78, 0.84, -1.15, 0x2b3038, { seg: 12 }); b.cyl(0.36, 0.36, 0.02, 1.78, 0.9, -1.15, 0x4a3a30, { seg: 12, ink: 0 }); b.bar([1.5, 0.94, -1.45], [1.1, 1.1, -1.75], 0.028, DARK);
    b.box(0.5, 0.06, 1.2, 1.98, 0.86, -2.15, DECK); for (let i = 0; i < 5; i++) b.cyl(0.035 + 0.012 * (i % 3), 0.055, 0.2 + 0.07 * (i % 2), 1.95 + 0.1 * (i % 2), 1.0, -1.75 - i * 0.2, [0x3f7a55, 0x8a3b2e, 0xd6b04c, 0x31586a, 0xe7dcc0][i], { seg: 7 }); b.box(0.45, 0.8, 1.1, 2, 0.42, -2.15, WOOD, { plank: 0.2 });
    b.loft([[-2.3, 2.3], [-1.5, 2.42], [-0.6, 2.36], [0.15, 2.18]].map(([z, y]) => [[2.45, y - 0.28, z], [2.45, y - 0.24, z], [1.4, y + 0.04, z], [0.45, y + 0.02, z], [0.45, y - 0.02, z], [1.4, y, z]]), 0x3e7f86, { cap0: true, cap1: true, tint: 0.12, gloss: -1 }); b.bar([2.42, 0.7, 0.1], [2.42, 2, 0.1], 0.035, DARK);
  });
  b.bar(beside(THING.stove, 0.48, 2.2, 0.1), [0.05, 2.3, MAIN], 0.02, ROPE, { ink: 0 });
  // table with six bowls
  move(b, THING.table, () => {
    b.box(1.25, 0.07, 0.86, -0.92, 0.52, 3.02, 0xa56a3e, { plank: 0.22 }); for (const [x, z] of [[-1.42, 2.7], [-0.42, 2.7], [-1.42, 3.34], [-0.42, 3.34]]) b.box(0.07, 0.5, 0.07, x, 0.25, z, DARK);
    for (let i = 0; i < 6; i++) { const a = i / 6 * 6.283, x = -0.92 + Math.cos(a) * 0.44, z = 3.02 + Math.sin(a) * 0.28; b.cyl(0.085, 0.045, 0.07, x, 0.59, z, 0xe9ead9, { seg: 9, ink: 0.8 }); b.cyl(0.07, 0.07, 0.01, x, 0.622, z, 0xfaf3dc, { seg: 8, ink: 0 }); b.bar([x + 0.09, 0.565, z - 0.1], [x + 0.1, 0.57, z + 0.1], 0.006, DARK, { ink: 0 }); }
  });
  [...SEATS, beside(THING.table, -0.95, 0, 2.1).filter((_, i) => i !== 1)].forEach(([x, z], i) => b.cyl(0.19, 0.21, 0.34, x, 0.17, z, [0x9a5b3a, 0x3e7f86, 0xb58a3c][i % 3], { seg: 7 }));
  // nets, floats, barrels, coils
  move(b, THING.net, () => { for (let i = 0; i < 9; i++) { const a = i * 2.4, r = 0.13 * i ** 0.55; b.ball(0.38 - i * 0.02, 0.98 + Math.cos(a) * r, 0.18 + 0.03 * (i % 4), 5 + Math.sin(a) * r, i % 3 ? 0x5f8478 : 0x77998a, { sy: 0.55, tint: 0.2 }); } for (let i = 0; i < 7; i++) b.ball(0.085, 0.98 + Math.cos(i * 1.7) * 0.52, 0.38 + 0.05 * (i % 3), 5 + Math.sin(i * 1.7) * 0.5, i % 2 ? 0xe57a2e : 0xe9d9a8, { ink: 0.8 }); });
  const cask = (x, z, c) => move(b, [x, z], () => { b.loft([0, 0.25, 0.5, 0.75].map((y, i) => ring(9, (a) => { const r = [0.25, 0.31, 0.31, 0.25][i]; return [x + Math.sin(a) * r, y, z + Math.cos(a) * r]; })), c, { cap1: true, plank: 0.12 }); for (const y of [0.2, 0.55]) b.cyl(0.315, 0.315, 0.05, x, y, z, IRON, { seg: 9, ink: 0 }); });
  cask(-1.5, -6.9, 0x91603a); cask(-1.05, -7.2, 0x7a4c30); cask(1.55, -6.95, 0x91603a); move(b, [-2.0, -3.2], () => b.box(0.7, 0.42, 0.55, -2.0, 0.21, -3.2, 0xb08446, { plank: 0.14, ry: 0.1 }));
  const coil = (x, z, n = 4) => move(b, [x, z], () => { for (let i = 0; i < n; i++) b.add(new THREE.TorusGeometry(0.24 - i * 0.02, 0.035, 5, 12).rotateX(Math.PI / 2), at(x, 0.04 + i * 0.06, z), ROPE, { ink: 0.6 }); }); coil(-0.5, 6.5); coil(-1.9, 4.1, 3); coil(1.3, -5.7, 3);
  // wheel, bell, rods, horn, anchor windlass, washing line
  move(b, THING.wheel, () => { b.box(0.3, 0.95, 0.24, 0.1, 0.47, -5.75, DARK); b.add(new THREE.TorusGeometry(0.42, 0.04, 6, 16), at(0.1, 1.05, -5.95), WOOD); for (let i = 0; i < 4; i++) b.box(1.08, 0.045, 0.045, 0.1, 1.05, -5.95, WOOD, { rz: i * Math.PI / 4, ink: 0.6 }); });
  b.bar([0, 1.95, MAIN], [0, 1.95, MAIN + 0.5], 0.03, IRON); b.loft([[0, 0.15], [0.05, 0.13], [0.16, 0.085], [0.24, 0.03]].map(([y, r]) => ring(9, (a) => [Math.sin(a) * r, 1.66 + y, MAIN + 0.45 + Math.cos(a) * r])), 0xd9a53f, { gloss: 0.6, cap0: true }); b.bar([0, 1.66, MAIN + 0.45], [0, 1.4, MAIN + 0.45], 0.012, ROPE, { ink: 0 });
  b.base = at(-0.72, 0, 1.95); /* forward of where you fish, out of the view */ for (let i = 0; i < 3; i++) b.bar([-2.42, 0.3, 1.0 + i * 0.14], [-2.5, 2.4 + i * 0.2, 1.25 + i * 0.26], 0.018, 0xb58a3c, { r1: 0.007, ink: 0.5 }); b.base = null; move(b, [-2.3, -0.5], () => { b.box(0.3, 0.3, 0.42, -2.3, 0.15, -0.5, 0x3e7f86); });
  move(b, THING.horn, () => { b.loft([[0, 0.035], [0.24, 0.05], [0.4, 0.085], [0.48, 0.14]].map(([d, r]) => ring(8, (a) => [-2.5 - d * 0.7, 0.98 + d * 0.22 + Math.cos(a) * r, -1.75 - Math.sin(a) * r])), 0xd9a53f); b.cyl(0.035, 0.035, 0.3, -2.56, 0.84, -1.75, DARK); });
  move(b, [0, 6.35], () => { b.cyl(0.17, 0.17, 1.1, 0, 0.5, 6.35, WOOD, { rz: Math.PI / 2, seg: 8 }); for (const s of [1, -1]) b.box(0.1, 0.75, 0.3, s * 0.5, 0.37, 6.35, DARK); });
  b.rope([0, 3.3, MAIN + 0.2], [0, 3.25, FORE - 0.1], 0.18, ROPE, { r: 0.012 }); [[0xe7dcc0, 2.3], [0x3e7f86, 3.05], [0xd9a53f, 3.75], [0xc04a2c, 4.5]].forEach(([c, q], i) => { const z = q * BIG, y = 2.86 - 0.12 * Math.sin((q - 1.4) / 4.2 * 3.14); b.box(0.035, 0.52, 0.5, 0, y, z, c, { gloss: -1, ink: 0.8, rx: 0.04 * (i - 1) }); b.box(0.035, 0.2, 0.2, 0, y + 0.13, z - 0.33, c, { rx: 0.7, ink: 0.8 }); b.box(0.035, 0.2, 0.2, 0, y + 0.13, z + 0.33, c, { rx: -0.7, ink: 0.8 }); });
  for (const s of [1, -1]) { b.rope([s * 2.6 * BIG, 0.85, -0.6 * BIG], [0, 9.6 * TALL, MAIN], 0.1, ROPE, { r: 0.018 }); b.rope([s * 2.55 * BIG, 0.85, 2.6 * BIG], [0, 9.6 * TALL, MAIN], 0.1, ROPE, { r: 0.018 }); b.rope([s * 1.9 * BIG, 1, 5.2 * BIG], [0, 7 * TALL, FORE], 0.05, ROPE, { r: 0.016 }); } b.rope([0, 1.95, 8.5 * BIG], [0, 7.2 * TALL, FORE], 0.05, ROPE, { r: 0.016 });
  lantern(b, ...LAMPS[0]); b.bar([0, 2.55, MAIN], [LAMPS[0][0], 2.52, LAMPS[0][2]], 0.02, IRON, { ink: 0 }); lantern(b, ...LAMPS[1]); lantern(b, ...LAMPS[2]); b.bar([LAMPS[2][0], 2.3, LAMPS[2][2] + 0.24], [LAMPS[2][0], 2.28, LAMPS[2][2]], 0.02, IRON, { ink: 0 });
  // the fish hold: a coaming, two lids, one propped open, and the day's ice
  move(b, THING.hatch, () => { b.box(1.1, 0.3, 1, -0.95, 0.15, -0.35, 0x9a6540, { plank: 0.16 }); b.box(0.96, 0.02, 0.86, -0.95, 0.305, -0.35, 0xdcebee, { ink: 0 }); b.box(0.54, 0.05, 1.02, -1.22, 0.34, -0.35, DECK, { plank: 0.18 }); b.box(0.54, 0.05, 1.02, -0.53, 0.52, -0.35, DECK, { plank: 0.18, rz: 1.05 }); for (let i = 0; i < 5; i++) b.ball(0.06, -0.86 + 0.07 * (i % 2), 0.33, -0.68 + i * 0.16, i % 2 ? 0xb9c6cc : 0xd9a7a0, { sx: 2.1, sy: 0.7, detail: 0, ink: 0.6, ry: 0.4 }); });
  return b.done();
}

export function fishModel() { // lies in the wok; its colour is the only timer
  const b = new Build(9);
  b.loft([[-0.2, 0.02, 0.02], [-0.1, 0.07, 0.035], [0.05, 0.085, 0.045], [0.16, 0.055, 0.035], [0.22, 0.015, 0.015]].map(([x, w, h]) => ring(8, (a) => [x, Math.sin(a) * h + 0.02, -Math.cos(a) * w])), 0xffffff, { lo: 0.8, cap0: true, cap1: true }); for (const s of [1, -1]) b.box(0.13, 0.012, 0.045, -0.245, 0.02, s * 0.035, 0xffffff, { ry: s * 0.6, lo: 0.8, hi: 0.9 }); b.box(0.014, 0.01, 0.1, 0.1, 0.064, 0, 0x8a7a66, { ink: 0 }); for (let i = 0; i < 3; i++) b.box(0.012, 0.01, 0.075, 0.03 - i * 0.055, 0.066 - i * 0.004, 0, 0x8a7a66, { ink: 0, ry: 0.35 }); b.ball(0.012, 0.16, 0.05, 0.02, 0x101010, { detail: 0, ink: 0 });
  return b.done();
}
export function bowlModel() { const b = new Build(2); b.base = at(...beside(THING.table, 0, 0, 0)); b.cyl(0.085, 0.045, 0.07, -0.92, 0.59, 3.02, 0xb9d0d2, { seg: 9 }); b.cyl(0.07, 0.07, 0.01, -0.92, 0.622, 3.02, 0x24505c, { seg: 8, ink: 0 }); return b.done(); }

export function sampan() {
  const b = new Build(8), zs = [-2.1, -1.5, -0.5, 0.6, 1.5, 2.2], w = [0.42, 0.6, 0.7, 0.66, 0.45, 0.16], h = [0.42, 0.34, 0.3, 0.32, 0.45, 0.66];
  b.loft(zs.map((z, i) => [[-w[i], h[i], z], [-w[i] * 0.7, -0.15 + h[i] * 0.3, z], [w[i] * 0.7, -0.15 + h[i] * 0.3, z], [w[i], h[i], z]]), 0x9a6238, { closed: false, cap0: true, cap1: true }); b.loft(zs.map((z, i) => [[w[i] - 0.05, h[i], z], [w[i] * 0.65, 0.05, z], [-w[i] * 0.65, 0.05, z], [-w[i] + 0.05, h[i], z]]), 0xb98752, { closed: false, ink: 0 });
  for (const s of [1, -1]) b.loft(zs.map((z, i) => { const x = s * w[i]; return [[x + 0.05, h[i], z], [x + 0.05, h[i] + 0.06, z], [x - 0.05, h[i] + 0.06, z], [x - 0.05, h[i], z]]; }), TEAL, { ink: 0.7 });
  b.box(1.1, 0.05, 0.3, 0, 0.26, -0.9, DECK); b.cyl(0.24, 0.18, 0.24, 0, 0.18, 0.7, 0xb58a3c, { seg: 8 }); for (let i = 0; i < 5; i++) b.ball(0.09, Math.cos(i * 1.3) * 0.11, 0.33, 0.7 + Math.sin(i * 1.3) * 0.11, [0xd9533a, 0x6f9c58, 0xe3c15a][i % 3], { detail: 0, ink: 0.6 }); b.bar([0.3, 0.5, -1.9], [1.25, -0.2, -2.9], 0.025, DARK); lantern(b, 0, 0.95, 1.75, 0.9); b.bar([0, 0.5, 1.75], [0, 1.3, 1.75], 0.02, DARK, { ink: 0 });
  return b.done();
}

export function customsLaunch() {
  const b = new Build(12), zs = [-3.4, -2, 0, 2, 3.2, 3.9], w = [1, 1.15, 1.2, 1, 0.55, 0.004];
  const g = (z) => 0.75 + Math.max(0, z / 4) ** 2 * 0.6, row = (f0, f1, c) => { const p = (i, f, s) => [s * w[i] * (0.75 + 0.25 * f), lerp(-0.5, g(zs[i]), f), zs[i]]; b.loft(zs.map((_, i) => [p(i, f0, 1), p(i, f1, 1)]), c, { closed: false }); b.loft(zs.map((_, i) => [p(i, f1, -1), p(i, f0, -1)]), c, { closed: false }); };
  row(0, 0.35, LEAD); row(0.35, 0.75, 0xdcdfd6); row(0.75, 0.88, 0x2a5b8a); row(0.88, 1, 0xdcdfd6); b.loft(zs.map((z, i) => [[w[i], g(z) - 0.15, z], [-w[i], g(z) - 0.15, z]]), 0x8d9a98, { closed: false, ink: 0 }); b.box(2, 1.25, 0.06, 0, 0.1, -3.4, 0xdcdfd6);
  b.box(1.4, 1.2, 1.7, 0, 1.25, -0.4, 0xe9e8da); b.box(1.6, 0.1, 2, 0, 1.9, -0.4, 0x2a5b8a); b.box(1.2, 0.45, 0.05, 0, 1.45, 0.47, LAMP, { glow: 1, ink: 0 }); for (const s of [1, -1]) b.box(0.05, 0.45, 1.1, s * 0.71, 1.45, -0.4, LAMP, { glow: 1, ink: 0 }); b.bar([0, 1.9, -0.8], [0, 3.4, -0.8], 0.035, IRON); b.box(0.02, 0.42, 0.7, 0, 3.1, -1.18, 0xd9a53f, { ink: 0.6 }); b.ball(0.11, 0, 2.05, 0.3, 0xff7a4a, { glow: 1 });
  return b.done();
}

// --- villages, seen across the water ---
const PASTEL = [0xe9b7bb, 0xa9cfdd, 0xf0d78f, 0xb4d6b4, 0xf3e7d0, 0xe6a784, 0xc4b7dc, 0xf0e3b4];
export function village(id, near) {
  const b = new Build(id === 'sheko' ? 21 : 22), rand = mulberry32(id === 'sheko' ? 4 : 9), noise = makeNoise2d(id === 'sheko' ? 31 : 47), place = PLACES.find((p) => p.id === id), she = id === 'sheko';
  // Land starts at the baked line. `front` is where you would step ashore at x; houses and piers stand off it.
  const line = shoreLine(id), inland = inlandOf(line), front = frontOf(line), beach = (x, z) => she && x > -56 && x < 2 && z > -34;
  // one strong rise behind the village, lower headlands at both ends, and the sea again at the edges of the sheet
  const H = (x, z) => {
    const d = inland(x, z), inl = Math.max(0, d), edge = sm((150 - Math.abs(x)) / 16) * sm((z + 104) / 22), mid = sm(1.5 - Math.abs(x + (she ? 6 : -4)) / 62), cape = sm((Math.abs(x) - 62) / 26) * (1 - mid);
    const hill = sm((inl - 12) / 46) * (she ? 23 : 28) * (0.55 + 0.7 * noise(x * 0.035, z * 0.045)) * mid + sm(inl / 24) * 13 * (0.35 + 0.95 * noise(x * 0.05 + 7, z * 0.06)) * cape;
    return (sm(inl / (beach(x, z) ? 13 : 8)) * 2.4 + hill + (noise(x * 0.2, z * 0.2) - 0.4) * Math.min(1.4, inl * 0.12)) * edge - 1.5 * (1 - sm(d / 3.4 + 0.5)) - 2.4 * (1 - edge);
  };
  const nx = near ? 112 : 50, nz = near ? 34 : 16, X = (i) => -150 + i / nx * 300, Z = (j) => 6 - (j / nz) ** 1.25 * 110, G = [...Array(nx + 1)].map((_, i) => [...Array(nz + 1)].map((_, j) => [X(i), H(X(i), Z(j)), Z(j)])), v = [];
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) { const q = [G[i][j], G[i + 1][j], G[i + 1][j + 1], G[i][j + 1]]; if (q.every((p) => p[1] < -1.4)) continue; v.push(...q[0], ...q[1], ...q[2], ...q[0], ...q[2], ...q[3]); }
  const land = new THREE.BufferGeometry(); land.setAttribute('position', new THREE.BufferAttribute(new Float32Array(v), 3));
  b.add(land, at(0, 0, 0), 0xffffff, { lo: 0.85, hi: 1.05, ink: 0.5, tint: 0.09, paint: (x, y, z, _a, ny) => (y < 1.5 ? (beach(x, z) ? [0.95, 0.82, 0.58] : [0.52, 0.46, 0.43]) : ny < 0.72 ? [0.47, 0.43, 0.4] : y < 3.4 ? [0.55, 0.58, 0.36] : [0.25, 0.43, 0.31]) });
  // surf: one cream stroke along every bend of the shore, so the line can be read from the deck
  const surf = line.filter((p, i) => Math.abs(p[0]) < 137 && (near || i % 2 === 0)), side_ = surf.map((p, i) => { const a = surf[Math.max(0, i - 1)], c = surf[Math.min(surf.length - 1, i + 1)], l = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1; return [-(c[1] - a[1]) / l, (c[0] - a[0]) / l]; }); // towards the sea
  b.loft(surf.map(([x, z], i) => { const [u, w] = side_[i], s = 1.1 + 0.7 * noise(x * 0.3, z * 0.3); return [[x - u * 0.5, 0.5, z - w * 0.5], [x + u * s, 0.36, z + w * s]]; }), 0xf3f6ea, { closed: false, ink: 0, lo: 1, hi: 1, tint: 0.03 });
  for (let i = 0; i < (near ? 70 : 34); i++) { const [x, z] = line[1 + Math.floor(rand() * (line.length - 2))], r = 0.8 + rand() * 2.3, px = x + (rand() - 0.5) * 3, pz = z + (rand() - 0.7) * 3; if (beach(x, z) || (!she && Math.abs(x) < 40) || Math.abs(x) > 138) continue; b.ball(r, px, r * 0.1, pz, rand() < 0.5 ? 0x6d635c : 0x857a6e, { detail: 0, sy: 0.7, ry: rand() * 6, tint: 0.16 }); }
  const house = (x, z, w, d, fl, color, glow = 0, ry = 0) => {
    const h = fl * 2.7 + 0.5, low = Math.max(0.4, Math.min(H(x - w / 2, z + d / 2), H(x + w / 2, z + d / 2), H(x, z))) - 0.5, y = Math.max(low, Math.max(H(x, z - d / 2), H(x - w / 2, z - d / 2), H(x + w / 2, z - d / 2)) + 0.5 - h), was = b.base; b.base = at(x, y, z, 0, ry, 0);
    if (y > low + 0.1) b.box(w + 0.1, y - low + 0.2, d, 0, (low - y) / 2, 0, 0x8f887b, { tint: 0.05 }); // a footing where the slope is steep
    b.box(w, h, d, 0, h / 2, 0, color, { tint: 0.03, lo: 0.8 }); b.box(w + 0.35, 0.35, d + 0.35, 0, h + 0.05, 0, CREAM);
    if (near) {
      for (let f = 0; f < fl; f++) for (let k = 0; k < Math.round(w / 1.9); k++) { const wx = -w / 2 + (k + 0.5) * w / Math.round(w / 1.9), lit = glow || (rand() < 0.45 ? 1 : 0); b.box(0.85, 1.05, 0.08, wx, 1.75 + f * 2.7, d / 2 + 0.02, lit ? LAMP : 0x35505c, { glow: lit, ink: 0, edge: false }); b.box(1.1, 0.13, 0.25, wx, 1.13 + f * 2.7, d / 2 + 0.08, CREAM, { ink: 0 }); }
      if (rand() < 0.55) b.box(w * 0.7, 0.1, 1.1, 0, 2.75, d / 2 + 0.5, [0xc9503a, 0x2f7f7c, 0xd9a53f][Math.floor(rand() * 3)], { rx: 0.25 });
      if (fl > 1 && rand() < 0.6) { b.box(w * 0.55, 0.12, 0.9, -w * 0.15, 2.95, d / 2 + 0.45, CREAM); b.box(w * 0.55, 0.06, 0.06, -w * 0.15, 3.8, d / 2 + 0.88, TEAL, { ink: 0.6 }); for (let k = 0; k < 5; k++) b.box(0.05, 0.85, 0.05, -w * 0.15 + (k - 2) * w * 0.13, 3.38, d / 2 + 0.88, TEAL, { ink: 0 }); }
      if (rand() < 0.7) b.cyl(0.55, 0.55, 0.9, w * 0.2, h + 0.65, -d * 0.15, rand() < 0.5 ? 0x3f7fa6 : 0xb9bcae, { seg: 8 }); if (rand() < 0.5) { b.bar([-w * 0.35, h, 0], [-w * 0.35, h + 1.5, 0], 0.05, IRON, { ink: 0 }); b.rope([-w * 0.35, h + 1.4, 0], [w * 0.3, h + 1.3, 0], 0.15, ROPE, { r: 0.03, n: 3 }); }
    }
    b.base = was;
  };
  const spots = place.spots.map((s) => parseInt(s.color.slice(1), 16)), atX = [-29, -11, 9, 28];
  if (she) {
    atX.forEach((x, i) => house(x, front(x) - 9.5, 8.2, 6.5, 2 + (i % 2), spots[i], 2 + i));
    for (let r = 0; r < 4; r++) for (let x = -47 + r * 2; x < 46; x += 7.1 + rand() * 2.6) { const z = Math.min(front(x - 2), front(x), front(x + 2)) - 19 - r * 9 - rand() * 2; if (z < -74) continue; house(x, z, 4.6 + rand() * 1.9, 5, 1 + Math.floor(rand() * 3), PASTEL[Math.floor(rand() * 8)], 0, (rand() - 0.5) * 0.25); }
    // a pale blue footbridge to an islet, off to one side
    b.base = at(0, 0, front(-58) - 3); b.ball(8, -66, -1.5, 8, 0x7a6f64, { sy: 0.62, sx: 1.4, tint: 0.14 }); b.ball(5, -70, 2.2, 7, 0x41704f, { sy: 0.5, sx: 1.5, tint: 0.14 }); b.box(16, 0.35, 1.4, -52, 2.2, 3, 0x8fc3dc, { ry: 0.28 }); for (const s of [1, -1]) b.box(16, 0.12, 0.1, -52, 3.1, 3 + s * 0.65, 0x8fc3dc, { ry: 0.28 }); for (let i = 0; i < 5; i++) b.box(0.4, 4, 0.4, -58 + i * 3, 0.3, 4.7 - i * 0.87, CREAM); b.base = null;
  } else {
    // every exhibit has a stage, a label and its own lamp
    const off = (x, draw) => { b.base = at(0, 0, Math.max(front(x - 4), front(x), front(x + 4)) + 2.5); draw(); b.base = null; }; // over the water, off the shore at x
    const stage = (x, i) => off(x, () => { b.box(11, 0.4, 7, x, 1.35, 1.2, 0xa87a4e, { plank: 0.5 }); for (const dx of [-4.8, -1.6, 1.6, 4.8]) for (const dz of [-1.8, 4.2]) b.cyl(0.17, 0.2, 3.4, x + dx, -0.3, dz, DARK, { seg: 5 }); b.box(1.7, 1.15, 0.08, x + 4, 2.5, 4.3, 0xf4efe0); b.box(0.09, 1.2, 0.09, x + 4, 1.9, 4.24, IRON, { ink: 0 }); for (let k = 0; k < 4; k++) b.box(1.2 - 0.2 * (k % 2), 0.09, 0.03, x + 4, 2.82 - k * 0.2, 4.36, 0x39424e, { ink: 0 }); b.bar([x - 4.6, 1.5, 4.2], [x - 4.6, 6.4, 4.2], 0.07, IRON); b.box(1, 0.35, 0.5, x - 4.3, 6.4, 4, LAMP, { glow: 2 + i }); });
    atX.forEach(stage); const [t, h, j, p] = atX;
    off(t, () => { b.box(3.6, 5.2, 0.7, t, 4.1, 0.6, spots[0], { tint: 0.02 }); b.box(4.3, 0.5, 1.2, t, 1.75, 0.6, 0x8f887b); for (let k = 0; k < 3; k++) b.box(0.55, 0.8, 0.06, t, 5.7 - k * 1.2, 0.97, 0x5b564c, { ink: 0 }); b.box(3.4, 4.6, 0.04, t, 4.1, 0.99, LAMP, { glow: 2, ink: 0, edge: false }); b.box(2.9, 4.1, 0.05, t, 4.1, 1.0, spots[0], { ink: 0 }); for (let k = 0; k < 3; k++) b.box(0.7, 0.85, 0.06, t, 5.5 - k * 1.25, 1.03, 0x4e4a41, { ink: 0 }); });
    off(h, () => { b.box(6, 3, 4.4, h, 3.4, 0.4, spots[1], { plank: 0.35 }); b.loft([-3.5, 0, 3.5].map((x) => [[h + x, 4.8, 3.2], [h + x, 6.5, 0.4], [h + x, 4.8, -2.4]].reverse()), 0x6b7a78, { cap0: true, cap1: true }); b.box(1.2, 1.1, 0.08, h - 1.6, 3.6, 2.63, LAMP, { glow: 3, ink: 0 }); b.box(1.2, 1.1, 0.08, h + 1.5, 3.6, 2.63, LAMP, { glow: 3, ink: 0 }); b.box(1, 2, 0.1, h, 3, 2.64, TEAL); });
    off(j, () => { for (let k = 0; k < 6; k++) { const x = j - 2.6 + (k % 3) * 2.5, z = -0.6 + Math.floor(k / 3) * 2.3; b.loft([[0, 0.6], [0.7, 1], [1.4, 0.95], [1.85, 0.62]].map(([y, r]) => ring(9, (a) => [x + Math.sin(a) * r, 1.55 + y, z + Math.cos(a) * r])), k % 2 ? spots[2] : 0x8c5148, { cap1: true }); b.cyl(0.2, 1, 0.5, x, 3.6, z, 0xc9a86c, { seg: 9 }); b.cyl(0.64, 0.64, 0.06, x, 3.42, z, LAMP, { glow: 4, ink: 0, seg: 9 }); } });
    off(p, () => { b.box(3, 0.35, 15, p, 1.6, 6, 0xa87a4e, { plank: 0.5 }); for (let k = 0; k < 6; k++) for (const s of [1, -1]) b.cyl(0.16, 0.19, 3.6, p + s * 1.3, 0.2, 0 + k * 2.5, DARK, { seg: 5 }); b.box(3.6, 0.25, 3, p, 5, 0, spots[3]); for (const s of [1, -1]) b.box(0.18, 3.4, 0.18, p + s * 1.5, 3.3, 1.2, CREAM); b.box(2.6, 0.6, 0.1, p, 4.5, 1.45, LAMP, { glow: 5, ink: 0 }); });
    for (let r = 0; r < 2; r++) for (let k = 0; k < 9; k++) house(-44 + k * 11, -46 - r * 12, 6.4, 5.4, 1 + (k + r) % 2, PASTEL[(k * 3 + r) % 8]); // a curator's straight rows
    const Y = 30, zb = -86; b.box(330, 1.6, 5, 0, Y, zb, 0x9fb0b6, { ink: 0.4 }); for (const x of [-52, 52]) { for (const s of [1, -1]) b.box(2.4, 74, 2.4, x, 34, zb + s * 4.4, 0xb9c4c4, { ink: 0.5 }); for (const y of [Y - 3, 52, 69]) b.box(2.2, 2.2, 9, x, y, zb, 0xb9c4c4, { ink: 0.4 }); for (let k = 1; k < (near ? 9 : 5); k++) for (const s of [1, -1]) b.bar([x, 70 - k * 1.6, zb], [x + s * k * (near ? 5.6 : 10), Y + 0.8, zb], 0.16, 0xc9d2d0, { ink: 0, seg: 3 }); } // stay-cable bridge behind
  }
  for (let i = 0; i < (near ? 96 : 42); i++) { const x = (rand() - 0.5) * 270, z = front(x) - (Math.abs(x) > 70 ? 8 : 22) - rand() * 50, y = H(x, z), r = 1.6 + rand() * 2; if (y < 2) continue; b.ball(r, x, y + r * 0.7, z, [0x2f6a4c, 0x447d4e, 0x5b8c50][i % 3], { detail: near ? 1 : 0, sy: 0.85, tint: 0.18, lo: 0.55 }); }
  for (let i = 0; i < 9; i++) { const a = (i / 8 - 0.5) * 2.1, x = Math.sin(a) * 66, z = Math.cos(a) * 52; b.ball(0.9, x, 0.1, z, i % 2 ? 0xd9533a : 0xead9b0, { sy: 0.8 }); b.bar([x, 0.5, z], [x, 2.6, z], 0.06, IRON, { ink: 0 }); b.box(0.9, 0.5, 0.04, x + 0.45, 2.3, z, 0xd9a53f, { ink: 0.6 }); } // the line nobody crosses
  return b.done();
}
// Far islands: six real outlines, turned, mirrored and squeezed until none is
// where or what it was. Each is rings of its own outline, shrinking upwards.
export function islands() {
  const b = new Build(41), rand = mulberry32(77), up = [[1.05, -7], [1, 0.8], [0.93, 0.24], [0.78, 0.55], [0.55, 0.84], [0.3, 0.97], [0.08, 1]];
  for (let i = 0; i < 10; i++) {
    const a = i / 10 * 6.283 + rand() * 0.4, d = 335 + rand() * 105, x = Math.sin(a) * d, z = Math.cos(a) * d, w = (46 + rand() * 62) / 100, h = (11 + rand() * 17) * (0.6 + w * 0.5), turn = rand() * 6.283, flip = rand() < 0.5 ? -1 : 1, thin = 0.55 + rand() * 0.35, flat = ISLE_RINGS[i % ISLE_RINGS.length], lean = (rand() - 0.5) * 46;
    const out = Array.from({ length: flat.length / 2 }, (_, k) => [flat[k * 2] * flip * w, flat[k * 2 + 1] * thin * w]); if (out.reduce((s, [u, v], k) => { const [p, q] = out[(k + 1) % out.length]; return s + u * q - v * p; }, 0) > 0) out.reverse(); // faces outwards
    const s = Math.sin(turn), c = Math.cos(turn), bump = [...Array(7)].map(() => 0.55 + rand() * 0.9), soft = (k) => { const q = k / out.length * 7, i = Math.floor(q), f = q - i; return lerp(bump[i % 7], bump[(i + 1) % 7], f * f * (3 - 2 * f)); };
    b.loft(up.map(([k, y], n) => out.map(([u, v], i_) => { const px = u * k + lean * (1 - k) * w, pz = v * k; return [x + px * c + pz * s, n < 2 ? y : y * h * lerp(soft(i_), 1, sm((1 - k) * 1.2)), z - px * s + pz * c]; })), i % 2 ? 0x3e6a5b : 0x58756a, { tint: 0.13, ink: 0.35, lo: 0.62, cap1: true, paint: (_x, y) => (y < 2.4 ? [1.35, 1.12, 0.98] : [1, 1, 1]) });
  }
  return b.done();
}

// --- people ---
// One rigid part per bone. Long limbs, carved faces, big hands.
const LOOK = {
  stove: { h: 1.56, w: 0.5, d: 0.34, skin: 0xc98a60, hair: 0x2a2024, top: 0xc98a35, low: 0x4b3a3a, boot: 0x2b2a30, style: 'bun', band: 0xb8322a, apron: TEAL, bare: true },
  helm: { h: 1.86, w: 0.44, d: 0.24, skin: 0xa8683f, hair: 0xd9d4c6, top: 0x31586a, low: 0x2c3344, boot: 0x3b2a22, style: 'cap', band: 0x22344a, coat: 0x31586a, beard: true, pipe: true },
  net: { h: 1.44, w: 0.36, d: 0.24, skin: 0xd79c6e, hair: 0x4a2f22, top: 0xe3ab35, low: 0x5a6b55, boot: 0xd79c6e, style: 'mop', coat: 0xe3ab35 },
  lamp: { h: 1.38, w: 0.42, d: 0.34, skin: 0xbf8d6c, hair: 0xc9cacc, top: 0x74496b, low: 0x3a3444, boot: 0x3b2a22, style: 'bun', band: 0x74496b, coat: 0x74496b, glasses: true, hunch: 0.22 },
  mute: { h: 1.74, w: 0.56, d: 0.32, skin: 0x9c613c, hair: 0x1c1a20, top: 0x3d4a63, low: 0x54493c, boot: 0x2b2a30, style: 'straw', band: 0xd8bd80, scarf: 0xb9482c, bare: true },
  officer: { h: 1.76, w: 0.46, d: 0.27, skin: 0xcf9a74, hair: 0x231f24, top: 0x27466b, low: 0x22304a, boot: 0x1b1d24, style: 'cap', band: 0xe9e8da, coat: 0x27466b },
  // On the shore shift: a voice on channel six, drawn for the pages only (92, 95), never put on deck. Her sailor dress is in 78.
  chum: { h: 1.6, w: 0.31, d: 0.2, skin: 0xf0c4a4, hair: 0x2c2129, top: 0xfff3e4, low: 0xfbeade, boot: 0x7a5070, style: 'phones', band: 0x8fcdbb, bare: true, smile: true, nose: 0.62, brow: 0.45, face: 0.94, lash: 0.01, rise: 0.42, soft: true },
  // You. Nobody on board ever draws you; only an outline, when the lamp-keeper looks (98).
  me: { h: 1.66, w: 0.44, d: 0.27, skin: 0xc98a60, hair: 0x2b2328, top: 0x51604f, low: 0x3a3f4e, boot: 0x3b2a22, style: 'none', coat: 0x51604f },
  rower: { h: 1.6, w: 0.44, d: 0.28, skin: 0xb77a50, hair: 0x2a2024, top: 0xb9c9b2, low: 0x4b5a68, boot: 0x3b2a22, style: 'straw', band: 0xcfae6c },
};
const JOINTS = ['hips', 'chest', 'head', 'armL', 'foreL', 'armR', 'foreR', 'legL', 'shinL', 'legR', 'shinR', 'lids'];
// dress: { look, sew } changes or adds clothes on one body (see 74-crew-figure).
export function person(id, dress = null) {
  const o = { ...LOOK[id], ...dress?.look }, H = o.h, b = new Build(id.length * 7 + id.charCodeAt(0)), W = o.w / 2, D = o.d / 2;
  const y = { hip: 0.48 * H, neck: 0.8 * H, arm: 0.765 * H }, legX = W * 0.42, up = 0.175 * H, lo = 0.165 * H, th = 0.235 * H;
  const pivot = [[0, y.hip, 0], [0, y.hip + 0.02, 0], [0, y.neck, 0.01], [W - 0.005, y.arm, 0], [W + 0.05, y.arm - up, 0], [0.005 - W, y.arm, 0], [-W - 0.05, y.arm - up, 0], [legX, y.hip, 0], [legX, y.hip - th, 0], [-legX, y.hip, 0], [-legX, y.hip - th, 0], [0, y.neck, 0]], parent = [-1, 0, 1, 1, 3, 1, 5, 0, 7, 0, 9, 2];
  const on = (i) => { b.bone = i; return b; }, oval = (n, yy, w, f, k, x = 0, z = 0) => ring(n, (a) => { const s = Math.sin(a), c = Math.cos(a); return [x + Math.sign(s) * Math.abs(s) ** 0.75 * w, yy, z + (c > 0 ? c * f : c * k)]; });
  // trunk, coat or apron
  on(0).loft([oval(8, y.hip - 0.1, W * 0.78, D * 0.85, D * 0.9), oval(8, y.hip + 0.04, W * 0.84, D * 0.95, D)], o.low, { cap0: true });
  on(1).loft([oval(10, y.hip, W * 0.86, D, D), oval(10, lerp(y.hip, y.arm, 0.45), W * 0.9, D * 1.08, D * 0.95), oval(10, y.arm - 0.04, W * 0.98, D, D), oval(10, y.arm + 0.02, W * 0.8, D * 0.82, D * 0.86), oval(10, y.arm + 0.055, W * 0.5, D * 0.6, D * 0.62), oval(10, y.neck + 0.005, W * 0.3, D * 0.42, D * 0.42)], o.top, { cap1: true, lo: 0.66 });
  b.cyl(0.055, 0.065, 0.13, 0, y.neck + 0.01, 0.005, o.skin, { seg: 7, lo: 0.6, hi: 0.8 });
  if (o.coat) { b.loft([oval(10, y.hip - 0.25, W * 1.22, D * 1.35, D * 1.45), oval(10, y.hip - 0.02, W * 0.98, D * 1.12, D * 1.15), oval(10, y.hip + 0.14, W * 0.94, D * 1.1, D * 1.06)], o.coat, { lo: 0.55 }); b.box(0.03, 0.34 * H, 0.02, 0.012, lerp(y.hip, y.arm, 0.35), D * 1.1, 0x1a2029, { ink: 0 }); for (let i = 0; i < 4; i++) b.ball(0.014, 0.045, y.hip + 0.05 + i * 0.07, D * 1.13, 0xe0b04a, { detail: 0, ink: 0 }); b.loft([oval(8, y.arm + 0.03, W * 0.62, D * 0.95, D * 0.8), oval(8, y.neck + 0.03, W * 0.4, D * 0.72, D * 0.6)], o.coat, { lo: 0.9, hi: 1.25 }); }
  if (o.apron) { const bib = (yy, w, k, a1) => [...Array(7)].map((_, i) => { const a = (i / 3 - 1) * a1; return [Math.sin(a) * W * w, yy, Math.cos(a) * D * k]; }); b.loft([bib(y.hip - 0.3, 1.3, 1.5, 1.2), bib(y.hip - 0.02, 1.08, 1.26, 1.25), bib(y.hip + 0.12, 1.02, 1.2, 1.25), bib(y.hip + 0.13, 1, 1.2, 0.75), bib(y.arm - 0.06, 1.02, 1.16, 0.62)], o.apron, { closed: false, lo: 0.6 }); b.loft([y.hip + 0.1, y.hip + 0.145].map((q) => oval(10, q, W * 1.04, D * 1.24, D * 1.1)), 0xe7dcc0, { ink: 0.5 }); b.box(0.12, 0.1, 0.02, 0.05, y.hip - 0.04, D * 1.28, 0xe7dcc0, { ink: 0.5, rx: -0.12 }); }
  if (o.scarf) b.loft([oval(9, y.arm + 0.02, 0.15, 0.15, 0.13), oval(9, y.neck - 0.01, 0.13, 0.13, 0.11), oval(9, y.neck + 0.03, 0.095, 0.1, 0.09)], o.scarf, { lo: 0.7 });
  // arms and hands
  for (const [s, a, f] of [[1, 3, 4], [-1, 5, 6]]) { const x = s * (W - 0.005), e = s * (W + 0.05), sleeve = o.bare ? 0.06 : lo * 0.85;
    on(a).loft([oval(7, y.arm - up - 0.01, 0.045, 0.045, 0.045, e), oval(7, y.arm - up * 0.4, 0.056, 0.058, 0.055, (x + e) / 2), oval(7, y.arm - 0.005, 0.062, 0.068, 0.066, x), oval(7, y.arm + 0.035, 0.04, 0.045, 0.045, x - s * 0.018)], o.top, { cap1: true, lo: 0.7 });
    on(f).loft([oval(7, y.arm - up - lo, 0.032, 0.034, 0.032, e), oval(7, y.arm - up - lo * 0.35, 0.044, 0.046, 0.044, e), oval(7, y.arm - up + 0.02, 0.043, 0.045, 0.045, e)], o.skin, { lo: 0.8, cap1: true }); b.loft([oval(7, y.arm - up - sleeve, 0.052, 0.054, 0.052, e), oval(7, y.arm - up + 0.03, 0.05, 0.052, 0.052, e)], o.top, { cap1: true, lo: 0.75 });
    const yh = y.arm - up - lo; b.box(0.062, 0.085, 0.035, e, yh - 0.035, 0.004, o.skin); b.box(0.058, 0.055, 0.032, e, yh - 0.095, 0.014, o.skin, { rx: -0.35 }); b.box(0.022, 0.06, 0.024, e - s * 0.03, yh - 0.035, 0.034, o.skin, { rx: -0.5 }); }
  // legs and boots
  for (const [s, a, f] of [[1, 7, 8], [-1, 9, 10]]) { const x = s * legX, k = y.hip - th;
    on(a).loft([oval(7, k - 0.01, 0.055, 0.06, 0.055, x), oval(7, y.hip - 0.02, 0.085, 0.085, 0.09, x)], o.low, { cap0: true, cap1: true, lo: 0.75 }); on(f).loft([oval(7, 0.1, 0.045, 0.045, 0.048, x), oval(7, k * 0.7, 0.055, 0.05, 0.062, x), oval(7, k + 0.015, 0.055, 0.058, 0.055, x)], o.low, { cap1: true, lo: 0.7 });
    b.loft([oval(7, 0.0, 0.055, 0.15, 0.07, x), oval(7, 0.055, 0.052, 0.13, 0.068, x), oval(7, 0.12, 0.05, 0.055, 0.058, x), oval(7, 0.2, 0.056, 0.056, 0.06, x)], o.boot, { cap0: true }); }
  // head: rings of planes, so the light cuts a cheek and a jaw
  const k = 1.2 + 0.16 * (1.7 - H), Y = y.neck + 0.03, r = (yy, w, f, bk) => (o.soft ? ring(20, (a) => { const c = Math.cos(a), s = Math.sin(a); return [Math.sign(s) * Math.abs(s) ** 0.9 * w * k, Y + yy * k, c * (c > 0 ? f : bk) * k]; }) : oval(10, Y + yy * k, w * k, f * k, bk * k)), fat = o.face ?? (id === 'stove' ? 1.1 : id === 'helm' ? 0.9 : 1), old = o.beard || o.glasses;
  on(2).loft([r(0, 0.042 * fat, 0.082, 0.015), r(0.035, 0.07 * fat, 0.094, 0.055), r(0.075, 0.084 * fat, 0.092, 0.088), r(0.115, 0.1 * fat, 0.088, 0.104), r(0.155, 0.093, 0.08, 0.11), r(0.185, 0.097, 0.094, 0.113), r(0.225, 0.09, 0.083, 0.106), r(0.262, 0.056, 0.05, 0.066)], o.skin, { cap0: true, cap1: true, lo: o.soft ? 0.97 : 0.82, hi: 1.06, tint: o.soft ? 0.008 : 0.035,
    paint: (x, yy, z) => { const q = (yy - Y) / k, c = Math.abs(x) / k; if (z > 0 && q > 0.13 && q < 0.17) return o.soft ? [0.97, 0.93, 0.95] : [0.74, 0.66, 0.72]; if (z > 0 && q > 0.09 && q < 0.13 && c > 0.04) return [1.12, 0.84, 0.78]; if (o.beard && q < 0.08 && z > -0.02) return [0.8, 0.8, 0.84]; return [1, 1, 1]; } });
  const put = (w, h, d, x, yy, z, c, opt) => b.box(w * k, h * k, d * k, x * k, Y + yy * k, z * k, c, { ink: 0, tint: 0, lo: 1, hi: 1, edge: false, ...opt });
  const nose = o.nose ?? 1; b.add(new THREE.ConeGeometry(0.024 * k * nose, 0.07 * k * nose, 4).rotateY(Math.PI / 4).scale(0.85, 1, 1.25), at(0, Y + 0.115 * k, 0.096 * k, -0.28), o.skin, { ink: 0.7, lo: 0.78, hi: 1.12 }); put(0.05, 0.009, 0.014, 0.004, 0.055, 0.092, 0x6b2f2b, { rz: o.smile ? 0 : 0.08 }); put(0.04, 0.011, 0.012, 0, 0.042, 0.091, id === 'stove' ? 0xb8453a : 0xb06a56);
  for (const s of [1, -1]) { put(0.022, 0.05, 0.03, s * 0.101, 0.13, -0.008, o.skin, { ink: 0.7 }); put(0.046, 0.028, 0.01, s * 0.043, 0.145, 0.081, 0xf2ead8); put(0.022, 0.027, 0.006, s * 0.041, 0.145, 0.087, old ? 0x35586a : 0x2b1c18); put(0.008, 0.008, 0.004, s * 0.036, 0.152, 0.091, 0xffffff, { glow: 1 }); put(0.055, 0.01, 0.014, s * 0.044, o.lash ? 0.169 : 0.162, 0.084, 0x17141a, { rz: s * (o.lash ?? -0.14) }); put(0.058, 0.016 * (o.brow ?? 1), 0.016, s * 0.046, 0.187, 0.09, o.hair, { rz: s * (id === 'net' ? 0.16 : o.lash ? -0.1 : -0.14) }); }
  if (o.beard) { b.loft([r(-0.13, 0.016, 0.07, -0.03), r(-0.06, 0.05, 0.1, -0.02), r(0.0, 0.078, 0.112, 0.0), r(0.05, 0.092, 0.106, 0.02), r(0.1, 0.104, 0.06, 0.02)], o.hair, { lo: 0.75, hi: 1, cap0: true, cap1: true }); put(0.05, 0.02, 0.022, 0.024, 0.07, 0.108, o.hair, { ink: 0.5, rz: -0.3 }); put(0.05, 0.02, 0.022, -0.024, 0.07, 0.108, o.hair, { ink: 0.5, rz: 0.3 }); }
  if (o.pipe) { const p = [0.04 * k, Y + 0.052 * k, 0.095 * k]; b.bar(p, [p[0] + 0.03, p[1] - 0.03, p[2] + 0.1], 0.008, DARK, { ink: 0.5 }); b.cyl(0.02, 0.016, 0.045, p[0] + 0.03, p[1] - 0.012, p[2] + 0.11, 0x8a4a2c, { seg: 6, ink: 0.7 }); }
  if (o.glasses) for (const s of [1, -1]) b.add(new THREE.TorusGeometry(0.029 * k, 0.004, 4, 10), at(s * 0.042 * k, Y + 0.147 * k, 0.099 * k), 0xe0b04a, { ink: 0 });
  const cap = (q, grow) => [r(q, 0.1 * grow, 0.07 * grow, 0.118 * grow), r(0.2, 0.104 * grow, 0.1 * grow, 0.124 * grow), r(0.25, 0.085 * grow, 0.08 * grow, 0.1 * grow), r(0.285, 0.035 * grow, 0.03 * grow, 0.05 * grow)];
  if (o.style !== 'straw') b.loft(o.style === 'cap' ? cap(0.12, 1).slice(0, 2).map((q) => q.map(([x, yy, z]) => [x, yy, Math.min(z, 0.02)])) : cap(0.13, 1.06).map((q, i) => (i === 0 ? q.map(([x, yy, z]) => [x, z > 0.02 ? yy + 0.06 * k : yy, Math.min(z, 0.075)]) : q)), o.hair, { lo: 0.7, cap1: true, tint: 0.16 });
  if (o.style === 'phones') { // headset, one cup pushed up, a microphone at the corner of a smile
    b.loft([...Array(13)].map((_, i) => { const a = (i / 12 - 0.5) * 2.7; return [[0.118, -0.016], [0.132, -0.016], [0.132, 0.016], [0.118, 0.016]].map(([q, z]) => [Math.sin(a) * q * k, Y + (0.165 + Math.cos(a) * q * 1.12) * k, z * k - 0.01]); }), o.band, { cap0: true, cap1: true, lo: 0.9 });
    for (const s of [1, -1]) { b.cyl(0.046 * k, 0.046 * k, 0.04 * k, s * 0.118 * k, Y + 0.135 * k, -0.005, o.band, { rz: Math.PI / 2, seg: 12 }); b.cyl(0.026 * k, 0.026 * k, 0.046 * k, s * 0.12 * k, Y + 0.135 * k, -0.005, 0xe7c36a, { rz: Math.PI / 2, seg: 10, ink: 0.4 }); }
    b.bar([0.118 * k, Y + 0.11 * k, 0.02], [0.082 * k, Y + 0.035 * k, 0.118 * k], 0.006, DARK, { ink: 0.4 }); b.ball(0.016 * k, 0.074 * k, Y + 0.034 * k, 0.126 * k, DARK, { ink: 0.5 });
  }
  if (o.smile) for (const s of [1, -1]) { put(0.016, 0.009, 0.012, s * 0.034, 0.061, 0.09, 0x6b2f2b, { rz: s * 0.55 }); put(0.03, 0.02, 0.004, s * 0.064, 0.09, 0.084, 0xef8f86); }
  if (o.style === 'bun') { b.ball(0.062 * k, 0, Y + 0.31 * k, -0.06 * k, o.hair, { tint: 0.15 }); b.loft([r(0.2, 0.114, 0.109, 0.134), r(0.228, 0.108, 0.103, 0.126)], id === 'lamp' ? 0xd9a53f : o.band, { ink: 0.5 }); for (const s of [1, -1]) b.ball(0.012, s * 0.108 * k, Y + 0.095 * k, 0, 0xe0b04a, { detail: 0, ink: 0 }); }
  if (o.style === 'mop') for (let i = 0; i < 11; i++) { const a = i * 2.4; b.ball(0.05 * k, Math.cos(a) * 0.075 * k, Y + (0.235 + 0.02 * (i % 3)) * k, (Math.sin(a) * 0.085 - 0.01) * k, o.hair, { detail: 0, sy: 0.9, ry: a, rx: 0.5, tint: 0.2 }); }
  if (o.style === 'cap') { b.loft([r(0.195, 0.11, 0.108, 0.126), r(0.22, 0.122, 0.118, 0.136), r(0.265, 0.108, 0.1, 0.122), r(0.28, 0.06, 0.05, 0.07)], id === 'officer' ? 0x27466b : o.band, { cap1: true }); b.box(0.15 * k, 0.012, 0.075 * k, 0, Y + 0.198 * k, 0.125 * k, 0x151a24, { rx: 0.2 }); if (id === 'officer') b.ball(0.018, 0, Y + 0.232 * k, 0.118 * k, 0xe0b04a, { detail: 0, ink: 0 }); }
  if (o.style === 'straw') { b.loft([r(0.1, 0.1, 0.03, 0.115), r(0.2, 0.102, 0.06, 0.12)], o.hair); b.loft([[0.185, 0.25], [0.2, 0.245], [0.26, 0.15], [0.335, 0.02]].map(([yy, q]) => oval(12, Y + yy * k, q * k, q * k, q * k)), o.band, { cap0: true, cap1: true, lo: 0.62, tint: 0.12 }); }
  on(11); for (const s of [1, -1]) put(0.05, 0.033, 0.008, s * 0.043, 0.145, 0.0895, o.skin, { lo: 0.85, hi: 0.85 });
  dress?.sew?.({ b, on, oval, r, y, W, D, k, Y, up, lo });
  const bones = pivot.map(() => new THREE.Bone()); bones.forEach((bone, i) => { const p = parent[i] < 0 ? [0, 0, 0] : pivot[parent[i]]; bone.position.set(pivot[i][0] - p[0], pivot[i][1] - p[1], pivot[i][2] - p[2]); bone.userData.rest = bone.position.clone(); if (parent[i] >= 0) bones[parent[i]].add(bone); });
  return { ...b.done(true), bones: Object.fromEntries(JOINTS.map((j, i) => [j, bones[i]])), list: bones, look: o };
}
// Put a body together: a painted skin and, unless it is a guest, an ink line.
export function embody(made, paint, ink) {
  const g = new THREE.Group(); made.list[0].updateMatrixWorld(true);
  const sk = new THREE.Skeleton(made.list), body = new THREE.SkinnedMesh(made.paint, paint); body.add(made.list[0]); body.bind(sk); body.frustumCulled = false; g.add(body);
  let line = null; if (ink) { line = new THREE.SkinnedMesh(made.ink, ink); line.bind(sk, body.bindMatrix); line.frustumCulled = false; g.add(line); }
  return { group: g, body, line, bones: made.bones, look: made.look };
}

// Poses are set twelve times a second, like drawings on twos.
const ZERO = JOINTS.slice(0, 11);
export function pose(p, kind, t, k = 0) {
  const B = p.bones, o = p.look, s = Math.sin, hunch = o.hunch ?? 0; for (const j of ZERO) { B[j].rotation.set(0, 0, 0); } B.hips.position.copy(B.hips.userData.rest);
  const br = s(t * 1.7 + k) * 0.025; B.chest.rotation.x = hunch + br; B.head.rotation.x = -hunch * 0.8 - br; B.head.rotation.y = s(t * 0.43 + k * 2) * 0.28;
  B.armL.rotation.z = 0.1; B.armR.rotation.z = -0.1; B.foreL.rotation.x = B.foreR.rotation.x = -0.18; B.legL.rotation.z = 0.05; B.legR.rotation.z = -0.05;
  const sit = (drop) => { B.hips.position.y -= drop * o.h; for (const q of ['L', 'R']) { B['leg' + q].rotation.x = -1.45; B['shin' + q].rotation.x = 1.5; } B.legL.rotation.z = 0.12; B.legR.rotation.z = -0.12; };
  switch (kind) {
    case 'stir': B.chest.rotation.x += 0.16; B.armR.rotation.x = -0.85 + s(t * 5) * 0.09; B.armR.rotation.z = 0.12 + Math.cos(t * 5) * 0.12; B.foreR.rotation.x = -0.75; B.armL.rotation.set(0.25, 0, 0.5); B.foreL.rotation.set(-1.5, 0, -0.7); B.head.rotation.set(0.28, 0, 0); break;
    case 'helm': B.armR.rotation.x = -0.2; B.foreR.rotation.set(-2.1, 0, 0.55); B.armL.rotation.set(0.35, 0, 0.18); B.foreL.rotation.x = -0.3; B.head.rotation.x -= 0.12; break;
    case 'mend': sit(0.235); B.chest.rotation.x += 0.3; B.armL.rotation.x = -0.65; B.foreL.rotation.set(-1.05, 0, -0.45 + s(t * 4) * 0.12); B.armR.rotation.x = -0.65 + s(t * 4 + 1) * 0.12; B.foreR.rotation.set(-1.05, 0, 0.45); B.head.rotation.set(0.3 + Math.max(0, s(t * 0.5)) * 0.25, 0.1, 0); break;
    case 'lamp': B.armR.rotation.x = -2.45 + s(t * 0.9) * 0.05; B.foreR.rotation.x = -0.35; B.head.rotation.x = -0.5; B.armL.rotation.x = 0.3; B.foreL.rotation.set(-0.9, 0, -0.6); break;
    case 'rail': B.chest.rotation.x += 0.34; B.armL.rotation.set(-0.72, 0, 0.18); B.foreL.rotation.set(-0.9, 0, -0.5); B.armR.rotation.set(-0.72, 0, -0.18); B.foreR.rotation.set(-0.9, 0, 0.5); B.head.rotation.set(-0.16, s(t * 0.3) * 0.3, 0); break;
    case 'eat': { const bite = Math.max(0, s(t * 2.1 + k * 1.9)); sit(0.235); B.chest.rotation.x += 0.16 + bite * 0.05; B.armL.rotation.set(-0.75, 0, 0.1); B.foreL.rotation.set(-1.35, 0, -0.35); B.armR.rotation.set(-0.8 - bite * 0.35, 0, -0.1); B.foreR.rotation.set(-1.25 - bite * 0.55, 0, 0.4); B.head.rotation.x = 0.2 - bite * 0.12; break; }
    case 'row': { const c = s(t * 2.4); B.hips.position.y -= 0.02; B.chest.rotation.x += 0.22 + c * 0.2; for (const q of ['L', 'R']) { B['arm' + q].rotation.x = -1.1 - c * 0.3; B['fore' + q].rotation.x = -0.6 + c * 0.35; } B.legL.rotation.x = -0.25; B.legR.rotation.x = 0.25; break; }
    case 'answer': B.armR.rotation.set(-2.7, 0, -0.18); B.foreR.rotation.x = -0.35 + s(t * 7) * 0.1; B.head.rotation.set(-0.1, 0, 0); break;
    case 'write': B.armL.rotation.set(-0.7, 0, 0); B.foreL.rotation.set(-1.0, 0, -0.5); B.armR.rotation.x = -0.75; B.foreR.rotation.set(-1.15 + s(t * 9) * 0.05, 0, 0.4); B.head.rotation.x = 0.28; break;
    default: B.legL.rotation.x = -0.04; B.armL.rotation.x = br * 3; B.armR.rotation.x = -br * 3;
  }
  B.lids.position.copy(B.lids.userData.rest); const shut = s(t * 0.9 + k * 2.3) > 0.985 || (kind === 'mend' && s(t * 0.5) > 0.93); if (!shut) B.lids.position.z -= 0.03;
}

// --- what you hold: your own sleeve, a rod by day, the lamp by night ---
function sleeve(b, x, y, z) { b.bar([x, y - 0.16, z + 0.34], [x, y - 0.02, z + 0.05], 0.062, 0x51604f, { r1: 0.05, seg: 8 }); b.bar([x, y - 0.035, z + 0.085], [x, y - 0.01, z + 0.03], 0.056, 0xe57a2e, { seg: 8 }); b.box(0.075, 0.07, 0.085, x, y, z - 0.01, 0xc98a60); for (let i = 0; i < 4; i++) b.box(0.019, 0.045, 0.05, x - 0.029 + i * 0.0195, y + 0.03, z - 0.035, 0xc98a60, { rx: 0.5, ink: 0.8 }); }
export function handRod() { const b = new Build(61); sleeve(b, 0, 0, 0); for (let i = 0; i < 6; i++) b.bar([0, 0.02 + i * 0.16, 0.1 - i * 0.3], [0, 0.02 + (i + 1) * 0.16, 0.1 - (i + 1) * 0.3], 0.014 - i * 0.0018, i % 2 ? 0xa9783f : 0xb58a3c, { seg: 6, ink: 0.7 }); return b.done(); }
export const ROD_TIP = [0, 0.98, -1.7];
export function handLamp() { const b = new Build(62); sleeve(b, 0, 0, 0); b.bar([0, 0, 0.02], [0, 0.02, -0.34], 0.011, DARK, { seg: 6, ink: 0.7 }); lantern(b, 0, -0.21, -0.31, 0.62); return b.done(); }
export function floatModel() { const b = new Build(63); b.ball(0.085, 0, 0.02, 0, 0xe0452c, { detail: 1 }); b.ball(0.08, 0, -0.03, 0, 0xf2e6c6, { ink: 0.6 }); b.bar([0, 0.05, 0], [0, 0.24, 0], 0.012, DARK); return b.done(); }

// --- what people ask you to carry, and what it leaves behind ---
const GOLD = 0xe7c36a;
// One thing in the left hand, held up where you can see it.
export function handParcel(shape, color) {
  const b = new Build(64), y = 0.05, z = -0.07; sleeve(b, 0, 0, 0);
  const gilt = (r, h, t = 0.012) => b.cyl(r, r, t, 0, h, z, GOLD, { seg: 12, ink: 0.5, gloss: 0.5 });
  switch (shape) {
    case 'bowl': b.cyl(0.092, 0.05, 0.075, 0, y + 0.03, z, color, { seg: 12 }); gilt(0.095, y + 0.068); b.cyl(0.078, 0.078, 0.01, 0, y + 0.073, z, 0xd99a4e, { seg: 12, ink: 0 }); for (let i = 0; i < 3; i++) b.ball(0.012, Math.cos(i * 2.1) * 0.035, y + 0.08, z + Math.sin(i * 2.1) * 0.035, 0xf7e3b0, { detail: 0, ink: 0.4 }); break;
    case 'jar': b.cyl(0.058, 0.062, 0.11, 0, y + 0.05, z, color, { seg: 10, gloss: 0.5 }); b.cyl(0.07, 0.066, 0.03, 0, y + 0.118, z, ROSE, { seg: 10 }); gilt(0.062, y + 0.1); break;
    case 'cloth': for (let i = 0; i < 3; i++) b.box(0.19 - i * 0.012, 0.026, 0.14 - i * 0.008, 0.003 * i, y + 0.012 + i * 0.027, z, color, { ry: 0.04 * (i - 1), tint: 0.05 }); b.box(0.024, 0.088, 0.15, 0, y + 0.04, z, CREAM, { ink: 0.5 }); for (const s of [1, -1]) b.ball(0.022, s * 0.024, y + 0.095, z, CREAM, { detail: 0, sx: 1.4, sy: 0.7, ink: 0.7 }); break;
    case 'note': { // the helmsman, as drawn by somebody who likes beards
      const on = (r, u, v, lift, c, o = {}) => b.ball(r, u, y + 0.05 + v * 0.523 + lift * 0.853, z - v * 0.853 + lift * 0.523, c, { sz: 0.12, rx: 0.55 - Math.PI / 2, detail: 2, smooth: true, ink: 0.35, gloss: -1, ...o });
      b.box(0.21, 0.008, 0.18, 0, y + 0.05, z, color, { rx: 0.55 }); b.box(0.185, 0.008, 0.155, 0, y + 0.053, z + 0.002, 0xf3dfb4, { rx: 0.55, ink: 0.3 });
      on(0.036, 0, 0.026, 0.006, 0xc9824f); on(0.05, 0, -0.022, 0.009, 0x3f6f9c, { sx: 1.15 }); for (const q of [-1, 1]) { on(0.022, q * 0.05, -0.008, 0.009, 0x3f6f9c); on(0.006, q * 0.013, 0.034, 0.013, DARK, { ink: 0 }); } on(0.011, 0, 0.018, 0.012, 0xb4452c, { ink: 0 }); on(0.03, 0, 0.056, 0.009, 0xd9503a, { sy: 0.45 }); break; }
    case 'rope': for (let i = 0; i < 3; i++) b.add(new THREE.TorusGeometry(0.064 - i * 0.006, 0.014, 6, 14).rotateX(Math.PI / 2), at(0, y + 0.012 + i * 0.024, z), color, { ink: 0.8 }); b.ball(0.026, 0.066, y + 0.04, z, color, { detail: 0 }); break;
    case 'tube': b.bar([-0.1, y + 0.025, z + 0.01], [0.01, y + 0.045, z], 0.034, color, { seg: 10, gloss: 0.6 }); b.bar([0, y + 0.043, z], [0.11, y + 0.062, z - 0.01], 0.026, DARK, { seg: 10 }); b.bar([0.1, y + 0.06, z - 0.01], [0.14, y + 0.068, z - 0.014], 0.031, color, { seg: 10, gloss: 0.6 }); break;
    case 'float': b.ball(0.066, 0, y + 0.06, z, color, { detail: 2, smooth: true, gloss: 0.8 }); for (const r of [0, 1.05, 2.1]) b.add(new THREE.TorusGeometry(0.068, 0.005, 4, 16), at(0, y + 0.06, z, 0, r, 0), ROPE, { ink: 0.3 }); break;
    default: b.box(0.12, 0.1, 0.1, 0, y + 0.05, z, color);
  }
  return b.done();
}
// Ten pairs, ten little flags on a line between the shrouds; the eleventh is yours.
const FLAG = [0xf2a9b4, 0xf7cf9a, 0xcdbbe6, 0xa9cbe8, 0xa9d6c5, 0xf6e08f, 0xf3c0d6, 0xb9dfa8, 0xf5b99b, 0xc5d3f2], LINE = [[-2.12 * BIG, 2.28, -0.3 * BIG], [-2.12 * BIG, 2.28, 2.35 * BIG]];
export function bunting(ties, mine) {
  const b = new Build(65), [p, q] = LINE, n = ties.length + 1, pt = (t) => [lerp(p[0], q[0], t), lerp(p[1], q[1], t) - 0.5 * t * (1 - t), lerp(p[2], q[2], t)];
  b.rope(p, q, 0.125, ROPE, { r: 0.011, n: 10 });
  for (let i = 0; i < n; i++) { if (!(i < ties.length ? ties[i] : mine)) continue; const [x, y, z] = pt((i + 0.5) / n), w = 0.095, h = i < ties.length ? 0.21 : 0.3, tri = (d) => [[x + d, y, z - w], [x + d, y, z + w], [x + d + 0.02, y - h, z]]; b.loft([tri(-0.008), tri(0.008)], i < ties.length ? FLAG[i] : 0xf08a3c, { cap0: true, cap1: true, lo: 0.9, hi: 1.08, gloss: -1, ink: 0.7 }); b.ball(0.016, x, y + 0.004, z, GOLD, { detail: 0, ink: 0.4 }); }
  return b.done();
}
// A letter, corked.
export function bottleModel() {
  const b = new Build(66); b.loft([[-0.2, 0.05], [-0.18, 0.085], [0.06, 0.088], [0.13, 0.04], [0.2, 0.032], [0.215, 0.042], [0.235, 0.04]].map(([y, r]) => ring(10, (a) => [Math.sin(a) * r, y, Math.cos(a) * r])), 0xb4e2d6, { cap0: true, cap1: true, gloss: 0.8, lo: 0.8 }); b.cyl(0.03, 0.028, 0.07, 0, 0.26, 0, 0xc79a62, { seg: 7 });
  b.cyl(0.05, 0.05, 0.19, 0, -0.06, 0.045, 0xfff3d8, { seg: 8, ink: 0.6, lo: 0.95 }); b.cyl(0.054, 0.054, 0.03, 0, -0.06, 0.047, ROSE, { seg: 8, ink: 0.5 }); return b.done();
}
// Nobody ordered this boat.
export function bananaBoat() {
  const b = new Build(67), n = 15, zs = [...Array(n)].map((_, i) => -1 + 2 * i / (n - 1)), w = (t) => 0.66 * Math.sqrt(Math.max(0.006, 1 - Math.abs(t) ** 2.6)), up = (t) => 1.15 * Math.abs(t) ** 2.4, Z = (t) => t * 2.45, rim = (t) => 0.34 + up(t);
  const dip = (x, y, z) => (z > 0.55 + 0.16 * Math.sin(x * 9 + y * 5) ? [0.33, 0.25, 0.28] : Math.abs(z) > 2.2 ? [0.45, 0.36, 0.5] : [1, 1, 1]);
  b.loft(zs.map((t) => [[-w(t), rim(t), Z(t)], [-w(t) * 0.86, rim(t) - 0.3, Z(t)], [0, rim(t) - 0.46 * (1 - 0.6 * t * t), Z(t)], [w(t) * 0.86, rim(t) - 0.3, Z(t)], [w(t), rim(t), Z(t)]]), 0xf7d552, { closed: false, paint: dip, gloss: 0.3, lo: 0.8 });
  b.loft(zs.map((t) => [[w(t), rim(t), Z(t)], [w(t) * 0.6, rim(t) - 0.2, Z(t)], [-w(t) * 0.6, rim(t) - 0.2, Z(t)], [-w(t), rim(t), Z(t)]]), 0xfff0c6, { closed: false, ink: 0, lo: 1 }); b.bar([0, rim(-1) - 0.1, -2.42], [0, rim(-1) + 0.28, -2.62], 0.06, 0x6b4a2a, { seg: 6 });
  [[0xf2a9b4, -0.02], [0xfbeecb, 0.62], [0x7a4527, 1.22]].forEach(([c, z], i) => { const y = 0.5 + up(z / 2.45); b.ball(0.33, 0, y, z, c, { detail: 2, smooth: true, tint: 0.03 }); b.cyl(0.35, 0.37, 0.06, 0, y - 0.13, z, c, { seg: 11, ink: 0.6 }); b.ball(0.2, 0, y + 0.19, z, i === 2 ? 0xfbeecb : 0x54291c, { sy: 0.45, gloss: 0.6, ink: 0.6 }); });
  b.ball(0.085, 0, 0.85, -0.02, 0xd8283c, { gloss: 0.8 }); b.bar([0, 0.9, -0.02], [0.07, 1.08, -0.05], 0.01, DARK, { ink: 0.5 });
  for (let i = 0; i < 26; i++) { const t = 0.3 + 0.62 * ((i * 0.618) % 1), s = i % 2 ? 1 : -1, x = s * (w(t) * 0.97 + 0.012); b.box(0.02, 0.03, 0.09, x, rim(t) - 0.1 - 0.13 * ((i * 0.37) % 1), Z(t), FLAG[i % 10], { rx: i, ink: 0.3 }); }
  b.bar([0.3, 0.55, -1.7], [1.25, -0.2, -2.7], 0.025, DARK); return b.done();
}
