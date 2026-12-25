#!/usr/bin/env node
// One-shot BUILD_VERSION bump. Rewrites every place check_wiring.mjs
// checks, so a bump can no longer be half-done by hand.
// Found 2026-12-25 on main 4ea863d: #321 bumped tst/js/config.js but left
// all 33 ?v= refs in tst/index.html at the old version (new entry over
// stale cached submodules), and #320 added townplace/src/66-funnel.js
// without importmap / SW shell entries (offline first open cannot
// resolve it) while editing 3 Townplace modules without a bump.
// Usage: node tools/bump_version.mjs <tst|townplace> <YYYY-MM-DD-slug> [repoRoot]
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const [target, v, root = '.'] = process.argv.slice(2);
if (!['tst', 'townplace'].includes(target) || !/^\d{4}-\d{2}-\d{2}-[a-z0-9][a-z0-9-]*$/.test(v || '')) {
  console.error('usage: node tools/bump_version.mjs <tst|townplace> <YYYY-MM-DD-slug> [repoRoot]');
  process.exit(2);
}
const P = (p) => join(root, p);
const rd = (p) => readFileSync(P(p), 'utf8');
const VER = /\?v=\d{4}-\d{2}-\d{2}-[a-z0-9][a-z0-9-]*/g;

function setDef(file) {
  const t = rd(file);
  const n = t.replace(/(BUILD_VERSION\s*=\s*['"])[^'"]+(['"])/, `$1${v}$2`);
  if (n === t && !t.includes(`'${v}'`)) throw new Error(`${file}: BUILD_VERSION definition not found`);
  writeFileSync(P(file), n);
}
function rebuildImportmap(html, dir, prefix, exempt) {
  const m = html.match(/<script type="importmap">([\s\S]*?)<\/script>/);
  if (!m) throw new Error('importmap not found');
  const imports = JSON.parse(m[1]).imports || {};
  const out = {};
  for (const [k, val] of Object.entries(imports)) if (!k.startsWith(prefix)) out[k] = val;
  const mods = readdirSync(P(dir)).filter((f) => f.endsWith('.js') && !exempt.has(f)).sort();
  for (const f of mods) out[`${prefix}${f}`] = `${prefix}${f}?v=${v}`;
  // Keep the existing 1-space (townplace) / 2-space (tst) indent style.
  const ind = (m[1].match(/\n( +)"imports"/) || [, ' '])[1];
  const body = JSON.stringify({ imports: out }, null, ind.length).replace(/\n/g, '\n');
  return html.replace(m[0], `<script type="importmap">\n${body}\n</script>`);
}

if (target === 'tst') {
  setDef('tst/js/config.js');
  let html = rd('tst/index.html').replace(VER, `?v=${v}`);
  html = rebuildImportmap(html, 'tst/js', './js/', new Set(['main.js', 'crash-guard.js', 'boot-guard.js', 'merge-worker.js']));
  writeFileSync(P('tst/index.html'), html);
} else {
  setDef('townplace/src/00-util.js');
  let html = rd('townplace/index.html').replace(VER, `?v=${v}`);
  html = rebuildImportmap(html, 'townplace/src', './src/', new Set(['90-main.js']));
  writeFileSync(P('townplace/index.html'), html);
  let sw = rd('townplace/sw.js').replace(/'townplace-shell-[^']+'/, `'townplace-shell-${v}'`);
  const mods = readdirSync(P('townplace/src')).filter((f) => f.endsWith('.js')).sort();
  const shell = ['./index.html', './manifest.webmanifest', ...mods.map((f) => `./src/${f}?v=${v}`)];
  sw = sw.replace(/const SHELL = \[[\s\S]*?\];/, `const SHELL = [\n${shell.map((s) => `  '${s}',`).join('\n')}\n];`);
  writeFileSync(P('townplace/sw.js'), sw);
}
console.log(`bumped ${target} -> ${v}`);
