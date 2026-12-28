import {
  Armchair, Landmark, Trees, Sailboat, Castle, BookOpen, FlaskConical, Bell,
  Telescope, Flower2, Waves, TreePine, Coffee, Trophy, Camera, BusFront, ArrowRight, LocateFixed,
  Check, Navigation, X, Plus, Minus, Route, Footprints, Bike, Gauge, Maximize, List,
  Map as MapIcon, Link2, createElement,
} from 'lucide';
import { Grid, RAD, TAU, clamp, dist, closest, inPolygon } from './geo.js';
import { PLACES } from './places.js';
import { bridgeBlocked, bridgeExit } from './park-bridge.js';
import { nearOverpass } from './overpasses.js';
import './atlas.css';

const icons = {
  Armchair, Landmark, Trees, Sailboat, Castle, BookOpen, FlaskConical, Bell,
  Telescope, Flower2, Waves, TreePine, Coffee, Trophy, Camera, BusFront,
};
const distance = (a,b) => dist(a.x,a.z,b.x,b.z);
const angle = (a,b) => (360 + Math.atan2(b.x-a.x, a.z-b.z)/RAD) % 360;
const meters = n => n < 1000 ? `${Math.round(n)} m` : `${(n/1000).toFixed(1)} km`;

// Build the OSM path graph on demand. Shared coordinates are intersections.
// Break long segments into shorter edges to allow joining a path mid-block.
const weight = {
  // path, arterial, side street, service, cycle, crossing, steps, rail, trail
  walk: [1, 1.55, 1.35, 1.25, 1, 1, 1.07, Infinity, 1],
  bike: [1.24, 1.4, 1.12, 1.2, 1, 1.15, 6, Infinity, 1.45],
  recumbent: [1.24, 1.4, 1.12, 1.2, 1, 1.15, 6, Infinity, 1.45],
  kayak: [1, 1.55, 1.35, 1.25, 1, 1, 1.07, Infinity, 1],
};

class Queue {
  heap = [];
  push(node, cost, score) {
    const h=this.heap;
    let i=h.length;
    while (i) {
      const parent=(i-1)>>1;
      if (h[parent].score <= score) break;
      h[i]=h[parent];
      i=parent;
    }
    h[i]={node,cost,score};
  }
  pop() {
    const h=this.heap, min=h[0], end=h.pop();
    if (h.length) {
      let i=0;
      while (2*i+1<h.length) {
        let child=i*2+1;
        if (child+1<h.length && h[child+1].score<h[child].score) child++;
        if (h[child].score>=end.score) break;
        h[i]=h[child];
        i=child;
      }
      h[i]=end;
    }
    return min;
  }
}

class Paths {
  constructor(world) {
    this.world=world;
    this.grid=new Grid(18);
    const nodes=new Map();
    const at=(x,z)=>{
      const id=Math.round(x*10)+Math.round(z*10)*65536;
      if (!nodes.has(id)) {
        const node={x,z,edges:[]};
        nodes.set(id,node);
        this.grid.insert(node,x,z);
      }
      return nodes.get(id);
    };
    const add=(type,p)=>{
      let a=at(p[0],p[1]);
      const elevated=world.overhead?.has(p);
      for (let i=2; i<p.length; i+=2) {
        const x=p[i-2],z=p[i-1],dx=p[i]-x,dz=p[i+1]-z;
        const n=Math.ceil(Math.hypot(dx,dz)/9);
        for (let j=1;j<=n;j++) {
          const b=at(x+dx*j/n,z+dz*j/n);
          if (a===b) continue;
          // Enter a bridge by its mapped approach instead of snapping to
          // its projection from a road or path that passes underneath.
          if(elevated)a.raised=b.raised=true;
          const edge={a,b,type,length:distance(a,b),clear:null};
          a.edges.push(edge);
          b.edges.push(edge);
          a=b;
        }
      }
    };
    for (const [k,,,,p] of world.roads) {
      // The Park Street bridge reaches a second-floor door. Keep this
      // elevated dead end out of the street-level routing graph.
      if (k===7 || k===0 && p.length===4 && p[0]===-28.5 && p[1]===254.6 && p[2]===-78.6) continue;
      add(k,p);
    }
    // Extend the footways onto the permanent deck and optional swim platform.
    add(0,[145.8,5.9,144.6,3,145.1,-18,145.5,-36,147.8,-36.8]);
    if(world.summerPiers)add(0,[49.2,7.2,49.26,4.8,56.82,-33.6,63,-32.4]);
    add(0,[49.2,7.2,45.2,5.8,45.2,2.49]);
    // Cross the open aisle between Terrace tables.
    add(0,[34.2,3.9,37.8,5,37.8,16,41.4,18,41.4,21,40.2,22.5]);
  }
  clear(a,b) {
    // Raised abutments have square corners. A line can clip just a few
    // centimeters of one when departing the sidewalk on a bicycle.
    const bridge=Math.max(a.x,b.x)>-82 && Math.min(a.x,b.x)<-26 &&
      Math.max(a.z,b.z)>243 && Math.min(a.z,b.z)<260;
    const nearWall=bridge && bridgeBlocked(a.x,a.z,.331);
    const radius=nearWall && bridgeBlocked(a.x,a.z,.302) ? .219 : .302;
    const length=distance(a,b),n=Math.ceil(length/(bridge?.047:.49));
    // Shortcuts to a nearby road must also respect the embankment and
    // railings. Mapped bridge edges already connect at the correct level.
    const cut=!a.edges&&(nearOverpass(a.x,a.z)||nearOverpass(b.x,b.z));
    let last=cut?this.world.floor(a.x,a.z):0;
    for (let i=1;i<=n;i++) {
      const t=i/n;
      const x=a.x+(b.x-a.x)*t,z=a.z+(b.z-a.z)*t;
      if (this.world.collide(x,z,.385)) return false;
      if(cut){
        const g=this.world.floor(x,z);
        if(Math.abs(g-last)>.233||bridgeBlocked(x,z,.331,last))return false;
        last=g;
      }
      // Anyone touching a wall can still turn and walk away from it.
      if (bridge && bridgeBlocked(x,z,nearWall?Math.min(.331,radius+length*t*.32):.331)) return false;
    }
    return true;
  }
  entrances(p) {
    // Lawns, plazas and trails can be well away from the nearest path node.
    const found=new Map();
    for (const r of [15,42,100,190]) {
      const nearby=[...this.grid.near(p.x,p.z,r)].filter(q=>distance(p,q)<r);
      nearby.sort((a,b)=>distance(p,a)-distance(p,b));
      for (const q of nearby) {
        if (q.raised || !this.clear(p,q)) continue;
        found.set(q,distance(p,q)*1.3);
        if (found.size>=16) break;
      }
      if (found.size>=3) break;
    }
    return found;
  }
  // A rider can stop on an unmapped pier or between rows of Terrace tables.
  // Search locally for a connection when no visible vertex reaches the goal.
  reconnect(start,costs,via,push) {
    const step=distance(start,PLACES[0])<60 ? .82 : 1.42;
    const todo=[{i:0,j:0,point:start,cost:0}];
    const seen=new Set([0]);
    let best=Infinity;
    for (let ix=0;ix<todo.length && ix<3800;ix++) {
      const {i,j,point,cost}=todo[ix];
      if (cost>best+4) continue;
      if (i%2===0 && j%2===0) {
        for (const q of this.grid.near(point.x,point.z,7)) {
          if (q.raised || costs.has(q) || distance(q,point)>7 || !this.clear(point,q)) continue;
          const total=cost+distance(point,q);
          push(q,total*1.3,point);
          best=Math.min(best,total);
        }
      }
      for (let u=i-1;u<=i+1;u++) for (let v=j-1;v<=j+1;v++) {
        const key=u+65536*v;
        if (seen.has(key)) continue;
        seen.add(key);
        const q={x:start.x+u*step,z:start.z+v*step};
        if (!this.clear(point,q)) continue;
        via.set(q,point);
        todo.push({i:u,j:v,point:q,cost:cost+distance(point,q)});
      }
    }
  }
  find(start,end,mode) {
    if (distance(start,end)<34 && this.clear(start,end)) return [start,end];
    const last=this.entrances(end);
    const costs=new Map(), via=new Map(), open=new Queue();
    const push=(p,cost,from)=>{
      if (cost>=(costs.get(p)??Infinity)) return;
      costs.set(p,cost);
      via.set(p,from);
      open.push(p,cost,cost+distance(p,end)*1.08);
    };
    for (const [p,cost] of this.entrances(start)) push(p,cost,start);
    let best=Infinity, goal,attempt=0;
    while (true) {
      if (!open.heap.length) {
        if (goal || attempt++>=2) break;
        this.reconnect(start,costs,via,push);
        if (!open.heap.length) break;
      }
      const {node:p,cost,score}=open.pop();
      if (score>=best) break;
      if (cost>costs.get(p)) continue;
      if (last.has(p) && cost+last.get(p)<best) {
        best=cost+last.get(p);
        goal=p;
      }
      for (const edge of p.edges) {
        const q=edge.a===p ? edge.b : edge.a;
        const next=cost+edge.length*weight[mode][edge.type];
        if (next>=(costs.get(q)??Infinity)) continue;
        // Trees, building entrances and unmapped furniture can obstruct edges.
        if (edge.clear??=this.clear(edge.a,edge.b)) push(q,next,p);
      }
    }
    if (!goal) return [];
    const path=[end];
    while (goal!==start) {
      path.push(goal);
      goal=via.get(goal);
    }
    path.push(start);
    return path.reverse();
  }
}

