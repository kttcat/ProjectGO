// The places you almost recognise. Positions along the road come from OSM
// (station, plaza, racecourse, university, both mountains); their shapes are
// generic and built in code. Each site is a handful of merged meshes that
// exist from boot and are only shown near the road they belong to.
import * as THREE from 'three/webgpu';
import {
  abs, attribute, cameraPosition, color, exp, float, floor, fract, length, min, mix, normalWorld, positionWorld, smoothstep, step, texture, uv, vec2, vec3,
} from 'three/tsl';
import { LOOK, STALK, clamp, damp, hash } from './config.js';
import { Mesher, bar, block, loft, roadFrame } from './geo.js';
import { Herd, horseGeometry } from './horse.js';
import { HOME } from './signs.js';
import { U } from './uniforms.js';
import { INSIDE } from './van.js';
import { bones } from './vanshell.js';

const CON = [0.2, 0.2, 0.195], DARK = [0.05, 0.055, 0.065], STEEL = [0.16, 0.165, 0.17], TUBE = [1.5, 2.1, 1.9], WARM = [2.6, 1.5, 0.62];
const mul = (c, k) => c.map((v) => v * k);

// Hills beyond the water, in metres from Sha Tin Station (x east, z south).
// Summits are real (Ma On Shan 702 m; the eight of Pat Sin Leng, 489-591 m);
// everything between them is made up.
const PSL = [590, 529, 543, 522, 508, 489, 513, 511];
export const SUMMITS = PSL.map((h, i) => [1700 + i * 330 + (hash(i, 31) - 0.5) * 170, -11650 + i * 42, h]); // west to east
const RIDGES = [
  { tone: 0.0, haze: 0.62, pts: [[9300, -900, 120], [8300, -1500, 330], [7300, -2200, 520], [6900, -2500, 610], [6614, -2906, 702], [6430, -3060, 628], [6250, -3260, 674], [5900, -3700, 520], [5500, -4300, 380], [5300, -5000, 250], [5400, -5900, 120], [5700, -6800, 20]] },
  { tone: 1, haze: 0.8, pts: [[-3600, -11200, 260], [-2300, -11900, 440], [-900, -12100, 560], [300, -12000, 639], [1100, -11800, 520], ...PSL.flatMap((h, i) => [SUMMITS[i], [1865 + i * 330 + (hash(i, 32) - 0.5) * 120, -11630 + i * 42, h - 26 - hash(i, 33) * 44]]), [4700, -11000, 330], [5900, -10300, 200], [7600, -9600, 90]] },
  { tone: 2, haze: 0.45, pts: [[6200, -1200, 60], [5000, -2100, 130], [4300, -3000, 90], [4000, -3900, 55], [4150, -4700, 75], [4300, -5600, 30], [4500, -6400, 8]] },
];

export class Landmarks {
  constructor(scene, route, chunks, noise, home) {
    Object.assign(this, { scene, route, M: chunks.mats, noise, sites: [], sets: [] });
    this.origin = { x: 0, y: 0, z: 0 }; this.p = {}; this.v = new THREE.Vector3(); this.o = new THREE.Object3D();
    this.light = new THREE.PointLight(0xffffff, 0, 90, 1.6); scene.add(this.light);
    this.mats(); this.hills();
    this.station(); this.river(); this.racecourse(); this.carousel(); this.stalker(); this.fold(); this.building(); this.end(home);
  }

  mats() {
    const M = this.M;
    M.ridge = new THREE.MeshBasicNodeMaterial({ fog: false, depthWrite: false, side: THREE.DoubleSide });
    const c = attribute('color', 'vec3'), up = uv().y, n = texture(this.noise, uv().mul(vec2(0.9, 0.5)).add(vec2(U.time.mul(0.0016), 0))).r;
    // Each range stands in its own layer of fog: thick at the water, torn at
    // the shoulder, clear along the crest.
    const veil = exp(up.mul(-3.2)).mul(0.9).add(smoothstep(0.5, 0.95, n).mul(smoothstep(0.85, 0.3, up)).mul(0.75)).add(c.y.mul(0.5)).clamp(0, 0.97);
    const rock = mix(vec3(0.006, 0.008, 0.016), vec3(0.085, 0.085, 0.15), U.dawn.mul(0.8).add(U.dream.mul(0.1)));
    M.ridge.colorNode = mix(rock.mul(c.x.mul(0.35).add(0.8)), mix(U.sky.mul(0.72), U.fogColor.mul(1.1), exp(up.mul(-2.4))).add(vec3(0.5, 0.25, 0.24).mul(U.dawn.pow(2)).mul(0.35)), veil);

    M.horse = new THREE.MeshStandardNodeMaterial({ color: 0x1a120d, roughness: 0.5 });
    const look = cameraPosition.sub(positionWorld).normalize(), rim = float(1).sub(abs(look.dot(normalWorld))).pow(2.5);
    M.horse.emissiveNode = U.fogColor.mul(0.7).add(vec3(0.5, 0.52, 0.45).mul(0.5)).mul(rim).mul(0.5).add(U.fogColor.mul(0.1));
    // Its shadow, thrown forward through the fog by the stand lights.
    M.shade = new THREE.MeshBasicNodeMaterial({ fog: false, side: THREE.DoubleSide, forceSinglePass: true });
    M.shade.colorNode = U.fogColor.mul(mix(float(0.24), float(0.75), smoothstep(40, 170, cameraPosition.sub(positionWorld).length())));
    M.wood = new THREE.MeshStandardNodeMaterial({ roughness: 0.35, metalness: 0.1 }); // carousel horses
    M.wood.emissiveNode = color(0xffb060).mul(0.05);

    // Road that has left the ground. Dissolves before you can touch it.
    M.fold = new THREE.MeshBasicNodeMaterial({ transparent: true, side: THREE.DoubleSide, forceSinglePass: true });
    const p = uv(), u = p.x, far = cameraPosition.sub(positionWorld).length();
    const line = (at, w) => smoothstep(w + 0.05, w, abs(u.sub(at))), dash = step(fract(p.y.div(9)), 2 / 9);
    const paint = min(line(-5.3, 0.1).add(line(5.3, 0.1)).add(line(-1.75, 0.08).add(line(1.75, 0.08)).mul(dash)), 1);
    const pool = exp(p.y.div(20).fract().sub(0.5).mul(3.2).pow(2).negate()).mul(exp(u.sub(1.5).div(5).pow(2).negate()));
    const stone = texture(this.noise, p.mul(vec2(1 / 9, 1 / 13))).g.mul(0.6).add(0.5);
    M.fold.colorNode = mix(vec3(0.05, 0.05, 0.055).mul(stone), vec3(0.62, 0.6, 0.55), paint).mul(mix(color(LOOK.mint), color(LOOK.sodium), step(0.5, fract(p.y.div(40)))).mul(pool).mul(2.6).add(U.sky.mul(0.7)).add(0.05));
    M.fold.opacityNode = smoothstep(34, 90, far).mul(float(1).sub(U.glitch.mul(0.5)));
  }

