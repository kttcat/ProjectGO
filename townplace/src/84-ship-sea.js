// 84-ship-sea: water, sky, hours of the day, drawn effects and the
// printed page. Waves are plain sines so the hull can ask for the same
// height the shader draws. Effects are ink drawings on twelve a second
// while the world runs at full rate; that gap is most of the look.
import * as THREE from 'three';
import { LIGHT, rgb } from './82-ship-paint.js';
import { BIG } from './81-ship-log.js';

// [direction, wavelength m, height m, speed]
const WAVES = [[0.3, 46, 0.3, 4.2], [1.25, 23, 0.15, 3.1], [-0.7, 13, 0.085, 2.4], [2.3, 7.3, 0.05, 1.9]];
const W = WAVES.map(([a, l, h, c]) => { const k = Math.PI * 2 / l; return [Math.sin(a) * k, Math.cos(a) * k, h, c * k]; });
export const seaAt = (x, z, t, calm = 1) => W.reduce((s, [kx, kz, h, w]) => s + h * Math.sin(kx * x + kz * z - w * t), 0) * calm;
const WAVE_GLSL = `vec3 wave(vec2 p, float t, float far) { vec3 s = vec3(0.); ${W.map(([kx, kz, h, w], i) => `{ float a = ${kx.toFixed(5)} * p.x + ${kz.toFixed(5)} * p.y - ${w.toFixed(5)} * t, h = ${h.toFixed(4)}${i > 1 ? ' * far' : ''}; s += vec3(h * sin(a), h * cos(a) * ${kx.toFixed(5)}, h * cos(a) * ${kz.toFixed(5)}); }`).join(' ')} return s; }`;

// --- the hours ---
// Each hour is a small paint box. Shadows never go grey: day shadows
// are violet, night shadows are blue with a green sea under them.
const HOURS = {
  day:   { uKey: [0xffe8c4, 1.16], uShade: [0x6a78bb, 0.74], uSky: [0x63b4d2, 0.3], uRim: [0xffe0a8, 0.34], uFog: [0xa8d3d6, 1], top: 0x2f83b8, mid: 0x74bdd1, low: 0xf1e3bd, deep: 0x0f5f7c, lit: 0x35a5a6, spark: 0xfff3cf, sun: 0xfff1c4, glow: 0.12, dots: 0.55, lamp: 0, dir: [0.5, 0.6, 0.48], star: 0 },
  dusk:  { uKey: [0xffa765, 1.18], uShade: [0x6d4a94, 0.76], uSky: [0xb0618c, 0.3], uRim: [0xff8a5c, 0.62], uFog: [0xe09a84, 1], top: 0x3b3f86, mid: 0xc2608a, low: 0xffb765, deep: 0x2f3f74, lit: 0xb7617c, spark: 0xffd58c, sun: 0xffd27c, glow: 0.75, dots: 0.8, lamp: 0.55, dir: [-0.86, 0.2, 0.34], star: 0.12 },
  night: { uKey: [0x7f9ce0, 0.34], uShade: [0x2b3674, 0.46], uSky: [0x1f5a7c, 0.22], uRim: [0x7fc4f0, 0.42], uFog: [0x1b2c5a, 1], top: 0x0b1236, mid: 0x182a5c, low: 0x2f5778, deep: 0x0a1f3e, lit: 0x1d5468, spark: 0xbfe4f2, sun: 0xf3ead0, glow: 1, dots: 1, lamp: 1, dir: [-0.62, 0.36, -0.5], star: 1 },
  dawn:  { uKey: [0xffd3b0, 1.05], uShade: [0x7476b4, 0.76], uSky: [0x8fa6cc, 0.34], uRim: [0xffc0a0, 0.5], uFog: [0xd9c3cb, 1], top: 0x5b86b8, mid: 0xb9b4cf, low: 0xffcfa2, deep: 0x356a88, lit: 0x8fb4b8, spark: 0xffe9c9, sun: 0xffe2b0, glow: 0.45, dots: 0.6, lamp: 0.3, dir: [0.8, 0.22, 0.4], star: 0.1 },
};
const _v = new THREE.Vector3();
export class Hours {
  constructor(rig) { this.rig = rig; this.now = 'day'; this.u = { uTop: { value: new THREE.Color() }, uMid: { value: new THREE.Color() }, uLow: { value: new THREE.Color() }, uDeep: { value: new THREE.Color() }, uLit: { value: new THREE.Color() }, uSpark: { value: new THREE.Color() }, uSunC: { value: new THREE.Color() }, uStar: { value: 0 }, uMoon: { value: 0 } }; this.lamp = 0; this.dots = 0.5; this.cur = null; this.to('day', 1); }
  // k = 1 jumps there, small k walks there.
  to(name, k) {
    const H = HOURS[name], list = {}; this.now = name;
    for (const u of ['uKey', 'uShade', 'uSky', 'uRim', 'uFog']) list[u] = rgb(H[u][0]).map((v) => v * H[u][1]);
    for (const [u, c] of [['uTop', 'top'], ['uMid', 'mid'], ['uLow', 'low'], ['uDeep', 'deep'], ['uLit', 'lit'], ['uSpark', 'spark'], ['uSunC', 'sun']]) list[u] = rgb(H[c]);
    const flat = { glow: H.glow, dots: H.dots, lamp: H.lamp, star: H.star, moon: name === 'night' ? 1 : 0 };
    if (!this.cur) this.cur = { c: structuredClone(list), f: { ...flat }, d: new THREE.Vector3(...H.dir).normalize() };
    const { c, f, d } = this.cur;
    for (const u in list) for (let i = 0; i < 3; i++) c[u][i] += (list[u][i] - c[u][i]) * k;
    for (const n in flat) f[n] += (flat[n] - f[n]) * k;
    d.lerp(_v.set(...H.dir).normalize(), k).normalize();
    for (const u in list) (this.rig[u] ?? this.u[u]).value.setRGB(...c[u]);
    this.rig.uGlow.value = f.glow; this.rig.uSun.value.copy(d); this.u.uStar.value = f.star; this.u.uMoon.value = f.moon; this.lamp = f.lamp; this.dots = f.dots;
  }
}

