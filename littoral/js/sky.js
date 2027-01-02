// One sky for the whole journey, held before dawn. The sun sits between
// -9 and -4 degrees: black at the station, mauve over the harbour at the end.
import * as THREE from 'three/webgpu';
import { abs, color, exp, float, max, mix, normalize, positionLocal, smoothstep, step, texture, vec2, vec3 } from 'three/tsl';
import { LOOK as HERE } from './config.js';
import { U } from './uniforms.js';

export function makeSky(noise, LOOK = HERE) {
  const m = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false, fog: false });
  const d = normalize(positionLocal), up = d.y, flat = normalize(vec2(d.x, d.z).add(1e-5));
  const east = flat.x.mul(0.5).add(0.5), high = max(up, 0);
  const low = mix(mix(color(0x0f1220), color(0x5a5275), smoothstep(0, 0.62, U.dawn)), color(0xd9b6ae), smoothstep(0.5, 1, U.dawn));
  const top = mix(color(0x030409), color(0x5d76a8), U.dawn.pow(1.4));
  let c = mix(low, top, smoothstep(0, 0.5, high));
  c = c.add(color(0xc48287).mul(exp(high.mul(-9)).mul(east.pow(2)).mul(U.dawn.pow(2)).mul(1.5)));  // first light, over the water
  c = c.add(color(0x6b3b17).mul(exp(high.mul(-11)).mul(float(1).sub(U.dawn.mul(0.7))).mul(0.42)));    // towns under the cloud
  const sheet = texture(noise, vec2(d.x, d.z).div(up.add(0.22)).mul(0.11).add(U.time.mul(0.0006)));
  const cloud = smoothstep(0.35, 0.95, sheet.r.mul(0.7).add(sheet.g.mul(0.3))).mul(smoothstep(0.02, 0.2, up));
  c = c.mul(cloud.mul(-0.5).add(1.1)).add(low.mul(cloud).mul(0.16));
  const dreamSky = color(0x4a2b66).mul(LOOK.skyDreamGain);
  c = mix(c, dreamSky.mul(exp(high.mul(-2.6)).mul(0.6).add(0.1)), U.dream.mul(0.65).mul(0.7));
  // Ridges: tall and close to the west, a thin line across the harbour.
  const ridge = texture(noise, flat.mul(0.19).add(0.31)).r.mul(0.7).add(texture(noise, flat.mul(0.83)).g.mul(0.12));
  const crest = ridge.mul(mix(float(0.2), float(0.06), smoothstep(0.3, 0.75, east))).add(0.012);
  c = mix(c, mix(color(0x040508), low, 0.22), smoothstep(crest.add(0.0022), crest, up));
  // The fog the road stands in reaches up to here, except over the water.
  const side = flat.dot(U.right), sea = smoothstep(0.1, 0.6, side).mul(U.open);
  c = mix(c, U.fogColor.add(low.mul(0.25)), exp(high.mul(-7)).mul(mix(float(0.92), float(0.3), sea)));
  // Windows on the far shore.
  const cell = vec2(flat.y.mul(260), up.mul(420)), lit = texture(noise, cell.floor().add(0.5).div(512)).level(0).b;
  const dot2 = smoothstep(0.34, 0.1, abs(cell.fract().sub(0.5)).length());
  c = c.add(mix(color(LOOK.sodium), color(LOOK.led), step(0.5, lit.mul(37).fract())).mul(step(0.9, lit)).mul(dot2).mul(step(0.55, east)).mul(smoothstep(0.03, 0.012, up)).mul(step(0.001, up)).mul(float(1).sub(U.dawn.mul(0.8))).mul(1.4));
  m.colorNode = vec3(c);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(900, 48, 32), m);
  dome.frustumCulled = false;
  dome.renderOrder = -10;
  return dome;
}
