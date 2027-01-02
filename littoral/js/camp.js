// Yuen Chau Tsai, where the night is held back for a while. The street,
// the props and the van come from meshmoor at three levels of detail; the
// slab, the pier and everything that makes the van a home are built in code.
// Camp space: x along the road, z out to sea, y up, from one corner stone.
import * as THREE from 'three/webgpu';
import { attribute, cameraPosition, float, floor, fract, mix, positionGeometry, positionWorld, smoothstep, texture, vec2, vec3 } from 'three/tsl';
import { CALM, CAMP, clamp, damp, hash, smooth } from './config.js';
import { AWN, CHAIR, K, LANTERN, POT, awningKit, camperMaterials, casing, curtains, groundKit, makeSteam, roofLoad, tableKit, washing } from './camper.js';
import { Mesher, bar, block, loft, roadFrame } from './geo.js';
import { ACTS } from './life.js';
import { Batch, LightSets, Models, PROPS, SHOPS, VAN, falloff, propFile, shopFiles, standIn, streetMaterials } from './models.js';
import { U } from './uniforms.js';
import { INSIDE } from './van.js';
import { makePaint, skin } from './vanshell.js';
import { makeWater } from './water.js';

const [VX, VZ] = CAMP.van, PI = Math.PI;
// Van space -> camp space. The van points up the coast, its right side to the sea.
const van = ([x, y, z]) => [VX + z, y, VZ - x];

// Where things stand: [x, z, turn], all fronts are +z before turning.
export const STREET = { electronics: [-9, 1.2, 0], sushi: [-1.3, 1.2, 0], dessert: [5.4, 1.7, 0], gym: [11.8, 1.2, 0], ktv: [26, 7.4, -PI / 2], icecream: [26.4, 15.3, -PI / 2] };
export const THINGS = { door: [-15.8, 37.2, PI], phone_booth: [-18.2, 9.4, PI / 2], tv: [-6.3, 17.5, 2.5], vending: [17.3, 4.6, 0], bench: [5.2, 21.4, 0], slide: [18.6, 19.6, -2.2], carousel_horse: [12.4, 18.6, -0.9], floor_lamp: [-0.7, 16.0, 0] };
const SIZE = { electronics: [6, 7], sushi: [6.2, 7.6], dessert: [5.1, 6.3], gym: [6, 7], ktv: [6, 8], icecream: [4.6, 5.3] };

// Things to do: where to stand for it, what to look at, from how far.
const at = (x, z, look, r = 2.4) => ({ x, z, look, r });
const shop = (id, d, out) => { const [x, z, t] = STREET[id], s = Math.sin(t), c = Math.cos(t), p = (l, e, y) => [x + l * c + e * s, y, z - l * s + e * c], a = p(d, out + 1.5, 0), b = p(d, out, 1.5); return at(a[0], a[2], b, 2.5); };
export const SPOTS = [
  { ...at(-7.1, 12.9, van([0, 1.3, -2.3])), acts: ['lamp'] },
  { ...at(-6.5, 14.7, van([-0.95, 1.75, -2.1])), acts: ['awning'] },
  { ...at(-3.6, 16.5, van([-2.05, 0.75, -0.6])), acts: ['table', 'cook', 'eat'] },
  { ...at(-7.9, 15.7, van([-1.5, 0.5, -4.42])), acts: ['laundry'] },
  { ...at(-5.9, 16.5, van([-2.05, 0.45, -2.72])), acts: ['beer'] },
  { ...at(-2.5, 16.6, van([-2.1, 0.55, CHAIR[1]])), acts: ['sit'], seat: van([CHAIR[0] + 0.04, 0, CHAIR[1]]), view: [-7, 1.0, 60] },
  { ...at(-0.9, 17.5, [-0.7, 1.3, 16.0]), acts: ['stand'] },
  { ...at(5.2, 20.2, [5.2, 0.5, 21.4]), acts: ['bench'], seat: [5.2, 0, 21.5], view: [5.2, 1.0, 60] },
  { ...at(-16.4, 9.4, [-18.1, 1.35, 9.4]), acts: ['call'] },
  { ...at(17.3, 6.4, [17.3, 1.1, 4.7]), acts: ['cocoa'] },
  { ...at(-5.6, 16.4, [-6.2, 0.55, 17.4]), acts: ['tv'] },
  { ...at(11.4, 17.2, [12.4, 1.1, 18.6], 2.3), acts: ['horse'] },
  { ...at(19.9, 20.9, [18.9, 0.9, 19.9], 2.3), acts: ['slide'] },
  { ...at(-15.8, 35.4, [-15.8, 1.2, 37.2]), acts: ['door'] },
  { ...shop('electronics', 1.4, 3.7), acts: ['electronics'] }, { ...shop('sushi', 0, 4.2), acts: ['sushi'] }, { ...shop('dessert', 1.2, 3.2), acts: ['dessert'] },
  { ...shop('gym', 0.9, 3.6), acts: ['gym'] }, { ...shop('ktv', 0, 4.3), acts: ['ktv'] }, { ...shop('icecream', 0, 2.8), acts: ['icecream'] },
  { ...at(-1.2, 14.5, van([-0.87, 1.3, 1.0]), 1.9), acts: ['leave'] },
];
export const PLAN = ['lamp', 'awning', 'laundry', 'table', 'cook', 'eat', 'stand', 'sit']; // what ?auto does with the night

