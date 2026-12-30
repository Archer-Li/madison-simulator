// Iconic curved Wienermobile-style Hot Dog Mobile (copyright-safe colors,
// no brand logos). World-space 3D vehicle for third-person driving and
// first-person panoramic bubble-cab view, with 5-minute unattended auto-return.
import * as T from 'three';
import {Batch,unit,cross,plus,rgb} from './mesh.js';
import {finish} from './life-enamel.js';
import {clamp,mix,dist} from './geo.js';
import {HOTDOG_SPAWN} from './hotdog-audio.js';

export const HOTDOG_IDLE_RETURN_MS=5*60*1000;

const RAD=Math.PI/180,TAU=Math.PI*2;
// Copyright-safe warm roasted-crimson sausage + buttery golden bun palette.
const sausage=0xd23a18,collar=0xf7ca36,stripe=0x8a1c12;
const bunGold=0xf4b91e,bunLight=0xfad04c;
const steel=0xc8cece,bright=0xe8eae6,iron=0x565a59,dark=0x1e2022,tire=0x1c1d20;
const glass=0x1c2c38,skin=0xd8a07a,capWhite=0xf4f1e8,redAccent=0xb8241c;
const coat=-2,metal=-3,rubber=-4,glow=-5,pane=-1,sides=[-1,1];

function wheelMesh(mat){
  const m=new Batch();
  const r=.38,w=.13;
  m.tube([-w,0,0],[w,0,0],r,r,tire,20,rubber,0,true);
  m.tube([-w-.006,0,0],[w+.006,0,0],r*.60,r*.60,bright,16,metal,0,true);
  m.tube([-w-.012,0,0],[w+.012,0,0],r*.38,r*.38,steel,12,metal,0,true);
  m.tube([-w-.018,0,0],[w+.018,0,0],r*.16,r*.16,iron,8,metal,0,true);
  for(let k=0;k<6;k++){
    const a=k*TAU/6;
    const uy=Math.cos(a)*r*.27,uz=Math.sin(a)*r*.27;
    m.box(w+.016,uy,uz,.016,.024,.024,dark);
    m.box(-w-.016,uy,uz,.016,.024,.024,dark);
  }
  return m.mesh(mat,true);
}

function steeringWheelMesh(mat){
  const m=new Batch();
  const r=.195,segs=18;
  for(let k=0;k<segs;k++){
    const a0=k*TAU/segs,a1=(k+1)*TAU/segs;
    m.tube([Math.cos(a0)*r,Math.sin(a0)*r,0],[Math.cos(a1)*r,Math.sin(a1)*r,0],.020,.020,dark,6,rubber);
  }
  m.cyl(0,0,0,.05,.036,iron,10,.05,metal);
  for(const ang of [Math.PI,0,-Math.PI/2]){
    m.tube([0,0,0],[Math.cos(ang)*r,Math.sin(ang)*r,0],.013,.013,steel,6,metal);
  }
  m.box(0,0,.02,.045,.045,.016,collar,coat);
  return m.mesh(mat,false);
}

