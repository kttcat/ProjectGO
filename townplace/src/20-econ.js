import { clamp } from './00-util.js';
import { funnelMark } from './66-funnel.js';
import { healthFoodUseBonus } from './25-health.js';
import { shrineBoundaryPass } from './15-region.js';
// 20-econ: resources, CityRT touchpoints, win/starving (pure logic).
// No-lose ticket (uyu): food zero no longer ends the main-island game;
// villagers work at half efficiency until food recovers (starving).
// Clocks stay separate: dispatch 0.5s (30-ai), build pass 5s, demand 30s, milestone 180s.
export const BUILD_PERIOD = 5;
export const DEMAND_PERIOD = 30;
export const MILESTONE_PERIOD = 180;
// P1 blind-test fix: first visible event guaranteed at 50s sim time
// (content events otherwise only roll on the 180s boundary, so a new
// player saw nothing for two minutes). Festival via the existing
// applyContentEvent/banner path; RNG streams untouched.
export const FIRST_EVENT_AT = 50;
export const GROWTH_PERIOD = MILESTONE_PERIOD; // ticket 4: village-scale cycle
export const MONUMENT_GOAL = 100;
export const D_MAX = 65;
export const FOOD_PER_VILLAGER_PER_SEC = 0.1938;
export const STAGE_THETA = [1, 3]; // cap needed for stage 0->1 and 1->2
export const STAGE_BOUNDARY = 50; // monument progress where stage 1->2 gate applies

// Ticket B (chain): seasons on the 180s boundary + one weather roll per
// boundary. Multipliers stack multiplicatively, clamped to [0.5, 1.5].
// Playtest placeholders; winter food tuned by the seed-run criterion.
export const SEASONS = [
  { name: 'spring', food: 1.0, wood: 1.0, build: 1.0 },
  { name: 'summer', food: 1.0, wood: 1.0, build: 1.0 },
  { name: 'autumn', food: 1.0, wood: 1.1, build: 1.0 },
  { name: 'winter', food: 0.6, wood: 1.0, build: 1.0 },
];
export const WEATHERS = [
  { name: 'clear', food: 1.0, wood: 1.0, build: 1.0 },
  { name: 'rain', food: 1.2, wood: 1.0, build: 0.8 },
  { name: 'wind', food: 1.0, wood: 0.8, build: 1.0 },
];
export function chainMultipliers(econ) {
  const m = rawChainMultipliers(econ);
  // Shrine purification: negative season/weather multipliers are pulled
  // halfway back to 1 (winter food 0.6 -> 0.8). Positive multipliers
  // are untouched; the RNG streams are untouched. On the shrine island
  // the purification rite (riteActive) does the same for its own region.
  if (facilities(econ).shrine || econ.riteActive) {
    for (const k of ['food', 'wood', 'build']) if (m[k] < 1) m[k] = 1 - (1 - m[k]) * 0.5;
  }
  return m;
}
// Raw season/weather multipliers before shrine purification (HUD note).
export function rawChainMultipliers(econ) {
  const s = SEASONS[econ.season];
  const w = WEATHERS[econ.weather];
  const m = (k) => clamp(s[k] * w[k], 0.5, 1.5);
  return { food: m('food'), wood: m('wood'), build: m('build') };
}
// One HUD line naming what the shrine purified, or '' when nothing.
export function purifyNote(econ) {
  if (!facilities(econ).shrine) return '';
  const raw = rawChainMultipliers(econ);
  const cur = chainMultipliers(econ);
  const parts = [];
  for (const [k, label] of [['food', '食物'], ['wood', '木材'], ['build', '建造']]) {
    if (raw[k] < 1) parts.push(`${label} ${raw[k].toFixed(1)}→${cur[k].toFixed(1)}`);
  }
  return parts.length ? '神社淨化：' + parts.join('、') : '';
}
// Content buildings (batch 2): market at stage 1, well at stage 2, shed
// with the warehouse milestone. Purely derived from existing state.
export function contentBuildings(econ) {
  const built = econ.built || {};
  return {
    market: econ.growthStage >= 1 || !!built.market,
    well: econ.growthStage >= 2 || !!built.well,
    shed: !!econ.warehouse || !!built.shed,
  };
}

