// 68-journal: island journal — persistent run history (cross-run).
// Before this, a finished run left only the one-line summaryText:
// no record of past islands, no fastest-win to beat. Pure data +
// predicates; 60-ui owns storage (townplace-journal-v1), the
// record-on-outcome hook and the drawer button. Recording never
// touches econ numbers; a loaded already-finished save is seeded
// silently by 60-ui so it never re-records.
export const JOURNAL_MAX = 20;
const OUTCOMES = new Set(['win', 'fulfilled', 'ended']);
export const OUTCOME_LABELS = { win: '🏛 紀念碑完工', fulfilled: '⛩️ 滿願', ended: '🌾 造訪結束' };

const num = (v) => (Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);

// One journal entry from a finished econ; null while the run is
// still going, so callers can poll every refresh safely.
export function entryFromEcon(econ, seedLabel, nowIso) {
  if (!econ || !OUTCOMES.has(econ.outcome)) return null;
  return {
    outcome: econ.outcome,
    seed: String(seedLabel ?? '').slice(0, 40),
    time: num(econ.time),
    tasks: num(econ.stats?.tasksCompleted),
    food: num(econ.stats?.foodHarvested),
    wood: num(econ.stats?.woodGathered),
    villagers: num(econ.villagerCount),
    at: typeof nowIso === 'string' ? nowIso : '',
  };
}

function cleanEntry(raw) {
  if (!raw || !OUTCOMES.has(raw.outcome)) return null;
  return {
    outcome: raw.outcome,
    seed: String(raw.seed ?? '').slice(0, 40),
    time: num(raw.time),
    tasks: num(raw.tasks),
    food: num(raw.food),
    wood: num(raw.wood),
    villagers: num(raw.villagers),
    at: typeof raw.at === 'string' ? raw.at.slice(0, 40) : '',
  };
}

// Tolerant parse: bad JSON / wrong shape / unknown outcomes never
// throw and never invent entries. Newest first, capped.
export function parseJournal(raw) {
  const journal = { entries: [] };
  if (!raw) return journal;
  try {
    const data = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!data || !Array.isArray(data.entries)) return journal;
    for (const item of data.entries) {
      const entry = cleanEntry(item);
      if (entry && journal.entries.length < JOURNAL_MAX) journal.entries.push(entry);
    }
  } catch { /* corrupted storage reads as an empty journal */ }
  return journal;
}

const fingerprint = (e) => [e.outcome, e.seed, e.time, e.tasks, e.food, e.wood].join('|');

// Prepend a finished run; returns true when it was new. The same
// finish re-polled (or reloaded) never double-records.
export function recordEntry(journal, entry) {
  const clean = cleanEntry(entry);
  if (!clean) return false;
  if (journal.entries.some((e) => fingerprint(e) === fingerprint(clean))) return false;
  journal.entries.unshift(clean);
  if (journal.entries.length > JOURNAL_MAX) journal.entries.length = JOURNAL_MAX;
  return true;
}

export function journalStats(journal) {
  const wins = journal.entries.filter((e) => e.outcome === 'win');
  return {
    runs: journal.entries.length,
    wins: wins.length,
    fastestWin: wins.length ? Math.min(...wins.map((e) => e.time)) : null,
    mostTasks: journal.entries.length ? Math.max(...journal.entries.map((e) => e.tasks)) : 0,
  };
}

export function journalLine(journal) {
  const s = journalStats(journal);
  if (!s.runs) return '📖 島嶼日誌：尚未有結算紀錄，紀念碑完工後會記在這裡';
  const head = `📖 島嶼日誌 ${s.runs} 局｜完工 ${s.wins}` +
    (s.fastestWin !== null ? `｜最快完工 ${s.fastestWin}s` : '') +
    `｜單局最多任務 ${s.mostTasks}`;
  const recent = journal.entries.slice(0, 3)
    .map((e) => `${OUTCOME_LABELS[e.outcome]} seed ${e.seed || '?'} ${e.time}s 任務${e.tasks}`)
    .join('；');
  return `${head}｜最近：${recent}`;
}
