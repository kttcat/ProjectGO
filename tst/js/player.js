// Player peeled out of main.js (split ticket 7/7, final): the body
// (./hero.js) and its stand-in motion, spawn, walk camera, return-to-ground, reset view, input
// keys, martial arts, Bryce (rigged character load, locomotion /
// one-shot clips, riding lean + hand IK), updateWalk movement +
// collision response. Moved verbatim from main.js; the only code
// changes are the export keywords, the injected engine deps below,
// and the eval-time createCharacter() call + camera listeners moving
// into initPlayer() (their deps are injected, so they cannot run at
// module eval; main.js eval is synchronous and initPlayer runs
// before startEntry()/animate(), so the delay is unobservable).
//
// Convention (split tickets 2-6): shared mutable state lives in
// ./state.js; sibling systems are imported directly (npc / vehicles /
// room / ui / world never import player.js, so no cycle);
// engine-owned consts/functions and reassigned lets (camBoxes,
// footGrid, isMobile) are injected once via initPlayer() from
// main.js, so this module never imports engine.js. Player state
// other modules read (flying, bryce, camYaw/camPitch/camDist) are
// exported lets: importers read the live value, writes stay here or
// go through the setters below.
import * as THREE from 'three';
import { R2_BASE, SPAWN_YAW } from './config.js';
import {
  model, charPos, charYaw, setCharYaw, moving, setMoving,
  modelCenter, carState, bikeState,
} from './state.js';
import { pierDeck } from './world.js';
import { tileGround } from './tile-ground.js';
import { makeBlobShadow, makeContactShadow } from './grounding.js';
import { loadHero, HERO_ON } from './hero.js';
import { litByCity, citySun } from './tile-look.js';
import { makeWings, WINGS_ON } from './wings.js';
import { MANHUA } from './ink.js';
import { sfx } from './sound.js';
import {
  spawnNpcs, checkNpcHits, isAttackOneShot, ATTACK_CLIPS,
} from './npc.js';
import {
  sitState, cancelSit, cancelCar, cancelBike, sleepState, cancelSleep,
  bed, SLEEP_Y_OFFSET, collideBench, collideStall, collideBed,
  updateDrive, updateRide, bike, tryInteract, toggleVehicle,
} from './vehicles.js';
import {
  ROOM_Y, inRoom, setInRoom, roomGroup, roomCenter, exitRoom,
  clampToRoom, dressupOpen, closeDressUp, applyDressUp,
} from './room.js';
import {
  showToast, setUICollapsed, uiCollapsed, closeSettings, settingsOpen,
  pauseOpen, setPauseMenu, eventCardOpen, dismissEventCard,
  joy, touchRun, touchFlyUp, touchFlyDown, _prevPos,
} from './ui.js';

// Injected by main.js (see initPlayer call there, before animate()).
let scene, camera, renderer, loader, clock, SPAWN_RAW;
let groundHeight, terrainHeight, clampToBounds, collideFootprint;
let resolvePlayerAABB, clampCameraToBuildings;
let getCamBoxes, getFootGrid, getIsMobile, getSunDir, getShadowsOn;
export function initPlayer(deps) {
  ({ scene, camera, renderer, loader, clock, SPAWN_RAW,
     groundHeight, terrainHeight, clampToBounds, collideFootprint,
     resolvePlayerAABB, clampCameraToBuildings,
     getCamBoxes, getFootGrid, getIsMobile, getSunDir, getShadowsOn } = deps);
  createCharacter();
  renderer.domElement.addEventListener('pointerdown', (e) => {
    if (dragging) return;
    dragging = true; dragId = e.pointerId; lastX = e.clientX; lastY = e.clientY;
  });
  window.addEventListener('pointermove', (e) => {
    if (!dragging || e.pointerId !== dragId) return;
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
    camDist = THREE.MathUtils.clamp(camDist + e.deltaY * 0.01, 2, inRoom ? 3.5 : 40);
  }, { passive: true });
}
// Writes from main.js / room.js (camera state, measurement view,
// Bryce retry reset): import bindings are read-only, so assignment
// goes via these setters.
export function setCamYaw(v) { camYaw = v; }
export function setCamPitch(v) { camPitch = v; }
export function setCamDist(v) { camDist = v; }
export function setCamOverride(v) { camOverride = v; }
export function snapCamera() { camSnap = true; } // next frame stands behind the player, no glide
export function resetBryceAttempts() { bryceAttempts = 0; }

