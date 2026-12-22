import path from 'node:path'
import {readParts,bounds,move,merge,simplify,triangles} from './geometry.mjs'
import {createPack,pixels,atlas,toTile} from './pack.mjs'

// "Generic passenger car pack" by Comrade1280, CC BY 4.0. Eight of its bodies, each with its
// own wheels, 4 per 2K paint atlas. Wheels and lamps share a third atlas, all glass one material.
// The packed map stores the paint mask in red (roughness in green, metalness in blue), so the
// game can give every parked car its own colour.
const FILE='generic-passenger-car-pack.glb'
const bodies=['Sedan Body','Wagon Body','Compact Body','Coupe Body','Pickup Body','SUV Body','minivan body','Hatchback Body']
const LODS=[1,.34,.09]

/** Flat-shaded paint hue -> neutral value, so instance colours multiply cleanly. */
async function paintMaps(material){
 const S=1024,base=await pixels(material.getBaseColorTexture().getImage(),S),orm=await pixels(material.getMetallicRoughnessTexture().getImage(),S)
 const level=[]
 for(let i=0;i<base.length;i+=3)if(orm[i+1]<76&&orm[i+2]<76)level.push(Math.max(base[i],base[i+1],base[i+2]))
 level.sort((a,b)=>a-b)
 const top=level[Math.floor(level.length*.9)]||255
 for(let i=0;i<base.length;i+=3){
  const paint=orm[i+1]<76&&orm[i+2]<76
  if(paint)base[i]=base[i+1]=base[i+2]=Math.min(255,Math.max(base[i],base[i+1],base[i+2])/top*235)
  orm[i]=paint?255:0
 }
 return {base,orm}
}
export async function cars(source){
 const {parts}=await readParts(path.join(source,FILE)),pack=createPack()
 const find=re=>parts.filter(p=>re.test(p.name)),optics=find(/Optics/)[0].material
 const wheels=find(/^Wheel_\w+?_Whee[lk]_0$/),hubs=find(/^Wheel_\w+_Body_0$/)
 const small=[{key:optics,x:0,y:0,size:1024}],tiles={}
 for(const [k,name] of bodies.entries()){
  const body=find(new RegExp('^'+name+'_Body')),glass=find(new RegExp('^'+name+'_Glass')),lamps=find(new RegExp('^'+name+'_Optics'))
  // The four wheels nearest to this body also give its long axis.
  const b=bounds(body).centre,near=list=>list.map(p=>({p,c:bounds([p]).centre})).sort((u,v)=>Math.hypot(u.c[0]-b[0],u.c[2]-b[2])-Math.hypot(v.c[0]-b[0],v.c[2]-b[2])).slice(0,4)
  const own=near(wheels),centre=[0,2].map(i=>own.reduce((s,w)=>s+w.c[i],0)/4)
  // Of the pairs through one wheel, the middle distance is the wheelbase (track < base < diagonal).
  const from=own[0].c,axle=own.slice(1).map(w=>[w.c[0]-from[0],w.c[2]-from[2]]).sort((u,v)=>Math.hypot(...u)-Math.hypot(...v))[1]
  // All of them are parked in a ring with the nose pointing the same way relative to the centre.
  const out=-Math.sign(axle[0]*centre[0]+axle[1]*centre[1])
  const turn=Math.atan2(axle[1]*out,axle[0]*out)
  const local=p=>move(move(p,{by:[-centre[0],0,-centre[1]]}),{turn})
  const sheet='paint'+(k>>2),tile={x:k%2*1024,y:(k>>1)%2*1024,size:1024}
  const {base,orm}=await paintMaps(body[0].material)
  ;(tiles[sheet]??=[]).push({...tile,base,orm})
  const wheelTile=own.map(({p})=>{
   let t=small.find(t=>t.key===p.material)
   if(!t){const i=small.length-1;t={key:p.material,x:i<4?1024+i%2*512:(i-4)%4*512,y:i<4?(i>>1)*512:1024+((i-4)>>2)*512,size:512};small.push(t)}
   return t
  })
  const hub=name==='SUV Body'?near(hubs).map(h=>h.p):[]
  const paint=merge([...body,...hub].map(p=>toTile(local(p),tile,2048,2048)))
  const trim=merge([...lamps.map(p=>toTile(local(p),small[0],2048,2048)),...own.map(({p},i)=>toTile(local(p),wheelTile[i],2048,2048))])
  const window=merge(glass.map(local))
  const id=name.split(' ')[0].toLowerCase(),counts=[]
  LODS.forEach((r,lod)=>{
   // Far level: collapse across UV seams as well.
   const how=lod===2?[.3,['Permissive']]:[.05]
   const set=[simplify(paint,r,...how),simplify(trim,r,...how),simplify(window,Math.max(r,.3),...how)]
   set.forEach((p,i)=>pack.add(id,lod,[sheet,'trim','glass'][i],p))
   counts.push(set.reduce((s,p)=>s+triangles(p),0))
  })
  console.log(' ',id,'length',bounds([paint]).size[0].toFixed(2),'triangles',counts.join(' / '))
 }
 for(const [sheet,list] of Object.entries(tiles))pack.material(sheet,{maps:{
  baseColor:await atlas(2048,2048,list.map(t=>({...t,data:t.base}))),
  orm:await atlas(2048,2048,list.map(t=>({...t,data:t.orm})),3,90)}})
 const trim=[]
 for(const t of small){
  const maps=[t.key.getBaseColorTexture(),t.key.getMetallicRoughnessTexture()]
  const orm=maps[1]?await pixels(maps[1].getImage(),t.size):Buffer.alloc(t.size*t.size*3).fill(Buffer.from([0,30,0]))
  trim.push({...t,base:await pixels(maps[0].getImage(),t.size),orm})
 }
 pack.material('trim',{maps:{baseColor:await atlas(2048,2048,trim.map(t=>({...t,data:t.base}))),orm:await atlas(2048,2048,trim.map(t=>({...t,data:t.orm})),3,90)}})
 pack.material('glass',{color:[.02,.025,.03,.6],roughness:.04,metalness:0})
 return pack.write()
}
