// Last night's street, this morning. The crossing and the ruins stand on the
// same ground in the same metres, so the arcades that were walked through in
// the dark are still on both sides of the avenue when the bike comes back up
// it: same shops, same school, shutters down, lamps out, the sea's line on all
// of them. What was official is gone: no hall, no hut, no stairs, no lanes.
// The two who were there before it are not.
import { Mesher } from '../js/geo.js';
import { hash } from '../js/config.js';
import { rgb, shade } from '../ebb/js/build.js';
import { ground } from '../ebb/js/config.js';
import { signMaterials } from '../border/js/paint.js';
import { makeSigns } from '../border/js/signs.js';
import { cube, makeTown, rod, sampan } from '../border/js/town.js';
import { shrine, stele } from './guards.js';
import { SAID } from './lines.js';
import { perks } from './ledger.js';
import { makeLanterns } from './lanterns.js';
import { SHELF, makeStall } from './stall.js';
import { GUARDS, TIE, clock, pull } from './tie.js';

// [side, from z, to z]: where the rows stand. The plan's side street goes out on
// the left at z = 180, its crossings at 195..212 and beyond 262.
const ROWS = [[1, 128.5, 195], [-1, 128.5, 174], [-1, 188.5, 195], [1, 212.5, 262], [-1, 212.5, 262]], X = [11.5, 15, 23];
const inRow = (x, z, pad = 0) => ROWS.some(([s, a, b]) => s * x > X[0] - pad && s * x < X[2] + pad && z > a - pad && z < b + pad);

// The plan without the blocks these rows stand in.
export const plan = (data) => ({ ...data, blds: data.blds.filter(([, , ...p]) => { for (let i = 0; i < p.length; i += 2) if (Math.abs(p[i]) < 24.5 && p[i + 1] > 122 && p[i + 1] < 268) return false; return true; }) });

