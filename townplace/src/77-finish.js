// 77-finish: what the morning light of 77-pbr-look falls on.
// That module brought the sky, the sun's shadow and the tone curve. This one
// adds the three things it leaves out:
//
//   grain   soil underfoot and trowelled plaster on what stands, from the
//           shared CC0 scans (surfaces/). Only near the eye: past a few metres
//           the island keeps its clean facets, and pays for nothing
//   corner  obscurance, in the alpha the half-resolution blur leaves unused,
//           so there is no extra pass
//   pace    a device that cannot keep up drops the corner shade and the soft
//           shadow filter, and takes the lighter depth of field. Screens of
//           pixel ratio 1 have no resolution step to go down (45-post) and had
//           no way out before
//
// ?finish=0 puts all of it away; ?pbr=0 (the old look) never has it.
// Node-safe at eval (tools/test_surfaces.mjs imports it).
import { PBR } from './77-pbr-look.js';
const query = typeof location === 'undefined' ? new URLSearchParams() : new URLSearchParams(location.search);
export const FINISH = PBR && query.get('finish') !== '0';
const PHONE = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;
const SOIL = 2, PLASTER = 3, LAYERS = 7; // places in, and size of, the shared array
const KTX2 = 'https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/';

const grain = { uScan: { value: null }, uScanOn: { value: 0 }, uFew: { value: PHONE ? 1 : 0 } };
export const stats = { scan: 'plain', slow: false };

// The island does not wait for the file: until it is here, or if it never
// comes, every surface is as 77-pbr-look left it.
export function setupGrain(THREE, renderer) {
  const t = new THREE.DataArrayTexture(new Uint8Array(LAYERS * 4).fill(128), 1, 1, LAYERS);
  t.needsUpdate = true; grain.uScan.value = t;
  if (!FINISH) return;
  (async () => {
    const { KTX2Loader } = await import(`${KTX2}loaders/KTX2Loader.js`);
    const l = new KTX2Loader().setTranscoderPath(`${KTX2}libs/basis/`).detectSupport(renderer);
    const s = await l.loadAsync(new URL(`../../surfaces/surfaces-${PHONE ? 256 : 512}.ktx2`, import.meta.url).href);
    s.wrapS = s.wrapT = THREE.RepeatWrapping; s.anisotropy = PHONE ? 1 : 4; s.needsUpdate = true;
    grain.uScan.value = s; grain.uScanOn.value = 1; stats.scan = `${s.image.width}`; t.dispose(); l.dispose();
  })().catch((e) => { stats.scan = 'missing'; console.warn('surface scans missing, the plain look stays', e); });
}

