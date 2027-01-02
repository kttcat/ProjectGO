// 77-pbr-look: stylized PBR + HDR for the village island.
// The island used a three-step toon ramp in 8 bits; Littoral's pages are
// physically based and tone mapped. This module puts the island under the
// same morning as 潮間 (littoral/ebb): its air, its water, its tone curve.
// The comic frame (ink line, gutter, halftone) stays in the HTML UI. Nothing
// in here draws an outline.
//
//   pbrMaterial      every paper() surface: rough, flat shaded, lit by the sky
//   waterSurface     sea, river, lake, streams: painted dabs that tilt the light
//   createSkyLight   the sky as an HDR light probe, baked again as the day turns
//   GRADE_GLSL       exposure, glow and tone curve, in 40-gfx's last pass
//
// No textures and no downloads: the sky is a formula. three is passed in, so
// Node can import this file. Rollback: ?pbr=0 (toon ramp, 8-bit, old sky),
// ?nosunshadow=1 (no shadow map), ?noglow=1.
const params = typeof location === 'undefined' ? null : new URLSearchParams(location.search);
export const PBR = params !== null && params.get('pbr') !== '0';
export const SUN_SHADOW = PBR && params.get('nosunshadow') !== '1';
export const GLOW = PBR && params.get('noglow') !== '1';

// Multipliers over the toon numbers in 40-gfx, which stay the source for
// weather, night and golden hour. `moon` is the extra dimming at full night.
export const LIGHT = PBR ? { sun: 2.3, hemi: 0.3, moon: 0.45 } : { sun: 1, hemi: 1, moon: 0 };
export const SKY_SHARE = 0.58; // how much of the probe a surface takes

// Day horizon, mid and zenith are the three stops of Littoral's air().
export const SKY_STOPS = {
  day: [0xfdf3e3, 0xfbe3d6, 0xe3d6e8, 0xabcbe6, 0x7db5dd],
  dusk: [0xf7c489, 0xf5b9a0, 0xe08f8c, 0x8a6fa8, 0x46508a],
  night: [0x1b3049, 0x2a4a66, 0x1d3550, 0x14263f, 0x0d1d33],
};

export function pbrMaterial(THREE, color) {
  const m = new THREE.MeshStandardMaterial({
    color, roughness: 0.84, metalness: 0, flatShading: true, envMapIntensity: SKY_SHARE,
  });
  m.userData.upNormal = true; // takes shadows: see patchFlatNormal
  return m;
}

// The island's geometry carries no normals (40-gfx prunes them, flat shading
// does without). The shadow lookup still offsets along one, and a missing
// attribute reads as zero length, which turns into NaN. Straight up will do.
export function patchFlatNormal(shader) {
  shader.vertexShader = shader.vertexShader.replace('#include <beginnormal_vertex>',
    'vec3 objectNormal = vec3(0.0, 1.0, 0.0);');
}

