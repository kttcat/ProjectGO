// Engine peeled out of main.js (split ticket 7/7, final): renderer /
// scene / camera, lights + real-time sun, GLTF loader + dual-load +
// load watchdog, ground heightfield, roads/footprint/camera/player
// collision data, map boundary + fog walls, day/night lighting,
// onLoaded/onError + entry load choice, shadows, FPS throttle, perf
// hooks, GPU name. Moved verbatim from main.js; the only code changes
// are the export keywords, the injected player deps below, and the
// entry trigger moving into startEntry() (see there).
//
// Convention (split tickets 2-6): shared mutable state lives in
// ./state.js; sibling systems are imported directly (world / vehicles
// / room / ui never import engine.js, so no cycle); player-owned
// functions and reassigned lets (bryce, camOverride, bryceAttempts)
// are injected once via initEngine() from main.js, so this module
// never imports player.js. Engine state other modules read
// (isMobile, shadowsOn, bounds, footGrid, camBoxes, ...) are exported
// lets: importers read the live value, writes stay here or go
// through the setters below.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { BUILD_VERSION, R2_BASE, DUAL_MAP_CENTER } from './config.js';
import {
  model, setModel, modelSize, setModelSize, modelCenter, setModelCenter,
  charPos, lightingAuto, setLightingAuto, sunTimes, setSunTimes,
  setNightModeState, raycastTargets, setRaycastTargets,
  fetchJsonWithTimeout,
} from './state.js';
import {
  createFerry, createPet, createLamps, lampLights, lampHeads,
  createPierDeck, pierDeck, mergeBoxProps
} from './world.js';
import { createPlaceProps } from './props.js';
import { disposeGroup } from './dispose.js';
import { buildProcBuildings } from './proc-buildings.js';
import { prewarmMergeWorker, mergeBuildings } from './merge-client.js';
import { buildStreetTrees } from './trees.js';
import { buildStreetProps } from './street-props.js';
import { buildGrounding } from './grounding.js';
import { getManifest } from './manifest.js';
import { markMilestone, markFunnel } from './diag.js';
import {
  car, createBench, createCar, createBike, createStall, createBed,
} from './vehicles.js';
import { createRoom, dressupMenuEl, inRoom } from './room.js';
import { applyBlankFacades, blankFacadeStats } from './blank-facade.js';
import {
  showToast, showBoundaryToast, setUICollapsed, syncSettingsUI,
  pauseOpen, settingsOpen, pauseMenuEl, settingsMenuEl,
} from './ui.js';

// Injected by main.js (see initEngine call there, before startEntry()).
let spawnCharacter, loadBryce, getBryce, resetBryceAttempts, setCamOverride;
export function initEngine(deps) {
  ({ spawnCharacter, loadBryce, getBryce, resetBryceAttempts,
     setCamOverride } = deps);
}
// Writes from main.js (resize handler / animate FPS window): import
// bindings are read-only, so assignment goes via these setters.
export function setIsMobile(v) { isMobile = v; }
export function setShadowsUserSet(v) { shadowsUserSet = v; }
export function setLastFps(fps, windowMs) { lastFps = fps; lastFpsWindowMs = windowMs; }
export function setLastFrameMs(v) { lastFrameMs = v; }

const app = document.getElementById('app');
const metaEl = document.getElementById('meta');
export const statsEl = document.getElementById('stats');
const statusEl = document.getElementById('status');
const barWrap = document.getElementById('bar-wrap');
const barEl = document.getElementById('bar');
export const fileInput = document.getElementById('file');
const dropHint = document.getElementById('drop-hint');
// Debug tools (.glb picker + drag-drop, HUD stats/QA line) are for
// development, not players: hidden unless ?debug=1 (subtraction
// ticket 1, 2026-12-12). The settings .glb button hides with them.
const DEBUG = new URLSearchParams(location.search).get('debug') === '1';
// ?proc=1: procedural-buildings experiment — skip the atlas GLB and
// generate massing from buildings-aabb.json instead (proc-buildings.js).
// Default load unchanged; any proc failure falls back to the atlas.
const PROC_BUILDINGS = new URLSearchParams(location.search).get('proc') === '1';
// Street trees (trees.js): on by default since 2026-12-17 after a
// placement audit of all 689 spots (0 on road cells, 0 on footprint
// wall cells, 0 inside ground-level AABBs). ?trees=0 rolls back.
// No collision — trunks are pass-through by design.
const STREET_TREES = new URLSearchParams(location.search).get('trees') !== '0';
// Street life-trace props (street-props.js): on by default,
// ?props=0 rolls back. Placed from road/footprint/AABB data.
const STREET_PROPS = new URLSearchParams(location.search).get('props') !== '0';
// Grounding layer (grounding.js): wall-foot contact darkening +
// curb strips, on by default, ?ground=0 rolls back.
const GROUNDING = new URLSearchParams(location.search).get('ground') !== '0';
// Building grid merge (2026-12-18): atlas buildings merge per grid
// cell (shared atlas material, UVs kept) so ~460 per-building draw
// calls collapse to one per occupied cell. ?chunk=60/120 A/B,
// ?chunk=0 rolls back to per-building meshes. Default 120.
const CHUNK_M = (() => {
  const v = new URLSearchParams(location.search).get('chunk');
  return v === '0' ? 0 : v === '60' ? 60 : 120;
})();
// Ten-tile city (2027-01-01: the default). ?tiles=0 rolls back to the
// two-tile atlas city. Single-file/experiment loads keep their own
// path, and so does the visit right after a load that never finished
// (OOM flag): that one still gets the ultra-light single file.
const TILES_WANTED = (() => {
  const q = new URLSearchParams(location.search);
  return q.get('tiles') !== '0' && !q.get('model') && q.get('proc') !== '1' && !lsGet('projectgo_oom_pending');
})();
export function tilesWanted() { return TILES_WANTED; }
// Set by main.js before startEntry() once tiles-ground data is in;
// null = two-tile city, every query below runs its original code.
let surface = null, tileFootGrid = null;
export function tilesActive() { return !!surface; }
export function setSurfaceProvider(p, grid) { surface = p; tileFootGrid = grid; }
// Everything out of doors in the ten-tile city hangs here, so the
// subways can switch it off in one go (tile-subway.js).
export const outdoor = new THREE.Group();
// tile-look.js: called at the end of every applyLighting().
export const lightHooks = [];
export function setDaySun(x, y, z) { sunDir.set(x, y, z).normalize(); applyLighting(lastDayness); }
export function getSunDir() { return sunDir; }
if (!DEBUG) {
  document.getElementById('statsToggle').style.display = 'none';
  document.getElementById('set-pick').style.display = 'none';
}

// City config (BUILD_VERSION / R2_BASE / DUAL_MAP_CENTER) lives
// in ./config.js — forkers edit that file, not this one.

// ---------- renderer / scene ----------
// Mobile (touch / narrow screen) gets the lite treatment: no antialias,
// pixel ratio 1, shadows off by default, and no mipmaps (see onLoaded).
// The full map's textures need ~1.9GB of GPU memory, which kills phone
// browsers; the lite map (256²) needs ~360MB. Map quality itself is the
// player's choice up front (see the entry block below).
// Re-evaluated on resize/rotate (see the resize handler at the end):
// the layout class, pixel ratio and shadow default follow the current
// value. Antialias is a WebGL context attribute fixed at renderer
// creation and the no-mipmap strip happens at load time, so those two
// keep the load-time value until a reload.
export function computeIsMobile() {
  return matchMedia('(pointer: coarse)').matches || window.innerWidth < 768;
}
export let isMobile = computeIsMobile();
// B3: expose the same mobile definition to CSS (the pointer media
// query alone misses narrow desktop windows)
document.body.classList.add(isMobile ? 'is-mobile' : 'is-desktop');

// ---------- localStorage (safe: private mode throws on access) ----------
// Keys: projectgo_oom_pending (B: load that never finished —
// 'full' | 'lite' | 'ulite' single-file quality, or 'dual' for the
// default dual-load; a leftover flag means the tab died mid-load),
// projectgo_quality (settings quality switch: 'lite' | 'full').
export function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
export function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* ignore */ } }
export function lsDel(k) { try { localStorage.removeItem(k); } catch (e) { /* ignore */ } }
// P0-3: boot-guard.js（classic，先於本模組）決定的 lite 0/1/2 畫質級；
// 不在時（?nobootguard=1 / 檔案失敗）等同 0，行為與舊版相同。
export const liteProfile = (window.__pgBootGuard && window.__pgBootGuard.enabled && window.__pgBootGuard.profile) || null;
export const liteLevel = liteProfile ? liteProfile.level : 0;
// 開機/旋轉時的基準 pixelRatio：手機 1、桌機 ≤1.5，再被 lite 上限壓。
export function basePixelRatio() {
  const base = isMobile ? 1 : Math.min(window.devicePixelRatio, 1.5);
  return liteProfile ? Math.min(base, liteProfile.pixelRatioCap) : base;
}
export const renderer = new THREE.WebGLRenderer({ antialias: !isMobile && (!liteProfile || liteProfile.antialias) });
renderer.setPixelRatio(basePixelRatio());
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = !isMobile && (!liteProfile || liteProfile.shadowsDefault);
renderer.shadowMap.type = THREE.PCFShadowMap;
// Static-shadow trial (floor-041 lesson, adapted): a full bake-once
// does not fit TST — the shadow camera follows the character, the
// sun moves in real time, and car/NPC shadows are dynamic. Instead
// re-render the shadow map every 3rd frame (updateShadowFocus sets
// needsUpdate): 2/3 of the shadow pass saved, dynamic-shadow lag
// ~50ms at 60fps, below perception at 1024px over a 240m box.
renderer.shadowMap.autoUpdate = false;
renderer.shadowMap.needsUpdate = true;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
app.appendChild(renderer.domElement);
// Boot watchdog handshake (inline script in index.html): reaching here
// means three.js loaded AND WebGL works, so cancel the dead-menu timer.
// Watchdog cancels only after boot() completes (main.js), not at
// engine eval: a hang/throw in init must still surface (P0 A).
// PERF-05: surface GPU context loss instead of freezing silently.
renderer.domElement.addEventListener('webglcontextlost', (e) => {
  e.preventDefault();
  setStatus('顯示卡連線中斷，請重新整理頁面。', true);
  setUICollapsed(false);
});

export const scene = new THREE.Scene();
scene.background = new THREE.Color(0x9fb4c6);
// Debug hook for the C-2 measurement baseline (draw calls + FPS) and
// diagnostics: expose renderer/scene to the console. Read-only, no
// gameplay effect. Measurement hooks (__pg/__pgDual/__pgEvent/__test)
// mount only with ?debug=1 — production players get none of them.
// Measurement tooling must add ?debug=1 to the URL.
if (DEBUG) window.__pg = { renderer, scene };
// A1: image-based lighting — without any environment the photo-textured
// buildings read near-black in daylight (their materials get only the
// hemisphere + sun). A RoomEnvironment PMREM gives every standard
// material a neutral ambient to reflect. This is a visual fix, not a
// perf fix (an envmap lookup costs slightly MORE per pixel).
// PMREM generation is the expensive part of module eval and is not
// needed for the first frame (hemi + sun carry it), so by default it
// is deferred until after firstFrame (main.js schedules a double rAF).
// ?nodefer=1 restores the old synchronous behaviour (rollback).
let environmentApplied = false;
export function applyEnvironment() {
  if (environmentApplied) return;
  environmentApplied = true;
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  pmrem.dispose();
  // Day value; applyLighting() re-sets it per preset (day 0.8, legacy 1.4; night
  // 1.0) every time the lighting state is applied.
  scene.environmentIntensity = 1.4;
}
if (new URLSearchParams(location.search).get('nodefer') === '1') applyEnvironment();

export const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.5, 8000);
camera.position.set(400, 260, 400);

// ---------- lights ----------
export const hemi = new THREE.HemisphereLight(0xbfd9ff, 0x8a7a5a, 0.9);
scene.add(hemi);
export const sun = new THREE.DirectionalLight(0xfff2dd, 2.0);
sun.castShadow = true;
const SHADOW_MAP = liteProfile ? liteProfile.shadowMapSize : 1024;
sun.shadow.mapSize.set(SHADOW_MAP, SHADOW_MAP);
sun.shadow.bias = -0.0005;
sun.shadow.normalBias = 0.3; // PERF-03: large-building acne guard (world units)
scene.add(sun);
scene.add(sun.target);

// ---------- real-time sun (SunriseSunset API) ----------
// Tsim Sha Tsui: lat 22.297, lng 114.169. The API is free, no key:
// sunrise/sunset for today, then the sun's elevation is interpolated
// as a sine curve between them (good enough for a lighting mood, not
// navigation). If the fetch fails, the fixed day preset stays.
// (uyu 2026-11-23: connect it — lighting time use)
const SUN_API_URL = 'https://api.sunrise-sunset.org/json?lat=22.297&lng=114.169&formatted=0';
const SUN_LAT = 22.297;
// mutable sun direction (updateShadowFocus aims the shadow camera
// along it); fallback is a late-morning sun.
let sunDir = new THREE.Vector3(0.8, 1.1, 0.5).normalize();
// plaza street lamps (created in createLamps, after the map loads)
const lampHeadLitMat = new THREE.MeshBasicMaterial({ color: 0xffd9a0 });
export const lampHeadDimMat = new THREE.MeshBasicMaterial({ color: 0x6a6f75 });

// ---------- loader ----------
const draco = new DRACOLoader();
draco.setDecoderPath('https://cdn.jsdelivr.net/npm/three@0.187.0/examples/jsm/libs/draco/gltf/');
export const loader = new GLTFLoader();
loader.setDRACOLoader(draco);
// Cold start (2026-12-25): fetch the Draco decoder now, in parallel
// with terrain-only.glb, instead of after the GLB finishes downloading
// (sandbox trace: decoder started only at +5.0s, after the 3s GLB).
draco.preload();
// C-3 KTX2 pilot: KTX2/Basis textures (lite-ktx2.glb). Transcoder WASM
// comes from the same jsDelivr CDN as three.js. No-op for JPEG/PNG
// models (Bryce, bike, non-KTX2 maps load exactly as before).
const ktx2 = new KTX2Loader();
ktx2.setTranscoderPath('https://cdn.jsdelivr.net/npm/three@0.187.0/examples/jsm/libs/basis/');
ktx2.detectSupport(renderer);
loader.setKTX2Loader(ktx2);
export const ktx2Loader = ktx2; // surfaces.js

// Debug only (?debug=1): which compressed-texture formats this GPU
// reports, and the actual THREE format of loaded map textures, so a
// phone screenshot settles ETC2-vs-RGBA fallback. Read-only.
export function ktx2DebugInfo() {
  const cfg = ktx2.workerConfig || {};
  const support = ['astc','etc2','etc1','bptc','dxt','pvrtc']
    .filter((k) => cfg[k + 'Supported']).join('/') || 'none(RGBA fallback)';
  const formats = {};
  scene.traverse((o) => {
    if (!o.isMesh) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of mats) {
      const t = m && m.map;
      if (t && t.isCompressedTexture) formats[t.format] = (formats[t.format] || 0) + 1;
    }
  });
  return { support, compressedFormats: formats,
    tiles: window.__tiles ? { resident: window.__tiles.resident, residentMB: window.__tiles.residentMB } : null };
}