// Basemap. Both views use the very same polygons, decks, roads and individual
// trees as the 3D world. The cache moves under a stationary north-up viewport.
const surfaces = [
  '#cfdfad', '#eee8d5', '#e0dacb', '#f0c7a9', '#eadcc1',
  '#b3cf90', '#a0c294', '#bad491', '#efd39e', '#f2d8ae',
];
const crowns = ['#8fb879','#90b583','#9cb685','#bdc078','#deae65','#c58652'];
const roofs = ['#dbad93','#dcab8e','#cf9a7f','#d89f83','#e0b59c'];
function trace(ctx,p) {
  ctx.moveTo(p[0],p[1]);
  for (let i=2;i<p.length;i+=2) ctx.lineTo(p[i],p[i+1]);
}
function polygon(ctx,rings,fill) {
  ctx.beginPath();
  for (const p of rings) { trace(ctx,p); ctx.closePath(); }
  ctx.fillStyle=fill;
  ctx.fill('evenodd');
}
function stroke(ctx,color,width) {
  ctx.lineWidth=width;
  ctx.strokeStyle=color;
  ctx.stroke();
}
function disk(ctx,x,y,r,fill) {
  ctx.beginPath(); ctx.arc(x,y,r,0,TAU);
  ctx.fillStyle=fill; ctx.fill();
}
function water(ctx,world,k,x,z,w,h) {
  // Draw a series of light bands along the true lakeshore.
  polygon(ctx,world.shore,'#91c5d6');
  ctx.save();
  ctx.clip('evenodd');
  const u=clamp(1/k,.65,2.5);
  for (const [width,color] of [[70,'#9acbd9'],[39,'#a7d3db'],[18,'#bddfe0'],[6,'#d7eae0']]) {
    stroke(ctx,color,width*u);
  }
  // Fine contour lines and short ripples in the water.
  stroke(ctx,'#fffae6aa',2.7*u);
  const dx=53*u,dz=28*u;
  ctx.beginPath();
  for (let i=Math.floor((x-w/2)/dx);i<(x+w/2)/dx;i++) {
    for (let j=Math.floor((z-h/2)/dz);j<Math.min((z+h/2)/dz,1);j++) {
      const sx=dx*(i+Math.sin(i*5+j*3)*.28);
      const sz=dz*(j+Math.cos(j*8-i)*.26);
      const r=(4+Math.cos(i+j*3)*1.8)*u;
      ctx.moveTo(sx-r,sz);
      ctx.quadraticCurveTo(sx-r/2,sz+u,sx,sz);
      ctx.quadraticCurveTo(sx+r/2,sz+u,sx+r,sz);
    }
  }
  stroke(ctx,'#ebf8f7a0',.95/k);
  ctx.restore();
  for (let i=1;i<world.water.length;i++) polygon(ctx,world.water[i],'#a6cfd8');
}
function drawGround(ctx,world,x,z,w,h,k,mini) {
  const near=key=>world[key+'Grid'].near(x,z,Math.max(w,h)*.5+9);
  ctx.lineJoin='round'; ctx.lineCap='round';
  ctx.fillStyle='#e2e5c5'; ctx.fillRect(x-w/2,z-h/2,w,h);
  const areas=[...near('areas')].sort((a,b)=>a[0]-b[0]);
  for (const [code,rings] of areas) polygon(ctx,rings,surfaces[code]);
  if (z<h/2+380) water(ctx,world,k,x,z,w,h);

  // Deciduous crowns follow the same irregular distribution as the scene.
  // Subsample dense clusters at low zoom to retain readable paths.
  for (const t of near('trees')) {
    const [a,b,height,pine]=t;
    if (Math.abs(a-x)>w/2+7 || Math.abs(b-z)>h/2+7 || (k<.36 && t.id%2)) continue;
    const r=clamp(height*.24,1.9,4.7);
    const color=pine?'#6b9f75':crowns[t.id%crowns.length];
    if (k>.8) disk(ctx,a+.45,b+.7,r,'#704f2629');
    disk(ctx,a,b,r,color);
  }
  const roads=[...near('roads')];
  // Wide cream streets with a fine casing, then narrower walks and trails.
  for (let pass=0;pass<3;pass++) {
    for (const [kind,width,,,p] of roads) {
      const street=kind>=1 && kind<=3;
      if (street===(pass===2) || (k<.29 && !street && kind!==4 && kind!==7)) continue;
      ctx.beginPath(); trace(ctx,p);
      if (pass===0) stroke(ctx,'#c3bca6',width+1.15/k);
      else if (pass===1) stroke(ctx,kind===3?'#faf5e5':'#fffdf4',width);
      else if (kind===7) {
        stroke(ctx,'#aa9e8d',2.25);
        ctx.setLineDash([2,3]); stroke(ctx,'#faf4df',1.15); ctx.setLineDash([]);
      } else if (kind===4) {
        stroke(ctx,'#8caa81',width+1.1/k); stroke(ctx,'#fff7d5',width);
      } else {
        stroke(ctx,kind===8?'#f6e8c2':'#fffcf0',Math.max(width,.86/k));
      }
    }
  }
  for (const rings of near('piers')) {
    polygon(ctx,rings,'#ead3a7'); stroke(ctx,'#af9278',.58/k);
  }

  for (const b of near('buildings')) {
    if (Math.abs(b.x-x)>w/2+b.r || Math.abs(b.z-z)>h/2+b.r || b.r*k<1.6) continue;
    const [id,name,type,,height,,rings,material]=b;
    const focus=type==='stadium' || material==='brick' || /Memorial Union|Armory and Gymnasium|Bascom Hall/.test(name);
    const color=focus?'#c77b5f':name?roofs[Math.abs(id)%roofs.length]:'#dcc1a8';
    if (k>.29 || b.r>12) {
      const shade=clamp(.11*height,.7,3.8)+.5/k;
      ctx.translate(.6*shade,shade);
      polygon(ctx,rings,'#764f3538');
      ctx.translate(-.6*shade,-shade);
    }
    polygon(ctx,rings,color);
    if (k>.38 || b.r>25) stroke(ctx,'#986a5266',.82/k);
    if (k>1.4 && b.r>8) {
      ctx.save(); ctx.clip('evenodd');
      stroke(ctx,'#fff1cd78',3.1/k); ctx.restore();
    }
  }

  // Outside the explorable rectangle, lightly veil the unplayable edge.
  const a=world.minX,b=world.minZ,c=world.maxX,d=world.maxZ;
  ctx.beginPath(); ctx.rect(x-w/2,z-h/2,w,h); ctx.rect(a,b,c-a,d-b);
  ctx.fillStyle='#fff7e799'; ctx.fill('evenodd');
  if (!mini) {
    ctx.beginPath(); ctx.rect(a,b,c-a,d-b);
    ctx.setLineDash([6/k,6/k]); stroke(ctx,'#67584159',1/k); ctx.setLineDash([]);
    if (k>.45) streetLabels(ctx,roads,x,z,w,h,k);
  }
}
function streetLabels(ctx,roads,x,z,w,h,k) {
  ctx.save();
  ctx.font=`600 ${11/k}px "DM Sans Variable",sans-serif`;
  ctx.textBaseline='middle'; ctx.textAlign='center';
  ctx.fillStyle='#83775e'; ctx.strokeStyle='#fffdf4'; ctx.lineWidth=2.8/k;
  const spans=new Map();
  for (let [kind,,,name,p] of roads) {
    if (!name || !(kind===1 || (kind===2 && k>.95) || kind===4)) continue;
    if (name.includes('Path') && k<1.15) continue;
    for (let i=0;i+3<p.length;i+=2) {
      const a=p[i], b=p[i+1], dx=p[i+2]-a, dz=p[i+3]-b;
      const u=a+dx/2,v=b+dz/2,length=Math.hypot(dx,dz);
      if (Math.abs(u-x)>w/2 || Math.abs(v-z)>h/2 || length*k<52) continue;
      if (length>(spans.get(name)?.length || 0)) spans.set(name,{length,u,v,dx,dz});
    }
  }
  const used=[];
  for (const [name,{u,v,dx,dz,length}] of spans) {
    const label=name.replace('North ','N ').replace('West ','W ')
      .replace(' Avenue',' Ave').replace(' Street',' St').replace(' Drive',' Dr');
    const width=ctx.measureText(label).width;
    if (length<width*.72 || used.some(([a,b])=>dist(u,v,a,b)*k<110)) continue;
    used.push([u,v]);
    ctx.save(); ctx.translate(u,v); ctx.rotate(Math.atan(dz/(dx || .001)));
    ctx.strokeText(label,0,0); ctx.fillText(label,0,0); ctx.restore();
  }
  ctx.restore();
}

