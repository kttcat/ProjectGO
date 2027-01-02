#!/usr/bin/env node
// Homepage motion guard (static), standalone view of check_wiring.mjs
// check 10: prints every rule instead of only the failures. The rules
// live in homepage_motion_rules.mjs and read gallery/gallery.js, the file
// that runs the loop.
// Run: node tools/test_homepage_motion.mjs
import { readFileSync } from 'node:fs';
import { HOME_HTML, HOME_LOOP, homepageMotionRules } from './homepage_motion_rules.mjs';

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
let fail = 0;
for (const [file, ok, rule] of homepageMotionRules(read(HOME_HTML), read(HOME_LOOP))) {
  console.log(`${ok ? 'ok   ' : 'FAIL '}${file}: ${rule}`);
  if (!ok) fail++;
}
process.exit(fail ? 1 : 0);
