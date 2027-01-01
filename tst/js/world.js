// World leaf systems peeled out of main.js (split ticket 2/7):
// Star Ferry, pet dog, plaza street lamps, pier deck. Later tickets
// add bench/stall/bed/car/motorcycle/room here.
//
// Convention established by this ticket:
// - Shared mutable state lives in ./state.js (exported `let` + setter;
//   import bindings are read-only, so assignment goes via the setter).
// - Engine-owned consts/functions a system needs are injected once via
//   initWorld() from main.js, so this module never imports main.js
//   (no circular imports). Systems own their objects and export them
//   (lampLights/lampHeads/pierDeck below) for main.js to read.
import * as THREE from 'three';
import {
  model, modelSize, modelCenter, charPos, charYaw, moving,
  carState, bikeState, lightingAuto, sunTimes, raycastTargets,
} from './state.js';
import { Baker, BAKER_ENABLED } from './baker.js';
import { disposeGroup } from './dispose.js';
import { makeBlobShadow } from './grounding.js';

// Injected by main.js (see initWorld call there, before animate()).
let scene, clock, SPAWN_RAW, lampHeadDimMat;
let groundHeight, relight, applySolarLighting;
export function initWorld(deps) {
  ({ scene, clock, SPAWN_RAW, lampHeadDimMat,
     groundHeight, relight, applySolarLighting } = deps);
}

// Plaza lamp lights/heads: created by createLamps() below, read by
// applyLighting() in main.js (night preset switches them on).
export let lampLights = [];
export let lampHeads = [];

// ---------- Star Ferry (procedural, sails TST <-> Central) ----------
// The classic green-hulled double-decker, built from primitives. It
// runs the real Star Ferry route: TST pier (by the spawn) straight
// south across the harbour to the Central waterfront (just north of
// the procedural skyline strip), dwells 5s, turns, and comes back.
// Speed is ~15 m/s — a real crossing takes ~8 min, too slow to watch.
// Berth offsets are tuned for the 2-tile TST map (sz = 1200).
let ferry = null;
let ferryY = 0, ferrySouth = 0; // ten tiles: harbour at the surveyed level, berth clear of the promenade
export function setFerryWater(y, south) {
  ferryY = y - 1.5; ferrySouth = south;
  if (ferry) { ferry.zTST += south; ferry.zCEN += south; }
}

export function createFerry() {
  if (ferry) { scene.remove(ferry.group); disposeGroup(ferry.group); }
  if (ferry && ferry.wake) { scene.remove(ferry.wake); disposeGroup(ferry.wake); }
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
  if (rigid) { rigid(g, [], { roughness: 0.55, metalness: 0.05 }); g.traverse((o) => { o.castShadow = false; }); } // out on the water: nothing near it to shade
  ferry = {
    group: g, wake, wakeMat, x: 270, zTST: sz / 2 - 280, zCEN: sz / 2 + 660,
    s: 0, dir: 1, dwell: 3, yaw: 0
  };
  g.position.set(270, 1.35, ferry.zTST);
  scene.add(g);
}

export function updateFerry(dt, t) {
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
  f.group.position.set(f.x, 1.35 + ferryY + Math.sin(t * 0.7) * 0.1, z);
  f.group.rotation.y = f.yaw;
  f.group.rotation.z = Math.sin(t * 0.5) * 0.01;
  f.group.rotation.x = Math.sin(t * 0.6 + 1) * 0.008;
  // wake trails 40m behind the stern, flat on the water; fades with speed
  const fwdX = Math.sin(f.yaw), fwdZ = Math.cos(f.yaw);
  f.wake.position.set(f.x - fwdX * 40, 1.56 + ferryY, z - fwdZ * 40);
  f.wake.rotation.y = f.yaw;
  const wakeTarget = 0.5 * (speed / 15);
  f.wakeMat.opacity += (wakeTarget - f.wakeMat.opacity) * Math.min(1, dt * 2);
  f.wake.visible = f.wakeMat.opacity > 0.01;
}

// ---------- pet dog (v1: procedural geometric dog, follows the player) ----------
// No external model: the dog is built from primitives (body, head, snout,
// floppy ears, 4 legs, tail), ~0.6m long, brown/tan. A real model can swap
// in later by replacing createPet()'s geometry — the follow logic only
// touches pet.group / pet.legs / pet.ears / pet.tail.
// Follow: target = 1.5m behind the player + 0.5m to the player's right.
// The dog runs slightly faster than the player when far behind, stops
// within 1m, and snaps back if separated by >30m (teleport / reset /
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

