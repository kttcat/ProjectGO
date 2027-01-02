// 82-ship-paint: the hand-painted look of the ocean line.
// One brush-stroke texture made in code, one painted material, one ink
// line. Colours are mixed the way paint is, in display space: no tone
// mapping, no textures from outside. Light breaks along the strokes,
// shadows change hue, edges are chipped lighter, people carry ink.
import * as THREE from 'three';
import { mulberry32 } from './00-util.js';

const TAU = Math.PI * 2;
export const rgb = (hex) => [(hex >> 16 & 255) / 255, (hex >> 8 & 255) / 255, (hex & 255) / 255];

// R: long loaded strokes. G: dry bristle and scratches. B: slow blotches.
export function brushTexture(size, seed = 11) {
  const rand = mulberry32(seed), S = size, k = S / 1024;
  const layer = (draw) => {
    const c = document.createElement('canvas'); c.width = c.height = S;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.fillStyle = '#808080'; g.fillRect(0, 0, S, S); g.lineCap = 'round';
    draw(g); return g.getImageData(0, 0, S, S).data;
  };
  const wrapped = (x, y, r, f) => { for (const dx of [-S, 0, S]) for (const dy of [-S, 0, S]) if (x + dx > -r && x + dx < S + r && y + dy > -r && y + dy < S + r) f(x + dx, y + dy); };
  const stroke = (g, n, len, wide, tone, tilt, alpha) => {
    for (let i = 0; i < n; i++) {
      const L = (len[0] + rand() * (len[1] - len[0])) * k, W = (wide[0] + rand() * (wide[1] - wide[0])) * k, a = (rand() - 0.5) * tilt, t = 128 + (rand() - 0.5) * tone, bend = (rand() - 0.5) * W * 0.9;
      const hairs = [...Array(Math.max(3, Math.round(W / k / 2.6)))].map((_, j, all) => [(j / (all.length - 1) - 0.5) * W, rand() * 0.18 * L, L * (0.72 + rand() * 0.28), t + (rand() - 0.5) * tone * 0.45, 0.3 + rand() * 0.7]);
      wrapped(rand() * S, rand() * S, L, (x, y) => {
        g.setTransform(Math.cos(a), Math.sin(a), -Math.sin(a), Math.cos(a), x, y);
        for (const [o, from, to, shade, press] of hairs) {
          g.globalAlpha = alpha * press; g.strokeStyle = `rgb(${shade | 0},${shade | 0},${shade | 0})`; g.lineWidth = W / hairs.length * 1.7;
          g.beginPath(); g.moveTo(from, o); g.quadraticCurveTo(L / 2, o + bend, to, o); g.stroke();
        }
      });
    }
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1;
  };
  const R = layer((g) => { stroke(g, 420, [180, 420], [26, 60], 150, 0.35, 0.7); stroke(g, 620, [80, 240], [10, 30], 210, 0.5, 0.75); });
  const G = layer((g) => { stroke(g, 520, [40, 190], [5, 16], 250, 0.7, 0.6); stroke(g, 300, [30, 120], [2, 4], 255, 1.6, 0.8); });
  const B = layer((g) => { for (let i = 0; i < 150; i++) { const r = (60 + rand() * 170) * k, t = rand() < 0.5 ? 40 : 215; wrapped(rand() * S, rand() * S, r, (x, y) => { const q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, `rgba(${t},${t},${t},.3)`); q.addColorStop(1, `rgba(${t},${t},${t},0)`); g.fillStyle = q; g.fillRect(x - r, y - r, r * 2, r * 2); }); } });
  const out = new Uint8Array(S * S * 4);
  [R, G, B].forEach((src, c) => { // centre each channel so the shader can take away one half
    let m = 0; for (let i = 0; i < src.length; i += 4) m += src[i]; m = 128 - m / (S * S);
    for (let i = 0; i < src.length; i += 4) out[i + c] = Math.max(0, Math.min(255, src[i] + m));
  });
  for (let i = 3; i < out.length; i += 4) out[i] = 255;
  const t = new THREE.DataTexture(out, S, S, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}

