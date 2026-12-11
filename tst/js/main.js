import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { BUILD_VERSION, R2_BASE, DUAL_MAP_CENTER } from './config.js';

const app = document.getElementById('app');
const metaEl = document.getElementById('meta');
const statsEl = document.getElementById('stats');
const statusEl = document.getElementById('status');
const barWrap = document.getElementById('bar-wrap');
const barEl = document.getElementById('bar');
const fileInput = document.getElementById('file');
const dropHint = document.getElementById('drop-hint');

document.getElementById('version-menu').textContent = '版本 ' + BUILD_VERSION;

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
function computeIsMobile() {
  return matchMedia('(pointer: coarse)').matches || window.innerWidth < 768;
}
let isMobile = computeIsMobile();
// B3: expose the same mobile definition to CSS (the pointer media
// query alone misses narrow desktop windows)
document.body.classList.add(isMobile ? 'is-mobile' : 'is-desktop');

// ---------- localStorage (safe: private mode throws on access) ----------
// Keys: projectgo_oom_pending (B: quality whose load never finished),
// projectgo_onboarding_done (onboarding: '1' once finished/skipped).
function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* ignore */ } }
function lsDel(k) { try { localStorage.removeItem(k); } catch (e) { /* ignore */ } }
const renderer = new THREE.WebGLRenderer({ antialias: !isMobile });
renderer.setPixelRatio(isMobile ? 1 : Math.min(window.devicePixelRatio, 1.5));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = !isMobile;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
app.appendChild(renderer.domElement);
// PERF-05: surface GPU context loss instead of freezing silently.
renderer.domElement.addEventListener('webglcontextlost', (e) => {
  e.preventDefault();
  setStatus('顯示卡連線中斷，請重新整理頁面。', true);
  setUICollapsed(false);
});

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x9fb4c6);
// Debug hook for the C-2 measurement baseline (draw calls + FPS) and
// diagnostics: expose renderer/scene to the console. Read-only, no gameplay effect.
window.__pg = { renderer, scene };
// A1: image-based lighting — without any environment the photo-textured
// buildings read near-black in daylight (their materials get only the
// hemisphere + sun). A RoomEnvironment PMREM gives every standard
// material a neutral ambient to reflect. This is a visual fix, not a
// perf fix (an envmap lookup costs slightly MORE per pixel).
{
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  pmrem.dispose();
  // Day value; applyLighting() re-sets it per preset (day 1.4, night
  // 1.0) every time the lighting state is applied.
  scene.environmentIntensity = 1.4;
}

const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.5, 8000);
camera.position.set(400, 260, 400);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.maxPolarAngle = Math.PI * 0.495;
controls.target.set(0, 20, 0);

// ---------- lights ----------
const hemi = new THREE.HemisphereLight(0xbfd9ff, 0x8a7a5a, 0.9);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff2dd, 2.0);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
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
let lightingAuto = false; // default day; auto real-time sun is opt-in (uyu 2026-11-23: 預設不要進黑夜). A manual night toggle still works; the auto toggle in settings turns this back on
let sunTimes = null; // { sunrise: Date, sunset: Date, maxElevDeg }
// plaza street lamps (created in createLamps, after the map loads)
let lampLights = [];
let lampHeads = [];
const lampHeadLitMat = new THREE.MeshBasicMaterial({ color: 0xffd9a0 });
const lampHeadDimMat = new THREE.MeshBasicMaterial({ color: 0x6a6f75 });

// ---------- loader ----------
const draco = new DRACOLoader();
draco.setDecoderPath('https://cdn.jsdelivr.net/npm/three@0.187.0/examples/jsm/libs/draco/gltf/');
const loader = new GLTFLoader();
loader.setDRACOLoader(draco);
// C-3 KTX2 pilot: KTX2/Basis textures (lite-ktx2.glb). Transcoder WASM
// comes from the same jsDelivr CDN as three.js. No-op for JPEG/PNG
// models (Bryce, bike, non-KTX2 maps load exactly as before).
const ktx2 = new KTX2Loader();
ktx2.setTranscoderPath('https://cdn.jsdelivr.net/npm/three@0.187.0/examples/jsm/libs/basis/');
ktx2.detectSupport(renderer);
loader.setKTX2Loader(ktx2);

let model = null;
let modelSize = new THREE.Vector3(300, 100, 300);
let modelCenter = new THREE.Vector3();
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
const DUAL_TERRAIN_URL = R2_BASE + '/terrain-only.glb';
const DUAL_ATLAS_URL = R2_BASE + '/atlas-full-perbuilding-fixed-draco-ktx2.glb';
// L1 (2026-12-10): distant flat-view silhouettes — pure-geometry white
// models, no textures; same recenter offset as the atlas file.
// ?silhouette=0 skips it (rollback / A-B comparison).
const DUAL_SILHOUETTE_URL = R2_BASE + '/distant-silhouette.glb';
let pinnedCenter = null; // set by loadDual(); null = original single-file behaviour
let atlasModel = null;
let atlasLoaded = false;
let silhouetteModel = null;
let silhouetteLoaded = false;

// Debug hook: dual-load state for measurement / troubleshooting.
window.__pgDual = {
  get modelCenter() { return { x: modelCenter.x, y: modelCenter.y, z: modelCenter.z }; },
  get modelPosition() { return model ? { x: model.position.x, y: model.position.y, z: model.position.z } : null; },
  get atlasPosition() { return atlasModel ? { x: atlasModel.position.x, y: atlasModel.position.y, z: atlasModel.position.z } : null; },
  get roadCollisionState() { return roadCollisionState; },
  get camCollisionState() { return camCollisionState; },
  get atlasLoaded() { return atlasLoaded; },
  get silhouetteLoaded() { return silhouetteLoaded; },
  get bryceLoaded() { return !!bryce; },
  // fly-mode camera for measurement views (spawn is the default walk view).
  setView(x, y, z, tx, ty, tz) { setMode('fly'); camera.position.set(x, y, z); controls.target.set(tx, ty, tz); controls.update(); },
};

function onAtlasLoaded(gltf) {
  atlasModel = gltf.scene;
  atlasModel.userData.name = 'atlas-full-perbuilding-fixed-draco-ktx2.glb';
  // Same recenter offset as the terrain file — never recompute from the
  // atlas bbox (its centre is (-80.3, 122.1), far from the map centre).
  atlasModel.position.copy(model.position);
  atlasModel.traverse((o) => {
    if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; }
  });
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
  scene.add(atlasModel);
  // Podium stepping (groundHeight) raycasts buildingMeshes: the atlas
  // buildings must join them, then rebuild the raycast targets.
  atlasModel.updateMatrixWorld(true);
  atlasModel.traverse((o) => { if (o.isMesh) buildingMeshes.push(o); });
  buildRaycastTargets();
  atlasLoaded = true;
  console.log('atlas buildings loaded: meshes =',
    (() => { let n = 0; atlasModel.traverse((o) => { if (o.isMesh) n++; }); return n; })());
  // L1: distant silhouettes load last; scenery only — no shadows, no
  // collision, no raycast targets. ?silhouette=0 skips it.
  if (params.get('silhouette') !== '0') {
    loader.load(DUAL_SILHOUETTE_URL, onSilhouetteLoaded, undefined, (err) => {
      console.warn('distant silhouette failed to load, continuing without it', err);
    });
  }
}

function onSilhouetteLoaded(gltf) {
  silhouetteModel = gltf.scene;
  silhouetteModel.userData.name = 'distant-silhouette.glb';
  // Same recenter offset as terrain/atlas — the file is authored in raw
  // map coords; never recompute from its bbox.
  silhouetteModel.position.copy(model.position);
  silhouetteModel.traverse((o) => {
    if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; }
  });
  scene.add(silhouetteModel);
  silhouetteLoaded = true;
  console.log('distant silhouette loaded');
}

function loadDual() {
  pinnedCenter = DUAL_MAP_CENTER;
  setStatus('載入中：terrain-only + atlas 建築');
  showProgress(0);
  lastLoadAttempt = loadDual;
  document.getElementById('retry-row').style.display = 'none';
  loader.load(DUAL_TERRAIN_URL, (g) => {
    // onLoaded runs the full map setup once (spawn, roads, Bryce, ...).
    onLoaded(g, 'terrain-only.glb');
    // Atlas loads after the terrain pass; it must NOT re-run onLoaded
    // (no second frameModel / spawn / Bryce / collision reload).
    showProgress(0.6);
    loader.load(DUAL_ATLAS_URL, onAtlasLoaded, (e) => {
      if (e.total > 0) showProgress(0.6 + 0.4 * (e.loaded / e.total));
    }, onError);
  }, (e) => {
    if (e.total > 0) showProgress(0.6 * (e.loaded / e.total));
  }, onError);
}

// ---------- mode: 'walk' (third-person) or 'fly' (orbit + WASD) ----------
// Default is fly: the page opens on the aerial view; switch to walk
// to drop the character in.
let mode = 'walk';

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
  modelSize = size;
  // record the raw (pre-recenter) centre once per model: later frameModel
  // calls (fly-mode reset) see the already-recentered model, whose centre
  // is ~0 and must not overwrite this
  const wasRecentered = recenterDone;
  if (!recenterDone) { modelCenter = center; recenterDone = true; }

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
  const dist = maxDim * 1.35;
  camera.position.set(dist * 0.75, dist * 0.55, dist * 0.75);
  controls.target.set(0, size.y * 0.3, 0);
  controls.update();

  // sun + shadows: a tight box that follows the character (or the orbit
  // target in fly mode) — covering the whole 1200m map in one shadow map
  // is both blurry and slow. updateShadowFocus() re-aims it every frame.
  const sc = sun.shadow.camera;
  sc.near = 1; sc.far = 1200;
  sc.updateProjectionMatrix();
  updateShadowFocus();

  // fog + water (harbour, west of the model)
  // L2 (2026-12-10): fog locks the ridge waist — near 1.6->1.25, far
  // 4.5->3.6 x maxDim; DAY fog/bg greyed 0x87b5d6->0x9fb4c6 (low-sat,
  // morning-after-rain haze). Skyline rows (<~1500m) stay before fog near.
  scene.fog = new THREE.Fog(0x9fb4c6, maxDim * 1.25, maxDim * 3.6);
  // addWater removed 2026-12-01: user wants native terrain only,
  // no added ground/water planes over the modeling.

  metaEl.textContent = '已載入：' + (model.userData.name || '模型');
  setStatus('載入完成，拖曳旋轉、WASD 移動');
  barWrap.style.display = 'none';
  // one-time HUD hint (mobile): the HUD now starts expanded; tell the
  // player once how to collapse it. Delayed so it doesn't clobber the
  // first-walk hint, and skipped if they already collapsed it.
  if (isMobile && !uiHintShown) {
    uiHintShown = true;
    setTimeout(() => { if (!uiCollapsed) showToast('點右下角 ✕ 可以收起介面', 5000); }, 6000);
  }
}

function updateShadowFocus() {
  if (!model) return;
  const focus = mode === 'walk' ? charPos : controls.target;
  const half = mode === 'walk' ? 120 : 400;
  sun.position.copy(focus).addScaledVector(sunDir, 500);
  sun.target.position.copy(focus);
  sun.target.updateMatrixWorld();
  const sc = sun.shadow.camera;
  if (sc.left !== -half) {
    sc.left = -half; sc.right = half;
    sc.top = half; sc.bottom = -half;
    sc.updateProjectionMatrix();
  }
}

let waterMeshes = [];
function addWater(size) {
  for (const w of waterMeshes) scene.remove(w);
  waterMeshes = [];
  const mat = new THREE.MeshStandardMaterial({
    color: 0x1a5f7a, transparent: true, opacity: 0.85,
    roughness: 0.15, metalness: 0.1
  });
  const mkPlane = (w, d, x, z) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat);
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, 1.5, z);
    m.receiveShadow = true;
    scene.add(m);
    waterMeshes.push(m);
  };
  // harbour west (-X) of the model, clamped to the map's own z range —
  // a deeper version flooded the north band's west end. Wide (6x) so
  // the harbour reads as open sea to the horizon, not a pond.
  const w = size.x * 6, d = size.z;
  // no overlap into the modeled land: water starts at the map edge
  mkPlane(w, d, -size.x / 2 - w / 2, 0);
  // stacked tiles (map taller than one 600m tile): the southern tile
  // is half harbour, so add a south plane too — land pokes through it
  // where the peninsula tip exists, since the ground there sits above y=1.5
  if (size.z > 900) {
    // south harbour: from the 4D south sea strip (z=+300) far past the
    // procedural Hong Kong Island skyline, wide past its ends — open
    // sea to the horizon. Its north edge (z=+300) stays clear of the
    // east band (which ends at z=0), so it cannot flood the city.
    mkPlane(size.x + 4000, 5000, 0, size.z / 2 + 2200);
  }
}

// ---------- procedural outer city ----------
// Outside the real map there is no data, so the surroundings are faked:
// seeded-random box towers with canvas-drawn window textures — north +
// east bands (Kowloon continues there) and a distant skyline across the
// harbour to the south (Hong Kong Island towers). Window size is kept
// ~3m with texture.repeat per height bucket (bands vs towers) — no
// shader hacks: an earlier onBeforeCompile UV-scaling version rendered
// the facades black. One InstancedMesh per facade variant x bucket, so
// a few hundred buildings cost a handful of draw calls. These meshes
// are never added to the raycast targets or the heightfield: pure
// scenery. A giant sea-blue base plane fills the void past the map.
let outerCityGroup = null;
let outerCityWinMats = [];

function mulberry32(seed) {
  return function () {
    seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeWindowTextures(facade, litRatio, rng, repeatX, repeatY) {
  // one 12x12m tile holding a 4x4 window grid; the same lit windows are
  // drawn into both canvases so the emissive map lines up with the facade.
  // repeatX/repeatY tile it across a face so windows stay ~3m whatever
  // the building size (no shader UV scaling — that rendered black).
  const S = 128, N = 4, cell = S / N;
  const cMap = document.createElement('canvas'); cMap.width = cMap.height = S;
  const cEmi = document.createElement('canvas'); cEmi.width = cEmi.height = S;
  const m = cMap.getContext('2d'), e = cEmi.getContext('2d');
  m.fillStyle = facade; m.fillRect(0, 0, S, S);
  e.fillStyle = '#000'; e.fillRect(0, 0, S, S);
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
    const x = i * cell + cell * 0.22, y = j * cell + cell * 0.22;
    const w = cell * 0.56, h = cell * 0.56;
    const lit = rng() < litRatio;
    m.fillStyle = lit ? '#ffd489' : '#2e3d4d';
    m.fillRect(x, y, w, h);
    if (lit) { e.fillStyle = '#ffc37a'; e.fillRect(x, y, w, h); }
  }
  const map = new THREE.CanvasTexture(cMap);
  const emissiveMap = new THREE.CanvasTexture(cEmi);
  for (const t of [map, emissiveMap]) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeatX, repeatY);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = renderer.capabilities.getMaxAnisotropy();
  }
  return { map, emissiveMap };
}

function buildOuterCity() {
  if (outerCityGroup) {
    scene.remove(outerCityGroup);
    outerCityGroup.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const mt of mats) {
        if (!mt) continue;
        if (mt.map) mt.map.dispose();
        if (mt.emissiveMap) mt.emissiveMap.dispose();
        mt.dispose();
      }
    });
    outerCityGroup = null;
    outerCityWinMats = [];
  }
  if (!modelSize) return;
  const sx = modelSize.x, sz = modelSize.z;
  const rng = mulberry32(20261122);
  outerCityGroup = new THREE.Group();

  // window materials: 2 facade variants x 2 height buckets (bands /
  // towers), each with its own texture repeat so windows stay ~3m.
  // Facades are light greys — the earlier dark palette read as a black
  // mass next to the sunlit photo-textured real map.
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x5a5e63, roughness: 0.95 });
  const FACADES = [['#8b939e', 0.3], ['#9c948a', 0.22]];
  const winMats = {}; // key: `${variant}_${bucket}`
  for (let v = 0; v < 2; v++) {
    for (const [bucket, rx, ry] of [['band', 3, 5], ['tower', 4, 16]]) {
      const { map, emissiveMap } = makeWindowTextures(FACADES[v][0], FACADES[v][1], rng, rx, ry);
      winMats[v + '_' + bucket] = new THREE.MeshStandardMaterial({
        map, emissiveMap, emissive: 0xffc37a,
        emissiveIntensity: nightMode ? 1.4 : 0.15, roughness: 0.85
      });
    }
  }
  outerCityWinMats = Object.values(winMats);

  // collect placements: [x, z, w, h, d, variant, bucket]
  const spots = [];
  // clamp: 'S' = north band, south faces flush to the map edge (no gap,
  // no overlap into the map); 'W' = east band, west faces flush.
  // The user wants the procedural city tight against the real one.
  const band = (x0, x1, z0, z1, hMin, hMax, clamp) => {
    for (let x = x0; x < x1; x += 70) for (let z = z0; z < z1; z += 70) {
      if (rng() < 0.15) continue; // gap: street / park
      const w = 22 + rng() * 26, d = 22 + rng() * 26;
      let h = hMin + rng() * (hMax - hMin);
      if (rng() < 0.1) h = hMax + rng() * 50; // occasional tower
      let px = x + (rng() - 0.5) * 12, pz = z + (rng() - 0.5) * 12;
      if (clamp === 'S') pz = Math.min(pz, -sz / 2 - d / 2);
      if (clamp === 'W') px = Math.max(px, sx / 2 + w / 2);
      spots.push([px, pz, w, h, d, rng() < 0.5 ? 0 : 1, 'band']);
    }
  };
  // north band (Kowloon, land): starts at the map's west edge — west of
  // that is harbour. Grid phased so the last row lands on the edge.
  // East band (Hung Hom, land): only as far south as the 4B half —
  // east of 4D's south half is open harbour.
  band(-sx / 2, sx / 2 + 150, -sz / 2 - 420, -sz / 2 + 35, 25, 90, 'S');
  band(sx / 2 + 35, sx / 2 + 450, -sz / 2, 0, 25, 90, 'W');
  // Continuous edge rows: the 70m grid leaves 22-48m gaps between
  // buildings, which reads as a strip of empty ground between the
  // procedural city and the real map. These two rows are placed
  // edge-to-edge with no gaps, faces flush to the map edge — like
  // Hong Kong's street walls. (The grid's own edge row stays; it is
  // hidden behind / inside this wall.)
  let cx = -sx / 2;
  while (cx < sx / 2 + 150) {
    const w = 24 + rng() * 20, d = 24 + rng() * 20;
    let h = 25 + rng() * 65;
    if (rng() < 0.1) h = 90 + rng() * 50;
    spots.push([cx + w / 2, -sz / 2 - d / 2, w, h, d, rng() < 0.5 ? 0 : 1, 'band']);
    cx += w;
  }
  let cz = -sz / 2;
  while (cz < 0) {
    const w = 24 + rng() * 20, d = 24 + rng() * 20;
    let h = 25 + rng() * 65;
    if (rng() < 0.1) h = 90 + rng() * 50;
    spots.push([sx / 2 + d / 2, cz + w / 2, d, h, w, rng() < 0.5 ? 0 : 1, 'band']);
    cz += w;
  }
  // south skyline: Hong Kong Island towers across the harbour. Row
  // distances are real: the Star Ferry crossing (TST pier to Central
  // waterfront) is ~1300m, and the inland towers sit ~600m behind it.
  // The pier is 435m north of the map's south edge, so the rows sit
  // 865m / 1465m past the edge (1300m / 1900m from the pier).
  for (let row = 0; row < 2; row++) {
    const zRow = sz / 2 + (row === 0 ? 865 : 1465);
    for (let x = -sx / 2 - 800; x < sx / 2 + 800; x += 90 + rng() * 50) {
      const h = row === 0 ? 100 + rng() * 100 : 180 + rng() * 140;
      const w = 40 + rng() * 30, d = 40 + rng() * 30;
      spots.push([x, zRow + (rng() - 0.5) * 120, w, h, d, rng() < 0.5 ? 0 : 1, 'tower']);
    }
  }

  const boxGeo = new THREE.BoxGeometry(1, 1, 1);
  boxGeo.translate(0, 0.5, 0); // instance origin at the base
  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();
  // one InstancedMesh per facade variant x height bucket (4 total)
  for (let v = 0; v < 2; v++) for (const bucket of ['band', 'tower']) {
    const list = spots.filter((s) => s[5] === v && s[6] === bucket);
    if (!list.length) continue;
    const wm = winMats[v + '_' + bucket];
    const mesh = new THREE.InstancedMesh(
      boxGeo, [wm, wm, roofMat, roofMat, wm, wm], list.length);
    list.forEach((s, i) => {
      // band buildings stand on the ground planes (y=0.5); skyline
      // towers stand on the landmass strip (top y=8, bases sunk in)
      dummy.position.set(s[0], bucket === 'band' ? 0.5 : 0, s[1]);
      dummy.scale.set(s[2], s[3], s[4]);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      const t = 0.85 + rng() * 0.3;
      mesh.setColorAt(i, tint.setRGB(t, t, t));
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    outerCityGroup.add(mesh);
  }

  // No added ground at all: user decision 2026-12-01 — only the
  // native modeled terrain. The mkGround slabs (2872f3c) and the
  // sea-blue base plane are both removed.

  scene.add(outerCityGroup);
}

// ---------- character (built from primitives, ~2m tall) ----------
const charGroup = new THREE.Group();
let legL, legR, charBody, armL, armR;
let charPos = new THREE.Vector3(0, 0, 0);
let charYaw = 0;
let swingPhase = 0;
let moving = false;

function createCharacter() {
  const mat = (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.7 });
  charBody = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.35, 0.7, 4, 12), mat(0xff6b35));
  body.position.y = 1.15;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.28, 16, 12), mat(0xffd9b3));
  head.position.y = 1.95;
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.32, 0.16, 16), mat(0x2563eb));
  cap.position.y = 2.15;
  charBody.add(body, head, cap);
  // legs pivot at the hip so they can swing
  const legGeo = new THREE.CapsuleGeometry(0.13, 0.55, 4, 8);
  legL = new THREE.Group(); legR = new THREE.Group();
  const meshL = new THREE.Mesh(legGeo, mat(0x2b3a55));
  const meshR = new THREE.Mesh(legGeo, mat(0x2b3a55));
  meshL.position.y = -0.42; meshR.position.y = -0.42;
  legL.add(meshL); legR.add(meshR);
  legL.position.set(-0.18, 0.85, 0);
  legR.position.set(0.18, 0.85, 0);
  // arms pivot at the shoulder (children of charBody so they bob with it)
  const armGeo = new THREE.CapsuleGeometry(0.11, 0.45, 4, 8);
  armL = new THREE.Group(); armR = new THREE.Group();
  const armMeshL = new THREE.Mesh(armGeo, mat(0xff6b35));
  const armMeshR = new THREE.Mesh(armGeo, mat(0xff6b35));
  armMeshL.position.y = -0.32; armMeshR.position.y = -0.32;
  armL.add(armMeshL); armR.add(armMeshR);
  armL.position.set(-0.42, 1.5, 0);
  armR.position.set(0.42, 1.5, 0);
  charBody.add(armL, armR);
  charGroup.add(charBody, legL, legR);
  charGroup.traverse((o) => { if (o.isMesh) { o.castShadow = true; } });
  scene.add(charGroup);
}
createCharacter();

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
const SPAWN_RAW = { x: 220, z: 465 };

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
  for (const t of terrains) {
    t.receiveShadow = false;
    const mats = Array.isArray(t.material) ? t.material : [t.material];
    for (const m of mats) {
      if (m && m.color) m.color.setRGB(1.3, 1.3, 1.3);
    }
  }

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

