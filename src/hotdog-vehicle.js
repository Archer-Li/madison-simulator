// Iconic curved Wienermobile-style Hot Dog Mobile (copyright-safe colors,
// no brand logos). World-space 3D vehicle with animated right-side gullwing
// door (Z), 6-seat mustard/ketchup cabin + mini hot-dog dashboard topper,
// multiplayer passenger seating, and 5-minute unattended auto-return.
import * as T from 'three';
import {Batch,unit,cross,plus,rgb} from './mesh.js';
import {finish} from './life-enamel.js';
import {clamp,mix,dist} from './geo.js';
import {HOTDOG_SPAWN} from './hotdog-audio.js';

export const HOTDOG_IDLE_RETURN_MS=5*60*1000;

// 6 captain's chairs: seat 0 = driver, seats 1..5 = passengers.
// [localX, eyeY, localZ]
export const HOTDOG_SEATS=Object.freeze([
  [-.36, 1.72, -1.04], // 0: driver (front-left)
  [ .36, 1.72, -1.04], // 1: front-right passenger
  [-.36, 1.73, -0.18], // 2: mid-left passenger
  [ .36, 1.73, -0.18], // 3: mid-right passenger
  [-.36, 1.76,  0.62], // 4: rear-left passenger
  [ .36, 1.76,  0.62], // 5: rear-right passenger
]);

const RAD=Math.PI/180,TAU=Math.PI*2;
// Copyright-safe warm roasted-crimson sausage + buttery golden bun palette.
const sausage=0xd23a18,collar=0xf7ca36,stripe=0x8a1c12;
const bunGold=0xf4b91e,bunLight=0xfad04c;
const ketchup=0x9e1b18,mustardSeat=0xf5c328,skyBlue=0x7ab4e2,cloud=0xf2f4f7;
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

function captainsChair(m,sx,yBase,sz){
  // Mustard-yellow bolsters + ketchup-red center cushion + black seatbelt + yellow armrests.
  m.box(sx,yBase+.08,sz+.06,.44,.12,.42,mustardSeat);
  m.box(sx,yBase+.12,sz+.05,.28,.07,.34,ketchup);
  // Backrest: yellow outer frame + ketchup-red center + rounded yellow headrest
  m.box(sx,yBase+.38,sz+.24,.42,.52,.10,mustardSeat);
  m.box(sx,yBase+.34,sz+.205,.28,.34,.05,ketchup);
  m.cyl(sx,yBase+.64,sz+.24,.15,.10,mustardSeat,10,.11);
  // Folding yellow armrests
  for(const j of sides){
    m.box(sx+j*.22,yBase+.27,sz+.08,.06,.07,.30,mustardSeat);
  }
  // Black diagonal seatbelt strap
  m.tube([sx+.12,yBase+.60,sz+.18],[sx-.14,yBase+.16,sz+.16],.018,.018,dark,5);
}

// Animated upward-swinging gullwing door on the right (+X) side (hinged at roof edge).
function buildGullwingDoor(mat){
  const m=new Batch();
  // Pivot is at [0.56, 2.02, 1.08] in truck space; build door in pivot-local coords!
  // Curved upper yellow-collar/sausage gullwing panel sweeping down to the bun stepwell.
  const steps=8;
  for(let k=0;k<steps;k++){
    const a0=(k/steps)*1.18,a1=((k+1)/steps)*1.18;
    const x0=Math.sin(a0)*.24,y0=-k*.11;
    const x1=Math.sin(a1)*.24,y1=-(k+1)*.11;
    const col=k<5?collar:bunGold;
    const len=.68;
    m.quad([x0,y0,-len/2],[x0,y0,len/2],[x1,y1,len/2],[x1,y1,-len/2],col,coat);
    // Inner door lining
    m.quad([x1-.03,y1,-len/2],[x1-.03,y1,len/2],[x0-.03,y0,len/2],[x0-.03,y0,-len/2],mustardSeat);
  }
  // Lower contoured bun door lip & dark door handle
  m.box(.24,-.98,0,.09,.36,.68,bunGold,coat);
  m.box(.30,-.86,0,.04,.07,.16,dark);
  // Twin gas-strut arms on inner sides
  for(const j of sides){
    m.tube([-.02,-.06,j*.28],[.16,-.44,j*.28],.012,.012,iron,5,metal);
  }
  return m.mesh(mat,true);
}

