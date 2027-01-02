// 98-ship-tale: the page a story is read on, and the six small things to do
// in it. Written like a comic: one person in the light of your lamp, one
// line at a time, a narrow yellow box when nobody is speaking. What is said
// is in 97; who it happens to is photographed by 95; when it opens is 87.
// React without a build step, mounted by 94, which lends its parts (`kit`).
// Nothing here can be failed: a wrong answer gets a hint, letting go stops
// the clock, and leaving keeps your place in the night.
import { createElement as h, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { neat } from './93-ship-skin.js';
import { FOLK as HANDS, NET, Ring, TAKE } from './72-crew-net.js';
import { Dial, EDGES, KNOCKS, Knock, LATE, VOICES, Watch, fill, lateMeal } from './97-ship-story.js';

// A clock for the small things: f(seconds since the last frame).
function useClock(f) { const now = useRef(f); now.current = f; useEffect(() => { let on = true, last = performance.now(); const step = (t) => { if (!on) return; now.current(Math.min(0.1, (t - last) / 1000)); last = t; requestAnimationFrame(step); }; requestAnimationFrame(step); return () => { on = false; }; }, []); }
const useTick = () => { const [, set] = useState(0); return () => set((n) => n + 1); };

export function makeTale({ ui, B, Pic, Shells, useModal, folk, HUE }) {
  const sound = (n, v) => ui.hooks.sound(n, v), name = (id) => (id === 'me' ? '你' : folk(id).name);

  // --- the two halves of the page: a picture above, words below ---
  // cut: somebody else, looking in from the side. count: how many so far.
  const Stage = ({ dim, id, mood = '', cut = null, count = 0, look = '', children }) => h('div', { className: `s-lit ${dim ? 'dim' : ''}`, 'aria-hidden': true },
    h(Pic, { key: id, id, kind: 'full', mood, side: `${id} ${look} ${cut ? 'back' : ''}` }), cut && h(Pic, { key: cut, id: cut, kind: 'bust', tone: HUE[cut], side: 'cut' }), count > 0 && h('div', { className: 'heads' }, [1, 2, 3, 4, 5, 6].map((n) => h('i', { key: n, className: n <= count ? 'on' : '' }, n))), children);
  const Box = ({ who, caption, className = '', children }) => h('div', { className: `f line ${caption ? 'cap' : ''} ${className}` }, !caption && h(Shells, { at: ['tr', 'bl', 'br'] }), who && h('p', { className: 'tag', style: { '--c2': HUE[who] } }, name(who), h('small', null, folk(who).job)), children);
  const Words = ({ children }) => h('p', { className: `words ${neat(children, 12)}`, 'aria-live': 'polite' }, children);

  // --- stove: the card nobody could write ---
  function CardAct({ t, done }) {
    const [pick, set] = useState([null, null, null]), full = pick.every((n) => n !== null);
    return [h(Stage, { key: 's', id: t.id, mood: 'up' }), h(Box, { key: 'b', className: 'do' }, h('div', { className: 's-write' }, h('h2', null, '晚到的飯'),
      LATE.map((row, k) => h('div', { key: k, role: 'group', 'aria-label': row.ask }, h('p', null, row.ask), h('div', { className: 'opts' }, row.options.map((o, n) => h(B, { key: o, className: pick[k] === n ? 'on' : '', 'aria-pressed': pick[k] === n, onClick: () => { sound('page'); set(pick.map((v, i) => (i === k ? n : v))); } }, o)))))),
      h('div', { className: 'row' }, h('p', null, full ? lateMeal(pick).line : '三格都寫，寫什麼都對。'), h(B, { className: 'main', disabled: !full, onClick: () => { ui.hooks.wrote(pick, t); done({ card: pick }); } }, '給灶姐看')))];
  }

  // --- helm: the wheel, while he sleeps ---
  const Wheel = () => h('svg', { viewBox: '-60 -60 120 120', 'aria-hidden': true }, h('g', { stroke: 'var(--ink)', strokeWidth: 3, strokeLinejoin: 'round' }, [0, 45, 90, 135].map((a) => h('path', { key: a, d: 'M-4.5-56h9v112h-9z', fill: '#b5763f', transform: `rotate(${a})` })), h('path', { d: 'M0-43a43 43 0 1 1 0 86a43 43 0 1 1 0-86M0-32a32 32 0 1 0 0 64a32 32 0 1 0 0-64', fill: '#8a5530', fillRule: 'evenodd' }), h('circle', { r: 11, fill: '#e7c36a' })));
  function WatchAct({ t, done }) {
    const W = useRef(null), held = useRef(0), wheel = useRef(null), moon = useRef(null), [line, say] = useState('按住舵輪。放手也沒關係，再按就好。'), [end, over] = useState(false); W.current ??= new Watch();
    useClock((dt) => { const w = W.current; if (held.current) held.current += dt; const l = w.add(dt, !!held.current); if (l) { say(l); sound('creak', w.k); } const k = w.k; if (wheel.current) { wheel.current.style.setProperty('--k', k.toFixed(3)); wheel.current.style.setProperty('--turn', `${(Math.sin(w.t * 1.3) * 9).toFixed(1)}deg`); } moon.current?.style.setProperty('--k', k.toFixed(3)); if (w.done && !end) { held.current = 0; over(true); say('過了一更。船還在原來的地方。'); sound('tie', 2); } });
    const down = (e) => { e.currentTarget.setPointerCapture?.(e.pointerId); held.current = 0.001; }, up = () => { if (held.current && held.current < 0.3) W.current.tap(); held.current = 0; }; // a tap counts for a little: nobody has to hold
    return [h(Stage, { key: 's', id: t.id, mood: 'shut' }, h('b', { className: 'moon', ref: moon })), h(Box, { key: 'b', className: 'do' }, h(Words, null, line), h('div', { className: 'row mid' }, end ? h(B, { key: 'go', className: 'main', onClick: () => done() }, '輕輕叫他') :
      h('button', { key: 'w', type: 'button', className: 's-wheel', 'data-first': '', ref: wheel, onPointerDown: down, onPointerUp: up, onPointerCancel: up, onLostPointerCapture: up, onKeyDown: (e) => { if (['Space', 'Enter'].includes(e.code)) { e.preventDefault(); if (!e.repeat) held.current = 0.001; } }, onKeyUp: up, onBlur: up, onClick: (e) => { if (e.detail === 0) W.current.tap(); } }, h(Wheel), h('span', null, '按住'))))];
  }

  // --- net: from one hand holding five lines to everybody holding one ---
  const SEAT = HANDS.map((_, i) => { const a = (i - NET) / 6 * Math.PI * 2 - Math.PI / 2; return [50 + Math.cos(a) * 37, 50 + Math.sin(a) * 36]; });
  function RingAct({ done }) {
    const again = useTick(), R = useRef(null), [from, take] = useState(null), [line, say] = useState('他一個人抓著五條。點一個人，再點誰來拉他的線。'); R.current ??= new Ring(); const r = R.current;
    const press = (i) => { if (r.done) return; if (from === null) { take(i); say(i === NET ? '網仔自己的線，交給誰？' : `${HANDS[i].name}的線，交給誰？`); sound('bowl'); return; } take(null); const g = r.give(from, i); if (!g.ok) { say(r.hint()); return; } sound('tie', r.moves); again(); if (r.done) { sound('right'); say('一圈，六個人。有人鬆手，兩邊都會知道。'); } else say(`${HANDS[i].name}：${TAKE[i]}${g.back === null ? '' : `（${HANDS[g.back].name}的線先放回去。）`} ${r.hint()}`); };
    return [h('div', { key: 's', className: 's-lit s-round' }, h('div', { className: 'table' }, h('svg', { viewBox: '0 0 100 100', preserveAspectRatio: 'none', 'aria-hidden': true }, r.to.map((k, i) => { if (k === null) return null; const [x, y] = SEAT[i], [u, v] = SEAT[k], mx = (x + u) / 2 + (v - y) * 0.09, my = (y + v) / 2 - (u - x) * 0.09, d = `M${x} ${y}Q${mx} ${my} ${u} ${v}`; return h('g', { key: i, fill: 'none', strokeLinecap: 'round' }, h('path', { d, stroke: '#17182b', strokeWidth: 9, vectorEffect: 'non-scaling-stroke' }), h('path', { d, stroke: HANDS[i].color, strokeWidth: from === i ? 6 : 4.5, vectorEffect: 'non-scaling-stroke' })); })),
      HANDS.map((p, i) => h('button', { key: p.id, type: 'button', className: `s-face ${from === i ? 'from' : ''}`, style: { left: `${SEAT[i][0]}%`, top: `${SEAT[i][1]}%` }, 'data-first': i === 0 ? '' : undefined, 'aria-label': `${p.name}，拉著 ${r.held(i)} 條線`, 'aria-pressed': from === i, onClick: () => press(i) }, h(Pic, { id: p.id, kind: 'bust', tone: p.color, side: p.id }), h('i', null, p.name))))),
    h(Box, { key: 'b', className: 'do' }, h(Words, null, line), r.done && h('div', { className: 'row mid' }, h(B, { className: 'main', onClick: () => done() }, '綁緊')))];
  }

  // --- lamp: who is it, by the edge alone ---
  function EdgeAct({ done }) {
    const [n, go] = useState(0), [seen, show] = useState(false), [line, say] = useState('看不見臉，只看得見邊。這是誰？'), q = EDGES[n], last = n === EDGES.length - 1;
    const answer = (id) => { if (id !== q.who) { sound('creak', 0.5); say(q.clue); return; } show(true); sound('count', n + 1); say(q.who === 'me' ? '是你。燈在你手上，所以你的邊最亮。' : `${name(id)}。對。`); };
    const next = () => { if (last) return done(); go(n + 1); show(false); say(n + 1 === EDGES.length - 1 ? '還有一個。燈離他最近。' : '這個呢？'); };
    return [h(Stage, { key: 's' + n, dim: true, id: q.who, look: seen && q.who !== 'me' ? 'shown' : 'edge' }), h(Box, { key: 'b', className: 'do' }, h(Words, null, line), h('div', { className: 'opts' }, seen ? h(B, { key: 'n', className: 'main', onClick: next }, last ? '把燈還給她' : '下一個') : q.options.map((id) => h(B, { key: id, onClick: () => answer(id) }, q.who === 'me' ? '是我' : name(id)))))];
  }

  // --- mute: he knocks, you knock back ---
  function KnockAct({ t, done }) {
    const again = useTick(), K = useRef(null), play = useRef([]), [his, beat] = useState(0), [line, say] = useState(KNOCKS[0][1]); K.current ??= new Knock(); const k = K.current;
    const call = () => { play.current = [...Array(k.want)].map((_, i) => 0.5 + i * 0.34); beat(0); }; useEffect(call, []);
    useClock((dt) => { if (play.current.length) { play.current = play.current.map((v) => v - dt); while (play.current[0] <= 0) { play.current.shift(); beat((n) => n + 1); sound('tap', 0); } } const r = k.rest(dt); if (!r) return; if (r === 'again') { say('他搖搖頭，又敲了一次。'); call(); } else if (k.done) { say('他點點頭。'); sound('tie', 3); } else { say(KNOCKS[k.round][1]); call(); } again(); });
    const tap = () => { if (k.done || play.current.length) return; k.tap(); sound('tap', 1); again(); }, dots = (n, on) => h('span', { className: 'dots' }, [...Array(n)].map((_, i) => h('i', { key: i, className: i < on ? 'on' : '' })));
    return [h(Stage, { key: 's', id: t.id, mood: k.done ? 'warm' : 'up' }), h(Box, { key: 'b', className: 'do' }, h(Words, null, line), k.done ? h('div', { className: 'row mid' }, h(B, { className: 'main', onClick: () => done() }, '等一等')) : h('div', { className: 's-knock' }, h('p', null, '他', dots(k.want, his)), h('button', { type: 'button', className: 's-board', 'data-first': '', onPointerDown: (e) => { if (e.button === 0) tap(); }, onClick: (e) => { if (e.detail === 0) tap(); } }, '敲'), h('p', null, '你', dots(k.want, k.n))))];
  }

  // --- chum: five voices somewhere in the noise ---
  function DialAct({ t, done }) {
    const again = useTick(), D = useRef(null), bars = useRef(null), hiss = useRef(0), [line, say] = useState('慢慢轉。聽到人聲就停一下。'); D.current ??= new Dial(); const d = D.current;
    useClock((dt) => { const v = d.update(dt); hiss.current += dt; bars.current?.style.setProperty('--near', d.near.toFixed(2)); if (v) { say(`${name(v[0])}：${v[2]}`); sound(v[0] === 'mute' ? 'knock' : 'talk', VOICES.indexOf(v) * 0.7); again(); if (d.done) sound('right'); } });
    const turn = (e) => { d.turn(Number(e.target.value)); if (hiss.current > 0.16) { hiss.current = 0; sound('static', d.near); } again(); };
    return [h(Stage, { key: 's', id: t.id, mood: d.done ? 'warm' : 'up' }), h(Box, { key: 'b', className: 'do' }, h(Words, null, d.done ? '五個都在。' : line), h('div', { className: 's-voices' }, VOICES.map(([id]) => { const on = d.found.includes(id); return h('span', { key: id, className: on ? 'on' : '' }, on ? name(id) : '？'); })),
      d.done ? h('div', { className: 'row mid' }, h(B, { className: 'main', onClick: () => done() }, '把頻道交給她')) : h('label', { className: 's-dial', ref: bars }, h('span', null, '第六頻道'), h('input', { type: 'range', min: 0, max: 100, step: 1, value: d.at, 'data-first': '', 'aria-valuetext': d.near > 0.75 ? '很近，停一下' : d.near > 0 ? '有人聲' : '沙沙聲', onChange: turn })))];
  }
  const ACTS = { card: CardAct, watch: WatchAct, ring: RingAct, edges: EdgeAct, knock: KnockAct, tune: DialAct };

  // --- the reader ---
  // t: { id, title, parts, last, card, close }. Steps are kept, so a line
  // that went by too fast can be read again.
  return function Tale({ t }) {
    const ref = useModal(), [card, write] = useState(t.card), [steps, set] = useState(() => [{ q: t.parts.flatMap((p) => p.beats.map((b) => ({ ...b, hour: p.hour, top: true }))), i: 0 }]), { q, i } = steps.at(-1), b = q[i], moved = useRef(0);
    const all = q.filter((x) => x.top).length, past = q.slice(0, i + 1).filter((x) => x.top).length, last = i === q.length - 1, plain = !b.ask && !b.act, mood = q.slice(0, i + 1).findLast((x) => x.mood !== undefined)?.mood ?? '', text = fill(b.text ?? b.ask ?? '', card);
    const from = q.slice(0, i + 1).findLastIndex((x) => x.hour !== b.hour || x.act) + 1, count = q.slice(from, i + 1).findLast((x) => x.count)?.count ?? 0, main = useRef(null);
    useEffect(() => { for (const x of q.flatMap((x) => [x, ...(x.picks ?? []).flatMap((p) => p.then)])) { if (x.mood !== undefined) ui.pics.get(t.id, 'full', x.mood); if (x.who && x.who !== t.id) ui.pics.get(x.who, 'bust'); } }, []); // every face before it is needed
    useEffect(() => { moved.current = performance.now(); if (b.snd) sound(b.snd); else if (b.count) sound('count', b.count); else if (b.who === 'mute') sound('write'); else if (b.who) sound('talk', ['stove', 'helm', 'net', 'lamp', 'mute', 'chum'].indexOf(b.who) * 0.6); if (i && q[i - 1].hour !== b.hour) sound('page'); }, [steps.length]);
    useLayoutEffect(() => { const el = ref.current, a = document.activeElement; if (!a || a === document.body || !el.contains(a) || a === el) (el.querySelector('.line [data-first], .s-round [data-first]') ?? el.querySelector('.line .main:not([disabled])') ?? main.current ?? el).focus({ preventScroll: true }); }, [steps.length]); // a question waits for a choice: no answer is picked for you
    const go = (to) => set([...steps, to]), next = () => { if (performance.now() - moved.current < 160) return; if (last) t.close(true); else go({ q, i: i + 1 }); };
    const pick = (p) => go({ q: [...q.slice(0, i + 1), ...p.then.map((x) => ({ ...x, hour: b.hour })), ...q.slice(i + 1)], i: i + 1 }), acted = (r) => { if (r?.card) write(r.card); if (last) t.close(true); else go({ q, i: i + 1 }); };
    return h('div', { className: `s-tale ${b.hour} ${b.act ? 'acting' : ''}`, ref, tabIndex: -1, style: { '--c': HUE[t.id] }, role: 'dialog', 'aria-modal': true, 'aria-label': `故事：${t.title}`, onClick: plain ? next : undefined },
      h('div', { className: 's-over' }, h('div', { className: 'name' }, h('b', null, t.title), h('i', { role: 'progressbar', 'aria-label': '故事進度', 'aria-valuemin': 0, 'aria-valuemax': all, 'aria-valuenow': past, style: { '--v': past / all } })), h(B, { className: 'skip', onClick: (e) => { e.stopPropagation(); t.close(false); } }, '先離開')),
      b.act ? h(ACTS[b.act], { key: 'act' + i, b, t, done: acted }) : [h(Stage, { key: 's', id: t.id, mood, cut: b.who && b.who !== t.id ? b.who : null, count }),
        h(Box, { key: 'b', who: b.who, caption: !b.who }, h(Words, null, text), b.ask ? h('div', { className: 'opts', ref: main, tabIndex: -1, role: 'group', 'aria-label': '你怎麼說' }, b.picks.map((p) => h(B, { key: p.label, onClick: () => pick(p) }, p.label))) :
          h('div', { className: 'row' }, steps.length > 1 ? h(B, { className: 'undo', onClick: (e) => { e.stopPropagation(); set(steps.slice(0, -1)); } }, '上一句') : h('span', null), h(B, { className: 'main', onClick: (e) => { e.stopPropagation(); next(); } }, last ? t.last : '下一句')))]);
  };
}