const around = ([x, z, t = 0], w, d) => { const s = Math.abs(Math.sin(t)), c = Math.abs(Math.cos(t)), a = (w * c + d * s) / 2, b = (w * s + d * c) / 2; return [x - a, z - b, x + a, z + b]; };
export const SOLID = {
  floors: [[CAMP.x[0] + 0.5, CAMP.z[0] + 0.3, CAMP.x[1] - 0.5, CAMP.z[1] - 0.45], [CAMP.pier[0] + 0.3, CAMP.z[1] - 1, CAMP.pier[1] - 0.3, CAMP.pier[2] - 0.5]],
  boxes: [
    ...SHOPS.map((id) => around(STREET[id], ...SIZE[id])), around([VX - 0.1, VZ, PI / 2], 1.78, 4.5), around(THINGS.phone_booth, 1, 1), around(THINGS.vending, 1, 0.65), around(THINGS.tv, 0.7, 0.5), around(THINGS.bench, 1.4, 0.5),
    around(THINGS.slide, 0.6, 1.7), around(THINGS.carousel_horse, 0.5, 1.1), around(THINGS.floor_lamp, 0.34, 0.34), around([-15.8, 37.2], 1.1, 0.3),
  ],
  table: [[-4.15, 14.35, -3.05, 14.95], [-5.25, 14.4, -4.75, 14.95], [-2.97, 14.4, -2.43, 14.95]], // only once it is unfolded
};
const BOLLARDS = Array.from({ length: 14 }, (_, i) => CAMP.x[0] + 1 + i * 4.54).filter((x) => x < CAMP.pier[0] - 0.4 || x > CAMP.pier[1] + 0.4).map((x) => [x, CAMP.z[1] - 0.35]);
// They go out from both ends towards the van, so the time left can be seen.
const ORDER = BOLLARDS.map((b, i) => [Math.abs(b[0] - VX), i]).sort((a, b) => a[0] - b[0]).map((v) => v[1]);

export class Camp {
  constructor(scene, route, M, noise, pool) {
    Object.assign(this, { scene, route, M, pool, noise, on: false, level: -1, built: new Map() });
    const p = route.place(CAMP.s, CAMP.u, CAMP.lift, {}); this.A = { x: p.x, y: p.y, z: p.z }; this.phi = Math.atan2(-p.fz, p.fx);
    const g = this.g = new THREE.Group(); g.rotation.y = this.phi; g.visible = false; scene.add(g);
    this.models = new Models(); this.sets = new LightSets();
    this.mats = { ...streetMaterials(this.sets, noise), ...camperMaterials(noise) };
    this.index = Object.fromEntries([...SHOPS.flatMap((id) => [`${id}_shell`, `${id}_interior`]), ...PROPS].map((id, i) => [id, i]));
    this.street = new THREE.Group(); this.here = new THREE.Group(); g.add(this.street, this.here); this.here.visible = false;
    this.slab(); this.vanGear(); this.tarmac();
    this.water = makeWater(noise); this.water.mesh.position.y = this.water.mirror.target.position.y = CAMP.water - CAMP.lift; g.add(this.water.mesh, this.water.mirror.target);
    this.slots = pool.map((l) => ({ l, key: '', k: 0 })); this.v = new THREE.Vector3(); this.c = new THREE.Color();
    this.show(0); this.spot = null; this.orbit = 0; this.postcard = false; this.auto = null; this.sizzle = 0; this.look = { x: 0, y: 0, z: 0 };
  }

  mesh(m, mat, parent, mirror = true) { const o = new THREE.Mesh(m instanceof Mesher || m instanceof Batch ? m.build() : m, mat); o.userData.mirror = mirror; o.layers.set(INSIDE); parent.add(o); return o; }

