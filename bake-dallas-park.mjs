// Usage: node bake-dallas-park.mjs <directory of flat Poly Haven 1k glTF files, bins and maps>
// Only the selected, simplified meshes go into the page. No runtime glTF parser or external requests.
import {readFileSync,writeFileSync,copyFileSync} from 'node:fs'
import {join} from 'node:path'
import {gzipSync} from 'node:zlib'
import * as T from 'three'
import {MeshoptSimplifier as opt} from 'three/addons/libs/meshopt_simplifier.module.js'
await opt.ready
const source=file=>join(process.argv[2],file)
function model(id,part,budget,maps){
 const gltf=JSON.parse(readFileSync(source(id+'_1k.gltf')))
 const bytes=readFileSync(source(id+'.bin'))
 const node=gltf.nodes[part],primitive=gltf.meshes[node.mesh].primitives[0]
 function data(index){
  const a=gltf.accessors[index],v=gltf.bufferViews[a.bufferView]
  const Type=({5123:Uint16Array,5125:Uint32Array,5126:Float32Array})[a.componentType]
  if(v.byteStride||!Type)throw Error('Unsupported layout')
  return new Type(bytes.buffer,bytes.byteOffset+(v.byteOffset||0)+(a.byteOffset||0),a.count*({SCALAR:1,VEC2:2,VEC3:3})[a.type])
 }
 const pos=data(primitive.attributes.POSITION),indices=data(primitive.indices)
 const ix=indices.length>budget*3?opt.simplify(indices,pos,3,budget*3,.12,['Prune'])[0]:indices
 const [remap,count]=opt.compactMesh(ix)
 const geo=new T.BufferGeometry()
 for(const [key,name,n] of [['POSITION','position',3],['NORMAL','normal',3],['TEXCOORD_0','uv',2]]){
  const src=data(primitive.attributes[key]),dst=new Float32Array(count*n)
  remap.forEach((v,i)=>{if(v<count)dst.set(src.subarray(i*n,i*n+n),v*n)})
  geo.setAttribute(name,new T.BufferAttribute(dst,n))
 }
 geo.setIndex(new T.Uint16BufferAttribute(ix,1))
 if(node.rotation)geo.applyQuaternion(new T.Quaternion(...node.rotation))
 geo.computeBoundingBox()
 const size=geo.boundingBox.getSize(new T.Vector3())
 console.log(id,count,ix.length/3,size)
 for(const key of maps){
  const name=id+'_'+key+'_1k.jpg'
  copyFileSync(source(name),'assets/'+name)
 }
 const json=geo.toJSON()
 for(const attr of Object.values(json.data.attributes))attr.array=attr.array.map(n=>+n.toFixed(5))
 return json.data
}
const meshes=[model('rock_09',0,520,['diff','nor_gl','arm']),model('shrub_02',1,2650,['diff','alpha']),model('grass_bermuda_01',8,30,['diff','alpha'])]
const stream=gzipSync(JSON.stringify(meshes),{level:9}).toString('base64')
const tag='<script type="application/octet-stream" id="parkMeshes">'+stream+'</script>'
const html=readFileSync('dallas.html','utf8').replace(/<script type="application\/octet-stream" id="parkMeshes">[^<]*<\/script>\r?\n?/,'')
if(!html.includes('<main>'))throw Error('No insertion point')
writeFileSync('dallas.html',html.replace('<main>',tag+'\n<main>'))
console.log(stream.length,'encoded bytes')


