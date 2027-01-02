// The shell: everything on the page that is not the picture. React, without a
// build step; it mounts the simulation once, listens to the bridge, and sends
// commands back. It holds no game state and never runs per frame.
import { createElement as h, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createRoot } from 'react-dom/client';
import { makeBridge } from './bridge.js';
import { stampForm } from '../north/js/form.js';

const bridge = makeBridge({ phase: 'loading', chapter: 'north', line: null, act: '', no: false, busy: false, san: 80, late: false, halt: 'road', mind: '', rack: [], tide: '', way: false, hint: '', muted: false, shade: 'black', veiled: false, end: null, debug: false, book: null, stock: [], pay: null });
const use = () => useSyncExternalStore(bridge.hear, bridge.get), slot = bridge.slot, send = (...a) => () => bridge.send(...a);
const A = (href, text) => h('a', { href, key: href }, text), P = (id, more) => h('p', { id, ref: slot(id), ...more });
const B = (id, text, onClick, more) => h('button', { id, type: 'button', onClick, ...more }, text);
const LINKS = [A('../', '第一段：沙田到元洲仔'), A('../ebb/', '潮間，單獨一頁'), A('../shade/', '記憶殘影，單獨一頁'), A('../../', 'ProjectGO 首頁'), A('https://github.com/kttcat/ProjectGO/issues/383', '項目規格 #383'), A('https://www.openstreetmap.org/copyright', '© OpenStreetMap contributors')];

// Burnt into the tape: the van's camera first, the one on your chest after.
function Tape({ chapter }) {
  const van = chapter === 'north';
  return h('div', { id: 'tape', 'aria-hidden': true },
    h('p', { className: 'rec' }, h('i'), 'REC'), h('p', { className: 'power' }, h('span', { ref: slot('battery') }), h('span', { className: 'cell' }, h('i', { ref: slot('level') }))),
    P('speed', { hidden: !van }), P('gps', { hidden: !van }),
    h('p', { className: 'job names' }, van && h('span', null, '龍 ', h('b', { ref: slot('m0') })), van && h('span', null, '鼓 ', h('b', { ref: slot('m1') })), van && h('span', null, '馬 ', h('b', { ref: slot('m2') })), h('span', { ref: slot('mind') }), !van && h('span', { ref: slot('sea') })),
    P('stamp'), h('p', { className: 'unit' }, `LITTORAL CAM ${van ? '02' : '03'} · © OpenStreetMap contributors`));
}
// Off the tape, at the old control point.
const Post = ({ san, late }) => h('div', { id: 'camp' }, h('p', { className: 'zone' }, h('b', null, '落馬洲'), h('span', { id: 'hour', className: late ? 'on' : '', ref: slot('hour') })), h('p', { className: 'mend' }, h('span', null, 'SAN'), h('span', { className: 'track' }, h('i', { style: { width: `${san}%` } })), h('b', null, san)));
// In the ruins: two places on the rack, the mind and the sea side by side.
const Hud = ({ rack, tide, san }) => h('div', { id: 'hud' }, h('p', { id: 'rack', 'aria-label': '後架' }, [0, 1].map((i) => h('span', { key: i, className: rack[i] ? 'full' : '' }, rack[i] ?? '空位'))), h('p', { id: 'pair' }, h('span', null, `SAN ${String(san).padStart(3, '0')}`), h('span', { ref: slot('sea') })), h('p', { id: 'tide', hidden: !tide }, tide));
const Way = ({ way, hint }) => h('p', { id: 'way', hidden: !way }, h('span', { id: 'wayArrow', ref: slot('wayArrow') }, h('svg', { viewBox: '0 0 24 24', 'aria-hidden': true }, h('path', { d: 'M12 2.5 20.5 21 12 16.6 3.5 21Z', fill: 'currentColor' }))), h('span', { id: 'wayTo', ref: slot('wayTo') }), h('span', { id: 'wayLeft', ref: slot('wayLeft') }), h('b', { id: 'wayKey', hidden: !hint }, hint));
const Film = ({ line }) => h('div', { id: 'film', role: 'status', hidden: !line }, h('p', { id: 'zh', lang: 'zh-Hant' }, line?.[0]), h('p', { id: 'en', lang: 'en' }, line?.[1]));

