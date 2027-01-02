// Close-up version of the food stall by the spawn, for the ten-tile city.
// Same footprint (3.4 x 2.4 m), same counter and stool positions as the
// old block model in vehicles.js, so the eating action and its collision
// do not change. One merged mesh plus the sign. Invented stall, no brand.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { patchProp } from './tile-look.js';
import { openCarMesh } from './tile-street.js';

export function dressStall(signTex) {
  const L = [], put = (g, c) => { g = g.index ? g.toNonIndexed() : g; g.deleteAttribute('uv'); const n = g.attributes.position.count, a = new Float32Array(n * 3), k = new THREE.Color(c); for (let i = 0; i < n; i++) k.toArray(a, i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); L.push(g); return g; };
  const box = (w, h, d, x, y, z, c, rx = 0) => put(new THREE.BoxGeometry(w, h, d).rotateX(rx).translate(x, y, z), c), cyl = (a, b, h, x, y, z, c, n = 14) => put(new THREE.CylinderGeometry(a, b, h, n).translate(x, y, z), c);
  // frame and striped tarpaulin with a scalloped edge
  for (const x of [-1.58, 1.58]) for (const z of [-1.1, 1.1]) { cyl(0.028, 0.028, 2.42, x, 1.21, z, 0x8d9296, 8); box(0.14, 0.02, 0.14, x, 0.01, z, 0x4a4d50); }
  for (const z of [-1.1, 1.1]) box(3.2, 0.03, 0.03, 0, 2.36, z, 0x8d9296);
  for (let i = 0; i < 12; i++) { const x = -1.65 + (i + 0.5) * 0.275, c = i % 2 ? 0x1f5d3c : 0xd9d6c8; for (const s of [-1, 1]) box(0.277, 0.018, 1.32, x, 2.56, s * 0.62, c, s * 0.16); for (const z of [-1.25, 1.25]) { box(0.277, 0.17, 0.012, x, 2.38, z, c); put(new THREE.CylinderGeometry(0.1385, 0.1385, 0.012, 10, 1, false, 0, Math.PI).rotateX(Math.PI / 2).rotateZ(Math.PI / 2 * 2).translate(x, 2.296, z), c); } }
  // counter: brushed steel carcass, timber top, tiled skirt
  box(2.6, 0.82, 0.66, 0, 0.46, 0.2, 0x8f979c); box(2.72, 0.05, 0.84, 0, 0.90, 0.22, 0x8a5e35); box(2.72, 0.02, 0.86, 0, 0.865, 0.22, 0x4f3a24); box(2.62, 0.05, 0.68, 0, 0.03, 0.2, 0x24282a);
  for (let i = 0; i < 13; i++) for (let j = 0; j < 3; j++) box(0.19, 0.19, 0.01, -1.2 + i * 0.2, 0.2 + j * 0.2, 0.535, (i + j) % 2 ? 0xbfcfc9 : 0xe4e6de);
  // back line: stove, wok, hood, shelves
  box(2.6, 0.86, 0.5, 0, 0.45, -0.85, 0x7d858a); for (const x of [-0.85, -0.2]) { cyl(0.2, 0.2, 0.05, x, 0.91, -0.85, 0x17191a); cyl(0.31, 0.12, 0.13, x, 1.0, -0.85, 0x26282a, 18); box(0.34, 0.025, 0.035, x + 0.42, 1.05, -0.85, 0x5f4227); }
  box(2.5, 0.03, 0.34, 0, 1.55, -0.95, 0x9aa1a5); box(2.5, 0.5, 0.02, 0, 1.55, -1.1, 0xa9b0b3);
  for (let i = 0; i < 14; i++) { const x = -1.15 + i * 0.172, h = 0.16 + 0.09 * ((i * 7) % 3) / 2; cyl(0.045, 0.05, h, x, 1.57 + h / 2, -0.95, [0x7a1f14, 0xb9922d, 0x2f4a2b, 0xd8d2c0, 0x5a3418][i % 5], 9); }
  for (let k = 0; k < 2; k++) for (let i = 0; i < 4 - k; i++) { cyl(0.19, 0.19, 0.085, 0.72 + k * 0.42, 0.93 + i * 0.09, -0.85, i % 2 ? 0xb58b52 : 0xc79f66, 16); } // bamboo steamers
  // on the counter: pots, sauce rack, chopstick tins, bowls
  for (const x of [-0.8, 0.8]) { cyl(0.17, 0.16, 0.24, x, 1.045, 0.2, 0x9aa0a3, 18); cyl(0.178, 0.178, 0.02, x, 1.175, 0.2, 0x7d8386, 18); cyl(0.025, 0.025, 0.04, x, 1.2, 0.2, 0x1b1c1d, 8); }
  for (let i = 0; i < 4; i++) { cyl(0.032, 0.036, 0.15, -0.28 + i * 0.1, 1.0, 0.34, [0x6e140e, 0x1c120b, 0xc7a235, 0xd9d5c6][i], 9); } cyl(0.05, 0.05, 0.13, 0.28, 0.99, 0.36, 0xb8322a, 10); for (let i = 0; i < 7; i++) cyl(0.004, 0.004, 0.16, 0.26 + 0.012 * (i % 4), 1.1, 0.35 + 0.012 * (i % 3), 0xc9a66b, 4);
  for (let i = 0; i < 5; i++) cyl(0.075, 0.045, 0.05, 0.47, 0.95 + i * 0.022, 0.3, 0xe9ece8, 14);
  // menu cards under the canopy, bulbs, gas bottle, cool box
  for (let i = 0; i < 9; i++) { box(0.2, 0.3, 0.008, -1.12 + i * 0.28, 2.08, 1.06, i % 3 ? 0xf2e9cf : 0xc7241c); for (let j = 0; j < 3; j++) box(0.022, 0.05, 0.002, -1.12 + i * 0.28, 2.16 - j * 0.075, 1.066, i % 3 ? 0x8a1712 : 0xf6d24a); }
  for (const x of [-1, 0, 1]) { cyl(0.006, 0.006, 0.22, x, 2.3, 0.3, 0x1a1a1a, 4); put(new THREE.SphereGeometry(0.055, 10, 8).translate(x, 2.17, 0.3), 0xfff0c8); }
  cyl(0.15, 0.15, 0.5, -1.45, 0.27, -0.8, 0x9b2b22, 14); cyl(0.05, 0.09, 0.1, -1.45, 0.57, -0.8, 0x9b2b22, 10); box(0.5, 0.36, 0.36, 1.25, 0.18, 0.78, 0x2c5d86); box(0.52, 0.05, 0.38, 1.25, 0.385, 0.78, 0xdfe2e0);
  // plastic stools: splayed legs and a rim, where the old ones stood
  for (const x of [-0.7, 0.7]) { cyl(0.155, 0.165, 0.035, x, 0.45, 1.0, 0xc2251c, 16); cyl(0.17, 0.17, 0.016, x, 0.43, 1.0, 0xa51d16, 16); for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) put(new THREE.CylinderGeometry(0.016, 0.02, 0.43, 6).rotateZ(-a * 0.13).rotateX(b * 0.13).translate(x + a * 0.12, 0.215, 1.0 + b * 0.12), 0xb5221a); }
  const g = new THREE.Group(), m = new THREE.Mesh(mergeGeometries(L), patchProp(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.05 }))); g.add(m);
  const sm = new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.6, emissive: 0xffffff, emissiveMap: signTex, emissiveIntensity: 0.18 });
  for (const s of [1, -1]) { const q = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 0.46), sm); q.position.set(0, 2.78, s * 0.045); if (s < 0) q.rotation.y = Math.PI; g.add(q); }
  const back = new THREE.Mesh(new THREE.BoxGeometry(2.28, 0.54, 0.08), new THREE.MeshStandardMaterial({ color: 0x5b1a14, roughness: 0.6 })); back.position.y = 2.78; g.add(back);
  return g;
}

