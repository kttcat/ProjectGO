// Realistic look for the ten-tile city: sky, sun, haze, harbour water,
// and one shader patch shared by the tile facades and the filled street
// surface. ?look=0 keeps the flat lighting (A/B, rollback).
//
// Principles (2027-01-01): stay photographic. The facades are real
// photo textures, so nothing repaints them; the patch only adds what a
// photo atlas cannot carry --
//  * sky visibility baked per street (canyons darker than squares),
//  * paving grain under the feet, where the ground photo is ~0.2 px/m,
//  * lit windows / shopfronts at night, driven by the photo itself.
// Every texture here is generated in code; no image assets.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { scene, outdoor, renderer, params, isMobile, lightHooks, setDaySun, getSunDir } from './engine.js';
import { groundData, rawOf, sceneOf } from './tile-ground.js';
import { dawnLook } from './dawn.js';
import { scanUniforms, loadSurfaces } from './surfaces.js';

export const LOOK_ON = params.get('look') !== '0';
const U = { // shared by every patched material
  uShade: { value: null }, uGroundY: { value: null }, uNoise: { value: null }, uPave: { value: null },
  uOrg: { value: new THREE.Vector4() }, uNight: { value: 0 }, uTime: { value: 0 },
  uFar: { value: null }, uFarM: { value: new THREE.Matrix4() }, uFarC: { value: new THREE.Vector4() }, // tile-sun.js
  ...scanUniforms, // surfaces.js
};
export const lookUniforms = U;

// ---------- generated textures ----------
const hash = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };
function vnoise(u, v, f, seed) { // tileable value noise, f cells per tile
  const X = u * f, Y = v * f, i = Math.floor(X), j = Math.floor(Y), fx = X - i, fy = Y - j;
  const g = (a, b) => hash(((a % f) + f) % f + seed, ((b % f) + f) % f + seed * 3);
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  return (g(i, j) * (1 - sx) + g(i + 1, j) * sx) * (1 - sy) + (g(i, j + 1) * (1 - sx) + g(i + 1, j + 1) * sx) * sy;
}
function dataTex(N, fn, aniso = 8) {
  const d = new Uint8Array(N * N * 4);
  for (let y = 0, k = 0; y < N; y++) for (let x = 0; x < N; x++, k += 4) {
    const c = fn(x / N, y / N, x, y);
    for (let q = 0; q < 4; q++) d[k + q] = Math.max(0, Math.min(255, c[q] * 255));
  }
  const t = new THREE.DataTexture(d, N, N);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = isMobile ? 2 : aniso; t.needsUpdate = true;
  return t;
}
function makeNoise() { // R aggregate grain, G worn patches, B cracks, A slow blotches
  const cells = [];
  for (let i = 0; i < 26; i++) cells.push([hash(i, 1), hash(i, 2)]);
  return dataTex(256, (u, v, x, y) => {
    let a = 9, b = 9; // torus Voronoi edge distance
    const wu = u + 0.02 * vnoise(u, v, 16, 5), wv = v + 0.02 * vnoise(u, v, 16, 9);
    for (const [p, q] of cells) {
      const dx = Math.abs(wu - p), dy = Math.abs(wv - q), d = Math.hypot(Math.min(dx, 1 - dx), Math.min(dy, 1 - dy));
      if (d < a) { b = a; a = d; } else if (d < b) b = d;
    }
    const crack = Math.min(1, (b - a) / 0.006) * 0.5 + 0.5;
    return [0.25 + 0.5 * hash(x, y) + 0.25 * vnoise(u, v, 64, 1), 0.5 * vnoise(u, v, 6, 2) + 0.35 * vnoise(u, v, 15, 3) + 0.15 * vnoise(u, v, 40, 4),
      vnoise(u, v, 5, 8) > 0.55 ? crack : 1, 0.6 * vnoise(u, v, 3, 6) + 0.4 * vnoise(u, v, 8, 7)];
  });
}
function makePave() { // 2 m tile of 200x100 mm concrete pavers, stretcher bond; A = joint depth
  return dataTex(512, (u, v, x, y) => {
    const row = Math.floor(v * 20), off = (row & 1) * 0.05, cu = ((u + off) % 1) * 10, col = Math.floor(cu);
    const ex = Math.min(cu - col, 1 - cu + col) * 0.2, ey = Math.min(v * 20 - row, 1 - v * 20 + row) * 0.1;
    const e = Math.min(ex, ey), joint = Math.min(1, e / 0.006);
    const tone = 0.91 + 0.1 * hash(col + 3, row + 7), g = 0.95 + 0.1 * hash(x, y), warm = hash(col + 31, row + 11) > 0.8 ? 0.05 : 0;
    const k = (0.72 + 0.28 * joint) * tone * g * 0.86;
    return [k + warm * k, k, k - warm * k, joint];
  });
}
function shadeTextures() {
  const d = groundData();
  const mk = (arr, fmt) => {
    const t = new THREE.DataTexture(arr, d.hx, d.hz, fmt);
    t.magFilter = t.minFilter = THREE.LinearFilter; t.unpackAlignment = 1; t.needsUpdate = true;
    return t;
  };
  U.uShade.value = mk(d.shade, THREE.RGBAFormat);
  const g = new Uint8Array(d.hx * d.hz); // 0.25 m steps, 0..63 m
  for (let i = 0; i < g.length; i++) g[i] = Math.max(0, Math.min(255, Math.round(d.ground[i] * 4)));
  U.uGroundY.value = mk(g, THREE.RedFormat);
}

// ---------- shader patch ----------
const HEAD = `
uniform sampler2D uShade, uGroundY, uNoise, uPave;
uniform vec4 uOrg; uniform float uNight, uTime;
varying vec3 vTW; varying vec3 vTN;
vec2 tlRaw; vec4 tlS; float tlH, tlD, tlNear; vec3 tlPhoto; float tlSyn = 0.0, tlGls = 0.0; vec3 tlRoom = vec3(0.0);
uniform highp sampler2D uFar; uniform mat4 uFarM; uniform vec4 uFarC;
float tlFarAt(vec2 uv, float z, vec2 sz){ vec2 t = uv * sz - 0.5, b = floor(t), f = t - b; ivec2 i = ivec2(b); // one bilinear shadow tap
  vec4 s = step(vec4(z), vec4(texelFetch(uFar, i, 0).r, texelFetch(uFar, i + ivec2(1, 0), 0).r, texelFetch(uFar, i + ivec2(0, 1), 0).r, texelFetch(uFar, i + ivec2(1, 1), 0).r)); return mix(mix(s.x, s.y, f.x), mix(s.z, s.w, f.x), f.y); }
float tlFar(vec3 p, vec3 n){ // building shadow out of the static sun map
  if (uFarC.w < 0.5) return 1.0;
  vec3 c = (uFarM * vec4(p + n * 0.30, 1.0)).xyz * 0.5 + 0.5; vec2 e = min(c.xy, 1.0 - c.xy); if (min(e.x, e.y) < 0.002) return 1.0; vec2 sz = vec2(textureSize(uFar, 0)), px = 1.0 / sz; float z = c.z - 0.00028;
  vec2 r1 = vec2(1.15, 0.45), r2 = vec2(-0.45, 1.15); // four bilinear taps on a turned square: a penumbra about 0.5 m wide, no grain
  float s = (tlFarAt(c.xy + px * r1, z, sz) + tlFarAt(c.xy - px * r1, z, sz) + tlFarAt(c.xy + px * r2, z, sz) + tlFarAt(c.xy - px * r2, z, sz)) * 0.25;
  return mix(1.0, s, smoothstep(0.002, 0.03, min(e.x, e.y))); }
// Standing water and damp on open paving: x = puddle, y = damp rim.
vec2 tlWet(vec2 p, float road){ float b = texture2D(uNoise, p * 0.037).g * 0.8 + texture2D(uNoise, p * 0.17).g * 0.2, k = smoothstep(-1.2, -3.5, road);
  return vec2(smoothstep(0.668, 0.690, b), smoothstep(0.55, 0.680, b)) * k; }
// Concrete and tile keep little colour in hard sun; printed banners in the
// photo are pulled in hardest, so the street's own signs carry the colour.
vec3 tlSober(vec3 c){ float mx = max(c.r, max(c.g, c.b)), mn = min(c.r, min(c.g, c.b)), sa = (mx - mn) / max(mx, 0.04), l = dot(c, vec3(0.30, 0.55, 0.15));
  float earth = smoothstep(0.06, 0.20, (c.g - c.b) / max(mx, 0.04)) * step(c.g, c.r); // brick and clay tile keep their own colour
  return mix(l * vec3(1.035, 1.0, 0.945), c, mix(0.60 - 0.26 * smoothstep(0.35, 0.75, sa), 0.82, earth) * (1.0 - 0.45 * smoothstep(0.03, 0.12, (min(c.r, c.b) - c.g) / max(mx, 0.04)))) * 1.05 + 0.010; }
float tlHash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
// Scanned surfaces (surfaces.js). tlScan is asked once per pixel, in the
// colour step; roughness and normal read the same sample further down.
uniform highp sampler2DArray uScan; uniform float uScanOn;
vec4 tlSc = vec4(0.5); float tlSk = 0.0;
const float SC_ROUGH[7] = float[7](0.52, 0.61, 0.03, 0.79, 0.45, 0.47, 0.63); // mean of each layer
void tlScan(vec2 p, float layer, float k){ tlSk = k * uScanOn; if (tlSk > 0.004) tlSc = texture(uScan, vec3(p, layer)); else tlSk = 0.0; }
float tlScanTone(float amount){ return mix(1.0, tlSc.a * 2.0, tlSk * amount); }
float tlScanRough(float layer, float amount){ return (tlSc.b - SC_ROUGH[int(layer)]) * amount * tlSk; }
`;
const SETUP = `
  tlRaw = vTW.xz + uOrg.xy; vec2 tlUv = (tlRaw - vec2(-375.0, -900.0)) / vec2(3000.0, 1800.0);
  tlS = texture2D(uShade, tlUv); tlH = vTW.y - uOrg.z - texture2D(uGroundY, tlUv).r * 63.75;
  tlD = length(vTW - cameraPosition); tlNear = 1.0 - smoothstep(25.0, 110.0, tlD);
`;
const PAVING = `
vec3 tlPaving(vec2 p, float n){
  vec3 c = texture2D(uPave, p * 0.5).rgb, far = vec3(0.70);
  vec4 b = texture2D(uNoise, p * 0.043);
  return mix(far, c, n) * vec3(0.262, 0.256, 0.246) * (0.72 + 0.5 * b.a) * (0.9 + 0.2 * texture2D(uNoise, p * 0.31).g);
}`;
const FAR = '\n  float tlF = tlFar(vTW, normalize(vTN + 1e-5)); reflectedLight.directDiffuse *= tlF; reflectedLight.directSpecular *= tlF;';
const AO = `
  float tlSky = mix(tlS.b, 1.0, smoothstep(1.5, 42.0, tlH));
  reflectedLight.indirectDiffuse *= mix(0.66, 1.0, tlSky) * mix(mix(vec3(1.22, 1.03, 0.82), vec3(1.10, 1.0, 0.90), tlSky), vec3(1.0), uNight); // street shade is lit by sunlit walls, not by blue sky alone
  reflectedLight.indirectSpecular *= mix(0.50, 1.0, tlSky);
  if (uNight > 0.01) reflectedLight.indirectDiffuse += diffuseColor.rgb * vec3(1.0, 0.72, 0.46) * uNight * (0.17 + 0.20 * (1.0 - smoothstep(2.0, 11.0, abs((tlS.r * 2.0 - 1.0) * 12.0)))) * (1.0 - smoothstep(3.0, 13.0, tlH)); // lamplight on people, cars, trunks and shop fronts
`;
function patch(m, key, frag, extra = '', vert = null) {
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = 'varying vec3 vTW; varying vec3 vTN;\n' + sh.vertexShader.replace('#include <project_vertex>',
      '#include <project_vertex>\n  vTW = (modelMatrix * vec4(transformed, 1.0)).xyz; vTN = mat3(modelMatrix) * normal;' + (vert ? vert.main : ''));
    if (vert) sh.vertexShader = vert.head + sh.vertexShader;
    let f = HEAD + PAVING + '\n' + sh.fragmentShader.replace('#include <map_pars_fragment>', '#include <map_pars_fragment>\n' + extra);
    f = f.replace('#include <map_fragment>', '#include <map_fragment>\n{' + SETUP + 'tlPhoto = diffuseColor.rgb;' + frag.color + '\n}');
    f = f.replace('#include <aomap_fragment>', '#include <aomap_fragment>\n{' + FAR + AO + (frag.spec || '') + '}');
    if (frag.rough) f = f.replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n{' + frag.rough + '\n}');
    if (frag.normal) f = f.replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n{' + frag.normal + '\n}');
    if (frag.glow) f = f.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n{' + frag.glow + '\n}');
    sh.fragmentShader = f;
  };
  m.customProgramCacheKey = () => 'tl-' + key;
  m.needsUpdate = true;
}
// For a material that already has its own onBeforeCompile (the player's body
// and hair): adds only the city's light, i.e. the shadow of the buildings
// and the sky a street leaves open. Without it he stands sunlit in the shade.
export function litByCity(sh) {
  if (!LOOK_ON) return;
  Object.assign(sh.uniforms, U);
  sh.vertexShader = 'varying vec3 vTW; varying vec3 vTN;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n  vTW = (modelMatrix * vec4(transformed, 1.0)).xyz; vTN = mat3(modelMatrix) * objectNormal;');
  sh.fragmentShader = HEAD + sh.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n{' + SETUP + '}').replace('#include <aomap_fragment>', '#include <aomap_fragment>\n{' + FAR + AO + '}');
}
// How sunlit a world point is, for shaders that are not three's own.
export const citySun = LOOK_ON ? { uniforms: { uFar: U.uFar, uFarM: U.uFarM, uFarC: U.uFarC }, head: HEAD.slice(HEAD.indexOf('uniform highp sampler2D uFar'), HEAD.indexOf('// Standing water')), expr: 'tlFar(vW, vec3(0.0, 1.0, 0.0))' } : null;

