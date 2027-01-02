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
const Q = new URLSearchParams(location.search);
export const HERO_ON = Q.get('hero') !== '0';
const INK = Q.get('manhua') !== '0'; // painted-manhua shading and the front locks; off = the plain body

// Linear albedo and roughness per part. Jacket and trousers are neutral in
// the texture, so a wardrobe colour comes out true and keeps its seams.
const LOOK = {
  skin: [0xffffff, 0.58], eye: [0xffffff, 0.12], shirt: [0xffffff, 0.85],
  jacket: [0x2b2c31, 0.80], trousers: [0x282a2f, 0.84], shoe: [0xffffff, 0.34], badge: [0xd4d8de, 0.28],
};
// Ink-black cloth with a satin face: the form is drawn by the highlight and
// the rim, as a brush would, not by a grey wash over the whole suit.
if (INK) Object.assign(LOOK, { jacket: [0x17181e, 0.56], trousers: [0x14151a, 0.60], skin: [0xffffff, 0.50] });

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
  const body = new THREE.BufferGeometry(), hair = new THREE.BufferGeometry(), cut = head.opaqueTris * 3, extra = INK ? frontLocks(head, a, pos) : null;
  for (const k in shared) { body.setAttribute(k, shared[k]); hair.setAttribute(k, shared[k]); }
  body.setIndex(new THREE.BufferAttribute(a.index.subarray(0, cut), 1));
  hair.setIndex(new THREE.BufferAttribute(a.index.subarray(cut), 1));
  const rough = new Uint8Array(V), c = new THREE.Color();
  body.setAttribute('color', new THREE.BufferAttribute(new Uint16Array(V * 3), 3, true));
  for (let i = 0; i < head.opaqueVerts; i++) rough[i] = LOOK[head.parts[a.aux[i]]][1] * 255;
  body.setAttribute('aRough', new THREE.BufferAttribute(rough, 1, true));
  hair.setAttribute('aSway', new THREE.BufferAttribute(a.aux, 1, true));
  if (extra) { // the locks go behind the hair's own vertices, in the same formats
    const E = extra, n = E.count, join = (src, more) => { const o = new src.constructor(src.length + more.length); o.set(src); o.set(more, src.length); return o; };
    hair.setAttribute('position', new THREE.BufferAttribute(join(pos, E.p), 3));
    hair.setAttribute('normal', new THREE.BufferAttribute(join(a.normal, Array.from({ length: n * 4 }, (_, i) => (i % 4 === 3 ? 0 : Math.round(E.n[(i >> 2) * 3 + i % 4] * 127)))), 4, true));
    hair.setAttribute('uv', new THREE.BufferAttribute(join(a.uv, E.uv.map((v) => Math.round(v * 65535))), 2, true));
    hair.setAttribute('skinIndex', new THREE.BufferAttribute(join(a.skinIndex, Array.from({ length: n * 4 }, (_, i) => (i % 4 ? 0 : E.bone))), 4));
    hair.setAttribute('skinWeight', new THREE.BufferAttribute(join(a.skinWeight, Array.from({ length: n * 4 }, (_, i) => (i % 4 ? 0 : 255))), 4, true));
    hair.setAttribute('aSway', new THREE.BufferAttribute(join(a.aux, E.sway.map((v) => Math.round(v * 255))), 1, true));
    hair.setIndex(new THREE.BufferAttribute(join(a.index.subarray(cut), E.ix.map((i) => i + V)), 1));
  }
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

