// Personal room + dress-up peeled out of main.js (split ticket 5/7):
// the room at ROOM_Y (enter/exit/clamp, bed + wardrobe interaction
// points) and the wardrobe dress-up (swatches, tint persistence).
// Moved verbatim from main.js; the only code changes are the export
// keywords, the injected getters/setters below, and the eval-time
// listener registrations + tint load moving into initRoom() (their
// deps are injected, so they cannot run at module eval; main.js eval
// is synchronous and initRoom runs before animate(), so the delay is
// unobservable).
//
// Convention (split tickets 2-4): shared mutable state lives in
// ./state.js; engine-owned consts/functions are injected once via
// initRoom() from main.js, so this module never imports main.js (no
// circular imports). Main-owned reassigned lets (bryce, flying,
// camYaw, camPitch, camDist) arrive as getters/setters. inRoom and
// friends are exported lets: importers read the live value, and the
// one write outside this module goes through setInRoom().
import * as THREE from 'three';
import {
  model, modelCenter, charPos, charYaw, setCharYaw, carState, bikeState,
} from './state.js';
import { sitState, sleepState } from './vehicles.js';
import { disposeGroup } from './dispose.js';

// Injected by main.js (see initRoom call there, before animate();
// createRoom happens later, on map load).
let scene, charGroup, SPAWN_RAW, _prevPos;
let lsGet, lsSet, showToast, syncZoomLock;
let spawnCharacter, updateWalkCamera, closeSettings, setPauseMenu;
let getBryce, getFlying, getCamYaw, getCamPitch, getCamDist;
let setCamYaw, setCamPitch, setCamDist;
export function initRoom(deps) {
  ({ scene, charGroup, SPAWN_RAW, _prevPos,
     lsGet, lsSet, showToast, syncZoomLock,
     spawnCharacter, updateWalkCamera, closeSettings, setPauseMenu,
     getBryce, getFlying, getCamYaw, getCamPitch, getCamDist,
     setCamYaw, setCamPitch, setCamDist } = deps);
  shirtTint = loadTint(SHIRT_TINT_KEY);
  shortsTint = loadTint(SHORTS_TINT_KEY);
  // mark the saved colours' swatches active at load, so a reload shows
  // the current pick lit without depending on the settings/open paths
  // calling syncDressUpUI() first (#97 leftover)
  syncDressUpUI();
document.querySelectorAll('.swatch').forEach((b) => {
  b.addEventListener('click', () => {
    if (!getBryce()) { showToast('角色尚未載入', 2000); return; }
    const hex = Number(b.dataset.color);
    if (b.dataset.part === 'shirt') shirtTint = hex;
    else shortsTint = hex;
    lsSet(b.dataset.part === 'shirt' ? SHIRT_TINT_KEY : SHORTS_TINT_KEY, String(hex));
    applyDressUp();
    syncDressUpUI();
  });
});

document.getElementById('dressup-close').addEventListener('click', closeDressUp);

// settings button: enter/exit, then drop straight into the game —
// closeSettings reopens the pause menu, so close that too instead of
// leaving the player behind two overlays.
document.getElementById('set-room').addEventListener('click', () => {
  if (!toggleRoom()) return; // guards failed (toast already shown); stay in settings
  closeSettings();
  setPauseMenu(false);
});
}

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
// Since ./hero.js draws the body, the swatches colour its jacket and
// trousers through bryce.paint; the Ch42 path below only serves ?hero=0
// (or a failed body download).
// Persisted in localStorage (projectgo_jacket_tint /
// projectgo_trousers_tint): a reload keeps the picked colours.

// null = no tint picked yet / nothing saved: Bryce keeps his original
// textured look (red shirt, blue jeans). A tint only applies after the
// user picks a swatch — previously these defaulted to 0xffffff and
// loadBryce's re-apply call tinted Bryce flat white on every load (VM
// check 2026-11-23: Bryce spawned white/grey instead of red/blue).
// New keys with the suit: a colour picked for the old T-shirt is not a
// choice about the jacket, so everyone first sees the intended black.
const SHIRT_TINT_KEY = 'projectgo_jacket_tint';
const SHORTS_TINT_KEY = 'projectgo_trousers_tint';
function loadTint(key) {
  const v = lsGet(key);
  if (v === null || v === '') return null;
  const n = Number(v);
  return Number.isInteger(n) && n >= 0 && n <= 0xffffff ? n : null;
}
let shirtTint = null; // loaded in initRoom (lsGet is injected)
let shortsTint = null; // loaded in initRoom (lsGet is injected)

