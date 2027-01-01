// B. The lens. One TSL graph: swell, barrel, aberration, bloom, halation,
// dirt and rain on the glass, then grain and vignette in display space.
import * as THREE from 'three/webgpu';
import {
  Fn, color, dot, float, floor, fract, length, max, mix, pass, renderOutput, screenCoordinate, screenUV, sin, smoothstep, step,
  texture, vec2, vec3, vec4,
} from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { LOOK, TIER } from './config.js';
import { U } from './uniforms.js';

export function makePost(renderer, scene, camera, noise, drops) {
  const pipeline = new THREE.RenderPipeline(renderer);
  const view = pass(scene, camera).getTextureNode('output');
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
    c.x.addAssign(slip.mul(step(0.18, slip.abs())).mul(U.glitch).mul(0.11));
    // Barrel, normalised so the corners never leave the picture.
    const sq = vec2(c.x.mul(U.aspect), c.y), r2 = dot(sq, sq), edge = U.aspect.mul(U.aspect).add(1).mul(0.25);
    const k = span(LOOK.barrel).mul(U.lens);
    c.mulAssign(k.mul(r2).add(1).div(k.mul(edge).add(1)));
    // Rain on the lens (chase view) bends what is behind it.
    const wetUv = vec2(screenUV.x.mul(U.aspect), screenUV.y).mul(0.8).sub(vec2(0, U.time.mul(0.004)));
    const d = texture(drops, wetUv), bead = smoothstep(0.1, 1, d.b).mul(U.lensRain).toVar();
    c.addAssign(d.rg.sub(0.5).mul(bead).mul(0.045));

    const q = c.add(0.5).toVar(), ca = span(LOOK.aberration).mul(r2.mul(2.2).add(0.25)).add(U.glitch.mul(0.006));
    const rgb = vec3(view.sample(q.add(c.mul(ca).mul(1.3))).r, view.sample(q).g, view.sample(q.sub(c.mul(ca).mul(1.3))).b).toVar();

    const halo = glowTex.sample(q).rgb;
    const film = mix(vec3(1), vec3(...LOOK.halation), U.dream.mul(0.8).add(0.2));
    rgb.addAssign(halo.mul(film));
    // Ghosts: bright lamps thrown back across the optical axis.
    const ghost = glowTex.sample(float(0.5).sub(c.mul(0.62))).rgb.mul(vec3(0.5, 0.8, 1)).add(glowTex.sample(float(0.5).sub(c.mul(1.25))).rgb.mul(vec3(1, 0.55, 0.3)));
    rgb.addAssign(ghost.mul(0.05).mul(U.lens));
    // Dust only shows when light hits the glass.
    const dust = texture(noise, screenUV.mul(vec2(1.7, 1.1))), speck = smoothstep(0.8, 1, dust.g).mul(0.35).add(smoothstep(0.72, 0.98, texture(drops, screenUV.mul(2.3)).b).mul(0.3));
    rgb.addAssign(halo.mul(speck).mul(U.lens));

    const out = renderOutput(vec4(rgb, 1)).rgb.toVar();
    const lum = dot(out, vec3(0.2126, 0.7152, 0.0722));
    const shade = mix(color(LOOK.shadowTint[0]), color(LOOK.shadowTint[1]), U.dream);
    out.addAssign(shade.mul(smoothstep(0.35, 0, lum)).mul(U.dream.mul(0.22).add(0.1)));
    const seed = texture(noise, screenCoordinate.div(512).add(fract(vec2(U.time.mul(7.13), U.time.mul(5.71))))).level(0).b;
    const grain = span(LOOK.grain).mul(U.lens.mul(0.4).add(0.6));
    out.addAssign(seed.sub(0.5).mul(grain).mul(smoothstep(1.1, 0.1, lum).mul(0.9).add(0.35)));
    const fall = length(vec2(c.x.mul(1.05), c.y.mul(1.1)));
    out.mulAssign(mix(float(1), smoothstep(0.86, 0.3, fall), U.lens.mul(0.45).add(0.4)));
    out.addAssign(U.glitch.mul(0.05).mul(step(0.3, slip.abs())));
    return vec4(max(out, 0), 1);
  });
  pipeline.outputColorTransform = false;
  pipeline.outputNode = lens();
  return {
    render: () => pipeline.render(),
    update(dream) {
      glow.strength.value = LOOK.bloomStrength[0] + (LOOK.bloomStrength[1] - LOOK.bloomStrength[0]) * dream;
      glow.radius.value = LOOK.bloomRadius[0] + (LOOK.bloomRadius[1] - LOOK.bloomRadius[0]) * dream;
    },
  };
}