// ---------- character ----------
// charGroup carries the body until the rigged file is in. It used to be a
// capsule figure from the first prototype, on screen for as long as that
// 7.7 MB download took and for good if it failed; now it is the real body
// (./hero.js, same-origin, ready before the map) on a plain joint tree, with
// the limb swing below standing in for the mocap.
export const charGroup = new THREE.Group();
let blobShadow = null, contact = null, wings = null, rise = 0, wingsShown = false;
export function showWings(on) { wingsShown = on; } // on the character card he wears them standing
export const heroReady = () => !!(hero && bryce);
let hero = null, heroTries = 0;
const ARM_REST = 1.28; // the rig binds in a T: radians down to the sides
let J = null; // joints by name while the body hangs on charGroup
let swingPhase = 0;
let stepTimer = 0; // footstep sfx cadence (sound minimal pack)

function createCharacter() {
  scene.add(charGroup);
  if (HERO_ON) fetchHero();
  blobShadow = makeBlobShadow(0.55);
  if (blobShadow) scene.add(blobShadow);
  if (!MANHUA || !HERO_ON) return;
  contact = makeContactShadow(citySun); // replaces the disc once there are feet to read
  if (contact) { contact.visible = false; scene.add(contact); }
  if (WINGS_ON) { wings = makeWings(litByCity); scene.add(wings); }
}
function fetchHero() {
  loadHero(MANHUA ? litByCity : null).then((h) => {
    hero = h;
    if (bryce) dressBryce();
    else { J = h.stand(charGroup); poseStandIn(0, false, null); }
  }).catch((e) => {
    console.warn('[hero] body failed to load' + (heroTries ? ', the rigged file keeps its own look' : ', retrying'), e);
    if (heroTries++ < 1) setTimeout(fetchHero, 3000);
  });
}
// Same joints, same clips, new surface. NPCs are cloned before this runs, so
// passers-by keep the file's original look.
function dressBryce() {
  if (!hero.dress(bryce.group)) { console.warn('[hero] rig does not match, keeping the file\'s own look'); return; }
  J = null; charGroup.clear();
  bryce.paint = hero.paint;
  applyDressUp();
}
// After the clips: hair, the two feet on the ground, the wings in the air.
export function updateHero(dt) {
  if (!hero) return;
  hero.update(dt, charPos, charYaw);
  if (contact && blobShadow) {
    contact.visible = blobShadow.visible && charPos.y - blobShadow.userData.ground < 3;
    blobShadow.visible = blobShadow.visible && !contact.visible; // high up the soft disc is enough
    if (contact.visible) contact.userData.place(charPos, blobShadow.userData.ground, hero.joint, getSunDir(), getShadowsOn() ? 0 : 0.46);
  }
  if (wings) wings.userData.update(dt, (flying || wingsShown) && !inRoom, charPos, charYaw, hero.joint, rise, flyVel.length(), wingsShown);
}

// Limb swing without clips: legs from the hip with a bending knee, arms
// opposite, a lean when flying, and the code-driven strikes of actionPose().
function poseStandIn(swing, airborne, pose) {
  if (!J) return;
  const arm = (o, side, x) => o.rotation.set(x, 0, -side * ARM_REST);
  const s = Math.sin(swingPhase);
  J.LeftUpLeg.rotation.x = airborne ? 0.4 : (pose && pose.legL) || swing;
  J.RightUpLeg.rotation.x = airborne ? 0.4 : (pose && pose.legR) || -swing;
  J.LeftLeg.rotation.x = airborne ? 0.3 : Math.abs(swing) * (1 + s) * 0.55;
  J.RightLeg.rotation.x = airborne ? 0.3 : Math.abs(swing) * (1 - s) * 0.55;
  arm(J.LeftArm, 1, airborne ? 0.2 : (pose && pose.armL) || -swing * 0.6);
  arm(J.RightArm, -1, airborne ? 0.2 : (pose && pose.armR) || swing * 0.6);
  J.Spine.rotation.set(airborne ? 0.3 : pose ? pose.bodyX : 0, pose ? pose.bodyY : 0, 0);
  if (J.Hips.userData.y === undefined) J.Hips.userData.y = J.Hips.position.y;
  J.Hips.position.y = J.Hips.userData.y - Math.abs(swing) * 0.05;
}
export const _prevCharPos = new THREE.Vector3();