// Facades. The photo holds one texel per 10-20 cm, so up close it can
// only blur. Within 120 m each storey is redrawn from it: the affine map
// from wall metres to photo texels comes out of the screen derivatives,
// the photo is then read at the middle of a window and at the piers
// around it, and those two colours dress a sharp window, reveal, frame,
// sill and stained wall. Colour and height are the building's own; the
// window grid is generic (2.9 x 3.25 m), not survey data.
// aWall = wall height above the street + 1000 x style; 0 leaves the photo.
export const CELL_W = 2.9, CELL_H = 3.25, CELL_Y0 = 5.2;
const FACADE = `
flat varying float vWall;
// The survey photos carry their own street shadow baked in; lit again by
// our sun they go black. Open the shadows, leave the highlights alone.
vec3 tlOpen(vec3 c){ float l = dot(c, vec3(0.3333)); return c * (0.94 * pow(max(l, 0.003), -0.30)) * 0.98; }
#ifdef USE_MAP
// Interior mapping: the eye ray goes on through the pane and hits the
// walls, floor or ceiling of a box 3.8 m deep. No geometry, no texture.
vec3 tlRoomHit(vec3 p, vec3 d, vec2 wh, float seed, float office, out float lamp){
  float DP = 3.8, tx = ((d.x > 0.0 ? wh.x : 0.0) - p.x) / (abs(d.x) < 1e-4 ? 1e-4 : d.x), ty = ((d.y > 0.0 ? wh.y * 0.95 : 0.12) - p.y) / (abs(d.y) < 1e-4 ? 1e-4 : d.y), tz = DP / max(d.z, 1e-3), t = min(tz, min(tx, ty));
  vec3 h = p + d * t; float dep = clamp(h.z / DP, 0.0, 1.0), a = fract(seed * 7.31), b = fract(seed * 13.7), e = fract(seed * 29.3); lamp = 0.0; vec3 c;
  vec3 paint = office > 0.5 ? mix(vec3(0.62, 0.62, 0.60), vec3(0.50, 0.54, 0.58), a) : a < 0.3 ? vec3(0.62, 0.56, 0.44) : a < 0.55 ? vec3(0.48, 0.58, 0.50) : a < 0.75 ? vec3(0.66, 0.50, 0.42) : vec3(0.66, 0.65, 0.61);
  if (ty <= min(tx, tz)) { if (d.y > 0.0) { c = vec3(0.60); lamp = office > 0.5 ? step(0.58, fract(h.x / 1.45)) * step(0.30, fract(h.z / 1.25)) : smoothstep(0.34, 0.26, length(h.xz - vec2(wh.x * 0.5, 1.6))); } else c = mix(vec3(0.26, 0.19, 0.12), vec3(0.30, 0.30, 0.29), step(0.5, e)); }
  else { bool back = tz <= tx; float u = back ? h.x : h.z; c = paint * (back ? 0.92 : 0.74);
    float cab = step(h.y, 0.85 + 1.15 * b) * step(0.35, fract(u * (0.42 + 0.2 * e) + a)); c = mix(c, mix(vec3(0.20, 0.12, 0.07), vec3(0.46, 0.45, 0.42), step(0.5, fract(e * 5.0))) * (0.75 + 0.25 * step(0.06, fract(h.y * 2.1))), cab);          // wardrobes, filing cabinets
    float fr = step(abs(h.y - 1.75), 0.24) * step(abs(fract(u * 0.55 + e) - 0.5), 0.16); c = mix(c, mix(vec3(0.50, 0.22, 0.14), vec3(0.16, 0.26, 0.36), step(0.5, b)), fr * (1.0 - cab)); }                                                      // a picture, a calendar
  float sofa = (0.95 - p.y) / (abs(d.y) < 1e-4 ? -1e-4 : d.y), z1 = (1.0 + 0.9 * b) / max(d.z, 1e-3); vec3 q = p + d * z1; // something standing between window and wall
  if (z1 < t && q.y < 0.55 + 0.75 * e && abs(fract(q.x / wh.x + a) - 0.5) < 0.24) { c = mix(vec3(0.13, 0.11, 0.10), vec3(0.30, 0.24, 0.20), a) * (0.8 + 0.3 * step(0.5, fract(q.x * 1.7))); dep = z1 * d.z / DP; lamp = 0.0; }
  return c * mix(1.0, 0.45, dep);
}
void tlFacade(vec3 N, vec2 q, vec2 qx, vec2 qy, vec2 ux, vec2 uy, inout vec3 col){
  float style = floor(vWall / 1000.0), top = vWall - style * 1000.0, det = qx.x * qy.y - qx.y * qy.x;
  float w = (1.0 - smoothstep(120.0, 230.0, tlD)) * step(1e-9, abs(det)) * smoothstep(4.3, 4.6, q.y) * smoothstep(top - 0.5, top - 0.9, q.y);
  if (style < 0.5 || style > 4.5) return; // 5: landmark wall, photo only
  if (q.y < 4.6 && tlD < 48.0 && abs(det) > 1e-9) { // ground floor where no shop bay stands: stone cladding in the photo's own colour
    vec2 a0 = (ux * qy.y - uy * qx.y) / det, pw = vec2(1.2, 0.9), pf = abs(fract(q / pw) - 0.5) * pw, fj = abs(qx) + abs(qy);
    vec3 b = tlOpen(textureLod(map, vMapUv, max(0.0, log2(length(a0 * vec2(textureSize(map, 0))) * 1.4))).rgb); b = mix(vec3(dot(b, vec3(0.3333))), b, 0.8) * 0.9 + 0.055;
    float jn = max(smoothstep(pw.x * 0.5 - 0.012 - fj.x, pw.x * 0.5 - 0.004, pf.x), smoothstep(pw.y * 0.5 - 0.012 - fj.y, pw.y * 0.5 - 0.004, pf.y)), sg = max(tlPhoto.r, max(tlPhoto.g, tlPhoto.b)) - min(tlPhoto.r, min(tlPhoto.g, tlPhoto.b));
    b *= (0.90 + 0.18 * tlHash(floor(q / pw) + style)) * (0.84 + 0.30 * texture2D(uNoise, q * 0.27).g) * (1.0 - 0.45 * jn) * (1.0 - 0.28 * smoothstep(0.5, 0.8, texture2D(uNoise, q * vec2(0.8, 0.05)).g)) * mix(0.68, 1.0, smoothstep(0.0, 0.5, q.y));
    col = mix(col, b, 0.86 * (1.0 - smoothstep(22.0, 48.0, tlD)) * (1.0 - smoothstep(0.10, 0.22, sg)) * smoothstep(4.6, 4.4, q.y));
  }
  if (w < 0.01 || style > 3.5) return;
  vec2 S = vec2(2.9, 3.25), c = vec2(q.x, q.y - 5.2) / S, id = floor(c), f = c - id, fw = max(abs(qx) + abs(qy), vec2(1e-4)) / S;
  vec2 m0 = (ux * qy.y - uy * qx.y) / det, m1 = (uy * qx.x - ux * qy.x) / det; // d(uv) / d(metre along, metre up)
  float lod = max(0.0, log2(max(length(m0 * vec2(textureSize(map, 0))), length(m1 * vec2(textureSize(map, 0)))) * 0.8));
  vec2 o = vMapUv + m0 * ((id.x + 0.5 - c.x) * S.x) + m1 * ((id.y + 0.5 - c.y) * S.y);
  vec3 win = textureLod(map, o, lod).rgb, sp = tlOpen(textureLod(map, o + m1 * 1.62, lod).rgb), sp2 = tlOpen(textureLod(map, o - m1 * 1.62, lod).rgb), pr = tlOpen(textureLod(map, o + m0 * 1.45, lod).rgb), pl = tlOpen(textureLod(map, o - m0 * 1.45, lod).rgb);
  const vec3 LU = vec3(0.3333); vec3 wall = (sp + sp2 + pr + pl) * 0.25; float ld = dot(win, LU), lw = dot(wall, LU);
  wall = max(wall, mix(win, wall, 0.5)) * 1.08 + 0.012; // the paler of the two readings is the wall
  float sat = max(win.r, max(win.g, win.b)) - min(win.r, min(win.g, win.b)); w *= 1.0 - smoothstep(0.16, 0.34, sat) * 0.85; // a printed banner or sign stays a photo
  float h1 = tlHash(id + style * 7.0), h2 = tlHash(id.yx * 1.7 + 3.0 + style), hc = tlHash(vec2(id.x, style * 3.0));
  // opening, in cell units
  vec4 R = style < 1.5 ? vec4(0.15, 0.24, 0.85, 0.70) : style < 2.5 ? vec4(0.03, 0.26, 0.97, 0.74) : vec4(0.0, 0.17, 1.0, 1.0);
  if (style < 1.5 && hc > 0.72) R = vec4(0.30, 0.34, 0.66, 0.66);               // a stack of bathroom windows
  vec3 V = normalize(vTW - cameraPosition), T = vec3(-N.z, 0.0, N.x); T /= max(length(T), 1e-4); float into = max(-dot(V, N), 0.12), dp = style < 2.5 ? 0.17 : 0.05;
  vec2 g = f + vec2(dot(V, T), V.y) / into * dp / S;                              // the pane sits back from the wall
  #define IN4(p, r) (smoothstep(r.x - fw.x, r.x + fw.x, p.x) * smoothstep(r.z + fw.x, r.z - fw.x, p.x) * smoothstep(r.y - fw.y, r.y + fw.y, p.y) * smoothstep(r.w + fw.y, r.w - fw.y, p.y))
  float hole = IN4(f, R), pane = IN4(g, R) * hole;
  // wall: tone drift, mosaic joints, rain streaks below every sill, slab line
  vec4 n1 = texture2D(uNoise, q * 0.31), n2 = texture2D(uNoise, q * vec2(0.9, 0.045)), n3 = texture2D(uNoise, q * 0.06);
  vec3 base = wall * (0.86 + 0.22 * n1.g) * (0.84 + 0.28 * n3.a);
  float under = smoothstep(R.y, R.y - 0.24, f.y) * step(R.x, f.x) * step(f.x, R.z);
  base *= 1.0 - (0.34 * smoothstep(0.42, 0.75, n2.g) + 0.16 * under * (1.0 - smoothstep(0.0, 0.24, R.y - f.y) * 0.4)) * (style < 2.5 ? 1.0 : 0.3);
  float nr = 1.0 - smoothstep(8.0, 26.0, tlD); vec2 mz = abs(fract(q * vec2(5.0, 10.0)) - 0.5); base *= 1.0 - 0.13 * nr * step(0.46, max(mz.x, mz.y)) * step(style, 2.5);
  float slab = smoothstep(0.055 + fw.y, 0.055, abs(f.y - 0.055)); base *= 1.0 + 0.16 * slab; base *= 1.0 - 0.42 * smoothstep(-0.055, 0.0, -0.0 + f.y - 0.945) * step(0.945, f.y);
  float sill = step(R.x - 0.02, f.x) * step(f.x, R.z + 0.02) * smoothstep(0.022 + fw.y, 0.022, abs(f.y - R.y + 0.022)) * step(style, 2.5); base = mix(base, base * 1.25 + 0.02, sill);
  // pane: sky-dark glass, curtain or blind, sliding frame
  float cx = (g.x - R.x) / (R.z - R.x), cy = (g.y - R.y) / (R.w - R.y), np = style < 1.5 ? 2.0 : style < 2.5 ? 3.0 : 2.0;
  float mu = abs(fract(cx * np + 0.5) - 0.5) / np * (R.z - R.x) * S.x, top4 = min(cy, 1.0 - cy) * (R.w - R.y) * S.y, bar = max(max(smoothstep(0.045, 0.03, mu), smoothstep(0.06, 0.045, top4)), style < 1.5 ? smoothstep(0.03, 0.02, abs(cy - 0.72) * (R.w - R.y) * S.y) : 0.0);
  bar = mix(bar, 0.16, smoothstep(0.25, 0.8, max(fw.x * np, fw.y) * 4.0));
  float wide = style < 1.5 ? 1.0 : style < 2.5 ? 2.0 : 3.0, rc = floor(id.x / wide), rs = tlHash(vec2(rc * 1.9 + 4.0, id.y * 3.3 + style)), on = step(mix(style < 1.5 ? 0.62 : 0.42, style < 1.5 ? 0.38 : 0.45, uNight), fract(rs * 17.3)), lampV;
  vec3 room = tlRoomHit(vec3((id.x - rc * wide + clamp(g.x, 0.0, 1.0)) * S.x, clamp(g.y, 0.0, 0.94) * S.y, 0.0), normalize(vec3(dot(V, T), V.y, into)), vec2(wide * S.x, S.y), rs, style < 1.5 ? 0.0 : 1.0, lampV);
  vec3 tone = style < 1.5 ? mix(vec3(1.0, 0.74, 0.44), vec3(0.86, 0.95, 1.0), step(0.6, fract(rs * 5.7))) : mix(vec3(1.0, 0.90, 0.74), vec3(0.88, 0.96, 1.0), step(0.5, fract(rs * 5.7)));
  vec3 lit = room * (0.20 * (1.0 - uNight) + on * tone * mix(0.24, 0.85, uNight)) + lampV * on * tone * mix(0.9, 2.2, uNight);
  vec3 glass = mix(vec3(0.026, 0.034, 0.040), win * 0.45, style > 2.5 ? 0.6 : 0.2); vec3 cloth = mix(vec3(0.34, 0.32, 0.28), mix(vec3(0.30, 0.20, 0.14), vec3(0.20, 0.25, 0.28), step(0.5, h2)), step(0.55, fract(h1 * 9.7)));
  float drawn = style < 2.5 ? step(0.50, h1) * (h2 < 0.45 ? step(1.0 - 0.75 * fract(h2 * 5.0), cy) : step(abs(cx - 0.5), 0.5) * step(0.5 - 0.4 * fract(h2 * 7.0), abs(cx - 0.5))) : step(0.8, h1) * step(0.55, cy);
  glass = mix(glass, cloth * (0.42 + 0.12 * sin(cx * 60.0) * step(h2, 1.0) * nr), drawn);
  vec3 frame = style < 1.5 ? mix(vec3(0.36, 0.37, 0.37), vec3(0.06, 0.05, 0.045), step(0.6, tlHash(vec2(style, floor(id.x / 4.0))))) : vec3(0.13, 0.135, 0.14);
  vec3 pn = mix(glass, frame, bar) * mix(0.42, 1.0, smoothstep(0.0, 0.20, 1.0 - cy));  // the lintel shades the head of the pane
  vec3 r = mix(base, base * mix(0.34, 0.62, step(g.y, R.y)), hole);                      // reveal sides, sill catches light
  r = mix(r, pn, pane); tlRoom = (lit * (1.0 - drawn) + cloth * tone * on * drawn * uNight * 0.55) * pane * (1.0 - bar) * w * (style > 2.5 ? 0.6 : 1.0); tlGls = pane * (1.0 - bar) * (1.0 - 0.8 * drawn) * w; tlSyn = w;
  col = mix(col, r, w);
}
#endif
`;

