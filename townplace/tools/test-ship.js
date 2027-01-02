// Ocean line rules, headless. Imported by tools/test.js so CI runs it.
// Run alone: node tools/test-ship.js
import { mulberry32 } from '../src/00-util.js';
import { ABOARD, CREW, NIGHT, POSTS, SPOT, deal, faced, lit, slide, FACTS, FISH, Hull, Line, PLACES, SELF, SHORE, TUNE, Voyage, crewHelm, keepOff, landNear, mealTalk, parseVoyage, planNight, shoreLine, tasteOf, windPush } from '../src/81-ship-log.js';
import { readFileSync } from 'node:fs';
import { Errands, ME, PAIRS, RINGS, TAGS, pairOf, parseErrands } from '../src/88-ship-errand.js';
import { CREW_NOTES, HEARD, LIMIT, REPO, WRITE_URL, fault, parseBottles, pickBottle } from '../src/89-ship-bottle.js';
import { RECIPES, TASTE_WORD, TOTAL, cardOf } from '../src/91-ship-recipes.js';
import { CALLS, CHUM, EPISODES, inReach, nextUp, parseHeard } from '../src/92-ship-radio.js';
import { CSS, TONES, dishArt } from '../src/93-ship-skin.js';
import { DISHES, dishKey } from '../src/81-ship-log.js';
import { FORM_LABEL, LABEL, readForm, review, snapshot } from '../../tools/pull_bottles.mjs';

