import assert from 'node:assert/strict'
import {terrainGeo} from '../src/ground.js'
import {terrainMorph} from '../src/terrain-lod.js'
const w={altitude:(x,z)=>10+Math.cos(x/5)+Math.sin(z/9)}
const tiles=[2,4,8,16].map(s=>terrainGeo(w,-128,128,s,1))
for(const [i,g] of tiles.entries()){
 const p=g.attributes.position
 const edges=[0,1,2,3].map(()=>new Set())
 for(let k=0;k<p.count;k++){
  const x=p.getX(k),z=p.getZ(k)-128
  if(!x)edges[0].add(z)
  if(x===-128)edges[1].add(z)
  if(!z)edges[2].add(x+128)
  if(z===128)edges[3].add(x+128)
 }
 for(const e of edges)assert.deepEqual([...e].sort((a,b)=>a-b),Array.from({length:65},(_,i)=>i*2))
 let area=0
 for(let k=0;k<g.index.count;k+=3){
   const [a,b,c]=g.index.array.subarray(k,k+3)
   const t=(p.getZ(b)-p.getZ(a))*(p.getX(c)-p.getX(a))-(p.getX(b)-p.getX(a))*(p.getZ(c)-p.getZ(a))
   assert(t>0);area+=t/2
 }
 assert.equal(area,128*128)
 console.log(g.userData.step,g.index.count/3)
 if(i<3){
  assert.equal(terrainMorph(g,tiles[i+1],true),1)
  const d=g.attributes.heightDelta.array
  assert(d.some(x=>Math.abs(x)>.01))
  if(i>0)assert(d.subarray((128/g.userData.step+1)**2).some(x=>Math.abs(x)>.01))
  const version=g.attributes.heightDelta.version
  assert.equal(terrainMorph(g,tiles[i+1],false),-1)
  assert.equal(g.attributes.heightDelta.version,version+1)
  for(let k=0;k<d.length;k++)if([0,-128].includes(p.getX(k))||[128,256].includes(p.getZ(k)))assert.equal(d[k],0)
 }
}
