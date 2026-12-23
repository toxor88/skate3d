import path from 'node:path'
import {readParts,bounds,move,merge,simplify,triangles} from './geometry.mjs'
import {createPack,pixels,atlas,toTile,fillClear} from './pack.mjs'
import {pieces,photograph,portrait,spread,cards,random} from './foliage.mjs'

// Two scanned trees from Poly Haven (CC0), scaled to 9 m and 6.5 m. The wood is simplified,
// the leaves become cards made from the scan itself (foliage.mjs).
const species=[
 {id:'tree0',from:'tree_small_02',height:9,wood:/trunk|branches/,leaves:/leaves/,tint:[1.05,1.02,.9],cell:[.19,.31,.5],size:[.2,.32,.52]},
 {id:'tree1',from:'island_tree_02',height:6.5,wood:/island_tree_02$|branches/,leaves:/leaves/,tint:[.95,1,.85],cell:[.19,.3,.47],size:[.21,.33,.52]}
]
/** Side views per species for the tree line on the horizon. */
const VIEWS=4
export async function trees(source){
 const views=[],pack=createPack()
 await grow(source,species,{pack,radius:.34,tile:1024,wood:[[7000,.02],[1700,.08],[320,.3]],each:(k,layers)=>{
  for(let i=0;i<VIEWS;i++)views.push({x:i*512,y:k*512,size:512,data:fillClear(portrait(layers,i*Math.PI/VIEWS+.3,512),4)})
 }})
 // One quad carries the texture; dallas/far-field.js builds the tree line from it.
 pack.add('treeline',0,'treeline',{name:'treeline',pos:new Float32Array([-.5,0,0,.5,0,0,.5,1,0,-.5,1,0]),nor:new Float32Array([0,0,1,0,0,1,0,0,1,0,0,1]),uv:new Float32Array([0,1,1,1,1,0,0,0]),index:new Uint32Array([0,1,2,0,2,3])})
 pack.material('treeline',{roughness:1,metalness:0,alphaTest:.32,maps:{baseColor:await atlas(VIEWS*512,1024,views,4)}})
 return pack.write()
}
/**
 * Adds scanned plants to a pack: simplified wood ('<prefix>bark') and leaf cards ('<prefix>leaf').
 * tile = size of one texture tile; wood = [triangles, error] per level.
 */
export async function grow(source,species,{pack,prefix='',radius,tile:T,wood:WOOD,each}){
 const leafTiles=[],bark=[],normals=[],W=T*2,H=T*species.length
 for(const [k,s] of species.entries()){
  let {parts}=await readParts(path.join(source,s.from,s.from+'.gltf'))
  if(s.only)parts=parts.filter(p=>s.only.test(p.name))
  const find=re=>parts.filter(p=>re.test(p.material.getName())),leaves=find(s.leaves)[0],wood=find(s.wood)
  const main=wood.find(p=>!/branch/.test(p.material.getName())),rnd=random(41+k*7)
  const list=pieces(leaves),texture=async m=>({size:1024,data:await pixels(m.getBaseColorTexture().getImage(),1024)})
  const crown=bounds([leaves]),twigs=wood.find(p=>p!==main)??parts.find(p=>/twigs/.test(p.material.getName()))
  const layers=[{part:leaves,pieces:list,texture:await texture(leaves.material),tint:s.tint},...twigs?[{part:twigs,pieces:pieces(twigs),texture:await texture(main.material)}]:[]]
  // Photograph the two fullest chunks in different parts of the crown.
  const full=spread(list,radius,rnd).sort((a,b)=>b.n-a.n),chosen=[full[0]]
  chosen.push(full.find(c=>Math.hypot(...c.centre.map((v,i)=>v-full[0].centre[i]))>radius*3.5)??full[1])
  const tiles=chosen.map((c,i)=>{
   const tile={x:i*T,y:k*T,size:T}
   leafTiles.push({...tile,data:fillClear(photograph(layers,c.centre,c.centre.map((v,a)=>v-crown.centre[a]),radius,T),6)})
   return [tile.x,tile.y,T,W,H]
  })
  // Bark: the branches of the scans have no usable UVs, so they continue the trunk's bark.
  const tile={x:k*T,y:0,size:T}
  bark.push({...tile,data:await pixels(main.material.getBaseColorTexture().getImage(),T)})
  normals.push({...tile,data:await pixels(main.material.getNormalTexture().getImage(),T)})
  const wave=v=>Math.abs((v%1+1)%1*2-1)*.96+.02
  const trunk=merge(wood.map(p=>{
   const uv=p.uv.slice()
   if(p!==main)for(let i=0;i<uv.length;i+=2){const j=i*1.5;uv[i]=wave((p.pos[j]+p.pos[j+2])*1.3);uv[i+1]=wave(p.pos[j+1]*.7)}
   return toTile({...p,uv},tile,T*species.length,T)
  }))
  const all=bounds([trunk]),scale=s.height/Math.max(all.max[1],crown.max[1])
  let n=0;const foot=[0,0]
  for(let i=0;i<main.pos.length;i+=3)if(main.pos[i+1]<all.min[1]+.12){n++;foot[0]-=main.pos[i];foot[1]-=main.pos[i+2]}
  const place=p=>move(p,{scale}),centre=p=>move(p,{by:[foot[0]/n,-all.min[1],foot[1]/n]})
  WOOD.forEach(([target,error],lod)=>{
   const a=simplify(trunk,target/triangles(trunk),error,['Permissive','Prune'])
   const b=cards(spread(list,s.cell[lod],rnd),crown,{size:s.size[lod],tiles,rnd,least:lod?3:2})
   pack.add(s.id,lod,prefix+'bark',place(centre(a)))
   pack.add(s.id,lod,prefix+'leaf',{...place(centre(b)),extra:b.extra})
   console.log(' ',s.id,lod,'wood',triangles(a),'leaves',triangles(b))
  })
  each?.(k,[{part:leaves,texture:layers[0].texture,tint:s.tint,leaf:true},...wood.map(part=>({part}))])
 }
 pack.material(prefix+'bark',{roughness:.93,metalness:0,maps:{baseColor:await atlas(T*species.length,T,bark),normal:await atlas(T*species.length,T,normals,3,92)}})
 pack.material(prefix+'leaf',{roughness:.8,metalness:0,alphaTest:.35,doubleSided:true,maps:{baseColor:await atlas(W,H,leafTiles,4)}})
}
