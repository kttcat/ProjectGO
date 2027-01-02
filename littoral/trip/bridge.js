// The one door between the simulation and the shell. The simulation (plain
// three.js) never imports React; the shell never reads the simulation. Two
// kinds of traffic go through here:
//
//   state   what changes now and then: phase, chapter, subtitles, what the hand
//           can do. React reads it, and draws again only when it is different.
//   slots   what changes every frame: the clock, the speed, the water. Written
//           straight into the one text node or style it belongs to; React puts
//           the element there and never looks at it again.
//
// The other way there are only commands, by name.
export function makeBridge(first) {
  let state = first; const heard = new Set(), slots = new Map(), last = new Map(), acts = {}, refs = {};
  const put = (id, k, v) => { const key = `${id}|${k}`; if (last.get(key) === v) return; last.set(key, v); const e = slots.get(id); if (e) k === 'text' ? (e.textContent = v) : (e.style[k] = v); };
  return {
    get: () => state,
    set(part) { if (Object.keys(part).every((k) => same(state[k], part[k]))) return; state = { ...state, ...part }; for (const f of heard) f(); },
    hear(f) { heard.add(f); return () => heard.delete(f); },
    // For React: <p ref={bridge.slot('stamp')}>. What was written before the element came is written again.
    slot: (id) => refs[id] ??= (e) => { if (!e) { slots.delete(id); return; } slots.set(id, e); for (const [key, v] of last) { const [q, k] = key.split('|'); if (q === id) k === 'text' ? (e.textContent = v) : (e.style[k] = v); } },
    text: (id, v) => put(id, 'text', v), style: put,
    read: (id, k = 'text') => last.get(`${id}|${k}`) ?? '',
    on(map) { Object.assign(acts, map); },
    send: (name, ...args) => acts[name]?.(...args),
  };
}
const same = (a, b) => a === b || (Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((v, i) => v === b[i]));