// Player build orders: spend wood to raise a content building early.
// One order at a time; build passes advance it. Default: no orders,
// so headless balance (no player) is unchanged.
export const BUILD_COSTS = { market: 15, well: 20, shed: 10, woodshop: 12, metal: 18, water: 16, fire: 10, earth: 20, shrine: 16, farm: 12, house: 10, bridge: 18 };
// Bridge (uyu 2026-12-18): extra build, not a road-level gift. New game
// has no bridge; building it expands the village across the river
// (far-bank forest unlocks, totalPlots +6 like other expansions, no
// second expansion fee). Legacy saves that already reached road Lv2
// keep their bridge. Unbuilt: far-bank trees stay locked and villagers
// wade the river band slowly (30-ai), so nothing deadlocks.
export function hasBridge(econ) { return !!((econ.built && econ.built.bridge) || (econ.roadLevel || 0) >= 2); }
export const MAX_HOUSES = 6;
export const MAX_FARMS = 3;
// Five-element village facilities (skill tree): woodshop is the root;
// metal/water/fire need it; earth (civil works) needs metal + water and
// unlocks road upgrades. Player-built only; headless balance unchanged.
export const FACILITY_PREREQS = { woodshop: [], metal: ['woodshop'], water: ['woodshop'], fire: ['woodshop'], earth: ['metal', 'water'], shrine: ['fire'] };
export function facilities(econ) {
  const b = econ.built || {};
  return { metal: !!b.metal, woodshop: !!b.woodshop, water: !!b.water, fire: !!b.fire, earth: !!b.earth, shrine: !!b.shrine };
}
export const ROAD_COSTS = [20, 30];
export function upgradeRoad(econ) {
  if (econ.outcome) return false;
  if (!facilities(econ).earth) return false;
  const level = econ.roadLevel || 0;
  if (level >= ROAD_COSTS.length || econ.wood < ROAD_COSTS[level]) return false;
  econ.wood -= ROAD_COSTS[level];
  econ.roadLevel = level + 1;
  econ.roadCapacity = (econ.baseRoadCapacity ?? econ.roadCapacity) + econ.roadLevel;
  return true;
}
export const BUILD_WORK = 30;
export function buildCost(econ, type) {
  // Village trust (from met needs) discounts player build orders.
  return Math.max(5, BUILD_COSTS[type] - Math.min(5, econ.trust || 0));
}
export const COMMISSION_COST = 15;
// Workshop route already paid for the woodshop, so its commission is cheaper.
export function commissionCost(type) { return type === 'workshop' ? 5 : COMMISSION_COST; }
export function commissionReady(econ, type) {
  if (econ.commission) return '已選路線';
  if (type === 'harbor' && !contentBuildings(econ).market) return '市集未開放';
  if (type === 'workshop' && !(econ.built && econ.built.woodshop)) return '木工坊未完工';
  if (econ.wood < commissionCost(type)) return '木材不足';
  return '';
}
export function acceptCommission(econ, type) {
  if (econ.outcome) return false;
  if (commissionReady(econ, type)) return false;
  econ.wood -= commissionCost(type);
  econ.commission = type;
  econ.trust = (econ.trust || 0) + 1;
  if (type === 'harbor') econ.food = Math.min(econ.foodCap, econ.food + 18);
  if (type === 'workshop') econ.prefabCharges = 2;
  return true;
}

export function orderBuild(econ, type) {
  if (econ.outcome) return false;
  if (!BUILD_COSTS[type] || econ.buildOrder) return false;
  if (type === 'farm') {
    if ((econ.farms || 0) >= MAX_FARMS) return false;
  } else if (type === 'house') {
    if ((econ.houses ?? 1) >= MAX_HOUSES) return false;
  } else if (FACILITY_PREREQS[type]) {
    const f = facilities(econ);
    if (f[type]) return false;
    if (!FACILITY_PREREQS[type].every((pre) => f[pre])) return false;
  } else if (type === 'bridge') {
    if (hasBridge(econ)) return false;
  } else if (contentBuildings(econ)[type]) return false;
  if (econ.wood < buildCost(econ, type)) return false;
  econ.wood -= buildCost(econ, type);
  econ.buildOrder = { type, progress: 0 };
  return true;
}

