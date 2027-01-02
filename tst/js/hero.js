// The player's own body: silver waist-length hair, black suit, white shirt.
//
// The rig and every motion clip still come from the Mixamo file on R2
// (?hero=0 shows that file's own look again). This module only swaps what is
// drawn on those bones: one compact mesh and two textures in tst/hero/, built
// by tools/tst-hero/ from CC0 MakeHuman parts and shaped to the rig's bind
// pose. They are same-origin and under 1 MB, so the body is standing there
// before the city is; until the clips arrive it hangs on a plain copy of the
// joints that player.js swings by hand.
//
// Nothing here knows about TST: give it a group whose skeleton uses the
// Mixamo joint names and it will dress it.
import * as THREE from 'three';

const DIR = './hero/';
const V = new URL(import.meta.url).search; // this module's own ?v=: mesh and atlas must be from the same build
export const HERO_ON = new URLSearchParams(location.search).get('hero') !== '0';

// Linear albedo and roughness per part. Jacket and trousers are neutral in
// the texture, so a wardrobe colour comes out true and keeps its seams.
const LOOK = {
  skin: [0xffffff, 0.58], eye: [0xffffff, 0.12], shirt: [0xffffff, 0.85],
  jacket: [0x2b2c31, 0.80], trousers: [0x282a2f, 0.84], shoe: [0xffffff, 0.34], badge: [0xd4d8de, 0.28],
};

async function readBin(url, signal) {
  const r = await fetch(url, { signal });
  if (!r.ok) throw new Error(url + ' ' + r.status);
  const bytes = new Uint8Array(await r.arrayBuffer());
  if (bytes[0] !== 0x1f || bytes[1] !== 0x8b) return bytes.buffer; // the server inflated it already
  return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}

// 'HERO', u32 header length, JSON header, then the typed arrays it lists.
export function decodeHero(buf) {
  const dv = new DataView(buf);
  if (dv.getUint32(0, false) !== 0x4845524f) throw new Error('hero: bad magic');
  const n = dv.getUint32(4, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, n)));
  const T = { u1: Uint8Array, i1: Int8Array, u2: Uint16Array, u4: Uint32Array }, a = {};
  for (const [name, type, off, len] of head.chunks) a[name] = new T[type](buf, 8 + n + off, len);
  return { head, a };
}

function geometries({ head, a }) {
  const V = head.verts, lo = head.lo, size = head.hi.map((h, i) => h - lo[i]), pos = new Float32Array(V * 3);
  for (let i = 0; i < pos.length; i++) pos[i] = lo[i % 3] + a.position[i] / 65535 * size[i % 3];
  const shared = {
    position: new THREE.BufferAttribute(pos, 3), normal: new THREE.BufferAttribute(a.normal, 4, true),
    uv: new THREE.BufferAttribute(a.uv, 2, true), skinIndex: new THREE.BufferAttribute(a.skinIndex, 4),
    skinWeight: new THREE.BufferAttribute(a.skinWeight, 4, true),
  };
  const body = new THREE.BufferGeometry(), hair = new THREE.BufferGeometry(), cut = head.opaqueTris * 3;
  for (const k in shared) { body.setAttribute(k, shared[k]); hair.setAttribute(k, shared[k]); }
  body.setIndex(new THREE.BufferAttribute(a.index.subarray(0, cut), 1));
  hair.setIndex(new THREE.BufferAttribute(a.index.subarray(cut), 1));
  const rough = new Uint8Array(V), c = new THREE.Color();
  body.setAttribute('color', new THREE.BufferAttribute(new Uint16Array(V * 3), 3, true));
  for (let i = 0; i < head.opaqueVerts; i++) rough[i] = LOOK[head.parts[a.aux[i]]][1] * 255;
  body.setAttribute('aRough', new THREE.BufferAttribute(rough, 1, true));
  hair.setAttribute('aSway', new THREE.BufferAttribute(a.aux, 1, true));
  const paint = (part, hex) => {
    const id = head.parts.indexOf(part), col = body.attributes.color;
    if (id < 0) return false;
    c.set(hex ?? LOOK[part][0]); // hex is sRGB; Color holds it linear
    for (let i = 0; i < head.opaqueVerts; i++) if (a.aux[i] === id) col.setXYZ(i, c.r, c.g, c.b);
    col.needsUpdate = true;
    return true;
  };
  head.parts.forEach((p) => paint(p, null));
  return { body, hair, paint };
}

function materials(bodyMap, hairMap, sway) {
  const body = new THREE.MeshStandardMaterial({ map: bodyMap, vertexColors: true, roughness: 1, metalness: 0 });
  body.onBeforeCompile = (sh) => {
    sh.vertexShader = 'attribute float aRough; varying float vRough;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vRough = aRough;');
    sh.fragmentShader = 'varying float vRough;\n' + sh.fragmentShader.replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vRough;');
  };
  body.customProgramCacheKey = () => 'hero-body';
  const hair = new THREE.MeshStandardMaterial({ map: hairMap, alphaTest: 0.38, side: THREE.DoubleSide, roughness: 0.52, metalness: 0 });
  hair.forceSinglePass = true;
  hair.onBeforeCompile = (sh) => {
    sh.uniforms.uSway = { value: sway };
    sh.vertexShader = 'attribute float aSway; uniform vec3 uSway;\n' + sh.vertexShader.replace('#include <skinning_vertex>', '#include <skinning_vertex>\n  transformed += uSway * (aSway * aSway);');
    // The normals already point away from the head; flipping them on the far
    // side of a card would turn half of the strands black.
    sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('normal *= faceDirection;', ''));
  };
  hair.customProgramCacheKey = () => 'hero-hair';
  return { body, hair };
}