export function dressCar() {
  const g = new THREE.Group(), body = openCarMesh(); body.frustumCulled = false; body.userData.keep = true; g.add(body);
  const pane = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.42), new THREE.MeshStandardMaterial({ color: 0x9fb4bb, roughness: 0.04, transparent: true, opacity: 0.22, depthWrite: false, forceSinglePass: true, side: THREE.DoubleSide })); pane.position.set(0, 1.2, 0.6); g.add(pane);
  const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.016, 6, 20), new THREE.MeshStandardMaterial({ color: 0x131313, roughness: 0.6 })); wheel.position.set(0.38, 1.16, 0.36); wheel.rotation.x = -0.45; wheel.name = 'fine-wheel'; g.add(wheel); // right-hand drive
  return g;
}

// The resting spot: a slatted timber daybed under a canvas shade, the kind
// of thing that can stand on a promenade. Lying height as before.
export function dressBed() {
  const L = [], put = (g, c) => { g = g.index ? g.toNonIndexed() : g; g.deleteAttribute('uv'); const n = g.attributes.position.count, a = new Float32Array(n * 3), k = new THREE.Color(c); for (let i = 0; i < n; i++) k.toArray(a, i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); L.push(g); };
  const box = (w, h, d, x, y, z, c, rz = 0) => put(new THREE.BoxGeometry(w, h, d).rotateZ(rz).translate(x, y, z), c);
  for (const x of [-0.9, 0.9]) box(0.34, 0.26, 1.06, x, 0.13, 0, 0x8f8b84);
  for (let i = 0; i < 9; i++) box(2.24, 0.045, 0.115, 0, 0.285, -0.52 + i * 0.13, i % 2 ? 0x7a5636 : 0x86603c);
  box(2.06, 0.14, 1.06, 0, 0.38, 0, 0xb9b2a2); box(0.44, 0.10, 0.74, -0.78, 0.50, 0, 0xd8d3c6); box(0.5, 0.035, 1.08, 0.66, 0.468, 0, 0x5c6b66); box(0.06, 0.52, 1.14, -1.1, 0.52, 0, 0x7a5636, 0.12);
  for (const x of [-1.15, 1.15]) for (const z of [-0.7, 0.7]) put(new THREE.CylinderGeometry(0.024, 0.024, 2.25, 8).translate(x, 1.125, z), 0x6f7477);
  const sail = new THREE.PlaneGeometry(2.7, 1.8, 12, 8).rotateX(-Math.PI / 2), q = sail.attributes.position; for (let i = 0; i < q.count; i++) { const u = q.getX(i) / 1.35, v = q.getZ(i) / 0.9; q.setY(i, 2.27 - 0.13 * (1 - u * u) * (1 - v * v) + 0.05 * u); } sail.computeVertexNormals(); put(sail, 0xd9d2c0);
  const g = new THREE.Group(); g.add(new THREE.Mesh(mergeGeometries(L), patchProp(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, side: THREE.DoubleSide })))); return g;
}

