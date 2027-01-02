// What the materials are made of and what the night does to them. Scanned
// surfaces under the procedural ones, worn edges and dust, the sky as a
// light source, the dark in the corners, and the glow a lamp leaves in air.
//
//  scan     the CC0 array in surfaces/ (built by tools/surfaces): RG slope,
//           B roughness, A albedo x AO around 0.5. Until it has arrived, or
//           if it never does, every lookup is neutral: the old look.
//  SkyLight the journey's own sky, prefiltered, baked again as the hour moves
//  corners  GTAO from depth, half resolution, high tier only
//  feet     contact shadow: what stands on the road keeps the sky off it
//  Air      light scattered by fog between the eye and the nearest lamps
//
// ?finish=0 puts all of it away.
import * as THREE from 'three/webgpu';
import { attribute, atan, dFdx, dFdy, dot, exp, float, max, min, mix, normalMap, normalWorld, perspectiveDepthToViewZ, smoothstep, sqrt, step, texture, uniform, uniformArray, uv, vec2, vec3 } from 'three/tsl';
import { ao } from 'three/addons/tsl/display/GTAONode.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { DEBUG, TIER } from './config.js';
import { U } from './uniforms.js';

export const LAYER = { asphalt: 0, concrete: 1, granite: 2, plaster: 3, paint: 4, metal: 5, paper: 6 };
const COUNT = 7, JSM = 'https://cdn.jsdelivr.net/npm/three@0.187.0/examples/jsm/';
const blank = new THREE.DataArrayTexture(new Uint8Array(COUNT * 4).fill(128), 1, 1, COUNT);
// The stand-in is sampled exactly like the scan that replaces it: on WebGPU
// a sampler made for a clamped texture stayed clamped after the swap.
const tile = (t) => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = TIER.name === 'lite' ? 2 : 8; t.needsUpdate = true; return t; };
tile(blank);
const sheet = texture(blank), on = uniform(0).setName('uScan');
export const stats = { scan: 'plain', bakes: 0 };

// { slope, rough, tone }: -1..1, 0..1, and a factor whose mean is 1.
export function scan(at, layer) { const t = sheet.sample(at).depth(layer).toVar(); return { slope: t.rg.mul(2).sub(1).mul(on), rough: t.b, tone: mix(float(1), t.a.mul(2), on) }; }
export const scanned = on;
const bump = (slope, k) => normalMap(vec3(slope.mul(0.5).add(0.5), sqrt(max(slope.dot(slope).oneMinus(), 0.1)).mul(0.5).add(0.5)), vec2(k, k));

// The page does not wait for this: the road is drivable first, and grows its
// grain a moment later.
export async function loadScans(renderer) {
  if (!DEBUG.finish || on.value) return;
  const loader = new KTX2Loader().setTranscoderPath(`${JSM}libs/basis/`).detectSupport(renderer);
  try {
    const t = await loader.loadAsync(new URL(`../../surfaces/surfaces-${TIER.name === 'lite' ? 256 : 512}.ktx2`, import.meta.url).href);
    sheet.value = tile(t); on.value = 1; stats.scan = `${t.image.width}`;
  } catch (e) { stats.scan = 'missing'; console.warn('surfaces: the plain look stays', e); } finally { loader.dispose(); }
}