export async function loadHero(timeoutMs = 20000) {
  const ctrl = new AbortController(), timer = setTimeout(() => ctrl.abort(), timeoutMs), tl = new THREE.TextureLoader();
  try {
    const [bin, bodyMap, hairMap] = await Promise.all([readBin(DIR + 'hero.bin.gz' + V, ctrl.signal), tl.loadAsync(DIR + 'hero-body.webp' + V), tl.loadAsync(DIR + 'hero-hair.webp' + V)]);
    for (const t of [bodyMap, hairMap]) { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; }
    return makeHero(decodeHero(bin), bodyMap, hairMap);
  } finally { clearTimeout(timer); }
}

export function makeHero(data, bodyMap = null, hairMap = null) {
  const sway = new THREE.Vector3(), vel = new THREE.Vector3(), prev = new THREE.Vector3(), want = new THREE.Vector3();
  const geo = geometries(data), mat = materials(bodyMap, hairMap, sway), bones = data.head.bones;
  let meshes = [], fresh = true;

  function hang(parent, list, inverses) { // (re)bind both meshes to a skeleton under `parent`
    for (const m of meshes) m.removeFromParent();
    const sk = new THREE.Skeleton(list, inverses);
    meshes = ['body', 'hair'].map((k) => {
      const m = new THREE.SkinnedMesh(geo[k], mat[k]);
      m.name = 'hero-' + k;
      m.frustumCulled = false; // always on camera; skip the per-pose bounding sphere
      m.castShadow = k === 'body'; // the hair falls inside the jacket's shadow
      m.receiveShadow = true;
      parent.add(m);
      m.updateWorldMatrix(true, false);
      m.bind(sk, new THREE.Matrix4());
      return m;
    });
  }

  return {
    get meshes() { return meshes; },
    paint: geo.paint,

    // Before the clips arrive: a bare joint tree, no axes rotated, so
    // player.js can swing limbs with plain rotation.x. Returns joints by name.
    stand(parent) {
      const J = {}, at = (b) => new THREE.Vector3(b[2], b[3], b[4]);
      const list = bones.map((b) => {
        const o = new THREE.Bone(); o.name = b[0]; o.position.copy(at(b)); J[b[0]] = o;
        if (b[1] >= 0) { o.position.sub(at(bones[b[1]])); J[bones[b[1]][0]].add(o); }
        return o;
      });
      parent.add(list[0]);
      hang(parent, list, bones.map((b) => new THREE.Matrix4().makeTranslation(-b[2], -b[3], -b[4])));
      return J;
    },

    // Take over a loaded Mixamo character: same joints, same inverse bind
    // matrices, new surface. Returns false (and changes nothing) if a joint is
    // missing, so the file keeps its own look.
    dress(group) {
      let src = null;
      const old = [];
      group.traverse((o) => { if (o.isSkinnedMesh && !o.name.startsWith('hero-')) { old.push(o); if (!src || o.skeleton.bones.length > src.bones.length) src = o.skeleton; } });
      if (!src) return false;
      const ix = bones.map((b) => src.bones.findIndex((s) => s.name.replace(/^mixamorig:?/, '') === b[0]));
      if (ix.includes(-1)) return false;
      hang(group, ix.map((i) => src.bones[i]), ix.map((i) => src.boneInverses[i]));
      for (const m of old) m.removeFromParent();
      fresh = true;
      return true;
    },

    // Hair tips trail the walk: a damped spring on the body's own motion, in
    // the body's frame. Kept small; the skinning already follows the back.
    update(dt, pos, yaw) {
      if (fresh || dt <= 0) { prev.copy(pos); fresh = false; }
      want.subVectors(pos, prev); prev.copy(pos);
      if (want.lengthSq() > 9) want.set(0, 0, 0); // a teleport, not a gust
      const c = Math.cos(yaw), s = Math.sin(yaw), k = dt > 0 ? 1 / dt : 0, vx = want.x * k, vz = want.z * k;
      want.set(-(vx * c - vz * s) * 0.012, 0, -(vx * s + vz * c) * 0.014);
      want.x = THREE.MathUtils.clamp(want.x, -0.08, 0.08);
      want.z = THREE.MathUtils.clamp(want.z, -0.14, 0.03); // never forward into the back
      want.y = Math.hypot(want.x, want.z) * 0.35;
      const h = Math.min(dt, 0.05);
      vel.addScaledVector(want.sub(sway), 60 * h).multiplyScalar(Math.exp(-7 * h));
      sway.addScaledVector(vel, h);
    },
  };
}
