// 44-wfc: Wave Function Collapse ground decor (prototype, uyu 2026-12-18).
// Pure solver + instanced rendering. Decor only: never touches econ,
// island layout or save data. Deterministic from the world seed; on
// contradiction after bounded restarts it returns no decor (fallback),
// so a bad seed can never break the scene. Rollback: ?nowfc=1.
import { mulberry32 } from './00-util.js';
import { inDiamondClearing } from './62-diamond.js';

// Tiles: 0 grass tuft, 1 flower, 2 stone, 3 empty.
// Adjacency (symmetric): flowers cluster with flowers/grass, stones
// cluster with stones/grass, flower and stone never touch — that
// incompatibility is what makes propagation do real work.
export const WFC_TILES = ['grass', 'flower', 'stone', 'empty'];
const WEIGHTS = [5, 2.2, 1.4, 6];
const ALLOWED = [
  [0, 1, 2, 3], // grass next to anything
  [0, 1, 3],    // flower: no stone
  [0, 2, 3],    // stone: no flower
  [0, 1, 2, 3], // empty next to anything
];

// Solve a cols x rows grid. cells: array of allowed-tile bitmasks
// (pre-constrained by caller, e.g. forced empty near the river).
// Returns tile index per cell, or null on contradiction.
export function solveWfc(cols, rows, masks, rand, maxRestarts = 24) {
  for (let attempt = 0; attempt < maxRestarts; attempt++) {
    const wave = masks.slice();
    const done = new Array(cols * rows).fill(-1);
    let ok = true;
    for (let step = 0; step < cols * rows && ok; step++) {
      // Pick the uncollapsed cell with lowest entropy (>1 options).
      let best = -1, bestCount = 99;
      for (let i = 0; i < wave.length; i++) {
        if (done[i] >= 0) continue;
        let c = 0; for (let t = 0; t < 4; t++) if (wave[i] & (1 << t)) c++;
        if (c === 0) { ok = false; break; }
        if (c < bestCount) { bestCount = c; best = i; if (c === 1) break; }
      }
      if (!ok || best < 0) break;
      // Weighted collapse.
      let total = 0;
      for (let t = 0; t < 4; t++) if (wave[best] & (1 << t)) total += WEIGHTS[t];
      let r = rand() * total, tile = 3;
      for (let t = 0; t < 4; t++) {
        if (!(wave[best] & (1 << t))) continue;
        r -= WEIGHTS[t]; if (r <= 0) { tile = t; break; }
      }
      done[best] = tile; wave[best] = 1 << tile;
      // Propagate to 4-neighbours (one ring is enough with these
      // rules: only flower/stone incompatibility constrains).
      const bx = best % cols, by = (best / cols) | 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = bx + dx, ny = by + dy;
        if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
        const ni = ny * cols + nx;
        if (done[ni] >= 0) {
          if (!ALLOWED[tile].includes(done[ni])) ok = false;
          continue;
        }
        let m = 0;
        for (const t of ALLOWED[tile]) m |= 1 << t;
        wave[ni] &= m;
        if (wave[ni] === 0) ok = false;
      }
    }
    if (ok) return done;
  }
  return null;
}

function riverDist(island, x, z) {
  if (!Array.isArray(island.river)) return Infinity;
  let d = Infinity;
  for (let i = 0; i + 1 < island.river.length; i++) {
    const a = island.river[i], b = island.river[i + 1];
    const dx = b.x - a.x, dz = b.z - a.z;
    const t = Math.min(1, Math.max(0, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz)));
    d = Math.min(d, Math.hypot(x - (a.x + dx * t), z - (a.z + dz * t)));
  }
  return d;
}

// Build instanced decor over the outer island ring (r 6..11.5, outside
// the village core). Cells near river/trees/bushes/approach are forced
// empty before solving. Returns { group, stats } — 3 draw calls max.
export function createWfcDecor({ THREE, paper, groundY, island, seed, diamond = false }) {
  const STEP = 1.15, EXT = 11.5;
  const cols = Math.floor((EXT * 2) / STEP) + 1;
  const masks = [], pts = [];
  const blockers = (island.trees || []).concat(island.bushes || []);
  for (let gy = 0; gy < cols; gy++) for (let gx = 0; gx < cols; gx++) {
    const x = -EXT + gx * STEP, z = -EXT + gy * STEP;
    const r = Math.hypot(x, z);
    let mask = 0b1111;
    if (r < 6 || r > 11.5 || riverDist(island, x, z) < 1.5
      || (diamond && inDiamondClearing(x, z)) // 62-diamond clearing
      || (Math.abs(x - 3.5) < 1.1 && z > 3) // shrine approach corridor
      || blockers.some((b) => Math.hypot(b.x - x, b.z - z) < 0.95)) mask = 0b1000;
    masks.push(mask); pts.push({ x, z });
  }
  const t0 = performance.now();
  const solved = solveWfc(cols, cols, masks, mulberry32((seed ^ 0x9e3779b9) >>> 0));
  const solveMs = performance.now() - t0;
  const group = new THREE.Group();
  const counts = [0, 0, 0, 0];
  if (!solved) return { group, stats: { solved: false, counts, solveMs } };
  for (const t of solved) counts[t]++;
  const rand = mulberry32((seed ^ 0x51ab) >>> 0);
  const geos = [
    new THREE.ConeGeometry(0.16, 0.34, 5),          // grass tuft
    new THREE.IcosahedronGeometry(0.09, 0),          // flower head
    new THREE.DodecahedronGeometry(0.2, 0),          // stone
  ];
  const mats = [paper(0x7fbf6a), paper(0xf6a8c1), paper(0xb8b2a4)];
  const lifts = [0.17, 0.24, 0.1];
  for (let t = 0; t < 3; t++) {
    if (!counts[t]) continue;
    const inst = new THREE.InstancedMesh(geos[t], mats[t], counts[t]);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
    let i = 0;
    solved.forEach((tile, idx) => {
      if (tile !== t) return;
      const p = pts[idx];
      const jx = p.x + (rand() - 0.5) * 0.5, jz = p.z + (rand() - 0.5) * 0.5;
      const s = 0.8 + rand() * 0.6;
      e.set(0, rand() * Math.PI * 2, 0); q.setFromEuler(e);
      m.compose(new THREE.Vector3(jx, groundY(jx, jz, lifts[t] * s), jz), q,
        new THREE.Vector3(s, s * (t === 2 ? 0.65 : 1), s));
      inst.setMatrixAt(i++, m);
    });
    inst.instanceMatrix.needsUpdate = true;
    group.add(inst);
  }
  return { group, stats: { solved: true, counts, solveMs } };
}
