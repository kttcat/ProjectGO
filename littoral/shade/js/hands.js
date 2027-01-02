// Keys and mouse, a gamepad, or two thumbs: all of it ends up in the one
// object the rules read. Aim is a direction in the world; `aimed` says whether
// anybody is pointing at anything, otherwise the nearest shade will do.
const EDGE = { KeyQ: 'open', KeyK: 'open', KeyE: 'beam', KeyL: 'beam', Space: 'roll', ShiftLeft: 'roll' }, PADS = { 0: 'roll', 2: 'swing', 3: 'open', 1: 'beam', 5: 'swing', 7: 'beam', 6: 'open' };

export class Hands {
  constructor(el, actions, signal) {
    const on = (t, type, f, o = {}) => t.addEventListener(type, f, { signal, ...o }); this.codes = new Set(); this.hit = new Set(); this.down = new Set(); this.point = null; this.stick = null; this.pad = {}; this.live = false; this.actions = actions;
    on(globalThis, 'keydown', (e) => { if (e.ctrlKey || e.metaKey || e.altKey) return; const button = e.target instanceof Element && e.target.closest('button, a'); if (this.live && !button && /^(Arrow|Space)/.test(e.code)) e.preventDefault(); this.codes.add(e.code); if (!e.repeat) { if (EDGE[e.code] && !(button && e.code === 'Space')) this.hit.add(EDGE[e.code]); actions[e.code]?.(); } if (/^(KeyJ|Arrow)/.test(e.code)) this.point = null; });
    on(globalThis, 'keyup', (e) => this.codes.delete(e.code)); on(globalThis, 'blur', () => this.release());
    on(el, 'contextmenu', (e) => e.preventDefault());
    on(el, 'pointerdown', (e) => { if (!this.live) return; if (e.pointerType === 'mouse') { this.point = [e.clientX, e.clientY]; if (e.button === 2) this.hit.add('beam'); else if (e.button === 0) { this.down.add('mouse'); this.hit.add('swing'); } } else if (!this.stick) this.stick = { id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, dy: 0 }; try { el.setPointerCapture(e.pointerId); } catch { /* gone already */ } });
    on(globalThis, 'pointermove', (e) => { if (e.pointerType === 'mouse') this.point = [e.clientX, e.clientY]; const s = this.stick; if (s?.id === e.pointerId) { let dx = (e.clientX - s.x) / 46, dy = (e.clientY - s.y) / 46; const l = Math.hypot(dx, dy); if (l > 1) { s.x += (dx - dx / l) * 46 * 0.5; s.y += (dy - dy / l) * 46 * 0.5; dx /= l; dy /= l; } s.dx = dx; s.dy = dy; } });
    for (const t of ['pointerup', 'pointercancel']) on(globalThis, t, (e) => { if (e.pointerType === 'mouse') this.down.delete('mouse'); if (this.stick?.id === e.pointerId) this.stick = null; });
  }
  // The four buttons of the shell.
  press(id) { this.point = null; this.hit.add(id); this.down.add(id); }
  lift(id) { this.down.delete(id); }
  release() { this.codes.clear(); this.hit.clear(); this.down.clear(); this.stick = null; }

  // yaw: which way the camera looks. world([x, y]): from a point on the screen to one on the street.
  read(out, yaw, world, you) {
    const k = this.codes, on = (...c) => (c.some((v) => k.has(v)) ? 1 : 0); let r = on('KeyD', 'ArrowRight') - on('KeyA', 'ArrowLeft'), f = on('KeyW', 'ArrowUp') - on('KeyS', 'ArrowDown'); if (this.stick) { r += this.stick.dx; f -= this.stick.dy; }
    const g = [...(globalThis.navigator?.getGamepads?.() ?? [])].find((p) => p?.connected && p.mapping === 'standard'); let ar = 0, af = 0; if (g) { const dead = (v) => (Math.abs(v ?? 0) < 0.18 ? 0 : v); r += dead(g.axes[0]); f -= dead(g.axes[1]); ar = dead(g.axes[2]); af = -dead(g.axes[3]); for (const [i, id] of Object.entries(PADS)) { const on2 = g.buttons[i]?.pressed; if (on2 && !this.pad[i]) { this.hit.add(id); this.point = null; } this.pad[i] = on2; if (on2 && id === 'swing') out.hold = true; } if (g.buttons[9]?.pressed && !this.pad.start) this.actions.Escape?.(); this.pad.start = g.buttons[9]?.pressed; }
    const s = Math.sin(yaw), c = Math.cos(yaw), turn = (a, b) => [-c * a + s * b, s * a + c * b]; [out.mx, out.mz] = turn(r, f); out.ax = out.az = 0; out.aimed = false;
    if (ar || af) { [out.ax, out.az] = turn(ar, af); out.aimed = true; } else if (this.point && !this.stick) { const p = world(this.point); if (p) { out.ax = p[0] - you.x; out.az = p[1] - you.z; out.aimed = true; } }
    out.swing = this.hit.has('swing') || this.down.has('mouse') || this.down.has('swing') || k.has('KeyJ') || !!(g && (g.buttons[2]?.pressed || g.buttons[5]?.pressed)); for (const id of ['open', 'beam', 'roll']) out[id] = this.hit.has(id); this.hit.clear(); return out;
  }
}
