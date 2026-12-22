import * as T from 'three'
import {SB,H} from './path.js'

const {PI,atan2,floor}=Math

// Colours seen in a Southern California car park: mostly white, silver, grey and black.
const colours=[0xd9d9d4,0xd9d9d4,0x9ba0a4,0x9ba0a4,0x5b6064,0x17191b,0x17191b,0x26364d,0x6d1c1a,0x7d745f,0x2f4640]
// Far ends of the three detail levels, in metres.
const limits=[13,34,400]

/**
 * Parked cars from the model pack: the car park at the foot of the park and the far kerb of
 * the street. The paint colour is per instance, masked by the red channel of the packed map.
 */
export function createCars({roadPoint,add,boxGeo,asphalt,carPack,lod,canvasTexture,mergeGeometries}){
 const {models,materials}=carPack
 let seed=77
 const r=()=>(seed=seed*16807%2147483647)/2147483647
 const kinds=['sedan','suv','pickup','hatchback','minivan','wagon','compact','coupe','sedan','suv','pickup']
 const up=new T.Vector3(0,1,0),contact=[]
 let last=''
 const car=(x,y,z,turn)=>{
  let kind=kinds[floor(r()*kinds.length)]
  if(kind===last)kind=kinds[(kinds.indexOf(kind)+1)%kinds.length]
  last=kind
  const matrix=new T.Matrix4().compose(new T.Vector3(x,y,z),new T.Quaternion().setFromAxisAngle(up,turn),new T.Vector3(1,1,1))
  // Slight variation keeps two cars of the same colour from looking identical.
  const paint=new T.Color(colours[floor(r()*colours.length)]).multiplyScalar(.88+.2*r())
  lod.place(models[kind],matrix,{limits,color:paint})
  // The far car park lies outside the sun's shadow map; a soft patch grounds every car.
  contact.push(new T.PlaneGeometry(5.5,2.75).rotateX(-PI/2).applyMatrix4(matrix).translate(0,.012,0))
 }
 // car park at the foot of the park (two bays left empty)
 for(let i=0;i<12;i++)if(i!==3&&i!==8)car(SB+42.5+i*3.05,.02,-14+(r()-.5)*.5,PI/2+(r()<.3?PI:0)+(r()-.5)*.06)
 // parked along the far kerb of the street at the top (the near side and the run-up in the middle stay clear)
 for(const [a,b] of [[-36.5,10.45],[-31,10.45],[-25.2,10.45],[-17,10.45],[19,10.45],[24.8,10.45],[34,10.45]]){
  const [x,z]=roadPoint(a,b),[x1,z1]=roadPoint(a+1,b)
  car(x,H-.004,z,-atan2(z1-z,x1-x)+PI)
 }
 for(const name of ['paint0','paint1']){
  const m=materials[name]
  m.envMapIntensity=1.6
  m.customProgramCacheKey=()=>'car-paint'
  m.onBeforeCompile=shader=>{
   shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',`
    float paintMask=texture2D(roughnessMap,vRoughnessMapUv).r;
    diffuseColor.rgb*=mix(vec3(1.),vColor.rgb,paintMask);
   `)
  }
 }
 const keepAlpha=m=>Object.assign(m,{transparent:true,blending:T.CustomBlending,blendSrc:T.SrcAlphaFactor,blendDst:T.OneMinusSrcAlphaFactor,blendSrcAlpha:T.ZeroFactor,blendDstAlpha:T.OneFactor})
 // The alpha channel of the frame carries roughness for the reflections: glass must not blend into it.
 keepAlpha(materials.glass).envMapIntensity=3
 const patch=canvasTexture(128,64,(g,w,h)=>{
  const px=g.createImageData(w,h)
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
   const u=Math.abs(x/(w-1)*2-1)*2.75,v=Math.abs(y/(h-1)*2-1)*1.375
   const d=Math.hypot(Math.max(0,u-1.75),Math.max(0,v-.62)),k=Math.max(0,1-d/.72)
   px.data[(y*w+x)*4+3]=205*k*k*(3-2*k)
  }
  g.putImageData(px,0,0)
 })
 const under=add(mergeGeometries(contact),keepAlpha(new T.MeshBasicMaterial({map:patch,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2})),false)
 under.renderOrder=1
 add(boxGeo(SB+39,SB+79,-.4,.02,-24,-5),asphalt)
}
