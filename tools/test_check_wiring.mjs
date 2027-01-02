#!/usr/bin/env node
// Negative controls for check_wiring.mjs: each fixture must FAIL, and the
// clean fixture must pass. Run: node tools/test_check_wiring.mjs
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { exportsOf, undeclaredSiblings } from './undeclared_siblings.mjs';
import { CLEAN_HOME, CLEAN_LOOP } from './homepage_motion_rules.mjs';

const guard = join(dirname(fileURLToPath(import.meta.url)), 'check_wiring.mjs');
let failures = 0;

const SAFARI_HTML = "; addEventListener('pageshow',e=>{if(e.persisted)reloading=false}); dispatchEvent(new Event('townplace-sw-stale')); navigator.serviceWorker.getRegistration(); const flag=detail.savedAt;";
const CLEAN_SW = "const CACHE = 'townplace-shell-2026-12-23-town-fixture'; const SHELL = ['./index.html', './manifest.webmanifest', './src/00-util.js?v=2026-12-23-town-fixture', './src/60-ui.js?v=2026-12-23-town-fixture', './src/90-main.js?v=2026-12-23-town-fixture']; cache.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' }))); self.skipWaiting(); self.clients.claim();\n";
const BASE_TOWN_HTML = '<style>:focus-visible{outline:2px solid #000}@media (prefers-reduced-motion: reduce){*{transition:none}}</style><script type="importmap">{"imports":{"./src/00-util.js":"./src/00-util.js?v=2026-12-23-town-fixture","./src/60-ui.js":"./src/60-ui.js?v=2026-12-23-town-fixture"}}</script><script type="module" src="./src/90-main.js?v=2026-12-23-town-fixture"></script><script>navigator.serviceWorker.register(\'./sw.js?v=2026-12-23-town-fixture\'); const hadController=!!navigator.serviceWorker.controller; let pendingReload=false; navigator.serviceWorker.addEventListener(\'controllerchange\',()=>{if(hadController){sessionStorage.setItem(\'townplace-sw-reload-restore\',\'1\');location.reload()}})';
const FOCUS_CSS = ':focus-visible{outline:2px solid #000}@media (prefers-reduced-motion: reduce){*{transition:none}}';

function fixture(files) {
  const dir = mkdtempSync(join(tmpdir(), 'wiring-'));
  const base = {
    'tst/index.html': '<script type="importmap">{"imports":{"./js/compass.js":"./js/compass.js?v=2026-12-23-fixture","./js/config.js":"./js/config.js?v=2026-12-23-fixture"}}</script><link rel="stylesheet" href="./style.css?v=2026-12-23-fixture"><script src="./js/crash-guard.js?v=2026-12-23-fixture"></script><script type="module" src="./js/main.js?v=2026-12-23-fixture"></script>',
    'townplace/index.html': '<style>' + FOCUS_CSS + '</style><script type="importmap">{"imports":{"./src/00-util.js":"./src/00-util.js?v=2026-12-23-town-fixture","./src/60-ui.js":"./src/60-ui.js?v=2026-12-23-town-fixture"}}</script><script type="module" src="./src/90-main.js?v=2026-12-23-town-fixture"></script><script>navigator.serviceWorker.register(\'./sw.js?v=2026-12-23-town-fixture\'); const hadController=!!navigator.serviceWorker.controller; let pendingReload=false; navigator.serviceWorker.addEventListener(\'controllerchange\',()=>{if(hadController){sessionStorage.setItem(\'townplace-sw-reload-restore\',\'1\');location.reload()}})' + SAFARI_HTML + '</script>',
    'townplace/sw.js': CLEAN_SW,
    'index.html': CLEAN_HOME,
    'gallery/gallery.js': CLEAN_LOOP,
    'tst/style.css': FOCUS_CSS,
    'townplace/src/00-util.js': "export const BUILD_VERSION = '2026-12-23-town-fixture';\n",
    'tst/js/crash-guard.js': '// classic script\n',
    'tst/js/compass.js': 'export function initCompass() {}\n',
    'tst/js/config.js': "export const BUILD_VERSION = '2026-12-23-fixture';\n",
    'tst/js/main.js': "import { initCompass } from './compass.js';\nimport { BUILD_VERSION } from './config.js';\ninitCompass({});\nconsole.log(BUILD_VERSION);\n",
    'townplace/src/90-main.js': "import './60-ui.js';\nimport './00-util.js';\n",
    'townplace/src/60-ui.js': 'export {};\n',
  };
  for (const [path, text] of Object.entries({ ...base, ...files })) {
    if (text === null) continue;
    mkdirSync(join(dir, dirname(path)), { recursive: true });
    writeFileSync(join(dir, path), text);
  }
  return dir;
}

