// Materials for the night. Everything that stands in the street shares two
// things: the line the sea has left at SAN 0, and being wet just above the
// level it has now.
import * as THREE from 'three/webgpu';
import { abs, attribute, cameraPosition, color, exp, float, floor, fog, fract, fwidth, length, max, min, mix, normalWorld, positionWorld, reflect, smoothstep, step, texture, uv, vec2, vec3 } from 'three/tsl';
import { U } from '../../js/uniforms.js';
import { E } from '../../ebb/js/air.js';
import { FLICK, SEA } from './config.js';

const F = (v) => float(v), col = () => attribute('color', 'vec3');
// What the dark holds in a direction: the same few colours for glass, water and fog.
export const night = (up) => mix(vec3(0.05, 0.062, 0.08), vec3(0.008, 0.011, 0.02), smoothstep(0, 0.45, up)).add(vec3(0.16, 0.12, 0.13).mul(U.dawn).mul(exp(max(up, 0).mul(-6))));

function tide(c, noise) {
  const y = positionWorld.y, n = texture(noise, vec2(positionWorld.x.add(positionWorld.z).mul(0.07), y.mul(0.05))).r.sub(0.5).mul(0.3), h = y.add(n), under = smoothstep(SEA.line + 0.04, SEA.line - 0.06, h);
  const weed = mix(c.mul(vec3(0.5, 0.6, 0.54)), vec3(0.07, 0.1, 0.075), texture(noise, positionWorld.xz.add(y).mul(0.19)).g.mul(0.5)), salt = smoothstep(0.07, 0.02, abs(h.sub(SEA.line)));
  const wet = smoothstep(0.5, 0.02, y.sub(E.level)).mul(0.5);
  return mix(mix(c, weed, under.mul(0.62)), vec3(0.42, 0.42, 0.38), salt.mul(0.45)).mul(wet.oneMinus());
}

