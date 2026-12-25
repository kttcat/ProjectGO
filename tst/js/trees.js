// ============================================================
// Procedural street trees (default on, ?trees=0 rolls back).
//
// Placement is derived from data the demo already loads — no new
// asset files: a candidate cell is off-road (roads.json cover),
// off building walls (buildings-collision footprint), outside
// every ground-level AABB, and within one cell of a road cell
// (sidewalk edge). Deterministic hash spacing keeps the same
// trees on every reload. Two InstancedMeshes total (trunks +
// canopies), so the whole layer costs 2 draw calls (+shadow).
// Placement audit 2026-12-17: all 689 spots verified off road
// cells, off footprint wall cells, outside ground-level AABBs.
// Height gate 2026-12-25: relative to adjacent road surface
// (<= 2m above it), replacing the absolute gy > 4 gate that
// rejected all 689 candidates on the public page.
// Any failure just leaves the scene treeless.
// ============================================================
import * as THREE from 'three';

const SPACING = 11;      // min metres between trees
const MAX_TREES = 700;   // hard cap, deterministic order
const KEEP_PCT = 62;     // hash keep-rate among spaced candidates
const MAX_ABOVE_ROAD = 2; // max metres above the adjacent road surface

function hash2(x, z) {
  let h = Math.imul(x | 0, 374761393) + Math.imul(z | 0, 668265263);
  h = Math.imul(h ^ (h >> 13), 1274126177);
  return ((h ^ (h >> 16)) >>> 0) / 4294967296;
}

function bit(bits, i) { return (bits[i >> 3] >> (i & 7)) & 1; }

