// 54-landforms: exploration landmarks (2026-12-18 arches + tombolo
// prototypes integrated).
//  - Sea arch (SW offshore, tunnel axis N-S so the default south
//    camera looks through it) + sea cave (E offshore): horizontal
//    capsule SDF smooth-subtraction, surface nets at cell 0.9
//    (prototype refined cell 0.68 took 1.2-1.5s; 0.9 bakes in well
//    under that at startup, runtime zero). Ridged-noise relief,
//    discrete rock strata, moss by fbm mask x up-facing x north x
//    wet-base, moss pads + fallen rocks baked into the same mesh.
//  - Tombolo (NE shore -> rock islet, low saddle awash at high tide),
//    sandspit (SE recurved hook), wave-cut platform (ring round the
//    islet): ridge distance fields in geomorphH(), which 40-gfx
//    heightAt max()es in — same source for terrain patch, landings
//    and scatter. Terrain patch grids cover the offshore part the
//    island skirt does not reach.
//  - Tiered waterfall: lake west outflow down the west slope, five
//    tiers, path heights forced monotonic, pool + foam per tier.
// Placement avoids village/river/bridge/expansion/approach/lake and
// the NW sea-stack cluster + north bridge axis. All visual-only.
// Rollbacks (40-gfx flags): ?noarches=1 ?notombolo=1 ?nosandspit=1
// ?noplatform=1 ?nowaterfall=1. Draw calls: static merged 1 +
// falls water 1 + foam 1 = 3.
import * as THREE from 'three';
import { mergeColored, mergeGeos, ribbonGeo, vcMat, M4, smooth01, clamp01, foamRing } from './51-geo.js';
import { hashString, combineSeed, makeNoise3d } from './00-util.js';

// --- geomorph spec (pure; heightAt reads this) ---
const TOMBOLO = { a: [10.5, -13], c: [15.5, -15.5], b: [18.5, -21], islet: [18.5, -21] };
const SPIT = { a: [12.5, 11.5], c: [18.5, 15.5], b: [20, 9.5] };
function bez(p, t) {
  const u = 1 - t;
  return [u * u * p.a[0] + 2 * u * t * p.c[0] + t * t * p.b[0],
          u * u * p.a[1] + 2 * u * t * p.c[1] + t * t * p.b[1]];
}
function bezDist(p, x, z) {
  let best = 1e9, bt = 0;
  for (let i = 0; i <= 24; i++) {
    const [bx, bz] = bez(p, i / 24);
    const d = Math.hypot(x - bx, z - bz);
    if (d < best) { best = d; bt = i / 24; }
  }
  return { d: best, t: bt };
}
// Returns a candidate surface y (or -Infinity) for tombolo/spit/
// platform. flags gate each piece so rollback removes it from
// heightAt and the patch mesh together.
export function geomorphH(x, z, flags) {
  let y = -Infinity;
  if (flags.tombolo) {
    const { d, t } = bezDist(TOMBOLO, x, z);
    const halfW = 2.7 - 0.9 * t;
    if (d < halfW + 1.6) {
      // Ridge profile: shore end 0.15, low saddle -0.55 mid-way
      // (awash narrative point), islet end 0.55; islet dome on top.
      const ridge = 0.15 - 0.85 * Math.sin(Math.PI * Math.min(1, t * 1.15)) + 0.55 * smooth01((t - 0.8) / 0.2);
      const fall = Math.cos(clamp01(d / (halfW + 1.6)) * Math.PI / 2);
      y = Math.max(y, -1.35 + (ridge + 1.35) * Math.pow(fall, 0.7));
    }
    const di = Math.hypot(x - TOMBOLO.islet[0], z - TOMBOLO.islet[1]);
    if (di < 4.6) y = Math.max(y, -1.35 + 2.5 * Math.pow(Math.cos(clamp01(di / 4.6) * Math.PI / 2), 1.3));
  }
  if (flags.sandspit) {
    const { d, t } = bezDist(SPIT, x, z);
    const halfW = 2.3 - 1.1 * t;
    if (d < halfW + 1.4) {
      const ridge = -0.05 - 0.35 * Math.sin(Math.PI * t) + 0.3 * smooth01((t - 0.85) / 0.15);
      const fall = Math.cos(clamp01(d / (halfW + 1.4)) * Math.PI / 2);
      y = Math.max(y, -1.35 + (ridge + 1.35) * Math.pow(fall, 0.7));
    }
  }
  if (flags.platform) {
    // Wave-cut platform: flat intertidal rock ring round the islet.
    const di = Math.hypot(x - TOMBOLO.islet[0], z - TOMBOLO.islet[1]);
    if (di > 2.6 && di < 6.2) {
      const k = smooth01((di - 2.6) / 0.9) * (1 - smooth01((di - 5.1) / 1.1));
      y = Math.max(y, -1.35 + 0.48 * k); // shelf top ~ -0.87, just under seaY+0.38
    }
  }
  return y;
}

