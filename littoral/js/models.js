// Models from meshmoor (CC0), pinned to one commit: the red van, eight
// dreamcore props and six shops. Everything is read into plain arrays so the
// camp can merge a whole street into a few draws. Two levels: L0 is a box
// made here, for the road and for the reflection; L2 is the file, for when the
// van has stopped. A file that does not arrive leaves its box standing.
import * as THREE from 'three/webgpu';
import { attribute, cameraPosition, dot, float, floor, fract, int, max, mix, normalGeometry, normalWorldGeometry, positionGeometry, positionWorld, sin, smoothstep, step, texture, uniformArray, vec2, vec3 } from 'three/tsl';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { K } from './camper.js';
import { CAMP } from './config.js';
import { GAP, TAG, TOWER } from './corners.js';
import { Mesher, block } from './geo.js';
import { U } from './uniforms.js';

export const REF = '65f2c9316393a07c83da00a898b109b1055f20b8';
const BASE = `https://cdn.jsdelivr.net/gh/sunososobro-hub/meshmoor@${REF}/styles/modern/lowpoly/`;
export const SHOPS = ['electronics', 'sushi', 'dessert', 'gym', 'ktv', 'icecream'];
export const PROPS = ['door', 'phone_booth', 'tv', 'vending', 'bench', 'slide', 'carousel_horse', 'floor_lamp'];

// Stand-ins: width, height, depth of the body, colour, colour of the window.
const BOX = {
  electronics: [6, 4, 7, 0x6d7680, 0xb79bff], sushi: [6, 3.6, 7, 0x5a3820, 0xffa04a], dessert: [5, 4, 6, 0xc2ad88, 0xffc27a], gym: [6, 4, 7, 0x6f9a8c, 0xffd29a], ktv: [6, 7.5, 8, 0x4a3470, 0xff86dc], icecream: [4.5, 4, 5, 0xd59aa6, 0xffd9a0],
  door: [1.1, 2.1, 0.2, 0x6f8273], phone_booth: [0.95, 2.3, 0.95, 0x3f7f74, 0xffc27a], tv: [0.72, 0.6, 0.42, 0x8d7b5d, 0xbfeef0], vending: [0.95, 1.8, 0.6, 0xb4655a, 0xffd9a0], bench: [1.38, 0.5, 0.6, 0x7a5a3c], slide: [0.5, 1, 2, 0xb0872f], carousel_horse: [0.5, 1.5, 1.6, 0xb8ab97], floor_lamp: [0.4, 1.7, 0.4, 0xb9975a, 0xffc27a],
};
// How a glowing face behaves, kept in one channel per vertex.
export const FLICK = { steady: 0, snow: 1, neon: 2, lights: 3, cabin: 4, shade: 5 };
const flickOf = (name) => (/screen/.test(name) ? FLICK.snow : /neon|cyan|violet/.test(name) ? FLICK.neon : /head|tail/.test(name) ? FLICK.lights : /shade/.test(name) ? FLICK.shade : /cabin/.test(name) ? FLICK.cabin : FLICK.steady);
const kindOf = (name) => (/^glow_/.test(name) ? 'glow' : /glass/.test(name) ? 'glass' : 'solid');

const linear = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
function reader(map) { // the few textures in these files are colour strips: one look per vertex is enough
  const { image } = map, c = document.createElement('canvas'); c.width = image.width; c.height = image.height;
  const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(image, 0, 0);
  const d = g.getImageData(0, 0, c.width, c.height).data, wrap = (v) => v - Math.floor(v);
  return (u, v) => { const i = (Math.min(c.height - 1, Math.floor(wrap(v) * c.height)) * c.width + Math.min(c.width - 1, Math.floor(wrap(u) * c.width))) * 4; return [linear(d[i] / 255), linear(d[i + 1] / 255), linear(d[i + 2] / 255)]; };
}

// glTF scene -> { parts, lights }, all in the model's own space.
export function readModel(root) {
  const parts = [], lights = [], v = new THREE.Vector3(), q = new THREE.Quaternion();
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    const L = o.userData;
    if (/^light_\d/.test(o.name) && L.intensity) {
      const c = new THREE.Color(L.color), down = new THREE.Vector3(0, 0, -1).applyQuaternion(o.getWorldQuaternion(q));
      lights.push({ name: o.name, p: o.getWorldPosition(v).toArray(), c: c.toArray(), cd: L.intensity, range: L.range, kelvin: L.kelvin, aim: L.type === 'spot' ? down.toArray() : [0, -1, 0], cut: L.type === 'spot' ? Math.cos(L.angle * Math.PI / 180) : -2 });
    }
    if (!o.isMesh) return;
    const g = o.geometry, m = o.material, P = g.attributes.position, N = g.attributes.normal, C = g.attributes.color, T = g.attributes.uv, n = P.count, kind = kindOf(m.name), tex = kind === 'glow' && m.emissiveMap && T ? reader(m.emissiveMap) : null;
    const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3), nm = new THREE.Matrix3().getNormalMatrix(o.matrixWorld), base = (kind === 'glow' ? m.emissive : m.color).toArray();
    for (let i = 0; i < n; i++) {
      v.fromBufferAttribute(P, i).applyMatrix4(o.matrixWorld).toArray(pos, i * 3);
      v.fromBufferAttribute(N, i).applyMatrix3(nm).normalize().toArray(nor, i * 3);
      const t = tex?.(T.getX(i), T.getY(i));
      for (let k = 0; k < 3; k++) col[i * 3 + k] = base[k];
      if (C) { col[i * 3] *= C.getX(i); col[i * 3 + 1] *= C.getY(i); col[i * 3 + 2] *= C.getZ(i); }
      if (t) for (let k = 0; k < 3; k++) col[i * 3 + k] *= t[k];
    }
    parts.push({ node: o.name, mat: m.name, kind, flick: kind === 'glow' ? flickOf(m.name) : 0, pos, nor, col, idx: g.index ? Array.from(g.index.array) : [...Array(n).keys()] });
    g.dispose();
  });
  return { parts, lights };
}

