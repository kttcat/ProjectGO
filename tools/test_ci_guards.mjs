// Negative controls for the CI collision / world-pack guards (no deps
// besides python3; PyYAML needed for the yaml-required cases).
// Each case mutates a temp copy, never the working tree, and asserts the
// guard's exit code. Exit 1 if any guard fails to block (or blocks clean).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ci-guards-'));
let fail = 0;
const run = (cmd, args, env = {}) =>
  spawnSync(cmd, args, { cwd: root, encoding: 'utf8', env: { ...process.env, ...env } });
function expect(name, r, wantOk) {
  const ok = r.status === 0;
  const pass = ok === wantOk;
  console.log(`${pass ? 'PASS' : 'FAIL'} ${name}: exit ${r.status} (want ${wantOk ? 0 : 'non-zero'})`);
  if (!pass) { fail = 1; process.stdout.write(r.stdout + r.stderr); }
}

// --- Collision: road-block baseline may only shrink ---
const colPath = path.join(root, 'tst/buildings-collision.json');
const roads = JSON.parse(fs.readFileSync(path.join(root, 'tst/roads.json'), 'utf8'));
const col = JSON.parse(fs.readFileSync(colPath, 'utf8'));
const chk = 'tools/collision/check_collision.mjs';
expect('collision clean main', run('node', [chk, colPath, '--roads']), true);

// Find a road cell that is currently open in the mask and block it.
const rb = Buffer.from(roads.coverage, 'base64');
const cb = Buffer.from(col.footprint, 'base64');
const bit = (b, i) => (b[i >> 3] >> (i & 7)) & 1;
const dx = Math.round((roads.originX - col.originX) / col.cell);
const dz = Math.round((roads.originZ - col.originZ) / col.cell);
let target = -1;
for (let iz = 0; iz < roads.nz && target < 0; iz++) for (let ix = 0; ix < roads.nx; ix++) {
  if (!bit(rb, iz * roads.nx + ix)) continue;
  const cx = ix + dx, cz = iz + dz;
  if (cx < 0 || cx >= col.nx || cz < 0 || cz >= col.nz) continue;
  const ci = cz * col.nx + cx;
  if (!bit(cb, ci)) { target = ci; break; }
}
if (target < 0) { console.log('FAIL no open road cell found for mutation'); fail = 1; }
else {
  const mb = Buffer.from(cb); mb[target >> 3] |= 1 << (target & 7);
  const m = { ...col, footprint: mb.toString('base64'), footprintCells: col.footprintCells + 1 };
  const p = path.join(tmp, 'collision-plus1.json');
  fs.writeFileSync(p, JSON.stringify(m));
  expect(`collision +1 road cell (${target}) blocked`, run('node', [chk, p, '--roads']), false);
}

// --- World-pack: mirror + zone-01 environment + PyYAML required ---
function copyPack() {
  const d = fs.mkdtempSync(path.join(tmp, 'wp-'));
  fs.cpSync(path.join(root, 'world-pack'), path.join(d, 'world-pack'), { recursive: true });
  return path.join(d, 'world-pack/scripts/validate_pack.py');
}
const REQ = { WORLD_PACK_REQUIRE_YAML: '1' };
expect('world-pack clean', run('python3', [copyPack()], REQ), true);
{
  const v = copyPack();
  fs.rmSync(path.join(path.dirname(v), '../zones/zone-01-townplace/environment.yaml'));
  expect('world-pack zone-01 environment.yaml deleted', run('python3', [v], REQ), false);
}
{
  const v = copyPack();
  fs.appendFileSync(path.join(path.dirname(v), '../zones/zone-01-townplace/environment.yaml'), '\nbad: [unclosed\n');
  expect('world-pack zone-01 environment.yaml broken YAML', run('python3', [v], REQ), false);
}
{
  // Hide PyYAML: a stub dir first on sys.path whose yaml.py raises ImportError.
  const v = copyPack();
  const stub = fs.mkdtempSync(path.join(tmp, 'noyaml-'));
  fs.writeFileSync(path.join(stub, 'yaml.py'), 'raise ImportError("hidden for test")\n');
  expect('world-pack PyYAML missing + REQUIRE=1', run('python3', [v], { ...REQ, PYTHONPATH: stub }), false);
  expect('world-pack PyYAML missing, local default (SKIPPED ok)', run('python3', [v], { PYTHONPATH: stub }), true);
}

// --- TST car ride: lives here because the workflow file cannot be pushed
// by the app, and this step already runs on every PR ---
{ const r = run('node', ['tools/test_vehicle_smoke.mjs']); expect('TST car smoke (in, drive, wall, out)', r, true); process.stdout.write(r.stdout); }

fs.rmSync(tmp, { recursive: true, force: true });
console.log(fail ? 'ci guards negative control: FAILED' : 'ci guards negative control: all passed');
process.exit(fail);
