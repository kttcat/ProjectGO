// Vehicles + interaction points peeled out of main.js (split ticket
// 4/7): bench/sitting, car/driving, food stall/eating, bed/sleeping,
// motorcycle/riding. Moved verbatim from main.js; the only code
// changes are the export keywords and the injected getters below.
//
// Convention (split ticket 2): shared mutable state lives in
// ./state.js; engine-owned consts/functions are injected once via
// initVehicles() from main.js, so this module never imports main.js
// (no circular imports). Main-owned reassigned lets (bryce, flying,
// bounds, camYaw, camPitch, camDist, touchRun, inRoom, roomBed,
// roomWardrobe, footGrid)
// arrive as getters reading the live value. roadBlend/lastRoadH are
// only used by this block, so their declaration moved with it.
import * as THREE from 'three';
import { R2_BASE } from './config.js';
import {
  model, charPos, charYaw, setCharYaw, moving, modelCenter,
  carState, setCarState, bikeState, setBikeState,
} from './state.js';
import { sfx } from './sound.js';
import { disposeGroup } from './dispose.js';

// Injected by main.js (see initVehicles call there, before animate();
// create* calls happen later, on map load).
let scene, camera, loader, charGroup, SPAWN_RAW, WARDROBE_RANGE, clock;
let groundHeight, roadHeight, collideFootprint, collideCar;
let clampCameraToBuildings, showBoundaryToast, showToast, _prevPos;
let gl, keys, joy, openDressUp, applyRideLean, applyRideIK;
let playLoco, playOneShot, nearestTalkNpc, talkToNpc;
let getBryce, getFlying, getBounds, getCamYaw, getTouchRun;
let getInRoom, getRoomBed, getRoomWardrobe, getFootGrid;
let getCamPitch, getCamDist;
export function initVehicles(deps) {
  ({ scene, camera, loader, charGroup, SPAWN_RAW, WARDROBE_RANGE, clock,
     groundHeight, roadHeight, collideFootprint, collideCar,
     clampCameraToBuildings, showBoundaryToast, showToast, _prevPos,
     gl, keys, joy, openDressUp, applyRideLean, applyRideIK,
     playLoco, playOneShot, nearestTalkNpc, talkToNpc,
     getBryce, getFlying, getBounds, getCamYaw, getTouchRun,
     getInRoom, getRoomBed, getRoomWardrobe, getFootGrid,
     getCamPitch, getCamDist } = deps);
}

let roadBlend = 0, lastRoadH = 0; // road/terrain blend for the car

// ---------- bench + sitting (Mixamo Sitting / Sitting Idle / Stand Up) ----------
// One procedural bench on the pier plaza, 6m south of the spawn, facing
// the harbour. Sitting is Bryce-only (the procedural fallback has no
// skeleton, so its Sitting clips don't exist). State machine:
// 'stand' -> E near bench -> 'sitting' (Sitting one-shot) -> 'seated'
// (Sitting Idle loop) -> E -> 'standing' (Stand Up one-shot) -> 'stand'.
// Movement is locked in every state except 'stand'; the transitions
// ignore E so a double-tap can't desync the state.
export let bench = null; // { group, pos, sitPos, yaw }
export let sitState = 'stand';
export const SIT_RANGE = 2.5;