// Content events (batch 2): one roll per 180s boundary on a separate RNG
// stream. Merchant trades surplus wood for food; workshop needs stage 1.
export function applyContentEvent(econ, roll) {
  const b = contentBuildings(econ);
  const foodBefore = econ.food;
  const woodBefore = econ.wood;
  econ.event = 'none';
  if (roll === 0) {
    econ.event = 'festival';
    econ.food = Math.min(econ.foodCap, econ.food + (b.market ? 6 : 4));
  } else if (roll === 1 && econ.wood >= 20) {
    econ.event = 'merchant';
    econ.wood -= 10;
    econ.food = Math.min(econ.foodCap, econ.food + (b.market ? 8 : 6) + (econ.commission === 'harbor' ? 4 : 0));
  } else if (roll === 2 && econ.growthStage >= 1) {
    econ.event = 'workshop';
    econ.wood = Math.min(Math.max(econ.wood, woodCapFor(econ)), econ.wood + 4);
  }
  if (econ.event !== 'none') {
    econ.stats.events++;
    // Visible-feedback record (event banner ticket): actual deltas after
    // the food cap, so the banner never promises food the cap ate. seq
    // lets the UI show each event exactly once; it rides along in saves,
    // and the banner seeds its seen-seq from it so loads never replay.
    econ.lastEvent = {
      kind: econ.event,
      seq: (econ.lastEvent?.seq || 0) + 1,
      at: econ.time,
      food: Math.round(econ.food - foodBefore),
      wood: Math.round(econ.wood - woodBefore),
    };
  }
  return econ.event;
}

// Village needs: the chief posts one need at a time from current state.
// Meeting it earns village trust, which discounts player build orders
// (see buildCost). Needs never enter task scoring; the player's F/W/B
// orders chase them. No resource reward, so headless balance is exact.
export const NEED_PERIOD = 90;
export const NEED_DEADLINE = 120;
export function issueNeed(econ) {
  let spec;
  if (econ.food < 25) spec = { kind: 'food', metric: 'foodHarvested', target: 24 };
  else if (econ.monumentPermit && econ.monument < MONUMENT_GOAL) spec = { kind: 'wood', metric: 'woodGathered', target: 30 };
  else spec = { kind: 'tasks', metric: 'tasksCompleted', target: 6 };
  econ.need = { ...spec, baseline: econ.stats[spec.metric], deadline: econ.time + NEED_DEADLINE };
  econ.stats.needsIssued++;
  return econ.need;
}
export function needProgress(econ) {
  return econ.need ? econ.stats[econ.need.metric] - econ.need.baseline : 0;
}
export function checkNeed(econ) {
  if (!econ.need) {
    if (econ.time >= econ.nextNeedAt) issueNeed(econ);
    return;
  }
  if (needProgress(econ) >= econ.need.target) {
    econ.trust = (econ.trust || 0) + (facilities(econ).fire ? 2 : 1); // campfire warmth
    econ.stats.needsMet++;
    econ.need = null;
    econ.nextNeedAt = econ.time + NEED_PERIOD;
  } else if (econ.time > econ.need.deadline) {
    econ.need = null;
    econ.nextNeedAt = econ.time + 30;
  }
}

// LCG step. Math.imul keeps the multiply in 32-bit integer space;
// the naive float form (r * 1103515245 + 12345) exceeds 2^53, loses
// low bits, and made event rolls land almost only on even values
// (merchant roll 1 was effectively unreachable). imul matches the
// exact BigInt LCG sequence bit for bit.
export function nextRng(r) {
  return (Math.imul(r, 1103515245) + 12345) & 0x7fffffff;
}

export function chainPass(econ) {
  econ.season = (econ.season + 1) % 4; if(econ.season===3) funnelMark('first_winter');
  econ.chainRng = nextRng(econ.chainRng);
  econ.weather = econ.chainRng % 3;
  // Separate RNG stream so the weather sequence (and its balance tuning)
  // is unchanged by content events. On the shrine island the boundary
  // runs the island event pass instead (spirit/festival, no market).
  econ.eventRng = nextRng(econ.eventRng);
  if (econ.regionId === 'shrine-island') {
    shrineBoundaryPass(econ);
    // Same visible-feedback record for island events (spirit/festival):
    // blessing delta is not tracked here, banner text is kind-only.
    if (econ.event !== 'none') {
      econ.lastEvent = { kind: econ.event, seq: (econ.lastEvent?.seq || 0) + 1, at: econ.time, food: 0, wood: 0 };
    }
  } else applyContentEvent(econ, econ.eventRng % 10);
  econ.chainChanges.push(econ.time);
}

// Ticket 2: road capacity = adjacent road grades + 1 for the town-hall link.
export function roadCapacityFor(island) {
  return island.monumentRoadGrades.reduce((a, b) => a + b, 0) + 1;
}

export function canUpgradeStage(econ, nextStage) {
  return econ.roadCapacity >= STAGE_THETA[nextStage - 1];
}

