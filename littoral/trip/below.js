// What above.js decides, made visible: the camera over the street, the walls
// that step aside for it, and the long shadow in the water. Everything here is
// flat on the sea until the moment it turns over, and there is always a ring
// on the water before that.
import * as THREE from 'three/webgpu';
import { abs, attribute, bool, cameraPosition, clamp as limit, dot, exp, float, floor, length, max, mix, normalWorld, normalize, positionGeometry, positionWorld, sin, smoothstep, step, texture, uniform, uv, vec2, vec3 } from 'three/tsl';
import { CALM, clamp, damp, hash, lerp, smooth } from '../js/config.js';
import { Mesher, loft } from '../js/geo.js';
import { E, landNode } from '../ebb/js/air.js';
import { rgb, shade } from '../ebb/js/build.js';
import { ground } from '../ebb/js/config.js';
import { Above, DEEP, Deep, VIEW } from './above.js';
import { SAID } from './lines.js';
import { makePerson } from './person.js';
import { makeWater } from './water.js';

const F = (v) => float(v), ROWS = 34, LAMPS = 8;

// Where the eye looks through: a hole along the line from the camera to you,
// a little ragged at the rim. What is left of a wall stays standing to the knee.
function cutaway(mats, noise) {
  const at = uniform(new THREE.Vector3(0, -99, 0)), k = uniform(0), w = positionWorld, d = at.sub(cameraPosition), t = dot(w.sub(cameraPosition), d).div(max(dot(d, d), 0.01)), off = length(w.sub(cameraPosition).sub(d.mul(t))), rag = texture(noise, w.xz.add(w.y).mul(0.21)).g.sub(0.5).mul(2.2);
  const inside = off.add(rag).lessThan(k.mul(7.5)).and(t.lessThan(0.985)).and(w.y.greaterThan(at.y.add(0.5)));
  for (const m of mats) { m.maskNode = inside.not(); m.maskShadowNode = bool(true); m.needsUpdate = true; }
  return { at, k };
}

// The shadow: a ribbon laid along the way it has come. Half width 0..1 across
// (uv.x), head to tail (uv.y); the outline is drawn by the shader.
function shadow(noise) {
  const g = new THREE.BufferGeometry(), pos = new THREE.BufferAttribute(new Float32Array(ROWS * 2 * 3), 3), t = [], i = []; pos.setUsage(THREE.DynamicDrawUsage); g.setAttribute('position', pos);
  for (let r = 0; r < ROWS; r++) { t.push(-1, r / (ROWS - 1), 1, r / (ROWS - 1)); if (r) { const q = r * 2; i.push(q - 2, q - 1, q, q, q - 1, q + 1); } } const across = new THREE.Float32BufferAttribute(t, 2); across.setUsage(THREE.DynamicDrawUsage); g.setAttribute('uv', across); g.setIndex(i);
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide }), show = uniform(0), up = uniform(0), lamps = uniform(0), p = uv(), w = positionWorld.xz, n = texture(noise, w.mul(0.09).add(E.time.mul(0.012))).rg.sub(0.5), a = abs(p.x.add(n.x.mul(0.09))).mul(5), s = p.y.add(n.y.mul(0.012));
  const trunk = smoothstep(0, 0.17, s).sqrt().mul(smoothstep(0.34, 0.93, s).mul(-0.9).add(1)).mul(2.5), bump = (at, half, slant) => smoothstep(F(half), F(half * 0.35), abs(s.sub(a.mul(slant)).sub(at)));
  const fins = bump(0.25, 0.045, 0.03).mul(4.7), tail = bump(0.925, 0.05, 0.016).mul(3.5), wide = max(trunk, max(fins, tail)), depth = E.level.sub(landNode(w)), body = smoothstep(0.55, -0.35, a.sub(wide)).mul(smoothstep(0.1, 0.55, depth));
  const back = smoothstep(0.5, 0.1, a).mul(smoothstep(0.1, 0.2, s)).mul(smoothstep(0.75, 0.6, s)).mul(smoothstep(0.35, 0.5, sin(s.mul(64)).mul(0.5).add(0.5)));   // down its back, a line like the one down a road
  // and a row of street lamps down either side. They come on one at a time,
  // from the tail: that is how much it has heard.
  const row = s.sub(0.15).div(0.075), i8 = floor(row.add(0.5)).clamp(0, LAMPS - 1), off = length(vec2(s.sub(i8.mul(0.075).add(0.15)).mul(DEEP.long), a.sub(trunk.mul(0.74)))), lit = smoothstep(0, 1, lamps.sub(F(LAMPS - 1).sub(i8))), breathe = sin(E.time.mul(1.1).sub(i8.mul(0.55))).mul(0.5).add(0.5), glow = exp(off.mul(off).mul(-16)).mul(1.5).add(exp(off.mul(-2.3)).mul(0.55)).mul(lit.mul(1.9).add(breathe.mul(0.3)).add(0.14)).mul(smoothstep(0.3, 1.1, depth));
  m.colorNode = mix(mix(vec3(0.012, 0.05, 0.1), vec3(0.01, 0.018, 0.045), up), vec3(0.62, 0.7, 0.64), back.mul(0.36)).add(vec3(1.9, 1, 0.36).mul(glow)); m.opacityNode = max(body.mul(mix(F(0.8), F(0.93), up)), glow.min(1).mul(0.9)).mul(show); const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.renderOrder = 3; o.layers.set(1); return { o, pos, uv: across, show, up, lamps };
}