function terrainHeight(x, z) {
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
let raycastTargets = [];
function buildRaycastTargets() {
  raycastTargets = [];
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

function groundHeight(x, z, refY) {
  let h = terrainHeight(x, z);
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
let footGrid = null;  // {cell, originX, originZ, nx, nz, bits}
let roadDataRaw = null, footDataRaw = null, roadDataTried = false;
let roadCollisionState = { status: 'pending', reason: 'not-loaded', mismatch: null, error: null };
let roadBlend = 0, lastRoadH = 0; // road/terrain blend for the car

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
}

function loadRoadData() {
  if (roadDataTried) { tryActivateRoadData(); return; }
  roadDataTried = true;
  Promise.all([
    fetch('./roads.json').then((r) => { if (!r.ok) throw new Error('roads.json ' + r.status); return r.json(); }),
    fetch('./buildings-collision.json').then((r) => { if (!r.ok) throw new Error('buildings-collision.json ' + r.status); return r.json(); }),
  ]).then(([rj, fj]) => {
    roadDataRaw = rj; footDataRaw = fj;
    tryActivateRoadData();
  }).catch((e) => {
    roadCollisionState = { status: 'off', reason: 'load-failed', mismatch: null, error: e && e.message ? e.message : String(e) };
    console.warn('road data not loaded, driving on terrain without collision:', e);
  });
}

// Road-surface height at (x, z), or null if off-road. Bilinear over the
// 2m grid; at road edges the available corners are averaged (weights
// renormalized) so the edge doesn't read as a cliff.
function roadHeight(x, z) {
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
function collideFootprint(pos, radius) {
  if (!footGrid) return false;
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
  return hit;
}

// Car collision: two circles at the axles (the car is 4.5m long, one
// circle can't cover it). A push stops the car dead (v1: no bounce).
function collideCar() {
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
// camera (indoor, already clamped) or fly-mode OrbitControls.
let camBoxes = null;      // Float32Array, scene coords, 6 numbers per box
let camBoxesRaw = null;   // parsed JSON (raw coords) until activated
let camBoxesTried = false;
let camCollisionState = { status: 'pending', reason: 'not-loaded', mismatch: null, error: null };

const CAM_MARGIN = 0.3;   // stop this far before a wall (m)
const CAM_MIN_DIST = 1.0; // never closer than this to the target point (m)

function tryActivateCamBoxes() {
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
  camCollisionState = { status: 'on', reason: 'active', mismatch, error: null };
}

function loadCamAABBs() {
  if (camBoxesTried) { tryActivateCamBoxes(); return; }
  camBoxesTried = true;
  fetch('./buildings-aabb.json')
    .then((r) => { if (!r.ok) throw new Error('buildings-aabb.json ' + r.status); return r.json(); })
    .then((j) => { camBoxesRaw = j; tryActivateCamBoxes(); })
    .catch((e) => {
      camCollisionState = { status: 'off', reason: 'load-failed', mismatch: null, error: e && e.message ? e.message : String(e) };
      console.warn('camera collision data not loaded, cameras unclamped:', e);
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
function clampCameraToBuildings(target, desired) {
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
function resolvePlayerAABB(prev, pos, boxes) {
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
const _prevCharPos = new THREE.Vector3();

// ---------- map boundary: fog-of-war walls + playable bounds ----------
let bounds = null; // {minX, maxX, minZ, maxZ}, from the terrain heightfield
let fogWalls = [];
let fogWallMat = null;

function buildFogWalls() {
  for (const w of fogWalls) scene.remove(w);
  fogWalls = [];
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
  grad.addColorStop(0, 'rgba(200, 215, 230, 0.45)');
  grad.addColorStop(0.5, 'rgba(200, 215, 230, 0.85)');
  grad.addColorStop(1, 'rgba(200, 215, 230, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 400; i++) {
    ctx.fillStyle = 'rgba(255,255,255,' + (0.05 + Math.random() * 0.08) + ')';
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
}

// boundary toast: "the area ahead — explore it later"
const toastEl = document.getElementById('toast');
let toastTimer = null, lastToast = 0;
function showBoundaryToast() {
  const now = performance.now();
  if (now - lastToast < 8000) return; // at most once per 8s
  lastToast = now;
  toastEl.textContent = '前面的區域，以後再來探索吧！';
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('show'), 3500);
}

// generic toast (first-time hint): any text, custom duration, no cooldown
function showToast(text, ms) {
  toastEl.textContent = text;
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('show'), ms || 3500);
}

function clampToBounds() {
  if (!bounds) return;
  let hit = false;
  if (charPos.x < bounds.minX) { charPos.x = bounds.minX; hit = true; }
  if (charPos.x > bounds.maxX) { charPos.x = bounds.maxX; hit = true; }
  if (charPos.z < bounds.minZ) { charPos.z = bounds.minZ; hit = true; }
  if (charPos.z > bounds.maxZ) { charPos.z = bounds.maxZ; hit = true; }
  if (hit) showBoundaryToast();
}

// ---------- navigation mode: HUD ----------
// A HUD with speed / heading / area. The blue path ribbon used to be
// here too, but it was removed: draping it over the ground needed 21
// raycasts per frame, and even with prefiltered targets the big podium
// meshes (tens of thousands of faces, bounding spheres covering the
// whole street) made it cost too much. Pure overhead, so it's gone.
let navMode = true;
let nightMode = false;

// Nav HUD: speed (from actual movement), compass heading, area name
const navHud = document.getElementById('nav-hud');
const navSpeedEl = document.getElementById('nav-speed');
const navNavEl = document.getElementById('nav-nav');
const _prevPos = new THREE.Vector3();
let smoothKmh = 0;
const COMPASS = ['北', '東北', '東', '東南', '南', '西南', '西', '西北'];
function updateNavHud(dt) {
  if (!navMode || mode !== 'walk' || !model) { navHud.style.display = 'none'; return; }
  navHud.style.display = 'block';
  // speed: horizontal distance moved per second -> km/h, smoothed
  // (horizontal only: the old 3D distance counted every ground-height
  // snap as speed)
  const dist = Math.hypot(charPos.x - _prevPos.x, charPos.z - _prevPos.z);
  _prevPos.copy(charPos);
  const kmh = dt > 0 ? (dist / dt) * 3.6 : 0;
  smoothKmh += (kmh - smoothKmh) * Math.min(1, dt * 6);
  navSpeedEl.textContent = Math.round(smoothKmh);
  // heading: north is -Z in this scene (Blender northing -> glTF -Z)
  const headingDeg = (THREE.MathUtils.radToDeg(Math.atan2(Math.sin(charYaw), -Math.cos(charYaw))) + 360) % 360;
  const compass = COMPASS[Math.round(headingDeg / 45) % 8];
  // area: convert back to pre-recenter scene coords (Canton Road is at
  // raw x -266; the south tile / harbourfront is raw z > 300)
  const rawX = charPos.x + modelCenter.x;
  const rawZ = charPos.z + modelCenter.z;
  let area = '尖沙咀';
  if (inRoom) area = '個人房間';
  else if (Math.abs(rawX - (-266)) < 40 && Math.abs(rawZ) < 200) area = '廣東道';
  else if (rawZ > 300) area = '尖沙咀海濱';
  navNavEl.textContent = area + ' · ' + compass;
}

function setNavMode(on) {
  navMode = on;
}

// day / night lighting: one lerpable preset pair (textures are daytime
// photos, so night is a dimmed mood, not true night photography).
// dayness 1 = full day, 0 = full night; dusk/dawn sit in between.
const DAY_PRESET = {
  bg: new THREE.Color(0x9fb4c6), fog: new THREE.Color(0x9fb4c6),
  hemiSky: new THREE.Color(0xbfd9ff), hemiGround: new THREE.Color(0x8a7a5a),
  hemi: 0.9, sunColor: new THREE.Color(0xfff2dd), sun: 2.0,
  fogWall: new THREE.Color(0xffffff), winGlow: 0.15, exposure: 1.0,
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
const NIGHT_PRESET = {
  bg: new THREE.Color(0x0a0e1a), fog: new THREE.Color(0x0a0e1a),
  hemiSky: new THREE.Color(0x334466), hemiGround: new THREE.Color(0x2a2620),
  hemi: 0.45, sunColor: new THREE.Color(0x9db8ff), sun: 0.5,
  fogWall: new THREE.Color(0x5a6b80), winGlow: 1.4, exposure: 1.15,
  envI: 1.0,
};
// night is no longer near-black (test 11② / uyu 2026-11-23): hemi
// 0.15 -> 0.45, moonlight 0.25 -> 0.5, exposure 1.0 -> 1.15, plus the
// plaza street lamps below. There is still no separate ambient light
// object: hemi is the ambient.
function applyLighting(dayness) {
  const n = 1 - dayness; // night factor
  nightMode = dayness < 0.5;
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
  // procedural outer city: lit windows glow at night
  for (const m of outerCityWinMats) m.emissiveIntensity = DAY_PRESET.winGlow + (NIGHT_PRESET.winGlow - DAY_PRESET.winGlow) * n;
  // plaza street lamps: on at night, off by day
  for (const l of lampLights) l.intensity = n > 0.5 ? 30 : 0;
  for (const h of lampHeads) h.material = n > 0.5 ? lampHeadLitMat : lampHeadDimMat;
}

// Manual toggle: switches off auto lighting (the user asked for this
// state explicitly); the auto toggle in settings turns it back on.
function setNightMode(on, manual = true) {
  if (manual) lightingAuto = false;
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

function applySolarLighting() {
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
  fetch(SUN_API_URL).then((r) => r.json()).then((j) => {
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
    sunTimes = { sunrise, sunset, maxElevDeg };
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
document.getElementById('punchBtn').addEventListener('click', () => startAction('punch'));
document.getElementById('kickBtn').addEventListener('click', () => startAction('kick'));
document.getElementById('comboBtn').addEventListener('click', () => startAction('combo'));
document.getElementById('drinkBtn').addEventListener('click', () => drinkWater());

// C: HUD grouping — combat buttons fold into one group (2x2 when open),
// the stats line folds into its own row. Both start collapsed: normally
// only the most-used controls show.
document.getElementById('combatToggle').addEventListener('click', () => {
  const grid = document.getElementById('combatGrid');
  const open = grid.classList.toggle('open');
  document.getElementById('combatToggle').textContent = open ? '🥊 戰鬥 ▾' : '🥊 戰鬥 ▸';
});
document.getElementById('statsToggle').addEventListener('click', () => {
  const p = document.getElementById('stats');
  const open = p.style.display === 'none';
  p.style.display = open ? '' : 'none';
  document.getElementById('statsToggle').textContent = open ? '統計 ▾' : '統計 ▸';
});

function spawnCharacter() {
  // resetting the view from inside the room: leave the room state
  // (exitRoom already clears this; this covers the reset path)
  if (inRoom) { inRoom = false; if (roomGroup) roomGroup.visible = false; }
  // teleporting while seated would leave the character sitting in mid-air
  if (sitState !== 'stand') cancelSit();
  // same while driving: drop out of the car first
  if (carState !== 'none') cancelCar();
  // same while riding: get off the bike first
  if (bikeState !== 'none') cancelBike();
  // same while asleep: wake up first (no wake-up animation — just
  // reset so the teleport can't leave the character lying mid-air)
  if (sleepState !== 'awake') cancelSleep();
  // a teleport is not a fall: drop any in-progress fall tracking
  // (fallStartY lives in the food-stall section below)
  fallStartY = null;
  const sx = SPAWN_RAW.x - modelCenter.x;
  const sz = SPAWN_RAW.z - modelCenter.z;
  charPos.set(sx, 0, sz);
  charPos.y = groundHeight(sx, sz, 50);
  charYaw = 0; // face the harbour (south, +Z)
  charGroup.position.copy(charPos);
  charGroup.rotation.y = charYaw;
  _prevPos.copy(charPos); // so the speedometer doesn't spike on spawn
  // camera north of the character, looking south at the pier + harbour
  camYaw = Math.PI;
  camPitch = 0.35;
  camDist = 14;
}

// ---------- walk-mode camera ----------
// Camera drag tracks its own pointerId: a second finger (e.g. the
// joystick thumb) must neither hijack the drag nor kill it on release.
let camYaw = Math.PI, camPitch = 0.35, camDist = 14;
let dragging = false, dragId = null, lastX = 0, lastY = 0;

renderer.domElement.addEventListener('pointerdown', (e) => {
  if (mode !== 'walk' || dragging) return;
  dragging = true; dragId = e.pointerId; lastX = e.clientX; lastY = e.clientY;
});
window.addEventListener('pointermove', (e) => {
  if (!dragging || e.pointerId !== dragId || mode !== 'walk') return;
  camYaw -= (e.clientX - lastX) * 0.005;
  camPitch = THREE.MathUtils.clamp(camPitch + (e.clientY - lastY) * 0.004, 0.08, inRoom ? 0.25 : 1.2);
  lastX = e.clientX; lastY = e.clientY;
});
function endCamDrag(e) {
  if (e.pointerId !== dragId) return;
  dragging = false; dragId = null;
}
window.addEventListener('pointerup', endCamDrag);
window.addEventListener('pointercancel', endCamDrag);
renderer.domElement.addEventListener('wheel', (e) => {
  if (mode !== 'walk') return;
  camDist = THREE.MathUtils.clamp(camDist + e.deltaY * 0.01, 2, inRoom ? 3.5 : 40);
}, { passive: true });

function updateWalkCamera() {
  const target = new THREE.Vector3(charPos.x, charPos.y + 2.2, charPos.z);
  const off = new THREE.Vector3(
    Math.sin(camYaw) * Math.cos(camPitch),
    Math.sin(camPitch),
    Math.cos(camYaw) * Math.cos(camPitch)
  ).multiplyScalar(camDist);
  const desired = target.clone().add(off);
  clampCameraToBuildings(target, desired);
  // inside the room the distance/pitch clamps alone don't keep the
  // camera in: the target sits 2.2m up, so max pitch + max distance
  // already pokes through the 3m ceiling, and near a wall the camera
  // swings outside it. Clamp the position to the room box instead
  // (walls ±5.0/±4.0, ceiling underside at +3.0).
  if (inRoom && roomCenter) {
    desired.x = THREE.MathUtils.clamp(desired.x, roomCenter.x - 4.8, roomCenter.x + 4.8);
    desired.y = THREE.MathUtils.clamp(desired.y, ROOM_Y + 0.5, ROOM_Y + 2.85);
    desired.z = THREE.MathUtils.clamp(desired.z, roomCenter.z - 3.8, roomCenter.z + 3.8);
  }
  camera.position.copy(desired);
  camera.lookAt(target);
}

// ---------- mode switching ----------
// first-time walk hint: shown once, the first time the player switches
// to walk mode (see setMode); once per page load, no localStorage
let walkHintShown = false;
let uiHintShown = false; // one-time "tap ✕ to collapse the HUD" toast (mobile, in onLoaded)
// L4 (2026-12-10): 深遠動線 state — declared before setMode so its
// walk-exit line below never hits TDZ.
let routeActive = false;
let routeIndex = -1;

function setMode(m) {
  // L4: leaving fly mode by any path ends the route tour.
  if (m === 'walk' && routeActive) { routeActive = false; routeIndex = -1; }
  // no flying inside the personal room
  if (m === 'fly' && inRoom) { showToast('房間裡不能飛行', 2000); return; }
  // switching modes while seated: stand back up first (the bench is a
  // walk-mode thing; flying off while seated would freeze the pose)
  if (sitState !== 'stand') cancelSit();
  // same while driving: get out of the car first (no exit animation —
  // just snap back to the ground so the mode switch can't get stuck)
  if (carState !== 'none') cancelCar();
  // same while riding: get off the bike first
  if (bikeState !== 'none') cancelBike();
  // same while asleep: wake up first (flying off while asleep would
  // freeze the lying pose)
  if (sleepState !== 'awake') cancelSleep();
  mode = m;
  syncTouchFlyButtons();
  // first-time hint: name the two nearest interactions (car + bench).
  // Suppressed while the onboarding route runs — its first two steps
  // teach the same thing, and the toast would just be noise.
  if (m === 'walk' && !walkHintShown && !onboardActive) {
    walkHintShown = true;
    showToast(isMobile
      ? '走到車旁點「上車」開車，走到長椅點「坐下」休息'
      : '走到車旁按 F 上車，走到長椅按 E 坐下', 5000);
  }
  document.getElementById('modeToggle').textContent = '模式：' + (mode === 'walk' ? '步行' : '飛行');
  controls.enabled = (mode === 'fly');
  if (mode === 'walk' && model) updateWalkCamera();
  if (mode === 'fly' && model) {
    // put the orbit target on the character so fly starts from where you are
    controls.target.set(charPos.x, charPos.y + 2, charPos.z);
    controls.update();
  }
}
document.getElementById('modeToggle').addEventListener('click', () => {
  setMode(mode === 'walk' ? 'fly' : 'walk');
});

// PERF-05: release GPU resources of a replaced model (quality switches
// reload the map; scene.remove alone leaks geometries/textures).
function disposeModel(root) {
  const seenTex = new Set();
  const seenMat = new Set();
  root.traverse((o) => {
    if (o.geometry) o.geometry.dispose();
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of mats) {
      if (!m || seenMat.has(m)) continue;
      seenMat.add(m);
      for (const key of Object.keys(m)) {
        const v = m[key];
        if (v && v.isTexture && !seenTex.has(v)) { seenTex.add(v); v.dispose(); }
      }
      m.dispose();
    }
  });
}

function onLoaded(gltf, name) {
  if (model) { scene.remove(model); disposeModel(model); }
  // DUAL-LOAD: a reload must also drop the atlas half.
  if (atlasModel) { scene.remove(atlasModel); disposeModel(atlasModel); atlasModel = null; atlasLoaded = false; }
  model = gltf.scene;
  model.userData.name = name;
  window.__pg.loadedGlb = name;
  model.traverse((o) => {
    if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; }
  });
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
  mergePatchGrey();
  buildGround();
  buildRaycastTargets();
  buildFogWalls();
  buildOuterCity();
  createFerry();
  spawnCharacter();
  createBench();
  createLamps();
  createCar();
  createBike();
  createStall();
  createRoom();
  createBed();
  createPet();
  createPierDeck();
  // road + collision data is baked for this map: reset on every load
  // (a different .glb must not inherit the old map's data), then
  // (re)activate if the model matches
  roadGrid = null; footGrid = null;
  camBoxes = null;
  loadRoadData();
  loadCamAABBs();
  setMode(mode); // apply the current mode to the fresh model
  // B: the map loaded — whatever quality was pending is no longer a crash
  lsDel('projectgo_oom_pending');
  document.getElementById('retry-row').style.display = 'none';
  startOnboarding(); // first visit only (flagged visits skip inside)
  // Bryce loads only after the map is done, on all devices: on mobile
  // the two big .glb parses must not spike memory at the same time
  // (iOS kills the tab), and on desktop the 59MB download should not
  // start before the user has even picked a quality.
  // NOTE: check `bryce` itself, not `bryce.group` — bryce is still null
  // here (that's the whole point of deferring), and reading
  // .group off null throws "null is not an object" on iPhone Safari.
  if (!bryce) loadBryce();
  // PERF-05: compile shaders now so the first frames do not hitch.
  renderer.compile(scene, camera);
}

function onError(err) {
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
  setStatus('載入中：' + name);
  showProgress(0);
  // B: mark the quality as "loading" — onLoaded clears it, so a flag
  // still set on the NEXT page load means this load crashed (OOM) and
  // the entry block downgrades the quality instead of retrying blind.
  const q = url.includes('_ulite') ? 'ulite' : url.includes('_lite') ? 'lite'
    : url.includes('full_tst_tile') ? 'full' : null;
  if (q) lsSet('projectgo_oom_pending', q);
  lastLoadAttempt = () => loadFromUrl(url, name);
  document.getElementById('retry-row').style.display = 'none';
  loader.load(url, (g) => onLoaded(g, name), (e) => {
    if (e.total > 0) showProgress(e.loaded / e.total);
  }, onError);
}

function loadFromFile(file) {
  // a file dropped before picking a quality: don't leave the map
  // loading behind the choice overlay
  const qc = document.getElementById('quality-choice');
  if (qc) qc.style.display = 'none';
  const mm = document.getElementById('main-menu');
  if (mm) mm.style.display = 'none';
  syncZoomLock();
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

// ---------- entry: ?model= URL, else main menu -> quality choice, else picker ----------
// Full (512² textures, ~1.9GB GPU memory) is too heavy for most devices,
// not just phones, so the player picks Lite or Full up front; Lite is the
// recommended default. Lite tries the ultra-lite map (128²) first when
// it exists in the repo, then lite (256²), then full.
const params = new URLSearchParams(location.search);

// L4 (2026-12-10): 深遠動線 — guided viewing route, camera only.
// No new geometry, no fog/exposure changes. Stops surveyed from
// roads.json centerline (Canton Road) + pier plaza, eye level
// (road surface + 2.5m). ?route=0 disables it (rollback).
// G advances, Esc exits, mode switch to walk exits.
const ROUTE_STOPS = [
  // [camX, camY, camZ, tgtX, tgtY, tgtZ, caption]
  [256, 9.9, 120, 256, 9.4, 800, '深遠動線 1/4 · 碼頭廣場 — 平遠開場：維港與天際線'],
  [-221.1, 10.3, -524.3, -209.1, 9.7, -459.3, '深遠動線 2/4 · 廣東道中段 — 夾景：天橋橫框，兩側樓宇夾出街景'],
  [-247.1, 10.2, -624.3, -231.1, 9.7, -569.3, '深遠動線 3/4 · 廣東道北段 — 轉角漏景：彎道一轉，天際線從樓隙露出'],
  [-221.1, 10.3, -524.3, -247.1, 9.7, -624.3, '深遠動線 4/4 · 回望 — 層疊深遠：樓群與天橋逐層退後'],
];
const ROUTE_ENABLED = params.get('route') !== '0';
function routeGo(i) {
  const s = ROUTE_STOPS[i];
  camera.position.set(s[0], s[1], s[2]);
  controls.target.set(s[3], s[4], s[5]);
  controls.update();
  routeIndex = i;
  showToast(s[6], 5000);
}
function routeNext() {
  if (!ROUTE_ENABLED || onboardActive) return;
  if (!routeActive) {
    setMode('fly');
    if (mode !== 'fly') return; // e.g. inRoom: fly refused
    routeActive = true;
    routeGo(0);
    return;
  }
  if (routeIndex + 1 < ROUTE_STOPS.length) { routeGo(routeIndex + 1); return; }
  exitRoute();
}
function exitRoute() {
  if (!routeActive) return;
  routeActive = false;
  routeIndex = -1;
  setMode('walk');
  showToast('深遠動線結束', 2500);
}
if (ROUTE_ENABLED) document.getElementById('routeBtn').addEventListener('click', () => routeNext());
else document.getElementById('routeBtn').style.display = 'none';
// Measurement / debug hook.
window.__pgRoute = {
  get stops() { return ROUTE_STOPS.length; },
  get index() { return routeIndex; },
  get active() { return routeActive; },
  get enabled() { return ROUTE_ENABLED; },
  next: () => routeNext(),
  exit: () => exitRoute(),
};
const modelParam = params.get('model');
function tryCandidates(candidates) {
  (function tryNext(i) {
    if (i >= candidates.length) { setStatus('尚未載入模型，請選擇 full_tst_tile.glb'); return; }
    // Probe with a 1-byte Range GET, NOT HEAD: R2's CORS rules only
    // cover GET, so a cross-origin HEAD gets no Access-Control-Allow-Origin
    // and the fetch rejects even though the file exists (this broke the
    // R2 switch in build -8). Range is a CORS-safelisted header, so this
    // stays a simple request; R2 answers 206 + ACAO.
    fetch(candidates[i], { headers: { Range: 'bytes=0-0' } }).then((r) => {
      if (r.ok) loadFromUrl(candidates[i], candidates[i].split('/').pop());
      else tryNext(i + 1);
    }).catch(() => tryNext(i + 1));
  })(0);
}
const choiceEl = document.getElementById('quality-choice');
const mainMenuEl = document.getElementById('main-menu');
// B: did the last visit die mid-load? Downgrade one step (Full->Lite->
// ulite) and say so; ulite has nowhere to go, so it just warns.
// Copy is provisional (instruction doc: 提示文案再定).
const oomPending = lsGet('projectgo_oom_pending');
const oomTarget = oomPending === 'full' ? 'lite' : oomPending === 'lite' ? 'ulite' : null;
const oomNoteEl = document.getElementById('oom-note');
if (oomTarget) {
  oomNoteEl.textContent = oomPending === 'full'
    ? '上次載入 Full 時瀏覽器崩潰了，這次自動改用 Lite。'
    : '上次載入 Lite 時瀏覽器崩潰了，這次自動改用超輕量版。';
  oomNoteEl.style.display = '';
} else if (oomPending === 'ulite') {
  oomNoteEl.textContent = '上次連最輕的畫質也載入失敗，請重試，或換一部裝置再試。';
  oomNoteEl.style.display = '';
}
// principle 2 (auto-Lite): weak devices skip the quality choice and
// go straight to Lite — asking a phone user to pick Full is how the
// tab gets killed. deviceMemory is Chrome-only; elsewhere the game's
// own mobile definition decides.
function shouldAutoLite() {
  try {
    if (typeof navigator.deviceMemory === 'number') return navigator.deviceMemory <= 4;
  } catch (e) { /* ignore */ }
  return isMobile;
}
function loadRecovery(target) {
  const file = target === 'lite' ? R2_BASE + '/lite-ktx2-fixed.glb' : R2_BASE + '/full_tst_tile_ulite.glb';
  loadFromUrl(file, file.split('/').pop());
}
if (modelParam) {
  // direct load: skip the main menu AND the quality choice
  mainMenuEl.style.display = 'none';
  choiceEl.style.display = 'none';
  loadFromUrl(modelParam, modelParam.split('/').pop());
} else if (params.get('dual') !== '0') {
  // DUAL-LOAD (default): skip the menus and load
  // terrain-only.glb + the atlas building file. ?dual=0 restores the
  // original main-menu flow; ?model=<file> loads a single file instead.
  mainMenuEl.style.display = 'none';
  choiceEl.style.display = 'none';
  loadDual();
} else {
  setStatus('請選擇畫質：Lite 或 Full');
  // main menu first: start -> (recovery / auto-Lite / quality choice) -> load
  document.getElementById('menu-start').addEventListener('click', () => {
    mainMenuEl.style.display = 'none';
    if (oomTarget) { choiceEl.style.display = 'none'; loadRecovery(oomTarget); syncZoomLock(); return; }
    if (shouldAutoLite()) {
      choiceEl.style.display = 'none';
      showToast('已自動選擇輕量畫質', 3000);
      tryCandidates([R2_BASE + '/ulite-ktx2-fixed.glb', R2_BASE + '/full_tst_tile_ulite.glb', R2_BASE + '/lite-ktx2-fixed.glb', R2_BASE + '/full_tst_tile.glb']);
      syncZoomLock();
      return;
    }
    choiceEl.style.display = 'flex';
    syncZoomLock();
  });
  document.getElementById('qc-lite').addEventListener('click', () => {
    choiceEl.style.display = 'none';
    tryCandidates([R2_BASE + '/ulite-ktx2-fixed.glb', R2_BASE + '/full_tst_tile_ulite.glb', R2_BASE + '/lite-ktx2-fixed.glb', R2_BASE + '/full_tst_tile.glb']);
    syncZoomLock();
  });
  document.getElementById('qc-full').addEventListener('click', () => {
    choiceEl.style.display = 'none';
    tryCandidates([R2_BASE + '/full-ktx2-fixed.glb', R2_BASE + '/full_tst_tile.glb']);
    syncZoomLock();
  });
}
// retry button (principle 1): re-runs the last map load
document.getElementById('retryLoad').addEventListener('click', () => {
  if (lastLoadAttempt) lastLoadAttempt();
});
// onboarding mechanism B: before the route is done, five of the seven
// menu items are greyed + locked (still visible — the player sees the
// whole game); tapping one explains instead of doing nothing. The
// toast sits under the menu overlay (z 11 vs 30), so the explanation
// goes into an inline note.
(function lockMenuItems() {
  if (lsGet('projectgo_onboarding_done') === '1') return;
  const noteEl = document.getElementById('menu-lock-note');
  document.querySelectorAll('[data-onboard-lock]').forEach((li) => {
    li.classList.add('locked');
    const tag = document.createElement('span');
    tag.className = 'lock-tag';
    tag.textContent = ' 🔒 完成新手引導後解鎖';
    li.appendChild(tag);
    li.addEventListener('click', () => {
      noteEl.textContent = '🔒 這項要完成新手引導才解鎖——開始探索後跟著引導走完 4 站就解鎖。';
      noteEl.style.display = '';
    });
  });
})();

// rigged character: loaded in onLoaded, after the map is done
// (see there) — never before the user picks a quality.

// ---------- file picker + drag & drop ----------
// (the file picker button lives in the settings screen now — the HUD
// shortcut was removed 2026-11-23 to declutter the HUD)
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

// reset view: settings screen button (the HUD shortcut was removed
// 2026-11-23 to declutter the HUD). Inside the room it resets to the
// room centre — it must NOT teleport the player back to the plaza
// (spawnCharacter clears inRoom, so the room case stays separate).
function resetView() {
  if (!model) return;
  if (inRoom && roomCenter) {
    charPos.set(roomCenter.x, ROOM_Y, roomCenter.z);
    charYaw = Math.PI; // face north (window), same as entering
    charGroup.position.copy(charPos);
    charGroup.rotation.y = charYaw;
    if (bryce) { bryce.group.position.copy(charPos); bryce.group.rotation.y = charYaw; }
    _prevPos.copy(charPos);
    camYaw = 0;
    camPitch = 0.2;
    camDist = 3;
    updateWalkCamera();
    return;
  }
  if (mode === 'walk') spawnCharacter();
  else frameModel();
}

// shadow on/off (helps diagnose fill-rate / GPU bottlenecks). Toggled
// from the settings screen (the HUD shortcut was removed 2026-11-23).
let shadowsOn = !isMobile;
// shadowsUserSet: once the player toggles it by hand, the resize
// re-evaluation stops overriding their choice with the mobile default.
let shadowsUserSet = false;
function setShadows(on) {
  shadowsOn = on;
  renderer.shadowMap.enabled = shadowsOn;
  sun.castShadow = shadowsOn;
  scene.traverse((o) => { if (o.isMesh && o.material) o.material.needsUpdate = true; });
}

// C-4 phase 1: runtime FPS throttling. One-way degrade only (never
// upgrades back, so it cannot oscillate): level 1 drops pixelRatio to
// 1, level 2 turns shadows off. Steps that are already at their floor
// (mobile starts at pixelRatio 1 with shadows off) are skipped without
// a toast. Far-view culling is parked until measurements prove the far
// view is the bottleneck (Muse review, 2026-11-25).
let throttleLevel = 0;
let lowFpsTime = 0;
let throttleCooldown = 0;
let lastFps = null;
let lastFrameMs = null;
let lastFpsWindowMs = null;
function throttleActive() {
  if (!model || inRoom || pauseOpen || settingsOpen) return false;
  return [mainMenuEl, choiceEl, pauseMenuEl, settingsMenuEl, dressupMenuEl]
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
function updateFpsThrottle(fps, windowSeconds) {
  if (throttleCooldown > 0) throttleCooldown = Math.max(0, throttleCooldown - windowSeconds);
  if (!throttleActive() || throttleLevel >= 2) { lowFpsTime = 0; return; }
  if (fps < 25) {
    lowFpsTime += windowSeconds;
    if (lowFpsTime >= 5 && throttleCooldown <= 0) degradeForFps();
  } else {
    lowFpsTime = 0;
  }
}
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

// which GPU is the browser actually using? (dual-GPU laptops often run
// Chrome on the integrated GPU, which is the #1 cause of low FPS here)
const gl = renderer.getContext();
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
let gpuName = '未知';
try {
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  if (ext) gpuName = parseGpuName(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL));
} catch (e) { /* ignore */ }

// ---------- Star Ferry (procedural, sails TST <-> Central) ----------
// The classic green-hulled double-decker, built from primitives. It
// runs the real Star Ferry route: TST pier (by the spawn) straight
// south across the harbour to the Central waterfront (just north of
// the procedural skyline strip), dwells 5s, turns, and comes back.
// Speed is ~15 m/s — a real crossing takes ~8 min, too slow to watch.
// Berth offsets are tuned for the 2-tile TST map (sz = 1200).
let ferry = null;

function createFerry() {
  if (ferry) scene.remove(ferry.group);
  if (ferry && ferry.wake) scene.remove(ferry.wake);
  const g = new THREE.Group();
  const mat = (c, r = 0.6) => new THREE.MeshStandardMaterial({ color: c, roughness: r });
  const green = mat(0x1f6b3a), white = mat(0xe8e8e8), dark = mat(0x1c2733, 0.3), black = mat(0x1a1a1a);
  // hull: extruded plan (rectangle + pointed bow), 32m long, 8m wide.
  // The shape's -y is the bow so that after the -90° X rotation the
  // bow points +z (forward) and the extrusion becomes the height.
  const s = new THREE.Shape();
  s.moveTo(-4, 15); s.lineTo(4, 15); s.lineTo(4, -10); s.lineTo(0, -17); s.lineTo(-4, -10);
  s.closePath();
  const hull = new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: 3, bevelEnabled: false }), green);
  hull.rotation.x = -Math.PI / 2;
  g.add(hull);
  const box = (w, h, d, m, x, y, z) => {
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
    b.position.set(x, y, z); g.add(b); return b;
  };
  box(7.4, 2.2, 26, white, 0, 4.1, -1);      // main deck
  box(7, 2, 20, white, 0, 6.2, -2);          // upper deck
  box(4, 1.8, 3.5, white, 0, 8.1, 6);        // wheelhouse
  box(0.1, 0.9, 24, dark, -3.75, 4.1, -1);   // main-deck windows, port
  box(0.1, 0.9, 24, dark, 3.75, 4.1, -1);    // main-deck windows, starboard
  box(0.1, 0.9, 18, dark, -3.55, 6.2, -2);   // upper-deck windows, port
  box(0.1, 0.9, 18, dark, 3.55, 6.2, -2);    // upper-deck windows, starboard
  box(3.6, 0.9, 0.1, dark, 0, 8.3, 7.8);     // wheelhouse front windows
  const funnel = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 3, 12), black);
  funnel.position.set(0, 8.7, -6); g.add(funnel);
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 3, 6), black);
  mast.position.set(0, 10.5, 6); g.add(mast);
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  // wake: a flat foam trail on the water behind the stern. Scene-level
  // (not a child of the group) so it stays flat while the ferry bobs.
  const wc = document.createElement('canvas'); wc.width = 128; wc.height = 256;
  const wctx = wc.getContext('2d');
  // Bright at the canvas bottom (v=0 = the end nearest the ferry after
  // the flat rotation), fading along the trail.
  const vg = wctx.createLinearGradient(0, 256, 0, 0);
  vg.addColorStop(0, 'rgba(255,255,255,0.9)');
  vg.addColorStop(0.5, 'rgba(255,255,255,0.35)');
  vg.addColorStop(1, 'rgba(255,255,255,0)');
  wctx.fillStyle = vg; wctx.fillRect(0, 0, 128, 256);
  wctx.globalCompositeOperation = 'destination-in';
  const hg = wctx.createLinearGradient(0, 0, 128, 0);
  hg.addColorStop(0, 'rgba(255,255,255,0)');
  hg.addColorStop(0.25, 'rgba(255,255,255,1)');
  hg.addColorStop(0.75, 'rgba(255,255,255,1)');
  hg.addColorStop(1, 'rgba(255,255,255,0)');
  wctx.fillStyle = hg; wctx.fillRect(0, 0, 128, 256);
  const wakeMat = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(wc), transparent: true, opacity: 0, depthWrite: false });
  const wakeGeo = new THREE.PlaneGeometry(12, 50);
  wakeGeo.rotateX(-Math.PI / 2);
  const wake = new THREE.Mesh(wakeGeo, wakeMat);
  wake.position.y = 1.56; // just above the water plane (y=1.5)
  wake.visible = false;
  scene.add(wake);
  const sz = modelSize.z;
  ferry = {
    group: g, wake, wakeMat, x: 270, zTST: sz / 2 - 280, zCEN: sz / 2 + 660,
    s: 0, dir: 1, dwell: 3, yaw: 0
  };
  g.position.set(270, 1.35, ferry.zTST);
  scene.add(g);
}

function updateFerry(dt, t) {
  if (!ferry) return;
  const f = ferry;
  const routeLen = f.zCEN - f.zTST;
  let speed = 0; // 0 while dwelling at a pier
  if (f.dwell > 0) {
    f.dwell -= dt;
    // turn around smoothly during the dwell
    const targetYaw = f.dir > 0 ? 0 : Math.PI;
    let d = targetYaw - f.yaw;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    f.yaw += d * Math.min(1, dt * 2);
    if (f.dwell <= 0) f.yaw = targetYaw;
  } else {
    // ease speed near the piers (slow within 150m of either end)
    const z = f.zTST + f.s * routeLen;
    const distEnd = f.dir > 0 ? f.zCEN - z : z - f.zTST;
    speed = 15 * Math.min(1, Math.max(0.15, distEnd / 150));
    f.s += f.dir * speed * dt / routeLen;
    if (f.s >= 1) { f.s = 1; f.dir = -1; f.dwell = 5; }
    if (f.s <= 0) { f.s = 0; f.dir = 1; f.dwell = 5; }
  }
  const z = f.zTST + f.s * routeLen;
  f.group.position.set(f.x, 1.35 + Math.sin(t * 0.7) * 0.1, z);
  f.group.rotation.y = f.yaw;
  f.group.rotation.z = Math.sin(t * 0.5) * 0.01;
  f.group.rotation.x = Math.sin(t * 0.6 + 1) * 0.008;
  // wake trails 40m behind the stern, flat on the water; fades with speed
  const fwdX = Math.sin(f.yaw), fwdZ = Math.cos(f.yaw);
  f.wake.position.set(f.x - fwdX * 40, 1.56, z - fwdZ * 40);
  f.wake.rotation.y = f.yaw;
  const wakeTarget = 0.5 * (speed / 15);
  f.wakeMat.opacity += (wakeTarget - f.wakeMat.opacity) * Math.min(1, dt * 2);
  f.wake.visible = f.wakeMat.opacity > 0.01;
}

// ---------- UI collapse ----------
// The HUD panel (title, stats, status, buttons) and the help line can be
// hidden for a clean view; nav HUD, touch controls, prompts and toast stay.
// HUD starts expanded on all devices (uyu 2026-11-23: 預設不要收起 —
// it's the only way to reach the interaction buttons on mobile); a
// one-time toast in onLoaded tells mobile users how to collapse it.
// Collapsing only hides elements — keyboard controls and button handlers
// keep working, and labels update normally while hidden.
let uiCollapsed = false;
const uiToggleBtn = document.getElementById('uiToggle');
function setUICollapsed(c) {
  uiCollapsed = c;
  document.body.classList.toggle('ui-collapsed', c);
  uiToggleBtn.textContent = c ? '☰' : '✕';
}
uiToggleBtn.addEventListener('click', () => setUICollapsed(!uiCollapsed));
setUICollapsed(false);

// ---------- input + animation ----------
const keys = {};
window.addEventListener('keydown', (e) => {
  if (e.code === 'Space') e.preventDefault(); // Space = fly up (also avoids triggering focused buttons)
  keys[e.code] = true;
  // martial arts (J/K/L) — fire once per press, not on hold
  if (!e.repeat) {
    if (e.code === 'KeyJ') startAction('punch');
    else if (e.code === 'KeyK') startAction('kick');
    else if (e.code === 'KeyL') startAction('combo');
    else if (e.code === 'KeyE') tryInteract(); // E is contextual: nearest in-range interaction wins (bench / stall / bed); already asleep or seated exits first
    else if (e.code === 'KeyF') toggleVehicle();
    else if (e.code === 'KeyT') drinkWater();
    else if (e.code === 'KeyH') setUICollapsed(!uiCollapsed);
    else if (e.code === 'KeyG') routeNext();
    else if (e.code === 'Escape') { if (routeActive) exitRoute(); else if (dressupOpen) closeDressUp(); else if (settingsOpen) closeSettings(); else if (eventCardOpen) dismissEventCard(); else setPauseMenu(!pauseOpen); }
  }
});
window.addEventListener('keyup', (e) => { keys[e.code] = false; });
// PERF-04: clear held keys on focus loss so movement cannot stick.
const clearKeys = () => { for (const k in keys) keys[k] = false; };
window.addEventListener('blur', clearKeys);
document.addEventListener('visibilitychange', () => { if (document.hidden) clearKeys(); });
// a clicked button keeps keyboard focus, which can swallow later
// keypresses (2026-11-23 browser test: A/D stopped working after
// clicking a HUD button until the canvas was clicked again). Drop
// focus right after any button click — the game reads keys from
// the window, not from focused controls.
document.addEventListener('click', (e) => {
  const b = e.target && e.target.closest ? e.target.closest('button') : null;
  if (b) b.blur();
});

// ---------- in-game menu (Esc / 選單 button) ----------
// v1 does not pause the render loop (the ferry keeps sailing): the
// overlay covers the screen and blocks game input, and with no input
// the character just stands still.
const pauseMenuEl = document.getElementById('pause-menu');
let pauseOpen = false;
function setPauseMenu(open) {
  if (open) {
    // never open over the start screens (main menu / quality choice)
    if (getComputedStyle(mainMenuEl).display !== 'none' ||
        getComputedStyle(choiceEl).display !== 'none') return;
    for (const k in keys) keys[k] = false; // stop any held movement
  }
  pauseOpen = open;
  pauseMenuEl.style.display = open ? 'flex' : 'none';
  syncZoomLock();
}
document.getElementById('pause-resume').addEventListener('click', () => setPauseMenu(false));
document.getElementById('pause-restart').addEventListener('click', () => location.reload());
// Back to the homepage (root index.html): the demo lives under /tst/,
// so a plain relative ../ lands on the homepage with no query string.
// The homepage only forwards to /tst/ when a demo parameter is present,
// so this cannot loop back here.
document.getElementById('pause-home').addEventListener('click', () => { location.href = '../'; });
document.getElementById('menuBtn').addEventListener('click', () => setPauseMenu(!pauseOpen));

// ---------- settings screen ----------
// Opened from the pause menu only (in-game, z 32, above it); the back
// button (or Esc) returns straight to the game (test 11⑧ — returning
// to the pause menu first forced an extra 繼續遊戲 tap every time).
// Pre-game settings were removed 2026-11-23 (user: nothing in here is usable before the game
// starts) — the main menu has no 設定 button any more. The three
// toggles share one state variable each with the HUD buttons (shadowsOn
// / nightMode / navMode): toggling here calls the same setters, so the
// HUD text updates at once; opening the screen re-reads the variables,
// so HUD toggles made while it was closed show up correctly.
const settingsMenuEl = document.getElementById('settings-menu');
let settingsOpen = false;
function syncSettingsUI() {
  document.querySelector('#set-shadow .set-val').textContent = shadowsOn ? '開' : '關';
  document.querySelector('#set-night .set-val').textContent = nightMode ? '開' : '關';
  document.querySelector('#set-autolight .set-val').textContent = lightingAuto ? '開' : '關';
  document.querySelector('#set-nav .set-val').textContent = navMode ? '開' : '關';
  syncRoomButton();
  syncDressUpUI();
}
function openSettings() {
  setPauseMenu(false);
  syncSettingsUI();
  settingsOpen = true;
  settingsMenuEl.style.display = 'flex';
  syncZoomLock();
}
function closeSettings() {
  // straight back to the game: the pause menu is already closed
  // (openSettings closes it), so there is nothing to return to
  settingsOpen = false;
  settingsMenuEl.style.display = 'none';
  syncZoomLock();
}
document.getElementById('pause-settings').addEventListener('click', () => openSettings());
document.getElementById('settings-back').addEventListener('click', closeSettings);
document.getElementById('set-shadow').addEventListener('click', () => { shadowsUserSet = true; setShadows(!shadowsOn); syncSettingsUI(); });
document.getElementById('set-night').addEventListener('click', () => { setNightMode(!nightMode); syncSettingsUI(); });
document.getElementById('set-autolight').addEventListener('click', () => { lightingAuto = !lightingAuto; if (lightingAuto) applySolarLighting(); syncSettingsUI(); });
document.getElementById('set-nav').addEventListener('click', () => { setNavMode(!navMode); syncSettingsUI(); });
document.getElementById('set-reset').addEventListener('click', resetView);
document.getElementById('set-pick').addEventListener('click', () => fileInput.click());

// ---------- dress-up (settings) — PATCH FRAGMENT, not a module ----------
// Paste into harbour-city-demo.html's module script, AFTER the
// settings-screen listeners (see patch.md step D1). References the main
// file's globals (bryce, showToast) and the .swatch buttons added to
// #settings-menu (patch.md step D2).
//
// .glb facts (verified from bryce_animated.glb JSON, see
// glb-inspection.md): 2 materials total — Ch42_Hair (hair + eyelashes)
// and Ch42_Body (body + shirt + shorts + sneakers). Shirt and Shorts
// SHARE Ch42_Body with the body, so each mesh's material must be cloned
// once before tinting, or the whole body changes color.
// Mesh node names: Ch42_Shirt, Ch42_Shorts (getObjectByName on
// bryce.group). Tinting drops the texture map (map = null) and sets a
// flat colour: the shirt texture is red, so a multiply tint could never
// produce the chosen colour. Without a saved tint, a reload restores
// the original textured look.
// Persisted in localStorage (projectgo_shirt_tint /
// projectgo_shorts_tint): a reload keeps the picked colours.

// null = no tint picked yet / nothing saved: Bryce keeps his original
// textured look (red shirt, blue jeans). A tint only applies after the
// user picks a swatch — previously these defaulted to 0xffffff and
// loadBryce's re-apply call tinted Bryce flat white on every load (VM
// check 2026-11-23: Bryce spawned white/grey instead of red/blue).
const SHIRT_TINT_KEY = 'projectgo_shirt_tint';
const SHORTS_TINT_KEY = 'projectgo_shorts_tint';
function loadTint(key) {
  const v = lsGet(key);
  if (v === null || v === '') return null;
  const n = Number(v);
  return Number.isInteger(n) && n >= 0 && n <= 0xffffff ? n : null;
}
let shirtTint = loadTint(SHIRT_TINT_KEY);
let shortsTint = loadTint(SHORTS_TINT_KEY);

function tintBryceMesh(nodeName, hex) {
  if (!bryce) return false;
  const mesh = bryce.group.getObjectByName(nodeName);
  if (!mesh || !mesh.isMesh || Array.isArray(mesh.material)) return false;
  // clone once per mesh (see header: the material is shared with Body)
  if (!mesh.material.userData.dressupCloned) {
    mesh.material = mesh.material.clone();
    mesh.material.userData.dressupCloned = true;
    // the shirt/shorts textures are coloured (Bryce's shirt is red), so
    // a multiply tint can never produce the chosen colour (red x blue
    // can't make blue) — drop the map so the colour shows true (flat)
    mesh.material.map = null;
    mesh.material.needsUpdate = true;
  }
  mesh.material.color.set(hex);
  return true;
}

function applyDressUp() {
  if (!bryce) return;
  if (shirtTint !== null) tintBryceMesh('Ch42_Shirt', shirtTint);
  if (shortsTint !== null) tintBryceMesh('Ch42_Shorts', shortsTint);
}

function syncDressUpUI() {
  document.querySelectorAll('.swatch').forEach((b) => {
    const want = b.dataset.part === 'shirt' ? shirtTint : shortsTint;
    b.classList.toggle('active', Number(b.dataset.color) === want);
  });
}

document.querySelectorAll('.swatch').forEach((b) => {
  b.addEventListener('click', () => {
    if (!bryce) { showToast('角色尚未載入', 2000); return; }
    const hex = Number(b.dataset.color);
    if (b.dataset.part === 'shirt') shirtTint = hex;
    else shortsTint = hex;
    lsSet(b.dataset.part === 'shirt' ? SHIRT_TINT_KEY : SHORTS_TINT_KEY, String(hex));
    applyDressUp();
    syncDressUpUI();
  });
});

// ---------- dress-up panel (in the room wardrobe) ----------
// A moved the swatches out of settings into their own overlay, opened
// from the wardrobe in the personal room (E / context button).
const dressupMenuEl = document.getElementById('dressup-menu');
let dressupOpen = false;
function openDressUp() {
  if (!bryce) { showToast('角色尚未載入', 2000); return; }
  syncDressUpUI();
  dressupOpen = true;
  dressupMenuEl.style.display = 'flex';
  syncZoomLock();
}
function closeDressUp() {
  dressupOpen = false;
  dressupMenuEl.style.display = 'none';
  syncZoomLock();
}
document.getElementById('dressup-close').addEventListener('click', closeDressUp);

// ---------- D: pinch-zoom lock ----------
// In-game the viewport stays locked (maximum-scale=1) so a stray
// pinch never zooms the game away; on any menu screen the lock lifts
// so the player can zoom the text. One function re-reads which
// overlays are visible, called on every open/close transition.
const viewportMeta = document.getElementById('viewport-meta');
const VIEWPORT_LOCKED = 'width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no';
const VIEWPORT_FREE = 'width=device-width, initial-scale=1, maximum-scale=5, user-scalable=yes';
function syncZoomLock() {
  const anyMenuOpen = [mainMenuEl, choiceEl, pauseMenuEl, settingsMenuEl, dressupMenuEl]
    .some((el) => el && getComputedStyle(el).display !== 'none');
  viewportMeta.setAttribute('content', anyMenuOpen ? VIEWPORT_FREE : VIEWPORT_LOCKED);
}
syncZoomLock(); // main menu is up at load: start unlocked

// ---------- touch controls (mobile) ----------
// Virtual joystick (bottom-left) moves the character; drag anywhere else
// on the screen rotates the camera (the pointer handlers above already
// cover touch). Buttons: hold 跑 to run, 升 to fly up, 降 to descend.
const joy = { x: 0, y: 0, active: false, id: null };
let touchRun = false, touchFlyUp = false, touchFlyDown = false;
const joyEl = document.getElementById('joy');
const joyKnob = document.getElementById('joy-knob');
const JOY_RADIUS = 44; // px the knob can travel from centre
function joyMove(e) {
  const r = joyEl.getBoundingClientRect();
  const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  let dx = e.clientX - cx, dy = e.clientY - cy;
  const len = Math.hypot(dx, dy);
  if (len > JOY_RADIUS) { dx *= JOY_RADIUS / len; dy *= JOY_RADIUS / len; }
  joyKnob.style.transform = 'translate(calc(-50% + ' + dx + 'px), calc(-50% + ' + dy + 'px))';
  // dead zone ~15% so a resting thumb doesn't drift the character
  const nx = dx / JOY_RADIUS, ny = dy / JOY_RADIUS;
  if (Math.hypot(nx, ny) < 0.15) { joy.x = 0; joy.y = 0; }
  else { joy.x = nx; joy.y = ny; }
}
function joyEnd(e) {
  if (e.pointerId !== joy.id) return;
  joy.active = false; joy.id = null; joy.x = 0; joy.y = 0;
  joyKnob.style.transform = 'translate(-50%, -50%)';
}
joyEl.addEventListener('pointerdown', (e) => {
  if (joy.active) return;
  joy.active = true; joy.id = e.pointerId;
  joyEl.setPointerCapture(e.pointerId);
  joyMove(e);
});
joyEl.addEventListener('pointermove', (e) => { if (joy.active && e.pointerId === joy.id) joyMove(e); });
joyEl.addEventListener('pointerup', joyEnd);
joyEl.addEventListener('pointercancel', joyEnd);

function holdButton(id, set) {
  const el = document.getElementById(id);
  el.addEventListener('pointerdown', (e) => { e.preventDefault(); set(true); el.classList.add('on'); });
  const off = () => { set(false); el.classList.remove('on'); };
  el.addEventListener('pointerup', off);
  el.addEventListener('pointercancel', off);
  el.addEventListener('pointerleave', off);
}
holdButton('btn-run', (v) => { touchRun = v; });
holdButton('btn-up', (v) => { touchFlyUp = v; });
holdButton('btn-down', (v) => { touchFlyDown = v; });

// 升／降 are the mobile Space/Ctrl and only do anything in walk mode
// (updateWalk reads touchFlyUp/touchFlyDown; fly mode is OrbitControls
// and never reads them). Show them in walk mode, hide them in fly mode
// so they never sit on screen as dead buttons; hiding also clears any
// held state so a stuck flag can't re-trigger flying on mode switch.
function syncTouchFlyButtons() {
  const show = mode === 'walk';
  for (const id of ['btn-up', 'btn-down']) {
    const el = document.getElementById(id);
    if (el) el.style.display = show ? '' : 'none';
  }
  if (!show) {
    touchFlyUp = false; touchFlyDown = false;
    for (const id of ['btn-up', 'btn-down']) {
      const el = document.getElementById(id);
      if (el) el.classList.remove('on');
    }
  }
}
syncTouchFlyButtons();

const clock = { elapsedTime: 0, _last: performance.now() / 1000, getDelta() { const now = performance.now() / 1000; const dt = now - this._last; this._last = now; this.elapsedTime += dt; return dt; } }; // PERF-07: THREE.Clock deprecated in r183
let frames = 0, fpsTime = 0;
const UP = new THREE.Vector3(0, 1, 0);

let flying = false;

// ---------- martial arts (procedural moves on the character) ----------
// The boss wants martial-arts moves as animated models — first try on
// the little character, driven by code (no animation files). Each move
// is a timeline of limb poses; the body plants its feet while striking.
const MOVES = {
  punch: { dur: 0.5 }, // right straight punch
  kick: { dur: 0.7 },  // right front kick
  combo: { dur: 1.8 }  // left punch, right punch, right kick
};
let action = null; // { name, t0 }
function startAction(name) {
  if (mode !== 'walk' || flying) return;
  if (sitState !== 'stand') return; // no martial arts while sitting down
  if (carState !== 'none') return; // no martial arts while in the car
  if (bikeState !== 'none') return; // no martial arts while riding
  if (sleepState !== 'awake') return; // no martial arts while asleep
  // rigged character: play the Mixamo clip instead of the procedural pose
  if (bryce) {
    if (name === 'punch') playOneShot(bryce.clips['CrossPunch'] ? 'CrossPunch' : 'Punching');
    else if (name === 'kick') playOneShot('Kicking');
    else if (name === 'combo') {
      if (bryce.clips['ComboPunch']) playOneShot('ComboPunch');
      else playOneShot('Punching', () => playOneShot('Punching', () => playOneShot('Kicking')));
    }
    return;
  }
  if (action) return;
  action = { name, t0: clock.elapsedTime };
}
function actionPose(now) {
  // returns limb/body overrides for the active move, or null
  if (!action) return null;
  const p = (now - action.t0) / MOVES[action.name].dur;
  if (p >= 1) { action = null; return null; }
  const bump = (a, b) => { // smooth 0→1→0 over the phase [a, b]
    if (p < a || p > b) return 0;
    return Math.sin((p - a) / (b - a) * Math.PI);
  };
  const pose = { armL: 0, armR: 0, legL: 0, legR: 0, bodyX: 0, bodyY: 0 };
  if (action.name === 'punch') {
    const b = bump(0, 1);
    pose.armR = -1.4 * b; pose.bodyY = 0.35 * b; pose.bodyX = 0.08 * b;
  } else if (action.name === 'kick') {
    const b = bump(0, 1);
    pose.legR = -1.2 * b; pose.bodyX = -0.18 * b;
    pose.armL = -0.9 * b; pose.armR = -0.9 * b; // guard up for balance
  } else { // combo: left punch, right punch, right kick
    pose.armL = -1.4 * bump(0, 0.3); pose.bodyY = 0.35 * bump(0, 0.3);
    pose.armR = -1.4 * bump(0.3, 0.6); pose.bodyY += -0.35 * bump(0.3, 0.6);
    const kb = bump(0.62, 0.95);
    pose.legR = -1.2 * kb; pose.bodyX = -0.18 * kb;
    pose.armL = pose.armL || -0.9 * kb; pose.armR = pose.armR || -0.9 * kb;
  }
  return pose;
}

// ---------- Mixamo character (Bryce, rigged + mocap clips) ----------
// Replaces the procedural character once loaded; the procedural one
// stays as a fallback if the file is missing (e.g. before it is pushed
// to the repo). Clips: Idle/Walking/Running (locomotion), Punching/
// Kicking (martial arts, J/K/L), Entering Car/Exiting Car/Driving
// (car, F), Sitting/Sitting Idle/Stand Up (bench, E), Drinking (T),
// Eating (stall, E), Sleeping (bed, E), Riding (bike, F).
let bryce = null; // { group, mixer, clips, loco, oneShot, current }
function loadBryce() {
  loader.load(R2_BASE + '/bryce_animated_xbot_batch_a.glb', (g) => {
    const group = g.scene;
    group.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    const mixer = new THREE.AnimationMixer(group);
    const clips = {};
    for (const c of g.animations) clips[c.name] = c;
    bryce = { group, mixer, clips, loco: null, oneShot: null, current: null,
      spine: group.getObjectByName('mixamorigSpine'), rideLean: 0,
      spines: [group.getObjectByName('mixamorigSpine'), group.getObjectByName('mixamorigSpine1'), group.getObjectByName('mixamorigSpine2')],
      armL: group.getObjectByName('mixamorigLeftArm'), foreL: group.getObjectByName('mixamorigLeftForeArm'), handL: group.getObjectByName('mixamorigLeftHand'),
      armR: group.getObjectByName('mixamorigRightArm'), foreR: group.getObjectByName('mixamorigRightForeArm'), handR: group.getObjectByName('mixamorigRightHand') };
    scene.add(group);
    charGroup.visible = false; // procedural character stands down
    playLoco('Idle');
    spawnNpcs();
    applyDressUp(); // re-apply any tint picked before Bryce finished loading
    console.log('Bryce loaded, clips:', Object.keys(clips).join(', '));
  }, undefined, () => {
    console.warn('Bryce GLB not found, using procedural character');
  });
}
// Riding tuck + hand IK (EH98): the Riding clip is an upright pose —
// with the hips on the EH98 seat the hands float 0.606m above and
// 0.358m behind the grips (Blender-measured 2026-11-23; headless
// re-measured 2026-12-10: hand->grip 0.69m, delta (+0.60 up, -0.35
// behind)). Root cause of the ~0.35m residual after the old 0.65-rad
// spine lean: shoulder->grip was 0.66m while the arm's max reach is
// only 0.504m (upper 0.2735 + fore 0.2306) — elbow IK alone CANNOT
// close it; the shoulder has to move ~0.16m closer first. Fix is two
// parts: (1) deeper lean, 1.3 rad total, split 70/30 over Spine /
// Spine1 so no single joint kinks (head ends at y ~1.27, chest just
// above the tank hump at 1.02); (2) two-bone IK (shoulder + elbow)
// onto the Grip_L/R objects, pole down/out/back, so the hands land
// exactly on the grips (measured 0.000m, elbow flex ~37-41 deg).
// The Spine bones' local X is the lateral axis (rest rotation
// ~identity, parent chain rotates about X only), so a positive
// local-X rotation pitches the torso forward. Applied after
// mixer.update every frame; the mixer overwrites the bones each
// frame (all Riding arm/spine tracks vary across keyframes), so no
// reset is needed when not riding. Feet stay on the pegs (spine
// lean doesn't move the legs; foot->peg stays 0.15m).
const RIDE_LEAN_TOTAL = 1.3; // radians of forward spine bend while riding
const RIDE_LEAN_SPLIT = [0.7, 0.3, 0]; // Spine / Spine1 / Spine2 share
const _rideLeanQ = new THREE.Quaternion();
const _rideLeanAxis = new THREE.Vector3(1, 0, 0);
function applyRideLean(dt) {
  if (!bryce || !bryce.spine) return;
  const target = (bikeState === 'riding' && bryce.clips['Riding']) ? 1 : 0;
  bryce.rideLean += (target - bryce.rideLean) * Math.min(1, dt * 4);
  if (bryce.rideLean < 0.01) return;
  for (let i = 0; i < bryce.spines.length; i++) {
    const w = RIDE_LEAN_SPLIT[i];
    if (!w || !bryce.spines[i]) continue;
    _rideLeanQ.setFromAxisAngle(_rideLeanAxis, RIDE_LEAN_TOTAL * w * bryce.rideLean);
    bryce.spines[i].quaternion.multiply(_rideLeanQ);
  }
}
// Two-bone IK for the riding hands. Runs after applyRideLean, same
// frame, same no-reset deal as the lean (mixer rewrites the bones
// next frame). Targets are the Grip_L/R objects, so steering moves
// the hands with the bars. The elbow pole is down/out/back in bike
// space, rotated by the bike yaw. Weight follows rideLean, so the
// hands blend from the clip pose to the grips while mounting
// instead of snapping. At full steering lock one grip can sit just
// past max reach (~0.51m vs 0.504m) — that arm then goes straight
// toward the grip with ~0.02m residual instead of folding the elbow
// backwards. Skipped when the EH98 .glb (hence the grips) didn't
// load or the Riding clip is absent (old-glb Sitting Idle fallback).
const _ikS = new THREE.Vector3(), _ikE = new THREE.Vector3(), _ikW = new THREE.Vector3(), _ikT = new THREE.Vector3();
const _ikDir = new THREE.Vector3(), _ikPerp = new THREE.Vector3(), _ikElbow = new THREE.Vector3();
const _ikQ = new THREE.Quaternion(), _ikPQ = new THREE.Quaternion(), _ikWQ = new THREE.Quaternion();
const _ikVA = new THREE.Vector3(), _ikVB = new THREE.Vector3();
const _ikPoleL = new THREE.Vector3(), _ikPoleR = new THREE.Vector3();
const _ikGripL = new THREE.Vector3(), _ikGripR = new THREE.Vector3();
const _ikY = new THREE.Vector3(0, 1, 0);
function _ikRotateBoneWorld(bone, qDelta) {
  bone.parent.getWorldQuaternion(_ikPQ);
  bone.getWorldQuaternion(_ikWQ);
  _ikQ.copy(qDelta).multiply(_ikWQ);
  bone.quaternion.copy(_ikPQ.invert().multiply(_ikQ));
}
function _ikSolveArm(root, shoulder, elbow, wrist, target, pole, weight) {
  root.updateMatrixWorld(true);
  _ikS.setFromMatrixPosition(shoulder.matrixWorld);
  _ikE.setFromMatrixPosition(elbow.matrixWorld);
  _ikW.setFromMatrixPosition(wrist.matrixWorld);
  _ikT.copy(target);
  if (weight < 1) _ikT.lerp(_ikW, 1 - weight);
  const L1 = _ikS.distanceTo(_ikE), L2 = _ikE.distanceTo(_ikW);
  const rawD = _ikS.distanceTo(_ikT);
  const D = THREE.MathUtils.clamp(rawD, Math.abs(L1 - L2) + 0.001, (L1 + L2) * 0.999);
  const outOfReach = rawD > (L1 + L2) * 0.999;
  _ikDir.subVectors(_ikT, _ikS).normalize();
  const cosA = THREE.MathUtils.clamp((L1 * L1 + D * D - L2 * L2) / (2 * L1 * D), -1, 1);
  const a = L1 * cosA, h = L1 * Math.sqrt(Math.max(0, 1 - cosA * cosA));
  _ikPerp.copy(pole).addScaledVector(_ikDir, -pole.dot(_ikDir)).normalize();
  _ikElbow.copy(_ikS).addScaledVector(_ikDir, a).addScaledVector(_ikPerp, h);
  _ikQ.setFromUnitVectors(_ikVA.copy(_ikE).sub(_ikS).normalize(), _ikVB.copy(_ikElbow).sub(_ikS).normalize());
  if (_ikVA.dot(_ikVB) < 0.9999) _ikRotateBoneWorld(shoulder, _ikQ);
  root.updateMatrixWorld(true);
  _ikE.setFromMatrixPosition(elbow.matrixWorld);
  _ikW.setFromMatrixPosition(wrist.matrixWorld);
  if (outOfReach) {
    // target beyond reach: straighten the forearm along the upper arm
    _ikQ.setFromUnitVectors(_ikVA.copy(_ikW).sub(_ikE).normalize(), _ikVB.copy(_ikE).sub(_ikS).normalize());
  } else {
    _ikQ.setFromUnitVectors(_ikVA.copy(_ikW).sub(_ikE).normalize(), _ikVB.copy(_ikT).sub(_ikE).normalize());
  }
  if (_ikVA.dot(_ikVB) < 0.9999) _ikRotateBoneWorld(elbow, _ikQ);
  root.updateMatrixWorld(true);
}
function applyRideIK() {
  if (!bryce || !bryce.clips['Riding'] || !bike || !bike.eh98 || !bike.gripL || !bike.gripR) return;
  if (bryce.rideLean < 0.01) return;
  bike.group.updateMatrixWorld(true); // grips move with steering; matrices are from last render otherwise
  _ikGripL.setFromMatrixPosition(bike.gripL.matrixWorld);
  _ikGripR.setFromMatrixPosition(bike.gripR.matrixWorld);
  _ikPoleL.set(0.5, -1, -0.35).applyAxisAngle(_ikY, bike.yaw).normalize();
  _ikPoleR.set(-0.5, -1, -0.35).applyAxisAngle(_ikY, bike.yaw).normalize();
  _ikSolveArm(bryce.group, bryce.armL, bryce.foreL, bryce.handL, _ikGripL, _ikPoleL, bryce.rideLean);
  _ikSolveArm(bryce.group, bryce.armR, bryce.foreR, bryce.handR, _ikGripR, _ikPoleR, bryce.rideLean);
}
function bryceFadeTo(action, dur) {
  if (bryce.current === action) return;
  // Three.js deactivates an action once its weight fades to 0; a plain
  // play() cannot revive it (Idle stayed frozen at weight 0 = T-pose
  // after any one-shot). reset() clears the stale faded-out state first.
  if (!action.isRunning()) action.reset();
  if (bryce.current) bryce.current.crossFadeTo(action, dur, false);
  action.play();
  bryce.current = action;
}
function playLoco(name) {
  if (!bryce || !bryce.clips[name] || bryce.oneShot) return;
  const next = bryce.mixer.clipAction(bryce.clips[name]);
  next.setLoop(THREE.LoopRepeat);
  bryceFadeTo(next, 0.25);
  bryce.loco = next;
}
// One-shot transition clips must finish in 1-2s (user rule 2026-11-23):
// the raw Mixamo clips run 2-6s (Entering Car 5.50s, Exiting Car 5.83s),
// so play them faster instead of waiting. timeScale is computed from
// each clip's own duration, so newer clips get the same treatment
// automatically. The 'finished' event fires at the sped-up end, so the
// state machine follows with no other change.
// NOTE: timeScale must be set AFTER bryceFadeTo — its reset() restores
// timeScale to 1.
const ONE_SHOT_TARGET = { 'Entering Car': 1.0, 'Exiting Car': 1.0, 'Sitting Down': 1.0, 'Stand Up': 1.0,
  // Eating is a 6.03s clip, so 2.0s means 3x speed — fast, but the 1-2s
  // rule covers extra animations too; judge by playtest (slow it to
  // 2.5-3s if the hand-to-mouth reads as a blur)
  'Eating': 2.0 };
const ONE_SHOT_DEFAULT = 1.5;
function playOneShot(name, onDone) {
  if (!bryce || !bryce.clips[name] || bryce.oneShot) return false;
  const a = bryce.mixer.clipAction(bryce.clips[name]);
  a.reset();
  a.setLoop(THREE.LoopOnce);
  a.clampWhenFinished = true;
  bryceFadeTo(a, 0.15);
  const target = ONE_SHOT_TARGET[name] ?? ONE_SHOT_DEFAULT;
  a.timeScale = Math.max(1, bryce.clips[name].duration / target);
  bryce.oneShot = a;
  if (ATTACK_CLIPS.has(name)) checkNpcHits(); // attack one-shot: NPC hit check (see npc-combat)
  let finished = false;
  const finish = () => {
    if (finished) return;
    finished = true;
    clearTimeout(watchdog);
    bryce.mixer.removeEventListener('finished', done);
    bryce.oneShot = null;
    if (onDone) onDone();
    else if (bryce.loco) bryceFadeTo(bryce.loco, 0.2);
  };
  const done = (e) => {
    if (e.action !== a) return;
    finish();
  };
  bryce.mixer.addEventListener('finished', done);
  // watchdog: if 'finished' never fires, the one-shot stays stuck and
  // blocks every exit (test 10's dead-button pattern) — force
  // completion a little past the expected end instead of hanging
  const watchdog = setTimeout(finish, (target + 1.5) * 1000);
  return true;
}

function drinkWater() {
  // T key / button: play the Drinking clip once (Bryce only). Movement
  // locks while it plays — updateWalk zeroes move while bryce.oneShot
  // is set, same as the martial-arts one-shots.
  if (!bryce || !bryce.clips['Drinking']) return;
  if (mode !== 'walk' || flying) return;
  if (sitState !== 'stand') return; // not while sitting down
  if (carState !== 'none') return; // not while in the car
  if (bikeState !== 'none') return; // not while riding
  if (sleepState !== 'awake') return; // not while asleep (persistent sleep made this reachable)
  playOneShot('Drinking');
}

// ---------- NPCs (v1 prototype: 2 waypoint wanderers, Bryce clones) ----------
// No new assets: each NPC is a SkeletonUtils.clone of the loaded Bryce
// (shared geometry/materials/textures — no extra GPU texture memory),
// with its own AnimationMixer playing the same Idle/Walking clip
// objects. NPCs wander the pier plaza around the spawn (radius 20m),
// idle 3-8s at each waypoint, then walk to the next. Spawned once,
// right after Bryce loads; if Bryce fails to load, no NPCs appear.
// The Walking clip is In Place (no root motion), so the group is moved
// by code and the clip only animates the limbs.
// v1 limits: no collision with the player or with buildings/props,
// no interaction yet (talk/shop comes later), all NPCs look like Bryce.
const NPC_COUNT = 2;
const NPC_WANDER_RADIUS = 20; // metres around the spawn, pier plaza
const NPC_WALK_SPEED = 1.4; // m/s, a stroll (the player walks 6 m/s)
const NPC_IDLE_MIN = 3, NPC_IDLE_MAX = 8; // seconds idling per waypoint
const NPC_ARRIVE_DIST = 0.5; // close enough to count as arrived
const NPC_TAG_TEXT = '路人'; // generic label — never a personal name
const NPC_TAG_HEIGHT = 2.2; // sprite floats this high above the feet
const NPC_TAG_SCALE_X = 2, NPC_TAG_SCALE_Y = 0.5;

let npcs = []; // { group, mixer, action, state, target, idleTimer, yaw }
let npcTagMat = null; // shared by all name tags (same text, one texture)

function makeNameTagSprite(text) {
  // canvas label, same recipe as the food-stall sign (256x64, SRGB);
  // the material is built once and shared — every v1 NPC shows 路人
  if (!npcTagMat) {
    const c = document.createElement('canvas'); c.width = 256; c.height = 64;
    const ctx = c.getContext('2d');
    // dark pill background (manual rounded rect — no ctx.roundRect
    // dependency, so older phone browsers are safe)
    const x = 4, y = 8, w = 248, h = 48, r = 12;
    ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 36px "PingFang TC", "Microsoft JhengHei", sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(text, 128, 34);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    npcTagMat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false });
  }
  const sprite = new THREE.Sprite(npcTagMat);
  sprite.scale.set(NPC_TAG_SCALE_X, NPC_TAG_SCALE_Y, 1);
  return sprite;
}

function npcPlay(npc, name) {
  // per-NPC version of bryceFadeTo/playLoco: the same T-pose trap
  // applies — an action faded to weight 0 is deactivated and play()
  // alone cannot revive it, so reset() a non-running action first
  const clip = bryce.clips[name];
  if (!clip) return;
  const next = npc.mixer.clipAction(clip);
  next.setLoop(THREE.LoopRepeat);
  if (npc.action === next) return;
  if (!next.isRunning()) next.reset();
  if (npc.action) npc.action.crossFadeTo(next, 0.25, false);
  next.play();
  npc.action = next;
}

function npcPlayOneShot(npc, name, target = 1.5) {
  const clip = bryce.clips[name];
  if (!clip) return 0;
  const next = npc.mixer.clipAction(clip);
  next.reset();
  next.setLoop(THREE.LoopOnce);
  next.clampWhenFinished = true;
  if (npc.action && npc.action !== next) npc.action.crossFadeTo(next, 0.15, false);
  next.play();
  next.timeScale = Math.max(1, clip.duration / target);
  npc.action = next;
  return clip.duration / next.timeScale;
}

function npcPickWaypoint(npc) {
  const sx = SPAWN_RAW.x - modelCenter.x;
  const sz = SPAWN_RAW.z - modelCenter.z;
  const a = Math.random() * Math.PI * 2;
  const r = Math.random() * NPC_WANDER_RADIUS;
  npc.target = { x: sx + Math.cos(a) * r, z: sz + Math.sin(a) * r };
}

function spawnNpcs() {
  // called once from loadBryce's success callback — never before Bryce
  // exists, never twice (a second map load reuses the same bryce object,
  // so loadBryce does not run again)
  if (!bryce || !bryce.clips['Idle'] || !bryce.clips['Walking']) return;
  if (npcs.length) return;
  const sx = SPAWN_RAW.x - modelCenter.x;
  const sz = SPAWN_RAW.z - modelCenter.z;
  // NPC shirt/shorts colours — each NPC gets a different pair so they
  // don't all look like Bryce (flat colours, map dropped — same as dress-up)
  const NPC_SHIRTS = [0x4a7fb5, 0xb54a4a];
  const NPC_SHORTS = [0x3a3a3a, 0x8a7a5a];
  for (let i = 0; i < NPC_COUNT; i++) {
    // SkeletonUtils.clone re-binds the skeleton — a plain .clone() would
    // leave the skinned meshes pointing at Bryce's bones
    const group = SkeletonUtils.clone(bryce.group);
    group.rotation.order = 'YXZ'; // knockdown pitch (rotation.x) must tip in the NPC's local frame, not the world frame (see npc-combat)
    group.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    // tint this NPC's shirt/shorts — clone the materials first (the
    // clone shares Ch42_Body with the player; tinting in place would
    // recolour Bryce too)
    group.traverse((o) => {
      if (!o.isMesh || Array.isArray(o.material)) return;
      if (o.name === 'Ch42_Shirt' || o.name === 'Ch42_Shorts') {
        o.material = o.material.clone();
        // same as dress-up: the textures are coloured, so drop the map
        // or the tint multiplies against red and never shows true
        o.material.map = null;
        o.material.needsUpdate = true;
        o.material.color.setHex(o.name === 'Ch42_Shirt' ? NPC_SHIRTS[i % NPC_SHIRTS.length] : NPC_SHORTS[i % NPC_SHORTS.length]);
      }
    });
    const mixer = new THREE.AnimationMixer(group);
    const npc = { group, mixer, action: null, state: 'idle', target: null, idleTimer: 1 + Math.random() * 3, yaw: Math.random() * Math.PI * 2, hits: 0, lastHitAt: -99, stateTimer: 0, fallT: 0, kbX: 0, kbZ: 0, kbSpeed: 0, tag: null, downClip: false };
    // random start inside the plaza (never on top of the spawn)
    const a = Math.random() * Math.PI * 2;
    const r = 4 + Math.random() * (NPC_WANDER_RADIUS - 4);
    const x = sx + Math.cos(a) * r, z = sz + Math.sin(a) * r;
    group.position.set(x, groundHeight(x, z, 50), z);
    group.rotation.y = npc.yaw;
    const tag = makeNameTagSprite(NPC_TAG_TEXT);
    tag.position.y = NPC_TAG_HEIGHT;
    group.add(tag);
    npc.tag = tag; // hidden while knocked down (see npc-combat)
    scene.add(group);
    npcPlay(npc, 'Idle');
    npcs.push(npc);
  }
  console.log('NPCs spawned:', npcs.length);
}

// ---------- NPC dialogue (minimal: prompt + a few lines + gesture) ----------
const NPC_TALK_RANGE = 2.5;
const NPC_LINES = [
  ['天氣不錯，海風很舒服。', '碼頭那邊的船快開了。', '這附近的茶餐廳不錯。'],
  ['我剛下班，來海邊走走。', '維港的夜景最漂亮。', '你也是來散步的嗎？']
];
const NPC_TALK_CLIPS = ['TalkAgree', 'TalkAsk', 'TalkNod'];
function nearestTalkNpc() {
  let best = null;
  for (const npc of npcs) {
    if (npc.state === 'down' || npc.state === 'gettingup') continue;
    const p = npc.group.position;
    const d = Math.hypot(p.x - charPos.x, p.z - charPos.z);
    if (d <= NPC_TALK_RANGE && (!best || d < best.d)) best = { npc, d };
  }
  return best;
}
function talkToNpc() {
  const tn = nearestTalkNpc();
  if (!tn) return;
  const npc = tn.npc;
  const idx = npcs.indexOf(npc);
  npc.lineIdx = ((npc.lineIdx || 0) + 1) % NPC_LINES[idx % NPC_LINES.length].length;
  const line = NPC_LINES[idx % NPC_LINES.length][npc.lineIdx];
  npc.state = 'talk';
  npc.idleTimer = 3;
  npcPlayOneShot(npc, NPC_TALK_CLIPS[npc.lineIdx % NPC_TALK_CLIPS.length], 2);
  showToast('路人：「' + line + '」', 3000);
}

function updateNpcs(dt) {
  // called every frame from animate(), right after bryce.mixer.update
  if (!npcs.length) return;
  const sx = SPAWN_RAW.x - modelCenter.x;
  const sz = SPAWN_RAW.z - modelCenter.z;
  for (const npc of npcs) {
    npc.mixer.update(dt);
    const p = npc.group.position;
    npcKnockbackStep(npc, dt, sx, sz); // combat knockback (no-op when kbSpeed is 0)
    if (npcCombatStep(npc, dt)) continue; // stunned / down / getting up — handled in npc-combat
    if (npc.state === 'talk') {
      // face the player while talking, then resume wandering
      const ty = Math.atan2(charPos.x - p.x, charPos.z - p.z);
      let td = ty - npc.yaw;
      while (td > Math.PI) td -= Math.PI * 2;
      while (td < -Math.PI) td += Math.PI * 2;
      npc.yaw += td * Math.min(1, dt * 6);
      npc.group.rotation.y = npc.yaw;
      npc.idleTimer -= dt;
      if (npc.idleTimer <= 0) { npc.state = 'idle'; npc.idleTimer = 1; npcPlay(npc, 'Idle'); }
      continue;
    }
    if (npc.state === 'idle') {
      npc.idleTimer -= dt;
      if (npc.idleTimer <= 0) {
        npcPickWaypoint(npc);
        npc.state = 'walk';
        npcPlay(npc, 'Walking');
      }
      continue;
    }
    const dx = npc.target.x - p.x, dz = npc.target.z - p.z;
    const dist = Math.hypot(dx, dz);
    if (dist < NPC_ARRIVE_DIST) {
      npc.state = 'idle';
      npc.idleTimer = NPC_IDLE_MIN + Math.random() * (NPC_IDLE_MAX - NPC_IDLE_MIN);
      npcPlay(npc, 'Idle');
      continue;
    }
    // face the movement direction (smooth turn, same shortest-arc
    // pattern as updateWalk's charYaw lerp)
    const targetYaw = Math.atan2(dx, dz);
    let d = targetYaw - npc.yaw;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    npc.yaw += d * Math.min(1, dt * 6);
    npc.group.rotation.y = npc.yaw;
    // step toward the target, staying inside the plaza circle
    const step = Math.min(NPC_WALK_SPEED * dt, dist);
    let nx = p.x + (dx / dist) * step;
    let nz = p.z + (dz / dist) * step;
    const ox = nx - sx, oz = nz - sz;
    const od = Math.hypot(ox, oz);
    if (od > NPC_WANDER_RADIUS) {
      nx = sx + ox / od * NPC_WANDER_RADIUS;
      nz = sz + oz / od * NPC_WANDER_RADIUS;
    }
    p.set(nx, groundHeight(nx, nz, p.y), nz);
  }
  // Tag de-overlap: the name tags are camera-facing sprites; when NPCs
  // stand in line, their screen rects overlap and the text doubles up.
  // Greedy by distance: the nearest tag wins, and any tag overlapping a
  // nearer visible one hides until they separate (with two NPCs this is
  // exactly "hide the farther"). Knocked-down tags stay under
  // npc-combat's control — never revive those here.
  if (npcs.length > 1) {
    const tagRect = (npc) => {
      if (!npc.tag || npc.state === 'down' || npc.state === 'gettingup') return null;
      const p = npc.group.position;
      const v = new THREE.Vector3(p.x, p.y + NPC_TAG_HEIGHT, p.z).project(camera);
      if (v.z > 1) return null;
      const dist = camera.position.distanceTo(npc.group.position);
      const k = (window.innerHeight / 2) / (dist * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
      return {
        cx: (v.x * 0.5 + 0.5) * window.innerWidth,
        cy: (-v.y * 0.5 + 0.5) * window.innerHeight,
        w: NPC_TAG_SCALE_X * k, h: NPC_TAG_SCALE_Y * k, dist,
      };
    };
    const entries = npcs
      .map((npc) => ({ npc, rect: tagRect(npc) }))
      .filter((e) => e.rect)
      .sort((a, b) => a.rect.dist - b.rect.dist);
    const kept = [];
    for (const e of entries) {
      // strictly nearer: equal-distance tags keep the old behaviour
      // (neither hides) instead of one arbitrarily winning
      const hidden = kept.some((k) => k.rect.dist < e.rect.dist
        && Math.abs(k.rect.cx - e.rect.cx) < (k.rect.w + e.rect.w) / 2 - 4
        && Math.abs(k.rect.cy - e.rect.cy) < (k.rect.h + e.rect.h) / 2 - 4);
      if (hidden) {
        if (e.npc.tag) e.npc.tag.visible = false;
        e.npc._tagOverlapHidden = true;
      } else {
        kept.push(e);
        if (e.npc._tagOverlapHidden) {
          if (e.npc.tag) e.npc.tag.visible = true;
          e.npc._tagOverlapHidden = false;
        }
      }
    }
    const processed = new Set(entries.map((e) => e.npc));
    for (const npc of npcs) {
      if (npc.state === 'down' || npc.state === 'gettingup') { npc._tagOverlapHidden = false; continue; }
      if (!processed.has(npc) && npc._tagOverlapHidden) {
        // off-screen / no tag this frame — restore like the old pair
        // logic did when the rects stopped intersecting
        if (npc.tag) npc.tag.visible = true;
        npc._tagOverlapHidden = false;
      }
    }
  }
}

// ---------- NPC combat (v1: passersby can be hit) ----------
// The player can hit NPCs with the martial-arts attacks (J punch / K
// kick / L combo — clips Punching/Kicking). There is NO hit-reaction
// clip in the 12 Mixamo clips (Idle/Walking/Running, Punching/Kicking,
// Entering Car/Exiting Car/Driving, Sitting/Sitting Idle/Stand Up,
// Drinking — see the loadBryce header), so all reactions are procedural:
// knockback velocity + a rotation-based fall. No counterattack, no
// death, no HP bar in v1.
//
// How it works:
// - Hit check runs ONCE per swing, synchronously when the attack
//   one-shot starts (hook in playOneShot — see patch.md step 1). The
//   combo chains 3 one-shots, so it gets 3 checks, one per strike.
//   The check reads charPos/charYaw at attack time, so walk-and-attack
//   (moving during the swing) cannot change which NPCs a swing hits.
// - A hit NPC is knocked back (decaying velocity) and stunned ~1s
//   (stops wandering, plays Idle). Hits within NPC_COMBO_WINDOW chain:
//   the 3rd hit in a row knocks the NPC DOWN — the group tips
//   backwards onto the ground (rotation.x, eased), lies ~3s, gets up,
//   resumes wandering. Getting up resets the combo count. Downed NPCs
//   can't be hit again until they're back on their feet.
// - The fall tips in the NPC's LOCAL frame: spawnNpcs sets the group's
//   rotation order to YXZ (patch.md step 3) — with the default XYZ
//   order rotation.x would pitch about the WORLD X axis and every NPC
//   would fall toward world -Z regardless of facing. The NPC turns to
//   face the player at knockdown, so "backwards" is away from the player.
// - Walk-and-attack (走A): attack one-shots do NOT lock movement (see
//   isAttackOneShot + the updateWalk lock in patch.md step 5). Other
//   one-shots (car enter/exit, sit/stand, drinking, sleep) still lock
//   it. v1 limitation: the attack clip replaces the walk clip, so
//   Bryce glides (moves without leg animation) for the 1-1.5s of the
//   sped-up attack — layered upper/lower-body animation is future work.
const ATTACK_CLIPS = new Set(['Punching', 'Kicking', 'CrossPunch', 'ComboPunch']); // attack one-shots: hit check + no movement lock
const NPC_HIT_RANGE = 2.0; // metres — punch/kick reach
const NPC_HIT_DOT = 0.5; // cos(60°): the NPC must be within ~60° of the player's facing
const NPC_STUN_TIME = 1.0; // seconds the NPC stands stunned after a hit
const NPC_DOWN_TIME = 3.0; // seconds lying on the ground after a knockdown (after the fall completes)
const NPC_FALL_TIME = 0.4; // seconds to tip over
const NPC_RISE_TIME = 0.5; // seconds to get back up
const NPC_COMBO_WINDOW = 4.0; // seconds — hits closer together than this chain into a combo. Must exceed two punch lockouts: each Punching/Kicking one-shot runs 1.5s (ONE_SHOT_DEFAULT) and playOneShot rejects new input while one is playing, so three mashes land at ~0/1.5/3.0s — a 3.0s window put the 3rd hit exactly on the edge and any input latency broke the combo (test 8, 2026-11-23: rapid JJJ only ever registered one hit, knockdown never happened). 4.0s gives ~1s of slack.
const NPC_KNOCKDOWN_HITS = 3; // hits in a row to knock the NPC down
const NPC_KNOCKBACK_SPEED = 6; // m/s initial knockback velocity (stun)
const NPC_KNOCKDOWN_KB = 10; // m/s initial knockback velocity (knockdown — stronger push)
const NPC_KB_DECAY = 6; // 1/s — knockback velocity decay (travel distance ≈ speed / decay)

function isAttackOneShot() {
  // true while an ATTACK one-shot is playing — used by updateWalk's
  // movement lock (attacks don't root the player) and only there.
  // bryce.oneShot is the running AnimationAction; getClip() is the
  // three.js accessor for its clip.
  return !!(bryce && bryce.oneShot && ATTACK_CLIPS.has(bryce.oneShot.getClip().name));
}

function checkNpcHits() {
  // One hit check per swing, at swing start (called from playOneShot
  // when a Punching/Kicking one-shot starts). Synchronous, so it reads
  // the player's position/facing AT ATTACK TIME — the player may keep
  // moving during the swing (walk-and-attack) without affecting which
  // NPCs this swing hits. Cheap: runs only on attack, never per frame.
  if (!npcs.length) return;
  const fx = Math.sin(charYaw), fz = Math.cos(charYaw); // player forward (same convention as the pet follow)
  for (const npc of npcs) {
    if (npc.state === 'down' || npc.state === 'gettingup') continue; // already down — can't be hit again
    const p = npc.group.position;
    const dx = p.x - charPos.x, dz = p.z - charPos.z;
    const dist = Math.hypot(dx, dz);
    if (dist > NPC_HIT_RANGE) continue;
    // roughly in front of the player (dist ~ 0 means on top of the
    // player — counts as in front)
    const dot = dist > 0.01 ? (dx * fx + dz * fz) / dist : 1;
    if (dot < NPC_HIT_DOT) continue;
    npcTakeHit(npc, dx, dz, dist);
  }
}

function npcTakeHit(npc, dx, dz, dist) {
  const now = clock.elapsedTime;
  // combo: hits within NPC_COMBO_WINDOW of each other chain; a longer
  // gap resets the count before this hit lands
  if (now - npc.lastHitAt > NPC_COMBO_WINDOW) npc.hits = 0;
  npc.hits++;
  npc.lastHitAt = now;
  // knockback direction: away from the player (integrated + decayed
  // by npcKnockbackStep in updateNpcs)
  const inv = 1 / (dist || 1);
  npc.kbX = dx * inv;
  npc.kbZ = dz * inv;
  if (npc.hits >= NPC_KNOCKDOWN_HITS) {
    // 3rd hit in a row: knocked down. The rotation fallback falls
    // backwards, so it faces the player; DeathFront falls forwards,
    // so it faces away — either way the body lands away from the player.
    npc.yaw = bryce.clips['DeathFront'] ? Math.atan2(dx, dz) : Math.atan2(-dx, -dz);
    npc.group.rotation.y = npc.yaw;
    npc.state = 'down';
    npc.kbSpeed = NPC_KNOCKDOWN_KB;
    if (bryce.clips['DeathFront']) {
      npc.downClip = true;
      npc.fallT = 1; // clip supplies the fall; skip the rotation-based fall
      npc.group.rotation.x = 0;
      npc.stateTimer = NPC_DOWN_TIME + npcPlayOneShot(npc, 'DeathFront');
    } else {
      npc.downClip = false;
      npc.fallT = 0;
      npc.stateTimer = NPC_DOWN_TIME;
      npcPlay(npc, 'Idle');
    }
    if (npc.tag) npc.tag.visible = false; // the tag would lie on the ground behind the head
  } else {
    npc.state = 'stunned';
    npc.stateTimer = NPC_STUN_TIME;
    npc.kbSpeed = NPC_KNOCKBACK_SPEED;
    npcPlay(npc, bryce.clips['DefeatIdle'] ? 'DefeatIdle' : 'Idle');
  }
}

function npcKnockbackStep(npc, dt, sx, sz) {
  // Integrate + decay the knockback velocity. Called for every NPC
  // every frame from updateNpcs; a no-op when kbSpeed is 0 (the normal
  // case), so the per-frame cost is one comparison. The slide is
  // clamped to the wander circle, same as the walk branch.
  if (npc.kbSpeed <= 0.05) { npc.kbSpeed = 0; return; }
  const p = npc.group.position;
  const step = npc.kbSpeed * dt;
  let nx = p.x + npc.kbX * step;
  let nz = p.z + npc.kbZ * step;
  const ox = nx - sx, oz = nz - sz;
  const od = Math.hypot(ox, oz);
  if (od > NPC_WANDER_RADIUS) {
    nx = sx + ox / od * NPC_WANDER_RADIUS;
    nz = sz + oz / od * NPC_WANDER_RADIUS;
  }
  p.set(nx, groundHeight(nx, nz, p.y), nz);
  npc.kbSpeed *= Math.exp(-NPC_KB_DECAY * dt);
}

function npcCombatStep(npc, dt) {
  // Combat states: 'stunned' / 'down' / 'gettingup'. Returns true when
  // the NPC is in a combat state — the caller (updateNpcs) must
  // `continue` and skip the idle/walk branches. Returns false for
  // 'idle'/'walk' (handled by the existing branches).
  if (npc.state === 'stunned') {
    npc.stateTimer -= dt;
    if (npc.stateTimer <= 0) {
      npc.state = 'idle';
      npc.idleTimer = 1; // brief pause, then wander again
      npcPlay(npc, 'Idle');
    }
    return true;
  }
  if (npc.state === 'down') {
    if (npc.downClip) {
      npc.stateTimer -= dt;
      if (npc.stateTimer <= 0) {
        npc.state = 'gettingup';
        npc.fallT = 0;
        npcPlay(npc, 'Idle'); // crossfade from the prone end pose back to standing
      }
      return true;
    }
    if (npc.fallT < 1) {
      // falling: tip backwards onto the ground (smoothstep eased).
      // rotation.x is negative = head toward local -Z = on the back.
      npc.fallT = Math.min(1, npc.fallT + dt / NPC_FALL_TIME);
      const t = npc.fallT * npc.fallT * (3 - 2 * npc.fallT);
      npc.group.rotation.x = -Math.PI / 2 * t;
    } else {
      npc.stateTimer -= dt;
      if (npc.stateTimer <= 0) {
        npc.state = 'gettingup';
        npc.fallT = 0;
      }
    }
    return true;
  }
  if (npc.state === 'gettingup') {
    if (npc.downClip) {
      npc.fallT = Math.min(1, npc.fallT + dt / NPC_RISE_TIME);
      if (npc.fallT >= 1) {
        npc.downClip = false;
        npc.hits = 0;
        npc.state = 'idle';
        npc.idleTimer = 1;
        if (npc.tag) npc.tag.visible = true;
      }
      return true;
    }
    npc.fallT = Math.min(1, npc.fallT + dt / NPC_RISE_TIME);
    const t = npc.fallT * npc.fallT * (3 - 2 * npc.fallT);
    npc.group.rotation.x = -Math.PI / 2 * (1 - t);
    if (npc.fallT >= 1) {
      npc.group.rotation.x = 0;
      npc.hits = 0; // getting up resets the combo count
      npc.state = 'idle';
      npc.idleTimer = 1;
      if (npc.tag) npc.tag.visible = true;
      npcPlay(npc, 'Idle');
    }
    return true;
  }
  return false;
}

// ---------- pet dog (v1: procedural geometric dog, follows the player) ----------
// No external model: the dog is built from primitives (body, head, snout,
// floppy ears, 4 legs, tail), ~0.6m long, brown/tan. A real model can swap
// in later by replacing createPet()'s geometry — the follow logic only
// touches pet.group / pet.legs / pet.ears / pet.tail.
// Follow: target = 1.5m behind the player + 0.5m to the player's right.
// The dog runs slightly faster than the player when far behind, stops
// within 1m, and snaps back if separated by >30m (teleport / respawn /
// dismount far away). It stays put while the player drives, rides, or is
// in fly mode, and catches up afterwards. No collision in v1.
const PET_FOLLOW_BACK = 1.5;   // metres behind the player
const PET_FOLLOW_SIDE = 0.5;   // metres to the player's right
const PET_STOP_DIST = 1.0;     // stop and idle within this of the target
const PET_SNAP_DIST = 30;      // snap back if further than this (horizontal)
const PET_MIN_SPEED = 2.5;     // m/s, amble when the player is idle
const PET_MAX_SPEED = 32;      // m/s, must outrun a buffed run (12 m/s)
const PET_CATCHUP_MULT = 1.35; // dog speed = player speed x this, clamped

let pet = null; // { group, yaw, legs: {fl,fr,rl,rr}, ears: {l,r}, tail, phase, moving }
let _petPrevPlayer = new THREE.Vector3(); // for estimating player speed
let _petPlayerSpeed = 0; // smoothed player horizontal speed, m/s

function createPet() {
  if (pet) { scene.remove(pet.group); pet = null; }
  if (!model) return;
  // spawn beside the player (offset so it is not on top of the spawn)
  const sx = SPAWN_RAW.x - modelCenter.x;
  const sz = SPAWN_RAW.z - modelCenter.z;
  const px = sx + 1.5, pz = sz + 1.2;
  const g = new THREE.Group();
  const tan = new THREE.MeshStandardMaterial({ color: 0xb08954, roughness: 0.9 });
  const brown = new THREE.MeshStandardMaterial({ color: 0x7a5230, roughness: 0.9 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.6 });
  const mesh = (geo, m, x, y, z, parent = g) => {
    const o = new THREE.Mesh(geo, m);
    o.position.set(x, y, z);
    o.castShadow = false; // small prop — skip the shadow pass for perf
    parent.add(o);
    return o;
  };
  // body: 0.22w x 0.22h x 0.5d, bottom at leg-top height (0.24m)
  mesh(new THREE.BoxGeometry(0.22, 0.22, 0.5), tan, 0, 0.35, 0);
  // head + snout + nose at the front (+Z)
  mesh(new THREE.BoxGeometry(0.2, 0.2, 0.22), tan, 0, 0.46, 0.32);
  mesh(new THREE.BoxGeometry(0.12, 0.1, 0.14), brown, 0, 0.42, 0.47);
  mesh(new THREE.BoxGeometry(0.06, 0.05, 0.03), dark, 0, 0.44, 0.545);
  // floppy ears: pivot at the top of each ear so they can flop; the mesh
  // hangs down (-y) and tilts slightly outward (rotation.z)
  const ears = {};
  for (const [key, side] of [['l', -1], ['r', 1]]) {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.11, 0.54, 0.30);
    pivot.rotation.z = side * 0.15;
    mesh(new THREE.BoxGeometry(0.04, 0.18, 0.12), brown, 0, -0.09, 0, pivot);
    g.add(pivot);
    ears[key] = pivot;
  }
  // legs: pivot at the shoulder/hip (top), mesh hangs down so the pivot
  // rotation.x swings the foot forward/back
  const legs = {};
  for (const [key, lx, lz] of [['fl', -0.08, 0.17], ['fr', 0.08, 0.17], ['rl', -0.08, -0.17], ['rr', 0.08, -0.17]]) {
    const pivot = new THREE.Group();
    pivot.position.set(lx, 0.24, lz);
    mesh(new THREE.BoxGeometry(0.07, 0.24, 0.07), tan, 0, -0.12, 0, pivot);
    g.add(pivot);
    legs[key] = pivot;
  }
  // tail: pivot at the rear, raised ~30 deg (rotation.x), wags via rotation.y
  const tail = new THREE.Group();
  tail.position.set(0, 0.42, -0.26);
  tail.rotation.x = -0.5;
  mesh(new THREE.BoxGeometry(0.05, 0.05, 0.3), brown, 0, 0.06, -0.15, tail);
  g.add(tail);
  g.position.set(px, groundHeight(px, pz, 50), pz);
  g.rotation.y = 0; // face the harbour (+Z), like the player
  scene.add(g);
  pet = { group: g, yaw: 0, legs, ears, tail, phase: 0, moving: false };
  _petPrevPlayer.copy(charPos);
  _petPlayerSpeed = 0;
}

function updatePet(dt) {
  // called every frame from animate(), right after updateNpcs(dt)
  if (!pet || !model) return;
  // estimate the player's horizontal speed from frame-to-frame movement
  const rawSpeed = charPos.distanceTo(_petPrevPlayer) / Math.max(dt, 0.001);
  _petPrevPlayer.copy(charPos);
  // smooth it — a teleport spikes the raw reading for one frame
  _petPlayerSpeed += (Math.min(rawSpeed, 60) - _petPlayerSpeed) * Math.min(1, dt * 8);

  const p = pet.group.position;
  // follow target: behind the player, slightly to the player's right
  const fx = Math.sin(charYaw), fz = Math.cos(charYaw); // player forward
  const rx = Math.cos(charYaw), rz = -Math.sin(charYaw); // player right
  const tx = charPos.x - fx * PET_FOLLOW_BACK + rx * PET_FOLLOW_SIDE;
  const tz = charPos.z - fz * PET_FOLLOW_BACK + rz * PET_FOLLOW_SIDE;

  // snap back if separated (respawn / teleport / dismount far away);
  // horizontal distance only — the room sits at y=300 above the spawn
  // and the dog should wait underneath, not chase the altitude
  const dxp = charPos.x - p.x, dzp = charPos.z - p.z;
  if (Math.hypot(dxp, dzp) > PET_SNAP_DIST) {
    p.set(tx, groundHeight(tx, tz, 50), tz);
    pet.yaw = charYaw;
    pet.group.rotation.y = charYaw;
  }

  // stay put while the player drives, rides, or flies the camera — the
  // dog catches up once the player is back on foot. (Flying on foot
  // with Space held is fine: charPos stays on the ground plane and the
  // dog just follows the XZ position below.)
  const parked = mode !== 'walk' || carState !== 'none' || bikeState !== 'none';
  const dx = tx - p.x, dz = tz - p.z;
  const dist = Math.hypot(dx, dz);
  pet.moving = !parked && dist > PET_STOP_DIST;
  if (pet.moving) {
    // face the movement direction (shortest-arc lerp, same as NPCs)
    const targetYaw = Math.atan2(dx, dz);
    let d = targetYaw - pet.yaw;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    pet.yaw += d * Math.min(1, dt * 8);
    pet.group.rotation.y = pet.yaw;
    // run slightly faster than the player so it catches up, but never
    // overshoot the target in one step
    const speed = THREE.MathUtils.clamp(_petPlayerSpeed * PET_CATCHUP_MULT, PET_MIN_SPEED, PET_MAX_SPEED);
    const step = Math.min(speed * dt, dist);
    p.x += (dx / dist) * step;
    p.z += (dz / dist) * step;
    pet.phase += dt * (2 + speed * 0.55); // stride rate scales with speed
  }
  // stay on the ground; add a small bob while moving
  p.y = groundHeight(p.x, p.z, p.y) + (pet.moving ? Math.abs(Math.sin(pet.phase)) * 0.02 : 0);
  animatePet(dt);
}

function animatePet(dt) {
  // legs: diagonal pairs swing in opposition while moving, ease back to
  // 0 when idle; ears flop a little while running; the tail always wags
  // (faster + wider while moving)
  const swing = pet.moving ? Math.sin(pet.phase) * 0.6 : 0;
  const k = Math.min(1, dt * 10); // ease rate back to rest pose
  const m = pet.moving ? 1 : k; // snap to the swing while moving, ease when idle
  pet.legs.fl.rotation.x += (swing - pet.legs.fl.rotation.x) * m;
  pet.legs.rr.rotation.x += (swing - pet.legs.rr.rotation.x) * m;
  pet.legs.fr.rotation.x += (-swing - pet.legs.fr.rotation.x) * m;
  pet.legs.rl.rotation.x += (-swing - pet.legs.rl.rotation.x) * m;
  const flop = pet.moving ? Math.sin(pet.phase) * 0.12 : 0;
  pet.ears.l.rotation.x += (flop - pet.ears.l.rotation.x) * m;
  pet.ears.r.rotation.x += (flop - pet.ears.r.rotation.x) * m;
  const wagSpeed = pet.moving ? 11 : 6;
  const wagAmp = pet.moving ? 0.5 : 0.3;
  pet.tail.rotation.y = Math.sin(clock.elapsedTime * wagSpeed) * wagAmp;
}

// ---------- bench + sitting (Mixamo Sitting / Sitting Idle / Stand Up) ----------
// One procedural bench on the pier plaza, 6m south of the spawn, facing
// the harbour. Sitting is Bryce-only (the procedural fallback has no
// skeleton, so its Sitting clips don't exist). State machine:
// 'stand' -> E near bench -> 'sitting' (Sitting one-shot) -> 'seated'
// (Sitting Idle loop) -> E -> 'standing' (Stand Up one-shot) -> 'stand'.
// Movement is locked in every state except 'stand'; the transitions
// ignore E so a double-tap can't desync the state.
let bench = null; // { group, pos, sitPos, yaw }
let sitState = 'stand';
const SIT_RANGE = 2.5;

function createBench() {
  if (bench) { scene.remove(bench.group); bench = null; }
  if (!model) return;
  // bench 6m south of the spawn, on the open plaza (17m+ clear of
  // buildings), seat facing the harbour (+Z) — same view as the spawn.
  const sx = SPAWN_RAW.x - modelCenter.x;
  const sz = SPAWN_RAW.z - modelCenter.z;
  const bx = sx, bz = sz + 6;
  const by = groundHeight(bx, bz, 50);
  const g = new THREE.Group();
  const wood = new THREE.MeshStandardMaterial({ color: 0x8b5a2b, roughness: 0.8 });
  const metal = new THREE.MeshStandardMaterial({ color: 0x2f3336, roughness: 0.5, metalness: 0.6 });
  const box = (w, h, d, m, x, y, z, rx = 0) => {
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
    b.position.set(x, y, z);
    b.rotation.x = rx;
    g.add(b);
    return b;
  };
  // seat: three wood slats, top at 0.45m (Mixamo sitting hip height)
  for (const dz of [-0.18, 0, 0.18]) box(1.8, 0.06, 0.16, wood, 0, 0.42, dz);
  // backrest: two wood slats on the north side, tilted back slightly
  box(1.8, 0.14, 0.05, wood, 0, 0.7, -0.28, -0.15);
  box(1.8, 0.14, 0.05, wood, 0, 0.92, -0.31, -0.15);
  // dark metal frame: side legs + back posts + stretcher
  for (const dx of [-0.8, 0.8]) {
    box(0.06, 0.45, 0.5, metal, dx, 0.225, 0);
    box(0.06, 0.95, 0.06, metal, dx, 0.475, -0.27, -0.15);
  }
  box(1.6, 0.05, 0.05, metal, 0, 0.15, 0);
  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  g.position.set(bx, by, bz);
  scene.add(g);
  // sit spot: in front of the seat's front edge, facing the harbour.
  // The hips land ~0.3m behind the feet in the Mixamo sitting pose,
  // which puts them on the seat (seat spans z -0.275..+0.275).
  bench = {
    group: g,
    pos: new THREE.Vector3(bx, by, bz),
    sitPos: new THREE.Vector3(bx, by, bz + 0.35),
    yaw: 0
  };
}

// ---------- plaza street lamps (night light sources) ----------
// 4 lit lamps around the spawn plaza + 2 glow-only heads toward the
// pier. Poles are always visible; the PointLights + glowing heads
// switch on with the night preset in applyLighting(). Only 4 real
// lights (distance-limited) to keep mobile fill cost down.
// (uyu 2026-11-23: night mode is fully black — add light sources)
let lampGroup = null;
function createLamps() {
  if (lampGroup) { scene.remove(lampGroup); lampGroup = null; }
  lampLights = [];
  lampHeads = [];
  if (!model) return;
  const sx = SPAWN_RAW.x - modelCenter.x;
  const sz = SPAWN_RAW.z - modelCenter.z;
  const g = new THREE.Group();
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x2a2f36, roughness: 0.5, metalness: 0.6 });
  const poleGeo = new THREE.CylinderGeometry(0.06, 0.09, 4.2, 10);
  const headGeo = new THREE.SphereGeometry(0.2, 12, 10);
  // (dx, dz from spawn, lit?) — plaza corners lit; pier pair glow-only
  const spots = [
    [-14, -8, true], [14, -8, true], [-14, 12, true], [14, 12, true],
    [-6, 26, false], [6, 26, false],
  ];
  for (const [dx, dz, lit] of spots) {
    const x = sx + dx, z = sz + dz;
    const y = groundHeight(x, z, 50);
    const pole = new THREE.Mesh(poleGeo, poleMat);
    pole.position.set(x, y + 2.1, z);
    pole.castShadow = true;
    g.add(pole);
    const head = new THREE.Mesh(headGeo, lampHeadDimMat);
    head.position.set(x, y + 4.35, z);
    g.add(head);
    lampHeads.push(head);
    if (lit) {
      const pt = new THREE.PointLight(0xffc98a, 0, 22, 1.8);
      pt.position.set(x, y + 4.2, z);
      g.add(pt);
      lampLights.push(pt);
    }
  }
  scene.add(g);
  lampGroup = g;
  // lamps must match the current light state right away (the solar
  // fetch may already have applied night before the map finished)
  if (lightingAuto && sunTimes) applySolarLighting();
  else applyLighting(nightMode ? 0 : 1);
}

