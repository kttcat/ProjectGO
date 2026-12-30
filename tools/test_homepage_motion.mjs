#!/usr/bin/env node
// Homepage bg canvas motion guard (static): the inline script must
// gate its RAF loop on prefers-reduced-motion + document.hidden, and
// keyboard focus must be visible. Behaviour was verified by executing
// the script under stubbed globals when this landed; this guard keeps
// the wiring from being deleted silently (executing inline code here
// trips CodeQL code-injection on a new file).
// Run: node tools/test_homepage_motion.mjs
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
let fail = 0;
const check = (name, cond) => { console.log((cond ? 'ok   ' : 'FAIL ') + name); if (!cond) fail++; };

check('focus-visible style present', html.includes(':focus-visible'));
check('reduced-motion media query read in JS',
  html.includes("matchMedia('(prefers-reduced-motion: reduce)')"));
check('RAF scheduling gated on reduced-motion + hidden',
  /function kick\(\)\{if\(!raf&&!mq\.matches&&!document\.hidden\)raf=requestAnimationFrame\(draw\)\}/.test(html));
check('draw loop reschedules via kick, not raw RAF',
  html.includes('kick()}draw(0)') &&
  html.split('requestAnimationFrame(draw)').length === 2); // only inside kick
check('visibilitychange re-kicks', html.includes("document.addEventListener('visibilitychange',kick)"));
check('motion preference change handled', html.includes("mq.addEventListener?.('change'"));
process.exit(fail ? 1 : 0);
