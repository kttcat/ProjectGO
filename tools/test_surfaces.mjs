// The shared scan array (surfaces/) and the three places that read it must
// agree: same layers in the same order, both sizes, and a way back.
// Run: node tools/test_surfaces.mjs
import { readFileSync } from 'node:fs';

const root = new URL('../', import.meta.url), text = (p) => readFileSync(new URL(p, root), 'utf8');
let bad = 0;
const check = (name, ok, more = '') => { console.log(`${ok ? 'ok' : 'FAIL'} ${name}${more !== '' ? ` (${more})` : ''}`); if (!ok) bad++; };

// KTX2 header: identifier, vkFormat, typeSize, width, height, depth, layers, faces, levels, scheme.
export function header(b) {
  const id = [0xab, 0x4b, 0x54, 0x58, 0x20, 0x32, 0x30, 0xbb, 0x0d, 0x0a, 0x1a, 0x0a];
  if (!id.every((v, i) => b[i] === v)) return null;
  const at = (k) => b.readUInt32LE(12 + k * 4);
  return { format: at(0), width: at(2), height: at(3), layers: at(5), faces: at(6), levels: at(7), scheme: at(8) };
}

const order = /^LAYERS = \[(.+)\]/m.exec(text('tools/surfaces/build_surfaces.py'))[1].match(/\w+/g);
for (const [size, most] of [[512, 2.3e6], [256, 0.6e6]]) {
  const b = readFileSync(new URL(`surfaces/surfaces-${size}.ktx2`, root)), h = header(b);
  check(`surfaces-${size} is a ${size} px array with one layer per scan`, h && h.width === size && h.height === size && h.layers === order.length && h.faces === 1, h && `${h.layers} layers`);
  check(`surfaces-${size} has every mip and stays small`, h && h.levels === Math.log2(size) + 1 && b.length < most, `${h.levels} levels, ${b.length} B`);
  check(`surfaces-${size} is Basis supercompressed with zstd`, h && h.format === 0 && h.scheme === 2);
}
check('negative control: another file is not taken for KTX2', header(readFileSync(new URL('README.md', root))) === null);

// Layer numbers are written down where the shaders are.
const at = (name) => order.indexOf(name);
const want = { asphalt: at('Asphalt031'), concrete: at('Concrete048'), granite: at('Granite005A'), plaster: at('Plaster001'), paint: at('PaintedMetal006'), metal: at('Metal009'), paper: at('Paper001') };
const table = (src, name) => Object.fromEntries([...new RegExp(`${name} = \\{([^}]+)\\}`).exec(src)[1].matchAll(/(\w+): (\d)/g)].map((m) => [m[1], +m[2]]));
const same = (a) => JSON.stringify(a) === JSON.stringify(want);
const tst = text('tst/js/surfaces.js'), lit = text('littoral/js/finish.js'), town = text('townplace/src/77-finish.js');
check('tst reads the layers in the packed order', same(table(tst, 'SCAN')));
check('littoral reads the layers in the packed order', same(table(lit, 'LAYER')));
check('townplace reads soil and plaster', +/SOIL = (\d)/.exec(town)[1] === want.granite && +/PLASTER = (\d)/.exec(town)[1] === want.plaster);
check('negative control: two layers swapped are noticed', !same({ ...want, asphalt: want.concrete, concrete: want.asphalt }));
for (const [name, src] of [['tst', tst], ['littoral', lit + text('littoral/js/config.js')], ['townplace', town]]) {
  check(`${name}: ?finish=0 turns it off, and a missing file only costs the grain`, /'finish'\) !== '0'/.test(src) && /catch/.test(src) && /console\.warn/.test(src));
  check(`${name}: phones get the small file`, /256 : 512/.test(src));
}

// What the village drops when a device cannot keep up.
const { finishPlan, slowWatch } = await import(new URL('townplace/src/77-finish.js', root).href);
const run = (frames) => { const w = slowWatch(); let v = false; for (const f of frames) v = w(f); return v; };
const frames = (n, emaMs, tier = 0) => Array.from({ length: n }, () => ({ emaMs, tier }));
check('townplace: a phone starts with the short shadow filter, a desktop with the soft one', finishPlan(true, false).few && !finishPlan(false, false).few);
check('townplace: slow costs the corner shade and the wide blur', [true, false].every((p) => !finishPlan(p, true).corner && finishPlan(p, true).lightDof && finishPlan(p, false).corner && !finishPlan(p, false).lightDof));
check('townplace: 30 fps for a few seconds is slow, and stays so', run(frames(300, 33)) && run([...frames(300, 33), ...frames(600, 8)]));
check('townplace: two steps down in resolution is slow', run(frames(1, 10, 2)));
check('negative control: 60 fps, a rough start and a hiccup are not slow', !run(frames(3000, 16.7)) && !run([...frames(110, 90), ...frames(600, 16.7)]) && !run([...frames(300, 16.7), ...frames(60, 40), ...frames(300, 16.7)]));
console.log(bad ? `${bad} failed` : 'all good'); process.exit(bad ? 1 : 0);
