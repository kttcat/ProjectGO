// Life on squares, promenades and wide footways: news stands, parasol
// tables, flags on the lamp posts, notice boards, bollards along the road,
// and a timber-and-steel frame round any low free-standing photo wall.
//
// Everything is placed by rule from the kerb / planting / sea distance
// fields and baked, colours and all, into the tile's one static mesh, so
// a furnished square costs no extra draw call. Generic props with no
// names on them; not a survey of what stands there.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rawGround, rawSolid, rawShade, rawDeck, sceneOf } from './tile-ground.js';

const H = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };
const VIVID = [0xd8231a, 0xf0a81c, 0x1668b8, 0x1d8f4e, 0xe85a1e, 0xf2ead6]; // what the eye should find first in a pale street

function maker() { // parts in a local frame, then set down at (x, y, z, yaw)
  const parts = []; let L = [];
  const put = (g, c) => { g = g.index ? g.toNonIndexed() : g; g.deleteAttribute('uv'); const n = g.attributes.position.count, a = new Float32Array(n * 3), k = new THREE.Color(c); for (let i = 0; i < n; i++) k.toArray(a, i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); L.push(g); return g; };
  return { put,
    box: (w, h, d, x, y, z, c, rx = 0) => put(new THREE.BoxGeometry(w, h, d).rotateX(rx).translate(x, y, z), c),
    tube: (a, b, h, x, y, z, c, n = 6, open = false) => put(new THREE.CylinderGeometry(a, b, h, n, 1, open).translate(x, y, z), c),
    set: (x, y, z, yaw) => { const s = sceneOf(x, y, z); for (const g of L) parts.push(g.rotateY(yaw).translate(...s)); L = []; },
    done: () => parts };
}
function newsStand(m, seed) { // 2.3 x 1.3 m: shutters up, magazines down the front
  const C = [0x1f5b3a, 0x274a6b, 0x7a2a20][Math.floor(seed * 3)];
  m.box(2.3, 0.78, 0.9, 0, 0.39, 0.05, C); m.box(2.36, 0.05, 1.0, 0, 0.80, 0.08, 0xb9bcba); m.box(2.3, 1.5, 0.06, 0, 1.55, -0.38, C); for (const s of [-1, 1]) m.box(0.06, 1.5, 0.84, s * 1.12, 1.55, 0.02, C); m.box(2.5, 0.10, 1.3, 0, 2.34, 0.1, 0xd9d8d0);
  for (let i = 0; i < 10; i++) m.box(0.251, 0.02, 0.75, -1.13 + i * 0.251, 2.20, 0.98, i % 2 ? 0xe9e4d6 : VIVID[Math.floor(seed * 7) % 5], 0.30); // awning
  for (let r = 0; r < 4; r++) for (let i = 0; i < 9; i++) { const h = H(i + seed * 90, r), y = 0.17 + r * 0.17; m.box(0.20, 0.145, 0.012, -0.94 + i * 0.235, y, 0.512, [0xe8e2d2, 0xcf2a20, 0x2468a6, 0xf0c02c, 0x1a1a1c, 0xdb6f9a, 0x2f8f5c][Math.floor(h * 7)], -0.06); }
  for (let i = 0; i < 9; i++) m.box(0.2, 0.05 + 0.10 * H(i, seed), 0.34, -0.94 + i * 0.235, 0.86, 0.1 + 0.15 * H(i, 3), [0xe9e6dc, 0xd7d2c4, 0xf0c02c, 0xcf2a20][Math.floor(H(i * 3, seed) * 4)]);
  for (let r = 0; r < 3; r++) for (let i = 0; i < 8; i++) m.box(0.22, 0.26, 0.02, -0.9 + i * 0.257, 1.22 + r * 0.32, -0.33, VIVID[Math.floor(H(i, r + seed * 30) * 6)]);
}
function cafeSet(m, seed) { // a parasol, a round table, three or four chairs
  const C = VIVID[Math.floor(seed * 4.99)], n = seed > 0.5 ? 4 : 3, r = 1.45;
  m.tube(0.022, 0.022, 2.35, 0, 1.17, 0, 0xc9c8c2, 5, true); m.tube(0.24, 0.27, 0.10, 0, 0.05, 0, 0x55585a, 10);
  for (let i = 0; i < 8; i++) { const a = i / 8 * 6.2832, b = (i + 1) / 8 * 6.2832, P = [0, 2.62, 0, Math.sin(a) * r, 2.18, Math.cos(a) * r, Math.sin(b) * r, 2.18, Math.cos(b) * r], V = [Math.sin(a) * r, 2.18, Math.cos(a) * r, Math.sin(a) * r, 2.02, Math.cos(a) * r, Math.sin(b) * r, 2.18, Math.cos(b) * r, Math.sin(b) * r, 2.18, Math.cos(b) * r, Math.sin(a) * r, 2.02, Math.cos(a) * r, Math.sin(b) * r, 2.02, Math.cos(b) * r];
    for (const q of [P, V]) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(q, 3)); g.computeVertexNormals(); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(q.length / 3 * 2), 2)); m.put(g, i % 2 ? 0xf0ece0 : C); } }
  m.tube(0.36, 0.36, 0.03, 0, 0.73, 0, 0xd8d6ce, 14); m.tube(0.03, 0.05, 0.7, 0, 0.37, 0, 0x6a6d6f, 5, true);
  for (let i = 0; i < n; i++) { const a = i / n * 6.2832 + seed * 5, s = Math.sin(a), c = Math.cos(a), x = s * 0.82, z = c * 0.82, K = 0x3a4a46; const at = (w, h, d, u, y) => m.put(new THREE.BoxGeometry(w, h, d).translate(0, 0, u).rotateY(a).translate(x, y, z), K); at(0.42, 0.035, 0.42, 0, 0.45); at(0.42, 0.34, 0.03, 0.2, 0.74); for (const t of [-1, 1]) for (const u of [-0.18, 0.18]) m.put(new THREE.BoxGeometry(0.025, 0.45, 0.025).translate(t * 0.18, 0, u).rotateY(a).translate(x, 0.22, z), 0x8d9092); }
  m.tube(0.035, 0.03, 0.10, 0.12, 0.79, 0.08, 0xefece4, 6); m.tube(0.03, 0.03, 0.15, -0.14, 0.82, 0.05, VIVID[Math.floor(seed * 17) % 5], 6);
}
function noticeBoard(m, seed) { // a lit panel on two legs, one composition each side
  const A = VIVID[Math.floor(seed * 5)], B = VIVID[(Math.floor(seed * 5) + 2) % 6];
  m.box(1.16, 1.9, 0.14, 0, 1.45, 0, 0x2b2e30); for (const s of [-1, 1]) { m.box(0.08, 0.6, 0.1, s * 0.46, 0.28, 0, 0x2b2e30); const f = (w, h, x, y, c, e = 0) => m.box(w, h, 0.01, x, y, s * (0.073 + e), c); f(1.02, 1.74, 0, 1.45, 0xe9e5d8); f(1.02, 0.95, 0, 1.84, A, 0.002); f(0.46, 0.70, -0.14 * s, 1.72, B, 0.004); f(0.30, 0.30, 0.22 * s, 1.98, 0xf4efe2, 0.005); f(0.8, 0.07, 0, 1.22, 0x26282a, 0.002); for (let k = 0; k < 4; k++) f(0.8 - 0.16 * (k % 3), 0.03, -0.04, 1.08 - k * 0.08, 0x77797a, 0.002); }
}
function flags(m, seed) { // two banners on a 9 m lamp post, arm side left clear
  const C = VIVID[Math.floor(seed * 4.99)], D = VIVID[(Math.floor(seed * 4.99) + 1) % 5];
  for (const s of [-1, 1]) { const c = s > 0 ? C : D; for (const y of [5.9, 3.75]) m.box(0.78, 0.035, 0.035, s * 0.46, y, 0, 0x8b9094); m.box(0.66, 2.08, 0.018, s * 0.50, 4.83, 0, c); m.box(0.66, 0.26, 0.022, s * 0.50, 4.10, 0, 0xf1ecdd); m.box(0.30, 0.30, 0.022, s * 0.50, 5.25, 0, 0xf1ecdd); m.box(0.12, 0.62, 0.022, s * 0.50, 4.62, 0, 0xf1ecdd); }
}