function run(dir) {
  try {
    execFileSync('node', [guard, dir], { stdio: 'pipe' });
    return 0;
  } catch (e) {
    return e.status ?? 1;
  }
}

function expect(name, files, wantPass) {
  const code = run(fixture(files));
  const pass = code === 0;
  if (pass !== wantPass) {
    console.error(`FAIL ${name}: exit=${code}, want ${wantPass ? 'pass' : 'fail'}`);
    failures++;
  } else {
    console.log(`ok ${name}`);
  }
}

expect('clean fixture passes', {}, true);
// P0-3 check 8: boot-guard present -> must load first, versioned, and
// diag.js must still close the boot record.
const BG_FILES = (htmlTail, diagText) => ({
  'tst/index.html': '<script type="importmap">{"imports":{"./js/compass.js":"./js/compass.js?v=2026-12-23-fixture","./js/config.js":"./js/config.js?v=2026-12-23-fixture"}}</script><link rel="stylesheet" href="./style.css?v=2026-12-23-fixture">' + htmlTail,
  'tst/js/boot-guard.js': '// classic\n',
  'tst/js/diag.js': diagText,
  'tst/js/main.js': "import { initCompass } from './compass.js';\nimport { BUILD_VERSION } from './config.js';\nimport './diag.js';\ninitCompass({});\nconsole.log(BUILD_VERSION);\n",
});
const DIAG_OK = 'export function m() { window.__pgBootGuard.done(); }\n';
const IMPORTMAP_DIAG = (h) => h.replace('"./js/config.js":', '"./js/diag.js":"./js/diag.js?v=2026-12-23-fixture","./js/config.js":');
const bg = (tail, d) => { const f = BG_FILES(tail, d); f['tst/index.html'] = IMPORTMAP_DIAG(f['tst/index.html']); return f; };
expect('boot-guard clean order passes', bg('<script src="./js/boot-guard.js?v=2026-12-23-fixture"></script><script src="./js/crash-guard.js?v=2026-12-23-fixture"></script><script type="module" src="./js/main.js?v=2026-12-23-fixture"></script>', DIAG_OK), true);
expect('boot-guard after crash-guard fails', bg('<script src="./js/crash-guard.js?v=2026-12-23-fixture"></script><script src="./js/boot-guard.js?v=2026-12-23-fixture"></script><script type="module" src="./js/main.js?v=2026-12-23-fixture"></script>', DIAG_OK), false);
expect('boot-guard after main.js fails', bg('<script src="./js/crash-guard.js?v=2026-12-23-fixture"></script><script type="module" src="./js/main.js?v=2026-12-23-fixture"></script><script src="./js/boot-guard.js?v=2026-12-23-fixture"></script>', DIAG_OK), false);
expect('boot-guard stale ?v= fails', bg('<script src="./js/boot-guard.js?v=2026-12-23-fixture"></script><script src="./js/crash-guard.js?v=2026-12-23-fixture"></script><script type="module" src="./js/main.js?v=2026-12-23-fixture"></script>'.replace('boot-guard.js?v=2026-12-23-fixture', 'boot-guard.js?v=2026-12-01-old'), DIAG_OK), false);
expect('diag without boot done() fails', bg('<script src="./js/boot-guard.js?v=2026-12-23-fixture"></script><script src="./js/crash-guard.js?v=2026-12-23-fixture"></script><script type="module" src="./js/main.js?v=2026-12-23-fixture"></script>', 'export function m() {}\n'), false);

