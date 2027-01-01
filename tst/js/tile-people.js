// Pedestrians for the ten-tile city.
//
// One lofted figure (about 1.7 m, adult proportions, no face detail, no
// likeness of anyone) drawn by three instanced meshes: detailed within
// 17 m, plainer to 48 m, a silhouette to 170 m. Walking, turning at the end of a path and the
// limb swing all happen in the vertex shader from a per-person seed, so
// a street full of people costs six draw calls (with shadows) and no
// per-frame CPU work; only the nearest-people list is rebuilt, twice a
// second. Paths are checked against the wall mask before use. Generic
// crowd, not footfall data. ?dress=0 removes it with the other dressing.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { camera, outdoor, isMobile, liteLevel } from './engine.js';
import { groundData, rawGround, rawSolid, rawShade, rawDeck, sceneOf, nearObstacle } from './tile-ground.js';
import { patchRaw, lookUniforms } from './tile-look.js';
import { CYCLE, signalSlot, axisOf } from './tile-traffic.js';

const H = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };

// ---------- figure ----------
function figure(q) { // q = segment count around
  const parts = [];
  const put = (g, slot, limb) => { g.deleteAttribute('uv'); const n = g.attributes.position.count; g.setAttribute('aSlot', new THREE.Float32BufferAttribute(new Float32Array(n).fill(slot), 1)); g.setAttribute('aLimb', new THREE.Float32BufferAttribute(new Float32Array(n).fill(limb), 1)); parts.push(g); };
  const loft = (rings, slot, limb, seg = q) => { // [y, rx, rz, cx, cz]
    const pos = [], idx = [];
    rings.forEach(([y, rx, rz, cx = 0, cz = 0]) => { for (let i = 0; i < seg; i++) { const a = i / seg * Math.PI * 2; pos.push(cx + Math.sin(a) * rx, y, cz + Math.cos(a) * rz); } });
    for (let r = 0; r + 1 < rings.length; r++) for (let i = 0; i < seg; i++) { const a = r * seg + i, b = r * seg + (i + 1) % seg; idx.push(a, b, a + seg, b, b + seg, a + seg); }
    const top = pos.length / 3, e = rings[rings.length - 1]; pos.push(e[3] || 0, e[0], e[4] || 0); for (let i = 0; i < seg; i++) idx.push((rings.length - 1) * seg + i, (rings.length - 1) * seg + (i + 1) % seg, top);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2)); g.setIndex(idx); g.computeVertexNormals(); put(g, slot, limb);
  };
  const ball = (rx, ry, rz, x, y, z, slot, limb) => { const g = new THREE.SphereGeometry(1, q, Math.max(4, q * 0.7 | 0)); g.scale(rx, ry, rz); g.translate(x, y, z); g.computeVertexNormals(); put(g, slot, limb); };
  for (const [s, L] of [[1, 1], [-1, 2]]) {
    const x = s * 0.088;
    loft([[0.07, 0.042, 0.048, x, 0], [0.28, 0.056, 0.064, x, -0.008], [0.46, 0.058, 0.064, x, 0.004], [0.50, 0.062, 0.068, x, 0.006], [0.72, 0.080, 0.088, x, 0], [0.90, 0.088, 0.100, x, 0]], 2, L);
    ball(0.047, 0.05, 0.128, x, 0.045, 0.045, 4, L);
    const ax = s * 0.205;
    loft([[1.10, 0.036, 0.040, ax + s * 0.012, 0.005], [1.14, 0.046, 0.05, ax + s * 0.01, 0], [1.28, 0.050, 0.056, ax + s * 0.004, 0], [1.40, 0.056, 0.064, ax - s * 0.012, 0], [1.435, 0.03, 0.04, ax - s * 0.03, 0]], 1, L + 2);
    loft([[0.86, 0.026, 0.03, ax + s * 0.028, 0.02], [0.98, 0.033, 0.036, ax + s * 0.022, 0.012], [1.12, 0.036, 0.040, ax + s * 0.012, 0.004]], 5, L + 2);
    ball(0.026, 0.052, 0.036, ax + s * 0.03, 0.815, 0.03, 0, L + 2);
  }
  loft([[0.83, 0.150, 0.112], [0.93, 0.168, 0.122], [1.00, 0.152, 0.110]], 2, 0);
  loft([[0.93, 0.172, 0.126], [1.06, 0.150, 0.108], [1.20, 0.166, 0.122, 0, 0.006], [1.32, 0.186, 0.120, 0, 0.004], [1.41, 0.176, 0.096], [1.455, 0.105, 0.072, 0, -0.006], [1.475, 0.062, 0.058, 0, -0.008]], 1, 0);
  loft([[1.45, 0.05, 0.054, 0, -0.006], [1.56, 0.046, 0.05, 0, 0.004]], 0, 0);
  ball(0.074, 0.108, 0.092, 0, 1.625, 0.016, 0, 5);
  ball(0.081, 0.098, 0.094, 0, 1.660, -0.012, 3, 5);
  if (q < 4) return mergeGeometries(parts, false); // far figure: no hair, bags or skirt
  loft([[1.36, 0.075, 0.030, 0, -0.085], [1.50, 0.092, 0.046, 0, -0.062], [1.66, 0.080, 0.060, 0, -0.045]], 3, 6);      // long hair
  loft([[0.52, 0.205, 0.175], [0.72, 0.185, 0.155], [0.90, 0.160, 0.122], [1.00, 0.154, 0.112]], 2, 7);                    // skirt
  { const g = new THREE.BoxGeometry(0.28, 0.40, 0.15, 2, 2, 1); g.translate(0, 1.20, -0.19); put(g, 6, 8); }               // backpack
  { const g = new THREE.BoxGeometry(0.09, 0.24, 0.30); g.translate(0.255, 0.90, 0.02); put(g, 6, 9); }                       // shoulder bag
  return mergeGeometries(parts.map((g) => (g.index ? g : g)), false);
}
// Progress along the path, 0..1. Speeds above 10 are crossings: the tens
// digit carries the signal group and slot, and the walk starts on green.
const GAIT = `vec2 pGait(vec4 w, float ph){ if (w.z < 0.01) return vec2(0.0, 0.0);
  if (w.z < 10.0) { float u = fract(uTime * w.z / (2.0 * w.x) + ph); return vec2(u < 0.5 ? u * 2.0 : 2.0 - 2.0 * u, 1.0); }
  float code = floor(w.z / 10.0) - 1.0, v = w.z - (code + 1.0) * 10.0, grp = mod(code, 2.0), c = uTime + floor(code / 2.0) * 11.5, n = floor(c / ${CYCLE}.0), u = c - n * ${CYCLE}.0 - (grp > 0.5 ? 23.5 : 0.5) - ph * 3.0;
  float k = clamp(u * v / w.x, 0.0, 1.0); return vec2(mod(n, 2.0) > 0.5 ? 1.0 - k : k, step(0.001, k) * step(k, 0.999)); }
float pTurn(vec4 w){ if (w.z < 10.0) return -1.0; float code = floor(w.z / 10.0) - 1.0, c = uTime + floor(code / 2.0) * 11.5, n = floor(c / ${CYCLE}.0), u = c - n * ${CYCLE}.0 - (mod(code, 2.0) > 0.5 ? 23.5 : 0.5); return mod(n + (u > 21.0 ? 1.0 : 0.0), 2.0); }`;
const VHEAD = `attribute float aSlot, aLimb; attribute vec4 iWalk; flat varying float vSlot, vSd; varying float vPy; varying vec3 vPp; float pF, pU, pSw, pYaw, pS, pIdle;
${GAIT}
float ph1(float k){ return fract(sin(iWalk.w * 77.7 + k * 31.7) * 43758.5); }
void pRotX(inout vec3 p, float py, float a){ float c = cos(a), s = sin(a), y = p.y - py, z = p.z; p.y = py + y * c - z * s; p.z = y * s + z * c; }
void pRotY(inout vec3 p, float a){ float c = cos(a), s = sin(a); p.xz = vec2(p.x * c + p.z * s, -p.x * s + p.z * c); }
// Everyone walks the same cycle but not the same walk: stride, arm swing,
// lean and sway come from the seed, and one in three has a hand busy
// (phone, strap, pocket). Standing people shift weight and look about.
void pPose(inout vec3 p, bool isN){ // iWalk = path length, rise, speed, seed
  float L = aLimb, go = 1.0 - pIdle, stride = mix(0.34, 0.54, ph1(21.0)), swing = mix(0.16, 0.58, ph1(22.0)), busy = ph1(23.0), t = uTime * (0.5 + 0.5 * ph1(24.0)) + iWalk.w * 50.0;
  float twist = (0.05 + 0.10 * ph1(25.0)) * sin(pF) * go, look = (0.16 + 0.5 * pIdle) * sin(t * 0.7) * smoothstep(0.1, 0.7, sin(t * 0.31));
  if (L > 0.5 && L < 2.5) { float sg = L < 1.5 ? 1.0 : -1.0, a = -sg * sin(pF) * stride * go + pIdle * sg * 0.05 * sin(t * 0.4), kn = max(0.0, sin(pF + (sg > 0.0 ? 1.1 : 4.24))) * mix(0.70, 1.05, ph1(26.0)) * go * smoothstep(0.54, 0.42, position.y);
    pRotX(p, isN ? 0.0 : 0.48, kn); pRotX(p, isN ? 0.0 : 0.90, a); }
  else if (L > 2.5 && L < 4.5) { float sg = L < 3.5 ? 1.0 : -1.0, a = sg * sin(pF) * swing * go - 0.04, el = -0.18 - 0.4 * swing * go * (0.6 + 0.4 * sg * sin(pF));
    if (sg > 0.0 && (pIdle > 0.5 ? ph1(3.0) < 0.55 : busy < 0.16)) { el = -1.9 + 0.06 * sin(t); a = -0.35; } else if (sg > 0.0 && busy > 0.84) { el = -2.25; a = -0.10; } else if (pIdle > 0.5 ? busy < 0.3 : busy > 0.70 && busy < 0.84) { el = -0.55; a = 0.24 + 0.06 * sg * sin(pF) * go; }
    pRotX(p, isN ? 0.0 : 1.12, el * smoothstep(1.15, 1.06, position.y)); pRotX(p, isN ? 0.0 : 1.40, a); }
  if (L < 0.5 || L > 2.5) { if (L > 4.5 && L < 6.5) pRotY(p, look); pRotY(p, twist * smoothstep(0.9, 1.3, position.y)); pRotX(p, isN ? 0.0 : 0.95, (0.03 + 0.07 * ph1(27.0)) * (0.3 + 0.7 * go)); } // shoulders against hips, a little lean
  if (!isN) { p.x += (go * 0.016 * sin(pF) + pIdle * 0.022 * sin(t * 0.55)) * smoothstep(0.1, 0.9, position.y); p.y += go * 0.022 * cos(pF * 2.0); p *= vec3(mix(0.92, 1.10, ph1(28.0)), 1.0, mix(0.94, 1.10, ph1(28.0))) * mix(0.93, 1.05, ph1(29.0)); if (L > 5.5) { bool on = L < 6.5 ? ph1(1.0) < 0.42 : L < 7.5 ? (ph1(1.0) < 0.42 && ph1(2.0) < 0.45) : L < 8.5 ? ph1(4.0) < 0.22 : (ph1(4.0) > 0.66); if (!on) p = vec3(0.0, 1.15, 0.0); } }
  float c = cos(pYaw), s = sin(pYaw); p.xz = vec2(p.x * c + p.z * s, -p.x * s + p.z * c);
}
void pSetup(){ vec2 g = pGait(iWalk, ph1(7.0)); pS = g.x; pIdle = 1.0 - g.y; float v = mod(iWalk.z, 10.0), T = iWalk.z < 0.01 ? 1.0 : 2.0 * iWalk.x / max(v, 0.1), e = min(0.12, 0.45 / T); pU = iWalk.z < 0.01 || iWalk.z > 10.0 ? 0.0 : fract(uTime / T + ph1(7.0));
  float tn = pTurn(iWalk); pYaw = tn > -0.5 ? 3.14159 * tn : 3.14159 * (smoothstep(0.5 - e, 0.5 + e, pU) + smoothstep(1.0 - 2.0 * e, 1.0, pU)); pF = uTime * v * mix(4.9, 3.7, ph1(21.0)) + iWalk.w * 40.0; if (iWalk.z < 0.01) pYaw = 0.10 * sin(uTime * 0.4 + iWalk.w * 30.0); }`;
