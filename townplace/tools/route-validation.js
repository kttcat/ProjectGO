// Route tradeoff validation: seeds 1-20 x {none, harbor, workshop}.
// Simple player policy: accept the route as soon as it is ready; the
// workshop policy first orders the woodshop (12 wood), then accepts the
// commission, then orders one more building so prefab charges are spent.
import { createIsland } from '../src/10-island.js';
import { createEcon, stepEcon, orderBuild, acceptCommission, commissionReady } from '../src/20-econ.js';
import { createVillagers, stepWorld } from '../src/30-ai.js';

const MAX_TIME = 1800, DT = 0.5;

function run(seed, route) {
  const island = createIsland(seed);
  const villagers = createVillagers(5, island.center);
  const econ = createEcon(villagers.length, island);
  let acceptAt = null, minFood = econ.food, orderedAfter = false;
  while (!econ.outcome && econ.time < MAX_TIME) {
    if (route === 'workshop' && !econ.built?.woodshop && !econ.buildOrder && econ.wood >= 17 && econ.food >= 40) {
      orderBuild(econ, 'woodshop');
    }
    if (route !== 'none' && route !== 'farm' && !econ.commission && !commissionReady(econ, route)) {
      if (acceptCommission(econ, route)) acceptAt = econ.time;
    }
    // Every policy builds one farm when it can afford it, so route
    // differences are not confounded by farm access.
    if (!orderedAfter && !econ.buildOrder && econ.wood >= 12 && (route !== 'workshop' || econ.commission)) {
      orderedAfter = orderBuild(econ, 'farm');
    }
    stepWorld(island, econ, villagers, DT);
    stepEcon(econ, DT);
    if (econ.food < minFood) minFood = econ.food;
  }
  return { outcome: econ.outcome ?? 'timeout', time: econ.time, acceptAt, minFood, trust: econ.trust || 0, prefabLeft: econ.prefabCharges || 0 };
}

let failures = 0;
for (const route of ['none', 'harbor', 'workshop', 'farm']) {
  let wins = 0, losses = 0, timeouts = 0, winTime = 0, endTime = 0, accepts = 0, acceptTime = 0, minFoodSum = 0;
  for (let seed = 1; seed <= 20; seed++) {
    const r = run(seed, route);
    if (r.outcome === 'win') { wins++; winTime += r.time; }
    else if (r.outcome === 'lose') losses++;
    else timeouts++;
    endTime += r.time; minFoodSum += r.minFood;
    if (r.acceptAt !== null) { accepts++; acceptTime += r.acceptAt; }
    console.log(`${route} seed ${seed}: ${r.outcome} t=${r.time.toFixed(0)} accept=${r.acceptAt === null ? '-' : r.acceptAt.toFixed(0)} minFood=${r.minFood.toFixed(1)} prefabLeft=${r.prefabLeft}`);
  }
  if (losses > 0 || timeouts > 0) failures++;
  console.log(`== ${route}: wins=${wins} losses=${losses} timeouts=${timeouts} avgWinT=${wins ? (winTime / wins).toFixed(0) : '-'} avgEndT=${(endTime / 20).toFixed(0)} accepts=${accepts} avgAcceptT=${accepts ? (acceptTime / accepts).toFixed(0) : '-'} avgMinFood=${(minFoodSum / 20).toFixed(1)}`);
}

if (failures > 0) { console.error(`route-validation: ${failures} route(s) with losses/timeouts`); process.exit(1); }
console.log('route-validation: PASS');
