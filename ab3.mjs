import { chromium } from '/tmp/node_modules/playwright-core/index.mjs';
const exe = process.env.HOME+'/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome';
const b = await chromium.launch({ executablePath: exe, args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport:{width:390,height:844}, isMobile:true, hasTouch:true });
await p.goto('http://localhost:8765/tst/?debug=1', { waitUntil:'load' });
await p.waitForFunction(()=>window.__pgBooted && window.__pg && window.__pg.loadedGlb, null, {timeout:240000});
await p.waitForTimeout(8000);
const V = JSON.parse(process.argv[2]);
for (const [name, ov] of Object.entries(V)) {
  await p.evaluate(async (ov)=>{
    const E = await import('./js/engine.js'); const P = await import('./js/player.js'); const S = await import('./js/state.js');
    const c=S.modelCenter; const x=E.SPAWN_RAW.x-c.x, z=E.SPAWN_RAW.z-c.z; window.__test.teleport(x,z,E.groundHeight(x,z,50));
    P.setCamYaw(Math.PI); P.setCamPitch(0.35); P.setCamDist(14);
    E.setNightMode(false);
    const sc=E.scene; let hemi,sun,terr=[];
    sc.traverse(o=>{ if(o.isHemisphereLight)hemi=o; if(o.isDirectionalLight&&o.castShadow!==undefined&&!sun)sun=o; });
    if('envI' in ov) sc.environmentIntensity=ov.envI;
    if('hemi' in ov) hemi.intensity=ov.hemi;
    if('sun' in ov) sun.intensity=ov.sun;
    if('terr' in ov){ sc.traverse(o=>{ if(o.isMesh){const ms=Array.isArray(o.material)?o.material:[o.material]; for(const m of ms) if(m&&m.color&&Math.abs(m.color.r-1.3)<0.01) m.color.setScalar(ov.terr);} }); }
    if('exp' in ov) E.renderer.toneMappingExposure=ov.exp;
    if('fog' in ov) { sc.fog.color.set(ov.fog); sc.background.set(ov.fog); }
    window.__ab = { envI: sc.environmentIntensity, hemi: hemi.intensity, sun: sun.intensity, exp: E.renderer.toneMappingExposure };
    await new Promise(r=>setTimeout(r,4000));
    E.renderer.render(sc,E.camera); window.__img=E.renderer.domElement.toDataURL('image/png');
  }, ov);
  console.log(name, JSON.stringify(await p.evaluate(()=>window.__ab)));
  const d=await p.evaluate(()=>window.__img); (await import('fs')).writeFileSync(`raw-${name}.png`, Buffer.from(d.split(',')[1],'base64'));
}
await b.close();