// Bench collision: keep the walker out of the bench's footprint.
// The rect is the seat (1.8m wide, z -0.31..+0.26 with the backrest)
// expanded by the character's radius (0.4m) — except the front
// (south) side, which stays tight at the seat's front edge so the
// sit spot (z +0.35) remains outside the collision: sitting down
// must not fight the push-out. Skipped while sitting (the sitter is
// meant to be at the seat) and while flying above the bench.
function collideBench() {
  if (!bench || sitState !== 'stand') return;
  if (charPos.y > bench.pos.y + 1.2) return; // flying over it
  const hw = 0.9 + 0.4, zMin = -0.31 - 0.4, zMax = 0.30;
  const lx = charPos.x - bench.pos.x, lz = charPos.z - bench.pos.z;
  if (Math.abs(lx) > hw || lz < zMin || lz > zMax) return; // outside
  // push out along the nearest edge (v1: no sliding, just block)
  const dx = hw - Math.abs(lx), dn = lz - zMin, ds = zMax - lz;
  if (dx <= dn && dx <= ds) charPos.x = bench.pos.x + Math.sign(lx || 1) * hw;
  else if (dn <= ds) charPos.z = bench.pos.z + zMin;
  else charPos.z = bench.pos.z + zMax;
}

function toggleSit() {
  if (!bryce || !bench) return; // Bryce only
  if (mode !== 'walk' || flying) return;
  if (carState !== 'none') return; // can't sit down while in the car
  if (bikeState !== 'none') return; // can't sit down while riding
  if (sitState === 'stand') {
    const d = Math.hypot(charPos.x - bench.pos.x, charPos.z - bench.pos.z);
    if (d > SIT_RANGE) return;
    if (bryce.oneShot) return; // wait for a move (e.g. punch) to finish
    if (!bryce.clips['Sitting'] || !bryce.clips['Sitting Idle']) return;
    // snap to the sit spot (v1: no walk-up animation)
    sitState = 'sitting';
    charPos.copy(bench.sitPos);
    charYaw = bench.yaw;
    charGroup.position.copy(charPos);
    charGroup.rotation.y = charYaw;
    bryce.group.position.copy(charPos);
    bryce.group.rotation.y = charYaw;
    if (!playOneShot('Sitting', () => {
      if (sitState !== 'sitting') return; // cancelled (mode switch / reset)
      sitState = 'seated';
      playLoco('Sitting Idle');
    })) sitState = 'stand';
  } else if (sitState === 'seated') {
    if (bryce.oneShot) return;
    if (!bryce.clips['Stand Up']) return;
    sitState = 'standing';
    if (!playOneShot('Stand Up', () => {
      if (sitState !== 'standing') return; // cancelled
      sitState = 'stand';
      playLoco('Idle');
    })) sitState = 'seated';
  }
  // 'sitting' / 'standing' transitions ignore E
}