// Everything the painted things share. Change a value once, all follow.
export function createRig(brush) {
  const c = () => ({ value: new THREE.Color() }), v = (x = 0, y = 1, z = 0) => ({ value: new THREE.Vector3(x, y, z) });
  return {
    uBrush: { value: brush }, uSun: v(), uKey: c(), uShade: c(), uSky: c(), uRim: c(), uFog: c(), uFogFar: { value: 420 },
    uLampP: { value: [0, 1, 2, 3].map(() => new THREE.Vector4(0, -99, 0, 1)) }, uLampC: { value: [0, 1, 2, 3].map(() => new THREE.Color()) },
    uGlow: { value: 1 }, uAddr: { value: new THREE.Vector4() }, uInk: { value: 1 }, uInkC: { value: new THREE.Color(0x0d0f1c) },
    uPx: { value: 1 }, uDots: { value: 0.5 }, uBeat: { value: 0 },
  };
}

const LIGHT = /* glsl */`
uniform sampler2D uBrush; uniform vec3 uSun, uFog; uniform vec3 uKey, uShade, uSky, uRim;
uniform vec4 uLampP[4]; uniform vec3 uLampC[4]; uniform float uFogFar, uPx, uDots;
float benday(float size, float r) { vec2 p = mat2(.7071, -.7071, .7071, .7071) * gl_FragCoord.xy / (uPx * size); return smoothstep(r + .1, r - .1, length(fract(p) - .5)); }
vec3 painted(vec3 base, vec3 P, vec3 N, float s) {
  vec3 V = normalize(cameraPosition - P);
  float nl = dot(N, uSun), t = smoothstep(-.06, .1, nl + s * .6), hi = smoothstep(.5, .68, nl + s * .55);
  vec3 dark = base * uShade * (1. + .35 * N.y) + base * uSky * (.5 + .5 * N.y);
  vec3 col = mix(dark, base * uKey, t) + base * uKey * .22 * hi;
  float edge = t * (1. - t) * 4.;                    // printed dots where light turns to shade
  col = mix(col, dark, benday(5., .46 * sqrt(edge)) * edge * uDots);
  for (int i = 0; i < 4; i++) {
    vec3 d = uLampP[i].xyz - P; float l = length(d), a = max(0., 1. - l / uLampP[i].w); d /= l;
    float w = dot(N, d) * .65 + .35 + s * .55;
    col += base * uLampC[i] * a * a * (.35 * smoothstep(-.1, .15, w) + .65 * smoothstep(.3, .5, w) + .5 * smoothstep(.8, .92, w));
  }
  float f = pow(1. - abs(dot(N, V)), 2.6);
  col += uRim * smoothstep(.34, .5, f + s * .3) * (.35 + .65 * smoothstep(-.2, .5, dot(N, uSun)));
  return col;
}
vec3 haze(vec3 col, vec3 P) { float d = length(P - cameraPosition) / uFogFar; return mix(col, uFog, 1. - exp(-d * d * 1.6)); }
`;
export { LIGHT };

