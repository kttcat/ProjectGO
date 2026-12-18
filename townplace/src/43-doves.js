// 43-doves: spotted doves (斑鳩), the local ambient-life layer.
// Method learned from SAO floor-007 gulls (deterministic i% parameters,
// procedural geometry, behaviour reads world state) with the species
// swapped to a Hong Kong local: doves peck on the ground, perch on
// roofs/trees and make short flights between spots. Batched as three
// InstancedMesh (bodies + left wings + right wings) = 3 draw calls,
// matrices written at 20 Hz (floor-007 audience-throttle convention).
// Shared-function design for the TST ticket: createDoves takes spots,
// count and scale, so the harbour version reuses this file with plaza
// ground/roof spots and a larger scale; nothing here is Townplace-only
// except the spot list the caller passes in.
import * as THREE from 'three';

// Merge coloured parts into one vertex-colour geometry (bakeParts
// shape, kept local so this module stays self-contained for reuse).
function mergeParts(parts) {
  const pos = [], nor = [], col = [];
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
  for (const [geo, color, x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1] of parts) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    e.set(rx, ry, rz); q.setFromEuler(e);
    m.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(sx, sy, sz));
    g.applyMatrix4(m);
    const p = g.attributes.position, n = g.attributes.normal, c = new THREE.Color(color);
    for (let i = 0; i < p.count; i++) {
      pos.push(p.getX(i), p.getY(i), p.getZ(i));
      nor.push(n.getX(i), n.getY(i), n.getZ(i));
      col.push(c.r, c.g, c.b);
    }
    if (g !== geo) g.dispose();
    geo.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return out;
}

// Spotted dove silhouette, forward = +z, feet at y=0: grey-brown body,
// pink-grey breast, black neck patch with white spots (the field mark
// that reads at paper scale), long tail.
function doveBodyGeo() {
  const parts = [
    [new THREE.SphereGeometry(1, 7, 5), 0xa89a8c, 0, 0.17, 0, 0, 0, 0, 0.15, 0.14, 0.23], // body
    [new THREE.SphereGeometry(1, 7, 5), 0xc4b2a4, 0, 0.15, 0.13, 0, 0, 0, 0.12, 0.12, 0.13], // breast
    [new THREE.SphereGeometry(0.085, 7, 5), 0xb3a294, 0, 0.31, 0.2], // head
    [new THREE.ConeGeometry(0.028, 0.09, 5), 0x5a4a3f, 0, 0.3, 0.31, Math.PI / 2], // beak
    [new THREE.BoxGeometry(0.13, 0.025, 0.26), 0x8d7d6e, 0, 0.16, -0.3, -0.18], // tail
    [new THREE.BoxGeometry(0.13, 0.028, 0.07), 0x574a3e, 0, 0.185, -0.41, -0.18], // tail band
  ];
  for (const s of [-1, 1]) {
    // Neck patch + white spots, both sides.
    parts.push([new THREE.SphereGeometry(1, 6, 4), 0x232120, s * 0.085, 0.26, 0.13, 0, 0, 0, 0.035, 0.07, 0.08]);
    for (let k = 0; k < 3; k++) {
      parts.push([new THREE.SphereGeometry(0.016, 4, 3), 0xffffff,
        s * 0.115, 0.23 + k * 0.035, 0.1 + (k % 2) * 0.05]);
    }
    parts.push([new THREE.SphereGeometry(0.018, 4, 3), 0x2a2522, s * 0.062, 0.34, 0.25]); // eye
    parts.push([new THREE.CylinderGeometry(0.012, 0.012, 0.07, 4), 0xc46a5a, s * 0.045, 0.035, 0.03]); // leg
  }
  return mergeParts(parts);
}

function doveWingGeo(side) {
  // Wing root at origin, extends along side*x; folded flat when perched,
  // flapped by rotation.z while flying.
  return mergeParts([
    [new THREE.BoxGeometry(0.24, 0.025, 0.19), 0x9a8a79, side * 0.14, 0, -0.02, 0, side * -0.15],
    [new THREE.BoxGeometry(0.1, 0.022, 0.14), 0x77685a, side * 0.29, 0, -0.06, 0, side * -0.3],
  ]);
}

