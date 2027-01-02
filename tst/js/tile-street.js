// Streets for the ten-tile city. The tiles ship without the government
// road layer, so this module draws what is missing and nothing more:
//   fill      carriageways / park ground / plazas in the mesh holes
//   markings  lane dashes (OSM centrelines, 4B+4D) and crossings
//             (official network) -- clipped to the real carriageway
//   decks     flyovers from the road mesh in terrain-only.glb (4B+4D),
//             official footbridges / stairs elsewhere, at surveyed Z
//   dressing  trees, lamp posts, kerb railings, signals, placed from
//             the kerb distance field; generic props, not survey data
// Everything is built per tile and freed with it. ?dress=0 drops the
// dressing only.
import * as THREE from 'three';
import { mergeGeometries, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { outdoor, params, isMobile, liteLevel, camera, SPAWN_RAW } from './engine.js';
import { SPAWN_YAW } from './config.js';
import { CHECKIN_POIS } from './quest.js';
import { model, loadOsmFull } from './state.js';
import { groundData, rawGround, KERB, rawSolid, rawShade, rawDeck, rawOf, sceneOf, addObstacles, dropObstacles } from './tile-ground.js';
import { batchAtlas, batchStatics, definePool, fillPool, dropPools } from './tile-batch.js';
import { cityAtlas, makeStreetMaterial, patchProp, patchBark, patchRaw, patchDeck, patchLeaf, lookUniforms } from './tile-look.js';
import { SUN_LAYER } from './tile-sun.js';
import { extractWalls, buildFrontage } from './tile-walls.js';
import { buildSites, inSite } from './tile-site.js';
import { placePeople, dropPeople, peopleStats } from './tile-people.js';
import { traceTraffic, dropTraffic, setParked, nearLane, trafficAssets, trafficStats, lanePaths, TRAFFIC_ON } from './tile-traffic.js';

import { buildSquares } from './tile-square.js';
import { paintLanes, paintBoxes, lookSigns, lookDecal } from './tile-paint.js';

const DRESS = params.get('dress') !== '0';
const hash2 = (x, z) => {
  let h = Math.imul(x | 0, 374761393) + Math.imul(z | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177); // >>> : with >> the top bit cancels and the range is 0..0.5
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
const inRect = (x, z, r) => x >= r[0] && x < r[2] && z >= r[1] && z < r[3];

// ---------- shared materials ----------
let mats = null;
function materials() {
  if (mats) return mats;
  const M = (o) => patchProp(new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0, ...o }));
  const off = { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 };
  const decal = (map) => patchProp(new THREE.MeshStandardMaterial({ map, alphaTest: 0.35, roughness: 0.82, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }));
  mats = {
    street: makeStreetMaterial(),
    paintwork: vehicleMaterial(),
    paint: M({ color: 0xdad7cc, roughness: 0.8, ...off }),
    yellow: M({ color: 0xe0a013, roughness: 0.85, ...off }),
    concrete: M({ color: 0x8d8a83, side: THREE.DoubleSide }),
    steel: M({ color: 0x8b9094, roughness: 0.45, metalness: 0.55 }),
    deck: patchDeck(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, side: THREE.DoubleSide })),
    granite: M({ color: 0x8d8981, roughness: 0.7, side: THREE.DoubleSide }),
    cover: M({ color: 0x2c3a1a, roughness: 1, side: THREE.DoubleSide }),
    kerb: M({ color: 0xa9a59c, roughness: 0.85 }),
    roof: M({ color: 0x5d6a70, roughness: 0.5, metalness: 0.3, side: THREE.DoubleSide }),
    vcol: M({ vertexColors: true, roughness: 0.6 }),
    baked: new THREE.MeshStandardMaterial({ vertexColors: true }), // never drawn: batchStatics swaps it for `solid`
    solid: M({ vertexColors: true, roughness: 0.78, side: THREE.DoubleSide }), // everything static and plain, colours baked in (batchStatics)
    marks: M({ vertexColors: true, roughness: 0.82, ...off }),
    rail: M({ color: 0x8b9094, roughness: 0.45, metalness: 0.55, side: THREE.DoubleSide }),
    lookRight: decal(lookDecal('望右', 'LOOK RIGHT', false)), lookLeft: decal(lookDecal('望左', 'LOOK LEFT', true)),
    bark: patchBark(new THREE.MeshStandardMaterial({ color: 0x6f665a, roughness: 1 })),
    leaf: leafMaterial(),
    frond: frondMaterial(),
    wood: M({ vertexColors: true, roughness: 0.75 }),
    cloth: M({ color: 0xffffff, roughness: 0.95, side: THREE.DoubleSide }),
    bamboo: M({ color: 0xb08d4c, roughness: 0.8 }),
    net: M({ color: 0x2f6b46, roughness: 1, side: THREE.DoubleSide, transparent: true, opacity: 0.42, depthWrite: false, forceSinglePass: true }),
    lampHead: new THREE.MeshStandardMaterial({ color: 0xd8d8d0, roughness: 0.4, emissive: 0xffb45e, emissiveIntensity: 0 }),
    glow: glowMaterial(),
    contact: contactMaterial(),
  };
  return mats;
}
function vehicleMaterial() { // aLamp: 1 head lamp, 2 tail lamp, 3 lit sign; aKind: 1 saloon, 2 van; dark vertex colour = glass
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 0.0, envMapIntensity: 2.3 });
  return patchRaw(m, 'vehicle', null, { vhead: 'attribute float aLamp, aKind, iBrk; varying float vLamp; flat varying float vKind, vBrk; varying vec3 vO, vON;', vbegin: '#include <begin_vertex>\n vLamp = aLamp; vKind = aKind; vBrk = iBrk; vO = position; vON = normal;', fhead: 'varying float vLamp; flat varying float vKind, vBrk; varying vec3 vO, vON; float vhGl, vhDust = 0.0;',
    color: `vhGl = step(vLamp, -0.5); if (vhGl > 0.5) diffuseColor.rgb = vec3(0.016, 0.018, 0.020);
      if (vLamp < 0.5 && vhGl < 0.5) { float fw = fwidth(vO.z) + fwidth(vO.y) + 0.002, side = step(0.6, abs(vON.x)), sm = 0.0;
        if (vKind > 0.5 && vKind < 1.5) { sm = max(max(smoothstep(0.008 + fw, 0.004, abs(vO.z - 0.72)), smoothstep(0.008 + fw, 0.004, abs(vO.z + 0.33))), smoothstep(0.008 + fw, 0.004, abs(vO.z + 1.22))) * step(0.30, vO.y) * step(vO.y, 0.96) * side; // door shuts
          sm = max(sm, side * max(step(abs(vO.z + 0.12), 0.09), step(abs(vO.z + 1.02), 0.09)) * step(abs(vO.y - 0.80), 0.014) * step(tlD, 30.0)); // handles
          sm = max(sm, (1.0 - side) * step(0.5, vON.y) * max(smoothstep(0.01 + fw, 0.004, abs(vO.z - 1.0)), smoothstep(0.01 + fw, 0.004, abs(vO.z + 1.72)))); } // bonnet and boot lid
        else if (vKind > 1.5) sm = side * max(smoothstep(0.01 + fw, 0.005, abs(vO.z - 0.42)), max(smoothstep(0.01 + fw, 0.005, abs(vO.z + 1.05)), smoothstep(0.01 + fw, 0.005, abs(vO.y - 1.0)) * step(vO.z, 0.42))) * step(0.3, vO.y);
        diffuseColor.rgb *= 1.0 - 0.72 * sm; diffuseColor.rgb *= mix(0.62, 1.0, smoothstep(0.24, 0.62, vO.y)) * (0.93 + 0.1 * texture2D(uNoise, vO.zy * 0.4).g); // road film on the sills
        tlScan(abs(vON.y) > 0.6 ? vO.xz * 0.8 : vO.zy * 0.8, 5.0, 1.0 - smoothstep(5.0, 22.0, tlD)); vhDust = uScanOn * (1.0 - smoothstep(0.30, 0.72, vO.y + 0.25 * (texture2D(uNoise, vO.zy * 0.55).g - 0.5))); // fine scratches in the lacquer, dried spray along the sills
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.20, 0.185, 0.16), vhDust * 0.38); }`,
    rough: 'if (vLamp < 0.5) roughnessFactor = vhGl > 0.5 ? 0.05 : clamp(0.14 + 0.16 * texture2D(uNoise, vO.zy * 0.9).g + tlScanRough(5.0, 0.30) + 0.22 * max(tlSc.a - 0.62, 0.0) * tlSk + 0.55 * vhDust, 0.06, 1.0);',
    glow: 'if (vLamp < 0.5) { vec3 rN = normalize(vTN), rV = normalize(vTW - cameraPosition), rR = reflect(rV, rN); float fr = pow(1.0 - max(dot(-rV, rN), 0.0), 4.0); // lacquer and glass: a sharp look at the sky above, the street below\n' +
      'vec3 sk = mix(vec3(0.10, 0.098, 0.095), mix(vec3(0.66, 0.72, 0.78), vec3(0.28, 0.45, 0.70), smoothstep(0.2, 0.9, rR.y)), smoothstep(-0.04, 0.22, rR.y)) * mix(tlS.b, 1.0, 0.35) * (1.0 - 0.88 * uNight); totalEmissiveRadiance += sk * (vhGl > 0.5 ? 0.15 + 0.65 * fr : vO.y > 0.3 ? 0.035 + 0.40 * fr : 0.0); }\n' +
      'if (vLamp > 2.5) totalEmissiveRadiance += diffuseColor.rgb * (0.5 + 1.2 * uNight); else if (vLamp > 1.5) totalEmissiveRadiance += vec3(1.0, 0.05, 0.02) * (0.30 + 1.6 * uNight + vBrk * 1.5); else if (vLamp > 0.5) totalEmissiveRadiance += vec3(1.0, 0.94, 0.82) * (0.35 + 3.0 * uNight);' });
}
function frondMaterial() {
  const c = document.createElement('canvas'); c.width = 64; c.height = 256; const x = c.getContext('2d');
  for (let i = 0; i < 46; i++) { const y = 250 - i * 5.3, L = 30 * Math.sin(Math.min(1, (i + 4) / 40) * 2.6) + 3; for (const s of [-1, 1]) { const g = 70 + 60 * hash2(i, s + 3); x.strokeStyle = `rgb(${g * 0.72 | 0},${g | 0},${g * 0.42 | 0})`; x.lineWidth = 3.4; x.beginPath(); x.moveTo(32, y); x.quadraticCurveTo(32 + s * L * 0.6, y - 5, 32 + s * L, y - 16); x.stroke(); } }
  x.strokeStyle = '#7d8348'; x.lineWidth = 3; x.beginPath(); x.moveTo(32, 256); x.lineTo(32, 6); x.stroke();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return patchLeaf(new THREE.MeshStandardMaterial({ map: t, alphaTest: 0.35, side: THREE.DoubleSide, roughness: 0.8 }));
}
function leafMaterial() {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const x = c.getContext('2d'), N = 900;
  x.strokeStyle = '#4a3b28'; for (let i = 0; i < 9; i++) { const a = hash2(i, 81) * 6.283; x.lineWidth = 2.2; x.beginPath(); x.moveTo(128, 128); x.quadraticCurveTo(128 + Math.cos(a) * 50, 128 + Math.sin(a) * 50, 128 + Math.cos(a + 0.4) * 104, 128 + Math.sin(a + 0.4) * 104); x.stroke(); }
  for (let i = 0; i < N; i++) { // small banyan-size leaves in sprays along the twigs, dark inside first, lit tips last
    const t = i / N, tw = hash2(Math.floor(hash2(i, 1) * 9), 81) * 6.283, a = tw + (hash2(i, 7) - 0.5) * 1.1, r = Math.pow(hash2(i, 2), 0.55) * (96 + 24 * Math.sin(a * 5 + 1) * hash2(i, 9));
    x.save(); x.translate(128 + Math.cos(a) * r, 128 + Math.sin(a) * r); x.rotate(a + (hash2(i, 3) - 0.5) * 2.2);
    const l = 66 + 96 * t * (0.5 + 0.5 * hash2(i, 4)), w = 0.9 + 0.25 * hash2(i, 5);
    x.fillStyle = `rgb(${l * 0.72 * w | 0},${l * 0.90 | 0},${l * 0.40 | 0})`;
    x.beginPath(); x.ellipse(0, 0, 6.0, 2.5, 0, 0, 6.283); x.fill(); x.restore();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return patchLeaf(new THREE.MeshStandardMaterial({ map: t, alphaTest: 0.36, side: THREE.DoubleSide, roughness: 0.75 }));
}
function contactMaterial() { // soft darkening where something heavy meets the road; the sun shadow map cannot do this in the shade
  const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), d = x.createImageData(64, 64);
  for (let j = 0; j < 64; j++) for (let i = 0; i < 64; i++) { const u = Math.max(0, Math.abs(i - 31.5) / 31.5 - 0.62) / 0.38, v = Math.max(0, Math.abs(j - 31.5) / 31.5 - 0.62) / 0.38, r = Math.min(1, Math.hypot(u, v)); d.data[(j * 64 + i) * 4 + 3] = 205 * (1 - r) * (1 - r); }
  x.putImageData(d, 0, 0);
  return new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
}
function glowMaterial() {
  return new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uNight: lookUniforms.uNight },
    vertexShader: 'varying vec2 vU; void main(){ vU = uv * 2.0 - 1.0; vec4 c = modelViewMatrix * instanceMatrix * vec4(0.0,0.0,0.0,1.0); c.xy += position.xy; gl_Position = projectionMatrix * c; }',
    fragmentShader: 'varying vec2 vU; uniform float uNight; void main(){ float r = length(vU); if (uNight < 0.05 || r > 1.0) discard; float g = pow(1.0 - r, 3.0); gl_FragColor = vec4(vec3(1.0,0.68,0.34) * g * uNight * 1.1, g); }' });
}

