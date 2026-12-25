#!/usr/bin/env node
// Negative controls for check_fast_travel.mjs: the real POIs must pass;
// an injected sea point, a point inside a building and a near-shore
// point must each FAIL (turn red). Run: node tools/test_check_fast_travel.mjs
import { execFileSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const guard = join(dirname(fileURLToPath(import.meta.url)), 'check_fast_travel.mjs');
let failures = 0;
function run(extra) {
  try { execFileSync('node', [guard, ...extra], { stdio: 'pipe' }); return 0; }
  catch (e) { return e.status || 1; }
}
function expect(label, extra, wantFail) {
  const code = run(extra);
  const ok = wantFail ? code !== 0 : code === 0;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${label} (exit ${code})`);
  if (!ok) failures++;
}
expect('real POIs pass', [], false);
// The pre-fix 廣東道 point: middle of the harbour west of Harbour City.
expect('sea point [-266,465] fails', ['--extra', 'sea:-266,465'], true);
// Deep harbour south of the promenade.
expect('sea point [100,700] fails', ['--extra', 'sea2:100,700'], true);
// Inside a building footprint (Canton Road frontage block).
expect('wall point fails', ['--extra', 'wall:-136,330'], true);
// #333 canton sign anchor: 1 m from a wall (wall-clip risk).
expect('near-wall point [-258,190] fails', ['--extra', 'nearwall:-258,190'], true);
if (failures) { console.error(`${failures} negative-control failure(s)`); process.exit(1); }
console.log('fast-travel guard negative controls: all ok');