// A ring that closes, and the white water after it.
function rings(tex) {
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false }), k = uniform(0), burst = uniform(0), r = length(positionGeometry.xz), line = (at, half) => smoothstep(half, 0, abs(r.sub(at))), at = positionGeometry.xz, noise = texture(tex, at.mul(0.061).add(E.time.mul(0.03))).r.add(texture(tex, at.mul(0.17).sub(E.time.mul(0.05))).g).sub(1).mul(0.3);
  const on = smoothstep(0, 0.08, k), edge = line(F(DEEP.reach), 0.24), inner = smoothstep(k.mul(DEEP.reach).add(noise), k.mul(DEEP.reach).sub(1.6), r).mul(smoothstep(DEEP.reach, DEEP.reach - 0.3, r)), round = line(F(DEEP.reach).mul(k.fract().oneMinus().mul(0.5).add(0.5)), 0.5), foam = smoothstep(1.5, 0, abs(r.add(noise.mul(7)).sub(burst.oneMinus().mul(DEEP.reach + 4)))).mul(burst).add(smoothstep(6, 0, r).mul(burst.mul(burst)));
  m.colorNode = mix(vec3(0.96, 0.97, 0.95), vec3(1, 0.93, 0.84), edge); m.opacityNode = limit(on.mul(edge.mul(0.9).add(inner.mul(0.34)).add(round.mul(0.25))).add(foam.mul(0.8)), 0, 0.95).mul(smoothstep(-0.05, 0.12, E.level.sub(landNode(positionWorld.xz))));
  const o = new THREE.Mesh(new THREE.PlaneGeometry(26, 26).rotateX(-Math.PI / 2), m); o.renderOrder = 4; o.layers.set(1); o.visible = false; return { o, k, burst };
}

