// Shared mutable state (split ticket 2/7): the cross-system `let`s the
// leaf systems in ./world.js need to read. Convention: state is an
// exported `let` (importers read the live value) plus a setter
// (import bindings are read-only, so assignment goes via the setter).
// Only the state the leaf systems touch moved here this ticket; the
// rest stays in main.js until its own system is peeled out.
import * as THREE from 'three';

// Loaded map model + its frame (set by the loader in main.js).
export let model = null;
export function setModel(v) { model = v; }
export let modelSize = new THREE.Vector3(300, 100, 300);
export function setModelSize(v) { modelSize = v; }
export let modelCenter = new THREE.Vector3();
export function setModelCenter(v) { modelCenter = v; }

// Character position/yaw/moving. charPos is mutated in place, never
// reassigned, so it needs no setter.
export let charPos = new THREE.Vector3(0, 0, 0);
export let charYaw = 0;
export function setCharYaw(v) { charYaw = v; }
export let moving = false;
export function setMoving(v) { moving = v; }

// Ground raycast targets (pier deck entry is pushed in by world.js).
export let raycastTargets = [];
export function setRaycastTargets(v) { raycastTargets = v; }

// Lighting state read by createLamps() in world.js.
export let lightingAuto = false; // default day; auto real-time sun is opt-in (uyu 2026-11-23: 預設不要進黑夜). A manual night toggle still works; the auto toggle in settings turns this back on
export function setLightingAuto(v) { lightingAuto = v; }
export let sunTimes = null; // { sunrise: Date, sunset: Date, maxElevDeg }
export function setSunTimes(v) { sunTimes = v; }
export let nightMode = false;
export function setNightModeState(v) { nightMode = v; }

// Vehicle states read by the pet dog (it waits while you drive/ride).
export let carState = 'none';
export function setCarState(v) { carState = v; }
export let bikeState = 'none';
export function setBikeState(v) { bikeState = v; }

// Shared OSM dataset (osm-road ribbons + minimap both default on):
// one fetch + one JSON parse per page load instead of two. Path is
// document-relative (tst/), same as both callers used before. A failed
// load clears the cache so a later caller can retry; callers keep
// their own failure handling (minimap removes itself, osm-road warns).
// Shared JSON fetch with timeout (same class as manifest.js /
// train.js / engine fetchJsonWarm): a stalled request must reject
// into the caller's existing degrade path, not hang forever --
// every caller below already handles failure, none handled a
// promise that never settles. 10s matches engine/train; the timer
// clears only after json() settles so a stalled body also fails.
// !ok throws url + status, matching the existing warn/catch text
// shape callers already surface.
export async function fetchJsonWithTimeout(url, timeoutMs = 10000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const r = await fetch(url, { signal: ctrl.signal });
    if (!r.ok) throw new Error(url + ' ' + r.status);
    return await r.json();
  } finally {
    clearTimeout(timer);
  }
}

let osmFullPromise = null;
export function loadOsmFull() {
  if (!osmFullPromise) {
    osmFullPromise = fetchJsonWithTimeout('./osm-full.json')
      .catch((e) => { osmFullPromise = null; throw e; });
  }
  return osmFullPromise;
}
