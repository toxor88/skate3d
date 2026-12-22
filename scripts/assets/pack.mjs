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
   // sway(x,y,z) -> 0..1, stored as a second UV set
   // extra: ready-made pairs per vertex (every vertex must be used)
   if(part.extra)prim.setAttribute('TEXCOORD_1',acc('VEC2',part.extra))
   if(part.sway){
    const sway=new Float32Array(p.pos.length/3*2)
    for(let i=0;i<sway.length;i+=2)sway[i]=part.sway(...p.pos.subarray(i*1.5,i*1.5+3))
    prim.setAttribute('TEXCOORD_1',acc('VEC2',sway))
   }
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
export const webp=(bytes,size,quality=86)=>sharp(Buffer.from(bytes)).resize(size,size).webp({quality,effort:5}).toBuffer()
/** Give fully transparent RGBA pixels the average visible colour, so mip levels get no dark fringe.
 * border: clear this many pixels along the edge of the square, against bleeding between atlas tiles. */
export function fillClear(px,border=0){
 const size=Math.sqrt(px.length/4)
 for(let i=0;i<size*size;i++)if(Math.min(i%size,size-1-i%size,Math.floor(i/size),size-1-Math.floor(i/size))<border)px[i*4+3]=0
 const sum=[0,0,0];let n=0
 for(let i=0;i<px.length;i+=4)if(px[i+3]>200){n++;for(let k=0;k<3;k++)sum[k]+=px[i+k]}
 for(let i=0;i<px.length;i+=4)if(px[i+3]<100)for(let k=0;k<3;k++)px[i+k]=sum[k]/n
 return px
}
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
