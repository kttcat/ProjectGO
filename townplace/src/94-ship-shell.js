// 94-ship-shell: the ocean line's pages, in React, without a build step.
// The split: the picture, the rules and everything that moves every frame
// stay plain (82-87); this file draws what changes now and then, and sends
// what you press back. It keeps no game state. Element handles in `slot`
// are for 85, which writes the few per-frame values by hand.
import { createElement as h, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createRoot } from 'react-dom/client';
import { CREW } from './81-ship-log.js';
import { PAIRS } from './88-ship-errand.js';
import { WRITE_URL } from './89-ship-bottle.js';
import { RECIPES, TASTE_WORD, TOTAL } from './91-ship-recipes.js';
import { CHUM, EPISODES, inReach, nextUp } from './92-ship-radio.js';
import { ICON, LATE_ART, ROCAILLE, TONE, TONES, dishArt, fishArt, neat } from './93-ship-skin.js';
import { TALES, habitOf, lateMeal, replyOf, ta, taleOf } from './97-ship-story.js';
import { makeTale } from './98-ship-tale.js';

const NUM = ['一', '二', '三', '四', '五', '六', '七', '八'];
const FOLK = [...CREW, CHUM], HUE = { stove: TONE.butter, helm: TONE.sky, net: TONE.mint, lamp: TONE.lilac, mute: TONE.rose, chum: TONE.mint };
const SIGN = { stove: '爐', helm: '舵', net: '網', lamp: '燈', mute: '水', chum: '波' }; // one big word behind each of them
const folk = (id) => FOLK.find((p) => p.id === id);
// A store this small does not need a library.
export function createStore(state) {
  const ears = new Set();
  return { get: () => state, hear: (f) => { ears.add(f); return () => ears.delete(f); }, set(patch) { if (Object.keys(patch).every((k) => Object.is(state[k], patch[k]))) return; state = { ...state, ...patch }; ears.forEach((f) => f()); } };
}

const Art = ({ svg, className = 'ic' }) => h('span', { className, 'aria-hidden': true, dangerouslySetInnerHTML: { __html: svg } }); // only constants from 93 go in here
const Shells = ({ at = ['', 'br'] }) => at.map((c) => h(Art, { key: c, svg: ROCAILLE, className: `roc ${c}` }));
const B = ({ tone, className = '', icon, children, ...more }) => h('button', { type: 'button', className: `b ${className}`, style: tone && { '--c': tone }, ...more }, icon && h(Art, { svg: icon }), children);
const sub = (t) => t && h('small', null, t);

