// Bakes tst/water-mask.json (2 m grid aligned to roads.json): a cell is
// water if the top-down render of the loaded scene shows the teal sea
// texture or terrainHeight < 5 m. Needs a local server on :8123 at the
// repo root and playwright (npm i playwright). Not run in CI; output is
// checked in. Usage: node tools/water-mask/bake.mjs <BUILD_VERSION>

import { chromium } from 'playwright';import fs from 'fs';
const b=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const p=await b.newPage({viewport:{width:400,height:400}});
await p.goto('http://localhost:8123/tst/?debug=1');
await p.waitForFunction(()=>window.__pgBooted&&window.__pg.collisionState().road,null,{timeout:240000});
await p.waitForTimeout(6000);
const r=JSON.parse(fs.readFileSync('tst/roads.json'));
// grid aligned with roads.json: cell 2, origin, nx, nz
const res=await p.evaluate(async(g)=>{const T=await import('three');const E=await import('./js/engine.js?v='+g.V);const {renderer,scene}=window.__pg;
 const fog=scene.fog;scene.fog=null;const T_=200, N=100; // 200m tile, 2m px
 renderer.setPixelRatio(1);renderer.setSize(N,N,false);
 const nx=g.nx,nz=g.nz;const bits=new Uint8Array(Math.ceil(nx*nz/8));const gl=renderer.getContext();
 const px=new Uint8Array(N*N*4);let water=0;
 for(let tz=0;tz<nz;tz+=N)for(let tx=0;tx<nx;tx+=N){
  const x0=g.originX+tx*2,z0=g.originZ+tz*2;
  const c=new T.OrthographicCamera(0,T_,0,-T_,1,3000);c.position.set(x0,600,z0);c.up.set(0,0,-1);c.lookAt(x0,0,z0);
  // ortho with up -z: screen right=+x, screen up=-z. we want top row = z0.
  c.left=0;c.right=T_;c.top=0;c.bottom=-T_;c.updateProjectionMatrix();
  renderer.render(scene,c);gl.readPixels(0,0,N,N,gl.RGBA,gl.UNSIGNED_BYTE,px);
  for(let j=0;j<N;j++)for(let i=0;i<N;i++){const ix=tx+i,iz=tz+j;if(ix>=nx||iz>=nz)continue;
   // readPixels row 0 = bottom of screen. screen top(row N-1)= camera top=0 offset... 
   const row=N-1-j; const k=(row*N+i)*4;const R=px[k],G=px[k+1],B=px[k+2];
   const wx=g.originX+(ix+0.5)*2,wz=g.originZ+(iz+0.5)*2;if((G-R>22&&B-R>15&&R<170)||E.terrainHeight(wx,wz)<5){const id=iz*nx+ix;bits[id>>3]|=1<<(id&7);water++;}}
 }
 scene.fog=fog;let s='';for(const v of bits)s+=String.fromCharCode(v);return {b64:btoa(s),water};
},{V:process.argv[2],originX:r.originX,originZ:r.originZ,nx:r.nx,nz:r.nz});
console.log('water cells',res.water);
fs.writeFileSync('tst/water-mask.json',JSON.stringify({version:1,source:'tools/water-mask/bake.mjs: top-down render of terrain-only.glb, teal sea texture OR terrainHeight<5m, aligned to roads.json grid',modelCenter:r.modelCenter,cell:2,originX:r.originX,originZ:r.originZ,nx:r.nx,nz:r.nz,waterCells:res.water,water:res.b64}));
await b.close();
