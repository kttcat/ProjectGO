// crash-guard.js — TST runtime crash recovery (critical-path guard).
//
// The boot watchdog in index.html only covers the first 20s: if
// three.js/CDN/WebGL never come up it offers a reload. Errors AFTER
// boot (rAF loop, input handlers, async work) froze or blanked the
// demo with no way out and no record to report — the white-screen
// failure mode this demo has hit before. This classic script loads
// before the module entry, so it also catches module-eval throws:
//
//   - captures window error + unhandledrejection
//   - persists the last crash locally (nothing leaves the device)
//   - shows a recovery card: reload / copy error report / dismiss
//     (dismiss = keep playing if the error was transient)
//
// Benign noise (ResizeObserver loop notices) never shows the card.
// Pre-boot promise rejections are recorded but do not show the card
// (a failed fetch during load is not a dead page; the boot watchdog
// owns that case). Rollback: ?nocrashguard=1.
// Inline styles on purpose: the card must render even if style.css
// failed. Node-safe: pure helpers are exported for tests.
(function () {
  'use strict';

  var CRASH_KEY = 'projectgo_last_crash';
  var MAX_MESSAGE = 300;
  var MAX_STACK = 1200;
  var BENIGN = [
    'ResizeObserver loop limit exceeded',
    'ResizeObserver loop completed with undelivered notifications',
  ];

  function isBenignError(message) {
    var m = String(message || '');
    return BENIGN.some(function (b) { return m.indexOf(b) !== -1; });
  }

  // Normalize anything thrown/rejected into a bounded, JSON-safe record.
  function normalizeCrash(input, at) {
    var err = input && typeof input === 'object' ? input : null;
    var message = String((err && err.message) || input || 'unknown error').slice(0, MAX_MESSAGE);
    var stack = String((err && err.stack) || '').slice(0, MAX_STACK);
    return { message: message, stack: stack, at: String(at || ''), count: 1 };
  }

  // Same message again: count it, keep the first stack.
  function mergeCrash(prev, next) {
    if (prev && prev.message === next.message) {
      return {
        message: prev.message,
        stack: prev.stack || next.stack,
        at: next.at || prev.at,
        count: (prev.count || 1) + 1,
      };
    }
    return next;
  }

  function crashReportText(crash, href, ua) {
    if (!crash) return '';
    return [
      'ProjectGO TST crash report',
      'at: ' + (crash.at || '-'),
      'count: ' + (crash.count || 1),
      'url: ' + (href || '-'),
      'ua: ' + (ua || '-'),
      'error: ' + crash.message,
      crash.stack ? 'stack:\n' + crash.stack : '',
    ].filter(Boolean).join('\n');
  }

  var api = {
    CRASH_KEY: CRASH_KEY,
    isBenignError: isBenignError,
    normalizeCrash: normalizeCrash,
    mergeCrash: mergeCrash,
    crashReportText: crashReportText,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  window.__pgCrashGuard = api;

  try {
    if (new URLSearchParams(location.search).get('nocrashguard') === '1') return;
  } catch (e) { /* keep guard on */ }

  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* ignore */ } }

  var dismissed = {}; // message -> true, this session only
  var cardEl = null;

  function record(input) {
    var next = normalizeCrash(input, new Date().toISOString());
    if (isBenignError(next.message)) return null;
    var prev = null;
    try { prev = JSON.parse(lsGet(CRASH_KEY) || 'null'); } catch (e) { prev = null; }
    var merged = mergeCrash(prev, next);
    lsSet(CRASH_KEY, JSON.stringify(merged));
    return merged;
  }

  function copyText(text, btn) {
    function done(ok) { btn.textContent = ok ? '已複製 ✓' : '複製失敗'; }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { done(true); }, function () { done(false); });
      return;
    }
    try {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      done(document.execCommand('copy'));
      ta.remove();
    } catch (e) { done(false); }
  }

  function showCard(crash) {
    if (!document.body || dismissed[crash.message]) return;
    // 開機錯誤畫面（boot-guard.js）已在顯示：不再疊一張卡。
    if (document.getElementById('boot-fail')) return;
    if (cardEl) cardEl.remove();
    var box = document.createElement('div');
    box.id = 'crash-card';
    box.setAttribute('role', 'alertdialog');
    box.setAttribute('style', 'position:fixed;inset:0;display:flex;align-items:center;justify-content:center;background:rgba(10,14,26,0.92);z-index:70;padding:24px;box-sizing:border-box;');
    var panel = document.createElement('div');
    panel.setAttribute('style', 'max-width:420px;text-align:center;color:#e5e7eb;font-family:system-ui,sans-serif;');
    var h = document.createElement('h1');
    h.textContent = '出了點問題';
    h.setAttribute('style', 'font-size:22px;margin:0 0 12px;');
    var p = document.createElement('p');
    p.textContent = '畫面可能已停住。可以重新整理，或複製錯誤報告回報；如果還能玩，也可以先繼續。';
    p.setAttribute('style', 'line-height:1.6;margin:0 0 8px;');
    var detail = document.createElement('p');
    detail.textContent = crash.message;
    detail.setAttribute('style', 'font-size:13px;color:#9ca3af;word-break:break-word;margin:0 0 20px;');
    var row = document.createElement('div');
    row.setAttribute('style', 'display:flex;gap:10px;justify-content:center;flex-wrap:wrap;');
    function mkBtn(label, primary, onClick) {
      var b = document.createElement('button');
      b.type = 'button';
      b.textContent = label;
      b.setAttribute('style', 'font-size:16px;padding:12px 20px;border:0;border-radius:10px;cursor:pointer;min-height:44px;'
        + (primary ? 'background:#2e6fd8;color:#fff;' : 'background:#1f2937;color:#e5e7eb;'));
      b.addEventListener('click', onClick);
      return b;
    }
    row.appendChild(mkBtn('🔄 重新整理', true, function () { location.reload(); }));
    var copyBtn = mkBtn('📋 複製錯誤報告', false, function () {
      copyText(crashReportText(crash, location.href, navigator.userAgent), copyBtn);
    });
    row.appendChild(copyBtn);
    row.appendChild(mkBtn('✕ 繼續玩', false, function () {
      dismissed[crash.message] = true;
      box.remove();
      if (cardEl === box) cardEl = null;
    }));
    panel.appendChild(h);
    panel.appendChild(p);
    panel.appendChild(detail);
    panel.appendChild(row);
    box.appendChild(panel);
    document.body.appendChild(box);
    cardEl = box;
  }

  window.addEventListener('error', function (e) {
    // Resource load failures (img/link/script tags) bubble here with
    // no message; the boot watchdog owns dead-CDN, favicon 404s are
    // noise. Only real JS errors get the card.
    if (!e || (!e.message && !e.error)) return;
    var crash = record(e.error || e.message);
    if (crash) showCard(crash);
  });

  window.addEventListener('unhandledrejection', function (e) {
    var crash = record(e && e.reason);
    // Pre-boot rejections (e.g. a data fetch during load) are not a
    // dead page; only interrupt once the demo is actually running.
    if (crash && window.__pgBooted) showCard(crash);
  });
})();