// The 2026-12-23 compass case: import survives the merge, the call does not.
expect('lost init wiring fails', {
  'tst/js/main.js': "import { initCompass } from './compass.js';\nimport './config.js';\n",
}, false);
// The duplicate initGamepad case.
expect('duplicate init fails', {
  'tst/js/main.js': "import { initCompass } from './compass.js';\nimport './config.js';\ninitCompass({});\ninitCompass({});\n",
}, false);
expect('broken relative import fails', {
  'tst/js/main.js': "import { initCompass } from './compass.js';\nimport './config.js';\nimport './gone.js';\ninitCompass({});\n",
}, false);
expect('orphan module fails', {
  'tst/js/orphan.js': 'export {};\n',
}, false);
expect('entry claim without HTML reference fails', {
  'tst/index.html': '<link rel="stylesheet" href="./style.css?v=2026-12-23-fixture"><script type="module" src="./js/main.js?v=2026-12-23-fixture"></script>',
}, false);

expect('malformed BUILD_VERSION fails', {
  'tst/js/config.js': "export const BUILD_VERSION = 'v2';\n",
}, false);
expect('duplicate BUILD_VERSION fails', {
  'tst/js/compass.js': "export function initCompass() {}\nexport const BUILD_VERSION = '2026-12-23-other';\n",
}, false);
expect('missing BUILD_VERSION fails', {
  'tst/js/config.js': 'export {};\n',
}, false);

expect('stale cache-bust ?v= fails', {
  'tst/index.html': '<link rel="stylesheet" href="./style.css?v=2026-12-16-old"><script src="./js/crash-guard.js?v=2026-12-23-fixture"></script><script type="module" src="./js/main.js?v=2026-12-23-fixture"></script>',
}, false);
expect('unversioned main.js fails', {
  'tst/index.html': '<link rel="stylesheet" href="./style.css?v=2026-12-23-fixture"><script src="./js/crash-guard.js?v=2026-12-23-fixture"></script><script type="module" src="./js/main.js"></script>',
}, false);

expect('missing importmap submodule entry fails', {
  'tst/index.html': '<script type="importmap">{"imports":{"./js/config.js":"./js/config.js?v=2026-12-23-fixture"}}</script><link rel="stylesheet" href="./style.css?v=2026-12-23-fixture"><script src="./js/crash-guard.js?v=2026-12-23-fixture"></script><script type="module" src="./js/main.js?v=2026-12-23-fixture"></script>',
}, false);
expect('stale importmap submodule version fails', {
  'tst/index.html': '<script type="importmap">{"imports":{"./js/compass.js":"./js/compass.js?v=2026-12-16-old","./js/config.js":"./js/config.js?v=2026-12-23-fixture"}}</script><link rel="stylesheet" href="./style.css?v=2026-12-23-fixture"><script src="./js/crash-guard.js?v=2026-12-23-fixture"></script><script type="module" src="./js/main.js?v=2026-12-23-fixture"></script>',
}, false);

expect('importmap after modulepreload fails', {
  'tst/index.html': '<link rel="modulepreload" href="./js/main.js?v=2026-12-23-fixture"><script type="importmap">{"imports":{"./js/compass.js":"./js/compass.js?v=2026-12-23-fixture","./js/config.js":"./js/config.js?v=2026-12-23-fixture"}}</script><link rel="stylesheet" href="./style.css?v=2026-12-23-fixture"><script src="./js/crash-guard.js?v=2026-12-23-fixture"></script><script type="module" src="./js/main.js?v=2026-12-23-fixture"></script>',
}, false);

expect('townplace unversioned entry fails', {
  'townplace/index.html': '<script type="importmap">{"imports":{"./src/00-util.js":"./src/00-util.js?v=2026-12-23-town-fixture","./src/60-ui.js":"./src/60-ui.js?v=2026-12-23-town-fixture"}}</script><script type="module" src="./src/90-main.js"></script><script>navigator.serviceWorker.register(\'./sw.js?v=2026-12-23-town-fixture\')</script>',
}, false);
expect('townplace missing importmap submodule fails', {
  'townplace/index.html': '<script type="importmap">{"imports":{"./src/00-util.js":"./src/00-util.js?v=2026-12-23-town-fixture"}}</script><script type="module" src="./src/90-main.js?v=2026-12-23-town-fixture"></script><script>navigator.serviceWorker.register(\'./sw.js?v=2026-12-23-town-fixture\')</script>',
}, false);
expect('townplace stale sw cache name fails', {
  'townplace/sw.js': "const CACHE = 'townplace-shell-v1'; const SHELL = ['./index.html', './manifest.webmanifest', './src/00-util.js?v=2026-12-23-town-fixture', './src/60-ui.js?v=2026-12-23-town-fixture', './src/90-main.js?v=2026-12-23-town-fixture'];\n",
}, false);

