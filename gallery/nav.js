// DOM layer: wall labels, rail, keyboard, wheel, swipe. Loops 4 -> 1.
(function () {
  var N = 4, cur = 0, lock = 0, lockDir = 0;
  var plates = document.querySelectorAll('.plate');
  var ticks = document.querySelectorAll('.ticks button');
  var count = document.getElementById('count-cur');
  var hint = document.getElementById('hint');
  var root = document.documentElement;
  root.dataset.room = '0';
  var q = new URLSearchParams(location.search).get('w');
  function show(i, dir) {
    i = (i + N) % N;
    if (i === cur) return;
    var motion = window.__galleryMotion; // GSAP timeline; absent or declined = plain swap
    if (!motion || !motion.go(cur, i, dir)) {
      plates[cur].hidden = true; plates[cur].classList.remove('in');
      plates[i].hidden = false; void plates[i].offsetWidth; plates[i].classList.add('in');
      count.textContent = '0' + (i + 1);
    }
    ticks.forEach(function (b, k) { b.setAttribute('aria-current', k === i ? 'true' : 'false'); });
    root.dataset.room = String(i);
    if (window.__gallery) window.__gallery.go(i, dir);
    cur = i;
    if (hint) hint.classList.add('gone');
  }
  // The lock stops one long swipe from skipping rooms; turning back is always allowed.
  function step(d) { var now = Date.now(); if (now < lock && d === lockDir) return; lock = now + 900; lockDir = d; show(cur + d, d); }
  document.getElementById('next').onclick = function () { step(1); };
  document.getElementById('prev').onclick = function () { step(-1); };
  ticks.forEach(function (b) { b.onclick = function () { var i = +b.dataset.go; show(i, i > cur ? 1 : -1); }; });
  addEventListener('keydown', function (e) {
    if (e.key === 'ArrowRight' || e.key === 'PageDown') { step(1); e.preventDefault(); }
    if (e.key === 'ArrowLeft' || e.key === 'PageUp') { step(-1); e.preventDefault(); }
  });
  var acc = 0, accT = 0;
  addEventListener('wheel', function (e) {
    if (e.target.closest && e.target.closest('#live2d-box')) return;
    var d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    var now = Date.now(); if (now - accT > 250) acc = 0; accT = now; acc += d;
    if (Math.abs(acc) > 60) { step(acc > 0 ? 1 : -1); acc = 0; }
  }, { passive: true });
  var sx = null, sy = 0;
  var stage = document.getElementById('stage');
  function down(x, y) { sx = x; sy = y; }
  function up(x, y) { if (sx === null) return; var dx = x - sx, dy = y - sy; sx = null; if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) step(dx < 0 ? 1 : -1); }
  document.addEventListener('touchstart', function (e) { if (e.target.closest('a,button,#live2d-box')) return; down(e.touches[0].clientX, e.touches[0].clientY); }, { passive: true });
  document.addEventListener('touchend', function (e) { var t = e.changedTouches[0]; up(t.clientX, t.clientY); }, { passive: true });
  stage.addEventListener('mousedown', function (e) { down(e.clientX, e.clientY); });
  addEventListener('mouseup', function (e) { up(e.clientX, e.clientY); });
  plates[0].classList.add('in');
  var start = { tst: 0, littoral: 1, townplace: 2, f007: 3 }[q];
  if (start) show(start, 1);
})();
