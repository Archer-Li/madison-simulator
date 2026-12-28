import * as T from 'three';
import {clothSwatch,textiles} from './cockpit-fabric.js';
import {Batch,vec,plus,unit,cross,shade,rgb} from './mesh.js';
import {PI,TAU,mix,clamp,wrap} from './geo.js';
import {material,common,relief} from './light.js';

// First-person touring kayak cockpit: UW-crimson bow & foredeck, cockpit
// coaming, front hatch, bungee rigging, and a double-bladed touring paddle
// held by the rider with alternating figure-8 stroke animation.
const chrome=1,paint=3,anodized=4,rubber=6,satin=7,sleeve=10,bladeMat=15,gloveMat=16;

const silver=0xdadcda,black=0x232427,dark=0x34363a,red=0xb21b29,cream=0xf2ede4;
const amber=0xf2a624,amberSpine=0xc97e12,jacketColor=0x2c3c4f,gloveColor=0x363940;

function rod(m,a,b,r,tint,id=chrome,n=10){
  m.tube(a,b,r,r,tint,n,id,1,true)
}
function connect(m,first,n,i,j){
  if(i&&j){
    const k=first+i*(n+1)+j;
    m.idx.push(k-n-2,k-n-1,k,k-n-2,k,k-1)
  }
}
function sweep(m,path,r,tint,id,steps,n){
  const curve=new T.CatmullRomCurve3(path.map(p=>new T.Vector3(...p)));
  const first=m.tile.length,color=rgb(tint);
  let top=[0,1,0];
  for(let i=0;i<=steps;i++){
    const t=i/steps,p=curve.getPoint(t).toArray(),axis=curve.getTangent(t).toArray();
    const side=unit(cross(axis,top));
    top=unit(cross(side,axis));
    const radius=typeof r==='function'?r(t):r;
    for(let j=0;j<=n;j++){
      const a=TAU*j/n;
      const normal=plus(side.map(v=>v*Math.sin(a)),top,Math.cos(a));
      m.v(plus(p,normal,radius),normal,color,j/n,t,id);
      connect(m,first,n,i,j)
    }
  }
}