// Lofted sleek aerodynamic golden-yellow bun lower hull.
function addBunHull(m){
  const rings=28,segs=24;
  const pts=[],norms=[],cols=[],tiles=[];
  for(let i=0;i<=rings;i++){
    const t=i/rings;
    const z=mix(-2.62,2.58,t);
    // Smooth tapered torpedo profile at nose & tail.
    let taper=1;
    if(t<.18)taper=Math.sin((t/.18)*Math.PI*.5)**.72;
    else if(t>.84)taper=Math.sin(((1-t)/.16)*Math.PI*.5)**.72;
    const rx=.98*taper+.02;
    const ry=.37*taper+.02;
    // Slight front nose rise and gentle arch.
    const cy=.78+(t<.15?(.15-t)*.28:0)-(t>.88?(t-.88)*.12:0);
    const ringPts=[],ringNorms=[];
    for(let j=0;j<=segs;j++){
      const a=j*TAU/segs; // 0 = top, PI/2 = +X, PI = bottom, 3PI/2 = -X
      const ca=Math.cos(a),sa=Math.sin(a);
      // Flatten underside slightly, keep upper shoulders plush and rounded.
      const yScale=ca<0?.78:1.05;
      const x=sa*rx;
      const y=cy+ca*ry*yScale;
      ringPts.push([x,y,z]);
      ringNorms.push(unit([sa/(rx+.05),ca/(ry*yScale+.05),t<.12?-.55:t>.88?.55:0]));
    }
    pts.push(ringPts);norms.push(ringNorms);
    cols.push(rgb(t<.14?bunLight:bunGold));
    tiles.push(coat);
  }
  const base=m.tile.length;
  for(let i=0;i<=rings;i++){
    for(let j=0;j<=segs;j++){
      m.v(pts[i][j],norms[i][j],cols[i],j/segs,i/rings,tiles[i]);
    }
  }
  const stride=segs+1;
  for(let i=0;i<rings;i++){
    for(let j=0;j<segs;j++){
      const a=base+i*stride+j,b=a+1,c=a+stride,d=c+1;
      m.idx.push(a,b,d,a,d,c);
    }
  }

  // Smiling recessed front grille, swept headlights & amber turn signals.
  m.box(0,.56,-2.42,.74,.14,.14,dark);
  m.box(0,.56,-2.48,.66,.035,.04,iron,metal);
  for(const j of sides){
    // Swept-back glowing headlights at the bun nose corners.
    m.tube([j*.58,.74,-2.34],[j*.78,.73,-2.12],.075,.065,0xfff6d4,10,glow,0,true);
    m.box(j*.66,.62,-2.36,.16,.045,.08,0xff9914,glow);
    // Side marker lights and door handle.
    m.box(j*.96,.68,-1.68,.04,.04,.14,0xff9914,glow);
    m.box(j*.98,.86,.18,.04,.07,.16,dark);
    // Rear glowing crimson taillights.
    m.box(j*.56,.78,2.46,.24,.10,.08,0xff241c,glow);
    m.box(j*.56,.68,2.46,.18,.06,.08,0xffa018,glow);
  }
  // Dark underbody chassis & wheel arch wells.
  m.box(0,.42,0,1.28,.16,3.4,dark);
  for(const j of sides)for(const wz of [-1.22,1.28]){
    m.box(j*.78,.56,wz,.22,.42,.92,dark);
  }
}

