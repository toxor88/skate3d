import {Document,Primitive} from '@gltf-transform/core'
import {EXTMeshoptCompression,EXTTextureWebP,KHRMeshQuantization} from '@gltf-transform/extensions'
import {quantize,reorder} from '@gltf-transform/functions'
import {MeshoptEncoder} from 'meshoptimizer'
import sharp from 'sharp'
import {io,compact} from './geometry.mjs'

/**
 * Collects models and writes one Meshopt-compressed GLB. Node names carry the structure the
 * game reads: "<model>/<lod>/<material>".
 */
export function createPack(){
 const doc=new Document(),buffer=doc.createBuffer(),scene=doc.createScene(),materials=new Map()
 const named=name=>{if(!materials.has(name))materials.set(name,doc.createMaterial(name));return materials.get(name)}
 return {
  /** maps: {baseColor, normal, orm} as WebP bytes */
  material(name,{maps={},alphaTest=0,roughness=1,metalness=1,color=[1,1,1,1],doubleSided=false}={}){
   const m=named(name).setRoughnessFactor(roughness).setMetallicFactor(metalness).setBaseColorFactor(color).setDoubleSided(doubleSided)
   if(alphaTest)m.setAlphaMode('MASK').setAlphaCutoff(alphaTest)
   for(const [slot,bytes] of Object.entries(maps)){
    const t=doc.createTexture(name+'_'+slot).setMimeType('image/webp').setImage(bytes)
    if(slot==='baseColor')m.setBaseColorTexture(t)
    else if(slot==='normal')m.setNormalTexture(t)
    else m.setMetallicRoughnessTexture(t)
   }
  },
  add(model,lod,material,part){
   const p=compact(part),acc=(type,array)=>doc.createAccessor().setType(type).setArray(array).setBuffer(buffer)
   const prim=doc.createPrimitive().setMode(Primitive.Mode.TRIANGLES).setMaterial(named(material))
    .setAttribute('POSITION',acc('VEC3',p.pos)).setAttribute('NORMAL',acc('VEC3',p.nor)).setAttribute('TEXCOORD_0',acc('VEC2',p.uv))
    .setIndices(acc('SCALAR',p.pos.length/3>65535?p.index:new Uint16Array(p.index)))
   if(p.sway)prim.setAttribute('TEXCOORD_1',acc('VEC2',p.sway))
   scene.addChild(doc.createNode([model,lod,material].join('/')).setMesh(doc.createMesh(model+lod+material).addPrimitive(prim)))
  },
  async write(){
   await doc.transform(reorder({encoder:MeshoptEncoder}),quantize({quantizePosition:14,quantizeNormal:10,quantizeTexcoord:14}))
   doc.createExtension(KHRMeshQuantization).setRequired(true)
   if(doc.getRoot().listTextures().length)doc.createExtension(EXTTextureWebP).setRequired(true)
   doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({method:EXTMeshoptCompression.EncoderMethod.QUANTIZE})
   return Buffer.from(await io.writeBinary(doc))
  }
 }
}
/** Raw RGB(A) pixels of an image, resized. */
export const pixels=(bytes,size,channels=3)=>sharp(Buffer.from(bytes)).toColourspace('srgb')[channels===4?'ensureAlpha':'removeAlpha']().resize(size,size,{kernel:'lanczos3'}).raw().toBuffer()
/** Several square tiles in one WebP. tiles: [{x,y,size,data}] in pixels. */
export async function atlas(width,height,tiles,channels=3,quality=86){
 return sharp({create:{width,height,channels,background:{r:0,g:0,b:0,alpha:0}}}).composite(tiles.map(t=>({input:t.data,raw:{width:t.size,height:t.size,channels},left:t.x,top:t.y}))).webp({quality,effort:5,exact:true}).toBuffer()
}
/** Move a part's 0..1 UVs into its atlas tile, half a texel in from the edge. */
export function toTile(part,{x,y,size},width,height){
 const uv=part.uv.slice(),e=.75/size
 let out=0
 for(let i=0;i<uv.length;i+=2)for(const [k,o,full] of [[0,x,width],[1,y,height]]){
  let v=uv[i+k]
  if(v<-.002||v>1.002){out++;v-=Math.floor(v)}
  uv[i+k]=(o+Math.min(1-e,Math.max(e,v))*size)/full
 }
 if(out)console.warn('  '+part.name+': '+out+' UVs outside the tile')
 return {...part,uv}
}
