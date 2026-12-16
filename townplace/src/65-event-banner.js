// 65-event-banner: visible feedback for seasonal content events.
// Spec (event-feedback ticket, fixed numbers):
// - One banner, top-center under the HUD, pointer-events none so it
//   never blocks touch; shows for EVENT_BANNER_MS then fades out.
// - Text carries the actual resource deltas recorded in econ.lastEvent
//   (post food-cap), never the nominal amounts.
// - Each event shows exactly once: seen-seq seeds from econ.lastEvent
//   at setup, so loading a save never replays an old event.
// - Villager reaction window = banner window (40-gfx reads `active`).
// Rollback: ?noeventbanner=1 (no banner, no reaction).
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

export function setupEventBanner(econ) {
  const off = new URLSearchParams(location.search).get('noeventbanner') === '1';
  const el = document.getElementById('event-banner');
  let seenSeq = econ.lastEvent?.seq || 0;
  let activeUntil = 0;
  // Harness handle: last shown text + visibility, for screenshot checks.
  const state = { shown: '', visible: false, get active() { return performance.now() < activeUntil; } };
  function frame(now) {
    const e = econ.lastEvent;
    if (!off && e && e.seq > seenSeq) {
      seenSeq = e.seq;
      const text = eventBannerText(e);
      if (text && el) {
        el.textContent = text;
        el.classList.add('show');
        state.shown = text;
        state.visible = true;
        activeUntil = now + EVENT_BANNER_MS;
      }
    }
    if (state.visible && now >= activeUntil) {
      el?.classList.remove('show');
      state.visible = false;
    }
    return state.active;
  }
  return { frame, state };
}