export class Models {
  constructor() { this.got = new Map(); this.failed = []; this.queue = [...PATHS]; this.loader = new GLTFLoader(); }

  async load(path) {
    if (this.got.has(path)) return;
    try { const g = await Promise.race([this.loader.loadAsync(`${BASE}${path}.glb`), new Promise((_, no) => setTimeout(() => no(new Error('timeout')), 20000))]); this.got.set(path, readModel(g.scene)); }
    catch { if (!this.failed.includes(path)) this.failed.push(path); }
  }

  // One file at a time while somebody is driving, more at once when the camp
  // is already waiting for them.
  async lane(rest = 30) { while (this.queue.length) { await this.load(this.queue.shift()); await new Promise((ok) => setTimeout(ok, rest)); } }
  hurry() { return Promise.all(Array.from({ length: 5 }, () => this.lane(0))); }
  near(path) { return this.got.get(path) ?? null; }
}
export const shopFiles = (id) => ['shell', 'interior', 'sidewalk'].map((k) => `shops/shop_${id}_${k}`);
export const propFile = (id) => `street_dreamcore/dream_${id}`;
export const VAN = 'vehicles/red_van';
export const PATHS = [VAN, ...PROPS.map(propFile), ...SHOPS.flatMap(shopFiles)];

const rgb = (hex) => new THREE.Color(hex).toArray();
export function standIn(id) {
  const [w, h, d, body, lit] = BOX[id], solid = new Mesher(), glow = new Mesher(), c = rgb(body);
  block(solid, 0, h / 2, 0, w, h, d, c); if (lit) block(glow, 0, h * 0.42, d / 2 + 0.03, w * 0.74, h * 0.42, 0.05, rgb(lit).map((v) => v * 0.6));
  const part = (m, kind) => ({ node: id, mat: 'stand-in', kind, flick: 0, pos: m.p, nor: m.n, col: m.c, idx: m.i });
  return { parts: lit ? [part(solid, 'solid'), part(glow, 'glow')] : [part(solid, 'solid')], lights: [] };
}

// Parts for one draw, copied once into arrays of the right size. `at` is
// [x, z, turn, y]; `set` names the pair of lights that belongs to this piece.
export class Batch {
  constructor() { this.list = []; this.verts = this.faces = 0; }
  add(part, at, set) { this.list.push([part, at, set]); this.verts += part.pos.length / 3; this.faces += part.idx.length / 3; }
  build() {
    const g = new THREE.BufferGeometry(), n = this.verts, p = new Float32Array(n * 3), nn = new Float32Array(n * 3), col = new Float32Array(n * 3), k = new Float32Array(n * 2), idx = new (n > 65535 ? Uint32Array : Uint16Array)(this.faces * 3); let v = 0, f = 0;
    for (const [{ pos, nor, col: paint, idx: tri, flick }, [x, z, turn = 0, y = 0], set] of this.list) {
      const c = Math.cos(turn), s = Math.sin(turn), base = v;
      for (let i = 0; i < pos.length; i += 3, v++) {
        const o = v * 3; p[o] = pos[i] * c + pos[i + 2] * s + x; p[o + 1] = pos[i + 1] + y; p[o + 2] = pos[i + 2] * c - pos[i] * s + z; nn[o] = nor[i] * c + nor[i + 2] * s; nn[o + 1] = nor[i + 1]; nn[o + 2] = nor[i + 2] * c - nor[i] * s;
        k[v * 2] = set; k[v * 2 + 1] = flick;
      }
      col.set(paint, base * 3); for (const i of tri) idx[f++] = base + i;
    }
    for (const [name, a, size] of [['position', p, 3], ['normal', nn, 3], ['color', col, 3], ['aInfo', k, 2]]) g.setAttribute(name, new THREE.BufferAttribute(a, size));
    g.setIndex(new THREE.BufferAttribute(idx, 1)); if (n) g.computeBoundingSphere(); return g;
  }
}

