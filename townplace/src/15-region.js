// 15-region: DNA card (versioned region data) + shrine-island visit logic.
// Pure logic, headless-testable. Card is data, code is the reader:
// a new region is a new card, not a skeleton change. An invalid card is
// rejected whole, never half-applied (same contract as 35-doll saves).
import { mulberry32 } from './00-util.js';
import { healthBondUnlocked } from './25-health.js';

export const DNA_CARD_VERSION = 1;
export const KNOWN_REGION_IDS = ['shrine-island'];
export const SHRINE_REWARD_KEY = 'townplace_shrine_reward';
export const BLESSING_GOAL = 100;

// The shrine-island card (see shrine-island-dna-draft.md §2). All numbers
// are playtest placeholders, same standing as COVERAGE_THETA.
export const SHRINE_ISLAND_CARD = {
  version: 1,
  regionId: 'shrine-island',
  name: '神道島',
  seedBase: 9000,
  island: {
    size: 16,
    trees: 30,
    bushes: 10,
    river: false,
    anchors: {
      shrine: { x: 0, z: -2, radius: 6 },
      torii: { x: 0, z: 6 },
      grove: { x: -5, z: 3 },
      office: { x: 5, z: 2 },
    },
  },
  palette: { ground: 'pale-green', trees: 'sacred-cedar', accent: 'vermilion' },
  buildings: ['shrine-main', 'torii', 'stone-lantern'],
  npcs: ['miko'],
  events: ['spirit-encounter', 'purification-rite', 'festival'],
  rules: { purifyStrength: 1.0, seasonMultiplier: 1.0, winCondition: 'blessing', loseCondition: 'food-zero' },
};

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

export function validateDnaCard(card) {
  if (!card || typeof card !== 'object') return false;
  if (card.version !== DNA_CARD_VERSION) return false;
  if (typeof card.regionId !== 'string' || !KNOWN_REGION_IDS.includes(card.regionId)) return false;
  if (typeof card.name !== 'string' || !card.name) return false;
  if (!isNum(card.seedBase)) return false;
  const isl = card.island;
  if (!isl || typeof isl !== 'object') return false;
  if (!isNum(isl.size) || isl.size < 8 || isl.size > 32) return false;
  if (!Number.isInteger(isl.trees) || isl.trees < 0 || !Number.isInteger(isl.bushes) || isl.bushes < 0) return false;
  if (typeof isl.river !== 'boolean') return false;
  const a = isl.anchors;
  if (!a || typeof a !== 'object') return false;
  const half = isl.size / 2;
  const inBounds = (p) => p && isNum(p.x) && isNum(p.z) && Math.abs(p.x) < half && Math.abs(p.z) < half;
  if (!inBounds(a.shrine) || !inBounds(a.torii) || !inBounds(a.grove) || !inBounds(a.office)) return false;
  if (!isNum(a.shrine.radius) || a.shrine.radius <= 0) return false;
  if (Math.hypot(a.shrine.x - a.torii.x, a.shrine.z - a.torii.z) < 2) return false;
  const pal = card.palette;
  if (!pal || typeof pal !== 'object' || !pal.ground || !pal.trees || !pal.accent) return false;
  for (const key of ['buildings', 'npcs', 'events']) {
    if (!Array.isArray(card[key]) || card[key].some((x) => typeof x !== 'string' || !x)) return false;
  }
  const r = card.rules;
  if (!r || typeof r !== 'object') return false;
  if (!isNum(r.purifyStrength) || r.purifyStrength < 0 || r.purifyStrength > 1) return false;
  if (!isNum(r.seasonMultiplier)) return false;
  if (r.winCondition !== 'blessing' || r.loseCondition !== 'food-zero') return false;
  return true;
}

export function parseDnaCard(json) {
  const card = JSON.parse(json);
  if (!validateDnaCard(card)) throw new Error('invalid DNA card');
  return card;
}

