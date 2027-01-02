// The lens, in daylight: a soft edge, a little bloom, colour that has been in
// a drawer for twenty years. Nothing that hides the road.
import * as THREE from 'three/webgpu';
import { Fn, color, dot, float, fract, length, max, min, mix, pass, renderOutput, screenCoordinate, screenUV, smoothstep, texture, vec2, vec3, vec4 } from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { E } from './air.js';

export function makePost(renderer, scene, camera, noise, lite) {
  const pipe = new THREE.RenderPipeline(renderer), shot = pass(scene, camera), view = shot.getTextureNode('output'), glow = bloom(view, 0.3, 0.85, 0.88); glow.setResolutionScale(lite ? 0.25 : 0.5); const halo = glow.getTextureNode();
  const lens = Fn(() => {
    const c = screenUV.sub(0.5).toVar(), sq = vec2(c.x.mul(E.aspect), c.y), r2 = dot(sq, sq), edge = E.aspect.mul(E.aspect).add(1).mul(0.25); c.mulAssign(r2.mul(0.1).add(1).div(edge.mul(0.1).add(1)));
    const q = c.add(0.5).toVar(), blur = smoothstep(0.1, 0.62, r2).mul(E.soft).add(E.white.mul(1.4)), a = c.mul(0.0035), rgb = vec3(view.sample(q.add(a)).r, view.sample(q).g, view.sample(q.sub(a)).b).toVar(); // 1 px of colour at the edge
    let soft = vec3(0); const taps = lite ? [[0.7, 0.7], [-0.7, 0.7], [0.7, -0.7], [-0.7, -0.7]] : [[1, 0], [-1, 0], [0, 1], [0, -1], [0.7, 0.7], [-0.7, 0.7], [0.7, -0.7], [-0.7, -0.7]]; for (const [x, y] of taps) soft = soft.add(min(view.sample(q.add(vec2(x, E.aspect.mul(y)).mul(blur.mul(0.0052)))).rgb, 4)); rgb.assign(mix(rgb, soft.div(taps.length), blur.min(1).mul(0.85)));
    const h = halo.sample(q).rgb; rgb.addAssign(h.mul(vec3(1.05, 0.96, 0.98))); rgb.addAssign(vec3(1, 0.42, 0.25).mul(max(halo.sample(q.add(vec2(0.012, 0.006))).r.sub(h.g), 0)).mul(0.35));
    const out = renderOutput(vec4(rgb, 1)).rgb.toVar(), lum = dot(out, vec3(0.2126, 0.7152, 0.0722));
    out.assign(mix(vec3(lum), out, float(1.06))); out.assign(mix(out, out.mul(out).mul(float(3).sub(out.mul(2))), 0.3));                                                          // a little curve
    out.addAssign(mix(color(0x4a3f6e), color(0x33305e), E.dusk).mul(smoothstep(0.5, 0, lum)).mul(0.3)); out.mulAssign(mix(vec3(1), vec3(1.02, 0.99, 0.95), smoothstep(0.4, 1, lum)));  // lilac in the shade, cream in the light
    const seed = texture(noise, screenCoordinate.div(512).add(fract(vec2(E.time.mul(7.13), E.time.mul(5.71))))).level(0).b; out.addAssign(seed.sub(0.5).mul(0.045));
    out.mulAssign(mix(float(1), smoothstep(1.02, 0.34, length(vec2(c.x.mul(1.1), c.y.mul(1.05)))), 0.26)); return vec4(mix(max(out, 0), vec3(1, 0.975, 0.95), E.white), 1);
  });
  pipe.outputColorTransform = false; pipe.outputNode = lens(); return { render: () => pipe.render(), glow, dispose() { shot.dispose(); glow.dispose(); pipe.dispose(); } };
}
