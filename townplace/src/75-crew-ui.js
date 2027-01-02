// 75-crew-ui: the page around the net mender. A comic page: one ruled
// picture, and his words on the paper beside or below it. Plain DOM, so
// text stays sharp and readable aloud. Knows nothing of the story.
import { CARD, FOLK, HAUL, NET, STORY, TAKE, VOICE } from './72-crew-net.js';

const CSS = `
body.crew { background:#f1e5ca; }
body.crew > #hud, body.crew > #console, body.crew > #event-banner { display:none !important; }
#crew { --ink:#141826; --paper:#f3e8cf; --white:#fffaf0; --brick:#b8452a; --ochre:#e6ae3a; --pink:#f7cdd2; --mint:#c3e6d8; --dim:#4a4a52; --l:max(12px, env(safe-area-inset-left)); --r:max(12px, env(safe-area-inset-right)); --b:max(10px, env(safe-area-inset-bottom));
  position:fixed; inset:0; overflow:hidden; color:var(--ink); font-family:"PingFang TC","Noto Sans TC","Noto Sans CJK TC","Microsoft JhengHei",system-ui,sans-serif; font-size:17px; line-height:1.6; }
#crew canvas.stage { position:absolute; inset:0; width:100%; height:100%; display:block; touch-action:none; }
:where(#crew) :where(button) { font:inherit; color:inherit; cursor:pointer; touch-action:manipulation; -webkit-tap-highlight-color:transparent; }
#crew [hidden] { display:none !important; }
#crew :focus-visible { outline:3px solid var(--brick); outline-offset:2px; }
.c-pic { position:absolute; pointer-events:none; }
.c-head { position:absolute; left:12px; top:12px; display:flex; flex-direction:column; align-items:flex-start; }
.c-head b { background:var(--ochre); border:2.5px solid var(--ink); font-size:20px; line-height:1.2; font-weight:900; padding:5px 12px; }
.c-head span { margin-top:-2.5px; background:var(--paper); border:2.5px solid var(--ink); font-size:14px; font-weight:700; line-height:1.3; padding:4px 10px; }
.c-tools { position:absolute; right:12px; top:12px; display:flex; gap:6px; pointer-events:auto; }
.c-tools button, .c-tools a { min-width:44px; min-height:44px; padding:0 10px; display:grid; place-items:center; box-sizing:border-box; background:var(--paper); border:2.5px solid var(--ink); font-size:14px; font-weight:700; color:var(--ink); text-decoration:none; }
.c-count { position:absolute; left:0; right:0; bottom:14px; display:flex; justify-content:center; gap:7px; }
.c-count i { width:36px; height:36px; display:grid; place-items:center; box-sizing:border-box; border-radius:50%; border:2.5px solid var(--ink); background:rgba(20,24,38,.55); color:transparent; font-style:normal; font-weight:900; font-size:19px; line-height:1; } .c-count i.on { background:var(--k); color:var(--ink); }
.c-dock { position:absolute; display:flex; flex-direction:column; box-sizing:border-box; padding:10px var(--r) var(--b) var(--l); gap:10px; }
.c-dock.side { padding:16px var(--r) max(14px, env(safe-area-inset-bottom)) 16px; }
.c-body { flex:1 1 auto; min-height:0; overflow-y:auto; overscroll-behavior:contain; display:flex; flex-direction:column; }
.c-say { flex:1 0 auto; text-align:left; background:none; border:0; padding:2px 4px; display:flex; flex-direction:column; align-items:flex-start; width:100%; cursor:pointer; } .side .c-say { justify-content:flex-end; }
.c-say em { display:inline-block; font-style:normal; font-weight:900; font-size:15px; line-height:1.3; padding:2px 9px; margin-bottom:5px; border:2.5px solid var(--ink); background:var(--k, var(--ochre)); }
.c-say p { margin:0; font-size:19px; line-height:1.6; font-weight:600; min-height:3.2em; text-wrap:pretty; } .c-say.cap p { font-weight:500; }
.c-say p span { opacity:0; } .c-say u { align-self:flex-end; text-decoration:none; font-size:14px; font-weight:800; color:var(--brick); line-height:1.3; margin-top:4px; }
.c-btns { display:flex; flex-wrap:wrap; gap:8px; } .c-btns:empty { display:none; }
.c-btns button { flex:1 1 auto; white-space:nowrap; min-height:50px; padding:7px 10px; background:var(--white); border:2.5px solid var(--ink); font-weight:800; font-size:16px; line-height:1.3; } .c-btns button.main { background:var(--brick); color:#fff7e6; } .c-btns button.quiet { flex:0 1 auto; margin-left:auto; min-height:44px; padding:4px 16px; background:none; border-color:rgba(20,24,38,.4); font-size:15px; } .c-btns button small { display:block; font-size:13px; font-weight:600; } .c-btns button[aria-pressed=true] { background:var(--mint); } .c-btns.stack { flex-direction:column; } .c-btns.stack button { flex:none; white-space:normal; text-align:left; padding-left:14px; } .c-btns button:disabled { opacity:.5; }
.c-tabs { display:flex; gap:0; } .c-tabs button { flex:1; min-height:48px; padding:0 4px; background:var(--white); border:2.5px solid var(--ink); margin-left:-2.5px; font-weight:800; font-size:16px; } .c-tabs button:first-child { margin-left:0; } .c-tabs button[aria-selected=true] { background:var(--ochre); }
.c-file { padding:0 4px 8px; } .c-file h2 { font-size:20px; line-height:1.3; font-weight:900; margin:20px 0 6px; } .c-file h2:first-child { margin-top:2px; } .c-file p { margin:0 0 8px; text-wrap:pretty; } .c-file .big { font-size:22px; line-height:1.4; font-weight:900; margin:0 0 4px; } .c-file .fine, .c-fine { font-size:14px; color:var(--dim); line-height:1.5; margin:0; }
.c-file dl { margin:0; display:grid; grid-template-columns:auto 1fr; gap:6px 12px; } .c-file dt { font-weight:900; white-space:nowrap; } .c-file dd { margin:0; }
.c-tie { display:flex; gap:10px; align-items:flex-start; padding:8px 0; border-top:2px solid rgba(20,24,38,.16); } .c-tie b { flex:none; min-width:52px; box-sizing:border-box; text-align:center; background:var(--k); border:2.5px solid var(--ink); font-size:15px; line-height:1.3; padding:2px 6px; margin-top:2px; }
.c-line { display:block; width:100%; text-align:left; background:none; border:0; border-top:2px solid rgba(20,24,38,.16); padding:9px 0; min-height:44px; } .c-line b { display:block; font-weight:800; line-height:1.45; } .c-line span { display:block; font-size:14px; line-height:1.45; color:var(--dim); } .c-line:hover b { color:var(--brick); }
.c-ring { position:absolute; inset:0; pointer-events:auto; touch-action:none; } .c-ring svg { position:absolute; inset:0; width:100%; height:100%; overflow:visible; }
.c-ring button { position:absolute; transform:translate(-50%,-50%); min-width:66px; min-height:52px; padding:4px 8px; background:var(--k); border:3px solid var(--ink); font-weight:900; font-size:18px; line-height:1.15; touch-action:none; } .c-ring button small { display:block; font-size:12px; font-weight:700; } .c-ring button.sel { outline:4px solid var(--white); outline-offset:1px; } .c-ring button.can { box-shadow:0 0 0 4px rgba(255,250,240,.55); }
.c-ring path.go { stroke-dasharray:10 14; animation:c-run 1s linear infinite; } @keyframes c-run { to { stroke-dashoffset:-24; } }
.c-plate { position:relative; flex:none; width:min(400px, 100%); margin:4px auto 0; } .c-card { position:absolute; left:50%; bottom:14px; width:min(440px, calc(100% - 24px)); transform:translateX(-50%); animation:c-in .34s steps(4) both; } @keyframes c-in { from { opacity:0; transform:translate(-50%, 26px) rotate(1.4deg); } }
.c-card svg, .c-plate svg { display:block; width:100%; height:auto; overflow:visible; } .c-card div, .c-plate div { position:absolute; left:15%; right:13%; top:21%; bottom:15%; display:flex; flex-direction:column; justify-content:center; text-align:center; } .c-card strong, .c-plate strong { font-size:clamp(34px, 11vmin, 52px); line-height:1.05; font-weight:900; letter-spacing:.06em; } .c-card span, .c-plate span { font-size:14px; font-weight:800; line-height:1.4; } .c-card q, .c-plate q { quotes:none; font-size:15px; font-weight:700; line-height:1.45; margin-top:4px; } .c-card q i, .c-plate q i { display:block; font-style:normal; }
.c-fx { position:absolute; left:50%; top:40%; transform:translate(-50%,-50%) rotate(-7deg); font-size:clamp(64px, 20vmin, 150px); line-height:1; font-weight:900; letter-spacing:-.04em; white-space:nowrap; color:#ffd25a; -webkit-text-stroke:.16em var(--ink); paint-order:stroke fill; animation:c-pop .9s steps(9) both; } @keyframes c-pop { 0% { opacity:0; scale:.4; } 14% { opacity:1; scale:1.14; } 26% { scale:1; } 78% { opacity:1; } 100% { opacity:0; scale:1.08; } }
.c-marks { position:absolute; inset:0; } .c-marks span { position:absolute; transform:translate(0,-50%); font-size:13px; font-weight:800; line-height:1.25; background:var(--white); border:2px solid var(--ink); padding:1px 7px; white-space:nowrap; } .c-marks span.v { transform:translate(-50%,0); background:var(--ochre); }
@media (min-width:1000px) and (min-height:620px) { .c-say p { font-size:22px; } }
@media (max-width:360px) { .c-say p { font-size:18px; } .c-tabs button { font-size:15px; } }
@media (max-height:430px) { .c-say p { font-size:17px; line-height:1.5; min-height:0; } .c-btns button { min-height:44px; } .c-tabs button { min-height:44px; } .c-dock.side { padding-top:10px; gap:8px; } .c-ring button { min-height:46px; font-size:16px; } .c-count i { width:30px; height:30px; font-size:16px; } .c-card { width:min(330px, calc(100% - 20px)); } .c-card strong { font-size:32px; } .c-card q { font-size:13px; } }
@media (prefers-reduced-motion: reduce) { .c-card, .c-fx, .c-ring path.go { animation:none; } }
`;
const el = (tag, cls = '', text = '') => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
const NS = 'http://www.w3.org/2000/svg', svg = (tag, at = {}) => { const e = document.createElementNS(NS, tag); for (const k in at) e.setAttribute(k, at[k]); return e; };

