// C. Seven 80 m pieces of road, built ahead, disposed behind. Chunks hold
// world-axis geometry around their own anchor, so moving the floating
// origin is one subtraction per chunk.
import * as THREE from 'three/webgpu';
import {
  abs, attribute, cameraPosition, color, exp, float, floor, fract, fwidth, max, mix, positionWorld, smoothstep, step, texture, uv, vec2, vec3,
} from 'three/tsl';
import { LOOK, ROAD, SITES, TIER, clamp, hash, smooth } from './config.js';
import { Mesher, roadFrame } from './geo.js';
import { pearls } from './myth.js';
import { SIGNS, signRect, signSheet } from './signs.js';
import { U } from './uniforms.js';
import { INSIDE, MIRROR } from './van.js';

const HALF = ROAD.width / 2, PLOTS = Object.values(SITES);
// True where a landmark stands, so nothing generic is built through it.
const taken = (s, u) => PLOTS.some(([a, b, c, d]) => s > a && s < b && u > c && u < d);
const level = (s) => 1 - Math.max(0, ...PLOTS.map(([a, b, , , flat]) => (flat ? smooth(a - 60, a, s) * (1 - smooth(b, b + 60, s)) : 0)));
export const BRIDGES = [905, 2860, 4470, 6900, 8540];     // synthetic overpasses
const LAMP_U = HALF + 0.72, LAMP_REACH = 3.1, LAMP_H = 10.4;
const C = { kerb: [0.17, 0.168, 0.16], steel: [0.15, 0.155, 0.16], dark: [0.07, 0.08, 0.09], grass: [0.035, 0.05, 0.025], earth: [0.07, 0.06, 0.05], tar: [0.06, 0.06, 0.065], panel: [0.05, 0.09, 0.1] };

// Same rule in JS (real lights) and TSL (lamp heads): kind 0 sodium, 1 LED.
export const lampKind = (i) => (i * ROAD.lampGap > 4300 + hash(i, 3) * 900 ? 1 : 0);
export const lampRnd = (i) => hash(i, 9);
export const lampDead = (i) => hash(i, 21) < 0.07;
export const mintness = (rnd, dream) => smooth(rnd, rnd + 0.12, (dream - 0.3) * 1.25);

export class Chunks {
  constructor(scene, route, mats, RAPIER, world, noise, trees) {
    Object.assign(this, { scene, route, mats, RAPIER, world });
    this.live = new Map();
    this.origin = { x: 0, y: 0, z: 0 };
    this.built = 0; this.freed = 0;
    this.byChunk = new Map();
    for (const b of route.blds) {
      const k = Math.floor(b[0] * route.step / ROAD.chunk);
      (this.byChunk.get(k) ?? this.byChunk.set(k, []).get(k)).push(b);
    }
    // Buildings on the hill side flatten the slope; empty stretches climb.
    const town = new Float32Array(route.n + 1);
    for (const b of route.blds) {
      const p = route.at(b[0] * route.step), u = -(b[1] - p.x) * p.fz + (b[2] - p.z) * p.fx;
      if (u < 0) for (let j = -24; j <= 24; j++) { const q = b[0] + j; if (q >= 0 && q < route.n) town[q] = Math.min(1, town[q] + 0.35 * (1 - Math.abs(j) / 25)); }
    }
    this.level = level;
    this.town = (s) => town[clamp(Math.round(s / route.step), 0, route.n - 1)];
    this.materials(noise, trees);
  }

