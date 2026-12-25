// ============================================================
// Grounding layer: wall-foot contact darkening + curb strips.
//
// Buildings read as floating when the wall meets the ground with
// no contact shadow (SAO detail lesson: 接地感是細節的命).
// Derived from data already loaded — footprint boundary edges
// get a two-step dark band on the ground outside the wall
// (inner 1.2m stronger, outer 1.2m fade), road boundary edges
// get a light curb strip with a small height step. Collinear
// boundary edges merge into runs (split every 12m so the band
// follows terrain), so the whole layer is 3 merged meshes.
// Radius-limited around spawn where the player actually walks;
// ?ground=0 rolls back. Failure never blocks loading.
// ============================================================
import * as THREE from 'three';

// Blob contact shadow for characters: terrain receiveShadow=false and
// mobile/L2 shadows off left feet visually cut on near-white ground
// (ASDA 2026-12-25). A radial-gradient disc is always on, 1 draw call
// per character, shared texture/geometry/material. ?blob=0 rolls back.
let blobTex=null, blobGeo=null, blobMat=null;
export function makeBlobShadow(radius=0.55){
  if(new URLSearchParams(location.search).get('blob')==='0') return null;
  if(!blobTex){
    const c=document.createElement('canvas'); c.width=c.height=128;
    const ctx=c.getContext('2d');
    const g=ctx.createRadialGradient(64,64,4,64,64,62);
    g.addColorStop(0,'rgba(0,0,0,0.42)'); g.addColorStop(0.65,'rgba(0,0,0,0.28)'); g.addColorStop(1,'rgba(0,0,0,0)');
    ctx.fillStyle=g; ctx.fillRect(0,0,128,128);
    blobTex=new THREE.CanvasTexture(c);
    blobGeo=new THREE.PlaneGeometry(2,2);
    blobMat=new THREE.MeshBasicMaterial({map:blobTex,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-4,polygonOffsetUnits:-4});
  }
  const m=new THREE.Mesh(blobGeo,blobMat);
  m.rotation.x=-Math.PI/2; m.scale.setScalar(radius);
  m.renderOrder=5; m.name='blob-shadow';
  return m;
}

const RADIUS = 420;       // wall band extent from spawn (m)
const CURB_RADIUS = 320;  // curb extent from spawn (m)
const BAND = 1.2;         // each darkening step width (m)
const CURB_W = 0.4;       // curb strip width (m)
const CURB_H = 0.12;      // curb height step (m)
const MAX_RUN = 12;       // split merged runs for terrain follow

function bit(bits, i) { return (bits[i >> 3] >> (i & 7)) & 1; }

// Collect boundary edges of a grid mask as merged runs.
// Horizontal edges: {axis:'h', fixed:z of edge line, from:x0, to:x1, dir:+1|-1}
// dir is the outward normal sign along the perpendicular axis.
function boundaryRuns(grid, bits, spawn, radius) {
  const { cell, originX, originZ, nx, nz } = grid;
  const runs = [];
  const near = (x, z) => {
    const dx = x - spawn.x, dz = z - spawn.z;
    return dx * dx + dz * dz <= radius * radius;
  };
  // horizontal edges (wall face running along x, normal along z)
  for (let iz = 0; iz < nz; iz++) {
    for (const dir of [-1, 1]) {
      let start = -1;
      for (let ix = 0; ix <= nx; ix++) {
        const inside = ix < nx && bit(bits, iz * nx + ix);
        const jz = iz + dir;
        const outside = !(jz >= 0 && jz < nz && ix < nx && bit(bits, jz * nx + ix));
        const on = inside && outside
          && near(originX + (ix + 0.5) * cell, originZ + (iz + 0.5) * cell);
        if (on && start < 0) start = ix;
        if (!on && start >= 0) {
          runs.push({ axis: 'h', dir, fixed: originZ + (dir > 0 ? iz + 1 : iz) * cell,
            from: originX + start * cell, to: originX + ix * cell });
          start = -1;
        }
      }
    }
  }
  // vertical edges (wall face running along z, normal along x)
  for (let ix = 0; ix < nx; ix++) {
    for (const dir of [-1, 1]) {
      let start = -1;
      for (let iz = 0; iz <= nz; iz++) {
        const inside = iz < nz && bit(bits, iz * nx + ix);
        const jx = ix + dir;
        const outside = !(jx >= 0 && jx < nx && iz < nz && bit(bits, iz * nx + jx));
        const on = inside && outside
          && near(originX + (ix + 0.5) * cell, originZ + (iz + 0.5) * cell);
        if (on && start < 0) start = iz;
        if (!on && start >= 0) {
          runs.push({ axis: 'v', dir, fixed: originX + (dir > 0 ? ix + 1 : ix) * cell,
            from: originZ + start * cell, to: originZ + iz * cell });
          start = -1;
        }
      }
    }
  }
  return runs;
}

