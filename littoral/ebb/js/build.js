// The plan stands up. Houses by the quarter, one mesh of fronts and one of
// everything else each; one in five has lost its upper floors.
import * as THREE from 'three/webgpu';
import { hash, lerp } from '../../js/config.js';
import { Mesher, bar, block, loft } from '../../js/geo.js';
import { BOOTH, DECK, DOOR, DOORS, LAND, deckHalf, deckTop, ground } from './config.js';
import { turned } from './city.js';

export const rgb = (hex, k = 1) => new THREE.Color(hex).toArray().map((v) => v * k);
export const shade = (c, k) => c.map((v) => v * k);
const PASTEL = [[0xa9d3c6, 0xefc3c0, 0xf2e3b3, 0xb5d3e6, 0xd3c5e4, 0xefe5d5, 0xe8b3a0], [0xf0d9a8, 0xe9b7a6, 0xb9d6dc, 0xf2ece0, 0xd9c2dc, 0xc5dcc0, 0xeac4cb], [0xefe2c8, 0xe9cfc0, 0xd7dfe4, 0xf0d7b2, 0xe3c9d3, 0xcfdccb], [0xe8ded0, 0xbcd4d2, 0xead0c2, 0xd6cbd9, 0xf0e8da]].map((l) => l.map((h) => rgb(h)));
const TILE = [0xc8897a, 0xb87a72, 0x8fa9ac, 0xa98ba6].map((h) => rgb(h)), CONC = rgb(0xb9b2ae), IRON = rgb(0x6d7078), ROOF = rgb(0xc4bcb6);

class Fronts { // positions, normals, uv in metres, colour, aInfo
  constructor() { this.p = []; this.n = []; this.t = []; this.c = []; this.k = []; this.i = []; }
  wall(ax, az, bx, bz, y0, yA, yB, v0, col, info) { // seen from the right of a -> b
    const L = Math.hypot(bx - ax, bz - az), nx = (bz - az) / L, nz = -(bx - ax) / L, q = this.p.length / 3;
    for (const [x, y, z, u] of [[bx, y0, bz, 0], [ax, y0, az, L], [ax, yA, az, L], [bx, yB, bz, 0]]) { this.p.push(x, y, z); this.n.push(nx, 0, nz); this.t.push(u, y - v0); this.c.push(...col); this.k.push(...info); }
    this.i.push(q, q + 1, q + 2, q, q + 2, q + 3);
  }
  build() { const g = new THREE.BufferGeometry(), f = (a, n) => new THREE.Float32BufferAttribute(a, n); g.setAttribute('position', f(this.p, 3)); g.setAttribute('normal', f(this.n, 3)); g.setAttribute('uv', f(this.t, 2)); g.setAttribute('color', f(this.c, 3)); g.setAttribute('aInfo', f(this.k, 4)); g.setIndex(this.i); g.computeBoundingSphere(); return g; }
}
function plate(m, p, y, col, up = true) {
  const pts = []; for (let k = 0; k < p.length; k += 2) pts.push(new THREE.Vector2(p[k], p[k + 1]));
  const q = pts.map((v) => m.vert([v.x, y, v.y], [0, up ? 1 : -1, 0], [v.x, v.y], col)); for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(pts, [])) m.i.push(q[a], q[c], q[b]);
}
// Put one mesher into another, turned about y.
export function into(dst, src, [x, y, z, t = 0], k = 1) {
  const c = Math.cos(t), s = Math.sin(t), q = dst.p.length / 3; for (let i = 0; i < src.p.length; i += 3) { const u = src.p[i] * k, v = src.p[i + 2] * k; dst.p.push(x + u * c + v * s, y + src.p[i + 1] * k, z - u * s + v * c); dst.n.push(src.n[i] * c + src.n[i + 2] * s, src.n[i + 1], src.n[i + 2] * c - src.n[i] * s); }
  for (const v of src.t) dst.t.push(v); for (const v of src.c) dst.c.push(v); for (const i of src.i) dst.i.push(q + i); return dst;
}
const sheet = (m, a, b, c, d, col) => m.quad(a, b, c, d, col, [[0, 0], [1, 0], [1, 1], [0, 1]]);

