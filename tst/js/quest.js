// Quest loop, first circle (2026-12-14, draft v1 + Muse review):
// one current objective at a time, the prompt bar is the quest UI,
// data-driven chain, versioned save. No imports: every dependency
// (storage, position, target resolvers, toast, sfx) is injected via
// initQuest() from ui.js, so there are no circular imports and the
// logic is unit-testable headless.
//
// Steps: pier deck -> waterfront event -> Canton Road -> bench ->
// done toast. Arrival is generous and movement-mode agnostic
// (walk/fly/drive); the bench step completes on proximity, sitting
// is not forced (Muse review 1). Radius is per-step data (review
// 2). A version-mismatched save keeps its done list (review 3);
// legacy first-goal / waterfront-event saves migrate silently.
// Health data never enters completion判定 (review 4).
//
// Skippable guidance (uyu 2026-12-22: 新手教學必須是可選項目、
// 可以跳過): the prompt bar carries a 跳過 button while a quest
// hint shows. Skipping stores `skipped: true`, ends the chain
// without faking completion (done keeps only steps actually
// walked, no 第一圈完成 toast), and the hint never returns.
// The waterfront event card and check-ins are free-explore
// content and stay available after a skip.

export const QUEST_KEY = 'projectgo_quest';
const QUEST_VERSION = 1;
const LEGACY_GOAL_KEY = 'projectgo_first_goal_done';
const LEGACY_EVENT_KEY = 'projectgo_waterfront_event';

// target: key into deps.targets, a resolver returning {x, z} or a
// box {minX, maxX, minZ, maxZ} (pier deck), or null when the world
// object does not exist yet. radius: arrival radius in metres
// (ignored for box targets, which use the box + margin).
export let QUEST_CHAIN = [
  { id: 'pier',   target: 'pier',   radius: 0,  prompt: '往海邊走' },
  { id: 'event',  target: 'event',  radius: 16, prompt: '去海濱看看訊號' },
  { id: 'canton', target: 'canton', radius: 40, prompt: '回廣東道看看' },
  { id: 'bench',  target: 'bench',  radius: 6,  prompt: '找張長椅坐下' },
];

let deps = null;
let step = 'pier'; // current step id, or 'done'
let done = [];
let skipped = false; // guidance skipped: chain ended, not completed

function save() {
  deps.lsSet(QUEST_KEY, JSON.stringify({ v: QUEST_VERSION, step, done, checkins, skipped }));
}

function firstOpenStep() {
  for (const s of QUEST_CHAIN) if (!done.includes(s.id)) return s.id;
  return 'done';
}

function load() {
  let raw = null;
  try { raw = JSON.parse(deps.lsGet(QUEST_KEY) || 'null'); } catch (e) { raw = null; }
  if (raw && Array.isArray(raw.done)) {
    // Keep done across versions (review 3): a finished circle never
    // re-runs because the save format moved. Unknown ids are dropped.
    done = raw.done.filter((id) => QUEST_CHAIN.some((s) => s.id === id));
    // checkins is an additive field (second circle): old saves
    // without it load as empty, unknown ids dropped, version kept.
    checkins = Array.isArray(raw.checkins)
      ? raw.checkins.filter((id) => CHECKIN_POIS.some((p) => p.id === id)) : [];
    // skipped is additive like checkins: old saves without it load
    // as not skipped. A skipped chain stays ended on every load.
    skipped = raw.skipped === true;
    step = skipped ? 'done'
      : (raw.v === QUEST_VERSION && QUEST_CHAIN.some((s) => s.id === raw.step) && !done.includes(raw.step))
        ? raw.step : firstOpenStep();
    return;
  }
  // Legacy migration, silent (no toast): players who already walked
  // to the sea / finished the event start where they left off.
  done = [];
  checkins = [];
  skipped = false;
  if (deps.lsGet(LEGACY_GOAL_KEY) === '1') done.push('pier');
  const ev = deps.lsGet(LEGACY_EVENT_KEY);
  if (ev === 'reported' || ev === 'investigated') {
    if (!done.includes('pier')) done.push('pier');
    done.push('event');
  }
  step = firstOpenStep();
  save();
}

export function initQuest(d) {
  deps = d;
  load();
  // ?event=0 rollback: the event step can never complete, skip it.
  // A guidance-skipped save must not gain a faked event completion.
  if (!skipped && !deps.eventEnabled && step === 'event') {
    if (!done.includes('event')) done.push('event');
    step = firstOpenStep();
    save();
  }
}

export function questStep() { return step; }
export function questDone() { return step === 'done'; }
export function questSkipped() { return skipped; }

// Skip the guidance chain (prompt-bar 跳過 button). Ends the
// chain honestly: done keeps only steps actually walked, the
// completion toast/funnel never fire, and the hint never shows
// again. Event card + check-ins are untouched free exploration.
export function questSkip() {
  if (step === 'done') return false;
  skipped = true;
  step = 'done';
  save();
  deps.showToast('已跳過引導，自由探索。', 3500);
  return true;
}

function currentDef() { return QUEST_CHAIN.find((s) => s.id === step) || null; }

// Advance past a step (arrival, or the event card completing).
// Legacy keys are kept in sync so older builds / rollbacks agree.
export function questAdvance(id) {
  if (step !== id) return false;
  if (!done.includes(id)) done.push(id);
  if (deps.onAdvance) deps.onAdvance(id); // funnel hook (ui.js -> diag.js)
  if (id === 'pier') deps.lsSet(LEGACY_GOAL_KEY, '1');
  step = firstOpenStep();
  save();
  if (step === 'done') {
    deps.sfx('goal');
    deps.showToast('尖沙咀第一圈完成，自由探索吧。', 4500);
  } else {
    deps.sfx('goal');
  }
  return true;
}