// Push ground quads for runs, offset outward by [off0, off1].
function pushBand(pos, runs, off0, off1, heightFn, yLift) {
  let quads = 0;
  for (const r of runs) {
    const len = r.to - r.from;
    const segs = Math.max(1, Math.ceil(len / MAX_RUN));
    for (let s = 0; s < segs; s++) {
      const a = r.from + (len * s) / segs, b = r.from + (len * (s + 1)) / segs;
      const mid = (a + b) / 2;
      const cx = r.axis === 'h' ? mid : r.fixed + r.dir * (off0 + off1) / 2;
      const cz = r.axis === 'h' ? r.fixed + r.dir * (off0 + off1) / 2 : mid;
      const y = heightFn(cx, cz) + yLift;
      let x0, z0, x1, z1, x2, z2, x3, z3;
      if (r.axis === 'h') {
        x0 = a; z0 = r.fixed + r.dir * off0; x1 = b; z1 = z0;
        x2 = b; z2 = r.fixed + r.dir * off1; x3 = a; z3 = z2;
      } else {
        z0 = a; x0 = r.fixed + r.dir * off0; z1 = b; x1 = x0;
        z2 = b; x2 = r.fixed + r.dir * off1; z3 = a; x3 = x2;
      }
      pos.push(x0, y, z0, x1, y, z1, x2, y, z2, x0, y, z0, x2, y, z2, x3, y, z3);
      quads++;
    }
  }
  return quads;
}

function bandMesh(pos, color, opacity) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const mat = new THREE.MeshBasicMaterial({
    color, transparent: true, opacity, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -2, side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = 2;
  mesh.frustumCulled = false;
  return mesh;
}

export function buildGrounding(roadGrid, footGrid, heightFn, spawn) {
  const group = new THREE.Group();
  group.name = 'grounding';
  let wallRuns = [], curbRuns = [];
  if (footGrid) wallRuns = boundaryRuns(footGrid, footGrid.bits, spawn, RADIUS);
  if (roadGrid) {
    curbRuns = boundaryRuns(roadGrid, roadGrid.cover, spawn, CURB_RADIUS)
      // drop curb runs that sit inside a building footprint cell
      .filter((r) => {
        if (!footGrid) return true;
        const mid = (r.from + r.to) / 2;
        const x = r.axis === 'h' ? mid : r.fixed + r.dir * CURB_W;
        const z = r.axis === 'h' ? r.fixed + r.dir * CURB_W : mid;
        const fx = Math.floor((x - footGrid.originX) / footGrid.cell);
        const fz = Math.floor((z - footGrid.originZ) / footGrid.cell);
        return !(fx >= 0 && fz >= 0 && fx < footGrid.nx && fz < footGrid.nz
          && bit(footGrid.bits, fz * footGrid.nx + fx));
      });
  }
  const inner = [], outer = [], curb = [];
  const qInner = pushBand(inner, wallRuns, 0, BAND, heightFn, 0.04);
  const qOuter = pushBand(outer, wallRuns, BAND, BAND * 2, heightFn, 0.03);
  const qCurb = pushBand(curb, curbRuns, 0, CURB_W, heightFn, CURB_H);
  if (qInner) group.add(bandMesh(inner, 0x14161a, 0.42));
  if (qOuter) group.add(bandMesh(outer, 0x14161a, 0.18));
  if (qCurb) group.add(bandMesh(curb, 0xcac4b4, 0.95));
  const tris = (qInner + qOuter + qCurb) * 2;
  return {
    group,
    stats: {
      wallRuns: wallRuns.length, curbRuns: curbRuns.length,
      quads: qInner + qOuter + qCurb, meshes: group.children.length, tris,
    },
  };
}