function cancelSit() {
  // force back to standing (mode switch / respawn). The in-flight
  // one-shot (if any) still finishes on its own, but its onDone is
  // guarded by sitState and returns early; updateWalk's playLoco('Idle')
  // then takes over on the next frame.
  if (sitState === 'stand') return;
  sitState = 'stand';
}

// ---------- car + driving (Mixamo Entering Car / Driving / Exiting Car) ----------
// One procedural car on the pier plaza, 9m north of the spawn, facing the
// harbour (+Z, same as the spawn). Driving is Bryce-only. State machine:
// 'none' -> F near the driver door -> 'entering' (Entering Car one-shot)
// -> 'driving' (Driving loop, W/S throttle, A/D steering) -> F ->
// 'exiting' (Exiting Car one-shot) -> 'none'. Collision: collideCar()
// pushes the car out of building footprints and stops it (speed = 0).
// The driver door is on the LEFT side
// (left-hand drive; facing +Z, left is +X). The Mixamo enter/exit clips
// are LHD-oriented — Exiting Car drifts +1.82m toward the character's
// left — so LHD makes the clips exit out the driver door instead of
// phasing through to the passenger side (measured 2026-11-23).
let car = null; // { group, pos, yaw, speed }
let carState = 'none';
const CAR_RANGE = 3.5; // measured from the car CENTRE (like the bike):
// a door-point range left the far corners + passenger side outside the
// trigger, so walking up casually never showed the prompt (2026-11-23
// browser test could not enter the car at all). Car half-diagonal is
// ~2.5m, so 3.5m covers the whole car + a step around it.
const CAR_ACCEL = 5.6, CAR_BRAKE = 20, CAR_DRAG = 0.4; // drag 0.4 (was 1.2 — at 5 m/s it braked harder than the engine accelerates; test 9/10)
const CAR_MAX_SPEED = 19.5, CAR_MAX_FAST = 32.5, CAR_MAX_REVERSE = 5; // top speed +30%, accel -30% (2026-11-23 user)
const CAR_DOOR_LOCAL = new THREE.Vector3(1.15, 0, 0.4);
// The enter starts AT the door (same z as CAR_DOOR_LOCAL). The old
// -1.36 offset compensated for Entering Car's +1.76m root motion; the
// 19:00 Blender batch stripped that root motion (v2 .glb, verified:
// hips forward constant 0.023m), so the offset would now overshoot.
const CAR_ENTER_START_LOCAL = new THREE.Vector3(1.15, 0, 0.4);
const CAR_SEAT_LOCAL = new THREE.Vector3(0.45, 0, 0.3); // seat at ground: measured seated headtop 1.420, roof underside 1.47 (5cm margin)

