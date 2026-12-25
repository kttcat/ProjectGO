// 30-ai: scoring-based villager task assignment (pure logic).
import { funnelMark } from './66-funnel.js';
import { deliverFood, deliverWood, populationCap, facilities, woodCapFor, hasBridge } from './20-econ.js';
import { healthSpeedBonus, healthWorkBonus, healthBondUnlocked } from './25-health.js';
import { nearRiver } from './10-island.js';

const SPEED = 3.2; // grid units per second
const WORK_TIME = 2.5;

export const SKILL_THRESHOLDS = [8, 20, 40];
export function skillLevel(v) {
  let lvl = 0;
  for (const t of SKILL_THRESHOLDS) if ((v.xp || 0) >= t) lvl++;
  return lvl;
}

export const RESIDENTS = [
  { name: '阿棠', role: '村長' },
  { name: '小河', role: '信差' },
  { name: '阿木', role: '木匠' },
  { name: '阿禾', role: '農夫' },
  { name: '阿石', role: '石匠' },
];
export function residentLine(v, econ) {
  if (v.role === '村長') {
    // Shrine bond line (draft text; 3+ consecutive active days unlock it).
    if (facilities(econ).shrine && healthBondUnlocked(econ)) return '連著來神社三天了，神明大概也記得你。';
    if (econ.need) return '村裡正缺東西，控制台看得到需求。';
    if (econ.commission === 'harbor') return '早市開了，糧食比較穩。';
    if (econ.commission === 'workshop') return '工坊的構件讓施工快了不少。';
    return '先穩住食物，再想蓋什麼。';
  }
  if (v.role === '信差') {
    if (hasBridge(econ)) return '橋通了！對岸的木材運得快多了。';
    return '河對岸有片林子，可惜還沒橋。';
  }
  if (econ.food < 25) return '肚子有點餓，希望糧食快點來。';
  return '今天也把村子往前推一點。';
}

export function createVillagers(n, center) {
  return Array.from({ length: n }, (_, i) => ({
    id: 'v' + i,
    name: (RESIDENTS[i] || { name: '村民' + (i + 1) }).name,
    role: (RESIDENTS[i] || { role: '村民' }).role,
    x: center.x + (i % 3 - 1) * 0.8,
    z: center.z + Math.floor(i / 3) * 0.8,
    state: 'idle', // idle | toTarget | working | toDrop
    task: null, // 'food' | 'wood'
    target: null,
    carry: 0,
    timer: 0,
  }));
}

function nearest(list, v, ok) {
  let best = null, bd = Infinity;
  for (const e of list) {
    if (!ok(e)) continue;
    const d = Math.hypot(e.x - v.x, e.z - v.z);
    if (d < bd) { bd = d; best = e; }
  }
  return best;
}

// Scoring uses local state only (distance + food emergency). Demand D never
// enters task assignment; it only feeds the Gap build share in 20-econ.
export function pickTask(v, island, econ) {
  // Food cap symmetric (#209 follow-up): same clamp waste on the food
  // side -- a full granary discards the delivery while the bush is
  // stripped and regrows only after 90s. First harvest of a bush plot
  // is milestone progression too, so full granary only dispatches to
  // undeveloped bush plots; otherwise chop wood, or rest (null).
  // Food emergency (food < 14) can never coincide with a full granary.
  const foodFull = econ.food >= econ.foodCap;
  const bush = nearest(island.bushes, v, (b) => b.food > 0 && !b.locked && (!foodFull || !econ.developedPlots.has(b.id)));
  // Wood cap (#208 follow-up): a full storehouse clamps deliveries to
  // nothing, so re-chopping an already-developed tree only kills it
  // (180s regrow) and wastes the trip. But first harvest of a plot is
  // milestone progression (developed ratio gates warehouse/permit),
  // so a hard stop at cap deadlocks the village -- measured wins
  // 20 -> 3. Full storehouse therefore only dispatches to trees whose
  // plot is not yet developed; otherwise gather food, or rest (null).
  const woodFull = econ.wood >= woodCapFor(econ);
  const tree = nearest(island.trees, v, (t) => t.alive && !t.locked && (!woodFull || !econ.developedPlots.has(t.id)));
  const dist = (e) => (e ? Math.hypot(e.x - v.x, e.z - v.z) : 999);
  let foodScore = bush ? 40 - dist(bush) * 1.5 : -Infinity;
  let woodScore = tree ? 40 - dist(tree) * 1.5 : -Infinity;
  if (econ.food < 14) foodScore += 60;
  // Player order (operation ticket): a modest scoring nudge, never a hard
  // override; food emergency still wins. Default 'none' keeps balance.
  // Village needs do not enter scoring (like demand D): they are goals
  // for the player, whose F/W/B orders are the tool to chase them.
  if (econ.order === 'food') foodScore += 18;
  else if (econ.order === 'wood') woodScore += 18;
  else if (econ.order === 'build') woodScore += 12;
  if (!econ.monumentPermit && econ.wood >= 60) woodScore -= 25; // stockpile full enough pre-permit
  if (foodScore === -Infinity && woodScore === -Infinity) return null;
  return foodScore >= woodScore
    ? { task: 'food', target: bush }
    : { task: 'wood', target: tree };
}

