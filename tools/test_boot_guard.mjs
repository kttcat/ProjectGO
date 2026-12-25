#!/usr/bin/env node
// P0-3 boot-guard 純函式測試＋負控制：降級策略被改壞時必須 FAIL。
// Run: node tools/test_boot_guard.mjs
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const bg = require('../tst/js/boot-guard.js');
let fails = 0;
const ok = (name, cond) => { if (cond) console.log('ok ' + name); else { console.error('FAIL ' + name); fails++; } };
const V = '2026-12-25-x', T = 1_800_000_000_000;
const rec = (o) => ({ v: V, at: T - 1000, level: 0, done: false, left: false, hidden: false, sticky: null, okRuns: 0, ...o });

function suite(api, label) {
  const r = [];
  const d = (p, f = null, now = T) => api.decideLevel(p, V, now, f);
  r.push(['first boot -> 0', d(null).level === 0]);
  r.push(['crash once -> 1', d(rec({})).level === 1]);
  const s1 = d(rec({}));
  r.push(['crash twice -> 2', d(rec({ level: s1.level, sticky: s1.sticky })).level === 2]);
  r.push(['crash thrice capped at 2', d(rec({ level: 2, sticky: { level: 2, since: T } })).level === 2]);
  r.push(['pagehide (left) does not escalate', d(rec({ left: true })).level === 0]);
  r.push(['background (hidden) does not escalate', d(rec({ hidden: true })).level === 0]);
  r.push(['finished boot does not escalate', d(rec({ done: true })).level === 0]);
  r.push(['other BUILD_VERSION resets', d(rec({ v: 'old', level: 2, sticky: { level: 2, since: T } })).level === 0]);
  r.push(['stale crash record (>TTL) ignored', d(rec({ at: T - api.CRASH_TTL_MS - 1 })).level === 0]);
  r.push(['sticky kept after ok boot', d(rec({ done: true, level: 1, sticky: { level: 1, since: T - 1000 }, okRuns: 1 })).level === 1]);
  r.push(['step down after N ok boots', d(rec({ done: true, level: 2, sticky: { level: 2, since: T - 1000 }, okRuns: api.STEP_DOWN_AFTER })).level === 1]);
  r.push(['sticky expires after 24h', d(rec({ done: true, level: 2, at: T - 1000, sticky: { level: 2, since: T - api.STICKY_TTL_MS - 1 } })).level === 0]);
  r.push(['?lite=2 forced', d(rec({}), 2).level === 2 && d(rec({}), 2).reason === 'forced']);
  r.push(['?lite=0 forced overrides crash', d(rec({}), 0).level === 0]);
  r.push(['parseForced accepts 0/1/2 only', api.parseForced('?lite=2') === 2 && api.parseForced('?a=1&lite=0') === 0 && api.parseForced('?lite=9') === null && api.parseForced('?lite=') === null && api.parseForced('') === null]);
  const p0 = api.liteProfile(0), p1 = api.liteProfile(1), p2 = api.liteProfile(2);
  r.push(['profile monotonic', p0.pixelRatioCap > p1.pixelRatioCap && p1.pixelRatioCap > p2.pixelRatioCap && p0.shadowMapSize > p2.shadowMapSize && p0.tileLoadRadius > p1.tileLoadRadius && p1.tileLoadRadius > p2.tileLoadRadius && !p2.shadowsDefault && p0.shadowsDefault]);
  const w = api.stageWeights(['a', 'b'], { a: 300, b: 100 });
  r.push(['weights follow measured time', Math.abs(w[0] - 0.75) < 1e-9 && Math.abs(w[0] + w[1] - 1) < 1e-9]);
  r.push(['ema smooths', api.emaTiming(100, 200) === 140 && api.emaTiming(undefined, 50) === 50]);
  const allPass = r.every(([, c]) => c);
  if (label === 'real') r.forEach(([n, c]) => ok(n, c));
  return allPass;
}
suite(bg, 'real');
// 負控制：各種把策略改壞的變體必須被上面測試抓到。
const mutants = {
  'pagehide ignored': { ...bg, decideLevel: (p, v, n, f) => bg.decideLevel(p && { ...p, left: false }, v, n, f) },
  'no cap': { ...bg, decideLevel: (p, v, n, f) => { const x = bg.decideLevel(p, v, n, f); return p && !p.done && !p.left && !p.hidden && f == null ? { ...x, level: (p.level || 0) + 1 } : x; } },
  'never steps down': { ...bg, decideLevel: (p, v, n, f) => bg.decideLevel(p && { ...p, okRuns: 0 }, v, n, f) },
  'version ignored': { ...bg, decideLevel: (p, v, n, f) => bg.decideLevel(p && { ...p, v }, v, n, f) },
  'forced ignored': { ...bg, decideLevel: (p, v, n) => bg.decideLevel(p, v, n, null) },
};
for (const [n, m] of Object.entries(mutants)) ok('negative control: ' + n + ' is caught', !suite(m, 'mutant'));
if (fails) { console.error(fails + ' boot-guard test(s) failed'); process.exit(1); }
