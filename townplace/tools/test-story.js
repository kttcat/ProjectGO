// Six stories at roll call, headless: the text, what opens them, the small
// things to do and the save. Imported by tools/test.js so CI runs it.
// Run alone: node tools/test-story.js
import { readFileSync } from 'node:fs';
import { CREW } from '../src/81-ship-log.js';
import { CHUM, EPISODES } from '../src/92-ship-radio.js';
import { STORY } from '../src/72-crew-net.js';
import { Dial, EDGES, KNOCKS, Knock, LATE, TALES, Tales, VOICES, WATCH, Watch, beatsOf, fill, habitOf, lateMeal, parseTales, replyOf, taleOf } from '../src/97-ship-story.js';

export function testStory() {
  let bad = 0; const check = (name, ok, got = '') => { if (!ok) { bad++; console.log(`FAIL: story ${name} ${got}`); } };
  const src = (f) => readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8'), ids = [...CREW.map((c) => c.id), CHUM.id];

  // --- six people, six whole stories, nobody new ---
  check('one story each, the crew\'s own six', TALES.length === 6 && ids.every((id) => TALES.filter((t) => t.id === id).length === 1), TALES.map((t) => t.id).join());
  check('titles are their own', new Set(TALES.map((t) => t.title)).size === 6);
  const moods = [...src('95-ship-portrait.js').match(/const MOOD = \{([\s\S]*?)\n\};/)[1].matchAll(/(\w+): \{ head/g)].map((m) => m[1]), acts = src('98-ship-tale.js').match(/const ACTS = \{(.*?)\}/)[1].split(',').map((s) => s.split(':')[0].trim());
  for (const t of TALES) {
    const all = beatsOf(t), words = all.map((b) => (b.text ?? b.ask ?? '') + (b.picks ?? []).map((p) => p.label).join('')).join(''), n = words.replace(/[^\u4e00-\u9fff]/g, '').length, own = all.filter((b) => b.who === t.id).length;
    check('is told at night and ends in the morning', t.parts.at(-1).hour === 'night' && t.coda.length >= 2, t.id); check('is long enough to be a story', n >= 320 && n <= 900 && own >= 8, `${t.id} ${n} ${own}`);
    check('says how it opens and what it leaves', t.how.length > 6 && t.left.length > 6, t.id); check('the answer at roll call changes', t.after !== replyOf(t.id) && t.after.length <= 24, t.id);
    check('gives you one thing to do', all.filter((b) => b.act).length === 1, t.id); check('asks you something at least twice', all.filter((b) => b.ask).length >= 2, t.id);
    for (const b of all) {
      check('every beat is one thing', [b.text, b.ask, b.act].filter((v) => v !== undefined).length === 1, JSON.stringify(b)); check('speaker is on the crew', b.who === undefined || ids.includes(b.who), b.who); check('fits the box', (b.text ?? b.ask ?? '').length <= 64, `${t.id} ${b.text}`);
      check('mood can be photographed', !b.mood || b.mood.split(' ').every((m, i) => (i ? ['oil', 'six', 'sewn'] : ['', ...moods]).includes(m)), b.mood); if (b.act) check('the page knows how to do it', acts.includes(b.act), b.act); if (b.ask) check('every answer leads on', b.picks.length > 0 && b.picks.every((p) => p.label.length <= 16 && p.then.length > 0 && p.then.every((x) => x.text)), b.ask);
    }
  }
  check('six different things to do', new Set(TALES.flatMap(beatsOf).filter((b) => b.act).map((b) => b.act)).size === 6 && acts.length === 6);
  check('the net mender\'s text is read from his own file', beatsOf(taleOf('net')).some((b) => b.text === STORY.parts[0].beats[0].text));
  check('the stories meet: the match is in two of them', ['helm', 'chum'].every((id) => beatsOf(taleOf(id)).some((b) => b.text?.includes('火柴'))));
  check('BIG CHUM is a grown woman, on the radio, off the register', beatsOf(taleOf('chum')).some((b) => b.text?.includes('二十三')) && CHUM.where.includes('她') && !CREW.some((c) => c.id === 'chum'));
  check('nobody still calls her he', !EPISODES.flatMap((e) => e.lines).some(([, t]) => /別跟他聊|他臉紅|看他的鞋|因為他一個人/.test(t)));

  // --- what opens them ---
  const five = CREW.map((c) => c.id), now = (o = {}) => ({ night: 2, dish: false, fish: false, helm: false, asked: false, counted: 5, lit: five, odd: null, ok: false, ...o });
  check('the first night waits for all five', new Tales().next(now({ night: 1, lit: five.slice(0, 4), dish: true })) === null && new Tales().next(now({ night: 1, dish: true })) === 'stove');
  for (const [id, o] of [['stove', { dish: true }], ['helm', { helm: true }], ['lamp', { asked: true }], ['mute', { fish: true }], ['net', {}]]) { check('what you did decides who speaks', new Tales().next(now(o)) === id, id); check('only once the lamp has found them', new Tales().next(now({ ...o, lit: five.filter((x) => x !== id) })) !== id, id); check('never whoever is double or away', new Tales().next(now({ ...o, odd: id })) !== id, id); }
  { const t = new Tales(), o = { helm: true, fish: true }; check('the net mender lets others go first', t.next(now({ counted: 3, lit: ['net', 'lamp', 'stove'] })) === null && t.next(now({ counted: 4, lit: ['net', 'lamp', 'stove', 'helm'] })) === 'net' && t.next(now({ counted: 4, lit: ['net', 'lamp', 'stove'] })) === 'net'); // four heads, whoever they are: his silence gives no double away
    check('whoever is waiting to talk is not passed over', t.next(now({ ...o, lit: ['mute'] })) === 'mute' && t.next(now(o), 'mute') === 'mute' && t.next(now(o)) === 'helm'); t.tell('mute', 2); check('but not twice', t.next(now(o), 'mute') === null); }
  { const helm = CREW.find((c) => c.id === 'helm'); check('once the pipe is lit nobody says it never was', habitOf(helm, {}) === helm.habit && habitOf(helm, { chum: 1 }) !== helm.habit && CREW.every((c) => c.id === 'helm' || habitOf(c, { chum: 1 }) === c.habit)); }
  { const t = new Tales(); t.tell('stove', 2); check('one a night', t.next(now({ fish: true })) === null && !t.calls(now({ ok: true }))); check('not finished until morning', !t.done('stove') && t.reply('stove') === replyOf('stove')); check('morning finishes it', t.dawn(2).join() === 'stove' && t.done('stove') && t.due.length === 0 && t.next(now({ night: 3, fish: true })) === 'mute');
    check('the new answer', t.reply('stove') === taleOf('stove').after); check('whoever came out of the water only knows the old one', t.reply('stove', true) === replyOf('stove')); check('others answer as before', t.reply('helm') === replyOf('helm')); }
  { const t = new Tales(); check('channel six waits for the helmsman', !t.calls(now({ ok: true }))); t.tell('helm', 2); t.dawn(2); check('and for a right register', !t.calls(now({ night: 3 })) && t.calls(now({ night: 3, ok: true }))); t.tell('chum', 3); check('she calls once', !t.calls(now({ night: 4, ok: true }))); }
  { const t = new Tales(); let n = 0; while (t.count < 6 && n < 20) { n++; const o = now({ night: n, dish: true, fish: true, helm: true, asked: true }), id = t.next(o); if (id) t.tell(id, n); else if (t.calls({ ...o, ok: true })) t.tell('chum', n); t.dawn(n); } check('all six in six nights, if you do a bit of everything', t.count === 6 && n === 6, n); }
  { const t = new Tales(); for (let n = 1; n < 9; n++) { const id = t.next(now({ night: n, dish: true, fish: true })); if (id) t.tell(id, n); t.dawn(n); } check('somebody who never steers or asks still gets three', Object.keys(t.told).sort().join() === 'mute,net,stove', Object.keys(t.told).join()); }

  // --- small things to do: none of them can be lost ---
  const cards = new Set(); for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) for (let c = 0; c < 3; c++) cards.add(lateMeal([a, b, c]).line); check('twenty-seven cards, all right', cards.size === 27 && LATE.length === 3 && ![...cards].some((l) => l.includes('undefined')));
  check('she reads your card out', fill('「{card}」', [1, 2, 0]).includes('一把冬菜') && beatsOf(taleOf('stove')).some((b) => b.text?.includes('{card}')));
  { const w = new Watch(); let said = w.add(2, true) ? 1 : 0; const k = w.k; w.add(5, false); check('letting go only stops the clock', w.k === k && !w.done); for (let i = 0; i < 200; i++) if (w.add(0.1, true)) said++; check('the watch ends, and says all it has to', w.done && said === WATCH.lines.length, said); const q = new Watch(); let n = 0; while (!q.done && n < 50) { q.tap(); n++; } check('it can be done by tapping', q.done && n <= 8, n); }
  for (const e of EDGES) check('the right name is among the names', e.options.includes(e.who) && (e.who === 'me' || (five.includes(e.who) && e.clue.length > 5)), e.who);
  { const k = new Knock(); k.tap(); check('no verdict while you knock', k.rest(0.5) === null); check('a wrong number is only asked again', k.rest(0.5) === 'again' && k.round === 0); for (const [n] of KNOCKS) { for (let i = 0; i < n; i++) k.tap(); check('the right number goes on', k.rest(1) === 'right'); } check('three rounds', k.done && k.rest(9) === null && k.tap() === 0); }
  { const d = new Dial(); check('silence at first', d.update(1) === null); for (let v = 0; v <= 100; v++) { d.turn(v); d.update(0.05); } check('racing past finds nobody', d.found.length === 0, d.found.join()); for (let v = 0; v <= 100; v += 1) { d.turn(v); d.update(0.4); } check('turning slowly finds all five', d.done && five.every((id) => d.found.includes(id))); check('voices stand apart', VOICES.every(([, v], i) => !i || v - VOICES[i - 1][1] > 8)); }

  // --- no price, no reward in numbers ---
  const code = ['78-crew-dress.js', '97-ship-story.js', '98-ship-tale.js'].map(src).join('\n'); check('no stats, shop or payment', !/\b(atk|attack|crit|price|purchase|checkout|stripe|gem|pity|gacha)\b/i.test(code)); check('a story never touches the spirits or the oil', !/\.feel\(|\.san\b|\.asks\b/.test(code));

  // --- saves from anywhere ---
  const t = new Tales(); t.tell('stove', 1); t.dawn(1); t.card = [2, 0, 1]; t.tell('mute', 2); const back = parseTales(JSON.stringify(t.save())); check('a save survives a round trip', back.told.stove === 1 && back.due.join() === 'mute' && back.card.join() === '2,0,1', JSON.stringify(back));
  for (const junk of [null, '', '{', '[]', '7', '{"v":9,"told":{}}', '{"v":1}']) check('junk starts clean', parseTales(junk) === null, String(junk));
  const odd = parseTales({ v: 1, told: { stove: 'x', ghost: 3, lamp: 4, helm: -1 }, due: ['lamp', 'nobody', 'net', 'net'], card: [9, 0, 0] }); check('what makes no sense is left out', JSON.stringify(odd) === '{"told":{"lamp":4},"due":["net"],"card":null}', JSON.stringify(odd));

  const doc = readFileSync(new URL('../../docs/crew-stories.md', import.meta.url), 'utf8'); check('the spec has every story as it is', TALES.every((x) => doc.includes(x.title) && doc.includes(x.after) && doc.includes(x.left)));
  return bad;
}
if (process.argv[1]?.endsWith('test-story.js')) { const n = testStory(); console.log(n ? `${n} failed` : 'story ok'); process.exit(n ? 1 : 0); }