export const WADE_SPEED_MUL = 0.45; // no bridge: wading the river band
export function moveToward(v, tx, tz, dt, hasBridge, island, speedMul = 1) {
  let ex = tx, ez = tz;
  if (island && hasBridge && crossesRiver(island, v.x, v.z, tx, tz)) {
    // Detour via the bridge exit on the target bank, not the bridge
    // centre: centre waypoint oscillates (step past centre still reads
    // as the home bank where the river bends, routing back forever --
    // seed 11 early-bridge deadlock, all villagers stuck at the bridge).
    const exitZ = BRIDGE.z + (tz > riverZAt(island, BRIDGE.x) ? 1.2 : -1.2);
    if (Math.hypot(v.x - BRIDGE.x, v.z - exitZ) >= 0.15) { ex = BRIDGE.x; ez = exitZ; }
  } else if (island && !hasBridge && crossesRiver(island, v.x, v.z, tx, tz)
    && Math.abs(v.z - riverZAt(island, v.x)) < 0.9) {
    speedMul *= WADE_SPEED_MUL; // in the river band: slow wade
  }
  const dx = ex - v.x, dz = ez - v.z;
  const d = Math.hypot(dx, dz);
  if (d < 0.15) return true;
  const step = Math.min(d, SPEED * speedMul * dt);
  v.x += (dx / d) * step;
  v.z += (dz / d) * step;
  return Math.hypot(tx - v.x, tz - v.z) < 0.15;
}

// River crossing (bridge logistics): the river polyline runs east-west
// across the south (z ~6.5-8); the bridge crosses it at (0, 7.2).
// A villager whose straight path crosses the river routes via the bridge
// at full speed (bridge built); without a bridge they wade the river band
// at WADE_SPEED_MUL, so the bridge is a real speed gain, not a detour tax.
export const BRIDGE = { x: 0, z: 7.2 };

// z of the river polyline at x (linear interpolation, clamped at the ends).
export function riverZAt(island, x) {
  const pts = island.river || [];
  if (pts.length === 0) return Infinity;
  if (x <= pts[0].x) return pts[0].z;
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i], b = pts[i + 1];
    if (x <= b.x) return a.z + ((b.z - a.z) * (x - a.x)) / (b.x - a.x);
  }
  return pts[pts.length - 1].z;
}

// True when the two points sit on opposite banks of the river.
export function crossesRiver(island, x0, z0, x1, z1) {
  return (z0 < riverZAt(island, x0)) !== (z1 < riverZAt(island, x1));
}

