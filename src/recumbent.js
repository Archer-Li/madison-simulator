import * as T from 'three';
import {clothSwatch,textiles} from './cockpit-fabric.js';
import {Batch,vec,plus,unit,cross,shade,rgb} from './mesh.js';
import {PI,TAU,mix,clamp,wrap} from './geo.js';
import {material,common,relief} from './light.js';

// First-person recumbent bicycle cockpit: reclined aero boom, front crankset,
// rotating pedals, seamless 2-bone skinned muscular legs (quads, knees, calves),
// and clearly visible athletic cycling shoes/feet pumping in front of the rider.
const chrome=1,brass=2,paint=3,anodized=4,rubber=6,satin=7,knurled=8;
const shorts=10,tread=12,spoke=13,skin=18,sock=19,shoe=20;

const silver=0xdadcda,nickel=0xbfc4c5,black=0x262629,dark=0x343538,red=0x9b1823;
const skinTone=0xd4966e,shortColor=0x232a36,sockColor=0xf3efe6,shoeColor=0xf7f4ee;

function rod(m,a,b,r,tint,id=chrome,n=10){
  m.tube(a,b,r,r,tint,n,id,1,true)
}
function connect(m,first,n,i,j){
  if(i&&j){
    const k=first+i*(n+1)+j;
    m.idx.push(k-n-2,k-n-1,k,k-n-2,k,k-1)
  }
}
function reverseFaces(m,start){
  const {idx}=m;
  for(let i=start;i<idx.length;i+=3){
    const a=idx[i+1];idx[i+1]=idx[i+2];idx[i+2]=a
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
function bolt(m,p,axis,r){
  const end=f=>plus(p,axis,f*r);
  rod(m,end(-.16),end(.13),r*1.31,0x4f504c,anodized,10);
  rod(m,end(.08),end(.48),r,silver,satin,10);
  rod(m,end(.47),end(.55),r*.52,0x242322,anodized,6)
}

const gauss=(x,c,w)=>{const d=(x-c)/w;return Math.exp(-d*d)};
const pos=x=>Math.max(0,x);
const smooth=(a,b,x)=>{const t=clamp((x-a)/(b-a));return t*t*(3-2*t)};

// Continuous, seamless muscular leg mesh (one piece from hip -> quads -> knee
// -> gastrocnemius calves -> ankle sock). Stored as rest-pose ring profiles in
// local bone coordinates so updateLegMesh() smoothly skins across the knee with
// zero seam or end-cap artifacts.
const L1=.64,L2=.60,LEG_RINGS=48,LEG_SEGS=28;
function createLegData(s){
  const rings=[];
  const cols=[],uvs=[],tiles=[],idx=[];
  for(let i=0;i<=LEG_RINGS;i++){
    const u=i/LEG_RINGS; // 0 = hip, 0.5 = knee, 1.0 = ankle
    const isThigh=u<=.5;
    const tT=clamp(u/.5);       // 0..1 along thigh
    const tS=clamp((u-.5)/.5);  // 0..1 along shin
    // Smooth skinning weight: 0 = 100% thigh bone, 1 = 100% shin bone.
    const wShin=smooth(.445,.555,u);
    const zThigh=u<=.5?u*2*L1:L1+(u-.5)*2*L2;
    const zShin=(u-.5)*2*L2;

    const ringPts=[];
    for(let j=0;j<=LEG_SEGS;j++){
      const a=TAU*(j%LEG_SEGS)/LEG_SEGS;
      const out=s*Math.sin(a),up=Math.cos(a),inSide=-out;

      let rx,ry,bulge=0,yOff=0,groove=0,muscleHi=0;
      if(isThigh){
        rx=mix(.088,.049,tT**1.12);
        ry=mix(.092,.051,tT**1.15);
        // Sculpted athletic quadriceps:
        // 1) Rectus femoris: prominent central top quad belly.
        const rf=gauss(tT,.50,.25)*pos(up)**2.1;
        // 2) Vastus lateralis: sweeping outer quad bulge.
        const vl=gauss(tT,.52,.26)*pos(out)**1.65*(.45+.55*pos(up+.25));
        // 3) Vastus medialis (VMO teardrop): bold inner bulge above the knee.
        const vmo=gauss(tT,.79,.115)*pos(inSide)**1.55*pos(up+.4);
        // 4) Hamstring fullness underneath.
        const ham=gauss(tT,.42,.24)*pos(-up)**1.6;
        // 5) Crisp inter-muscular separation grooves between RF, VL & VMO.
        const gLat=gauss(tT,.58,.22)*gauss(out,.50,.15)*pos(up+.15);
        const gMed=gauss(tT,.67,.19)*gauss(inSide,.44,.15)*pos(up+.2);
        // 6) Patella (kneecap) and femoral condyles near knee.
        const pat=gauss(tT,.97,.075)*pos(up)**2.2;
        const condyle=gauss(tT,.96,.07)*Math.abs(out)**2.4;

        bulge=.025*rf+.029*vl+.023*vmo+.014*ham+.011*pat+.005*condyle-.0085*gLat-.008*gMed;
        yOff=.007*rf-.004*ham+.004*pat;
        groove=gLat+gMed;
        muscleHi=.85*rf+.9*vl+1.0*vmo+.5*pat
      }else{
        rx=mix(.049,.033,tS**1.04);
        ry=mix(.051,.035,tS**1.04);
        // Sculpted athletic lower leg:
        // 1) Twin-headed gastrocnemius calf bellies (visible on both sides of the shin!).
        const gMed=gauss(tS,.36,.15)*pos(inSide+.35)**1.55*pos(-up+.55);
        const gLat=gauss(tS,.30,.14)*pos(out+.35)**1.55*pos(-up+.55);
        // 2) Sharp central diamond cleft between medial & lateral calf heads.
        const cleft=gauss(tS,.35,.13)*gauss(out,0,.17)*pos(-up);
        // 3) Chiseled tibialis anterior ridge along outer-front shin.
        const tib=gauss(tS,.38,.19)*gauss(out,.46,.22)*pos(up+.2);
        // 4) Sharp shinbone (tibia) crest & inner shin valley.
        const shinCrest=gauss(tS,.44,.28)*gauss(out,-.06,.13)*pos(up);
        const shinGroove=gauss(tS,.40,.20)*gauss(out,.22,.11)*pos(up+.1);
        // 5) Soleus & Achilles taper down into ankle malleoli.
        const soleus=gauss(tS,.58,.13)*(pos(out)**1.5+pos(inSide)**1.5)*.55*pos(-up+.45);
        const achilles=gauss(tS,.78,.14)*gauss(out,0,.20)*pos(-up);
        const malleolus=gauss(tS,.93,.045)*Math.abs(out)**2.5;
        // Smooth transition from patella at tS=0.
        const patFade=gauss(tS,0,.075)*pos(up)**2.2;

        bulge=.025*gMed+.023*gLat+.014*tib+.005*shinCrest+.011*soleus+.005*achilles
          +.004*malleolus+.010*patFade-.008*cleft-.0055*shinGroove;
        yOff=-.007*(gMed+gLat)*.5+.005*tib+.003*patFade;
        groove=cleft+shinGroove;
        muscleHi=.95*gMed+.9*gLat+.8*tib+.45*shinCrest
      }

      const rBase=1/Math.hypot(Math.sin(a)/rx,Math.cos(a)/ry);
      let r=rBase+bulge;

      // Upper thigh wears dark athletic cycling shorts with UW crimson hem band.
      const isShort=u<.21;
      const isBand=u>=.185&&u<.21;
      // Lower ankle wears crisp white athletic sock with crimson racing stripe.
      const isSock=u>=.885;
      const isStripe=u>=.905&&u<.928;
      if(isShort)r+=.0035;
      if(isSock)r+=.0022;

      const lx=Math.sin(a)*r;
      const ly=Math.cos(a)*r+yOff;
      ringPts.push([lx,ly]);

      const id=isShort?shorts:isSock?sock:skin;
      const tint=isBand||isStripe?red:isShort?shortColor:isSock?sockColor:skinTone;
      let tone=1;
      if(id===skin){
        // Deepen muscular grooves & brighten sunlit muscle bellies for chiseled definition.
        tone=.93+.12*muscleHi-.22*groove;
        // Subtle shadow just below shorts hem and just above sock cuff.
        tone*=.86+.14*clamp((u-.21)/.035);
        tone*=.90+.10*clamp((.885-u)/.03)
      }else if(id===sock){
        tone=.96+.04*Math.cos(a*16)
      }else if(isBand){
        tone=.94+.06*up
      }
      const c=shade(tint,tone);
      cols.push(c[0],c[1],c[2]);
      uvs.push(isShort?(j/LEG_SEGS)*240:j/LEG_SEGS,isShort?u*520:u*2);
      tiles.push(id);

      if(i&&j){
        const p=i*(LEG_SEGS+1)+j;
        idx.push(p-LEG_SEGS-2,p-LEG_SEGS-1,p,p-LEG_SEGS-2,p,p-1)
      }
    }
    rings.push({wShin,zThigh,zShin,pts:ringPts})
  }

  const vCount=(LEG_RINGS+1)*(LEG_SEGS+1);
  const posArr=new Float32Array(vCount*3);
  const normArr=new Float32Array(vCount*3);
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.BufferAttribute(posArr,3));
  g.setAttribute('normal',new T.BufferAttribute(normArr,3));
  g.setAttribute('uv',new T.Float32BufferAttribute(uvs,2));
  g.setAttribute('tint',new T.Float32BufferAttribute(cols,3));
  g.setAttribute('tile',new T.Float32BufferAttribute(tiles,1));
  g.setIndex(idx);
  return {geometry:g,rings,posArr,normArr}
}

// Compute orthonormal basis (X=right, Y=up, Z=along bone) for a bone segment.
const _up=new T.Vector3(0,1,0);
function boneBasis(a,b,outX,outY,outZ){
  outZ.subVectors(b,a).normalize();
  outX.crossVectors(_up,outZ);
  if(outX.lengthSq()<1e-6)outX.set(1,0,0);
  else outX.normalize();
  outY.crossVectors(outZ,outX).normalize()
}

const _tx=new T.Vector3(),_ty=new T.Vector3(),_tz=new T.Vector3();
const _sx=new T.Vector3(),_sy=new T.Vector3(),_sz=new T.Vector3();
function updateLegMesh(data,hip,knee,ankle){
  boneBasis(hip,knee,_tx,_ty,_tz);
  boneBasis(knee,ankle,_sx,_sy,_sz);
  const {rings,posArr,normArr,geometry}=data;
  const stride=LEG_SEGS+1;

  for(let i=0;i<=LEG_RINGS;i++){
    const {wShin,zThigh,zShin,pts}=rings[i];
    const wThigh=1-wShin;
    const rowOff=i*stride;
    for(let j=0;j<=LEG_SEGS;j++){
      const [lx,ly]=pts[j];
      // Transform local ring point by thigh bone and shin bone, then blend cleanly.
      const px0=hip.x+_tx.x*lx+_ty.x*ly+_tz.x*zThigh;
      const py0=hip.y+_tx.y*lx+_ty.y*ly+_tz.y*zThigh;
      const pz0=hip.z+_tx.z*lx+_ty.z*ly+_tz.z*zThigh;

      const px1=knee.x+_sx.x*lx+_sy.x*ly+_sz.x*zShin;
      const py1=knee.y+_sx.y*lx+_sy.y*ly+_sz.y*zShin;
      const pz1=knee.z+_sx.z*lx+_sy.z*ly+_sz.z*zShin;

      const k=(rowOff+j)*3;
      posArr[k]=px0*wThigh+px1*wShin;
      posArr[k+1]=py0*wThigh+py1*wShin;
      posArr[k+2]=pz0*wThigh+pz1*wShin
    }
  }

  // Smooth vertex normals from neighboring deformed ring vertices.
  for(let i=0;i<=LEG_RINGS;i++){
    const i0=Math.max(0,i-1)*stride,i1=Math.min(LEG_RINGS,i+1)*stride,row=i*stride;
    for(let j=0;j<=LEG_SEGS;j++){
      const jL=(j+LEG_SEGS-1)%LEG_SEGS,jR=(j+1)%LEG_SEGS;
      const kL=(row+jL)*3,kR=(row+jR)*3,kB=(i0+j)*3,kF=(i1+j)*3;
      const sx=posArr[kR]-posArr[kL],sy=posArr[kR+1]-posArr[kL+1],sz=posArr[kR+2]-posArr[kL+2];
      const ax=posArr[kF]-posArr[kB],ay=posArr[kF+1]-posArr[kB+1],az=posArr[kF+2]-posArr[kB+2];
      let nx=sy*az-sz*ay,ny=sz*ax-sx*az,nz=sx*ay-sy*ax;
      const inv=1/(Math.hypot(nx,ny,nz)||1);
      const k=(row+j)*3;
      normArr[k]=nx*inv;normArr[k+1]=ny*inv;normArr[k+2]=nz*inv
    }
  }
  geometry.attributes.position.needsUpdate=true;
  geometry.attributes.normal.needsUpdate=true;
  geometry.computeBoundingSphere()
}

// Crisp athletic cycling shoe / foot built in local ankle space:
// +Y points toward the toes (upward on recumbent pedals),
// -Z presses against the pedal (sole), +Z faces back toward the rider (instep & laces).
function buildFoot(s){
  const m=new Batch(),n=24,steps=20;
  const first=m.tile.length,positions=[],colors=[],uvs=[],tiles=[];
  for(let i=0;i<=steps;i++){
    const t=i/steps;
    const y=-.060+t*.285;
    // Anatomically shaped forefoot: wider across the ball, contoured at the toes.
    const w=t<.14?mix(.036,.044,t/.14):t<.66?mix(.044,.054,(t-.14)/.52):mix(.054,.016,((t-.66)/.34)**1.35);
    const hTop=t<.22?mix(.036,.058,t/.22):t<.72?mix(.058,.034,(t-.22)/.50):mix(.034,.011,((t-.72)/.28)**1.2);
    const hSole=.018;
    const skew=-s*.007*Math.sin(t*PI);
    const endCap=t<.05?Math.sin(t/.05*PI*.5):t>.95?Math.cos((t-.95)/.05*PI*.5):1;
    for(let j=0;j<n;j++){
      const a=TAU*j/n;
      const sx=Math.sin(a),cz=Math.cos(a);
      const isSole=cz<-.36;
      const z=cz>=0?cz*hTop*endCap:Math.max(-hSole,cz*.032)*endCap;
      const x=(sx*w+skew)*endCap;
      // Crisp white/cream cycling shoe with UW crimson racing stripes & heel accent.
      const isStripe=!isSole&&t>.20&&t<.76&&Math.abs(sx)>.64&&cz>-.15&&cz<.62;
      const isHeelAccent=!isSole&&t<.16&&cz>-.2;
      const isToeAccent=!isSole&&t>.86&&cz>.15;
      const id=isSole?rubber:shoe;
      const tint=isSole?black:isStripe||isHeelAccent?red:isToeAccent?0xdad5cc:shoeColor;
      const tone=isSole?.95:.93+.07*cz;
      positions.push([x,y,z]);colors.push(shade(tint,tone));uvs.push([j/n,t]);tiles.push(id)
    }
  }
  const count=steps+1;
  for(let i=0;i<count;i++)for(let j=0;j<=n;j++){
    const col=j%n,k=i*n+col;
    const pL=positions[i*n+(col+n-1)%n],pR=positions[i*n+(col+1)%n];
    const pB=positions[i>0?k-n:k],pF=positions[i+1<count?k+n:k];
    const side=vec(pL,pR),axis=vec(pB,pF);
    const normal=unit(cross(side,axis));
    m.v(positions[k],normal,colors[k],j<n?uvs[k][0]:1,uvs[k][1],tiles[k]);
    if(i&&j){
      const p=first+i*(n+1)+j;
      m.idx.push(p-n-2,p-n-1,p,p-n-2,p,p-1)
    }
  }
  // Dual crimson-accented racing straps + metallic BOA dial across the instep (facing rider).
  for(const [sy,arch,tint] of [[.048,.050,red],[.110,.040,0x33363e]]){
    sweep(m,[[-.048,sy,.002],[-.032,sy,arch],[0,sy,arch+.007],[.032,sy,arch],[.048,sy,.002]],
      .0075,tint,anodized,10,8);
    // Silver BOA dial on the outer edge of each strap.
    rod(m,[s*.040,sy,arch-.006],[s*.046,sy,arch+.004],.0085,silver,satin,10)
  }
  // White/crimson ankle collar padding around the sock opening.
  m.ring(0,-.006,.024,.039,.0085,red,18,6,'xz');
  // Cleat block under the ball of the foot (clips into the pedal).
  m.box(0,.115,-.024,.054,.058,.014,dark,anodized);
  return m.geometry()
}

// Main recumbent aero boom, bottom bracket shell, derailleur post, chainline,
// and low-profile under-seat side control grips.
const BB=[0,-.295,-1.22];
function buildFrame(){
  const m=new Batch();
  // Main aerodynamic UW-crimson boom from under the seat forward to the BB.
  sweep(m,[[0,-.66,.12],[0,-.58,-.22],[0,-.49,-.56],[0,-.40,-.88],[0,-.315,-1.14],BB],
    t=>.030-.004*t,red,paint,22,16);
  // Chrome boom-extension clamp collar.
  rod(m,[0,-.432,-.77],[0,-.412,-.84],.0325,nickel,chrome,16);
  bolt(m,[.031,-.422,-.805],[1,0,0],.006);
  // Bottom bracket shell (horizontal cylinder at the front tip).
  rod(m,[-.062,BB[1],BB[2]],[.062,BB[1],BB[2]],.025,dark,anodized,18);
  rod(m,[-.067,BB[1],BB[2]],[-.060,BB[1],BB[2]],.027,silver,chrome,16);
  rod(m,[.060,BB[1],BB[2]],[.067,BB[1],BB[2]],.027,silver,chrome,16);
  // Front derailleur mast rising slightly above the BB.
  rod(m,[0,BB[1]+.01,BB[2]+.02],[0,BB[1]+.135,BB[2]+.045],.012,red,paint,12);
  m.box(.022,BB[1]+.095,BB[2]+.032,.040,.022,.032,silver,satin);
  // Head tube & fork crown under the boom.
  rod(m,[0,-.39,-.86],[0,-.53,-.90],.023,red,paint,14);
  rod(m,[0,-.395,-.862],[0,-.375,-.856],.026,nickel,chrome,14);
  // Upper and lower chain tubes running cleanly along the right side of the boom.
  rod(m,[.048,BB[1]+.105,BB[2]],[.052,-.48,-.12],.0040,black,rubber,8);
  rod(m,[.048,BB[1]-.105,BB[2]],[.052,-.61,-.12],.0040,black,rubber,8);
  // Subtle under-seat side grips at the lower-left/right corners of the cockpit.
  for(const s of [-1,1]){
    sweep(m,[[s*.17,-.59,-.22],[s*.32,-.54,-.26],[s*.41,-.46,-.34],[s*.43,-.39,-.40]],
      .0115,nickel,chrome,12,10);
    rod(m,[s*.43,-.39,-.40],[s*.44,-.33,-.46],.017,black,rubber,14);
    rod(m,[s*.44,-.33,-.46],[s*.443,-.315,-.475],.0145,silver,satin,12);
    rod(m,[s*.42,-.36,-.44],[s*.40,-.31,-.49],.0052,silver,satin,8)
  }
  return m.geometry()
}

// Front 20" wheel (visible beneath the boom when looking down).
const WHEEL=[0,-.70,-.96];
function buildFrontWheel(){
  const m=new Batch(),y=0,z=0,index=m.idx.length;
  let first=m.tile.length;
  m.ring(0,y,z,.255,.020,0x1e1e21,40,8,'zy');
  m.tile.fill(tread,first);
  first=m.tile.length;
  m.ring(0,y,z,.234,.008,0xb0b2b2,34,5,'zy');
  m.tile.fill(satin,first);
  reverseFaces(m,index);
  rod(m,[-.048,y,z],[.048,y,z],.018,nickel,chrome,12);
  for(let i=0;i<20;i++){
    const a=TAU*i/20;
    m.tube([(i%2-.5)*.058,y,z],[0,y+.232*Math.sin(a),z+.232*Math.cos(a)],.0012,.0012,0x9f9fa1,3,spoke)
  }
  return m.geometry()
}

// Rotating front crankset (large 56T aero chainring + twin forged crank arms).
const CRANK_R=.152;
function buildCrankset(){
  const m=new Batch();
  rod(m,[-.095,0,0],[.095,0,0],.012,silver,chrome,12);
  const cx=.052,index=m.idx.length;
  const first=m.tile.length;
  m.ring(cx,0,0,.114,.008,0x35373c,44,6,'zy');
  m.tile.fill(anodized,first);
  const teethStart=m.tile.length;
  m.ring(cx,0,0,.122,.004,silver,44,4,'zy');
  m.tile.fill(chrome,teethStart);
  reverseFaces(m,index);
  for(let i=0;i<5;i++){
    const a=TAU*i/5;
    rod(m,[cx,0,0],[cx,.108*Math.sin(a),.108*Math.cos(a)],.009,0x2e3035,anodized,8);
    bolt(m,[cx+.006,.092*Math.sin(a),.092*Math.cos(a)],[1,0,0],.0055)
  }
  for(const [s,dir] of [[-1,1],[1,-1]]){
    const x=s*.088;
    rod(m,[x,0,0],[x,dir*CRANK_R,0],.0125,silver,satin,10);
    bolt(m,[x+s*.011,0,0],[s,0,0],.009);
    rod(m,[x,dir*CRANK_R,0],[x+s*.085,dir*CRANK_R,0],.0065,nickel,chrome,8)
  }
  return m.geometry()
}

// Platform/clipless racing pedal.
function buildPedal(){
  const m=new Batch();
  m.box(0,0,0,.096,.086,.020,0x2b2d31,anodized);
  m.box(0,0,0,.100,.022,.022,silver,satin);
  for(const dx of [-.036,.036])for(const dy of [-.032,.032]){
    m.box(dx,dy,.012,.006,.006,.006,silver,knurled)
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
  vec3 road=mix(vec3(.191,.159,.124),vec3(.736,.697,.629),.75*sh+.19*noise.r);
  road*=.831+.197*noise.b;
  vec3 band=mix(road,vec3(.084,.091,.104),smoothstep(-.493,-.072,t));
  float top=.048+.2*noise.g+.166*(1.-sh);
  vec3 trees=mix(vec3(.108,.101,.08),vec3(.735,.372,.094),smoothstep(.389,.759,noise.r));
  band=mix(band,trees,smoothstep(-.034,.061,t));
  float softness=.017+satin*.104;
  return mix(band,sky,smoothstep(top-softness,top+softness,t));
}
void main(){
  float id=floor(part+.5);
  vec3 n=normalize(vNormal),view=normalize(-vPosition),albedo=vTint;
  vec2 uv=vUv;
  vec3 pos=rider+toWorld(vPosition)-vec3(0.,.206,0.);
  float sh=visibility(pos,toWorld(n));
  float ao=1.,wear=.0;
  if(id==18.){
    // Athletic muscular skin: subtle pore texture + warm subsurface wrap +
    // athletic specular highlight that accentuates the sculpted quad & calf ridges.
    vec3 pore=tex(31.,uv*vec2(2.6,5.2)).rgb;
    float micro=(pore.r-.5)*.04+(pore.g-.5)*.025;
    albedo*=1.+micro;
    n=surfaceNormal(vPosition,n,pore.r,.00009);
  }else if(id==10.){
    clothSurface(10.,n,albedo,ao,wear);
  }else if(id==19.){
    float rib=cos(uv.x*113.097)*.05;
    albedo*=.96+rib;
    n=surfaceNormal(vPosition,n,rib,.00025);
  }else if(id==20.){
    vec3 mesh=tex(31.,uv*vec2(4.2,6.4)).rgb;
    albedo*=.94+.10*mesh.r;
    n=surfaceNormal(vPosition,n,mesh.g,.00018);
  }else if(id==1.||id==2.||id==7.||id==8.){
    vec3 grain=tex(31.,uv*vec2(.973,3.91)).rgb;
    float ridge=id==8.?sin(113.0973*uv.x):0.;
    wear=.378*grain.r+.321*grain.g+.227*grain.b;
    n=surfaceNormal(vPosition,n,wear+.376*ridge,id==8.?.0004:id==7.?.00015:.00008);
    albedo*=.94+.109*wear+.119*ridge;
  }else if(id==12.){
    float t=uv.x*76.+sin(uv.y*12.5664)*.18;
    float knurl=sin(6.283185*t)*(1.-smoothstep(.15,.72,fwidth(t)));
    albedo*=.90+.18*knurl;
    n=surfaceNormal(vPosition,n,knurl,.00025);
  }else{
    float fleck=tex(31.,uv*vec2(1.7,3.7)).r;
    albedo*=.92+.14*fleck;
    n=surfaceNormal(vPosition,n,fleck,.00012);
  }

  vec3 N=toWorld(n),r=reflect(-toWorld(view),N);
  float facing=sat(dot(view,n));
  float fres=pow(1.-facing,4.);
  float a=sat(dot(sun,r));
  float softness=id==7.?.78:id==2.?.52:id==1.?.15:.42;
  vec3 c=lit(albedo,N,sh),tint=mix(vec3(1.,.89,.756),vec3(1.075,.805,.549),lowSun());

  if(id==18.){
    float wrapLight=sat((dot(N,sun)+.45)/1.45);
    c+=albedo*vec3(.22,.08,.045)*wrapLight*(.45+.55*sh);
    c+=tint*(.22*pow(a,26.)*sh+.09*fres*(.5+.5*n.y));
  }else if(id==1.||id==2.||id==7.||id==8.){
    vec3 env=reflected(r,sh,softness);
    float smoothness=1.-softness;
    float glint=.189*pow(a,17.)+.843*pow(a,101.+348.*smoothness);
    vec3 metal=albedo*(.049+env*1.116);
    c=mix(c,metal,.93-.28*softness);
    c+=tint*(glint*sh+fres*.12);
  }else if(id==3.){
    vec3 env=reflected(r,sh,.26);
    c=mix(c,env,.12+.46*fres)+tint*sh*.72*pow(a,120.);
  }else if(id==10.){
    float reflectedSky=.63+.37*n.y;
    c+=vec3(.67,.76,.84)*(.019+.13*fres)*reflectedSky;
    c+=tint*wear*sh*(.22*pow(a,23.)+.11*pow(a,6.));
  }else if(id==20.){
    c+=tint*sh*.16*pow(a,34.)+vec3(.88,.90,.95)*.07*fres;
  }else if(id==4.){
    vec3 env=reflected(r,sh,.72);
    c+=env*(.07+.20*fres)+tint*sh*.15*pow(a,80.);
  }else{
    c+=vec3(.91,.91,.97)*(.04*pow(a,30.)+.065*fres);
  }
  c*=ao;
  c/=1.+max(vec3(0.),c-.87)*.87;
  gl_FragColor=vec4(c,1.);
}`;

// Analytical 2-bone IK in 3D: given hip, ankle, thigh length L1 and shin length L2,
// compute the knee joint bent upward (+Y) with slight outward athletic splay.
const _dir=new T.Vector3(),_side=new T.Vector3(),_bend=new T.Vector3();
function solveKnee(hip,ankle,s,out){
  _dir.subVectors(ankle,hip);
  const d=clamp(_dir.length(),Math.abs(L1-L2)+.02,L1+L2-.008);
  _dir.normalize();
  const alongDist=(L1*L1-L2*L2+d*d)/(2*d);
  const height=Math.sqrt(Math.max(0,L1*L1-alongDist*alongDist));
  _side.crossVectors(_dir,_up).normalize();
  _bend.crossVectors(_side,_dir).normalize();
  if(_bend.y<0)_bend.negate();
  _bend.x+=s*.14;
  _bend.normalize();
  out.copy(hip).addScaledVector(_dir,alongDist).addScaledVector(_bend,height);
  return out
}

export class Recumbent{
  constructor(light){
    this.scene=new T.Scene();
    this.cam=new T.PerspectiveCamera(56,1,.03,4);
    const u={
      ...light.u,
      swatch:{value:clothSwatch()},
      direction:{value:new T.Vector2()},
      rider:{value:new T.Vector3()}
    };
    this.mat=material(u,vertex,fragment,{side:T.FrontSide});
    this.root=new T.Group();
    this.scene.add(this.root);

    this.frame=new T.Mesh(buildFrame(),this.mat);
    this.root.add(this.frame);

    this.wheelPivot=new T.Group();
    this.wheelPivot.position.set(...WHEEL);
    this.wheel=new T.Mesh(buildFrontWheel(),this.mat);
    this.wheelPivot.add(this.wheel);
    this.root.add(this.wheelPivot);

    this.crank=new T.Mesh(buildCrankset(),this.mat);
    this.crank.position.set(...BB);
    this.root.add(this.crank);

    this.pedals=[-1,1].map(()=>{
      const p=new T.Mesh(buildPedal(),this.mat);
      this.root.add(p);return p
    });

    this.legs=[-1,1].map(s=>{
      const data=createLegData(s);
      const mesh=new T.Mesh(data.geometry,this.mat);
      const foot=new T.Mesh(buildFoot(s),this.mat);
      this.root.add(mesh,foot);
      return {s,data,mesh,foot,hip:new T.Vector3(s*.165,-.52,-.02),ankle:new T.Vector3(),knee:new T.Vector3()}
    });

    this.raising=this.turn=this.grade=this.speed=this.phase=0;
    this.lastYaw=null
  }
  updatePose(crankAngle,steer,rolling){
    this.crank.rotation.x=crankAngle;
    this.wheelPivot.rotation.y=steer;
    this.wheel.rotation.x=-rolling;

    for(let i=0;i<2;i++){
      const leg=this.legs[i],s=leg.s;
      const a=crankAngle+(i===0?0:PI);
      const py=BB[1]+CRANK_R*Math.cos(a);
      const pz=BB[2]+CRANK_R*Math.sin(a);
      const px=s*.148;
      // Natural recumbent foot pitch keeps the upper shoe & toes clearly visible.
      const footPitch=.18+.15*Math.sin(a-.5);
      const pedal=this.pedals[i];
      pedal.position.set(px,py,pz);
      pedal.rotation.set(footPitch,0,0);

      // Ball of foot sits on the pedal; ankle lies slightly below/behind the spindle.
      const cp=Math.cos(footPitch),sp=Math.sin(footPitch);
      const offY=.115*cp+.028*sp;
      const offZ=.115*sp-.028*cp;
      leg.ankle.set(px,py-offY,pz-offZ);

      solveKnee(leg.hip,leg.ankle,s,leg.knee);
      updateLegMesh(leg.data,leg.hip,leg.knee,leg.ankle);
      leg.foot.position.copy(leg.ankle);
      leg.foot.rotation.set(footPitch,0,0)
    }
  }
  render(renderer,cam,p,dt,photo,reduced){
    const up=p.state.mode==='recumbent'&&!photo;
    this.raising=mix(this.raising,up?1:0,reduced?1:1-Math.exp(-12*dt));
    if(photo||this.raising<.01){
      this.lastYaw=null;this.speed=this.grade=this.turn=0;
      return
    }
    const {state,distance=0}=p,aspect=cam.aspect,narrow=clamp(1.04-aspect);
    const u=this.mat.uniforms,yaw=state.yaw*PI/180;
    const c=Math.cos(yaw),s=Math.sin(yaw);
    const speed=p.speed||0,orientation=this.lastYaw===null||dt===0;
    let input=p.turn||0;
    if(!orientation&&speed>.38){
      const mouse=clamp(wrap(yaw-this.lastYaw)/(1.728*dt),-1,1);
      input=mix(input,mouse,.82)
    }
    this.lastYaw=yaw;
    const gain=1-Math.exp(-13*dt),damping=orientation?1:gain;
    this.turn=reduced?0:mix(this.turn,input,damping);
    const turn=this.turn,riding=clamp(speed/14);
    this.speed=speed;

    let grade=0;
    if(p.world&&speed>.06&&!reduced){
      const {x,z,foot}=state,w=p.world;
      const front=w.floor(x+.65*s,z-.65*c),rear=w.floor(x-.55*s,z+.55*c);
      if(Math.abs(front-foot)<.22&&Math.abs(rear-foot)<.22)grade=clamp((front-rear)/1.2,-.14,.14)
    }
    this.grade=reduced?0:mix(this.grade,grade,damping*.77);

    if(!reduced){
      const cadence=speed>.15?Math.min(11.5,1.8+speed*.38):0;
      this.phase=(this.phase+cadence*dt)%TAU
    }
    const crankAngle=distance>0&&this.phase===0?(distance*.85)%TAU:(this.phase+.65)%TAU;
    const steer=-turn*clamp(1.1/(speed+2.2),.06,.22);
    const rolling=reduced?0:(distance/.255)%TAU;
    this.updatePose(crankAngle,steer,rolling);

    const bob=reduced?0:p.bob||0;
    const rumble=bob*riding*(.0012*Math.cos(distance*9.2)+.0007*Math.sin(distance*13.1));
    const bank=-.095*turn*riding;
    const pitch=(state.pitch??-3)+3;
    this.cam.aspect=aspect;
    this.cam.fov=56+(reduced?0:clamp(speed-3,0,22)*.26);
    this.cam.rotation.x=this.raising*clamp(pitch*.0115-.55*this.grade,-.45+.16*narrow,.48);
    this.cam.updateProjectionMatrix();

    const horizontal=clamp(aspect/(1.48-.20*narrow),.32,1);
    const body=clamp(horizontal+.09,.50,1);
    const low=-.01-.62*(1-this.raising)-.025*narrow+rumble;
    this.root.position.set(0,low-.14*(1-body),-.10*narrow-.45*(1-body));
    this.root.rotation.set(.006*bob,steer*.18,bank,'YXZ');
    this.root.scale.set(horizontal,body,body);

    u.direction.value.set(c,s);
    u.rider.value.copy(cam.position);
    const clear=renderer.autoClear;renderer.autoClear=false;
    renderer.clearDepth();renderer.render(this.scene,this.cam);renderer.autoClear=clear
  }
}