// own(): what the camp has been given, ledger.js.
export function makeStreet(city, { boat = false, own = () => ({}), audio = () => null } = {}) {
  const kits = makeTown(true), spots = Object.entries(GUARDS).map(([id, g]) => ({ id, ...g, act: id === 'earth' ? '上香' : g.act, said: SAID[id === 'earth' ? 'greet' : 'raise'], met: SAID[id] }));
  // Solid: the back of every row, its columns, and the two stones.
  for (const [s, a, b] of ROWS) city.box(['', s * (X[1] + X[2]) / 2, (a + b) / 2, 0], 0, 0, X[2] - X[1], b - a);
  for (const k of kits) for (const [a, b, c, d] of k.solid) if (c - a > 0.4) city.box(['', (a + c) / 2, (b + d) / 2, 0], 0, 0, c - a, d - b);
  for (const g of spots) city.box(['', ...g.at, g.turn], 0, 0.1, g.id === 'earth' ? 1.5 : 0.7, g.id === 'earth' ? 1.1 : 0.45);
  const hull = [-1.6, 309.5, 0.5]; if (boat) city.box(['', ...hull], 0, 0, 1.5, 5);
  city.lines = ROWS.flatMap(([s, a, b]) => Array.from({ length: 9 }, (_, i) => [s * (X[1] + i), a, s * (X[1] + i), b])); city.covered = (x, z) => inRow(x, z, 0.4);

  let rock = null, lean = 1, stall = null, lanterns = null;
  return {
    guards: spots, held: SAID.held, kept: SAID.kept, signs: makeSigns,
    build({ add, plain, glow, toy, scene, signs }) {
      stall = makeStall(add, toy, own); stall.update(); lanterns = makeLanterns(scene, { audio, shelf: SHELF });
      const { dull } = signMaterials(signs()); dull.emissiveNode = null; const dim = (c) => c.map((v) => Math.min(v, 0.72)), pass = (src, tint) => { const m = new Mesher(); m.take(src); for (let i = 0; i < m.c.length; i += 3) { const c = tint([m.c[i], m.c[i + 1], m.c[i + 2]], i / 3); m.c[i] = c[0]; m.c[i + 1] = c[1]; m.c[i + 2] = c[2]; } return m; };
      for (const k of kits) {
        const stone = pass(k.wall, (c) => shade(c, 1.12)); stone.take(pass(k.gleam, (c) => shade(c, 1.05))); stone.take(pass(k.glass, (c, i) => { const q = hash(i >> 2, 311); return q < 0.3 ? [0.1, 0.11, 0.15] : q < 0.75 ? [0.42, 0.52, 0.62] : [0.62, 0.68, 0.74]; })); stone.take(pass(k.glow, (c) => shade(dim(c), 0.7)));
        if (!stone.empty) add(stone, plain); if (!k.dull.empty) add(k.dull, dull, { cast: false }); if (!k.lit.empty) add(pass(k.lit, () => [0.2, 0.24, 0.26]), dull, { cast: false });
      }
      // Ivy over the eaves and down the columns: a year, or one night.
      const ivy = new Mesher(), G = [rgb(0x7f9f5c), rgb(0x97b06a), rgb(0x6a8f5b)]; let n = 0;
      for (const [s, a, b] of ROWS) for (let z = a + 0.5; z < b - 0.5; z += 0.9) { const q = hash(n, 320); n++; if (q < 0.5) continue; const len = 1 + hash(n, 321) * 4.2, top = ground(s * 12, z) + 3.5 + (hash(n, 322) < 0.4 ? 3.1 : 0.5); for (let i = 0; i < len * 7; i++) { const y = top - (i / 7) * 0.9, dz = (hash(i, n) - 0.5) * (1 - i / (len * 8)) * 1.3, r = 0.1 + hash(i, n + 1) * 0.11, x = s * (X[0] - 0.07 - hash(i, n + 2) * 0.16), t = hash(i, n + 3) * 3, c = Math.cos(t) * r, d = Math.sin(t) * r, col = shade(G[i % 3], 0.8 + hash(i, n + 4) * 0.45); ivy.quad([x, y - c, z + dz - d], [x, y - d, z + dz + c], [x - s * 0.05, y + c, z + dz + d], [x - s * 0.05, y + d, z + dz - c], col); } }
      add(ivy, toy);
      // The ends of the rows face the sea and the crossings. At night nobody saw
      // them; by day they are the first thing there is to see.
      const end = new Mesher(), BRICK = rgb(0xb07a62), ROSE = rgb(0xd9a892), CREAM = rgb(0xe3cfb0), PALE = rgb(0xa9bdb4); let e = 0;
      for (const [s, a, b] of ROWS) for (const [z, o] of [[a, -1], [b, 1]]) {
        e++; const base = ground(s * 12, z), y0 = base + 3.5, y1 = base + 3.5 + 6.2, x0 = s > 0 ? X[0] : -X[2], x1 = s > 0 ? X[2] : -X[0], face = (u0, u1, v0, v1, c, d = 0.03) => { const Z = z + o * d; o > 0 ? end.quad([u0, v0, Z], [u1, v0, Z], [u1, v1, Z], [u0, v1, Z], c, [0, 0]) : end.quad([u1, v0, Z], [u0, v0, Z], [u0, v1, Z], [u1, v1, Z], c, [0, 0]); }, tone = [ROSE, CREAM, PALE][e % 3], in0 = s > 0 ? X[1] : -X[2], in1 = s > 0 ? X[2] : -X[1];
        face(x0, x1, y0, y1, tone); face(in0, in1, base - 0.3, y0, shade(tone, 0.94)); for (const v of [y0, y0 + 3.1, y1]) cube(end, (x0 + x1) / 2, v, z + o * 0.07, x1 - x0 + 0.1, 0.16, 0.14, shade(tone, 0.82));
        for (let f = 0; f < 2; f++) for (let c = 0; c < 3; c++) { if (hash(e * 9 + f, c + 380) < 0.24) continue; const x = x0 + 2.2 + c * 3.5, y = y0 + 0.95 + f * 3.1, w = 0.62; face(x - w, x + w, y, y + 1.35, hash(e + f, c + 381) < 0.4 ? rgb(0x56606f) : rgb(0x9fb4c4), 0.05); for (const u of [-w, 0, w]) cube(end, x + u, y + 0.68, z + o * 0.07, 0.07, 1.42, 0.06, rgb(0xe9e4da)); cube(end, x, y - 0.05, z + o * 0.12, w * 2 + 0.24, 0.09, 0.2, shade(tone, 0.8)); cube(end, x, y + 1.5, z + o * 0.24, w * 2 + 0.3, 0.06, 0.46, shade(tone, 0.72)); if (hash(e + c, f + 382) < 0.4) cube(end, x + 1.15, y + 0.1, z + o * 0.24, 0.72, 0.5, 0.42, rgb(0xcfcdc4)); }
        for (let i = 0; i < 5; i++) { const x = x0 + 0.8 + hash(i, e + 383) * (x1 - x0 - 2.4), y = y0 + 0.3 + hash(i, e + 384) * 4.6, w = 0.5 + hash(i, e + 385) * 0.8; for (let q = 0; q < 4; q++) face(x + hash(q, i + e) * 0.3, x + w + hash(q, i + e + 7) * 0.4, y + q * 0.17, y + q * 0.17 + 0.155, shade(BRICK, 0.86 + hash(q, i) * 0.3), 0.04); }
        rod(end, [x1 - 0.5, base, z + o * 0.12], [x1 - 0.5, y1, z + o * 0.12], 0.1, rgb(0x9a8f88)); rod(end, [x0 + 1, y0 + 2.3, z + o * 0.7], [x0 + 5.6, y0 + 2.2, z + o * 0.7], 0.03, rgb(0xd8d2c6)); for (const q of [1, 5.6]) rod(end, [x0 + q, y0 + 2.25, z], [x0 + q, y0 + 2.25, z + o * 0.72], 0.04, rgb(0x8a8d90));
        ['f2a3bd', 'fff2e0', '7fc4e8', 'f5c04a'].forEach((c, i) => { const x = x0 + 1.5 + i * 1, y = y0 + 2.2, h = 0.7 + hash(i, e) * 0.5, C2 = rgb(parseInt(c, 16), 0.95), Z = z + o * 0.7; for (const k of [1, -1]) k > 0 ? end.quad([x, y - h, Z + 0.06], [x + 0.62, y - h, Z - 0.05], [x + 0.62, y, Z], [x, y, Z], C2, [0, 0]) : end.quad([x + 0.62, y - h, Z - 0.05], [x, y - h, Z + 0.06], [x, y, Z], [x + 0.62, y, Z], C2, [0, 0]); });
      }
      end.t.fill(0); add(end, plain);
      // Where the three lines were: slabs, and the iron that was in them.
      const rubble = new Mesher(), C = rgb(0xb7b1a8); for (const [zc, k] of [[112, 1], [203.5, 2], [274.5, 3]]) for (let i = 0; i < 9; i++) { const s = i % 2 ? 1 : -1, x = s * (8.9 + hash(i, 330 + k) * 9), z = zc + (hash(i, 340 + k) - 0.5) * 15; if (spots.some((g) => Math.hypot(g.at[0] - x, g.at[1] - z) < 3.4)) continue; const y = ground(x, z), w = 0.8 + hash(i, 350 + k) * 1.5, h = 0.24 + hash(i, 360 + k) * 0.3; cube(rubble, x, y + h * 0.3, z, w, h, w * 0.7, shade(C, 0.85 + hash(i, 370) * 0.3)); if (i % 3 === 0) { cube(rubble, x + 0.3, y + h, z - 0.2, w * 0.6, h * 0.9, w * 0.5, C); for (let q = 0; q < 3; q++) rod(rubble, [x + q * 0.16 - 0.2, y + h, z], [x + q * 0.24 - 0.3, y + h + 0.6 + 0.3 * hash(q, i), z + 0.3], 0.03, rgb(0x9a5d44)); } city.box(['', x, z, 0], 0, 0, w, w * 0.7); }
      rubble.t.fill(0); add(rubble, plain);
      if (boat) { const o = sampan(), g = add(o.body, plain); g.position.set(hull[0], ground(hull[0], hull[1]) + 0.24, hull[1]); g.rotation.set(0.02, hull[2], 0.2); }
      for (const g of spots) { const q = g.id === 'earth' ? shrine() : stele(), y = ground(...g.at), parts = [[q.m, toy], [q.gleam, toy], [q.glow, glow], [q.sign, dull]].filter(([m]) => !m.empty).map(([m, mat]) => add(m, mat)); for (const o of parts) { o.position.set(g.at[0], y, g.at[1]); o.rotation.order = 'YXZ'; o.rotation.y = g.turn; } if (g.id === 'stone') rock = parts; }
    },
    // Something new at the camp: it is there the moment it is.
    restock() { stall?.update(); },
    // The lights that are left, one lantern each (lanterns.js).
    get lanterns() { return lanterns; },
    update(dt, day) { const to = day.stone ? 0 : 1; lean += (to - lean) * (1 - Math.exp(-dt / 0.28)); for (const o of rock ?? []) { o.rotation.z = -0.3 * lean; o.rotation.x = -0.1 * lean; } },
  };
}

// What ../ebb/js/rules.js is given: the coupling, whoever was greeted, and
// what the camp keeps. With nothing at the camp it is what it always was.
export const tieFor = ({ earth = false, stone = false } = {}, own = {}) => { const p = perks(own); return { clock, pull: p.wear === 1 ? pull : (level, e) => { const v = pull(level, e); return v < 0 ? v * p.wear : v; }, earth, stone, gift: TIE.earth, hold: TIE.hold + p.hold, wade: TIE.wade, rope: p.rope, knows: p.knows, foot: ground(...GUARDS.stone.at) }; };