// Sleek touring kayak foredeck extending forward from the cockpit to the bow.
function buildHull(){
  const m=new Batch(),steps=28,across=20;
  const first=m.tile.length,positions=[],colors=[],uvs=[],tiles=[];

  // Deck profile from cockpit (t=0, z=+0.10) to bow tip (t=1, z=-2.28).
  for(let i=0;i<=steps;i++){
    const t=i/steps;
    const z=mix(.10,-2.28,t);
    // Beam narrows gracefully from 0.34m at cockpit to a sharp touring prow.
    const beam=t<.22?mix(.33,.34,t/.22):.34*Math.pow(1-(t-.22)/.78,.82);
    // Upturned bow rocker & crowned foredeck ridge.
    const edgeY=-.52+.05*t+.11*Math.pow(t,2.6);
    const crown=t<.18?mix(.11,.135,t/.18):.135*(1-.78*Math.pow((t-.18)/.82,1.1));

    for(let j=0;j<=across;j++){
      const u=j/across;       // 0 = left chine, 0.5 = center ridge, 1 = right chine
      const s=(u-.5)*2;       // -1 .. +1
      const x=s*beam;
      // Arched deck crown with a subtle central keel crease.
      const arch=Math.cos(s*PI*.5);
      const ridge=.018*(1-Math.abs(s))*(1-t*.7);
      let y=edgeY+crown*Math.pow(Math.max(0,arch),.82)+ridge;
      // Carve cockpit opening near the rider (t < 0.22, |s| < 0.72).
      const inCockpit=t<.22&&Math.abs(s)<.72;
      if(inCockpit)y-=.065*(1-t/.22)*(1-(Math.abs(s)/.72)**2);

      const isTrim=Math.abs(s)>.88;
      const isDeckStripe=t>.18&&Math.abs(s)<.065;
      const tint=isTrim||isDeckStripe?cream:inCockpit?dark:red;
      const id=inCockpit?anodized:paint;
      const tone=.94+.06*arch;
      positions.push([x,y,z]);
      colors.push(shade(tint,tone));
      uvs.push([u,t]);
      tiles.push(id)
    }
  }
  const cols=across+1;
  for(let i=0;i<=steps;i++)for(let j=0;j<cols;j++){
    const k=i*cols+j;
    const pL=positions[i*cols+Math.max(0,j-1)],pR=positions[i*cols+Math.min(across,j+1)];
    const pB=positions[Math.max(0,i-1)*cols+j],pF=positions[Math.min(steps,i+1)*cols+j];
    const side=vec(pL,pR),axis=vec(pB,pF);
    const normal=unit(cross(side,axis));
    m.v(positions[k],normal,colors[k],uvs[k][0],uvs[k][1],tiles[k]);
    if(i&&j){
      const p=first+i*cols+j;
      m.idx.push(p-cols-1,p-cols,p,p-cols-1,p,p-1)
    }
  }

  // Molded black cockpit coaming rim curving across the lower foreground.
  const coaming=[];
  for(let i=0;i<=18;i++){
    const a=mix(-PI*.62,PI*.62,i/18);
    const x=Math.sin(a)*.255;
    const z=-.14-Math.cos(a)*.30;
    const y=-.40+.028*Math.cos(a);
    coaming.push([x,y,z])
  }
  sweep(m,coaming,.017,black,rubber,20,8);

  // Round waterproof front hatch cover on the foredeck.
  m.cyl(0,-.392,-1.18,.132,.016,black,22,.128,rubber,true);
  m.cyl(0,-.384,-1.18,.112,.006,dark,20,.108,anodized,true);
  // Hatch buckle strap.
  m.box(0,-.378,-1.18,.265,.006,.022,0x2e3035,anodized);

  // Crisscrossing elastic bungee deck rigging + padeyes.
  const rigging=[
    [[-.21,-.425,-.62],[.21,-.425,-.62]],
    [[-.21,-.425,-.62],[.17,-.415,-.92]],
    [[.21,-.425,-.62],[-.17,-.415,-.92]],
    [[-.17,-.415,-.92],[.17,-.415,-.92]],
    [[-.13,-.395,-1.44],[.13,-.395,-1.44]],
    [[-.13,-.395,-1.44],[.08,-.375,-1.76]],
    [[.13,-.395,-1.44],[-.08,-.375,-1.76]]
  ];
  for(const [a,b] of rigging){
    const mid=plus(plus(a,b,1),[0,0,0],0);
    mid[0]*=.5;mid[1]=mid[1]*.5+.034;mid[2]*=.5;
    sweep(m,[a,mid,b],.0038,black,rubber,8,6);
    m.box(a[0],a[1],a[2],.018,.010,.022,dark,anodized);
    m.box(b[0],b[1],b[2],.018,.010,.022,dark,anodized)
  }

  // Bow toggle grab handle at the nose.
  rod(m,[-.048,-.332,-2.06],[.048,-.332,-2.06],.0085,black,rubber,8);
  rod(m,[0,-.348,-2.12],[0,-.334,-2.06],.004,cream,anodized,6);

  return m.geometry()
}

// Sculpted asymmetric kayak paddle blade extending from x = 0 to x = +0.44
// (mirrored for the left side). Spooned face with a central dihedral spine.
function addBlade(m,s){
  const startX=s*.50,len=.42,steps=16,segs=16;
  const first=m.tile.length,positions=[],colors=[],uvs=[],tiles=[];
  for(let i=0;i<=steps;i++){
    const t=i/steps;
    const x=startX+s*t*len;
    // Asymmetric touring blade outline: narrow neck flaring into wide spooned tip.
    const halfH=t<.14?mix(.016,.042,t/.14):t<.76?mix(.042,.088,Math.sin(((t-.14)/.62)*PI*.5)):mix(.088,.012,((t-.76)/.24)**1.55);
    // Slight upward asymmetry on the top edge (classic touring blade shape).
    const asym=.014*Math.sin(t*PI);
    // Spoon curvature along blade length (scoops water backward toward +Z).
    const spoon=.024*Math.sin(t*PI);
    const thick=mix(.011,.0045,t);
    for(let j=0;j<segs;j++){
      const a=TAU*j/segs;
      const cy=Math.cos(a),sz=Math.sin(a);
      const y=cy*halfH+asym;
      // Central raised dihedral spine along y ≈ asym.
      const spine=Math.exp(-((cy/.26)**2))*(.008*(1-t*.75));
      const z=sz*(thick+spine)+spoon*(1-.4*cy*cy);
      const isSpine=Math.abs(cy)<.20&&t<.82;
      const isTip=t>.88;
      const tint=isTip?red:isSpine?amberSpine:amber;
      const tone=.94+.06*Math.abs(sz);
      positions.push([x,y,z]);
      colors.push(shade(tint,tone));
      uvs.push([t,j/segs]);
      tiles.push(bladeMat)
    }
  }
  const count=steps+1;
  for(let i=0;i<count;i++)for(let j=0;j<=segs;j++){
    const col=j%segs,k=i*segs+col;
    const pL=positions[i*segs+(col+segs-1)%segs],pR=positions[i*segs+(col+1)%segs];
    const pB=positions[i>0?k-segs:k],pF=positions[i+1<count?k+segs:k];
    const side=vec(pL,pR),axis=vec(pB,pF);
    const normal=unit(s>0?cross(axis,side):cross(side,axis));
    m.v(positions[k],normal,colors[k],uvs[k][0],j<segs?uvs[k][1]:1,tiles[k]);
    if(i&&j){
      const p=first+i*(segs+1)+j;
      if(s>0)m.idx.push(p-segs-2,p,p-segs-1,p-segs-2,p-1,p);
      else m.idx.push(p-segs-2,p-segs-1,p,p-segs-2,p,p-1)
    }
  }
}

