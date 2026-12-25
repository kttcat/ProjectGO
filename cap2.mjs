import { chromium } from '/tmp/node_modules/playwright-core/index.mjs';
const [,, tag, extra=''] = process.argv;
const exe = process.env.HOME+'/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome';
const b = await chromium.launch({ executablePath: exe, args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport:{width:390,height:844}, deviceScaleFactor:1, isMobile:true, hasTouch:true });
p.on('pageerror', e=>console.log('PAGEERR', e.message));
await p.goto('http://localhost:8765/tst/?debug=1'+extra, { waitUntil:'load' });
await p.waitForFunction(()=>window.__pgBooted && window.__pg && window.__pg.loadedGlb, null, {timeout:240000});
await p.waitForTimeout(8000);
const views = [['spawn',null,Math.PI,0.35,14],['salisbury',[220,426],Math.PI/2,0.30,12],['ferry',[256,502],Math.PI,0.30,12]];
const out = {};
for (const night of [false,true]) for (const [name,raw,yaw,pitch,dist] of views) {
  const r = await p.evaluate(async ({night,raw,yaw,pitch,dist})=>{
    const E = await import('./js/engine.js'); const P = await import('./js/player.js'); const S = await import('./js/state.js');
    if (raw) { const c=S.modelCenter; const x=raw[0]-c.x, z=raw[1]-c.z; window.__test.teleport(x,z,E.groundHeight(x,z,50)); }
    else { const c=S.modelCenter; const x=E.SPAWN_RAW.x-c.x, z=E.SPAWN_RAW.z-c.z; window.__test.teleport(x,z,E.groundHeight(x,z,50)); }
    P.setCamYaw(yaw); P.setCamPitch(pitch); P.setCamDist(dist);
    E.setNightMode(night);
    await new Promise(r=>setTimeout(r,6000));
    E.renderer.render(E.scene,E.camera); window.__img=E.renderer.domElement.toDataURL('image/png'); const ri = E.renderer.info.render; return { calls: ri.calls, tris: ri.triangles, pos: window.__test.pos().map(v=>+v.toFixed(1)) };
  }, {night,raw,yaw,pitch,dist});
  const file = `/tmp/cap/${tag}-${name}-${night?'night':'day'}.png`;
  await p.evaluate(()=>{ const h=document.getElementById('stats'); });
  await p.screenshot({ path: file }); const d=await p.evaluate(()=>window.__img); (await import('fs')).writeFileSync(file.replace('.png','-raw.png'), Buffer.from(d.split(',')[1],'base64'));
  out[`${name}-${night?'night':'day'}`] = r;
}
console.log(JSON.stringify(out));
await b.close();
