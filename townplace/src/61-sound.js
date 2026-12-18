// 61-sound: procedural sea sound (uyu 2026-12-18 試聽).
// True pink noise (Paul Kellet, measured -3.01 dB/oct) + dual
// incommensurate LFO swell so waves never feel metronomic.
// Zero audio files. Gesture-unlocked, mute persisted, ?nosea=1
// rollback. Self-injects its toggle into the system drawer group
// so no other module needs to know about sound.
const MUTE_KEY = 'townplace-sea-muted';

function pinkNoiseBuffer(ctx, seconds = 4) {
  const len = ctx.sampleRate * seconds;
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
  for (let i = 0; i < len; i++) {
    const w = Math.random() * 2 - 1;
    b0 = 0.99886 * b0 + w * 0.0555179;
    b1 = 0.99332 * b1 + w * 0.0750759;
    b2 = 0.96900 * b2 + w * 0.1538520;
    b3 = 0.86650 * b3 + w * 0.3104856;
    b4 = 0.55000 * b4 + w * 0.5329522;
    b5 = -0.7616 * b5 - w * 0.0168980;
    d[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11;
    b6 = w * 0.115926;
  }
  // Crossfade loop seam (last 50ms into head) to avoid click.
  const fade = Math.min(len >> 2, (ctx.sampleRate * 0.05) | 0);
  for (let i = 0; i < fade; i++) {
    const t = i / fade;
    d[len - fade + i] = d[len - fade + i] * (1 - t) + d[i] * t;
  }
  return buf;
}

function startSea(ctx, master, buf) {
  const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass'; lp.frequency.value = 900; lp.Q.value = 0.4;
  const seaGain = ctx.createGain(); seaGain.gain.value = 0.03;
  src.connect(lp); lp.connect(seaGain); seaGain.connect(master);

  const hissSrc = ctx.createBufferSource();
  hissSrc.buffer = buf; hissSrc.loop = true; hissSrc.playbackRate.value = 1.7;
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass'; bp.frequency.value = 2400; bp.Q.value = 0.8;
  const hissGain = ctx.createGain(); hissGain.gain.value = 0.006;
  hissSrc.connect(bp); bp.connect(hissGain); hissGain.connect(master);

  const mkLfo = (freq, depth, target, phase = 0) => {
    const osc = ctx.createOscillator(); osc.frequency.value = freq;
    const g = ctx.createGain(); g.gain.value = depth;
    osc.connect(g); g.connect(target); osc.start(ctx.currentTime + phase);
    return osc;
  };
  // Swell 0.07Hz (14.3s) depth 36% + 0.113Hz (8.8s) depth 19%
  // of base 0.03 -> gain range ~0.0135-0.0465, restrained.
  mkLfo(0.07, 0.0108, seaGain.gain);
  mkLfo(0.113, 0.0057, seaGain.gain, 2.4);
  mkLfo(0.07, 260, lp.frequency);        // crest brightening
  mkLfo(0.113, 0.0035, hissGain.gain, 2.4); // foam follows swell
  src.start(); hissSrc.start();
}

export function setupSeaSound() {
  if (new URLSearchParams(location.search).has('nosea')) return;
  let muted = false;
  try { muted = localStorage.getItem(MUTE_KEY) === '1'; } catch { /* private mode */ }
  let actx = null;

  const btn = document.createElement('button');
  const render = () => { btn.textContent = muted ? '🔇 海浪聲：關' : '🌊 海浪聲：開'; };
  render();
  const group = document.getElementById('console-group-system');
  if (group) group.appendChild(btn);

  function ensureCtx() {
    if (actx) return actx;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    actx = new AC();
    const master = actx.createGain(); master.gain.value = 1;
    master.connect(actx.destination);
    startSea(actx, master, pinkNoiseBuffer(actx));
    return actx;
  }
  function apply() {
    render();
    try { localStorage.setItem(MUTE_KEY, muted ? '1' : '0'); } catch { /* ignore */ }
    if (muted) { if (actx) actx.suspend(); return; }
    const c = ensureCtx();
    if (c && c.state === 'suspended') c.resume();
  }
  btn.addEventListener('click', () => { muted = !muted; apply(); });
  // Autoplay policy: start on first gesture if not muted.
  const unlock = () => { if (!muted) apply(); };
  addEventListener('pointerdown', unlock, { once: true });
  addEventListener('keydown', unlock, { once: true });
  document.addEventListener('visibilitychange', () => {
    if (!actx) return;
    if (document.hidden) actx.suspend();
    else if (!muted) actx.resume();
  });
}
