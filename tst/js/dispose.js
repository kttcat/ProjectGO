// Shared GPU-resource disposal for rebuilt scene subtrees
// (2026-12-18 dispose audit). Quality switches reload the map and
// every create* rebuilds its group; scene.remove alone leaked the
// old geometries/materials/textures each switch. This leaf module
// (no imports, so no cycles with engine/vehicles/room/world/props)
// is the one dispose path: engine's disposeModel is an alias.
//
// Dedupes geometries/materials/textures within the subtree (shared
// pole/head/sign materials dispose once). InstancedMesh instance
// buffers and SkinnedMesh skeletons are released too. Materials or
// textures that outlive the subtree (engine-owned, injected into a
// leaf system) must be passed via keepMaterials/keepTextures or
// marked material.userData.shared = true -- disposing a live shared
// material would force a re-upload, not a crash, but the registry
// that tints it would keep pointing at a disposed object.
export function disposeGroup(root, { keepMaterials = null, keepTextures = null } = {}) {
  if (!root) return;
  const seenGeo = new Set(), seenMat = new Set(), seenTex = new Set();
  const visit = (o) => {
    if (o.isInstancedMesh) o.dispose(); // instanceMatrix/Color buffers
    if (o.isSkinnedMesh && o.skeleton) o.skeleton.dispose();
    if (o.geometry && !seenGeo.has(o.geometry)) {
      seenGeo.add(o.geometry);
      o.geometry.dispose();
    }
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of mats) {
      if (!m || seenMat.has(m)) continue;
      seenMat.add(m);
      if ((keepMaterials && keepMaterials.has(m)) || m.userData?.shared) continue;
      for (const key of Object.keys(m)) {
        const v = m[key];
        if (v && v.isTexture && !seenTex.has(v)) {
          seenTex.add(v);
          if (!(keepTextures && keepTextures.has(v))) v.dispose();
        }
      }
      // ShaderMaterial uniforms can hold textures too.
      if (m.uniforms) for (const u of Object.values(m.uniforms)) {
        const v = u && u.value;
        if (v && v.isTexture && !seenTex.has(v)) {
          seenTex.add(v);
          if (!(keepTextures && keepTextures.has(v))) v.dispose();
        }
      }
      m.dispose();
    }
  };
  for (const r of Array.isArray(root) ? root : [root]) if (r) r.traverse(visit);
}
