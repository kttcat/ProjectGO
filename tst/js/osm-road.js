// Ten-tile city (default): the carriageway itself is the baked survey
// ground, so no ribbon is drawn. This file then supplies road names,
// the junction graph and the lane dashes of tiles 4B/4D only. The notes
// below describe the ribbons, which are still drawn with ?tiles=0.
//
// OSM road one-tile trial (?osmroad=0 off, default on): procedural
// road surface from OpenStreetMap centrelines for tile 4D only
// (the spawn tile, raw rect x -375..375 / z 300..900), following
// the hk-drive mechanism study (borrow the mechanism, not assets):
// one centreline dataset drives rendering (offset ribbon mesh),
// the junction node graph (navigation), and road-name display.
//
// Data: tst/osm-full.json (full map, uyu 2026-12-25), built by tools/osm-road/build_osm_tile.py
// from an OSM API extract. (c) OpenStreetMap contributors, ODbL 1.0;
// the credit line is appended under the CSDI credit (same screen,
// separate line) only while this trial is enabled.
//
// Alignment (measured 2026-12-23, sandbox): OSM centrelines vs the
// government road-surface grid (roads.json, INFRA raster, 2m cells).
// Drivable ways (excl. pedestrian/service): 93.7% of 2m samples on
// the government road surface, median distance 0m, mean 0.33m; the
// best global shift (-1m, +1m) gains only +0.7pt, so there is no
// systematic datum offset beyond ~1m (grid resolution). Residual
// offset is definitional: dual carriageways are two one-way
// centrelines offset from the full road centre, and the government
// surface includes pavements/laybys. Pedestrian ways (Avenue of
// Stars) score ~0% because the promenade is not in the INFRA road
// raster -- expected, not misalignment.
//
// Width model: OSM has lanes (179/232 ways in the extract) but no
// width tags, so ribbon width = lanes * 3.3m + 1.2m, class defaults
// when lanes is absent. Government surface is wider (pavements,
// median, laybys): median cross-section 17m vs ribbon ~8-14m, so
// the ribbon reads as carriageway on top of the existing surface,
// with a lighter pavement underlay 3m wider.
//
// Heights: roadHeight() (government road grid) where available,
// else terrainHeight(); ribbon sits +0.08m with polygonOffset so
// it does not z-fight the tile surface. Tunnel / layer<0 ways are
// graph-only (no surface mesh); layer>0 (flyover/bridge) likewise
// until deck heights exist. Default off = no fetch, no DOM, no mesh.
import * as THREE from 'three';
import { scene, params, terrainHeight, roadHeight, roadCollisionState, tilesActive } from './engine.js';
import { model, modelCenter, charPos, loadOsmFull } from './state.js';
import { disposeGroup } from './dispose.js';
import { label } from './icons.js';
import { classifyGround } from './vendor-mapmoor-materials.js'; // trial ?groundmat=1, mapmoor de35dac MIT

const DEFAULT_LANES = {
  primary: 4, secondary: 3, tertiary: 2, residential: 2,
  unclassified: 2, service: 1, primary_link: 1, secondary_link: 1,
  pedestrian: 1, trunk: 4, motorway: 4, living_street: 1,
};
const MAJOR = new Set(['primary', 'secondary', 'tertiary']);

function ribbonWidth(w) {
  if (w.hw === 'pedestrian') return 6;
  const lanes = w.lanes || DEFAULT_LANES[w.hw] || 2;
  return lanes * 3.3 + 1.2;
}

const gapFill = new Map();
const gapKey = (x, z) => Math.round(x / 2) + ',' + Math.round(z / 2);
function heightAt(sx, sz) {
  const rh = roadHeight(sx, sz);
  if (rh !== null && rh !== undefined) return rh;
  const g = gapFill.get(gapKey(sx, sz));
  return g !== undefined ? g : terrainHeight(sx, sz);
}
// Bridge road-grid gaps along a way: lerp between the two known ends.
function fillGaps(line) {
  const s = [];
  for (let i = 0; i + 1 < line.length; i++) {
    const [ax, az] = line[i], [bx, bz] = line[i + 1];
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az)));
    for (let k = 0; k < n; k++) s.push([ax + (bx - ax) * k / n - modelCenter.x, az + (bz - az) * k / n - modelCenter.z]);
  }
  const h = s.map(([x, z]) => roadHeight(x, z));
  let last = -1;
  for (let i = 0; i < h.length; i++) {
    if (h[i] === null) continue;
    if (last >= 0 && i - last > 1) for (let k = last + 1; k < i; k++)
      gapFill.set(gapKey(...s[k]), h[last] + (h[i] - h[last]) * (k - last) / (i - last));
    last = i;
  }
}

