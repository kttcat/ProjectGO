// Desktop finishing pass for the ten-tile street: contact shading,
// light bleed and grade. One HDR scene buffer (MSAA x4, depth kept),
// a half-resolution obscurance pass with one depth-aware blur, a
// quarter-resolution bright buffer whose mip chain does the blur, and
// a single composite that also does tone mapping and output encoding.
// Two more things ride in channels those passes left empty, so they cost
// no draw: contact shadows (a short walk from each pixel towards the sun,
// for what is too small or too close for a shadow map) in the obscurance
// alpha, and sunlit air between the towers (the eye ray walked through the
// static sun map) in the bright buffer's alpha.
// Phones, the lite profiles and throttle level 2 render straight to the
// canvas. ?fx=0 turns it off, ?finish=0 only the contact shadows and the air.
import * as THREE from 'three';
import { renderer, liteLevel, isMobile, params, getSunDir } from './engine.js';
import { lookUniforms } from './tile-look.js';
import { FINISH_ON } from './surfaces.js';
import { MANHUA, INK, INK_LINES } from './ink.js';

const WANT = params.get('fx') !== '0' && !liteLevel, FORCE = params.get('fx') === '1'; // 1 = keep it on when the frame-rate guard would drop it
const VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const DEPTH = `
uniform sampler2D tDepth; uniform vec4 uProj; uniform vec2 uClip;
float linZ(float d){ return uClip.x * uClip.y / (uClip.y - d * (uClip.y - uClip.x)); }
float zAt(vec2 uv){ return linZ(texture2D(tDepth, uv).x); }
vec3 posAt(vec2 uv){ float z = zAt(uv); return vec3((uv * 2.0 - 1.0) * uProj.xy * z, -z); }
vec2 packZ(float z){ float v = clamp(z / 400.0, 0.0, 1.0) * 255.0; float h = floor(v); return vec2(h / 255.0, v - h); }
float unpackZ(vec2 p){ return (p.x * 255.0 + p.y) / 255.0 * 400.0; }`;
let P = null;
const size = new THREE.Vector2();