// ---------- fill ----------
// One ground for the whole tile. The tiles' own pavement photo sheets sit
// at a slightly different height and stop at every kerb; drawing a second
// surface only in the holes made the two cut through each other. So the
// street is a single mesh over everything that is not building or sea,
// and dropGroundTris() below removes the tile triangles it replaces.
// 4 m quads; quads with a kerb or a level change split into 2 m cells,
// and kerb cells are cut along the carriageway edge with a real riser.
function filledQuads() {
  const D = groundData();
  if (D.fillMask) return D.fillMask;
  const W = D.nx / 4, H = D.nz / 4, m = new Uint8Array(W * H), open = new Uint8Array(W * H);
  for (let j = 0; j < D.nz; j++) for (let i = 0, k = j * D.nx; i < D.nx; i++, k++) if (!((D.solid[k >> 3] >> (k & 7)) & 1)) open[(j >> 2) * W + (i >> 2)] = 1;
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    let o = 0; // one quad of overlap, so the floor runs in under the walls
    for (let b = Math.max(0, j - 1); b <= Math.min(H - 1, j + 1) && !o; b++) for (let a = Math.max(0, i - 1); a <= Math.min(W - 1, i + 1); a++) if (open[b * W + a]) { o = 1; break; }
    if (o && rawShade(D.x0 + i * 4 + 2, D.z0 + j * 4 + 2, 3) < 3) m[j * W + i] = 1;
  }
  return (D.fillMask = m);
}
const isFilled = (rx, rz) => { const D = groundData(), i = (rx - D.x0) >> 2, j = (rz - D.z0) >> 2; return i >= 0 && j >= 0 && i < D.nx / 4 && j < D.nz / 4 && filledQuads()[j * (D.nx / 4) + i] === 1; };
function buildFill(rect) {
  const D = groundData(), W = D.nx / 4, H = D.nz / 4, M = filledQuads(), group = new THREE.Group(), C = 38; // ~150 m chunks
  const qi0 = (rect[0] - D.x0) / 4 | 0, qi1 = Math.ceil((rect[2] - D.x0) / 4), qj0 = (rect[1] - D.z0) / 4 | 0, qj1 = Math.ceil((rect[3] - D.z0) / 4);
  const S = (gi, gj) => rawShade(D.x0 + gi * 2, D.z0 + gj * 2, 0), Y = (gi, gj) => rawGround(D.x0 + gi * 2, D.z0 + gj * 2); // 2 m lattice
  const fine = new Uint8Array(W * H); // 1 relief, 2 kerb
  for (let j = Math.max(0, qj0 - 1); j < Math.min(H, qj1 + 1); j++) for (let i = Math.max(0, qi0 - 1); i < Math.min(W, qi1 + 1); i++) {
    const q = j * W + i; if (!M[q]) continue;
    let pos = 0, neg = 0; for (let b = 0; b < 3; b++) for (let a = 0; a < 3; a++) (S(i * 2 + a, j * 2 + b) > 0 ? pos++ : neg++);
    if (pos && neg) { fine[q] = 2; continue; }
    const c = [Y(i * 2, j * 2), Y(i * 2 + 2, j * 2), Y(i * 2, j * 2 + 2), Y(i * 2 + 2, j * 2 + 2)];
    if (Math.abs(Y(i * 2 + 1, j * 2 + 1) - (c[0] + c[1] + c[2] + c[3]) / 4) > 0.07 || Math.abs(Y(i * 2 + 1, j * 2) - (c[0] + c[1]) / 2) > 0.12 || Math.abs(Y(i * 2, j * 2 + 1) - (c[0] + c[2]) / 2) > 0.12) fine[q] = 1;
  }
  const isFine = (i, j) => i >= 0 && j >= 0 && i < W && j < H && fine[j * W + i] > 0;
  for (let cj = qj0; cj < qj1; cj += C) for (let ci = qi0; ci < qi1; ci += C) {
    const pos = [], side = [], idx = [], map = new Map(), kPos = [], kNor = [], qPos = [], qNor = [];
    const push = (x, y, z, r) => { const n = pos.length / 3; pos.push(...sceneOf(x, y, z)); side.push(r); return n; };
    const v = (gi, gj, r) => { // shared lattice vertex, one per side of the kerb
      const k = (gj * (D.hx + 1) + gi) * 2 + r; let n = map.get(k);
      if (n !== undefined) return n;
      let y = Y(gi, gj);
      // Hanging node against an unsplit neighbour: stay on its straight edge.
      if ((gi & 1) && !(gj & 1) && !(isFine(gi >> 1, (gj >> 1) - 1) && isFine(gi >> 1, gj >> 1))) y = (Y(gi - 1, gj) + Y(gi + 1, gj)) / 2;
      else if ((gj & 1) && !(gi & 1) && !(isFine((gi >> 1) - 1, gj >> 1) && isFine(gi >> 1, gj >> 1))) y = (Y(gi, gj - 1) + Y(gi, gj + 1)) / 2;
      n = push(D.x0 + gi * 2, y + (r === (S(gi, gj) > 0 ? 1 : 0) ? 0 : r ? -KERB : KERB), D.z0 + gj * 2, r); map.set(k, n); return n;
    };
    const cell = (gi, gj, st) => { // st = 2 (4 m) or 1 (2 m)
      const c = [[gi, gj], [gi, gj + st], [gi + st, gj + st], [gi + st, gj]], s = c.map(([a, b]) => S(a, b)), r = s.map((x) => (x > 0 ? 1 : 0)), n = r[0] + r[1] + r[2] + r[3];
      if (n === 0 || n === 4 || st === 2) {
        const t = st === 2 ? (n > 2 ? 1 : 0) : r[0], a = c.map(([x, y]) => v(x, y, t));
        idx.push(a[0], a[1], a[3], a[3], a[1], a[2]); return;
      }
      const cut = [], poly = [[], []]; // foot, road
      for (let e = 0; e < 4; e++) {
        const f = (e + 1) % 4; poly[r[e]].push(v(c[e][0], c[e][1], r[e]));
        if (r[e] === r[f]) continue;
        const t = s[e] / (s[e] - s[f]), x = D.x0 + 2 * (c[e][0] + (c[f][0] - c[e][0]) * t), z = D.z0 + 2 * (c[e][1] + (c[f][1] - c[e][1]) * t), y = (Y(c[e][0], c[e][1]) - (r[e] ? 0 : KERB)) * (1 - t) + (Y(c[f][0], c[f][1]) - (r[f] ? 0 : KERB)) * t; // carriageway level
        poly[0].push(push(x, y + KERB, z, 0)); poly[1].push(push(x, y, z, 1)); cut.push([x, y, z, r[e]]);
      }
      if (n === 2 && r[0] === r[2]) { // saddle: treat as footway, no riser
        const a = c.map(([x, y]) => v(x, y, 0)); idx.push(a[0], a[1], a[3], a[3], a[1], a[2]); return;
      }
      for (const p of poly) for (let k = 1; k + 1 < p.length; k++) idx.push(p[0], p[k], p[k + 1]);
      if (cut.length === 2) { // riser faces the carriageway; order it so the winding does too
        const [A, B] = cut[0][3] ? [cut[1], cut[0]] : [cut[0], cut[1]], dx = B[0] - A[0], dz = B[2] - A[2], l = Math.hypot(dx, dz) || 1;
        const P = (q, h) => sceneOf(q[0], q[1] + h, q[2]), tri = [P(A, KERB), P(A, -0.03), P(B, KERB), P(B, KERB), P(A, -0.03), P(B, -0.03)];
        for (const t of tri) { kPos.push(...t); kNor.push(-dz / l, 0, dx / l); }
      }
    };
    const quay = (gi, gj) => { // vertical sea wall under the pavement edge (same 0.9 m line the shader cuts at)
      const c = [[gi, gj], [gi, gj + 1], [gi + 1, gj + 1], [gi + 1, gj]], s = c.map(([a, b]) => rawShade(D.x0 + a * 2, D.z0 + b * 2, 3) - 0.9), cut = [];
      for (let e = 0; e < 4; e++) { const f = (e + 1) % 4; if ((s[e] > 0) === (s[f] > 0)) continue; const t = s[e] / (s[e] - s[f]); cut.push([D.x0 + 2 * (c[e][0] + (c[f][0] - c[e][0]) * t), Y(c[e][0], c[e][1]) * (1 - t) + Y(c[f][0], c[f][1]) * t, D.z0 + 2 * (c[e][1] + (c[f][1] - c[e][1]) * t), s[e] > 0]); }
      if (cut.length !== 2) return;
      const [A, B] = cut[0][3] ? [cut[1], cut[0]] : [cut[0], cut[1]], dx = B[0] - A[0], dz = B[2] - A[2], l = Math.hypot(dx, dz) || 1, yb = D.seaY - 1;
      const T = (q) => sceneOf(q[0], q[1] + 0.02, q[2]), L = (q) => sceneOf(q[0], yb, q[2]);
      for (const t of [T(A), L(A), T(B), T(B), L(A), L(B)]) { qPos.push(...t); qNor.push(-dz / l, 0, dx / l); }
    };
    for (let j = cj; j < Math.min(cj + C, qj1); j++) for (let i = ci; i < Math.min(ci + C, qi1); i++) {
      const q = j * W + i; if (!M[q]) continue;
      if (rawShade(D.x0 + i * 4 + 2, D.z0 + j * 4 + 2, 3) > -4) for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) quay(i * 2 + a, j * 2 + b);
      if (fine[q]) for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) cell(i * 2 + a, j * 2 + b, 1); else cell(i * 2, j * 2, 2);
    }
    if (!idx.length) continue;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aRoad', new THREE.Float32BufferAttribute(side, 1)); g.setIndex(idx); g.computeVertexNormals();
    const m = new THREE.Mesh(g, materials().street); m.receiveShadow = true; group.add(m);
    if (kPos.length) {
      const kg = new THREE.BufferGeometry(); kg.setAttribute('position', new THREE.Float32BufferAttribute(kPos, 3)); kg.setAttribute('normal', new THREE.Float32BufferAttribute(kNor, 3));
      const km = new THREE.Mesh(kg, materials().kerb); km.receiveShadow = true; group.add(km);
    }
    if (qPos.length) {
      const kg = new THREE.BufferGeometry(); kg.setAttribute('position', new THREE.Float32BufferAttribute(qPos, 3)); kg.setAttribute('normal', new THREE.Float32BufferAttribute(qNor, 3));
      const km = new THREE.Mesh(kg, materials().deck); km.receiveShadow = true; group.add(km);
    }
  }
  return group;
}
// What the tile holds at street level, per tile: vertex heights above the
// walked ground, and the "low islands" -- solid cells where nothing rises
// above 3.6 m. In the source those are planters, low walls and fountains
// melted into black spikes; they are cut out and rebuilt as planters on
// exactly the cells the wall mask blocks, so sight and touch agree.
const LOW_TOP = 3.6;
export function surveyTile(root, rect) {
  const W = rect[2] - rect[0], H = rect[3] - rect[1], top = new Float32Array(W * H).fill(-9), heights = new Map(), v = new THREE.Vector3(), y0 = sceneOf(0, 0, 0)[1], o0 = rawOf(0, 0);
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    if (!o.isMesh) return;
    const P = o.geometry.attributes.position, n = P.count, h = new Float32Array(n), xz = new Float32Array(n * 2); heights.set(o, { h, xz });
    for (let i = 0; i < n; i++) {
      v.fromBufferAttribute(P, i).applyMatrix4(o.matrixWorld); const x = v.x + o0[0], z = v.z + o0[1]; xz[i * 2] = x; xz[i * 2 + 1] = z;
      const q = h[i] = v.y - y0 - rawGround(x, z), c = Math.floor(x - rect[0]), d = Math.floor(z - rect[1]); if (c >= 0 && d >= 0 && c < W && d < H && q > top[d * W + c]) top[d * W + c] = q;
    }
  });
  const lab = new Uint8Array(W * H), islands = []; // 0 new, 1 seen, 2 low island, 3 its rim
  const solid = (i, j) => rawSolid(rect[0] + i + 0.5, rect[1] + j + 0.5);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    if (lab[j * W + i] || !solid(i, j)) continue;
    const cells = [j * W + i]; lab[j * W + i] = 1; let hi = -9, sea = false;
    for (let k = 0; k < cells.length; k++) {
      const c = cells[k] % W, d = cells[k] / W | 0; if (cells.length < 420 && rawShade(rect[0] + c, rect[1] + d, 3) > -1) sea = true;
      for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const e = c + a, f = d + b; if (e < 0 || f < 0 || e >= W || f >= H) { hi = 99; continue; } const q = f * W + e; if (top[q] > hi) hi = top[q]; if (!lab[q] && solid(e, f)) { lab[q] = 1; cells.push(q); } }
    }
    if (hi < LOW_TOP && !sea && cells.length < 420) { islands.push(cells); for (const q of cells) lab[q] = 2; }
  }
  for (const cells of islands) for (const q of cells) for (const e of [-1, 1, -W, W, -W - 1, -W + 1, W - 1, W + 1]) if (lab[q + e] !== 2) lab[q + e] = lab[q + e] === 1 ? 1 : 3;
  return { heights, islands, W, rect, inIsland: (x, z) => { const i = Math.floor(x - rect[0]), j = Math.floor(z - rect[1]); return i >= 0 && j >= 0 && i < W && j < H && lab[j * W + i] > 1; } };
}
// Tile triangles that the street mesh replaces: (1) every corner within a
// hand's breadth of the walked ground; (2) the low islands above; (3)
// loose bits below head height on walkable cells, a metre or more from
// any wall; (4) what is left of tree crowns the scan melted together:
// dark shards up to 11 m over planted ground, clear of walls and decks. (Not
// over the carriageway: real facades overhang it.)
// Walls keep at least one corner up.
function groundTriFilter(o, survey) {
  const { h, xz } = survey.heights.get(o), n = h.length, low = new Uint8Array(n);
  const loose = (x, z) => !rawSolid(x, z) && !rawSolid(x + 1.1, z) && !rawSolid(x - 1.1, z) && !rawSolid(x, z + 1.1) && !rawSolid(x, z - 1.1);
  const shred = (x, z) => rawShade(x, z, 1) > -0.9 && loose(x, z) && rawDeck(x, z) === null && !rawSolid(x + 2.4, z) && !rawSolid(x - 2.4, z) && !rawSolid(x, z + 2.4) && !rawSolid(x, z - 2.4);
  for (let i = 0; i < n; i++) {
    if (h[i] > 11 || h[i] < -4) continue; const x = xz[i * 2], z = xz[i * 2 + 1];
    if (h[i] > LOW_TOP) { if (shred(x, z)) low[i] = 3; continue; }
    if (survey.inIsland(x, z)) { low[i] = 1; continue; }
    if (h[i] > 1.9 && shred(x, z)) { low[i] = 3; continue; }
    if (h[i] > 1.9 || !(isFilled(x, z) || rawShade(x, z, 3) > 1)) continue;
    low[i] = h[i] < 0.36 ? 2 : loose(x, z) ? 1 : 0;
  }
  for (let i = 0; i < n; i++) if (h[i] > 0.3 && inSite(xz[i * 2], xz[i * 2 + 1], 1.3)) low[i] = 4; // a broken model that makes way for a building site
  return (a, b, c) => low[a] > 0 && low[b] > 0 && low[c] > 0;
}
// Planters on the low islands: granite edge, ground cover, shrubs.
function buildPlanters({ islands, W, rect }) {
  const group = new THREE.Group(), side = { p: [], n: [] }, top = [], shrubs = [], pots = [], HT = 0.46, ISO = 0.34, K = [[0, 0, 4], [1, 0, 2], [-1, 0, 2], [0, 1, 2], [0, -1, 2], [1, 1, 1], [-1, 1, 1], [1, -1, 1], [-1, -1, 1]];
  for (const cells of islands) {
    const wx = (q) => rect[0] + q % W + 0.5, wz = (q) => rect[1] + (q / W | 0) + 0.5, street = rawShade(wx(cells[0]), wz(cells[0]), 0) > 0.3;
    if (cells.length < 4) { const x = cells.reduce((s, q) => s + wx(q), 0) / cells.length, z = cells.reduce((s, q) => s + wz(q), 0) / cells.length; if (!street) pots.push({ x, y: rawGround(x, z), z, yaw: hash2(x, z) * 0.4, s: 0.85 + cells.length * 0.12 }); continue; }
    const f = new Map(); for (const q of cells) for (const [a, b, w] of K) { const k = q + b * W + a; f.set(k, (f.get(k) || 0) + w / 16); }
    const F = (i, j) => f.get(j * W + i) || 0, seen = new Set();
    for (const q of f.keys()) for (const [a, b] of [[0, 0], [-1, 0], [0, -1], [-1, -1]]) { const i = q % W + a, j = (q / W | 0) + b, key = j * W + i; if (!seen.has(key)) {
      seen.add(key); const c = [[i, j], [i, j + 1], [i + 1, j + 1], [i + 1, j]], s = c.map(([x, y]) => F(x, y) - ISO), poly = [], cut = [];
      for (let e = 0; e < 4; e++) { const g = (e + 1) % 4; if (s[e] > 0) poly.push([c[e][0], c[e][1]]); if ((s[e] > 0) !== (s[g] > 0)) { const t = s[e] / (s[e] - s[g]), p = [c[e][0] + (c[g][0] - c[e][0]) * t, c[e][1] + (c[g][1] - c[e][1]) * t, s[e] > 0]; poly.push(p); cut.push(p); } }
      if (poly.length < 3) continue; const at = (p, h) => { const x = rect[0] + p[0] + 0.5, z = rect[1] + p[1] + 0.5; return sceneOf(x, rawGround(x, z) + h, z); };
      for (let k = 1; k + 1 < poly.length; k++) for (const p of [poly[0], poly[k], poly[k + 1]]) top.push(...at(p, HT));
      for (let k = 0; k + 1 < cut.length; k += 2) { const [A, B] = cut[k][2] ? [cut[k], cut[k + 1]] : [cut[k + 1], cut[k]], dx = B[0] - A[0], dz = B[1] - A[1], l = Math.hypot(dx, dz) || 1; for (const t of [at(A, HT + 0.03), at(B, HT + 0.03), at(A, -0.15), at(B, HT + 0.03), at(B, -0.15), at(A, -0.15)]) { side.p.push(...t); side.n.push(dz / l, 0, -dx / l); } }
    } }
    if (!street) for (const q of cells) { const x = wx(q), z = wz(q), h = hash2(x * 2, z * 2); if (h < 0.78) shrubs.push({ x: x + h - 0.4, y: rawGround(x, z) + HT - 0.1, z: z + hash2(z, x) - 0.5, yaw: h * 40, s: 0.75 + 0.6 * hash2(x + 3, z), sy: 0.8 + 0.5 * h }); }
  }
  const mesh = (p, n, mat) => { if (!p.length) return; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); if (n) g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); else g.computeVertexNormals(); const m = new THREE.Mesh(g, mat); m.castShadow = m.receiveShadow = true; group.add(m); };
  const M = materials(), G = dressGeos(); mesh(side.p, side.n, M.granite); mesh(top, null, M.cover);
  chunked(group, G.shrub, M.leaf, shrubs, leafTint); chunked(group, G.pot, M.wood, pots); chunked(group, G.shrub, M.leaf, pots.map((t) => ({ ...t, y: t.y + 0.42, s: t.s * 0.95 })), leafTint);
  return group;
}