const VBEGIN = `vec3 transformed = position; pSetup(); pPose(transformed, false); transformed.z += iWalk.x * pS; transformed.y += iWalk.y * pS; { vec3 wc = (modelMatrix * instanceMatrix * vec4(0.0, 1.0 + iWalk.y * pS, iWalk.x * pS, 1.0)).xyz - cameraPosition; if (dot(wc, wc) < 4.4) transformed = vec3(0.0, -60.0, 0.0); } // nobody walks through the lens

  vSlot = aSlot; vSd = iWalk.w; vPy = position.y; vPp = position;`;
let mats = null;
function material() {
  if (mats) return mats;
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.82, metalness: 0 });
  patchRaw(m, 'people', null, { vhead: VHEAD, vbegin: VBEGIN, vnormal: 'vec3 objectNormal = normal; pSetup(); pPose(objectNormal, true);',
    fhead: 'flat varying float vSlot, vSd; varying float vPy; varying vec3 vPp; float pq(float k){ return fract(sin(vSd * 77.7 + k * 31.7) * 43758.5); }',
    color: `float f = pq(1.0) < 0.42 ? 1.0 : 0.0; vec3 skin = mix(vec3(0.56, 0.36, 0.25), vec3(0.34, 0.20, 0.13), pow(pq(11.0), 3.0)); vec3 c = skin;
      float r = pq(12.0), b = pq(13.0);
      vec3 top = r < 0.24 ? vec3(0.66, 0.65, 0.62) : r < 0.42 ? vec3(0.03, 0.03, 0.035) : r < 0.54 ? vec3(0.05, 0.08, 0.16) : r < 0.64 ? vec3(0.25, 0.26, 0.27) : r < 0.72 ? vec3(0.38, 0.05, 0.05) : r < 0.80 ? vec3(0.50, 0.44, 0.33) : r < 0.87 ? vec3(0.22, 0.34, 0.48) : r < 0.93 ? vec3(0.55, 0.36, 0.38) : vec3(0.12, 0.22, 0.14);
      vec3 bot = b < 0.36 ? vec3(0.06, 0.09, 0.15) : b < 0.62 ? vec3(0.025, 0.025, 0.03) : b < 0.78 ? vec3(0.30, 0.25, 0.17) : b < 0.9 ? vec3(0.17, 0.18, 0.19) : vec3(0.52, 0.50, 0.46);
      bool skirt = f > 0.5 && pq(2.0) < 0.45, shorts = !skirt && pq(14.0) < 0.22;
      if (vSlot > 5.5) c = mix(vec3(0.03, 0.03, 0.035), pq(15.0) < 0.5 ? vec3(0.26, 0.15, 0.08) : vec3(0.34, 0.10, 0.08), step(0.5, pq(16.0)));
      else if (vSlot > 4.5) c = pq(17.0) < 0.35 ? top : skin;
      else if (vSlot > 3.5) c = pq(18.0) < 0.5 ? vec3(0.55) : vec3(0.03);
      else if (vSlot > 2.5) c = mix(vec3(0.014, 0.011, 0.010), vec3(0.16, 0.15, 0.145), step(0.9, pq(19.0)));
      else if (vSlot > 1.5) c = (skirt && vPy < 0.50) || (shorts && vPy < 0.47) ? skin : bot;
      else if (vSlot > 0.5) { c = top; if (pq(20.0) < 0.16) c *= 0.7 + 0.5 * step(0.5, fract(vPy * 14.0)); }
      if (vSlot < 0.5 && vPp.y > 1.50 && vPp.z > 0.045 && tlD < 22.0) { vec2 h = vec2(abs(vPp.x), vPp.y); // eyes, brows, lips, cheeks: enough to read as a face, nobody in particular
        c = mix(c, vec3(0.030, 0.020, 0.018), smoothstep(1.25, 0.75, length((h - vec2(0.029, 1.637)) / vec2(0.013, 0.0065)))); c = mix(c, c * 0.35, smoothstep(1.2, 0.7, length((h - vec2(0.030, 1.655)) / vec2(0.019, 0.0045))));
        c = mix(c, vec3(0.36, 0.13, 0.11), 0.75 * smoothstep(1.25, 0.7, length((h - vec2(0.0, 1.577)) / vec2(0.022, 0.0065)))); c *= 1.0 - 0.25 * smoothstep(1.4, 0.5, length((h - vec2(0.0, 1.598)) / vec2(0.014, 0.006))); c *= mix(vec3(1.0), vec3(1.10, 0.93, 0.90), smoothstep(1.5, 0.3, length((h - vec2(0.042, 1.60)) / 0.022))); }
      else if (vSlot > 0.5 && vSlot < 2.5) { float cl = smoothstep(0.35, 0.75, texture2D(uNoise, vec2(vPp.x * 1.4 + vSd * 7.0, vPp.y * 0.55)).a); c *= 0.80 + 0.30 * cl; } // cloth folds
      diffuseColor.rgb = c * (0.9 + 0.2 * texture2D(uNoise, vec2(vPy * 2.0, vSd * 9.0)).g);` });
  const d = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  d.onBeforeCompile = (sh) => { sh.uniforms.uTime = lookTime(); sh.vertexShader = 'uniform float uTime;\n' + VHEAD + '\n' + sh.vertexShader.replace('#include <begin_vertex>', VBEGIN); };
  d.customProgramCacheKey = () => 'tl-people-depth';
  return (mats = { m, d });
}
const lookTime = () => lookUniforms.uTime;

