// 85-ship-ui: captions, balloons, counting marks, cards and input.
// Plain DOM over the picture so text stays sharp, selectable by a
// screen reader and big enough for a thumb. Knows nothing of the rules.
import * as THREE from 'three';

const CSS = `
body.ship { background:#0f1426; }
body.ship > #hud, body.ship > #console, body.ship > #event-banner { display:none !important; }
#ship { --ink:#141826; --paper:#f3e8cf; --brick:#b8452a; --teal:#1f6a68; --ochre:#e6ae3a; --e:max(14px, env(safe-area-inset-left)); --r:max(14px, env(safe-area-inset-right)); --t:max(14px, env(safe-area-inset-top)); --b:max(14px, env(safe-area-inset-bottom));
  position:fixed; inset:0; overflow:hidden; color:var(--ink); font-family:"PingFang TC","Noto Sans TC","Noto Sans CJK TC","Microsoft JhengHei",system-ui,sans-serif; font-size:16px; line-height:1.5; touch-action:none; cursor:grab; }
#ship canvas { position:absolute; inset:0; width:100%; height:100%; display:block; }
:where(#ship) :where(button) { font:inherit; color:inherit; cursor:pointer; touch-action:manipulation; -webkit-tap-highlight-color:transparent; }
#ship [hidden] { display:none !important; }
#ship :focus-visible { outline:3px solid var(--ochre); outline-offset:2px; }
.s-box { background:var(--paper); border:2.5px solid var(--ink); padding:6px 12px; }
.s-top { position:absolute; left:calc(var(--e) + 10px); right:calc(var(--r) + 10px); top:calc(var(--t) + 10px); display:flex; gap:8px; align-items:flex-start; justify-content:space-between; pointer-events:none; }
.s-top > * { pointer-events:auto; }
.s-left { display:flex; flex-direction:column; align-items:flex-start; max-width:min(420px, 62vw); }
.s-place { background:var(--ochre); font-weight:800; font-size:15px; padding:4px 12px; }
.s-goal { margin-top:-2.5px; font-size:15px; font-weight:600; }
.s-errand { margin-top:-2.5px; font-size:15px; font-weight:600; background:#f7cdd2; } .s-errand b { display:inline-grid; place-items:center; width:22px; height:22px; margin-right:7px; border-radius:50%; background:#fffaf0; border:2px solid var(--ink); font-size:13px; line-height:1; }
.s-right { display:flex; flex-direction:column; align-items:flex-end; gap:6px; }
.s-san { display:flex; align-items:center; gap:8px; font-weight:800; font-size:15px; font-variant-numeric:tabular-nums; padding:4px 10px; }
.s-san i { display:block; width:72px; height:12px; border:2px solid var(--ink); background:linear-gradient(var(--ink),var(--ink)) left/calc(var(--v) * 1%) 100% no-repeat; }
.s-tools { display:flex; gap:6px; }
.s-tools button, .s-tools a { min-width:44px; min-height:44px; padding:0 10px; display:grid; place-items:center; background:var(--paper); border:2.5px solid var(--ink); font-size:14px; font-weight:700; color:var(--ink); text-decoration:none; box-sizing:border-box; }
.s-note { position:absolute; left:50%; bottom:calc(var(--b) + 128px); transform:translateX(-50%) rotate(-.6deg); max-width:min(560px, 84vw); font-size:17px; font-weight:700; padding:9px 16px; text-align:center; pointer-events:none; text-wrap:balance; }
.s-act { position:absolute; right:calc(var(--r) + 16px); bottom:calc(var(--b) + 16px); display:flex; flex-direction:column; align-items:flex-end; gap:10px; }
.s-main { position:relative; min-width:104px; max-width:190px; min-height:72px; padding:10px 18px; background:var(--brick); color:#fff7e6; border:3px solid var(--ink); font-size:18px; font-weight:800; line-height:1.25; }
.s-main small, .s-side small { display:block; font-size:12px; font-weight:600; opacity:.9; }
.s-main::after { content:""; position:absolute; left:-3px; right:-3px; top:-15px; height:8px; border:2px solid var(--ink); background:linear-gradient(90deg,var(--gc,#fff7e6),var(--gc,#fff7e6)) left/calc(var(--g,0) * 100%) 100% no-repeat var(--ink); opacity:var(--go,0); }
.s-side { min-height:48px; padding:6px 14px; background:var(--paper); border:2.5px solid var(--ink); font-weight:800; font-size:16px; }
.s-main:active, .s-side:active, .s-card button:active { transform:translateY(2px); }
.s-lean { position:absolute; bottom:calc(var(--b) + 16px); left:calc(var(--e) + 16px); display:flex; gap:10px; }
.s-lean button { width:84px; height:72px; background:var(--paper); border:3px solid var(--ink); font-size:16px; font-weight:800; }
.s-lean button.on { background:var(--ochre); }
.s-stick { position:absolute; width:112px; height:112px; margin:-56px; border:2.5px solid rgba(243,232,207,.75); border-radius:50%; pointer-events:none; background:rgba(20,24,38,.2); }
.s-stick b { position:absolute; left:50%; top:50%; width:46px; height:46px; margin:-23px; border-radius:50%; background:var(--paper); border:2.5px solid var(--ink); }
.s-float { position:absolute; left:0; top:0; pointer-events:none; will-change:transform; }
.s-say { transform:translate(-50%, calc(-100% - 14px)); position:absolute; width:max-content; max-width:min(250px, 60vw); background:#fffaf0; border:2.5px solid var(--ink); border-radius:18px 22px 20px 24px / 22px 18px 24px 20px; padding:8px 14px; font-size:16px; font-weight:600; }
.s-say::after { content:""; position:absolute; left:calc(50% - 7px); bottom:-9px; width:13px; height:13px; background:inherit; border:solid var(--ink); border-width:0 2.5px 2.5px 0; transform:rotate(45deg) skew(12deg,12deg); }
.s-say em { display:block; font-style:normal; font-size:13px; font-weight:800; color:var(--brick); }
.s-num { position:absolute; transform:translate(-50%,-100%) rotate(-5deg); width:40px; height:40px; display:grid; place-items:center; box-sizing:border-box; font-size:24px; line-height:1; font-weight:900; background:var(--ochre); border:3px solid var(--ink); border-radius:50%; }
.s-way { position:absolute; transform:translate(-50%,-100%); font-size:14px; font-weight:800; background:var(--ochre); border:2.5px solid var(--ink); padding:2px 9px; white-space:nowrap; }
.s-way::after { content:""; position:absolute; left:calc(50% - 6px); top:100%; border:6px solid transparent; border-top:8px solid var(--ink); border-bottom:0; }
.s-way.off::after { display:none; }
.s-way.rose { background:#f7cdd2; } .s-way.mint { background:#c3e6d8; }
.s-fx { position:absolute; transform:translate(-50%,-50%) rotate(var(--a)); font-size:clamp(54px, 13vmin, 118px); line-height:1; font-weight:900; letter-spacing:-.04em; white-space:nowrap; color:var(--c); -webkit-text-stroke:.16em var(--ink); paint-order:stroke fill; animation:s-pop .82s steps(9) both; }
@keyframes s-pop { 0% { opacity:0; scale:.4; } 14% { opacity:1; scale:1.14; } 26% { scale:1; } 78% { opacity:1; scale:1.02; } 100% { opacity:0; scale:1.08; } }
.s-veil { position:absolute; inset:0; display:grid; place-items:end center; padding:calc(var(--t) + 12px) calc(var(--r) + 12px) calc(var(--b) + 16px) calc(var(--e) + 12px); cursor:default; }
.s-veil.mid { place-items:center; background:rgba(15,20,38,.4); }
.s-card { width:min(460px, 100%); max-height:100%; overflow-y:auto; touch-action:pan-y; box-sizing:border-box; background:var(--paper); border:3px solid var(--ink); padding:18px 20px 20px; animation:s-in .22s ease-out both; }
@keyframes s-in { from { transform:translateY(14px) rotate(.8deg); opacity:0; } }
.s-card h2 { margin:0 0 6px; font-size:22px; line-height:1.3; font-weight:900; text-wrap:balance; }
.s-card p { margin:0 0 10px; }
.s-card .fine { font-size:14px; color:#4a4a52; }
.s-btns { display:flex; flex-wrap:wrap; gap:10px; margin-top:14px; }
.s-btns button { flex:1 1 30%; min-height:52px; padding:8px 12px; background:#fffaf0; border:2.5px solid var(--ink); font-weight:800; font-size:17px; }
.s-btns button.main { background:var(--brick); color:#fff7e6; }
.s-btns button small { display:block; font-weight:600; font-size:13px; line-height:1.3; }
.s-btns.stack button { flex-basis:100%; text-align:left; }
.s-card > .s-btns:not(.stack) { position:sticky; bottom:-20px; margin:4px 0 -20px; padding:10px 0 20px; background:var(--paper); } /* the way out stays in sight when a card is long */
.s-btns i { display:inline-block; width:18px; height:18px; margin-right:8px; vertical-align:-3px; border:2px solid var(--ink); background:var(--k); }
.s-letter { margin:4px 0 12px; padding:16px 18px 14px; background:#fffaf0 linear-gradient(#f7cdd2,#f7cdd2) 0 0/6px 100% no-repeat; border:2.5px solid var(--ink); font-size:19px; line-height:1.6; font-weight:600; overflow-wrap:anywhere; } .s-letter cite { display:block; margin-top:8px; font-style:normal; font-size:14px; text-align:right; }
.s-card a { color:#7c2d1a; font-weight:800; text-underline-offset:3px; display:inline-block; padding:8px 0; }
.s-knots { display:block; width:min(300px, 100%); margin:2px auto 6px; } .s-knots text { font-size:13px; font-weight:800; text-anchor:middle; dominant-baseline:central; fill:var(--ink); }
.s-form { border-top:2px solid var(--ink); margin:10px 0 0; }
.s-form div { display:flex; justify-content:space-between; align-items:center; gap:10px; min-height:44px; border-bottom:1.5px solid rgba(20,24,38,.35); }
.s-form dt { font-size:15px; } .s-form dd { margin:0; font-weight:800; }
.s-step { display:flex; align-items:center; gap:6px; } .s-step button { width:48px; height:44px; background:#fffaf0; border:2.5px solid var(--ink); font-size:22px; font-weight:900; line-height:1; } .s-step output { min-width:44px; text-align:center; font-size:26px; font-weight:900; }
.s-log { list-style:none; margin:8px 0 0; padding:0; border-top:2px solid var(--ink); } .s-log li { padding:8px 0; border-bottom:1.5px solid rgba(20,24,38,.35); font-size:15px; } .s-log b { display:block; } .s-log .no { color:var(--brick); }
.s-stamp { position:absolute; left:50%; top:40%; padding:10px 22px; border:5px solid #b3261e; color:#b3261e; font-size:34px; font-weight:900; transform:translate(-50%,-50%) rotate(-11deg); animation:s-stamp .24s steps(3) both; background:rgba(243,232,207,.55); }
@keyframes s-stamp { from { scale:2.4; opacity:0; } }
.s-cover { position:absolute; inset:0; display:flex; flex-direction:column; justify-content:space-between; padding:calc(var(--t) + 16px) calc(var(--r) + 22px) calc(var(--b) + 22px) calc(var(--e) + 22px); cursor:default; }
.s-corner { align-self:flex-start; background:var(--ochre); border:3px solid var(--ink); padding:6px 12px 8px; font-weight:900; font-size:22px; line-height:1.15; letter-spacing:.01em; } .s-corner span { display:block; font-size:13px; font-weight:700; }
.s-title { margin:0; font-size:clamp(68px, 17vmin, 168px); line-height:.94; font-weight:900; letter-spacing:-.03em; color:var(--paper); -webkit-text-stroke:.13em var(--ink); paint-order:stroke fill; }
.s-title small { display:block; font-size:.36em; letter-spacing:0; line-height:1.35; color:var(--ochre); -webkit-text-stroke:.24em var(--ink); }
.s-cover .s-box { max-width:430px; font-weight:600; font-size:17px; margin:14px 0 0; text-wrap:pretty; }
.s-cover .s-btns { max-width:470px; } .s-cover .s-btns button { flex:0 1 auto; min-width:150px; font-size:19px; min-height:58px; }
@media (min-width:900px) and (orientation:landscape) { .s-veil:not(.mid) { place-items:center end; padding-right:calc(var(--r) + 40px); } }
@media (max-height:480px) { .s-knots { width:210px; } .s-knots text { font-size:18px; } .s-letter { padding:10px 16px; font-size:17px; } }
@media (max-width:620px) { .s-left { max-width:54vw; } .s-errand { font-size:14px; letter-spacing:-.2px; padding-left:7px; padding-right:7px; white-space:nowrap; } .s-errand b { margin-right:4px; } .s-san i { width:44px; } .s-cover .s-btns button { flex:1 1 100%; } .s-note { bottom:calc(var(--b) + 176px); font-size:16px; } .s-card { padding:16px 16px 18px; } .s-tools button, .s-tools a { padding:0 7px; font-size:13px; } }
@media (max-height:460px) { .s-note { bottom:calc(var(--b) + 24px); max-width:46vw; } .s-title { font-size:64px; } .s-cover .s-box { font-size:15px; margin-top:8px; } .s-cover .s-btns { margin-top:10px; } .s-cover .s-btns button { min-height:48px; } .s-goal { font-size:14px; } }
@media (prefers-reduced-motion:reduce) { .s-fx { animation:none !important; } }
`;
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const _p = new THREE.Vector3();