export function raise(city, lite) {
  const parts = Array.from({ length: 4 }, () => ({ front: new Fronts(), plain: new Mesher() })), cloth = new Mesher();
  for (const b of city.houses) {
    const { front, plain } = parts[b.d], r = (k) => hash(b.i, k), P = PASTEL[b.d], col = P[Math.floor(r(1) * P.length)], y = b.lo, H = b.h, n = b.n, p = b.p, broken = H > 6 && r(2) < 0.21, pitch = !broken && (b.d === 1 || b.d === 3) && n < 9 && r(3) < 0.82, floorH = b.d === 2 ? 3.3 : 3.05;
    const top = broken ? Math.max(1, Math.floor(H * lerp(0.4, 0.75, r(4)) / floorH)) * floorH : H, par = broken || pitch ? 0 : 0.75, bay = [2.9, 2.1, 2.7, 2.6][b.d]; let long = 0, le = 0;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, ax = p[i * 2], az = p[i * 2 + 1], bx = p[j * 2], bz = p[j * 2 + 1], L = Math.hypot(bx - ax, bz - az), bays = Math.max(1, Math.round(L / bay)), info = [r(5), L / bays, b.d, L < 1.9 ? 0 : broken ? top + 1.3 : H]; if (L > long) { long = L; le = i; }
      front.wall(ax, az, bx, bz, y - 1, y + top + par, y + top + par, y, col, info);
      if (par) { const nx = (bz - az) / L * 0.12, nz = -(bx - ax) / L * 0.12; plain.quad([bx + nx, y + top + par, bz + nz], [ax + nx, y + top + par, az + nz], [ax - nx, y + top + par, az - nz], [bx - nx, y + top + par, bz - nz], shade(col, 0.9)); }
      if (broken) { // what is left of the next floors
        const k = Math.max(1, Math.round(L / 1.7)), at = (q) => { const x = ax + (bx - ax) * q / k, z = az + (bz - az) * q / k, e = hash(Math.round(x * 3) * 977 + Math.round(z * 3), 9); return [x, z, Math.max(0, e - 0.34) * (4.6 + 3 * r(6)) * (0.5 + 0.9 * Math.sin((x * 0.23 + z * 0.19 + b.i)) ** 2)]; };
        for (let q = 0; q < k; q++) { const [x0, z0, h0] = at(q), [x1, z1, h1] = at(q + 1); if (h0 + h1 > 0.1) front.wall(x0, z0, x1, z1, y + top, y + top + h0, y + top + h1, y, col, [r(5), 99, b.d, 0]); if (h0 > 1.4 && hash(q, b.i) < 0.5) bar(plain, [x0, y + top + h0 - 0.1, z0], [x0 + (hash(q, 31) - 0.5) * 0.5, y + top + h0 + 0.7, z0 + (hash(q, 32) - 0.5) * 0.5], 0.035, rgb(0x9a6a55)); }
      }
    }
    const ax = p[le * 2], az = p[le * 2 + 1], j = (le + 1) % n, ex = (p[j * 2] - ax) / long, ez = (p[j * 2 + 1] - az) / long, nx = ez, nz = -ex, turn = Math.atan2(nx, nz);
    if (pitch) { // a hipped roof on the long axis
      const c = TILE[Math.floor(r(7) * TILE.length)]; let lo = Infinity, hi = -Infinity, v0 = Infinity, v1 = -Infinity; for (let i = 0; i < n; i++) { const u = p[i * 2] * ex + p[i * 2 + 1] * ez, v = p[i * 2] * nx + p[i * 2 + 1] * nz; lo = Math.min(lo, u); hi = Math.max(hi, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
      const half = (v1 - v0) / 2, vm = (v0 + v1) / 2, in_ = Math.min(half * 0.8, (hi - lo) / 2), up = Math.min(2.6, half * 0.62), ridge = (x, z) => { const u = Math.min(hi - in_, Math.max(lo + in_, x * ex + z * ez)); return [u * ex + vm * nx, y + top + up, u * ez + vm * nz]; };
      for (let i = 0; i < n; i++) { const k = (i + 1) % n, a = [p[i * 2], y + top, p[i * 2 + 1]], d = [p[k * 2], y + top, p[k * 2 + 1]], l = Math.hypot(d[0] - a[0], d[2] - a[2]), ox = (d[2] - a[2]) / l * 0.3, oz = -(d[0] - a[0]) / l * 0.3; for (const v of [a, d]) { v[0] += ox; v[2] += oz; v[1] -= 0.12; } plain.quad(d, a, ridge(a[0], a[2]), ridge(d[0], d[2]), shade(c, 0.94 + hash(i, b.i) * 0.12)); }
    } else {
      plate(plain, p, y + top, broken ? CONC : ROOF);
      if (!broken && Math.abs(n) && long > 6) {
        const put = (u, v, w, h, d, c) => { const q = new Mesher(); block(q, 0, h / 2, 0, w, h, d, c, 'd'); into(plain, q, [b.x + ex * u + nx * v, y + top, b.z + ez * u + nz * v, turn]); };
        if (r(8) < 0.7) put((r(9) - 0.5) * 2, (r(10) - 0.5) * 2, 2.1, 2.3, 2.5, shade(col, 0.95));
        if (b.d !== 2 && r(11) < 0.5) { const q = new Mesher(); loft(q, [[0, 2.4, 0, 0.01, 0.01], [0, 2.3, 0, 0.72, 0.72], [0, 0.9, 0, 0.72, 0.72], [0, 0.9, 0, 0.01, 0.01]], rgb(r(12) < 0.5 ? 0x8fb7c9 : 0xd8a99a), 9, 'y'); for (const [u, v] of [[0.45, 0.45], [-0.45, 0.45], [0.45, -0.45], [-0.45, -0.45]]) block(q, u, 0.45, v, 0.08, 0.9, 0.08, IRON, 'td'); into(plain, q, [b.x + ex * 1.6, y + top, b.z + ez * 1.6]); }
        if (r(13) < 0.6) for (let k = 0; k < 2; k++) bar(plain, [b.x + k * 0.9, y + top, b.z + 0.6], [b.x + k * 0.9 + 0.1, y + top + 2.2 + r(14 + k) * 1.6, b.z + 0.6], 0.035, IRON);
      }
    }
    // What people hang on a wall.
    const spots = Math.floor(long / bay), fl = Math.floor(top / floorH), face = (u, h, out) => [ax + ex * u + nx * out, y + h, az + ez * u + nz * out];
    if (!lite || b.i % 2) {
      if (b.d === 0) for (let k = 0; k < spots * fl * 0.3 && k < 10; k++) { const u = (Math.floor(hash(k, b.i + 50) * spots) + 0.5) * long / spots, h = (1 + Math.floor(hash(k, b.i + 51) * (fl - 1))) * floorH, q = new Mesher(); if (fl < 2) break; if (hash(k, b.i + 52) < 0.62) { block(q, 0, 0, 0.2, 0.74, 0.5, 0.4, rgb(0xe4e0d8), ''); block(q, 0, 0, 0.41, 0.4, 0.4, 0.02, rgb(0x9fa4a6)); into(plain, q, [...face(u, h + 0.55, 0.02), turn]); } else { block(q, 0, 0, 0.45, 2.3, 0.05, 0.9, IRON); for (const s of [-1, 1]) block(q, s * 1.13, 0.4, 0.45, 0.04, 0.8, 0.9, IRON); block(q, 0, 0.4, 0.9, 2.3, 0.8, 0.03, rgb(0xb7cfc6)); into(plain, q, [...face(u, h + 0.2, 0), turn]); } }
      if (b.d === 2) for (let f = 1; f < fl; f++) for (let k = 0; k < spots; k++) if (hash(k * 7 + f, b.i + 60) < 0.42) { const q = new Mesher(); block(q, 0, 0.06, 0.42, 1.7, 0.12, 0.84, rgb(0xe9e2d4)); block(q, 0, 0.56, 0.82, 1.7, 0.05, 0.05, IRON); for (let s = -4; s <= 4; s++) block(q, s * 0.2, 0.32, 0.82, 0.025, 0.46, 0.025, IRON, 'td'); for (const s of [-0.84, 0.84]) block(q, s, 0.34, 0.42, 0.03, 0.46, 0.8, shade(IRON, 1.2)); into(plain, q, [...face((k + 0.5) * long / spots, f * floorH + 0.1, 0), turn]); }
      if (b.d === 0 && r(20) < 0.34 && fl > 2) { const q = new Mesher(), h = 2.2 + r(21) * 2.6; block(q, 0, 0, 0.9, 0.16, h, 1.15, rgb([0xf2b8bf, 0xbfe0d2, 0xf4e2a6, 0xb9cfea, 0xe6e1f0][Math.floor(r(22) * 5)])); bar(q, [0, h / 2 - 0.3, 0], [0, h / 2 - 0.3, 0.4], 0.06, IRON); bar(q, [0, 0.4 - h / 2, 0], [0, 0.4 - h / 2, 0.4], 0.06, IRON); into(plain, q, [...face(long * (0.2 + 0.6 * r(23)), 4 + h / 2 + r(24) * 3, 0), turn]); } // signs with nothing written on them
      if ((b.d === 0 || b.d === 1) && r(25) < 0.3 && fl > 1) { const h = (1 + Math.floor(r(26) * (fl - 1))) * floorH + 2.5, a = face(long * 0.15, h, 0.75), c = face(long * 0.85, h, 0.75); bar(plain, a, c, 0.025, IRON); for (const q of [a, c]) bar(plain, [q[0] - nx * 0.75, q[1], q[2] - nz * 0.75], q, 0.04, IRON); for (let u = long * 0.18; u < long * 0.8; u += 0.9) { const w = 0.5 + hash(Math.floor(u * 9), b.i) * 0.32, d = 0.6 + hash(Math.floor(u * 7), b.i + 1) * 0.5, A = face(u, h, 0.76), B = face(u + w, h, 0.76); sheet(cloth, [A[0], h + y - d, A[2]], [B[0], h + y - d, B[2]], [B[0], B[1], B[2]], [A[0], A[1], A[2]], rgb([0xf4f0e6, 0xefb3b0, 0xa9cfe2, 0xf3dc98, 0xb9dac1][Math.floor(hash(Math.floor(u * 5), b.i + 2) * 5)])); } }
    }
    if (broken) for (let k = 0; k < (lite ? 4 : 9); k++) { const u = hash(k, b.i + 70) * long, o = 0.4 + hash(k, b.i + 71) * 2.2, s = 0.2 + hash(k, b.i + 72) * 0.75, q = new Mesher(), at = face(u, 0, o); block(q, 0, 0, 0, s * 1.5, s, s * 1.1, shade(k % 3 ? CONC : col, 0.9)); into(plain, q, [at[0], ground(at[0], at[2]) + s * 0.24, at[2], k * 1.3]); }
  }
  // Cloth hangs from its top edge: uv.y = 0 there.
  for (let i = 1; i < cloth.t.length; i += 2) cloth.t[i] = 1 - cloth.t[i]; for (let i = 0; i < cloth.t.length; i += 2) cloth.t[i] += Math.floor(i / 8) * 0.7;
  return { parts, cloth };
}

// The flyover, the sea wall, rails, lamps, doors, cars nobody came back for.
export function furnish(city, field) {
  const m = new Mesher(), glow = new Mesher(), glows = [], { z0, z1, top, fill = city.fill } = { ...DECK, fill: city.fill }, C = rgb(0xc9c1ba), W = rgb(0xe9e4da), RED = rgb(0xd98078), DARK = rgb(0x8b8688);
  for (let z = z0; z < z1 - 0.01; z += 2) { // deck in short lengths; the last one is torn
    const e = Math.min(z1, z + 2), a = deckHalf(z), b = deckHalf(e), ya = deckTop(z), yb = deckTop(e), D = 1.1, torn = (x) => (e >= z1 ? z1 + 0.5 + hash(Math.round(x * 2), 41) * 1.5 - 0.6 : e);
    const n = e >= z1 ? 9 : 1; for (let k = 0; k < n; k++) { const x0 = -1 + 2 * k / n, x1 = -1 + 2 * (k + 1) / n, E0 = torn(x0 * 7), E1 = torn(x1 * 7); m.quad([x0 * b, yb, E0], [x1 * b, yb, E1], [x1 * a, ya, z], [x0 * a, ya, z], rgb(0xb9afb4)); m.quad([x0 * a, ya - D, z], [x1 * a, ya - D, z], [x1 * b, yb - D, E1 - 0.3], [x0 * b, yb - D, E0 - 0.3], DARK); if (n > 1) { m.quad([x0 * b, yb - D, E0 - 0.3], [x1 * b, yb - D, E1 - 0.3], [x1 * b, yb, E1], [x0 * b, yb, E0], C); for (let q = 0; q < 2; q++) bar(m, [x0 * b + 0.3 + q * 0.6, yb - 0.3 - q * 0.35, E0 - 0.2], [x0 * b + 0.2 + q * 0.7, yb - 0.5 - hash(k, q) * 0.5, E0 + 0.9 + hash(k, q + 5) * 0.9], 0.045, rgb(0xa8705a)); } }
    for (const s of [1, -1]) { const A = [s * a, ya, z], B = [s * b, yb, e], low = z < fill ? [ground(s * a, z) - 0.5, ground(s * b, e) - 0.5] : [ya - D, yb - D], q = [[A[0], low[0], z], [B[0], low[1], e], [B[0], yb + 0.28, e], [A[0], ya + 0.28, z]]; m.quad(...(s > 0 ? q.reverse() : q), C); bar(m, [s * (a - 0.06), ya + 0.95, z], [s * (b - 0.06), yb + 0.95, e], 0.07, W); bar(m, [s * (a - 0.06), ya + 0.6, z], [s * (b - 0.06), yb + 0.6, e], 0.05, W); bar(m, [s * (a - 0.06), ya + 0.2, z], [s * (a - 0.06), ya + 0.98, z], 0.07, W); m.quad([s * a - 0.12, ya + 0.285, z], [s * b - 0.12, yb + 0.285, e], [s * b + 0.12, yb + 0.285, e], [s * a + 0.12, ya + 0.285, z], shade(C, 1.06)); }
    if (z > z0 + 4) for (const x of [-0.07]) m.quad([x, yb + 0.012, z + 1.2], [x + 0.14, yb + 0.012, z + 1.2], [x + 0.14, ya + 0.012, z], [x, ya + 0.012, z], W);
  }
  for (let z = z1 - 5; z > fill + 8; z -= 17) { for (const x of [-3.1, 3.1]) { const g = ground(x, z) - 0.4, t = deckTop(z) - 1.1; block(m, x, (g + t) / 2, z, 1.25, t - g, 1.25, C, 'td'); } block(m, 0, deckTop(z) - 1.45, z, 9, 0.75, 1.5, C); }
  { const M = (x, z, w, d) => m.quad([x - w / 2, top + 0.014, z + d / 2], [x + w / 2, top + 0.014, z + d / 2], [x + w / 2, top + 0.014, z - d / 2], [x - w / 2, top + 0.014, z - d / 2], rgb(0xf6efe6)), box = (x, z) => { for (const s of [1, -1]) { M(x + s * 0.3, z, 0.04, 0.64); M(x, z + s * 0.3, 0.64, 0.04); } }; [0, 1, [2], 3, [4], 5, 6].forEach((r, i) => { const z = -98.4 - i * 0.62; (Array.isArray(r) ? [-0.31, 0.31] : [0]).forEach((o) => box(-4.3 + o, z)); }); } // hopscotch, in chalk
  // Somebody has put a row of barriers at the end.
  for (let x = -6.3; x < 6.4; x += 1.8) { block(m, x, top + 0.33, z1 - 0.7, 1.65, 0.66, 0.42, Math.round((x + 6.3) / 1.8) % 2 ? W : RED, 'd'); block(m, x, top + 0.7, z1 - 0.7, 1.65, 0.1, 0.24, W, 'd'); }

  const [ex, ez] = LAND.edge, run = (x0, zA, x1, zB) => { const l = Math.hypot(x1 - x0, zB - zA), n = Math.round(l / 6); for (let i = 0; i < n; i++) { const a = [lerp(x0, x1, i / n), 0, lerp(zA, zB, i / n)], b = [lerp(x0, x1, (i + 1) / n), 0, lerp(zA, zB, (i + 1) / n)]; a[1] = ground(a[0], a[2]) + 0.4; b[1] = ground(b[0], b[2]) + 0.4; if (hash(i, Math.round(x0 + zA)) > 0.14) bar(m, a, b, 0.8, C); } };
  run(-ex - 0.5, ez + 0.5, ex + 0.5, ez + 0.5); run(ex + 0.5, ez, ex + 0.5, -ez); run(-ex - 0.5, -ez, -ex - 0.5, ez); run(ex, -ez - 0.5, -ex, -ez - 0.5);

  // Street lamps. They are on. It is morning.
  const lamp = (x, z, t, h = 6.4, y = ground(x, z)) => { const s = Math.sin(t), c = Math.cos(t), e = [x + s * 1.7, y + h, z + c * 1.7]; bar(m, [x, y - 0.3, z], [x, y + h - 0.5, z], 0.14, rgb(0x93aaa6)); bar(m, [x, y + h - 0.55, z], [e[0], e[1] + 0.06, e[2]], 0.09, rgb(0x93aaa6)); block(m, e[0], e[1] + 0.1, e[2], 0.5, 0.14, 0.5, rgb(0x93aaa6)); block(glow, e[0], e[1], e[2], 0.4, 0.1, 0.4, [1.5, 1.05, 0.62], ''); glows.push([e[0], e[1] - 0.1, e[2], 2.6, 0.5, 0.32, 0.16, 0]); };
  for (let z = -288; z < 320; z += 32) for (const s of [1, -1]) if (Math.abs(z) > 14 && !city.covered?.(s * 12.6, z + s * 8)) lamp(s * 12.6, z + s * 8, -s * Math.PI / 2);
  for (let x = -288; x < 320; x += 36) if (Math.abs(x) > 22) lamp(x, 9.2, Math.PI);
  for (let x = -300; x < 320; x += 50) lamp(x, 329.4, Math.PI, 5);
  for (const z of [-116, -97]) lamp(-6.6, z, Math.PI / 2, 4.4, top);

  // Signals at the crossing: green for whoever comes.
  const green = new Mesher(); for (const [x, z, t] of [[12.3, -9.6, 0], [-12.3, 9.6, Math.PI], [12.3, 9.8, Math.PI / 2], [-12.3, -9.8, -Math.PI / 2]]) { const q = new Mesher(), g = new Mesher(), y = ground(x, z); bar(q, [0, -0.3, 0], [0, 3.6, 0], 0.13, IRON); block(q, 0, 3.6, 0, 0.36, 1.05, 0.3, rgb(0x5b5f66)); [[0.33, [0.5, 0.16, 0.14]], [0, [0.5, 0.36, 0.12]]].forEach(([h, c]) => block(q, 0, 3.6 + h, 0.16, 0.22, 0.22, 0.03, c)); block(g, 0, 3.27, 0.165, 0.24, 0.24, 0.03, [0.25, 1.5, 0.85]); into(m, q, [x, y, z, t]); into(green, g, [x, y, z, t]); }

  // The two doors. Too tall, and nothing behind them.
  for (const [x, z, t] of DOORS) { const q = new Mesher(), T = rgb(0xa8d0c4), y = ground(x, z), { w, h } = DOOR; for (const s of [1, -1]) block(q, s * (w / 2 + 0.13), h / 2 - 0.1, 0, 0.24, h + 0.2, 0.26, T, 'd'); block(q, 0, h + 0.1, 0, w + 0.5, 0.24, 0.28, T); const l = new Mesher(); block(l, w / 2, h / 2, 0, w, h - 0.06, 0.06, shade(T, 0.92)); for (const [a, b] of [[0.27, 0.34], [0.73, 0.34]]) for (const o of [0.035, -0.035]) block(l, w * 0.5, h * a, o, w * 0.66, h * b, 0.02, shade(T, 0.8)); block(l, w * 0.9, h * 0.48, 0.07, 0.07, 0.07, 0.1, rgb(0xe7c37a)); into(q, l, [-w / 2, 0, 0, 1.92]); into(m, q, [x, y, z, t]); glows.push([x, y + 1.7, z, 3.4, 0.36, 0.3, 0.2, 0]); }

  // Cars, rounded off by salt.
  let parked = 0; for (let i = 0; i < 240 && parked < 30; i++) { const s = city.segs[Math.floor(hash(i, 90) * city.segs.length)], L = Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]); if (L < 12 || s.w < 6.4) continue; const dx = (s.b[0] - s.a[0]) / L, dz = (s.b[1] - s.a[1]) / L, u = L * (0.25 + 0.5 * hash(i, 91)), side = hash(i, 92) < 0.5 ? 1 : -1, off = s.w / 2 + 0.75, x = s.a[0] + dx * u - dz * off * side, z = s.a[1] + dz * u + dx * off * side; if (city.street(x, z) < 0.5 || field.at(field.wall, x, z) < 1.7 || Math.abs(x) > 300 || (Math.abs(x) < 20 && Math.abs(z) < 20)) continue; if (Object.values(city.sites).some((q) => Math.hypot(q[1] - x, q[2] - z) < 14)) continue; const t = Math.atan2(dx, dz) + (hash(i, 93) - 0.5) * 0.24; into(m, car(i), [x, ground(x, z) - 0.06, z, t]); city.box(['', x, z, t], 0, 0, 1.6, 3.9); parked++; }
  const y = ground(BOOTH[0], BOOTH[1]); return { m, glow, green, glows, booth: [BOOTH[0], y, BOOTH[1], BOOTH[2]], parked };
}
function car(i) {
  const m = new Mesher(), c = rgb([0xbfe0d6, 0xf0c0bd, 0xf3e3ac, 0xbcd0ea, 0xefe8dc, 0xd8c6e2][i % 6]), k = (r, o = 1) => r.map(([x, y, z, a, b]) => [x, y, z, a * o, b * o]);
  loft(m, k([[0, 0.62, 1.96, 0.01, 0.01], [0, 0.6, 1.93, 0.56, 0.2], [0, 0.62, 1.5, 0.76, 0.31], [0, 0.64, 0, 0.8, 0.35], [0, 0.65, -1.4, 0.77, 0.32], [0, 0.64, -1.86, 0.6, 0.24], [0, 0.64, -1.92, 0.01, 0.01]]), c, 12);
  loft(m, k([[0, 1.0, 0.95, 0.01, 0.01], [0, 1.03, 0.85, 0.52, 0.12], [0, 1.15, 0.35, 0.63, 0.31], [0, 1.17, -0.65, 0.64, 0.32], [0, 1.03, -1.25, 0.56, 0.15], [0, 0.98, -1.36, 0.01, 0.01]]), rgb(0x8ea6b0), 12);
  block(m, 0, 1.47, -0.17, 0.92, 0.05, 1.15, c); for (const z of [1.15, -1.15]) for (const x of [0.68, -0.68]) { const w = new Mesher(); loft(w, [[0, 0, -0.1, 0.01, 0.01], [0, 0, -0.1, 0.3, 0.3], [0, 0, 0.1, 0.3, 0.3], [0, 0, 0.1, 0.01, 0.01]], rgb(0x6a6668), 12); into(m, w, [x, 0.3 - hash(i, 95 + z) * 0.07, z, Math.PI / 2]); } return m;
}