const CITY = {
  normal: `
  #ifdef USE_MAP
  if (tlD < 90.0 && abs(vTN.y) < 0.6) { // relief read out of the photo: dark openings sit back from the wall
    float h = dot(tlPhoto, vec3(0.3333)); vec2 dH = vec2(dFdx(h), dFdy(h)) * 0.55 * (1.0 - smoothstep(30.0, 90.0, tlD)) * (1.0 - tlSyn);
    vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), r1 = cross(sy, normal), r2 = cross(normal, sx); float det = dot(sx, r1);
    vec3 g = sign(det) * (dH.x * r1 + dH.y * r2); normal = normalize(abs(det) * normal - g * faceDirection);
  }
  #endif
  if (tlSk > 0.0) { vec3 wn = normalize(vTN), wt = normalize(vec3(-wn.z, 0.0, wn.x) + 1e-6); vec2 dn = (tlSc.rg * 2.0 - 1.0) * 0.55 * tlSk; normal = normalize(normal + (viewMatrix * vec4(wt * dn.x + vec3(0.0, dn.y, 0.0), 0.0)).xyz * faceDirection); }`,
  color: `
  vec3 N0 = normalize(vTN); float up = abs(N0.y);
  vec2 tlQ = vec2(dot(tlRaw, normalize(vec2(-N0.z, N0.x) + 1e-6)), tlH), tlQx = dFdx(tlQ), tlQy = dFdy(tlQ);
  #ifdef USE_MAP
  vec2 tlUx = dFdx(vMapUv), tlUy = dFdy(vMapUv);
  #endif
  if (tlS.a > 0.53 && tlH < 0.9) discard;                 // flat sea sheet: real water below
  if (up > 0.7 && tlH < 0.30 && tlS.a < 0.5) discard;       // the street mesh owns the ground
  if (up > 0.8 && tlH < 1.3) {                              // pavement photo is ~0.2 px/m up close
    float l = dot(tlPhoto, vec3(0.3333)), g = tlPhoto.g - max(tlPhoto.r, tlPhoto.b);
    vec3 pv = tlPaving(tlRaw, tlNear);
    vec3 tint = clamp(tlPhoto / max(l, 0.04), 0.75, 1.3);
    vec3 lawn = vec3(0.10, 0.155, 0.055) * (0.55 + 0.9 * texture2D(uNoise, tlRaw * 0.5).g) * (0.7 + 0.6 * texture2D(uNoise, tlRaw * 2.3).r);
    vec3 near = mix(pv * mix(vec3(1.0), tint, 0.35) * (0.75 + 0.5 * smoothstep(0.1, 0.6, l)), lawn, smoothstep(0.008, 0.04, g));
    diffuseColor.rgb = mix(near, tlPhoto, smoothstep(90.0, 320.0, tlD) * 0.55);
  } else if (up > 0.35 && tlH < 3.4 && tlS.g > 0.10) {      // melted bank beside a park: planted slope, stone where steep
    vec3 bank = vec3(0.070, 0.115, 0.036) * (0.5 + 1.0 * texture2D(uNoise, tlRaw * 0.5).g) * (0.6 + 0.8 * texture2D(uNoise, tlRaw * 2.3).r);
    vec3 stn = vec3(0.24, 0.225, 0.20) * (0.7 + 0.6 * texture2D(uNoise, vec2(tlRaw.x + tlRaw.y, vTW.y * 1.4) * 0.5).g);
    diffuseColor.rgb = mix(stn, bank, smoothstep(0.55, 0.75, up));
  } else if (up < 0.6) {
    vec2 w = vec2(dot(tlRaw, normalize(vec2(-N0.z, N0.x) + 1e-5)), vTW.y);
    #ifdef USE_MAP
    float us = 1.0 - smoothstep(18.0, 95.0, tlD);           // unsharp mask against the photo's own mips
    vec3 sh0 = tlPhoto - texture2D(map, vMapUv, 2.6).rgb * diffuse; diffuseColor.rgb = max(vec3(0.004), tlPhoto + sh0 * 0.85 * us);
    float lb = dot(texture2D(map, vMapUv, 5.0).rgb * diffuse, vec3(0.3333)); // gain from the neighbourhood, so windows stay darker than the wall around them
    diffuseColor.rgb *= clamp(0.92 * pow(max(lb, 0.006), -0.34), 1.0, 3.4);
    #endif
    diffuseColor.rgb += vec3(0.012); // no real wall is black
    float k = 1.0 - smoothstep(6.0, 34.0, tlD);             // stone / metal grain at arm's length
    diffuseColor.rgb *= mix(1.0, 0.90 + 0.2 * texture2D(uNoise, w * 0.55).g, k) * mix(1.0, 0.9 + 0.2 * texture2D(uNoise, w * 2.1).r, k);
    diffuseColor.rgb *= mix(0.74, 1.0, smoothstep(-0.1, 1.6, tlH + 0.5 * texture2D(uNoise, w * 0.2).a)); // splash zone
    #ifdef USE_MAP
    tlFacade(N0, tlQ, tlQx, tlQy, tlUx, tlUy, diffuseColor.rgb);
    #endif
    diffuseColor.rgb = tlSober(diffuseColor.rgb);
    tlScan(tlQ * 0.42, tlH < 4.5 ? 1.0 : 3.0, (1.0 - smoothstep(10.0, 44.0, tlD)) * (1.0 - tlGls)); // render above, bare concrete at the foot
    diffuseColor.rgb *= tlScanTone(0.60);
  } else diffuseColor.rgb = tlSober(diffuseColor.rgb);`,
  rough: `if (abs(vTN.y) < 0.6) { // dark glassy photo texels answer the sky a little
    float l = dot(tlPhoto, vec3(0.3333)); roughnessFactor = mix(mix(0.34, 0.9, smoothstep(0.03, 0.22, l)), 0.86, tlSyn); roughnessFactor = clamp(mix(roughnessFactor, 0.07, tlGls) + tlScanRough(3.0, 0.7), 0.05, 1.0); }`,
  glow: `totalEmissiveRadiance += tlRoom;
  #ifdef USE_MAP
  float tlUpright = vWall;
  #else
  float tlUpright = 0.0;
  #endif
  if (uNight > 0.01 && abs(vTN.y) < 0.6 && tlH > 0.2) {
    vec3 n = normalize(vTN); float a = dot(tlRaw, normalize(vec2(-n.z, n.x) + 1e-5));
    float l = dot(tlPhoto, vec3(0.3333));
    vec2 c = vec2(a / 2.9, (tlH - 5.2) / 3.25), id = floor(c), f = fract(c);
    float r = tlHash(id + floor(n.xz * 7.0) * 13.0), floorOn = tlHash(vec2(id.y, floor(a / 24.0)) + 5.0);
    float win = step(0.60, r * 0.72 + floorOn * 0.34) * smoothstep(0.08, 0.16, f.x) * smoothstep(0.92, 0.84, f.x) * smoothstep(0.2, 0.28, f.y) * smoothstep(0.86, 0.78, f.y);
    vec3 warm = mix(vec3(1.0, 0.66, 0.34), vec3(0.80, 0.90, 1.0), step(0.62, fract(r * 7.3)));
    win *= max(step(0.5, tlUpright), step(abs(n.y), 0.012));  // domes and sloping shells have no storeys
    vec3 tower = warm * win * (0.22 + 1.1 * l) * (0.5 + 0.7 * fract(r * 31.0)) * smoothstep(5.0, 5.6, tlH);
    float shopOn = step(0.22, tlHash(vec2(floor(a / 6.5), floor(n.x * 3.0))));
    vec3 shop = (pow(tlPhoto, vec3(0.8)) * 1.9 + warm * 0.10) * shopOn * (1.0 - smoothstep(4.3, 5.4, tlH)) * mix(0.12, 1.0, smoothstep(9.0, 12.0, mod(tlUpright, 1000.0))); // shops are at the foot of a building, not on a dome or a photo wall
    totalEmissiveRadiance += (tower * (1.0 - tlSyn) + shop) * uNight;
  } else if (uNight > 0.01 && tlH < 1.2) { totalEmissiveRadiance += tlPhoto * vec3(1.0, 0.72, 0.42) * uNight * 0.22 * (1.0 - tlS.b * 0.6); }`,
};
export function patchCity(m) {
  if (!LOOK_ON || m.userData.tlook) return;
  m.userData.tlook = true;
  patch(m, 'city', CITY, FACADE, { head: 'attribute float aWall; flat varying float vWall;\n', main: '\n  vWall = aWall;' });
}

