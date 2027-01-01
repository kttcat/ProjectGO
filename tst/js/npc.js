// NPC system peeled out of main.js (split ticket 3/7): spawn/wander,
// dialogue, combat, name-tag de-overlap. Moved verbatim from main.js;
// the only code changes are the export keywords and the injected
// getters below.
//
// Convention (split ticket 2): shared mutable state lives in
// ./state.js; engine-owned consts/functions are injected once via
// initNpc() from main.js, so this module never imports main.js
// (no circular imports). `bryce` and `sleepState` are reassigned
// lets owned by main.js (Bryce loader / bed system), so they arrive
// as getters: getBryce() / getSleepState() read the live value.
import * as THREE from 'three';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { charPos, charYaw, modelCenter } from './state.js';
import { makeBlobShadow } from './grounding.js';

// Injected by main.js (see initNpc call there, before animate()).
let scene, camera, clock, SPAWN_RAW;
let groundHeight, showToast, getBryce, getSleepState;
export function initNpc(deps) {
  ({ scene, camera, clock, SPAWN_RAW,
     groundHeight, showToast, getBryce, getSleepState } = deps);
}

// ---------- NPCs (v1 prototype: 2 waypoint wanderers, Bryce clones) ----------
// No new assets: each NPC is a SkeletonUtils.clone of the loaded Bryce
// (shared geometry/materials/textures — no extra GPU texture memory),
// with its own AnimationMixer playing the same Idle/Walking clip
// objects. NPCs wander the pier plaza around the spawn (radius 20m),
// idle 3-8s at each waypoint, then walk to the next. Spawned once,
// right after Bryce loads; loadBryce retries on failure, and only if
// every attempt fails do no NPCs appear (announced by toast).
// The Walking clip is In Place (no root motion), so the group is moved
// by code and the clip only animates the limbs.
// v1 limits: no collision with the player or with buildings/props,
// no interaction yet (talk/shop comes later), all NPCs look like Bryce.
const NPC_COUNT = 2;
let reach = 1e9;
export function setNpcReach(m) { reach = m; } // metres; beyond it the full model is swapped for a crowd figure (tile-people.js)
const NPC_WANDER_RADIUS = 20; // metres around the spawn, pier plaza
const NPC_WALK_SPEED = 1.4; // m/s, a stroll (the player walks 6 m/s)
const NPC_IDLE_MIN = 3, NPC_IDLE_MAX = 8; // seconds idling per waypoint
const NPC_ARRIVE_DIST = 0.5; // close enough to count as arrived
const NPC_TAG_TEXT = '路人'; // generic label — never a personal name
const NPC_TAG_HEIGHT = 2.2; // sprite floats this high above the feet
const NPC_TAG_SCALE_X = 2, NPC_TAG_SCALE_Y = 0.5;

export let npcs = []; // { group, mixer, action, state, target, idleTimer, yaw }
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
  const clip = getBryce().clips[name];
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
  const clip = getBryce().clips[name];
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