// Effective seed for a region: seedBase + the player's seed, so the two
// islands never share an RNG stream.
export function regionSeedFor(card, playerSeed) {
  return card.seedBase + playerSeed;
}

// Build a region island from a validated card. No river, no expansions,
// no farms, no far-bank forest: the shrine island is a short visit, not
// a second main island. The monument slot is the shrine hall (the wood
// drop point); there is no town hall, so coverage stays 0 here.
export function createRegionIsland(card, seed) {
  if (!validateDnaCard(card)) throw new Error('invalid DNA card');
  const rand = mulberry32(seed);
  const half = card.island.size / 2;
  const anchors = card.island.anchors;
  const place = (n, minR) => {
    const out = [];
    let guard = 0;
    while (out.length < n && guard++ < n * 60) {
      const x = (rand() * 2 - 1) * (half - 1);
      const z = (rand() * 2 - 1) * (half - 1);
      if (Math.hypot(x, z) < minR) continue;
      if (Object.values(anchors).some((p) => Math.hypot(p.x - x, p.z - z) < 1.6)) continue;
      if (out.some((p) => Math.hypot(p.x - x, p.z - z) < 1.2)) continue;
      out.push({ x, z });
    }
    return out;
  };
  const trees = place(card.island.trees, 3).map((p, i) => ({ id: 't' + i, ...p, wood: 5, alive: true }));
  const bushes = place(card.island.bushes, 2.5).map((p, i) => ({ id: 'b' + i, ...p, food: 6, regrowAt: 0 }));
  // L5 視線走廊：神道島參道軸線 (x=0, torii z=6 -> hall z=-2) 不得有樹
  // 擋住（L5 量測 baseline：island-low 視角鳥居後只見樹牆、本殿完全
  // 看不見）。走廊半寬 2.0；只擋樹。事後平移（nudge）不是重抽，見
  // 10-island.js 註解：重抽會洗掉整島佈局，平移只動落進走廊的樹。
  for (const t of trees) {
    if (Math.abs(t.x) < 2.0 && t.z > -2 && t.z < 6) {
      const clear = (x, z) => trees.every((o) => o === t || Math.hypot(o.x - x, o.z - z) >= 1.2);
      const east = 2.2, west = -2.2;
      if (clear(t.x >= 0 ? east : west, t.z)) t.x = t.x >= 0 ? east : west;
      else if (clear(t.x >= 0 ? west : east, t.z)) t.x = t.x >= 0 ? west : east;
      else if (clear(t.x, -2.2)) t.z = -2.2;
      else if (clear(t.x, 6.2)) t.z = 6.2;
    }
  }
  // L5: same corridor for bushes — too low to block the view, but one on
  // the stone path reads as a defect (after3 island-low).
  for (const b of bushes) {
    if (Math.abs(b.x) < 2.0 && b.z > -2 && b.z < 6) {
      const clear = (x, z) => bushes.every((o) => o === b || Math.hypot(o.x - x, o.z - z) >= 1.2);
      const east = 2.2, west = -2.2;
      if (clear(b.x >= 0 ? east : west, b.z)) b.x = b.x >= 0 ? east : west;
      else if (clear(b.x >= 0 ? west : east, b.z)) b.x = b.x >= 0 ? west : east;
      else if (clear(b.x, -2.2)) b.z = -2.2;
      else if (clear(b.x, 6.2)) b.z = 6.2;
    }
  }
  return {
    seed,
    regionId: card.regionId,
    size: card.island.size,
    center: { x: 0, z: 0 },
    monument: { x: anchors.shrine.x, z: anchors.shrine.z },
    townHall: null,
    shrine: { ...anchors.shrine },
    torii: { ...anchors.torii },
    grove: { ...anchors.grove },
    office: { ...anchors.office },
    monumentRoadGrades: [0, 0, 0, 0],
    river: [],
    trees,
    bushes,
    expansions: [],
  };
}

// ---- Shrine-island visit state (lives on the island econ) ----