let petLook = null, rigid = null;
export function setRigidMerge(fn) { rigid = fn; } // fn(group): many small meshes -> one
export function mergeBoxProps() { // anything still built as a handful of plain boxes
  if (rigid) for (const g of scene.children.filter((o) => o.isGroup && o.children.length > 5 && o.children.every((c) => c.isMesh && c.geometry.type === 'BoxGeometry' && !c.children.length))) rigid(g, [], { roughness: 0.72, metalness: 0.15 });
}
export function setPetLook(fn) { petLook = fn; }
export function createPet() {
  if (pet) { scene.remove(pet.group); disposeGroup(pet.group); pet = null; }
  if (!model) return;
  // spawn beside the player (offset so it is not on top of the spawn)
  const sx = SPAWN_RAW.x - modelCenter.x;
  const sz = SPAWN_RAW.z - modelCenter.z;
  const px = sx + 1.5, pz = sz + 1.2;
  const g = new THREE.Group();
  const blob = makeBlobShadow(0.4); if (blob) { blob.position.y = 0.08; g.add(blob); }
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
  let ears = {};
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
  let legs = {};
  for (const [key, lx, lz] of [['fl', -0.08, 0.17], ['fr', 0.08, 0.17], ['rl', -0.08, -0.17], ['rr', 0.08, -0.17]]) {
    const pivot = new THREE.Group();
    pivot.position.set(lx, 0.24, lz);
    mesh(new THREE.BoxGeometry(0.07, 0.24, 0.07), tan, 0, -0.12, 0, pivot);
    g.add(pivot);
    legs[key] = pivot;
  }
  // tail: pivot at the rear, raised ~30 deg (rotation.x), wags via rotation.y
  let tail = new THREE.Group();
  tail.position.set(0, 0.42, -0.26);
  tail.rotation.x = -0.5;
  mesh(new THREE.BoxGeometry(0.05, 0.05, 0.3), brown, 0, 0.06, -0.15, tail);
  g.add(tail);
  if (petLook) { // ten-tile city: same joints, modelled body
    for (const o of [...g.children]) if (o.isMesh ? o !== blob : true) { g.remove(o); disposeGroup(o); }
    ({ legs, ears, tail } = petLook(g));
  }
  g.position.set(px, groundHeight(px, pz, 50), pz);
  g.rotation.y = 0; // face the harbour (+Z), like the player
  scene.add(g);
  pet = { group: g, yaw: 0, legs, ears, tail, phase: 0, moving: false };
  _petPrevPlayer.copy(charPos);
  _petPlayerSpeed = 0;
}