// ---------- paint ----------
const roadSdf = (x, z) => rawShade(x, z, 0);
function quadStrip(out, ax, az, bx, bz, half) { // flat painted bar following the surface
  const L = Math.hypot(bx - ax, bz - az); if (L < 0.05) return;
  const nx = -(bz - az) / L * half, nz = (bx - ax) / L * half, n = Math.max(1, Math.ceil(L / 3));
  for (let k = 0; k < n; k++) {
    const t0 = k / n, t1 = (k + 1) / n, p = [[t0, 1], [t0, -1], [t1, 1], [t1, -1]].map(([t, s]) => {
      const x = ax + (bx - ax) * t + nx * s, z = az + (bz - az) * t + nz * s;
      return sceneOf(x, rawGround(ax + (bx - ax) * t, az + (bz - az) * t) + 0.02, z);
    });
    const o = out.pos.length / 3; for (const q of p) out.pos.push(...q);
    out.idx.push(o, o + 2, o + 1, o + 1, o + 2, o + 3);
  }
}
function paintMesh(out, mat) {
  if (!out.idx.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(out.pos, 3));
  const n = new Float32Array(out.pos.length); for (let i = 1; i < n.length; i += 3) n[i] = 1;
  g.setAttribute('normal', new THREE.BufferAttribute(n, 3)); g.setIndex(out.idx);
  const m = new THREE.Mesh(g, mat); m.receiveShadow = true; return m;
}
const LANES = { primary: 4, secondary: 3, tertiary: 2, residential: 2, unclassified: 2, primary_link: 1, secondary_link: 1 };
async function buildMarkings(rect, tileName) {
  const out = { pos: [], idx: [] }, yel = { pos: [], idx: [] }, D = groundData();
  // crossings: pairs of stop-dash lines (signalised), ladder (cautionary skipped)
  const near = [];
  for (let i = 0; i < D.crossings.length; i += 7) {
    const [ax, , az, bx, , bz, type] = D.crossings.subarray(i, i + 7), mx = (ax + bx) / 2, mz = (az + bz) / 2;
    if (!inRect(mx, mz, rect) || type === 32) continue;
    near.push([mx, mz]);
    const L = Math.hypot(bx - ax, bz - az); if (L < 2) continue;
    const ux = (bx - ax) / L, uz = (bz - az) / L;
    if (type === 30) for (let s = 0.5; s < L - 0.5; s += 1.05) { const x0 = ax + ux * s, z0 = az + uz * s; if (roadSdf(x0, z0) > 1.9 && roadSdf(x0 + ux * 0.5, z0 + uz * 0.5) > 1.9) quadStrip(yel, x0, z0, x0 + ux * 0.5, z0 + uz * 0.5, 1.3); } // the yellow bars of a Hong Kong green-man crossing
    for (let s = 0.3; s < L - 0.3; s += type === 31 ? 1.2 : 0.9) for (const side of type === 31 ? [0] : [-1.55, 1.55]) {
      const w = type === 31 ? 0.6 : 0.45, x0 = ax + ux * s - uz * side, z0 = az + uz * s + ux * side;
      if (roadSdf(x0, z0) < 0.1) continue;
      quadStrip(out, x0, z0, x0 + ux * w, z0 + uz * w, type === 31 ? 1.5 : 0.05);
    }
  }
  const atCrossing = (x, z) => near.some((c) => Math.abs(c[0] - x) < 9 && Math.abs(c[1] - z) < 9 && Math.hypot(c[0] - x, c[1] - z) < 6);
  // lane lines need centrelines: OSM covers 4B + 4D only. Elsewhere the
  // road keeps its kerb lines and crossings, no invented lanes.
  let osm = null;
  if (rect[0] < 375 && rect[1] >= -300) { try { osm = await loadOsmFull(); } catch (e) { console.warn('[tile-street] lanes skipped', e); } }
  for (const w of osm ? osm.ways : []) {
    const lanes = w.lanes || LANES[w.hw]; if (!LANES[w.hw] || w.tunnel || w.layer !== 0 || !lanes) continue;
    for (let i = 0; i + 1 < w.refs.length; i++) {
      const a = osm.nodes[w.refs[i]], b = osm.nodes[w.refs[i + 1]]; if (!a || !b) continue;
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 1) continue;
      const ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L;
      for (let k = 1; k < lanes; k++) {
        const o = (k - lanes / 2) * 3.25, mid = !w.oneway && k * 2 === lanes;
        for (let s = 1; s + (mid ? 2.2 : 1.6) < L; s += mid ? 3.4 : 5.6) {
          const x = a[0] + ux * s - uz * o, z = a[1] + uz * s + ux * o;
          if (!inRect(x, z, rect) || roadSdf(x, z) < 1.7 || rawDeck(x, z) !== null && rawDeck(x, z) < rawGround(x, z) + 1 || atCrossing(x, z)) continue;
          const len = mid ? 2.2 : 1.6; quadStrip(out, x, z, x + ux * len, z + uz * len, 0.055);
        }
      }
    }
  }
  const inTile = (x, z) => inRect(x, z, rect), own = lanePaths(), G = dressGeos(), M = materials();
  paintLanes(out, own.filter((p) => p.tile === tileName)); paintBoxes(yel, quadStrip, inTile);
  const look = lookSigns(own, inTile); OWNER = tileName; chunked(null, G.lookRight, M.lookRight, look.right); chunked(null, G.lookLeft, M.lookLeft, look.left);
  const g = new THREE.Group(); for (const [o, m] of [[out, materials().paint], [yel, materials().yellow]]) { const q = paintMesh(o, m); if (q) g.add(q); } return g;
}