// Double-bladed kayak paddle + rider's gloved hands & forearms gripping the shaft.
function buildPaddle(){
  const m=new Batch();
  // Carbon-fiber shaft running from x = -0.52 to +0.52.
  rod(m,[-.52,0,0],[.52,0,0],.0155,dark,anodized,16);
  // Center chrome quick-release ferrule.
  rod(m,[-.042,0,0],[.042,0,0],.0175,silver,chrome,16);
  // Textured grip sleeves & rubber drip rings on both sides.
  for(const s of [-1,1]){
    rod(m,[s*.21,0,0],[s*.38,0,0],.0172,black,rubber,14);
    // Flared drip ring prevents water running down onto the rider's hands.
    m.ring(s*.45,0,0,.025,.0065,black,18,6,'zy');
    addBlade(m,s);

    // Rider's gloved hand wrapped securely around the shaft at x = s*0.29.
    const hx=s*.29;
    m.oval(hx,.006,.016,.042,.028,.034,gloveColor,14,8,gloveMat);
    // Curled fingers gripping over the top/front of the shaft.
    for(let f=0;f<4;f++){
      const fx=hx+s*(f-1.5)*.019;
      sweep(m,[[fx,.022,.022],[fx,.026,-.008],[fx,.010,-.024],[fx,-.014,-.014]],
        .0095,gloveColor,gloveMat,7,7)
    }
    // Thumb wrapped underneath.
    sweep(m,[[hx-s*.028,.002,.028],[hx-s*.036,-.016,.008],[hx-s*.026,-.020,-.012]],
      .010,gloveColor,gloveMat,6,7);
    // Weatherproof kayak jacket sleeve & forearm angling back toward the rider.
    sweep(m,[[hx,-.004,.044],[hx+s*.025,-.042,.16],[hx+s*.055,-.105,.31],[hx+s*.095,-.19,.50]],
      t=>mix(.032,.058,t),jacketColor,sleeve,12,14);
    // Snug neoprene wrist cuff band cleanly bridging glove and sleeve.
    rod(m,[hx,-.001,.024],[hx+s*.008,-.014,.068],.0365,black,rubber,14)
  }
  return m.geometry()
}

const vertex=`
attribute float tile;
attribute vec3 tint;
varying vec3 vPosition,vNormal,vLocal,vTint;
varying vec2 vUv;
varying float part;
void main(){
  vPosition=(modelMatrix*vec4(position,1.)).xyz;
  vNormal=normalize(transpose(mat3(viewMatrix))*normalMatrix*normal);
  vLocal=position;vUv=uv;vTint=tint;part=tile;
  gl_Position=projectionMatrix*viewMatrix*vec4(vPosition,1.);
}`;

