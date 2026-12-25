// Collision mask consistency check (no deps).
// Usage:
//   node tools/collision/check_collision.mjs [file] [--against <old-file>]
//   node tools/collision/check_collision.mjs [file] --roads [roads-file]
// Default file: tst/buildings-collision.json; default roads: tst/roads.json.
// Checks: schema fields, decoded byte length == ceil(nx*nz/8),
// set-bit count == footprintCells, no set bits beyond nx*nz.
// With --against, also prints added/removed cell counts vs the old mask
// (grid geometry must match).
// With --roads, also counts road cells blocked by the footprint (roadBlk)
// and their 8-connectivity clusters, and fails if roadBlk rises above the
// baseline below (only decreases allowed). Cluster count is reported, not
// capped: clearing cells can split one cluster into two, so a cap would
// block legitimate fixes. Exit 1 on any inconsistency.
import fs from 'node:fs';

// Baseline measured on main data (2026-12-25): roadBlk 1205 cells in
// 96 clusters (8-connectivity; 4-connectivity gives 136). Lower this
// number when a fix lands; never raise it to make the check pass.
const ROAD_BLK_BASELINE = 1205;

const args = process.argv.slice(2);
const againstIdx = args.indexOf('--against');
const againstPath = againstIdx >= 0 ? args[againstIdx + 1] : null;
const roadsIdx = args.indexOf('--roads');
const roadsArg = roadsIdx >= 0 ? args[roadsIdx + 1] : null;
const roadsPath = roadsIdx >= 0
  ? (roadsArg && !roadsArg.startsWith('--') ? roadsArg : 'tst/roads.json')
  : null;
const consumed = new Set([againstIdx + 1, roadsIdx + 1].filter(i => i > 0));
const file = args.find((a, i) => !a.startsWith('--') && !consumed.has(i))
  || 'tst/buildings-collision.json';

function load(p) {
  const d = JSON.parse(fs.readFileSync(p, 'utf8'));
  const errs = [];
  if (d.version !== 2) errs.push(`version=${d.version}, expected 2`);
  for (const k of ['cell', 'originX', 'originZ', 'nx', 'nz', 'footprintCells'])
    if (typeof d[k] !== 'number') errs.push(`${k} missing/not a number`);
  if (!d.modelCenter || typeof d.modelCenter.x !== 'number' || typeof d.modelCenter.z !== 'number')
    errs.push('modelCenter missing');
  if (typeof d.footprint !== 'string') errs.push('footprint missing');
  if (errs.length) return { d, errs };
  const bytes = Buffer.from(d.footprint, 'base64');
  const expectBytes = Math.ceil(d.nx * d.nz / 8);
  if (bytes.length !== expectBytes)
    errs.push(`decoded bytes ${bytes.length} != ceil(nx*nz/8)=${expectBytes}`);
  let bits = 0;
  for (const b of bytes) { let v = b; while (v) { bits += v & 1; v >>= 1; } }
  if (bits !== d.footprintCells)
    errs.push(`set bits ${bits} != footprintCells ${d.footprintCells}`);
  for (let i = d.nx * d.nz; i < bytes.length * 8; i++)
    if ((bytes[i >> 3] >> (i & 7)) & 1) { errs.push(`set bit beyond grid at ${i}`); break; }
  return { d, bytes, bits, errs };
}

const cur = load(file);
if (cur.errs.length) {
  console.error(`FAIL ${file}:`); for (const e of cur.errs) console.error(' -', e);
  process.exit(1);
}
console.log(`OK ${file}: ${cur.d.nx}x${cur.d.nz} cell=${cur.d.cell} ` +
  `footprintCells=${cur.d.footprintCells} bytes=${cur.bytes.length}`);

if (againstPath) {
  const old = load(againstPath);
  if (old.errs.length) {
    console.error(`FAIL ${againstPath}:`); for (const e of old.errs) console.error(' -', e);
    process.exit(1);
  }
  const a = old.d, b = cur.d;
  if (a.nx !== b.nx || a.nz !== b.nz || a.cell !== b.cell ||
      a.originX !== b.originX || a.originZ !== b.originZ) {
    console.error('FAIL grid geometry differs between masks; cell diff not comparable');
    process.exit(1);
  }
  let added = 0, removed = 0;
  for (let i = 0; i < b.nx * b.nz; i++) {
    const o = (old.bytes[i >> 3] >> (i & 7)) & 1, n = (cur.bytes[i >> 3] >> (i & 7)) & 1;
    if (n && !o) added++; else if (o && !n) removed++;
  }
  console.log(`diff vs ${againstPath}: added ${added} cells, removed ${removed} cells ` +
    `(net ${added - removed >= 0 ? '+' : ''}${added - removed})`);
}

