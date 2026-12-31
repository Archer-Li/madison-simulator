// Run with CHROME=/path/to/chromium node tests/gpu-runtime.mjs [native|hybrid|deny|bus].
// Vite serves a local development build so the test can inspect the live scene.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {createServer} from 'vite';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';

const root=fileURLToPath(new URL('../',import.meta.url));
const modes=process.argv.slice(2);
if(!modes.length)modes.push('native','hybrid','deny');
const server=await createServer({root,server:{host:'127.0.0.1',port:0,hmr:false},logLevel:'error'});
let browser;
try{
  await server.listen();
  browser=await chromium.launch({executablePath:process.env.CHROME,args:[
    '--no-sandbox','--enable-gpu','--enable-features=Vulkan,WebGPUService',
    '--use-angle=swiftshader','--use-vulkan=swiftshader','--disable-vulkan-surface',
    '--enable-unsafe-swiftshader','--enable-unsafe-webgpu','--disable-dev-shm-usage','--ignore-gpu-blocklist'
  ]});
  for(const mode of modes){
    assert(['native','hybrid','deny','bus'].includes(mode));
    const backend=mode==='bus'||mode==='deny'?'native':mode;
    const page=await browser.newPage({viewport:{width:320,height:180},hasTouch:true,isMobile:true});
    page.setDefaultTimeout(230000);
    const errors=[];
    page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)});
    page.on('framenavigated',f=>console.log('Loading',f.url()));
    page.on('console',m=>{if(m.type()==='error')console.error(m.text().slice(0,800))});
    await page.addInitScript(mode=>{
      localStorage.setItem('mendota.v1',JSON.stringify({visited:['library'],sound:false}));
      const request=navigator.gpu.requestAdapter.bind(navigator.gpu);
      navigator.gpu.requestAdapter=async opts=>{
        const adapter=await request(opts),device=adapter.requestDevice.bind(adapter);
        adapter.requestDevice=async options=>{
          if(mode==='deny'){
            window.deviceRejected=true;
            throw Error('Simulated WebGPU device rejection')
          }
          return window.testDevice=await device(options)
        };
        return adapter
      }
    },mode);
    const url=new URL(server.resolvedUrls.local[0]);
    url.search=new URLSearchParams({start:'library',quality:'performance',stream:'sync',textures:'sync',rt:'off',renderer:backend});
    const play=async()=>{
      await page.locator('#play').click({force:true,timeout:30000});
      await page.waitForFunction(()=>window.tour?.game?.frame>1)
    };
    const check=async expected=>{
      const result=await page.evaluate(()=>{
        const g=tour.game;
        return {backend:g.canvas.dataset.backend,frames:g.frame,calls:g.renderer.info.render.calls,
          triangles:g.renderer.info.render.triangles,errors:g.native?.errors||[],
          gl:g.renderer.getContext?.().getError()??0,deviceRejected:!!window.deviceRejected}
      });
      console.log(mode,result);
      assert.equal(result.backend,expected);
      assert(result.calls>0&&result.triangles>1000);
      assert.equal(result.gl,0);
      assert.deepEqual(result.errors,[]);
      assert.deepEqual(errors,[]);
      if(mode==='deny')assert(result.deviceRejected)
    };
    await page.goto(url.href,{waitUntil:'domcontentloaded'});
    await play();
    await check(mode==='deny'?'webgl':backend);
    if(mode==='hybrid'){
      const frame=await page.evaluate(()=>{
        window.testDevice.destroy();
        return tour.game.frame
      });
      await page.waitForFunction(f=>tour.game.frame>f+1&&!tour.game.optics.gpu.active&&!document.querySelector('#gpu-world'),frame);
      await check('webgl')
    }
    if(mode==='native'){
      await page.evaluate(()=>{
        const g=tour.game;
        tour.settings.thirdPerson=true;
        g.outlook={...g.outlook,falling:'snow',weather:'snow'};g.force=true
      });
      await page.waitForFunction(()=>tour.game.thirdPerson.active&&tour.game.native.particleInstances);
      await check('native')
    }
    if(mode==='bus'){
      // Use a class day on the 80 loop, independent of the visit's clock.
      const boarded=await page.evaluate(async()=>{
        const {game:g,state,player}=tour,traffic=g.life.traffic;
        const {Buses}=await import('/src/bus-fleet.js');
        const clock={date:'2027-01-20',second:43200,jumped:true,
          tick(dt){if(dt){this.jumped=false;this.second+=dt}}};
        const group=new Buses(traffic,{clock});
        await group.open(clock.date);
        if(group.failed)throw Error('Could not load the class day');
        const line=group.net.lines.find(l=>l.key==='80 short loop');
        const stop=line.stops.find(o=>o.stop.name==='Linden at Babcock');
        traffic.buses=group;
        const q=line.at(stop.s+line.kind.front-1);
        g.relocate({x:q.x-q.dz*2.9,z:q.z+q.dx*2.9,yaw:90,pitch:0});
        const tick=()=>{
          const dt=1/30;
          g.time+=dt;player.tick(dt);g.bus.advance(g.time,dt);
          if(group.time!==g.time)group.step(g.time,dt,new Map(),{x:state.x,y:player.eye,z:state.z})
        };
        for(let k=0;k<1800&&!g.bus.find();k++)tick();
        if(!g.bus.board())return false;
        for(let k=0;k<360&&!g.bus.seated;k++)tick();
        g.force=true;
        return g.bus.seated&&g.bus.bus?.line.key
      });
      assert.equal(boarded,'80 short loop');
      console.log('Seated on',boarded);
      await page.waitForFunction(()=>tour.game.frame>2&&tour.game.bus.bus?.skin?.mesh.visible);
      await check('native');
      if(process.env.OUT)await page.screenshot({path:join(process.env.OUT,'native-bus.png')})
    }
    if(backend==='native'&&mode!=='deny'){
      await page.evaluate(()=>window.testDevice.destroy());
      await page.waitForURL(u=>u.searchParams.get('renderer')==='webgl',{waitUntil:'domcontentloaded'});
      await play();
      await check('webgl')
    }
    await page.close()
  }
}finally{
  await browser?.close();await server.close()
}