// --- SDF rock (arch + cave) ---
const smin = (a, b, k) => {
  const h = clamp01(0.5 + 0.5 * (b - a) / k);
  return b * (1 - h) + a * h - k * h * (1 - h);
};
const smax = (a, b, k) => -smin(-a, -b, k);
function capsuleSDF(px, py, pz, a, b, r) {
  const pax = px - a[0], pay = py - a[1], paz = pz - a[2];
  const bax = b[0] - a[0], bay = b[1] - a[1], baz = b[2] - a[2];
  const h = clamp01((pax * bax + pay * bay + paz * baz) / (bax * bax + bay * bay + baz * baz));
  return Math.hypot(pax - bax * h, pay - bay * h, paz - baz * h) - r;
}
const ARCH = { c: [-23.5, 0.4, 12.5], r: [5.2, 4.4, 3.6], capA: [-23.5, -0.5, 6], capB: [-23.5, -0.5, 19], capR: 2.0 };
const CAVE = { c: [25, 0.6, -6], r: [3.8, 4.8, 5.2], capA: [19.5, -0.4, -6], capB: [25.5, -0.4, -6], capR: 1.8, chamber: [26, -0.2, -6], chamberR: 2.6 };
function rockSDF(x, y, z, noise) {
  let d = 1e9;
  for (const R of [ARCH, CAVE]) {
    const e = Math.hypot((x - R.c[0]) / R.r[0], (y - R.c[1]) / R.r[1], (z - R.c[2]) / R.r[2]) - 1;
    d = smin(d, e * Math.min(...R.r), 0.8);
  }
  // Ridged relief + strata ledges (refined prototype, cheaper cell).
  const n = noise(x * 0.32, y * 0.32, z * 0.32);
  const ridged = 1 - Math.abs(2 * n - 1);
  d -= (ridged - 0.55) * 0.55;
  d += Math.sin(y * 2.6 + noise(x * 0.15, 0, z * 0.15) * 2.2) * 0.07;
  // Horizontal capsule subtraction: through = arch, blind+chamber = cave.
  d = smax(d, -capsuleSDF(x, y, z, ARCH.capA, ARCH.capB, ARCH.capR), 0.55);
  d = smax(d, -capsuleSDF(x, y, z, CAVE.capA, CAVE.capB, CAVE.capR), 0.5);
  d = smax(d, -(Math.hypot(x - CAVE.chamber[0], y - CAVE.chamber[1], z - CAVE.chamber[2]) - CAVE.chamberR), 0.6);
  return d;
}
// Surface nets over a bbox. Returns non-indexed position+color geo.
function surfaceNets(sdf, colorAt, min, max, cell) {
  const nx = Math.ceil((max[0] - min[0]) / cell), ny = Math.ceil((max[1] - min[1]) / cell), nz = Math.ceil((max[2] - min[2]) / cell);
  const val = new Float32Array((nx + 1) * (ny + 1) * (nz + 1));
  const at = (i, j, k) => val[(k * (ny + 1) + j) * (nx + 1) + i];
  for (let k = 0; k <= nz; k++) for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++)
    val[(k * (ny + 1) + j) * (nx + 1) + i] = sdf(min[0] + i * cell, min[1] + j * cell, min[2] + k * cell);
  const cellVert = new Int32Array(nx * ny * nz).fill(-1);
  const P = [], C = [];
  const CORN = [[0,0,0],[1,0,0],[1,1,0],[0,1,0],[0,0,1],[1,0,1],[1,1,1],[0,1,1]];
  const EDGES = [[0,1],[1,2],[2,3],[3,0],[4,5],[5,6],[6,7],[7,4],[0,4],[1,5],[2,6],[3,7]];
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    let mask = 0;
    for (let c = 0; c < 8; c++) if (at(i + CORN[c][0], j + CORN[c][1], k + CORN[c][2]) < 0) mask |= 1 << c;
    if (mask === 0 || mask === 255) continue;
    let px = 0, py = 0, pz = 0, cnt = 0;
    for (const [a, b] of EDGES) {
      const va = at(i + CORN[a][0], j + CORN[a][1], k + CORN[a][2]);
      const vb = at(i + CORN[b][0], j + CORN[b][1], k + CORN[b][2]);
      if ((va < 0) === (vb < 0)) continue;
      const t = va / (va - vb);
      px += i + CORN[a][0] + (CORN[b][0] - CORN[a][0]) * t;
      py += j + CORN[a][1] + (CORN[b][1] - CORN[a][1]) * t;
      pz += k + CORN[a][2] + (CORN[b][2] - CORN[a][2]) * t;
      cnt++;
    }
    const x = min[0] + (px / cnt) * cell, y = min[1] + (py / cnt) * cell, z = min[2] + (pz / cnt) * cell;
    cellVert[(k * ny + j) * nx + i] = P.length / 3;
    P.push(x, y, z);
    const c = colorAt(x, y, z);
    C.push(c.r, c.g, c.b);
  }
  const idx = [];
  const quad = (a, b, c, d, flip) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    // Outward faces. This was the other way round: the arch and the cave were
    // inside out, and what showed was the far wall seen from within.
    if (flip) idx.push(a, b, c, a, c, d); else idx.push(a, c, b, a, d, c);
  };
  const cv = (i, j, k) => (i < 0 || j < 0 || k < 0 || i >= nx || j >= ny || k >= nz) ? -1 : cellVert[(k * ny + j) * nx + i];
  for (let k = 0; k <= nz; k++) for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
    const v = at(i, j, k);
    if (i < nx && (v < 0) !== (at(i + 1, j, k) < 0))
      quad(cv(i, j - 1, k - 1), cv(i, j, k - 1), cv(i, j, k), cv(i, j - 1, k), v < 0);
    if (j < ny && (v < 0) !== (at(i, j + 1, k) < 0))
      quad(cv(i - 1, j, k - 1), cv(i, j, k - 1), cv(i, j, k), cv(i - 1, j, k), v >= 0);
    if (k < nz && (v < 0) !== (at(i, j, k + 1) < 0))
      quad(cv(i - 1, j - 1, k), cv(i, j - 1, k), cv(i, j, k), cv(i - 1, j, k), v < 0);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
  g.setIndex(idx);
  const out = g.toNonIndexed();
  out.computeVertexNormals();
  return out;
}