// Ticket 1: public coverage = share of plots inside the town-hall radius.
// A built shrine is a second coverage anchor (its own radius); without a
// town hall the coverage is still 0. econ is optional: without it the
// shrine never counts (e.g. at creation, before anything is built).
export const COVERAGE_THETA = 0.25;
export function publicCoverageFor(island, econ) {
  if (!island.townHall) return 0;
  // Expansion fix C (uyu 2026-12-18): expansion plots sit outside the
  // town-hall radius, so counting them diluted coverage below the M2
  // theta and could make the permit unreachable (seed 1 idle). Exclude
  // expansion plots from coverage; the maturity-ratio trade-off stays.
  const expansionPlots = new Set((island.expansions || []).flatMap((e) => e.items));
  const plots = [...island.trees, ...island.bushes].filter((p) => !p.locked && !expansionPlots.has(p));
  const shrineOn = !!(econ && island.shrine && econ.built && econ.built.shrine);
  const covered = plots.filter((p) =>
    Math.hypot(p.x - island.townHall.x, p.z - island.townHall.z) <= island.townHall.radius ||
    (shrineOn && Math.hypot(p.x - island.shrine.x, p.z - island.shrine.z) <= island.shrine.radius)).length;
  return plots.length ? covered / plots.length : 0;
}

export function createEcon(villagerCount, island) {
  const cap = roadCapacityFor(island);
  return {
    food: 45,
    foodCap: 80,
    wood: 0, // stockpile; capped like food (woodCapFor), converted to monument after permit
    monument: 0,
    villagerCount,
    houses: 1, // housing cluster: each house supports 2 villagers
    time: 0,
    nextBuildAt: BUILD_PERIOD,
    nextDemandAt: 0,
    nextMilestoneAt: MILESTONE_PERIOD,
    demand: { dFood: 0, dWood: 0, gapFoodShare: 0.5 },
    roadCapacity: cap,
    baseRoadCapacity: cap,
    roadLevel: 0,
    publicCoverage: publicCoverageFor(island),
    developed: 0, // unique developed plots (maturity numerator)
    developedPlots: new Set(),
    totalPlots: island.trees.filter((t) => !t.locked).length + island.bushes.filter((b) => !b.locked).length,
    m1Streak: 0,
    m2Streak: 0,
    warehouse: false,
    monumentPermit: false,
    stats: { foodHarvested: 0, woodGathered: 0, tasksCompleted: 0, deliveries: 0, events: 0, needsIssued: 0, needsMet: 0 },
    demandRuns: [], // sim times when the demand layer ran (test assertion)
    milestoneRuns: 0,
    growthStage: 0,
    stageSince: 0,
    stageChanges: [], // sim times when growth stage advanced (ticket 4 assertion)
    builderCount: 0,
    order: 'none', // player order: none | food | wood | build (operation ticket)
    season: 0,
    weather: 0,
    chainRng: 12345 + villagerCount * 7919,
    chainChanges: [], // sim times when season/weather switched (ticket B assertion)
    event: 'none',
    lastEvent: null, // { kind, seq, at, food, wood } for the event banner
    stageCardsSeen: [], // narrative stage cards already queued (once each)
    pendingStageCards: [], // stage card ids waiting for the banner
    lastBuild: null, // { seq, type, at } player build completion (build-feedback ticket)
    firstEventDone: false, // P1 guaranteed first event; rides in saves
    firstEventArmed: false, // armed only by a player session (40-gfx);
    // headless balance runs never arm it, so wins/losses stay exact
    eventRng: 67890 + villagerCount * 104729,
    need: null, // village need: { kind, metric, target, baseline, deadline }
    trust: 0, // village trust from met needs; discounts build orders
    nextNeedAt: 60,
    outcome: null,
    starving: false, // food==0 on main island: half efficiency, no lose
    island, // kept for coverage recompute at milestone boundaries; stripped from saves (55-save)
    health: null, // optional health input (25-health); null = off
    healthTrustGiven: false, // 7-day streak trust +1, once per game
  };
}


// Wood-balance ticket (blind test 5: wood piled to 318-437): food was
// capped (80, warehouse 200) but wood had no cap, while lifetime sinks
// (builds ~214 + monument 100) are one-time and gathering is ~1.1/s
// forever. Mirror the food cap exactly: 80, raised to 200 by the same
// warehouse unlocks (M1 warehouse / player shed). Derived, not stored,
// so old saves need no migration; stock above cap is never confiscated,
// deliveries just stop adding until it is spent below cap.
export function woodCapFor(econ) {
  return (econ.warehouse || (econ.built && econ.built.shed)) ? 200 : 80;
}

