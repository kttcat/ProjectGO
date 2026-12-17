// Generate tst/buildings-collision.json (version 2 bitmask, cell=2m).
//
// Passes (same logic that produced the shipped file in PR #190):
//   1. B scan: ground-band (terrain-1 .. terrain+2.5) building triangles
//      rasterised at 2m.
//   2. Patch ring WITH band: footprint ring of each grey-box patch building,
//      only where the patch prism reaches the ground band (near-ground
//      patches only; high patches no longer project invisible walls).
//   3. Base ring: footprint ring of podium/base buildings.
//   4. Closing (dilate+erode) but only internal holes are kept filled:
//      closing-added cells reachable from spawn/border (alleys, concave
//      notches) stay open; then a seal-restore loop re-adds ring cells
//      until no patch/base occupancy is reachable (seal violations = 0).
//
// Inputs: Draco-decoded raw TST tile GLB (not in repo; .glb never enters
// the repo) plus data/{patches,patch_terrain,base_terrain}.json beside
// this script. Usage:
//   node tools/collision/generate_collision.mjs --glb <raw.glb> [--out <path>]
// Default --out is tst/buildings-collision.json relative to the cwd.
// Verify afterwards: node tools/collision/check_collision.mjs <out>
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const argVal = name => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : null; };
const glbPath = argVal('--glb') || process.env.TST_RAW_GLB;
if (!glbPath) { console.error('usage: generate_collision.mjs --glb <Draco-decoded raw TST tile .glb> [--out <path>]'); process.exit(2); }
process.env.TST_RAW_GLB = glbPath;
const outPath = argVal('--out') || 'tst/buildings-collision.json';
const { meshInfo, byId, forEachVertex, forEachTriangle } = await import('./glb_parse.mjs');

const CELL = 2;
const DATA = path.join(path.dirname(fileURLToPath(import.meta.url)), 'data') + '/';
const patchList = JSON.parse(fs.readFileSync(DATA + 'patches.json', 'utf8'));
const patchTerrain = JSON.parse(fs.readFileSync(DATA + 'patch_terrain.json', 'utf8'));
const baseTerrain = JSON.parse(fs.readFileSync(DATA + 'base_terrain.json', 'utf8'));

let minX = Infinity, minY = Infinity, minZ = Infinity, maxX = -Infinity, maxZ = -Infinity;
for (const [mi, info] of meshInfo) forEachVertex(mi, info.world, (x, y, z) => {
  minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y);
  minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z);
});
const centerX = (minX + maxX) / 2, centerZ = (minZ + maxZ) / 2;
const sX = x => x - centerX, sZ = z => z - centerZ, sY = y => y - minY;
console.log('center', centerX.toFixed(3), centerZ.toFixed(3), 'minY', minY.toFixed(3));

let tMinX = Infinity, tMinZ = Infinity, tMaxX = -Infinity, tMaxZ = -Infinity;
for (const id of [...byId.keys()].filter(i => i.startsWith('T')))
  for (const mi of byId.get(id).meshes) forEachVertex(mi, meshInfo.get(mi).world, (x, y, z) => {
    tMinX = Math.min(tMinX, x); tMaxX = Math.max(tMaxX, x);
    tMinZ = Math.min(tMinZ, z); tMaxZ = Math.max(tMaxZ, z);
  });
