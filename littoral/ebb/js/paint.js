// Materials. House fronts are drawn by the shader from a handful of numbers
// per wall, so 768 houses are one material. What they all share is the line
// the sea leaves on them: under it the city is greener and darker.
import * as THREE from 'three/webgpu';
import { abs, attribute, cameraPosition, color, float, floor, fract, fwidth, length, max, min, mix, mod, normalGeometry, normalWorld, normalWorldGeometry, positionGeometry, positionLocal, positionWorld, reflect, sin, smoothstep, step, texture, transformNormalToView, normalize, uv, vec2, vec3 } from 'three/tsl';
import { E, air, clouds } from './air.js';

const band = (v, at, half, aa) => smoothstep(half.add(aa), half.sub(aa), abs(v.sub(at)));
const F = (v) => float(v);

// Salt, weed and wet: [colour, roughness of the look] under the high-water line.
function tideline(c, noise, side) {
  const y = positionWorld.y, n = texture(noise, vec2(positionWorld.x.add(positionWorld.z), y.mul(1.6)).mul(0.043)).r, n2 = texture(noise, vec2(positionWorld.x.sub(positionWorld.z), y).mul(0.19)).g;
  const line = E.mark.add(n.sub(0.5).mul(0.34)), under = smoothstep(line.add(0.05), line.sub(0.12), y), weed = smoothstep(0.35, 0.8, n2.add(smoothstep(0, -3.5, y.sub(line)).mul(0.35)));
  const sunk = c.mul(vec3(0.6, 0.7, 0.66)).mul(mix(F(1), F(0.66), weed)).add(color(0x4f7a5c).mul(weed).mul(0.13)), wet = smoothstep(E.level.add(0.55), E.level.add(0.1), y).mul(step(-0.9, E.level));
  return mix(mix(c, sunk, under), c.mul(0.4), wet.mul(0.6)).add(vec3(0.5, 0.49, 0.46).mul(band(y, line, F(0.045), F(0.03))).mul(smoothstep(0.3, 0.6, n2)).mul(side));
}

