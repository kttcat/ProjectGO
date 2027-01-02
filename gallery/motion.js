// Room-switch motion for the wall label, one GSAP timeline per switch.
// UI only: the canvas keeps its own spring in gallery.js. nav.js owns the
// state and falls back to its CSS swap whenever go() returns false, so a
// blocked CDN or reduced motion never costs more than the animation.
(function () {
  var gsap = window.gsap;
  if (!gsap) return;
  var N = 4, LINES = '.no,.ln,h2 small,.medium,h3,.essay,.after,.enter';
  var mq = matchMedia('(prefers-reduced-motion: reduce)');
  var main = document.getElementById('gallery');
  var pane = document.getElementById('pane');
  var count = document.getElementById('count-cur');
  var plates = gsap.utils.toArray('.plate');
  var ticks = gsap.utils.toArray('.ticks button');
  var lines = plates.map(function (p) { return gsap.utils.toArray(p.querySelectorAll(LINES)); });
  var two = function (i) { return '0' + (gsap.utils.wrap(0, N, i) + 1); };

  // How each room's lines arrive, taken from what the room is about.
  // A new room adds one row here; the timeline below stays the same.
  var ENTER = [
    // I. rhythm: windows switching on
    function () { return [{ opacity: 0 }, { keyframes: { opacity: [0, 0.8, 0.35, 1] }, duration: 0.45, ease: 'none' }]; },
    // II. non-place: lamp posts coming at you, then standing still
    function (dir) { return [{ opacity: 0, x: 64 * dir }, { opacity: 1, x: 0, duration: 0.45, ease: 'expo.out' }]; },
    // III. archipelago: lines drift in from different shores
    function () { return [{ opacity: 0, x: function (i) { return i % 2 ? 18 : -18; }, y: 8 }, { opacity: 1, x: 0, y: 0, duration: 0.45, ease: 'sine.out' }]; },
    // IV. the wager: everything opens from the central axis
    function () { return [{ opacity: 0, clipPath: 'inset(0% 50% 0% 50%)' }, { opacity: 1, clipPath: 'inset(0% 0% 0% 0%)', duration: 0.45, ease: 'power2.out' }]; }
  ];

  var run = null; // { tl, from, to, at }: at = the room this switch is heading to

  function head(i) {
    run.at = i;
    plates[run.from].inert = i !== run.from;
    plates[run.to].inert = i !== run.to;
  }

  // End the current switch now, wherever it is, and leave no inline styles.
  function finish() {
    if (!run) return;
    var r = run; run = null;
    r.tl.kill();
    gsap.set(lines[r.from].concat(lines[r.to], pane), { clearProps: 'all' });
    [r.from, r.to].forEach(function (i) {
      plates[i].hidden = i !== r.at; plates[i].inert = false; plates[i].classList.remove('wipe');
    });
    count.classList.remove('roll'); count.textContent = two(r.at);
  }

  // Flip by hand: where the pane must go to cover `box`, transforms only.
  function cover(box, base) {
    return { x: box.left - base.left, y: box.top - base.top, scaleX: box.width / base.width, scaleY: box.height / base.height };
  }

  function roll(from, delta) {
    count.innerHTML = '<span></span><span></span>'; count.classList.add('roll');
    var a = count.firstChild, b = count.lastChild, v = { n: 0 }, shown;
    function draw() {
      var k = Math.floor(v.n), f = v.n - k;
      if (k !== shown) { shown = k; a.textContent = two(from + k); b.textContent = two(from + k + 1); } // text costs a layout, so only on change
      gsap.set(a, { yPercent: -100 * f }); gsap.set(b, { yPercent: 100 * (1 - f) });
    }
    draw();
    return gsap.to(v, { n: delta, duration: 0.5 + 0.1 * Math.abs(delta), ease: 'power2.inOut', onUpdate: draw });
  }

  function go(from, to, dir) {
    if (mq.matches) { finish(); return false; }
    // Going back before it is done: run the same timeline the other way.
    if (run && run.at === from && (run.from === to || run.to === to)) {
      head(to);
      run.tl.reversed(to === run.from);
      return true;
    }
    finish();

    var A = plates[from], B = plates[to];
    A.classList.remove('in'); B.classList.remove('in');
    B.hidden = false; B.classList.add('wipe');
    var base = main.getBoundingClientRect(), essay = B.querySelector('.essay');
    var boxes = [A, ticks[from], ticks[to], B].map(function (el) { return cover(el.getBoundingClientRect(), base); });
    var wipeEnd = essay.offsetHeight + parseFloat(getComputedStyle(essay).lineHeight) + 'px';
    var enter = ENTER[to](dir), rest = lines[to].filter(function (el) { return el !== essay; });
    // Top to bottom, 0.03 s a line; what follows the essay waits for its wipe.
    var at = lines[to].indexOf(essay), start = 0.46;
    enter[1].stagger = function (i, el) { var k = lines[to].indexOf(el); return 0.03 * k + (k > at ? 0.14 : 0); };

    // Glass colour belongs to the room (#407 contrast): change it only while
    // the pane is folded on the rail and no text sits on it.
    var tint = getComputedStyle(pane).backgroundColor;
    document.documentElement.dataset.room = to;
    var tintTo = getComputedStyle(pane).backgroundColor;

    var tl = gsap.timeline({ onComplete: finish, onReverseComplete: finish });
    run = { tl: tl, from: from, to: to, at: to };
    head(to);
    gsap.set(pane, Object.assign({ transformOrigin: '0 0', backgroundColor: tint }, boxes[0]));
    tl.to(lines[from], { opacity: 0, x: -14 * dir, duration: 0.14, stagger: 0.01, ease: 'power1.in' }, 0)
      .to(pane, Object.assign({ duration: 0.2, ease: 'power2.in' }, boxes[1]), 0.04)
      .to(pane, Object.assign({ duration: 0.12, ease: 'none', backgroundColor: tintTo }, boxes[2]), 0.24)
      .to(pane, Object.assign({ duration: 0.3, ease: 'power3.out' }, boxes[3]), 0.36)
      .add(roll(from, dir > 0 ? (to - from + N) % N : -((from - to + N) % N)), 0.1)
      .fromTo(rest, enter[0], enter[1], start)
      .fromTo(essay, { '--l': '0px' }, { '--l': wipeEnd, duration: 0.3, ease: 'none' }, start + 0.03 * at);
    return true;
  }

  addEventListener('resize', finish); // measured boxes are stale
  if (mq.addEventListener) mq.addEventListener('change', finish);
  window.__galleryMotion = { go: go };
})();
