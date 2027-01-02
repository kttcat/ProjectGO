// B. The lens. One TSL graph: swell, barrel, torn tape, speed smear split by
// colour, bloom, film halation, ghosts, dirt and rain on the glass, then
// soft-filter grading, grain and vignette in display space. U.fx scales
// everything that could make somebody ill; it drops when the system asks for
// reduced motion.
import * as THREE from 'three/webgpu';
import {
  Fn, color, dot, float, floor, fract, length, max, min, mix, pass, renderOutput, screenCoordinate, screenUV, sin, smoothstep, step,
  texture, vec2, vec3, vec4,
} from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { LOOK as HERE, TIER } from './config.js';
import { astigmatism, veil } from './eyes.js';
import { U } from './uniforms.js';

// LOOK: config.js's own, unless another leg on the same page brings its numbers.
// finish: (pass) => { shade, dispose }, see finish.js. Legs that bring none look as before.
export function makePost(renderer, scene, camera, noise, drops, LOOK = HERE, finish = null) {
  const pipeline = new THREE.RenderPipeline(renderer);
  const shot = pass(scene, camera), view = shot.getTextureNode('output'), extra = finish?.(shot);
  const glow = bloom(view, LOOK.bloomStrength[0], LOOK.bloomRadius[0], LOOK.bloomThreshold);
  glow.setResolutionScale(TIER.bloom);
  const glowTex = glow.getTextureNode();
  const span = (r) => mix(float(r[0]), float(r[1]), U.dream);

  const lens = Fn(() => {
    const c = screenUV.sub(0.5).toVar();
    // Dream swell, only once the night has started to slip.
    const amp = float(LOOK.wave[1]).mul(smoothstep(0.35, 1, U.dream)).mul(0.5);
    c.x.addAssign(sin(c.y.mul(7).add(U.time.mul(LOOK.wave[0]))).mul(amp));
    c.y.addAssign(sin(c.x.mul(5).sub(U.time.mul(LOOK.wave[0] * 0.8))).mul(amp).mul(0.6));
    // Tape slip on a glitch.
    const row = floor(screenUV.y.mul(26).add(U.time.mul(13)));
    const slip = texture(noise, vec2(row.mul(0.0371), floor(U.time.mul(18)).mul(0.113))).level(0).b.sub(0.5);
    const torn = U.glitch.mul(U.fx).toVar();
    c.x.addAssign(slip.mul(step(0.16, slip.abs())).mul(torn).mul(0.24));
    // Whole blocks of the picture land somewhere else for a moment.
    const cell = floor(screenUV.mul(vec2(9, 6))), pick = texture(noise, cell.mul(vec2(0.0713, 0.1371)).add(floor(U.time.mul(11)).mul(0.0917))).level(0);
    const moved = step(float(0.93).sub(torn.mul(0.34)), pick.b).mul(step(0.05, torn));
    c.addAssign(vec2(pick.r.sub(0.5), pick.g.sub(0.5)).mul(moved).mul(torn).mul(0.34));
    c.y.addAssign(torn.mul(torn).mul(sin(U.time.mul(31))).mul(0.018));
    // Barrel, normalised so the corners never leave the picture.
    const sq = vec2(c.x.mul(U.aspect), c.y), r2 = dot(sq, sq), edge = U.aspect.mul(U.aspect).add(1).mul(0.25);
    const k = span(LOOK.barrel).mul(U.lens);
    c.mulAssign(k.mul(r2).add(1).div(k.mul(edge).add(1)));
    // Rain on the lens (chase view) bends what is behind it.
    const wetUv = vec2(screenUV.x.mul(U.aspect), screenUV.y).mul(0.8).sub(vec2(0, U.time.mul(0.004)));
    const d = texture(drops, wetUv), bead = smoothstep(0.1, 1, d.b).mul(U.lensRain).toVar();
    c.addAssign(d.rg.sub(0.5).mul(bead).mul(0.045));

    // Speed pulls the edges of the frame outwards; each tap carries its own
    // share of the spectrum, so the smear and the aberration are one thing.
    const q = c.add(0.5).toVar(), still = smoothstep(0.02, 0.2, r2).mul(smoothstep(0.78, 0.5, r2)), cabin = smoothstep(-0.02, 0.16, c.y).mul(U.lens.sub(0.62).mul(2.63)).oneMinus();
    const ca = span(LOOK.aberration).mul(r2.mul(2.2).add(0.2)).mul(U.fx.mul(0.7).add(0.3)).add(torn.mul(0.03)).add(U.rush.mul(still).mul(cabin).mul(U.fx).mul(LOOK.smear));
    const shake = texture(noise, screenCoordinate.div(512).add(fract(U.time.mul(3.7)))).level(0).b.sub(0.5).div(TIER.smear);
    const rgb = vec3(0).toVar(), N = TIER.smear;
    let sum = [0, 0, 0];
    for (let i = 0; i < N; i++) {
      const t = i / (N - 1), w = [Math.max(0, 1 - Math.abs(t - 0.08) * 1.9), Math.max(0, 1 - Math.abs(t - 0.5) * 2.1), Math.max(0, 1 - Math.abs(t - 0.92) * 1.9)];
      sum = sum.map((v, k) => v + w[k]);
      rgb.addAssign(min(view.sample(q.add(c.mul(ca).mul(shake.add(1 - 2 * t)).mul(1.3))).rgb, 24).mul(vec3(...w)));
    }
    rgb.divAssign(vec3(...sum));
    rgb.assign(astigmatism(rgb, view, q, shake));
    if (extra) rgb.assign(extra.shade(rgb, q));

    const halo = glowTex.sample(q).rgb.toVar();
    const film = mix(vec3(1), vec3(...LOOK.halation), U.dream.mul(0.8).add(0.2));
    rgb.addAssign(halo.mul(film));
    // Halation: light that went through the film, hit the back and came out
    // red, a little to the side of where it went in.
    let red = vec3(0);
    for (const [x, y] of [[1, 0.3], [-0.8, 0.7], [-0.3, -1], [0.6, -0.8]]) red = red.add(glowTex.sample(q.add(vec2(x * 0.011, y * 0.016))).rgb);
    const spill = max(red.mul(0.25).sub(halo.mul(0.55)), 0);
    rgb.addAssign(vec3(1, 0.22, 0.06).mul(max(max(spill.r, spill.g), spill.b)).mul(U.dream.mul(0.6).add(0.55)).mul(U.fx));
    // Ghosts: bright lamps thrown back across the optical axis.
    const ghost = glowTex.sample(float(0.5).sub(c.mul(0.62))).rgb.mul(vec3(0.5, 0.8, 1)).add(glowTex.sample(float(0.5).sub(c.mul(1.25))).rgb.mul(vec3(1, 0.55, 0.3)));
    rgb.addAssign(ghost.mul(0.07).mul(U.lens));
    // Dust only shows when light hits the glass.
    const dust = texture(noise, screenUV.mul(vec2(1.7, 1.1))), speck = smoothstep(0.8, 1, dust.g).mul(0.35).add(smoothstep(0.72, 0.98, texture(drops, screenUV.mul(2.3)).b).mul(0.3));
    rgb.addAssign(halo.mul(speck).mul(U.lens));

    const out = renderOutput(vec4(rgb, 1)).rgb.toVar();
    const lum = dot(out, vec3(0.2126, 0.7152, 0.0722));
    const shade = mix(color(LOOK.shadowTint[0]), color(LOOK.shadowTint[1]), U.dream);
    out.addAssign(shade.mul(smoothstep(0.35, 0, lum)).mul(U.dream.mul(0.22).add(0.1)));
    // Soft filter: desaturate while keeping red van / tail-light accents alive,
    // soften contrast, lift blacks slightly, and roll off bright highlights.
    const redness = smoothstep(0.12, 0.42, out.r.sub(max(out.g, out.b)));
    const sat = mix(mix(float(0.85), float(0.72), U.dream), float(1.0), redness.mul(0.85));
    out.assign(mix(vec3(lum), out, sat));
    out.assign(mix(vec3(0.5), out, float(0.95)));
    out.addAssign(vec3(0.02, 0.025, 0.032).mul(U.dream.mul(0.6).add(0.4)));
    out.assign(out.div(max(out.sub(0.92), 0).mul(0.35).add(1)));

    const seed = texture(noise, screenCoordinate.div(512).add(fract(vec2(U.time.mul(7.13), U.time.mul(5.71))))).level(0).b;
    const grain = span(LOOK.grain).mul(U.lens.mul(0.4).add(0.6));
    out.addAssign(seed.sub(0.5).mul(grain).mul(smoothstep(1.1, 0.1, lum).mul(0.9).add(0.35)));
    const fall = length(vec2(c.x.mul(1.05), c.y.mul(1.1)));
    out.mulAssign(mix(float(1), smoothstep(0.86, 0.3, fall), U.lens.mul(0.45).add(0.4)));
    out.addAssign(torn.mul(0.07).mul(step(0.3, slip.abs())));
    // Dead lines, and a block or two that forgets which colour it was.
    out.assign(mix(out, out.zxy.mul(vec3(0.7, 1.15, 1.1)), moved.mul(step(0.55, pick.r)).mul(0.85)));
    out.mulAssign(float(1).sub(torn.mul(0.35).mul(step(0.5, fract(screenCoordinate.y.div(4))))));
    return vec4(veil(max(out, 0)), 1);
  });
  pipeline.outputColorTransform = false;
  pipeline.outputNode = lens();
  return {
    render: () => pipeline.render(),
    dispose() { extra?.dispose(); shot.dispose(); glow.dispose(); pipeline.dispose(); },
    update(dream, lift = 0) {
      glow.strength.value = LOOK.bloomStrength[0] + (LOOK.bloomStrength[1] - LOOK.bloomStrength[0]) * dream + lift;
      glow.radius.value = LOOK.bloomRadius[0] + (LOOK.bloomRadius[1] - LOOK.bloomRadius[0]) * dream;
    },
  };
}