// Demand pass: 30s boundary only. D feeds the Gap build share (what grows next),
// never task assignment. D above D_MAX zeroes out; weights are not renormalized.
export function demandPass(econ) {
  econ.demandRuns.push(econ.time);
  const rawFood = clamp(100 - econ.food * 1.2, 0, 100);
  const rawWood = clamp((MONUMENT_GOAL - econ.monument) * 1.1, 0, 100);
  econ.demand.dFood = rawFood > D_MAX ? 0 : Math.round(rawFood);
  econ.demand.dWood = rawWood > D_MAX ? 0 : Math.round(rawWood);
  const sum = econ.demand.dFood + econ.demand.dWood;
  econ.demand.gapFoodShare = sum > 0 ? econ.demand.dFood / sum : 0.5;
}

// Ticket 3: regional milestones use developed-plot ratio conditions.
// Milestone pass: 180s boundary only; a condition must hold at two consecutive
// boundaries to unlock. M1 -> warehouse, M2 -> monument building permit.
export const M1_RATIO = 0.5;
export const M2_RATIO = 0.75;
export function milestonePass(econ) {
  econ.milestoneRuns++;
  const mature = econ.developed / econ.totalPlots;
  econ.m1Streak = mature >= M1_RATIO && econ.stats.deliveries >= 4 ? econ.m1Streak + 1 : 0;
  econ.m2Streak = mature >= M2_RATIO && econ.publicCoverage >= COVERAGE_THETA ? econ.m2Streak + 1 : 0;
  if (econ.m1Streak >= 2 && !econ.warehouse) {
    econ.warehouse = true;
    econ.foodCap = 200;
  }
  if (econ.m2Streak >= 2) econ.monumentPermit = true;
}
// Milestone-gap ticket: conditions are typically met ~130s in but the
// permit only lands at the second 180s boundary (360s), and nothing on
// screen changed in between. Pure read for the goal line: whether the
// M2 conditions hold right now, the confirmed streak, and seconds to
// the next boundary. No timing change, headless balance untouched.
export function milestoneProgress(econ) {
  const mature = econ.totalPlots ? econ.developed / econ.totalPlots : 0;
  return {
    met: mature >= M2_RATIO && (econ.island ? publicCoverageFor(econ.island, econ) : econ.publicCoverage || 0) >= COVERAGE_THETA,
    streak: Math.min(econ.m2Streak || 0, 2),
    secsToNext: Math.max(0, Math.ceil((econ.nextMilestoneAt ?? MILESTONE_PERIOD) - econ.time)),
  };
}

// Narrative stage cards (narrative ticket): five one-time cards tying
// growthStage 0->1->2 and monument 50/100 to the Yuen Long -> harbour
// arc. Pure records for the event banner; no balance effect. Old saves
// (field absent) derive already-passed cards from progress so loading
// never replays them.
export const STAGE_CARD_IDS = ['start', 'stage1', 'stage2', 'monument50', 'monument100'];
export function checkStageCards(econ) {
  if (econ.regionId === 'shrine-island') return;
  if (!Array.isArray(econ.stageCardsSeen)) {
    econ.stageCardsSeen = [];
    if (econ.time > 30) econ.stageCardsSeen.push('start');
    if (econ.growthStage >= 1) econ.stageCardsSeen.push('stage1');
    if (econ.growthStage >= 2) econ.stageCardsSeen.push('stage2');
    if (econ.monument >= STAGE_BOUNDARY) econ.stageCardsSeen.push('monument50');
    if (econ.monument >= MONUMENT_GOAL) econ.stageCardsSeen.push('monument100');
  }
  if (!Array.isArray(econ.pendingStageCards)) econ.pendingStageCards = [];
  const due = [
    ['start', econ.time >= 2],
    ['stage1', econ.growthStage >= 1],
    ['stage2', econ.growthStage >= 2],
    ['monument50', econ.monument >= STAGE_BOUNDARY],
    ['monument100', econ.monument >= MONUMENT_GOAL],
  ];
  for (const [id, hit] of due) {
    if (hit && !econ.stageCardsSeen.includes(id)) {
      econ.stageCardsSeen.push(id);
      econ.pendingStageCards.push(id);
    }
  }
}

// Growth pass (ticket 4): growth stage advances only on the 180s cycle
// boundary, at most one stage per boundary, and each stage lasts at least
// one full cycle. Stage targets mirror the milestone maturity thresholds.
export function growthPass(econ) {
  const mature = econ.developed / econ.totalPlots;
  const target = mature >= 0.75 ? 2 : mature >= 0.5 ? 1 : 0;
  if (target > econ.growthStage && canUpgradeStage(econ, econ.growthStage + 1) && econ.time - econ.stageSince >= GROWTH_PERIOD) {
    econ.growthStage++;
    econ.stageSince = econ.time;
    econ.stageChanges.push(econ.time);
  }
}