// Two curtain locks that frame the face. The mesh ends in a clean hairline,
// which reads as a helmet from the front; these ribbons start at the parting,
// sweep over the temples and end by the jaw. They hang from the head bone,
// reuse the strand texture and cost 224 triangles in the same draw.
// [start x, out at the temple, tip x, tip y, forward, width, texture column]
const LOCKS = [
  [0.006, 0.066, 0.080, -0.150, 0.018, 0.046, 0.08], [0.010, 0.076, 0.092, -0.205, 0.008, 0.048, 0.13], [0.004, 0.054, 0.066, -0.100, 0.024, 0.044, 0.18],
  [0.014, 0.082, 0.102, -0.250, -0.004, 0.044, 0.23], [0.000, 0.034, 0.050, -0.066, 0.028, 0.040, 0.16], [0.012, 0.070, 0.074, -0.175, 0.014, 0.030, 0.21],
  [-0.004, 0.014, 0.022, -0.050, 0.030, 0.032, 0.11], [0.002, 0.030, 0.030, -0.082, 0.031, 0.020, 0.20],
];
function frontLocks(head, a, pos) {
  const bone = head.bones.findIndex((b) => b[0] === 'Head'); if (bone < 0) return null;
  // the hairline: foremost and topmost hair vertex on the middle of the head
  let top = -1e9, front = -1e9; const cut = head.opaqueTris * 3;
  for (let k = cut; k < a.index.length; k++) { const i = a.index[k] * 3; if (Math.abs(pos[i]) < 0.02 && pos[i + 1] > head.bones[bone][3]) top = Math.max(top, pos[i + 1]); }
  for (let k = cut; k < a.index.length; k++) { const i = a.index[k] * 3; if (Math.abs(pos[i]) < 0.03 && pos[i + 1] > top - 0.07) front = Math.max(front, pos[i + 2]); }
  const N = 7, V = { p: [], n: [], uv: [], sway: [], ix: [] };
  for (const side of [1, -1]) for (const [x0, xm, x1, y1, fz, w, u] of LOCKS) {
    const y0 = top - 0.034, z0 = front - 0.012, ym = y0 - 0.058, base = V.p.length / 3;
    for (let i = 0; i <= N; i++) {
      const t = i / N, q = 1 - t, x = q * q * x0 + 2 * q * t * xm + t * t * x1, y = q * q * y0 + 2 * q * t * (ym + 0.022) + t * t * (y0 + y1 - 0.02), z = z0 + Math.sin(Math.min(1, t * 1.6) * Math.PI / 2) * fz - t * t * 0.046;
      const half = w * 0.5 * (i === 0 ? 0.5 : 1) * (1 - 0.97 * t ** 1.7), out = Math.min(1, 0.25 + t);
      for (const e of [-1, 1]) {
        V.p.push(side * (x + e * half * (0.35 + 0.5 * q)), y + e * half * 0.75 * q, z - e * half * 0.55);
        const nx = side * (0.35 + 0.45 * out + e * 0.22), ny = 0.42 * q + 0.08, nz = 0.85, l = Math.hypot(nx, ny, nz); V.n.push(nx / l, ny / l, nz / l);
        V.uv.push(u + e * 0.022, 0.95 - 0.86 * t); V.sway.push(0.25 * t * t);
      }
      if (i) { const k = base + i * 2; V.ix.push(k - 2, k - 1, k, k - 1, k + 1, k); }
    }
  }
  return { ...V, bone, count: V.p.length / 3 };
}

