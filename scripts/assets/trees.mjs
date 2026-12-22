import path from 'node:path'
import {readParts,bounds,move,merge,simplify,triangles} from './geometry.mjs'
import {createPack,pixels,atlas,toTile,fillClear} from './pack.mjs'
import {pieces,photograph,spread,cards,random} from './foliage.mjs'

// Two scanned trees from Poly Haven (CC0), scaled to 9 m and 6.5 m. The wood is simplified,
// the leaves become cards made from the scan itself (foliage.mjs).
const species=[
 {id:'tree0',from:'tree_small_02',height:9,wood:/trunk|branches/,leaves:/leaves/,tint:[1.05,1.02,.9],cell:[.19,.31,.5],size:[.2,.32,.52]},
 {id:'tree1',from:'island_tree_02',height:6.5,wood:/island_tree_02$|branches/,leaves:/leaves/,tint:[.95,1,.85],cell:[.19,.3,.47],size:[.21,.33,.52]}
]
const WOOD=[[7000,.02],[1700,.08],[320,.3]]
export async function trees(source){
 const pack=createPack(),leafTiles=[],bark=[],normals=[]
 for(const [k,s] of species.entries()){
  const {parts}=await readParts(path.join(source,s.from,s.from+'.gltf'))
  const find=re=>parts.filter(p=>re.test(p.material.getName())),leaves=find(s.leaves)[0],wood=find(s.wood)
  const main=wood.find(p=>!/branch/.test(p.material.getName())),rnd=random(41+k*7)
  const list=pieces(leaves),texture=async m=>({size:1024,data:await pixels(m.getBaseColorTexture().getImage(),1024)})
  const crown=bounds([leaves]),twigs=wood.find(p=>p!==main)
  const layers=[{part:leaves,pieces:list,texture:await texture(leaves.material),tint:s.tint},{part:twigs,pieces:pieces(twigs),texture:await texture(main.material)}]
  // Photograph the two fullest chunks in different parts of the crown.
  const radius=.34,full=spread(list,radius,rnd).sort((a,b)=>b.n-a.n),chosen=[full[0]]
  chosen.push(full.find(c=>Math.hypot(...c.centre.map((v,i)=>v-full[0].centre[i]))>1.2)??full[1])
  const tiles=chosen.map((c,i)=>{
   const tile={x:i*1024,y:k*1024,size:1024}
   leafTiles.push({...tile,data:fillClear(photograph(layers,c.centre,c.centre.map((v,a)=>v-crown.centre[a]),radius,1024),6)})
   return [tile.x,tile.y,1024,2048,2048]
  })
  // Bark: the branches of the scans have no usable UVs, so they continue the trunk's bark.
  const tile={x:k*1024,y:0,size:1024}
  bark.push({...tile,data:await pixels(main.material.getBaseColorTexture().getImage(),1024)})
  normals.push({...tile,data:await pixels(main.material.getNormalTexture().getImage(),1024)})
  const wave=v=>Math.abs((v%1+1)%1*2-1)*.96+.02
  const trunk=merge(wood.map(p=>{
   const uv=p.uv.slice()
   if(p!==main)for(let i=0;i<uv.length;i+=2){const j=i*1.5;uv[i]=wave((p.pos[j]+p.pos[j+2])*1.3);uv[i+1]=wave(p.pos[j+1]*.7)}
   return toTile({...p,uv},tile,2048,1024)
  }))
  const all=bounds([trunk]),scale=s.height/Math.max(all.max[1],crown.max[1])
  let n=0;const foot=[0,0]
  for(let i=0;i<main.pos.length;i+=3)if(main.pos[i+1]<all.min[1]+.12){n++;foot[0]-=main.pos[i];foot[1]-=main.pos[i+2]}
  const place=p=>move(p,{scale}),centre=p=>move(p,{by:[foot[0]/n,-all.min[1],foot[1]/n]})
  WOOD.forEach(([target,error],lod)=>{
   const a=simplify(trunk,target/triangles(trunk),error,['Permissive','Prune'])
   const b=cards(spread(list,s.cell[lod],rnd),crown,{size:s.size[lod],tiles,rnd,least:lod?3:2})
   pack.add(s.id,lod,'bark',place(centre(a)))
   pack.add(s.id,lod,'leaf',{...place(centre(b)),extra:b.extra})
   console.log(' ',s.id,lod,'wood',triangles(a),'leaves',triangles(b))
  })
 }
 pack.material('bark',{roughness:.93,metalness:0,maps:{baseColor:await atlas(2048,1024,bark),normal:await atlas(2048,1024,normals,3,92)}})
 pack.material('leaf',{roughness:.8,metalness:0,alphaTest:.35,doubleSided:true,maps:{baseColor:await atlas(2048,2048,leafTiles,4)}})
 return pack.write()
}