// A short-haired, medium street dog on the old dog's joints: lofted body,
// fine coat grain, cream chest. Returns the groups world.js animates.
export function dressDog(g) {
  const col = (x, y, z, back) => { const k = Math.min(1, Math.max(0, (y - 0.30) / 0.14)), n = 0.90 + 0.14 * Math.abs(Math.sin(x * 190 + z * 77) * Math.sin(y * 230 - z * 40)); return back ? [0.18 * n, 0.085 * n, 0.035 * n] : [(0.52 + (0.33 - 0.52) * k) * n, (0.38 + (0.165 - 0.38) * k) * n, (0.24 + (0.062 - 0.24) * k) * n]; };
  const loft = (rings, axis, seg = 12, dark = false) => { // [along, half width, half height, cx, cy]
    const pos = [], c = [], idx = []; rings.forEach(([t, a, b, x = 0, y = 0]) => { for (let i = 0; i < seg; i++) { const w = i / seg * Math.PI * 2, u = x + Math.cos(w) * a, v = y + Math.sin(w) * b, p = axis === 'z' ? [u, v, t] : [u, t, v]; pos.push(...p); c.push(...col(...p, dark)); } });
    for (let r = 0; r + 1 < rings.length; r++) for (let i = 0; i < seg; i++) { const A = r * seg + i, B = r * seg + (i + 1) % seg; if (axis === 'z') idx.push(A, B, A + seg, B, B + seg, A + seg); else idx.push(A, A + seg, B, B, A + seg, B + seg); }
    const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); q.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); q.setIndex(idx); q.computeVertexNormals(); return q; };
  const fur = patchProp(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, side: THREE.DoubleSide }), true);
  const ball = (r, x, y, z, sx = 1, sy = 1, sz = 1) => { const b = new THREE.SphereGeometry(r, 10, 8).scale(sx, sy, sz).translate(x, y, z); b.deleteAttribute('uv'); b.setAttribute('color', new THREE.BufferAttribute(new Float32Array(b.attributes.position.count * 3).fill(0.005), 3)); return b; }; // nose and eyes
  const add = (geo, m, parent = g) => { const o = new THREE.Mesh(geo, m); o.castShadow = true; o.receiveShadow = true; parent.add(o); return o; };
  add(mergeGeometries([ // trunk, neck, skull, muzzle
    loft([[-0.285, 0.01, 0.01, 0, 0.375], [-0.27, 0.06, 0.066, 0, 0.37], [-0.20, 0.083, 0.094, 0, 0.358], [-0.08, 0.074, 0.083, 0, 0.358], [0.04, 0.082, 0.100, 0, 0.345], [0.14, 0.088, 0.112, 0, 0.345], [0.21, 0.072, 0.096, 0, 0.368], [0.255, 0.03, 0.05, 0, 0.385], [0.262, 0.004, 0.004, 0, 0.385]], 'z', 14),
    loft([[0.13, 0.058, 0.078, 0, 0.385], [0.20, 0.054, 0.070, 0, 0.435], [0.265, 0.050, 0.060, 0, 0.478], [0.30, 0.03, 0.03, 0, 0.49]], 'z', 12),
    loft([[0.215, 0.01, 0.01, 0, 0.515], [0.235, 0.055, 0.050, 0, 0.512], [0.285, 0.070, 0.063, 0, 0.510], [0.335, 0.062, 0.054, 0, 0.502], [0.365, 0.040, 0.037, 0, 0.485], [0.43, 0.030, 0.028, 0, 0.474], [0.462, 0.022, 0.022, 0, 0.474], [0.47, 0.004, 0.004, 0, 0.476]], 'z', 12), ball(0.015, 0, 0.487, 0.468, 1.2, 0.85, 0.8), ball(0.0095, -0.040, 0.522, 0.342), ball(0.0095, 0.040, 0.522, 0.342)]), fur);
  const legs = {}, ears = {};
  for (const [k, x, z, rear] of [['fl', -0.055, 0.15, 0], ['fr', 0.055, 0.15, 0], ['rl', -0.055, -0.19, 1], ['rr', 0.055, -0.19, 1]]) {
    const p = new THREE.Group(); p.position.set(x, 0.30, z); legs[k] = p; g.add(p);
    add(rear ? loft([[0.05, 0.03, 0.055, 0, 0.0], [-0.03, 0.036, 0.056, 0, 0.005], [-0.10, 0.026, 0.034, 0, 0.012], [-0.16, 0.018, 0.021, 0, -0.022], [-0.26, 0.016, 0.018, 0, -0.012], [-0.275, 0.022, 0.032, 0, 0.006], [-0.299, 0.022, 0.034, 0, 0.008]], 'y', 9)
      : loft([[0.05, 0.03, 0.05], [-0.04, 0.03, 0.040], [-0.13, 0.021, 0.024], [-0.26, 0.016, 0.018], [-0.275, 0.021, 0.029, 0, 0.008], [-0.299, 0.022, 0.032, 0, 0.010]], 'y', 9), fur, p);
  }
  for (const [k, s] of [['l', -1], ['r', 1]]) { const p = new THREE.Group(); p.position.set(s * 0.052, 0.556, 0.272); p.rotation.z = s * 0.5; ears[k] = p; g.add(p); add(loft([[0.006, 0.010, 0.026], [-0.03, 0.009, 0.033], [-0.075, 0.008, 0.026], [-0.105, 0.003, 0.006]], 'y', 8, true), fur, p); }
  const tail = new THREE.Group(); tail.position.set(0, 0.42, -0.26); tail.rotation.x = 0.5; g.add(tail);
  add(loft([[0.01, 0.022, 0.022], [-0.08, 0.021, 0.022, 0, 0.012], [-0.17, 0.018, 0.019, 0, 0.045], [-0.25, 0.010, 0.011, 0, 0.095], [-0.28, 0.002, 0.002, 0, 0.12]], 'z', 8), fur, tail);
  return { legs, ears, tail };
}
