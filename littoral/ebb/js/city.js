// The baked plan, made solid: what stops a wheel, where the street is, and how
// to get from one place to another.
import { clamp, hash } from '../../js/config.js';
import { BOOTH, CRANES, DECK, DOOR, DOORS, LAND, deckHalf, deckTop, ground, onDeck } from './config.js';

const CELL = 12, key = (i, j) => (i + 64) * 256 + j + 64;
export const turned = ([, x, z, t], u, v) => { const c = Math.cos(t), s = Math.sin(t); return [x + u * c + v * s, z - u * s + v * c]; };

export class City {
  constructor(data) {
    this.data = data; this.cells = new Map(); this.streets = new Map(); this.solids = [];
    this.houses = data.blds.map(([d, h, ...p], i) => { const n = p.length / 2; let x = 0, z = 0, lo = Infinity; for (let k = 0; k < n; k++) { x += p[k * 2] / n; z += p[k * 2 + 1] / n; lo = Math.min(lo, ground(p[k * 2], p[k * 2 + 1])); } return { i, d, h, p, n, x, z, lo }; });
    for (const b of this.houses) this.solid(b.p, 0);
    this.sites = Object.fromEntries(data.sites.map((s) => [s[0], s]));
    this.segs = []; this.nodes = new Map();
    for (const [w, ...p] of data.roads) for (let k = 0; k + 3 < p.length; k += 2) {
      const s = { a: [p[k], p[k + 1]], b: [p[k + 2], p[k + 3]], w }, l = Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]); if (l < 0.05) continue;
      this.segs.push(s); this.each(s.a, s.b, w / 2 + 9, (c) => { if (!this.streets.has(c)) this.streets.set(c, []); this.streets.get(c).push(s); });
      for (const [m, n] of [[s.a, s.b], [s.b, s.a]]) { const q = this.node(m); q.to.push([this.node(n), l]); }
    }
    this.rails();
    for (const [x, z, t] of DOORS) for (const s of [1, -1]) this.box(['', x, z, t], s * (DOOR.w / 2 + 0.13), 0, 0.2, 0.24);
    this.box(['', ...BOOTH], 0, 0, 1, 1);
    this.feet = Object.values(CRANES).map(({ at, foot: [x0, x1, z0, z1] }) => this.box(['', ...at], (x0 + x1) / 2, (z0 + z1) / 2, x1 - x0, z1 - z0).p);
  }

  node(p) { const k = `${p[0].toFixed(1)},${p[1].toFixed(1)}`; if (!this.nodes.has(k)) this.nodes.set(k, { x: p[0], z: p[1], to: [] }); return this.nodes.get(k); }
  each(a, b, r, f) { for (let i = Math.floor((Math.min(a[0], b[0]) - r) / CELL); i <= Math.floor((Math.max(a[0], b[0]) + r) / CELL); i++) for (let j = Math.floor((Math.min(a[1], b[1]) - r) / CELL); j <= Math.floor((Math.max(a[1], b[1]) + r) / CELL); j++) f(key(i, j)); }

  // A closed outline, or an open line with `open`. lv: 0 street, 1 deck,
  // 2 both, 3 street but only for wheels.
  solid(p, lv = 0, open = false) {
    const o = { p, lv, open, n: p.length / 2 }; let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (let k = 0; k < p.length; k += 2) { x0 = Math.min(x0, p[k]); x1 = Math.max(x1, p[k]); z0 = Math.min(z0, p[k + 1]); z1 = Math.max(z1, p[k + 1]); }
    this.solids.push(o); this.each([x0, z0], [x1, z1], 1, (c) => { if (!this.cells.has(c)) this.cells.set(c, []); this.cells.get(c).push(o); });
    return o;
  }
  box(frame, u, v, w, d, lv = 0) { return this.solid([[-1, -1], [1, -1], [1, 1], [-1, 1]].flatMap(([a, b]) => turned(frame, u + a * w / 2, v + b * d / 2)), lv); }

  rails() {
    const { z0, z1, camp, solid } = DECK; let fill = z0; while (deckTop(fill) - ground(0, fill) < solid && fill < z1) fill += 2;
    this.fill = fill;
    for (const s of [1, -1]) {
      this.solid([s * DECK.half, z0 + 1, s * DECK.half, fill], 2, true); this.solid([s * DECK.half, fill, s * DECK.half, camp - 5], 1, true);
      this.solid([s * DECK.half, camp - 5, s * DECK.wide, camp, s * DECK.wide, z1 - 0.6], 1, true);
    }
    this.solid([-DECK.half, fill, DECK.half, fill], 0, true); this.solid([-DECK.wide, z1 - 0.7, DECK.wide, z1 - 0.7], 1, true);
    for (let z = z1 - 5; z > fill + 8; z -= 17) for (const x of [-3.1, 3.1]) this.box(['', x, z, 0], 0, 0, 1.3, 1.3);
    const [ex, ez] = LAND.edge; this.solid([-ex, -ez, ex, -ez, ex, ez, -ex, ez, -ex, -ez], 0, true);
  }

  // Push a disc out of whatever it is in. Returns how far, and which way.
  push(o, r, deck, foot = false) {
    let nx = 0, nz = 0, far = 0;
    for (let turn = 0; turn < 2; turn++) for (const s of this.cells.get(key(Math.floor(o.x / CELL), Math.floor(o.z / CELL))) ?? []) {
      if (s.lv !== 2 && s.lv !== (deck ? 1 : 0) && (foot || deck || s.lv !== 3)) continue;
      const p = s.p, n = s.n; let best = Infinity, bx = 0, bz = 0, inside = false;
      for (let i = 0; i < (s.open ? n - 1 : n); i++) {
        const k = (i + 1) % n, ax = p[i * 2], az = p[i * 2 + 1], ex = p[k * 2] - ax, ez = p[k * 2 + 1] - az, t = clamp(((o.x - ax) * ex + (o.z - az) * ez) / (ex * ex + ez * ez || 1)), qx = ax + ex * t, qz = az + ez * t, d = Math.hypot(o.x - qx, o.z - qz);
        if (d < best) { best = d; bx = qx; bz = qz; }
        if (!s.open && (az > o.z) !== (az + ez > o.z) && o.x < ex * (o.z - az) / ez + ax) inside = !inside;
      }
      if (!inside && best >= r) continue;
      const k = best < 1e-6 ? 0 : (inside ? -1 : 1) / best, out = inside ? r + best : r - best, dx = (o.x - bx) * k, dz = (o.z - bz) * k;
      o.x += dx * out; o.z += dz * out; nx += dx * out; nz += dz * out; far += out;
    }
    const l = Math.hypot(nx, nz) || 1; return far ? { far, x: nx / l, z: nz / l } : null;
  }

  // What a shoe stands on: the deck, a floor in one of the rooms, the street.
  under(x, z, y) { if (onDeck(x, z, y)) return deckTop(z); for (const { F, y: h, w, d } of this.floors ?? []) { const dx = x - F[1], dz = z - F[2]; if (Math.abs(dx) + Math.abs(dz) > 24) continue; const c = Math.cos(F[3]), s = Math.sin(F[3]); if (Math.abs(dx * c - dz * s) < w / 2 && Math.abs(dx * s + dz * c) < d / 2) return h; } return ground(x, z); }

  // A way on foot over a short distance, round the furniture, or null.
  walk(x0, z0, x1, z1, deck = false, r = 0.34) {
    const G = 0.3, N = 130, ox = (x0 + x1) / 2 - N * G / 2, oz = (z0 + z1) / 2 - N * G / 2, id = (x, z) => Math.floor((z - oz) / G) * N + Math.floor((x - ox) / G), from = new Int32Array(N * N).fill(-2), free = new Int8Array(N * N).fill(-1), P = (c) => [ox + (c % N + 0.5) * G, oz + (Math.floor(c / N) + 0.5) * G];
    const ok = (c) => { if (free[c] < 0) { const [x, z] = P(c), o = { x, z }; free[c] = this.push(o, r, deck, true) ? 0 : 1; } return free[c]; }, a = id(x0, z0), b = id(x1, z1), todo = [a]; if (a < 0 || b < 0 || a >= N * N || b >= N * N) return null; from[a] = -1;
    for (let i = 0; i < todo.length; i++) { const c = todo[i]; if (c === b) { const out = [[x1, z1]]; for (let q = from[c]; q >= 0; q = from[q]) out.push(P(q)); return out.reverse(); } const u = c % N, v = Math.floor(c / N); for (const [du, dv] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]]) { const p = u + du, q = v + dv, n = q * N + p; if (p < 0 || q < 0 || p >= N || q >= N || from[n] !== -2 || (n !== b && !ok(n)) || (du && dv && (!ok(v * N + p) || !ok(q * N + u)))) continue; from[n] = c; todo.push(n); } }
    return null;
  }

  // Metres to the edge of the nearest carriageway, negative on it.
  street(x, z) { let m = 9; for (const { a, b, w } of this.streets.get(key(Math.floor(x / CELL), Math.floor(z / CELL))) ?? []) { const ex = b[0] - a[0], ez = b[1] - a[1], t = clamp(((x - a[0]) * ex + (z - a[1]) * ez) / (ex * ex + ez * ez)); m = Math.min(m, Math.hypot(x - a[0] - ex * t, z - a[1] - ez * t) - w / 2); } return m; }

  // Same thing for the whole plan on a grid, with the distance to the nearest
  // wall beside it: the ground shader and the gardener both read this.
  field(N, half) {
    const road = new Float32Array(N * N).fill(8), wall = new Float32Array(N * N).fill(8), k = N / (2 * half);
    const splat = (F, ax, az, bx, bz, w) => {
      const ex = bx - ax, ez = bz - az, q = ex * ex + ez * ez || 1, r = w + 8, at = (v) => clamp(Math.floor((v + half) * k), 0, N - 1);
      for (let j = at(Math.min(az, bz) - r); j <= at(Math.max(az, bz) + r); j++) for (let i = at(Math.min(ax, bx) - r); i <= at(Math.max(ax, bx) + r); i++) {
        const x = (i + 0.5) / k - half, z = (j + 0.5) / k - half, t = clamp(((x - ax) * ex + (z - az) * ez) / q), d = Math.hypot(x - ax - ex * t, z - az - ez * t) - w, c = j * N + i; if (d < F[c]) F[c] = d;
      }
    };
    for (const { a, b, w } of this.segs) splat(road, ...a, ...b, w / 2);
    for (const { p, n } of this.houses) for (let i = 0; i < n; i++) { const j = (i + 1) % n; splat(wall, p[i * 2], p[i * 2 + 1], p[j * 2], p[j * 2 + 1], 0); }
    for (const l of this.lines ?? []) splat(wall, ...l, 0);   // walls that are not houses of the plan
    for (const p of this.feet) for (const [i, j] of [[0, 1], [1, 2], [2, 3], [3, 0], [0, 2]]) splat(wall, p[i * 2], p[i * 2 + 1], p[j * 2], p[j * 2 + 1], 0);   // nothing grows through a crane
    return { N, half, road, wall, at: (F, x, z) => F[clamp(Math.floor((z + half) * k), 0, N - 1) * N + clamp(Math.floor((x + half) * k), 0, N - 1)] };
  }

  nearest(x, z) { let m = Infinity, best; for (const s of this.segs) { const ex = s.b[0] - s.a[0], ez = s.b[1] - s.a[1], t = clamp(((x - s.a[0]) * ex + (z - s.a[1]) * ez) / (ex * ex + ez * ez)), d = Math.hypot(x - s.a[0] - ex * t, z - s.a[1] - ez * t); if (d < m) { m = d; best = { s, x: s.a[0] + ex * t, z: s.a[1] + ez * t }; } } return best; }

  // Shortest way by street between two points, as a line to follow. Under the
  // flyover the middle of the avenue is taken, so it keeps to one side.
  way(x0, z0, x1, z1, shut = () => false) {
    const A = this.nearest(x0, z0), B = this.nearest(x1, z1), cost = new Map(), prev = new Map(), todo = [], end = new Map();
    const open = (n, d, from) => { if (d < (cost.get(n) ?? Infinity) && !shut(n.x, n.z)) { cost.set(n, d); prev.set(n, from); todo.push([d, n]); } };
    for (const p of [A.s.a, A.s.b]) open(this.node(p), Math.hypot(p[0] - A.x, p[1] - A.z), null);
    for (const p of [B.s.a, B.s.b]) end.set(this.node(p), Math.hypot(p[0] - B.x, p[1] - B.z));
    let best = A.s === B.s ? Math.hypot(A.x - B.x, A.z - B.z) : Infinity, last = null;
    while (todo.length) {
      let k = 0; for (let i = 1; i < todo.length; i++) if (todo[i][0] < todo[k][0]) k = i;
      const [d, n] = todo.splice(k, 1)[0]; if (d > cost.get(n) || d > best) continue;
      if (end.has(n) && d + end.get(n) < best) { best = d + end.get(n); last = n; }
      for (const [m, l] of n.to) open(m, d + l, n);
    }
    if (!Number.isFinite(best)) return null;
    const line = [[B.x, B.z]]; for (let n = last; n; n = prev.get(n)) line.push([n.x, n.z]); line.push([A.x, A.z]); line.reverse();
    return { line, length: best };
  }
}