expect('townplace sw missing precache submodule fails', {
  'townplace/sw.js': "const CACHE = 'townplace-shell-2026-12-23-town-fixture'; const SHELL = ['./index.html', './manifest.webmanifest', './src/90-main.js?v=2026-12-23-town-fixture'];\n",
}, false);
expect('townplace sw stale precache entry fails', {
  'townplace/sw.js': "const CACHE = 'townplace-shell-2026-12-23-town-fixture'; const SHELL = ['./index.html', './manifest.webmanifest', './src/00-util.js?v=2026-12-23-town-fixture', './src/60-ui.js?v=2026-12-23-town-fixture', './src/90-main.js?v=2026-12-23-town-fixture', './src/gone.js?v=2026-12-23-town-fixture'];\n",
}, false);
expect('townplace sw ignoreSearch fallback fails', {
  'townplace/sw.js': "const CACHE = 'townplace-shell-2026-12-23-town-fixture'; const SHELL = ['./index.html', './manifest.webmanifest', './src/00-util.js?v=2026-12-23-town-fixture', './src/60-ui.js?v=2026-12-23-town-fixture', './src/90-main.js?v=2026-12-23-town-fixture']; caches.match(request, { ignoreSearch: true });\n",
}, false);

expect('townplace sw reload without multitab defer fails', {
  'townplace/index.html': '<script type="importmap">{"imports":{"./src/00-util.js":"./src/00-util.js?v=2026-12-23-town-fixture","./src/60-ui.js":"./src/60-ui.js?v=2026-12-23-town-fixture"}}</script><script type="module" src="./src/90-main.js?v=2026-12-23-town-fixture"></script><script>navigator.serviceWorker.register(\'./sw.js?v=2026-12-23-town-fixture\'); const hadController=!!navigator.serviceWorker.controller; navigator.serviceWorker.addEventListener(\'controllerchange\',()=>{if(hadController){sessionStorage.setItem(\'townplace-sw-reload-restore\',\'1\');location.reload()}})</script>',
}, false);

expect('townplace sw without update lifecycle fails', {
  'townplace/index.html': '<script type="importmap">{"imports":{"./src/00-util.js":"./src/00-util.js?v=2026-12-23-town-fixture","./src/60-ui.js":"./src/60-ui.js?v=2026-12-23-town-fixture"}}</script><script type="module" src="./src/90-main.js?v=2026-12-23-town-fixture"></script><script>navigator.serviceWorker.register(\'./sw.js?v=2026-12-23-town-fixture\')</script>',
}, false);

// Safari hardening negative controls: drop one guard token each.
for (const [tok, label] of [['pageshow', 'bfcache pageshow'], ['persisted', 'pageshow persisted'], ['townplace-sw-stale', 'hidden stale tab read-only'], ['getRegistration', 'stale tab downgrade'], ['detail.savedAt', 'two-window owner token']]) {
  expect(`townplace safari guard missing ${label} fails`, { 'townplace/index.html': BASE_TOWN_HTML + SAFARI_HTML.split(tok).join('x') + '</script>' }, false);
}
expect("townplace sw precache without cache:'reload' fails", { 'townplace/sw.js': CLEAN_SW.replace("{ cache: 'reload' }", '{}') }, false);

expect('tst bare fetch without signal fails', {
  'tst/js/compass.js': "export function initCompass() { fetch('./x.json'); }\n",
}, false);
expect('tst fetch with signal passes', {
  'tst/js/compass.js': "export function initCompass() { const c = new AbortController(); fetch('./x.json', { signal: c.signal }); }\n",
}, true);