// Leaves, wherever their colour comes from (material, vertex or instance).
// The toon greens were mixed for a ramp that never went dark; under real
// light they fall to black. Lift them towards 潮間's sage.
export function patchLeaves(shader) {
  shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
  { vec3 c = diffuseColor.rgb;
    float leaf = smoothstep(0.12, 0.5, (c.g - max(c.r, c.b)) / max(c.g, 0.001));
    float pale = smoothstep(0.28, 0.6, c.g); // already light: lifting it again turns it neon
    vec3 lifted = c * vec3(1.3, 1.08, 1.05) + vec3(0.040, 0.046, 0.020);
    diffuseColor.rgb = mix(c, mix(lifted, c * vec3(0.92, 0.80, 1.15), pale), leaf); }`);
}

const WATER_GLSL = `
varying vec3 vWaterW;
uniform float uWaterTime;
float waterHash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
// One coat of brush marks: xy = which way this mark leans, z = its tone,
// w = how much of it there is here.
vec4 waterDab(vec2 w, vec2 size, float seed, float t) {
  w += vec2(sin(w.y * 0.55 + seed), sin(w.x * 0.38 + seed * 2.0)) * size.y * 0.8; // no ruled lines
  vec2 q = vec2(dot(w, vec2(0.93, 0.37)), dot(w, vec2(-0.37, 0.93))) / size;
  q.x += waterHash(vec2(floor(q.y), seed)) * 7.0 + t * 0.06;
  vec2 id = floor(q), f = fract(q);
  float a = waterHash(id + seed), b = waterHash(id.yx + seed * 3.1);
  vec2 o = f * 2.0 - 1.0; // a brush mark is long and pointed; a rectangle reads as brick from afar
  float edge = smoothstep(1.0, 0.3, o.x * o.x + o.y * o.y * (0.8 + b));
  float roll = sin(t * 1.1 + a * 6.2832);
  return vec4((a - 0.5) + roll * 0.25, (b - 0.5) + roll * 0.18, b, edge);
}
`;

// Turn a paper() material into water. Runs after the planet bend and any
// displacement already on the material.
//   scale  size of the brush marks in metres, lean  how far they tilt
//   sea    { from, over, tint } metres: shallow colour to deep colour
export function waterSurface(THREE, material, { time, scale = 1, lean = 0.3, rough = 0.2, sea = null, key = '' }) {
  if (!PBR || !material.isMeshStandardMaterial) return material;
  material.roughness = rough;
  material.envMapIntensity = 0.66;
  const before = material.onBeforeCompile, prevKey = material.customProgramCacheKey();
  const lin = (hex) => { const c = new THREE.Color(hex); return `vec3(${c.r.toFixed(4)}, ${c.g.toFixed(4)}, ${c.b.toFixed(4)})`; };
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer);
    shader.uniforms.uWaterTime = time;
    shader.vertexShader = 'varying vec3 vWaterW;\n' + shader.vertexShader.replace(
      'mvPosition = viewMatrix * planetWorld;', 'vWaterW = planetWorld.xyz;\n        mvPosition = viewMatrix * planetWorld;');
    shader.fragmentShader = WATER_GLSL + shader.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
        float waterFar = smoothstep(0.05, 0.4, length(fwidth(vWaterW.xz)) / ${scale.toFixed(2)});
        vec4 dabA = waterDab(vWaterW.xz, vec2(3.4, 0.62) * ${scale.toFixed(2)}, 1.7, uWaterTime);
        vec4 dabB = waterDab(vWaterW.xz + 5.3, vec2(1.5, 0.3) * ${scale.toFixed(2)}, 8.3, uWaterTime * 1.3);
        ${sea ? `float deep = smoothstep(0.0, 1.0, (length(vWaterW.xz) - ${sea.from.toFixed(2)}) / ${sea.over.toFixed(2)});
        // The season's sea colour against spring's. Winter asks for three times
        // the red, which turned the shallows to cream: soften what goes above 1.
        vec3 season = diffuseColor.rgb / ${lin(sea.tint)};
        diffuseColor.rgb = min(season, pow(season, vec3(0.3))) * mix(vec3(0.19, 0.53, 0.50), vec3(0.030, 0.155, 0.225), deep);` : ''}
        float streak = (dabA.z - 0.5) * dabA.w + (dabB.z - 0.5) * dabB.w * 0.7;
        diffuseColor.rgb *= 1.0 + streak * mix(0.9, 0.35, waterFar);
        diffuseColor.rgb += vec3(0.02, 0.10, 0.095) * smoothstep(0.2, 0.55, streak) * (1.0 - waterFar * 0.6);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        vec2 waterLean = (dabA.xy * dabA.w + dabB.xy * dabB.w * 0.6) * ${lean.toFixed(3)} * mix(1.0, 0.3, waterFar);
        normal = normalize(normal + (viewMatrix * vec4(waterLean.x, 0.0, waterLean.y, 0.0)).xyz);`);
  };
  material.customProgramCacheKey = () => `${prevKey}|water-${key}-${scale}-${lean}`;
  return material;
}