const COUNTED = [0, 1, 3, 4, 5, NET]; // he is the last to be counted

// --- the frame: a rocaille scroll made of what lies on a net loft floor ---
// C-scrolls are rope, the shell is a scallop, the beads are cork floats.
// It leans to one side on purpose; nothing in it mirrors.
export function cartouche() {
  const s = svg('svg', { viewBox: '0 0 440 250', 'aria-hidden': 'true' }), P = (n) => n.toFixed(1);
  const curl = (x, y, r, a0, turns, dir) => [...Array(26)].map((_, i) => { const t = i / 25, a = a0 + dir * t * turns * 6.283, q = r * (1 - t * 0.86); return [x + Math.cos(a) * q, y + Math.sin(a) * q]; });
  const line = (pts) => 'M' + pts.map((p) => `${P(p[0])} ${P(p[1])}`).join('L');
  const rope = (d, w = 9, c = '#f0d79a') => { for (const [col, k, dash] of [['#141826', w + 6, ''], [c, w, ''], ['#b98a3e', w, `2.2 ${w * 0.75}`]]) s.append(svg('path', { d, fill: 'none', stroke: col, 'stroke-width': k, 'stroke-linecap': dash ? 'butt' : 'round', 'stroke-linejoin': 'round', 'stroke-dasharray': dash })); };
  const blob = (d, f) => s.append(svg('path', { d, fill: f, stroke: '#141826', 'stroke-width': 4, 'stroke-linejoin': 'round' }));
  // panel: pink behind, cream in front, both a little off true
  blob('M40 60C70 26 150 40 214 30C300 16 384 26 404 74C424 120 404 190 372 214C300 236 170 226 104 228C44 230 22 190 26 140C28 104 26 82 40 60Z', '#f7cdd2');
  blob('M58 66C100 42 170 54 226 44C300 34 366 42 384 80C400 120 386 180 358 200C290 216 180 208 112 212C62 214 44 184 46 142C48 110 42 84 58 66Z', '#fffaf0');
  for (const [d, f] of [['M384 60C414 40 434 58 424 84C414 76 398 74 384 82Z', '#c3e6d8'], ['M30 168C4 176 0 206 24 220C26 204 36 194 50 192Z', '#c3e6d8'], ['M120 226C132 248 166 250 178 230Z', '#f5d9a0']]) blob(d, f);
  rope(line([...curl(64, 62, 30, 2.6, 1.25, -1)].reverse()) + 'C60 6 150 34 210 22'); rope(line(curl(372, 190, 34, 5.6, 1.3, 1).reverse()) + 'C420 130 426 92 396 52'); rope(line(curl(46, 196, 22, 3.4, 1.15, 1).reverse()) + 'C20 130 24 104 34 84', 7); rope('M330 222C280 238 216 226 176 234', 7); rope(line(curl(318, 28, 17, 1.2, 1.1, -1).reverse()), 6);
  // shell on the shoulder, off centre
  const cx = 250, cy = 46, fan = [...Array(9)].map((_, i) => { const a = -Math.PI + 0.25 + i / 8 * (Math.PI - 0.5) + 0.12, r = 40 + (i % 2 ? 0 : 5) + i * 0.8; return [cx + Math.cos(a) * r, cy + Math.sin(a) * r]; }); blob(`M${cx - 9} ${cy + 6}L${fan.map((p) => `${P(p[0])} ${P(p[1])}`).join('L')}L${cx + 11} ${cy + 6}Z`, '#f2b0a4'); for (const p of fan.slice(1, -1)) s.append(svg('path', { d: `M${cx} ${cy + 2}L${P(cx + (p[0] - cx) * 0.9)} ${P(cy + (p[1] - cy) * 0.9)}`, stroke: '#a5586a', 'stroke-width': 2.4, fill: 'none' })); blob(`M${cx - 16} ${cy + 5}C${cx - 6} ${cy - 3} ${cx + 8} ${cy - 3} ${cx + 18} ${cy + 5}C${cx + 8} ${cy + 15} ${cx - 6} ${cy + 15} ${cx - 16} ${cy + 5}Z`, '#f5d9a0');
  for (const [x, y, r, c, q] of [[96, 226, 12, '#e8793a', 12], [70, 218, 9, '#fffaf0', -20], [404, 118, 10, '#e8793a', 70], [412, 142, 8, '#7fd6d2', 0], [176, 30, 9, '#e8793a', -10]]) s.append(svg('ellipse', { cx: x, cy: y, rx: r * 1.25, ry: r, fill: c, stroke: '#141826', 'stroke-width': 4, transform: `rotate(${q} ${x} ${y})` }));
  return s;
}

