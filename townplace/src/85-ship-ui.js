// 85-ship-ui: the hands. Input, and everything drawn over the picture that
// has to move with it every frame (balloons, counting marks, arrows,
// shouts, the line's strain). Plain DOM. Pages, buttons and captions are
// React (94) and look like 93; this class is the only thing 87 talks to,
// so the game neither knows nor cares. Knows nothing of the rules.
import * as THREE from 'three';
import { CSS, neat } from './93-ship-skin.js';
import { createStore, mountShell } from './94-ship-shell.js';

const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const _p = new THREE.Vector3();

export class ShipUI {
  // hooks: act, tap (the picture itself was touched), log, mute, peek (what the pages may read), sound, heard,
  // again (read a story once more), wrote (the recipe card in it)
  constructor(hooks) {
    document.head.append(Object.assign(el('style'), { textContent: CSS })); document.body.classList.add('ship');
    this.hooks = hooks; this.root = el('div'); this.root.id = 'ship'; document.body.append(this.root);
    this.input = { x: 0, y: 0, lookX: 0, lookY: 0, hold: false, lean: 0, used: 0 }; this.keys = new Set(); this.pins = []; this.touch = matchMedia('(pointer: coarse)').matches;
    this.store = createStore({ show: false, place: '', goal: '', errand: null, san: 0, muted: false, home: './', touch: this.touch, action: null, sides: [], lean: null, keys: null, sub: null, card: null, cover: null, page: null, air: null, tale: null });
    this.layers = []; this.cards = 0; this.hudB = 0; this.els = {};
    // handles for what is written by hand: the big button (its gauge), and where the top left panel ends
    const size = new ResizeObserver(() => { this.hudB = this.els.left?.getBoundingClientRect().bottom ?? 0; }), at = { main: (e) => { this.els.main = e; }, left: (e) => { size.disconnect(); this.els.left = e; if (e) size.observe(e); } };
    this.slot = (name) => at[name];
    this.pics = { get: () => null, hear: () => () => {} }; // 87 puts the real ones in once there is a renderer
    this.pinL = el('div', 's-pins'); this.stick = el('div', 's-stick'); this.stick.append(el('b')); this.stick.hidden = true; this.shell = el('div', 's-shell'); this.root.append(this.pinL, this.stick, this.shell);
    this.listen();
  }
  mount() { mountShell(this.shell, this); }
  // What is on top of the picture. The game stands still while there is anything.
  layer(cancel = null) { const l = { cancel }; this.layers.push(l); return () => { this.layers = this.layers.filter((x) => x !== l); }; }
  get veil() { return this.layers.at(-1) ?? null; }
  get covered() { const s = this.store.get(); return !!(s.page || s.tale); } // a whole page: nothing behind it needs drawing
  listen() {
    const r = this.root, keys = this.keys, I = this.input; let move = null, look = null;
    r.addEventListener('pointerdown', (e) => { if (e.target !== r && e.target.tagName !== 'CANVAS') return; if (e.pointerType === 'touch') { this.touch = true; this.store.set({ touch: true }); } I.used = performance.now(); this.hooks.tap?.();
      if (e.pointerType === 'touch' && e.clientX < innerWidth * 0.46 && e.clientY > innerHeight * 0.38 && !move) { move = { id: e.pointerId, x: e.clientX, y: e.clientY }; this.stick.hidden = false; this.stick.style.left = e.clientX + 'px'; this.stick.style.top = e.clientY + 'px'; } else if (!look) look = { id: e.pointerId, x: e.clientX, y: e.clientY };
      r.setPointerCapture?.(e.pointerId); });
    r.addEventListener('pointermove', (e) => {
      if (move?.id === e.pointerId) { const dx = e.clientX - move.x, dy = e.clientY - move.y, l = Math.hypot(dx, dy), k = l > 50 ? 50 / l : 1; I.x = dx * k / 50; I.y = -dy * k / 50; this.stick.firstChild.style.transform = `translate(${dx * k}px,${dy * k}px)`; }
      if (look?.id === e.pointerId) { I.lookX += e.clientX - look.x; I.lookY += e.clientY - look.y; look.x = e.clientX; look.y = e.clientY; } });
    const end = (e) => { if (move?.id === e.pointerId) { move = null; I.x = I.y = 0; this.stick.hidden = true; this.stick.firstChild.style.transform = ''; } if (look?.id === e.pointerId) look = null; };
    r.addEventListener('pointerup', end); r.addEventListener('pointercancel', end); r.addEventListener('contextmenu', (e) => e.preventDefault());
    const stop = () => { keys.clear(); I.hold = false; I.x = I.y = I.lean = 0; }; addEventListener('blur', stop); document.addEventListener('visibilitychange', stop);
    addEventListener('keydown', (e) => { if (e.metaKey || e.ctrlKey || e.altKey) return; if (this.veil) { if (e.code === 'Escape' && !e.repeat) this.veil.cancel?.(); return; } if (e.code === 'Escape' && this.store.get().show) { this.open('menu'); return; } if (['BUTTON', 'A'].includes(e.target?.tagName) && (e.code === 'Enter' || e.code === 'Space')) return;
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Enter'].includes(e.code)) e.preventDefault(); /* or Enter also answers the card it just opened */ const first = !keys.has(e.code); keys.add(e.code); if (!first || e.repeat) return;
      if (e.code === 'KeyE' || e.code === 'Space' || e.code === 'Enter') this.hooks.act('down'); if (e.code === 'KeyQ') this.store.get().sides[0]?.run(); if (e.code === 'KeyM') this.mute(this.hooks.mute()); if (e.code === 'KeyL') this.hooks.log(); });
    addEventListener('keyup', (e) => keys.delete(e.code));
  }
  // one answer for stick, keys and arrows
  read() { const k = (...c) => c.some((x) => this.keys.has(x)) ? 1 : 0, I = this.input, x = I.x + k('KeyD') - k('KeyA'), y = I.y + k('KeyW', 'ArrowUp') - k('KeyS', 'ArrowDown'), turn = k('ArrowRight') - k('ArrowLeft'), o = { x: Math.max(-1, Math.min(1, x)), y: Math.max(-1, Math.min(1, y)), turn, dx: I.lookX, dy: I.lookY, hold: I.hold || !!k('KeyE', 'Space', 'Enter'), lean: I.lean || Math.sign(k('KeyD', 'ArrowRight') - k('KeyA', 'ArrowLeft')) || (Math.abs(I.x) > 0.3 ? Math.sign(I.x) : 0) }; I.lookX = I.lookY = 0; return o; }
  show(on) { this.store.set(on ? { show: true } : { show: false, lean: null, keys: null }); }
  home(href) { this.store.set({ home: href }); }
  place(t) { this.store.set({ place: t }); }
  goal(t) { this.store.set({ goal: t }); }
  errand(t, mark = '') { if (this._err === t) return; this._err = t; this.store.set({ errand: t ? { text: t, mark } : null }); }
  san(v) { this.store.set({ san: Math.round(v) }); }
  mute(m) { this.store.set({ muted: m }); }
  action(label, hint = '') { const key = label + '|' + hint; if (this._act === key) return; this._act = key; this.store.set({ action: label ? { label, hint } : null }); }
  gauge(v, hot = false) { const s = this.els.main?.style; if (!s) return; s.setProperty('--go', v == null ? 0 : 1); if (v != null) { s.setProperty('--g', v.toFixed(3)); s.setProperty('--gc', hot ? '#ffb02e' : '#fffaf5'); } }
  side(list) { const key = list.map((b) => b.label).join('|'); if (this._side === key) return; this._side = key; this.store.set({ sides: list }); }
  // hot: the side worth pressing, -1 left, 1 right. Objects are only replaced when they change.
  leanOn(on, hot = 0) { const now = on ? hot : null; if (this._lean === now) return; this._lean = now; this.store.set({ lean: on ? { hot } : null }); }
  // which keys, or which drag, to show in the corner: walk, look, sail, bite, fight, reel or null
  hint(kind, hot = 0) { const key = kind && kind + hot; if (this._keys === key) return; this._keys = key; this.store.set({ keys: kind ? { kind, hot } : null }); }
  note(t, sec = 3.4, who = null) { clearTimeout(this._nt); this.store.set({ sub: t ? { text: t, who } : null }); if (t) this._nt = setTimeout(() => this.store.set({ sub: null }), sec * 1000); }
  // The radio waits for a quiet moment, and lets it go if there is none.
  call(who, t, sec = 6, left = 12) { if (left <= 0) return; if (this.store.get().sub || this.veil) { setTimeout(() => this.call(who, t, sec, left - 1), 900); return; } this.note(t, sec, who); this.hooks.sound('talk', 3); }
  // things that follow a place in the world; at() gives a Vector3
  pin(cls, at, { text = '', name = '', sec = 0, edge = false, low = false, key = null } = {}) { if (key) this.unpin(key); const w = el('div', 's-float'), b = el('div', cls); if (name) b.append(el('em', '', name)); b.append(el('span', neat(text, 10), text)); w.append(b); w.style.visibility = 'hidden'; this.pinL.append(w); const p = { w, b, at, edge, low, key, left: sec || Infinity }; this.pins.push(p); return p; }
  unpin(key) { this.pins = this.pins.filter((p) => { if (p.key === key) { p.w.remove(); return false; } return true; }); }
  say(key, name, text, at, sec = 3.2) { this.pin('s-say', at, { text, name, sec, key: 'say' + key }); }
  clearPins() { for (const p of this.pins) p.w.remove(); this.pins = []; }
  shout(text, x = 0.5, y = 0.42, color = '#ffd25a', tilt = -7) { const e = el('div', 's-fx', text); e.style.cssText = `left:${x * 100}%;top:${y * 100}%;--c:${color};--a:${tilt}deg`; e.setAttribute('aria-hidden', 'true'); this.pinL.append(e); setTimeout(() => e.remove(), 820); }
  update(dt, cam) {
    const w = innerWidth, h = innerHeight, used = [], hud = this.hudB, low = w < 620 ? 236 : 150;
    this.pins = this.pins.filter((p) => { p.left -= dt; if (p.left <= 0) { p.w.remove(); return false; } const v = p.at(_p); if (!v) { p.w.style.visibility = 'hidden'; return true; } v.project(cam); const behind = v.z > 1; let x = (v.x * 0.5 + 0.5) * w, y = (0.5 - v.y * 0.5) * h;
      if (p.edge) { const out = behind || x < 40 || x > w - 40; if (behind) x = v.x > 0 ? 0 : w; x = Math.max(70, Math.min(w - 70, x)); y = out ? h * (p.low ? 0.52 : 0.44) : Math.max(hud + 54, Math.min(h - (w < 900 ? 350 : 230), y)); p.b.classList.toggle('off', out); p.w.style.visibility = 'visible'; }
      else { p.w.style.visibility = behind ? 'hidden' : 'visible'; if (behind) return true; if (p.b.className === 's-say') { const bw = p.b.offsetWidth / 2 + 16, bh = p.b.offsetHeight; x = Math.max(bw, Math.min(w - bw, x)); const top = bh + (w < 620 || x - bw < 580 ? Math.max(154, hud + 20) : x + bw > w - 130 ? 150 : 30); if (y < top - 30) x = Math.max(bw, Math.min(w - bw, x + (x < w / 2 ? 1 : -1) * Math.min(w * 0.2, 90 + bw))); y = Math.max(top, Math.min(h - low, y)); // too close: step aside from the face
        for (const [ux, uy, uw, uh] of used) if (Math.abs(ux - x) < uw + bw - 16 && Math.abs(uy - y) < (uh + bh) / 2 + 22) y = uy - uh - 24 > top ? uy - uh - 24 : uy + bh + 24; used.push([x, y, bw, bh]); } }
      p.w.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`; return true; });
  }
  // A card asks one thing and resolves with the value of the button.
  card({ title, text = [], body = null, buttons, mid = false, stack = false, cancel, onFocus }) {
    return new Promise((done) => {
      const held = this.input.hold, close = (v) => { off(); this.store.set({ card: null }); done(v); }, off = this.layer(cancel === undefined ? null : () => close(cancel));
      this.still(); this.store.set({ card: { id: ++this.cards, title, text, body, buttons, mid, stack, onFocus, held, close } });
    });
  }
  cover(c) { return new Promise((done) => { const off = this.layer(), close = (v) => { off(); this.store.set({ cover: null }); done(v); }; this.store.set({ cover: { ...c, close } }); }); }
  // Pages: one at a time over the game or the cover. Back from one that the
  // menu opened goes to the menu.
  open(page) { const from = this.store.get().page; this._off?.(); this._from = page !== 'menu' && from === 'menu' ? 'menu' : null; this._off = this.layer(() => this.close()); this.still(); this.store.set({ page }); this.hooks.sound('page'); }
  close() { this._off?.(); this._off = null; if (this._from) this.open('menu'); else this.store.set({ page: null }); }
  play(n) { this._air?.(); this._air = this.layer(() => this.stop(n)); this.store.set({ air: n }); }
  stop(n) { this._air?.(); this._air = null; this.hooks.heard(n); this.store.set({ air: null }); }
  // A story (98). Resolves true when it was read to the end, false when left.
  tale(t) { return new Promise((done) => { const close = (v) => { off(); this.store.set({ tale: null }); done(v); }, off = this.layer(() => close(false)); this.still(); this.store.set({ tale: { ...t, key: ++this.cards, close } }); this.hooks.sound('page'); }); }
  still() { this.keys.clear(); this.input.hold = false; this.input.x = this.input.y = this.input.lean = 0; }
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
