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
// Merge already-coloured geometries (position+color, indexed or not)
// into one non-indexed geometry.
export function mergeGeos(geos) {
  let total = 0;
  const prep = geos.map((g) => {
    const n = g.index ? g.toNonIndexed() : g;
    total += n.attributes.position.count;
    return n;
  });
  const P = new Float32Array(total * 3), C = new Float32Array(total * 3), N = new Float32Array(total * 3);
  let o = 0;
  for (const g of prep) {
    const n = g.attributes.position.count;
    P.set(g.attributes.position.array, o * 3);
    if (g.attributes.color) C.set(g.attributes.color.array, o * 3);
    if (g.attributes.normal) N.set(g.attributes.normal.array, o * 3);
    o += n;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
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