  materials(noise, trees) {
    const M = this.mats, grit = texture(noise, uv().mul(0.23));
    M.solid = new THREE.MeshStandardNodeMaterial({ vertexColors: true, metalness: 0.05 });
    M.solid.colorNode = vec3(grit.g.mul(0.7).add(0.5)).mul(float(1).sub(grit.a.mul(0.35)));
    M.solid.roughnessNode = grit.r.mul(0.4).add(0.45);

    // Lamp heads and cat's eyes. color = (kind, rnd, gain); kind 2+ = stud.
    M.glow = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });
    const a = attribute('color', 'vec3'), kind = a.x, rnd = a.y;
    const mint = smoothstep(rnd, rnd.add(0.12), U.dream.sub(0.3).mul(1.25)).mul(step(kind, 1.5));
    const lamp = mix(mix(color(LOOK.sodium), color(LOOK.led), kind), color(LOOK.mint), mint);
    const blink = float(1).sub(U.glitch.mul(step(0.45, fract(rnd.mul(17).add(U.time.mul(8))))));
    const dreamOff = float(1).sub(step(0.5, U.dream).mul(step(rnd, 0.55)));
    const away = cameraPosition.sub(positionWorld).length();
    const stud = mix(mix(vec3(1, 1, 1), vec3(1, 0.12, 0.05), step(2.5, kind)), vec3(1, 0.5, 0.06), step(3.5, kind));
    const beam = smoothstep(95, 12, away).mul(0.9).add(0.02);
    M.glow.colorNode = mix(lamp.mul(a.z).mul(blink).mul(dreamOff).mul(7), stud.mul(beam).mul(a.z), step(1.5, kind));

    // Estates and labs: one box each, windows decided by a noise lookup.
    M.wall = new THREE.MeshStandardNodeMaterial({ roughness: 0.9 });
    const seed = attribute('color', 'vec3'), g = uv().div(vec2(3.3, 3)), id = floor(g), f = fract(g), soft = fwidth(g).x.add(fwidth(g).y);
    const look = texture(noise, id.add(seed.y.mul(311)).add(0.5).div(512)).level(0);
    const frame = smoothstep(0.5, 0.44, abs(f.x.sub(0.5)).mul(1.35)).mul(smoothstep(0.5, 0.44, abs(f.y.sub(0.55)).mul(1.6)));
    const pane = mix(frame, float(0.35), smoothstep(0.35, 1.1, soft)).mul(seed.z);
    const lit = step(float(0.9).sub(U.dream.mul(0.16)), look.b);
    const tone = mix(mix(color(0xffb765), color(0xd9ecff), step(0.55, fract(look.b.mul(91)))), color(LOOK.mint), smoothstep(0.55, 0.9, U.dream).mul(0.75));
    M.wall.colorNode = mix(vec3(0.17, 0.165, 0.155), vec3(0.13, 0.15, 0.155), seed.x).mul(texture(noise, uv().mul(0.05)).g.mul(0.5).add(0.6)).mul(float(1).sub(pane.mul(0.75)));
    M.wall.emissiveNode = tone.mul(pane).mul(lit).mul(look.g.mul(0.7).add(0.3)).mul(0.85);

    // Anything that shines and is not a street lamp: colour is radiance.
    M.lum = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide, forceSinglePass: true });
    const lum = attribute('color', 'vec3');
    M.lum.colorNode = lum.mul(float(1).sub(U.glitch.mul(step(0.4, fract(lum.r.mul(13.7).add(U.time.mul(9)))).mul(0.85))));

    // Retroreflective sheeting, lit by our own beam.
    const sheet = signSheet();
    M.plate = (map, k = 1) => {
      const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.7 }), far = cameraPosition.sub(positionWorld).length();
      m.colorNode = texture(map).rgb.mul(0.3);
      m.emissiveNode = texture(map).rgb.mul(smoothstep(230, 20, far).mul(0.5).add(0.14)).mul(k).mul(float(1).sub(U.glitch.mul(0.7)));
      return m;
    };
    M.sheet = sheet; M.sign = M.plate(sheet);

    M.tree = new THREE.MeshStandardNodeMaterial({ map: trees, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 1 });

    // Water: the sky lying on it, a broken path of first light, and the far
    // towns standing on their heads.
    M.sea = new THREE.MeshBasicNodeMaterial();
    const w = positionWorld.xz.add(U.shift), slow = U.time.mul(0.006);
    const chop = texture(noise, w.mul(0.013).add(slow)).g.sub(texture(noise, w.mul(0.035).sub(slow.mul(1.7))).g).mul(0.5).add(0.5);
    const fine = texture(noise, w.mul(vec2(0.11, 0.07)).add(slow.mul(5))).r.mul(texture(noise, w.mul(vec2(0.19, 0.23)).sub(slow.mul(7))).g);
    const ray = positionWorld.sub(cameraPosition), low = max(ray.y.negate(), 1).div(away), flat = ray.xz.div(max(ray.xz.length(), 1));
    const path = smoothstep(0.55, 1, flat.x).mul(U.dawn.mul(1.4).add(0.12)), spark = smoothstep(0.34, 0.62, fine.add(chop.mul(0.12)));
    const town = texture(noise, vec2(flat.y.mul(3.1), 0.37)).b, tall = smoothstep(0.55, 1, town).mul(exp(low.mul(-11))).mul(chop.mul(1.6)).mul(float(1).sub(U.dawn.mul(0.75)));
    M.sea.colorNode = U.sky.mul(exp(low.mul(-4))).mul(chop.mul(1.15).add(0.5)).add(vec3(0.003, 0.006, 0.009))
      .add(mix(vec3(0.5, 0.62, 0.8), vec3(1.5, 0.95, 0.75), U.dawn).mul(spark).mul(path.mul(1.5).add(0.16)))
      .add(mix(color(LOOK.sodium), color(LOOK.led), step(0.8, town)).mul(tall).mul(0.5))
      .add(pearls(noise, w.add(chop.sub(0.5).mul(1.6)), away));
  }

  chunkOf(s) { return Math.floor(s / ROAD.chunk); }

  // Build at most one chunk per call so a boundary never costs a long frame.
  update(s, all = false) {
    const c = this.chunkOf(s), lo = Math.max(-1, c - ROAD.behind), hi = c + ROAD.ahead;
    for (const [k, v] of this.live) if (k < lo || k > hi) this.drop(k, v);
    // Beyond 200 m only lights are worth a place in the mirror.
    if (c !== this.at || all) { this.at = c; for (const [k, v] of this.live) this.reflect(k, v); }
    for (let d = 0; d <= ROAD.ahead; d++) for (const k of d && d <= ROAD.behind ? [c + d, c - d] : [c + d]) {
      if (k >= lo && !this.live.has(k)) { const v = this.make(k); this.live.set(k, v); this.reflect(k, v); this.built++; if (!all) return; }
    }
  }

  reflect(k, v) { const near = k - this.at < 3; for (const o of v.group.children) if (!o.userData.flat) { if (near || o.material === this.mats.glow) o.layers.enable(0); else o.layers.disable(0); } }

  drop(k, c) {
    this.scene.remove(c.group);
    c.group.traverse((o) => { if (o.isMesh) o.geometry.dispose(); });
    this.world.removeRigidBody(c.body);
    this.live.delete(k); this.freed++;
  }

  rebase(o) {
    this.origin = o;
    for (const c of this.live.values()) this.settle(c);
  }

  settle(c) {
    const x = c.anchor.x - this.origin.x, y = c.anchor.y - this.origin.y, z = c.anchor.z - this.origin.z;
    c.group.position.set(x, y, z);
    c.group.updateMatrixWorld(true);
    c.body.setTranslation({ x, y, z }, true);
  }

  make(k) {
    const { route, mats: M, RAPIER } = this, s0 = k * ROAD.chunk, s1 = s0 + ROAD.chunk, A = route.at(s0 + ROAD.chunk / 2);
    // (s, u, h) -> chunk-local point
    const { P, put } = roadFrame(route, A);
    const road = new Mesher(), land = new Mesher(), solid = new Mesher(), glow = new Mesher(), wall = new Mesher(), tree = new Mesher(), sea = new Mesher();
    // Ribbon between two offsets, facing up (or inwards for a wall).
    const ribbon = (m, a, ha, b, hb, col, step = 8) => {
      for (let s = s0; s < s1 - 0.01; s += step) {
        const e = s + step, f = (v, x) => (typeof v === 'function' ? v(x) : v);
        const A0 = f(a, s), B0 = f(b, s), A1 = f(a, e), B1 = f(b, e);
        m.quad(P(s, A0, f(ha, s)), P(s, B0, f(hb, s)), P(e, B1, f(hb, e)), P(e, A1, f(ha, e)), col, [[A0, s], [B0, s], [B1, e], [A1, e]]);
      }
    };
    const plate = new Mesher(), group = new THREE.Group();

    // Carriageway and its collision strip.
    ribbon(road, -HALF, 0, HALF, 0, [1, 1, 1], 4);
    const hit = new Mesher();
    ribbon(hit, -HALF - 3, 0, HALF + 3, 0, [0, 0, 0], 4);
    ribbon(hit, -HALF - 0.12, 1.3, -HALF - 0.12, -0.4, [0, 0, 0], 4);
    ribbon(hit, HALF + 0.12, -0.4, HALF + 0.12, 1.3, [0, 0, 0], 4);

    // Hill side.
    const climb = (s, u) => (1 - this.town(s)) * this.level(s) * (u * 0.34 + 3 * Math.sin(s / 47) * smooth(10, 60, u));
    const L = [HALF, 7.2, 12, 30, 80, 230];
    for (let i = 0; i < L.length - 1; i++) {
      const h = (j) => (s) => (j === 0 ? 0 : -0.06) + (L[j] > 7.3 ? climb(s, L[j] - 7.2) : 0);
      ribbon(land, -L[i + 1], h(i + 1), -L[i], h(i), i === 0 ? C.earth : C.grass);
    }
    // Median, empty southbound side, then whatever is left before the water.
    // Where the harbour is close it is drawn closer still, or the barrier hides it.
    const shore = (s) => { const d = route.shore(s); return d < 150 ? 27 + Math.max(0, d - 27) * 0.2 : d; }, open = Math.min(...[0, 20, 40, 60, 80].map((d) => shore(s0 + d)));
    ribbon(land, HALF, 0, 7.3, 0, C.earth); ribbon(land, 7.3, 0, 18.8, 0, C.tar); ribbon(land, 18.8, 0, 26, -0.1, C.earth);
    ribbon(land, 26, -0.1, shore, -0.8, C.grass);
    if (open < 395) {
      ribbon(land, shore, -0.8, (s) => shore(s) + 3, -4, [0.13, 0.13, 0.12]);
      ribbon(sea, (s) => shore(s) + 2.5, -3.7, (s) => shore(s) + 620, -3.7, [1, 1, 1], 16);
    }

    // Steel beam on the left, concrete on the right.
    for (let s = s0; s < s1; s += 8) {
      const m = s + 4;
      for (const h of [0.5, 0.68]) put(solid, m, -HALF - 0.2, h, 0.07, 0.13, 8.05, C.steel, 'fb');
      put(solid, s + 1, -HALF - 0.32, 0.36, 0.12, 0.8, 0.14, C.steel, 'd'); put(solid, m + 1, -HALF - 0.32, 0.36, 0.12, 0.8, 0.14, C.steel, 'd');
      put(solid, m, HALF + 0.38, 0.14, 0.58, 0.28, 8.05, C.kerb, 'fbd'); put(solid, m, HALF + 0.38, 0.56, 0.26, 0.6, 8.05, C.kerb, 'fbd');
      for (const [u, kind] of [[-5.42, 3], [5.42, 4]]) put(glow, s + 3, u, 0.016, 0.11, 0.03, 0.1, [kind, 0, 1.5], 'd');
    }
    for (let s = Math.ceil(s0 / 18) * 18; s < s1; s += 18) for (const u of [-1.75, 1.75]) put(glow, s + 4, u, 0.016, 0.11, 0.03, 0.1, [2, 0, 1.3], 'd');

    // Noise panels where homes stand close.
    const near = !taken(s0 + 40, -20) && (this.byChunk.get(k) ?? []).some((b) => { const p = route.at(b[0] * route.step); return -(b[1] - p.x) * p.fz + (b[2] - p.z) * p.fx > -52 && b[5] > 15; });
    if (this.town(s0 + 40) > 0.7 && near) for (let s = s0; s < s1; s += 4) {
      put(solid, s, -HALF - 1.35, 1.9, 0.16, 3.8, 0.16, C.dark, 'd'); put(solid, s + 2, -HALF - 1.35, 0.5, 0.1, 1, 4, C.kerb, 'fbd'); put(solid, s + 2, -HALF - 1.35, 2.35, 0.05, 2.6, 3.84, C.panel, 'fbd');
    }

    // Lamps on the median reach over the fast lane.
    for (let i = Math.ceil(s0 / ROAD.lampGap); i * ROAD.lampGap < s1; i++) {
      const s = i * ROAD.lampGap;
      if (s < 0) continue;
      put(solid, s, LAMP_U, LAMP_H / 2 + 0.7, 0.15, LAMP_H - 0.9, 0.15, C.steel, 'd');
      for (const side of [-1, 1]) {
        put(solid, s, LAMP_U + side * LAMP_REACH / 2, LAMP_H + 0.28, LAMP_REACH, 0.08, 0.08, C.steel);
        put(solid, s, LAMP_U + side * LAMP_REACH, LAMP_H + 0.2, 0.9, 0.15, 0.34, C.dark);
        put(glow, s, LAMP_U + side * LAMP_REACH, LAMP_H + 0.11, 0.66, 0.05, 0.24, [lampKind(i), lampRnd(i), lampDead(i) ? 0.01 : 1], 't');
      }
    }

    // Overpass.
    for (const b of BRIDGES) if (b >= s0 && b < s1) {
      put(solid, b, 6, 6.9, 46, 1.5, 11, C.kerb); put(solid, b, 6, 8.1, 46, 0.9, 0.25, C.kerb); put(solid, b - 5.4, 6, 8.1, 46, 0.9, 0.25, C.kerb);
      for (const u of [-9.5, HALF + 1, 22]) for (const d of [-3, 3]) put(solid, b + d, u, 2.9, 1.2, 6.6, 1.2, C.kerb, 'td');
    }

    // Buildings from OSM footprints.
    for (const [i, x, z, w, d, h, ang] of this.byChunk.get(k) ?? []) {
      const p = route.at(i * route.step), c = Math.cos(ang), n = Math.sin(ang), seed = hash(Math.round(x * 7), Math.round(z * 3));
      const u = -(x - p.x) * p.fz + (z - p.z) * p.fx, base = u < 0 ? climb(i * route.step, Math.max(0, -u - 7)) * 0.9 : -0.5;
      if (taken(i * route.step, u)) continue;
      // box() takes right x forward handed axes: right = width, forward = depth turned -90 degrees.
      wall.box([x - A.x, p.y - A.y + base + h / 2 - 1, z - A.z], [w / 2 * c, 0, w / 2 * n], [0, h / 2 + 1, 0], [d / 2 * n, 0, -d / 2 * c], [seed, hash(i, Math.round(w * 9)), h > 6 ? 1 : 0.3], 'd');
    }

    // Trees: crossed cards, thick on the hill, thin by the water.
    for (let j = 0; j < TIER.trees; j++) {
      const r = (n) => hash(k * 97 + j, n), s = s0 + r(1) * ROAD.chunk, left = r(2) < 0.78 || open < 60;
      const u = left ? -(9.5 + r(3) ** 1.6 * 34) : 24 + r(3) * 9;
      if (taken(s, u)) continue;
      if (BRIDGES.some((b) => Math.abs(b - s) < 11)) continue;
      const h = 5 + r(4) * 7, w = h * (0.42 + r(5) * 0.16), y = (left ? climb(s, -u - 7.2) : -0.3) - 0.2, v = Math.floor(r(6) * 4) / 4, a = r(7) * 3.14, o = P(s, u, y), g = 0.55 + r(8) * 0.45;
      for (const t of [a, a + 1.57]) {
        const c = Math.cos(t) * w, n = Math.sin(t) * w, T = [[v, 0], [v + 0.25, 0], [v + 0.25, 1], [v, 1]];
        tree.quad([o[0] - c, o[1], o[2] - n], [o[0] + c, o[1], o[2] + n], [o[0] + c, o[1] + h, o[2] + n], [o[0] - c, o[1] + h, o[2] - n], [g, g, g], T);
      }
    }

    // Gantry signs.
    for (const g of SIGNS) if (g.s >= s0 && g.s < s1) {
      for (const u of [-HALF - 0.9, HALF + 0.38]) put(solid, g.s, u, 4.5, 0.3, 9, 0.3, C.steel, 'd');
      for (const h of [6.3, 8.7]) put(solid, g.s + 0.3, 0, h, 13, 0.16, 0.16, C.steel);
      for (let u = -5; u <= 5; u += 2.5) put(solid, g.s + 0.3, u, 7.5, 0.1, 2.4, 0.1, C.steel);
      const w = 4.1, u = -0.9, [x0, y0, x1, y1] = signRect(g);
      plate.quad(P(g.s, u - w, 5.7), P(g.s, u + w, 5.7), P(g.s, u + w, 9.8), P(g.s, u - w, 9.8), [1, 1, 1], [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]);
    }

    for (const [m, mat] of [[road, M.road], [land, M.ground], [solid, M.solid], [glow, M.glow], [wall, M.wall], [tree, M.tree], [sea, M.sea], [plate, M.sign]]) {
      if (m.empty) continue;
      const mesh = new THREE.Mesh(m.build(), mat);
      mesh.matrixAutoUpdate = false;
      mesh.layers.enable(INSIDE);
      if (m === wall || m === glow) mesh.layers.enable(MIRROR);
      if (m === road || m === sea) { mesh.layers.set(INSIDE); mesh.userData.flat = true; } // the mirror would never show it
      group.add(mesh);
    }
    const body = this.world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
    this.world.createCollider(RAPIER.ColliderDesc.trimesh(new Float32Array(hit.p), new Uint32Array(hit.i), RAPIER.TriMeshFlags?.FIX_INTERNAL_EDGES)
      .setFriction(0.3).setRestitution(0.05), body);
    const c = { group, body, anchor: { x: A.x, y: A.y, z: A.z } };
    this.settle(c);
    this.scene.add(group);
    return c;
  }
}