function carLocalToWorld(local) {
  // rotate a car-local offset by the car's yaw, add the car position
  const c = Math.cos(car.yaw), s = Math.sin(car.yaw);
  return new THREE.Vector3(
    car.pos.x + local.x * c + local.z * s,
    car.pos.y + local.y,
    car.pos.z - local.x * s + local.z * c
  );
}

function createCar() {
  if (car) { scene.remove(car.group); car = null; }
  if (!model) return;
  // 9m north of the spawn on the open plaza (17m+ clear of buildings)
  const sx = SPAWN_RAW.x - modelCenter.x;
  const sz = SPAWN_RAW.z - modelCenter.z - 9;
  const cy = groundHeight(sx, sz, 50);
  const g = new THREE.Group();
  const paint = new THREE.MeshStandardMaterial({ color: 0x2a3542, roughness: 0.35, metalness: 0.6 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x3a4a55, roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.25, depthWrite: false });
  const tyre = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.9 });
  const light = new THREE.MeshStandardMaterial({ color: 0xfff6c9, roughness: 0.3, emissive: 0x555533 });
  const box = (w, h, d, m, x, y, z) => {
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
    b.position.set(x, y, z);
    g.add(b);
    return b;
  };
  box(1.9, 0.7, 4.5, paint, 0, 0.65, 0);        // body
  // cabin is open (roof + pillars), not a solid box — the driver must stay visible
  box(1.7, 0.08, 2.2, paint, 0, 1.51, -0.2);    // roof (underside 1.47)
  box(0.08, 0.52, 0.08, paint, -0.8, 1.21, -1.24); // pillars
  box(0.08, 0.52, 0.08, paint, 0.8, 1.21, -1.24);
  box(0.08, 0.52, 0.08, paint, -0.8, 1.21, 0.84);
  box(0.08, 0.52, 0.08, paint, 0.8, 1.21, 0.84);
  box(1.74, 0.45, 2.0, glass, 0, 1.25, -0.2);   // window band (transparent)
  box(0.35, 0.18, 0.06, light, -0.6, 0.7, 2.26); // headlights
  box(0.35, 0.18, 0.06, light, 0.6, 0.7, 2.26);
  const wheelGeo = new THREE.CylinderGeometry(0.35, 0.35, 0.3, 16);
  const hubGeo = new THREE.CylinderGeometry(0.16, 0.16, 0.32, 12);
  const hubMat = new THREE.MeshStandardMaterial({ color: 0x9aa0a6, roughness: 0.4, metalness: 0.7 });
  for (const [wx, wz] of [[-0.95, 1.45], [0.95, 1.45], [-0.95, -1.45], [0.95, -1.45]]) {
    const w = new THREE.Mesh(wheelGeo, tyre);
    w.rotation.z = Math.PI / 2;
    w.position.set(wx, 0.35, wz);
    g.add(w);
    const hub = new THREE.Mesh(hubGeo, hubMat);
    hub.rotation.z = Math.PI / 2;
    hub.position.set(wx, 0.35, wz);
    g.add(hub);
  }
  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  g.position.set(sx, cy, sz);
  g.rotation.y = 0; // facing south (+Z), same as the spawn
  scene.add(g);
  car = { group: g, pos: new THREE.Vector3(sx, cy, sz), yaw: 0, speed: 0 };
}

function toggleCar() {
  if (!bryce || !car) return; // Bryce only
  if (mode !== 'walk' || flying) return;
  if (sitState !== 'stand') return; // can't get in while sitting down
  if (carState === 'none') {
    // range from the car centre (see CAR_RANGE): the door is only
    // used for the enter snap point, not the trigger
    const d = Math.hypot(charPos.x - car.pos.x, charPos.z - car.pos.z);
    if (d > CAR_RANGE) return;
    if (bryce.oneShot) return; // wait for a move (e.g. punch) to finish
    if (!bryce.clips['Entering Car'] || !bryce.clips['Driving']) return;
    // snap to the enter-start point, 1.76m behind the door (v1: no walk-up
    // animation) — the Entering Car clip's own root motion walks him forward
    // to the door from there
    carState = 'entering';
    const start = carLocalToWorld(CAR_ENTER_START_LOCAL);
    charPos.set(start.x, groundHeight(start.x, start.z, car.pos.y), start.z);
    _prevPos.copy(charPos); // so the speedometer doesn't spike on the enter snap
    charYaw = car.yaw;
    charGroup.position.copy(charPos);
    charGroup.rotation.y = charYaw;
    bryce.group.position.copy(charPos);
    bryce.group.rotation.y = charYaw;
    if (!playOneShot('Entering Car', () => {
      if (carState !== 'entering') return; // cancelled (mode switch / reset)
      carState = 'driving';
      playLoco('Driving');
    })) carState = 'none';
  } else if (carState === 'driving') {
    if (bryce.oneShot) return;
    if (!bryce.clips['Exiting Car']) return;
    carState = 'exiting';
    car.speed = 0;
    if (!playOneShot('Exiting Car', () => {
      if (carState !== 'exiting') return; // cancelled
      exitCarToGround();
    })) carState = 'driving';
  }
  // 'entering' / 'exiting' transitions ignore F
}

function exitCarToGround() {
  // Bryce back on the ground by the driver door, walk mode resumes
  const door = carLocalToWorld(CAR_DOOR_LOCAL);
  charPos.set(door.x, groundHeight(door.x, door.z, car.pos.y), door.z);
  _prevPos.copy(charPos); // so the speedometer doesn't spike on the exit snap
  charYaw = car.yaw;
  charGroup.position.copy(charPos);
  charGroup.rotation.y = charYaw;
  bryce.group.position.copy(charPos);
  bryce.group.rotation.y = charYaw;
  carState = 'none';
  playLoco('Idle');
}

function cancelCar() {
  // force out of the car without the animation (mode switch / respawn).
  // The in-flight one-shot (if any) still finishes on its own, but its
  // onDone is guarded by carState and returns early; updateWalk's
  // playLoco('Idle') then takes over on the next frame.
  if (carState === 'none') return;
  if (car) exitCarToGround(); // also resets carState + plays Idle
  else carState = 'none';
}

// ---------- food stall + eating (Sleeping Dogs style) ----------
// One procedural dai pai dong on the pier plaza, 8m east of the spawn
// (bench is 6m south, car 9m north — the three never crowd each other),
// front facing the spawn (-X). Eating restores health and gives a 60s
// run-speed buff, like food stalls in Sleeping Dogs. The Eating clip
// (CMU 79_15 retarget) lands later from the Blender batch; until then
// the effects still apply with no animation (console.warn only).
let stall = null; // { group, pos, yaw }
const EAT_RANGE = 2.5;
const EAT_HEAL = 25;
const EAT_COOLDOWN = 3; // seconds between meals (anti-spam; matches the Eating clip length)
const SPEED_BUFF_MULT = 1.2;
const SPEED_BUFF_SECS = 60;
const HEALTH_MAX = 100;
const FALL_DAMAGE_MIN = 8;   // drops of 8m or less are free
const FALL_DAMAGE_PER_M = 3; // health lost per metre past the free drop
const FALL_DAMAGE_CAP = 50;  // max health lost in a single fall
let health = HEALTH_MAX;
let speedBuffUntil = 0; // clock.elapsedTime when the run-speed buff ends
let lastEatAt = -EAT_COOLDOWN;
let eatCount = 0; // meals eaten this page load (onboarding step 4 watches it)
let fallStartY = null; // takeoff height while airborne (null = grounded)

function createStall() {
  if (stall) { scene.remove(stall.group); stall = null; }
  if (!model) return;
  // stall 8m east of the spawn, on the open plaza; front faces the
  // spawn (world -X), so the group yaw is -PI/2 (local +Z -> -X).
  const sx = SPAWN_RAW.x - modelCenter.x;
  const sz = SPAWN_RAW.z - modelCenter.z;
  const tx = sx + 8, tz = sz;
  const ty = groundHeight(tx, tz, 50);
  const g = new THREE.Group();
  const steel = new THREE.MeshStandardMaterial({ color: 0x9ca3af, roughness: 0.4, metalness: 0.6 });
  const wood = new THREE.MeshStandardMaterial({ color: 0x8b5a2b, roughness: 0.8 });
  const green = new THREE.MeshStandardMaterial({ color: 0x166534, roughness: 0.9 });
  const darkMetal = new THREE.MeshStandardMaterial({ color: 0x2f3336, roughness: 0.5, metalness: 0.6 });
  const red = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.7 });
  const box = (w, h, d, m, x, y, z, rx = 0) => {
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
    b.position.set(x, y, z);
    b.rotation.x = rx;
    g.add(b);
    return b;
  };
  const cyl = (rT, rB, h, m, x, y, z) => {
    const c = new THREE.Mesh(new THREE.CylinderGeometry(rT, rB, h, 12), m);
    c.position.set(x, y, z);
    g.add(c);
    return c;
  };
  // canopy: flat green roof on 4 poles, slight tilt so rain would run off
  for (const dx of [-1.5, 1.5]) for (const dz of [-1.05, 1.05]) cyl(0.04, 0.04, 2.4, darkMetal, dx, 1.2, dz);
  box(3.4, 0.08, 2.4, green, 0, 2.45, 0, 0.08);
  // front counter (steel + wood top) + back counter
  box(2.6, 0.9, 0.7, steel, 0, 0.45, 0.2);
  box(2.7, 0.06, 0.8, wood, 0, 0.93, 0.2);
  box(2.6, 0.9, 0.5, steel, 0, 0.45, -0.85);
  // two pots on the counter
  cyl(0.16, 0.14, 0.22, darkMetal, -0.8, 1.07, 0.2);
  cyl(0.16, 0.14, 0.22, darkMetal, 0.8, 1.07, 0.2);
  // two red plastic stools in front of the counter
  for (const dx of [-0.7, 0.7]) {
    cyl(0.03, 0.03, 0.45, darkMetal, dx, 0.225, 1.0);
    cyl(0.18, 0.18, 0.05, red, dx, 0.47, 1.0);
  }
  // sign: canvas texture "大排檔", mounted on the canopy's front edge
  const c = document.createElement('canvas'); c.width = 256; c.height = 64;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#b91c1c'; ctx.fillRect(0, 0, 256, 64);
  ctx.fillStyle = '#fde047';
  ctx.font = 'bold 40px "PingFang TC", "Microsoft JhengHei", sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('大排檔', 128, 34);
  const signTex = new THREE.CanvasTexture(c);
  signTex.colorSpace = THREE.SRGBColorSpace;
  // two planes, one per side: a single DoubleSide plane mirrors the text
  // from behind (test 9). The back plane is rotated 180° so the text
  // reads correctly from both sides.
  const signMat = new THREE.MeshBasicMaterial({ map: signTex });
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 0.55), signMat);
  sign.position.set(0, 2.6, 1.18);
  g.add(sign);
  const signBack = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 0.55), signMat);
  signBack.position.set(0, 2.6, 1.16);
  signBack.rotation.y = Math.PI;
  g.add(signBack);
  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  g.position.set(tx, ty, tz);
  g.rotation.y = -Math.PI / 2;
  scene.add(g);
  stall = { group: g, pos: new THREE.Vector3(tx, ty, tz), yaw: -Math.PI / 2 };
}

// Stall collision: same push-out as collideBench, but the stall is
// rotated (front faces -X), so the test runs in the stall's local
// frame. Skipped while sitting and while flying above the sign.
function collideStall() {
  if (!stall || sitState !== 'stand') return;
  if (charPos.y > stall.pos.y + 3.0) return; // flying over the sign
  const dx = charPos.x - stall.pos.x, dz = charPos.z - stall.pos.z;
  const c = Math.cos(stall.yaw), s = Math.sin(stall.yaw);
  // world -> local (rotation.y = yaw maps local +Z to world -X)
  const lx = dx * c - dz * s;
  const lz = dx * s + dz * c;
  const hw = 1.7 + 0.4, hd = 1.2 + 0.4; // canopy footprint + character radius
  if (Math.abs(lx) > hw || Math.abs(lz) > hd) return; // outside
  const px = hw - Math.abs(lx), pz = hd - Math.abs(lz);
  let nx = lx, nz = lz;
  if (px <= pz) nx = Math.sign(lx || 1) * hw;
  else nz = Math.sign(lz || 1) * hd;
  // local -> world
  charPos.x = stall.pos.x + nx * c + nz * s;
  charPos.z = stall.pos.z - nx * s + nz * c;
}

const healthFillEl = document.getElementById('health-fill');
const healthTextEl = document.getElementById('health-text');
const buffTextEl = document.getElementById('buff-text');
function updateHealthUI() {
  healthFillEl.style.width = (health / HEALTH_MAX * 100) + '%';
  healthFillEl.style.background = health < 30 ? '#ef4444' : (health < 60 ? '#f59e0b' : '#22c55e');
  healthTextEl.textContent = '體力 ' + Math.round(health) + '/' + HEALTH_MAX;
}

let lastBuffText = null;
function updateBuffUI() {
  // per-frame (called from animate): the countdown ticks every second
  const left = speedBuffUntil - clock.elapsedTime;
  const text = left > 0 ? '跑速提升：' + Math.ceil(left) + ' 秒' : '';
  if (text !== lastBuffText) {
    lastBuffText = text;
    buffTextEl.textContent = text;
  }
}

function applyEatEffects() {
  eatCount++;
  health = Math.min(HEALTH_MAX, health + EAT_HEAL);
  speedBuffUntil = clock.elapsedTime + SPEED_BUFF_SECS;
  lastEatAt = clock.elapsedTime;
  updateHealthUI();
  updateBuffUI();
  showToast('吃飽了！跑速提升 60 秒', 3000);
}

function eatFood() {
  // E key / button near the food stall. Guards mirror drinkWater
  // (walk mode, on foot, not sitting/driving, no one-shot playing).
  // Unlike drinking, eating works without Bryce: the effects apply
  // even before the Eating clip lands (console.warn only).
  if (!stall) return;
  if (mode !== 'walk' || flying) return;
  if (sitState !== 'stand') return;
  if (carState !== 'none') return;
  if (bikeState !== 'none') return;
  const d = Math.hypot(charPos.x - stall.pos.x, charPos.z - stall.pos.z);
  if (d > EAT_RANGE) return;
  if (bryce && bryce.oneShot) return; // wait for a move to finish
  if (clock.elapsedTime - lastEatAt < EAT_COOLDOWN) return;
  if (bryce && bryce.clips['Eating']) {
    // movement locks while the clip plays (updateWalk zeroes move
    // while bryce.oneShot is set, same as Drinking)
    playOneShot('Eating');
  } else {
    console.warn('Eating clip not loaded yet — applying effects without animation');
  }
  applyEatEffects();
}