// rect: tile in raw coordinates; lamps: posts already placed there; keep:
// [x, z, r] circles to leave empty; focus: [x, z, r] places people are sent
// to (start, check-in points), furnished more densely than the rest; walls: wall planes of the tile.
// Returns { mesh parts, obstacles, boards (fascia signs to hang) }.
export function buildSquares(rect, { lamps = [], keep = [], focus = [], walls = [], blocked = () => false }) {
  const m = maker(), ob = [], boards = [], used = [], stats = { stands: 0, tables: 0, notices: 0, flags: 0, bollards: 0, frames: 0 };
  const road = (x, z) => rawShade(x, z, 0), open = (x, z, r) => { if (rawDeck(x, z) !== null || rawShade(x, z, 3) > -3.2 || rawShade(x, z, 1) > -0.3) return false; for (let k = 0; k < 8; k++) { const px = x + Math.cos(k * 0.785) * r, pz = z + Math.sin(k * 0.785) * r; if (rawSolid(px, pz)) return false; } return !rawSolid(x, z) && !blocked(x, z, r); };
  const free = (x, z, r) => keep.every((k) => Math.hypot(x - k[0], z - k[1]) > k[2] + r) && used.every((k) => Math.hypot(x - k[0], z - k[1]) > k[2] + r) && open(x, z, r) && Math.abs(rawGround(x + r, z) - rawGround(x - r, z)) < 0.25 && Math.abs(rawGround(x, z + r) - rawGround(x, z - r)) < 0.25;
  const inR = (x, z) => x >= rect[0] + 2 && x < rect[2] - 2 && z >= rect[1] + 2 && z < rect[3] - 2;
  const G = 7;
  for (let j = Math.ceil(rect[1] / G); j * G < rect[3]; j++) for (let i = Math.ceil(rect[0] / G); i * G < rect[2]; i++) {
    const x = i * G + 4 * (H(i, j) - 0.5), z = j * G + 4 * (H(j, i + 9) - 0.5), s = road(x, z), h = H(i * 2.3, j * 1.7); if (!inR(x, z) || s > -2.6) continue;
    const y = rawGround(x, z), yaw = Math.round(H(i + 5, j) * 4) * Math.PI / 2 + (H(j, i) - 0.5) * 0.3, zone = H(Math.floor(i / 3) + 2, Math.floor(j / 3) * 3); // a square has café corners and clear corners
    const near = focus.some((k) => Math.hypot(x - k[0], z - k[1]) < k[2]), T = near ? [0.78, 0.62, 0.90, 0.62, 0.78] : [0.40, 0.86, 0.94, 0.86, 0.92];
    if (s < -5.5 && zone < T[0] && h < T[1]) { if (!free(x, z, 2.1)) continue; cafeSet(m, H(i, j * 3)); m.set(x, y, z, yaw); used.push([x, z, 1.9]); ob.push([x, z, 0.45]); stats.tables++; }
    else if (s < -3.4 && h > T[2]) { if (!free(x, z, 1.9)) continue; newsStand(m, H(j, i * 3)); m.set(x, y, z, yaw); used.push([x, z, 2.6]); const ux = Math.cos(yaw), uz = -Math.sin(yaw); for (const d of [-0.8, 0, 0.8]) ob.push([x + ux * d, z + uz * d, 0.62]); boards.push({ x: x + Math.sin(yaw) * 0.52, y: y + 2.38, z: z + Math.cos(yaw) * 0.52, yaw, w: 2.3, sy: 0.42, seed: H(x, z) }); stats.stands++; }
    else if (h > T[3] && h < T[4]) { if (!free(x, z, 1.2)) continue; noticeBoard(m, H(i * 5, j)); m.set(x, y, z, yaw); used.push([x, z, 1.4]); ob.push([x, z, 0.45]); stats.notices++; }
  }
  for (const t of lamps) if (H(t.x, t.z * 2) < 0.62 && inR(t.x, t.z)) { flags(m, H(Math.floor(t.x / 60), Math.floor(t.z / 60))); m.set(t.x, t.y, t.z, t.yaw); stats.flags++; }
  // Bollards where a square meets the road: every 1.7 m along the kerb.
  for (let z = rect[1] + 1; z < rect[3]; z += 1.2) for (let x = rect[0] + 1; x < rect[2]; x += 1.2) {
    const s = road(x, z); if (s > -0.5 || s < -1.3) continue; const a = road(x + 2, z) - road(x - 2, z), b = road(x, z + 2) - road(x, z - 2), l = Math.hypot(a, b); if (l < 1) continue;
    const nx = a / l, nz = b / l; if (road(x - nx * 9, z - nz * 9) > -8 || rawShade(x - nx * 9, z - nz * 9, 1) > -1) continue; // only in front of open ground
    const px = x + nx * (-0.62 - s), pz = z + nz * (-0.62 - s); if (!inR(px, pz) || rawSolid(px, pz) || blocked(px, pz, 0.3) || used.some((k) => k[3] && Math.hypot(px - k[0], pz - k[1]) < 1.65)) continue;
    m.tube(0.065, 0.075, 0.86, 0, 0.43, 0, 0x2c3134, 7, true); m.tube(0.02, 0.07, 0.05, 0, 0.885, 0, 0x2c3134, 7); m.tube(0.069, 0.069, 0.10, 0, 0.72, 0, 0xe9b81e, 7, true); m.set(px, rawGround(px, pz), pz, 0); used.push([px, pz, 0.1, 1]); ob.push([px, pz, 0.11]); stats.bollards++;
  }
  // Low photo walls standing by themselves on a square: posts, a capping
  // rail, a plinth and a row of hooded lamps, so the print reads as a board.
  const seen = [];
  for (const w of walls) {
    const L = w.a1 - w.a0, d = (w.d0 + w.d1) / 2, mid = (w.a0 + w.a1) / 2, tx = w.nz, tz = -w.nx, cx = w.nx * d + tx * mid, cz = w.nz * d + tz * mid;
    if (w.top < 2.6 || w.top > 9 || L < 5 || !inR(cx, cz) || road(cx, cz) > -4.5 || rawShade(cx, cz, 3) > -3 || rawShade(cx, cz, 1) > -1.5) continue;
    const q = [1, -1].find((e) => !rawSolid(cx + w.nx * e * 1.6, cz + w.nz * e * 1.6) && !rawSolid(cx + w.nx * e * 3, cz + w.nz * e * 3)); if (!q || seen.some((k) => Math.hypot(k[0] - cx, k[1] - cz) < 2 && Math.abs(k[2] * w.nx + k[3] * w.nz) > 0.9)) continue; seen.push([cx, cz, w.nx, w.nz]);
    const D = q > 0 ? w.d1 : w.d0, yaw = Math.atan2(w.nx * q, w.nz * q), x = w.nx * (D + 0.05 * q) + tx * mid, z = w.nz * (D + 0.05 * q) + tz * mid, y = rawGround(x + w.nx * q, z + w.nz * q), top = w.top, n = Math.max(2, Math.round(L / 3.4)), K = 0x33373a;
    m.box(L + 0.3, 0.22, 0.26, 0, top + 0.05, 0.02, K); m.box(L + 0.2, 0.42, 0.18, 0, 0.21, 0.04, 0x77746d); m.box(L + 0.1, 0.07, 0.12, 0, 0.47, 0.06, K); m.box(L + 0.1, 0.10, 0.14, 0, top - 0.42, 0.06, 0xb9b6ac);
    for (let i = 0; i <= n; i++) { const u = (i / n - 0.5) * L; m.box(0.15, top, 0.18, u, top / 2, 0.06, K); if (i < n) { const v = u + L / n / 2; m.box(0.05, 0.05, 0.5, v, top + 0.20, 0.25, K); m.box(0.34, 0.09, 0.16, v, top + 0.16, 0.52, 0xd9d6cc); } }
    m.set(x, y, z, yaw); stats.frames++;
  }
  const parts = m.done(); return { geometry: parts.length ? mergeGeometries(parts) : null, ob, boards, stats };
}