// The same facades when a tile's atlases are layers of one array texture
// (tile-batch.js): aWall then also carries the layer (x 10000).
export function cityAtlas(tex, like) {
  const m = new THREE.MeshStandardMaterial({ roughness: like.roughness, metalness: 0, side: like.side, color: like.color.clone(), transparent: like.transparent, alphaTest: like.alphaTest, opacity: like.opacity, depthWrite: like.depthWrite, forceSinglePass: true });
  m.envMapIntensity = like.envMapIntensity; Object.assign(m.defines, { USE_MAP: '', MAP_UV: 'uv', USE_ATLAS_LAYER: '' }); // opens vMapUv without binding material.map
  const own = { uAtlas: { value: tex } }, look = LOOK_ON;
  if (look) patch(m, 'city-layers', CITY, FACADE, { head: 'attribute float aWall; flat varying float vWall, vLayer;\n', main: '\n  vLayer = floor(aWall / 10000.0 + 1e-4); vWall = aWall - vLayer * 10000.0;' });
  else { m.onBeforeCompile = (sh) => { sh.vertexShader = 'attribute float aWall; flat varying float vLayer;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vLayer = floor(aWall / 10000.0 + 1e-4);'); }; m.customProgramCacheKey = () => 'plain-layers'; }
  const first = m.onBeforeCompile;
  m.onBeforeCompile = (sh, r) => { first(sh, r); Object.assign(sh.uniforms, own);
    sh.fragmentShader = sh.fragmentShader.replace('#include <map_pars_fragment>', 'uniform highp sampler2DArray uAtlas; flat varying float vLayer;\n#define TL_T(p, b) texture(uAtlas, vec3(p, vLayer), b)\n#define TL_L(p, l) textureLod(uAtlas, vec3(p, vLayer), l)')
      .replace('#include <map_fragment>', 'diffuseColor *= texture(uAtlas, vec3(vMapUv, vLayer));').replaceAll('texture2D(map, ', 'TL_T(').replaceAll('textureLod(map, ', 'TL_L(').replaceAll('textureSize(map, 0)', 'textureSize(uAtlas, 0).xy'); };
  return m;
}