const baseOriginX = sX(tMinX), baseOriginZ = sZ(tMinZ);
const baseNx = Math.ceil((tMaxX - tMinX) / CELL), baseNz = Math.ceil((tMaxZ - tMinZ) / CELL);
let pMinX = Infinity, pMaxX = -Infinity, pMinZ = Infinity, pMaxZ = -Infinity;
for (const p of patchList) {
  pMinX = Math.min(pMinX, sX(p.x0)); pMaxX = Math.max(pMaxX, sX(p.x1));
  pMinZ = Math.min(pMinZ, sZ(p.z0)); pMaxZ = Math.max(pMaxZ, sZ(p.z1));
}
const MARGIN = 10;
const shiftW = Math.max(0, Math.ceil((baseOriginX - (pMinX - MARGIN)) / CELL));
const shiftS = Math.max(0, Math.ceil((baseOriginZ - (pMinZ - MARGIN)) / CELL));
const originX = baseOriginX - shiftW * CELL, originZ = baseOriginZ - shiftS * CELL;
const nx = Math.max(baseNx + shiftW, Math.ceil((pMaxX + MARGIN - originX) / CELL));
const nz = Math.max(baseNz + shiftS, Math.ceil((pMaxZ + MARGIN - originZ) / CELL));
console.log('grid', nx, nz, 'origin', originX.toFixed(3), originZ.toFixed(3), 'shift', shiftW, shiftS);
const cellOf = (sx, sz) => {
  const ix = Math.floor((sx - originX) / CELL), iz = Math.floor((sz - originZ) / CELL);
  return (ix < 0 || ix >= nx || iz < 0 || iz >= nz) ? -1 : iz * nx + ix;
};
const cellCX = ix => originX + (ix + 0.5) * CELL, cellCZ = iz => originZ + (iz + 0.5) * CELL;

// terrain heightfield + diffusion (as generator)
const terH = new Float64Array(nx * nz).fill(-Infinity);
for (const id of [...byId.keys()].filter(i => i.startsWith('T')))
  for (const mi of byId.get(id).meshes) forEachVertex(mi, meshInfo.get(mi).world, (x, y, z) => {
    const c = cellOf(sX(x), sZ(z)); if (c >= 0) terH[c] = Math.max(terH[c], sY(y));
  });
let changed = true;
while (changed) { changed = false;
  for (let iz = 0; iz < nz; iz++) for (let ix = 0; ix < nx; ix++) {
    const i = iz * nx + ix; if (terH[i] !== -Infinity) continue;
    let s = 0, n = 0;
    if (ix > 0 && terH[i-1] !== -Infinity) { s += terH[i-1]; n++; }
    if (ix < nx-1 && terH[i+1] !== -Infinity) { s += terH[i+1]; n++; }
    if (iz > 0 && terH[i-nx] !== -Infinity) { s += terH[i-nx]; n++; }
    if (iz < nz-1 && terH[i+nx] !== -Infinity) { s += terH[i+nx]; n++; }
    if (n) { terH[i] = s / n; changed = true; }
  }
}

