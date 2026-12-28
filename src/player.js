import * as T from 'three';
import {bridgeBlocked,bridgeDeck,bridgeFloor} from './park-bridge.js';
import {clamp,dist,mix,RAD,TAU,wrap} from './geo.js';

export const motionKeys=new Set(['KeyW','KeyS','KeyA','KeyD','KeyQ','KeyE','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','ShiftLeft','ShiftRight','Space','PageUp','PageDown']);
export class Player {
  constructor(world,state,audio,notice){
    this.world=world;this.state=state;this.audio=audio;this.notice=notice;
    this.keys=new Set();this.speed=0;this.turn=0;this.tilt=0;this.bob=0;this.distance=0;this.gait=0;
    this.forward=this.side=0;this.pad=[0,0];this.stickBoost=false;
    this.goal=null;this.warnings={};this.vy=0;
  }
  stop(){
    this.keys.clear();this.pad=[0,0];this.goal=null;this.stickBoost=false;
    this.forward=this.side=this.speed=this.turn=this.tilt=this.bob=0;
  }
  relocate(place){
    this.stop();
    const s=this.state,w=this.world;
    let {x,z,yaw,pitch}=place;
    if(w.collide(x,z,.34)||bridgeBlocked(x,z,.34,place.foot)){
      // Find a clear approach if a tree or a piece of furniture is on the pin.
      find: for(let r=.38;r<11;r+=.36)for(let a=0;a<TAU;a+=.4){
        let X=x+r*Math.cos(a),Z=z+r*Math.sin(a);
        if(!w.collide(X,Z,.46)&&!bridgeBlocked(X,Z,.46,place.foot)){x=X;z=Z;break find}
      }
    }
    Object.assign(s,{x,z,yaw,pitch,speed:0});
    s.foot=bridgeFloor(x,z,w.floor(x,z),place.foot);
    this.eye=s.foot+(s.mode==='recumbent'?1.02:s.mode==='bike'?1.62:1.71);this.lastNotice=0
  }
  turnView(dx,dy){
    const s=this.state;
    s.yaw=(s.yaw+dx+3600)%360;s.pitch=clamp(s.pitch+dy,-76,78);
    this.goal=null;
  }
  moveToPoint(camera,x,y){
    const ndc=new T.Vector3(x/innerWidth*2-1,1-y/innerHeight*2,.5);
    const d=ndc.unproject(camera).sub(camera.position).normalize(),p=camera.position;
    if(d.y>.1)return;
    for(let r=.45;r<95;r+=.26){
      const u=p.x+d.x*r,v=p.z+d.z*r;
      const deck=bridgeDeck(u,v);
      const floor=deck!==null&&p.y>deck?deck:this.world.floor(u,v);
      if(p.y+d.y*r<=floor+.075){
        if(this.world.collide(u,v,.2)||bridgeBlocked(u,v,.2,floor))return;
        this.goal=[u,v];return this.goal
      }
    }
  }
  tick(dt){
    const s=this.state,w=this.world,bike=s.mode==='bike',recumbent=s.mode==='recumbent',wheeled=bike||recumbent,keys=this.keys;
    const held=(...str)=>str.some(v=>keys.has(v))?1:0;
    let front=held('KeyW','ArrowUp')-held('KeyS','ArrowDown')+this.pad[1];
    let side=held('KeyD')-held('KeyA')+this.pad[0];
    let turn=held('ArrowRight','KeyE')-held('ArrowLeft','KeyQ');
    if(wheeled){turn+=side;side=0}
    if(front||side||turn)this.goal=null;
    if(this.goal){
      const [u,v]=this.goal,D=dist(s.x,s.z,u,v);
      const angle=wrap(Math.atan2(u-s.x,s.z-v)-s.yaw*RAD);
      if(D<.42+this.speed*.09)this.goal=null;
      else{
        turn=clamp(angle*3.4,-1,1);front=clamp(D*.56,.23,1)*Math.max(0,Math.cos(angle))
      }
    }
    if(wheeled&&keys.has('Space'))front=0;
    const boost=held('ShiftLeft','ShiftRight')||this.stickBoost;
    let top=recumbent?(boost?26.8224:17.8816):bike?(boost?9.74:6.52):(boost?4.54:2.23);
    const mag=Math.max(1,Math.hypot(front,side));
    front=front/mag;side=side/mag;
    if(front<0)front*=recumbent?.18:bike?.39:.72;
    let moved=0,blocked=null;
    const steps=Math.max(1,Math.ceil(dt/.018),Math.ceil(Math.max(Math.hypot(this.forward,this.side),top)*dt/.15)),delta=dt/steps;
    for(let n=0;n<steps;n++){
      const speed=recumbent?(keys.has('Space')?16:front?2.4:2.8):bike?(keys.has('Space')?15:front?3.18:3.63):12.4;
      const k=1-Math.exp(-speed*delta);
      this.forward=mix(this.forward,front*top,k);
      this.side=mix(this.side,side*top,k);
      this.turn=mix(this.turn,clamp(turn,-1,1),1-Math.exp(-15*delta));
      const yawRate=recumbent?mix(95,42,clamp((Math.abs(this.forward)-6)/20)):bike?99:110;
      if(Math.abs(this.turn)>.0001)s.yaw=(s.yaw+delta*this.turn*yawRate+360)%360;
      s.pitch=clamp(s.pitch+delta*70*(held('PageUp')-held('PageDown')),-76,78);
      const sin=Math.sin(s.yaw*RAD),cos=Math.cos(s.yaw*RAD);
      const dx=(sin*this.forward+cos*this.side)*delta,dz=(-cos*this.forward+sin*this.side)*delta;
      const r=recumbent?.33:bike?.302:.219;
      if(Math.abs(dx)+Math.abs(dz)>.00006){
        const x=s.x,z=s.z;
        const test=(u,v)=>{
          const reason=w.collide(u,v,r)||(bridgeBlocked(u,v,r,s.foot)&&'bridge');
          if(reason){blocked=reason;return false}
          s.x=u;s.z=v;return true
        };
        if(!test(x+dx,z+dz)){
          // Preserve tangential movement along oblique walls. Never snap
          // through a collision or bridge a gap in the walkable shore.
          let slid=false;
          for(const a of [.54,-.54,.98,-.98]){
            const c=Math.cos(a),t=Math.sin(a);
            if(test(x+(dx*c-dz*t)*c,z+(dx*t+dz*c)*c)){slid=true;break}
          }
          if(!slid){this.forward*=.68;this.side*=.68;this.goal=null}
        }
        moved+=dist(x,z,s.x,s.z)
      }
      // Track exact deck height independently of the camera's damped eye.
      s.foot=bridgeFloor(s.x,s.z,w.floor(s.x,s.z),s.foot);
      const target=s.foot+(recumbent?1.02:bike?1.62:1.71);
      this.eye=mix(this.eye,target,1-Math.exp(-12*delta));
    }
    if(blocked&&moved<.08*dt&&performance.now()>this.lastNotice){
      const words={lake:'Water’s edge · try a pier',boundary:'You’ve reached the edge of the campus tour',building:'Exterior tour · follow the path around',table:'Steer around the tables'};
      if(words[blocked]){this.notice(words[blocked]);this.lastNotice=performance.now()+5700}
    }
    this.distance+=moved;this.gait+=moved;
    this.speed=dt?moved/dt:0;s.speed=this.speed;
    this.bob=mix(this.bob,clamp(this.speed*.49),1-Math.exp(-delta*steps*7));
    const stride=boost?1.38:.902;
    if(!wheeled&&this.gait>stride&&this.speed>.25){
      this.gait%=stride;this.audio.step(boost)
    }
    this.tilt=mix(this.tilt,recumbent?-this.turn*clamp(this.speed/12)*.095:bike?-this.turn*clamp(this.speed/6)*.065:0,1-Math.exp(-dt*8));
    return moved
  }
  camera(cam,noMotion,zoom=1){
    const s=this.state,phase=this.distance*Math.PI/.89,bike=s.mode==='bike',recumbent=s.mode==='recumbent',wheeled=bike||recumbent;
    const b=noMotion?0:this.bob;
    const sway=wheeled?0:Math.sin(phase)*.021*b;
    const bob=recumbent?.005*Math.cos(phase*.76)*b:bike?.008*Math.cos(phase*.76)*b:.029*Math.sin(phase*2)*b;
    cam.position.set(s.x+Math.cos(s.yaw*RAD)*sway,this.eye+bob,s.z+Math.sin(s.yaw*RAD)*sway);
    cam.rotation.set(s.pitch*RAD,-s.yaw*RAD,noMotion?0:this.tilt,'YXZ');
    const speedFov=noMotion?0:recumbent?clamp(this.speed-4,0,22)*.45:clamp(this.speed-4,0,6)*.9;
    const fov=(cam.aspect<.9?77:cam.aspect>2.1?59:64)+(recumbent?5:bike?3:0)+speedFov;
    cam.fov=2*Math.atan(Math.tan(fov*RAD/2)/zoom)/RAD;
    // A longer focal length magnifies depth quantization along the
    // skyline. Preserve the close range of the normal walking view.
    cam.near=.065+Math.max(0,Math.min(7,zoom-1))*.024;
    cam.updateProjectionMatrix();cam.updateMatrixWorld(true)
  }
}
export function enableLook(canvas,player,{active,photo,moveTo,activity}){
  let touch=null;
  canvas.addEventListener('pointerdown',e=>{
    if(!active()||e.button!==0||document.pointerLockElement||touch)return;
    canvas.focus({preventScroll:true});canvas.setPointerCapture(e.pointerId);
    touch={id:e.pointerId,x:e.clientX,y:e.clientY,d:0,start:e.timeStamp};
    canvas.classList.add('aiming');activity()
  });
  canvas.addEventListener('pointermove',e=>{
    if(!active()||document.pointerLockElement||touch?.id!==e.pointerId)return;
    let dx=e.clientX-touch.x,dy=e.clientY-touch.y;touch.x=e.clientX;touch.y=e.clientY;
    touch.d+=Math.hypot(dx,dy);
    if(touch.d>3){
      const scale=(e.pointerType==='mouse'?.169:.213)/photo();
      player.turnView(dx*scale,-dy*scale);activity()
    }
  });
  function release(e){
    if(e.pointerId!==touch?.id)return;
    if(e.type==='pointerup'&&touch.d<5&&e.timeStamp-touch.start<380&&active())moveTo(e.clientX,e.clientY);
    touch=null;canvas.classList.remove('aiming')
  }
  for(const key of ['pointercancel','pointerup','lostpointercapture'])canvas.addEventListener(key,release);
  canvas.addEventListener('dblclick',async e=>{
    if(!active()||e.pointerType==='touch'||!canvas.requestPointerLock)return;
    player.goal=null;
    try{await canvas.requestPointerLock()}catch{/* drag remains available in embedded browsers */}
  });
  document.addEventListener('mousemove',e=>{
    if(document.pointerLockElement===canvas&&active()){
      player.turnView(e.movementX*.109/photo(),-e.movementY*.109/photo());activity()
    }
  });
  window.addEventListener('blur',()=>{touch=null;canvas.classList.remove('aiming')});
}
export function enablePad(el,player,activity){
  let id=null;
  const handle=el.firstElementChild;
  function update(e){
    if(e.pointerId!==id)return;
    let b=el.getBoundingClientRect(),r=b.width*.37,x=(e.clientX-b.x-b.width*.5)/r,y=(e.clientY-b.y-b.height*.5)/r;
    let d=Math.hypot(x,y);
    if(d<.12)x=y=0;
    x/=Math.max(1,d);y/=Math.max(1,d);
    handle.style.transform='translate('+x*r+'px,'+y*r+'px)';
    player.pad=[x,-y];player.stickBoost=d>1.38;activity()
  }
  el.addEventListener('pointerdown',e=>{el.setPointerCapture(e.pointerId);id=e.pointerId;update(e)});
  el.addEventListener('pointermove',update);
  for(const type of ['pointercancel','pointerup','lostpointercapture'])el.addEventListener(type,e=>{
    if(id!==e.pointerId)return;
    player.pad=[0,0];player.stickBoost=false;id=null;handle.style.transform=''
  })
}