  slab() {
    const [x0, x1] = CAMP.x, [z0, z1] = CAMP.z, W = x1 - x0, D = z1 - z0, N = [W * 2, D * 2];
    this.pools = new THREE.DataTexture(new Uint16Array(N[0] * N[1] * 4), ...N, THREE.RGBAFormat, THREE.HalfFloatType); this.pools.magFilter = this.pools.minFilter = THREE.LinearFilter; this.pools.size = N; this.pools.needsUpdate = true;
    const m = this.mats.slab = new THREE.MeshStandardNodeMaterial({ metalness: 0 }), P = positionGeometry, tile = fract(P.xz.div(1.5)), joint = smoothstep(0.02, 0.008, tile.x.min(tile.y)), n = texture(this.noise, P.xz.mul(0.071)), f = texture(this.noise, P.xz.mul(0.6)), id = floor(P.xz.div(1.5));
    const wet = smoothstep(0.6, 0.72, n.r), light = texture(this.pools, vec2(P.x.sub(x0).div(W), P.z.sub(z0).div(D))), bay = (a, b, w) => smoothstep(w, w - 0.02, a.sub(b).abs());
    const paint = bay(P.z, 23.05, 0.07).max(bay(P.x, x0 + 1.2, 0.07)).mul(smoothstep(0.2, 0.5, f.g));
    const tone = mix(vec3(0.13, 0.122, 0.112), vec3(0.1, 0.1, 0.104), texture(this.noise, id.mul(0.0377)).level(0).b).mul(f.g.mul(0.5).add(0.72)).mul(joint.mul(-0.55).add(1)).mul(wet.mul(-0.42).add(1));
    const albedo = mix(tone, vec3(0.5, 0.33, 0.05), paint.mul(0.8)).mul(light.a.oneMinus());
    m.colorNode = albedo; m.roughnessNode = mix(f.r.mul(0.25).add(0.6), float(0.12), wet);
    const eye = cameraPosition.sub(positionWorld).normalize(), rise = float(1).sub(eye.y.abs()).pow(4);
    m.emissiveNode = albedo.mul(light.rgb).mul(CAMP.gain / PI).add(U.sky.mul(0.55).add(light.rgb.mul(0.1)).mul(wet).mul(rise.mul(0.5).add(0.03)));
    const top = new Mesher(), side = new Mesher(), lamp = new Mesher(), C = [0.15, 0.148, 0.14], WOOD = [0.17, 0.115, 0.07];
    top.quad([x0, 0, z1], [x1, 0, z1], [x1, 0, z0], [x0, 0, z0], [1, 1, 1]);
    block(side, (x0 + x1) / 2, -1.5, (z0 + z1) / 2, W, 3, D, C, 'td');
    for (const z of [z1 - 0.08, z0 + 0.08]) block(side, (x0 + x1) / 2, 0.06, z, W, 0.12, 0.2, C, 'd');
    block(side, x1 - 0.1, 0.06, (z0 + z1) / 2, 0.2, 0.12, D, C, 'd');
    BOLLARDS.forEach(([x, z], i) => { block(side, x, 0.26, z, 0.2, 0.52, 0.2, [0.06, 0.07, 0.075], 'd'); block(lamp, x, 0.57, z, 0.17, 0.1, 0.17, [ORDER.indexOf(i), 0, 0]); block(side, x, 0.635, z, 0.23, 0.03, 0.23, [0.06, 0.07, 0.075]); });
    const [a, b, e] = CAMP.pier, c = (a + b) / 2; // pier
    for (let z = z1, i = 0; z < e; z += 0.3, i++) block(side, c + (hash(i, 321) - 0.5) * 0.06, -0.05, z + 0.14, b - a, 0.07, 0.27, WOOD.map((v) => v * (0.75 + hash(i, 322) * 0.6)), 'd');
    for (const x of [a + 0.15, b - 0.15]) { bar(side, [x, -0.16, z1], [x, -0.16, e], 0.16, WOOD); for (let z = z1 + 2; z < e; z += 4.1) bar(side, [x, -3, z], [x, 0.5, z], 0.2, WOOD); }
    for (const x of [a + 0.15, b - 0.15]) block(lamp, x, 0.56, z1 + 2 + 4.1 * 3, 0.15, 0.13, 0.15, [0, 0, 0]);
    const glow = this.mats.mark = new THREE.MeshBasicNodeMaterial(), nth = attribute('color', 'vec3').x, left = K.hold.mul(BOLLARDS.length), near = smoothstep(nth.sub(0.25), nth.add(0.25), left);
    glow.colorNode = vec3(1, 0.55, 0.2).mul(near.mul(3.4).add(0.05));
    this.top = this.mesh(top, m, this.g); this.mesh(side, this.mats.kit, this.g); this.mesh(lamp, glow, this.g);
  }

