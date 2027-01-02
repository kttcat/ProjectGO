// The page over the picture. React, without a build step, through the same
// bridge as ../trip/: it redraws when a wave changes, never because time has
// passed. The cooldowns are slots, written straight into their own element.
import { createElement as h, useEffect, useRef, useSyncExternalStore } from 'react';
import { createRoot } from 'react-dom/client';
import { makeBridge } from '../trip/bridge.js';

const bridge = makeBridge({ phase: 'loading', line: null, wave: '', left: 0, low: false, muted: false, end: null, debug: false }), slot = bridge.slot, send = (...a) => () => bridge.send(...a), use = () => useSyncExternalStore(bridge.hear, bridge.get);
const B = (id, text, onClick, more) => h('button', { id, type: 'button', onClick, ...more }, text), A = (href, text) => h('a', { href, key: href }, text);
const LINKS = [A('../north/', '過北界，整趟走一次'), A('../ebb/', '潮間，單獨一頁'), A('../../', 'ProjectGO 首頁'), A('https://github.com/kttcat/ProjectGO/issues/383', '項目規格 #383')];

const ICON = { swing: 'M5 24C7 11 17 5 28 6M21 3l7 3-4 6M8 27l5-5', open: 'M4 17a12 12 0 0 1 24 0c-2-2-4-2-6 0-2-2-4-2-6 0-2-2-4-2-6 0-2-2-4-2-6 0ZM16 5v-2M16 17v8a3 3 0 0 1-6 0', beam: 'M4 13h7v6H4zM11 12l4-3v14l-4-3M19 11l9-4M19 16h10M19 21l9 4', roll: 'M5 21c4-10 12-12 20-9M19 6l7 6-8 4M4 27h9' };
const SKILL = [['swing', '掃傘', '左鍵'], ['open', '開傘', 'Q'], ['beam', '手電筒', 'E'], ['roll', '閃身', 'Space']];
const Skills = () => h('div', { id: 'skills' }, SKILL.map(([id, name, key]) => h('button', { key: id, type: 'button', tabIndex: -1, className: id, 'aria-label': `${name}（${key}）`, onPointerDown: (e) => { e.preventDefault(); bridge.send('press', id); }, onPointerUp: send('lift', id), onPointerCancel: send('lift', id), onPointerLeave: send('lift', id), onContextMenu: (e) => e.preventDefault() }, h('i', { className: 'cover', ref: slot(`cover-${id}`) }), h('b', { ref: slot(`left-${id}`) }), h('svg', { viewBox: '0 0 32 32', 'aria-hidden': true }, h('path', { d: ICON[id] })), h('span', null, name), h('kbd', null, key))));
const Hud = ({ wave, left, low }) => h('div', { id: 'hud' }, h('p', { id: 'pair', className: low ? 'low' : '' }, h('span', { ref: slot('mind') }), h('span', { ref: slot('sea') })), h('p', { id: 'dry' }, h('span', { className: 'track' }, h('i', { className: 'ford', ref: slot('ford') }), h('i', { ref: slot('dry') })), h('span', { ref: slot('dryText') })), h('p', { id: 'wave', role: 'status', hidden: !wave }, h('b', null, wave), left ? `還有 ${left} 個` : '靜一下'));
const Film = ({ line }) => h('div', { id: 'film', role: 'status', hidden: !line }, h('p', { id: 'zh', lang: 'zh-Hant' }, line?.[0]), h('p', { id: 'en', lang: 'en' }, line?.[1]));
const KEYS = [['W A S D', '走路'], ['滑鼠', '轉向'], ['左鍵', '掃傘，三下一輪'], ['Q', '開傘，推開身邊的'], ['E／右鍵', '手電筒，照一直線'], ['Space', '閃身'], ['Esc', '暫停']];
const Title = ({ phase }) => h('main', { id: 'title', className: 'sheet' }, h('h1', null, '記憶殘影 ', h('span', null, '岸川')), h('p', { className: 'tagline' }, '漲潮的街上，以前走過的人又回來走一次'),
  h('p', null, '他們不是來找你的，只是還沒走到。用雨傘把影子掃開，燈會從他們身上飛走。'), h('p', null, '沒有血條。被碰到會累，越累海越高，街就從低的那一頭沉下去。看還剩多少街，就知道還剩多少力氣。'),
  h('div', { className: 'row' }, B('go', [h('span', { key: 1, className: 'when-ready' }, '下街'), h('span', { key: 2, className: 'when-loading' }, '水正在漲')], send('start'))), h('p', { id: 'fault', role: 'alert', hidden: phase !== 'failed' }, '載入失敗。請檢查網路後重新整理；瀏覽器需要支援 WebGPU 或 WebGL 2。'),
  h('dl', { className: 'keys' }, KEYS.map(([k, t]) => h('div', { key: k }, h('dt', null, k), h('dd', null, t)))), h('p', { className: 'touch-only' }, '左邊拖曳走路，右邊四顆按鈕出手，會自動對準最近的影子。'), h('nav', { 'aria-label': '連結' }, LINKS));
function Pause({ phase, muted }) { const ref = useRef(null); useEffect(() => { if (phase === 'paused') ref.current.focus(); }, [phase]); return h('section', { id: 'pause', className: 'sheet', 'aria-label': '暫停' }, h('h2', null, '水停在這裡'), h('div', { className: 'row' }, B('resume', '繼續', send('pause'), { ref }), B('mute', muted ? '開聲音' : '關聲音', send('mute'), { 'aria-pressed': muted })), h('nav', { 'aria-label': '離開' }, LINKS)); }
function End({ phase, end }) { const ref = useRef(null); useEffect(() => { if (phase !== 'done') return undefined; const t = setTimeout(() => ref.current?.focus({ preventScroll: true }), 1400); return () => clearTimeout(t); }, [phase]); return h('section', { id: 'end', className: 'sheet', 'aria-label': '這一趟' }, end && [h('h2', { key: 't' }, end.title), h('div', { key: 'l', id: 'endLines' }, end.lines.map((t) => h('p', { key: t }, t))), h('table', { key: 'r', 'aria-label': '這一趟的紀錄' }, h('tbody', null, end.rows.map(([k, v]) => h('tr', { key: k }, h('th', { scope: 'row' }, k), h('td', null, v))))), h('div', { key: 'b', className: 'row' }, B('again', '再下一次街', send('again'), { ref }))], h('nav', { 'aria-label': '其他段' }, LINKS)); }

function App({ page }) {
  const s = use(), view = useRef(null); useEffect(() => { document.body.dataset.phase = s.phase; }, [s.phase]); useEffect(() => { let on = null, gone = false; page().then((m) => m.mount(view.current, bridge)).then((t) => { if (gone) t.dispose(); else on = t; }).catch((e) => { console.error(e); bridge.set({ phase: 'failed' }); }); return () => { gone = true; on?.dispose(); }; }, [page]);
  return [h('div', { key: 'view', id: 'view', ref: view }), h(Hud, { key: 'hud', ...s }), h('p', { key: 'run', id: 'run', ref: slot('run'), 'aria-hidden': true }), h(Film, { key: 'film', ...s }), h(Skills, { key: 'skills' }), B('stop', '暫停', send('pause'), { key: 'stop' }), h(Title, { key: 'title', ...s }), h(Pause, { key: 'pause', ...s }), h(End, { key: 'end', ...s }), h('pre', { key: 'debug', id: 'debug', ref: slot('debug'), hidden: !s.debug })];
}
export function open(el, page) { const root = createRoot(el); root.render(h(App, { page })); return () => root.unmount(); }
