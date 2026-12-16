// Lazy-load gate: the Cubism runtime and Haru model load only on click/idle.
const box = document.getElementById('live2d-box');
const canvas = document.getElementById('live2d-canvas');
const placeholder = document.getElementById('live2d-placeholder');
const bubble = document.getElementById('live2d-bubble');

let loaded = false;

function loadCubismCore() {
  if (window.Live2DCubismCore) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    // Cubism Core is Live2D proprietary Redistributable Code, not MIT:
    // served from R2, not stored in this repo (see docs/ASSETS.md).
    script.src = 'https://pub-416445574a884243bd824c17d0b5a289.r2.dev/live2d/live2dcubismcore.min.js';
    script.onload = resolve;
    script.onerror = () => reject(new Error('Cubism Core load failed'));
    document.head.appendChild(script);
  });
}

async function loadCharacter() {
  if (loaded) return;
  loaded = true;
  const startedAt = performance.now();
  placeholder.textContent = '載入中…';
  try {
    await loadCubismCore();
    const { startCharacter } = await import('./loader.js');
    await startCharacter(canvas, bubble);
    placeholder.remove();
    canvas.style.display = 'block';
    bubble.style.display = 'block';
    console.log('[live2d-test] loaded in ' + Math.round(performance.now() - startedAt) + 'ms');
  } catch (error) {
    console.error('[live2d-test] load failed', error);
    placeholder.textContent = '載入失敗';
    loaded = false;
  }
}

box.addEventListener('click', loadCharacter);
setTimeout(() => {
  if (!loaded) loadCharacter();
}, 5000);