// Map GLB textures: anisotropic filtering x4 (2026-12-16). Grazing-angle
// surfaces (roads, facades seen obliquely) blur without it; x4 is the
// cheap sweet spot props/baker canvas textures already use. Capped by
// hardware max, deduped per texture. Mobile keeps its no-mipmap strip
// below, so there this is a no-op (anisotropy needs mipmaps) and costs
// no extra texture memory. ?noaniso=1 rolls back for A/B.
function applyMapAnisotropy(root) {
  if (new URLSearchParams(location.search).get('noaniso') === '1') return 0;
  // Mobile: skip outright. The no-mipmap strip below makes it a no-op
  // there, yet the first getMaxAnisotropy() query was a 2.5 s sync
  // stall inside onLoaded (sandbox CPU profile, 2026-12-25), and every
  // touched texture got needsUpdate (re-upload) for nothing.
  if (isMobile) return 0;
  const level = Math.min(4, renderer.capabilities.getMaxAnisotropy());
  if (level <= 1) return 0;
  const seen = new Set();
  root.traverse((o) => {
    if (!o.isMesh) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of mats) {
      if (!m) continue;
      for (const key of Object.keys(m)) {
        const v = m[key];
        if (v && v.isTexture && !seen.has(v)) {
          seen.add(v);
          if (v.anisotropy < level) { v.anisotropy = level; v.needsUpdate = true; }
        }
      }
    }
  });
  return seen.size;
}

// ---------- load watchdog: hang = no progress, not slow ----------
// A request that never answers (network switch mid-load, R2/CDN stall,
// draco decoder fetch failing without ever reaching onError) produces
// no error and no progress — the page sat on 「載入中」 forever with no
// way out (cold-start audit 2026-12-11, cases c/e/i). The watchdog
// watches PROGRESS, not total time: every progress event carrying new
// bytes resets the clock, so a slow-but-moving ~23MB download never
// trips it. 30s with zero new bytes and no phase change is a hang;
// the player then gets the same error + 「重試載入」 exit a 404 gives.
// The 30s also has to cover the parse/decode stretch after a download
// completes (no progress events fire while GLTFLoader parses), hence
// the generous end of the audit's 20-30s suggestion.
const LOAD_STALL_MS = 30000;
let loadWatchdogTimer = null;
let loadLastProgressAt = 0;
let loadLastBytes = -1;
// Retry-after-hang guard: the hung request is still alive when the
// player retries, and its late callbacks must not re-run map setup
// over the retry's. Each map load bumps the generation; callbacks
// from an older generation are ignored.
let loadGeneration = 0;

function armLoadWatchdog() {
  loadLastProgressAt = performance.now();
  loadLastBytes = -1;
  if (loadWatchdogTimer) clearInterval(loadWatchdogTimer);
  loadWatchdogTimer = setInterval(() => {
    if (performance.now() - loadLastProgressAt < LOAD_STALL_MS) return;
    disarmLoadWatchdog();
    onError(new Error('網路可能中斷或太慢，載入已停滯'));
  }, 1000);
}
// bytes: loaded-so-far of the current file; only growth counts as
// progress (a trickle of repeat events is still a hang). Called with
// no argument on a phase change (terrain done -> atlas starts), which
// resets the byte baseline for the next file.
function noteLoadProgress(bytes) {
  if (typeof bytes === 'number') {
    if (bytes <= loadLastBytes) return;
    loadLastBytes = bytes;
  } else {
    loadLastBytes = -1;
  }
  loadLastProgressAt = performance.now();
}
function disarmLoadWatchdog() {
  if (loadWatchdogTimer) { clearInterval(loadWatchdogTimer); loadWatchdogTimer = null; }
}

let recenterDone = false;

// ---------- DUAL-LOAD (terrain-only.glb + atlas buildings) ----------
// terrain-only.glb + atlas-full-perbuilding-fixed-draco-ktx2.glb, both
// recentered by DUAL_MAP_CENTER (city config at the top of this
// script) — the ORIGINAL map centre, the centre
// roads.json / buildings-collision.json were baked for, and the centre
// the atlas harness uses as MODEL_CENTER.
// Do NOT recompute the centre from the terrain file's bbox: the
// terrain-only bbox centre is (-33.897, 281.734), dz = +2.478 m off the
// baked centre, which exceeds tryActivateRoadData's 2 m tolerance and
// would switch road/footprint collision OFF. Pinning the map centre keeps
// scene coordinates identical to the live demo (spawn, roads, collision,
// ferry, NPCs) and the atlas file must reuse the same offset — never let
// a second load recompute modelCenter or re-run the onLoaded side effects.
// Ticket B: URLs resolve at load time so manifest assets.baseUrl /
// file names (applied before startEntry) take effect; defaults are
// the previous hardcoded values.
function dualUrl(kind, fallback) {
  const m = getManifest();
  const file = m && m.assets && m.assets[kind] && m.assets[kind].file;
  return R2_BASE + '/' + (file || fallback);
}
const dualTerrainUrl = () => dualUrl('terrain', 'terrain-only.glb');
const dualAtlasUrl = () => dualUrl('buildings', 'atlas-full-perbuilding-fixed-draco-ktx2.glb');
// L1 (2026-12-10): distant flat-view silhouettes — pure-geometry white
// models, no textures; same recenter offset as the atlas file.
// ?silhouette=0 skips it (rollback / A-B comparison).
const dualSilhouetteUrl = () => dualUrl('silhouette', 'distant-silhouette.glb');
let pinnedCenter = null; // set by loadDual(); null = original single-file behaviour
let dualLoadInFlight = false; // terrain done != dual load done: atlas still coming
let atlasModel = null;
let atlasDisplay = null; // mergedGroup or atlasModel, whichever is in scene
let atlasLoaded = false;
export function isAtlasLoaded() { return atlasLoaded; }
// Ten tiles: hide/show the current city layers (terrain model,
// atlas buildings, silhouette, proc buildings, distant bands) while
// the streamed tiles stand in for them. Called repeatedly by
// tiles.js because atlas/silhouette land asynchronously.
export function setCityVisible(v) {
  for (const o of [model, atlasDisplay, silhouetteModel, procGroup, distantBands]) {
    if (o) o.visible = v;
  }
  if (!v) for (const w of fogWalls) w.visible = false;
}
// Ten-tile playable area: tiles.js widens the playable
// bounds to the eight-tile union and supplies per-building AABBs
// (scene coords, 6 numbers per box) for footprint collision outside
// the baked footGrid area. Re-asserted every streaming tick because
// buildFogWalls() recomputes bounds from the hidden city terrain.
let tileBoxes = null;
export function setTileCollisionBoxes(boxes) { tileBoxes = boxes; }
export function expandPlayableBounds(b) {
  bounds = b;
  for (const w of fogWalls) w.visible = false;
  if (distantBands) distantBands.visible = false;
}
let procGroup = null; // ?proc=1 generated buildings (replaces atlas)
let procBoxes = null; // scene-coords AABBs behind procGroup (groundHeight)
let procMats = []; // facade/podium materials (night emissive)
let atlasBoxes = null; // scene AABBs behind merged atlas (groundHeight)
let chunkStats = null; // merge outcome for debug/measurement
let silhouetteModel = null;
let silhouetteLoaded = false;
let silhouetteMats = []; // tinted by applyLighting (day/night)
let terrainMats = []; // terrain brightening, lerped day/night

// ---------- near-ground detail (close-range quality pass, 2026-12-25) ----------
// Measured: the walkable terrain is the CSDI photo mesh whose ground
// texture is ~128x102 px per tile, so at street level it stretches to
// a flat, featureless near-white sheet (ground probe mean 223/255).
// This layers a procedural paving texture in WORLD space (xz, 0.5m
// slabs on a 4m tile) plus a ~37m macro grime field onto the terrain
// diffuse, faded out by camera distance (full <22m, gone >90m) so the
// aerial look is untouched from the air. No new meshes, draw calls or
// triangles: one onBeforeCompile on the existing terrain materials
// (shared program cache key). ?tdetail=0 disables (rollback / A-B).
const TDETAIL_ON = new URLSearchParams(location.search).get('tdetail') !== '0';
let tdetailTex = null;
function makeTerrainDetailTex() {
  const N = 256; // 4m tile -> 64 px/m
  const c = document.createElement('canvas'); c.width = c.height = N;
  const x = c.getContext('2d'); const img = x.createImageData(N, N); const d = img.data;
  const h = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };
  const vn = (u, v, f) => { // tileable value noise, period f cells
    const X = u * f, Y = v * f, i = Math.floor(X), j = Math.floor(Y), fx = X - i, fy = Y - j;
    const g = (a, b) => h(((a % f) + f) % f, ((b % f) + f) % f);
    const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    return (g(i, j) * (1 - sx) + g(i + 1, j) * sx) * (1 - sy) + (g(i, j + 1) * (1 - sx) + g(i + 1, j + 1) * sx) * sy;
  };
  const SL = N / 8; // 8 slabs per tile = 0.5m
  for (let y = 0; y < N; y++) for (let xx = 0; xx < N; xx++) {
    const sx = Math.floor(xx / SL), sy = Math.floor(y / SL);
    const lx = xx % SL, ly = y % SL;
    const edge = Math.min(lx, ly, SL - 1 - lx, SL - 1 - ly);
    const joint = edge < 1 ? 0.62 : edge < 2 ? 0.8 : 1.0;       // grout line
    const slab = 0.86 + 0.1 * h(sx + 3, sy + 7);                // per-slab tone
    const grain = 0.94 + 0.08 * vn(xx / N, y / N, 32) + 0.04 * h(xx, y);
    const v = Math.min(1, joint * slab * grain);
    const i = (y * N + xx) * 4;
    d[i] = v * 255; d[i + 1] = v * 252; d[i + 2] = v * 246;   // slight warm stone
    d[i + 3] = (0.55 + 0.45 * (0.6 * vn(xx / N, y / N, 4) + 0.4 * vn(xx / N, y / N, 9))) * 255; // macro grime
  }
  x.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c); // linear data: multiplied into diffuse
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}
function applyTerrainDetail(m) {
  if (!TDETAIL_ON || !m || m.userData.tdetail) return;
  m.userData.tdetail = true;
  if (!tdetailTex) tdetailTex = makeTerrainDetailTex();
  m.onBeforeCompile = (sh) => {
    sh.uniforms.tdMap = { value: tdetailTex };
    sh.vertexShader = 'varying vec3 vTDWorld;\n' + sh.vertexShader.replace('#include <project_vertex>',
      '#include <project_vertex>\n  vTDWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = 'uniform sampler2D tdMap;\nvarying vec3 vTDWorld;\n' + sh.fragmentShader.replace('#include <map_fragment>',
      `#include <map_fragment>
  {
    float tdD = length(vTDWorld - cameraPosition);
    float tdNear = 1.0 - smoothstep(22.0, 90.0, tdD);
    vec4 tdS = texture2D(tdMap, vTDWorld.xz * 0.25);
    float tdMacro = texture2D(tdMap, vTDWorld.xz * 0.027 + 0.37).a;
    vec3 tdMul = mix(vec3(1.0), tdS.rgb, tdNear * 0.85) * mix(1.0, tdMacro * 1.18, 0.75 * (1.0 - smoothstep(60.0, 260.0, tdD)));
    diffuseColor.rgb *= tdMul;
  }`);
  };
  m.customProgramCacheKey = () => 'tdetail1';
  m.needsUpdate = true;
}
let lastDayness = 1;

if (DEBUG) {
  // Debug hook: dual-load state for measurement / troubleshooting.
  window.__pgDual = {
    get modelCenter() { return { x: modelCenter.x, y: modelCenter.y, z: modelCenter.z }; },
    get modelPosition() { return model ? { x: model.position.x, y: model.position.y, z: model.position.z } : null; },
    get atlasPosition() { return atlasModel ? { x: atlasModel.position.x, y: atlasModel.position.y, z: atlasModel.position.z } : null; },
    get roadCollisionState() { return roadCollisionState; },
    get camCollisionState() { return camCollisionState; },
    get atlasLoaded() { return atlasLoaded; },
    get procLoaded() { return !!procGroup; },
    get chunkStats() { return chunkStats; },
    get silhouetteLoaded() { return silhouetteLoaded; },
    get blankFacade() { return blankFacadeStats; },
    get bryceLoaded() { return !!getBryce(); },
    // fixed camera for measurement views (spawn is the default walk view).
    // camOverride freezes the walk camera until spawn/G/reset clears it.
    setView(x, y, z, tx, ty, tz) { setCamOverride(true); camera.position.set(x, y, z); camera.lookAt(tx, ty, tz); },
  };
}

// Shared tail of the buildings half of dual-load (atlas or proc):
// clear the OOM flag, report loaded, start the silhouette layer.
function finishBuildingsLoad() {
  dualLoadInFlight = false;
  lsDel('projectgo_oom_pending');
  setStatus(isMobile ? '載入完成，左搖桿移動、拖曳轉鏡頭' : '載入完成，拖曳旋轉、WASD 移動');
  barWrap.style.display = 'none';
  if (params.get('silhouette') !== '0' && !surface) {
    loader.load(dualSilhouetteUrl(), onSilhouetteLoaded, undefined, (err) => {
      console.warn('distant silhouette failed to load, continuing without it', err);
    });
  }
}

// ?proc=1 buildings half: fetch the AABB data (same file camera
// collision uses), transform raw -> scene exactly like
// tryActivateCamBoxes, generate. Any failure (fetch, centre
// mismatch, build throw) falls back to the atlas GLB — the
// experiment must never brick the demo. Returns via callbacks so
// loadDual keeps one gen/watchdog flow.
function loadProcBuildings(gen, onFallback) {
  // Timeout: a stalled AABB fetch must reach the catch/fallback
  // below (10s, well inside the 30s load watchdog), not hang the
  // buildings half forever. Not fetchJsonWarm: that warm promise
  // is consumed once by camera collision (loadCamAABBs).
  fetchJsonWithTimeout('./buildings-aabb.json')
    .then((j) => {
      if (gen !== loadGeneration) return;
      const dx = modelCenter.x - j.modelCenter.x;
      const dz = modelCenter.z - j.modelCenter.z;
      const dy = model.position.y + j.modelMinY;
      if (Math.abs(dx) > 2 || Math.abs(dz) > 2 || Math.abs(dy) > 2) {
        throw new Error('aabb centre mismatch');
      }
      const raw = j.boxes;
      const out = new Float32Array(raw.length * 6);
      for (let i = 0; i < raw.length; i++) {
        const b = raw[i], o = i * 6;
        out[o] = b[0] - modelCenter.x;
        out[o + 1] = b[1] + model.position.y;
        out[o + 2] = b[2] - modelCenter.z;
        out[o + 3] = b[3] - modelCenter.x;
        out[o + 4] = b[4] + model.position.y;
        out[o + 5] = b[5] - modelCenter.z;
      }
      const built = buildProcBuildings(out);
      procGroup = built.group;
      procBoxes = out;
      procMats = built.materials;
      scene.add(procGroup);
      applyLighting(lastDayness); // night windows for current time
      disarmLoadWatchdog();
      console.log('proc buildings loaded:', JSON.stringify(built.stats));
      finishBuildingsLoad();
    })
    .catch((err) => {
      if (gen !== loadGeneration) return;
      console.warn('proc buildings failed, falling back to atlas', err);
      showToast('程序化建築載入失敗，改用原建築模型', 4000);
      onFallback();
    });
}

