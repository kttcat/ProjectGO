// One night, one canvas: the road north, the crossing, the ruins, the camp.
// This is the vanilla side of the page. It owns the stage, decides which leg is
// on it, and hands each one what the one before came away with. It knows
// nothing of the shell but the bridge (bridge.js); legs know only `ui`.
//
//   mount(el, bridge) -> { dispose }      commands: start, again, act, pause, mute, swap
import { AUTO } from '../border/js/config.js';
import { DEBUG, SAN, TIER, clamp, smooth } from '../js/config.js';
import { makeStage } from '../js/stage.js';
import { between } from '../js/passing.js';
import { Drift } from './drift.js';
import { brief, buy, perks, settle, shelf, stock } from './ledger.js';
import { SAID, both } from './lines.js';

export const VERSION = '2027-01-02-littoral-trip-v0.2.2';
const LEGS = { north: () => import('../north/js/main.js'), border: () => import('../border/js/main.js'), ebb: () => import('../ebb/js/main.js') };
// Where the trip can be joined: [leg, place in it].
export const PLACES = { north: ['north'], post: ['north', 'post'], border: ['border'], school: ['border', 'school'], watch: ['border', 'watch'], town: ['border', 'town'], dike: ['border', 'dike'], shore: ['border', 'shore'], ruins: ['ebb', 'jetty'], tide: ['ebb', 'tide'], camp: ['ebb'] };
const NEXT = { north: 'border', border: 'ebb' }, VEIL = { fall: 1.1, lift: 1.9, hold: 0.7, tint: 0.3, hum: 0.4 }, KEY = 'littoral.san'; // s

const memory = { get() { try { const v = sessionStorage.getItem(KEY); return v === null || !Number.isFinite(+v) ? null : clamp(+v, 0, 100); } catch { return null; } }, set(v) { try { sessionStorage.setItem(KEY, String(Math.round(v))); } catch { /* private window: nothing is carried over */ } } };

