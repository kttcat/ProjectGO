// Verification loop (2026-12-14): cold-start milestones, first-play
// funnel, FPS average and a copyable diagnostics JSON — all local,
// no backend, nothing leaves the device unless the player taps
// 「複製診斷」 in settings and pastes it somewhere themselves.
//
// Zero imports on purpose: engine.js / ui.js / main.js / quest.js
// all mark events here, and this module must never import them back
// (no cycles). It reads/writes localStorage itself with the same
// private-mode-safe pattern as engine.js. Extra live values (build
// version, quality, renderer counters) arrive via setDiagProviders()
// from main.js once they exist.
//
// Milestones (seconds since navigation start, performance.now):
//   html         navigation domInteractive (HTML parsed)
//   three        this module evaluated — three.js + app modules in
//   model        map GLB downloaded+parsed (onLoaded entry)
//   firstFrame   first renderer.render() returned
//   controllable onLoaded finished: spawn + scene ready to play
// The latest run is kept whole; finished runs also push into a
// capped history so cold-start regressions are visible across visits.
//
// Funnel (first occurrence only, epoch ms): spawn -> pier_done ->
// event_card -> quest_event/canton/bench -> quest_done. It answers
// "where do first-time players stop" without any analytics service.

const MILESTONE_KEY = 'projectgo_coldstart';
const HISTORY_KEY = 'projectgo_coldstart_history';
const FUNNEL_KEY = 'projectgo_funnel';
const HISTORY_CAP = 10;
const DEBUG = new URLSearchParams(location.search).get('debug') === '1';

function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* ignore */ } }
function lsJson(k, fallback) {
  try { const v = JSON.parse(lsGet(k) || 'null'); return v == null ? fallback : v; }
  catch (e) { return fallback; }
}

const startedAt = new Date().toISOString();
const milestones = {};
let providers = {}; // { version, quality: () => str, render: () => ({calls, triangles}) }
// Declared here, not beside the overlay code below: markMilestone('three')
// runs at module eval and calls renderDebugOverlay(), which reads
// overlayEl — declaring it later was a TDZ crash under ?debug=1.
let overlayEl = null;
let lastFps = null;
let fpsSamples = []; // fpsAverage() is reachable from renderDebugOverlay() at eval
let historySaved = false;

export function setDiagProviders(p) { providers = p || {}; }

function persistMilestones() {
  lsSet(MILESTONE_KEY, JSON.stringify({ at: startedAt, milestones }));
}

// First call wins per name: a retry load must not overwrite the
// cold-start numbers of the first attempt in the same page session.
export function markMilestone(name) {
  if (milestones[name] !== undefined) return;
  milestones[name] = Math.round(performance.now()) / 1000;
  persistMilestones();
  // P0-3: 可操作 = 本次開機結案（boot-guard 不再視為崩潰）。
  if (name === 'controllable' && window.__pgBootGuard) window.__pgBootGuard.done();
  if (name === 'controllable' && !historySaved) {
    historySaved = true;
    const history = lsJson(HISTORY_KEY, []);
    if (Array.isArray(history)) {
      history.push({ at: startedAt, milestones: { ...milestones } });
      lsSet(HISTORY_KEY, JSON.stringify(history.slice(-HISTORY_CAP)));
    }
  }
  renderDebugOverlay();
}

// html + three are knowable right here at module eval: navigation
// timing for the document, performance.now() for "modules are in".
try {
  const nav = performance.getEntriesByType('navigation')[0];
  if (nav && nav.domInteractive > 0) {
    milestones.html = Math.round(nav.domInteractive) / 1000;
  }
} catch (e) { /* older browser: html milestone just absent */ }
markMilestone('three');

// ---------- first-play funnel ----------
const funnel = lsJson(FUNNEL_KEY, {});
export function markFunnel(name) {
  if (funnel[name] !== undefined) return; // first occurrence only
  funnel[name] = Date.now();
  lsSet(FUNNEL_KEY, JSON.stringify(funnel));
}

// ---------- FPS average (fed by main.js every 0.5s window) ----------
export function noteFps(fps) {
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
    version: providers.version || null,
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
    ktx2: providers.ktx2 ? providers.ktx2() : null,
    player: providers.player ? providers.player() : null,
    ua: navigator.userAgent,
  };
}

// Copy to clipboard; resolves { ok, text } — on failure the caller
// shows the text so the player can copy it by hand (iOS Safari
// clipboard permissions are the usual failure). The write is raced
// against a timeout: on some mobile browsers/webviews the clipboard
// promise neither resolves nor rejects, and an un-raced await left
// the button looking dead (uyu real-device report 2026-12-14).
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

// ---------- ?debug=1 overlay: FPS / draw calls / tris / milestones ----------
// The HUD stats line already exists behind the same flag; this
// overlay is the always-visible version for measurement runs.
export function updateDebugOverlay(fps) {
  if (!DEBUG) return;
  lastFps = fps;
  renderDebugOverlay();
}
function renderDebugOverlay() {
  if (!DEBUG || typeof document === 'undefined' || !document.body) return;
  if (!overlayEl) {
    overlayEl = document.createElement('div');
    overlayEl.id = 'debug-overlay';
    document.body.appendChild(overlayEl);
  }
  const render = providers.render ? providers.render() : null;
  const ms = Object.entries(milestones)
    .map(([k, v]) => k + ' ' + v.toFixed(2) + 's').join(' · ');
  overlayEl.textContent =
    'FPS ' + (lastFps == null ? '-' : lastFps) +
    ' (avg ' + (fpsAverage() == null ? '-' : fpsAverage()) + ')' +
    ' · Draw Calls ' + (render ? render.calls.toLocaleString() : '-') +
    ' · Tris ' + (render ? render.triangles.toLocaleString() : '-') +
    '\n' + ms +
    (providers.ktx2 ? '\nKTX2 ' + providers.ktx2().support + ' · format ' + JSON.stringify(providers.ktx2().compressedFormats) + ' · resident ' + (providers.ktx2().tiles ? providers.ktx2().tiles.resident.join(',') + ' ' + providers.ktx2().tiles.residentMB + 'MB' : 'tiles未啟') : '');
}
if (DEBUG) {
  // body may not exist if this module is ever moved into <head>;
  // the first markMilestone/updateDebugOverlay call creates it then.
  if (document.body) renderDebugOverlay();
  else document.addEventListener('DOMContentLoaded', renderDebugOverlay);
}
