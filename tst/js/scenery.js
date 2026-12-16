// ============================================================
// Scenery pack (2026-12-16 big ticket): north/east/west distant
// layers + street life props. Lessons applied from SAO
// floor-007/041 study: depth in layers (mid silhouette + far
// ridge, near-deep far-pale grade matching the south ridges),
// density by batching (props = a few InstancedMeshes), and
// grounding (dark contact disc under every prop).
// Placement derives from data already loaded (roads cover +
// collision footprint + AABBs), deterministic hash, so props
// never sit in a wall or on the carriageway. No new assets.
// Rollback: ?scenery=0 skips both layers (engine gate).
// ============================================================
import * as THREE from 'three';

function hash2(x, z) {
  let h = Math.imul(x | 0, 374761393) + Math.imul(z | 0, 668265263);
  h = Math.imul(h ^ (h >> 13), 1274126177);
  return ((h ^ (h >> 16)) >>> 0) / 4294967296;
}
function bit(bits, i) { return (bits[i >> 3] >> (i & 7)) & 1; }

// ---------- distant layers: mid silhouette + far ridge ----------
// bounds: playable bounds {minX,maxX,minZ,maxZ} scene coords.
// South (+z, harbour) already has the GLB ridges; build N/E/W.
// Mid layer: merged flat boxes just outside the boundary so the
// truncated city edge reads as a continuing skyline. Far layer:
// ridge ribbons further out, paler (same two-step grade as the
// south ridges: near [0.48,0.55,0.63], far [0.78,0.84,0.90]).
// Materials are returned for day/night tinting with the south
// silhouette (engine pushes them into silhouetteMats).
export function buildDistantLayers(bounds) {
  const group = new THREE.Group();
  group.name = 'distant-layers-new';
  const { minX, maxX, minZ, maxZ } = bounds;
  const cx = (minX + maxX) / 2, cz = (minZ + maxZ) / 2;
  const sx = maxX - minX, sz = maxZ - minZ;

  // mid silhouette boxes, merged into one geometry
  const pos = [], nor = [], col = [], idx = [];
  const nearC = [0.40, 0.48, 0.58];
  let boxes = 0;
  const addBox = (x0, z0, x1, z1, h, shade) => {
    const base = pos.length / 3;
    const y0 = -2, y1 = h;
    const faces = [
      [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1]],
      [[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1]],
      [[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0]],
      [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0]],
      [[x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [0, 1, 0]],
    ];
    for (const [a, b, c, d, n] of faces) {
      const fb = pos.length / 3;
      for (const p of [a, b, c, d]) {
        pos.push(p[0], p[1], p[2]);
        nor.push(n[0], n[1], n[2]);
        col.push(nearC[0] * shade, nearC[1] * shade, nearC[2] * shade);
      }
      idx.push(fb, fb + 1, fb + 2, fb, fb + 2, fb + 3);
    }
    boxes++;
  };
  // rows along N (z=minZ), W (x=minX), E (x=maxX); two staggered
  // rows each, deterministic heights 22-68m, gaps by hash.
  const row = (side, off, seed) => {
    const len = side === 'N' ? sx : sz;
    for (let t = -len / 2 - 120; t < len / 2 + 120; t += 34) {
      const r = hash2(Math.round(t) + seed, off);
      if (r < 0.18) continue; // gap
      const w = 22 + r * 20, d = 20 + hash2(seed, Math.round(t)) * 18;
      const h = 22 + hash2(Math.round(t) * 3, seed + off) * 46;
      const shade = 0.92 + r * 0.14;
      if (side === 'N') addBox(cx + t, minZ - off - d, cx + t + w, minZ - off, h, shade);
      if (side === 'W') addBox(minX - off - d, cz + t, minX - off, cz + t + w, h, shade);
      if (side === 'E') addBox(maxX + off, cz + t, maxX + off + d, cz + t + w, h, shade);
    }
  };
  for (const side of ['N', 'W', 'E']) { row(side, 55, 101); row(side, 130, 707); }
  const midGeo = new THREE.BufferGeometry();
  midGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  midGeo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  midGeo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  midGeo.setIndex(idx);
  const midMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0, fog: true });
  const mid = new THREE.Mesh(midGeo, midMat);
  mid.name = 'distant-mid-silhouette';
  group.add(mid);

  // far ridge ribbons: triangle strip crest, paler grade
  const rpos = [], rcol = [], ridx = [];
  const farC = [0.60, 0.68, 0.77];
  const ridge = (side, off, seed) => {
    const len = (side === 'N' ? sx : sz) + 1600;
    const steps = Math.floor(len / 90);
    const base = rpos.length / 3;
    for (let i = 0; i <= steps; i++) {
      const t = -len / 2 + i * 90;
      const h = 45 + hash2(i * 7 + seed, off) * 75
        + 26 * Math.sin(i * 0.55 + seed);
      let x, z;
      if (side === 'N') { x = cx + t; z = minZ - off; }
      if (side === 'W') { x = minX - off; z = cz + t; }
      if (side === 'E') { x = maxX + off; z = cz + t; }
      rpos.push(x, -4, z, x, h, z);
      rcol.push(farC[0], farC[1], farC[2], farC[0], farC[1], farC[2]);
      if (i > 0) {
        const a = base + (i - 1) * 2;
        ridx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
  };
  for (const side of ['N', 'W', 'E']) ridge(side, 620, side.charCodeAt(0));
  const ridgeGeo = new THREE.BufferGeometry();
  ridgeGeo.setAttribute('position', new THREE.Float32BufferAttribute(rpos, 3));
  ridgeGeo.setAttribute('color', new THREE.Float32BufferAttribute(rcol, 3));
  ridgeGeo.setIndex(ridx);
  ridgeGeo.computeVertexNormals();
  const ridgeMat = new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: 1, metalness: 0, fog: true,
    side: THREE.DoubleSide,
  });
  const ridgeMesh = new THREE.Mesh(ridgeGeo, ridgeMat);
  ridgeMesh.name = 'distant-far-ridge';
  group.add(ridgeMesh);

  const tris = idx.length / 3 + ridx.length / 3;
  return { group, materials: [midMat, ridgeMat], stats: { boxes, tris, meshes: 2 } };
}