if (roadsPath) {
  const r = JSON.parse(fs.readFileSync(roadsPath, 'utf8'));
  const errs = [];
  for (const k of ['cell', 'originX', 'originZ', 'nx', 'nz', 'roadCells'])
    if (typeof r[k] !== 'number') errs.push(`roads ${k} missing/not a number`);
  if (typeof r.coverage !== 'string') errs.push('roads coverage missing');
  if (!errs.length && r.cell !== cur.d.cell)
    errs.push(`roads cell ${r.cell} != collision cell ${cur.d.cell}`);
  // Origins must differ by a whole number of cells, else overlap is undefined.
  const dxRaw = (r.originX - cur.d.originX) / cur.d.cell;
  const dzRaw = (r.originZ - cur.d.originZ) / cur.d.cell;
  const dxF = Math.round(dxRaw), dzF = Math.round(dzRaw);
  if (!errs.length && (Math.abs(dxRaw - dxF) > 1e-6 || Math.abs(dzRaw - dzF) > 1e-6))
    errs.push(`roads origin offset (${dxRaw}, ${dzRaw}) cells is not integral`);
  if (errs.length) {
    console.error(`FAIL ${roadsPath}:`); for (const e of errs) console.error(' -', e);
    process.exit(1);
  }
  const rBytes = Buffer.from(r.coverage, 'base64');
  const bit = (bytes, i) => (bytes[i >> 3] >> (i & 7)) & 1;
  let roadBits = 0;
  for (let i = 0; i < r.nx * r.nz; i++) roadBits += bit(rBytes, i);
  if (roadBits !== r.roadCells) {
    console.error(`FAIL ${roadsPath}: set bits ${roadBits} != roadCells ${r.roadCells}`);
    process.exit(1);
  }
  const overlap = new Set();
  for (let iz = 0; iz < r.nz; iz++) for (let ix = 0; ix < r.nx; ix++) {
    if (!bit(rBytes, iz * r.nx + ix)) continue;
    const cx = ix + dxF, cz = iz + dzF;
    if (cx < 0 || cx >= cur.d.nx || cz < 0 || cz >= cur.d.nz) continue;
    if (bit(cur.bytes, cz * cur.d.nx + cx)) overlap.add(cz * cur.d.nx + cx);
  }
  // 8-connectivity clusters of blocked road cells.
  const seen = new Set(), sizes = [];
  let largest = null;
  for (const start of overlap) {
    if (seen.has(start)) continue;
    const stack = [start]; seen.add(start);
    let n = 0, sx = 0, sz = 0;
    while (stack.length) {
      const i = stack.pop(), x = i % cur.d.nx, z = (i / cur.d.nx) | 0;
      n++; sx += x; sz += z;
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dz) continue;
        const jx = x + dx, jz = z + dz;
        if (jx < 0 || jx >= cur.d.nx || jz < 0 || jz >= cur.d.nz) continue;
        const j = jz * cur.d.nx + jx;
        if (overlap.has(j) && !seen.has(j)) { seen.add(j); stack.push(j); }
      }
    }
    sizes.push(n);
    if (!largest || n > largest.n)
      largest = { n, x: cur.d.originX + (sx / n + 0.5) * cur.d.cell,
                  z: cur.d.originZ + (sz / n + 0.5) * cur.d.cell };
  }
  sizes.sort((a, b) => b - a);
  console.log(`roads ${roadsPath}: roadCells=${r.roadCells} roadBlk=${overlap.size} ` +
    `(baseline <=${ROAD_BLK_BASELINE}) clusters8=${sizes.length} ` +
    `largest=${largest ? `${largest.n} cells @ (${largest.x.toFixed(1)}, ${largest.z.toFixed(1)})` : 'none'}`);
  if (overlap.size > ROAD_BLK_BASELINE) {
    console.error(`FAIL roadBlk ${overlap.size} > baseline ${ROAD_BLK_BASELINE}: ` +
      'new road cells are blocked by collision; fix the mask, do not raise the baseline');
    process.exit(1);
  }
}
