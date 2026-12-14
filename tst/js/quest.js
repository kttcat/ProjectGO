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

export const QUEST_KEY = 'projectgo_quest';
const QUEST_VERSION = 1;
const LEGACY_GOAL_KEY = 'projectgo_first_goal_done';
const LEGACY_EVENT_KEY = 'projectgo_waterfront_event';

// target: key into deps.targets, a resolver returning {x, z} or a
// box {minX, maxX, minZ, maxZ} (pier deck), or null when the world
// object does not exist yet. radius: arrival radius in metres
// (ignored for box targets, which use the box + margin).
export const QUEST_CHAIN = [
  { id: 'pier',   target: 'pier',   radius: 0,  prompt: '往海邊走' },
  { id: 'event',  target: 'event',  radius: 16, prompt: '去海濱看看訊號' },
  { id: 'canton', target: 'canton', radius: 40, prompt: '回廣東道看看' },
  { id: 'bench',  target: 'bench',  radius: 6,  prompt: '找張長椅坐下' },
];

let deps = null;
let step = 'pier'; // current step id, or 'done'
let done = [];

function save() {
  deps.lsSet(QUEST_KEY, JSON.stringify({ v: QUEST_VERSION, step, done }));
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
    step = (raw.v === QUEST_VERSION && QUEST_CHAIN.some((s) => s.id === raw.step) && !done.includes(raw.step))
      ? raw.step : firstOpenStep();
    return;
  }
  // Legacy migration, silent (no toast): players who already walked
  // to the sea / finished the event start where they left off.
  done = [];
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
  if (!deps.eventEnabled && step === 'event') {
    if (!done.includes('event')) done.push('event');
    step = firstOpenStep();
    save();
  }
}

export function questStep() { return step; }
export function questDone() { return step === 'done'; }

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
