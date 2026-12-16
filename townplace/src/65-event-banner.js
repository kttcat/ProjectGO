// 65-event-banner: visible feedback for seasonal content events and
// new-villager joins.
// Spec (event-feedback + join-feedback tickets, fixed numbers):
// - One banner, top-center under the HUD, pointer-events none so it
//   never blocks touch; shows for EVENT_BANNER_MS then fades out.
// - Event text carries the actual resource deltas recorded in
//   econ.lastEvent (post food-cap), never the nominal amounts.
// - Join text carries name/role from econ.lastJoin.
// - Each record shows exactly once: seen-seqs seed from econ at
//   setup, so loading a save never replays an old event or join.
// - Event and join boundaries can coincide (both 180s cadence), so
//   texts queue and show sequentially, EVENT_BANNER_MS each.
// - Villager reaction window = banner window (40-gfx reads `active`
//   and `kind`; join kind makes the newcomer hop higher).
// Rollback: ?noeventbanner=1 (no banner, no reaction; the shore
// walk-in spawn in 30-ai is logic and stays).
export const EVENT_BANNER_MS = 6000;

const EVENT_TEXT = {
  festival: (e) => `🎉 豐收節！${e.food > 0 ? `糧食 +${e.food}` : '全村慶祝'}`,
  merchant: (e) => `🧺 商人來了：木材 ${e.wood}，糧食 +${e.food}`,
  workshop: (e) => `🔨 工坊趕工：木材 +${e.wood}`,
  spirit: () => '👻 遇神了！祝福度提升',
};

export function eventBannerText(e) {
  return EVENT_TEXT[e?.kind]?.(e) ?? '';
}

export function joinBannerText(j) {
  return j?.name ? `👋 新村民加入：${j.name}（${j.role || '村民'}）` : '';
}

export function setupEventBanner(econ) {
  const off = new URLSearchParams(location.search).get('noeventbanner') === '1';
  const el = document.getElementById('event-banner');
  let seenEventSeq = econ.lastEvent?.seq || 0;
  let seenJoinSeq = econ.lastJoin?.seq || 0;
  let activeUntil = 0;
  const queue = [];
  // Harness handle: last shown text + visibility, for screenshot checks.
  const state = { shown: '', visible: false, kind: '', get active() { return performance.now() < activeUntil; } };
  function frame(now) {
    if (!off) {
      const e = econ.lastEvent;
      if (e && e.seq > seenEventSeq) {
        seenEventSeq = e.seq;
        const text = eventBannerText(e);
        if (text) queue.push({ text, kind: e.kind });
      }
      const j = econ.lastJoin;
      if (j && j.seq > seenJoinSeq) {
        seenJoinSeq = j.seq;
        const text = joinBannerText(j);
        if (text) queue.push({ text, kind: 'join' });
      }
    }
    if (now >= activeUntil && queue.length && el) {
      const next = queue.shift();
      el.textContent = next.text;
      el.classList.add('show');
      state.shown = next.text;
      state.kind = next.kind;
      state.visible = true;
      activeUntil = now + EVENT_BANNER_MS;
    }
    if (state.visible && now >= activeUntil) {
      el?.classList.remove('show');
      state.visible = false;
      state.kind = '';
    }
    return state.active;
  }
  return { frame, state };
}