// Build pass: 5s rhythm. Converts stockpiled wood into monument progress,
// gated by road capacity per stage. No permit -> no building.
export function buildPass(econ) {
  if (econ.buildOrder) {
    const builders = Math.max(1, econ.builderCount || 1);
    const prefabBoost = (econ.prefabCharges || 0) > 0 ? 1.25 : 1;
    econ.buildOrder.progress += builders * 3 * chainMultipliers(econ).build * prefabBoost * orderFocus(econ, 'build') * starvingFactor(econ);
    if (econ.buildOrder.progress >= BUILD_WORK) {
      econ.built = econ.built || {};
      if (econ.buildOrder.type === 'farm') econ.farms = (econ.farms || 0) + 1;
      else if (econ.buildOrder.type === 'house') {
        econ.houses = (econ.houses ?? 1) + 1;
        // Early-economy step: a finished house pulls the next newcomer
        // forward (15s instead of the 180s cycle) so the player sees
        // people flow + labour step up right after building. Join still
        // needs food >= 45 and housing cap (30-ai maybeJoinVillager);
        // player-built only, headless balance exact.
        if (econ.houses === 2) econ.nextJoinAt = Math.min(econ.nextJoinAt ?? 180, econ.time + 15);
      }
      else {
        econ.built[econ.buildOrder.type] = true;
        // Bridge completion = expansion across the river (far-bank
        // unlock itself rides stepWorld's hasBridge check).
        if (econ.buildOrder.type === 'bridge') econ.stats.expansions = (econ.stats.expansions || 0) + 1;
        if (econ.buildOrder.type === 'shed') econ.foodCap = Math.max(econ.foodCap, 200);
      }
      if ((econ.prefabCharges || 0) > 0) econ.prefabCharges--;
      // Build-feedback ticket: completion record so the UI can say
      // "X 蓋好了" once (seq; UI seeds seen-seq, loads never replay).
      econ.lastBuild = { seq: (econ.lastBuild?.seq || 0) + 1, type: econ.buildOrder.type, at: econ.time };
      econ.buildOrder = null;
    }
    return;
  }
  if (!econ.monumentPermit || econ.wood <= 0) return;
  const stage = econ.monument < STAGE_BOUNDARY ? 0 : 1;
  if (!canUpgradeStage(econ, stage + 1)) return;
  const room = stage === 0 ? STAGE_BOUNDARY - econ.monument : MONUMENT_GOAL - econ.monument;
  const builders = Math.max(1, econ.builderCount || 1);
  // Workshop route: prefab parts permanently stretch monument wood
  // efficiency by 50% (the speed route, vs harbor's food route).
  // Prefab charges still boost player build orders above (1.25x).
  const prefabBoost = econ.commission === 'workshop' ? 1.5 : 1;
  const use = Math.min(econ.wood, econ.roadCapacity * 2, room, builders * 3) * chainMultipliers(econ).build * starvingFactor(econ);
  econ.wood -= use;
  // Prefab parts stretch each unit of wood into 1.5 monument progress.
  econ.monument += Math.min(room, use * prefabBoost);
}

export const STARVING_FACTOR = 0.5;
export function starvingFactor(econ) { return econ.starving ? STARVING_FACTOR : 1; }

export function stepEcon(econ, dt) {
  if (econ.outcome) return;
  const prevTime = econ.time;
  econ.time += dt;
  // Crossing check (not >=): a loaded save already past 50s never
  // replays it, and the flag in the save stops a second showing.
  if (econ.firstEventArmed && !econ.firstEventDone && econ.regionId !== 'shrine-island' && prevTime < FIRST_EVENT_AT && econ.time >= FIRST_EVENT_AT) {
    econ.firstEventDone = true;
    applyContentEvent(econ, 0); // festival, actual delta recorded
  }
  const foodUse = FOOD_PER_VILLAGER_PER_SEC * econ.villagerCount * (contentBuildings(econ).well ? 0.95 : 1) * (1 - healthFoodUseBonus(econ));
  econ.food = Math.max(0, econ.food - foodUse * dt);
  checkNeed(econ);
  if (econ.time >= econ.nextBuildAt) { buildPass(econ); econ.nextBuildAt += BUILD_PERIOD; }
  if (econ.time >= econ.nextDemandAt) { demandPass(econ); econ.nextDemandAt += DEMAND_PERIOD; }
  if (econ.time >= econ.nextMilestoneAt) { if (econ.island) econ.publicCoverage = publicCoverageFor(econ.island, econ); milestonePass(econ); growthPass(econ); chainPass(econ); econ.nextMilestoneAt += MILESTONE_PERIOD; }
  checkStageCards(econ);
  // Shrine island: a visit ends fulfilled at blessing 100 or ended early
  // on food zero; it never wins/loses the main-island monument game.
  if (econ.regionId === 'shrine-island') {
    if (econ.blessing >= 100 && !econ.visitOutcome) { econ.visitOutcome = 'fulfilled'; econ.outcome = 'fulfilled'; }
    else if (econ.food <= 0) { econ.visitOutcome = 'ended'; econ.outcome = 'ended'; }
  checkStageCards(econ);
  } else if (econ.monument >= MONUMENT_GOAL) econ.outcome = 'win';
  // No-lose: starving is a recoverable state, not an outcome. Food
  // deliveries lift it automatically when food rises above zero.
  if (econ.regionId !== 'shrine-island') {
    econ.starving = econ.food <= 0;
    if (econ.starving) econ.stats.starvingTime = (econ.stats.starvingTime || 0) + dt;
  }
}

