// Real-time MTR next-train board (ticket 2026-12-13).
// Data: MTR Next Train API via DATA.GOV.HK, no key, CORS open
// (verified 2026-12-13: Access-Control-Allow-Origin *).
// 資料來源：港鐵／DATA.GOV.HK
// The board lives in the 手機 (pause) menu as a grouped card
// (moved out of #hud 2026-12-14, uyu: HUD stays clean). Opening
// it polls at once; while open every 18s, while closed a 60s
// background poll keeps the 3D trains on real ETAs, hidden
// pages stop, failures back off 20s -> 40s -> 80s (cap). The 1s
// countdown tick is local only and never hits the network.
// Errors are read from the status field, not the HTTP code (the
// API returns HTTP 200 with status:0 on error/alert).

import * as THREE from 'three';
import { model, modelCenter } from './state.js';

const API = 'https://rt.data.gov.hk/v1/transport/mtr/getSchedule.php';
const POLL_MS = 18000;
const BG_POLL_MS = 60000; // menu closed: keep ETA for the 3D trains
const BACKOFF_MS = [20000, 40000, 80000];
const FETCH_TIMEOUT_MS = 10000; // < POLL_MS: a stalled fetch must fail into backoff, not freeze polling forever (same class manifest.js timeout guards)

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
let active = false;    // menu open: 18s poll + 1s tick; closed: 60s bg poll
let pollInFlight = false;
let pollQueued = false; // a poll asked for mid-flight runs once after, never concurrently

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
    if (st.sta === 'TST') {
      const sc = trainScoreLine();
      if (sc) boardEl.appendChild(el('div', 'train-status', sc));
    }
  }
  if (!any) boardEl.appendChild(el('div', 'train-status', '班次資料暫時無法取得'));
}

async function fetchStation(st) {
  const url = API + '?line=' + st.line + '&sta=' + st.sta + '&lang=TC';
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, { signal: ctrl.signal });
    // Timeout covers body too: clear only after json() settles,
    // else a stalled body hangs poll() and schedule() never runs.
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

async function poll() {
  // Menu-open / visibility-return / timer can all ask at once;
  // concurrent polls race and the older response can overwrite
  // the newer board. Queue one rerun instead of overlapping.
  if (pollInFlight) { pollQueued = true; return; }
  pollInFlight = true;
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
    if (Object.keys(data).length) { lastData = data; alertText = null; feedEtaToSims(data); }
    else alertText = alert || '班次資料暫時無法取得';
    failCount = 0;
    schedule(POLL_MS);
  } catch (e) {
    // Network failure: keep the last board if we have one (stale
    // beats blank), otherwise the static fallback line.
    if (!lastData) { alertText = '班次資料暫時無法取得'; feedFallbackSims(); }
    const wait = BACKOFF_MS[Math.min(failCount, BACKOFF_MS.length - 1)];
    failCount++;
    schedule(wait);
  } finally {
    pollInFlight = false;
    if (pollQueued) {
      pollQueued = false;
      if (!document.hidden) poll();
    }
  }
  render();
}

function schedule(ms) {
  clearTimeout(pollTimer);
  if (document.hidden) return; // foreground return restarts polling
  // Menu open: 18s board refresh. Menu closed: 60s background ETA
  // so the timetable-driven 3D trains keep real arrival times.
  pollTimer = setTimeout(poll, active ? ms : Math.max(ms, BG_POLL_MS));
}

// Called by ui.js on 手機 menu open/close.
export function setTrainActive(on) {
  if (on === active) return;
  active = on;
  clearInterval(tickTimer);
  tickTimer = null;
  if (active) {
    render();
    poll(); // fresh data the moment the board becomes visible
    tickTimer = setInterval(render, 1000); // local countdown only
  } else {
    schedule(BG_POLL_MS);
  }
}

export function initTrain(deps = {}) {
  boardEl = document.getElementById('train-board');
  sceneRef = deps.scene || null;
  groundHeightRef = deps.groundHeight || (() => 0);
  if (!boardEl) return;
  render(); // static placeholder until the menu first opens
  poll(); // first ETA fetch drives the 3D trains even menu-closed
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      clearTimeout(pollTimer);
    } else {
      poll(); // refresh immediately on return to foreground
    }
  });
}

// ============================================================
// Timetable-driven opposing trains (ticket 2026-12-15, teaching
// #8 method borrowed, no seoul-line-2 code). One station: TST.
// Spec, fixed: 4 cars x 19m (shortened from the real 8-car set,
// labelled relative), width 3.1m, height 3.6m, vmax 16.7m/s
// (60km/h), accel 0.8m/s2, service brake 0.7m/s2, jerk limit
// 0.6m/s3, dwell 20s, fixed-step physics 1/60s (frame-rate
// independent). Stop centre = verified tst-station anchor raw
// (14,426); tracks are a RELATIVE surface simulation on the
// Salisbury Road band raw z 400/406 (per-metre footprint check
// 2026-12-15: zero building cells, x -65..135) — the real
// station is underground, this is not its track geometry.
// Arrival times come from the live ETA above; on API failure a
// 180s headway simulation runs and the board labels it 模擬班次.
// ============================================================
export const TRAIN_SPEC = {
  cars: 4, carLenM: 19, widthM: 3.1, heightM: 3.6,
  vmax: 16.7, accel: 0.8, brake: 0.7, jerk: 0.6, dwellSec: 20,
  stepSec: 1 / 60, stopRaw: [14, 426], trackRawZ: { UP: 400, DOWN: 406 },
  approachM: 110, fallbackHeadwaySec: 180,
};

