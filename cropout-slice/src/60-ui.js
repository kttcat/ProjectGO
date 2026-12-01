// 60-ui: HUD text only.
export function hudText(seed, econ) {
  return `seed ${seed} | t ${econ.time.toFixed(0)}s | food ${econ.food.toFixed(0)} | monument ${econ.monument.toFixed(0)}%` +
    ` | tasks ${econ.stats.tasksCompleted}` +
    (econ.outcome ? ` | ${econ.outcome.toUpperCase()}` : '');
}