const fragment=common+relief+`
varying vec3 vPosition,vNormal,vLocal,vTint;
varying vec2 vUv;
varying float part;
uniform vec2 direction;
uniform vec3 rider;
${textiles}
vec3 toWorld(vec3 p){
  vec2 a=direction;
  return vec3(a.x*p.x-a.y*p.z,p.y,a.y*p.x+a.x*p.z);
}
vec3 reflected(vec3 r,float sh,float satin){
  vec3 cloud=skybox(r);
  vec3 noise=tex(31.,r.xz*1.13+.165*r.y).rgb;
  float t=r.y+.051*(noise.r-.5);
  float late=lowSun();
  vec3 sky=mix(cloud,mix(vec3(.731,.806,.901),vec3(.841,.762,.655),late),.126+satin*.183);
  vec3 lake=mix(vec3(.11,.21,.31),vec3(.32,.49,.62),.55*sh+.2*noise.r);
  float softness=.02+satin*.10;
  return mix(lake,sky,smoothstep(-.04-softness,.04+softness,t));
}
void main(){
  float id=floor(part+.5);
  vec3 n=normalize(vNormal),view=normalize(-vPosition),albedo=vTint;
  vec2 uv=vUv;
  vec3 pos=rider+toWorld(vPosition)-vec3(0.,.20,0.);
  float sh=visibility(pos,toWorld(n));
  float ao=1.,wear=.0;
  if(id==10.){
    clothSurface(10.,n,albedo,ao,wear);
  }else if(id==16.){
    vec3 grain=tex(31.,uv*vec2(2.4,3.8)).rgb;
    albedo*=.93+.12*grain.r;
    n=surfaceNormal(vPosition,n,grain.g,.00018);
  }else if(id==1.||id==7.){
    vec3 grain=tex(31.,uv*vec2(.97,3.9)).rgb;
    wear=.38*grain.r+.32*grain.g+.22*grain.b;
    n=surfaceNormal(vPosition,n,wear,id==7.?.00015:.00008);
    albedo*=.94+.11*wear;
  }else{
    float fleck=tex(31.,uv*vec2(1.6,3.4)).r;
    albedo*=.93+.12*fleck;
    n=surfaceNormal(vPosition,n,fleck,.00010);
  }

  vec3 N=toWorld(n),r=reflect(-toWorld(view),N);
  float facing=sat(dot(view,n));
  float fres=pow(1.-facing,4.);
  float a=sat(dot(sun,r));
  vec3 c=lit(albedo,N,sh),tint=mix(vec3(1.,.89,.756),vec3(1.075,.805,.549),lowSun());

  if(id==3.||id==15.){
    // Glossy marine gelcoat hull & wet sunlit paddle blades.
    vec3 env=reflected(r,sh,id==3.?.18:.24);
    c=mix(c,env,.14+.46*fres)+tint*sh*(id==3.?.82:.68)*pow(a,110.);
  }else if(id==1.||id==7.){
    vec3 env=reflected(r,sh,id==1.?.16:.75);
    c=mix(c,albedo*(.05+env*1.12),id==1.?.90:.65)+tint*sh*.75*pow(a,120.);
  }else if(id==10.){
    float reflectedSky=.63+.37*n.y;
    c+=vec3(.67,.76,.84)*(.02+.13*fres)*reflectedSky+tint*wear*sh*.20*pow(a,20.);
  }else if(id==4.){
    vec3 env=reflected(r,sh,.70);
    c+=env*(.07+.18*fres)+tint*sh*.16*pow(a,72.);
  }else{
    c+=vec3(.90,.92,.97)*(.05*pow(a,28.)+.07*fres);
  }
  c*=ao;
  c/=1.+max(vec3(0.),c-.87)*.87;
  gl_FragColor=vec4(c,1.);
}`;