function tintBryceMesh(nodeName, hex) {
  if (!getBryce()) return false;
  const mesh = getBryce().group.getObjectByName(nodeName);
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

export function applyDressUp() {
  if (!getBryce()) return;
  const { paint } = getBryce();
  if (paint) { paint('jacket', shirtTint); paint('trousers', shortsTint); return; } // null = as designed
  if (shirtTint !== null) tintBryceMesh('Ch42_Shirt', shirtTint);
  if (shortsTint !== null) tintBryceMesh('Ch42_Shorts', shortsTint);
}

export function syncDressUpUI() {
  document.querySelectorAll('.swatch').forEach((b) => {
    const want = b.dataset.part === 'shirt' ? shirtTint : shortsTint;
    b.classList.toggle('active', Number(b.dataset.color) === want);
  });
}


// ---------- dress-up panel (in the room wardrobe) ----------
// A moved the swatches out of settings into their own overlay, opened
// from the wardrobe in the personal room (E / context button).
export const dressupMenuEl = document.getElementById('dressup-menu');
export let dressupOpen = false;
export function openDressUp() {
  if (sleepState !== 'awake') return; // not while asleep
  if (!getBryce()) { showToast('角色尚未載入', 2000); return; }
  syncDressUpUI();
  dressupOpen = true;
  dressupMenuEl.style.display = 'flex';
  syncZoomLock();
}
export function closeDressUp() {
  dressupOpen = false;
  dressupMenuEl.style.display = 'none';
  syncZoomLock();
}

// ---------- personal room v1 (PATCH FRAGMENT — not a module) ----------
// Paste into harbour-city-demo.html's module script, BEFORE
// `function updateWalk(dt) {` (see patch.md step R1). It references the
// main file's globals (THREE, scene, charPos, charYaw, camYaw, camPitch,
// camDist, mode, flying, sitState, carState, model, SPAWN_RAW,
// modelCenter, groundHeight, showToast, spawnCharacter, updateWalkCamera,
// closeSettings, setPauseMenu) and adds the names listed in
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

export const ROOM_Y = 300; // world Y of the room floor (above the 160m fog walls)
const ROOM_HALF_X = 4.4; // walkable half-width (walls at ±5.0, 0.6m margin)
const ROOM_HALF_Z = 3.4; // walkable half-depth (walls at ±4.0, 0.6m margin)

export let inRoom = false;
export let roomGroup = null;
export let roomCenter = null; // THREE.Vector3, world coords of the room centre at floor level
export let roomBed = null; // { pos, sleepPos, sleepYaw } — A: the room bed sleeps (world coords)
export let roomWardrobe = null; // { pos } — A: wardrobe interaction point (world coords)
export const WARDROBE_RANGE = 2.5;
let savedCam = null; // D3: camera saved on enterRoom, restored on exitRoom

export function createRoom() {
  if (roomGroup) { scene.remove(roomGroup); disposeGroup(roomGroup); roomGroup = null; roomCenter = null; roomBed = null; roomWardrobe = null; }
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
  if (getFlying()) return '飛行時不能進房間，先降落';
  if (sitState !== 'stand') return '坐著時不能進房間，先站起來';
  if (carState !== 'none') return '開車時不能進房間，先下車';
  if (bikeState !== 'none') return '騎車時不能進房間，先下車';
  if (sleepState !== 'awake') return '睡覺時不能進房間，先起床';
  return null;
}

export function enterRoom() {
  if (inRoom) return false;
  if (roomEnterBlockReason()) return false;
  savedCam = { yaw: getCamYaw(), pitch: getCamPitch(), dist: getCamDist() }; // D3
  inRoom = true;
  roomGroup.visible = true;
  // spawn at the room centre, facing north (into the room, toward the bed/window)
  charPos.set(roomCenter.x, ROOM_Y, roomCenter.z);
  setCharYaw(Math.PI);
  charGroup.position.copy(charPos);
  charGroup.rotation.y = charYaw;
  if (getBryce()) { getBryce().group.position.copy(charPos); getBryce().group.rotation.y = charYaw; }
  _prevPos.copy(charPos); // so the speedometer doesn't spike on teleport
  // small room: pull the camera in and keep it low (the wheel/pitch
  // clamps plus the position clamp in updateWalkCamera keep it inside)
  setCamYaw(0); // camera south of the character, looking north into the room
  setCamPitch(0.2);
  setCamDist(3);
  updateWalkCamera();
  syncRoomButton();
  showToast('回到房間', 2000);
  return true;
}

export function exitRoom() {
  if (!inRoom) return false;
  inRoom = false;
  if (roomGroup) roomGroup.visible = false;
  syncRoomButton();
  showToast('離開房間', 1500);
  spawnCharacter(); // back to the pier plaza (also resets the camera)
  // D3: back to the exact view from before entering (spawnCharacter
  // resets the camera to its default; this restores the saved one)
  if (savedCam) {
    setCamYaw(savedCam.yaw); setCamPitch(savedCam.pitch); setCamDist(savedCam.dist);
    savedCam = null;
    updateWalkCamera();
  }
  return true;
}

export function toggleRoom() {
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

export function clampToRoom() {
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

export function syncRoomButton() {
  const btn = document.getElementById('set-room');
  if (btn) btn.textContent = inRoom ? '離開房間' : '進入個人房間';
}

export function setInRoom(v) { inRoom = v; }