// --- sky: three bands of wet paint, clouds dragged across with a dry brush ---
export function createSky(rig, hours) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(600, 32, 20), new THREE.ShaderMaterial({
    uniforms: { ...rig, ...hours.u }, side: THREE.BackSide, depthWrite: false,
    vertexShader: 'varying vec3 vD; void main() { vD = position; vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.); gl_Position = p.xyww; }',
    fragmentShader: /* glsl */`
uniform sampler2D uBrush; uniform vec3 uTop, uMid, uLow, uSunC, uSun, uKey, uFog, uShade; uniform float uStar, uMoon, uPx, uDots, uBeat; varying vec3 vD;
vec2 gu; float turn;                                      // whole repeats round the horizon, so the paint has no seam
vec3 tx(float n, float v) { return texture2DGradEXT(uBrush, vec2(turn * n, v), vec2(gu.x * n, dFdx(v)), vec2(gu.y * n, dFdy(v))).rgb; }
float h2(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
void main() {
  vec3 d = normalize(vD); float az = atan(d.x, d.z), y = d.y; turn = az / 6.2831853; float alt = fract(turn);
  gu = vec2(abs(dFdx(turn)) < abs(dFdx(alt)) ? dFdx(turn) : dFdx(alt), abs(dFdy(turn)) < abs(dFdy(alt)) ? dFdy(turn) : dFdy(alt));
  vec3 a = tx(6., y * 1.5), b = tx(14., y * 4. + .3);
  float s = a.r * .6 + b.r * .4 - .5, q = y + s * .16;
  vec3 c = mix(uLow, uMid, smoothstep(.0, .2, q)); c = mix(c, uTop, smoothstep(.16, .62, q)); c *= 1. + s * .22;
  // clouds: long flat bellies, lit on the side of the sun
  float cy = y * 5.2 + .25 * sin(az * 2. + .6), bank = tx(2., cy * .1 + .13).b, rag = tx(5., cy * .42).r;
  float band = smoothstep(.02, .1, y) * smoothstep(.62, .25, y), cl = smoothstep(.5, .56, bank * .72 + rag * .34 + band * .1 - .06) * band;
  float up = tx(2., cy * .1 + .152).b * .72 + tx(5., cy * .42 + .092).r * .34;
  vec3 lit = mix(mix(uLow, vec3(1.), .35) * (.45 + .55 * uKey), uMid * .8 + uShade * .25, smoothstep(.5, .66, up + band * .1 - .06));
  c = mix(c, lit * (1. + s * .3), cl * .86);
  // sun or moon: a disc, a ring of dabs, printed dots falling off around it
  float g = dot(d, uSun), r = acos(clamp(g, -1., 1.)) + s * .012;
  c += uSunC * .34 * smoothstep(.75, .0, r) * (1. - .45 * uMoon);
  vec2 dp = mat2(.7071, -.7071, .7071, .7071) * gl_FragCoord.xy / (uPx * 7.); float dot_ = length(fract(dp) - .5);
  c = mix(c, uSunC, smoothstep(.06, -.06, dot_ - .42 * smoothstep(.34, .07, r)) * .5 * uDots * (1. - cl));
  c = mix(c, uSunC, smoothstep(.062, .056, r));
  vec3 side = normalize(cross(uSun, vec3(0., 1., 0.))); float bite = length(vec2(dot(d, side) - .022, g < 0. ? 9. : d.y - uSun.y - .012));
  c = mix(c, uSunC * .72 * vec3(.8, .9, 1.1), uMoon * smoothstep(.062, .056, r) * smoothstep(.05, .056, bite + s * .01));
  // stars: crosses of two strokes, a few blink on the beat
  vec2 sp = vec2(turn * 163., y * 34.), id = floor(sp), f = fract(sp) - .5; float n = h2(id), on = step(.93, n) * step(.06, y) * (1. - cl);
  float tw = h2(id + floor(uBeat * .25)) > .18 ? 1. : .35, arm = .1 + .3 * fract(n * 77.);
  float cross_ = max(smoothstep(.05, .0, abs(f.x)) * step(abs(f.y), arm), smoothstep(.05, .0, abs(f.y)) * step(abs(f.x), arm * .7));
  c += uStar * on * tw * cross_ * vec3(.95, .95, .8);
  c = mix(c, uFog, smoothstep(.05, -.02, y));
  gl_FragColor = vec4(c, 1.);
}` }));
  m.frustumCulled = false; m.renderOrder = 5; return m;
}

