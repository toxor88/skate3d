// Rebuild Dallas per-vertex visibility with "node bake-dallas-ao.mjs".
// Geometry order is the r187 FBXLoader order, before material index sorting.
// Output inherits the Aeon asset license (Aeon60_LICENSE_ATTRIBUTION.txt).
import {FBXLoader} from 'three/addons/loaders/FBXLoader.js'
import {Vector3,Box3,Ray} from 'three'
import {readFileSync} from 'node:fs'
import {execFileSync} from 'node:child_process'

const table=Buffer.alloc(512*624,255)
let offset=0
for(const part of ['Body_R','Body_L','Wheel']){
 const name='SM_Aeon60_'+part
 const file=readFileSync(name+'.fbx')
 const mesh=new FBXLoader().parse(file.buffer.slice(file.byteOffset,file.byteOffset+file.length),'').getObjectByName(name)
 const {position,normal}=mesh.geometry.attributes
 if(position.count!==(part==='Wheel'?5376:157020))throw Error('Vertex order changed: '+name)
 const v=Array.from({length:position.count},(_,i)=>new Vector3().fromBufferAttribute(position,i))
 const triangles=[]
 for(let i=0;i<v.length;i+=3)triangles.push({i,c:v[i].clone().add(v[i+1]).add(v[i+2]).multiplyScalar(1/3)})
 function split(list){
  const box=new Box3()
  for(const {i} of list)for(let k=i;k<i+3;k++)box.expandByPoint(v[k])
  if(list.length<=8)return {box,list}
  const size=box.getSize(new Vector3())
  const axis=size.x>size.y&&size.x>size.z?'x':size.y>size.z?'y':'z'
  list.sort((a,b)=>a.c[axis]-b.c[axis])
  const m=list.length>>1
  return {box,left:split(list.slice(0,m)),right:split(list.slice(m))}
 }
 const root=split(triangles),ray=new Ray(),hit=new Vector3()
 let nearest
 function cast(node){
  if(!node.box.containsPoint(ray.origin)&&(!ray.intersectBox(node.box,hit)||hit.distanceToSquared(ray.origin)>nearest))return
  if(node.list){
   for(const {i} of node.list)if(ray.intersectTriangle(v[i],v[i+1],v[i+2],false,hit))
    nearest=Math.min(nearest,hit.distanceToSquared(ray.origin))
  }else{cast(node.left);cast(node.right)}
 }
 const cache=new Map(),n=new Vector3(),u=new Vector3(),w=new Vector3()
 const radius=part==='Wheel'?.012:.049
 const rays=64
 for(let i=0;i<v.length;i++){
  n.fromBufferAttribute(normal,i).normalize()
  const key=[...v[i].toArray(),...n.toArray()].map(a=>Math.round(a*100000)).join('/')
  if(!cache.has(key)){
   u.set(0,0,1)
   if(Math.abs(n.z)>.94)u.set(0,1,0)
   u.cross(n).normalize()
   w.crossVectors(n,u)
   ray.origin.copy(v[i]).addScaledVector(n,.00042)
   let blocked=0
   for(let j=0;j<rays;j++){
    const t=(j+.5)/rays,a=2.39996323*j
    ray.direction.copy(n).multiplyScalar(Math.sqrt(1-t)).addScaledVector(u,Math.cos(a)*Math.sqrt(t)).addScaledVector(w,Math.sin(a)*Math.sqrt(t))
    nearest=radius*radius
    cast(root)
    blocked+=(1-Math.sqrt(nearest)/radius)**2
   }
   cache.set(key,Math.round(255*(1-blocked/rays)))
  }
  table[offset++]=cache.get(key)
 }
 console.log(name,cache.size,'unique samples')
}
// Single-channel numerical lookup table, decoded once and then discarded.
execFileSync('python',['-c',"from PIL import Image; import sys; Image.frombytes('L',(512,624),sys.stdin.buffer.read()).save('assets/aeon_visibility.jpg',quality=100)"],{input:table})
