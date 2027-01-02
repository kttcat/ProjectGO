// The building site: a tower crane and a crawler crane from meshmoor (CC0),
// kept in ../models/ so that nobody else's server has to be up. Both go into
// one mesh, in this city's faded colours. Until the files are in, and if they
// never come, plain bars stand where they stand: what stops a wheel (city.js)
// is always something that can be seen.
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { Mesher, bar, block } from '../../js/geo.js';
import { readModel } from '../../js/models.js';
import { into, rgb, shade } from './build.js';
import { turned } from './city.js';
import { CRANES, ground } from './config.js';

const BUTTER = rgb(0xecd29c), ROSE = rgb(0xdc9a8e), IRON = rgb(0x666a73), PALE = rgb(0xe9e4da);

// Site yellow, red and black, after a few years of salt: [r, g, b, paint left to
// rust]. How light a face was within its own colour is kept, and with it the soil
// on the lower parts.
export function fade([r, g, b]) {
  const top = Math.max(r, g, b), grey = top - Math.min(r, g, b) < top * 0.5; if (grey) { const k = Math.min(1, Math.sqrt(top) * 1.08); return [...IRON.map((v, i) => v + (PALE[i] - v) * k), 0]; }
  return g < r * 0.3 ? [...shade(ROSE, Math.min(1.1, 0.5 + r)), 1] : b > r ? [...shade(IRON, 1.1), 0] : [...shade(BUTTER, Math.min(1.1, 0.42 + r * 0.8)), 1];
}

const standIn = {
  tower_crane() { const m = new Mesher(); block(m, 0, 0.3, 0, 6.4, 1.7, 6.4, PALE); bar(m, [0, 1, 0], [0, 55, 0], 1.6, BUTTER); bar(m, [0, 48, -13], [0, 48, 42], 1.1, BUTTER); bar(m, [0, 47, 24.8], [0, 26, 24.8], 0.12, IRON); m.t.fill(0); return m; },
  crawler_crane() { const m = new Mesher(); for (const s of [1, -1]) block(m, s * 1.75, 0.6, 0, 0.92, 1.14, 6.8, IRON); block(m, 0, 2.3, -1.7, 3, 1.7, 5.4, BUTTER); bar(m, [0.4, 1.9, 1.4], [0.4, 20.5, 9.5], 0.7, ROSE); m.t.fill(0); return m; },
};
function fromFile({ parts }) { const m = new Mesher(); for (const { pos, nor, col, idx } of parts) { const q = new Mesher(); q.p = pos; q.n = nor; q.i = idx; for (let i = 0; i < col.length; i += 3) { const [r, g, b, k] = fade([col[i], col[i + 1], col[i + 2]]); q.c.push(r, g, b); q.t.push(k, 0); } m.take(q); } return m; }

// put(mesher) hangs a mesh in the scene and returns it.
export class Cranes {
  constructor(put) { this.put = put; this.got = {}; this.failed = []; this.show(); }
  show() {
    const m = new Mesher();
    for (const [id, { at: [x, z, t], foot: [x0, x1, z0, z1] }] of Object.entries(CRANES)) { const low = Math.min(...[[x0, z0], [x1, z0], [x1, z1], [x0, z1]].map(([u, v]) => ground(...turned(['', x, z, t], u, v)))); into(m, this.got[id] ?? standIn[id](), [x, low, z, t]); } // by its lowest corner: the rest has sunk in
    if (this.mesh) { this.mesh.removeFromParent(); this.mesh.geometry.dispose(); } this.mesh = this.put(m); this.mesh.name = 'cranes';
  }
  async load() {
    const loader = new GLTFLoader();
    await Promise.all(Object.keys(CRANES).map(async (id) => { try { this.got[id] = fromFile(readModel((await loader.loadAsync(new URL(`../models/${id}.glb`, import.meta.url).href)).scene)); } catch { this.failed.push(id); } }));
  }
}