// pass 1: B scan
const foot = new Uint8Array(nx * nz);
for (const id of [...byId.keys()].filter(i => i.startsWith('B'))) {
  let by0 = Infinity, by1 = -Infinity;
  for (const mi of byId.get(id).meshes) forEachVertex(mi, meshInfo.get(mi).world, (x, y, z) => {
    by0 = Math.min(by0, y); by1 = Math.max(by1, y);
  });
  if (by1 - by0 < 2) continue;
  for (const mi of byId.get(id).meshes) forEachTriangle(mi, meshInfo.get(mi).world,
    (ax, ay, az, bx, by, bz, cx, cy, cz) => {
      if (Math.min(sY(ay), sY(by), sY(cy)) > 18) return;
      const P = [[sX(ax), sY(ay), sZ(az)], [sX(bx), sY(by), sZ(bz)], [sX(cx), sY(cy), sZ(cz)]];
      for (let e = 0; e < 3; e++) {
        const [x0, y0, z0] = P[e], [x1, y1, z1] = P[(e+1)%3];
        const len = Math.hypot(x1-x0, z1-z0), n = Math.max(1, Math.ceil(len / (CELL/2)));
        for (let k = 0; k <= n; k++) { const t = k/n;
          const px = x0+(x1-x0)*t, pz = z0+(z1-z0)*t, c = cellOf(px, pz);
          if (c < 0) continue;
          const yAt = y0+(y1-y0)*t, g = terH[c];
          if (yAt >= g-1 && yAt <= g+2.5) foot[c] = 1;
        }
      }
      // interior fill (2m replica + fine centers)
      const den = (P[1][2]-P[2][2])*(P[0][0]-P[2][0]) + (P[2][0]-P[1][0])*(P[0][2]-P[2][2]);
      if (Math.abs(den) < 1e-12) return;
      const bary = (px, pz) => {
        const w0 = ((P[1][2]-P[2][2])*(px-P[2][0]) + (P[2][0]-P[1][0])*(pz-P[2][2]))/den;
        const w1 = ((P[2][2]-P[0][2])*(px-P[2][0]) + (P[0][0]-P[2][0])*(pz-P[2][2]))/den;
        return [w0, w1, 1-w0-w1];
      };
      const x0 = Math.min(P[0][0],P[1][0],P[2][0]), x1 = Math.max(P[0][0],P[1][0],P[2][0]);
      const z0 = Math.min(P[0][2],P[1][2],P[2][2]), z1 = Math.max(P[0][2],P[1][2],P[2][2]);
      for (let iz = Math.max(0, Math.floor((z0-originZ)/CELL)); iz <= Math.min(nz-1, Math.floor((z1-originZ)/CELL)); iz++)
        for (let ix = Math.max(0, Math.floor((x0-originX)/CELL)); ix <= Math.min(nx-1, Math.floor((x1-originX)/CELL)); ix++) {
          const w = bary(cellCX(ix), cellCZ(iz));
          if (w[0] < -1e-9 || w[1] < -1e-9 || w[2] < -1e-9) continue;
          const y = w[0]*P[0][1] + w[1]*P[1][1] + w[2]*P[2][1], idx = iz*nx+ix, g = terH[idx];
          if (y >= g-1 && y <= g+2.5) foot[idx] = 1;
        }
    });
}
const snapB = Uint8Array.from(foot);
const count = a => a.reduce((s, v) => s + v, 0);
console.log('pass B cells', count(snapB));

function footprintOccupancy(id) {
  const occ = new Set();
  for (const mi of byId.get(id).meshes) forEachTriangle(mi, meshInfo.get(mi).world,
    (ax, ay, az, bx, by, bz, cx, cy, cz) => {
      const pts = [[sX(ax), sZ(az)], [sX(bx), sZ(bz)], [sX(cx), sZ(cz)]];
      for (let e = 0; e < 3; e++) {
        const [x0, z0] = pts[e], [x1, z1] = pts[(e+1)%3];
        const len = Math.hypot(x1-x0, z1-z0), n = Math.max(1, Math.ceil(len/0.5));
        for (let k = 0; k <= n; k++) { const t = k/n;
          const c = cellOf(x0+(x1-x0)*t, z0+(z1-z0)*t); if (c >= 0) occ.add(c); }
      }
      const den = (pts[1][1]-pts[2][1])*(pts[0][0]-pts[2][0]) + (pts[2][0]-pts[1][0])*(pts[0][1]-pts[2][1]);
      if (Math.abs(den) < 1e-12) return;
      const x0 = Math.min(...pts.map(p=>p[0])), x1 = Math.max(...pts.map(p=>p[0]));
      const z0 = Math.min(...pts.map(p=>p[1])), z1 = Math.max(...pts.map(p=>p[1]));
      for (let iz = Math.floor((z0-originZ)/CELL); iz <= Math.floor((z1-originZ)/CELL); iz++)
        for (let ix = Math.floor((x0-originX)/CELL); ix <= Math.floor((x1-originX)/CELL); ix++) {
          if (ix < 0 || ix >= nx || iz < 0 || iz >= nz) continue;
          const px = cellCX(ix), pz = cellCZ(iz);
          const w0 = ((pts[1][1]-pts[2][1])*(px-pts[2][0]) + (pts[2][0]-pts[1][0])*(pz-pts[2][1]))/den;
          const w1 = ((pts[2][1]-pts[0][1])*(px-pts[2][0]) + (pts[0][0]-pts[2][0])*(pz-pts[2][1]))/den;
          if (w0 < -1e-9 || w1 < -1e-9 || 1-w0-w1 < -1e-9) continue;
          occ.add(iz*nx+ix);
        }
    });
  return occ;
}
const ringOf = occ => [...occ].filter(c => {
  const ix = c % nx, iz = Math.floor(c / nx);
  return [[1,0],[-1,0],[0,1],[0,-1]].some(([dx,dz]) => {
    const jx = ix+dx, jz = iz+dz;
    return jx<0||jx>=nx||jz<0||jz>=nz||!occ.has(jz*nx+jx);
  });
});

