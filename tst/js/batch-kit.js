// Batching kit: fewer, smaller draws for a large static scene. Knows no
// city: scene root, camera, renderer, focus point and every distance come
// in as parameters. Three tools, all returned by createBatcher():
//
//   batchAtlas    many meshes with same-sized compressed atlases = one
//                 draw: atlases become layers of one array texture, the
//                 triangles go into square cells that are culled one by
//                 one (multi-draw). Inside a cell the index runs from
//                 large to small triangles, so a far cell simply stops
//                 early: no second copy of the mesh.
//   batchStatics  plain meshes merged by material, flat colours baked
//                 into the vertices, same cells and same early stop.
//   pools         one kind of object = one instanced draw, refilled with
//                 what the camera can see; lighter geometry past `swap`
//                 metres; only instances within `near` metres of the
//                 focus are drawn into the live shadow map.
//
// Graded shadows: everything merged here is castShadow = false and can be
// put on a layer for a static sun map (sun-map.js); only pools with a
// `near` radius cast live.
import * as THREE from 'three';

// One mesh per moving part: everything under `root` is merged into the
// nearest ancestor listed in `moving` (or root), material colours baked
// into the vertices. For small multi-material models seen from a few metres.
export function mergeRigid(root, moving = [], look = { roughness: 0.42, metalness: 0.35 }) {
  const by = new Map(), inv = new THREE.Matrix4(), M = new THREE.Matrix4(), N3 = new THREE.Matrix3(), v = new THREE.Vector3(), hold = new Set([root, ...moving.filter(Boolean)]), gone = []; root.updateMatrixWorld(true);
  root.traverse((o) => { if (!o.isMesh || o.isSkinnedMesh || Array.isArray(o.material) || o.material.transparent || o.material.map || o.isInstancedMesh) return; let p = o.parent; while (p && !hold.has(p)) p = p.parent; if (!p) return; if (!by.has(p)) by.set(p, { pos: [], nor: [], col: [] });
    const e = by.get(p), g = o.geometry, P = g.attributes.position, Nn = g.attributes.normal, I = g.index, n = I ? I.count : P.count, c = o.material.color || new THREE.Color(1, 1, 1); M.multiplyMatrices(inv.copy(p.matrixWorld).invert(), o.matrixWorld); N3.getNormalMatrix(M);
    for (let i = 0; i < n; i++) { const a = I ? I.getX(i) : i; v.fromBufferAttribute(P, a).applyMatrix4(M); e.pos.push(v.x, v.y, v.z); v.fromBufferAttribute(Nn, a).applyMatrix3(N3).normalize(); e.nor.push(v.x, v.y, v.z); e.col.push(c.r, c.g, c.b); } gone.push(o); });
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, ...look });
  for (const o of gone) { o.parent.remove(o); for (const ch of [...o.children]) root.attach(ch); o.geometry.dispose(); }
  for (const [p, e] of by) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(e.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(e.nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(e.col, 3)); const m = new THREE.Mesh(g, mat); m.name = 'rigid'; m.castShadow = m.receiveShadow = true; p.add(m); }
  return by.size;
}
// Small separate props (a bench, a parked bike) drop out past `far`.
// Looks at root's direct children, or one level down where a child is
// only a holder. Animated figures and anything in `skip` are left alone;
// what somebody else has hidden stays hidden. On first sight parts under
// `small` metres and see-through or paper-thin ones stop casting live, and
// props for which still(o) holds move to the static sun map's `layer`;
// the rest cast only within `cast` metres of the camera. Parts whose
// name matches `fine` (lashes, a steering wheel) show within `fineFar`.
export function createPropCuller(root, camera, { far = 110, size = 7, skip = [], every = 400, small = 0.42, cast = 18, fine = null, fineFar = 6, still = () => false, layer = 0 } = {}) {
  const known = new WeakMap(), B = new THREE.Box3(), c = new THREE.Vector3(), w = new THREE.Vector3(), cam = new THREE.Vector3(); let last = -1e9;
  const look = (o) => { let k = known.get(o); if (k) return k; let skin = false, light = false; o.traverse((q) => { if (q.isSkinnedMesh) skin = true; if (q.isLight) light = true; }); B.setFromObject(o); k = { skin, light, fine: [], r: B.isEmpty() ? 1e9 : B.getSize(c).length() / 2, off: B.getCenter(new THREE.Vector3()).sub(o.getWorldPosition(w)) }; if (B.isEmpty()) return k; known.set(o, k); if (fine) o.traverse((q) => { if (q.isMesh && fine.test(q.name)) k.fine.push(q); }); const rest = still(o);
    if (!skin) o.traverse((q) => { if (!q.isMesh) return; if (rest) { q.castShadow = false; q.layers.enable(layer); api.version++; } else if (q.castShadow) { q.geometry.boundingSphere || q.geometry.computeBoundingSphere(); if (q.material.transparent || q.geometry.boundingSphere.radius < small || /Plane|Torus/.test(q.geometry.type)) q.castShadow = false; else q.userData.live = true; } });
    return k; };
  const api = { version: 0, update };
  function update(now) {
    if (now - last < every) return; last = now; camera.getWorldPosition(cam);
    for (const g of root.children) {
      if (!(g.isGroup || g.isMesh) || g.isInstancedMesh || skip.includes(g)) continue; const k = look(g); if (k.fine.length && g.visible) { const near = g.getWorldPosition(w).distanceTo(cam) < fineFar; for (const q of k.fine) q.visible = near; } if (k.skin) continue;
      for (const o of k.r <= size && !k.light ? [g] : g.isGroup ? g.children : []) { const q = look(o); if (q.skin || q.light || q.r > size) continue;
        const d = o.getWorldPosition(w).add(q.off).distanceTo(cam) - q.r, out = d > far, near = d < cast; if (q.near !== near) { q.near = near; o.traverse((m) => { if (m.userData.live) m.castShadow = near; }); } if (out && o.visible) { o.visible = false; o.userData.propCulled = true; } else if (!out && o.userData.propCulled) { o.visible = true; o.userData.propCulled = false; } }
    }
  }
  return api;
}
const frame = () => new Promise((r) => setTimeout(r, 0));
export function createBatcher({ parent, camera, renderer, focus = null, scale = 1, minAngle = 0.0034, cell = 110, staticCell = 130, maxLayers = 6 }) {
// parent: Object3D that receives the pools; focus: Vector3 (default camera);
// scale: multiplies pool distances (weak devices < 1); minAngle: a triangle
// whose side covers less than this many radians is skipped; maxLayers: one
// array texture never grows past this (6 x 4096 BC7 = 128 MB in one piece).
// ---------- triangles -> cells ----------
// src: { P, N, tag?: [Float32Array], U?, I, M (Matrix4), drop?(a,b,c), paint? [r,g,b] }
const TIER = [4, 2, 1, 0.5, 0.25, 0.1]; // m2; tier k holds triangles above TIER[k]
async function buildCells(src, size, attrs) {
  const cells = new Map(), v = new THREE.Vector3(), nm = new THREE.Matrix3();
  const cellOf = (k) => { let c = cells.get(k); if (!c) cells.set(k, c = { pos: [], nor: [], ex: attrs.map(() => []), idx: [], n: 0 }); return c; };
  for (const s of src) {
    const n = s.P.count, W = new Float32Array(n * 3), key = new Int32Array(n);
    for (let i = 0; i < n; i++) { v.fromBufferAttribute(s.P, i).applyMatrix4(s.M); W[i * 3] = v.x; W[i * 3 + 1] = v.y; W[i * 3 + 2] = v.z; key[i] = (Math.floor(v.x / size) + 500) * 1000 + Math.floor(v.z / size) + 500; }
    const by = new Map(), I = s.I, m = I ? I.count : n;
    for (let i = 0; i < m; i += 3) {
      const a = I ? I.getX(i) : i, b = I ? I.getX(i + 1) : i + 1, c = I ? I.getX(i + 2) : i + 2; if (s.drop && s.drop(a, b, c)) continue;
      let l = by.get(key[a]); if (!l) by.set(key[a], l = []); l.push(a, b, c);
    }
    nm.getNormalMatrix(s.M); const map = new Int32Array(n).fill(-1);
    for (const [k, l] of by) {
      const c = cellOf(k), used = []; for (let i = 0; i < l.length; i++) { const a = l[i]; if (map[a] < 0) { map[a] = used.length; used.push(a); } l[i] = map[a] + c.n; }
      const p = new Float32Array(used.length * 3), q = new Int16Array(used.length * 4), ex = attrs.map((a) => new a.type(used.length * a.size));
      for (let i = 0; i < used.length; i++) { const a = used[i]; map[a] = -1; p[i * 3] = W[a * 3]; p[i * 3 + 1] = W[a * 3 + 1]; p[i * 3 + 2] = W[a * 3 + 2];
        v.fromBufferAttribute(s.N, a).applyMatrix3(nm).normalize(); q[i * 4] = v.x * 32767; q[i * 4 + 1] = v.y * 32767; q[i * 4 + 2] = v.z * 32767;
        attrs.forEach((t, j) => t.get(s, a, ex[j], i * t.size)); }
      c.pos.push(p); c.nor.push(q); ex.forEach((e, j) => c.ex[j].push(e)); c.idx.push(l); c.n += used.length;
    }
    if (n > 20000) await frame();
  }
  const join = (l, T) => { let n = 0; for (const a of l) n += a.length; const o = new T(n); n = 0; for (const a of l) { o.set(a, n); n += a.length; } return o; };
  const out = [];
  for (const c of cells.values()) {
    const pos = join(c.pos, Float32Array), raw = join(c.idx, Uint32Array), T = raw.length / 3, tier = new Uint8Array(T), cnt = new Uint32Array(TIER.length + 2);
    for (let t = 0; t < T; t++) { const a = raw[t * 3] * 3, b = raw[t * 3 + 1] * 3, d = raw[t * 3 + 2] * 3, ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2], wx = pos[d] - pos[a], wy = pos[d + 1] - pos[a + 1], wz = pos[d + 2] - pos[a + 2];
      const A = Math.hypot(uy * wz - uz * wy, uz * wx - ux * wz, ux * wy - uy * wx) / 2; let k = 0; while (k < TIER.length && A < TIER[k]) k++; tier[t] = k; cnt[k + 1]++; }
    for (let k = 1; k < cnt.length; k++) cnt[k] += cnt[k - 1];
    const ends = Array.from(cnt.slice(1), (x) => x * 3), idx = new Uint32Array(raw.length), at = cnt.slice(0, -1);
    for (let t = 0; t < T; t++) { const o = at[tier[t]]++ * 3; idx[o] = raw[t * 3]; idx[o + 1] = raw[t * 3 + 1]; idx[o + 2] = raw[t * 3 + 2]; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(join(c.nor, Int16Array), 4, true));
    attrs.forEach((t, j) => g.setAttribute(t.name, new THREE.BufferAttribute(join(c.ex[j], t.type), t.size, !!t.norm))); g.setIndex(new THREE.BufferAttribute(idx, 1)); g.computeBoundingBox();
    out.push({ g, ends, box: g.boundingBox.clone() });
  }
  return out;
}
const batches = new Set(), loose = new Set();
function toBatch(cells, mat) {
  let nv = 0, ni = 0; for (const c of cells) { nv += c.g.attributes.position.count; ni += c.g.index.count; }
  const b = new THREE.BatchedMesh(cells.length, nv, ni, mat); b.sortObjects = false; b.matrixAutoUpdate = false;
  b.userData.cells = cells.map((c) => { const id = b.addGeometry(c.g); b.addInstance(id); c.g.dispose(); return { info: b._geometryInfo[id], full: b._geometryInfo[id].count, ends: c.ends, box: c.box }; });
  b.computeBoundingBox(); b.computeBoundingSphere(); batches.add(b);
  b.addEventListener('dispose', () => batches.delete(b));
  return b;
}
const P0 = new THREE.Vector3(), P0B = new THREE.Vector3();
function tuneBatches() { // how small a triangle each cell still draws, from its distance
  camera.getWorldPosition(P0);
  for (const b of batches) for (const c of b.userData.cells) {
    const d = c.box.distanceToPoint(P0), a = (d * minAngle) ** 2; let k = TIER.length; while (k > 0 && TIER[k - 1] < a) k--;
    const n = k === TIER.length ? c.full : Math.max(c.ends[k], 3); if (c.info.count !== n) { c.info.count = n; b._visibilityChanged = true; }
  }
  for (const o of loose) o.visible = o.geometry.boundingSphere.center.distanceTo(P0B.copy(P0).applyMatrix4(M4.copy(o.matrixWorld).invert())) - o.geometry.boundingSphere.radius < o.userData.far;
}

