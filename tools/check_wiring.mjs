#!/usr/bin/env node
// Wiring guard: catches integration loss that syntax/link CI cannot see.
// Root cause (2026-12-23): parallel tickets touching tst/js/main.js merged
// and silently dropped initCompass wiring / duplicated initGamepad, while
// CI stayed green (it checks JS syntax + HTML links, not JS imports/calls).
//
// Checks, over own code only (tst/js, townplace/src; vendor excluded —
// e.g. allweatherjs has a WebGPU-only dynamic import of a file we do not
// ship, unreachable on the WebGL path):
//   1. Every relative import / dynamic import / new URL() target exists.
//   2. No orphan module: every .js is imported by another module, except
//      named entry points below (each with its reason).
//   3. In tst/js/main.js every imported init* function is called exactly
//      once (zero = lost wiring, two+ = duplicate init).
//   5. tst/index.html cache-bust refs (style.css, crash-guard.js,
//      main.js preload + module) carry ?v=<BUILD_VERSION> exactly.
//      Found 2026-12-23: style.css ?v= was stuck at 2026-12-16 and
//      main.js had none, so the diagnostic BUILD_VERSION could claim
//      a new build while the browser served cached entry/CSS —
//      real-device reports unmatchable to what actually ran.
//   6. Importmap submodule cache-bust: every tst/js module except
//      main.js / crash-guard.js (versioned in their HTML tags) and
//      merge-worker.js (inherits ?v= via merge-client) is mapped in
//      tst/index.html to ./js/<file>?v=<BUILD_VERSION> exactly, with
//      no stale extra ./js/ entries. Closes the #303 leak: the entry
//      was versioned but submodules still relied on HTTP revalidate,
//      so a bump could serve a new entry over cached submodules.
//   4. BUILD_VERSION is defined exactly once (tst/js/config.js) in
//      YYYY-MM-DD-<slug> form. Meeting leak point (2026-12-23): the bump
//      relied on memory; a malformed/duplicated version makes real-device
//      reports unmatchable to a build. (Whether it changed in a given PR
//      still needs diff review — CI here has no base ref.)
//   8. Boot guard order (P0-3, only when tst/js/boot-guard.js exists):
//      tst/index.html loads ./js/boot-guard.js?v=<BUILD_VERSION> as a
//      classic script BEFORE crash-guard.js and the main.js module
//      (engine.js reads the lite level at module eval; loaded later it
//      silently stays level 0 and crash downgrade never applies), and
//      diag.js still calls __pgBootGuard.done() on 'controllable'
//      (otherwise every boot looks unfinished -> false lite lock-in).
//   7. Townplace parity: its own BUILD_VERSION (townplace/src/
//      00-util.js, dated slug) drives townplace/index.html entry +
//      sw.js registration, the importmap mapping of every
//      townplace/src submodule except the 90-main entry, and the
//      sw.js shell/cache name. Found 2026-12-23: TST was fixed
//      (#303/#304) but Townplace had no version at all — entry and
//      39 submodules unversioned, DIAG_VERSION stuck at 2026-12-22,
//      plus a service-worker shell cache on top, so real-device
//      reports could not be matched to what actually ran. The SW
//      SHELL must precache index + manifest + every src submodule
//      at the exact version, with no stale entries and no
//      ignore-search fallback (mixed-version modules offline).
//   9. Every fetch( in tst/js carries an AbortSignal on the same
//      line (timeout/degrade class: manifest/train/engine warm +
//      probe fixed first, then proc-buildings/sun/osm-full/tiles-
//      aabb). A bare fetch can stall forever and never reach the
//      caller's existing failure path. Multi-line fetch options
//      must keep signal on the fetch( line to pass.
//  10. Motion/focus wiring on all three surfaces: homepage bg RAF
//      gated on prefers-reduced-motion + hidden with visible
//      keyboard focus (#374; its standalone test never entered CI
//      because the workflow file cannot be pushed by the app, so
//      the guard lives here where CI already runs), and TST /
//      Townplace carry :focus-visible + a reduced-motion block
//      killing CSS transitions. Static tokens on purpose, same
//      style as check 7's Safari guards.
//  11. No dropped import: a name that a sibling module exports and this
//      module uses must be imported or declared here. Found 2027-01-01:
//      engine.js collideCar() read `car` without importing it, so the
//      first frame of driving threw; node --check only parses syntax.
// Usage: node tools/check_wiring.mjs [repoRoot]
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join, dirname, normalize } from 'node:path';
import { exportsOf, undeclaredSiblings } from './undeclared_siblings.mjs';