// A few real lights walk along the lamp posts with the van. Light i always
// serves posts i, i + N, i + 2N..., so it only jumps once it is far behind.
export class LampLights {
  constructor(scene, route) {
    this.route = route;
    this.lights = Array.from({ length: TIER.lamps }, () => { const l = new THREE.PointLight(LOOK.sodium, 0, 62, 1.7); scene.add(l); return { l, post: -1 }; });
    this.tint = [new THREE.Color(LOOK.sodium), new THREE.Color(LOOK.led), new THREE.Color(LOOK.mint)];
    this.c = new THREE.Color(); this.p = {};
  }

  color(i, dream, out) { return out.copy(this.tint[lampKind(i)]).lerp(this.tint[2], mintness(lampRnd(i), dream)); }

  // Every lamp in sight wears the fog it stands in.
  halos(s, origin, dream, glitch, dawn, H) {
    const c = this.c, p = this.p, first = Math.ceil((s + 1) / ROAD.lampGap), count = TIER.name === 'lite' ? 5 : 9;
    for (let i = first; i < first + count; i++) {
      if (i < 0 || lampDead(i) || (dream > 0.5 && lampRnd(i) <= 0.55)) continue;
      this.color(i, dream, c); const k = (0.95 - dawn * 0.6) * (1 - glitch * 0.7) * smooth(0, 14, i * ROAD.lampGap - s);
      for (const side of [-1, 1]) { this.route.place(i * ROAD.lampGap, LAMP_U + side * LAMP_REACH, LAMP_H, p); H.add(p.x - origin.x, p.y - origin.y, p.z - origin.z, side < 0 ? 8.5 : 6.5, c.r * k, c.g * k, c.b * k, 0.07); }
    }
  }

