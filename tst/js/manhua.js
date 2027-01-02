// Page furniture of the Hong Kong manhua look: narration boxes, the
// character card and the speed-line layer. DOM and one 2D canvas, no WebGL.
// Styling is tst/manhua.css, every rule under body.manhua, so ?manhua=0
// gives the old interface back untouched.
//
// The narration and the card are set in a brush Kai cut down to the exact
// characters below (tst/fonts, tools/make_kai_subset.py); changing the copy
// means making the subset again, and tools/test_manhua.mjs says so.
import { MANHUA } from './ink.js';
import { icon } from './icons.js';

export const COPY = {
  narration: ['尖沙咀。海風帶鹽。', '半條街在動工，他剛睡醒。'],
  name: '夢的翅膀',
  rows: [['身分', '江湖人'], ['陣營', '未表態']],
  verse: ['霓虹照骨不照名，', '一翅遮風一翅聽。', '夢裡有人喚歸路，', '醒來還在海邊行。'],
  seal: '夢',
};

const STILL = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const el = (tag, cls, html = '') => { const e = document.createElement(tag); e.className = cls; e.innerHTML = html; return e; };
let boxes = [], card = null, back = null, lines = null;

export function initManhua() {
  if (!MANHUA) return;
  document.body.classList.add('manhua');
  lines = makeLines(); document.body.appendChild(lines.canvas);
  const nar = el('div', 'mh-narration'); nar.setAttribute('aria-live', 'polite');
  boxes = COPY.narration.map((t) => { const b = el('p', 'mh-box'); b.textContent = t; nar.appendChild(b); return b; });
  card = el('section', 'mh-card', `<div class="mh-sheet"></div><div class="mh-emblem">${icon('wing')}</div><div class="mh-words"><h2>${COPY.name}</h2><p class="mh-verse">${COPY.verse.map((v) => `<span>${v}</span>`).join('')}</p></div><dl>${COPY.rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl><b class="mh-seal" aria-hidden="true">${COPY.seal}</b>`);
  card.setAttribute('aria-label', '角色卡'); card.setAttribute('aria-hidden', 'true');
  back = el('button', 'mh-skip'); back.type = 'button';
  document.body.append(nar, card, back);
}
export const backButton = () => back;
// n: how many narration boxes are up (they stack, like captions down a panel)
export function setPage({ playing = false, narration = 0, cardOn = false, word = '跳過' } = {}) {
  if (!card) return;
  document.body.classList.toggle('mh-playing', playing);
  boxes.forEach((b, i) => b.classList.toggle('on', i < narration));
  card.classList.toggle('on', cardOn); card.setAttribute('aria-hidden', String(!cardOn));
  if (back.textContent !== word) back.textContent = word;
}

// ---------- speed lines ----------
// Wedges from the page edge towards a clear middle. Redrawn twelve times a
// second, the rate a hand-inked loop holds, and hidden when nothing is fast.
function makeLines() {
  const canvas = document.createElement('canvas'); canvas.className = 'mh-lines'; canvas.setAttribute('aria-hidden', 'true');
  const g = canvas.getContext('2d'); let shown = false;
  return { canvas, draw(k, cx, cy, clear, count) {
    const on = k > 0.03; if (on !== shown) { shown = on; canvas.style.display = on ? 'block' : 'none'; } if (!on) return;
    const w = Math.ceil(innerWidth * 0.75), h = Math.ceil(innerHeight * 0.75); if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; } else g.clearRect(0, 0, w, h);
    const R = Math.hypot(w, h), ox = w * cx, oy = h * cy;
    for (let i = 0; i < count; i++) {
      const a = (i + Math.random() * 0.9) / count * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), white = Math.random() < 0.34;
      const edge = Math.min(Math.abs((c > 0 ? w - ox : ox) / (c || 1e-6)), Math.abs((s > 0 ? h - oy : oy) / (s || 1e-6)));
      const tip = Math.max(edge * (clear + Math.random() * 0.30 + (1 - k) * 0.22), 1); if (tip >= edge) continue;
      const half = (0.0022 + Math.random() * Math.random() * 0.016) * (0.6 + k * 0.8);
      g.fillStyle = white ? `rgba(255,252,244,${0.78 * k})` : `rgba(16,24,32,${0.92 * k})`;
      g.beginPath(); g.moveTo(ox + c * tip, oy + s * tip); g.lineTo(ox + Math.cos(a - half) * R, oy + Math.sin(a - half) * R); g.lineTo(ox + Math.cos(a + half) * R, oy + Math.sin(a + half) * R); g.fill();
    }
  } };
}
let last = null, v = 0, k = 0, tick = 0, moved = 0;
// pos: where the player is (also in a car); focus: { k, x, y, clear } from the opening, or null
export function updateManhua(dt, pos, focus = null) {
  if (!lines) return;
  if (!last) last = pos.clone();
  const step = pos.distanceTo(last); last.copy(pos);
  if (dt > 0 && step / dt < 140) v += (step / dt - v) * Math.min(1, dt * 5); // a teleport is not speed
  if (!moved && v > 2) { moved = 1; setTimeout(() => document.body.classList.add('mh-moved'), 6000); } // the key list has done its job; it stays in the phone menu
  const want = focus ? focus.k : STILL || v < 8 ? 0 : 0.60 + 0.40 * Math.min(1, (v - 8) / 30);
  k += (want - k) * Math.min(1, dt * (want > k ? 7 : 9));
  tick -= dt; if (tick > 0) return; tick = 1 / 12;
  if (focus && STILL && k > 0.9 * want && lines.still) return; // one still page of focus lines, no flicker
  lines.still = !!focus;
  if (focus) lines.draw(k, focus.x, focus.y, focus.clear, 120); else lines.draw(k, 0.5, 0.52, 0.56, 90);
}
export const pageStats = () => ({ speed: +v.toFixed(1), lines: +k.toFixed(2) });