export function initVisit(econ) {
  econ.regionId = 'shrine-island';
  econ.blessing = 0;
  econ.visitOutcome = null; // null | 'fulfilled' | 'ended'
  econ.spiritBonus = null; // { kind: 'wood'|'food', amount } one-time, consumed on delivery
  econ.riteActive = false; // purification rite: negative multipliers pulled halfway until next boundary
  econ.riteUsed = false; // one rite per 180s boundary
  econ.festivalDone = false;
  econ.festivalActive = false; // festival: visiting crew moves +5% for the rest of the visit
  econ.event = 'none';
  return econ;
}

function checkBlessing(econ) {
  if (econ.blessing >= BLESSING_GOAL && !econ.visitOutcome) {
    econ.visitOutcome = 'fulfilled';
    econ.outcome = 'fulfilled';
  }
}

// Purification rite (G key on the island): negative season/weather
// multipliers are pulled halfway to 1 until the next 180s boundary, and
// blessing +25. One rite per boundary; it does not stack with the main
// island purification (each applies only in its own region).
export function purificationRite(econ) {
  if (econ.outcome || econ.regionId !== 'shrine-island' || econ.riteUsed) return false;
  econ.riteUsed = true;
  econ.riteActive = true;
  econ.blessing = Math.min(BLESSING_GOAL, econ.blessing + 25);
  checkBlessing(econ);
  return true;
}

// Spirit encounter: a small god appears, blessing +20, and a one-time
// bonus on the next delivery (+1 wood or +2 food, by roll).
export function spiritEncounter(econ, roll) {
  econ.blessing = Math.min(BLESSING_GOAL, econ.blessing + 20);
  econ.spiritBonus = roll < 0.5 ? { kind: 'wood', amount: 1 } : { kind: 'food', amount: 2 };
  econ.event = 'spirit';
  checkBlessing(econ);
  return econ.spiritBonus;
}

// Festival: shares the health consecutive-active-days count (same counter
// as the shrine bond line). Once per visit: blessing +30, crew speed +5%.
export function islandFestival(econ) {
  if (econ.festivalDone) return false;
  econ.festivalDone = true;
  econ.festivalActive = true;
  econ.blessing = Math.min(BLESSING_GOAL, econ.blessing + 30);
  econ.event = 'festival';
  checkBlessing(econ);
  return true;
}

// 180s boundary on the island: the rite window resets, one spirit roll
// on the island's own RNG stream, and the festival if the health streak
// qualifies. Called from chainPass (20-econ) instead of the main-island
// content event.
export function shrineBoundaryPass(econ) {
  econ.riteActive = false;
  econ.riteUsed = false;
  econ.event = 'none';
  if (econ.eventRng % 5 === 0) spiritEncounter(econ, (econ.eventRng % 100) / 100);
  if (econ.event === 'none' && !econ.festivalDone && healthBondUnlocked(econ)) islandFestival(econ);
}

// The fulfilled-visit reward: trust +1 on the main island, once. The
// reward travels via localStorage (SHRINE_REWARD_KEY) and is claimed on
// the main island; the claimed flag on the econ blocks double-claims.
export function shrineReward() {
  return { trust: 1 };
}

export function claimShrineReward(econ, reward) {
  if (!reward || reward.trust !== 1 || econ.rewardClaimed) return false;
  econ.trust = (econ.trust || 0) + 1;
  econ.rewardClaimed = true;
  return true;
}

// Miko lines (draft text, same precedent as the chief bond line).
export function mikoLine(econ) {
  if (econ.visitOutcome === 'fulfilled') return '滿願了。神明會記得這次造訪。';
  if (econ.event === 'festival') return '祭典的燈都點起來了，今晚別急著走。';
  if (econ.event === 'spirit') return '剛才那位小神，好像很喜歡你。';
  if (healthBondUnlocked(econ)) return '連著來神社三天了，神明大概也記得你。';
  return '歡迎來到神道島。參道直走就是本殿。';
}
