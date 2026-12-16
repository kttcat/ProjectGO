// ============================================================
// Life-trace street props, first street (floor-007 lesson:
// density from batching, scatter regular not random).
//
// Crates / barrels / planters / benches / small shop signs /
// stall awnings at eye height (0.5-2.5m), placed from data the
// demo already loads — same source as collision avoidance, so
// layout cannot drift from the walls: candidate cell is
// off-road (roads.json cover), off building walls
// (buildings-collision footprint), outside every ground-level
// AABB, and within one cell of a road cell (sidewalk edge).
// Density is highest at spawn and falls off with distance
// (first street dense, outward sparse, nothing past 280m) —
// budget where the player actually looks, not averaged citywide.
// Deterministic hash: same props every reload. One
// InstancedMesh per part (9 total), zero external assets.
// ?props=0 skips (rollback / A-B). Props carry no collision:
// they sit off-road on sidewalk edges; walking through a crate
// is possible and disclosed in the PR.
// ============================================================
import * as THREE from 'three';

const SPACING = 7;       // min metres between props
const MAX_PROPS = 320;   // hard cap, deterministic order
const RADIUS = 280;      // nothing past this from spawn

function hash2(x, z) {
  let h = Math.imul(x | 0, 374761393) + Math.imul(z | 0, 668265263);
  h = Math.imul(h ^ (h >> 13), 1274126177);
  return ((h ^ (h >> 16)) >>> 0) / 4294967296;
}
function bit(bits, i) { return (bits[i >> 3] >> (i & 7)) & 1; }

// keep-rate by distance from spawn: dense first street, sparse out
function keepPct(d) {
  if (d < 80) return 72;
  if (d < 160) return 38;
  if (d < RADIUS) return 14;
  return 0;
}

const TYPES = ['crate', 'barrel', 'planter', 'bench', 'sign', 'awning'];

