import path from 'node:path'
import {readParts,bounds,move,merge,simplify,triangles} from './geometry.mjs'
import {createPack,pixels,atlas,toTile} from './pack.mjs'

// Street furniture from Poly Haven (CC0). Everything shares one 2K atlas, so the whole street
// is a single batch in the game.
const objects={
 bench:{from:'modular_street_seating',pick:/^(legs_single|legs_double|crossbar|suspended_support_01|back_support_[rl]|arm_rest_0[12]|seat|seat_back)$/,lods:[.75,.22,.06],
  // The source shows the kit pulled apart. Metres to slide each piece together.
  fit:{legs_single:[.2,0,0],arm_rest_01:[.2,0,0],legs_double:[-.2,0,0],arm_rest_02:[-.17,0,0],back_support_r:[.07,0,0],back_support_l:[-.07,0,0],crossbar:[0,.1,0],suspended_support_01:[0,.1,0]}},
 bin:{from:'metal_trash_can',pick:/^metal_trash_can(_handle_\w+|_lid)?$/,lods:[.9,.3,.07]},
 binrust:{from:'metal_trash_can',pick:/^metal_trash_can_rust/,lods:[.9,.3,.07]},
 hydrant:{from:'fire_hydrant',pick:/^fire_hydrant(_cap_0\d)?_aged$/,lods:[.35,.08,.02]},
 pole:{from:'modular_electricity_poles',pick:/^preset_01_/,scale:1.6,lods:[.45,.13,.035]},
 poleplain:{from:'modular_electricity_poles',pick:/^preset_02_/,scale:1.6,lods:[.45,.13,.035]},
 aircon:{from:'exterior_aircon_unit',pick:/^exterior_aircon_unit_rusted$/,lods:[.5,.15,.04]},
 cabinet:{from:'utility_box_01',pick:/./,lods:[.7,.25,.06]}
}
// Atlas tiles by source material: the timber and the pole are the large surfaces.
const tiles={
 modular_street_seating_timber:[0,0,1024],modular_electricity_poles:[1024,0,1024],
 modular_street_seating_supports:[0,1024,512],modular_street_seating_armrests:[512,1024,512],
 metal_trash_can:[1024,1024,512],metal_trash_can_rust:[1536,1024,512],
 fire_hydrant_aged:[0,1536,512],modular_electricity_poles_pieces:[512,1536,512],
 exterior_aircon_unit_rusted_01:[1024,1536,512],utility_box_01:[1536,1536,512]
}
export async function street(source){
 const pack=createPack(),files={},maps={baseColor:[],normal:[],orm:[]},done=new Set()
 for(const [id,{from,pick,scale=1,lods,fit={}}] of Object.entries(objects)){
  const {parts}=files[from]??=await readParts(path.join(source,from,from+'.gltf'))
  const own=parts.filter(p=>pick.test(p.name)&&tiles[p.material.getName()]).map(p=>fit[p.name]?move(p,{by:fit[p.name]}):p),b=bounds(own)
  // The poles stand at the centre of their shaft; everything else is centred on its footprint.
  const shaft=own.find(p=>/_pole$/.test(p.name)),c=shaft?bounds([shaft]).centre:b.centre
  const model=merge(own.map(p=>{
   const [x,y,size]=tiles[p.material.getName()]
   return toTile(move(move(p,{by:[-c[0],-b.min[1],-c[2]]}),{scale}),{x,y,size},2048,2048)
  }))
  for(const {material:m} of own){
   const [x,y,size]=tiles[m.getName()]
   if(done.has(m.getName()))continue
   done.add(m.getName())
   maps.baseColor.push({x,y,size,data:await pixels(m.getBaseColorTexture().getImage(),size)})
   maps.normal.push({x,y,size,data:await pixels(m.getNormalTexture().getImage(),size)})
   maps.orm.push({x,y,size,data:await pixels(m.getMetallicRoughnessTexture().getImage(),size)})
  }
  const counts=lods.map((r,lod)=>{
   const p=simplify(model,r,lod?.2:.05,lod?['Permissive','Prune']:['Prune'])
   pack.add(id,lod,'street',p)
   return triangles(p)
  })
  console.log(' ',id,bounds([model]).size.map(v=>v.toFixed(2)).join(' x '),counts.join(' / '))
 }
 pack.material('street',{maps:{baseColor:await atlas(2048,2048,maps.baseColor),normal:await atlas(2048,2048,maps.normal,3,92),orm:await atlas(2048,2048,maps.orm)}})
 return pack.write()
}