function pass(uniforms, fragmentShader, extra = {}) {
  return new THREE.ShaderMaterial({ uniforms, vertexShader: VERT, fragmentShader, depthTest: false, depthWrite: false, toneMapped: false, ...extra });
}
function make() {
  const shared = { tDepth: { value: null }, uProj: { value: new THREE.Vector4() }, uClip: { value: new THREE.Vector2() }, uPx: { value: new THREE.Vector2() }, uSun: { value: new THREE.Vector4() } };
  const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 });
  rt.depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType);
  const small = (o = {}) => new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false, ...o });
  const ao = small(), aoB = small(), glow = small({ type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  shared.tDepth.value = rt.depthTexture;
  // Obscurance: 11 taps on a spiral, normal from the nearer depth neighbours.
  const mAo = pass(shared, `varying vec2 vUv; uniform vec2 uPx; uniform vec4 uSun; ${DEPTH}
  // Walk from the surface towards the sun in the depth buffer: 0 = something stands right there.
  float contact(vec3 p, vec3 n, float z, float a){
    float nl = dot(n, uSun.xyz), L = 0.28 + z * 0.022, hit = 0.0; if (uSun.w < 0.02 || z > 70.0 || nl < 0.04) return 1.0;
    vec3 q = p + n * (0.012 + z * 0.0022);
    for (int i = 0; i < 9; i++) { float t = (float(i) + a) / 9.0; vec3 s = q + uSun.xyz * L * t * t; vec2 u = s.xy / (uProj.xy * -s.z) * 0.5 + 0.5; if (u.x < 0.0 || u.y < 0.0 || u.x > 1.0 || u.y > 1.0) break;
      float in1 = -s.z - zAt(u); if (in1 > 0.008 + z * 0.0016 && in1 < 0.22 + z * 0.012) { hit = 1.0 - t * t * 0.7; break; } }
    return 1.0 - hit * uSun.w * (1.0 - smoothstep(40.0, 70.0, z));
  }
  void main(){
    float z = zAt(vUv); if (z > 190.0) { gl_FragColor = vec4(1.0, packZ(z), 1.0); return; }
    vec3 p = posAt(vUv), r = posAt(vUv + vec2(uPx.x, 0.0)) - p, l = p - posAt(vUv - vec2(uPx.x, 0.0)), t = posAt(vUv + vec2(0.0, uPx.y)) - p, b = p - posAt(vUv - vec2(0.0, uPx.y));
    vec3 n = normalize(cross(abs(r.z) < abs(l.z) ? r : l, abs(t.z) < abs(b.z) ? t : b));
    float a = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.2831853, R = 1.5 + z * 0.018, s = 0.0;
    vec2 k = R / (uProj.xy * z) * 0.5;
    for (int i = 0; i < 11; i++) {
      float q = (float(i) + 0.5) / 11.0, w = a + float(i) * 2.399963; vec3 v = posAt(vUv + vec2(cos(w), sin(w)) * k * q * q * 1.1 + 0.0) - p;
      float vv = dot(v, v); s += max(0.0, dot(v, n) - 0.025 - z * 0.0016) / (vv + 0.06) * smoothstep(R * R, R * R * 0.25, vv) * (0.5 + 0.5 * R);
    }
    gl_FragColor = vec4(clamp(1.0 - s * 0.20, 0.0, 1.0), packZ(z), contact(p, n, z, fract(a * 0.15915494 + 0.5)));
  }`);
  const mBlur = pass({ ...shared, tAo: { value: ao.texture } }, `varying vec2 vUv; uniform vec2 uPx; uniform sampler2D tAo; ${DEPTH}
  void main(){ vec4 c = texture2D(tAo, vUv); float z = unpackZ(c.yz), w = 0.0; vec2 s = vec2(0.0);
    for (int y = -2; y <= 1; y++) for (int x = -2; x <= 1; x++) { vec4 t = texture2D(tAo, vUv + (vec2(float(x), float(y)) + 0.5) * uPx); float k = exp(-abs(unpackZ(t.yz) - z) * (6.0 / (0.4 + z * 0.05))); s += t.xw * k; w += k; }
    s = w > 0.01 ? s / w : c.xw; gl_FragColor = vec4(s.x, c.yz, s.y); }`);
  const mBright = pass({ ...shared, tSrc: { value: rt.texture }, uFar: lookUniforms.uFar, uFarM: lookUniforms.uFarM, uFarC: lookUniforms.uFarC, uView: { value: new THREE.Matrix4() } }, `varying vec2 vUv; uniform sampler2D tSrc; uniform vec2 uPx; uniform vec4 uSun, uFarC; uniform highp sampler2D uFar; uniform mat4 uFarM, uView; ${DEPTH}
  // How much of the air in front of this pixel the sun reaches, thinner with height.
  float air(){
    if (uFarC.w < 0.5 || uSun.w < 0.02) return 0.0;
    float z = min(zAt(vUv), 240.0); vec3 d = vec3((vUv * 2.0 - 1.0) * uProj.xy, -1.0), a = (uView * vec4(0.0, 0.0, 0.0, 1.0)).xyz, b = (uView * vec4(d * z, 1.0)).xyz; float L = length(b - a), s = 0.0;
    float j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))); ivec2 sz = textureSize(uFar, 0);
    for (int i = 0; i < 12; i++) { vec3 p = mix(a, b, (float(i) + j) / 12.0), c = (uFarM * vec4(p, 1.0)).xyz * 0.5 + 0.5; vec2 e = min(c.xy, 1.0 - c.xy);
      s += (min(e.x, e.y) < 0.002 ? 1.0 : step(c.z - 0.0004, texelFetch(uFar, ivec2(c.xy * vec2(sz)), 0).r)) * exp(-max(p.y - a.y, 0.0) / 90.0); }
    float g = dot(normalize(d), uSun.xyz), hg = 0.64 / pow(1.36 - 1.2 * g, 1.5); // forward scattering, g = 0.6
    return s / 12.0 * (1.0 - exp(-L / 420.0)) * hg * uSun.w;
  }
  void main(){ vec3 c = vec3(0.0); for (int i = 0; i < 4; i++) { vec3 s = min(texture2D(tSrc, vUv + (vec2(float(i & 1), float(i >> 1)) * 2.0 - 1.0) * uPx).rgb, vec3(12.0)); float l = max(s.r, max(s.g, s.b)); c += s * smoothstep(0.75, 2.2, l); }
    gl_FragColor = vec4(c * 0.25, air()); }`);
  const mOut = pass({ tSrc: { value: rt.texture }, tAo: { value: aoB.texture }, tGlow: { value: glow.texture }, uNight: lookUniforms.uNight, uFull: { value: new THREE.Vector2() }, ...shared }, `varying vec2 vUv;
  uniform sampler2D tSrc, tAo, tGlow; uniform vec2 uPx, uFull; uniform float uNight; uniform vec4 uSun; ${DEPTH}${MANHUA ? INK_LINES : ''}
  vec3 glowAt(float lod){ vec2 o = exp2(lod) * 2.0 * uPx * 0.75; return 0.25 * (textureLod(tGlow, vUv + o, lod).rgb + textureLod(tGlow, vUv - o, lod).rgb + textureLod(tGlow, vUv + vec2(o.x, -o.y), lod).rgb + textureLod(tGlow, vUv + vec2(-o.x, o.y), lod).rgb); }
  float lum(vec3 c){ return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
  void main(){
    float z = zAt(vUv); vec3 c = texture2D(tSrc, vUv).rgb;
    // depth-aware upsample of the half-resolution obscurance
    vec2 hp = vUv / uPx - 0.5, f = fract(hp), b = (floor(hp) + 0.5) * uPx, s = vec2(0.0); float w = 0.0;
    for (int i = 0; i < 4; i++) { vec2 o = vec2(float(i & 1), float(i >> 1)); vec4 t = texture2D(tAo, b + o * uPx); vec2 g = mix(1.0 - f, f, o); float k = (g.x * g.y + 0.01) / (0.02 + abs(unpackZ(t.yz) - z) / (0.3 + z * 0.05)); s += t.xw * k; w += k; }
    float ao = mix(s.x / w, 1.0, smoothstep(70.0, 180.0, z)), touch = s.y / w;
    // local contrast: 4-neighbour sharpen, limited so edges do not ring
    vec3 n4 = texture2D(tSrc, vUv + vec2(uFull.x, 0.0)).rgb + texture2D(tSrc, vUv - vec2(uFull.x, 0.0)).rgb + texture2D(tSrc, vUv + vec2(0.0, uFull.y)).rgb + texture2D(tSrc, vUv - vec2(0.0, uFull.y)).rgb;
    vec3 d = c - n4 * 0.25; c = max(c + clamp(d * 0.55, -0.22 * c - 0.01, 0.30 * c + 0.01), 0.0);
    c *= mix(mix(vec3(0.60, 0.62, 0.68), vec3(1.0), ao), vec3(1.0), 0.0) * mix(ao, 1.0, smoothstep(0.35, 1.4, lum(c)) * 0.75); // sunlit surfaces keep their direct light
    c *= mix(vec3(1.0), vec3(0.40, 0.43, 0.50), (1.0 - touch) * smoothstep(0.10, 0.34, lum(c))); // contact shadow: takes the sun away, so only where there is sun
    c += vec3(1.0, 0.84, 0.62) * textureLod(tGlow, vUv, 1.0).a * 0.085;
    c += (glowAt(1.0) * 0.5 + glowAt(2.0) * 0.35 + glowAt(3.0) * 0.25 + glowAt(4.0) * 0.2 + glowAt(5.0) * 0.15) * mix(0.055, 0.30, uNight);
    gl_FragColor = vec4(c, 1.0);
    #include <tonemapping_fragment>
    c = gl_FragColor.rgb; float L = lum(c);
    c = mix(c, c * c * (3.0 - 2.0 * c), 0.16);                                        // gentle toe and shoulder
    c *= mix(vec3(0.965, 0.995, 1.05), vec3(1.025, 1.0, 0.955), smoothstep(0.05, 0.62, L)); // cool shade, warm light
    float mx = max(c.r, max(c.g, c.b)), mn = min(c.r, min(c.g, c.b)), sa = (mx - mn) / max(mx, 0.05), leafy = smoothstep(0.0, 0.10, c.g - max(c.r, c.b)); // pale things paler, signs, taxis and paint fuller
    c = mix(vec3(lum(c)), c, mix(0.94, mix(1.20, 0.94, leafy), smoothstep(0.30, 0.62, sa)));
    ${MANHUA ? `c = mix(c, vec3(${INK.join(', ')}), inkLines(vUv, z) * 0.94);` : ''}
    vec2 q = vUv - 0.5; c *= 1.0 - dot(q, q) * 0.34;
    c += (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 200.0; // dither: no banding in the sky
    gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
    #include <colorspace_fragment>
  }`, { toneMapped: true });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mAo); quad.frustumCulled = false;
  const sc = new THREE.Scene(); sc.add(quad); sc.matrixWorldAutoUpdate = false;
  return { sun: new THREE.Vector3(), shared, rt, ao, aoB, glow, mAo, mBlur, mBright, mOut, quad, sc, cam: new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1) };
}
function fit() {
  renderer.getDrawingBufferSize(size);
  if (P.w === size.x && P.h === size.y) return;
  P.w = size.x; P.h = size.y;
  const hx = Math.max(1, size.x >> 1), hy = Math.max(1, size.y >> 1);
  P.rt.setSize(size.x, size.y); P.ao.setSize(hx, hy); P.aoB.setSize(hx, hy); P.glow.setSize(Math.max(1, size.x >> 2), Math.max(1, size.y >> 2));
  P.shared.uPx.value.set(1 / hx, 1 / hy); P.mOut.uniforms.uFull.value.set(1 / size.x, 1 / size.y);
}
function blit(mat, target) { P.quad.material = mat; renderer.setRenderTarget(target); renderer.render(P.sc, P.cam); }

