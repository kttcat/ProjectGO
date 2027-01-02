// Ink and colour blocks: the Hong Kong manhua finish of the ten-tile street.
//
// Two parts, both rolled back by ?manhua=0:
//   installInkTone  swaps the tone curve for one with a harder shoulder and
//                   five soft steps, so light falls in blocks. It lives in
//                   the tone mapper itself, so phones (which draw straight
//                   to the canvas) get it for nothing.
//   INK_LINES       GLSL for tile-post.js: brush lines along silhouettes and
//                   edges, read from the depth buffer. Desktop only.
import * as THREE from 'three';

export const MANHUA = new URLSearchParams(location.search).get('manhua') !== '0';
export const INK = [0.0052, 0.0080, 0.0144]; // #101820, linear

export function installInkTone(renderer) {
  if (!MANHUA) return false;
  const C = THREE.ShaderChunk, stub = 'vec3 CustomToneMapping( vec3 color ) { return color; }';
  if (!C.tonemapping_pars_fragment.includes(stub)) { console.warn('[ink] tone mapper changed upstream, keeping ACES'); return false; }
  C.tonemapping_pars_fragment = C.tonemapping_pars_fragment.replace(stub, `
vec3 CustomToneMapping( vec3 color ) {
  vec3 c = saturate( ACESFilmicToneMapping( color ) ); float L = dot( c, vec3( 0.2126, 0.7152, 0.0722 ) );
  float night = smoothstep( 0.95, 1.18, toneMappingExposure ); // the look raises exposure after dark: there the blacks are deep enough already
  float p = pow( max( L, 1e-5 ), 0.4545 ), q = mix( p, smoothstep( 0.05, 0.95, p ), 0.42 * ( 1.0 - night ) ) * ( 1.0 + 0.10 * night * ( 1.0 - p ) ); // deeper blacks, cleaner whites
  float s = q * 5.0, f = fract( s ); q = mix( q, ( floor( s ) + smoothstep( 0.28, 0.72, f ) ) / 5.0, 0.36 ); // five soft steps
  float G = pow( q, 2.2 ); c *= G / max( L, 1e-5 );
  float warm = smoothstep( 0.02, 0.20, c.r - c.b );
  c = max( mix( vec3( G ), c, 1.10 + 0.16 * warm ), 0.0 );                                          // reds and yellows carry the page
  return saturate( mix( vec3( ${INK.join(', ')} ), c, smoothstep( -0.004, 0.022, G ) ) );           // the darkest tone is ink, not black
}`);
  renderer.toneMapping = THREE.CustomToneMapping;
  return true;
}

// Needs DEPTH (zAt, uProj) and uFull from tile-post.js. 1 / z is linear in
// screen space across any flat face, so its second difference is zero there
// however steep the face is: only real edges are left.
export const INK_LINES = `
float inkAt(vec2 uv, float z, float r){
  vec2 o = uFull * r; float c = 1.0 / z, px = 2.0 * uProj.y * o.y;
  float l = 1.0 / zAt(uv - vec2(o.x, 0.0)), R = 1.0 / zAt(uv + vec2(o.x, 0.0)), t = 1.0 / zAt(uv + vec2(0.0, o.y)), b = 1.0 / zAt(uv - vec2(0.0, o.y));
  float e = max(abs(l + R - 2.0 * c), abs(t + b - 2.0 * c)) * z / px;
  // up close a nose or a lip is a step of millimetres: a face gets its outline and nothing inside it
  float jump = max(max(abs(1.0 / l - z), abs(1.0 / R - z)), max(abs(1.0 / t - z), abs(1.0 / b - z))), skin = mix(smoothstep(0.035, 0.09, jump), 1.0, smoothstep(5.0, 9.0, z));
  float fold = smoothstep(1.1, 2.6, e) * 0.50 * (1.0 - smoothstep(26.0, 90.0, z)) * smoothstep(3.5, 7.0, z), rim = smoothstep(6.0, 22.0, e) * (1.0 - 0.72 * smoothstep(60.0, 420.0, z)) * skin;
  return max(fold, rim);
}
float inkLines(vec2 uv, float z){
  float w = max(1.0, 1.0 / (uFull.y * 1000.0)), a = inkAt(uv, z, w * mix(1.35, 0.8, smoothstep(6.0, 45.0, z)));
  if (a < 0.02) return 0.0;
  // leaves, railings and crowds are all edge: where most of the surroundings are broken up too, the brush lifts
  float n = 0.0; for (int i = 0; i < 6; i++) { float k = float(i) * 1.0472 + 0.5; float q = zAt(uv + vec2(cos(k), sin(k)) * uFull * w * 5.0) / z; n += step(0.035, abs(q - 1.0)) * (q < 1.0 ? 1.0 : 0.55); }
  return a * mix(1.0, 0.16, smoothstep(2.2, 4.2, n));
}`;