export function createLandforms({ paper, water: wet = (m) => m, heightAt, seedMgr, flags, seaY }) {
  const group = new THREE.Group();
  group.name = 'landforms';
  const rand = seedMgr.stream('landforms');
  const noise = makeNoise3d(combineSeed(seedMgr.root, hashString('arches')));
  const staticGeos = [];
  const foamC = new THREE.Color(0xfdf6e9);
  const stats = {};

  // Terrain patches for tombolo/spit/platform (offshore of skirt).
  const patch = (x0, x1, z0, z1, step) => {
    const P = [], C = [], idx = [];
    const dry = new THREE.Color(0xf2e3c6), wet = new THREE.Color(0xc9ae7e);
    const rock = new THREE.Color(0x8a8d84), grass = new THREE.Color(0x7fc95e), algae = new THREE.Color(0x4a5d43);
    const cols = Math.round((x1 - x0) / step) + 1, rows = Math.round((z1 - z0) / step) + 1;
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      const x = x0 + i * step, z = z0 + j * step;
      // heightAt stops at the sea's own level, so a submerged corner used to
      // sit 2 cm under it: the cull below never fired and every wave trough
      // showed sand. Follow the landform down instead.
      let y = heightAt(x, z);
      if (y < seaY + 0.002) y = Math.max(seaY - (seaY - geomorphH(x, z, flags)) * 3, seaY - 0.55);
      // Inside the waterline the island's own skirt already has this ground
      // (same heightAt). Two meshes at one height tore into each other, so
      // the patch dives under there and only surfaces offshore.
      const inside = 1 - smooth01((Math.hypot(x, z) - 20.3) / 0.6);
      P.push(x, y - 0.02 - 0.3 * inside, z);
      let c = wet.clone().lerp(dry, smooth01((y + 0.75) / 0.8));
      const di = Math.hypot(x - TOMBOLO.islet[0], z - TOMBOLO.islet[1]);
      if (flags.platform && di > 2.4 && di < 6.4 && y < seaY + 0.45) c = rock.clone().lerp(algae, smooth01((seaY + 0.1 - y) / 0.4) * 0.6);
      if (y > 0.35) c.lerp(grass, smooth01((y - 0.35) / 0.55) * 0.8);
      C.push(c.r, c.g, c.b);
      if (i > 0 && j > 0) {
        // Cull submerged cells: the patch rectangle must not render
        // as a sand square over the sea (first-shot defect).
        const a = (j - 1) * cols + i - 1;
        const ys = [P[a * 3 + 1], P[(a + 1) * 3 + 1], P[(a + cols) * 3 + 1], P[(a + cols + 1) * 3 + 1]];
        const deepIn = [a, a + 1, a + cols, a + cols + 1].every((v) => Math.hypot(P[v * 3], P[v * 3 + 2]) < 19.6);
        if (!deepIn && Math.max(...ys) > seaY - 0.28) idx.push(a, a + cols, a + 1, a + 1, a + cols, a + cols + 1);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
    g.setIndex(idx);
    const out = g.toNonIndexed();
    out.computeVertexNormals();
    return out;
  };
  if (flags.tombolo || flags.platform) staticGeos.push(patch(7, 28, -31, -9, 0.5));
  if (flags.sandspit) staticGeos.push(patch(9, 28, 5, 22, 0.45));

  // Marram grass tufts along tombolo + spit ridges, stones on platform.
  {
    const parts = [];
    const tuft = (x, z) => {
      const y = heightAt(x, z);
      if (y < seaY + 0.25) return;
      for (let b = 0; b < 4; b++) {
        const a = rand() * Math.PI * 2;
        parts.push([new THREE.ConeGeometry(0.07, 0.62, 4), b % 2 ? 0x9db86a : 0xc9c98a,
          M4(x + Math.cos(a) * 0.14, y + 0.26, z + Math.sin(a) * 0.14, (rand() - 0.5) * 0.55, a, (rand() - 0.5) * 0.55)]);
      }
    };
    if (flags.tombolo) for (let i = 0; i < 90; i++) {
      const t = rand(), [bx, bz] = bez(TOMBOLO, t);
      tuft(bx + (rand() - 0.5) * 2.4, bz + (rand() - 0.5) * 2.4);
    }
    if (flags.sandspit) for (let i = 0; i < 45; i++) {
      const t = rand(), [bx, bz] = bez(SPIT, t);
      tuft(bx + (rand() - 0.5) * 1.8, bz + (rand() - 0.5) * 1.8);
    }
    if (flags.platform) for (let i = 0; i < 46; i++) {
      const a = rand() * Math.PI * 2, r = 3.1 + rand() * 2.6;
      const x = TOMBOLO.islet[0] + Math.cos(a) * r, z = TOMBOLO.islet[1] + Math.sin(a) * r;
      const s = 0.16 + rand() * 0.34;
      parts.push([new THREE.DodecahedronGeometry(s, 0), i % 3 ? 0x8a8d84 : 0x6d7a52,
        M4(x, Math.max(heightAt(x, z), seaY - 0.2) + s * 0.3, z, rand() * 3, rand() * 3, 0, 1, 0.7, 1)]);
    }
    if (parts.length) staticGeos.push(mergeColored(parts));
    stats.tuftParts = parts.length;
  }

  // Arch + cave rock, moss pads, fallen rocks: one static mesh.
  if (flags.arches) {
    const t0 = performance.now();
    const strata = [0x6b6f6a, 0x83877e, 0x74786f, 0x979b90].map((h) => new THREE.Color(h));
    const wet = new THREE.Color(0x3f4a42), algae = new THREE.Color(0x4a6b4a);
    const mossA = new THREE.Color(0x7fae4a), mossB = new THREE.Color(0x3f7a3a), grassTop = new THREE.Color(0x7fc95e);
    const colorAt = (x, y, z) => {
      const band = Math.abs(Math.floor(y * 1.15 + noise(x * 0.2, 0, z * 0.2) * 1.6)) % 4;
      let c = strata[band].clone();
      const facet = 0.92 + noise(x * 1.4, y * 1.4, z * 1.4) * 0.16;
      c.multiplyScalar(facet);
      // Interior of capsule tunnels reads deep dark (distance inside).
      const dArch = capsuleSDF(x, y, z, ARCH.capA, ARCH.capB, ARCH.capR);
      const dCave = Math.min(capsuleSDF(x, y, z, CAVE.capA, CAVE.capB, CAVE.capR),
        Math.hypot(x - CAVE.chamber[0], y - CAVE.chamber[1], z - CAVE.chamber[2]) - CAVE.chamberR);
      const inside = Math.min(dArch, dCave);
      if (inside < 0.9) c.multiplyScalar(0.35 + 0.65 * smooth01(inside / 0.9));
      if (y < seaY + 0.55) c.lerp(algae, smooth01((seaY + 0.55 - y) / 0.7) * 0.75);
      if (y < seaY + 0.18) c.lerp(wet, 0.6);
      // Moss: fbm patch x north-facing x near-water wet zone.
      const patchM = noise(x * 0.55, y * 0.28, z * 0.55);
      const north = clamp01((-z - 2) / 14) + (x > 18 ? 0.45 : 0); // cave cliff + arch north face
      const mossK = smooth01((patchM - 0.52) / 0.22) * clamp01(0.25 + north) * (y > seaY + 0.3 ? 1 : 0.3);
      if (mossK > 0) c.lerp(patchM > 0.68 ? mossA : mossB, mossK * 0.8);
      if (y > 3.1) c.lerp(grassTop, smooth01((y - 3.1) / 1.1) * 0.75);
      return c;
    };
    const sdf = (x, y, z) => rockSDF(x, y, z, noise);
    staticGeos.push(surfaceNets(sdf, colorAt, [-30, -2.6, 6.5], [-17, 5.6, 18.5], 0.9));
    staticGeos.push(surfaceNets(sdf, colorAt, [19.5, -2.6, -12.5], [30.5, 6.2, 0.5], 0.9));
    // Moss pads + fallen rocks baked in (no extra call).
    const parts = [];
    let pads = 0, guard = 0;
    while (pads < 80 && guard++ < 6000) {
      const R = rand() < 0.5 ? ARCH : CAVE;
      const x = R.c[0] + (rand() * 2 - 1) * R.r[0], z = R.c[2] + (rand() * 2 - 1) * R.r[2];
      const y = seaY + 0.5 + rand() * 4.2;
      if (Math.abs(sdf(x, y, z)) > 0.42) continue;
      const e = 0.35;
      const gy = sdf(x, y + e, z) - sdf(x, y - e, z);
      if (gy < 0.12) continue; // up-facing ledges only
      const s = 0.22 + rand() * 0.38;
      parts.push([new THREE.IcosahedronGeometry(s, 0), pads % 3 ? 0x5d9a4a : 0x7fae4a,
        M4(x, y - 0.05, z, 0, rand() * 3, 0, 1, 0.45, 1)]);
      pads++;
    }
    for (let i = 0; i < 30; i++) {
      const R = rand() < 0.5 ? ARCH : CAVE;
      const a = rand() * Math.PI * 2, rr = Math.max(R.r[0], R.r[2]) + 0.4 + rand() * 2.2;
      const x = R.c[0] + Math.cos(a) * rr, z = R.c[2] + Math.sin(a) * rr;
      const s = 0.28 + rand() * 0.6;
      parts.push([new THREE.DodecahedronGeometry(s, 0), i % 4 ? 0x83877e : 0x5d7a52,
        M4(x, seaY + s * 0.25, z, rand() * 3, rand() * 3, 0, 1, 0.75, 1)]);
    }
    staticGeos.push(mergeColored(parts));
    stats.archBakeMs = Math.round(performance.now() - t0);
    stats.mossPads = pads;
  }

  if (staticGeos.length) {
    const mesh = new THREE.Mesh(mergeGeos(staticGeos), vcMat(paper));
    mesh.name = 'landforms-static';
    mesh.frustumCulled = false;
    group.add(mesh);
    stats.staticTris = mesh.geometry.attributes.position.count / 3;
  }

  // Tiered waterfall: lake outflow west slope -> sea. Five tiers,
  // monotonic path, pool disc + foam ring each tier.
  const foamGeos = [];
  if (flags.waterfall) {
    const path = [];
    const A = [-13.6, -8.8], B = [-19.6, -4.2];
    let prevY = Infinity;
    for (let i = 0; i <= 20; i++) {
      const t = i / 20;
      const x = A[0] + (B[0] - A[0]) * t + Math.sin(t * 5.2) * 0.7;
      const z = A[1] + (B[1] - A[1]) * t + Math.cos(t * 4.1) * 0.5;
      let y = Math.max(heightAt(x, z), seaY + 0.06);
      y = Math.min(y, prevY - 0.02); // forced monotonic descent
      prevY = y;
      path.push({ x, y: y + 0.07, z, w: 0.55 + t * 0.85 });
    }
    const lag = new THREE.Color(0x2bb8b0), pale = new THREE.Color(0xbfeee8), deep = new THREE.Color(0x1f9e97);
    const waterGeos = [ribbonGeo(path, (t) => deep.clone().lerp(lag, t).lerp(pale, Math.pow(Math.abs(Math.sin(t * Math.PI * 5)), 3) * 0.55))];
    for (let tier = 0; tier < 5; tier++) {
      const p = path[3 + tier * 4];
      const pool = new THREE.CircleGeometry(0.75 + tier * 0.16, 10);
      pool.rotateX(-Math.PI / 2);
      pool.translate(p.x, p.y + 0.015, p.z);
      const pc = [];
      const c = lag.clone().lerp(pale, 0.25);
      for (let i = 0; i < pool.attributes.position.count; i++) pc.push(c.r, c.g, c.b);
      pool.setAttribute('color', new THREE.Float32BufferAttribute(pc, 3));
      waterGeos.push(pool);
      foamGeos.push(foamRing(p.x, p.y + 0.03, p.z, 0.58 + tier * 0.16, 0.98 + tier * 0.16, { sides: 14, color: foamC }));
    }
    const water = new THREE.Mesh(mergeGeos(waterGeos), wet(vcMat(paper, { double: true }), { scale: 0.3, lean: 0.3, rough: 0.16, key: 'fall' }));
    water.name = 'waterfall';
    water.frustumCulled = false;
    group.add(water);
    stats.waterfallTiers = 5;
  }
  // Foam flecks: tombolo saddle waterline + arch/cave bases + platform rim.
  {
    const fleck = (x, z, r) => {
      foamGeos.push(foamRing(x, seaY + 0.05, z, r * 0.72, r * 1.06, { color: foamC }));
    };
    if (flags.tombolo) for (let i = 0; i < 9; i++) {
      const [bx, bz] = bez(TOMBOLO, 0.25 + i * 0.07);
      fleck(bx + (rand() - 0.5) * 3.4, bz + (rand() - 0.5) * 3.4, 0.7 + rand() * 0.9);
    }
    if (flags.arches) { fleck(ARCH.c[0], ARCH.c[2], 5.6); fleck(CAVE.c[0] - 1, CAVE.c[2], 5.2); }
    if (flags.platform) fleck(TOMBOLO.islet[0], TOMBOLO.islet[1], 5.9);
    if (foamGeos.length) {
      const foamMat = vcMat(paper, { opacity: 0.62, double: true });
      foamMat.depthWrite = false;
      const foam = new THREE.Mesh(mergeGeos(foamGeos), foamMat);
      foam.name = 'landforms-foam';
      foam.renderOrder = 3;
      foam.frustumCulled = false;
      group.add(foam);
    }
  }
  return { group, stats };
}