// ---------- street life props ----------
// Crates / barrels / planters / benches along street edges:
// off-road, off footprint, outside ground AABBs, near a road
// cell (same derivation as street trees), deterministic type
// and rotation, contact-shadow disc under each (grounding).
const PROP_SPACING = 15;
const PROP_MAX = 260;
export function buildLifeProps(roadGrid, footGrid, camBoxes, heightFn) {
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
      if (footGrid) {
        const fx = Math.floor((x - footGrid.originX) / footGrid.cell);
        const fz = Math.floor((z - footGrid.originZ) / footGrid.cell);
        if (fx >= 0 && fz >= 0 && fx < footGrid.nx && fz < footGrid.nz
          && bit(footGrid.bits, fz * footGrid.nx + fx)) continue;
      }
      if (insideBox(x, z)) continue;
      const key = Math.floor(x / PROP_SPACING) + ':' + Math.floor(z / PROP_SPACING);
      if (taken.has(key)) continue;
      const r = hash2(ix * 3 + 11, iz * 5 + 7);
      if (r > 0.55) continue;
      taken.add(key);
      spots.push({ x, z, r, yaw: hash2(ix, iz * 9) * Math.PI });
    }
  }
  // spread cap across whole map, not scan order: hash-sort candidates
  spots.sort((a, b) => a.r - b.r);
  if (spots.length > PROP_MAX) spots.length = PROP_MAX;
  const group = new THREE.Group();
  group.name = 'life-props';
  const kinds = [
    { name: 'crate', geo: new THREE.BoxGeometry(0.62, 0.62, 0.62), color: 0x9a7a52, y: 0.31 },
    { name: 'barrel', geo: new THREE.CylinderGeometry(0.3, 0.34, 0.85, 10), color: 0x6b7a82, y: 0.43 },
    { name: 'planter', geo: new THREE.CylinderGeometry(0.42, 0.3, 0.55, 10), color: 0x8a5a44, y: 0.28 },
    { name: 'bench', geo: new THREE.BoxGeometry(1.8, 0.12, 0.5), color: 0x7a6248, y: 0.45 },
  ];
  const byKind = kinds.map(() => []);
  spots.forEach((s, i) => byKind[i % 4].push(s));
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const one = new THREE.Vector3(1, 1, 1);
  let tris = 0;
  kinds.forEach((k, ki) => {
    const list = byKind[ki];
    if (!list.length) return;
    const mat = new THREE.MeshStandardMaterial({ color: k.color, roughness: 0.9 });
    const im = new THREE.InstancedMesh(k.geo, mat, list.length);
    im.name = 'life-prop-' + k.name;
    im.castShadow = true; im.receiveShadow = true;
    list.forEach((s, i) => {
      const gy = heightFn(s.x, s.z);
      e.set(0, s.yaw, 0); q.setFromEuler(e);
      m4.compose(new THREE.Vector3(s.x, gy + k.y, s.z), q, one);
      im.setMatrixAt(i, m4);
    });
    tris += (k.geo.index ? k.geo.index.count / 3 : k.geo.attributes.position.count / 3) * list.length;
    group.add(im);
  });
  // planter greenery: one instanced icosahedron batch on planters
  const planters = byKind[2];
  if (planters.length) {
    const geo = new THREE.IcosahedronGeometry(0.42, 0);
    const mat = new THREE.MeshStandardMaterial({ color: 0x4a7a3a, roughness: 0.95, flatShading: true });
    const im = new THREE.InstancedMesh(geo, mat, planters.length);
    im.name = 'life-prop-greenery';
    planters.forEach((s, i) => {
      m4.compose(new THREE.Vector3(s.x, heightFn(s.x, s.z) + 0.78, s.z),
        q.identity(), one);
      im.setMatrixAt(i, m4);
    });
    tris += 20 * planters.length;
    group.add(im);
  }
  // grounding: soft dark contact disc under every prop
  if (spots.length) {
    const geo = new THREE.CircleGeometry(0.75, 16);
    const mat = new THREE.MeshBasicMaterial({
      color: 0x000000, transparent: true, opacity: 0.22, depthWrite: false,
    });
    const im = new THREE.InstancedMesh(geo, mat, spots.length);
    im.name = 'life-prop-contact';
    im.renderOrder = 1;
    spots.forEach((s, i) => {
      e.set(-Math.PI / 2, 0, 0); q.setFromEuler(e);
      m4.compose(new THREE.Vector3(s.x, heightFn(s.x, s.z) + 0.03, s.z), q, one);
      im.setMatrixAt(i, m4);
    });
    tris += 14 * spots.length;
    group.add(im);
  }
  return {
    group,
    stats: {
      props: spots.length,
      byKind: byKind.map((l) => l.length),
      meshes: group.children.length, tris: Math.round(tris),
    },
  };
}
