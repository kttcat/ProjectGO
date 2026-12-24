// P0 negative-control / behaviour tests (2026-12-24): boot timeout
// covers body, applySave normalization invariants. Resident in CI.
import assert from 'node:assert';
import { loadManifest, loadQuest } from '../tst/js/manifest.js';
import { serializeGame, applySave } from '../townplace/src/55-save.js';

// Body stalls after headers: must resolve null within timeout, not hang.
globalThis.fetch = (url, { signal }) => Promise.resolve({
  ok: true, status: 200,
  text: () => new Promise((_, reject) => {
    signal.addEventListener('abort', () => reject(new Error('aborted')));
  }),
});
for (const load of [loadManifest, loadQuest]) {
  const t0 = Date.now();
  const out = await load('./x.yaml', 100);
  assert.equal(out, null, 'stalled body must resolve null');
  assert.ok(Date.now() - t0 < 2000, 'stalled body must time out promptly');
}

function fixture() {
  const island = {
    trees: [{ id: 't0', alive: true, locked: false, regrowAt: Infinity },
            { id: 't1', alive: false, locked: false, regrowAt: 500 }],
    bushes: [{ id: 'b0', food: 0, locked: false, regrowAt: 50 }],
  };
  const econ = { food: 10, wood: 10, time: 100, villagerCount: 7 };
  const villagers = [{ id: 'vOld', x: 0, z: 0 }, { id: 'v1', x: 0, z: 0 }];
  return { island, econ, villagers };
}
const save = {
  version: 2, layoutVersion: 1, seed: 3,
  econ: { food: 5, wood: 5, time: 100, villagerCount: 7, developedPlots: [] },
  trees: [{ id: 't0', alive: true, locked: false },              // old save: no regrowAt
          { id: 't1', alive: false, locked: false, regrowAt: 10 }], // overdue
  bushes: [{ id: 'b0', food: 0, locked: false, regrowAt: null }],
  villagers: [{ id: 'v1', x: 1, z: 2, xp: 3 }, { id: 'v2', x: 3, z: 4, xp: 0 }],
};
{
  const { island, econ, villagers } = fixture();
  assert.equal(applySave(structuredClone(save), island, econ, villagers, 3), true);
  assert.equal(island.trees[0].regrowAt, Infinity, 'old alive tree defaults Infinity');
  assert.equal(island.trees[1].regrowAt, 100, 'overdue regrow rebased to due-now');
  assert.equal(island.bushes[0].regrowAt, Infinity, 'null regrowAt is Infinity');
  assert.deepEqual(villagers.map((v) => v.id), ['v1', 'v2'], 'replace: set == save set');
  assert.equal(econ.villagerCount, 2, 'count normalized to actual length');
  assert.equal(econ.shrineRewardGranted, false, 'reward default false');
  const snap = JSON.stringify({ island, econ, villagers }, (k, v) => v === Infinity ? 'Inf' : v);
  assert.equal(applySave(structuredClone(save), island, econ, villagers, 3), true);
  assert.equal(JSON.stringify({ island, econ, villagers }, (k, v) => v === Infinity ? 'Inf' : v), snap, 'idempotent');
}
// Serialize roundtrip carries tree regrowAt.
{
  const { island, econ, villagers } = fixture();
  const raw = JSON.parse(serializeGame(3, island, econ, villagers));
  assert.equal(raw.trees[0].regrowAt, null);
  assert.equal(raw.trees[1].regrowAt, 500);
}
// Bad regrowAt type rejects atomically.
{
  const { island, econ, villagers } = fixture();
  const bad = structuredClone(save); bad.trees[0].regrowAt = 'soon';
  assert.equal(applySave(bad, island, econ, villagers, 3), false);
  assert.equal(econ.food, 10, 'no half-apply on reject');
}
// Layout mismatch: economy only (uyu chose a), villagers untouched.
{
  const { island, econ, villagers } = fixture();
  const old = structuredClone(save); delete old.layoutVersion;
  assert.equal(applySave(old, island, econ, villagers, 3), true);
  assert.deepEqual(villagers.map((v) => v.id), ['vOld', 'v1']);
}
console.log('P0 boot/save tests PASS');
