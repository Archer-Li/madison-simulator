import {createCoverage} from './native-coverage.js';
import {createContact} from './native-near-light.js';
import {createWaterfront} from './native-waterfront.js';
import {gardenMirror} from './native-pond.js';
import {createLakePass} from './native-water.js';
import {detailsWGSL,createDetails} from './native-details.js';
import {illumination} from './native-illumination.js';
import {cameraBytes,frameWGSL,sceneWGSL,backdrop} from './native-shader.js';
import {vertexBuffers} from './native-mesh.js';
import {createSurface,surfaceWGSL} from './native-surface.js';
import {createSky,skyWGSL,createPost} from './native-sky.js';
import {createOutlook} from './native-outlook.js';
import {createSpray} from './native-spray.js';
import {createWeather} from './webgpu-weather.js';
import {clusterWGSL,maxEmitters} from './webgpu-clusters.js';

const alpha={color:{srcFactor:'src-alpha',dstFactor:'one-minus-src-alpha'},
  alpha:{srcFactor:'zero',dstFactor:'one'}};
export async function pipelines(d,game,format){
  const F=GPUShaderStage.FRAGMENT,V=GPUShaderStage.VERTEX;
  const layout=d.createBindGroupLayout({entries:[cameraBytes,192].map((minBindingSize,binding)=>({
    binding,visibility:F|V,buffer:{hasDynamicOffset:true,minBindingSize}
  })).concat({binding:2,visibility:F|V,buffer:{type:"read-only-storage"}})});
  const lighting=d.createBindGroupLayout({entries:[
    {binding:0,visibility:F,texture:{sampleType:'depth'}},
    {binding:1,visibility:F,sampler:{type:'comparison'}},
    ...[2,3].map(binding=>({binding,visibility:F,buffer:{type:'read-only-storage'}})),
    {binding:4,visibility:F,texture:{sampleType:'depth'}},
    {binding:5,visibility:F,texture:{}},{binding:6,visibility:F,texture:{}},
    {binding:7,visibility:F,sampler:{}},{binding:8,visibility:F,buffer:{}},
    {binding:9,visibility:F,texture:{}},{binding:10,visibility:F,texture:{}}
  ]});
  const fields=illumination(d,game);
  const sky=createSky(d,game),surface=await createSurface(d,game,gardenMirror(d));
  const make=(...bindGroupLayouts)=>d.createPipelineLayout({bindGroupLayouts:[layout,...bindGroupLayouts]});
  const module=d.createShaderModule({label:'Campus',code:'diagnostic(off, derivative_uniformity);\n'+
    frameWGSL+sceneWGSL+surfaceWGSL+detailsWGSL});
  const skyModule=d.createShaderModule({label:'Atmosphere',code:frameWGSL+skyWGSL+backdrop});
  for(const mod of [module,skyModule]){
    const info=await mod.getCompilationInfo();
    const errors=info.messages.filter(m=>m.type==='error');
    if(errors.length)throw Error(errors.map(m=>m.lineNum+' '+m.message).join('\n'))
  }
  function pipeline(label,bind,vertex,fragment,compare='less-equal',write=true,blend,constants,count=1){
    const depthOnly=!fragment||fragment==='cut';
    const cover=count===4&&[2,3,4,5,20,21].includes(constants?.surfaceKind);
    return d.createRenderPipelineAsync({label,layout:bind,
      multisample:{count,alphaToCoverageEnabled:cover},
      vertex:{module,entryPoint:vertex,constants:constants?.surfaceKind===8||constants?.surfaceKind===14?undefined:constants,buffers:vertex==='triangle'?[]:
        vertex==='cutLean'?[{arrayStride:20,attributes:[vertexBuffers[0].attributes[0],
          {shaderLocation:1,offset:12,format:'float16x4'}]},vertexBuffers[1]]:
        label==='Position casters'?[{arrayStride:12,attributes:[vertexBuffers[0].attributes[0]]},vertexBuffers[1]]:vertexBuffers},
      depthStencil:{format:'depth24plus',depthWriteEnabled:write,depthCompare:compare},
      fragment:vertex==='snackDepth'?undefined:{module,entryPoint:fragment||'solidCaster',constants:cover?{...constants,coverEdges:true}:constants,targets:depthOnly?[{format:'r8unorm'}]:[{format:'rgba16float',blend}]}})
  }
  const main=make(surface.layout,lighting);
  async function eye(count){
    const specialized={},glass={};
    const hot=[0,1,2,3,4,5,12,25,28];
    // The generic fragment handles every building, vehicle and character.
    // Avoid that register footprint on the multisampled main target. Keep
    // dynamic vertex skinning for actors, and separate transparent blends.
    if(count===4)hot.push(7,8,9,10,11,13,14,15,18,19,20,21,24,26,27,29);
    const variants=hot.map(async surfaceKind=>{
      specialized[surfaceKind]=await pipeline('Surface '+surfaceKind,main,'vertex','fragment','less-equal',true,undefined,{surfaceKind},count)
    });
    if(count===4)for(const surfaceKind of [0,8,9,10,11,12,13,15,16,17,18,24,25,30,60,61]){
      variants.push(pipeline('Transparent '+surfaceKind,main,'vertex','fragment','less-equal',false,alpha,{surfaceKind},count)
        .then(program=>{glass[surfaceKind]=program}))
    }
    variants.push(createOutlook(d,main,alpha,count).then(views=>Object.assign(specialized,views)));
    const [opaque,transparent,skyPass,spray,details,waterfront]=await Promise.all([
      pipeline('Campus',main,'vertex','fragment','less-equal',true,undefined,undefined,count),
      pipeline('Glass',main,'vertex','fragment','less-equal',false,alpha,undefined,count),
      d.createRenderPipelineAsync({label:'Sky',layout:make(sky.layout),multisample:{count},
        vertex:{module:skyModule,entryPoint:'triangle'},
        depthStencil:{format:'depth24plus',depthWriteEnabled:false,depthCompare:'less-equal'},
        fragment:{module:skyModule,entryPoint:'atmosphere',targets:[{format:'rgba16float'}]}}),
      createSpray(d,count),createDetails(d,game,surface,layout,lighting,module,count),
      createWaterfront(d,main,alpha,count),...variants
    ]);
    return {opaque,transparent,skyPass,spray,details,waterfront,specialized,glass}
  }
  const [base,snackDepth,clear,shadow,lean,leaves,cutLean,post,weather,lake,contact,classify]=await Promise.all([
    eye(1),pipeline('Meal shadow',make(),'snackDepth'),
    pipeline('Clear cascade',make(),'triangle',null,'always'),
    pipeline('Casters',make(),'shadow'),pipeline('Position casters',make(),'shadow'),
    pipeline('Cutout casters',make(surface.layout),'cutFull','cut'),
    pipeline('Compact cutout casters',make(surface.layout),'cutLean','cut'),
    createPost(d,format),createWeather(d,'rgba16float'),createLakePass(d,layout,lighting,sky),createContact(d),
    d.createComputePipelineAsync({layout:'auto',compute:{
      module:d.createShaderModule({code:clusterWGSL}),entryPoint:'classify'}})
  ]);
  let high,pending;
  async function prepareHigh(){
    return pending??=Promise.all([eye(4),createCoverage(d),lake.prepareHigh()]).then(([passes,coverage])=>{
      high={...passes,coverage};
      return high
    })
  }
  if(game.q===2&&!game.software&&!game.compact)await prepareHigh();
  const sampler=d.createSampler({compare:'less-equal',magFilter:'linear',minFilter:'linear'});
  const buffer=(size,usage=GPUBufferUsage.STORAGE)=>d.createBuffer({size,usage:usage|GPUBufferUsage.COPY_DST});
  const lights=buffer(maxEmitters*48),bins=buffer(16*12*12*6*4),view=buffer(96,GPUBufferUsage.UNIFORM);
  const masks=d.createBindGroup({layout:classify.getBindGroupLayout(0),
    entries:[view,lights,bins].map((buffer,binding)=>({binding,resource:{buffer}}))});
  const data=new Float32Array(24),size=new Uint32Array(data.buffer,80);
  function cluster(encoder,camera,w,h,emitters,timer){
    if(!emitters.count)return;
    const p=camera.projectionMatrix.elements;
    data.set(camera.matrixWorld.elements);data.set([p[0],p[5],p[8],p[9]],16);size.set([w,h,emitters.count]);
    d.queue.writeBuffer(view,0,data);d.queue.writeBuffer(lights,0,emitters.values,0,emitters.count*12);
    const pass=encoder.beginComputePass({label:'Cluster lists',timestampWrites:timer?.pass('cluster')});
    pass.setPipeline(classify);pass.setBindGroup(0,masks);pass.dispatchWorkgroups(16*12*12*6/64);pass.end()
  }
  function receivers(atlas,casters,localDepth){
    const inputs=localDepth?[localDepth,...fields.inputs.slice(1)]:fields.inputs;
    return d.createBindGroup({layout:lighting,
      entries:[atlas,sampler,{buffer:lights},{buffer:bins},...inputs,casters].map((resource,binding)=>({binding,resource}))})
  }
  const rayReceiver=()=>pipeline('Ray receivers',main,'rayReceiverVertex','rayReceiver');
  return {layout,fields,snackDepth,contact,lake,rayReceiver,clear,shadow,lean,leaves,cutLean,sky,surface,post,weather,cluster,receivers,
    ...base,get high(){return high},prepareHigh,
    destroy(){
      for(const r of [contact,lake,base.details,base.spray,fields,lights,bins,view,sky,surface,post,weather,
        high?.coverage,high?.details,high?.spray])r?.destroy()
    }}
}
