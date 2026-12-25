#!/usr/bin/env node
// Behavioural test for the SW update client inline in townplace/index.html.
// Runs the REAL inline script in a simulated page (node:vm) and drives the
// Safari gap scenarios: first install, visible update, hidden tab defer,
// controllerchange never delivered (frozen tab), bfcache pageshow restore,
// stale-tab register downgrade, two-window owner token.
// Then mutates the script (negative controls) and requires each mutation
// to be caught. This is a SIMULATION — not real Safari; see
// docs/townplace-sw-safari.md for the device checklist.
// Run: node tools/test_townplace_sw_client.mjs [repoRoot]
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const root = process.argv[2] || join(dirname(fileURLToPath(import.meta.url)), '..');
const html = readFileSync(join(root, 'townplace/index.html'), 'utf8');
const m = html.match(/<script>\s*(if \('serviceWorker' in navigator[\s\S]*?)<\/script>/);
if (!m) { console.error('FAIL: SW client inline script not found'); process.exit(1); }
const SRC = m[1];
const PAGE_V = (SRC.match(/sw\.js\?v=([^'"]+)/) || [])[1];
const ORIGIN = 'https://x.test/townplace/';

function page(src, { controllerV = PAGE_V, hidden = false, ownSavedAt = 4242, shell = controllerV, extra = [] } = {}) {
  let shellV = shell;
  const extraShells = [...extra];
  const win = {}; const doc = {}; const swL = {};
  const on = (t) => (type, fn) => { (t[type] ||= []).push(fn); };
  const fire = (t, type, ev = {}) => (t[type] || []).forEach((fn) => fn(ev));
  const state = { reloads: 0, registered: [], getReg: 0, stale: 0, flag: null, prereload: 0 };
  const sw = {
    controller: controllerV ? { scriptURL: `${ORIGIN}sw.js?v=${controllerV}` } : null,
    addEventListener: on(swL),
    register: (u) => { state.registered.push(u); return Promise.resolve({ update: () => Promise.resolve() }); },
    getRegistration: () => { state.getReg++; return Promise.resolve({ update: () => Promise.resolve() }); },
  };
  doc.hidden = hidden;
  doc.addEventListener = on(doc);
  const ctx = {
    navigator: { serviceWorker: sw },
    location: { search: '', href: ORIGIN + 'index.html', reload: () => { state.reloads++; } },
    document: doc,
    sessionStorage: { setItem: (k, v) => { if (k === 'townplace-sw-reload-restore') state.flag = v; } },
    addEventListener: on(win),
    dispatchEvent: (ev) => {
      if (ev.type === 'townplace-sw-stale') state.stale++;
      if (ev.type === 'townplace-sw-prereload') { state.prereload++; if (ev.detail) ev.detail.savedAt = ownSavedAt; }
      return true;
    },
    Event: class { constructor(type) { this.type = type; } },
    CustomEvent: class { constructor(type, o = {}) { this.type = type; this.detail = o.detail; } },
    caches: { keys: () => Promise.resolve([...(shellV ? [`townplace-shell-${shellV}`] : []), ...extraShells.map((v) => `townplace-shell-${v}`), 'other-cache']) },
    URL, console: { warn() {} }, setInterval: () => 0, setTimeout: () => 0, clearTimeout() {}, Date, String, Promise,
  };
  vm.runInNewContext(src, ctx);
  const tick = () => new Promise((r) => setImmediate(r));
  return {
    state,
    // swap(v): new worker whose scriptURL carries ?v=v; swapShell(v):
    // reg.update() path — scriptURL keeps the OLD ?v=, only the shell
    // cache name moves to the new build.
    swap(v) { sw.controller = v ? { scriptURL: `${ORIGIN}sw.js?v=${v}` } : null; shellV = v; },
    swapShell(v) { shellV = v; },
    async controllerchange() { fire(swL, 'controllerchange'); await tick(); },
    async show() { doc.hidden = false; fire(doc, 'visibilitychange'); await tick(); },
    async hide() { doc.hidden = true; fire(doc, 'visibilitychange'); await tick(); },
    async pageshow(persisted) { fire(win, 'pageshow', { persisted }); await tick(); },
    async load() { fire(win, 'load'); await new Promise((r) => setImmediate(r)); },
  };
}

const NEW = 'zzzz-newer-build';
const scenarios = {
  async 'first install: no controller then claim of same build -> no reload'(src) {
    const p = page(src, { controllerV: null, shell: null }); p.swap(PAGE_V); await p.controllerchange();
    return p.state.reloads === 0 && p.state.stale === 0;
  },
  async 'first session: install claim, then a later update still reloads'(src) {
    const p = page(src, { controllerV: null, shell: null }); p.swap(PAGE_V); await p.controllerchange();
    if (p.state.reloads !== 0) return false;
    p.swap(NEW); await p.controllerchange(); return p.state.reloads === 1;
  },
  async 'visible tab: newer controller -> exactly one reload, owner token flag'(src) {
    const p = page(src); p.swap(NEW); await p.controllerchange(); await p.controllerchange();
    return p.state.reloads === 1 && p.state.prereload === 1 && /^\d+:4242$/.test(p.state.flag || '');
  },
  async 'hidden tab: defers reload, goes read-only, reloads on foreground'(src) {
    const p = page(src, { hidden: true }); p.swap(NEW); await p.controllerchange();
    if (p.state.reloads !== 0 || p.state.stale !== 1) return false;
    await p.show(); return p.state.reloads === 1;
  },
  async 'Safari frozen tab: controllerchange never delivered -> reload on foreground'(src) {
    const p = page(src, { hidden: true }); p.swap(NEW); /* no event */ await p.show();
    return p.state.reloads === 1 && p.state.stale === 1;
  },
  async 'bfcache: pageshow.persisted after interrupted reload re-arms and reloads'(src) {
    const p = page(src); p.swap(NEW); await p.controllerchange();
    if (p.state.reloads !== 1) return false;
    await p.pageshow(true); return p.state.reloads === 2;
  },
  async 'reg.update path: scriptURL keeps old ?v=, controllerchange still reloads'(src) {
    const p = page(src); p.swapShell(NEW); await p.controllerchange();
    return p.state.reloads === 1;
  },
  async 'Safari frozen + reg.update path: only shell cache moved -> reload on foreground'(src) {
    const p = page(src, { hidden: true }); p.swapShell(NEW); await p.show();
    return p.state.reloads === 1;
  },
  async 'mid-install: old and new shell caches both present -> not stale'(src) {
    const p = page(src, { hidden: true, extra: [NEW] }); await p.show(); return p.state.reloads === 0;
  },
  async 'bfcache: non-persisted pageshow does nothing'(src) {
    const p = page(src); await p.pageshow(false); return p.state.reloads === 0;
  },
  async 'same-build tab: visibility churn never reloads'(src) {
    const p = page(src); await p.hide(); await p.show(); await p.pageshow(true);
    return p.state.reloads === 0 && p.state.stale === 0;
  },
  async 'stale tab load: never registers old SW_URL (downgrade guard)'(src) {
    const p = page(src, { controllerV: NEW, hidden: true }); await p.load();
    return p.state.registered.length === 0 && p.state.getReg === 1;
  },
  async 'fresh tab load: registers its own SW_URL'(src) {
    const p = page(src); await p.load();
    return p.state.registered.length === 1 && p.state.registered[0].includes(PAGE_V);
  },
  async 'two visible windows: each flag carries its own token'(src) {
    const a = page(src, { ownSavedAt: 111 }); const b = page(src, { ownSavedAt: 222 });
    a.swap(NEW); b.swap(NEW); await a.controllerchange(); await b.controllerchange();
    return /:111$/.test(a.state.flag) && /:222$/.test(b.state.flag);
  },
};

async function runAll(src) {
  const failed = [];
  for (const [name, fn] of Object.entries(scenarios)) {
    let ok = false;
    try { ok = await fn(src); } catch { ok = false; }
    if (!ok) failed.push(name);
  }
  return failed;
}

let failures = 0;
const base = await runAll(SRC);
for (const name of Object.keys(scenarios)) console.log(`${base.includes(name) ? 'FAIL' : 'ok'} ${name}`);
failures += base.length;

// Negative controls: each mutation removes one guard; the suite must catch it.
const mutations = [
  ['drop pageshow handler', (s) => s.replace("addEventListener('pageshow'", "addEventListener('pageshow-off'")],
  ['keep reloading stuck on bfcache', (s) => s.replace('reloading = false;\n    settle();', 'settle();')],
  ['register old SW_URL from stale tab', (s) => s.replace('(stale\n    ? ', '(false\n    ? ')],
  ['trust controllerchange only (no foreground recheck)', (s) => s.replace("if (!document.hidden) settle();", 'if (!document.hidden && pendingReload) settle();')],
  ['hidden tab reloads immediately', (s) => s.replace('if (document.hidden) { pendingReload = true; return; }', '')],
  ['no stale signal', (s) => s.replace("dispatchEvent(new Event('townplace-sw-stale'))", '0')],
  ['flag without owner token', (s) => s.replace("Date.now() + ':' + detail.savedAt", 'String(Date.now())')],
  ['reload on first-install controllerchange', (s) => s.replace('if (!hadController) { hadController = true; return; }', '')],
  ['first-session update ignored (const hadController)', (s) => s.replace('if (!hadController) { hadController = true; return; }', 'if (!hadController) return;')],
  ['no shell-cache stamp check', (s) => s.replace("return shells.length > 0 && !shells.includes('townplace-shell-' + PAGE_V);", 'return false;')],
  ['stale whenever any shell cache exists', (s) => s.replace("return shells.length > 0 && !shells.includes('townplace-shell-' + PAGE_V);", 'return shells.length > 0;')],
];
for (const [label, mut] of mutations) {
  const src = mut(SRC);
  if (src === SRC) { console.error(`FAIL negative control '${label}': mutation did not apply (script drifted)`); failures++; continue; }
  const caught = (await runAll(src)).length > 0;
  console.log(`${caught ? 'ok' : 'FAIL'} negative control caught: ${label}`);
  if (!caught) failures++;
}

if (failures) { console.error(`${failures} SW client test(s) failed`); process.exit(1); }
console.log(`townplace SW client: ${Object.keys(scenarios).length} scenarios + ${mutations.length} negative controls pass (simulated, not real Safari)`);
