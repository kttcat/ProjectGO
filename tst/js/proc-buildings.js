// Procedural buildings experiment (?proc=1, 2026-12-16).
//
// Replaces the atlas building GLB with massing generated from
// buildings-aabb.json (the same 460 audit boxes camera/player
// collision already uses, so the visual solid matches the collision
// solid). Purpose: a forkable city base cannot assume an official
// textured GLB exists; AABB + procedural facades is the fallback
// every fork gets for free. Experiment only — default load is
// unchanged, and any failure here falls back to the atlas file.
//
// Data reality check (measured 2026-12-16, see proc report): the
// boxes are NOT a clean building list. Heights (maxY-minY) median
// 23m, 40 boxes <6m, 32 >=60m; 152 boxes start above raw y=10
// (towers stacked on podiums, same building split in two); 21 boxes
// are >100m wide/deep (Harbour City-scale complexes); XZ overlaps:
// 780 pairs. So: keep every box (collision already treats them as
// solid), classify by height above street level (maxY, not segment
// height, so a stacked tower keeps its class), and only ground-level
// boxes get a shopfront podium — stacked boxes are body-only, or the
// podium would float halfway up the building.
//
// Rendering: own merge (NOT baker.js — baker.add() drops UVs for
// vertex colour, and addPanel() is a non-tiling atlas; facades need
// metre-true tiling UVs). Five material buckets total (3 facade
// classes + podium shopfront + roof), one merged mesh each, so the
// whole city is 5 draw calls. Facade canvas tiles represent
// 12m x 12m (4 bays x 4 floors at 3m); UVs are in metres/12 so
// windows never stretch. Per-building tint rides vertex colours.
// Night windows are a separate emissiveMap per facade class (lit
// windows baked into the tile); engine drives emissiveIntensity
// from dayness. Deterministic: every per-building choice hashes the
// rounded centre coords — same building, same look, every reload.
import * as THREE from 'three';

const TILE_M = 12; // one facade canvas tile = 12m x 12m
// Street level in scene coords: raw ground ~4-6 + frameModel shift
// (~3.68) puts pavements around y=8-10. Class thresholds use height
// above this, per the HK archetype spec (tong lau <25m, composite
// 25-60m, harbour tower >=60m).
const STREET_Y = 8;
const PODIUM_H = 6;
const PARAPET_H = 1.1;