// ---------- meshes with atlases ----------
// Streams the atlas layers two per frame straight from the transcoder's
// buffers (no joined copy), then lets those buffers go.
async function arrayOf(maps, done) { // done(map): nobody else still needs its pixels
  const a = maps[0], W = a.image.width, H = a.image.height;
  const mips = a.mipmaps.map((m, l) => ({ width: m.width, height: m.height, data: { BYTES_PER_ELEMENT: 1, subarray: (x, y) => maps[Math.round(x / (y - x))].mipmaps[l].data } }));
  const t = new THREE.CompressedArrayTexture(mips, W, H, maps.length, a.format, a.type);
  t.colorSpace = a.colorSpace; t.minFilter = a.minFilter; t.magFilter = a.magFilter; t.generateMipmaps = false; t.anisotropy = a.anisotropy;
  for (let i = 0; i < maps.length; i++) { t.addLayerUpdate(i); if (i % 2 && i + 1 < maps.length) continue; t.needsUpdate = true; renderer.initTexture(t); for (const q of [maps[i], maps[i - 1]]) if (q && done(q)) q.mipmaps.forEach((m) => { m.data = null; }); await frame(); }
  return t;
}
// attr: { name, of(mesh) -> BufferAttribute }, stored with the layer number x 10000 added.
// filter(mesh) -> (a, b, c) => true to leave a triangle out; material(texture, like) -> Material.
async function batchAtlas(root, { filter, material, attr, layer = 0, alive = () => true, name = 'atlas-batch', leftoverFar = 190 }) {
  const list = []; root.updateMatrixWorld(true); root.traverse((o) => { if (o.isMesh && o.geometry.index) list.push(o); });
  const size = (m) => (m.map?.isCompressedTexture ? `${m.map.image.width}x${m.map.image.height}:${m.map.format}:${m.map.mipmaps.length}:${m.transparent ? 1 : 0}` : ''), by = new Map();
  for (const o of list) { const k = size(o.material); if (k) { if (!by.has(k)) by.set(k, []); by.get(k).push(o); } }
  const made = [], taken = new Set(), left = new Map(); // meshes still waiting for each atlas: an opaque and a see-through mesh may share one
  for (const o of list) if (o.material.map) left.set(o.material.map, (left.get(o.material.map) || 0) + 1);
  for (const main of [...by.values()].sort((a, b) => b.length - a.length)) { // one array texture per atlas size
  const all = [...new Set(main.map((o) => o.material.map))]; if (all.length < 2) continue; main.forEach((o) => taken.add(o));
  for (let first = 0; first < all.length; first += maxLayers) {
    const maps = all.slice(first, first + maxLayers), part = main.filter((o) => maps.includes(o.material.map));
    const src = part.map((o) => ({ P: o.geometry.attributes.position, N: o.geometry.attributes.normal, U: o.geometry.attributes.uv, W: o.geometry.attributes[attr], L: maps.indexOf(o.material.map), I: o.geometry.index, M: o.matrixWorld, drop: filter && filter(o) }));
    const cells = await buildCells(src, cell, [
      { name: 'uv', size: 2, type: Float32Array, get: (s, a, o, i) => { o[i] = s.U.getX(a); o[i + 1] = s.U.getY(a); } },
      { name: attr, size: 1, type: Float32Array, get: (s, a, o, i) => { o[i] = (s.W ? s.W.getX(a) : 0) + 10000 * s.L; } }]); // caller's value + layer x 10000
    if (!alive()) { for (const m of made) m.userData.free(); return null; }
    for (const o of part) left.set(o.material.map, left.get(o.material.map) - 1);
    const tex = await arrayOf(maps, (m) => !left.get(m)), mat = material(tex, part[0].material), mesh = toBatch(cells, mat);
    mesh.name = name; mesh.castShadow = false; mesh.receiveShadow = true; if (layer) mesh.layers.enable(layer);
    mesh.userData.free = () => { mesh.dispose(); mat.dispose(); tex.dispose(); }; made.push(mesh);
    for (const o of part) { o.parent.remove(o); o.geometry.dispose(); if (!left.get(o.material.map)) o.material.map.dispose(); o.material.dispose(); }
  }
  }
  // The rest (a few cut-out quads and small textures) stays as it came.
  for (const o of list) if (!taken.has(o)) { o.material.forceSinglePass = true; o.castShadow = false; o.receiveShadow = true; if (layer) o.layers.enable(layer); o.geometry.computeBoundingSphere(); o.userData.far = leftoverFar; loose.add(o); o.geometry.addEventListener('dispose', () => loose.delete(o)); }
  for (const mesh of made) { root.add(mesh); mesh.matrix.copy(root.matrixWorld).invert(); mesh.matrixWorldNeedsUpdate = true; }
  return made;
}

