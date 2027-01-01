#!/usr/bin/env node
// ?dawn= must be off unless asked for. Runs the real parseDawn() from
// tst/js/dawn.js (lifted out of the module, no THREE needed).
import fs from 'node:fs';
const root = new URL('..', import.meta.url).pathname;
const src = fs.readFileSync(root + 'tst/js/dawn.js', 'utf8');
const body = src.match(/export (function parseDawn\(raw\) \{[\s\S]*?\n\})/);
if (!body) { console.log('FAIL: parseDawn() not found in tst/js/dawn.js'); process.exit(1); }
const parse = new Function(`${body[1]}; return parseDawn;`)();
const get = (query) => new URLSearchParams(query).get('dawn');
const cases = [['', null], ['?dawn=0', null], ['?dawn=', null], ['?dawn', null], ['?dawn=off', null], ['?dawn=false', null], ['?dawn=abc', null], ['?dawn=3', null], ['?dawn=NaN', null], ['?dawn=-0', null],
  ['?dawn=1', -4.5], ['?dawn=on', -4.5], ['?dawn=-6', -6], ['?dawn=-3', -3], ['?dawn=-5.2', -5.2], ['?dawn=-40', -6], ['?dawn=-1', -3]];
let bad = 0;
for (const [q, want] of cases) { const got = parse(get(q)); if (got !== want) { bad++; console.log(`FAIL: "${q}" gave ${got}, want ${want}`); } }
// Negative control: the rule this replaced fell back to dawn for ?dawn=0.
const old = (raw) => (raw === null ? null : Math.min(-3, Math.max(-6, raw === '1' ? -4.5 : parseFloat(raw) || -4.5)));
if (!cases.some(([q, want]) => old(get(q)) !== want)) { bad++; console.log('FAIL: the old fallback rule passes these cases, so they prove nothing'); }
// The held light must survive the lamps arriving late: world.js used to
// re-light with night-or-day only, which turned the lock into plain night.
const world = fs.readFileSync(root + 'tst/js/world.js', 'utf8');
if (/applyLighting\(\s*nightMode/.test(world) || !/\brelight\(\)/.test(world)) { bad++; console.log('FAIL: world.js re-lights with night/day only, which overrides ?dawn='); }
console.log(bad ? `dawn flag tests: ${bad} FAIL` : `dawn flag tests: all ${cases.length} pass`);
process.exit(bad ? 1 : 0);
