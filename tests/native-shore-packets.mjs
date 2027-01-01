// These are the ordinary game meshes. Only device uploads are recorded.
import assert from 'node:assert/strict';
import * as T from 'three';
import {gunzipSync} from 'node:zlib';
import {readFileSync} from 'node:fs';
import {decodeVisitors} from '../src/visitor-library.js';
import {SailingBoat} from '../src/sailing-boat.js';
import {MeshCache} from '../src/native-mesh.js';
import {classify} from '../src/native-surface.js';
import {writeWaterfront,waterfrontPass} from '../src/native-waterfront.js';

const bytes=gunzipSync(readFileSync(new URL('../public/world/visitors.gz',import.meta.url)));
const visitors=decodeVisitors(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength));
const scene=new T.Scene(),light={u:{},visitors,sun:new T.Vector3(.65,.6,.46).normalize()};
const boat=new SailingBoat(scene,light,{remote:true,number:73});
const packet=o=>classify(o.material,o.geometry,o);
const sail=boat.root.getObjectByName('Mainsail and telltales');
assert.equal(packet(boat.seal).kind,44);
assert.equal(waterfrontPass({seal:'depth'},packet(boat.seal)),'depth');
assert.equal(packet(boat.wash).kind,45);
assert.equal(packet(boat.hull).kind,47);
assert.equal(packet(sail).kind,46);
const data=new Float32Array(128);
writeWaterfront(null,packet(sail).kind,sail.material.uniforms,data,64);
assert.deepEqual([...data.slice(88,90)],[7,3]);

globalThis.GPUBufferUsage={VERTEX:1,COPY_DST:2,INDEX:4};
const cache=new MeshCache({
  createBuffer({size}){return {size,destroy(){}}},
  queue:{writeBuffer(buf,off,v){buf.upload=v.slice()}}
});
const g=new T.BufferGeometry();
g.setAttribute('position',new T.Float32BufferAttribute([0,0,0],3));
g.setAttribute('joint',new T.Float32BufferAttribute([2],1));
const bird=new T.InstancedMesh(g,new T.MeshBasicMaterial(),1);
g.setAttribute('motion',new T.InstancedBufferAttribute(new Float32Array([.5,-.25,0,.875]),4));
assert.equal(packet(bird).kind,40);
assert.deepEqual([...cache.instance(bird).upload.slice(16)],[.5,-.25,0,.875]);
g.attributes.motion.setW(0,.25);
g.attributes.motion.needsUpdate=true;
assert.equal(cache.instance(bird).upload[19],.25);

for(const [attribute,kind] of [['flow',41],['trail',42]]){
  const mesh=new T.Mesh(new T.BufferGeometry(),new T.MeshBasicMaterial({transparent:true}));
  mesh.geometry.setAttribute('position',new T.Float32BufferAttribute([0,0,0],3));
  mesh.geometry.setAttribute(attribute,new T.Float32BufferAttribute([.5,1,-2,.25],4));
  assert.equal(packet(mesh).kind,kind);
  const bits=new Uint16Array(cache.mesh(mesh.geometry).vertex.upload.buffer);
  assert.deepEqual(Array.from(bits.slice(18),T.DataUtils.fromHalfFloat),[.5,1,-2,.25])
}
cache.destroy();
boat.dispose();
console.log('Native shore data, visiting sail, seal, wake coordinates and bird motion passed.');