export function testShip() {
  let bad = 0;
  const check = (name, ok, got = '') => { if (!ok) { bad++; console.log(`FAIL: ship ${name} ${got}`); } };
  const at = (night, register = ABOARD, seed = 5) => { const v = new Voyage(mulberry32(seed)); v.night = night; v.sign(register); v.startNight(); return v; };

  // The idea of the whole thing: you never see yourself.
  check('plain night shows one short', at(1).seen === ABOARD - 1 && at(1).truth === 'even');
  check('a guest makes the number match', at(2).seen === ABOARD && at(2).truth === 'more');
  check('somebody ashore shows two short', at(3).seen === ABOARD - 2 && at(3).truth === 'less');

  // Every night has exactly one right log, and it pays; all others cost or go on.
  const answers = [['even'], ['less'], ['more', SELF], ['more', 'guest'], ...CREW.map((_, i) => ['more', i])];
  for (const [night, reg] of [[1, 6], [1, 5], [1, 7], [2, 6], [3, 6]]) {
    let good = 0;
    for (const a of answers) {
      if (a[1] === 'guest' && night !== 2) continue;
      const v = at(night, reg), was = v.san, r = v.judge(...a);
      if (r.ok) { good++; check('right log pays', v.san > was); } else check('wrong log never pays', v.san <= was);
      check('log has words', r.text.length > 3);
      if (r.end) check('paper is put right', v.register === ABOARD);
    }
    check(`one right log on night ${night}, register ${reg}`, good === 1, good);
  }
  { const v = at(2); const a = v.judge('more', SELF), b = v.judge('more', (v.plan.who + 1) % 5); check('two wrong fingers end the night', !a.end && b.end && !b.ok); }

  // Questions: the crew always tell the truth, a guest gives itself away on all but one.
  for (let seed = 1; seed <= 60; seed++) {
    const v = at(2, 6, seed);
    if (seed % 3) v.caught(FISH[seed % 5]);
    if (seed % 2) v.basket(seed % 4);
    if (seed % 3 && seed % 4) v.serve(0.9);
    if (seed % 2) { v.errand.ring = seed % RINGS.length; while (v.errand.hop) { v.errand.offer(v.errand.hop.from); v.deliver(v.errand.hop.to, seed % 2); } }
    let lies = 0;
    for (const key of Object.keys(FACTS)) { v.asks = 9; const real = v.ask(v.plan.who, key), fake = v.ask(v.plan.who, key, true); check('crew tell the truth', real.includes(v.fact(key, v.plan.who))); if (real !== fake) lies++; }
    check('guest fails all but one', lies === Object.keys(FACTS).length - 1, `seed ${seed}: ${lies}`);
  }
  { const v = at(2); for (let i = 0; i < TUNE.asks; i++) check('oil lasts', v.ask(0, 'dish') !== null); check('then it is out', v.ask(0, 'dish') === null); }

  // All dishes have a name; every place has four distinct addresses.
  for (const p of PLACES) check('four addresses', p.spots.length === 4 && new Set(p.spots.map((s) => s.name)).size === 4);
  { const v = new Voyage(mulberry32(1)); check('no fish, no dish', v.dishName === null); v.caught(FISH[0]); check('plain dish', v.dishName === '清煮石斑'); v.basket(2); check('seasoned dish', v.dishName === '薑絲石斑'); v.basket(1); check('one basket a day', v.day.spot === 2); }
  check('stove window', tasteOf(0.3).id === 'raw' && tasteOf(0.9).q === 1 && tasteOf(1.4).q === 0);
  { const width = (1.02 - 0.8) / TUNE.cook; check('just right lasts about two seconds', width > 1.5 && width < 3, width.toFixed(2)); }

  // SAN: careful play climbs, careless play sinks, neither ends the game.
  const run = (careful) => { const r = mulberry32(3), v = new Voyage(r); v.sign(6); const low = [];
    for (let n = 0; n < 12; n++) { if (careful) { CREW.forEach((_, i) => v.talk(i)); v.caught(FISH[0]); v.serve(0.9); } v.startNight(); const t = v.truth; v.judge(careful ? t : 'even', careful && t === 'more' ? 'guest' : null); low.push(v.san); v.dawn(); } return { v, low }; };
  const a = run(true), b = run(false);
  check('careful play holds', a.v.san > 85, a.v.san); check('careless play sinks', b.v.san < 40, b.v.san); check('floor holds', Math.min(...b.low) >= TUNE.san.floor);
  check('later nights mix all three', new Set([...Array(40)].map((_, i) => planNight(4 + i, mulberry32(i)).kind)).size === 3);

  // Save: round trip, and rubbish is refused.
  { const s = a.v.save(), back = parseVoyage(JSON.stringify(s)); check('save round trip', back && back.night === s.night && back.log.length === s.log.length);
    for (const junk of ['', '{', 'null', '{"v":1}', JSON.stringify({ ...s, san: 900 }), JSON.stringify({ ...s, night: -1 }), JSON.stringify({ ...s, log: 3 })]) check('junk save refused', parseVoyage(junk) === null, junk.slice(0, 20));
    check('bad log rows dropped', parseVoyage(JSON.stringify({ ...s, log: [{ night: 1, place: 5, note: 'x', dish: null }] })).log.length === 0); }

  // Fishing: one button is enough, leaning is quicker, and nothing you do loses the fish.
  const fish = (seed, play, limit = 90) => { const l = new Line(mulberry32(seed)), seen = new Set(); l.cast(); for (let t = 0; t < limit; t += 1 / 30) { const e = l.update(1 / 30, ...play(l)); if (e) seen.add(e); if (l.state === 'bite') l.strike(); if (e === 'landed') return { t, seen }; } return { t: Infinity, seen }; };
  const all = (play, limit) => [...Array(60)].map((_, i) => fish(i + 1, play, limit)), slow = (set) => Math.max(...set.map((g) => g.t));
  const good = all((l) => [-l.pull, l.state === 'tired']), one = all(() => [0, true]), wrong = all((l) => [l.pull, false]), idle = all(() => [0, false]), mean = (set) => set.reduce((s, g) => s + g.t, 0) / set.length;
  check('leaning lands it in 4 to 9 s', good.every((g) => g.t > 4 && g.t < 9), slow(good).toFixed(1));
  check('one button alone lands it within 14 s', slow(one) < 14, slow(one).toFixed(1));
  check('leaning is worth it', mean(good) < mean(one) - 1, `${mean(good).toFixed(1)} ${mean(one).toFixed(1)}`);
  check('leaning the wrong way slips, and that is all', wrong.every((g) => g.seen.has('slipped') && [...g.seen].every((e) => ['bite', 'slipped', 'tired', 'again'].includes(e))));
  check('idle hands land nothing and lose nothing', idle.every((g) => g.t === Infinity && !g.seen.has('missed')));
  { const late = new Line(mulberry32(7)), took = []; for (let n = 0; n < 3; n++) { late.cast(); let t = 0; while (late.state === 'wait') late.update(1 / 30, 0, false); while (late.state === 'bite') { late.update(1 / 30, 0, false); t += 1 / 30; } took.push(t); }
    check('every miss gives you longer', took[0] > 4 && took[1] > took[0] + 1 && took[2] > took[1] + 1, took.map((t) => t.toFixed(1)).join()); }

  // The shore: real outlines cut up and put together again (tools/ship-coast).
  for (const { id, name } of PLACES) {
    const line = shoreLine(id), side = (p, q, r) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])); let cross = 0;
    for (let i = 0; i < line.length - 1; i++) for (let j = i + 2; j < line.length - 1; j++) { const [p, q, r, s] = [line[i], line[i + 1], line[j], line[j + 1]]; if (side(p, q, r) !== side(p, q, s) && side(r, s, p) !== side(r, s, q)) cross++; }
    check(`the shore of ${name} never crosses itself`, line.length > 40 && cross === 0, cross);
    check(`${name} stays inside the land the helm keeps off`, line.every(([x, z]) => Math.abs(x) <= SHORE.half && z <= 4 && z >= -SHORE.deep), JSON.stringify(line.find(([x, z]) => Math.abs(x) > SHORE.half || z > 4 || z < -SHORE.deep)));
  }
  { const old = parseVoyage(JSON.stringify({ v: 1, night: 3, san: 70, register: 6, log: [{ night: 1, place: '石澳', note: 'x', dish: null, ok: true }, { night: 2, place: '馬灣', note: 'x', dish: null, ok: true }] }));
    check('an old log reads with the new names', old?.log.map((l) => l.place).join() === PLACES.map((p) => p.name).join(), old?.log.map((l) => l.place).join()); }

  // Sailing: any wind, the crew get there alone.
  for (let w = 0; w < 6.28; w += 0.5) {
    const h = new Hull(); let t = 0; const x = 90, z = Math.sqrt(TUNE.leg_m ** 2 - 90 ** 2);
    while (Math.hypot(x - h.x, z - h.z) > 18 && t < 200) { h.update(1 / 30, w, crewHelm(h, x, z), 1); t += 1 / 30; }
    check('a leg takes 35 to 110 s', t > 35 && t < 110, `${w.toFixed(1)}: ${t.toFixed(0)}`);
    check('no wind stops her', windPush(w, 0) >= 0.37);
  }
  { const h = new Hull(); h.v = 8; for (let i = 0; i < 60; i++) h.update(1 / 30, 1.5, 1, 1); check('right rudder turns to starboard (-x)', h.x < 0 && h.h < 0); }
  console.log(bad ? `ship: ${bad} failed` : 'ship: rules OK');
  // Never ashore: aim straight at the village from every side, for five minutes.
  {
    const goal = { x: 12, z: 400 }; let close = Infinity, turns = 0;
    for (let k = 0; k < 24; k++) for (const aim of [0, -60, 70]) {
      const h = new Hull(), a = k / 24 * Math.PI * 2; h.x = goal.x - 120 + Math.sin(a) * 260; h.z = goal.z + Math.cos(a) * 260; h.h = a + Math.PI; h.v = 11;
      for (let t = 0; t < 300; t += 0.05) { const r = keepOff(h, goal, crewHelm(h, goal.x - 130, goal.z + aim)); if (r.turned) turns++; h.update(0.05, 0.9, r.helm, 1); close = Math.min(close, landNear(h, goal).d); }
    }
    check('the ship never reaches the shore', close > 30 && turns > 0, close.toFixed(1));
    const h = new Hull(); h.v = 5; let t = 0, turned = false; for (; t < 200 && Math.hypot(h.x - goal.x, h.z - goal.z) > 34; t += 0.05) { const r = keepOff(h, goal, crewHelm(h, goal.x, goal.z)); turned ||= r.turned; h.update(0.05, 0.9, r.helm, 1); }
    check('the crew can still find the anchorage alone', t < 120 && !turned, `${t.toFixed(0)}s ${turned}`);
  }
  { const v = new Voyage(mulberry32(3)); v.caught(FISH[0]); v.basket(1); v.serve(0.9); const m = mealTalk(v); check('everybody says one thing at the table', new Set(m.map((e) => e[0])).size === CREW.length && m.every((e) => e[1].length > 3)); check('night one teaches the sixth bowl', m.some((e) => e[1].includes('六個碗'))); }
  // Nobody can be walled in: from where the night starts, walking on the
  // deck as the game walks it, every head can be lit. Same for day jobs.
  {
    const walkable = (people) => {
      const G = 0.14, key = (x, z) => `${Math.round(x / G)},${Math.round(z / G)}`, seen = new Map(), todo = [slide(-0.55, 1.95, people)];
      while (todo.length) { const [x, z] = todo.pop(), k = key(x, z); if (seen.has(k)) continue; seen.set(k, [x, z]); for (const [a, b] of [[G, 0], [-G, 0], [0, G], [0, -G], [G, G], [-G, -G], [G, -G], [-G, G]]) { const p = slide(x + a, z + b, people); if (Math.hypot(p[0] - x, p[1] - z) > G * 0.35) todo.push(p); } }
      return [...seen.values()];
    };
    const rand = mulberry32(12); let hidden = 0, twins = 99;
    for (let n = 0; n < 60; n++) {
      const plan = { kind: n % 3 === 0 ? 'plain' : 'guest', who: n % CREW.length }, d = deal(plan, rand), all = d.extra ? [...d.crew, d.extra] : d.crew, floor = walkable(all);
      for (const p of all) if (!floor.some(([x, z]) => lit(x, z, p[0], p[1]))) hidden++;
      if (d.extra) { twins = Math.min(twins, Math.hypot(d.extra[0] - d.crew[plan.who][0], d.extra[1] - d.crew[plan.who][1])); check('a double has its own place', !d.crew.includes(d.extra)); }
    }
    check('every head can be counted', hidden === 0, hidden); check('doubles never stand together', twins > 3, twins.toFixed(1)); check('enough posts for a guest', NIGHT.length > ABOARD);
    const day = walkable(POSTS); for (const k of ['fish', 'call', 'stove', 'table', 'bell']) check(`you can walk to ${k}`, day.some(([x, z]) => Math.hypot(x - SPOT[k][0], z - SPOT[k][1]) < 0.45));
    for (const half of [0.35, 0.8]) for (const d of [0.5, 1, 2, 4]) { const me = { x: 1, z: -2, yaw: 2.4, pitch: -0.05 }, p = (a) => [me.x + Math.sin(me.yaw + a) * d, me.z + Math.cos(me.yaw + a) * d]; check(`looking straight at somebody ${d} m away counts`, faced(me, ...p(0), half)); check('behind you does not', !faced(me, ...p(Math.PI), half) && !faced(me, ...p(half * 1.1), half)); }
    check('one lamp is not enough', !day.some(([x, z]) => NIGHT.every((p) => lit(x, z, p[0], p[1]))));
  }
  testErrands(check); testBottles(check); testRecipes(check); testRadio(check); testSkin(check);
  console.log(bad ? `ship, errands, bottles, recipes, radio: ${bad} failed` : 'errands, bottles, recipes and radio: rules OK');
  return bad;
}