export class CrewUI {
  constructor(hooks) {
    document.head.append(Object.assign(el('style'), { textContent: CSS })); document.body.classList.add('crew'); this.hooks = hooks; this.calm = hooks.calm;
    const root = this.root = el('main'); root.id = 'crew'; document.body.append(root); this.pic = el('div', 'c-pic'); this.dock = el('section', 'c-dock'); this.dock.setAttribute('aria-label', '對話與選項'); root.append(this.pic, this.dock);
    this.head = el('div', 'c-head'); this.head.append(el('b', '', CARD.name), this.subE = el('span')); const tools = el('div', 'c-tools'); this.muteB = el('button'); this.muteB.onclick = () => this.mute(hooks.mute()); this.homeB = el('a', '', '回船上'); tools.append(this.muteB, this.homeB); this.layer = el('div'); this.pic.append(this.layer, this.head, tools);
    this.body = el('div', 'c-body'); this.btns = el('div', 'c-btns'); this.tabs = el('div', 'c-tabs'); this.tabs.setAttribute('role', 'tablist'); this.tabs.setAttribute('aria-label', '網仔'); for (const [id, t] of [['talk', '說話'], ['story', '故事'], ['model', '模型'], ['file', '檔案']]) { const b = el('button', '', t); b.dataset.id = id; b.setAttribute('role', 'tab'); b.onclick = () => hooks.tab(id); this.tabs.append(b); } this.plate = this.named('c-plate'); this.plate.setAttribute('aria-hidden', 'true'); this.dock.append(this.plate, this.body, this.btns, this.tabs);
    this.typing = null; addEventListener('keydown', (e) => { if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return; if (e.code === 'KeyM') this.muteB.click(); });
  }
  sub(t) { this.subE.textContent = t; }
  mute(m) { this.muteB.textContent = m ? '聲關' : '聲開'; this.muteB.setAttribute('aria-label', m ? '聲音關，按下打開' : '聲音開，按下關掉'); }
  // Where picture and words go. big: how much of a tall screen the words take.
  layout(kind) {
    const w = innerWidth, h = innerHeight, side = w > h * 1.05 && w >= 640, m = w < 620 || h < 430 ? 6 : 12, css = getComputedStyle(this.root), safe = parseFloat(css.paddingBottom) || 0; let pic, d = this.dock.style; this.dock.classList.toggle('side', side);
    if (side) { const dw = Math.round(Math.min(460, Math.max(300, w * (h < 430 ? 0.42 : 0.36)))); pic = { x: m, y: m, w: w - dw - m, h: h - m * 2 }; d.cssText = `left:${w - dw}px;top:0;width:${dw}px;height:${h}px`; } else { const dh = Math.round(kind === 'file' ? h * 0.62 : Math.min(h * 0.42, { haul: 196, ring: 236, model: 258, story: 262 }[kind] ?? 262)) + safe; pic = { x: m, y: m, w: w - m * 2, h: h - dh - m }; d.cssText = `left:0;top:${h - dh}px;width:${w}px;height:${dh}px`; }
    this.pic.style.cssText = `left:${pic.x}px;top:${pic.y}px;width:${pic.w}px;height:${pic.h}px`; this.plate.hidden = !side || h < 620 || kind === 'file' || kind === 'land'; this.frame = { ...pic, side, m }; return this.frame;
  }
  tab(id) { this.tabs.hidden = !id; for (const b of this.tabs.children) { const on = b.dataset.id === id; b.setAttribute('aria-selected', on); b.tabIndex = on ? 0 : -1; } this.tabs.onkeydown = (e) => { const d = e.code === 'ArrowRight' ? 1 : e.code === 'ArrowLeft' ? -1 : 0; if (!d) return; const a = [...this.tabs.children], i = a.indexOf(document.activeElement); if (i >= 0) { const n = a[(i + d + a.length) % a.length]; n.focus(); n.click(); } }; }
  buttons(list, stack = false) { this.btns.className = 'c-btns' + (stack ? ' stack' : ''); this.btns.replaceChildren(...list.map((b) => { const e = el('button', b.main ? 'main' : b.quiet ? 'quiet' : '', b.label); if (b.sub) e.append(el('small', '', b.sub)); if (b.on !== undefined) e.setAttribute('aria-pressed', b.on); if (b.id) e.dataset.id = b.id; e.disabled = !!b.off; e.onclick = () => b.run(e); return e; })); }
  // One line of talk. Letters come twelve times a second, like the drawings.
  // next: what a tap does once the line is out; null when nothing follows.
  say(who, text, next = null) {
    const same = this.sayE?.isConnected, b = same ? this.sayE : el('button', 'c-say'), f = who === null ? null : FOLK[who]; if (!same) { b.append(el('em'), el('p'), el('u')); this.sayE = b; this.body.replaceChildren(b); } b.classList.toggle('cap', who === null); const [name, p, tail] = b.children; name.hidden = !f; if (f) { name.textContent = f.name; name.style.setProperty('--k', f.color); } b.setAttribute('aria-live', 'polite'); this.body.scrollTop = 0;
    const left = el('span', '', text), seen = document.createTextNode(''); p.replaceChildren(seen, left); tail.textContent = next ? '繼續' : ''; tail.hidden = true; cancelAnimationFrame(this.typing); const t0 = performance.now(), end = () => { cancelAnimationFrame(this.typing); this.typing = null; seen.data = text; left.textContent = ''; tail.hidden = !next; };
    const run = (now) => { const n = Math.floor((now - t0) / 1000 * 12) * 3; if (n >= text.length) return end(); if (seen.data.length !== n) { seen.data = text.slice(0, n); left.textContent = text.slice(n); } this.typing = requestAnimationFrame(run); }; if (this.calm) end(); else this.typing = requestAnimationFrame(run);
    b.onclick = () => { if (this.typing) end(); else if (next) next(); else this.hooks.poke(); };
  }
  put(node) { cancelAnimationFrame(this.typing); this.typing = null; this.sayE = null; this.body.replaceChildren(node); this.body.scrollTop = 0; }
  over(node = null) { this.layer.replaceChildren(...(node ? [node] : [])); }
  fx(text) { const e = el('div', 'c-fx', text); e.setAttribute('aria-hidden', 'true'); this.pic.append(e); setTimeout(() => e.remove(), 900); }
  count(n) { if (!n) { this.countE?.remove(); this.countE = null; return; } if (!this.countE) { this.countE = el('div', 'c-count'); this.countE.setAttribute('role', 'status'); for (const [i, k] of COUNTED.entries()) { const e = el('i', '', '一二三四五六'[i]); e.style.setProperty('--k', FOLK[k].color); this.countE.append(e); } this.pic.append(this.countE); } this.countE.setAttribute('aria-label', `數到${n}`); [...this.countE.children].forEach((e, i) => e.classList.toggle('on', i < n)); }
  named(cls) { const c = el('div', cls), t = el('div'), q = el('q'); for (const s of CARD.belief.match(/[^。]+。/g)) q.append(el('i', '', s)); t.append(el('span', '', `${CARD.job}｜${CARD.seat}`), el('strong', '', CARD.name), q); c.append(cartouche(), t); return c; }
  card() { this.over(this.named('c-card')); }