// uv = metres along the wall and up it. aInfo = [seed, bay width, style, height].
export function wallMaterial(noise) {
  const m = new THREE.MeshLambertNodeMaterial({ side: THREE.DoubleSide }); m.name = 'house-front';
  const info = attribute('aInfo', 'vec4'), seed = info.x, style = info.z, H = info.w, p = uv(), tall = mix(F(3.05), F(3.3), step(1.5, style).mul(step(style, 2.5))), q = vec2(p.x.div(info.y), p.y.div(tall)), id = floor(q), f = fract(q), aa = fwidth(q).mul(0.7).add(0.002), far = smoothstep(0.32, 0.08, max(aa.x, aa.y));
  const dice = (k) => texture(noise, vec2(id.x.mul(0.0371).add(seed.mul(0.731)).add(k), id.y.mul(0.0713).add(seed.mul(0.377)).add(k * 1.7))).level(0).b, r = dice(0.11), r2 = dice(0.47), is = (n) => step(n - 0.5, style).mul(step(style, n + 0.5));
  const plaster = texture(noise, p.mul(0.052).add(seed)).r, grit = texture(noise, p.mul(0.31).add(seed)).g, run = texture(noise, vec2(p.x.mul(0.33).add(seed), p.y.mul(0.013))).g;
  let wall = attribute('color', 'vec3').mul(grit.mul(0.16).add(0.9));
  const tiles = smoothstep(0.05, 0.02, min(fract(p.x.mul(5)), fract(p.y.mul(5)))).mul(smoothstep(26, 9, positionWorld.sub(cameraPosition).length())); wall = wall.mul(tiles.mul(-0.1).add(1)); // mosaic, close to
  wall = mix(wall, mix(vec3(0.5, 0.45, 0.42), vec3(0.62, 0.5, 0.43), grit), smoothstep(0.74, 0.77, plaster));                                           // where it has come off
  wall = wall.mul(mix(F(1), F(0.74), smoothstep(0.55, 0.95, run).mul(smoothstep(0, 0.5, f.y.oneMinus().mul(0.7).add(0.2)))));                         // streaks
  wall = wall.mul(band(f.y, F(0.0), F(0.03), aa.y).add(band(f.y, F(1), F(0.03), aa.y)).mul(-0.14).add(1));

  // Openings: a shape per style, glass, curtains, or nothing behind it at all.
  const wide = is(0).mul(0.37).add(is(1).mul(0.2)).add(is(2).mul(0.24)).add(is(3).mul(0.3)), lowE = is(0).mul(0.34).add(is(1).mul(0.24)).add(is(2).mul(0.12)).add(is(3).mul(0.36)), high = is(0).mul(0.82).add(is(1).mul(0.84)).add(is(2).mul(0.82)).add(is(3).mul(0.78));
  const upper = step(0.5, id.y), box = (x0, y0, y1, gx, gy) => smoothstep(x0.add(gx).add(aa.x), x0.add(gx).sub(aa.x), abs(f.x.sub(0.5))).mul(smoothstep(y0.sub(gy).sub(aa.y), y0.sub(gy).add(aa.y), f.y)).mul(smoothstep(y1.add(gy).add(aa.y), y1.add(gy).sub(aa.y), f.y));
  const has = step(0.07, r).mul(step(p.y.add(1.2), H)), frame = box(wide, lowE, high, F(0.032), F(0.028)).mul(has).mul(upper), hole = box(wide, lowE, high, F(0), F(0)).mul(has).mul(upper);
  const eye = positionWorld.sub(cameraPosition).normalize(), back = air(normalize(vec3(reflect(eye, normalWorld).x, max(reflect(eye, normalWorld).y, 0.05), reflect(eye, normalWorld).z)));
  const cloth = mix(color(0xe9b9b4), color(0xcfe0d6), step(0.5, r2)).mul(fract(f.x.mul(9)).sub(0.5).abs().mul(0.5).add(0.7)), cut = max(smoothstep(0.1, 0.12, abs(f.x.sub(0.5))).mul(step(0.45, r2)), step(0.84, r2));
  let pane = mix(color(0x4a5a66).mul(0.75), back.mul(0.72), F(0.55)); pane = mix(pane, cloth.mul(0.8), cut.mul(step(0.35, r)).mul(0.9)); pane = mix(pane, color(0x3c3a44).mul(0.8), step(0.86, r));
  pane = mix(pane, pane.mul(0.55), max(band(f.x, F(0.5), F(0.012), aa.x), band(f.y, lowE.mul(0.35).add(high.mul(0.65)), F(0.012), aa.y)).mul(step(r, 0.86)));
  const shutter = is(1).mul(smoothstep(wide.add(0.03), wide.add(0.045), abs(f.x.sub(0.5)))).mul(box(wide, lowE, high, F(0.16), F(0))).mul(has).mul(upper).mul(step(r2, 0.72));
  // Street level: shutters down, a doorway now and then.
  const shop = upper.oneMinus().mul(smoothstep(0.03, 0.05, f.x)).mul(smoothstep(0.97, 0.95, f.x)).mul(smoothstep(0.86, 0.84, f.y)), slats = fract(p.y.mul(9)).sub(0.5).abs().mul(0.36).add(0.76), gate = mix(mix(color(0xb9cfc6), color(0xe6c7b4), step(0.4, r)), color(0xb8c3d8), step(0.75, r)).mul(slats), door = step(0.62, r2);
  let c = mix(wall, mix(wall, vec3(0.9, 0.88, 0.84), 0.55), frame); c = mix(c, color(0x86a99b).mul(slats), shutter); c = mix(c, pane, hole.mul(mix(F(0.55), F(1), far)));
  c = mix(c, mix(gate, color(0x46434e).mul(mix(F(0.55), F(1.1), f.y)), door.mul(box(F(0.24), F(-0.1), F(0.74), F(0), F(0)))), shop.mul(0.94));
  c = mix(c, color(0x7d9a62).mul(grit.mul(0.5).add(0.5)), smoothstep(0.62, 0.8, grit.add(smoothstep(1.3, 0, p.y).mul(0.3)).add(smoothstep(1.5, 0, H.sub(p.y)).mul(0.16)).sub(0.12)).mul(0.72)); // green at the foot and the top
  m.colorNode = tideline(c, noise, F(0.5)).mul(0.92);
  // Somebody left a light on. In the evening, more of them than there should be.
  const on = step(mix(F(0.972), F(0.56), E.dusk.mul(E.dusk)), r.mul(0.5).add(r2.mul(0.5)).mul(1.9).fract()).mul(hole).mul(step(E.level, positionWorld.y));
  m.emissiveNode = mix(color(0xffc98a), color(0xffe6bd), r).mul(on).mul(mix(F(0.55), F(1.15), E.dusk)).mul(mix(F(0.6), F(1), cut));
  return m;
}