// Grid-merge atlas buildings: group eligible meshes by
// (cell, material, hasUv), bake each mesh's atlas-local transform
// into copied pos/nor/uv/idx buffers, concat per cell in the merge
// worker (sync inline if no worker). Ineligible meshes (multi-
// material, extra attributes, morphs) stay as originals in the
// merged group. Podium stepping switches to per-building AABB tops
// (atlasBoxes, same analytic test as ?proc=1) because merged cell
// meshes are too big to raycast per frame. Resolves the merged
// group, or null to keep per-building meshes.
async function mergeAtlasBuildings(root) {
  const t0 = performance.now();
  const meshes = [];
  root.traverse((o) => { if (o.isMesh) meshes.push(o); });
  const invRoot = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const chunks = [];
  const chunkMats = new Map(); // cell key -> material
  const kept = [];
  const boxes = [];
  const box = new THREE.Box3();
  let trisIn = 0;
  for (const m of meshes) {
    box.setFromObject(m);
    boxes.push(box.min.x, box.min.y, box.min.z,
      box.max.x, box.max.y, box.max.z);
    const g = m.geometry;
    const attrs = Object.keys(g.attributes);
    const eligible = !Array.isArray(m.material)
      && g.attributes.position && g.attributes.normal
      && attrs.every((a) => a === 'position' || a === 'normal' || a === 'uv')
      && !g.morphAttributes.position
      && (!g.groups || g.groups.length <= 1);
    if (!eligible) { kept.push(m); continue; }
    // Raw copies + matrix go to the worker; the per-vertex
    // transform happens there, not on the main thread.
    const rel = new THREE.Matrix4().multiplyMatrices(invRoot, m.matrixWorld);
    const nm = new THREE.Matrix3().getNormalMatrix(rel);
    const srcPos = g.attributes.position, srcNor = g.attributes.normal;
    const srcUv = g.attributes.uv;
    const n = srcPos.count;
    const pos = Float32Array.from(srcPos.array);
    const nor = Float32Array.from(srcNor.array);
    const uv = srcUv ? Float32Array.from(srcUv.array) : new Float32Array(n * 2);
    let idx;
    if (g.index) idx = Uint32Array.from(g.index.array);
    else { idx = new Uint32Array(n); for (let i = 0; i < n; i++) idx[i] = i; }
    trisIn += idx.length / 3;
    const cx = (box.min.x + box.max.x) / 2, cz = (box.min.z + box.max.z) / 2;
    const cell = Math.floor(cx / CHUNK_M) + ',' + Math.floor(cz / CHUNK_M)
      + '|' + m.material.uuid + '|' + (srcUv ? 1 : 0);
    chunkMats.set(cell, m.material);
    chunks.push({ cell, pos, nor, uv, idx,
      mat: Array.from(rel.elements), nmat: Array.from(nm.elements) });
  }
  const prepMs = performance.now() - t0;
  let result;
  try {
    result = await mergeBuildings(chunks);
  } catch (err) {
    console.warn('building merge failed, keeping per-building meshes', err);
    chunkStats = { chunkM: CHUNK_M, via: 'failed-kept-originals',
      meshesIn: meshes.length, prepMs };
    return null;
  }
  const group = new THREE.Group();
  group.position.copy(root.position);
  let trisOut = 0;
  for (const c of result.merged) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(c.pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(c.nor, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(c.uv, 2));
    geo.setIndex(new THREE.BufferAttribute(c.idx, 1));
    geo.computeBoundingSphere();
    trisOut += c.idx.length / 3;
    const mesh = new THREE.Mesh(geo, chunkMats.get(c.cell));
    mesh.castShadow = true; mesh.receiveShadow = true;
    group.add(mesh);
  }
  for (const m of kept) {
    m.updateMatrixWorld(true);
    const rel = new THREE.Matrix4().multiplyMatrices(invRoot, m.matrixWorld);
    rel.decompose(m.position, m.quaternion, m.scale);
    group.add(m);
  }
  atlasBoxes = Float32Array.from(boxes);
  chunkStats = { chunkM: CHUNK_M, via: result.via,
    meshesIn: meshes.length, cellsOut: result.merged.length,
    keptOriginals: kept.length, trisIn, trisOut,
    prepMs, totalMs: performance.now() - t0 };
  console.log('building merge:', JSON.stringify(chunkStats));
  // Originals are replaced; free their geometries (materials and
  // textures live on in the merged meshes).
  const keptSet = new Set(kept);
  for (const m of meshes) if (!keptSet.has(m)) m.geometry.dispose();
  return group;
}

function onAtlasLoaded(gltf) {
  atlasModel = gltf.scene;
  atlasModel.userData.name = 'atlas-full-perbuilding-fixed-draco-ktx2.glb';
  // Same recenter offset as the terrain file — never recompute from the
  // atlas bbox (its centre is (-80.3, 122.1), far from the map centre).
  atlasModel.position.copy(model.position);
  atlasModel.traverse((o) => {
    if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; }
  });
  applyMapAnisotropy(atlasModel);
  // Mobile: same no-mipmap strip onLoaded applies to the terrain file.
  if (isMobile) {
    const seen = new Set();
    atlasModel.traverse((o) => {
      if (!o.isMesh) return;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) {
        if (!m) continue;
        for (const key of Object.keys(m)) {
          const v = m[key];
          if (v && v.isTexture && !seen.has(v)) {
            seen.add(v);
            v.minFilter = THREE.LinearFilter;
            v.generateMipmaps = false;
            v.needsUpdate = true;
          }
        }
      }
    });
  }
  atlasModel.updateMatrixWorld(true);
  if (CHUNK_M > 0) {
    // Merge first, add after: on any merge failure the original
    // per-building meshes go in untouched (honest fallback — the
    // worker only ever receives transformed copies).
    const mergingModel = atlasModel;
    mergeAtlasBuildings(atlasModel).then((mergedGroup) => {
      if (atlasModel !== mergingModel) { if (mergedGroup) disposeModel(mergedGroup); return; }
      atlasDisplay = mergedGroup || atlasModel;
      applyBlankFacades(atlasDisplay); // 白模修復：無貼圖白盒換程序立面
      scene.add(atlasDisplay);
      if (!mergedGroup) {
        atlasModel.traverse((o) => { if (o.isMesh) buildingMeshes.push(o); });
      }
      buildRaycastTargets();
      atlasLoaded = true;
      finishAtlasLoad();
    });
    return;
  }
  atlasDisplay = atlasModel;
  applyBlankFacades(atlasModel); // 白模修復
  scene.add(atlasModel);
  // Podium stepping (groundHeight) raycasts buildingMeshes: the atlas
  // buildings must join them, then rebuild the raycast targets.
  atlasModel.traverse((o) => { if (o.isMesh) buildingMeshes.push(o); });
  buildRaycastTargets();
  atlasLoaded = true;
  finishAtlasLoad();
}

function finishAtlasLoad() {
  // B: both dual halves are in — the load the 'dual' OOM flag was
  // guarding finished, so it is no longer a crash suspect.
  console.log('atlas buildings loaded: meshes =',
    (() => { let n = 0; atlasModel.traverse((o) => { if (o.isMesh) n++; }); return n; })());
  finishBuildingsLoad();
}

function onSilhouetteLoaded(gltf) {
  // Reload (quality switch) loads a fresh silhouette: drop the old
  // one instead of stacking duplicates in the scene (dispose audit).
  if (silhouetteModel) { scene.remove(silhouetteModel); disposeGroup(silhouetteModel); }
  silhouetteModel = gltf.scene;
  silhouetteModel.userData.name = 'distant-silhouette.glb';
  // Same recenter offset as terrain/atlas — the file is authored in raw
  // map coords; never recompute from its bbox.
  silhouetteModel.position.copy(model.position);
  // Keep the distant-bands material registered across the reset.
  silhouetteMats = distantBandMat ? [distantBandMat] : [];
  silhouetteModel.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = false; o.receiveShadow = false;
    // L1 optimisation (subtraction ticket 2, 2026-12-12): the GLB is
    // one mesh / one material holding two ridges (raw z ~2629 near,
    // ~3079 far) plus five grass pyramids (raw z ~920-1000, apex
    // below sea level — never visible). Drop the grass triangles and
    // bake a two-step vertex-colour grade (near ridge deeper, far
    // ridge paler — 平遠 depth) so the ridges separate instead of
    // reading as one flat cut-out. Day/night tint lives on the
    // material colour, driven by applyLighting.
    const g = o.geometry, pos = g.attributes.position, nor = g.attributes.normal;
    const P = [], N = [], C = [];
    const near = [0.48, 0.55, 0.63], far = [0.78, 0.84, 0.90];
    for (let i = 0; i < pos.count; i += 3) {
      const cz = (pos.getZ(i) + pos.getZ(i + 1) + pos.getZ(i + 2)) / 3;
      if (cz < 1800) continue; // grass pyramids (submerged)
      const c = cz < 2850 ? near : far;
      for (let k = 0; k < 3; k++) {
        P.push(pos.getX(i + k), pos.getY(i + k), pos.getZ(i + k));
        if (nor) N.push(nor.getX(i + k), nor.getY(i + k), nor.getZ(i + k));
        C.push(c[0], c[1], c[2]);
      }
    }
    const ng = new THREE.BufferGeometry();
    ng.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    if (nor) ng.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
    ng.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
    o.geometry = ng;
    g.dispose(); // original GLB geometry never renders; free it
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const mt of mats) { mt.vertexColors = true; silhouetteMats.push(mt); }
  });
  applyLighting(lastDayness); // tint for the current time of day
  scene.add(silhouetteModel);
  silhouetteLoaded = true;
  console.log('distant silhouette loaded');
}

function loadDual() {
  pinnedCenter = DUAL_MAP_CENTER;
  // B: same crash flag loadFromUrl writes, for the default path —
  // dual-load used to write nothing, so an iOS tab kill mid-load left
  // no record and the next visit retried the identical package blind
  // (cold-start audit 2026-12-11, case m). Cleared in onAtlasLoaded
  // (both halves in) or onError (a definite failure is not a crash);
  // a flag still set at entry means the last dual load died, and the
  // entry block downgrades to the ulite single file instead.
  lsSet('projectgo_oom_pending', 'dual');
  dualLoadInFlight = true;
  setStatus('下載模型：尖沙咀地圖…');
  showProgress(0);
  lastLoadAttempt = loadDual;
  document.getElementById('retry-row').style.display = 'none';
  const gen = ++loadGeneration;
  if (CHUNK_M > 0) prewarmMergeWorker(); // spawn hides behind download
  armLoadWatchdog();
  loader.load(dualTerrainUrl(), (g) => {
    if (gen !== loadGeneration) return; // superseded by a retry
    noteLoadProgress(); // phase change: terrain done, atlas starts
    // onLoaded runs the full map setup once (spawn, roads, Bryce, ...).
    onLoaded(g, 'terrain-only.glb');
    // Ten tiles: no atlas half (10 MB saved); tiles.js streams instead.
    if (surface) { disarmLoadWatchdog(); atlasLoaded = true; finishBuildingsLoad(); return; }
    // Atlas loads after the terrain pass; it must NOT re-run onLoaded
    // (no second frameModel / spawn / Bryce / collision reload).
    // ?proc=1 swaps this half for generated buildings (no atlas
    // download at all); failure falls back into the atlas load below.
    const loadAtlas = () => loader.load(dualAtlasUrl(), (g2) => {
      if (gen !== loadGeneration) return;
      disarmLoadWatchdog();
      onAtlasLoaded(g2);
    }, (e) => {
      noteLoadProgress(e.loaded);
      if (e.total > 0) {
        showProgress(0.6 + 0.4 * (e.loaded / e.total));
        setStatus('下載建築貼圖… ' + Math.round(e.loaded / e.total * 100) + '%');
      }
    }, (err) => { if (gen === loadGeneration) onError(err); });
    if (PROC_BUILDINGS) {
      setStatus('生成程序化建築…');
      showProgress(0.6);
      loadProcBuildings(gen, loadAtlas);
    } else {
      setStatus('下載建築貼圖…');
      showProgress(0.6);
      loadAtlas();
    }
  }, (e) => {
    noteLoadProgress(e.loaded);
    if (e.total > 0) {
      showProgress(0.6 * (e.loaded / e.total));
      setStatus('下載模型… ' + Math.round(e.loaded / e.total * 100) + '%');
    }
  }, (err) => { if (gen === loadGeneration) onError(err); });
}

// ---------- map framing ----------
// Third-person walk is the only mode (orbit fly mode removed
// 2026-12-12, subtraction ticket 1); Space/Ctrl fly the character.

function setStatus(text, isError) {
  statusEl.textContent = text;
  statusEl.style.color = isError ? '#fca5a5' : '#7dd3fc';
}

function showProgress(pct) {
  barWrap.style.display = 'block';
  barEl.style.width = Math.round(pct * 100) + '%';
}

function frameModel() {
  const box = new THREE.Box3().setFromObject(model);
  const size = box.getSize(new THREE.Vector3());
  // DUAL-LOAD: pin the recenter to the original map centre instead
  // of this file's bbox centre (see pinnedCenter). Single-file loads
  // keep the original behaviour (pinnedCenter === null).
  const center = pinnedCenter || box.getCenter(new THREE.Vector3());
  setModelSize(size);
  // record the raw (pre-recenter) centre once per model: later frameModel
  // calls (model reload) see the already-recentered model, whose centre
  // is ~0 and must not overwrite this
  const wasRecentered = recenterDone;
  if (!recenterDone) { setModelCenter(center); recenterDone = true; }

  // recenter: ground at y=0, center at origin (XZ). Only on the first
  // call: a pinned centre is NOT ~0 on later calls, so re-shifting would
  // move the model a second time (the unpinned path was a no-op there
  // because the already-recentered box centre is ~0).
  if (!wasRecentered) {
    model.position.x -= center.x;
    model.position.z -= center.z;
    model.position.y -= box.min.y;
  }

  const maxDim = Math.max(size.x, size.y, size.z);

  // sun + shadows: a tight box that follows the character — covering
  // the whole 1200m map in one shadow map
  // is both blurry and slow. updateShadowFocus() re-aims it every frame.
  const sc = sun.shadow.camera;
  sc.near = 1; sc.far = 1200;
  sc.updateProjectionMatrix();
  updateShadowFocus();

  // fog (harbour, west of the model)
  // L2 (2026-12-10): fog locks the ridge waist; DAY fog/bg greyed
  // 0x87b5d6->0x9fb4c6 (low-sat, morning-after-rain haze).
  // Current near/far: 0.95/3.2 x maxDim — the code below is canonical
  // (an older 1.25/3.6 comment no longer matched it).
  scene.fog = new THREE.Fog(0x9fb4c6, maxDim * 0.95, maxDim * 3.2);
  // No added ground/water planes: user wants native terrain only
  // (2026-12-01); the procedural outer city went the same way in
  // subtraction ticket 2 (2026-12-12) — L1 silhouette ridges are
  // the only distant layer now.

  metaEl.textContent = '尖沙咀 3D';
  setStatus(isMobile ? '載入完成，左搖桿移動、拖曳轉鏡頭' : '載入完成，拖曳旋轉、WASD 移動');
  barWrap.style.display = 'none';
  // HUD convergence (uyu 2026-12-12, audit U4/U6): on mobile the
  // info panel + help line collapse once loading finishes — first
  // play keeps only the prompt bar, land button and touch controls.
  // Loading progress above stays visible until here; the interact
  // button lives outside #hud now, so collapsing never hides it.
  // ☰ (bottom right) re-expands. Desktop keeps the panel.
  if (isMobile && !hudAutoCollapsed) {
    hudAutoCollapsed = true;
    setUICollapsed(true);
  }
}