export function spawnNpcs() {
  // called once from loadBryce's success callback — never before Bryce
  // exists, never twice (a second map load reuses the same bryce object,
  // so loadBryce does not run again)
  if (!getBryce() || !getBryce().clips['Idle'] || !getBryce().clips['Walking']) return;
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
    const group = SkeletonUtils.clone(getBryce().group);
    group.rotation.order = 'YXZ'; // knockdown pitch (rotation.x) must tip in the NPC's local frame, not the world frame (see npc-combat)
    group.traverse((o) => { if (o.isMesh) { o.castShadow = !/Eyelash|Sneaker|Hair/.test(o.name); o.material.forceSinglePass = true; } });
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
    const blob = makeBlobShadow(0.5);
    if (blob) { blob.position.y = 0.08; group.add(blob); }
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
  ['天氣不錯，海風很舒服。', '碼頭那邊的船快開了。', '這附近的茶餐廳不錯。',
   '沿海邊走，風景最好。', '慢慢走，不用趕。'],
  ['我剛下班，來海邊走走。', '維港的夜景最漂亮。', '你也是來散步的嗎？',
   '坐在長椅上看海很放鬆。', '這裡晚上燈光很美。']
];
const NPC_TALK_CLIPS = ['TalkAgree', 'TalkAsk', 'TalkNod'];
export function nearestTalkNpc() {
  let best = null;
  for (const npc of npcs) {
    if (npc.state === 'down' || npc.state === 'gettingup') continue;
    const p = npc.group.position;
    const d = Math.hypot(p.x - charPos.x, p.z - charPos.z);
    if (d <= NPC_TALK_RANGE && (!best || d < best.d)) best = { npc, d };
  }
  return best;
}
export function talkToNpc() {
  if (getSleepState() !== 'awake') return; // not while asleep
  const tn = nearestTalkNpc();
  if (!tn) return;
  const npc = tn.npc;
  const idx = npcs.indexOf(npc);
  npc.lineIdx = npc.lineIdx == null ? 0 : (npc.lineIdx + 1) % NPC_LINES[idx % NPC_LINES.length].length; // first talk = line 0
  const line = NPC_LINES[idx % NPC_LINES.length][npc.lineIdx];
  npc.state = 'talk';
  npc.idleTimer = 3;
  npcPlayOneShot(npc, NPC_TALK_CLIPS[npc.lineIdx % NPC_TALK_CLIPS.length], 2);
  showToast('路人：「' + line + '」', 3000);
}

export function updateNpcs(dt) {
  // called every frame from animate(), right after bryce.mixer.update
  if (!npcs.length) return;
  const sx = SPAWN_RAW.x - modelCenter.x;
  const sz = SPAWN_RAW.z - modelCenter.z;
  let full = null, best = reach; // one full model at a time: the nearest within reach
  if (reach < 1e9) for (const npc of npcs) { const d = camera.position.distanceTo(npc.group.position); if (d < best && d > 2.4) { best = d; full = npc; } } // not the one brushing past the lens: its name tag would fill the screen
  for (const npc of npcs) {
    if (reach < 1e9) { // 50k triangles each: past this a crowd figure stands in and the walk pauses
      const far = npc !== full && npc.state !== 'down' && npc.state !== 'gettingup'; npc.group.visible = !far; if (npc.casts !== false) { npc.casts = false; npc.group.traverse((o) => { if (o.isMesh) o.castShadow = false; }); } // the soft patch under the feet is the shadow
      if (far && npc.state !== 'down' && npc.state !== 'gettingup') continue;
    }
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
// clip in the Mixamo clips (see the loadBryce header), so all
// reactions are procedural:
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
//   one-shots (car enter/exit, sit/stand, sleep) still lock
//   it. v1 limitation: the attack clip replaces the walk clip, so
//   Bryce glides (moves without leg animation) for the 1-1.5s of the
//   sped-up attack — layered upper/lower-body animation is future work.
export const ATTACK_CLIPS = new Set(['Punching', 'Kicking', 'CrossPunch', 'ComboPunch']); // attack one-shots: hit check + no movement lock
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

export function isAttackOneShot() {
  // true while an ATTACK one-shot is playing — used by updateWalk's
  // movement lock (attacks don't root the player) and only there.
  // bryce.oneShot is the running AnimationAction; getClip() is the
  // three.js accessor for its clip.
  return !!(getBryce() && getBryce().oneShot && ATTACK_CLIPS.has(getBryce().oneShot.getClip().name));
}

export function checkNpcHits() {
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
    npc.yaw = getBryce().clips['DeathFront'] ? Math.atan2(dx, dz) : Math.atan2(-dx, -dz);
    npc.group.rotation.y = npc.yaw;
    npc.state = 'down';
    npc.kbSpeed = NPC_KNOCKDOWN_KB;
    if (getBryce().clips['DeathFront']) {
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
    npcPlay(npc, getBryce().clips['DefeatIdle'] ? 'DefeatIdle' : 'Idle');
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
      npc.group.rotation.x = -Math.PI / 2 * t; const b=npc.group.getObjectByName('blob-shadow'); if(b) b.visible=t<0.2;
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
    npc.group.rotation.x = -Math.PI / 2 * (1 - t); const b=npc.group.getObjectByName('blob-shadow'); if(b) b.visible=t>0.8;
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