// spots: [{x, y, z, kind: 'ground'|'perch'}]; each dove owns a pair
// (ground spot to peck, perch spot to sit) and commutes between them.
// paper: material factory from the host scene (carries planet bend in
// Townplace). Returns { group, update(nowMs) }.
export function createDoves({ paper, spots, count = 9, scale = 1 }) {
  const mat = paper(0xffffff);
  mat.vertexColors = true;
  const bodies = new THREE.InstancedMesh(doveBodyGeo(), mat, count);
  const wingL = new THREE.InstancedMesh(doveWingGeo(-1), mat, count);
  const wingR = new THREE.InstancedMesh(doveWingGeo(1), mat, count);
  for (const m of [bodies, wingL, wingR]) {
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.frustumCulled = false; // flock spans the island; skip sphere math
  }
  const group = new THREE.Group();
  group.add(bodies, wingL, wingR);

  const ground = spots.filter((s) => s.kind === 'ground');
  const perch = spots.filter((s) => s.kind === 'perch');
  const doves = [];
  for (let i = 0; i < count; i++) {
    doves.push({
      a: ground[i % ground.length],
      b: perch[(i * 2 + 1) % perch.length],
      cycle: 15 + (i % 4) * 2.3, // seconds, deterministic spread
      phase: i * 0.37,
      phaseShift: 0, // startle jump (below), in cycle fractions
      startleCoolUntil: 0,
      heading: (i * 2.39) % (Math.PI * 2),
    });
  }

  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
  const v = new THREE.Vector3(), sc = new THREE.Vector3(scale, scale, scale);
  const smooth = (t) => t * t * (3 - 2 * t);
  let lastWrite = -Infinity;

  function place(i, x, y, z, heading, pitch, flap, fold = 0) {
    e.set(pitch, heading, 0, 'YXZ'); q.setFromEuler(e);
    v.set(x, y, z);
    m4.compose(v, q, sc);
    bodies.setMatrixAt(i, m4);
    // Wings ride the body frame: shoulder offset, flap around z.
    for (const [mesh, side] of [[wingL, -1], [wingR, 1]]) {
      const we = new THREE.Euler(0, side * fold, side * flap, 'YXZ');
      const wq = new THREE.Quaternion().setFromEuler(we).premultiply(q);
      const off = new THREE.Vector3(side * 0.1 * scale, 0.24 * scale, 0.02 * scale)
        .applyQuaternion(q).add(v);
      m4.compose(off, wq, sc);
      mesh.setMatrixAt(i, m4);
    }
  }

  // env (optional): { night: 0..1, villagers: [{x,z}] } — night
  // roost + startle (silhouette report). Caller omits env (or passes
  // null) for the old fixed-cycle behaviour (?nodovehabit=1).
  function update(nowMs, env = null) {
    if (nowMs - lastWrite < 50) return; // 20 Hz matrix writes
    lastWrite = nowMs;
    const t = nowMs / 1000;
    const roosting = !!(env && env.night > 0.6);
    doves.forEach((d, i) => {
      let p = ((t / d.cycle + d.phase + d.phaseShift) % 1 + 1) % 1;
      // Startle: a villager within 1.2m of a ground-pecking dove
      // jumps its phase into the flight segment; one-cycle cooldown
      // stops chain startles. Deterministic given villager paths.
      if (env && !roosting && p < 0.42 && t >= d.startleCoolUntil
        && env.villagers && env.villagers.some((v) => Math.hypot(v.x - d.a.x, v.z - d.a.z) < 1.2)) {
        d.phaseShift += 0.42 - p;
        d.startleCoolUntil = t + d.cycle;
        p = 0.42;
      }
      if (roosting) p = 0.7; // night: all perched, no pecking/flight
      if (d.b.active === false && p >= 0.42) p = 0.2; // perch not built yet: stay on ground (roosting = still, no peck)
      if (p < 0.42) {
        // Ground: peck in bursts, small heading shuffles between pecks.
        const burst = Math.max(0, Math.sin(t * 2.1 + i * 1.7));
        const peck = roosting ? 0 : Math.pow(Math.max(0, Math.sin(t * 7 + i)), 3) * burst;
        const heading = d.heading + Math.sin(t * 0.35 + i * 2.1) * 0.7;
        place(i, d.a.x, d.a.y, d.a.z, heading, peck * 0.55, -0.18, 1.15);
      } else if (p < 0.52 || p >= 0.92) {
        // Short flight A->B (0.42..0.52) or B->A (0.92..1.0, wraps).
        const from = p < 0.52 ? d.a : d.b, to = p < 0.52 ? d.b : d.a;
        const u = smooth(p < 0.52 ? (p - 0.42) / 0.1 : (p - 0.92) / 0.08);
        const x = from.x + (to.x - from.x) * u;
        const z = from.z + (to.z - from.z) * u;
        const y = from.y + (to.y - from.y) * u + Math.sin(u * Math.PI) * 1.1;
        const heading = Math.atan2(to.x - from.x, to.z - from.z);
        const flap = Math.sin(t * 16 + i * 1.3) * 0.85;
        place(i, x, y, z, heading, -0.08, flap);
      } else {
        // Perch: sit, occasional head-turn heading drift, wings folded.
        const heading = d.heading + 1.2 + Math.sin(t * 0.5 + i * 3.1) * 0.45;
        place(i, d.b.x, d.b.y, d.b.z, heading, 0.04, -0.18, 1.15);
      }
    });
    bodies.instanceMatrix.needsUpdate = true;
    wingL.instanceMatrix.needsUpdate = true;
    wingR.instanceMatrix.needsUpdate = true;
  }
  update(0);
  return { group, update };
}
