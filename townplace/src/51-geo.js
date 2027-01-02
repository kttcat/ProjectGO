// 51-geo: shared baked-geometry helpers for the 2026-12-18 landscape
// modules (52-hydro .. 57-humangeo). One vertex-colour merge path so
// each module's static set is a single draw call (paper() material,
// planet bend included). Same shape as 49-habitat's local helpers,
// factored out instead of copied six times.
import * as THREE from 'three';

export const clamp01 = (v) => Math.min(1, Math.max(0, v));
export const smooth01 = (t) => { t = clamp01(t); return t * t * (3 - 2 * t); };

// Merge coloured parts [geo, color, matrix] into one vertex-colour
// geometry. Color may be a hex or a THREE.Color.
export function mergeColored(parts) {
  let total = 0;
  const prepared = parts.map(([geo, color, matrix]) => {
    const g = geo.index ? geo.toNonIndexed() : geo;
    if (matrix) g.applyMatrix4(matrix);
    total += g.attributes.position.count;
    return { g, c: color && color.isColor ? color : new THREE.Color(color) };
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
export const M4 = (x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) =>
  new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
    new THREE.Vector3(sx, sy, sz));
// Cylinder between two points (trunks, roots, stilts, rails).
export function limb(a, b, r0, r1, color, radial = 5) {
  const d = new THREE.Vector3().subVectors(b, a), len = d.length();
  const g = new THREE.CylinderGeometry(r1, r0, len, radial);
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5),
    new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()),
    new THREE.Vector3(1, 1, 1));
  return [g, color, m];
}
// Flat ribbon strip along a polyline of {x,y,z,w} (width per point),
// vertex-coloured per point via colorAt(t, i). DoubleSide material
// expected. Used for streams, falls, paths.
export function ribbonGeo(pts, colorAt) {
  const P = [], C = [], idx = [];
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const q = pts[Math.min(i + 1, pts.length - 1)], o = pts[Math.max(i - 1, 0)];
    let dx = q.x - o.x, dz = q.z - o.z;
    const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
    const nx = -dz * p.w / 2, nz = dx * p.w / 2;
    P.push(p.x - nx, p.y, p.z - nz, p.x + nx, p.y, p.z + nz);
    const c = colorAt(i / (pts.length - 1), i);
    C.push(c.r, c.g, c.b, c.r, c.g, c.b);
    if (i > 0) { const a = (i - 1) * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
// Water that lies on uneven ground. A flat disc or a ribbon with one height
// per point cuts through every rise, and what was left above ground read as
// torn blue-green scraps. Here every vertex asks the ground for its own
// height, and the rim fades out (RGBA vertex colour) instead of ending.
// Use with a transparent, vertex-coloured material.
export function drapedDisc(x, z, r, color, lie, { rings = 4, sides = 18, uneven = 0.16, phase = 0 } = {}) {
  const P = [], C = [], idx = [];
  for (let k = 0; k <= rings; k++) for (let i = 0; i < sides; i++) {
    const a = (i / sides) * Math.PI * 2, t = k / rings;
    const rr = r * t * (1 + uneven * (Math.sin(a * 2 + phase) * 0.6 + Math.sin(a * 3 + phase * 1.7) * 0.4));
    const px = x + Math.cos(a) * rr, pz = z + Math.sin(a) * rr;
    P.push(px, lie(px, pz), pz);
    C.push(color.r, color.g, color.b, 1 - smooth01((t - 0.55) / 0.45));
    if (k < rings) { const j = (i + 1) % sides, n = k * sides; idx.push(n + i, n + j, n + sides + i, n + j, n + sides + j, n + sides + i); }
  }
  return rgbaGeo(P, C, idx);
}
export function drapedRibbon(pts, colorAt, lie) {
  const P = [], C = [], idx = [], across = [-1, -0.62, 0, 0.62, 1], W = across.length;
  pts.forEach((p, i) => {
    const q = pts[Math.min(i + 1, pts.length - 1)], o = pts[Math.max(i - 1, 0)], l = Math.hypot(q.x - o.x, q.z - o.z) || 1;
    const nx = -(q.z - o.z) / l, nz = (q.x - o.x) / l, c = colorAt(i / (pts.length - 1), i);
    across.forEach((a, j) => {
      const x = p.x + nx * a * p.w * 0.62, z = p.z + nz * a * p.w * 0.62;
      P.push(x, lie(x, z), z); C.push(c.r, c.g, c.b, j === 0 || j === W - 1 ? 0 : 1);
      if (i > 0 && j > 0) { const n = i * W + j; idx.push(n - W - 1, n - W, n - 1, n - W, n, n - 1); }
    });
  });
  return rgbaGeo(P, C, idx);
}
// Foam round a rock: thickest just off the stone, gone at the outside. The
// plain rings it replaces ended in a hard edge, like a plate under the rock.
export function foamRing(x, y, z, r0, r1, { sides = 22, color = { r: 1, g: 1, b: 1 } } = {}) {
  const P = [], C = [], idx = [], at = [0, 0.3, 0.62, 1], alpha = [0.25, 1, 0.45, 0];
  at.forEach((t, k) => { for (let i = 0; i < sides; i++) {
    const a = (i / sides) * Math.PI * 2;
    const r = r0 + (r1 - r0) * t * (1 + 0.45 * Math.sin(a * 3 + x) * Math.sin(a * 5 + z));
    P.push(x + Math.cos(a) * r, y, z + Math.sin(a) * r);
    C.push(color.r, color.g, color.b, alpha[k]);
    if (k < at.length - 1) { const j = (i + 1) % sides, n = k * sides; idx.push(n + i, n + j, n + sides + i, n + j, n + sides + j, n + sides + i); }
  } });
  return rgbaGeo(P, C, idx);
}
function rgbaGeo(P, C, idx) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(C, 4));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}
// Merge already-coloured geometries (position+color, indexed or not)
// into one non-indexed geometry.
export function mergeGeos(geos) {
  let total = 0;
  const prep = geos.map((g) => {
    const n = g.index ? g.toNonIndexed() : g;
    total += n.attributes.position.count;
    return n;
  });
  const cs = prep[0]?.attributes.color?.itemSize ?? 3; // 4 = with alpha; one list, one size
  const P = new Float32Array(total * 3), C = new Float32Array(total * cs), N = new Float32Array(total * 3);
  let o = 0;
  for (const g of prep) {
    const n = g.attributes.position.count;
    P.set(g.attributes.position.array, o * 3);
    if (g.attributes.color) C.set(g.attributes.color.array, o * cs);
    if (g.attributes.normal) N.set(g.attributes.normal.array, o * 3);
    o += n;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(C, cs));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  return out;
}
export function vcMat(paper, opts = {}) {
  const m = paper(0xffffff);
  m.vertexColors = true;
  if (opts.double) m.side = THREE.DoubleSide;
  if (opts.opacity !== undefined) { m.transparent = true; m.opacity = opts.opacity; }
  return m;
}
