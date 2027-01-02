// One canvas, one renderer and one clock for whatever is playing. A leg is an
// object with tick(dt), draw() and resize(w, h); it can be swapped for the
// next one without the page, the context or the textures being made again.
import * as THREE from 'three/webgpu';
import { TIER, damp } from './config.js';

export async function makeStage(el, { webgl = false } = {}) {
  const renderer = new THREE.WebGPURenderer({ antialias: TIER.msaa, forceWebGL: webgl, powerPreference: 'high-performance' });
  await renderer.init();
  renderer.domElement.setAttribute('aria-hidden', 'true'); el.append(renderer.domElement);
  const kept = new Map(), timer = new THREE.Timer(), off = new AbortController();
  let slow = 0;
  const S = {
    el, renderer, backend: renderer.backend.isWebGPUBackend ? 'WebGPU' : 'WebGL2', dpr: Math.min(devicePixelRatio || 1, TIER.dpr), ms: 16, draws: 0, tris: 0, frames: 0, leg: null,
    // Textures every leg draws with: made once, kept until the page goes.
    keep(name, make) { if (!kept.has(name)) kept.set(name, make()); return kept.get(name); },
    resize() { const w = innerWidth, h = innerHeight; renderer.setPixelRatio(S.dpr); renderer.setSize(w, h); S.leg?.resize(w, h); },
    draw() { if (!S.leg) return; S.leg.draw(); S.draws = renderer.info.render.drawCalls; S.tris = renderer.info.render.triangles; S.frames++; },
    // Put a leg on; what was there before goes, with everything it made.
    put(leg) { S.leg?.dispose(); S.leg = leg; slow = 0; if (leg) S.resize(); },
    run(tick) {
      timer.connect(document); addEventListener('resize', S.resize, { signal: off.signal });
      renderer.setAnimationLoop(() => {
        timer.update(); const dt = Math.min(timer.getDelta(), 0.1);
        S.ms = damp(S.ms, dt * 1000, 0.5, dt); slow = S.ms > 23 ? slow + dt : 0;            // trade sharpness for smoothness
        if (slow > 1.5 && S.dpr > 0.6) { S.dpr = Math.max(0.6, S.dpr * 0.84); slow = 0; S.resize(); }
        tick(dt); S.draw();
      });
    },
    dispose() { off.abort(); renderer.setAnimationLoop(null); S.put(null); for (const t of kept.values()) t.dispose?.(); kept.clear(); timer.disconnect?.(); timer.dispose?.(); renderer.dispose(); renderer.domElement.remove(); },
  };
  return S;
}

// Everything a scene holds on the graphics card, given back.
export function clear(scene, more = []) {
  const seen = new Set(), drop = (o) => { if (o?.dispose && !seen.has(o)) { seen.add(o); o.dispose(); } };
  scene.traverse((o) => { drop(o.geometry); for (const m of [o.material].flat()) drop(m); if (o.isLight) { drop(o.shadow); } if (o.isInstancedMesh) drop(o); });
  more.forEach(drop); scene.clear();
}