// Check 10 negative controls: drop one motion/focus token each.
expect('homepage without focus-visible fails', { 'index.html': CLEAN_HOME.split(':focus-visible').join(':focus') }, false);
expect('homepage not loading the gallery loop fails', { 'index.html': CLEAN_HOME.replace('gallery/gallery.js', 'gallery/other.js') }, false);
expect('homepage gallery loop file missing fails', { 'gallery/gallery.js': null }, false);
for (const [label, from, to] of [
  ['reading reduced-motion only once', "reduce)');", "reduce)').matches;"],
  ['RAF not gated on reduced motion', ' && !mq.matches', ''],
  ['RAF not gated on hidden', ' && !document.hidden', ''],
  ['raw RAF reschedule', '  kick();\n}', '  requestAnimationFrame(frame);\n}'],
  ['loop that never reschedules', '  kick();\n}', '}'],
  ['no visibilitychange re-kick', "document.addEventListener('visibilitychange', kick);", ''],
  ['no preference change listener', "mq.addEventListener?.('change', redraw);", ''],
  ['commented-out preference change listener', 'mq.addEventListener', '// mq.addEventListener'],
]) {
  const broken = CLEAN_LOOP.replace(from, to);
  if (broken === CLEAN_LOOP) { console.error(`FAIL homepage ${label}: mutation did not apply`); failures++; continue; }
  expect(`homepage ${label} fails`, { 'gallery/gallery.js': broken }, false);
}
expect('tst style without focus-visible fails', { 'tst/style.css': FOCUS_CSS.split(':focus-visible').join(':focus') }, false);
expect('tst style without reduced-motion fails', { 'tst/style.css': ':focus-visible{outline:2px solid #000}' }, false);
expect('townplace without reduced-motion fails', { 'townplace/index.html': BASE_TOWN_HTML.split('@media (prefers-reduced-motion: reduce)').join('@media (min-width: 0)') + SAFARI_HTML + '</script>' }, false);

// Check 11: the 2027-01-01 `car` case, its fix, and the ways a name can be local.
const CAR = (head, use) => ({ 'tst/js/compass.js': 'export let car = null;\nexport function initCompass() {}\n', 'tst/js/main.js': `import { ${head} } from './compass.js';\nimport { BUILD_VERSION } from './config.js';\ninitCompass({});\nconsole.log(BUILD_VERSION);\n${use}\n` });
expect('dropped import fails', CAR('initCompass', 'function hit() { if (!car) return; car.speed = 0; }'), false);
expect('dropped import inside a template fails', CAR('initCompass', 'console.log(`at ${car.pos}`);'), false);
expect('same code with the import passes', CAR('initCompass, car', 'function hit() { if (!car) return; car.speed = 0; }'), true);
for (const [label, use] of [['parameter', 'function hit(car) { car.speed = 0; }'], ['destructured local', 'const { car } = globalThis; car.speed = 0;'], ['property and comment', "const S = { car: 1 }; S.car = 2; // car.speed\nconsole.log('car.speed');"]]) expect(`${label} of the same name passes`, CAR('initCompass', use), true);
{ // how much it sees on the real code: drop every named import in turn
  const repo = join(dirname(guard), '..'); let hit = 0, all = 0;
  for (const scope of ['tst/js', 'townplace/src']) {
    const src = readdirSync(join(repo, scope)).filter((f) => f.endsWith('.js')).map((f) => readFileSync(join(repo, scope, f), 'utf8'));
    const names = new Set(src.flatMap((t) => [...exportsOf(t)]));
    for (const t of src) for (const m of t.matchAll(/^import\s*\{([^}]*)\}\s*from\s*['"]\.[^;\n]*/gm)) for (const raw of m[1].split(',')) {
      const n = raw.trim(); if (!/^[\w$]+$/.test(n)) continue;
      all++; if (undeclaredSiblings(t.replace(m[0], m[0].replace(new RegExp(`([{,\\s])${n}\\s*(,|\\})`), (x, a, b) => a + (b === '}' ? b : ''))), names).includes(n)) hit++;
    }
  }
  if (hit / all < 0.95) { console.error(`FAIL dropped-import scan sees ${hit} of ${all} real imports, want 95%`); failures++; } else console.log(`ok dropped-import scan sees ${hit} of ${all} real imports`);
}

if (failures) { console.error(`${failures} wiring-guard test(s) failed`); process.exit(1); }
console.log('wiring-guard tests: all pass');

