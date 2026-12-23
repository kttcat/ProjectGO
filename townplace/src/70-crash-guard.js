// 70-crash-guard: runtime crash recovery (critical-path guard).
// Startup already had a catch in 90-main, but errors AFTER start()
// (rAF loop, input handlers, async work, GPU context loss on
// phones) froze or blanked the game with no way out and no record
// to report. This guard, installed before the dynamic imports:
//   - captures window error + unhandledrejection + webglcontextlost
//   - persists the last crash locally (nothing leaves the device)
//   - shows a recovery card: reload / copy error report / dismiss
//     (dismiss = keep playing if the error was transient)
// Benign noise (ResizeObserver loop notices) never shows the card.
// Rollback: ?nocrashguard=1. Node-safe: tools/test.js imports the
// pure helpers; every browser global is guarded.

export const CRASH_KEY = 'townplace_last_crash';
const MAX_MESSAGE = 300;
const MAX_STACK = 1200;
const BENIGN = [
  'ResizeObserver loop limit exceeded',
  'ResizeObserver loop completed with undelivered notifications',
];

export function isBenignError(message) {
  const m = String(message || '');
  return BENIGN.some((b) => m.includes(b));
}

// Normalize anything thrown/rejected into a bounded, JSON-safe record.
export function normalizeCrash(input, at = '') {
  const err = input && typeof input === 'object' ? input : null;
  const message = String((err && err.message) || input || 'unknown error').slice(0, MAX_MESSAGE);
  const stack = String((err && err.stack) || '').slice(0, MAX_STACK);
  return { message, stack, at: String(at || ''), count: 1 };
}

// Same message again inside the window: count it, don't re-show.
export function mergeCrash(prev, next) {
  if (prev && prev.message === next.message)
    return { ...prev, count: (prev.count || 1) + 1, at: next.at || prev.at };
  return next;
}

export function crashReportText(crash, href = '', ua = '') {
  if (!crash) return '';
  return [
    'Townplace crash report',
    `at: ${crash.at || '-'}`,
    `count: ${crash.count || 1}`,
    `url: ${href || '-'}`,
    `ua: ${ua || '-'}`,
    `error: ${crash.message}`,
    crash.stack ? `stack:\n${crash.stack}` : '',
  ].filter(Boolean).join('\n');
}

function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* ignore */ } }

export function installCrashGuard() {
  if (typeof window === 'undefined' || typeof document === 'undefined') return false;
  if (new URLSearchParams(location.search).get('nocrashguard') === '1') return false;
  if (window.__townplaceCrashGuard) return true;
  window.__townplaceCrashGuard = true;

  let shownFor = '';
  const showCard = (crash) => {
    if (shownFor === crash.message && document.getElementById('crash-guard')) return;
    shownFor = crash.message;
    document.getElementById('crash-guard')?.remove();
    const card = document.createElement('div');
    card.id = 'crash-guard';
    card.setAttribute('role', 'alertdialog');
    card.style.cssText = 'position:fixed;left:12px;right:12px;top:calc(12px + env(safe-area-inset-top));z-index:99;background:rgba(43,38,32,.96);color:#f4efe6;border:2px solid #d9a441;border-radius:14px;padding:14px;font:14px/1.5 system-ui,sans-serif;box-shadow:0 8px 32px rgba(0,0,0,.45)';
    const title = document.createElement('div');
    title.textContent = '⚠️ 出了一點問題';
    title.style.cssText = 'font-weight:700;font-size:16px;margin-bottom:4px';
    const body = document.createElement('div');
    body.textContent = '自動存檔會保留最近進度。重新整理通常就能繼續；也可以複製錯誤報告回報。';
    const row = document.createElement('div');
    row.style.cssText = 'display:flex;gap:8px;margin-top:10px;flex-wrap:wrap';
    const mkBtn = (label, fn) => {
      const b = document.createElement('button');
      b.textContent = label;
      b.style.cssText = 'min-height:44px;padding:10px 14px;border-radius:8px;border:1px solid rgba(255,255,255,.4);background:rgba(255,255,255,.12);color:#fff;font-size:14px;cursor:pointer';
      b.addEventListener('click', fn);
      return b;
    };
    row.append(
      mkBtn('🔄 重新整理', () => location.reload()),
      mkBtn('📋 複製錯誤報告', async (e) => {
        const text = crashReportText(crash, location.href, navigator.userAgent);
        try { await navigator.clipboard.writeText(text); e.target.textContent = '✅ 已複製'; }
        catch (err) { e.target.textContent = '複製失敗'; }
      }),
      mkBtn('✕ 繼續玩', () => card.remove()),
    );
    card.append(title, body, row);
    document.body.appendChild(card);
  };

  const handle = (input) => {
    try {
      const next = normalizeCrash(input, new Date().toISOString());
      if (isBenignError(next.message)) return;
      let prev = null;
      try { prev = JSON.parse(lsGet(CRASH_KEY) || 'null'); } catch (e) { prev = null; }
      const merged = mergeCrash(prev, next);
      lsSet(CRASH_KEY, JSON.stringify(merged));
      showCard(merged);
    } catch (e) { /* the guard itself must never throw */ }
  };

  window.addEventListener('error', (e) => handle(e.error || e.message));
  window.addEventListener('unhandledrejection', (e) => handle(e.reason));
  // GPU reset / phone backgrounding can kill the WebGL context;
  // preventDefault allows restore, but a reload is the reliable path.
  document.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    handle(new Error('WebGL context lost (GPU reset)'));
  }, true);
  return true;
}
