#!/usr/bin/env node
// Player body guard (tst/js/hero.js + tst/hero/*). No browser, no GPU, no npm:
// three.js is replaced by the few classes hero.js touches.
//   1. files and mesh stay inside the phone budget,
//   2. the mesh is sound: indices, weights, parts, height, soles on the ground,
//   3. every joint player.js swings by hand exists in it,
//   4. dressing a rig swaps the surface and nothing else, and refuses a rig
//      that lacks a joint instead of half-dressing it,
//   5. hair sway stays small, settles, and ignores teleports,
//   6. player.js draws no stand-in primitives, and clones the passers-by
//      before the player is dressed.
// Negative controls: broken weights, a missing joint and the old capsule
// figure must each be caught.
import { readFileSync, statSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';

const at = (f) => new URL('../tst/' + f, import.meta.url);
let fail = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fail++; };

// ---- the few three.js classes
class V3 {
  constructor(x = 0, y = 0, z = 0) { this.set(x, y, z); }
  set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
  copy(v) { return this.set(v.x, v.y, v.z); }
  sub(v) { return this.subVectors(this, v); }
  subVectors(a, b) { return this.set(a.x - b.x, a.y - b.y, a.z - b.z); }
  addScaledVector(v, k) { return this.set(this.x + v.x * k, this.y + v.y * k, this.z + v.z * k); }
  multiplyScalar(k) { return this.set(this.x * k, this.y * k, this.z * k); }
  lengthSq() { return this.x ** 2 + this.y ** 2 + this.z ** 2; }
}
class Node3 {
  constructor() { this.name = ''; this.children = []; this.parent = null; this.position = new V3(); this.rotation = new V3(); }
  add(...list) { for (const o of list) { o.removeFromParent(); o.parent = this; this.children.push(o); } return this; }
  removeFromParent() { if (this.parent) this.parent.children.splice(this.parent.children.indexOf(this), 1); this.parent = null; }
  traverse(f) { f(this); for (const c of [...this.children]) c.traverse(f); }
  updateWorldMatrix() {}
}
class Skinned extends Node3 { constructor(g, m) { super(); this.isMesh = this.isSkinnedMesh = true; this.geometry = g; this.material = m; } bind(sk) { this.skeleton = sk; } }
class Attr { constructor(array, size) { this.array = array; this.size = size; } setXYZ(i, ...v) { this.array.set(v.map((x) => Math.round(x * 65535)), i * this.size); } }
class Geo { constructor() { this.attributes = {}; } setAttribute(k, a) { this.attributes[k] = a; } setIndex(i) { this.index = i; } }
class Col { set(hex) { [this.r, this.g, this.b] = [16, 8, 0].map((s) => ((hex >> s) & 255) / 255); return this; } }
globalThis.__THREE = { Vector3: V3, Bone: Node3, Skeleton: class { constructor(b, i) { this.bones = b; this.boneInverses = i; } }, SkinnedMesh: Skinned,
  BufferAttribute: Attr, BufferGeometry: Geo, Color: Col, Matrix4: class { makeTranslation() { return this; } },
  MeshStandardMaterial: class { constructor(o) { Object.assign(this, o); } }, MathUtils: { clamp: (v, a, b) => Math.max(a, Math.min(b, v)) }, DoubleSide: 2 };
globalThis.location = { search: '' };
const src = readFileSync(at('js/hero.js'), 'utf8').replace(/^import \* as THREE from 'three';$/m, 'const THREE = globalThis.__THREE;');
const { decodeHero, makeHero } = await import('data:text/javascript;base64,' + Buffer.from(src).toString('base64'));

// ---- 1. budget
const files = ['hero/hero.bin.gz', 'hero/hero-body.webp', 'hero/hero-hair.webp'], bytes = files.reduce((n, f) => n + statSync(at(f)).size, 0);
ok(bytes < 900e3, `three files, ${(bytes / 1000).toFixed(0)} KB in total (limit 900)`);
for (const f of files.slice(1)) ok(readFileSync(at(f)).toString('latin1', 8, 12) === 'WEBP', f + ' is a webp');
const raw = gunzipSync(readFileSync(at(files[0]))), load = () => decodeHero(new Uint8Array(raw).buffer);
const data = load(), { head, a } = data;
ok(head.tris <= 40000 && head.verts < 65536, `${head.tris} triangles, ${head.verts} vertices (limits 40,000 and 65,535)`);

// ---- 2. mesh
function sound({ head: h, a: d }) { // returns the problems found
  const bad = [];
  if (d.position.length !== h.verts * 3 || d.skinWeight.length !== h.verts * 4 || d.index.length !== h.tris * 3) bad.push('array sizes');
  if (d.index.some((i) => i >= h.verts)) bad.push('index out of range');
  if (d.skinIndex.some((i) => i >= h.bones.length)) bad.push('bone out of range');
  for (let i = 0; i < h.verts; i++) if (d.skinWeight[i * 4] + d.skinWeight[i * 4 + 1] + d.skinWeight[i * 4 + 2] + d.skinWeight[i * 4 + 3] !== 255) { bad.push('weights do not add up'); break; }
  if (h.bones.some((b, i) => b[1] >= i || (b[1] < 0) !== (i === 0))) bad.push('bone order');
  return bad;
}
ok(sound(data).length === 0, 'indices, weights and bone order are sound ' + sound(data));
ok(head.parts.every((p, i) => a.aux.subarray(0, head.opaqueVerts).includes(i)), 'every part is present: ' + head.parts.join(', '));
ok(a.index.subarray(0, head.opaqueTris * 3).every((i) => i < head.opaqueVerts) && a.index.subarray(head.opaqueTris * 3).every((i) => i >= head.opaqueVerts), 'body and hair do not share vertices');
const height = head.hi[1] - head.lo[1];
ok(Math.abs(head.lo[1]) < 0.005 && height > 1.65 && height < 1.9, `soles at ${(head.lo[1] * 100).toFixed(1)} cm, ${height.toFixed(2)} m tall with hair`);