// Island expansion: unlock the next locked plot for wood. New plots
// join totalPlots, so the maturity ratio (and milestone pace) trades
// against the extra resources. No unlock by default in headless runs.
export const EXPANSION_COST = 25;
export function unlockExpansion(econ, island) {
  if (econ.outcome) return false;
  const next = (island.expansions || []).find((e) => e.items.some((i) => i.locked));
  if (!next || econ.wood < EXPANSION_COST) return false;
  econ.wood -= EXPANSION_COST;
  for (const item of next.items) {
    item.locked = false;
    if ('alive' in item) item.alive = true;
    else { item.food = 6; item.regrowAt = 0; }
  }
  econ.totalPlots += next.items.length;
  econ.publicCoverage = publicCoverageFor(island, econ);
  econ.stats.expansions = (econ.stats.expansions || 0) + 1;
  return true;
}

// Population: housing (growth stage) caps how many villagers the
// village can support; surplus food invites a newcomer each cycle.
export function populationCap(econ) {
  return 3 + (econ.houses ?? 1) * 2;
}

// Agency ticket (blind-test P1): a player order must pay. Deliveries
// matching the current order carry ORDER_FOCUS_BONUS extra, and build
// progress does too. Player-only by construction (order defaults to
// 'none'), so headless balance is byte-identical. Knob, reversible:
// set to 1 to disable. Measured smart-policy vs idle in the ticket
// report; permanent single order still loses to switching.
export const ORDER_FOCUS_BONUS = 1.2;
export function orderFocus(econ, kind) {
  return econ.order === kind ? ORDER_FOCUS_BONUS : 1;
}

export function deliverWood(econ, amount) {
  // Shrine-island spirit bonus: one-time +1 wood on the next delivery.
  if (econ.spiritBonus && econ.spiritBonus.kind === 'wood') { amount += econ.spiritBonus.amount; econ.spiritBonus = null; }
  econ.wood = Math.min(Math.max(econ.wood, woodCapFor(econ)), econ.wood + amount * chainMultipliers(econ).wood * (facilities(econ).woodshop ? 1.2 : 1) * orderFocus(econ, 'wood'));
  econ.stats.deliveries++;
}

export function deliverFood(econ, amount) {
  // Shrine-island spirit bonus: one-time +2 food on the next delivery.
  if (econ.spiritBonus && econ.spiritBonus.kind === 'food') { amount += econ.spiritBonus.amount; econ.spiritBonus = null; }
  econ.food = Math.min(econ.foodCap, econ.food + amount * chainMultipliers(econ).food * (facilities(econ).water ? 1.2 : 1) * orderFocus(econ, 'food'));
  econ.stats.deliveries++;
}