const KEYS = [['W A S D', '開車、走路、騎車'], ['拖曳', '轉頭'], ['E', '動手、上下車'], ['Space', '手煞車'], ['C', '換鏡頭'], ['R', '回到路上'], ['Esc', '暫停']];
// What was kept from other nights. Said once, before setting out.
function Kept({ book }) { const [ask, setAsk] = useState(false); if (!book?.nights) return null; return h('p', { id: 'kept' }, h('span', null, `走過 ${book.nights} 晚，還有 ${book.lights} 盞燈${book.names.length ? `，營地有${book.names.join('、')}` : ''}。`), h('button', { type: 'button', onClick: () => { if (ask) bridge.send('forget'); setAsk(!ask); }, onBlur: () => setAsk(false) }, ask ? '真的清空？' : '清空紀錄')); }
const Title = ({ phase, book }) => h('main', { id: 'title', className: 'sheet' },
  h('h1', null, '岸川 ', h('span', null, '過北界')), h('p', { className: 'tagline', lang: 'la' }, 'A Mari Usque Ad Mare'),
  h('p', null, '夜又回到三點五十九分。公路往北開到落馬洲的舊口岸，蓋一個章，走路過三道關，再騎車進一座退潮才露出來的城。全程一鏡，不換頁。'), h('p', null, '過了口岸就不在地圖上了。字幕的兩行會開始說不一樣的話，你信哪一行，海就往哪邊走。海漲得高，人也會跟著累。'),
  h('div', { className: 'row' }, B('go', [h('span', { key: 1, className: 'when-ready' }, '上路'), h('span', { key: 2, className: 'when-loading' }, '正在鋪路')], send('start'))), h(Kept, { book }),
  h('p', { id: 'fault', role: 'alert', hidden: phase !== 'failed' }, '載入失敗。請檢查網路後重新整理；瀏覽器需要支援 WebGPU 或 WebGL 2。'),
  phase === 'ready' && h('p', { className: 'from' }, '從中途開始：', B(null, '落馬洲蓋章', send('start', 'post')), B(null, '離境大堂', send('start', 'border')), B(null, '廢墟', send('start', 'ruins')), B(null, '漲潮的街', send('start', 'tide'))),
  h('dl', { className: 'keys' }, KEYS.map(([k, t]) => h('div', { key: k }, h('dt', null, k), h('dd', null, t)))), h('p', { className: 'touch-only' }, '開車、騎車：左手轉向，右手油門和煞車。走路：左邊拖曳移動，右邊拖曳轉頭。'), h('nav', { 'aria-label': '連結' }, LINKS));

const HALT = { road: ['停在路肩', '繼續開'], line: ['停在線前', '繼續走'], street: ['停在半路', '繼續走'] };
function Pause({ phase, chapter, halt, mind, muted }) {
  const ref = useRef(null); useEffect(() => { if (phase === 'paused') ref.current.focus(); }, [phase]); const [title, on] = chapter === 'ebb' ? ['潮水也停下來了', '繼續'] : HALT[halt];
  return h('section', { id: 'pause', className: 'sheet', 'aria-label': '暫停' }, h('h2', null, title), chapter === 'border' && h('p', { id: 'state' }, mind),
    h('div', { className: 'row' }, B('resume', on, send('pause'), { ref }), B('mute', muted ? '開聲音' : '關聲音', send('mute'), { 'aria-pressed': muted }), (chapter === 'ebb' || (chapter === 'north' && halt === 'road')) && B('cam', '換鏡頭', send('swap'))), h('nav', { 'aria-label': '離開' }, LINKS));
}

