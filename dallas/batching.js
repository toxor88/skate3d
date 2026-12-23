import * as T from 'three'
import {motes,landingDust} from '../materials.js'
import {smooth} from './path.js'

const {sin,cos,PI,max,min,abs,sqrt,atan}=Math

/**
 * Static batching of the park meshes, the flock of birds, the cutout/rail shader fix-ups,
 * the drifting motes and the landing dust.
 */
export function createBatching({scene,railSteel,mergeGeometries,add,available,ssrEnabled,hdrOK,qualityLevel,renderer,sunDir,windTime,day}){
 // ---------------------------------------------------------------- static batching
 // The spot is built from thousands of small meshes (fence bars, posts, plates, steps).
 // Everything static is merged per material once, in world space. The rail's top tube stays
 // as it is: its wear shader works in each segment's local coordinates.
 {
  scene.updateMatrixWorld(true)
  const groups=new Map()
  scene.traverse(m=>{
   const a=m.geometry?.attributes
   if(!m.isMesh||m.isInstancedMesh||m.isBatchedMesh||m.material===railSteel||!a.uv||!a.normal||a.color)return
   const key=m.material.uuid+m.castShadow+m.receiveShadow
   if(!groups.has(key))groups.set(key,[])
   groups.get(key).push(m)
  })
  for(const list of groups.values()){
   if(list.length<2)continue
   const geo=mergeGeometries(list.map(m=>(m.geometry.index?m.geometry.toNonIndexed():m.geometry.clone()).applyMatrix4(m.matrixWorld)))
   const mesh=new T.Mesh(geo,list[0].material)
   mesh.castShadow=list[0].castShadow;mesh.receiveShadow=list[0].receiveShadow
   for(const m of list){m.removeFromParent();m.geometry.dispose()}
   scene.add(mesh)
  }
 }

 // A small flock crosses the valley in wide turns, alternating flaps and glides.
 // The body and the two articulated wings share one dynamic vertex buffer.
 function makeFlock(){
  const count=9,vertices=new T.BufferAttribute(new Float32Array(count*8*9),3)
  vertices.setUsage(T.DynamicDrawUsage)
  const geo=new T.BufferGeometry().setAttribute('position',vertices)
  const mesh=add(geo,new T.MeshBasicMaterial({color:0x202236,side:T.DoubleSide}),false)
  mesh.frustumCulled=false
  return t=>{
   let at=0
   for(let i=0;i<count;i++){
    const a=t*.105+i*.045-.21
    const x=28+45*cos(a)+sin(i*54)*5,z=16+66*sin(a)+cos(i*33)*2.5
    const y=24+sin(i*73)*2.3+2*sin(a*3+i*.3),dx=-sin(a),dz=cos(a)
    const beat=sin(t*12+i*4)*smooth(sin(t*1.7+i),-.6,.45)
    for(const side of [-1,1]){
     const p=(u,v,h)=>vertices.setXYZ(at++,x+dx*u-dz*v*side,y+h,z+dz*u+dx*v*side)
     p(.36,0,0);p(-.34,0,0);p(-.17,.105,0)
     const elbow=.17+.26*beat,tip=.12+.51*beat
     p(.18,0,0);p(-.17,0,0);p(.1,.42,elbow)
     p(.1,.42,elbow);p(-.17,0,0);p(-.16,.45,elbow)
     p(.1,.42,elbow);p(-.16,.45,elbow);p(-.21,.86,tip)
    }
   }
   vertices.needsUpdate=true
  }
 }
 // Preserve the finish and window shaders, including spatially varying rail wear.
 if(available){
  const receivers=new Set()
  scene.traverse(({material:m})=>{
   if(m?.isMeshStandardMaterial&&!m.transparent&&(m.metalness>=.45||m.roughness<.1))receivers.add(m)
  })
  for(const m of receivers){
   const compile=m.onBeforeCompile,key=m.customProgramCacheKey()
   m.customProgramCacheKey=()=>key+'-ssr'
   m.onBeforeCompile=function(shader,r){
    compile.call(this,shader,r)
    shader.uniforms.liveReflection=ssrEnabled
    if(m!==railSteel)shader.fragmentShader='uniform bool liveReflection;\n'+shader.fragmentShader
    shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
     #include <opaque_fragment>
     if(liveReflection)gl_FragColor.a=-roughnessFactor;
    `)
   }
  }
 }
 // Smooth cutout edges over MSAA samples as thin leaves cross pixel centres.
 if(hdrOK&&qualityLevel.samples&&renderer.capabilities.maxSamples>1){
  scene.traverse(m=>{
   if(m.isMesh&&m.layers.isEnabled(0)&&m.material?.alphaTest>0)m.material.alphaToCoverage=true
  })
 }
 const updateFlock=makeFlock()
 if(qualityLevel.samples&&day.shafts)motes(scene,sunDir,windTime)
 const dust=qualityLevel.ao?landingDust(scene,windTime,day.lamps?0x1c1a1a:undefined):null

 return {updateFlock,dust}
}