// ---------- decks ----------
// terrain-only.glb (already loaded for the map frame) holds the real
// road mesh of 4B + 4D. Keep only what stands clear of the street.
let infraGroup = null;
export function buildInfraDecks() {
  if (infraGroup || !model) return;
  infraGroup = new THREE.Group(); infraGroup.name = 'flyovers-4b4d';
  const v = new THREE.Vector3(); let kept = 0;
  model.updateMatrixWorld(true);
  model.traverse((o) => {
    if (!o.isMesh) return;
    let p = o, infra = false; while (p) { if (/^I\d/.test(p.name || '')) infra = true; p = p.parent; }
    if (!infra || !o.geometry.index) return;
    const P = o.geometry.attributes.position, I = o.geometry.index, n = P.count, up = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      v.fromBufferAttribute(P, i).applyMatrix4(o.matrixWorld);
      const r = rawOf(v.x, v.z); up[i] = v.y - sceneOf(0, rawGround(r[0], r[1]), 0)[1] > 0.5 ? 1 : 0;
    }
    const m = new THREE.Mesh(o.geometry, materials().deck); m.matrixAutoUpdate = false; m.matrix.copy(o.matrixWorld); m.matrixWorld.copy(o.matrixWorld);
    m.userData.drop = (a, b, c) => up[a] + up[b] + up[c] < 2; for (let i = 0; i < I.count && !m.userData.any; i += 3) m.userData.any = !m.userData.drop(I.getX(i), I.getX(i + 1), I.getX(i + 2));
    if (m.userData.any) { m.userData.keepGeo = true; infraGroup.add(m); kept++; } // the road net itself belongs to the two-tile map
  });
  batchStatics(infraGroup, () => ({ mat: materials().deck, name: 'flyovers' }), SUN_LAYER).catch((e) => console.warn('[tile-street] flyovers', e));
  outdoor.add(infraGroup);
  return kept;
}
function box(list, cx, cy, cz, sx, sy, sz, yaw, pitch = 0) { // raw frame centre
  const g = new THREE.BoxGeometry(sx, sy, sz); g.rotateX(pitch); g.rotateY(yaw);
  g.translate(...sceneOf(cx, cy, cz)); list.push(g);
}
function buildBridges(rect) {
  const B = groundData().bridges, slab = [], rail = [], roof = [];
  for (let i = 0; i < B.length; i += 10) {
    const [ax, ay, az, bx, by, bz, type, cover, drawn, near] = B.subarray(i, i + 10), mx = (ax + bx) / 2, mz = (az + bz) / 2;
    if (drawn || near || !inRect(mx, mz, rect)) continue;
    const gy = rawGround(mx, mz), my = (ay + by) / 2;
    if ((type === 1 || type === 23) && my - gy < 2.5) continue; // uneven ground, not a deck
    const run = Math.hypot(bx - ax, bz - az); if (run < 0.2) continue;
    const L = Math.hypot(run, by - ay), yaw = Math.atan2(bx - ax, bz - az), pitch = -Math.atan2(by - ay, run), wide = type === 2 ? 3.4 : 2.4;
    const px = Math.cos(yaw), pz = -Math.sin(yaw);
    box(slab, mx, my - 0.2, mz, wide, 0.34, L + 0.5, yaw, pitch);
    if (type === 12) for (let s = 0.15, n = Math.ceil(Math.abs(by - ay) / 0.16); s < n; s++) { // treads
      const t = s / n; box(slab, ax + (bx - ax) * t, ay + (by - ay) * t - 0.02, az + (bz - az) * t, wide - 0.1, 0.1, run / n * 0.96, yaw);
    }
    for (const s of [-1, 1]) {
      const ox = px * s * wide / 2, oz = pz * s * wide / 2;
      box(rail, mx + ox, my + 1.06, mz + oz, 0.06, 0.06, L + 0.4, yaw, pitch);
      box(slab, mx + ox, my + 0.12, mz + oz, 0.1, 0.3, L + 0.4, yaw, pitch);
      for (let d = 0.6; d < run; d += 1.5) { const t = d / run; box(rail, ax + (bx - ax) * t + ox, ay + (by - ay) * t + 0.55, az + (bz - az) * t + oz, 0.045, 1.05, 0.045, yaw); }
      if (cover === 1) for (let d = 2; d < run; d += 6) { const t = d / run; box(rail, ax + (bx - ax) * t + ox, ay + (by - ay) * t + 1.35, az + (bz - az) * t + oz, 0.12, 2.7, 0.12, yaw); }
    }
    if (cover === 1) box(roof, mx, my + 2.75, mz, wide + 0.5, 0.14, L + 0.3, yaw, pitch);
    if (type === 2 && hash2(mx * 3, mz * 3) < Math.min(1, run / 18) && my - gy > 3 && roadSdf(mx, mz) < 1.5) box(slab, mx, (gy + my) / 2 - 0.3, mz, 0.9, my - gy - 0.1, 0.9, yaw);
  }
  const g = new THREE.Group();
  for (const [l, m] of [[slab, materials().concrete], [rail, materials().steel], [roof, materials().roof]]) {
    if (!l.length) continue;
    const mg = mergeGeometries(l, false); for (const q of l) q.dispose();
    const mesh = new THREE.Mesh(mg, m); mesh.castShadow = mesh.receiveShadow = true; g.add(mesh);
  }
  return g;
}