// Out from under the flyover: the same line, in the lane beside it.
const LANE = 7.7, TOE = DECK.z0 - 8;
export function beside(line) {
  const out = [], under = ([x, z]) => Math.abs(x) < 7 && z > TOE && z < DECK.z1 + 8, side = Math.sign([...line].reverse().find((p) => Math.abs(p[0]) > 12)?.[0] ?? 1);
  line.forEach((p, i) => { const q = line[i + 1]; out.push(under(p) ? [side * LANE, p[1]] : p); if (!q || Math.abs(p[0]) > 7 || Math.abs(q[0]) > 7) return; const cut = [TOE, DECK.z1 + 9].filter((e) => (p[1] - e) * (q[1] - e) < 0).sort((a, b) => (a - b) * (q[1] - p[1])); for (const e of cut) out.push([side * LANE, e]); });
  return { line: out, side };
}
// From the camp to a place, down the ramp first, and the other way round.
export function outward(city, x, z, shut) { const w = city.way(0, TOE, x, z, shut); if (!w) return null; const { line, side } = beside(w.line), s = Math.abs(line[1]?.[0] ?? 0) > 1 && line[1][1] > TOE ? [[side * 4, TOE - 6], [side * LANE, TOE]] : []; return [[0, -132], [0, TOE], ...s, ...line.slice(1)]; }
export function homeward(city, x, z, shut) { const w = city.way(x, z, 0, TOE, shut); if (!w) return null; const { line, side } = beside(w.line), from = line.at(-2), s = Math.abs(from?.[0] ?? 0) > 1 && from[1] > TOE ? [[side * LANE, TOE], [side * 4, TOE - 6]] : []; return [...line.slice(0, -1), ...s, [0, TOE], [0, DECK.z0 + 4], [0, DECK.camp + 3]]; }

// Somewhere to put a thing: off the road, off the walls, always the same.
export function scatter(field, n, seed, ok) {
  const out = []; for (let i = 0; out.length < n && i < n * 30; i++) { const x = (hash(i, seed) - 0.5) * 2 * 312, z = (hash(i, seed + 1) - 0.5) * 2 * 312, r = field.at(field.road, x, z), w = field.at(field.wall, x, z); if (ok(r, w, x, z)) out.push([x, z, hash(i, seed + 2), r, w]); } return out;
}