export function updatePet(dt) {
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

  // snap back if separated (reset / teleport / dismount far away);
  // horizontal distance only — the room sits at y=300 above the spawn
  // and the dog should wait underneath, not chase the altitude
  const dxp = charPos.x - p.x, dzp = charPos.z - p.z;
  if (Math.hypot(dxp, dzp) > PET_SNAP_DIST) {
    p.set(tx, groundHeight(tx, tz, 50), tz);
    pet.yaw = charYaw;
    pet.group.rotation.y = charYaw;
  }

  // stay put while the player drives or rides — the dog catches up
  // once the player is back on foot. (Flying on foot with Space held
  // is fine: charPos stays on the ground plane and the dog just
  // follows the XZ position below.)
  const parked = carState !== 'none' || bikeState !== 'none';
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

// ---------- plaza street lamps (night light sources) ----------
// 4 lit lamps around the spawn plaza + 2 glow-only heads toward the
// pier. Poles are always visible; the PointLights + glowing heads
// switch on with the night preset in applyLighting(). Only 4 real
// lights (distance-limited) to keep mobile fill cost down.
// (uyu 2026-11-23: night mode is fully black — add light sources)
let lampGroup = null;
export function createLamps() {
  if (lampGroup) {
    scene.remove(lampGroup);
    // lampHeadDimMat is engine-owned (injected, night preset swaps
    // head materials) -- keep it; everything else is local.
    disposeGroup(lampGroup, { keepMaterials: new Set([lampHeadDimMat]) });
    lampGroup = null;
  }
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
  // Baker: the six static poles merge into per-60m-cell vertex-colour
  // batches (groundAO at the base). Heads stay separate meshes: their
  // material swaps with the night preset. ?nobaker=1 = old meshes.
  const baker = BAKER_ENABLED ? new Baker() : null;
  const heads = rigid ? new THREE.InstancedMesh(headGeo, lampHeadDimMat, spots.length) : null; // one draw for all globes
  if (heads) { heads.count = 0; heads.frustumCulled = false; g.add(heads); lampHeads.push(heads); }
  for (const [dx, dz, lit] of spots) {
    const x = sx + dx, z = sz + dz;
    const y = groundHeight(x, z, 50);
    if (baker) {
      baker.add(poleGeo, new THREE.Matrix4().makeTranslation(x, y + 2.1, z),
        0x2a2f36, { groundY: y });
    } else {
      const pole = new THREE.Mesh(poleGeo, poleMat);
      pole.position.set(x, y + 2.1, z);
      pole.castShadow = true;
      g.add(pole);
    }
    if (heads) heads.setMatrixAt(heads.count++, new THREE.Matrix4().makeTranslation(x, y + 4.35, z));
    else {
      const head = new THREE.Mesh(headGeo, lampHeadDimMat);
      head.position.set(x, y + 4.35, z);
      g.add(head);
      lampHeads.push(head);
    }
    if (lit) {
      const pt = new THREE.PointLight(0xffc98a, 0, 22, 1.8);
      pt.position.set(x, y + 4.2, z);
      g.add(pt);
      lampLights.push(pt);
    }
  }
  if (baker) g.add(baker.build({ solid: { roughness: 0.5, metalness: 0.6 } }));
  scene.add(g);
  lampGroup = g;
  // lamps must match the current light state right away (the solar
  // fetch may already have applied night before the map finished)
  if (lightingAuto && sunTimes) applySolarLighting();
  else relight(); // whatever is set now: day, night or the ?dawn= lock between them
}

// ---------- pier causeway deck (centreline same-source + causal wetness) ----------
// The government pier model covers the shore end and the tip only; the
// middle (raw z 520..560, centreline raw x 270) has no deck, so walking
// south drops you into the sea. Floor-041 causeway trial: ONE centreline
// function drives both the visible deck geometry and the walkable surface
// (the mesh itself is the ground-raycast target, so visual and collision
// height cannot drift apart), and ONE wetness causal field drives colour,
// roughness and normal together (never independent per-channel noise).
//
// Causal graph: stable coords (t along centreline, u across) ->
// structure field (deckTop crown, distance to water edge) ->
// identity weights (centre walkway / wet edge band) ->
// causal modifier wetness(t,u) -> distance-filtered micro structure ->
// PBR channels (colour darkens, roughness drops, normal smooths) ->
// lighting (existing sun/shadow; no post pass added).
// Spec, fixed: tile 2m along t, deck width 11m, length 44m (2m overlap
// each end, top 2cm below tip deck 5.78m raw at the ends, +0.12m sine
// crown mid-span), roughness dry 0.92 / wet 0.38, micro-normal strength
// 0.35 dry -> 0.08 wet, wetness = edge band (|u|>3.4m ramp) x slow
// along-t variation, distance filter: micro detail fades in the texture
// itself (2m tile, anisotropy 4) so sub-pixel normal cannot sparkle.
// Debug: ?causewayDebug=1 renders wetness as colour (red=wet).
export const CAUSEWAY = { rawX: 270, z0: 518, z1: 562, width: 11, topRaw: 5.76, crown: 0.12 };
export function causewayTopRaw(zRaw) {
  const t = THREE.MathUtils.clamp((zRaw - CAUSEWAY.z0) / (CAUSEWAY.z1 - CAUSEWAY.z0), 0, 1);
  return CAUSEWAY.topRaw + CAUSEWAY.crown * Math.sin(t * Math.PI);
}
export function causewayWetness(t, u) { // t 0..1 along, u -1..1 across
  const edge = THREE.MathUtils.smoothstep(Math.abs(u), 0.62, 1.0);
  const along = 0.9; // constant along t: maps tile every 2m, any along-t variation would stripe
  return THREE.MathUtils.clamp(edge * along, 0, 1);
}
function makeCausewayMaps(debug) {
  const W = 256, H = 256; // u across x t tile (2m)
  const mk = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; return [c, c.getContext('2d')]; };
  const [cc, cx] = mk(), [rc, rx] = mk(), [nc, nx] = mk();
  const cImg = cx.createImageData(W, H), rImg = rx.createImageData(W, H), nImg = nx.createImageData(W, H);
  // deterministic micro noise, shared by all channels (one field)
  const noise = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const u = x / (W - 1) * 2 - 1, t = y / (H - 1);
    const wet = causewayWetness(t, u);
    const micro = (noise(x >> 2, y >> 2) - 0.5) * (1 - wet * 0.8); // wet smooths micro
    const i = (y * W + x) * 4;
    if (debug) { cImg.data[i] = 255 * wet; cImg.data[i+1] = 60; cImg.data[i+2] = 255 * (1 - wet); }
    else { const base = 154 - wet * 52 + micro * 18; cImg.data[i] = base; cImg.data[i+1] = base + 2; cImg.data[i+2] = base + 4; }
    cImg.data[i+3] = 255;
    const rough = (0.92 - wet * 0.54) * 255; // 0.92 dry -> 0.38 wet, same field
    rImg.data[i] = rImg.data[i+1] = rImg.data[i+2] = rough; rImg.data[i+3] = 255;
    const ns = 0.35 - wet * 0.27; // micro-normal 0.35 dry -> 0.08 wet
    nImg.data[i] = 128 + micro * ns * 255;
    nImg.data[i+1] = 128 + (noise((x >> 2) + 9, y >> 2) - 0.5) * ns * 255;
    nImg.data[i+2] = 255; nImg.data[i+3] = 255;
  }
  cx.putImageData(cImg, 0, 0); rx.putImageData(rImg, 0, 0); nx.putImageData(nImg, 0, 0);
  const tex = (c, srgb) => { const t = new THREE.CanvasTexture(c);
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return t; };
  return { map: tex(cc, true), roughnessMap: tex(rc), normalMap: tex(nc) };
}
export let pierDeck = null; // { mesh, entry }
export function createPierDeck() {
  if (pierDeck) {
    scene.remove(pierDeck.mesh);
    disposeGroup(pierDeck.mesh);
    const i = raycastTargets.indexOf(pierDeck.entry);
    if (i >= 0) raycastTargets.splice(i, 1);
    pierDeck = null;
  }
  if (!model) return;
  const debug = new URLSearchParams(location.search).get('causewayDebug') === '1';
  const SEG_T = 22, SEG_U = 10, hw = CAUSEWAY.width / 2;
  const pos = [], uv = [], idx = [];
  for (let j = 0; j <= SEG_T; j++) {
    const zRaw = CAUSEWAY.z0 + (CAUSEWAY.z1 - CAUSEWAY.z0) * j / SEG_T;
    const topY = causewayTopRaw(zRaw) + model.position.y;
    for (let i = 0; i <= SEG_U; i++) {
      const u = i / SEG_U * 2 - 1;
      pos.push(CAUSEWAY.rawX + u * hw - modelCenter.x, topY, zRaw - modelCenter.z);
      uv.push(i / SEG_U, (zRaw - CAUSEWAY.z0) / 2); // 2m tile along t
    }
  }
  for (let j = 0; j < SEG_T; j++) for (let i = 0; i < SEG_U; i++) {
    const a = j * (SEG_U + 1) + i, b = a + SEG_U + 1;
    idx.push(a, b, a + 1, a + 1, b, b + 1);
  }
  // side skirts (same centreline, 0.5m down) so the edge reads solid
  const skirtStart = pos.length / 3;
  for (const side of [-1, 1]) for (let j = 0; j <= SEG_T; j++) {
    const zRaw = CAUSEWAY.z0 + (CAUSEWAY.z1 - CAUSEWAY.z0) * j / SEG_T;
    const topY = causewayTopRaw(zRaw) + model.position.y;
    const x = CAUSEWAY.rawX + side * hw - modelCenter.x, z = zRaw - modelCenter.z;
    pos.push(x, topY, z, x, topY - 0.5, z);
    uv.push(side < 0 ? 0 : 1, (zRaw - CAUSEWAY.z0) / 2, side < 0 ? 0 : 1, (zRaw - CAUSEWAY.z0) / 2);
  }
  for (let s = 0; s < 2; s++) for (let j = 0; j < SEG_T; j++) {
    const a = skirtStart + s * (SEG_T + 1) * 2 + j * 2;
    if (s === 0) idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    else idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx); geo.computeVertexNormals();
  const maps = makeCausewayMaps(debug);
  const deck = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
    ...maps, roughness: 1, normalScale: new THREE.Vector2(1, 1),
  }));
  deck.name = 'pier-causeway';
  deck.castShadow = true; deck.receiveShadow = true;
  scene.add(deck); deck.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(deck);
  const entry = { mesh: deck, minX: box.min.x, maxX: box.max.x, minZ: box.min.z, maxZ: box.max.z };
  raycastTargets.push(entry);
  pierDeck = { mesh: deck, entry };
}