// Fall damage: called from updateWalk when a walk-mode fall lands.
// Drops of 8m or less are free; past that, 3 health per metre, capped
// at 50 per fall. At 0 health the character respawns at the spawn
// with full health (the buff, if any, is kept).
function applyFallDamage(drop) {
  const dmg = Math.min(FALL_DAMAGE_CAP, Math.round((drop - FALL_DAMAGE_MIN) * FALL_DAMAGE_PER_M));
  health -= dmg;
  if (health <= 0) {
    health = 0;
    updateHealthUI();
    spawnCharacter(); // teleports home and resets the fall tracker
    health = HEALTH_MAX;
    updateHealthUI();
    showToast('你摔倒了，已回到出生點', 4000);
  } else {
    updateHealthUI();
    showToast('摔了一跤！體力 -' + dmg, 3000);
  }
}

// ---------- bed + sleeping (KayKit 'Sleeping' loop + fades) ----------
// One procedural bed on the pier plaza, 8m west of the spawn (bench is
// 6m south, car 9m north, food stall 8m east — the four never crowd
// each other). Sleeping restores health to full. The 19:00 Blender
// batch delivered only the 'Sleeping' loop (KayKit Lie_Idle, 2.67s) —
// there are NO Lie_Down / Lie_StandUp clips, so both transitions are
// short black fades that mask the pose snap (fade in, switch pose
// behind the black, fade out). State machine: 'awake' -> E near bed ->
// 'lying' (fade, ~1.1s) -> 'asleep' ('Sleeping' loop, persistent until
// E) -> 'waking' (fade, ~1.1s) -> 'awake'. The health restore applies
// on waking up, so a cancelled sleep restores nothing. Movement + J/K/L
// lock in every state except 'awake'; the transitions ignore E so a
// double-tap can't desync the state. Without Bryce (or with the old
// 12-clip .glb), the fade fallback still runs: one ~3.7s black sleep
// that wakes on its own (E is ignored during it).
let bed = null; // { group, pos, sleepPos, sleepYaw }
let sleepState = 'awake';
let sleepClipPath = false; // true when the current sleep uses the Sleeping clip (persistent, wakeable by E); false for the fade fallback (auto-wakes)
const SLEEP_RANGE = 2.5;
const SLEEP_FADE_MS = 1000;  // must match the #sleep-fade CSS transition
const SLEEP_BLACK_MS = 1500; // how long the screen stays black (no-clip fallback)
// The Sleeping clip holds the hips at rest height (0.967m above the
// origin, FK-measured from bryce_animated.glb v2) with the body lying
// flat, so the body's underside is ~0.85m above the origin. The
// mattress top is 0.46m: the origin must sit 0.38m BELOW the bed's
// ground level for the back to rest on the mattress (verify by
// playtest). updateWalk aims charPos.y at this height while asleep
// instead of the ground.
const SLEEP_Y_OFFSET = -0.38;

function createBed() {
  if (bed) { scene.remove(bed.group); bed = null; }
  if (!model) return;
  // bed 8m west of the spawn, on the open plaza; long axis along X,
  // headboard at the west end. The sleeper faces east (+X, toward the
  // spawn) and lies back, head landing at the west end — see sleepPos.
  const sx = SPAWN_RAW.x - modelCenter.x;
  const sz = SPAWN_RAW.z - modelCenter.z;
  const bx = sx - 8, bz = sz;
  const by = groundHeight(bx, bz, 50);
  const g = new THREE.Group();
  const wood = new THREE.MeshStandardMaterial({ color: 0x8b5a2b, roughness: 0.8 });
  const sheet = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.9 });
  const blanket = new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.9 });
  const box = (w, h, d, m, x, y, z) => {
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
    b.position.set(x, y, z);
    g.add(b);
    return b;
  };
  // frame + legs (frame top at 0.28m)
  for (const dx of [-1.0, 1.0]) for (const dz of [-0.5, 0.5]) box(0.08, 0.15, 0.08, wood, dx, 0.075, dz);
  box(2.2, 0.13, 1.2, wood, 0, 0.215, 0);
  // headboard at the west end
  box(0.08, 0.8, 1.2, wood, -1.06, 0.4, 0);
  // mattress: white, top at ~0.46m
  box(2.1, 0.18, 1.1, sheet, 0, 0.37, 0);
  // pillow at the head (west) end
  box(0.5, 0.1, 0.7, sheet, -0.75, 0.51, 0);
  // blanket over the foot two-thirds
  box(1.25, 0.06, 1.12, blanket, 0.4, 0.49, 0);
  // canopy: 4 wooden posts + a slanted canvas roof (same recipe as the
  // food stall's, smaller) — the bed sat exposed on the pavement
  // (test 11⑤). Posts stand just outside the frame, inside the
  // collision box, so the player can't walk through them.
  const canvas = new THREE.MeshStandardMaterial({ color: 0xe8e0d0, roughness: 0.9 });
  for (const dx of [-1.15, 1.15]) for (const dz of [-0.7, 0.7]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 2.3, 8), wood);
    post.position.set(dx, 1.15, dz);
    g.add(post);
  }
  const roof = box(2.7, 0.06, 1.8, canvas, 0, 2.25, 0);
  roof.rotation.z = 0.06; // slight tilt along the bed's long axis, so rain would run off
  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  g.position.set(bx, by, bz);
  scene.add(g);
  // sleep spot: the Sleeping loop has no root motion — the hips stay at
  // the origin, the head lies 0.53m behind the facing direction and the
  // feet 0.5-0.68m ahead (FK-measured from bryce_animated.glb v2). The
  // sleeper faces east (+X, toward the spawn), so the head lands west
  // (toward the headboard): origin at bx - 0.22 puts the head on the
  // pillow (centre -0.75) and the feet inside the bed (+0.46). The old
  // +0.85 assumed a root-motion Lie_Down that never shipped.
  bed = {
    group: g,
    pos: new THREE.Vector3(bx, by, bz),
    sleepPos: new THREE.Vector3(bx - 0.22, by, bz),
    sleepYaw: Math.PI / 2 // facing +X (east, toward the spawn)
  };
}

// Bed collision: same push-out as collideBench (the bed is axis-aligned,
// no rotation, so the test is plain). Skipped while asleep (the sleeper
// is meant to be on the bed) and while flying above it.
function collideBed() {
  if (!bed || sleepState !== 'awake') return;
  if (charPos.y > bed.pos.y + 1.2) return; // flying over it
  const hw = 1.1 + 0.4, hd = 0.6 + 0.4; // frame half-extents + character radius
  const lx = charPos.x - bed.pos.x, lz = charPos.z - bed.pos.z;
  if (Math.abs(lx) > hw || Math.abs(lz) > hd) return; // outside
  const dx = hw - Math.abs(lx), dz = hd - Math.abs(lz);
  if (dx <= dz) charPos.x = bed.pos.x + Math.sign(lx || 1) * hw;
  else charPos.z = bed.pos.z + Math.sign(lz || 1) * hd;
}

// Health lives in the eating section (`health` + updateHealthUI()).
// Defensive: if this block is ever merged before eating lands, fall
// back to painting the bar full directly (the next eat/damage event
// resyncs it from the real variable).
function restoreHealthFull() {
  if (typeof health !== 'undefined' && typeof updateHealthUI === 'function') {
    health = (typeof HEALTH_MAX !== 'undefined') ? HEALTH_MAX : 100;
    updateHealthUI();
  } else {
    const f = document.getElementById('health-fill');
    const t = document.getElementById('health-text');
    if (f) { f.style.width = '100%'; f.style.background = '#22c55e'; }
    if (t) t.textContent = '體力 100/100';
  }
  showToast('睡了一覺，體力回滿了', 3000);
}

const sleepFadeEl = document.getElementById('sleep-fade');
let sleepFadeTimers = []; // setTimeout ids for the no-clip fallback sequence
function clearSleepFadeTimers() {
  for (const t of sleepFadeTimers) clearTimeout(t);
  sleepFadeTimers = [];
}
function sleepFadeFallback() {
  // No clips yet: fade to black, hold, fade back — the sleep happens
  // behind the fade. Every step re-checks sleepState so a cancel
  // (mode switch / respawn) stops the sequence cold.
  sleepFadeEl.style.opacity = '1';
  sleepFadeTimers.push(setTimeout(() => {
    if (sleepState !== 'lying') return;
    sleepState = 'asleep';
    sleepFadeTimers.push(setTimeout(() => {
      if (sleepState !== 'asleep') return;
      sleepFadeEl.style.opacity = '0';
      sleepFadeTimers.push(setTimeout(() => {
        if (sleepState !== 'asleep') return;
        sleepState = 'awake';
        restoreHealthFull();
      }, SLEEP_FADE_MS + 100));
    }, SLEEP_BLACK_MS));
  }, SLEEP_FADE_MS + 100));
}

function trySleep() {
  // A: the room bed sleeps exactly like the plaza bed — which bed is
  // active depends on where the player is standing
  const activeBed = inRoom ? roomBed : bed;
  if (!activeBed) return;
  if (mode !== 'walk' || flying) return;
  if (sitState !== 'stand') return; // not while sitting down
  if (carState !== 'none') return; // not while in the car
  if (bikeState !== 'none') return; // not while riding
  if (sleepState === 'awake') {
    const d = Math.hypot(charPos.x - activeBed.pos.x, charPos.z - activeBed.pos.z);
    if (d > SLEEP_RANGE) return;
    if (bryce && bryce.oneShot) return; // wait for a move to finish
    sleepState = 'lying';
    // snap to the sleep spot (v1: no walk-up animation), like toggleSit
    charPos.copy(activeBed.sleepPos);
    charPos.y += SLEEP_Y_OFFSET; // the clip lies the body ~0.85m above the origin; sink it onto the mattress
    charYaw = activeBed.sleepYaw;
    charGroup.position.copy(charPos);
    charGroup.rotation.y = charYaw;
    if (bryce) {
      bryce.group.position.copy(charPos);
      bryce.group.rotation.y = charYaw;
    }
    // No Lie_Down / Lie_StandUp clips exist (the 19:00 batch shipped
    // only the Sleeping loop), so the transitions are fades: fade to
    // black, switch to the lying loop behind the black, fade back in.
    // The sleep is persistent — it lasts until the player wakes (E).
    if (bryce && bryce.clips['Sleeping']) {
      sleepClipPath = true;
      sleepFadeEl.style.opacity = '1';
      sleepFadeTimers.push(setTimeout(() => {
        if (sleepState !== 'lying') return; // cancelled (mode switch / reset)
        sleepState = 'asleep';
        playLoco('Sleeping');
        sleepFadeEl.style.opacity = '0';
      }, SLEEP_FADE_MS + 100));
    } else {
      // clips not loaded yet (or no Bryce at all): the fade stands in
      sleepClipPath = false;
      if (bryce) console.warn('Sleeping clip not loaded yet — using fade fallback');
      sleepFadeFallback();
    }
  } else if (sleepState === 'asleep') {
    if (bryce && bryce.oneShot) return;
    if (sleepClipPath) {
      // fade masks the snap back to standing, then restore health
      sleepState = 'waking';
      sleepFadeEl.style.opacity = '1';
      sleepFadeTimers.push(setTimeout(() => {
        if (sleepState !== 'waking') return; // cancelled
        sleepState = 'awake';
        sleepClipPath = false;
        playLoco('Idle');
        sleepFadeEl.style.opacity = '0';
        restoreHealthFull();
      }, SLEEP_FADE_MS + 100));
    }
    // fade path: the sequence finishes on its own in ~3.7s; E during
    // the black screen is ignored
  }
  // 'lying' / 'waking' transitions ignore E
}

function cancelSleep() {
  // force back to awake (mode switch / respawn). The in-flight
  // one-shot (if any) still finishes on its own, but its onDone is
  // guarded by sleepState and returns early; updateWalk's playLoco('Idle')
  // then takes over on the next frame. Any pending fade timers are
  // cleared and the overlay is forced transparent.
  if (sleepState === 'awake') return;
  sleepState = 'awake';
  sleepClipPath = false;
  clearSleepFadeTimers();
  sleepFadeEl.style.opacity = '0';
}

// E-key dispatcher: one key, three interactions (bench / stall / bed,
// plus waking up / standing up). Already-in-a-state exits win first;
// otherwise the nearest in-range interaction wins, so E stays
// deterministic even if two ranges ever overlap.
function tryInteract() {
  if (sleepState !== 'awake') { trySleep(); return; }
  if (sitState !== 'stand') { toggleSit(); return; }
  let best = null, bestD = Infinity;
  if (inRoom) {
    // room interactions only: the bed sleeps, the wardrobe opens dress-up
    if (roomBed) {
      const d = Math.hypot(charPos.x - roomBed.pos.x, charPos.z - roomBed.pos.z);
      if (d <= SLEEP_RANGE && d < bestD) { best = 'sleep'; bestD = d; }
    }
    if (roomWardrobe) {
      const d = Math.hypot(charPos.x - roomWardrobe.pos.x, charPos.z - roomWardrobe.pos.z);
      if (d <= WARDROBE_RANGE && d < bestD) { best = 'dressup'; bestD = d; }
    }
  } else {
    if (bench) {
      const d = Math.hypot(charPos.x - bench.pos.x, charPos.z - bench.pos.z);
      if (d <= SIT_RANGE && d < bestD) { best = 'sit'; bestD = d; }
    }
    if (stall) {
      const d = Math.hypot(charPos.x - stall.pos.x, charPos.z - stall.pos.z);
      if (d <= EAT_RANGE && d < bestD) { best = 'eat'; bestD = d; }
    }
    if (bed) {
      const d = Math.hypot(charPos.x - bed.pos.x, charPos.z - bed.pos.z);
      if (d <= SLEEP_RANGE && d < bestD) { best = 'sleep'; bestD = d; }
    }
    const tn = nearestTalkNpc();
    if (tn && tn.d < bestD) { best = 'talk'; bestD = tn.d; }
  }
  if (best === 'talk') talkToNpc();
  else if (best === 'sit') toggleSit();
  else if (best === 'eat') eatFood();
  else if (best === 'sleep') trySleep();
  else if (best === 'dressup') openDressUp();
}

function updateDrive(dt) {
  // arcade driving: W/S (or the touch joystick) throttle + brake/
  // reverse, A/D (or joystick left/right) steering, Shift for the
  // faster top speed. Building collision: collideCar() below, against
  // the baked footprint grid (roads.json / buildings-collision.json).
  const running = keys['ShiftLeft'] || keys['ShiftRight'] || touchRun;
  const maxSpeed = running ? CAR_MAX_FAST : CAR_MAX_SPEED;
  // throttle: keyboard wins if held, else the touch joystick (push
  // up = accelerate, push down = brake/reverse, analog like walking)
  let throttle = 0;
  if (keys['KeyW']) throttle = 1;
  else if (keys['KeyS']) throttle = -1;
  else if (joy.active) throttle = -joy.y;
  if (throttle > 0) car.speed += CAR_ACCEL * throttle * dt;
  else if (throttle < 0) {
    // brake hard while moving forward, reverse once stopped
    car.speed -= (car.speed > 0.5 ? CAR_BRAKE : CAR_ACCEL * 0.6) * -throttle * dt;
  } else {
    // coast down: rolling drag + air drag (never overshoots past 0)
    car.speed -= Math.sign(car.speed) * Math.min(Math.abs(car.speed), (0.5 + Math.abs(car.speed) * CAR_DRAG) * dt);
  }
  car.speed = THREE.MathUtils.clamp(car.speed, -CAR_MAX_REVERSE, maxSpeed);
  // steering: needs motion (no turning at a standstill), reversed in reverse.
  // Joystick: push right (joy.x > 0) turns right (yaw decreases toward -X).
  const steer = THREE.MathUtils.clamp(
    (keys['KeyA'] ? 1 : 0) - (keys['KeyD'] ? 1 : 0) - (joy.active ? joy.x : 0), -1, 1);
  const grip = Math.min(1, Math.abs(car.speed) / 4);
  car.yaw += steer * 1.1 * grip * Math.sign(car.speed) * dt;
  const fwd = new THREE.Vector3(Math.sin(car.yaw), 0, Math.cos(car.yaw));
  car.pos.addScaledVector(fwd, car.speed * dt);
  // stay inside the map (same bounds as the walker)
  if (bounds) {
    let hit = false;
    if (car.pos.x < bounds.minX) { car.pos.x = bounds.minX; hit = true; }
    if (car.pos.x > bounds.maxX) { car.pos.x = bounds.maxX; hit = true; }
    if (car.pos.z < bounds.minZ) { car.pos.z = bounds.minZ; hit = true; }
    if (car.pos.z > bounds.maxZ) { car.pos.z = bounds.maxZ; hit = true; }
    if (hit) { car.speed = 0; showBoundaryToast(); }
  }
  // building collision first (stops the car at walls), then the ground:
  // on a road, ease toward the smooth road surface; off-road, back to
  // the terrain heightfield. The blend (plus the Y lerp below) keeps
  // road entry/exit smooth instead of a step.
  collideCar();
  let gy = groundHeight(car.pos.x, car.pos.z, car.pos.y);
  const rh = roadHeight(car.pos.x, car.pos.z);
  if (rh !== null) {
    lastRoadH = rh;
    roadBlend = Math.min(1, roadBlend + dt * 8);
  } else {
    roadBlend = Math.max(0, roadBlend - dt * 8);
  }
  if (roadBlend > 0) gy = gy + (lastRoadH - gy) * roadBlend;
  car.pos.y += (gy - car.pos.y) * Math.min(1, dt * 6);
  car.group.position.copy(car.pos);
  car.group.rotation.y = car.yaw;
  // the character rides along: nav HUD + shadow focus track charPos
  charPos.copy(car.pos);
  charYaw = car.yaw;
  charGroup.position.copy(charPos);
  charGroup.rotation.y = charYaw;
  if (bryce) {
    bryce.group.position.copy(carLocalToWorld(CAR_SEAT_LOCAL));
    bryce.group.rotation.y = car.yaw;
    playLoco('Driving');
  }
  // chase camera: orbit with the walk camera's yaw (drag works while
  // driving, so the player can swing to the side and see the driver),
  // at a LOW pitch — the seated head-top (1.42m) is only 5cm below the
  // roof underside, so a high camera looks over the roof and the driver
  // is invisible (measured: the chase cam's sight line to the head hits
  // the roof slab). drivePitch is local: camPitch itself is untouched,
  // so the walk camera is unaffected after exiting.
  const target = new THREE.Vector3(car.pos.x, car.pos.y + 2.2, car.pos.z);
  const drivePitch = Math.min(camPitch, 0.10);
  const off = new THREE.Vector3(
    Math.sin(camYaw) * Math.cos(drivePitch),
    Math.sin(drivePitch),
    Math.cos(camYaw) * Math.cos(drivePitch)
  ).multiplyScalar(camDist);
  const desired = target.clone().add(off);
  clampCameraToBuildings(target, desired);
  camera.position.lerp(desired, Math.min(1, dt * 5));
  camera.lookAt(target);
}

// ---------- motorcycle + riding (CMU 128_01 Riding / Sitting Idle fallback) ----------
// One procedural motorcycle on the pier plaza, 10m south-east of the
// spawn (x +8, z +10), facing the harbour (+Z, same as the spawn).
// Clear of the bench (spawn south 6m), the car (spawn north 9m) and
// the food stall (~8m east of spawn) — re-check the stall distance
// at merge time (the stall section was still being written when this
// patch was prepared). Riding is Bryce-only. State machine:
// 'none' -> F near the bike -> 'mounting' (instant in v1: no get-on
// clip exists in CMU/Mixamo, so the mount is a snap like sitting)
// -> 'riding' (Riding loop; W/S throttle, A/D steering, lean into
// turns) -> F -> 'dismounting' (instant snap to the ground beside the
// bike) -> 'none'. Collision: collideBike() — one circle (r=0.6)
// against the baked footprint grid. The bike is the EH98 Cafe Racer
// GLB from R2 (independent load, like Bryce); the procedural bike
// survives as a load-error fallback (buildProceduralBike).
let bike = null; // { group, pos, yaw, speed, lean, seatLocal, seatLocalFallback, wheelF, wheelR, steer, steerBaseX, wheelFBaseX, spinF, spinR, steerAngle, stand, eh98 }
let bikeState = 'none';
const BIKE_RANGE = 3;
const BIKE_ACCEL = 10, BIKE_BRAKE = 24, BIKE_DRAG = 0.9;
const BIKE_MAX_SPEED = 24, BIKE_MAX_FAST = 38, BIKE_MAX_REVERSE = 5; // quicker + faster than the car (15/25 -> 19.5/32.5); tune by playtest
const BIKE_LEAN_MAX = 0.3; // max roll into a turn (radians)
const BIKE_WHEEL_R_F = 0.31, BIKE_WHEEL_R_R = 0.32; // EH98 measured wheel radii (m)
const BIKE_STEER_MAX = 0.35; // max fork yaw (radians)
const BIKE_MOUNT_LOCAL = new THREE.Vector3(0.8, 0, 0); // left side, like mounting a real bike
// Seat (EH98, Blender-measured 2026-11-23): Seat empty at 0.93m,
// grips at 0.90m (0.62m ahead of the seat, 0.03m BELOW it — low cafe
// bars), pegs at 0.38m (directly under the seat). The model faces -Z
// and turns 180° inside the group, so the seat sits at group z=-0.22.
// Riding hips are 0.113m above the character origin, so the origin
// rides at 0.93 - 0.113 = 0.817m; Sitting Idle hips (0.534m) take
// 0.93 - 0.534 = 0.396m. updateRide picks per clip, so a cached old
// .glb doesn't float the rider above the seat.
// Hands: the upright Riding clip leaves the hands 0.606m above and
// 0.358m behind the grips with the hips on the seat; the 1.3-rad
// distributed spine lean (70/30 Spine/Spine1) plus two-bone hand IK
// (applyRideLean + applyRideIK) puts the hands on the grips
// (headless-measured 0.000m, elbow flex ~37-41 deg; feet stay on
// the pegs — 0.155m off, good enough).
const BIKE_SEAT_LOCAL = new THREE.Vector3(0, 0.817, -0.22);
const BIKE_SEAT_LOCAL_FALLBACK = new THREE.Vector3(0, 0.396, -0.22); // Sitting Idle (old 12-clip .glb)
const BIKE_SEAT_LOCAL_PROC = new THREE.Vector3(0, 0.69, -0.1); // procedural fallback: seat box top 0.85m
const BIKE_SEAT_LOCAL_PROC_FALLBACK = new THREE.Vector3(0, 0.35, -0.1);

function bikeLocalToWorld(local) {
  // rotate a bike-local offset by the bike's yaw, add the bike position
  const c = Math.cos(bike.yaw), s = Math.sin(bike.yaw);
  return new THREE.Vector3(
    bike.pos.x + local.x * c + local.z * s,
    bike.pos.y + local.y,
    bike.pos.z - local.x * s + local.z * c
  );
}

const EH98_BIKE_URL = R2_BASE + '/cafe_racer.glb';
function createBike() {
  if (bike) { scene.remove(bike.group); bike = null; }
  if (!model) return;
  // 10m south-east of the spawn on the open plaza (17m+ clear of
  // buildings): 8m east, 10m south of the spawn point
  const sx = SPAWN_RAW.x - modelCenter.x + 8;
  const sz = SPAWN_RAW.z - modelCenter.z + 10;
  const by = groundHeight(sx, sz, 50);
  const g = new THREE.Group();
  g.position.set(sx, by, sz);
  g.rotation.y = 0; // facing south (+Z), same as the spawn
  scene.add(g);
  bike = { group: g, pos: new THREE.Vector3(sx, by, sz), yaw: 0, speed: 0, lean: 0,
    seatLocal: BIKE_SEAT_LOCAL, seatLocalFallback: BIKE_SEAT_LOCAL_FALLBACK,
    wheelF: null, wheelR: null, steer: null, steerBaseX: 0, wheelFBaseX: 0,
    spinF: 0, spinR: 0, steerAngle: 0, stand: null, eh98: false };
  // EH98 Cafe Racer: independent .glb from R2 (like bryce_animated.glb,
  // NOT merged into the map file). The GLB faces -Z; the demo's bike
  // convention faces +Z, so the model turns 180° inside the group.
  // The bike object exists immediately (tryBike/prompt don't wait for
  // the 321KB download); the callbacks guard against a stale load.
  loader.load(EH98_BIKE_URL, (gl) => {
    if (!bike || bike.group !== g) return;
    const m = gl.scene;
    m.rotation.y = Math.PI;
    m.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    g.add(m);
    bike.wheelF = m.getObjectByName('Wheel_F');
    bike.wheelR = m.getObjectByName('Wheel_R');
    bike.steer = m.getObjectByName('Steer');
    bike.gripL = m.getObjectByName('Grip_L'); // ride hand-IK targets
    bike.gripR = m.getObjectByName('Grip_R');
    bike.stand = m.getObjectByName('Stand');
    if (bike.wheelF) bike.wheelFBaseX = bike.wheelF.rotation.x;
    if (bike.steer) bike.steerBaseX = bike.steer.rotation.x;
    bike.eh98 = true;
    console.log('EH98 Cafe Racer loaded');
  }, undefined, () => {
    if (!bike || bike.group !== g) return;
    console.warn('cafe_racer.glb not found, using procedural bike');
    buildProceduralBike(g);
    bike.seatLocal = BIKE_SEAT_LOCAL_PROC;
    bike.seatLocalFallback = BIKE_SEAT_LOCAL_PROC_FALLBACK;
  });
}

function buildProceduralBike(g) {
  // fallback if the EH98 .glb fails to load (same pattern as the
  // procedural character): the old box-built bike, kept working.
  const paint = new THREE.MeshStandardMaterial({ color: 0x8a2020, roughness: 0.35, metalness: 0.6 });
  const frame = new THREE.MeshStandardMaterial({ color: 0x2f3336, roughness: 0.5, metalness: 0.6 });
  const tyre = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.9 });
  const seatMat = new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.9 });
  const chrome = new THREE.MeshStandardMaterial({ color: 0x9aa0a6, roughness: 0.4, metalness: 0.7 });
  const light = new THREE.MeshStandardMaterial({ color: 0xfff6c9, roughness: 0.3, emissive: 0x555533 });
  const tail = new THREE.MeshStandardMaterial({ color: 0x7f1d1d, roughness: 0.3, emissive: 0x550000 });
  const box = (w, h, d, m, x, y, z, rx = 0) => {
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
    b.position.set(x, y, z);
    b.rotation.x = rx;
    g.add(b);
    return b;
  };
  box(0.16, 0.22, 1.3, frame, 0, 0.55, 0);          // frame
  box(0.34, 0.26, 0.5, paint, 0, 0.78, 0.15);       // fuel tank
  box(0.3, 0.1, 0.55, seatMat, 0, 0.8, -0.35);      // seat (top 0.85m)
  box(0.2, 0.05, 0.4, paint, 0, 0.68, 0.75);        // front fender
  box(0.16, 0.12, 0.06, light, 0, 0.82, 0.86);      // headlight
  box(0.12, 0.06, 0.04, tail, 0, 0.72, -0.95);      // tail light
  // handlebar + steering column (column leans back toward the rider)
  const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.6, 8), chrome);
  bar.rotation.z = Math.PI / 2;
  bar.position.set(0, 1.0, 0.55);
  g.add(bar);
  const column = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.5, 8), frame);
  column.rotation.x = -0.4;
  column.position.set(0, 0.75, 0.62);
  g.add(column);
  // exhaust pipe, right side
  const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.7, 10), chrome);
  exhaust.rotation.x = Math.PI / 2;
  exhaust.position.set(0.14, 0.32, -0.3);
  g.add(exhaust);
  // wheels: 0.33m radius, 1.5m wheelbase (front +0.75, rear -0.75)
  const wheelGeo = new THREE.CylinderGeometry(0.33, 0.33, 0.12, 16);
  const hubGeo = new THREE.CylinderGeometry(0.12, 0.12, 0.14, 12);
  for (const wz of [0.75, -0.75]) {
    const w = new THREE.Mesh(wheelGeo, tyre);
    w.rotation.z = Math.PI / 2;
    w.position.set(0, 0.33, wz);
    g.add(w);
    const hub = new THREE.Mesh(hubGeo, chrome);
    hub.rotation.z = Math.PI / 2;
    hub.position.set(0, 0.33, wz);
    g.add(hub);
  }
  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
}

function tryBike() {
  if (!bryce || !bike) return; // Bryce only
  if (mode !== 'walk' || flying) return;
  if (sitState !== 'stand') return; // can't ride while sitting down
  if (carState !== 'none') return; // can't ride while in the car
  if (bikeState === 'none') {
    const d = Math.hypot(charPos.x - bike.pos.x, charPos.z - bike.pos.z);
    if (d > BIKE_RANGE) return;
    if (bryce.oneShot) return; // wait for a move (e.g. punch) to finish
    // snap beside the bike (v1: no mount animation — no get-on clip
    // exists in CMU/Mixamo; the mount is a snap like sitting)
    bikeState = 'mounting';
    const mount = bikeLocalToWorld(BIKE_MOUNT_LOCAL);
    charPos.set(mount.x, groundHeight(mount.x, mount.z, bike.pos.y), mount.z);
    charYaw = bike.yaw;
    charGroup.position.copy(charPos);
    charGroup.rotation.y = charYaw;
    bryce.group.position.copy(charPos);
    bryce.group.rotation.y = charYaw;
    bryce.group.rotation.z = 0;
    _prevPos.copy(charPos); // so the speedometer doesn't spike on the mount snap (same as the car enter fix)
    bikeState = 'riding';
    playLoco(bryce.clips['Riding'] ? 'Riding' : 'Sitting Idle');
  } else if (bikeState === 'riding') {
    if (bryce.oneShot) return;
    bikeState = 'dismounting';
    bike.speed = 0;
    exitBikeToGround();
  }
  // 'mounting' / 'dismounting' are instant in v1 (no clips) — the
  // states exist so a future mount/dismount clip can hook in here,
  // mirroring the car's 'entering' / 'exiting'.
}