// Iconic upward-sweeping curved giant sausage shell with panoramic front
// windshield opening, 3 curved side windows per side, and golden rear collar.
function addSausageBody(m){
  const rings=36,segs=28;
  // Spine curve: front nose (-2.18) -> mid cradle (-0.15) -> dramatically upturned rear (+3.05).
  function spine(t){
    const z=mix(-2.18,3.05,t);
    // Gentle dip in the middle, slight lift at front nose, bold upward curve at rear tail!
    const frontLift=Math.max(0,.34-t)/.34;
    const rearLift=Math.max(0,t-.46)/.54;
    const y=1.42+.18*(frontLift*frontLift)+.72*(rearLift*rearLift);
    return [0,y,z];
  }
  // True hemispherical end-cap rounding for plump, smooth sausage tips.
  function radiusAt(t){
    let s=1;
    if(t<.14){
      const u=(.14-t)/.14;
      s=Math.sqrt(Math.max(0,1-u*u));
    }else if(t>.82){
      const u=(t-.82)/.18;
      s=Math.sqrt(Math.max(0,1-u*u));
    }
    return [.78*s+.004,.72*s+.004];
  }

  const ringData=[];
  for(let i=0;i<=rings;i++){
    const t=i/rings;
    const p=spine(t);
    const pPrev=spine(Math.max(0,t-.01)),pNext=spine(Math.min(1,t+.01));
    const tan=unit([pNext[0]-pPrev[0],pNext[1]-pPrev[1],pNext[2]-pPrev[2]]);
    const right=[1,0,0];
    const up=unit(cross(tan,right));
    const [rx,ry]=radiusAt(t);
    const pts=[],norms=[];
    for(let j=0;j<=segs;j++){
      const a=j*TAU/segs; // 0 = top (+up), PI/2 = +X, PI = bottom, 3PI/2 = -X
      const ca=Math.cos(a),sa=Math.sin(a);
      const offset=plus(right.map(v=>v*sa*rx),up,ca*ry);
      pts.push([p[0]+offset[0],p[1]+offset[1],p[2]+offset[2]]);
      const nLocal=unit(plus(right.map(v=>v*sa/(rx+.05)),up,ca/(ry+.05)));
      const endTilt=t<.08?-.65:t>.90?.65:0;
      norms.push(unit([nLocal[0],nLocal[1],nLocal[2]+endTilt]));
    }
    ringData.push({t,p,up,tan,rx,ry,pts,norms});
  }

  // Classify each quad cell: panoramic windshield opening, 3 side windows,
  // golden collar band, crimson pinstripe, or glossy roasted-crimson sausage.
  function cellType(tMid,aMid){
    // Normalize angle to [-PI, PI] where 0 is top, +-PI/2 are sides.
    let ang=aMid;
    if(ang>Math.PI)ang-=TAU;
    const absA=Math.abs(ang);
    // Front panoramic wrap-around bubble windshield (open all the way around
    // the upper front dome so 1st-person view is completely unobstructed!).
    if(tMid<=.24&&absA<=1.42)return 'windshield';
    // Three sleek dark-tinted curved side windows on both sides (t in 0.25..0.60).
    if(absA>=.48&&absA<=1.36){
      if((tMid>=.26&&tMid<=.36)||(tMid>=.385&&tMid<=.48)||(tMid>=.505&&tMid<=.595)){
        return 'window';
      }
      // Dark window frame trim immediately surrounding the side windows.
      if(tMid>=.245&&tMid<=.61&&absA>=.42&&absA<=1.42)return 'trim';
    }
    // Golden-mustard rear collar band with dark-crimson pinstripe edges (no brand logo!).
    if(tMid>=.70&&tMid<=.81)return 'collar';
    if((tMid>=.68&&tMid<.70)||(tMid>.81&&tMid<=.83))return 'stripe';
    return 'sausage';
  }

  for(let i=0;i<rings;i++){
    const r0=ringData[i],r1=ringData[i+1];
    const tMid=(r0.t+r1.t)*.5;
    for(let j=0;j<segs;j++){
      const aMid=((j+.5)/segs)*TAU;
      const kind=cellType(tMid,aMid);
      if(kind==='windshield')continue;
      let col=sausage,matId=coat;
      if(kind==='window'){col=glass;matId=pane}
      else if(kind==='trim'){col=dark;matId=rubber}
      else if(kind==='collar'){col=collar;matId=coat}
      else if(kind==='stripe'){col=stripe;matId=coat}
      const c=rgb(col);
      const base=m.tile.length;
      m.v(r0.pts[j],r0.norms[j],c,0,0,matId);
      m.v(r0.pts[j+1],r0.norms[j+1],c,1,0,matId);
      m.v(r1.pts[j+1],r1.norms[j+1],c,1,1,matId);
      m.v(r1.pts[j],r1.norms[j],c,0,1,matId);
      m.idx.push(base,base+1,base+2,base,base+2,base+3);
    }
  }

  // Panoramic windshield frame mullions, center rib, wipers & side wing mirrors.
  const backRing=ringData[9];
  // Curved upper rear brow of the bubble windshield.
  for(let j=0;j<segs;j++){
    let ang=((j+.5)/segs)*TAU;if(ang>Math.PI)ang-=TAU;
    if(Math.abs(ang)<=1.42){
      m.tube(backRing.pts[j],backRing.pts[j+1],.024,.024,dark,6,rubber);
    }
  }
  // Center windshield mullion & twin left/right A-pillars sweeping to the cowl.
  for(const jIdx of [0,Math.round(segs*.21),Math.round(segs*.79)]){
    for(let i=1;i<9;i++){
      m.tube(ringData[i].pts[jIdx],ringData[i+1].pts[jIdx],.020,.020,dark,6,rubber);
    }
  }
  // Twin windshield wipers resting along the lower panoramic glass.
  for(const j of [-.34,.22]){
    m.tube([j,1.42,-2.12],[j+.24,1.62,-2.08],.012,.012,dark,5);
  }
  // Twin tall side mirrors on curved stalks (matching reference photos).
  for(const j of sides){
    m.tube([j*.77,1.45,-1.18],[j*.96,1.47,-1.24],.016,.016,dark,6);
    m.box(j*.98,1.60,-1.25,.05,.28,.14,dark);
  }

  // Subtle dual chrome horn trumpets tucked neatly at the upper rear windshield eyebrow.
  for(const j of sides){
    m.tube([j*.16,2.10,-.92],[j*.20,2.12,-1.14],.025,.065,bright,8,metal,0,false);
  }

  // Curved cab interior floor, dashboard, instrument gauges & seats (visible in 1st-person!).
  m.box(0,1.02,-1.18,1.24,.10,1.35,dark);
  m.box(0,1.32,-1.56,1.22,.16,.32,dark);
  m.box(0,1.41,-1.58,1.18,.04,.28,redAccent,coat);
  // Gauge cluster in front of driver (-X = left-hand drive)
  m.box(-.36,1.46,-1.56,.34,.11,.14,dark);
  m.box(-.42,1.46,-1.485,.07,.04,.01,0xffcf40,glow);
  m.box(-.30,1.46,-1.485,.07,.04,.01,0x58e28c,glow);
  // Steering column shaft
  m.tube([-.36,1.26,-1.60],[-.36,1.40,-1.36],.026,.026,iron,8,metal);
  // Driver & passenger seats inside the sausage cab
  for(const sx of [-.36,.36]){
    m.box(sx,1.08,-.98,.42,.12,.42,collar);
    m.box(sx,1.38,-.78,.40,.52,.10,collar);
  }
}