// Lofted sleek aerodynamic golden-yellow bun lower hull (with right-side door stepwell).
function addBunHull(m){
  const rings=28,segs=24;
  const pts=[],norms=[],cols=[],tiles=[];
  for(let i=0;i<=rings;i++){
    const t=i/rings;
    const z=mix(-2.62,2.58,t);
    let taper=1;
    if(t<.18)taper=Math.sin((t/.18)*Math.PI*.5)**.72;
    else if(t>.84)taper=Math.sin(((1-t)/.16)*Math.PI*.5)**.72;
    const rx=.98*taper+.02;
    const ry=.37*taper+.02;
    const cy=.78+(t<.15?(.15-t)*.28:0)-(t>.88?(t-.88)*.12:0);
    const ringPts=[],ringNorms=[];
    for(let j=0;j<=segs;j++){
      const a=j*TAU/segs;
      const ca=Math.cos(a),sa=Math.sin(a);
      const yScale=ca<0?.78:1.05;
      ringPts.push([sa*rx,cy+ca*ry*yScale,z]);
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
    const tMid=(i+.5)/rings;
    for(let j=0;j<segs;j++){
      const aMid=((j+.5)/segs)*TAU;
      // Leave right-side stepwell recess open for the gullwing door!
      if(tMid>=.64&&tMid<=.77&&aMid>=.55&&aMid<=2.15)continue;
      const a=base+i*stride+j,b=a+1,c=a+stride,d=c+1;
      m.idx.push(a,b,d,a,d,c);
    }
  }

  // Diamond-plate aluminum stepwell inside the gullwing door opening (+X).
  m.box(.68,.64,1.08,.52,.06,.66,bright,metal);
  m.box(.54,.84,1.08,.36,.06,.66,ketchup);
  // Door jamb pillars
  for(const j of sides){
    m.box(.74,1.16,1.08+j*.34,.08,1.05,.06,dark);
  }

  // Smiling recessed front grille, swept headlights & amber turn signals.
  m.box(0,.56,-2.42,.74,.14,.14,dark);
  m.box(0,.56,-2.48,.66,.035,.04,iron,metal);
  for(const j of sides){
    m.tube([j*.58,.74,-2.34],[j*.78,.73,-2.12],.075,.065,0xfff6d4,10,glow,0,true);
    m.box(j*.66,.62,-2.36,.16,.045,.08,0xff9914,glow);
    m.box(j*.96,.68,-1.68,.04,.04,.14,0xff9914,glow);
    m.box(j*.56,.78,2.46,.24,.10,.08,0xff241c,glow);
    m.box(j*.56,.68,2.46,.18,.06,.08,0xffa018,glow);
  }
  m.box(0,.42,0,1.28,.16,3.4,dark);
  for(const j of sides)for(const wz of [-1.22,1.28]){
    m.box(j*.78,.56,wz,.22,.42,.92,dark);
  }
}

// Iconic upward-sweeping curved giant sausage shell + 6-seat mustard/ketchup interior.
function addSausageBody(m){
  const rings=36,segs=28;
  function spine(t){
    const z=mix(-2.18,3.05,t);
    const frontLift=Math.max(0,.34-t)/.34;
    const rearLift=Math.max(0,t-.46)/.54;
    const y=1.42+.18*(frontLift*frontLift)+.72*(rearLift*rearLift);
    return [0,y,z];
  }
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
      const a=j*TAU/segs;
      const ca=Math.cos(a),sa=Math.sin(a);
      const offset=plus(right.map(v=>v*sa*rx),up,ca*ry);
      pts.push([p[0]+offset[0],p[1]+offset[1],p[2]+offset[2]]);
      const nLocal=unit(plus(right.map(v=>v*sa/(rx+.05)),up,ca/(ry+.05)));
      const endTilt=t<.08?-.65:t>.90?.65:0;
      norms.push(unit([nLocal[0],nLocal[1],nLocal[2]+endTilt]));
    }
    ringData.push({t,p,up,tan,rx,ry,pts,norms});
  }

  function cellType(tMid,aMid){
    let ang=aMid;
    if(ang>Math.PI)ang-=TAU;
    const absA=Math.abs(ang);
    // Front panoramic wrap-around bubble windshield (open all the way around upper dome).
    if(tMid<=.24&&absA<=1.42)return 'windshield';
    // Right-side gullwing doorway cutout (aMid > 0 is +X right side).
    if(tMid>=.57&&tMid<=.69&&ang>=.38&&ang<=2.15)return 'doorway';
    // Three sleek dark-tinted curved side windows on both sides.
    if(absA>=.48&&absA<=1.36){
      if((tMid>=.26&&tMid<=.36)||(tMid>=.385&&tMid<=.48)||(tMid>=.505&&tMid<=.565)){
        return 'window';
      }
      if(tMid>=.245&&tMid<=.575&&absA>=.42&&absA<=1.42)return 'trim';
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
      if(kind==='windshield'||kind==='doorway')continue;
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

  // Panoramic windshield mullions, yellow interior pillars, wipers & tall side mirrors.
  const backRing=ringData[9];
  for(let j=0;j<segs;j++){
    let ang=((j+.5)/segs)*TAU;if(ang>Math.PI)ang-=TAU;
    if(Math.abs(ang)<=1.42){
      m.tube(backRing.pts[j],backRing.pts[j+1],.024,.024,dark,6,rubber);
    }
  }
  for(const jIdx of [0,Math.round(segs*.21),Math.round(segs*.79)]){
    for(let i=1;i<9;i++){
      m.tube(ringData[i].pts[jIdx],ringData[i+1].pts[jIdx],.020,.020,dark,6,rubber);
    }
  }
  // Mustard-yellow interior A-pillar trim (visible inside cab just like reference!)
  for(const j of sides){
    m.tube([j*.62,1.42,-1.56],[j*.56,1.98,-1.04],.038,.038,mustardSeat,6);
  }
  for(const j of [-.34,.22]){
    m.tube([j,1.42,-2.12],[j+.24,1.62,-2.08],.012,.012,dark,5);
  }
  for(const j of sides){
    m.tube([j*.77,1.45,-1.18],[j*.96,1.47,-1.24],.016,.016,dark,6);
    m.box(j*.98,1.60,-1.25,.05,.28,.14,dark);
  }
  for(const j of sides){
    m.tube([j*.16,2.10,-.92],[j*.20,2.12,-1.14],.025,.065,bright,8,metal,0,false);
  }

  // === AUTHENTIC CAB & 6-SEAT PASSENGER INTERIOR ===
  // Dark center aisle floor with crimson lower trim
  m.box(0,1.02,-.18,1.22,.10,2.65,dark);
  m.box(0,1.08,-.18,.34,.02,2.50,ketchup);
  // Dark dashboard & center media console
  m.box(0,1.32,-1.56,1.22,.18,.36,dark);
  m.box(0,1.42,-1.58,1.18,.04,.30,dark);
  // Center infotainment screen & vent controls
  m.box(.02,1.32,-1.40,.26,.14,.04,0x243440);
  // Gauge cluster in front of driver (-X = left-hand drive)
  m.box(-.36,1.46,-1.56,.34,.11,.14,dark);
  m.box(-.42,1.46,-1.485,.07,.04,.01,0xffcf40,glow);
  m.box(-.30,1.46,-1.485,.07,.04,.01,0x58e28c,glow);
  // Steering column shaft
  m.tube([-.36,1.26,-1.60],[-.36,1.40,-1.36],.026,.026,iron,8,metal);

  // ICONIC MINI HOT DOG DASHBOARD TOPPER right above the steering wheel!
  m.tube([-.52,1.49,-1.74],[-.18,1.49,-1.74],.065,.065,bunGold,10,coat,0,true);
  m.tube([-.56,1.56,-1.74],[-.14,1.56,-1.74],.062,.062,sausage,12,coat,0,true);

  // 6 Mustard-Yellow & Ketchup-Red Captain's Chairs (3 rows x 2 seats)
  for(const [sx,,sz] of HOTDOG_SEATS){
    captainsChair(m,sx,1.06,sz);
  }

  // Blue-sky & clouds headliner ceiling + rectangular skylight/sunroof overhead!
  m.quad([-.52,2.04,-1.02],[.52,2.04,-1.02],[.52,2.08,.96],[-.52,2.08,.96],skyBlue);
  for(const [cx,cz,cw,cd] of [[-.26,-.64,.30,.32],[.28,-.22,.32,.36],[-.22,.46,.34,.38],[.24,.66,.26,.28]]){
    m.quad([cx-cw/2,2.035,cz-cd/2],[cx+cw/2,2.035,cz-cd/2],[cx+cw/2,2.035,cz+cd/2],[cx-cw/2,2.035,cz+cd/2],cloud);
  }
  // Skylight frame & bright sky glass panel
  m.box(0,2.03,-.06,.48,.04,.64,dark);
  m.quad([-.18,2.01,-.32],[.18,2.01,-.32],[.18,2.01,.20],[-.18,2.01,.20],0xd8eefc,glow);
}

function buildBody(mat){
  const m=new Batch();
  addBunHull(m);
  addSausageBody(m);
  return m.mesh(mat,true);
}

function buildRider(mat,sx,sz,isDriver=false){
  const m=new Batch();
  m.box(sx,1.40,sz,.34,.42,.22,isDriver?redAccent:0x2b5a8a,coat);
  m.box(sx,1.38,sz-.12,.26,.32,.04,capWhite);
  m.cyl(sx,1.74,sz-.02,.115,.20,skin,10,.105);
  m.cyl(sx,1.86,sz-.02,.125,.065,isDriver?redAccent:collar,10,.115,coat);
  if(isDriver){
    m.box(sx,1.82,sz-.13,.19,.024,.11,collar,coat);
    for(const j of sides){
      m.tube([sx+j*.17,1.52,sz-.02],[sx+j*.15,1.42,sz-.38],.042,.036,capWhite,7);
    }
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
    this.group.add(this.body);

    // Driver + 5 passenger silhouettes (toggled dynamically per seat & camera view)
    this.riders=HOTDOG_SEATS.map(([sx,,sz],i)=>{
      const r=buildRider(this.mat,sx,sz,i===0);
      r.visible=false;
      this.group.add(r);
      return r;
    });
    this.driver=this.riders[0];

    // Animated gullwing door pivot at right-side upper roof hinge
    this.doorPivot=new T.Group();
    this.doorPivot.position.set(.56,2.02,1.08);
    this.doorPivot.add(buildGullwingDoor(this.mat));
    this.group.add(this.doorPivot);
    this.doorOpen=false;
    this.doorAngle=0;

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
    this.passengerIds=[];
    this.idleSince=null;
    this.steerAngle=0;
    this.spinAngle=0;
    this.group.position.set(this.pose.x,this.pose.y,this.pose.z);
    this.group.rotation.set(0,-this.pose.yaw*RAD,0);
    scene.add(this.group);
  }
  toggleDoor(){
    this.doorOpen=!this.doorOpen;
    return this.doorOpen;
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
    if(this.occupiedBy||this.passengerIds.length>0){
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
      this.doorOpen=false;
      this.idleSince=null;
      return true;
    }
    return false;
  }
  // Sync with any remote driver & passengers in the room/server so there is
  // strictly one Hot Dog Mobile per server while passengers can ride along.
  syncRemote(peers,serverState){
    this.occupiedBy=null;
    this.passengerIds=[];
    const serverDriver=Array.isArray(serverState)&&serverState.length===5?serverState[0]:0;
    if(serverState&&Array.isArray(serverState)&&serverState.length===5){
      const [driverId,cx,cz,cy,cyaw]=serverState;
      this.pose={x:cx*.01,y:cy*.01,z:cz*.01,yaw:cyaw*.1};
      if(driverId){
        this.occupiedBy=String(driverId);
        this.idleSince=null;
      }
    }
    if(peers){
      for(const peer of peers){
        if(!peer||peer.interior||peer.mode!=='hotdog')continue;
        const pid=String(peer.id??peer.peer??peer.seat??'remote');
        const isDriver=serverDriver?String(serverDriver)===pid:!this.occupiedBy;
        if(isDriver){
          this.occupiedBy=pid;
          const y=Number.isFinite(peer.y)?peer.y:(this.world?this.world.floor(peer.x,peer.z):this.pose.y);
          this.pose={x:peer.x,y,z:peer.z,yaw:peer.yaw};
          this.idleSince=null;
        }else if(this.passengerIds.length<HOTDOG_SEATS.length-1){
          this.passengerIds.push(pid);
        }
      }
    }
  }
  nearRole(state,radius=4.8){
    if(!state||state.mode!=='walk')return null;
    if(dist(state.x,state.z,this.pose.x,this.pose.z)>radius)return null;
    if(!this.occupiedBy)return 'driver';
    if(this.occupiedBy!=='local'&&this.passengerIds.length<HOTDOG_SEATS.length-1)return 'passenger';
    return null;
  }
  near(state,radius=4.8){
    return this.nearRole(state,radius)==='driver';
  }
  nextPassengerSeat(){
    return Math.min(HOTDOG_SEATS.length-1,1+this.passengerIds.length);
  }
  update(player,dt,hide=false,peers=null,serverState=null,now=Date.now()){
    const s=player.state;
    const inHotdog=s.mode==='hotdog';
    const driving=inHotdog&&(player.hotdogSeat||0)===0;
    const riding=inHotdog&&(player.hotdogSeat||0)>0;

    if(driving){
      this.occupiedBy='local';
      this.idleSince=null;
      this.pose={x:s.x,y:s.foot,z:s.z,yaw:s.yaw};
      // Still track remote passengers riding along with us!
      this.passengerIds=[];
      if(peers){
        for(const peer of peers){
          if(peer&&!peer.interior&&peer.mode==='hotdog'&&this.passengerIds.length<HOTDOG_SEATS.length-1){
            this.passengerIds.push(String(peer.id??peer.peer??'p'));
          }
        }
      }
    }else{
      this.syncRemote(peers,serverState);
      if(riding){
        // Keep local passenger's world coordinates attached to the moving truck.
        s.x=this.pose.x;s.z=this.pose.z;s.foot=this.pose.y;
        player.hotdogPose=this.pose;
        this.idleSince=null;
      }else if(!serverState){
        this.checkIdleReturn(now);
      }
    }

    if(hide){
      this.group.visible=false;
      return;
    }
    this.group.visible=true;
    this.group.position.set(this.pose.x,this.pose.y,this.pose.z);
    this.group.rotation.set(0,-this.pose.yaw*RAD,0);

    // Smoothly swing gullwing door upward (+Z rotation around right roof hinge).
    const targetDoor=this.doorOpen?1.45:0;
    this.doorAngle=mix(this.doorAngle,targetDoor,1-Math.exp(-dt*9));
    this.doorPivot.rotation.z=this.doorAngle;

    // Show driver & passenger silhouettes; hide local player's own seat in 1st-person.
    const localSeat=inHotdog?(player.hotdogSeat||0):-1;
    const firstPerson=inHotdog&&player.hotdogView==='first';
    this.riders[0].visible=!!this.occupiedBy&&!(firstPerson&&localSeat===0);
    for(let i=1;i<this.riders.length;i++){
      const hasRemote=i<=this.passengerIds.length;
      const isLocal=localSeat===i;
      this.riders[i].visible=(hasRemote||isLocal)&&!(firstPerson&&isLocal);
    }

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
