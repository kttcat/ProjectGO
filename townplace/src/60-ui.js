// 60-ui: HUD text only.
const SEASON_NAMES = ['春', '夏', '秋', '冬'];
const WEATHER_NAMES = ['晴', '雨', '風'];
export function hudText(seed, econ) {
  return `seed ${seed} | t ${econ.time.toFixed(0)}s | ${SEASON_NAMES[econ.season] ?? ''}·${WEATHER_NAMES[econ.weather] ?? ''} | food ${econ.food.toFixed(0)} | monument ${econ.monument.toFixed(0)}%` +
    ` | tasks ${econ.stats.tasksCompleted} | 指令 ${{ none: '無', food: '食物', wood: '木材', build: '建造' }[econ.order] ?? '無'} (F/W/B/N)` +
    (econ.event === 'festival' ? ' | 🎉豐收節' : '') +
    (econ.outcome ? ` | ${econ.outcome.toUpperCase()}` : '');
}