// Elevated deck surface height at a centreline point. Shared by the
// deck ribbon and its piers so pier tops cannot drift from the deck
// (2026-12-28 P1: piers used heightAt()+yOff, ignoring both the
// ramp taper and the existing-slab alignment below).
// ramp: 0 at the way ends -> 1 after 25m (caller computes dEnd).
// a: ramp taper ends 25m; b: align existing slab top if roadHeight
// already elevated.
function deckY(sx, sz, yOff, ramp) {
  const th = terrainHeight(sx, sz), rh = roadHeight(sx, sz);
  return (rh !== null && rh !== undefined && rh > th + 2) ? rh + 0.08 : th + yOff * ramp;
}

// Clip a raw-frame segment to the tile rect (Liang-Barsky).
function clipSeg(a, b, rect) {
  let t0 = 0, t1 = 1;
  const dx = b[0] - a[0], dz = b[1] - a[1];
  const p = [-dx, dx, -dz, dz];
  const q = [a[0] - rect[0], rect[2] - a[0], a[1] - rect[1], rect[3] - a[1]];
  for (let i = 0; i < 4; i++) {
    if (p[i] === 0) { if (q[i] < 0) return null; continue; }
    const t = q[i] / p[i];
    if (p[i] < 0) t0 = Math.max(t0, t); else t1 = Math.min(t1, t);
    if (t0 > t1) return null;
  }
  return [[a[0] + dx * t0, a[1] + dz * t0], [a[0] + dx * t1, a[1] + dz * t1]];
}

// Raw polyline -> clipped, subdivided (<=10m) sub-polylines in raw frame.
function prepareLine(pts, rect) {
  const lines = [];
  let cur = null;
  for (let i = 0; i + 1 < pts.length; i++) {
    const seg = clipSeg(pts[i], pts[i + 1], rect);
    if (!seg) { cur = null; continue; }
    const [a, b] = seg;
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const n = Math.max(1, Math.ceil(len / 10));
    const sub = [];
    for (let k = 0; k <= n; k++) {
      sub.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]);
    }
    if (cur && Math.hypot(cur[cur.length - 1][0] - a[0], cur[cur.length - 1][1] - a[1]) < 0.01) {
      cur.push(...sub.slice(1));
    } else {
      cur = sub;
      lines.push(cur);
    }
  }
  return lines.filter((l) => l.length >= 2);
}

class GeoBucket {
  constructor() { this.pos = []; this.idx = []; }
  vert(x, y, z) { this.pos.push(x, y, z); return this.pos.length / 3 - 1; }
  tri(a, b, c) { this.idx.push(a, b, c); }
  build(material, renderOrder) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    const n = new Float32Array(this.pos.length);
    for (let i = 1; i < n.length; i += 3) n[i] = 1;
    g.setAttribute('normal', new THREE.BufferAttribute(n, 3));
    g.setIndex(this.idx);
    const mesh = new THREE.Mesh(g, material);
    mesh.receiveShadow = true;
    mesh.renderOrder = renderOrder;
    mesh.matrixAutoUpdate = false;
    return mesh;
  }
}

