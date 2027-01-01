// GLB tiles -> triangle soup for bake.py (float32 x9 per triangle, raw frame).
// Needs, outside the repo: npm i @gltf-transform/core @gltf-transform/extensions draco3dgltf
//   node decode_tiles.mjs tiles <dir with the ten *.glb> <work>/tri.bin
//   node decode_tiles.mjs infra <terrain-only.glb>        <work>/infra.bin   (INFRASTRUCTURE nodes only)
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import draco3d from 'draco3dgltf';
import fs from 'node:fs';
import path from 'node:path';

const [, , mode, src, out] = process.argv;
if (!['tiles', 'infra'].includes(mode) || !src || !out) { console.error('usage: decode_tiles.mjs tiles|infra <src> <out.bin>'); process.exit(2); }
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'draco3d.decoder': await draco3d.createDecoderModule() });
const files = mode === 'tiles' ? fs.readdirSync(src).filter((f) => f.endsWith('.glb')).sort().map((f) => path.join(src, f)) : [src];
const fd = fs.openSync(out, 'w'); let total = 0;
for (const f of files) {
  const doc = await io.read(f); let n = 0;
  for (const node of doc.getRoot().listNodes()) {
    const mesh = node.getMesh(); if (!mesh) continue;
    if (mode === 'infra') { let p = node, ok = false; while (p) { if (/^I\d/.test(p.getName?.() || '')) ok = true; p = p.getParentNode?.(); } if (!ok) continue; }
    const M = node.getWorldMatrix();
    for (const pr of mesh.listPrimitives()) {
      const a = pr.getAttribute('POSITION'), I = pr.getIndices().getArray(), v = [0, 0, 0], soup = new Float32Array(I.length * 3);
      for (let i = 0; i < I.length; i++) { a.getElement(I[i], v); for (let k = 0; k < 3; k++) soup[i * 3 + k] = M[k] * v[0] + M[4 + k] * v[1] + M[8 + k] * v[2] + M[12 + k]; }
      fs.writeSync(fd, Buffer.from(soup.buffer)); n += I.length / 3;
    }
  }
  total += n; console.log(path.basename(f), n, 'triangles');
}
fs.closeSync(fd); console.log('total', total);
