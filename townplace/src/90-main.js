// 90-main: entry point with startup error handling.
const hud = document.getElementById('hud-goal') || document.getElementById('hud');
try {
  const [{ readSeed, readRegion }, { start }, { setupSeaSound }] = await Promise.all([import('./50-input.js'), import('./40-gfx.js'), import('./61-sound.js')]);
  start(readSeed(), readRegion());
  setupSeaSound();
} catch (err) {
  hud.textContent = '啟動失敗：無法載入遊戲模組或 WebGL。請檢查網路後重新整理。';
  console.error(err);
}