function setup(canvas,w,h,dpr) {
  w=Math.round(w*dpr); h=Math.round(h*dpr);
  if (canvas.width!==w || canvas.height!==h) {
    canvas.width=w; canvas.height=h;
  }
  const ctx=canvas.getContext('2d',{alpha:false});
  ctx.setTransform(dpr,0,0,dpr,0,0);
  return ctx;
}

class Background {
  constructor(world,mini) {
    this.world=world;
    this.mini=mini;
    this.canvas=document.createElement('canvas');
    this.k=0;
  }
  paint(ctx,x,z,w,h,k,dpr,zooming=false) {
    const r=this.k ? k/this.k : 1;
    const dx=(this.x-x)*k,dz=(this.z-z)*k;
    if (!this.k || (!zooming && k!==this.k) || dpr!==this.dpr ||
      Math.abs(dx)+w/2>this.w*r/2 || Math.abs(dz)+h/2>this.h*r/2) {
      const pad=Math.round((this.mini ? w*.24 : Math.min(145,Math.min(w,h)*.25))*dpr)/dpr;
      this.w=w+2*pad; this.h=h+2*pad;
      this.x=x; this.z=z; this.k=k; this.dpr=dpr;
      const base=setup(this.canvas,this.w,this.h,dpr);
      base.translate(this.w/2,this.h/2);
      base.scale(k,k);
      base.translate(-x,-z);
      drawGround(base,this.world,x,z,this.w/k,this.h/k,k,this.mini);
    }
    const width=this.w*k/this.k, height=this.h*k/this.k;
    ctx.drawImage(this.canvas,(w-width)/2+(this.x-x)*k,(h-height)/2+(this.z-z)*k,width,height);
  }
}