const STREET = {
  color: `
  float road = (tlS.r * 2.0 - 1.0) * 12.0, green = (tlS.g * 2.0 - 1.0) * 12.0, on = step(0.5, vRoad);
  if (tlS.a > 0.54) discard;
  vec4 n1 = texture2D(uNoise, tlRaw * 0.83), n2 = texture2D(uNoise, tlRaw * 0.061), n3 = texture2D(uNoise, tlRaw * 0.19);
  // carriageway: bitumen, aggregate, trench patches, cracks, wheel polish
  vec3 tar = vec3(0.088, 0.090, 0.094) * (0.78 + 0.45 * n2.a) * mix(1.0, 0.74 + 0.52 * n1.r, tlNear);
  tar *= 0.86 + 0.28 * n3.g; tar *= mix(1.0, n3.b, 0.55 * tlNear);
  float trench = step(0.80, tlHash(floor(tlRaw / vec2(7.0, 11.0)))) * step(0.22, tlHash(floor(tlRaw / vec2(3.5, 2.6)) + 3.0));
  tar = mix(tar, tar * 0.80, trench * 0.45);
  tar = mix(tar * 0.72 + vec3(0.012, 0.011, 0.009), tar, smoothstep(0.05, 0.55, road));      // gutter silt
  float aa = fwidth(road) + 0.012;                                                       // double yellow along the kerb
  if (road > 0.2 && road < 0.9 && tlD < 130.0) {
    vec2 px = vec2(2.0 / 3000.0, 2.0 / 1800.0), gd = vec2(texture2D(uShade, tlUv + vec2(px.x, 0.0)).r - texture2D(uShade, tlUv - vec2(px.x, 0.0)).r, texture2D(uShade, tlUv + vec2(0.0, px.y)).r - texture2D(uShade, tlUv - vec2(0.0, px.y)).r);
    float in4 = (texture2D(uShade, tlUv + normalize(gd + 1e-6) * px * 2.0).r * 2.0 - 1.0) * 12.0; // a street, not a lane or a sliver
    float y1 = smoothstep(0.035 + aa, 0.035, abs(road - 0.40)), y2 = smoothstep(0.035 + aa, 0.035, abs(road - 0.60));
    float wear = smoothstep(0.18, 0.5, n3.g + 0.25 * n1.r) * smoothstep(2.6, 3.6, in4) * step(0.09, length(gd));
    tar = mix(tar, vec3(0.50, 0.33, 0.055), min(1.0, y1 + y2) * wear * 0.85 * (1.0 - smoothstep(60.0, 130.0, tlD)));
  }
  vec3 lawn = vec3(0.094, 0.126, 0.046) * (0.55 + 0.9 * texture2D(uNoise, tlRaw * 0.5).g) * (0.65 + 0.7 * texture2D(uNoise, tlRaw * 2.3).r) * (0.7 + 0.6 * n2.a);
  lawn = mix(lawn, vec3(0.14, 0.105, 0.065), smoothstep(0.62, 0.8, n3.g) * 0.7);
  vec3 c = tlPaving(tlRaw, tlNear);
  if (road < -7.0) { // squares and the promenade: panels of three stones between granite bands, drains, years of use
    vec2 pg = fract(tlRaw / 6.0), pf = fwidth(tlRaw / 6.0), id = floor(tlRaw / 6.0 + 0.5); float fade = 1.0 - smoothstep(30.0, 110.0, tlD), kind = tlHash(floor(id / 2.0) + 11.0);
    float band = max(smoothstep(0.075 + pf.x, 0.075, abs(pg.x - 0.5)), smoothstep(0.075 + pf.y, 0.075, abs(pg.y - 0.5))) * fade;
    vec2 fl = fract(tlRaw / 0.75 + vec2(0.5 * mod(floor(tlRaw.y / 0.75), 2.0), 0.0)), fe = min(fl, 1.0 - fl); vec3 flag = vec3(0.235, 0.226, 0.212) * (0.84 + 0.30 * tlHash(floor(tlRaw / 0.75 + vec2(0.5 * mod(floor(tlRaw.y / 0.75), 2.0), 0.0)))) * (0.88 + 0.24 * n1.r) * mix(1.0, smoothstep(0.0, 0.018, min(fe.x, fe.y)) * 0.45 + 0.55, tlNear);
    c = mix(c, flag, step(0.62, kind)); c *= kind < 0.30 ? vec3(1.12, 1.03, 0.93) : vec3(1.0);
    c *= mix(vec3(1.0), vec3(0.58, 0.57, 0.58), band * 0.85) * (0.84 + 0.28 * tlHash(id));
    float dr = smoothstep(0.011 + pf.x, 0.011, abs(fract(tlRaw.x / 18.0) - 0.5)) * tlNear; c = mix(c, vec3(0.045) * (0.6 + 0.8 * step(0.45, fract(tlRaw.y * 14.0))), dr * 0.9);
    c *= 1.0 - 0.30 * smoothstep(0.50, 0.78, texture2D(uNoise, tlRaw * vec2(0.021, 0.026) + 0.3).g) * (0.6 + 0.4 * n3.g);              // trodden, oily stretches
    c *= 1.0 + 0.16 * smoothstep(0.52, 0.75, texture2D(uNoise, tlRaw * 0.029 + 0.61).g);                                                      // and bleached ones
  }
  if (road < -0.4) {
    vec2 gq = tlRaw / 0.42, gi = floor(gq); float gh = tlHash(gi + 3.0); vec2 go = vec2(0.3 + 0.4 * fract(gh * 7.0), 0.3 + 0.4 * fract(gh * 13.0)); // chewing gum, drips
    c *= 1.0 - 0.42 * step(0.93, gh) * smoothstep(0.045 + 0.05 * fract(gh * 31.0), 0.02, length(gq - gi - go)) * (1.0 - smoothstep(8.0, 26.0, tlD));
    float st = smoothstep(0.60, 0.80, texture2D(uNoise, tlRaw * 0.23 + 0.2).g * 0.7 + 0.3 * n1.r); c = mix(c, c * vec3(0.70, 0.64, 0.56), st * 0.45 * tlNear);       // rust, tea, spilt soup
    vec2 wet = tlWet(tlRaw, road); c *= 1.0 - 0.40 * wet.y - 0.22 * wet.x;
  }
  c = mix(c, lawn, smoothstep(-0.15, 0.15, green));
  // kerb stone, then the yellow tactile strip that runs behind it at crossings
  c = mix(c, vec3(0.40, 0.39, 0.37) * (0.8 + 0.3 * n1.r) * (1.0 - 0.35 * step(0.94, fract((tlRaw.x + tlRaw.y) * 0.9))), smoothstep(-0.34, -0.31, road) * step(green, 0.1) * tlNear);
  // steep ground is a retaining wall or planted slope, not a tilted pavement
  float ny = normalize(vTN).y, steep = 1.0 - smoothstep(0.90, 0.965, ny);
  if (steep > 0.0) {
    vec2 w = vec2((tlRaw.x + tlRaw.y) * 0.9, vTW.y * 1.6); float row = floor(w.y), f = fract(w.x + 0.5 * mod(row, 2.0));
    vec3 st = vec3(0.30, 0.285, 0.26) * (0.7 + 0.5 * tlHash(vec2(floor(w.x + 0.5 * mod(row, 2.0)), row))) * (0.8 + 0.4 * n1.r);
    st *= mix(1.0, smoothstep(0.0, 0.07, min(min(f, 1.0 - f), fract(w.y))), 0.5 * tlNear);
    c = mix(c, mix(st, lawn * 1.1, smoothstep(0.72, 0.82, ny)), steep);
  }
  tlScan(tlRaw * mix(0.62, 0.55, on), on > 0.5 ? 0.0 : 2.0, (1.0 - smoothstep(9.0, 46.0, tlD)) * (1.0 - smoothstep(-0.15, 0.15, green) * (1.0 - on))); // bitumen is stone chips in tar, paving is granite
  tar *= tlScanTone(0.85); c *= tlScanTone(0.34); // kept under the tile joints
  c = mix(c, tar, on);
  diffuseColor.rgb = c;`,
  rough: `float road = (tlS.r * 2.0 - 1.0) * 12.0; float w = texture2D(uNoise, tlRaw * 0.061).a;
  vec2 wet = tlWet(tlRaw, road) * step((tlS.g * 2.0 - 1.0) * 12.0, -0.2);
  roughnessFactor = vRoad > 0.5 ? mix(0.90, 0.48, smoothstep(0.45, 0.8, w)) : mix(mix(0.93, 0.52, wet.y), 0.07, wet.x);
  roughnessFactor = clamp(roughnessFactor + (vRoad > 0.5 ? tlScanRough(0.0, 0.55) : tlScanRough(2.0, 1.6) * (1.0 - wet.x)), 0.05, 1.0);`,
  spec: `float pw = tlWet(tlRaw, (tlS.r * 2.0 - 1.0) * 12.0).x * step((tlS.g * 2.0 - 1.0) * 12.0, -0.2) * step(vRoad, 0.5); // a puddle mirrors trees and walls more than sky
  reflectedLight.indirectSpecular *= mix(1.0, 0.30 + 0.45 * smoothstep(0.35, 0.65, texture2D(uNoise, tlRaw * 0.05 + 0.4).g), pw);`,
  normal: `float k = 1.0 - smoothstep(4.0, 30.0, tlD);
  float h0 = texture2D(uNoise, tlRaw * 0.83).r, hx = texture2D(uNoise, tlRaw * 0.83 + vec2(0.004, 0.0)).r, hz = texture2D(uNoise, tlRaw * 0.83 + vec2(0.0, 0.004)).r;
  vec2 dn = mix(vec2(h0 - hx, h0 - hz) * 0.55 * k, (tlSc.rg * 2.0 - 1.0) * (vRoad > 0.5 ? 0.85 : 0.30), tlSk); // the scanned relief takes over from the noise where there is a scan
  normal = normalize(normal + (viewMatrix * vec4(dn.x, 0.0, dn.y, 0.0)).xyz * (1.0 - 0.97 * tlWet(tlRaw, (tlS.r * 2.0 - 1.0) * 12.0).x * step(vRoad, 0.5)));`,
  glow: `if (uNight > 0.01) { float e = 1.0 - smoothstep(0.0, 9.0, abs((tlS.r * 2.0 - 1.0) * 12.0) ); // lamplight pools hug the kerb
    totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.70, 0.40) * uNight * (0.35 + 1.1 * e) * (1.0 - 0.55 * tlS.b); }`,
};
export function makeStreetMaterial() {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, metalness: 0 });
  patch(m, 'street', STREET, 'varying float vRoad;', { head: 'attribute float aRoad; varying float vRoad;\n', main: '\n  vRoad = aRoad;' });
  return m;
}
// For modules with their own vertex data (shop bays, people): same light,
// sky visibility and night uniforms, caller supplies the GLSL.
export function patchRaw(m, key, own, g) {
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U, own || {});
    sh.vertexShader = 'varying vec3 vTW; varying vec3 vTN;\nuniform float uTime;\n' + g.vhead + '\n' + sh.vertexShader.replace('#include <begin_vertex>', g.vbegin)
      .replace('#include <beginnormal_vertex>', g.vnormal || '#include <beginnormal_vertex>')
      .replace('#include <project_vertex>', '#include <project_vertex>\n  vTW = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz; vTN = mat3(modelMatrix) * mat3(instanceMatrix) * objectNormal;');
    let f = HEAD + g.fhead + '\n' + sh.fragmentShader;
    f = f.replace('#include <map_fragment>', '#include <map_fragment>\n{' + SETUP + g.color + '\n}').replace('#include <aomap_fragment>', '#include <aomap_fragment>\n{' + FAR + AO + '}');
    if (g.rough) f = f.replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n{' + g.rough + '\n}');
    if (g.glow) f = f.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n{' + g.glow + '\n}');
    sh.fragmentShader = f;
  };
  m.customProgramCacheKey = () => 'tl-' + key; m.needsUpdate = true;
  return m;
}
// Generic world-placed solids (bridges, street furniture): ambient only.
// Street-tree bark: grey-brown, vertical fissures, pale lichen patches, damp at the foot.
export function patchBark(m) {
  if (LOOK_ON) patch(m, 'bark', { color: `
    vec3 bn = normalize(vTN); float ba = atan(bn.z, bn.x) * 0.32; vec2 bq = vec2(ba + 0.05 * sin(vTW.y * 2.3), vTW.y * 0.11);
    float fis = texture2D(uNoise, bq * vec2(2.6, 1.0)).g, lich = texture2D(uNoise, vec2(ba * 0.9, vTW.y * 0.35)).a;
    diffuseColor.rgb *= mix(0.50, 1.28, smoothstep(0.30, 0.68, fis));
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.205, 0.205, 0.175), 0.55 * smoothstep(0.52, 0.72, lich));
    diffuseColor.rgb *= mix(0.62, 1.0, smoothstep(0.0, 0.7, tlH));` });
  return m;
}
// The scan is laid on along the axis the face looks down. Colour tells what
// it is: paint is colourful and chips, stone and galvanised steel are grey.
// Dust settles on what faces up, splashed dirt clings to the foot.
const PROP = {
  color: `
  vec3 pn = abs(normalize(vTN + 1e-5)); vec3 pc = diffuseColor.rgb; float sat = (max(pc.r, max(pc.g, pc.b)) - min(pc.r, min(pc.g, pc.b))) / max(max(pc.r, max(pc.g, pc.b)), 0.03);
  vec2 pq = pn.y > 0.6 ? tlRaw : vec2(pn.x > pn.z ? tlRaw.y : tlRaw.x, vTW.y); tlLay = sat > 0.42 ? 4.0 : metalness > 0.3 ? 5.0 : 1.0;
  tlScan(pq * (tlLay > 3.5 ? 0.9 : 0.6), tlLay, 1.0 - smoothstep(7.0, 30.0, tlD));
  diffuseColor.rgb *= tlScanTone(tlLay > 3.5 ? 0.45 : 0.7);
  float dust = smoothstep(0.75, 0.95, normalize(vTN + 1e-5).y) * smoothstep(0.30, 0.62, texture2D(uNoise, tlRaw * 0.7).g) * uScanOn, foot = (1.0 - smoothstep(0.0, 0.45, tlH + 0.2 * tlSc.a)) * step(-0.3, tlH) * step(pn.y, 0.6) * uScanOn;
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.36, 0.33, 0.28) * (0.5 + 0.5 * dot(pc, vec3(0.3333))), dust * 0.22); diffuseColor.rgb *= 1.0 - 0.34 * foot; tlDust = max(dust * 0.5, foot * 0.6);`,
  rough: 'roughnessFactor = clamp(mix(roughnessFactor, 0.95, tlDust) + tlScanRough(tlLay, 0.6), 0.08, 1.0);',
  normal: `if (tlSk > 0.0) { vec3 wn = normalize(vTN), an = abs(wn); vec2 dn = (tlSc.rg * 2.0 - 1.0) * 0.5 * tlSk;
    normal = normalize(normal + (viewMatrix * vec4(an.y > 0.6 ? vec3(dn.x, 0.0, dn.y) : an.x > an.z ? vec3(0.0, dn.y, dn.x) : vec3(dn.x, dn.y, 0.0), 0.0)).xyz * faceDirection); }`,
};
export function patchProp(m, living = false) { if (LOOK_ON) { if (living) patch(m, 'living', { color: '' }); else patch(m, 'prop', PROP, 'float tlLay = 1.0, tlDust = 0.0;'); } return m; } // living: fur neither chips nor gathers dust