  // --- file: who he is, and the voice sheet ---
  file({ skin, story, hear }) {
    const f = el('div', 'c-file'), h = (t) => f.append(el('h2', '', t)), p = (t, c = '') => f.append(el('p', c, t)), dl = (rows) => { const d = el('dl'); for (const [a, b] of rows) d.append(el('dt', '', a), el('dd', '', b)); f.append(d); };
    h('他信什麼'); for (const s of CARD.belief.match(/[^。]+。/g)) p(s, 'big'); dl([['想要', CARD.want], ['怕', CARD.fear], ['年紀', CARD.age]]); h('他做什麼'); dl(CARD.does); h('他跟誰有關');
    for (const [i, t] of CARD.ties) { const r = el('div', 'c-tie'), b = el('b', '', FOLK[i].name); r.style.setProperty('--k', FOLK[i].color); r.append(b, el('span', '', t)); f.append(r); }
    h('六家衣'); p('五個船員一人一塊布，最後一塊是你的橘。借的是百家衣的做法：向鄰里各討一塊布，縫給孩子穿，求他平安長大。'); p(story ? (skin === 'six' ? '他現在穿著。' : '走完故事，這件是他的了。') : '走完「' + STORY.title + '」他就會收到。現在可以先試穿。', 'fine'); h('怎麼來的'); p(`撒一次網，網裡只有他一個，機率 ${HAUL.table[0].rate * 100}%。不用錢，也沒有第二次要抽。`);
    h(`台詞 ${VOICE.length} 句`); p('還沒有錄音，也沒有用合成語音。點一句，看他演一次。', 'fine'); for (const v of VOICE) { const b = el('button', 'c-line'); b.append(el('b', '', v.text), el('span', '', `${v.when}｜${v.how}｜最長 ${v.sec} 秒`)); b.onclick = () => hear(v); f.append(b); } this.put(f);
  }

