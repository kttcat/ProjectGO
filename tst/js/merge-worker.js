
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

// Building merge worker (2026-12-18).
// Receives per-building attribute buffers by Transferable (zero-copy;
// merge replaces the per-building geometries anyway, so the main
// thread giving up the originals costs nothing), concatenates them
// per grid cell, transfers merged buffers back. Pure arrays only —
// no THREE in the worker.
self.onmessage = (e) => {
  const chunks = e.data;
  for (const c of chunks) transformChunk(c);
  const cells = new Map();
  for (const c of chunks) {
    if (!cells.has(c.cell)) cells.set(c.cell, []);
    cells.get(c.cell).push(c);
  }
  const out = [], transfer = [];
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
    transfer.push(pos.buffer, nor.buffer, uv.buffer, idx.buffer);
  }
  self.postMessage(out, transfer);
};