// Errands: every ring closes, every pair gets tied, nothing can be lost.
function testErrands(check) {
  for (const [k, ring] of RINGS.entries()) {
    check(`ring ${k} has three errands`, ring.hops.length === 3 && ring.end.length > 5);
    ring.hops.forEach((h, i) => {
      check(`ring ${k}.${i} goes hand to hand`, h.from !== h.to && (i === 0 || ring.hops[i - 1].to === h.from));
      check(`ring ${k}.${i} has words`, h.ask.length > 5 && h.ask.length <= 48 && (h.to === ME || (h.kind === 'word' ? h.say.length === 2 && h.say.every((s) => s.text && s.reply) : h.reply.length > 3 && h.shape && h.color)));
      if (h.to !== ME) check(`ring ${k}.${i} is a known pair`, pairOf(h.from, h.to) >= 0);
    });
    check(`ring ${k} ends where it began, or with you`, [ring.hops[0].from, ME].includes(ring.hops[2].to));
    check(`ring ${k} reaches nobody twice`, new Set(ring.hops.map((h) => h.to)).size === 3);
  }
  check('everybody starts one ring', new Set(RINGS.map((r) => r.hops[0].from)).size === CREW.length);
  check('tags tell people apart', TAGS.length === RINGS.flatMap((r) => r.hops).filter((h) => h.to !== ME).length);

  const day = (e, pick) => { let n = 0, out = null; while (e.hop && n++ < 9) { e.offer(e.hop.from); out = e.give(e.hop.to, pick); } return out; };
  for (const pick of [0, 1]) { // either way of saying it gets there
    const e = new Errands(); let full = 0; const tied = [];
    for (let d = 0; d < 12; d++) { const r = day(e, pick); if (r.full) full++; check('a day closes a ring', !!r.end && e.rest && e.hop === null); check('one ring a day', CREW.every((_, i) => e.offer(i) === null)); tied.push(e.tied); e.newDay(); }
    check('all ten pairs after four days', tied[3] === PAIRS.length && tied[2] < PAIRS.length, tied.join()); check('told once', full === 1, full);
    check('your own flag on the fifth day', new Errands({ ring: 5, step: 0, held: false, ties: e.ties }).mine && !new Errands({ ring: 4, step: 0, held: false, ties: e.ties }).mine);
  }
  { const e = new Errands(), h = e.hop; check('wrong person, no errand', CREW.every((_, i) => i === h.from || e.offer(i) === null)); check('empty hands give nothing', e.give(h.to) === null); e.offer(h.from);
    check('wrong person, no delivery', CREW.every((_, i) => i === h.to || e.give(i) === null) && e.held); e.newDay(); check('it waits in your pocket', e.held && e.hop === h);
    const back = new Errands(parseErrands(JSON.parse(JSON.stringify(e.save())))); check('and survives a save', back.held && back.hop === h); }
  for (const bad of [null, {}, { ring: -1, step: 0, held: false, ties: PAIRS.map(() => 0) }, { ring: 0, step: 1, held: false, ties: PAIRS.map(() => 0) }, { ring: 4, step: 2, held: true, ties: PAIRS.map(() => 0) }, { ring: 0, step: 0, held: false, ties: [1] }, { ring: 0, step: 0, held: 'yes', ties: PAIRS.map(() => 0) }]) check('bad errand save refused', parseErrands(bad) === null, JSON.stringify(bad));

  // In the voyage: it pays, it is remembered at night, old saves still load.
  const v = new Voyage(mulberry32(8)), was = v.san; v.errand.offer(0); const a = v.deliver(1); check('a thing pays', v.san === was + TUNE.errand.thing && a.text.length > 3);
  const flat = new Voyage(mulberry32(8), { ...v.save(), errand: v.errand.save() }), s0 = v.san; v.deliver(2, 1); flat.deliver(2, 0); check('said so it is heard pays more, flat still pays', v.san > flat.san && flat.san > s0);
  v.startNight(); check('they know what you brought', v.ask(1, 'errand').includes('薑湯') && v.ask(2, 'errand').includes('老舵的一句話') && v.ask(4, 'errand').includes(FACTS.errand.none));
  const old = { v: 1, night: 3, san: 70, register: 6, log: [] }, up = parseVoyage(JSON.stringify(old)); check('a save from before errands still loads', up && up.night === 3 && up.errand === null && new Voyage(mulberry32(1), up).errand.hop === RINGS[0].hops[0]);
  const rough = parseVoyage(JSON.stringify({ ...old, errand: { ring: 'x' }, letters: [3, 'x', -1, 9] })); check('bad errands never cost the voyage', rough && rough.errand === null && rough.letters.join() === '3,9');
  { const t = new Voyage(mulberry32(2)); check('no treat before the ring is closed', [0, 1, 2, 3].every((i) => !t.treat(i))); day(t.errand, 1); check('one address has a treat', [0, 1, 2, 3].filter((i) => t.treat(i)).length === 1); }
}

