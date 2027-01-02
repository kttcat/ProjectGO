// Fast travel: compass button / M key opens a landmark panel; tap a POI to
// teleport there. POIs are the check-in landmarks (quest.js
// CHECKIN_POIS, manifest-overridable), so the panel always matches
// 探索進度. Optional entry, never forced (skippable-guidance rule).
// Rollback: ?nofasttravel=1
import { charPos, modelCenter } from './state.js';
import { checkinState } from './quest.js';
import { label } from './icons.js';

let ctx = null, panel = null;

export function rawToScene(raw, center) {
  return { x: raw[0] - center.x, z: raw[1] - center.z };
}
export function poiDistance(poi, pos, center) {
  const t = rawToScene(poi.raw, center);
  return Math.hypot(pos.x - t.x, pos.z - t.z);
}
export function formatDist(m) {
  if (!Number.isFinite(m)) return '—';
  return m < 1000 ? `${Math.round(m)}m` : `${(m / 1000).toFixed(1)}km`;
}
export function sortByDistance(pois, pos, center) {
  return pois
    .map((p) => ({ ...p, dist: poiDistance(p, pos, center) }))
    .sort((a, b) => a.dist - b.dist);
}

function closePanel() {
  if (panel) { panel.remove(); panel = null; }
}

function openPanel() {
  closePanel();
  panel = document.createElement('div');
  panel.id = 'fastTravelPanel';
  panel.style.cssText = 'position:fixed;right:12px;bottom:204px;z-index:61;width:min(260px,calc(100vw - 24px));background:rgba(10,14,20,.82);color:#fff;border:1px solid rgba(255,255,255,.3);border-radius:14px;padding:10px;font-size:15px';
  const title = document.createElement('div');
  label(title, 'compass', '快速傳送');
  title.style.cssText = 'font-weight:700;margin:2px 4px 8px';
  panel.appendChild(title);
  for (const poi of sortByDistance(checkinState(), charPos, modelCenter)) {
    const row = document.createElement('button');
    row.style.cssText = 'display:flex;justify-content:space-between;gap:8px;width:100%;padding:10px;margin:4px 0;border:0;border-radius:10px;background:rgba(255,255,255,.1);color:#fff;font-size:15px;cursor:pointer;text-align:left';
    const left = document.createElement('span');
    left.textContent = `${poi.done ? '✓' : '○'} ${poi.name}`;
    const right = document.createElement('span');
    right.textContent = formatDist(poi.dist);
    right.style.opacity = '.75';
    row.append(left, right);
    row.addEventListener('click', () => {
      const t = rawToScene(poi.raw, modelCenter);
      ctx.teleport(t.x, t.z);
      closePanel();
      ctx.showToast && ctx.showToast(poi.name);
    });
    panel.appendChild(row);
  }
  const hint = document.createElement('div');
  hint.textContent = '再按一次或按 M 關閉';
  hint.style.cssText = 'opacity:.6;font-size:12px;margin:6px 4px 2px';
  panel.appendChild(hint);
  document.body.appendChild(panel);
}

export function initFastTravel(deps) {
  if (new URLSearchParams(location.search).has('nofasttravel')) return;
  ctx = deps;
  const btn = document.createElement('button');
  btn.id = 'fastTravelBtn'; label(btn, 'compass');
  btn.title = '快速傳送 (M)'; btn.setAttribute('aria-label', '快速傳送');
  btn.style.cssText = 'position:fixed;right:12px;bottom:148px;z-index:60;width:44px;height:44px;border-radius:50%;font-size:20px;background:rgba(10,14,20,.55);color:#fff;border:1px solid rgba(255,255,255,.35);cursor:pointer';
  btn.addEventListener('click', () => (panel ? closePanel() : openPanel()));
  document.body.appendChild(btn);
  addEventListener('keydown', (e) => {
    // Same guards as compass.js KeyC: holding M must not flicker the
    // panel at key-repeat rate, Alt+M / typing in an editable field
    // is not the toggle.
    if (e.code === 'KeyM' && !e.repeat && !e.metaKey && !e.ctrlKey && !e.altKey &&
        !/INPUT|TEXTAREA/.test(document.activeElement?.tagName || '') &&
        !document.activeElement?.isContentEditable) {
      panel ? closePanel() : openPanel();
    } else if (e.code === 'Escape') closePanel();
  });
}
