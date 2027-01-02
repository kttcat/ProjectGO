// 49-habitat: island habitat layer (2026-12-18 big-island ticket).
// Three prototype lines integrated into the game body:
//  - microclimate: analytic climate field (SE summer monsoon facing,
//    moisture / salt / dry) baked at generation time into ground
//    vertex tint (40-gfx reads climate()) and outer-ring vegetation
//    scatter by zone. Zero runtime cost after build.
//  - coastal ecology: intertidal oyster/barnacle clusters + tide
//    pools, salt-spray scrub, pandanus (prop roots + spiral strap
//    leaves, 24 leaves x 3 segments = half the prototype cost),
//    miscanthus tufts on the dry leeward side, coastal pines on the
//    windward slope, awash shallow-reef coral + seagrass SE offshore
//    (game sea is opaque paper, so reef heads break the surface
//    instead of reading through translucent water — design decision).
//  - seabirds (Hong Kong locals, no gulls): 2 black kites circling
//    the sea-stack cluster, 5 little egrets (black beak/legs, yellow
//    feet) perched on stacks + wading the SE shore. Night: kites
//    roost on stack tops, egrets stand still. 5 InstancedMesh,
//    20 Hz matrix writes, same convention as 43-doves.
// Everything is visual-only: no econ, no save data, deterministic
// from the island seed. Rollbacks are caller flags (?noclimate=1
// uniform scatter, ?nocoastal=1, ?noseabirds=1 in 40-gfx).
import * as THREE from 'three';
import { mulberry32 } from './00-util.js';
import { inDiamondClearing } from './62-diamond.js';

const clamp01 = (v) => Math.min(1, Math.max(0, v));

// Inland lake (uyu 2026-12-18 correction: lagoon colour #2bb8b0 as
// an island lake, not a sea band — sea keeps its Beer banding).
// NW outer ring at the west range foot, clear of village / river /
// expansion clusters / approach. Irregular shoreline via angular
// radius warp; 40-gfx heightAt depresses a bowl with the same spec
// so water, apron and scatter landings agree. Big-island only
// (?nobigisland=1 removes it; ?nolake=1 rolls back lake alone).
export const LAKE = { x: -10.5, z: -9.5, r: 3.1 };
export function lakeRadiusAt(th) {
  return LAKE.r * (1 + 0.20 * Math.sin(3 * th + 1.2)
    + 0.12 * Math.sin(5 * th + 4.0) + 0.07 * Math.sin(8 * th + 0.5));
}
const smooth01 = (t) => { t = clamp01(t); return t * t * (3 - 2 * t); };

// Microclimate field. Wind source SE (+x,+z) summer monsoon, fixed at
// generation (seasonal switch would need a re-bake; not this ticket).
// Adapted from the R=30 prototype to the game island: radius is
// normalised by topR, slope penalty lowered because the coastal
// range flank is steep (slope > 1) and must still read windward-lush.
export function createClimate({ heightAt, topR }) {
  const WIND = { x: Math.SQRT1_2, z: Math.SQRT1_2 };
  function climate(x, z) {
    const h = heightAt(x, z);
    const rn = Math.hypot(x, z) / topR;
    const e = 0.9;
    const gx = (heightAt(x + e, z) - heightAt(x - e, z)) / (2 * e);
    const gz = (heightAt(x, z + e) - heightAt(x, z - e)) / (2 * e);
    const slope = Math.hypot(gx, gz);
    const facing = slope > 0.02 ? (-gx * WIND.x - gz * WIND.z) / slope : 0;
    // Directional exposure: the game island top is mostly flat
    // (prototype had a ridge), so slope facing alone zones nothing
    // on the outer ring — SE side of the island is wetter, NW
    // drier, even where flat. Measured fix: lush/dry placed counts
    // were 2/2 without this term.
    const r = Math.hypot(x, z);
    const exposure = r > 0.01 ? (x * WIND.x + z * WIND.z) / r : 0;
    const moisture = clamp01(0.50 + 0.42 * facing + 0.18 * exposure
      - 0.02 * h + 0.22 * Math.max(0, 1 - rn * 1.1) - 0.05 * slope);
    const salt = clamp01((rn - 0.72) * 3.4) * clamp01(1.25 - h / 2.2);
    const dry = clamp01(0.34 + 0.08 * h - 0.34 * facing - 0.20 * exposure);
    return { h, rn, facing, moisture, salt, dry, slope };
  }
  function zoneOf(c) {
    if (c.h < 0.12 && c.rn > 0.84) return 'wetshore'; // mangrove fringe
    if (c.salt > 0.30) return 'salt'; // salt-spray scrub / pandanus
    if (c.moisture > 0.58) return 'lush'; // windward dense canopy
    if (c.dry > 0.55 || c.moisture < 0.36) return 'dry'; // leeward miscanthus
    return 'mixed';
  }
  return { climate, zoneOf };
}

