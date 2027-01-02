// The net mender's card, story and ring, headless. Imported by
// tools/test.js so CI runs it. Run alone: node tools/test-crew.js
import { readFileSync } from 'node:fs';
import { CARD, CHAT, FOLK, HAUL, NET, Ring, STORY, TAKE, VOICE, YOU, fresh, parseCrew } from '../src/72-crew-net.js';
import { FACES, PARAMS, SIX } from '../src/73-crew-portrait.js';
import { ABOARD, CREW } from '../src/81-ship-log.js';

export function testCrew() {
  let bad = 0;
  const check = (name, ok, got = '') => { if (!ok) { bad++; console.log(`FAIL: crew ${name} ${got}`); } };
  const src = (f) => readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8');

  // He is one of the six already on the register. Nobody is added.
  check('six people, the ship\'s own names', FOLK.length === ABOARD && CREW.every((c, i) => FOLK[i].name === c.name) && FOLK[NET].id === 'net' && FOLK[YOU].id === 'me');
  check('tied to every other person', CARD.ties.length === ABOARD - 1 && !CARD.ties.some(([i]) => i === NET));
  check('one cloth each in the patched coat', SIX.length === ABOARD && FOLK.every((f) => SIX.some((s) => s.from === f.id && s.color === f.color)));

  // Nothing for sale: one outcome, certain, free, and no numbers on him.
  check('the haul is one certain free outcome', HAUL.cost === 0 && HAUL.table.length === 1 && HAUL.table[0].rate === 1);
  const all = ['72-crew-net.js', '75-crew-ui.js', '76-crew.js'].map(src).join('\n');
  check('no stats, shop or payment', !/\b(atk|attack|crit|damage|price|purchase|checkout|stripe|gem|pity)\b/i.test(all));

  // Every line can be acted, and every line fits its time.
  check('voice ids are unique', new Set(VOICE.map((v) => v.id)).size === VOICE.length && VOICE.length >= 20);
  for (const v of VOICE) { check('voice face exists', !!FACES[v.face], v.id); check('voice has a direction', v.how.length > 4 && v.when.length > 1, v.id); const n = v.text.replace(/[^\u4e00-\u9fff]/g, '').length; check('voice fits at six characters a second', n / 6 <= v.sec, `${v.id} ${n}`); }
  check('small talk points at real lines', CHAT.every((n) => VOICE[n - 1]));
  for (const f in FACES) for (const k in FACES[f]) check('face uses a known parameter', !!PARAMS[k], `${f}.${k}`);

  const doc = readFileSync(new URL('../../docs/crew-net.md', import.meta.url), 'utf8'); check('the spec lists every line as written', VOICE.every((v) => doc.includes(`| \`${v.id}\` | ${v.when} | ${v.text} |`)));

  // The story: every beat can be shown, and choices always lead on.
  const walk = (b) => { check('beat speaker', b.who === undefined || b.who === null || !!FOLK[b.who]); check('beat face', !b.face || !!FACES[b.face], b.face); if (b.ask) { check('a choice has answers', b.picks.length > 0 && b.picks.every((p) => p.label && p.then.length)); b.picks.forEach((p) => p.then.forEach(walk)); } else check('beat has words', b.text?.length > 1); };
  for (const p of STORY.parts) { check('part hour', ['day', 'dusk', 'night', 'dawn'].includes(p.hour)); (p.beats ?? []).forEach(walk); }
  const counted = STORY.parts.flatMap((p) => p.beats ?? []).filter((b) => b.count).map((b) => b.count); check('the count goes one to six', counted.join() === '1,2,3,4,5,6', counted.join());

  // The ring. He starts with five; one ring of six is the only end.
  const r = new Ring(); check('starts with five in one hand', r.held(NET) === 5 && r.to[NET] === null && !r.done);
  check('cannot hold your own', !r.give(1, 1).ok && r.moves === 0); check('same hand is no move', !r.give(1, NET).ok && r.moves === 0);
  r.give(NET, 1); check('two alone are a small ring, not the end', r.small?.length === 2 && !r.done && r.hint().includes('其他人在外面'));
  r.give(1, 0); r.give(0, 5); r.give(5, 4); r.give(4, 3); check('six in one ring ends it', r.done && r.round(NET).length === 6);
  const s = new Ring(); s.give(0, 1); check('a full hand passes the old line back', s.give(3, 1).back === 0 && s.to[0] === NET && s.held(1) === 1); s.give(NET, 4); check('his own line comes home to nobody', s.give(0, 4).back === NET && s.to[NET] === null);
  const two = new Ring([1, 2, 0, 4, 5, 3]); check('two rings of three do not count', !two.done && two.small.length === 3);
  // From any reachable mess the ring can still be closed: take random moves, then follow one order round.
  let seed = 7; const rnd = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor(seed / 2147483648 * n); };
  for (let t = 0; t < 400; t++) { const m = new Ring(); for (let i = 0; i < 12; i++) m.give(rnd(6), rnd(6)); for (let i = 0; i < 6; i++) { const h = m.held(i); check('nobody but him holds more than one', i === NET || h <= 1, `${i} ${h}`); } for (let pass = 0; pass < 4 && !m.done; pass++) for (let i = 0; i < 6; i++) m.give(i, (i + 1) % 6); check('never stuck', m.done, m.to.join()); }
  check('everyone has words for taking a line', TAKE.length === ABOARD && TAKE.every((x) => x.length > 3));

  // Saves from anywhere.
  check('a save survives a round trip', JSON.stringify(parseCrew(JSON.stringify({ v: 1, met: true, story: true, skin: 'six' }))) === '{"v":1,"met":true,"story":true,"skin":"six"}');
  for (const junk of [null, '', '{', '[]', '{"v":9}', '{"v":1,"skin":"gold"}', 7]) check('junk starts clean', JSON.stringify(parseCrew(junk)) === JSON.stringify(fresh()), String(junk));
  return bad;
}
if (process.argv[1]?.endsWith('test-crew.js')) { const n = testCrew(); console.log(n ? `${n} failed` : 'crew ok'); process.exit(n ? 1 : 0); }