  // --- the ring: six people, one line each ---
  ring(ring, { moved, done }) {
    const box = el('div', 'c-ring'), s = svg('svg'), nodes = []; box.append(s); this.over(box); let sel = null, drag = null, over = false; const spot = (i) => { const w = box.clientWidth, h = box.clientHeight, a = (i - NET) / 6 * 6.283 - 1.571, top = 66; return [w / 2 + Math.cos(a) * Math.min(w / 2 - 52, 210), top + (h - top) / 2 + Math.sin(a) * Math.min((h - top) / 2 - 38, 210)]; };
    const draw = () => {
      s.replaceChildren(); const c = [box.clientWidth / 2, 66 + (box.clientHeight - 66) / 2]; FOLK.forEach((f, i) => { const k = ring.to[i], [x, y] = spot(i), b = nodes[i]; b.style.left = x + 'px'; b.style.top = y + 'px'; b.classList.toggle('sel', sel === i); b.classList.toggle('can', sel !== null && sel !== i && ring.to[sel] !== i); const n = ring.held(i); b.lastChild.textContent = n ? `拉 ${n} 條` : '手空著'; b.setAttribute('aria-label', `${f.name}，${n ? `手上有 ${n} 條線` : '手空著'}，${k === null ? '自己的線沒人拉' : `自己的線在${FOLK[k].name}手上`}`);
        let to = k === null ? null : spot(k); if (drag?.i === i && drag.p) to = drag.p; if (!to) { const d = [x - c[0], y - c[1]], l = Math.hypot(...d); to = [x - d[0] / l * 62 + 20, y - d[1] / l * 62]; } const mx = (x + to[0]) / 2, my = (y + to[1]) / 2, dx = to[0] - x, dy = to[1] - y, l = Math.hypot(dx, dy) || 1, bow = ring.done ? 0 : 16, q = `M${x} ${y}Q${mx - dy / l * bow} ${my + dx / l * bow} ${to[0]} ${to[1]}`, e = [mx * 0.3 + to[0] * 0.7 - dy / l * bow * 0.6, my * 0.3 + to[1] * 0.7 + dx / l * bow * 0.6];
        s.append(svg('path', { d: q, fill: 'none', stroke: '#141826', 'stroke-width': 13, 'stroke-linecap': 'round' }), svg('path', { d: q, fill: 'none', stroke: f.color, 'stroke-width': 7, 'stroke-linecap': 'round' })); if (ring.done) s.append(svg('path', { d: q, fill: 'none', stroke: '#fffaf0', 'stroke-width': 4, class: 'go' })); else s.append(svg('circle', { cx: e[0], cy: e[1], r: 9, fill: f.color, stroke: '#141826', 'stroke-width': 3.5 })); });
    };
    const give = (i, k) => { const r = ring.give(i, k); sel = null; if (r.ok) moved(i, k, r, TAKE[k]); draw(); if (ring.done && !over) { over = true; for (const b of nodes) b.disabled = true; done(); } };
    FOLK.forEach((f, i) => { const b = el('button', '', f.name); b.append(el('small')); b.style.setProperty('--k', f.color); nodes.push(b); box.append(b); const at = (e) => { const r = box.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
      b.onpointerdown = (e) => { if (over) return; drag = { i, id: e.pointerId, x: e.clientX, y: e.clientY, p: null }; b.setPointerCapture?.(e.pointerId); }; b.onpointermove = (e) => { if (drag?.id !== e.pointerId || (!drag.p && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 12)) return; drag.p = at(e); sel = i; draw(); };
      b.onpointerup = (e) => { if (drag?.id !== e.pointerId) return; const was = drag; drag = null; if (!was.p) return; was.drop = true; this._dropped = performance.now(); const k = FOLK.findIndex((_, j) => { const [x, y] = spot(j); return j !== i && Math.hypot(at(e)[0] - x, at(e)[1] - y) < 54; }); if (k >= 0) give(i, k); else { sel = null; draw(); } }; b.onpointercancel = () => { drag = null; sel = null; draw(); };
      b.onclick = () => { if (over || performance.now() - (this._dropped ?? -999) < 60) return; if (sel === null) { sel = i; draw(); moved(i, null, null, null); } else if (sel === i) { sel = null; draw(); moved(null, null, null, null); } else give(sel, i); }; });
    draw(); this.redraw = draw; return { draw, give };
  }
  marks(list) { const m = el('div', 'c-marks'); for (const a of list) { const e = el('span', a.v ? 'v' : '', a.text); e.style.left = a.x + 'px'; e.style.top = a.y + 'px'; m.append(e); } this.over(m); }
}