// Per-frame arrival check, called from updatePromptBar. The event
// step has no arrival判定: it completes via questAdvance('event')
// from the event card, so dismissing the card leaves the step open
// and walking back re-offers it.
export function updateQuest() {
  const def = currentDef();
  if (!def || def.id === 'event') return;
  const t = deps.targets[def.target]();
  if (!t) return;
  const p = deps.getPos();
  if (t.minX !== undefined) { // box target (pier deck, +2m margin)
    if (p.x >= t.minX - 2 && p.x <= t.maxX + 2 && p.z >= t.minZ - 2 && p.z <= t.maxZ + 2) {
      questAdvance(def.id);
    }
    return;
  }
  if (Math.hypot(p.x - t.x, p.z - t.z) <= def.radius) questAdvance(def.id);
}

// Prompt-bar text for the current step, via ui.js's objectiveHint
// (arrow + distance). '' when the circle is done.
export function questHint(objectiveHint) {
  const def = currentDef();
  if (!def) return '';
  const t = deps.targets[def.target]();
  if (!t) return def.prompt;
  const tx = t.minX !== undefined ? (t.minX + t.maxX) / 2 : t.x;
  const tz = t.minX !== undefined ? (t.minZ + t.maxZ) / 2 : t.z;
  return objectiveHint(def.prompt, tx, tz);
}

// ---------- second circle: check-in exploration ----------
// Five-rule review (Muse, 2026-12-14): emotional anchor is
// 「認得這座城」 belonging, not collection progress; hidden tax is
// detour friction, so every POI sits on/near the first-circle
// route and check-in is proximity-automatic (no new input);
// hypothesis: check-ins give exploration a memory point,
// falsified/confirmed by funnel checkin completion rate;
// subtraction: removing check-ins keeps exploration but loses the
// memory point, so keep the minimal version only.
//
// POI raw-frame coords (scene = raw - modelCenter) reuse verified
// anchors only: props.js sign positions + the canton quest target.
// 1881 / Kowloon Park / Avenue of Stars have no verified anchor in
// code or road data, so they are swapped for on-route verified
// sign points (Salisbury Rd / Haiphong Rd / TST Station) rather
// than inventing coordinates.
export let CHECKIN_POIS = [
  { id: 'ferry',     name: '海濱觀景點', raw: [256, 502],  radius: 25 },
  { id: 'salisbury', name: '梳士巴利道',   raw: [220, 426],  radius: 25 },
  { id: 'canton',    name: '廣東道',       raw: [-266, 465], radius: 40 },
  { id: 'haiphong',  name: '海防道',       raw: [160, 162],  radius: 25 },
  { id: 'tst-station', name: '尖沙咀站',   raw: [14, 426],   radius: 25 },
  { id: 'ets-station', name: '尖東站',     raw: [300, 426],  radius: 25 },
];

let checkins = [];

export function checkinState() {
  return CHECKIN_POIS.map((p) => ({ ...p, done: checkins.includes(p.id) }));
}
export function checkinCount() { return checkins.length; }

// Per-frame proximity check, called next to updateQuest. deps
// needs rawToScene(raw) -> {x,z}; onCheckin(id, allDone) is the
// funnel/menu hook. One toast per new POI; completing all six
// gets the closing toast instead.
export function updateCheckins() {
  if (!deps || !deps.rawToScene) return;
  const p = deps.getPos();
  for (const poi of CHECKIN_POIS) {
    if (checkins.includes(poi.id)) continue;
    const t = deps.rawToScene(poi.raw);
    if (Math.hypot(p.x - t.x, p.z - t.z) > poi.radius) continue;
    checkins.push(poi.id);
    save();
    const all = checkins.length === CHECKIN_POIS.length;
    if (deps.onCheckin) deps.onCheckin(poi.id, all);
    deps.sfx('goal');
    deps.showToast(all
      ? '探索完成：六個地方都認得了，這座城是你的了。'
      : `打卡「${poi.name}」 ${checkins.length}/${CHECKIN_POIS.length}`, 3500);
  }
}

// Ticket C: quest.yaml (own schemaVersion) replaces the built-in
// chain; same ids/prompts/radii, behaviour unchanged. Failure
// keeps built-ins (caller passes null).
export function applyQuestData(q) {
  if (!q || !Array.isArray(q.quests) || !q.quests.length) return false;
  QUEST_CHAIN = q.quests.map((s) => ({
    id: s.id, target: s.id, radius: s.radiusM ?? 0,
    prompt: (s.prompt && s.prompt['zh-Hant']) || s.id,
  }));
  return true;
}

// Ticket B: manifest pois replace check-ins; legacy inline
// manifest quests still honoured for old packs.
// (same ids, prompts, radii — behaviour unchanged). Quest target
// keys stay the step ids ui.js resolves; targetPoi is declaration.
export function applyManifestQuest(m) {
  if (!m) return;
  if (Array.isArray(m.quests) && m.quests.length) {
    QUEST_CHAIN = m.quests.map((q) => ({
      id: q.id, target: q.id, radius: q.radiusM ?? 0,
      prompt: (q.prompt && q.prompt['zh-Hant']) || q.id,
    }));
  }
  if (Array.isArray(m.pois) && m.pois.length) {
    CHECKIN_POIS = m.pois.map((p) => ({
      id: p.id, name: (p.name && p.name['zh-Hant']) || p.id,
      raw: p.raw, radius: p.radiusM ?? 25,
    }));
  }
}