// Painted light for the body: a firm terminator, and a rim on the edge that
// turns towards the sun or the open sky, so a black suit never melts into a
// dark street behind it.
const INK_BODY = `
void RE_Direct_Ink( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) {
  IncidentLight l = directLight; float d = dot( geometryNormal, l.direction ), k = smoothstep( 0.02, 0.34, d );
  l.color *= mix( 1.0, k * 0.62 / max( d, 0.16 ), 0.55 );
  RE_Direct_Physical( l, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
  float f = 1.0 - saturate( dot( geometryNormal, geometryViewDir ) );
  reflectedLight.directSpecular += directLight.color * smoothstep( 0.62, 0.92, f ) * saturate( d * 1.4 + 0.25 ) * 0.085;
}
#undef RE_Direct
#define RE_Direct RE_Direct_Ink
`;
const INK_BODY_SKY = `
  { float f = 1.0 - saturate( dot( geometryNormal, geometryViewDir ) ), s = saturate( dot( geometryNormal, viewMatrix[1].xyz ) * 0.5 + 0.55 );
    reflectedLight.indirectSpecular += irradiance * s * smoothstep( 0.60, 0.95, f ) * 0.055;
    // a white card held by the lens: skin and shirt keep their shape against the sun, black cloth stays black
    float c = 1.0 - f; reflectedLight.indirectDiffuse += ( irradiance * vec3( 0.95, 0.80, 0.68 ) + vec3( 0.10, 0.08, 0.06 ) ) * c * c * 0.85 * BRDF_Lambert( material.diffuseContribution ); }
`;
// Silver hair: two highlights that run across the strands (Kajiya-Kay), the
// first sharp and white, the second wide, tinted and broken up strand by
// strand. Values go well past 1, so the glow pass picks them up; the colour
// underneath is a mid grey, which is what lets the silver read as metal
// instead of white paper.
const INK_HAIR = `
float hrJ = 0.0, hrTip = 0.0;
vec3 hrT( vec3 N, float shift ) { vec3 up = viewMatrix[1].xyz, T = -up + N * dot( up, N ); T = normalize( T + viewMatrix[2].xyz * 1e-3 ); return normalize( T + N * shift ); }
float hrLobe( vec3 T, vec3 H, float e ) { float d = dot( T, H ); return pow( sqrt( max( 0.0, 1.0 - d * d ) ), e ) * smoothstep( -1.0, 0.0, d ); }
void RE_Direct_Hair( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) {
  vec3 L = directLight.direction, H = normalize( L + geometryViewDir ); float d = dot( geometryNormal, L ), w = saturate( ( d + 0.35 ) / 1.35 ), lit = smoothstep( -0.30, 0.35, d );
  reflectedLight.directDiffuse += directLight.color * mix( w * w, smoothstep( 0.22, 0.62, w ) * 0.72, 0.5 ) * BRDF_Lambert( material.diffuseContribution );
  float a = hrLobe( hrT( geometryNormal, -0.16 + hrJ * 0.5 ), H, 190.0 ), b = hrLobe( hrT( geometryNormal, 0.10 + hrJ ), H, 34.0 );
  reflectedLight.directSpecular += directLight.color * lit * ( vec3( 1.0, 0.985, 0.96 ) * a * 0.55 + vec3( 0.80, 0.86, 1.0 ) * b * ( 0.055 + 0.17 * smoothstep( -0.01, 0.09, hrJ ) ) );
  float back = pow( saturate( dot( -L, geometryViewDir ) * 0.5 + 0.5 ), 6.0 ) * pow( 1.0 - saturate( dot( geometryNormal, geometryViewDir ) ), 2.0 );
  reflectedLight.directSpecular += directLight.color * back * vec3( 1.0, 0.95, 0.88 ) * 0.35; // light through the edge strands
}
#undef RE_Direct
#define RE_Direct RE_Direct_Hair
`;
const INK_HAIR_SKY = `
  { vec3 up = viewMatrix[1].xyz, H = normalize( normalize( up + geometryViewDir * 0.15 ) + geometryViewDir ); // the open sky draws the soft ring that stays when the sun is behind a tower
    float a = hrLobe( hrT( geometryNormal, -0.06 + hrJ * 0.7 ), H, 46.0 ), b = hrLobe( hrT( geometryNormal, 0.16 + hrJ ), H, 12.0 );
    reflectedLight.indirectSpecular *= 0.35; reflectedLight.indirectSpecular += irradiance * ( vec3( 0.92, 0.97, 1.0 ) * a * 0.20 + vec3( 0.72, 0.80, 1.0 ) * b * 0.045 ); }
`;

