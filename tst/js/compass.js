// ============================================================
// Compass strip — heading tape at the top of the screen.
// Camera yaw convention (player.js): offset = (sin yaw, ·, cos yaw),
// so the view direction is (-sin yaw, -cos yaw). Spawn yaw = PI
// faces +Z = south. Heading (0=N/-Z, 90=E/+X, clockwise) = -yaw.
// Toggle with C (persisted); rollback ?nocompass=1.
// ============================================================

export function headingDegFromYaw(yaw) {
  let d = (-yaw * 180 / Math.PI) % 360;
  if (d < 0) d += 360;
  return d;
}

const POINTS = [
  [0, '北'], [45, '東北'], [90, '東'], [135, '東南'],
  [180, '南'], [225, '西南'], [270, '西'], [315, '西北'],
];
const PX_PER_DEG = 2.2;
const HALF_SPAN = 75; // degrees visible either side of centre

export function initCompass({ getCamYaw, showToast } = {}) {
  const params = new URLSearchParams(location.search);
  if (params.get('nocompass') === '1') return;
  let visible = true;
  try { visible = localStorage.getItem('projectgo_compass') !== '0'; } catch (e) { /* private mode */ }

  const bar = document.createElement('div');
  bar.id = 'compass-bar';
  bar.setAttribute('aria-hidden', 'true');
  bar.style.cssText = [
    'position:fixed', 'top:calc(env(safe-area-inset-top, 0px) + 8px)',
    'left:50%', 'transform:translateX(-50%)',
    'width:min(340px, 62vw)', 'height:30px', 'overflow:hidden',
    'border-radius:15px', 'background:rgba(10,14,20,.42)',
    'backdrop-filter:blur(6px)', '-webkit-backdrop-filter:blur(6px)',
    'color:#fff', 'font:600 12px/1 system-ui,sans-serif',
    'pointer-events:none', 'z-index:30', // below menus/settings (31-33): titles stay visible
    visible ? '' : 'display:none',
  ].join(';');

  const tape = document.createElement('div');
  // Labels fade out before the degree chip on the right, so 西南/東南
  // never show half-cut against the chip edge (390x844 screenshot).
  tape.style.cssText = 'position:absolute;inset:0;will-change:transform';
  const fade = 'linear-gradient(to right,transparent 0,#000 18px,#000 calc(100% - 62px),transparent calc(100% - 46px))';
  const win = document.createElement('div'); // static mask window; tape scrolls inside
  win.style.cssText = 'position:absolute;inset:0;overflow:hidden';
  win.style.maskImage = fade; win.style.webkitMaskImage = fade;
  win.appendChild(tape);
  bar.appendChild(win);

  // Build one 360° tape; render() shifts it and wraps by re-centring
  // on the copy nearest the current heading (tape drawn 3x wide).
  const frag = document.createDocumentFragment();
  for (let copy = -1; copy <= 1; copy++) {
    for (let deg = 0; deg < 360; deg += 15) {
      const x = (copy * 360 + deg) * PX_PER_DEG;
      const major = deg % 45 === 0;
      const tick = document.createElement('div');
      tick.style.cssText = 'position:absolute;bottom:4px;width:1px;' +
        'height:' + (major ? 8 : 5) + 'px;background:rgba(255,255,255,' +
        (major ? .9 : .45) + ');left:' + x + 'px';
      frag.appendChild(tick);
      if (major) {
        const label = POINTS.find(p => p[0] === deg)[1];
        const el = document.createElement('div');
        el.textContent = label;
        el.style.cssText = 'position:absolute;top:3px;transform:translateX(-50%);white-space:nowrap;' +
          'left:' + x + 'px;' + (deg === 0 ? 'color:#ffd166' : '');
        frag.appendChild(el);
      }
    }
  }
  tape.appendChild(frag);

  const needle = document.createElement('div');
  needle.style.cssText = 'position:absolute;left:50%;top:0;transform:translateX(-50%);' +
    'width:0;height:0;border-left:5px solid transparent;' +
    'border-right:5px solid transparent;border-top:7px solid #ffd166';
  bar.appendChild(needle);

  const readout = document.createElement('div');
  // Opaque chip above the tape (z-index) so 東南/西南 labels scrolling
  // past never print over the degree number (#325 known overlap).
  readout.style.cssText = 'position:absolute;right:4px;top:50%;transform:translateY(-50%);' +
    'z-index:1;padding:2px 6px;border-radius:9px;background:rgba(10,14,20,.92);' +
    'font-size:10px;line-height:1.2;font-variant-numeric:tabular-nums';
  bar.appendChild(readout);

  document.body.appendChild(bar);

  let lastDeg = -1;
  function render() {
    requestAnimationFrame(render);
    if (!visible || document.hidden) return;
    const deg = headingDegFromYaw(getCamYaw());
    if (Math.abs(deg - lastDeg) < 0.05) return;
    lastDeg = deg;
    const w = bar.clientWidth;
    tape.style.transform = 'translateX(' + (w / 2 - deg * PX_PER_DEG) + 'px)';
    readout.textContent = (Math.round(deg) % 360) + '°'; // 359.5..360 rounds to 360, display 0
  }
  requestAnimationFrame(render);

  window.addEventListener('keydown', (e) => {
    // Cmd/Ctrl/Alt+C is copy etc., never the compass toggle.
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.code !== 'KeyC' || e.repeat) return;
    const t = e.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
    visible = !visible;
    bar.style.display = visible ? '' : 'none';
    try { localStorage.setItem('projectgo_compass', visible ? '1' : '0'); } catch (err) { /* ignore */ }
    if (showToast) showToast(visible ? '🧭 指南針開' : '🧭 指南針關', 1200);
  });
}