function hash2(x, z) {
  let h = Math.imul(Math.round(x * 10) | 0, 374761393)
        + Math.imul(Math.round(z * 10) | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

// One 256px tile: wall colour, 4x4 window grid, plus a matching
// emissive tile where a deterministic subset of windows is lit.
// litRatio/warm differ per class (offices: cold rows, homes: warm
// singles) — baked per tile, not per building, to stay at 5 calls.
function facadeTextures({ wall, frame, glass, lit, litRatio, seed, margin = 10 }) {
  const S = 256, cell = S / 4;
  const day = document.createElement('canvas'); day.width = day.height = S;
  const night = document.createElement('canvas'); night.width = night.height = S;
  const d = day.getContext('2d'), n = night.getContext('2d');
  d.fillStyle = wall; d.fillRect(0, 0, S, S);
  n.fillStyle = '#000'; n.fillRect(0, 0, S, S);
  let s = seed;
  const rnd = () => { s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff; return s / 0x7fffffff; };
  for (let r = 0; r < 4; r++) {
    // office rows light whole floors; residential lights singles.
    const rowLit = rnd() < litRatio;
    for (let c = 0; c < 4; c++) {
      const x = c * cell + margin, y = r * cell + margin + 2, w = cell - margin * 2, h = cell - margin * 2 - 6;
      d.fillStyle = frame; d.fillRect(x - 3, y - 3, w + 6, h + 6);
      d.fillStyle = glass; d.fillRect(x, y, w, h);
      const on = litRatio > 0.3 ? rnd() < litRatio : rowLit;
      if (on) { n.fillStyle = lit; n.fillRect(x, y, w, h); }
    }
  }
  const mk = (cv) => {
    const t = new THREE.CanvasTexture(cv);
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 4;
    return t;
  };
  return { map: mk(day), emissiveMap: mk(night) };
}

function podiumTextures() {
  const S = 256;
  const day = document.createElement('canvas'); day.width = day.height = S;
  const night = document.createElement('canvas'); night.width = night.height = S;
  const d = day.getContext('2d'), n = night.getContext('2d');
  d.fillStyle = '#4a4238'; d.fillRect(0, 0, S, S); // dark stone base
  n.fillStyle = '#000'; n.fillRect(0, 0, S, S);
  // shopfront glazing: two wide bays per 12m tile, warm at night —
  // the brightest thing on the street after dark, as in TST.
  for (const x of [8, 136]) {
    d.fillStyle = '#2c353d'; d.fillRect(x, 70, 112, 150);
    d.fillStyle = '#5a6a72'; d.fillRect(x, 70, 112, 18); // fascia band
    n.fillStyle = '#ffb36b'; n.fillRect(x, 88, 112, 132);
  }
  d.fillStyle = '#6a5f4e'; d.fillRect(0, 0, S, 26); // cornice shadow line
  const mk = (cv) => {
    const t = new THREE.CanvasTexture(cv);
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 4;
    return t;
  };
  return { map: mk(day), emissiveMap: mk(night) };
}

// Geometry accumulator per material bucket. Sides + top only (the
// bottom face is never seen and the ground plane is native terrain).
class Bucket {
  constructor() { this.pos = []; this.nor = []; this.uv = []; this.col = []; this.idx = []; }
  quad(a, b, c, d, n, uvs, tint) {
    const base = this.pos.length / 3;
    for (const p of [a, b, c, d]) this.pos.push(p[0], p[1], p[2]);
    for (let i = 0; i < 4; i++) {
      this.nor.push(n[0], n[1], n[2]);
      this.uv.push(uvs[i][0], uvs[i][1]);
      this.col.push(tint[0], tint[1], tint[2]);
    }
    this.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  quadGrad(corners, n, uvs, tints) {
    const base = this.pos.length / 3;
    corners.forEach((p, i) => {
      this.pos.push(p[0], p[1], p[2]);
      this.nor.push(n[0], n[1], n[2]);
      this.uv.push(uvs[i][0], uvs[i][1]);
      this.col.push(tints[i][0], tints[i][1], tints[i][2]);
    });
    this.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  // Axis-aligned box segment. uvMode 'facade': u along the face in
  // metres/TILE_M, v = world y/TILE_M so floors line up across the
  // podium/body seam and neighbouring boxes. 'roof': plain, uv 0.
  box(x0, y0, z0, x1, y1, z1, tint, topBucket, localV = false, vSpan = null) {
    // Grounding (2026-12-16, SAO floor-007 lesson): wall foot
    // darkens over the bottom 1.4m so buildings sit on the street
    // instead of floating. Split the segment at street+1.4m and
    // darken the lower band's bottom vertices (vertex-colour
    // gradient, zero extra materials; +4 quads per ground box).
    const GROUND_BAND = 1.4, GROUND_DARK = 0.55;
    if (!vSpan && y0 < STREET_Y + GROUND_BAND && y1 > STREET_Y + GROUND_BAND
        && y0 <= STREET_Y + 4) {
      const ym = STREET_Y + GROUND_BAND;
      const vAt = (y) => localV ? (y - y0) / (y1 - y0) : y / TILE_M;
      this.box(x0, y0, z0, x1, ym, z1, tint, null, localV,
        { v0: vAt(y0), v1: vAt(ym), darkBottom: true });
      this.box(x0, ym, z0, x1, y1, z1, tint, topBucket, localV,
        { v0: vAt(ym), v1: vAt(y1), darkBottom: false });
      return;
    }
    // localV: podium texture is drawn for exactly PODIUM_H metres,
    // so v runs 0..1 over the segment instead of world-y tiling
    // (world v sampled a random half of the shopfront drawing).
    const v0 = vSpan ? vSpan.v0 : (localV ? 0 : y0 / TILE_M);
    const v1 = vSpan ? vSpan.v1 : (localV ? 1 : y1 / TILE_M);
    const faces = [
      // [corners CCW seen from outside, normal, u0, u1]
      [[[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [0, 0, 1], x0, x1],   // south
      [[[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], [0, 0, -1], -x1, -x0], // north
      [[[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], [1, 0, 0], -z1, -z0],  // east
      [[[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], [-1, 0, 0], z0, z1],   // west
    ];
    for (const [corners, n, u0, u1] of faces) {
      const uvs = [[u0 / TILE_M, v0], [u1 / TILE_M, v0], [u1 / TILE_M, v1], [u0 / TILE_M, v1]];
      if (vSpan && vSpan.darkBottom) {
        const dark = [tint[0] * 0.55, tint[1] * 0.55, tint[2] * 0.55];
        this.quadGrad(corners, n, uvs, [dark, dark, tint, tint]);
      } else {
        this.quad(corners[0], corners[1], corners[2], corners[3], n, uvs, tint);
      }
    }
    if (topBucket) {
      topBucket.quad([x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0],
        [0, 1, 0], [[0, 0], [0, 1], [1, 1], [1, 0]], tint);
    }
  }
  mesh(material, name) {
    if (!this.idx.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setIndex(this.idx);
    const m = new THREE.Mesh(g, material);
    m.name = name;
    m.castShadow = true;
    m.receiveShadow = true;
    return m;
  }
}

const CLASSES = [
  { // tong lau / old walk-up
    wall: '#d8cfb8', frame: '#b8ab8e', glass: '#2c353d',
    lit: '#ffd9a0', litRatio: 0.4, seed: 1103,
    tints: [[1, 0.97, 0.9], [0.92, 0.98, 0.92], [1, 0.92, 0.88], [0.95, 0.95, 0.95]],
  },
  { // composite commercial-residential
    wall: '#cfd3d6', frame: '#9aa0a4', glass: '#33404a',
    lit: '#ffd9a0', litRatio: 0.4, seed: 2207,
    tints: [[1, 1, 1], [1, 0.94, 0.9], [0.93, 0.95, 1], [1, 0.9, 0.86]],
  },
  { // harbour office / hotel glass
    wall: '#3b5266', frame: '#2a3d4c', glass: '#6b8ba4',
    lit: '#cfe4ff', litRatio: 0.2, seed: 3313, margin: 4,
    tints: [[1, 1, 1], [0.9, 0.97, 1], [0.85, 0.95, 0.92]],
  },
];

// boxes: Float32Array scene coords, 6 per box [minX,minY,minZ,maxX,maxY,maxZ]
// (the camBoxes transform). Returns { group, materials, stats }.
export function buildProcBuildings(boxes) {
  const facadeMats = CLASSES.map((c) => {
    const t = facadeTextures(c);
    return new THREE.MeshStandardMaterial({
      map: t.map, emissiveMap: t.emissiveMap, emissive: 0xffffff,
      emissiveIntensity: 0, roughness: 0.85, metalness: 0.05,
      vertexColors: true,
    });
  });
  const pt = podiumTextures();
  const podiumMat = new THREE.MeshStandardMaterial({
    map: pt.map, emissiveMap: pt.emissiveMap, emissive: 0xffffff,
    emissiveIntensity: 0, roughness: 0.9, metalness: 0.0,
    vertexColors: true,
  });
  const roofMat = new THREE.MeshStandardMaterial({
    color: 0x8a8578, roughness: 0.95, metalness: 0.0, vertexColors: true,
  });
  const buckets = [new Bucket(), new Bucket(), new Bucket()];
  const podium = new Bucket(), roof = new Bucket();
  const stats = { boxes: 0, skipped: 0, byClass: [0, 0, 0], podiums: 0, stacked: 0, plant: 0 };

  for (let i = 0; i + 5 < boxes.length; i += 6) {
    const x0 = boxes[i], y0 = boxes[i + 1], z0 = boxes[i + 2];
    const x1 = boxes[i + 3], y1 = boxes[i + 4], z1 = boxes[i + 5];
    const w = x1 - x0, d = z1 - z0, h = y1 - y0;
    if (!(w > 0.5 && d > 0.5 && h > 0.5)) { stats.skipped++; continue; }
    stats.boxes++;
    const aboveStreet = y1 - STREET_Y;
    const cls = aboveStreet < 25 ? 0 : aboveStreet < 60 ? 1 : 2;
    stats.byClass[cls]++;
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    const r = hash2(cx, cz);
    const tints = CLASSES[cls].tints;
    const tint = tints[Math.floor(r * tints.length) % tints.length];
    const body = buckets[cls];
    const groundLevel = y0 <= STREET_Y + 4;
    if (!groundLevel) stats.stacked++;

    let bodyBase = y0;
    if (groundLevel && h > PODIUM_H + 2) {
      // podium: slightly proud of the tower, shopfront texture,
      // its top ring is a roof-material ledge.
      podium.box(x0 - 0.4, y0, z0 - 0.4, x1 + 0.4, y0 + PODIUM_H, z1 + 0.4,
        [0.95, 0.93, 0.9], roof, true);
      stats.podiums++;
      bodyBase = y0 + PODIUM_H;
    }
    const parapetBase = Math.max(bodyBase, y1 - PARAPET_H);
    if (parapetBase > bodyBase) {
      body.box(x0, bodyBase, z0, x1, parapetBase, z1, tint, null);
    }
    // parapet: inset cap so the roofline reads from the fly view;
    // roof quad sits at y1 inside it.
    const inset = Math.min(0.25, w / 4, d / 4);
    body.box(x0 + inset, parapetBase, z0 + inset, x1 - inset, y1, z1 - inset,
      tint, roof);
    // rooftop plant: 1-3 deterministic boxes on larger roofs.
    if (aboveStreet >= 25 && w > 12 && d > 12) {
      const nPlant = 1 + Math.floor(hash2(cx + 7, cz - 3) * 3);
      for (let k = 0; k < nPlant; k++) {
        const px = x0 + w * (0.2 + 0.6 * hash2(cx + k * 13, cz));
        const pz = z0 + d * (0.2 + 0.6 * hash2(cx, cz + k * 17));
        const pw = 2.5 + hash2(px, pz) * 3, ph = 1.8 + hash2(pz, px) * 1.6;
        roof.box(px - pw / 2, y1, pz - pw / 2, px + pw / 2, y1 + ph, pz + pw / 2,
          [0.8, 0.8, 0.78], roof);
        stats.plant++;
      }
    }
  }

  const group = new THREE.Group();
  group.name = 'proc-buildings';
  const names = ['proc-tonglau', 'proc-composite', 'proc-tower'];
  let tris = 0;
  const add = (bucket, mat, name) => {
    const m = bucket.mesh(mat, name);
    if (m) { group.add(m); tris += bucket.idx.length / 3; }
  };
  buckets.forEach((b, i) => add(b, facadeMats[i], names[i]));
  add(podium, podiumMat, 'proc-podium');
  add(roof, roofMat, 'proc-roof');
  stats.meshes = group.children.length;
  stats.tris = tris;
  return { group, materials: [...facadeMats, podiumMat], stats };
}