let shadowFrame = 0;
const _shRight = new THREE.Vector3();
const _shUp = new THREE.Vector3();
const _shFocus = new THREE.Vector3();
export function updateShadowFocus() {
  if (!model) return;
  // Shadow map refresh cadence (see autoUpdate note at renderer
  // setup): every 3rd frame, plus the first frames after load so
  // the map is never empty. Day/night sun movement is slow and is
  // covered by the periodic refresh; toggling shadows forces one
  // in setShadows().
  if (shadowsOn && (++shadowFrame % 3 === 0 || shadowFrame < 3)) {
    renderer.shadowMap.needsUpdate = true;
  }
  // Texel snapping: round the follow focus to the shadow-map texel
  // grid in light space so shadow edges do not swim as the player
  // walks (continuous follow shifts the texel phase every frame).
  // Adaptive half: 60m on the ground (texel 0.117m at 1024, 2x
  // sharper), 120m in flight overview; quantised to avoid thrash.
  const camH = camera.position.y - charPos.y;
  const half = surface ? 42 : camH > 90 ? 120 : camH > 45 ? 90 : 60; // ten tiles: only small things near the player cast live, buildings come from the static sun map
  const texel = (2 * half) / sun.shadow.mapSize.x;
  const right = _shRight.set(0, 1, 0).cross(sunDir).normalize();
  const lightUp = _shUp.copy(sunDir).cross(right);
  const u = Math.round(charPos.dot(right) / texel) * texel;
  const v = Math.round(charPos.dot(lightUp) / texel) * texel;
  const focus = _shFocus.copy(right).multiplyScalar(u)
    .addScaledVector(lightUp, v)
    .addScaledVector(sunDir, charPos.dot(sunDir));
  sun.position.copy(focus).addScaledVector(sunDir, 500);
  sun.target.position.copy(focus);
  sun.target.updateMatrixWorld();
  const sc = sun.shadow.camera;
  if (sc.left !== -half) {
    sc.left = -half; sc.right = half;
    sc.top = half; sc.bottom = -half;
    // Dynamic frustum depth: sun sits 500m from focus; casters that
    // can shadow the box lie within ~300m of focus along the light
    // axis, so near/far 200/800 replaces 1/1200 (depth precision).
    sc.near = 200; sc.far = 800;
    sc.updateProjectionMatrix();
  }
}

// ---------- ground height ----------
// Terrain heightfield: bin terrain vertices into one grid (order-independent),
// bilinear interpolation for smooth walking. Buildings/roads come from a
// downward raycast (terrain excluded - the heightfield covers it).
// Multi-tile maps have one terrain mesh per tile; all of them feed the
// same heightfield, so the ground works across the whole map.
let heightGrid = null;
let buildingMeshes = [];
const downRay = new THREE.Raycaster();
// Tsim Sha Tsui Ferry Pier plaza, in scene coords BEFORE recentering
// (Blender rebase X 220, northing -465 -> scene Z 465). Checked against
// the 4D tile's building footprints: open ground, 17m+ clear of the
// nearest buildings, ~100m from the shoreline. spawnCharacter converts
// with modelCenter, so the spawn survives the map growing.
export const SPAWN_RAW = { x: 220, z: 465 };

// PERF-02: the 148 ground-floor patch boxes share one material
// (PatchGrey) — merge them into a single mesh so they cost one draw
// call instead of 148. World transforms are baked into the merged
// geometry; the merged mesh stays in the model, so ground/raycast
// building still sees it (as one entry).
function mergePatchGrey() {
  if (!model) return;
  model.updateMatrixWorld(true);
  const patches = [];
  model.traverse((o) => {
    if (!o.isMesh) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    if (mats.length === 1 && mats[0] && mats[0].name === 'PatchGrey') patches.push(o);
  });
  if (patches.length < 2) return;
  const invModel = new THREE.Matrix4().copy(model.matrixWorld).invert();
  // mergeGeometries needs identical attribute sets: group patches by
  // attribute signature and merge each group (usually one group).
  const groups = new Map();
  for (const p of patches) {
    const g = p.geometry.index ? p.geometry.toNonIndexed() : p.geometry.clone();
    g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(invModel, p.matrixWorld));
    const sig = Object.keys(g.attributes).sort().join(',');
    if (!groups.has(sig)) groups.set(sig, []);
    groups.get(sig).push(g);
  }
  let mergedAny = false;
  for (const geos of groups.values()) {
    const merged = geos.length === 1 ? geos[0] : mergeGeometries(geos, false);
    if (!merged) continue;
    const mesh = new THREE.Mesh(merged, patches[0].material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    model.add(mesh);
    mergedAny = true;
  }
  if (!mergedAny) return;
  for (const p of patches) {
    p.parent && p.parent.remove(p);
    p.geometry.dispose(); // merged copies live on; free the originals
  }
}

function buildGround() {
  model.updateMatrixWorld(true);
  const meshes = [];
  model.traverse((o) => { if (o.isMesh) meshes.push(o); });
  // terrain meshes: children of a node whose name is a terrain model ID
  // (T + digits, e.g. T35250174000106E11) — one per tile. Fallback for
  // models without that naming: the single largest-footprint mesh.
  const isTerrain = (m) => {
    let o = m;
    while (o) {
      if (/^T\d/.test(o.name || '')) return true;
      o = o.parent;
    }
    return false;
  };
  let terrains = meshes.filter(isTerrain);
  if (terrains.length === 0) {
    let best = null, bestArea = 0;
    const tmpBox = new THREE.Box3();
    for (const m of meshes) {
      tmpBox.setFromObject(m);
      const area = (tmpBox.max.x - tmpBox.min.x) * (tmpBox.max.z - tmpBox.min.z);
      if (area > bestArea) { bestArea = area; best = m; }
    }
    terrains = best ? [best] : [];
  }
  const terrainSet = new Set(terrains);
  buildingMeshes = meshes.filter((m) => !terrainSet.has(m));
  // Terrain reads near-black in game (dark aerial texture + shadow
  // darkening). Brighten the terrain material and stop it receiving
  // shadows so the ground reads as light pavement, not black.
  // 2026-12-10 visual fix: 1.9 -> 1.3. The 1.9x was calibrated when
  // environmentIntensity was 1.0; with the day env at 1.4 the ground
  // overshoots to near-white (mean 229). At 1.3 the ground holds at
  // the baseline level (mean 220) while the shaded facades keep their
  // env lift. Night is unaffected in balance: envI returns to 1.0
  // at night, so the terrain sits ~30% dimmer than before at night —
  // checked in acceptance (night shot, same viewpoint).
  terrainMats = [];
  for (const t of terrains) {
    t.receiveShadow = false;
    const mats = Array.isArray(t.material) ? t.material : [t.material];
    for (const m of mats) {
      if (m && m.color && !terrainMats.includes(m)) { terrainMats.push(m); applyTerrainDetail(m); }
    }
  }
  // day 1.3 / night 0.5 (see presets): the multiplier follows the
  // sun now — a fixed 1.3 left the ground daylight-bright at night
  // (visual audit 2026-12-12, night ground).
  applyLighting(lastDayness);

  // one heightfield over the union of all terrain meshes (~3m cells)
  const box = new THREE.Box3();
  for (const t of terrains) box.expandByObject(t);
  const nx = THREE.MathUtils.clamp(Math.round((box.max.x - box.min.x) / 3), 64, 512);
  const nz = THREE.MathUtils.clamp(Math.round((box.max.z - box.min.z) / 3), 64, 512);
  const data = new Float32Array(nx * nz).fill(-Infinity);
  const v = new THREE.Vector3();
  for (const t of terrains) {
    const pos = t.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(t.matrixWorld);
      const ix = Math.min(nx - 1, Math.max(0, Math.floor((v.x - box.min.x) / (box.max.x - box.min.x) * nx)));
      const iz = Math.min(nz - 1, Math.max(0, Math.floor((v.z - box.min.z) / (box.max.z - box.min.z) * nz)));
      const idx = iz * nx + ix;
      if (v.y > data[idx]) data[idx] = v.y;
    }
  }
  // Fill cells that got no terrain vertex by diffusion from their
  // neighbours. The 4D terrain mesh is coarse (~7m vertex spacing vs
  // 3m cells), so most cells on that tile would otherwise be holes
  // filled with the global minimum — and the character falls through
  // the floor. Diffusion is safe here: the terrain is smooth, so a
  // filled cell is close to the true surface.
  let changed = true;
  while (changed) {
    changed = false;
    for (let iz = 0; iz < nz; iz++) {
      for (let ix = 0; ix < nx; ix++) {
        const idx = iz * nx + ix;
        if (data[idx] !== -Infinity) continue;
        let sum = 0, n = 0;
        if (ix > 0 && data[idx - 1] !== -Infinity) { sum += data[idx - 1]; n++; }
        if (ix < nx - 1 && data[idx + 1] !== -Infinity) { sum += data[idx + 1]; n++; }
        if (iz > 0 && data[idx - nx] !== -Infinity) { sum += data[idx - nx]; n++; }
        if (iz < nz - 1 && data[idx + nx] !== -Infinity) { sum += data[idx + nx]; n++; }
        if (n > 0) { data[idx] = sum / n; changed = true; }
      }
    }
  }
  let gmin = Infinity;
  for (let i = 0; i < data.length; i++) if (data[i] !== -Infinity && data[i] < gmin) gmin = data[i];
  for (let i = 0; i < data.length; i++) if (data[i] === -Infinity) data[i] = gmin;
  heightGrid = { minX: box.min.x, minZ: box.min.z,
    sizeX: box.max.x - box.min.x, sizeZ: box.max.z - box.min.z, nx, nz, data };
}

export function terrainHeight(x, z) {
  if (surface) return surface.ground(x, z);
  if (!heightGrid) return 0;
  const g = heightGrid;
  const fx = THREE.MathUtils.clamp((x - g.minX) / g.sizeX * (g.nx - 1), 0, g.nx - 1.001);
  const fz = THREE.MathUtils.clamp((z - g.minZ) / g.sizeZ * (g.nz - 1), 0, g.nz - 1.001);
  const ix = Math.floor(fx), iz = Math.floor(fz);
  const tx = fx - ix, tz = fz - iz;
  const ix1 = Math.min(ix + 1, g.nx - 1), iz1 = Math.min(iz + 1, g.nz - 1);
  const h00 = g.data[iz * g.nx + ix], h10 = g.data[iz * g.nx + ix1];
  const h01 = g.data[iz1 * g.nx + ix], h11 = g.data[iz1 * g.nx + ix1];
  return (h00 * (1 - tx) + h10 * tx) * (1 - tz) + (h01 * (1 - tx) + h11 * tx) * tz;
}

// Raycast targets, prefiltered per query: raycasting ~500 meshes every
// frame used to be what made the demo stutter — the two road-network
// meshes have ~800k triangles between them and their bounding spheres
// cover the whole map, so every ray tested them all. Fix: (1) skip
// monster meshes (>50k tris — ground-level roads, the heightfield
// already covers them), (2) test only meshes whose XZ bounds contain
// the query point.
function buildRaycastTargets() {
  setRaycastTargets([]);
  const box = new THREE.Box3();
  for (const m of buildingMeshes) {
    const geo = m.geometry;
    const tris = (geo.index ? geo.index.count : geo.attributes.position.count) / 3;
    if (tris > 50000) continue;
    box.setFromObject(m);
    raycastTargets.push({ mesh: m,
      minX: box.min.x, maxX: box.max.x, minZ: box.min.z, maxZ: box.max.z });
  }
}

export function groundHeight(x, z, refY) {
  if (surface) return surface.walk(x, z, refY);
  let h = terrainHeight(x, z);
  // ?proc=1: podium stepping without raycasting the merged city
  // mesh (one 16k-tri mesh whose XZ bounds cover the whole map
  // would be raycast every frame). The AABB tops are the same
  // solids the visual boxes draw, so the analytic test matches:
  // highest box top at/below refY+2.5 containing the point.
  if (procBoxes) {
    for (let i = 0; i + 5 < procBoxes.length; i += 6) {
      const top = procBoxes[i + 4];
      if (top > refY + 2.5 || top <= h) continue;
      if (x < procBoxes[i] || x > procBoxes[i + 3]
          || z < procBoxes[i + 2] || z > procBoxes[i + 5]) continue;
      h = top;
    }
  }
  // Merged atlas: analytic AABB tops (merged cell meshes are too
  // big to raycast per frame; same test as procBoxes above).
  if (atlasBoxes) {
    for (let i = 0; i + 5 < atlasBoxes.length; i += 6) {
      const top = atlasBoxes[i + 4];
      if (top > refY + 2.5 || top <= h) continue;
      if (x < atlasBoxes[i] || x > atlasBoxes[i + 3]
          || z < atlasBoxes[i + 2] || z > atlasBoxes[i + 5]) continue;
      h = top;
    }
  }
  // highest building hit near/below the character: lets the character
  // step onto podiums, but not pop up onto footbridges overhead.
  downRay.set(new THREE.Vector3(x, refY + 50, z), new THREE.Vector3(0, -1, 0));
  downRay.far = refY + 60; // always reach below the ground (was a fixed
  // 60, which at spawn refY=50 stopped 40m above the floor)
  for (const t of raycastTargets) {
    if (x < t.minX || x > t.maxX || z < t.minZ || z > t.maxZ) continue;
    const hits = downRay.intersectObject(t.mesh, false);
    for (const hit of hits) {
      if (hit.point.y <= refY + 2.5) { h = Math.max(h, hit.point.y); break; }
    }
  }
  return h;
}

// ---------- roads + building collision (baked data, loaded async) ----------
// roads.json: 2m road-surface height grid rasterized from the government
// road-network mesh (INFRASTRUCTURE(TB)) — the terrain DTM is too coarse
// (~7m vertices in 4D) for smooth driving. buildings-collision.json: 2m
// footprint grid of building walls at ground level (a cell is blocked
// iff a wall passes through the ground band there). Both are baked in
// scene coords for this map (2-tile TST). If the loaded model doesn't
// match (a different .glb via ?model= or file picker), the data is
// ignored; if the fetch fails (files not deployed yet), same fallback —
// the page keeps working on terrain height with no collision.
let roadGrid = null;  // {cell, originX, originZ, nx, nz, cover, heights}
export let footGrid = null;  // {cell, originX, originZ, nx, nz, bits}
let roadDataRaw = null, footDataRaw = null, roadDataTried = false;
export let roadCollisionState = { status: 'pending', reason: 'not-loaded', mismatch: null, error: null };

function b64ToBytes(b64) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

function decodeRoadGrid(j) {
  const cover = b64ToBytes(j.coverage);
  const hb = b64ToBytes(j.heights);
  const heights = new Float32Array(j.nx * j.nz).fill(NaN);
  let k = 0;
  for (let i = 0; i < j.nx * j.nz; i++) {
    if (cover[i >> 3] & (1 << (i & 7))) {
      heights[i] = (hb[k * 2] | (hb[k * 2 + 1] << 8)) * j.heightScale;
      k++;
    }
  }
  return { cell: j.cell, originX: j.originX, originZ: j.originZ,
    nx: j.nx, nz: j.nz, cover, heights };
}

function decodeFootGrid(j) {
  return { cell: j.cell, originX: j.originX, originZ: j.originZ,
    nx: j.nx, nz: j.nz, bits: b64ToBytes(j.footprint) };
}

