// Drivable Hot Dog Truck (world-space 3D vehicle for third-person driving
// and first-person cab view). Uses the campus enamel shader from life-enamel.js.
import * as T from 'three';
import {Batch} from './mesh.js';
import {finish} from './life-enamel.js';
import {clamp,mix,dist} from './geo.js';
import {HOTDOG_SPAWN} from './hotdog-audio.js';

const RAD=Math.PI/180;
const red=0xc82420,yellow=0xf7c52a,cream=0xf6f0de,darkRed=0x8c1916;
const steel=0xc8cece,bright=0xe6e8e4,iron=0x585c5b,dark=0x26282a,tire=0x1e1f22;
const bun=0xd99b4e,bunShade=0xc07e34,frank=0x9e3420,mustard=0xf0be26,ketchup=0xc62820,relish=0x3d8a38;
const glass=0x3c5261,skin=0xd8a07a,capWhite=0xf4f1e8;
const coat=-2,metal=-3,rubber=-4,glow=-5,pane=-1,sides=[-1,1];

function wheelMesh(mat){
  const m=new Batch();
  const r=.34,w=.115;
  m.tube([-w,0,0],[w,0,0],r,r,tire,18,rubber,0,true);
  m.tube([-w-.006,0,0],[w+.006,0,0],r*.64,r*.64,red,14,coat,0,true);
  m.tube([-w-.012,0,0],[w+.012,0,0],r*.42,r*.42,bright,12,metal,0,true);
  m.tube([-w-.018,0,0],[w+.018,0,0],r*.16,r*.16,iron,8,metal,0,true);
  // Subtle lug bolts so wheel rotation reads clearly while driving.
  for(let k=0;k<5;k++){
    const a=k*Math.PI*2/5;
    const uy=Math.cos(a)*r*.28,uz=Math.sin(a)*r*.28;
    m.box(w+.016,uy,uz,.016,.024,.024,dark);
    m.box(-w-.016,uy,uz,.016,.024,.024,dark);
  }
  return m.mesh(mat,true);
}

function steeringWheelMesh(mat){
  const m=new Batch();
  const r=.185,segs=16;
  for(let k=0;k<segs;k++){
    const a0=k*Math.PI*2/segs,a1=(k+1)*Math.PI*2/segs;
    m.tube([Math.cos(a0)*r,Math.sin(a0)*r,0],[Math.cos(a1)*r,Math.sin(a1)*r,0],.019,.019,dark,6,rubber);
  }
  m.cyl(0,0,0,.048,.034,iron,10,.048,metal);
  // Three spokes
  for(const ang of [Math.PI,0,-Math.PI/2]){
    m.tube([0,0,0],[Math.cos(ang)*r,Math.sin(ang)*r,0],.012,.012,steel,6,metal);
  }
  // Yellow horn button center
  m.box(0,0,.02,.042,.042,.016,yellow,coat);
  return m.mesh(mat,false);
}