// Leaves let light through: lit from behind they turn yellow-green, they
// do not go black. Scaled by how much sky the spot can see.
export function patchLeaf(m) {
  if (LOOK_ON) patch(m, 'leaf', { color: 'diffuseColor.rgb *= 0.86 + 0.3 * texture2D(uNoise, tlRaw * 0.13 + vTW.y * 0.07).a; diffuseColor.rgb = mix(vec3(dot(diffuseColor.rgb, vec3(0.3333))) * vec3(1.04, 1.0, 0.88), diffuseColor.rgb, 0.70);', glow: 'totalEmissiveRadiance += diffuseColor.rgb * vec3(1.05, 1.0, 0.45) * (0.16 + 0.42 * mix(tlS.b, 1.0, smoothstep(1.5, 30.0, tlH))) * (1.0 - uNight);' });
  return m;
}
// Flyovers and central barriers: bitumen on top, weathered concrete below.
export function patchDeck(m) {
  patch(m, 'deck', { color: `
    vec3 N0 = normalize(vTN); float top = smoothstep(0.75, 0.9, N0.y) * step(2.0, tlH); vec2 w = vec2(tlRaw.x + tlRaw.y, vTW.y);
    vec3 cc = vec3(0.34, 0.335, 0.32) * (0.72 + 0.4 * texture2D(uNoise, w * 0.11).g) * (0.88 + 0.24 * texture2D(uNoise, w * vec2(0.9, 0.06)).g) * (0.9 + 0.2 * texture2D(uNoise, w * 1.7).r);
    vec3 tar = vec3(0.085, 0.087, 0.09) * (0.8 + 0.4 * texture2D(uNoise, tlRaw * 0.06).a) * (0.8 + 0.4 * texture2D(uNoise, tlRaw * 0.83).r);
    vec2 dq = abs(N0.y) > 0.6 ? tlRaw : vec2(abs(N0.x) > abs(N0.z) ? tlRaw.y : tlRaw.x, vTW.y); tlScan(dq * 0.5, top > 0.5 ? 0.0 : 1.0, 1.0 - smoothstep(9.0, 46.0, tlD));
    diffuseColor.rgb = mix(cc * mix(1.0, 0.62 + 0.38 * smoothstep(0.0, 0.5, tlH + 0.25 * tlSc.a), uScanOn * step(-0.3, tlH)), tar, top) * tlScanTone(0.9);`, // tyre spray at the foot
    rough: 'roughnessFactor = clamp(roughnessFactor + tlScanRough(1.0, 0.6), 0.08, 1.0);', normal: PROP.normal });
  return m;
}