function tryActivateRoadData() {
  if (surface) { footGrid = tileFootGrid; roadCollisionState = { status: 'on', reason: 'tiles-ground', mismatch: null, error: null }; return; }
  if (!model || !roadDataRaw || !footDataRaw) {
    roadCollisionState = { status: 'pending', reason: 'waiting-for-model-or-data', mismatch: null, error: null };
    return;
  }
  // baked for one map: the model centre must match (2m tolerance)
  const mismatch = {
    dx: modelCenter.x - roadDataRaw.modelCenter.x,
    dz: modelCenter.z - roadDataRaw.modelCenter.z,
  };
  if (Math.abs(mismatch.dx) > 2 || Math.abs(mismatch.dz) > 2) {
    console.warn('road/footprint collision OFF: model centre mismatch',
      modelCenter.x, modelCenter.z, roadDataRaw.modelCenter);
    roadCollisionState = { status: 'off', reason: 'centre-mismatch', mismatch, error: null };
    roadGrid = null; footGrid = null;
    return;
  }
  if (!roadGrid) roadGrid = decodeRoadGrid(roadDataRaw);
  if (!footGrid) footGrid = decodeFootGrid(footDataRaw);
  roadCollisionState = { status: 'on', reason: 'active', mismatch, error: null };
  maybeBuildTrees();
  maybeBuildProps();
  maybeBuildGrounding();
}

// Street trees: build once road grid + AABB boxes are both active.
// Failure leaves the scene treeless, never blocks loading.
let treesBuilt = false;
function maybeBuildTrees() {
  if (!STREET_TREES || treesBuilt || !roadGrid || !camBoxes) return;
  treesBuilt = true;
  try {
    const built = buildStreetTrees(roadGrid, footGrid, camBoxes, terrainHeight);
    scene.add(built.group);
    console.log('street trees loaded:', JSON.stringify(built.stats));
  } catch (err) { console.warn('street trees failed, continuing without', err); }
}

let propsBuilt = false;
function maybeBuildProps() {
  if (!STREET_PROPS || propsBuilt || !roadGrid || !camBoxes) return;
  propsBuilt = true;
  try {
    const spawn = { x: SPAWN_RAW.x - modelCenter.x, z: SPAWN_RAW.z - modelCenter.z };
    const built = buildStreetProps(roadGrid, footGrid, camBoxes, terrainHeight, spawn);
    scene.add(built.group);
    console.log('street props loaded:', JSON.stringify(built.stats));
  } catch (err) { console.warn('street props failed, continuing without', err); }
}

let groundingBuilt = false;
function maybeBuildGrounding() {
  if (!GROUNDING || groundingBuilt || !roadGrid || !footGrid) return;
  groundingBuilt = true;
  try {
    const spawn = { x: SPAWN_RAW.x - modelCenter.x, z: SPAWN_RAW.z - modelCenter.z };
    const built = buildGrounding(roadGrid, footGrid, terrainHeight, spawn);
    scene.add(built.group);
    console.log('grounding loaded:', JSON.stringify(built.stats));
  } catch (err) { console.warn('grounding failed, continuing without', err); }
}

// JSON failure must not be silent: without roads/collision data the
// whole session walks through walls and the player never knows why
// (cold-start audit 2026-12-11, case f). Say so, retry a few times
// on our own (the dual-load path has no visible retry button to
// point at), and if it still fails reset roadDataTried so a later
// map reload refetches instead of remembering the failure forever.
// Cold start: collision JSON is static per build, so start the first
// download at module eval (parallel with the map GLB) instead of after
// onLoaded. Each warm promise is consumed once; retries fetch fresh.
const warmJson = {};
// Same timeout class as manifest.js/train.js: a stalled fetch must
// reject into the retry/toast path below, not hang Promise.all
// forever (silent no-collision is exactly what the note above
// forbids). 10s is generous for <100KB same-origin JSON; the timer
// clears only after json() settles so a stalled body also fails.
const FETCH_TIMEOUT_MS = 10000;
async function fetchJsonWarm(url) {
  const w = warmJson[url];
  if (w) { delete warmJson[url]; return w; }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS);
  try {
    const r = await fetch(url, { signal: ctrl.signal });
    if (!r.ok) throw new Error(url.slice(2) + ' ' + r.status);
    return await r.json();
  } finally {
    clearTimeout(timer);
  }
}
if (!TILES_WANTED) for (const u of ['./roads.json', './buildings-collision.json', './buildings-aabb.json']) {
  const pr = fetchJsonWarm(u);
  pr.catch(() => {}); // a failure surfaces when consumed, not as unhandled
  warmJson[u] = pr;
}
let roadDataAttempts = 0;
function loadRoadData() {
  if (surface || roadDataTried) { tryActivateRoadData(); return; }
  roadDataTried = true;
  roadDataAttempts++;
  Promise.all([
    fetchJsonWarm('./roads.json'),
    fetchJsonWarm('./buildings-collision.json'),
  ]).then(([rj, fj]) => {
    const recovered = roadDataAttempts > 1;
    roadDataAttempts = 0;
    roadDataRaw = rj; footDataRaw = fj;
    tryActivateRoadData();
    if (recovered && roadCollisionState.status === 'on') showToast('碰撞資料已恢復', 3000);
  }).catch((e) => {
    roadCollisionState = { status: 'off', reason: 'load-failed', mismatch: null, error: e && e.message ? e.message : String(e) };
    console.warn('road data not loaded, driving on terrain without collision:', e);
    if (roadDataAttempts < 3) {
      showToast('碰撞資料載入失敗，暫時可以穿牆，正在重試…', 4000);
      setTimeout(() => { roadDataTried = false; loadRoadData(); }, 3000);
    } else {
      roadDataAttempts = 0;
      roadDataTried = false; // a later map reload may refetch
      showToast('碰撞資料載入失敗，暫時無碰撞；重整頁面可再試', 6000);
    }
  });
}

// Road-surface height at (x, z), or null if off-road. Bilinear over the
// 2m grid; at road edges the available corners are averaged (weights
// renormalized) so the edge doesn't read as a cliff.
export function roadHeight(x, z) {
  if (surface) return null; // groundHeight already is the road surface
  if (!roadGrid) return null;
  const g = roadGrid;
  const fx = (x - g.originX) / g.cell - 0.5;
  const fz = (z - g.originZ) / g.cell - 0.5;
  const ix = Math.floor(fx), iz = Math.floor(fz);
  const tx = fx - ix, tz = fz - iz;
  const corners = [
    [ix, iz, (1 - tx) * (1 - tz)], [ix + 1, iz, tx * (1 - tz)],
    [ix, iz + 1, (1 - tx) * tz], [ix + 1, iz + 1, tx * tz],
  ];
  let sum = 0, wsum = 0;
  for (const [cx, cz, w] of corners) {
    if (cx < 0 || cx >= g.nx || cz < 0 || cz >= g.nz) continue;
    const h = g.heights[cz * g.nx + cx];
    if (Number.isNaN(h)) continue;
    sum += h * w; wsum += w;
  }
  return wsum > 0 ? sum / wsum : null;
}

// Building footprint collision: push a circle (pos.xz, radius) out of
// blocked 2m cells. Returns true if pushed. Sliding along walls comes
// free: the push is along the normal to the closest point.
export function collideFootprint(pos, radius) {
  if (surface) return surface.collide(pos, radius);
  let tileHit = false;
  if (tileBoxes) {
    for (let i = 0; i + 5 < tileBoxes.length; i += 6) {
      const x0 = tileBoxes[i], z0 = tileBoxes[i + 2];
      const x1 = tileBoxes[i + 3], z1 = tileBoxes[i + 5];
      if (pos.x < x0 - radius || pos.x > x1 + radius ||
          pos.z < z0 - radius || pos.z > z1 + radius) continue;
      const cx = Math.max(x0, Math.min(pos.x, x1));
      const cz = Math.max(z0, Math.min(pos.z, z1));
      const dx = pos.x - cx, dz = pos.z - cz;
      const d2 = dx * dx + dz * dz;
      if (d2 >= radius * radius) continue;
      if (d2 > 1e-9) {
        const d = Math.sqrt(d2);
        pos.x = cx + dx / d * radius;
        pos.z = cz + dz / d * radius;
      } else {
        const pl = pos.x - (x0 - radius), pr = (x1 + radius) - pos.x;
        const pn = pos.z - (z0 - radius), ps = (z1 + radius) - pos.z;
        const m = Math.min(pl, pr, pn, ps);
        if (m === pl) pos.x = x0 - radius;
        else if (m === pr) pos.x = x1 + radius;
        else if (m === pn) pos.z = z0 - radius;
        else pos.z = z1 + radius;
      }
      tileHit = true;
    }
  }
  if (!footGrid) return tileHit;
  const g = footGrid, c = g.cell;
  let hit = false;
  for (let iter = 0; iter < 3; iter++) {
    let pushed = false;
    const ix0 = Math.floor((pos.x - radius - g.originX) / c);
    const ix1 = Math.floor((pos.x + radius - g.originX) / c);
    const iz0 = Math.floor((pos.z - radius - g.originZ) / c);
    const iz1 = Math.floor((pos.z + radius - g.originZ) / c);
    for (let iz = iz0; iz <= iz1; iz++) {
      if (iz < 0 || iz >= g.nz) continue;
      for (let ix = ix0; ix <= ix1; ix++) {
        if (ix < 0 || ix >= g.nx) continue;
        const idx = iz * g.nx + ix;
        if (!(g.bits[idx >> 3] & (1 << (idx & 7)))) continue;
        const x0 = g.originX + ix * c, x1 = x0 + c;
        const z0 = g.originZ + iz * c, z1 = z0 + c;
        const cx = Math.max(x0, Math.min(pos.x, x1));
        const cz = Math.max(z0, Math.min(pos.z, z1));
        const dx = pos.x - cx, dz = pos.z - cz;
        const d2 = dx * dx + dz * dz;
        if (d2 >= radius * radius) continue;
        if (d2 > 1e-9) {
          const d = Math.sqrt(d2);
          pos.x = cx + dx / d * radius;
          pos.z = cz + dz / d * radius;
        } else {
          // centre inside the cell: push out the nearest face
          const pl = pos.x - (x0 - radius), pr = (x1 + radius) - pos.x;
          const pn = pos.z - (z0 - radius), ps = (z1 + radius) - pos.z;
          const m = Math.min(pl, pr, pn, ps);
          if (m === pl) pos.x = x0 - radius;
          else if (m === pr) pos.x = x1 + radius;
          else if (m === pn) pos.z = z0 - radius;
          else pos.z = z1 + radius;
        }
        hit = true; pushed = true;
      }
    }
    if (!pushed) break;
  }
  return hit || tileHit;
}

// Car collision: two circles at the axles (the car is 4.5m long, one
// circle can't cover it). A push stops the car dead (v1: no bounce).
export function collideCar() {
  if (!footGrid || !car) return;
  const s = Math.sin(car.yaw), c = Math.cos(car.yaw);
  let hit = false;
  for (let iter = 0; iter < 2; iter++) {
    let pushed = false;
    for (const az of [1.45, -1.45]) {
      const ax = car.pos.x + az * s, azw = car.pos.z + az * c;
      const p = { x: ax, z: azw };
      if (collideFootprint(p, 1.25)) {
        car.pos.x += p.x - ax;
        car.pos.z += p.z - azw;
        hit = true; pushed = true;
      }
    }
    if (!pushed) break;
  }
  if (hit) car.speed = 0;
}

// ---------- camera collision (buildings-aabb.json) ----------
// The demo had no camera collision: the camera clipped through
// buildings and walls, and the low driving camera made it worse.
// This pulls the camera back along its sight line so it stops just
// before the nearest building, and clamps it above the terrain.
//
// Data: buildings-aabb.json — the 460 audit bboxes (problems-v2.json),
// raw glb coordinates, 2 decimals. Same frame as the audit, verified
// against the footprint grid: 448/460 buildings overlap blocked cells
// under scene = raw - modelCenter (the 12 exceptions are hillside
// buildings above the grid's ground band + 2 podium towers, all
// explained — see patch.md). At activation the boxes are transformed
// once into scene coords (x/z minus modelCenter, y plus
// model.position.y, the frameModel shift).
//
// Activation mirrors the road data: the model centre must match the
// baked values within 2m, else the system silently disables itself
// (different .glb via ?model=, or the JSON not deployed yet) and the
// cameras behave exactly as they do today. The fetch is deliberately
// separate from loadRoadData's Promise.all — a missing
// buildings-aabb.json must not break roads or footprint collision.
//
// Performance: 460 slab tests per frame is ~10k flops — negligible
// next to the render loop. No caching: the camera lerps every frame
// while driving/riding, so a "did the camera move" check would almost
// never skip, and stale-state bugs aren't worth saving microseconds.
//
// Scope: walk camera, driving chase cam, bike chase cam. NOT the room
// camera (indoor, already clamped).
export let camBoxes = null;      // Float32Array, scene coords, 6 numbers per box
let camBoxesRaw = null;   // parsed JSON (raw coords) until activated
let camBoxesTried = false;
export let camCollisionState = { status: 'pending', reason: 'not-loaded', mismatch: null, error: null };

const CAM_MARGIN = 0.3;   // stop this far before a wall (m)
const CAM_MIN_DIST = 1.0; // never closer than this to the target point (m)

function tryActivateCamBoxes() {
  if (surface) { camCollisionState = { status: 'on', reason: 'tiles-ground', mismatch: null, error: null }; return; }
  if (!model || !camBoxesRaw) {
    camCollisionState = { status: 'pending', reason: 'waiting-for-model-or-data', mismatch: null, error: null };
    return;
  }
  // baked for one map: centre must match (2m tolerance, same as roads)
  // — plus the Y shift, which also catches a ?model= reload
  const mismatch = {
    dx: modelCenter.x - camBoxesRaw.modelCenter.x,
    dz: modelCenter.z - camBoxesRaw.modelCenter.z,
    dy: model.position.y + camBoxesRaw.modelMinY,
  };
  if (Math.abs(mismatch.dx) > 2 || Math.abs(mismatch.dz) > 2 || Math.abs(mismatch.dy) > 2) {
    console.warn('camera collision OFF: model centre/Y mismatch',
      modelCenter.x, modelCenter.z, model.position.y, camBoxesRaw.modelCenter, camBoxesRaw.modelMinY);
    camCollisionState = { status: 'off', reason: 'centre-or-y-mismatch', mismatch, error: null };
    camBoxes = null;
    return;
  }
  // transform once, raw -> scene: x/z minus the centre, y plus the
  // frameModel shift (model.position.y = -box.min.y)
  const raw = camBoxesRaw.boxes;
  const out = new Float32Array(raw.length * 6);
  for (let i = 0; i < raw.length; i++) {
    const b = raw[i], o = i * 6;
    out[o] = b[0] - modelCenter.x;
    out[o + 1] = b[1] + model.position.y;
    out[o + 2] = b[2] - modelCenter.z;
    out[o + 3] = b[3] - modelCenter.x;
    out[o + 4] = b[4] + model.position.y;
    out[o + 5] = b[5] - modelCenter.z;
  }
  camBoxes = out;
  maybeBuildTrees();
  maybeBuildProps();
  maybeBuildGrounding();
  camCollisionState = { status: 'on', reason: 'active', mismatch, error: null };
}

