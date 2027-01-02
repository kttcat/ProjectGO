#!/usr/bin/env node
// Hong Kong manhua page guard (tst/js/opening.js, manhua.js, tile-site.js's
// list, tst/manhua.css, tst/fonts). No browser, no npm.
//   1. the opening stays under ten seconds and every caption can be read,
//   2. no shot puts the lens in the ground or in the player,
//   3. building sites stand in the first view, clear of the start,
//   4. the brush font holds every character of the fixed copy,
//   5. the stylesheet touches nothing without body.manhua and never hides
//      the map credits,
//   6. the interface carries no emoji.
// Negative controls: a longer page, a missing character, a loose rule, a
// hidden credit and an emoji must each be caught.
import { readFileSync, readdirSync } from 'node:fs';
import { brotliDecompressSync } from 'node:zlib';

const rd = (f, enc = 'utf8') => readFileSync(new URL('../tst/' + f, import.meta.url), enc);
let fail = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fail++; };
const load = (src) => import('data:text/javascript;base64,' + Buffer.from(src).toString('base64'));

// ---- 1. time
const src = rd('js/opening.js').replace(/^import .*$/gm, '').replace('export const SHOTS', 'const MANHUA = false; export const SHOTS');
const { SHOTS, OPENING_SECONDS, pageAt, shotAt } = await load(src);
const timing = (shots) => {
  const bad = [];
  if (shots[shots.length - 1].until >= 10) bad.push('ten seconds or longer');
  shots.forEach((s, i) => { if (i && s.at !== shots[i - 1].until) bad.push('gap before shot ' + i); const c = s.captions || []; c.forEach((t, k) => { if (s.until - s.at - t < 1.5) bad.push(`caption ${i}.${k} is up for under 1.5 s`); }); });
  return bad;
};
ok(!timing(SHOTS).length, `opening runs ${OPENING_SECONDS} s, captions stay up long enough ${timing(SHOTS).join('; ')}`);
ok([0, 1, 3.39, 3.41, OPENING_SECONDS - 0.01].every((t) => pageAt(t)) && pageAt(OPENING_SECONDS) === null, 'every moment has a page, and it ends');
ok(timing([{ at: 0, until: 12 }]).length === 1, 'negative control: a twelve-second opening is caught');

// ---- 2. lens
const lens = []; for (const portrait of [false, true]) for (let i = 0; i < SHOTS.length; i++) for (const u of [0, 0.5, 1]) { const s = shotAt(i, u, portrait); lens.push([s.y, Math.hypot(s.f, s.r)]); }
ok(lens.every(([y, d]) => y > 0.4 && d > 1.5), `lens height ${Math.min(...lens.map((l) => l[0]))} m or more, ${Math.min(...lens.map((l) => l[1])).toFixed(1)} m or more from the player`);

// ---- 3. sites
const cfg = rd('js/config.js'), list = Function('return ' + cfg.match(/export const OPENING_SITES = (\[[\s\S]*?\n\]);/)[1])();
const spawn = [220, 465];
for (const { name, rect: [x0, z0, x1, z1], top, face } of list) {
  const dx = Math.max(x0 - spawn[0], 0, spawn[0] - x1), dz = Math.max(z0 - spawn[1], 0, spawn[1] - z1), d = Math.hypot(dx, dz);
  ok(x1 > x0 && z1 > z0 && top > 4 && top < 20 && face >= 0 && face < 4 && d > 8 && d < 60, `${name}: ${(x1 - x0).toFixed(0)} x ${(z1 - z0).toFixed(0)} m, ${d.toFixed(0)} m from the start`);
}