// --- sea ---
export function createSea(rig, hours, near) {
  const R = near ? 72 : 46, A = near ? 120 : 84, pos = [], idx = [];
  for (let i = 0; i <= R; i++) { const r = i === 0 ? 0 : 1.2 * Math.exp(i / R * Math.log(560 / 1.2)); for (let j = 0; j < A; j++) { const a = (j + (i % 2) * 0.5) / A * Math.PI * 2; pos.push(Math.sin(a) * r, 0, Math.cos(a) * r); } }
  for (let i = 0; i < R; i++) for (let j = 0; j < A; j++) { const k = (j + 1) % A, a = i * A + j, b = i * A + k, c = a + A, d = b + A; idx.push(a, c, b, b, c, d); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3)); g.setIndex(idx);
  const u = { ...rig, ...hours.u, uT: { value: 0 }, uCalm: { value: 1 }, uShip: { value: new THREE.Vector4() }, uWet: { value: new THREE.Vector4(1, 0, 0, 0) }, uShoreP: { value: [0, 1, 2, 3].map(() => new THREE.Vector4(0, 5, 0, 0)) }, uShoreC: { value: [0, 1, 2, 3].map(() => new THREE.Color()) }, uLevel: { value: 0 }, uFlow: { value: 0 } };
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: u,
    vertexShader: /* glsl */`
uniform float uT, uCalm, uLevel; varying vec3 vP, vN; ${WAVE_GLSL}
void main() { vec4 w = modelMatrix * vec4(position, 1.); float d = length(position.xz), far = smoothstep(150., 30., d); vec3 s = wave(w.xz, uT, far) * uCalm * mix(.35, 1., smoothstep(420., 120., d)); w.y = uLevel + s.x; vP = w.xyz; vN = normalize(vec3(-s.y, 1., -s.z)); gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */`
${LIGHT}
uniform vec3 uDeep, uLit, uSpark, uLow, uMid, uSunC; uniform float uT, uBeat, uMoon; uniform vec4 uShip, uWet, uShoreP[4]; uniform vec3 uShoreC[4]; varying vec3 vP, vN;
// a light standing on the water: broken vertical dabs towards the eye
float column(vec3 L, float wide, float s, float w) { vec2 e = vP.xz - cameraPosition.xz, l = L.xz - cameraPosition.xz; float k = length(e), m = length(l); float off = abs(e.x * l.y - e.y * l.x) / (m * k); float body = smoothstep(wide * (1. + w * 2.), 0., off + abs(s) * wide * .6); return step(0., dot(e, l)) * body * smoothstep(m * 1.02, m * .9, k); }
void main() {
  vec3 V = cameraPosition - vP; float dist = length(V); V /= dist;
  float soft = smoothstep(260., 20., dist);
  vec2 p = vP.xz; vec2 wp = mix(p, p.yx, uFlow) + vec2(       // strokes lie across the view
    sin(p.y * .31 + uT * .4), cos(p.x * .27 - uT * .33)) * .5;
  vec3 a = texture2D(uBrush, wp * vec2(.045, .09) + vec2(uT * .006, 0.)).rgb, b = texture2D(uBrush, wp * vec2(.13, .27) - vec2(0., uT * .011)).rgb, c3 = texture2D(uBrush, p * vec2(.011, .02)).rgb;
  float s = a.r * .55 + b.r * .45 - .5;
  vec3 N = normalize(vN + vec3((b.r - .5) * .5, 0., (a.r - .5) * .6) * (.35 + .65 * soft));
  float fres = pow(1. - max(0., dot(N, V)), 3.), t = smoothstep(.35, .6, .42 + s * .8 + (N.x * uSun.x + N.z * uSun.z) * 1.5 + (c3.b - .5) * .5);
  vec3 col = mix(uDeep, uLit, t); col *= 1. + s * .35;
  col = mix(col, mix(uLow, uMid, .55), fres * .5 * (.6 + s));
  float ridge = smoothstep(.035, .0, abs(s + .03)) * soft * .35; col = mix(col, uDeep * .55, ridge);       // brush ridges
  // sun or moon path
  float glit = column(cameraPosition + uSun * 900., .3, s, .6) * smoothstep(.02, .2, b.r + a.g * .35 - .58 + fres * .1); col = mix(col, uSpark, clamp(glit * .8, 0., .85) * (1. - .25 * uMoon));
  for (int i = 0; i < 4; i++) {
    float e = uLampP[i].w > 0. ? column(uLampP[i].xyz, .045, s, .8) : 0.; vec3 dl = uLampP[i].xyz - vP; float ll = length(dl);
    col += uLampC[i] * (.5 * e * smoothstep(.36, .5, b.r + .1 * s) + .34 * pow(max(0., 1. - ll / (uLampP[i].w * 1.3)), 2.) * (.5 + step(.03, s)));
    if (uShoreP[i].w > .01) col += uShoreC[i] * uShoreP[i].w * column(uShoreP[i].xyz, .03, s, .9) * smoothstep(.4, .54, b.r) * .95;
  }
  // foam: crests, the hull's collar and two lines astern
  float sh = sin(uShip.z), ch = cos(uShip.z); vec2 q = (p - uShip.xy) / ${BIG.toFixed(2)}, l = vec2(q.x * ch - q.y * sh, q.x * sh + q.y * ch); // in the small boat's metres (83)
  // half her width where the sea cuts her, well inside the rail and short of the bow (fitted to beam, keel and rake in 81, within 5 cm)
  float half_ = l.y > 0. ? 1.96 * sqrt(max(0., 1. - pow(l.y / 5.6, 2.9))) : 1.96 - 1.08 * pow(min(1., -l.y / 7.8), 3.);
  float collar = (l.y > -8.1 && l.y < 6.) ? abs(abs(l.x) - half_ - .1) : 9., foam = smoothstep(.34 + .5 * uShip.w, .0, collar + s * .7);
  float aft = -l.y - 6.5; if (aft > 0. && uShip.w > .01) { float arm = abs(abs(l.x) - 1.3 - aft * .24), fade = smoothstep(46., 2., aft) * uShip.w; foam = max(foam, fade * smoothstep(.55 + aft * .045, 0., arm + s * 1.1)); foam = max(foam, fade * smoothstep(.47, .58, b.r + .1 * a.g) * smoothstep(1.8 + aft * .12, .4, abs(l.x))); }
  foam = max(foam, smoothstep(.33, .42, vP.y - uLevelY() + s * .5) * soft * .8);
  col = mix(col, mix(uSpark, uLit, .22) * (.72 + .4 * uKey.r), clamp(foam, 0., 1.) * .9);
  gl_FragColor = vec4(haze(col, vP), 1.);
}`.replace('uLevelY()', 'uLevel').replace('uniform float uT, uBeat, uMoon;', 'uniform float uT, uBeat, uMoon, uLevel, uFlow;') }));
  m.frustumCulled = false; m.renderOrder = 3; return m; // after the ship and shore, so hidden water costs nothing
}

// --- drawn effects: one pool, one call ---
// kind 0 splash, 1 smoke, 2 ring on the water, 3 star burst, 4 drop, 5 flame, 6 gull
const MAX = 72;
export class Effects {
  constructor(rig) {
    const q = new THREE.PlaneGeometry(1, 1), g = new THREE.InstancedBufferGeometry(); g.index = q.index; g.setAttribute('position', q.attributes.position); g.setAttribute('uv', q.attributes.uv);
    this.a = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4); this.b = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4); this.c = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3);
    for (const [n, v] of [['iA', this.a], ['iB', this.b], ['iC', this.c]]) { v.setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, v); }
    this.list = []; this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: rig, transparent: true, depthWrite: false,
      vertexShader: /* glsl */`
