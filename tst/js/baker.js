// Baker trial (floor-007 method, not code): merge static small props
// into material-split batches so a whole block costs a handful of
// draw calls instead of one mesh per part.
//   baker.add(geometry, matrix, colour, { groundY })  -> vertex-colour
//     solid batch; groundAO darkens vertices near groundY so merged
//     poles keep contact shading without a shadow-map dependency.
//   baker.addPanel(w, h, matrix, canvas)              -> textured panel
//     batch; every face canvas is packed into ONE atlas texture and
//     the planes merged with remapped UVs.
//   baker.build({ solid, panel })                     -> Group of
//     per-cell meshes (solids / panels per block cell), castShadow on.
// Block-cell grouping (trial 2): items are bucketed by the 60m cell
// containing their matrix translation, one mesh per cell per material
// split, so frustum culling works per cell again instead of the whole
// block drawing whenever any part is on screen (the block-1 tradeoff:
// narrow views paid full-block triangles). Coverage is unchanged from
// block 1; only the batch granularity changes. Cell size is a spec
// constant, reversible in one line.
// Static only: anything that moves, swaps material (lamp heads at
// night) or is raycast for collision stays OUT of the baker.
// Rollback: ?nobaker=1 restores the per-mesh paths.
import * as THREE from 'three';

export const BAKER_ENABLED =
  typeof location === 'undefined' || !/[?&]nobaker=1/.test(location.search);

const ATLAS_CELL_W = 512, ATLAS_CELL_H = 256, ATLAS_PAD = 8;
export const BAKER_CELL_M = 60;

export class Baker {
  constructor({ cellSize = BAKER_CELL_M } = {}) {
    this.cellSize = cellSize;
    this.cells = new Map(); // "cx,cz" -> { solids: [], panels: [] }
  }

  cellFor(matrix) {
    const e = matrix.elements;
    const key = Math.floor(e[12] / this.cellSize) + ',' +
      Math.floor(e[14] / this.cellSize);
    if (!this.cells.has(key)) this.cells.set(key, { solids: [], panels: [] });
    return this.cells.get(key);
  }

  add(geometry, matrix, colour, { groundY = null } = {}) {
    const geo = geometry.index ? geometry.toNonIndexed() : geometry.clone();
    geo.applyMatrix4(matrix);
    const pos = geo.attributes.position;
    const c = new THREE.Color(colour);
    const cols = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      // groundAO: 0.55 at the ground, easing to 1 at +0.8m.
      let ao = 1;
      if (groundY !== null) {
        const h = pos.getY(i) - groundY;
        ao = 0.55 + 0.45 * THREE.MathUtils.clamp(h / 0.8, 0, 1);
      }
      cols[i * 3] = c.r * ao; cols[i * 3 + 1] = c.g * ao; cols[i * 3 + 2] = c.b * ao;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    if (geo.attributes.uv) geo.deleteAttribute('uv');
    this.cellFor(matrix).solids.push(geo);
  }

  addPanel(w, h, matrix, canvas) {
    this.cellFor(matrix).panels.push({ w, h, matrix: matrix.clone(), canvas });
  }

  build({ solid = {}, panel = {} } = {}) {
    const g = new THREE.Group();
    g.name = 'baker-batch';
    for (const [key, cell] of this.cells) {
      if (cell.solids.length) {
        const geo = mergeGeos(cell.solids, ['position', 'normal', 'color']);
        geo.computeBoundingSphere(); // per-cell frustum culling
        const mesh = new THREE.Mesh(geo,
          new THREE.MeshStandardMaterial({ vertexColors: true, ...solid }));
        mesh.name = 'baker-solids@' + key;
        mesh.castShadow = true; mesh.receiveShadow = true;
        g.add(mesh);
      }
      if (cell.panels.length) {
        const geo = this.panelGeo(cell.panels);
        geo.computeBoundingSphere();
        const mesh = new THREE.Mesh(geo,
          new THREE.MeshStandardMaterial({ map: this.atlasTexture(cell.panels), ...panel }));
        mesh.name = 'baker-panels@' + key;
        mesh.castShadow = true;
        g.add(mesh);
      }
    }
    return g;
  }

  atlasLayout(panels) {
    const n = panels.length;
    const cols = Math.ceil(Math.sqrt(n * 2));
    return { cols, rows: Math.ceil(n / cols) };
  }

  atlasTexture(panels) {
    const { cols, rows } = this.atlasLayout(panels);
    const c = document.createElement('canvas');
    c.width = cols * ATLAS_CELL_W; c.height = rows * ATLAS_CELL_H;
    const x = c.getContext('2d');
    panels.forEach((p, i) => {
      const cx = (i % cols) * ATLAS_CELL_W, cy = Math.floor(i / cols) * ATLAS_CELL_H;
      x.drawImage(p.canvas, cx + ATLAS_PAD, cy + ATLAS_PAD,
        ATLAS_CELL_W - ATLAS_PAD * 2, ATLAS_CELL_H - ATLAS_PAD * 2);
    });
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  }

  panelGeo(panels) {
    const { cols, rows } = this.atlasLayout(panels);
    const geos = panels.map((p, i) => {
      const geo = new THREE.PlaneGeometry(p.w, p.h).toNonIndexed();
      const cx = i % cols, cy = Math.floor(i / cols);
      const u0 = (cx * ATLAS_CELL_W + ATLAS_PAD) / (cols * ATLAS_CELL_W);
      const u1 = ((cx + 1) * ATLAS_CELL_W - ATLAS_PAD) / (cols * ATLAS_CELL_W);
      // Canvas y grows downward, UV v upward: row 0 is the atlas top.
      const v1 = 1 - (cy * ATLAS_CELL_H + ATLAS_PAD) / (rows * ATLAS_CELL_H);
      const v0 = 1 - ((cy + 1) * ATLAS_CELL_H - ATLAS_PAD) / (rows * ATLAS_CELL_H);
      const uv = geo.attributes.uv;
      for (let j = 0; j < uv.count; j++) {
        uv.setXY(j, u0 + uv.getX(j) * (u1 - u0), v0 + uv.getY(j) * (v1 - v0));
      }
      geo.applyMatrix4(p.matrix);
      return geo;
    });
    return mergeGeos(geos, ['position', 'normal', 'uv']);
  }
}

function mergeGeos(geos, attrs) {
  let total = 0;
  for (const g of geos) total += g.attributes.position.count;
  const out = new THREE.BufferGeometry();
  for (const name of attrs) {
    const size = geos[0].attributes[name].itemSize;
    const arr = new Float32Array(total * size);
    let off = 0;
    for (const g of geos) { arr.set(g.attributes[name].array, off); off += g.attributes[name].array.length; }
    out.setAttribute(name, new THREE.BufferAttribute(arr, size));
  }
  return out;
}
