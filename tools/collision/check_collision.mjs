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
// and their clusters, and diffs the overlap cell set against
// road-blk-baseline.json beside this script: any overlap cell not in the
// baseline fails, even if the total decreases (a net drop must not hide
// newly blocked cells). Cluster count is reported, not capped: clearing
// cells can split one cluster into two, so a cap would block legitimate
// fixes. 8-connectivity merges clusters that touch only diagonally, so
// clusters4 is printed alongside; neither is capped. Exit 1 on failure.
import fs from 'node:fs';

// Baseline pinned in road-blk-baseline.json: measured 2026-12-25 on main
// bf1b1cd (collision blob 97eb43f, roads blob ba972f1): roadBlk 1205
// cells, 96 clusters at 8-connectivity, 136 at 4-connectivity. The cell
// list only shrinks as fixes land; never add cells to make it pass.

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
  const clustersOf = (cells, conn) => {
    const seen = new Set(), out = [];
    for (const start of cells) {
      if (seen.has(start)) continue;
      const stack = [start]; seen.add(start); const members = [];
      while (stack.length) {
        const i = stack.pop(), x = i % cur.d.nx, z = (i / cur.d.nx) | 0;
        members.push(i);
        for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dz) continue;
          if (conn === 4 && Math.abs(dx) + Math.abs(dz) !== 1) continue;
          const jx = x + dx, jz = z + dz;
          if (jx < 0 || jx >= cur.d.nx || jz < 0 || jz >= cur.d.nz) continue;
          const j = jz * cur.d.nx + jx;
          if (cells.has(j) && !seen.has(j)) { seen.add(j); stack.push(j); }
        }
      }
      out.push(members);
    }
    return out.sort((a, b) => b.length - a.length);
  };
  const cl8 = clustersOf(overlap, 8), cl4 = clustersOf(overlap, 4);
  const centroid = members => {
    let sx = 0, sz = 0;
    for (const i of members) { sx += i % cur.d.nx; sz += (i / cur.d.nx) | 0; }
    return [cur.d.originX + (sx / members.length + 0.5) * cur.d.cell,
            cur.d.originZ + (sz / members.length + 0.5) * cur.d.cell];
  };
  const cellXY = i => [cur.d.originX + (i % cur.d.nx + 0.5) * cur.d.cell,
                       cur.d.originZ + (((i / cur.d.nx) | 0) + 0.5) * cur.d.cell];
  console.log(`align cell=${cur.d.cell}m collision ${cur.d.nx}x${cur.d.nz} ` +
    `origin=(${cur.d.originX}, ${cur.d.originZ}) roads ${r.nx}x${r.nz} ` +
    `origin=(${r.originX}, ${r.originZ}) offset=(${dxF}, ${dzF}) cells`);
  console.log(`roads ${roadsPath} v${r.version}: roadCells=${r.roadCells} ` +
    `roadBlk=${overlap.size} clusters8=${cl8.length} clusters4=${cl4.length} ` +
    `largest8=${cl8.length ? `${cl8[0].length} cells @ (${centroid(cl8[0]).map(v => v.toFixed(1)).join(', ')})` : 'none'}`);

  const basePath = new URL('./road-blk-baseline.json', import.meta.url);
  const base = JSON.parse(fs.readFileSync(basePath, 'utf8'));
  if (base.cell !== cur.d.cell || base.nx !== cur.d.nx || base.nz !== cur.d.nz ||
      base.originX !== cur.d.originX || base.originZ !== cur.d.originZ) {
    console.error('FAIL baseline grid geometry differs from collision grid; ' +
      'regenerate the baseline deliberately, do not reuse cell indices');
    process.exit(1);
  }
  const baseCells = new Set(base.cells);
  const added = [...overlap].filter(i => !baseCells.has(i)).sort((a, b) => a - b);
  const removed = [...baseCells].filter(i => !overlap.has(i)).sort((a, b) => a - b);
  console.log(`baseline ${base.sourceCommit.slice(0, 7)} (${base.measured}): ` +
    `roadBlk ${base.roadBlk} -> ${overlap.size}, removed ${removed.length}, added ${added.length}`);
  if (removed.length)
    console.log(`removed cells (fix landed; shrink baseline in same PR): ` +
      removed.slice(0, 20).map(i => `(${cellXY(i).map(v => v.toFixed(0)).join(',')})`).join(' ') +
      (removed.length > 20 ? ` ... +${removed.length - 20} more` : ''));
  if (added.length) {
    const addedSet = new Set(added);
    console.error(`FAIL ${added.length} newly blocked road cell(s) not in baseline:`);
    for (const i of added.slice(0, 20))
      console.error(` - cell ${i} @ (${cellXY(i).map(v => v.toFixed(1)).join(', ')})`);
    if (added.length > 20) console.error(` - ... +${added.length - 20} more`);
    for (const members of cl8) {
      const nNew = members.filter(i => addedSet.has(i)).length;
      if (nNew) console.error(` - in cluster8 of ${members.length} cells @ ` +
        `(${centroid(members).map(v => v.toFixed(1)).join(', ')}): ${nNew} new`);
    }
    console.error('Fix the mask; do not add cells to the baseline to pass.');
    process.exit(1);
  }
}
