// Keyboard, touch and gamepad, merged into one set of pedals. `signal`, if
// there is one, takes every listener away again.
const KEYS = { ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ArrowUp: 'gas', KeyW: 'gas', ArrowDown: 'brake', KeyS: 'brake', Space: 'hand' };

export class Input {
  constructor(actions, signal) {
    const on = (el, type, f) => el.addEventListener(type, f, { signal });
    this.held = new Set(); this.codes = new Set(); this.touch = new Map(); this.pad = {};
    on(globalThis, 'keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const k = KEYS[e.code];
      this.codes.add(e.code);
      const onButton = e.target instanceof Element && e.target.closest('button, a');
      if (k && !(onButton && e.code === 'Space')) { this.held.add(k); e.preventDefault(); }
      if (!e.repeat) actions[e.code]?.();
    });
    on(globalThis, 'keyup', (e) => { this.codes.delete(e.code); if (KEYS[e.code]) this.held.delete(KEYS[e.code]); });
    on(globalThis, 'blur', () => { this.held.clear(); this.codes.clear(); this.touch.clear(); });
    for (const b of document.querySelectorAll('[data-hold]')) {
      const end = (e) => { this.touch.delete(e.pointerId); b.classList.remove('on'); };
      on(b, 'pointerdown', (e) => { b.setPointerCapture(e.pointerId); this.touch.set(e.pointerId, b.dataset.hold); b.classList.add('on'); e.preventDefault(); });
      for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) on(b, t, end);
      on(b, 'contextmenu', (e) => e.preventDefault());
    }
    this.actions = actions;
  }

  gamepad() { return [...(navigator.getGamepads?.() ?? [])].find((p) => p?.connected && p.mapping === 'standard'); }

  read(out) {
    const t = [...this.touch.values()], on = (k) => (this.held.has(k) || t.includes(k) ? 1 : 0);
    out.steer = on('left') - on('right'); out.gas = on('gas'); out.brake = on('brake'); out.hand = on('hand');
    const g = this.gamepad();
    if (g) {
      const x = g.axes[0], dead = Math.abs(x) < 0.1 ? 0 : (x - Math.sign(x) * 0.1) / 0.9;
      if (dead) out.steer = -Math.sign(dead) * Math.abs(dead) ** 1.5;
      out.gas = Math.max(out.gas, g.buttons[7].value); out.brake = Math.max(out.brake, g.buttons[6].value); out.hand = Math.max(out.hand, g.buttons[0].value);
      for (const [i, code] of [[3, 'KeyC'], [9, 'Escape'], [1, 'KeyR'], [2, 'KeyE']]) { if (g.buttons[i].pressed && !this.pad[i]) this.actions[code]?.(); this.pad[i] = g.buttons[i].pressed; }
    }
    return out;
  }
}