// Kerbs, decks, posts, rails. Warm vertex colours are cast, cool ones are
// painted steel. `face` is the size of the quad in metres (geo.js), so the
// distance to its nearest edge is known: that is where paint goes first.
export function weathered(m, noise) {
  if (!DEBUG.finish) return m;
  const p = uv(), tint = attribute('color', 'vec3'), face = attribute('face', 'vec2'), cast = smoothstep(-0.004, 0.006, tint.r.sub(tint.b)), steel = cast.oneMinus();
  const stone = scan(p.mul(1 / 2.1), LAYER.concrete), coat = scan(p.mul(1 / 1.3), LAYER.paint), bare = scan(p.mul(1 / 0.9), LAYER.metal), n = texture(noise, p.mul(0.23)), chip = texture(noise, p.mul(1.9).add(0.31));
  const rim = min(p, face.sub(p)), edge = min(rim.x, rim.y).add(step(min(face.x, face.y), 0.001).mul(9)), px = max(dFdx(p).length(), dFdy(p).length());
  const worn = smoothstep(0.045, 0.006, edge.add(chip.g.mul(0.055))).mul(smoothstep(0.03, 0.008, px)).mul(smoothstep(0.06, 0.16, min(face.x, face.y))).mul(on).toVar();
  const dust = smoothstep(0.55, 0.95, normalWorld.y).mul(n.r.mul(0.7).add(0.3)).mul(on), streak = smoothstep(0.62, 1, texture(noise, p.mul(vec2(1.7, 0.09))).g).mul(smoothstep(0.5, 0.1, normalWorld.y.abs())).mul(on);
  const flesh = mix(coat.tone, stone.tone, cast), rust = vec3(1.25, 0.84, 0.6);
  let c = vec3(n.g.mul(0.7).add(0.5)).mul(float(1).sub(n.a.mul(0.35))).mul(flesh.mul(1.25).sub(0.25).max(0.2));
  c = c.mul(mix(vec3(1), mix(rust, vec3(0.72, 0.7, 0.66), cast), streak.mul(0.42)));
  c = c.mul(mix(vec3(1), mix(vec3(1.7, 1.64, 1.56), vec3(1.5, 1.47, 1.4), cast), worn));
  m.colorNode = mix(c, c.mul(0.6).add(vec3(0.42, 0.38, 0.33)), dust.mul(0.35));
  m.roughnessNode = mix(n.r.mul(0.4).add(0.45), mix(mix(coat.rough.mul(0.75), bare.rough, worn), stone.rough, cast).clamp(0.32, 1), on).add(dust.mul(0.25)).min(1);
  m.metalnessNode = mix(float(0.05), worn.mul(0.85).add(0.1), steel.mul(on)).mul(dust.mul(0.7).oneMinus());
  m.normalNode = bump(mix(mix(coat.slope, bare.slope, worn), stone.slope.mul(1.2), cast), 0.8);
  return m;
}

// Rendered walls: a coat of plaster, and what forty wet seasons ran down it.
export function plastered(m, base, noise) {
  if (!DEBUG.finish) return base;
  const p = uv(), wall = scan(p.mul(1 / 2.6), LAYER.plaster), run = smoothstep(0.42, 0.95, texture(noise, p.mul(vec2(0.37, 0.021))).r).mul(on);
  m.normalNode = bump(wall.slope, 0.7); m.roughnessNode = mix(float(0.9), wall.rough, on);
  return base.mul(wall.tone.mul(1.3).sub(0.3).max(0.3)).mul(run.mul(0.45).oneMinus());
}

// Van and traffic: x, z, forward x, forward z. A rounded box of shade on the
// road under each, dark where the floor pan is, gone a metre outside.
const feet = Array.from({ length: 5 }, () => new THREE.Vector4(1e5, 1e5, 0, 1)), feetU = uniformArray(feet, 'vec4');
export function stand(i, x, z, fx, fz) { feet[i]?.set(x, z, fx, fz); }
export function underfoot(at) {
  if (!DEBUG.finish) return float(1);
  let open = float(1);
  for (let i = 0; i < feet.length; i++) {
    const f = feetU.element(i), d = at.sub(f.xy), out = vec2(d.x.mul(f.w).sub(d.y.mul(f.z)).abs().sub(0.72), dot(d, f.zw).abs().sub(1.95)).max(0).length();
    open = open.mul(exp(out.mul(-2.3)).mul(0.86).oneMinus());
  }
  return open;
}

// The sky at this hour as the light that comes from everywhere.
export class SkyLight {
  constructor(renderer, scene, dome) {
    this.pm = new THREE.PMREMGenerator(renderer); this.scene = scene; this.rt = null; this.at = [-9, -9, -9]; this.wait = 0;
    this.stage = new THREE.Scene(); this.dome = new THREE.Mesh(dome.geometry, dome.material); this.dome.frustumCulled = false; this.stage.add(this.dome);
  }

  // A bake is some twenty small draws: only when the sky has really moved.
  update(dt, k) {
    this.wait -= dt; this.scene.environmentIntensity = k;
    const now = [U.dawn.value, U.dream.value * 0.4, U.open.value * 0.15];
    if (this.wait > 0 || now.every((v, i) => Math.abs(v - this.at[i]) < 0.03)) return;
    this.rt = this.pm.fromScene(this.stage, 0, 1, 1000, { size: 64, renderTarget: this.rt }); this.scene.environment = this.rt.texture;
    this.at = now; this.wait = 1.5; stats.bakes++;
  }
  dispose() { this.rt?.dispose(); this.pm.dispose(); this.scene.environment = null; }
}