// Everything that is one colour per face.
export function plainMaterial(noise) {
  const m = new THREE.MeshLambertNodeMaterial({ vertexColors: false, side: THREE.DoubleSide }); m.name = 'plain';
  const n = texture(noise, vec2(positionWorld.x.add(positionWorld.y.mul(0.7)), positionWorld.z.sub(positionWorld.y.mul(0.6))).mul(0.21)).g;
  m.colorNode = tideline(attribute('color', 'vec3').mul(n.mul(0.24).add(0.86)), noise, F(0.2)); return m;
}
// Painted steel the sea has been at. Rust runs down it, so the mask is narrow
// across and long down; the fine grain in it is only there close to. uv.x = how
// much paint there is to lose: none on glass and concrete. Kept to tea and sand,
// with soft edges: dark red runs on a wall say something else.
export function steelMaterial(noise) {
  const m = new THREE.MeshLambertNodeMaterial({ side: THREE.DoubleSide }); m.name = 'steel';
  const p = positionWorld, across = p.x.add(p.z), near = smoothstep(60, 15, length(p.sub(cameraPosition))), patch = texture(noise, vec2(across, p.y).mul(0.047)).r, run = texture(noise, vec2(across.mul(0.41), p.y.mul(0.031))).g, grain = texture(noise, vec2(across, p.y).mul(0.53)).g.sub(0.5).mul(near);
  const rust = smoothstep(0.5, 0.92, patch.mul(0.6).add(run.mul(0.4)).add(grain.mul(0.2))).mul(uv().x);
  m.colorNode = tideline(mix(attribute('color', 'vec3'), mix(color(0xc79d74), color(0xa98462), run), rust.mul(0.8)).mul(grain.mul(0.14).add(1)), noise, F(0.35)); return m;
}
// One colour per face again, for what is moved about: no tide mark, no world-space grain.
export function toyMaterial() { const m = new THREE.MeshLambertNodeMaterial({ side: THREE.DoubleSide }); m.colorNode = attribute('color', 'vec3'); return m; }
export function glowMaterial(k = null) { const m = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide }); m.colorNode = attribute('color', 'vec3').mul(k ?? 1); return m; }

// Washing and cloth. uv.y = how free it hangs, uv.x = where along the line.
export function clothMaterial() {
  const m = new THREE.MeshLambertNodeMaterial({ side: THREE.DoubleSide }), q = uv(), t = E.time.mul(1.1).add(q.x.mul(1.9)).add(positionGeometry.x.add(positionGeometry.z).mul(0.35));
  m.colorNode = attribute('color', 'vec3'); m.positionNode = positionLocal.add(normalGeometry.mul(sin(t).mul(0.5).add(sin(t.mul(2.3)).mul(0.22)).add(0.25)).mul(q.y.mul(0.26).mul(E.calm))); return m;
}
export function leafMaterial(noise) {
  const m = new THREE.MeshLambertNodeMaterial({ side: THREE.DoubleSide }), n = texture(noise, positionGeometry.xz.add(positionGeometry.y).mul(0.23)).g, t = E.time.mul(0.9).add(positionWorld.x.mul(0.3));
  m.colorNode = attribute('color', 'vec3').mul(n.mul(0.5).add(0.72)); m.emissiveNode = attribute('color', 'vec3').mul(vec3(0.17, 0.15, 0.16)).mul(E.dusk.mul(-0.7).add(1)); m.positionNode = positionLocal.add(vec3(sin(t), 0, sin(t.mul(1.3).add(1))).mul(max(positionGeometry.y, 0)).mul(E.calm.mul(0.012))); return m;
}