function buildBody(mat){
  const m=new Batch();
  const halfW=.82;

  // Underbody chassis rail & floor pan
  m.box(0,.36,-.02,1.42,.12,3.16,dark);
  // Front & rear chrome bumpers
  m.box(0,.44,-1.72,1.68,.16,.14,bright,metal);
  m.box(0,.44,1.68,1.68,.16,.16,bright,metal);
  // Bumper guards
  for(const j of sides){
    m.box(j*.56,.46,-1.78,.09,.22,.06,dark);
    m.box(j*.56,.46,1.76,.09,.22,.06,dark);
  }

  // Front hood & nose (-Z is forward)
  m.box(0,.78,-1.36,1.60,.58,.68,red,coat);
  m.box(0,1.08,-1.32,1.54,.06,.62,yellow,coat);
  // Front grille & chrome trim
  m.box(0,.72,-1.71,.96,.30,.04,dark);
  for(let k=-2;k<=2;k++){
    m.box(0,.72+k*.055,-1.73,.92,.02,.02,bright,metal);
  }
  // Glowing warm headlights & amber turn signals
  for(const j of sides){
    m.cyl(j*.62,.80,-1.70,.10,.05,0xfff3c4,12,.10,glow);
    m.box(j*.62,.62,-1.71,.15,.06,.04,0xffa620,glow);
  }

  // Cab lower sides (left & right doors) and floor
  m.box(0,.44,-.86,1.56,.06,.96,dark);
  for(const j of sides){
    m.box(j*halfW,.78,-.82,.07,.62,.92,red,coat);
    m.box(j*(halfW+.01),.84,-.82,.06,.14,.92,yellow,coat);
    // Side wing mirrors
    m.tube([j*halfW,1.24,-1.04],[j*(halfW+.18),1.26,-1.08],.012,.012,steel,5,metal);
    m.box(j*(halfW+.19),1.26,-1.09,.04,.16,.10,bright,metal);
    // Door handles
    m.box(j*(halfW+.04),.96,-.62,.03,.035,.12,bright,metal);
  }
  // Cab A-pillars & windshield header (kept slim so 1st-person view is wide and clear)
  for(const j of sides){
    m.tube([j*(halfW-.02),1.08,-1.14],[j*(halfW-.04),1.82,-.92],.032,.032,red,6,coat);
    m.tube([j*(halfW-.02),1.08,-.36],[j*(halfW-.02),1.86,-.36],.038,.038,red,6,coat);
  }
  m.box(0,1.86,-.64,1.62,.10,.62,cream,coat);
  m.box(0,1.82,-.95,1.58,.06,.06,red,coat);

  // Dashboard & cab interior console (visible in 1st-person!)
  m.box(0,1.02,-1.06,1.52,.22,.28,dark);
  m.box(0,1.14,-1.08,1.50,.04,.26,darkRed,coat);
  // Speedometer & gauge binnacle in front of driver (-X = left-hand drive)
  m.box(-.38,1.18,-1.08,.34,.12,.14,dark);
  m.box(-.38,1.18,-1.00,.26,.07,.02,0x223038);
  m.box(-.44,1.18,-0.985,.06,.04,.01,0xffcf40,glow);
  m.box(-.32,1.18,-0.985,.06,.04,.01,0x58e28c,glow);
  // Steering column shaft
  m.tube([-.38,1.02,-1.12],[-.38,1.16,-.96],.028,.028,iron,8,metal);
  // Driver & passenger seats
  for(const j of [-.38,.38]){
    m.box(j,.74,-.64,.44,.12,.42,darkRed);
    m.box(j,1.04,-.45,.42,.54,.10,darkRed);
  }

  // Rear food-truck kitchen box (z = -0.34 .. +1.62)
  const boxZ=.64,boxLen=1.96;
  // Front bulkhead behind cab
  m.box(0,1.16,-.34,1.64,1.44,.08,red,coat);
  // Left wall (-X, solid with bright yellow stripe & decorative side panel)
  m.box(-halfW,1.16,boxZ,.07,1.44,boxLen,red,coat);
  m.box(-halfW-.012,.86,boxZ,.05,.18,boxLen+.02,yellow,coat);
  m.box(-halfW-.012,1.50,boxZ,.05,.44,1.42,cream,coat);
  m.box(-halfW-.018,1.50,boxZ,.04,.34,1.32,yellow,coat);
  // Right wall (+X, serving window recess + stainless counter + striped awning)
  m.box(halfW,.72,boxZ,.07,.58,boxLen,red,coat);
  m.box(halfW+.012,.86,boxZ,.05,.16,boxLen+.02,yellow,coat);
  m.box(halfW,1.72,boxZ,.07,.32,boxLen,red,coat);
  m.box(halfW,1.30,-.14,.07,.62,.40,red,coat);
  m.box(halfW,1.30,1.42,.07,.62,.40,red,coat);
  // Serving window dark recessed interior & warm counter light
  m.box(halfW-.08,1.30,.64,.12,.56,1.16,0x3f3c36);
  m.box(halfW+.10,1.02,.64,.22,.04,1.22,steel,metal);
  // Condiment bottles on the truck's serving sill
  for(const [bz,col] of [[.26,mustard],[.38,ketchup],[.50,relish]]){
    m.cyl(halfW+.12,1.12,bz,.028,.15,col,8,.024,coat,false);
  }
  // Striped red-and-yellow fold-out serving awning on +X
  for(let k=0;k<6;k++){
    const az=.06+k*.21;
    const col=k%2?yellow:red;
    m.quad(
      [halfW+.02,1.78,az],[halfW+.02,1.78,az+.21],
      [halfW+.48,1.62,az+.21],[halfW+.48,1.62,az],col,coat
    );
    m.quad(
      [halfW+.48,1.62,az],[halfW+.48,1.62,az+.21],
      [halfW+.48,1.52,az+.21],[halfW+.48,1.52,az],col,coat
    );
  }

  // Rear doors (+Z) with taillights, rear windows & yellow stripe
  m.box(0,1.16,1.62,1.64,1.44,.07,red,coat);
  m.box(0,.86,1.635,1.66,.18,.04,yellow,coat);
  m.box(0,1.16,1.645,.03,1.36,.02,dark);
  for(const j of sides){
    m.box(j*.38,1.44,1.645,.46,.36,.03,glass,pane);
    m.box(j*.66,.64,1.65,.18,.09,.04,0xff2820,glow);
    m.box(j*.66,.74,1.65,.18,.05,.04,0xffa820,glow);
  }
  // Roof slab over the kitchen box
  m.box(0,1.90,boxZ,1.68,.09,boxLen+.04,cream,coat);

  // === GIANT ROOFTOP HOT DOG SCULPTURE ===
  // Two stainless mounting cradles
  for(const cz of [.05,1.12]){
    m.box(0,2.04,cz,.52,.20,.08,steel,metal);
  }
  // Toasted golden bun (left & right split loaves + lower base)
  m.tube([-.17,2.24,-.22],[-.17,2.24,1.38],.18,.18,bun,12,0,0,true);
  m.tube([.17,2.24,-.22],[.17,2.24,1.38],.18,.18,bun,12,0,0,true);
  m.box(0,2.14,.58,.44,.16,1.54,bunShade);
  // Plump glossy frankfurter nestled in the bun and extending past both ends
  m.tube([0,2.38,-.44],[0,2.38,1.58],.155,.155,frank,14,coat,0,true);
  // Iconic wavy yellow mustard squiggle along the entire top of the hot dog
  const waves=14;
  for(let k=0;k<waves;k++){
    const z0=-.28+k*(1.68/waves),z1=-.28+(k+1)*(1.68/waves);
    const x0=Math.sin(k*Math.PI*.85)*.085,x1=Math.sin((k+1)*Math.PI*.85)*.085;
    m.tube([x0,2.545,z0],[x1,2.545,z1],.028,.028,mustard,7,coat,0,true);
  }

  // === ROOFTOP PA HORN SPEAKERS (front cab roof, angled out) ===
  m.cyl(0,2.02,-.66,.03,.24,steel,8,.03,metal);
  for(const j of sides){
    m.box(j*.18,2.14,-.66,.12,.10,.14,dark);
    m.tube([j*.18,2.14,-.70],[j*.32,2.20,-.96],.048,.145,cream,12,coat,0,false);
    m.tube([j*.20,2.145,-.76],[j*.31,2.195,-.94],.03,.065,dark,8);
  }
  // Glowing amber audio-on beacon light on speaker mount
  m.cyl(0,2.18,-.66,.04,.07,0xffaa24,8,.035,glow);

  // Wheel well arches (dark recessed trim)
  for(const j of sides)for(const wz of [-1.05,.92]){
    m.box(j*(halfW-.06),.52,wz,.16,.38,.78,dark);
  }

  return m.mesh(mat,true);
}