  // The carriageway has a mirror of its own. While parked it is swapped for
  // plain wet tarmac, so only one mirror is ever paid for.
  tarmac() {
    const m = new Mesher(), { P } = roadFrame(this.route, this.A), c = Math.cos(this.phi), s = Math.sin(this.phi), L = ([x, y, z]) => [x * c - z * s, y, x * s + z * c];
    for (let k = -18; k < 40; k++) { const a = CAMP.s + k * 10, q = [L(P(a, -5.75)), L(P(a, 5.75)), L(P(a + 10, 5.75)), L(P(a + 10, -5.75))]; m.quad(...q, [0.05, 0.05, 0.054]); for (const u of [-5.3, 5.3]) { const e = [L(P(a, u - 0.08, 0.01)), L(P(a, u + 0.08, 0.01)), L(P(a + 10, u + 0.08, 0.01)), L(P(a + 10, u - 0.08, 0.01))]; m.quad(...e, [0.3, 0.3, 0.27]); } }
    this.mesh(m, this.mats.kit, this.here, false);
  }

  vanGear() {
    const v = this.van = new THREE.Group(), M = this.mats; v.position.set(VX, 0, VZ); v.rotation.y = PI / 2; this.here.add(v);
    this.load = new THREE.Group(); this.mesh(roofLoad(), M.kit, this.load); this.mesh(curtains(), M.drape, this.load); v.add(this.load); // goes with the van
    const fixed = groundKit(), crate = THINGS.tv, still = new Mesher(); this.mesh(fixed, M.kit, v); this.mesh(casing(), M.kit, v);
    block(still, crate[0], 0.16, crate[1], 0.62, 0.32, 0.46, [0.2, 0.12, 0.06]); this.mesh(still, M.kit, this.here);
    const A = awningKit(); this.awning = new THREE.Group(); this.awning.position.set(AWN.x, AWN.y, 0); v.add(this.awning); this.mesh(A.cloth, M.sail, this.awning); this.mesh(A.bulbs, M.bulb, this.awning);
    this.poles = this.mesh(A.poles, M.kit, v); this.table = this.mesh(tableKit(), M.kit, v); this.mesh(washing(), M.cloth, v).frustumCulled = false;
    const wick = new Mesher(), cans = this.cans = []; block(wick, LANTERN[0], LANTERN[1], LANTERN[2], 0.06, 0.09, 0.06, [1, 0.56, 0.2]); this.wick = this.mesh(wick, M.bulb.clone(), v); this.wick.material.colorNode = vec3(1, 0.56, 0.2).mul(4);
    for (const [x, z] of [[-1.92, -0.06], [-2.18, 0.32]]) { const m = new Mesher(); block(m, x, 0.735, z, 0.062, 0.115, 0.062, [0.45, 0.33, 0.08]); cans.push(this.mesh(m, M.kit, v)); }
    this.steam = makeSteam(this.noise, U.campRight); this.steam.position.set(...POT); this.steam.rotation.y = 0; this.steam.userData.mirror = false; this.steam.layers.set(INSIDE); v.add(this.steam);
    this.pose = { awning: 0, table: 0 }; this.dress(0);
  }