const SKIN = ['#include <skinbase_vertex>\n#include <skinnormal_vertex>', '#include <skinning_vertex>'];
export function paintMaterial(rig, { melt = false, tint = false } = {}) {
  return new THREE.ShaderMaterial({
    uniforms: { ...rig, ...(melt && { uMelt: { value: 0 } }), ...(tint && { uTint: { value: new THREE.Color(1, 1, 1) } }) }, defines: { ...(melt && { MELT: '' }), ...(tint && { TINT: '' }) },
    vertexShader: /* glsl */`
#include <skinning_pars_vertex>
attribute vec3 aCol; attribute vec4 aFace, aMat;
varying vec3 vP, vN, vC; varying vec2 vS; varying vec4 vF; varying vec3 vM;
void main() {
  vec3 objectNormal = normal;
  ${SKIN[0]}
  vec3 transformed = position;
  ${SKIN[1]}
  vec4 w = modelMatrix * vec4(transformed, 1.);
  vP = w.xyz; vN = mat3(modelMatrix) * objectNormal; vC = aCol; vS = uv; vF = aFace; vM = aMat.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`,
    fragmentShader: /* glsl */`
${LIGHT}
uniform float uGlow; uniform vec4 uAddr;
#ifdef MELT
uniform float uMelt;
#endif
#ifdef TINT
uniform vec3 uTint;
#endif
varying vec3 vP, vN, vC; varying vec2 vS; varying vec4 vF; varying vec3 vM;
float hash(float n) { return fract(sin(n * 91.345) * 47453.5453); }
void main() {
  vec3 a = texture2D(uBrush, vS * .21).rgb, b = texture2D(uBrush, vS * .83 + .37).rgb;
  float s = a.r * .62 + b.r * .38 - .5;
#ifdef MELT
  if (b.r * .5 + a.b * .5 < uMelt) discard;
#endif
  vec3 base = vC * (1. + s * .62);
#ifdef TINT
  base *= uTint;
#endif
  base = mix(base, base.gbr * .5 + base * .62, clamp((a.b - .5) * .9, 0., .22));   // a second pigment showing through
  base *= 1. + (b.g - .5) * .3;
  if (vM.x > 0.) {                                   // planks: each its own tone, a dark seam between
    float p = vF.y / vM.x, seam = abs(fract(p) - .5) * 2.;
    base *= .9 + .2 * hash(floor(p)); base *= 1. - .6 * smoothstep(.86, .95, seam + s * .12);
  }
  if (vF.z > 0.) {                                   // chipped, lighter edges
    float e = min(min(vF.x, vF.z - vF.x), min(vF.y, vF.w - vF.y));
    base = mix(base, base * 1.4 + .05, (1. - smoothstep(0., .014 + .04 * max(0., b.g - .3), e)) * .7);
  }
  vec3 N = normalize(vN); if (vM.z < 0. && dot(N, uSun) < 0.) { N = -N; base *= vec3(.95, .82, .8); }   // cloth: the sun comes through
  vec3 col = painted(base, vP, N, s);
  if (vM.y > 0.) { float g = vM.y < 1.5 ? uGlow : vM.y < 2.5 ? uAddr.x : vM.y < 3.5 ? uAddr.y : vM.y < 4.5 ? uAddr.z : uAddr.w; col = mix(col, vC * (1.15 + s * .5), g); }
  col += uKey * max(vM.z, 0.) * smoothstep(.55, .7, dot(reflect(-uSun, normalize(vN)), normalize(cameraPosition - vP)) + s * .3);
  gl_FragColor = vec4(haze(col, vP), 1.);
}` });
}

// The line: back faces pushed out along soft normals, thicker and thinner
// like a loaded pen, about the same width on screen at any distance.
export function inkMaterial(rig) {
  return new THREE.ShaderMaterial({
    uniforms: rig, side: THREE.BackSide,
    vertexShader: /* glsl */`
#include <skinning_pars_vertex>
attribute vec3 aSoft; attribute float aInk; uniform float uInk; varying vec3 vP;
void main() {
  vec3 objectNormal = aSoft;
  ${SKIN[0]}
  vec3 transformed = position;
  ${SKIN[1]}
  vec4 w = modelMatrix * vec4(transformed, 1.);
  float d = length(w.xyz - cameraPosition), pen = .75 + .5 * sin(position.x * 5. + position.y * 9.) * sin(position.z * 7. + position.y * 4.);
  w.xyz += normalize(mat3(modelMatrix) * objectNormal) * aInk * uInk * pen * clamp(.0035 + d * .0021, 0., .07);
  vP = w.xyz; gl_Position = projectionMatrix * viewMatrix * w;
}`,
    fragmentShader: /* glsl */`uniform vec3 uInkC, uFog; uniform float uFogFar; varying vec3 vP;
void main() { float d = length(vP - cameraPosition) / uFogFar; gl_FragColor = vec4(mix(uInkC, uFog, 1. - exp(-d * d * 1.6)), 1.); }` });
}

// --- geometry: parts go in one at a time, one painted mesh and one ink mesh come out ---
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _a = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1);
export const at = (x, y, z, rx = 0, ry = 0, rz = 0, order = 'YXZ') => new THREE.Matrix4().compose(_a.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz, order)), _s);