function player(ctx,x,y,yaw,scale=1) {
  ctx.save();
  ctx.translate(x,y); ctx.rotate(yaw*RAD); ctx.scale(scale,scale);
  const view=ctx.createRadialGradient(0,0,4,0,0,43);
  view.addColorStop(0,'#ba183367'); view.addColorStop(1,'#ba183300');
  ctx.fillStyle=view;
  ctx.beginPath(); ctx.moveTo(0,0); ctx.arc(0,0,43,-2.21,-.93);
  ctx.fill();
  ctx.lineJoin='round';
  ctx.shadowColor='#37231882'; ctx.shadowBlur=5; ctx.shadowOffsetY=2;
  ctx.beginPath(); trace(ctx,[0,-13,9,10,0,6,-9,10]); ctx.closePath();
  stroke(ctx,'#fffdf5',5.1);
  ctx.shadowColor='transparent';
  ctx.fillStyle='#bd172e'; ctx.fill();
  ctx.restore();
}
function routeLine(ctx,path,pos,k,mini) {
  if (!path?.length) return;
  ctx.save(); ctx.lineJoin='round'; ctx.lineCap='round';
  ctx.beginPath();
  for (const [x,z] of path) ctx.lineTo(pos.x+x*k,pos.y+z*k);
  stroke(ctx,'#fffdf1',mini?5.7:7.4);
  stroke(ctx,'#b51f31',mini?2.8:3.9);
  ctx.restore();
}
const glyphs=new Map();
function glyph(icon) {
  if (!glyphs.has(icon)) {
    const path=new Path2D();
    for (const [type,a] of icons[icon]) {
      if (type==='path') path.addPath(new Path2D(a.d));
      else if (type==='circle') {
        path.moveTo(+a.cx + +a.r,+a.cy);
        path.arc(+a.cx,+a.cy,+a.r,0,TAU);
      }
    }
    glyphs.set(icon,path);
  }
  return glyphs.get(icon);
}
function miniMarker(ctx,place,x,y,r,active,visited) {
  ctx.save(); ctx.translate(x,y);
  ctx.shadowColor='#42240850'; ctx.shadowBlur=3; ctx.shadowOffsetY=1;
  disk(ctx,0,0,r+1.5,'#fffdf4'); ctx.shadowColor='transparent';
  disk(ctx,0,0,r,active?'#b51f31':visited?'#346854':'#403a31');
  ctx.scale(r/17,r/17); ctx.translate(-12,-12);
  ctx.lineWidth=2.2; ctx.lineCap='round'; ctx.lineJoin='round';
  ctx.strokeStyle='#fffdf4'; ctx.stroke(glyph(place.icon));
  ctx.restore();
}
function miniMap(canvas,base,state,s,dpr,path) {
  const ctx=setup(canvas,s,s,dpr), r=s/2, k=s/209;
  const {x,z,yaw,visited,target}=state;
  base.paint(ctx,x,z,s,s,k,dpr);
  routeLine(ctx,path,{x:r-x*k,y:r-z*k},k,true);
  const shown=[];
  const small=s<135;
  const factor=small ? .84 : 1;
  for (const place of PLACES) {
    const active=place.id===target?.id;
    let dx=(place.x-x)*k, dy=(place.z-z)*k;
    let d=Math.hypot(dx,dy);
    const maxR=r-13*factor;
    if (active && d>maxR && path?.length) {
      // Follow the visible route to the map boundary.
      for (const [a,b] of path) {
        dx=(a-x)*k; dy=(b-z)*k; d=Math.hypot(dx,dy);
        if (d>=maxR) break;
      }
    }
    if (d<21*factor || (!active && d>r-3)) continue;
    const a=r+dx*Math.min(1,maxR/d), b=r+dy*Math.min(1,maxR/d);
    if (Math.hypot(a-r,b-12*factor)<17*factor) continue;
    if (!active && shown.some(([u,v])=>dist(a,b,u,v)<19*factor)) continue;
    shown.push([a,b]);
    miniMarker(ctx,place,a,b,(active?10:8.8)*factor,active,visited.has(place.id));
  }
  player(ctx,r,r,yaw,factor);
  disk(ctx,r,12*factor,9.85*factor,'#fffdf3ee');
  disk(ctx,r,12*factor,8.6*factor,'#2a3831');
  ctx.textAlign='center'; ctx.textBaseline='middle';
  ctx.font=`800 ${10.4*factor}px "DM Sans Variable",sans-serif`;
  ctx.fillStyle='#fffdf4'; ctx.fillText('N',r,12.8*factor);
}

function icon(node,size=18) {
  return createElement(node,{width:size,height:size,'stroke-width':1.8,'aria-hidden':'true'}).outerHTML;
}
function button(action,label,node,size=19) {
  return `<button type="button" class="atlas-button" data-action="${action}" aria-label="${label}" title="${label}">${icon(node,size)}</button>`;
}
function layout() {
  return `
    <aside class="atlas-side" aria-label="Campus landmarks">
      <div class="atlas-heading">
        <div class="atlas-overline">${icon(MapIcon,16)} UW–Madison</div>
        <h2 id="atlas-title">Campus map</h2>
        <div class="atlas-stat"><span>Landmarks</span><span data-key="visited"></span></div>
        <div class="atlas-track" aria-hidden="true">${PLACES.map(()=>'<i></i>').join('')}</div>
        ${button('hide-list','Hide places',X)}
      </div>
      <div class="atlas-list">
        ${PLACES.map(place=>`<button type="button" class="atlas-entry" data-place="${place.id}">
            <span class="atlas-emblem">${icon(icons[place.icon],17)}</span>
            <span>${place.name}</span>
            <span class="atlas-check" title="Visited">${icon(Check,14)}</span>
          </button>`).join('')}
      </div>
    </aside>
    <div class="atlas-stage">
      <canvas class="atlas-map" tabindex="0" aria-label="Interactive campus map. Use the arrow keys to pan, plus and minus to zoom, and 0 to show all landmarks."></canvas>
      <div class="atlas-pins">
        ${PLACES.map(place=>`<button type="button" class="atlas-pin" tabindex="-1" data-pin="${place.id}" aria-label="${place.name}">
          ${icon(icons[place.icon],18)}
          <span class="atlas-pin-check">${icon(Check,10)}</span>
          <span class="atlas-caption">${place.name}</span>
        </button>`).join('')}
      </div>
      <button type="button" class="atlas-places" data-action="list" aria-expanded="false">${icon(List,18)} Places</button>
      <button type="button" class="atlas-back" data-action="close" aria-label="Close map">${icon(X,19)} <span>Close map</span></button>
      <div class="atlas-tools">
        ${button('locate','Center on me',LocateFixed)}
        ${button('fit','Show all landmarks',Maximize,17)}
        <div class="atlas-split">
          ${button('in','Zoom in',Plus)}
          ${button('out','Zoom out',Minus)}
        </div>
      </div>
      <div class="atlas-compass" aria-hidden="true">
        <b>N</b><svg width="26" height="32" viewBox="0 0 26 32" fill="#28382d"><path d="M13 0 21 30 13 24 5 30Z"/><path fill="#fff9ec" d="M13 6 18 25 13 21Z"/></svg>
      </div>
      <div class="atlas-scale" aria-hidden="true"></div>
      <section class="atlas-card" aria-live="polite" hidden>
        ${button('dismiss','Dismiss details',X,17)}
        ${button('link','Copy starting location link',Link2,18)}
        <div class="atlas-distance"></div>
        <input class="atlas-url" readonly aria-label="Starting location link" hidden>
        <h3 tabindex="-1"></h3>
        <p></p>
        <div class="atlas-actions">
          <button type="button" data-action="route"></button>
          <button type="button" data-action="travel">Travel here ${icon(ArrowRight,17)}</button>
        </div>
      </section>
      <div class="atlas-credit">© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap contributors</a></div>
    </div>
  `;
}


