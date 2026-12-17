// Shared GLB parsing for the TST collision generator (Node, no deps).
// Parses the Draco-decoded raw TST tile GLB, computes world matrices,
// groups meshes by government id (B/I/T/W + digits).
// The raw GLB is not in this repo (.glb never enters the repo); point
// TST_RAW_GLB at a local Draco-decoded copy before importing.
import fs from 'node:fs';

const GLB_PATH = process.env.TST_RAW_GLB;
if (!GLB_PATH) throw new Error('TST_RAW_GLB not set: path to Draco-decoded raw TST tile .glb required');

const buf = fs.readFileSync(GLB_PATH);
const jsonLen = buf.readUInt32LE(12);
const json = JSON.parse(buf.subarray(20, 20 + jsonLen).toString());
const binStart = 20 + jsonLen + 8;
const bin = buf.subarray(binStart);

const COMP_SIZE = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };
const TYPE_COUNT = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 };

export function readAccessor(idx) {
  const acc = json.accessors[idx];
  const bv = json.bufferViews[acc.bufferView];
  const compSize = COMP_SIZE[acc.componentType];
  const nComp = TYPE_COUNT[acc.type];
  const elemSize = compSize * nComp;
  const stride = bv.byteStride || elemSize;
  const base = (bv.byteOffset || 0) + (acc.byteOffset || 0);
  const out = new Float64Array(acc.count * nComp);
  for (let i = 0; i < acc.count; i++) {
    const off = base + i * stride;
    for (let c = 0; c < nComp; c++) {
      const p = off + c * compSize;
      let v;
      if (acc.componentType === 5126) v = bin.readFloatLE(p);
      else if (acc.componentType === 5123) v = bin.readUInt16LE(p);
      else if (acc.componentType === 5125) v = bin.readUInt32LE(p);
      else if (acc.componentType === 5121) v = bin.readUInt8(p);
      else if (acc.componentType === 5122) v = bin.readInt16LE(p);
      else if (acc.componentType === 5120) v = bin.readInt8(p);
      else throw new Error('unsupported componentType ' + acc.componentType);
      out[i * nComp + c] = v;
    }
  }
  return { data: out, count: acc.count, nComp };
}

export function readIndices(prim, vertCount) {
  if (prim.indices === undefined) {
    const idx = new Uint32Array(vertCount);
    for (let i = 0; i < vertCount; i++) idx[i] = i;
    return idx;
  }
  const r = readAccessor(prim.indices);
  return Uint32Array.from(r.data);
}

function mat4Multiply(a, b) {
  const o = new Array(16);
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      o[c * 4 + r] =
        a[0 * 4 + r] * b[c * 4 + 0] +
        a[1 * 4 + r] * b[c * 4 + 1] +
        a[2 * 4 + r] * b[c * 4 + 2] +
        a[3 * 4 + r] * b[c * 4 + 3];
    }
  }
  return o;
}
function mat4FromTRS(t, q, s) {
  const [x, y, z, w] = q;
  const x2 = x + x, y2 = y + y, z2 = z + z;
  const xx = x * x2, xy = x * y2, xz = x * z2;
  const yy = y * y2, yz = y * z2, zz = z * z2;
  const wx = w * x2, wy = w * y2, wz = w * z2;
  const [sx, sy, sz] = s;
  return [
    (1 - (yy + zz)) * sx, (xy + wz) * sx, (xz - wy) * sx, 0,
    (xy - wz) * sy, (1 - (xx + zz)) * sy, (yz + wx) * sy, 0,
    (xz + wy) * sz, (yz - wx) * sz, (1 - (xx + yy)) * sz, 0,
    t[0], t[1], t[2], 1,
  ];
}
function nodeLocalMatrix(node) {
  if (node.matrix) return node.matrix.slice();
  const t = node.translation || [0, 0, 0];
  const q = node.rotation || [0, 0, 0, 1];
  const s = node.scale || [1, 1, 1];
  return mat4FromTRS(t, q, s);
}
export function transformPoint(m, x, y, z) {
  return [
    m[0] * x + m[4] * y + m[8] * z + m[12],
    m[1] * x + m[5] * y + m[9] * z + m[13],
    m[2] * x + m[6] * y + m[10] * z + m[14],
  ];
}