// pass 2: patch ring WITH ground band (PR #190 fix A).
const patchAdded = [];
const patchOcc = new Map(); const baseOcc = new Map();
for (const p of patchList) {
  let added = 0;
  if (byId.has(p.building)) {
    const occ = footprintOccupancy(p.building);
    patchOcc.set(p.building, occ);
    const py0b = sY(p.y0), py1b = sY(p.y1), gB = sY(patchTerrain[p.building]);
    const bandOk = c => { const g = terH[c];
      return (py0b <= g + 2.5 && py1b >= g - 1) || (py0b <= gB + 2.5 && py1b >= gB - 1); };
    for (const c of ringOf(occ)) if (!foot[c] && bandOk(c)) { foot[c] = 1; added++; }
  }
  patchAdded.push({ id: p.building, kind: p.kind, added, py0: +sY(p.y0).toFixed(1), py1: +sY(p.y1).toFixed(1),
    gB: +sY(patchTerrain[p.building]).toFixed(1) });
}
const snapPatch = Uint8Array.from(foot);
console.log('after patch ring', count(snapPatch), 'added', count(snapPatch)-count(snapB));

// pass 3: base ring
for (const baseId of Object.keys(baseTerrain)) {
  const occ = footprintOccupancy(baseId);
  baseOcc.set(baseId, occ);
  for (const c of ringOf(occ)) foot[c] = 1;
}
const snapBase = Uint8Array.from(foot);
console.log('after base ring', count(snapBase), 'added', count(snapBase)-count(snapPatch));

// closing
const dil = new Uint8Array(nx*nz);
for (let iz = 0; iz < nz; iz++) for (let ix = 0; ix < nx; ix++) {
  if (!foot[iz*nx+ix]) continue;
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
    const jx = ix+dx, jz = iz+dz;
    if (jx>=0&&jx<nx&&jz>=0&&jz<nz) dil[jz*nx+jx] = 1;
  }
}
const closed = new Uint8Array(nx*nz);
for (let iz = 0; iz < nz; iz++) for (let ix = 0; ix < nx; ix++) {
  if (!dil[iz*nx+ix]) continue;
  let all = true;
  for (let dz = -1; dz <= 1 && all; dz++) for (let dx = -1; dx <= 1; dx++) {
    const jx = ix+dx, jz = iz+dz;
    if (jx<0||jx>=nx||jz<0||jz>=nz||!dil[jz*nx+jx]) { all = false; break; }
  }
  if (all) closed[iz*nx+ix] = 1;
}
const CLASS_B = [[323,389],[323,390],[323,391],[323,392],[323,393],[323,394],[194,309],[194,310],[194,311],[194,312],[194,313],[287,217]];
for (const [ux,uz] of CLASS_B) closed[(uz+shiftS)*nx + ux+shiftW] = 0;
console.log('closed total (full closing)', count(closed), 'closing net', count(closed)-count(snapBase));
// B: closing only fills internal holes: closing-added cells that are
// reachable free space (concave notches / alleys) stay open; unreachable
// interior holes stay filled. Then seal-restore loop below re-adds the
// minimum closing cells needed to keep patch/base occupancy sealed.
const preClose = Uint8Array.from(snapBase);
function flood(grid) {
  const seen = new Uint8Array(nx*nz); const stack = [];
  const spawnC = cellOf(220-centerX, 465-centerZ);
  const seeds = [spawnC];
  for (let ix=0; ix<nx; ix++) { seeds.push(ix); seeds.push((nz-1)*nx+ix); }
  for (let iz=0; iz<nz; iz++) { seeds.push(iz*nx); seeds.push(iz*nx+nx-1); }
  for (const c of seeds) if (c>=0 && !grid[c] && !seen[c]) { seen[c]=1; stack.push(c); }
  while (stack.length) { const c = stack.pop(); const ix=c%nx, iz=(c/nx)|0;
    for (const [dx,dz] of [[1,0],[-1,0],[0,1],[0,-1]]) { const jx=ix+dx, jz=iz+dz;
      if (jx<0||jx>=nx||jz<0||jz>=nz) continue; const j=jz*nx+jx;
      if (!grid[j] && !seen[j]) { seen[j]=1; stack.push(j); } } }
  return seen;
}
const reachPre = flood(preClose);
let closingKept = 0, closingDropped = 0;
for (let i=0;i<nx*nz;i++) {
  if (closed[i] && !preClose[i]) {
    if (reachPre[i]) { closed[i]=0; closingDropped++; } else closingKept++;
  }
}
console.log('B closing internal-only: kept', closingKept, 'dropped(reachable notch)', closingDropped);
// seal check: patch+base occupancy reachable cells
function sealViolations(grid) {
  const reach = flood(grid); const bad = [];
  for (const [id, occ] of [...patchOcc, ...baseOcc]) {
    let n=0; for (const c of occ) if (reach[c]) n++;
    if (n) bad.push({id, n});
  }
  return {reach, bad};
}
let {bad} = sealViolations(closed);
console.log('seal violations after A+B:', bad.length, 'buildings,',
  bad.reduce((a,b)=>a+b.n,0), 'reachable occupancy cells', JSON.stringify(bad.slice(0,20)));