export function createBench() {
  if (bench) { scene.remove(bench.group); disposeGroup(bench.group); bench = null; }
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

// Plaza street lamps live in ./world.js (split ticket 2);
// bench sitting below stays here until the vehicle/interaction ticket.
// Bench collision: keep the walker out of the bench's footprint.
// The rect is the seat (1.8m wide, z -0.31..+0.26 with the backrest)
// expanded by the character's radius (0.4m) — except the front
// (south) side, which stays tight at the seat's front edge so the
// sit spot (z +0.35) remains outside the collision: sitting down
// must not fight the push-out. Skipped while sitting (the sitter is
// meant to be at the seat) and while flying above the bench.
export function collideBench() {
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

export function toggleSit() {
  if (!getBryce() || !bench) return; // Bryce only
  if (getFlying()) return;
  if (carState !== 'none') return; // can't sit down while in the car
  if (bikeState !== 'none') return; // can't sit down while riding
  if (sitState === 'stand') {
    if (sleepState !== 'awake') return; // can't sit down asleep
    const d = Math.hypot(charPos.x - bench.pos.x, charPos.z - bench.pos.z);
    if (d > SIT_RANGE) return;
    if (getBryce().oneShot) return; // wait for a move (e.g. punch) to finish
    if (!getBryce().clips['Sitting'] || !getBryce().clips['Sitting Idle']) return;
    // snap to the sit spot (v1: no walk-up animation)
    sitState = 'sitting';
    charPos.copy(bench.sitPos);
    setCharYaw(bench.yaw);
    charGroup.position.copy(charPos);
    charGroup.rotation.y = charYaw;
    getBryce().group.position.copy(charPos);
    getBryce().group.rotation.y = charYaw;
    if (!playOneShot('Sitting', () => {
      if (sitState !== 'sitting') return; // cancelled (reset)
      sitState = 'seated';
      playLoco('Sitting Idle');
    })) sitState = 'stand';
  } else if (sitState === 'seated') {
    if (getBryce().oneShot) return;
    if (!getBryce().clips['Stand Up']) return;
    sitState = 'standing';
    if (!playOneShot('Stand Up', () => {
      if (sitState !== 'standing') return; // cancelled
      sitState = 'stand';
      playLoco('Idle');
    })) sitState = 'seated';
  }
  // 'sitting' / 'standing' transitions ignore E
}

export function cancelSit() {
  // force back to standing (reset). The in-flight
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
export let car = null; // { group, pos, yaw, speed }
export const CAR_RANGE = 3.5; // measured from the car CENTRE (like the bike):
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

// Ten-tile city: close-up versions of the stall, car and bed, same
// footprints and positions ({ stall, car, bed } builders, set by main.js).
let looks = null;
export function setPropLooks(l) { looks = l; }
export function createCar() {
  if (car) { scene.remove(car.group); disposeGroup(car.group); car = null; }
  if (!model) return;
  // 9m north of the spawn on the open plaza (17m+ clear of buildings)
  // (ten-tile city: at the kerb of the nearest street, squares are for walking)
  const spot = looks?.carSpot?.(SPAWN_RAW.x, SPAWN_RAW.z) || null;
  const sx = (spot ? spot.x : SPAWN_RAW.x) - modelCenter.x;
  const sz = (spot ? spot.z : SPAWN_RAW.z - 9) - modelCenter.z;
  const cy = groundHeight(sx, sz, 50);
  let g = new THREE.Group();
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
  if (looks) { disposeGroup(g); g = looks.car(); }
  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  g.position.set(sx, cy, sz);
  const yaw = spot ? spot.yaw : 0; // default: facing south (+Z), same as the spawn
  g.rotation.y = yaw;
  scene.add(g);
  car = { group: g, pos: new THREE.Vector3(sx, cy, sz), yaw, speed: 0 };
}

export function toggleCar() {
  if (!getBryce() || !car) return; // Bryce only
  if (getFlying()) return;
  if (sitState !== 'stand') return; // can't get in while sitting down
  if (carState === 'none') {
    if (sleepState !== 'awake') return; // can't get in asleep
    // range from the car centre (see CAR_RANGE): the door is only
    // used for the enter snap point, not the trigger
    const d = Math.hypot(charPos.x - car.pos.x, charPos.z - car.pos.z);
    if (d > CAR_RANGE) return;
    if (getBryce().oneShot) return; // wait for a move (e.g. punch) to finish
    if (!getBryce().clips['Entering Car'] || !getBryce().clips['Driving']) return;
    // snap to the enter-start point, 1.76m behind the door (v1: no walk-up
    // animation) — the Entering Car clip's own root motion walks him forward
    // to the door from there
    setCarState('entering'); sfx('door');
    const start = carLocalToWorld(CAR_ENTER_START_LOCAL);
    charPos.set(start.x, groundHeight(start.x, start.z, car.pos.y), start.z);
    _prevPos.copy(charPos); // so the speedometer doesn't spike on the enter snap
    setCharYaw(car.yaw);
    charGroup.position.copy(charPos);
    charGroup.rotation.y = charYaw;
    getBryce().group.position.copy(charPos);
    getBryce().group.rotation.y = charYaw;
    if (!playOneShot('Entering Car', () => {
      if (carState !== 'entering') return; // cancelled (reset)
      setCarState('driving');
      playLoco('Driving');
    })) setCarState('none');
  } else if (carState === 'driving') {
    if (getBryce().oneShot) return;
    if (!getBryce().clips['Exiting Car']) return;
    setCarState('exiting'); sfx('door');
    car.speed = 0;
    if (!playOneShot('Exiting Car', () => {
      if (carState !== 'exiting') return; // cancelled
      exitCarToGround();
    })) setCarState('driving');
  }
  // 'entering' / 'exiting' transitions ignore F
}

function exitCarToGround() {
  // Bryce back on the ground by the driver door, walking resumes
  const door = carLocalToWorld(CAR_DOOR_LOCAL);
  charPos.set(door.x, groundHeight(door.x, door.z, car.pos.y), door.z);
  _prevPos.copy(charPos); // so the speedometer doesn't spike on the exit snap
  setCharYaw(car.yaw);
  charGroup.position.copy(charPos);
  charGroup.rotation.y = charYaw;
  getBryce().group.position.copy(charPos);
  getBryce().group.rotation.y = charYaw;
  setCarState('none');
  playLoco('Idle');
}

export function cancelCar() {
  // force out of the car without the animation (reset).
  // The in-flight one-shot (if any) still finishes on its own, but its
  // onDone is guarded by carState and returns early; updateWalk's
  // playLoco('Idle') then takes over on the next frame.
  if (carState === 'none') return;
  if (car) exitCarToGround(); // also resets carState + plays Idle
  else setCarState('none');
}

// ---------- food stall + eating ----------
// One procedural dai pai dong on the pier plaza, 8m east of the spawn
// (bench is 6m south, car 9m north — the three never crowd each other),
// front facing the spawn (-X). Eating plays the Eating clip and says
// so; the stamina/buff system that used to hang off it was removed
// 2026-12-12 (subtraction ticket 1).
export let stall = null; // { group, pos, yaw }

export const EAT_RANGE = 2.5;
const EAT_COOLDOWN = 3; // seconds between meals (anti-spam; matches the Eating clip length)
let lastEatAt = -EAT_COOLDOWN;

export function createStall() {
  if (stall) { scene.remove(stall.group); disposeGroup(stall.group); stall = null; }
  if (!model) return;
  // stall 8m east of the spawn, on the open plaza; front faces the
  // spawn (world -X), so the group yaw is -PI/2 (local +Z -> -X).
  const sx = SPAWN_RAW.x - modelCenter.x;
  const sz = SPAWN_RAW.z - modelCenter.z;
  const tx = sx + 8, tz = sz;
  const ty = groundHeight(tx, tz, 50);
  let g = new THREE.Group();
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
  if (looks) { disposeGroup(g); g = looks.stall(signTex); }
  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  g.position.set(tx, ty, tz);
  g.rotation.y = -Math.PI / 2;
  scene.add(g);
  stall = { group: g, pos: new THREE.Vector3(tx, ty, tz), yaw: -Math.PI / 2 };
}

// Stall collision: same push-out as collideBench, but the stall is
// rotated (front faces -X), so the test runs in the stall's local
// frame. Skipped while sitting and while flying above the sign.
export function collideStall() {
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

function applyEatEffects() {
  lastEatAt = clock.elapsedTime;
  showToast('吃飽了！', 3000);
}

export function eatFood() {
  // E key / button near the food stall (on foot, not
  // sitting/driving, no one-shot playing). Eating works without
  // Bryce: the toast still applies (console.warn only).
  if (!stall) return;
  if (getFlying()) return;
  if (sitState !== 'stand') return;
  if (sleepState !== 'awake') return; // not while asleep
  if (carState !== 'none') return;
  if (bikeState !== 'none') return;
  const d = Math.hypot(charPos.x - stall.pos.x, charPos.z - stall.pos.z);
  if (d > EAT_RANGE) return;
  if (getBryce() && getBryce().oneShot) return; // wait for a move to finish
  if (clock.elapsedTime - lastEatAt < EAT_COOLDOWN) return;
  if (getBryce() && getBryce().clips['Eating']) {
    // movement locks while the clip plays (updateWalk zeroes move
    // while bryce.oneShot is set)
    playOneShot('Eating');
  } else {
    console.warn('Eating clip not loaded yet — applying effects without animation');
  }
  applyEatEffects();
}

// ---------- bed + sleeping (KayKit 'Sleeping' loop + fades) ----------
// One procedural bed on the pier plaza, 8m west of the spawn (bench is
// 6m south, car 9m north, food stall 8m east — the four never crowd
// each other). The 19:00 Blender
// batch delivered only the 'Sleeping' loop (KayKit Lie_Idle, 2.67s) —
// there are NO Lie_Down / Lie_StandUp clips, so both transitions are
// short black fades that mask the pose snap (fade in, switch pose
// behind the black, fade out). State machine: 'awake' -> E near bed ->
// 'lying' (fade, ~1.1s) -> 'asleep' ('Sleeping' loop, persistent until
// E) -> 'waking' (fade, ~1.1s) -> 'awake'. Movement + J/K/L
// lock in every state except 'awake'; the transitions ignore E so a
// double-tap can't desync the state. Without Bryce (or with the old
// 12-clip .glb), the fade fallback still runs: one ~3.7s black sleep
// that wakes on its own (E is ignored during it).
export let bed = null; // { group, pos, sleepPos, sleepYaw }
export let sleepState = 'awake';
export let sleepClipPath = false; // true when the current sleep uses the Sleeping clip (persistent, wakeable by E); false for the fade fallback (auto-wakes)
export const SLEEP_RANGE = 2.5;
const SLEEP_FADE_MS = 1000;  // must match the #sleep-fade CSS transition
const SLEEP_BLACK_MS = 1500; // how long the screen stays black (no-clip fallback)
// The Sleeping clip holds the hips at rest height (0.967m above the
// origin, FK-measured from bryce_animated.glb v2) with the body lying
// flat, so the body's underside is ~0.85m above the origin. The
// mattress top is 0.46m: the origin must sit 0.38m BELOW the bed's
// ground level for the back to rest on the mattress (verify by
// playtest). updateWalk aims charPos.y at this height while asleep
// instead of the ground.
export const SLEEP_Y_OFFSET = -0.38;

export function createBed() {
  if (bed) { scene.remove(bed.group); disposeGroup(bed.group); bed = null; }
  if (!model) return;
  // bed 8m west of the spawn, on the open plaza; long axis along X,
  // headboard at the west end. The sleeper faces east (+X, toward the
  // spawn) and lies back, head landing at the west end — see sleepPos.
  const sx = SPAWN_RAW.x - modelCenter.x;
  const sz = SPAWN_RAW.z - modelCenter.z;
  const bx = sx - 8, bz = sz;
  const by = groundHeight(bx, bz, 50);
  let g = new THREE.Group();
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
  if (looks) { disposeGroup(g); g = looks.bed(); }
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
export function collideBed() {
  if (!bed || sleepState !== 'awake') return;
  if (charPos.y > bed.pos.y + 1.2) return; // flying over it
  const hw = 1.1 + 0.4, hd = 0.6 + 0.4; // frame half-extents + character radius
  const lx = charPos.x - bed.pos.x, lz = charPos.z - bed.pos.z;
  if (Math.abs(lx) > hw || Math.abs(lz) > hd) return; // outside
  const dx = hw - Math.abs(lx), dz = hd - Math.abs(lz);
  if (dx <= dz) charPos.x = bed.pos.x + Math.sign(lx || 1) * hw;
  else charPos.z = bed.pos.z + Math.sign(lz || 1) * hd;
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
  // (reset) stops the sequence cold.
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
        showToast('睡了一覺', 3000);
      }, SLEEP_FADE_MS + 100));
    }, SLEEP_BLACK_MS));
  }, SLEEP_FADE_MS + 100));
}