// The back, when it comes up, and the tail that goes down last. Wet: the sky
// slides over it. The road marking and the lamps are still on.
const R8 = [[-7.6, 0.05, 0.03], [-6.2, 0.62, 0.5], [-4.4, 1.25, 0.95], [-2, 1.95, 1.42], [0.4, 2.3, 1.62], [2.6, 2.2, 1.5], [4.6, 1.75, 1.16], [6.2, 1.02, 0.66], [7.2, 0.05, 0.03]];
const girth = (v) => { const k = Math.max(1, R8.findIndex((r) => r[0] > v)), [a, w, h] = R8[k - 1], [b, w2, h2] = R8[k], t = clamp((v - a) / (b - a)); return [lerp(w, w2, t), lerp(h, h2, t)]; };
function skin(noise) {
  const m = new THREE.MeshLambertNodeMaterial({ side: THREE.DoubleSide }), c = attribute('color', 'vec3'), lamp = step(1.5, c.r), eye = normalize(cameraPosition.sub(positionWorld)), rim = F(1).sub(max(dot(normalWorld, eye), 0)).pow(2.2), run = texture(noise, vec2(positionWorld.x.add(positionWorld.z).mul(0.13), positionWorld.y.mul(0.05).add(E.time.mul(0.11)))).r, skinny = texture(noise, positionWorld.xz.mul(0.23)).g;
  m.colorNode = mix(c.mul(skinny.mul(0.5).add(0.72)), vec3(0), lamp);
  m.emissiveNode = mix(vec3(0.5, 0.74, 0.8).mul(rim.mul(0.5).add(smoothstep(0.58, 0.7, run).mul(max(normalWorld.y, 0)).mul(0.34))), c, lamp); return m;
}
function hump(mat) {
  const m = new Mesher(), C = rgb(0x24364a); loft(m, R8.map(([z, a, b]) => [0, 0, z, a, b]), (i, p) => shade(C, 0.6 + 0.62 * clamp(p[1] / 1.6) ** 2), 26);
  const on = (x, z) => { const [w, h] = girth(z); return h * Math.sqrt(Math.max(0, 1 - (x / w) ** 2)) + 0.03; }, patch = (x, z, a, b, col) => m.quad([x - a, on(x - a, z + b), z + b], [x + a, on(x + a, z + b), z + b], [x + a, on(x + a, z - b), z - b], [x - a, on(x - a, z - b), z - b], col);
  for (let z = -5; z < 6.4; z += 1.7) patch(0, z, 0.11, 0.42, rgb(0xe9e2cc)); for (let z = -4.6; z < 5.6; z += 1.75) for (const s of [1, -1]) patch(s * girth(z)[0] * 0.56, z, 0.13, 0.13, [2.6, 1.45, 0.55]);
  for (let i = 0; i < 90; i++) { const z = -5 + hash(i, 901) * 11, x = (hash(i, 902) * 2 - 1) * girth(z)[0] * 0.86, r = 0.03 + hash(i, 903) ** 2 * 0.07, y = on(x, z), t = hash(i, 905) * 1.5, c = Math.cos(t) * r, s = Math.sin(t) * r; m.box([x, y, z], [c, 0, s], [0, r * 0.7, 0], [-s, 0, c], shade(rgb(0x8fa6a4), 0.6 + hash(i, 904) * 0.5)); } // what has settled on it
  const o = new THREE.Mesh(m.build(), mat); o.castShadow = false; o.visible = false; return o;
}
// Standing in the water, seen from behind: a stalk, and two halves of a leaf.
function fluke(mat) {
  const m = new Mesher(), C = rgb(0x24364a), out = [[0, 2.5], [0.9, 2.75], [2.1, 3.35], [3.3, 4.15], [4.1, 4.45], [3.5, 3.5], [2.4, 2.75], [1.2, 2.15], [0.25, 1.75]];
  loft(m, [[0, 0, -1.4, 0.95, 0.62], [0, 0, 0.3, 0.62, 0.42], [0, 0, 1.5, 0.4, 0.26], [0, 0, 2.5, 0.3, 0.12]], () => shade(C, 0.85), 12);
  for (const s of [1, -1]) for (let i = 1; i < 4; i++) { const a = out[i], b = out[i + 1] ?? out[i], c = out[8 - i], d = out[9 - i] ?? out[8], P = ([x, z], y = 0) => [s * x, y + 0.22 * Math.sin(x * 0.9), z]; m.quad(P(d), P(c), P(b), P(a), shade(C, 1.02 + i * 0.05)); }
  for (const s of [1, -1]) m.quad([0, 0.1, 1.5], [s * 1.2, 0.22, 2.15], [s * 0.9, 0.16, 2.75], [0, 0.1, 2.5], shade(C, 0.95));
  const o = new THREE.Mesh(m.build(), mat); o.castShadow = false; o.visible = false; const g = new THREE.Group(); g.add(o); o.rotation.x = -Math.PI / 2; return { g, o };
}