// flightFirst (mobile entry, uyu 2026-12-12): phones start in the
// air above the spawn, looking over the harbour, instead of dropping
// straight into pedestrian mode — the first thing a phone player
// sees should be the city, then they land where they like. Desktop
// keeps the ground spawn. Height/camera tuned by screenshot: sea +
// skyline + streets in the first frame.
export function spawnCharacter(flightFirst = false) {
  // resetting the view from inside the room: leave the room state
  // (exitRoom already clears this; this covers the reset path)
  if (inRoom) { setInRoom(false); if (roomGroup) roomGroup.visible = false; }
  // teleporting while seated would leave the character sitting in mid-air
  if (sitState !== 'stand') cancelSit();
  // same while driving: drop out of the car first
  if (carState !== 'none') cancelCar();
  // same while riding: get off the bike first
  if (bikeState !== 'none') cancelBike();
  // same while asleep: wake up first (no wake-up animation — just
  // reset so the teleport can't leave the character lying mid-air)
  if (sleepState !== 'awake') cancelSleep();
  camOverride = false; // back to the walk camera
  const sx = SPAWN_RAW.x - modelCenter.x;
  const sz = SPAWN_RAW.z - modelCenter.z;
  charPos.set(sx, 0, sz);
  charPos.y = groundHeight(sx, sz, 50);
  flying = false;
  if (flightFirst) {
    charPos.y += 38;
    flying = true;
  }
  setCharYaw(0); // face the harbour (south, +Z)
  charGroup.position.copy(charPos);
  charGroup.rotation.y = charYaw;
  _prevPos.copy(charPos); // so the speedometer doesn't spike on spawn
  _prevCharPos.copy(charPos);
  // camera north of the character, looking south at the pier + harbour
  camYaw = Math.PI;
  camPitch = flightFirst ? 0.34 : 0.35;
  camDist = flightFirst ? 22 : 14;
  // Ten tiles: eye level, facing north-west, where the Space Museum dome,
  // the old hotel and the mouth of Nathan Road stand in one frame.
  if (tileGround.ready) { camYaw = SPAWN_YAW; setCharYaw(SPAWN_YAW + Math.PI); charGroup.rotation.y = charYaw; if (!flightFirst) { camPitch = 0.10; camDist = 6.2; } }
  camSnap = true; // first frame already stands behind the character
}

// ---------- walk camera ----------
// Camera drag tracks its own pointerId: a second finger (e.g. the
// joystick thumb) must neither hijack the drag nor kill it on release.
export let camYaw = Math.PI, camPitch = 0.35, camDist = 14;
let camSnap = false; // set by spawnCharacter: place the camera, do not glide in
let camOverride = false; // __pgDual.setView measurement camera (see there)
let dragging = false, dragId = null, lastX = 0, lastY = 0;


export function updateWalkCamera() {
  if (camOverride) return; // measurement camera owns the view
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
  if (camSnap || camera.position.distanceTo(desired) > 60) { camera.position.copy(desired); camSnap = false; } else camera.position.lerp(desired, flying ? 0.18 : 0.45);
  camera.lookAt(target);
}