// ---------- dressing ----------
function leafTint(t, c) { const k = hash2(t.x * 3, t.z * 3); return c.setRGB(0.74 + 0.26 * k, 0.74 + 0.18 * k, 0.50 + 0.22 * hash2(t.z, t.x)); } // sun-bleached olive, not garden green
let geos = null;
function dressGeos() {
  if (geos) return geos;
  const col = (g, c, lamp) => { const n = g.attributes.position.count, a = new Float32Array(n * 3), k = new THREE.Color(c); for (let i = 0; i < n; i++) k.toArray(a, i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); if (lamp !== undefined) g.setAttribute('aLamp', new THREE.BufferAttribute(new Float32Array(n).fill(lamp), 1)); return g; };
  const at = (g, x, y, z) => g.translate(x, y, z);
  const trunk = new THREE.CylinderGeometry(0.085, 0.13, 4.4, 6, 3, true); { const p = trunk.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i) + 2.2; const fl = 1 + 1.3 * Math.max(0, 0.55 - y) + 0.10 * Math.sin(i * 2.4); p.setXYZ(i, p.getX(i) * fl + Math.sin(y * 0.8) * 0.12, y, p.getZ(i) * fl); } trunk.computeVertexNormals(); }
  const limbs = [[0.5, 0.3], [-0.6, 0.9], [0.2, -0.7]].map(([x, z]) => { const g = new THREE.CylinderGeometry(0.03, 0.075, 2.5, 4, 1, true); g.translate(0, 1.2, 0); g.rotateZ(-x * 0.9); g.rotateX(z * 0.9); g.translate(0, 3.5, 0); return g; });
  // Canopy: leaf cards on a squashed shell. Normals point out of the
  // crown, so the light rolls over it as one volume, not card by card.
  const crown = (N, k0, grow) => { const cards = []; for (let i = 0; i < N; i++) {
    const a = i * 2.39996, t = (i + 0.5) / N, r = Math.sqrt(1 - (2 * t - 1) ** 2), s = (1.0 + hash2(i, 41) * 0.55) * grow, k = k0 + (1 - k0) * hash2(i, 42);
    const p = new THREE.Vector3(Math.cos(a) * r * 1.85 * k, (2 * t - 1) * 1.35 * k, Math.sin(a) * r * 1.85 * k);
    const g = new THREE.PlaneGeometry(s * 1.5, s * 1.5);
    g.rotateX(hash2(i, 43) * 2.4 - 1.2); g.rotateY(a + hash2(i, 44) * 1.5); g.translate(p.x, p.y + 5.5, p.z);
    const q = g.attributes.position, n = g.attributes.normal, c = new Float32Array(q.count * 3);
    for (let v = 0; v < q.count; v++) { const nv = new THREE.Vector3(q.getX(v), (q.getY(v) - 5.1) * 1.3, q.getZ(v)).normalize(); n.setXYZ(v, nv.x, nv.y, nv.z); const d = 0.62 + 0.38 * Math.min(1, Math.max(0, (q.getY(v) - 3.9) / 2.6)); c[v * 3] = c[v * 3 + 1] = c[v * 3 + 2] = d; }
    g.setAttribute('color', new THREE.BufferAttribute(c, 3)); cards.push(g); } return mergeGeometries(cards); };
  const bush = (N, size) => { const shrub = []; // knee-high: the same leaf cards on a smaller, denser shell
    for (let i = 0; i < N; i++) { const a = i * 2.39996, t = (i + 0.5) / N, r = Math.sqrt(1 - (2 * t - 1) ** 2), g = new THREE.PlaneGeometry(size, size); g.rotateX(hash2(i, 51) * 2.2 - 1.1); g.rotateY(a + hash2(i, 52)); g.translate(Math.cos(a) * r * 0.42, 0.42 + (2 * t - 1) * 0.3, Math.sin(a) * r * 0.42);
      const q = g.attributes.position, n = g.attributes.normal, c = new Float32Array(q.count * 3); for (let v = 0; v < q.count; v++) { const w = new THREE.Vector3(q.getX(v), q.getY(v) - 0.15, q.getZ(v)).normalize(); n.setXYZ(v, w.x, w.y, w.z); c[v * 3] = c[v * 3 + 1] = c[v * 3 + 2] = 0.6 + 0.4 * Math.min(1, Math.max(0, q.getY(v) / 0.8)); } g.setAttribute('color', new THREE.BufferAttribute(c, 3)); shrub.push(g); } return mergeGeometries(shrub); };
  const pot = [col(at(new THREE.BoxGeometry(1.1, 0.5, 1.1), 0, 0.25, 0), 0x8d8981), col(at(new THREE.BoxGeometry(0.94, 0.02, 0.94), 0, 0.505, 0), 0x2a2317)];
  const pole = [at(new THREE.CylinderGeometry(0.06, 0.11, 9.2, 6, 1, true), 0, 4.6, 0), at(new THREE.CylinderGeometry(0.15, 0.17, 0.9, 6), 0, 0.45, 0)];
  const arm = new THREE.CylinderGeometry(0.04, 0.05, 2.2, 4, 1, true); arm.rotateX(Math.PI / 2 - 0.16); arm.translate(0, 9.25, 1.0); pole.push(arm);
  const headG = new THREE.BoxGeometry(0.26, 0.1, 0.72); headG.translate(0, 9.42, 2.1);
  const railing = [], tube = (r, L) => new THREE.CylinderGeometry(r, r, L, 4, 1, true); // 2 m HK-style pedestrian guard rail; the thin bars are single quads
  for (const y of [0.16, 1.02]) railing.push(at(tube(0.03, 2).rotateZ(Math.PI / 2), 0, y, 0)); for (const x of [-1, 1]) railing.push(at(tube(0.04, 1.1), x, 0.55, 0));
  const railingLite = railing.slice(0, 3).map((g) => g.clone()); for (let i = 1; i < 12; i++) railing.push(at(new THREE.PlaneGeometry(0.022, 0.86), -1 + i / 6, 0.59, 0));
  const sig = [col(at(new THREE.CylinderGeometry(0.055, 0.07, 3.3, 8), 0, 1.65, 0), 0xc9cbc8), col(at(new THREE.BoxGeometry(0.3, 0.92, 0.2), 0, 3.05, 0.16), 0x15171a), col(at(new THREE.BoxGeometry(0.26, 0.5, 0.18), 0.02, 2.15, 0.15), 0x15171a),
    col(at(new THREE.CircleGeometry(0.1, 12), 0, 3.34, 0.27), 0xff2a1a), col(at(new THREE.CircleGeometry(0.1, 12), 0, 3.05, 0.27), 0x3a2a08), col(at(new THREE.CircleGeometry(0.1, 12), 0, 2.76, 0.27), 0x0a2a18), col(at(new THREE.BoxGeometry(0.2, 0.3, 0.14), 0, 1.1, 0.1), 0xd8b21e)];
  const bin = [col(at(new THREE.CylinderGeometry(0.24, 0.24, 0.82, 12), 0, 0.45, 0), 0xb5551c), col(at(new THREE.CylinderGeometry(0.27, 0.27, 0.1, 12), 0, 0.9, 0), 0x2a2b2c)];
  // Promenade: granite-and-timber bench, harbour balustrade, palms.
  const bx = (sx, sy, sz, x, y, z, c) => col(at(new THREE.BoxGeometry(sx, sy, sz), x, y, z), c);
  const bench = [bx(0.34, 0.40, 0.50, -0.75, 0.20, 0, 0x8f8b84), bx(0.34, 0.40, 0.50, 0.75, 0.20, 0, 0x8f8b84)]; for (let i = 0; i < 5; i++) bench.push(bx(2.1, 0.045, 0.088, 0, 0.43, -0.21 + i * 0.105, i % 2 ? 0x7a5636 : 0x86603c));
  const searail = [bx(2, 0.06, 0.10, 0, 1.08, 0, 0x9a7a55)]; for (const y of [0.22, 0.43, 0.64, 0.85]) searail.push(bx(2, 0.028, 0.028, 0, y, 0, 0xb4b8ba)); for (const x of [-1, 1]) searail.push(bx(0.07, 1.06, 0.12, x * 0.965, 0.53, 0, 0x6f7477)); searail.push(bx(2, 0.16, 0.34, 0, 0.06, 0, 0x8d8980));
  const searailLite = [searail[0], searail[2], searail[4], searail[7]].map((g) => g.clone());
  const ptrunk = new THREE.CylinderGeometry(0.13, 0.2, 6.6, 6, 5, true); { const q = ptrunk.attributes.position; for (let i = 0; i < q.count; i++) { const y = q.getY(i) + 3.3, k = 1 + 0.07 * Math.sin(y * 9) + (y < 0.5 ? 0.35 * (0.5 - y) : 0); q.setXYZ(i, q.getX(i) * k + 0.05 * y * y * 0.12, y, q.getZ(i) * k); } ptrunk.computeVertexNormals(); }
  const fronds = []; for (let i = 0; i < 22; i++) { const g = new THREE.PlaneGeometry(0.85, 3.1, 2, 3), q = g.attributes.position, L = 2.2 + 0.9 * hash2(i, 61), rise = 1.15 - 1.75 * (i / 22), a = i * 2.39996;
    for (let v = 0; v < q.count; v++) { const t = (q.getY(v) + 1.55) / 3.1, w = q.getX(v); q.setXYZ(v, w, 6.55 + rise * t * L * 0.62 - 1.5 * t * t, L * t * Math.cos(rise * 0.55) + 0.05); q.setY(v, q.getY(v) - Math.abs(w) * 0.55); } g.rotateY(a); g.translate(0.26, 0, 0); g.computeVertexNormals(); const nn = g.attributes.normal; for (let v = 0; v < nn.count; v++) nn.setXYZ(v, nn.getX(v) * 0.5, Math.abs(nn.getY(v)) * 0.6 + 0.5, nn.getZ(v) * 0.5); fronds.push(g); }
  // Parked vehicles: lathed side profile, separate glass, real HK sizes.
  const veh = (prof, glass, w, len, body, trim, wheels, wr) => {
    const list = [], ex = (pts, ww, c, oy = 0) => { const sh = new THREE.Shape(); pts.forEach(([a, b], i) => (i ? sh.lineTo(a, b) : sh.moveTo(a, b))); const g = new THREE.ExtrudeGeometry(sh, { depth: ww, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 1, curveSegments: 4 }); g.translate(0, oy, -ww / 2); g.rotateY(-Math.PI / 2); g.deleteAttribute('uv'); return col(g.index ? g.toNonIndexed() : g, c, 0); };
    list.push(ex(prof, w - 0.1, body)); for (const gl of glass) list.push(ex(gl[0], w - 0.1 + (gl[1] || 0.03), gl[2] || 0x14191d));
    for (const t of trim) { const b = new THREE.BoxGeometry(t[3], t[4], t[5]); b.translate(t[0], t[1], t[2]); b.deleteAttribute('uv'); list.push(col(b.toNonIndexed(), t[6], t[7] || 0)); }
    for (const z of wheels) for (const sx of [-1, 1]) { const g = new THREE.CylinderGeometry(wr, wr, 0.22, 12); g.rotateZ(Math.PI / 2); g.translate(sx * (w / 2 - 0.1), wr, z); g.deleteAttribute('uv'); list.push(col(g.toNonIndexed(), 0x111214, 0)); const h = new THREE.CylinderGeometry(wr * 0.58, wr * 0.58, 0.235, 8); h.rotateZ(Math.PI / 2); h.translate(sx * (w / 2 - 0.1), wr, z); h.deleteAttribute('uv'); list.push(col(h.toNonIndexed(), 0x9a9da0, 0)); }
    const g = mergeGeometries(list); g.computeVertexNormals(); return g;
  };
  const lampsOf = (w, zf, zr, y) => [[-w / 2 + 0.25, y, zf, 0.34, 0.16, 0.06, 0xf2efe2, 1], [w / 2 - 0.25, y, zf, 0.34, 0.16, 0.06, 0xf2efe2, 1], [-w / 2 + 0.22, y + 0.05, zr, 0.26, 0.2, 0.06, 0x8e1410, 2], [w / 2 - 0.22, y + 0.05, zr, 0.26, 0.2, 0.06, 0x8e1410, 2], [0, y - 0.2, zf + 0.01, 0.52, 0.12, 0.03, 0xe8e8e4]];
  // Car bodies: cross-sections lofted nose to tail [z, sill y, half width,
  // belt y, roof y, half roof width]; flags say where the glass is.
  const shell = (st, glass, body, roof, extra, wheels, wr, w) => {
    const ring = ([, yb, hw, be, tp, ht]) => { const R = [[hw * 0.93, yb], [hw, yb + 0.2], [hw * 0.995, be], [ht + 0.035, tp - 0.06], [ht * 0.78, tp - 0.005], [0, tp + 0.015]]; return [...R, ...R.slice(0, 5).reverse().map(([x, y]) => [-x, y])]; };
    const pos = [], colr = [], lamp = [], B = new THREE.Color(body), T = new THREE.Color(roof), K = new THREE.Color(0x0d1114), S = new THREE.Color(0x1a1c1e);
    const tri = (a, b, c, k) => { for (const q of [a, b, c]) { pos.push(...q); colr.push(k.r, k.g, k.b); lamp.push(k === K ? -1 : 0); } };
    for (let i = 0; i + 1 < st.length; i++) { const A = ring(st[i]), C = ring(st[i + 1]), za = st[i][0], zc = st[i + 1][0];
      for (let k = 0; k < 10; k++) { const seg = k < 5 ? k : 9 - k, g = glass(i, seg), c = g ? K : seg === 0 ? S : seg > 2 ? T : B, p = [A[k][0], A[k][1], za], q = [A[k + 1][0], A[k + 1][1], za], r = [C[k][0], C[k][1], zc], t = [C[k + 1][0], C[k + 1][1], zc]; tri(p, r, q, c); tri(q, r, t, c); } }
    for (const [s0, f] of [[st[0], 1], [st[st.length - 1], 0]]) { const R = ring(s0), m = [0, (s0[1] + s0[4]) / 2, s0[0]]; for (let k = 0; k < 11; k++) { const u = R[k], v = R[(k + 1) % 11], P = [u[0], u[1], s0[0]], Q = [v[0], v[1], s0[0]]; f ? tri(m, P, Q, B) : tri(m, Q, P, B); } }
    let g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g = toCreasedNormals(g, 0.62); g.setAttribute('color', new THREE.Float32BufferAttribute(colr, 3)); g.setAttribute('aLamp', new THREE.Float32BufferAttribute(lamp, 1));
    const list = [g], part = (q, c, l = 0) => { q.deleteAttribute('uv'); list.push(col(q.index ? q.toNonIndexed() : q, c, l)); };
    for (const t of extra) part(new THREE.BoxGeometry(t[3], t[4], t[5]).translate(t[0], t[1], t[2]), t[6], t[7] || 0);
    for (const z of wheels) for (const sx of [-1, 1]) { const X = sx * (w / 2 - 0.10);
const face = (r, x, c, n) => part(new THREE.CircleGeometry(r, n).rotateY(sx * Math.PI / 2).translate(x, wr, z), c);
      face(wr * 1.2, sx * (w / 2 + 0.006), 0x08090a, 14); part(new THREE.CylinderGeometry(wr, wr, 0.22, 14, 1, true).rotateZ(Math.PI / 2).translate(X, wr, z), 0x131416); face(wr, X + sx * 0.112, 0x131416, 14); face(wr * 0.62, X + sx * 0.116, 0x9da1a4, 10); face(wr * 0.2, X + sx * 0.119, 0x33373a, 6); }
    return mergeGeometries(list);
  };
  const SED = [[2.30, 0.42, 0.70, 0.58, 0.62, 0.60], [2.16, 0.27, 0.81, 0.68, 0.75, 0.70], [1.5, 0.26, 0.86, 0.82, 0.88, 0.74], [0.98, 0.26, 0.87, 0.90, 0.95, 0.74], [0.28, 0.26, 0.88, 0.93, 1.41, 0.60], [-0.28, 0.26, 0.88, 0.94, 1.47, 0.62], [-0.37, 0.26, 0.88, 0.94, 1.47, 0.62], [-1.12, 0.26, 0.88, 0.95, 1.43, 0.60], [-1.22, 0.26, 0.875, 0.95, 1.41, 0.60], [-1.78, 0.27, 0.86, 0.97, 1.03, 0.70], [-2.2, 0.30, 0.82, 0.92, 0.98, 0.68], [-2.32, 0.42, 0.74, 0.70, 0.80, 0.64]];
  const sedGlass = (i, seg) => (seg === 2 && i >= 3 && i <= 8 && i !== 5 && i !== 7) || (seg > 2 && (i === 3 || i === 8));
  const trimOf = (w, zf, zr, y) => [...lampsOf(w, zf, zr, y), [-w / 2 - 0.07, 1.0, 0.72, 0.15, 0.11, 0.09, 0x15171a], [w / 2 + 0.07, 1.0, 0.72, 0.15, 0.11, 0.09, 0x15171a], [0, y - 0.13, zf + 0.004, 0.62, 0.15, 0.05, 0x121315], [0, y - 0.3, zr - 0.004, 0.5, 0.12, 0.05, 0xd8c23a]];
  const kind = (g, k) => { g.setAttribute('aKind', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count).fill(k), 1)); return g; };
  const taxi = shell(SED, sedGlass, 0xc4130b, 0xd3d6d6, [...trimOf(1.74, 2.22, -2.27, 0.64), [0, 1.56, -0.02, 0.62, 0.15, 0.17, 0xf3efdf, 3]], [1.42, -1.34], 0.32, 1.76);
  const carG = shell(SED, sedGlass, 0xffffff, 0xffffff, trimOf(1.74, 2.22, -2.27, 0.64), [1.42, -1.34], 0.33, 1.76);
  // The player's car: the same saloon without its roof, so the driver shows.
  const OPEN = [[2.30, 0.42, 0.70, 0.58, 0.62, 0.60], [2.16, 0.27, 0.81, 0.68, 0.75, 0.70], [1.5, 0.26, 0.86, 0.82, 0.88, 0.74], [0.98, 0.26, 0.87, 0.90, 0.95, 0.74], [0.66, 0.26, 0.88, 0.92, 0.97, 0.80], [0.60, 0.26, 0.88, 0.93, 0.95, 0.80], [-1.12, 0.26, 0.88, 0.95, 0.96, 0.80], [-1.20, 0.26, 0.875, 0.95, 1.00, 0.78], [-1.78, 0.27, 0.86, 0.95, 1.00, 0.72], [-2.2, 0.30, 0.82, 0.88, 0.93, 0.68], [-2.3, 0.42, 0.74, 0.74, 0.80, 0.6]];
  const openCar = shell(OPEN, () => false, 0x7c1f1b, 0x7c1f1b, [...trimOf(1.74, 2.22, -2.30, 0.64), [0, 0.965, -0.27, 1.5, 0.03, 1.66, 0x17130f], ...[-0.38, 0.38].flatMap((x) => [[x, 1.03, -0.32, 0.52, 0.12, 0.52, 0x8a6a48], [x, 1.19, -0.63, 0.48, 0.38, 0.11, 0x8a6a48], [x, 1.43, -0.66, 0.24, 0.11, 0.08, 0x7a5d3e]]), [0, 1.03, -1.0, 1.3, 0.14, 0.3, 0x7a5d3e], [0, 1.02, 0.52, 1.5, 0.12, 0.2, 0x1a1714],
    [-0.72, 1.20, 0.60, 0.05, 0.48, 0.05, 0x9da1a4], [0.72, 1.20, 0.60, 0.05, 0.48, 0.05, 0x9da1a4], [0, 1.43, 0.60, 1.49, 0.04, 0.05, 0x9da1a4], [0, 0.99, 0.66, 1.49, 0.03, 0.05, 0x9da1a4]], [1.42, -1.34], 0.33, 1.76);
  kind(openCar, 1);
  const VAN = [[2.40, 0.40, 0.72, 0.78, 0.86, 0.66], [2.24, 0.28, 0.83, 0.95, 1.04, 0.74], [1.95, 0.27, 0.85, 1.04, 1.24, 0.74], [1.36, 0.27, 0.855, 1.10, 1.92, 0.70], [0.48, 0.27, 0.86, 1.12, 1.98, 0.71], [0.38, 0.27, 0.86, 1.12, 1.98, 0.71], [-1.0, 0.27, 0.86, 1.12, 1.98, 0.71], [-1.1, 0.27, 0.86, 1.12, 1.98, 0.71], [-2.2, 0.28, 0.85, 1.12, 1.94, 0.70], [-2.36, 0.36, 0.82, 1.08, 1.78, 0.68]];
  const vanGlass = (i, seg) => (seg === 2 && (i === 2 || i === 3 || i === 5 || i === 7)) || (seg > 2 && i === 2);
  const van = shell(VAN, vanGlass, 0xffffff, 0xffffff, trimOf(1.7, 2.30, -2.38, 0.78), [1.5, -1.45], 0.34, 1.72);
  const MINI = [[3.45, 0.45, 0.88, 0.9, 1.0, 0.8], [3.3, 0.33, 0.98, 1.05, 1.2, 0.88], [3.0, 0.32, 1.0, 1.15, 2.3, 0.88], ...[2.0, 1.92, 0.9, 0.82, -0.2, -0.28, -1.3, -1.38, -2.4, -2.48].map((z) => [z, 0.32, 1.0, 1.2, 2.58, 0.9]), [-3.3, 0.34, 1.0, 1.2, 2.5, 0.9], [-3.45, 0.42, 0.96, 1.15, 2.3, 0.86]];
  const mini = shell(MINI, (i, seg) => (seg === 2 && i >= 1 && i % 2 === 0 && i < 13) || (seg > 1 && i === 1), 0xece4c6, 0x178246, [...trimOf(2.0, 3.36, -3.47, 0.72), [0, 2.42, 3.02, 1.1, 0.26, 0.05, 0xf4f0df, 3]], [2.2, -1.9], 0.38, 2.0);
  // Double-decker, 11.9 m: two glass bands, pillars, destination blind.
  const busOf = (body, low, band) => {
    const G = 0x0d1114, L = [], p = (x0, x1, y0, y1, z0, z1, c, l) => L.push([(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, x1 - x0, y1 - y0, z1 - z0, c, l || (c === G ? -1 : 0)]);
    for (const s of [-1, 1]) {
      const X = (a, b) => [Math.min(s * a, s * b), Math.max(s * a, s * b)];
      p(...X(1.225, 1.262), 0.34, 0.95, -5.85, 5.8, low); p(...X(1.225, 1.264), 2.18, 2.62, -5.9, 5.85, band);
      p(...X(1.20, 1.266), 1.22, 2.12, -5.5, 5.9, G); p(...X(1.20, 1.266), 2.84, 3.86, -5.7, 5.9, G);
      for (let k = 0; k < 7; k++) { const z = -4.9 + k * 1.62; p(...X(1.24, 1.272), 1.22, 2.12, z, z + 0.07, 0x24282b); p(...X(1.24, 1.272), 2.84, 3.86, z, z + 0.07, 0x24282b); }
      if (s > 0) for (const z of [4.35, -0.6]) { p(...X(1.24, 1.275), 0.42, 2.16, z - 0.6, z + 0.6, 0x15191c); p(...X(1.25, 1.28), 0.5, 2.1, z - 0.02, z + 0.02, 0x4a4f52); } // doors on the kerb side
      p(...X(1.26, 1.52), 2.35, 2.43, 5.75, 5.83, 0x17191b); p(...X(1.42, 1.60), 1.75, 2.35, 5.72, 5.86, 0x17191b);
    }
    p(-1.16, 1.16, 1.08, 2.36, 5.86, 6.0, G); p(-1.18, 1.18, 2.86, 3.98, 5.80, 5.98, G); p(-1.0, 1.0, 2.44, 2.80, 5.9, 6.0, 0x0a0a0a); p(-1.05, 1.05, 0.34, 0.62, 5.9, 6.02, low);
    for (let k = 0, x = -0.9; k < 11; k++) { const w = k < 3 ? 0.13 : 0.07 + 0.07 * hash2(k, 71), y = k < 3 ? 0.11 : 0.07 + 0.03 * hash2(k, 72); p(-x - w, -x, 2.62 - y, 2.62 + y, 6.0, 6.012, 0xffa028, 3); x += w + (k === 2 ? 0.16 : 0.035); }
    p(-1.1, 1.1, 3.0, 3.75, -6.0, -5.86, G); p(-0.9, 0.9, 0.5, 1.5, -6.0, -5.9, low); p(-0.45, 0.45, 2.5, 2.78, -6.0, -5.95, 0x0a0a0a); p(-0.3, -0.02, 2.56, 2.72, -6.01, -6.0, 0xffa028, 3); p(-1.2, 1.2, 4.38, 4.44, -5.6, 5.5, 0xd9d9d4);
    for (const s of [-1, 1]) { p(s * 0.95 - 0.16, s * 0.95 + 0.16, 0.72, 0.92, 5.96, 6.03, 0xf2efe2, 1); p(s * 1.05 - 0.1, s * 1.05 + 0.1, 0.9, 1.35, -6.02, -5.94, 0x8e1410, 2); }
    return veh([[-5.9, 0.35], [5.82, 0.35], [5.93, 1.1], [5.85, 4.2], [5.55, 4.4], [-5.75, 4.4], [-5.95, 4.2]], [], 2.5, 11.9, body, L, [3.4, -2.6, -4.0], 0.49);
  };
  const bus = busOf(0xc41a10, 0x8a110c, 0xe6dfcc), busY = busOf(0xe3ae26, 0xa01c14, 0xc42a1c);
  // Fixed to the walls: window air-conditioner on its bracket, drain pipe,
  // canvas awning, bamboo pole, dust net.
  const pl = (w, h, x, y, z, c) => col(new THREE.PlaneGeometry(w, h).translate(x, y, z), c);
  const ac = [bx(0.66, 0.42, 0.50, 0, 0.21, 0.12, 0xb9b8b0), pl(0.56, 0.32, 0, 0.21, 0.374, 0x303233), pl(0.56, 0.03, 0, 0.28, 0.378, 0x96968f), pl(0.56, 0.03, 0, 0.20, 0.378, 0x96968f), pl(0.56, 0.03, 0, 0.12, 0.378, 0x96968f), col(new THREE.PlaneGeometry(0.74, 0.54).rotateX(Math.PI / 2).translate(0, -0.012, 0.12), 0x6d675d)]; // 22 triangles: there are thousands
  const acLite = [pl(0.66, 0.42, 0, 0.21, 0.37, 0x77776f), col(new THREE.PlaneGeometry(0.5, 0.42).rotateY(Math.PI / 2).translate(0.33, 0.21, 0.12), 0xb9b8b0), col(new THREE.PlaneGeometry(0.5, 0.42).rotateY(-Math.PI / 2).translate(-0.33, 0.21, 0.12), 0xb9b8b0)];
  const pipe = [col(new THREE.CylinderGeometry(0.055, 0.055, 1, 4, 1, true).translate(0, 0.5, 0.02), 0x6c6a63)];
  const awn = new THREE.PlaneGeometry(2.3, 1.05, 6, 1); awn.rotateX(-0.95); awn.translate(0, -0.32, 0.45);
  const grille = [bx(1.7, 0.02, 1.7, 0, 0, 0, 0x2b2d2f)]; for (let i = 0; i < 9; i++) grille.push(bx(0.06, 0.03, 1.6, -0.72 + i * 0.18, 0.004, 0, 0x54585b));
  const pole1 = new THREE.CylinderGeometry(0.042, 0.048, 1, 5, 1, true), pole2 = pole1.clone().rotateZ(Math.PI / 2);
  // Past 50 m every vehicle is this: body, glasshouse, lamps; 46 triangles.
  const fb = (sx, sy, sz, x, y, z, c, l) => { const g = new THREE.BoxGeometry(sx, sy, sz).translate(x, y, z).toNonIndexed(); g.deleteAttribute('uv'); return col(g, c, l); };
  const farCar = mergeGeometries([fb(1.72, 0.62, 4.5, 0, 0.62, 0, 0xffffff, 0), fb(1.46, 0.46, 2.1, 0, 1.15, -0.25, 0x0d1114, -1), fb(1.30, 0.05, 1.6, 0, 1.41, -0.25, 0xffffff, 0), fb(1.66, 0.34, 3.3, 0, 0.20, 0, 0x111214, 0)]);
  for (const [x, z, c, l] of [[0.6, 2.262, 0xf2efe2, 1], [-0.6, 2.262, 0xf2efe2, 1], [0.62, -2.262, 0x8e1410, 2], [-0.62, -2.262, 0x8e1410, 2]]) { const g = new THREE.PlaneGeometry(0.34, 0.16); if (z < 0) g.rotateY(Math.PI); const t = g.translate(x, 0.7, z).toNonIndexed(); t.deleteAttribute('uv'); farCar.userData.l = [...(farCar.userData.l || []), col(t, c, l)]; }
  const farCarG = mergeGeometries([farCar, ...farCar.userData.l]); kind(farCarG, 0);
  kind(taxi, 1); kind(carG, 1); kind(van, 2);
  geos = { ac: mergeGeometries(ac), pipe: mergeGeometries(pipe), awning: awn, bamboo: pole1, bambooX: pole2, net: new THREE.PlaneGeometry(1, 1), grille: mergeGeometries(grille), openCar, farCar: farCarG, taxi, car: carG, van, mini, bus, busY, shrub: bush(18, 0.88), shrubLite: bush(7, 1.25), pot: mergeGeometries(pot), trunk: mergeGeometries([trunk, ...limbs]), canopy: crown(isMobile || liteLevel ? 30 : 60, 0.5, 1), canopyLite: crown(15, 0.62, 1.75), trunkLite: new THREE.CylinderGeometry(0.09, 0.15, 4.4, 3, 1, true).translate(0.05, 2.2, 0), pole: mergeGeometries(pole), poleLite: mergeGeometries([at(new THREE.CylinderGeometry(0.06, 0.11, 9.2, 3, 1, true), 0, 4.6, 0), arm.clone()]), head: headG, railing: mergeGeometries(railing), railingLite: mergeGeometries(railingLite), searailLite: mergeGeometries(searailLite), acLite: mergeGeometries(acLite), signal: mergeGeometries(sig), bin: mergeGeometries(bin), glow: new THREE.PlaneGeometry(4.2, 4.2), pad: new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), lookRight: new THREE.PlaneGeometry(2.1, 1.05).rotateX(-Math.PI / 2), lookLeft: new THREE.PlaneGeometry(2.1, 1.05).rotateX(-Math.PI / 2), bench: mergeGeometries(bench), searail: mergeGeometries(searail), ptrunk, fronds: mergeGeometries(fronds) };
  return geos;
}
// Every kind of street object is one pool (tile-batch.js): far = where it
// stops being drawn, swap = where the light version takes over, near =
// how far round the player it still throws a live shadow.
const KINDS = { trunk: { far: 330, swap: 42, near: 34 }, canopy: { far: 480, swap: 55, near: 38 }, shrub: { far: 150, swap: 38, near: 20 }, pot: { far: 120 }, pole: { far: 250, swap: 60, near: 34 }, head: { far: 250, receive: false }, glow: { far: 330, receive: false, order: 3, on: () => lookUniforms.uNight.value > 0.01 },
  railing: { far: 130, swap: 26 }, signal: { far: 170, near: 30 }, bin: { far: 90 }, grille: { far: 50 }, bench: { far: 120 }, searail: { far: 240, swap: 40, near: 22 }, ptrunk: { far: 300, near: 30 }, fronds: { far: 340, near: 34 }, pad: { far: 60, receive: false }, lookRight: { far: 70 }, lookLeft: { far: 70 },
  ac: { far: 150, swap: 55 }, pipe: { far: 90 }, awning: { far: 170, near: 20 }, bamboo: { far: 160, near: 24 }, bambooX: { far: 160 }, net: { far: 380 } };
