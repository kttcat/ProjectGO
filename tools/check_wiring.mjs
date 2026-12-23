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
// Usage: node tools/check_wiring.mjs [repoRoot]
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join, dirname, normalize } from 'node:path';

const root = process.argv[2] || '.';
const SCOPES = ['tst/js', 'townplace/src'];
// Entry points are loaded by HTML, not by an import. Keep reasons explicit.
const ENTRIES = new Map([
  ['tst/js/main.js', 'module entry, loaded by tst/index.html'],
  ['tst/js/crash-guard.js', 'classic script, loaded by tst/index.html before the module entry'],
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

if (problems.length) {
  for (const p of problems) console.error('WIRING FAIL:', p);
  console.error(`wiring check: ${problems.length} problem(s) over ${files.length} modules`);
  process.exit(1);
}
console.log(`wiring check: OK (${files.length} modules, imports resolve, no orphans, init* called once)`);
