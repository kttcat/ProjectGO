#!/usr/bin/env node
// Negative controls for check_version_bump.mjs and bump_version.mjs.
// Each "fail" case must exit non-zero; each "pass" case must exit 0.
// Run: node tools/test_version_tools.mjs
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
let failures = 0;
const sh = (cwd, cmd, args) => { try { execFileSync(cmd, args, { cwd, stdio: 'pipe' }); return 0; } catch (e) { return e.status ?? 1; } };
const write = (dir, files) => { for (const [p, t] of Object.entries(files)) { mkdirSync(join(dir, dirname(p)), { recursive: true }); writeFileSync(join(dir, p), t); } };
function repo() {
  const d = mkdtempSync(join(tmpdir(), 'bump-'));
  sh(d, 'git', ['init', '-q', '-b', 'main']);
  write(d, {
    'tst/js/config.js': "export const BUILD_VERSION = '2026-12-01-a';\n",
    'tst/js/x.js': 'export const x = 1;\n',
    'townplace/src/00-util.js': "export const BUILD_VERSION = '2026-12-01-t';\n",
    'townplace/src/10-a.js': 'export {};\n',
  });
  sh(d, 'git', ['add', '-A']);
  sh(d, 'git', ['-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-qm', 'base']);
  sh(d, 'git', ['checkout', '-qb', 'pr']);
  return d;
}
const commit = (d) => { sh(d, 'git', ['add', '-A']); sh(d, 'git', ['-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-qm', 'pr']); };
function expect(name, setup, wantPass) {
  const d = repo(); setup(d); commit(d);
  const code = sh(d, 'node', [join(here, 'check_version_bump.mjs'), 'main', d]);
  if ((code === 0) !== wantPass) { console.error(`FAIL ${name}: exit=${code}`); failures++; } else console.log(`ok ${name}`);
}
expect('docs-only change passes', (d) => write(d, { 'tst/NOTES.md': 'x' }), true);
expect('tst code change without bump fails', (d) => write(d, { 'tst/js/x.js': 'export const x = 2;\n' }), false);
expect('tst code change with bump passes', (d) => write(d, { 'tst/js/x.js': 'export const x = 2;\n', 'tst/js/config.js': "export const BUILD_VERSION = '2026-12-02-b';\n" }), true);
expect('townplace new module without bump fails (#320 case)', (d) => write(d, { 'townplace/src/66-funnel.js': 'export {};\n' }), false);
expect('tst bump does not cover townplace change', (d) => write(d, { 'townplace/src/10-a.js': 'export const a=1;\n', 'tst/js/config.js': "export const BUILD_VERSION = '2026-12-02-b';\n" }), false);
expect('townplace/tools change needs no bump', (d) => write(d, { 'townplace/tools/test.js': '1;\n' }), true);

// bump_version.mjs: output must satisfy check_wiring.mjs (half-bump case from #321).
{
  const d = mkdtempSync(join(tmpdir(), 'bumpw-'));
  const old = '2026-12-01-old';
  write(d, {
    'tst/js/config.js': "export const BUILD_VERSION = '2026-12-02-new';\n",
    'tst/js/main.js': "import { BUILD_VERSION } from './config.js';\nimport { initCompass } from './compass.js';\ninitCompass();\nconsole.log(BUILD_VERSION);\n",
    'tst/js/compass.js': 'export function initCompass() {}\n',
    'tst/js/crash-guard.js': '// classic\n',
    'tst/index.html': `<link rel="stylesheet" href="./style.css?v=${old}"><script type="importmap">{\n  "imports": {\n    "./js/config.js": "./js/config.js?v=${old}"\n  }\n}</script><script src="./js/crash-guard.js?v=${old}"></script><script type="module" src="./js/main.js?v=${old}"></script>`,
    'townplace/src/00-util.js': `export const BUILD_VERSION = '${old}';\n`,
    'townplace/src/60-ui.js': "import { funnelMark } from './66-funnel.js';\nfunnelMark();\nexport {};\n",
    'townplace/src/66-funnel.js': 'export function funnelMark() {}\n',
    'townplace/src/90-main.js': "import './60-ui.js';\nimport './00-util.js';\n",
    'townplace/index.html': `<style>:focus-visible{outline:2px solid #000}@media (prefers-reduced-motion: reduce){*{transition:none}}</style><script type="importmap">{\n "imports": {\n  "./src/00-util.js": "./src/00-util.js?v=${old}",\n  "./src/60-ui.js": "./src/60-ui.js?v=${old}"\n }\n}</script><script type="module" src="./src/90-main.js?v=${old}"></script><script>navigator.serviceWorker.register('./sw.js?v=${old}'); const hadController=1; let pendingReload; 'controllerchange'; 'townplace-sw-reload-restore'; 'pageshow persisted townplace-sw-stale getRegistration detail.savedAt'</script>`,
    // check 10 (motion/focus) clean tokens, same as test_check_wiring fixture
    'index.html': "<style>.card:focus-visible{outline:2px solid #c48287}</style><script>const mq=matchMedia('(prefers-reduced-motion: reduce)');let raf=0;function draw(){kick()}draw(0);function kick(){if(!raf&&!mq.matches&&!document.hidden)raf=requestAnimationFrame(draw)}document.addEventListener('visibilitychange',kick);mq.addEventListener?.('change',kick);</script>",
    'tst/style.css': ':focus-visible{outline:2px solid #000}@media (prefers-reduced-motion: reduce){*{transition:none}}',
    'townplace/sw.js': `const CACHE = 'townplace-shell-${old}';\nconst SHELL = [\n  './index.html',\n  './manifest.webmanifest',\n  './src/00-util.js?v=${old}',\n];\ncache.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' })));\nself.skipWaiting(); self.clients.claim();\n`,
  });
  const guard = join(here, 'check_wiring.mjs');
  const before = sh(d, 'node', [guard, d]);
  const b1 = sh(d, 'node', [join(here, 'bump_version.mjs'), 'tst', '2026-12-02-new', d]);
  const b2 = sh(d, 'node', [join(here, 'bump_version.mjs'), 'townplace', '2026-12-02-town', d]);
  const after = sh(d, 'node', [guard, d]);
  const bad = sh(d, 'node', [join(here, 'bump_version.mjs'), 'tst', 'not-a-version', d]);
  const ok = before !== 0 && b1 === 0 && b2 === 0 && after === 0 && bad !== 0
    && readFileSync(join(d, 'townplace/sw.js'), 'utf8').includes('66-funnel.js?v=2026-12-02-town');
  if (!ok) { console.error(`FAIL bump_version repairs half-bump: before=${before} b1=${b1} b2=${b2} after=${after} bad=${bad}`); failures++; }
  else console.log('ok bump_version repairs half-bump + missing module, rejects bad slug');
}
if (failures) { console.error(`version-tool tests: ${failures} failure(s)`); process.exit(1); }
console.log('version-tool tests: all pass');
