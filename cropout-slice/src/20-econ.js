// 20-econ: resources, CityRT touchpoints, win/lose (pure logic).
// Three clocks stay separate: sim tick (step), demand layer (30s), milestone (180s).
export const DEMAND_PERIOD = 30;
export const MILESTONE_PERIOD = 180;
export const MONUMENT_GOAL = 100;
export const WOOD_PER_PROGRESS = 1; // 1 wood delivered -> +2 progress
export const PROGRESS_PER_WOOD = 0.5;
export const FOOD_PER_VILLAGER_PER_SEC = 0.09;

export function createEcon(villagerCount) {
  return {
    food: 40,
    wood: 0,
    monument: 0,
    villagerCount,
    time: 0,
    nextDemandAt: 0,
    nextMilestoneAt: MILESTONE_PERIOD,
    demand: { food: 50, wood: 50, focus: 'wood' },
    roadCapacity: 1, // placeholder: paths raise the concurrent-builder threshold
    milestoneTier: 0,
    stats: { foodHarvested: 0, woodGathered: 0, tasksCompleted: 0, deliveries: 0 },
    outcome: null, // 'win' | 'lose'
  };
}

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// CityRT demand score: runs only on the 30s boundary.
export function updateDemand(econ) {
  const foodNeed = clamp(100 - econ.food * 1.2, 0, 100);
  const woodNeed = clamp((MONUMENT_GOAL - econ.monument) * 1.1, 0, 100);
  econ.demand.food = Math.round(0.6 * foodNeed + 0.4 * 30);
  econ.demand.wood = Math.round(0.6 * woodNeed + 0.4 * 30);
  econ.demand.focus = econ.food < 25 || econ.demand.food > econ.demand.wood + 15 ? 'food' : 'wood';
}

// CityRT milestone: runs only on the 180s boundary; raises road capacity (threshold placeholder).
export function updateMilestone(econ) {
  const ratio = econ.monument / MONUMENT_GOAL;
  econ.milestoneTier = ratio >= 0.75 ? 3 : ratio >= 0.5 ? 2 : ratio >= 0.25 ? 1 : 0;
  econ.roadCapacity = 1 + econ.milestoneTier;
}

export function stepEcon(econ, dt) {
  if (econ.outcome) return;
  econ.time += dt;
  econ.food -= FOOD_PER_VILLAGER_PER_SEC * econ.villagerCount * dt;
  if (econ.time >= econ.nextDemandAt) {
    updateDemand(econ);
    econ.nextDemandAt += DEMAND_PERIOD;
  }
  if (econ.time >= econ.nextMilestoneAt) {
    updateMilestone(econ);
    econ.nextMilestoneAt += MILESTONE_PERIOD;
  }
  if (econ.monument >= MONUMENT_GOAL) econ.outcome = 'win';
  else if (econ.food <= 0) { econ.food = 0; econ.outcome = 'lose'; }
}

export function deliverWood(econ, amount) {
  econ.wood += amount;
  econ.monument = Math.min(MONUMENT_GOAL, econ.monument + amount * PROGRESS_PER_WOOD);
  econ.stats.deliveries++;
}

export function deliverFood(econ, amount) {
  econ.food += amount;
  econ.stats.deliveries++;
}