export class Build {
  constructor(seed = 1) { this.rand = mulberry32(seed); this.base = null; this.bone = 0; this.P = []; this.N = []; this.S = []; this.C = []; this.U = []; this.F = []; this.M = []; this.I = []; this.B = []; }
  // opt: plank (m), glow (1 lamp, 2..5 address), gloss (below 0: cloth), ink (pen width), lo/hi (shade at foot/top),
  // smooth, edge (chipped edges, boxes only), tint (spread between faces), paint(x,y,z,nx,ny,nz) -> [r,g,b] factor
  add(geo, mat, color, opt = {}) {
    const g = geo.index ? geo.toNonIndexed() : geo, p = g.attributes.position.array, n0 = g.attributes.normal?.array, n = p.length / 3;
    const { plank = 0, glow = 0, gloss = 0, ink = 1, lo = 0.72, hi = 1.1, smooth = false, edge = false, tint = 0.07, paint = null } = opt;
    const M = this.base ? _m.multiplyMatrices(this.base, mat) : mat, e = M.elements, col = typeof color === 'number' ? rgb(color) : color;
    g.computeBoundingBox(); const bb = g.boundingBox, ext = [bb.max.x - bb.min.x, bb.max.y - bb.min.y, bb.max.z - bb.min.z], min = [bb.min.x, bb.min.y, bb.min.z];
    const soft = new Map(), key = (i) => `${Math.round(p[i] * 500)},${Math.round(p[i + 1] * 500)},${Math.round(p[i + 2] * 500)}`, flat = new Float32Array(p.length);
    for (let i = 0; i < p.length; i += 9) {
      const ax = p[i + 3] - p[i], ay = p[i + 4] - p[i + 1], az = p[i + 5] - p[i + 2], bx = p[i + 6] - p[i], by = p[i + 7] - p[i + 1], bz = p[i + 8] - p[i + 2];
      let x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx; const l = Math.hypot(x, y, z) || 1; x /= l; y /= l; z /= l;
      for (let j = 0; j < 9; j += 3) { flat[i + j] = x; flat[i + j + 1] = y; flat[i + j + 2] = z; const k = key(i + j), q = soft.get(k); if (q) { q[0] += x; q[1] += y; q[2] += z; } else soft.set(k, [x, y, z]); }
    }
    let y0 = Infinity, y1 = -Infinity; const w = new Float32Array(p.length);
    for (let i = 0; i < p.length; i += 3) { const [x, y, z] = [p[i], p[i + 1], p[i + 2]]; w[i] = e[0] * x + e[4] * y + e[8] * z + e[12]; w[i + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; w[i + 2] = e[2] * x + e[6] * y + e[10] * z + e[14]; y0 = Math.min(y0, w[i + 1]); y1 = Math.max(y1, w[i + 1]); }
    const turn = (x, y, z, out) => { const a = e[0] * x + e[4] * y + e[8] * z, b = e[1] * x + e[5] * y + e[9] * z, c = e[2] * x + e[6] * y + e[10] * z, l = Math.hypot(a, b, c) || 1; out.push(a / l, b / l, c / l); };
    const du = this.rand() * 9, dv = this.rand() * 9; let f = 1;
    for (let v = 0; v < n; v++) {
      const i = v * 3; if (v % (edge ? 6 : 3) === 0) f = 1 + (this.rand() - 0.5) * 2 * tint;
      const fx = flat[i], fy = flat[i + 1], fz = flat[i + 2], ax = Math.abs(fx), ay = Math.abs(fy), az = Math.abs(fz);
      let [u, t] = ax > ay && ax > az ? [2, 1] : ay > az ? [2, 0] : [0, 1]; if (ext[t] > ext[u]) [u, t] = [t, u];   // strokes follow the long side
      const pu = p[i + u] - min[u], pv = p[i + t] - min[t];
      this.P.push(w[i], w[i + 1], w[i + 2]);
      if (smooth && n0) turn(n0[i], n0[i + 1], n0[i + 2], this.N); else turn(fx, fy, fz, this.N);
      const q = soft.get(key(i)); turn(q[0], q[1], q[2], this.S);
      const h = y1 > y0 ? (w[i + 1] - y0) / (y1 - y0) : 1, k = (lo + (hi - lo) * h) * f, c = paint ? paint(p[i], p[i + 1], p[i + 2], fx, fy, fz) : null;
      this.C.push(col[0] * k * (0.96 + 0.06 * h) * (c ? c[0] : 1), col[1] * k * (c ? c[1] : 1), col[2] * k * (1.08 - 0.08 * h) * (c ? c[2] : 1));
      this.U.push(pu + du, pv + dv); this.F.push(pu, pv, edge ? ext[u] : 0, edge ? ext[t] : 0);
      this.M.push(plank, glow, gloss, 0); this.I.push(ink); this.B.push(this.bone);
    }
    return this;
  }
  box(w, h, d, x, y, z, color, opt = {}) { return this.add(new THREE.BoxGeometry(w, h, d), at(x, y, z, opt.rx, opt.ry, opt.rz), color, { edge: true, ...opt }); }
  cyl(r1, r0, h, x, y, z, color, opt = {}) { return this.add(new THREE.CylinderGeometry(r1, r0, h, opt.seg ?? 8, 1, !!opt.open), at(x, y, z, opt.rx, opt.ry, opt.rz), color, opt); }
  ball(r, x, y, z, color, opt = {}) { const g = new THREE.IcosahedronGeometry(r, opt.detail ?? 1); g.scale(opt.sx ?? 1, opt.sy ?? 1, opt.sz ?? 1); return this.add(g, at(x, y, z, opt.rx, opt.ry, opt.rz), color, opt); }
  bar(a, b, r, color, opt = {}) { // round timber or rope from a to b
    const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), l = d.length(), q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
    return this.add(new THREE.CylinderGeometry(opt.r1 ?? r, r, l, opt.seg ?? 5), new THREE.Matrix4().compose(new THREE.Vector3((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2), q, new THREE.Vector3(1, 1, 1)), color, opt);
  }
  rope(a, b, sag, color, opt = {}) { const n = opt.n ?? 6, p = (t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t]; for (let i = 0; i < n; i++) this.bar(p(i / n), p((i + 1) / n), opt.r ?? 0.02, color, { ink: 0, seg: 4, ...opt }); return this; }
  // rings: lists of [x,y,z] of equal length, joined one to the next.
  loft(rings, color, opt = {}) {
    const v = [], quad = (a, b, c, d) => v.push(...a, ...b, ...c, ...a, ...c, ...d), m = rings[0].length, closed = opt.closed ?? true;
    for (let i = 0; i + 1 < rings.length; i++) for (let j = 0; j < (closed ? m : m - 1); j++) { const k = (j + 1) % m; quad(rings[i][j], rings[i][k], rings[i + 1][k], rings[i + 1][j]); }
    const cap = (r, flip) => { const c = [0, 1, 2].map((q) => r.reduce((s, p) => s + p[q], 0) / m); for (let j = 0; j < m; j++) { const k = (j + 1) % m; v.push(...(flip ? r[k] : r[j]), ...(flip ? r[j] : r[k]), ...c); } };
    if (opt.cap0) cap(rings[0], true); if (opt.cap1) cap(rings.at(-1), false);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(v), 3));
    return this.add(g, opt.at ?? at(0, 0, 0), color, opt);
  }
  // { paint, ink }: ink holds only the parts that carry a line.
  done(bones = false) {
    const f = (a, k) => new THREE.BufferAttribute(new Float32Array(a), k), g = new THREE.BufferGeometry();
    const set = (geo, name, a, k) => geo.setAttribute(name, f(a, k)), pick = (a, k) => { const o = []; for (let v = 0; v < this.I.length; v++) if (this.I[v] > 0) for (let j = 0; j < k; j++) o.push(a[v * k + j]); return o; };
    set(g, 'position', this.P, 3); set(g, 'normal', this.N, 3); set(g, 'aCol', this.C, 3); set(g, 'uv', this.U, 2); set(g, 'aFace', this.F, 4); set(g, 'aMat', this.M, 4);
    const ink = new THREE.BufferGeometry(); set(ink, 'position', pick(this.P, 3), 3); set(ink, 'aSoft', pick(this.S, 3), 3); set(ink, 'aInk', pick(this.I, 1), 1);
    if (bones) for (const [geo, b] of [[g, this.B], [ink, pick(this.B, 1)]]) { const si = new Uint16Array(b.length * 4), sw = new Float32Array(b.length * 4); b.forEach((v, i) => { si[i * 4] = v; sw[i * 4] = 1; }); geo.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); geo.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4)); }
    return { paint: g, ink, tris: this.P.length / 9 };
  }
}
export const ring = (n, f) => [...Array(n)].map((_, i) => f(i / n * TAU, i / n));