function exitBikeToGround() {
  // Bryce back on the ground beside the bike, walk mode resumes.
  // Reset the lean on BOTH groups: updateWalk only ever sets
  // rotation.y, so a leftover rotation.z would tilt the rider forever.
  const mount = bikeLocalToWorld(BIKE_MOUNT_LOCAL);
  charPos.set(mount.x, groundHeight(mount.x, mount.z, bike.pos.y), mount.z);
  charYaw = bike.yaw;
  charGroup.position.copy(charPos);
  charGroup.rotation.y = charYaw;
  bryce.group.position.copy(charPos);
  bryce.group.rotation.y = charYaw;
  bryce.group.rotation.z = 0;
  _prevPos.copy(charPos); // so the speedometer doesn't spike on the dismount snap (same as the car exit fix)
  bike.lean = 0;
  bike.group.rotation.z = 0;
  if (bike.stand) bike.stand.visible = true; // kickstand back down
  bikeState = 'none';
  playLoco('Idle');
}

function cancelBike() {
  // force off the bike without the animation (mode switch / respawn).
  // Same shape as cancelCar: the in-flight state is reset here and
  // updateWalk's playLoco('Idle') takes over on the next frame.
  if (bikeState === 'none') return;
  if (bike) exitBikeToGround(); // also resets bikeState + plays Idle
  else bikeState = 'none';
}

// Bike collision: one circle at the bike centre (v1: the nose/tail can
// clip a wall slightly at an angle — the bike is 2.2m long, the circle
// is 1.2m across). A push stops the bike dead (same as the car).
function collideBike() {
  if (!footGrid || !bike) return;
  if (collideFootprint(bike.pos, 0.6)) bike.speed = 0;
}

function updateRide(dt) {
  // arcade riding, mirroring updateDrive: W/S (or the touch joystick)
  // throttle + brake/reverse, A/D (or joystick left/right) steering,
  // Shift for the faster top speed. The bike leans into turns
  // (rotation.z on the bike group AND the rider — Euler order XYZ
  // applies the Z roll around the local forward axis before the Y
  // heading, which is exactly the lean we want).
  const running = keys['ShiftLeft'] || keys['ShiftRight'] || touchRun;
  const maxSpeed = running ? BIKE_MAX_FAST : BIKE_MAX_SPEED;
  let throttle = 0;
  if (keys['KeyW']) throttle = 1;
  else if (keys['KeyS']) throttle = -1;
  else if (joy.active) throttle = -joy.y;
  if (throttle > 0) bike.speed += BIKE_ACCEL * throttle * dt;
  else if (throttle < 0) {
    // brake hard while moving forward, reverse once stopped
    bike.speed -= (bike.speed > 0.5 ? BIKE_BRAKE : BIKE_ACCEL * 0.6) * -throttle * dt;
  } else {
    // coast down: rolling drag + air drag (never overshoots past 0)
    bike.speed -= Math.sign(bike.speed) * Math.min(Math.abs(bike.speed), (0.5 + Math.abs(bike.speed) * BIKE_DRAG) * dt);
  }
  bike.speed = THREE.MathUtils.clamp(bike.speed, -BIKE_MAX_REVERSE, maxSpeed);
  // steering: needs motion (no turning at a standstill), reversed in reverse.
  // Bikes turn quicker than the car (1.3 vs 1.1) — first guess, tune by playtest.
  const steer = THREE.MathUtils.clamp(
    (keys['KeyA'] ? 1 : 0) - (keys['KeyD'] ? 1 : 0) - (joy.active ? joy.x : 0), -1, 1);
  const grip = Math.min(1, Math.abs(bike.speed) / 4);
  bike.yaw += steer * 1.3 * grip * Math.sign(bike.speed) * dt;
  // lean: turning left (steer > 0) leans the top toward +X, the left
  // side when facing +Z — that is a negative rotation.z. No lean at a
  // standstill (grip = 0); eased so it doesn't snap.
  const targetLean = -steer * BIKE_LEAN_MAX * grip;
  bike.lean += (targetLean - bike.lean) * Math.min(1, dt * 6);
  const fwd = new THREE.Vector3(Math.sin(bike.yaw), 0, Math.cos(bike.yaw));
  bike.pos.addScaledVector(fwd, bike.speed * dt);
  // stay inside the map (same bounds as the walker and the car)
  if (bounds) {
    let hit = false;
    if (bike.pos.x < bounds.minX) { bike.pos.x = bounds.minX; hit = true; }
    if (bike.pos.x > bounds.maxX) { bike.pos.x = bounds.maxX; hit = true; }
    if (bike.pos.z < bounds.minZ) { bike.pos.z = bounds.minZ; hit = true; }
    if (bike.pos.z > bounds.maxZ) { bike.pos.z = bounds.maxZ; hit = true; }
    if (hit) { bike.speed = 0; showBoundaryToast(); }
  }
  // building collision first (stops the bike at walls), then the ground:
  // on a road, ease toward the smooth road surface; off-road, back to
  // the terrain heightfield. roadBlend/lastRoadH are shared with the
  // car — only one vehicle drives at a time, and the blend re-derives
  // from the current position every frame, so sharing is safe.
  collideBike();
  let gy = groundHeight(bike.pos.x, bike.pos.z, bike.pos.y);
  const rh = roadHeight(bike.pos.x, bike.pos.z);
  if (rh !== null) {
    lastRoadH = rh;
    roadBlend = Math.min(1, roadBlend + dt * 8);
  } else {
    roadBlend = Math.max(0, roadBlend - dt * 8);
  }
  if (roadBlend > 0) gy = gy + (lastRoadH - gy) * roadBlend;
  bike.pos.y += (gy - bike.pos.y) * Math.min(1, dt * 6);
  bike.group.position.copy(bike.pos);
  bike.group.rotation.set(0, bike.yaw, bike.lean);
  // EH98: spin the wheels (axles are local X; the model faces -Z, so
  // forward motion is a negative local-X spin) and steer the fork with
  // the input (eased); the kickstand hides while riding. All no-ops
  // until the .glb lands (or for the procedural fallback).
  if (bike.eh98) {
    bike.spinF -= (bike.speed * dt) / BIKE_WHEEL_R_F;
    bike.spinR -= (bike.speed * dt) / BIKE_WHEEL_R_R;
    if (bike.wheelF) bike.wheelF.rotation.x = bike.wheelFBaseX + bike.spinF;
    if (bike.wheelR) bike.wheelR.rotation.x = bike.spinR;
    bike.steerAngle += (THREE.MathUtils.clamp(steer, -1, 1) * BIKE_STEER_MAX - bike.steerAngle) * Math.min(1, dt * 8);
    if (bike.steer) bike.steer.rotation.set(bike.steerBaseX, bike.steerAngle, 0);
    if (bike.stand) bike.stand.visible = false;
  }
  // the character rides along: nav HUD + shadow focus track charPos
  charPos.copy(bike.pos);
  charYaw = bike.yaw;
  charGroup.position.copy(charPos);
  charGroup.rotation.y = charYaw;
  if (bryce) {
    // seat offset matches the clip: Riding hips are 0.113m above the
    // origin, Sitting Idle hips 0.534m — one offset can't serve both.
    // The offsets live on the bike object so the procedural fallback
    // (different seat height) can swap them in on load error.
    const seatLocal = bryce.clips['Riding'] ? bike.seatLocal : bike.seatLocalFallback;
    bryce.group.position.copy(bikeLocalToWorld(seatLocal));
    bryce.group.rotation.set(0, bike.yaw, bike.lean);
    playLoco(bryce.clips['Riding'] ? 'Riding' : 'Sitting Idle');
  }
  // chase camera: behind the bike at the walk-mode distance (wheel works)
  const target = new THREE.Vector3(bike.pos.x, bike.pos.y + 2.2, bike.pos.z);
  const desired = target.clone().addScaledVector(fwd, -camDist).add(new THREE.Vector3(0, 2.5, 0));
  clampCameraToBuildings(target, desired);
  camera.position.lerp(desired, Math.min(1, dt * 5));
  camera.lookAt(target);
}

// F is shared by the car and the bike: if already driving/riding, F
// exits that vehicle; otherwise F enters whichever vehicle is nearer
// (both in range -> the nearer one wins). The keydown handler calls
// this instead of toggleCar; the contextual HUD button dispatches
// through doContextAction instead (same exit-first, nearest-wins rule).
function toggleVehicle() {
  if (carState === 'driving' || carState === 'entering' || carState === 'exiting') { toggleCar(); return; }
  if (bikeState === 'riding' || bikeState === 'mounting' || bikeState === 'dismounting') { tryBike(); return; }
  // neither vehicle occupied: nearest in-range vehicle wins
  let carD = Infinity, bikeD = Infinity;
  if (car && bryce) carD = Math.hypot(charPos.x - car.pos.x, charPos.z - car.pos.z);
  if (bike && bryce) bikeD = Math.hypot(charPos.x - bike.pos.x, charPos.z - bike.pos.z);
  if (carD <= CAR_RANGE && carD <= bikeD) toggleCar();
  else if (bikeD <= BIKE_RANGE) tryBike();
  // out of range of both: nothing (each toggle has its own range check)
}

// ---------- one contextual interaction button (2026-11-23) ----------
// The five interaction buttons (eat / sit / sleep / car / bike) are
// merged into one: it shows only the nearest available interaction —
// or the exit action when already sitting / asleep / driving /
// riding — and hides when nothing is in range. Priority mirrors the
// E/F key dispatchers (tryInteract / toggleVehicle): exits first,
// then nearest in range across all five (the ranges never overlap
// in practice, but nearest-wins keeps it deterministic if they do).
// The per-system prompt lines ("按 E 坐下" etc.) stay as keyboard
// hints; this button is the touch/mouse equivalent.
const interactRowEl = document.getElementById('interact-row');
const interactBtnEl = document.getElementById('interactBtn');
let ctxAction = null; // action the button currently offers (null = hidden)
let lastCtxAction = undefined; // last action written to the DOM
let lastModeLabel = null; // last mode-toggle label written to the DOM
const CTX_LABELS = {
  wake: '☀️ 起床 (E)',
  stand: '🧍 站起來 (E)',
  'exit-car': '🚶 下車 (F)',
  'exit-bike': '🚶 下車 (F)',
  sit: '🪑 坐下 (E)',
  eat: '🍜 吃飯 (E)',
  sleep: '🛏️ 睡覺 (E)',
  car: '🚗 上車 (F)',
  bike: '🏍️ 騎車 (F)',
  dressup: '👔 換裝 (E)',
  talk: '💬 交談 (E)'
};
function updateContextButton() {
  let action = null;
  if (mode === 'walk' && inRoom) {
    // A: the room offers its own interactions (bed + wardrobe)
    if (sleepState === 'asleep' && sleepClipPath) action = 'wake';
    else if (!flying) {
      let bestD = Infinity;
      if (roomBed) {
        const d = Math.hypot(charPos.x - roomBed.pos.x, charPos.z - roomBed.pos.z);
        if (d <= SLEEP_RANGE && d < bestD) { action = 'sleep'; bestD = d; }
      }
      if (roomWardrobe) {
        const d = Math.hypot(charPos.x - roomWardrobe.pos.x, charPos.z - roomWardrobe.pos.z);
        if (d <= WARDROBE_RANGE && d < bestD) { action = 'dressup'; bestD = d; }
      }
    }
  } else if (mode === 'walk' && !inRoom) {
    // exits first (same order as tryInteract / toggleVehicle) — only
    // steady states offer an exit: during a 1s transition ('sitting' /
    // 'standing' / 'entering' / 'exiting' / 'mounting' / 'lying' /
    // 'waking') the handlers silently ignore input, so showing the
    // button then is a lie that makes the user hammer a dead button
    // (test 10). The no-clip sleep fallback also offers no exit — it
    // wakes on its own in ~3.7s.
    if (sleepState === 'asleep' && sleepClipPath) action = 'wake';
    else if (sitState === 'seated') action = 'stand';
    else if (carState === 'driving') action = 'exit-car';
    else if (bikeState === 'riding') action = 'exit-bike';
    else if (!flying) {
      let bestD = Infinity;
      if (bench && bryce) {
        const d = Math.hypot(charPos.x - bench.pos.x, charPos.z - bench.pos.z);
        if (d <= SIT_RANGE && d < bestD) { action = 'sit'; bestD = d; }
      }
      if (stall) {
        const d = Math.hypot(charPos.x - stall.pos.x, charPos.z - stall.pos.z);
        if (d <= EAT_RANGE && d < bestD) { action = 'eat'; bestD = d; }
      }
      if (bed) {
        const d = Math.hypot(charPos.x - bed.pos.x, charPos.z - bed.pos.z);
        if (d <= SLEEP_RANGE && d < bestD) { action = 'sleep'; bestD = d; }
      }
      if (car && bryce && carState === 'none') {
        const d = Math.hypot(charPos.x - car.pos.x, charPos.z - car.pos.z);
        if (d <= CAR_RANGE && d < bestD) { action = 'car'; bestD = d; }
      }
      if (bike && bryce && bikeState === 'none') {
        const d = Math.hypot(charPos.x - bike.pos.x, charPos.z - bike.pos.z);
        if (d <= BIKE_RANGE && d < bestD) { action = 'bike'; bestD = d; }
      }
      const tn = nearestTalkNpc();
      if (tn && tn.d < bestD) { action = 'talk'; bestD = tn.d; }
    }
  }
  ctxAction = action;
  // mode label: driving / riding are states, not modes — the toggle
  // button only knows walk/fly, so it lies while driving (test 10)
  const modeLabel = carState === 'driving' ? '模式：開車'
    : bikeState === 'riding' ? '模式：騎車'
    : '模式：' + (mode === 'walk' ? '步行' : '飛行');
  if (modeLabel !== lastModeLabel) {
    lastModeLabel = modeLabel;
    document.getElementById('modeToggle').textContent = modeLabel;
  }
  if (action === lastCtxAction) return;
  lastCtxAction = action;
  if (!action) { interactRowEl.style.display = 'none'; return; }
  interactRowEl.style.display = '';
  interactBtnEl.textContent = CTX_LABELS[action];
}

function doContextAction() {
  // dispatch on the action the button currently shows; every target
  // re-checks its own range/guards, so a stale label is harmless
  switch (ctxAction) {
    case 'wake': trySleep(); break;
    case 'stand': toggleSit(); break;
    case 'exit-car': toggleCar(); break;
    case 'exit-bike': tryBike(); break;
    case 'sit': toggleSit(); break;
    case 'eat': eatFood(); break;
    case 'sleep': trySleep(); break;
    case 'dressup': openDressUp(); break;
    case 'car': toggleCar(); break;
    case 'bike': tryBike(); break;
    case 'talk': talkToNpc(); break;
  }
}
interactBtnEl.addEventListener('click', doContextAction);

// ---------- single prompt bar (merged 2026-12-10) ----------
// The five fixed prompt lines are merged into one bar showing only the
// nearest available interaction. The bar reads ctxAction — the same
// decision updateContextButton() already computes for the touch button —
// so the bar and the button can never disagree. No queue, no priority
// framework: nearest wins (exits first, same order as tryInteract /
// toggleVehicle). When nothing is in range, the bar shows the first-play
// objective ("往海邊走") until the player reaches the pier deck; the
// hint stays hidden while the onboarding route runs (its bar owns that
// slot) and never shows in fly mode or inside the room.
const promptBarEl = document.getElementById('prompt-bar');
const PROMPT_TEXT = {
  wake: '按 E 起床', stand: '按 E 站起來',
  'exit-car': '按 F 下車', 'exit-bike': '按 F 下車',
  sit: '按 E 坐下', eat: '按 E 吃飯', sleep: '按 E 睡覺',
  car: '按 F 上車', bike: '按 F 騎車',
  dressup: '按 E 換裝', talk: '按 E 交談'
};
const FIRST_GOAL_KEY = 'projectgo_first_goal_done';
let firstGoalDone = lsGet(FIRST_GOAL_KEY) === '1';
let lastPromptBar = undefined;
function updatePromptBar() {
  // first-play goal: step onto the pier deck (its walkable box, +2m
  // margin). The deck is the waterfront the spawn faces (+Z); the plaza
  // interactables are all 55m+ away, so reaching it means the player
  // actually walked to the sea, not just wandered the plaza.
  if (!firstGoalDone && pierDeck) {
    const e = pierDeck.entry;
    if (charPos.x >= e.minX - 2 && charPos.x <= e.maxX + 2 &&
        charPos.z >= e.minZ - 2 && charPos.z <= e.maxZ + 2) {
      firstGoalDone = true;
      lsSet(FIRST_GOAL_KEY, '1');
    }
  }
  let text = '';
  if (ctxAction) text = PROMPT_TEXT[ctxAction] || '';
  // during a 1s transition ('sitting' / 'standing' / 'entering' /
  // 'exiting' / 'mounting' / 'dismounting' / 'lying' / 'waking') no
  // action is offered (test 10): keep the bar blank instead of flashing
  // the objective hint for a second on every enter/exit.
  else if (mode === 'walk' && !inRoom && !flying && !onboardActive &&
    !(sitState !== 'stand' && sitState !== 'seated') &&
    !(carState !== 'none' && carState !== 'driving') &&
    !(bikeState !== 'none' && bikeState !== 'riding') &&
    !(sleepState !== 'awake' && sleepState !== 'asleep')) {
    // objectives ride the same bar, in play order: the waterfront
    // event's seek marker (only reachable after the first goal), then
    // the first-play goal itself.
    if (eventStage === 'seek') text = '往碼頭盡頭的光點走';
    else if (!firstGoalDone) text = '往海邊走';
  }
  if (text !== lastPromptBar) {
    lastPromptBar = text;
    promptBarEl.textContent = text;
    promptBarEl.style.display = text ? 'block' : 'none';
  }
}

// ---------- pier mid-section deck (fills the data gap in I35846) ----------
// The government pier model covers the shore end and the tip only; the
// middle (Blender Y -520..-560, centreline X 270) has no deck at all,
// so walking south along the pier drops you into the sea. This patch
// is one concrete box over the gap. Coordinates are converted from the
// raw (pre-recenter) frame exactly like the spawn: scene X/Z = raw -
// modelCenter, scene Y = raw + model.position.y (frameModel shifts the
// model so its bbox minimum sits at y=0). The patch is 44m long (2m
// overlap each end, so a few metres of uncertainty in the real deck's
// edge can't leave a gap) and its top sits 2cm below the tip deck
// (5.78m raw) so the overlap shows the real deck, not a z-fight.
let pierDeck = null; // { mesh, entry }
function createPierDeck() {
  if (pierDeck) {
    scene.remove(pierDeck.mesh);
    const i = raycastTargets.indexOf(pierDeck.entry);
    if (i >= 0) raycastTargets.splice(i, 1);
    pierDeck = null;
  }
  if (!model) return;
  const dx = 270 - modelCenter.x;
  const dz = 540 - modelCenter.z; // gap centre, raw z 520..560
  const topY = 5.76 + model.position.y;
  const deck = new THREE.Mesh(
    new THREE.BoxGeometry(11, 0.5, 44),
    new THREE.MeshStandardMaterial({ color: 0x9a9a9a, roughness: 0.9 })
  );
  deck.position.set(dx, topY - 0.25, dz);
  deck.castShadow = true;
  deck.receiveShadow = true;
  scene.add(deck);
  deck.updateMatrixWorld(true);
  // walkable: add it to the ground raycast targets (same shape as
  // buildRaycastTargets entries), so groundHeight returns the deck
  // top instead of the seabed when the character is on it
  const box = new THREE.Box3().setFromObject(deck);
  const entry = { mesh: deck,
    minX: box.min.x, maxX: box.max.x, minZ: box.min.z, maxZ: box.max.z };
  raycastTargets.push(entry);
  pierDeck = { mesh: deck, entry };
}

// ---------- waterfront event (first-play P2, 2026-12-11) ----------
// One place-bound event, deliberately minimal: existing map + one
// message + two choices, no quest system. It continues the first-play
// line the prompt bar starts — "往海邊走" completes on the pier deck,
// then walking on toward the sea end of the deck (the same 碼頭廣場
// viewpoint as L4 route stop 1, pushed seaward so the harbour view
// opens before anything happens) delivers an anomaly message tied to
// standing exactly there, facing Victoria Harbour. The player picks
// 回報異常 (report it from the viewpoint) or 去看看 (walk to the light
// at the pier end) and sees a different response on the spot. 先不管
// is the free-explore exit: nothing is stored, and the message
// re-offers next time the player walks back into the zone. Only a
// completed choice is stored (localStorage, 'reported' |
// 'investigated'); the event then never triggers again. The seek
// stage itself is not stored — reloading mid-seek returns to the
// message. ?event=0 disables it (rollback, same pattern as ?route=0).
const EVENT_ENABLED = params.get('event') !== '0';
const EVENT_KEY = 'projectgo_waterfront_event';
const EVENT_TRIGGER_RADIUS = 16; // generous: walking the deck triggers it naturally
const EVENT_MARKER_RADIUS = 4.5;
let eventDone = lsGet(EVENT_KEY) === 'reported' || lsGet(EVENT_KEY) === 'investigated';
let eventStage = eventDone ? 'done' : 'idle'; // idle | card | seek | done
let eventCardOpen = false;
let eventCardKind = null; // 'message' | 'response' | 'arrival'
let eventCardActions = [];
let eventSuppressed = false; // dismissed: stay quiet until the player leaves the zone
let eventMarker = null; // { group, ring, orb, until } — until=0 while seeking
const eventCardEl = document.getElementById('event-card');

// Trigger centre: on the pier deck, 10m short of its seaward end.
// Derived from the deck entry (not hardcoded) so it follows the deck
// if the patch ever moves. The deck entry completes the first goal at
// its landward edge, so this is ~20m of walking further toward the sea.
function eventTriggerCentre() {
  if (!pierDeck) return null;
  const e = pierDeck.entry;
  return { x: (e.minX + e.maxX) / 2, z: e.maxZ - 10 };
}
function eventMarkerPos() {
  const e = pierDeck.entry;
  return { x: (e.minX + e.maxX) / 2, z: e.maxZ - 2.5 };
}

function showEventCard(kind, body, buttons) {
  eventCardKind = kind;
  eventCardActions = buttons.map((b) => b[1]);
  eventCardOpen = true;
  eventCardEl.innerHTML = '';
  const head = document.createElement('div');
  head.className = 'event-head';
  head.textContent = '📱 PROJECT:GO · 尖沙咀海濱監測';
  const text = document.createElement('div');
  text.className = 'event-body';
  text.textContent = body;
  const row = document.createElement('div');
  row.className = 'event-btns';
  for (const [label, fn] of buttons) {
    const b = document.createElement('button');
    b.className = 'secondary event-btn';
    b.textContent = label;
    b.addEventListener('click', fn);
    row.appendChild(b);
  }
  eventCardEl.append(head, text, row);
  eventCardEl.style.display = 'block';
}
function hideEventCard() {
  eventCardOpen = false;
  eventCardKind = null;
  eventCardActions = [];
  eventCardEl.style.display = 'none';
}

function openEventMessage() {
  eventStage = 'card';
  showEventCard('message',
    '異常訊號 — 碼頭廣場海濱一帶，維港水面有規律的干擾脈衝。你正站在訊號最清楚的位置：天星小輪航道旁的觀景點。',
    [['回報異常', chooseReportEvent], ['去看看', chooseSeekEvent], ['先不管', dismissEventCard]]);
}
function chooseReportEvent() {
  completeEvent('reported');
  spawnEventMarker(15000); // show where the report pinned the source
  showEventCard('response',
    '回報已送出。監測站確認：干擾源是航道旁一隻偏移的訊號浮標，已派船處理。你剛才站的位置——尖沙咀海濱、正對維港——是全港訊號最清楚的一點。',
    [['知道了', hideEventCard]]);
}
function chooseSeekEvent() {
  eventStage = 'seek';
  hideEventCard();
  spawnEventMarker(0);
  showToast('光點在碼頭盡頭，往海邊走。', 3500);
}
function arriveEventMarker() {
  completeEvent('investigated');
  removeEventMarker();
  showEventCard('arrival',
    '光點來自碼頭盡頭下方——一隻訊號浮標卡在樁柱旁，燈號一閃一閃，正對著對岸中環的燈火。位置已標記，監測站會來處理。',
    [['知道了', hideEventCard]]);
}
function completeEvent(how) {
  eventDone = true;
  eventStage = 'done';
  lsSet(EVENT_KEY, how);
}
// Free-explore exit (先不管 button / Esc on the message). On a
// response/arrival card Esc just closes it — completion is stored.
function dismissEventCard() {
  if (!eventCardOpen) return;
  const kind = eventCardKind;
  hideEventCard();
  if (kind === 'message') {
    eventStage = 'idle';
    eventSuppressed = true;
    showToast('先不管，自由探索。訊號還在海濱那邊。', 3500);
  }
}
// Number keys pick a choice while the card is open (1 = first button).
window.addEventListener('keydown', (e) => {
  if (!eventCardOpen || e.repeat) return;
  if (e.code === 'Digit1' && eventCardActions[0]) eventCardActions[0]();
  else if (e.code === 'Digit2' && eventCardActions[1]) eventCardActions[1]();
});

function spawnEventMarker(ttlMs) {
  removeEventMarker();
  if (!pierDeck) return;
  const p = eventMarkerPos();
  const deckTopY = pierDeck.mesh.position.y + 0.25; // box top (0.5 tall)
  const group = new THREE.Group();
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(1.15, 1.45, 40),
    new THREE.MeshBasicMaterial({ color: 0x22d3ee, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false }));
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.06;
  const orb = new THREE.Mesh(
    new THREE.SphereGeometry(0.32, 20, 16),
    new THREE.MeshBasicMaterial({ color: 0x67e8f9 }));
  orb.position.y = 1.25;
  group.add(ring, orb);
  group.position.set(p.x, deckTopY, p.z);
  scene.add(group);
  eventMarker = { group, ring, orb, until: ttlMs ? performance.now() + ttlMs : 0 };
}
function removeEventMarker() {
  if (!eventMarker) return;
  scene.remove(eventMarker.group);
  eventMarker.ring.geometry.dispose();
  eventMarker.ring.material.dispose();
  eventMarker.orb.geometry.dispose();
  eventMarker.orb.material.dispose();
  eventMarker = null;
}

function updateEvent() {
  if (!EVENT_ENABLED || !pierDeck) return;
  if (eventMarker) {
    const t = performance.now() / 1000;
    eventMarker.orb.position.y = 1.25 + Math.sin(t * 2.2) * 0.18;
    const s = 1 + Math.sin(t * 2.2) * 0.12;
    eventMarker.ring.scale.set(s, s, 1);
    if (eventMarker.until && performance.now() > eventMarker.until) removeEventMarker();
  }
  if (eventDone) return;
  const c = eventTriggerCentre();
  const dist = Math.hypot(charPos.x - c.x, charPos.z - c.z);
  if (dist > EVENT_TRIGGER_RADIUS) { eventSuppressed = false; return; }
  if (eventStage === 'seek') {
    const p = eventMarkerPos();
    if (mode === 'walk' && !inRoom && !flying &&
        Math.hypot(charPos.x - p.x, charPos.z - p.z) <= EVENT_MARKER_RADIUS) {
      arriveEventMarker();
    }
    return;
  }
  if (eventStage !== 'idle' || eventSuppressed || eventCardOpen) return;
  // Sequence guard: the event follows the first goal, never pre-empts
  // it. Onboarding owns the screen; vehicles/sleep/sit are not the
  // "standing at the viewpoint" moment the message is written for.
  if (!firstGoalDone || onboardActive) return;
  if (mode !== 'walk' || inRoom || flying) return;
  if (sleepState !== 'awake' || carState !== 'none' || bikeState !== 'none' || sitState !== 'stand') return;
  openEventMessage();
}

// Measurement / debug hook (same pattern as __pgRoute).
window.__pgEvent = {
  get stage() { return eventStage; },
  get done() { return eventDone; },
  get cardOpen() { return eventCardOpen; },
  get stored() { return lsGet(EVENT_KEY); },
  get centre() { return eventTriggerCentre(); },
  get marker() { return pierDeck ? eventMarkerPos() : null; },
  reset() {
    lsDel(EVENT_KEY);
    eventDone = false;
    eventStage = 'idle';
    eventSuppressed = false;
    hideEventCard();
    removeEventMarker();
  },
};

// ---------- personal room v1 (PATCH FRAGMENT — not a module) ----------
// Paste into harbour-city-demo.html's module script, BEFORE
// `function updateWalk(dt) {` (see patch.md step R1). It references the
// main file's globals (THREE, scene, charPos, charYaw, camYaw, camPitch,
// camDist, mode, flying, sitState, carState, model, SPAWN_RAW,
// modelCenter, groundHeight, showToast, spawnCharacter, updateWalkCamera,
// closeSettings, setPauseMenu, fallStartY) and adds the names listed in
// patch.md. Entry/exit is ONLY via the settings button (#set-room, see
// patch.md step R2) — there is no portal on the map and no E-key trigger
// (user decision 2026-11-23).
//
// The room floats at ROOM_Y above the spawn (same x/z): a pure Y
// teleport, no new XZ math, no clash with the outer city, the ferry
// (y≈1.35) or the 160m fog walls. It starts invisible — the player
// outside never sees a floating box; enterRoom() shows it, exitRoom()
// hides it again. The room is NOT Bryce-only: the procedural fallback
// character can enter too (teleport + walk works for both).

const ROOM_Y = 300; // world Y of the room floor (above the 160m fog walls)
const ROOM_HALF_X = 4.4; // walkable half-width (walls at ±5.0, 0.6m margin)
const ROOM_HALF_Z = 3.4; // walkable half-depth (walls at ±4.0, 0.6m margin)

let inRoom = false;
let roomGroup = null;
let roomCenter = null; // THREE.Vector3, world coords of the room centre at floor level
let roomBed = null; // { pos, sleepPos, sleepYaw } — A: the room bed sleeps (world coords)
let roomWardrobe = null; // { pos } — A: wardrobe interaction point (world coords)
const WARDROBE_RANGE = 2.5;
let savedCam = null; // D3: camera saved on enterRoom, restored on exitRoom

