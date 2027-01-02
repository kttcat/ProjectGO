// The first seconds, cut like a page: a low wide panel of the street with
// two captions, then the character card. Seven and a half seconds, hard
// cuts, and any input hands the camera straight back. It plays once per
// browser; the card stays in the phone menu. ?intro=0 never, ?intro=1 always.
//
// Shots are placed from the player's own position and heading, so the same
// page works on the square and in the air (phones start flying).
import { MANHUA } from './ink.js';
import { initManhua, updateManhua, setPage, backButton } from './manhua.js';

export const SHOTS = [
  { at: 0, until: 3.4, captions: [0.35, 1.7] },
  { at: 3.4, until: 7.5, card: true },
];
export const OPENING_SECONDS = SHOTS[SHOTS.length - 1].until;
// What the page shows t seconds in: { shot, u (0..1 inside the shot), narration, card } or null when over.
export function pageAt(t) {
  const i = SHOTS.findIndex((s) => t >= s.at && t < s.until); if (i < 0) return null;
  const s = SHOTS[i];
  return { shot: i, u: (t - s.at) / (s.until - s.at), narration: (s.captions || []).filter((c) => t >= s.at + c).length, card: !!s.card };
}
// Camera for a shot, in metres from the player: f ahead, r to his right, y up.
export function shotAt(shot, u, portrait, still = false) {
  const d = still ? 0.5 : u;
  if (shot === 0) return portrait
    ? { f: -3.1 + 0.30 * d, r: 1.5, y: 0.75, tf: 9, tr: -3.2, ty: 2.2, fov: 58 }
    : { f: -2.8 + 0.30 * d, r: 1.9, y: 0.55, tf: 9, tr: -1.3, ty: 2.25, fov: 50 }; // from his right: the dog walks on his left
  return portrait
    ? { f: 3.75 - 0.14 * d, r: 1.2, y: 1.22, tf: 0, tr: 0, ty: 1.14, fov: 30 }
    : { f: 3.15 - 0.14 * d, r: 1.05, y: 1.22, tf: 0, tr: -0.56, ty: 1.54, fov: 25 };
}

const KEY = 'projectgo_tst_opening', Q = new URLSearchParams(typeof location === 'undefined' ? '' : location.search);
const STILL = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
let D = null, state = 'off', t = 0, waited = 0, fov = 0; // off | wait | play | card

export function initOpening(deps) {
  initManhua();
  if (!MANHUA) return;
  D = deps;
  const q = Q.get('intro');
  // ?debug=1 is the measuring rig: it wants the plain camera from the first frame
  if (q === '1' || (q !== '0' && Q.get('debug') !== '1' && D.lsGet(KEY) !== '1')) state = 'wait';
  for (const ev of ['keydown', 'pointerdown', 'wheel']) addEventListener(ev, onInput, { capture: true, passive: false });
  const row = document.getElementById('pause-card'); row.hidden = false;
  row.addEventListener('click', () => { D.setPauseMenu(false); if (D.onFoot()) start('card'); else D.showToast('下車、回到街上，再看角色卡。', 3000); });
}
function onInput(e) {
  if (state === 'off' || (state === 'wait' && e.type === 'keydown' && /^(Shift|Control|Alt|Meta)/.test(e.key))) return;
  const shown = state === 'play' || state === 'card', button = shown && e.target === backButton();
  // the page is a page: the key or tap that closes it does nothing else, except walking keys
  if (shown && (button || state === 'card' || e.code === 'Escape' || e.code === 'Space' || e.code === 'Enter')) { e.preventDefault(); e.stopImmediatePropagation(); }
  stop();
}
function start(mode) {
  state = mode; t = mode === 'card' ? SHOTS[1].at : 0; fov = D.camera.fov; D.setCamOverride(true); D.showWings(mode === 'card');
}
function stop() {
  const shown = state === 'play' || state === 'card';
  if (state === 'play' && Q.get('intro') !== '1') D.lsSet(KEY, '1');
  state = 'off'; if (!shown) return;
  setPage(); D.showWings(false); D.camera.fov = fov; D.camera.updateProjectionMatrix(); D.setCamOverride(false); D.snapCamera();
}
// After the body has moved, before the frame is drawn.
export function updateOpening(dt, pos, yaw) {
  if (!D) return;
  let focus = null;
  if (state === 'wait') { if (D.ready()) start('play'); else if (D.booted() && (waited += dt) > 20) state = 'off'; }
  if (state === 'play' || state === 'card') {
    const page = state === 'card' ? { shot: 1, u: 0.5, narration: 0, card: true } : pageAt(t);
    if (!page || D.keyHeld()) stop();
    else {
      const portrait = D.camera.aspect < 1, s = shotAt(page.shot, page.u, portrait, STILL || state === 'card'), c = D.camera, fx = Math.sin(yaw), fz = Math.cos(yaw);
      if (c.fov !== s.fov) { c.fov = s.fov; c.updateProjectionMatrix(); }
      c.position.set(pos.x + fx * s.f - fz * s.r, pos.y + s.y, pos.z + fz * s.f + fx * s.r);
      c.lookAt(pos.x + fx * s.tf - fz * s.tr, pos.y + s.ty, pos.z + fz * s.tf + fx * s.tr);
      if (page.card) { D.showWings(true); focus = portrait ? { k: 0.9, x: 0.5, y: 0.30, clear: 0.66 } : { k: 0.9, x: 0.33, y: 0.44, clear: 0.68 }; }
      setPage({ playing: true, narration: page.narration, cardOn: page.card, word: state === 'card' ? '返回' : '跳過' });
      t += dt;
    }
  }
  updateManhua(dt, pos, focus);
}
export const openingState = () => state;