// Single scattering has a closed form for a point light in even fog. Two to
// four lamps, no marching: the ray's closest approach does the work.
export class Air {
  constructor(camera) {
    this.camera = camera; this.n = TIER.name === 'lite' ? 2 : 4;
    this.at = Array.from({ length: this.n }, () => new THREE.Vector4()); this.tint = Array.from({ length: this.n }, () => new THREE.Vector4());
    this.atU = uniformArray(this.at, 'vec4'); this.tintU = uniformArray(this.tint, 'vec4');
    this.fwd = uniform(new THREE.Vector3(0, 0, -1)); this.tan = uniform(new THREE.Vector2(1, 1)); this.near = uniform(0.06); this.far = uniform(1300);
  }

  update(lights, dawn) {
    const c = this.camera, e = c.projectionMatrix.elements, v = this.fwd.value; c.getWorldDirection(v); this.tan.value.set(1 / e[0], 1 / e[5]); this.near.value = c.near; this.far.value = c.far;
    const best = lights.filter((l) => l.intensity > 1).map((l) => [l, l.position.distanceToSquared(c.position)]).sort((a, b) => a[1] - b[1]);
    for (let i = 0; i < this.n; i++) { const l = best[i]?.[0]; if (!l) { this.tint[i].set(0, 0, 0, 0); continue; } this.at[i].set(l.position.x - c.position.x, l.position.y - c.position.y, l.position.z - c.position.z, 0); const k = l.intensity / 330 * (1 - dawn * 0.7); this.tint[i].set(l.color.r * k, l.color.g * k, l.color.b * k, 0); }
  }

  // q: screen uv, depth: what the pass wrote there.
  glow(q, depth) {
    const s = q.sub(0.5).mul(2), ray = this.fwd.add(U.camRight.mul(s.x.mul(this.tan.x))).add(U.camUp.mul(s.y.negate().mul(this.tan.y))).toVar(), len = ray.length(), dir = ray.div(len).toVar();
    const t = perspectiveDepthToViewZ(depth, this.near, this.far).negate().mul(len).min(140).toVar();
    let sum = vec3(0);
    for (let i = 0; i < this.n; i++) {
      const L = this.atU.element(i).xyz, b = dot(L, dir).toVar(), h = sqrt(max(dot(L, L).sub(b.mul(b)), 0.35)).toVar();
      sum = sum.add(this.tintU.element(i).xyz.mul(atan(t.sub(b).div(h)).add(atan(b.div(h))).div(h)));
    }
    return sum.mul(U.fogGround).mul(4.6);
  }
}

// { shade(rgb, q), dispose }: what the lens asks for after it has its picture.
export function corners(shot, camera, air) {
  const depth = shot.getTextureNode('depth'); let g = null, tex = null;
  if (TIER.name !== 'lite') { g = ao(depth, null, camera); g.resolutionScale = 0.5; g.radius.value = 0.6; g.thickness.value = 0.8; g.samples.value = 12; tex = g.getTextureNode(); }
  return {
    shade(rgb, q) {
      const d = depth.sample(q).r.toVar(); let c = rgb;
      if (tex) {
        const px = vec2(1).div(vec2(U.aspect.mul(520), 520)); let a = tex.sample(q).r.mul(0.28);
        for (const [x, y] of [[1, 0.5], [-0.5, 1], [-1, -0.5], [0.5, -1]]) a = a.add(tex.sample(q.add(px.mul(vec2(x, y)))).r.mul(0.18));
        const z = perspectiveDepthToViewZ(d, air.near, air.far).negate(), bright = smoothstep(0.5, 1.6, dot(rgb, vec3(0.2126, 0.7152, 0.0722)));
        c = c.mul(mix(vec3(0.30, 0.33, 0.42), vec3(1), mix(a.clamp(0, 1), float(1), max(bright, smoothstep(14, 60, z)))));
      }
      return c.add(air.glow(q, d));
    },
    dispose() { g?.dispose(); },
  };
}