export class Atlas {
  constructor(world,{onTravel,onClose,onTarget}={}) {
    Object.assign(this,{world,onTravel,onClose,onTarget});
    this.mini=document.createElement('canvas');
    this.mini.className='atlas-mini';
    this.mini.setAttribute('aria-hidden','true');
    this.miniBase=new Background(world,true);
    this.base=new Background(world,false);
    this.el=document.createElement('div');
    this.el.className='atlas-overlay';
    this.el.hidden=true;
    this.el.setAttribute('role','dialog');
    this.el.setAttribute('aria-modal','true');
    this.el.setAttribute('aria-labelledby','atlas-title');
    this.el.innerHTML=layout();
    document.body.append(this.el);
    const find=selector=>this.el.querySelector(selector);
    this.action=name=>find(`[data-action="${name}"]`);
    this.map=find('.atlas-map');
    this.card=find('.atlas-card');
    this.scale=find('.atlas-scale');
    this.widgets=this.el.querySelectorAll('.atlas-stage > :not(.atlas-map,.atlas-pins)');
    this.pins=PLACES.map(place=>{
      const pin=find(`[data-pin="${place.id}"]`);
      return {place,pin,caption:pin.querySelector('.atlas-caption'),entry:find(`[data-place="${place.id}"]`)};
    });
    this.touch=new Map();
    this.events();
    this.observer=new ResizeObserver(()=>{
      this.miniSize=this.mini.clientWidth;
      this.lastMini=null;
      if (!this.el.hidden) this.resize();
    });
    this.observer.observe(this.mini);
    this.observer.observe(this.map);
    document.fonts?.ready.then(()=>{
      this.base.k=0;
      this.lastMini=null;
      this.request();
    });
  }

  open(state) {
    if (!this.el.hidden) return;
    clearTimeout(this.release);
    this.previousFocus=document.activeElement;
    this.state=state;
    this.el.hidden=false;
    this.selected=state.target??null;
    this.list(false);
    this.status();
    this.draw(state);
    this.detail();
    this.resize(true);
    if (this.selected) this.frameRoute(this.directions?.path);
    this.map.focus({preventScroll:true});
  }
  close() {
    if (this.el.hidden) return;
    this.el.hidden=true;
    this.preview=null;
    this.touch.clear();
    this.map.classList.remove('atlas-panning');
    // Free two large backing surfaces after a quick open/close sequence.
    this.release=setTimeout(()=>{
      this.map.width=this.base.canvas.width=1;
      this.base.k=0;
    },3500);
    this.previousFocus?.focus({preventScroll:true});
    this.onClose?.();
  }

  updateDocks() {
    this.paths=this.preview=this.nav=this.lastMini=null;
    this.base.k=this.miniBase.k=0
  }
  plan(place,state) {
    this.paths??=new Paths(this.world);
    const start={x:state.x,z:state.z};
    const exit=bridgeExit(state,place);
    const route=this.paths.find(exit||start,place,state.mode);
    if(exit?.via&&route.length)route.unshift(...exit.via);
    const nav={goal:place,mode:state.mode,from:start,points:exit?route:route.slice(1),last:start,exit};
    this.advance(state,nav);
    return nav;
  }
  routeTo(place,state) {
    this.nav=null;
    if (!place) return null;
    const p=this.preview;
    this.nav=p?.goal===place && p.mode===state.mode && distance(p.last,state)<.1 ? p : this.plan(place,state);
    return this.progress(state,this.nav);
  }
  progress(state,nav) {
    const {goal,points}=nav;
    const next=points[0]||goal;
    let total=distance(state,next);
    const path=points.length ? [[state.x,state.z]] : [];
    for (let i=0;i<points.length;i++) {
      const p=points[i];
      if (i) total+=distance(points[i-1],p);
      path.push([p.x,p.z]);
    }
    return {distance:total,next:{x:next.x,z:next.z},bearing:angle(state,next),path};
  }
  advance(state,nav) {
    // Look just beyond nearby vertices, without steering through obstacles.
    if(nav.exit){
      if (distance(state,nav.exit)>1.3) {
        nav.last={x:state.x,z:state.z};
        return;
      }
      nav.exit=null;
    }
    const ahead=state.mode==='walk'?7:13;
    const {points}=nav;
    let n=0;
    for (let i=1;i<Math.min(12,points.length);i++) {
      const limit=points[i-1].raised||points[i].raised?1.07:ahead;
      if (distance(state,points[i-1])>limit) break;
      if (this.paths.clear(state,points[i])) n=i;
    }
    if (n) {
      points.splice(0,n);
      nav.from={x:state.x,z:state.z};
    }
    nav.last={x:state.x,z:state.z};
  }
  follow(state) {
    if (!state.target) { this.nav=null; return null; }
    const nav=this.nav;
    if (nav?.goal.id!==state.target.id || nav.mode!==state.mode || !nav.exit && bridgeExit(state))
      return this.routeTo(state.target,state);
    const {points,from,last}=nav;
    const moved=distance(state,last);
    if (moved>.25) {
      // The two levels of a switchback overlap on the map. Track progress
      // on its physical ramp until reaching a street-level junction.
      if(nav.exit?.via&&points.length){
        const exit=bridgeExit(state,nav.goal);
        if(!exit&&distance(state,nav.exit)>19)return this.routeTo(state.target,state);
        points.splice(0,points.indexOf(nav.exit),...(exit?.via||[]));
        nav.from={x:state.x,z:state.z};
      }
      const front=[from.x,from.z];
      for (const p of points.slice(0,12)) front.push(p.x,p.z);
      if ((points.length && closest(front,state.x,state.z).dist>8) || (!points.length && moved>16)) {
        return this.routeTo(state.target,state);
      }
      if (points.length) this.advance(state,nav);
    }
    return this.progress(state,nav);
  }