// ---- 3. joints used by the stand-in motion
const player = readFileSync(at('js/player.js'), 'utf8'), names = new Set(head.bones.map((b) => b[0]));
const used = [...new Set([...player.matchAll(/\bJ\.([A-Z]\w+)/g)].map((m) => m[1]))];
ok(used.length >= 6 && used.every((n) => names.has(n)), 'joints swung by player.js exist: ' + used.join(', '));

// ---- 4. standing in, then dressing
const hero = makeHero(data), street = new Node3(), J = hero.stand(street);
ok(used.every((n) => J[n]) && street.children.length === 3, 'stand(): a joint tree and two meshes');
function rig(drop) { // a loaded character: 65 joints, a few more than needed, six meshes
  const g = new Node3(), list = head.bones.map((b) => { const o = new Node3(); o.name = 'mixamorig' + b[0]; return o; }).filter((o) => o.name !== 'mixamorig' + drop);
  while (list.length < 65) { const o = new Node3(); o.name = 'mixamorigExtra' + list.length; list.unshift(o); }
  g.add(list[0]);
  for (let i = 0; i < 6; i++) { const m = new Skinned(new Geo(), {}); m.name = 'Ch42_' + i; m.bind(new __THREE.Skeleton(list, list.map((o) => 'inv ' + o.name))); g.add(m); }
  return g;
}
const meshes = (g) => g.children.filter((o) => o.isSkinnedMesh);
const worn = rig();
ok(hero.dress(worn) && meshes(worn).length === 2 && meshes(worn).every((m) => m.name.startsWith('hero-')), 'dress(): six meshes become two');
ok(meshes(worn).every((m) => m.skeleton.bones.every((b, i) => b.name === 'mixamorig' + head.bones[i][0] && m.skeleton.boneInverses[i] === 'inv ' + b.name)), 'dress(): each bone keeps its own inverse bind matrix');
ok(meshes(street).length === 0, 'dress(): the stand-in gives its meshes up');
ok(meshes(worn).filter((m) => m.castShadow).length === 1, 'one shadow caster');
const colour = () => { const i = a.aux.indexOf(head.parts.indexOf('jacket')); return [...meshes(worn)[0].geometry.attributes.color.array.subarray(i * 3, i * 3 + 3)].join(); };
const black = colour();
ok(hero.paint('jacket', 0xff0000) && colour() === '65535,0,0' && hero.paint('jacket', null) && colour() === black, 'wardrobe colour goes on and comes off');
for (const p of [...readFileSync(at('js/room.js'), 'utf8').matchAll(/\bpaint\('(\w+)'/g)].map((m) => m[1])) ok(head.parts.includes(p), `room.js paints an existing part: ${p}`);

// ---- 5. hair
const h2 = makeHero(load()), g2 = rig(), pos = new V3(), sh = { uniforms: {}, vertexShader: '', fragmentShader: '' };
globalThis.__THREE.ShaderChunk = { normal_fragment_begin: '' };
h2.dress(g2); meshes(g2)[1].material.onBeforeCompile(sh);
const sway = sh.uniforms.uSway.value, size = () => Math.sqrt(sway.lengthSq());
let peak = 0;
const run = (sec, v, yaw = 0, dt = 1 / 30) => { for (let t = 0; t < sec; t += dt) { pos.x += Math.sin(yaw) * v * dt; pos.z += Math.cos(yaw) * v * dt; h2.update(dt, pos, yaw); peak = Math.max(peak, size()); } };
run(2, 7); const running = sway.z;
ok(running < -0.03 && peak < 0.2, `running: tips trail ${(-running * 100).toFixed(1)} cm behind, peak ${(peak * 100).toFixed(1)} cm`);
run(3, 0); ok(size() < 0.003, 'standing: settles within 3 s');
pos.x += 300; h2.update(1 / 30, pos, 0); ok(size() < 0.005, 'teleport: no gust');
peak = 0; run(4, 7, 1.2, 0.25); ok(peak < 0.25, 'slow frames (4 fps): stays bounded');

// ---- 6. wiring in player.js
const primitive = (s) => /new THREE\.(Capsule|Sphere|Cylinder|Box|Cone)Geometry/.test(s);
ok(!primitive(player), 'player.js builds no body out of primitives');
const npc = player.indexOf('spawnNpcs();'), dress = player.indexOf('dressBryce();', npc);
ok(npc > 0 && dress > npc, 'passers-by are cloned before the player is dressed');

// ---- negative controls
const torn = load(); torn.a.skinWeight[2] += 9;
ok(sound(torn).includes('weights do not add up'), 'control: broken weights are caught');
const odd = rig('LeftHand'), h3 = makeHero(load());
ok(h3.dress(odd) === false && meshes(odd).length === 6, 'control: a rig without LeftHand is left as it was');
ok(primitive('new THREE.Mesh(new THREE.CapsuleGeometry(0.35, 0.7, 4, 12), m)'), 'control: the old capsule figure is caught');
if (fail) { console.error(`${fail} failed`); process.exit(1); }
console.log('hero: all passed');
