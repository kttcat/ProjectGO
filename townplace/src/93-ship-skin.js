// 93-ship-skin: how the ocean line's pages look. Comic panels (ink line,
// white gutter, printed dots), sugared colours, a gilt shell in the corner.
// Strings only: CSS and small drawings, no layout logic and no rules.
// Sizes are for a thumb first: nothing you press is under 48 px, the
// things you press most are 72 px or more, and words start at 15 px.

// --- palette ---
// ink on any of these passes 4.5:1; white on them does not, so never use it
export const TONE = { rose: '#f7cdd2', mint: '#c3e6d8', sky: '#bcdcf0', butter: '#fbe3a1', lilac: '#d9cdee' };
export const TONES = Object.values(TONE);
const INK = '#17182b', GILT = '#b8863b', GOLD = '#e7c36a';

// --- ornament ---
// One shell scroll, drawn for the top left; CSS turns it for the others.
export const ROCAILLE = `<svg viewBox="0 0 64 64" aria-hidden="true"><g fill="none" stroke="${INK}" stroke-width="5.4" stroke-linecap="round"><path d="M6 60C4 34 10 12 34 8c12-2 20 4 18 11-2 6-11 6-12 0"/><path d="M8 40c10-2 17-9 19-20M6 52c8 0 13-3 17-9"/><path d="M34 8C44 3 54 3 61 6"/></g><g fill="none" stroke="${GOLD}" stroke-width="2.6" stroke-linecap="round"><path d="M6 60C4 34 10 12 34 8c12-2 20 4 18 11-2 6-11 6-12 0"/><path d="M8 40c10-2 17-9 19-20M6 52c8 0 13-3 17-9"/><path d="M34 8C44 3 54 3 61 6"/></g><circle cx="11" cy="13" r="5" fill="#fffaf5" stroke="${INK}" stroke-width="2"/></svg>`;

// --- pictures for the recipe book and the buttons ---
const svg = (box, body) => `<svg viewBox="0 0 ${box}" aria-hidden="true"><g stroke="${INK}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round">${body}</g></svg>`;
// A covered bowl, still warm: the one card in the book that the player wrote.
export const LATE_ART = svg('96 84', '<path d="M38 20c0-7 6-6 5-13M50 18c0-7 6-6 5-13M62 20c0-7 6-6 5-13" fill="none"/><path d="M14 46h68c-2 20-14 32-34 32S16 66 14 46Z" fill="#bcdcf0"/><path d="M18 45c3-12 15-18 30-18s27 6 30 18Z" fill="#fffaf5"/><path d="M42 27c0-5 12-5 12 0" fill="#f7cdd2"/><path d="M8 46h80" stroke-width="5"/><path d="M26 60c8 6 36 6 44 0" fill="none" stroke="#ec7f95"/>');
const eye = (x, y, r = 3.4) => `<circle cx="${x}" cy="${y}" r="${r + 1.6}" fill="#fff" stroke-width="2"/><circle cx="${x}" cy="${y}" r="${r * 0.55}" fill="${INK}" stroke="none"/>`;
const SPOTS = (c, list) => list.map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${c}" stroke="none"/>`).join('');
const FISH_ART = {
  grouper: `<path d="M24 46c10-20 40-26 62-12 9 6 14 12 16 16-6 9-16 17-30 19-22 3-40-6-48-23Z" fill="#d07f52"/><path d="M26 46 8 32c0 10 0 20-1 30Z" fill="#b5643c"/><path d="M46 28c8-12 26-13 38-2l-4 6c-12-4-22-4-34-4Z" fill="#b5643c"/><path d="M62 54c-6 4-8 10-7 16 7-1 12-6 14-13Z" fill="#b5643c"/><path d="M84 62c6-1 11-3 15-7" fill="none"/>${SPOTS('#8e4528', [[46, 42, 3], [56, 36, 2.6], [58, 48, 3.2], [69, 42, 2.8], [43, 54, 2.4], [72, 56, 2.6]])}${eye(88, 44)}`,
  squid: `<path d="M14 46c14-18 38-22 56-15v30c-18 7-42 3-56-15Z" fill="#f0bfb8"/><path d="M14 46 30 24c6 2 8 6 9 11M14 46l16 22c6-2 8-6 9-11" fill="#e3a49c"/><path d="M70 33c10-2 17 3 17 13s-7 15-17 13Z" fill="#f7d6d0"/><path d="M86 38c10-6 15-3 22-8M87 43c9-2 14 2 22-1M87 48c9 2 14-1 22 3M86 54c9 5 14 4 21 10" fill="none"/><path d="M86 38c10-6 15-3 22-8M87 43c9-2 14 2 22-1M87 48c9 2 14-1 22 3M86 54c9 5 14 4 21 10" fill="none" stroke="#e3a49c" stroke-width="2"/>${SPOTS('#c97f7c', [[34, 44, 2.4], [44, 50, 2], [52, 40, 2.4], [60, 50, 1.8]])}${eye(78, 42, 3)}`,
  bream: `<path d="M26 47c8-24 34-34 54-22 12 7 20 15 23 22-7 10-16 18-29 21-22 4-40-4-48-21Z" fill="#dcd6b2"/><path d="M28 47 9 31l6 16-7 16Z" fill="#f2c94c"/><path d="M42 29c8-15 26-18 40-7l-5 7c-12-4-23-3-35 0Z" fill="#a9a47c"/><path d="M58 66c0 7-4 11-10 13-1-6 0-11 3-15Z" fill="#f2c94c"/><path d="M68 50c-6 3-8 8-7 13 6-1 10-5 12-10Z" fill="#f2c94c"/><path d="M38 42h34M37 49h26M41 56h20" fill="none" stroke="#a9a47c" stroke-width="2"/><path d="M90 57c4-1 7-3 10-6" fill="none"/>${eye(89, 42)}`,
  threadfin: `<path d="M22 46c16-14 52-18 78-4 3 2 4 5 3 7-18 16-62 17-81-3Z" fill="#bccbd0"/><path d="M24 46 6 30l4 16-5 16Z" fill="#8fa4aa"/><path d="M52 35c3-9 10-12 17-11l-4 11ZM78 35c2-6 7-8 12-7l-4 9Z" fill="#8fa4aa"/><path d="M84 55c-3 8-9 14-17 17M80 56c-5 7-11 10-19 11M87 55c0 8-4 15-11 20" fill="none"/><path d="M34 45c18-5 40-6 54-3" fill="none" stroke="#8fa4aa" stroke-width="2"/><path d="M92 53c4 0 7-1 10-3" fill="none"/>${eye(93, 43, 3)}`,
  rabbit: `<path d="M28 47c6-18 28-27 48-18 12 5 20 12 24 18-5 9-13 16-25 19-21 4-39-3-47-19Z" fill="#a9a870"/><path d="M30 47 14 36l3 11-4 12Z" fill="#8b8a5c"/><path d="M38 31l2-10 6 6 3-10 7 8 4-10 7 9 6-8 4 11 7-3-2 10" fill="#8b8a5c"/><path d="M44 62l1 10 7-7 3 9 7-8 4 8 6-10" fill="#8b8a5c"/>${SPOTS('#ece9b4', [[44, 42, 2], [54, 37, 2], [64, 42, 2], [50, 50, 2], [60, 54, 2], [70, 50, 2], [40, 51, 1.7], [74, 40, 1.7]])}<path d="M92 54c3-1 5-2 7-5" fill="none"/>${eye(86, 43, 3)}`,
};
const SIDE_ART = {
  plain: '<path d="M8 20c0-6 5-5 4-11M16 20c0-6 5-5 4-11M24 20c0-6 5-5 4-11" fill="none"/>',
  'sheko.0': '<circle cx="18" cy="20" r="12" fill="#e86a5e"/><path d="M18 9c-3-3-7-3-9-1 3 1 5 3 9 4 4-1 6-3 9-4-2-2-6-2-9 1Z" fill="#6fae7c"/>',
  'sheko.1': '<path d="M8 10h20l-2 20H10Z" fill="#6fb1cf"/><path d="M6 6h24v6H6Z" fill="#fffaf5"/><path d="M14 9h.1M18 9h.1M22 9h.1M13 20h10" fill="none"/>',
  'sheko.2': '<path d="M5 20c0-7 8-7 9-2 2-9 12-8 11 0 6-2 9 4 5 8-6 6-25 6-25-6Z" fill="#edc15a"/><path d="M12 24c3 1 5 1 8 0" fill="none"/>',
  'sheko.3': '<path d="M12 32 17 12M19 32l-1-20M25 32 20 12" fill="none" stroke-width="7"/><path d="M12 32 17 12M19 32l-1-20M25 32 20 12" fill="none" stroke="#86bf97" stroke-width="3"/><path d="M12 8c2 2 3 4 5 5M25 6c-2 2-4 4-6 7" fill="none"/>',
  'mawan.0': '<path d="M5 28h27c-3-9-8-16-13-16S8 19 5 28Z" fill="#fffaf5"/><path d="M14 22h.1M20 18h.1M24 24h.1M18 25h.1" fill="none"/>',
  'mawan.1': '<path d="M7 14h22v9c0 5-4 9-11 9S7 28 7 23Z" fill="#c98a5b"/><path d="M5 12c4-7 9-3 13-7 3 4 9 1 13 7Z" fill="#6fae7c"/>',
  'mawan.2': '<path d="M9 12h18l3 8c0 7-5 12-12 12S6 27 6 20Z" fill="#a7685e"/><path d="M8 7h20v6H8Z" fill="#fffaf5"/><path d="M13 22c3-3 8-3 10 0" fill="none"/>',
  'mawan.3': '<path d="M4 20C8 8 28 8 32 20 28 32 8 32 4 20Z" fill="#f2d65a"/><path d="M18 12v16M10 15l16 10M26 15 10 25" fill="none" stroke-width="1.8"/>',
};
const PLATE = `<ellipse cx="60" cy="76" rx="52" ry="12" fill="${GOLD}"/><ellipse cx="60" cy="73" rx="52" ry="12" fill="#fffaf5"/><ellipse cx="60" cy="73" rx="40" ry="8" fill="none" stroke="#f2a9b4" stroke-width="2"/>`;
// The dish, or only its shadow while nobody has cooked it.
export const dishArt = (fish, way) => svg('120 92', `${PLATE}<g transform="translate(5 2)">${FISH_ART[fish]}</g><g transform="translate(${way === 'plain' ? '44 -6' : '2 50'}) scale(${way === 'plain' ? 1 : 1.05})">${SIDE_ART[way]}</g>`);
export const fishArt = (fish) => svg('116 92', FISH_ART[fish]);
export const ICON = {
  menu: svg('40 40', '<path d="M6 12h28M6 20h28M6 28h28" fill="none" stroke-width="5"/>'),
  close: svg('40 40', '<path d="M10 10 30 30M30 10 10 30" fill="none" stroke-width="5.5"/>'),
  back: svg('40 40', '<path d="M24 8 11 20l13 12M12 20h22" fill="none" stroke-width="5"/>'),
  radio: svg('48 48', `<path d="M12 18 34 6" fill="none"/><path d="M5 18h38v23H5Z" fill="${TONE.mint}"/><circle cx="17" cy="29.5" r="7.5" fill="#fffaf5"/><path d="M14 27h6M14 31.500h6" fill="none" stroke-width="2"/><path d="M29 25h9" fill="none"/><circle cx="33.500" cy="34" r="3.200" fill="${GOLD}"/>`),
  book: svg('48 48', `<path d="M24 12C18 7 10 7 5 9v30c6-2 13-2 19 3 6-5 13-5 19-3V9c-5-2-13-2-19 3Z" fill="${TONE.butter}"/><path d="M24 12v30M11 17c3-1 6 0 8 1M11 24c3-1 6 0 8 1M29 18c2-1 5-2 8-1M29 25c2-1 5-2 8-1" fill="none" stroke-width="2.400"/>`),
  log: svg('48 48', `<path d="M10 6h28v36H10Z" fill="#fffaf5"/><path d="M16 15h16M16 22h16M16 29h9" fill="none" stroke-width="2.600"/><circle cx="31" cy="33" r="5.500" fill="#ec7f95"/>`),
  on: svg('48 48', '<path d="M6 19h8l11-9v28l-11-9H6Z" fill="#fffaf5"/><path d="M31 17c4 4 4 10 0 14M36 11c8 7 8 19 0 26" fill="none"/>'),
  off: svg('48 48', '<path d="M6 19h8l11-9v28l-11-9H6Z" fill="#fffaf5"/><path d="M32 18l10 12M42 18 32 30" fill="none"/>'),
  home: svg('48 48', `<path d="M10 22v18h28V22" fill="#fffaf5"/><path d="M4 24 24 7l20 17" fill="#ec7f95"/><path d="M20 40V28h8v12" fill="${TONE.butter}"/>`),
  crew: svg('48 48', `<circle cx="17" cy="17" r="7.500" fill="${TONE.butter}"/><circle cx="33" cy="20" r="6.500" fill="${TONE.sky}"/><path d="M4 41c1-10 6-14 13-14s11 4 12 9c4-6 14-4 15 5Z" fill="${TONE.rose}"/>`),
};