export class ShipUI {
  constructor(hooks) {
    document.head.append(Object.assign(el('style'), { textContent: CSS })); document.body.classList.add('ship');
    this.hooks = hooks; this.root = el('div'); this.root.id = 'ship'; document.body.append(this.root);
    this.input = { x: 0, y: 0, lookX: 0, lookY: 0, hold: false, lean: 0, used: 0 }; this.keys = new Set(); this.pins = []; this.touch = matchMedia('(pointer: coarse)').matches;
    const top = el('div', 's-top'), left = el('div', 's-left'), right = el('div', 's-right'), tools = el('div', 's-tools');
    this.placeE = el('div', 's-box s-place'); this.goalE = el('div', 's-box s-goal'); this.goalE.setAttribute('aria-live', 'polite'); this.errandE = el('div', 's-box s-errand'); this.errandE.setAttribute('aria-live', 'polite'); this.errandE.hidden = true; left.append(this.placeE, this.goalE, this.errandE);
    this.sanE = el('div', 's-box s-san'); this.sanT = el('span'); this.sanE.append(this.sanT, el('i')); this.sanE.setAttribute('role', 'status');
    this.logB = el('button', '', '名冊'); this.logB.onclick = () => hooks.log(); this.muteB = el('button'); this.muteB.onclick = () => this.mute(hooks.mute()); this.homeB = el('a', '', '回村'); tools.append(this.logB, this.muteB, this.homeB);
    right.append(this.sanE, tools); top.append(left, right); this.hud = top;
    this.noteE = el('div', 's-box s-note'); this.noteE.setAttribute('role', 'status'); this.noteE.hidden = true;
    this.pinL = el('div'); this.pinL.style.cssText = 'position:absolute;inset:0;pointer-events:none;overflow:hidden';
    this.act = el('div', 's-act'); this.sides = el('div'); this.sides.style.cssText = 'display:flex;flex-direction:column;align-items:flex-end;gap:10px'; this.mainB = el('button', 's-main'); this.act.append(this.sides, this.mainB);
    this.lean = el('div', 's-lean'); [['◀ 左', -1], ['右 ▶', 1]].forEach(([t, v]) => { const b = el('button', '', t); const on = (e) => { e.preventDefault(); b.setPointerCapture?.(e.pointerId); b.classList.add('on'); this.input.lean = v; }, off = () => { b.classList.remove('on'); if (this.input.lean === v) this.input.lean = 0; }; b.onpointerdown = on; b.onpointerup = b.onpointercancel = b.onlostpointercapture = off; this.lean.append(b); });
    this.stick = el('div', 's-stick'); this.stick.append(el('b')); this.stick.hidden = true;
    this.root.append(this.pinL, this.stick, this.noteE, this.lean, this.act, top);
    this.mainB.onpointerdown = (e) => { this.mainB.setPointerCapture?.(e.pointerId); this.input.hold = true; hooks.act('down'); }; this.mainB.onpointerup = this.mainB.onpointercancel = () => { this.input.hold = false; };
    this.mainB.onclick = (e) => { if (e.detail === 0) hooks.act('down'); }; // keyboard or assistive click
    this.action(null); this.leanOn(false); this.show(false); this.listen();
  }
  listen() {
    const r = this.root, keys = this.keys, I = this.input; let move = null, look = null;
    r.addEventListener('pointerdown', (e) => { if (e.target !== r && e.target.tagName !== 'CANVAS') return; if (e.pointerType === 'touch') this.touch = true; I.used = performance.now();
      if (e.pointerType === 'touch' && e.clientX < innerWidth * 0.46 && e.clientY > innerHeight * 0.38 && !move) { move = { id: e.pointerId, x: e.clientX, y: e.clientY }; this.stick.hidden = false; this.stick.style.left = e.clientX + 'px'; this.stick.style.top = e.clientY + 'px'; } else if (!look) look = { id: e.pointerId, x: e.clientX, y: e.clientY };
      r.setPointerCapture?.(e.pointerId); });
    r.addEventListener('pointermove', (e) => {
      if (move?.id === e.pointerId) { const dx = e.clientX - move.x, dy = e.clientY - move.y, l = Math.hypot(dx, dy), k = l > 46 ? 46 / l : 1; I.x = dx * k / 46; I.y = -dy * k / 46; this.stick.firstChild.style.transform = `translate(${dx * k}px,${dy * k}px)`; }
      if (look?.id === e.pointerId) { I.lookX += e.clientX - look.x; I.lookY += e.clientY - look.y; look.x = e.clientX; look.y = e.clientY; } });
    const end = (e) => { if (move?.id === e.pointerId) { move = null; I.x = I.y = 0; this.stick.hidden = true; this.stick.firstChild.style.transform = ''; } if (look?.id === e.pointerId) look = null; };
    r.addEventListener('pointerup', end); r.addEventListener('pointercancel', end); r.addEventListener('contextmenu', (e) => e.preventDefault());
    const stop = () => { keys.clear(); I.hold = false; I.x = I.y = I.lean = 0; }; addEventListener('blur', stop); document.addEventListener('visibilitychange', stop);
    addEventListener('keydown', (e) => { if (e.metaKey || e.ctrlKey || e.altKey) return; if (this.veil) { if (e.code === 'Escape' && this.veil.cancel) this.veil.cancel(); return; } if (['BUTTON', 'A'].includes(e.target?.tagName) && (e.code === 'Enter' || e.code === 'Space')) return;
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Enter'].includes(e.code)) e.preventDefault(); /* or Enter also answers the card it just opened */ const first = !keys.has(e.code); keys.add(e.code); if (!first || e.repeat) return;
      if (e.code === 'KeyE' || e.code === 'Space' || e.code === 'Enter') this.hooks.act('down'); if (e.code === 'KeyQ') this.sides.querySelector('button')?.click(); if (e.code === 'KeyM') this.muteB.click(); if (e.code === 'KeyL') this.logB.click(); });
    addEventListener('keyup', (e) => keys.delete(e.code));
  }
  // one answer for stick, keys and arrows
  read() { const k = (...c) => c.some((x) => this.keys.has(x)) ? 1 : 0, I = this.input, x = I.x + k('KeyD') - k('KeyA'), y = I.y + k('KeyW', 'ArrowUp') - k('KeyS', 'ArrowDown'), turn = k('ArrowRight') - k('ArrowLeft'), o = { x: Math.max(-1, Math.min(1, x)), y: Math.max(-1, Math.min(1, y)), turn, dx: I.lookX, dy: I.lookY, hold: I.hold || !!k('KeyE', 'Space', 'Enter'), lean: I.lean || Math.sign(k('KeyD', 'ArrowRight') - k('KeyA', 'ArrowLeft')) || (Math.abs(I.x) > 0.3 ? Math.sign(I.x) : 0) }; I.lookX = I.lookY = 0; return o; }
  show(on) { for (const e of [this.hud, this.act]) e.hidden = !on; if (!on) this.lean.hidden = true; }
  place(t) { if (this.placeE.textContent !== t) this.placeE.textContent = t; }
  goal(t) { if (this.goalE.textContent !== t) { this.goalE.textContent = t; this.goalE.hidden = !t; } }
  errand(t, mark = '') { if (this._err === t) return; this._err = t; this.errandE.hidden = !t; this.errandE.replaceChildren(...(t ? [el('b', '', mark), t] : [])); this.errandE.firstChild?.setAttribute('aria-hidden', 'true'); }
  san(v) { v = Math.round(v); if (this._san === v) return; this._san = v; this.sanT.textContent = `SAN ${v}`; this.sanE.style.setProperty('--v', v); }
  mute(m) { this.muteB.textContent = m ? '聲關' : '聲開'; this.muteB.setAttribute('aria-label', m ? '聲音關，按下打開' : '聲音開，按下關掉'); }
  action(label, hint = '') { const key = label + '|' + hint; if (this._act === key) return; this._act = key; this.mainB.hidden = !label; this.mainB.textContent = label ?? ''; if (hint || !this.touch) this.mainB.append(el('small', '', hint || 'E')); }
  gauge(v, hot = false) { const s = this.mainB.style; s.setProperty('--go', v == null ? 0 : 1); if (v != null) { s.setProperty('--g', v.toFixed(3)); s.setProperty('--gc', hot ? '#ffb02e' : '#fff7e6'); } }
  side(list) { const key = list.map((b) => b.label).join('|'); if (this._side === key) return; this._side = key; this.sides.replaceChildren(...list.map((b) => { const e = el('button', 's-side', b.label); if (!this.touch && b.key) e.append(el('small', '', b.key)); e.onclick = b.run; return e; })); }
  leanOn(on) { this.lean.hidden = !on; }
  note(t, sec = 3.4) { clearTimeout(this._nt); this.noteE.hidden = !t; this.noteE.textContent = t ?? ''; if (t) this._nt = setTimeout(() => { this.noteE.hidden = true; }, sec * 1000); }
  // things that follow a place in the world; at() gives a Vector3
  pin(cls, at, { text = '', name = '', sec = 0, edge = false, low = false, key = null } = {}) { if (key) this.unpin(key); const w = el('div', 's-float'), b = el('div', cls); if (name) b.append(el('em', '', name)); b.append(text); w.append(b); w.style.visibility = 'hidden'; this.pinL.append(w); const p = { w, b, at, edge, low, key, left: sec || Infinity }; this.pins.push(p); return p; }
  unpin(key) { this.pins = this.pins.filter((p) => { if (p.key === key) { p.w.remove(); return false; } return true; }); }
  say(key, name, text, at, sec = 3.2) { this.pin('s-say', at, { text, name, sec, key: 'say' + key }); }
  clearPins() { for (const p of this.pins) p.w.remove(); this.pins = []; }
  shout(text, x = 0.5, y = 0.42, color = '#ffd25a', tilt = -7) { const e = el('div', 's-fx', text); e.style.cssText = `left:${x * 100}%;top:${y * 100}%;--c:${color};--a:${tilt}deg`; e.setAttribute('aria-hidden', 'true'); this.pinL.append(e); setTimeout(() => e.remove(), 820); }
  update(dt, cam) {
    const w = innerWidth, h = innerHeight, used = [], hud = this.errandE.hidden ? 0 : this.errandE.getBoundingClientRect().bottom;
    this.pins = this.pins.filter((p) => { p.left -= dt; if (p.left <= 0) { p.w.remove(); return false; } const v = p.at(_p); if (!v) { p.w.style.visibility = 'hidden'; return true; } v.project(cam); const behind = v.z > 1; let x = (v.x * 0.5 + 0.5) * w, y = (0.5 - v.y * 0.5) * h;
      if (p.edge) { const out = behind || x < 40 || x > w - 40; if (behind) x = v.x > 0 ? 0 : w; x = Math.max(58, Math.min(w - 58, x)); y = out ? h * (p.low ? 0.6 : 0.5) : Math.max(170, Math.min(h - 190, y)); p.b.classList.toggle('off', out); p.w.style.visibility = 'visible'; }
      else { p.w.style.visibility = behind ? 'hidden' : 'visible'; if (behind) return true; if (p.b.className === 's-say') { const bw = p.b.offsetWidth / 2 + 16, bh = p.b.offsetHeight; x = Math.max(bw, Math.min(w - bw, x)); const top = bh + (w < 620 || x - bw < 260 ? Math.max(140, hud + 20) : x + bw > w - 220 ? 140 : 30); if (y < top - 30) x = Math.max(bw, Math.min(w - bw, x + (x < w / 2 ? 1 : -1) * Math.min(w * 0.2, 90 + bw))); y = Math.max(top, Math.min(h - 120, y)); // too close: step aside from the face
        for (const [ux, uy, uw, uh] of used) if (Math.abs(ux - x) < uw + bw - 16 && Math.abs(uy - y) < (uh + bh) / 2 + 22) y = uy - uh - 24 > top ? uy - uh - 24 : uy + bh + 24; used.push([x, y, bw, bh]); } }
      p.w.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`; return true; });
  }
  // A card asks one thing and resolves with the value of the button.
  card({ title, text = [], body = null, buttons, mid = false, stack = false, cancel, onFocus }) {
    return new Promise((done) => {
      const held = this.input.hold, veil = el('div', 's-veil' + (mid ? ' mid' : '')), c = el('div', 's-card'), back = document.activeElement; c.setAttribute('role', 'dialog'); c.setAttribute('aria-modal', 'true'); c.setAttribute('aria-label', title); c.append(el('h2', '', title)); for (const t of text) c.append(el('p', t.startsWith('·') ? 'fine' : '', t.replace(/^·/, ''))); if (body) c.append(body);
      const close = (v) => { veil.remove(); this.veil = null; back?.focus?.({ preventScroll: true }); done(v); }, row = el('div', 's-btns' + (stack ? ' stack' : ''));
      for (const b of buttons) { const e = el('button', b.main ? 'main' : ''); if (b.color) { const i = el('i'); i.style.setProperty('--k', b.color); e.append(i); } e.append(b.label); if (b.sub) e.append(el('small', '', b.sub)); e.disabled = !!b.disabled; e.onclick = () => close(b.value); if (onFocus) e.onfocus = e.onpointerenter = () => onFocus(b.value); row.append(e); }
      if (held) { // the finger that opened this card is still down, and on a phone it rests right on a button: its release is not an answer
        let armed = false; veil.addEventListener('click', (e) => { if (!armed) { e.preventDefault(); e.stopPropagation(); } }, true); const arm = () => { armed = true; }; veil.addEventListener('pointerdown', arm, true); veil.addEventListener('keydown', arm, true); addEventListener('pointerup', () => setTimeout(arm, 60), { once: true }); addEventListener('pointercancel', arm, { once: true });
      }
      c.append(row); veil.append(c); veil.cancel = cancel === undefined ? null : () => close(cancel); this.keys.clear(); this.input.hold = false; this.veil = veil; this.root.append(veil); this.focusIn(veil);
    });
  }
  focusIn(veil) { const all = () => [...veil.querySelectorAll('a[href], button:not([disabled])')]; veil.addEventListener('keydown', (e) => { if (e.code !== 'Tab') return; const a = all(), i = a.indexOf(document.activeElement); e.preventDefault(); a[(i + (e.shiftKey ? -1 : 1) + a.length) % a.length].focus(); }); (veil.querySelector('button.main') ?? veil.querySelector('button') ?? all()[0])?.focus({ preventScroll: true }); }
  cover({ corner, sub, title, small, text, buttons }) {
    return new Promise((done) => { const v = el('div', 's-cover'), top = el('div', 's-corner', corner), low = el('div'), h = el('h1', 's-title', title), row = el('div', 's-btns'); top.append(el('span', '', sub)); h.append(el('small', '', small)); low.append(h, el('p', 's-box', text), row); v.append(top, low);
      for (const b of buttons) { const e = el('button', b.main ? 'main' : '', b.label); if (b.sub) e.append(el('small', '', b.sub)); e.onclick = () => { v.remove(); this.veil = null; done(b.value); }; row.append(e); } this.veil = v; this.root.append(v); this.focusIn(v); });
  }
  stamp(text) { const s = el('div', 's-stamp', text); this.root.append(s); setTimeout(() => s.remove(), 1100); }
}
// Names in a circle, a line for every tied pair. hub: you, once you show.
export function knots(names, pairs, ties, hub, label) {
  const NS = 'http://www.w3.org/2000/svg', s = (tag, a, text) => { const e = document.createElementNS(NS, tag); for (const k in a) e.setAttribute(k, a[k]); if (text) e.textContent = text; return e; };
  const g = s('svg', { viewBox: '0 0 300 224', class: 's-knots', role: 'img', 'aria-label': label }), P = names.map((_, i) => { const a = i / names.length * Math.PI * 2 - Math.PI / 2; return [150 + Math.cos(a) * 104, 118 + Math.sin(a) * 88]; });
  pairs.forEach(([a, b], i) => g.append(s('path', { d: `M${P[a]}Q${hub ? '150 118' : [(P[a][0] + P[b][0]) / 2 * 0.9 + 15, (P[a][1] + P[b][1]) / 2 * 0.9 + 11.8]} ${P[b]}`, fill: 'none', stroke: ties[i] ? '#d9637a' : '#141826', 'stroke-width': ties[i] ? 4 : 1, 'stroke-dasharray': ties[i] ? 'none' : '2 6', opacity: ties[i] ? 1 : 0.35 })));
  const node = ([x, y], t, c, r) => g.append(s('circle', { cx: x, cy: y, r, fill: c, stroke: '#141826', 'stroke-width': 2.5 }), s('text', { x, y: y + 1 }, t)); P.forEach((p, i) => node(p, names[i], '#fffaf0', 24)); if (hub) node([150, 118], hub, '#f3a15f', 21); return g;
}
export const make = el;