// ---------- plain static meshes ----------
// pick(material) -> { mat, color?, extra? }; extra names a float attribute to carry over.
async function batchStatics(group, pick, layer = 0) {
  const by = new Map(), gone = []; group.updateMatrixWorld(true);
  group.traverse((o) => { if (!o.isMesh || o.isInstancedMesh || o.isBatchedMesh) return; const p = pick(o.material, o); if (!p) return; if (!by.has(p.mat)) by.set(p.mat, { p, src: [], cast: false }); const e = by.get(p.mat), g = o.geometry; if (!g.attributes.normal) g.computeVertexNormals();
    e.src.push({ P: g.attributes.position, N: g.attributes.normal, X: p.extra && g.attributes[p.extra], C: p.color && new THREE.Color(p.color), V: g.attributes.color, I: g.index, M: o.matrixWorld, drop: o.userData.drop }); gone.push(o); });
  const out = [];
  for (const [mat, { p, src }] of by) {
    const attrs = []; if (p.color) attrs.push({ name: 'color', size: 4, type: Uint16Array, norm: true, get: (s, a, o, i) => { const k = s.C; for (let c = 0; c < 3; c++) o[i + c] = Math.round(65535 * Math.min(1, [k.r, k.g, k.b][c] * (s.V ? s.V.getComponent(a, c) : 1))); o[i + 3] = 65535; } });
    if (p.extra) attrs.push({ name: p.extra, size: 1, type: Float32Array, get: (s, a, o, i) => { o[i] = s.X ? s.X.getX(a) : 0; } });
    const m = toBatch(await buildCells(src, staticCell, attrs), mat); m.name = 'static-' + (p.name || 'solid'); m.castShadow = false; m.receiveShadow = true; if (layer && p.sun !== false) m.layers.enable(layer); out.push(m);
  }
  for (const o of gone) { o.parent?.remove(o); if (!o.userData.keepGeo) o.geometry.dispose(); }
  for (const m of out) { group.add(m); m.matrix.copy(group.matrixWorld).invert(); m.matrixWorldNeedsUpdate = true; }
  return out;
}

