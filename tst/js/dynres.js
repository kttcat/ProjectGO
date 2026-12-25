// P0-1 動態解析度（dynamic resolution）。
// 機制借鏡（只借思路，常數與程式碼自寫）：幀時間預算 + EMA 平滑，
// 超預算降 pixelRatio、有餘裕且靜止時才慢慢升回；移動中更早降、不升。
// 只動 WebGL canvas 的 drawing buffer（renderer.setPixelRatio），
// HUD 是 DOM，不受影響。純邏輯、不 import three，可在 node 測試。
// 回滾：?dynres=0 完全不掛（維持原本固定 pixelRatio 行為）。

const STEP_DOWN = 0.1;
const STEP_UP = 0.05;
const QUANT = 0.05;

export function createDynres(opts) {
  const o = Object.assign({
    touch: false,
    base: 1,            // 上限：既有畫質設定給的 pixelRatio（不超裝置 DPR）
    apply: () => {},    // (ratio) => void
    now: () => performance.now(),
  }, opts);
  // 觸控裝置預算較低（目標 30fps），桌機目標 ~50fps。
  const budgetMs = o.touch ? 33.3 : 20;
  // 下限：不糊到不可讀。
  const floor = o.touch ? 0.6 : 0.75;
  let base = o.base, cap = Infinity;
  let ratio = base, ema = null, lastChange = -1e9, stillSince = o.now();
  let changes = 0, enabled = true;

  const maxRatio = () => Math.max(floor, Math.min(base, cap));
  const q = (r) => Math.round(Math.round(r / QUANT) * QUANT * 100) / 100;
  function set(r, t) {
    r = Math.min(maxRatio(), Math.max(Math.min(floor, maxRatio()), q(r)));
    if (Math.abs(r - ratio) < 1e-6) return false;
    ratio = r; lastChange = t; changes++;
    o.apply(ratio);
    return true;
  }

  return {
    // 每幀呼叫。frameMs 為原始幀時間；moving 為角色/鏡頭是否移動中。
    tick(frameMs, moving) {
      if (!enabled) return ratio;
      const t = o.now();
      if (!(frameMs > 0) || frameMs > 250) return ratio; // 切分頁/載入卡頓不算
      ema = ema == null ? frameMs : ema + (frameMs - ema) * 0.1;
      if (moving) stillSince = t;
      const since = t - lastChange;
      const downAt = budgetMs * (moving ? 1.05 : 1.2);
      if (ema > downAt && since > 600) {
        // 超越越多降越多（最多 2 階）
        set(ratio - STEP_DOWN * (ema > budgetMs * 1.6 ? 2 : 1), t);
      } else if (!moving && ema < budgetMs * 0.7 && since > 1200 && t - stillSince > 1000 && ratio < maxRatio()) {
        set(ratio + STEP_UP, t);
      }
      return ratio;
    },
    // 既有畫質設定 / resize / 旋轉改變上限時呼叫。
    setBase(b) { base = b; if (ratio > maxRatio()) set(maxRatio(), o.now()); },
    // 既有 FPS 節流（engine degradeForFps level≥1）把上限壓到 1。
    setCap(c) { cap = c; if (ratio > maxRatio()) set(maxRatio(), o.now()); },
    get ratio() { return ratio; },
    get ema() { return ema; },
    state() { return { enabled, ratio, ema, budgetMs, floor, max: maxRatio(), base, cap, changes }; },
    disable() { enabled = false; },
  };
}