  // The van's skin, for the parked van and for the one seen from behind on the
  // road: L2 near model, L1 far model without its wheels, L0 the built one.
  dress(level) {
    const near = level > 1 && this.models.near(VAN), far = !near && this.models.pick(VAN, 1), M = this.mats, g = new THREE.Group(); this.vanLevel = near ? 2 : far ? 1 : 0;
    const src = near || far, one = (kind, mat) => { const b = new Batch(); for (const p of src.parts) if (p.kind === kind) b.add(p, [0, 0], 0); if (b.i.length) this.mesh(b, mat, g); };
    if (src) { one('solid', M.van); one('glass', M.glass); one('glow', M.glow); }
    else {
      const s = skin(), dark = new THREE.MeshStandardNodeMaterial({ color: 0x0b0b0c, roughness: 0.5 }), rim = new Mesher();
      for (const a of [1.25, -1.25]) for (const d of [0.76, -0.76]) { loft(rim, [[a, 0.33, d - 0.11, 0.001, 0.001], [a, 0.33, d - 0.11, 0.33, 0.33], [a, 0.33, d + 0.11, 0.33, 0.33], [a, 0.33, d + 0.11, 0.001, 0.001]], [0.02, 0.02, 0.022], 16); block(rim, a, 0.33, d + Math.sign(d) * 0.11, 0.2, 0.2, 0.02, [0.3, 0.3, 0.3]); }
      this.mesh(rim.build().rotateY(PI / 2), M.kit, g); this.mesh(s.body, makePaint(), g); this.mesh(s.glass, dark, g); this.mesh(s.trim, dark, g);
    }
    if (this.skin) this.van.remove(this.skin); this.skin = g; this.van.add(g); this.reflect(this.on);
  }
  // For the chase view: the far shell with its wheels cut out, so the turning
  // ones can stay, and the same luggage and curtains as at the camp.
  farSkin() {
    const far = this.models.pick(VAN, 1); if (!far) return null;
    const b = new Batch(), wheel = (p, i) => Math.abs(p.pos[i * 3]) > 0.58 && Math.hypot(Math.abs(p.pos[i * 3 + 2]) - 1.25, p.pos[i * 3 + 1] - 0.33) < 0.345;
    for (const p of far.parts) if (p.kind === 'solid') { const idx = []; for (let i = 0; i < p.idx.length; i += 3) { const t = p.idx.slice(i, i + 3); if (!t.every((k) => wheel(p, k))) idx.push(...t); } b.add({ ...p, idx }, [0, 0], 0); }
    const g = this.load.clone(true); g.traverse((o) => o.layers.set(0)); g.add(new THREE.Mesh(b.build(), this.mats.van)); return g;
  }

  // Merge the street at one level. Same four materials at every level.
  build(level) {
    const solid = new Batch(), glow = new Batch(), glass = new Batch(), horse = new Batch(), g = new THREE.Group(); let used = 0, want = 0;
    const put = (src, where, set) => { for (const p of src.parts) (p.node === 'horse' && level > 1 ? horse : { solid, glow, glass }[p.kind]).add(p, where, set); };
    for (const id of SHOPS) {
      const files = shopFiles(id).map((f) => this.models.pick(f, level)); want += 3; used += files.filter(Boolean).length;
      if (!files[0]) { put(standIn(id), STREET[id], this.index[`${id}_shell`]); continue; }
      files.forEach((f, i) => f && put(f, STREET[id], this.index[`${id}_${i === 1 ? 'interior' : 'shell'}`]));
    }
    for (const id of PROPS) { const f = this.models.pick(propFile(id), level), w = id === 'tv' ? [...THINGS.tv, 0.32] : THINGS[id]; want++; if (f) used++; put(f || standIn(id), w, this.index[id]); }
    for (const [m, mat] of [[solid, 'solid'], [glow, 'glow'], [glass, 'glass']]) if (m.i.length) this.mesh(m, this.mats[mat], g, mat !== 'glass');
    if (horse.i.length) g.horse = this.mesh(horse, this.mats.solid, g);
    g.visible = false; this.street.add(g); this.built.set(level, { g, used, want, tris: [solid, glow, glass, horse].reduce((n, b) => n + b.i.length / 3, 0) });
    return g;
  }

  show(level) {
    if (this.level === level) return;
    if (level >= 0 && !this.built.has(level)) this.build(level);
    for (const [k, v] of this.built) v.g.visible = k === level;
    this.level = level; this.g.visible = level >= 0; this.reflect(this.on);
  }
  rebuild(level) { const old = this.built.get(level); if (old) { this.street.remove(old.g); old.g.traverse((o) => o.geometry?.dispose()); this.built.delete(level); } if (this.level === level) { this.level = -2; this.show(level); } }