// ---------- instanced kinds ----------
const pools = new Map();
const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), p = new THREE.Vector3(), s = new THREE.Vector3(), C = new THREE.Color();
// o: { far, swap, lite (geometry), near (live shadow radius), seed (per-instance attribute name), rad }
function definePool(name, geo, mat, o = {}) {
  if (pools.has(name)) return;
  geo.computeBoundingSphere(); const S = geo.boundingSphere;
  pools.set(name, { name, geo, mat, far: 200, swap: 1e9, near: 0, lite: null, ...o, off: S.center.y, rad: S.radius + Math.hypot(S.center.x, S.center.z), owners: new Map(), mesh: [null, null] });
}
// list: { x, y, z (scene), yaw, sx, sy, sz, color?, seed? }
function fillPool(name, owner, list) {
  const P = pools.get(name); if (!P || !list.length) return;
  const n = list.length, m = new Float32Array(n * 16), c = new Float32Array(n * 3).fill(1), w = new Float32Array(n * 4), sd = new Float32Array(n);
  list.forEach((t, i) => { const a = t.sx ?? 1, b = t.sy ?? 1, d = t.sz ?? 1; M4.compose(p.set(t.x, t.y, t.z), Q.setFromAxisAngle(Y, t.yaw || 0), s.set(a, b, d)).toArray(m, i * 16); if (t.color) t.color.toArray(c, i * 3); const k = Math.max(a, b, d); w.set([t.x, t.y + P.off * b, t.z, P.rad * k], i * 4); sd[i] = t.seed || 0; });
  const l = P.owners.get(owner) || []; l.push({ n, m, c, w, sd }); P.owners.set(owner, l); dirty = true;
}
function dropPools(owner) { for (const P of pools.values()) if (P.owners.delete(owner)) dirty = true; }
function meshOf(P, k, need) {
  let m = P.mesh[k]; if (m && m.instanceMatrix.count >= need) return m;
  const cap = Math.ceil(need * 1.35) + 8, g = (k ? P.lite : P.geo).clone(); if (m) { parent.remove(m); m.geometry.dispose(); m.dispose(); }
  if (P.seed) g.setAttribute(P.seed, new THREE.InstancedBufferAttribute(new Float32Array(cap), 1).setUsage(THREE.DynamicDrawUsage));
  m = P.mesh[k] = new THREE.InstancedMesh(g, P.mat, cap); m.name = P.name + (k ? '-far' : ''); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); if (P.tint) { m.setColorAt(0, C.setRGB(1, 1, 1)); m.instanceColor.setUsage(THREE.DynamicDrawUsage); }
  m.frustumCulled = false; m.receiveShadow = P.receive !== false; m.castShadow = !k && P.near > 0; if (P.order) m.renderOrder = P.order;
  m.onBeforeShadow = () => { m.userData.all = m.count; m.count = m.userData.near; }; m.onAfterShadow = () => { m.count = m.userData.all; }; // the near ones come first in the buffer
  parent.add(m); return m;
}
let dirty = false, at = 0, tuned = 0; const lastP = new THREE.Vector3(1e9, 0, 0), lastQ = new THREE.Quaternion(), F = new THREE.Frustum(), PM = new THREE.Matrix4(), cam2 = new THREE.PerspectiveCamera();
const pick = [[], []], K = scale;
function update(stopped) {
  const now = performance.now(); if (now - tuned > 350) { tuned = now; tuneBatches(); }
  if (stopped || now - at < 70) return; camera.getWorldPosition(P0);
  if (!dirty && P0.distanceToSquared(lastP) < 1.2 && Math.abs(lastQ.dot(camera.quaternion)) > 0.9997 && now - at < 1500) return;
  at = now; dirty = false; lastP.copy(P0); lastQ.copy(camera.quaternion);
  cam2.copy(camera); cam2.fov = Math.min(125, camera.fov * 1.22 + 5); cam2.updateProjectionMatrix(); F.setFromProjectionMatrix(PM.multiplyMatrices(cam2.projectionMatrix, camera.matrixWorldInverse));
  const pl = F.planes, cx = P0.x, cy = P0.y, cz = P0.z, hx = (focus || P0).x, hz = (focus || P0).z;
  for (const P of pools.values()) {
    const far = P.far * K, swap = P.lite ? P.swap * K : 1e9; pick[0].length = pick[1].length = 0; const late = [];
    if (!P.on || P.on()) for (const l of P.owners.values()) for (const e of l) for (let i = 0; i < e.n; i++) {
      const x = e.w[i * 4], y = e.w[i * 4 + 1], z = e.w[i * 4 + 2], r = e.w[i * 4 + 3], d = Math.hypot(x - cx, y - cy, z - cz) - r; if (d > far) continue;
      const by = P.near > 0 && Math.hypot(x - hx, z - hz) < P.near; let vis = true;
      for (let k = 0; k < 4; k++) { const q = pl[k]; if (q.normal.x * x + q.normal.y * y + q.normal.z * z + q.constant < -r) { vis = false; break; } }
      if (by) pick[0].push(e, i); else if (vis) { if (d > swap) pick[1].push(e, i); else late.push(e, i); }
    }
    const near = pick[0].length / 2; for (const t of late) pick[0].push(t);
    for (let k = 0; k < 2; k++) {
      const l = pick[k], n = l.length / 2; if (!n) { if (P.mesh[k]) { P.mesh[k].visible = false; P.mesh[k].count = 0; } continue; }
      const m = meshOf(P, k, n), A = m.instanceMatrix.array, B = m.instanceColor?.array, S = P.seed && m.geometry.attributes[P.seed].array;
      for (let j = 0; j < n; j++) { const e = l[j * 2], i = l[j * 2 + 1], a = i * 16, b = j * 16; for (let q = 0; q < 16; q++) A[b + q] = e.m[a + q]; if (B) { B[j * 3] = e.c[i * 3]; B[j * 3 + 1] = e.c[i * 3 + 1]; B[j * 3 + 2] = e.c[i * 3 + 2]; } if (S) S[j] = e.sd[i]; }
      m.count = n; m.visible = true; m.userData.near = k ? 0 : near; m.castShadow = m.userData.near > 0;
      for (const t of [m.instanceMatrix, m.instanceColor, P.seed && m.geometry.attributes[P.seed]]) if (t) { t.clearUpdateRanges(); t.addUpdateRange(0, n * t.itemSize); t.needsUpdate = true; }
    }
  }
}
const stats = () => ({ batches: batches.size, cells: [...batches].reduce((a, b) => a + b.userData.cells.length, 0), pools: [...pools.values()].filter((P) => P.owners.size).length, placed: [...pools.values()].reduce((a, P) => a + [...P.owners.values()].flat().reduce((x, e) => x + e.n, 0), 0), drawn: [...pools.values()].reduce((a, P) => a + P.mesh.reduce((x, m) => x + (m?.visible ? m.count : 0), 0), 0) });
return { batchAtlas, batchStatics, definePool, fillPool, dropPools, update, stats };
}