let OWNER = ''; // tile being dressed
function chunked(group, geo, mat, list, tint) {
  const key = Object.keys(KINDS).find((k) => geos[k] === geo); if (!list.length) return; if (!key) throw new Error('no pool for this geometry');
  definePool(key, geo, mat, { ...KINDS[key], lite: geos[key + 'Lite'] || null, tint: !!tint });
  fillPool(key, OWNER, list.map((t) => { const [x, y, z] = sceneOf(t.x, t.y, t.z), k = t.s || 1; return { x, y, z, yaw: t.yaw, sx: t.sx || k, sy: t.sx ? t.h || 1 : k * (t.sy || 1), sz: t.sx ? t.sz || 1 : k, color: tint ? tint(t, new THREE.Color()) : null }; }));
}
function buildReliefMeshes(group, R) { // things fixed to the walls above the shops (lists from tile-walls.js)
  const G = dressGeos(), M = materials();
  chunked(group, G.ac, M.vcol, R.ac); chunked(group, G.pipe, M.vcol, R.pipe, null, false); chunked(group, G.awning, M.cloth, R.awning, (t, c) => c.setHex([0x2f5d46, 0x8a2f27, 0x2e4a75, 0xb9a98a][Math.floor(hash2(t.x * 3, t.z * 3 + t.y) * 4)]));
  chunked(group, G.bamboo, M.bamboo, R.bamboo.filter((t) => !t.lean)); chunked(group, G.bambooX, M.bamboo, R.bamboo.filter((t) => t.lean)); chunked(group, G.net, M.net, R.net, null, false);
}
function buildDressing(rect) {
  const g = new THREE.Group(), G = dressGeos(), M = materials(), D = groundData();
  const palms = [], grilles = [], benches = [], searails = [], trees = [], lamps = [], rails = [], signals = [], bins = [], park = { taxi: [], car: [], van: [], mini: [], bus: [], busY: [] }, taken = new Set(), placed = [];
  const spot = (x, z, r) => { const k = Math.round(x / r) + ':' + Math.round(z / r) + ':' + r; if (taken.has(k)) return false; taken.add(k); return true; };
  const clear = (x, z, r) => !rawSolid(x, z) && !rawSolid(x + r, z) && !rawSolid(x - r, z) && !rawSolid(x, z + r) && !rawSolid(x, z - r) && rawDeck(x, z) === null && rawShade(x, z, 3) < -4;
  const cross = [];
  for (let i = 0; i < D.crossings.length; i += 7) { const c = D.crossings.subarray(i, i + 7); if (inRect(c[0], c[2], [rect[0] - 20, rect[1] - 20, rect[2] + 20, rect[3] + 20])) cross.push(c); }
  const nearCross = (x, z, r) => cross.some((c) => Math.min(Math.hypot(c[0] - x, c[2] - z), Math.hypot(c[3] - x, c[5] - z)) < r);
  // Harbour balustrade: walk along the shoreline contour in 2 m steps, so
  // the panels join end to end round every bend.
  const seaAt = (x, z) => rawShade(x, z, 3), snap = ([x, z]) => { for (let k = 0; k < 3; k++) { const a = seaAt(x + 1.5, z) - seaAt(x - 1.5, z), b = seaAt(x, z + 1.5) - seaAt(x, z - 1.5), l = Math.hypot(a, b); if (l < 0.5) return null; const d = -0.9 - seaAt(x, z); x += a / l * d; z += b / l * d; if (k === 2) return [x, z, a / l, b / l]; } };
  const railKeys = new Map(), railNear = (x, z, r) => { const i = Math.floor(x / 4), j = Math.floor(z / 4); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const q of railKeys.get((i + a) + ':' + (j + b)) || []) if (Math.hypot(q[0] - x, q[1] - z) < r) return true; return false; };
  const traceRail = (at) => {
    let p = snap(at); if (!p || railNear(p[0], p[1], 1.9)) return;
    for (const dir of [1, -1]) { let a = p; for (let n = 0; n < 400; n++) {
      const b = snap([a[0] + a[3] * 2 * dir, a[1] - a[2] * 2 * dir]); if (!b || !inRect(b[0], b[1], rect)) break;
      const mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2, L = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (a[2] + b[2]) / 2, uz = (a[3] + b[3]) / 2; if (L < 1.2 || L > 2.9 || railNear(mx, mz, 1.35)) break;
      const bl = rawSolid(mx - ux * 1.2, mz - uz * 1.2) || roadSdf(mx - ux, mz - uz) > -1.5; // the quay is built over here
      if (!bl) searails.push({ x: mx, y: rawGround(mx - ux * 0.5, mz - uz * 0.5), z: mz, yaw: Math.atan2(ux, uz), sx: L / 2, sz: 1 });
      const key = Math.floor(mx / 4) + ':' + Math.floor(mz / 4); if (!railKeys.has(key)) railKeys.set(key, []); railKeys.get(key).push([mx, mz]); a = b;
    } }
  };
  const grad = (x, z) => { const a = roadSdf(x + 2, z) - roadSdf(x - 2, z), b = roadSdf(x, z + 2) - roadSdf(x, z - 2), l = Math.hypot(a, b) || 1; return [a / l, b / l]; };
  const wide = (x, z, n) => roadSdf(x + n[0] * 4.5, z + n[1] * 4.5) > 3.2; // a real street, not a lane
  for (let z = rect[1] + 1; z < rect[3]; z += 2) for (let x = rect[0] + 1; x < rect[2]; x += 2) {
    const s = roadSdf(x, z), h = hash2(x * 2, z * 2);
    if (s < -0.1 && s > -2.1) { // the 2 m next to a kerb
      const n = grad(x, z); let px = x + n[0] * (-0.75 - s), pz = z + n[1] * (-0.75 - s); // exactly 0.75 m in
      if (Math.abs(roadSdf(px, pz) + 0.75) > 0.7 || !clear(px, pz, 0.4) || !wide(px, pz, n)) { /* lane or doorway */ } else {
        const y = rawGround(px, pz), yaw = Math.atan2(n[0], n[1]), xr = nearCross(px, pz, 5);
        if (!xr && spot(px, pz, 24)) lamps.push({ x: px, y, z: pz, yaw });
        else if (!xr && h < 0.5 && spot(px, pz, 11) && clear(px - n[0], pz - n[1], 1)) trees.push({ x: px - n[0] * 0.5, y, z: pz - n[1] * 0.5, yaw: h * 40, s: 0.85 + h * 0.8, sy: 0.9 + hash2(x, z + 9) * 0.3 });
        else if (!xr && h > 0.985 && spot(px, pz, 40)) bins.push({ x: px, y, z: pz, yaw });
      }
      // continuous guard rails on the busy blocks, broken at crossings
      const rx = x + n[0] * (-0.32 - s), rz = z + n[1] * (-0.32 - s);
      if (hash2(Math.floor(x / 46), Math.floor(z / 46)) < 0.52 && wide(rx, rz, n) && !nearCross(rx, rz, 7) && clear(rx, rz, 0.3) && spot(rx, rz, 2)) rails.push({ x: rx, y: rawGround(rx - n[0] * 0.5, rz - n[1] * 0.5), z: rz, yaw: Math.atan2(n[0], n[1]) });
    }
    // Vehicles: kerbside ones parked, the lanes further out queue behind a
    // crossing as they would on red. Left-hand traffic (kerb on the left).
    // They do not drive; nothing here is traffic data.
    if (s > 0.2 && s < 9.4) for (const lane of TRAFFIC_ON ? [1.25] : [1.25, 4.5, 7.75]) {
      if (Math.abs(s - lane) > 1.05) continue;
      const n = grad(x, z), kerbside = lane < 2, r1 = hash2(x * 3 + lane * 7, z * 3), isBus = r1 > (kerbside ? 0.90 : 0.87), half = isBus ? 6.0 : 2.4, tx = n[1], tz = -n[0], px = x + n[0] * (lane - s), pz = z + n[1] * (lane - s);
      if (!kerbside && roadSdf(px + n[0] * 1.5, pz + n[1] * 1.5) < lane + 0.8) continue; // past the middle of the road
      let ahead = 99, over = false;
      for (const c of cross) { const mx = (c[0] + c[3]) / 2 - px, mz = (c[2] + c[5]) / 2 - pz, f = mx * tx + mz * tz, lat = Math.abs(mx * tz - mz * tx), hw = Math.hypot(c[3] - c[0], c[5] - c[2]) / 2 + 1; if (lat > hw) continue; if (Math.abs(f) < half + 3.2) { over = true; break; } if (f > 0) ahead = Math.min(ahead, f - half); }
      if (over || (TRAFFIC_ON && (nearLane(px, pz, 2.2) || nearLane(px + tx * half, pz + tz * half, 2.2) || nearLane(px - tx * half, pz - tz * half, 2.2)))) continue; // leave the moving lane clear
      const block = hash2(Math.floor(x / 34) + 7, Math.floor(z / 34)), want = kerbside ? (block > 0.55 ? 0.8 : 0.10) : ahead < 34 ? 0.92 : ahead < 60 ? 0.42 : 0.14;
      if (hash2(x * 5 + 1, z * 5 + lane) > want || !inRect(px + tx * half, pz + tz * half, rect) || !inRect(px - tx * half, pz - tz * half, rect) || rawDeck(px, pz) !== null || !wide(px, pz, n) || (kerbside && nearCross(px, pz, 10))) continue;
      if (![1, 0.5, -0.5, -1].every((k) => Math.abs(roadSdf(px + tx * half * k, pz + tz * half * k) - lane) < 0.6)) continue;
      if (placed.some((v) => { const ex = v.x - px, ez = v.z - pz; return Math.abs(ex * tx + ez * tz) < half + v.half + 1.1 && Math.abs(ex * tz - ez * tx) < 2.5; })) continue;
      placed.push({ x: px, z: pz, half });
      const kind = isBus ? (hash2(x + 3, z * 7) < 0.62 ? 'bus' : 'busY') : r1 < 0.42 ? 'taxi' : r1 < 0.72 ? 'car' : r1 < 0.80 ? 'mini' : 'van';
      park[kind].push({ x: px, y: (rawGround(px + tx * half * 0.6, pz + tz * half * 0.6) + rawGround(px - tx * half * 0.6, pz - tz * half * 0.6)) / 2, z: pz, yaw: Math.atan2(tx, tz), h });
    }
    // Waterfront edge
    const sea = rawShade(x, z, 3);
    if (sea > -12 && sea < -0.2 && s < -5) {
      const gx = rawShade(x + 2, z, 3) - rawShade(x - 2, z, 3), gz = rawShade(x, z + 2, 3) - rawShade(x, z - 2, 3), gl = Math.hypot(gx, gz);
      if (gl > 0.8) {
        const ux = gx / gl, uz = gz / gl, yaw = Math.atan2(ux, uz), to = (d) => [x + ux * (d - sea), z + uz * (d - sea)], ok = (q, r) => !rawSolid(q[0], q[1]) && !rawSolid(q[0] + r, q[1]) && !rawSolid(q[0] - r, q[1]) && !rawSolid(q[0], q[1] + r) && !rawSolid(q[0], q[1] - r);
        if (sea > -2.2) { const q = to(-0.9), d = (q[0] * uz - q[1] * ux), k = Math.round(d / 2) * 2 - d, rq = [q[0] + uz * k, q[1] - ux * k]; if (Math.abs(rawShade(rq[0], rq[1], 3) + 0.9) < 0.35 && !searails.some((t) => Math.hypot(t.x - rq[0], t.z - rq[1]) < 1.7)) searails.push({ x: rq[0], y: rawGround(rq[0] - ux * 0.8, rq[1] - uz * 0.8), z: rq[1], yaw }); }
        else if (sea < -4 && sea > -6) { const q = to(-5); if (ok(q, 1) && spot(q[0], q[1], 9)) benches.push({ x: q[0], y: rawGround(q[0], q[1]), z: q[1], yaw }); else { const l = to(-6.4); if (ok(l, 1) && spot(l[0], l[1], 23)) lamps.push({ x: l[0], y: rawGround(l[0], l[1]), z: l[1], yaw }); } }
        else if (sea < -8 && sea > -10.5) { const q = to(-9); if (ok(q, 1.4) && rawDeck(q[0], q[1]) === null && spot(q[0], q[1], 10)) palms.push({ x: q[0], y: rawGround(q[0], q[1]), z: q[1], yaw: h * 30, s: 0.9 + 0.35 * h }); }
      }
    }
    // Squares: a tree in a grille here and there, with a bench facing it.
    // Generic planting, kept off the walking lines and away from the spawn.
    if (s < -8.5 && sea < -11.5 && h > 0.38 && spot(x, z, 13) && Math.hypot(x - SPAWN_RAW.x, z - SPAWN_RAW.z) > 11 && [0, 1, 2, 3, 4, 5].every((k) => !rawSolid(x + Math.cos(k * 1.047) * 3.2, z + Math.sin(k * 1.047) * 3.2)) && !rawSolid(x, z) && rawDeck(x, z) === null && rawShade(x, z, 1) < -3) {
      trees.push({ x, y: rawGround(x, z), z, yaw: h * 77, s: 1.0 + 0.5 * hash2(z, x), sy: 1 }); grilles.push({ x, y: rawGround(x, z) + 0.012, z, yaw: 0 });
      if (h > 0.6) { const a = h * 50, bx1 = x + Math.sin(a) * 2.3, bz1 = z + Math.cos(a) * 2.3; benches.push({ x: bx1, y: rawGround(bx1, bz1), z: bz1, yaw: a }); } }
    const gr = rawShade(x, z, 1);
    if (gr > 1.2 && h < 0.13 && spot(x, z, 5) && !rawSolid(x, z) && rawDeck(x, z) === null) trees.push({ x, y: rawGround(x, z), z, yaw: h * 99, s: 1.05 + hash2(x + 5, z) * 1.15, sy: 0.9 + h * 2 });
  }
  for (const c of cross) {
    if (c[6] !== 30) continue;
    for (const [x, z, ox, oz] of [[c[0], c[2], c[3], c[5]], [c[3], c[5], c[0], c[2]]]) {
      if (!inRect(x, z, rect) || !spot(x, z, 7)) continue;
      const L = Math.hypot(ox - x, oz - z) || 1, ux = (ox - x) / L, uz = (oz - z) / L, px = x - ux * 0.5 - uz * 2.1, pz = z - uz * 0.5 + ux * 2.1;
      if (!rawSolid(px, pz) && roadSdf(px, pz) < 0.2) signals.push({ x: px, y: rawGround(px, pz), z: pz, yaw: Math.atan2(-uz, ux) });
    }
  }
  const lod = isMobile || liteLevel ? 0.55 : 1, keep = (l) => l.filter((t) => hash2(t.x * 5, t.z * 5) < lod);
  const T = keep(trees), ob = [];
  chunked(g, G.trunk, M.bark, T); chunked(g, G.canopy, M.leaf, T, leafTint);
  chunked(g, G.pole, M.steel, lamps); chunked(g, G.head, M.lampHead, lamps, null, false);
  chunked(g, G.glow, M.glow, lamps.map((t) => ({ x: t.x + Math.sin(t.yaw) * 2.1, y: t.y + 9.35, z: t.z + Math.cos(t.yaw) * 2.1 })), null, false);
  chunked(g, G.railing, M.rail, rails, null, false); chunked(g, G.signal, M.vcol, signals); chunked(g, G.bin, M.vcol, bins);
  chunked(g, G.grille, M.vcol, grilles, null, false); chunked(g, G.bench, M.wood, benches); chunked(g, G.searail, M.wood, searails); chunked(g, G.ptrunk, M.bark, palms); chunked(g, G.fronds, M.frond, palms);
  for (const t of palms) ob.push([t.x, t.z, 0.24]); for (const t of benches) for (const d of [-0.7, 0, 0.7]) ob.push([t.x + Math.cos(t.yaw) * d, t.z - Math.sin(t.yaw) * d, 0.34]);
  for (const t of searails) for (const d of [-0.66, 0, 0.66]) ob.push([t.x + Math.cos(t.yaw) * d, t.z - Math.sin(t.yaw) * d, 0.34]);
  setParked(OWNER, park);
  for (const [k, l] of Object.entries(park)) {
    for (const t of l) for (const d of k.startsWith('bus') ? [-4.7, -2.4, 0, 2.4, 4.7] : [-1.25, 0, 1.25]) ob.push([t.x + Math.sin(t.yaw) * d, t.z + Math.cos(t.yaw) * d, k.startsWith('bus') ? 1.3 : 0.92]);
  }
  const PAD = { taxi: [2.5, 5.4], car: [2.5, 5.4], van: [2.5, 5.5], mini: [2.9, 7.7], bus: [3.4, 12.9], busY: [3.4, 12.9] }, pads = [];
  for (const [k, l] of Object.entries(park)) for (const t of l) pads.push({ x: t.x, y: t.y + 0.035, z: t.z, yaw: t.yaw, sx: PAD[k][0], sz: PAD[k][1] });
  for (const t of benches) pads.push({ x: t.x, y: t.y + 0.03, z: t.z, yaw: t.yaw, sx: 2.5, sz: 0.9 }); for (const t of T.concat(palms)) pads.push({ x: t.x, y: t.y + 0.03, z: t.z, yaw: 0, sx: 1.1, sz: 1.1 });
  chunked(g, G.pad, M.contact, pads, null, false);
  for (const t of T) ob.push([t.x, t.z, 0.22 * t.s]); for (const t of lamps) ob.push([t.x, t.z, 0.16]); for (const t of signals) ob.push([t.x, t.z, 0.12]); for (const t of bins) ob.push([t.x, t.z, 0.27]);
  for (const t of rails) for (const d of [-0.75, 0, 0.75]) ob.push([t.x + Math.cos(t.yaw) * d, t.z - Math.sin(t.yaw) * d, 0.1]);
  return { group: g, ob, lamps, stats: { vehicles: Object.values(park).reduce((a, l) => a + l.length, 0), trees: T.length, lamps: lamps.length, rails: rails.length, signals: signals.length, bins: bins.length } };
}
export function setLampNight(n) { if (mats) mats.lampHead.emissiveIntensity = n * 4; }

