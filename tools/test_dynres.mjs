#!/usr/bin/env node
// P0-1 動態解析度測試（沙箱模擬幀時間，非真機）。
// 1) 控制器：高負載降、解除負載且靜止後升回、不超上限、不低於下限、
//    移動中不升、FPS 節流上限、切分頁長幀忽略。
// 2) wiring：main.js 有 ?dynres=0 閘、render 前 tick、resize 更新上限、HUD 顯示。
// 3) 負控制：把控制器/wiring 弄壞，測試必須失敗。
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { join, dirname } from 'node:path';
const root = join(dirname(new URL(import.meta.url).pathname), '..');
let fail = 0;
const ok = (c, m) => { if (!c) { fail++; console.log('FAIL', m); } else console.log('ok', m); };

function sim(createDynres, { touch, base, phases, log }) {
  let t = 0, applied = [];
  const d = createDynres({ touch, base, now: () => t, apply: (r) => applied.push(r) });
  const out = [];
  for (const [name, ms, frames, moving] of phases) {
    for (let i = 0; i < frames; i++) { t += ms; d.tick(ms, moving); }
    out.push({ phase: name, ratio: +d.ratio.toFixed(2), ema: d.ema == null ? null : +d.ema.toFixed(1) });
  }
  if (log) console.log(JSON.stringify({ touch, base, out, changes: applied.length }));
  return { d, out, applied };
}

async function controllerTests(src, label, quiet) {
  const url = 'data:text/javascript;base64,' + Buffer.from(src).toString('base64');
  const { createDynres } = await import(url);
  const r = [];
  // 桌機 base 1.5：45ms 高負載(移動) 4s → 降；10ms 靜止 15s → 回 1.5
  const a = sim(createDynres, { touch: false, base: 1.5, log: !quiet, phases: [
    ['idle', 10, 200, false], ['heavy-moving', 45, 90, true], ['light-moving', 10, 300, true], ["light-still", 10, 2500, false]] });
  r.push([a.out[0].ratio === 1.5, 'desktop idle stays at base 1.5']);
  r.push([a.out[1].ratio < 1.5 && a.out[1].ratio >= 0.75, 'desktop heavy load lowers ratio, >= floor 0.75']);
  r.push([a.out[2].ratio === a.out[1].ratio, 'moving: no raise even when light']);
  r.push([a.out[3].ratio === 1.5, 'still + light: recovers to base, not above']);
  r.push([Math.max(...a.applied) <= 1.5, 'never exceeds base']);
  // 觸控 base 1：極重負載 → 到下限 0.6 停
  const b = sim(createDynres, { touch: true, base: 1, log: !quiet, phases: [
    ['heavy', 80, 200, true], ['light-still', 12, 2500, false]] });
  r.push([b.out[0].ratio === 0.6, 'touch heavy clamps at floor 0.6']);
  r.push([b.out[1].ratio === 1, 'touch recovers to base 1']);
  // 觸控預算較低：25ms 對桌機超預算、對觸控在預算內
  const c1 = sim(createDynres, { touch: false, base: 1.5, phases: [['25ms', 25, 300, false]] });
  const c2 = sim(createDynres, { touch: true, base: 1, phases: [['25ms', 25, 300, false]] });
  r.push([c1.out[0].ratio < 1.5 && c2.out[0].ratio === 1, 'touch budget (30fps) vs desktop budget (50fps)']);
  // 切分頁長幀忽略
  const e = sim(createDynres, { touch: false, base: 1.5, phases: [['hitch', 1000, 20, false]] });
  r.push([e.out[0].ratio === 1.5 && e.applied.length === 0, '>250ms frames ignored (tab switch / load hitch)']);
  // FPS 節流 cap / resize base
  let t = 0; const ap = [];
  const f = createDynres({ touch: false, base: 1.5, now: () => t, apply: (x) => ap.push(x) });
  f.setCap(1); r.push([f.ratio === 1, 'throttle cap lowers to 1']);
  for (let i = 0; i < 2000; i++) { t += 10; f.tick(10, false); }
  r.push([f.ratio === 1, 'cap holds during recovery']);
  f.setBase(0.9); r.push([Math.abs(f.ratio - 0.9) < 1e-9, 'resize lowering base clamps ratio']);
  // 降頻：切換次數有界（每次 >=600ms 間隔）
  r.push([a.applied.length <= 20, `switch count bounded (${a.applied.length})`]);
  let bad = 0; for (const [c, m] of r) { if (!c) bad++; if (!quiet) ok(c, `${label}: ${m}`); }
  return bad;
}

function wiringProblems(main, html) {
  const p = [];
  if (!/get\('dynres'\)\s*!==\s*'0'/.test(main)) p.push('no ?dynres=0 gate');
  const tick = main.indexOf('dynres.tick('), rend = main.indexOf('renderer.render(scene, camera)');
  if (tick < 0 || tick > rend) p.push('dynres.tick not before renderer.render');
  if (!/setCap\(throttleLevel >= 1/.test(main)) p.push('FPS throttle cap not wired');
  if ((main.match(/dynres\.setBase\(basePixelRatio\(\)\)/g) || []).length < 2) p.push('resize/rotate base update missing');
  if (!main.includes("動態解析度 ' + dynres.ratio")) p.push('diag/HUD readout missing');
  if (!/"\.\/js\/dynres\.js": "\.\/js\/dynres\.js\?v=/.test(html)) p.push('importmap entry missing');
  return p;
}

const src = readFileSync(join(root, 'tst/js/dynres.js'), 'utf8');
const main = readFileSync(join(root, 'tst/js/main.js'), 'utf8');
const html = readFileSync(join(root, 'tst/index.html'), 'utf8');
fail += await controllerTests(src, 'real');
const wp = wiringProblems(main, html); ok(wp.length === 0, 'wiring: ' + (wp.join('; ') || 'ok'));

// 負控制
const mutants = [
  ['no recovery', src.replace('set(ratio + STEP_UP, t);', '/*x*/')],
  ['no floor', src.replace('const floor = o.touch ? 0.6 : 0.75;', 'const floor = 0.05;')],
  ['raise while moving', src.replace('!moving && ema < budgetMs * 0.7 && since > 1200 && t - stillSince > 1000', 'ema < budgetMs * 0.7 && since > 1200')],
  ['exceed base', src.replace('Math.min(base, cap)', 'Math.max(base, cap === Infinity ? 2 : cap)')],
];
for (const [n, m] of mutants) {
  if (m === src) { fail++; console.log('FAIL mutant not applied:', n); continue; }
  const bad = await controllerTests(m, n, true);
  ok(bad > 0, `negative control "${n}" is caught (${bad} failing)`);
}
const wm = [
  ['gate removed', main.replace("get('dynres') !== '0'", "get('x') !== 'y'"), html],
  ['tick after render', main.replace(/\s*dynres\.tick\([^\n]*\n/, '\n') + '\ndynres.tick(0,0)', html],
  ['importmap missing', main, html.replace(/\n\s*"\.\/js\/dynres\.js"[^\n]*/, '')],
];
for (const [n, m, h] of wm) ok(wiringProblems(m, h).length > 0, `wiring negative control "${n}" is caught`);
// The ?dawn= switch rides along here: the workflow file cannot be pushed
// by the app, and this step already runs on every PR.
{ const r = spawnSync('node', [new URL('./test_dawn.mjs', import.meta.url).pathname], { encoding: 'utf8' }); process.stdout.write(r.stdout); ok(r.status === 0, 'dawn flag parsing'); }
console.log(fail ? `dynres tests: ${fail} FAIL` : 'dynres tests: all pass');
process.exit(fail ? 1 : 0);
