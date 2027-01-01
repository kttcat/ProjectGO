// boot-guard.js — TST 崩潰降級（lite 0/1/2）＋分段開機進度（P0-3）.
//
// 為什麼：手機瀏覽器在開機（建 renderer、下載解析 GLB、編譯 shader）
// 時被 OOM 殺掉，分頁直接消失，不會觸發任何 JS 事件；下次開還是同樣
// 設定、同樣崩。crash-guard.js 只管「活著時拋錯」，engine.js 的
// projectgo_oom_pending 只管 GLB 檔案級降級。本檔補上「整體畫質級」：
//
//   - 開機每一段寫 localStorage（綁 BUILD_VERSION、有效期）
//   - 下次開啟時發現上次「沒走完」且「不是正常離開」→ lite +1（上限 2）
//   - pagehide = 正常離開（關分頁、重整、導走），不升級
//     visibilitychange→hidden = 切到背景（系統之後殺掉背景分頁不算
//     崩潰），不升級
//   - ?lite=0|1|2 強制指定，不寫入、不影響自動記錄
//   - 降回：見 decideLevel() 註解
//
// 分段開機：main.js 以 stage(name, fn) 包每一段，段間讓出主執行緒，
// 進度依每段實測耗時（指數移動平均）校正權重；進度條只動 transform
// / opacity；開機期間遮罩攔截輸入。WebGL2 不支援、模組載入失敗、
// boot() 拋錯 → 繁中錯誤畫面＋重試按鈕，不白屏。
//
// classic script，必須在 crash-guard.js 與 module entry 之前載入
// （engine.js 在 module eval 就建 renderer，要先知道 lite 級）。
// Inline styles on purpose：style.css 載入失敗也要能顯示。
// Node-safe：純函式 export 供 tools/test_boot_guard.mjs 測試。
// 回滾：?nobootguard=1（level 固定 0、不記錄、不顯示遮罩）。
(function () {
  'use strict';

  var BOOT_KEY = 'projectgo_boot';        // 本次/上次開機紀錄
  var TIMING_KEY = 'projectgo_boot_timing'; // 每段耗時 EMA（進度校正）
  var MAX_LEVEL = 2;
  // 上次開機紀錄多久內算數：超過就當沒發生過（隔天開不該被昨天的
  // 崩潰拖累）。
  var CRASH_TTL_MS = 30 * 60 * 1000;
  // 自動降級「黏著」多久：崩過一次的裝置，接下來一天內先維持低畫質。
  var STICKY_TTL_MS = 24 * 60 * 60 * 1000;
  // 黏著期內，在該 lite 級連續正常開機完成 N 次 → 降回一級（試探）。
  var STEP_DOWN_AFTER = 2;

  // ---------- 純函式（可測） ----------

  function clampLevel(n) {
    n = Math.floor(Number(n));
    if (!isFinite(n) || n < 0) return 0;
    return n > MAX_LEVEL ? MAX_LEVEL : n;
  }

  // 解析 ?lite=：只接受 0/1/2，其餘（含空值）視為未指定 → null。
  function parseForced(search) {
    var m = /[?&]lite=([^&#]*)/.exec(String(search || ''));
    if (!m || !/^[012]$/.test(m[1])) return null;
    return Number(m[1]);
  }

  // 上次開機是否「疑似崩潰」：同版本、有效期內、沒走完、沒正常離開、
  // 沒進背景。forced 開機不留紀錄，所以不會被算進來。
  function wasCrash(prev, version, now) {
    if (!prev || typeof prev !== 'object') return false;
    if (prev.v !== version) return false;
    if (!(now - Number(prev.at) < CRASH_TTL_MS) || Number(prev.at) > now) return false;
    return !prev.done && !prev.left && !prev.hidden;
  }

  // 決定本次 lite 級。回傳 { level, reason, sticky, okRuns }。
  // 降回策略（避免誤判鎖死低畫質）：
  //   1. 換 BUILD_VERSION → 歸零（新版可能已修好）
  //   2. 黏著超過 STICKY_TTL_MS（24h）→ 歸零
  //   3. 在黏著級正常開機完成 STEP_DOWN_AFTER（2）次 → 降一級試探；
  //      試探級再崩 → 回到 +1，okRuns 重算
  //   4. ?lite=0 可隨時手動強制滿畫質（不改紀錄）
  function decideLevel(prev, version, now, forced) {
    if (forced !== null && forced !== undefined) {
      return { level: clampLevel(forced), reason: 'forced', sticky: null, okRuns: 0 };
    }
    var p = prev && typeof prev === 'object' && prev.v === version ? prev : null;
    var sticky = p && p.sticky ? p.sticky : null; // { level, since }
    if (sticky && !(now - Number(sticky.since) < STICKY_TTL_MS)) sticky = null;
    var base = sticky ? clampLevel(sticky.level) : 0;
    var okRuns = sticky ? Number(p.okRuns) || 0 : 0;
    if (p && wasCrash(p, version, now)) {
      var lvl = clampLevel(clampLevel(p.level) + 1);
      return { level: lvl, reason: 'crash', sticky: { level: lvl, since: now }, okRuns: 0 };
    }
    if (sticky && okRuns >= STEP_DOWN_AFTER) {
      var down = clampLevel(base - 1);
      return { level: down, reason: down ? 'step-down' : 'recovered',
               sticky: down ? { level: down, since: now } : null, okRuns: 0 };
    }
    return { level: base, reason: sticky ? 'sticky' : 'normal', sticky: sticky, okRuns: okRuns };
  }

  // 每級的渲染參數（engine.js / tiles.js / main.js 讀這裡，不各自寫死）。
  function liteProfile(level) {
    var l = clampLevel(level);
    return {
      level: l,
      pixelRatioCap: l === 0 ? 1.5 : l === 1 ? 1 : 0.75,
      antialias: l === 0,              // 仍受 isMobile 限制
      shadowMapSize: l === 0 ? 1024 : 512,
      shadowsDefault: l < 2,           // 仍受 isMobile 限制；玩家手動開關優先
      environment: l < 2,              // PMREM 環境光（l2 跳過）
      deferOptional: l >= 1,           // 天氣/單磚試驗等非必要模組延到首幀後
      skipOptional: l >= 2,            // l2 直接跳過非必要模組
      tileLoadRadius: l === 0 ? 120 : l === 1 ? 90 : 60, // 十磚串流半徑（十磚預設開，?tiles=0 回退）
      tileConcurrency: l === 0 ? 2 : 1,
    };
  }

  // 進度權重：每段預期耗時（上次實測 EMA，沒有就用預設 1）正規化。
  function stageWeights(names, timing) {
    var t = timing && typeof timing === 'object' ? timing : {};
    var raw = names.map(function (n) {
      var ms = Number(t[n]);
      return isFinite(ms) && ms > 0 ? Math.max(ms, 1) : 30;
    });
    var sum = raw.reduce(function (a, b) { return a + b; }, 0) || 1;
    return raw.map(function (x) { return x / sum; });
  }

  function emaTiming(prevMs, nextMs) {
    var p = Number(prevMs);
    if (!isFinite(p) || p <= 0) return Math.round(nextMs);
    return Math.round(p * 0.6 + nextMs * 0.4);
  }

  var api = {
    BOOT_KEY: BOOT_KEY, TIMING_KEY: TIMING_KEY, MAX_LEVEL: MAX_LEVEL,
    CRASH_TTL_MS: CRASH_TTL_MS, STICKY_TTL_MS: STICKY_TTL_MS, STEP_DOWN_AFTER: STEP_DOWN_AFTER,
    clampLevel: clampLevel, parseForced: parseForced, wasCrash: wasCrash,
    decideLevel: decideLevel, liteProfile: liteProfile,
    stageWeights: stageWeights, emaTiming: emaTiming,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  // ---------- 瀏覽器端 ----------

  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* ignore */ } }
  function lsJson(k) { try { return JSON.parse(lsGet(k) || 'null'); } catch (e) { return null; } }

  var off = /[?&]nobootguard=1/.test(location.search);
  // BUILD_VERSION 由 index.html 的 ?v= 帶進來（check_wiring 檢查一致）。
  var version = '';
  try {
    var me = document.currentScript && document.currentScript.src;
    var vm = /[?&]v=([^&#]+)/.exec(me || '');
    version = vm ? decodeURIComponent(vm[1]) : '';
  } catch (e) { version = ''; }

  var forced = off ? 0 : parseForced(location.search);
  var prev = off ? null : lsJson(BOOT_KEY);
  var decision = decideLevel(prev, version, Date.now(), forced);
  var rec = null; // 本次紀錄（forced/off 不寫）
  if (!off && decision.reason !== 'forced') {
    rec = { v: version, at: Date.now(), level: decision.level, stage: 'html',
            done: false, left: false, hidden: false,
            sticky: decision.sticky, okRuns: decision.okRuns };
    lsSet(BOOT_KEY, JSON.stringify(rec));
  }
  function save() { if (rec) lsSet(BOOT_KEY, JSON.stringify(rec)); }

  // 正常離開 / 進背景：只在開機未完成時有意義，標記後就不會被當崩潰。
  window.addEventListener('pagehide', function () { if (rec && !rec.done) { rec.left = true; save(); } });
  document.addEventListener('visibilitychange', function () {
    if (rec && !rec.done && document.visibilityState === 'hidden') { rec.hidden = true; save(); }
  });
  // bfcache 回來：重新視為開機中的同一次，不重新判級。
  window.addEventListener('pageshow', function (e) {
    if (e.persisted && rec && !rec.done) { rec.left = false; rec.hidden = false; save(); }
  });

  // ---------- 遮罩＋進度 ----------
  var overlay = null, fill = null, label = null, booting = !off;
  var stageNames = [], weights = [], doneWeight = 0, timing = lsJson(TIMING_KEY) || {};

  function blockInput(e) {
    if (!booting) return;
    if (errorEl && errorEl.contains(e.target)) return; // 重試按鈕要能按
    e.stopPropagation();
    if (e.cancelable && e.type !== 'keydown') e.preventDefault();
    if (e.type === 'keydown') e.preventDefault();
  }
  ['keydown', 'keyup', 'pointerdown', 'pointerup', 'touchstart', 'touchend', 'wheel', 'click', 'contextmenu']
    .forEach(function (t) { window.addEventListener(t, blockInput, { capture: true, passive: false }); });

  function buildOverlay() {
    if (overlay || off || !document.body) return;
    overlay = document.createElement('div');
    overlay.id = 'boot-overlay';
    overlay.setAttribute('aria-busy', 'true');
    overlay.setAttribute('style', 'position:fixed;inset:0;z-index:65;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;background:#0a0e1a;color:#e5e7eb;font-family:system-ui,sans-serif;transition:opacity .35s;opacity:1;touch-action:none;');
    var t = document.createElement('div');
    t.textContent = '尖沙咀 3D 開機中';
    t.setAttribute('style', 'font-size:18px;letter-spacing:.06em;');
    var track = document.createElement('div');
    track.setAttribute('style', 'width:min(260px,70vw);height:6px;border-radius:3px;background:#1f2937;overflow:hidden;');
    fill = document.createElement('div');
    fill.id = 'boot-fill';
    fill.setAttribute('style', 'width:100%;height:100%;background:#2e6fd8;transform-origin:0 50%;transform:scaleX(0.02);transition:transform .25s ease-out;will-change:transform;');
    track.appendChild(fill);
    label = document.createElement('div');
    label.setAttribute('style', 'font-size:13px;color:#9ca3af;min-height:1.2em;');
    label.textContent = decision.level ? liteNote() : '準備中…';
    overlay.appendChild(t); overlay.appendChild(track); overlay.appendChild(label);
    document.body.appendChild(overlay);
  }
  function liteNote() {
    var why = decision.reason === 'forced' ? '（網址指定）'
      : decision.reason === 'crash' ? '（上次開機未完成，自動降低畫質）' : '（延續上次降級）';
    return '低畫質模式 ' + decision.level + why;
  }
  function setProgress(p) { if (fill) fill.style.transform = 'scaleX(' + Math.max(0.02, Math.min(1, p)).toFixed(3) + ')'; }

  function yieldMain() {
    return new Promise(function (r) {
      if (window.scheduler && typeof window.scheduler.yield === 'function') window.scheduler.yield().then(r, r);
      else setTimeout(r, 0);
    });
  }

  // main.js 呼叫：plan(['manifest','engine',...]) 先宣告段落。
  function plan(names) {
    stageNames = names.slice();
    weights = stageWeights(stageNames, timing);
    doneWeight = 0;
    buildOverlay();
  }
  // stage(name, fn)：記錄段落 → 跑 fn → 量耗時 → 推進度 → 讓出主執行緒。
  function stage(name, fn) {
    if (rec) { rec.stage = name; save(); }
    buildOverlay();
    var i = stageNames.indexOf(name);
    if (label && !decision.level) label.textContent = stageLabel(name);
    var t0 = performance.now();
    return Promise.resolve().then(fn).then(function (out) {
      var ms = performance.now() - t0;
      timing[name] = emaTiming(timing[name], ms);
      if (i >= 0) doneWeight += weights[i];
      setProgress(doneWeight);
      return yieldMain().then(function () { return out; });
    });
  }
  var LABELS = { manifest: '讀取城市資料…', engine: '建立畫面…', player: '準備角色…',
    systems: '準備街道與人物…', ui: '準備介面…', extras: '準備列車與音效…', entry: '開始載入地圖…', loop: '第一個畫面…' };
  function stageLabel(n) { return LABELS[n] || '載入中…'; }

  // 段落全走完（首幀出來）：收遮罩、放開輸入。紀錄等 done() 才結案。
  function ready() {
    booting = false;
    lsSet(TIMING_KEY, JSON.stringify(timing));
    setProgress(1);
    if (overlay) {
      var o = overlay; overlay = null;
      o.style.opacity = '0'; o.style.pointerEvents = 'none';
      setTimeout(function () { o.remove(); }, 400);
    }
  }
  // 可操作（GLB 載入完成、controllable）：本次開機結案。
  function done() {
    if (!rec || rec.done) return;
    rec.done = true; rec.stage = 'done';
    if (rec.sticky) rec.okRuns = (Number(rec.okRuns) || 0) + 1;
    save();
  }

  // ---------- 錯誤畫面 ----------
  var errorEl = null;
  var ERR = {
    webgl2: ['這部裝置無法顯示 3D', '瀏覽器不支援 WebGL2，或硬體加速被關閉。請更新瀏覽器、開啟硬體加速，或換一部裝置。'],
    network: ['載入失敗', '程式檔下載失敗，可能是網路中斷或連線不穩。請確認網路後重試。'],
    boot: ['開機失敗', '開機過程出錯，可能是檔案損壞或網路不穩。可以重試；若一再發生，請截圖此畫面回報。'],
    timeout: ['載入逾時', '等了很久還沒載入完成，可能是網路很慢或裝置不支援 WebGL。請確認網路後重試。'],
  };
  function fail(kind, detail) {
    booting = true; // 錯誤畫面期間仍攔截遊戲輸入（重試按鈕除外）
    if (errorEl || !document.body) return;
    var card = document.getElementById('crash-card'); if (card) card.remove();
    var b = document.getElementById('boot-error'); if (b) b.remove();
    if (overlay) { overlay.remove(); overlay = null; }
    var msg = ERR[kind] || ERR.boot;
    errorEl = document.createElement('div');
    errorEl.id = 'boot-fail';
    errorEl.setAttribute('role', 'alertdialog');
    errorEl.setAttribute('data-kind', kind);
    errorEl.setAttribute('style', 'position:fixed;inset:0;z-index:80;display:flex;align-items:center;justify-content:center;background:#0a0e1a;padding:24px;box-sizing:border-box;');
    var panel = document.createElement('div');
    panel.setAttribute('style', 'max-width:420px;text-align:center;color:#e5e7eb;font-family:system-ui,sans-serif;');
    var h = document.createElement('h1'); h.textContent = msg[0];
    h.setAttribute('style', 'font-size:22px;margin:0 0 12px;');
    var p = document.createElement('p'); p.textContent = msg[1];
    p.setAttribute('style', 'line-height:1.6;margin:0 0 8px;');
    var d = document.createElement('p');
    d.textContent = (detail ? String(detail).slice(0, 200) + ' · ' : '') + '版本 ' + (version || '-');
    d.setAttribute('style', 'font-size:12px;color:#9ca3af;word-break:break-word;margin:0 0 20px;');
    var btn = document.createElement('button');
    btn.type = 'button'; btn.id = 'boot-retry'; btn.textContent = '重試';
    btn.setAttribute('style', 'font-size:17px;padding:12px 32px;border:0;border-radius:10px;background:#2e6fd8;color:#fff;cursor:pointer;min-height:44px;');
    btn.addEventListener('click', function () { location.reload(); });
    panel.appendChild(h); panel.appendChild(p); panel.appendChild(d); panel.appendChild(btn);
    errorEl.appendChild(panel);
    document.body.appendChild(errorEl);
    // 失敗不是崩潰：標記離開語意，避免下次被誤升 lite。
    if (rec && !rec.done) { rec.left = true; save(); }
  }

  // WebGL2 偵測（three r18x 只走 WebGL2）。
  var hasWebGL2 = true;
  try {
    var c = document.createElement('canvas');
    hasWebGL2 = !!(window.WebGL2RenderingContext && c.getContext('webgl2'));
  } catch (e) { hasWebGL2 = false; }
  if (/[?&]nowebgl2=1/.test(location.search)) hasWebGL2 = false; // 測試用

  // 開機期間的 JS 錯誤（module eval 拋錯、壞檔）→ 錯誤畫面。
  window.addEventListener('error', function (e) {
    if (off || window.__pgBooted || errorEl) return;
    if (!e || (!e.message && !e.error)) return; // 資源 404 由 script onerror / watchdog 處理
    fail('boot', (e.error && e.error.message) || e.message);
  });

  window.__pgBootGuard = {
    level: decision.level, reason: decision.reason, profile: liteProfile(decision.level),
    hasWebGL2: hasWebGL2, enabled: !off,
    plan: plan, stage: stage, ready: ready, done: done, fail: fail,
    record: function () { return rec ? JSON.parse(JSON.stringify(rec)) : null; },
  };
  for (var k in api) window.__pgBootGuard[k] = api[k];

  function onBody() {
    if (!hasWebGL2) { fail('webgl2', 'WebGL2RenderingContext 不可用'); return; }
    buildOverlay();
  }
  if (document.body) onBody(); else document.addEventListener('DOMContentLoaded', onBody);
})();