function buildBody(mat){
  const m=new Batch();
  addBunHull(m);
  addSausageBody(m);
  return m.mesh(mat,true);
}

function buildDriver(mat){
  const m=new Batch();
  m.box(-.36,1.40,-.94,.34,.42,.22,redAccent,coat);
  m.box(-.36,1.38,-1.06,.26,.32,.04,capWhite);
  m.cyl(-.36,1.74,-.96,.115,.20,skin,10,.105);
  m.cyl(-.36,1.86,-.96,.125,.065,redAccent,10,.115,coat);
  m.box(-.36,1.82,-1.07,.19,.024,.11,collar,coat);
  for(const j of sides){
    m.tube([-.36+j*.17,1.52,-.96],[-.36+j*.15,1.42,-1.32],.042,.036,capWhite,7);
  }
  return m.mesh(mat,true);
}

export class HotdogVehicle{
  constructor(scene,world,light){
    this.world=world;
    this.mat=finish(light);
    this.group=new T.Group();
    this.group.name='Hotdog mobile';
    this.group.visible=true;

    this.body=buildBody(this.mat);
    this.driver=buildDriver(this.mat);
    this.group.add(this.body,this.driver);

    this.steerWheel=steeringWheelMesh(this.mat);
    this.steerWheel.position.set(-.36,1.40,-1.35);
    this.steerWheel.rotation.x=-.42;
    this.group.add(this.steerWheel);

    this.wheels=[];
    this.frontPivots=[];
    const positions=[
      [-.82,.38,-1.22,true],
      [.82,.38,-1.22,true],
      [-.82,.38,1.28,false],
      [.82,.38,1.28,false],
    ];
    for(const [wx,wy,wz,front] of positions){
      const w=wheelMesh(this.mat);
      if(front){
        const pivot=new T.Group();
        pivot.position.set(wx,wy,wz);
        pivot.add(w);
        this.group.add(pivot);
        this.frontPivots.push(pivot);
      }else{
        w.position.set(wx,wy,wz);
        this.group.add(w);
      }
      this.wheels.push(w);
    }

    this.homePose=this.makeHomePose();
    this.pose={...this.homePose};
    this.occupiedBy=null;
    this.idleSince=null;
    this.steerAngle=0;
    this.spinAngle=0;
    this.group.position.set(this.pose.x,this.pose.y,this.pose.z);
    this.group.rotation.set(0,-this.pose.yaw*RAD,0);
    scene.add(this.group);
  }
  makeHomePose(){
    const y=this.world?this.world.floor(HOTDOG_SPAWN.x,HOTDOG_SPAWN.z):5.42;
    return {x:HOTDOG_SPAWN.x,y,z:HOTDOG_SPAWN.z,yaw:HOTDOG_SPAWN.yaw};
  }
  atHome(){
    return dist(this.pose.x,this.pose.z,this.homePose.x,this.homePose.z)<.5;
  }
  // Return unattended vehicle back behind Fugu after 5 minutes idle.
  checkIdleReturn(now=Date.now()){
    if(this.occupiedBy){
      this.idleSince=null;
      return false;
    }
    if(this.atHome()){
      this.idleSince=null;
      return false;
    }
    if(this.idleSince===null){
      this.idleSince=now;
      return false;
    }
    if(now-this.idleSince>=HOTDOG_IDLE_RETURN_MS){
      this.pose={...this.homePose};
      this.idleSince=null;
      return true;
    }
    return false;
  }
  // Sync with any remote driver in the room/server so there is strictly
  // one Hot Dog Mobile per server.
  syncRemote(peers,serverState){
    this.occupiedBy=null;
    if(peers){
      for(const peer of peers){
        if(peer&&!peer.interior&&peer.mode==='hotdog'){
          this.occupiedBy=peer.id||peer.peer||'remote';
          const y=Number.isFinite(peer.y)?peer.y:(this.world?this.world.floor(peer.x,peer.z):this.pose.y);
          this.pose={x:peer.x,y,z:peer.z,yaw:peer.yaw};
          this.idleSince=null;
          return;
        }
      }
    }
    if(serverState&&Array.isArray(serverState)&&serverState.length===5){
      const [driverId,cx,cz,cy,cyaw]=serverState;
      this.pose={x:cx*.01,y:cy*.01,z:cz*.01,yaw:cyaw*.1};
      if(driverId){
        this.occupiedBy=driverId;
        this.idleSince=null;
      }
    }
  }
  near(state,radius=4.5){
    if(!state||state.mode!=='walk'||this.occupiedBy)return false;
    return dist(state.x,state.z,this.pose.x,this.pose.z)<=radius;
  }
  update(player,dt,hide=false,peers=null,serverState=null,now=Date.now()){
    const s=player.state;
    const driving=s.mode==='hotdog';
    if(driving){
      this.occupiedBy='local';
      this.idleSince=null;
      this.pose={x:s.x,y:s.foot,z:s.z,yaw:s.yaw};
    }else{
      this.syncRemote(peers,serverState);
      if(!serverState)this.checkIdleReturn(now);
    }
    if(hide){
      this.group.visible=false;
      return;
    }
    this.group.visible=true;
    this.group.position.set(this.pose.x,this.pose.y,this.pose.z);
    this.group.rotation.set(0,-this.pose.yaw*RAD,0);

    // Show driver when occupied in 3rd-person; hide in 1st-person or when parked empty.
    this.driver.visible=!!this.occupiedBy&&!(driving&&player.hotdogView==='first');

    const targetSteer=driving?-player.turn*.42:0;
    this.steerAngle=mix(this.steerAngle,targetSteer,1-Math.exp(-dt*10));
    this.steerWheel.rotation.z=this.steerAngle*2.4;
    for(const p of this.frontPivots)p.rotation.y=this.steerAngle;

    if(driving){
      this.spinAngle=-(player.hotdogTravel||0)/.38;
    }
    for(const w of this.wheels)w.rotation.x=this.spinAngle;
  }
  sourcePosition(){
    return this.pose;
  }
}
