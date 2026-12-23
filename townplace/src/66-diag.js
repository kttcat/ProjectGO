// 66-diag: measurement output (uyu 2026-12-22: SAO/Townplace also
// need the diagnostics export TST already has). Same JSON shape as
// tst/js/diag.js so the three lines read identically: version /
// generatedAt / coldStartSec / coldStartHistory / funnel / fpsAvg /
// drawCalls / triangles / quality / viewport / dpr / ua.
//
// All local, no backend, nothing leaves the device unless the
// player taps 「📋 複製診斷」 in 更多 > 系統 and pastes it
// themselves. Zero imports (40-gfx marks milestones/FPS here,
// 60-ui copies from here; this module must never import them back).
// Node-safe at eval: tools/test.js imports 60-ui, which imports
// this — every browser global is guarded.
//
// Milestones (seconds since navigation start, performance.now):
//   html         navigation domInteractive (HTML parsed)
//   three        this module evaluated — three.js + app modules in
//   controllable start() finished building the scene, main button
//                clickable (Townplace has no GLB model segment)
//   firstFrame   first renderer.render() returned
// Finished runs push into a capped history so cold-start
// regressions are visible across visits. Keys are townplace-
// prefixed: /tst/ and /townplace/ share one origin's localStorage.

import { BUILD_VERSION } from './00-util.js';
export const DIAG_VERSION = BUILD_VERSION;
const MILESTONE_KEY = 'townplace_coldstart';
const HISTORY_KEY = 'townplace_coldstart_history';
const FUNNEL_KEY = 'townplace_funnel';
const HISTORY_CAP = 10;

function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* ignore */ } }
function lsJson(k, fallback) {
  try { const v = JSON.parse(lsGet(k) || 'null'); return v == null ? fallback : v; }
  catch (e) { return fallback; }
}

const startedAt = new Date().toISOString();
const milestones = {};
let providers = {}; // { quality: () => str, render: () => ({calls, triangles}) }
let fpsSamples = [];
let historySaved = false;

export function setDiagProviders(p) { providers = p || {}; }

function persistMilestones() {
  lsSet(MILESTONE_KEY, JSON.stringify({ at: startedAt, milestones }));
}

// First call wins per name: a region switch / restart in the same
// page session must not overwrite the cold-start numbers.
export function markMilestone(name) {
  if (milestones[name] !== undefined) return;
  milestones[name] = Math.round(performance.now()) / 1000;
  persistMilestones();
  if (name === 'firstFrame' && !historySaved) {
    historySaved = true;
    const history = lsJson(HISTORY_KEY, []);
    if (Array.isArray(history)) {
      history.push({ at: startedAt, milestones: { ...milestones } });
      lsSet(HISTORY_KEY, JSON.stringify(history.slice(-HISTORY_CAP)));
    }
  }
}

// html + three are knowable right here at module eval: navigation
// timing for the document, performance.now() for "modules are in".
try {
  const nav = performance.getEntriesByType('navigation')[0];
  if (nav && nav.domInteractive > 0) {
    milestones.html = Math.round(nav.domInteractive) / 1000;
  }
} catch (e) { /* node / older browser: html milestone just absent */ }
markMilestone('three');

// ---------- first-play funnel (first occurrence only, epoch ms) ----------
const funnel = lsJson(FUNNEL_KEY, {});
export function markFunnel(name) {
  if (funnel[name] !== undefined) return;
  funnel[name] = Date.now();
  lsSet(FUNNEL_KEY, JSON.stringify(funnel));
}

// ---------- FPS average (fed by 40-gfx frame loop, 0.5s windows) ----------
let fpsWindowStart = null;
let fpsWindowFrames = 0;
export function noteFrame(now) {
  if (fpsWindowStart === null) { fpsWindowStart = now; fpsWindowFrames = 0; return; }
  fpsWindowFrames++;
  const elapsed = now - fpsWindowStart;
  if (elapsed < 500) return;
  const fps = fpsWindowFrames * 1000 / elapsed;
  fpsWindowStart = now;
  fpsWindowFrames = 0;
  if (!Number.isFinite(fps) || fps <= 0) return;
  fpsSamples.push(fps);
  if (fpsSamples.length > 120) fpsSamples = fpsSamples.slice(-120); // ~60s
}
export function fpsAverage() {
  if (!fpsSamples.length) return null;
  return Math.round(fpsSamples.reduce((a, b) => a + b, 0) / fpsSamples.length);
}

// ---------- diagnostics JSON ----------
export function diagnostics() {
  const render = providers.render ? providers.render() : null;
  return {
    version: DIAG_VERSION,
    generatedAt: new Date().toISOString(),
    coldStartSec: { ...milestones },
    coldStartHistory: lsJson(HISTORY_KEY, []),
    funnel: { ...funnel },
    fpsAvg: fpsAverage(),
    drawCalls: render ? render.calls : null,
    triangles: render ? render.triangles : null,
    quality: providers.quality ? providers.quality() : null,
    viewport: window.innerWidth + 'x' + window.innerHeight,
    dpr: window.devicePixelRatio || 1,
    ua: navigator.userAgent,
  };
}

// Copy to clipboard; resolves { ok, text } — on failure the caller
// shows the text so the player can copy it by hand. The write is
// raced against a timeout (same iOS Safari hang TST hit
// 2026-12-14: the promise neither resolves nor rejects).
export async function copyDiagnostics() {
  const text = JSON.stringify(diagnostics(), null, 2);
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await Promise.race([
        navigator.clipboard.writeText(text),
        new Promise((_, reject) =>
          setTimeout(() => reject(new Error('clipboard timeout')), 1500)),
      ]);
      return { ok: true, text };
    }
  } catch (e) { /* fall through to the legacy path */ }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return { ok, text };
  } catch (e) {
    return { ok: false, text };
  }
}
