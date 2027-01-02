// Dream wings: what carries the player while flying. Two ranks of long
// feathers and three of coverts per side, 1,080 triangles and one draw call,
// drawn only in the air. They open feather by feather from the shoulder and
// break up into loose feathers on landing. Opaque on purpose: the ink pass
// reads depth, so every feather gets its own brush line on desktop; the dark
// edge in the shader keeps them drawn on phones too. ?wings=0 turns them off.
import * as THREE from 'three';

export const WINGS_ON = new URLSearchParams(location.search).get('wings') !== '0' && new URLSearchParams(location.search).get('manhua') !== '0';
const lerp = (a, b, t) => a + (b - a) * t;

// Bone line of the right wing, metres from the shoulder blade: x out, y up.
const ARM = [[0.05, 0.02], [0.26, 0.30], [0.58, 0.42], [0.86, 0.36], [0.98, 0.26]];
function armAt(t) { const k = Math.min(ARM.length - 2, Math.floor(t * (ARM.length - 1))), f = t * (ARM.length - 1) - k; return [lerp(ARM[k][0], ARM[k + 1][0], f), lerp(ARM[k][1], ARM[k + 1][1], f)]; }

export function wingGeometry() {
  const V = { position: [], normal: [], aF: [], aQ: [], color: [] }, ix = [];
  const feather = (side, t, deg, len, wide, layer, tone, lift = 0) => {
    const [ox, ay] = armAt(t), oy = ay + lift, a = deg * Math.PI / 180, dx = Math.cos(a), dy = Math.sin(a), S = 6, base = V.position.length / 3, curl = 0.10 + 0.08 * t;
    for (let i = 0; i <= S; i++) {
      const k = i / S, half = wide * 0.5 * (k < 0.34 ? 0.34 + k * 1.77 : 0.94 - 0.12 * (k - 0.34)) * Math.sqrt(Math.max(0, 1 - Math.pow(k, 5))), bend = curl * k * k * len;
      const x = ox + dx * len * k + dy * bend, y = oy + dy * len * k - dx * bend, z = -0.05 - 0.17 * (ox + 0.4 * k * len) ** 1.5 - layer * 0.018 - k * 0.02;
      for (const e of [-1, 1]) {
        V.position.push(side * (x - dy * half * e), y + dx * half * e, z + (e > 0 ? 0.012 : 0)); const l = Math.hypot(0.22, 0.25, 1); V.normal.push(side * (-dy * e * 0.22) / l, (dx * e * 0.22 + 0.12) / l, -1 / l);
        V.aF.push(side, t, k, e); V.aQ.push(ox * side, oy); const c = tone * lerp(0.72, 1.06, Math.min(1, k * 1.5)) * (k > 0.8 ? lerp(1, 0.62, (k - 0.8) * 5) : 1); V.color.push(c * 0.94, c * 0.97, c * 1.04);
      }
      if (i) { const q = base + i * 2; if (side > 0) ix.push(q - 2, q, q - 1, q - 1, q, q + 1); else ix.push(q - 2, q - 1, q, q - 1, q + 1, q); }
    }
  };
  for (const side of [1, -1]) {
    for (let i = 0; i < 10; i++) { const u = i / 9; feather(side, lerp(0.70, 1.0, u), lerp(-74, 26, u ** 0.9), lerp(0.74, 0.98, Math.sin(u * 2.2)), 0.150, 0 + (i % 2) * 0.4, 0.80); }        // primaries, fanned
    for (let i = 0; i < 9; i++) { const u = i / 8; feather(side, lerp(0.10, 0.68, u), lerp(-104, -78, u), lerp(0.46, 0.72, u), 0.125, 1 + (i % 2) * 0.4, 0.74); }                         // secondaries
    for (let i = 0; i < 8; i++) { const u = i / 7; feather(side, lerp(0.52, 0.99, u), lerp(-80, 16, u), 0.40, 0.11, 2.2 + (i % 2) * 0.4, 0.90); }
    for (let i = 0; i < 5; i++) { const u = i / 4; feather(side, lerp(0.10, 0.52, u), lerp(-100, -80, u), 0.28, 0.12, 2.6 + (i % 2) * 0.4, 0.94); }
    for (let i = 0; i < 13; i++) { const u = i / 12; feather(side, lerp(0.04, 1.0, u), lerp(-112, 30, u ** 1.3), lerp(0.20, 0.30, u), 0.085, -1.4 - (i % 2) * 0.5, 0.92, 0.030); } // scapulars: cover the roots from the front
  }
  const g = new THREE.BufferGeometry();
  for (const [k, n] of [['position', 3], ['normal', 3], ['color', 3], ['aF', 4], ['aQ', 2]]) g.setAttribute(k, new THREE.Float32BufferAttribute(V[k], n));
  g.setIndex(ix); return g;
}

