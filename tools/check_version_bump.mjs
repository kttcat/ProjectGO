#!/usr/bin/env node
// BUILD_VERSION bump guard (diff-based; check_wiring.mjs only sees one tree).
// If a PR changes shipped files of TST or Townplace, that target's
// BUILD_VERSION must differ from the base ref, else real devices keep
// cached modules under the old ?v= and diagnostics report the wrong build.
// Found 2026-12-25: #320 edited townplace/src/20-econ.js, 30-ai.js, 60-ui.js
// and added 66-funnel.js while townplace BUILD_VERSION stayed
// 2026-12-24-townplace-sw-restore-debt.
// Not shipped (no bump needed): *.md, tools/ and tests/ subtrees.
// Usage: node tools/check_version_bump.mjs <baseRef> [repoRoot]
import { execFileSync } from 'node:child_process';

const [base, root = '.'] = process.argv.slice(2);
if (!base) { console.error('usage: node tools/check_version_bump.mjs <baseRef> [repoRoot]'); process.exit(2); }
const git = (...a) => execFileSync('git', ['-C', root, ...a], { encoding: 'utf8' });
const TARGETS = [
  { name: 'tst', dir: 'tst/', def: 'tst/js/config.js' },
  { name: 'townplace', dir: 'townplace/', def: 'townplace/src/00-util.js' },
];
const shipped = (f, dir) => f.startsWith(dir) && !f.endsWith('.md') && !/\/(tools|tests?)\//.test(f.slice(dir.length - 1));
const verOf = (ref, file) => {
  try {
    const t = ref ? git('show', `${ref}:${file}`) : git('show', `:${file}`);
    return (t.match(/BUILD_VERSION\s*=\s*['"]([^'"]+)['"]/) || [])[1] || null;
  } catch { return null; }
};
const mergeBase = git('merge-base', base, 'HEAD').trim();
const changed = git('diff', '--name-only', mergeBase, 'HEAD').split('\n').filter(Boolean);
let bad = 0;
for (const t of TARGETS) {
  const hits = changed.filter((f) => shipped(f, t.dir));
  if (!hits.length) { console.log(`${t.name}: no shipped change`); continue; }
  const before = verOf(mergeBase, t.def), after = verOf('HEAD', t.def);
  if (before && before === after) {
    bad++;
    console.error(`BUMP FAIL ${t.name}: ${hits.length} shipped file(s) changed (${hits.slice(0, 5).join(', ')}${hits.length > 5 ? ', …' : ''}) but BUILD_VERSION still '${after}'. Run: node tools/bump_version.mjs ${t.name} <YYYY-MM-DD-slug>`);
  } else console.log(`${t.name}: ${hits.length} shipped change(s), BUILD_VERSION ${before} -> ${after}`);
}
process.exit(bad ? 1 : 0);