function buildDriver(mat){
  const m=new Batch();
  // Cheerful vendor driver seated at left-hand steering wheel (-0.38, y, -0.62)
  m.box(-.38,1.08,-.60,.36,.44,.22,red,coat);
  m.box(-.38,1.06,-.72,.28,.34,.04,capWhite);
  m.cyl(-.38,1.44,-.62,.12,.22,skin,10,.11);
  // Classic vendor cap
  m.cyl(-.38,1.56,-.62,.13,.07,red,10,.12,coat);
  m.box(-.38,1.52,-.74,.20,.025,.12,yellow,coat);
  // Arms reaching forward to the steering wheel
  for(const j of sides){
    m.tube([-.38+j*.18,1.22,-.62],[-.38+j*.15,1.15,-.94],.045,.038,capWhite,7);
  }
  return m.mesh(mat,true);
}

export class HotdogVehicle{
  constructor(scene,world,light){
    this.world=world;
    this.mat=finish(light);
    this.group=new T.Group();
    this.group.name='Hotdog truck';
    this.group.visible=true;

    this.body=buildBody(this.mat);
    this.driver=buildDriver(this.mat);
    this.group.add(this.body,this.driver);

    this.steerWheel=steeringWheelMesh(this.mat);
    this.steerWheel.position.set(-.38,1.16,-.95);
    this.steerWheel.rotation.x=-.42;
    this.group.add(this.steerWheel);

    this.wheels=[];
    this.frontPivots=[];
    const positions=[
      [-.82,.34,-1.05,true],
      [.82,.34,-1.05,true],
      [-.82,.34,.92,false],
      [.82,.34,.92,false],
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

    const y=world?world.floor(HOTDOG_SPAWN.x,HOTDOG_SPAWN.z):5.42;
    this.pose={x:HOTDOG_SPAWN.x,y,z:HOTDOG_SPAWN.z,yaw:HOTDOG_SPAWN.yaw};
    this.occupiedBy=null;
    this.steerAngle=0;
    this.spinAngle=0;
    this.group.position.set(this.pose.x,this.pose.y,this.pose.z);
    this.group.rotation.set(0,-this.pose.yaw*RAD,0);
    scene.add(this.group);
  }
  // Sync with any remote driver in the room/server so there is strictly
  // one Hot Dog Truck per server.
  syncRemote(peers,serverState){
    this.occupiedBy=null;
    if(peers){
      for(const peer of peers){
        if(peer&&!peer.interior&&peer.mode==='hotdog'){
          this.occupiedBy=peer.id||peer.peer||'remote';
          const y=Number.isFinite(peer.y)?peer.y:(this.world?this.world.floor(peer.x,peer.z):this.pose.y);
          this.pose={x:peer.x,y,z:peer.z,yaw:peer.yaw};
          return;
        }
      }
    }
    if(serverState&&Array.isArray(serverState)&&serverState.length===5){
      const [driverId,cx,cz,cy,cyaw]=serverState;
      this.pose={x:cx*.01,y:cy*.01,z:cz*.01,yaw:cyaw*.1};
      if(driverId)this.occupiedBy=driverId;
    }
  }
  near(state,radius=4.0){
    if(!state||state.mode!=='walk'||this.occupiedBy)return false;
    return dist(state.x,state.z,this.pose.x,this.pose.z)<=radius;
  }
  update(player,dt,hide=false,peers=null,serverState=null){
    const s=player.state;
    const driving=s.mode==='hotdog';
    if(driving){
      this.occupiedBy='local';
      this.pose={x:s.x,y:s.foot,z:s.z,yaw:s.yaw};
    }else{
      this.syncRemote(peers,serverState);
    }
    if(hide){
      this.group.visible=false;
      return;
    }
    this.group.visible=true;
    this.group.position.set(this.pose.x,this.pose.y,this.pose.z);
    this.group.rotation.set(0,-this.pose.yaw*RAD,0);

    // Show driver when someone is driving in 3rd-person; hide in 1st-person or when parked empty.
    this.driver.visible=!!this.occupiedBy&&!(driving&&player.hotdogView==='first');

    const targetSteer=driving?-player.turn*.42:0;
    this.steerAngle=mix(this.steerAngle,targetSteer,1-Math.exp(-dt*10));
    this.steerWheel.rotation.z=this.steerAngle*2.4;
    for(const p of this.frontPivots)p.rotation.y=this.steerAngle;

    if(driving){
      this.spinAngle=-(player.hotdogTravel||0)/.34;
    }
    for(const w of this.wheels)w.rotation.x=this.spinAngle;
  }
  sourcePosition(){
    return this.pose;
  }
}