export function makeLand() {
  const X = [], Z = []; for (let x = -1100; x < -420; x += 68) X.push(x); for (let x = -420; x <= 420; x += 7) X.push(x); for (let x = 488; x <= 1100; x += 68) X.push(x);
  for (let z = -1100; z < -440; z += 44) Z.push(z); for (let z = -440; z < 333; z += 7) Z.push(z); Z.push(334, 335, 336, 337, 338, 339, 345, 400, 1100);
  const p = [], n = [], i = []; for (const z of Z) for (const x of X) { const far = Math.max(0, -z - 430) / 200, hill = (a, b) => ground(a, b) + Math.min(1, far) * (14 * Math.sin(a / 120 + 1) + 9 * Math.sin(a / 47) + 6 * Math.sin(b / 33)) * 0.8; p.push(x, hill(x, z), z); const dx = ground(x + 0.5, z) - ground(x - 0.5, z), dz = ground(x, z + 0.5) - ground(x, z - 0.5), l = Math.hypot(dx, 1, dz); n.push(-dx / l, 1 / l, -dz / l); }
  const W = X.length; for (let b = 0; b < Z.length - 1; b++) for (let a = 0; a < W - 1; a++) { const q = b * W + a; i.push(q, q + W, q + 1, q + 1, q + W, q + W + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setIndex(i); g.computeBoundingSphere(); return g;
}
export { turned, CONC, IRON, PASTEL };