  update(s, origin, dream, glitch, time) {
    const n = this.lights.length, first = Math.ceil((s - 52) / ROAD.lampGap);
    for (let j = 0; j < n; j++) {
      const i = first + j, slot = this.lights[((i % n) + n) % n], at = i * ROAD.lampGap;
      if (slot.post !== i) {
        slot.post = i;
        this.route.place(at, LAMP_U - LAMP_REACH, LAMP_H - 0.1, this.p);
        slot.world = { ...this.p };
      }
      slot.l.position.set(slot.world.x - origin.x, slot.world.y - origin.y, slot.world.z - origin.z);
      const d = at - s, fade = smooth(-52, -26, d) * (1 - smooth((n - 2.2) * ROAD.lampGap, (n - 1.35) * ROAD.lampGap, d));
      const dreamDark = dream > 0.5 && lampRnd(i) <= 0.55;
      const off = lampDead(i) || dreamDark || i < 0 ? 0 : 1 - glitch * (((lampRnd(i) * 17 + time * 8) % 1) > 0.45 ? 1 : 0);
      slot.l.intensity = 330 * fade * off;
      this.color(i, dream, slot.l.color);
    }
    this.color(Math.max(0, Math.round((s + 120) / ROAD.lampGap)), dream, U.lamp.value);
  }
}