// ---------- who stands where ----------
const all = new Map(); // tile -> people
const free = (x, z) => !rawSolid(x, z) && !rawSolid(x + 0.45, z) && !rawSolid(x - 0.45, z) && !rawSolid(x, z + 0.45) && !rawSolid(x, z - 0.45) && rawDeck(x, z) === null && !nearObstacle(x, z, 0.38) && rawShade(x, z, 3) < -0.5;
function pathFrom(x, z, dx, dz, want, road = false) { // longest clear straight walk, metres
  const g0 = rawGround(x, z); let L = 0, g = g0;
  for (let s = 0.8; s <= want; s += 0.8) { const px = x + dx * s, pz = z + dz * s; if (!free(px, pz) || (!road && rawShade(px, pz, 0) > -0.45)) break; const h = rawGround(px, pz); if (Math.abs(h - g) > 0.3) break; g = h; L = s; }
  while (L > 2) { const gm = rawGround(x + dx * L / 2, z + dz * L / 2), ge = rawGround(x + dx * L, z + dz * L); if (Math.abs(gm - (g0 + ge) / 2) < 0.10) break; L *= 0.6; } // straight ramp only: feet stay on the ground
  return L;
}
export function placePeople(name, rect, bays) {
  const D = groundData(), out = [], inR = (x, z) => x >= rect[0] && x < rect[2] && z >= rect[1] && z < rect[3], seen = new Map();
  const gap = (x, z, r) => { const k = Math.floor(x / 2) + ':' + Math.floor(z / 2); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const q of seen.get((Math.floor(x / 2) + a) + ':' + (Math.floor(z / 2) + b)) || []) if (Math.hypot(q[0] - x, q[1] - z) < r) return false; if (!seen.has(k)) seen.set(k, []); seen.get(k).push([x, z]); return true; };
  const add = (x, z, yaw, len, seed, code = 0) => { if (!inR(x, z) || !free(x, z) || !gap(x, z, 0.62)) return; const y = rawGround(x, z), ex = x + Math.sin(yaw) * len, ez = z + Math.cos(yaw) * len; out.push({ x, y, z, yaw, len, dy: len ? rawGround(ex, ez) - y : 0, v: len ? 0.95 + 0.55 * H(seed, 3) + code : 0, seed }); };
  const stroll = (x, z, yaw, want, seed) => { if (!free(x, z) || rawShade(x, z, 0) > -0.45) return; const L = pathFrom(x, z, Math.sin(yaw), Math.cos(yaw), want); if (L > 3.5) add(x, z, yaw, L, seed); };
  for (const b of bays) { // shop fronts: walkers along the street, a few at the window
    const h = H(b.x, b.z), tx = b.oz, tz = -b.ox;
    for (let k = 0; k < 2; k++) if (H(b.x + k, b.z * 3) < 0.62) { const o = 1.7 + 2.6 * H(b.z + k, b.x), e = (H(k, b.x) - 0.5) * b.w; stroll(b.x + b.ox * o + tx * e, b.z + b.oz * o + tz * e, Math.atan2(tx, tz) + (H(b.z, k) < 0.5 ? Math.PI : 0), 10 + 22 * h, H(b.x * 3, b.z + k)); }
    if (h < 0.24) for (let k = 0; k < (h < 0.1 ? 2 : 1); k++) { const e = (k - 0.5) * 0.9; add(b.x + b.ox * 1.1 + tx * e, b.z + b.oz * 1.1 + tz * e, Math.atan2(-b.ox, -b.oz) + (k ? 0.7 : -0.3), 0, H(b.z * 5, b.x + k)); }
  }
  for (let i = 0; i < D.crossings.length; i += 7) { // waiting at the kerb, and some already crossing
    const c = D.crossings.subarray(i, i + 7), L = Math.hypot(c[3] - c[0], c[5] - c[2]); if (L < 3 || c[6] === 32) continue;
    for (const [x, z, X, Z] of [[c[0], c[2], c[3], c[5]], [c[3], c[5], c[0], c[2]]]) {
      if (!inR(x, z)) continue; const ux = (X - x) / L, uz = (Z - z) / L, yaw = Math.atan2(ux, uz), n = 2 + Math.floor(5 * H(x, z));
      for (let k = 0; k < n; k++) { const back = 0.9 + 1.9 * H(k, x), e = (H(x, k) - 0.5) * 3.6, px = x - ux * back - uz * e, pz = z - uz * back + ux * e; if (rawShade(px, pz, 0) < -0.3) add(px, pz, yaw + (H(k, z) - 0.5) * 0.9, 0, H(x + k, z)); }
      const code = 10 * (1 + axisOf(c[3] - c[0], c[5] - c[2]) + 2 * signalSlot((c[0] + c[3]) / 2, (c[2] + c[5]) / 2)); for (let k = 0; k < 5; k++) { const e = (H(z, k) - 0.5) * 3.0, px = x - ux * 0.9 - uz * e, pz = z - uz * 0.9 + ux * e, R = pathFrom(px, pz, ux, uz, L + 1.8, true); if (R > L) add(px, pz, yaw, R, H(x * 2 + k, z), code); }
    }
  }
  for (let z = rect[1] + 3; z < rect[3]; z += 5) for (let x = rect[0] + 3; x < rect[2]; x += 5) { // squares, promenade, park
    const r = rawShade(x, z, 0), s = rawShade(x, z, 3), g = rawShade(x, z, 1); if (s > -1.2 || rawSolid(x, z)) continue;
    if (r > -6 && r < 2) for (let k = 0; k < 3; k++) { // pavements without shops: still somebody walking along the kerb
      const X = x + 5 * (H(z + k, x * 2) - 0.5), Z = z + 5 * (H(x + k, z * 2) - 0.5), e = rawShade(X, Z, 0); if (e > -0.8 || e < -5 || H(X * 2.1, Z * 1.9) > 0.34) continue;
      const a = rawShade(X + 2, Z, 0) - rawShade(X - 2, Z, 0), b = rawShade(X, Z + 2, 0) - rawShade(X, Z - 2, 0), l = Math.hypot(a, b); if (l < 0.5) continue;
      stroll(X, Z, Math.atan2(-b / l, a / l) + (H(X, Z) < 0.5 ? Math.PI : 0), 12 + 24 * H(Z * 3, X), H(X * 5, Z)); }
    if (r > -5) continue;
    const h = H(x * 1.3, z * 0.7), sea = s > -11.5, px = x + 3 * (H(x, z) - 0.5), pz = z + 3 * (H(z, x) - 0.5); if (h > (sea ? 0.46 : g > 0 ? 0.05 : 0.52)) continue;
    const gx = rawShade(px + 2, pz, 3) - rawShade(px - 2, pz, 3), gz = rawShade(px, pz + 2, 3) - rawShade(px, pz - 2, 3), l = Math.hypot(gx, gz);
    if (sea && l > 0.3) { const ux = gx / l, uz = gz / l;
      if (s > -6 && h < 0.16) { const to = -1.25 - rawShade(px, pz, 3); for (let k = 0; k < (h < 0.07 ? 2 : 1); k++) add(px + ux * to - uz * k * 0.75, pz + uz * to + ux * k * 0.75, Math.atan2(ux, uz) + (k ? -0.35 : 0.2), 0, H(x + k, z * 2)); } // at the railing
      else stroll(px, pz, Math.atan2(-uz, ux) + (h * 50 % 1 < 0.5 ? Math.PI : 0), 14 + 26 * H(z, h), H(x, z * 2)); }
    else if (h < 0.14) { const n = 2 + Math.floor(H(x, 5) * 3); for (let k = 0; k < n; k++) { const a = k / n * 6.283; add(px + Math.sin(a) * 0.62, pz + Math.cos(a) * 0.62, a + Math.PI, 0, H(x + k, z * 2)); } } // a group talking
    else stroll(px, pz, h * 400, 10 + 24 * H(z, h), H(x, z * 2));
  }
  all.set(name, out); dirty = true; return out.length;
}
export function dropPeople(name) { all.delete(name); dirty = true; }