const Rows = ({ label, rows }) => h('table', { 'aria-label': label }, h('tbody', null, rows.map(([name, ...cells]) => h('tr', { key: name }, h('th', { scope: 'row' }, name), cells.map((c, i) => h('td', { key: i }, c))))));
function Form({ rows }) { const ref = useRef(null); useEffect(() => { stampForm(ref.current.getContext('2d'), 960, 600, rows, true); }, [rows]); return h('canvas', { id: 'final', ref, width: 960, height: 600, role: 'img', 'aria-label': `蓋了章的北行表。${rows.map((r) => r.join('：')).join('；')}` }); }
const S = (href, text) => h('a', { href }, text);
const Sources = () => h('details', { className: 'source' }, h('summary', null, '哪些是真的'),
  h('p', null, '海過去那座城和那條街是虛構的，街廓由 OpenStreetMap 的街區旋轉、鏡射後拼成，不是任何一個真實地方。'),
  h('p', null, '地名由來是地方傳說，說法不只一種。龍躍頭見', S('https://www.amo.gov.hk/filemanager/amo/common/download-area/pamphlet/LYTHT_pamphlet.pdf', '古物古蹟辦事處小冊'), '，打鼓嶺見', S('https://www.jointpublishing.com/wp-content/uploads/2024/10/9789620452833_sample.pdf', '《新安縣志》引文'), '，落馬洲見', S('https://epaper.tkww.hk/a/202603/02/AP69a4a0b6e4b04773b069da6e.html', '報章整理的兩種說法'), '。'),
  h('p', null, '土地公祠設在村落交界，有界定領域、守護地方的作用，見', S('https://sign.hakka.gov.tw/Content/Content?NodeID=34&PageID=47128', '客家委員會'), '。石敢當「鎮風防沙、抑浪阻水」，見', S('https://tcmb.culture.tw/zh-tw/detail?indexCode=Culture_Object&id=304298', '國家文化記憶庫'), '。潮水會停在它前面，是這裡編的。'),
  h('p', null, '臺灣的戒嚴在', S('https://art.archives.gov.tw/tw/art/2159.html', '一九八七年七月十五日零時解除'), '，那天之後', S('https://www.archives.gov.tw/tw/arctw/69.html?stage=cp&dataId=5bdac5fc77a31882b261e3c1620f004c', '海岸仍有一部分管制'), '。海邊「禁止留步觀望」的牌子見', S('https://www.nmmst.gov.tw/chhtml/contenttab/220/1594/572', '國立海洋科技博物館'), '，桅杆上每天換顏色的燈號見', S('https://culture-tourism.hualien.gov.tw/review_dt.php?id=24', '花蓮縣文化局的口述紀錄'), '。'));
