import {NodeIO} from '@gltf-transform/core'
import {ALL_EXTENSIONS} from '@gltf-transform/extensions'
import {MeshoptDecoder,MeshoptEncoder,MeshoptSimplifier} from 'meshoptimizer'

// Geometry helpers of build-models.mjs. A "part" is a flat, indexed triangle list in metres:
// {name, material, pos, nor, uv, index} with Float32Arrays and a Uint32Array.
await Promise.all([MeshoptDecoder.ready,MeshoptEncoder.ready,MeshoptSimplifier.ready])
export const io=new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'meshopt.decoder':MeshoptDecoder,'meshopt.encoder':MeshoptEncoder})

/** Every primitive of a glTF/GLB, transformed to world space. */
export async function readParts(file){
 const doc=await io.read(file),parts=[]
 const visit=node=>{
  const mesh=node.getMesh(),m=node.getWorldMatrix()
  if(mesh)for(const prim of mesh.listPrimitives()){
   const P=prim.getAttribute('POSITION'),N=prim.getAttribute('NORMAL'),U=prim.getAttribute('TEXCOORD_0'),I=prim.getIndices()
   if(prim.getMode()!==4||!N||!U)continue
   const n=P.getCount(),pos=new Float32Array(n*3),nor=new Float32Array(n*3),uv=new Float32Array(n*2)
   // The sources only use uniform scales, so normals can use the same matrix.
   for(let i=0,v=[];i<n;i++){
    v=P.getElement(i,v)
    for(let k=0;k<3;k++)pos[i*3+k]=m[k]*v[0]+m[4+k]*v[1]+m[8+k]*v[2]+m[12+k]
    v=N.getElement(i,v)
    const q=[0,1,2].map(k=>m[k]*v[0]+m[4+k]*v[1]+m[8+k]*v[2]),l=Math.hypot(...q)||1
    for(let k=0;k<3;k++)nor[i*3+k]=q[k]/l
    v=U.getElement(i,v);uv[i*2]=v[0];uv[i*2+1]=v[1]
   }
   parts.push({name:node.getName(),material:prim.getMaterial(),pos,nor,uv,index:I?new Uint32Array(I.getArray()):Uint32Array.from({length:n},(_,i)=>i)})
  }
  node.listChildren().forEach(visit)
 }
 doc.getRoot().listScenes()[0].listChildren().forEach(visit)
 return {doc,parts}
}
export function bounds(parts){
 const min=[1/0,1/0,1/0],max=[-1/0,-1/0,-1/0]
 for(const {pos} of parts)for(let i=0;i<pos.length;i++){min[i%3]=Math.min(min[i%3],pos[i]);max[i%3]=Math.max(max[i%3],pos[i])}
 return {min,max,size:max.map((v,k)=>v-min[k]),centre:max.map((v,k)=>(v+min[k])/2)}
}
/** Rotate about Y, scale, then translate. Returns a new part. */
export function move(part,{turn=0,scale=1,by=[0,0,0]}={}){
 const c=Math.cos(turn),s=Math.sin(turn),pos=part.pos.slice(),nor=part.nor.slice()
 for(let i=0;i<pos.length;i+=3){
  const [x,y,z]=[pos[i]*scale,pos[i+1]*scale,pos[i+2]*scale],[a,b]=[nor[i],nor[i+2]]
  pos[i]=c*x+s*z+by[0];pos[i+1]=y+by[1];pos[i+2]=-s*x+c*z+by[2]
  nor[i]=c*a+s*b;nor[i+2]=-s*a+c*b
 }
 return {...part,pos,nor}
}
export function merge(parts){
 const total=k=>parts.reduce((s,p)=>s+p[k].length,0)
 const out={...parts[0],pos:new Float32Array(total('pos')),nor:new Float32Array(total('nor')),uv:new Float32Array(total('uv')),index:new Uint32Array(total('index'))}
 let v=0,i=0
 for(const p of parts){
  out.pos.set(p.pos,v*3);out.nor.set(p.nor,v*3);out.uv.set(p.uv,v*2)
  for(let k=0;k<p.index.length;k++)out.index[i+k]=p.index[k]+v
  v+=p.pos.length/3;i+=p.index.length
 }
 return out
}
/** Drop unused vertices. */
export function compact(p){
 const map=new Int32Array(p.pos.length/3).fill(-1),keep=[],index=new Uint32Array(p.index.length)
 for(let i=0;i<index.length;i++){const v=p.index[i];if(map[v]<0){map[v]=keep.length;keep.push(v)}index[i]=map[v]}
 const pick=(a,n)=>{const o=new Float32Array(keep.length*n);keep.forEach((v,i)=>{for(let k=0;k<n;k++)o[i*n+k]=a[v*n+k]});return o}
 return {...p,pos:pick(p.pos,3),nor:pick(p.nor,3),uv:pick(p.uv,2),index}
}
/** Edge-collapse simplification that respects UV seams and normals. ratio = kept triangles. */
export function simplify(p,ratio,error=.02,flags=[]){
 if(ratio>=1)return p
 const n=p.pos.length/3,attr=new Float32Array(n*5)
 for(let i=0;i<n;i++){attr.set(p.nor.subarray(i*3,i*3+3),i*5);attr.set(p.uv.subarray(i*2,i*2+2),i*5+3)}
 const target=Math.max(3,Math.floor(p.index.length*ratio/3)*3)
 const [index]=MeshoptSimplifier.simplifyWithAttributes(p.index,p.pos,3,attr,5,[.4,.4,.4,.6,.6],null,target,error,flags)
 return compact({...p,index})
}
export const triangles=p=>p.index.length/3