export function stepVillager(v, island, econ, dt) {
  if (econ.outcome) return;
  // Shrine-island festival: the visiting crew moves +5% for the visit.
  const speedMul = 1 + healthSpeedBonus(econ) + (econ.festivalActive ? 0.05 : 0);
  switch (v.state) {
    case 'idle': {
      v.timer -= dt; // dispatch rhythm: re-pick at most every 0.5s
      if (v.timer > 0) break;
      v.timer = 0.5;
      const pick = pickTask(v, island, econ);
      if (pick) { v.task = pick.task; v.target = pick.target; v.state = 'toTarget'; }
      break;
    }
    case 'toTarget': {
      const t = v.target;
      const valid = t && (v.task === 'food' ? t.food > 0 : t.alive);
      if (!valid) { v.state = 'idle'; v.target = null; break; }
      if (moveToward(v, t.x, t.z, dt, hasBridge(econ), island, speedMul)) { v.state = 'working'; v.timer = WORK_TIME * (econ.built && econ.built.metal ? 0.8 : 1) * (1 - 0.12 * skillLevel(v)) * (1 - healthWorkBonus(econ)); } // metal tools, health buff
      break;
    }
    case 'working': {
      v.timer -= dt;
      if (v.timer > 0) break;
      const stillValid = v.task === 'food' ? v.target.food > 0 : v.target.alive;
      if (!stillValid) { v.state = 'idle'; v.target = null; break; }
      if (!econ.developedPlots.has(v.target.id)) {
        econ.developedPlots.add(v.target.id);
        econ.developed = econ.developedPlots.size;
      }
      if (v.task === 'food') {
        v.carry = v.target.food;
        econ.stats.foodHarvested += v.carry;
        v.target.food = 0;
        v.target.regrowAt = econ.time + (v.target.farm ? (nearRiver(island, v.target.x, v.target.z) ? 30 : 45) : 90); // river irrigation
      } else {
        v.carry = v.target.wood;
        econ.stats.woodGathered += v.carry;
        v.target.alive = false;
        v.target.regrowAt = econ.time + 180; // trees regrow after 180s (game cycle length), like bushes
      }
      v.state = 'toDrop';
      break;
    }
    case 'toDrop': {
      const drop = v.task === 'wood' ? island.monument : island.center;
      if (moveToward(v, drop.x, drop.z, dt, hasBridge(econ), island, speedMul)) {
        if (v.task === 'wood') deliverWood(econ, v.carry);
        else deliverFood(econ, v.carry);
        v.carry = 0;
        v.target = null;
        v.state = 'idle';
        v.xp = (v.xp || 0) + 1;
      econ.stats.tasksCompleted++;
      }
      break;
    }
  }
}

// Newcomers: once per 180s cycle, a villager joins if food is plentiful
// and housing (population cap) allows. Food use scales with headcount.
export function maybeJoinVillager(island, econ, villagers) {
  // No town hall, no newcomers: the shrine island has no housing system.
  if (!island.townHall) return false;
  if (econ.time < (econ.nextJoinAt ?? 180)) return false;
  econ.nextJoinAt = (econ.nextJoinAt ?? 180) + 180;
  if (econ.food < 45 || villagers.length >= populationCap(econ)) return false;
  const n = villagers.length;
  const name = (RESIDENTS[n] || { name: '村民' + (n + 1) }).name;
  const role = (RESIDENTS[n] || { role: '村民' }).role;
  villagers.push({
    id: 'v' + n, name, role,
    // Walk-in spawn (join-feedback ticket): north shore, 11 units from
    // centre (island top radius 13.5, river is south). Normal task AI
    // walks them into the village; no special arrival state.
    x: island.center.x, z: island.center.z - 11,
    state: 'idle', task: null, target: null, carry: 0, timer: 0, xp: 0,
  });
  econ.villagerCount = villagers.length;
  econ.stats.joins = (econ.stats.joins || 0) + 1; funnelMark('first_villager');
  // Visible-feedback record, same shape family as econ.lastEvent:
  // banner shows name/role once per seq; loading a save never replays.
  econ.lastJoin = { seq: econ.stats.joins, name, role, at: econ.time, count: villagers.length };
  return true;
}

export function stepWorld(island, econ, villagers, dt) {
  maybeJoinVillager(island, econ, villagers);
  econ.builderCount = villagers.filter((v) => Math.hypot(v.x - island.monument.x, v.z - island.monument.z) < 3.5).length;
  for (const t of island.trees) {
    if (t.farBank && t.locked && hasBridge(econ)) { t.locked = false; econ.totalPlots++; }
    if (!t.alive && !t.locked && econ.time >= t.regrowAt) { t.alive = true; t.wood = 5; }
  }
  for (const b of island.bushes) {
    if (b.farm && b.locked && b.farmIndex < (econ.farms || 0)) {
      b.locked = false; b.food = 8; b.regrowAt = 0;
      econ.totalPlots++;
    }
    if (!b.locked && b.food === 0 && econ.time >= b.regrowAt) b.food = b.farm ? 8 : 6;
  }
  for (const v of villagers) stepVillager(v, island, econ, dt);
}