export function makeWings(shade = null) {
  const U = { uOpen: { value: 0 }, uBeat: { value: 0 }, uLean: { value: 0 } };
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.42, metalness: 0 });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = 'attribute vec4 aF; attribute vec2 aQ; varying vec2 vF; varying float vCut; uniform float uOpen, uBeat, uLean;\n' + sh.vertexShader
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
  float wO = smoothstep(aF.y * 0.55, aF.y * 0.55 + 0.45, uOpen), wA = aF.x * (uBeat * (0.35 + 0.65 * abs(position.x)) + (1.0 - wO) * 1.15), wC = cos(wA), wS = sin(wA); mat2 wR = mat2(wC, wS, -wS, wC);
  objectNormal.xy = wR * objectNormal.xy;`)
      .replace('#include <begin_vertex>', `vec3 transformed = vec3(aQ, 0.0) + (position - vec3(aQ, 0.0)) * mix(0.05, 1.0, wO); transformed.xy = wR * transformed.xy; transformed.z -= uLean * abs(transformed.x) * 0.35; vF = vec2(aF.w, aF.z); vCut = wO - fract(aF.y * 7.3 + aF.z * 0.13) * 0.25;`);
    sh.fragmentShader = 'varying vec2 vF; varying float vCut;\n' + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
  if (vCut < 0.06) discard;
  { float e = 1.0 - abs(vF.x), fw = fwidth(vF.x) * 1.4, edge = smoothstep(0.10 + fw, 0.05, e), shaft = smoothstep(fw * 0.8 + 0.03, 0.01, abs(vF.x - 0.08)) * (1.0 - vF.y), barb = 0.90 + 0.12 * sin((vF.y * 46.0 + abs(vF.x) * 9.0)) * (1.0 - smoothstep(0.15, 0.6, fwidth(vF.y * 46.0)));
    diffuseColor.rgb = mix(diffuseColor.rgb * barb, vec3(0.010, 0.014, 0.022), max(edge * 0.9, shaft * 0.45)); }`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
  reflectedLight.directDiffuse += directLight.color * saturate(dot(-normal, directLight.direction)) * vec3(0.20, 0.19, 0.17) * diffuseColor.rgb; // sun through the vanes`);
    if (shade) shade(sh);
  };
  m.customProgramCacheKey = () => 'hero-wings' + (shade ? '-lit' : '');
  const mesh = new THREE.Mesh(wingGeometry(), m), P = new THREE.Vector3(); mesh.name = 'dream-wings'; mesh.frustumCulled = false; mesh.visible = false; mesh.castShadow = true;
  let open = 0, t = 0; const still = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  // joint: the body's joint reader; rise: -1 sinking .. 1 climbing; speed m/s
  let spread = 0;
  mesh.userData.update = (dt, aloft, pos, yaw, joint, rise, speed, pose = false) => {
    spread += ((pose ? 1 : 0) - spread) * Math.min(1, dt * 3); // held high for the character card
    open = Math.min(1, Math.max(0, open + dt * (aloft ? 1.5 : -3.2))); mesh.visible = open > 0.01; if (!mesh.visible) return;
    t += dt * (2.4 + 2.6 * Math.max(0, rise) + speed * 0.03);
    if (joint('Spine2', P)) mesh.position.copy(P); else mesh.position.set(pos.x, pos.y + 1.35, pos.z);
    mesh.position.x -= Math.sin(yaw) * 0.10; mesh.position.z -= Math.cos(yaw) * 0.10; mesh.rotation.y = yaw;
    U.uOpen.value = open * open * (3 - 2 * open); U.uBeat.value = 0.10 + spread * 0.34 + (still ? 0 : Math.sin(t) * lerp(0.16 + 0.14 * Math.max(0, rise), 0.03, spread)); U.uLean.value = Math.min(1, speed / 40);
  };
  return mesh;
}