// The light probe: a small sky rendered to a half-float cube and prefiltered.
// Values go above 1 around the sun, which is what makes wet things shine.
export function createSkyLight(THREE, renderer, scene) {
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, toneMapped: false,
    uniforms: { uPhase: { value: 0 }, uSun: { value: new THREE.Vector3(0, 1, 0) } },
    vertexShader: 'varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `
      varying vec3 vDir;
      uniform float uPhase;
      uniform vec3 uSun;
      vec3 stops(vec3 low, vec3 mid, vec3 top, float h) { return mix(mix(low, mid, smoothstep(0.0, 0.2, h)), top, smoothstep(0.14, 0.75, h)); }
      void main() {
        vec3 d = normalize(vDir);
        float h = max(d.y, 0.0), s = max(dot(d, uSun), 0.0);
        float dusk = clamp(uPhase, 0.0, 1.0), night = clamp(uPhase - 1.0, 0.0, 1.0);
        vec3 day = stops(vec3(1.0, 0.70, 0.57), vec3(0.74, 0.62, 0.79), vec3(0.28, 0.55, 0.78), h);
        vec3 eve = stops(vec3(0.95, 0.42, 0.25), vec3(0.45, 0.22, 0.42), vec3(0.06, 0.08, 0.20), h);
        vec3 dark = stops(vec3(0.030, 0.075, 0.13), vec3(0.018, 0.045, 0.09), vec3(0.006, 0.014, 0.035), h);
        vec3 c = mix(mix(day, eve, dusk), dark, night);
        vec3 glow = mix(mix(vec3(1.0, 0.80, 0.52), vec3(1.0, 0.45, 0.18), dusk), vec3(0.35, 0.45, 0.7), night);
        c += glow * (pow(s, 7.0) * 0.45 + pow(s, 90.0) * 5.0) * mix(1.0, 0.25, night);
        vec3 below = mix(mix(vec3(0.16, 0.30, 0.27), vec3(0.20, 0.15, 0.15), dusk), vec3(0.008, 0.02, 0.035), night);
        gl_FragColor = vec4(mix(c, below, smoothstep(0.02, -0.12, d.y)), 1.0);
      }`,
  });
  const room = new THREE.Scene(), dome = new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), material);
  room.add(dome);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const stats = { bakes: 0, phase: 0 };
  let baked = null, target = null;
  return {
    stats,
    // phase: 0 day, 1 dusk, 2 night. A new bake only once the sky has moved.
    set(phase, sun) {
      const u = material.uniforms;
      if (baked !== null && Math.abs(phase - baked) < 0.06) return;
      baked = stats.phase = phase; stats.bakes++;
      u.uPhase.value = phase; u.uSun.value.copy(sun).normalize();
      const old = target;
      target = pmrem.fromScene(room, 0, 0.1, 20);
      scene.environment = target.texture;
      if (old) old.dispose();
    },
  };
}

const THREE_DYNAMIC = 35048; // THREE.DynamicDrawUsage, the mark of an instance that is moved every frame

// Half-float target when the device can draw into one, 8 bits when not.
export function hdrType(THREE, renderer) {
  const has = (name) => renderer.extensions.has(name);
  return PBR && (has('EXT_color_buffer_float') || has('EXT_color_buffer_half_float')) ? THREE.HalfFloatType : THREE.UnsignedByteType;
}

// The sun's own shadow. The island stands still, so the map is only drawn
// again when the sun or something on the ground moves (see touch).
export function setupSunShadow(THREE, renderer, sun, reach, { small = false } = {}) {
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;
  sun.castShadow = true;
  const s = sun.shadow, c = s.camera;
  s.mapSize.setScalar(small ? 1024 : 2048);
  c.left = c.bottom = -reach; c.right = c.top = reach; c.near = 1; c.far = 90;
  c.updateProjectionMatrix();
  s.bias = -0.0006; s.normalBias = 0.05; s.radius = 2.5;
  const at = new THREE.Vector3(1e9, 0, 0), stats = { draws: 0, size: s.mapSize.x };
  let frames = 0, drawn = -99, stale = false;
  return {
    stats,
    touch() { stale = true; },
    frame() {
      // The first frames still build things; after that only the sun matters.
      if (++frames === 2 || frames === 30 || at.distanceToSquared(sun.position) > 1.4) { at.copy(sun.position); stale = true; }
      // A tree takes a few seconds to fall and moves every frame of it. Its
      // shadow follows in steps: one pass over the island costs as much as the view.
      if (stale && frames - drawn >= 12) { stale = false; drawn = frames; renderer.shadowMap.needsUpdate = true; stats.draws++; }
    },
  };
}

// Who casts: solid, lit, on or near the island, and standing still. The map is
// drawn once and kept, so a bird in it would leave its shadow on a rock for good.
export function markShadows(scene, skip) {
  const moves = (o) => o.userData.moves || o.userData.villagerPart || (o.isInstancedMesh && o.instanceMatrix.usage === THREE_DYNAMIC);
  scene.traverse((o) => {
    if (!o.isMesh || !o.material || Array.isArray(o.material) || !o.material.isMeshStandardMaterial) return;
    for (let p = o; p; p = p.parent) if (skip.has(p)) return;
    o.receiveShadow = !!o.material.userData.upNormal;
    o.castShadow = !o.material.transparent && !o.userData.flat && !moves(o);
  });
}

// Khronos PBR Neutral, the curve 潮間 uses (three has it from r162, this page
// is on r160): colours below the shoulder keep their hue.
export const GRADE_GLSL = `
vec3 neutralTone(vec3 c) {
  float x = min(c.r, min(c.g, c.b)), o = x < 0.08 ? x - 6.25 * x * x : 0.04;
  c -= o;
  float p = max(c.r, max(c.g, c.b));
  if (p < 0.76) return c;
  float top = 1.0 - 0.0576 / (p + 0.24 - 0.76);
  c *= top / p;
  return mix(c, vec3(top), 1.0 - 1.0 / (0.15 * (p - top) + 1.0));
}
vec3 grade(vec3 c, vec3 glow, float exposure) {
  c = c * exposure + glow;
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = max(mix(vec3(l), c, 1.02), 0.0);
  c += vec3(0.022, 0.014, 0.034) * smoothstep(0.30, 0.0, l); // shadows lean to mauve
  return neutralTone(c);
}
`;
