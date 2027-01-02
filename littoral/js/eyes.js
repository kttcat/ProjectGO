// What the eyes do to the picture, after the lens has had its turn. Two TSL
// helpers for post.js: an astigmatic blur that grows as SAN runs out (and
// with every can), and a faint veil over the finished frame.
import { cos, dot, float, max, min, mix, sin, smoothstep, vec2, vec3 } from 'three/tsl';
import { EYES, TIER } from './config.js';
import { U } from './uniforms.js';

// One meridian focuses short of the retina. Along it everything doubles a
// little; lamps, which have light to spare, draw out into thin spokes.
export function astigmatism(rgb, view, q, jitter) {
  const axis = float(EYES.axis).add(sin(U.time.mul(0.31)).mul(0.05)), dir = vec2(cos(axis).div(U.aspect), sin(axis)), a = U.astig, N = TIER.name === 'lite' ? 2 : 4;
  let soft = vec3(0), spoke = vec3(0), sum = 0;
  for (let i = -N; i <= N; i++) {
    if (!i) continue;
    const t = i / N, k = 1 - Math.abs(t) * 0.72, far = min(view.sample(q.add(dir.mul(jitter.mul(0.9 / N).add(t)).mul(a.mul(0.085).add(0.004)))).rgb, 14);
    spoke = spoke.add(max(far.sub(0.72), 0).mul(k)); sum += k;
    if (Math.abs(i) <= 2) soft = soft.add(min(view.sample(q.add(dir.mul(i * 0.0021).mul(a.mul(2.2).add(0.2)))).rgb, 14).mul(0.25));
  }
  return mix(rgb, soft, a.mul(0.95).min(0.62)).add(spoke.div(sum).mul(a).mul(0.95));
}

// The faint filter: a breath of warmth over the lights, a little blue left in
// the dark, blacks that never quite close. Works in display space.
export function veil(out) {
  const lum = dot(out, vec3(0.2126, 0.7152, 0.0722)), k = float(EYES.veil), tint = mix(vec3(0.03, 0.036, 0.056), vec3(1.0, 0.955, 0.89).mul(lum), smoothstep(0.02, 0.5, lum));
  return mix(out, mix(out, tint, 0.22).add(vec3(0.016, 0.015, 0.02).mul(smoothstep(0.5, 0, lum))), k.mul(mix(float(0.8), float(1), U.parked)));
}