  // Light metadata: two lamps per piece for the piece itself, and all of them
  // once, slowly, into the puddle of light each one leaves on the ground.
  light() {
    const S = this.sets, M = this.models; S.list.length = 0;
    for (const id of SHOPS) { const [a, b] = shopFiles(id).map((f) => M.near(f)); if (a) S.put(this.index[`${id}_shell`], a.lights, STREET[id]); if (b) S.put(this.index[`${id}_interior`], b.lights, STREET[id]); }
    for (const id of PROPS) { const f = M.near(propFile(id)); if (f) S.put(this.index[id], f.lights, id === 'tv' ? [...THINGS.tv, 0.32] : THINGS[id]); }
    const [w, d] = this.pools.size, data = this.pools.image.data, H = THREE.DataUtils.toHalfFloat, indoor = new Set(SHOPS.map((id) => this.index[`${id}_interior`])), lamp = this.index.floor_lamp, list = S.all.filter((l) => l.set !== lamp), cabin = M.near(VAN)?.lights.find((l) => l.name === 'light_4'); this.cabin = cabin ?? { cd: 1.5, c: [1, 0.39, 0.095], range: 3 };
    const feet = [...SOLID.boxes.slice(0, 7)];
    for (let j = 0; j < d; j++) for (let i = 0; i < w; i++) {
      const x = CAMP.x[0] + (i + 0.5) / 2, z = CAMP.z[0] + (j + 0.5) / 2; let r = 0, g = 0, b = 0, dark = 0;
      for (const l of list) { const dx = l.p[0] - x, dz = l.p[2] - z, y = l.p[1], d2 = dx * dx + dz * dz + y * y; if (d2 > l.range * l.range * 1.7) continue; const n = Math.sqrt(d2), cone = smooth(l.cut, l.cut + 0.14, -(dx * l.aim[0] + y * l.aim[1] + dz * l.aim[2]) / n), k = l.cd * y / n * falloff(d2, l.range * 1.3) * cone * (indoor.has(l.set) ? 0.45 : 1); r += l.c[0] * k; g += l.c[1] * k; b += l.c[2] * k; }
      for (const [a, e, p, q] of feet) { const o = Math.hypot(Math.max(a - x, 0, x - p), Math.max(e - z, 0, z - q)); dark = Math.max(dark, 0.72 * (1 - smooth(0, 0.9, o))); }
      const o = (j * w + i) * 4; data[o] = H(r); data[o + 1] = H(g); data[o + 2] = H(b); data[o + 3] = H(dark);
    }
    this.pools.needsUpdate = true;
  }

  reflect(on) { this.g.traverse((o) => { if (!o.isMesh || o === this.water?.mesh) return; if (on && o.userData.mirror !== false) o.layers.enable(0); else o.layers.set(INSIDE); }); }
  place(origin) { this.g.position.set(this.A.x - origin.x, this.A.y - origin.y, this.A.z - origin.z); this.g.updateMatrixWorld(true); }
  world([x, y, z], out = {}) { const c = Math.cos(this.phi), s = Math.sin(this.phi), g = this.g.position; out.x = g.x + x * c + z * s; out.y = g.y + y; out.z = g.z - x * s + z * c; return out; }

  // While driving: nothing, boxes, or far models. Never the near ones.
  approach(s) { const d = CAMP.s - s; this.show(d > CAMP.box ? -1 : d > CAMP.far || this.models.got.size < 9 ? 0 : 1); }

  // Somebody has left the lights on: one glow per shop, through the fog.
  beacon(s, H) {
    const k = smooth(900, 160, CAMP.s - s); if (k <= 0 || this.on) return; const p = {};
    for (const [x, y, z, size, r, g, b] of [[-9, 3, 5.2, 7, 0.5, 0.42, 0.8], [-1.3, 2.3, 5.4, 6, 1, 0.5, 0.16], [5.4, 2.5, 5.4, 6, 1, 0.55, 0.22], [22, 4.4, 7.4, 11, 0.9, 0.26, 0.66], [24, 2.3, 15.3, 5, 1, 0.58, 0.3], [-3, 1.8, 14.4, 4, 1, 0.45, 0.13]]) { this.world([x, y, z], p); H.add(p.x, p.y, p.z, size, r * 0.9 * k, g * 0.9 * k, b * 0.9 * k, 0.05); }
  }

  async fetch(ready) { await this.models.fetch(true); this.rebuild(1); ready?.(); await this.models.fetch(false); this.full = true; if (this.on) this.upgrade(); }
  upgrade() { this.rebuild(2); this.show(2); this.light(); this.dress(2); }

  enter() {
    this.on = true; this.here.visible = true; this.upgrade(); this.ready = this.full; this.water.mesh.visible = true; this.reflect(true);
    for (const s of this.slots) Object.assign(s, { key: '', k: 0, keep: [s.l.distance, s.l.decay] });
    Object.assign(this.pose, { awning: 0, table: 0 }); for (const k of ['lamp', 'hung', 'steam', 'fire', 'bulbs', 'stand']) K[k].value = 0; K.hold.value = 1;
    for (const c of this.cans) c.visible = false; this.spot = null; this.postcard = false; this.auto = null; this.ended = false;
  }
  leave() {
    if (!this.on) return; this.on = false; this.here.visible = this.water.mesh.visible = false; this.reflect(false);
    for (const s of this.slots) { [s.l.distance, s.l.decay] = s.keep; s.l.intensity = 0; } K.lamp.value = 0; this.show(-1);
  }

