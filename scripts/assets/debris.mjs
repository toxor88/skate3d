import fs from 'node:fs'
import path from 'node:path'
import {readParts,bounds,move,merge,simplify,triangles} from './geometry.mjs'
import {createPack,pixels,atlas,toTile,fillClear} from './pack.mjs'
import {random} from './foliage.mjs'

// Small things on the ground, from Poly Haven scans (CC0). Loose stones are grouped into patches,
// so a few hundred objects in the game carry thousands of stones.
//   gravel  a round patch, 0.7 m across       drift  1.1 m long, piled against an edge at z = 0 (towards +z)
//   seam    grass along 0.8 m of a joint (x)  tuft, dandelion, dock, sorrel, twig  single pieces
const stones={x:0,y:0,size:512},wood={x:512,y:0,size:512}
const plants={dandelion_01:{x:0,y:0,size:512},weed_plant_02:{x:512,y:0,size:512},shrub_sorrel_01:{x:0,y:512,size:512},grass_bermuda_01:{x:1024,y:0,size:1024}}

/** A pebble of rows x columns: a small sphere shrunk onto the scanned stone. The simplifier cannot
 * get below about 60 triangles because of the UV seams. The texture is projected from above. */
function pebble(p,rows,cols,k){
 const c=bounds([p]).centre,pos=[],nor=[],uv=[],index=[],tile=[[.33,.62],[.55,.32],[.24,.8],[.8,.36],[.48,.83]][k]
 const far=(x,y,z)=>{
  // The scan's vertex that lies closest to this direction gives the radius.
  let best=-2,radius=0
  for(let i=0;i<p.pos.length;i+=3){
   const d=[p.pos[i]-c[0],p.pos[i+1]-c[1],p.pos[i+2]-c[2]],l=Math.hypot(...d),cos=(d[0]*x+d[1]*y+d[2]*z)/l
   if(cos>best){best=cos;radius=l}
  }
  return radius
 }
 const vertex=(a,t)=>{
  const d=[Math.cos(a)*Math.sin(t),Math.cos(t),Math.sin(a)*Math.sin(t)],l=far(...d)
  const q=d.map((v,i)=>v*l+c[i])
  pos.push(...q);nor.push(...d)
  uv.push((tile[0]+q[0]*.07+q[1]*.04)*stones.size/1024,tile[1]+q[2]*.07)
  return pos.length/3-1
 }
 const top=vertex(0,0),rings=[]
 // The bottom stays open: it lies on the ground.
 for(let r=1;r<=rows;r++)rings.push(Array.from({length:cols},(_,i)=>vertex((i+r*.5)/cols*Math.PI*2,r/rows*1.95)))
 for(let i=0;i<cols;i++){
  const j=(i+1)%cols
  index.push(top,rings[0][j],rings[0][i])
  for(let r=1;r<rows;r++)index.push(rings[r-1][i],rings[r-1][j],rings[r][i],rings[r-1][j],rings[r][j],rings[r][i])
 }
 return {...p,pos:Float32Array.from(pos),nor:Float32Array.from(nor),uv:Float32Array.from(uv),index:Uint32Array.from(index)}
}