// Miter-joined ribbon strip for one raw polyline.
function addRibbon(bucket, line, halfW, yOff, deck=false) {
  const dense = [];
  for (let i = 0; i + 1 < line.length; i++) {
    const [ax, az] = line[i], [bx, bz] = line[i + 1];
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 4));
    for (let k = 0; k < n; k++) dense.push([ax + (bx - ax) * k / n, az + (bz - az) * k / n]);
  }
  dense.push(line[line.length - 1]);
  const pts = dense.map(([x, z]) => [x - modelCenter.x, z - modelCenter.z]);
  const left = [], right = [];
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const pa = pts[Math.max(0, i - 1)], pb = pts[Math.min(pts.length - 1, i + 1)];
    let dx = pb[0] - pa[0], dz = pb[1] - pa[1];
    const len = Math.hypot(dx, dz) || 1;
    dx /= len; dz /= len;
    // Miter scale from the turn angle at this point.
    let scale = 1;
    if (i > 0 && i + 1 < pts.length) {
      const d0 = norm2(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
      const d1 = norm2(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
      const cosHalf = Math.sqrt(Math.max(0.05, (1 + d0[0] * d1[0] + d0[1] * d1[1]) / 2));
      scale = Math.min(2.2, 1 / cosHalf);
    }
    const nx = -dz * halfW * scale, nz = dx * halfW * scale;
    const lx = p[0] + nx, lz = p[1] + nz, rx = p[0] - nx, rz = p[1] - nz;
    // Height from the centreline only, flat across the width:
    // per-edge sampling let the wider pavement underlay poke
    // through the asphalt where edge vertices hit pavement height
    // in the road grid (junction blotches, 2026-12-23 sandbox shot).
    let y = heightAt(p[0], p[1]) + yOff;
    if (deck) {
      const dEnd = Math.min(i, pts.length - 1 - i) * 4;
      y = deckY(p[0], p[1], yOff, Math.min(1, dEnd / 25));
    }
    left.push(bucket.vert(lx, y, lz));
    right.push(bucket.vert(rx, y, rz));
  }
  for (let i = 0; i + 1 < pts.length; i++) {
    bucket.tri(left[i], right[i], left[i + 1]);
    bucket.tri(right[i], right[i + 1], left[i + 1]);
  }
}
function norm2(x, z) { const l = Math.hypot(x, z) || 1; return [x / l, z / l]; }

// Junction / end-cap disc (fills the wedge between ribbons).
function addDisc(bucket, rawPt, radius, yOff) {
  const cx = rawPt[0] - modelCenter.x, cz = rawPt[1] - modelCenter.z;
  const cy = heightAt(cx, cz) + yOff;
  const centre = bucket.vert(cx, cy, cz);
  const SEG = 14, ring = [];
  for (let i = 0; i < SEG; i++) {
    const a = i / SEG * Math.PI * 2;
    const x = cx + Math.cos(a) * radius, z = cz + Math.sin(a) * radius;
    ring.push(bucket.vert(x, cy, z));
  }
  for (let i = 0; i < SEG; i++) bucket.tri(centre, ring[(i + 1) % SEG], ring[i]);
}

// Dashed centre line along a raw polyline.
function addDashes(bucket, line, yOff) {
  let carry = 0;
  for (let i = 0; i + 1 < line.length; i++) {
    const a = line[i], b = line[i + 1];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len < 0.01) continue;
    const ux = (b[0] - a[0]) / len, uz = (b[1] - a[1]) / len;
    let d = -carry;
    while (d < len) {
      const d0 = Math.max(0, d), d1 = Math.min(len, d + 3);
      if (d1 - d0 > 0.4) {
        const p0 = [a[0] + ux * d0, a[1] + uz * d0];
        const p1 = [a[0] + ux * d1, a[1] + uz * d1];
        addRibbon(bucket, [p0, p1], 0.09, yOff);
      }
      d += 6;
    }
    carry = (carry + len) % 6;
  }
}

function makeLabel(zh, en) {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 128;
  const ctx = c.getContext('2d');
  ctx.fillStyle = 'rgba(10,14,20,0.72)';
  ctx.beginPath(); ctx.roundRect(6, 14, 500, 100, 18); ctx.fill();
  ctx.strokeStyle = 'rgba(242,234,216,0.85)'; ctx.lineWidth = 3; ctx.stroke();
  ctx.textAlign = 'center'; ctx.fillStyle = '#f2ead8';
  ctx.font = '700 44px sans-serif';
  ctx.fillText(zh || en, 256, en && zh ? 62 : 80);
  if (en && zh) { ctx.font = '28px sans-serif'; ctx.fillStyle = '#cbd5e1'; ctx.fillText(en, 256, 102); }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: true, transparent: true }));
  sp.scale.set(36, 9, 1);
  sp.renderOrder = 20;
  return sp;
}

