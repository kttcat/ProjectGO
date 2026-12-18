// 42-proof: proof cameras (perf-budget spec, teaching item 13 trial),
// extracted from 40-gfx (split cut 1). Non-3D responsibility: fixed
// camera config + frame sampling + overlay line. Behaviour identical
// to the inline version; 40-gfx owns paused/controls wiring order.
export function setupProof({ camera, controls, renderer, island }) {
  // Proof cameras (perf-budget spec, teaching item 13 trial):
  // ?proof=overview|street|landmark|hud fixes position/target/FOV in
  // config (no hand-framing), pauses the sim, disables controls, and
  // after stabilising (30 frames AND 500ms, whichever is later)
  // reports calls/tris/geometries + frame median/p95 (up to 300
  // frames) in an overlay line and window.__townplace.proof.
  // Pair with ?seed=1 for a fixed world; screenshot file name is
  // proof-<cam>-<yyyymmdd>.png. No proof param = zero behaviour change.
  const PROOF_CAMS = {
    overview: { pos: [0, 35.1, 29.7], target: [0, 0, 0], fov: 50 }, // big-island default cam x1.35 (baseline reset 2026-12-18)
    street: { pos: [-7, 1.6, 9], target: [0, 1.2, 0], fov: 50 },
    landmark: { pos: null, target: null, fov: 50 }, // monument-relative, below
    hud: { pos: [0, 18, 26], target: [0, 0, 0], fov: 50 },
  };
  const proofName = new URLSearchParams(location.search).get('proof');
  const proofCam = proofName ? PROOF_CAMS[proofName] : null;
  const proof = proofCam ? { cam: proofName, ready: false, frames: 0, times: [], startAt: performance.now(), stats: null, line: '' } : null;
  let proofEl = null;
  if (proof) {
    if (proofName === 'landmark') {
      const sx = island.monument ? island.monument.x : 0, sz = island.monument ? island.monument.z : 0;
      proofCam.target = [sx, 1.0, sz];
      proofCam.pos = [sx + 1.9, 1.6, sz + 2.0]; // ~2.8m from target
    }
    camera.fov = proofCam.fov;
    camera.position.set(...proofCam.pos);
    camera.lookAt(...proofCam.target);
    camera.updateProjectionMatrix();
    controls.target.set(...proofCam.target);
    controls.enabled = false;
    proofEl = document.createElement('div');
    proofEl.id = 'proof-line';
    proofEl.style.cssText = 'position:fixed;left:8px;bottom:8px;z-index:99;background:rgba(0,0,0,.65);color:#fff;font:12px monospace;padding:4px 8px;border-radius:4px';
    proofEl.textContent = 'proof ' + proofName + ' stabilising...';
    document.body.appendChild(proofEl);
  }
  function proofFrame(now) {
    if (!proof || proof.ready) return;
    proof.frames++;
    if (proof.lastAt) proof.times.push(now - proof.lastAt);
    proof.lastAt = now;
    const elapsed = now - proof.startAt;
    if (proof.frames < 30 || elapsed < 500) return;
    if (proof.times.length < 300 && elapsed < 10000) return; // collect up to 300 frames, cap 10s
    const sorted = [...proof.times].sort((a, b) => a - b);
    const pick = (q) => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];
    const d = new Date();
    const ymd = d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0');
    proof.stats = {
      calls: renderer.info.render.calls,
      tris: renderer.info.render.triangles,
      geometries: renderer.info.memory.geometries,
      medianMs: +pick(0.5).toFixed(2),
      p95Ms: +pick(0.95).toFixed(2),
      frames: proof.times.length,
    };
    proof.line = 'proof-' + proofName + '-' + ymd + '.png calls=' + proof.stats.calls +
      ' tris=' + proof.stats.tris + ' geo=' + proof.stats.geometries +
      ' median=' + proof.stats.medianMs + 'ms p95=' + proof.stats.p95Ms + 'ms frames=' + proof.stats.frames;
    proof.ready = true;
    if (proofEl) proofEl.textContent = proof.line;
  }
  return { proof, proofFrame };
}