// Counting, and then the camp. Nobody has to: the night is over either way.
const Pay = ({ pay }) => pay && h('div', { id: 'pay' }, h('h3', null, '這一晚'), h('table', { 'aria-label': '這一晚的結算' }, h('tbody', null, pay.rows.map(([t, n]) => h('tr', { key: t }, h('th', { scope: 'row' }, t), h('td', null, `＋${n}`))), h('tr', { className: 'sum' }, h('th', { scope: 'row' }, '一共'), h('td', null, `${pay.sum} 盞燈`)))), !pay.kept && h('p', null, '這個瀏覽器裡有比較新的紀錄，這一晚不會寫進去。'));
const Stock = ({ book, stock }) => book && h('div', { id: 'stock' }, h('h3', null, '留在營地的 ', h('span', { role: 'status' }, `還有 ${book.lights} 盞燈`)), h('ul', null, stock.map((g) => h('li', { key: g.id }, h('button', { type: 'button', 'aria-disabled': !!g.why, onClick: () => !g.why && bridge.send('buy', g.id) }, h('b', null, g.name, h('i', { 'aria-label': `第 ${g.n} 級，共 ${g.of} 級` }, '●'.repeat(g.n) + '○'.repeat(g.of - g.n))), h('span', null, g.does), h('em', null, g.why || `${g.cost} 盞`))))));
function End({ phase, end, pay, book, stock }) {
  const ref = useRef(null); useEffect(() => { if (phase !== 'done') return undefined; const t = setTimeout(() => ref.current?.focus({ preventScroll: true }), 1400); return () => clearTimeout(t); }, [phase]);
  return h('section', { id: 'end', className: 'sheet', 'aria-label': '夜晚' }, end && [h('h2', { key: 't' }, end.title), h('div', { key: 'l', id: 'endLines' }, end.lines.map((t) => h('p', { key: t }, t))), h('p', { key: 's', id: 'endSan' }, end.tally), h('div', { key: 'k', className: 'ledger' }, h(Pay, { pay }), h(Stock, { book, stock })), h('div', { key: 'r', className: 'row' }, B('again', '從吐露港再走一趟', send('again'), { ref }), B(null, '明天再下去一次', send('again', 'camp'))),
    h('div', { key: 'n', className: 'night' }, end.road && h(Form, { rows: end.road }), h('div', null, end.cross && h(Rows, { label: '三道關，信了哪一行，怎麼過去的', rows: end.cross }), h(Rows, { label: '守邊界的兩位', rows: end.guards })))], h(Sources), h('nav', { 'aria-label': '其他段' }, LINKS));
}

const hold = (dir, label, text, cls) => h('button', { type: 'button', 'data-hold': dir, 'aria-label': label, className: cls }, text);
function App({ trip }) {
  const s = use(), view = useRef(null); useLayoutEffect(() => { Object.assign(document.body.dataset, { phase: s.phase, chapter: s.chapter, shade: s.shade, veiled: s.veiled ? 'yes' : 'no' }); }, [s.phase, s.chapter, s.shade, s.veiled]);
  useEffect(() => { let on = null, gone = false; trip().then((m) => m.mount(view.current, bridge)).then((t) => { if (gone) t.dispose(); else on = t; }).catch((e) => { console.error(e); bridge.set({ phase: 'failed' }); }); return () => { gone = true; on?.dispose(); }; }, [trip]);
  return [h('div', { key: 'view', id: 'view', ref: view }), h('div', { key: 'veil', id: 'veil', ref: slot('veil'), 'aria-hidden': true }), s.chapter === 'ebb' && h(Way, { key: 'way', ...s }), s.chapter === 'ebb' ? h(Hud, { key: 'hud', ...s }) : h(Tape, { key: 'tape', ...s }), s.chapter === 'north' && h(Post, { key: 'post', ...s }), h('div', { key: 'lid', id: 'lid', 'aria-hidden': true }), h('div', { key: 'blink', id: 'blink', ref: slot('blink'), 'aria-hidden': true }), h(Film, { key: 'film', ...s }),
    h('button', { key: 'act', id: 'act', type: 'button', hidden: !s.act, className: `${s.no ? 'no' : ''} ${s.busy ? 'busy' : ''}`, onClick: send('act') }, h('i', { id: 'actBar', ref: slot('actBar') }), h('span', null, s.act), h('kbd', null, 'E')),
    h(Title, { key: 'title', ...s }), h(Pause, { key: 'pause', ...s }), h(End, { key: 'end', ...s }),
    h('div', { key: 'pads', id: 'pads' }, h('div', null, hold('left', '左轉', '◀'), hold('right', '右轉', '▶')), h('div', null, hold('brake', '煞車', '煞'), hold('gas', '油門', '油', 'gas')), h('div', { className: 'top' }, B('cam2', '鏡頭', send('swap')), B('stop', '暫停', send('pause')))), h('pre', { key: 'debug', id: 'debug', ref: slot('debug'), hidden: !s.debug })];
}

// trip: () => import('./trip.js'). The shell is up before the picture is.
export function open(el, trip) { const root = createRoot(el); root.render(h(App, { trip })); return () => root.unmount(); }