// Same audible-failure treatment as loadRoadData (audit case g):
// a silent AABB failure leaves the camera clipping through walls
// with no hint anything is wrong.
let camBoxesAttempts = 0;
function loadCamAABBs() {
  if (surface || camBoxesTried) { tryActivateCamBoxes(); return; }
  camBoxesTried = true;
  camBoxesAttempts++;
  fetchJsonWarm('./buildings-aabb.json')
    .then((j) => {
      const recovered = camBoxesAttempts > 1;
      camBoxesAttempts = 0;
      camBoxesRaw = j; tryActivateCamBoxes();
      if (recovered && camCollisionState.status === 'on') showToast('鏡頭碰撞資料已恢復', 3000);
    })
    .catch((e) => {
      camCollisionState = { status: 'off', reason: 'load-failed', mismatch: null, error: e && e.message ? e.message : String(e) };
      console.warn('camera collision data not loaded, cameras unclamped:', e);
      if (camBoxesAttempts < 3) {
        showToast('鏡頭碰撞資料載入失敗，正在重試…', 4000);
        setTimeout(() => { camBoxesTried = false; loadCamAABBs(); }, 3000);
      } else {
        camBoxesAttempts = 0;
        camBoxesTried = false; // a later map reload may refetch
        showToast('鏡頭碰撞資料載入失敗，鏡頭暫時可能穿牆；重整頁面可再試', 6000);
      }
    });
}

// -- pure math (also exercised by test-camera.mjs; keep in sync) --
// Slab test: earliest t in [0,1] where the segment o + t*d enters the
// box at boxes[i..i+5] ([minX,minY,minZ,maxX,maxY,maxZ]), or Infinity
// if it never enters. A segment starting inside the box returns 0 —
// callers must ignore t <= 0 (the camera target is inside a building;
// there is no "before the wall" to pull back to).
function segmentBoxT(ox, oy, oz, dx, dy, dz, boxes, i) {
  let tmin = 0, tmax = 1;
  // X slab
  if (dx === 0) {
    if (ox < boxes[i] || ox > boxes[i + 3]) return Infinity;
  } else {
    let t1 = (boxes[i] - ox) / dx, t2 = (boxes[i + 3] - ox) / dx;
    if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
    if (t1 > tmin) tmin = t1;
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return Infinity;
  }
  // Y slab
  if (dy === 0) {
    if (oy < boxes[i + 1] || oy > boxes[i + 4]) return Infinity;
  } else {
    let t1 = (boxes[i + 1] - oy) / dy, t2 = (boxes[i + 4] - oy) / dy;
    if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
    if (t1 > tmin) tmin = t1;
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return Infinity;
  }
  // Z slab
  if (dz === 0) {
    if (oz < boxes[i + 2] || oz > boxes[i + 5]) return Infinity;
  } else {
    let t1 = (boxes[i + 2] - oz) / dz, t2 = (boxes[i + 5] - oz) / dz;
    if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
    if (t1 > tmin) tmin = t1;
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return Infinity;
  }
  return tmin;
}
// -- end pure math --

// Pull `desired` back toward `target` so the camera stops just before
// the nearest building on its sight line, and clamp it above the
// terrain. Mutates `desired` in place; no-op when the data isn't
// active (fetch failed / wrong model), leaving the cameras exactly as
// they are today.
export function clampCameraToBuildings(target, desired) {
  if (surface) { surface.clampCamera(target, desired); return; }
  if (!camBoxes) return;
  // (1) ground clamp first: never under the terrain. refY is the
  // target height (the player's head), so rooftops above the player
  // don't count as floor — the AABB test below handles buildings.
  const gy = groundHeight(desired.x, desired.z, target.y);
  if (desired.y < gy + 0.5) desired.y = gy + 0.5;
  // (2) building AABBs: nearest box the sight line enters
  const dx = desired.x - target.x;
  const dy = desired.y - target.y;
  const dz = desired.z - target.z;
  const len = Math.hypot(dx, dy, dz);
  if (len < 1e-6) return;
  let best = Infinity;
  for (let i = 0; i < camBoxes.length; i += 6) {
    const t = segmentBoxT(target.x, target.y, target.z, dx, dy, dz, camBoxes, i);
    if (t > 0 && t < best) best = t;
  }
  if (best === Infinity) return;
  // stop CAM_MARGIN before the wall, but never closer than
  // CAM_MIN_DIST to the target (backed-into-a-corner case: the wall is
  // nearer than 1m, so the camera may still touch it — unavoidable
  // without moving the target itself)
  const stop = Math.max(CAM_MIN_DIST, best * len - CAM_MARGIN);
  if (stop >= len) return;
  const s = stop / len;
  desired.x = target.x + dx * s;
  desired.y = target.y + dy * s;
  desired.z = target.z + dz * s;
}

// ---------- player 3D collision (building AABBs) ----------
// Walking uses the footprint grid; flying had no building collision at
// all, so the player could pass through towers. This resolves the
// player (a vertical capsule approximated by feet point + radius +
// height) against the same 460 scene AABBs the camera uses. Scope:
// flying, plus walking on a building surface (roof/podium), where the
// ground-level footprint grid would wrongly push the player off.
// Landing stays with groundHeight's mesh raycast (actual roof shape);
// the AABB only blocks sideways penetration. A box whose top the
// player was already at/above at frame start never pushes — the
// player is landing on it, not entering it.
//
// Tunneling: max fly speed 60 m/s * dt cap 0.05 = 3m per frame, and
// the thinnest AABB is 1.2m, so a single point test can jump through.
// The move is substepped at <=0.25m and pushed out per substep, which
// also gives wall sliding. 460 boxes * ~13 substeps of cheap XZ
// rejects is negligible next to the render loop.
//
// -- pure math (also exercised by test-player-aabb.mjs; keep in sync) --
const PLAYER_RADIUS = 0.4;
const PLAYER_HEIGHT = 1.7;
const PLAYER_STEP = 0.25;
// Resolve pos (mutated) against boxes, walking from prev to pos in
// substeps. prev/pos are {x,y,z} (feet). Returns true if any push-out
// happened. Boxes: Float32Array, 6 numbers each, scene coords.
export function resolvePlayerAABB(prev, pos, boxes) {
  if (surface) return surface.resolve(prev, pos);
  if (!boxes) return false;
  const dx = pos.x - prev.x, dy = pos.y - prev.y, dz = pos.z - prev.z;
  const dist = Math.hypot(dx, dy, dz);
  const steps = Math.max(1, Math.ceil(dist / PLAYER_STEP));
  const sx = dx / steps, sy = dy / steps, sz = dz / steps;
  let cx = prev.x, cy = prev.y, cz = prev.z;
  let hit = false;
  for (let s = 0; s < steps; s++) {
    cx += sx; cy += sy; cz += sz;
    for (let iter = 0; iter < 3; iter++) {
      let pushed = false;
      for (let i = 0; i < boxes.length; i += 6) {
        const minX = boxes[i] - PLAYER_RADIUS, maxX = boxes[i + 3] + PLAYER_RADIUS;
        const minZ = boxes[i + 2] - PLAYER_RADIUS, maxZ = boxes[i + 5] + PLAYER_RADIUS;
        if (cx <= minX || cx >= maxX || cz <= minZ || cz >= maxZ) continue;
        const bottom = boxes[i + 1], top = boxes[i + 4];
        if (cy >= top - 0.02) continue; // at/above the roof: landing, not entering
        if (cy + PLAYER_HEIGHT <= bottom) continue; // passes underneath (podium towers)
        if (prev.y >= top - 0.02) continue; // came from above this frame: groundHeight lands it
        const pl = cx - minX, pr = maxX - cx, pn = cz - minZ, ps = maxZ - cz;
        const m = Math.min(pl, pr, pn, ps);
        if (m === pl) cx = minX;
        else if (m === pr) cx = maxX;
        else if (m === pn) cz = minZ;
        else cz = maxZ;
        hit = true; pushed = true;
      }
      if (!pushed) break;
    }
  }
  pos.x = cx; pos.y = cy; pos.z = cz;
  return hit;
}
// -- end pure math --

// ---------- map boundary: fog-of-war walls + playable bounds ----------
export let bounds = null; // {minX, maxX, minZ, maxZ}, from the terrain heightfield
let fogWalls = [];
let fogWallMat = null;

function buildFogWalls() {
  for (const w of fogWalls) scene.remove(w);
  disposeGroup(fogWalls); // shared mist material/texture deduped
  fogWalls = [];
  fogWallMat = null; // recreated below; never tint a disposed mat
  if (!heightGrid) return;
  const g = heightGrid;
  const margin = 15;
  bounds = {
    minX: g.minX + margin, maxX: g.minX + g.sizeX - margin,
    minZ: g.minZ + margin, maxZ: g.minZ + g.sizeZ - margin
  };
  // mist texture: L2 (2026-12-10) waist band — densest at mid-height
  // (the ridge waist), lighter at the base so the near sea shows through
  // and the far sea breaks off, fading to clear at the top.
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const ctx = c.getContext('2d');
  const grad = ctx.createLinearGradient(0, 256, 0, 0);
  grad.addColorStop(0, 'rgba(200, 215, 230, 0.08)');
  grad.addColorStop(0.35, 'rgba(200, 215, 230, 0.18)');
  grad.addColorStop(0.7, 'rgba(200, 215, 230, 0.05)');
  grad.addColorStop(1, 'rgba(200, 215, 230, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);
  // Feather the left/right edges: hard plane edges read as vertical
  // colour bands cutting the sky (visual audit 2026-12-12, V2).
  ctx.globalCompositeOperation = 'destination-in';
  const hgrad = ctx.createLinearGradient(0, 0, 256, 0);
  hgrad.addColorStop(0, 'rgba(0,0,0,0)');
  hgrad.addColorStop(0.18, 'rgba(0,0,0,1)');
  hgrad.addColorStop(0.82, 'rgba(0,0,0,1)');
  hgrad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = hgrad;
  ctx.fillRect(0, 0, 256, 256);
  ctx.globalCompositeOperation = 'source-over';
  for (let i = 0; i < 400; i++) {
    ctx.fillStyle = 'rgba(255,255,255,' + (0.02 + Math.random() * 0.04) + ')';
    ctx.fillRect(Math.random() * 256, Math.random() * 256,
      20 + Math.random() * 60, 4 + Math.random() * 10);
  }
  const tex = new THREE.CanvasTexture(c);
  const mat = new THREE.MeshBasicMaterial({
    map: tex, transparent: true, side: THREE.DoubleSide,
    depthWrite: false, fog: false
  });
  fogWallMat = mat;
  const wallH = 160; // taller than the tallest tower (~132m)
  const mkWall = (w, x, z, ry) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, wallH), mat);
    m.position.set(x, wallH / 2, z);
    m.rotation.y = ry;
    m.renderOrder = 10;
    scene.add(m);
    fogWalls.push(m);
  };
  const cx = (bounds.minX + bounds.maxX) / 2, cz = (bounds.minZ + bounds.maxZ) / 2;
  const sx = bounds.maxX - bounds.minX, sz = bounds.maxZ - bounds.minZ;
  mkWall(sx, cx, bounds.minZ, 0);
  // south wall: two segments with a 60m channel for the Star Ferry
  // (it sails out through the gap; the player is still blocked by
  // clampToBounds — the walls are visual only)
  const ferryX = 270, channel = 60;
  const gapL = ferryX - channel / 2, gapR = ferryX + channel / 2;
  mkWall(gapL - bounds.minX, (bounds.minX + gapL) / 2, bounds.maxZ, 0);
  mkWall(bounds.maxX - gapR, (gapR + bounds.maxX) / 2, bounds.maxZ, 0);
  mkWall(sz, bounds.minX, cz, Math.PI / 2);
  mkWall(sz, bounds.maxX, cz, Math.PI / 2);
  buildDistantBands();
}