function createRoom() {
  if (roomGroup) { scene.remove(roomGroup); roomGroup = null; roomCenter = null; roomBed = null; roomWardrobe = null; }
  if (!model) return;
  const sx = SPAWN_RAW.x - modelCenter.x;
  const sz = SPAWN_RAW.z - modelCenter.z;
  const g = new THREE.Group();
  const wallMat = new THREE.MeshStandardMaterial({ color: 0xe8e0d0, roughness: 0.95 });
  const floorMat = new THREE.MeshStandardMaterial({ color: 0x9c7a4d, roughness: 0.8 });
  const wood = new THREE.MeshStandardMaterial({ color: 0x8b5a2b, roughness: 0.8 });
  const white = new THREE.MeshStandardMaterial({ color: 0xf5f5f0, roughness: 0.9 });
  const teal = new THREE.MeshStandardMaterial({ color: 0x2dd4bf, roughness: 0.9 });
  const paleBlue = new THREE.MeshStandardMaterial({ color: 0xdbeafe, roughness: 0.9 });
  const rugMat = new THREE.MeshStandardMaterial({ color: 0xc08497, roughness: 1.0 });
  const darkMetal = new THREE.MeshStandardMaterial({ color: 0x2f3336, roughness: 0.5, metalness: 0.6 });
  const box = (w, h, d, m, x, y, z) => {
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
    b.position.set(x, y, z);
    g.add(b);
    return b;
  };
  // shell: floor 10x8, walls 3m, ceiling; door gap 1.2w x 2.2h in the south wall
  box(10, 0.2, 8, floorMat, 0, -0.1, 0);
  box(10.4, 3, 0.2, wallMat, 0, 1.5, -4.1); // north
  box(4.6, 3, 0.2, wallMat, -2.8, 1.5, 4.1); // south, left of door
  box(4.6, 3, 0.2, wallMat, 2.8, 1.5, 4.1); // south, right of door
  box(1.2, 0.8, 0.2, wallMat, 0, 2.6, 4.1); // lintel above the door
  box(0.2, 3, 8, wallMat, -5.1, 1.5, 0); // west
  box(0.2, 3, 8, wallMat, 5.1, 1.5, 0); // east
  box(10.4, 0.2, 8.4, wallMat, 0, 3.1, 0); // ceiling
  // door frame + closed door panel (visual only — the exit is the
  // settings button, not a walk-through; without the panel the gap
  // was an open hole onto the city 300m below)
  box(0.12, 2.2, 0.12, wood, -0.66, 1.1, 4.05);
  box(0.12, 2.2, 0.12, wood, 0.66, 1.1, 4.05);
  box(1.44, 0.12, 0.12, wood, 0, 2.26, 4.05);
  box(1.2, 2.2, 0.06, wood, 0, 1.1, 4.05); // door panel
  box(0.09, 0.09, 0.09, darkMetal, 0.45, 1.05, 4.0); // knob
  // window: bright unlit plane on the north wall (opaque — no view of
  // the map 300m below) + frame + mullions
  const win = new THREE.Mesh(
    new THREE.PlaneGeometry(2.4, 1.4),
    new THREE.MeshBasicMaterial({ color: 0xbfe3ff })
  );
  win.position.set(0, 1.8, -3.98);
  g.add(win);
  box(2.6, 0.08, 0.06, wood, 0, 2.54, -3.97);
  box(2.6, 0.08, 0.06, wood, 0, 1.06, -3.97);
  box(0.08, 1.56, 0.06, wood, -1.24, 1.8, -3.97);
  box(0.08, 1.56, 0.06, wood, 1.24, 1.8, -3.97);
  box(0.05, 1.4, 0.04, wood, 0, 1.8, -3.96);
  box(2.4, 0.05, 0.04, wood, 0, 1.8, -3.96);
  // bed (A: sleepable — see roomBed below; pillow at the north end)
  box(1.2, 0.3, 2.2, wood, -3.6, 0.15, -2.6);
  box(1.1, 0.18, 2.1, white, -3.6, 0.39, -2.6);
  box(0.9, 0.12, 0.5, paleBlue, -3.6, 0.52, -3.4);
  box(1.12, 0.06, 1.2, teal, -3.6, 0.5, -2.2);
  // table + chair (north-east corner)
  box(1.6, 0.06, 0.8, wood, 3.6, 0.75, -2.8);
  for (const dx of [-0.75, 0.75]) for (const dz of [-0.35, 0.35]) {
    box(0.05, 0.75, 0.05, darkMetal, 3.6 + dx, 0.375, -2.8 + dz);
  }
  box(0.45, 0.05, 0.45, wood, 3.6, 0.45, -1.9);
  box(0.45, 0.5, 0.05, wood, 3.6, 0.75, -2.14);
  box(0.05, 0.45, 0.05, darkMetal, 3.6, 0.225, -1.9);
  // rug
  box(2.4, 0.02, 1.6, rugMat, 0, 0.01, -0.5);
  // wardrobe + mirror (A: dress-up moved here from settings). Tall
  // cabinet on the east wall, mirror on its room-facing side.
  box(0.7, 2.2, 1.6, wood, 4.45, 1.1, 1.6);
  box(0.04, 2.0, 0.7, darkMetal, 4.08, 1.1, 1.2); // left door seam
  box(0.04, 2.0, 0.7, darkMetal, 4.08, 1.1, 2.0); // right door seam
  const mirror = new THREE.Mesh(
    new THREE.PlaneGeometry(1.2, 1.8),
    new THREE.MeshBasicMaterial({ color: 0xcfe8ff })
  );
  mirror.rotation.y = -Math.PI / 2; // faces west, into the room
  mirror.position.set(4.07, 1.15, 1.6);
  g.add(mirror);
  // the ceiling blocks the sun, so the room needs its own light
  // (intensity is a first guess — tune after the first visual check)
  const lamp = new THREE.PointLight(0xffe6b8, 40, 15, 1.8);
  lamp.position.set(0, 2.7, 0);
  g.add(lamp);
  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  g.position.set(sx, ROOM_Y, sz);
  g.visible = false; // shown only while the player is inside
  scene.add(g);
  roomGroup = g;
  roomCenter = new THREE.Vector3(sx, ROOM_Y, sz);
  // A: room bed sleep spot — the sleeper faces south (+Z, yaw 0), so
  // the head lands 0.53m north of the origin, on the pillow (-3.4);
  // origin z -2.87 puts the head at -3.40 and the feet inside the bed
  roomBed = {
    pos: new THREE.Vector3(sx - 3.6, ROOM_Y, sz - 2.6),
    sleepPos: new THREE.Vector3(sx - 3.6, ROOM_Y, sz - 2.87),
    sleepYaw: 0
  };
  // wardrobe interaction point: the front face (west side)
  roomWardrobe = { pos: new THREE.Vector3(sx + 4.1, ROOM_Y, sz + 1.6) };
}

// principle 1: a blocked entry says WHY, in plain words — the old
// "現在不能進入房間" never said what to do about it
function roomEnterBlockReason() {
  if (!model || !roomGroup) return '先開始探索，載入地圖後才能進入房間';
  if (inRoom) return null;
  if (mode !== 'walk' || flying) return '飛行時不能進房間，先切回步行';
  if (sitState !== 'stand') return '坐著時不能進房間，先站起來';
  if (carState !== 'none') return '開車時不能進房間，先下車';
  if (bikeState !== 'none') return '騎車時不能進房間，先下車';
  if (sleepState !== 'awake') return '睡覺時不能進房間，先起床';
  return null;
}

function enterRoom() {
  if (inRoom) return false;
  if (roomEnterBlockReason()) return false;
  fallStartY = null; // a teleport is not a fall
  savedCam = { yaw: camYaw, pitch: camPitch, dist: camDist }; // D3
  inRoom = true;
  roomGroup.visible = true;
  // spawn at the room centre, facing north (into the room, toward the bed/window)
  charPos.set(roomCenter.x, ROOM_Y, roomCenter.z);
  charYaw = Math.PI;
  charGroup.position.copy(charPos);
  charGroup.rotation.y = charYaw;
  if (bryce) { bryce.group.position.copy(charPos); bryce.group.rotation.y = charYaw; }
  _prevPos.copy(charPos); // so the speedometer doesn't spike on teleport
  // small room: pull the camera in and keep it low (the wheel/pitch
  // clamps plus the position clamp in updateWalkCamera keep it inside)
  camYaw = 0; // camera south of the character, looking north into the room
  camPitch = 0.2;
  camDist = 3;
  updateWalkCamera();
  syncRoomButton();
  showToast('回到房間', 2000);
  return true;
}

function exitRoom() {
  if (!inRoom) return false;
  inRoom = false;
  if (roomGroup) roomGroup.visible = false;
  syncRoomButton();
  showToast('離開房間', 1500);
  spawnCharacter(); // back to the pier plaza (also resets the camera)
  // D3: back to the exact view from before entering (spawnCharacter
  // resets the camera to its default; this restores the saved one)
  if (savedCam) {
    camYaw = savedCam.yaw; camPitch = savedCam.pitch; camDist = savedCam.dist;
    savedCam = null;
    updateWalkCamera();
  }
  return true;
}

function toggleRoom() {
  // settings-button trigger: returns true if it acted.
  if (!model || !roomGroup) {
    showToast('先開始探索，載入地圖後才能進入房間', 2500);
    return false;
  }
  if (inRoom) return exitRoom();
  const reason = roomEnterBlockReason();
  if (reason) { showToast(reason, 2500); return false; }
  if (!enterRoom()) {
    showToast('現在不能進入房間', 2000);
    return false;
  }
  return true;
}

function clampToRoom() {
  if (!roomCenter) return;
  charPos.x = THREE.MathUtils.clamp(charPos.x, roomCenter.x - ROOM_HALF_X, roomCenter.x + ROOM_HALF_X);
  charPos.z = THREE.MathUtils.clamp(charPos.z, roomCenter.z - ROOM_HALF_Z, roomCenter.z + ROOM_HALF_Z);
  // furniture collision: bed + table + wardrobe as AABBs (room-local
  // coords, expanded by the 0.4m player radius) — without this Bryce
  // walks onto the mattress (test 9). Push out along the axis of least
  // penetration. Skipped while asleep: the sleeper is meant to be on
  // the bed (same rule as collideBed outside).
  if (sleepState !== 'awake') return;
  const lx = charPos.x - roomCenter.x, lz = charPos.z - roomCenter.z;
  const boxes = [
    [-4.6, -2.6, -4.1, -1.1], // bed (frame 1.2 x 2.2 at -3.6, -2.6)
    [2.4, 4.8, -3.6, -2.0], // table (1.6 x 0.8 at 3.6, -2.8)
    [3.9, 5.0, 0.4, 2.8], // wardrobe (0.7 x 1.6 at 4.45, 1.6)
  ];
  for (const [minX, maxX, minZ, maxZ] of boxes) {
    if (lx < minX || lx > maxX || lz < minZ || lz > maxZ) continue;
    const dxMin = lx - minX, dxMax = maxX - lx, dzMin = lz - minZ, dzMax = maxZ - lz;
    const m = Math.min(dxMin, dxMax, dzMin, dzMax);
    if (m === dxMin) charPos.x = roomCenter.x + minX;
    else if (m === dxMax) charPos.x = roomCenter.x + maxX;
    else if (m === dzMin) charPos.z = roomCenter.z + minZ;
    else charPos.z = roomCenter.z + maxZ;
    break;
  }
  // the push-out can overshoot the walls (bed/table boxes extend past
  // the walkable margin), so clamp again
  charPos.x = THREE.MathUtils.clamp(charPos.x, roomCenter.x - ROOM_HALF_X, roomCenter.x + ROOM_HALF_X);
  charPos.z = THREE.MathUtils.clamp(charPos.z, roomCenter.z - ROOM_HALF_Z, roomCenter.z + ROOM_HALF_Z);
}

function syncRoomButton() {
  const btn = document.getElementById('set-room');
  if (btn) btn.textContent = inRoom ? '離開房間' : '進入個人房間';
}

// settings button: enter/exit, then drop straight into the game —
// closeSettings reopens the pause menu, so close that too instead of
// leaving the player behind two overlays.
document.getElementById('set-room').addEventListener('click', () => {
  if (!toggleRoom()) return; // guards failed (toast already shown); stay in settings
  closeSettings();
  setPauseMenu(false);
});

function updateWalk(dt) {
  // driving: the car has its own update (movement, ground, camera)
  if (carState === 'driving') { updateDrive(dt); return; }
  if (bikeState === 'riding') { updateRide(dt); return; }
  _prevCharPos.copy(charPos); // frame-start feet, for AABB collision substeps
  // movement relative to the camera's view direction
  const fwd = new THREE.Vector3(charPos.x - camera.position.x, 0, charPos.z - camera.position.z);
  if (fwd.lengthSq() < 1e-6) fwd.set(0, 0, -1);
  fwd.normalize();
  const right = new THREE.Vector3().crossVectors(fwd, UP).normalize();
  const move = new THREE.Vector3();
  if (keys['KeyW']) move.add(fwd);
  if (keys['KeyS']) move.sub(fwd);
  if (keys['KeyD']) move.add(right);
  if (keys['KeyA']) move.sub(right);
  // touch joystick: push up = forward, push right = strafe right
  if (joy.active) {
    move.addScaledVector(fwd, -joy.y);
    move.addScaledVector(right, joy.x);
  }
  moving = move.lengthSq() > 0;
  // movement lock: the procedural fallback plants its feet while a move
  // plays, and non-attack one-shots (car enter/exit, sit/stand, drinking,
  // sleep transitions) lock movement too — the one-shot's root motion
  // does the moving, not the keys. ATTACK one-shots (Punching/Kicking)
  // do NOT lock movement: Bryce can walk while attacking (走A). v1
  // limitation: the attack clip replaces the walk clip, so he glides
  // (moves without leg animation) for the 1-1.5s of the attack;
  // layered upper/lower-body animation is a future improvement.
  const pose = actionPose(clock.elapsedTime);
  if (pose || (bryce && bryce.oneShot && !isAttackOneShot()) || sitState !== 'stand' || carState !== 'none' || sleepState !== 'awake' || bikeState !== 'none') { move.set(0, 0, 0); moving = false; }
  const running = keys['ShiftLeft'] || keys['ShiftRight'] || touchRun;
  const wantFly = keys['Space'] || touchFlyUp;
  const wantDown = keys['ControlLeft'] || keys['ControlRight'] || touchFlyDown;
  // vertical: hold Space to fly up, Ctrl to descend; otherwise hover.
  // No flying while seated or in the car.
  let vy = 0;
  if (wantFly && !inRoom && sitState === 'stand' && carState === 'none' && bikeState === 'none' && sleepState === 'awake') { flying = true; vy = 12; }
  if (wantDown) { vy = -12; }
  if (moving) {
    // analog stick: slight push = slow walk (keyboard input is always
    // magnitude >= 1, so it stays full speed)
    const mag = Math.min(1, move.length());
    move.normalize();
    // food-stall speed buff: run speed x1.2 while it lasts (walk speed
    // and flight are unaffected)
    const runSpeed = (clock.elapsedTime < speedBuffUntil) ? 10 * SPEED_BUFF_MULT : 10;
    const speed = (flying ? (running ? 60 : 30) : (running ? runSpeed : 6)) * mag;
    charPos.addScaledVector(move, speed * dt);
    // face the movement direction (smooth turn)
    const targetYaw = Math.atan2(move.x, move.z);
    let d = targetYaw - charYaw;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    charYaw += d * Math.min(1, dt * 10);
    if (!flying) swingPhase += dt * Math.min(speed, 12) * 1.2;
  } else {
    swingPhase *= 0.9;
  }
  // stay inside the map; hitting the edge shows the fog-of-war message
  // (in the personal room: clamp to the room instead, and skip the
  // map-only collisions — the bench/stall/bed/footprint are all outside)
  if (inRoom) clampToRoom();
  else {
    clampToBounds();
    // don't walk through the bench (push-out, see collideBench)
    collideBench();
    // don't walk through the food stall (push-out, see collideStall)
    collideStall();
    // don't walk through the bed (push-out, see collideBed)
    collideBed();
  }
  // don't walk through buildings (footprint grid; skipped while flying
  // — fly mode is for aerial inspection — and while sitting, asleep, or getting
  // in/out of the car, so the push-out never fights an animation).
  // Also skipped on a building surface (roof/podium): the footprint
  // grid is ground-level walls, so it would push a roof-walker off;
  // the AABB resolve below guards towers rising from that surface.
  let onBuildingSurface = false;
  let gyPre = null;
  if (!inRoom && !flying && sitState === 'stand' && carState === 'none' && bikeState === 'none' && sleepState === 'awake') {
    gyPre = groundHeight(charPos.x, charPos.z, charPos.y);
    onBuildingSurface = gyPre > terrainHeight(charPos.x, charPos.z) + 0.5 && charPos.y >= gyPre - 0.6;
  }
  if (!onBuildingSurface && !inRoom && !flying && sitState === 'stand' && carState === 'none' && bikeState === 'none' && sleepState === 'awake') collideFootprint(charPos, 0.4);
  // vertical + ground (gy is reused by the fall check below, so it is
  // hoisted — the groundHeight calls keep their original order and refY)
  let gy;
  if (inRoom) {
    // personal room: flat floor at ROOM_Y, no map ground, no flying.
    // Asleep in the room bed, the origin rides SLEEP_Y_OFFSET below
    // the floor (same as the plaza bed) so the body lands on the
    // mattress instead of floating above it.
    gy = ROOM_Y;
    charPos.y = (sleepState !== 'awake') ? ROOM_Y + SLEEP_Y_OFFSET : ROOM_Y;
    flying = false;
  } else if (flying) {
    charPos.y += vy * dt;
    gy = groundHeight(charPos.x, charPos.z, charPos.y);
    if (charPos.y <= gy) { charPos.y = gy; if (vy <= 0) flying = false; }
  } else {
    // on a building surface the pre-footprint groundHeight is still
    // valid (the footprint push was skipped, pos unchanged); reuse it
    gy = (onBuildingSurface && gyPre !== null) ? gyPre : groundHeight(charPos.x, charPos.z, charPos.y);
    // asleep: the Sleeping clip lies the body ~0.85m above the origin,
    // so the origin rides below the bed's ground level (SLEEP_Y_OFFSET)
    // to land the body on the mattress — the ground lerp would sink
    // the sleeper into the bed frame otherwise
    if (sleepState !== 'awake' && bed) gy = bed.pos.y + SLEEP_Y_OFFSET;
    const rate = gy < charPos.y ? 12 : 6;
    charPos.y += (gy - charPos.y) * Math.min(1, dt * rate);
  }
  // 3D building collision: flying, or walking on a building surface.
  // Ground-level walking keeps the footprint grid only (unchanged).
  if (!inRoom && (flying || onBuildingSurface) && sitState === 'stand' && carState === 'none' && bikeState === 'none' && sleepState === 'awake') {
    resolvePlayerAABB(_prevCharPos, charPos, camBoxes);
  }
  // fall damage: on foot in walk mode only (not flying, sitting or
  // driving). The walker is ground-lerped, not ballistic, so
  // "airborne" means the ground fell away underfoot — a podium edge —
  // faster than the lerp can follow. Takeoff height is the highest
  // point while airborne; landing more than 8m below it hurts.
  // Mode-switch teleports and respawns reset the tracker (see
  // spawnCharacter), so they never count as falls.
  if (!inRoom && !flying && sitState === 'stand' && carState === 'none') {
    const gap = charPos.y - gy;
    if (gap > 0.5) {
      if (fallStartY === null) fallStartY = charPos.y;
      else fallStartY = Math.max(fallStartY, charPos.y);
    } else if (fallStartY !== null) {
      const drop = fallStartY - gy;
      fallStartY = null;
      if (drop > FALL_DAMAGE_MIN) applyFallDamage(drop);
    }
  } else {
    fallStartY = null;
  }
  charGroup.position.copy(charPos);
  charGroup.rotation.y = charYaw;
  // rigged character: same position/yaw, locomotion clip by state
  if (bryce) {
    bryce.group.position.copy(charPos);
    bryce.group.rotation.y = charYaw;
    // seated: hold the Sitting Idle loop (the normal branch would
    // override it with Idle every frame)
    // asleep: same for the Sleeping loop
    if (sitState === 'seated') playLoco('Sitting Idle');
    else if (sleepState === 'asleep') playLoco('Sleeping');
    else playLoco(flying ? 'Idle' : (!moving ? 'Idle' : (running ? 'Running' : 'Walking')));
  }
  // legs swing when running on the ground; dangle + lean forward when flying
  const swing = (moving && !flying) ? Math.sin(swingPhase) * 0.7 : 0;
  legL.rotation.x = flying ? 0.4 : swing;
  legR.rotation.x = flying ? 0.4 : -swing;
  armL.rotation.x = flying ? 0.2 : -swing * 0.6; // arms swing opposite the legs
  armR.rotation.x = flying ? 0.2 : swing * 0.6;
  charBody.position.y = (moving && !flying) ? Math.abs(Math.sin(swingPhase)) * 0.08 : 0;
  charBody.rotation.x = flying ? 0.3 : 0;
  charBody.rotation.y = 0;
  // martial arts pose overrides the walk pose while a move is playing
  if (pose) {
    if (pose.armL) armL.rotation.x = pose.armL;
    if (pose.armR) armR.rotation.x = pose.armR;
    if (pose.legL) legL.rotation.x = pose.legL;
    if (pose.legR) legR.rotation.x = pose.legR;
    charBody.rotation.x = pose.bodyX;
    charBody.rotation.y = pose.bodyY;
  }
  updateWalkCamera();
}

function updateFly(dt) {
  // move target + camera together (WASD on ground plane, Q/E vertical)
  const speed = Math.max(modelSize.x, modelSize.z) * 0.25 * (keys['ShiftLeft'] || keys['ShiftRight'] ? 3 : 1) * dt;
  const forward = new THREE.Vector3();
  camera.getWorldDirection(forward);
  forward.y = 0; forward.normalize();
  const right = new THREE.Vector3().crossVectors(forward, new THREE.Vector3(0, 1, 0));
  const move = new THREE.Vector3();
  if (keys['KeyW']) move.add(forward);
  if (keys['KeyS']) move.sub(forward);
  if (keys['KeyD']) move.add(right);
  if (keys['KeyA']) move.sub(right);
  if (keys['KeyE'] || keys['Space']) move.y += 1;
  if (keys['KeyQ']) move.y -= 1;
  if (move.lengthSq() > 0) {
    move.normalize().multiplyScalar(speed);
    camera.position.add(move);
    controls.target.add(move);
  }
  controls.update();
}

// ---------- onboarding: first-run guided route (mechanism A) ----------
// Four stops near the spawn (car -> bench -> room -> food stall); one
// floating marker at a time, a step bar in #help's slot, per-step skip
// and skip-all. Finishing or skipping sets projectgo_onboarding_done.
// Full design: ~/workspace/onboarding/onboarding-spec.md.
const ONBOARD_KEY = 'projectgo_onboarding_done';
const ONBOARD_STEPS = [
  { station: 'car', text: '走到車旁，按 F 上車', textTouch: '走到車旁，點「上車」' },
  { station: 'bench', text: '走到長椅，按 E 坐下', textTouch: '走到長椅，點「坐下」' },
  { station: 'room', text: '打開選單 → 設定 → 進入個人房間', textTouch: '打開選單 → 設定 → 進入個人房間' },
  { station: 'stall', text: '走到大排檔，按 E 吃飯', textTouch: '走到大排檔，點「吃飯」' },
];
let onboardActive = false;
let onboardStep = 0;
let onboardStepEatCount = 0;
let onboardMarker = null;
let lastOnboardText = null;
const onboardBarEl = document.getElementById('onboard-bar');
const onboardTextEl = document.getElementById('onboard-text');

function onboardStationPos() {
  // world position of the current step's station (null for the room step)
  const s = ONBOARD_STEPS[onboardStep].station;
  if (s === 'car') return car ? car.pos : null;
  if (s === 'bench') return bench ? bench.pos : null;
  if (s === 'stall') return stall ? stall.pos : null;
  return null;
}

function updateOnboardUI() {
  if (!onboardActive) return;
  const step = ONBOARD_STEPS[onboardStep];
  let text = '第 ' + (onboardStep + 1) + ' 步：';
  // steps 2-4 need walking: if the player is driving/riding/seated,
  // say so first (uyu 21:19: 動態前綴，推廣到所有需步行的站)
  const onFoot = carState === 'none' && bikeState === 'none' && sitState === 'stand';
  if (onboardStep > 0 && !onFoot) text += '先下車／站起，' + (onboardStep === 2 ? '再' : '');
  text += isMobile ? step.textTouch : step.text;
  if (text !== lastOnboardText) {
    lastOnboardText = text;
    onboardTextEl.textContent = text;
  }
}

function onboardNext() {
  onboardStep++;
  if (onboardStep >= ONBOARD_STEPS.length) { finishOnboarding(); return; }
  if (ONBOARD_STEPS[onboardStep].station === 'stall') onboardStepEatCount = eatCount;
  lastOnboardText = null;
  updateOnboardUI();
}

function finishOnboarding() {
  onboardActive = false;
  lsSet(ONBOARD_KEY, '1');
  document.body.classList.remove('onboarding');
  onboardBarEl.classList.remove('show');
  if (onboardMarker) { scene.remove(onboardMarker); onboardMarker = null; }
  lastOnboardText = null;
}

function startOnboarding() {
  if (onboardActive || lsGet(ONBOARD_KEY) === '1') return;
  if (!model) return;
  onboardActive = true;
  onboardStep = 0;
  document.body.classList.add('onboarding');
  onboardBarEl.classList.add('show');
  if (!onboardMarker) {
    onboardMarker = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.55),
      new THREE.MeshBasicMaterial({ color: 0xffd166 })
    );
    scene.add(onboardMarker);
  }
  lastOnboardText = null;
  updateOnboardUI();
}

document.getElementById('onboardSkipStep').addEventListener('click', () => { if (onboardActive) onboardNext(); });
document.getElementById('onboardSkipAll').addEventListener('click', () => { if (onboardActive) finishOnboarding(); });

function updateOnboarding() {
  if (!onboardActive) return;
  // marker: float + spin above the current station (no marker for the
  // room step — it is a UI step, the bar spells out the path)
  if (onboardMarker) {
    const pos = onboardStationPos();
    if (pos) {
      onboardMarker.visible = true;
      onboardMarker.position.set(pos.x, pos.y + 2.5 + Math.sin(clock.elapsedTime * 2) * 0.3, pos.z);
      onboardMarker.rotation.y = clock.elapsedTime * 1.5;
    } else {
      onboardMarker.visible = false;
    }
  }
  // completion: the step's action happened (state checks, no hooks)
  let done = false;
  if (onboardStep === 0 && carState === 'driving') done = true;
  else if (onboardStep === 1 && sitState === 'seated') done = true;
  else if (onboardStep === 2 && inRoom) done = true;
  else if (onboardStep === 3 && eatCount > onboardStepEatCount) done = true;
  if (done) onboardNext();
  else updateOnboardUI();
}

function animate() {
  requestAnimationFrame(animate);
  const rawDt = clock.getDelta();
  const dt = Math.min(rawDt, 0.05);
  const frameSeconds = Math.min(rawDt, 5); // PERF-04: FPS/throttle use raw frame time, not the sim-clamped dt
  lastFrameMs = rawDt * 1000;

  if (mode === 'walk' && model) updateWalk(dt);
  else if (model) updateFly(dt);
  else controls.update();
  updateFerry(dt, clock.elapsedTime);
  if (bryce && bryce.mixer) bryce.mixer.update(dt);
  applyRideLean(dt); // riding tuck, after the mixer so it isn't overwritten
  applyRideIK(); // riding hands onto the grips, right after the lean
  updateNpcs(dt);
  updatePet(dt);
  updateContextButton();
  updatePromptBar(); // after updateContextButton: reads ctxAction
  updateEvent(); // waterfront event trigger / marker (after the goal check in updatePromptBar)
  updateBuffUI();
  updateOnboarding();
  updateShadowFocus();
  updateNavHud(dt);
  renderer.render(scene, camera);

  frames++; fpsTime += frameSeconds;
  if (fpsTime >= 0.5) {
    const fpsWindow = fpsTime;
    const fps = Math.round(frames / fpsTime);
    lastFps = fps;
    lastFpsWindowMs = fpsWindow * 1000;
    frames = 0; fpsTime = 0;
    updateFpsThrottle(fps, fpsWindow);
    statsEl.textContent = model
      ? 'FPS ' + fps + ' · 三角面 ' + renderer.info.render.triangles.toLocaleString() + ' · Draw Calls ' + renderer.info.render.calls.toLocaleString() + ' · 幾何 ' + renderer.info.memory.geometries.toLocaleString() + ' · 貼圖 ' + renderer.info.memory.textures.toLocaleString() + '\nQA frameMs ' + lastFrameMs.toFixed(1) + ' · GLB ' + (window.__pg.loadedGlb || '-') + ' · 碰撞 路 ' + roadCollisionState.status + '/相機 ' + camCollisionState.status + ' · 陰影 ' + (shadowsOn ? '開' : '關') + ' · DPR ' + renderer.getPixelRatio().toFixed(2) + '\n顯示卡：' + gpuName + '\n版本 ' + BUILD_VERSION
      : '顯示卡：' + gpuName + '\n版本 ' + BUILD_VERSION;
  }
}
animate();

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  // Re-evaluate the mobile definition (rotate / window resized across
  // the 768px line): layout class, pixel ratio and the shadow default
  // follow the new value. The one-way FPS throttle keeps ownership of
  // anything it has already degraded — raising pixel ratio or shadows
  // back here would oscillate against it. A hand-toggled shadow
  // setting is likewise left alone.
  const nowMobile = computeIsMobile();
  if (nowMobile !== isMobile) {
    isMobile = nowMobile;
    document.body.classList.toggle('is-mobile', isMobile);
    document.body.classList.toggle('is-desktop', !isMobile);
    if (throttleLevel === 0) {
      renderer.setPixelRatio(isMobile ? 1 : Math.min(window.devicePixelRatio, 1.5));
      renderer.setSize(window.innerWidth, window.innerHeight);
    }
    if (throttleLevel < 2 && !shadowsUserSet) {
      setShadows(!isMobile);
      syncSettingsUI();
    }
  }
});
