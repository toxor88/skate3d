import * as T from 'three'
import {HDRLoader} from 'three/addons/loaders/HDRLoader.js'
import {loadSkates} from '../scene.js'
import {loadPack} from './models.js'
import {parallaxProfile} from './parallax.js'

const {min}=Math

/**
 * Loads every texture, HDR probe, skate model and the embedded park mesh library
 * in parallel. env supplies the shared loader and the quality settings.
 */
export async function loadAssets({repeat,tex,aniso,qualityLevel,scan,message,day}){
 // Leave the optional full-body rig dormant until the character pass.
 const showBody=false
 const skater=showBody?await import('../dallas-rider.js'):null
 // The visibility table is indexed by the FBX position buffer, independent
 // of material groups and shared by the demo and the live skates.
 async function litSkates(){
  const [pair,table]=await Promise.all([loadSkates(),new T.ImageLoader().loadAsync('./assets/aeon_visibility.jpg')])
  const canvas=document.createElement('canvas')
  canvas.width=table.width;canvas.height=table.height
  const ctx=canvas.getContext('2d')
  ctx.drawImage(table,0,0)
  const data=ctx.getImageData(0,0,canvas.width,canvas.height).data
  const slots={SM_Aeon60_Body_R:[0,157020],SM_Aeon60_Body_L:[157020,157020],SM_Aeon60_Wheel:[314040,5376]}
  for(const foot of pair)foot.traverse(mesh=>{
   const slot=slots[mesh.name],g=mesh.geometry
   if(!slot||!g||g.hasAttribute('visibilityAO'))return
   const [offset,count]=slot
   const values=new Uint8Array(g.attributes.position.count).fill(255)
   if(values.length===count)for(let i=0;i<count;i++)values[i]=data[(offset+i)*4]
   g.setAttribute('visibilityAO',new T.BufferAttribute(values,1,true))
  })
  return pair
 }
 function shadeRecesses(mat){
  const finish=mat.onBeforeCompile
  const cacheKey=mat.customProgramCacheKey()
  mat.customProgramCacheKey=()=>'boot-visibility-'+mat.name+cacheKey
  mat.onBeforeCompile=(sh,renderer)=>{
   finish.call(mat,sh,renderer)
   sh.vertexShader='attribute float visibilityAO; varying float exposureAO;\n'+sh.vertexShader.replace('#include <begin_vertex>',
    '#include <begin_vertex>\nexposureAO=visibilityAO;')
   sh.fragmentShader='varying float exposureAO;\n'+sh.fragmentShader.replace('#include <aomap_fragment>',`
    #include <aomap_fragment>
    float access=clamp(exposureAO,0.,1.);
    reflectedLight.indirectDiffuse*=mix(.16,1.,access);
    reflectedLight.indirectSpecular*=mix(.27,1.,access);
    // A narrow dirt line collects at the base of recessed hardware.
    reflectedLight.directDiffuse*=mix(.77,1.,smoothstep(.07,.7,access));
   `)
  }
 }
 const skates=litSkates()
 // The small mesh bundle is embedded by bake-dallas-park.mjs. Textures stay cacheable.
 async function parkLibrary(){
  const raw=atob(document.getElementById('parkMeshes').textContent)
  const bytes=Uint8Array.from(raw,c=>c.charCodeAt(0))
  const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))
  const data=await new Response(stream).json()
  const parser=new T.BufferGeometryLoader()
  async function asset(i,id,keys){
   const maps=await Promise.all(keys.map(async key=>{
    const t=await tex.loadAsync('./assets/'+id+'_'+key+'_1k.jpg')
    t.flipY=false
    t.anisotropy=min(4,aniso)
    if(key==='diff')t.colorSpace=T.SRGBColorSpace
    return t
   }))
   return [parser.parse({data:data[i]}),...maps]
  }
  return Promise.all([
   asset(0,'rock_09',['diff','nor_gl','arm']),
   qualityLevel.samples?asset(2,'grass_bermuda_01',['diff','alpha']):null
  ])
 }
 const parkAssets=parkLibrary().catch(e=>{console.warn('Park scan fallback',e);return []})
 // Static incident light from the actual park. Standard materials share Three's
 // prefiltered environment cache. Low keeps the existing sky-only path.
 async function localLight(name){
  if(qualityLevel.name==='low')return null
  try{
   const map=await new HDRLoader().loadAsync('./assets/dallas_'+name+'.hdr')
   map.mapping=T.EquirectangularReflectionMapping
   // The probes were rendered at sunset: tint them for the other times of day.
   if(day.probe.some(k=>k!==1)){
    const texels=map.image.data
    for(let i=0;i<texels.length;i++)if(i%4<3)texels[i]=T.DataUtils.toHalfFloat(T.DataUtils.fromHalfFloat(texels[i])*day.probe[i%4])
   }
   return map
  }catch(error){console.warn('Local lighting unavailable',name,error);return null}
 }
 const probes=Promise.all([localLight('rail'),localLight('street')])
 const [sky,cement,road,turf,facadeMap,facadeNormal,feetA,feetB,trunkScan,fallenLeaf,fallenMask,bodyParts,carPack,palmPack,streetPack,treePack,shrubPack,debrisPack,roadRelief]=await Promise.all([
  new HDRLoader().loadAsync('./assets/'+day.sky+'.hdr'),
  scan('brushed_concrete',2.5,true),scan('asphalt_02',3.3,true),scan('leafy_grass',2),
  tex.loadAsync('./assets/concrete_tile_facade_Diffuse.jpg'),tex.loadAsync('./assets/concrete_tile_facade_nor_gl.jpg'),
  skates,skates.then(pair=>pair.map(foot=>foot.clone())),scan('eucalyptus_bark',1),
  tex.loadAsync('./assets/island_tree_01_leaves_diff_1k.jpg'),tex.loadAsync('./assets/island_tree_01_leaves_alpha_1k.jpg'),skater?.anatomy(),
  loadPack('cars',min(4,aniso)),loadPack('palms',min(4,aniso)),loadPack('street',min(8,aniso)),loadPack('trees',min(4,aniso)),loadPack('shrubs',min(4,aniso)),loadPack('debris',aniso),
  // Only the profiles with parallax mapping need the height map of the road.
  parallaxProfile(qualityLevel.name)?tex.loadAsync('./assets/asphalt_02_disp_1k.jpg').then(t=>repeat(t,false)):null
 ]).catch(e=>{message.textContent='A pálya betöltése nem sikerült.';throw e})
 sky.mapping=T.EquirectangularReflectionMapping
 const [stepLight,streetLight]=await probes
 function lightFrom(mat,map,intensity){
  if(map){mat.envMap=map;mat.envMapIntensity=intensity}
  return mat
 }
 fallenLeaf.colorSpace=T.SRGBColorSpace
 fallenLeaf.anisotropy=fallenMask.anisotropy=aniso
 return {skater,shadeRecesses,parkAssets,sky,cement,road,turf,facadeMap,facadeNormal,feetA,feetB,trunkScan,fallenLeaf,fallenMask,bodyParts,stepLight,streetLight,lightFrom,carPack,palmPack,streetPack,treePack,shrubPack,debrisPack,roadRelief}
}