// Walls, roofs, concrete. uv in metres draws mosaic tiles; uv 0 draws none.
export function wallMaterial(noise) {
  const m = new THREE.MeshLambertNodeMaterial(); m.name = 'night-wall'; const p = uv(), w = positionWorld, far = length(w.sub(cameraPosition));
  const grime = texture(noise, vec2(w.x.add(w.z).mul(0.11), w.y.mul(0.05))).g, run = texture(noise, vec2(w.x.add(w.z).mul(0.6), w.y.mul(0.021))).r, t = p.mul(vec2(4.6, 11)), aa = max(fwidth(t.x), fwidth(t.y));
  const joint = smoothstep(0.4, 0.5, max(abs(fract(t.x).sub(0.5)), abs(fract(t.y).sub(0.5)))).mul(smoothstep(0.5, 0.15, aa)).mul(step(0.01, p.y.add(p.x))), one = texture(noise, floor(t).mul(vec2(0.0371, 0.0713))).level(0).b.sub(0.5).mul(0.2).mul(smoothstep(20, 6, far)).mul(step(0.01, p.y.add(p.x)));
  m.colorNode = tide(col().mul(grime.mul(0.5).add(0.62)).mul(smoothstep(0.55, 0.95, run).mul(smoothstep(0.7, 0.3, abs(normalWorld.y))).mul(-0.34).add(1)).mul(one.add(1)).mul(joint.mul(-0.3).add(1)), noise); return m;
}
// Floors and metal: the same paint with a shine on it.
export function gleamMaterial(noise, rough = 0.34) {
  const m = new THREE.MeshStandardNodeMaterial({ metalness: 0 }); m.name = 'night-gleam'; const p = uv(), t = p.div(0.6), aa = max(fwidth(t.x), fwidth(t.y)), tiled = step(0.01, p.y.add(p.x)), g = texture(noise, positionWorld.xz.mul(0.13).add(positionWorld.y.mul(0.1))).g, one = texture(noise, floor(t).mul(vec2(0.0717, 0.0391))).level(0).b;
  const joint = smoothstep(0.47, 0.5, max(abs(fract(t.x).sub(0.5)), abs(fract(t.y).sub(0.5)))).mul(smoothstep(0.5, 0.1, aa)).mul(tiled);
  m.colorNode = col().mul(g.mul(0.4).add(0.72)).mul(one.mul(0.14).add(0.93).mul(tiled).add(tiled.oneMinus())).mul(joint.mul(-0.45).add(1)); m.roughnessNode = F(rough).add(g.mul(0.28)).add(joint.mul(0.3)); return m;
}
// Lit things. uv.x: 0 steady, 1 a tube near its end, 2 a television.
export function glowMaterial(noise) {
  const m = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide, fog: false }); m.name = 'night-glow'; const k = uv().x, id = positionWorld.x.add(positionWorld.z).mul(0.13).floor();
  const beat = texture(noise, vec2(U.time.mul(0.9).floor().mul(0.0371).add(id.mul(0.0713)), U.time.mul(FLICK).floor().mul(0.0917))).level(0).b, tube = mix(F(1), step(0.3, beat).mul(0.75).add(0.25), E.calm), tv = texture(noise, vec2(U.time.mul(FLICK).floor().mul(0.0531), 0.3)).level(0).b.mul(0.5).mul(E.calm).add(0.6);
  m.colorNode = col().mul(mix(mix(F(1), tube, smoothstep(0.4, 0.6, k)), tv, smoothstep(1.4, 1.6, k))); return m;
}
// Window glass: black, with the sky in it, unless somebody is home.
export function glassMaterial(noise) {
  const m = new THREE.MeshBasicNodeMaterial(); m.name = 'night-glass'; const e = positionWorld.sub(cameraPosition).normalize(), r = reflect(e, normalWorld), f = F(1).sub(abs(e.dot(normalWorld))).pow(3).mul(0.7).add(0.14), c = col(), lit = step(0.05, c.r), p = uv();
  const cloth = fract(p.x.mul(7)).sub(0.5).abs().mul(0.7).add(0.55), tv = texture(noise, vec2(U.time.mul(FLICK).floor().mul(0.0531), p.y.floor().mul(0.1))).level(0).b.mul(0.6).mul(E.calm).add(0.5), home = c.mul(mix(cloth, tv, step(c.r, c.b)));
  m.colorNode = mix(night(r.y).mul(f.mul(2.4)).add(vec3(0.004, 0.006, 0.008)), home, lit); return m;
}
// Printed things, by the light there is or by their own.
export function signMaterials(map) {
  const dull = new THREE.MeshLambertNodeMaterial(), lit = new THREE.MeshBasicNodeMaterial({ fog: false }); dull.name = 'sign'; lit.name = 'sign-lit'; const t = texture(map, uv()); dull.colorNode = t.rgb.mul(col()); dull.emissiveNode = t.rgb.mul(0.018); lit.colorNode = t.rgb.mul(col()); return { dull, lit };
}

// The city of ../ebb/, seen from one of its streets with the power off. Same
// walls and the same numbers per wall, none of its daylight.
export function cityMaterial(noise) {
  const m = new THREE.MeshLambertNodeMaterial({ side: THREE.DoubleSide }); m.name = 'night-city'; const k = attribute('aInfo', 'vec4'), p = uv(), q = vec2(p.x.div(k.y), p.y.div(3.1)), id = floor(q), f = fract(q), aa = fwidth(q).add(0.004), dice = texture(noise, vec2(id.x.mul(0.0371).add(k.x.mul(0.731)), id.y.mul(0.0713).add(k.x.mul(0.377)))).level(0).b;
  const hole = smoothstep(F(0.3).add(aa.x), F(0.3).sub(aa.x), abs(f.x.sub(0.5))).mul(smoothstep(F(0.27).add(aa.y), F(0.27).sub(aa.y), abs(f.y.sub(0.56)))).mul(step(0.5, id.y)).mul(step(p.y.add(1.2), k.w)), home = step(0.955, dice).mul(hole).mul(step(E.level, positionWorld.y));
  m.colorNode = tide(mix(col().mul(0.5), vec3(0.012, 0.016, 0.02), hole), noise); m.emissiveNode = mix(color(0xffb062), color(0x9fd0d8), step(0.985, dice)).mul(home).mul(0.5); return m;
}

// Damp air: a little everywhere, more where the lamps are low.
export function makeFog() {
  const ray = positionWorld.sub(cameraPosition), far = length(ray), low = exp(max(positionWorld.y.sub(E.level), 0).div(-7)).mul(0.7).add(0.3);
  return fog(U.fogColor.add(night(ray.y.div(max(far, 0.1))).mul(0.5)), F(1).sub(exp(far.mul(far).mul(low).div(-9200).sub(far.mul(0.0028)))));
}
