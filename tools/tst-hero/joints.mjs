#!/usr/bin/env node
// Bind-pose joint positions of the rig the clips were recorded on.
// usage: node joints.mjs bryce_animated_xbot_batch_a.glb joints.json
// needs: npm i @gltf-transform/core @gltf-transform/extensions
// Reads names, parents and inverse bind matrices only; no mesh or texture.
import { writeFileSync } from 'node:fs';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';

const [glb, out] = process.argv.slice(2);
const doc = await new NodeIO().registerExtensions(ALL_EXTENSIONS).read(glb);
const skin = doc.getRoot().listSkins()[0], ibm = skin.getInverseBindMatrices(), joints = skin.listJoints();

// The joint sits where its inverse bind matrix maps to the origin.
function origin(m) {
  const a = [m[0], m[1], m[2]], b = [m[4], m[5], m[6]], c = [m[8], m[9], m[10]], t = [m[12], m[13], m[14]];
  const det = a[0] * (b[1] * c[2] - b[2] * c[1]) - b[0] * (a[1] * c[2] - a[2] * c[1]) + c[0] * (a[1] * b[2] - a[2] * b[1]);
  const inv = [
    [b[1] * c[2] - c[1] * b[2], c[0] * b[2] - b[0] * c[2], b[0] * c[1] - c[0] * b[1]],
    [c[1] * a[2] - a[1] * c[2], a[0] * c[2] - c[0] * a[2], c[0] * a[1] - a[0] * c[1]],
    [a[1] * b[2] - b[1] * a[2], b[0] * a[2] - a[0] * b[2], a[0] * b[1] - b[0] * a[1]]];
  return inv.map((r) => -(r[0] * t[0] + r[1] * t[1] + r[2] * t[2]) / det);
}
const rig = {};
joints.forEach((j, i) => {
  const parent = j.getParentNode();
  rig[j.getName()] = { p: origin(ibm.getElement(i, [])), parent: joints.includes(parent) ? parent.getName() : null };
});
writeFileSync(out, JSON.stringify(rig));
console.log(`${joints.length} joints -> ${out}`);