// greedy seal-restore: re-add dropped closing cells (or band-dropped ring
// cells are NOT available here) that most reduce reachable occupancy.
const droppedCells = [];
for (let i=0;i<nx*nz;i++) if (preClose[i]===0 && reachPre[i]) droppedCells.push(i);
// candidates = cells full-closing would fill: recompute from dil/erode result stored? use: free cells with >=6 blocked 8-neighbours in preClose
const cand = [];
for (let iz=0;iz<nz;iz++) for (let ix=0;ix<nx;ix++) { const i=iz*nx+ix;
  if (closed[i]) continue; let nb=0;
  for (let dz=-1;dz<=1;dz++) for (let dx=-1;dx<=1;dx++) { if(!dx&&!dz) continue;
    const jx=ix+dx,jz=iz+dz; if(jx>=0&&jx<nx&&jz>=0&&jz<nz&&preClose[jz*nx+jx]) nb++; }
  if (nb>=5) cand.push(i);
}
let restored = 0;
for (let iter=0; iter<5 && bad.length; iter++) {
  for (const b of bad) { const occ = patchOcc.get(b.id) || baseOcc.get(b.id);
    if (!occ) continue;
    for (const c of ringOf(occ)) if (!closed[c]) { closed[c]=1; restored++; } }
  bad = sealViolations(closed).bad;
}
console.log('seal-restore closing cells re-added:', restored,
  'remaining violations:', bad.length, JSON.stringify(bad.slice(0,20)));
console.log('final blocked total', count(closed));




// write collision json (schema version 2, same field order as shipped)
const footBytes = new Uint8Array(Math.ceil(nx * nz / 8));
for (let i = 0; i < nx * nz; i++) if (closed[i]) footBytes[i >> 3] |= 1 << (i & 7);
const colJson = { version: 2, modelCenter: { x: +centerX.toFixed(3), z: +centerZ.toFixed(3) },
  modelMinY: +minY.toFixed(3), cell: CELL, originX: +originX.toFixed(3), originZ: +originZ.toFixed(3),
  nx, nz, footprintCells: count(closed), footprint: Buffer.from(footBytes).toString('base64') };
if (bad.length) { console.error('seal violations remain:', bad.length); process.exit(1); }
fs.mkdirSync(path.dirname(path.resolve(outPath)), { recursive: true });
fs.writeFileSync(outPath, JSON.stringify(colJson));
console.log('WROTE', outPath, 'footprintCells', colJson.footprintCells);