// roadGrid/footGrid: engine's decoded grids {cell,originX,originZ,nx,nz,cover|bits}
// camBoxes: Float32Array scene-coords AABBs, 6 numbers per box (may be null)
// heightFn(x,z): ground height sampler (terrainHeight)
export function buildStreetTrees(roadGrid, footGrid, camBoxes, heightFn) {
  const g = roadGrid;
  const spots = [];
  const taken = new Set();
  const cellKey = (x, z) => Math.floor(x / SPACING) + ':' + Math.floor(z / SPACING);

  const insideBox = (x, z) => {
    if (!camBoxes) return false;
    for (let i = 0; i + 5 < camBoxes.length; i += 6) {
      if (camBoxes[i + 1] > 20) continue; // tower stacked on podium, not ground
      if (x >= camBoxes[i] - 1 && x <= camBoxes[i + 3] + 1
        && z >= camBoxes[i + 2] - 1 && z <= camBoxes[i + 5] + 1) return true;
    }
    return false;
  };

  for (let iz = 1; iz < g.nz - 1; iz++) {
    for (let ix = 1; ix < g.nx - 1; ix++) {
      const i = iz * g.nx + ix;
      if (bit(g.cover, i)) continue;                       // on road
      const nearRoad = bit(g.cover, i - 1) || bit(g.cover, i + 1)
        || bit(g.cover, i - g.nx) || bit(g.cover, i + g.nx);
      if (!nearRoad) continue;                             // not sidewalk edge
      if (footGrid) {
        const fx = Math.floor(((g.originX + (ix + 0.5) * g.cell) - footGrid.originX) / footGrid.cell);
        const fz = Math.floor(((g.originZ + (iz + 0.5) * g.cell) - footGrid.originZ) / footGrid.cell);
        if (fx >= 0 && fz >= 0 && fx < footGrid.nx && fz < footGrid.nz
          && bit(footGrid.bits, fz * footGrid.nx + fx)) continue; // building wall
      }
      const x = g.originX + (ix + 0.5) * g.cell;
      const z = g.originZ + (iz + 0.5) * g.cell;
      const key = cellKey(x, z);
      if (taken.has(key)) continue;
      if (hash2(ix, iz) * 100 >= KEEP_PCT) continue;
      if (insideBox(x, z)) continue;
      taken.add(key);
      const r = hash2(ix * 3 + 1, iz * 5 + 2);
      const gy = heightFn(x, z);
      // heightGrid includes podium/roof tops: spots sampled there
      // floated canopies against walls (2026-12-22 phone shot).
      // Judge against the adjacent road surface, not an absolute
      // height: the old gy > 4 gate rejected every candidate once
      // the scene datum sat above 4m (public page trees = 0).
      // Sampling: the 4-neighbour road cells only (one 2m cell
      // away, the same cells that qualified the spot as sidewalk
      // edge); at least 1 finite road height is required, and a
      // spot with no finite sample is excluded (fallback: no
      // tree rather than an unverified one). The lowest sample
      // is the conservative reference — a spot more than
      // MAX_ABOVE_ROAD above it is on a podium/platform/roof,
      // not a sidewalk. Known distortion: on a slope the lowest
      // neighbour sits downhill, so a steep sidewalk can read
      // up to ~2m above it and be excluded; that errs toward
      // fewer trees, never toward roof trees. gy (terrainHeight)
      // and road heights share the scene datum in metres —
      // candidate diffs centre near 0 (measured 2026-12-25).
      const roadYs = [i - 1, i + 1, i - g.nx, i + g.nx]
        .filter((j) => bit(g.cover, j))
        .map((j) => g.heights[j])
        .filter(Number.isFinite);
      if (!roadYs.length) continue;
      if (gy - Math.min(...roadYs) > MAX_ABOVE_ROAD) continue;
      spots.push({ x, z, y: gy, s: 0.8 + r * 0.55, rot: r * Math.PI * 2, tone: hash2(ix + 7, iz + 13) });
    }
  }

  // cap by hash order, not scan order — scanning hits the cap in
  // one corner of the map and leaves the rest treeless.
  if (spots.length > MAX_TREES) {
    spots.sort((a, b) => hash2(a.x * 7, a.z * 11) - hash2(b.x * 7, b.z * 11));
    spots.length = MAX_TREES;
  }
  const group = new THREE.Group();
  group.name = 'street-trees';
  const n = spots.length;
  if (!n) return { group, stats: { trees: 0, meshes: 0, tris: 0 } };

  const trunkGeo = new THREE.CylinderGeometry(0.14, 0.22, 2.6, 5);
  trunkGeo.translate(0, 1.3, 0);
  const canopyGeo = new THREE.IcosahedronGeometry(1.9, 0);
  canopyGeo.scale(1, 0.82, 1);
  canopyGeo.translate(0, 4.1, 0);
  const trunks = new THREE.InstancedMesh(trunkGeo,
    new THREE.MeshStandardMaterial({ color: 0x6b4a33, roughness: 1, flatShading: true }), n);
  const canopies = new THREE.InstancedMesh(canopyGeo,
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, flatShading: true }), n);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(),
    e = new THREE.Euler(), v = new THREE.Vector3(), sc = new THREE.Vector3();
  const cA = new THREE.Color(0x4a7c3a), cB = new THREE.Color(0x7fae4e), col = new THREE.Color();
  spots.forEach((t, i) => {
    e.set(0, t.rot, 0); q.setFromEuler(e);
    v.set(t.x, t.y - 0.1, t.z);
    sc.set(t.s, t.s * (0.9 + t.tone * 0.35), t.s);
    m4.compose(v, q, sc);
    trunks.setMatrixAt(i, m4);
    canopies.setMatrixAt(i, m4);
    canopies.setColorAt(i, col.copy(cA).lerp(cB, t.tone));
  });
  trunks.castShadow = canopies.castShadow = true;
  canopies.receiveShadow = true;
  group.add(trunks, canopies);
  const geoTris = (g) => (g.index ? g.index.count : g.attributes.position.count) / 3;
  const tris = n * (geoTris(trunkGeo) + geoTris(canopyGeo));
  return { group, stats: { trees: n, meshes: 2, tris } };
}