// Merge coloured parts [geo, color, matrix] into one vertex-colour
// geometry (43-doves shape, kept local).
function mergeColored(parts) {
  let total = 0;
  const prepared = parts.map(([geo, color, matrix]) => {
    const g = geo.index ? geo.toNonIndexed() : geo;
    g.applyMatrix4(matrix);
    total += g.attributes.position.count;
    return { g, c: new THREE.Color(color) };
  });
  const P = new Float32Array(total * 3), N = new Float32Array(total * 3), C = new Float32Array(total * 3);
  let o = 0;
  for (const { g, c } of prepared) {
    const n = g.attributes.position.count;
    P.set(g.attributes.position.array, o * 3);
    if (g.attributes.normal) N.set(g.attributes.normal.array, o * 3);
    for (let i = 0; i < n; i++) { C[(o + i) * 3] = c.r; C[(o + i) * 3 + 1] = c.g; C[(o + i) * 3 + 2] = c.b; }
    o += n;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
  return out;
}
const M4 = (x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) =>
  new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
    new THREE.Vector3(sx, sy, sz));
// Cylinder between two points (trunks, prop roots).
function limb(a, b, r0, r1, color, radial = 5) {
  const d = new THREE.Vector3().subVectors(b, a), len = d.length();
  const g = new THREE.CylinderGeometry(r1, r0, len, radial);
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5),
    new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()),
    new THREE.Vector3(1, 1, 1));
  return [g, color, m];
}
// Strap leaf: drooping arc strip with V-fold, 3 segments (prototype
// 5; halved cost per coastal report), length along +Z.
function leafGeo(L, W, droop) {
  const seg = 3, P = [], idx = [];
  for (let i = 0; i <= seg; i++) {
    const t = i / seg, z = t * L;
    const y = Math.sin(t * Math.PI * 0.55) * L * 0.34 - droop * t * t * L;
    const w = W * (1 - t * 0.85) * Math.sin(Math.min(1, t * 3) * Math.PI / 2);
    P.push(-w, y - 0.05, z, 0, y + 0.06, z, w, y - 0.05, z);
  }
  for (let i = 0; i < seg; i++) {
    const a = i * 3;
    for (const [u, v, w2] of [[a, a + 3, a + 1], [a + 1, a + 3, a + 4], [a + 1, a + 4, a + 2], [a + 2, a + 4, a + 5]]) idx.push(u, v, w2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
// Pandanus: 8 splayed prop roots, leaning trunk, spiral phyllotaxis
// crown (golden angle, 24 leaves, outer tiers droop lower), orange
// syncarp fruit. The silhouette uyu asked to keep readable.
function pandanusGeo() {
  const parts = [];
  const top = new THREE.Vector3(0.32, 2.45, 0);
  parts.push(limb(new THREE.Vector3(0, 0.85, 0), top, 0.16, 0.12, 0x8a7a63));
  for (let i = 0; i < 8; i++) {
    const a = i / 8 * Math.PI * 2 + 0.3;
    parts.push(limb(
      new THREE.Vector3(Math.cos(a) * 0.9, -0.3, Math.sin(a) * 0.9),
      new THREE.Vector3(Math.cos(a) * 0.13, 1.1, Math.sin(a) * 0.13),
      0.05, 0.04, 0x9a8a70, 4));
  }
  const greens = [0x2e7d46, 0x3c9950, 0x27703c, 0x4da85c];
  for (let i = 0; i < 24; i++) {
    const a = i * 2.39996, tier = i / 24;
    parts.push([leafGeo(2.4 - tier * 0.65, 0.17, 0.55 + tier * 0.5), greens[i % 4],
      M4(top.x, top.y + 0.12 - tier * 0.35, top.z, -0.15 - tier * 0.75, a, 0)]);
  }
  parts.push([new THREE.IcosahedronGeometry(0.23, 0), 0xd96c2c, M4(top.x + 0.38, top.y - 0.35, 0.24)]);
  return mergeColored(parts);
}
// Coastal pine: wind-pruned leaning trunk, three flattened canopy tiers.
function pineGeo() {
  const parts = [limb(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.48, 3.2, 0), 0.15, 0.08, 0x7a5c42)];
  [[0.52, 3.3, 1.8], [0.72, 3.9, 1.38], [0.86, 4.4, 0.9]].forEach(([x, y, r], i) => {
    parts.push([new THREE.ConeGeometry(r, 0.52, 7), [0x2c6b3e, 0x35784a, 0x2c6b3e][i],
      M4(x, y, 0, 0, i * 0.7, 0.06)]);
  });
  return mergeColored(parts);
}
// Salt-spray scrub: three wind-flattened blobs.
function scrubGeo() {
  return mergeColored([
    [new THREE.IcosahedronGeometry(0.8, 0), 0x5d8a4e, M4(0, 0.4, 0, 0, 0, 0, 1, 0.62, 1)],
    [new THREE.IcosahedronGeometry(0.56, 0), 0x6f9a5e, M4(0.52, 0.32, 0.18, 0, 1.6, 0, 1, 0.62, 1)],
    [new THREE.IcosahedronGeometry(0.5, 0), 0x527f45, M4(-0.48, 0.28, -0.14, 0, -1.4, 0, 1, 0.62, 1)],
  ]);
}
// Miscanthus tuft: gold blades + pale plumes (dry leeward zone).
function miscTuftGeo(rand) {
  const parts = [];
  for (let i = 0; i < 7; i++) {
    const a = rand() * Math.PI * 2, r = rand() * 0.28;
    parts.push([new THREE.ConeGeometry(0.085, 1.45, 4), i % 3 ? 0xd9c078 : 0xe8ddb0,
      M4(Math.cos(a) * r, 0.68, Math.sin(a) * r, (rand() - 0.5) * 0.5, a, (rand() - 0.5) * 0.5)]);
  }
  return mergeColored(parts);
}
// Mangrove: dark cone canopy on a short trunk (wet-shore fringe).
function mangroveGeo() {
  return mergeColored([
    [new THREE.CylinderGeometry(0.07, 0.1, 0.7, 5), 0x6b5a48, M4(0, 0.3, 0)],
    [new THREE.ConeGeometry(0.85, 1.5, 6), 0x1f6b4a, M4(0, 1.25, 0)],
    [new THREE.ConeGeometry(0.58, 1.0, 6), 0x27795a, M4(0.3, 1.7, 0.15)],
  ]);
}
function oysterGeo() {
  return mergeColored([
    [new THREE.IcosahedronGeometry(0.3, 0), 0xcfc8b4, M4(0, 0.08, 0, 0, 0, 0, 1, 0.55, 1)],
    [new THREE.IcosahedronGeometry(0.19, 0), 0xb8b09a, M4(0.28, 0.13, 0.14, 0, 1, 0, 1, 0.6, 1)],
  ]);
}
function coralGeo(rand) {
  const cols = [0xc98a72, 0xbf7d84, 0xd9b878, 0x8f86a8];
  const parts = [];
  for (let i = 0; i < 5; i++) {
    parts.push([new THREE.IcosahedronGeometry(0.34 + rand() * 0.3, 0), cols[i % 4],
      M4((rand() - 0.5) * 1.3, 0.22, (rand() - 0.5) * 1.3, 0, rand() * 3, 0, 1, 0.72, 1)]);
  }
  return mergeColored(parts);
}
// Black kite: dark brown, forked tail, long broad wings, pale
// underwing patch. Forward +z.
function kiteBodyGeo() {
  return mergeColored([
    [new THREE.ConeGeometry(0.32, 1.7, 6), 0x5a4230, M4(0, 0, 0, Math.PI / 2, 0, 0)],
    [new THREE.SphereGeometry(0.26, 6, 5), 0x6b5138, M4(0, 0.08, 0.95)],
    [new THREE.ConeGeometry(0.09, 0.34, 4), 0x2e2a26, M4(0, 0.02, 1.28, Math.PI / 2.3, 0, 0)],
    [new THREE.BoxGeometry(0.62, 0.06, 0.85), 0x4c3826, M4(-0.2, 0, -1.05, 0, 0.38, 0)],
    [new THREE.BoxGeometry(0.62, 0.06, 0.85), 0x4c3826, M4(0.2, 0, -1.05, 0, -0.38, 0)],
  ]);
}
function kiteWingGeo() { // +x out; left wing mirrors via negative scale
  return mergeColored([
    [new THREE.BoxGeometry(2.5, 0.07, 1.05), 0x5a4230, M4(1.25, 0, -0.05, 0, -0.1, 0)],
    [new THREE.BoxGeometry(1.5, 0.06, 0.72), 0x4c3826, M4(3.1, 0, -0.42, 0, -0.34, 0)],
    [new THREE.BoxGeometry(1.6, 0.05, 0.5), 0x8a7355, M4(1.5, -0.045, 0.1, 0, -0.08, 0)],
  ]);
}
// Little egret: white S-neck body, black dagger beak; legs separate
// mesh so wading step can swing them. Origin at body centre, feet
// at y=-1.73 (unscaled).
function egretBodyGeo() {
  return mergeColored([
    [new THREE.SphereGeometry(0.55, 7, 5), 0xf7f5ee, M4(0, 0, 0, 0, 0, 0, 0.78, 0.72, 1.35)],
    [new THREE.CylinderGeometry(0.11, 0.15, 0.95, 5), 0xf7f5ee, M4(0, 0.5, 0.62, 0.5, 0, 0)],
    [new THREE.CylinderGeometry(0.09, 0.11, 0.8, 5), 0xffffff, M4(0, 1.05, 0.78, -0.35, 0, 0)],
    [new THREE.SphereGeometry(0.21, 6, 5), 0xffffff, M4(0, 1.42, 0.95, 0, 0, 0, 0.8, 0.85, 1.25)],
    [new THREE.ConeGeometry(0.07, 0.85, 4), 0x22201c, M4(0, 1.4, 1.55, Math.PI / 2, 0, 0)],
    [new THREE.BoxGeometry(0.5, 0.07, 0.8), 0xe9e6da, M4(0, 0.12, -0.85, 0.35, 0, 0)],
  ]);
}
function egretLegsGeo() {
  return mergeColored([
    [new THREE.CylinderGeometry(0.045, 0.045, 1.5, 4), 0x22201c, M4(-0.18, -0.95, 0.05)],
    [new THREE.CylinderGeometry(0.045, 0.045, 1.5, 4), 0x22201c, M4(0.18, -0.95, -0.05)],
    [new THREE.BoxGeometry(0.3, 0.06, 0.42), 0xf2c230, M4(-0.18, -1.7, 0.14)], // yellow feet
    [new THREE.BoxGeometry(0.3, 0.06, 0.42), 0xf2c230, M4(0.18, -1.7, 0.04)],
  ]);
}

export function createHabitat({ paper, water: wet = (m) => m, riverMouth = () => 1, heightAt, terrain, climate, seed, stackTops, island, flags }) {
  const { topR, baseR, seaY } = terrain;
  const group = new THREE.Group();
  group.name = 'habitat';
  const rand = mulberry32((seed * 2654435761 + 49) | 0);
  const vegMat = paper(0xffffff);
  vegMat.vertexColors = true;
  const stats = { placed: {}, zones: {} };
  const areaK = Math.pow(topR / 18.2, 2); // design counts = big island; ?nobigisland scales down
  const N = (n) => Math.max(4, Math.round(n * areaK));

  // Exclusions shared by land scatter: river band, approach path,
  // shrine view corridor extension (tall items only), road arms.
  const plotSpots = island ? [...island.trees, ...island.bushes] : [];
  const blocked = (x, z, tall) => {
    if (Math.abs(z - 7.2) < 1.5 && Math.abs(x) < 13) return true; // river
    if (riverMouth(x, z) < 0.1) return true; // and its last stretch to the sea
    if (Math.abs(x - 3.5) < 1.0 && z > 3.5) return true; // approach
    if (tall && Math.abs(x - 3.5) < 2.2 && z > 10) return true; // shrine corridor
    if (Math.abs(z) < 0.9 && Math.abs(x) < 10) return true; // road arms
    // Keep clear of gameplay plots (expansion clusters reach r~11,
    // far-bank trees z~11): habitat is decor, never on a plot.
    for (const p of plotSpots) if (Math.hypot(x - p.x, z - p.z) < 1.15) return true;
    if (flags.lake && Math.hypot(x - LAKE.x, z - LAKE.z) < LAKE.r * 1.02) return true; // not in the lake
    // Diamond Hill clearing (62-diamond): no habitat scatter inside
    // r5.4; framing pines are placed explicitly by 62-diamond.
    if (flags.diamond && inDiamondClearing(x, z)) return true;
    return false;
  };
  // Cliff arc (40-gfx basalt blocks, S..SW..W..NW): intertidal items
  // there would embed inside the blocks.
  const onCliffArc = (x, z) => {
    const th = Math.atan2(z, x);
    return th > Math.PI * 0.5 && th < Math.PI * 1.2;
  };

  function scatter(geo, mat, n, test, sMin, sMax, opts = {}) {
    const im = new THREE.InstancedMesh(geo, mat, n);
    im.frustumCulled = false;
    const dummy = new THREE.Object3D(), UP = new THREE.Vector3(0, 1, 0), up = new THREE.Vector3(), tilt = new THREE.Quaternion();
    const col = new THREE.Color();
    let placed = 0, guard = 0;
    const rIn = opts.rIn ?? 10.5, rOut = opts.rOut ?? (topR - 0.6);
    while (placed < n && guard++ < n * 80) {
      const th = rand() * Math.PI * 2;
      const rr = Math.sqrt(rIn * rIn + rand() * (rOut * rOut - rIn * rIn));
      const x = Math.cos(th) * rr, z = Math.sin(th) * rr;
      if (blocked(x, z, opts.tall)) continue;
      const c = climate.climate(x, z);
      if (flags.climate && !test(c, x, z)) continue;
      if (!flags.climate && opts.hard && !opts.hard(c, x, z)) continue;
      const s = sMin + rand() * (sMax - sMin);
      dummy.position.set(x, (opts.y ? opts.y(c, x, z) : c.h) + (opts.yOff || 0), z);
      dummy.rotation.set(0, rand() * Math.PI * 2, 0);
      dummy.scale.set(s, s * (0.9 + rand() * 0.25), s);
      if (opts.lie) { // flat things lie on the slope instead of cutting into it
        const e = 0.6 * s;
        up.set(heightAt(x - e, z) - heightAt(x + e, z), 2 * e, heightAt(x, z - e) - heightAt(x, z + e)).normalize();
        if (up.y < 0.955) continue; // water does not stand on a slope
        dummy.quaternion.premultiply(tilt.setFromUnitVectors(UP, up));
      }
      dummy.updateMatrix();
      im.setMatrixAt(placed, dummy.matrix);
      if (opts.color) { opts.color(col, c); im.setColorAt(placed, col); }
      if (flags.climate && opts.zoneStat) {
        const zn = climate.zoneOf(c);
        stats.zones[zn] = (stats.zones[zn] || 0) + 1;
      }
      placed++;
    }
    im.count = placed;
    im.instanceMatrix.needsUpdate = true;
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
    group.add(im);
    return placed;
  }

  // --- climate-zone outer-ring vegetation (fills the 1.35x ring) ---
  // Canopy: lush + mixed share one InstancedMesh, instance colour
  // carries the zone (deep windward green vs lighter mixed).
  const canopyGeo = new THREE.IcosahedronGeometry(0.72, 0);
  canopyGeo.scale(1, 0.85, 1); canopyGeo.translate(0, 0.95, 0);
  const canopyMat = paper(0xffffff);
  stats.placed.canopy = scatter(canopyGeo, canopyMat, N(170),
    (c) => { const z = climate.zoneOf(c); return z === 'lush' || z === 'mixed'; },
    0.65, 1.1, {
      tall: true, zoneStat: true,
      hard: (c) => c.h > 0.05,
      color: (col, c) => col.setHex(climate.zoneOf(c) === 'lush' ? 0x2f7d3a : 0x5d9a4a)
        .offsetHSL(0, 0, (rand() - 0.5) * 0.05),
    });
  stats.placed.mangrove = scatter(mangroveGeo(), vegMat, N(64),
    (c) => climate.zoneOf(c) === 'wetshore', 0.55, 0.95,
    { rIn: topR * 0.82, zoneStat: true, hard: (c) => c.h < 0.35 });
  stats.placed.scrub = scatter(scrubGeo(), vegMat, N(120),
    (c) => climate.zoneOf(c) === 'salt', 0.6, 1.1,
    { rIn: topR * 0.68, zoneStat: true, hard: (c) => c.h > 0.05 });
  stats.placed.miscanthus = scatter(miscTuftGeo(rand), vegMat, N(150),
    (c) => climate.zoneOf(c) === 'dry', 0.8, 1.3,
    { zoneStat: true, hard: (c) => c.h > 0.05 });

  // --- coastal ecology set ---
  if (flags.coastal) {
    const pandMat = paper(0xffffff);
    pandMat.vertexColors = true;
    pandMat.side = THREE.DoubleSide; // strap leaves read from below
    stats.placed.pandanus = scatter(pandanusGeo(), pandMat, N(30),
      (c) => c.salt > 0.25 && c.h > 0.1 && c.h < 1.8, 0.6, 0.9,
      { tall: true, rIn: topR * 0.78, hard: (c) => c.h > 0.05 && c.h < 2.2 });
    stats.placed.pine = scatter(pineGeo(), vegMat, N(24),
      (c) => c.moisture > 0.5 && c.salt < 0.6 && c.h > 0.25, 0.7, 1.05,
      { tall: true, hard: (c) => c.h > 0.2 });
    // Intertidal: oyster/barnacle clusters + tide pools on the slope
    // band (height-keyed, same bands as the skirt vertex tint).
    stats.placed.oyster = scatter(oysterGeo(), vegMat, N(100),
      (c, x, z) => c.h > seaY + 0.55 && c.h < seaY + 1.45 && !onCliffArc(x, z),
      0.6, 1.2, { rIn: topR - 0.4, rOut: baseR + 0.3, hard: (c, x, z) => !onCliffArc(x, z) });
    const poolMat = paper(0x7fc4c9);
    poolMat.transparent = true; poolMat.opacity = 0.85;
    wet(poolMat, { scale: 0.3, lean: 0.2, rough: 0.14, key: 'pool' });
    const poolGeo = new THREE.CircleGeometry(0.85, 9);
    poolGeo.rotateX(-Math.PI / 2);
    stats.placed.pools = scatter(poolGeo, poolMat, N(28),
      (c, x, z) => c.h > seaY + 0.75 && c.h < seaY + 1.35 && !onCliffArc(x, z),
      0.6, 1.4, { rIn: topR - 0.4, rOut: baseR + 0.2, yOff: 0.05, lie: true, hard: (c, x, z) => !onCliffArc(x, z) });
    // Shallow reef SE offshore: coral heads awash + seagrass tips.
    const reefTest = (c, x, z) => x > 2 && z > 2 && !onCliffArc(x, z);
    stats.placed.coral = scatter(coralGeo(rand), vegMat, N(48), reefTest, 0.6, 1.0,
      { rIn: baseR + 1.2, rOut: baseR + 6.5, y: () => seaY - 0.55, hard: reefTest });
    const grassGeo = mergeColored([
      [new THREE.ConeGeometry(0.5, 0.85, 6), 0x2f6b4f, M4(0, 0.15, 0, 0, 0, 0, 1, 0.6, 1)],
    ]);
    stats.placed.seagrass = scatter(grassGeo, vegMat, N(130), reefTest, 0.7, 1.2,
      { rIn: baseR + 0.4, rOut: baseR + 5.5, y: () => seaY - 0.4, hard: reefTest });
  }

  // --- inland lake: #2bb8b0 water + wet-sand/grass shore apron ---
  if (flags.lake) {
    const waterY = heightAt(LAKE.x, LAKE.z) + 0.26; // bowl bottom + depth
    // Water: irregular disc, vertex colour deep centre -> lagoon ->
    // pale edge. Flat surface; terrain bowl (heightAt) holds it.
    const waterGeo = new THREE.RingGeometry(0.01, 1, 72, 6);
    waterGeo.rotateX(-Math.PI / 2);
    {
      const wp = waterGeo.attributes.position, wc = [];
      const deep = new THREE.Color(0x1f9e97), lag = new THREE.Color(0x2bb8b0);
      const edge = new THREE.Color(0x8fe0d6);
      for (let i = 0; i < wp.count; i++) {
        const lx = wp.getX(i), lz = wp.getZ(i);
        const th = Math.atan2(lz, lx), rr = Math.hypot(lx, lz);
        const R = lakeRadiusAt(th);
        wp.setX(i, Math.cos(th) * rr * R);
        wp.setZ(i, Math.sin(th) * rr * R);
        wp.setY(i, 0);
        const c = deep.clone().lerp(lag, smooth01(rr / 0.55))
          .lerp(edge, smooth01((rr - 0.78) / 0.22));
        wc.push(c.r, c.g, c.b);
      }
      waterGeo.setAttribute('color', new THREE.Float32BufferAttribute(wc, 3));
    }
    const waterMat = paper(0xffffff);
    waterMat.vertexColors = true;
    wet(waterMat, { scale: 0.45, lean: 0.24, rough: 0.14, key: 'lake' });
    const water = new THREE.Mesh(waterGeo, waterMat);
    water.position.set(LAKE.x, waterY, LAKE.z);
    water.name = 'lake-water';
    group.add(water);
    // Shore apron: follows heightAt, wet sand at the waterline
    // grading to grass at the rim so the shoreline has no hard edge.
    const apronGeo = new THREE.RingGeometry(0.9, 1.24, 72, 5);
    apronGeo.rotateX(-Math.PI / 2);
    {
      const ap = apronGeo.attributes.position, ac = [];
      const wetSand = new THREE.Color(0xc9ae7e), drySand = new THREE.Color(0xe6d29a);
      const grass = new THREE.Color(0x7fc95e);
      for (let i = 0; i < ap.count; i++) {
        const lx = ap.getX(i), lz = ap.getZ(i);
        const th = Math.atan2(lz, lx), rr = Math.hypot(lx, lz);
        const R = lakeRadiusAt(th);
        const wx = LAKE.x + Math.cos(th) * rr * R;
        const wz = LAKE.z + Math.sin(th) * rr * R;
        const h = heightAt(wx, wz);
        ap.setX(i, wx); ap.setZ(i, wz); ap.setY(i, Math.max(h, waterY - 0.04) + 0.02);
        const c = wetSand.clone()
          .lerp(drySand, smooth01((h - waterY) / 0.18))
          .lerp(grass, smooth01((h - waterY - 0.12) / 0.3));
        ac.push(c.r, c.g, c.b);
      }
      apronGeo.setAttribute('color', new THREE.Float32BufferAttribute(ac, 3));
    }
    const apronMat = paper(0xffffff);
    apronMat.vertexColors = true;
    const apron = new THREE.Mesh(apronGeo, apronMat);
    apron.name = 'lake-apron';
    group.add(apron);
    stats.lake = { x: LAKE.x, z: LAKE.z, r: LAKE.r, waterY: +waterY.toFixed(2) };
  }

  // --- seabirds: black kites + little egrets ---
  let updateBirds = null;
  if (flags.seabirds) {
    const NK = 2, NE = 5, KS = 0.55, ES = 0.45;
    const kiteB = new THREE.InstancedMesh(kiteBodyGeo(), vegMat, NK);
    const kiteWL = new THREE.InstancedMesh(kiteWingGeo(), vegMat, NK);
    const kiteWR = new THREE.InstancedMesh(kiteWingGeo(), vegMat, NK);
    const egB = new THREE.InstancedMesh(egretBodyGeo(), vegMat, NE);
    const egL = new THREE.InstancedMesh(egretLegsGeo(), vegMat, NE);
    for (const m of [kiteB, kiteWL, kiteWR, egB, egL]) {
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.frustumCulled = false;
      group.add(m);
    }
    // Perch points: stack tops from 40-gfx (fallback: shore rocks).
    const tops = (stackTops && stackTops.length)
      ? stackTops
      : [{ x: -19, y: seaY + 5.2, z: -26 }, { x: -15.5, y: seaY + 6.2, z: -31.5 }, { x: -24.5, y: seaY + 3.6, z: -20.5 }];
    const centre = tops.reduce((a, p) => ({ x: a.x + p.x / tops.length, z: a.z + p.z / tops.length }), { x: 0, z: 0 });
    // Egret wading spots: SE-S shore arc, feet in the shallows.
    const wade = [0.18, 0.32, 0.46].map((f) => {
      const th = f * Math.PI, r = baseR - 0.15;
      return { x: Math.cos(th) * r, z: Math.sin(th) * r, th };
    });
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
    const pos = new THREE.Vector3(), scl = new THREE.Vector3();
    const setInst = (im, i, x, y, z, ry, rx = 0, rz = 0, s = 1, mirror = 1) => {
      e.set(rx, ry, rz, 'YXZ'); q.setFromEuler(e);
      pos.set(x, y, z); scl.set(mirror * s, s, s);
      m4.compose(pos, q, scl);
      im.setMatrixAt(i, m4);
    };
    const lerpAngle = (a, b, k) => {
      let d = (b - a) % (Math.PI * 2);
      if (d > Math.PI) d -= Math.PI * 2;
      if (d < -Math.PI) d += Math.PI * 2;
      return a + d * k;
    };
    let lastWrite = -Infinity;
    updateBirds = (nowMs, night) => {
      if (nowMs - lastWrite < 50) return; // 20 Hz, same as doves
      lastWrite = nowMs;
      const t = nowMs / 1000;
      const roost = smooth01((night - 0.35) / 0.35); // 0 day .. 1 night
      for (let i = 0; i < NK; i++) {
        const ph = t * (0.24 + i * 0.035) + i * 2.1;
        const R = 9 + i * 5; // wider, separated orbits (was 8/11.2/14.4, three kites one centre)
        const dx = centre.x + Math.cos(ph) * R, dz = centre.z + Math.sin(ph) * R;
        const dy = 10.5 + i * 2.3 + Math.sin(t * 0.5 + i * 2) * 1.4;
        const top = tops[i % tops.length];
        const x = dx + (top.x - dx) * roost;
        const y = dy + (top.y + 0.42 - dy) * roost;
        const z = dz + (top.z - dz) * roost;
        const heading = lerpAngle(-ph, Math.atan2(top.x, top.z), roost);
        const bank = 0.42 * (1 - roost);
        setInst(kiteB, i, x, y, z, heading, 0, bank, KS);
        const glide = Math.max(0, Math.sin(t * 1.4 + i * 2.4)) > 0.86
          ? Math.sin(t * 14 + i) * 0.55 : 0.16;
        const flap = glide * (1 - roost) + (-0.85) * roost; // fold at roost
        setInst(kiteWR, i, x, y, z, heading, 0, bank + flap, KS, 1);
        setInst(kiteWL, i, x, y, z, heading, 0, bank - flap, KS, -1);
      }
      for (let i = 0; i < NE; i++) {
        if (i < 2) { // perched on stack tops, one per stack (was 4 egrets on 3 tops)
          const top = tops[i % tops.length];
          const off = 0;
          const sway = Math.sin(t * 1.1 + i * 1.7) * 0.05 * (1 - roost);
          const ry = i * 1.9 + Math.sin(t * 0.07 + i) * 0.3;
          setInst(egB, i, top.x + off, top.y + 1.73 * ES, top.z + off * 0.5, ry, sway, 0, ES);
          setInst(egL, i, top.x + off, top.y + 1.73 * ES, top.z + off * 0.5, ry, 0, 0, ES);
        } else { // wading the SE shore; still at night
          const w = wade[i - 2];
          const drift = Math.sin(t * 0.14 + i) * 0.8 * (1 - roost);
          const th = w.th + drift / baseR;
          const r = baseR - 0.15 + Math.sin(t * 0.3 + i * 2) * 0.5 * (1 - roost);
          const x = Math.cos(th) * r, z = Math.sin(th) * r;
          const y = seaY - 0.12 + 1.73 * ES;
          const step = Math.sin(t * 2.2 + i * 2.1) * 0.14 * (1 - roost);
          const strike = (Math.max(0, Math.sin(t * 0.9 + i * 2.6)) > 0.93 ? 0.5 : 0) * (1 - roost);
          const ry = -th + Math.PI / 2 + Math.PI; // face along shore, head to water
          setInst(egB, i, x, y, z, ry, strike, step * 0.4, ES);
          setInst(egL, i, x, y, z, ry, 0, step, ES);
        }
      }
      for (const m of [kiteB, kiteWL, kiteWR, egB, egL]) m.instanceMatrix.needsUpdate = true;
    };
    updateBirds(0, 0);
    stats.birds = { kites: NK, egrets: NE };
  }

  return {
    group, stats,
    update(nowMs, night = 0) { if (updateBirds) updateBirds(nowMs, night); },
  };
}