// Distant silhouette bands (2026-12-16): north/east/west had no
// distant layer — real buildings truncated at the map edge behind
// fog walls (subtraction ticket 2 cost). Two flat layers per side,
// same two-step grade as the south ridges (near deeper, far paler):
// a mid city-silhouette row just outside the bounds, and a far
// ridge strip behind it. One merged mesh, vertex colours, material
// tinted day/night via silhouetteMats. South (harbour + ridges)
// untouched. ?distant=0 skips (rollback / A-B).
let distantBands = null;
let distantBandMat = null;
function buildDistantBands() {
  if (distantBands) {
    scene.remove(distantBands);
    // Unregister before disposing: applyLighting tints silhouetteMats
    // and the registry must not grow (or point at a disposed mat).
    const i = silhouetteMats.indexOf(distantBandMat);
    if (i >= 0) silhouetteMats.splice(i, 1);
    disposeGroup(distantBands);
    distantBands = null; distantBandMat = null;
  }
  if (!bounds || params.get('distant') === '0') return;
  const P = [], C = [];
  const near = [0.48, 0.55, 0.63], far = [0.78, 0.84, 0.90];
  // deterministic hash -> [0,1): same skyline every load
  const h = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
  const quad = (ax, az, bx, bz, top, col) => {
    P.push(ax, -5, az, bx, -5, bz, bx, top, bz, ax, -5, az, bx, top, bz, ax, top, az);
    for (let i = 0; i < 6; i++) C.push(col[0], col[1], col[2]);
  };
  // side: axis start/end along the edge, fixed coord + outward sign
  const sides = [
    { horiz: true,  fixed: bounds.minZ, out: -1, a: bounds.minX - 500, b: bounds.maxX + 500 }, // north
    { horiz: false, fixed: bounds.maxX, out: 1,  a: bounds.minZ - 300, b: bounds.maxZ + 100 }, // east
    { horiz: false, fixed: bounds.minX, out: -1, a: bounds.minZ - 300, b: bounds.maxZ + 100 }, // west
  ];
  sides.forEach((sd, si) => {
    const pt = (along, dist) => sd.horiz
      ? [along, sd.fixed + sd.out * dist]
      : [sd.fixed + sd.out * dist, along];
    // mid layer: city silhouette blocks, varied width/height/depth
    let x = sd.a, i = 0;
    while (x < sd.b) {
      const w = 45 + h(si * 1000 + i) * 70;
      const top = 35 + h(si * 1000 + i + 0.5) * 85;
      const dist = 190 + h(si * 1000 + i + 0.25) * 90;
      const [ax, az] = pt(x, dist), [bx, bz] = pt(x + w, dist);
      quad(ax, az, bx, bz, top, near);
      x += w + 4 + h(si * 1000 + i + 0.75) * 14; i++;
    }
    // far layer: continuous ridge strip, smooth-ish peaks
    const step = 160; let prev = null;
    for (let x2 = sd.a - 300, j = 0; x2 <= sd.b + 300; x2 += step, j++) {
      const top = 110 + (h(si * 2000 + j) * 0.6 + h(si * 2000 + j + 1) * 0.4) * 130;
      const cur = { x: x2, top };
      if (prev) {
        const [ax, az] = pt(prev.x, 620), [bx, bz] = pt(cur.x, 620);
        P.push(ax, -5, az, bx, -5, bz, bx, cur.top, bz,
               ax, -5, az, bx, cur.top, bz, ax, prev.top, az);
        for (let k = 0; k < 6; k++) C.push(far[0], far[1], far[2]);
      }
      prev = cur;
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
  const mat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, fog: true });
  silhouetteMats.push(mat); // day/night tint with the south ridges
  distantBandMat = mat;
  distantBands = new THREE.Mesh(g, mat);
  distantBands.name = 'distant-bands-new';
  scene.add(distantBands);
  applyLighting(lastDayness);
}

export function clampToBounds() {
  if (!bounds) return;
  let hit = false;
  if (charPos.x < bounds.minX) { charPos.x = bounds.minX; hit = true; }
  if (charPos.x > bounds.maxX) { charPos.x = bounds.maxX; hit = true; }
  if (charPos.z < bounds.minZ) { charPos.z = bounds.minZ; hit = true; }
  if (charPos.z > bounds.maxZ) { charPos.z = bounds.maxZ; hit = true; }
  if (hit) showBoundaryToast();
}


// day / night lighting: one lerpable preset pair (textures are daytime
// photos, so night is a dimmed mood, not true night photography).
// dayness 1 = full day, 0 = full night; dusk/dawn sit in between.
const DAY_PRESET = {
  bg: new THREE.Color(0x9fb4c6), fog: new THREE.Color(0x9fb4c6),
  hemiSky: new THREE.Color(0xbfd9ff), hemiGround: new THREE.Color(0x8a7a5a),
  hemi: 0.9, sunColor: new THREE.Color(0xfff2dd), sun: 2.0,
  fogWall: new THREE.Color(0xffffff), exposure: 1.0,
  // 1.3 -> 1.1 (2026-12-25 near-ground pass): with the paving detail
  // layer the ground no longer needs to read as flat bright pavement.
  terrain: 1.1, silhouette: new THREE.Color(0x93a9bd),
  deck: new THREE.Color(0x9a9a9a),
  // environmentIntensity 1.0 -> 1.4 (2026-12-10 visual fix): the spawn
  // view looks into the shade, so most facades get ~0 direct sun and
  // are lit almost entirely by the RoomEnvironment IBL; at 1.0 they
  // read near-black (mean 69, 53% dark). 1.4 lifts them to mean 80
  // with the ground held flat by the terrain 1.9 -> 1.3 rebalance
  // below. Per-material envMapIntensity does NOT move these pixels
  // (verified: 0 / 1.6 / 2.0 all identical), so the scene-level
  // intensity is the working lever. 2.0 blows the ground out (66%
  // near-white), so 1.4 is the measured sweet spot, not a guess.
  envI: 1.4,
};
// Day washout fix (2026-12-25): with env 1.4 + hemi 0.9 + sun 2.0 on a
// 1.3x terrain, the ground sits on the ACES shoulder: switching off any
// ONE light moved spawn-ground mean only 209 -> 204..207 (sandbox A/B,
// pure canvas, no HUD), i.e. the stack is saturated, not one bad light.
// Cut the fill (env/hemi; terrain multiplier is left to PR #334), keep the sun slightly
// up so lit vs shaded faces separate. Rollback: ?light=legacy.
if (new URLSearchParams(location.search).get('light') !== 'legacy') {
  Object.assign(DAY_PRESET, { envI: 0.8, hemi: 0.4, sun: 2.2 });
}
const NIGHT_PRESET = {
  bg: new THREE.Color(0x0a0e1a), fog: new THREE.Color(0x0a0e1a),
  hemiSky: new THREE.Color(0x334466), hemiGround: new THREE.Color(0x2a2620),
  hemi: 0.45, sunColor: new THREE.Color(0x9db8ff), sun: 0.5,
  fogWall: new THREE.Color(0x1c2836), exposure: 1.15,
  // night ground (audit 2026-12-12): env 1.0 + fixed terrain 1.3x
  // left ground/deck/sea daylight-bright under a night sky. Env
  // drops to 0.45 and the terrain multiplier to 0.5; hemi/moon/
  // lamps/exposure keep the street readable, not black.
  terrain: 0.5, silhouette: new THREE.Color(0x46587a),
  deck: new THREE.Color(0x3d434c),
  envI: 0.45,
};
// night is no longer near-black (test 11② / uyu 2026-11-23): hemi
// 0.15 -> 0.45, moonlight 0.25 -> 0.5, exposure 1.0 -> 1.15, plus the
// plaza street lamps below. There is still no separate ambient light
// object: hemi is the ambient.
export function applyLighting(dayness) {
  lastDayness = dayness;
  const n = 1 - dayness; // night factor
  setNightModeState(dayness < 0.5);
  scene.background.lerpColors(DAY_PRESET.bg, NIGHT_PRESET.bg, n);
  if (scene.fog) scene.fog.color.lerpColors(DAY_PRESET.fog, NIGHT_PRESET.fog, n);
  hemi.intensity = DAY_PRESET.hemi + (NIGHT_PRESET.hemi - DAY_PRESET.hemi) * n;
  hemi.color.lerpColors(DAY_PRESET.hemiSky, NIGHT_PRESET.hemiSky, n);
  hemi.groundColor.lerpColors(DAY_PRESET.hemiGround, NIGHT_PRESET.hemiGround, n);
  sun.intensity = DAY_PRESET.sun + (NIGHT_PRESET.sun - DAY_PRESET.sun) * n;
  sun.color.lerpColors(DAY_PRESET.sunColor, NIGHT_PRESET.sunColor, n);
  if (fogWallMat) fogWallMat.color.lerpColors(DAY_PRESET.fogWall, NIGHT_PRESET.fogWall, n);
  renderer.toneMappingExposure = DAY_PRESET.exposure + (NIGHT_PRESET.exposure - DAY_PRESET.exposure) * n;
  scene.environmentIntensity = DAY_PRESET.envI + (NIGHT_PRESET.envI - DAY_PRESET.envI) * n;
  // terrain / pier deck / L1 silhouette follow the sun (night ground)
  const tb = DAY_PRESET.terrain + (NIGHT_PRESET.terrain - DAY_PRESET.terrain) * n;
  // slight cold shift at night (Muse direction: 冷色溫, floor not black)
  for (const mt of terrainMats) mt.color.setRGB(tb * (1 - 0.08 * n), tb * (1 - 0.03 * n), tb * (1 + 0.08 * n));
  if (pierDeck) pierDeck.mesh.material.color.lerpColors(DAY_PRESET.deck, NIGHT_PRESET.deck, n);
  for (const mt of silhouetteMats) mt.color.lerpColors(DAY_PRESET.silhouette, NIGHT_PRESET.silhouette, n);
  // plaza street lamps: on at night, off by day
  for (const l of lampLights) l.intensity = n > 0.5 ? 30 : 0;
  for (const h of lampHeads) h.material = n > 0.5 ? lampHeadLitMat : lampHeadDimMat;
  // ?proc=1 night windows: emissive tiles fade in with darkness.
  for (const mt of procMats) mt.emissiveIntensity = n * 1.15;
  for (const f of lightHooks) f(dayness, { hemi, sun });
}

export function relight() { applyLighting(lastDayness); } // new lamps or materials: same light again

// Manual toggle: switches off auto lighting (the user asked for this
// state explicitly); the auto toggle in settings turns it back on.
export function setNightMode(on, manual = true) {
  if (manual) setLightingAuto(false);
  applyLighting(on ? 0 : 1);
}

// solar elevation from the API's sunrise/sunset: sine curve between
// them, peaking at maxElev (from declination). Azimuth: 90° (E) at
// sunrise -> 180° (S) at noon -> 270° (W) at sunset.
function solarState(now) {
  if (!sunTimes) return null;
  const { sunrise, sunset, maxElevDeg } = sunTimes;
  if (now <= sunrise || now >= sunset) return { elevDeg: -6, azDeg: 270, dayness: 0 };
  const f = (now - sunrise) / (sunset - sunrise); // 0..1 across the day
  const elevDeg = Math.sin(Math.PI * f) * maxElevDeg;
  const azDeg = 90 + 180 * f;
  // dayness: full day above 15°, full night below -3° (civil dusk)
  const dayness = THREE.MathUtils.clamp((elevDeg + 3) / 18, 0, 1);
  return { elevDeg, azDeg, dayness };
}

export function applySolarLighting() {
  if (!lightingAuto || !sunTimes) return;
  const s = solarState(new Date());
  if (!s) return;
  const el = THREE.MathUtils.degToRad(s.elevDeg);
  const az = THREE.MathUtils.degToRad(s.azDeg);
  if (s.elevDeg > 0) {
    // sun above the horizon: direction from elevation + azimuth
    // (azimuth from north clockwise; scene +X = east, -Z = north)
    sunDir.set(Math.cos(el) * Math.sin(az), Math.sin(el), -Math.cos(el) * Math.cos(az)).normalize();
  } else {
    // moon: fixed high south-east so night shadows still read
    sunDir.set(0.5, 0.85, 0.35).normalize();
  }
  applyLighting(s.dayness);
  // low sun warms up (dawn/dusk)
  if (s.elevDeg > 0 && s.elevDeg < 10) sun.color.lerp(new THREE.Color(0xffb36b), (1 - s.elevDeg / 10) * 0.6);
}

function fetchSunTimes() {
  // Timeout + !ok (via helper): a stalled sunrise API must reach
  // the catch below and say so, not leave the sun-times line and
  // auto lighting pending forever.
  fetchJsonWithTimeout(SUN_API_URL).then((j) => {
    if (j.status !== 'OK' || !j.results) throw new Error('sun api ' + j.status);
    const sunrise = new Date(j.results.sunrise);
    const sunset = new Date(j.results.sunset);
    // max solar elevation today: 90 - |lat - declination|;
    // declination ≈ -23.44 * cos(2π (N+10) / 365), N = day of year
    const now = new Date();
    const start = new Date(now.getFullYear(), 0, 0);
    const N = Math.floor((now - start) / 86400000);
    const decl = -23.44 * Math.cos(2 * Math.PI * (N + 10) / 365);
    const maxElevDeg = 90 - Math.abs(SUN_LAT - decl);
    setSunTimes({ sunrise, sunset, maxElevDeg });
    const fmt = (d) => String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
    const el = document.getElementById('sun-times');
    if (el) el.textContent = '今日日出 ' + fmt(sunrise) + ' · 日落 ' + fmt(sunset) + '（尖沙咀）';
    applySolarLighting();
  }).catch((e) => {
    console.warn('SunriseSunset 讀不到，沿用預設日間光照', e);
    const el = document.getElementById('sun-times');
    if (el) el.textContent = '日出日落讀取失敗，沿用預設光照';
  });
}
fetchSunTimes();
// re-apply every 5 min so a long session crosses sunset/sunrise
setInterval(() => { if (lightingAuto) applySolarLighting(); }, 5 * 60 * 1000);

let hudAutoCollapsed = false; // mobile info HUD auto-collapses after first load (frameModel)

// PERF-05: release GPU resources of a replaced model (quality switches
// reload the map; scene.remove alone leaks geometries/textures).
// Shared implementation lives in dispose.js so the leaf create*
// systems (vehicles/room/world/props) dispose their rebuilds the
// same way without importing engine (circular). disposeGroup also
// covers InstancedMesh buffers, skeletons and shader uniforms.
const disposeModel = disposeGroup;

function onLoaded(gltf, name) {
  markMilestone('model'); // GLB downloaded + parsed (cold-start record)
  setStatus('解析建築…');
  if (model) { scene.remove(model); disposeModel(model); }
  // DUAL-LOAD: a reload must also drop the atlas half.
  if (atlasModel) { if (atlasDisplay) { scene.remove(atlasDisplay); disposeModel(atlasDisplay); } if (atlasDisplay !== atlasModel) disposeModel(atlasModel); atlasDisplay = null; atlasModel = null; atlasLoaded = false; atlasBoxes = null; chunkStats = null; }
  if (procGroup) { scene.remove(procGroup); disposeModel(procGroup); procGroup = null; procBoxes = null; procMats = []; }
  setModel(gltf.scene);
  model.userData.name = name;
  if (window.__pg) window.__pg.loadedGlb = name; // debug hook only (?debug=1)
  model.traverse((o) => {
    if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; }
  });
  applyMapAnisotropy(model);
  // Mobile: no mipmaps. Mipmaps cost +33% GPU texture memory and iOS
  // kills the tab; on a phone screen the shimmer is barely visible.
  if (isMobile) {
    const seen = new Set();
    model.traverse((o) => {
      if (!o.isMesh) return;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) {
        if (!m) continue;
        for (const key of Object.keys(m)) {
          const v = m[key];
          if (v && v.isTexture && !seen.has(v)) {
            seen.add(v);
            v.minFilter = THREE.LinearFilter;
            v.generateMipmaps = false;
            v.needsUpdate = true;
          }
        }
      }
    });
  }
  scene.add(model);
  recenterDone = false;
  frameModel();
  setStatus('準備場景…'); // frameModel already said 載入完成; not yet
  if (surface) { // ten tiles stand in for everything this file draws
    model.visible = false; buildingMeshes = []; setRaycastTargets([]);
    applyLighting(lastDayness);
  } else {
    mergePatchGrey();
    applyBlankFacades(model, (o) => o.material.name === 'PatchGrey'); // 白模修復
    buildGround();
    buildRaycastTargets();
    buildFogWalls();
  }
  createFerry();
  spawnCharacter(isMobile); // phones enter flying (see spawnCharacter)
  markFunnel('spawn');
  createBench();
  createLamps();
  createCar();
  createBike();
  createStall();
  createRoom();
  createBed();
  mergeBoxProps();
  createPet();
  if (!surface) createPierDeck(); // the tiles carry the real waterfront
  // Cold start: street signs (canvas text, ~490ms of the ~1.2s sync
  // onLoaded block in the sandbox trace) are decoration, not needed
  // to move. Build them right after the first controllable frame.
  // createPlaceProps disposes any previous group and reads the current
  // model, so a reload in between is safe; gen guard skips stale runs.
  { const propsGen = loadGeneration;
    const runProps = () => { if (propsGen === loadGeneration) createPlaceProps(); };
    if (new URLSearchParams(location.search).get('nodefer') === '1') runProps();
    else requestAnimationFrame(() => requestAnimationFrame(runProps)); }
  // road + collision data is baked for this map: reset on every load
  // (a different .glb must not inherit the old map's data), then
  // (re)activate if the model matches
  roadGrid = null; footGrid = null;
  camBoxes = null;
  loadRoadData();
  loadCamAABBs();
  // B: the map loaded — whatever quality was pending is no longer a
  // crash. Dual-load is the exception: onLoaded is only the terrain
  // half, the atlas parse is still ahead (and is the memory spike),
  // so its flag stays until onAtlasLoaded.
  if (!dualLoadInFlight) lsDel('projectgo_oom_pending');
  document.getElementById('retry-row').style.display = 'none';
  // Bryce loads only after the map is done, on all devices: on mobile
  // the two big .glb parses must not spike memory at the same time
  // (iOS kills the tab), and on desktop the 59MB download should not
  // start before the user has even picked a quality.
  // NOTE: check `bryce` itself, not `bryce.group` — bryce is still null
  // here (that's the whole point of deferring), and reading
  // .group off null throws "null is not an object" on iPhone Safari.
  if (!getBryce()) { resetBryceAttempts(); loadBryce(); }
  // PERF-05: compile shaders now so the first frames do not hitch.
  renderer.compile(scene, camera);
  setStatus(isMobile ? '載入完成，左搖桿移動、拖曳轉鏡頭' : '載入完成，拖曳旋轉、WASD 移動');
  markMilestone('controllable');
}