// ---------- sky, sun, haze ----------
// Harbour haze for every fogged material in the scene, in place of the
// stock linear fog: clear air for the first block, then extinction that is
// thickest at the water and thins with height, so far towers fade from the
// foot up into pale shapes. Brighter and warmer towards the sun.
// scene.fog.near = clear distance, scene.fog.far = 1 / extinction (m).
const HAZE_TINT = 'vec3 tlHazeTint(vec3 c, float s){ return c * (1.0 + vec3(0.46, 0.30, 0.10) * pow(s, 5.0)); }\n';
function installHaze(seaY, scale = 190) {
  const C = THREE.ShaderChunk, lit = '(defined( STANDARD ) || defined( LAMBERT ) || defined( PHONG ) || defined( TOON ))';
  C.fog_pars_fragment = C.fog_pars_fragment + '\n#ifdef USE_FOG\n' + HAZE_TINT + '#endif\n';
  C.fog_fragment = `#ifdef USE_FOG
  { float hd = max(vFogDepth - fogNear, 0.0), hs = 0.0, hk = 0.55;
  #if ${lit}
    vec3 hv = -vViewPosition; float hL = length(hv), y0 = cameraPosition.y - ${seaY.toFixed(2)}, dy = dot(viewMatrix[1].xyz, hv);
    hd = max(hL - fogNear, 0.0); float a = max(y0, 0.0) / ${scale.toFixed(1)}, b = max(y0 + dy, 0.0) / ${scale.toFixed(1)};
    hk = abs(b - a) < 0.01 ? exp(-a) : (exp(-a) - exp(-b)) / (b - a);
    #if NUM_DIR_LIGHTS > 0
      hs = max(dot(hv / hL, directionalLights[0].direction), 0.0);
    #endif
  #endif
    gl_FragColor.rgb = mix(gl_FragColor.rgb, tlHazeTint(fogColor, hs), min(0.95, 1.0 - exp(-hd * hk / fogFar)));
  }
#endif`;
}
const DAY = { zen: new THREE.Color(0x2a66ab), mid: new THREE.Color(0x82add0), hor: new THREE.Color(0xe0e3df), sun: new THREE.Color(0xffe4b6), cloud: new THREE.Color(0xfffdf8), shade: new THREE.Color(0xa3b3c2) };
const NIGHT = { zen: new THREE.Color(0x060a16), mid: new THREE.Color(0x141b30), hor: new THREE.Color(0x4a3f42), sun: new THREE.Color(0x8fa4d8), cloud: new THREE.Color(0x3a3540), shade: new THREE.Color(0x15182a) };
const SKY = { zen: { value: DAY.zen.clone() }, mid: { value: DAY.mid.clone() }, hor: { value: DAY.hor.clone() }, sun: { value: DAY.sun.clone() },
  cloud: { value: DAY.cloud.clone() }, shade: { value: DAY.shade.clone() }, dir: { value: new THREE.Vector3(0, 1, 0) }, uTime: U.uTime, uNight: U.uNight, env: { value: 0 } };