export class Kayak{
  constructor(light){
    this.scene=new T.Scene();
    this.cam=new T.PerspectiveCamera(58,1,.03,5);
    const u={
      ...light.u,
      swatch:{value:clothSwatch()},
      direction:{value:new T.Vector2()},
      rider:{value:new T.Vector3()}
    };
    this.mat=material(u,vertex,fragment,{side:T.FrontSide});
    this.root=new T.Group();
    this.scene.add(this.root);

    this.hull=new T.Mesh(buildHull(),this.mat);
    this.root.add(this.hull);

    this.paddle=new T.Mesh(buildPaddle(),this.mat);
    this.root.add(this.paddle);

    this.raising=this.turn=this.speed=this.phase=this.effort=0;
    this.lastYaw=null
  }
  updatePose(phase,effort,turn,time,reduced){
    // Alternating figure-8 kayak stroke:
    // sin(phase) > 0 -> left blade dips and pulls back while right blade lifts.
    // sin(phase) < 0 -> right blade dips and pulls back while left blade lifts.
    const s=Math.sin(phase),c=Math.cos(phase);
    const amp=reduced?0:effort;
    const idleWave=reduced?0:Math.sin(time*1.9)*.012;

    // Roll tilts the paddle shaft diagonally so one blade dips into the lake
    // while the opposite blade rises into view across the cockpit.
    const roll=.48*s*amp+.12*turn*(.35+.65*amp)+idleWave;
    // Yaw sweeps the submerged blade backward through the water.
    const yaw=-.30*c*amp-.10*turn;
    // Fore-aft reach & gentle vertical lift during the stroke cycle.
    const reach=-.68-.08*Math.abs(s)*amp;
    const height=-.16+.035*Math.cos(phase*2)*amp+idleWave*.4;
    const shift=.06*s*amp;

    this.paddle.position.set(shift,height,reach);
    this.paddle.rotation.set(.10+.06*amp,yaw,roll,'YXZ')
  }
  render(renderer,cam,p,dt,photo,reduced){
    const up=p.state.mode==='kayak'&&!photo;
    this.raising=mix(this.raising,up?1:0,reduced?1:1-Math.exp(-12*dt));
    if(photo||this.raising<.01){
      this.lastYaw=null;this.speed=this.turn=this.effort=0;
      return
    }
    const {state}=p,aspect=cam.aspect,narrow=clamp(1.04-aspect);
    const u=this.mat.uniforms,yaw=state.yaw*PI/180;
    const c=Math.cos(yaw),s=Math.sin(yaw);
    const speed=p.speed||0,orientation=this.lastYaw===null||dt===0;
    let input=p.turn||0;
    if(!orientation&&speed>.3){
      const mouse=clamp(wrap(yaw-this.lastYaw)/(1.728*dt),-1,1);
      input=mix(input,mouse,.75)
    }
    this.lastYaw=yaw;
    const gain=1-Math.exp(-10*dt),damping=orientation?1:gain;
    this.turn=reduced?0:mix(this.turn,input,damping);
    this.speed=speed;

    const paddling=Math.abs(p.forward||0)>.15||Math.abs(this.turn)>.15||speed>.35;
    const targetEffort=paddling?clamp(.35+speed/5.5+Math.abs(this.turn)*.45,0,1):0;
    this.effort=mix(this.effort,targetEffort,reduced?1:1-Math.exp(-7*dt));
    if(!reduced&&this.effort>.02){
      const strokeDir=(p.forward||0)<-.2?-1:1;
      const rate=2.1+speed*.42+Math.abs(this.turn)*1.2;
      this.phase=(this.phase+strokeDir*rate*dt+TAU)%TAU
    }
    const time=u.time?.value||0;
    this.updatePose(this.phase,this.effort,this.turn,time,reduced);

    const kSpeed=clamp(speed/6.7),wobble=kSpeed*kSpeed;
    const wavePitch=reduced?0:(.014+.042*wobble)*Math.sin(time*(2.2+3.6*kSpeed))+(.008+.024*wobble)*Math.cos(time*(1.5+4.4*kSpeed));
    const waveRoll=reduced?0:(.018+.082*wobble)*Math.cos(time*(1.85+3.9*kSpeed))-.065*this.turn*clamp(speed/4)-(.022+.048*wobble)*Math.sin(this.phase)*this.effort;
    const waveYaw=reduced?0:(.022*wobble)*Math.sin(this.phase)*this.effort;
    const pitch=(state.pitch??-4)+4;
    this.cam.aspect=aspect;
    this.cam.fov=58+(reduced?0:clamp(speed-2,0,6)*.55);
    this.cam.rotation.x=this.raising*clamp(pitch*.0115,-.46+.16*narrow,.48);
    this.cam.updateProjectionMatrix();

    const horizontal=clamp(aspect/(1.52-.22*narrow),.30,1);
    const body=clamp(horizontal+.09,.48,1);
    const low=-.01-.62*(1-this.raising)-.025*narrow+(reduced?0:.014*wobble*Math.sin(time*(3.2+4.2*kSpeed)));
    this.root.position.set(0,low-.14*(1-body),-.10*narrow-.42*(1-body));
    this.root.rotation.set(wavePitch,waveYaw,waveRoll,'YXZ');
    this.root.scale.set(horizontal,body,body);

    u.direction.value.set(c,s);
    u.rider.value.copy(cam.position);
    const clear=renderer.autoClear;renderer.autoClear=false;
    renderer.clearDepth();renderer.render(this.scene,this.cam);renderer.autoClear=clear
  }
}
