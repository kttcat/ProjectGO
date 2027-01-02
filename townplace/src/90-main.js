// 90-main: entry point with startup error handling.
// Crash guard first, so startup AND runtime errors get a recovery
// card + local record instead of a frozen/blank page.
import { installCrashGuard } from './70-crash-guard.js';
installCrashGuard();
const hud = document.getElementById('hud-goal') || document.getElementById('hud');
try {
  if (new URLSearchParams(location.search).get('region') === 'ship') {
    // The ocean line is a separate scene; no village module is loaded.
    hud.textContent = '海洋線載入中…';
    const [{ readSeed }, { startShip }] = await Promise.all([import('./50-input.js'), import('./87-ship.js')]);
    startShip(readSeed());
  } else if (new URLSearchParams(location.search).get('region') === 'crew') {
    // One crew member of that ship, on a page of his own.
    hud.textContent = '網仔載入中…';
    (await import('./76-crew.js')).startCrew();
  } else {
    const [{ readSeed, readRegion }, { start }, { setupSeaSound }] = await Promise.all([import('./50-input.js'), import('./40-gfx.js'), import('./61-sound.js')]);
    start(readSeed(), readRegion());
    setupSeaSound();
  }
} catch (err) {
  hud.textContent = '啟動失敗：無法載入遊戲模組或 WebGL。請檢查網路後重新整理。';
  console.error(err);
}
