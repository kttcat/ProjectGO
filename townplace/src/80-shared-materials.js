// 80-shared-materials: one look per shared material code (trial).
// The world says WHAT a surface is (a code), this table says how it
// is drawn, so the look can change without touching the geometry.
// Codes are the names mapmoor uses (src/materials.ts, only ever
// added, never renamed); the looks belong to Townplace and are plain
// arithmetic on the paper colour: no textures, no extra draw calls,
// season colours still show through.
// Off by default: ?materials=1 turns it on. Without the flag
// sharedMaterial() returns the material untouched, so shaders and
// pixels stay as they were. Rollback: drop the flag, or this file and
// the sharedMaterial() calls in 40-gfx.
// Zero imports. Node-safe at eval (tools/test.js pulls in modules).
const ON = typeof location !== 'undefined'
  && new URLSearchParams(location.search).get('materials') === '1';

// smHash / smNoise: value noise on the world position (vSmWorld).
const HELPERS = `
varying vec3 vSmWorld;
float smHash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float smNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(smHash(i), smHash(i + vec2(1, 0)), f.x),
    mix(smHash(i + vec2(0, 1)), smHash(i + vec2(1, 1)), f.x), f.y);
}
`;

// Each look multiplies the colour `c` at the world position `w`.
// `near` is 1 close up and 0 once a pixel covers too much ground to
// hold the fine marks: from above only the broad tones are left.
export const LOOKS = {
  // three quiet painted tones, then light and dark brush strokes
  grass: `
    c = mix(vec3(dot(c, vec3(0.3, 0.59, 0.11))), c, 0.93);
    float tone = smNoise(w.xz * 0.5) + 0.5 * smNoise(w.xz * 1.4);
    c *= mix(vec3(0.93, 0.96, 0.95), vec3(1.05, 1.04, 1.02), 0.5 * smoothstep(0.45, 0.65, tone) + 0.5 * smoothstep(0.85, 1.05, tone));
    for (int i = 0; i < 2; i++) {
      vec2 q = w.xz * vec2(7.0, 3.4) + float(i) * vec2(3.7, 1.9);
      float r = smHash(floor(q) + float(i) * 17.0);
      vec2 f = fract(q) - vec2(0.25 + 0.5 * r, 0.5);
      float stroke = step(0.58, r)
        * (1.0 - smoothstep(0.07, 0.11, abs(f.x + f.y * (r - 0.79) * 2.4) + max(f.y, 0.0) * 0.12))
        * (1.0 - smoothstep(0.3, 0.42, abs(f.y)));
      c = mix(c, c * (i == 0 ? vec3(1.2, 1.17, 1.08) : vec3(0.8, 0.88, 0.85)), stroke * near);
    }`,
  // ripples and a few grains
  sand: `
    float ripple = sin((w.x * 0.5 + w.z) * 26.0 + 3.5 * smNoise(w.xz * 2.2));
    c *= mix(1.0, mix(0.86, 1.1, smoothstep(-0.35, 0.35, ripple)), near);
    vec2 q = w.xz * 9.0;
    float r = smHash(floor(q));
    c *= 1.0 - 0.42 * near * step(0.8, r) * (1.0 - smoothstep(0.1, 0.17, length(fract(q) - vec2(0.3 + 0.4 * r, 0.5))));`,
  // upright grain: light and dark streaks
  wood: `
    float grain = smNoise(w.xz * 25.0 + w.y * vec2(1.3, 0.7));
    c *= mix(1.0, mix(0.56, 1.18, smoothstep(0.38, 0.5, grain)), 0.4 + 0.6 * near);`,
  // broad layers, cracks close up
  rock: `
    c *= mix(0.84, 1.1, step(0.5, fract(w.y * 2.5 + 0.8 * smNoise(w.xz * 0.9))));
    c *= 1.0 - 0.35 * near * (1.0 - smoothstep(0.0, 0.07, abs(smNoise(w.xz * 2.2 + w.y) - 0.5)));`,
  // flagstones with joints
  paving_stones: `
    vec2 p = w.xz * 2.0;
    p.x += 0.5 * mod(floor(p.y), 2.0);
    vec2 e = abs(fract(p) - 0.5);
    c *= mix(0.92, 1.08, smHash(floor(p))) * (1.0 - mix(0.18, 0.45, near) * step(0.44, max(e.x, e.y)));`,
};

// Give a paper() material the look of a code. A code without a look
// keeps the plain paper. Runs after the planet bend of 40-gfx and
// reads its bent world position.
export function sharedMaterial(material, code) {
  if (!ON || !Object.hasOwn(LOOKS, code)) return material;
  const prevCompile = material.onBeforeCompile;
  const prevKey = material.customProgramCacheKey();
  material.onBeforeCompile = (shader, renderer) => {
    prevCompile.call(material, shader, renderer);
    shader.vertexShader = 'varying vec3 vSmWorld;\n' + shader.vertexShader.replace(
      'mvPosition = viewMatrix * planetWorld;',
      'vSmWorld = planetWorld.xyz;\n        mvPosition = viewMatrix * planetWorld;');
    shader.fragmentShader = HELPERS + shader.fragmentShader.replace(
      '#include <color_fragment>',
      `#include <color_fragment>\n  { vec3 c = diffuseColor.rgb, w = vSmWorld;
    float near = 1.0 - smoothstep(0.009, 0.026, length(fwidth(w)) * 0.7);
    ${LOOKS[code]}\n  diffuseColor.rgb = c; }`);
  };
  material.customProgramCacheKey = () => `${prevKey}|sm-${code}`;
  return material;
}
