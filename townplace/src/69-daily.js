// 69-daily: daily island — one shared seed per Hong Kong calendar
// day, plus a cross-run completion streak. Everyone opening the
// daily link on the same day plays the same island (the seed label
// is the date), so results are comparable and shareable; finishing
// it records the day once and extends the streak. Pure data +
// predicates; 60-ui owns storage (townplace-daily-v1), the
// record-on-outcome hook and the drawer button. Never touches
// econ numbers or the save format; a loaded already-finished
// daily save is seeded silently by 60-ui so it never re-records.
export const DAILY_MAX = 90;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

// Hong Kong calendar date key (YYYY-MM-DD) for a Date. HKT is
// UTC+8 year-round, so a fixed offset is exact — no Intl needed.
export function dateKeyHKT(date) {
  const d = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(d.getTime())) return '';
  return new Date(d.getTime() + 8 * 3600 * 1000).toISOString().slice(0, 10);
}

export function dailySeedFor(dateKey) {
  return DATE_RE.test(dateKey || '') ? `daily-${dateKey.replaceAll('-', '')}` : '';
}

export function isDailySeed(seedLabel, dateKey) {
  const seed = dailySeedFor(dateKey);
  return !!seed && String(seedLabel ?? '') === seed;
}

const num = (v) => (Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);

function cleanDay(raw) {
  if (!raw || !DATE_RE.test(raw.date || '')) return null;
  return { date: raw.date, time: num(raw.time), tasks: num(raw.tasks) };
}

// Tolerant parse: bad JSON / wrong shape / bad dates never throw
// and never invent completions. Newest first, one entry per day.
export function parseDaily(raw) {
  const daily = { days: [] };
  if (!raw) return daily;
  try {
    const data = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!data || !Array.isArray(data.days)) return daily;
    const seen = new Set();
    for (const item of data.days) {
      const day = cleanDay(item);
      if (day && !seen.has(day.date) && daily.days.length < DAILY_MAX) {
        seen.add(day.date);
        daily.days.push(day);
      }
    }
    daily.days.sort((a, b) => b.date.localeCompare(a.date));
  } catch { /* corrupted storage reads as no completions */ }
  return daily;
}

// Record today's completion; returns true when it was new. The
// same day re-polled (or reloaded) never double-records, and a
// faster replay of the same day keeps the better time.
export function recordDaily(daily, dateKey, econ) {
  if (!DATE_RE.test(dateKey || '') || !econ || econ.outcome !== 'win') return false;
  const entry = { date: dateKey, time: num(econ.time), tasks: num(econ.stats?.tasksCompleted) };
  const existing = daily.days.find((d) => d.date === dateKey);
  if (existing) {
    if (entry.time > 0 && (existing.time === 0 || entry.time < existing.time)) {
      existing.time = entry.time;
      existing.tasks = entry.tasks;
      return true;
    }
    return false;
  }
  daily.days.unshift(entry);
  daily.days.sort((a, b) => b.date.localeCompare(a.date));
  if (daily.days.length > DAILY_MAX) daily.days.length = DAILY_MAX;
  return true;
}

const dayMs = (dateKey) => Date.parse(`${dateKey}T00:00:00Z`);

// Consecutive completed days ending today, or yesterday when
// today is still open (the streak is alive until the day ends).
export function dailyStreak(daily, todayKey) {
  if (!DATE_RE.test(todayKey || '')) return 0;
  const done = new Set(daily.days.map((d) => d.date));
  let cursor = dayMs(todayKey);
  if (!done.has(todayKey)) cursor -= 86400000;
  let streak = 0;
  while (done.has(new Date(cursor).toISOString().slice(0, 10))) {
    streak++;
    cursor -= 86400000;
  }
  return streak;
}

export function dailyLine(daily, todayKey) {
  const streak = dailyStreak(daily, todayKey);
  const today = daily.days.find((d) => d.date === todayKey);
  const head = `📅 每日島嶼 ${todayKey}（seed ${dailySeedFor(todayKey)}）`;
  if (!daily.days.length) return `${head}｜尚未完成過，紀念碑完工即記一天`;
  return `${head}｜今日${today ? `已完工 ${today.time}s` : '未完工'}｜連續 ${streak} 天｜累計 ${daily.days.length} 天`;
}