export function mountShell(box, ui) {
  const { store, hooks, slot } = ui;
  const use = () => useSyncExternalStore(store.hear, store.get);
  // While a new face is being taken the last one stays up.
  function Pic({ id, kind, tone, side = '', at, mood }) {
    const now = useSyncExternalStore(ui.pics.hear, () => ui.pics.get(id, kind, mood)), old = useRef(null), src = now ?? old.current; old.current = src;
    return h('span', { className: `${kind} ${side}`, style: { '--c': tone, left: at } }, src && h('img', { src, alt: '', draggable: false }));
  }

  const say = (id, told) => (id in told ? taleOf(id).after : replyOf(id)); // what they answer at roll call these days

  // Focus goes in, stays in, and goes back where it was. `held`: the finger
  // that opened this is still down and rests right on a button; its release
  // is not an answer.
  // `quiet`: focus waits at the door until somebody presses Tab.
  function useModal(held = false, quiet = false) {
    const ref = useRef(null);
    useLayoutEffect(() => {
      const el = ref.current, back = document.activeElement, all = () => [...el.querySelectorAll('a[href], button:not([disabled]), input')].filter((e) => e.offsetParent !== null);
      const tab = (e) => { if (e.code !== 'Tab') return; const a = all(), i = a.indexOf(document.activeElement); e.preventDefault(); e.stopPropagation(); a[(i + (e.shiftKey ? -1 : 1) + a.length) % a.length]?.focus(); };
      el.addEventListener('keydown', tab); (quiet ? el : el.querySelector('[data-first]') ?? el.querySelector('.main') ?? all()[0])?.focus({ preventScroll: true });
      if (held) { let armed = false; const arm = () => { armed = true; }; el.addEventListener('click', (e) => { if (!armed) { e.preventDefault(); e.stopPropagation(); } }, true); el.addEventListener('pointerdown', arm, true); el.addEventListener('keydown', arm, true); addEventListener('pointerup', () => setTimeout(arm, 60), { once: true }); addEventListener('pointercancel', arm, { once: true }); }
      return () => { el.removeEventListener('keydown', tab); back?.focus?.({ preventScroll: true }); };
    }, []);
    return ref;
  }

  // --- while you play ---
  const Top = ({ place, goal, errand, san }) => h('div', { className: 's-top' },
    h('div', { className: 's-left', ref: slot('left') }, h('div', { className: 's-place' }, place), goal && h('div', { className: `f s-goal ${neat(goal, 10)}`, 'aria-live': 'polite' }, goal), errand && h('div', { className: 'f s-errand', 'aria-live': 'polite' }, h('b', { 'aria-hidden': true }, errand.mark), errand.text)),
    h('div', { className: 's-right' }, h(B, { className: 's-menu', icon: ICON.menu, onClick: () => ui.open('menu') }, '選單'), h('div', { className: 's-san', role: 'status', style: { '--v': san }, title: '精神' }, `SAN ${san}`, h('i'))));
  function Act({ action, sides, touch }) {
    const down = (e) => { e.currentTarget.setPointerCapture?.(e.pointerId); ui.input.hold = true; hooks.act(); }, up = () => { ui.input.hold = false; };
    return h('div', { className: 's-act' }, sides.map((s) => h(B, { key: s.label, className: 's-side', onClick: s.run }, h('span', null, s.label, !touch && sub(s.key)))),
      h('button', { type: 'button', className: 'b main s-main', hidden: !action, ref: slot('main'), onPointerDown: down, onPointerUp: up, onPointerCancel: up, onClick: (e) => { if (e.detail === 0) hooks.act(); } }, h('i', { className: 'gauge', 'aria-hidden': true }), h('span', null, action?.label, sub(action?.hint || (!touch && 'E'))))); // detail 0: keyboard or assistive click
  }
  function Lean({ hot }) {
    const [on, set] = useState(0), press = (v) => (e) => { e.preventDefault(); e.currentTarget.setPointerCapture?.(e.pointerId); set(v); ui.input.lean = v; }, off = (v) => () => { set(0); if (ui.input.lean === v) ui.input.lean = 0; };
    useEffect(() => () => { ui.input.lean = 0; }, []);
    return h('div', { className: 's-lean' }, [['左', -1], ['右', 1]].map(([t, v]) => h(B, { key: t, className: `${on === v ? 'on' : ''} ${hot === v ? 'hot' : ''}`, 'aria-label': `往${t}頂`, onPointerDown: press(v), onPointerUp: off(v), onPointerCancel: off(v), onLostPointerCapture: off(v) }, v < 0 ? `◀ ${t}` : `${t} ▶`)));
  }
  // Keys for a keyboard, a ghost of the stick for a thumb. Only a picture:
  // it takes no presses, so a drag may start right on it.
  const Cap = ({ k, hot }) => h('kbd', { className: hot ? 'hot' : undefined }, k);
  const Row = ({ caps, children }) => h('div', { className: 'row' }, h('span', { className: 'caps' }, caps.map(([k, hot]) => h(Cap, { key: k, k, hot }))), h('span', null, children));
  const Ghost = ({ at, children }) => h('div', { className: `ghost ${at}` }, h('i', null, h('b')), h('span', null, children));
  function Keys({ kind, hot, touch }) {
    const pad = (a, d) => h('div', { className: 'pad' }, [['W', 'w'], ['A', 'a', a], ['S', 's'], ['D', 'd', d]].map(([k, at, on]) => h('span', { key: k, style: { gridArea: at } }, h(Cap, { k, hot: on }))));
    const body = touch ? {
      walk: [h(Ghost, { key: 1, at: 'l' }, '拖曳走路')], look: /* one thing at a time on a small screen */ [h(Ghost, { key: 2, at: 'r' }, '拖曳看四周')], sail: [h(Ghost, { key: 1, at: 'l' }, '拖曳掌舵')],
    }[kind] : {
      walk: [h('div', { key: 1, className: 'row' }, pad(), h('span', null, '走路')), h(Row, { key: 2, caps: [['←'], ['→']] }, '或拖曳，看四周')],
      look: [h(Row, { key: 1, caps: [['←'], ['→']] }, '或拖曳，看四周')],
      sail: [h('div', { key: 1, className: 'row' }, pad(), h('span', { className: 'rows' }, h('span', null, 'A、D 掌舵'), h('span', null, 'W 快、S 慢')))],
      bite: [h(Row, { key: 1, caps: [['E', true]] }, '提竿')],
      fight: [h(Row, { key: 1, caps: [['A', hot < 0], ['D', hot > 0]] }, `往${hot < 0 ? '左' : '右'}頂`), h(Row, { key: 2, caps: [['E']] }, '按住也行')],
      reel: [h(Row, { key: 1, caps: [['E', true]] }, '按住收線')],
    }[kind];
    return body ? h('div', { className: `s-keys ${touch ? 'touch' : 'f'}`, 'aria-hidden': true }, body) : null; // the words above say the same
  }
  const Sub = ({ sub: s }) => h('div', { role: 'status' }, s && (s.who ? h('div', { className: 'f s-sub who', key: s.text }, h(Pic, { id: s.who, kind: 'bust', tone: HUE[s.who] }), h('div', null, h('b', null, `${folk(s.who).name}，第六頻道`), h('span', { className: neat(s.text, 8) }, s.text))) : h('div', { className: `f s-sub ${neat(s.text, 12)}`, key: s.text }, s.text)));

  // --- a question: one card, one answer ---
  const Slot = ({ node }) => { const ref = useRef(null); useLayoutEffect(() => { ref.current.replaceChildren(node); }, [node]); return h('div', { ref }); };
  function Card({ c }) {
    const ref = useModal(c.held);
    return h('div', { className: `s-veil ${c.mid ? 'mid' : ''}`, ref }, h('div', { className: 'f s-card', role: 'dialog', 'aria-modal': true, 'aria-label': c.title }, h(Shells), h('div', { className: 'in' }, h('h2', null, c.title), c.text.map((t, i) => h('p', { key: i, className: t.startsWith('·') ? 'fine' : undefined }, t.replace(/^·/, ''))), c.body && h(Slot, { node: c.body })),
      h('div', { className: `s-btns ${c.stack ? 'stack' : ''}` }, c.buttons.map((b, i) => h(B, { key: i, className: `${b.main ? 'main' : ''} ${b.color ? 'hue' : ''}`, disabled: !!b.disabled, onClick: () => c.close(b.value), onFocus: c.onFocus && (() => c.onFocus(b.value)), onPointerEnter: c.onFocus && (() => c.onFocus(b.value)) }, b.color && h('i', { style: { '--k': b.color } }), h('span', null, b.label, sub(b.sub)))))));
  }

  // Required by the coast data (96), and true: nobody can sail to this shore.
  const Credit = () => h('p', { className: 's-credit' }, '海岸與地名都是虛構的。岸線剪自 ', h('a', { href: 'https://www.openstreetmap.org/copyright', target: '_blank', rel: 'noopener noreferrer' }, '© OpenStreetMap contributors'));

  // --- first page ---
  const fresh = ({ night, heard }) => nextUp(night, heard);
  const Doors = [['radio', '無線電', ICON.radio, TONE.mint], ['crew', '船員', ICON.crew, TONE.sky], ['recipes', '食譜', ICON.book, TONE.butter]];
  function Cover({ c }) {
    const ref = useModal(false, true), k = fresh(hooks.peek());
    return h('main', { className: 's-cover', ref, tabIndex: -1 }, h('div', { className: 's-tab' }, c.corner, h('span', null, c.sub)),
      h('h1', { className: 's-title' }, h('small', null, c.small), c.title), h('div', { className: 's-dock' }, h('div', { className: 'f s-hail' }, h(Pic, { id: 'chum', kind: 'bust', tone: TONE.sky }), h('p', null, h('b', null, `${CHUM.name}，第六頻道`), k >= 0 ? `新的一段：「${EPISODES[k].title}」。` : c.text)),
      h('div', { className: 's-go' }, c.buttons.map((b) => h(B, { key: b.value, className: b.main ? 'main' : '', onClick: () => c.close(b.value) }, h('span', null, b.label, sub(b.sub)))), Doors.map(([id, name, icon, tone]) => h(B, { key: id, tone, icon, onClick: () => ui.open(id) }, name))), h(Credit)));
  }

  // --- pages ---
  function Page({ title, count, tone, children, onBack = () => ui.close() }) {
    const ref = useModal();
    return h('section', { className: 's-page', ref, role: 'dialog', 'aria-modal': true, 'aria-label': title, style: { '--c': tone } }, h('header', { className: 's-head' }, h(B, { 'aria-label': '回上一頁', icon: ICON.back, onClick: onBack }), h('h1', null, title), count && h('p', null, count)), children);
  }
  const Cell = ({ area, tone, name, note, children, ...more }) => h('button', { type: 'button', className: `s-cell ${area}`, style: { gridArea: area === 'recipes' ? 'book' : area, '--c': tone }, ...more }, children, h('span', { className: 'name' }, name, sub(note)));
  function Menu({ muted, home }) {
    const { night, cards, register, tales } = hooks.peek(), k = fresh(hooks.peek()), n = Object.keys(tales.told).length;
    return h(Page, { title: '半日閒', count: `第 ${night} 夜`, tone: TONE.rose }, h('div', { className: 's-body' }, h('div', { className: 's-comic' },
      h(Cell, { area: 'crew', tone: TONE.sky, name: '船員', note: n ? `故事 ${n}／${TALES.length}` : undefined, onClick: () => ui.open('crew') }, ['helm', 'stove', 'lamp', 'net', 'mute'].map((id, i) => h(Pic, { key: id, id, kind: 'full', at: `${i * 17.2 - 2}%` }))),
      h(Cell, { area: 'radio', tone: TONE.mint, name: '無線電', note: k >= 0 ? '有新的一段' : '第六頻道', onClick: () => ui.open('radio') }, h(Pic, { id: 'chum', kind: 'full' })),
      h(Cell, { area: 'recipes', tone: TONE.butter, name: '食譜', note: `${Object.keys(cards).length}／${TOTAL} 道`, onClick: () => ui.open('recipes') }, h(Art, { svg: dishArt('bream', 'mawan.3'), className: 'art' })),
      h(Cell, { area: 'log', tone: TONE.lilac, name: '名冊', note: register ? `在冊${NUM[register - 1]}人` : '還沒登記', onClick: () => { ui.close(); hooks.log(); } }, h(Art, { svg: ICON.log, className: 'art' })),
      h(B, { style: { gridArea: 'sound' }, icon: muted ? ICON.off : ICON.on, 'aria-pressed': !muted, onClick: () => ui.mute(hooks.mute()) }, muted ? '聲音關' : '聲音開'), h('a', { className: 'b', href: home, style: { gridArea: 'home' } }, h(Art, { svg: ICON.home }), '回村')), h(Credit)));
  }

  const netPage = () => { const q = new URLSearchParams(location.search); q.delete('radio'); q.set('region', 'crew'); return location.pathname + '?' + q; }; // he has a page of his own (76)
  function Crew() {
    const [id, set] = useState('helm'), p = folk(id), i = CREW.indexOf(p), { ties, night, tales } = hooks.peek(), tale = taleOf(id), told = id in tales.told, tied = i < 0 ? [] : PAIRS.flatMap(([a, b], k) => (ties[k] && (a === i || b === i) ? [CREW[a === i ? b : a].name] : []));
    return h(Page, { title: '船員', count: `故事 ${Object.keys(tales.told).length}／${TALES.length}`, tone: HUE[id] }, h('div', { className: 's-strip', role: 'group', 'aria-label': '選一個人' }, FOLK.map((q) => h('button', { key: q.id, type: 'button', className: 's-face', 'aria-pressed': q.id === id, 'data-first': q.id === id ? '' : undefined, onClick: () => { set(q.id); hooks.sound('talk', FOLK.indexOf(q) * 0.6); } }, h(Pic, { id: q.id, kind: 'bust', tone: HUE[q.id] }), h('i', null, q.id === 'chum' ? 'CHUM' : q.name)))),
      h('div', { className: 's-crew' }, h('div', { className: 'stand' }, h('b', { 'aria-hidden': true }, SIGN[id]), h(Pic, { key: id, id, kind: 'full' })), h('article', { className: 'f who', 'aria-live': 'polite' }, h(Shells, { at: ['', 'tr', 'bl', 'br'] }), h('h2', null, p.name, h('small', null, p.job)), h('blockquote', { className: neat(say(id, tales.told), 9) }, say(id, tales.told)), h('p', null, habitOf(p, tales.told)), h('p', null, i < 0 ? p.where : tied.length ? `你替${ta(id)}跟${tied.join('、')}打了結。` : night > 1 ? `你還沒替${ta(id)}送到過東西。` : `上船以後，多跟${ta(id)}說說話。`), h('div', { className: 'tale' }, h('p', null, h('b', null, told ? `「${tale.title}」` : '還沒說的事'), told ? tale.left : tale.how)), (told || id === 'net') && h('div', { className: 'do' }, told && h(B, { onClick: () => hooks.again(id) }, '再聽一次'), id === 'net' && h('a', { className: 'b', href: netPage() }, '看網仔')))));
  }

  function Recipes() {
    const { cards, tales } = hooks.peek(), late = tales.card && lateMeal(tales.card), have = Object.keys(cards), [f, setF] = useState(() => Math.max(0, RECIPES.findIndex((r) => r.cards.some((c) => cards[c.key])))), [open, setOpen] = useState(null), row = RECIPES[f];
    return h(Page, { title: '食譜', count: `${have.length}／${TOTAL} 道`, tone: TONES[f] }, h('div', { className: 's-strip', role: 'group', 'aria-label': '選一種魚' }, RECIPES.map((r, i) => h(B, { key: r.fish.id, className: `s-fish ${i === f ? 'on' : ''}`, tone: i === f ? TONE.butter : undefined, 'aria-pressed': i === f, onClick: () => setF(i) }, h(Art, { svg: fishArt(r.fish.id), className: 'art' }), r.fish.name))),
      h('div', { className: 's-body' }, h('div', { className: 's-grid' }, row.cards.map((c, i) => h('button', { key: c.key, type: 'button', className: `f s-dish ${cards[c.key] ? '' : 'no'}`, style: { '--c': cards[c.key] ? '#fffaf5' : undefined }, 'aria-label': cards[c.key] ? c.name : `還沒煮過：${c.name}`, onClick: () => setOpen(c) }, h(Art, { svg: dishArt(c.fish, c.way), className: 'art' }), h('span', null, cards[c.key] ? c.name : '？？？')))),
        late && h('article', { className: 'f s-late' }, h(Art, { svg: LATE_ART, className: 'art' }), h('div', null, h('h2', null, `${late.name}，你寫的`), h('p', null, late.line)))),
      open && h(Recipe, { c: open, got: cards[open.key], tone: TONES[(f + 1) % 5], close: () => setOpen(null) }));
  }
  function Recipe({ c, got, tone, close }) {
    const ref = useModal(), who = folk(c.who); useEffect(() => ui.layer(close), []);
    return h('div', { className: 's-veil mid', ref }, h('article', { className: 'f s-card s-recipe', role: 'dialog', 'aria-modal': true, 'aria-label': got ? c.name : '還沒煮過' }, h(Shells, { at: ['', 'tr', 'bl', 'br'] }), h('div', { className: 'in' }, h(Art, { svg: dishArt(c.fish, c.way), className: `art ${got ? '' : 'no'}` }), h('h2', null, got ? c.name : '這一頁還空著'),
      got ? [h('p', { key: 1 }, c.how, c.tip), h('div', { key: 2, className: 'quote' }, h(Pic, { id: c.who, kind: 'bust', tone: HUE[c.who] }), h('p', null, h('b', null, who.name), c.say)), h('p', { key: 3, className: 'fine' }, `第一次上桌：第 ${got.night} 夜，${c.from}。${got.taste ? `煮得最好的一次，${TASTE_WORD[got.taste]}。` : ''}`)] : h('p', null, `${c.hint}。煮過一次，就會自己寫上來。`)),
      h('div', { className: 's-btns' }, h(B, { className: 'main', onClick: close }, '收好'))));
  }

  function Radio({ cover }) {
    const info = hooks.peek(), { night, heard } = info, k = fresh(info);
    return h(Page, { title: '無線電', count: '第六頻道', tone: TONE.sky }, h('div', { className: 's-body' }, h('div', { className: 'f dots s-set' }, h(Pic, { id: 'chum', kind: 'full' }), h('div', null, h('h2', null, CHUM.name), h('p', null, k >= 0 ? `喂，喂。有一段留給你：「${EPISODES[k].title}」。` : heard.length === EPISODES.length ? '喂，喂。都講完了。想聽哪一段，就再按一次。' : '喂，喂。今天的都講完了。再過一夜，我再開機。'))),
      h('ol', { className: 's-eps' }, EPISODES.map((e, i) => { const open = inReach(i, night, heard); return h('li', { key: e.title }, h(B, { className: i === k ? 'new' : '', disabled: !open, 'data-first': i === k ? '' : undefined, onClick: () => ui.play(i) }, h('span', { className: 'n', 'aria-hidden': true }, NUM[i]), h('span', null, open ? e.title : '（沙沙聲）', sub(!open ? `過完第 ${e.after} 夜才收得到` : heard.includes(i) ? '聽過了，可以再聽' : '還沒聽')))); }),
        cover && h('li', { key: 'go' }, h(B, { className: k < 0 ? 'main' : '', onClick: () => { const go = cover.close, v = cover.buttons[0].value; ui.close(); go(v); } }, h('span', null, cover.buttons[0].label === '出海' ? '出海' : `${cover.buttons[0].label}，出海`))))));
  }
  function Air({ n }) {
    const ref = useModal(), [i, set] = useState(0), e = EPISODES[n], [id, text] = e.lines[i], p = folk(id), last = i === e.lines.length - 1, crew = e.lines.slice(0, i + 1).filter(([w]) => w !== 'chum').at(-1)?.[0];
    useEffect(() => { hooks.sound(id === 'mute' ? 'knock' : 'talk', FOLK.indexOf(p) * 0.6); }, [i]);
    const next = () => { if (last) ui.stop(n); else set(i + 1); };
    return h('div', { className: 's-air', ref, style: { '--c': HUE[id] }, role: 'dialog', 'aria-modal': true, 'aria-label': `無線電：${e.title}`, onClick: next }, h(B, { className: 'skip', onClick: (ev) => { ev.stopPropagation(); ui.stop(n); } }, '跳過'),
      h('div', { className: 'stage', 'aria-hidden': true }, h('b', null, SIGN[id]), h(Pic, { id: 'chum', kind: 'full', side: `l ${id === 'chum' ? '' : 'hush'}` }), crew && h(Pic, { key: crew, id: crew, kind: 'full', side: `r ${id === 'chum' ? 'hush' : ''}` })),
      h('div', { className: 'f line' }, h(Shells, { at: ['tr', 'bl', 'br'] }), h('p', { className: 'tag', style: { '--c2': HUE[id], margin: 0 } }, p.name, h('small', null, p.job)), h('p', { className: `words ${neat(text, 12)}`, 'aria-live': 'polite' }, text),
        h('div', { className: 'row' }, h('p', null, `${i + 1}／${e.lines.length}`), last && e.letter && h('a', { className: 'b', href: WRITE_URL, target: '_blank', rel: 'noopener noreferrer', onClick: (ev) => ev.stopPropagation() }, h('span', null, '寫一封信', sub('到 GitHub，會公開'))), h(B, { className: 'main', onClick: (ev) => { ev.stopPropagation(); next(); } }, last ? '收線' : '下一句'))));
  }

  const Tale = makeTale({ ui, B, Pic, Shells, useModal, folk, HUE });
  const PAGES = { menu: Menu, crew: Crew, recipes: Recipes, radio: Radio };
  function App() {
    const s = use(), P = s.page && PAGES[s.page];
    // what is underneath cannot be reached, by finger, key or screen reader
    const top = s.air !== null || s.tale ? 3 : s.card ? 2 : P ? 1 : 0, under = (level, key, ...kids) => h('div', { key, className: 's-level', inert: top > level }, ...kids);
    return [under(0, 'game', s.show && h(Top, s), h('div', { hidden: !s.show }, h(Act, s)), s.show && s.keys && h(Keys, { ...s.keys, touch: s.touch }), s.show && s.lean && h(Lean, s.lean), h(Sub, { sub: s.sub }), s.cover && h(Cover, { c: s.cover })), P && under(1, 'page', h(P, { key: s.page, ...s })), s.card && under(2, 'card', h(Card, { key: s.card.id, c: s.card })), s.air !== null && h(Air, { key: 'air', n: s.air }), s.tale && h(Tale, { key: 'tale' + s.tale.key, t: s.tale })];
  }
  createRoot(box).render(h(App));
}
