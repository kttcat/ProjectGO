// The page around the fight: one stage, one leg, one bridge. What ../trip/
// does for a whole night, for one street.
import { DEBUG, TIER } from '../js/config.js';
import { makeStage } from '../js/stage.js';
import { mount as street } from './js/main.js';

export async function mount(el, bridge) {
  const stage = await makeStage(el, { webgl: DEBUG.webgl }), off = new AbortController(), T = { run: 0, muted: false, audio: null }, context = () => { const A = globalThis.AudioContext ?? globalThis.webkitAudioContext; if (T.audio) T.audio.resume(); return T.audio ??= new A(); };
  const ui = { phase: (p) => bridge.set({ phase: p }), say: (line) => bridge.set({ line }), set: bridge.set, text: bridge.text, style: bridge.style, ask: (name) => bridge.send(name), get run() { return T.run; }, done(out) { bridge.set({ phase: 'done', line: null, end: out.end }); } };
  const leg = await street(stage, ui, { context }); stage.put(leg); bridge.set({ debug: DEBUG.on }); const blur = () => document.activeElement?.blur();
  bridge.on({ start() { blur(); context(); leg.start(); }, again() { blur(); T.run++; leg.start(); }, pause() { blur(); leg.pause(); }, press: (id) => leg.press(id), lift: (id) => leg.lift(id), mute() { T.muted = !T.muted; leg.mute(T.muted); bridge.set({ muted: T.muted }); } });
  document.addEventListener('visibilitychange', () => { if (document.hidden && leg.live) leg.pause(); }, { signal: off.signal });
  window.render_game_to_text = () => JSON.stringify({ ...leg.text(), shown: bridge.get().phase, zh: bridge.get().line?.[0] ?? '', en: bridge.get().line?.[1] ?? '', mindText: bridge.read('mind'), seaText: bridge.read('sea'), backend: stage.backend, tier: TIER.name, draws: stage.draws, tris: stage.tris, geometries: stage.renderer.info.memory.geometries, textures: stage.renderer.info.memory.textures, ms: +stage.ms.toFixed(1) });
  window.advanceTime = (ms, render = true) => { for (let i = Math.max(1, Math.round(ms / (1000 / 60))); i--;) leg.tick(1 / 60); if (render) stage.draw(); };
  if (DEBUG.on || DEBUG.still) window.shade = { stage, bridge, get leg() { return leg.debug; } }; if (!DEBUG.still) stage.run(leg.tick); if (DEBUG.auto) bridge.send('start');
  return { dispose() { off.abort(); stage.dispose(); T.audio?.close(); delete window.render_game_to_text; delete window.advanceTime; } };
}
