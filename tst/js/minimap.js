// OSM minimap trial (uyu 2026-12-25): canvas roads from osm-full.json
// (one tile), player arrow, north-up. ?minimap=0 rolls back.
// Data (c) OpenStreetMap contributors, ODbL 1.0.
import { modelCenter, charPos, charYaw } from './state.js';

export function initMinimap() {
  if (new URLSearchParams(location.search).get('minimap') === '0') return;
  if (document.getElementById('minimap')) return; // one poller only
  const box = document.createElement('div');
  box.id = 'minimap';
  box.style.cssText = 'position:fixed;left:max(12px,env(safe-area-inset-left));top:calc(64px + env(safe-area-inset-top));z-index:9;background:rgba(10,14,20,0.55);border:1px solid rgba(255,255,255,0.25);border-radius:8px;padding:4px;pointer-events:none';
  const cv = document.createElement('canvas');
  cv.width = cv.height = 150;
  const credit = document.createElement('div');
  credit.textContent = '© OpenStreetMap contributors';
  credit.style.cssText = 'color:rgba(255,255,255,0.75);font-size:8px;text-align:right';
  box.append(cv, credit);
  document.body.append(box);
  const ctx = cv.getContext('2d');
  let data = null;
  fetch('osm-full.json').then(r => { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(d => { data = d; })
    .catch(() => { clearInterval(timer); box.remove(); });
  const W = { motorway: 3, trunk: 3, primary: 2.5, secondary: 2, tertiary: 1.5 };
  const timer = setInterval(() => {
    if (!data || !modelCenter) return;
    const [x0, z0, x1, z1] = data.rectRaw;
    const s = 150 / Math.max(x1 - x0, z1 - z0);
    const px = x => (x - x0) * s, pz = z => (z - z0) * s;
    ctx.clearRect(0, 0, 150, 150);
    for (const w of data.ways) {
      ctx.strokeStyle = w.layer > 0 ? 'rgba(251,191,36,0.9)' : 'rgba(226,232,240,0.75)';
      ctx.lineWidth = W[w.hw] || 1;
      ctx.beginPath();
      w.refs.forEach((id, i) => {
        const n = data.nodes[id]; if (!n) return;
        i ? ctx.lineTo(px(n[0]), pz(n[1])) : ctx.moveTo(px(n[0]), pz(n[1]));
      });
      ctx.stroke();
    }
    const cx = px(charPos.x + modelCenter.x), cy = pz(charPos.z + modelCenter.z);
    ctx.save(); ctx.translate(cx, cy); ctx.rotate(-charYaw);
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath(); ctx.moveTo(0, -7); ctx.lineTo(5, 6); ctx.lineTo(-5, 6); ctx.closePath(); ctx.fill();
    ctx.restore();
    ctx.fillStyle = '#fff'; ctx.font = 'bold 10px sans-serif'; ctx.fillText('N', 140, 12);
  }, 250);
}