export function createTrainSim(dirKey) {
  return {
    dirKey, dir: dirKey === 'UP' ? 1 : -1, phase: 'wait',
    u: 0, v: 0, a: 0, etaSec: null, source: null, dest: '',
    dwellLeft: 0, peakDecel: 0, peakJerk: 0, lastScore: null,
  };
}

// Pure fixed-step sim (node-testable). u = centre offset from the
// stop centre along travel direction (negative = approaching).
export function stepTrainSim(sim, dt) {
  const S = TRAIN_SPEC;
  if (sim.phase === 'wait') {
    if (sim.etaSec == null) return sim;
    sim.etaSec -= dt;
    // Approach from approachM on the braking curve (entry speed
    // ~11.8m/s; vmax would need 199m to stop) takes ~23s; start
    // when the timetable says so, so arrival meets ETA.
    if (sim.etaSec <= 23) {
      sim.phase = 'approach'; sim.u = -S.approachM;
      sim.v = Math.sqrt(2 * S.brake * 0.72 * S.approachM);
      sim.a = 0; sim.peakDecel = 0; sim.peakJerk = 0;
    }
    return sim;
  }
  if (sim.phase === 'dwell') {
    sim.dwellLeft -= dt;
    if (sim.dwellLeft <= 0) sim.phase = 'depart';
    return sim;
  }
  if (sim.phase === 'approach' || sim.phase === 'depart') {
    if (sim.etaSec != null) sim.etaSec -= dt;
    let targetA;
    if (sim.phase === 'approach') {
      const dist = Math.max(0, -sim.u);
      // Braking curve with margin (0.72x service brake): tracking
      // the exact curve with a jerk limit overshoots the stop.
      let vAllow = Math.min(S.vmax, Math.sqrt(2 * S.brake * 0.72 * dist) + 0.03);
      if (dist < 4) vAllow = Math.min(vAllow, Math.max(0.22, dist * 0.32)); // creep-in
      targetA = Math.max(-S.brake, Math.min(S.accel * 0.5, (vAllow - sim.v) * 2.4 - (sim.v > vAllow ? 0.25 : 0)));
    } else {
      targetA = sim.v < S.vmax ? S.accel : 0;
    }
    const da = Math.max(-S.jerk * dt, Math.min(S.jerk * dt, targetA - sim.a));
    sim.peakJerk = Math.max(sim.peakJerk, Math.abs(da) / dt);
    sim.a += da;
    sim.peakDecel = Math.max(sim.peakDecel, -sim.a);
    sim.v = Math.max(0, sim.v + sim.a * dt);
    sim.u += sim.v * dt;
    if (sim.phase === 'approach' && sim.u >= -0.04 && sim.v < 0.6) {
      // Stop: score precision / comfort / punctuality from state.
      const stopErrorM = sim.u;
      sim.u = Math.min(sim.u, 0.5); sim.v = 0; sim.a = 0;
      sim.lastScore = scoreStop(sim, stopErrorM);
      sim.phase = 'dwell'; sim.dwellLeft = S.dwellSec;
    } else if (sim.phase === 'depart' && sim.u > S.approachM + 30) {
      sim.phase = 'wait'; sim.etaSec = null; sim.v = 0; sim.a = 0;
      if (sim.source === 'fallback') sim.etaSec = S.fallbackHeadwaySec;
    }
  }
  return sim;
}

export function scoreStop(sim, stopErrorM) {
  const precision = Math.max(0, 100 - Math.abs(stopErrorM) * 120);
  const comfort = Math.max(0, 100
    - Math.max(0, sim.peakDecel - 0.7) * 160
    - Math.max(0, sim.peakJerk - 0.5) * 60);
  const lateSec = sim.etaSec == null ? 0 : -sim.etaSec;
  const punctuality = Math.max(0, 100 - Math.abs(lateSec) * 4);
  return {
    dest: sim.dest, source: sim.source,
    stopErrorM: +stopErrorM.toFixed(2),
    peakDecel: +sim.peakDecel.toFixed(2),
    peakJerk: +sim.peakJerk.toFixed(2),
    lateSec: +lateSec.toFixed(1),
    precision: Math.round(precision), comfort: Math.round(comfort),
    punctuality: Math.round(punctuality),
    total: Math.round((precision + comfort + punctuality) / 3),
  };
}

const sims = { UP: createTrainSim('UP'), DOWN: createTrainSim('DOWN') };
let simSourceLabel = null;

