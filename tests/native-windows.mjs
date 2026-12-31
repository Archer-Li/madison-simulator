// CHROME=/path/to/chromium node tests/native-windows.mjs
// Draw through the production glass shader, including decoding, mipmaps,
// bind group replacement, distance fades and the V22 fallback. No world boot.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {chromium} from 'playwright';
import {cameraBytes,frameWGSL,sceneWGSL} from '../src/native-shader.js';
import {surfaceWGSL} from '../src/native-surface.js';
import {detailsWGSL} from '../src/native-details.js';
import {counters,displays,plates,frontages} from '../src/shop-windows.js';

const sites=[...counters.map((s,i)=>[s,i+1]),...displays.map((s,i)=>[s,-1-i]),
  [[0,'library',-104.405,39.47,9.47],0]].map(([[,name,x,z,y],tag])=>({
    name,x,y,z,tag,side:name==='cookies'?2:name==='tavern'?1:0,bay:plates[name]??0
  }));
for(const [i,[x,z,y]] of frontages.entries())sites.push({name:'frontages',x,y,z,tag:0,style:i?10+i:1});
const code='diagnostic(off, derivative_uniformity);\n'+frameWGSL+sceneWGSL+surfaceWGSL+detailsWGSL+`
@fragment fn paneTest(@builtin(position) p:vec4f)->@location(0) vec4f{
  var i:Vary;
  i.world=obj.base.xyz+vec3f((p.x-32.)*.07,(p.y+1.)*.095,0.);
  i.uv=vec2f(.5-64.*obj.params.x,.5);
  i.local=vec3f(.37,0.,2.3);
  i.tile=obj.base.w;
  let view=normalize(frame.eyeTime.xyz-i.world);
  return vec4f(glassColor(i,vec3f(0.,0.,1.),view),1.);
}`;
const browser=await chromium.launch({executablePath:process.env.CHROME,args:[
  '--no-sandbox','--enable-gpu','--enable-features=Vulkan,WebGPUService','--use-angle=swiftshader',
  '--use-vulkan=swiftshader','--disable-vulkan-surface','--enable-unsafe-swiftshader',
  '--enable-unsafe-webgpu','--disable-dev-shm-usage','--ignore-gpu-blocklist'
]});
try{
  const page=await browser.newPage();
  await page.route('http://localhost/**',route=>{
    const name=new URL(route.request().url()).pathname;
    if(name==='/')return route.fulfill({contentType:'text/html',body:'<title>Windows</title>'});
    const path=name==='/textures.js'?'../src/native-surface-textures.js':'../public/art/windows'+name;
    return route.fulfill({contentType:name.endsWith('.js')?'text/javascript':'image/webp',
      body:readFileSync(new URL(path,import.meta.url))})
  });
  await page.goto('http://localhost/');
  const {results,error}=await page.evaluate(async({cameraBytes,code,sites})=>{
    const {createSurface}=await import('/textures.js');
    const d=await(await navigator.gpu.requestAdapter()).requestDevice();
    d.pushErrorScope('validation');
    const palette={value:{image:{width:1,height:1,depth:76,data:new Uint8Array(304).fill(127)}}};
    const surface=await createSurface(d,{light:{u:{palette}}});
    const a=d.createBindGroupLayout({entries:[0,1].map(binding=>({
      binding,visibility:GPUShaderStage.FRAGMENT,buffer:{type:'uniform'}
    }))});
    const module=d.createShaderModule({code});
    const pipeline=await d.createRenderPipelineAsync({
      layout:d.createPipelineLayout({bindGroupLayouts:[a,surface.layout]}),
      vertex:{module,entryPoint:'triangle'},
      fragment:{module,entryPoint:'paneTest',targets:[{format:'rgba8unorm'}]}
    });
    const entries=[cameraBytes,192].map((size,binding)=>({binding,resource:{
      buffer:d.createBuffer({size,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST})
    }}));
    const matrices=d.createBindGroup({layout:a,entries});
    const color=d.createTexture({size:[64,32],format:'rgba8unorm',
      usage:GPUTextureUsage.RENDER_ATTACHMENT|GPUTextureUsage.COPY_SRC});
    const output=d.createBuffer({size:8192,usage:GPUBufferUsage.COPY_DST|GPUBufferUsage.MAP_READ});
    const letterMask={value:{image:{width:1,height:1,data:new Uint8Array([0,0,0,255])}}};
    const images=new Map(),blank={value:{image:null}},results=[];
    for(const {name,x,y,z,tag,style=0,side=0,bay=0} of sites){
      if(!images.has(name)){
        const image=new Image();
        image.src='/'+name+'.webp';await image.decode();
        images.set(name,{value:{image,flipY:true}})
      }
      const map=images.get(name);
      async function draw(ready,eye=0,night=0,distance=7){
        const frame=new Float32Array(cameraBytes/4);
        frame.set([x+eye,y+1.5,z+distance],32);frame[43]=night;
        d.queue.writeBuffer(entries[0].resource.buffer,0,frame);
        d.queue.writeBuffer(entries[1].resource.buffer,64,new Float32Array([
          x,y,z,-1+tag/16,style,0,0,0,0,ready?side:0,ready?bay:0,0
        ]));
        const uniforms={letterMask,sideMap:side&&ready?map:blank,bayMap:bay&&ready?map:blank,
          bayPlate:{value:bay},frontagesReady:{value:Number(ready&&!!style)},frontagesMap:map};
        const group=surface.forMaterial({uniforms});
        if(group!==surface.forMaterial({uniforms}))throw Error('unstable facade binding');
        const cmd=d.createCommandEncoder();
        const pass=cmd.beginRenderPass({colorAttachments:[{view:color.createView(),loadOp:'clear',storeOp:'store'}]});
        pass.setPipeline(pipeline);pass.setBindGroup(0,matrices);pass.setBindGroup(1,group);pass.draw(3);pass.end();
        cmd.copyTextureToBuffer({texture:color},{buffer:output,bytesPerRow:256},[64,32]);
        d.queue.submit([cmd.finish()]);await output.mapAsync(GPUMapMode.READ);
        const bytes=new Uint8Array(output.getMappedRange()).slice();
        output.unmap();return bytes
      }
      const delta=(a,b)=>Math.round(a.reduce((v,x,i)=>v+Math.abs(x-b[i]),0)/(a.length*.75));
      const day=await draw(true);
      const plate=delta(day,await draw(false)),angle=delta(day,await draw(true,2.3));
      const night=delta(day,await draw(true,0,1));
      const far=style?0:delta(await draw(true,0,0,56),await draw(false,0,0,56));
      results.push({name,tag,style,plate,angle,night,far})
    }
    const error=(await d.popErrorScope())?.message;
    surface.destroy();d.destroy();return {results,error}
  },{code,cameraBytes,sites});
  console.table(results);
  assert(!error,error);
  for(const sample of results){
    assert(sample.plate>3&&sample.angle>2&&sample.night>2,JSON.stringify(sample));
    assert.equal(sample.far,0)
  }
}finally{await browser.close()}
