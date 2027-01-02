// Homepage motion/focus rules, shared by check_wiring.mjs (check 10, the
// CI gate) and test_homepage_motion.mjs (standalone), so the two cannot
// drift. Static on purpose: the rules read the file that really runs the
// loop. #401 moved it from index.html to gallery/gallery.js and the old
// tokens kept looking in index.html (#404).
export const HOME_HTML = 'index.html';
export const HOME_LOOP = 'gallery/gallery.js';

// Returns [file, ok, rule] rows. Statements are anchored to the line start
// so a commented-out guard does not count.
export function homepageMotionRules(html, js) {
  const body = (js.match(/^function frame\(\)\s*\{\n((?:(?!\}).*\n)*)\}/m) || [])[1] || '';
  return [
    [HOME_HTML, html.includes(':focus-visible'), 'keyboard focus must be visible (:focus-visible)'],
    [HOME_HTML, /<script type="module" src="(?:\.\/)?gallery\/gallery\.js(?:\?[^"]*)?"><\/script>/.test(html), `must load ${HOME_LOOP}; if the loop moved, move these rules with it`],
    [HOME_LOOP, /^const mq\s*=\s*matchMedia\('\(prefers-reduced-motion: reduce\)'\);/m.test(js), 'must keep the live reduced-motion query as mq, not a one-time .matches'],
    [HOME_LOOP, /^function kick\(\)\s*\{\s*if\s*\(!raf\s*&&\s*!mq\.matches\s*&&\s*!document\.hidden\)\s*raf\s*=\s*requestAnimationFrame\(frame\);?\s*\}/m.test(js), 'kick() must gate RAF on !mq.matches && !document.hidden'],
    [HOME_LOOP, js.split('requestAnimationFrame(').length === 2 && /^\s*kick\(\);\s*$/.test(body.trimEnd().split('\n').pop()), 'frame() must end with kick(), and only kick() may call requestAnimationFrame'],
    [HOME_LOOP, /^document\.addEventListener\('visibilitychange',\s*kick\)/m.test(js), 'visibilitychange must re-kick the loop'],
    [HOME_LOOP, /^mq\.addEventListener\?\.\('change',\s*redraw\)/m.test(js), 'a motion preference change must redraw without a reload'],
  ];
}

// Smallest homepage that passes, for the fixtures of test_check_wiring.mjs
// and test_version_tools.mjs.
export const CLEAN_HOME = '<style>.card:focus-visible{outline:2px solid #c48287}</style><script type="module" src="gallery/gallery.js"></script>';
export const CLEAN_LOOP = `const mq = matchMedia('(prefers-reduced-motion: reduce)');
let raf = 0;
function frame() {
  raf = 0;
  if (mq.matches) {
    raf = 0;
  }
  kick();
}
function kick() { if (!raf && !mq.matches && !document.hidden) raf = requestAnimationFrame(frame); }
function redraw() {
  if (!mq.matches) { kick(); return; }
  cancelAnimationFrame(raf);
  frame();
}
document.addEventListener('visibilitychange', kick);
mq.addEventListener?.('change', redraw);
redraw();
`;