attribute vec4 iA, iB; attribute vec3 iC; varying vec2 vU; flat varying vec4 vB; varying vec3 vC, vP;
void main() { vU = uv * 2. - 1.; vB = iB; vC = iC; vec3 c = iA.xyz, p; vec3 r = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), u = iB.x == 1. || iB.x > 2.5 ? vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]) : vec3(0., 1., 0.);
  p = iB.x > 1.5 && iB.x < 2.5 ? c + vec3(position.x, 0., position.y) * iA.w : c + (r * position.x + u * position.y) * iA.w; vP = p; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }`,
      fragmentShader: /* glsl */`
uniform sampler2D uBrush; uniform vec3 uInkC, uFog, uKey, uShade; uniform float uFogFar; varying vec2 vU; flat varying vec4 vB; varying vec3 vC, vP; // flat: the seed feeds a hash, it must not be interpolated
float h(float n) { return fract(sin(n * 127.1) * 43758.5); }
float blob(vec2 p, vec2 c, float r) { return length(p - c) - r; }
void main() {
  float k = vB.x, t = vB.y, sd = vB.z, d = 9., line = .07; vec2 p = vU; float w = texture2D(uBrush, p * .3 + sd).r - .5; p += w * .12;
  if (k < .5) { float open = sqrt(t) * .8; for (int i = 0; i < 7; i++) { float f = float(i) / 6. * 2. - 1., lift = (1. - f * f * .55) * (.5 + .5 * h(sd + float(i))); vec2 c = vec2(f * (.18 + open * .7), -.85 + lift * 4.6 * t * (1.15 - t)); d = min(d, blob(p, c, .2 * (1. - t) + .03)); } d = min(d, blob(p * vec2(.55, 1.6), vec2(0., -1.42), .3 * (1. - t) + .12)); }
  else if (k < 1.5) { for (int i = 0; i < 4; i++) { float a = h(sd + float(i)) * 6.28 + t; d = min(d, blob(p, vec2(cos(a), sin(a)) * (.2 + .34 * t), .3 * (1. - t * t) + .04)); } d = max(d, -(blob(p, vec2(.25, -.1), .62 * smoothstep(.45, 1., t)))); }
  else if (k < 2.5) { float r = .2 + .7 * t; d = abs(length(p) - r) - .07 * (1. - t); d = max(d, .35 * (sin(atan(p.y, p.x) * 3. + sd * 9.) - .75 + t)); line = .03; }
  else if (k < 3.5) { float a = atan(p.y, p.x), r = length(p), n = .34 + .5 * pow(abs(cos(a * 4. + sd)), 3.) * (.6 + .4 * sin(a * 3. + sd)); d = r - n * smoothstep(0., .25, t) * (1. - t * t * .7); d = max(d, smoothstep(.45, 1., t) * .9 - r); }
  else if (k < 4.5) { d = blob(p * vec2(1.5, 1. - .25 * p.y), vec2(0.), .42); line = .16; }
  else if (k < 5.5) { float y = (p.y + 1.) * .5, lick = sin(y * 7. - t * 18.85 + sd) * .16 * y; d = abs(p.x - lick) - .5 * (1. - y) * sqrt(max(y, 0.)) * 1.7; d = max(d, -y); line = .05; }
  else { float f = sin(t * 6.283) * .5; d = abs(p.y - abs(p.x) * f + .1 * f) - .09 * (1. - abs(p.x)); d = max(d, abs(p.x) - .95); d = min(d, blob(p * vec2(.6, 1.), vec2(0.), .1)); line = .05; }
  float aa = fwidth(d) + .005; if (d > line) discard;
  float ink = smoothstep(-aa, aa, d); vec3 body = vC * (1. + w * .7); if (k > 4.5 && k < 5.5) body = mix(vec3(1., .86, .42), vC, smoothstep(-.3, -.04, d)); else body *= mix(mix(uShade * 1.15 + .12, vec3(.82, .9, .95) * (uKey * .7 + .25), step(1.5, abs(k - 1.) + .6)), min(vec3(1.05), uKey + .1), step(-.1, p.y * .6 + p.x * -.4 + w));
  body = mix(body, uInkC, ink * step(k, 4.9)); float f = length(vP - cameraPosition) / uFogFar; gl_FragColor = vec4(mix(body, uFog, 1. - exp(-f * f * 1.6)), vB.w * smoothstep(line, line - aa, d));
}` })); this.mesh.frustumCulled = false; this.mesh.renderOrder = 8; this.mesh.geometry.instanceCount = 0;
  }
  // life < 0 loops for ever on that period
  put(kind, x, y, z, size, life, color, { v = [0, 0, 0], grow = 0, g = 0, alpha = 1, wait = 0 } = {}) { if (this.list.length >= MAX) this.list.shift(); const e = { kind, x, y, z, size, life: Math.abs(life), loop: life < 0, t: -wait, c: rgb(color), v: [...v], grow, g, alpha, seed: Math.random() * 50 }; this.list.push(e); return e; }
  splash(x, y, z, size = 1.4) { this.put(0, x, y + size * 0.42, z, size, 0.66, 0xe8f6f2); this.put(2, x, y + 0.04, z, size * 1.7, 0.9, 0xe8f6f2); for (let i = 0; i < 5; i++) { const a = Math.random() * 6.28; this.put(4, x, y + 0.2, z, 0.12 * size, 0.6, 0xe8f6f2, { v: [Math.cos(a) * size * 0.9, size * (1.6 + Math.random()), Math.sin(a) * size * 0.9], g: 6 }); } }
  drop(e) { const i = this.list.indexOf(e); if (i >= 0) this.list.splice(i, 1); }
  update(dt) {
    let n = 0; const A = this.a.array, B = this.b.array, C = this.c.array;
    this.list = this.list.filter((e) => { e.t += dt; if (e.t > e.life && !e.loop) return false; if (e.t < 0) return true; e.v[1] -= e.g * dt; e.x += e.v[0] * dt; e.y += e.v[1] * dt; e.z += e.v[2] * dt; e.size += e.grow * dt;
      const t = Math.floor((e.loop ? e.t % e.life : e.t) * 12) / 12 / e.life; A.set([e.x, e.y, e.z, e.size], n * 4); B.set([e.kind, Math.min(1, t), e.seed + (e.loop ? Math.floor(e.t * 12) * 0.37 * (e.kind === 5 ? 0 : 1) : 0), e.alpha], n * 4); C.set(e.c, n * 3); n++; return true; });
    this.mesh.geometry.instanceCount = n; this.a.needsUpdate = this.b.needsUpdate = this.c.needsUpdate = true;
  }
}

// --- the page: panel border, misprinted plates, paper, one brush wipe ---
export class Page {
  constructor(renderer, rig, samples) {
    this.r = renderer; this.t = new THREE.WebGLRenderTarget(4, 4, { samples, depthBuffer: true });
    this.u = { tD: { value: this.t.texture }, uBrush: rig.uBrush, uRes: { value: new THREE.Vector2(1, 1) }, uPx: rig.uPx, uMis: { value: 0 }, uTired: { value: 0 }, uWipe: { value: 0 }, uWipeC: { value: new THREE.Color(0x0f1426) }, uFrame: { value: new THREE.Vector4(8, 8, 8, 8) }, uBeat: rig.uBeat, uFlash: { value: 0 }, uInkC: rig.uInkC };
    const m = new THREE.ShaderMaterial({ uniforms: this.u, depthTest: false, depthWrite: false, vertexShader: 'varying vec2 vU; void main() { vU = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }',
      fragmentShader: /* glsl */`
