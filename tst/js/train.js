// Real-time MTR next-train board (ticket 2026-12-13).
// Data: MTR Next Train API via DATA.GOV.HK, no key, CORS open
// (verified 2026-12-13: Access-Control-Allow-Origin *).
// 資料來源：港鐵／DATA.GOV.HK
// The board lives in the 手機 (pause) menu as a grouped card
// (moved out of #hud 2026-12-14, uyu: HUD stays clean). Polling
// only runs while that menu is open — opening it polls at once,
// closing it stops all timers (the power-saving choice; nobody
// reads a board they cannot see). While open: every 18s, hidden
// pages stop, failures back off 20s -> 40s -> 80s (cap). The 1s
// countdown tick is local only and never hits the network.
// Errors are read from the status field, not the HTTP code (the
// API returns HTTP 200 with status:0 on error/alert).

const API = 'https://rt.data.gov.hk/v1/transport/mtr/getSchedule.php';
const POLL_MS = 18000;
const BACKOFF_MS = [20000, 40000, 80000];

// Station labels + destination names (TC). dest codes come from the
// API; unknown codes fall back to the raw code, never invented.
const STATIONS = [
  { line: 'TWL', sta: 'TST', label: '尖沙咀站' },
  { line: 'TML', sta: 'ETS', label: '尖東站' },
];
const DEST_TC = { TSW: '荃灣', CEN: '中環', TUM: '屯門', WKS: '烏溪沙' };

let boardEl = null;
let pollTimer = null;
let tickTimer = null;
let failCount = 0;
let clockOffsetMs = 0; // server sys_time minus local clock, at fetch
let lastData = null;   // { [sta]: { UP: [...], DOWN: [...] } }
let alertText = null;  // special-arrangement / absence message
let active = false;    // menu open: polling + tick run only then

function parseApiTime(s) {
  // "2026-12-13 23:25:00" local HK time; parse as local fields.
  const m = /^(\d{4})-(\d{2})-(\d{2})[ ](\d{2}):(\d{2}):(\d{2})/.exec(s || '');
  if (!m) return NaN;
  return new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]).getTime();
}

function nextTrain(list) {
  if (!Array.isArray(list)) return null;
  return list.find((t) => t && t.valid !== 'N') || list[0] || null;
}

function fmtCountdown(train) {
  if (!train) return null;
  const dest = DEST_TC[train.dest] || train.dest || '';
  const t = parseApiTime(train.time);
  let mins;
  if (Number.isFinite(t)) {
    const remainMs = t - (Date.now() + clockOffsetMs);
    mins = Math.max(0, Math.round(remainMs / 60000));
  } else {
    mins = Math.max(0, parseInt(train.ttnt, 10) || 0);
  }
  return {
    dest: '往' + dest,
    when: mins <= 0 ? '即將到站' : mins + ' 分鐘',
    plat: train.plat ? train.plat + ' 號月台' : '',
  };
}

function el(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
}

// Left-aligned grouped rows (UIUX fix 2026-12-14): station subheader,
// one direction per row, destination left / minutes right.
function render() {
  if (!boardEl) return;
  boardEl.textContent = '';
  if (alertText) { boardEl.appendChild(el('div', 'train-status', alertText)); return; }
  if (!lastData) { boardEl.appendChild(el('div', 'train-status', '列車班次讀取中…')); return; }
  let any = false;
  for (const st of STATIONS) {
    const d = lastData[st.sta];
    if (!d) continue;
    any = true;
    boardEl.appendChild(el('p', 'train-station', st.label));
    const dirs = [fmtCountdown(nextTrain(d.UP)), fmtCountdown(nextTrain(d.DOWN))].filter(Boolean);
    if (!dirs.length) {
      boardEl.appendChild(el('div', 'train-status', '尾班車已開出／暫無班次'));
      continue;
    }
    for (const dir of dirs) {
      const row = el('div', 'train-row');
      const left = el('div', 'train-dest');
      left.appendChild(el('div', 'train-dest-main', dir.dest));
      if (dir.plat) left.appendChild(el('div', 'train-dest-sub', dir.plat));
      row.appendChild(left);
      row.appendChild(el('div', 'train-mins', dir.when));
      boardEl.appendChild(row);
    }
  }
  if (!any) boardEl.appendChild(el('div', 'train-status', '班次資料暫時無法取得'));
}

async function fetchStation(st) {
  const url = API + '?line=' + st.line + '&sta=' + st.sta + '&lang=TC';
  const res = await fetch(url);
  const json = await res.json();
  return json;
}

async function poll() {
  try {
    const results = await Promise.all(STATIONS.map(fetchStation));
    const data = {};
    let alert = null;
    results.forEach((json, i) => {
      const st = STATIONS[i];
      if (!json || json.status !== 1) {
        // status 0 = error or alert (special arrangements, data
        // absence, station suspension). Show a static line, never
        // a blank board.
        const msg = (json && json.message) || '';
        alert = /special/i.test(msg)
          ? '列車服務現有特別安排，詳見港鐵公布'
          : '班次資料暫時無法取得';
        return;
      }
      const sys = parseApiTime(json.sys_time);
      if (Number.isFinite(sys)) clockOffsetMs = sys - Date.now();
      const key = st.line + '-' + st.sta;
      data[st.sta] = (json.data && json.data[key]) || { UP: [], DOWN: [] };
    });
    if (Object.keys(data).length) { lastData = data; alertText = null; }
    else alertText = alert || '班次資料暫時無法取得';
    failCount = 0;
    schedule(POLL_MS);
  } catch (e) {
    // Network failure: keep the last board if we have one (stale
    // beats blank), otherwise the static fallback line.
    if (!lastData) alertText = '班次資料暫時無法取得';
    const wait = BACKOFF_MS[Math.min(failCount, BACKOFF_MS.length - 1)];
    failCount++;
    schedule(wait);
  }
  render();
}

function schedule(ms) {
  clearTimeout(pollTimer);
  if (!active || document.hidden) return; // reopening restarts polling
  pollTimer = setTimeout(poll, ms);
}

// Called by ui.js on 手機 menu open/close.
export function setTrainActive(on) {
  if (on === active) return;
  active = on;
  clearTimeout(pollTimer);
  clearInterval(tickTimer);
  tickTimer = null;
  if (active) {
    render();
    poll(); // fresh data the moment the board becomes visible
    tickTimer = setInterval(render, 1000); // local countdown only
  }
}

export function initTrain() {
  boardEl = document.getElementById('train-board');
  if (!boardEl) return;
  render(); // static placeholder until the menu first opens
  document.addEventListener('visibilitychange', () => {
    if (!active) return;
    if (document.hidden) {
      clearTimeout(pollTimer);
    } else {
      poll(); // refresh immediately on return to foreground
    }
  });
}
