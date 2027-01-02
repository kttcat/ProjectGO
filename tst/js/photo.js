// Photo mode: camera button / P key captures the WebGL canvas as PNG.
// HUD is DOM, so it never appears in the shot. No preserveDrawingBuffer
// (perf cost): re-render once and read pixels in the same task.
// Rollback: ?nophoto=1
import { label } from './icons.js';

let ctx = null, busy = false;

export function photoFilename(d = new Date()) {
  const p = n => String(n).padStart(2, '0');
  return `tst-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}.png`;
}

async function capture() {
  if (!ctx || busy) return;
  busy = true;
  try {
    const { renderer, scene, camera, showToast } = ctx;
    renderer.render(scene, camera);
    const blob = await new Promise(res => renderer.domElement.toBlob(res, 'image/png'));
    if (!blob) { showToast && showToast('拍照失敗'); return; }
    const file = new File([blob], photoFilename(), { type: 'image/png' });
    flash();
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], title: '尖沙咀 3D' }); return; }
      catch (e) { if (e && e.name === 'AbortError') return; }
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = file.name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    showToast && showToast('已儲存 ' + file.name);
  } finally { busy = false; }
}

function flash() {
  const el = document.createElement('div');
  el.style.cssText = 'position:fixed;inset:0;background:#fff;opacity:.85;pointer-events:none;z-index:9999;transition:opacity .35s';
  document.body.appendChild(el);
  requestAnimationFrame(() => { el.style.opacity = '0'; setTimeout(() => el.remove(), 400); });
}

export function initPhoto(deps) {
  if (new URLSearchParams(location.search).has('nophoto')) return;
  ctx = deps;
  const btn = document.createElement('button');
  btn.id = 'photoBtn'; label(btn, 'camera');
  btn.title = '拍照 (P)'; btn.setAttribute('aria-label', '拍照');
  btn.style.cssText = 'position:fixed;right:12px;bottom:96px;z-index:60;width:44px;height:44px;border-radius:50%;font-size:20px;background:rgba(10,14,20,.55);color:#fff;border:1px solid rgba(255,255,255,.35);cursor:pointer';
  btn.addEventListener('click', capture);
  document.body.appendChild(btn);
  addEventListener('keydown', e => {
    // Same guards as compass.js KeyC: holding P must not re-capture
    // at key-repeat rate, Alt+P / typing in an editable field is
    // not the shutter.
    if (e.code === 'KeyP' && !e.repeat && !e.metaKey && !e.ctrlKey && !e.altKey &&
        !/INPUT|TEXTAREA/.test(document.activeElement?.tagName || '') &&
        !document.activeElement?.isContentEditable) capture();
  });
}