// Bottles: only text the owner approved, unchanged since, ever gets in.
function testBottles(check) {
  const raw = readFileSync(new URL('../bottles.json', import.meta.url), 'utf8'), list = parseBottles(raw);
  check('shipped letters all pass', list.length === JSON.parse(raw).bottles.length && snapshot(list) === raw);
  check('letters go to GitHub', WRITE_URL === `https://github.com/${REPO}/issues/new?template=bottle.yml`);
  const form = readFileSync(new URL('../../.github/ISSUE_TEMPLATE/bottle.yml', import.meta.url), 'utf8');
  check('the form asks for what the script reads', form.includes('label: 留言') && form.includes('label: 署名') && form.includes(`${LIMIT.text} 字以內`) && form.includes(`${LIMIT.from} 字以內`) && !form.includes(LABEL));

  check('plain words float', fault({ text: '今天也辛苦了。風會停的。', from: '剛下班的人' }) === null && fault({ text: '加油 2027，一起走 100 步' }) === null);
  for (const [text, from] of [['', ''], ['   ', ''], ['好'.repeat(LIMIT.text + 1), ''], ['hi', '名'.repeat(LIMIT.from + 1)], ['看 https://a.b', ''], ['去 example.com 看', ''], ['me@mail.com', ''], ['找 @someone', ''], ['打 9123 4567', ''], ['打 ９１２３４５６７', ''], ['反\u202e轉', ''], ['藏\u200b字', ''], [5, '']]) check('this does not', fault({ text, from }) !== null, `${text} ${from}`);
  check('rubbish files give no letters', ['', '{', 'null', '[]', '{"v":2,"bottles":[]}', '{"v":1}'].every((t) => parseBottles(t).length === 0));
  check('bad rows are dropped, good ones stay', parseBottles({ v: 1, bottles: [{ n: 7, text: '好' }, { n: 7, text: '重號' }, { n: 'x', text: '好' }, { n: 8, text: 'http://x' }, null] }).map((b) => b.n).join() === '7');

  const body = '### 留言\n\n海很大，\n你不是一個人。\n\n### 署名\n\n_No response_\n\n### 確認\n\n- [x] 這是我自己寫的';
  const ev = (at, who = 'kttcat', name = LABEL) => ({ createdAt: at, actor: { login: who }, label: { name } });
  const issue = (o = {}) => ({ number: 12, body, lastEditedAt: null, labels: { nodes: [{ name: FORM_LABEL }, { name: LABEL }] }, timelineItems: { nodes: [ev('2027-01-03T10:00:00Z')] }, ...o });
  check('the form is read back', readForm(body).text === '海很大，\n你不是一個人。' && readForm(body).from === '');
  check('approved goes in', review(issue()).bottle?.text === '海很大， 你不是一個人。' && !('login' in review(issue()).bottle));
  check('edited before approval is fine', !!review(issue({ lastEditedAt: '2027-01-03T09:00:00Z' })).bottle);
  for (const [why, o] of [['edited after approval', { lastEditedAt: '2027-01-03T10:00:01Z' }], ['edited in the same second', { lastEditedAt: '2027-01-03T10:00:00Z' }], ['not from the form', { labels: { nodes: [{ name: LABEL }] } }], ['label taken off', { labels: { nodes: [] } }], ['label set by somebody else', { timelineItems: { nodes: [ev('2027-01-03T10:00:00Z', 'visitor')] } }], ['relabelled by somebody else', { timelineItems: { nodes: [ev('2027-01-03T10:00:00Z'), ev('2027-01-04T10:00:00Z', 'visitor')] } }], ['only the pending label', { labels: { nodes: [{ name: 'bottle' }] }, timelineItems: { nodes: [ev('2027-01-03T10:00:00Z', 'kttcat', 'bottle')] } }], ['a link inside', { body: body.replace('海很大', 'https://x.y') }], ['empty body', { body: null }]]) check(`${why} stays out`, !!review(issue(o)).no && !review(issue(o)).bottle);
  check('approved again after the edit goes in', !!review(issue({ lastEditedAt: '2027-01-03T11:00:00Z', timelineItems: { nodes: [ev('2027-01-03T10:00:00Z'), ev('2027-01-03T12:00:00Z')] } })).bottle);

  const some = [{ n: 3, text: 'a' }, { n: 5, text: 'b' }]; check('unread first, then round again', pickBottle(some, [], 1).n === 3 && pickBottle(some, [3], 1).n === 5 && [3, 5].includes(pickBottle(some, [3, 5], 4).n));
  check('an empty sea has the crew\'s own, marked as such', [1, 2, 3, 4, 5, 6].every((n) => pickBottle([], [], n).crew === true) && CREW_NOTES.every((c) => !c.n && CREW[c.who]) && HEARD.every(([i]) => CREW[i]));
}
if (process.argv[1]?.endsWith('test-ship.js')) process.exit(testShip() ? 1 : 0);