// shade(sh): optional last word for the scene that owns the body, e.g. the
// shadow of the buildings around it.
function materials(bodyMap, hairMap, sway, shade) {
  const body = new THREE.MeshStandardMaterial({ map: bodyMap, vertexColors: true, roughness: 1, metalness: 0 });
  body.onBeforeCompile = (sh) => {
    sh.vertexShader = 'attribute float aRough; varying float vRough;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vRough = aRough;');
    sh.fragmentShader = 'varying float vRough;\n' + sh.fragmentShader.replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vRough;');
    if (INK) sh.fragmentShader = sh.fragmentShader.replace('#include <lights_physical_pars_fragment>', '#include <lights_physical_pars_fragment>\n' + INK_BODY).replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n' + INK_BODY_SKY);
    if (shade) shade(sh);
  };
  body.customProgramCacheKey = () => 'hero-body' + (INK ? '-ink' : '') + (shade ? '-lit' : '');
  const hair = new THREE.MeshStandardMaterial({ map: hairMap, alphaTest: 0.38, side: THREE.DoubleSide, roughness: 0.52, metalness: 0 });
  hair.forceSinglePass = true;
  hair.onBeforeCompile = (sh) => {
    sh.uniforms.uSway = { value: sway };
    sh.vertexShader = 'attribute float aSway; uniform vec3 uSway;\n' + sh.vertexShader.replace('#include <skinning_vertex>', '#include <skinning_vertex>\n  transformed += uSway * (aSway * aSway);');
    // The normals already point away from the head; flipping them on the far
    // side of a card would turn half of the strands black.
    sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('normal *= faceDirection;', ''));
    if (INK) sh.fragmentShader = sh.fragmentShader.replace('#include <lights_physical_pars_fragment>', '#include <lights_physical_pars_fragment>\n' + INK_HAIR)
      // hrJ: how far this strand's own streak departs from its neighbourhood; the drawn-in shine of the texture is flattened first
      .replace('#include <map_fragment>', `#include <map_fragment>
  { float l = dot( diffuseColor.rgb, vec3( 0.3333 ) ), m = dot( texture2D( map, vMapUv, 4.0 ).rgb, vec3( 0.3333 ) ); hrJ = clamp( ( l - m ) * 0.9, -0.14, 0.14 );
    diffuseColor.rgb = vec3( 0.150, 0.162, 0.190 ) * clamp( 1.0 + ( l / max( m, 0.04 ) - 1.0 ) * 1.5, 0.35, 1.7 ) * mix( 0.66, 1.15, smoothstep( 0.02, 0.50, m ) ); }`)
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n' + INK_HAIR_SKY);
    if (shade) shade(sh);
  };
  hair.customProgramCacheKey = () => 'hero-hair' + (INK ? '-ink' : '') + (shade ? '-lit' : '');
  return { body, hair };
}

export async function loadHero(shade = null, timeoutMs = 20000) {
  const ctrl = new AbortController(), timer = setTimeout(() => ctrl.abort(), timeoutMs), tl = new THREE.TextureLoader();
  try {
    const [bin, bodyMap, hairMap] = await Promise.all([readBin(DIR + 'hero.bin.gz' + V, ctrl.signal), tl.loadAsync(DIR + 'hero-body.webp' + V), tl.loadAsync(DIR + 'hero-hair.webp' + V)]);
    for (const t of [bodyMap, hairMap]) { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; }
    return makeHero(decodeHero(bin), bodyMap, hairMap, shade);
  } finally { clearTimeout(timer); }
}

export function makeHero(data, bodyMap = null, hairMap = null, shade = null) {
  const sway = new THREE.Vector3(), vel = new THREE.Vector3(), prev = new THREE.Vector3(), want = new THREE.Vector3();
  const geo = geometries(data), mat = materials(bodyMap, hairMap, sway, shade), bones = data.head.bones;
  let meshes = [], fresh = true, skeleton = null;

  function hang(parent, list, inverses) { // (re)bind both meshes to a skeleton under `parent`
    for (const m of meshes) m.removeFromParent();
    const sk = skeleton = new THREE.Skeleton(list, inverses);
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

    // World position of a joint of whatever skeleton the body hangs on now.
    joint(name, out) {
      const i = bones.findIndex((b) => b[0] === name), b = i < 0 || !skeleton ? null : skeleton.bones[i];
      return b ? out.setFromMatrixPosition(b.matrixWorld) : null;
    },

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
