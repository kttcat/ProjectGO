// 60-ui: HUD text only.
const SEASON_NAMES = ['春', '夏', '秋', '冬'];
const WEATHER_NAMES = ['晴', '雨', '風'];
export function hudText(seed, econ) {
  return `seed ${seed} | t ${econ.time.toFixed(0)}s | ${SEASON_NAMES[econ.season] ?? ''}·${WEATHER_NAMES[econ.weather] ?? ''} | food ${econ.food.toFixed(0)} | monument ${econ.monument.toFixed(0)}%` +
    ` | tasks ${econ.stats.tasksCompleted}` +
    (econ.outcome ? ` | ${econ.outcome.toUpperCase()}` : '');
}