export function trySleep() {
  // A: the room bed sleeps exactly like the plaza bed — which bed is
  // active depends on where the player is standing
  const activeBed = getInRoom() ? getRoomBed() : bed;
  if (!activeBed) return;
  if (getFlying()) return;
  if (sitState !== 'stand') return; // not while sitting down
  if (carState !== 'none') return; // not while in the car
  if (bikeState !== 'none') return; // not while riding
  if (sleepState === 'awake') {
    const d = Math.hypot(charPos.x - activeBed.pos.x, charPos.z - activeBed.pos.z);
    if (d > SLEEP_RANGE) return;
    if (getBryce() && getBryce().oneShot) return; // wait for a move to finish
    sleepState = 'lying';
    // snap to the sleep spot (v1: no walk-up animation), like toggleSit
    charPos.copy(activeBed.sleepPos);
    charPos.y += SLEEP_Y_OFFSET; // the clip lies the body ~0.85m above the origin; sink it onto the mattress
    setCharYaw(activeBed.sleepYaw);
    charGroup.position.copy(charPos);
    charGroup.rotation.y = charYaw;
    if (getBryce()) {
      getBryce().group.position.copy(charPos);
      getBryce().group.rotation.y = charYaw;
    }
    // No Lie_Down / Lie_StandUp clips exist (the 19:00 batch shipped
    // only the Sleeping loop), so the transitions are fades: fade to
    // black, switch to the lying loop behind the black, fade back in.
    // The sleep is persistent — it lasts until the player wakes (E).
    if (getBryce() && getBryce().clips['Sleeping']) {
      sleepClipPath = true;
      sleepFadeEl.style.opacity = '1';
      sleepFadeTimers.push(setTimeout(() => {
        if (sleepState !== 'lying') return; // cancelled (reset)
        sleepState = 'asleep';
        playLoco('Sleeping');
        sleepFadeEl.style.opacity = '0';
      }, SLEEP_FADE_MS + 100));
    } else {
      // clips not loaded yet (or no Bryce at all): the fade stands in
      sleepClipPath = false;
      if (getBryce()) console.warn('Sleeping clip not loaded yet — using fade fallback');
      sleepFadeFallback();
    }
  } else if (sleepState === 'asleep') {
    if (getBryce() && getBryce().oneShot) return;
    if (sleepClipPath) {
      // fade masks the snap back to standing
      sleepState = 'waking';
      sleepFadeEl.style.opacity = '1';
      sleepFadeTimers.push(setTimeout(() => {
        if (sleepState !== 'waking') return; // cancelled
        sleepState = 'awake';
        sleepClipPath = false;
        playLoco('Idle');
        sleepFadeEl.style.opacity = '0';
        showToast('睡了一覺', 3000);
      }, SLEEP_FADE_MS + 100));
    }
    // fade path: the sequence finishes on its own in ~3.7s; E during
    // the black screen is ignored
  }
  // 'lying' / 'waking' transitions ignore E
}