// G: return to the ground (replaces the removed L4 深遠動線 tour,
// 2026-12-11). Flying or standing on a roof/podium: drop straight to
// street level. The street surface is groundHeight with the terrain
// as reference, so building hits above street level (roofs) do not
// count; the pier deck is the one walkable surface above terrain
// that is still "the ground", so it wins inside its bounds. A roof
// XZ sits inside the building footprint, so landing there would put
// the player inside the building — search outward over the footprint
// grid for the nearest free cell and land on the street beside it.
// In the room, G leaves the room (exitRoom returns to the plaza).
// Driving / riding / sleeping / sitting: ignored, never yank the
// player out of a vehicle or pose. Already on the ground: no-op.
// Desktop G key; mobile gets the same action from the 回地面
// contextual button, shown whenever the player is not on the
// ground (flying, roof, podium — see updateFlightUI).
// Street-level ground Y at (x, z): the surface returnToGround
// lands on, and the reference for "already on the ground".
export function streetGroundY(x, z) {
  let gy = groundHeight(x, z, terrainHeight(x, z));
  if (pierDeck) {
    const e = pierDeck.entry;
    if (x >= e.minX && x <= e.maxX && z >= e.minZ && z <= e.maxZ) {
      gy = Math.max(gy, groundHeight(x, z, 50)); // deck top
    }
  }
  return gy;
}
export function returnToGround() {
  if (!model) return;
  if (carState !== 'none' || bikeState !== 'none' ||
      sleepState !== 'awake' || sitState !== 'stand') return;
  if (inRoom) { exitRoom(); return; }
  let tx = charPos.x, tz = charPos.z;
  let gy = streetGroundY(tx, tz);
  if (!flying && charPos.y - gy < 0.6) return; // already on the ground
  const footGrid = getFootGrid();
  if (footGrid) {
    const g = footGrid, c = g.cell;
    const blocked = (ix, iz) => ix < 0 || iz < 0 || ix >= g.nx || iz >= g.nz ||
      !!(g.bits[(iz * g.nx + ix) >> 3] & (1 << ((iz * g.nx + ix) & 7)));
    const cx = Math.floor((tx - g.originX) / c);
    const cz = Math.floor((tz - g.originZ) / c);
    if (blocked(cx, cz)) {
      let found = null;
      for (let r = 1; r <= 80 && !found; r++) {
        for (let dz = -r; dz <= r && !found; dz++) {
          for (let dx = -r; dx <= r; dx++) {
            if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
            if (!blocked(cx + dx, cz + dz)) { found = [cx + dx, cz + dz]; break; }
          }
        }
      }
      if (found) {
        tx = g.originX + (found[0] + 0.5) * c;
        tz = g.originZ + (found[1] + 0.5) * c;
        gy = groundHeight(tx, tz, terrainHeight(tx, tz));
      }
    }
  }
  flying = false;
  camOverride = false;
  charPos.set(tx, gy, tz);
  charGroup.position.copy(charPos);
  charGroup.rotation.y = charYaw;
  if (bryce) { bryce.group.position.copy(charPos); bryce.group.rotation.y = charYaw; }
  _prevPos.copy(charPos);
  _prevCharPos.copy(charPos);
  updateWalkCamera();
}