function feedEtaToSims(data) {
  const d = data.TST;
  if (!d) return;
  simSourceLabel = '實時班次驅動';
  for (const key of ['UP', 'DOWN']) {
    const t = nextTrain(d[key]);
    const sim = sims[key];
    if (!t || sim.phase !== 'wait') continue;
    const at = parseApiTime(t.time);
    const eta = Number.isFinite(at)
      ? (at - (Date.now() + clockOffsetMs)) / 1000
      : (parseInt(t.ttnt, 10) || 0) * 60;
    sim.etaSec = Math.max(0, eta);
    sim.source = 'eta';
    sim.dest = DEST_TC[t.dest] || t.dest || '';
  }
}

function feedFallbackSims() {
  simSourceLabel = '模擬班次（API 失敗，180 秒間隔）';
  for (const key of ['UP', 'DOWN']) {
    const sim = sims[key];
    if (sim.phase === 'wait' && sim.etaSec == null) {
      sim.etaSec = key === 'UP' ? 30 : 120; // opposing offset
      sim.source = 'fallback';
      sim.dest = key === 'UP' ? '荃灣' : '中環';
    }
  }
}

function trainScoreLine() {
  const parts = [];
  if (simSourceLabel) parts.push(simSourceLabel);
  for (const key of ['UP', 'DOWN']) {
    const sc = sims[key].lastScore;
    if (sc) parts.push('往' + sc.dest + '停站 ' + sc.total + ' 分（精準 '
      + sc.precision + '／舒適 ' + sc.comfort + '／準時 ' + sc.punctuality + '）');
  }
  return parts.length ? parts.join('；') : null;
}

// --- 3D: procedural train + track, built once the map model is in.
let sceneRef = null;
let groundHeightRef = () => 0;
let trainGroup = null;
const trainMeshes = {};
let stepAcc = 0;

function buildTrainScene() {
  const S = TRAIN_SPEC;
  const g = new THREE.Group();
  const cx = S.stopRaw[0] - modelCenter.x;
  const railMat = new THREE.MeshStandardMaterial({ color: 0x5a5f66, roughness: 0.5, metalness: 0.6 });
  const bedMat = new THREE.MeshStandardMaterial({ color: 0x8d8d90, roughness: 1 });
  for (const key of ['UP', 'DOWN']) {
    const z = S.trackRawZ[key] - modelCenter.z;
    const y = groundHeightRef(cx, z, 50);
    const bed = new THREE.Mesh(new THREE.BoxGeometry(220, 0.18, 3.6), bedMat);
    bed.position.set(cx, y + 0.09, z); bed.receiveShadow = true; g.add(bed);
    for (const off of [-0.72, 0.72]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(220, 0.14, 0.08), railMat);
      rail.position.set(cx, y + 0.25, z + off); g.add(rail);
    }
    // Train: 4 cars, silver body, red stripe (TWL), dark windows.
    const train = new THREE.Group();
    const bodyMat = new THREE.MeshStandardMaterial({ color: 0xd7dade, roughness: 0.35, metalness: 0.4 });
    const stripeMat = new THREE.MeshStandardMaterial({ color: 0xc8102e, roughness: 0.5 });
    const winMat = new THREE.MeshStandardMaterial({ color: 0x1c2733, roughness: 0.2, metalness: 0.3 });
    for (let i = 0; i < S.cars; i++) {
      const car = new THREE.Group();
      const body = new THREE.Mesh(new THREE.BoxGeometry(S.carLenM - 0.6, S.heightM, S.widthM), bodyMat);
      body.position.y = S.heightM / 2 + 0.4; body.castShadow = true; car.add(body);
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(S.carLenM - 0.55, 0.5, S.widthM + 0.04), stripeMat);
      stripe.position.y = 1.1; car.add(stripe);
      const win = new THREE.Mesh(new THREE.BoxGeometry(S.carLenM - 0.55, 0.9, S.widthM + 0.04), winMat);
      win.position.y = 2.7; car.add(win);
      car.position.x = (i - (S.cars - 1) / 2) * S.carLenM;
      train.add(car);
    }
    train.position.set(cx, y + 0.32, z);
    train.visible = false;
    g.add(train);
    trainMeshes[key] = { train, cx, y: y + 0.32, z };
  }
  sceneRef.add(g);
  trainGroup = g;
}

// Called every frame from animate(); physics runs fixed-step.
export function updateTrain(dt) {
  stepAcc += Math.min(dt, 0.25);
  while (stepAcc >= TRAIN_SPEC.stepSec) {
    stepTrainSim(sims.UP, TRAIN_SPEC.stepSec);
    stepTrainSim(sims.DOWN, TRAIN_SPEC.stepSec);
    stepAcc -= TRAIN_SPEC.stepSec;
  }
  if (!sceneRef) return;
  if (!trainGroup) {
    if (!model) return; // wait for the map frame (modelCenter)
    buildTrainScene();
  }
  for (const key of ['UP', 'DOWN']) {
    const sim = sims[key];
    const m = trainMeshes[key];
    const show = sim.phase !== 'wait';
    m.train.visible = show;
    if (show) m.train.position.x = m.cx + sim.dir * sim.u;
  }
}

export function getTrainSims() { return sims; } // measure/harness access