export async function mount(el, bridge) {
  const stage = await makeStage(el, { webgl: DEBUG.webgl }), q = new URLSearchParams(location.search), off = new AbortController();
  const keep = shelf(), T = { san: memory.get(), book: keep.load().book, run: 0, road: null, cross: null, camp: null, veil: 0, to: 0, wait: null, keep: 0, next: null, going: false, muted: false, audio: null, time: 0, chapters: [], gone: false };
  const drift = new Drift(el); let hum = null, cover = 1; const quiet = () => T.muted || document.hidden;
  const first = PLACES[q.get('at')] ? q.get('at') : q.has('end') ? 'camp' : 'north';

  // What a leg can say. While it is being put on, its own 'ready' is not news.
  const ui = {
    phase(p) { if (!T.going && p !== 'done') bridge.set({ phase: p }); }, say(l) { if (T.going) return; if (T.keep > 0) T.next = both(l); else bridge.set({ line: both(l) }); }, set: bridge.set, text: bridge.text, style: bridge.style, ask: (name) => bridge.send(name),
    get run() { return T.run; },
    done(out) { T.san = out.san; if (stage.leg.id === 'north') T.road = out; else if (stage.leg.id === 'border') T.cross = out; else { T.camp = out; memory.set(out.san); reckon(); bridge.set({ phase: 'done', line: null, end: ending() }); return; } go(NEXT[stage.leg.id], stage.leg.id === 'north' ? { shade: 'black', line: SAID.hall } : { shade: 'white', line: SAID[out.end === 'sea' ? 'ship' : 'bike'] }); },
  };
  const context = () => { const A = globalThis.AudioContext ?? globalThis.webkitAudioContext; if (T.audio) T.audio.resume(); return T.audio ??= new A(); };

  async function make(place) {
    const [id, at = null] = PLACES[place === 'ebb' ? 'ruins' : place], { mount: on } = await LEGS[id]();
    if (id === 'north') { T.road = T.cross = T.camp = null; return on(stage, ui, { san: T.san, at, context }); }
    if (id === 'border') return on(stage, ui, { san: T.san, at, context, tick: T.road ? 14 : 0 });
    const [{ makeStreet, plan, tieFor }, { makeBelow }] = await Promise.all([import('./street.js'), import('./below.js')]), X = T.cross;
    return on(stage, ui, { context, mem: { get: () => clamp((T.san ?? SAN.start * 0.7) + perks(T.book.own).tea, 0, 100), set: (v) => { T.san = v; } }, trip: { plan, tie: tieFor(X ?? {}, T.book.own), ruin: (city) => T.street = makeStreet(city, { boat: X?.end === 'sea', own: () => T.book.own, audio: () => (T.muted ? null : T.audio) }), deep: makeBelow, hello: SAID.hello, from: at === 'jetty' ? [3.9, 313, Math.PI] : at === 'tide' ? [3.5, 228, Math.PI] : null, late: at === 'tide' ? 205 : 0 } });
  }
  // Fetched while there is something else to look at.
  const ahead = (id) => { const n = NEXT[id]; if (!n) return; LEGS[n]().catch(() => 0); import('../ebb/js/plan.js').then((m) => m.default()).catch(() => 0); if (n === 'ebb') for (const f of [() => import('./street.js'), () => import('./below.js')]) f().catch(() => 0); };
  const reached = () => new Promise((ok) => { T.wait = ok; }), paint = () => new Promise((ok) => (DEBUG.still ? setTimeout(ok, 0) : requestAnimationFrame(() => setTimeout(ok, 0))));

  // From one leg to the next, behind the last picture of the one before, let
  // loose (drift.js), with a train passing somewhere. What was there keeps
  // moving until it can no longer be seen, and the new one is moving before it
  // can be. Without the picture the veil closes all the way, as it used to.
  async function go(place, { shade = 'black', line = null } = {}) {
    if (T.going) return; T.going = true; bridge.set({ shade, line, act: '', veiled: true });
    cover = 1; if (stage.leg) { stage.draw(); if (drift.take(stage.renderer.domElement)) { cover = VEIL.tint; drift.fade(smooth(0, 1, T.veil)); } } if (T.audio) { hum?.end(0.1); hum = between(T.audio); hum.to(quiet() ? 0 : VEIL.hum, 1.6); } T.to = 1; if (T.veil < 1) await reached();
    try {
      stage.put(null); await paint(); const t0 = performance.now(), leg = await make(place); if (T.gone) { leg.dispose(); return; }
      stage.put(leg); T.chapters.push([leg.id, Math.round(performance.now() - t0)]); leg.mute(T.muted); bridge.set({ chapter: leg.id }); T.hold = VEIL.hold; T.keep = shade === 'white' && line ? VEIL.hold + 2.4 : 0; T.next = null; T.going = false; leg.start(); ahead(leg.id); hum?.end(2.4); hum = null; await paint(); T.to = 0;
    } catch (e) { T.going = false; bridge.set({ phase: 'failed', veiled: false }); T.veil = T.to = 0; bridge.style('veil', 'opacity', '0'); drift.drop(); hum?.end(0.2); hum = null; throw e; }
  }

  function tick(dt) {
    T.time += dt; const from = T.veil;
    if (T.to > T.veil) T.veil = Math.min(1, T.veil + dt / VEIL.fall); else if (T.to < T.veil && (T.hold -= dt) < 0) T.veil = Math.max(0, T.veil - dt / VEIL.lift);
    if (from !== T.veil) { const v = smooth(0, 1, T.veil); bridge.style('veil', 'opacity', (v * cover).toFixed(3)); drift.fade(v); if (T.veil === 1 && T.wait) { T.wait(); T.wait = null; } if (T.veil === 0) { drift.drop(); bridge.set({ veiled: false }); } }
    if (T.keep > 0 && (T.keep -= dt) <= 0) bridge.set({ line: T.next });
    stage.leg?.tick(dt); camp(dt);
  }

  // The night in lights, once; then the camp is open. See ledger.js.
  const show = (more = {}) => bridge.set({ book: brief(T.book), stock: stock(T.book), ...more });
  // The ones from other nights come on with the dusk, tonight's when it is counted.
  const camp = (dt) => { const l = T.street?.lanterns; if (!l || stage.leg?.id !== 'ebb') return; const p = stage.leg.debug.S.phase; if (p === 'rest' && !T.held) { T.held = true; l.hold(T.book.lights); } else if (p === 'ride' || p === 'foot') T.held = false; l.update(dt); };
  function reckon() { const day = stage.leg.text(), X = T.cross, guards = ['earth', 'stone'].filter((k) => X?.[k] || day[k]).length; let paid; const r = keep.change((b) => (paid = settle(b, { camp: day.camp, san: T.camp.san, road: !!T.road, lines: !!X, guards })).book); T.book = r.book; if (!r.locked) T.street?.lanterns?.earn(paid.sum); show({ pay: { rows: paid.rows, sum: paid.sum, kept: !r.locked } }); }

  // The whole night on one sheet.
  function ending() {
    const c = T.camp, X = T.cross, day = stage.leg.text(), guard = (k) => (X?.[k] ? '夜裡' : day[k] ? '白天' : '');
    return { title: c.title, lines: c.lines, tally: `帶回 ${c.n} 件，留給海 ${c.sea} 件。SAN ${c.san}。`, road: T.road?.rows ?? null, cross: X?.rows ?? null, guards: [['土地公', guard('earth') ? `${guard('earth')}上過香` : '沒有停下來'], ['石敢當', guard('stone') ? `${guard('stone')}扶正了` : '還歪著']] };
  }

  const blur = () => document.activeElement?.blur();
  bridge.on({
    buy(id) { if (stage.leg?.id !== 'ebb' || bridge.get().phase !== 'done') return; const had = T.book.lights; T.book = keep.change((b) => buy(b, id)).book; T.street?.restock(); if (T.book.lights < had) T.street?.lanterns?.spend(had - T.book.lights, T.book.lights); show(); }, forget() { T.book = keep.clear(); T.street?.restock(); T.street?.lanterns?.clear(); show({ pay: null }); },
    start(place = first) { blur(); context(); const [id, at] = PLACES[place], now = PLACES[first]; if (T.fresh && id === now[0] && at === now[1]) { T.fresh = false; stage.leg.start(); ahead(id); } else { T.fresh = false; go(place); } },
    again(place = 'north') { blur(); T.run++; go(place, { shade: place === 'camp' ? 'white' : 'black' }); },
    act: () => stage.leg?.act(), pause() { blur(); if (!T.going) stage.leg?.pause(); }, swap: () => stage.leg?.swap?.(), mute() { T.muted = !T.muted; stage.leg?.mute(T.muted); hum?.to(quiet() ? 0 : VEIL.hum, 0.2); bridge.set({ muted: T.muted }); },
  });
  document.addEventListener('visibilitychange', () => { hum?.to(quiet() ? 0 : VEIL.hum, 0.2); if (document.hidden && stage.leg?.live && !T.going) stage.leg.pause(); }, { signal: off.signal });

  T.going = true; const leg = await make(first); stage.put(leg); T.going = false; T.fresh = true; show(); bridge.set({ chapter: leg.id, phase: 'ready', debug: DEBUG.on });

  // Test hooks, as on every leg.
  window.render_game_to_text = () => JSON.stringify({ trip: VERSION, chapter: stage.leg?.id ?? '', going: T.going, veil: +T.veil.toFixed(2), drift: drift.on, ...stage.leg?.text(), shown: bridge.get().phase, zh: bridge.get().line?.[0] ?? '', en: bridge.get().line?.[1] ?? '', act: bridge.get().act, book: T.book, pay: bridge.get().pay?.sum ?? null, tape: bridge.read('stamp'), seaText: bridge.read('sea'), backend: stage.backend, tier: TIER.name, chapters: T.chapters, draws: stage.draws, tris: stage.tris, geometries: stage.renderer.info.memory.geometries, textures: stage.renderer.info.memory.textures, ms: +stage.ms.toFixed(1) });
  window.advanceTime = (ms, render = true) => { for (let i = Math.max(1, Math.round(ms / (1000 / 60))); i--;) tick(1 / 60); if (render) stage.draw(); };
  if (DEBUG.on || DEBUG.still) window.trip = { T, stage, bridge, go, get leg() { return stage.leg?.debug; } };
  if (!DEBUG.still) stage.run(tick); if (AUTO || q.has('end')) bridge.send('start');
  return { dispose() { T.gone = true; off.abort(); drift.drop(); hum?.end(0.1); stage.dispose(); T.audio?.close(); delete window.render_game_to_text; delete window.advanceTime; } };
}