// Called from the planet bend patch, so every paper() surface has it. Water
// (77-pbr-look sets it smooth) has brush marks of its own and is left alone.
export function patchGrain(THREE, material, shader) {
  if (!FINISH || !material.isMeshStandardMaterial) return;
  shader.uniforms.uFew = grain.uFew;
  // Four texels, blended: a quarter of the soft filter's reads.
  shader.fragmentShader = shader.fragmentShader.replace('#include <shadowmap_pars_fragment>', `#include <shadowmap_pars_fragment>
    #ifdef USE_SHADOWMAP
      uniform float uFew;
      float shade4(sampler2D m, vec2 s, float b, vec4 c){
        vec3 p = c.xyz / c.w; p.z += b; if (p.x < 0.0 || p.x > 1.0 || p.y < 0.0 || p.y > 1.0 || p.z > 1.0) return 1.0;
        vec2 t = 1.0 / s, g = p.xy * s - 0.5, f = fract(g), u = (floor(g) + 0.5) * t;
        return mix(mix(texture2DCompare(m, u, p.z), texture2DCompare(m, u + vec2(t.x, 0.0), p.z), f.x), mix(texture2DCompare(m, u + vec2(0.0, t.y), p.z), texture2DCompare(m, u + t, p.z), f.x), f.y);
      }
      float shadeBy(sampler2D m, vec2 s, float b, float r, vec4 c){ return uFew > 0.5 ? shade4(m, s, b, c) : getShadow(m, s, b, r, c); }
      #define getShadow shadeBy
    #endif`);
  if (material.roughness < 0.5) return;
  shader.uniforms.uScan = grain.uScan; shader.uniforms.uScanOn = grain.uScanOn;
  shader.vertexShader = 'varying vec3 vGrainW;\n' + shader.vertexShader
    .replace('mvPosition = viewMatrix * planetWorld;', 'vGrainW = planetWorld.xyz;\n        mvPosition = viewMatrix * planetWorld;');
  // Derivatives are taken outside the branch, the reads inside it.
  shader.fragmentShader = `varying vec3 vGrainW;
    uniform highp sampler2DArray uScan; uniform float uScanOn;
` + shader.fragmentShader.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
    { vec3 wn = inverseTransformDirection(normal, viewMatrix), an = abs(wn); bool flat_ = an.y > 0.55;
      vec2 q = (flat_ ? vGrainW.xz : an.x > an.z ? vGrainW.zy : vGrainW.xy) * 0.55, gx = dFdx(q), gy = dFdy(q);
      float close = uScanOn * (1.0 - smoothstep(0.008, 0.03, max(length(gx), length(gy))));
      if (close > 0.0) {
        // What grows stays a clean block of colour with a breath of brush in it;
        // stone, sand, timber and walls carry the grain.
        float green = smoothstep(-0.02, 0.08, (diffuseColor.g - diffuseColor.r) / max(diffuseColor.g, 0.001)), k = close * mix(0.55, 0.2, green);
        float layer = flat_ && green < 0.5 ? ${SOIL}.0 : ${PLASTER}.0;
        vec4 a = textureGrad(uScan, vec3(q, layer), gx, gy), b = textureGrad(uScan, vec3(q.yx * 0.27 + 0.37, layer), gx.yx * 0.27, gy.yx * 0.27);
        vec2 d = (a.rg * 2.0 - 1.0) + (b.rg * 2.0 - 1.0) * 0.8;
        diffuseColor.rgb *= 1.0 + k * ((a.a * 2.0 - 1.0) * 0.9 + (b.a * 2.0 - 1.0) * 1.1);
        roughnessFactor = clamp(roughnessFactor + k * (a.b - 0.5) * 0.5, 0.45, 1.0);
        normal = normalize(normal + k * 0.6 * (viewMatrix * vec4(flat_ ? vec3(d.x, 0.0, d.y) : an.x > an.z ? vec3(0.0, d.y, d.x) : vec3(d.x, d.y, 0.0), 0.0)).xyz);
      } }`);
}

// Slow is a verdict, not a reading: two seconds under 40 fps, loading aside, or
// two steps down in resolution (45-post), and it holds, so the look never flickers.
export function slowWatch() { let n = 0, seen = 0, slow = false; return (s) => { n = seen++ > 120 && s.emaMs > 25 ? n + 1 : 0; slow ||= n >= 80 || s.tier >= 2; return slow; }; }
export const finishPlan = (phone, slow) => ({ few: phone || slow, corner: !slow, lightDof: slow });
const watch = slowWatch();
export function pace(dynRes, dof) {
  if (!FINISH || !dof) return;
  const plan = finishPlan(PHONE, stats.slow = watch(dynRes));
  grain.uFew.value = plan.few ? 1 : 0; corners.uCorner.value = plan.corner ? 1 : 0;
  if (plan.lightDof) dof.setEco(true);
}

// GLSL for the last pass in 40-gfx. HALF writes, FULL reads.
export const corners = { uCorner: { value: 1 }, uTanY: { value: 0.4663 }, uHalf: { value: null } };
export function aimCorners(THREE, camera, half) {
  (corners.uHalf.value ??= new THREE.Vector2()).set(1 / half.width, 1 / half.height);
  corners.uTanY.value = Math.tan(camera.fov * Math.PI / 360) / camera.zoom;
}
export const CORNER_HEAD = FINISH ? `
        uniform vec2 uHalf; uniform float uTanY, uCorner;
        float vz(vec2 uv){ return -viewZ(texture2D(tDepth, uv).x); }
        // The point a depth texel stands for, not the one asked for: half a texel apart
        // is enough to rule lines across a lawn seen at a slant.
        vec3 vp(vec2 uv){ vec2 size = vec2(textureSize(tDepth, 0)); uv = (floor(uv * size) + 0.5) / size; float z = vz(uv); return vec3((uv * 2.0 - 1.0) * vec2(uTanY * uAspect, uTanY) * z, -z); }
        float corner(vec2 uv){
          if (uCorner < 0.5) return 1.0;
          vec3 p = vp(uv); float z = -p.z; if (z > 90.0) return 1.0;
          vec3 r = vp(uv + vec2(uHalf.x, 0.0)) - p, l = p - vp(uv - vec2(uHalf.x, 0.0)), t = vp(uv + vec2(0.0, uHalf.y)) - p, b = p - vp(uv - vec2(0.0, uHalf.y));
          vec3 n = normalize(cross(abs(r.z) < abs(l.z) ? r : l, abs(t.z) < abs(b.z) ? t : b));
          float a = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.2831853, R = 0.35 + z * 0.022, s = 0.0;
          vec2 k = R / (vec2(uTanY * uAspect, uTanY) * z) * 0.5;
          for (int i = 0; i < ${PHONE ? 6 : 10}; i++) {
            float w = a + float(i) * 2.399963; vec3 v = vp(uv + vec2(cos(w), sin(w)) * k * (float(i) + 0.5) / ${PHONE ? '6.0' : '10.0'}) - p; float vv = dot(v, v);
            s += max(0.0, dot(v, n) - 0.01 - z * 0.0012) / (vv + 0.02 * R) * smoothstep(R * R, 0.0, vv) * R;
          }
          return clamp(1.0 - s * ${PHONE ? '0.317' : '0.19'}, 0.0, 1.0);
        }` : '';
export const CORNER_HALF = FINISH ? 'gl_FragColor.a = corner(vUv);' : '';
// Shade in a corner keeps the sky's mauve, as the grade does.
export const CORNER_FULL = FINISH ? `if (uCorner > 0.5) {
              float open = 0.0; for (int i = 0; i < 4; i++) open += texture2D(tBlur, vUv + (vec2(float(i & 1), float(i >> 1)) * 2.0 - 1.0) * uHalf).a * 0.25;
              seen *= mix(vec3(0.34, 0.33, 0.42), vec3(1.0), open);
            }` : '';