  // A site: meshes around one anchor, shown while s is inside [from, to].
  site(name, s, from, to) {
    const a = this.route.at(s, {}), g = new THREE.Group(), A = { x: a.x, y: a.y, z: a.z };
    g.visible = false; this.scene.add(g);
    const t = { name, s, from, to, g, A, ...roadFrame(this.route, A) };
    t.add = (m, mat, mirror = true, parent = g) => {
      const o = new THREE.Mesh(m instanceof Mesher ? m.build(mat === this.M.solid) : m, mat);
      if (!mirror) o.layers.set(INSIDE);
      parent.add(o); return o;
    };
    this.sites.push(t);
    return t;
  }

  hills() {
    const m = new Mesher();
    for (const r of [RIDGES[1], RIDGES[0], RIDGES[2]]) {
      const P = [];
      for (let i = 0; i < r.pts.length - 1; i++) for (let k = 0; k < 10; k++) {
        const a = r.pts[i], b = r.pts[i + 1], t = k / 10, e = t * t * (3 - 2 * t), rough = (hash(i * 10 + k, 300 + r.tone) - 0.5) * (r.tone === 2 ? 9 : 26) * (k ? 1 : 0);
        P.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * e + rough]);
      }
      for (let i = 0; i < P.length - 1; i++) {
        const a = P[i], b = P[i + 1], c = [r.tone / 2, r.haze - 0.45, 0];
        m.quad([a[0], -40, a[1]], [b[0], -40, b[1]], [b[0], b[2], b[1]], [a[0], a[2], a[1]], c, [[i / 40 + r.tone, 0], [(i + 1) / 40 + r.tone, 0], [(i + 1) / 40 + r.tone, 1], [i / 40 + r.tone, 1]]);
      }
    }
    const o = this.ridge = new THREE.Mesh(m.build(), this.M.ridge);
    o.frustumCulled = false; o.renderOrder = -9; o.layers.set(INSIDE); o.scale.setScalar(1 / 14); this.scene.add(o);
  }

  station() {
    const t = this.site('station', 120, -200, 640), { put, P } = t, solid = new Mesher(), lum = new Mesher(), far = new Mesher(), RAIL = 21.4, EDGE = 23.1;
    for (let s = -60; s < 560; s += 10) {
      put(solid, s + 5, RAIL + 1, 0.02, 9.6, 0.24, 10.1, [0.1, 0.095, 0.09], 'fbd');
      for (const u of [RAIL - 0.72, RAIL + 0.72]) put(solid, s + 5, u, 0.22, 0.09, 0.17, 10.1, [0.3, 0.27, 0.24], 'fbd');
      for (let k = 0; k < 10; k += 2.5) put(solid, s + k, RAIL, 0.16, 2.5, 0.07, 0.28, mul(CON, 0.75), 'd');
    }
    // Overhead line: masts, arms, and two wires that sag towards each other.
    for (let s = -60; s < 560; s += 50) {
      put(solid, s, RAIL - 2.7, 3.9, 0.24, 7.8, 0.24, STEEL, 'd'); put(solid, s, RAIL - 1, 6.9, 3.6, 0.1, 0.1, STEEL); put(solid, s, RAIL - 1.1, 5.9, 3.2, 0.06, 0.06, STEEL);
      put(solid, s, RAIL - 1.6, 6.35, 0.05, 1, 0.05, STEEL); put(solid, s, RAIL + 0.1, 5.75, 0.2, 0.3, 0.2, [0.28, 0.16, 0.1]);
      for (let k = 0; k < 5; k++) {
        const sag = (x) => 6.85 - 1.1 * (1 - (2 * x - 1) ** 2), a = s + k * 10, b = a + 10;
        bar(solid, P(a, RAIL, 5.55), P(b, RAIL, 5.55), 0.035, DARK); bar(solid, P(a, RAIL, sag(k / 5)), P(b, RAIL, sag((k + 1) / 5)), 0.035, DARK);
        if (k) bar(solid, P(a, RAIL, 5.55), P(a, RAIL, sag(k / 5)), 0.022, DARK);
      }
    }
    // Platform: edge, yellow line, canopy, tubes, benches nobody is on.
    for (let s = -40; s < 210; s += 10) {
      put(solid, s + 5, EDGE + 4.6, 0.62, 9.2, 1.24, 10.05, [0.24, 0.235, 0.22], 'fbd');
      put(lum, s + 5, EDGE + 0.62, 1.25, 0.14, 0.02, 10.05, [0.62, 0.4, 0.03], 'fbd'); put(solid, s + 5, EDGE + 0.1, 1.26, 0.2, 0.03, 10.05, [0.5, 0.5, 0.47], 'fbd');
      put(solid, s + 5, EDGE + 4.4, 5.05, 9.6, 0.24, 10.05, [0.13, 0.14, 0.14], 'fb');
      for (const u of [1.5, 6.6]) put(lum, s + 3, EDGE + u, 4.84, 0.13, 0.07, 4.4, mul(TUBE, hash(s, 41) < 0.14 ? 0.05 : 1), 't');
      for (const u of [2.6, 7.4]) put(solid, s + 9, EDGE + u, 3.1, 0.34, 3.8, 0.34, [0.3, 0.31, 0.3], 'td');
      if (hash(s, 42) > 0.45) { put(solid, s + 5, EDGE + 5, 1.72, 0.5, 0.08, 2.4, [0.22, 0.12, 0.07]); put(solid, s + 5, EDGE + 5, 1.45, 0.3, 0.45, 0.1, STEEL); }
      put(solid, s + 5, EDGE + 9.3, 3, 0.2, 3.9, 10.05, [0.28, 0.29, 0.27], 'fbd');
    }
    for (const s of [20, 90, 160]) { put(lum, s, EDGE + 2.6, 3.75, 2.6, 0.62, 0.1, [0.5, 0.62, 0.6]); put(solid, s, EDGE + 2.6, 4.5, 0.05, 1, 0.05, STEEL); }
    put(lum, 54, EDGE + 2.2, 3.7, 0.72, 0.72, 0.12, [1.7, 1.6, 1.25]); put(solid, 53.9, EDGE + 2.2, 3.82, 0.04, 0.26, 0.16, DARK); put(solid, 53.9, EDGE + 2.31, 3.7, 0.22, 0.04, 0.16, DARK);
    // The plaza: stepped blocks, one lit storey, a sign with nothing on it.
    for (const [s, u, w, h, l] of [[40, 105, 62, 34, 150], [20, 118, 50, 50, 84], [150, 112, 56, 27, 90], [-10, 165, 30, 92, 34], [60, 172, 30, 104, 34], [135, 168, 30, 88, 34], [215, 150, 40, 62, 40]]) {
      const q = [h > 60 ? 0.3 : 0.9, hash(s + 90, 44), h > 60 ? 1 : 0.55]; put(far, s, u, h / 2, w, h, l, q, 'd');
    }
    for (let s = -28; s < 190; s += 6) put(lum, s, 73.7, 6.2, 0.1, 2.6, 4.9, mul([1.5, 1.15, 0.7], 0.35 + hash(s + 40, 45) * 0.75));
    put(lum, 60, 73.6, 29, 0.2, 3.4, 22, [1.5, 0.3, 0.26]); put(solid, 60, 73.5, 29, 0.2, 2.5, 20.8, DARK);
    for (const s of [-34, 114]) put(lum, s, 73.6, 20, 0.15, 26, 0.5, [0.35, 0.9, 1.1]);
    t.add(solid, this.M.solid); t.add(lum, this.M.lum); t.add(far, this.M.wall);
    this.tubes = [0, 40, 80, 120, 160].map((s) => this.spot(s, EDGE + 2, 4.7));

    // Train: six cars, two draws.
    const car = new Mesher(), win = new Mesher(), SIL = [0.42, 0.44, 0.45];
    block(car, 0, 2.5, 0, 3.05, 1.0, 21.4, SIL); block(car, 0, 1.35, 0, 3.05, 1.1, 21.4, SIL); block(car, 0, 3.55, 0, 3.05, 0.9, 21.4, SIL); block(car, 0, 4.12, 0, 2.5, 0.3, 21, mul(SIL, 0.6));
    block(car, 0, 0.62, 0, 2.5, 0.5, 19, DARK); block(car, 0, 1.72, 0, 3.09, 0.22, 21.4, [0.3, 0.05, 0.05]); block(car, 0, 2.5, 0, 2.6, 2.6, 22.4, DARK);
    block(car, 0, 4.7, 4, 1.6, 0.06, 0.06, STEEL); bar(car, [0.3, 4.2, 3], [0, 4.7, 4], 0.06, STEEL);
    for (const x of [1.54, -1.54]) for (let k = -4; k <= 4; k++) { const door = k % 3 === 0; block(win, x, door ? 2.3 : 2.72, k * 2.3, 0.02, door ? 2.0 : 1.02, door ? 1.3 : 1.75, [2.4, 2.35, 1.95]); }
    for (const x of [0.95, -0.95]) { block(win, x, 1.5, 11.22, 0.34, 0.2, 0.05, [9, 8.6, 7]); block(win, x, 1.5, -11.22, 0.34, 0.2, 0.05, [5, 0.2, 0.1]); }
    block(win, 0, 2.9, 11.2, 2.1, 1.1, 0.04, [0.5, 0.52, 0.45]);
    this.cars = [car, win].map((m, i) => { const o = new THREE.InstancedMesh(m.build(!i), i ? this.M.lum : this.M.solid, 6); o.frustumCulled = false; o.visible = false; this.scene.add(o); return o; });
    this.train = { t: -1, s: -999, u: RAIL };
  }

  river() {
    const t = this.site('river', 1500, 900, 1790), { put, P } = t, solid = new Mesher(), lum = new Mesher(), far = new Mesher(), water = new Mesher();
    for (let s = 1290; s < 1740; s += 10) water.quad(P(s, 29, -0.55), P(s, 108, -0.55), P(s + 10, 108, -0.55), P(s + 10, 29, -0.55), [1, 1, 1]);
    t.add(water, this.M.sea, false);
    for (let s = 1290; s < 1740; s += 10) {
      put(solid, s + 5, 168, -1.2, 120, 2.2, 10.1, [0.07, 0.085, 0.06], 'fbd'); put(solid, s + 5, 108.6, -0.9, 1.4, 3, 10.1, CON, 'fbd');
      put(solid, s + 5, 109.4, 1.0, 0.06, 0.06, 10.1, STEEL, 'fbd');
      if (s % 20 === 0) { put(solid, s, 111, 2.2, 0.12, 4.2, 0.12, STEEL, 'd'); put(lum, s, 111, 4.4, 0.5, 0.5, 0.5, mul(WARM, 1.5)); }
    }
    for (let i = 0; i < 13; i++) { const h = 52 + hash(i, 61) * 46; put(far, 1300 + i * 36, 138 + (i % 3) * 30, h / 2, 17, h, 21, [hash(i, 62) > 0.5 ? 1 : 0, hash(i, 63), 1], 'd'); }
    // Low footbridge, three spans.
    for (let k = 0; k < 12; k++) { const u = 30 + k * 6.6, h = 3.2 + 2.1 * Math.sin((k + 0.5) / 12 * Math.PI); put(solid, 1560, u, h, 6.8, 0.5, 3.4, CON); put(solid, 1558.4, u, h + 0.9, 6.8, 0.07, 0.07, STEEL); put(lum, 1558.3, u, h + 0.36, 6.4, 0.06, 0.06, mul(WARM, 0.8)); }
    for (const u of [50, 72]) put(solid, 1560, u, 0, 1.6, 9, 2.6, CON, 'd');
    t.add(solid, this.M.solid); t.add(lum, this.M.lum); t.add(far, this.M.wall);
  }

  racecourse() {
    const t = this.site('race', 2560, 1900, 2960), { put, P } = t, solid = new Mesher(), lum = new Mesher();
    for (let s = 2330; s < 2800; s += 10) {
      put(lum, s + 5, 47, -0.06, 46, 0.1, 10.1, [0.035, 0.075, 0.032], 'fbd'); put(lum, s + 5, 45, 0.0, 17, 0.1, 10.1, [0.13, 0.105, 0.075], 'fbd');
      for (const u of [35.5, 54]) { put(lum, s + 5, u, 1.12, 0.1, 0.1, 10.1, [0.5, 0.52, 0.48], 'fb'); for (const k of [0, 5]) put(lum, s + k, u, 0.55, 0.07, 1.1, 0.07, [0.4, 0.42, 0.39], 'td'); }
    }
    // Grandstand: fourteen empty steps under one long roof.
    for (let k = 0; k < 14; k++) put(lum, 2565, 82 + k * 2.1, 0.7 + k * 1.05, 2.15, 1.4 + k * 0.2, 232, mul(k % 4 === 1 ? [0.1, 0.17, 0.22] : [0.25, 0.26, 0.23], 0.95 - k * 0.05), 'd');
    put(solid, 2565, 113, 12, 5, 24, 232, [0.17, 0.17, 0.18], 'd'); put(lum, 2565, 99, 24.6, 36, 0.8, 240, [0.085, 0.09, 0.09]);
    for (let s = 2455; s < 2680; s += 19) put(solid, s, 90, 7, 24, 0.12, 0.5, CON);
    for (let s = 2452; s < 2682; s += 11.5) {
      bar(solid, P(s, 110, 15), P(s, 83, 24), 0.45, [0.3, 0.31, 0.32]); put(lum, s, 82.2, 23.9, 0.5, 0.35, 6.6, [3.1, 3.3, 2.7]);
      if (hash(s | 0, 66) > 0.35) put(lum, s, 110.3, 18.6, 0.1, 2.2, 8.6, mul([1.1, 1.15, 0.9], 0.3 + hash(s | 0, 67)));
    }
    this.floods = [2400, 2475, 2550, 2625, 2700].map((s) => {
      for (const du of [-0.7, 0.7]) put(solid, s, 66 + du, 16, 0.2, 32, 0.2, STEEL, 'd');
      for (let h = 3; h < 32; h += 3) put(solid, s, 66, h, 1.5, 0.1, 0.1, STEEL);
      for (let r = 0; r < 3; r++) for (let c = -2; c <= 2; c++) put(lum, s + c * 1.15, 65.6, 32.5 + r * 1.1, 0.25, 0.75, 0.85, [6.5, 7, 6.2]);
      return this.spot(s, 65, 33.6);
    });
    // Tote board: lit, with nothing running.
    put(solid, 2735, 62, 7, 1, 9, 26, DARK, 'd'); for (let k = 0; k < 7; k++) put(lum, 2726 + k * 3, 61.4, 9, 0.1, 0.22, 1.5, [2.4, 1.1, 0.15]);
    t.add(solid, this.M.solid); t.add(lum, this.M.lum);
    const g = horseGeometry();
    this.pack = new Herd(g, this.M.horse, 3); this.dark = new Herd(g, this.M.shade, 1, 0.02); this.herd = this.pack.mesh; this.shade = this.dark.mesh;
    for (const o of [this.herd, this.shade]) { o.visible = false; this.scene.add(o); }
    this.shade.layers.set(INSIDE); this.shade.renderOrder = 2;
    this.runner = { s: 2300, u: 9.4, on: 0 };
  }

  carousel() {
    const S = 4335, CU = -22, R = 9.4, t = this.site('carousel', S, 3960, 4480), { put, P } = t, solid = new Mesher(), lum = new Mesher();
    const C0 = P(S, CU, 0), fix = new Mesher(), rot = new Mesher(), bulbs = new Mesher(), CREAM = [0.52, 0.45, 0.34], ROSE = [0.42, 0.11, 0.12], TEAL = [0.08, 0.26, 0.26], GOLD = [0.5, 0.33, 0.1];
    const polar = (r, a, y) => [Math.cos(a) * r, y, Math.sin(a) * r], tri = (m, a, b, c, col) => { m.quad(a, b, c, c, col); m.quad(b, a, c, c, col); };
    loft(fix, [[0, 0.5, 0, R + 1, R + 1], [0, 0.48, 0, R + 1.15, R + 1.15], [0, -0.6, 0, R + 1.15, R + 1.15]], CON, 40, 'y');
    const N = 24;
    for (let i = 0; i < N; i++) {
      const a = i / N * Math.PI * 2, b = (i + 1) / N * Math.PI * 2, m = (a + b) / 2, c = i % 2 ? CREAM : ROSE;
      tri(rot, polar(0, 0, 11.6), polar(R * 0.55, a, 8.7), polar(R * 0.55, b, 8.7), c); rot.quad(polar(R * 0.55, a, 8.7), polar(R * 0.55, b, 8.7), polar(R + 0.5, b, 7.2), polar(R + 0.5, a, 7.2), c); rot.quad(polar(R + 0.5, a, 7.2), polar(R + 0.5, b, 7.2), polar(R * 0.55, b, 8.7), polar(R * 0.55, a, 8.7), c);
      for (const k of [0, 1]) { const q = [polar(R + 0.5, a, 7.2), polar(R + 0.5, b, 7.2), polar(R + 0.5, b, 6.2), polar(R + 0.5, a, 6.2)]; rot.quad(...(k ? q : q.reverse()), i % 2 ? TEAL : CREAM); }
      tri(rot, polar(R + 0.5, a, 6.2), polar(R + 0.5, b, 6.2), polar(R + 0.5, m, 5.7), GOLD);
      tri(rot, polar(0, 0, 0.56), polar(R + 0.3, a, 0.56), polar(R + 0.3, b, 0.56), i % 2 ? [0.3, 0.19, 0.11] : [0.24, 0.15, 0.09]);
      tri(rot, polar(1.5, a, 6.6), polar(R + 0.45, a, 6.3), polar(R + 0.45, b, 6.3), [0.34, 0.28, 0.2]);
      for (const k of [0.25, 0.75]) { const q = polar(R + 0.62, a + (b - a) * k, 6.7); block(bulbs, ...q, 0.17, 0.17, 0.17, [6, 3.7, 1.5]); }
      for (let k = 1; k < 5; k++) { const r = k / 5, q = polar(0.4 + (R + 0.1) * r, a, r < 0.55 ? 11.6 - 2.9 * r / 0.55 + 0.06 : 8.7 - 1.5 * (r - 0.55) / 0.45 + 0.1); if (i % 2) block(bulbs, ...q, 0.12, 0.12, 0.12, [4.6, 2.6, 1]); }
    }
    for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2, b = a + Math.PI / 6, q = [polar(1.5, a, 0.5), polar(1.5, b, 0.5), polar(1.5, b, 6.8), polar(1.5, a, 6.8)]; rot.quad(...q.reverse(), i % 2 ? CREAM : TEAL); block(bulbs, ...polar(1.58, a, 3.6), 0.1, 5.6, 0.1, [2.2, 1.35, 0.55]); }
    const places = Array.from({ length: 15 }, (_, i) => (i < 9 ? { r: 7.6, a: i / 9 * Math.PI * 2, k: 1 } : { r: 4.8, a: (i - 9 + 0.5) / 6 * Math.PI * 2, k: 0.86 }));
    for (const q of places) { const a = polar(q.r, q.a, 0.5), b = polar(q.r, q.a, 6.5); bar(rot, a, b, 0.07, GOLD); }
    const wheel = this.wheel = new THREE.Group(); wheel.position.set(...C0); t.g.add(wheel);
    const base = new THREE.Group(); base.position.set(...C0); t.g.add(base);
    t.add(fix, this.M.solid, true, base); t.add(rot, this.M.solid, true, wheel); t.add(bulbs, this.M.lum, true, wheel);
    this.ponies = new THREE.InstancedMesh(horseGeometry(), this.M.wood, places.length); this.ponies.frustumCulled = false; wheel.add(this.ponies);
    const pastel = [0xd8c9ae, 0x8fb3ad, 0xc98f88, 0xb9b4c9, 0xe0d8c8]; places.forEach((q, i) => this.ponies.setColorAt(i, new THREE.Color(pastel[i % 5])));
    this.places = places; this.turn = 0;
    // Campus up the hill: two water towers, a few blocks with the lights on.
    for (const [s, u, h, r] of [[4470, -118, 46, 5.5], [4410, -150, 54, 6.5]]) { const o = P(s, u, 24); loft(solid, [[o[0], o[1] + h, o[2], r, r], [o[0], o[1] + h - 12, o[2], r, r], [o[0], o[1] + h - 14, o[2], r * 0.5, r * 0.5], [o[0], o[1] - 30, o[2], r * 0.5, r * 0.5]], CON, 14, 'y'); block(lum, o[0], o[1] + h + 0.6, o[2], 0.6, 0.6, 0.6, [6, 0.3, 0.2]); }
    for (let i = 0; i < 7; i++) put(solid, S - 42 + i * 14, -12.6, 0.55, 0.1, 1.1, 0.1, STEEL, 'd');
    t.add(solid, this.M.solid); t.add(lum, this.M.lum);
    this.hub = this.spot(S, CU, 6.4); this.carS = S;
  }

  // One estate block that will not get any closer.
  stalker() {
    const g = new THREE.Group(), wall = new Mesher(), solid = new Mesher(), lum = new Mesher();
    block(wall, 0, 48, 0, 24, 96, 20, [0, 0.37, 1]); block(wall, 15, 44, 4, 10, 88, 14, [0, 0.61, 1]); block(wall, -15, 46, 3, 9, 92, 14, [0, 0.13, 1]);
    block(solid, 0, 98, 0, 12, 5, 9, CON); block(solid, 0, 1.5, 0, 42, 5, 26, mul(CON, 0.6)); block(solid, 3, 105, 0, 0.3, 11, 0.3, STEEL);
    block(lum, 3, 110.7, 0, 0.7, 0.7, 0.7, [9, 0.5, 0.25]); block(lum, 4.1, 61.4, -10.15, 2.1, 1.6, 0.1, [4.2, 2.7, 1.1]); // one window is always the same window
    for (let i = 0; i < 46; i++) { const wing = i % 4 === 3, x = wing ? 10.9 + Math.floor(hash(i, 151) * 3) * 3 : -9.9 + Math.floor(hash(i, 152) * 7) * 3.3, y = 7 + Math.floor(hash(i, 153) * 29) * 3, k = 0.5 + hash(i, 154); block(lum, x, y, wing ? -3.1 : -10.12, 1.9, 1.45, 0.1, mul(hash(i, 155) > 0.4 ? [2.3, 1.35, 0.5] : [1.1, 1.7, 1.6], k)); }
    for (const [m, mat] of [[wall, this.M.wall], [solid, this.M.solid], [lum, this.M.lum]]) g.add(new THREE.Mesh(m.build(mat === this.M.solid), mat));
    g.visible = false; this.scene.add(g); this.block = g; this.blockS = STALK.from + STALK.ahead;
  }

  // Boundary: the road stands up, goes over your head and comes back.
  fold() {
    const t = this.site('fold', 6640, 6280, 7160), road = new Mesher(), lum = new Mesher(), { P } = t;
    this.loops = [[6600, 58, 1.55], [6790, 78, 1.3]];
    for (const [s0, R, turns] of this.loops) {
      const at = (a, u, lift = 0) => P(s0 + (R - lift) * Math.sin(a), u, R - (R - lift) * Math.cos(a) + 0.05), n = 54, end = turns * Math.PI;
      for (let i = 0; i < n; i++) { const a = i / n * end, b = (i + 1) / n * end; road.quad(at(a, -5.75), at(a, 5.75), at(b, 5.75), at(b, -5.75), [1, 1, 1], [[-5.75, a * R], [5.75, a * R], [5.75, b * R], [-5.75, b * R]]); }
      for (let a = 0.75; a < end; a += 40 / R) { bar(lum, at(a, 6.6), at(a, 6.6, 9), 0.13, [0.03, 0.03, 0.035]); bar(lum, at(a, 6.6, 9), at(a, 3.4, 9), 0.1, [0.03, 0.03, 0.035]); const q = at(a, 3.4, 8.9); block(lum, ...q, 0.9, 0.16, 0.9, mul(hash((a * 10) | 0, 81) > 0.5 ? [0.35, 1.6, 1.3] : WARM, 2.6)); }
    }
    t.add(road, this.M.fold, false).renderOrder = 2; t.add(lum, this.M.lum, false);
  }

  // Building site: bamboo, nine floors of nothing, a slab that hangs.
  building() {
    const t = this.site('site', 8260, 7700, 8540), { put, P } = t, solid = new Mesher(), lum = new Mesher(), BAM = [0.4, 0.29, 0.12], NET = [0.05, 0.17, 0.12], A = 8180, B = 8250, U0 = -13.5, U1 = -35, F = 3.5, N = 10;
    for (let f = 0; f <= N; f++) { if (f) put(solid, (A + B) / 2, (U0 + U1) / 2 - 1, f * F, 20, 0.28, B - A - 4, CON); if (f < N) { for (let s = A + 4; s < B; s += 8.8) for (const u of [-16, -24, -33]) put(solid, s, u, f * F + F / 2, 0.55, F, 0.55, mul(CON, 0.85), 'td'); if (hash(f, 91) > 0.25) { const s = A + 8 + hash(f, 92) * 46; put(lum, s, -18, f * F + F - 0.35, 0.12, 0.1, 4.6, mul(TUBE, 1.5)); put(lum, s + 9, -23, f * F + F - 0.35, 0.12, 0.1, 4.6, mul(TUBE, 1.1)); } } }
    for (let k = 0; k < 14; k++) { const s = A + 4 + hash(k, 93) * 62, u = -15 - hash(k, 94) * 18; put(solid, s, u, N * F + 0.8, 0.05, 1.7, 0.05, [0.24, 0.13, 0.08], 'd'); }
    // Scaffold on the road side and both ends, tied a little out of true.
    const j = (i, k) => (hash(i, k) - 0.5) * 0.26, top = N * F + 2.4;
    for (let i = 0, s = A - 1; s <= B + 1; s += 2.4, i++) bar(solid, P(s + j(i, 95), U0 + j(i, 96), 0), P(s + j(i, 97), U0 + j(i, 98), top + j(i, 99) * 6), 0.13, BAM);
    for (let i = 0, u = U0; u >= U1; u -= 2.4, i++) for (const s of [A - 1, B + 1]) bar(solid, P(s, u + j(i, 101), 0), P(s + j(i, 102), u, top + j(i, 103) * 6), 0.13, BAM);
    for (let i = 0, h = 1.7; h < top; h += 1.9, i++) { bar(solid, P(A - 2, U0 - 0.1, h + j(i, 104)), P(B + 2, U0 - 0.1, h + j(i, 105)), 0.11, BAM); for (const s of [A - 1, B + 1]) bar(solid, P(s, U0 + 1, h), P(s, U1 - 1, h + j(i, 106)), 0.11, BAM); }
    for (let i = 0; i < 6; i++) { const s = A + i * 12; bar(solid, P(s, U0 + 0.12, (i % 2) * 4), P(s + 12, U0 + 0.12, 19 + (i % 2) * 9), 0.12, BAM); }
    for (let i = 0; i < 26; i++) { const s = A + 2 + Math.floor(hash(i, 107) * 14) * 4.8, h = 3 + Math.floor(hash(i, 108) * 8) * 3.8; put(solid, s + 2.4, U0 + 0.2, h + 1.9, 0.03, 3.7, 4.7, mul(NET, 0.6 + hash(i, 109) * 0.7)); }
    for (let s = 8125; s < 8415; s += 6) put(solid, s, -10.4, 1.1, 0.08, 2.2, 5.9, [0.3, 0.3, 0.28], 'd');       // hoarding
    for (let s = 8128; s < 8415; s += 24) put(lum, s, -10.2, 2.5, 0.22, 0.22, 0.22, [5, 0.5, 0.1]);
    // The third van: the same skeleton, never given a skin.
    const o = P(8148, -14.5, 0), f = this.route.at(8148, {}), yaw = 0.5, c = Math.cos(yaw), n = Math.sin(yaw);
    bones(solid, ([x, y, z]) => { const a = x * c + z * n, b = z * c - x * n; return [o[0] + f.fz * a + f.fx * b, o[1] + y + 0.5, o[2] - f.fx * a + f.fz * b]; }, [0.3, 0.06, 0.04], 0.07);
    for (let i = 0; i < 5; i++) bar(solid, P(8144 + i * 2, -12.4, 0), P(8144 + i * 2, -12.4, 4.2), 0.1, BAM); for (const h of [1.2, 2.6, 3.8]) bar(solid, P(8143, -12.4, h), P(8153, -12.4, h), 0.1, BAM);
    // Tower crane.
    const CS = 8335, CU = -19, H = 52, mast = (m, x, z) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [x + a, z + b]);
    const e = P(CS, CU, 0), corner = mast(0, e[0], e[2]);
    for (const [x, z] of corner) bar(solid, [x, e[1], z], [x, e[1] + H, z], 0.2, [0.42, 0.28, 0.04]);
    for (let y = 0; y < H - 2; y += 2.6) corner.forEach(([x, z], i) => { const [x2, z2] = corner[(i + 1) % 4]; bar(solid, [x, e[1] + y, z], [x2, e[1] + y + 2.6, z2], 0.09, [0.42, 0.28, 0.04]); });
    const arm = this.arm = new THREE.Group(), jib = new Mesher(), jl = new Mesher(), Y = [0.42, 0.28, 0.04]; arm.position.set(e[0], e[1] + H, e[2]); t.g.add(arm);
    for (const [x, y] of [[-0.8, 0], [0.8, 0], [0, 1.5]]) bar(jib, [x, y, -14], [x, y, 46], 0.16, Y);
    for (let z = -14; z < 46; z += 2.5) { bar(jib, [-0.8, 0, z], [0, 1.5, z + 1.25], 0.08, Y); bar(jib, [0.8, 0, z], [0, 1.5, z + 1.25], 0.08, Y); bar(jib, [-0.8, 0, z], [0.8, 0, z + 2.5], 0.07, Y); }
    bar(jib, [0, 0, 0], [0, 8, 0], 0.5, Y); bar(jib, [0, 8, 0], [0, 1.5, 32], 0.07, DARK); bar(jib, [0, 8, 0], [0, 1.5, -12], 0.07, DARK); block(jib, 0, -1.4, -12, 2, 2.6, 3, CON); block(jib, 1.6, -0.6, 1, 1.4, 2, 1.7, [0.36, 0.36, 0.34]);
    block(jl, 0, 8.3, 0, 0.5, 0.5, 0.5, [9, 0.5, 0.2]); block(jl, 0, 1.9, 45.5, 0.5, 0.5, 0.5, [9, 0.5, 0.2]); block(jl, 2.32, -0.6, 1, 0.03, 0.9, 1.2, mul(TUBE, 0.9));
    t.add(jib, this.M.solid, false, arm); t.add(jl, this.M.lum, false, arm);
    const hang = this.hang = new THREE.Group(), slab = new Mesher(), drop = H - 8.2; hang.position.set(0, 0, 20.5); arm.add(hang);
    block(slab, 0, -drop, 0, 8.4, 0.5, 4.6, [0.3, 0.3, 0.29]); for (let k = 0; k < 9; k++) for (const s of [-1, 1]) block(slab, -3.6 + k * 0.9, -drop + 0.05, s * 2.55, 0.05, 0.05, 0.7, [0.26, 0.13, 0.07]);
    for (const x of [-3.6, 3.6]) for (const z of [-1.8, 1.8]) bar(slab, [x, -drop + 0.25, z], [0, -drop + 6.5, 0], 0.07, DARK);
    bar(slab, [0, -drop + 6.5, 0], [0, 0, 0], 0.09, DARK); block(slab, 0, -drop + 6.7, 0, 0.6, 0.8, 0.6, [0.42, 0.28, 0.04]);
    t.add(slab, this.M.solid, true, hang);
    t.add(solid, this.M.solid); t.add(lum, this.M.lum);
    this.craneS = CS; this.beacons = [this.spot(CS, CU, H + 8.3), this.spot(8210, -18, 20), this.spot(8235, -18, 9)];
  }

  end(home) {
    const t = this.site('home', HOME.s, HOME.s - 620, HOME.s + 400), { put, P } = t, solid = new Mesher(), face = new Mesher(), s = HOME.s;
    for (const u of [-6.65, 6.13]) put(solid, s, u, 4.5, 0.3, 9, 0.3, STEEL, 'd');
    for (const h of [6.3, 8.7]) put(solid, s + 0.3, 0, h, 13, 0.16, 0.16, STEEL);
    face.quad(P(s, -4.9, 5.7), P(s, 3.3, 5.7), P(s, 3.3, 9.8), P(s, -4.9, 9.8), [1, 1, 1]);
    t.add(solid, this.M.solid); t.add(face, this.M.plate(home.map, 1.5));
  }

  // World position that survives the floating origin.
  spot(s, u, h) { const p = this.route.place(s, u, h, {}); return { x: p.x, y: p.y, z: p.z }; }
  halo(H, p, size, r, g, b, ring) { H.add(p.x - this.origin.x, p.y - this.origin.y, p.z - this.origin.z, size, r, g, b, ring); }

  place(origin) {
    this.origin = origin;
    for (const t of this.sites) t.g.position.set(t.A.x - origin.x, t.A.y - origin.y, t.A.z - origin.z);
  }

  // Show everything once so no shader is compiled in the middle of a drive.
  warm(on) { for (const o of [...this.sites.map((t) => t.g), this.block, this.herd, this.shade, ...this.cars]) { o.visible = on; o.traverse((c) => { if (on) { c.userData.cull = c.frustumCulled; c.frustumCulled = false; } else c.frustumCulled = c.userData.cull ?? c.frustumCulled; }); } }

  sendTrain() { this.train.t = 0; }

  // Pose an object on the road: (s, u, h), turned by yaw, scaled.
  pose(s, u, h, yaw = 0, k = 1) {
    const p = this.route.place(s, u, h, this.p), o = this.o;
    o.position.set(p.x - this.origin.x, p.y - this.origin.y, p.z - this.origin.z); o.rotation.set(0, Math.atan2(p.fx, p.fz) + yaw, 0); o.scale.setScalar(k); o.updateMatrix();
    return o;
  }

  update(dt, S, cam, H) {
    const s = S.s, flash = U.flash.value; flash.setRGB(0, 0, 0);
    const light = this.light; light.intensity = 0;
    for (const t of this.sites) t.g.visible = s > t.from && s < t.to;
    const near = (a, b) => s > a && s < b;
    // Parallax of the real thing at a fourteenth of the distance.
    this.ridge.position.set(cam.x - (cam.x + this.origin.x) / 14, cam.y - 6, cam.z - (cam.z + this.origin.z) / 14);

    // Train. Comes from behind, washes the cabin with light, is gone.
    const T = this.train;
    if (T.t >= 0) { T.t += dt; T.s = T.from + T.t * T.v; if (T.s > s + 640) T.t = -1; }
    else if (near(-100, 420) && S.phase === 'ready') { T.wait = (T.wait ?? 2) - dt; if (T.wait < 0) { T.wait = 13; this.depart(s, 34); } }
    const live = T.t >= 0 && T.s < 660;
    for (const o of this.cars) o.visible = live;
    S.train = 0;
    if (live) {
      for (let i = 0; i < 6; i++) { const q = this.pose(T.s - i * 22.6, T.u, 0.28); for (const o of this.cars) o.setMatrixAt(i, q.matrix); }
      for (const o of this.cars) o.instanceMatrix.needsUpdate = true;
      const mid = clamp(s + 6, T.s - 124, T.s + 8), d = Math.abs(mid - s - 6), k = Math.exp(-((d / 42) ** 2)), q = this.pose(mid, T.u - 3.4, 3.2).position;
      const beat = 0.72 + 0.28 * Math.sin((T.s - s) * 1.25);
      light.position.copy(q); light.color.setHex(0xf3f0d4); light.intensity = 900 * k * beat;
      flash.setRGB(0.5, 0.49, 0.4).multiplyScalar(k * beat); S.train = k;
      const f = this.pose(T.s + 11.4, T.u, 1.9).position; for (const x of [-0.95, 0.95]) H.add(f.x + x, f.y, f.z, 7, 2.2, 2.1, 1.7, 0.12);
    }
    if (near(-100, 260)) for (const p of this.tubes) this.halo(H, p, 6, 0.24, 0.36, 0.33, 0.03);

    // Horses. The first one comes up the empty carriageway beside you, looks
    // the van over for a few seconds, and goes.
    const R = this.runner, run = near(2230, 2960);
    this.herd.visible = this.shade.visible = run; S.hoof = 0;
    if (run) {
      if (!R.on) { R.on = 1; R.gap = -34; }
      R.gap += dt * (R.gap < 11 ? 15 : R.gap < 24 ? 2.1 : 30) * clamp(S.flow / 30);
      R.s = s + R.gap;
      [[0, 0, 1.4], [9, 27, 1.05], [26, 36, 1.1]].forEach(([d, u, k], i) => this.pack.set(i, this.pose(R.s + d, R.u + u, 0.1, 0, k), i * 0.37));
      this.dark.set(0, this.pose(R.s + 74, 60, -1.5, 0, 9.5));
      S.hoof = Math.exp(-((R.gap / 42) ** 2));
    } else if (s < 2200) R.on = 0;
    if (near(1900, 2960)) for (const p of this.floods) this.halo(H, p, 21, 1.5, 1.7, 1.5, 0.05);

    // Carousel: nobody on it, and it has not stopped.
    S.waltz = 0;
    if (near(3960, 4480)) {
      this.turn += dt * 0.62; this.wheel.rotation.y = this.turn;
      this.places.forEach((q, i) => { const o = this.o; o.position.set(Math.cos(q.a) * q.r, 1.0 + 0.5 * Math.sin(this.turn * 3.1 + i * 2.1), Math.sin(q.a) * q.r); o.rotation.set(0, -q.a + Math.PI, 0); o.scale.setScalar(q.k); o.updateMatrix(); this.ponies.setMatrixAt(i, o.matrix); });
      this.ponies.instanceMatrix.needsUpdate = true;
      const d = this.carS - s, k = Math.exp(-((d / 60) ** 2)), q = this.hub; S.waltz = Math.exp(-((d / 150) ** 2));
      light.position.set(q.x - this.origin.x, q.y - this.origin.y, q.z - this.origin.z); light.color.setHex(0xffb566); light.intensity = 1100 * (0.25 + 0.75 * k); flash.setRGB(0.55, 0.3, 0.12).multiplyScalar(k);
      this.halo(H, q, 25, 1.3, 0.72, 0.26, 0.09);
      const p = this.pose(this.carS, -22, 0).position; for (let i = 0; i < 6; i++) { const a = this.turn + i * 1.047; H.add(p.x + Math.cos(a) * 10, p.y + 6.7, p.z + Math.sin(a) * 10, 3.4, 1.2, 0.7, 0.26, 0.04); }
    }

    // The block that keeps its distance: stands, follows, is left behind.
    const show = near(STALK.from - 260, STALK.to + 330); this.block.visible = show; S.stalk = 0;
    if (show) {
      const want = clamp(s + STALK.ahead + 7 * Math.sin(S.time * 0.4), STALK.from + STALK.ahead, STALK.to + STALK.ahead);
      this.blockS = Math.abs(want - this.blockS) > 400 ? want : damp(this.blockS, want, 0.35, dt); S.stalk = near(STALK.from, STALK.to) ? 1 : 0;
      const o = this.pose(this.blockS, STALK.u, 0, 0.25); this.block.position.copy(o.position); this.block.rotation.copy(o.rotation);
      const top = this.block.localToWorld(this.v.set(3, 110.7, 0)); this.block.updateMatrixWorld();
      H.add(top.x, top.y, top.z, 11, 1.4 * (0.5 + 0.5 * Math.sin(S.time * 2.2)), 0.06, 0.03, 0.08);
    }

    // Somebody is driving on the fold as well.
    if (near(6280, 7160)) for (const [i, [s0, r]] of this.loops.entries()) {
      const a = 0.6 + ((S.time * 0.32 + i * 1.3) % 3.3), c = this.pose(s0 + (r - 1) * Math.sin(a), 0, r - (r - 1) * Math.cos(a)).position;
      if (this.v.copy(c).distanceTo(cam) > 30) { H.add(c.x - 0.7, c.y, c.z, 2.6, 3.2, 0.14, 0.06, 0.1); H.add(c.x + 0.7, c.y, c.z, 2.6, 3.2, 0.14, 0.06, 0.1); }
    }

    // Crane: the jib hunts across the road, the slab lags behind it.
    if (near(7700, 8540)) {
      const a = Math.sin(S.time * 0.23) * 0.13, f = this.route.at(this.craneS, this.p), yaw = Math.atan2(-f.fz, f.fx);
      this.arm.rotation.y = yaw + a; this.hang.rotation.set(Math.sin(S.time * 0.9) * 0.018, Math.sin(S.time * 0.17) * 0.5, Math.cos(S.time * 0.7) * 0.022);
      this.halo(H, this.beacons[0], 12, 1.6 * (0.5 + 0.5 * Math.sin(S.time * 2)), 0.08, 0.04, 0.08);
      for (const p of this.beacons.slice(1)) this.halo(H, p, 13, 0.35, 0.52, 0.47, 0.06);
      const k = Math.exp(-(((s - 8212) / 60) ** 2)); flash.setRGB(0.18, 0.26, 0.23).multiplyScalar(k); const q = this.beacons[2];
      light.position.set(q.x - this.origin.x, q.y - this.origin.y, q.z - this.origin.z); light.color.setHex(0xc8fff0); light.intensity = 700 * k; S.site = Math.exp(-(((s - 8290) / 130) ** 2));
    } else S.site = 0;
  }

  depart(s, v) { Object.assign(this.train, { t: 0, from: s - 120, v, s: s - 120 }); }
}
