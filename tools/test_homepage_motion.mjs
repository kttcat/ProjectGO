#!/usr/bin/env node
// Homepage bg canvas motion guard: prefers-reduced-motion must draw a
// single static frame and never schedule RAF; a hidden tab must stop
// scheduling; returning to visible / motion-allowed resumes the loop.
// Run: node tools/test_homepage_motion.mjs
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
const bg = scripts.find((s) => s.includes("getElementById('bg')"));
if (!bg) { console.error('FAIL: bg script not found in index.html'); process.exit(1); }
if (!html.includes(':focus-visible')) { console.error('FAIL: no :focus-visible style'); process.exit(1); }

function run({ reduced, hidden }) {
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
  const sandbox = {
    document: {
      hidden,
      getElementById: () => canvas,
      addEventListener: (ev, fn) => { listeners['doc:' + ev] = fn; },
    },
    matchMedia: () => mq,
    addEventListener: (ev, fn) => { listeners['win:' + ev] = fn; },
    requestAnimationFrame: () => { rafScheduled++; return rafScheduled; },
    cancelAnimationFrame: () => {},
    innerWidth: 800, innerHeight: 600, devicePixelRatio: 1,
    Math, Array, console,
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  // codeql[js/code-injection] test harness runs this repo's own inline script in a stub sandbox, same pattern as test_townplace_sw_client.mjs
  vm.runInContext(bg, sandbox);
  return { raf: () => rafScheduled, frames: () => frames, listeners, mq, sandbox };
}

let fail = 0;
const check = (name, cond) => { console.log((cond ? 'ok   ' : 'FAIL ') + name); if (!cond) fail++; };

{ // reduced motion: one static frame, no loop, resize redraws statically
  const r = run({ reduced: true, hidden: false });
  check('reduced: exactly one frame', r.frames() === 1);
  check('reduced: no RAF scheduled', r.raf() === 0);
  r.listeners['win:resize']();
  check('reduced: resize redraws one static frame', r.frames() === 2 && r.raf() === 0);
  r.mq.matches = false; r.listeners['mq:change']();
  check('reduced->allowed: loop resumes', r.raf() === 1);
}
{ // normal: loop scheduled
  const r = run({ reduced: false, hidden: false });
  check('normal: first frame + RAF scheduled', r.frames() === 1 && r.raf() === 1);
}
{ // hidden at load: static first frame, no loop until visible
  const r = run({ reduced: false, hidden: true });
  check('hidden: no RAF scheduled', r.raf() === 0);
  r.sandbox.document.hidden = false; r.listeners['doc:visibilitychange']();
  check('hidden->visible: loop resumes', r.raf() === 1);
}
process.exit(fail ? 1 : 0);
