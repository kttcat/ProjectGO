// Headless acceptance: seeds 1-20. Run: node tools/test.js
import { createIsland } from '../src/10-island.js';
import { createEcon, stepEcon, buildPass } from '../src/20-econ.js';
import { createVillagers, stepWorld } from '../src/30-ai.js';

const MAX_TIME = 1800;
const DT = 0.5;
let wins = 0, losses = 0, timeouts = 0, failures = 0;

// Cap gate unit check: insufficient road capacity must block building.
{
  const island = createIsland(1);
  const econ = createEcon(5, island);
  econ.monumentPermit = true;
  econ.wood = 50;
  econ.roadCapacity = 0;
  buildPass(econ);
  if (econ.monument !== 0) { console.log('FAIL: cap gate did not block building'); failures++; }
  econ.roadCapacity = 4;
  buildPass(econ);
  if (econ.monument <= 0) { console.log('FAIL: cap gate blocked valid building'); failures++; }
}

for (let seed = 1; seed <= 20; seed++) {
  const island = createIsland(seed);
  const villagers = createVillagers(5, island.center);
  const econ = createEcon(villagers.length, island);
  let lastDemand = JSON.stringify(econ.demand);
  let lastMilestoneRuns = 0;
  let boundaryOk = true;
  while (!econ.outcome && econ.time < MAX_TIME) {
    stepWorld(island, econ, villagers, DT);
    stepEcon(econ, DT);
    const d = JSON.stringify(econ.demand);
    if (d !== lastDemand) {
      if (Math.abs(econ.time % 30) > DT) boundaryOk = false;
      lastDemand = d;
    }
    if (econ.milestoneRuns !== lastMilestoneRuns) {
      if (Math.abs(econ.time % 180) > DT) boundaryOk = false;
      lastMilestoneRuns = econ.milestoneRuns;
    }
  }
  const loopClosed = econ.stats.tasksCompleted > 0 && econ.stats.woodGathered > 0 && econ.stats.foodHarvested > 0;
  const milestoneRan = econ.milestoneRuns >= 1 && (econ.outcome !== 'win' || econ.monumentPermit);
  // Ticket 4: stage changes only on 180s boundaries, spaced at least one cycle.
  let stageOk = true;
  for (let i = 0; i < econ.stageChanges.length; i++) {
    if (Math.abs(econ.stageChanges[i] % 180) > DT) stageOk = false;
    if (i > 0 && econ.stageChanges[i] - econ.stageChanges[i - 1] < 180 - DT) stageOk = false;
  }
  const sane = Number.isFinite(econ.food) && Number.isFinite(econ.monument);
  const ok = loopClosed && sane && boundaryOk && milestoneRan && stageOk;
  if (!ok) failures++;
  if (econ.outcome === 'win') wins++;
  else if (econ.outcome === 'lose') losses++;
  else timeouts++;
  console.log(
    `seed ${seed}: ${econ.outcome ?? 'timeout'} t=${econ.time.toFixed(0)}s food=${econ.food.toFixed(1)} ` +
    `monument=${econ.monument} tasks=${econ.stats.tasksCompleted} wood=${econ.stats.woodGathered} foodH=${econ.stats.foodHarvested} ms=${econ.milestoneRuns}` +
    (ok ? '' : '  <-- FAIL')
  );
}

console.log(`\nwins=${wins} losses=${losses} timeouts=${timeouts} failures=${failures}`);
if (failures > 0 || wins === 0) process.exit(1);
console.log('PASS: loop closes, milestone layer runs, demand/milestone/stage respect boundaries, cap gate holds');