  warm(on) { this.show(on ? 0 : -1); this.here.visible = this.water.mesh.visible = on; this.g.traverse((o) => { if (o.isMesh && o.geometry.index) { if (on) { o.userData.cull = o.frustumCulled; o.frustumCulled = false; } else o.frustumCulled = o.userData.cull ?? o.frustumCulled; } }); }

  // Nearest thing in front of the walker that can be done, or cannot yet.
  seek(w, life) {
    let best = null, score = 1e9;
    for (const s of SPOTS) {
      const dx = s.look[0] - w.x, dz = s.look[2] - w.z, d = Math.hypot(dx, dz); if (d > s.r) continue;
      const turn = Math.abs(Math.atan2(Math.sin(Math.atan2(dx, dz) - w.yaw), Math.cos(Math.atan2(dx, dz) - w.yaw))); if (turn > 0.75) continue;
      const id = s.acts.find((a) => a === 'leave' || life.why(a) !== '做過了'); if (!id) continue;
      const k = turn * 1.6 + d * 0.5; if (k < score) { score = k; best = { s, id, why: id === 'leave' ? '' : life.why(id) }; }
    }
    return best;
  }

  // Real lights follow what is switched on, then whatever lamp is closest.
  lamps(dt, life, w) {
    const own = [], n = this.slots.length, add = (key, p, c, cd, r = 9) => { if (cd > 0.01) own.push({ key, p, c, cd, r }); }, warm = [1, 0.47, 0.15], flick = 0.94 + 0.06 * Math.sin(U.time.value * 11) * Math.sin(U.time.value * 7.3);
    add('cabin', van([0, 1.72, -0.7]), this.cabin.c, this.cabin.cd * 3.4 * K.lamp.value, this.cabin.range * 2);
    add('bulbs', van([-2.1, 1.72, -0.6]), warm, 1.6 * K.bulbs.value, 9); add('wick', van([LANTERN[0], LANTERN[1] + 0.14, LANTERN[2]]), warm, 1.1 * this.pose.table * flick, 6); add('fire', van([POT[0] - 0.12, 0.78, POT[2]]), [0.35, 0.5, 1], 0.9 * K.fire.value * flick, 2.5);
    const lamp = this.sets.list[this.index.floor_lamp * 2]; if (lamp) { add('stand', lamp.p, lamp.c, lamp.cd * 0.9 * K.stand.value, 8); this.sets.col.array[this.index.floor_lamp * 2].set(lamp.c[0] * lamp.cd * K.stand.value, lamp.c[1] * lamp.cd * K.stand.value, lamp.c[2] * lamp.cd * K.stand.value, lamp.cut); }
    const rest = this.sets.all.filter((l) => l !== lamp).map((l) => ({ key: l.p.join(), p: l.p, c: l.c, cd: l.cd * 1.4, r: l.range * 1.5, d: l.cd / (1 + (l.p[0] - w.x) ** 2 + (l.p[2] - w.z) ** 2) })).sort((a, b) => b.d - a.d), want = [...own, ...rest].slice(0, n), by = new Map(want.map((l) => [l.key, l]));
    for (const s of this.slots) { if (by.has(s.key)) { s.to = by.get(s.key); by.delete(s.key); } else s.to = null; }
    for (const s of this.slots) if (!s.to && s.k < 0.03 && by.size) { const [key, l] = by.entries().next().value; by.delete(key); s.key = key; s.to = s.at = l; s.k = 0; }
    for (const s of this.slots) { if (s.to) s.at = s.to; s.k = damp(s.k, s.to ? 1 : 0, 0.22, dt); if (!s.at) { s.l.intensity = 0; continue; } this.world(s.at.p, s.l.position); s.l.color.setRGB(...s.at.c); s.l.intensity = s.at.cd * CAMP.gain * s.k; s.l.distance = s.at.r; s.l.decay = 2; }
  }