// Recipes: every dish you can serve has one card, a card is only words, and no save is lost.
function testRecipes(check) {
  const cards = RECIPES.flatMap((r) => r.cards), rand = mulberry32(4);
  check('45 cards, all different', TOTAL === 45 && cards.length === TOTAL && new Set(cards.map((c) => c.key)).size === TOTAL && new Set(cards.map((c) => c.name)).size === TOTAL);
  for (const c of cards) check(`card ${c.key} is whole`, DISHES.get(c.key) === c.name && [c.how, c.tip, c.say, c.hint, c.from].every((t) => t && !/undefined|null/.test(t)) && CREW.some((p) => p.id === c.who) && /^<svg/.test(dishArt(c.fish, c.way)) && !/undefined/.test(dishArt(c.fish, c.way)));
  for (let night = 1; night <= 2; night++) for (const f of FISH) for (const spot of [null, 0, 1, 2, 3]) { // cook all of it
    const v = new Voyage(rand); v.night = night; v.caught(f); if (spot !== null) v.basket(spot); const name = v.dishName; v.serve(0.9); const key = dishKey(f.id, v.place.id, spot);
    check(`serving ${name} writes its card`, v.day.fresh === key && cardOf(key)?.name === name && v.cards[key].taste === 'right' && v.cards[key].night === night);
  }
  { const v = new Voyage(rand), cook = (d) => { v.caught(FISH[0]); v.serve(d); return v.cards['grouper.plain']; }; const a = { ...cook(1.5) }, b = { ...cook(0.9) }, san = v.san; v.san = 50; const c = { ...cook(0.3) }, got = v.san - 50; v.night = 9; cook(0.9);
    check('the card keeps the best time and the first night', a.taste === 'burnt' && b.taste === 'right' && c.taste === 'right' && v.cards['grouper.plain'].night === 1 && san > 0); check('a second time is not new', v.day.fresh === null);
    const w = new Voyage(rand); w.san = 50; w.caught(FISH[0]); w.serve(0.3); check('a full book changes no number', w.san - 50 === got); }
  check('every taste has a word', ['right', 'soft', 'brown', 'raw', 'burnt'].every((t) => TASTE_WORD[t]) && [0.3, 0.7, 0.9, 1.1, 1.4].every((d) => TASTE_WORD[tasteOf(d).id]));
  const base = { ...new Voyage(rand).save(), log: [{ night: 1, place: '石澳', note: '齊', dish: '番茄石斑', ok: true }, { night: 2, place: '馬灣', note: '齊', dish: '沒有這道菜', ok: true }, { night: 3, place: '石澳', note: '齊', dish: '番茄石斑', ok: true }] }; delete base.cards;
  const old = parseVoyage(JSON.stringify(base)); check('a save from before the book is copied in', Object.keys(old.cards).join() === 'grouper.sheko.0' && old.cards['grouper.sheko.0'].night === 1);
  const dirty = parseVoyage(JSON.stringify({ ...base, cards: { 'squid.plain': { night: 2, taste: 'right' }, 'bream.plain': { night: -1 }, 'x.y': { night: 1 }, 'rabbit.plain': { night: 3, taste: '<b>' } } })); check('only known cards get in', Object.keys(dirty.cards).join() === 'squid.plain,rabbit.plain' && dirty.cards['rabbit.plain'].taste === null);
  for (const junk of [3, 'x', [], null]) check('junk cards fall back to the log', Object.keys(parseVoyage(JSON.stringify({ ...base, cards: junk })).cards).length === 1);
}