// Streets, pavements and what used to be gardens, from one distance sheet.
export function groundMaterial(noise, stone, field) {
  const N = field.N, px = new Uint8Array(N * N * 4), q8 = (v) => Math.max(0, Math.min(255, Math.round((v + 8) / 16 * 255))); for (let i = 0; i < N * N; i++) { px[i * 4] = q8(field.road[i]); px[i * 4 + 1] = q8(field.wall[i]); px[i * 4 + 3] = 255; }
  const sheet = new THREE.DataTexture(px, N, N, THREE.RGBAFormat); sheet.magFilter = THREE.LinearFilter; sheet.minFilter = THREE.LinearMipmapLinearFilter; sheet.generateMipmaps = true; sheet.anisotropy = 8; sheet.needsUpdate = true;
  const m = new THREE.MeshLambertNodeMaterial(); m.name = 'street'; const w = positionWorld.xz, h = positionWorld.y, inCity = step(max(abs(w.x), abs(w.y)), field.half - 1), s = texture(sheet, w.add(field.half).div(field.half * 2)), eye = positionWorld.sub(cameraPosition), far = length(eye);
  const big = texture(noise, w.mul(1 / 61)), mid = texture(noise, w.mul(1 / 14)), fine = texture(stone, w.mul(1 / 2.1)), edge = mix(F(6), s.r.mul(16).sub(8), inCity).add(mid.g.sub(0.5).mul(0.22)), wall = mix(F(8), s.g.mul(16).sub(8), inCity), aa = fwidth(edge).mul(0.7).add(0.015);
  const low = smoothstep(E.mark.add(0.15), E.mark.sub(0.5), h.add(big.r.mul(0.7).sub(0.35)));             // the part that is sea half the time
  // Carriageway, and the paint that is left on the avenues.
  let road = mix(vec3(0.33, 0.325, 0.36), vec3(0.47, 0.455, 0.475), fine.b.mul(0.55).add(mid.g.mul(0.45))), crack = mid.a.mul(smoothstep(0.35, 0.7, big.g)); road = road.mul(crack.mul(-0.45).add(1));
  const worn = smoothstep(0.25, 0.6, mid.g.add(fine.b.mul(0.35))), ax = abs(w.x), az = abs(w.y), la = fwidth(w.x).add(fwidth(w.y)).mul(0.5).add(0.01), dashX = step(fract(w.y.div(8)), 0.42), dashZ = step(fract(w.x.div(8)), 0.42);
  const lines = band(ax, F(3.7), F(0.07), la).mul(dashX).add(band(ax, F(10.4), F(0.07), la)).mul(step(11, az)).mul(step(ax, 11)).add(band(az, F(0), F(0.07), la).mul(dashZ).mul(step(15, ax)).mul(step(az, 7.5))).add(step(fract(w.x.add(0.25).div(1.1)), 0.5).mul(smoothstep(9.2, 9.3, az)).mul(smoothstep(12.6, 12.5, az)).mul(step(ax, 10.6))).add(step(fract(w.y.add(0.25).div(1.1)), 0.5).mul(smoothstep(12.6, 12.7, ax)).mul(smoothstep(16, 15.9, ax)).mul(step(az, 7.1)));
  road = mix(road, vec3(0.86, 0.84, 0.78), min(lines, 1).mul(worn).mul(0.72).mul(inCity));
  // Pavement: a faded check, pink and cream, like a kitchen floor.
  const t2 = floor(w.div(0.62)), check = mod(t2.x.add(t2.y), 2), joint = smoothstep(0.05, 0.02, min(fract(w.x.div(0.62)), fract(w.y.div(0.62)))), near = smoothstep(60, 24, far), tile = texture(noise, t2.mul(0.0137)).level(0).b;
  let pave = mix(vec3(0.72, 0.6, 0.58), mix(vec3(0.76, 0.55, 0.54), vec3(0.8, 0.74, 0.66), check), near.mul(smoothstep(0.3, 0.6, big.r)).mul(0.9).add(0.1)).mul(tile.mul(0.16).add(0.88)).mul(joint.mul(near).mul(-0.2).add(1));
  // Gardens, and lower down the floor of the sea.
  const huge = texture(noise, w.mul(1 / 367)), away = smoothstep(90, 300, far), turf = smoothstep(0.3, 0.75, mix(mid.r.add(big.g.mul(0.35)), huge.r.mul(0.8).add(0.3), away).sub(0.1)), dry = mix(mix(vec3(0.62, 0.53, 0.42), vec3(0.72, 0.64, 0.5), fine.b), mix(vec3(0.33, 0.43, 0.22), vec3(0.53, 0.58, 0.31), fine.b.mul(0.6).add(mix(mid.g, huge.g, away).mul(0.4))), turf);
  const ripple = sin(w.y.mul(5.2).add(w.x.mul(0.8)).add(mid.r.mul(9))).mul(0.5).add(0.5), sand = mix(vec3(0.57, 0.51, 0.44), vec3(0.76, 0.69, 0.58), ripple.mul(0.5).mul(smoothstep(70, 20, far)).add(fine.b.mul(0.5)));
  const silt = low.mul(smoothstep(0.38, 0.7, mid.r.add(smoothstep(0, 3, edge).mul(0.25)).add(low.mul(smoothstep(3, 0, h)).mul(0.22)).sub(0.06)));
  let c = mix(road, pave, smoothstep(aa.negate(), aa, edge.sub(0.16))); c = mix(c, vec3(0.8, 0.77, 0.72), band(edge, F(0.08), F(0.09), aa).mul(0.8)); c = mix(c, mix(dry, sand, low.mul(0.9)), smoothstep(-0.25, 0.35, edge.sub(2.5).add(mid.g.sub(0.5).mul(1.6))));
  c = mix(c, color(0x8ea266).mul(fine.b.mul(0.6).add(0.55)), max(smoothstep(0.5, 0.95, crack).mul(0.8), smoothstep(0.42, 0.1, abs(edge.sub(0.3))).mul(smoothstep(0.55, 0.75, mid.g)).mul(0.75)).mul(low.mul(-0.7).add(1)));
  c = mix(c, sand, silt.mul(0.86)); c = mix(c, color(0x5d7f66), smoothstep(0.72, 0.9, mid.b.mul(0.15).add(texture(noise, w.mul(0.11)).r)).mul(low).mul(0.5));
  c = c.mul(mix(F(1), F(0.58), smoothstep(1.5, 0, wall))).mul(mix(F(1), F(0.84), smoothstep(5, 0.5, wall)));         // the foot of the walls
  // What the sea forgot: pools with the sky in them, and a wet edge.
  const pool = smoothstep(0.66, 0.72, big.r.mul(0.55).add(mid.r.mul(0.45)).add(low.mul(0.13)).sub(0.05)).mul(smoothstep(11, 8, h)), wet = max(pool, max(smoothstep(0.45, 0.05, h.sub(E.level)), low.mul(0.2))), up = eye.div(max(far, 0.01)), look = normalize(vec3(up.x, max(up.y.negate(), 0.04), up.z).add(vec3(fine.r.sub(0.5), 0, fine.g.sub(0.5)).mul(0.03))), K = clouds(noise, look);
  const fres = float(1).sub(max(up.y.negate(), 0)).pow(4).mul(0.8).add(0.16); m.colorNode = c.mul(wet.mul(-0.36).add(1)).mul(mix(F(1), F(0.5), pool));
  m.emissiveNode = mix(air(look), K.tint, K.body.mul(0.85)).mul(pool.mul(0.9).add(wet.mul(0.1))).mul(fres);
  const relief = fine.rg.sub(0.5).mul(pool.oneMinus()).mul(smoothstep(40, 6, far)).mul(0.5); m.normalNode = transformNormalToView(normalize(normalWorldGeometry.add(vec3(relief.x, 0, relief.y)))); return m;
}