// Chinese may break inside a word. When every phrase fits on a line of n
// characters, break at the commas instead; when one does not, leave it alone.
export const neat = (text, n) => (text && text.split(/[，。！？：；、…—（）「」\s]/).every((p) => p.length <= n) ? 'neat' : '');

// --- CSS ---
const DOTS = (c, s = 9, r = 1.7) => `radial-gradient(circle at 50% 50%, ${c} ${r}px, transparent ${r + 0.6}px) 0 0 / ${s}px ${s}px`;
export const CSS = `
body.ship { background:#101426; }
body.ship > #hud, body.ship > #sea-doors, body.ship > #console, body.ship > #event-banner { display:none !important; }
#ship { --ink:${INK}; --paper:#fffaf5; --rose:${TONE.rose}; --deep:#ec7f95; --mint:${TONE.mint}; --sky:${TONE.sky}; --butter:${TONE.butter}; --lilac:${TONE.lilac}; --gilt:${GILT}; --gold:${GOLD};
  --e:max(14px, env(safe-area-inset-left)); --r:max(14px, env(safe-area-inset-right)); --t:max(14px, env(safe-area-inset-top)); --b:max(16px, env(safe-area-inset-bottom)); --say:22px;
  position:fixed; inset:0; overflow:hidden; color:var(--ink); font-family:"PingFang TC","Noto Sans TC","Noto Sans CJK TC","Microsoft JhengHei",system-ui,sans-serif; font-size:17px; line-height:1.5; touch-action:none; cursor:grab; }
#ship canvas { position:absolute; inset:0; width:100%; height:100%; display:block; }
:where(#ship) :where(button) { font:inherit; color:inherit; cursor:pointer; touch-action:manipulation; -webkit-tap-highlight-color:transparent; margin:0; }
#ship [hidden] { display:none !important; }
#ship :focus-visible { outline:4px solid var(--ink); outline-offset:3px; box-shadow:0 0 0 3px var(--paper), 0 0 0 9px var(--gold); }
#ship svg { display:block; width:100%; height:100%; }
.s-shell { position:absolute; inset:0; pointer-events:none; }
.s-level { display:contents; } .s-shell > :not(.s-level), .s-level > * { pointer-events:auto; } .s-level > div:not([class]) { pointer-events:none; } .s-act, .s-lean { pointer-events:none; } .s-act > *, .s-lean > * { pointer-events:auto; }

/* the panel: ink, white gutter, a thin gilt line inside */
.f { position:relative; box-sizing:border-box; background:var(--c, var(--paper)); border:3px solid var(--ink); box-shadow:inset 0 0 0 4px var(--paper), inset 0 0 0 5.5px var(--gilt); }
.f.dots { background:${DOTS('rgba(255,255,255,.62)')}, var(--c, var(--paper)); }
.roc { position:absolute; width:46px; height:46px; left:-9px; top:-9px; pointer-events:none; z-index:1; }
.roc.tr { left:auto; right:-9px; transform:scaleX(-1); } .roc.bl { top:auto; bottom:-9px; transform:scaleY(-1); } .roc.br { left:auto; top:auto; right:-9px; bottom:-9px; transform:scale(-1); }
.ic { display:block; flex:none; width:40px; height:40px; }

/* buttons */
.b { position:relative; display:flex; align-items:center; justify-content:center; gap:10px; min-height:56px; min-width:56px; padding:10px 18px; box-sizing:border-box; background:var(--c, var(--paper)); border:3px solid var(--ink); box-shadow:inset 0 0 0 3px rgba(255,255,255,.85), 0 5px 0 var(--ink); font-size:19px; font-weight:800; line-height:1.2; text-align:center; text-decoration:none; color:var(--ink); transition:transform .08s, box-shadow .08s; }
.b small { display:block; font-size:15px; font-weight:600; line-height:1.3; margin-top:3px; }
.b.main { --c:var(--deep); min-height:76px; font-size:26px; font-weight:900; letter-spacing:.04em; }
.b.main small { letter-spacing:0; }
.b:active, .b.on { transform:translateY(4px); box-shadow:inset 0 0 0 3px rgba(255,255,255,.85), 0 1px 0 var(--ink); }
.b:disabled { background:#e9e4e6; color:#4b4a5c; cursor:default; }
@media (hover:hover) { .b:hover:not(:disabled) { background-image:linear-gradient(rgba(255,255,255,.35), rgba(255,255,255,.35)); } }

/* while you play */
.s-top { position:absolute; left:var(--e); right:var(--r); top:var(--t); display:flex; gap:10px; align-items:flex-start; justify-content:space-between; pointer-events:none; }
.s-top > * { pointer-events:auto; }
.s-left { display:flex; flex-direction:column; align-items:flex-start; max-width:min(560px, 74vw); }
.s-place { background:var(--ink); color:var(--paper); font-weight:800; font-size:15px; line-height:1.3; padding:5px 12px 6px; }
.s-goal { padding:9px 16px 10px; margin-top:-3px; font-size:20px; line-height:1.35; font-weight:800; text-wrap:balance; }
.s-errand { --c:var(--rose); display:flex; align-items:center; gap:9px; margin-top:-3px; padding:7px 14px 8px 9px; font-size:17px; line-height:1.3; font-weight:700; }
.s-errand b { flex:none; display:grid; place-items:center; width:28px; height:28px; border-radius:50%; background:var(--paper); border:2.5px solid var(--ink); font-size:15px; line-height:1; }
.s-right { display:flex; flex-direction:column; align-items:flex-end; gap:8px; }
.s-menu { width:74px; min-height:68px; padding:0; flex-direction:column; gap:0; font-size:15px; --c:var(--butter); } .s-menu .ic { width:30px; height:26px; }
.s-san { display:flex; align-items:center; gap:7px; padding:4px 9px; background:var(--paper); border:3px solid var(--ink); font-size:15px; font-weight:800; line-height:1.3; white-space:nowrap; font-variant-numeric:tabular-nums; }
.s-san i { display:block; width:44px; height:12px; border:2px solid var(--ink); background:linear-gradient(var(--deep),var(--deep)) left/calc(var(--v) * 1%) 100% no-repeat #fff; }
.s-act { position:absolute; right:var(--r); bottom:calc(var(--b) + 4px); display:flex; flex-direction:column; align-items:flex-end; gap:14px; }
.s-main { min-width:132px; max-width:min(230px, 58vw); min-height:92px; padding:12px 20px; }
.s-main .gauge { position:absolute; left:-3px; right:-3px; top:-22px; height:14px; border:3px solid var(--ink); background:linear-gradient(90deg,var(--gc,#fffaf5),var(--gc,#fffaf5)) left/calc(var(--g,0) * 100%) 100% no-repeat var(--ink); opacity:var(--go,0); }
.s-side { min-height:60px; font-size:19px; }
.s-lean { position:absolute; bottom:calc(var(--b) + 4px); left:var(--e); display:flex; gap:12px; }
.s-lean .b { width:92px; min-height:92px; padding:0; font-size:22px; --c:var(--sky); }
.s-lean .b.hot { --c:var(--butter); animation:s-nudge .7s steps(4) infinite alternate; }
@keyframes s-nudge { to { background-color:#fffaf5; } }

/* which key, which drag */
.s-level > .s-keys { pointer-events:none; } .s-keys { position:absolute; left:var(--e); bottom:calc(var(--b) + 4px); } .s-keys.f { display:flex; flex-direction:column; align-items:flex-start; gap:11px; padding:14px 16px 15px; font-size:17px; font-weight:800; line-height:1.3; animation:s-in .18s ease-out both; }
.s-keys kbd { display:grid; place-items:center; box-sizing:border-box; min-width:38px; height:38px; padding:0 6px; font:inherit; font-size:18px; font-weight:900; line-height:1; background:#fff; border:2.5px solid var(--ink); border-radius:7px; box-shadow:0 3px 0 var(--ink); } .s-keys kbd.hot { background:var(--deep); animation:s-press .5s steps(2) infinite; }
@keyframes s-press { 50% { transform:translateY(3px); box-shadow:0 0 0 var(--ink); } }
.s-keys .pad { display:grid; gap:6px 5px; grid-template-areas:". w ." "a s d"; } .s-keys .rows { display:flex; flex-direction:column; gap:9px; } .s-keys .row, .s-keys .caps { display:flex; align-items:center; gap:9px; } .s-keys .caps { gap:5px; } .s-keys .row { white-space:nowrap; }
.s-keys.touch { inset:0; } .ghost { position:absolute; width:124px; text-align:center; } .ghost.l { left:calc(var(--e) + 14px); bottom:calc(var(--b) + 8px); } .ghost.r { right:calc(var(--r) + 14px); top:max(44% - 170px, var(--t) + 134px); } /* between the top panels and the names at the edge */
.ghost i { position:relative; display:block; box-sizing:border-box; width:96px; height:96px; margin:0 auto 8px; border:3px dashed rgba(255,250,245,.95); border-radius:50%; background:rgba(23,24,43,.3); } .ghost i b { position:absolute; left:50%; top:50%; width:42px; height:42px; margin:-21px; box-sizing:border-box; border:3px solid var(--ink); border-radius:50%; background:var(--butter); animation:s-drag 1.9s ease-in-out infinite; } .ghost.l i b { animation-name:s-drag-up; }
.ghost span { display:inline-block; padding:3px 11px 4px; background:var(--ink); color:var(--paper); font-size:16px; font-weight:800; line-height:1.3; white-space:nowrap; }
@keyframes s-drag { 0%, 15% { transform:translateX(-24px); } 50%, 65% { transform:translateX(24px); } 100% { transform:translateX(-24px); } } @keyframes s-drag-up { 0%, 20% { transform:none; } 55%, 80% { transform:translateY(-26px); } 100% { transform:none; } }
.s-sub { position:absolute; left:50%; bottom:calc(var(--b) + 26px); transform:translateX(-50%); width:max-content; max-width:min(720px, calc(100vw - 560px)); box-sizing:border-box; padding:13px 22px 14px; font-size:28px; line-height:1.4; font-weight:800; text-align:center; text-wrap:balance; pointer-events:none; animation:s-in .18s ease-out both; }
.s-sub.who { display:flex; align-items:center; gap:14px; text-align:left; padding:8px 20px 9px 10px; } .s-sub.who .bust { flex:none; width:88px; height:88px; } .s-sub.who b { display:block; font-size:16px; color:#8c2440; } .s-sub.who span { display:block; }

.neat { word-break:keep-all; } /* see neat() */

/* drawn over the picture, moved every frame (85) */
.s-pins { position:absolute; inset:0; pointer-events:none; overflow:hidden; isolation:isolate; }
.s-stick { position:absolute; width:124px; height:124px; margin:-62px; border:3px solid rgba(255,250,245,.85); border-radius:50%; pointer-events:none; background:rgba(23,24,43,.22); }
.s-stick b { position:absolute; left:50%; top:50%; width:54px; height:54px; margin:-27px; border-radius:50%; background:var(--rose); border:3px solid var(--ink); box-sizing:border-box; }
.s-float { position:absolute; left:0; top:0; pointer-events:none; will-change:transform; } .s-float:has(.s-say) { z-index:1; } /* talk goes over place names */
.s-say { transform:translate(-50%, calc(-100% - 14px)); position:absolute; width:max-content; max-width:min(330px, 72vw); box-sizing:border-box; background:#fffdf8; border:3px solid var(--ink); border-radius:20px 24px 22px 26px / 24px 20px 26px 22px; padding:9px 17px 11px; font-size:20px; line-height:1.4; font-weight:700; }
.s-say::after { content:""; position:absolute; left:calc(50% - 8px); bottom:-11px; width:15px; height:15px; background:inherit; border:solid var(--ink); border-width:0 3px 3px 0; transform:rotate(45deg) skew(12deg,12deg); }
.s-say em { display:block; font-style:normal; font-size:15px; font-weight:800; color:#8c2440; }
.s-num { position:absolute; transform:translate(-50%,-100%) rotate(-5deg); width:46px; height:46px; display:grid; place-items:center; box-sizing:border-box; font-size:27px; line-height:1; font-weight:900; background:var(--butter); border:3px solid var(--ink); border-radius:50%; }
.s-way { position:absolute; transform:translate(-50%,-100%); font-size:18px; font-weight:800; line-height:1.35; background:var(--butter); border:3px solid var(--ink); padding:4px 13px 5px; white-space:nowrap; }
.s-way::after { content:""; position:absolute; left:calc(50% - 8px); top:100%; border:8px solid transparent; border-top:10px solid var(--ink); border-bottom:0; }
.s-way.off::after { display:none; }
.s-way.rose { background:var(--rose); } .s-way.mint { background:var(--mint); }
.s-fx { position:absolute; transform:translate(-50%,-50%) rotate(var(--a)); font-size:clamp(64px, 16vmin, 132px); line-height:1; font-weight:900; letter-spacing:-.04em; white-space:nowrap; color:var(--c); -webkit-text-stroke:.16em var(--ink); paint-order:stroke fill; animation:s-pop .82s steps(9) both; }
@keyframes s-pop { 0% { opacity:0; scale:.4; } 14% { opacity:1; scale:1.14; } 26% { scale:1; } 78% { opacity:1; scale:1.02; } 100% { opacity:0; scale:1.08; } }
@keyframes s-in { from { translate:0 12px; opacity:0; } }
.s-stamp { position:absolute; left:50%; top:40%; padding:12px 26px; border:6px solid #b3261e; color:#b3261e; font-size:44px; font-weight:900; white-space:nowrap; transform:translate(-50%,-50%) rotate(-11deg); animation:s-stamp .24s steps(3) both; background:rgba(255,250,245,.72); pointer-events:none; }
@keyframes s-stamp { from { scale:2.4; opacity:0; } }

/* a question */
.s-veil { position:absolute; inset:0; display:grid; grid-template:minmax(0, 1fr) / minmax(0, 1fr); place-items:end center; padding:calc(var(--t) + 6px) var(--r) calc(var(--b) + 6px) var(--e); cursor:default; }
.s-veil.mid { place-items:center; background:rgba(23,24,43,.5); }
.s-card { width:min(540px, 100%); max-height:100%; display:flex; flex-direction:column; box-sizing:border-box; padding:0; animation:s-in .22s ease-out both; }
.s-card .in { overflow-y:auto; touch-action:pan-y; overscroll-behavior:contain; padding:20px 22px 6px; margin:6px; }
.s-card h2 { margin:0 0 8px; font-size:26px; line-height:1.3; font-weight:900; text-wrap:balance; }
.s-card p { margin:0 0 12px; font-size:18px; font-weight:600; line-height:1.55; text-wrap:pretty; }
.s-card .fine { font-size:15px; font-weight:500; color:#45445a; }
.s-btns { flex:none; display:flex; flex-wrap:wrap; gap:14px 12px; padding:12px 20px 22px; }
.s-btns .b { flex:1 1 38%; min-height:68px; font-size:21px; flex-direction:column; gap:0; } .s-btns .b.main { min-height:72px; font-size:22px; } .s-btns.stack .b { flex-basis:100%; align-items:flex-start; text-align:left; }
.s-btns .b.hue { padding-left:42px; } .s-btns .b.hue i { position:absolute; left:3px; top:3px; bottom:3px; width:26px; border-right:3px solid var(--ink); background:var(--k); }
.s-letter { margin:4px 0 14px; padding:18px 20px 16px; background:#fffdf8 linear-gradient(var(--rose),var(--rose)) 0 0/8px 100% no-repeat; border:3px solid var(--ink); font-size:21px; line-height:1.6; font-weight:600; overflow-wrap:anywhere; } .s-letter cite { display:block; margin-top:8px; font-style:normal; font-size:15px; text-align:right; }
.s-card a:not(.b) { color:#8c2440; font-weight:800; text-underline-offset:4px; display:flex; align-items:center; min-height:48px; }
.s-knots { display:block; width:min(330px, 100%) !important; height:auto !important; margin:2px auto 8px; } .s-knots text { font-size:14px; font-weight:800; text-anchor:middle; dominant-baseline:central; fill:var(--ink); }
.s-form { border-top:2.5px solid var(--ink); margin:10px 0 0; } .s-form div { display:flex; justify-content:space-between; align-items:center; gap:10px; min-height:52px; border-bottom:2px solid rgba(23,24,43,.3); } .s-form dt { font-size:17px; } .s-form dd { margin:0; font-weight:800; font-size:19px; }
.s-step { display:flex; align-items:center; gap:8px; } .s-form .s-step button { width:60px; height:60px; margin:7px 0; background:var(--sky); border:3px solid var(--ink); font-size:30px; font-weight:900; line-height:1; } .s-step output { min-width:56px; text-align:center; font-size:34px; font-weight:900; }
.s-log { list-style:none; margin:8px 0 0; padding:0; border-top:2.5px solid var(--ink); } .s-log li { padding:10px 0; border-bottom:2px solid rgba(23,24,43,.3); font-size:17px; } .s-log b { display:block; text-wrap:balance; } .s-log .no { color:#8c2440; }

/* first page: the ship keeps the middle of the sheet */
.s-cover { position:absolute; inset:0; display:flex; flex-direction:column; align-items:flex-start; padding:calc(var(--t) + 4px) var(--r) calc(var(--b) + 8px) var(--e); cursor:default; outline:none !important; box-shadow:none !important; pointer-events:none !important; } .s-cover .b, .s-cover .f { pointer-events:auto; }
.s-tab { background:var(--butter); border:3px solid var(--ink); padding:6px 14px 8px; font-weight:900; font-size:22px; line-height:1.15; } .s-tab span { display:block; font-size:15px; font-weight:700; }
.s-title { margin:22px 0 auto; font-size:clamp(72px, 22.5vmin, 176px); line-height:.94; font-weight:900; letter-spacing:-.03em; color:var(--paper); -webkit-text-stroke:.13em var(--ink); paint-order:stroke fill; }
.s-title small { display:block; margin-bottom:.1em; font-size:.3em; letter-spacing:0; line-height:1.3; color:var(--butter); -webkit-text-stroke:.26em var(--ink); }
.s-dock { width:min(600px, 100%); display:grid; gap:16px; }
.s-hail { --c:var(--mint); display:flex; align-items:center; gap:14px; padding:8px 18px 8px 9px; } .s-hail .bust { flex:none; width:96px; height:96px; } .s-hail p { margin:0; font-size:20px; line-height:1.4; font-weight:800; text-wrap:balance; } .s-hail b { display:block; font-size:15px; font-weight:700; }
.s-go { display:flex; gap:16px 12px; flex-wrap:wrap; } .s-go .main { flex:1 1 100%; min-height:100px; font-size:44px; } .s-go .main small { font-size:18px; } .s-go .b:not(.main) { flex:1 1 22%; flex-direction:column; gap:3px; min-height:88px; padding:8px 4px; font-size:18px; } .s-go .b small { margin-top:0; }
.s-credit { margin:0; align-self:start; justify-self:start; padding:5px 11px 6px; background:rgba(255,250,245,.92); font-size:14px; line-height:1.45; font-weight:600; } .s-credit a { color:#8c2440; font-weight:800; text-underline-offset:3px; display:inline-block; padding:3px 0; } .s-body .s-credit { margin:18px auto 0; width:max-content; max-width:100%; box-sizing:border-box; } .s-cover .s-credit { pointer-events:auto; }

/* portraits */
.bust, .full { position:relative; overflow:hidden; display:block; } .bust { background:${DOTS('rgba(255,255,255,.6)', 8, 1.5)}, var(--c, var(--sky)); border:3px solid var(--ink); box-sizing:border-box; }
.bust img { position:absolute; inset:0; width:100%; height:100%; object-fit:cover; } .full img { position:absolute; inset:0; width:100%; height:100%; object-fit:contain; object-position:50% 100%; }
.bust img, .full img { animation:s-in .25s ease-out both; }

/* pages: crew, recipes, radio, and the contents of the lot */
.s-page { position:absolute; inset:0; display:flex; flex-direction:column; cursor:default; background:${DOTS('rgba(23,24,43,.07)', 12, 2)}, var(--c, var(--rose)); animation:s-turn .16s steps(4) both; }
@keyframes s-turn { from { clip-path:inset(0 100% 0 0); } to { clip-path:inset(0); } }
.s-head { flex:none; display:flex; align-items:center; gap:14px; padding:var(--t) var(--r) 12px var(--e); } .s-head .b { width:60px; min-height:60px; padding:0; } .s-head h1 { flex:1; margin:0; font-size:30px; line-height:1.15; font-weight:900; } .s-head p { margin:0; font-size:17px; font-weight:800; white-space:nowrap; }
.s-body { flex:1; min-height:0; overflow-y:auto; touch-action:pan-y; overscroll-behavior:contain; padding:10px calc(var(--r) + 2px) calc(var(--b) + 16px) calc(var(--e) + 2px); }
.s-strip { display:flex; gap:10px; overflow-x:auto; touch-action:pan-x; scrollbar-width:none; padding:4px var(--r) 12px var(--e); flex:none; } .s-strip::-webkit-scrollbar { display:none; } .s-strip button { flex:none; }

.s-comic { height:100%; box-sizing:border-box; display:grid; gap:14px; grid-template:1.35fr 1fr 1fr auto / 1fr 1fr; grid-template-areas:"crew crew" "radio book" "log log" "sound home"; min-height:560px; }
.s-cell { position:relative; overflow:hidden; display:flex; align-items:flex-end; justify-content:flex-start; padding:14px 16px; text-align:left; font-size:28px; font-weight:900; line-height:1.15; border:3px solid var(--ink); box-shadow:inset 0 0 0 4px var(--paper), inset 0 0 0 5.5px var(--gilt); background:${DOTS('rgba(255,255,255,.6)', 10, 2)}, var(--c); } .s-cell .name { position:relative; z-index:9; background:var(--paper); border:3px solid var(--ink); padding:5px 13px 7px; } .s-cell small { display:block; font-size:15px; font-weight:700; line-height:1.35; }
.s-cell .full { position:absolute; } .s-cell .art { position:absolute; right:6px; top:8px; width:58%; height:62%; } .s-cell.crew { align-items:flex-start; } .s-cell.crew .full { width:52%; margin-left:-10.5%; height:112%; top:20%; } .s-cell.log .art { width:110px; height:110px; top:auto; bottom:12px; right:16px; } .s-cell.radio .full { width:200%; height:202%; left:-36%; top:-10%; } .s-cell.crew .full:nth-child(2) { z-index:2; } .s-cell.crew .full:nth-child(2n+1) { z-index:4; } .s-cell.crew .full:nth-child(1), .s-cell.crew .full:nth-child(4) { z-index:3; }

.s-crew { flex:1; min-height:0; display:grid; grid-template:minmax(0, 1fr) auto / 1fr; } .stand { position:relative; min-height:0; margin-bottom:-74px; overflow:hidden; } .stand .full { position:absolute; inset:0; } .stand b, .s-air .stage > b { position:absolute; left:50%; top:46%; transform:translate(-50%,-50%) rotate(-7deg); font-size:min(108vw, 62vh); line-height:1; font-weight:900; color:var(--paper); opacity:.72; }
.s-crew .who { margin:0 var(--r) calc(var(--b) + 4px) var(--e); padding:18px 22px 20px; } .s-crew h2 { margin:0; font-size:38px; line-height:1.1; font-weight:900; } .s-crew h2 small { margin-left:12px; font-size:19px; font-weight:800; } .s-crew blockquote { margin:10px 0 8px; font-size:24px; line-height:1.4; font-weight:800; } .s-crew p { margin:0; font-size:17px; font-weight:600; } .s-crew p + p { margin-top:6px; } .s-crew .who .b { margin-top:14px; min-height:56px; font-size:19px; --c:var(--butter); }
.s-face { width:78px; height:84px; padding:0; background:none; border:0; position:relative; } .s-face .bust { width:100%; height:100%; } .s-face[aria-pressed=true] .bust { background:${DOTS('rgba(255,255,255,.6)', 8, 1.5)}, var(--deep); border-width:5px; } .s-face i { position:absolute; left:0; right:0; bottom:0; font-style:normal; font-size:15px; font-weight:800; line-height:1.35; background:var(--paper); border:3px solid var(--ink); white-space:nowrap; } .s-face[aria-pressed=true] i { background:var(--ink); color:var(--paper); }

.s-fish { min-width:104px; min-height:68px; padding:6px 12px; gap:6px; font-size:18px; } .s-fish .art { width:46px; height:36px; }
.s-grid { display:grid; grid-template-columns:repeat(auto-fill, minmax(104px, 1fr)); gap:14px 12px; } .s-dish { display:flex; flex-direction:column; align-items:stretch; padding:10px 9px 9px; min-height:138px; text-align:center; font-size:17px; font-weight:800; line-height:1.25; background:var(--c); } .s-dish .art { flex:1; min-height:74px; padding:2px; } .s-dish.no { background:#e6e0ea; color:#45445a; } .s-dish.no .art { filter:brightness(0) opacity(.2); }
.s-recipe .in { padding:14px 20px 4px; } .s-recipe .art { display:block; box-sizing:border-box; height:190px; margin:0 -6px 12px; border:3px solid var(--ink); background:${DOTS('rgba(255,255,255,.62)')}, var(--c); padding:10px 0; } .s-recipe .art.no svg { filter:brightness(0) opacity(.22); } .s-recipe .quote { display:flex; align-items:center; gap:12px; margin:4px 0 12px; } .s-recipe .quote .bust { flex:none; width:76px; height:76px; } .s-recipe .quote p { margin:0; } .s-recipe .quote b { display:block; font-size:15px; }

.s-set { display:flex; align-items:flex-end; gap:0; max-width:900px; margin:0 auto 18px; --c:var(--mint); min-height:210px; overflow:hidden; } .s-set .full { flex:none; width:44%; max-width:260px; height:230px; align-self:flex-end; } .s-set .full img { object-fit:cover; object-position:50% 0; } .s-set div { padding:20px 20px 20px 4px; align-self:center; } .s-set h2 { margin:0 0 4px; font-size:28px; line-height:1.15; font-weight:900; } .s-set p { margin:0; font-size:18px; line-height:1.5; font-weight:700; text-wrap:pretty; }
.s-eps { list-style:none; margin:0 auto; padding:0; max-width:900px; display:grid; gap:16px; } .s-eps .b { width:100%; justify-content:flex-start; text-align:left; min-height:84px; font-size:23px; font-weight:900; --c:var(--paper); } .s-eps .b.new { --c:var(--deep); } .s-eps .n { flex:none; display:grid; place-items:center; width:48px; height:48px; border:3px solid var(--ink); border-radius:50%; background:var(--butter); font-size:22px; }

/* the radio talks: two frames, one big line at a time */
.s-air { position:absolute; inset:0; overflow:hidden; display:grid; grid-template:minmax(0, 1fr) auto / 1fr; background:${DOTS('rgba(23,24,43,.1)', 12, 2.2)}, linear-gradient(104deg, transparent 49.6%, var(--ink) 49.6% 50.1%, var(--paper) 50.1% 51.3%, var(--ink) 51.3% 51.8%, rgba(255,250,245,.5) 51.8%), var(--c); cursor:pointer; animation:s-turn .16s steps(4) both; } .s-air .stage { position:relative; min-height:0; margin:0 auto; width:min(1180px, 100%); } .s-air .full { position:absolute; bottom:-90px; width:66%; height:min(104%, 860px); transition:transform .2s ease-out, filter .2s; } .s-air .full.l { left:-7%; } .s-air .full.r { right:-7%; } .s-air .full.hush { filter:brightness(.66) saturate(.6); transform:translateY(18px) scale(.95); z-index:0; } .s-air .full:not(.hush) { z-index:1; } .s-air .line { z-index:2; }
.s-air .line { --c:var(--paper); margin:0 auto calc(var(--b) + 2px); width:min(980px, calc(100% - var(--e) - var(--r))); box-sizing:border-box; min-height:214px; display:flex; flex-direction:column; padding:26px 24px 16px; } .s-air .tag { position:absolute; left:20px; top:-25px; padding:5px 18px 7px; background:var(--c2, var(--mint)); border:3px solid var(--ink); font-size:21px; font-weight:900; line-height:1.2; z-index:2; } .s-air .tag small { margin-left:8px; font-size:15px; font-weight:700; } .s-air .words { flex:1; margin:0; font-size:var(--say); line-height:1.5; font-weight:800; text-wrap:pretty; }
.s-air .row { display:flex; align-items:center; justify-content:space-between; gap:12px; margin-top:12px; } .s-air .row p { margin:0; font-size:16px; font-weight:800; font-variant-numeric:tabular-nums; } .s-air .row .b.main { min-width:150px; min-height:72px; font-size:24px; } .s-air .skip { position:absolute; right:var(--r); top:var(--t); z-index:2; }

@media (min-width:900px) { #ship { --say:30px; --e:max(28px, env(safe-area-inset-left)); --r:max(28px, env(safe-area-inset-right)); --t:max(24px, env(safe-area-inset-top)); --b:max(26px, env(safe-area-inset-bottom)); }
  .s-goal { font-size:24px; padding:10px 20px 12px; } .s-errand { font-size:20px; } .s-place { font-size:17px; } .s-say { font-size:22px; max-width:420px; }
  .s-title { margin:auto 0 18px; } .s-hail .bust { width:120px; height:120px; } .s-hail p { font-size:24px; } .s-hail b { font-size:17px; } .s-go .b:not(.main) { font-size:21px; min-height:96px; }
  .s-head h1 { font-size:42px; } .s-head p { font-size:22px; } .s-comic { max-width:1280px; margin:0 auto; grid-template:1.25fr 1fr auto / 1.6fr 1fr 1fr; grid-template-areas:"crew radio radio" "crew book log" "sound home home"; } .s-cell { font-size:36px; padding:22px; } .s-cell small { font-size:17px; } .s-cell.radio .full { width:58%; left:42%; height:190%; top:3%; } .s-cell.log .art { width:150px; height:150px; top:20px; bottom:auto; } .s-cell.crew .full { width:66%; height:76%; margin-left:0; top:auto; bottom:-9%; z-index:2; } .s-cell.crew .full:nth-child(1) { left:5% !important; } .s-cell.crew .full:nth-child(5) { left:38% !important; } .s-cell.crew .full:nth-child(1), .s-cell.crew .full:nth-child(5) { bottom:13%; z-index:1; } .s-cell.crew .full:nth-child(2) { left:-17% !important; } .s-cell.crew .full:nth-child(3) { left:18% !important; } .s-cell.crew .full:nth-child(4) { left:52% !important; }
  .s-grid { grid-template-columns:repeat(5, 1fr); gap:22px 20px; max-width:1280px; margin:0 auto; } .s-dish { min-height:250px; font-size:21px; padding:14px; } .s-strip { justify-content:center; } .s-fish { min-width:150px; font-size:21px; } .s-fish .art { width:60px; height:46px; } .s-face { width:104px; height:108px; }
  .stand { margin-bottom:-90px; } .stand b { font-size:62vh; }
  .s-crew { grid-template:minmax(0, 1fr) / 1fr 1fr; width:min(1240px, 100%); margin:0 auto; } .s-crew .who { align-self:center; margin-left:0; padding:38px 42px 40px; } .s-crew h2 { font-size:64px; } .s-crew h2 small { font-size:26px; } .s-crew blockquote { font-size:34px; margin:20px 0 16px; } .s-crew p { font-size:20px; }
  .s-set { min-height:280px; } .s-set .full { height:300px; max-width:320px; } .s-set h2 { font-size:38px; } .s-set p { font-size:22px; } .s-recipe .art { height:230px; } }
@media (min-width:900px) and (orientation:landscape) { .s-veil:not(.mid) { place-items:center end; padding-right:calc(var(--r) + 14px); } .s-air .full { width:50%; } .s-air .full.l { left:0; } .s-air .full.r { right:0; } }
@media (max-width:899px) { .s-san { flex-direction:column; gap:3px; width:74px; box-sizing:border-box; padding:3px 0 6px; } .s-sub { bottom:calc(var(--b) + 190px); max-width:calc(100vw - 28px); font-size:22px; padding:11px 18px 12px; } .s-sub.who { padding:7px 16px 8px 8px; gap:11px; } .s-sub.who .bust { width:74px; height:74px; } }
@media (max-width:360px) { .s-goal { font-size:18px; } .s-main { min-width:116px; } .s-lean .b { width:78px; } .s-title { font-size:64px; } }
/* a phone on its side */
@media (max-height:720px) { .ghost.r i { width:76px; height:76px; } }
@media (max-height:520px) { #ship { --say:20px; --t:max(8px, env(safe-area-inset-top)); --b:max(10px, env(safe-area-inset-bottom)); } .s-sub { bottom:var(--b); max-width:calc(100vw - 500px); font-size:19px; } .s-goal { font-size:17px; padding:6px 14px 7px; } .s-right { flex-direction:row-reverse; align-items:flex-start; } .s-menu { min-height:56px; } .s-main { min-height:76px; } .s-lean .b { min-height:76px; } .s-side { min-height:52px; } .ghost.r { right:calc(var(--r) + 150px); top:calc(var(--t) + 62px); }
  .s-tab { display:none; } .s-title { margin:auto 0 0; font-size:64px; } .s-dock { position:absolute; right:var(--r); bottom:calc(var(--b) + 8px); width:min(400px, 50vw); gap:12px; } .s-hail p { font-size:17px; } .s-hail .bust { width:70px; height:70px; } .s-go .main { min-height:72px; font-size:30px; } .s-go .b:not(.main) { min-height:60px; font-size:16px; } .s-go .b:not(.main) .ic { display:none; }
  .s-comic { min-height:0; grid-template:1fr auto / 1.4fr 1fr 1fr 1fr; grid-template-areas:"crew radio book log" "sound sound home home"; } .s-cell { font-size:22px; padding:12px; } .s-cell.crew .full { width:44%; margin-left:0; height:112%; top:14%; } .s-cell.crew .full + .full { margin-left:-3%; } .s-cell.log .art { width:76px; height:76px; top:10px; bottom:auto; } .s-head h1 { font-size:24px; } .s-head .b { min-height:52px; } .s-crew { grid-template:minmax(0, 1fr) / .8fr 1.2fr; } .s-crew .who { align-self:center; padding:12px 18px; } .s-crew h2 { font-size:28px; } .s-crew blockquote { font-size:20px; margin:4px 0; } .s-face { height:60px; } .s-air .line { min-height:132px; padding:20px 22px 10px; } .s-air .words { line-height:1.4; } .s-air .row { margin-top:4px; } .s-air .row .b.main { min-height:56px; } .s-air .full { height:170%; bottom:-190px; } .stand { margin-bottom:-60px; } .s-recipe .art { height:110px; } .s-knots { width:230px !important; } .s-letter { padding:10px 16px; font-size:18px; } .s-card h2 { font-size:22px; } .s-set { min-height:150px; } .s-set .full { height:160px; } }
/* a story: one person in the light of your lamp, one line at a time (98) */
.s-tale { --sky1:#242a4d; --sky2:#343c6b; --glow:#ffe7ae; --ring:#f2b968; position:absolute; inset:0; overflow:hidden; display:grid; grid-template:minmax(0, 1fr) auto / minmax(0, 1fr); background:${DOTS('rgba(255,255,255,.1)', 14, 2)}, linear-gradient(var(--sky1), var(--sky2)); cursor:pointer; outline:none !important; box-shadow:none !important; animation:s-turn .16s steps(4) both; } .s-tale.acting { cursor:default; }
.s-over { position:absolute; z-index:5; left:var(--e); right:var(--r); top:var(--t); display:flex; align-items:flex-start; justify-content:space-between; gap:12px; pointer-events:none; } .s-over .b { pointer-events:auto; }
.s-over .name { background:var(--ink); color:var(--paper); padding:7px 14px 9px; min-width:132px; } .s-over .name b { display:block; font-size:19px; line-height:1.3; font-weight:900; } .s-over .name i { display:block; height:8px; margin-top:5px; border:2px solid var(--paper); background:linear-gradient(var(--gold),var(--gold)) left/calc(var(--v) * 100%) 100% no-repeat; }
.s-lit { position:relative; min-height:0; overflow:hidden; }
.s-tale.dusk { --sky1:#c9738a; --sky2:#f0a97f; --glow:#ffe3b0; --ring:#f7c27d; } .s-tale.dawn { --sky1:#a9d3e6; --sky2:#f8d3c8; --glow:#fff6dc; --ring:#fbe3a1; } .s-lit.dim { --glow:#3b4373; --ring:#2f3763; }
.s-lit::before { content:""; position:absolute; left:50%; top:54%; width:min(92vw, 78vh, 760px); aspect-ratio:1; transform:translate(-50%,-50%); border-radius:50%; background:${DOTS('rgba(255,255,255,.55)', 12, 2)}, radial-gradient(circle, var(--glow) 0 61%, var(--ring) 61.4% 69%, transparent 69.4%); }
.s-lit .full { position:absolute; left:50%; bottom:-34px; width:min(100%, 620px); height:min(calc(100% - 46px), 900px); transform:translateX(-50%); transition:transform .2s ease-out; } .s-lit .full.back { transform:translateX(-38%); } .s-lit .full.chum { height:calc(100% - 20px); }
.s-lit .full.edge img { filter:brightness(0) drop-shadow(3px -2px 0 #ffd27a) drop-shadow(-1px 0 0 #ffd27a); } .s-lit .full.shown img { animation:s-lamp .3s steps(3) both; } @keyframes s-lamp { from { filter:brightness(0); } }
.s-lit .cut { position:absolute; left:var(--e); bottom:44px; width:clamp(108px, 34vmin, 230px); aspect-ratio:1; transform:rotate(-3deg); animation:s-in .18s ease-out both; }
.s-lit .heads { position:absolute; left:50%; top:calc(var(--t) + 76px); transform:translateX(-50%); display:flex; gap:7px; } .s-lit .heads i { display:grid; place-items:center; box-sizing:border-box; width:38px; height:38px; border:3px solid var(--ink); border-radius:50%; background:rgba(255,250,245,.3); color:transparent; font-style:normal; font-size:20px; font-weight:900; line-height:1; } .s-lit .heads i.on { background:var(--butter); color:var(--ink); }
.s-lit .moon { --k:0; position:absolute; width:52px; height:52px; margin:-26px; left:calc(12% + 76% * var(--k)); top:calc(38% - 20% * (1 - (2 * var(--k) - 1) * (2 * var(--k) - 1))); border-radius:50%; background:#fff3cf; border:3px solid var(--ink); box-sizing:border-box; z-index:2; }
@media (max-height:520px) { /* faces beside the heading, buttons beside the name: the card needs the height */
  .s-page:has(.s-crew) .s-strip { position:absolute; z-index:2; top:calc(var(--t) - 2px); left:calc(var(--e) + 152px); right:calc(var(--r) + 104px); padding:2px 4px; }
  .s-crew .who .do { position:absolute; right:18px; top:10px; } .s-crew .who .do .b { margin-top:0; min-height:50px; padding:6px 14px; font-size:18px; } }
@media (max-height:520px) and (max-width:760px) { .s-crew .who .do { position:static; } .s-crew .who .do .b { margin-top:8px; } .s-crew .who:has(.do) > p:nth-of-type(2) { display:none; } }
@media (max-height:720px) and (orientation:portrait) { /* small phones: leave room for the person */
  .s-crew .who { padding:14px 20px 16px; } .s-crew h2 { font-size:30px; } .s-crew blockquote { font-size:20px; margin:6px 0 4px; } .s-crew p { font-size:16px; } .s-crew .who .tale { margin-top:8px; padding-top:8px; } .s-crew .who .b { margin-top:8px; min-height:50px; } .s-crew .who:has(.do) > p:nth-of-type(2) { display:none; } }
@media (max-height:720px) { .s-lit .moon { left:calc(46% + 50% * var(--k)); } } /* clear of the title */
.s-tale .line { --c:var(--paper); z-index:2; margin:0 auto calc(var(--b) + 2px); width:min(980px, calc(100% - var(--e) - var(--r))); min-height:208px; max-height:calc(100vh - 130px); max-height:calc(100dvh - 130px); display:flex; flex-direction:column; padding:26px 22px 16px; } .s-tale .line.cap { --c:var(--butter); padding-top:22px; } .s-tale .line.cap .words { font-weight:700; }
.s-tale .tag { position:absolute; left:18px; top:-25px; margin:0; padding:5px 18px 7px; background:var(--c2); border:3px solid var(--ink); font-size:21px; font-weight:900; line-height:1.2; z-index:2; } .s-tale .tag small { margin-left:8px; font-size:15px; font-weight:700; }
.s-tale .words { flex:1 1 auto; margin:0; font-size:var(--say); line-height:1.5; font-weight:800; text-wrap:pretty; } .s-tale .do .words { flex:none; min-height:3em; }
.s-tale .row { display:flex; align-items:center; justify-content:space-between; gap:14px; margin-top:12px; } .s-tale .row.mid { justify-content:center; } .s-tale .row p { margin:0; font-size:17px; line-height:1.45; font-weight:700; } .s-tale .row .main { flex:none; min-width:150px; min-height:68px; font-size:23px; } .s-tale .undo { min-height:52px; font-size:17px; }
.s-tale .opts { display:grid; grid-template-columns:repeat(auto-fit, minmax(min(250px, 100%), 1fr)); gap:14px 12px; margin:14px 0 6px; outline:none !important; box-shadow:none !important; } .s-tale .opts .b { min-height:64px; font-size:20px; --c:var(--sky); } .s-tale .opts .b.main { --c:var(--deep); } .s-tale .cap .opts .b { --c:var(--paper); } .s-tale .do > .opts { grid-template-columns:repeat(auto-fit, minmax(92px, 1fr)); }
.s-tale .skip { min-height:52px; padding:8px 16px; font-size:18px; }

/* the small things to do */
.s-write { overflow-y:auto; touch-action:pan-y; margin:0 -8px; padding:0 8px 4px; } .s-write h2 { margin:0 0 6px; padding-bottom:6px; border-bottom:3px solid var(--rose); font-size:26px; line-height:1.2; font-weight:900; } .s-write p { margin:8px 0 6px; font-size:17px; font-weight:800; line-height:1.3; }
.s-tale .s-write .opts { grid-template-columns:repeat(3, minmax(0, 1fr)); gap:10px; margin:0 0 9px; } .s-tale .s-write .opts .b { min-height:58px; min-width:0; padding:6px; font-size:17px; word-break:keep-all; overflow-wrap:break-word; --c:#fffdf8; } .s-tale .s-write .opts .b.on { --c:var(--butter); }
.s-wheel { --k:0; --turn:0deg; position:relative; margin-bottom:12px; width:164px; height:164px; padding:13px; border:0; border-radius:50%; background:conic-gradient(var(--deep) calc(var(--k) * 360deg), #e6dfe6 0); box-shadow:inset 0 0 0 3px var(--ink), 0 5px 0 var(--ink); touch-action:none; cursor:grab; } .s-wheel svg { display:block; width:100%; height:100%; padding:5px; box-sizing:border-box; background:var(--paper); border-radius:50%; transform:rotate(var(--turn)); } .s-wheel span { position:absolute; left:50%; bottom:-8px; transform:translateX(-50%); padding:3px 14px 4px; background:var(--ink); color:var(--paper); font-size:18px; font-weight:900; line-height:1.3; white-space:nowrap; } .s-wheel:active { transform:translateY(3px); }
.s-round::before { display:none; } .s-round .table { position:absolute; inset:calc(var(--t) + 66px) 0 26px; margin:0 auto; max-width:620px; } .s-round svg { position:absolute; inset:0; width:100%; height:100%; overflow:visible; } .s-round .s-face { position:absolute; width:clamp(74px, 20vmin, 108px); height:auto; aspect-ratio:1; transform:translate(-50%,-50%); cursor:pointer; } .s-round .s-face.from { transform:translate(-50%,-50%) scale(1.1); z-index:2; } .s-round .s-face[aria-pressed=false] i { background:var(--paper); color:var(--ink); }
.s-round .me img { filter:brightness(0) opacity(.82); }
.s-knock { display:flex; align-items:center; justify-content:space-between; gap:12px; padding:2px 0 8px; } .s-knock p { flex:1; margin:0; font-size:18px; font-weight:900; text-align:center; } .s-knock .dots { display:flex; justify-content:center; gap:5px; margin-top:6px; min-height:26px; } .s-knock .dots i { flex:none; box-sizing:border-box; width:22px; height:22px; border:3px solid var(--ink); border-radius:50%; background:#fff; } .s-knock .dots i.on { background:var(--deep); }
.s-board { flex:none; width:124px; height:112px; border:3px solid var(--ink); background:repeating-linear-gradient(0deg, #b98a57 0 26px, #a87646 26px 29px); box-shadow:inset 0 0 0 3px rgba(255,255,255,.3), 0 6px 0 var(--ink); font-size:38px; font-weight:900; color:var(--ink); touch-action:manipulation; } .s-board:active { transform:translateY(5px); box-shadow:inset 0 0 0 3px rgba(255,255,255,.3), 0 1px 0 var(--ink); }
.s-voices { display:flex; gap:8px; margin-top:8px; } .s-voices span { flex:1; display:grid; place-items:center; min-height:46px; border:3px solid var(--ink); background:#e6dfe6; font-size:18px; font-weight:900; } .s-voices .on { background:var(--mint); }
.s-dial { --near:0; display:block; margin-top:14px; padding:10px 14px 12px; border:3px solid var(--ink); background:repeating-linear-gradient(90deg, transparent 0 4.6%, rgba(23,24,43,.45) 4.6% 5%) 0 100%/100% 12px no-repeat, color-mix(in srgb, var(--mint) calc(var(--near) * 100%), #e6dfe6); } .s-dial span { display:block; font-size:16px; font-weight:800; }
.s-dial input { appearance:none; -webkit-appearance:none; display:block; width:100%; height:56px; margin:0; background:linear-gradient(var(--ink),var(--ink)) 0 50%/100% 6px no-repeat; touch-action:none; cursor:grab; } .s-dial input::-webkit-slider-thumb { -webkit-appearance:none; width:34px; height:54px; border:3px solid var(--ink); background:var(--deep); box-shadow:inset 0 0 0 3px rgba(255,255,255,.8); } .s-dial input::-moz-range-thumb { box-sizing:border-box; width:34px; height:54px; border:3px solid var(--ink); border-radius:0; background:var(--deep); }

/* the crew page and the recipe book remember */
.s-crew .who .tale { margin-top:12px; padding-top:10px; border-top:2.5px solid var(--ink); } .s-crew .who .tale b { font-weight:900; margin-right:.6em; } .s-crew .who .do { display:flex; flex-wrap:wrap; gap:0 12px; }
.s-late { display:flex; gap:16px; align-items:center; margin:18px 0 0; padding:14px 18px; } .s-late .art { flex:none; width:96px; height:84px; } .s-late h2 { margin:0 0 2px; font-size:22px; line-height:1.3; font-weight:900; } .s-late p { margin:0; font-size:17px; font-weight:600; }
@media (min-width:900px) { .s-over .name b { font-size:24px; } .s-over .name { min-width:200px; } .s-lit .full.back { transform:translateX(-50%); } .s-lit .cut { left:max(var(--e), calc(50% - 480px)); } .s-tale .line { padding:30px 34px 20px; } .s-tale .opts .b { font-size:22px; } .s-write { display:grid; grid-template-columns:repeat(3, 1fr); gap:0 26px; } .s-write h2 { grid-column:1 / -1; } .s-tale .s-write .opts { grid-template-columns:1fr; } .s-late { max-width:1280px; box-sizing:border-box; margin:26px auto 0; } }
@media (max-height:520px) { .s-card:has(.s-btns.stack) { width:min(660px, 100%); } .s-card:has(.s-btns.stack) .in { padding:12px 18px 0; } .s-card:has(.s-btns.stack) h2 { font-size:23px; margin:0; } .s-card:has(.s-btns.stack) p { font-size:16px; margin:0; } .s-btns.stack { gap:12px 10px; padding:8px 16px 18px; } .s-btns.stack .b { flex-basis:30%; min-height:56px; padding:6px 12px; font-size:18px; } .s-btns.stack .b.main { flex-basis:100%; min-height:60px; font-size:20px; } .s-tale { grid-template:minmax(0, 1fr) / .78fr 1.22fr; } .s-tale .line { align-self:end; width:auto; margin:calc(var(--t) + 62px) var(--r) calc(var(--b) + 2px) -18px; min-height:170px; max-height:calc(100vh - 86px); max-height:calc(100dvh - 86px); padding:20px 20px 12px; } .s-tale .words { line-height:1.42; } .s-tale .do .words { min-height:0; } .s-tale .row { margin-top:6px; } .s-tale .row .main { min-height:56px; } .s-tale .opts { margin:10px 0 4px; gap:12px; grid-template-columns:1fr 1fr; } .s-tale .opts .b { min-height:54px; font-size:18px; }
  .s-lit { overflow:visible; } .s-lit::before { width:118%; } .s-lit .full { width:100%; height:150%; bottom:-52%; } .s-lit .full.chum { height:160%; bottom:-58%; } .s-lit .cut { width:92px; bottom:18px; left:var(--e); } .s-lit .heads { top:auto; bottom:10px; gap:4px; } .s-lit .heads i { width:30px; height:30px; font-size:16px; } .s-over .name b { font-size:17px; }
  .s-tale .s-write { display:grid; grid-template-columns:repeat(3, minmax(0, 1fr)); gap:0 12px; } .s-write h2 { display:none; } .s-write p { margin:4px 0; font-size:15px; } .s-tale .s-write .opts { grid-template-columns:1fr; gap:7px; margin:0 0 6px; } .s-tale .s-write .opts .b { min-height:48px; font-size:16px; } .s-tale .acting .row p, .s-tale .row p { font-size:15px; }
  .s-wheel { width:132px; height:132px; } .s-round .table { inset:calc(var(--t) + 58px) 22px 8px 4px; } .s-round .s-face { width:58px; } .s-round .s-face i { font-size:15px; line-height:1.15; border-width:2px; } .s-board { height:84px; } }
@media (max-width:379px) { .s-tale .line { padding:24px 15px 12px; } .s-tale .tag { left:12px; } .s-board { width:112px; } .s-knock .dots { gap:4px; } .s-knock .dots i { width:18px; height:18px; } .s-tale .s-write .opts .b { font-size:16px; } .s-voices span { font-size:16px; } .s-voices { gap:5px; } }
@media (prefers-reduced-motion:reduce) { #ship *, .s-fx { animation:none !important; transition:none !important; } .ghost.l i b { transform:translateY(-26px); } .ghost.r i b { transform:translateX(24px); } }
`;