// Recommended next action (agency ticket): one answer to "what is most
// worth doing now", derived from state only. The UI renders it as the
// single primary button; executing it is the player's choice. Priority:
// food emergency > village need > affordable build with wood surplus >
// monument push > restock the thinner resource.
export function recommendedAction(econ) {
  if (econ.outcome || econ.regionId === 'shrine-island') return null;
  if (econ.food < 25) return { kind: 'order', order: 'food', reason: `🌾 只剩 ${Math.floor(econ.food)}，先補充食物` };
  if (econ.need) {
    // Wood cap: never recommend chopping into a full storehouse.
    if (econ.need.kind === 'wood' && econ.wood >= woodCapFor(econ)) return { kind: 'order', order: 'food', reason: `🪵 滿倉（${Math.floor(econ.wood)}/${woodCapFor(econ)}），先補充食物` };
    const order = econ.need.kind === 'wood' ? 'wood' : econ.need.kind === 'food' ? 'food' : (econ.food < 40 ? 'food' : 'wood');
    return { kind: 'order', order, reason: '✅ 正在完成需求，完成後獲得🤝信任' };
  }
  if (!econ.buildOrder) {
    const f = facilities(econ);
    const c = contentBuildings(econ);
    // Build-feedback ticket: full chain so surplus wood always has a
    // next build (blind test 3: wood piled to 95, trust/road stuck 0
    // with no explained path). Earth unlocks road upgrades.
    // Early-economy step ticket: the first builds must each land a
    // visible step, in order -- farm (new plot + faster food), house
    // (newcomer walks in early, +1 pair of hands), then shed (cap).
    // Shed-first was invisible: cap 80->200 while food sat near 50.
    const candidates = [
      ['farm', (econ.farms || 0) < 1], ['house', (econ.houses ?? 1) < 2],
      ['shed', !c.shed], ['farm', (econ.farms || 0) < MAX_FARMS],
      ['house', (econ.houses ?? 1) < MAX_HOUSES], ['woodshop', !f.woodshop],
      ['market', !c.market], ['well', !c.well],
      ['metal', f.woodshop && !f.metal], ['water', f.woodshop && !f.water],
      ['fire', f.woodshop && !f.fire],
      ['earth', f.metal && f.water && !f.earth],
      // Bridge recommended late (after earth): completing it expands
      // totalPlots +6, so an early recommendation would drag the M2
      // maturity ratio like early east/west expansion. Drawer anytime.
      ['bridge', f.earth && !hasBridge(econ)],
      ['shrine', f.fire && !f.shrine],
    ];
    // Buffer ticket: +10 surplus delayed the first build recommendation
    // (farm costs 12, recommended only at 22 wood). First farm needs no
    // buffer; later builds keep a small +2 so wood never hits zero.
    for (const [type, wanted] of candidates) {
      const buffer = type === 'farm' && (econ.farms || 0) < 1 ? 0 : 2;
      if (wanted && econ.wood >= buildCost(econ, type) + buffer) {
        const reason = type === 'earth'
          ? '🏗 土木工程解鎖🛣道路升級'
          : type === 'bridge'
            ? '🌉 建橋擴大到對岸：對岸樹林可砍，過河不再涉水'
            : type === 'farm' && (econ.farms || 0) < 1
            ? '🌾 第一棟農田：立即有食物，再生 ×2'
            : type === 'house' && (econ.houses ?? 1) < 2
              ? '🏠 住宅：新人提早加入，多一人幫忙'
              : `🪵 有 ${Math.floor(econ.wood)}，現在建造較划算`;
        return { kind: 'build', type, reason };
      }
    }
  }
  // P2 ticket (blind test 5: wood piled to 437, recommendation spun
  // between house and 採木): a surplus pile needs a named sink, and
  // 採木 must never be recommended into a pile. Sinks the primary
  // button can execute directly: road upgrade, then commission.
  // Expansion is not recommended here (needs island state and lowers
  // the maturity ratio); it stays a drawer choice.
  if (econ.wood >= 60) {
    const level = econ.roadLevel || 0;
    if (facilities(econ).earth && level < ROAD_COSTS.length && econ.wood >= ROAD_COSTS[level]) {
      return { kind: 'road', reason: `🪵 ${Math.floor(econ.wood)} 太多，升級🛣把它花掉` };
    }
    for (const type of ['harbor', 'workshop']) {
      if (!commissionReady(econ, type)) {
        return { kind: 'commission', type, reason: `🪵 ${Math.floor(econ.wood)}，📜 委託換${type === 'harbor' ? '🌾食物' : '🏛木材效率'}` };
      }
    }
    if (econ.monumentPermit && econ.monument < MONUMENT_GOAL) {
      return { kind: 'order', order: 'build', reason: `🪵 ${Math.floor(econ.wood)}，推進🏛紀念碑把它花掉` };
    }
    return { kind: 'order', order: 'food', reason: `🪵 ${Math.floor(econ.wood)} 留著建造🏛，先補充🌾` };
  }
  if (econ.monumentPermit && econ.monument < MONUMENT_GOAL && econ.wood >= 10) {
    return { kind: 'order', order: 'build', reason: '🏛 有許可，推紀念碑' };
  }
  if (econ.food < 40) return { kind: 'order', order: 'food', reason: '🌾 食物不足，先補充' };
  if (econ.wood < 40) return { kind: 'order', order: 'wood', reason: '🪵 木材不足，建造需要木材' };
  return econ.food * 2 < econ.wood
    ? { kind: 'order', order: 'food', reason: '🌾 食物少於木材，先補充食物' }
    : { kind: 'order', order: 'wood', reason: '🪵 木材少於食物，先採集木材' };
}
