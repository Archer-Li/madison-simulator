import {Matrix4} from 'three';
import {cameraBytes} from './native-shader.js';
import {rayReceiverMaterial} from './native-surface.js';
import {traceWGSL,filterWGSL,compositeWGSL} from './native-ray-light.js';

async function compile({device:d,p}){
  const compute=(module,entryPoint)=>d.createComputePipelineAsync({
    label:entryPoint,layout:'auto',compute:{module,entryPoint}
  });
  const trace=d.createShaderModule({label:'Local BVH',code:traceWGSL});
  const filter=d.createShaderModule({label:'Diffuse reconstruction',code:filterWGSL});
  const module=d.createShaderModule({label:'Local light composite',code:compositeWGSL});
  const blend=(entryPoint,srcFactor,dstFactor)=>d.createRenderPipelineAsync({
    label:entryPoint,layout:'auto',vertex:{module,entryPoint:'triangle'},
    fragment:{module,entryPoint,targets:[{format:'rgba16float',blend:{
      color:{srcFactor,dstFactor},alpha:{srcFactor:'zero',dstFactor:'one'}
    }}]}
  });
  const [receiver,reflect,bounce,smooth,indirect,specular]=await Promise.all([
    p.rayReceiver(),compute(trace,'reflections'),compute(trace,'bounce'),compute(filter,'filterLight'),
    blend('indirect','zero','src'),blend('specular','one','one-minus-src-alpha'),p.lake.prepareReceiver()
  ]);
  const pcf=d.createSampler({compare:'less-equal',magFilter:'linear',minFilter:'linear'});
  return {receiver,reflect,bounce,smooth,indirect,specular,pcf}
}

function bind(d,pipeline,index,resources){
  const entries=[];
  resources.forEach((resource,binding)=>{if(resource)entries.push({binding,resource})});
  return d.createBindGroup({layout:pipeline.getBindGroupLayout(index),entries})
}

function dimensions({width,height},quota,limit){
  const scale=Math.min(limit,Math.sqrt(quota/(width*height)));
  return [Math.max(1,Math.round(width*scale)),Math.max(1,Math.round(height*scale))]
}

