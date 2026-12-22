import path from 'node:path'
import {readParts,bounds,move,merge,simplify,triangles} from './geometry.mjs'
import {createPack,pixels,atlas,toTile,webp,fillClear} from './pack.mjs'

// "Palm Trees" by ElectroNick, CC BY 4.0: two palms with dry fronds hanging under the crown and
// a fibrous trunk top. Scaled to 10 m; the second UV set holds how far a point sways in the wind.
const LODS=[[.8,.03],[.3,.12],[.09,.4]]

export async function palms(source){
 const {parts}=await readParts(path.join(source,'palm-trees.glb')),pack=createPack()
 const leaf=[],tileOf=new Map()
 for(const p of parts){
  const kind=p.material.getName()
  if(!/frond|hair/.test(kind))continue
  const image=p.material.getBaseColorTexture()
  if(tileOf.has(image))continue
  const i=leaf.length,tile={x:i%2*1024,y:(i>>1)*1024,size:1024}
  tileOf.set(image,tile)
  leaf.push({...tile,data:fillClear(await pixels(image.getImage(),1024,4),/hair/.test(kind)?0:8)})
 }
 if(leaf.length!==4)throw Error('Expected three frond photographs and the fibre, found '+leaf.length)
 for(const [k,id] of ['Palm_tree_002','Palm_tree_001'].entries()){
  const own=parts.filter(p=>p.name.startsWith(id)),trunk=own.filter(p=>/palm_bark_01/.test(p.material.getName()))
  const all=bounds(own),base=[0,0,0]
  let n=0
  for(const {pos} of trunk)for(let i=0;i<pos.length;i+=3)if(pos[i+1]<all.size[1]*.03){n++;base[0]-=pos[i];base[2]-=pos[i+2]}
  const scale=10/all.max[1],local=p=>move(move(p,{by:[base[0]/n,0,base[2]/n]}),{scale})
  const wood=merge(own.filter(p=>/palm_bark/.test(p.material.getName())).map(local))
  const fronds=merge(own.filter(p=>tileOf.has(p.material.getBaseColorTexture())&&/frond|hair/.test(p.material.getName())).map(p=>toTile(local(p),tileOf.get(p.material.getBaseColorTexture()),2048,2048)))
  const head=bounds(trunk.map(local)),top=head.max[1],c=bounds([fronds]).centre
  const sway=(x,y,z)=>Math.min(1,Math.hypot(x-c[0],y-top,z-c[2])/3.6)**2
  LODS.forEach(([ratio,error],lod)=>{
   const how=[ratio,error,lod?['Permissive']:[]],a=simplify(wood,...how),b=simplify(fronds,...how)
   pack.add('palm'+k,lod,'palm-bark',a)
   pack.add('palm'+k,lod,'palm-leaf',{...b,sway})
   console.log('  palm'+k,lod,triangles(a),triangles(b))
  })
 }
 const bark=parts.find(p=>p.material.getName()==='M_palm_bark_01').material
 pack.material('palm-bark',{roughness:.95,metalness:0,maps:{baseColor:await webp(bark.getBaseColorTexture().getImage(),1024),normal:await webp(bark.getNormalTexture().getImage(),1024,92)}})
 pack.material('palm-leaf',{roughness:.7,metalness:0,alphaTest:.4,doubleSided:true,maps:{baseColor:await atlas(2048,2048,leaf,4)}})
 return pack.write()
}