const parentOf = new Array(json.nodes.length).fill(-1);
for (let i = 0; i < json.nodes.length; i++) {
  for (const c of json.nodes[i].children || []) parentOf[c] = i;
}
const worldMatrix = new Array(json.nodes.length);
function computeWorld(i) {
  if (worldMatrix[i]) return worldMatrix[i];
  const local = nodeLocalMatrix(json.nodes[i]);
  const p = parentOf[i];
  worldMatrix[i] = p === -1 ? local : mat4Multiply(computeWorld(p), local);
  return worldMatrix[i];
}
for (let i = 0; i < json.nodes.length; i++) computeWorld(i);

const ID_RE = /^[BIWT]\d/;
function buildingIdOf(nodeIdx) {
  let i = nodeIdx;
  while (i !== -1) {
    const name = json.nodes[i].name || '';
    if (ID_RE.test(name)) return name;
    i = parentOf[i];
  }
  return null;
}

// mesh index -> { id, nodeIdx, world }
export const meshInfo = new Map();
for (let i = 0; i < json.nodes.length; i++) {
  const n = json.nodes[i];
  if (n.mesh !== undefined) {
    meshInfo.set(n.mesh, { id: buildingIdOf(i), nodeIdx: i, world: worldMatrix[i] });
  }
}
// id -> { meshes: [meshIdx], kind }
export const byId = new Map();
for (const [meshIdx, info] of meshInfo) {
  if (!info.id) continue;
  if (!byId.has(info.id)) byId.set(info.id, { meshes: [], kind: info.id[0] });
  byId.get(info.id).meshes.push(meshIdx);
}

export function meshPrimitives(meshIdx) {
  return json.meshes[meshIdx].primitives.filter(
    (p) => (p.mode === undefined ? 4 : p.mode) === 4);
}

// Stream a mesh's vertices in world coords. cb(x, y, z).
export function forEachVertex(meshIdx, world, cb) {
  for (const prim of meshPrimitives(meshIdx)) {
    const pos = readAccessor(prim.attributes.POSITION);
    for (let i = 0; i < pos.count; i++) {
      const [wx, wy, wz] = transformPoint(world,
        pos.data[i * 3], pos.data[i * 3 + 1], pos.data[i * 3 + 2]);
      cb(wx, wy, wz);
    }
  }
}

// Stream a mesh's triangles in world coords. cb(ax,ay,az, bx,by,bz, cx,cy,cz).
export function forEachTriangle(meshIdx, world, cb) {
  for (const prim of meshPrimitives(meshIdx)) {
    const pos = readAccessor(prim.attributes.POSITION);
    const idx = readIndices(prim, pos.count);
    const nT = Math.floor(idx.length / 3);
    for (let t = 0; t < nT; t++) {
      const a = idx[t * 3], b = idx[t * 3 + 1], c = idx[t * 3 + 2];
      const pa = transformPoint(world, pos.data[a * 3], pos.data[a * 3 + 1], pos.data[a * 3 + 2]);
      const pb = transformPoint(world, pos.data[b * 3], pos.data[b * 3 + 1], pos.data[b * 3 + 2]);
      const pc = transformPoint(world, pos.data[c * 3], pos.data[c * 3 + 1], pos.data[c * 3 + 2]);
      cb(pa[0], pa[1], pa[2], pb[0], pb[1], pb[2], pc[0], pc[1], pc[2]);
    }
  }
}

export function meshTriCount(meshIdx) {
  let n = 0;
  for (const prim of meshPrimitives(meshIdx)) {
    const pos = readAccessor(prim.attributes.POSITION);
    const idx = readIndices(prim, pos.count);
    n += Math.floor(idx.length / 3);
  }
  return n;
}