// ---- 4. font: cmap out of the woff2 (its tables are one brotli stream)
function charsIn(buf) {
  const n = buf.readUInt16BE(12); let p = 48, off = 0, at = null; const TAGS = ['cmap', 'head', 'hhea', 'hmtx', 'maxp', 'name', 'OS/2', 'post', 'cvt ', 'fpgm', 'glyf', 'loca'];
  const num = () => { let v = 0, b; do { b = buf[p++]; v = v * 128 + (b & 127); } while (b & 128); return v; };
  for (let i = 0; i < n; i++) { const f = buf[p++], id = f & 63, tr = f >> 6; let tag = TAGS[id] || id; if (id === 63) { tag = buf.toString('latin1', p, p + 4); p += 4; } const len = num(), glyph = tag === 'glyf' || tag === 'loca', size = (glyph ? tr === 0 : tr !== 0) ? num() : len; if (tag === 'cmap') at = [off, len]; off += size; }
  const all = brotliDecompressSync(buf.subarray(p, p + buf.readUInt32BE(20))), c = all.subarray(at[0], at[0] + at[1]), set = new Set();
  for (let i = 0; i < c.readUInt16BE(2); i++) { const o = c.readUInt32BE(8 + i * 8); if (c.readUInt16BE(o) === 12) for (let g = 0; g < c.readUInt32BE(o + 12); g++) for (let k = c.readUInt32BE(o + 16 + g * 12); k <= c.readUInt32BE(o + 20 + g * 12); k++) set.add(k);
    else if (c.readUInt16BE(o) === 4) { const s = c.readUInt16BE(o + 6) / 2; for (let g = 0; g < s; g++) for (let k = c.readUInt16BE(o + 16 + s * 2 + g * 2); k <= c.readUInt16BE(o + 14 + g * 2); k++) if (k < 65535) set.add(k); } }
  return set;
}
const font = charsIn(rd('fonts/tst-kai.woff2', null)), copy = rd('js/manhua.js').match(/export const COPY = \{[\s\S]*?\n\};/)[0], words = [...copy.matchAll(/'([^']*)'/g)].map((m) => m[1]).join('') + '尖沙咀';
const missing = (t) => [...new Set(t)].filter((c) => !font.has(c.codePointAt(0))).join('');
ok(font.size > 40 && !missing(words), `brush font holds all ${new Set(words).size} characters of the copy ${missing(words)}`);
ok(missing('龍') === '龍', 'negative control: a character outside the subset is caught');
ok(/SIL OPEN FONT LICENSE/i.test(rd('fonts/OFL.txt')), 'font licence ships with the font');

// ---- 5. stylesheet
const css = rd('manhua.css');
const loose = (t) => t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/@font-face\s*\{[^}]*\}/g, '').replace(/@media[^{]*\{/g, '').split('}').map((r) => r.split('{')[0].trim()).filter(Boolean).flatMap((s) => s.split(',')).map((s) => s.trim()).filter((s) => s && !/^body\.(manhua|mh-playing)/.test(s));
const hides = (t) => [...t.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]*)\{([^}]*)\}/g)].some(([, s, b]) => /#credit/.test(s) && /display:\s*none|visibility:\s*hidden|opacity:\s*0/.test(b));
ok(!loose(css).length, 'every rule sits under body.manhua ' + loose(css).slice(0, 3).join(' | '));
ok(!hides(css), 'map credits are never hidden');
ok(!/linear-gradient|radial-gradient|blur\(/.test(css), 'flat ink and paper: no gradient, no blur');
ok(loose('#hud { color: red }').length === 1 && hides('body.manhua #credit { display: none }'), 'negative control: a loose rule and a hidden credit are caught');

// ---- 6. emoji
const EMOJI = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{26FF}]/u, noComments = (t) => t.replace(/^\s*\/\/.*$/gm, '');
const LEFT = new Set(['crash-guard.js']); // the crash page is plain text on purpose and runs before this look exists
const found = readdirSync(new URL('../tst/js', import.meta.url)).filter((f) => f.endsWith('.js') && !LEFT.has(f) && EMOJI.test(noComments(rd('js/' + f))));
ok(!found.length && !EMOJI.test(rd('index.html')), 'no emoji in the interface ' + found.join(' '));
ok(EMOJI.test('🧭'), 'negative control: an emoji is caught');

if (fail) { console.error(`manhua test: ${fail} failed`); process.exit(1); }
console.log('manhua test: OK');