const skyMat = new THREE.ShaderMaterial({
  uniforms: SKY, side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false, toneMapped: true,
  vertexShader: 'varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix * mat4(mat3(modelViewMatrix)) * vec4(position, 1.0); gl_Position = p.xyww; }',
  fragmentShader: HAZE_TINT + `varying vec3 vD; uniform vec3 zen, mid, hor, sun, cloud, shade, dir; uniform float uTime, uNight, env;
  float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
  float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(h2(i),h2(i+vec2(1,0)),f.x), mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x), f.y); }
  float fbm(vec2 p){ float a = 0.5, s = 0.0; for(int i=0;i<5;i++){ s += a*vn(p); p = mat2(1.6,1.2,-1.2,1.6)*p + 3.7; a *= 0.5; } return s; }
  void main(){
    vec3 d = normalize(vD); float y = max(d.y, 0.0), s = max(dot(d, dir), 0.0);
    vec3 c = mix(hor, mid, smoothstep(0.0, 0.22, y)); c = mix(c, zen, smoothstep(0.12, 0.85, y));
    c = mix(c, tlHazeTint(hor * 0.96, s), exp(-y * 8.5) * 0.92);
    c += sun * (pow(s, 6.0) * 0.10 + pow(s, 60.0) * 0.22 + pow(s, 900.0) * 1.6) * (1.0 - 0.8 * uNight);
    vec2 p = d.xz / (d.y + 0.10) * 1.15 + uTime * 0.0035;
    float f = fbm(p), cov = smoothstep(0.50, 0.80, f + 0.10 * fbm(p * 0.35));
    float lit = clamp((f - fbm(p + dir.xz * 0.16)) * 3.2 + 0.62, 0.0, 1.0);
    c = mix(c, mix(shade, cloud, lit) + sun * pow(s, 12.0) * 0.25, cov * smoothstep(0.02, 0.20, d.y) * 0.88);
    if (d.y < 0.0) c = mix(c, env > 0.5 ? mix(vec3(0.20,0.19,0.18), vec3(0.03,0.025,0.02), uNight) : tlHazeTint(hor * 0.96, s), smoothstep(0.0, -0.12, d.y));
    gl_FragColor = vec4(c, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`,
});
let sky = null, water = null, envRT = null, envNight = -1, pmrem = null;
function bakeEnv(n) { // re-baked only when day/night really moves
  if (Math.abs(n - envNight) < 0.12) return;
  envNight = n;
  const s = new THREE.Scene(); const ball = new THREE.Mesh(sky.geometry, skyMat);
  s.add(ball); SKY.env.value = 1;
  const tm = renderer.toneMapping; renderer.toneMapping = THREE.NoToneMapping;
  pmrem = pmrem || new THREE.PMREMGenerator(renderer);
  const rt = pmrem.fromScene(s, 0.02, 0.1, 10);
  renderer.toneMapping = tm; SKY.env.value = 0;
  scene.environment = rt.texture;
  if (envRT) envRT.dispose();
  envRT = rt;
}
function makeWater() {
  const m = new THREE.MeshStandardMaterial({ color: 0x17343a, roughness: 0.16, metalness: 0.0, envMapIntensity: 1.25 });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = 'varying vec3 vTW;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n  vTW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = `uniform sampler2D uShade, uNoise; uniform vec4 uOrg; uniform float uTime, uNight; varying vec3 vTW;\n` + sh.fragmentShader
      .replace('#include <map_fragment>', `#include <map_fragment>
  vec2 wr = vTW.xz + uOrg.xy, wu = (wr + vec2(375.0, 900.0)) / vec2(3000.0, 1800.0);
  float sea = (wu.x > 0.0 && wu.y > 0.0 && wu.x < 1.0 && wu.y < 1.0) ? (texture2D(uShade, wu).a * 2.0 - 1.0) * 12.0 : 12.0;
  if (wu.y < 0.0 || sea < -2.5) discard;
  diffuseColor.rgb *= 0.8 + 0.5 * texture2D(uNoise, wr * 0.0021 + uTime * 0.0006).a;`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
  { float d = length(vTW - cameraPosition), k = 1.0 / (1.0 + d * 0.006);
    vec2 a = wr * 0.045 + vec2(uTime * 0.011, uTime * 0.007), b = wr * 0.013 - vec2(uTime * 0.004, uTime * 0.006);
    float e = 0.012; float h = texture2D(uNoise, a).g + 1.6 * texture2D(uNoise, b).g;
    float hx = texture2D(uNoise, a + vec2(e,0)).g + 1.6 * texture2D(uNoise, b + vec2(e,0)).g, hz = texture2D(uNoise, a + vec2(0,e)).g + 1.6 * texture2D(uNoise, b + vec2(0,e)).g;
    vec2 r = wr * 0.19 + vec2(-uTime * 0.02, uTime * 0.03); float rk = 1.0 / (1.0 + d * 0.03), r0 = texture2D(uNoise, r).g; // wind ripple, near only
    vec2 rr = vec2(r0 - texture2D(uNoise, r + vec2(e, 0)).g, r0 - texture2D(uNoise, r + vec2(0, e)).g) * 1.5 * rk;
    vec3 n = normalize(vec3((h - hx) * 0.95 * k + rr.x, 1.0, (h - hz) * 0.95 * k + rr.y)); normal = normalize((viewMatrix * vec4(n, 0.0)).xyz); }`);
  };
  m.customProgramCacheKey = () => 'tl-water';
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(9000, 6000), m);
  mesh.rotation.x = -Math.PI / 2; mesh.name = 'harbour-water'; mesh.receiveShadow = false;
  const [x, y, z] = sceneOf(1100, groundData().seaY, 2100);
  mesh.position.set(x, y, z);
  return mesh;
}

// Across the harbour: generic massing and ridge line, NOT surveyed
// buildings -- a hazed backdrop so the promenade does not end in void.
// Six tower types (slab, stepped, tapered with mast, chamfered, twin,
// stacked) so the skyline reads as a city and not as a row of boxes.
function towerTypes() {
  const B = (x, y, z, w, h, d) => new THREE.BoxGeometry(w, h, d).translate(x, y + h / 2, z).toNonIndexed(), C = (r0, r1, y, h, n, t = 0) => new THREE.CylinderGeometry(r0, r1, h, n).rotateY(t).translate(0, y + h / 2, 0).toNonIndexed();
  const mk = (l) => { for (const g of l) { g.computeVertexNormals(); g.deleteAttribute('uv'); } return mergeGeometries(l); };
  return [
    mk([B(0, 0, 0, 1.25, 0.10, 1.25), B(0, 0.10, 0, 0.92, 0.86, 0.60), B(0, 0.10, 0, 0.30, 0.90, 0.84), B(0.1, 1.0, 0, 0.3, 0.03, 0.3)]),
    mk([B(0, 0, 0, 1.2, 0.08, 1.2), B(0, 0.08, 0, 0.95, 0.55, 0.95), B(0.06, 0.63, 0, 0.72, 0.22, 0.74), B(0.10, 0.85, 0, 0.46, 0.12, 0.5), B(0.10, 0.97, 0, 0.06, 0.14, 0.06)]),
    mk([C(0.42, 0.68, 0, 0.84, 4, Math.PI / 4), C(0.16, 0.42, 0.84, 0.10, 4, Math.PI / 4), C(0.012, 0.03, 0.94, 0.22, 5)]),
    mk([C(0.58, 0.60, 0, 0.90, 8, Math.PI / 8), C(0.46, 0.58, 0.90, 0.04, 8, Math.PI / 8), C(0.40, 0.44, 0.94, 0.06, 8, Math.PI / 8)]),
    mk([B(0, 0, 0, 1.3, 0.12, 1.1), B(-0.30, 0.12, 0, 0.46, 0.80, 0.8), B(0.32, 0.12, 0.05, 0.44, 0.88, 0.8), B(0, 0.5, 0, 0.3, 0.05, 0.4)]),
    mk([B(0, 0, 0, 1.0, 0.34, 1.0), B(0.07, 0.35, 0, 0.9, 0.30, 0.9), B(-0.05, 0.66, 0, 0.86, 0.30, 0.86), B(0, 0.34, 0, 0.8, 0.01, 0.8), B(0.2, 0.96, 0, 0.25, 0.05, 0.4)]),
  ];
}
function makeBackdrop() {
  const g = new THREE.Group(); g.name = 'harbour-backdrop';
  const N = isMobile ? 300 : 520, types = towerTypes();
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5 });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uNight = U.uNight;
sh.vertexShader = 'attribute vec3 aBN, aBL; attribute float aBS; varying vec3 vB, vBN, vBL; varying float vBS;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n vB = (modelMatrix * vec4(transformed, 1.0)).xyz; vBN = aBN; vBL = aBL; vBS = aBS;');
    sh.fragmentShader = 'varying vec3 vB, vBN, vBL; varying float vBS; uniform float uNight; float bW, bG;\nfloat bh(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }\n' + sh.fragmentShader
      .replace('#include <map_fragment>', `#include <map_fragment>
   { float u = abs(vBN.x) > 0.5 ? vBL.z : vBL.x, kind = floor(vBS * 4.0); vec2 c = vec2(u / (kind < 1.0 ? 3.2 : kind < 2.0 ? 9.0 : 5.0), vBL.y / (kind < 2.0 ? 4.2 : 3.4)), fw = fwidth(c), f = fract(c);
   float wx = smoothstep(0.10, 0.22, f.x) * smoothstep(0.98, 0.88, f.x), wy = smoothstep(0.22, 0.36, f.y) * smoothstep(1.0, 0.9, f.y);
   bW = kind > 2.5 ? wy : wx * wy; bW = mix(bW, 0.5, smoothstep(0.3, 0.9, max(fw.x, fw.y))); bG = step(kind, 1.5);
   if (abs(vBN.y) < 0.5) { vec3 gl = mix(vec3(0.05, 0.075, 0.10), vec3(0.10, 0.11, 0.11), step(0.5, fract(vBS * 9.0))); diffuseColor.rgb = mix(diffuseColor.rgb, gl, bW * (bG > 0.5 ? 0.92 : 0.62)); diffuseColor.rgb *= 0.9 + 0.2 * bh(floor(c * vec2(0.2, 0.1))); } }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = mix(0.8, 0.14, bW * step(abs(vBN.y), 0.5));')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
   if (abs(vBN.y) < 0.5 && uNight > 0.01) { float u = abs(vBN.x) > 0.5 ? vBL.z : vBL.x; vec2 q = floor(vec2(u / 5.0, vBL.y / 4.0)); float on = step(0.52, bh(q + vBS * 50.0)), far = smoothstep(0.3, 0.9, fwidth(vBL.y / 4.0));
     totalEmissiveRadiance += mix(vec3(1.0, 0.72, 0.42), vec3(0.7, 0.85, 1.0), step(0.5, bh(q + 9.0))) * mix(bW * on, 0.24, far) * uNight * 1.3; }`);
  };
  m.customProgramCacheKey = () => 'tl-backdrop3';
  const M = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), c = new THREE.Color(), lists = types.map(() => []);
  for (let i = 0; i < N; i++) {
    const a = (i + hash(i, 11)) / N, row = Math.floor(hash(i, 12) * 5), rx = -1500 + a * 5200, rz = 1560 + row * 95 + 40 * hash(i, 10) + 90 * Math.sin(rx * 0.003);
    const pk = Math.exp(-(((rx - 150) / 480) ** 2)) + 0.75 * Math.exp(-(((rx - 1500) / 520) ** 2)), lowRow = row === 0 ? 0.42 : 1;
    const h = (34 + 88 * hash(i, 13) + (row > 1 ? 210 * pk * hash(i, 14) ** 1.7 : 60 * pk * hash(i, 14))) * lowRow, w = 24 + 20 * hash(i, 15) + h * 0.05, dp = 22 + 18 * hash(i, 16);
    const t = h > 190 ? [2, 3, 1, 5][Math.floor(hash(i, 21) * 4)] : Math.floor(hash(i, 21) * 6);
    lists[t === 2 && h < 130 ? 0 : t].push([rx, rz, w, h, dp, i]);
  }
  const B = { position: [], normal: [], aBN: [], aBL: [], aBS: [], color: [] }, v = new THREE.Vector3(), nq = new THREE.Vector3(); // one draw for the whole far shore
  lists.forEach((l, k) => {
    const T = types[k].index ? types[k].toNonIndexed() : types[k], P = T.attributes.position, Nn = T.attributes.normal;
    for (const [rx, rz, w, h, dp, i] of l) {
      const [x, y, z] = sceneOf(rx, 1, rz); e.set(0, hash(i, 17) * 0.6 - 0.3, 0); M.compose(new THREE.Vector3(x, y, z), q.setFromEuler(e), new THREE.Vector3(w, h, dp));
      const t = 0.24 + 0.34 * hash(i, 18), u = hash(i, 19), sd = Math.abs(x * 0.137 + z * 0.071) % 1; u < 0.25 ? c.setRGB(t * 1.05, t * 0.90, t * 0.76) : u < 0.5 ? c.setRGB(t * 0.86, t * 0.95, t) : c.setRGB(t, t * 0.99, t * 0.96);
      for (let n = 0; n < P.count; n++) {
        nq.fromBufferAttribute(Nn, n); if (nq.z > 0.7 || nq.y < -0.7) { n += 2; continue; } // faces turned to the open sea behind, and undersides, are never seen from Kowloon
        for (let t3 = 0; t3 < 3; t3++, n++) { v.fromBufferAttribute(P, n); B.aBL.push(v.x * w, v.y * h, v.z * dp); B.aBN.push(Nn.getX(n), Nn.getY(n), Nn.getZ(n)); v.applyMatrix4(M); B.position.push(v.x, v.y, v.z); nq.fromBufferAttribute(Nn, n).applyQuaternion(q); B.normal.push(nq.x, nq.y, nq.z); B.aBS.push(sd); B.color.push(c.r, c.g, c.b); } n--;
      }
    }
  });
  const tg = new THREE.BufferGeometry(); for (const [k, l] of Object.entries(B)) tg.setAttribute(k, new THREE.Float32BufferAttribute(l, k === 'aBS' ? 1 : 3)); m.vertexColors = true; g.add(new THREE.Mesh(tg, m));
  const W = 64, pos = [], idx = [];
  for (let j = 0; j < 8; j++) for (let i = 0; i <= W; i++) {
    const rx = -2600 + i / W * 7400, t = j / 7, rise = Math.sin(Math.min(1, t * 1.25) * Math.PI / 2);
    const pk = 250 + 230 * vnoise(i / W, 0.3, 7, 21) + 110 * vnoise(i / W, 0.7, 17, 22);
    const [x, y, z] = sceneOf(rx, rise * pk * (0.9 + 0.2 * vnoise(i / W, t, 29, 23)) - 4, 2050 + t * 1100);
    pos.push(x, y, z); if (i < W && j < 7) { const a = j * (W + 1) + i; idx.push(a, a + W + 1, a + 1, a + 1, a + W + 1, a + W + 2); }
  }
  const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); rg.setIndex(idx); rg.computeVertexNormals();
  g.add(new THREE.Mesh(rg, new THREE.MeshStandardMaterial({ color: 0x3d5140, roughness: 1, side: THREE.DoubleSide })));
  return g;
}

function onLight(dayness, lights) {
  const dawn = dawnLook(dayness), n = dawn ? dawn.night : 1 - dayness;
  U.uNight.value = n;
  for (const k of ['zen', 'mid', 'hor', 'sun', 'cloud', 'shade']) if (dawn) SKY[k].value.copy(dawn.sky[k]); else SKY[k].value.lerpColors(DAY[k], NIGHT[k], n);
  SKY.dir.value.copy(dawn ? dawn.dir : getSunDir());
  if (sky) bakeEnv(n);
  lights.hemi.intensity = 0.95 - 0.70 * n; lights.hemi.color.set(0xe6ecf6).lerp(new THREE.Color(0x55607a), n); lights.hemi.groundColor.set(0xb59a78).lerp(new THREE.Color(0x3a2c20), n); // stone and tarmac bounce
  lights.sun.intensity = 6.4 * dayness + 0.35 * n; lights.sun.shadow.radius = 1.7; // softer edge on the live shadows too
  lights.sun.color.set(0xffdba8).lerp(new THREE.Color(0x9db8ff), n);
  scene.environmentIntensity = 1.05 * dayness + 0.8 * n;
  renderer.toneMappingExposure = 0.92 + 0.28 * n;
  if (dawn) { lights.hemi.intensity = dawn.hemi; lights.hemi.color.copy(dawn.hemiSky); lights.hemi.groundColor.copy(dawn.hemiGround); lights.sun.intensity = dawn.sun; lights.sun.color.copy(dawn.sunColor); scene.environmentIntensity = dawn.envI; renderer.toneMappingExposure = dawn.exposure; }
  if (scene.fog) { scene.fog.color.copy(SKY.hor.value).multiplyScalar(0.96); scene.fog.near = 55; scene.fog.far = 560 + 500 * n; if (dawn) { scene.fog.near = dawn.fogNear; scene.fog.far = dawn.fogFar; } }
}

const SUN_DAY = (params.get('sun') || '0.12,0.66,0.74').split(',').map(Number);
export function initLook() {
  outdoor.name = 'outdoor'; scene.add(outdoor);
  const o = rawOf(0, 0), y = sceneOf(0, 0, 0)[1];
  U.uOrg.value.set(o[0], o[1], y, 0);
  shadeTextures();
  U.uNoise.value = makeNoise(); U.uPave.value = makePave();
  if (!LOOK_ON) return;
  loadSurfaces(); // not awaited: the street is drawn plain until the scans are in
  installHaze(sceneOf(0, groundData().seaY, 0)[1]);
  sky = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 20), skyMat);
  sky.frustumCulled = false; sky.renderOrder = -1000; sky.name = 'sky-dome';
  outdoor.add(sky);
  water = makeWater(); outdoor.add(water, makeBackdrop());
  setDaySun(...SUN_DAY); // mid-morning, south-south-east: reaches the west footways of the north-south streets past the tall west blocks
  lightHooks.push(onLight);
}
export function updateLook(dt) { U.uTime.value += dt; }