// The world and kayak are submitted to the same encoder. The second
// receiver pass can reuse the first one's scratch space after compositing.
export class NativeRays{
  constructor(renderer){
    this.renderer=renderer;
    this.previous=new Matrix4();
    this.options=new Float32Array(28);
    this.frames=0;
    this.reset()
  }
  reset(){this.age=0}
  prepare(){
    return this.pending??=compile(this.renderer).then(p=>{
      this.p=p;
      this.renderer.game.force=true
    }).catch(error=>this.renderer.game.rays.fail(error.message))
  }
  release(){
    for(const key of ['atlas','params','reflection','normals','surfaceDepth','diffuse','raw','history']){
      this[key]?.destroy();this[key]=null
    }
    this.generation=0;
    this.reset()
  }
  begin(){
    const {device:d,game:g}=this.renderer;
    const world=g.rays;
    this.active=false;
    if(!world.enabled||g.interior){
      if(this.atlas)this.release();
      return
    }
    if(!this.p){this.prepare();return}
    if(!world.active){this.reset();return}
    const u=g.light.u;
    const {data,width}=u.rayAtlas.value.image;
    if(this.generation!==world.generation){
      this.reset();
      if(this.atlas?.size!==data.byteLength){
        this.atlas?.destroy();
        this.atlas=d.createBuffer({label:'Campus BVH',size:data.byteLength,
          usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST})
      }
      // Offset units in the tree are vec4s. writeBuffer takes destination
      // bytes but source elements. Upload the static prefix just once.
      d.queue.writeBuffer(this.atlas,0,data,0,4*world.start);
      this.generation=world.generation
    }
    if(u.rayMoving.value.y>0){
      const rows=world.people.stats.rows;
      d.queue.writeBuffer(this.atlas,16*world.start,data,4*world.start,4*rows*width)
    }
    this.params??=d.createBuffer({label:'Local ray options',size:this.options.byteLength,
      usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});
    this.active=true
  }
  resize(){
    const {device:d,game:g,color,optics}=this.renderer;
    const args=[g.q,g.compact,g.software,optics.photo||optics.capturing];
    const reflection=dimensions(color,optics.rayBudget.reflection(...args),1);
    const diffuse=dimensions(color,optics.rayBudget.diffuse(...args),.5);
    const target=(key,size,surface=false)=>{
      const before=this[key];
      if(before?.width===size[0]&&before.height===size[1])return;
      before?.destroy();
      const usage=GPUTextureUsage.TEXTURE_BINDING|(surface?GPUTextureUsage.RENDER_ATTACHMENT:
        GPUTextureUsage.STORAGE_BINDING|GPUTextureUsage.COPY_SRC);
      this[key]=d.createTexture({label:'Local '+key,size,usage,
        format:key==='surfaceDepth'?'depth24plus':'rgba16float'});
      if(!surface&&key!=='reflection')this.reset()
    };
    target('reflection',reflection);
    target('normals',reflection,true);
    target('surfaceDepth',reflection,true);
    for(const name of ['raw','history','diffuse'])target(name,diffuse)
  }
  upload(camera){
    const {game:g,device:d,optics}=this.renderer;
    const data=this.options,u=g.light.u;
    u.rayHeader.value.toArray(data);
    u.rayMoving.value.toArray(data,4);
    g.kayak.mat.uniforms.direction.value.toArray(data,6);
    this.previous.toArray(data,8);
    const samples=optics.photo||optics.capturing?(g.software?2:4):g.q===2&&!g.software&&!g.compact?2:1;
    data.set([this.age*.7548776662%1,this.age*.569840291%1,Math.min(.911,this.age/(1+this.age)),samples],24);
    d.queue.writeBuffer(this.params,0,data);
    this.previous.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)
  }
  render(view,scene,cam,opaque,alpha,boat){
    const r=this.renderer,{device:d,encoder,game:g,timer}=r;
    const {receiver,reflect,bounce,smooth,indirect,specular,pcf}=this.p;
    if(!boat){this.resize();this.upload(cam)}
    const normals=this.normals.createView(),depth=this.surfaceDepth.createView();
    const pass=encoder.beginRenderPass({label:'Ray receivers',timestampWrites:timer?.pass('receivers'),
      colorAttachments:[{view:normals,loadOp:'clear',storeOp:'store',clearValue:[0,0,0,0]}],
      depthStencilAttachment:{view:depth,depthLoadOp:'clear',depthStoreOp:'store',depthClearValue:1}});
    const near=({m,o,g:geo})=>{
      if(!rayReceiverMaterial(m))return false;
      const sphere=o.boundingSphere||geo.boundingSphere;
      return boat||!sphere||r.center.copy(sphere.center).applyMatrix4(o.matrixWorld).distanceTo(cam.position)
        <=48+sphere.radius*o.matrixWorld.getMaxScaleOnAxis()
    };
    r.draw(pass,opaque.filter(near),scene,cam,view,false,receiver);
    r.draw(pass,alpha.filter(near),scene,cam,view,false,receiver);
    if(!boat)r.p.lake.drawReceiver(pass,r,g,view);
    pass.end();

    const frame={buffer:r.cameras,offset:view,size:cameraBytes};
    const {palette,repeat}=r.p.surface;
    const run=(pipeline,out,groups,label)=>{
      const c=encoder.beginComputePass({label,timestampWrites:timer?.pass(label)});
      c.setPipeline(pipeline);
      groups.forEach((items,i)=>c.setBindGroup(i,bind(d,pipeline,i,items)));
      c.dispatchWorkgroups(Math.ceil(out.width/8),Math.ceil(out.height/8));c.end()
    };
    const z=boat?r.cockpitDepth():r.z;
    const trace=(pipeline,out,extra,label)=>run(pipeline,out,[[frame],
      [{buffer:this.params},{buffer:this.atlas},palette,repeat,z,out.createView(),...extra],Object.assign([r.maps,pcf],{10:r.casterView})],label);
    trace(reflect,this.reflection,[normals,depth],'rayReflection');
    if(!boat){
      trace(bounce,this.raw,[null,null,this.history.createView()],'rayLight');
      run(smooth,this.diffuse,[[this.raw.createView(),this.diffuse.createView()]],'rayFilter');
      [this.raw,this.history]=[this.history,this.raw];
      this.age++;this.frames++
    }
    const merge=encoder.beginRenderPass({label:'Local lighting',timestampWrites:timer?.pass('rayComposite'),
      colorAttachments:[{view:r.hdr,loadOp:'load',storeOp:'store'}]});
    const apply=(pipeline,field)=>{
      merge.setPipeline(pipeline);
      merge.setBindGroup(0,bind(d,pipeline,0,[frame,z,field.createView(),normals]));
      merge.draw(3)
    };
    if(!boat)apply(indirect,this.diffuse);
    apply(specular,this.reflection);
    merge.end()
  }
}