uniform sampler2D tD, uBrush; uniform vec2 uRes; uniform vec4 uFrame; uniform float uPx, uMis, uTired, uWipe, uBeat, uFlash; uniform vec3 uWipeC, uInkC; varying vec2 vU;
void main() {
  vec2 px = gl_FragCoord.xy, o = vec2(.8, -.6) * uMis * uPx / uRes; vec2 m = vU - .5;
  vec3 c = vec3(texture2D(tD, vU + o).r, texture2D(tD, vU).g, texture2D(tD, vU - o * vec2(1., .5)).b);
  vec3 paper = texture2D(uBrush, px / uPx / 520.).rgb; float l = dot(c, vec3(.3, .59, .11));
  // tired eyes: the printer runs low on ink, dots come up in the shadows
  vec2 dp = mat2(.8660, -.5, .5, .8660) * px / (uPx * 4.5); float dt = length(fract(dp) - .5), rad = .62 * clamp(.62 - l, 0., .6);
  c = mix(c, mix(c * .45, vec3(l) * vec3(.35, .42, .72), .5), uTired * smoothstep(rad + .09, rad - .09, dt) * .75);
  c = mix(c, vec3(l) * vec3(.9, .96, 1.08), uTired * .3);
  c *= 1. + (paper.g - .5) * .09; c *= 1. - dot(m, m) * .42;
  c += uFlash;
  // wipe: one loaded stroke after another, left to right
  float lane = floor(vU.y * 7. + (paper.r - .5) * .25), st = fract(sin(lane * 12.9) * 43758.5), head = uWipe * 1.75 - st * .45 - .1, body = head - vU.x + (texture2D(uBrush, vec2(px.x / uPx / 900., vU.y * 2.1)).r - .5) * .34; float cov = smoothstep(0., .02, body);
  c = mix(c, uWipeC * (1. + (texture2D(uBrush, vec2(px.x / uPx / 1400., vU.y * 1.6)).r - .5) * .9), cov);
  // gutter and hand-ruled border
  vec2 e0 = px / uPx - uFrame.xy, e1 = (uRes - px) / uPx - uFrame.zw; float wob = (texture2D(uBrush, px / uPx / 700.).r - .5) * 2.2, e = min(min(e0.x, e0.y), min(e1.x, e1.y)) + wob;
  c = mix(uInkC, c, smoothstep(2.6, 3.3, e)); c = mix(vec3(.945, .898, .792) * (1. + (paper.g - .5) * .12), c, smoothstep(-.4, .4, e));
  gl_FragColor = vec4(c, 1.);
}` }); this.cam = new THREE.Camera(); this.scene = new THREE.Scene(); const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)); const mesh = new THREE.Mesh(q, m); mesh.frustumCulled = false; this.scene.add(mesh);
  }
  size(w, h) { this.t.setSize(w, h); this.u.uRes.value.set(w, h); }
  draw(scene, camera) { this.r.setRenderTarget(this.t); this.r.render(scene, camera); this.calls = this.r.info.render.calls; this.tris = this.r.info.render.triangles; this.r.setRenderTarget(null); this.r.render(this.scene, this.cam); this.calls += this.r.info.render.calls; }
}
