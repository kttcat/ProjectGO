// 41-buildings: houses, market/well/shed, facilities, shrine (+assembly
// timeline), shrine-island set and farm plots — extracted from 40-gfx
// (split cut 3). Pure move, logic verbatim; closure state arrives via
// ctx, built meshes and the assembly state return to 40-gfx, which
// owns frame/click wiring. No import back into 40-gfx.
import * as THREE from 'three';
import { defaultSave } from './35-doll.js';


// Vertex welding: exact position+colour duplicates collapse to one
// vertex + uint16 index. Flat shading derives normals from screen
// derivatives, so sharing vertices cannot soften facets; adjacent
// faces with different colours keep separate vertices by key.
export function weldPosColor(pos, col) {
  const seen = new Map(), up = [], uc = [], idx = [];
  for (let i = 0; i < pos.length; i += 3) {
    const k = pos[i] + ',' + pos[i+1] + ',' + pos[i+2] + '|' + col[i] + ',' + col[i+1] + ',' + col[i+2];
    let id = seen.get(k);
    if (id === undefined) { id = up.length / 3; seen.set(k, id); up.push(pos[i], pos[i+1], pos[i+2]); uc.push(col[i], col[i+1], col[i+2]); }
    idx.push(id);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(up, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(uc, 3));
  g.setIndex(idx);
  g.computeBoundingSphere();
  return g;
}

export function buildBuildings(ctx) {
  const { scene, paper, applyPlanetBend, heightAt, island, isIsland,
    seasonVegMats, buildBaseModel, groundY, LIFT } = ctx;
  // Content volume: paper houses appear as the village growth stage rises.
  // Detail pass: door, windows, eave trim, plinth and chimney baked into
  // vertex-colour geometry (bake method, same as the distant
  // silhouettes), so detail goes up while draw calls go down
  // (2 meshes/house -> 1). Door faces the village centre.
  // Bake helper (Muse bake method): parts -> one vertex-colour geometry.
  // Optional vertical gradient (2026-12-18): grad = { y0, y1, base }
  // bakes a dark-base -> full-top factor into the vertex colours
  // (smoothstep over local y; colour interpolates per fragment, so
  // no extra height segments are needed). Kept mild (base ~0.84) and
  // same-source with the canopy gradient in 40-gfx: it grounds walls
  // together with the plinth/fake-shadow discs instead of stacking a
  // second darkening into black. Rollback: ?nogradient=1.
  const noGradient = new URLSearchParams(location.search).get('nogradient') === '1';
  const bakeParts = (parts, grad = null) => {
    const pos = [], col = [];
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
    for (const [geo0, hex, x, y, z, ry, rz = 0] of parts) {
      const geo = geo0.index ? geo0.toNonIndexed() : geo0;
      e.set(0, ry, rz); q.setFromEuler(e);
      m4.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(1, 1, 1));
      geo.applyMatrix4(m4);
      const pp = geo.attributes.position;
      const c = new THREE.Color(hex);
      for (let i = 0; i < pp.count; i++) {
        const y = pp.getY(i);
        pos.push(pp.getX(i), y, pp.getZ(i));
        let f = 1;
        if (grad && !noGradient) {
          const t = Math.min(1, Math.max(0, (y - grad.y0) / (grad.y1 - grad.y0)));
          f = grad.base + (1 - grad.base) * t * t * (3 - 2 * t);
        }
        col.push(c.r * f, c.g * f, c.b * f);
      }
      geo.dispose(); // temp copy; merged geometry below owns the data
      if (geo !== geo0) geo0.dispose();
    }
    // No normal attribute: bakedPaperMat is flatShading (derivatives).
    return weldPosColor(pos, col);
  };
  // One shared vertex-colour material for every baked building
  // (houses/shed/market/well/facilities): fewer material switches.
  const bakedPaperMat = paper(0xffffff);
  bakedPaperMat.vertexColors = true;
  // Three house variants (art b) from one parts table: roof/eave/wall
  // palette, mirrored chimney and a door-side prop differ per variant,
  // so the six houses stop reading as copy-paste. Still one baked
  // geometry per variant + the shared material: 1 draw call per house.
  const houseParts = (v) => [
      // [geometry, colour, x, y, z, rotY]
      [new THREE.BoxGeometry(0.98, 0.1, 0.98), 0xc9a17a, 0, 0.05, 0, 0], // plinth
      [new THREE.BoxGeometry(0.9, 0.7, 0.9), v.wall, 0, 0.35, 0, 0], // walls
      [new THREE.BoxGeometry(1.06, 0.07, 1.06), v.eave, 0, 0.72, 0, 0], // eave trim
      [new THREE.ConeGeometry(0.85, 0.5, 4), v.roof, 0, 0.99, 0, Math.PI / 4], // roof
      [new THREE.BoxGeometry(0.2, 0.38, 0.04), 0x8a5a33, 0, 0.24, 0.46, 0], // door
      [new THREE.BoxGeometry(0.3, 0.05, 0.14), 0x9db4c0, 0, 0.025, 0.5, 0], // doorstep
      [new THREE.BoxGeometry(0.16, 0.16, 0.04), 0x8fc1d4, -0.26, 0.45, 0.46, 0], // window L
      [new THREE.BoxGeometry(0.16, 0.16, 0.04), 0x8fc1d4, 0.26, 0.45, 0.46, 0], // window R
      [new THREE.BoxGeometry(0.04, 0.16, 0.16), 0x8fc1d4, -0.46, 0.45, 0, 0], // window side
      [new THREE.BoxGeometry(0.04, 0.16, 0.16), 0x8fc1d4, 0.46, 0.45, 0, 0], // window side
      [new THREE.BoxGeometry(0.14, 0.3, 0.14), 0xa08b76, v.chimneyX, 1.08, -0.18, 0], // chimney
      [new THREE.BoxGeometry(0.2, 0.05, 0.2), 0x8a6d4b, v.chimneyX, 1.24, -0.18, 0], // chimney cap
      ...v.prop,
  ];
  const houseGeos = [
    // A: original salmon roof, chimney right, no prop.
    { wall: 0xf7ead1, eave: 0xc95f5d, roof: 0xf28482, chimneyX: 0.24, prop: [] },
    // B: slate-blue roof, chimney mirrored left, crate + barrel by door.
    { wall: 0xf2e8d8, eave: 0x527a96, roof: 0x6a8eae, chimneyX: -0.24, prop: [
      [new THREE.BoxGeometry(0.22, 0.22, 0.22), 0xb08954, -0.34, 0.11, 0.52, 0.25], // crate
      [new THREE.CylinderGeometry(0.1, 0.1, 0.26, 8), 0x8a5a33, 0.36, 0.13, 0.5, 0], // barrel
    ] },
    // C: ochre roof, chimney right, flower boxes under front windows.
    { wall: 0xf7e3c3, eave: 0xc47b3a, roof: 0xe9a13b, chimneyX: 0.24, prop: [
      [new THREE.BoxGeometry(0.24, 0.08, 0.1), 0x7fb069, -0.26, 0.32, 0.48, 0], // flower box
      [new THREE.BoxGeometry(0.24, 0.08, 0.1), 0xef476f, 0.26, 0.32, 0.48, 0], // flower box
      [new THREE.CylinderGeometry(0.09, 0.07, 0.16, 8), 0xc95f5d, 0.36, 0.08, 0.52, 0], // pot
    ] },
  ].map((v) => bakeParts(houseParts(v), { y0: 0, y1: 1.25, base: 0.84 }));
  const houseMeshes = [];
  for (let i = 0; i < 6; i++) {
    const h = new THREE.Mesh(houseGeos[i % houseGeos.length], bakedPaperMat);
    const ang = (i / 6) * Math.PI * 2;
    const hx = island.center.x + Math.cos(ang) * 3.2, hz = island.center.z + Math.sin(ang) * 3.2;
    h.position.set(hx, heightAt(hx, hz), hz);
    h.rotation.y = Math.atan2(-Math.cos(ang), -Math.sin(ang)); // door (+z) faces centre
    h.visible = false;
    scene.add(h);
    houseMeshes.push(h);
  }

  // Content batch 2 buildings: market (stage 1), well (stage 2), shed
  // (warehouse milestone). Visibility mirrors contentBuildings(econ).
  // Market detail pass (same bake method): plinth, counter + top slab,
  // four canopy posts, striped canopy, goods crates and a sign board
  // baked into ONE mesh (2 -> 1), counter front (+z) faces the centre.
  const marketMesh = new THREE.Mesh(bakeParts([
    [new THREE.BoxGeometry(1.2, 0.08, 0.9), 0x9a7b5a, 0, 0.04, 0, 0], // plinth
    [new THREE.BoxGeometry(1.1, 0.42, 0.75), 0xf2c14e, 0, 0.29, 0, 0], // counter
    [new THREE.BoxGeometry(1.18, 0.06, 0.84), 0xf7ead1, 0, 0.53, 0, 0], // counter top
    [new THREE.BoxGeometry(0.07, 0.34, 0.07), 0x8a5a33, -0.54, 0.7, -0.4, 0], // post
    [new THREE.BoxGeometry(0.07, 0.34, 0.07), 0x8a5a33, 0.54, 0.7, -0.4, 0], // post
    [new THREE.BoxGeometry(0.07, 0.34, 0.07), 0x8a5a33, -0.54, 0.7, 0.4, 0], // post
    [new THREE.BoxGeometry(0.07, 0.34, 0.07), 0x8a5a33, 0.54, 0.7, 0.4, 0], // post
    [new THREE.BoxGeometry(1.3, 0.1, 1.0), 0xef476f, 0, 0.9, 0, 0], // canopy
    [new THREE.BoxGeometry(1.3, 0.12, 0.18), 0xf7ead1, 0, 0.9, -0.26, 0], // canopy stripe
    [new THREE.BoxGeometry(1.3, 0.12, 0.18), 0xf7ead1, 0, 0.9, 0.26, 0], // canopy stripe
    [new THREE.BoxGeometry(0.24, 0.16, 0.24), 0x7fb069, -0.36, 0.64, 0.12, 0.2], // goods crate
    [new THREE.BoxGeometry(0.24, 0.16, 0.24), 0xf2844d, 0, 0.64, 0.16, -0.15], // goods crate
    [new THREE.BoxGeometry(0.24, 0.16, 0.24), 0xd94f3d, 0.36, 0.64, 0.12, 0.3], // goods crate
    [new THREE.BoxGeometry(0.52, 0.16, 0.04), 0xf7ead1, 0, 0.72, 0.44, 0], // sign board
  ], { y0: 0, y1: 1.15, base: 0.85 }), bakedPaperMat);
  marketMesh.position.set(2.0, heightAt(2.0, 1.4), 1.4);
  marketMesh.rotation.y = Math.atan2(-2.0, -1.4); // front (+z) faces centre
  scene.add(marketMesh);
  // Well detail pass: plinth, stone ring + rim, water surface, two
  // roof posts (the old roof floated), crossbar, rope and bucket
  // baked into ONE mesh (2 -> 1).
  const wellMesh = new THREE.Mesh(bakeParts([
    [new THREE.CylinderGeometry(0.54, 0.58, 0.08, 8), 0x8a9ba8, 0, 0.04, 0, 0], // plinth
    [new THREE.CylinderGeometry(0.42, 0.46, 0.35, 8), 0x9db4c0, 0, 0.24, 0, 0], // stone ring
    [new THREE.CylinderGeometry(0.34, 0.34, 0.04, 8), 0x4a90c4, 0, 0.4, 0, 0], // water
    [new THREE.CylinderGeometry(0.48, 0.48, 0.07, 8), 0xb8c8d4, 0, 0.44, 0, 0], // rim
    [new THREE.BoxGeometry(0.08, 0.5, 0.08), 0x8a5a33, -0.4, 0.68, 0, 0], // post
    [new THREE.BoxGeometry(0.08, 0.5, 0.08), 0x8a5a33, 0.4, 0.68, 0, 0], // post
    [new THREE.BoxGeometry(0.92, 0.08, 0.1), 0x7a4f2a, 0, 0.92, 0, 0], // crossbar
    [new THREE.ConeGeometry(0.58, 0.35, 4), 0x6a8eae, 0, 1.12, 0, Math.PI / 4], // roof
    [new THREE.BoxGeometry(0.03, 0.24, 0.03), 0x5d3d20, 0, 0.76, 0, 0], // rope
    [new THREE.BoxGeometry(0.18, 0.16, 0.18), 0xb08954, 0, 0.58, 0, 0.3], // bucket
    [new THREE.BoxGeometry(0.16, 0.05, 0.05), 0x5d3d20, 0.52, 0.92, 0, 0], // crank
  ], { y0: 0, y1: 1.15, base: 0.85 }), bakedPaperMat);
  wellMesh.position.set(-2.0, heightAt(-2.0, 1.2), 1.2);
  wellMesh.rotation.y = Math.atan2(2.0, -1.2); // bucket side faces centre
  scene.add(wellMesh);
  // Shed detail pass (same bake method as houses): plinth, eave trim,
  // double door + crossbar, ramp, side windows and stacked crates
  // baked into ONE vertex-colour mesh (2 meshes -> 1), door faces the
  // village centre so the warehouse reads as storage, not a blank box.
  const shedGeo = bakeParts([
    [new THREE.BoxGeometry(1.08, 0.1, 0.98), 0x9a7b5a, 0, 0.05, 0, 0], // plinth
    [new THREE.BoxGeometry(1.0, 0.8, 0.9), 0xc9a17a, 0, 0.4, 0, 0], // walls
    [new THREE.BoxGeometry(1.14, 0.07, 1.04), 0x8a6d4b, 0, 0.82, 0, 0], // eave trim
    [new THREE.ConeGeometry(0.85, 0.4, 4), 0x8a6d4b, 0, 1.05, 0, Math.PI / 4], // roof
    [new THREE.BoxGeometry(0.24, 0.52, 0.04), 0x7a4f2a, -0.13, 0.31, 0.46, 0], // door L
    [new THREE.BoxGeometry(0.24, 0.52, 0.04), 0x86582f, 0.13, 0.31, 0.46, 0], // door R
    [new THREE.BoxGeometry(0.56, 0.07, 0.05), 0x5d3d20, 0, 0.42, 0.47, 0], // crossbar
    [new THREE.BoxGeometry(0.6, 0.05, 0.24), 0xb8c0c8, 0, 0.025, 0.56, 0], // ramp
    [new THREE.BoxGeometry(0.04, 0.18, 0.18), 0x8fc1d4, -0.51, 0.55, 0, 0], // window side
    [new THREE.BoxGeometry(0.04, 0.18, 0.18), 0x8fc1d4, 0.51, 0.55, 0, 0], // window side
    [new THREE.BoxGeometry(0.28, 0.28, 0.28), 0xb08954, 0.68, 0.14, 0.32, 0], // crate
    [new THREE.BoxGeometry(0.22, 0.22, 0.22), 0xc9a17a, 0.68, 0.39, 0.32, 0.4], // crate top
  ], { y0: 0, y1: 1.25, base: 0.84 });
  const shedMesh = new THREE.Mesh(shedGeo, bakedPaperMat);
  shedMesh.position.set(-2.0, heightAt(-2.0, -1.6), -1.6);
  shedMesh.rotation.y = Math.atan2(2.0, 1.6); // door (+z) faces centre
  scene.add(shedMesh);
  // Five-element facilities + plaza/roads (road level from the earth
  // skill). Simple paper shapes in element colours around the centre.
  // Facility detail pass: shared plinth + element-colour base + trim,
  // then element props, all baked into ONE mesh per facility (2 -> 1),
  // front (+z) facing the village centre like the houses.
  const facilityMeshes = {};
  const facilityBase = (color, trim) => [
    [new THREE.BoxGeometry(0.98, 0.08, 0.98), 0x9a7b5a, 0, 0.04, 0, 0], // plinth
    [new THREE.BoxGeometry(0.9, 0.22, 0.9), color, 0, 0.19, 0, 0], // base
    [new THREE.BoxGeometry(0.96, 0.05, 0.96), trim, 0, 0.32, 0, 0], // trim
  ];
  const facilityDefs = [
    ['woodshop', 0xb07d4f, 0x8a5a33, [
      [new THREE.CylinderGeometry(0.13, 0.13, 0.8, 6), 0x8a5a33, -0.08, 0.48, -0.15, 0, Math.PI / 2], // log
      [new THREE.CylinderGeometry(0.13, 0.13, 0.8, 6), 0x9a6a3d, -0.08, 0.48, 0.13, 0, Math.PI / 2], // log
      [new THREE.CylinderGeometry(0.13, 0.13, 0.8, 6), 0x8a5a33, -0.08, 0.69, -0.01, 0, Math.PI / 2], // log top
      [new THREE.CylinderGeometry(0.17, 0.19, 0.26, 6), 0xc9a17a, 0.32, 0.48, 0.28, 0], // stump
      [new THREE.BoxGeometry(0.05, 0.42, 0.05), 0x7a4f2a, 0.32, 0.78, 0.28, 0, 0.5], // axe handle
      [new THREE.BoxGeometry(0.16, 0.12, 0.04), 0x9aa5b1, 0.42, 0.94, 0.28, 0], // axe head
    ]],
    ['metal', 0x9aa5b1, 0x5d6d7e, [
      [new THREE.BoxGeometry(0.34, 0.3, 0.34), 0x6b7a89, -0.22, 0.5, 0.1, 0], // forge
      [new THREE.CylinderGeometry(0.09, 0.11, 0.4, 6), 0x5d6d7e, -0.22, 0.85, 0.1, 0], // chimney
      [new THREE.BoxGeometry(0.2, 0.08, 0.2), 0xf2844d, -0.22, 0.68, 0.1, 0.3], // embers
      [new THREE.BoxGeometry(0.3, 0.14, 0.3), 0x7a4f2a, 0.24, 0.42, 0.05, 0], // anvil stump
      [new THREE.BoxGeometry(0.18, 0.16, 0.2), 0x5d6d7e, 0.24, 0.57, 0.05, 0], // anvil waist
      [new THREE.BoxGeometry(0.52, 0.12, 0.22), 0x8a9ba8, 0.24, 0.71, 0.05, 0], // anvil top
      [new THREE.ConeGeometry(0.1, 0.28, 6), 0x8a9ba8, 0.62, 0.71, 0.05, 0, -Math.PI / 2], // anvil horn
    ]],
    ['water', 0x6ab0d8, 0x4a90c4, [
      [new THREE.CylinderGeometry(0.34, 0.34, 0.62, 8), 0x4a90c4, -0.1, 0.66, -0.05, 0], // tank
      [new THREE.CylinderGeometry(0.36, 0.36, 0.07, 8), 0x2f6da3, -0.1, 0.5, -0.05, 0], // tank band
      [new THREE.CylinderGeometry(0.36, 0.36, 0.07, 8), 0x2f6da3, -0.1, 0.82, -0.05, 0], // tank band
      [new THREE.ConeGeometry(0.42, 0.26, 8), 0x6a8eae, -0.1, 1.1, -0.05, 0], // tank lid
      [new THREE.BoxGeometry(0.08, 0.4, 0.08), 0x8a9ba8, 0.28, 0.55, 0.18, 0], // pipe
      [new THREE.BoxGeometry(0.2, 0.06, 0.06), 0x8a9ba8, 0.2, 0.74, 0.18, 0], // tap arm
      [new THREE.BoxGeometry(0.2, 0.18, 0.2), 0xb08954, 0.28, 0.44, 0.18, 0.2], // bucket
    ]],
    ['fire', 0xf28482, 0xd94f3d, [
      [new THREE.CylinderGeometry(0.36, 0.4, 0.08, 8), 0x5d3d20, 0, 0.39, 0, 0], // ember bed
      [new THREE.BoxGeometry(0.16, 0.14, 0.16), 0x9aa5b1, -0.38, 0.42, 0.2, 0.4], // stone
      [new THREE.BoxGeometry(0.16, 0.14, 0.16), 0x8a9ba8, 0.38, 0.42, 0.2, -0.3], // stone
      [new THREE.BoxGeometry(0.16, 0.14, 0.16), 0x9aa5b1, -0.38, 0.42, -0.22, -0.5], // stone
      [new THREE.BoxGeometry(0.16, 0.14, 0.16), 0x8a9ba8, 0.38, 0.42, -0.22, 0.3], // stone
      [new THREE.CylinderGeometry(0.07, 0.07, 0.55, 6), 0x7a4f2a, 0, 0.47, 0, 0.5, Math.PI / 2], // log
      [new THREE.CylinderGeometry(0.07, 0.07, 0.55, 6), 0x8a5a33, 0, 0.47, 0, -0.6, Math.PI / 2], // log
      [new THREE.ConeGeometry(0.3, 0.72, 6), 0xf2844d, 0, 0.82, 0, 0], // flame
      [new THREE.ConeGeometry(0.17, 0.48, 6), 0xf2c14e, 0.05, 0.74, 0.04, 0.4], // flame core
    ]],
    ['earth', 0xd9b380, 0xb08954, [
      [new THREE.ConeGeometry(0.46, 0.5, 6), 0xb08954, -0.14, 0.6, -0.1, 0], // mound
      [new THREE.BoxGeometry(0.5, 0.1, 0.34), 0xc9a17a, 0.2, 0.4, 0.26, 0.15], // terrace step
      [new THREE.BoxGeometry(0.38, 0.1, 0.28), 0xd9b380, 0.2, 0.5, 0.26, 0.15], // terrace step
      [new THREE.BoxGeometry(0.05, 0.55, 0.05), 0x7a4f2a, 0.34, 0.68, -0.24, 0, -0.45], // shovel handle
      [new THREE.BoxGeometry(0.16, 0.2, 0.04), 0x9aa5b1, 0.46, 0.44, -0.24, 0], // shovel blade
      [new THREE.BoxGeometry(0.05, 0.62, 0.05), 0xf7ead1, -0.38, 0.66, 0.3, 0], // survey pole
      [new THREE.BoxGeometry(0.24, 0.14, 0.03), 0xef476f, -0.27, 0.9, 0.3, 0], // survey flag
    ]],
  ];
  facilityDefs.forEach(([name, color, trim, props], i) => {
    const g = new THREE.Mesh(bakeParts([...facilityBase(color, trim), ...props], { y0: 0, y1: 1.2, base: 0.85 }), bakedPaperMat);
    const ang = (i / 5) * Math.PI * 2 + 0.4;
    const gx = island.center.x + Math.cos(ang) * 4.8, gz = island.center.z + Math.sin(ang) * 4.8;
    g.position.set(gx, heightAt(gx, gz), gz);
    g.rotation.y = Math.atan2(-Math.cos(ang), -Math.sin(ang)); // front faces centre
    g.visible = false;
    scene.add(g);
    facilityMeshes[name] = g;
  });
  // Shrine (single facility): paper torii + hall + shimenawa streamers,
  // with a pale ground ring marking the coverage radius (6). Visible
  // once built, like the five-element facility meshes.
  const shrineGroup = new THREE.Group();
  const vermilion = paper(0xd94f3d);
  // 高遠 finish: stone platform + steps raise the hall so the approach
  // reads as an upward axis (參道 → 鳥居 → 本殿), with a stone path and
  // a lantern pair marking the way in. Visual only, no logic change.
  const stone = paper(0xb8c0c8);
  const platform = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.36, 1.5), stone);
  platform.position.set(0, 0.18, -0.1);
  shrineGroup.add(platform);
  for (let i = 0; i < 3; i++) {
    const step = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.12, 0.28), stone);
    step.position.set(0, 0.06 + i * 0.12, 0.79 - i * 0.24);
    shrineGroup.add(step);
  }
  for (let i = 0; i < 4; i++) {
    const slab = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.05, 0.5), paper(0xd8d2c4));
    slab.position.set(0, 0.025, 1.35 + i * 0.62);
    shrineGroup.add(slab);
  }
  for (const side of [-1, 1]) {
    const lan = new THREE.Group();
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.62, 0.16), stone);
    post.position.y = 0.31;
    lan.add(post);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.27, 0.22, 4), paper(0x6b7a89));
    cap.rotation.y = Math.PI / 4;
    cap.position.y = 0.73;
    lan.add(cap);
    lan.position.set(side * 0.75, 0, 1.7);
    shrineGroup.add(lan);
  }
  const pillarGeo = new THREE.CylinderGeometry(0.09, 0.11, 1.5, 6);
  for (const side of [-1, 1]) {
    const pillar = new THREE.Mesh(pillarGeo, vermilion);
    pillar.position.set(side * 0.55, 0.75, 0.75);
    shrineGroup.add(pillar);
  }
  const lintelTop = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.12, 0.14), paper(0x8a2f26));
  lintelTop.position.set(0, 1.55, 0.75);
  shrineGroup.add(lintelTop);
  const lintel2 = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.1, 0.12), vermilion);
  lintel2.position.set(0, 1.3, 0.75);
  shrineGroup.add(lintel2);
  const hall = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.6, 0.8), paper(0xc9a17a));
  hall.position.set(0, 0.66, -0.1);
  shrineGroup.add(hall);
  const hallRoof = new THREE.Mesh(new THREE.ConeGeometry(0.85, 0.45, 4), paper(0x5d6d7e));
  hallRoof.rotation.y = Math.PI / 4;
  hallRoof.position.set(0, 1.18, -0.1);
  shrineGroup.add(hallRoof);
  for (let i = 0; i < 3; i++) {
    const shide = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.22, 0.02), paper(0xffffff));
    shide.position.set(-0.3 + i * 0.3, 1.16, 0.75);
    shide.rotation.z = (i - 1) * 0.2;
    shrineGroup.add(shide);
  }
  shrineGroup.position.set(island.shrine.x, heightAt(island.shrine.x, island.shrine.z), island.shrine.z);
  shrineGroup.visible = false;
  scene.add(shrineGroup);
  const shrineRing = new THREE.Mesh(new THREE.RingGeometry(5.7, 6, 40), applyPlanetBend(new THREE.MeshBasicMaterial({ color: 0xf2e3c6, transparent: true, opacity: 0.5 /* front face up after rotateX(-PI/2); redundant double-sided backface raster */ })));
  shrineRing.rotation.x = -Math.PI / 2;
  shrineRing.position.set(island.shrine.x, groundY(island.shrine.x, island.shrine.z, LIFT.ring), island.shrine.z);
  shrineRing.visible = false;
  scene.add(shrineRing);
  // Shrine assembly timeline (teaching #11, assembly-time engineering):
  // one 0..1 progress drives every part; each part has start/duration/
  // travel. Order IS the structure: foundation -> load-bearing -> walls
  // -> beams/floor -> roof -> decoration; decoration never precedes its
  // support. Scale cut to the shrine's own 21 parts sharing the paper
  // materials (no new assets). applyAssembly(p) is a pure function of p,
  // so rewinding is deterministic: same p, same pose, forwards or back.
  // Shadow sync: the fake-shadow disc scales with the landed fraction,
  // so parts still travelling cast nothing (no shadow before landing).
  // Planet bend lives in the paper() material shader; position offsets
  // are bend-compatible. Rollback: ?noassembly=1. Harness: ?assembly=0.5
  // pins progress. Built-on-load shrines start at p=1 (no replay); the
  // animation plays on the unbuilt->built transition, 2.4s.
  const assemblyParams = new URLSearchParams(location.search);
  const noAssembly = assemblyParams.get('noassembly') === '1';
  const assemblyPin = assemblyParams.has('assembly')
    ? Math.min(1, Math.max(0, parseFloat(assemblyParams.get('assembly')) || 0)) : null;
  const ASSEMBLY_MS = 2400;
  const assemblyParts = [];
  {
    const kids = shrineGroup.children;
    // children order: platform, step x3, slab x4, lantern x2, pillar x2,
    // lintelTop, lintel2, hall, hallRoof, shide x3
    const stageOf = new Map();
    const tag = (obj, stage) => stageOf.set(obj, stage);
    tag(kids[0], 0); // platform: foundation
    kids.slice(1, 8).forEach((o) => tag(o, 0)); // steps + approach slabs
    kids.slice(8, 10).forEach((lan) => { tag(lan.children[0], 1); tag(lan.children[1], 4); }); // post load, cap roof
    kids.slice(10, 12).forEach((o) => tag(o, 1)); // torii pillars: load-bearing
    tag(kids[12], 3); tag(kids[13], 3); // lintels: beams/floor layer
    tag(kids[14], 2); // hall walls
    tag(kids[15], 4); // hall roof
    kids.slice(16, 19).forEach((o) => tag(o, 5)); // shide: decoration last
    const perStage = {};
    for (const [obj, stage] of stageOf) {
      const idx = perStage[stage] = (perStage[stage] || 0) + 1;
      assemblyParts.push({
        obj, stage,
        start: stage * 0.13 + (idx - 1) * 0.02,
        duration: 0.28,
        travel: 1.1 + stage * 0.35, // drop-in height, later stages fall further
        homeY: obj.position.y,
      });
    }
  }
  let assemblyProgress = 1;
  let assemblyStartAt = null;
  let shrineWasBuilt = null; // null = first frame, no transition yet
  function applyAssembly(p) {
    assemblyProgress = Math.min(1, Math.max(0, p));
    let landed = 0;
    for (const part of assemblyParts) {
      const local = Math.min(1, Math.max(0, (assemblyProgress - part.start) / part.duration));
      const eased = 1 - Math.pow(1 - local, 3); // easeOutCubic, deterministic
      part.obj.visible = local > 0;
      part.obj.position.y = part.homeY + (1 - eased) * part.travel;
      landed += eased;
    }
    // Shadow only for what has landed: disc grows with landed fraction.
    shrineGroup.userData.shadowScale = assemblyParts.length ? landed / assemblyParts.length : 1;
    shrineRing.material.opacity = 0.5 * assemblyProgress;
  }
  if (window.__townplace) {
    window.__townplace.assembly = {
      get progress() { return assemblyProgress; },
      parts: assemblyParts.length,
      setProgress: (p) => applyAssembly(p),
    };
  }
  // Shrine island (draft §3.2/§6): prebuilt torii, hall, lanterns and
  // office, plus the resident miko. Only on the shrine island.
  let islandHall = null;
  let islandTorii = null;
  let mikoMesh = null;
  if (isIsland) {
    // Torii at the approach south end.
    const torii = new THREE.Group();
    for (const side of [-1, 1]) {
      const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 1.3, 6), vermilion);
      pillar.position.set(side * 0.6, 0.65, 0);
      torii.add(pillar);
    }
    const tTop = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.14, 0.16), paper(0x8a2f26));
    tTop.position.y = 1.35;
    torii.add(tTop);
    const t2 = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.11, 0.14), vermilion);
    t2.position.y = 1.08;
    torii.add(t2);
    torii.position.set(island.torii.x, heightAt(island.torii.x, island.torii.z), island.torii.z);
    scene.add(torii);
    islandTorii = torii;
    // Main hall at the shrine anchor (also the wood drop point).
    const hall = new THREE.Group();
    const hallBody = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.7, 0.9), paper(0xc9a17a));
    hallBody.position.y = 0.35;
    hall.add(hallBody);
    const hallRoof = new THREE.Mesh(new THREE.ConeGeometry(1.0, 0.5, 4), paper(0x5d6d7e));
    hallRoof.rotation.y = Math.PI / 4;
    hallRoof.position.y = 0.95;
    hall.add(hallRoof);
    for (let i = 0; i < 3; i++) {
      const shide = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.22, 0.02), paper(0xffffff));
      shide.position.set(-0.3 + i * 0.3, 0.85, 0.48);
      shide.rotation.z = (i - 1) * 0.2;
      hall.add(shide);
    }
    hall.position.set(island.shrine.x, heightAt(island.shrine.x, island.shrine.z), island.shrine.z);
    scene.add(hall);
    islandHall = hall;
    // Stone lanterns along the approach.
    for (const [lx, lz] of [[-1, 4], [1, 1], [-1, -0.5]]) {
      const lan = new THREE.Group();
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.7, 0.18), paper(0x9aa5b1));
      post.position.y = 0.35;
      lan.add(post);
      const cap = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.25, 4), paper(0x6b7a89));
      cap.rotation.y = Math.PI / 4;
      cap.position.y = 0.82;
      lan.add(cap);
      lan.position.set(lx, heightAt(lx, lz), lz);
      scene.add(lan);
    }
    // Office hut (miko's house) east side.
    const office = new THREE.Group();
    const oBody = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.6, 0.8), paper(0xf7ead1));
    oBody.position.y = 0.3;
    office.add(oBody);
    const oRoof = new THREE.Mesh(new THREE.ConeGeometry(0.8, 0.4, 4), paper(0x8a6d4b));
    oRoof.rotation.y = Math.PI / 4;
    oRoof.position.y = 0.8;
    office.add(oRoof);
    office.position.set(island.office.x, heightAt(island.office.x, island.office.z), island.office.z);
    scene.add(office);
    // Sacred grove: three oversized dark-green trees west side.
    for (let i = 0; i < 3; i++) {
      const gt = new THREE.Group();
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 1.0, 6), paper(0x8a5a33));
      trunk.position.y = 0.5;
      gt.add(trunk);
      const gcrown = new THREE.Mesh(new THREE.SphereGeometry(0.9, 7, 5), paper(0x4f7d4f));
      gcrown.scale.y = 0.8;
      gcrown.position.y = 1.6;
      seasonVegMats.push({ mat: gcrown.material, role: 'grove' });
      gt.add(gcrown);
      const tx = island.grove.x + (i % 2) * 1.4 - 0.7, tz = island.grove.z + Math.floor(i / 2) * 1.4 - 0.7;
      gt.position.set(tx, heightAt(tx, tz), tz);
      scene.add(gt);
    }
    // Miko: a villager model in vermilion, standing by the office.
    const mikoSave = defaultSave(0);
    mikoSave.selections.hair = 'hair-bun';
    mikoSave.colors.top = 2; // vermilion
    mikoSave.colors.hair = 7;
    mikoMesh = buildBaseModel(mikoSave);
    mikoMesh.position.set(island.office.x, heightAt(island.office.x, island.office.z + 1.2), island.office.z + 1.2);
    scene.add(mikoMesh);
  }
  // Farm detail pass: each plot is TWO baked meshes (was soil box +
  // 4 crop cones = 5). Static half: soil bed, three furrow ridges,
  // irrigation channel along the river side, plank edging and one
  // prop per plot (scarecrow / bucket+hoe / crate+sack). Crop half:
  // 3 rows x 4 tufts with grain heads, vertex tints near white so
  // the shared season 'crop' material colour still drives the hue;
  // 40-gfx scales this half by regrowth progress, so growth stage
  // reads at a glance instead of the whole plot shrinking.
  const farmPlots = island.bushes.filter((x) => x.farm);
  const farmMeshes = new Map();
  const cropMat = paper(0x7fb069);
  cropMat.vertexColors = true;
  seasonVegMats.push({ mat: cropMat, role: 'crop' });
  const farmProps = [
    [ // scarecrow
      [new THREE.CylinderGeometry(0.035, 0.045, 0.85, 6), 0x8a5a33, 0.62, 0.55, -0.55, 0],
      [new THREE.BoxGeometry(0.55, 0.05, 0.05), 0x8a5a33, 0.62, 0.78, -0.55, 0],
      [new THREE.BoxGeometry(0.34, 0.4, 0.14), 0x527a96, 0.62, 0.62, -0.55, 0], // shirt
      [new THREE.SphereGeometry(0.11, 7, 5), 0xf2d492, 0.62, 0.95, -0.55, 0], // head
      [new THREE.ConeGeometry(0.24, 0.16, 8), 0xe9c46a, 0.62, 1.08, -0.55, 0], // straw hat
    ],
    [ // bucket + hoe
      [new THREE.CylinderGeometry(0.13, 0.1, 0.22, 8), 0x6a8eae, -0.62, 0.2, 0.45, 0],
      [new THREE.CylinderGeometry(0.1, 0.1, 0.03, 8), 0x8fc1d4, -0.62, 0.31, 0.45, 0], // water
      [new THREE.CylinderGeometry(0.025, 0.025, 0.7, 5), 0x8a5a33, 0.66, 0.42, 0.5, 0, 0.5], // hoe handle
      [new THREE.BoxGeometry(0.16, 0.1, 0.03), 0x9aa5ad, 0.82, 0.14, 0.5, 0, 0.5], // hoe blade
    ],
    [ // crate + sack
      [new THREE.BoxGeometry(0.3, 0.24, 0.3), 0xb08954, -0.6, 0.2, -0.52, 0.2],
      [new THREE.SphereGeometry(0.16, 7, 5), 0xd9c39a, 0.62, 0.2, -0.5, 0], // sack
      [new THREE.CylinderGeometry(0.07, 0.1, 0.12, 6), 0xc9a86a, 0.62, 0.38, -0.5, 0], // sack neck
    ],
  ];
  const farmStaticGeo = (v) => bakeParts([
    [new THREE.BoxGeometry(1.7, 0.1, 1.7), 0x8a5f3a, 0, 0.05, 0, 0], // soil bed
    [new THREE.BoxGeometry(1.56, 0.05, 1.3), 0x9a6b43, 0, 0.11, -0.08, 0], // tilled top
    // furrow ridges (rows run along x, crops sit on top)
    [new THREE.BoxGeometry(1.5, 0.09, 0.24), 0xa97a4e, 0, 0.15, -0.5, 0],
    [new THREE.BoxGeometry(1.5, 0.09, 0.24), 0xa97a4e, 0, 0.15, -0.08, 0],
    [new THREE.BoxGeometry(1.5, 0.09, 0.24), 0xa97a4e, 0, 0.15, 0.34, 0],
    // irrigation channel on the river (+z) side
    [new THREE.BoxGeometry(1.56, 0.04, 0.2), 0x6db3d4, 0, 0.12, 0.68, 0], // water
    [new THREE.BoxGeometry(1.56, 0.07, 0.06), 0x7a5230, 0, 0.13, 0.55, 0], // bank
    // plank edging
    [new THREE.BoxGeometry(1.78, 0.14, 0.07), 0xb08954, 0, 0.07, -0.88, 0],
    [new THREE.BoxGeometry(1.78, 0.14, 0.07), 0xb08954, 0, 0.07, 0.88, 0],
    [new THREE.BoxGeometry(0.07, 0.14, 1.78), 0xb08954, -0.88, 0.07, 0, 0],
    [new THREE.BoxGeometry(0.07, 0.14, 1.78), 0xb08954, 0.88, 0.07, 0, 0],
    ...farmProps[v % farmProps.length],
  ]);
  const farmCropGeo = () => {
    const parts = [];
    for (let r = 0; r < 3; r++) for (let i = 0; i < 4; i++) {
      const x = -0.57 + i * 0.38, z = -0.5 + r * 0.42;
      const lean = ((r * 4 + i) % 3 - 1) * 0.08;
      parts.push([new THREE.ConeGeometry(0.13, 0.42, 5), 0xffffff, x, 0.38, z, i * 0.7, lean]);
      parts.push([new THREE.ConeGeometry(0.09, 0.3, 5), 0xdceccb, x + 0.09, 0.32, z + 0.05, i, -lean]);
      parts.push([new THREE.ConeGeometry(0.055, 0.16, 5), 0xfff0b8, x, 0.62, z, 0, lean]); // grain head
    }
    return bakeParts(parts, { y0: 0.15, y1: 0.7, base: 0.8 });
  };
  const cropGeoShared = farmCropGeo();
  farmPlots.forEach((b, idx) => {
    const g = new THREE.Group();
    g.add(new THREE.Mesh(farmStaticGeo(idx), bakedPaperMat));
    const crops = new THREE.Mesh(cropGeoShared, cropMat);
    g.add(crops);
    g.userData.crops = crops;
    g.position.set(b.x, heightAt(b.x, b.z), b.z);
    g.visible = false;
    scene.add(g);
    farmMeshes.set(b.id, g);
  });
  // River bridge (road Lv2): was one plain brown plank box in 40-gfx —
  // no rails, piers or abutments, ends hard on the grass. Baked parts
  // (planks, side beams, posts, rails, stone abutments/piers) into ONE
  // vertex-colour geometry, same density as houses/facilities, still
  // 1 draw call. Deck top matches the old plank (centre y, +0.06) so
  // villager crossing height is unchanged. Rollback: ?oldbridge=1.
  const bridgeParts = [];
  if (new URLSearchParams(location.search).get('oldbridge') === '1') {
    bridgeParts.push([new THREE.BoxGeometry(0.8, 0.12, 2.2), 0xb08954, 0, 0, 0, 0]);
  } else {
    for (let i = 0; i < 6; i++) // deck planks, alternating shades
      bridgeParts.push([new THREE.BoxGeometry(0.86, 0.07, 0.32),
        i % 2 ? 0xa67c4a : 0xb08954, 0, 0.025, -0.95 + i * 0.38, 0]);
    for (const sx of [-0.38, 0.38]) {
      bridgeParts.push([new THREE.BoxGeometry(0.09, 0.14, 2.3), 0x8a6238, sx, -0.06, 0, 0]); // side beam
      bridgeParts.push([new THREE.BoxGeometry(0.06, 0.06, 2.0), 0x8a6238, sx, 0.46, 0, 0]); // top rail
      bridgeParts.push([new THREE.BoxGeometry(0.05, 0.05, 2.0), 0x9a7040, sx, 0.28, 0, 0]); // mid rail
      for (const sz of [-0.95, 0.95])
        bridgeParts.push([new THREE.BoxGeometry(0.07, 0.42, 0.07), 0x7d5830, sx, 0.27, sz, 0]); // post
    }
    for (const sz of [-1.18, 1.18]) // stone abutments at both banks
      bridgeParts.push([new THREE.BoxGeometry(1.0, 0.22, 0.4), 0xc9bfa8, 0, -0.08, sz, 0]);
    for (const sz of [-0.55, 0.55]) // piers into the water
      bridgeParts.push([new THREE.BoxGeometry(0.7, 0.5, 0.18), 0xb3a78e, 0, -0.3, sz, 0]);
  }
  const bridgeMesh = new THREE.Mesh(bakeParts(bridgeParts), bakedPaperMat);
  bridgeMesh.position.set(0, groundY(0, 7.2, 0.1), 7.2);
  bridgeMesh.visible = false;
  scene.add(bridgeMesh);
  return {
    houseMeshes, marketMesh, wellMesh, shedMesh, facilityMeshes, bridgeMesh,
    shrineGroup, shrineRing, islandHall, islandTorii, mikoMesh,
    farmPlots, farmMeshes,
    assembly: {
      noAssembly, pin: assemblyPin, MS: ASSEMBLY_MS, apply: applyAssembly,
      get progress() { return assemblyProgress; },
      get startAt() { return assemblyStartAt; },
      set startAt(v) { assemblyStartAt = v; },
      get wasBuilt() { return shrineWasBuilt; },
      set wasBuilt(v) { shrineWasBuilt = v; },
    },
  };
}
