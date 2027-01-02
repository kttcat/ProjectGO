// A. Wet asphalt and the puddle that is this demo's signature.
// A planar mirror renders the night upside down; the road decides, metre by
// metre, how much of it survives: sharp in standing water, smeared towards
// the driver on damp stone, gone on the dry crown.
import * as THREE from 'three/webgpu';
import {
  abs, cameraPosition, color, dot, exp, float, floor, fract, fwidth, max, min, mix, mod, normalize, positionWorld,
  reflector, smoothstep, step, texture, transformNormalToView, uv, vec2, vec3,
} from 'three/tsl';
import { DEBUG, LOOK, ROAD, TIER } from './config.js';
import { LAYER, scan, scanned, underfoot } from './finish.js';
import { U } from './uniforms.js';

const span = (r) => mix(float(r[0]), float(r[1]), U.dream);

export function makeRoad(noise, stone) {
  const mirror = reflector({ resolutionScale: TIER.mirror, bounces: false });
  mirror.target.rotateX(-Math.PI / 2);

  const p = uv(), u = p.x, s = p.y;
  const pool = texture(noise, p.mul(vec2(1 / 19, 1 / 47)));
  const patch = texture(noise, p.mul(vec2(1 / 9, 1 / 13)).add(0.37));
  const fine = texture(stone, p.mul(1 / 1.7));
  const macro = texture(stone, p.mul(1 / 5.3));
  // Two scales of one scan, the second turned, so neither repeat shows.
  const tar = scan(p.mul(1 / 1.9), LAYER.asphalt), wide = scan(vec2(p.y, p.x.negate()).mul(1 / 5.9), LAYER.asphalt);

  // Water collects in the wheel ruts and along the kerb.
  const inLane = mod(u.add(ROAD.lane * 1.5), ROAD.lane).sub(ROAD.lane / 2);
  const rut = exp(abs(inLane).sub(0.78).div(0.3).pow(2).negate());
  const kerb = smoothstep(4.2, 5.7, abs(u));
  const level = pool.r.mul(0.82).add(patch.g.mul(0.12)).add(rut.mul(0.09)).add(kerb.mul(0.1)).sub(fine.b.sub(0.5).mul(0.05));
  const cut = span(LOOK.puddleCut);
  const puddle = smoothstep(cut, cut.add(0.08), level);
  const damp = smoothstep(cut.sub(0.42), cut.sub(0.04), level);

  // Paint: solid edges, 2 m lane dashes every 9 m, worn by traffic.
  const aa = fwidth(u).mul(0.75).add(0.004);
  const line = (at, half) => smoothstep(half.add(aa), half.sub(aa), abs(u.sub(at)));
  const w = float(0.075);
  const dash = step(fract(s.div(9)), 2 / 9);
  const wear = smoothstep(0.1, 0.55, patch.g.add(fine.b.mul(0.5)).sub(rut.mul(0.12)));
  const edges = line(-5.3, w.mul(1.3)).add(line(5.3, w.mul(1.3)));
  const lanes = line(-1.75, w).add(line(1.75, w)).mul(dash);
  const paint = min(edges.add(lanes), 1).mul(wear).mul(0.9);

  // Old repairs, tar seams, and a joint across the deck every 32 m.
  const slab = step(0.8, texture(noise, vec2(floor(u.add(5.25).div(3.5)).mul(0.137), floor(s.div(17)).mul(0.0713))).b);
  const crack = pool.a.mul(patch.g).mul(0.7);
  const jointAt = abs(mod(s.add(16), 32).sub(16));
  const joint = smoothstep(0.16, 0.1, jointAt);

  let base = mix(vec3(0.05, 0.05, 0.053), vec3(0.092, 0.089, 0.085), fine.b.mul(0.7).add(macro.b.mul(0.3)));
  base = base.mul(mix(float(0.72), float(1.16), patch.g)).mul(mix(float(1), float(0.62), slab)).mul(rut.mul(-0.2).add(1));
  base = base.mul(float(1).sub(crack.mul(0.75))).mul(float(1).sub(joint.mul(0.7)));
  // Oil dripped down the middle of each lane, grit swept to the kerb.
  const oil = exp(abs(inLane).div(0.34).pow(2).negate()).mul(patch.r.mul(0.6).add(0.25)).mul(scanned), grime = smoothstep(4.9, 5.75, abs(u)).mul(scanned);
  base = mix(base.mul(tar.tone.pow(1.7)).mul(wide.tone).mul(oil.mul(-0.4).add(1)), vec3(0.098, 0.088, 0.074).mul(tar.tone), grime.mul(0.5));
  base = mix(base, vec3(0.56, 0.55, 0.5).mul(tar.tone.mul(0.5).add(0.5)), paint.mul(mix(float(1), smoothstep(0.42, 0.8, tar.tone.mul(0.5).add(wear.mul(0.5))), scanned)));
  const wet = max(damp, puddle);
  const open = underfoot(positionWorld.xz).toVar();
  const albedo = base.mul(open).mul(float(1).sub(wet.mul(LOOK.dampDarken))).mul(mix(float(1), float(0.35), puddle));

  const m = new THREE.MeshStandardNodeMaterial({ metalness: 0 });
  m.name = 'wet-asphalt';
  m.colorNode = albedo;
  const dry = mix(span(LOOK.roughAsphalt), span(LOOK.roughAsphalt).mul(tar.rough.mul(0.5).add(0.62)).sub(oil.mul(0.22)), scanned);
  m.roughnessNode = mix(mix(dry, span(LOOK.roughDamp), damp), span(LOOK.roughPuddle), puddle);
  if (DEBUG.finish) m.envNode = vec3(0); // it has a mirror of its own

  // Stone relief drowns under water; what is left is slow ripple and rain.
  const away = cameraPosition.sub(positionWorld), far = away.length();
  const relief = fine.rg.sub(0.5).mul(mix(float(1), float(0.55), scanned)).add(tar.slope.mul(0.8)).add(wide.slope.mul(0.3)).mul(mix(float(0.85), float(0), puddle)).mul(smoothstep(60, 8, far));
  const flow = vec2(U.time.mul(0.021), U.time.mul(-0.017));
  const ripple = texture(stone, p.mul(0.16).add(flow)).rg.sub(0.5).add(texture(stone, p.mul(0.41).sub(flow.mul(2.3))).rg.sub(0.5));
  const swell = ripple.mul(puddle).mul(mix(float(0.05), float(0.13), U.dream));
  const n = relief.add(swell);
  m.normalNode = transformNormalToView(normalize(vec3(n.x, 1, n.y)));

  // Mirror. Five taps stretched down the screen stand in for rough stone.
  const look = normalize(away), facing = max(dot(look, vec3(0, 1, 0)), 0);
  const fresnel = float(1).sub(facing).pow(5).mul(0.96).add(0.03);
  const shake = swell.mul(float(3.2).div(far.add(2))).add(relief.mul(0.006));
  const at = mirror.uvNode.add(shake);
  const jitter = texture(noise, p.mul(3.1)).b.sub(0.5);
  const reach = mix(float(0.085), float(0.02), smoothstep(5, 70, far));
  let smear = vec3(0);
  const taps = TIER.name === 'lite' ? [[-0.5, 0.5], [0.5, 0.5]] : [[-1, 0.12], [-0.5, 0.22], [0, 0.32], [0.5, 0.22], [1, 0.12]];
  for (const [o, k] of taps) smear = smear.add(min(mirror.sample(at.add(vec2(jitter.mul(0.006), reach.mul(jitter.mul(0.5).add(o))))).rgb, 6).mul(k));
  const sharp = min(mirror.sample(at).rgb, 9);
  // Daytime cumulus blue sky inside standing puddles (dreamcore signature).
  const refl = normalize(vec3(look.x.negate(), max(look.y, 0.06), look.z.negate()));
  const skyUv = refl.xz.div(refl.y.add(0.28)).mul(0.14).add(swell.mul(1.8));
  const c1 = texture(noise, skyUv.add(vec2(U.time.mul(0.0022), U.time.mul(0.0009)))).r;
  const c2 = texture(noise, skyUv.mul(2.35).sub(vec2(U.time.mul(0.0014), U.time.mul(0.0026)))).g;
  const cloud = smoothstep(0.36, 0.76, c1.mul(0.65).add(c2.mul(0.35)));
  const skyGrad = mix(vec3(0.20, 0.50, 0.88), vec3(0.05, 0.22, 0.64), smoothstep(0.06, 0.65, refl.y));
  const cloudCol = mix(vec3(0.42, 0.56, 0.74), vec3(0.86, 0.91, 0.97), smoothstep(0.45, 0.82, c1));
  const dreamSkyColor = mix(skyGrad, cloudCol, cloud).mul(LOOK.skyDreamGain);
  const portal = mix(float(0.45), float(0.82), smoothstep(0.08, 0.65, U.dream));
  const puddleReflect = sharp.mul(0.65).mul(fresnel).add(dreamSkyColor.mul(portal).mul(max(fresnel, 0.42)));
  const mirrorLight = mix(smear.mul(damp.mul(0.5).add(0.06)).mul(fine.b.mul(0.8).add(0.5)).mul(fresnel), puddleReflect, puddle);

  // Lamps beyond the real lights still leave their pools on the road.
  const near = mod(s.add(ROAD.lampGap / 2), ROAD.lampGap).sub(ROAD.lampGap / 2);
  const poolLight = exp(near.div(9.5).pow(2).add(u.sub(3).div(9).pow(2)).negate()).mul(smoothstep(95, 170, far));
  m.emissiveNode = mirrorLight.mul(open.mul(0.75).add(0.25)).add(albedo.mul(U.lamp).mul(poolLight).mul(1.1));
  return { material: m, mirror };
}

// Far side of the median, kerbs, hills: wet, but with no mirror of its own.
export function makeGround(noise, stone) {
  const m = new THREE.MeshStandardNodeMaterial({ metalness: 0, vertexColors: true });
  const p = uv(), n = texture(noise, p.mul(1 / 17)), f = texture(stone, p.mul(1 / 2.3));
  const soil = scan(p.mul(1 / 3.1), LAYER.granite);
  m.colorNode = color(0xffffff).mul(n.g.mul(0.8).add(0.45)).mul(f.b.mul(0.9).add(0.45)).mul(soil.tone);
  m.roughnessNode = mix(float(0.95), float(0.45), smoothstep(0.55, 0.8, n.r));
  m.normalNode = transformNormalToView(normalize(vec3(f.r.sub(0.5).add(soil.slope.x.mul(0.5)), 1, f.g.sub(0.5).add(soil.slope.y.mul(0.5)))));
  return m;
}