// ---------- nearest people -> two instanced meshes ----------
const LOW = isMobile || liteLevel > 0, CAP = LOW ? [14, 36, 90] : [40, 110, 300], REACH = LOW ? [11, 30, 90] : [17, 48, 170];
let meshes = null, dirty = true, last = 0;
function build() {
  const M = material();
  meshes = [figure(LOW ? 7 : 10), figure(5), figure(3)].map((g, i) => {
    g.setAttribute('iWalk', new THREE.InstancedBufferAttribute(new Float32Array(CAP[i] * 4), 4).setUsage(THREE.DynamicDrawUsage));
    const m = new THREE.InstancedMesh(g, M.m, CAP[i]); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.customDepthMaterial = M.d;
    m.name = 'people-' + i; m.frustumCulled = false; m.count = 0; m.castShadow = i < 2; m.onBeforeShadow = () => { m.userData.all = m.count; if (i) m.count = m.userData.near || 0; }; m.onAfterShadow = () => { m.count = m.userData.all; }; // live shadows end 32 m out
    m.receiveShadow = true; outdoor.add(m); return m;
  });
}
// Contact shadow under each near figure: same path, same buffers.
function buildFeet(src) {
  const g = new THREE.PlaneGeometry(0.62, 0.62).rotateX(-Math.PI / 2); g.setAttribute('iWalk', src.geometry.attributes.iWalk);
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4, uniforms: { uTime: lookUniforms.uTime },
    vertexShader: 'uniform float uTime; attribute vec4 iWalk; varying vec2 vU;\n' + GAIT + '\nfloat ph1(float k){ return fract(sin(iWalk.w * 77.7 + k * 31.7) * 43758.5); } void main(){ vU = uv * 2.0 - 1.0; vec3 p = position; float s = pGait(iWalk, ph1(7.0)).x; p.z += iWalk.x * s; p.y += iWalk.y * s; p.y += 0.03; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(p, 1.0); }',
    fragmentShader: 'varying vec2 vU; void main(){ float r = length(vU); if (r > 1.0) discard; gl_FragColor = vec4(0.0, 0.0, 0.0, 0.55 * (1.0 - r) * (1.0 - r * 0.5)); }' });
  const f = new THREE.InstancedMesh(g, m, CAP[0]); f.instanceMatrix = src.instanceMatrix; f.frustumCulled = false; f.name = 'people-feet'; outdoor.add(f); return f;
}
let feet = null, standins = () => [];
export function setStandins(fn) { standins = fn; } // fn() -> Object3D[]; an invisible one is drawn as a passer-by
const mx = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), p = new THREE.Vector3(), sc = new THREE.Vector3(), fw = new THREE.Vector3();
export function updatePeople() {
  const now = performance.now(); if (!all.size || (now - last < 300 && !dirty)) return;
  last = now; dirty = false; if (!meshes) build();
  camera.getWorldDirection(fw); const c = camera.position, near = [], edge = Math.cos(Math.min(3, Math.atan(Math.tan(camera.fov * Math.PI / 360) * Math.hypot(1, camera.aspect)) + 0.15));
  for (const l of all.values()) for (const t of l) {
    const s = t.s || (t.s = sceneOf(t.x, t.y, t.z)), mxx = s[0] + Math.sin(t.yaw) * t.len / 2 - c.x, mz = s[2] + Math.cos(t.yaw) * t.len / 2 - c.z, dy = s[1] - c.y, d = Math.hypot(mxx, mz, dy);
    if (d - t.len / 2 > REACH[2]) continue;
    const r = t.len / 2 + 2; if ((mxx * fw.x + mz * fw.z + dy * fw.y) / Math.max(d, 0.1) < edge - r / Math.max(d, r) && d > 14 + r) continue; near.push([d, t]); // outside the lens and too far back to throw a shadow into it
  }
  for (const g of standins()) if (!g.visible) { const p0 = g.position, d = p0.distanceTo(c); if (d < REACH[2]) near.push([d, { s: [p0.x, p0.y, p0.z], yaw: g.rotation.y, len: 0, dy: 0, v: 0, seed: 0.37 }]); }
  near.sort((a, b) => a[0] - b[0]); const n = [0, 0, 0]; let cast = 0;
  for (const [d, t] of near) {
    let i = d < REACH[0] ? 0 : d < REACH[1] ? 1 : 2; while (i < 3 && n[i] >= CAP[i]) i++; if (i > 2) continue;
    const k = n[i]++, h = 0.93 + 0.13 * H(t.seed, 8); if (i === 1 && d < 32) cast = k + 1;
    meshes[i].setMatrixAt(k, mx.compose(p.set(...t.s), q.setFromAxisAngle(up, t.yaw), sc.set(h * (0.96 + 0.12 * H(t.seed, 9)), h, h)));
    meshes[i].geometry.attributes.iWalk.setXYZW(k, t.len / h, t.dy / h, t.v, t.seed);
  }
  meshes[1].userData.near = cast;
  feet = feet || buildFeet(meshes[0]); feet.count = n[0]; feet.visible = n[0] > 0;
  meshes.forEach((m, i) => { m.count = n[i]; m.visible = n[i] > 0; m.instanceMatrix.needsUpdate = true; m.geometry.attributes.iWalk.needsUpdate = true; });
}
export const peopleStats = () => ({ placed: [...all.values()].reduce((a, l) => a + l.length, 0), near: meshes ? meshes[0].count : 0, mid: meshes ? meshes[1].count : 0, far: meshes ? meshes[2].count : 0 });
