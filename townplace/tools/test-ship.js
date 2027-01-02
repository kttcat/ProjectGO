// Ocean line rules, headless. Imported by tools/test.js so CI runs it.
// Run alone: node tools/test-ship.js
import { mulberry32 } from '../src/00-util.js';
import { ABOARD, CREW, NIGHT, POSTS, SPOT, deal, faced, lit, slide, FACTS, FISH, Hull, Line, PLACES, SELF, TUNE, Voyage, crewHelm, keepOff, landNear, mealTalk, parseVoyage, planNight, tasteOf, windPush } from '../src/81-ship-log.js';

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

  // Questions: the crew always tell the truth, a guest gives itself away on two of three.
  for (let seed = 1; seed <= 60; seed++) {
    const v = at(2, 6, seed);
    if (seed % 3) v.caught(FISH[seed % 5]);
    if (seed % 2) v.basket(seed % 4);
    if (seed % 3 && seed % 4) v.serve(0.9);
    let lies = 0;
    for (const key of Object.keys(FACTS)) { v.asks = 9; const real = v.ask(v.plan.who, key), fake = v.ask(v.plan.who, key, true); check('crew tell the truth', real.includes(v.fact(key))); if (real !== fake) lies++; }
    check('guest fails two of three', lies === 2, `seed ${seed}: ${lies}`);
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

  // Fishing: leaning against the fish lands it, doing nothing or reeling blindly does not.
  const fish = (seed, play) => { const l = new Line(mulberry32(seed)); l.cast(); for (let t = 0; t < 60; t += 1 / 30) { const e = l.update(1 / 30, ...play(l)); if (l.state === 'bite') l.strike(); if (e === 'landed' || e === 'snapped' || e === 'missed') return [e, t]; } return ['long', 60]; };
  const good = [...Array(40)].map((_, i) => fish(i + 1, (l) => [-l.pull, l.state === 'tired']));
  check('good hands land it', good.every((g) => g[0] === 'landed'), JSON.stringify(good.find((g) => g[0] !== 'landed')));
  check('a catch takes 6 to 22 s', good.every((g) => g[1] > 5 && g[1] < 22), Math.max(...good.map((g) => g[1])).toFixed(1));
  check('idle hands lose it', [...Array(20)].every((_, i) => fish(i + 1, () => [0, false])[0] === 'snapped'));
  check('reeling all the time snaps it', [...Array(20)].every((_, i) => fish(i + 1, () => [0, true])[0] === 'snapped'));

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
  return bad;
}
if (process.argv[1]?.endsWith('test-ship.js')) process.exit(testShip() ? 1 : 0);