// ---------- per tile ----------
const built = new Map(); // name -> { group }
export async function buildStreet(name, rect, walls, survey) {
  if (built.has(name)) return;
  const rec = { group: new THREE.Group(), stats: {} }; built.set(name, rec);
  rec.group.name = 'street-' + name; outdoor.add(rec.group);
  const live = () => built.get(name) === rec;
  rec.group.add(buildFill(rect));
  const rest = [() => { if (survey) rec.group.add(buildPlanters(survey)); }, () => rec.group.add(buildBridges(rect)), () => { if (DRESS) rec.lanes = traceTraffic(name, rect); }, async () => { const m = await buildMarkings(rect, name); if (m && live()) rec.group.add(m); },
    () => { if (DRESS && walls) { const f = buildFrontage(rect, walls, name); rec.front = f.stats; rec.bays = f.bays; buildReliefMeshes(rec.group, f.relief); } },
    () => { const s = buildSites(rect); if (!s) return; s.skin.layers.enable(SUN_LAYER); rec.group.add(new THREE.Mesh(s.solid, materials().baked), s.skin); addObstacles(name, s.obstacles); },
    () => { if (DRESS) { const d = buildDressing(rect); rec.group.add(d.group);
      const near = new Map(); for (const o of d.ob) { const k = Math.floor(o[0] / 6) + ':' + Math.floor(o[1] / 6); if (!near.has(k)) near.set(k, []); near.get(k).push(o); }
      const blocked = (x, z, r) => { const i = Math.floor(x / 6), j = Math.floor(z / 6); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const o of near.get((i + a) + ':' + (j + b)) || []) if (Math.hypot(o[0] - x, o[1] - z) < o[2] + r) return true; return false; };
      const q = buildSquares(rect, { lamps: d.lamps, blocked,
        keep: [0, 9, 18, 27, 36].map((t) => [SPAWN_RAW.x - Math.sin(SPAWN_YAW) * t, SPAWN_RAW.z - Math.cos(SPAWN_YAW) * t, 7]), // the first view down the square stays open
        focus: [[SPAWN_RAW.x, SPAWN_RAW.z, 55], ...CHECKIN_POIS.map((p) => [p.raw[0], p.raw[1], p.radius + 20])] });
      if (q.geometry) rec.group.add(new THREE.Mesh(q.geometry, M.baked)); if (walls) fillPool('board', name, q.boards.map((t) => { const [x, y, z] = sceneOf(t.x, t.y, t.z); return { x, y, z, yaw: t.yaw, sx: t.w, sy: t.sy, sz: 1, seed: t.seed }; }));
      rec.stats = { ...rec.front, ...d.stats, ...q.stats }; addObstacles(name, d.ob.concat(q.ob)); } },
    () => { if (DRESS) placePeople(name, rect, rec.bays || []); }];
  const M = materials(), SOLID = new Map([[M.concrete, 0x8d8a83], [M.granite, 0x8d8981], [M.cover, 0x2c3a1a], [M.kerb, 0xa9a59c], [M.roof, 0x5d6a70], [M.steel, 0x8b9094], [M.baked, 0xffffff]]), MARK = new Map([[M.paint, 0xdad7cc], [M.yellow, 0xe0a013]]);
  rest.splice(7, 0, () => batchStatics(rec.group, (m) => (SOLID.has(m) ? { mat: M.solid, color: SOLID.get(m) } : MARK.has(m) ? { mat: M.marks, color: MARK.get(m), name: 'marks', sun: false } : m === M.street ? { mat: m, extra: 'aRoad', name: 'ground', sun: false } : m === M.deck ? { mat: m, name: 'quay', sun: false } : null), SUN_LAYER));
  for (const f of rest) { // one piece per frame: no long stall on a boundary crossing
    await new Promise((r) => setTimeout(r, 16)); if (!live()) return; OWNER = name;
    try { await f(); } catch (e) { console.warn('[tile-street]', name, e); }
  }
}
export function dropStreet(name) {
  const rec = built.get(name); if (!rec) return;
  built.delete(name); dropObstacles(name); dropPeople(name); dropTraffic(name); dropPools(name); outdoor.remove(rec.group);
  rec.group.traverse((o) => { if (o.isBatchedMesh) o.dispose(); else if (o.isMesh) o.geometry.dispose(); }); // shared materials stay
}
export const streetStats = () => ({ ...Object.fromEntries([...built].map(([k, v]) => [k, v.stats])), people: peopleStats(), traffic: trafficStats() });
export function openCarMesh() { const g = new THREE.InstancedMesh(dressGeos().openCar.clone(), materials().paintwork, 1); g.setMatrixAt(0, new THREE.Matrix4()); return g; } // instanced because the shared paint shader expects it
trafficAssets(() => ({ geos: dressGeos(), mat: materials().paintwork, contact: materials().contact }));

// A tile's meshes become one culled multi-draw over one array texture.
export { extractWalls };
export const chunkTile = (root, survey, alive) => batchAtlas(root, { attr: 'aWall', name: 'city-tile', filter: (o) => groundTriFilter(o, survey), material: cityAtlas, layer: SUN_LAYER, alive });
