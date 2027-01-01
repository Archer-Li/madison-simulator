// CHROME=/path/to/chromium node tests/native-waterfront.mjs
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright';
import {createServer} from 'vite';
import {fairWeather} from './screen.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const server=await createServer({root,logLevel:'error',server:{host:'127.0.0.1',port:0,hmr:false}});
let browser;
try{
  await server.listen();
  browser=await chromium.launch({executablePath:process.env.CHROME,args:[
    '--no-sandbox','--enable-gpu','--enable-features=Vulkan,WebGPUService',
    '--use-angle=swiftshader','--use-vulkan=swiftshader','--disable-vulkan-surface',
    '--enable-unsafe-swiftshader','--enable-unsafe-webgpu','--disable-dev-shm-usage','--ignore-gpu-blocklist'
  ]});
  const page=await browser.newPage({viewport:{width:448,height:252},deviceScaleFactor:1});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error'||m.type()==='warning')console.log(m.text());if(m.type()==='error')errors.push(m.text())});
  await page.addInitScript(()=>{
    window.glRequests=[];
    for(const kind of [HTMLCanvasElement,OffscreenCanvas]){
      const get=kind.prototype.getContext;
      kind.prototype.getContext=function(type,...args){
        if(/webgl/.test(type)){window.glRequests.push(type);return null}
        return get.call(this,type,...args)
      }
    }
  });
  await fairWeather(page);
  await page.goto(server.resolvedUrls.local[0]+'?start=terrace&mode=sail&renderer=webgpu&quality=performance&light=morning&weather=clear&season=fall&rt=off',{timeout:120000});
  await page.waitForFunction(()=>window.tour?.game,null,{timeout:120000});
  const result=await page.evaluate(async()=>{
    const {game:g,player,state}=tour;
    const r=g.native;
    if(!r||g.renderer!==r||g.canvas.dataset.backend!=='native')throw Error('WebGPU required');
    const {SailingBoat}=await import('/src/sailing-boat.js');
    const {updateSailing}=await import('/src/sailing-scene.js');
    const {classify}=await import('/src/native-surface.js');
    const submitted=new Set(),draw=r.draw;
    r.draw=function(pass,list,scene,cam,view,shadow,...extra){
      if(!shadow)for(const {m,g,o} of list){
        const info=classify(m,g,o);
        if(info.waterfront)submitted.add(info.kind)
      }
      return draw.call(this,pass,list,scene,cam,view,shadow,...extra)
    };
    g.relocate({x:30,z:-65,yaw:172,pitch:-7});
    player.camera(g.camera,false);
    g.lake.update(g.time,g.camera);updateSailing(g,false);
    const friend=new SailingBoat(g.scene,g.light,{visitor:'m06',remote:true});
    const sail=player.sail;
    if(!sail.chase)sail.camera();
    sail.go();g.time=sail.time=13.41;
    for(let i=0;i<42;i++){player.tick(.08);g.time+=.08}
    state.pitch=-10;
    sail.look=151-state.yaw-sail.chaseSide*32;
    friend.sync({x:state.x+3.1,z:state.z-3.8,yaw:state.yaw-10,speed:state.speed-.31},
      sail.pose(),g.time+.35,{distance:11});
    g.render(0,{force:true});
    const shot=g.canvas.toDataURL();
    await r.device.queue.onSubmittedWorkDone();
    r.draw=draw;
    friend.dispose();
    return {submitted:[...submitted],shot,nativeErrors:r.errors,gl:window.glRequests}
  });
  const {shot,...stats}=result;
  assert(shot.length>10000,'Empty WebGPU canvas');
  console.log(stats);
  if(process.env.OUT){
    const {writeFileSync}=await import('node:fs');
    writeFileSync(process.env.OUT+'/waterfront.png',Buffer.from(shot.split(',')[1],'base64'))
  }
  for(const k of [44,45,46,47])assert(result.submitted.includes(k),'Missing water material '+k);
  assert.deepEqual(result.gl,[]);assert.deepEqual(result.nativeErrors,[]);
  assert.deepEqual(errors,[])
}finally{
  await browser?.close();
  await server.close()
}
