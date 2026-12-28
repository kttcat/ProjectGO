// Building merge client (2026-12-18): grid-cell concat of atlas
// building geometry in a worker, prewarmed while the GLB downloads
// so spawn cost hides behind network time.
//
// Fallback is honest about buffer ownership:
// - No worker / spawn failure / postMessage throws BEFORE dispatch:
//   the chunk buffers are still ours, so the same merge runs inline.
// - Error AFTER dispatch: buffers were transferred (detached), a
//   sync re-merge would read zeros — never pretend otherwise. The
//   promise rejects and the caller keeps the original per-building
//   meshes (they are only removed after a successful merge).
// - Timeout AFTER dispatch (2026-12-28 P1): same ownership fact, so
//   terminate()+reject, never a sync fallback on detached buffers.
//   Terminating also frees the stuck worker; the next merge call
//   runs sync-no-worker until prewarmMergeWorker() spawns a fresh one.
let worker = null;
export function prewarmMergeWorker() {
  if (worker) return true;
  try {
    // Inherit ?v=BUILD_VERSION from this module's URL (importmap) so
    // the worker script is cache-busted with the rest of the build.
    const workerUrl = new URL('./merge-worker.js', import.meta.url);
    workerUrl.search = new URL(import.meta.url).search;
    worker = new Worker(workerUrl, { type: 'module' });
  } catch (e) { worker = null; }
  return !!worker;
}


function transformChunk(c) {
  const m = c.mat, nm = c.nmat, pos = c.pos, nor = c.nor;
  for (let i = 0; i < pos.length; i += 3) {
    const x = pos[i], y = pos[i + 1], z = pos[i + 2];
    pos[i] = m[0] * x + m[4] * y + m[8] * z + m[12];
    pos[i + 1] = m[1] * x + m[5] * y + m[9] * z + m[13];
    pos[i + 2] = m[2] * x + m[6] * y + m[10] * z + m[14];
    const nx = nor[i], ny = nor[i + 1], nz = nor[i + 2];
    let ox = nm[0] * nx + nm[3] * ny + nm[6] * nz;
    let oy = nm[1] * nx + nm[4] * ny + nm[7] * nz;
    let oz = nm[2] * nx + nm[5] * ny + nm[8] * nz;
    const il = 1 / (Math.hypot(ox, oy, oz) || 1);
    nor[i] = ox * il; nor[i + 1] = oy * il; nor[i + 2] = oz * il;
  }
}

function mergeSync(chunks) {
  for (const c of chunks) transformChunk(c);
  const cells = new Map();
  for (const c of chunks) {
    if (!cells.has(c.cell)) cells.set(c.cell, []);
    cells.get(c.cell).push(c);
  }
  const out = [];
  for (const [cell, list] of cells) {
    let nv = 0, ni = 0;
    for (const c of list) { nv += c.pos.length / 3; ni += c.idx.length; }
    const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3),
      uv = new Float32Array(nv * 2), idx = new Uint32Array(ni);
    let vo = 0, io = 0;
    for (const c of list) {
      pos.set(c.pos, vo * 3); nor.set(c.nor, vo * 3); uv.set(c.uv, vo * 2);
      for (let i = 0; i < c.idx.length; i++) idx[io + i] = c.idx[i] + vo;
      vo += c.pos.length / 3; io += c.idx.length;
    }
    out.push({ cell, pos, nor, uv, idx });
  }
  return out;
}

// chunks: [{cell, pos, nor, uv, idx}] typed arrays (copies owned by
// the caller for this merge; on dispatch they transfer away).
// Resolves merged [{cell, pos, nor, uv, idx}] plus how it ran.
// Rejects only on post-dispatch worker failure (see header).
export function mergeBuildings(chunks, timeoutMs = 10000) {
  if (!worker) {
    return Promise.resolve({ merged: mergeSync(chunks), via: 'sync-no-worker' });
  }
  return new Promise((resolve, reject) => {
    // Per-call state (was module-level and never reset: a second
    // call's pre-dispatch error was misread as post-dispatch).
    let dispatched = false;
    let settled = false;
    const w = worker;
    const cleanup = () => {
      clearTimeout(timer);
      w.removeEventListener('message', onMsg);
      w.removeEventListener('error', onErr);
    };
    const killWorker = () => {
      try { w.terminate(); } catch (e) { /* already gone */ }
      if (worker === w) worker = null;
    };
    const onMsg = (e) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve({ merged: e.data, via: 'worker' });
    };
    const onErr = (err) => {
      if (settled) return;
      settled = true;
      cleanup();
      killWorker();
      if (!dispatched) {
        resolve({ merged: mergeSync(chunks), via: 'sync-pre-dispatch-error' });
      } else {
        reject(err instanceof Error ? err
          : new Error('merge worker failed after dispatch'));
      }
    };
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      killWorker();
      console.warn('merge worker timeout >', timeoutMs, 'ms, terminated');
      reject(new Error('merge worker timeout after dispatch'));
    }, timeoutMs);
    w.addEventListener('message', onMsg);
    w.addEventListener('error', onErr);
    try {
      const transfer = chunks.flatMap(
        (c) => [c.pos.buffer, c.nor.buffer, c.uv.buffer, c.idx.buffer]);
      w.postMessage(chunks, transfer);
      dispatched = true; // buffers are the worker's now
    } catch (e) { onErr(e); }
  });
}