// reset view: settings screen button (the HUD shortcut was removed
// 2026-11-23 to declutter the HUD). Inside the room it resets to the
// room centre — it must NOT teleport the player back to the plaza
// (spawnCharacter clears inRoom, so the room case stays separate).
export function resetView() {
  if (!model) return;
  if (inRoom && roomCenter) {
    charPos.set(roomCenter.x, ROOM_Y, roomCenter.z);
    setCharYaw(Math.PI); // face north (window), same as entering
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
  spawnCharacter(getIsMobile()); // reset view = back to the entry view
}


// ---------- input + animation ----------
export const keys = {};
window.addEventListener('keydown', (e) => {
  if (e.code === 'Space') e.preventDefault(); // Space = fly up (also avoids triggering focused buttons)
  keys[e.code] = true;
  // One-shot actions fire once per press, not on hold. Same guards as
  // compass.js KeyC / fast-travel.js KeyM / photo.js KeyP: Cmd/Ctrl/Alt
  // combos (Ctrl+F find, Alt+H, holding Ctrl to descend + F) and typing
  // in an editable field are never game actions. Escape stays unguarded
  // so it still closes panels/menus from anywhere.
  if (!e.repeat) {
    if (e.code === 'Escape') { if (dressupOpen) closeDressUp(); else if (settingsOpen) closeSettings(); else if (eventCardOpen) dismissEventCard(); else setPauseMenu(!pauseOpen); }
    else if (!e.metaKey && !e.ctrlKey && !e.altKey) {
      const t = e.target;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      if (e.code === 'KeyJ') startAction('punch');
      else if (e.code === 'KeyK') startAction('kick');
      else if (e.code === 'KeyL') startAction('combo');
      else if (e.code === 'KeyE') tryInteract(); // E is contextual: nearest in-range interaction wins (bench / stall / bed); already asleep or seated exits first
      else if (e.code === 'KeyF') toggleVehicle();
      else if (e.code === 'KeyH') setUICollapsed(!uiCollapsed);
      else if (e.code === 'KeyG') returnToGround();
    }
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


const UP = new THREE.Vector3(0, 1, 0);

export let flying = false;
let flyVel = new THREE.Vector3(); // smoothed flight velocity (accel curve + slide)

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
export function startAction(name) {
  if (flying) return;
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
// Brings the skeleton and the clips; the body drawn on it is ./hero.js.
// If the file never arrives the same body stays on charGroup with the
// hand-made swing. Clips: Idle/Walking/Running (locomotion), Punching/
// Kicking (martial arts, J/K/L), Entering Car/Exiting Car/Driving
// (car, F), Sitting/Sitting Idle/Stand Up (bench, E),
// Eating (stall, E), Sleeping (bed, E), Riding (bike, F).
export let bryce = null; // { group, mixer, clips, loco, oneShot, current }
let bryceLoadInFlight = false;
let bryceAttempts = 0;
export function loadBryce() {
  if (bryce || bryceLoadInFlight) return;
  bryceLoadInFlight = true;
  bryceAttempts++;
  loader.load(R2_BASE + '/bryce_animated_xbot_batch_a.glb', (g) => {
    bryceLoadInFlight = false;
    bryceAttempts = 0;
    const group = g.scene;
    group.traverse((o) => { if (o.isMesh) { o.castShadow = !/Eyelash|Sneaker|Hair/.test(o.name); o.material.forceSinglePass = true; } }); // hair, lashes and soles add draws, not outline
    const mixer = new THREE.AnimationMixer(group);
    const clips = {};
    for (const c of g.animations) clips[c.name] = c;
    bryce = { group, mixer, clips, loco: null, oneShot: null, current: null,
      spine: group.getObjectByName('mixamorigSpine'), rideLean: 0,
      spines: [group.getObjectByName('mixamorigSpine'), group.getObjectByName('mixamorigSpine1'), group.getObjectByName('mixamorigSpine2')],
      armL: group.getObjectByName('mixamorigLeftArm'), foreL: group.getObjectByName('mixamorigLeftForeArm'), handL: group.getObjectByName('mixamorigLeftHand'),
      armR: group.getObjectByName('mixamorigRightArm'), foreR: group.getObjectByName('mixamorigRightForeArm'), handR: group.getObjectByName('mixamorigRightHand') };
    scene.add(group);
    charGroup.visible = false; // the stand-in hands over
    playLoco('Idle');
    spawnNpcs(); // before dressBryce: they are clones of the file's own look
    if (hero) dressBryce();
    applyDressUp(); // re-apply any tint picked before Bryce finished loading
    console.log('Bryce loaded, clips:', Object.keys(clips).join(', '));
  }, undefined, (err) => {
    bryceLoadInFlight = false;
    // Not silent (cold-start audit 2026-12-11, case j): the NPCs are
    // SkeletonUtils clones of Bryce, so without this file they cannot
    // spawn at all — the decoupling available is retrying the fetch
    // instead of binding NPCs to the first attempt's luck. A later
    // map reload also re-enters here via onLoaded (attempts reset
    // there), so even a final failure is not permanent for the page.
    console.warn('Bryce GLB failed to load, keeping the stand-in motion:', err);
    if (bryceAttempts < 3) {
      showToast('角色動作載入失敗，正在重試…', 4000);
      setTimeout(loadBryce, 3000);
    } else {
      showToast('角色動作載入失敗，暫用簡化動作，路人暫時不會出現', 6000);
    }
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
export function applyRideLean(dt) {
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
export function applyRideIK() {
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
export function playLoco(name) {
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
export function playOneShot(name, onDone) {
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

// Pet dog lives in ./world.js (split ticket 2).
// Bench / car / stall / bed / motorcycle live in ./vehicles.js
// (split ticket 4).



export function updateWalk(dt) {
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
  setMoving(move.lengthSq() > 0);
  // movement lock: the procedural fallback plants its feet while a move
  // plays, and non-attack one-shots (car enter/exit, sit/stand,
  // sleep transitions) lock movement too — the one-shot's root motion
  // does the moving, not the keys. ATTACK one-shots (Punching/Kicking)
  // do NOT lock movement: Bryce can walk while attacking (走A). v1
  // limitation: the attack clip replaces the walk clip, so he glides
  // (moves without leg animation) for the 1-1.5s of the attack;
  // layered upper/lower-body animation is a future improvement.
  const pose = actionPose(clock.elapsedTime);
  if (pose || (bryce && bryce.oneShot && !isAttackOneShot()) || sitState !== 'stand' || carState !== 'none' || sleepState !== 'awake' || bikeState !== 'none') { move.set(0, 0, 0); setMoving(false); }
  const running = keys['ShiftLeft'] || keys['ShiftRight'] || touchRun;
  const wantFly = keys['Space'] || touchFlyUp;
  const wantDown = keys['ControlLeft'] || keys['ControlRight'] || touchFlyDown;
  // vertical: hold Space to fly up, Ctrl to descend; otherwise hover.
  // No flying while seated or in the car.
  let vy = 0;
  if (wantFly && !inRoom && sitState === 'stand' && carState === 'none' && bikeState === 'none' && sleepState === 'awake') { flying = true; vy = 24; }
  if (wantDown) { vy = -24; }
  rise += (Math.sign(vy) - rise) * Math.min(1, dt * 5);
  if (moving) {
    // analog stick: slight push = slow walk (keyboard input is always
    // magnitude >= 1, so it stays full speed)
    const mag = Math.min(1, move.length());
    move.normalize();
    const speed = (flying ? (running ? 60 : 30) : (running ? 10 : 6)) * mag;
    if (flying) {
      flyVel.lerp(move.clone().multiplyScalar(speed), Math.min(1, dt * 3));
      charPos.addScaledVector(flyVel, dt);
    } else { flyVel.set(0,0,0); charPos.addScaledVector(move, speed * dt); }
    // face the movement direction (smooth turn)
    const targetYaw = Math.atan2(move.x, move.z);
    let d = targetYaw - charYaw;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    setCharYaw(charYaw + d * Math.min(1, dt * 10));
    if (!flying) { swingPhase += dt * Math.min(speed, 12) * 1.2;
      stepTimer -= dt; if (stepTimer <= 0) { sfx('step'); stepTimer = running ? 0.3 : 0.42; } }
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
  // and while sitting, asleep, or getting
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
  // vertical + ground (gy hoisted — the groundHeight calls keep their
  // original order and refY)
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
    const _preHit = charPos.clone();
    if (resolvePlayerAABB(_prevCharPos, charPos, getCamBoxes()) && flying) {
      // slide: remove velocity component into the wall so we glide
      // along it instead of re-colliding every frame (touch jitter)
      const push = charPos.clone().sub(_preHit); push.y = 0;
      if (push.lengthSq() > 1e-8) { push.normalize(); flyVel.addScaledVector(push, -flyVel.dot(push)); }
    }
  }
  charGroup.position.copy(charPos);
  charGroup.rotation.y = charYaw;
  if (blobShadow) {
    const h = Math.max(0, charPos.y - gy); blobShadow.userData.ground = gy;
    blobShadow.visible = !inRoom && sitState === 'stand' && carState === 'none' && bikeState === 'none' && sleepState === 'awake' && h < 12;
    blobShadow.position.set(charPos.x, gy + 0.08, charPos.z);
    const fade = Math.max(0.35, 1 - h / 14);
    blobShadow.scale.setScalar(0.55 * (1 + h * 0.04) * fade + 0.2);
  }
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
  // no clips yet: swing the limbs by hand (strikes override the stride)
  if (!bryce) poseStandIn((moving && !flying) ? Math.sin(swingPhase) * 0.7 : 0, flying, pose);
  updateWalkCamera();
}