async function build() {
  const data = await loadOsmFull(); // shared with minimap, one fetch/parse
  const nodes = data.nodes;
  const rect = data.rectRaw;
  const group = new THREE.Group();
  group.name = 'osm-road-4d';

  const mat = (color, off) => new THREE.MeshStandardMaterial({
    color, roughness: 1, metalness: 0, side: THREE.DoubleSide,
    polygonOffset: true, polygonOffsetFactor: off, polygonOffsetUnits: off,
  });
  const parkB = new GeoBucket(), paveB = new GeoBucket(),
        roadB = new GeoBucket(), pedB = new GeoBucket(), dashB = new GeoBucket();

  // Parks simplified to flat green faces.
  let parkTris = 0;
  for (const park of data.parks) {
    const pts = park.refs.slice(0, -1).map((r) => nodes[r]).filter(Boolean);
    if (pts.length < 3) continue;
    const contour = pts.map(([x, z]) => new THREE.Vector2(x - modelCenter.x, z - modelCenter.z));
    const faces = THREE.ShapeUtils.triangulateShape(contour, []);
    const ids = contour.map((p) => parkB.vert(p.x, heightAt(p.x, p.y) + 0.05, p.y));
    for (const f of faces) { parkB.tri(ids[f[0]], ids[f[2]], ids[f[1]]); parkTris++; }
  }

  // Node degree + widest incident half-width, for junction discs.
  const degree = new Map(), nodeHalf = new Map();
  const surfaceWays = data.ways.filter((w) => !w.tunnel && w.layer === 0);
  for (const w of surfaceWays) {
    const half = ribbonWidth(w) / 2;
    w.refs.forEach((r, i) => {
      // Incident-segment degree: interior nodes count 2, endpoints 1.
      degree.set(r, (degree.get(r) || 0) + (i === 0 || i === w.refs.length - 1 ? 1 : 2));
      nodeHalf.set(r, Math.max(nodeHalf.get(r) || 0, half));
    });
  }

  let roadTris0 = 0, totalLen = 0;
  const groundMat = params.get('groundmat') === '1';
  const matCounts = {}, basisCounts = {};
  const matOf = (w) => {
    const kind = ['pedestrian','footway','path','steps'].includes(w.hw) ? 'footway'
      : w.hw === 'cycleway' ? 'cycleway' : 'roadway';
    const a = classifyGround({kind, tags:{highway:w.hw, surface:w.surface}, object:'way/'+w.id});
    matCounts[a.material] = (matCounts[a.material]||0)+1;
    basisCounts[a.basis] = (basisCounts[a.basis]||0)+1;
    return a.material;
  };
  for (const w of surfaceWays) for (const l of prepareLine(w.refs.map((r) => nodes[r]).filter(Boolean), rect)) fillGaps(l);
  const segments = []; // for nearest-road HUD: [x0,z0,x1,z1,nameZh,nameEn]
  const labelBest = new Map(); // nameEn -> {len, mid, zh, en}
  for (const w of surfaceWays) {
    const pts = w.refs.map((r) => nodes[r]).filter(Boolean);
    if (pts.length < 2) continue;
    const half = ribbonWidth(w) / 2;
    if (groundMat && w.hw !== 'pedestrian') matOf(w);
    const lines = prepareLine(pts, rect);
    for (const line of lines) {
      for (let i = 0; i + 1 < line.length; i++) {
        totalLen += Math.hypot(line[i + 1][0] - line[i][0], line[i + 1][1] - line[i][1]);
        if (w.nameEn || w.nameZh) {
          segments.push([line[i][0], line[i][1], line[i + 1][0], line[i + 1][1], w.nameZh, w.nameEn]);
        }
      }
      if (w.hw === 'pedestrian') {
        const m = groundMat ? matOf(w) : null;
        addRibbon(m === 'asphalt' ? roadB : pedB, line, half, 0.07);
      } else {
        if (w.hw !== 'service') addRibbon(paveB, line, half + 1.5, 0.04);
        addRibbon(roadB, line, half, 0.08);
        if (MAJOR.has(w.hw)) addDashes(dashB, line, 0.16);
      }
    }
    if (w.nameEn && (MAJOR.has(w.hw) || w.hw === 'residential' || w.hw === 'pedestrian')) {
      // OSM nodes are dense (longest single segment is often <25m),
      // so rank labels by total named length in the tile and anchor
      // at the longest segment's midpoint.
      let best = labelBest.get(w.nameEn) ||
        { len: 0, total: 0, zh: w.nameZh, en: w.nameEn, mid: null };
      for (const line of lines) {
        for (let i = 0; i + 1 < line.length; i++) {
          const len = Math.hypot(line[i + 1][0] - line[i][0], line[i + 1][1] - line[i][1]);
          best.total += len;
          if (len > best.len) {
            best.len = len;
            best.mid = [(line[i][0] + line[i + 1][0]) / 2, (line[i][1] + line[i + 1][1]) / 2];
          }
        }
      }
      labelBest.set(w.nameEn, best);
    }
  }
  roadTris0 = roadB.idx.length / 3;

  // Junction discs where ways meet, end caps where they stop.
  let junctions = 0, caps = 0;
  for (const [ref, deg] of degree) {
    const p = nodes[ref];
    if (!p || p[0] < rect[0] || p[0] > rect[2] || p[1] < rect[1] || p[1] > rect[3]) continue;
    if (deg >= 3) { addDisc(roadB, p, (nodeHalf.get(ref) || 3) * 0.85, 0.08); junctions++; }
    else if (deg === 1) { addDisc(roadB, p, (nodeHalf.get(ref) || 3) * 0.85, 0.08); caps++; }
  }

  // Elevated ways (layer>0, bridge): deck ribbon at layer*5.5m
  // (ele absent in OSM extract 0/132, ASDA 2026-12-25; clearance
  // estimate, provisional) + piers every ~25m. Separates elevated
  // road from ground (Haiphong/Kowloon Park Drive issue).
  const deckB = new GeoBucket(), pierB = new GeoBucket();
  for (const w of data.ways.filter((x) => !x.tunnel && x.layer > 0)) {
    const pts = w.refs.map((r) => nodes[r]).filter(Boolean);
    if (pts.length < 2) continue;
    const half = ribbonWidth(w) / 2, yOff = w.layer * ((w.hw==='footway'||w.hw==='pedestrian'||w.hw==='steps') ? 4.5 : 5.5);
    for (const line of prepareLine(pts, rect)) {
      addRibbon(deckB, line, half, yOff, true);
      // Pier top = deckY() at the same centreline point (shared
      // formula with the ribbon, incl. ramp taper + slab align);
      // bottom = terrain, so a pier never floats on the road grid
      // or pokes through the deck. Too short (<1.5m, e.g. inside
      // the ramp taper) = no pier, the deck is near ground there.
      let total = 0;
      for (let i = 0; i + 1 < line.length; i++) {
        total += Math.hypot(line[i + 1][0] - line[i][0], line[i + 1][1] - line[i][1]);
      }
      let carry = 0, arc = 0;
      for (let i = 0; i + 1 < line.length; i++) {
        const a = line[i], b = line[i + 1];
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        for (let d = 12.5 - carry; d < len; d += 25) {
          const t = d / len, px = a[0] + (b[0] - a[0]) * t - modelCenter.x, pz = a[1] + (b[1] - a[1]) * t - modelCenter.z;
          const dEnd = Math.min(arc + d, total - (arc + d));
          const gy = terrainHeight(px, pz);
          const top = deckY(px, pz, yOff, Math.min(1, dEnd / 25));
          if (top - gy < 1.5) continue;
          const c = [[-0.8,-0.8],[0.8,-0.8],[0.8,0.8],[-0.8,0.8]].map(([dx,dz]) => [pierB.vert(px+dx, gy, pz+dz), pierB.vert(px+dx, top, pz+dz)]);
          for (let k = 0; k < 4; k++) { const n = (k + 1) % 4; pierB.tri(c[k][0], c[n][0], c[k][1]); pierB.tri(c[n][0], c[n][1], c[k][1]); }
        }
        carry = (carry + len) % 25;
        arc += len;
      }
    }
  }
  group.add(deckB.build(mat(0x3a3f45, -3), 3));
  group.add(pierB.build(mat(0x6b7280, 0), 3));
  group.add(parkB.build(mat(0x4e7d3e, -1), 1));
  group.add(paveB.build(mat(0x848b91, -2), 2));
  group.add(pedB.build(mat(0xb8a88f, -3), 3));
  group.add(roadB.build(mat(0x33373c, -3), 3));
  group.add(dashB.build(mat(0xf2ead8, -4), 4));

  const labels = [...labelBest.values()].filter((l) => l.total > 60 && l.mid)
    .sort((a, b) => b.total - a.total).slice(0, 12);
  for (const l of labels) {
    const sp = makeLabel(l.zh, l.en);
    const sx = l.mid[0] - modelCenter.x, sz = l.mid[1] - modelCenter.z;
    sp.position.set(sx, heightAt(sx, sz) + 15, sz);
    group.add(sp);
  }
  // Ten tiles: the carriageway is drawn to the surveyed kerb line by
  // tile-street.js, which takes only lane dashes from this data set.
  // The ribbons looked worse than that and stay off; the graph, road
  // names and ODbL credit below stay on.
  if (tilesActive()) disposeGroup(group); else scene.add(group);

  // --- junction node graph (all ways, tunnel/layer flagged) ---
  const adj = new Map();
  const link = (a, b, e) => {
    if (!adj.has(a)) adj.set(a, []);
    adj.get(a).push({ to: b, ...e });
  };
  for (const w of data.ways) {
    for (let i = 0; i + 1 < w.refs.length; i++) {
      const a = nodes[w.refs[i]], b = nodes[w.refs[i + 1]];
      if (!a || !b) continue;
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const e = { len, nameZh: w.nameZh, nameEn: w.nameEn, hw: w.hw, tunnel: !!w.tunnel };
      link(w.refs[i], w.refs[i + 1], e);
      if (!w.oneway) link(w.refs[i + 1], w.refs[i], e);
    }
  }
  function route(fromRef, toRef) {
    const dist = new Map([[fromRef, 0]]), prev = new Map(), done = new Set();
    while (true) {
      let u = null, du = Infinity;
      for (const [k, v] of dist) if (!done.has(k) && v < du) { du = v; u = k; }
      if (u === null || u === toRef) break;
      done.add(u);
      for (const e of adj.get(u) || []) {
        const nd = du + e.len;
        if (nd < (dist.get(e.to) ?? Infinity)) { dist.set(e.to, nd); prev.set(e.to, u); }
      }
    }
    if (!dist.has(toRef)) return null;
    const path = [toRef];
    while (path[0] !== fromRef) path.unshift(prev.get(path[0]));
    return { dist: Math.round(dist.get(toRef)), path };
  }
  function nearestRoad(rawX, rawZ) {
    let best = null;
    for (const [x0, z0, x1, z1, zh, en] of segments) {
      const dx = x1 - x0, dz = z1 - z0;
      const t = Math.max(0, Math.min(1, ((rawX - x0) * dx + (rawZ - z0) * dz) / (dx * dx + dz * dz || 1)));
      const d = Math.hypot(rawX - (x0 + dx * t), rawZ - (z0 + dz * t));
      if (!best || d < best.dist) best = { dist: d, nameZh: zh, nameEn: en };
    }
    return best;
  }

  // Credit: same screen as the CSDI line, separate line (ODbL).
  const credit = document.getElementById('credit');
  if (credit && !document.getElementById('osm-credit')) {
    const div = document.createElement('div');
    div.id = 'osm-credit';
    div.innerHTML = '道路資料：© OpenStreetMap contributors（<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">ODbL</a>）';
    credit.appendChild(div);
  }
  // Nearest-road HUD chip.
  const hud = document.createElement('div');
  hud.id = 'osm-road-hud';
  hud.style.cssText = 'position:fixed;left:12px;bottom:92px;z-index:9;color:#f2ead8;' +
    'background:rgba(10,14,20,.72);border:2px solid rgba(242,234,216,.7);border-radius:8px;' +
    'padding:6px 12px;font:14px sans-serif;pointer-events:none';
  label(hud, 'road', '附近道路');
  document.body.appendChild(hud);
  let shown = '';
  setInterval(() => {
    const near = nearestRoad(charPos.x + modelCenter.x, charPos.z + modelCenter.z);
    if (near && near.dist < 60) {
      const t = `${near.nameZh || near.nameEn} ${near.nameEn && near.nameZh ? near.nameEn + ' ' : ''}· ${near.dist.toFixed(0)}m`;
      if (t !== shown) label(hud, 'road', shown = t);
    }
  }, 300);

  const stats = {
    ways: data.ways.length, surfaceWays: surfaceWays.length,
    graphOnlyWays: data.ways.length - surfaceWays.length,
    parks: data.parks.length, nodes: Object.keys(nodes).length,
    junctions, caps, labels: labels.length,
    roadLengthM: Math.round(totalLen),
    roadTris: roadB.idx.length / 3, ribbonTris: roadTris0,
    parkTris, drawCalls: 5 + labels.length,
    graphNodes: adj.size,
  };
  if (groundMat) stats.groundMat = {matCounts, basisCounts};
  window.__osmRoad = { stats, route, nearestRoad, data };
  console.log('[osm-road]', JSON.stringify(stats));
  return stats;
}

export function initOsmRoad() {
  if (params.get('osmroad') === '0') return;
  // Wait for the city model (modelCenter/terrain) and, briefly, the
  // government road grid so ribbon heights sit on the road surface;
  // terrain fallback after 20s so the trial never blocks on it.
  const t0 = performance.now();
  const timer = setInterval(() => {
    const ready = model && (roadCollisionState.status === 'on'
      || performance.now() - t0 > 20000);
    if (!ready) {
      if (performance.now() - t0 > 120000) clearInterval(timer);
      return;
    }
    clearInterval(timer);
    build().catch((e) => console.warn('[osm-road] failed', e));
  }, 400);
}
