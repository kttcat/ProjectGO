// Collision mask consistency check (no deps).
// Usage:
//   node tools/collision/check_collision.mjs [file] [--against <old-file>]
// Default file: tst/buildings-collision.json
// Checks: schema fields, decoded byte length == ceil(nx*nz/8),
// set-bit count == footprintCells, no set bits beyond nx*nz.
// With --against, also prints added/removed cell counts vs the old mask
// (grid geometry must match). Exit 1 on any inconsistency.
import fs from 'node:fs';

const args = process.argv.slice(2);
const againstIdx = args.indexOf('--against');
const againstPath = againstIdx >= 0 ? args[againstIdx + 1] : null;
const file = args.find((a, i) => !a.startsWith('--') && (againstIdx < 0 || i !== againstIdx + 1))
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