export const postOn = (level) => WANT && (FORCE || (!isMobile && level < 2));
export function renderPost(scene, camera) {
  if (!P) P = make();
  fit();
  const info = renderer.info, auto = renderer.autoClear;
  info.autoReset = false; info.reset(); // counters cover the whole frame, not only the last quad
  const tanY = Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5)) / camera.zoom;
  P.shared.uProj.value.set(tanY * camera.aspect, tanY, 0, 0); P.shared.uClip.value.set(camera.near, camera.far);
  P.sun.copy(getSunDir()).transformDirection(camera.matrixWorldInverse); P.shared.uSun.value.set(P.sun.x, P.sun.y, P.sun.z, FINISH_ON ? Math.max(0, 1 - 1.6 * lookUniforms.uNight.value) : 0);
  P.mBright.uniforms.uView.value.copy(camera.matrixWorld);
  renderer.setRenderTarget(P.rt); renderer.render(scene, camera);
  renderer.autoClear = false;
  blit(P.mAo, P.ao); blit(P.mBlur, P.aoB); blit(P.mBright, P.glow); blit(P.mOut, null);
  renderer.autoClear = auto; info.autoReset = true;
}
export function dropPost() { // throttled to plain rendering: give the buffers back
  if (!P) return;
  for (const k of ['rt', 'ao', 'aoB', 'glow']) P[k].dispose();
  P.rt.depthTexture.dispose(); for (const k of ['mAo', 'mBlur', 'mBright', 'mOut']) P[k].dispose(); P.quad.geometry.dispose(); P = null;
}