// roadGrid/footGrid: engine decoded grids; camBoxes scene AABBs;
// heightFn(x,z) ground sampler; spawn {x,z} scene coords.
export function buildStreetProps(roadGrid, footGrid, camBoxes, heightFn, spawn) {
  const g = roadGrid;
  const spots = [];
  const taken = new Set();
  const insideBox = (x, z) => {
    if (!camBoxes) return false;
    for (let i = 0; i + 5 < camBoxes.length; i += 6) {
      if (camBoxes[i + 1] > 20) continue;
      if (x >= camBoxes[i] - 1 && x <= camBoxes[i + 3] + 1
        && z >= camBoxes[i + 2] - 1 && z <= camBoxes[i + 5] + 1) return true;
    }
    return false;
  };
  for (let iz = 1; iz < g.nz - 1; iz++) {
    for (let ix = 1; ix < g.nx - 1; ix++) {
      const i = iz * g.nx + ix;
      if (bit(g.cover, i)) continue;
      const nearRoad = bit(g.cover, i - 1) || bit(g.cover, i + 1)
        || bit(g.cover, i - g.nx) || bit(g.cover, i + g.nx);
      if (!nearRoad) continue;
      const x = g.originX + (ix + 0.5) * g.cell;
      const z = g.originZ + (iz + 0.5) * g.cell;
      const d = Math.hypot(x - spawn.x, z - spawn.z);
      if (d >= RADIUS) continue;
      if (footGrid) {
        const fx = Math.floor((x - footGrid.originX) / footGrid.cell);
        const fz = Math.floor((z - footGrid.originZ) / footGrid.cell);
        if (fx >= 0 && fz >= 0 && fx < footGrid.nx && fz < footGrid.nz
          && bit(footGrid.bits, fz * footGrid.nx + fx)) continue;
      }
      const key = Math.floor(x / SPACING) + ':' + Math.floor(z / SPACING);
      if (taken.has(key)) continue;
      if (hash2(ix, iz) * 100 >= keepPct(d)) continue;
      if (insideBox(x, z)) continue;
      taken.add(key);
      const r = hash2(ix * 3 + 1, iz * 5 + 2);
      spots.push({
        x, z, d,
        type: TYPES[Math.floor(hash2(ix + 31, iz + 17) * 2 * TYPES.length) % TYPES.length], // hash range is [0,.5)
        rot: Math.floor(hash2(ix + 11, iz + 3) * 4) * Math.PI / 2 + (r - 0.5) * 0.3,
        tone: (hash2(ix + 7, iz + 13) * 2) % 1,
      });
    }
  }
  if (spots.length > MAX_PROPS) {
    // keep nearest first — density gradient is the point
    spots.sort((a, b) => a.d - b.d);
    spots.length = MAX_PROPS;
  }
  const group = new THREE.Group();
  group.name = 'street-props';
  if (!spots.length) return { group, stats: { props: 0, meshes: 0, tris: 0, byType: {} } };

  const byType = {};
  for (const s of spots) (byType[s.type] ??= []).push(s);

  // part definitions: [type, geometry, material, yOffset, tintA, tintB]
  const std = (color, rough = 0.9) =>
    new THREE.MeshStandardMaterial({ color, roughness: rough, flatShading: true });
  const box = (w, h, d, y) => { const g2 = new THREE.BoxGeometry(w, h, d); g2.translate(0, y, 0); return g2; };
  const cyl = (rt, rb, h, seg, y) => { const g2 = new THREE.CylinderGeometry(rt, rb, h, seg); g2.translate(0, y, 0); return g2; };

  const signCanvas = document.createElement('canvas');
  signCanvas.width = 256; signCanvas.height = 128;
  const sx = signCanvas.getContext('2d');
  sx.fillStyle = '#f6f1e3'; sx.fillRect(0, 0, 256, 128);
  sx.fillStyle = '#b33a2b'; sx.fillRect(0, 0, 256, 26);
  sx.fillStyle = '#22282e'; sx.textAlign = 'center'; sx.textBaseline = 'middle';
  sx.font = '700 52px "Noto Sans TC", "PingFang TC", sans-serif';
  sx.fillText('茶餐廳', 128, 78);
  const signTex = new THREE.CanvasTexture(signCanvas);
  signTex.colorSpace = THREE.SRGBColorSpace;
  signTex.anisotropy = 4;

  const parts = [
    ['crate', box(0.62, 0.62, 0.62, 0.31), std(0xffffff), 0xa9743f, 0xc79a5b],
    ['barrel', cyl(0.3, 0.34, 0.85, 9, 0.425), std(0xffffff, 0.7), 0x4d6b7a, 0x7a4d3a],
    ['planter', box(0.9, 0.45, 0.5, 0.225), std(0xffffff), 0x8a5a44, 0xa9743f],
    ['planterTop', box(0.8, 0.35, 0.42, 0.62), std(0xffffff, 1), 0x4a7c3a, 0x7fae4e],
    ['bench', box(1.7, 0.12, 0.45, 0.48), std(0xffffff), 0x7a5a3a, 0x9a7a52],
    ['benchLeg', box(1.5, 0.42, 0.08, 0.21), std(0x3a4149, 0.6), null, null],
    ['signPost', cyl(0.035, 0.045, 2.3, 6, 1.15), std(0x3a4149, 0.5), null, null],
    ['sign', box(1.15, 0.58, 0.05, 2.05),
      new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.65 }), null, null],
    ['awning', (() => { const g2 = new THREE.BoxGeometry(2.2, 0.06, 1.3);
      g2.rotateX(0.32); g2.translate(0, 2.35, 0.35); return g2; })(),
      std(0xffffff, 0.85), 0xb33a2b, 0x2b6b5e],
    ['awningPole', cyl(0.035, 0.045, 2.2, 6, 1.1), std(0x3a4149, 0.5), null, null],
  ];
  // composite types draw from two part lists
  const partSpots = (name) => {
    if (name === 'planterTop') return byType.planter || [];
    if (name === 'benchLeg') return byType.bench || [];
    if (name === 'signPost') return byType.sign || [];
    if (name === 'awningPole') return byType.awning || [];
    return byType[name] || [];
  };

  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(),
    e = new THREE.Euler(), v = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
  const col = new THREE.Color();
  let meshes = 0, tris = 0;
  for (const [name, geo, mat, tintA, tintB] of parts) {
    const list = partSpots(name);
    if (!list.length) continue;
    const im = new THREE.InstancedMesh(geo, mat, list.length);
    im.name = 'props-' + name;
    const cA = tintA != null ? new THREE.Color(tintA) : null;
    const cB = tintB != null ? new THREE.Color(tintB) : null;
    list.forEach((s, i) => {
      e.set(0, s.rot, 0); q.setFromEuler(e);
      v.set(s.x, heightFn(s.x, s.z) - 0.03, s.z);
      m4.compose(v, q, one);
      im.setMatrixAt(i, m4);
      if (cA) im.setColorAt(i, col.copy(cA).lerp(cB, s.tone));
    });
    im.castShadow = true;
    im.receiveShadow = true;
    group.add(im);
    meshes++;
    tris += list.length * ((geo.index ? geo.index.count : geo.attributes.position.count) / 3);
  }
  const counts = {};
  for (const t of TYPES) counts[t] = (byType[t] || []).length;
  return { group, stats: { props: spots.length, meshes, tris, byType: counts } };
}