const root = process.argv[2] || '.';
const SCOPES = ['tst/js', 'townplace/src'];
// Entry points are loaded by HTML, not by an import. Keep reasons explicit.
const ENTRIES = new Map([
  ['tst/js/main.js', 'module entry, loaded by tst/index.html'],
  ['tst/js/crash-guard.js', 'classic script, loaded by tst/index.html before the module entry'],
  ['tst/js/boot-guard.js', 'classic script, loaded by tst/index.html before crash-guard and the module entry'],
  ['townplace/src/90-main.js', 'module entry, loaded by townplace/index.html'],
]);

const problems = [];
const files = [];
for (const scope of SCOPES) {
  const dir = join(root, scope);
  if (!existsSync(dir)) { problems.push(`missing scope dir: ${scope}`); continue; }
  for (const name of readdirSync(dir)) {
    if (name.endsWith('.js')) files.push(`${scope}/${name}`);
  }
}

const imported = new Set();
const importRe = /(?:from|import|new URL\()\s*\(?\s*['"](\.[^'"]+)['"]/g;
for (const file of files) {
  const text = readFileSync(join(root, file), 'utf8');
  for (const m of text.matchAll(importRe)) {
    const target = normalize(join(dirname(file), m[1].split('?')[0]));
    imported.add(target);
    if (!existsSync(join(root, target))) {
      problems.push(`${file}: import target missing: ${m[1]}`);
    }
  }
}

for (const file of files) {
  if (!imported.has(file) && !ENTRIES.has(file)) {
    problems.push(`${file}: orphan module (imported by nobody; wire it or add an entry-point reason)`);
  }
}

// Entry-point claims must stay true: the HTML really loads them.
for (const [file, reason] of ENTRIES) {
  if (file === 'tst/js/boot-guard.js' && !existsSync(join(root, file))) continue; // optional (check 8)
  const html = file.startsWith('tst/') ? 'tst/index.html' : 'townplace/index.html';
  const base = file.split('/').pop();
  const htmlPath = join(root, html);
  if (!existsSync(htmlPath) || !readFileSync(htmlPath, 'utf8').includes(base)) {
    problems.push(`${file}: claimed entry (${reason}) but ${html} does not reference ${base}`);
  }
}

// init* wiring in the TST entry: imported exactly once, called exactly once.
const mainPath = join(root, 'tst/js/main.js');
if (existsSync(mainPath)) {
  const main = readFileSync(mainPath, 'utf8');
  const importedInits = new Set();
  for (const m of main.matchAll(/import\s*\{([^}]+)\}\s*from\s*['"]\.[^'"]+['"]/g)) {
    for (const raw of m[1].split(',')) {
      const name = raw.trim().split(/\s+as\s+/).pop().trim();
      if (/^init[A-Z]/.test(name)) importedInits.add(name);
    }
  }
  for (const name of importedInits) {
    const calls = [...main.matchAll(new RegExp(`\\b${name}\\s*\\(`, 'g'))].length;
    if (calls === 0) problems.push(`tst/js/main.js: ${name} imported but never called (lost wiring)`);
    if (calls > 1) problems.push(`tst/js/main.js: ${name} called ${calls} times (duplicate init)`);
  }
}

// BUILD_VERSION: single definition, dated slug form.
let buildVersion = null;
{
  const defs = [];
  for (const file of files) {
    if (!file.startsWith('tst/js/')) continue;
    const text = readFileSync(join(root, file), 'utf8');
    for (const m of text.matchAll(/BUILD_VERSION\s*=\s*['"]([^'"]+)['"]/g)) defs.push([file, m[1]]);
  }
  if (defs.length !== 1) {
    problems.push(`BUILD_VERSION defined ${defs.length} times (${defs.map(d => d[0]).join(', ') || 'nowhere'}), want exactly once in tst/js/config.js`);
  } else {
    const [file, value] = defs[0];
    buildVersion = value;
    if (file !== 'tst/js/config.js') problems.push(`BUILD_VERSION defined in ${file}, want tst/js/config.js`);
    if (!/^\d{4}-\d{2}-\d{2}-[a-z0-9][a-z0-9-]*$/.test(value)) {
      problems.push(`BUILD_VERSION '${value}' not in YYYY-MM-DD-<slug> form`);
    }
  }
}

// Cache-bust sync: every versioned ref in tst/index.html must equal
// BUILD_VERSION, and the four known refs must be present versioned.
{
  const v = buildVersion;
  const htmlPath = join(root, 'tst/index.html');
  if (v && existsSync(htmlPath)) {
    const html = readFileSync(htmlPath, 'utf8');
    for (const ref of ['./style.css', './js/crash-guard.js', './js/main.js']) {
      const refs = [...html.matchAll(new RegExp(ref.replace(/[./]/g, '\\$&') + '(\\?v=([^"\' )]+))?', 'g'))];
      if (!refs.length) problems.push(`tst/index.html: ${ref} not referenced`);
      for (const m of refs) {
        if (m[2] !== v) problems.push(`tst/index.html: ${ref} ?v=${m[2] || '(none)'} != BUILD_VERSION ${v} (stale cache-bust)`);
      }
    }
  }
}


// Boot guard order (check 8).
{
  const v = buildVersion;
  const bgPath = join(root, 'tst/js/boot-guard.js');
  const htmlPath = join(root, 'tst/index.html');
  if (v && existsSync(bgPath) && existsSync(htmlPath)) {
    const html = readFileSync(htmlPath, 'utf8');
    const tag = html.indexOf(`<script src="./js/boot-guard.js?v=${v}"></script>`);
    const cg = html.indexOf('<script src="./js/crash-guard.js');
    const mainTag = html.indexOf('<script type="module" src="./js/main.js');
    const preload = html.indexOf('rel="modulepreload" href="./js/main.js');
    if (tag === -1) problems.push(`tst/index.html: boot-guard.js not loaded as classic script ?v=${v}`);
    else {
      if (cg !== -1 && cg < tag) problems.push('tst/index.html: boot-guard.js must load before crash-guard.js');
      if (mainTag !== -1 && mainTag < tag) problems.push('tst/index.html: boot-guard.js must load before main.js module');
    }
    const diagPath = join(root, 'tst/js/diag.js');
    if (existsSync(diagPath) && !/__pgBootGuard\.done\(\)/.test(readFileSync(diagPath, 'utf8'))) {
      problems.push("tst/js/diag.js: 'controllable' no longer calls __pgBootGuard.done() (every boot would look crashed)");
    }
  }
}


// Importmap submodule cache-bust (check 6).
{
  const v = buildVersion;
  const htmlPath = join(root, 'tst/index.html');
  if (v && existsSync(htmlPath)) {
    const html = readFileSync(htmlPath, 'utf8');
    const m = html.match(/<script type="importmap">([\s\S]*?)<\/script>/);
    let imports = null;
    if (!m) problems.push('tst/index.html: no importmap (submodule cache-bust missing)');
    else {
      try { imports = JSON.parse(m[1]).imports || {}; }
      catch { problems.push('tst/index.html: importmap is not valid JSON'); }
    }
    if (imports) {
      const exempt = new Set(['main.js', 'crash-guard.js', 'boot-guard.js', 'merge-worker.js']);
      const want = new Set();
      for (const file of files) {
        if (!file.startsWith('tst/js/')) continue;
        const name = file.split('/').pop();
        if (exempt.has(name)) continue;
        want.add(`./js/${name}`);
        const got = imports[`./js/${name}`];
        if (got !== `./js/${name}?v=${v}`) {
          problems.push(`tst/index.html importmap: ./js/${name} -> ${got || '(missing)'}, want ./js/${name}?v=${v}`);
        }
      }
      for (const key of Object.keys(imports)) {
        if (key.startsWith('./js/') && !want.has(key)) {
          problems.push(`tst/index.html importmap: stale entry ${key} (no such submodule or exempt file)`);
        }
      }
    }
    // Importmap must precede the main.js modulepreload, else the
    // preload graph fetches direct deps unversioned (measured
    // 2026-12-23: 23 unversioned + split module identity).
    const mapAt = html.indexOf('type="importmap"');
    const preloadAt = html.indexOf('rel="modulepreload" href="./js/main.js');
    if (preloadAt !== -1 && (mapAt === -1 || mapAt > preloadAt)) {
      problems.push('tst/index.html: importmap must come before main.js modulepreload');
    }
    // merge-worker.js exemption is only true while merge-client
    // propagates its own ?v= to the worker URL.
    const mc = join(root, 'tst/js/merge-client.js');
    if (existsSync(mc) && !readFileSync(mc, 'utf8').includes('workerUrl.search')) {
      problems.push('tst/js/merge-client.js: worker ?v= propagation (workerUrl.search) missing');
    }
  }
}

// Townplace cache-bust parity (check 7).
{
  const defs = [];
  for (const file of files) {
    if (!file.startsWith('townplace/src/')) continue;
    const text = readFileSync(join(root, file), 'utf8');
    for (const m of text.matchAll(/BUILD_VERSION\s*=\s*['"]([^'"]+)['"]/g)) defs.push([file, m[1]]);
  }
  let v = null;
  if (defs.length !== 1) {
    problems.push(`townplace BUILD_VERSION defined ${defs.length} times (${defs.map(d => d[0]).join(', ') || 'nowhere'}), want exactly once in townplace/src/00-util.js`);
  } else {
    const [file, value] = defs[0];
    v = value;
    if (file !== 'townplace/src/00-util.js') problems.push(`townplace BUILD_VERSION defined in ${file}, want townplace/src/00-util.js`);
    if (!/^\d{4}-\d{2}-\d{2}-[a-z0-9][a-z0-9-]*$/.test(value)) {
      problems.push(`townplace BUILD_VERSION '${value}' not in YYYY-MM-DD-<slug> form`);
    }
  }
  const htmlPath = join(root, 'townplace/index.html');
  if (v && existsSync(htmlPath)) {
    const html = readFileSync(htmlPath, 'utf8');
    for (const ref of ['./src/90-main.js', './sw.js']) {
      const refs = [...html.matchAll(new RegExp(ref.replace(/[./]/g, '\\$&') + '(\\?v=([^"\' )]+))?', 'g'))];
      if (!refs.length) problems.push(`townplace/index.html: ${ref} not referenced`);
      for (const m of refs) {
        if (m[2] !== v) problems.push(`townplace/index.html: ${ref} ?v=${m[2] || '(none)'} != BUILD_VERSION ${v} (stale cache-bust)`);
      }
    }
    const m = html.match(/<script type="importmap">([\s\S]*?)<\/script>/);
    let imports = null;
    if (!m) problems.push('townplace/index.html: no importmap (submodule cache-bust missing)');
    else {
      try { imports = JSON.parse(m[1]).imports || {}; }
      catch { problems.push('townplace/index.html: importmap is not valid JSON'); }
    }
    if (imports) {
      const want = new Set();
      for (const file of files) {
        if (!file.startsWith('townplace/src/')) continue;
        const name = file.split('/').pop();
        if (name === '90-main.js') continue;
        want.add(`./src/${name}`);
        const got = imports[`./src/${name}`];
        if (got !== `./src/${name}?v=${v}`) {
          problems.push(`townplace/index.html importmap: ./src/${name} -> ${got || '(missing)'}, want ./src/${name}?v=${v}`);
        }
      }
      for (const key of Object.keys(imports)) {
        if (key.startsWith('./src/') && !want.has(key)) {
          problems.push(`townplace/index.html importmap: stale entry ${key} (no such submodule or entry file)`);
        }
      }
    }
    const mapAt = html.indexOf('type="importmap"');
    const preloadAt = html.indexOf('rel="modulepreload"');
    if (preloadAt !== -1 && (mapAt === -1 || mapAt > preloadAt)) {
      problems.push('townplace/index.html: importmap must come before modulepreload');
    }
  }
  const swPath = join(root, 'townplace/sw.js');
  if (v && existsSync(swPath)) {
    const sw = readFileSync(swPath, 'utf8');
    if (!sw.includes(`'townplace-shell-${v}'`)) {
      problems.push(`townplace/sw.js: CACHE name must be 'townplace-shell-${v}'`);
    }
    const shellMatch = sw.match(/const SHELL = \[([\s\S]*?)\];/);
    const shell = shellMatch ? [...shellMatch[1].matchAll(/'([^']+)'/g)].map(m => m[1]) : [];
    if (!shellMatch) problems.push('townplace/sw.js: no SHELL precache list');
    for (const ref of ['./index.html', './manifest.webmanifest']) {
      if (!shell.includes(ref)) problems.push(`townplace/sw.js: shell must precache '${ref}'`);
    }
    const wantShell = new Set();
    for (const file of files) {
      if (!file.startsWith('townplace/src/')) continue;
      const entry = `./src/${file.split('/').pop()}?v=${v}`;
      wantShell.add(entry);
      if (!shell.includes(entry)) problems.push(`townplace/sw.js: shell must precache '${entry}' (offline first open)`);
    }
    for (const entry of shell) {
      if (entry.startsWith('./src/') && !wantShell.has(entry)) {
        problems.push(`townplace/sw.js: stale shell entry '${entry}'`);
      }
    }
    if (sw.includes('ignoreSearch')) {
      problems.push('townplace/sw.js: ignoreSearch fallback can serve old-version modules into a new build; exact match only');
    }
    // Update lifecycle: skipWaiting+claim without a page-side
    // controllerchange reload leaves the running page on old modules.
    if (!sw.includes('skipWaiting') || !sw.includes('clients.claim')) {
      problems.push('townplace/sw.js: install must skipWaiting and activate must clients.claim (update lifecycle)');
    }
    const html = readFileSync(htmlPath, 'utf8');
    if (!html.includes('controllerchange') || !html.includes('hadController') || !html.includes('townplace-sw-reload-restore') || !html.includes('pendingReload')) {
      problems.push('townplace/index.html: SW update must reload once on controllerchange, guarded by hadController, and flag sessionStorage restore, hidden tabs defer via pendingReload (no first-install loop, no multi-tab autosave race)');
    }
    // Safari hardening (docs/townplace-sw-safari.md): each token is one
    // guard; removing any reopens a known gap.
    const safari = [
      ['pageshow', 'bfcache restore gets no controllerchange; re-check on pageshow'],
      ['persisted', 'pageshow must branch on e.persisted (bfcache) and reset reloading'],
      ['townplace-sw-stale', 'hidden old-build tab must go autosave read-only (mixed version stamp)'],
      ['getRegistration', 'stale tab must reuse registration, never register old SW_URL (downgrade)'],
      ['detail.savedAt', 'restore flag must carry own autosave token (two visible windows race)'],
    ];
    for (const [tok, why] of safari) if (!html.includes(tok)) problems.push(`townplace/index.html: missing '${tok}' — ${why}`);
    if (!/cache:\s*'reload'/.test(sw)) problems.push("townplace/sw.js: precache must use cache:'reload' (Safari HTTP cache can feed old index.html into a new shell)");
  }
}

// Check 9: no bare fetch( in tst/js (see header). Line-based on
// purpose: every current call site keeps signal on the fetch line.
for (const file of files) {
  if (!file.startsWith('tst/js/')) continue;
  const lines = readFileSync(join(root, file), 'utf8').split('\n');
  lines.forEach((line, i) => {
    if (/\bfetch\s*\(/.test(line) && !line.includes('signal')) {
      problems.push(`${file}:${i + 1}: fetch without AbortSignal on the fetch line (stall never reaches the degrade path)`);
    }
  });
}

// Check 10: motion/focus wiring (see header). Homepage tokens mirror
// tools/test_homepage_motion.mjs (local standalone); this is the CI gate.
{
  const homePath = join(root, 'index.html');
  if (!existsSync(homePath)) problems.push('index.html: missing (homepage motion/focus guard)');
  else {
    const html = readFileSync(homePath, 'utf8');
    const home = [
      [':focus-visible', 'keyboard focus must be visible'],
      ["matchMedia('(prefers-reduced-motion: reduce)')", 'JS must read reduced-motion'],
      ["document.addEventListener('visibilitychange',kick)", 'visibilitychange must re-kick the bg loop'],
      ["mq.addEventListener?.('change'", 'motion preference change must be handled'],
    ];
    for (const [tok, why] of home) if (!html.includes(tok)) problems.push(`index.html: missing '${tok}' — ${why}`);
    if (!/function kick\(\)\{if\(!raf&&!mq\.matches&&!document\.hidden\)raf=requestAnimationFrame\(draw\)\}/.test(html)) {
      problems.push('index.html: kick() must gate RAF on !mq.matches && !document.hidden (reduced-motion/hidden bg loop)');
    }
    if (!html.includes('kick()}draw(0)') || html.split('requestAnimationFrame(draw)').length !== 2) {
      problems.push('index.html: draw loop must reschedule via kick(), raw requestAnimationFrame(draw) only inside kick');
    }
  }
  for (const [file, label] of [['tst/style.css', 'TST'], ['townplace/index.html', 'Townplace']]) {
    const p = join(root, file);
    if (!existsSync(p)) { problems.push(`${file}: missing (${label} focus/motion guard)`); continue; }
    const css = readFileSync(p, 'utf8');
    if (!css.includes(':focus-visible')) problems.push(`${file}: no :focus-visible rule (${label} keyboard focus invisible)`);
    if (!css.includes('@media (prefers-reduced-motion: reduce)')) problems.push(`${file}: no reduced-motion block (${label} CSS transitions always run)`);
  }
}

// Check 11: names used but neither imported nor declared (see header).
for (const scope of SCOPES) {
  const own = files.filter((f) => f.startsWith(scope + '/')).map((f) => [f, readFileSync(join(root, f), 'utf8')]);
  const names = new Set(own.flatMap(([, src]) => [...exportsOf(src)]));
  for (const [file, src] of own) {
    for (const n of undeclaredSiblings(src, names)) problems.push(`${file}: uses '${n}', which a sibling module exports, without importing it (ReferenceError at run time)`);
  }
}

if (problems.length) {
  for (const p of problems) console.error('WIRING FAIL:', p);
  console.error(`wiring check: ${problems.length} problem(s) over ${files.length} modules`);
  process.exit(1);
}
console.log(`wiring check: OK (${files.length} modules, imports resolve, no orphans, init* called once, no dropped import)`);