// Two lights per piece, straight from the metadata in the files. They are
// worked out in the piece's own shader, so sixty-odd lamps add nothing to
// what every other surface in the scene has to pay for.
export const SETS = 33;
export class LightSets {
  constructor() {
    const fill = (v) => Array.from({ length: SETS * 2 }, () => new THREE.Vector4(...v));
    this.list = []; this.at = uniformArray(fill([0, -99, 0, 1]), 'vec4'); this.col = uniformArray(fill([0, 0, 0, -2]), 'vec4'); this.aim = uniformArray(fill([0, -1, 0, 0]), 'vec4');
  }
  put(set, lights, [x, z, turn = 0, y = 0]) {
    const c = Math.cos(turn), s = Math.sin(turn);
    lights.slice(0, 2).forEach((l, k) => {
      const i = set * 2 + k, p = [l.p[0] * c + l.p[2] * s + x, l.p[1] + y, l.p[2] * c - l.p[0] * s + z], a = [l.aim[0] * c + l.aim[2] * s, l.aim[1], l.aim[2] * c - l.aim[0] * s];
      this.at.array[i].set(...p, l.range); this.col.array[i].set(l.c[0] * l.cd, l.c[1] * l.cd, l.c[2] * l.cd, l.cut); this.aim.array[i].set(...a, 0);
      this.list[i] = { set, p, aim: a, c: l.c, cd: l.cd, range: l.range, cut: l.cut };
    });
  }
  get all() { return this.list.filter(Boolean); }
}
export const falloff = (d2, r) => { const w = Math.max(0, 1 - (d2 / (r * r)) ** 2); return w * w / Math.max(d2, 0.06); };

export function streetMaterials(sets, noise) {
  const info = attribute('aInfo', 'vec2'), set = int(info.x.add(0.5)), paint = attribute('color', 'vec3'), N = normalGeometry, P = positionGeometry, M = {};
  const lamp = (k) => {
    const i = set.mul(2).add(k), a = sets.at.element(i), c = sets.col.element(i), d = a.xyz.sub(P), d2 = dot(d, d), l = d.div(max(d2, 1e-4).sqrt()), w = max(float(1).sub(d2.div(a.w.mul(a.w)).pow(2)), 0);
    return c.rgb.mul(dot(N, l).max(0).mul(0.88).add(0.12)).mul(w.mul(w)).div(max(d2, 0.06)).mul(smoothstep(c.w, c.w.add(0.14), dot(l.negate(), sets.aim.element(i).xyz)));
  };
  const air = mix(vec3(0.02, 0.017, 0.022), U.sky.mul(0.3).add(vec3(0.014, 0.016, 0.03)), N.y.mul(0.5).add(0.5)).mul(mix(float(0.75), float(1.2), N.z.mul(0.5).add(0.5)));
  M.solid = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });
  // Paint that is not on the wall yet: the brush runs up the slope.
  const done = smoothstep(-0.05, 0.05, P.x.sub(GAP[1] + 0.1).add(K.paint.mul(GAP[1] - GAP[0] + 0.2))), coat = mix(paint, vec3(0.3, 0.29, 0.27), step(TAG.wet - 0.5, info.y).mul(done.oneMinus()));
  M.solid.colorNode = coat.mul(air.add(lamp(0).add(lamp(1)).mul(CAMP.gain / Math.PI)));

  M.glow = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide, forceSinglePass: true });
  const k = info.y, is = (n) => step(n - 0.5, k).mul(step(k, n + 0.5));
  const cell = floor(P.mul(vec3(34, 34, 34))), snow = texture(noise, cell.xy.add(cell.z.mul(7)).mul(0.0173).add(vec2(floor(U.time.mul(14)).mul(0.137), floor(U.time.mul(14)).mul(0.071)))).level(0).b;
  const roll = smoothstep(0.0, 0.08, fract(P.y.mul(0.9).add(U.time.mul(0.23)))).mul(0.3).add(0.7);
  const live = mix(float(1), snow.mul(0.9).add(0.45).mul(roll), is(FLICK.snow)).mul(mix(float(1), texture(noise, vec2(floor(U.time.mul(9)).mul(0.0713), 0.5)).level(0).b.mul(0.22).add(0.86), is(FLICK.neon)));
  // The van's own lamps are out when it is parked; two others have a switch.
  const on = float(1).sub(is(FLICK.lights)).mul(mix(float(1), K.lamp, is(FLICK.cabin))).mul(mix(float(1), K.stand, is(FLICK.shade))).mul(mix(float(1), K.home, is(TAG.bell))).mul(mix(float(1), sin(U.time.mul(1.3)).mul(0.42).add(0.58), is(TAG.slow)))
    .mul(mix(float(1), smoothstep(-0.4, 0.4, K.hold.mul(TOWER.floors + 1).sub(k.sub(TAG.floor)).sub(0.5)).mul(0.93).add(0.07), step(TAG.floor - 0.5, k))); // the tower tells the time
  M.glow.colorNode = paint.mul(live).mul(on).mul(2.1);

  M.glass = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true });
  const look = cameraPosition.sub(positionWorld).normalize(), edge = float(1).sub(dot(look, normalWorldGeometry).abs()).pow(4);
  M.glass.colorNode = U.sky.mul(0.7).add(0.02); M.glass.opacityNode = edge.mul(0.55).add(0.05);
  return M;
}