// Handed to ../ebb/js/main.js, which knows it only as `low`.
//   update(dt, o) -> [line to say, seconds] or null; o.hurt(san, place) is called when it turns over under you
//   lift(p, l, fov, roll, wide) -> where the camera really is
export function makeBelow({ city, field, scene, noise, toy, cut = [] }) {
  const water = makeWater({ scene, noise, field }), view = new Above(), deep = new Deep(city), hole = cutaway(cut, noise), S = shadow(noise), R = rings(noise), wet = skin(noise), back = hump(wet), tail = fluke(wet), you = makePerson(toy); scene.add(S.o, R.o, back, tail.g, you.g); you.g.visible = false;
  const P = new THREE.Vector3(), L = new THREE.Vector3(), ROOM = new THREE.Vector3(), q = new THREE.Vector3(), o3 = new THREE.Vector3(), told = new Set(), out = { p: P, l: L, fov: 50, roll: 0 }; let yaw = null, face = 0, lift = 0, spray = 0, who = null, away = VIEW.foot, heed = 0, lamps = 0, gone = 0, went = 0, look = 0;
  // In the picture, and dark enough: nobody is told about what they cannot see
  // yet. In shallow water the shadow fades out.
  const sight = () => { if (S.show.value < 0.6 || (who?.level ?? 0) - ground(deep.x, deep.z) < 0.55) return false; const h = ROOM.set(deep.x, 0, deep.z).sub(P), f = q.copy(L).sub(P); h.y = (who?.level ?? 0) - P.y; return h.dot(f) / (h.length() * f.length() || 1) > Math.cos(VIEW.fov * 0.44 * Math.PI / 180); };
  const once = (k, secs) => { if (told.has(k)) return null; told.add(k); return [SAID[k], secs]; };
  return {
    view, deep, you, ribbon: S.o, get k() { return smooth(0, 1, view.k); }, get face() { return view.k > 0.5 && !who?.riding ? face : undefined; },
    // Close enough that nothing else should be telling you to go.
    get hush() { return deep.out && view.k > 0.5 && !!who && Math.hypot(who.x - deep.x, who.z - deep.z) < DEEP.hush; },
    reset() { view.reset(); deep.reset(); told.clear(); water.clear(); yaw = null; lift = spray = heed = lamps = gone = went = look = 0; S.show.value = 0; R.o.visible = back.visible = tail.o.visible = you.g.visible = false; },

    // o: { level, san, x, y, z, yaw, v, pace, gas, deck, riding, live, free(x, z), hurt(san, [x, z]), hum(what) }
    update(dt, o) {
      who = o; const depth = o.deck ? -1 : o.level - o.y; let line = null; if (o.live) {
        const was = view.on; view.update(dt, { level: o.level, spare: -depth, san: o.san, deck: o.deck }, CALM); if (view.on && !was) { o.hum('up'); line = once('above', 4.5); }
        const noise2 = o.riding ? o.gas * (0.45 + 0.55 * clamp(Math.abs(o.v) / 8)) : clamp(o.pace / 3) * smooth(0.1, 0.5, depth) * 0.7;
        for (const s of deep.update(dt, { level: o.level, san: o.san, x: o.x, z: o.z, depth, noise: noise2, wading: !o.riding, near: view.k > 0.6 && sight() })) {
          if (s === 'seen') line = once('seen', 4); if (s === 'heard') { line = once(o.riding ? 'heard' : 'waded', 4.5) ?? line; o.hum('heard'); } if (s === 'rise') o.hum('rise'); if (s === 'turn') { o.hum('turn'); spray = 1; for (let i = 0; i < 22; i++) { const a = hash(i, 911) * 6.28, r = 3 + hash(i, 912) * 8; water.ring(deep.x + Math.sin(a) * r, deep.z + Math.cos(a) * r, 0.5 + hash(i, 913) * 0.9, 1, 0.5, 0.05, 0.1, 0.35 + hash(i, 914) * 1.3); } } if (s === 'hit') { o.hurt(DEEP.cost, deep.shove(o.x, o.z, o.free)); line = [SAID.hit, 4]; } if (s === 'gone') line ??= once('gone', 3.4);
        }
      }
      // The ribbon follows the trail; its tail swings wider than its head.
      // It goes down after it has turned over, and is seen again well before it can hear.
      const T = deep.trail, a = S.pos.array, y = o.level + 0.035; const under = deep.mode === 'rest' && deep.t < DEEP.rest - 1.2 && deep.t > DEEP.wake; S.show.value = damp(S.show.value, deep.out && T.length > 3 && !under ? 1 : 0, 0.8, dt); S.up.value = damp(S.up.value, deep.mode === 'rise' || deep.mode === 'come' ? 1 : 0, 0.5, dt); S.o.visible = S.show.value > 0.01 && T.length > 3;
      if (S.o.visible) { // measured from the head, not from the last point it left: else the body moves in jerks
        const step = DEEP.long / (ROWS - 1) / 0.8, lead = Math.hypot(deep.x - T[0][0], deep.z - T[0][1]) / 0.8, at = (v) => { const w = v - lead; if (w < 0) return [lerp(T[0][0], deep.x, -w / lead), lerp(T[0][1], deep.z, -w / lead)]; const i = Math.min(T.length - 1, Math.floor(w)), j = Math.min(T.length - 1, i + 1), t = w - i; return [lerp(T[i][0], T[j][0], t), lerp(T[i][1], T[j][1], t)]; }, uvs = S.uv.array;
        const way = (v) => { const b = at(Math.max(0, v - 1.6)), d = at(v + 1.6), x = b[0] - d[0], z = b[1] - d[1], l = Math.hypot(x, z) || 1; return [x / l, z / l]; };
        for (let r = 0; r < ROWS; r++) {
          const v = r * step, c = at(v), [dx, dz] = way(v), n = way(Math.max(0, v - 1)), o2 = way(v + 1), bend = Math.asin(clamp(o2[1] * n[0] - o2[0] * n[1], -1, 1)), room = Math.min(5, 1 / Math.max(0.01, Math.abs(bend)));
          const s = r / (ROWS - 1), sway = Math.sin(E.time.value * 1.5 - s * 5) * s * s * (CALM ? 0.4 : 1.2); // on the inside of a bend there is only so much room, or the ribbon folds over itself
          for (const k of [0, 1]) { const u = k ? (bend > 0 ? room : 5) : -(bend < 0 ? room : 5); uvs[r * 4 + k * 2] = u / 5; a[r * 6 + k * 3] = c[0] + dz * (u + sway); a[r * 6 + k * 3 + 1] = y; a[r * 6 + k * 3 + 2] = c[1] - dx * (u + sway); }
        }
        S.pos.needsUpdate = S.uv.needsUpdate = true;
      }
      // What it has heard, in lamps; out again once it has turned over.
      const was = Math.floor(lamps + 0.02), full = deep.mode === 'come' || deep.mode === 'rise' ? LAMPS : deep.mode === 'rest' ? 0 : deep.heard * LAMPS; lamps = damp(lamps, full, full > lamps ? 0.12 : 0.5, dt); S.lamps.value = lamps; if (o.live && Math.floor(lamps + 0.02) > was && view.k > 0.5) o.hum('lamp', Math.min(LAMPS, Math.floor(lamps + 0.02)) - 1);
      // Rings: two rows of them behind you, slow wide ones off its shoulders.
      if (view.k > 0.2 && o.live) {
        const fx = Math.sin(o.yaw), fz = Math.cos(o.yaw), sp = o.riding ? Math.abs(o.v) : o.pace; gone += sp * dt; if (depth > 0.04 && gone > (o.riding ? 0.55 : 0.8)) { gone = 0; for (const side of o.riding ? [1, -1] : [0]) water.ring(o.x + fz * 0.3 * side - fx * 0.5, o.z - fx * 0.3 * side - fz * 0.5, 1.1 + sp * 0.16, 1.5, 0.34, 0.04); }
        if (deep.out && deep.mode !== 'rest') { went += dt * (deep.mode === 'come' ? 1.7 : 1); if (went > 1.15) { went = 0; const c = Math.cos(deep.yaw), s = Math.sin(deep.yaw); for (const side of [1, -1]) water.ring(deep.x + c * 2.4 * side - s * 3, deep.z - s * 2.4 * side - c * 3, 6.5, 3.6, 0.3, 0); } }
      }
      water.update(dt, { level: o.level, x: o.x, z: o.z, view: view.k });
      // A ring, then the back of it, then white water.
      const rising = deep.mode === 'rise', c = deep.aim; lift = damp(lift, deep.mode === 'rest' && deep.t > DEEP.rest - 2.4 ? 1 : rising ? 0.25 * (1 - deep.t / DEEP.rise) : 0, deep.mode === 'rest' ? 0.35 : 0.2, dt); spray = Math.max(0, spray - dt / 2.2); R.k.value = rising ? 1 - deep.t / DEEP.rise : 0; R.burst.value = spray; R.o.visible = rising || spray > 0; if (c) { const b0 = T[Math.min(T.length - 1, 9)], along = b0 ? Math.atan2(deep.x - b0[0], deep.z - b0[1]) : deep.yaw; R.o.position.set(c[0], o.level + 0.06, c[1]); back.position.set(c[0], o.level - 2 + 1.75 * lift, c[1]); back.rotation.set(0.16 * (1 - lift), along, 0.1 * Math.sin(E.time.value * 1.3)); } back.visible = lift > 0.02 && !!c;
      // Last of all the tail: up, a moment, and down without a splash.
      const since = deep.mode === 'rest' ? DEEP.rest - deep.t : 0, up = smooth(1.9, 3.3, since) * smooth(6.6, 4.3, since); tail.o.visible = up > 0.01 && T.length > 12; if (tail.o.visible) { const [tx, tz] = T[Math.min(T.length - 1, 13)], a = Math.atan2(T[6][0] - tx, T[6][1] - tz), dip = smooth(3.6, 6.4, since); tail.g.position.set(tx + Math.sin(a) * dip * 2, o.level - 4.6 + 4.7 * up, tz + Math.cos(a) * dip * 2); tail.g.rotation.set(0, a, 0); tail.o.rotation.x = -Math.PI / 2 + 0.5 - dip * 1.1; if (o.live && Math.floor(since * 2.5) !== Math.floor((since - dt) * 2.5)) water.ring(tx, tz, 3.4, 1.8, 0.45, 0.02); }
      // You, seen from outside.
      if (!o.riding && o.pace > 0.25) face = Math.atan2(o.vx, o.vz); else if (o.riding || !you.g.visible) face = o.yaw; you.g.visible = !o.riding && view.k > 0.3; if (you.g.visible) you.update(dt, { x: o.x, y: o.y, z: o.z, yaw: face }, o.pace); return line;
    },

    lift(dt, p, l, fov, roll, wide) {
      const o = who, k = this.k; if (!k || !o) { yaw = null; hole.k.value = E.clear.value = 0; return null; } if (yaw === null) { yaw = o.yaw; away = o.riding ? VIEW.ride[0] : VIEW.foot; } const d = o.yaw - yaw; yaw += Math.atan2(Math.sin(d), Math.cos(d)) * (1 - Math.exp(-dt / (o.riding ? 0.85 : 0.08)));
      away = damp(away, (o.riding ? lerp(...VIEW.ride, smooth(3, 20, Math.abs(o.v))) : VIEW.foot) * (wide ? 1 : 1.15), 0.6, dt); const gx = deep.x - o.x, gz = deep.z - o.z, gd = Math.hypot(gx, gz) || 1; heed = damp(heed, deep.out ? smooth(VIEW.heed, VIEW.heed * 0.5, gd) : 0, 0.9, dt); look = damp(look, deep.mode === 'rest' && deep.t > DEEP.rest - 6.4 && gd < 26 ? 1 : 0, 0.8, dt); const s = Math.sin(yaw), c = Math.cos(yaw), far = away + VIEW.back * heed + VIEW.tail * look, flat = Math.cos(VIEW.pitch) * far, ahead = (o.riding ? 1.7 + clamp(Math.abs(o.v) * 0.3, 0, 4) : 1.6) * (1 - 0.8 * heed); q.set(o.x + s * ahead + gx / gd * (VIEW.lean * heed + 4 * look), o.y + 0.9, o.z + c * ahead + gz / gd * (VIEW.lean * heed + 4 * look)); o3.set(q.x - s * flat, q.y + Math.sin(VIEW.pitch) * far, q.z - c * flat);
      P.copy(p).lerp(o3, k); P.y = lerp(p.y, o3.y, smooth(0, 0.8, view.k)); L.copy(l).lerp(q, smooth(0, 0.7, view.k)); out.fov = lerp(fov, wide ? VIEW.fov : VIEW.fovTall, k); out.roll = roll * (1 - k); hole.at.value.set(o.x, o.y + 0.9, o.z); hole.k.value = smooth(0.45, 1, view.k); E.clear.value = k; return out;
    },
    text: () => ({ view: +view.k.toFixed(2), ups: view.times, deep: { mode: deep.mode, x: +deep.x.toFixed(1), z: +deep.z.toFixed(1), heard: +deep.heard.toFixed(2), turned: deep.turned, hits: deep.hits, off: who ? +Math.hypot(who.x - deep.x, who.z - deep.z).toFixed(1) : null } }),
  };
}