  draw(state) {
    this.state=state;
    this.directions=this.follow(state);
    const {x,z,yaw,visited,target}=state;
    const dpr=Math.min(window.devicePixelRatio||1,2.5);
    const signature=[x,z,yaw,visited.size,target?.id,state.mode,dpr].join('/');
    if (signature!==this.lastMini) {
      const s=this.miniSize||this.mini.clientWidth;
      if (s>0) {
        miniMap(this.mini,this.miniBase,state,s,dpr,this.directions?.path);
        this.lastMini=signature;
      }
    }
    if (!this.el.hidden && this.lastMap!==signature) {
      this.lastMap=signature;
      this.request();
    }
    return this.directions;
  }
  status() {
    const visited=this.state.visited;
    this.el.querySelector('[data-key="visited"]').textContent=`${visited.size} of ${PLACES.length} visited`;
    this.el.querySelectorAll('.atlas-track i').forEach((bar,i)=>bar.classList.toggle('atlas-done',i<visited.size));
    for (const {place,pin,entry} of this.pins) {
      const done=visited.has(place.id);
      const selected=place===this.selected;
      for (const el of [pin,entry]) {
        el.classList.toggle('atlas-done',done);
        el.classList.toggle('atlas-active',selected);
        el.classList.toggle('atlas-target',place.id===this.state.target?.id);
        el.setAttribute('aria-pressed',String(selected));
      }
      entry.setAttribute('aria-label',place.name+(done?', visited':''));
    }
  }
  detail() {
    const place=this.selected;
    this.preview=null;
    this.previewRoute=null;
    this.card.hidden=!place;
    if (!place) return;
    const state=this.state;
    this.clearLink();
    const target=place.id===state.target?.id;
    const d=distance(place,state);
    const here=d<place.radius;
    if (!here && !target) {
      this.preview=this.plan(place,state);
      this.previewRoute=this.progress(state,this.preview);
    }
    const route=target ? this.directions : this.previewRoute;
    const mode=state.mode==='kayak'?'Kayak':state.mode==='recumbent'?'Recumbent':state.mode==='bike'?'Bike':'Walk';
    const modeIcon=state.mode==='kayak'?Waves:state.mode==='recumbent'?Gauge:state.mode==='bike'?Bike:Footprints;
    const status=here?'You’re here':!route?.path.length ? meters(d)+' away' :
      target ? 'On route · '+meters(route.distance)+' left' : mode+' · '+meters(route.distance);
    this.card.querySelector('h3').textContent=place.name;
    this.card.querySelector('p').textContent=place.note;
    this.card.querySelector('.atlas-distance').innerHTML=`${icon(modeIcon,15)} ${status}`;
    this.action('route').innerHTML=target ? `${icon(X,17)} End route` : `${icon(Route,17)} Set route`;
    if (!here && !target && !route?.path.length) {
      this.action('route').textContent='No clear path';
    }
    this.action('route').disabled=!target && (here || !route?.path.length);
    this.action('travel').innerHTML=d<1 ? `${icon(Navigation,16)} Reset view` : `Travel here ${icon(ArrowRight,17)}`;
  }
  list(show) {
    this.el.classList.toggle('atlas-list-open',show);
    this.action('list').setAttribute('aria-expanded',String(show));
    this.map.parentElement.inert=show;
    if (show) {
      this.el.querySelector('.atlas-entry.atlas-active')?.scrollIntoView({block:'nearest'});
      this.action('hide-list').focus();
    }
  }
  choose(place) {
    this.selected=place;
    this.list(false);
    this.status(); this.detail();
    if (place) {
      this.frameRoute((this.previewRoute || (this.state.target===place && this.directions))?.path);
      const entry=this.pins.find(p=>p.place===place).entry;
      entry.scrollIntoView({block:'nearest'});
      this.card.querySelector('h3').focus({preventScroll:true});
    } else {
      this.map.focus({preventScroll:true});
    }
    this.request();
  }
  resize(reset=false) {
    const w=this.map.clientWidth,h=this.map.clientHeight;
    const changed=w!==this.w || h!==this.h;
    this.w=w; this.h=h;
    if (!this.w || !this.h) return;
    if (this.el.classList.contains('atlas-list-open') && !this.action('list').offsetWidth) this.list(false);
    this.minimum=clamp(Math.min(this.w/1800,(this.h-142)/2530),.1,1);
    if (reset || !this.view) this.overview(false);
    else if (changed && this.selected) this.frameRoute((this.previewRoute||this.directions)?.path);
    else this.request();
  }
  overview(all) {
    const {w,h,state}=this;
    const goals=all?PLACES:PLACES.filter(p=>p.id!=='picnic');
    const x=goals.map(p=>p.x).concat(state.x),z=goals.map(p=>p.z).concat(state.z);
    const a=Math.min(...x), b=Math.min(...z), c=Math.max(...x), d=Math.max(...z);
    const padX=w<680?51:102;
    const top=all?82:Math.min(h*.28,214);
    const bottom=(this.selected?this.card.offsetHeight+44:68);
    const k=Math.max(this.minimum,Math.min((w-2*padX)/(c-a), (h-top-bottom)/(d-b),1.24));
    this.view={
      x:(a+c)/2, z:(b+d)/2+(bottom-top)/(2*k), k,
    };
    if (!all && w<620 && h>w) {
      this.view.k=Math.max(k,h/2110);
      this.view.x=clamp(state.x,-1148+w*.24/this.view.k,110-w*.24/this.view.k);
      this.view.z=-55;
    }
    if (!all && (state.z<-420 || state.x<-1700 || state.target)) {
      this.view.k=Math.max(k,.53);
      this.center(state.target||state);
    }
    this.request();
  }
  frameRoute(path) {
    const {w,h}=this;
    const top=75,bottom=this.card.offsetHeight+78;
    const pad=w<620?55:96;
    const max=clamp(Math.min(w,h)*.0026,.84,1.75);
    if (path?.length) {
      const x=path.map(p=>p[0]),z=path.map(p=>p[1]);
      const a=Math.min(...x),b=Math.min(...z),c=Math.max(...x),d=Math.max(...z);
      const k=Math.min(max,(w-2*pad)/(c-a),(h-top-bottom)/(d-b));
      if (k>=this.minimum) {
        this.view={x:(a+c)/2,z:(b+d)/2+(bottom-top)/(2*k),k};
        this.request();
        return;
      }
    }
    this.view.k=path?.length ? Math.max(.48,this.minimum) : max;
    this.center(this.selected);
  }
  center(point) {
    this.view.x=point.x;
    this.view.z=point.z+(this.selected?this.card.offsetHeight*.48/this.view.k:0);
    this.request();
  }
  zoom(factor,u=this.w/2,v=this.h/2) {
    const t=this.view;
    const k=clamp(t.k*factor,this.minimum,4.2);
    t.x+=(u-this.w/2)*(1/t.k-1/k);
    t.z+=(v-this.h/2)*(1/t.k-1/k);
    t.k=k;
    this.zooming=true;
    clearTimeout(this.timer);
    this.timer=setTimeout(()=>{ this.zooming=false; this.request(); },105);
    this.request();
  }
  request() {
    if (this.el.hidden || this.queued) return;
    this.queued=requestAnimationFrame(()=>{
      this.queued=0;
      if (!this.el.hidden && this.view) this.paint();
    });
  }


