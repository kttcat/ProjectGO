// gamepad.js — standard-mapping gamepad support.
// Left stick walks (via the shared keys map), right stick orbits
// the camera, A flies up / B descends, LB runs, X interacts (E),
// Y vehicle (F), Back returns to ground (G). Rollback: ?nogamepad=1.
// Pad-owned keys are tracked so releasing the pad never clears a
// key the player is physically holding on the keyboard.
let deps = null;
const padKeys = new Set();
const prevButtons = [];
const DEAD = 0.18;

function setKey(code, on) {
  if (!deps) return;
  if (on) { deps.keys[code] = true; padKeys.add(code); }
  else if (padKeys.has(code)) { deps.keys[code] = false; padKeys.delete(code); }
}
function tap(code) {
  window.dispatchEvent(new KeyboardEvent('keydown', { code }));
  window.dispatchEvent(new KeyboardEvent('keyup', { code }));
}
const dz = (v) => (Math.abs(v) < DEAD ? 0 : v);

export function initGamepad(d) {
  if (new URLSearchParams(location.search).get('nogamepad') === '1') return;
  deps = d;
  window.addEventListener('gamepadconnected', (e) => {
    if (deps.showToast) deps.showToast('🎮 手把已連接：' + e.gamepad.id.slice(0, 32), 3000);
  });
  window.addEventListener('gamepaddisconnected', () => {
    for (const k of [...padKeys]) setKey(k, false);
  });
}

export function updateGamepad(dt) {
  if (!deps || !navigator.getGamepads) return;
  const pad = [...navigator.getGamepads()].find((g) => g && g.connected);
  if (!pad) return;
  const [lx, ly, rx, ry] = pad.axes.map(dz);
  setKey('KeyW', ly < -0.35); setKey('KeyS', ly > 0.35);
  setKey('KeyA', lx < -0.35); setKey('KeyD', lx > 0.35);
  const b = (i) => !!(pad.buttons[i] && pad.buttons[i].pressed);
  setKey('Space', b(0));          // A
  setKey('ControlLeft', b(1));    // B
  setKey('ShiftLeft', b(4) || b(10)); // LB / L3 run
  // Edge-triggered contextual actions reuse the keyboard handlers.
  for (const [i, code] of [[2, 'KeyE'], [3, 'KeyF'], [8, 'KeyG']]) {
    if (b(i) && !prevButtons[i]) tap(code);
    prevButtons[i] = b(i);
  }
  if (rx || ry) {
    deps.setCamYaw(deps.getCamYaw() - rx * 2.2 * dt);
    const p = deps.getCamPitch() + ry * 1.6 * dt;
    deps.setCamPitch(Math.max(-0.2, Math.min(1.35, p)));
  }
}