function onError(err) {
  disarmLoadWatchdog();
  // B: an error callback means the load failed openly and the player
  // has the retry exit — that is not a crash, so do not leave the OOM
  // flag behind to downgrade the next visit for a network 404.
  dualLoadInFlight = false;
  lsDel('projectgo_oom_pending');
  console.error(err);
  setStatus('載入失敗：' + (err && err.message ? err.message : err) + '。可以按「重試載入」再試一次。', true);
  barWrap.style.display = 'none';
  // principle 1: an error needs a way out, not just a message
  if (lastLoadAttempt) document.getElementById('retry-row').style.display = '';
  // the error lives in #hud — if the UI is collapsed, expand it so the
  // failure is actually visible instead of silent
  setUICollapsed(false);
}

let lastLoadAttempt = null; // () => void — re-runs the last map load (retry button)
function loadFromUrl(url, name) {
  setStatus('下載模型：尖沙咀地圖…');
  showProgress(0);
  // B: mark the quality as "loading" — onLoaded clears it, so a flag
  // still set on the NEXT page load means this load crashed (OOM) and
  // the entry block downgrades the quality instead of retrying blind.
  const q = url.includes('_ulite') ? 'ulite' : url.includes('_lite') ? 'lite'
    : (url.includes('full_tst_tile') || url.includes('full-ktx2') || url.includes('full-atlas')) ? 'full' : null;
  if (q) lsSet('projectgo_oom_pending', q);
  lastLoadAttempt = () => loadFromUrl(url, name);
  document.getElementById('retry-row').style.display = 'none';
  const gen = ++loadGeneration;
  armLoadWatchdog();
  loader.load(url, (g) => {
    if (gen !== loadGeneration) return; // superseded by a retry
    disarmLoadWatchdog();
    onLoaded(g, name);
  }, (e) => {
    noteLoadProgress(e.loaded);
    if (e.total > 0) {
      showProgress(e.loaded / e.total);
      setStatus('下載模型… ' + Math.round(e.loaded / e.total * 100) + '%');
    }
  }, (err) => { if (gen === loadGeneration) onError(err); });
}

function loadFromFile(file) {
  setStatus('讀取檔案：' + file.name);
  showProgress(0.5);
  const reader = new FileReader();
  reader.onload = () => {
    try {
      loader.parse(reader.result, '', (g) => onLoaded(g, file.name), onError);
    } catch (err) { onError(err); }
  };
  reader.onerror = () => onError(new Error('無法讀取檔案'));
  reader.readAsArrayBuffer(file);
}

// ---------- entry: straight into the game ----------
// Default dual-load (Lite-equivalent); Full is opt-in via the
// settings quality switch (stored choice, reload to apply).
// ?model=<file> loads a single file instead (escape hatch). The
// old ?dual=0 main menu + quality-choice screen were deleted in
// subtraction ticket 2 (2026-12-12): unreachable by default and
// duplicated by the settings switch; OOM recovery lives in the
// dual-load path below (toast + downgrade), not in the menu.
export const params = new URLSearchParams(location.search);

const modelParam = params.get('model');
function tryCandidates(candidates) {
  (function tryNext(i) {
    if (i >= candidates.length) { setStatus('尚未載入模型，請按「重試載入」或選擇 .glb 檔案'); return; }
    // Probe with a 1-byte Range GET, NOT HEAD: R2's CORS rules only
    // cover GET, so a cross-origin HEAD gets no Access-Control-Allow-Origin
    // and the fetch rejects even though the file exists (this broke the
    // R2 switch in build -8). Range is a CORS-safelisted header, so this
    // stays a simple request; R2 answers 206 + ACAO.
    // Timeout too: a stalled probe must fall through to the next
    // candidate, not hang boot with no model and no status (same
    // class as manifest.js/train.js). Headers settle the probe;
    // cancel the 1-byte body so it cannot hold a connection slot
    // against the real GLB download.
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS);
    fetch(candidates[i], { headers: { Range: 'bytes=0-0' }, signal: ctrl.signal }).then((r) => {
      clearTimeout(timer);
      if (r.body) r.body.cancel().catch(() => {});
      if (r.ok) loadFromUrl(candidates[i], candidates[i].split('/').pop());
      else tryNext(i + 1);
    }).catch(() => { clearTimeout(timer); tryNext(i + 1); });
  })(0);
}
const oomPending = lsGet('projectgo_oom_pending');
function loadRecovery(target) {
  const file = target === 'lite' ? R2_BASE + '/lite-ktx2-fixed.glb' : R2_BASE + '/full_tst_tile_ulite.glb';
  loadFromUrl(file, file.split('/').pop());
}
// Entry trigger (split ticket 7): originally ran at main.js eval,
// before the init* wiring at the bottom of main.js. It now runs
// from startEntry(), called by main.js after every init* and
// before animate() — same synchronous tick, so the loader start,
// OOM toast and watchdog arming are unobservable in timing.
export function startEntry() {
  if (modelParam) {
    // direct load: single file, skip dual-load
    loadFromUrl(modelParam, modelParam.split('/').pop());
  } else {
    // DUAL-LOAD (default): terrain-only.glb + the atlas building
    // file. Settings quality switch: a stored 'full' loads the Full
    // candidates instead (still straight into the game, no menu).
    // ?model= above outranks the stored choice. A leftover OOM flag
    // means the last load died mid-way (tab killed / browser crash):
    // never retry the same package blind (crash loop). Downgrade one
    // step and say so with a toast. The stored quality choice itself
    // is kept; a later visit tries it again.
    //   'full'        -> dual-load (the Lite-equivalent default)
    //   'dual'/'lite' -> ulite single file (loadRecovery)
    //   'ulite'       -> nothing lighter exists: retry dual-load, warn
    if (surface) {
      loadDual();
    } else if (!oomPending && lsGet('projectgo_quality') === 'full') {
      // Full atlas (2026-12-22): offline atlas4096 ETC1S repack,
      // 40.1MB vs 69.8MB, materials 1531->72 so draw calls drop
      // sharply. Cost: single merged mesh, no per-building frustum
      // culling (close-view renderTris up). ?fullatlas=0 rolls back
      // to the previous Full file; atlas load failure also falls
      // through to it via tryCandidates.
      if (params.get('fullatlas') === '0') {
        tryCandidates([R2_BASE + '/full-ktx2-fixed.glb', R2_BASE + '/full_tst_tile.glb']);
      } else {
        tryCandidates([R2_BASE + '/tst/full-atlas4096-etc1s.glb', R2_BASE + '/full-ktx2-fixed.glb', R2_BASE + '/full_tst_tile.glb']);
      }
    } else if (oomPending === 'dual' || oomPending === 'lite') {
      showToast('上次載入未完成，這次改用超輕量版', 5000);
      loadRecovery('ulite');
    } else {
      if (oomPending === 'full') {
        showToast('上次載入未完成，這次先用 Lite 畫質', 4000);
      } else if (oomPending === 'ulite') {
        showToast('上次連最輕的畫質也載入失敗，這次重試；若再失敗請換一部裝置', 6000);
      }
      loadDual();
    }
  }
  // retry button (principle 1): re-runs the last map load
  document.getElementById('retryLoad').addEventListener('click', () => {
    if (lastLoadAttempt) lastLoadAttempt();
  });
  // rigged character: loaded in onLoaded, after the map is done
  // (see there) — never before the user picks a quality.

  // ---------- file picker + drag & drop (debug only, ?debug=1) ----------
  // (the file picker button lives in the settings screen now — the HUD
  // shortcut was removed 2026-11-23 to declutter the HUD)
  if (DEBUG) {
    fileInput.addEventListener('change', () => {
      if (fileInput.files[0]) loadFromFile(fileInput.files[0]);
      fileInput.value = '';
    });
    window.addEventListener('dragover', (e) => { e.preventDefault(); dropHint.style.display = 'flex'; });
    window.addEventListener('dragleave', (e) => { if (e.target === document.body) dropHint.style.display = 'none'; });
    window.addEventListener('drop', (e) => {
      e.preventDefault();
      dropHint.style.display = 'none';
      const f = e.dataTransfer.files && e.dataTransfer.files[0];
      if (f) loadFromFile(f);
    });
  }

}

// shadow on/off (helps diagnose fill-rate / GPU bottlenecks). Toggled
// from the settings screen (the HUD shortcut was removed 2026-11-23).
export let shadowsOn = !isMobile && (!liteProfile || liteProfile.shadowsDefault);
// shadowsUserSet: once the player toggles it by hand, the resize
// re-evaluation stops overriding their choice with the mobile default.
export let shadowsUserSet = false;
export function setShadows(on) {
  shadowsOn = on;
  renderer.shadowMap.enabled = shadowsOn;
  renderer.shadowMap.needsUpdate = true;
  sun.castShadow = shadowsOn;
  scene.traverse((o) => { if (o.isMesh && o.material) o.material.needsUpdate = true; });
}

// C-4 phase 1: runtime FPS throttling. One-way degrade only (never
// upgrades back, so it cannot oscillate): level 1 drops pixelRatio to
// 1, level 2 turns shadows off. Steps that are already at their floor
// (mobile starts at pixelRatio 1 with shadows off) are skipped without
// a toast. Far-view culling is parked until measurements prove the far
// view is the bottleneck (Muse review, 2026-11-25).
export let throttleLevel = 0;
let lowFpsTime = 0;
let throttleCooldown = 0;
let lastFps = null;
let lastFrameMs = null;
let lastFpsWindowMs = null;
function throttleActive() {
  if (!model || inRoom || pauseOpen || settingsOpen) return false;
  return [pauseMenuEl, settingsMenuEl, dressupMenuEl]
    .every((el) => !el || getComputedStyle(el).display === 'none');
}
function degradeForFps() {
  let changed = false;
  while (throttleLevel < 2 && !changed) {
    throttleLevel++;
    if (throttleLevel === 1 && renderer.getPixelRatio() > 1) {
      renderer.setPixelRatio(1);
      changed = true;
    }
    if (throttleLevel === 2 && shadowsOn) {
      setShadows(false);
      syncSettingsUI();
      changed = true;
    }
  }
  lowFpsTime = 0;
  throttleCooldown = 5;
  if (changed) showToast('已自動降低畫質以保持流暢', 3000);
}
export function updateFpsThrottle(fps, windowSeconds) {
  if (throttleCooldown > 0) throttleCooldown = Math.max(0, throttleCooldown - windowSeconds);
  if (!throttleActive() || throttleLevel >= 2) { lowFpsTime = 0; return; }
  if (fps < 25) {
    lowFpsTime += windowSeconds;
    if (lowFpsTime >= 5 && throttleCooldown <= 0) degradeForFps();
  } else {
    lowFpsTime = 0;
  }
}
if (DEBUG) {
  window.__pg.throttleState = () => ({ level: throttleLevel, lowFpsTime, cooldown: throttleCooldown, active: throttleActive() });

  // PERF-01 measurement hook: one snapshot for baseline runs (fixed camera,
  // record calls/triangles/geometries/textures, frame time, DPR, loaded glb,
  // collision activation). Read-only; no visual change.
  window.__pg.collisionState = () => ({
    road: !!roadGrid, footprint: !!footGrid, camBoxes: !!camBoxes,
    roadTried: roadDataTried, camTried: camBoxesTried,
    roadState: roadCollisionState, camState: camCollisionState,
  });
  window.__pg.perfSnapshot = () => ({
    build: BUILD_VERSION,
    fps: lastFps,
    frameMs: lastFrameMs,
    fpsWindowMs: lastFpsWindowMs,
    calls: renderer.info.render.calls,
    triangles: renderer.info.render.triangles,
    geometries: renderer.info.memory.geometries,
    textures: renderer.info.memory.textures,
    pixelRatio: renderer.getPixelRatio(),
    shadowsOn,
    shadow: {
      mapSize: sun.shadow.mapSize.x,
      normalBias: sun.shadow.normalBias,
      cameraHalf: sun.shadow.camera.right,
      cameraFar: sun.shadow.camera.far,
    },
    loadedGlb: window.__pg.loadedGlb || null,
    ktx2: ktx2DebugInfo(),
    collision: window.__pg.collisionState(),
    camera: camera ? camera.position.toArray() : null,
  });

  // PERF-03: same-viewpoint shadow A/B. Holds the camera still, samples
  // shadows off then on over N frames each, restores the prior setting.
  // Compare frameMs/calls between the two halves only — a culled viewpoint
  // says nothing about the whole map.
  window.__pg.measureShadowCost = async (frames = 120) => {
    const waitFrames = (n) => new Promise((res) => {
      let i = 0;
      const step = () => (++i >= n ? res() : requestAnimationFrame(step));
      requestAnimationFrame(step);
    });
    const sample = async (on) => {
      setShadows(on);
      await waitFrames(15); // let shader recompile / shadow map settle
      let calls = 0, tris = 0;
      const t0 = performance.now();
      for (let i = 0; i < frames; i++) {
        await waitFrames(1);
        calls += renderer.info.render.calls;
        tris += renderer.info.render.triangles;
      }
      const ms = performance.now() - t0;
      return { frameMs: ms / frames, calls: calls / frames, triangles: tris / frames };
    };
    const original = shadowsOn;
    const off = await sample(false);
    const on = await sample(true);
    setShadows(original);
    syncSettingsUI();
    return {
      viewpoint: camera ? camera.position.toArray() : null,
      off, on,
      deltaFrameMs: on.frameMs - off.frameMs,
      deltaCalls: on.calls - off.calls,
    };
  };
}

// which GPU is the browser actually using? (dual-GPU laptops often run
// Chrome on the integrated GPU, which is the #1 cause of low FPS here)
export const gl = renderer.getContext();
// UNMASKED_RENDERER_WEBGL comes back in vendor-specific shapes:
// Chrome/Edge on Windows report "ANGLE (NVIDIA, NVIDIA GeForce RTX
// 3080 ... Direct3D11 ...)", macOS reports "ANGLE (Apple, ANGLE Metal
// Renderer: Apple M1 Pro, ...)", and Brave's fingerprinting protection
// farbles the whole string to just "Brave" (test 11⑨ showed 顯示卡：
// Brave). Parse out the model; when the browser hides it, say so
// instead of showing a browser name as if it were a GPU.
function parseGpuName(raw) {
  if (!raw) return '未知';
  if (/^brave$/i.test(raw.trim())) return '未知（瀏覽器已隱藏）';
  let s = raw.trim();
  // ANGLE (VENDOR, MODEL ...): drop the wrapper + vendor, keep the model
  const angle = s.match(/^ANGLE \([^,]+,\s*(.+)\)$/);
  if (angle) s = angle[1];
  // "ANGLE Metal Renderer: Apple M1 Pro" -> "Apple M1 Pro" (before the
  // API split below, or " Metal" would cut the string to just "ANGLE")
  s = s.replace(/^ANGLE Metal Renderer:\s*/i, '');
  // strip the PCI id (" (0x00002498)")
  s = s.replace(/\s*\(0x[0-9a-fA-F]+\)/g, '');
  // strip the API suffix (" Direct3D11 vs_5_0 ps_5_0", " Vulkan ...",
  // ", Unspecified Version"); keep the whole string if the cut leaves
  // nothing (e.g. a renderer string that starts with "Vulkan")
  const head = s.split(/ Direct3D\d*| vs_\d| ps_\d| OpenGL| Vulkan|,/)[0].trim();
  s = head || s;
  return s.trim() || '未知';
}
export let gpuName = '未知';
try {
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  if (ext) gpuName = parseGpuName(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL));
} catch (e) { /* ignore */ }

// Star Ferry lives in ./world.js (split ticket 2).

// ---------- input + animation ----------