  paint() {
    const {state,world,view,w,h}=this;
    const dpr=Math.min(window.devicePixelRatio||1,2,Math.sqrt(2600000/(w*h)));
    const ctx=setup(this.map,w,h,dpr);
    const k=view.k=clamp(view.k,this.minimum,4.2);
    view.x=clamp(view.x,world.minX,world.maxX);
    view.z=clamp(view.z,world.minZ,world.maxZ);
    const pos={x:w/2-view.x*k,y:h/2-view.z*k};
    const sx=pos.x+state.x*k, sy=pos.y+state.z*k;
    this.base.paint(ctx,view.x,view.z,w,h,k,dpr,this.zooming);
    routeLine(ctx,(this.previewRoute || this.directions)?.path,pos,k,false);
    this.markers(ctx,pos,k,sx,sy);
    player(ctx,sx,sy,state.yaw,1.24);
    this.action('in').disabled=k>=4.2;
    this.action('out').disabled=k<=this.minimum;
    const rule=[500,250,200,100,50,25,20,10].find(d=>d*k<104)||10;
    this.scale.style.width=rule*k+'px';
    this.scale.textContent=meters(rule);
  }
  markers(ctx,pos,k,sx,sy) {
    const {w,h}=this;
    const mobile=w<620;
    const pinR=mobile?14:17;
    const points=[[sx,sy]];
    const viewport=this.map.getBoundingClientRect();
    const widgets=[];
    for (const el of this.widgets) {
      const {left,top,right,bottom,width}=el.getBoundingClientRect();
      if (width) widgets.push([
        left-viewport.left-5,top-viewport.top-5,
        right-viewport.left+5,bottom-viewport.top+5,
      ]);
    }
    const occupied=[[sx-18,sy-19,sx+18,sy+19],...widgets];
    const available=(a,b,c,d)=>a>4&&b>4&&c<w-4&&d<h-4 &&
      !occupied.some(([x,y,X,Y])=>a<X && c>x && b<Y && d>y);
    const visible=[];
    for (const item of this.pins) {
      const {place,pin}=item;
      const px=pos.x+place.x*k, py=pos.y+place.z*k;
      pin.hidden=px<0 || py<0 || px>w || py>h ||
        (place!==this.selected && widgets.some(([a,b,c,d])=>px>a && px<c && py>b && py<d));
      if (pin.hidden) continue;
      const inset=pinR+5;
      let x=clamp(px,inset,w-inset),y=clamp(py,inset,h-inset);
      // Slightly displace colliding markers at low zoom, keeping a leader
      // anchored to the true coordinates. Never cover the player.
      const crowded=()=>points.some(([a,b])=>dist(a,b,x,y)<2*pinR+4);
      for (let i=0;i<48 && crowded();i++) {
        const a=i*2.4-2,r=2*pinR+5+Math.floor(i/9)*13;
        x=clamp(px+r*Math.cos(a),inset,w-inset);
        y=clamp(py+r*Math.sin(a),inset,h-inset);
      }
      if (x!==px || y!==py) {
        ctx.beginPath(); ctx.moveTo(px,py); ctx.lineTo(x,y);
        stroke(ctx,'#fff6e2',3.5); stroke(ctx,'#684e38',1.35);
        disk(ctx,px,py,2.2,'#684e38');
      }
      points.push([x,y]);
      visible.push({...item,x,y});
      pin.style.transform=`translate(${Math.round(x)}px,${Math.round(y)}px) translate(-50%,-50%)`;
      const r=pinR+3;
      occupied.push([x-r,y-r,x+r,y+r]);
    }
    ctx.save();
    ctx.textBaseline='middle'; ctx.textAlign='center';
    for (const [name,x,z] of [['Lake Mendota',-482,-419],['University Bay',-1760,-716]]) {
      let px=pos.x+x*k,py=pos.y+z*k;
      const size=clamp(w*.028,19,30);
      ctx.font=`italic 500 ${size}px "Fraunces Variable",Georgia,serif`;
      ctx.letterSpacing='1.1px';
      const r=ctx.measureText(name).width/2+3;
      if (mobile && name==='Lake Mendota' && this.view.x>-940 && py>136 && py<h*.6) {
        px=w/2;
        py=Math.min(py,h*.28);
      }
      if (![-r,0,r].every(offset=>inPolygon(this.world.shore,(px+offset-pos.x)/k,(py-pos.y)/k))) continue;
      if (!available(px-r,py-size*.68,px+r,py+size*.64)) continue;
      occupied.push([px-r,py-size*.68,px+r,py+size*.64]);
      ctx.fillStyle='#386f83';
      ctx.fillText(name,px,py);
    }
    ctx.restore();
    ctx.font=`700 ${mobile?11:12}px "DM Sans Variable",sans-serif`;
    const labels=visible.sort((a,b)=>Number(b.place===this.selected)-Number(a.place===this.selected));
    for (const {x,y,place,caption} of labels) {
      const width=ctx.measureText(place.name).width+8,h=19;
      const edge=pinR+5;
      const candidates=[[0,edge],[edge,-h/2],[-width-edge,-h/2],[0,-edge-h]];
      candidates[0][0]=candidates[3][0]=-width/2;
      const loc=candidates.find(([u,v])=>available(x+u,y+v,x+u+width,y+v+h));
      caption.classList.toggle('atlas-auto-hide',!loc);
      const [u,v]=loc||candidates[0];
      caption.style.transform=`translate(${Math.round(u+width/2)}px,${Math.round(v+h/2)}px) translate(-50%,-50%)`;
      if (loc) occupied.push([x+u-3,y+v-2,x+u+width+3,y+v+h+2]);
    }
    // At street scale, identify academic buildings and residence halls
    // beyond the selectable landmarks. Suppress repeated names and overlaps.
    if (k<1.8) return;
    const grid=this.world.buildingsGrid;
    const names=new Set(PLACES.map(p=>p.name));
    ctx.save();
    ctx.font='600 11px "DM Sans Variable",sans-serif';
    ctx.textBaseline='middle'; ctx.textAlign='center';
    ctx.lineWidth=3; ctx.lineJoin='round';
    ctx.strokeStyle='#fff7e4dc'; ctx.fillStyle='#704d37';
    for (const b of grid.near(this.view.x,this.view.z,Math.max(w,h)/(2*k))) {
      const name=b[1];
      if (!name || names.has(name) || !/^(university|dormitory|boathouse|hospital|gymnasium)/.test(b[2])) continue;
      const x=pos.x+b.x*k,y=pos.y+b.z*k;
      const width=ctx.measureText(name).width;
      if (width>b.r*k*1.83 || width>192 || !available(x-width/2-4,y-8,x+width/2+4,y+8)) continue;
      names.add(name);
      occupied.push([x-width/2-8,y-12,x+width/2+8,y+12]);
      ctx.strokeText(name,x,y); ctx.fillText(name,x,y);
    }
    ctx.restore();
  }
  clearLink(){
    clearTimeout(this.linkFeedback);
    if(this.priorStatus){
      this.card.querySelector('.atlas-distance').innerHTML=this.priorStatus;
      this.priorStatus=null
    }
    this.card.querySelector('.atlas-url').hidden=true;
    this.action('link').innerHTML=icon(Link2,18);
    this.action('link').setAttribute('aria-label','Copy starting location link')
  }
  async copyLink(){
    const place=this.selected;
    if(!place)return;
    // Share the stop, mode and lighting choice. Avoid copying a local
    // filename, workspace preview location, or incidental search params.
    const dest=new URL(document.querySelector('meta[property="og:url"]')?.content || location.origin);
    dest.searchParams.set('start',place.id);
    dest.searchParams.set('mode',['walk','bike','recumbent','kayak'].includes(this.state.mode)?this.state.mode:'walk');
    this.clearLink();
    dest.searchParams.set('light',this.state.afternoon?'afternoon':'morning');
    const b=this.action('link'),status=this.card.querySelector('.atlas-distance');
    const origin=status.innerHTML;
    try{
      await navigator.clipboard.writeText(dest.href);
      if(place!==this.selected||this.el.hidden)return;
      b.innerHTML=icon(Check,17);
      b.setAttribute('aria-label','Link copied');
      this.priorStatus=origin;status.textContent='Link copied';
      clearTimeout(this.linkFeedback);
      this.linkFeedback=setTimeout(()=>this.clearLink(),2100)
    }catch{
      if(place!==this.selected||this.el.hidden)return;
      const box=this.card.querySelector('.atlas-url');
      box.hidden=false;box.value=dest.href;
      box.focus();box.select()
    }
  }
  act(key) {
    switch (key) {
      case 'list': this.list(true); break;
      case 'hide-list': this.list(false); this.action('list').focus(); break;
      case 'close': this.close(); break;
      case 'link': this.copyLink(); break;
      case 'travel':
        this.onTravel?.(this.selected);
        this.close();
        break;
      case 'route':
        this.onTarget?.(this.state.target?.id===this.selected.id?null:this.selected);
        this.close();
        break;
      case 'dismiss': this.choose(null); break;
      case 'in': this.zoom(1.52); break;
      case 'out': this.zoom(1/1.52); break;
      case 'locate':
        this.view.k=Math.max(.88,this.view.k);
        this.center(this.state);
        break;
      case 'fit': this.choose(null); this.overview(true); break;
    }
  }
  events() {
    this.el.addEventListener('click',event=>{
      const b=event.target.closest('button');
      if (b) {
        const {action,place,pin}=b.dataset;
        if (action) this.act(action);
        else this.choose(PLACES.find(p=>p.id===(place||pin)));
      } else if (this.el.classList.contains('atlas-list-open') &&
        !event.target.closest('.atlas-side')) this.list(false);
    });
    this.el.addEventListener('keydown',event=>{
      if (event.key==='Tab') {
        const els=[...this.el.querySelectorAll('button:not([disabled]),a,[tabindex="0"]')]
          .filter(b=>b.tabIndex!==-1 && b.getClientRects().length && !b.closest('[inert]'));
        if (event.shiftKey && event.target===els[0]) {
          event.preventDefault();els.at(-1).focus();
        } else if (!event.shiftKey && event.target===els.at(-1)) {
          event.preventDefault();els[0].focus();
        }
      }
      if (event.target!==this.map) return;
      const v=this.view, step=90/v.k;
      switch (event.key) {
        case 'ArrowLeft': v.x-=step; break;
        case 'ArrowRight': v.x+=step; break;
        case 'ArrowUp': v.z-=step; break;
        case 'ArrowDown': v.z+=step; break;
        case '0': this.act('fit'); break;
        case '+': case '=': this.act('in'); break;
        case '-': this.act('out'); break;
        default:return;
      }
      event.preventDefault(); event.stopPropagation(); this.request();
    });
    const stage=this.map.parentElement;
    const tool=e=>e.target.closest('button:not(.atlas-pin),a,.atlas-card');
    const local=e=>{
      const rect=this.map.getBoundingClientRect();
      return {x:e.clientX-rect.left,z:e.clientY-rect.top};
    };
    stage.addEventListener('wheel',e=>{
      if (tool(e)) return;
      e.preventDefault();
      const p=local(e);
      const d=e.deltaY*(e.deltaMode===1?14:e.deltaMode===2?this.h:1);
      this.zoom(Math.exp(-clamp(d,-300,300)*.0025),p.x,p.z);
    },{passive:false});
    this.map.addEventListener('dblclick',e=>{
      const p=local(e);
      this.zoom(1.6,p.x,p.z);
    });
    const pointers=this.touch;
    const gesture=()=>{
      const [a,b]=pointers.values();
      return b?{x:(a.x+b.x)/2,z:(a.z+b.z)/2,d:distance(a,b)}:a;
    };
    this.map.addEventListener('pointerdown',e=>{
      if (e.button!==0) return;
      this.map.setPointerCapture(e.pointerId);
      this.map.classList.add('atlas-panning');
      pointers.set(e.pointerId,local(e));
    });
    this.map.addEventListener('pointermove',e=>{
      if (!pointers.has(e.pointerId)) return;
      const a=gesture();
      pointers.set(e.pointerId,local(e));
      const b=gesture();
      this.view.x-=(b.x-a.x)/this.view.k;
      this.view.z-=(b.z-a.z)/this.view.k;
      if (b.d && a.d) this.zoom(b.d/a.d,b.x,b.z);
      this.request();
    });
    const release=e=>{
      pointers.delete(e.pointerId);
      if (!pointers.size) this.map.classList.remove('atlas-panning');
    };
    this.map.addEventListener('pointerup',release);
    this.map.addEventListener('pointercancel',release);
    this.map.addEventListener('lostpointercapture',release);
  }
}