// Radio: one story in order, and it must not give away the count.
function testRadio(check) {
  const ids = ['chum', ...CREW.map((p) => p.id)]; check('she is nobody on deck', !CREW.some((p) => p.id === CHUM.id) && CREW.length + 1 === ABOARD);
  check('episodes open one after another', EPISODES[0].after === 0 && EPISODES.every((e, i) => i === 0 || e.after > EPISODES[i - 1].after));
  for (const e of EPISODES) { check(`${e.title} is short`, e.lines.length >= 5 && e.lines.length <= 9); for (const [who, t] of e.lines) check(`${e.title}: a known voice, one breath`, ids.includes(who) && t.length > 1 && t.length <= 48, t); }
  const early = [...EPISODES[0].lines.map((l) => l[1]), ...Object.values(CALLS)].join(''); check('night one is not spoiled', !/[五六5-6]個?人|沒算自己|少一個|多一個|自己不算/.test(early));
  check('in reach', inReach(0, 1) && !inReach(1, 1) && inReach(1, 2) && inReach(4, 1, [4])); check('next up', nextUp(1) === 0 && nextUp(1, [0]) === -1 && nextUp(4, [0, 2]) === 1);
  check('heard list survives rubbish', parseHeard('[0,0,2,99,-1,"1"]').join() === '0,2' && ['', null, '{}', '{'].every((r) => parseHeard(r).length === 0));
}

// Skin: big enough to press, ink readable on every colour, nothing for sale.
function testSkin(check) {
  const lum = (hex) => { const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
  const con = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  for (const t of [...TONES, '#fffaf5', '#ec7f95', '#e7c36a', '#e6e0ea']) check(`ink on ${t}`, con('#17182b', t) >= 4.5, con('#17182b', t).toFixed(1));
  for (const t of [...TONES, '#fffaf5']) check(`name colour on ${t}`, con('#8c2440', t) >= 4.5, con('#8c2440', t).toFixed(1));
  check('grey on paper', con('#45445a', '#fffaf5') >= 4.5 && con('#45445a', '#e6e0ea') >= 4.5);
  const small = [...CSS.matchAll(/font-size:(\d+)px/g)].map((m) => +m[1]).filter((n) => n < 14); check('no small print', small.length === 0, small.join());
  const shell = ['91-ship-recipes', '92-ship-radio', '94-ship-shell'].map((f) => readFileSync(new URL(`../src/${f}.js`, import.meta.url), 'utf8')).join('').replace(/\/\/.*$/gm, ''); check('nothing to buy, draw or rank', !/抽卡|十連|保底|鑽石|儲值|購買|稀有|SSR|攻擊力|戰力|加成/.test(shell));
}