  halos(H, life) {
    const p = {}, add = (q, size, c, k, ring = 0.03) => { this.world(q, p); H.add(p.x, p.y, p.z, size, c[0] * k, c[1] * k, c[2] * k, ring); }, warm = [1, 0.5, 0.18];
    if (this.pose.table > 0.9) add(van(LANTERN), 1.5, warm, 0.22); if (K.bulbs.value > 0.05) for (const z of [-1.6, -0.6, 0.4]) add(van([-3.2, 1.9, z]), 1.5, warm, 0.09 * K.bulbs.value);
    BOLLARDS.forEach(([x, z], i) => { if (K.hold.value * BOLLARDS.length > ORDER.indexOf(i)) add([x, 0.58, z], 1.3, warm, 0.3); });
    for (const l of this.sets.all) { if (H.n > H.max - 2) break; if (l.cut > -1 || (l.set === this.index.floor_lamp && !K.stand.value)) continue; add(l.p, 1.5 + l.cd * 0.16, l.c, 0.05 + l.cd * 0.012); }
  }

  update(dt, S, life, w, H) {
    const D = life.done, busy = life.busy?.id, part = busy ? life.busy.t / ACTS[busy].t : 0, ease = (v) => v * v * (3 - 2 * v), go = (k, id) => { const to = D[id] ? 1 : busy === id ? ease(part) : 0; this.pose[k] = Math.max(0.0001, dt ? damp(this.pose[k], to, 0.08, dt) : to); return this.pose[k]; };
    const a = go('awning', 'awning'); this.awning.scale.x = Math.max(0.03, a); this.poles.position.x = AWN.x - AWN.out * a + 0.06; this.poles.scale.y = (AWN.y - AWN.drop) * smooth(0.5, 1, a) + 0.001; this.poles.visible = a > 0.5;
    const t = go('table', 'table'); this.table.scale.y = Math.max(0.05, t); this.wick.visible = t > 0.85; this.cans.forEach((c, i) => { c.visible = t > 0.85 && life.cans > i; });
    const K0 = (k, v, tau = 0.35) => { K[k].value = damp(K[k].value, v, tau, dt); };
    const heat = busy === 'cook' ? 1 : D.cook && !D.eat ? 0.8 : D.eat ? 0.16 : 0;
    K0('lamp', D.lamp ? 1 : 0); K0('bulbs', D.awning ? 1 : 0, 0.6); K0('stand', D.stand ? 1 : 0); K0('fire', busy === 'cook' ? 1 : 0, 0.2); K0('steam', busy === 'cook' ? smooth(0.2, 0.8, part) : heat, 0.6); K.hold.value = life.on ? life.night : 0; K.hung.value = D.laundry ? 9 : busy === 'laundry' ? part * 5.2 : 0;
    const r = U.camRight.value, yaw = this.phi + PI / 2, c = Math.cos(yaw), s = Math.sin(yaw); U.campRight.value.set(r.x * c - r.z * s, r.y, r.x * s + r.z * c);
    const horse = this.built.get(2)?.g.horse; if (horse) horse.position.y = (busy === 'horse' ? 0.1 : 0.035) * Math.sin(S.time * (busy === 'horse' ? 3.1 : 0.9));
    if (life.rest) this.sitting = SPOTS.find((q) => q.acts[0] === life.rest); else this.sitting = null;
    this.lamps(dt, life, w); this.halos(H, life);
  }

  // From the water: the whole camp and what is left of it underneath.
  aim(dt, cam, w, time, wide) {
    const q = this.look; let yaw, pitch, fov;
    if (this.postcard) {
      this.orbit += dt * (CALM ? 0.02 : 0.05); const a = 0.25 + Math.sin(this.orbit) * 0.42, R = wide ? 29 : 36; this.world([1 + Math.sin(a) * R, 1.0, 12 + Math.cos(a) * R], q);
      const t = this.world([1.5, 0.75, 10], {}); yaw = Math.atan2(t.x - q.x, t.z - q.z); pitch = Math.atan2(t.y - q.y, Math.hypot(t.x - q.x, t.z - q.z)); fov = wide ? 33 : 58;
    } else {
      this.world([w.x, w.eye, w.z], q); const k = CALM ? 0 : 1; yaw = w.yaw + this.phi + Math.sin(time * 0.53) * 0.004 * k; pitch = w.pitch + Math.sin(time * 0.77 + 1) * 0.003 * k; fov = wide ? clamp(2 * Math.atan(Math.tan(0.79) / cam.aspect) * 180 / PI, 46, 72) : 72;
    }
    cam.position.set(q.x, q.y, q.z); cam.rotation.order = 'YXZ'; cam.rotation.set(pitch, yaw + PI, this.postcard || CALM ? 0 : Math.sin(w.step * 0.5) * 0.0025, 'YXZ');
    if (Math.abs(cam.fov - fov) > 0.02) { cam.fov = fov; cam.updateProjectionMatrix(); }
    cam.updateMatrixWorld();
  }
}
