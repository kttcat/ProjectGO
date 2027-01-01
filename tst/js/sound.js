// Sound minimal pack (2026-12-14): WebAudio procedural only, zero
// audio assets (free-first, no load weight). Ambient sea/city noise
// + a few UI/movement one-shots. Imports only ./state.js (charPos /
// nightMode) so ui/player/vehicles can import sfx() with no cycle.
//
// Autoplay policy: the AudioContext is created on the first user
// gesture (pointerdown / keydown), never at load. Mute lives in
// localStorage projectgo_sound ('0' = off; default on, low volume).
import { charPos, nightMode } from './state.js';

const SOUND_KEY = 'projectgo_sound';
let ctx = null;
let master = null;
let seaGain = null;
let cityGain = null;
let enabled = true;
try { enabled = localStorage.getItem(SOUND_KEY) !== '0'; } catch (e) { /* private mode */ }

export function isSoundEnabled() { return enabled; }
// For tile-sound.js: the running context and the muted/unmuted master
// bus, or null before the first gesture.
export function audioBus() { return enabled && ctx && master && ctx.state === 'running' ? { ctx, master } : null; }
export function setSoundEnabled(v) {
  enabled = !!v;
  try { localStorage.setItem(SOUND_KEY, enabled ? '1' : '0'); } catch (e) { /* ignore */ }
  if (master && ctx) master.gain.setTargetAtTime(enabled ? 1 : 0, ctx.currentTime, 0.05);
  if (enabled) ensureCtx();
}

function noiseBuffer() {
  const len = ctx.sampleRate * 2;
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  let last = 0;
  for (let i = 0; i < len; i++) {
    // pink-ish: leaky integration of white noise, softer than raw hiss
    const white = Math.random() * 2 - 1;
    last = last * 0.98 + white * 0.02;
    d[i] = last * 3.2;
  }
  return buf;
}

function startAmbient() {
  const buf = noiseBuffer();
  // sea: band-passed noise with a slow LFO swell (waves)
  const seaSrc = ctx.createBufferSource(); seaSrc.buffer = buf; seaSrc.loop = true;
  const seaFilter = ctx.createBiquadFilter();
  seaFilter.type = 'bandpass'; seaFilter.frequency.value = 480; seaFilter.Q.value = 0.6;
  seaGain = ctx.createGain(); seaGain.gain.value = 0.02;
  const lfo = ctx.createOscillator(); lfo.frequency.value = 0.09;
  const lfoGain = ctx.createGain(); lfoGain.gain.value = 0.012;
  lfo.connect(lfoGain); lfoGain.connect(seaGain.gain);
  seaSrc.connect(seaFilter); seaFilter.connect(seaGain); seaGain.connect(master);
  seaSrc.start(); lfo.start();
  // city: low rumble, quieter at night (updateAmbient scales it)
  const citySrc = ctx.createBufferSource(); citySrc.buffer = buf; citySrc.loop = true;
  citySrc.playbackRate.value = 0.5;
  const cityFilter = ctx.createBiquadFilter();
  cityFilter.type = 'lowpass'; cityFilter.frequency.value = 220;
  cityGain = ctx.createGain(); cityGain.gain.value = 0.015;
  citySrc.connect(cityFilter); cityFilter.connect(cityGain); cityGain.connect(master);
  citySrc.start();
  setInterval(updateAmbient, 1000);
  updateAmbient();
}

// Sea gets louder near the pier deck (305, 260), city rumble fades
// there and at night. Restrained levels: ambience, not a soundtrack.
function updateAmbient() {
  if (!ctx || !seaGain) return;
  const dSea = Math.hypot(charPos.x - 305, charPos.z - 260);
  const seaT = Math.max(0, Math.min(1, 1 - dSea / 320));
  const t = ctx.currentTime;
  seaGain.gain.setTargetAtTime(0.008 + seaT * 0.05, t, 0.8);
  cityGain.gain.setTargetAtTime((0.02 - seaT * 0.012) * (nightMode ? 0.45 : 1), t, 0.8);
}

function ensureCtx() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return true; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return false;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = enabled ? 1 : 0;
  master.connect(ctx.destination);
  startAmbient();
  return true;
}

function tone(freq, dur, type, vol, when, slideTo) {
  const t0 = ctx.currentTime + (when || 0);
  const osc = ctx.createOscillator();
  osc.type = type || 'sine'; osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t0);
  g.gain.linearRampToValueAtTime(vol, t0 + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(g); g.connect(master);
  osc.start(t0); osc.stop(t0 + dur + 0.05);
}

function noiseBurst(dur, filterFreq, vol) {
  const src = ctx.createBufferSource(); src.buffer = noiseBuffer();
  const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = filterFreq;
  const g = ctx.createGain();
  const t0 = ctx.currentTime;
  g.gain.setValueAtTime(vol, t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  src.connect(f); f.connect(g); g.connect(master);
  src.start(t0); src.stop(t0 + dur + 0.05);
}

// One-shot catalogue. Callers: ui.js (event/goal), player.js (step),
// vehicles.js (door/bell), global button clicks below (click).
const lastPlayed = {};
export function sfx(name) {
  if (!enabled || !ctx) return;
  const now = performance.now();
  const minGap = name === 'step' ? 180 : 60; // throttle repeats
  if (lastPlayed[name] && now - lastPlayed[name] < minGap) return;
  lastPlayed[name] = now;
  if (name === 'click') tone(880, 0.07, 'triangle', 0.05);
  else if (name === 'event') { tone(660, 0.16, 'sine', 0.09); tone(990, 0.22, 'sine', 0.09, 0.13); }
  else if (name === 'goal') { tone(523, 0.18, 'triangle', 0.1); tone(659, 0.18, 'triangle', 0.1, 0.12); tone(784, 0.3, 'triangle', 0.1, 0.24); }
  else if (name === 'step') noiseBurst(0.09, 420, 0.05);
  else if (name === 'door') { noiseBurst(0.14, 300, 0.14); tone(110, 0.16, 'sine', 0.1, 0.02, 70); }
  else if (name === 'bell') { tone(1568, 0.5, 'sine', 0.07); tone(2093, 0.35, 'sine', 0.04, 0.02); }
}

export function initSound() {
  const unlock = () => { if (enabled) ensureCtx(); };
  window.addEventListener('pointerdown', unlock, { passive: true });
  window.addEventListener('keydown', unlock);
  // UI clicks: any button, one place, no per-button wiring
  document.addEventListener('click', (e) => {
    if (e.target.closest && e.target.closest('button')) sfx('click');
  }, true);
  document.addEventListener('visibilitychange', () => {
    if (!ctx) return;
    if (document.hidden) ctx.suspend();
    else if (enabled) ctx.resume();
  });
}
