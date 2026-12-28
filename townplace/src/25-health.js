// 25-health: optional health-input bonuses (pure logic).
// Default off: no health input => every bonus is zero and the headless
// seeds 1-20 balance is unchanged. Health data is local only (see the
// shrine design draft): it never enters win/lose, never uploads, and
// only today's input is active.
export const HEALTH_STORAGE_KEY = 'townplace_health';
export const HEALTH_PARAM = 'health';

export function todayString(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

// Validate one health payload (object or JSON string). Every field is
// optional; a missing field means that track is inactive. Out-of-range
// values are dropped, never clamped into an effect; a payload with no
// usable field at all is rejected (null).
export function parseHealthInput(raw) {
  let obj = raw;
  if (typeof raw === 'string') {
    try { obj = JSON.parse(raw); } catch { return null; }
  }
  if (!obj || typeof obj !== 'object') return null;
  const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
  const out = { date: null, steps: null, exerciseMinutes: null, sleepHours: null, restingHeartRate: null, consecutiveActiveDays: null };
  if (typeof obj.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(obj.date)) out.date = obj.date;
  if (isNum(obj.steps) && obj.steps >= 0 && obj.steps <= 100000) out.steps = Math.floor(obj.steps);
  if (isNum(obj.exerciseMinutes) && obj.exerciseMinutes >= 0 && obj.exerciseMinutes <= 600) out.exerciseMinutes = Math.floor(obj.exerciseMinutes);
  if (isNum(obj.sleepHours) && obj.sleepHours >= 0 && obj.sleepHours <= 24) out.sleepHours = obj.sleepHours;
  if (isNum(obj.restingHeartRate) && obj.restingHeartRate >= 30 && obj.restingHeartRate <= 220) out.restingHeartRate = Math.round(obj.restingHeartRate);
  if (isNum(obj.consecutiveActiveDays) && obj.consecutiveActiveDays >= 0 && obj.consecutiveActiveDays <= 365) out.consecutiveActiveDays = Math.floor(obj.consecutiveActiveDays);
  if (Object.values(out).every((v) => v === null)) return null;
  return out;
}

// Only today's input is active; anything else (or nothing) is off.
export function isHealthActive(health, today = todayString()) {
  return !!health && health.date === today &&
    (health.steps !== null || health.exerciseMinutes !== null ||
      health.sleepHours !== null || health.restingHeartRate != null ||
      health.consecutiveActiveDays !== null);
}

// Steps -> move speed: +2% per 1,000 steps, capped at +10%.
export function healthSpeedBonus(econ) {
  const h = econ.health;
  if (!isHealthActive(h)) return 0;
  return Math.min(0.10, Math.floor((h.steps || 0) / 1000) * 0.02);
}

// Exercise minutes -> work time: -5% per 30 minutes, capped at -15%.
export function healthWorkBonus(econ) {
  const h = econ.health;
  if (!isHealthActive(h)) return 0;
  return Math.min(0.15, Math.floor((h.exerciseMinutes || 0) / 30) * 0.05);
}

// Sleep >= 7h -> food use -5% for the day.
export function healthFoodUseBonus(econ) {
  const h = econ.health;
  if (!isHealthActive(h)) return 0;
  return (h.sleepHours !== null && h.sleepHours >= 7) ? 0.05 : 0;
}

// 3+ consecutive active days unlocks one shrine bond line (display only).
export function healthBondUnlocked(econ) {
  const h = econ.health;
  return isHealthActive(h) && (h.consecutiveActiveDays || 0) >= 3;
}

// Store a validated, active input on the econ. A 7-day streak grants
// trust +1 once per game. Returns false when nothing was stored.
export function applyHealth(econ, health) {
  if (!isHealthActive(health)) return false;
  econ.health = health;
  if ((health.consecutiveActiveDays || 0) >= 7 && !econ.healthTrustGiven) {
    econ.trust = (econ.trust || 0) + 1;
    econ.healthTrustGiven = true;
  }
  return true;
}

// One HUD line, or '' when inactive. Resting heart rate is display only.
export function healthLine(econ) {
  const h = econ.health;
  if (!isHealthActive(h)) return '';
  const parts = [];
  const sp = healthSpeedBonus(econ);
  if (sp > 0) parts.push(`步數 ${h.steps}（移速+${Math.round(sp * 100)}%）`);
  const wk = healthWorkBonus(econ);
  if (wk > 0) parts.push(`運動 ${h.exerciseMinutes}分（工作-${Math.round(wk * 100)}%）`);
  if (healthFoodUseBonus(econ) > 0) parts.push(`睡眠 ${h.sleepHours}h（糧耗-5%）`);
  if ((h.consecutiveActiveDays || 0) >= 3) parts.push(`連續 ${h.consecutiveActiveDays} 天（羈絆）`);
  if (h.restingHeartRate != null) parts.push(`靜止心率 ${h.restingHeartRate}`);
  return parts.length ? '健康：' + parts.join('・') : '';
}