export async function debris(source){
 const pack=createPack(),rnd=random(77)
 const load=async(id,tile,w,h)=>(await readParts(path.join(source,id,id+'.gltf'))).parts.map(p=>{
  const b=bounds([p])
  // Plants stand on their origin, which is not the middle of their leaves.
  return toTile(move(p,{by:[-b.centre[0],-Math.max(b.min[1],-.004),-b.centre[2]]}),tile,w,h)
 })
 const to=(p,count,error)=>simplify(p,count/triangles(p),error,['Permissive','Prune'])
 const report=(id,counts)=>console.log(' ',id,counts.join(' / '))
 const emit=(id,material,lods)=>{lods.forEach((p,lod)=>pack.add(id,lod,material,p));report(id,lods.map(triangles))}

 const rocks=(await load('namaqualand_stones_01',stones,1024,512)).map(p=>{const s=1/Math.max(...bounds([p]).size);return move(p,{scale:s})})
 const shapes=[[3,8],[2,6],[1,5]].map(([rows,cols])=>rocks.map((p,k)=>pebble(p,rows,cols,k)))
 function patch(id,count,spot){
  const list=Array.from({length:count},()=>({k:Math.floor(rnd()*rocks.length),turn:rnd()*Math.PI*2,size:.007+.03*rnd()**3,at:spot()}))
  list.sort((a,b)=>b.size-a.size)
  // Far away only the larger stones remain, slightly bigger so that the patch keeps its weight.
  emit(id,'gravel',[1,.75,.28].map((keep,lod)=>merge(list.slice(0,Math.ceil(count*keep)).map(s=>{
   const scale=s.size*[1,1.05,1.35][lod]
   return move(shapes[lod][s.k],{turn:s.turn,scale,by:[s.at[0],-.14*scale,s.at[1]]})
  }))))
 }
 for(let i=0;i<4;i++)patch('gravel'+i,130,()=>{const a=rnd()*Math.PI*2,r=.35*rnd()**.8;return [Math.cos(a)*r,Math.sin(a)*r]})
 for(let i=0;i<3;i++)patch('drift'+i,190,()=>[(rnd()+rnd()-1)*.55,.012+.26*rnd()**2.6])
 rocks.forEach((p,i)=>emit('stone'+i,'gravel',[150,44,12].map(n=>to(p,n,.4))))
 ;(await load('dry_branches_medium_01',wood,1024,512)).forEach((p,i)=>emit('twig'+i,'gravel',[260,80,24].map(n=>to(p,n,.4))))

 const single=(id,p,counts)=>emit(id,'weed',counts.map((n,lod)=>to(p,n,[.05,.2,.6][lod])))
 const flowers=await load('dandelion_01',plants.dandelion_01,2048,1024)
 flowers.forEach((p,i)=>single('dandelion'+i,p,i<2?[2600,700,180]:[900,300,90]))
 ;(await load('weed_plant_02',plants.weed_plant_02,2048,1024)).forEach((p,i)=>single('dock'+i,p,[900,280,80]))
 const clover=await load('shrub_sorrel_01',plants.shrub_sorrel_01,2048,1024)
 const ring=(list,count,radius)=>merge(Array.from({length:count},(_,i)=>{const a=i*2.4,r=radius*Math.sqrt(i/count);return move(list[Math.floor(rnd()*list.length)],{turn:rnd()*6.3,scale:.8+rnd()*.5,by:[Math.cos(a)*r,0,Math.sin(a)*r]})}))
 for(let i=0;i<2;i++)single('sorrel'+i,ring(clover,7,.08),[1100,360,110])
 const grass=(await load('grass_bermuda_01',plants.grass_bermuda_01,2048,1024)).filter(p=>!/single|seedling_d/.test(p.name))
 function sward(id,count,spot){
  // The tall, finer shoots are drawn only from close by; the simple cards carry the distance.
  const list=Array.from({length:count},()=>move(grass[Math.floor(rnd()*grass.length)],{turn:rnd()*6.3,scale:.8+.8*rnd(),by:spot()}))
  list.sort((a,b)=>triangles(a)-triangles(b))
  emit(id,'weed',[1,.8,.5].map(keep=>merge(list.slice(0,Math.ceil(count*keep)))))
 }
 for(let i=0;i<3;i++)sward('tuft'+i,30,()=>{const a=rnd()*6.3,r=.085*rnd();return [Math.cos(a)*r,-.004,Math.sin(a)*r]})
 for(let i=0;i<3;i++)sward('seam'+i,46,()=>[(rnd()+rnd()-1)*.42,-.006,(rnd()-.5)*.016])

 const maps={baseColor:[],normal:[],orm:[]}
 for(const [id,tile] of [['namaqualand_stones_01',stones],['dry_branches_medium_01',wood]]){
  const read=(kind)=>pixels(fs.readFileSync(path.join(source,id,'textures',id+'_'+kind+'_1k.jpg')),tile.size)
  const colour=await read('diff')
  // Less of the desert red: these lie on city concrete and asphalt.
  if(tile===stones)for(let i=0;i<colour.length;i+=3){const g=colour[i]*.3+colour[i+1]*.59+colour[i+2]*.11;for(let k=0;k<3;k++)colour[i+k]=g+(colour[i+k]-g)*.55}
  maps.baseColor.push({...tile,data:colour});maps.normal.push({...tile,data:await read('nor_gl')});maps.orm.push({...tile,data:await read('arm')})
 }
 pack.material('gravel',{metalness:0,maps:{baseColor:await atlas(1024,512,maps.baseColor),normal:await atlas(1024,512,maps.normal,3,92),orm:await atlas(1024,512,maps.orm)}})
 const leaves=[]
 for(const [id,tile] of Object.entries(plants)){
  const file=k=>fs.readFileSync(path.join(source,id,'textures',id+k))
  const rgba=await pixels(file('_diff_1k.jpg'),tile.size,4),alpha=await pixels(file('_alpha_1k.png'),tile.size)
  for(let i=0;i<rgba.length;i+=4)rgba[i+3]=alpha[i/4*3]
  leaves.push({...tile,data:fillClear(rgba)})
 }
 pack.material('weed',{roughness:.8,metalness:0,alphaTest:.4,doubleSided:true,maps:{baseColor:await atlas(2048,1024,leaves,4)}})
 return pack.write()
}