export function cancelSleep() {
  // force back to awake (reset). The in-flight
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
export function tryInteract() {
  if (sleepState !== 'awake') { trySleep(); return; }
  if (sitState !== 'stand') { toggleSit(); return; }
  let best = null, bestD = Infinity;
  if (getInRoom()) {
    // room interactions only: the bed sleeps, the wardrobe opens dress-up
    if (getRoomBed()) {
      const d = Math.hypot(charPos.x - getRoomBed().pos.x, charPos.z - getRoomBed().pos.z);
      if (d <= SLEEP_RANGE && d < bestD) { best = 'sleep'; bestD = d; }
    }
    if (getRoomWardrobe()) {
      const d = Math.hypot(charPos.x - getRoomWardrobe().pos.x, charPos.z - getRoomWardrobe().pos.z);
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

export function updateDrive(dt) {
  // arcade driving: W/S (or the touch joystick) throttle + brake/
  // reverse, A/D (or joystick left/right) steering, Shift for the
  // faster top speed. Building collision: collideCar() below, against
  // the baked footprint grid (roads.json / buildings-collision.json).
  const running = keys['ShiftLeft'] || keys['ShiftRight'] || getTouchRun();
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
  if (getBounds()) {
    let hit = false;
    if (car.pos.x < getBounds().minX) { car.pos.x = getBounds().minX; hit = true; }
    if (car.pos.x > getBounds().maxX) { car.pos.x = getBounds().maxX; hit = true; }
    if (car.pos.z < getBounds().minZ) { car.pos.z = getBounds().minZ; hit = true; }
    if (car.pos.z > getBounds().maxZ) { car.pos.z = getBounds().maxZ; hit = true; }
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
  setCharYaw(car.yaw);
  charGroup.position.copy(charPos);
  charGroup.rotation.y = charYaw;
  if (getBryce()) {
    getBryce().group.position.copy(carLocalToWorld(CAR_SEAT_LOCAL));
    getBryce().group.rotation.y = car.yaw;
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
  const drivePitch = Math.min(getCamPitch(), 0.10);
  const off = new THREE.Vector3(
    Math.sin(getCamYaw()) * Math.cos(drivePitch),
    Math.sin(drivePitch),
    Math.cos(getCamYaw()) * Math.cos(drivePitch)
  ).multiplyScalar(getCamDist());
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
export let bike = null; // { group, pos, yaw, speed, lean, seatLocal, seatLocalFallback, wheelF, wheelR, steer, steerBaseX, wheelFBaseX, spinF, spinR, steerAngle, stand, eh98 }
export const BIKE_RANGE = 3;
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
export function createBike() {
  if (bike) { scene.remove(bike.group); disposeGroup(bike.group); bike = null; }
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
    if (!bike || bike.group !== g) { disposeGroup(gl.scene); return; } // stale load: free it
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
    if (looks?.bike) looks.bike(m, [bike.wheelF, bike.wheelR, bike.steer, bike.stand]); // 33 meshes -> one per moving part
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

export function tryBike() {
  if (!getBryce() || !bike) return; // Bryce only
  if (getFlying()) return;
  if (sitState !== 'stand') return; // can't ride while sitting down
  if (carState !== 'none') return; // can't ride while in the car
  if (bikeState === 'none') {
    if (sleepState !== 'awake') return; // can't mount asleep
    const d = Math.hypot(charPos.x - bike.pos.x, charPos.z - bike.pos.z);
    if (d > BIKE_RANGE) return;
    if (getBryce().oneShot) return; // wait for a move (e.g. punch) to finish
    // snap beside the bike (v1: no mount animation — no get-on clip
    // exists in CMU/Mixamo; the mount is a snap like sitting)
    setBikeState('mounting');
    const mount = bikeLocalToWorld(BIKE_MOUNT_LOCAL);
    charPos.set(mount.x, groundHeight(mount.x, mount.z, bike.pos.y), mount.z);
    setCharYaw(bike.yaw);
    charGroup.position.copy(charPos);
    charGroup.rotation.y = charYaw;
    getBryce().group.position.copy(charPos);
    getBryce().group.rotation.y = charYaw;
    getBryce().group.rotation.z = 0;
    _prevPos.copy(charPos); // so the speedometer doesn't spike on the mount snap (same as the car enter fix)
    setBikeState('riding'); sfx('bell');
    playLoco(getBryce().clips['Riding'] ? 'Riding' : 'Sitting Idle');
  } else if (bikeState === 'riding') {
    if (getBryce().oneShot) return;
    setBikeState('dismounting'); sfx('click');
    bike.speed = 0;
    exitBikeToGround();
  }
  // 'mounting' / 'dismounting' are instant in v1 (no clips) — the
  // states exist so a future mount/dismount clip can hook in here,
  // mirroring the car's 'entering' / 'exiting'.
}

function exitBikeToGround() {
  // Bryce back on the ground beside the bike, walking resumes.
  // Reset the lean on BOTH groups: updateWalk only ever sets
  // rotation.y, so a leftover rotation.z would tilt the rider forever.
  const mount = bikeLocalToWorld(BIKE_MOUNT_LOCAL);
  charPos.set(mount.x, groundHeight(mount.x, mount.z, bike.pos.y), mount.z);
  setCharYaw(bike.yaw);
  charGroup.position.copy(charPos);
  charGroup.rotation.y = charYaw;
  getBryce().group.position.copy(charPos);
  getBryce().group.rotation.y = charYaw;
  getBryce().group.rotation.z = 0;
  _prevPos.copy(charPos); // so the speedometer doesn't spike on the dismount snap (same as the car exit fix)
  bike.lean = 0;
  bike.group.rotation.z = 0;
  if (bike.stand) bike.stand.visible = true; // kickstand back down
  setBikeState('none');
  playLoco('Idle');
}

export function cancelBike() {
  // force off the bike without the animation (reset).
  // Same shape as cancelCar: the in-flight state is reset here and
  // updateWalk's playLoco('Idle') takes over on the next frame.
  if (bikeState === 'none') return;
  if (bike) exitBikeToGround(); // also resets bikeState + plays Idle
  else setBikeState('none');
}

// Bike collision: one circle at the bike centre (v1: the nose/tail can
// clip a wall slightly at an angle — the bike is 2.2m long, the circle
// is 1.2m across). A push stops the bike dead (same as the car).
function collideBike() {
  if (!getFootGrid() || !bike) return;
  if (collideFootprint(bike.pos, 0.6)) bike.speed = 0;
}

export function updateRide(dt) {
  // arcade riding, mirroring updateDrive: W/S (or the touch joystick)
  // throttle + brake/reverse, A/D (or joystick left/right) steering,
  // Shift for the faster top speed. The bike leans into turns
  // (rotation.z on the bike group AND the rider — Euler order XYZ
  // applies the Z roll around the local forward axis before the Y
  // heading, which is exactly the lean we want).
  const running = keys['ShiftLeft'] || keys['ShiftRight'] || getTouchRun();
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
  if (getBounds()) {
    let hit = false;
    if (bike.pos.x < getBounds().minX) { bike.pos.x = getBounds().minX; hit = true; }
    if (bike.pos.x > getBounds().maxX) { bike.pos.x = getBounds().maxX; hit = true; }
    if (bike.pos.z < getBounds().minZ) { bike.pos.z = getBounds().minZ; hit = true; }
    if (bike.pos.z > getBounds().maxZ) { bike.pos.z = getBounds().maxZ; hit = true; }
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
  setCharYaw(bike.yaw);
  charGroup.position.copy(charPos);
  charGroup.rotation.y = charYaw;
  if (getBryce()) {
    // seat offset matches the clip: Riding hips are 0.113m above the
    // origin, Sitting Idle hips 0.534m — one offset can't serve both.
    // The offsets live on the bike object so the procedural fallback
    // (different seat height) can swap them in on load error.
    const seatLocal = getBryce().clips['Riding'] ? bike.seatLocal : bike.seatLocalFallback;
    getBryce().group.position.copy(bikeLocalToWorld(seatLocal));
    getBryce().group.rotation.set(0, bike.yaw, bike.lean);
    playLoco(getBryce().clips['Riding'] ? 'Riding' : 'Sitting Idle');
  }
  // chase camera: behind the bike at the walk-camera distance (wheel works)
  const target = new THREE.Vector3(bike.pos.x, bike.pos.y + 2.2, bike.pos.z);
  const desired = target.clone().addScaledVector(fwd, -getCamDist()).add(new THREE.Vector3(0, 2.5, 0));
  clampCameraToBuildings(target, desired);
  camera.position.lerp(desired, Math.min(1, dt * 5));
  camera.lookAt(target);
}

// F is shared by the car and the bike: if already driving/riding, F
// exits that vehicle; otherwise F enters whichever vehicle is nearer
// (both in range -> the nearer one wins). The keydown handler calls
// this instead of toggleCar; the contextual HUD button dispatches
// through doContextAction instead (same exit-first, nearest-wins rule).
export function toggleVehicle() {
  if (sleepState !== 'awake') return; // no entering a vehicle asleep (F key)
  if (carState === 'driving' || carState === 'entering' || carState === 'exiting') { toggleCar(); return; }
  if (bikeState === 'riding' || bikeState === 'mounting' || bikeState === 'dismounting') { tryBike(); return; }
  // neither vehicle occupied: nearest in-range vehicle wins
  let carD = Infinity, bikeD = Infinity;
  if (car && getBryce()) carD = Math.hypot(charPos.x - car.pos.x, charPos.z - car.pos.z);
  if (bike && getBryce()) bikeD = Math.hypot(charPos.x - bike.pos.x, charPos.z - bike.pos.z);
  if (carD <= CAR_RANGE && carD <= bikeD) toggleCar();
  else if (bikeD <= BIKE_RANGE) tryBike();
  // out of range of both: nothing (each toggle has its own range check)
}
