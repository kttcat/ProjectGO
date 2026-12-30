#!/usr/bin/env node
// Homepage bg canvas motion guard: prefers-reduced-motion must draw a
// single static frame and never schedule RAF; a hidden tab must stop
// scheduling; returning to visible / motion-allowed resumes the loop.
// Run: node tools/test_homepage_motion.mjs
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
const bg = scripts.find((s) => s.includes("getElementById('bg')"));
if (!bg) { console.error('FAIL: bg script not found in index.html'); process.exit(1); }
if (!html.includes(':focus-visible')) { console.error('FAIL: no :focus-visible style'); process.exit(1); }

// Materialize the inline script as a module and import it fresh per
// scenario with stubbed browser globals (no vm/eval).
const dir = mkdtempSync(join(tmpdir(), 'homepage-motion-'));
const modPath = join(dir, 'bg.mjs');
writeFileSync(modPath, bg);
let seq = 0;

async function run({ reduced, hidden }) {
  let rafScheduled = 0, frames = 0;
  const listeners = {};
  const ctx2d = new Proxy({}, {
    get: (t, k) => (k === 'clearRect' ? () => frames++ : () => {}),
    set: () => true,
  });
  const canvas = { dataset: {}, width: 0, height: 0, getContext: () => ctx2d };
  const mq = {
    matches: reduced,
    addEventListener: (ev, fn) => { listeners['mq:' + ev] = fn; },
  };
  const doc = {
    hidden,
    getElementById: () => canvas,
    addEventListener: (ev, fn) => { listeners['doc:' + ev] = fn; },
  };
  const saved = {};
  const globals = {
    document: doc,
    matchMedia: () => mq,
    addEventListener: (ev, fn) => { listeners['win:' + ev] = fn; },
    requestAnimationFrame: () => { rafScheduled++; return rafScheduled; },
    cancelAnimationFrame: () => {},
    innerWidth: 800, innerHeight: 600, devicePixelRatio: 1,
  };
  for (const [k, v] of Object.entries(globals)) { saved[k] = globalThis[k]; globalThis[k] = v; }
  try {
    await import(pathToFileURL(modPath).href + '?case=' + (++seq));
  } finally {
    for (const k of Object.keys(globals)) {
      if (saved[k] === undefined) delete globalThis[k]; else globalThis[k] = saved[k];
    }
  }
  // Listeners captured the stub globals via closure over globalThis
  // lookups at call time, so re-install before firing them.
  const fire = (key) => {
    for (const [k, v] of Object.entries(globals)) globalThis[k] = v;
    try { listeners[key](); } finally {
      for (const k of Object.keys(globals)) delete globalThis[k];
    }
  };
  return { raf: () => rafScheduled, frames: () => frames, fire, mq, doc };
}

let fail = 0;
const check = (name, cond) => { console.log((cond ? 'ok   ' : 'FAIL ') + name); if (!cond) fail++; };

{ // reduced motion: one static frame, no loop, resize redraws statically
  const r = await run({ reduced: true, hidden: false });
  check('reduced: exactly one frame', r.frames() === 1);
  check('reduced: no RAF scheduled', r.raf() === 0);
  r.fire('win:resize');
  check('reduced: resize redraws one static frame', r.frames() === 2 && r.raf() === 0);
  r.mq.matches = false; r.fire('mq:change');
  check('reduced->allowed: loop resumes', r.raf() === 1);
}
{ // normal: loop scheduled
  const r = await run({ reduced: false, hidden: false });
  check('normal: first frame + RAF scheduled', r.frames() === 1 && r.raf() === 1);
}
{ // hidden at load: static first frame, no loop until visible
  const r = await run({ reduced: false, hidden: true });
  check('hidden: no RAF scheduled', r.raf() === 0);
  r.doc.hidden = false; r.fire('doc:visibilitychange');
  check('hidden->visible: loop resumes', r.raf() === 1);
}
process.exit(fail ? 1 : 0);
